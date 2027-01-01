// KOL — Wepeka's own page for the brands it runs (#/brand/:id/kol, owner
// 2027-01-01). One list per brand, in the brand's own groups: who, their
// Instagram (a click opens the profile), where they stand, their package, what
// we ask of them as buttons, the brief, and — for admins only — what they
// cost. The page is about the brand that's open and no other (owner, same day:
// "di Pinter Mandarin sendiri, di Quatro Kids Club sendiri"); the switcher in
// the topbar goes to another one. Who may open it, edit it and see money is
// js/kol.js; the docs are js/store.js ("KOL").
//
// How it looks (owner, same day: "ada ikonnya, ada background-nya … nge-scroll
// enak dilihat … per section-nya enak"): Beranda's colour blocks. Each group
// is a room of its own colour; its name and picture stay put while its people
// scroll past (css/campaign.css "KOL", pictures in js/kol-art.js).
//
// What to press (owner, same day: "sesimpel mungkin, jadi orang bisa tahu
// harus klik yang mana meskipun belum pernah pakai app-nya"): every button
// says what it does in words and what was chosen is all that shows.
//
// A list, not cards (owner, same day: "list kecil-kecil pendek-pendek …
// dibuka baru dia kebuka … bisa di-close … bisa di-search juga namanya"): one
// short row per KOL, its status to change right there; pressing the row opens
// the rest under it, pressing it again closes it.
import { getBrand, onChange, kolAccess, ensureBrandKol, kolState, listKols, kolPriceOf, kolBrandBrief, kolPakets, kolKategoris, saveKolKategori, deleteKolKategori, addKol, updateKol, setKolStatus, setKolDemand, updateKolPrice, setKolBrandBrief, setKolPakets, deleteKol } from "../store.js";
import { KOL_STATUSES, KOL_DEMANDS, KOL_FOLLOWERS_ON, KOL_POSTED_ON, postLink, KOL_PAKET_MAX, KOL_PICS, KOL_COLORS, KOL_KATEGORI_MAX, NO_KATEGORI, nextKategoriLook, tierFor, groupKols, filterKols, kolSummary, igUsername, briefLink, wholeNumber } from "../kol.js";
import { kolPic, kolScene, kolLook, kolDemandIcon, kolPlatformIcon, giftIcon } from "../kol-art.js";
import { KOL_APP } from "../apps.js";
import { appIconSVG } from "../app-icons.js";
import { backLinkHTML } from "../back-link.js";
import { instagramUrl } from "../site-links.js";
import { icon } from "../icons.js";
import { openModal, closeOverlay, confirmDialog } from "../modals.js";
import { toast, formatNumber, qs, qsa, escapeHtml as esc, loadingHTML } from "../dom.js";
import { t } from "../i18n.js";

const rp = (n) => `Rp ${formatNumber(n)}`;
const ownLook = `--app:${KOL_APP.color};--app2:${KOL_APP.color2};`; // the page itself, and a list without groups
// The road to a post: how many of its steps a status has behind it.
const STEPS = ["dihubungi", "nego", "confirm", "syuting", "tayang"];
const initials = (name) => { const w = name.trim().split(/\s+/); return ((w[0]?.[0] || "") + (w.length > 1 ? w.at(-1)[0] : "")).toUpperCase(); };
// A name people type can be long: the longer its longest word, the smaller.
const nameSize = (name) => { const n = Math.max(...name.split(/\s+/).map((w) => w.length), name.length / 2.4); return n > 13 ? " is-small" : n > 8 ? " is-medium" : ""; };

export function render(root, { brandId }) {
  if (!getBrand(brandId)) {
    location.hash = "#/";
    return () => {};
  }
  const state = { status: "", tier: "", paket: "", q: "", dead: false, html: null, pop: "", swap: false, seen: new Set(), open: new Set(), asks: new Set(), links: new Map() };
  const refresh = () => {
    if (state.dead) return;
    // The role changed while the page was open: it closes by itself.
    if (!kolAccess(brandId).open) { location.replace(`#/brand/${brandId}`); return; }
    ensureBrandKol(brandId);
    paint(root, brandId, state, refresh);
  };
  refresh();
  const off = onChange(refresh);
  return () => {
    state.dead = true;
    state.watch?.disconnect();
    off();
  };
}

