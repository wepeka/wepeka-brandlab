// Creator (Create → Creator): every piece of the brand on one page, from an
// idea to what's posted. It looks like the Antrean Video people already knew
// (owner, 2026-12-30: "waktu buka create itu ada tampilannya kayak yang
// antrian yang lama … yang belum dicek, sudah dicek dan lain-lain. Nah itu
// kamu gabungin"), after a Finder with shelves and sections had confused
// them. One gallery by date, and over it ONE row of chips that joins the two
// lists there used to be: the stages before there's a video (Ide, Script,
// Syuting, Edit) and what the video waits for after (Perlu dicek, Dicek
// klien, Perlu revisi, Siap upload, Terjadwal, Sudah tayang). A piece sits in
// exactly one chip and says the same word on its cover (slotOf).
// A status is a word and a colour; its picture (js/status-art.js) shows only
// once it's picked. On the page itself only what people use
// all the time: its three views (Semua konten, Footage, Statistik), "Mulai
// review", "Konten baru" and the statuses
// (owner, 2026-12-30: "banyak banget tombol, aku pusing"). The rest (dates,
// series, list view, folder, client…) sits behind the filter icon, the
// search behind its own, and a filter that is on shows as a chip you can tap away.
// A piece opens its page (js/views/creator.js) with "Berikutnya" along this
// very list, and coming back lands where you were.
import { getBrand, getContent, listContent, listSeries, onChange, localISODate, isOwnBrand, isClientMember, canDo } from "../store.js";
import { icon } from "../icons.js";
import { qs, qsa, escapeHtml, openMenu, closeMenu } from "../dom.js";
import { t } from "../i18n.js";
import { createArtSVG } from "../create-art.js";
import { statusArt } from "../status-art.js";
import { weekStart, addDays } from "../goal-roadmap.js";
import { stageOf } from "../stage-colors.js";
import { canSeePosting, canUsePosting, isClientView, clientTeam, postingState, stateLabelOf, waitsOnMe, twinsAcross, reviewQueue, openNoteCount, ensureVideoCodes, editorChip, downloadCutOf, canDownloadCut, ownDownloadLabel } from "../posting.js";
import { clientFolderHTML, wireClientFolder } from "../client-folder.js";
import { videoCode } from "../video-codes.js";
import { showsFootage, bankHTML, wireBank } from "../footage-bank.js";
import { matchesQuery } from "../search-text.js";
import { isMine, usualOf } from "../tugas.js";
import { myUid } from "../tugas-ui.js";
import { consumeNavContext, go } from "../nav-context.js";
import { remember, recall, setRow } from "../view-memory.js";
import { openWeekPlanMenu } from "../consultant-panel.js";
import { openContentEditor } from "./content-editor.js";
import { openPageHelp } from "../guide-videos.js";
import { setPageGuide } from "../section-guide.js";
import { startCreatorGuide, startCreatorGuideOnMount } from "../guides/creator-guide.js";
import { statsHTML } from "./creator.js";
import * as motion from "./finder-motion.js";
import { whenLabel, typeOf, TYPE_ICON, signOf, statusHue, tileHTML, ordered, loadThumbs, clientDriveHTML, toolItems, wireTools, unmatchedHTML, followFolder, openReview } from "./video-tools.js";

