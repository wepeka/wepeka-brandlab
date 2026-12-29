// The move between statuses in Creator (owner, 2026-12-30: "kasih animasi
// motion waktu pindah"). The colour slides from the status you leave to the
// one you tap, its picture pops in, and the cards follow: those in both lists
// travel to their new place, the rest leave one way while the new ones come
// in from the other. Under half a second, and only when someone picks
// something: a repaint on its own (a new cut from the folder) stays still, and
// so does everything for people who asked their device for less motion.
// The page is painted anew each time (js/views/content-finder.js), so this
// looks where things were before and plays them from there.
import { qs, qsa } from "../dom.js";

const OUT = "cubic-bezier(.22,1,.36,1)"; // --ease-out
const SPRING = "cubic-bezier(.34,1.56,.64,1)"; // --ease-spring
const MOVE = 440;
const CARD = ".fd-g, .fd-row";
const idOf = (el) => qs("[data-open]", el)?.dataset.open || "";
const inSight = (r) => r.bottom > -80 && r.top < window.innerHeight + 80;
const still = () => typeof Element.prototype.animate !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
// Tidy up when it's done, or soon after: a tab in the background plays nothing.
const then = (anim, tidy) => { anim.onfinish = tidy; setTimeout(tidy, 900); };
// Where something sits inside the row of statuses, however far it's scrolled.
const within = (bar, el) => {
  const a = bar.getBoundingClientRect(), b = el.getBoundingClientRect();
  return { x: b.left - a.left + bar.scrollLeft, y: b.top - a.top, w: b.width, h: b.height };
};

export function before(root) {
  const fd = qs(".fd", root);
  if (!fd || still()) return null;
  const bar = qs(".fd-sts", fd);
  // Tapped again while it was still sliding: carry on from where it is.
  const pill = bar && (qs(".fd-pill", bar) || qs(".fd-st.is-on", bar));
  const cards = new Map(qsa(CARD, fd).filter((el) => !el.closest(".fd-gone")).map((el) => [idOf(el), { el, r: el.getBoundingClientRect(), word: qs(".fd-g-word b", el)?.getBoundingClientRect() || null }]));
  return {
    page: fd.dataset.page, list: !!qs(".fd-rows", fd), cards,
    order: bar ? qsa(".fd-st", bar).map((b) => b.dataset.status) : [], on: bar ? qs(".fd-st.is-on", bar)?.dataset.status : "",
    strip: bar?.scrollLeft || 0,
    pill: pill ? { ...within(bar, pill), color: getComputedStyle(pill).backgroundColor } : null,
    names: new Map(bar ? qsa(".fd-st", bar).map((b) => [b.dataset.status, { ...within(bar, b), color: getComputedStyle(b).color }]) : []),
  };
}

export function after(root, was) {
  const fd = was && qs(".fd", root);
  if (!fd) return;
  // Feed, footage, the numbers and back: the whole of it steps in.
  if (fd.dataset.page !== was.page) {
    const from = fd.dataset.page === "list" ? -28 : 28;
    [...fd.children].slice(1).forEach((el, i) => el.animate([{ opacity: 0, transform: `translateX(${from}px)` }, { opacity: 1, transform: "none" }], { duration: 360, delay: i * 40, easing: OUT, fill: "backwards" }));
    return;
  }
  const bar = qs(".fd-sts", fd);
  if (bar && was.pill) slide(bar, was);
  cards(fd, was, bar);
}

