// KOL — Wepeka's own page for the brands it runs (#/brand/:id/kol, owner
// 2027-01-01). One list per brand, in the brand's own groups: who, their
// Instagram (a click opens the profile), where they stand, their package, what
// we ask of them as buttons, the brief, and — for admins only — what they
// cost. The page is about the brand that's open and no other (owner, same day:
// "di Pinter Mandarin sendiri, di Quatro Kids Club sendiri"); the switcher in
// the topbar goes to another one. Who may open it, edit it and see money is
// js/kol.js; the docs are js/store.js ("KOL").
//
// How it looks (owner, same day, after seeing pictures and patterns in it:
// "rame banget, pusing liatnya … fokus ke teksnya aja sama icon-nya"): a deep
// colour per group with its name, short dark rows, small icons. No big
// pictures, nothing that moves by itself (css/campaign.css "KOL").
//
// What to press (owner, same day: "sesimpel mungkin, jadi orang bisa tahu
// harus klik yang mana meskipun belum pernah pakai app-nya"): every button
// says what it does in words and what was chosen is all that shows.
//
// A list, not cards (owner, same day: "list kecil-kecil pendek-pendek …
// dibuka baru dia kebuka … bisa di-close … bisa di-search juga namanya"): one
// short row per KOL, its status to change right there; pressing the row opens
// the rest under it, pressing it again closes it. A KOL can be in several
// groups (owner, 2027-01-02) and then has a row in each, so what's open or
// being typed is kept per row (`at`), not per KOL.
//
// Contacting somebody (owner, 2027-01-02: "link WA juga, jadi bisa langsung
// kontak, atau link DM … sudah jadi DM-nya"): Hubungi on every row opens the
// message, written and filled in, with WhatsApp and the DM under it. A person
// presses send in their own app; nothing here sends anything.
import { getBrand, isOwnBrand, kolOkMine, setKolOk, setKolClient, onChange, kolAccess, ensureBrandKol, kolState, listKols, kolPriceOf, kolBrandBrief, kolPakets, kolPesan, kolKategoris, saveKolKategori, deleteKolKategori, addKol, updateKol, setKolStatus, setKolDemand, updateKolPrice, setKolBrandBrief, setKolPesan, setKolPakets, deleteKol } from "../store.js";
import { KOL_OK, kolClients, KOL_STATUSES, KOL_DEMANDS, KOL_FOLLOWERS_ON, KOL_POSTED_ON, postLink, KOL_PAKET_MAX, KOL_PICS, KOL_COLORS, KOL_KATEGORI_MAX, NO_KATEGORI, nextKategoriLook, KOL_CONFIRMED, kolContacted, KOL_NAME_ON, KOL_PESAN_MAX, KOL_BRIEF_MAX, tierFor, groupKols, filterKols, kolSummary, kolNameOn, topFollowers, shortCount, followerNumber, profileLink, waNumber, waLink, dmLink, fillPesan, openSlots, callName, briefLink, wholeNumber } from "../kol.js";
import { kolPic, kolLook, kolDemandIcon, kolPlatformIcon, giftIcon, waIcon } from "../kol-art.js";
import { appIconSVG } from "../app-icons.js";
import { backLinkHTML } from "../back-link.js";
import { icon } from "../icons.js";
import { openModal, closeOverlay, confirmDialog } from "../modals.js";
import { toast, formatNumber, qs, qsa, escapeHtml as esc, loadingHTML } from "../dom.js";
import { t, getLang } from "../i18n.js";

const rp = (n) => `Rp ${formatNumber(n)}`;
const ownLook = kolLook("kol"); // the page itself, and a list without groups
// The road to a post: how many of its steps a status has behind it.
const STEPS = ["dihubungi", "nego", "confirm", "syuting", "tayang"];
// "330K", "14,5K", "7,6 jt": short in the row, in full where it's opened.
const short = (n) => { const [x, unit] = shortCount(n); return unit ? t(`kol.short.${unit}`, { n: formatNumber(x) }) : formatNumber(x); };
const KOL_ON = (k) => KOL_FOLLOWERS_ON.filter((on) => kolNameOn(k, on) || k.reach[on] !== undefined);
const initials = (name) => { const w = name.trim().split(/\s+/); return ((w[0]?.[0] || "") + (w.length > 1 ? w.at(-1)[0] : "")).toUpperCase(); };
// A name people type can be long: the longer its longest word, the smaller.
const nameSize = (name) => { const n = Math.max(...name.split(/\s+/).map((w) => w.length), name.length / 2.4); return n > 13 ? " is-small" : n > 8 ? " is-medium" : ""; };

export function render(root, { brandId }) {
  if (!getBrand(brandId)) {
    location.hash = "#/";
    return () => {};
  }
  const state = { status: "", tier: "", paket: "", q: "", dead: false, html: null, pop: "", swap: false, open: new Set(), asks: new Set(), links: new Map() };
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
    <div class="kol${may.client ? " is-client" : ""}">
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
  // What was just pressed answers, and a new selection slides in.
  if (state.pop) qs(`[data-k="${CSS.escape(state.pop)}"]`, root)?.closest("[data-pop]")?.classList.add("is-pop");
  if (state.swap) qs(".kol-rooms", root)?.classList.add("is-swap");
  state.pop = "";
  state.swap = false;
}

const paketButton = (may) => (may.manage ? `<button type="button" class="kol-link" data-k="pakets" data-pakets>${t("kol.paket.set")}</button>` : "");

