// The client's side of a piece's video (owner, 2026-11-09: "aku mau quatro
// buka lewat brandlab … gabisa upload langsung ke instagram cuma bisa
// preview aja … datanya disimpan di google drive mereka … aku yang take
// control … kalau disetujui yang revisian sebelumnya auto kehapus").
//
// A client is a team member Wepeka invited as "Klien" (api/team.js): they
// open Brandlab, read the brand like "Lihat saja", and in Antrean Video they
// watch the cuts sent to them, write notes and approve — through the server
// (api/review/[action].js), since they can't write a piece themselves.
// Posting stays Wepeka's.
//
// The cuts live in the client's OWN Google Drive (api/_clientDrive.js),
// not in Brandlab's storage: "Kirim ke klien" copies a cut from Wepeka's
// Mac folder into Wepeka Brandlab / <brand> / <code · title>. On the piece:
//   posting.previews  { [cutId]: { drive: [{ id, name }], poster, kind, at } }
//   posting.client    { versionId, code, status: "waiting"|"revision"|"approved",
//                       sentAt, decidedAt, name }
//   posting.clientFolder  the piece's folder id in the client's Drive
// Every cut sent stays there to compare until one is approved; then the
// others are deleted from the client's Drive and the approved one is named
// FINAL. Older pieces may still carry a Cloud Storage copy ({ paths }, the
// 11-02 review link): those are cleaned up the same way.
//
// Plain Web Crypto (Node 18+ and browsers alike), so the preview harness can
// run these same functions.
import { approveCut, unapproveCut, dropApproval, canApproveCut } from "../js/approvals.js";

const rand = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n));
const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

export const MAX_FILE = 300 * 1048576; // Instagram's Reels limit
const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, n);

export function fail(status, code) {
  const e = new Error(code);
  e.status = status;
  e.code = code;
  return e;
}

const ID_RE = /^[A-Za-z0-9_-]{10,200}$/;
const driveIdsOf = (pv) => [...(pv?.drive || []).map((f) => f.id), ...(pv?.poster ? [pv.poster] : [])];
const pathsOf = (pv) => pv?.paths || [];
export const versionName = (v) => (v?.n ? `Revisi ${v.n}` : "Versi pertama");

