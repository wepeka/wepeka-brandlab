// The volume of every video being reviewed (owner, 2026-12-29: "buat bisa
// atur volume konten saat di review"): one slider and a mute button, the
// same on the piece's page and in the full-screen review, remembered on
// this device. iPhones don't let a page set the volume (only the side
// buttons do), so there it's just the mute button.
import { icon } from "./icons.js";
import { qs } from "./dom.js";
import { t } from "./i18n.js";

const KEY = "posting:volume";
const clamp = (n) => Math.min(1, Math.max(0, n));
export function readVolume() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY));
    if (v && Number.isFinite(v.level)) return { level: clamp(v.level), muted: !!v.muted };
  } catch { /* default */ }
  return { level: 1, muted: false };
}
const saveVolume = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* this visit only */ } };

let settable = null;
function canSetLevel() {
  if (settable === null) {
    try { const v = document.createElement("video"); v.volume = 0.5; settable = v.volume === 0.5; } catch { settable = false; }
  }
  return settable;
}

const iconOf = (v) => icon(v.muted || !v.level ? "volumeOff" : "volume", { size: 16 });
export function volumeHTML() {
  const v = readVolume();
  const off = v.muted || !v.level;
  return `<span class="pst-vol" data-vol>
      <button type="button" class="pst-vol-btn" data-vol-mute aria-pressed="${off}" aria-label="${t(off ? "post.vol.on" : "post.vol.off")}" title="${t(off ? "post.vol.on" : "post.vol.off")}">${iconOf(v)}</button>
      ${canSetLevel() ? `<input type="range" min="0" max="100" step="5" value="${off ? 0 : Math.round(v.level * 100)}" data-vol-level aria-label="${t("post.vol.label")}">` : ""}
    </span>`;
}

// `media()` = the video that sounds right now. Applied at once, so a kept or
// a new player always starts at the chosen level.
export function wireVolume(root, media, { signal } = {}) {
  const box = qs("[data-vol]", root);
  const btn = qs("[data-vol-mute]", root), range = qs("[data-vol-level]", root);
  const apply = (v) => {
    const m = media();
    if (m) { m.muted = v.muted || !v.level; if (canSetLevel()) m.volume = v.level || 1; }
    if (!box) return;
    const off = v.muted || !v.level;
    btn.innerHTML = iconOf(v);
    btn.setAttribute("aria-pressed", String(off));
    btn.setAttribute("aria-label", t(off ? "post.vol.on" : "post.vol.off"));
    btn.title = t(off ? "post.vol.on" : "post.vol.off");
    if (range && document.activeElement !== range) range.value = off ? 0 : Math.round(v.level * 100);
    if (range) range.style.setProperty("--lv", `${off ? 0 : Math.round(v.level * 100)}%`);
  };
  const set = (v) => { saveVolume(v); apply(v); };
  apply(readVolume());
  btn?.addEventListener("click", (e) => {
    e.stopPropagation();
    const v = readVolume();
    const off = v.muted || !v.level;
    range?.blur();
    set({ level: off && !v.level ? 1 : v.level, muted: !off });
  }, { signal });
  range?.addEventListener("input", (e) => {
    e.stopPropagation();
    const level = clamp(+range.value / 100);
    set({ level: level || readVolume().level, muted: !level });
  }, { signal });
}
