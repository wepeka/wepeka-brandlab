// Video & posting (private preview, 2026-11-01): a piece on the Kalender can
// carry its video versions, the review decision and its Instagram slot, all
// in one drawer. Owner's ask: "di kalender brandlab di click bisa langsung
// upload, ada tanda mana yang sudah ter-upload", "UI se-simpel dan sejelas
// mungkin". First only his own account; since 2026-11-16 every account on
// the brands it owns (canUsePosting), Drive only — the Mac folder, posting
// from Brandlab, clients and trials stay his (isWepekaDesk). Every hook in
// js/views/calendar.js asks canUsePosting(brand) first and adds nothing otherwise.
//
// Stored on the content doc itself (no second calendar, no second list):
//   posting = {
//     versions: [{ id, n, status: "pending"|"revision"|"approved", at, by, drive: { id, link, folderId, ext, poster }, name, size, w, h, dur }],
//     finalId,                 // the approved version that gets posted
//     approvals: { [cutId]: { [uid]: { name, at, by } } },  // who approved it (js/approvals.js)
//     notes: [{ id, versionId, t, text, at, done, uid, name }],
//     time: "19:00",           // WIB, the day is the piece's scheduleDate
//     ig: { state: "scheduled"|"published"|"failed", at, error, permalink },
//     fb: { state: "scheduled"|"waiting"|"sent"|"done"|"failed"|"skipped", page, permalink, error },  // the brand's Facebook Page, after Instagram
//     editor: { status: "requested"|"done"|"cancelled", requestedAt, version, message, noteIds },  // "Send to editor"
//     thumb: { status: "requested"|"done"|"cancelled", requestedAt, version, at, message, had, file },  // "Ask editor to make thumbnail"
//     cover, covers, thumbFrom, coverFile, coverOff, coverAt,  // the thumbnail (js/thumbnail.js)
//   }
// The files live in the person's OWN Google Drive (js/drive.js), in
// Brandlab / brand / month / piece folders — Brandlab keeps no copy (owner
// picked "yang hemat", 2026-11-01). They are read back from Drive to play.
// Scheduling still only marks the piece until the server worker exists; that
// worker will copy the final cut to a short-lived spot for Instagram to
// fetch (.claude/social-hub/ARSITEKTUR.md).
import { listBrands, getBrand, updateBrand, listContent, getContent, createContent, updateContent, changePosting, setContentQuiet, setPostingQuiet, localISODate, onChange as onStoreChange, isClientMember, brandRole, canEditBrand, scopeBrandId, isTimOn } from "./store.js";
import { isAdmin, currentUid, currentName } from "./account.js";
import { can, roleOfMember } from "./permissions.js";
import { approvalsOf, approvalStand, approveCut, unapproveCut, dropApproval, canApproveCut, approversOf, approverChoices } from "./approvals.js";
import { volumeHTML, wireVolume } from "./volume.js";
import { setSoloCheck, stageOf, mayGoUp, cutMark, STATUS_STEP } from "./stage-colors.js";
import { driveStatus, connectDrive, disconnectDrive, ensureFolders, uploadToDrive, driveVideoURL, driveImageURL, renameDriveFile } from "./drive.js";
import { outboxSupported, restoreOutbox, connectOutbox, grantOutbox, outboxFileURL, outboxThumb, writeDecisions, addToOutbox, writeRootFile } from "./outbox.js";
import { syncOutbox, versionIdOf, FORMAT_OF, editorVersionOf, editorVersionIndex, noteForEditor, writeEditorQueue, setDesk } from "./outbox-sync.js";
import { ensureCodes, videoCode, codedPiece, trialFields, nextTrialLetter, brandCodePrefix } from "./video-codes.js";
import { outboxFile } from "./outbox.js";
import { clientFolderOf, clientFolderHTML, folderURL, linkAllowed, wireClientFolder } from "./client-folder.js";
import { syncFootageToMac, macName, wantsMac, wishMac, freshLook } from "./footage-mac.js";
import { askCutCheck, askTwinUpload, twinsOf, twinMap } from "./cut-check.js";
import { sendToClient, cleanPreviews, keepFinalOnly, clientDecide, clientViewKey, editorViewKey } from "./review-share.js";
import { flushPendingWrites } from "./firebase.js";
import { postToInstagram, shareToFacebook, cancelInstagramPost } from "./ig-post.js";
import { THUMB_ACCEPT, THUMB_MAX_BYTES, isThumbFile, isImageSrc, thumbExt, thumbType, coverNameFor, thumbFileName, coverInDrive, thumbAlone, withThumb, withCover, withoutThumb, coverMissingHere, smallInstead, newerThanSent, toJpeg } from "./thumbnail.js";
import { icon } from "./icons.js";
import { qs, qsa, toast, escapeHtml, openMenu, closeMenu, resizeImageFile } from "./dom.js";
import { confirmDialog, openModal, closeOverlay } from "./modals.js";
import { go } from "./nav-context.js";
import { t, getLang } from "./i18n.js";

const brandOfC = (x) => (typeof x === "string" ? getBrand(x) : x?.brandId ? getBrand(x.brandId) : x);

// Wepeka's own account: the whole desk — the Mac folder and its editor,
// posting to Instagram/Facebook from Brandlab, clients and their footage,
// trial cuts. Everything below that is only for it asks this.
export const isWepekaDesk = () => isAdmin(currentUid());

// The editor of a brand (owner, 2026-12-06: "kalau Winson megang English …
// kalau aku send to editor ya masuknya ke cloud-nya Winson", "intinya aku
// mau mereka kerja persis kaya aku sekarang"): on one of Wepeka's brands,
// brand.editor = { uid, name, at } names a Kerja Tim editor who does its
// videos from their own laptop the way Wepeka's Mac does — the folder,
// their own Claude, Send to editor, thumbnails — and Brandlab copies their
// newest cuts into their own Drive for Wepeka to watch. Not set (or that
// person left the team) = Wepeka's own desk, as before.
export function brandEditorOf(x) {
  const b = brandOfC(x);
  const e = b?.editor;
  const m = e?.uid ? b.members?.[e.uid] : null;
  return m && !m.disabled && !m.klien && isAdmin(b.ownerId) ? e : null;
}
// This account is the one named on that brand, on an active seat.
export function isBrandEditor(x) {
  const b = brandOfC(x);
  return !!b && !isWepekaDesk() && brandEditorOf(b)?.uid === currentUid() && brandRole(b) === "editor";
}
// The desk on this brand: all of it for Wepeka's account; the folder side
// (every cut, Send to editor, thumbnail) for the editor named on it.
export const deskOn = (x) => isWepekaDesk() || isBrandEditor(x);
// Works at a desk anywhere: Wepeka's account, or a brand's editor.
export const hasDesk = () => isWepekaDesk() || listBrands().some(isBrandEditor);
// Wepeka's side of a brand (owner, 2026-12-06: "aku mau tampilan di
// brandlab timku … bisa persis fiturnya kaya brandlabku"): Wepeka's
// account, or someone it marked "Tim Wepeka" there (store.js isTimOn) —
// every cut, Klien, footage, trials, posting, Send to editor. Not the
// folder: that stays with the laptop named for the brand (deskOn).
export const teamOn = (x) => isWepekaDesk() || isTimOn(brandOfC(x));
const worksOn = (x) => deskOn(x) || teamOn(x);
// Whose folder and whose Claude a piece's video work is: a piece that has
// its folder stays where it was made (posting.local.by — none = Wepeka's
// Mac, every folder before 2026-12-06), so an old video's revision still
// goes to the project files; a piece without one goes to its brand's
// editor, else to Wepeka.
// Since 2026-12-07 (owner: "aku mau MEREKA sama kaya aku … edit dari
// Claude-nya otomatis lempar ke Brandlab mereka, tinggal klik kirim ke
// klien"): on a brand that has its editor, every piece not out yet is that
// editor's, its old Mac folder included — their Claude makes the next cut,
// Send to editor goes to them. Wepeka's own folder ("by" missing, or
// Wepeka's account) only keeps the pieces already out.
export function workerOf(c) {
  const p = c?.posting || {};
  const ed = brandEditorOf(c)?.uid || null;
  if (p.local?.key) {
    if (p.local.by && !isAdmin(p.local.by)) return p.local.by;
    return ed && !isOut(c) ? ed : p.local.by || null;
  }
  return ed;
}
const isOut = (c) => c?.status === "published" || c?.posting?.ig?.state === "published";
export const editsHere = (c) => { const w = workerOf(c); return w ? w === currentUid() : isWepekaDesk(); };
// Which laptop holds one cut's file: the one that made it (local.by, since
// 2026-12-07), else the piece's folder as it was (local.by), else Wepeka's
// Mac. A piece can move to its brand's editor with its old cuts still on the
// Mac: those play from their Drive copy there.
export function holderOf(c, v) {
  const by = v?.local?.by || c?.posting?.local?.by || null;
  return by && !isAdmin(by) ? by : null;
}
export const holdsHere = (c, v) => { const h = holderOf(c, v); return h ? h === currentUid() : isWepekaDesk(); };
function holderName(c, v) {
  const h = holderOf(c, v);
  if (!h) return "Wepeka";
  const b = brandOfC(c);
  const m = b?.members?.[h];
  return (b?.editor?.uid === h && b.editor.name) || m?.name || m?.email || t("post.editor.someone");
}
// Who does it, in words: the editor's name, else Wepeka.
export function workerName(c) {
  const w = workerOf(c);
  if (!w) return "Wepeka";
  const b = brandOfC(c);
  const m = b?.members?.[w];
  return (b?.editor?.uid === w && b.editor.name) || m?.name || m?.email || t("post.editor.someone");
}
// The cut as Wepeka and its team can watch it. One still without its own
// Drive copy (copyCutsForPhone) but already sent to the client plays from
// what the client got: the same file (owner, 2026-12-30: "udah connect ke
// Drive, harusnya semua pihak yang buka di akun ini bisa lihat video"). Only
// for looking and downloading: never written back on the piece.
export function playCut(c, v) {
  if (!v?.local || v.drive?.id || v.driveFiles?.length || !c || !teamOn(c)) return v;
  const pv = c.posting?.previews?.[v.id];
  if (!pv?.drive?.length) return v;
  return { ...v, sentCopy: true, ...((v.kind || "video") === "video" ? { drive: { id: pv.drive[0].id, ext: extOf(pv.drive[0].name || "") || "mp4" } } : { driveFiles: pv.drive }) };
}
// Whether a folder cut plays on this account: on the laptop that made it, or
// for Wepeka and its team from a copy in Drive (deskDriveKey). An editor
// outside the team can't read those (drive.file is per Google account), so
// the cut stays a line on their screen.
export const watchesCut = (c, v) => { const w = playCut(c, v); return !w?.local || holdsHere(c, w) || (teamOn(c) && !!(w.drive?.id || w.driveFiles?.length)); };
export const elsewhereText = (c, v = null) => t(teamOn(c) ? "post.local.elsewhere" : "post.local.elsewhereOnly", { name: v ? holderName(c, v) : workerName(c) });
// The folder side (js/outbox-sync.js): this laptop's pieces, the brands
// whose new folders it takes, and who links them.
setDesk({ here: editsHere, brands: () => listBrands().filter(deskOn), by: () => currentUid() || "" });

// Video & posting for every Brandlab account (owner, 2026-11-16: "aktivasi
// ke semua orang user brandlab biasa"): the Antrean Video and each piece's
// video page on the brands this account OWNS — cuts kept in its own Google
// Drive, every version, notes by the second, approve, the video codes,
// "Sudah tayang". Wepeka's account keeps it on every brand it sees. A brand
// shared through Kerja Tim stays its owner's (a teammate's Drive can't play
// the owner's files), and Wepeka's brands keep their Klien view below.
export function canUsePosting(x) {
  if (isWepekaDesk()) return true;
  const b = brandOfC(x);
  return !!b && (isBrandEditor(b) || isTimOn(b) || (!isAdmin(b.ownerId) && brandRole(b) === "owner"));
}

// The brand's client (owner, 2026-11-09: "aku mau quatro buka lewat
// brandlab"): someone Wepeka invited as "Klien" in Kerja Tim sees the same
// Antrean Video and the same video page — only the cuts sent to them,
// played from their own Google Drive — and can write notes and approve,
// never upload, schedule or post (api/_review.js).
// A Kerja Tim editor on that brand sees it the same way (owner, 2026-11-10:
// "editor bisa lihat antrean video juga dan bisa upload kaya client ya,
// bedanya editor bisa edit brand dna dll"): watch, note, approve, download,
// send footage — and, unlike the client, still edits the brand everywhere
// else. A paused seat reads like a viewer (store.js brandRole), so not that.
// Since 2026-11-24 any owner's Klien sees the same ("aku mau ada pilihan
// role client juga"): only the cuts the team approved and sent to them.
export function isClientView(x) {
  const b = brandOfC(x);
  if (!b || isWepekaDesk() || isBrandEditor(b) || isTimOn(b)) return false;
  return isAdmin(b.ownerId) ? isClientMember(b) || brandRole(b) === "editor" : isClientMember(b);
}
// A cut sent to this client that waits for their answer: what they open the
// piece for.
export const waitsForMyCheck = (c) => isClientView(c) && postingState(c) === "client";
export const canSeePosting = (x) => canUsePosting(x) || isClientView(x);
// Who makes the videos, in the client's words: Wepeka on Wepeka's brands,
// else the brand owner's name (any owner's Klien since 2026-11-24).
export function clientTeam(x = scopeBrandId()) {
  const b = brandOfC(x);
  if (!b || isAdmin(b.ownerId)) return "Wepeka";
  return b.ownerName || t("post.cl.theTeam");
}
const tc = (key, vars = {}) => t(key, { team: clientTeam(), ...vars });
// Video codes (KP-12) on the brands this account works on here — never
// written into somebody else's brand it only sees.
export const ensureVideoCodes = () => ensureCodes((b) => canUsePosting(b));
// Creator's Edit step: the editing-app tips stay above the video for
// everyone but Wepeka's account until the piece has its first cut.
export const editTipsToo = (c) => !worksOn(c) && !isClientView(c) && !postingOf(c).versions.length;
// The stages in the reader's words (owner, 2026-12-30: "tulisannya bukan edit
// yang di klien, tapi perlu dicek"): a client has no "Edit". As a step it's
// where they check the video; a piece there says how it stands for them.
export const stepName = (k, x) => t(k === "edit" && isClientView(x) ? "cw.step.edit.cl" : `cw.step.${k}`);
export const stageWord = (c, k = stageOf(c)) => (k === "edit" && isClientView(c) ? t(`post.cst.${postingState(c)}`) : t(`cw.step.${k}`));
// The client who only reads ("Klien"): no "Sudah syuting / Sudah edit"
// buttons; an editor and a "Klien (bisa edit)" keep them.
export const isClientOnly = (x) => isClientView(x) && !canEditBrand(brandOfC(x));

// Whose Drive the cuts are read from. The client who connected theirs reads
// with their own token (js/drive.js); anyone else on the team (an editor, a
// second Klien) with a short-lived key from the server (api/review view-key).
// null = their own Drive.
// In a folder the client gave by link (js/client-folder.js) the cuts are
// Wepeka's files: always with a key, also for the client.
const ownsClientDrive = (b) => !clientFolderOf(b) && isClientMember(b) && (!b.clientDrive?.uid || b.clientDrive.uid === currentUid());
const VIEW_KEYS = new Map(); // brandId (or brandId|editor) → { get, drop }
function keyFrom(id, ask) {
  if (!VIEW_KEYS.has(id)) {
    let tok = null, asking = null;
    VIEW_KEYS.set(id, {
      get() {
        if (tok && tok.exp > Date.now() + 60_000) return Promise.resolve(tok.value);
        asking ||= ask()
          .then((r) => { tok = { value: r.accessToken, exp: Date.now() + (r.expiresIn || 3600) * 1000 }; return tok.value; })
          .finally(() => { asking = null; });
        return asking;
      },
      drop() { tok = null; },
    });
  }
  return VIEW_KEYS.get(id);
}
function clientDriveKey(x) {
  const b = brandOfC(x);
  if (!b || !isClientView(b) || ownsClientDrive(b)) return null;
  return keyFrom(b.id, () => clientViewKey(b.id));
}
// Whose Google Drive holds a cut's copy: the one who copied or uploaded it
// (drive.by / driveBy), else the laptop that made it, else the brand's
// owner (Wepeka's Mac and its phone uploads).
export function driveHolderOf(c, v = null) {
  const by = v?.drive?.by || v?.driveBy;
  if (by) return by;
  return (v ? (v.local ? holderOf(c, v) : null) : workerOf(c)) || brandOfC(c)?.ownerId || null;
}
// Wepeka's side watching a cut in someone else's Drive: Wepeka's account
// the cuts its brand's editor copied (copyCutsForPhone), its team the cuts
// in Wepeka's Drive or another editor's (api/review view-key { of }).
// null = the account's own Drive. v: the cut, when known.
export function deskDriveKey(c, v = null) {
  if (!c || !teamOn(c)) return null;
  if (playCut(c, v)?.sentCopy) return keyFrom(c.brandId, () => clientViewKey(c.brandId));
  const w = v ? driveHolderOf(c, v) : workerOf(c) || brandOfC(c)?.ownerId;
  if (!w || w === currentUid()) return null;
  return keyFrom(`${c.brandId}|${w}`, () => editorViewKey(c.brandId, w));
}
// A cut, its still or a slide, from the client's Drive, for whoever is watching.
export const clientVideoURL = (x, fileId, opts = {}) => driveVideoURL(fileId, { ...opts, key: clientDriveKey(x) });
// Why the cuts can't play yet: "connect" (the client's own Drive isn't
// connected — they connect it here), "wait" (someone else's: the client
// hasn't connected theirs yet), or false.
export function clientDriveGap(x) {
  const b = brandOfC(x);
  if (!b) return false;
  if (ownsClientDrive(b)) return DRIVE.checked && !DRIVE.connected ? "connect" : false;
  return clientDriveLine(b).tone === "on" ? false : "wait";
}

// Instagram publishing by itself (owner, 2026-11-02: "bisa upload dari
// brandlab ke akunku … tinggal click2"): a piece whose cuts are in the Mac
// folder goes up through the server (js/ig-post.js → api/_igPost.js), at
// the hour or right away. Anything else still books the slot and is marked
// posted by hand.
// Since 2026-11-24 any brand connected through "Hubungkan akun Meta"
// (Pengaturan → Sambungan) posts from Brandlab too: the cut from the
// owner's Google Drive, by whoever on the brand has Posting (the owner,
// Admin, Editor & Sosmed — js/permissions.js), the token on the server
// (api/instagram/post.js reads the vault).
export const metaPosts = (brand) => !!brand && brand.instagram?.connected === true && !!brand.instagram.igUserId
  && brand.instagram.status !== "reconnect" && can(brand, currentUid(), "publish", "publish");
// The cut that goes up from Drive: the approved one, or — working alone,
// where approving is never a step — the newest.
export function postCutOf(c) {
  const p = postingOf(c);
  const v = p.versions.find((x) => x.id === p.finalId && x.status === "approved") || (isSoloBrand(c) ? latestOf(p) : null);
  return v && !v.local && (v.drive?.id || v.driveFiles?.length) ? v : null;
}
// Wepeka's team posts a folder piece the way Wepeka's account does, from
// the copy in Drive when the folder isn't on this laptop (cutFiles).
const autoPost = (c) => (teamOn(c) && !!postingOf(c).local?.key) || (!isWepekaDesk() && metaPosts(getBrand(c.brandId)) && !!postCutOf(c));

// Wepeka's own account works from a folder on the Mac (js/outbox.js) instead
// of Google Drive (owner, 2026-11-01): Claude edits there, the results flow
// in by themselves (js/outbox-sync.js), and every decision is written back
// to the folder for Claude to read. Drive stays the way for everyone else
// once Video & posting opens up.
// The editor named on a brand works the same way on that brand (deskOn).
// x: a brand or a piece; none = anywhere this account works at a desk.
export const usesOutbox = (x) => outboxSupported() && (isWepekaDesk() || (x == null ? hasDesk() : isBrandEditor(x)));
// The client crew's raw clips into the folder ("Salin ke Mac"): on the
// laptop that edits the piece — Wepeka's Mac, or the brand's editor (the
// key to the client's Drive: api/review footage-key). No piece: anywhere
// this account works at a desk.
export const macFootage = (c = null) => usesOutbox(c?.brandId ?? null) && (c ? editsHere(c) : hasDesk());
const OUT = { checked: false, connected: false, needsPermission: false, name: "" };
let outboxCheck = null;
export function ensureOutbox(force = false) {
  if (!outboxCheck || force) outboxCheck = restoreOutbox().then((s) => { Object.assign(OUT, s, { checked: true }); watchIndex(); return OUT; });
  return outboxCheck;
}
export const outboxInfo = () => ({ ...OUT });
// Both open a Chrome prompt, so both come straight from a click.
export async function linkOutbox() {
  try {
    Object.assign(OUT, OUT.needsPermission ? await grantOutbox() : await connectOutbox(), { checked: true });
  } catch { return OUT; }
  watchIndex();
  if (OUT.connected) {
    const r = await syncOutbox();
    toast(t("post.local.synced", { n: r.posts }));
    copyCutsForPhone().catch(() => {});
  }
  return OUT;
}

// The decisions, as Claude reads them in the post's folder (brandlab.json).
export function decisionsFor(c) {
  const p = postingOf(c);
  const fileOf = (id) => p.versions.find((v) => v.id === id)?.local?.file || "";
  return {
    about: "Ditulis oleh Brandlab: keputusan tim dan catatan klien untuk post ini. Baca sebelum membuat versi berikutnya.",
    code: videoCode(c),
    trialOf: c.trialOf ? videoCode(getContent(c.trialOf)) : "",
    trialReel: !!p.trialReel,
    status: postingState(c),
    statusLabel: stateLabel(c),
    title: c.title || "",
    date: c.scheduleDate || "",
    time: p.time || "",
    type: p.type || "",
    caption: c.caption || "",
    cover: p.cover || "",
    final: fileOf(p.finalId),
    versions: p.versions.map((v) => ({ file: v.local?.file || v.name || "", status: v.status })),
    // id: put it in post.json "done" once fixed. from: "winson" or "klien".
    notes: (p.notes || []).map((n) => noteForEditor(p, n)),
    client: p.client ? { file: fileOf(p.client.versionId), status: p.client.status, name: p.client.name || "" } : null,
    // "Send to editor": { status, requestedAt, version, message, noteIds } — the same
    // request permintaan-editor.json lists while it is "requested".
    editor: p.editor || null,
    // "Ask editor to make thumbnail": { status, requestedAt, version, at (seconds), message } —
    // answered by a thumbnail-N.jpg in this folder.
    thumbnail: p.thumb || null,
    updatedAt: new Date().toISOString(),
  };
}
// Written after every decision here, and — through the store watcher below —
// whenever one arrives from elsewhere (the client's review link, another
// device), each folder only when its content changed.
const written = new Map(); // contentId → what brandlab.json last said
export function writeBack(contentId) {
  const c = getContent(contentId);
  const key = c?.posting?.local?.key;
  if (!key || !OUT.connected || !editsHere(c)) return;
  const { updatedAt, ...data } = decisionsFor(c);
  written.set(contentId, JSON.stringify(data));
  // An editor's laptop makes the folder of a piece it took over from the
  // Mac, so their Claude finds it with its notes.
  writeDecisions(key, { ...data, updatedAt }, { create: !isWepekaDesk() && !isOut(c) }).catch((e) => { written.delete(contentId); console.warn("[posting] brandlab.json not written", e); });
}
function writeBackChanged() {
  for (const b of listBrands()) {
    for (const c of listContent(b.id)) {
      if (!c.posting?.local?.key || !editsHere(c)) continue;
      const { updatedAt, ...data } = decisionsFor(c);
      // As it was when this tab started — except a request for the editor
      // sent from the phone, which the folder may not have yet, and on an
      // editor's laptop every piece once (the ones it took over from the Mac
      // have no folder here yet).
      if (!written.has(c.id) && isWepekaDesk() && c.posting.editor?.status !== "requested" && c.posting.thumb?.status !== "requested") { written.set(c.id, JSON.stringify(data)); continue; }
      if (written.get(c.id) !== JSON.stringify(data)) writeBack(c.id);
    }
  }
}

// Where a piece's files go in the folder: the one it already has, or
// "<brand>/<code> <date> <title>" for Claude to make.
// Chrome's folder reader skips a name ending in "." or a space, so a title
// like '"Logo itu…" Nggak.' made a folder Brandlab never saw: those go too.
export const cleanName = (s) => String(s || "").replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim().slice(0, 90).replace(/[.\s]+$/, "");
export function folderKeyOf(c) {
  const p = postingOf(c);
  if (p.local?.key) return p.local.key;
  // Where its raw footage already landed (js/footage-mac.js): the cuts go there too.
  if (c.footageMac) return c.footageMac;
  const brand = getBrand(c.brandId);
  const used = listContent(c.brandId).map((x) => x.posting?.local?.key).find(Boolean);
  const brandFolder = used ? used.split("/")[0] : cleanName(brand?.name) || "Brand";
  return `${brandFolder}/${cleanName([videoCode(c), c.scheduleDate, c.title || t("common.untitled")].filter(Boolean).join(" "))}`;
}

// daftar-video.json at the top of the folder: every coded piece, so the
// owner can say "KP-12" to Claude and Claude knows what and where.
export function videoIndex() {
  const items = [];
  for (const b of listBrands()) {
    for (const c of listContent(b.id).filter((x) => x.videoNo && codedPiece(x) && editsHere(x))) {
      const p = postingOf(c);
      const parent = c.trialOf ? getContent(c.trialOf) : null;
      items.push({
        code: videoCode(c), brand: b.name, title: c.title || "",
        date: c.scheduleDate || "", time: p.time || "", type: p.type || (c.format || "").toLowerCase(),
        status: postingState(c), statusLabel: stateLabel(c), step: c.status,
        caption: c.caption || "", script: (parent || c).script || "", idea: (parent || c).idea || "",
        folder: folderKeyOf(c), hasFolder: !!p.local?.key,
        trialOf: parent ? videoCode(parent) : "",
        trials: listContent(b.id).filter((x) => x.trialOf === c.id).map(videoCode).filter(Boolean),
        trialReel: !!p.trialReel,
        versions: p.versions.map((v) => ({ file: v.local?.file || v.name || "", status: v.status, here: !!v.local && holdsHere(c, v) })),
        // The name for Claude's next cut in this folder (add .mp4, or a folder for slides).
        nextVersion: `v${p.versions.length + 1}`,
        final: p.versions.find((v) => v.id === p.finalId)?.local?.file || "",
        cover: p.cover || "",
        // The shoot's raw clips from the client's crew (in their Drive); in
        // <folder>/footage/ once "Salin ke Mac" was pressed (footageToMac).
        footage: (c.footage?.files || []).map((f) => macName(f.name)),
        footageToMac: !!(c.footage?.files?.length && wantsMac(c.id)),
      });
    }
  }
  items.sort((a, b) => `${a.date || "9999"}${a.time}${a.code}`.localeCompare(`${b.date || "9999"}${b.time}${b.code}`));
  return {
    about: "Ditulis oleh Brandlab. Semua konten Instagram dari Creator dengan kodenya. Pengguna menyebut kode (mis. KP-12): cari di sini, lalu taruh hasil edit di 'folder' (buat kalau belum ada). Huruf di belakang (KP-12B) = video trial. 'footage' = video mentah hasil syuting tim klien (bahan editnya), disimpan di Google Drive klien. Baru disalin ke '<folder>/footage/' kalau diminta: tombol 'Salin ke laptop' di Antrean Video > Footage (per video), di laptop yang memegang folder ini. Kalau folder footage belum ada/belum lengkap, minta pengguna menekan tombol itu di Brandlab (atau tekan sendiri lewat Chrome), tunggu sampai 'Semua N di laptop'.",
    items,
  };
}
let lastIndex = "";
let indexTimer = null;
let indexWatch = null;
function writeIndexSoon() {
  clearTimeout(indexTimer);
  indexTimer = setTimeout(() => {
    if (!OUT.connected || !hasDesk()) return;
    writeBackChanged();
    writeEditorQueue();
    copyFootageSoon();
    const data = videoIndex();
    const sig = JSON.stringify(data);
    if (sig === lastIndex) return;
    lastIndex = sig;
    writeRootFile("daftar-video.json", JSON.stringify({ ...data, updatedAt: new Date().toISOString() }, null, 2))
      .catch((e) => { lastIndex = ""; console.warn("[posting] daftar-video.json not written", e); });
  }, 1200);
}
// The shoot's raw clips from the client's crew, into a piece's folder
// (js/footage-mac.js) — only the pieces asked for with "Salin ke Mac"
// (owner, 2026-11-13: "Copy pas mau edit"); the rest stay in the client's
// Drive. A wish on a piece that has gone out since is let go, so a folder
// cleared after posting doesn't fill up again.
const askedHere = new Set(); // asked in this tab: copied even when already out
export function copiesFootageToMac(c) {
  if (!c?.footage?.files?.length) return false;
  if (askedHere.has(c.id)) return true;
  if (!wantsMac(c.id)) return false;
  if (postingState(c) !== "published") return true;
  wishMac(c.id, false); // out now: let it go
  return false;
}
const withFootage = () => listBrands().flatMap((b) => listContent(b.id).filter((c) => editsHere(c) && copiesFootageToMac(c)));
// "Salin ke Mac" (Antrean → Footage, the Syuting step): from a click, since
// a folder not connected yet opens Chrome's prompt.
export async function copyFootageToMac(contentId) {
  const c = getContent(contentId);
  if (!c?.footage?.files?.length || !macFootage(c)) return false;
  if (!OUT.connected) await linkOutbox();
  if (!OUT.connected) return false;
  askedHere.add(c.id);
  if (postingState(c) !== "published") wishMac(c.id);
  freshLook(c.id);
  copyFootageSoon();
  writeIndexSoon(); // daftar-video.json: footageToMac
  return true;
}
function copyFootageSoon() {
  if (!OUT.connected || !hasDesk() || !withFootage().length) return;
  syncFootageToMac(withFootage, {
    keyOf: folderKeyOf,
    remember: (c, key) => { if (!c.posting?.local?.key && c.footageMac !== key) setContentQuiet(c.id, { footageMac: key }); },
  }).catch((e) => console.warn("[posting] footage to Mac", e));
}
function watchIndex() {
  if (!OUT.connected || !hasDesk()) return;
  writeIndexSoon();
  if (!indexWatch) indexWatch = onStoreChange(writeIndexSoon);
}

