// /api/review/{upload|send|clean|keep} — the piece's owner (Wepeka's desk;
// since 2026-11-24 every owner, cuts the team approved only); /api/review/decide — a client invited
// as "Klien" (or an editor) on the brand, signed in to Brandlab, notes or
// approves the cut sent to them; view-key — the same people read the cuts
// from the client's Drive; /api/review/footage-{start|add|remove} — the crew (Klien or
// editor) sends the shoot's raw clips, footage-key — Wepeka's Mac copies
// them, footage-{link|unlink} — or they come from a Drive folder by its link
// (api/_driveLink.js); /api/review/client-{link|unlink} — the client gave a
// folder link instead of connecting their Drive (api/_clientFolder.js). The cuts and the clips live in the client's own Google Drive (the
// clips of a brand with no client: in Wepeka's own). See
// api/_review.js, api/_footage.js and api/_clientDrive.js.
import { adminDb, adminBucket, requireAuth } from "../_firebaseAdmin.js";
import { isAdminUid } from "../_aiQuota.js";
import { checkUploads, driveNames, finalName, applySend, applyDecision, applyClean, applyKeepFinal, ownPiece, clientOn, clientDriveOf, deskDriveOf, timOn, editorOn, clientFolderPatch, sendableCut, fail } from "../_review.js";
import { isReadOnlyAccount } from "../_aiQuota.js";
import { driveConfigured, refreshAccess, robotAccess } from "../_drive.js";
import { pieceFolder, ownFootageFolder, ensureFolder, checkFiles, deleteFiles, renameFile } from "../_clientDrive.js";
import { FOOTAGE_FOLDER, footageMember, footageDriveFor, ownFootageDrive, clipNames, applyFootageAdd, applyFootageRemove, linkMember, linkAllowed, hasClient, applyFootageLink, applyFootageUnlink } from "../_footage.js";
import { folderFromLink, openFolder, readFolder } from "../_driveLink.js";
import { clientFolderOf, folderSetter, tryFolder, linkedPieceFolder } from "../_clientFolder.js";

async function readDoc(db, path) {
  const snap = await db.doc(path).get();
  return snap.exists ? { id: snap.id, ...snap.data() } : null;
}

// A short-lived key to the client's Drive (driveConnections/{clientUid},
// connected by the client from their own Brandlab). Taken away in Google's
// settings: the brand forgets it, and both sides see it's off.
async function driveAccess(db, brand) {
  const cd = clientDriveOf(brand);
  if (!cd) throw fail(409, "drive-off");
  if (!driveConfigured()) throw fail(503, "setup");
  const conn = await readDoc(db, `driveConnections/${cd.uid}`);
  if (!conn?.refresh) throw fail(409, "drive-off");
  try {
    return { ...(await refreshAccess(conn.refresh)), clientUid: cd.uid };
  } catch (e) {
    if (e.code === "reconnect") {
      await db.doc(`driveConnections/${cd.uid}`).delete().catch(() => {});
      await db.doc(`brands/${brand.id}`).update({ clientDrive: null }).catch(() => {});
      throw fail(409, "drive-off");
    }
    throw fail(502, "google");
  }
}

// A short-lived key to one person's own Drive, by uid (the caller checked
// who may have it: deskDriveOf, ownFootageDrive).
async function personDrive(db, uid) {
  if (!driveConfigured()) throw fail(503, "setup");
  const conn = await readDoc(db, `driveConnections/${uid}`);
  if (!conn?.refresh) throw fail(409, "drive-off");
  try {
    const { accessToken, expiresIn } = await refreshAccess(conn.refresh);
    return { accessToken, expiresIn };
  } catch (e) {
    throw fail(e.code === "reconnect" ? 409 : 502, e.code === "reconnect" ? "drive-off" : "google");
  }
}

// Wepeka's own key, for the folder a client gave by its link. Its own words
// when that Drive isn't connected: it isn't the client's to fix.
async function folderKey(db, brand) {
  try {
    return await personDrive(db, brand.ownerId);
  } catch (e) {
    throw e.code === "drive-off" ? fail(409, "own-off") : e;
  }
}
// The key to where a brand's cuts are: the client's folder by link, or the
// Drive they connected. For the server itself; `upload` says who may hold it.
const cutsKey = (db, brand) => (clientFolderOf(brand, isAdminUid) ? folderKey(db, brand) : driveAccess(db, brand));