function paint(root, brandId, state, refresh) {
  const brand = getBrand(brandId);
  const may = kolAccess(brandId);
  const load = kolState(brandId);
  const kols = listKols(brandId);
  const kats = kolKategoris(brandId);
  // A filter nobody fits any more (the last one moved on) lets go by itself;
  // a group does when it's gone, for an empty one can be looked at.
  for (const key of ["status", "paket"]) if (state[key] && !filterKols(kols, { [key]: state[key] }).length) state[key] = "";
  if (state.tier && (state.tier === "none" ? !filterKols(kols, { tier: "none" }).length : !kats.some((c) => c.id === state.tier))) state.tier = "";

  const html = `
    <div class="page-eyebrow flex items-center gap-6">${backLinkHTML(`#/brand/${brandId}`, t("nav.home"))}</div>
    <div class="kol">
      ${headHTML(brandId, brand, kols, kats, may, state, load)}
      ${load === "loading" ? loadingHTML(t("app.loading"))
      : load === "failed" ? `<div class="card kol-empty"><p>${t("kol.failed")}</p><button type="button" class="btn btn-secondary" data-retry>${t("kol.retry")}</button></div>`
        : bodyHTML(brandId, brand, kols, kats, may, state)}
    </div>`;
  // The store calls for every change anywhere: the same page stays as it is,
  // so nothing that's moving on it starts over.
  if (html === state.html) return;
  state.html = html;
  const at = root.contains(document.activeElement) ? document.activeElement : null;
  // While someone types in the search only the list under it is drawn again:
  // a phone closes its keyboard when the field itself is replaced.
  const list = state.typing && at?.matches("[data-search]") ? qs(".kol-list", root) : null;
  state.typing = false;
  if (list) {
    const next = document.createElement("template");
    next.innerHTML = html;
    list.replaceChildren(...next.content.querySelector(".kol-list").childNodes);
    wire(list, root, brandId, brand, state, refresh);
  } else {
    const focusKey = at?.dataset.k, caret = at?.matches("[data-search], [data-link]") ? at.selectionStart : null;
    root.innerHTML = html;
    wire(root, root, brandId, brand, state, refresh);
    const back = focusKey ? qs(`[data-k="${CSS.escape(focusKey)}"]`, root) : null;
    back?.focus({ preventScroll: true });
    if (caret !== null) back?.setSelectionRange?.(caret, caret);
  }
  riseWithoutTimelines(root, state);
  // What was just pressed answers, and a new selection slides in.
  if (state.pop) qs(`[data-k="${CSS.escape(state.pop)}"]`, root)?.closest("[data-pop]")?.classList.add("is-pop");
  if (state.swap) qs(".kol-rooms", root)?.classList.add("is-swap");
  state.pop = "";
  state.swap = false;
}

// The cards rise with the scroll in css/campaign.css. A browser that can't tie
// motion to the scroll yet gets it once per card, as the card comes in.
function riseWithoutTimelines(root, state) {
  if (typeof IntersectionObserver !== "function" || CSS.supports("animation-timeline: view()") || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  state.watch?.disconnect();
  state.watch = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => {
    if (!isIntersecting) return;
    state.watch.unobserve(target);
    state.seen.add(target.dataset.kol);
    target.animate([{ opacity: 0.25, transform: "translateY(22px)" }, { opacity: 1, transform: "none" }], { duration: 520, easing: "cubic-bezier(.16,1,.3,1)" });
  }));
  qsa(".kol-card", root).forEach((el) => { if (!state.seen.has(el.dataset.kol)) state.watch.observe(el); });
}

const paketButton = (may) => (may.manage ? `<button type="button" class="kol-link" data-k="pakets" data-pakets>${t("kol.paket.set")}</button>` : "");

function headHTML(brandId, brand, kols, kats, may, state, load) {
  const ready = load === "ready";
  const sum = ready && kols.length ? kolSummary(kols, may.prices ? (id) => kolPriceOf(brandId, id) : null) : null;
  const brief = ready ? kolBrandBrief(brandId) : "";
  return `
    <section class="kol-hero" style="${ownLook}">
      <div class="kol-hero-main">
        <h1>${t("kol.title")}</h1>
        <p class="kol-hero-brand">${esc(brand.name)}</p>
        ${ready ? `<div class="kol-hero-acts">
          ${may.manage ? `<button type="button" class="lh-cta" data-k="add" data-add>${t("kol.add")}<span class="lh-cta-dot">${icon("plus", { size: 18 })}</span></button>` : ""}
          ${brief ? `<a class="kol-link" href="${esc(brief)}" target="_blank" rel="noopener noreferrer">${icon("book", { size: 16 })}${esc(t("kol.brief.brand", { brand: brand.name }))}</a>` : ""}
          ${may.edit ? `<button type="button" class="kol-link" data-k="brandbrief" data-brand-brief>${brief ? "" : icon("book", { size: 16 })}${t(brief ? "kol.brief.change" : "kol.brief.set")}</button>` : ""}
          ${kols.length ? "" : paketButton(may)}
        </div>` : ""}
      </div>
      ${sum ? `<p class="kol-sum"><b>${t("kol.sum.contacted", { n: sum.contacted, total: sum.total })}</b>${sum.confirmed ? `<span>${t("kol.sum.confirmed", { n: sum.confirmed })}</span>` : ""}${may.prices ? `${sum.dealCount ? `<span>${t("kol.sum.deal")} <b>${rp(sum.deal)}</b></span>` : ""}${sum.paid ? `<span>${t("kol.sum.paid")} <b>${rp(sum.paid)}</b></span>` : ""}` : ""}</p>` : ""}
      <div class="kol-hero-art" aria-hidden="true">
        <span class="kol-pic">${appIconSVG("kol")}</span>
        ${["tiktok", "reels", "threads"].map((d, i) => `<i class="kol-float is-${i + 1}">${kolDemandIcon(d, 28)}</i>`).join("")}
      </div>
    </section>
    ${ready && kols.length ? kategoriHTML(kols, kats, may, state) : ""}`;
}

// The groups as a row of small icons, as many as the brand has, with the way
// to add one always at the end. Pressing one shows that group only.
function kategoriHTML(kols, kats, may, state) {
  const count = (tier) => filterKols(kols, { ...state, q: "", tier }).length;
  const loose = filterKols(kols, { tier: "none" }).length;
  const tile = (id, name, look, art) => `
      <button type="button" class="kol-kat" style="${look}" data-k="t:${esc(id)}" data-tier="${esc(id)}" aria-pressed="${state.tier === id}">
        <span class="kol-kat-icon">${art}<small>${count(id)}</small></span>
        <span class="kol-kat-name">${esc(name)}</span>
      </button>`;
  return `
    <div class="kol-kats" role="group" aria-label="${esc(t("kol.tier"))}">
      ${tile("", t("kol.all"), ownLook, `<span class="kol-pic">${appIconSVG("kol")}</span>`)}
      ${kats.map((c) => tile(c.id, c.name, kolLook(c.color), `<span class="kol-pic">${kolPic(c.pic)}</span>`)).join("")}
      ${loose && loose < kols.length ? tile("none", t("kol.tier.none"), kolLook("none"), `<span class="kol-pic">${kolPic("none")}</span>`) : ""}
      ${may.edit && kats.length < KOL_KATEGORI_MAX ? `<button type="button" class="kol-kat is-new" data-k="katnew" data-kat-new><span class="kol-kat-icon">${icon("plus", { size: 26 })}</span><span class="kol-kat-name">${t("kol.kat.add")}</span></button>` : ""}
    </div>`;
}

function bodyHTML(brandId, brand, kols, kats, may, state) {
  if (!kols.length) return `<div class="card kol-empty"><p>${esc(t(may.manage ? "kol.empty" : "kol.emptyView", { brand: brand.name }))}</p></div>`;
  const brief = kolBrandBrief(brandId);
  const pakets = kolPakets(brandId);
  const shown = filterKols(kols, state);
  const rooms = state.tier === "none" ? [{ kat: NO_KATEGORI, kols: shown }]
    : groupKols(shown, state.tier ? kats.filter((c) => c.id === state.tier) : kats, { empty: !state.status && !state.paket && !state.q.trim() });
  return `
    ${filtersHTML(kols, pakets, state, may)}
    <div class="kol-list">${shown.length || (rooms.length && state.tier && !state.q.trim()) ? `<div class="kol-rooms">${rooms.map((g) => roomHTML(g, { brandId, brief, may, pakets, state })).join("")}</div>` : nobodyHTML(state)}</div>`;
}

// Nobody fits. A name that isn't among the ones being looked at may well be
// in another group, so that is the way on.
function nobodyHTML(state) {
  const q = state.q.trim();
  const narrowed = state.status || state.tier || state.paket;
  const [text, button, act] = !q ? [t("kol.noMatch"), t("kol.clear"), "data-clear"]
    : narrowed ? [t("kol.search.noneHere", { q }), t("kol.search.everywhere"), "data-everywhere"]
      : [t("kol.search.none", { q }), t("kol.search.clear"), "data-clear"];
  return `<div class="card kol-empty" role="status"><p>${esc(text)}</p><button type="button" class="btn btn-secondary" ${act}>${button}</button></div>`;
}

// One group. Its name can be changed where it's read; one nobody is in yet is
// a low block with the way to fill it.
function roomHTML({ kat, kols }, ctx) {
  const { may } = ctx;
  const none = kat === NO_KATEGORI;
  const name = !kat ? "" : none ? t("kol.tier.none") : kat.name;
  const desc = !kat ? "" : none ? (may.edit ? t("kol.tier.none.sub") : "") : kat.desc;
  const look = !kat ? ownLook : kolLook(none ? "none" : kat.color);
  const pic = `<span class="kol-pic">${kolPic(kat?.pic)}</span>`;
  const title = kat ? `<h2 id="kol-room-${esc(kat.id)}">${esc(name)} <small>${kols.length}</small></h2>${desc ? `<p>${esc(desc)}</p>` : ""}` : "";
  const edit = kat && !none && may.edit && !ctx.state.q.trim() ? `<button type="button" class="kol-room-edit" data-k="ke:${esc(kat.id)}" data-kat-edit="${esc(kat.id)}" aria-label="${esc(t("kol.kat.editName", { name }))}">${icon("edit", { size: 15 })}${t("kol.kat.edit")}</button>` : "";
  if (!kols.length) return `
      <section class="kol-room is-empty" style="${look}" aria-labelledby="kol-room-${esc(kat.id)}">
        ${pic}
        <div class="kol-room-words">${title}${desc ? "" : `<p>${t("kol.tier.empty")}</p>`}</div>
        <div class="kol-room-acts">${may.manage ? `<button type="button" class="kol-room-edit" data-k="ka:${esc(kat.id)}" data-add="${esc(kat.id)}">${icon("plus", { size: 15 })}${t("kol.kat.addKol")}</button>` : ""}${edit}</div>
      </section>`;
  return `
      <section class="kol-room${kat ? (kols.length < 3 ? " is-short" : "") : " is-plain"}" style="${look}"${kat ? ` aria-labelledby="kol-room-${esc(kat.id)}"` : ""}>
        ${kat ? `<div class="kol-room-side"><header class="kol-room-head${nameSize(name)}">
          <span class="kol-scene">${kolScene(kat.pic)}</span>
          ${title}
          ${edit}
          <span class="kol-pic-box">${pic}</span>
        </header></div>` : ""}
        <ul class="kol-cards">${kols.map((k) => cardHTML(k, { ...ctx, look })).join("")}</ul>
      </section>`;
}

// Status as words in a row, the package as a dropdown next to it; the groups
// are the icons above. Every number counts what you'd get: the KOLs the other
// filters leave. While everybody stands at the same point there is nothing to
// choose, so the row isn't there.
function filtersHTML(kols, pakets, state, may) {
  const n = (key, value) => filterKols(kols, { ...state, q: "", [key]: value }).length;
  const statuses = KOL_STATUSES.filter((s) => kols.some((k) => k.status === s));
  const packs = [...pakets.map((p) => [p.id, p.name]), ["none", t("kol.paket.none")]].filter(([id]) => filterKols(kols, { paket: id }).length);
  const words = statuses.length > 1 ? `
      <div class="kol-filter" role="group" aria-label="${esc(t("kol.status"))}">
        <button type="button" data-k="f:" data-filter="" aria-pressed="${!state.status}">${t("kol.allStatus")} <small>${n("status", "")}</small></button>
        ${statuses.map((s) => `<button type="button" class="is-${s}${n("status", s) ? "" : " is-zero"}" data-k="f:${s}" data-filter="${s}" aria-pressed="${state.status === s}">${t(`kol.status.${s}`)} <small>${n("status", s)}</small></button>`).join("")}
      </div>` : "";
  const picks = `${pakets.length && packs.length > 1 ? `
        <span class="kol-pick${state.paket ? " is-on" : ""}">${giftIcon()}<select data-k="pick:paket" data-pick="paket" aria-label="${esc(t("kol.paket"))}">${[["", t("kol.paket.all")], ...packs].map(([value, text]) => `<option value="${esc(value)}"${value === state.paket ? " selected" : ""}>${esc(text)}${value ? ` (${n("paket", value)})` : ""}</option>`).join("")}</select>${icon("chevronDown", { size: 14 })}</span>` : ""}${paketButton(may)}`;
  return `
    <div class="kol-filters">
      <label class="search-box kol-search">${icon("search", { size: 18 })}<input class="input" type="search" data-k="q" data-search value="${esc(state.q)}" placeholder="${esc(t("kol.search"))}" aria-label="${esc(t("kol.search"))}" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"></label>
      ${words}${picks ? `<div class="kol-picks">${picks}</div>` : ""}
    </div>`;
}

// One KOL: the row, and under it the rest while it's open.
function cardHTML(k, ctx) {
  const { may, state, look } = ctx;
  const id = esc(k.id);
  const open = state.open.has(k.id);
  const profile = k.username ? `<a href="${esc(instagramUrl(k.username))}" target="_blank" rel="noopener noreferrer" title="${esc(t("kol.openProfile", { name: k.username }))}">${icon("instagram", { size: 15 })}<span>@${esc(k.username)}</span></a>` : "";
  const blank = `<span class="kol-blank">${icon("instagram", { size: 15 })}<span>${t("kol.noUsername")}</span></span>`;
  const many = k.followers === null ? "" : t(k.followersOn ? "kol.followersOn" : "kol.followers", { n: formatNumber(k.followers), on: k.followersOn ? t(`kol.on.${k.followersOn}`) : "" });
  return `
    <li class="kol-card st-${k.status || "none"}${open ? " is-open" : ""}" style="${look}" data-kol="${id}" data-pop>
      <div class="kol-row">
        <span class="kol-face" aria-hidden="true">${esc(initials(k.name))}</span>
        <h3><button type="button" class="kol-open" data-k="o:${id}" data-open aria-expanded="${open}"${open ? ` aria-controls="kol-more-${id}"` : ""}>${esc(k.name)}</button></h3>
        <span class="kol-user">${profile || blank}</span>
        <span class="kol-many"${many ? ` title="${esc(many)}"` : ""}>${many ? `${kolPlatformIcon(k.followersOn)}${formatNumber(k.followers)}` : ""}</span>
        <div class="kol-status" data-pop>${may.edit
          ? `<span aria-hidden="true">${t(`kol.status.${k.status || "none"}`)}</span><select data-k="s:${id}" data-status aria-label="${esc(`${t("kol.status")} ${k.name}`)}">${k.status ? "" : `<option value="" selected>${t("kol.status.none")}</option>`}${KOL_STATUSES.map((s) => `<option value="${s}"${s === k.status ? " selected" : ""}>${t(`kol.status.${s}`)}</option>`).join("")}</select>${icon("chevronDown", { size: 15 })}`
          : `<span>${t(`kol.status.${k.status || "none"}`)}</span>`}</div>
        <span class="kol-turn" aria-hidden="true"><span>${t(open ? "kol.close" : "kol.open")}</span>${icon("chevronDown", { size: 17 })}</span>
      </div>
      ${open ? detailHTML(k, ctx, { profile: profile || blank, many }) : ""}
    </li>`;
}

function detailHTML(k, { brandId, brief, may, pakets, state }, { profile, many }) {
  const price = may.prices ? kolPriceOf(brandId, k.id) : null;
  const own = k.brief || brief;
  const wanted = KOL_DEMANDS.filter((d) => k.demand[d]);
  const done = STEPS.indexOf(k.status) + 1;
  // What they get: by name for the team, with its worth for admins.
  const paket = pakets.find((p) => p.id === k.paket);
  const facts = [
    paket ? `<span>${giftIcon()}${esc(t("kol.paket.named", { name: paket.name }))}${price && paket.value !== null ? ` <b>${rp(paket.value)}</b>` : ""}</span>` : "",
    ...(!price ? [] : price.ask === null && price.deal === null ? [`<span class="kol-blank">${icon("wallet", { size: 16 })}${t("kol.price.empty")}</span>`] : [
      price.ask === null ? "" : `<span>${icon("wallet", { size: 16 })}${t("kol.price.ask")} <b>${rp(price.ask)}</b></span>`,
      price.deal === null ? "" : `<span>${icon("check", { size: 16 })}${t("kol.price.deal")} <b>${rp(price.deal)}</b></span>`,
      price.deal === null ? "" : `<button type="button" class="kol-paid" data-k="p:${esc(k.id)}" data-paid aria-pressed="${price.paid}">${t(price.paid ? "kol.price.paid" : "kol.price.unpaid")}</button>`,
    ]),
    price?.note ? `<span class="kol-pnote">${esc(price.note)}</span>` : "",
  ].join("");
  return `
      <div class="kol-detail" id="kol-more-${esc(k.id)}">
        <p class="kol-about">${profile}${many ? `<span>${kolPlatformIcon(k.followersOn)}${many}</span>` : ""}</p>
        ${k.note ? `<p class="kol-note">${esc(k.note)}</p>` : ""}
        ${done ? `<ol class="kol-steps" aria-hidden="true">${STEPS.map((s, i) => `<li${i < done ? ' class="is-done"' : ""}>${t(`kol.status.${s}`)}</li>`).join("")}</ol>` : ""}
        ${askHTML(k, wanted, may, state.asks.has(k.id))}
        ${postedHTML(k, may, state.links.get(k.id))}
        <div class="kol-foot">
          <div class="kol-facts">${facts}</div>
          <div class="kol-acts">
            ${own ? `<a class="btn btn-secondary btn-sm" href="${esc(own)}" target="_blank" rel="noopener noreferrer">${icon("book", { size: 15 })}${t("kol.brief.open")}</a>` : ""}
            ${may.edit ? `<button type="button" class="btn btn-secondary btn-sm" data-k="e:${esc(k.id)}" data-edit aria-label="${esc(t("kol.editName", { name: k.name }))}">${icon("edit", { size: 15 })}${t("kol.edit")}</button>` : ""}
          </div>
        </div>
      </div>`;
}

// What we ask for: what was chosen, as one button that opens the seven to
// choose from. Open, each one switches on or off by itself.
function askHTML(k, wanted, may, open) {
  const id = esc(k.id);
  const word = (d) => t(`kol.demand.${d}`);
  if (open && may.edit) return `
      <div class="kol-ask is-open" role="group" aria-label="${esc(`${t("kol.demand")} ${k.name}`)}">
        <p class="kol-ask-head"><span class="kol-label">${t("kol.demand.press")}</span><button type="button" class="kol-link" data-k="a:${id}" data-asks aria-expanded="true">${t("kol.demand.done")}</button></p>
        <div class="kol-asks">${KOL_DEMANDS.map((d) => `<button type="button" class="kol-want${k.demand[d] ? " is-on" : ""}" data-pop data-k="d:${id}:${d}" data-demand="${d}" aria-pressed="${!!k.demand[d]}">${kolDemandIcon(d)}<span>${word(d)}</span>${k.demand[d] ? `<i class="kol-tick">${icon("check", { size: 12 })}</i>` : ""}</button>`).join("")}</div>
      </div>`;
  const chosen = wanted.map((d) => `<span class="kol-want is-on">${kolDemandIcon(d)}<span>${word(d)}</span></span>`).join("");
  return `
      <div class="kol-ask">
        <span class="kol-label">${t("kol.demand")}</span>
        ${may.edit
          ? `<button type="button" class="kol-asked" data-k="a:${id}" data-asks aria-expanded="false" aria-label="${esc(t("kol.demand.pickFor", { name: k.name, list: wanted.map(word).join(", ") || t("kol.demand.none") }))}">${chosen}<span class="kol-want is-more">${icon("plus", { size: 22 })}<span>${t("kol.demand.pick")}</span></span></button>`
          : wanted.length ? `<div class="kol-asked">${chosen}</div>` : `<b>${t("kol.demand.none")}</b>`}
      </div>`;
}

// `scope`: the part that was just drawn, the whole page or the list alone.
// Posted: ticking it opens a place for the links, and Confirm saves them (owner,
// 2027-01-01: "kalau udah dimasukin link videonya baru confirm"). `draft` is
// what somebody is typing, kept here so a change elsewhere doesn't wipe it.
function postedHTML(k, may, draft) {
  const id = esc(k.id);
  const has = KOL_POSTED_ON.filter((on) => k.links[on]);
  if (!may.edit && !has.length) return "";
  const tick = may.edit
    ? `<label class="kol-tickbox"><input type="checkbox" data-k="u:${id}" data-posted${has.length || draft ? " checked" : ""} />${t("kol.up")}</label>`
    : `<span class="kol-label">${t("kol.up")}</span>`;
  if (draft && may.edit) return `
      <form class="kol-up is-open" data-post novalidate>
        ${tick}
        <p class="kol-up-lead">${t("kol.up.lead")}</p>
        ${KOL_POSTED_ON.map((on) => `
        <div class="kol-up-row">
          <label for="kol-up-${on}-${id}">${kolPlatformIcon(on, 18)}<span>${t(`kol.on.${on}`)}</span></label>
          <input class="input" id="kol-up-${on}-${id}" data-k="l:${id}:${on}" data-link="${on}" type="url" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${esc(t("kol.up.ph", { on: t(`kol.on.${on}`) }))}" value="${esc(draft[on] || "")}" />
          <p class="kol-err" data-err="kol-up-${on}-${id}" role="alert" hidden></p>
        </div>`).join("")}
        <div class="kol-up-acts">
          <button type="submit" class="btn btn-primary btn-sm" data-k="c:${id}" data-post-save${Object.values(draft).some((v) => v.trim()) ? "" : " disabled"}>${t("kol.up.confirm")}</button>
          ${has.length ? `<button type="button" class="kol-link" data-k="x:${id}" data-post-cancel>${t("common.cancel")}</button>` : ""}
        </div>
      </form>`;
  return `
      <div class="kol-up">
        ${tick}
        ${has.length ? `<div class="kol-links">${has.map((on) => `<a class="btn btn-secondary btn-sm" href="${esc(k.links[on])}" target="_blank" rel="noopener noreferrer">${kolPlatformIcon(on, 16)}${t("kol.up.watch", { on: t(`kol.on.${on}`) })}</a>`).join("")}${may.edit ? `<button type="button" class="kol-link" data-k="h:${id}" data-post-edit>${t("kol.up.change")}</button>` : ""}</div>` : ""}
      </div>`;
}

function wire(scope, root, brandId, brand, state, refresh) {
  const on = (sel, type, fn) => qsa(sel, scope).forEach((el) => el.addEventListener(type, (e) => fn(el, el.closest("[data-kol]")?.dataset.kol, e)));
  on("[data-add]", "click", (el) => openKolForm(brandId, null, el.dataset.add));
  on("[data-retry]", "click", () => { ensureBrandKol(brandId, { retry: true }); refresh(); });
  on("[data-brand-brief]", "click", () => openBrandBrief(brandId, brand));
  on("[data-pakets]", "click", () => openPakets(brandId, brand));
  on("[data-open]", "click", (el, id) => { state.pop = el.dataset.k; if (!state.open.delete(id)) state.open.add(id); refresh(); });
  // Typing brings the list up under the field when it starts far down the
  // screen: on a phone the keyboard would lie over it.
  on("[data-search]", "input", (el) => {
    state.q = el.value;
    state.typing = true;
    refresh();
    if (state.q && qs(".kol-list", root).getBoundingClientRect().top > innerHeight * 0.45) el.parentElement.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
  on("[data-everywhere]", "click", () => pick({ status: "", tier: "", paket: "" }));
  on("[data-asks]", "click", (_el, id) => { if (!state.asks.delete(id)) state.asks.add(id); refresh(); });
  // A group just added is brought into view, whatever was filtered before.
  const show = (id) => {
    Object.assign(state, { status: "", tier: "", paket: "", q: "" });
    refresh();
    qs(`#kol-room-${CSS.escape(id)}`, root)?.closest(".kol-room").scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  on("[data-kat-new]", "click", () => openKategori(brandId, null, show));
  on("[data-kat-edit]", "click", (el) => openKategori(brandId, kolKategoris(brandId).find((c) => c.id === el.dataset.katEdit)));
  const pick = (change) => { Object.assign(state, change, { swap: true }); refresh(); };
  on("[data-filter]", "click", (el) => pick({ status: el.dataset.filter }));
  on("[data-tier]", "click", (el) => pick({ tier: state.tier === el.dataset.tier ? "" : el.dataset.tier })); // a second press: everybody again
  on("[data-pick]", "change", (el) => pick({ [el.dataset.pick]: el.value }));
  on("[data-clear]", "click", () => pick({ status: "", tier: "", paket: "", q: "" }));
  const kolOf = (id) => listKols(brandId).find((k) => k.id === id);
  // The links are typed right in the row, which is opened for it.
  const askLinks = (id) => {
    if (!state.open.has(id)) { state.open.add(id); state.pop = `o:${id}`; }
    state.links.set(id, { ...kolOf(id).links, ...state.links.get(id) });
    refresh();
    const first = qs(`[data-kol="${CSS.escape(id)}"] [data-link]`, root);
    first?.focus({ preventScroll: true });
    first?.closest(".kol-up").scrollIntoView({ block: "nearest" });
  };
  on("[data-status]", "change", (el, id) => {
    const k = kolOf(id);
    // "Tayang" comes with a link: it's set once that is confirmed.
    if (el.value === "tayang" && !Object.keys(k.links).length) { el.value = k.status; askLinks(id); return; }
    state.pop = el.dataset.k;
    setKolStatus(brandId, id, el.value);
  });
  on("[data-posted]", "change", async (el, id) => {
    const k = kolOf(id);
    if (el.checked) return askLinks(id);
    if (!Object.keys(k.links).length) { state.links.delete(id); refresh(); return; }
    el.checked = true; // until it's sure
    const back = k.status === "tayang";
    if (!(await confirmDialog({ title: esc(t("kol.up.removeTitle", { name: k.name })), message: t(back ? "kol.up.removeBody.back" : "kol.up.removeBody"), confirmLabel: t("kol.up.remove"), danger: true }))) return;
    state.links.delete(id);
    updateKol(brandId, id, { links: {}, ...(back ? { status: "syuting" } : {}) });
  });
  on("[data-post-edit]", "click", (_el, id) => askLinks(id));
  on("[data-post-cancel]", "click", (_el, id) => { state.links.delete(id); refresh(); });
  on("[data-link]", "input", (el, id) => {
    const draft = state.links.get(id);
    draft[el.dataset.link] = el.value;
    qs(`[data-err="${CSS.escape(el.id)}"]`, root).hidden = true;
    qs("[data-post-save]", el.form).disabled = !Object.values(draft).some((v) => v.trim());
  });
  on("[data-post]", "submit", (el, id, e) => {
    e.preventDefault();
    const draft = state.links.get(id);
    const wrong = KOL_POSTED_ON.find((on) => draft[on]?.trim() && !postLink(on, draft[on]));
    if (wrong) return showError(el, `kol-up-${wrong}-${id}`, t("kol.up.bad", { on: t(`kol.on.${wrong}`) }));
    const links = Object.fromEntries(KOL_POSTED_ON.map((on) => [on, postLink(on, draft[on])]).filter(([, link]) => link));
    if (!Object.keys(links).length) return;
    const first = !Object.keys(kolOf(id).links).length;
    state.links.delete(id);
    state.pop = `s:${id}`;
    updateKol(brandId, id, { links, ...(first ? { status: "tayang" } : {}) });
    toast(t("kol.up.saved"));
  });
  on("[data-demand]", "click", (el, id) => { state.pop = el.dataset.k; setKolDemand(brandId, id, el.dataset.demand, el.getAttribute("aria-pressed") !== "true"); });
  on("[data-paid]", "click", (el, id) => updateKolPrice(brandId, id, { paid: el.getAttribute("aria-pressed") !== "true" }));
  on("[data-edit]", "click", (_el, id) => openKolForm(brandId, kolOf(id)));
}