// One more cut of the same piece to try as an Instagram trial reel: KP-12B,
// KP-12C … Its own videos, cover, caption and time; same day to start.
export function createTrial(contentId) {
  const base = getContent(contentId);
  const parent = base?.trialOf ? getContent(base.trialOf) || base : base;
  if (!parent || !teamOn(parent)) return null;
  ensureVideoCodes();
  const letter = nextTrialLetter(parent.id, listContent(parent.brandId, { includeArchived: true, includeDeleted: true }));
  if (!letter) return null;
  const c = createContent(parent.brandId, { ...trialFields(parent, letter, parent.title || t("common.untitled")), posting: { versions: [], notes: [], type: "reels", time: postingOf(parent).time || "", trialReel: true } });
  if (c) toast(t("post.trial.made", { code: videoCode(c) }));
  return c;
}

// Copies a code for the chat with Claude.
export async function copyCode(code) {
  if (!code) return;
  try { await navigator.clipboard.writeText(code); } catch { /* the toast still shows it */ }
  toast(t("post.code.copied", { code }));
}

// Is this person's Google Drive connected? Asked once, then kept for the tab.
const DRIVE = { checked: false, connected: false, email: "", reason: "" };
let driveCheck = null;
function checkDrive(force = false) {
  if (!driveCheck || force) {
    driveCheck = driveStatus().then((s) => {
      Object.assign(DRIVE, { checked: true, connected: s.connected, email: s.email || "", reason: s.reason || "" });
      return DRIVE;
    });
  }
  return driveCheck;
}

// Connecting leaves the page for Google's consent screen; this note says
// which piece to reopen when Google sends the person back.
const AFTER_DRIVE = "posting:afterDrive";
// What Google's page will look like, said before it opens (2026-12-29: one
// account came back from it three times without allowing). It names
// wepeka.com, never Brandlab, and Cancel sits right beside Continue.
// `lead`: why this shows.
function googleGuide({ title, lead, go: goLabel }) {
  return new Promise((resolve) => {
    const overlay = openModal({
      title,
      bodyHTML: `<div class="drv-guide">
        <p>${lead}</p>
        <ol>${[1, 2, 3].map((n) => `<li>${t(`post.drive.guide.${n}`)}</li>`).join("")}</ol>
        <p class="drv-guide-safe">${icon("lock", { size: 14 })}<span>${t("post.drive.guide.safe")}</span></p>
      </div>`,
      footHTML: `<button type="button" class="btn btn-secondary" data-cancel>${t("common.cancel")}</button>
        <button type="button" class="btn btn-primary" data-go>${goLabel}</button>`,
    });
    qs("[data-cancel]", overlay).addEventListener("click", () => { closeOverlay(overlay); resolve(false); });
    qs("[data-go]", overlay).addEventListener("click", () => { closeOverlay(overlay); resolve(true); });
  });
}
async function goConnect(contentId, asked = false) {
  if (!asked && !await googleGuide({ title: t("post.drive.guide.title"), lead: t("post.drive.guide.lead"), go: t("post.drive.guide.go") })) return;
  try { sessionStorage.setItem(AFTER_DRIVE, JSON.stringify({ contentId: contentId || "", at: Date.now() })); } catch { /* still connects */ }
  try {
    await connectDrive(location.hash);
  } catch (e) {
    toast(e.code === "setup" ? t("post.drive.setup") : e.code === "inactive" ? t("post.drive.inactive") : t("post.toast.uploadFailed"), "error");
  }
}
// The signed-in person's own Drive (a client keeps the cuts sent to them there).
export const driveInfo = () => ({ ...DRIVE });
export const ensureDrive = (force = false) => checkDrive(force);
export const connectOwnDrive = () => goConnect("");
// Pengaturan → Sambungan's "Putuskan". True when it's disconnected.
export async function disconnectOwnDrive() {
  if (UPLOADS.size) { toast(t("conn.drive.busy"), "error"); return false; }
  const ok = await confirmDialog({ title: t("conn.drive.offTitle"), message: t("conn.drive.offBody"), confirmLabel: t("meta.disconnect"), danger: true });
  if (!ok) return false;
  try {
    await disconnectDrive();
  } catch {
    toast(t("conn.drive.offFailed"), "error");
    await checkDrive(true);
    return false;
  }
  await checkDrive(true);
  toast(t("conn.drive.offDone"));
  return true;
}
async function askConnect(contentId) {
  const ok = await googleGuide({ title: t("post.drive.askTitle"), lead: t("post.drive.guide.lead"), go: t("post.drive.guide.go") });
  if (ok) goConnect(contentId, true);
}

// Back from Google (/?drive=…, api/_drive.js finishConnect): says how it
// went to whoever left, a client too, and takes the word off the address.
// Not connected: why, what to press this time, and the way back in.
export async function handleDriveReturn() {
  const params = new URLSearchParams(location.search);
  const result = params.get("drive");
  if (!result) return;
  params.delete("drive");
  const left = params.toString();
  history.replaceState(null, "", `${location.pathname}${left ? `?${left}` : ""}${location.hash}`);
  let note = null;
  try { note = JSON.parse(sessionStorage.getItem(AFTER_DRIVE) || "null"); sessionStorage.removeItem(AFTER_DRIVE); } catch { /* nothing to resume */ }
  const contentId = note && Date.now() - note.at < 30 * 60 * 1000 ? note.contentId || "" : "";
  // The Drive itself has the last word, not the address: a reload of
  // Google's return says "failed" for a Drive that is connected.
  const d = await checkDrive(true);
  if (d.connected) {
    toast(t("post.drive.connected", { email: d.email }));
    if (contentId && getContent(contentId)) openPosting({ contentId });
    return;
  }
  const why = ["cancelled", "scope", "expired"].includes(result) ? result : "failed";
  const again = await googleGuide({ title: t("post.drive.notYet"), lead: t(`post.drive.ret.${why}`), go: t("post.drive.again") });
  if (again) goConnect(contentId, true);
}

// Uploads running in this tab, by piece: { label, pct }. A big video takes
// minutes, so the drawer can be closed meanwhile; closing the TAB would cut
// it off, hence the leave warning.
const UPLOADS = new Map();
const uploadWatchers = new Set();
const tellWatchers = (contentId, done) => uploadWatchers.forEach((fn) => fn(contentId, done));
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (e) => {
    if (!UPLOADS.size) return;
    e.preventDefault();
    e.returnValue = "";
  });
}

// None of these is a stage's colour (js/stage-colors.js), except "ready",
// which IS the Upload stage: blue used to mean both Script and Perlu dicek,
// orange both Syuting and Perlu revisi (owner, 2026-12-30: "dari jauh kita
// udah tahu itu apa").
const STATE_COLOR = {
  none: "var(--text-faint)", review: "#FF7AC6", client: "#2EC4B6", revision: "#FF5247", ready: "#36D27F",
  scheduled: "#C6E548", published: "#E9E2D6", failed: "#FF5F57",
};
const STATE_ICON = { none: "upload", review: "eye", client: "users", revision: "refresh", ready: "check", scheduled: "clock", published: "instagram", failed: "x" };

// A piece can hold only part of `posting`: the server saved just the
// client's Drive folder when the crew started uploading footage on a piece
// with no cut yet (2026-11-10, QKC-30), and Create stopped loading. So the
// two lists are always there, whatever else is.
const postingOf = (c) => {
  const p = c?.posting;
  if (!p) return { versions: [], notes: [] };
  if (Array.isArray(p.versions) && Array.isArray(p.notes)) return p;
  return { ...p, versions: Array.isArray(p.versions) ? p.versions : [], notes: Array.isArray(p.notes) ? p.notes : [] };
};
const latestOf = (p) => p.versions[p.versions.length - 1] || null;
const versionLabel = (v) => (v.n ? t("post.v.revision", { n: v.n }) : t("post.v.original"));

export function postingState(c) {
  const p = postingOf(c);
  if (isClientView(c)) return clientStateOf(c, p);
  if (p.ig?.state === "published" || (c.status === "published" && p.versions.length)) return "published";
  if (p.ig?.state === "failed") return "failed";
  if (p.ig?.state === "scheduled") return "scheduled";
  const last = latestOf(p);
  if (!last) return "none";
  // Sent to the client's review link and not answered yet.
  if (p.client?.status === "waiting" && p.client.versionId === last.id) return "client";
  // Someone working alone reviews their own cut: the newest one is simply
  // the one to post, no "Perlu dicek" to click through first.
  if (last.status === "pending") return isSoloBrand(c) ? "ready" : "review";
  if (p.finalId && p.versions.some((v) => v.id === p.finalId && v.status === "approved")) return "ready";
  return "revision";
}

setSoloCheck((c) => isSoloBrand(c));

// A brand nobody else works on: no Kerja Tim member and not Wepeka's own
// desk (owner, 2026-11-24: "Untuk pengguna individu, jangan memaksakan
// workflow approval yang tidak diperlukan"). Approving stays possible, it's
// just never a step they have to take.
export function isSoloBrand(x) {
  // A piece names its brand; anything else must already be a brand (an id
  // or the doc) — a bare piece without brandId is never taken for one.
  const b = typeof x === "string" ? getBrand(x) : x?.brandId ? getBrand(x.brandId) : x && "ownerId" in x ? x : null;
  return !!b && !isWepekaDesk() && !(Array.isArray(b.memberIds) && b.memberIds.length);
}

// The words follow the review flow: Sedang diedit → Menunggu review →
// Perlu revisi → Review ulang → Disetujui → Siap upload → Terjadwal →
// Sudah tayang. The keys (and the colours, filters) stay the same.
function stateLabel(c, key = postingState(c)) {
  if (isClientView(c)) return t(`post.cst.${key}`);
  const p = postingOf(c);
  if (key === "none" && c?.status === "editing") return t("post.state.editing");
  if (key === "review") {
    const s = approvalStand(getBrand(c.brandId), p, latestOf(p));
    if (s.need.length > 1 && s.list.length) return t("post.appr.partly", { n: s.need.length - s.missing.length, all: s.need.length });
  }
  if (key === "review" && (latestOf(p)?.n || 0) > 0) return t("post.state.rereview");
  if (key === "ready") return t(c?.scheduleDate && String(c?.caption || "").trim() ? "post.state.readyUpload" : isSoloBrand(c) ? "post.state.readySolo" : "post.state.ready");
  return t(`post.state.${key}`, { time: p.time || "" }).trim();
}

// Where a piece stands for its client: sent and waiting on them, being
// fixed, approved, then Wepeka's schedule and post; before any cut is sent,
// "being made".
function clientStateOf(c, p) {
  if (p.ig?.state === "published" || c.status === "published") return "published";
  if (p.ig?.state === "scheduled") return "scheduled";
  const cl = p.client;
  if (!cl || !p.versions.some((v) => v.id === cl.versionId)) return "none";
  return cl.status === "waiting" ? "client" : cl.status === "approved" ? "ready" : "revision";
}

// The piece as its client sees it: only the cuts sent to them, each with
// its copy in their Drive, and its state from their side.
function clientPosting(p) {
  const cl = p.client;
  const versions = p.versions.filter((v) => p.previews?.[v.id]?.drive?.length).map((v) => {
    const pv = p.previews[v.id];
    const status = v.id === cl?.versionId ? ({ waiting: "pending", revision: "revision", approved: "approved" }[cl.status] || "pending") : v.id === p.finalId ? "approved" : "revision";
    return { ...v, local: undefined, url: undefined, kind: pv.kind || "video", status, drive: { id: pv.drive[0].id }, driveFiles: pv.drive, poster: pv.poster || "" };
  });
  return { ...p, versions, finalId: versions.some((v) => v.id === p.finalId) ? p.finalId : null };
}
export const clientCutCount = (c) => clientPosting(postingOf(c)).versions.length;
// The still the client's gallery shows: the cover of the cut sent last.
export function clientPosterOf(c) {
  const p = postingOf(c);
  const pv = p.previews?.[p.client?.versionId] || p.previews?.[p.finalId];
  return pv?.poster || (pv?.kind && pv.kind !== "video" ? pv.drive?.[0]?.id : "") || "";
}

// Only Instagram pieces, and not old posts that went out before this existed.
const tracked = (c) => canUsePosting(c) && (!c.platform || /instagram/i.test(c.platform)) && !(c.status === "published" && !postingOf(c).versions.length);

// Calendar card (week view, a phone's picked day): one line under the step.
export function postingBadgeHTML(c) {
  if (!tracked(c)) return "";
  if (UPLOADS.has(c.id)) return `<span class="pst-badge is-uploading" style="--pst:${STATE_COLOR.review}">${icon("upload", { size: 11 })}${t("post.state.uploading")}</span>`;
  const key = postingState(c);
  const n = postingOf(c).versions.length;
  const code = videoCode(c);
  return `<span class="pst-badge is-${key}" style="--pst:${STATE_COLOR[key]}">${code ? `<em class="pst-badge-code">${escapeHtml(code)}</em>` : ""}${icon(STATE_ICON[key], { size: 11 })}${escapeHtml(stateLabel(c, key))}${n > 1 ? `<b>${n}</b>` : ""}</span>`;
}

// Month grid chip: just the coloured mark, the title says the rest.
export function postingDotHTML(c) {
  if (!tracked(c)) return "";
  const key = postingState(c);
  if (key === "none") return "";
  return `<span class="pst-dot" style="--pst:${STATE_COLOR[key]}" title="${escapeHtml(stateLabel(c, key))}">${icon(STATE_ICON[key], { size: 9 })}</span>`;
}

// For the Antrean Video page (js/views/posting-queue.js).
export const versionLabelOf = (v) => (v ? versionLabel(v) : "");
export const latestVersion = (c) => latestOf(postingOf(c));
export const stateColor = (key) => STATE_COLOR[key];
export const stateLabelOf = (c) => stateLabel(c);

// Sent to the client or not (owner, 2026-11-14: "aku bingung di brandlab
// mana yang sudah aku kirim client yang mana yang belum, bisa kamu kasih
// tanda?"). A cut counts as sent while it's the one the client holds or its
// copy still sits in their Drive. Wepeka's side only, on brands with a Klien,
// until the piece is scheduled or posted.
const sentToClient = (p, v) => !!v && (p.client?.versionId === v.id || !!p.previews?.[v.id]);
export function clientSendMark(c) {
  if (!c || isClientView(c) || !canUsePosting(c)) return null;
  const p = postingOf(c);
  const last = latestOf(p);
  if (!last || (!p.client && !clientsOf(getBrand(c.brandId)).length)) return null;
  if (["scheduled", "published", "failed"].includes(postingState(c))) return null;
  const cl = p.client;
  const held = cl ? p.versions.find((x) => x.id === cl.versionId) : null;
  if (held && held.id === last.id) {
    const st = cl.status === "approved" ? "approved" : cl.status === "revision" ? "revision" : "waiting";
    return { key: "sent", st, label: t(`post.mark.${st}`), title: t(cl.sentAt ? "post.mark.sentTitle" : "post.mark.sentTitleNoTime", { label: versionLabel(last), when: cl.sentAt ? timeLabel(cl.sentAt) : "" }) };
  }
  if (held) return { key: "newer", label: t("post.mark.newer", { label: versionLabel(last) }), title: t(cl.sentAt ? "post.mark.newerTitle" : "post.mark.newerTitleNoTime", { label: versionLabel(held), when: cl.sentAt ? timeLabel(cl.sentAt) : "" }) };
  return { key: "none", label: t("post.mark.none"), title: t("post.mark.noneTitle") };
}

// ---------------------------------------------------------------- editor
// "Send to editor" (owner, 2026-11-02): his notes on the newest cut go to
// Claude, who edits the piece and drops the next version in the Mac folder.
// Stored as posting.editor = { status: "requested"|"done"|"cancelled",
// requestedAt, version, message, noteIds, doneAt|cancelledAt }; Claude reads
// it from permintaan-editor.json and brandlab.json (js/outbox-sync.js).
// Only his account ever sees any of it — checked here again, on its own.
const EDITOR_COLOR = { pending: "#FF2E93", delivered: "#3B9BFF" };
// Where the request goes: this laptop's folder, or another editor's laptop
// (brandEditorOf / posting.local.by), which picks it up while its Antrean
// is open in Chrome there.
function workerHintHTML(c) {
  if (editsHere(c)) return OUT.connected ? "" : `<p class="pst-hint">${icon("info", { size: 13 })}${t("post.editor.phoneHint")}</p>`;
  return `<p class="pst-hint">${icon("users", { size: 13 })}${t("post.editor.who", { name: escapeHtml(workerName(c)) })}</p>`;
}
function sentLine(c, key) {
  if (!editsHere(c)) return t("post.editor.sentTo", { name: workerName(c) });
  return t(OUT.connected ? key : "post.editor.phoneHint");
}

// The chip for the drawer and the gallery tile, in place of the state:
// waiting at the editor, then "Revisi N masuk" until that cut is decided.
export function editorChip(c) {
  if (!c || !worksOn(c)) return null;
  const p = postingOf(c);
  const ed = p.editor;
  if (ed?.status === "requested") return { key: "pending", label: t("post.editor.pending"), color: EDITOR_COLOR.pending, icon: "clock" };
  const last = latestOf(p);
  if (ed?.status === "done" && last?.status === "pending" && p.versions.indexOf(last) > editorVersionIndex(p.versions, ed.version)) {
    return { key: "delivered", label: t("post.editor.delivered", { n: last.n }), color: EDITOR_COLOR.delivered, icon: "check" };
  }
  return null;
}

const openNotesOf = (p, v) => (p.notes || []).filter((n) => n.versionId === v.id && !n.done).sort(byTime);

// Under the newest cut's notes: the button, its small form (a message, the
// open notes ticked), or — once sent — where it stands and "Batalkan".
// Only for cuts in the Mac folder, which is where Claude delivers.
export function editorBlockHTML(c, ui = {}) {
  if (!c || !worksOn(c)) return "";
  const p = postingOf(c);
  const last = latestOf(p);
  if (!p.local?.key || !last?.local || postingState(c) === "published") return "";
  if (p.editor?.status === "requested") {
    return `<div class="pst-editor">
        <span class="pst-badge" style="--pst:${EDITOR_COLOR.pending}">${icon("clock", { size: 11 })}${t("post.editor.pending")}</span>
        <button type="button" class="pst-link" id="pst-ed-undo">${t("post.editor.cancel")}</button>
        ${workerHintHTML(c)}
      </div>`;
  }
  const send = (key, id) => `<button type="button" class="cl-cta pst-cta" id="${id}"><span>${t(key)}</span><span class="cl-cta-dot pst-dot-editor">${icon("send", { size: 16 })}</span></button>`;
  if (!ui.editorOpen) return `<div class="pst-editor">${send("post.editor.send", "pst-ed-open")}${editsHere(c) ? "" : workerHintHTML(c)}</div>`;
  const draft = ui.edDraft || { msg: "", off: [] };
  const open = openNotesOf(p, last);
  return `<div class="pst-editor-form">
      <label class="pst-sub" for="pst-ed-msg">${t("post.editor.msg")}</label>
      <textarea class="textarea" id="pst-ed-msg" rows="2" placeholder="${escapeHtml(t("post.editor.msgPh"))}">${escapeHtml(draft.msg)}</textarea>
      ${open.length ? `<span class="pst-sub">${t("post.editor.notes")}</span>
      <div class="pst-ed-notes">${open.map((n) => `<label class="pst-ed-note"><input type="checkbox" data-ed-note="${escapeHtml(n.id)}" ${draft.off.includes(n.id) ? "" : "checked"}><b>${noteWhen(n)}</b><span>${escapeHtml(n.text)}</span></label>`).join("")}</div>`
        : `<p class="pst-hint">${icon("info", { size: 13 })}${t("post.editor.noNotes")}</p>`}
      <div class="pst-decide">${send("post.editor.confirm", "pst-ed-send")}<button type="button" class="btn btn-ghost btn-sm" id="pst-ed-close">${t("common.cancel")}</button></div>
    </div>`;
}

// Saved like every other decision (Firestore, brandlab.json through the
// drawer's repaint) and listed for Claude at once when the folder is here;
// from the phone, the Mac lists it on its next look at the folder.
function sendToEditor(contentId, { message, noteIds }) {
  const c = getContent(contentId);
  const p = postingOf(c);
  const last = latestOf(p);
  if (!worksOn(c) || !p.local?.key || !last?.local) return false;
  const editor = { status: "requested", requestedAt: new Date().toISOString(), version: editorVersionOf(last), message, noteIds };
  // Asking for a new cut is asking for changes: an unchecked cut stops waiting in "Perlu dicek".
  const versions = p.versions.map((x) => (x.id === last.id && x.status === "pending" ? { ...x, status: "revision" } : x));
  updateContent(contentId, { posting: { ...p, versions, editor } });
  writeEditorQueue();
  toast(sentLine(c, "post.editor.sent"));
  return true;
}

function cancelEditor(contentId) {
  const c = getContent(contentId);
  const p = postingOf(c);
  if (!worksOn(c) || p.editor?.status !== "requested") return;
  updateContent(contentId, { posting: { ...p, editor: { ...p.editor, status: "cancelled", cancelledAt: new Date().toISOString() } } });
  writeEditorQueue();
  toast(t("post.editor.cancelled"));
}

// "Ask editor to make thumbnail" (owner, 2026-11-02), next to the covers:
// the same queue as Send to editor, answered by a thumbnail-N.jpg in the
// folder, which becomes the chosen cover (js/outbox-sync.js planSync).
export function thumbBlockHTML(c, ui = {}) {
  if (!c || !worksOn(c)) return "";
  const p = postingOf(c);
  const last = latestOf(p);
  if (!p.local?.key || last?.kind !== "video" || postingState(c) === "published") return "";
  if (p.thumb?.status === "requested") {
    return `<div class="pst-editor is-thumb">
        <span class="pst-badge" style="--pst:${EDITOR_COLOR.pending}">${icon("clock", { size: 11 })}${t("post.thumb.pending")}</span>
        <button type="button" class="pst-link" id="pst-th-undo">${t("post.editor.cancel")}</button>
        ${workerHintHTML(c)}
      </div>`;
  }
  if (!ui.thumbOpen) return `<button type="button" class="btn btn-secondary btn-sm pst-th-ask" id="pst-th-open">${icon("image", { size: 14 })}${t("post.thumb.ask")}</button>`;
  const draft = ui.thDraft || { msg: "", frame: true };
  return `<div class="pst-editor-form">
      <label class="pst-sub" for="pst-th-msg">${t("post.editor.msg")}</label>
      <textarea class="textarea" id="pst-th-msg" rows="2" placeholder="${escapeHtml(t("post.thumb.msgPh"))}">${escapeHtml(draft.msg)}</textarea>
      <label class="pst-ed-note"><input type="checkbox" id="pst-th-frame" ${draft.frame ? "checked" : ""}><span>${t("post.thumb.useFrame", { time: `<b id="pst-th-time">${clock(ui.t)}</b>` })}</span></label>
      <div class="pst-decide"><button type="button" class="cl-cta pst-cta" id="pst-th-send"><span>${t("post.editor.confirm")}</span><span class="cl-cta-dot pst-dot-editor">${icon("send", { size: 16 })}</span></button><button type="button" class="btn btn-ghost btn-sm" id="pst-th-close">${t("common.cancel")}</button></div>
    </div>`;
}

function askThumbnail(contentId, { message, at, vid }) {
  const c = getContent(contentId);
  const p = postingOf(c);
  const last = latestOf(p);
  if (!worksOn(c) || !p.local?.key || !last?.local) return false;
  // The frame is from the cut on screen; without one, the newest.
  const from = p.versions.find((x) => x.id === vid && x.local && x.kind === "video") || last;
  const thumb = { status: "requested", requestedAt: new Date().toISOString(), version: editorVersionOf(from), at, message, had: [...(p.covers || [])] };
  updateContent(contentId, { posting: { ...p, thumb } });
  writeEditorQueue();
  toast(sentLine(c, "post.thumb.sent"));
  return true;
}

function cancelThumbnail(contentId) {
  const c = getContent(contentId);
  const p = postingOf(c);
  if (!worksOn(c) || p.thumb?.status !== "requested") return;
  updateContent(contentId, { posting: { ...p, thumb: { ...p.thumb, status: "cancelled", cancelledAt: new Date().toISOString() } } });
  writeEditorQueue();
  toast(t("post.thumb.cancelled"));
}

// ---------------------------------------------------------------- approval
// Who I am on a brand, for "Disetujui oleh …" and my notes.
const myName = (brand) => { const m = brand?.members?.[currentUid()]; return m?.name || m?.email || currentName() || brand?.ownerName || ""; };
// Naming who has to approve (owner, 2026-12-29: "admin bisa edit"): the
// brand's owner, Wepeka's team, and a Kerja Tim Admin. Same in firestore.rules.
export function canSetApprovers(x) {
  const b = brandOfC(x);
  if (!b || isClientView(b) && !b.members?.[currentUid()]) return false;
  return b.ownerId === currentUid() || teamOn(b) || (!b.members?.[currentUid()]?.klien && roleOfMember(b.members?.[currentUid()]) === "admin");
}
// This cut waits on ME: unchecked, and I'm one who approves and haven't yet.
export function waitsOnMe(c) {
  const p = postingOf(c);
  const last = latestOf(p);
  if (postingState(c) !== "review" || !last) return false;
  const b = getBrand(c.brandId);
  return canApproveCut(b, currentUid()) && !approvalsOf(p, last).some((a) => a.uid === currentUid());
}
// Notes still open on the cut that counts now (the final one, else the newest).
export function openNoteCount(c) {
  const p = isClientView(c) ? clientPosting(postingOf(c)) : postingOf(c);
  const v = p.versions.find((x) => x.id === p.finalId) || latestOf(p);
  return v ? p.notes.filter((n) => n.versionId === v.id && !n.done).length : 0;
}
// "Winson, Rina" for a tile or a card; "" before anyone approved.
export function approvedByLine(c) {
  const p = postingOf(c);
  const v = p.versions.find((x) => x.id === p.finalId) || latestOf(p);
  const names = approvalsOf(p, v).map((a) => a.name || (a.by === "client" ? t("post.note.client") : "")).filter(Boolean);
  return names.length ? t("post.appr.by", { names: names.join(", ") }) : "";
}

// One decision on one cut — the review mode's buttons and the piece's page.
// Approving counts for this account; the cut becomes the one that gets
// posted once everyone needed has approved (js/approvals.js). Asking for
// changes can carry a note at a moment of the video. Written back for
// Claude. → { complete, missing: [name] }
export function decide(contentId, vid, verdict, note) {
  const c = getContent(contentId);
  if (!c) return { complete: false, missing: [] };
  const brand = getBrand(c.brandId);
  const uid = currentUid();
  const was = postingOf(c);
  const now = Date.now();
  const n = note?.text ? newNote(brand, vid, note.t === null ? null : Math.floor(note.t || 0), note.text, now) : null;
  changePosting(contentId, (p) => {
    const q = n && !p.notes.some((x) => x.id === n.id) ? { ...p, notes: [...p.notes, n] } : p;
    if (verdict === "approve") return approveCut(brand, q, { versionId: vid, uid, name: myName(brand), now }).posting;
    if (verdict === "unapprove") return unapproveCut(brand, q, { versionId: vid, uid }).posting;
    if (verdict === "comment") return q;
    return { ...dropApproval(q, vid, uid), versions: q.versions.map((x) => (x.id === vid ? { ...x, status: "revision" } : x)), finalId: q.finalId === vid ? null : q.finalId ?? null };
  });
  const after = postingOf(getContent(contentId));
  const complete = after.finalId === vid;
  if (verdict === "approve" && complete) markFinalInDrive(was, was.finalId, vid);
  writeBack(contentId);
  if (verdict === "approve" && complete) keepClientFinal(contentId);
  return { complete, missing: approvalStand(brand, after, after.versions.find((x) => x.id === vid)).missing.map((x) => x.name) };
}
const newNote = (brand, versionId, at, text, now = Date.now()) => ({ id: `n${now.toString(36)}${Math.random().toString(36).slice(2, 5)}`, versionId, t: at, text, at: now, done: false, uid: currentUid() || "", name: myName(brand) });
export const approvedToast = (label, r) => t(r.complete ? "post.toast.approved" : "post.appr.waitToast", { label, names: r.missing.join(", ") });

// "Siapa yang menyetujui": tick the accounts; every ticked one has to approve.
export function openApprovers(brandId, { onSaved } = {}) {
  const brand = getBrand(brandId);
  if (!brand || !canSetApprovers(brand)) return;
  const on = new Set(approversOf(brand));
  const label = (x) => (x.uid === currentUid() ? t("post.appr.me", { name: myName(brand) || x.name }) : x.name || t("post.editor.someone"));
  openModal({
    title: t("post.appr.setTitle"),
    width: "min(480px, 94vw)",
    bodyHTML: `<p class="pst-appr-what">${t("post.appr.setWhat")}</p>
      <div class="pst-appr-list">${approverChoices(brand).map((x) => `<label class="pst-appr-pick ${x.may ? "" : "is-off"}"><input type="checkbox" value="${escapeHtml(x.uid)}" ${on.has(x.uid) ? "checked" : ""} ${x.may ? "" : "disabled"}><span><b>${escapeHtml(label(x))}</b><small>${x.may ? t(x.owner ? "post.appr.owner" : x.klien ? "post.note.client" : "post.appr.team") : t("post.appr.mayNot")}</small></span></label>`).join("")}</div>
      <p class="pst-hint" id="pst-appr-sum"></p>`,
    footHTML: `<button type="button" class="btn btn-ghost" data-appr-close>${t("common.cancel")}</button><button type="button" class="btn btn-primary" data-appr-save>${t("common.save")}</button>`,
    onMount: (el) => {
      const picked = () => qsa("input:checked", el).map((x) => x.value);
      const sum = () => { const n = picked().length; qs("#pst-appr-sum", el).innerHTML = `${icon("info", { size: 13 })}${t(n > 1 ? "post.appr.sumAll" : n ? "post.appr.sumOne" : "post.appr.sumNone", { n })}`; };
      qsa("input", el).forEach((x) => x.addEventListener("change", sum));
      sum();
      qs("[data-appr-close]", el).addEventListener("click", () => closeOverlay(el));
      qs("[data-appr-save]", el).addEventListener("click", () => {
        updateBrand(brandId, { approvers: { uids: picked(), at: Date.now(), by: currentUid() || "" } });
        closeOverlay(el);
        toast(t("post.appr.saved"));
        onSaved?.();
      });
    },
  });
}

