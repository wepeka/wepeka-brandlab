// A Google Drive folder by its link (owner, 2026-12-28: "aku lebih prefer lek
// isa aku cuma kasih 1 folder link aja daripada connect isi drive"). The crew
// puts the clips in a folder of their own, shares it as "Anyone with the
// link" and pastes the link on the Syuting step: Brandlab reads what's in it.
// Nobody signs in to Google for this, and nothing is ever written there.
//
// Read as Brandlab's own Google identity (api/_drive.js robotAccess), which
// sees what anyone with the link sees — a folder that isn't shared by link
// simply isn't found.
//
// Plain functions with fetch passed in, so the preview harness runs these
// same ones.
const API = "https://www.googleapis.com/drive/v3";
const FOLDER = "application/vnd.google-apps.folder";
const ID_RE = /^[A-Za-z0-9_-]{10,200}$/;
const MAX_FOLDERS = 40; // the folder and those inside it (a camera card has a few)
const MAX_DEPTH = 4;
const MAX_FILES = 1000; // looked at, before anything that isn't a clip is left out

export class DriveLinkError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}
const fail = (status, code) => new DriveLinkError(status, code);

// The folder in a pasted link: .../drive/folders/ID, .../drive/u/1/folders/ID,
// .../drive/mobile/folders/ID, /folderview?id=ID, /open?id=ID. Old folders
// (before Sept 2021) carry a ?resourcekey= that Google asks for too.
export function folderFromLink(text) {
  const raw = String(text || "").trim();
  let u;
  try { u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { throw fail(400, "link-bad"); }
  if (u.hostname.toLowerCase() !== "drive.google.com") throw fail(400, /(^|\.)google\.com$/i.test(u.hostname) ? "link-file" : "link-bad");
  // A link to one video, not to the folder it's in.
  if (/\/file\/d\//.test(u.pathname)) throw fail(400, "link-file");
  const id = /\/folders\/([^/]+)/.exec(u.pathname)?.[1] || (/^\/(open|folderview)\/?$/.test(u.pathname) ? u.searchParams.get("id") : "") || "";
  if (!ID_RE.test(id)) throw fail(400, "link-bad");
  const rk = u.searchParams.get("resourcekey") || "";
  return { id, rk: /^[A-Za-z0-9_-]{1,100}$/.test(rk) ? rk : "" };
}

async function get(path, { token, rk, fetchImpl }) {
  const res = await fetchImpl(`${API}${path}`, { headers: { authorization: `Bearer ${token}`, ...(rk ? { "x-goog-drive-resource-keys": rk } : {}) } }).catch(() => null);
  if (!res) throw fail(502, "google");
  if (res.ok) return res.json();
  // Not shared by link, or gone: Google says "not found" for both.
  if (res.status === 404) throw fail(404, "link-private");
  const why = await res.json().catch(() => ({}));
  const reason = why?.error?.errors?.[0]?.reason || "";
  console.warn("[drive link]", res.status, reason, String(why?.error?.message || "").slice(0, 160));
  // Brandlab itself turned away: its key, or Drive switched off for it.
  if (res.status === 401 || (res.status === 403 && !/insufficientFilePermissions|rateLimit|quota/i.test(reason))) throw fail(503, "link-setup");
  if (res.status === 403 && /insufficientFilePermissions/.test(reason)) throw fail(404, "link-private");
  throw fail(502, "google");
}

const DRIVE_ALL = "supportsAllDrives=true";
const optsFor = ({ id, rk = "" }, { token, fetchImpl = fetch }) => ({ token, rk: rk ? `${id}/${rk}` : "", fetchImpl });
// The folder itself: that anyone with the link can open it, and its name.
// `shared`: it's in a company's shared drive, not in someone's own.
export async function openFolder(folder, via) {
  const top = await get(`/files/${encodeURIComponent(folder.id)}?fields=id,name,mimeType,trashed,driveId&${DRIVE_ALL}`, optsFor(folder, via));
  if (top.trashed) throw fail(404, "link-private");
  if (top.mimeType !== FOLDER) throw fail(400, "link-file");
  return { name: String(top.name || ""), shared: !!top.driveId };
}

// The folder's name and every file in it, folders inside included. All of it
// or an error: a half-read folder would look like clips taken out of it.
export async function readFolder(folder, via) {
  const { id } = folder;
  const opts = optsFor(folder, via);
  const { name } = await openFolder(folder, via);
  const files = [];
  let level = [id];
  let seen = 1;
  for (let depth = 0; level.length && depth < MAX_DEPTH; depth++) {
    const next = [];
    // The folders side by side, their files kept in the folders' own order.
    const lists = await Promise.all(level.map(async (parent) => {
      const out = [];
      let page = "";
      do {
        const q = encodeURIComponent(`'${parent}' in parents and trashed=false`);
        const fields = encodeURIComponent("nextPageToken,files(id,name,mimeType,size,capabilities(canDownload))");
        const r = await get(`/files?q=${q}&fields=${fields}&pageSize=1000&orderBy=name&${DRIVE_ALL}&includeItemsFromAllDrives=true${page ? `&pageToken=${encodeURIComponent(page)}` : ""}`, opts);
        out.push(...(r.files || []));
        if (out.length > MAX_FILES) throw fail(400, "link-many");
        page = r.nextPageToken || "";
      } while (page);
      return out;
    }));
    for (const f of lists.flat()) {
      if (f.mimeType === FOLDER) next.push(f.id);
      else files.push({ id: f.id, name: f.name || "", size: Number(f.size) || 0, type: String(f.mimeType || ""), locked: f.capabilities?.canDownload === false });
    }
    seen += next.length;
    if (files.length > MAX_FILES || seen > MAX_FOLDERS) throw fail(400, "link-many");
    level = next;
  }
  return { name, files };
}