function slide(bar, was) {
  const on = qs(".fd-st.is-on", bar);
  if (!on) return;
  // On a phone the row glides to the status, it doesn't jump there.
  const strip = bar.scrollLeft;
  if (strip !== was.strip) { bar.scrollLeft = was.strip; bar.scrollTo({ left: strip, behavior: "smooth" }); }
  // Names make room for the picture instead of jumping.
  qsa(".fd-st", bar).forEach((b) => {
    const old = was.names.get(b.dataset.status), now = within(bar, b);
    if (!old) return;
    const dx = old.x - now.x, dy = old.y - now.y;
    if (b !== on && (dx || dy)) b.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: MOVE, easing: OUT });
  });
  if (on.dataset.status === was.on) return;
  const to = within(bar, on), color = getComputedStyle(on).backgroundColor, ink = getComputedStyle(on).color;
  const pill = document.createElement("i");
  pill.className = "fd-pill";
  pill.setAttribute("aria-hidden", "true");
  bar.prepend(pill);
  on.classList.add("is-landing");
  const at = (p, c) => ({ left: `${p.x}px`, top: `${p.y}px`, width: `${p.w}px`, height: `${p.h}px`, backgroundColor: c });
  const go = pill.animate([at(was.pill, was.pill.color), at(to, color)], { duration: MOVE, easing: OUT, fill: "both" });
  then(go, () => { on.classList.remove("is-landing"); pill.remove(); });
  on.animate([{ color: was.names.get(on.dataset.status)?.color || ink }, { color: ink }], { duration: 180, delay: 60, fill: "backwards" });
  qs(".st-art", on)?.animate([{ opacity: 0, transform: "scale(.2) rotate(-24deg)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: 110, easing: SPRING, fill: "backwards" });
}

function cards(fd, was, bar) {
  const list = !!qs(".fd-rows", fd);
  const now = qsa(CARD, fd).map((el) => ({ el, id: idOf(el), r: el.getBoundingClientRect() }));
  const here = new Set(now.map((x) => x.id));
  const same = list === was.list; // pictures to list: nothing to travel
  const i = was.order.indexOf(bar ? qs(".fd-st.is-on", bar)?.dataset.status : ""), j = was.order.indexOf(was.on);
  const way = i === j ? 0 : i > j ? 1 : -1; // the way the colour went
  const crossing = same && way && !now.some((x) => was.cards.has(x.id));

  // Gone: the old cards themselves, put back for a moment underneath.
  const gone = [...was.cards].filter(([id, x]) => (!here.has(id) || !same) && inSight(x.r)).slice(0, 24);
  if (gone.length) {
    const base = fd.getBoundingClientRect();
    const layer = document.createElement("div");
    layer.className = "fd-gone";
    layer.setAttribute("aria-hidden", "true");
    layer.inert = true;
    gone.forEach(([, { el, r }]) => {
      el.getAnimations().forEach((a) => a.cancel());
      Object.assign(el.style, { position: "absolute", margin: "0", left: `${r.left - base.left}px`, top: `${r.top - base.top}px`, width: `${r.width}px`, height: `${r.height}px` });
      layer.append(el);
    });
    fd.append(layer);
    const off = layer.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: crossing ? `translateX(${way * -36}px)` : "none" }], { duration: crossing ? 130 : 170, easing: "ease-out", fill: "both" });
    then(off, () => layer.remove());
  }

  let n = 0;
  now.forEach(({ el, id, r }) => {
    const old = same ? was.cards.get(id) : null;
    if (old && (inSight(old.r) || inSight(r))) {
      const dx = old.r.left - r.left, dy = old.r.top - r.top;
      if (dx || dy) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: MOVE, easing: OUT });
      wordOf(el, old, dx, dy);
      return;
    }
    if (!inSight(r)) return;
    const from = crossing ? `translateX(${way * 44}px)` : "translateY(18px) scale(.96)";
    el.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: "none" }], { duration: 380, delay: (crossing ? 100 : 50) + Math.min(n, 12) * 24, easing: OUT, fill: "backwards" });
    n += 1;
  });
}

// A card that stays: its picture pops in, and its word steps aside for it.
function wordOf(el, old, dx, dy) {
  const word = qs(".fd-g-word b", el), pic = qs(".fd-g-word .st-art", el);
  const hadPic = !!qs(".fd-g-word .st-art", old.el);
  if (!word || !old.word || !!pic === hadPic) return;
  // Read without the card's own move: the card carries the word along.
  const y = old.word.top - dy - (word.getBoundingClientRect().top - dy);
  word.animate([{ transform: `translateY(${y}px)` }, { transform: "none" }], { duration: MOVE, easing: OUT });
  pic?.animate([{ opacity: 0, transform: "scale(.3) rotate(-14deg)" }, { opacity: 1, transform: "none" }], { duration: 440, delay: 120, easing: SPRING, fill: "backwards" });
}