const VIEW_KEY = "finder:view";
const VIEWS = ["grid", "list"];
const PERIODS = ["all", "week", "next", "month"];
const PAGE = 48; // pieces before "Tampilkan lagi"
const readView = () => { try { return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid"; } catch { return "grid"; } };
const hasCut = (c) => !!c.posting?.versions?.length;

// Every piece this person may see here, where it stands and what its video
// is waiting for. A client sees a trial cut only once it was sent to them.
export function finderItems(brandId) {
  const brand = getBrand(brandId);
  const posting = canSeePosting(brandId);
  const client = posting && isClientView(brandId);
  // The same file in two pieces: marked, for the ones who upload.
  const twins = posting && !client ? twinsAcross() : new Map();
  return listContent(brandId)
    .filter((c) => !(client && c.trialOf && !c.posting?.client))
    .map((c) => {
      const x = { brand, c, stage: stageOf(c), state: posting ? postingState(c) : "none", twin: twins.get(c.id) || null };
      return { ...x, slot: slotOf(x, client) };
    });
}

// The one chip a piece belongs to. The stage leads (js/stage-colors.js, the
// same on every page); at Edit and Upload the video says what it waits for.
export function slotOf({ stage, state }, client = false) {
  if (stage === "done" || state === "published") return "published";
  const s = state === "failed" ? "scheduled" : state;
  if (client && s !== "none") return s;
  // Nothing sent to them yet: a video being made is not theirs to check.
  if (client && stage === "edit") return "making";
  if (stage === "edit") return ["review", "client", "revision"].includes(s) ? s : "edit";
  if (stage === "upload") return s === "scheduled" ? s : "ready";
  return stage;
}
const PLAN = ["idea", "script", "shoot", "edit"];
// The statuses to show, in the order the work goes. Only the ones the brand has pieces in: an empty one is
// a button with nothing behind it. `among` = every piece, so the row holds
// still while a search or a filter narrows `items`.
const ORDER = [...PLAN, "review", "client", "revision", "ready", "scheduled", "published"];
// The client's row (owner, 2026-12-30: "ada semua di klien itu, mulai dari
// ideas, script, syuting, terus editnya ganti to check"): the whole way is
// always there, so they see where to look. "Dicek klien" and "Perlu revisi"
// are Wepeka's own words and never show here; a video the client sent back
// says "Sedang direvisi", and one not sent yet "Sedang dibuat", only while
// there is one.
const CLIENT_ORDER = ["idea", "script", "shoot", "making", "client", "revision", "ready", "scheduled", "published"];
const CLIENT_ALWAYS = CLIENT_ORDER.filter((k) => !["making", "revision"].includes(k));
export function chipsOf(items, { client = false, among = items, keep = "" } = {}) {
  return (client ? CLIENT_ORDER : ORDER).filter((k) => k === keep || (client && CLIENT_ALWAYS.includes(k)) || among.some((x) => x.slot === k))
    .map((key) => ({ key, n: items.filter((x) => x.slot === key).length }));
}
const periodName = (k) => t(k === "all" ? "fd.period.all" : `pq.period.${k}`);
const slotName = (k, client) => t(PLAN.includes(k) ? `cw.step.${k}` : client && ["client", "revision"].includes(k) ? `fd.s.${k}.cl` : `fd.s.${k}`);
// What a tile says: its status, unless Instagram refused it.
const slotLabel = (x, client) => (x.state === "failed" ? stateLabelOf(x.c) : slotName(x.slot, client));
const waiting = (x, client) => (client ? x.state === "client" : waitsOnMe(x.c));

function rangeOf(period) {
  const today = localISODate();
  if (period === "week") { const a = weekStart(today); return [a, addDays(a, 6)]; }
  if (period === "next") { const a = addDays(weekStart(today), 7); return [a, addDays(a, 6)]; }
  if (period === "month") { const d = new Date(`${today.slice(0, 7)}-01T00:00:00`); d.setMonth(d.getMonth() + 1); d.setDate(0); return [`${today.slice(0, 7)}-01`, localISODate(d)]; }
  return null;
}
const postedDay = (x) => x.c.publishedDate || x.c.scheduleDate || "";
// One gallery by date, so what's late leads it; what's posted, newest first.
const sorted = (list, status) => (status === "published" ? [...list].sort((a, b) => postedDay(b).localeCompare(postedDay(a))) : ordered(list));

// ---- one piece in the list ----------------------------------------------------
const lateOf = (x) => x.slot !== "published" && !!x.c.scheduleDate && x.c.scheduleDate < localISODate();
const whenHTML = (x) => {
  const late = lateOf(x);
  const day = x.slot === "published" && x.c.publishedDate ? { ...x.c, scheduleDate: x.c.publishedDate } : x.c;
  return `<span class="fd-when ${late ? "is-late" : ""} ${day.scheduleDate ? "" : "is-faint"}">${late ? `<b>${escapeHtml(t("pq.late"))}</b> ` : ""}${escapeHtml(whenLabel(day))}</span>`;
};
const notesHTML = (c) => { const n = hasCut(c) ? openNoteCount(c) : 0; return n ? `<span class="fd-notes" title="${escapeHtml(t("post.appr.open", { n }))}">${icon("chat", { size: 13 })}${n}</span>` : ""; };
const twinHTML = (x) => (x.twin ? `<span class="fd-twin" title="${escapeHtml(t("dc.mark.title"))}">${icon("copy", { size: 12 })}${escapeHtml(t("dc.mark", { code: videoCode(x.twin) || x.twin.title || "" }))}</span>` : "");

function rowHTML(x, ui) {
  const { c } = x;
  const code = videoCode(c);
  const ed = hasCut(c) ? editorChip(c) : null;
  const dlV = hasCut(c) && !isClientView(c) ? downloadCutOf(c) : null;
  const dl = dlV && canDownloadCut(c, dlV) ? ownDownloadLabel(c, dlV) : "";
  const { sign, hue } = signOf(x);
  return `<li class="fd-row ${x.sub ? "is-trial" : ""}">
      <button type="button" class="fd-row-open" data-open="${escapeHtml(c.id)}">
        <span class="fd-row-img" ${hasCut(c) ? `data-thumb="${escapeHtml(c.id)}"` : ""} >${icon(TYPE_ICON[typeOf(c)] || "play", { size: 18 })}</span>
        <span class="fd-row-name"><b>${escapeHtml(c.title || t("common.untitled"))}</b><small>${escapeHtml([c.platform, c.format].filter(Boolean).join(" · "))}</small></span>
        <span class="fd-row-state"><span style="--pst:${hue}"><i class="${ui.status === "all" ? "fd-dot" : "fd-sign"}">${ui.status === "all" ? "" : statusArt(sign)}</i>${escapeHtml(ed ? ed.label : slotLabel(x, ui.client))}</span>${notesHTML(c)}${twinHTML(x)}</span>
        ${whenHTML(x)}
      </button>
      ${code ? `<button type="button" class="fd-code" data-copy="${escapeHtml(code)}" title="${escapeHtml(t("post.code.copy"))}">${escapeHtml(code)}</button>` : ""}
      ${dl ? `<button type="button" class="fd-row-dl" data-dl="${escapeHtml(c.id)}" data-vid="${escapeHtml(dlV.id)}" data-compact="1" title="${escapeHtml(dl)}" aria-label="${escapeHtml(dl)}">${icon("download", { size: 16 })}</button>` : `<span class="fd-row-dl" aria-hidden="true"></span>`}
    </li>`;
}

function piecesHTML(list, ui) {
  if (!list.length) {
    const q = ui.q.trim();
    const filtered = q || ui.period !== "all" || ui.series !== "all" || ui.status !== "all";
    return `<div class="pq-empty">${icon(q ? "search" : "check", { size: 20 })}<span>${q ? escapeHtml(t("pq.search.none", { q })) : t(filtered ? "fd.empty.filter" : ui.mine ? "pq.mine.empty" : "fd.empty.all")}</span>${filtered ? `<button type="button" class="btn btn-secondary btn-sm" data-clear>${t("fd.seeAll")}</button>` : ""}</div>`;
  }
  const shown = list.slice(0, ui.more), left = list.length - shown.length;
  const more = left > 0 ? `<button type="button" class="btn btn-secondary fd-more" data-more>${t("fd.more", { n: Math.min(left, PAGE) })}</button>` : "";
  if (ui.view === "list") return `<ul class="fd-rows">${shown.map((x) => rowHTML(x, ui)).join("")}</ul>${more}`;
  return `<div class="pq-gal">${shown.map((x) => tileHTML({ ...x, mine: ui.mine, label: slotLabel(x, ui.client), art: ui.status !== "all" })).join("")}</div>${more}`;
}

// The page's three doors, always in sight (owner, 2026-12-30: "more-nya kamu
// jadikan 3 tombol aja … jadi orang bisa tahu kalau mau ngecek footage di
// mana, statistik di mana"; the Feed view went the same day).
const TAB_ICON = { list: "grid", footage: "film", stats: "chart" };
export const tabsOf = (brandId) => {
  const works = canSeePosting(brandId) && canUsePosting(brandId);
  return ["list", ...(works && showsFootage(brandId) ? ["footage"] : []), "stats"];
};
const tabName = (k) => t(k === "list" ? "fd.all" : `fd.tab.${k}`);
const tabsHTML = (tabs, on) => `<div class="fd-tabs" role="group" aria-label="${escapeHtml(t("fd.tabs"))}">${tabs.map((k) => `<button type="button" data-tab="${k}" class="${on === k ? "is-on" : ""}" aria-pressed="${on === k}">${icon(TAB_ICON[k], { size: 18 })}<span>${tabName(k)}</span></button>`).join("")}</div>`;
// Behind the one filter button: what to filter by, and the brand's tools.
export function menuHTML({ series, ui, own, ownOpen, tools }) {
  const pickRow = (id, label, value, options) => `<label class="fd-menu-pick"><span>${escapeHtml(label)}</span><select class="input" id="${id}">${options.map(([v, name]) => `<option value="${escapeHtml(v)}" ${value === v ? "selected" : ""}>${escapeHtml(name)}</option>`).join("")}</select></label>`;
  const segRow = (attr, label, value, options) => `<div class="fd-menu-pick"><span>${escapeHtml(label)}</span><div class="segmented" role="group" aria-label="${escapeHtml(label)}">${options.map(([v, name]) => `<button type="button" data-${attr}="${v}" class="${value === v ? "active" : ""}" aria-pressed="${value === v}">${escapeHtml(name)}</button>`).join("")}</div></div>`;
  return `${ui.tab === "list" ? `<div class="fd-menu-sec">
      ${pickRow("fd-period", t("fd.period"), ui.period, PERIODS.map((k) => [k, periodName(k)]))}
      ${series.length ? pickRow("fd-series", t("fd.series"), ui.series, [["all", t("fd.series.all")], ...series.map((s) => [s.id, s.name || t("common.untitled")]), ["none", t("cr.sr.none")]]) : ""}
      ${own.length ? segRow("scope", t("fd.whose"), ui.mine ? "mine" : "all", [["mine", `${t("tg.home.pill")}${ownOpen ? ` (${ownOpen})` : ""}`], ["all", t("pq.f.all")]]) : ""}
      ${segRow("view", t("fd.views"), ui.view, VIEWS.map((k) => [k, t(`fd.view.${k}`)]))}
    </div>` : ""}
    <div class="fd-menu-sec">${tools.map((x) => (x.run
      ? `<button type="button" data-tool="${x.key}" class="${x.hot ? "is-hot" : ""}" title="${escapeHtml(x.hint || "")}">${icon(x.icon, { size: 17 })}<span>${escapeHtml(x.label)}</span>${x.note ? `<small>${escapeHtml(x.note)}</small>` : ""}${x.after ? icon(x.after, { size: 15 }) : ""}${x.dot ? `<i class="pq-client-dot is-${x.dot}"></i>` : ""}</button>`
      : `<p class="fd-menu-note">${icon(x.icon, { size: 17 })}<span>${escapeHtml(x.label)}</span></p>`)).join("")}${unmatchedHTML(ui.unmatched)}</div>`;
}

export function render(root, { brandId }) {
  const posting = canSeePosting(brandId);
  const client = posting && isClientView(brandId);
  const works = posting && canUsePosting(brandId);
  const readOnly = !canDo(brandId, "create", "edit");
  const back = recall() || {};
  const ui = {
    tab: back.tab || "list", status: back.status || "all", view: readView(), q: back.q || "", period: back.period || "all", series: back.series || "all",
    scope: back.scope || null, more: back.more || PAGE, mine: false, client, unmatched: [], fbOpen: new Set(back.fbOpen || []),
  };

  const newContent = (defaults = {}) => openContentEditor({
    brandId, stay: true, defaults: { status: "idea", ...defaults },
    onSaved: (made) => {
      const newest = made || [...listContent(brandId)].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
      if (newest) location.hash = `#/brand/${brandId}/content/creator/${newest.id}`;
    },
  });
  // Opened from somewhere else on one tab or one chip: { tab } or { status }.
  const useContext = () => {
    const ctx = consumeNavContext();
    if (ctx?.intent === "new-content") setTimeout(() => newContent(ctx.defaults || {}), 0);
    if (ctx?.tab) ui.tab = ctx.tab;
    if (ctx?.status) Object.assign(ui, { tab: "list", status: ctx.status, scope: "all", period: "all", series: "all", q: "" });
  };
  useContext();

  // This brand's own; the Kalender's review button lists every brand's.
  const toReview = () => reviewQueue().filter((x) => x.brand.id === brandId);
  let row = []; // the pieces on screen, in order: what "Berikutnya" walks
  let rowName = "";
  let now = null; // what the menu opens with
  // Covers already loaded stay on through a repaint and a trip to another
  // status, so the gallery doesn't blink.
  const covers = new Map();
  const coverKey = (id) => { const p = getContent(id)?.posting; return `${id}|${p?.versions?.length || 0}|${JSON.stringify(p?.cover ?? "")}`; };
  const paint = () => {
    const brand = getBrand(brandId);
    if (!brand) { location.hash = "#/"; return; }
    if (works) ensureVideoCodes(); // a piece made since: it gets its number now
    const every = finderItems(brandId);
    const series = listSeries(brandId);
    const tabs = tabsOf(brandId);
    if (!tabs.includes(ui.tab)) ui.tab = "list";
    if (!["all", "none", ...series.map((s) => s.id)].includes(ui.series) || !series.length) ui.series = "all";
    // Someone with work handed to them opens on just that (owner,
    // 2026-12-18); the brand's owner sees everything.
    const usual = usualOf(brand);
    const isMineHere = ({ c }) => isMine(c, myUid(), usual) || (!!c.trialOf && isMine(getContent(c.trialOf), myUid(), usual));
    const own = isOwnBrand(brand) ? [] : every.filter(isMineHere);
    const ownOpen = own.filter((x) => x.slot !== "published").length;
    ui.mine = !!own.length && (ui.scope ? ui.scope === "mine" : ownOpen > 0);
    const othersWait = ui.mine ? every.filter((x) => waiting(x, client) && !isMineHere(x)).length : 0;

    const range = rangeOf(ui.period);
    const known = new Set(series.map((s) => s.id));
    const items = (ui.mine ? own : every).filter(({ c }) => (!range || (c.scheduleDate && c.scheduleDate >= range[0] && c.scheduleDate <= range[1]))
      && (ui.series === "all" || (ui.series === "none" ? !known.has(c.seriesId) : c.seriesId === ui.series))
      && (!ui.q.trim() || matchesQuery([videoCode(c), c.title, c.idea, c.caption], ui.q)));
    // "Semua" in a week or month keeps what already went out, sealed; over all
    // time it stays under its own chip, or every old post would fill it. A
    // search looks everywhere.
    const inAll = (x) => ui.period !== "all" || !!ui.q.trim() || x.slot !== "published";
    const chips = chipsOf(items, { client, among: ui.mine ? own : every, keep: ui.status });
    if (ui.status !== "all" && !chips.some((x) => x.key === ui.status)) ui.status = "all";
    const list = sorted(items.filter((x) => (ui.status === "all" ? inAll(x) : x.slot === ui.status)), ui.status);
    row = ui.tab === "list" ? list.map((x) => x.c.id) : [];
    rowName = ui.status === "all" ? t("fd.all") : slotName(ui.status, client);
    const { tab, status, q, period, scope, more } = ui;
    remember({ tab, status, q, period, series: ui.series, scope, more, fbOpen: [...ui.fbOpen] });

    // Typing in the search box survives the repaint: same box, same caret.
    const box = qs("#fd-search", root);
    const typing = box && document.activeElement === box ? box.selectionStart : null;
    const strip = qs(".fd-sts", root)?.scrollLeft || 0;
    const reviewN = works ? toReview().length : 0;
    const tools = [
      ...(readOnly ? [] : [{ key: "week", icon: "sparkle", label: t("chat.week.button"), note: t("chat.week.cost"), run: (at) => openWeekPlanMenu(at, brandId) }]),
      ...toolItems(brandId, { sync: (...a) => follow.sync(...a), paint }),
      { key: "guide", icon: "help", label: t("guide.btn"), run: (at) => openPageHelp(at, "creator") },
    ];
    now = { series, ui, own, ownOpen, tools };
    // Where the client's videos go stands on top of their list: the box to
    // paste their folder's link until there is one (owner, 2026-12-30: "dia
    // nggak tahu linknya harus ditempel di mana"), then one line. Connecting
    // a Drive stays as the other way, and the only one where links are off.
    const drive = client ? clientDriveHTML(brandId) : "";
    const folder = client && isClientMember(brand) ? clientFolderHTML(brand) : "";
    const connect = drive.includes("pq-drive") ? (folder ? `<div class="cf-or"><span>${t("cf.cl.or")}</span><button type="button" class="btn btn-secondary" id="pq-drive">${icon("link", { size: 15 })}${t("post.cl.driveCta")}</button></div>` : `<div>${drive}</div>`) : "";
    const checkN = client ? every.filter((x) => waiting(x, client)).length : 0;
    // The search is one icon until it's wanted; something typed keeps it open.
    if (ui.tab === "list" && ui.q) ui.finding = true;
    const finding = ui.tab === "list" && ui.finding;
    const sign = (key, label, n, hot) => `<button type="button" class="fd-st ${ui.status === key ? "is-on" : ""} ${hot ? "is-hot" : ""} ${n ? "" : "is-zero"}" data-status="${key}" aria-pressed="${ui.status === key}" ${key === "all" ? "" : `style="--pst:${statusHue(key)}"`}>${ui.status === key ? statusArt(key) : ""}<span>${escapeHtml(label)}</span><b>${n}</b></button>`;
    // Only what is on: each one goes away with a tap.
    const on = (attr, label) => `<button type="button" class="fd-on" ${attr} aria-label="${escapeHtml(t("fd.off", { name: label }))}">${escapeHtml(label)}${icon("x", { size: 13 })}</button>`;
    const active = ui.tab !== "list" ? "" : [
      ui.mine ? on('data-scope="all"', t("tg.home.pill")) : "",
      ui.period !== "all" ? on('data-off="period"', periodName(ui.period)) : "",
      ui.series !== "all" ? on('data-off="series"', ui.series === "none" ? t("cr.sr.none") : series.find((s) => s.id === ui.series)?.name || t("common.untitled")) : "",
      othersWait ? `<button type="button" class="pq-scope-check" data-scope="all" data-scope-status="${client ? "client" : "review"}">${escapeHtml(t("pq.mine.check", { n: othersWait }))}${icon("arrowRight", { size: 13 })}</button>` : "",
    ].join("");
    qsa("[data-thumb].has-img", root).forEach((el) => covers.set(coverKey(el.dataset.thumb), el.style.backgroundImage));
    root.innerHTML = `
      <div class="pq fd" data-page="${ui.tab}">
        <div class="fd-head">
          <div class="calx-head-title">
            <span class="cw-head-art">${createArtSVG("creator")}</span>
            <div class="calx-head-text"><h1>${t("contentOs.tab.creator")}</h1>${client ? `<p class="calx-head-what">${escapeHtml(t("fd.lead.cl", { team: clientTeam(brandId) }))}</p>` : ""}</div>
          </div>
          <div class="fd-acts">
          ${finding ? `<div class="search-box pq-search">${icon("search", { size: 16 })}<input class="input" id="fd-search" type="search" autocomplete="off" aria-label="${escapeHtml(t("fd.search"))}" placeholder="${escapeHtml(t("pq.search.ph"))}" value="${escapeHtml(ui.q)}" /><button type="button" class="fd-find-x" id="fd-find-x" aria-label="${escapeHtml(t("fd.search.close"))}">${icon("x", { size: 15 })}</button></div>`
            : ui.tab === "list" ? `<button type="button" class="fd-act" id="fd-find" aria-label="${escapeHtml(t("fd.search"))}" title="${escapeHtml(t("fd.search"))}">${icon("search", { size: 20 })}</button>` : ""}
          <button type="button" class="fd-act fd-menu-btn" id="fd-menu" data-page-guide-key="creator" aria-label="${escapeHtml(t("fd.menu"))}" title="${escapeHtml(t("fd.menu"))}">${icon("sliders", { size: 20 })}${tools.some((x) => x.hot) || ui.unmatched.length ? `<i title="${escapeHtml(t("fd.menu.todo"))}"></i>` : ""}</button>
          </div>
          ${checkN ? `<button type="button" class="cl-cta fd-review" id="fd-check"><span>${t(checkN === 1 ? "fd.st.check.one" : "fd.st.check", { n: checkN })}</span><span class="cl-cta-dot pq-dot">${icon("play", { size: 16 })}</span></button>` : ""}
          ${works && reviewN ? `<button type="button" class="cl-cta fd-review" id="pq-review"><span>${t("pq.review", { n: reviewN })}</span><span class="cl-cta-dot pq-dot">${icon("play", { size: 16 })}</span></button>` : ""}
          ${readOnly ? "" : `<button type="button" class="cl-cta fd-new" id="new-content"><span>${t("cl.new")}</span><span class="cl-cta-dot">${icon("plus", { size: 18 })}</span></button>`}
        </div>
        ${folder}${connect}
        ${tabsHTML(tabs, ui.tab)}
        ${active ? `<div class="fd-ons">${active}</div>` : ""}
        ${ui.tab === "stats" ? statsHTML(every.map((x) => x.c)) : ui.tab === "footage" ? bankHTML(brandId, ui, { whenLabel })
          : every.length ? `<div class="fd-sts" role="group" aria-label="${escapeHtml(t("pq.filterLabel"))}">${sign("all", t("pq.f.all"), items.filter(inAll).length)}${chips.map(({ key, n }) => sign(key, slotName(key, client), n, items.some((x) => x.slot === key && waiting(x, client)))).join("")}</div>${piecesHTML(list, ui)}`
            : `<div class="cw-empty"><span class="cw-empty-art">${createArtSVG("creator")}</span><h2>${t("cr.empty.title")}</h2><p>${t("cr.empty.body")}</p>${readOnly ? "" : `<button type="button" class="cl-cta" id="new-content-empty"><span>${t("cl.new")}</span><span class="cl-cta-dot">${icon("plus", { size: 18 })}</span></button>`}</div>`}
      </div>`;
    qsa("[data-thumb]", root).forEach((el) => {
      const src = covers.get(coverKey(el.dataset.thumb));
      if (src) { el.style.backgroundImage = src; el.classList.add("has-img"); }
    });
    if (typing !== null) {
      const again = qs("#fd-search", root);
      if (again) { again.focus(); again.setSelectionRange(typing, typing); }
    }
    // On a phone the statuses are a strip: the picked one stays in sight.
    const bar = qs(".fd-sts", root);
    if (bar) {
      bar.scrollLeft = strip;
      const a = bar.getBoundingClientRect(), b = qs(".fd-st.is-on", bar)?.getBoundingClientRect();
      if (b && (b.left < a.left || b.right > a.right)) bar.scrollLeft += b.left - a.left - 16;
    }
    wire();
    loadThumbs(root, brandId);
    if (ui.tab === "footage") wireBank(root, ui, paint);
  };

  const openPiece = (id) => {
    if (row.includes(id)) setRow(row, rowName);
    // A piece at Edit with a video opens on the video itself.
    const c = getContent(id);
    go(`#/brand/${brandId}/content/creator/${id}`, { contentId: id, quiet: true, ...(posting && hasCut(c) && stageOf(c) === "edit" ? { step: "edit" } : {}) });
  };
  const pick = (change) => {
    const was = motion.before(root);
    Object.assign(ui, { more: PAGE }, change);
    paint();
    motion.after(root, was);
  };
  // What can be picked on the page and in the menu alike.
  const wirePicks = (box, done = () => {}) => {
    const on = (sel, fn) => qsa(sel, box).forEach((b) => b.addEventListener("click", () => { done(); fn(b); }));
    on("[data-tab]", (b) => pick({ tab: b.dataset.tab }));
    on("[data-scope]", (b) => pick({ scope: b.dataset.scope, status: b.dataset.scopeStatus || "all" }));
    on("[data-view]", (b) => { try { localStorage.setItem(VIEW_KEY, b.dataset.view); } catch { /* this visit only */ } pick({ view: b.dataset.view }); });
    return on;
  };
  const openTools = (btn) => {
    const r = btn.getBoundingClientRect();
    const menu = openMenu(btn, { className: "fd-menu", top: r.bottom + 6, left: Math.max(8, r.right - 320) });
    if (!menu) return; // the same button again closes it
    menu.innerHTML = menuHTML(now);
    const { tools } = now;
    const on = wirePicks(menu, closeMenu);
    wireTools(menu, brandId, { sync: (...a) => { closeMenu(); follow.sync(...a); }, paint }); // a folder that found no brand
    // What a tool opens hangs from the menu button, which stays on the page.
    on("[data-tool]", (b) => tools.find((x) => x.key === b.dataset.tool)?.run(qs("#fd-menu", root) || btn));
    [["#fd-period", "period"], ["#fd-series", "series"]].forEach(([id, key]) => qs(id, menu)?.addEventListener("change", (e) => { closeMenu(); pick({ [key]: e.target.value }); }));
  };
  const wire = () => {
    wireTools(root, brandId, { sync: (...a) => follow.sync(...a), paint });
    const on = wirePicks(root);
    qs("#fd-menu", root)?.addEventListener("click", (e) => openTools(e.currentTarget));
    // A few to check: the list of just those; one: straight to it.
    qs("#fd-check", root)?.addEventListener("click", () => {
      const list = finderItems(brandId).filter((x) => waiting(x, client));
      if (list.length === 1) { row = [list[0].c.id]; openPiece(list[0].c.id); } else pick({ tab: "list", status: "client", scope: "all", period: "all", series: "all", q: "", finding: false });
    });
    wireClientFolder(root, paint);
    qs("#fd-find", root)?.addEventListener("click", () => { ui.finding = true; paint(); qs("#fd-search", root)?.focus(); });
    qs("#fd-find-x", root)?.addEventListener("click", () => { clearTimeout(ui.qTimer); Object.assign(ui, { finding: false, q: "", more: PAGE }); paint(); qs("#fd-find", root)?.focus(); });
    qs("#fd-search", root)?.addEventListener("keydown", (e) => { if (e.key === "Escape") qs("#fd-find-x", root)?.click(); });
    ["#new-content", "#new-content-empty"].forEach((id) => qs(id, root)?.addEventListener("click", () => newContent()));
    qs("#pq-review", root)?.addEventListener("click", () => openReview(toReview(), paint));
    on("[data-off]", (b) => pick({ [b.dataset.off]: "all" }));
    on("[data-status]", (b) => pick({ status: b.dataset.status }));
    on("[data-more]", () => { ui.more += PAGE; paint(); });
    on("[data-clear]", () => pick({ q: "", period: "all", series: "all", status: "all" }));
    on("[data-open]", (b) => openPiece(b.dataset.open));
    on("[data-select]", (b) => openPiece(b.dataset.select));
    qs("#fd-search", root)?.addEventListener("input", (e) => {
      ui.q = e.target.value;
      clearTimeout(ui.qTimer);
      ui.qTimer = setTimeout(paint, 150);
    });
  };

  const follow = { sync: async () => {}, stop: () => {} };
  paint();
  Object.assign(follow, followFolder(root, brandId, { onUnmatched: (list) => { ui.unmatched = list; }, paint }));
  setPageGuide(() => startCreatorGuide(brandId));
  startCreatorGuideOnMount(brandId);
  const onContext = () => { useContext(); paint(); };
  document.addEventListener("nav:context", onContext);
  const off = onChange(() => { if (!document.querySelector(".pq-review")) paint(); });
  return () => { follow.stop(); off(); document.removeEventListener("nav:context", onContext); };
}