function headHTML(brandId, brand, kols, kats, may, state, load) {
  const ready = load === "ready";
  const sum = ready && kols.length ? kolSummary(kols, may.prices ? (id) => kolPriceOf(brandId, id) : null) : null;
  const brief = ready ? kolBrandBrief(brandId) : {};
  const briefed = brief.text || brief.link;
  const acts = !ready ? "" : `
          ${may.manage ? `<button type="button" class="lh-cta" data-k="add" data-add>${t("kol.add")}<span class="lh-cta-dot">${icon("plus", { size: 18 })}</span></button>` : ""}
          ${briefed || may.edit ? `<button type="button" class="kol-link" data-k="brandbrief" data-brand-brief>${icon("book", { size: 16 })}${t(briefed ? "kol.brief.brand" : "kol.brief.set")}</button>` : ""}
          ${may.edit ? `<button type="button" class="kol-link" data-k="pesan" data-pesan>${icon("send", { size: 16 })}${t("kol.pesan.set")}</button>` : ""}
          ${isOwnBrand(brand) && kols.length ? `<button type="button" class="kol-link" data-k="klien" data-klien>${icon("users", { size: 16 })}${t(brand.kolKlien ? "kol.client.on" : "kol.client.open")}</button>` : ""}
          ${kols.length ? "" : paketButton(may)}`.trim();
  return `
    <section class="kol-hero" style="${ownLook}">
      <div class="kol-hero-main">
        <h1>${t("kol.title")}</h1>
        <p class="kol-hero-brand">${esc(brand.name)}</p>
        ${acts ? `<div class="kol-hero-acts">${acts}</div>` : ""}
        ${ready && may.client && kols.length ? `<p class="kol-hero-tip">${t("kol.ok.tip")}</p>` : ""}
      </div>
      ${sum ? sumHTML({ ...sum, ...Object.fromEntries(KOL_OK.map((side) => [side, kols.filter((k) => k.ok[side]).length])) }, may) : ""}
    </section>
    ${ready && kols.length ? kategoriHTML(kols, kats, may, state) : ""}`;
}

