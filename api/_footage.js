// Raw footage from the shoot (owner, 2026-11-09: "clientku ini nanti di fase
// syuting ada suruh upload videonya nanti auto nyambung ke drive mereka …
// jadi otomatis ke grouping kan? nanti kamu tinggal buka drivenya di folder
// apa bisa langsung kamu edit").
//
// Wepeka writes the concept and edits; the client's crew shoots. On the
// Syuting step the crew (the brand's "Klien", or a Kerja Tim editor) picks
// the clips and they go straight from their browser into the CLIENT's own
// Google Drive (the one connected for the cuts, api/_clientDrive.js), one
// folder per piece:
//   Wepeka Brandlab / <brand> / <code · title> / Footage / IMG_0412.MOV
// The piece remembers what arrived:
//   footage { folderId, files: [{ id, name, size, type, at, by, who }] }
// (its own field, not inside `posting`, so the owner's browser writing
// `posting` can never drop a clip the server just recorded). Wepeka's Mac
// copies every clip into the piece's Outbox folder by itself
// (js/footage.js), where the edit starts.
//
// A brand of Wepeka's own, with no Klien on it (owner, 2026-12-26: "aku
// langsung syuting di brandlab, terus aku biar langsung upload di sana"):
// the clips go into Wepeka's own Drive instead, next to its cuts —
//   Brandlab / <brand> / <code · title> / Footage / IMG_0412.MOV
// — and each clip says so (`drive`: whose Drive holds it; none = the
// client's), so a Klien joining or leaving later never loses one.
//
// Or no Drive connected at all (owner, 2026-12-28), on any brand of Wepeka's
// but Quatro's (linkAllowed): a link to a folder anyone with it can open
// (api/_driveLink.js). The piece keeps
//   footage.link { id, name, at, by, who }
// and its clips in the same list, each with `link: true`. They follow that
// folder: what's added or taken out there changes here when it's read again,
// and Brandlab never deletes anything in it.
//
// A client who gave a folder link instead of connecting their Drive
// (api/_clientFolder.js): the clips Wepeka uploads go into that folder. The
// files are Wepeka's own (`drive`), and footage.folderIn says which folder.
//
// Plain functions, so the preview harness runs these same ones.
import { fail, timOn } from "./_review.js";
import { driveName } from "./_clientDrive.js";

export const FOOTAGE_FOLDER = "Footage";
export const MAX_CLIP = 20 * 1024 ** 3; // a long 4K take from a phone
export const MAX_BATCH = 50;
export const MAX_CLIPS = 300; // per piece
const MEDIA_RE = /\.(mov|mp4|m4v|mts|m2ts|avi|mkv|webm|3gp|hevc|heic|heif|jpe?g|png|webp|dng|wav|mp3|m4a|aac|aif|aiff|flac)$/i;
const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, n);

// Who may add clips to a piece: Wepeka itself, or someone on the brand as
// "Klien" or editor (a paused seat reads like a viewer, so not that), on a
// brand of Wepeka's. A plain viewer only reads.
export function footageMember(brand, uid, isAdminUid) {
  if (!brand || !isAdminUid(brand.ownerId)) throw fail(403, "not-team");
  if (uid === brand.ownerId) return { name: "Wepeka", owner: true };
  const m = brand.members?.[uid];
  if (!m || m.disabled || !(m.klien || (m.role === "editor" && !m.seatPaused))) throw fail(403, "not-team");
  return m;
}

// Whose Drive a brand's new clips go into: "" = the client's, else the uid
// whose own Drive it is (the brand's owner). That key reaches everything
// Brandlab made in Wepeka's Drive, so only Wepeka's account and its marked
// team get it — the same people as for its cuts (deskDriveOf).
export const hasClient = (brand) => Object.values(brand?.members || {}).some((m) => m?.klien && !m.disabled);
export function ownFootageDrive(brand, uid, isAdminUid) {
  if (!brand || !isAdminUid(brand.ownerId)) throw fail(403, "not-team");
  if (uid !== brand.ownerId && !timOn(brand, uid, isAdminUid)) throw fail(403, "not-team");
  return brand.ownerId;
}
export const footageDriveFor = (brand, uid, isAdminUid) => (hasClient(brand) ? "" : ownFootageDrive(brand, uid, isAdminUid));