// Approved here: in the client's Google Drive only that cut stays — older
// ones are deleted, as when the client approves on their link (owner,
// 2026-11-09). After the save has had a moment to reach the server.
function keepClientFinal(contentId) {
  const p = postingOf(getContent(contentId));
  if (!p.finalId || !Object.entries(p.previews || {}).some(([vid]) => vid !== p.finalId)) return;
  setTimeout(() => keepFinalOnly(contentId).catch((e) => console.warn("[posting] client Drive not tidied", e)), 2500);
}

// Creator's Edit step (owner, 2026-11-02: "di Creator fase edit diarahkan
// ke sana juga, biar gak bingung"): one card for this piece's video — its
// code to tell Claude, where it stands, how many cuts — that opens the same
// drawer as the Kalender and Antrean Video. Wherever canSeePosting says.
export function editStepVideoHTML(c) {
  if (!c || !canSeePosting(c)) return "";
  const client = isClientView(c);
  if (!client) ensureVideoCodes();
  const fresh = getContent(c.id) || c;
  const key = postingState(fresh);
  const p = client ? clientPosting(postingOf(fresh)) : postingOf(fresh);
  const code = videoCode(fresh);
  const last = latestOf(p);
  const line = client ? (last ? t("post.edit.cuts", { n: p.versions.length, label: escapeHtml(versionLabel(last)) }) : t("post.cl.emptyTitle")) : key === "none"
    ? t(worksOn(fresh) ? "post.edit.none" : "post.edit.noneOwn", { code: escapeHtml(code || "") })
    : [t("post.edit.cuts", { n: p.versions.length, label: escapeHtml(versionLabel(last)) }), last?.changeNote ? escapeHtml(last.changeNote) : ""].filter(Boolean).join(" · ");
  return `<div class="pst-edit" style="--pst:${STATE_COLOR[key]}">
      <span class="pst-edit-img" data-pst-edit-thumb="${escapeHtml(fresh.id)}">${icon(key === "none" ? "upload" : "play", { size: 20 })}</span>
      <div class="pst-edit-text">
        <div class="pst-edit-top">${code ? `<button type="button" class="pst-code is-small" data-copy-code="${escapeHtml(code)}" title="${escapeHtml(t("post.code.copy"))}">${escapeHtml(code)}${icon("copy", { size: 11 })}</button>` : ""}<span class="pst-badge is-${key}" style="--pst:${STATE_COLOR[key]}">${icon(STATE_ICON[key], { size: 11 })}${escapeHtml(stateLabel(fresh, key))}</span></div>
        <b>${t("post.edit.title")}</b>
        <small>${line}</small>
      </div>
      <button type="button" class="cl-cta pst-cta pst-edit-go" data-pst-edit-open="${escapeHtml(fresh.id)}"><span>${t(key === "none" ? "post.edit.openEmpty" : "post.edit.open")}</span><span class="cl-cta-dot">${icon("arrowRight", { size: 16 })}</span></button>
    </div>`;
}
export function wireEditStepVideo(root, { onChange } = {}) {
  qsa("[data-pst-edit-open]", root).forEach((b) => b.addEventListener("click", () => openPosting({ contentId: b.dataset.pstEditOpen, onChange })));
  qsa(".pst-edit [data-copy-code]", root).forEach((b) => b.addEventListener("click", () => copyCode(b.dataset.copyCode)));
  qsa("[data-pst-edit-thumb]", root).forEach((el) => {
    const c = getContent(el.dataset.pstEditThumb);
    if (!c) return;
    const show = (src) => { if (src && el.isConnected) { el.style.backgroundImage = `url("${src}")`; el.classList.add("has-img"); } };
    // The client: the cover of the cut sent to them, from their Drive.
    if (isClientView(c)) {
      const newer = newerThanSent(c);
      const poster = !newer && !clientDriveGap(c) ? clientPosterOf(c) : "";
      if (newer) show(newer);
      if (poster) clientVideoURL(c, poster).then(show).catch(() => {});
      return;
    }
    const key = c.posting?.local?.key;
    const last = latestOf(postingOf(c));
    if (key && last?.local && OUT.connected && holdsHere(c, last)) {
      const small = smallInstead(c);
      if (small) show(small);
      else outboxThumb(key, last, c.posting.cover).then(show).catch(() => {});
    } else if (usesOutbox(c) && key && !OUT.checked) {
      ensureOutbox().then(() => { if (OUT.connected && el.isConnected) wireEditStepVideo(root, { onChange }); });
    } else {
      // Everyone else: its thumbnail, or the still saved next to the cut in Drive.
      if (isImageSrc(c.thumbnail)) show(c.thumbnail);
      else posterURL(c)?.then(show).catch(() => {});
    }
  });
}

// The row the calendar adds to a day's menu.
export const uploadMenuItemHTML = (brandId) => (canUsePosting(brandId) ? `<button data-posting-upload>${icon("upload", { size: 15 })}${t("post.menu.upload")}</button>` : "");

// ---------------------------------------------------------------- review

export function reviewQueue() {
  return listBrands().filter((b) => canUsePosting(b)).flatMap((b) => listContent(b.id).filter(waitsOnMe).map((c) => ({ brand: b, c })));
}

export function reviewButtonHTML() {
  const n = reviewQueue().length;
  return n ? `<button type="button" class="btn btn-secondary pst-review-btn" id="pst-review" aria-label="${escapeHtml(t("post.review.btn", { n }))}">${icon("eye", { size: 15 })}<b>${n}</b><span class="pst-review-l">${t("post.review.label")}</span></button>` : "";
}

// The calendar's hook: the review list.
let lastSync = 0;
export function wirePosting(root, { brandId } = {}) {
  if (!canUsePosting(brandId)) return;
  ensureVideoCodes();
  if (usesOutbox(brandId) && Date.now() - lastSync > 30_000) {
    lastSync = Date.now();
    ensureOutbox().then((o) => { if (o.connected) syncOutbox().then(() => copyCutsForPhone()).catch(() => {}); });
  }
  const btn = qs("#pst-review", root);
  if (!btn) return;
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const r = btn.getBoundingClientRect();
    const menu = openMenu(btn, { className: "pst-review-menu", top: r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - 320)) });
    if (!menu) return;
    const list = reviewQueue().sort((a, b) => (a.brand.id === brandId ? -1 : 0) - (b.brand.id === brandId ? -1 : 0));
    menu.innerHTML = `<div class="pst-review-head">${t("post.review.head")}</div>${list.length ? list.map(({ brand, c }) => {
      const last = latestOf(postingOf(c));
      return `<button data-pst-open="${escapeHtml(c.id)}">
        <span class="pst-review-av" style="background:${escapeHtml(brand.color || "var(--accent)")}">${escapeHtml((brand.name || "?")[0])}</span>
        <span class="pst-review-text"><b>${escapeHtml(c.title || t("common.untitled"))}</b><small>${escapeHtml(brand.name)} · ${escapeHtml(versionLabel(last))} · ${escapeHtml(dayLabel(c.scheduleDate))}</small></span>
      </button>`;
    }).join("") : `<div class="pst-review-empty">${t("post.review.empty")}</div>`}<div class="menu-divider"></div><button data-pst-queue>${icon("layers", { size: 15 })}${t("pq.openPage")}</button>`;
    menu.addEventListener("click", (ev) => {
      if (ev.target.closest("[data-pst-queue]")) { closeMenu(); location.hash = `#/brand/${brandId}/content/creator`; return; }
      const id = ev.target.closest("[data-pst-open]")?.dataset.pstOpen;
      if (!id) return;
      closeMenu();
      openPosting({ contentId: id });
    });
  });
}

// ---------------------------------------------------------------- upload

function pickFile(onPick) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "video/mp4,video/quicktime,video/*";
  input.addEventListener("change", () => { if (input.files[0]) onPick(input.files[0]); });
  input.click();
}

const isVideoFile = (f) => !!f && (/^video\//.test(f.type) || /\.(mp4|mov|m4v|webm)$/i.test(f.name || ""));
// Slides Instagram takes: JPG, PNG (WebP is turned into JPG by Instagram's
// own upload, so it goes too). HEIC doesn't show in Chrome: export it first.
const isSlideFile = (f) => !!f && (/^image\/(jpeg|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name || ""));

// The Edit step's own picker (owner, 2026-12-07: "di edit kenapa gabisa
// upload carrousel"): a video, or a carousel's slides all at once.
function pickCut(onPick) {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  input.accept = "video/mp4,video/quicktime,video/*,image/jpeg,image/png,image/webp";
  input.addEventListener("change", () => { if (input.files.length) onPick([...input.files]); });
  input.click();
}

// What a piece is posted as: its own choice, else its planned format.
const TYPE_OF_FORMAT = { Reels: "reels", Carousel: "carousel", "Static Post": "foto", Story: "story" };
export const postTypeOf = (c) => postingOf(c).type || TYPE_OF_FORMAT[c?.format] || "reels";
// A carousel or a photo: its cut is slides, not a video.
export const takesSlides = (c) => ["carousel", "foto"].includes(postTypeOf(c));

// What the browser can read about the file before anything is sent — and,
// when asked, a small still of it (a second in) for the Antrean gallery.
// Never holds the upload up: a file the browser can't draw gives no still.
function probe(file, { still = false } = {}) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    let meta = { w: 0, h: 0, dur: 0 };
    let over = false;
    const done = (shot = null) => { if (over) return; over = true; clearTimeout(timer); URL.revokeObjectURL(url); resolve(still ? { ...meta, still: shot } : meta); };
    const timer = setTimeout(() => done(), 6000);
    v.preload = still ? "auto" : "metadata";
    v.muted = true;
    v.playsInline = true;
    v.onloadedmetadata = () => {
      meta = { w: v.videoWidth, h: v.videoHeight, dur: v.duration };
      if (!still || !v.videoWidth) { done(); return; }
      v.currentTime = Math.min(1, (v.duration || 0) / 3);
    };
    v.onseeked = () => {
      try {
        const w = 360, h = Math.round((w * v.videoHeight) / v.videoWidth);
        const cv = document.createElement("canvas");
        cv.width = w;
        cv.height = h;
        cv.getContext("2d").drawImage(v, 0, 0, w, h);
        cv.toBlob((b) => done(b), "image/jpeg", 0.75);
      } catch { done(); }
    };
    v.onerror = () => done();
    v.src = url;
  });
}

const MAX_BYTES = 300 * 1048576; // Instagram's Reels limit
const extOf = (name) => ((name || "").match(/\.([a-z0-9]{2,4})$/i)?.[1] || "mp4").toLowerCase();