const field = (id, label, control, hint = "") => `<div class="field"><label for="${id}">${t(label)}</label>${control}${hint ? `<p class="hint">${t(hint)}</p>` : ""}<p class="kol-err" data-err="${id}" role="alert" hidden></p></div>`;
const grouped = (n) => (n === null || n === undefined ? "" : formatNumber(n));
function showError(overlay, id, message) {
  qsa("[data-err]", overlay).forEach((el) => { el.hidden = el.dataset.err !== id; if (!el.hidden) el.textContent = message; });
  const el = qs(`#${id}`, overlay);
  if (el?.closest("details")) el.closest("details").open = true;
  el?.focus();
}
// Digits with thousand separators while typing.
function groupWhileTyping(input) {
  input.addEventListener("input", () => { input.value = grouped(wholeNumber(input.value)); });
}

// Add (kol = null, in group `tier` when it's pressed there) or edit. Adding
// asks for who it is; the rest is folded away, for it can wait. Someone
// without prices edits the group, the brief and the note here; the money part
// isn't drawn, so it isn't in the page either.
function openKolForm(brandId, kol, tier = "") {
  const may = kolAccess(brandId);
  if (!may.edit || (!kol && !may.manage)) return;
  const price = may.prices ? (kol ? kolPriceOf(brandId, kol.id) : { ask: null, deal: null, paid: false, note: "" }) : null;
  const pakets = kolPakets(brandId);
  const kats = kolKategoris(brandId);
  const options = (list, now) => list.map(([value, label]) => `<option value="${esc(value)}"${value === now ? " selected" : ""}>${esc(label)}</option>`).join("");
  const kategori = field("kol-tier", "kol.tier", `<select class="select" id="kol-tier">${options([["", t("kol.tier.none")], ...kats.map((c) => [c.id, c.name])], kol ? kol.tier : tier)}</select>`);
  const rest = `
      ${may.manage && pakets.length ? field("kol-paket", "kol.paket", `<select class="select" id="kol-paket">${options([["", t("kol.paket.none")], ...pakets.map((p) => [p.id, p.name])], kol?.paket || "")}</select>`) : ""}
      ${price ? `
        <div class="kol-two">
          ${field("kol-askp", "kol.f.ask", `<input class="input" id="kol-askp" inputmode="numeric" autocomplete="off" value="${grouped(price.ask)}" />`)}
          ${field("kol-deal", "kol.f.deal", `<input class="input" id="kol-deal" inputmode="numeric" autocomplete="off" value="${grouped(price.deal)}" />`)}
        </div>
        ${field("kol-pnote", "kol.f.priceNote", `<textarea class="textarea" id="kol-pnote" rows="2" maxlength="500">${esc(price.note)}</textarea>`, "kol.f.priceNote.hint")}` : ""}
      ${field("kol-brief", "kol.f.brief", `<input class="input" id="kol-brief" inputmode="url" autocomplete="off" value="${esc(kol?.brief || "")}" />`, "kol.f.brief.hint")}
      ${field("kol-note", "kol.f.note", `<textarea class="textarea" id="kol-note" rows="3" maxlength="1000">${esc(kol?.note || "")}</textarea>`, may.prices ? "kol.f.note.hint" : "")}`;
  openModal({
    title: kol ? esc(t("kol.editName", { name: kol.name })) : t("kol.add"),
    width: "min(600px,94vw)",
    bodyHTML: `
      ${may.manage ? `
        ${field("kol-name", "kol.f.name", `<input class="input" id="kol-name" maxlength="120" autocomplete="off" value="${esc(kol?.name || "")}" />`)}
        <div class="kol-two">
          ${field("kol-user", "kol.f.username", `<input class="input" id="kol-user" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${esc(t("kol.f.username.ph"))}" value="${kol?.username ? `@${esc(kol.username)}` : ""}" />`)}
          ${kategori}
          ${field("kol-foll", "kol.f.followers", `<input class="input" id="kol-foll" inputmode="numeric" autocomplete="off" value="${grouped(kol?.followers)}" />`, "kol.f.followers.hint")}
          ${field("kol-on", "kol.f.followersOn", `<select class="select" id="kol-on">${options([["", t("kol.f.followersOn.none")], ...KOL_FOLLOWERS_ON.map((x) => [x, t(`kol.on.${x}`)])], kol?.followersOn || "")}</select>`)}
        </div>` : kategori}
      ${kol ? rest : `<details class="kol-later"><summary>${t("kol.f.more")}${icon("chevronDown", { size: 16 })}</summary>${rest}</details>`}`,
    footHTML: `${kol && may.manage ? `<button type="button" class="btn btn-ghost kol-del" data-del>${t("kol.delete")}</button>` : ""}<button type="button" class="btn btn-secondary" data-cancel>${t("common.cancel")}</button><button type="button" class="btn btn-primary" data-save>${t("common.save")}</button>`,
    onMount: (overlay) => {
      const val = (id) => qs(`#${id}`, overlay)?.value ?? "";
      ["kol-foll", "kol-askp", "kol-deal"].forEach((id) => { const el = qs(`#${id}`, overlay); if (el) groupWhileTyping(el); });
      // Until somebody picks a group, the followers propose one: only while
      // its description still says how many followers belong in it.
      const pick = qs("#kol-tier", overlay);
      let picked = !!pick.value;
      pick.addEventListener("change", () => { picked = true; });
      qs("#kol-foll", overlay)?.addEventListener("input", () => {
        const id = tierFor(wholeNumber(val("kol-foll")));
        if (!picked) pick.value = kats.some((c) => c.id === id && c.desc === t(`kol.tier.${id}.sub`)) ? id : "";
      });
      qs("[data-cancel]", overlay).addEventListener("click", () => closeOverlay(overlay));
      qs("[data-save]", overlay).addEventListener("click", () => {
        if (may.manage && !val("kol-name").trim()) return showError(overlay, "kol-name", t("kol.f.name.need"));
        if (may.manage && val("kol-user").trim() && !igUsername(val("kol-user"))) return showError(overlay, "kol-user", t("kol.f.username.bad"));
        if (val("kol-brief").trim() && !briefLink(val("kol-brief"))) return showError(overlay, "kol-brief", t("kol.brief.bad"));
        const fields = { ...(may.manage ? { name: val("kol-name"), username: val("kol-user"), followers: val("kol-foll"), followersOn: val("kol-on"), ...(pakets.length ? { paket: val("kol-paket") } : {}) } : {}), tier: val("kol-tier"), brief: val("kol-brief"), note: val("kol-note") };
        const money = price ? { ask: val("kol-askp"), deal: val("kol-deal"), note: val("kol-pnote") } : null;
        if (kol) {
          updateKol(brandId, kol.id, fields);
          // Only when something about the money changed.
          if (money && (wholeNumber(money.ask) !== price.ask || wholeNumber(money.deal) !== price.deal || money.note.trim() !== price.note)) updateKolPrice(brandId, kol.id, money);
        } else {
          addKol(brandId, { ...fields, status: "belum" }, money || {});
        }
        closeOverlay(overlay);
        toast(t("kol.saved"));
      });
      qs("[data-del]", overlay)?.addEventListener("click", async () => {
        closeOverlay(overlay);
        if (!(await confirmDialog({ title: esc(t("kol.deleteTitle", { name: kol.name })), message: t("kol.deleteBody"), confirmLabel: t("kol.delete"), danger: true }))) return;
        deleteKol(brandId, kol.id);
        toast(t("kol.deleted"));
      });
    },
  });
}

