// Folder di Mac → Brandlab: every post folder in the Outbox (js/outbox.js)
// becomes, or updates, one piece of its brand — on the calendar, with its
// versions waiting in "Perlu dicek". The folder adds; Brandlab decides. A new
// cut Claude drops in shows up as the next revision; nothing in Brandlab is
// ever removed because a file went away. A folder named with a piece's code
// ("KP-12 …", js/video-codes.js) joins that piece from Creator instead of
// making a new one; "KP-12C …" with no such trial yet makes trial C of KP-12.
// "Send to editor" (posting.editor) rides along: every sync rewrites the
// queue for Claude (permintaan-editor.json) and closes a request once a
// newer cut is in the folder.
import { listBrands, listContent, createContent, updateContent } from "./store.js";
import { scanOutbox, outboxState, writeRootFile, outboxFile } from "./outbox.js";
import { ensureCodes, videoCode, parseCode, trialFields } from "./video-codes.js";

export const FORMAT_OF = { reels: "Reels", carousel: "Carousel", foto: "Static Post", story: "Story" };
// Which pieces this laptop works on (js/posting.js, 2026-12-06): Wepeka's
// Mac, or the editor named on a brand. here(c) = its folder and its Claude
// are on this laptop; brands() = the brands whose new folders it may take;
// by = who links a folder from here (posting.local.by).
const DESK = { here: () => true, brands: null, by: () => "" };
export function setDesk({ here, brands, by } = {}) {
  if (here) DESK.here = here;
  if (brands) DESK.brands = brands;
  if (by) DESK.by = by;
}
const norm = (s) => String(s || "").toLowerCase().replace(/^@/, "").replace(/[^a-z0-9]/g, "");
const MAP_KEY = "posting:brandMap";

// Which brand a folder belongs to: its name (or post.json "brand") against
// brand names and Instagram handles, or a pick the person made once.
export function matchBrand(name, brands, picks = {}) {
  const n = norm(name);
  if (!n) return null;
  if (picks[n]) return brands.find((b) => b.id === picks[n]) || null;
  return brands.find((b) => norm(b.name) === n || norm(b.instagram?.username) === n)
    || brands.find((b) => norm(b.name).startsWith(n) || n.startsWith(norm(b.name)))
    || null;
}

function readPicks() {
  try { return JSON.parse(localStorage.getItem(MAP_KEY) || "{}"); } catch { return {}; }
}
export function pickBrand(folderName, brandId) {
  const picks = readPicks();
  picks[norm(folderName)] = brandId;
  try { localStorage.setItem(MAP_KEY, JSON.stringify(picks)); } catch { /* asked again next time */ }
}

// Same file name → same id, so a re-scan never doubles a version.
export const versionIdOf = (file) => `l-${Array.from(file).reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7).toString(36)}`;

// holder: the account whose laptop has the file (none = Wepeka's Mac).
const toVersion = (v, n, changes = {}, holder = "") => ({ id: versionIdOf(v.file), n, status: "pending", at: Date.now(), by: "editor", kind: v.kind, local: { file: v.file, ...(v.slides ? { slides: v.slides } : {}), ...(holder ? { by: holder } : {}) }, ...(changes[v.file] ? { changeNote: changes[v.file] } : {}) });

// ---- Send to editor ------------------------------------------------------------
// A version as the editor request names it: the file ("v2.mp4", "01.jpg"),
// or a carousel's folder with a slash ("v2/"); "slides" = the images loose
// in the post folder itself.
export const editorVersionOf = (v) => (!v?.local ? "" : v.kind === "set" && v.local.file !== "slides" ? `${v.local.file}/` : v.local.file);
// Where in the list of cuts the requested one sits (-1: not there anymore).
export const editorVersionIndex = (versions, version) => versions.findIndex((v) => v.local?.file === String(version || "").replace(/\/$/, ""));

// A note as Claude reads it (brandlab.json, permintaan-editor.json): the
// file and second it is about, who wrote it. id goes into post.json "done".
// A note for the whole video (t null) goes out as at: null, seconds: null.
const clock = (s) => `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, "0")}`;
export function noteForEditor(p, n) {
  const file = (p.versions || []).find((v) => v.id === n.versionId)?.local?.file || "";
  const whole = n.t == null;
  return { id: n.id, file, at: whole ? null : clock(n.t), seconds: whole ? null : n.t, text: n.text, done: !!n.done, from: n.by === "client" ? "klien" : "winson", ...(n.name ? { name: n.name } : {}) };
}

// "Ask editor to make thumbnail" (posting.thumb): Claude drops an image named
// thumbnail-N.jpg in the post folder. Only those count as the answer — a
// cover he takes from a frame himself ("cover-…") never closes the request.
export const THUMB_RE = /^thumb(nail)?[-_ .]/i;
// posting.thumbFrom of a thumbnail from before it said which cover it is.
const OLD_THUMB = "-";
export const nextThumbName = (covers = []) => `thumbnail-${covers.filter((f) => THUMB_RE.test(f)).length + 1}.jpg`;