// The folder a client gave by its link, set on the brand by Wepeka, its team
// or that client.
async function forClientFolder(action, req, db, uid) {
  const b = req.body || {};
  const brand = await readDoc(db, `brands/${String(b.brandId || "")}`);
  if (!brand) throw fail(404, "brand");
  folderSetter(brand, uid, isAdminUid);
  if (action === "client-unlink") {
    await db.doc(`brands/${brand.id}`).update({ clientFolder: null });
    return { ok: true };
  }
  if (!linkAllowed(brand)) throw fail(403, "link-off");
  if (!hasClient(brand)) throw fail(409, "no-client");
  if (clientDriveOf(brand)) throw fail(409, "drive-on");
  const folder = folderFromLink(b.url);
  const { name, shared } = await openFolder(folder, { token: (await robotAccess()).accessToken });
  if (shared) throw fail(400, "link-company");
  await tryFolder((await folderKey(db, brand)).accessToken, folder);
  await db.doc(`brands/${brand.id}`).update({ clientFolder: { id: folder.id, ...(folder.rk ? { rk: folder.rk } : {}), name: name.slice(0, 120), by: uid, at: Date.now() } });
  return { ok: true, folder: folder.id, name };
}

// One piece, read and rewritten in a transaction.
async function changePiece(db, id, fn) {
  const ref = db.collection("content").doc(id);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const out = fn(snap.exists ? { id, ...snap.data() } : null);
    if (out.patch) tx.update(ref, { ...out.patch, updatedAt: Date.now() });
    return out;
  });
}

// After a change: old Storage copies go, old cuts leave the client's Drive,
// the approved cut is named FINAL. Never fails the change itself (a file
// that couldn't go only stays in their Drive).
async function tidy(db, brand, out) {
  if (out.removePaths?.length) {
    const bucket = await adminBucket();
    await Promise.all(out.removePaths.map((p) => bucket.file(p).delete({ ignoreNotFound: true }).catch((e) => console.warn("[review] delete", p, e.message))));
  }
  if (!(out.removeDrive?.length || out.finalize) || !(clientDriveOf(brand) || clientFolderOf(brand, isAdminUid))) return;
  try {
    const { accessToken } = await cutsKey(db, brand);
    if (out.removeDrive?.length) {
      const left = await deleteFiles(accessToken, out.removeDrive);
      if (left.length) console.warn("[review] drive files not deleted", left.length);
    }
    for (const f of out.finalize?.files || []) await renameFile(accessToken, f.id, finalName(out.finalize.code, f.name)).catch(() => {});
  } catch (e) {
    console.warn("[review] drive tidy", e.code || e.message);
  }
}

// The same for a clip kept in Wepeka's own Drive.
async function tidyOwn(db, brand, out) {
  if (out.from !== brand.ownerId) return;
  try {
    const { accessToken } = await personDrive(db, out.from);
    const left = await deleteFiles(accessToken, out.removeDrive);
    if (left.length) console.warn("[review] own drive files not deleted", left.length);
  } catch (e) {
    console.warn("[review] own drive tidy", e.code || e.message);
  }
}

async function forClient(req, db, uid) {
  const b = req.body || {};
  const contentId = String(b.contentId || "");
  const c = await readDoc(db, `content/${contentId}`);
  if (!c) throw fail(404, "content");
  const brand = await readDoc(db, `brands/${c.brandId}`);
  const member = clientOn(brand, uid, isAdminUid);
  if (c.ownerId !== brand.ownerId) throw fail(404, "content");
  const out = await changePiece(db, contentId, (cur) => applyDecision(cur, { brand, uid, versionId: String(b.versionId || ""), verdict: b.verdict, note: b.note, name: member.name || member.email || "" }));
  await tidy(db, brand, out);
  return { ok: true };
}

// view-key: the brand's team member who isn't the one whose Drive holds
// the cuts (an editor, a second Klien) watches and downloads them through
// a short-lived key to that Drive — the same key the crew already gets to
// send footage, reaching only what Brandlab made there (scope drive.file).
async function forViewer(req, db, uid) {
  const brand = await readDoc(db, `brands/${String(req.body?.brandId || "")}`);
  if (!brand) throw fail(404, "brand");
  // { of: uid }: the editor's own Drive, where their cuts are copied.
  if (req.body?.of) {
    return personDrive(db, deskDriveOf(brand, String(req.body.of), uid, isAdminUid));
  }
  if (uid !== brand.ownerId) clientOn(brand, uid, isAdminUid);
  else if (!isAdminUid(uid)) throw fail(403, "private");
  // In a folder by link the cuts are Wepeka's files: that key stays here, and
  // the client reads them as anyone with the link does.
  if (clientFolderOf(brand, isAdminUid)) return robotAccess();
  const { accessToken, expiresIn } = await driveAccess(db, brand);
  return { accessToken, expiresIn };
}