// Where a piece's videos sit in Drive: Brandlab / brand / "2026-11 November"
// / "04 Nov · title". Names Drive can't hold (slashes and the like) become "-".
export function driveFolderPath(brand, c, lang = getLang()) {
  const clean = (s) => String(s || "").replace(/[\\/:*?"<>|]+/g, "-").replace(/\s+/g, " ").trim().slice(0, 90);
  const d = c?.scheduleDate ? new Date(`${c.scheduleDate}T00:00:00`) : null;
  const loc = lang === "en" ? "en-US" : "id-ID";
  const month = d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")} ${d.toLocaleDateString(loc, { month: "long" })}` : t("post.drive.noDate");
  const day = d ? `${String(d.getDate()).padStart(2, "0")} ${d.toLocaleDateString(loc, { month: "short" }).replace(".", "")} · ` : "";
  return ["Brandlab", clean(brand?.name) || "Brand", month, clean(`${day}${c?.title || t("common.untitled")}`)];
}
// "Revisi 2.mp4", and "Revisi 2 (FINAL).mp4" for the cut that gets posted.
export const driveFileName = (v, ext = "mp4", final = false) => `${versionLabel(v)}${final ? " (FINAL)" : ""}.${ext}`;

async function storeVideo(file, { content, n, onProgress }) {
  const { still, ...meta } = await probe(file, { still: true });
  const ext = extOf(file.name);
  const folderId = await ensureFolders(driveFolderPath(getBrand(content.brandId), content));
  const up = await uploadToDrive(file, { name: driveFileName({ n }, ext), folderId, onProgress });
  // Its still, next to it ("Revisi 1 · cover.jpg"), for the gallery tile.
  let poster = "";
  if (still) {
    try { poster = (await uploadToDrive(still, { name: `${versionLabel({ n })} · cover.jpg`, folderId })).id || ""; } catch (e) { console.warn("[posting] still not saved", e); }
  }
  return { ...meta, drive: { id: up.id, link: up.webViewLink || "", folderId, ext, ...(poster ? { poster } : {}) }, name: file.name, size: file.size, type: file.type };
}

// The still a piece shows in the gallery, from the Drive its cut is in: the
// approved cut's, else the newest one's; for Wepeka and its team also the one
// that went along to the client. A promise of its address, or null.
export function posterURL(c) {
  const p = postingOf(c);
  const v = p.versions.find((x) => x.id === p.finalId) || latestOf(p);
  if (v?.drive?.poster) return driveImageURL(v.drive.poster, { key: deskDriveKey(c, v) });
  const sent = v?.local && teamOn(c) ? clientPosterOf(c) : "";
  return sent ? driveImageURL(sent, { key: keyFrom(c.brandId, () => clientViewKey(c.brandId)) }) : null;
}

// Keeps "(FINAL)" on the one file that gets posted. Best effort: a name
// that didn't change in Drive never blocks a decision here.
function markFinalInDrive(p, oldId, newId) {
  const name = (v, final) => driveFileName(v, v.drive?.ext || "mp4", final);
  const was = p.versions.find((x) => x.id === oldId);
  const now = p.versions.find((x) => x.id === newId);
  if (was?.drive?.id && oldId !== newId) renameDriveFile(was.drive.id, name(was, false)).catch(() => {});
  if (now?.drive?.id && oldId !== newId) renameDriveFile(now.drive.id, name(now, true)).catch(() => {});
}

export function formatIssues(v) {
  const out = [];
  if (v.w && v.h && Math.abs(v.w / v.h - 9 / 16) > 0.02) out.push(t("post.check.ratio", { w: v.w, h: v.h }));
  if (v.dur > 900) out.push(t("post.check.long"));
  if (v.size > 300 * 1048576) out.push(t("post.check.big"));
  if (v.type && !/mp4|quicktime/.test(v.type)) out.push(t("post.check.type", { type: v.type.replace("video/", "").toUpperCase() }));
  return out;
}

const fileProblem = (f) => (!isVideoFile(f) ? t("post.toast.notVideo") : f.size > MAX_BYTES ? t("post.check.big") : "");

// A video dropped into Brandlab on the owner's account is copied into the
// Outbox folder, next to Claude's cuts, so the folder stays the one place.
// Owner, 2026-12-07 ("kenapa dia nggak bisa revisi editan?"): a cut added
// by hand lands where the piece is worked on. Into this laptop's folder only
// when the piece is this laptop's (editsHere): a piece whose folder is on
// another laptop (Wepeka's Mac, another editor's) gets the cut in this
// account's own Drive instead, which the rest of the team watches.
export const handCutToFolder = (c) => usesOutbox(c) && editsHere(c);
// The folder a hand-added cut links the piece to: the one it already has, or
// a new one that says whose laptop it is (none = Wepeka's Mac, as before).
export function handFolderOf(c, key) {
  const p = postingOf(c);
  if (p.local?.key === key) return p.local;
  return isWepekaDesk() ? { key } : { key, by: currentUid() };
}

async function addLocalVersion(contentId, file, onChange) {
  const c = getContent(contentId);
  const p = postingOf(c);
  const key = folderKeyOf(c);
  const local = handFolderOf(c, key);
  const [brandFolder, folder] = key.split("/");
  const name = `v${p.versions.length + 1}.${extOf(file.name)}`;
  const label = versionLabel({ n: p.versions.length });
  UPLOADS.set(contentId, { label, pct: 0 });
  tellWatchers(contentId, true);
  onChange?.();
  try {
    const meta = await probe(file);
    await addToOutbox({ brandFolder, folder, file, name, manifest: p.local ? null : { code: videoCode(c), title: c.title || "", date: c.scheduleDate || "", time: p.time || "19:00", type: p.type || "reels", caption: c.caption || "" } });
    const fresh = getContent(contentId);
    const fp = postingOf(fresh);
    const v = { id: versionIdOf(name), n: fp.versions.length, status: "pending", at: Date.now(), by: "you", kind: "video", local: { file: name, ...(isWepekaDesk() ? {} : { by: currentUid() }) }, ...meta, name: file.name, size: file.size, type: file.type };
    const status = ["idea", "draft", "production", "scheduled"].includes(fresh.status) ? "editing" : fresh.status;
    updateContent(contentId, { status, posting: { ...fp, local, type: fp.type || "reels", versions: [...fp.versions, v], ig: fp.ig?.state === "scheduled" ? null : (fp.ig ?? null) } });
    toast(t("post.toast.uploaded", { label }));
    return v;
  } catch (e) {
    console.warn("[posting] copy to folder failed", e);
    toast(t("post.toast.uploadFailed"), "error");
    return null;
  } finally {
    UPLOADS.delete(contentId);
    tellWatchers(contentId, true);
    onChange?.();
  }
}

// ---------------------------------------------------------------- thumbnail
// One thumbnail per piece (js/thumbnail.js), set from the Edit step or the
// Upload step, on a phone or a laptop. It shows at once (the small one in the
// piece); the image as it was picked goes into the piece's folder when this
// laptop has it, and into Google Drive, so it can be taken along in full size
// from any device.

// Who may change it: whoever may write the piece (firestore.rules: `thumbnail`
// needs "create · edit").
export const mayThumb = (c) => !!c && !isClientOnly(c) && canEditBrand(getBrand(c.brandId));
// The piece's folder is open on this laptop.
const coverFolderHere = (c) => !!c?.posting?.local?.key && OUT.connected && holdsHere(c, null);
const SAVING_THUMB = new Map(); // contentId → the cover whose full size is on its way to Drive
// The one shown: { local } from the folder, { src } the small one, null = none.
export function thumbShown(c) {
  const p = postingOf(c);
  if (p.cover && (p.covers || []).includes(p.cover) && coverFolderHere(c)) return { local: p.cover };
  return isImageSrc(c?.thumbnail) ? { src: c.thumbnail } : null;
}

// The full-size image into Drive, next to the piece's cuts. Only on brands
// whose Drive the others can read back (canUsePosting); elsewhere, and with
// no Drive connected, the small one is what there is.
async function keepFullThumb(contentId, file, name) {
  const c = getContent(contentId);
  if (!c || isClientView(c) || !canUsePosting(c)) return true;
  await checkDrive().catch(() => {});
  const targets = copyTargets(c);
  if (!targets.length) return true;
  const ext = thumbExt(file);
  const typed = new File([file], name, { type: thumbType(ext) });
  for (const { by, key } of targets) {
    try {
      const folderId = await ensureFolders(driveFolderPath(getBrand(c.brandId), c), { key });
      const up = await uploadToDrive(typed, { name: thumbFileName({ code: videoCode(c), title: c.title, ext }), folderId, key });
      const p = postingOf(getContent(contentId));
      // Another one was picked, or it was taken off, while this went up.
      if (p.cover === name) setPostingQuiet(contentId, "coverFile", { id: up.id, of: name, ...(by ? { by } : {}) });
      return true;
    } catch (e) {
      console.warn("[posting] full-size thumbnail not saved in Drive", e);
    }
  }
  return false;
}
async function keepFullSoon(contentId, file, name, onChange) {
  SAVING_THUMB.set(contentId, name);
  tellWatchers(contentId, true);
  const kept = await keepFullThumb(contentId, file, name);
  if (SAVING_THUMB.get(contentId) === name) SAVING_THUMB.delete(contentId);
  // In the folder it's there in full anyway, and tried again later (coversUp).
  if (!kept && !(postingOf(getContent(contentId)).covers || []).includes(name)) toast(t("post.tn.smallOnly"), "error");
  // The page may have been painted anew meanwhile: every open panel hears it.
  tellWatchers(contentId, true);
  onChange?.();
}

// A new thumbnail: an image somebody picked or dropped, or a frame of the video.
export async function setThumbnail(contentId, file, onChange) {
  const c = getContent(contentId);
  if (!file || !mayThumb(c)) return false;
  if (!isThumbFile(file)) { toast(t("pqu.thumbNotImage"), "error"); return false; }
  if (file.size > THUMB_MAX_BYTES) { toast(t("post.tn.tooBig"), "error"); return false; }
  let small;
  try {
    small = await thumbDataURL(file);
  } catch (e) {
    console.warn("[posting] thumbnail not read", e);
    toast(t("pqu.thumbFailed"), "error");
    return false;
  }
  const name = coverNameFor(file);
  let folder = false;
  if (coverFolderHere(c)) {
    const [brandFolder, dir] = postingOf(c).local.key.split("/");
    try {
      await addToOutbox({ brandFolder, folder: dir, file, name });
      folder = true;
    } catch (e) {
      console.warn("[posting] thumbnail not in the folder", e);
    }
  }
  const fresh = getContent(contentId);
  if (!fresh || !updateContent(contentId, { thumbnail: small, posting: withThumb(postingOf(fresh), name, { folder }) })) return false;
  toast(t("pqu.thumbSaved"), "success");
  onChange?.();
  keepFullSoon(contentId, file, name, onChange);
  return true;
}

// Another cover from the piece's folder.
async function pickCover(contentId, name, onChange) {
  const c = getContent(contentId);
  if (!c) return;
  updateContent(contentId, { posting: withCover(postingOf(c), name) });
  onChange?.();
  if (!mayThumb(c) || !coverFolderHere(c)) return;
  try {
    const file = await outboxFile(postingOf(c).local.key, name);
    const small = await thumbDataURL(file);
    const p = postingOf(getContent(contentId));
    if (p.cover !== name) return;
    updateContent(contentId, { thumbnail: small, posting: { ...p, thumbFrom: name } });
    onChange?.();
    if (!coverInDrive(p)) keepFullSoon(contentId, file, name, onChange);
  } catch (e) {
    console.warn("[posting] cover as thumbnail failed", e);
  }
}

// Taken off. Images in the folder or in Drive stay where they are.
async function removeThumbnail(contentId, onChange) {
  const c = getContent(contentId);
  if (!mayThumb(c)) return;
  if (!(await confirmDialog({ title: t("post.tn.removeTitle"), message: t("post.tn.removeBody"), confirmLabel: t("common.remove") }))) return;
  updateContent(contentId, { thumbnail: "", posting: withoutThumb(postingOf(getContent(contentId))) });
  toast(t("post.tn.removed"));
  onChange?.();
}

function pickThumb(contentId, onChange) {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = THUMB_ACCEPT;
  input.addEventListener("change", () => { if (input.files[0]) setThumbnail(contentId, input.files[0], onChange); });
  input.click();
}

// Whose Drive has the full-size one: undefined = this account can't read it.
function coverKey(c) {
  const by = c.posting?.coverFile?.by || brandOfC(c)?.ownerId;
  if (!by || by === currentUid()) return null;
  return teamOn(c) ? keyFrom(`${c.brandId}|${by}`, () => editorViewKey(c.brandId, by)) : undefined;
}
const blobOf = async (src) => (await fetch(src)).blob();
// The cover picked, in full: from the folder on this laptop, else from Drive.
async function coverBlob(c) {
  const p = postingOf(c);
  if (!p.cover) return null;
  if (coverFolderHere(c)) {
    try { return await outboxFile(p.local.key, p.cover); } catch { /* not in the folder: Drive */ }
  }
  const full = coverInDrive(p);
  const key = full ? coverKey(c) : undefined;
  if (key === undefined) return null;
  try { return await blobOf(await driveImageURL(full.id, { key })); } catch (e) { console.warn("[posting] full-size thumbnail not read", e); return null; }
}
const smallBlob = async (c) => (isImageSrc(c?.thumbnail) ? blobOf(c.thumbnail) : null);
// A client reads only their own Drive: the cover that went along with the
// cut, as long as it's still the one (coverAt: set before that cut was sent).
async function clientCoverBlob(c) {
  const p = postingOf(c);
  const pv = p.previews?.[p.client?.versionId] || p.previews?.[p.finalId];
  if (!pv?.poster || !p.cover || !p.coverAt || !(pv.at > p.coverAt) || clientDriveGap(c)) return null;
  try { return await blobOf(await clientVideoURL(c, pv.poster)); } catch { return null; }
}
// The thumbnail to take along, as big as there is.
export async function thumbBlob(c) {
  if (isClientView(c)) return (await clientCoverBlob(c)) || smallBlob(c);
  return (thumbAlone(c) ? null : await coverBlob(c)) || smallBlob(c);
}
// The cover that goes out with the video (Instagram, the client): the one
// picked, else the thumbnail. null = none, a frame then.
async function coverToSend(c) {
  const blob = (await coverBlob(c)) || (await smallBlob(c).catch(() => null));
  return blob?.size ? toJpeg(blob) : null;
}

// On the laptop with the folder: a thumbnail set on a phone comes into the
// piece's folder, so the folder stays the one place (and the next cut made
// there sees it); one from the folder goes to Drive, so the phone and the
// team take it along in full size.
const COVER_UP_DAYS = 30 * 24 * 60 * 60 * 1000;
export function coverUpWanted(c, now = Date.now()) {
  const p = postingOf(c);
  if (!p.local?.key || isOut(c) || !p.cover || p.thumbFrom !== p.cover || !(p.covers || []).includes(p.cover) || coverInDrive(p)) return null;
  const last = latestOf(p);
  return Math.max(p.coverAt || 0, last?.at || 0) > now - COVER_UP_DAYS ? p.cover : null;
}
async function coversHome() {
  for (const b of listBrands()) {
    for (const c of listContent(b.id)) {
      const p = postingOf(c);
      if (!coverMissingHere(p) || isOut(c) || !editsHere(c) || !coverFolderHere(c) || phoneFailed(`home:${c.id}:${p.cover}`)) continue;
      try {
        const full = coverInDrive(p) ? await coverBlob(c) : null;
        const blob = full || (await smallBlob(c));
        if (!blob?.size) continue;
        // Only the small one left: that's a JPEG, whatever was picked.
        const name = full ? p.cover : p.cover.replace(/\.\w+$/, ".jpg");
        const [brandFolder, folder] = p.local.key.split("/");
        await addToOutbox({ brandFolder, folder, file: blob, name });
        const fp = postingOf(getContent(c.id));
        if (fp.cover === p.cover) updateContent(c.id, { posting: { ...fp, covers: [...new Set([...(fp.covers || []), name])], ...(name !== p.cover ? { cover: name, thumbFrom: name } : {}) } });
      } catch (e) {
        PHONE.failed.set(`home:${c.id}:${p.cover}`, Date.now());
        console.warn("[posting] thumbnail not brought into the folder", e);
      }
    }
  }
}
async function coversUp() {
  for (const b of listBrands()) {
    for (const c of listContent(b.id)) {
      const cover = editsHere(c) && coverFolderHere(c) ? coverUpWanted(c) : null;
      if (!cover || SAVING_THUMB.has(c.id) || phoneFailed(`up:${c.id}:${cover}`) || !copyTargets(c).length) continue;
      const ok = await outboxFile(postingOf(c).local.key, cover).then((f) => keepFullThumb(c.id, f, cover)).catch(() => false);
      if (!ok) PHONE.failed.set(`up:${c.id}:${cover}`, Date.now());
    }
  }
}

// A carousel's slides (or one photo) as the next cut, in the order of their
// file names ("1.png", "2.png" … or Canva's "Judul - 1.png" …). Into the
// laptop's folder as "v3/01.png, 02.png …" (the same shape the editor's
// carousels have), else into Drive as "Revisi 2 · 01.png …".
async function addSlides(contentId, files, onChange) {
  if (UPLOADS.has(contentId)) { toast(t("post.toast.busy"), "error"); return null; }
  const c = getContent(contentId);
  if (!c) return null;
  const big = files.find((f) => f.size > MAX_BYTES);
  if (big) { toast(t("post.check.big"), "error"); return null; }
  const inFolder = handCutToFolder(c);
  if (inFolder) {
    if (!(await ensureOutbox()).connected) { toast(t("post.local.needFolder"), "error"); return null; }
  } else if (!(await checkDrive()).connected) { askConnect(contentId); return null; }
  const p = postingOf(c);
  const n = p.versions.length;
  const was = postTypeOf(c);
  // Two or more slides, or a piece planned as a carousel: a carousel.
  const set = files.length > 1 || was === "carousel";
  const type = set ? "carousel" : "foto";
  const label = versionLabel({ n });
  UPLOADS.set(contentId, { label, pct: 0 });
  tellWatchers(contentId, true);
  onChange?.();
  const total = files.reduce((x, f) => x + f.size, 0) || 1;
  let sent = 0;
  const say = (f, size) => { const u = UPLOADS.get(contentId); if (u) { u.pct = (sent + f * size) / total; tellWatchers(contentId, false); } };
  try {
    let v;
    let extra = {};
    if (inFolder) {
      const key = folderKeyOf(c);
      const [brandFolder, folder] = key.split("/");
      const base = `v${n + 1}`;
      const names = files.map((f, i) => (set ? `${String(i + 1).padStart(2, "0")}.${extOf(f.name)}` : `${base}.${extOf(f.name)}`));
      for (let i = 0; i < files.length; i++) {
        const manifest = i === 0 && !p.local ? { code: videoCode(c), title: c.title || "", date: c.scheduleDate || "", time: p.time || "19:00", type, caption: c.caption || "" } : null;
        await addToOutbox({ brandFolder, folder, sub: set ? base : "", file: files[i], name: names[i], manifest });
        sent += files[i].size;
        say(0, 0);
      }
      const by = isWepekaDesk() ? {} : { by: currentUid() };
      v = { id: versionIdOf(set ? base : names[0]), kind: set ? "set" : "image", local: set ? { file: base, slides: names, ...by } : { file: names[0], ...by } };
      extra = { local: handFolderOf(c, key) };
    } else {
      const folderId = await ensureFolders(driveFolderPath(getBrand(c.brandId), c));
      const out = [];
      for (let i = 0; i < files.length; i++) {
        const name = `${label} · ${String(i + 1).padStart(2, "0")}.${extOf(files[i].name)}`;
        const up = await uploadToDrive(files[i], { name, folderId, onProgress: (f) => say(f, files[i].size) });
        out.push({ id: up.id, name });
        sent += files[i].size;
      }
      // Wepeka's team uploads into its own Drive: the cut says whose.
      const mine = !isWepekaDesk() && teamOn(c) ? currentUid() : null;
      v = { id: `v${Date.now().toString(36)}`, kind: set ? "set" : "image", driveFiles: out, ...(mine ? { driveBy: mine } : {}) };
    }
    v = { ...v, n, status: "pending", at: Date.now(), by: "you", name: files[0].name, size: total };
    // Re-read: notes or a decision may have landed while this uploaded.
    const fresh = getContent(contentId);
    const fp = postingOf(fresh);
    const status = ["idea", "draft", "production", "scheduled"].includes(fresh.status) ? "editing" : fresh.status;
    updateContent(contentId, {
      status,
      ...(was !== type ? { format: FORMAT_OF[type] } : {}),
      posting: { ...fp, ...extra, type, versions: [...fp.versions, v], ig: fp.ig?.state === "scheduled" ? null : (fp.ig ?? null) },
    });
    toast(t("post.toast.uploaded", { label }));
    return v;
  } catch (e) {
    console.warn("[posting] slides not saved", e);
    toast(t("post.toast.uploadFailed"), "error");
    return null;
  } finally {
    UPLOADS.delete(contentId);
    tellWatchers(contentId, true);
    onChange?.();
  }
}

// A cut added by hand: a video, or (several files, or images) a carousel's
// slides or a photo.
async function addVersion(contentId, picked, onChange) {
  const files = (Array.isArray(picked) ? picked : [picked]).filter(Boolean);
  const slides = files.filter(isSlideFile).sort((a, b) => (a.name || "").localeCompare(b.name || "", undefined, { numeric: true }));
  const video = files.find(isVideoFile);
  if (slides.length && (!video || takesSlides(getContent(contentId)))) return (await freshFile(contentId, slides)) ? addSlides(contentId, slides, onChange) : null;
  if (!video && files.length) { toast(t("post.toast.notCut"), "error"); return null; }
  const file = video;
  const problem = fileProblem(file);
  if (problem) { toast(problem, "error"); return null; }
  if (UPLOADS.has(contentId)) { toast(t("post.toast.busy"), "error"); return null; }
  if (!(await freshFile(contentId, [file]))) return null;
  const c = getContent(contentId);
  if (!c) return null;
  if (handCutToFolder(c)) {
    if (!(await ensureOutbox()).connected) { toast(t("post.local.needFolder"), "error"); return null; }
    return addLocalVersion(contentId, file, onChange);
  }
  if (!(await checkDrive()).connected) { askConnect(contentId); return null; }
  const n = postingOf(c).versions.length;
  const versionId = `v${Date.now().toString(36)}`;
  const label = versionLabel({ n });
  UPLOADS.set(contentId, { label, pct: 0 });
  tellWatchers(contentId, true);
  onChange?.();
  try {
    const stored = await storeVideo(file, {
      content: c, n,
      onProgress: (f) => { const u = UPLOADS.get(contentId); if (u) { u.pct = f; tellWatchers(contentId, false); } },
    });
    // Wepeka's team uploads into its own Drive: the cut says whose, so
    // Wepeka and the rest of the team watch it from there (deskDriveKey).
    const mine = !isWepekaDesk() && teamOn(c) ? currentUid() : null;
    const v = { id: versionId, n, status: "pending", at: Date.now(), by: "you", ...stored,
      ...(mine && stored.drive ? { drive: { ...stored.drive, by: mine } } : {}), ...(mine && stored.driveFiles ? { driveBy: mine } : {}) };
    // Re-read: notes or a decision may have landed while this uploaded.
    const fresh = getContent(contentId);
    const p = postingOf(fresh);
    // A new video means the piece is at least being edited (Creator's "Edit"
    // step), and a new version always waits for a fresh look — a slot
    // already booked on Instagram is let go until it's approved again.
    const status = ["idea", "draft", "production", "scheduled"].includes(fresh.status) ? "editing" : fresh.status;
    updateContent(contentId, { status, posting: { ...p, versions: [...p.versions, v], ig: p.ig?.state === "scheduled" ? null : (p.ig ?? null) } });
    toast(t("post.toast.uploaded", { label }));
    return v;
  } catch (e) {
    console.warn("[posting] upload failed", e);
    toast(t("post.toast.uploadFailed"), "error");
    return null;
  } finally {
    UPLOADS.delete(contentId);
    tellWatchers(contentId, true);
    onChange?.();
  }
}

// "Upload video" on a day: a new piece named after the file, on that day.
// The drawer opens right away so the upload's progress is in view.
export function uploadForDate({ brandId, dateISO, file, onChange }) {
  if (!canUsePosting(brandId)) return;
  if (dateISO < localISODate()) { toast(t("post.toast.past"), "error"); return; }
  const go = async (f) => {
    const problem = fileProblem(f);
    if (problem) { toast(problem, "error"); return; }
    if (usesOutbox(brandId) ? !(await ensureOutbox()).connected : !(await checkDrive()).connected) {
      if (usesOutbox(brandId)) toast(t("post.local.needFolder"), "error");
      else askConnect("");
      return;
    }
    const title = (f.name || "").replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim() || t("common.untitled");
    const c = createContent(brandId, { title, scheduleDate: dateISO, status: "editing", platform: "Instagram", format: "Reels" });
    if (!c) return;
    openPosting({ contentId: c.id, onChange });
    addVersion(c.id, f, onChange);
  };
  file ? go(file) : pickFile(go);
}

// A video file dragged from the desktop onto a calendar day.
export function handleFileDrop(e, { brandId, dateISO, onChange }) {
  if (!canUsePosting(brandId)) return false;
  const file = [...(e.dataTransfer?.files || [])].find(isVideoFile);
  if (!file) return false;
  e.preventDefault();
  uploadForDate({ brandId, dateISO, file, onChange });
  return true;
}

// ---------------------------------------------------------------- drawer

const two = (n) => String(n).padStart(2, "0");
const clock = (s) => `${Math.floor((s || 0) / 60)}:${two(Math.floor((s || 0) % 60))}`;
// A note for the whole video (owner, 2026-11-02: "speed 1.15x semua") has no
// second: t is null. It comes first in the list and never moves the player.
const isWhole = (n) => n.t == null;
const byTime = (a, b) => (isWhole(a) ? -1 : a.t) - (isWhole(b) ? -1 : b.t);
const noteWhen = (n) => (isWhole(n) ? t("post.note.whole") : clock(n.t));
function dayLabel(dateISO) {
  if (!dateISO) return "";
  const d = new Date(`${dateISO}T00:00:00`);
  return d.toLocaleDateString(getLang() === "en" ? "en-US" : "id-ID", { weekday: "short", day: "numeric", month: "short" });
}
const igHandleOf = (brand) => {
  const own = (brand?.instagram?.username || "").replace(/^@/, "");
  if (own || !brand) return own;
  // A brand made later for an account another brand is connected to (winkhsin) — same rule as api/_igPost.js accountFor.
  const name = String(brand.name || "").trim().toLowerCase();
  const other = listBrands().find((b) => b.id !== brand.id && b.instagram?.accessToken && String(b.instagram.username || "").replace(/^@/, "").toLowerCase() === name);
  return other ? String(other.instagram.username).replace(/^@/, "") : "";
};

// The Facebook Page a post is also shared to (owner, 2026-11-07: "tiap aku
// upload via brandlab … link ke facebook juga") — same rule as
// api/_igPost.js facebookFor: the brand's own Page, or the one on the
// owner's brand that holds the same Instagram. The switch is remembered per
// brand (brand.shareFacebook, on unless turned off).
const handleKey = (x) => String(x || "").replace(/^@/, "").trim().toLowerCase();
export const fbPageOf = (brand) => {
  if (!brand) return null;
  // Connected through "Hubungkan akun Meta": its own Page or none (the
  // server posts to the Page that connection picked, nothing else).
  if (brand.instagram?.connected === true) return brand.facebook?.connected && brand.facebook.pageId ? { name: brand.facebook.pageName || "Facebook", brandId: brand.id } : null;
  const ok = (b) => (b?.facebook?.pageAccessToken && b.facebook.pageId ? { name: b.facebook.pageName || "Facebook", brandId: b.id } : null);
  if (ok(brand)) return ok(brand);
  const names = [brand.name, brand.instagram?.username, igHandleOf(brand)].map(handleKey).filter(Boolean);
  return ok(listBrands().find((b) => b.id !== brand.id && b.ownerId === brand.ownerId && ok(b) && names.includes(handleKey(b.instagram?.username))));
};
const shareFb = (brand) => !!fbPageOf(brand) && brand.shareFacebook !== false;

// One piece = one page (owner, 2026-11-02: "terlalu banyak dan redundant …
// enaknya diapakan"): the video, its revisions and its posting live on the
// piece's own page in Creator — the Edit step holds the video, the Upload
// step the posting — instead of a drawer of their own. Every way in (the
// Antrean gallery, the Kalender, the review list, a video dropped on a day)
// opens that page.
export function openPosting({ contentId, step = "edit", from = "" } = {}) {
  const c = getContent(contentId);
  if (!c || !canSeePosting(c)) return;
  go(`#/brand/${c.brandId}/content/creator/${c.id}`, { contentId: c.id, step, ...(from ? { fromLabel: from } : {}) });
}

// The slot the piece's page leaves for it: part "video" (Edit) or "post"
// (Upload). Wherever canSeePosting says.
export const postingMountHTML = (c, part = "video") => (c && canSeePosting(c) ? `<div class="pst pst-embed" data-pst-mount="${escapeHtml(c.id)}" data-part="${part}"></div>` : "");
export function wirePostingMounts(root, { onChange } = {}) {
  qsa("[data-pst-mount]:not(.is-mounted)", root).forEach((el) => {
    el.classList.add("is-mounted");
    mountPosting(el, { contentId: el.dataset.pstMount, part: el.dataset.part, onChange });
  });
}

// The panel, live inside its slot until the slot leaves the page: an
// upload's progress, the client's answer, the editor's next cut.
function mountPosting(root, { contentId, part = "video", onChange } = {}) {
  const c0 = getContent(contentId);
  if (!c0 || !canSeePosting(c0)) return;
  const client = isClientView(c0);
  const p0 = client ? clientPosting(postingOf(c0)) : postingOf(c0);
  const ui = { vid: (client ? p0.versions.find((v) => v.id === p0.client?.versionId) : p0.versions.find((v) => v.id === p0.finalId))?.id || latestOf(p0)?.id || null, compare: false, t: 0, part, onChange, client };
  const repaint = () => { if (root.isConnected) paint(root, contentId, ui, repaint); if (!client) writeBack(contentId); onChange?.(); };
  // Upload progress: the bar moves in place (a playing video keeps playing);
  // start and finish repaint, and a finished upload is shown next to the
  // one before it.
  let count = postingOf(c0).versions.length;
  const watch = (id, done) => {
    if (!root.isConnected) { uploadWatchers.delete(watch); return; }
    if (id !== contentId) return;
    if (!done) {
      const u = UPLOADS.get(contentId);
      const pct = Math.round((u?.pct || 0) * 100);
      const fill = qs("#pst-progress-fill", root), num = qs("#pst-progress-pct", root);
      if (fill) fill.style.width = `${pct}%`;
      if (num) num.textContent = `${pct}%`;
      return;
    }
    const p = postingOf(getContent(contentId));
    if (p.versions.length > count) { ui.vid = latestOf(p).id; ui.compare = p.versions.length > 1; }
    count = p.versions.length;
    paint(root, contentId, ui, repaint);
  };
  uploadWatchers.add(watch);
  // A decision from elsewhere (the client's link, Claude's next cut, another
  // device) shows up here — unless the person is typing.
  const sig = () => { const c = getContent(contentId); const p = postingOf(c); return JSON.stringify([p.client, Object.keys(p.previews || {}), p.versions.map((v) => [v.id, v.status, v.changeNote]), (p.notes || []).map((n) => [n.id, n.done]), p.ig?.state, p.ig?.permalink, p.fb?.state, p.fb?.permalink, p.finalId, p.approvals, getBrand(c?.brandId)?.approvers?.uids, p.editor?.status, p.thumb?.status, p.cover, (p.covers || []).length, p.coverFile?.id, (c?.thumbnail || "").length, p.time, c?.scheduleDate, c?.caption]); };
  let seen = sig();
  const offStore = onStoreChange(() => {
    if (!root.isConnected) { offStore(); return; }
    const now = sig();
    if (now === seen) return;
    seen = now;
    if (root.contains(document.activeElement) && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) return;
    paint(root, contentId, ui, repaint);
  });
  paint(root, contentId, ui, repaint);
  if (usesOutbox(getContent(contentId))) { if (!OUT.checked) ensureOutbox().then(() => { if (root.isConnected) paint(root, contentId, ui, repaint); }); }
  else if (!DRIVE.checked) checkDrive().then(() => { if (root.isConnected) paint(root, contentId, ui, repaint); });
}

function progressHTML(up) {
  const pct = Math.round((up.pct || 0) * 100);
  return `<div class="pst-progress" role="status">
      <div class="pst-progress-row">${icon("upload", { size: 14 })}<span>${t("post.up.progress", { label: escapeHtml(up.label) })}</span><b id="pst-progress-pct">${pct}%</b></div>
      <div class="pst-progress-bar"><i id="pst-progress-fill" style="width:${pct}%"></i></div>
      <small>${t("post.up.keepOpen")}</small>
    </div>`;
}

function paint(root, contentId, ui, repaint) {
  const c = getContent(contentId);
  if (!c) return;
  if (ui.client) { paintClient(root, c, ui, repaint); return; }
  const brand = getBrand(c.brandId);
  const p = postingOf(c);
  const key = postingState(c);
  const v = p.versions.find((x) => x.id === ui.vid) || latestOf(p);
  if (v) ui.vid = v.id;
  const idx = v ? p.versions.indexOf(v) : -1;
  const prev = idx > 0 ? p.versions[idx - 1] : null;
  if (!prev) ui.compare = false;
  const handle = igHandleOf(brand);
  const up = UPLOADS.get(contentId);
  // A cut made on another laptop needs no folder here to be looked at, and
  // one that can't play here (watchesCut) needs no source at all.
  const local = handCutToFolder(c);
  // A copy in someone else's Drive (Wepeka's, for its team) plays with a key
  // from the server: no Drive of one's own needed to watch it.
  const viaKey = !!(v && !local && deskDriveKey(c, v));
  const needSource = !up && !(v && !watchesCut(c, v)) && !viaKey && (local ? OUT.checked && !OUT.connected : DRIVE.checked && !DRIVE.connected);
  const isVideo = !!v && (v.kind || "video") === "video";
  const slidesHere = takesSlides(c);
  if (!isVideo) ui.compare = false;
  const code = videoCode(c);
  const ed = editorChip(c);
  const restorePlayers = keepPlayers(root);
  // Listeners on a kept <video> belong to one paint only.
  ui.ac?.abort();
  ui.ac = new AbortController();

  // Upload step: only the posting — the day, hour, caption, posted.
  if (ui.part === "post") {
    root.innerHTML = `${clientOnUpload(c, p, v) ? clientHTML(c, p, v, key) : ""}${postHTML(c, p, key, handle, POSTING.get(contentId))}`;
    wire(root, contentId, ui, repaint);
    return;
  }

  // Edit step: the page above already says the title, day and step; this
  // starts with the code to tell the editor, where the video stands, trials.
  root.innerHTML = `
    <div class="pst-embed-top">
      ${code ? `<button type="button" class="pst-code" data-copy-code="${escapeHtml(code)}" title="${escapeHtml(t("post.code.copy"))}">${escapeHtml(code)}${icon("copy", { size: 12 })}</button>` : ""}
      ${ed ? `<span class="pst-badge is-editor" style="--pst:${ed.color}">${icon(ed.icon, { size: 11 })}${escapeHtml(ed.label)}</span>` : `<span class="pst-badge is-${key}" style="--pst:${STATE_COLOR[key]}">${icon(STATE_ICON[key], { size: 11 })}${escapeHtml(stateLabel(c, key))}</span>`}
      ${p.time ? `<span class="pst-embed-when">${icon("clock", { size: 12 })}${escapeHtml(p.time)}</span>` : ""}
    </div>
    ${teamOn(c) ? trialsHTML(c) : ""}

    <div class="pst-grid ${v ? "has-video" : ""}">
    <section class="pst-block pst-video" id="pst-drop">
      ${needSource ? (local ? localConnectHTML() : connectHTML()) : v ? `
        <div class="pst-players ${ui.compare ? "is-compare" : ""}">
          ${ui.compare ? playerHTML(prev, "A", c) : ""}${playerHTML(v, ui.compare ? "B" : "", c)}
        </div>
        ${isVideo ? `<div class="pst-ctl">
          <button type="button" class="pst-play" id="pst-play" aria-label="${t("post.play")}">${icon("play", { size: 16 })}</button>
          <div class="pst-seek-wrap"><input type="range" id="pst-seek" min="0" max="${Math.max(1, v.dur || 10)}" step="0.05" value="0" aria-label="${t("post.play")}">${marksHTML(p, v)}</div>
          <span class="pst-time" id="pst-time">0:00 / ${clock(v.dur)}</span>
          ${volumeHTML()}
        </div>
        <div id="pst-format">${formatLineHTML(v)}</div>` : ""}
        ${up ? progressHTML(up) : ""}
        ${prev && isVideo ? `<button type="button" class="pst-link" id="pst-compare">${icon(ui.compare ? "x" : "layers", { size: 13 })}${ui.compare ? t("post.compare.off") : t("post.compare.on", { label: versionLabel(prev) })}</button>` : ""}
      ` : up ? progressHTML(up) : `
        <div class="pst-empty">
          <span class="pst-empty-art">${icon("upload", { size: 26 })}</span>
          <b>${t(slidesHere ? "post.empty.titleSlides" : "post.empty.title")}</b>
          <span>${t(slidesHere ? (isTouch() ? "post.empty.bodySlidesPhone" : "post.empty.bodySlides") : isTouch() ? "post.empty.bodyPhone" : "post.empty.body")}</span>
          <button type="button" class="cl-cta pst-cta" id="pst-add"><span>${t(slidesHere ? "post.empty.pickSlides" : "post.empty.pick")}</span><span class="cl-cta-dot">${icon("upload", { size: 16 })}</span></button>
        </div>`}
    </section>

    <div class="pst-side">
    ${v ? decideHTML(c, p, v, prev, ui, v.id === latestOf(p).id ? editorBlockHTML(c, ui) : "", isVideo && !needSource) : ""}
    ${thumbSectionHTML(c, p, v, ui, { frame: isVideo && !needSource && watchesCut(c, v) })}
    ${v && !needSource ? `<section class="pst-block pst-more">
      ${versionsHTML(p, v, up, { sent: !!(p.client || clientsOf(brand).length) })}
      ${ownDownloadHTML(c, v)}
      ${extrasHTML(p, v, c)}
      ${v.drive ? whereHTML(brand, c, v) : v.local ? localWhereHTML(p, v) : ""}
    </section>` : ""}
    ${v && (teamOn(brand) || (!isBrandEditor(brand) && clientsOf(brand).length)) ? clientHTML(c, p, v, key) : ""}
    </div>
    </div>
  `;
  restorePlayers();
  wire(root, contentId, ui, repaint);
  qsa("[data-own-dl]", root).forEach((btn) => btn.addEventListener("click", () => {
    const cur = getContent(contentId);
    const x = cur && postingOf(cur).versions.find((y) => y.id === btn.dataset.ownDl);
    if (x) downloadCut(cur, x, btn);
  }));
}

// The client's page (same layout as Wepeka's): the cuts sent to them from
// their own Drive, the revision column to note and approve, every version
// to compare. No uploads, covers, editor or posting.
function paintClient(root, c, ui, repaint) {
  const p = clientPosting(postingOf(c));
  const key = postingState(c);
  const v = p.versions.find((x) => x.id === ui.vid) || p.versions.find((x) => x.id === p.client?.versionId) || latestOf(p);
  if (v) ui.vid = v.id;
  const idx = v ? p.versions.indexOf(v) : -1;
  const prev = idx > 0 ? p.versions[idx - 1] : null;
  const isVideo = v?.kind === "video";
  if (!prev || !isVideo) ui.compare = false;
  const code = videoCode(c);
  const gap = clientDriveGap(c);
  const restorePlayers = keepPlayers(root);
  ui.ac?.abort();
  ui.ac = new AbortController();
  if (ui.part === "post") {
    root.innerHTML = clientPostHTML(c, postingOf(c), key, { gap });
    wire(root, c.id, ui, repaint);
    wireClientFiles(root, c);
    return;
  }
  root.innerHTML = `
    <div class="pst-embed-top">
      ${code ? `<button type="button" class="pst-code" data-copy-code="${escapeHtml(code)}" title="${escapeHtml(t("post.code.copy"))}">${escapeHtml(code)}${icon("copy", { size: 12 })}</button>` : ""}
      <span class="pst-badge is-${key}" style="--pst:${STATE_COLOR[key]}">${icon(STATE_ICON[key], { size: 11 })}${escapeHtml(stateLabel(c, key))}</span>
      ${p.time ? `<span class="pst-embed-when">${icon("clock", { size: 12 })}${escapeHtml(p.time)}</span>` : ""}
    </div>
    <div class="pst-grid ${v ? "has-video" : ""}">
    <section class="pst-block pst-video">
      ${gap ? clientGapHTML(gap) : v ? `
        <div class="pst-players ${ui.compare ? "is-compare" : ""}">
          ${ui.compare ? playerHTML(prev, "A", c) : ""}${playerHTML(v, ui.compare ? "B" : "", c)}
        </div>
        ${isVideo ? `<div class="pst-ctl">
          <button type="button" class="pst-play" id="pst-play" aria-label="${t("post.play")}">${icon("play", { size: 16 })}</button>
          <div class="pst-seek-wrap"><input type="range" id="pst-seek" min="0" max="${Math.max(1, v.dur || 10)}" step="0.05" value="0" aria-label="${t("post.play")}">${marksHTML(p, v)}</div>
          <span class="pst-time" id="pst-time">0:00 / ${clock(v.dur)}</span>
          ${volumeHTML()}
        </div>` : ""}
        ${prev && isVideo ? `<button type="button" class="pst-link" id="pst-compare">${icon(ui.compare ? "x" : "layers", { size: 13 })}${ui.compare ? t("post.compare.off") : t("post.compare.on", { label: versionLabel(prev) })}</button>` : ""}
      ` : `
        <div class="pst-empty">
          <span class="pst-empty-art">${icon("clock", { size: 26 })}</span>
          <b>${t("post.cl.emptyTitle")}</b>
          <span>${tc("post.cl.emptyBody")}</span>
        </div>`}
    </section>
    <div class="pst-side">
    ${v && !gap ? decideHTML(c, p, v, prev, ui, "", isVideo) : ""}
    ${v && !gap ? `<section class="pst-block pst-more">
      ${versionsHTML(p, v, null, { add: false })}
      <div class="pst-cl-dl">${clientDownloadHTML(v)}</div>
      ${clientFolderOf(getBrand(c.brandId)) ? `<p class="pst-where">${icon("folder", { size: 13 })}<span><b>${t("post.cl.whereFolder")}</b> ${escapeHtml(clientFolderOf(getBrand(c.brandId)).name || "")}</span><a href="${escapeHtml(folderURL(clientFolderOf(getBrand(c.brandId))))}" target="_blank" rel="noopener">${t("cf.open")}</a></p>` : clientDriveKey(c) ? `<p class="pst-where">${icon("folder", { size: 13 })}<span><b>${t("post.cl.whereTeam")}</b> Wepeka Brandlab › ${escapeHtml(getBrand(c.brandId)?.name || "")}</span></p>` : `<p class="pst-where">${icon("folder", { size: 13 })}<span><b>${t("post.cl.where")}</b> Wepeka Brandlab › ${escapeHtml(getBrand(c.brandId)?.name || "")}</span><a href="https://drive.google.com/file/d/${escapeHtml(v.drive.id)}/view" target="_blank" rel="noopener">${t("post.drive.open")}</a></p>`}
    </section>` : ""}
    </div>
    </div>`;
  restorePlayers();
  wire(root, c.id, ui, repaint);
  wireClientFiles(root, c);
}

// The client takes the file along (owner, 2026-11-09: "ganti aja ke
// download file … yang uploadnya kalau di akunku aja"): posting from
// Brandlab stays on Wepeka's own account; a client downloads the cut from
// their own Google Drive, named by its code ("QN-7 · FINAL.mp4").
const clientExt = (name, kind) => (String(name || "").match(/\.([a-z0-9]{2,4})$/i)?.[1] || (kind === "video" ? "mp4" : "jpg")).toLowerCase();
function clientFiles(c, v) {
  const base = videoCode(c) || String(c.title || "video").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 40);
  const tag = v.status === "approved" ? "FINAL" : versionLabel(v);
  const files = v.driveFiles?.length ? v.driveFiles : [{ id: v.drive.id }];
  return files.map((f, i) => ({ id: f.id, name: `${base} · ${tag}${files.length > 1 ? ` · ${i + 1}` : ""}.${clientExt(f.name, v.kind)}` }));
}
function clientDownloadHTML(v, { big = false } = {}) {
  const n = v.driveFiles?.length || 1;
  const what = v.kind === "set" ? t("post.cl.dlSet", { n }) : v.kind === "image" ? t("post.cl.dlImage") : t("post.cl.dlVideo");
  const label = v.status === "approved" ? what : `${what} · ${versionLabel(v)}`;
  return big
    ? `<button type="button" class="cl-cta pst-cta" data-cl-dl="${escapeHtml(v.id)}"><span>${escapeHtml(label)}</span><span class="cl-cta-dot pst-dot-drive">${icon("download", { size: 16 })}</span></button>`
    : `<button type="button" class="btn btn-secondary btn-sm" data-cl-dl="${escapeHtml(v.id)}">${icon("download", { size: 14 })}${escapeHtml(label)}</button>`;
}
// Read through the client's own Drive (the same copy the player uses), saved
// under its code; several photos one after another.
async function clientDownload(c, v, btn) {
  const label = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner" style="width:14px;height:14px;"></span><span>${t("post.cl.dlMaking")}</span>`;
  try {
    const files = clientFiles(c, v);
    for (const f of files) {
      const a = document.createElement("a");
      a.href = await clientVideoURL(c, f.id);
      a.download = f.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (files.length > 1) await new Promise((r) => setTimeout(r, 450));
    }
  } catch (e) {
    console.error("Client download failed", e);
    toast(t("post.cl.dlFailed"), "error");
  } finally {
    if (btn.isConnected) { btn.disabled = false; btn.innerHTML = label; }
  }
}
function wireClientFiles(root, c) {
  const cp = clientPosting(postingOf(c));
  qsa("[data-cl-dl]", root).forEach((btn) => btn.addEventListener("click", () => {
    const v = cp.versions.find((x) => x.id === btn.dataset.clDl);
    if (v && !btn.disabled) clientDownload(c, v, btn);
  }));
  qs("[data-cl-cap]", root)?.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(c.caption || ""); toast(t("post.cl.capCopied")); } catch { toast(t("post.cl.capCopyFailed"), "error"); }
  });
}