// permintaan-editor.json: every piece, across brands, sent to the editor and
// not delivered yet. entries = [{ c, brand: "Kopi Pagi", code: "KP-12" }].
// kind "revisi" = the next cut; kind "thumbnail" = a cover image.
export function editorQueue(entries) {
  const base = ({ c, brand, code }) => ({ code: code || "", brand: brand || "", folder: c.posting?.local?.key || "", type: c.posting?.type || "reels" });
  const revisions = entries.filter(({ c }) => c.posting?.editor?.status === "requested").map((e) => {
    const p = { versions: [], notes: [], ...e.c.posting };
    const ed = p.editor;
    const ids = Array.isArray(ed.noteIds) ? ed.noteIds : [];
    return {
      kind: "revisi", ...base(e),
      version: ed.version || "", message: ed.message || "", noteIds: ids,
      notes: ids.map((id) => (p.notes || []).find((n) => n.id === id)).filter(Boolean).map((n) => noteForEditor(p, n)),
      requestedAt: ed.requestedAt || "",
    };
  });
  const thumbs = entries.filter(({ c }) => c.posting?.thumb?.status === "requested").map((e) => {
    const th = e.c.posting.thumb;
    const at = typeof th.at === "number" ? th.at : null;
    return {
      kind: "thumbnail", ...base(e),
      version: th.version || "", at: at === null ? "" : clock(at), seconds: at, message: th.message || "",
      file: nextThumbName(e.c.posting.covers), requestedAt: th.requestedAt || "",
    };
  });
  return { requests: [...revisions, ...thumbs].sort((a, b) => a.requestedAt.localeCompare(b.requestedAt)) };
}
const askedEditor = (c) => c.posting?.editor?.status === "requested" || c.posting?.thumb?.status === "requested";

// Written at the top of the folder whenever the list changes — after every
// sync, so a request sent from the phone reaches Claude the next time the
// Antrean (or the Kalender) is open in Chrome on the Mac.
let lastQueue = "";
export async function writeEditorQueue() {
  if (!outboxState().connected) return;
  const data = editorQueue(listBrands().flatMap((b) => listContent(b.id).filter((c) => askedEditor(c) && DESK.here(c)).map((c) => ({ c, brand: b.name, code: videoCode(c) }))));
  const sig = JSON.stringify(data);
  if (sig === lastQueue) return;
  lastQueue = sig;
  try {
    await writeRootFile("permintaan-editor.json", JSON.stringify({ updatedAt: new Date().toISOString(), ...data }, null, 2));
  } catch (e) {
    lastQueue = "";
    console.warn("[outbox] permintaan-editor.json not written", e);
  }
}

