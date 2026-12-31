// Clips filmed with Brandlab's own camera (js/views/teleprompter-record.js),
// kept on this phone or laptop until they are in Footage or saved (owner,
// 2026-12-30: "cut selesai bisa langsung masukin … jadi nggak perlu buka
// galeri, masukin satu-satu").
//
// A clip is written to the browser's own storage (IndexedDB) while it is
// being filmed, a second at a time. So a long clip never sits in the phone's
// memory, and one cut off by a closed tab, a phone call or an empty battery
// is still there next time, up to its last second.
//   clips { id, uid, piece, n, at, type, state: "rec"|"ok", dur, size, w, h,
//           from (where in the script it started, 0–1), thumb, savedAt,
//           pauses (ms filmed at each pause, for js/recording-sync.js) }
//   parts { clip, seq, ms (filmed so far), blob }
// `n` is the clip's place in the row; `piece` the content's id.
//
// Where that storage isn't there (some private windows) or is full, the
// clip stays in memory instead: isLoose(id) says so, and the screen asks to
// save it before the page is closed.
import { syncPausedTake } from "./recording-sync.js";

const DB = "brandlab-clips";
export const SAVED_DAYS = 7; // a clip already saved elsewhere is cleared after this
const LOST_DAYS = 30; // a clip whose content no longer exists
const STALE_MS = 15_000; // no new part for this long: nobody is filming it
// A phone's storage can also go silent: it neither works nor fails (2026-12-31:
// the record button stayed dead after Stop). So nothing waits for it forever:
// one more try on a fresh connection, then memory for the next while.
const WAIT_MS = 4000;
const STUCK_MS = 120_000;
let stuckUntil = 0;
export const storageStuck = () => Date.now() < stuckUntil;
function within(promise, ms) {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error("stuck"), { stuck: true })), ms); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

const memClips = new Map(); // id → clip, when the storage won't take it
const memParts = new Map(); // id → [{ seq, ms, blob }]
let opening = null;

const ask = (req) => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });

function openDB() {
  opening ||= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("clips", { keyPath: "id" }).createIndex("piece", ["uid", "piece"]);
      req.result.createObjectStore("parts", { keyPath: ["clip", "seq"] });
    };
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      // iPhones drop the connection of a page left in the background.
      db.onclose = () => { opening = null; };
      db.onversionchange = () => { db.close(); opening = null; };
      resolve(db);
    };
  });
  opening.catch(() => { opening = null; });
  return opening;
}

// `fn(store…)` returns requests or plain promises of them; resolves once the
// transaction is on disk. One more try on a connection that had gone away or
// doesn't answer.
async function run(mode, names, fn, wait = WAIT_MS) {
  if (storageStuck()) throw Object.assign(new Error("stuck"), { stuck: true });
  for (let last = false; ; last = true) {
    const used = {};
    try {
      return await within(once(mode, names, fn, used), wait);
    } catch (e) {
      if (!e?.stuck && !used.gone) throw e;
      opening = null;
      if (e.stuck) try { used.db?.close(); } catch { /* it wasn't answering anyway */ }
      if (!last) continue;
      if (e.stuck) stuckUntil = Date.now() + STUCK_MS;
      throw e;
    }
  }
}
async function once(mode, names, fn, used) {
  const db = (used.db = await openDB());
  let tx;
  try {
    tx = db.transaction(names, mode);
  } catch (e) {
    used.gone = true;
    throw e;
  }
  const done = new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("aborted"));
  });
  done.catch(() => {});
  const out = await fn(...names.map((n) => tx.objectStore(n)));
  await done;
  return out;
}
const partsOf = (id) => IDBKeyRange.bound([id, 0], [id, Infinity]);

// ---- who listens (the row on the Syuting step) ---------------------------------
const heard = new Set();
export function onClips(fn) { heard.add(fn); return () => heard.delete(fn); }
const tell = (piece) => heard.forEach((fn) => fn(piece));

// ---- one clip ------------------------------------------------------------------
async function putClip(clip) {
  if (memClips.has(clip.id)) { memClips.set(clip.id, clip); return clip; }
  try {
    await run("readwrite", ["clips"], (s) => ask(s.put(clip)));
  } catch {
    memClips.set(clip.id, clip);
  }
  return clip;
}
export async function startClip(clip) {
  return putClip({ dur: 0, size: 0, thumb: "", savedAt: 0, ...clip, state: "rec" });
}
// → false when it only fits in memory (storage full or missing).
export async function addPart(id, seq, blob, ms) {
  if (!memParts.has(id)) {
    try {
      await run("readwrite", ["parts"], (s) => ask(s.put({ clip: id, seq, ms, blob })));
      return true;
    } catch { /* full, or no storage here: memory from now on */ }
  }
  memParts.set(id, [...(memParts.get(id) || []), { seq, ms, blob }]);
  return false;
}
// `whole`: the clip as the camera knows it, for when the stored one can't be read.
export async function patchClip(id, patch, whole = null) {
  const cur = memClips.get(id) || (await run("readonly", ["clips"], (s) => ask(s.get(id))).catch(() => null)) || whole;
  if (!cur) return null;
  const next = await putClip({ ...cur, ...patch });
  tell(next.piece);
  return next;
}
export async function dropClip(id, piece = "") {
  memClips.delete(id);
  memParts.delete(id);
  await run("readwrite", ["clips", "parts"], (c, p) => Promise.all([ask(c.delete(id)), ask(p.delete(partsOf(id)))])).catch(() => {});
  tell(piece);
}
export const isLoose = (id) => memClips.has(id) || memParts.has(id);

