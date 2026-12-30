// The client's folder by its link (owner, 2026-12-28, Pinter Mandarin's
// client: "aku lebih prefer lek isa aku cuma kasih 1 folder link aja daripada
// connect isi drive"). The client makes one folder in their own Google Drive,
// shares it as "Anyone with the link · Editor" and sends the link; Wepeka
// pastes it on the brand. From then on everything Wepeka sends that client —
// the cuts and the shoot's raw clips — lands in it, a folder per piece:
//   <their folder> / <code · title> / <code · Revisi 2>.mp4
//   <their folder> / <code · title> / Footage / IMG_0412.MOV
// The client never connects anything.
//
// Written with Wepeka's own Drive key (scope drive.file: it may add to a
// folder it can't read, tried on the real Drive 2026-12-28), so the files are
// Wepeka's, in the client's folder, on Wepeka's storage. That key reaches
// everything Brandlab made in Wepeka's Drive: only Wepeka's account and its
// marked team ever get it. The client watches through Brandlab's own
// read-only identity (api/_drive.js robotAccess), which opens what anyone
// with the link can.
//
//   brand.clientFolder { id, rk?, name, by, at }
//
// Never on Quatro's brands (linkAllowed): children are on camera.
import { fail } from "./_review.js";
import { linkAllowed, hasClient, ownFootageDrive } from "./_footage.js";
import { driveName, ensureFolder, FILE_ID_RE } from "./_clientDrive.js";

const API = "https://www.googleapis.com/drive/v3";
const FOLDER = "application/vnd.google-apps.folder";

export function clientFolderOf(brand, isAdminUid) {
  const cf = brand?.clientFolder;
  return cf && FILE_ID_RE.test(String(cf.id || "")) && isAdminUid(brand.ownerId) && linkAllowed(brand) && hasClient(brand) ? cf : null;
}

// Who may say which folder it is: Wepeka and its team, and since 2026-12-30
// that brand's own client. The link only: the key that writes in it never
// leaves the server for them.
export function folderSetter(brand, uid, isAdminUid) {
  const m = brand && isAdminUid(brand.ownerId) ? brand.members?.[uid] : null;
  if (!m?.klien || m.disabled) return ownFootageDrive(brand, uid, isAdminUid);
  if (!linkAllowed(brand)) throw fail(403, "link-off");
  return uid;
}

const keyHeader = ({ id, rk }) => (rk ? { "x-goog-drive-resource-keys": `${id}/${rk}` } : {});

// Can Wepeka put something in it? The only sure way to know is to: an empty
// folder, taken away again at once.
export async function tryFolder(token, folder, fetchImpl = fetch) {
  const headers = { ...keyHeader(folder), authorization: `Bearer ${token}`, "content-type": "application/json" };
  const res = await fetchImpl(`${API}/files?fields=id`, { method: "POST", headers, body: JSON.stringify({ name: "Brandlab", mimeType: FOLDER, parents: [folder.id] }) }).catch(() => null);
  if (!res) throw fail(502, "google");
  const out = await res.json().catch(() => ({}));
  if (res.ok && out.id) {
    await fetchImpl(`${API}/files/${encodeURIComponent(out.id)}`, { method: "DELETE", headers }).catch(() => {});
    return;
  }
  const reason = out?.error?.errors?.[0]?.reason || "";
  console.warn("[client folder] try", res.status, reason);
  if (/storageQuota/i.test(reason)) throw fail(409, "own-full");
  // Shared by link (it was just opened that way), but only to look at.
  if (res.status === 404 || (res.status === 403 && !/rateLimit|quota/i.test(reason))) throw fail(403, "link-view");
  throw fail(502, "google");
}

// The piece's folder in the client's folder. `known` is the one it has,
// wherever in their Drive the client moved it to since.
export async function linkedPieceFolder(token, folder, { code, title, known = "" }, fetchImpl = fetch) {
  try {
    return await ensureFolder(token, { name: driveName([code, title].filter(Boolean).join(" · ")), parent: folder.id, known, headers: keyHeader(folder) }, fetchImpl);
  } catch (e) {
    console.warn("[client folder]", e.status, e.code);
    // The folder is gone, or isn't shared for editing any more.
    throw fail(409, "folder-off");
  }
}