// How far the brand is: who has been spoken to, and what came of it.
function sumHTML(sum, may) {
  const count = (n, word) => `<li><b>${formatNumber(n)}</b> ${t(word)}</li>`;
  const main = may.client ? sum.klien : sum.contacted;
  return `
      <div class="kol-sum">
        <p class="kol-sum-main"><b>${t("kol.sum.contacted", { n: main, total: sum.total })}</b> ${t(may.client ? "kol.sum.ok.mine" : "kol.sum.contacted.word")}</p>
        <span class="kol-sum-bar" aria-hidden="true"><i style="width:${Math.round((main / sum.total) * 100)}%"></i></span>
        <ul>${count(sum.total - sum.contacted, "kol.sum.todo")}${count(sum.confirmed, "kol.sum.confirmed")}${count(sum.live, "kol.sum.live")}</ul>
        ${may.client ? "" : `<ul class="kol-sum-ok">${count(sum.klien, "kol.sum.ok.klien")}${count(sum.wepeka, "kol.sum.ok.wepeka")}</ul>`}
        ${may.prices && sum.dealCount ? `<p class="kol-sum-money">${t("kol.sum.deal")} <b>${rp(sum.deal)}</b>${sum.paid ? `<br>${t("kol.sum.paid")} <b>${rp(sum.paid)}</b>` : ""}</p>` : ""}
      </div>`;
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
  const title = kat ? `<h2 id="kol-room-${esc(kat.id)}">${esc(name)} <small>${kols.length}</small></h2>${desc ? `<p>${esc(desc)}</p>` : ""}` : "";
  const edit = kat && !none && may.edit && !ctx.state.q.trim() ? `<button type="button" class="kol-room-edit" data-k="ke:${esc(kat.id)}" data-kat-edit="${esc(kat.id)}" aria-label="${esc(t("kol.kat.editName", { name }))}">${icon("edit", { size: 15 })}${t("kol.kat.edit")}</button>` : "";
  if (!kols.length) return `
      <section class="kol-room is-empty" style="${look}" aria-labelledby="kol-room-${esc(kat.id)}">
        <div class="kol-room-words">${title}${desc ? "" : `<p>${t("kol.tier.empty")}</p>`}</div>
        <div class="kol-room-acts">${may.manage ? `<button type="button" class="kol-room-edit" data-k="ka:${esc(kat.id)}" data-add="${esc(kat.id)}">${icon("plus", { size: 15 })}${t("kol.kat.addKol")}</button>` : ""}${edit}</div>
      </section>`;
  return `
      <section class="kol-room${kat ? "" : " is-plain"}" style="${look}"${kat ? ` aria-labelledby="kol-room-${esc(kat.id)}"` : ""}>
        ${kat ? `<div class="kol-room-side"><header class="kol-room-head${nameSize(name)}">
          <div>${title}</div>
          ${edit}
        </header></div>` : ""}
        <ul class="kol-cards">${kols.map((k) => cardHTML(k, { ...ctx, look, at: kat ? `${k.id}@${kat.id}` : k.id })).join("")}</ul>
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
  const id = esc(ctx.at);
  const open = state.open.has(ctx.at);
  return `
    <li class="kol-card st-${k.status || "none"}${open ? " is-open" : ""}" style="${look}" data-kol="${esc(k.id)}" data-at="${id}" data-pop>
      <div class="kol-row">
        <span class="kol-face" aria-hidden="true">${esc(initials(k.name))}</span>
        <h3><button type="button" class="kol-open" data-k="o:${id}" data-open aria-expanded="${open}"${open ? ` aria-controls="kol-more-${id}"` : ""}>${esc(k.name)}</button></h3>
        <div class="kol-reach">${reachHTML(k)}</div>
        ${may.client ? okHTML(k, ctx, "klien", "kol-ok-main") : `<div class="kol-oks" role="group" aria-label="${esc(t("kol.ok.name", { name: k.name }))}">${KOL_OK.map((side) => okHTML(k, ctx, side)).join("")}</div>`}
        ${may.client ? "" : may.edit ? `<button type="button" class="kol-chat" data-k="m:${id}" data-chat aria-label="${esc(t("kol.chat.name", { name: k.name }))}">${icon("send", { size: 15 })}<span>${t("kol.chat")}</span></button>` : "<span></span>"}
        <div class="kol-status" data-pop>${may.edit
          ? `<span aria-hidden="true">${t(`kol.status.${k.status || "none"}`)}</span><select data-k="s:${id}" data-status aria-label="${esc(`${t("kol.status")} ${k.name}`)}">${k.status ? "" : `<option value="" selected>${t("kol.status.none")}</option>`}${KOL_STATUSES.map((s) => `<option value="${s}"${s === k.status ? " selected" : ""}>${t(`kol.status.${s}`)}</option>`).join("")}</select>${icon("chevronDown", { size: 15 })}`
          : `<span>${t(`kol.status.${k.status || "none"}`)}</span>`}</div>
        <span class="kol-turn" aria-hidden="true"><span>${t(open ? "kol.close" : "kol.open")}</span>${icon("chevronDown", { size: 17 })}</span>
      </div>
      ${open ? detailHTML(k, ctx) : ""}
    </li>`;
}

// A yes: a box to tick for whoever may, its state in words for the rest. In
// the opened row it also says who gave it and when.
function okHTML(k, { brandId, may, at }, side, look = "") {
  const tick = k.ok[side];
  const mine = kolOkMine(brandId, side, tick);
  const word = t(look === "kol-ok-main" ? "kol.ok.agree" : may.client && side === "klien" ? "kol.ok.you" : `kol.ok.${side}`);
  const big = look === "kol-ok-big";
  const noted = side === "klien" && tick && getBrand(brandId).members?.[tick.by]?.klien !== true;
  const who = !big ? "" : `<small>${esc(tick ? t(noted ? "kol.ok.noted" : "kol.ok.by", { name: tick.name || word, date: okDate(tick.at) }) : t("kol.ok.notYet"))}</small>`;
  const body = `<i aria-hidden="true">${tick ? icon("check", { size: big ? 16 : 13 }) : ""}</i><span>${word}${who}</span>`;
  const cls = `kol-ok${look ? ` ${look}` : ""}${tick ? " is-on" : ""}`;
  const say = t(side === "klien" ? "kol.ok.say.klien" : "kol.ok.say.wepeka", { name: k.name });
  return mine
    ? `<button type="button" class="${cls}" data-pop data-k="${side}${big ? "+" : ""}:${esc(at)}" data-ok="${side}" aria-pressed="${!!tick}" aria-label="${esc(say)}">${body}</button>`
    : `<span class="${cls}" title="${esc(`${say}: ${tick ? tick.name || "✓" : t("kol.ok.notYet")}`)}">${body}<span class="sr-only">${tick ? "" : t("kol.ok.notYet")}</span></span>`;
}
const okDate = (at) => new Date(at).toLocaleDateString(getLang() === "id" ? "id-ID" : "en-GB", { day: "numeric", month: "short" });

// Every platform they're on: its mark, the followers in short ("330K"), and a
// press opens the profile there.
function reachHTML(k) {
  const one = (on) => {
    const n = k.reach[on], name = kolNameOn(k, on);
    const words = `${kolPlatformIcon(on)}<span>${n === undefined ? t("kol.profile") : short(n)}</span>`;
    const say = [name ? t("kol.openProfile", { name, on: t(`kol.on.${on}`) }) : "", n === undefined ? "" : t("kol.followersOn", { n: formatNumber(n), on: t(`kol.on.${on}`) })].filter(Boolean).join(", ");
    return name ? `<a href="${esc(profileLink(on, name))}" target="_blank" rel="noopener noreferrer" title="${esc(say)}" aria-label="${esc(say)}">${words}</a>` : `<span title="${esc(say)}">${words}</span>`;
  };
  const all = KOL_ON(k).map(one);
  if (k.followers !== null) all.push(`<span title="${esc(t("kol.followers", { n: formatNumber(k.followers) }))}">${icon("users", { size: 15 })}<span>${short(k.followers)}</span></span>`);
  return all.join("") || `<span class="kol-blank">${t("kol.noUsername")}</span>`;
}

function detailHTML(k, ctx) {
  const { brandId, brief, may, pakets, state, at } = ctx;
  const price = may.prices ? kolPriceOf(brandId, k.id) : null;
  const wanted = KOL_DEMANDS.filter((d) => k.demand[d]);
  const done = STEPS.indexOf(k.status) + 1;
  // What they get: by name for the team, with its worth for admins.
  const paket = pakets.find((p) => p.id === k.paket);
  const facts = [
    paket ? `<span>${giftIcon()}${esc(t("kol.paket.named", { name: paket.name }))}${price && paket.value !== null ? ` <b>${rp(paket.value)}</b>` : ""}</span>` : "",
    k.wa && !may.client ? `<span>${waIcon(15)}+${esc(k.wa)}</span>` : "",
    ...(!price ? [] : price.ask === null && price.deal === null ? [`<span class="kol-blank">${icon("wallet", { size: 16 })}${t("kol.price.empty")}</span>`] : [
      price.ask === null ? "" : `<span>${icon("wallet", { size: 16 })}${t("kol.price.ask")} <b>${rp(price.ask)}</b></span>`,
      price.deal === null ? "" : `<span>${icon("check", { size: 16 })}${t("kol.price.deal")} <b>${rp(price.deal)}</b></span>`,
      price.deal === null ? "" : `<button type="button" class="kol-paid" data-k="p:${esc(at)}" data-paid aria-pressed="${price.paid}">${t(price.paid ? "kol.price.paid" : "kol.price.unpaid")}</button>`,
    ]),
    price?.note ? `<span class="kol-pnote">${esc(price.note)}</span>` : "",
  ].join("");
  return `
      <div class="kol-detail" id="kol-more-${esc(at)}">
        ${KOL_ON(k).length ? `<ul class="kol-about">${KOL_ON(k).map((on) => { const name = kolNameOn(k, on), n = k.reach[on]; return `<li>${kolPlatformIcon(on)}${name ? `<a href="${esc(profileLink(on, name))}" target="_blank" rel="noopener noreferrer">@${esc(name)}</a>` : t(`kol.on.${on}`)}${n === undefined ? "" : ` <span>${t("kol.followers", { n: formatNumber(n) })}</span>`}</li>`; }).join("")}</ul>` : ""}
        ${may.edit ? `<button type="button" class="btn btn-primary kol-chat-wide" data-k="w:${esc(at)}" data-chat>${icon("send", { size: 16 })}${t("kol.chat")}</button>` : ""}
        ${k.note ? `<p class="kol-note">${esc(k.note)}</p>` : ""}
        <div class="kol-yes" role="group" aria-label="${esc(t("kol.ok.name", { name: k.name }))}"><span class="kol-label">${t("kol.ok")}</span><div>${KOL_OK.map((side) => okHTML(k, ctx, side, "kol-ok-big")).join("")}</div></div>
        ${done ? `<ol class="kol-steps" aria-hidden="true">${STEPS.map((s, i) => `<li${i < done ? ' class="is-done"' : ""}>${t(`kol.status.${s}`)}</li>`).join("")}</ol>` : ""}
        ${askHTML(k, wanted, may, state.asks.has(at), at)}
        ${postedHTML(k, may, state.links.get(at), at)}
        <div class="kol-foot">
          <div class="kol-facts">${facts}</div>
          <div class="kol-acts">
            ${k.brief ? `<a class="btn btn-secondary btn-sm" href="${esc(k.brief)}" target="_blank" rel="noopener noreferrer">${icon("book", { size: 15 })}${t("kol.brief.open")}</a>`
              : brief.text || brief.link ? `<button type="button" class="btn btn-secondary btn-sm" data-k="b:${esc(at)}" data-brand-brief>${icon("book", { size: 15 })}${t("kol.brief.open")}</button>` : ""}
            ${may.manage ? `<button type="button" class="btn btn-secondary btn-sm kol-gone" data-del-kol aria-label="${esc(t("kol.deleteName", { name: k.name }))}">${icon("trash", { size: 15 })}${t("kol.delete")}</button>` : ""}
            ${may.edit ? `<button type="button" class="btn btn-secondary btn-sm" data-k="e:${esc(at)}" data-edit aria-label="${esc(t("kol.editName", { name: k.name }))}">${icon("edit", { size: 15 })}${t("kol.edit")}</button>` : ""}
          </div>
        </div>
      </div>`;
}

// What we ask for: what was chosen, as one button that opens the seven to
// choose from. Open, each one switches on or off by itself.
function askHTML(k, wanted, may, open, at) {
  const id = esc(at);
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
function postedHTML(k, may, draft, at) {
  const id = esc(at);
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
  const on = (sel, type, fn) => qsa(sel, scope).forEach((el) => el.addEventListener(type, (e) => fn(el, el.closest("[data-kol]")?.dataset.kol, e, el.closest("[data-at]")?.dataset.at)));
  on("[data-add]", "click", (el) => openKolForm(brandId, null, el.dataset.add));
  on("[data-retry]", "click", () => { ensureBrandKol(brandId, { retry: true }); refresh(); });
  on("[data-brand-brief]", "click", () => openBrandBrief(brandId, brand));
  on("[data-pakets]", "click", () => openPakets(brandId, brand));
  on("[data-pesan]", "click", () => openPesan(brandId, brand));
  on("[data-klien]", "click", () => openToClient(brandId, brand));
  on("[data-ok]", "click", (el, id) => { state.pop = el.dataset.k; setKolOk(brandId, id, el.dataset.ok, el.getAttribute("aria-pressed") !== "true"); });
  on("[data-chat]", "click", (_el, id) => openChat(brandId, brand, kolOf(id)));
  on("[data-open]", "click", (el, _id, _e, at) => { state.pop = el.dataset.k; if (!state.open.delete(at)) state.open.add(at); refresh(); });
  // Typing brings the list up under the field when it starts far down the
  // screen: on a phone the keyboard would lie over it.
  on("[data-search]", "input", (el) => {
    state.q = el.value;
    state.typing = true;
    refresh();
    if (state.q && qs(".kol-list", root).getBoundingClientRect().top > innerHeight * 0.45) el.parentElement.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });
  on("[data-everywhere]", "click", () => pick({ status: "", tier: "", paket: "" }));
  on("[data-asks]", "click", (_el, _id, _e, at) => { if (!state.asks.delete(at)) state.asks.add(at); refresh(); });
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
  const askLinks = (id, at) => {
    if (!state.open.has(at)) { state.open.add(at); state.pop = `o:${at}`; }
    state.links.set(at, { ...kolOf(id).links, ...state.links.get(at) });
    refresh();
    const first = qs(`[data-at="${CSS.escape(at)}"] [data-link]`, root);
    first?.focus({ preventScroll: true });
    first?.closest(".kol-up").scrollIntoView({ block: "nearest" });
  };
  // Somebody the brand doesn't want. It asks first: what's known about them
  // goes too. The keyboard carries on at the next one.
  on("[data-del-kol]", "click", async (el, id) => {
    const row = el.closest("[data-kol]");
    const next = (row.nextElementSibling || row.previousElementSibling)?.dataset.at;
    if (!(await confirmDialog({ title: esc(t("kol.deleteTitle", { name: kolOf(id).name })), message: t("kol.deleteBody"), confirmLabel: t("kol.delete"), cancelLabel: t("kol.deleteNo"), danger: true }))) return;
    [state.open, state.asks, state.links].forEach((kept) => [...kept.keys()].forEach((at) => { if (at.split("@")[0] === id) kept.delete(at); }));
    deleteKol(brandId, id);
    refresh();
    (next ? qs(`[data-at="${CSS.escape(next)}"] [data-open]`, root) : null)?.focus({ preventScroll: true });
    toast(t("kol.deleted"));
  });
  on("[data-status]", "change", (el, id, _e, at) => {
    const k = kolOf(id);
    // "Tayang" comes with a link: it's set once that is confirmed.
    if (el.value === "tayang" && !Object.keys(k.links).length) { el.value = k.status; askLinks(id, at); return; }
    state.pop = el.dataset.k;
    setKolStatus(brandId, id, el.value);
  });
  on("[data-posted]", "change", async (el, id, _e, at) => {
    const k = kolOf(id);
    if (el.checked) return askLinks(id, at);
    if (!Object.keys(k.links).length) { state.links.delete(at); refresh(); return; }
    el.checked = true; // until it's sure
    const back = k.status === "tayang";
    if (!(await confirmDialog({ title: esc(t("kol.up.removeTitle", { name: k.name })), message: t(back ? "kol.up.removeBody.back" : "kol.up.removeBody"), confirmLabel: t("kol.up.remove"), danger: true }))) return;
    state.links.delete(at);
    updateKol(brandId, id, { links: {}, ...(back ? { status: "syuting" } : {}) });
  });
  on("[data-post-edit]", "click", (_el, id, _e, at) => askLinks(id, at));
  on("[data-post-cancel]", "click", (_el, _id, _e, at) => { state.links.delete(at); refresh(); });
  on("[data-link]", "input", (el, _id, _e, at) => {
    const draft = state.links.get(at);
    draft[el.dataset.link] = el.value;
    qs(`[data-err="${CSS.escape(el.id)}"]`, root).hidden = true;
    qs("[data-post-save]", el.form).disabled = !Object.values(draft).some((v) => v.trim());
  });
  on("[data-post]", "submit", (el, id, e, at) => {
    e.preventDefault();
    const draft = state.links.get(at);
    const wrong = KOL_POSTED_ON.find((on) => draft[on]?.trim() && !postLink(on, draft[on]));
    if (wrong) return showError(el, `kol-up-${wrong}-${at}`, t("kol.up.bad", { on: t(`kol.on.${wrong}`) }));
    const links = Object.fromEntries(KOL_POSTED_ON.map((on) => [on, postLink(on, draft[on])]).filter(([, link]) => link));
    if (!Object.keys(links).length) return;
    const first = !Object.keys(kolOf(id).links).length;
    state.links.delete(at);
    state.pop = `s:${at}`;
    updateKol(brandId, id, { links, ...(first ? { status: "tayang" } : {}) });
    toast(t("kol.up.saved"));
  });
  on("[data-demand]", "click", (el, id) => { state.pop = el.dataset.k; setKolDemand(brandId, id, el.dataset.demand, el.getAttribute("aria-pressed") !== "true"); });
  on("[data-paid]", "click", (el, id) => updateKolPrice(brandId, id, { paid: el.getAttribute("aria-pressed") !== "true" }));
  // Somebody given other groups moves to other rows: the first one is open.
  on("[data-edit]", "click", (_el, id, _e, at) => openKolForm(brandId, kolOf(id), "", () => {
    const { tiers } = kolOf(id), rows = tiers.length ? tiers.map((x) => `${id}@${x}`) : kolKategoris(brandId).length ? [`${id}@none`, id] : [id];
    if (rows.includes(at)) return;
    state.open.delete(at);
    rows.slice(0, tiers.length ? 1 : 2).forEach((x) => state.open.add(x));
    refresh();
  }));
}

const field = (id, label, control, hint = "") => `<div class="field"><label for="${id}">${t(label)}</label>${control}${hint ? `<p class="hint">${t(hint)}</p>` : ""}<p class="kol-err" data-err="${id}" role="alert" hidden></p></div>`;
const grouped = (n) => (n === null || n === undefined ? "" : formatNumber(n));
function showError(overlay, id, message) {
  qsa("[data-err]", overlay).forEach((el) => { el.hidden = el.dataset.err !== id; if (!el.hidden) el.textContent = message; });
  const el = qs(`#${CSS.escape(id)}`, overlay);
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
function openKolForm(brandId, kol, tier = "", after = () => {}) {
  const may = kolAccess(brandId);
  if (!may.edit || (!kol && !may.manage)) return;
  const price = may.prices ? (kol ? kolPriceOf(brandId, kol.id) : { ask: null, deal: null, paid: false, note: "" }) : null;
  const pakets = kolPakets(brandId);
  const kats = kolKategoris(brandId);
  const options = (list, now) => list.map(([value, label]) => `<option value="${esc(value)}"${value === now ? " selected" : ""}>${esc(label)}</option>`).join("");
  const on = kol ? kol.tiers : [tier];
  const kategori = kats.length ? `
      <fieldset class="kol-in"><legend>${t("kol.tier")}</legend>
        <div>${kats.map((c) => `<label style="${kolLook(c.color)}"><input type="checkbox" name="kol-tier" value="${esc(c.id)}"${on.includes(c.id) ? " checked" : ""} /><span class="kol-pic">${kolPic(c.pic)}</span>${esc(c.name)}</label>`).join("")}</div>
        <p class="hint">${t("kol.tier.many")}</p>
      </fieldset>` : "";
  const wa = field("kol-wa", "kol.f.wa", `<input class="input" id="kol-wa" type="tel" inputmode="tel" autocomplete="off" placeholder="${esc(t("kol.f.wa.ph"))}" value="${kol?.wa ? `+${esc(kol.wa)}` : ""}" />`);
  // Who they are on each platform, and how many follow them there.
  const accounts = may.manage ? `
      <fieldset class="kol-accounts"><legend>${t("kol.f.accounts")}</legend>
        ${KOL_FOLLOWERS_ON.map((x) => `
        <div class="kol-account">
          <span>${kolPlatformIcon(x, 18)}${t(`kol.on.${x}`)}</span>
          <input class="input" id="kol-u-${x}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="${esc(t("kol.f.account.of", { on: t(`kol.on.${x}`) }))}" placeholder="${esc(t("kol.f.account.ph"))}" value="${kol && kolNameOn(kol, x) ? `@${esc(kolNameOn(kol, x))}` : ""}" />
          <input class="input" id="kol-n-${x}" autocomplete="off" aria-label="${esc(t("kol.f.followers.of", { on: t(`kol.on.${x}`) }))}" placeholder="${esc(t("kol.f.followers"))}" value="${grouped(kol?.reach[x])}" />
          <p class="kol-err" data-err="kol-u-${x}" role="alert" hidden></p>
        </div>`).join("")}
        <p class="hint">${t("kol.f.accounts.hint")}</p>
      </fieldset>` : "";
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
        ${accounts}` : ""}
      ${kategori}${wa}
      ${kol ? rest : `<details class="kol-later"><summary>${t("kol.f.more")}${icon("chevronDown", { size: 16 })}</summary>${rest}</details>`}`,
    footHTML: `<button type="button" class="btn btn-secondary" data-cancel>${t("common.cancel")}</button><button type="button" class="btn btn-primary" data-save>${t("common.save")}</button>`,
    onMount: (overlay) => {
      const val = (id) => qs(`#${id}`, overlay)?.value ?? "";
      ["kol-askp", "kol-deal"].forEach((id) => { const el = qs(`#${id}`, overlay); if (el) groupWhileTyping(el); });
      // Until somebody picks a group, the followers propose one: only while
      // its description still says how many followers belong in it.
      const picks = qsa('[name="kol-tier"]', overlay);
      let picked = picks.some((el) => el.checked);
      picks.forEach((el) => el.addEventListener("change", () => { picked = true; }));
      const reach = () => Object.fromEntries(KOL_FOLLOWERS_ON.map((x) => [x, followerNumber(val(`kol-n-${x}`))]).filter(([, n]) => n !== null));
      KOL_FOLLOWERS_ON.forEach((x) => {
        const el = qs(`#kol-n-${x}`, overlay);
        el?.addEventListener("input", () => {
          const id = tierFor(topFollowers({ reach: reach() }));
          if (!picked) picks.forEach((c) => { c.checked = c.value === id && kats.some((k) => k.id === id && k.desc === t(`kol.tier.${id}.sub`)); });
        });
        // "330K" becomes the whole number once they move on.
        el?.addEventListener("change", () => { el.value = grouped(followerNumber(el.value)); });
      });
      qs("[data-cancel]", overlay).addEventListener("click", () => closeOverlay(overlay));
      qs("[data-save]", overlay).addEventListener("click", () => {
        if (may.manage && !val("kol-name").trim()) return showError(overlay, "kol-name", t("kol.f.name.need"));
        const names = Object.fromEntries(KOL_FOLLOWERS_ON.map((x) => [x, val(`kol-u-${x}`).trim()]));
        const wrong = KOL_FOLLOWERS_ON.find((x) => names[x] && !KOL_NAME_ON[x](names[x]));
        if (wrong) return showError(overlay, `kol-u-${wrong}`, t("kol.f.account.bad", { on: t(`kol.on.${wrong}`) }));
        if (val("kol-wa").trim() && !waNumber(val("kol-wa"))) return showError(overlay, "kol-wa", t("kol.f.wa.bad"));
        if (val("kol-brief").trim() && !briefLink(val("kol-brief"))) return showError(overlay, "kol-brief", t("kol.brief.bad"));
        const fields = { ...(may.manage ? { name: val("kol-name"), username: names.instagram, tiktok: names.tiktok, youtube: names.youtube, ...(kol?.followers != null && !Object.keys(reach()).length ? {} : { reach: reach() }), ...(pakets.length ? { paket: val("kol-paket") } : {}) } : {}), ...(kats.length ? { tiers: picks.filter((el) => el.checked).map((el) => el.value) } : {}), wa: val("kol-wa"), brief: val("kol-brief"), note: val("kol-note") };
        const money = price ? { ask: val("kol-askp"), deal: val("kol-deal"), note: val("kol-pnote") } : null;
        if (kol) {
          updateKol(brandId, kol.id, fields);
          // Only when something about the money changed.
          if (money && (wholeNumber(money.ask) !== price.ask || wholeNumber(money.deal) !== price.deal || money.note.trim() !== price.note)) updateKolPrice(brandId, kol.id, money);
        } else {
          addKol(brandId, { ...fields, status: "belum" }, money || {});
        }
        closeOverlay(overlay);
        if (kol) after();
        toast(t("kol.saved"));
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

// Whether the brand's client sees the list. Off until the account says so: the
// notes on it were written for the team (owner, 2027-01-02).
async function openToClient(brandId, brand) {
  const on = !brand.kolKlien;
  const names = kolClients(brand).map((m) => m.name || m.email).filter(Boolean);
  const yes = await confirmDialog({
    title: esc(t(on ? "kol.client.title" : "kol.client.closeTitle", { brand: brand.name })),
    message: on ? `${t("kol.client.body")}<br><br>${esc(names.length ? t("kol.client.who", { names: names.join(", ") }) : t("kol.client.nobody"))}` : t("kol.client.closeBody"),
    confirmLabel: t(on ? "kol.client.yes" : "kol.client.no"),
  });
  if (yes) setKolClient(brandId, on);
}

const closeFoot = (save = "btn-primary") => `<button type="button" class="btn btn-secondary" data-cancel>${t("common.cancel")}</button><button type="button" class="btn ${save}" data-save>${t("common.save")}</button>`;
async function copy(words, done) {
  try {
    await navigator.clipboard.writeText(words);
    toast(t(done));
  } catch {
    toast(t("kol.chat.copyFail"), "error");
  }
}

// The brand's brief: to read and pass on, and for whoever edits to write.
// Nobody wrote one yet → straight to writing.
function openBrandBrief(brandId, brand, write = false) {
  const now = kolBrandBrief(brandId);
  const may = kolAccess(brandId);
  if (!may.open) return;
  const title = esc(t("kol.brief.title", { brand: brand.name }));
  if (!write && (now.text || now.link)) {
    openModal({
      title,
      width: "min(600px,94vw)",
      bodyHTML: `
        ${now.text ? `<p class="kol-brief-text">${esc(now.text)}</p>` : ""}
        ${now.link ? `<a class="btn btn-secondary" href="${esc(now.link)}" target="_blank" rel="noopener noreferrer">${icon("link", { size: 16 })}${t("kol.brief.openLink")}</a>` : ""}`,
      footHTML: `${may.edit ? `<button type="button" class="btn btn-secondary" data-write>${icon("edit", { size: 15 })}${t("kol.brief.change")}</button>` : ""}<button type="button" class="btn btn-primary" data-copy>${t("kol.brief.copy")}</button>`,
      onMount: (overlay) => {
        qs("[data-write]", overlay)?.addEventListener("click", () => { closeOverlay(overlay); openBrandBrief(brandId, brand, true); });
        qs("[data-copy]", overlay).addEventListener("click", () => copy([now.text, now.link].filter(Boolean).join("\n\n"), "kol.brief.copied"));
      },
    });
    return;
  }
  if (!may.edit) return;
  openModal({
    title,
    width: "min(600px,94vw)",
    bodyHTML: `
      ${field("kol-bt", "kol.brief.text", `<textarea class="textarea" id="kol-bt" rows="9" maxlength="${KOL_BRIEF_MAX}" placeholder="${esc(t("kol.brief.text.ph"))}">${esc(now.text)}</textarea>`, "kol.brief.hint")}
      ${field("kol-bb", "kol.brief.label", `<input class="input" id="kol-bb" inputmode="url" autocomplete="off" value="${esc(now.link)}" />`)}`,
    footHTML: closeFoot(),
    onMount: (overlay) => {
      qs("[data-cancel]", overlay).addEventListener("click", () => closeOverlay(overlay));
      qs("[data-save]", overlay).addEventListener("click", () => {
        const link = qs("#kol-bb", overlay).value;
        if (link.trim() && !briefLink(link)) return showError(overlay, "kol-bb", t("kol.brief.bad"));
        setKolBrandBrief(brandId, { text: qs("#kol-bt", overlay).value, link });
        closeOverlay(overlay);
        toast(t("kol.saved"));
      });
    },
  });
}

// The message every KOL of the brand starts from.
const firstWords = (brandId, brand) => kolPesan(brandId) || t("kol.pesan.default", { brand: brand.name });
function openPesan(brandId, brand) {
  if (!kolAccess(brandId).edit) return;
  const standard = t("kol.pesan.default", { brand: brand.name });
  openModal({
    title: esc(t("kol.pesan.title", { brand: brand.name })),
    width: "min(600px,94vw)",
    bodyHTML: `
      ${field("kol-pesan", "kol.pesan.label", `<textarea class="textarea" id="kol-pesan" rows="12" maxlength="${KOL_PESAN_MAX}">${esc(firstWords(brandId, brand))}</textarea>`, "kol.pesan.hint")}
      <button type="button" class="kol-link" data-standard>${t("kol.pesan.reset")}</button>`,
    footHTML: closeFoot(),
    onMount: (overlay) => {
      const box = qs("#kol-pesan", overlay);
      qs("[data-standard]", overlay).addEventListener("click", () => { box.value = standard; box.focus(); });
      qs("[data-cancel]", overlay).addEventListener("click", () => closeOverlay(overlay));
      qs("[data-save]", overlay).addEventListener("click", () => {
        setKolPesan(brandId, box.value.trim() === standard.trim() ? "" : box.value);
        closeOverlay(overlay);
        toast(t("kol.saved"));
      });
    },
  });
}

// Contacting one KOL: the message, filled in and free to change, and the ways
// to send it. What was changed and the number are kept with the KOL.
function openChat(brandId, brand, k) {
  if (!kolAccess(brandId).edit || !k) return;
  const asks = KOL_DEMANDS.filter((d) => k.demand[d]).map((d) => t(`kol.say.${d}`));
  const fill = (words) => fillPesan(words, {
    nama: callName(k.name),
    barter: kolPakets(brandId).find((p) => p.id === k.paket)?.name || "",
    minta: asks.length > 1 ? `${asks.slice(0, -1).join(", ")}${t("kol.say.and")}${asks.at(-1)}` : asks[0] || "",
  });
  const start = fill(firstWords(brandId, brand));
  // Their own link stands instead of the brand's brief.
  const all = kolBrandBrief(brandId);
  const parts = k.brief ? [k.brief] : [all.text, all.link].filter(Boolean);
  const words = { first: k.msg || start, brief: parts.length ? [fill(t("kol.chat.brief.text", { brand: brand.name })), ...parts].join("\n\n") : "" };
  let which = words.brief && KOL_CONFIRMED.includes(k.status) ? "brief" : "first";
  const way = (key, href, art) => `<a class="btn btn-secondary" data-way="${key}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${art}${t(`kol.chat.${key}`)}</a>`;
  const others = [
    k.username ? way("dm", dmLink(k.username), kolPlatformIcon("instagram", 17)) : "",
    k.tiktok ? way("tiktok", profileLink("tiktok", k.tiktok), kolPlatformIcon("tiktok", 16)) : "",
  ].join("");
  openModal({
    title: esc(t("kol.chat.name", { name: k.name })),
    width: "min(600px,94vw)",
    bodyHTML: `
      <div class="kol-send">
        ${words.brief ? `<div class="kol-seg" role="group" aria-label="${esc(t("kol.chat.which"))}">${["first", "brief"].map((x) => `<button type="button" data-which="${x}" aria-pressed="${x === which}">${t(`kol.chat.${x}`)}</button>`).join("")}</div>` : ""}
        <div class="field"><label for="kol-msg">${t("kol.chat.text")}</label><textarea class="textarea" id="kol-msg" rows="11">${esc(words[which])}</textarea><p class="kol-err" data-err="kol-msg" role="alert" hidden></p>
          <button type="button" class="kol-link" data-back hidden>${t("kol.chat.reset")}</button></div>
        <div class="kol-wa">
          ${field("kol-wa", "kol.f.wa", `<input class="input" id="kol-wa" type="tel" inputmode="tel" autocomplete="off" placeholder="${esc(t("kol.f.wa.ph"))}" value="${k.wa ? `+${esc(k.wa)}` : ""}" />`)}
          <a class="btn btn-primary" data-way="wa" href="https://wa.me/" target="_blank" rel="noopener noreferrer">${waIcon()}${t("kol.chat.wa")}</a>
        </div>
        <div class="kol-ways">${others || `<button type="button" class="btn btn-secondary" data-way="copy">${icon("copy", { size: 16 })}${t("kol.chat.copy")}</button>`}</div>
        ${others ? `<p class="hint">${t("kol.chat.dm.hint")}</p>` : ""}
        <div class="kol-sent" role="status" hidden><b>${t("kol.chat.sent")}</b><button type="button" class="btn btn-primary btn-sm" data-mark>${t("kol.chat.mark")}</button></div>
      </div>`,
    footHTML: closeFoot("btn-secondary"), // sending is the thing to press here
    onMount: (overlay) => {
      const box = qs("#kol-msg", overlay), number = qs("#kol-wa", overlay), back = qs("[data-back]", overlay), sent = qs(".kol-sent", overlay);
      const look = () => { back.hidden = which !== "first" || box.value.trim() === start.trim(); };
      const save = () => {
        words[which] = box.value;
        const own = words.first.trim() === start.trim() ? "" : words.first.trim().slice(0, KOL_PESAN_MAX);
        const patch = { ...(own !== k.msg ? { msg: own } : {}), ...(waNumber(number.value) !== k.wa && (waNumber(number.value) || !number.value.trim()) ? { wa: number.value } : {}) };
        if (!Object.keys(patch).length) return;
        updateKol(brandId, k.id, patch);
        Object.assign(k, { msg: own, wa: waNumber(number.value) });
      };
      // Nothing goes out with a gap in it: the gap is shown, ready to type over.
      const unready = () => {
        const text = box.value, gaps = openSlots(text);
        if (text.trim() && !gaps.length) return false;
        showError(overlay, "kol-msg", text.trim() ? t("kol.chat.open", { list: gaps.join(", ") }) : t("kol.chat.empty"));
        if (gaps.length) box.setSelectionRange(text.indexOf(gaps[0]), text.indexOf(gaps[0]) + gaps[0].length);
        return true;
      };
      look();
      box.addEventListener("input", () => { look(); qs('[data-err="kol-msg"]', overlay).hidden = true; });
      number.addEventListener("input", () => { qs('[data-err="kol-wa"]', overlay).hidden = true; });
      back.addEventListener("click", () => { box.value = start; look(); box.focus(); });
      qsa("[data-which]", overlay).forEach((el) => el.addEventListener("click", () => {
        words[which] = box.value;
        which = el.dataset.which;
        qsa("[data-which]", overlay).forEach((x) => x.setAttribute("aria-pressed", x === el));
        box.value = words[which];
        qs('[data-err="kol-msg"]', overlay).hidden = true;
        look();
      }));
      qsa("[data-way]", overlay).forEach((el) => el.addEventListener("click", (e) => {
        if (unready()) return e.preventDefault();
        if (el.dataset.way === "wa") {
          const wa = waNumber(number.value);
          if (!wa) { e.preventDefault(); return showError(overlay, "kol-wa", t(number.value.trim() ? "kol.f.wa.bad" : "kol.chat.wa.need")); }
          el.href = waLink(wa, box.value.trim());
        } else copy(box.value.trim(), "kol.chat.copied");
        qsa("[data-err]", overlay).forEach((x) => { x.hidden = true; });
        save();
        if (!kolContacted(k.status)) { sent.hidden = false; sent.scrollIntoView({ block: "nearest" }); }
      }));
      qs("[data-mark]", overlay).addEventListener("click", () => {
        setKolStatus(brandId, k.id, "dihubungi");
        closeOverlay(overlay);
        toast(t("kol.chat.marked", { name: k.name }));
      });
      qs("[data-cancel]", overlay).addEventListener("click", () => closeOverlay(overlay));
      qs("[data-save]", overlay).addEventListener("click", () => {
        if (number.value.trim() && !waNumber(number.value)) return showError(overlay, "kol-wa", t("kol.f.wa.bad"));
        save();
        closeOverlay(overlay);
        toast(t("kol.saved"));
      });
    },
  });
}

// What the brand trades: a name and a value each, as many rows as it has.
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
