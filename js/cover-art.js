// The cover of a piece that has no picture yet: its title set big on the
// brand's own colours, over one large flat shape (owner, 2026-12-30, about a
// wall of tiles that all said "Ide, Ide, Syuting": "terlalu aneh … kamu buat
// kayak thumbnail-nya jadi yang bagus"). Where it stands is the band under
// it, the same as on a piece with a real cover. Which shape and which colour
// follow the piece, so its cover never changes between visits.
import { escapeHtml } from "./dom.js";
import { brandTintColor } from "./brand-tint.js";

const hexOf = (v) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(v || "").trim()); return m ? `#${m[1].toLowerCase()}` : ""; };
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (list) => `#${list.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`;
export const mix = (a, b, part) => { const x = rgb(a), y = rgb(b); return toHex(x.map((n, i) => n * (1 - part) + y[i] * part)); };
const light = (hex) => { const [r, g, b] = rgb(hex).map((n) => { const s = n / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

const DARK = "#16120e", PALE = "#fffaf2";
// The brand's colours a cover can stand on: its Brand Book, then the one
// picked for the brand; near-white and near-black ones would look like a hole.
export function coverColors(brand) {
  const g = brand?.brandGuidelines?.colors || {};
  const own = [...new Set([g.primary, g.secondary, g.accent, brandTintColor(brand)].map(hexOf).filter(Boolean))]
    .filter((x) => light(x) > 0.012 && light(x) < 0.86);
  const base = own.length ? own : ["#ff8a3d", "#2f6bff", "#ffc93c"];
  return base.length > 2 ? base : [...base, mix(base[0], DARK, 0.5), mix(base[0], PALE, 0.62)].slice(0, 4);
}

const SHAPES = [
  '<circle cx="78" cy="22" r="40"/>',
  '<path d="M100 0V72L28 0Z"/>',
  '<path d="M58 0H78V100H58ZM88 0H100V100H88Z"/>',
  '<path d="M44 0H100V56A28 28 0 0 1 44 56Z"/>',
  '<path d="M52 0A48 48 0 0 0 100 48V0Z"/><path d="M52 52A48 48 0 0 1 100 100V52Z"/>',
  '<path fill-rule="evenodd" d="M74 -22a48 48 0 1 0 .1 0ZM74 4a22 22 0 1 1-.1 0Z"/>',
];

// From its id alone, so the client and the team see the same cover.
const numberOf = (c) => [...String(c?.id || "")].reduce((n, x) => (n * 31 + x.charCodeAt(0)) >>> 0, 7);

export function coverOf(brand, c) {
  const n = numberOf(c), colors = coverColors(brand);
  const picked = colors[(n + Math.floor(n / SHAPES.length)) % colors.length];
  const ink = contrast(picked, DARK) >= contrast(picked, PALE) ? DARK : PALE;
  // A colour halfway between the two inks steps a little away from its own.
  let field = picked;
  for (let i = 0; i < 12 && contrast(field, ink) < 4.6; i++) field = mix(field, ink === DARK ? PALE : DARK, 0.08);
  // The shape: another of the brand's colours where the title still reads on
  // top of it, else the field's own colour, a step along.
  const other = colors.find((x) => x !== field && contrast(x, ink) >= 4.5 && contrast(x, field) >= 1.25);
  const shape = other || mix(field, ink === DARK ? PALE : DARK, 0.3);
  return { field, ink, shape, draw: SHAPES[n % SHAPES.length] };
}

const sizeOf = (s) => (s.length <= 16 ? "xl" : s.length <= 34 ? "l" : s.length <= 60 ? "m" : "s");
export function coverHTML(brand, c) {
  const { field, ink, shape, draw } = coverOf(brand, c);
  const title = String(c.title || "").trim();
  return `<span class="fd-cv is-${sizeOf(title)}" style="--cv:${field};--cv-ink:${ink}"><svg viewBox="0 0 100 100" preserveAspectRatio="xMaxYMin slice" fill="${shape}" aria-hidden="true" focusable="false">${draw}</svg>${title ? `<b>${escapeHtml(title)}</b>` : ""}</span>`;
}
// A title the cover can't hold in full is still written under it.
export const coverHolds = (c) => { const n = String(c.title || "").trim().length; return n > 0 && n <= 60; };
