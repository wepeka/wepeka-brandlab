// More (js/apps.js MORE): the small apps behind Board's old place, in a little
// panel of app icons — under the tab on a laptop, above the bottom bar on a
// phone, next to its block on Beranda. js/layout.js and js/views/home.js draw
// the [data-more] button and wire it here.
import { canDo, getBrand, kolAccess } from "./store.js";
import { moreApps } from "./apps.js";
import { appIconSVG } from "./app-icons.js";
import { openMenu, closeMenu, qsa, escapeHtml as esc } from "./dom.js";
import { t } from "./i18n.js";

// What this person may open on this brand, in order.
export function moreAppsFor(brandId) {
  const brand = getBrand(brandId);
  return brand ? moreApps({ board: canDo(brand, "board", "view"), kol: kolAccess(brandId).open }) : [];
}

const COLS = 3; // a fourth app starts a second row
export function moreMenuHTML(brandId) {
  const here = location.hash;
  const apps = moreAppsFor(brandId);
  return `<nav class="more-apps" style="--cols:${Math.min(apps.length, COLS)}" aria-label="${esc(t("app.more.open"))}">${apps.map((app, i) => {
    const path = app.path(brandId);
    return `<a class="more-app" href="${path}"${here.startsWith(path) ? ' aria-current="page"' : ""} style="--app:${app.color};--app2:${app.color2};--i:${i}"><span class="mb-tile lh-pic" aria-hidden="true">${appIconSVG(app.key)}</span><span>${esc(t(app.labelKey))}</span></a>`;
  }).join("")}</nav>`;
}

const GAP = 10;
const EDGE = 12;
export function wireMore(root, brandId) {
  qsa("[data-more]", root).forEach((btn) => btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const r = btn.getBoundingClientRect();
    const menu = openMenu(btn, { className: "more-menu", top: r.bottom + GAP, left: r.left });
    if (!menu) return; // a second press closes it
    menu.innerHTML = moreMenuHTML(brandId);
    // Centred on what was pressed, clear of the screen's edges; openMenu
    // lifts it above the bottom bar.
    const edge = window.innerWidth - menu.offsetWidth - EDGE;
    menu.style.left = `${Math.max(EDGE, Math.min(r.left + r.width / 2 - menu.offsetWidth / 2, edge))}px`;
    qsa("a", menu).forEach((a) => a.addEventListener("click", closeMenu));
    menu.querySelector("a")?.focus({ preventScroll: true });
  }));
}