// Wepeka's own side downloads too (owner, 2026-11-14: "bisa gak kamu kasih
// tombol download video di brandlab di antreannya?"): the cut straight from
// the Mac folder (or Wepeka's own Drive), saved under its code like the
// client's copy ("QKC-36 · Revisi 11.mp4", "QKC-36 · FINAL.mp4").
// fromFolder false: its copy in Drive, also on the laptop that holds the file.
function ownFiles(c, cut, fromFolder = null) {
  const v = playCut(c, cut);
  const base = videoCode(c) || String(c.title || "video").replace(/[\\/:*?"<>|]+/g, " ").trim().slice(0, 40);
  const tag = v.status === "approved" ? "FINAL" : versionLabel(v);
  let files = [];
  if (fromFolder ?? readsFromMac(v, OUT.connected, c)) {
    files = (v.kind === "set" ? (v.local.slides || []).map((f) => (v.local.file === "slides" ? f : `${v.local.file}/${f}`)) : [v.local.file]).filter(Boolean).map((f) => ({ local: f, from: f }));
  } else if (v.driveFiles?.length) {
    files = v.driveFiles.map((f) => ({ id: f.id, from: f.name || "" }));
  } else if (v.drive?.id) {
    files = [{ id: v.drive.id, from: v.name || (v.drive.ext ? `.${v.drive.ext}` : "") }];
  }
  return files.map((f, i) => ({ ...f, name: `${base} · ${tag}${files.length > 1 ? ` · ${i + 1}` : ""}.${clientExt(f.from, v.kind)}` }));
}
// A local cut needs the Mac folder open in this browser; a Drive one, the id.
// Away from the Mac (the phone) a local cut with its Drive copy reads from
// Drive instead (copyCutsForPhone).
export function canDownloadCut(c, cut) {
  if (!c || !cut) return false;
  const v = playCut(c, cut);
  if (readsFromMac(v, OUT.connected, c)) return !!(postingOf(c).local?.key && OUT.connected && ownFiles(c, v).length);
  return !!(v.drive?.id || v.driveFiles?.length);
}

// Wepeka's desk works from the Mac folder, which a phone can't open (owner,
// 2026-11-25: "buat aku bisa lihat videonya dari handphone juga", and sending
// a cut straight into the Instagram app from the phone, so Instagram's own
// "share to Facebook" still links the reel). So each new cut is also copied
// into the account's own Google Drive — the same "Brandlab / brand / month /
// day · title" folders every other brand uses — and wherever the Mac folder
// isn't open, the player, "Simpan / bagikan video" and Instagram posting read
// that copy. On the Mac nothing changes: the folder stays the source.
// c: the piece — a cut made on another editor's laptop is never in this
// folder, so it plays from its Drive copy (or says where it is).
export const readsFromMac = (v, connected = OUT.connected, c = null) => !!v?.local && ((connected && (!c || holdsHere(c, v))) || !(v.drive?.id || v.driveFiles?.length));
const PHONE_FROM = Date.parse("2026-11-25T00:00:00Z"); // older cuts stay Mac-only: no backlog of uploads
const PHONE = { running: false, pct: new Map(), failed: new Map() }; // pct: versionId → 0..1; failed: id → when, tried again later
const TRY_AGAIN = 10 * 60 * 1000;
const phoneFailed = (id) => Date.now() - (PHONE.failed.get(id) || 0) < TRY_AGAIN;
export const phoneCopyPct = (versionId) => PHONE.pct.get(versionId);
// The cuts worth a phone copy: the newest of each piece still in the works,
// and the one approved for Instagram — a video, a photo, or a carousel's
// slides (owner, 2026-11-25: "buat yang carrousel juga bisa gitu dong"),
// made since this shipped.
// One that already went out only when it was made on a teammate's laptop in
// the last month: nobody else has that file.
const OUT_FROM = 30 * 24 * 60 * 60 * 1000;
export function phoneCopyWanted(c, from = PHONE_FROM) {
  const p = postingOf(c);
  if (!p.local?.key) return [];
  if (isOut(c)) {
    const v = p.versions.find((x) => x.id === p.finalId) || latestOf(p);
    if (!v || !holderOf(c, v)) return [];
    from = Math.max(from, Date.now() - OUT_FROM);
    return copyable(v, from) ? [v] : [];
  }
  const pick = [latestOf(p), p.versions.find((x) => x.id === p.finalId)].filter(Boolean);
  return [...new Map(pick.map((v) => [v.id, v])).values()].filter((v) => copyable(v, from));
}
const copyable = (v, from) => !!v.local?.file && !v.drive?.id && !v.driveFiles?.length && (v.kind !== "set" || !!(v.local.slides || []).length) && (v.at || 0) >= from;
// The cover picked for a piece, as its thumbnail too: "Unduh thumbnail" on
// the phone reads the piece's thumbnail, and the cover only sits in the Mac
// folder (owner, 2026-11-25: "lah terus aku download thumbnailnya dari
// manaa" → "Ya, otomatiskan"). Only while the thumbnail is empty or was put
// there this way (posting.thumbFrom): one he uploaded himself stays.
export function coverThumbWanted(c) {
  const p = postingOf(c);
  if (!p.local?.key || c.status === "published" || p.ig?.state === "published") return null;
  const cover = String(p.cover || "");
  if (!/\.(jpe?g|png|webp)$/i.test(cover) || !(p.covers || []).includes(cover)) return null;
  if (c.thumbnail && !p.thumbFrom) return null;
  if (c.thumbnail && p.thumbFrom === cover) return null;
  return cover;
}
async function coversToThumbs() {
  for (const b of listBrands()) {
    for (const c of listContent(b.id)) {
      const cover = editsHere(c) ? coverThumbWanted(c) : null;
      if (!cover || phoneFailed(`cover:${c.id}:${cover}`)) continue;
      try {
        const url = await thumbDataURL(await outboxFile(postingOf(c).local.key, cover));
        const fp = postingOf(getContent(c.id));
        if (fp.cover === cover) updateContent(c.id, { thumbnail: url, posting: { ...fp, thumbFrom: cover } });
      } catch (e) {
        PHONE.failed.set(`cover:${c.id}:${cover}`, Date.now());
        console.warn("[posting] cover as thumbnail failed", e);
      }
    }
  }
}
// The editor named on a brand makes the same copies from their laptop, so
// Wepeka and the team watch their cuts (deskDriveKey); each says whose Drive
// (by). Into their own Drive when they connected one, else, for Wepeka's
// team, into Wepeka's: until 2026-12-30 no Drive of their own meant no copy
// at all, and the cuts "ada di laptop …" for everybody else, forever.
const teamDriveKey = (b) => keyFrom(`${b.id}|${b.ownerId}`, () => editorViewKey(b.id, b.ownerId));
export function copyTargets(c, connected = DRIVE.connected) {
  const b = brandOfC(c);
  return [
    ...(connected ? [{ by: isWepekaDesk() ? null : currentUid(), key: null }] : []),
    ...(b && !isWepekaDesk() && isTimOn(b) ? [{ by: b.ownerId, key: teamDriveKey(b) }] : []),
  ];
}
export async function copyCutsForPhone() {
  if (PHONE.running || !hasDesk() || !OUT.connected) return;
  PHONE.running = true;
  try {
    await checkDrive();
    for (;;) {
      // Between two cuts too: a thumbnail doesn't wait for a row of videos.
      await coversHome();
      await coversToThumbs();
      await coversUp();
      let job = null;
      for (const b of listBrands()) {
        for (const c of listContent(b.id)) {
          if (!editsHere(c) || !copyTargets(c).length) continue;
          const v = phoneCopyWanted(c).find((x) => holdsHere(c, x) && !phoneFailed(x.id));
          if (v) { job = { contentId: c.id, versionId: v.id }; break; }
        }
        if (job) break;
      }
      if (!job) break;
      await copyOneForPhone(job);
    }
  } finally {
    PHONE.running = false;
  }
}
// One cut's files into a Drive ({ by, key }: copyTargets); what the cut then says about them.
async function copyInto(c, v, { by, key }, say) {
  const p = postingOf(c);
  const folderId = await ensureFolders(driveFolderPath(getBrand(c.brandId), c), { key });
  if ((v.kind || "video") === "video") {
    const file = await outboxFile(p.local.key, v.local.file);
    if (file.size > MAX_BYTES) throw new Error("too big");
    const ext = extOf(v.local.file);
    const up = await uploadToDrive(file, { name: driveFileName(v, ext), folderId, onProgress: say, key });
    // Its still too, or its tile is a blank everywhere but on this laptop.
    const { still } = await probe(file, { still: true }).catch(() => ({}));
    const poster = still ? await uploadToDrive(still, { name: `${versionLabel(v)} · cover.jpg`, folderId, key }).then((x) => x.id || "").catch(() => "") : "";
    return { drive: { id: up.id, link: up.webViewLink || "", folderId, ext, copy: true, ...(poster ? { poster } : {}), ...(by ? { by } : {}) } };
  }
  // A photo, or a carousel's slides in their order: "Revisi 2 · 01.jpg" …
  const names = v.kind === "set" ? (v.local.slides || []).map((f) => (v.local.file === "slides" ? f : `${v.local.file}/${f}`)) : [v.local.file];
  const files = await Promise.all(names.map((n) => outboxFile(p.local.key, n)));
  const total = files.reduce((n, f) => n + f.size, 0) || 1;
  const out = [];
  let done = 0;
  for (let i = 0; i < files.length; i++) {
    const name = `${versionLabel(v)} · ${String(i + 1).padStart(2, "0")}.${extOf(files[i].name)}`;
    const up = await uploadToDrive(files[i], { name, folderId, onProgress: (f) => say((done + f * files[i].size) / total), key });
    out.push({ id: up.id, name });
    done += files[i].size;
  }
  return { driveFiles: out, driveCopy: true, ...(by ? { driveBy: by } : {}) };
}
async function copyOneForPhone({ contentId, versionId }) {
  const c = getContent(contentId);
  const p = postingOf(c);
  const v = p.versions.find((x) => x.id === versionId);
  if (!v?.local?.file) return;
  PHONE.pct.set(versionId, 0);
  tellWatchers(contentId, false);
  const say = (f) => {
    PHONE.pct.set(versionId, f);
    qsa(`[data-phone="${versionId}"]`).forEach((el) => { el.textContent = t("post.phone.copying", { pct: Math.round(f * 100) }); });
  };
  try {
    let patch = null, problem = null;
    for (const to of copyTargets(c)) {
      try { patch = await copyInto(c, v, to, say); break; } catch (e) { problem = e; }
    }
    if (!patch) throw problem || new Error("no drive");
    // Read again: the piece may have changed while the copy went up.
    const fp = postingOf(getContent(contentId));
    updateContent(contentId, { posting: { ...fp, versions: fp.versions.map((x) => (x.id === versionId ? { ...x, ...patch } : x)) } });
  } catch (e) {
    PHONE.failed.set(versionId, Date.now()); // tried again in a while (TRY_AGAIN)
    console.warn("[posting] phone copy failed", e);
  } finally {
    PHONE.pct.delete(versionId);
    tellWatchers(contentId, true);
  }
}
// The gallery's one tap: the cut chosen for Instagram, else the newest.
export function downloadCutOf(c) {
  const p = postingOf(c);
  return p.versions.find((x) => x.id === p.finalId) || latestOf(p);
}
export function ownDownloadLabel(c, v) {
  const n = v.kind === "set" ? ownFiles(c, v).length : 1;
  const what = v.kind === "set" ? t("post.cl.dlSet", { n }) : v.kind === "image" ? t("post.cl.dlImage") : t("post.cl.dlVideo");
  return `${what} · ${v.status === "approved" ? "FINAL" : versionLabel(v)}`;
}
function ownDownloadHTML(c, v) {
  if (!canDownloadCut(c, v)) return "";
  return `<div class="pst-cl-dl"><button type="button" class="btn btn-secondary btn-sm" data-own-dl="${escapeHtml(v.id)}">${icon("download", { size: 14 })}${escapeHtml(ownDownloadLabel(c, v))}</button></div>`;
}
const saveFile = (href, name) => {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
};
// The button spins while the file is read; several slides one after another.
export async function downloadCut(c, v, btn) {
  if (!btn || btn.disabled) return;
  if (!(await finalChecked(c, v, { title: t("dc.title.download"), confirmLabel: t("dc.go.download") }))) return;
  // Saving the tick repaints the page: the button pressed may be gone.
  if (!btn.isConnected) btn = document.createElement("button");
  const label = btn.innerHTML;
  btn.disabled = true;
  btn.innerHTML = `<span class="spinner" style="width:14px;height:14px;"></span>${btn.dataset.compact ? "" : `<span>${t("post.cl.dlMaking")}</span>`}`;
  const made = [];
  try {
    const key = postingOf(c).local?.key;
    const files = ownFiles(c, v);
    if (!files.length) throw new Error("no file for this cut");
    for (const f of files) {
      let href;
      if (f.local) {
        href = URL.createObjectURL(await outboxFile(key, f.local));
        made.push(href);
      } else {
        href = await driveVideoURL(f.id, { key: deskDriveKey(c, v) });
      }
      saveFile(href, f.name);
      if (files.length > 1) await new Promise((r) => setTimeout(r, 450));
    }
  } catch (e) {
    console.error("Download failed", e);
    toast(t("post.dl.failed"), "error");
  } finally {
    if (btn.isConnected) { btn.disabled = false; btn.innerHTML = label; }
    // The browser has taken the file by then; the copy in memory can go.
    if (made.length) setTimeout(() => made.forEach((u) => URL.revokeObjectURL(u)), 60000);
  }
}

// ---------------------------------------------------------------- Siap upload
// Everything to post one piece by hand, in one place (owner, 2026-11-24:
// "kalau orang sudah siap upload bisa download videonya langsung dari
// brandlab trs bisa copas caption dsb dengan cepat"): the cut to post, how to
// take it (a download on a computer; on a phone the share sheet, so it lands
// in the gallery or straight in Instagram), and the words to paste.

// The cut that goes up: the one approved (or, working alone, the newest);
// a client gets the one sent to them. null = nothing to take yet.
export function uploadCutOf(c) {
  if (!c) return null;
  if (isClientView(c)) {
    const cp = clientPosting(postingOf(c));
    const v = cp.versions.find((x) => x.id === cp.finalId) || latestOf(cp);
    if (!v) return null;
    const n = v.driveFiles?.length || 1;
    const what = v.kind === "set" ? t("post.cl.dlSet", { n }) : v.kind === "image" ? t("post.cl.dlImage") : t("post.cl.dlVideo");
    return { v, client: true, label: v.status === "approved" ? `${what} · FINAL` : `${what} · ${versionLabel(v)}` };
  }
  const v = downloadCutOf(c);
  return v && canDownloadCut(c, v) ? { v, client: false, label: ownDownloadLabel(c, v) } : null;
}

// Save it (a computer): the same download as the tile and the client's page.
export function downloadUploadCut(c, btn) {
  const cut = uploadCutOf(c);
  if (!cut || !btn || btn.disabled) return;
  return cut.client ? clientDownload(c, cut.v, btn) : downloadCut(c, cut.v, btn);
}

// A phone hands files to its share sheet ("Simpan Video" → gallery, or
// Instagram itself) — a plain download lands in Files, where Instagram
// can't pick it. Only where the browser can share files.
export function canShareFiles() {
  try {
    if (typeof navigator === "undefined" || !navigator.canShare || !navigator.share) return false;
    if (typeof matchMedia === "function" && !matchMedia("(pointer: coarse)").matches) return false;
    return navigator.canShare({ files: [new File([new Uint8Array(1)], "x.mp4", { type: "video/mp4" })] });
  } catch {
    return false;
  }
}
// The share sheet only opens from a tap, and reading the file takes a
// while, so it's two taps: "Siapkan" reads the cut into memory here (with
// progress), then "Simpan / bagikan" opens the sheet at once.
const READY_FILES = new Map(); // contentId → { files: File[], at }
export const preparedUpload = (contentId) => READY_FILES.get(contentId) || null;
export async function prepareUploadShare(c, onProgress = () => {}) {
  const cut = uploadCutOf(c);
  if (!cut) throw new Error("no cut");
  const list = cut.client ? clientFiles(c, cut.v) : ownFiles(c, cut.v);
  const key = postingOf(c).local?.key;
  const files = [];
  for (let i = 0; i < list.length; i++) {
    const f = list[i];
    const part = (x) => onProgress((i + Math.max(0, Math.min(1, x))) / list.length);
    let blob;
    if (f.local) blob = await outboxFile(key, f.local);
    else {
      const href = cut.client ? await clientVideoURL(c, f.id, { onProgress: part }) : await driveVideoURL(f.id, { key: deskDriveKey(c, cut.v), onProgress: part });
      blob = await (await fetch(href)).blob();
    }
    const type = blob.type || (cut.v.kind === "video" || !cut.v.kind ? "video/mp4" : "image/jpeg");
    files.push(new File([blob], f.name, { type }));
    part(1);
  }
  // Only the last piece prepared stays in memory (a video can be 100+ MB).
  READY_FILES.clear();
  READY_FILES.set(c.id, { files, at: Date.now() });
  return files;
}
export async function shareUpload(c) {
  const ready = READY_FILES.get(c.id);
  if (!ready) return false;
  // The caption rides along on the clipboard (owner, 2026-11-25): Instagram
  // opens with the video, he only pastes. Started in the same tap as the
  // sheet — a later write would no longer count as the person's own tap.
  const cap = String(getContent(c.id)?.caption || c.caption || "");
  const copied = cap && navigator.clipboard?.writeText ? navigator.clipboard.writeText(cap).then(() => true, () => false) : Promise.resolve(false);
  try {
    await navigator.share({ files: ready.files, title: c.title || "" });
    if (await copied) toast(t("pqu.capOnClipboard"), "success");
    return true;
  } catch (e) {
    if (e?.name !== "AbortError") { console.warn("[upload] share", e); toast(t("pqu.shareFailed"), "error"); }
    return false;
  }
}

// The thumbnail as a file, in full size, named by its code and title
// ("KP-12 · 5 menu favorit · thumbnail.jpg").
export async function thumbFile(c) {
  const blob = await thumbBlob(c);
  if (!blob?.size) throw new Error("no thumbnail");
  const ext = thumbExt(blob);
  return new File([blob], thumbFileName({ code: videoCode(c), title: c.title, ext }), { type: thumbType(ext) });
}
// Read and waiting for the tap that opens the phone's share sheet.
const READY_THUMB = new Map(); // contentId → { file, of }
const thumbSig = (c) => `${postingOf(c).cover || ""}|${postingOf(c).coverFile?.id || ""}|${(c?.thumbnail || "").length}`;
const thumbReady = (c) => { const r = READY_THUMB.get(c.id); return r?.of === thumbSig(c) ? r.file : null; };
// A computer saves it; a phone hands it to the share sheet ("Simpan Gambar"
// → gallery), where a plain download would hide it in Files. The sheet only
// opens from a fresh tap: when reading the image took too long, it's the
// next tap that opens it.
export async function downloadCover(c, btn, { repaint } = {}) {
  if (!c || btn?.disabled) return;
  const label = btn?.innerHTML;
  const busy = (on) => { if (!btn?.isConnected) return; btn.disabled = on; btn.innerHTML = on ? `<span class="spinner" style="width:14px;height:14px;"></span><span>${t("post.cl.dlMaking")}</span>` : label; };
  try {
    let file = thumbReady(c);
    if (!file) { busy(true); file = await thumbFile(c); }
    if (!canShareFiles() || !navigator.canShare({ files: [file] })) {
      const href = URL.createObjectURL(file);
      saveFile(href, file.name);
      setTimeout(() => URL.revokeObjectURL(href), 60000);
      return;
    }
    READY_THUMB.clear();
    READY_THUMB.set(c.id, { file, of: thumbSig(c) });
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if (e?.name === "AbortError") return;
      if (e?.name !== "NotAllowedError") throw e;
      toast(t("pqu.coverReady"), "success");
      repaint?.();
    }
  } catch (e) {
    console.warn("[upload] thumbnail", e);
    // An image on somebody else's site (an old post's, from Instagram) can't
    // be read from here: open it, and say how to keep it.
    if (thumbAlone(c) && /^https:/.test(c.thumbnail)) { window.open(c.thumbnail, "_blank", "noopener"); toast(t("pqu.coverTab")); }
    else toast(t("post.dl.failed"), "error");
  } finally {
    busy(false);
  }
}

// A thumbnail lives inside the piece's own doc (Firestore caps a doc at
// 1 MB, the script and caption share it), so it's made small: a phone-sized
// JPEG, smaller again if it still comes out big.
export async function thumbDataURL(file) {
  let url = await resizeImageFile(file, { maxDimension: 1280, quality: 0.82, format: "image/jpeg" });
  if (url.length > 450_000) url = await resizeImageFile(file, { maxDimension: 960, quality: 0.72, format: "image/jpeg" });
  if (url.length > 450_000) url = await resizeImageFile(file, { maxDimension: 720, quality: 0.65, format: "image/jpeg" });
  return url;
}

// The hashtags in a caption, once each, in order — for people who put them
// in the first comment.
export function hashtagsOf(caption) {
  return [...new Set(String(caption || "").match(/#[\p{L}\p{N}_]+/gu) || [])];
}

// "Sudah tayang" by hand, the link optional: the same write as the Upload
// step's button, from wherever it's pressed. false = the link isn't one.
export function markPostedByHand(contentId, rawLink = "") {
  const raw = String(rawLink || "").trim();
  const link = igPermalink(raw);
  if (raw && !link) return false;
  const cur = postingOf(getContent(contentId));
  updateContent(contentId, { status: "published", publishedDate: localISODate(), ...(link ? { publishedUrl: link } : {}), posting: { ...cur, ig: { ...(cur.ig || {}), state: "published", byHand: true, postedAt: Date.now(), ...(link ? { permalink: link } : {}) } } });
  if (link && Object.keys(cur.previews || {}).length) cleanPreviews(contentId).catch((e) => console.warn("[posting] previews not cleaned", e));
  return true;
}

// ------------------------------------------------- moving between stages
// Owner, 2027-01-02: "aku terlanjur klik selesai edit, ternyata itu salah
// klik. Nah itu bisa aku balikin lagi ke edit, bisa nggak?"

// What keeps a piece out of Upload, in words; "" when nothing does.
export function uploadHold(c) {
  if (mayGoUp(c)) return "";
  const p = postingOf(c);
  const v = latestOf(p);
  if (v.status === "revision") return t("post.hold.revision");
  const s = approvalStand(getBrand(c.brandId), p, v);
  const names = s.need.length ? s.missing.map((x) => x.name).filter(Boolean).join(", ") : "";
  return names ? t("post.hold.names", { names }) : t("post.hold.any");
}

// Brandlab put it on Instagram itself: it's up, whatever stage is picked here.
const postedByBrandlab = (p) => p.ig?.state === "published" && !!(p.ig.auto || p.ig.mediaId);
// May "Balikin ke Upload" show on a posted piece: one only marked as posted,
// with no link to the post.
export const canUnpost = (c) => { const p = postingOf(c); return !postedByBrandlab(p) && !p.ig?.permalink && !c.publishedUrl; };

// A piece goes to the stage picked by hand ("Balikin ke …", ⋯ → Pindah ke
// tahap lain). A day booked on Instagram is taken off first, after asking: it
// would still go up at its hour. → true once it moved.
export async function moveToStage(contentId, step) {
  const c = getContent(contentId);
  const status = Object.keys(STATUS_STEP).find((s) => STATUS_STEP[s] === step);
  if (!c || !status || stageOf(c) === step) return false;
  const p = postingOf(c);
  if (step === "upload" && !mayGoUp(c)) { toast(uploadHold(c), "error"); return false; }
  if (postedByBrandlab(p)) { toast(t("post.move.live"), "error"); return false; }
  const booked = p.ig?.state === "scheduled" && (step !== "done" || p.ig.auto);
  if (booked) {
    const ok = await confirmDialog({
      title: t("post.move.bookedTitle"),
      message: t("post.move.bookedBody", { when: escapeHtml([dayLabel(c.scheduleDate), p.time].filter(Boolean).join(", ")), step: escapeHtml(stepName(step, c)) }),
      confirmLabel: t("post.move.bookedGo"),
    });
    if (!ok) return false;
    if (p.ig.auto) {
      try { await cancelInstagramPost(contentId); } catch (e) { toast(t(e.code === "busy" ? "post.ig.err.busy" : "post.ig.err.server"), "error"); return false; }
    }
  }
  const now = getContent(contentId);
  if (!now) return false;
  const patch = {
    status,
    ...(now.posting?.ig && (booked || step !== "done") ? { posting: { ...postingOf(now), ig: null, fb: null } } : {}),
    ...(step === "done" ? (now.publishedDate ? {} : { publishedDate: localISODate() }) : now.status === "published" ? { publishedDate: "" } : {}),
  };
  // Where the video puts it anyway needs no mark; any other pick stands until
  // the video changes (js/stage-colors.js stageOf).
  patch.stageHand = stageOf({ ...now, ...patch, stageHand: "" }) === step ? "" : cutMark(now);
  updateContent(contentId, patch);
  return true;
}

// "Batalkan" on the toast right after a stage button: taken BEFORE the press,
// it puts back everything that press changed.
const STAGE_FIELDS = { status: "idea", stageHand: "", publishedDate: "", publishedUrl: "", platform: "", uploadedPlatforms: {} };
export function stageUndo(contentId) {
  const c = getContent(contentId);
  const was = Object.fromEntries(Object.entries(STAGE_FIELDS).map(([k, none]) => [k, structuredClone(c?.[k] ?? none)]));
  const ig = structuredClone(c?.posting?.ig ?? null), fb = structuredClone(c?.posting?.fb ?? null);
  const at = c ? stageOf(c) : "idea";
  return {
    label: t("common.undo"),
    run: () => {
      const now = getContent(contentId);
      if (!now) return;
      // A booking that was taken off never comes back this way: the piece would
      // say "terjadwal" and nothing would go up.
      const unbooked = ig?.state === "scheduled" && !now.posting?.ig;
      const igBack = !unbooked && JSON.stringify(now.posting?.ig ?? null) !== JSON.stringify(ig);
      updateContent(contentId, { ...was, ...(igBack ? { posting: { ...postingOf(now), ig, fb } } : {}) });
      toast(t("cw.back.done", { step: stepName(at, now) }));
    },
  };
}

// A phone or tablet: nothing to drag a file onto, the gallery instead.
const isTouch = () => typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;

// The kit itself, one component for both places it shows (owner,
// 2026-11-24: "tampilan di create juga sama bisa download video"): Antrean →
// Siap upload and the piece's own Upload step in Creator.
// A phone reading a cut into memory: contentId → 0..1.
const PREPARING = new Map();
const kitCopyHTML = (c, what, label, cls = "") => `<button type="button" class="pqu-copy ${cls}" data-u-copy="${what}" data-id="${escapeHtml(c.id)}">${icon("copy", { size: 13 })}${label}</button>`;
export function uploadCopyHTML(c, what) {
  if (what === "caption") return c.caption ? kitCopyHTML(c, "caption", t("pqu.copyCaption"), "is-main") : "";
  if (what === "tags") { const n = hashtagsOf(c.caption).length; return n ? kitCopyHTML(c, "tags", t("pqu.copyTags", { n })) : ""; }
  return kitCopyHTML(c, "title", t("pqu.copyTitle"));
}
export function uploadTakeHTML(c) {
  const cut = uploadCutOf(c);
  if (!cut) return `<span class="pqu-nofile">${icon("info", { size: 13 })}${t(isClientView(c) ? "pqu.noFileClient" : "pqu.noFile")}</span>`;
  if (!canShareFiles()) return `<button type="button" class="cl-cta pqu-take" data-u-dl="${escapeHtml(c.id)}"><span>${escapeHtml(cut.label)}</span><span class="cl-cta-dot pst-dot-drive">${icon("download", { size: 15 })}</span></button>`;
  if (READY_FILES.has(c.id)) return `<button type="button" class="cl-cta pqu-take" data-u-share="${escapeHtml(c.id)}"><span>${t("pqu.share")}</span><span class="cl-cta-dot pst-dot-ok">${icon("send", { size: 15 })}</span></button>`;
  const pct = PREPARING.get(c.id);
  return `<button type="button" class="cl-cta pqu-take" data-u-prep="${escapeHtml(c.id)}" ${pct !== undefined ? "disabled" : ""}><span>${pct !== undefined ? t("pqu.preparing", { pct: Math.round(pct * 100) }) : t("pqu.prepare")}</span><span class="cl-cta-dot pst-dot-drive">${pct !== undefined ? `<span class="spinner" style="width:14px;height:14px;"></span>` : icon("download", { size: 15 })}</span></button>`;
}
// The thumbnail's own line (owner, 2026-11-24: "bisa download dan upload
// thumbnail juga"; 2027-01-02: "di siap upload orang bisa download thumbnail
// juga"): the image, a button to take it along, one to change it for whoever
// may. None yet: says so and gives the button that adds one; a client who
// only reads gets nothing then. A carousel's cover is its first slide, so
// there it's only offered.
export function thumbKitHTML(c) {
  const shown = thumbAlone(c) ? { src: c.thumbnail } : thumbShown(c);
  const may = mayThumb(c);
  if (!shown && !may) return "";
  const pick = (cls, label) => `<label class="${cls} pqu-thumb-pick">${icon("upload", { size: 13 })}${label}<input type="file" accept="${THUMB_ACCEPT}" data-u-thumb="${escapeHtml(c.id)}"></label>`;
  if (!shown) {
    return `<div class="pqu-tn is-none">${takesSlides(c) ? "" : `<span>${t("pqu.thumbNone")}</span>`}${pick("btn btn-secondary btn-sm", t("pqu.thumbUpload"))}</div>`;
  }
  const label = !canShareFiles() ? "pqu.cover" : thumbReady(c) ? "pqu.coverShare" : "pqu.coverPhone";
  return `<div class="pqu-tn">
      ${thumbPicHTML(shown, "pqu-thumb")}
      <button type="button" class="btn btn-secondary pqu-tn-dl" data-u-cover="${escapeHtml(c.id)}">${icon("download", { size: 15 })}<span>${t(label)}</span></button>
      ${may ? pick("pqu-tn-change", t("pqu.thumbChange")) : ""}
    </div>`;
}
// The file to take, the thumbnail, the title; `captionCopy` adds the caption
// and hashtag buttons where the caption isn't shown with its own.
export function uploadKitHTML(c, { captionCopy = false } = {}) {
  const cut = uploadCutOf(c);
  const share = canShareFiles();
  return `<div class="pqu-kit">
      <div class="pqu-actions">
        ${uploadTakeHTML(c)}
        ${thumbKitHTML(c)}
        <div class="pqu-more">${uploadCopyHTML(c, "title")}${captionCopy ? `${uploadCopyHTML(c, "caption")}${uploadCopyHTML(c, "tags")}` : ""}</div>
      </div>
      ${cut && share ? `<small class="pqu-file">${icon("film", { size: 12 })}${escapeHtml(cut.label)}</small>` : ""}
      ${cut && share && READY_FILES.has(c.id) ? `<p class="pqu-hint">${icon("info", { size: 12 })}${t("pqu.shareHint")}</p>` : ""}
    </div>`;
}
async function copyKitText(text, okKey) {
  try {
    await navigator.clipboard.writeText(text);
    toast(t(okKey), "success");
  } catch {
    toast(t("post.cl.capCopyFailed"), "error");
  }
}
// Its buttons, wherever it's painted. The caption copied is the one in the
// box on screen when there is one (Creator's Upload step: maybe just typed).
export function wireUploadKit(root, { repaint } = {}) {
  qsa("[data-u-dl]", root).forEach((b) => b.addEventListener("click", () => downloadUploadCut(getContent(b.dataset.uDl), b)));
  qsa("[data-u-prep]", root).forEach((b) => b.addEventListener("click", async () => {
    const c = getContent(b.dataset.uPrep);
    if (!c || PREPARING.size) return;
    PREPARING.set(c.id, 0);
    repaint?.();
    let last = 0;
    try {
      await prepareUploadShare(c, (x) => {
        PREPARING.set(c.id, x);
        // A label update, not a repaint (keeps the page still).
        const label = qs(`[data-u-prep="${CSS.escape(c.id)}"] span`, root);
        if (label && Date.now() - last > 200) { last = Date.now(); label.textContent = t("pqu.preparing", { pct: Math.round(x * 100) }); }
      });
      toast(t("pqu.prepared"), "success");
    } catch (e) {
      console.error("[upload] prepare", e);
      toast(t("post.dl.failed"), "error");
    }
    PREPARING.delete(c.id);
    if (root.isConnected) repaint?.();
  }));
  qsa("[data-u-share]", root).forEach((b) => b.addEventListener("click", () => shareUpload(getContent(b.dataset.uShare))));
  qsa("[data-u-cover]", root).forEach((b) => b.addEventListener("click", () => downloadCover(getContent(b.dataset.uCover), b, { repaint })));
  qsa("[data-u-thumb]", root).forEach((input) => input.addEventListener("change", () => {
    const file = input.files?.[0];
    input.value = "";
    if (file) setThumbnail(input.dataset.uThumb, file, () => { if (root.isConnected) repaint?.(); });
  }));
  qsa(".pqu-tn img[data-local-img]", root).forEach((img) => {
    const key = getContent(img.closest(".pqu-tn").querySelector("[data-u-cover]")?.dataset.uCover)?.posting?.local?.key;
    if (key) outboxFileURL(key, img.dataset.localImg).then((url) => { img.src = url; }).catch(() => {});
  });
  qsa("[data-u-copy]", root).forEach((b) => b.addEventListener("click", () => {
    const c = getContent(b.dataset.id);
    if (!c) return;
    const caption = qs("#pst-caption", root)?.value ?? c.caption ?? "";
    if (b.dataset.uCopy === "title") copyKitText(c.title || "", "pqu.copiedTitle");
    else if (b.dataset.uCopy === "tags") copyKitText(hashtagsOf(caption).join(" "), "pqu.copiedTags");
    else copyKitText(caption, "post.cl.capCopied");
  }));
}

// The editor's side of "not connected yet": only the client can connect
// the Drive the cuts go into.
function clientGapHTML(gap) {
  if (gap === "connect") return clientConnectHTML(getBrand(scopeBrandId()));
  return `<div class="pst-empty pst-connect">
      <span class="pst-empty-art is-drive">${icon("folder", { size: 26 })}</span>
      <b>${t("post.cl.waitTitle")}</b>
      <span>${tc("post.cl.waitBody")}</span>
    </div>`;
}
function clientDriveBoxHTML() {
  const setup = DRIVE.reason === "setup";
  return `<div class="pst-empty pst-connect">
      <span class="pst-empty-art is-drive">${icon("folder", { size: 26 })}</span>
      <b>${t("post.cl.driveTitle")}</b>
      <span>${tc("post.cl.driveBody")}</span>
      ${setup ? `<span class="pst-hint">${icon("info", { size: 13 })}${t("post.drive.setup")}</span>` : ""}
      <button type="button" class="cl-cta pst-cta" id="pst-connect" ${setup ? "disabled" : ""}><span>${t("post.cl.driveCta")}</span><span class="cl-cta-dot pst-dot-drive">${icon("link", { size: 16 })}</span></button>
    </div>`;
}
// Or one folder link instead of connecting (js/client-folder.js): the same
// box as on top of the client's list.
function clientConnectHTML(b) {
  const box = isClientMember(b) ? clientFolderHTML(b) : "";
  return box ? `${box}<div class="cf-or"><span>${t("cf.cl.or")}</span><button type="button" class="btn btn-secondary" id="pst-connect">${icon("link", { size: 15 })}${t("post.cl.driveCta")}</button></div>` : clientDriveBoxHTML();
}

// Upload step, client side: when it goes up, the file to download (the
// approved cut, else the newest one sent) and the caption to copy. Posting
// itself stays on Wepeka's account.
function clientPostHTML(c, p, key, { gap = false } = {}) {
  const when = c.scheduleDate ? `${dayLabel(c.scheduleDate)}${p.time ? `, ${p.time}` : ""}` : t("pq.noDate");
  const link = p.ig?.permalink || c.publishedUrl || "";
  const cp = clientPosting(p);
  const dv = cp.versions.find((v) => v.id === cp.finalId) || latestOf(cp);
  const file = gap ? clientGapHTML(gap)
    : dv ? `<div class="pst-cl-file">${uploadKitHTML(c)}<p class="pst-hint">${icon(dv.status === "approved" ? "check" : "info", { size: 13 })}${escapeHtml(dv.status === "approved" ? t("post.cl.dlFinal") : t("post.cl.dlNotYet", { label: versionLabel(dv) }))}</p></div>`
    : `<p class="pst-hint">${icon("clock", { size: 13 })}${tc("post.cl.dlNone")}</p>`;
  return `<section class="pst-block pst-post">
      <div class="pst-embed-top"><span class="pst-badge is-${key}" style="--pst:${STATE_COLOR[key]}">${icon(STATE_ICON[key], { size: 11 })}${escapeHtml(stateLabel(c, key))}</span></div>
      <p class="pst-client-line">${icon("calendar", { size: 13 })} ${t("post.cl.when", { when: escapeHtml(when) })}</p>
      ${file}
      ${c.caption ? `<div class="pst-cap-read"><div class="pst-cap-head"><span class="pst-sub">${t("post.cl.caption")}</span><button type="button" class="pst-link" data-cl-cap>${icon("copy", { size: 13 })}${t("post.cl.capCopy")}</button>${uploadCopyHTML(c, "tags")}</div><p>${escapeHtml(c.caption)}</p></div>` : ""}
      ${link ? `<a class="btn btn-secondary btn-sm" href="${escapeHtml(link)}" target="_blank" rel="noopener">${icon("instagram", { size: 14 })}${t("post.cl.openIg")}</a>` : ""}
    </section>`;
}

// Every cut so far as a row of cards, oldest first (owner, 2026-11-02:
// "kalau di-click hasil revisian videonya ada semua"); tap one to play it.
function versionsHTML(p, v, up, { add = true, sent = false } = {}) {
  return `<div class="pst-vgal-wrap">
      <span class="pst-sub">${t("post.v.all", { n: p.versions.length })}</span>
      <div class="pst-vgal" role="list">
        ${p.versions.map((x) => `<button type="button" role="listitem" class="pst-vcard ${x.id === v.id ? "is-on" : ""}" data-vid="${x.id}" aria-pressed="${x.id === v.id}" style="--pst:${STATE_COLOR[x.status === "pending" ? "review" : x.status === "revision" ? "revision" : "ready"]}">
            <span class="pst-vcard-img" data-vthumb="${x.id}" ${x.poster ? `data-vposter="${escapeHtml(x.poster)}"` : ""}>${icon(x.kind === "set" ? "layers" : x.kind === "image" ? "image" : "play", { size: 18 })}</span>
            ${x.id === p.finalId ? `<em class="pst-vcard-final" title="${escapeHtml(t("post.v.final"))}">${icon("instagram", { size: 11 })}</em>` : ""}
            ${sent && sentToClient(p, x) ? `<em class="pst-vcard-sent" title="${escapeHtml(t("post.mark.cutTitle"))}">${icon("check", { size: 11 })}${t("post.mark.cut")}</em>` : ""}
            <span class="pst-vcard-l">${escapeHtml(versionLabel(x))}</span>
            <small><i aria-hidden="true"></i>${t(`post.v.st.${x.status}`)}</small>
          </button>`).join("")}
        ${add ? `<button type="button" class="pst-vcard is-add" id="pst-add" ${up ? "disabled" : ""}><span class="pst-vcard-img">${icon("plus", { size: 20 })}</span><span class="pst-vcard-l">${t("post.v.upload")}</span></button>` : ""}
      </div>
    </div>`;
}

// The piece and its trial cuts (KP-12, KP-12B …), one tap apart.
function trialsHTML(c) {
  const main = c.trialOf ? getContent(c.trialOf) || c : c;
  const family = [main, ...listContent(main.brandId).filter((x) => x.trialOf === main.id).sort((a, b) => (a.trial || "").localeCompare(b.trial || ""))];
  const add = `<button type="button" class="pst-trial-add" id="pst-trial-add">${icon("plus", { size: 13 })}${t(family.length > 1 ? "post.trial.addMore" : "post.trial.add")}</button>`;
  if (family.length < 2) return `<div class="pst-trials is-solo">${add}<span class="pst-trials-hint">${t("post.trial.hint")}</span></div>`;
  return `<div class="pst-trials" role="group" aria-label="${escapeHtml(t("post.trial.label"))}">
      <span class="pst-trials-l">${icon("target", { size: 13 })}${t("post.trial.label")}</span>
      ${family.map((x) => `<button type="button" class="pst-trial ${x.id === c.id ? "is-on" : ""}" data-trial-open="${escapeHtml(x.id)}" ${x.id === c.id ? 'aria-current="true"' : ""} style="--pst:${STATE_COLOR[postingState(x)]}"><i></i>${escapeHtml(videoCode(x) || (x.trial ? `Trial ${x.trial}` : t("post.trial.main")))}</button>`).join("")}
      ${add}
    </div>`;
}

function formatLineHTML(v) {
  const issues = formatIssues(v);
  if (issues.length) return `<p class="pst-warn">${icon("info", { size: 13 })}${issues.map(escapeHtml).join(" · ")}</p>`;
  return `<p class="pst-ok">${icon("check", { size: 13 })}${t("post.check.ok")}${v.dur ? ` · ${clock(v.dur)}` : ""}${v.w ? " · 9:16" : ""}</p>`;
}

// The post's kind, picked here and written back to the folder for Claude.
const TYPES = ["reels", "carousel", "foto", "story"];
function extrasHTML(p, v, c) {
  return `
    <div class="pst-types" role="group" aria-label="${escapeHtml(t("post.type.label"))}">
      ${TYPES.map((k) => `<button type="button" class="pst-type ${(p.type || "reels") === k ? "is-on" : ""}" data-type="${k}" aria-pressed="${(p.type || "reels") === k}">${icon(k === "carousel" ? "layers" : k === "foto" ? "image" : k === "story" ? "clock" : "play", { size: 13 })}${t(`post.type.${k}`)}</button>`).join("")}
    </div>
    ${(p.type || "reels") === "reels" && teamOn(c) ? `<label class="pst-switch"><input type="checkbox" id="pst-trialreel" ${p.trialReel ? "checked" : ""}><span><b>${t("post.trialReel.label")}</b><small>${t("post.trialReel.hint")}</small></span></label>` : ""}`;
}

// The piece's thumbnail, in the Edit step (owner, 2027-01-02: "orang bisa
// masukkan thumbnail yang dengan gampang juga di edit"): pick an image (or
// drop it here), or take the frame on screen; it's the one used right away.
// A video only: a carousel's cover is its first slide. On the laptop with
// the piece's folder also every cover in it, one tap each.
const thumbPicHTML = (shown, cls) => (shown.local
  ? `<span class="${cls}"><img data-local-img="${escapeHtml(shown.local)}" alt=""></span>`
  : `<span class="${cls}"><img src="${escapeHtml(shown.src)}" alt=""></span>`);
export function thumbSectionHTML(c, p, v, ui = {}, { frame = false } = {}) {
  if (takesSlides(c) || (v?.kind && v.kind !== "video")) return "";
  const may = mayThumb(c);
  const shown = thumbShown(c);
  const ask = thumbBlockHTML(c, ui);
  if (!may && !shown && !ask) return "";
  const covers = coverFolderHere(c) ? p.covers || [] : [];
  const fromEditor = (f) => (p.thumb?.file === f ? `<em class="pst-cover-ed">${t("post.thumb.done")}</em>` : "");
  const hint = SAVING_THUMB.has(c.id) ? `<span class="spinner" style="width:12px;height:12px;"></span>${t("post.tn.saving")}`
    : shown ? t("post.tn.used") : may ? t(isTouch() ? "post.tn.nonePhone" : "post.tn.none") : "";
  return `<section class="pst-block pst-tn ${shown ? "has-tn" : ""}" ${may ? "data-tn-drop" : ""}>
      <div class="pst-tn-top">
        ${shown ? thumbPicHTML(shown, "pst-tn-pic") : may ? `<button type="button" class="pst-tn-pic is-empty" data-tn-pick aria-label="${escapeHtml(t("post.tn.pick"))}">${icon("image", { size: 22 })}</button>` : ""}
        <div class="pst-tn-side">
          <b>${t("post.tn.title")}</b>
          ${hint ? `<small>${hint}</small>` : ""}
          ${may ? `<div class="pst-tn-btns">
            <button type="button" class="btn ${shown ? "btn-secondary" : "btn-primary"} btn-sm" data-tn-pick id="pst-cover-file">${icon("upload", { size: 14 })}${t(shown ? "post.tn.change" : "post.tn.pick")}</button>
            ${frame ? `<button type="button" class="btn btn-secondary btn-sm" id="pst-cover-frame">${icon("film", { size: 14 })}${t("post.tn.frame")}</button>` : ""}
            ${shown ? `<button type="button" class="btn btn-ghost btn-sm" id="pst-tn-remove">${icon("trash", { size: 14 })}${t("common.remove")}</button>` : ""}
          </div>` : ""}
        </div>
      </div>
      ${covers.length > 1 || (covers.length && !p.cover) ? `<div class="pst-covers"><span class="pst-sub">${t("post.tn.folder")}</span><div class="pst-cover-row">${covers.map((f) => `<button type="button" class="pst-cover ${p.cover === f ? "is-on" : ""}" data-cover="${escapeHtml(f)}" aria-pressed="${p.cover === f}" title="${escapeHtml(f)}"><img data-local-img="${escapeHtml(f)}" alt="">${fromEditor(f)}</button>`).join("")}</div></div>` : ""}
      ${ask}
    </section>`;
}

function localWhereHTML(p, v) {
  return `<p class="pst-where">${icon("folder", { size: 13 })}<span><b>${t("post.local.where")}</b> ${[OUT.name || "Outbox", ...p.local.key.split("/")].map(escapeHtml).join(" › ")} › ${escapeHtml(v.local.file)}</span></p>`;
}

function localConnectHTML() {
  const again = OUT.needsPermission;
  return `<div class="pst-empty pst-connect">
      <span class="pst-empty-art is-mac">${icon("folder", { size: 26 })}</span>
      <b>${t(again ? "post.local.againTitle" : "post.local.title")}</b>
      <span>${t(again ? "post.local.againBody" : "post.local.body")}</span>
      <button type="button" class="cl-cta pst-cta" id="pst-local"><span>${t(again ? "post.local.againCta" : "post.local.cta")}</span><span class="cl-cta-dot pst-dot-drive">${icon("folder", { size: 16 })}</span></button>
    </div>`;
}

// Carousel arrows + "1/7" (owner, 2026-11-10: "tambahin juga tombol buat
// slide kalau carrousel"): a mouse can't swipe the row, so ‹ › step one slide.
function slideNavHTML(n) {
  if (n < 2) return "";
  return `<span class="pst-slide-n">1/${n}</span>`
    + `<button type="button" class="pst-slide-go is-prev" data-slide-go="-1" aria-label="${escapeHtml(t("post.slide.prev"))}" disabled>${icon("chevronLeft", { size: 20 })}</button>`
    + `<button type="button" class="pst-slide-go is-next" data-slide-go="1" aria-label="${escapeHtml(t("post.slide.next"))}">${icon("chevronRight", { size: 20 })}</button>`;
}

// One wiring for every carousel on the page (Mac folder or client's Drive):
// the counter follows the swipe, the arrows step and hide at the ends.
function wireSlides(root) {
  qsa(".pst-player.is-slides", root).forEach((box) => {
    const row = qs(".pst-slides", box);
    if (!row || row.dataset.wired) return;
    row.dataset.wired = "1";
    const total = row.children.length;
    const at = () => Math.min(total - 1, Math.max(0, Math.round(row.scrollLeft / (row.clientWidth || 1))));
    const show = () => {
      const i = at();
      const n = qs(".pst-slide-n", box);
      if (n) n.textContent = `${i + 1}/${total}`;
      const prev = qs(".pst-slide-go.is-prev", box), next = qs(".pst-slide-go.is-next", box);
      if (prev) prev.disabled = i <= 0;
      if (next) next.disabled = i >= total - 1;
    };
    row.addEventListener("scroll", show, { passive: true });
    // A straight jump to the next slide: a smooth scroll on a snapping row
    // can stop halfway between two slides.
    qsa("[data-slide-go]", box).forEach((b) => b.addEventListener("click", (e) => {
      e.stopPropagation();
      const i = Math.min(total - 1, Math.max(0, at() + Number(b.dataset.slideGo)));
      row.scrollLeft = i * row.clientWidth;
      show();
    }));
    show();
  });
}

// A local cut plays straight from the Mac folder; a carousel is a row of
// slides to swipe, a photo just the photo.
function localPlayerHTML(v, tag, c) {
  const key = postingOf(c).local?.key || "";
  const label = tag ? `<span class="pst-tag">${tag} · ${escapeHtml(versionLabel(v))}</span>` : "";
  if (v.kind === "set" || v.kind === "image") {
    const files = v.kind === "image" ? [v.local.file] : (v.local.slides || []).map((f) => (v.local.file === "slides" ? f : `${v.local.file}/${f}`));
    return `<div class="pst-player is-slides" data-key="${escapeHtml(key)}">${label}<div class="pst-slides">${files.map((f) => `<img data-local-img="${escapeHtml(f)}" alt="">`).join("")}</div>${slideNavHTML(files.length)}${phoneLineHTML(v)}</div>`;
  }
  return `<div class="pst-player" data-pv="${escapeHtml(v.id)}" data-key="${escapeHtml(key)}" data-local="${escapeHtml(v.local.file)}">${label}<video playsinline preload="metadata" ${tag === "A" ? "muted" : ""}></video>${phoneLineHTML(v)}</div>`;
}
// On the Mac: whether this cut can be opened on the phone yet.
function phoneLineHTML(v) {
  if (!hasDesk()) return "";
  const pct = phoneCopyPct(v.id);
  if (pct !== undefined) return `<span class="pst-phone" data-phone="${escapeHtml(v.id)}">${t("post.phone.copying", { pct: Math.round(pct * 100) })}</span>`;
  return v.drive?.id || v.driveFiles?.length ? `<span class="pst-phone is-on">${icon("check", { size: 12 })}${t("post.phone.ready")}</span>` : "";
}

// A Drive video is fetched into the tab first (js/drive.js driveVideoURL);
// the player says so while it loads.
function playerHTML(cut, tag, c) {
  const v = playCut(c, cut);
  if (c && !watchesCut(c, v)) {
    return `<div class="pst-player" data-pv="${escapeHtml(v.id)}"><span class="pst-loading">${icon("info", { size: 16 })}<span>${escapeHtml(elsewhereText(c, v))}</span></span></div>`;
  }
  if (readsFromMac(v, OUT.connected, c)) return localPlayerHTML(v, tag, c);
  if (v.driveFiles && v.kind !== "video") {
    return `<div class="pst-player is-slides" data-cut="${escapeHtml(v.id)}"><div class="pst-slides">${v.driveFiles.map((f) => `<img data-drive-img="${escapeHtml(f.id)}" alt="">`).join("")}</div>${slideNavHTML(v.driveFiles.length)}</div>`;
  }
  const fromDrive = !v.url && v.drive?.id;
  return `<div class="pst-player" data-pv="${escapeHtml(v.id)}" ${v.url ? "data-ready" : ""} ${fromDrive ? `data-drive="${escapeHtml(v.drive.id)}"` : ""}>${tag ? `<span class="pst-tag">${tag} · ${escapeHtml(versionLabel(v))}</span>` : ""}<video ${v.url ? `src="${escapeHtml(v.url)}"` : ""} playsinline preload="metadata" ${tag === "A" ? "muted" : ""}></video>${fromDrive ? `<span class="pst-loading">${icon("folder", { size: 16 })}<span>${t("post.load")}</span><b>0%</b></span>` : ""}</div>`;
}

// A repaint keeps the players it already has (owner, 2026-11-02: after a
// note "detiknya gak balik ke 0:00, tinggal aku lanjutin"): same cut, same
// <video>, still at its second — paused or playing. Called around innerHTML.
function keepPlayers(root) {
  const old = new Map(qsa(".pst-player[data-pv][data-ready]", root).map((el) => [el.dataset.pv, el]));
  return () => qsa(".pst-player[data-pv]", root).forEach((el) => {
    const was = old.get(el.dataset.pv);
    if (!was || !qs("video", was)) return;
    qs(".pst-tag", was)?.remove();
    const tag = qs(".pst-tag", el);
    if (tag) was.prepend(tag);
    qs("video", was).muted = qs("video", el)?.hasAttribute("muted") || false;
    el.replaceWith(was);
  });
}

// Each note as a dot on the timeline; a tap jumps there. Whole-video notes
// have no spot on it.
function marksHTML(p, v) {
  const dur = v.dur || 0;
  const mine = (p.notes || []).filter((n) => n.versionId === v.id && !isWhole(n));
  if (!mine.length) return "";
  return `<div class="pst-marks" data-dur="${dur}">${mine.map((n) => `<button type="button" class="pst-mark ${n.done ? "is-done" : ""} ${n.by === "client" ? "is-client" : ""}" data-seek="${n.t}" data-mark-t="${n.t}" style="--at:${dur ? Math.min(1, n.t / dur) : 0}" title="${escapeHtml(`${clock(n.t)} · ${n.text}`)}" aria-label="${escapeHtml(`${clock(n.t)} · ${n.text}`)}"></button>`).join("")}</div>`;
}

function connectHTML() {
  const setup = DRIVE.reason === "setup";
  return `<div class="pst-empty pst-connect">
      <span class="pst-empty-art is-drive">${icon("folder", { size: 26 })}</span>
      <b>${t("post.drive.title")}</b>
      <span>${t("post.drive.body")}</span>
      ${setup ? `<span class="pst-hint">${icon("info", { size: 13 })}${t("post.drive.setup")}</span>` : ""}
      <button type="button" class="cl-cta pst-cta" id="pst-connect" ${setup ? "disabled" : ""}><span>${t("post.drive.cta")}</span><span class="cl-cta-dot pst-dot-drive">${icon("link", { size: 16 })}</span></button>
    </div>`;
}

function whereHTML(brand, c, v) {
  return `<p class="pst-where">${icon("folder", { size: 13 })}<span><b>${t("post.drive.where")}</b> ${driveFolderPath(brand, c).map(escapeHtml).join(" › ")}</span>${v.drive.link ? `<a href="${escapeHtml(v.drive.link)}" target="_blank" rel="noopener">${t("post.drive.open")}</a>` : ""}</p>`;
}

// Approving, on its own (owner, 2026-12-29: "tumpuk komen dan approval" —
// the two used to share one box, and approving closed the notes): who has
// approved this cut, who hasn't yet, and this account's own button.
function approvalHTML(c, p, v, ui) {
  const brand = getBrand(c.brandId);
  const me = currentUid();
  const label = escapeHtml(versionLabel(v));
  // The client answers only on the cut sent to them.
  if (ui.client && v.id !== p.client?.versionId) return `<section class="pst-block pst-appr"><p class="pst-result">${icon("layers", { size: 15 })}<span>${t("post.cl.older")}</span></p></section>`;
  const s = approvalStand(brand, p, v);
  const ok = v.status === "approved";
  const mine = s.list.some((a) => a.uid === me);
  const asked = s.need.includes(me);
  const may = canApproveCut(brand, me);
  const booked = ["scheduled", "published"].includes(p.ig?.state) || c.status === "published";
  const final = p.versions.find((x) => x.id === p.finalId);
  const person = (a) => (a.uid === me ? t("post.appr.me", { name: a.name || myName(brand) }) : a.name || t(a.by === "client" ? "post.note.client" : "post.appr.team"));
  const rows = [
    ...s.list.map((a) => `<li class="is-ok">${icon("check", { size: 14 })}<span><b>${t("post.appr.by", { names: escapeHtml(person(a)) })}</b>${a.by === "client" ? `<em class="pst-note-who is-client">${t("post.note.client")}</em>` : ""}${a.at ? `<small>${escapeHtml(timeLabel(a.at))}</small>` : ""}</span></li>`),
    ...(v.status !== "revision" && (s.list.length || s.need.length > 1) ? s.missing : []).map((a) => `<li>${icon("clock", { size: 14 })}<span><b>${escapeHtml(a.uid === me ? t("post.appr.me", { name: myName(brand) || a.name }) : a.name || t("post.appr.team"))}</b><small>${t("post.appr.notYet")}</small></span></li>`),
  ].join("");
  const okBtn = (key) => `<button type="button" class="cl-cta pst-cta" id="pst-ok"><span>${t(key, { label })}</span><span class="cl-cta-dot pst-dot-ok">${icon("check", { size: 16 })}</span></button>`;
  let head;
  let btn = "";
  if (v.status === "revision") {
    head = ui.client ? `<p class="pst-result is-rev">${icon("refresh", { size: 15 })}<span>${tc("post.cl.revising")}</span></p>`
      : `<p class="pst-result is-rev">${icon("refresh", { size: 15 })}<span>${t("post.decide.revising")} <button type="button" class="pst-link" id="pst-undo">${t("post.decide.undo")}</button></span></p>`;
    if (ui.client && may) btn = okBtn("post.cl.ok");
  } else if (ok) {
    head = `<p class="pst-result is-ok">${icon("check", { size: 15 })}<span>${ui.client ? t(s.missing.length ? "post.appr.yoursIn" : "post.cl.approved")
      : v.id === p.finalId ? t("post.decide.approved") : `${t("post.decide.approvedOther", { label: escapeHtml(final ? versionLabel(final) : "") })} <button type="button" class="pst-link" id="pst-use">${t("post.decide.useThis")}</button>`}</span></p>`;
    // Someone else approved it: this account can still put its name to it.
    if (!mine && !booked && (asked || (may && !s.need.length && s.list.length))) btn = `<button type="button" class="btn btn-secondary btn-sm" id="pst-ok">${icon("check", { size: 14 })}${t("post.appr.meToo")}</button>`;
  } else {
    head = `<h4>${t(s.list.length && (mine || !may) ? "post.appr.halfTitle" : ui.client ? "post.cl.ask" : "post.decide.title", { label })}</h4>`;
    if (!mine && may) btn = okBtn("post.decide.ok");
    else if (!may) head += `<p class="pst-hint">${icon("lock", { size: 13 })}${t("post.appr.only", { names: escapeHtml(approverChoices(brand).filter((x) => s.need.includes(x.uid)).map((x) => x.name).filter(Boolean).join(", ")) })}</p>`;
  }
  // Taking it back: my own, or one from before names were kept.
  const back = !booked && v.status !== "revision" && (mine || (ok && !s.list.length)) ? `<button type="button" class="pst-link" id="pst-unok">${t("post.appr.undo")}</button>` : "";
  const set = canSetApprovers(brand) && !ui.client ? `<button type="button" class="pst-link" id="pst-approvers">${icon("users", { size: 13 })}${t("post.appr.set")}</button>` : "";
  return `<section class="pst-block pst-appr ${ok ? "is-ok" : v.status === "revision" ? "is-rev" : ""}">
      <div class="pst-rev-ask"><div class="pst-appr-head">${head}</div>${btn}</div>
      ${rows ? `<ul class="pst-appr-who">${rows}</ul>` : ""}
      ${back || set ? `<div class="pst-appr-foot">${back}${set}</div>` : ""}
    </section>`;
}

// The revision column (owner, 2026-11-02: "lebih clear dilihat kolom
// revisinya"): what changed in this cut, the notes by second and the box to
// write the next one — sitting right next to the video. Writing a note on an
// unchecked cut is asking for changes, so there's no separate "Minta revisi"
// step. An approved cut still takes comments (2026-12-29): they leave the
// approval alone, and "Minta revisi" next to it opens the cut up again.
function decideHTML(c, p, v, prev, ui, editor = "", timed = true) {
  const label = versionLabel(v);
  const mine = p.notes.filter((n) => n.versionId === v.id).sort(byTime);
  // The last cut's notes still open, and the ones Claude says this cut fixed.
  const fixedInCut = (n) => n.doneBy === "editor";
  const older = prev ? p.notes.filter((n) => n.versionId === prev.id && (!n.done || fixedInCut(n))).sort(byTime) : [];
  const who = (n) => (n.by === "client" ? `<em class="pst-note-who is-client">${escapeHtml(n.name ? t("post.note.clientNamed", { name: n.name }) : t("post.note.client"))}</em>` : ui.client ? `<em class="pst-note-who">${escapeHtml(clientTeam(c))}</em>` : n.name ? `<em class="pst-note-who">${escapeHtml(n.name)}</em>` : "") + (fixedInCut(n) ? `<em class="pst-note-who">${t("post.note.fixedInCut")}</em>` : "");
  const chip = (n) => (isWhole(n)
    ? `<span class="pst-note-t is-whole">${icon("expand", { size: 10 })}${t(timed ? "post.note.whole" : "post.note.wholePlain")}</span>`
    : `<button type="button" class="pst-note-t" data-seek="${n.t}" title="${escapeHtml(t("post.note.jump"))}">${icon("play", { size: 10 })}${clock(n.t)}</button>`);
  const note = (n, here) => `<div class="pst-note ${n.done ? "is-done" : ""}" ${here && !isWhole(n) ? `data-note-at="${n.t}"` : ""}>${chip(n)}<span>${who(n)}${escapeHtml(n.text)}</span>${ui.client ? (n.done ? `<em class="pst-note-who">${t("post.note.done")}</em>` : "") : `<label><input type="checkbox" data-note="${n.id}" ${n.done ? "checked" : ""}>${t("post.note.done")}</label>`}</div>`;
  // The client writes only on the cut sent to them; nobody after it's up.
  const current = !ui.client || v.id === p.client?.versionId;
  const up = p.ig?.state === "published" || c.status === "published";
  const writing = current && !up;
  const approved = v.status === "approved";
  // Booked on Instagram: comments yes, opening it up again no.
  const reopen = approved && p.ig?.state !== "scheduled";
  // A video note is pinned to the second on screen, or — picked here — goes
  // for the whole video.
  const whole = timed && !!ui.noteWhole;
  const scope = (key, on, ic, label) => `<button type="button" class="pst-type ${on ? "is-on" : ""}" data-note-scope="${key}" aria-pressed="${on}">${icon(ic, { size: 13 })}${label}</button>`;
  const open = mine.filter((n) => !n.done).length;
  const send = approved ? t(whole || !timed ? "post.appr.comment" : "post.appr.commentAt", { time: clock(ui.t) }) : whole ? t("post.note.sendWhole") : timed ? t("post.note.send", { time: clock(ui.t) }) : t("post.note.sendPlain");
  return `
    ${approvalHTML(c, p, v, ui)}
    <section class="pst-block pst-rev">
      ${v.changeNote ? `<p class="pst-change">${icon("edit", { size: 13 })}<span><b>${t("post.change.title", { label: escapeHtml(label) })}</b> ${escapeHtml(v.changeNote)}</span></p>` : ""}
      ${mine.length || writing ? `<div class="pst-rev-title">${icon("edit", { size: 15 })}<b>${t(approved ? "post.appr.notesTitle" : "post.rev.title", { label: escapeHtml(label) })}</b>${mine.length ? `<span class="pst-rev-n ${open ? "" : "is-clear"}">${open ? t("post.rev.open", { n: open }) : t("post.rev.allDone")}</span>` : ""}</div>` : ""}
      ${mine.length ? `<div class="pst-notes">${mine.map((n) => note(n, true)).join("")}</div>` : writing && !approved ? `<p class="pst-rev-empty">${t(timed ? "post.rev.empty" : "post.rev.emptyPlain")}</p>` : ""}
      ${writing ? `
        <div class="pst-compose ${approved ? "is-comment" : ""}">
          ${timed ? `<div class="pst-types pst-note-scope" role="group" aria-label="${escapeHtml(t("post.note.scope"))}">${scope("here", !whole, "clock", t("post.note.scopeHere"))}${scope("whole", whole, "expand", t("post.note.whole"))}</div>` : ""}
          <label class="pst-compose-top" for="pst-note-text">${timed && !whole ? `<span class="pst-compose-t" id="pst-compose-t">${clock(ui.t)}</span>` : ""}<b>${t(approved ? "post.appr.commentLabel" : whole ? "post.note.labelWhole" : timed ? "post.note.label" : "post.note.labelPlain")}</b></label>
          <textarea class="textarea" id="pst-note-text" rows="2" placeholder="${escapeHtml(t(whole ? "post.note.phWhole" : "post.note.ph"))}">${escapeHtml(ui.noteDraft || "")}</textarea>
          <div class="pst-compose-foot"><small>${t(approved ? "post.appr.commentHint" : whole ? "post.note.hintWhole" : timed ? "post.note.hint" : "post.note.hintPlain")}</small>${reopen ? `<button type="button" class="btn btn-secondary btn-sm" id="pst-note-revise">${t("post.decide.revise")}</button>` : ""}<button type="button" class="btn btn-primary btn-sm" id="pst-note-send" data-key="${approved ? "post.appr.commentAt" : "post.note.send"}">${send}</button></div>
        </div>` : ""}
      ${older.length ? `<div class="pst-notes is-prev"><div class="pst-sub">${t("post.note.prev", { label: escapeHtml(versionLabel(prev)) })}</div>${older.map((n) => note(n, false)).join("")}</div>` : ""}
      ${editor}
    </section>`;
}

// ---------------------------------------------------------------- client
// The brand's client (owner, 2026-11-09: "aku mau quatro buka lewat
// brandlab … aku yang take control"): invited as "Klien" in Kerja Tim, they
// open this same Antrean in their own Brandlab — watch, note, approve,
// never post. The cuts go into the client's OWN Google Drive (connected
// from their Brandlab), not into Brandlab's storage; once a cut is approved
// the older ones are deleted from their Drive. Only for cuts in the Mac
// folder, which this tab can read.
const SENDING = new Map(); // contentId → { pct }
const timeLabel = (ms) => new Date(ms).toLocaleString(getLang() === "en" ? "en-US" : "id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// The brand's clients, and whose Drive gets the cuts (brand.clientDrive,
// written by the server when a client connects theirs).
export const clientsOf = (brand) => Object.entries(brand?.members || {}).filter(([, m]) => m?.klien && !m.disabled).map(([uid, m]) => ({ uid, ...m }));
export function clientDriveLine(brand) {
  const people = clientsOf(brand);
  if (!people.length) return { tone: "off", text: t("post.client.noClient") };
  const cf = clientFolderOf(brand);
  if (cf) return { tone: "on", text: t("post.client.folder", { name: escapeHtml(cf.name || "") }) };
  const cd = brand.clientDrive;
  const who = cd?.uid && people.find((x) => x.uid === cd.uid);
  if (!who) return { tone: "wait", text: t(linkAllowed(brand) && teamOn(brand) ? "post.client.noDriveLink" : "post.client.noDrive", { name: escapeHtml(people.map((x) => x.name || x.email).join(", ")) }) };
  return { tone: "on", text: t("post.client.drive", { name: escapeHtml(who.name || who.email || ""), email: escapeHtml(cd.email || "") }) };
}
// The client's way in: the brand's Antrean Video in Brandlab.
export const clientQueueURL = (brandId) => `${location.origin}/#/brand/${brandId}/content/creator`;

// An approved cut opens on Upload (js/stage-colors.js stageOf), and the box
// that sends it to the client was only on Edit: people who had always sent
// it from here found no button (2027-01-01). So Upload shows the same box,
// for the same people, until the client has approved that cut.
export function clientOnUpload(c, p, v) {
  const brand = getBrand(c.brandId);
  if (!v || !(clientsOf(brand).length || p.client)) return false;
  if (!teamOn(brand) && (isBrandEditor(brand) || !clientsOf(brand).length)) return false;
  return !(p.client?.status === "approved" && p.client.versionId === v.id);
}

function clientHTML(c, p, v, key) {
  if (["scheduled", "published", "failed"].includes(key) && !p.client) return "";
  const cl = p.client;
  const sent = cl ? p.versions.find((x) => x.id === cl.versionId) : null;
  const brand = getBrand(c.brandId);
  const people = clientsOf(brand);
  const drive = clientDriveLine(brand);
  const sending = SENDING.get(c.id);
  const local = !!(v.local && p.local?.key && OUT.connected && holdsHere(c, v));
  // Everyone else sends from their own Drive, and only a cut the team
  // approved (owner, 2026-11-24: "baru bisa masuk … kalau di setujui tim
  // dulu videonya"); Wepeka's desk keeps sending drafts from the Mac — and
  // a cut made on its editor's laptop from that copy.
  const fromDrive = (!isWepekaDesk() || !local) && !!(v.drive?.id || v.driveFiles?.length);
  // Wepeka's team and the brand's editor send drafts too, as Wepeka's
  // account does: nobody has to approve first (owner, 2026-12-07).
  const teamOk = teamOn(c) || deskOn(c) || v.status === "approved";
  // Into a folder by link only Wepeka's account and its team send (the key is
  // to Wepeka's own Drive, api/review upload).
  const cf = clientFolderOf(brand);
  const mayFolder = !cf || teamOn(c);
  const canSend = (local || fromDrive) && teamOk && mayFolder && drive.tone === "on" && !["scheduled", "published"].includes(key);
  let line;
  if (!cl || !sent) line = t("post.client.intro");
  else if (cl.status === "waiting") line = t("post.client.waiting", { label: escapeHtml(versionLabel(sent)), when: escapeHtml(timeLabel(cl.sentAt)) });
  else if (cl.status === "approved") line = t("post.client.approved", { label: escapeHtml(versionLabel(sent)), who: escapeHtml(cl.name || t("post.client.theClient")), when: escapeHtml(timeLabel(cl.decidedAt)) });
  else line = t("post.client.revise", { label: escapeHtml(versionLabel(sent)), who: escapeHtml(cl.name || t("post.client.theClient")) });
  const tone = !cl ? "" : cl.status === "approved" ? "is-ok" : cl.status === "revision" ? "is-rev" : "is-wait";
  const resend = canSend && (!sent || sent.id !== v.id || cl.status === "revision");
  return `
    <section class="pst-block pst-client ${tone}">
      <div class="pst-client-head"><span class="pst-client-ic">${icon("users", { size: 15 })}</span><b>${t("post.client.title")}</b>${cl ? `<span class="pst-badge" style="--pst:${cl.status === "approved" ? STATE_COLOR.ready : cl.status === "revision" ? STATE_COLOR.revision : STATE_COLOR.client}">${t(`post.client.st.${cl.status}`)}</span>` : ""}</div>
      <p class="pst-client-line">${line}</p>
      ${cf && teamOn(c) ? "" : `<p class="pst-client-drive is-${drive.tone}"><i></i>${drive.text}</p>`}
      ${teamOn(c) ? clientFolderHTML(brand) : ""}
      ${sending ? `<div class="pst-progress" role="status"><div class="pst-progress-row">${icon("upload", { size: 14 })}<span>${t("post.client.sending")}</span><b id="pst-client-pct">${Math.round(sending.pct * 100)}%</b></div><div class="pst-progress-bar"><i id="pst-client-fill" style="width:${Math.round(sending.pct * 100)}%"></i></div></div>` : `
      <div class="pst-decide">
        ${resend ? `<button type="button" class="cl-cta pst-cta" id="pst-client-send"><span>${t(sent ? "post.client.sendThis" : "post.client.send", { label: escapeHtml(versionLabel(v)) })}</span><span class="cl-cta-dot pst-dot-client">${icon("send", { size: 16 })}</span></button>` : ""}
        ${people.length ? `<button type="button" class="btn btn-secondary btn-sm" id="pst-client-copy">${icon("link", { size: 14 })}${t("post.client.copy")}</button>` : `<button type="button" class="btn btn-secondary btn-sm" id="pst-client-invite">${icon("users", { size: 14 })}${t("post.client.invite")}</button>`}
      </div>`}
      ${!local && !fromDrive && !cl && v.local ? `<p class="pst-hint">${icon("info", { size: 13 })}${t("post.client.needFolder")}</p>` : ""}
      ${!mayFolder ? `<p class="pst-hint">${icon("info", { size: 13 })}${t("post.client.folderTeam")}</p>` : ""}
      ${!teamOk ? `<p class="pst-hint">${icon("lock", { size: 13 })}${t("post.client.needApproval")}</p>` : ""}
      ${people.length ? `<p class="pst-hint">${icon("info", { size: 13 })}${t("post.client.rule")}</p>` : ""}
    </section>`;
}

// The gallery still for the client's Antrean: the chosen cover, or a frame.
async function posterBlob(c, v) {
  const p = postingOf(c);
  const chosen = await coverToSend(c).catch(() => null);
  if (chosen) return chosen;
  try {
    const src = await outboxThumb(p.local.key, v);
    return src ? await (await fetch(src)).blob() : null;
  } catch {
    return null;
  }
}

// How long "Kirim ke klien" waits for this browser's own saves to reach the
// server before it says so instead of sending.
const UNSAVED_WAIT = 15000;
// The server answered that it has no such cut (or piece), before anything
// went to the client's Drive: what a save that never left this browser looks like.
export const notOnServer = (e) => e?.action === "upload" && e.status === 404 && ["version", "content"].includes(e.code);
// What the person reads when a send fails.
export function sendFailureKey(e) {
  if (e?.code === "unsaved") return "post.client.unsaved";
  if (notOnServer(e)) return "post.client.missing";
  return { setup: "post.client.setup", "drive-off": "post.client.driveOff", "drive-full": "post.client.driveFull", "own-off": "cf.err.ownOff", "own-full": "cf.err.ownFull", "folder-off": "post.client.folderOff", "link-team": "post.client.folderTeam" }[e?.code] || (e?.status === 503 ? "post.client.setup" : "post.client.failed");
}

// ---- The same file twice (js/cut-check.js) -----------------------------------
// Bytes of a cut: written on it when it was added, or read off this laptop's
// folder (cuts from before 2026-12-30 don't carry it) and kept for this tab.
const SIZES = new Map(); // "contentId/versionId" → bytes
export const cutSize = (c, v) => Number(v?.size) || SIZES.get(`${c.id}/${v?.id}`) || 0;
const localNames = (v) => (v.kind === "set" ? (v.local.slides || []).map((f) => (v.local.file === "slides" ? f : `${v.local.file}/${f}`)) : [v.local.file]);
export async function readCutSizes() {
  if (!OUT.connected) return;
  const todo = listBrands().flatMap((b) => listContent(b.id)).flatMap((c) => postingOf(c).versions
    .filter((v) => v.local?.file && postingOf(c).local?.key && holdsHere(c, v) && !cutSize(c, v)).map((v) => [c, v]));
  for (let i = 0; i < todo.length; i += 16) {
    await Promise.all(todo.slice(i, i + 16).map(async ([c, v]) => {
      let n = 0;
      try { for (const f of localNames(v)) n += (await outboxFile(postingOf(c).local.key, f)).size; } catch { n = -1; /* gone from the folder: don't look again */ }
      SIZES.set(`${c.id}/${v.id}`, n);
    }));
  }
}
const allPieces = () => listBrands().flatMap((b) => listContent(b.id));
export const twinsAcross = () => twinMap(allPieces(), cutSize);
async function findTwins(c, v) {
  await readCutSizes().catch(() => {});
  const size = cutSize(c, v);
  if (!(size > 0)) return null; // can't tell from here
  return twinsOf({ contentId: c.id, versionId: v.id, size }, allPieces(), cutSize).map((x) => ({ ...x, label: versionLabel(x.v) }));
}
// The check itself: the cut that's about to go out, next to what it should be.
async function cutChecked(c, v, { title, note = "", confirmLabel }) {
  const p = postingOf(c);
  const image = !!v.kind && v.kind !== "video";
  const src = v.local && p.local?.key && OUT.connected && holdsHere(c, v) ? outboxFileURL(p.local.key, localNames(v)[0])
    : ownFiles(c, v)[0]?.id ? driveVideoURL(ownFiles(c, v)[0].id, { key: deskDriveKey(c, v) }) : "";
  return askCutCheck({
    c, src, image, title, note, confirmLabel, code: videoCode, twins: findTwins(c, v),
    facts: [versionLabel(v), [dayLabel(c.scheduleDate), p.time].filter(Boolean).join(" "), v.dur ? clock(v.dur) : "", v.name || ""],
  });
}
// Posted by hand (owner, 2026-12-29: "sebelum upload wajib dobel cek"): the
// final cut is looked at once, before its file is taken along or its day is
// marked, whichever comes first. Who ticked it is kept on the piece
// (posting.checked). Someone working alone is only asked when it's a double.
async function finalChecked(c, v, words) {
  const p = postingOf(c);
  if (!v || p.finalId !== v.id || p.checked?.[v.id] || isClientView(c) || !["ready", "client", "scheduled", "failed"].includes(postingState(c))) return true;
  if (!isWepekaDesk() && !teamOn(c) && !(await findTwins(c, v))?.length) return true;
  if (!(await cutChecked(c, v, words))) return false;
  const now = postingOf(getContent(c.id));
  updateContent(c.id, { posting: { ...now, checked: { ...(now.checked || {}), [v.id]: { uid: currentUid() || "", name: myName(getBrand(c.brandId)) || "", at: Date.now() } } } });
  return true;
}
// A video picked by hand that already sits in another piece.
async function freshFile(contentId, files) {
  await ensureOutbox().catch(() => {});
  await readCutSizes().catch(() => {});
  const size = files.reduce((n, f) => n + f.size, 0);
  const twins = twinsOf({ contentId, size }, allPieces(), cutSize).map((x) => ({ ...x, label: versionLabel(x.v) }));
  return !twins.length || askTwinUpload({ twins, code: videoCode });
}

// The cut as files for the client's Drive: { files, poster }. From the folder
// whenever this laptop holds it, whoever is signed in. Until 2027-01-01 only
// Wepeka's Mac did that: a teammate's laptop went for the copy in Drive as
// soon as there was one, asked Drive for a file without an id (ownFiles gave
// the folder's names) and every send ended in "Gagal mengirim ke klien". It
// reached laptops without a Drive of their own on 2026-12-30, when their cuts
// began to be copied into Wepeka's (copyTargets).
export async function cutFilesToSend(c, v) {
  const p = postingOf(c);
  const copied = !!(v.drive?.id || v.driveFiles?.length);
  if (v.local && p.local?.key && OUT.connected && holdsHere(c, v)) {
    try {
      const files = await Promise.all(localNames(v).map((n) => outboxFile(p.local.key, n)));
      return { files, poster: v.kind === "set" ? null : await posterBlob(c, v) };
    } catch (e) {
      // Moved or renamed in the folder: its copy in Drive is the same cut.
      if (!copied) throw e;
      console.warn("[posting] not in the folder any more, sending the Drive copy", e);
    }
  }
  // The same copy the player uses, in the owner's own Drive or a teammate's.
  const key = deskDriveKey(c, v);
  const files = [];
  for (const f of ownFiles(c, v, false)) {
    const blob = await (await fetch(await driveVideoURL(f.id, { key }))).blob();
    files.push(new File([blob], f.name, { type: blob.type || "video/mp4" }));
  }
  const poster = v.kind === "set" ? null : (await coverToSend(c).catch(() => null)) || (v.drive?.poster
    ? await driveImageURL(v.drive.poster, { key }).then((u) => fetch(u)).then((r) => r.blob()).catch(() => null) : null);
  return { files, poster };
}

async function sendCut(contentId, versionId, repaint) {
  const c = getContent(contentId);
  const p = postingOf(c);
  const v = p.versions.find((x) => x.id === versionId);
  const here = !!(v?.local && p.local?.key && OUT.connected && holdsHere(c, v));
  const fromDrive = !here && !!(v?.drive?.id || v?.driveFiles?.length);
  if (!fromDrive && !here) { toast(t("post.client.needFolder"), "error"); return; }
  if (!teamOn(c) && !deskOn(c) && v.status !== "approved") { toast(t("post.client.needApproval"), "error"); return; }
  if (clientDriveLine(getBrand(c.brandId)).tone !== "on") { toast(t("post.client.driveOff"), "error"); return; }
  if (!(await cutChecked(c, v, { title: t("dc.title.client"), confirmLabel: t("post.client.send") }))) return;
  // The brand keeps Wepeka's code letters, so its client reads the same codes.
  const brand = getBrand(c.brandId);
  if (brand && !brand.videoPrefix) updateBrand(brand.id, { videoPrefix: brandCodePrefix(brand.id) });
  SENDING.set(contentId, { pct: 0 });
  repaint();
  try {
    // The server sends only a cut it has. One just added on this laptop may
    // still be waiting in this browser's queue (2026-12-10, CS-DES26-09: the
    // editor's cut showed here, the server had no version, four "Gagal
    // mengirim" in a row): let it get there first.
    if (!(await flushPendingWrites(UNSAVED_WAIT))) throw Object.assign(new Error("unsaved"), { code: "unsaved" });
    const { files, poster } = await cutFilesToSend(c, v);
    const send = () => sendToClient({
      contentId, versionId, kind: v.kind || "video", code: videoCode(c), files, poster,
      onProgress: (f) => {
        const s = SENDING.get(contentId);
        if (s) s.pct = f;
        const fill = document.getElementById("pst-client-fill"), num = document.getElementById("pst-client-pct");
        if (fill) fill.style.width = `${Math.round(f * 100)}%`;
        if (num) num.textContent = `${Math.round(f * 100)}%`;
      },
    });
    try {
      await send();
    } catch (e) {
      // The server still doesn't know this cut: the save from here never got
      // there. Save the piece's cuts once more, let it arrive, try again.
      // Only on the first step, before anything went to the client's Drive.
      if (!notOnServer(e)) throw e;
      const fresh = getContent(contentId);
      if (!postingOf(fresh).versions.some((x) => x.id === versionId)) throw e;
      updateContent(contentId, { posting: postingOf(fresh) });
      if (!(await flushPendingWrites(UNSAVED_WAIT))) throw Object.assign(new Error("unsaved"), { code: "unsaved" });
      await send();
    }
    toast(t("post.client.sent", { label: versionLabel(v) }));
  } catch (e) {
    console.warn("[posting] send to client failed", e);
    // In a folder by link the files are on Wepeka's storage: that one is full.
    const msg = sendFailureKey(e?.code === "drive-full" && clientFolderOf(getBrand(c.brandId)) ? { code: "own-full" } : e);
    toast(t(msg), "error");
  } finally {
    SENDING.delete(contentId);
    repaint();
  }
}

// "instagram.com/reel/ABC/?igsh=…" → https://www.instagram.com/reel/ABC/
export function igPermalink(s) {
  const m = /instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(reels?|p|tv)\/([A-Za-z0-9_-]{5,})/.exec(String(s || ""));
  return m ? `https://www.instagram.com/${m[1] === "reels" ? "reel" : m[1]}/${m[2]}/` : "";
}
const igLinkFieldHTML = (value = "") => `<div class="field pst-ig-link"><label for="pst-ig-link">${t("post.ig.linkLabel")}</label><input class="input" id="pst-ig-link" inputmode="url" placeholder="https://www.instagram.com/reel/…" value="${escapeHtml(value)}"></div>`;

// Uploads to Instagram running in this tab, by piece: { pct }.
const POSTING = new Map();

// The Facebook side of a piece, under its Instagram status.
function fbHTML(c, p, key) {
  const page = fbPageOf(getBrand(c.brandId));
  const fb = p.fb || null;
  const name = escapeHtml(fb?.page || page?.name || "Facebook");
  const row = (cls, title, body = "", action = "") => `<div class="pst-fb ${cls}"><span class="pst-fb-ic">${icon("facebook", { size: 16 })}</span><div><b>${title}</b>${body ? `<small>${body}</small>` : ""}</div>${action}</div>`;
  const send = (label) => (autoPost(c) && page ? `<button type="button" class="btn btn-secondary btn-sm" id="pst-fb-send">${label}</button>` : "");
  if (key === "scheduled") return fb?.state === "scheduled" ? row("", t("post.fb.with", { page: name })) : "";
  if (key !== "published") return "";
  if (!fb) return page && autoPost(c) ? row("is-off", t("post.fb.notShared", { page: escapeHtml(page.name) }), "", send(t("post.fb.send"))) : "";
  if (fb.state === "waiting" || fb.state === "sent" || fb.state === "scheduled") return row("is-going", t("post.fb.going"), t("post.fb.goingBody", { page: name }));
  if (fb.state === "done") return row("is-pub", t("post.fb.done", { page: name }), fb.permalink ? `<a href="${escapeHtml(fb.permalink)}" target="_blank" rel="noopener">${escapeHtml(fb.permalink)}</a>` : fb.slow ? t("post.fb.slow") : "");
  if (fb.state === "skipped") return row("is-off", escapeHtml(fb.error || t("post.fb.skipped")));
  const perm = /pages_manage_posts|permission|\(#(10|200)\)|OAuth|token/i.test(fb.error || "");
  return row("is-fail", t("post.fb.failed"), `${escapeHtml(fb.error || "")}${perm ? `<br>${t("post.fb.permHint")}` : ""}`, send(t("post.fb.retry")));
}

function postHTML(c, p, key, handle, posting = null) {
  const AUTO_POST = autoPost(c);
  // Everyone but Wepeka's account posts by hand (Instagram from Brandlab is
  // its own for now): no "connected" pill, nothing locked behind it.
  const byHandOnly = !teamOn(c) && !metaPosts(getBrand(c.brandId));
  const acct = `<div class="pst-acct">${icon("instagram", { size: 18 })}<b>${handle ? `@${escapeHtml(handle)}` : escapeHtml(getBrand(c.brandId)?.name || "")}</b>${byHandOnly ? "" : `<span class="pst-pill ${handle ? "is-on" : ""}">${handle ? t("post.ig.connected") : t("post.ig.notConnected")}</span>`}</div>`;
  if (posting) {
    return `<section class="pst-block pst-post">${acct}
      <div class="pst-progress" role="status"><div class="pst-progress-row">${icon(posting.fb ? "facebook" : "instagram", { size: 14 })}<span>${t(posting.fb ? "post.fb.uploading" : "post.ig.uploading")}</span><b id="pst-ig-pct">${Math.round(posting.pct * 100)}%</b></div><div class="pst-progress-bar"><i id="pst-ig-fill" style="width:${Math.round(posting.pct * 100)}%"></i></div></div>
      <p class="pst-hint">${icon("info", { size: 13 })}${t("post.ig.keepOpen")}</p></section>`;
  }
  if (key === "scheduled" && p.ig?.auto) {
    const going = Date.parse(p.ig.at || "") <= Date.now() + 5 * 60 * 1000;
    return `<section class="pst-block pst-post">${acct}
      <div class="pst-live"><span class="pst-live-ic">${icon(going ? "instagram" : "clock", { size: 20 })}</span><div><b>${going ? t("post.ig.goingTitle") : t("post.ig.scheduledTitle", { when: `${escapeHtml(dayLabel(c.scheduleDate))}, ${escapeHtml(p.time || "")}` })}</b><small>${t(going ? "post.ig.goingBody" : "post.ig.scheduledBody")}</small></div></div>
      ${fbHTML(c, p, key)}
      ${going ? "" : `<div class="pst-decide"><button type="button" class="btn btn-ghost btn-sm" id="pst-unschedule">${t("post.ig.cancel")}</button></div>`}</section>`;
  }
  if (key === "scheduled") {
    return `<section class="pst-block pst-post">${acct}
      <div class="pst-live"><span class="pst-live-ic">${icon("clock", { size: 20 })}</span><div><b>${t("post.ig.markedTitle", { when: `${escapeHtml(dayLabel(c.scheduleDate))}, ${escapeHtml(p.time || "")}` })}</b><small>${t("post.ig.markedBody")}</small></div></div>
      ${uploadKitHTML(c, { captionCopy: true })}
      ${igLinkFieldHTML()}
      <div class="pst-decide">
        <button type="button" class="cl-cta pst-cta" id="pst-posted"><span>${t("post.ig.postedByHand")}</span><span class="cl-cta-dot pst-dot-ok">${icon("check", { size: 16 })}</span></button>
        <button type="button" class="btn btn-ghost btn-sm" id="pst-unschedule">${t("post.ig.cancel")}</button>
      </div></section>`;
  }
  if (key === "published") {
    return `<section class="pst-block pst-post">${acct}
      <div class="pst-live is-pub"><span class="pst-live-ic">${icon("check", { size: 20 })}</span><div><b>${t("post.ig.publishedTitle", { when: escapeHtml(dayLabel(c.publishedDate || c.scheduleDate)) })}</b>${p.ig?.permalink ? `<small><a href="${escapeHtml(p.ig.permalink)}" target="_blank" rel="noopener">${escapeHtml(p.ig.permalink)}</a></small>` : ""}</div></div>
      ${fbHTML(c, p, key)}
      ${p.ig?.permalink ? "" : `${igLinkFieldHTML()}<button type="button" class="btn btn-secondary btn-sm" id="pst-ig-save">${t("post.ig.linkSave")}</button>`}
      ${p.client && !p.ig?.permalink ? `<p class="pst-hint">${icon("info", { size: 13 })}${t("post.client.needLink")}</p>` : ""}</section>`;
  }
  if (key === "failed") {
    return `<section class="pst-block pst-post">${acct}
      <div class="pst-live is-fail"><span class="pst-live-ic">${icon("x", { size: 20 })}</span><div><b>${t("post.ig.failedTitle")}</b><small>${escapeHtml(p.ig?.error || "")}</small></div></div>
      ${uploadKitHTML(c, { captionCopy: true })}
      <div class="pst-decide"><button type="button" class="btn btn-secondary btn-sm" id="pst-retry">${icon("refresh", { size: 14 })}${t("post.ig.retry")}</button>${p.ig?.auto ? `<button type="button" class="btn btn-ghost btn-sm" id="pst-unschedule">${t("post.ig.cancel")}</button>` : ""}</div></section>`;
  }
  // Until a video is approved and the account is connected, this step is
  // one line saying what unlocks it — no greyed-out form to puzzle over.
  // One approval opens it (owner, 2027-01-02: "kalau udah di approve salah 1
  // baru bisa di upload"): the team's own is enough while the client still looks.
  const open = key === "ready" || (key === "client" && mayGoUp(c));
  // Ready: the copy buttons sit by the caption box (it copies what's in it).
  const capCopy = open ? `<span class="pst-cap-copy">${kitCopyHTML(c, "caption", t("pqu.copyCaption"), "is-main")}${kitCopyHTML(c, "tags", t("pqu.copyTagsShort"))}</span>` : "";
  const caption = `<div class="field"><label for="pst-caption">${t("post.ig.caption")} <span class="pst-count" id="pst-count">${(c.caption || "").length}/2200</span>${capCopy}</label><textarea class="textarea" id="pst-caption" rows="4" maxlength="2200" placeholder="${escapeHtml(t("post.ig.captionPh"))}">${escapeHtml(c.caption || "")}</textarea></div>`;
  // The day and hour it goes up, settable from the start (the slot on
  // Instagram is only booked once a cut is approved).
  const when = `<div class="pst-when">
      <div class="field"><label for="pst-date">${t("post.ig.date")}</label><input class="input" type="date" id="pst-date" value="${escapeHtml(c.scheduleDate || "")}"></div>
      <div class="field"><label for="pst-time-in">${t("post.ig.time")}</label><input class="input" type="time" id="pst-time-in" value="${escapeHtml(p.time || "")}"></div>
    </div>`;
  // Posted outside Brandlab (a brand with no Instagram here, or a cut put up
  // before it was approved): "Sudah tayang" is always one click away
  // (owner, 2026-11-13).
  const byHand = `<div class="pst-decide pst-byhand"><button type="button" class="btn btn-secondary" id="pst-posted">${icon("check", { size: 15 })}${t("post.ig.alreadyPosted")}</button><small>${t("post.ig.byHandHint")}</small></div>`;
  // Not approved: nothing here takes it up, "Sudah tayang" included.
  if (!open) return `<section class="pst-block pst-post is-locked">${acct}${when}${caption}<p class="pst-hint">${icon("lock", { size: 13 })}${escapeHtml(uploadHold(c) || t("post.ig.needApproval"))}</p></section>`;
  if (!handle && !byHandOnly) {
    return `<section class="pst-block pst-post is-locked">${acct}${when}${caption}<p class="pst-hint">${icon("lock", { size: 13 })}${t("post.ig.connectHint")}</p>${byHand}</section>`;
  }
  // Facebook too (owner, 2026-11-07): one switch, remembered for the brand.
  const brand = getBrand(c.brandId);
  const page = AUTO_POST ? fbPageOf(brand) : null;
  const fbSwitch = !AUTO_POST ? "" : page
    ? `<label class="pst-switch pst-fb-switch"><input type="checkbox" id="pst-fb" ${shareFb(brand) ? "checked" : ""}><span><b>${icon("facebook", { size: 14 })}${t("post.fb.share")}</b><small>${t("post.fb.shareHint", { page: escapeHtml(page.name) })}</small></span></label>`
    : `<p class="pst-hint">${icon("facebook", { size: 13 })}${t("post.fb.connectHint")}</p>`;
  return `
    <section class="pst-block pst-post">
      ${acct}
      ${key === "client" ? `<p class="pst-hint">${icon("info", { size: 13 })}${t("post.hold.clientOpen")}</p>` : ""}
      ${uploadKitHTML(c)}
      ${when}
      ${caption}
      ${fbSwitch}
      ${AUTO_POST ? "" : `<p class="pst-hint">${icon("info", { size: 13 })}${t("post.ig.manualNote")}</p>`}
      ${AUTO_POST ? `<p class="pst-hint">${icon("info", { size: 13 })}${t("post.ig.autoNote")}</p>` : ""}
      <div class="pst-decide">
        <button type="button" class="cl-cta pst-cta pst-go" id="pst-schedule"><span>${t(AUTO_POST ? "post.ig.cta" : "post.ig.ctaMark")}</span><span class="cl-cta-dot pst-dot-ig">${icon(AUTO_POST ? "instagram" : "calendar", { size: 16 })}</span></button>
        ${AUTO_POST ? `<button type="button" class="btn btn-secondary" id="pst-post-now">${icon("send", { size: 15 })}${t("post.ig.now")}</button>` : ""}
        <button type="button" class="btn btn-ghost" id="pst-posted">${icon("check", { size: 15 })}${t("post.ig.alreadyPosted")}</button>
      </div>
    </section>`;
}

// The files of a cut to post, from the Mac folder (Wepeka's desk) or from the
// owner's Google Drive, and the reel's cover: the piece's thumbnail.
// onProgress: how far the copy from Drive is (0–1). A 100 MB cut takes
// minutes on a home line, and the bar sat at 0% the whole time (owner,
// 2026-12-14: "ga jalan loading barnya"). Nothing is reported for the Mac
// folder or a cut this tab already holds: those are there at once.
async function cutFiles(c, v, onProgress) {
  const cp = postingOf(c);
  const isReel = (cp.type || "reels") === "reels" && (v.kind || "video") === "video";
  if (readsFromMac(v, OUT.connected, c)) {
    const names = v.kind === "set" ? (v.local.slides || []).map((f) => (v.local.file === "slides" ? f : `${v.local.file}/${f}`)) : [v.local.file];
    const files = await Promise.all(names.map((n) => outboxFile(cp.local.key, n)));
    return { files, cover: isReel ? await reelCover(c) : null };
  }
  const files = [];
  const own = ownFiles(c, v);
  for (let i = 0; i < own.length; i++) {
    const f = own[i];
    const url = await driveVideoURL(f.id, { key: deskDriveKey(c, v), onProgress: onProgress && ((x) => onProgress((i + x) / own.length)) });
    const blob = await (await fetch(url)).blob();
    files.push(new File([blob], f.name, { type: blob.type || "" }));
  }
  return { files, cover: isReel ? await reelCover(c) : null };
}
// The piece's thumbnail as Instagram takes it, a JPEG (a PNG from Canva used
// to be left out without a word). None, or it can't be read: no cover, and
// Instagram picks a frame.
async function reelCover(c) {
  const blob = await coverToSend(c).catch(() => null);
  return blob ? new File([blob], "cover.jpg", { type: "image/jpeg" }) : null;
}

function wire(root, contentId, ui, repaint) {
  const c = getContent(contentId);
  // The bar while a cut goes to Instagram/Facebook (0–1).
  const showPct = (f) => {
    const s = POSTING.get(contentId);
    if (s) s.pct = f;
    const fill = document.getElementById("pst-ig-fill");
    const num = document.getElementById("pst-ig-pct");
    if (fill) fill.style.width = `${Math.round(f * 100)}%`;
    if (num) num.textContent = `${Math.round(f * 100)}%`;
  };
  const p = postingOf(c);
  const save = (patch) => updateContent(contentId, { posting: { ...postingOf(getContent(contentId)), ...patch } });
  const setV = (fn) => save({ versions: postingOf(getContent(contentId)).versions.map((x) => (x.id === ui.vid ? fn(x) : x)) });

  // Players: the newest drives, the older one follows (compare view). A
  // player kept from the last paint (keepPlayers) may already be loaded and
  // even playing; its listeners from that paint are gone (ui.ac).
  const { signal } = ui.ac;
  const vids = qsa("video", root);
  const main = vids[vids.length - 1];
  const play = qs("#pst-play", root), seek = qs("#pst-seek", root), time = qs("#pst-time", root);
  if (main) {
    const marks = qsa(".pst-mark", root);
    const here = qsa("[data-note-at]", root);
    const showPlaying = () => {
      const on = !main.paused;
      play.innerHTML = icon(on ? "pause" : "play", { size: 16 });
      play.setAttribute("aria-label", on ? t("post.pause") : t("post.play"));
    };
    const sync = () => {
      ui.t = main.currentTime;
      seek.value = main.currentTime;
      time.textContent = `${clock(main.currentTime)} / ${clock(main.duration || 0)}`;
      vids.forEach((x) => { if (x !== main && Math.abs(x.currentTime - main.currentTime) > 0.25) x.currentTime = Math.min(main.currentTime, x.duration || 0); });
      const at = clock(main.currentTime);
      const stamp = qs("#pst-compose-t", root);
      if (stamp) {
        stamp.textContent = at;
        const send = qs("#pst-note-send", root);
        if (send) send.textContent = t(send.dataset.key || "post.note.send", { time: at });
      }
      const frame = qs("#pst-th-time", root);
      if (frame) frame.textContent = at;
      // The note being looked at lights up while the video passes it.
      here.forEach((n) => n.classList.toggle("is-now", Math.abs(+n.dataset.noteAt - main.currentTime) < 1.5));
    };
    const meta = () => {
      seek.max = main.duration || 1;
      marks.forEach((m) => m.style.setProperty("--at", Math.min(1, +m.dataset.markT / (main.duration || 1))));
      sync();
      // A cut from the folder carries no size yet: check it once it's read.
      const cur = p.versions.find((x) => x.id === ui.vid);
      const line = qs("#pst-format", root);
      if (cur && line) line.innerHTML = formatLineHTML({ ...cur, w: main.videoWidth, h: main.videoHeight, dur: main.duration });
    };
    wireVolume(root, () => main, { signal });
    if (main.readyState >= 1) meta();
    main.addEventListener("loadedmetadata", meta, { signal });
    main.addEventListener("timeupdate", sync, { signal });
    main.addEventListener("play", showPlaying, { signal });
    main.addEventListener("pause", showPlaying, { signal });
    main.addEventListener("ended", () => vids.forEach((x) => x.pause()), { signal });
    showPlaying();
    play.addEventListener("click", () => {
      const go = main.paused;
      vids.forEach((x) => (go ? x.play().catch(() => {}) : x.pause()));
    });
    seek.addEventListener("input", () => { vids.forEach((x) => { x.currentTime = Math.min(+seek.value, x.duration || +seek.value); }); });
    vids.forEach((x) => x.addEventListener("click", () => play.click(), { signal }));
  }
  // The client's cuts: through whoever's Drive holds them (clientDriveKey).
  const driveKey = ui.client ? clientDriveKey(getContent(contentId)) : deskDriveKey(getContent(contentId));
  // Each cut from whoever's Drive holds it (Wepeka's team: Wepeka's or an editor's).
  const keyOfBox = (box) => {
    if (ui.client) return driveKey;
    const cc = getContent(contentId);
    const at = box.closest("[data-pv], [data-cut]")?.dataset;
    const cv = postingOf(cc).versions.find((x) => x.id === (at?.pv || at?.cut));
    return cv ? deskDriveKey(cc, cv) : driveKey;
  };
  qsa(".pst-player[data-drive]:not([data-ready])", root).forEach((box) => {
    const video = qs("video", box), loading = qs(".pst-loading", box), pct = qs(".pst-loading b", box);
    driveVideoURL(box.dataset.drive, { key: keyOfBox(box), onProgress: (f) => { if (pct) pct.textContent = `${Math.round(f * 100)}%`; } })
      .then((url) => { video.src = url; box.dataset.ready = "1"; loading?.remove(); })
      .catch(() => { if (loading) loading.innerHTML = `${icon("info", { size: 16 })}<span>${t("post.loadFailed")}</span>`; });
  });
  // The client's own Drive: slides of a carousel, and the cuts' stills.
  qsa("img[data-drive-img]", root).forEach((img) => { driveVideoURL(img.dataset.driveImg, { key: keyOfBox(img) }).then((url) => { img.src = url; }).catch(() => {}); });
  qsa("[data-vposter]", root).forEach((el) => {
    driveVideoURL(el.dataset.vposter, { key: driveKey }).then((src) => { if (el.isConnected) { el.style.backgroundImage = `url("${src}")`; el.classList.add("has-img"); } }).catch(() => {});
  });
  wireSlides(root);
  qs("#pst-connect", root)?.addEventListener("click", () => goConnect(contentId));
  qs("#pst-local", root)?.addEventListener("click", async () => { await linkOutbox(); repaint(); });
  const key = p.local?.key;
  if (key && OUT.connected) {
    qsa(".pst-player[data-local]:not([data-ready])", root).forEach((box) => {
      outboxFileURL(key, box.dataset.local).then((url) => { qs("video", box).src = url; box.dataset.ready = "1"; }).catch(() => { box.insertAdjacentHTML("beforeend", `<span class="pst-loading">${icon("info", { size: 16 })}<span>${t("post.local.missing")}</span></span>`); });
    });
    qsa("img[data-local-img]", root).forEach((img) => { outboxFileURL(key, img.dataset.localImg).then((url) => { img.src = url; }).catch(() => {}); });
    qsa("[data-vthumb]", root).forEach((el) => {
      const x = p.versions.find((y) => y.id === el.dataset.vthumb);
      if (!x?.local) return;
      outboxThumb(key, x).then((src) => { if (src && el.isConnected) { el.style.backgroundImage = `url("${src}")`; el.classList.add("has-img"); } }).catch(() => {});
    });
  }
  qsa("[data-type]", root).forEach((b) => b.addEventListener("click", () => {
    updateContent(contentId, { format: FORMAT_OF[b.dataset.type], posting: { ...postingOf(getContent(contentId)), type: b.dataset.type } });
    repaint();
  }));
  qsa("[data-cover]", root).forEach((b) => b.addEventListener("click", () => pickCover(contentId, b.dataset.cover, repaint)));
  qsa("[data-tn-pick]", root).forEach((b) => b.addEventListener("click", () => pickThumb(contentId, repaint)));
  qs("#pst-tn-remove", root)?.addEventListener("click", () => removeThumbnail(contentId, repaint));
  qs("#pst-cover-frame", root)?.addEventListener("click", async () => {
    if (!main?.videoWidth) { toast(t("post.cover.notReady"), "error"); return; }
    const cv = document.createElement("canvas");
    cv.width = main.videoWidth;
    cv.height = main.videoHeight;
    cv.getContext("2d").drawImage(main, 0, 0);
    const blob = await new Promise((r) => cv.toBlob(r, "image/jpeg", 0.92));
    if (blob) setThumbnail(contentId, blob, repaint);
  });
  // An image dropped on the thumbnail (never a new cut: that's the video's box).
  const tn = qs("[data-tn-drop]", root);
  tn?.addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); tn.classList.add("is-over"); } });
  tn?.addEventListener("dragleave", (e) => { if (!tn.contains(e.relatedTarget)) tn.classList.remove("is-over"); });
  tn?.addEventListener("drop", (e) => {
    tn.classList.remove("is-over");
    const files = [...(e.dataTransfer?.files || [])];
    if (!files.length) return;
    e.preventDefault();
    setThumbnail(contentId, files.find(isThumbFile) || files[0], repaint);
  });
  qs("#pst-trialreel", root)?.addEventListener("change", (e) => { save({ trialReel: e.target.checked }); repaint(); });
  qsa("[data-copy-code]", root).forEach((b) => b.addEventListener("click", () => copyCode(b.dataset.copyCode)));
  qsa("[data-trial-open]", root).forEach((b) => b.addEventListener("click", () => {
    if (b.dataset.trialOpen === contentId) return;
    openPosting({ contentId: b.dataset.trialOpen });
  }));
  qs("#pst-trial-add", root)?.addEventListener("click", () => {
    const made = createTrial(contentId);
    if (!made) return;
    openPosting({ contentId: made.id });
  });
  qsa("[data-seek]", root).forEach((b) => b.addEventListener("click", () => { vids.forEach((x) => { x.currentTime = +b.dataset.seek; }); }));

  qsa("[data-vid]", root).forEach((b) => b.addEventListener("click", () => { ui.vid = b.dataset.vid; paint(root, contentId, ui, repaint); }));
  // Centre the chosen cut in its row, sideways only: the drawer itself
  // stays where it was scrolled (scrollIntoView jumped it to the cards).
  const onCard = qs(".pst-vcard.is-on", root);
  if (onCard) {
    const row = onCard.parentElement;
    row.scrollLeft += onCard.getBoundingClientRect().left - row.getBoundingClientRect().left - (row.clientWidth - onCard.offsetWidth) / 2;
  }
  qs("#pst-compare", root)?.addEventListener("click", () => { ui.compare = !ui.compare; paint(root, contentId, ui, repaint); });
  // The drawer follows the upload through its watcher (openPosting).
  qs("#pst-add", root)?.addEventListener("click", () => pickCut((files) => addVersion(contentId, files, ui.onChange)));

  // Drop a new version anywhere on the video block.
  const drop = qs("#pst-drop", root);
  drop?.addEventListener("dragover", (e) => { if ([...(e.dataTransfer?.types || [])].includes("Files")) { e.preventDefault(); drop.classList.add("is-over"); } });
  drop?.addEventListener("dragleave", (e) => { if (!drop.contains(e.relatedTarget)) drop.classList.remove("is-over"); });
  drop?.addEventListener("drop", (e) => {
    drop.classList.remove("is-over");
    const files = [...(e.dataTransfer?.files || [])];
    if (!files.length) return;
    e.preventDefault();
    addVersion(contentId, files, ui.onChange);
  });

  // Approving a version makes it the one that gets posted.
  qs("#pst-ok", root)?.addEventListener("click", async () => {
    const v = p.versions.find((x) => x.id === ui.vid);
    if (ui.client) {
      // The client: through the server, and the older cuts leave their Drive.
      const now = postingOf(getContent(contentId));
      const older = clientPosting(now).versions.length > 1;
      // Others still have to approve: nothing becomes final (or is deleted) yet.
      const wait = v.status === "approved" ? [] : approvalStand(getBrand(c.brandId), now, v).missing.filter((x) => x.uid !== currentUid()).map((x) => x.name);
      const names = wait.join(", ");
      const ok = await confirmDialog({ title: t("post.cl.confirmTitle", { label: versionLabel(v) }), message: wait.length ? t("post.appr.confirmWait", { names }) : t(older ? "post.cl.confirmOlder" : "post.cl.confirmOne"), confirmLabel: t("post.cl.confirmCta") });
      if (!ok) return;
      try {
        await clientDecide({ contentId, versionId: ui.vid, verdict: "approve" });
        toast(wait.length ? t("post.appr.waitToast", { label: versionLabel(v), names }) : t("post.cl.approvedToast"));
      } catch (e) {
        toast(e.code === "stale" ? tc("post.cl.stale") : t("post.cl.failed"), "error");
      }
      return;
    }
    toast(approvedToast(versionLabel(v), decide(contentId, ui.vid, "approve")));
    repaint();
  });
  // My approval taken back: the cut waits again.
  qs("#pst-unok", root)?.addEventListener("click", async () => {
    if (!ui.client) { decide(contentId, ui.vid, "unapprove"); toast(t("post.appr.undone")); repaint(); return; }
    try {
      await clientDecide({ contentId, versionId: ui.vid, verdict: "unapprove" });
      toast(t("post.appr.undone"));
    } catch (e) {
      toast(e.code === "stale" ? tc("post.cl.stale") : t("post.cl.failed"), "error");
    }
  });
  qs("#pst-approvers", root)?.addEventListener("click", () => openApprovers(c.brandId, { onSaved: repaint }));
  qs("#pst-use", root)?.addEventListener("click", () => { markFinalInDrive(p, p.finalId, ui.vid); save({ finalId: ui.vid }); keepClientFinal(contentId); repaint(); });
  qs("#pst-undo", root)?.addEventListener("click", () => { setV((x) => ({ ...x, status: "pending" })); repaint(); });
  // A note is pinned to the second on screen; the video stays there after
  // it's added (the player is kept), so pressing play carries on. A
  // whole-video note has no second (t: null).
  const timed = !!qs("#pst-compose-t", root);
  const whole = !!qs('[data-note-scope="whole"].is-on', root);
  const noteBox = qs("#pst-note-text", root);
  qsa("[data-note-scope]", root).forEach((b) => b.addEventListener("click", () => {
    ui.noteWhole = b.dataset.noteScope === "whole";
    repaint();
    qs("#pst-note-text", root)?.focus();
  }));
  // On an approved cut the note is a comment and the approval stands;
  // "Minta revisi" (reopen) sends the same note and opens the cut up again.
  const sendNote = (reopen = false) => {
    const text = noteBox?.value.trim();
    if (!text) { noteBox?.focus(); return; }
    // Read off the player itself: right after a seek, ui.t still waits for timeupdate.
    const at = whole ? null : timed ? Math.floor(main ? main.currentTime : ui.t || 0) : ui.client ? null : 0;
    const shown = ui.client ? clientPosting(postingOf(getContent(contentId))) : postingOf(getContent(contentId));
    const cut = shown.versions.find((x) => x.id === ui.vid);
    const comment = cut?.status === "approved" && !reopen;
    if (ui.client) {
      // The client's note goes through the server (they can't write the piece).
      const btns = qsa("#pst-note-send, #pst-note-revise", root);
      btns.forEach((x) => { x.disabled = true; });
      clientDecide({ contentId, versionId: ui.vid, verdict: comment ? "comment" : "revise", note: { t: at, text } }).then(() => {
        ui.noteDraft = "";
        ui.noteWhole = false;
        toast(whole || at === null ? t("post.note.addedWhole") : t("post.note.added", { time: clock(at) }));
        repaint();
      }).catch((e) => {
        btns.forEach((x) => { x.disabled = false; });
        toast(e.code === "stale" ? tc("post.cl.stale") : t("post.cl.failed"), "error");
      });
      return;
    }
    // A note on an unchecked cut is asking for changes.
    decide(contentId, ui.vid, comment ? "comment" : "revise", { t: at, text });
    ui.noteDraft = "";
    // Back to "at this second", so the next note isn't filed for the whole video by mistake.
    ui.noteWhole = false;
    toast(whole ? t("post.note.addedWhole") : timed ? t("post.note.added", { time: clock(at) }) : t("post.note.addedPlain"));
    repaint();
  };
  qs("#pst-note-send", root)?.addEventListener("click", () => sendNote());
  qs("#pst-note-revise", root)?.addEventListener("click", () => sendNote(true));
  // Typing stops the video, so the second doesn't run on while writing (a
  // whole-video note can be written while it plays).
  const hold = () => { if (!whole && main && !main.paused) vids.forEach((x) => x.pause()); };
  ["focus", "pointerdown"].forEach((ev) => noteBox?.addEventListener(ev, hold));
  noteBox?.addEventListener("input", () => { hold(); ui.noteDraft = noteBox.value; });
  noteBox?.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendNote(); } });
  qsa("[data-note]", root).forEach((box) => box.addEventListener("change", () => {
    const on = box.checked;
    changePosting(contentId, (q) => ({ ...q, notes: q.notes.map((n) => (n.id === box.dataset.note ? { ...n, done: on } : n)) }));
    repaint();
  }));

  // Send to editor: the form keeps what's typed and unticked across repaints.
  qs("#pst-ed-open", root)?.addEventListener("click", () => {
    ui.editorOpen = true;
    ui.edDraft = { msg: "", off: [] };
    paint(root, contentId, ui, repaint);
    setTimeout(() => qs("#pst-ed-msg", root)?.focus(), 30);
  });
  qs("#pst-ed-close", root)?.addEventListener("click", () => { ui.editorOpen = false; paint(root, contentId, ui, repaint); });
  qs("#pst-ed-msg", root)?.addEventListener("input", (e) => { ui.edDraft.msg = e.target.value; });
  qsa("[data-ed-note]", root).forEach((box) => box.addEventListener("change", () => {
    const off = new Set(ui.edDraft.off);
    if (box.checked) off.delete(box.dataset.edNote);
    else off.add(box.dataset.edNote);
    ui.edDraft.off = [...off];
  }));
  qs("#pst-ed-send", root)?.addEventListener("click", () => {
    const message = qs("#pst-ed-msg", root)?.value.trim() || "";
    const noteIds = qsa("[data-ed-note]", root).filter((b) => b.checked).map((b) => b.dataset.edNote);
    if (!message && !noteIds.length) { toast(t("post.editor.empty"), "error"); qs("#pst-ed-msg", root)?.focus(); return; }
    if (!sendToEditor(contentId, { message, noteIds })) return;
    ui.editorOpen = false;
    ui.edDraft = null;
    repaint();
  });
  qs("#pst-ed-undo", root)?.addEventListener("click", () => { cancelEditor(contentId); repaint(); });

  // Ask editor to make thumbnail: same pattern, a message and the frame on screen.
  qs("#pst-th-open", root)?.addEventListener("click", () => {
    ui.thumbOpen = true;
    ui.thDraft = { msg: "", frame: true };
    paint(root, contentId, ui, repaint);
    setTimeout(() => qs("#pst-th-msg", root)?.focus(), 30);
  });
  qs("#pst-th-close", root)?.addEventListener("click", () => { ui.thumbOpen = false; paint(root, contentId, ui, repaint); });
  qs("#pst-th-msg", root)?.addEventListener("input", (e) => { ui.thDraft.msg = e.target.value; });
  qs("#pst-th-frame", root)?.addEventListener("change", (e) => { ui.thDraft.frame = e.target.checked; });
  qs("#pst-th-send", root)?.addEventListener("click", () => {
    const message = qs("#pst-th-msg", root)?.value.trim() || "";
    const frame = !!qs("#pst-th-frame", root)?.checked && !!main;
    if (!askThumbnail(contentId, { message, at: frame ? Math.floor(main.currentTime) : null, vid: ui.vid })) return;
    ui.thumbOpen = false;
    ui.thDraft = null;
    repaint();
  });
  qs("#pst-th-undo", root)?.addEventListener("click", () => { cancelThumbnail(contentId); repaint(); });

  const cap = qs("#pst-caption", root);
  cap?.addEventListener("input", () => { qs("#pst-count", root).textContent = `${cap.value.length}/2200`; });
  cap?.addEventListener("change", () => { updateContent(contentId, { caption: cap.value }); writeBack(contentId); });
  // Locked or not, the day and hour save as soon as they're picked.
  qs("#pst-date", root)?.addEventListener("change", (e) => { updateContent(contentId, { scheduleDate: e.target.value }); repaint(); });
  qs("#pst-time-in", root)?.addEventListener("change", (e) => { save({ time: e.target.value }); repaint(); });

  // From the Mac folder (Wepeka's desk) or the owner's Drive (a brand
  // connected through "Hubungkan akun Meta"): the server posts it (at the
  // hour, or now).
  const goInstagram = async (now) => {
    if (POSTING.has(contentId)) return;
    const cur = getContent(contentId);
    const cp = postingOf(cur);
    const v = teamOn(cur) ? cp.versions.find((x) => x.id === cp.finalId) : postCutOf(cur);
    if (isWepekaDesk() && v && !canDownloadCut(cur, v)) { toast(t("post.client.needFolder"), "error"); return; }
    // Wepeka's team: the cut from this laptop's folder, else its Drive copy.
    if (!isWepekaDesk() && teamOn(cur) && v && !canDownloadCut(cur, v)) { toast(t("post.ig.needCopy"), "error"); return; }
    if (!v) { toast(t("post.ig.needApproval"), "error"); return; }
    const date = now ? localISODate() : qs("#pst-date", root).value;
    const hhmm = now ? new Date().toTimeString().slice(0, 5) : qs("#pst-time-in", root).value || "19:00";
    const at = now ? Date.now() : Date.parse(`${date}T${hhmm}:00+07:00`);
    if (!now && (!date || !(at > Date.now()))) { toast(t("post.ig.past"), "error"); return; }
    const brand = getBrand(cur.brandId);
    const facebook = shareFb(brand);
    const handle = escapeHtml(igHandleOf(brand) || "Instagram");
    if (!(await cutChecked(cur, v, now
      ? { title: t("post.ig.nowTitle"), note: facebook ? t("post.ig.nowBodyFb", { handle, page: escapeHtml(fbPageOf(brand).name) }) : t("post.ig.nowBody", { handle }), confirmLabel: t("post.ig.now") }
      : { title: t("dc.title.schedule"), note: t("dc.when", { when: `${dayLabel(date)}, ${hhmm}` }), confirmLabel: t("dc.go.schedule") }))) return;
    updateContent(contentId, { scheduleDate: date, caption: cap?.value ?? cur.caption, posting: { ...cp, time: hhmm } });
    POSTING.set(contentId, { pct: 0 });
    repaint();
    try {
      // The copy from Drive fills the first half of the bar, sending it the rest.
      let got = 0;
      const { files, cover } = await cutFiles(cur, v, (f) => { got = 0.5; showPct(f / 2); });
      const r = await postToInstagram({
        contentId, kind: v.kind || "video", files, cover, at, facebook,
        onProgress: (f) => showPct(got + f * (1 - got)),
      });
      if (r.state === "done") toast(t("post.toast.igPosted"));
      else if (r.state === "failed") toast(r.error || t("post.ig.err.server"), "error");
      else toast(now ? t("post.toast.igProcessing") : t("post.toast.scheduled", { when: `${dayLabel(date)}, ${hhmm}` }));
    } catch (e) {
      console.warn("[posting] instagram", e);
      toast(t(`post.ig.err.${["account", "type", "size", "busy", "slides"].includes(e.code) ? e.code : "server"}`), "error");
    } finally {
      POSTING.delete(contentId);
      repaint();
    }
  };
  qs("#pst-post-now", root)?.addEventListener("click", () => goInstagram(true));
  qs("#pst-fb", root)?.addEventListener("change", (e) => { updateBrand(getContent(contentId).brandId, { shareFacebook: e.target.checked }); });

  // Facebook only, for a piece already on Instagram: the approved cut again
  // from the Mac folder, straight to the Page.
  qs("#pst-fb-send", root)?.addEventListener("click", async () => {
    if (POSTING.has(contentId)) return;
    const cur = getContent(contentId);
    const cp = postingOf(cur);
    const v = teamOn(cur) ? cp.versions.find((x) => x.id === cp.finalId) || latestOf(cp) : postCutOf(cur);
    if (isWepekaDesk() && v && !canDownloadCut(cur, v)) { toast(t("post.client.needFolder"), "error"); return; }
    if (!isWepekaDesk() && teamOn(cur) && v && !canDownloadCut(cur, v)) { toast(t("post.ig.needCopy"), "error"); return; }
    if (!v) { toast(t("post.ig.needApproval"), "error"); return; }
    const page = fbPageOf(getBrand(cur.brandId));
    if (!page) { toast(t("post.ig.err.page"), "error"); return; }
    if (!(await cutChecked(cur, v, { title: t("post.fb.sendTitle"), note: t("post.fb.sendBody", { page: escapeHtml(page.name) }), confirmLabel: t("post.fb.send") }))) return;
    POSTING.set(contentId, { pct: 0, fb: true });
    repaint();
    try {
      // The copy from Drive fills the first half of the bar, sending it the rest.
      let got = 0;
      const { files, cover } = await cutFiles(cur, v, (f) => { got = 0.5; showPct(f / 2); });
      const r = await shareToFacebook({
        contentId, kind: v.kind || "video", files, cover,
        onProgress: (f) => showPct(got + f * (1 - got)),
      });
      if (r.fb?.state === "failed") toast(r.fb.error || t("post.ig.err.server"), "error");
      else toast(t("post.toast.fbSent"));
    } catch (e) {
      console.warn("[posting] facebook", e);
      toast(t(`post.ig.err.${["page", "type", "size", "busy"].includes(e.code) ? e.code : "server"}`), "error");
    } finally {
      POSTING.delete(contentId);
      repaint();
    }
  });
  qs("#pst-schedule", root)?.addEventListener("click", async () => {
    if (autoPost(getContent(contentId))) { goInstagram(false); return; }
    const date = qs("#pst-date", root).value;
    const hhmm = qs("#pst-time-in", root).value || "19:00";
    if (!date || new Date(`${date}T${hhmm}:00`) <= new Date()) { toast(t("post.ig.past"), "error"); return; }
    const cur = getContent(contentId), cp = postingOf(cur);
    if (!(await finalChecked(cur, cp.versions.find((x) => x.id === cp.finalId), { title: t("dc.title.schedule"), note: t("dc.when", { when: `${dayLabel(date)}, ${hhmm}` }), confirmLabel: t("dc.go.schedule") }))) return;
    updateContent(contentId, {
      scheduleDate: date, caption: cap?.value ?? c.caption, status: "scheduled",
      posting: { ...postingOf(getContent(contentId)), time: hhmm, ig: { state: "scheduled", at: `${date}T${hhmm}:00+07:00` } },
    });
    toast(t("post.toast.marked", { when: `${dayLabel(date)}, ${hhmm}` }));
    repaint();
  });
  // Posted: with the Reels link, the client's copies go and the link shows instead.
  const readLink = () => {
    const raw = qs("#pst-ig-link", root)?.value.trim() || "";
    const link = igPermalink(raw);
    if (raw && !link) { toast(t("post.ig.linkBad"), "error"); return null; }
    return link;
  };
  const afterLink = (link) => {
    if (link && Object.keys(postingOf(getContent(contentId)).previews || {}).length) cleanPreviews(contentId).catch((e) => console.warn("[posting] previews not cleaned", e));
  };
  wireUploadKit(root, { repaint });
  qs("#pst-posted", root)?.addEventListener("click", () => {
    const link = readLink();
    if (link === null) return;
    const undo = stageUndo(contentId);
    markPostedByHand(contentId, link);
    toast(t("post.toast.posted"), "success", { action: link ? null : undo });
    repaint();
  });
  qs("#pst-ig-save", root)?.addEventListener("click", () => {
    const link = readLink();
    if (!link) { if (link === "") toast(t("post.ig.linkBad"), "error"); return; }
    const cur = postingOf(getContent(contentId));
    updateContent(contentId, { publishedUrl: link, posting: { ...cur, ig: { ...(cur.ig || {}), state: "published", permalink: link } } });
    afterLink(link);
    toast(t("post.ig.linkSaved"));
    repaint();
  });
  wireClientFolder(root, repaint);
  qs("#pst-client-send", root)?.addEventListener("click", () => sendCut(contentId, ui.vid, repaint));
  qs("#pst-client-copy", root)?.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(clientQueueURL(c.brandId)); } catch { /* shown below */ }
    toast(t("post.client.copied"));
  });
  qs("#pst-client-invite", root)?.addEventListener("click", async () => {
    const { openShareDialog } = await import("./views/team-panel.js");
    openShareDialog({ brandId: c.brandId, role: "klien" });
  });
  qs("#pst-unschedule", root)?.addEventListener("click", async () => {
    if (postingOf(getContent(contentId)).ig?.auto) {
      try { await cancelInstagramPost(contentId); } catch (e) { toast(t(e.code === "busy" ? "post.ig.err.busy" : "post.ig.err.server"), "error"); return; }
    }
    updateContent(contentId, { status: "editing", stageHand: "", posting: { ...postingOf(getContent(contentId)), ig: null, fb: null } });
    toast(t("post.toast.unscheduled"));
    repaint();
  });
  qs("#pst-retry", root)?.addEventListener("click", () => {
    if (p.ig?.auto) { goInstagram(true); return; }
    updateContent(contentId, { status: "scheduled", posting: { ...postingOf(getContent(contentId)), ig: { ...p.ig, state: "scheduled", error: "" } } });
    repaint();
  });
}