// The pure part: what to create and what to update for these posts.
// find = { byKey(folder key), byCode("KP-12") } — or one function for byKey.
export function planSync(posts, brands, find, picks = {}, by = "") {
  const local = (key) => (by ? { key, by } : { key });
  const { byKey, byCode = () => null } = typeof find === "function" ? { byKey: find } : find;
  const create = [], update = [], unmatched = [];
  for (const post of posts) {
    let c = byKey(post.key);
    const code = parseCode(post.code)?.code;
    if (!c && code) {
      const hit = byCode(code);
      if (hit?.posting?.local?.key) continue; // that piece already has its folder
      if (hit) c = hit;
      else {
        // A trial Claude started on its own: make it next to its piece.
        const want = parseCode(code);
        const parent = want?.letter ? byCode(want.base) : null;
        if (parent && !parent.trialOf) {
          create.push({ brandId: parent.brandId, data: {
            ...trialFields(parent, want.letter), status: "editing", caption: post.caption || parent.caption || "",
            posting: { local: local(post.key), type: post.type, covers: post.covers, cover: post.covers[0] || "", time: post.time || parent.posting?.time || "", trialReel: true, versions: post.versions.map((v, i) => toVersion(v, i, post.changes, by)), notes: [] },
          } });
          continue;
        }
      }
    }
    if (!c) {
      const brand = matchBrand(post.brand, brands, picks);
      if (!brand) { unmatched.push(post); continue; }
      create.push({ brandId: brand.id, data: {
        title: post.title, scheduleDate: post.date, status: "editing", platform: "Instagram", format: FORMAT_OF[post.type],
        caption: post.caption,
        posting: { local: local(post.key), type: post.type, covers: post.covers, cover: post.covers[0] || "", time: post.time || "19:00", versions: post.versions.map((v, i) => toVersion(v, i, post.changes, by)), notes: [] },
      } });
      continue;
    }
    const p = { versions: [], notes: [], ...(c.posting || {}) };
    const linking = p.local?.key !== post.key;
    const known = new Set(p.versions.map((v) => v.local?.file));
    const fresh = post.versions.filter((v) => !known.has(v.file));
    const coversChanged = JSON.stringify(post.covers) !== JSON.stringify(p.covers || []);
    // Claude wrote (or rewrote) what a cut changes, or ticked notes it fixed.
    const changes = post.changes || {};
    const noteChanged = p.versions.some((v) => changes[v.local?.file] && changes[v.local.file] !== v.changeNote);
    const fixed = new Set((post.done || []).filter((id) => (p.notes || []).some((n) => n.id === id && !n.done)));
    // Sent to the editor and a newer cut is in the folder: Claude delivered.
    const cuts = [...p.versions, ...fresh.map((v) => ({ local: { file: v.file } }))];
    const asked = p.editor?.status === "requested" ? editorVersionIndex(cuts, p.editor.version) : null;
    const delivered = asked !== null && (asked >= 0 ? asked < cuts.length - 1 : fresh.length > 0);
    // Asked for a thumbnail and a new thumbnail-N image is in the folder.
    const thumb = p.thumb?.status === "requested" ? post.covers.find((f) => THUMB_RE.test(f) && !(p.thumb.had || []).includes(f)) : null;
    if (!linking && !fresh.length && !coversChanged && !noteChanged && !fixed.size && !delivered && !thumb && (c.caption || !post.caption)) continue;
    const versions = p.versions.map((v) => (changes[v.local?.file] && changes[v.local.file] !== v.changeNote ? { ...v, changeNote: changes[v.local.file] } : v));
    const patch = { posting: { ...p, versions: [...versions, ...fresh.map((v, i) => toVersion(v, p.versions.length + i, changes, by))], covers: post.covers, cover: p.cover || (p.coverOff ? "" : post.covers[0]) || "" } };
    if (fixed.size) patch.posting.notes = p.notes.map((n) => (fixed.has(n.id) ? { ...n, done: true, doneBy: "editor" } : n));
    if (delivered) patch.posting.editor = { ...p.editor, status: "done", doneAt: new Date().toISOString() };
    // The editor's thumbnail becomes the chosen cover right away, and the
    // piece's thumbnail follows it (js/posting.js coversToThumbs), also where
    // an older one was put there by hand: this one was asked for after that.
    if (thumb) Object.assign(patch.posting, { thumb: { ...p.thumb, status: "done", doneAt: new Date().toISOString(), file: thumb }, cover: thumb, coverOff: false, coverFile: null, coverAt: Date.now(), ...(c.thumbnail && !p.thumbFrom ? { thumbFrom: OLD_THUMB } : {}) });
    // A piece from Creator meets its folder for the first time.
    // A folder of slides makes it a carousel, whatever it was planned as.
    if (linking) Object.assign(patch.posting, { local: local(post.key), type: post.type === "carousel" ? "carousel" : p.type || post.type, time: p.time || post.time || "" });
    if (linking && post.type && !c.format) patch.format = FORMAT_OF[post.type];
    // A new cut waits for a fresh look; a booked slot is let go until then.
    if (fresh.length) {
      if (p.ig?.state === "scheduled") patch.posting.ig = null;
      if (["idea", "draft", "production", "scheduled"].includes(c.status)) patch.status = "editing";
    }
    if (!c.caption && post.caption) patch.caption = post.caption;
    update.push({ id: c.id, patch, added: fresh.length });
  }
  return { create, update, unmatched };
}

export async function weigh(p) {
  const key = p?.local?.key;
  if (!key) return;
  await Promise.all((p.versions || []).map(async (v, i) => {
    if (v.size || v.by !== "editor" || !v.local?.file || Date.now() - (v.at || 0) > 60_000) return;
    const names = v.kind === "set" ? (v.local.slides || []).map((f) => (v.local.file === "slides" ? f : `${v.local.file}/${f}`)) : [v.local.file];
    try {
      let size = 0;
      for (const f of names) size += (await outboxFile(key, f)).size;
      p.versions[i] = { ...v, size };
    } catch { /* read again when it's checked */ }
  }));
}

let running = null;
export function syncOutbox() {
  if (running) return running;
  running = (async () => {
    const posts = await scanOutbox();
    const brands = DESK.brands ? DESK.brands() : listBrands();
    const mine = new Set(brands.map((b) => b.id));
    ensureCodes((b) => mine.has(b.id));
    const pieces = brands.flatMap((b) => listContent(b.id));
    const byKey = new Map(pieces.filter((c) => c.posting?.local?.key).map((c) => [c.posting.local.key, c]));
    const byCode = new Map(pieces.filter((c) => c.videoNo).map((c) => [videoCode(c), c]));
    const plan = planSync(posts, brands, { byKey: (key) => byKey.get(key), byCode: (code) => byCode.get(code) }, readPicks(), DESK.by());
    // How big each new cut is: the same file twice shows (js/cut-check.js).
    await Promise.all([...plan.create.map((x) => x.data), ...plan.update.map((x) => x.patch)].map((x) => weigh(x.posting)));
    plan.create.forEach(({ brandId, data }) => createContent(brandId, data));
    plan.update.forEach(({ id, patch }) => updateContent(id, patch));
    if (plan.create.length) ensureCodes((b) => mine.has(b.id));
    await writeEditorQueue();
    return { created: plan.create.length, added: plan.update.reduce((n, u) => n + u.added, 0), unmatched: plan.unmatched, posts: posts.length };
  })().finally(() => { running = null; });
  return running;
}