// Add (kat = null) or change a group: a name, who it's for, an icon and a
// colour. The last two are already chosen, so a name alone is enough.
function openKategori(brandId, kat, after = () => {}) {
  if (!kolAccess(brandId).edit) return;
  const kats = kolKategoris(brandId);
  const now = kat || { name: "", desc: "", ...nextKategoriLook(kats) };
  const choices = (name, list, value, art) => `
    <fieldset class="kol-choose"><legend>${t(`kol.kat.${name}`)}</legend><div>${list.map((x) => `<label title="${esc(t(`kol.${name}.${x}`))}"><input type="radio" name="kol-kat-${name}" value="${x}"${x === value ? " checked" : ""} aria-label="${esc(t(`kol.${name}.${x}`))}" />${art(x)}</label>`).join("")}</div></fieldset>`;
  openModal({
    title: kat ? esc(t("kol.kat.editName", { name: kat.name })) : t("kol.kat.add"),
    width: "min(520px,94vw)",
    bodyHTML: `
      <div class="kol-kat-form" style="${kolLook(now.color)}">
        ${field("kol-kname", "kol.kat.name", `<input class="input" id="kol-kname" maxlength="40" autocomplete="off" value="${esc(now.name)}" />`)}
        ${field("kol-kdesc", "kol.kat.desc", `<textarea class="textarea" id="kol-kdesc" rows="2" maxlength="100">${esc(now.desc)}</textarea>`, "kol.kat.desc.hint")}
        ${choices("pic", KOL_PICS, now.pic, (x) => `<span class="kol-pic">${kolPic(x)}</span>`)}
        ${choices("color", KOL_COLORS, now.color, (x) => `<i style="${kolLook(x)}"></i>`)}
      </div>`,
    footHTML: `${kat ? `<button type="button" class="btn btn-ghost kol-del" data-del>${t("kol.kat.delete")}</button>` : ""}<button type="button" class="btn btn-secondary" data-cancel>${t("common.cancel")}</button><button type="button" class="btn btn-primary" data-save>${t("common.save")}</button>`,
    onMount: (overlay) => {
      const chosen = (name) => qs(`[name="kol-kat-${name}"]:checked`, overlay).value;
      qsa('[name="kol-kat-color"]', overlay).forEach((el) => el.addEventListener("change", () => { qs(".kol-kat-form", overlay).style.cssText = kolLook(el.value); }));
      const save = () => {
        const name = qs("#kol-kname", overlay).value.trim();
        if (!name) return showError(overlay, "kol-kname", t("kol.kat.name.need"));
        if (kolKategoris(brandId).some((c) => c.id !== kat?.id && c.name.toLowerCase() === name.toLowerCase())) return showError(overlay, "kol-kname", t("kol.kat.name.double", { name }));
        const id = saveKolKategori(brandId, { ...(kat ? { id: kat.id } : {}), name, desc: qs("#kol-kdesc", overlay).value.trim(), pic: chosen("pic"), color: chosen("color") });
        closeOverlay(overlay);
        toast(t(kat ? "kol.saved" : "kol.kat.added"));
        after(id);
      };
      qs("[data-cancel]", overlay).addEventListener("click", () => closeOverlay(overlay));
      qs("[data-save]", overlay).addEventListener("click", save);
      qs("#kol-kname", overlay).addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); save(); } });
      qs("[data-del]", overlay)?.addEventListener("click", async () => {
        closeOverlay(overlay);
        const n = filterKols(listKols(brandId), { tier: kat.id }).length;
        if (!(await confirmDialog({ title: esc(t("kol.kat.deleteTitle", { name: kat.name })), message: t(n ? "kol.kat.deleteBody" : "kol.kat.deleteEmpty", { n }), confirmLabel: t("kol.kat.delete"), danger: true }))) return;
        deleteKolKategori(brandId, kat.id);
        toast(t("kol.kat.deleted"));
      });
    },
  });
}

