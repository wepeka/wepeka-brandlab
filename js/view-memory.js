// Going back lands where you were (owner, 2026-12-29: "dari list konten/tab
// apapun kalo diback jangan pernah buat klien harus scrol dari atas lg").
// The app is one long window per address, so for this tab it keeps:
//   • a trail of the addresses walked through, each with how far down it was
//     (and what its page had picked: a folder, a search, "show more");
//   • the row of pieces a list was showing, so a piece opened from it has
//     "Sebelumnya / Berikutnya" (js/views/creator.js).
// Everything lives in sessionStorage: a new tab starts clean.
const TRAIL = "brandlab:trail";
const ROW = "brandlab:row";
const MAX = 24;

const read = (key, fallback) => { try { return JSON.parse(sessionStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: pages open from the top, as before */ } };

// Pure (tests/view-memory.test.mjs): the trail after arriving at `hash`.
// Somewhere already on it = going back there; what came after is dropped.
export function walk(trail, hash) {
  const at = trail.findLastIndex((x) => x.h === hash);
  if (at >= 0) return { trail: trail.slice(0, at + 1), back: true };
  return { trail: [...trail, { h: hash, y: 0 }].slice(-MAX), back: false };
}

let returned = false;
let restoring = 0;
// Between leaving a page and its return, the window is short and jumps up
// by itself: that isn't the person scrolling.
let holdUntil = 0;

// js/main.js, at the start of every route. → how far down to go (0 = the top)
export function arrive(hash, { fresh = false } = {}) {
  const r = walk(read(TRAIL, []), hash);
  const top = r.trail[r.trail.length - 1];
  returned = r.back && !fresh;
  if (!returned) { top.y = 0; delete top.s; }
  write(TRAIL, r.trail);
  holdUntil = returned && top.y ? Date.now() + 8000 : 0;
  return returned ? top.y || 0 : 0;
}
const editTop = (fn) => {
  const trail = read(TRAIL, []);
  const top = trail[trail.length - 1];
  if (!top || top.h !== location.hash) return;
  fn(top);
  write(TRAIL, trail);
};

// What the page on screen has picked, for when it's come back to.
export const remember = (state) => editTop((top) => { top.s = state; });
export function recall() {
  const trail = read(TRAIL, []);
  const top = trail[trail.length - 1];
  return returned && top?.h === location.hash ? top.s || null : null;
}

// The address changed without a new page (the next piece on the same page).
export function replaceAddress(hash) {
  const trail = read(TRAIL, []);
  if (trail.length) { trail[trail.length - 1] = { h: hash, y: 0 }; write(TRAIL, trail); }
  history.replaceState(history.state, "", hash);
}

// Down to where it was. The page may still be growing (covers, the cloud),
// so it keeps trying for a moment and lets go as soon as the person moves.
export function restoreScroll(y) {
  const me = ++restoring;
  holdUntil = 0;
  const go = (top) => window.scrollTo({ top, left: 0, behavior: "instant" });
  go(y);
  if (!y) { restoring = 0; return; }
  const until = Date.now() + 2500;
  const stop = () => {
    if (restoring === me) restoring = 0;
    ["wheel", "touchstart", "pointerdown", "keydown"].forEach((ev) => window.removeEventListener(ev, stop, true));
  };
  ["wheel", "touchstart", "pointerdown", "keydown"].forEach((ev) => window.addEventListener(ev, stop, { capture: true, passive: true }));
  const tick = () => {
    if (restoring !== me) return;
    if (Math.abs(window.scrollY - y) > 2) go(y);
    if (Date.now() > until) { stop(); return; }
    setTimeout(tick, 60);
  };
  setTimeout(tick, 0);
}

export function watchScroll() {
  try { history.scrollRestoration = "manual"; } catch { /* older browser */ }
  let timer = 0;
  const save = () => { clearTimeout(timer); timer = 0; if (!restoring && Date.now() > holdUntil) editTop((top) => { top.y = Math.round(window.scrollY); }); };
  window.addEventListener("scroll", () => { if (!timer) timer = setTimeout(save, 120); }, { passive: true });
  // A tap that opens another page: save the spot before it changes.
  document.addEventListener("click", save, true);
  window.addEventListener("pagehide", save);
}

// ---- The row a piece was opened from ---------------------------------------
export const setRow = (ids, label = "") => write(ROW, { ids, label });
export const clearRow = () => write(ROW, null);
// → { i, n, prev, next, label } or null when this piece isn't in the row.
export function rowAt(row, id) {
  const i = row?.ids?.indexOf(id) ?? -1;
  if (i < 0) return null;
  return { i, n: row.ids.length, prev: row.ids[i - 1] || null, next: row.ids[i + 1] || null, label: row.label || "" };
}
export const rowOf = (id) => rowAt(read(ROW, null), id);