// The files of one cut as the owner's browser describes them before upload.
export function checkUploads(files) {
  if (!Array.isArray(files) || !files.length || files.length > 20) throw fail(400, "files");
  for (const f of files) {
    if (!(Number(f?.size) > 0) || Number(f.size) > MAX_FILE) throw fail(400, "size");
    if (!/^(video|image)\//.test(String(f.type || ""))) throw fail(400, "type");
  }
  return files;
}

// Names in the client's Drive: "QN-01 · Revisi 2.mp4", a carousel's slides
// "QN-03 · Revisi 1 · 02.jpg", and the gallery's still "… · sampul.jpg".
export function driveNames({ code, version, files }) {
  const base = [clean(code, 16), versionName(version)].filter(Boolean).join(" · ");
  const ext = (f) => (/\.([A-Za-z0-9]{2,5})$/.exec(String(f?.name || "")) || [])[1]?.toLowerCase() || (/image/.test(f?.type || "") ? "jpg" : "mp4");
  return {
    names: checkUploads(files).map((f, i) => (files.length > 1 ? `${base} · ${String(i + 1).padStart(2, "0")}.${ext(f)}` : `${base}.${ext(f)}`)),
    poster: `${base} · sampul.jpg`,
  };
}
// The approved cut, renamed in the client's Drive so the keeper is obvious.
export const finalName = (code, name) => {
  const ext = (/\.([A-Za-z0-9]{2,5})$/.exec(String(name || "")) || [])[1] || "mp4";
  const slide = (/ · (\d{2})\.[A-Za-z0-9]{2,5}$/.exec(String(name || "")) || [])[1];
  return `${[clean(code, 16), "FINAL", slide].filter(Boolean).join(" · ")}.${ext}`;
};

// The piece after a cut is sent: its Drive copy recorded, the client
// waiting on it. Older cuts stay (to compare) until one is approved; an old
// Storage copy goes now; a cut sent again replaces its own copy.
export function applySend(c, { versionId, drive, poster = "", kind, code, now = Date.now() }) {
  const p = c.posting || {};
  if (!(p.versions || []).some((v) => v.id === versionId)) throw fail(404, "version");
  if (!Array.isArray(drive) || !drive.length || drive.length > 20 || !drive.every((f) => ID_RE.test(String(f?.id || "")))) throw fail(400, "files");
  if (poster && !ID_RE.test(String(poster))) throw fail(400, "files");
  const copy = { drive: drive.map((f) => ({ id: f.id, name: clean(f.name, 120) })), ...(poster ? { poster } : {}) };
  const prev = p.previews || {};
  const keep = Object.fromEntries(Object.entries(prev).filter(([vid, pv]) => vid !== versionId && pv.drive));
  const removePaths = Object.entries(prev).filter(([vid]) => !keep[vid]).flatMap(([, pv]) => pathsOf(pv));
  const fresh = new Set(driveIdsOf(copy));
  const removeDrive = driveIdsOf(prev[versionId]).filter((id) => !fresh.has(id));
  const next = {
    ...p,
    previews: { ...keep, [versionId]: { ...copy, kind: ["video", "set", "image"].includes(kind) ? kind : "video", at: now } },
    client: { versionId, code: clean(code, 16), status: "waiting", sentAt: now, decidedAt: 0, name: "" },
  };
  return { patch: { posting: next }, removePaths, removeDrive };
}

// Everything but `keepId`'s copy goes (Storage paths and Drive files).
function keepOnly(previews, keepId) {
  const all = Object.entries(previews || {});
  return {
    previews: Object.fromEntries(all.filter(([vid]) => vid === keepId)),
    removePaths: all.filter(([vid]) => vid !== keepId).flatMap(([, pv]) => pathsOf(pv)),
    removeDrive: all.filter(([vid]) => vid !== keepId).flatMap(([, pv]) => driveIdsOf(pv)),
  };
}

// The client's answer on the cut they were sent: approve it, or a note — at
// a second of the video, or for the whole video (t: null) — any number of
// times until the next cut comes. Since 2026-12-29 (owner: "kalau udah
// approve gabisa tambah komen") an approved cut still takes comments
// ("comment": the approval stands), the approval can be taken back
// ("unapprove"), and a brand can name who has to approve (js/approvals.js):
// the cut is final only once all of them did.
export function applyDecision(c, { brand = null, uid = "client", versionId, verdict, note, name, now = Date.now() }) {
  const p = c.posting || {};
  const cl = p.client;
  if (!cl || cl.versionId !== versionId) throw fail(409, "stale"); // a newer cut went out meanwhile
  if (!["approve", "revise", "comment", "unapprove"].includes(verdict)) throw fail(400, "verdict");
  if (p.ig?.state === "published" || c.status === "published") throw fail(409, "posted");
  const text = clean(note?.text, 800);
  if (["revise", "comment"].includes(verdict) && !text) throw fail(400, "note");
  if (verdict === "approve" && !canApproveCut(brand, uid)) throw fail(403, "not-approver");
  // Booked on Instagram: it goes up at its hour, so it can't quietly lose its approval.
  if (verdict === "unapprove" && p.ig?.state === "scheduled") throw fail(409, "scheduled");
  const who = clean(name, 60);
  const t = note?.t === null ? null : Math.max(0, Math.floor(Number(note?.t) || 0));
  const notes = [...(p.notes || []), ...(text ? [{ id: `c${now.toString(36)}${hex(rand(2))}`, versionId, t, text, at: now, done: false, by: "client", ...(who ? { name: who } : {}) }] : [])];
  const cut = (p.versions || []).find((v) => v.id === versionId);
  const none = { removePaths: [], removeDrive: [], finalize: null };
  // A comment on an approved cut changes nothing else.
  // Booked with this cut: a late "revise" is kept as a comment too.
  const booked = p.ig?.state === "scheduled" && p.finalId === versionId;
  if ((verdict === "comment" && (cl.status === "approved" || cut?.status === "approved")) || (verdict === "revise" && booked)) return { patch: { posting: { ...p, notes } }, ...none };
  if (verdict === "unapprove") return { patch: { posting: unapproveCut(brand, { ...p, notes }, { versionId, uid, client: true }).posting }, ...none };
  if (verdict !== "approve") {
    const next = {
      ...dropApproval(p, versionId, uid),
      versions: (p.versions || []).map((v) => (v.id === versionId ? { ...v, status: "revision" } : v)),
      notes,
      client: { ...cl, status: "revision", decidedAt: now, name: who || cl.name || "" },
    };
    if (p.finalId === versionId) next.finalId = null;
    return { patch: { posting: next }, ...none };
  }
  const { posting: next, complete } = approveCut(brand, { ...p, notes, client: { ...cl, status: "approved", decidedAt: now, name: who || cl.name || "" } }, { versionId, uid, name: who, by: "client", now });
  if (!complete) return { patch: { posting: next }, ...none };
  // Only the approved cut stays: older ones leave the client's Drive.
  const { previews, removePaths, removeDrive } = keepOnly(p.previews, versionId);
  next.previews = previews;
  const kept = previews[versionId];
  return { patch: { posting: next }, removePaths, removeDrive, finalize: kept?.drive ? { versionId, files: kept.drive, code: cl.code || "" } : null };
}

// Wepeka approved a cut in Brandlab itself: the same clean-up in the
// client's Drive as when the client approves.
export function applyKeepFinal(c) {
  const p = c.posting || {};
  const keepId = p.finalId;
  if (!keepId) return { patch: null, removePaths: [], removeDrive: [] };
  const out = keepOnly(p.previews, keepId);
  const kept = out.previews[keepId];
  return { patch: { posting: { ...p, previews: out.previews } }, removePaths: out.removePaths, removeDrive: out.removeDrive, finalize: kept?.drive ? { versionId: keepId, files: kept.drive, code: p.client?.code || "" } : null };
}

// The post is up: old Storage copies go; in the client's Drive the posted
// cut stays (it's their file), every other cut goes.
export function applyClean(c) {
  const p = c.posting || {};
  const keepId = p.finalId || p.client?.versionId || "";
  const out = keepOnly(p.previews, keepId);
  const kept = out.previews[keepId];
  const previews = kept?.drive ? { [keepId]: { drive: kept.drive, ...(kept.poster ? { poster: kept.poster } : {}), kind: kept.kind, at: kept.at } } : {};
  return { patch: { posting: { ...p, previews } }, removePaths: [...out.removePaths, ...pathsOf(kept)], removeDrive: out.removeDrive };
}

// Remembering the piece's folder in the client's Drive. A piece with no cut
// yet has no `posting`; a bare "posting.clientFolder" would make one holding
// only the folder, with no versions or notes (2026-11-10: footage started on
// QKC-30 and the owner's Create page stopped loading).
// `inside`: the client's folder by link it was made in (api/_clientFolder.js),
// so another folder, or a connected Drive, later gets one of its own.
export const clientFolderPatch = (c, folderId, inside = "") => (c?.posting
  ? { "posting.clientFolder": folderId, ...(inside || c.posting.clientFolderIn ? { "posting.clientFolderIn": inside } : {}) }
  : { posting: { versions: [], notes: [], clientFolder: folderId, ...(inside ? { clientFolderIn: inside } : {}) } });

// The checks every owner action shares: the piece is the caller's own.
export function ownPiece(c, uid) {
  if (!c) throw fail(404, "content");
  if (c.ownerId !== uid) throw fail(403, "owner");
  return c;
}

// A client acting on a piece: they're on its brand as "Klien" or as an
// editor (owner, 2026-11-10: "editor bisa lihat antrean video juga … kaya
// client, bedanya editor bisa edit brand dna dll"; a seat paused over the
// team's limit reads like a viewer, so not that), their access is on, and
// the brand is Wepeka's (Video & posting is private).
export const reviewsCuts = (m) => !!m && !m.disabled && (!!m.klien || (m.role === "editor" && !m.seatPaused));
// Since 2026-11-24 every owner may have a Klien ("aku mau ada pilihan role
// client juga"): on Wepeka's brands the Klien or an editor, on anyone
// else's the Klien only.
export function clientOn(brand, uid, isAdminUid) {
  const m = brand?.members?.[uid];
  if (!brand || !m || m.disabled) throw fail(403, "not-client");
  if (!(isAdminUid(brand.ownerId) ? reviewsCuts(m) : !!m.klien)) throw fail(403, "not-client");
  return m;
}
// A cut goes to the client only once the team approved it (owner,
// 2026-11-24: "baru bisa masuk di brandlab kalau di setujui tim dulu
// videonya"). Wepeka's own desk keeps sending drafts for its clients to
// check, as before.
export function sendableCut(c, versionId, { teamFirst }) {
  const v = (c?.posting?.versions || []).find((x) => x.id === versionId);
  if (!v) throw fail(404, "version");
  if (teamFirst && v.status !== "approved") throw fail(409, "not-approved");
  return v;
}

// Whose Drive receives a brand's cuts: the client who connected theirs,
// while they're still a client there.
// The editor named on one of Wepeka's brands (brand.editor, owner
// 2026-12-06: "kalau Winson megang English … send to editor ya masuknya ke
// cloud-nya Winson") works from a folder on their own laptop, and Brandlab
// copies their newest cuts into their own Drive (js/posting.js
// copyCutsForPhone). Wepeka's account — the brand's owner — watches those
// through a key to that Drive. Nobody else gets one: the key reaches every
// file Brandlab made there (scope drive.file).
// "Tim Wepeka" (owner, 2026-12-06: "aku mau tampilan di brandlab timku …
// bisa persis fiturnya kaya brandlabku"): on one of Wepeka's brands, a
// member Wepeka's account marked as its own team (members.{uid}.tim,
// api/team.js) works it as that account does.
export function timOn(brand, uid, isAdminUid) {
  const m = brand?.members?.[uid];
  return !!brand && !!uid && isAdminUid(brand.ownerId) && !!m?.tim && !m.disabled && !m.seatPaused && !m.klien;
}
// The editor named on one of Wepeka's brands sends that brand's cuts to the
// client the way Wepeka's desk does — straight away, nobody approves first
// (owner, 2026-12-07: "jangan buat editorku harus nunggu aku setujuin baru
// ke kirim ke client, buat dia bisa kirim ke client langsung").
export function editorOn(brand, uid, isAdminUid) {
  const m = brand?.members?.[uid];
  return !!brand && !!uid && isAdminUid(brand.ownerId) && brand.editor?.uid === uid && !!m && !m.disabled && !m.seatPaused && !m.klien;
}
// Since 2026-12-06 Wepeka's team watches the same way: Wepeka's own Drive
// (its Mac's copies, its phone's uploads) and the Drive of whoever works
// the brand's videos (its editor, another team member).
export function deskDriveOf(brand, of, uid, isAdminUid) {
  if (!brand || !isAdminUid(brand.ownerId)) throw fail(403, "private");
  if (uid !== brand.ownerId && !timOn(brand, uid, isAdminUid)) throw fail(403, "private");
  if (!of || of === uid) throw fail(403, "not-editor");
  if (of === brand.ownerId) return of;
  const m = brand.members?.[of];
  const works = !!m && !m.disabled && !m.klien && (brand.editor?.uid === of || timOn(brand, of, isAdminUid));
  if (!works) throw fail(403, "not-editor");
  return of;
}

export function clientDriveOf(brand) {
  const cd = brand?.clientDrive;
  const m = cd?.uid ? brand.members?.[cd.uid] : null;
  return m?.klien && !m.disabled ? cd : null;
}