// The shoot's raw clips (api/_footage.js). start: the piece's Footage
// folder in the client's Drive, the names, and a key for this browser to
// send the clips straight there; add: the ones that arrived; remove: a
// wrong take; key (Wepeka only): to copy them to the Mac. The key only
// reaches what Brandlab made in that Drive (scope drive.file). On a brand
// with no client, "that Drive" is Wepeka's own (footageDriveFor).
async function forFootage(action, req, db, uid) {
  const b = req.body || {};
  const contentId = String(b.contentId || "");
  const c = await readDoc(db, `content/${contentId}`);
  if (!c) throw fail(404, "content");
  const brand = await readDoc(db, `brands/${c.brandId}`);
  if (!brand || c.ownerId !== brand.ownerId) throw fail(404, "content");
  if (action === "footage-key") {
    // Wepeka's Mac, its team, or the brand's editor's laptop: the one that edits it.
    const editor = brand.editor?.uid === uid && !!brand.members?.[uid] && !brand.members[uid].disabled && !brand.members[uid].seatPaused;
    if (!isAdminUid(brand.ownerId) || !(uid === brand.ownerId || timOn(brand, uid, isAdminUid) || editor)) throw fail(403, "private");
    // { link: true }: clips in a folder shared by link (footage.files[].link),
    // read the way they were listed: it opens what anyone with a link can.
    if (b.link) return robotAccess();
    // { own: true }: clips kept in Wepeka's own Drive (footage.files[].drive).
    if (b.own) return { ...(await personDrive(db, ownFootageDrive(brand, uid, isAdminUid))), folderId: c.footage?.folderId || "" };
    const { accessToken, expiresIn } = await driveAccess(db, brand);
    return { accessToken, expiresIn, folderId: c.footage?.folderId || "" };
  }
  if (action === "footage-link") {
    // A pasted link, or (none sent) the folder already on the piece, read again.
    const m = linkMember(brand, uid, isAdminUid);
    const again = !b.url;
    const folder = again ? c.footage?.link : folderFromLink(b.url);
    if (!folder?.id) throw fail(404, "link-none");
    const { accessToken } = await robotAccess();
    const { name, files } = await readFolder(folder, { token: accessToken });
    const out = await changePiece(db, contentId, (cur) => {
      // Unlinked, or another folder pasted, while this one was being read.
      if (again && cur?.footage?.link?.id !== folder.id) throw fail(409, "link-none");
      return applyFootageLink(cur, { folder: { id: folder.id, rk: folder.rk, name }, files, by: uid, who: m.name || m.email || "" });
    });
    return { ok: true, link: folder.id, name, count: out.count, added: out.added, skipped: out.skipped };
  }
  if (action === "footage-unlink") {
    ownFootageDrive(brand, uid, isAdminUid); // Wepeka and its team, also once a Klien joined
    await changePiece(db, contentId, applyFootageUnlink);
    return { ok: true };
  }
  const member = footageMember(brand, uid, isAdminUid);
  const who = member.name || member.email || "";
  if (action === "footage-start") {
    const taken = (c.footage?.files || []).map((f) => f.name);
    const names = clipNames(b.files, taken);
    const code = String(b.code || "").slice(0, 16);
    const held = c.footage?.drive || "";
    const linked = clientFolderOf(brand, isAdminUid);
    if (linked) {
      const own = ownFootageDrive(brand, uid, isAdminUid);
      const { accessToken, expiresIn } = await folderKey(db, brand);
      const pieceId = await linkedPieceFolder(accessToken, linked, { code, title: c.title, known: c.posting?.clientFolderIn === linked.id ? c.posting.clientFolder : "" });
      const folderId = await ensureFolder(accessToken, { name: FOOTAGE_FOLDER, parent: pieceId, known: c.footage?.folderIn === linked.id ? c.footage.folderId : "" });
      const patch = {};
      if (pieceId !== c.posting?.clientFolder || c.posting.clientFolderIn !== linked.id) Object.assign(patch, clientFolderPatch(c, pieceId, linked.id));
      if (folderId !== c.footage?.folderId || held !== own || c.footage.folderIn !== linked.id) Object.assign(patch, { "footage.folderId": folderId, "footage.drive": own, "footage.folderIn": linked.id });
      if (Object.keys(patch).length) await db.doc(`content/${contentId}`).update(patch);
      return { accessToken, expiresIn, folderId, names };
    }
    // Not in the folder a client once gave by link (it was taken off since).
    const left = !!c.footage?.folderIn;
    const own = footageDriveFor(brand, uid, isAdminUid);
    if (own) {
      const { accessToken, expiresIn } = await personDrive(db, own);
      const folderId = await ownFootageFolder(accessToken, { name: FOOTAGE_FOLDER, brandName: brand.name, code, title: c.title, known: held === own && !left ? c.footage.folderId : "" });
      if (folderId !== c.footage?.folderId || held !== own) await db.doc(`content/${contentId}`).update({ "footage.folderId": folderId, "footage.drive": own, ...(left ? { "footage.folderIn": "" } : {}) });
      return { accessToken, expiresIn, folderId, names };
    }
    const access = await driveAccess(db, brand);
    const cache = brand.clientDrive.folders || {};
    const folders = await pieceFolder(access.accessToken, { brandName: brand.name, code, title: c.title, cache: { ...cache, folderId: c.posting?.clientFolder } });
    const folderId = await ensureFolder(access.accessToken, { name: FOOTAGE_FOLDER, parent: folders.folderId, known: held ? "" : c.footage?.folderId });
    if (folders.rootId !== cache.rootId || folders.brandFolderId !== cache.brandFolderId) {
      await db.doc(`brands/${brand.id}`).update({ "clientDrive.folders": { rootId: folders.rootId, brandFolderId: folders.brandFolderId } });
    }
    const patch = {};
    if (folders.folderId !== c.posting?.clientFolder) Object.assign(patch, clientFolderPatch(c, folders.folderId));
    if (folderId !== c.footage?.folderId) patch["footage.folderId"] = folderId;
    if (held) patch["footage.drive"] = "";
    if (left) patch["footage.folderIn"] = "";
    if (Object.keys(patch).length) await db.doc(`content/${contentId}`).update(patch);
    return { accessToken: access.accessToken, expiresIn: access.expiresIn, folderId, names };
  }
  if (action === "footage-add") {
    const folderId = c.footage?.folderId;
    if (!folderId) throw fail(400, "missing");
    const ids = Array.isArray(b.ids) ? b.ids.map(String) : [];
    if (!ids.length || ids.length > 50) throw fail(400, "files");
    // Where the folder these clips were just sent into is.
    const drive = c.footage.drive || "";
    const { accessToken } = drive ? await personDrive(db, ownFootageDrive(brand, uid, isAdminUid)) : await driveAccess(db, brand);
    const files = await checkFiles(accessToken, ids, folderId);
    const out = await changePiece(db, contentId, (cur) => applyFootageAdd(cur, { files, folderId, drive, by: uid, who }));
    return { ok: true, added: out.added.length };
  }
  if (action === "footage-remove") {
    const out = await changePiece(db, contentId, (cur) => applyFootageRemove(cur, String(b.id || "")));
    if (out.from) await tidyOwn(db, brand, out);
    else await tidy(db, brand, out);
    return { ok: true };
  }
  throw fail(404, "action");
}

