// The cover of a piece that has no picture yet: one solid colour with its
// title in the middle (owner, 2026-12-30: "buat simpel aja … kalau yang warna
// pink, solid color dark pink, terus judulnya di tengah sebagai thumbnail …
// kalau hijau, dark green"). The colour is where the piece stands, the same
// hue as the band under it, taken down to a dark one: so a wall of tiles reads
// by status, and nothing is drawn behind the words ("aku nggak suka konsep
// bulet-buletmu").
import { escapeHtml } from "./dom.js";

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const light = (hex) => { const [r, g, b] = rgb(hex).map((n) => { const s = n / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

export const COVER_INK = "#ffffff";
const DEPTH = 0.27;
// The same hue, dark: full of colour rather than greyed by mixing in black.
export function darkOf(hue) {
  const hex = /^#[0-9a-f]{6}$/i.test(hue || "") ? hue : "#8a8178";
  const [r, g, b] = rgb(hex).map((n) => n / 255), hi = Math.max(r, g, b), lo = Math.min(r, g, b), d = hi - lo;
  const h = !d ? 0 : hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const s = Math.min(0.72, hi === 0 ? 0 : d / hi);
  const at = (l) => { const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((h % 2) - 1)), m = l - c / 2, k = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h) % 6]; return `#${k.map((n) => Math.round((n + m) * 255).toString(16).padStart(2, "0")).join("")}`; };
  // Green and yellow look lighter than pink at the same depth: a step down.
  let l = DEPTH;
  while (contrast(at(l), COVER_INK) < 7 && l > 0.1) l -= 0.01;
  return at(l);
}

// How big the title can be: as large as its own words allow, in the middle of
// the cover (owner, 2026-12-30: "judulnya agak di tengah, agak gede"). For one
// line up to six, the widest line it would need; the CSS takes the largest
// size that fits the cover it's really on, so a phone tile and a wide one both
// come out full. Widths are Grift Black's, in em.
const WIDE = { m: .88, w: .82, M: .89, W: 1.01, "%": .85, "&": .7 };
const emOf = (word) => [...word].reduce((n, x) => n + (WIDE[x] || (/[iljI1.,:;!'|]/.test(x) ? .28 : /[tfr()-]/.test(x) ? .41 : /[A-Z]/.test(x) ? .67 : /[\u2E80-\uFFFF]/.test(x) ? 1 : .575)), 0);
const LINE = 1.06, MOST = 6;
function widest(words, lines) {
  // The narrowest block that still holds the words in this many lines.
  const fits = (max) => { let n = 1, at = 0; for (const w of words) { if (at && at + .25 + w > max) { n++; at = w; } else at += (at ? .25 : 0) + w; } return n <= lines; };
  let lo = Math.max(...words), hi = words.reduce((a, b) => a + b + .25, 0);
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
  return hi;
}
export function titleSize(title) {
  const words = String(title || "").trim().split(/\s+/).filter(Boolean).map(emOf);
  if (!words.length) return "";
  const sizes = [];
  for (let n = 1; n <= Math.min(MOST, words.length); n++) sizes.push(`min(${(93 / widest(words, n)).toFixed(1)}cqw,${(97 / (n * LINE)).toFixed(1)}cqh)`);
  return `max(${[...new Set(sizes)].join(",")})`;
}
export function coverHTML(c, hue) {
  const title = String(c.title || "").trim();
  return `<span class="fd-cv" style="--cv:${darkOf(hue)}">${title ? `<b style="--cv-fs:${titleSize(title)}">${escapeHtml(title)}</b>` : ""}</span>`;
}
// A title the cover can't hold in full is still written under it.
export const coverHolds = (c) => { const n = String(c.title || "").trim().length; return n > 0 && n <= 60; };