// The clips as the browser describes them before sending: video, photo or
// sound (a lavalier's own recorder), not too many, not too big.
export function checkClips(files) {
  if (!Array.isArray(files) || !files.length || files.length > MAX_BATCH) throw fail(400, "files");
  for (const f of files) {
    const size = Number(f?.size);
    if (!(size > 0) || size > MAX_CLIP) throw fail(400, "size");
    const type = String(f.type || "");
    if (!(/^(video|image|audio)\//.test(type) || (!type && MEDIA_RE.test(String(f.name || ""))))) throw fail(400, "type");
  }
  return files;
}

// Names in the Drive folder: the camera's own (IMG_0412.MOV), so the crew
// recognises them; one already there gets " (2)", " (3)" …
export function clipNames(files, taken = []) {
  const used = new Set(taken.map((n) => String(n).toLowerCase()));
  return checkClips(files).map((f) => freeName(f.name, used));
}
function freeName(raw, used) {
  const name = driveName(raw || "Footage", 120);
  const m = /^(.*?)(\.[A-Za-z0-9]{2,5})?$/.exec(name);
  let out = name;
  for (let i = 2; used.has(out.toLowerCase()); i++) out = `${m[1]} (${i})${m[2] || ""}`;
  used.add(out.toLowerCase());
  return out;
}

// `drive` on the piece: whose Drive its folderId is in, as on each clip.
const footageOf = (c) => ({ folderId: c?.footage?.folderId || "", ...(c?.footage?.drive ? { drive: c.footage.drive } : {}), ...(c?.footage?.folderIn ? { folderIn: c.footage.folderIn } : {}), ...(c?.footage?.link ? { link: c.footage.link } : {}), files: Array.isArray(c?.footage?.files) ? c.footage.files : [] });

// Clips that are really in the piece's Footage folder (checkFiles) join
// the list; one already listed is left as it was.
export function applyFootageAdd(c, { files, folderId, drive = "", by, who, now = Date.now() }) {
  if (!c) throw fail(404, "content");
  const cur = footageOf(c);
  const have = new Set(cur.files.map((f) => f.id));
  const fresh = files.filter((f) => !have.has(f.id)).map((f) => ({ id: f.id, name: clean(f.name, 120), size: Number(f.size) || 0, type: clean(f.type, 60), at: now, by: clean(by, 128), who: clean(who, 60), ...(drive ? { drive } : {}) }));
  if (cur.files.length + fresh.length > MAX_CLIPS) throw fail(400, "full");
  return { patch: { footage: { ...cur, folderId: folderId || cur.folderId, files: [...cur.files, ...fresh] } }, added: fresh };
}

// One clip taken back (the wrong take): out of the list, and out of the
// Drive that holds it (`from`: "" = the client's). The copy on Wepeka's
// Mac, if it got there, stays.
export function applyFootageRemove(c, id) {
  if (!c) throw fail(404, "content");
  const cur = footageOf(c);
  const clip = cur.files.find((f) => f.id === id);
  if (!clip) throw fail(404, "clip");
  if (clip.link) throw fail(400, "linked"); // it's in someone's own folder: taken out there
  return { patch: { footage: { ...cur, files: cur.files.filter((f) => f.id !== id) } }, removeDrive: [id], from: clip.drive || "" };
}

// ---- a folder by its link ---------------------------------------------------
// Every brand but Quatro's (owner, 2026-12-28: "Semua selain Quatro"): its
// shoots are of children, and a folder anyone with the link can open isn't
// the place for them. By id, and by name for one of theirs added later.
// js/footage.js has the same two lines for the screen.
export const NO_LINK_BRANDS = ["20f14022-4a6b-41b3-8942-34fdd052af24", "831a9c89-6037-4837-8757-1afdc09a2a01"];
export const linkAllowed = (brand) => !!brand && !NO_LINK_BRANDS.includes(brand.id) && !/quatro/i.test(brand.name || "");
// Who may: Wepeka and its marked team. A client and their crew send clips
// into the client's own Drive, as before.
export function linkMember(brand, uid, isAdminUid) {
  if (!linkAllowed(brand)) throw fail(403, "link-off");
  ownFootageDrive(brand, uid, isAdminUid);
  return footageMember(brand, uid, isAdminUid);
}

const isClip = (f) => f.size > 0 && f.size <= MAX_CLIP && (/^(video|image|audio)\//.test(f.type) || MEDIA_RE.test(f.name));

// The folder as it is now (readFolder), on the piece: new clips join the
// list, ones no longer in it leave, uploaded clips stay as they are. A clip
// keeps the name it got the first time, so a copy on the laptop still
// matches; two folders inside with the same IMG_0001.MOV become (2).
export function applyFootageLink(c, { folder, files, by, who, now = Date.now() }) {
  if (!c) throw fail(404, "content");
  const cur = footageOf(c);
  const clips = files.filter(isClip);
  if (clips.some((f) => f.locked)) throw fail(400, "link-locked");
  const mine = cur.files.filter((f) => !f.link);
  const known = new Map(cur.files.filter((f) => f.link).map((f) => [f.id, f]));
  const uploaded = new Set(mine.map((f) => f.id));
  const inFolder = clips.filter((f) => !uploaded.has(f.id));
  if (mine.length + inFolder.length > MAX_CLIPS) throw fail(400, "link-many");
  const used = new Set([...mine, ...inFolder.map((f) => known.get(f.id)).filter(Boolean)].map((f) => f.name.toLowerCase()));
  const linked = inFolder.map((f) => {
    const had = known.get(f.id);
    if (had) return { ...had, size: f.size, type: clean(f.type, 60) };
    return { id: f.id, name: freeName(f.name, used), size: f.size, type: clean(f.type, 60), at: now, by: clean(by, 128), who: clean(who, 60), link: true };
  });
  const link = { id: folder.id, ...(folder.rk ? { rk: folder.rk } : {}), name: clean(folder.name, 120), at: now, by: clean(by, 128), who: clean(who, 60) };
  // Read again and nothing moved: the piece isn't written for it.
  const same = cur.link?.id === link.id && cur.link.name === link.name && JSON.stringify(cur.files.filter((f) => f.link)) === JSON.stringify(linked);
  return {
    patch: same ? null : { footage: { ...cur, link, files: [...mine, ...linked] } },
    count: linked.length,
    added: linked.filter((f) => !known.has(f.id)).length,
    skipped: files.length - clips.length,
  };
}

// The link let go: its clips leave the list, the folder itself is untouched.
export function applyFootageUnlink(c) {
  if (!c) throw fail(404, "content");
  const { link, ...cur } = footageOf(c);
  if (!link) throw fail(404, "link-none");
  return { patch: { footage: { ...cur, files: cur.files.filter((f) => !f.link) } } };
}