async function forOwner(action, req, db, uid) {
  const b = req.body || {};
  const contentId = String(b.contentId || "");
  const piece = await readDoc(db, `content/${contentId}`);
  if (!piece) throw fail(404, "content");
  const brand = await readDoc(db, `brands/${piece.brandId}`);
  if (!brand) throw fail(404, "brand");
  // Wepeka's team (Tim Wepeka) and the brand's named editor act on Wepeka's
  // pieces as Wepeka's desk: their cuts go to the client without approval.
  const team = timOn(brand, uid, isAdminUid) || editorOn(brand, uid, isAdminUid);
  const owner = team ? brand.ownerId : uid;
  const c = ownPiece(piece, owner);
  // Every owner since 2026-11-24 (Wepeka's desk before): an account still
  // working in Brandlab, and only cuts the team approved.
  const desk = isAdminUid(uid) || team;
  if (!desk) {
    const acc = await readDoc(db, `accounts/${uid}`);
    if (!acc || acc.status !== "active" || isReadOnlyAccount(acc)) throw fail(403, "inactive");
  }
  if (action === "upload") {
    // The piece's folder in the client's Drive, the file names, and a key
    // for this browser to upload into it (from the Mac folder, or the
    // owner's own Drive).
    const version = sendableCut(c, String(b.versionId || ""), { teamFirst: !desk });
    checkUploads(b.files);
    const code = String(b.code || "").slice(0, 16);
    const linked = clientFolderOf(brand, isAdminUid);
    if (linked) {
      // The key goes to this browser: Wepeka's account and its team only,
      // not the brand's editor (deskDriveOf has the same rule).
      if (uid !== brand.ownerId && !timOn(brand, uid, isAdminUid)) throw fail(403, "link-team");
      const { accessToken, expiresIn } = await folderKey(db, brand);
      const folderId = await linkedPieceFolder(accessToken, linked, { code, title: c.title, known: c.posting?.clientFolderIn === linked.id ? c.posting.clientFolder : "" });
      if (folderId !== c.posting?.clientFolder || c.posting.clientFolderIn !== linked.id) await db.doc(`content/${contentId}`).update(clientFolderPatch(c, folderId, linked.id));
      return { accessToken, expiresIn, folderId, ...driveNames({ code, version, files: b.files }) };
    }
    const access = await driveAccess(db, brand);
    const cache = brand.clientDrive.folders || {};
    const folders = await pieceFolder(access.accessToken, { brandName: brand.name, code, title: c.title, cache: { ...cache, folderId: c.posting?.clientFolder } });
    if (folders.rootId !== cache.rootId || folders.brandFolderId !== cache.brandFolderId) {
      await db.doc(`brands/${brand.id}`).update({ "clientDrive.folders": { rootId: folders.rootId, brandFolderId: folders.brandFolderId } });
    }
    if (folders.folderId !== c.posting?.clientFolder) await db.doc(`content/${contentId}`).update(clientFolderPatch(c, folders.folderId));
    return { accessToken: access.accessToken, expiresIn: access.expiresIn, folderId: folders.folderId, ...driveNames({ code, version, files: b.files }) };
  }
  if (action === "send") {
    sendableCut(c, String(b.versionId || ""), { teamFirst: !desk });
    const { accessToken } = await cutsKey(db, brand);
    const folderId = c.posting?.clientFolder;
    if (!folderId) throw fail(400, "missing");
    const ids = Array.isArray(b.drive) ? b.drive.map(String) : [];
    if (!ids.length || ids.length > 20) throw fail(400, "files");
    const files = await checkFiles(accessToken, ids, folderId);
    const poster = b.poster ? (await checkFiles(accessToken, [String(b.poster)], folderId))[0].id : "";
    const out = await changePiece(db, contentId, (cur) => applySend(ownPiece(cur, owner), { versionId: String(b.versionId || ""), drive: files, poster, kind: b.kind, code: b.code }));
    await tidy(db, brand, out);
    return { ok: true };
  }
  if (action === "clean" || action === "keep") {
    // clean: the post is up. keep: Wepeka approved a cut in Brandlab.
    const out = await changePiece(db, contentId, (cur) => (action === "clean" ? applyClean : applyKeepFinal)(ownPiece(cur, owner)));
    await tidy(db, brand, out);
    return { ok: true };
  }
  throw fail(404, "action");
}

export default async function handler(req, res) {
  const action = String(req.query?.action || "");
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "method" });
  let user;
  try {
    user = await requireAuth(req);
  } catch (err) {
    return res.status(err.status || 401).json({ error: "auth" });
  }
  const db = adminDb();
  try {
    if (action === "decide") return res.status(200).json(await forClient(req, db, user.uid));
    if (action === "view-key") return res.status(200).json(await forViewer(req, db, user.uid));
    if (action === "client-link" || action === "client-unlink") return res.status(200).json(await forClientFolder(action, req, db, user.uid));
    if (action.startsWith("footage-")) return res.status(200).json(await forFootage(action, req, db, user.uid));
    // upload/send/clean/keep: the piece's owner (checked in forOwner).
    return res.status(200).json(await forOwner(action, req, db, user.uid));
  } catch (err) {
    if (!err.status) console.warn("[review]", action, err.message);
    return res.status(err.status || 500).json({ error: err.code || "server" });
  }
}