async function readParts(id) {
  const kept = await run("readonly", ["parts"], (s) => ask(s.getAll(partsOf(id))), 20_000).catch(() => []);
  // A part that was given up on can still have landed on disk: never twice.
  const bySeq = new Map([...kept, ...(memParts.get(id) || [])].map((p) => [p.seq, p]));
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}
// The clip as one file. The parts stay on disk: only what is read is loaded.
// An iPhone slips a bit of silence into the sound at every pause; it's taken
// out here, so whoever reads the clip gets sound and picture in step.
export async function clipBlob(clip) {
  const parts = await readParts(clip.id);
  return syncPausedTake(new Blob(parts.map((p) => p.blob), { type: String(clip.type || "video/mp4").split(";")[0] }), clip.pauses);
}

// ---- the row of a piece ----------------------------------------------------------
export const inOrder = (clips) => [...clips].sort((a, b) => a.n - b.n || a.at - b.at);
export const nextPlace = (clips) => clips.reduce((m, c) => Math.max(m, c.n), 0) + 1;

export async function listClips(uid, piece) {
  const kept = await run("readonly", ["clips"], (s) => ask(s.index("piece").getAll([uid, piece]))).catch(() => []);
  const loose = [...memClips.values()].filter((c) => c.uid === uid && c.piece === piece);
  const all = [...kept.filter((c) => !memClips.has(c.id)), ...loose];
  const out = [];
  for (const c of all) {
    if (c.state === "ok") { out.push(c); continue; }
    const saved = await rescue(c);
    if (saved) out.push(saved);
  }
  return inOrder(out);
}

// Filming stopped without a word (tab closed, phone off): what was written
// becomes a clip like the others. One still being filmed is left alone.
async function rescue(clip, now = Date.now()) {
  if (filming.has(clip.id)) return null;
  const elsewhere = await filmedElsewhere(clip.id);
  if (elsewhere) return null;
  const parts = await readParts(clip.id);
  const last = parts.at(-1);
  // A browser that can't say whether another tab is filming it: judged by
  // how long ago the last second came in, and looked at again after that.
  if (elsewhere === null && now - clip.at - (last?.ms || 0) < STALE_MS) {
    setTimeout(() => tell(clip.piece), STALE_MS);
    return null;
  }
  const size = parts.reduce((s, p) => s + p.blob.size, 0);
  if (!size) { await dropClip(clip.id, clip.piece); return null; }
  return putClip({ ...clip, state: "ok", dur: last.ms || 0, size, rescued: true });
}
// The clip being filmed is marked with a lock the browser itself lets go of
// when the tab is gone, so a cut-off clip is back the moment the page opens.
const filming = new Set(); // ids this tab is filming right now
const letGo = new Map();
const lockOf = (id) => `brandlab-clip-${id}`;
export function holdClip(id) {
  filming.add(id);
  globalThis.navigator?.locks?.request(lockOf(id), () => (filming.has(id) ? new Promise((r) => { letGo.set(id, r); }) : null))?.catch?.(() => {});
}
export function releaseClip(id) {
  filming.delete(id);
  letGo.get(id)?.();
  letGo.delete(id);
}
// true/false, or null when this browser can't tell.
async function filmedElsewhere(id) {
  try {
    const { held = [], pending = [] } = await within(navigator.locks.query(), 2000);
    return [...held, ...pending].some((l) => l.name === lockOf(id));
  } catch {
    return null;
  }
}

// Swap places with the neighbour: dir -1 = earlier, 1 = later.
export function movedClips(clips, id, dir) {
  const row = inOrder(clips);
  const i = row.findIndex((c) => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= row.length) return row;
  [row[i], row[j]] = [row[j], row[i]];
  return row.map((c, k) => (c.n === k + 1 ? c : { ...c, n: k + 1 }));
}
export async function moveClip(clips, id, dir) {
  const next = movedClips(clips, id, dir);
  const was = new Map(clips.map((c) => [c.id, c.n]));
  for (const c of next) if (was.get(c.id) !== c.n) await putClip(c);
  if (next.length) tell(next[0].piece);
  return next;
}

// ---- room on the device ----------------------------------------------------------
// Old clips that are safe elsewhere make room. `exists(piece)`: whether that
// content is still there (undefined = not known yet, so nothing is judged).
export function outdated(clips, exists, now = Date.now()) {
  const day = 86_400_000;
  return clips.filter((c) => (c.savedAt && now - c.savedAt > SAVED_DAYS * day) || (now - c.at > LOST_DAYS * day && exists(c.piece) === false));
}
export async function tidyClips(uid, exists) {
  const all = await run("readonly", ["clips"], (s) => ask(s.getAll())).catch(() => []);
  for (const c of outdated(all.filter((x) => x.uid === uid), exists)) await dropClip(c.id, c.piece);
}
// Bytes this browser may still write; Infinity when it doesn't say.
export async function roomLeft() {
  try {
    const { quota, usage } = await navigator.storage.estimate();
    return quota ? Math.max(0, quota - (usage || 0)) : Infinity;
  } catch {
    return Infinity;
  }
}
// Asks the browser not to clear this storage by itself. Firefox would put a
// question on the screen for it, so not there.
export function keepStorage() {
  if (/firefox/i.test(navigator.userAgent || "")) return;
  try { navigator.storage?.persist?.()?.catch?.(() => {}); } catch { /* not here */ }
}
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (e) => {
    if (!memParts.size) return;
    e.preventDefault();
    e.returnValue = "";
  });
}