function openBrandBrief(brandId, brand) {
  openModal({
    title: esc(t("kol.brief.title", { brand: brand.name })),
    bodyHTML: field("kol-bb", "kol.brief.label", `<input class="input" id="kol-bb" inputmode="url" autocomplete="off" value="${esc(kolBrandBrief(brandId))}" />`, "kol.brief.hint"),
    footHTML: `<button type="button" class="btn btn-secondary" data-cancel>${t("common.cancel")}</button><button type="button" class="btn btn-primary" data-save>${t("common.save")}</button>`,
    onMount: (overlay) => {
      qs("[data-cancel]", overlay).addEventListener("click", () => closeOverlay(overlay));
      qs("[data-save]", overlay).addEventListener("click", () => {
        const v = qs("#kol-bb", overlay).value;
        if (v.trim() && !briefLink(v)) return showError(overlay, "kol-bb", t("kol.brief.bad"));
        setKolBrandBrief(brandId, v);
        closeOverlay(overlay);
        toast(t("kol.saved"));
      });
    },
  });
}

// The brand's packages: a name and a value each, as many rows as it has.
function openPakets(brandId, brand) {
  if (!kolAccess(brandId).manage) return;
  const kols = listKols(brandId);
  const rowHTML = (p = {}) => `
    <div class="kol-paket" data-id="${esc(p.id || "")}">
      <input class="input" data-name maxlength="60" autocomplete="off" aria-label="${esc(t("kol.paket.name"))}" value="${esc(p.name || "")}" />
      <input class="input" data-value inputmode="numeric" autocomplete="off" aria-label="${esc(t("kol.paket.value"))}" value="${grouped(p.value)}" />
      <button type="button" class="icon-btn" data-remove aria-label="${esc(t("kol.paket.remove", { name: p.name || t("kol.paket") }))}">${icon("x", { size: 16 })}</button>
    </div>`;
  const now = kolPakets(brandId);
  openModal({
    title: esc(t("kol.paket.title", { brand: brand.name })),
    width: "min(560px,94vw)",
    bodyHTML: `
      <p class="kol-paket-lead">${t("kol.paket.lead")}</p>
      <div class="kol-paket kol-paket-head" aria-hidden="true"><span>${t("kol.paket.name")}</span><span>${t("kol.paket.value")}</span></div>
      <div data-rows>${(now.length ? now : [{}]).map(rowHTML).join("")}</div>
      <p class="kol-err" data-err="paket" role="alert" hidden></p>
      <button type="button" class="kol-link" data-more-paket>${t("kol.paket.more")}</button>`,
    footHTML: `<button type="button" class="btn btn-secondary" data-cancel>${t("common.cancel")}</button><button type="button" class="btn btn-primary" data-save>${t("common.save")}</button>`,
    onMount: (overlay) => {
      const rows = qs("[data-rows]", overlay);
      const more = qs("[data-more-paket]", overlay);
      const list = () => qsa(".kol-paket", rows);
      const say = (message) => { const el = qs('[data-err="paket"]', overlay); el.hidden = !message; el.textContent = message; };
      const wireRow = (row) => {
        groupWhileTyping(qs("[data-value]", row));
        qs("[data-remove]", row).addEventListener("click", () => {
          const n = row.dataset.id ? kols.filter((k) => k.paket === row.dataset.id).length : 0;
          if (n) return say(t("kol.paket.used", { name: now.find((p) => p.id === row.dataset.id)?.name || "", n }));
          say("");
          row.remove();
          more.hidden = list().length >= KOL_PAKET_MAX;
        });
      };
      list().forEach(wireRow);
      more.addEventListener("click", () => {
        rows.insertAdjacentHTML("beforeend", rowHTML());
        const row = list().at(-1);
        wireRow(row);
        qs("[data-name]", row).focus();
        more.hidden = list().length >= KOL_PAKET_MAX;
      });
      qs("[data-cancel]", overlay).addEventListener("click", () => closeOverlay(overlay));
      qs("[data-save]", overlay).addEventListener("click", () => {
        const typed = list().map((row) => ({ row, id: row.dataset.id, name: qs("[data-name]", row).value.trim(), value: qs("[data-value]", row).value })).filter((p) => p.id || p.name || p.value);
        const blank = typed.find((p) => !p.name);
        if (blank) { say(t("kol.paket.needName")); qs("[data-name]", blank.row).focus(); return; }
        setKolPakets(brandId, typed.map(({ id, name, value }) => ({ id, name, value })));
        closeOverlay(overlay);
        toast(t("kol.saved"));
      });
    },
  });
}
