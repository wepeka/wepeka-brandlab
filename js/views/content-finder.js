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
// Pictures or a list; a filter for the dates and the series; the feed, the
// footage and the numbers behind their own tabs. A piece opens its page
// (js/views/creator.js) with "Berikutnya" along this very list, and coming
// back lands where you were.
import { getBrand, getContent, listContent, listSeries, onChange, localISODate, isOwnBrand, canDo } from "../store.js";
import { icon } from "../icons.js";
import { qs, qsa, escapeHtml } from "../dom.js";
import { t } from "../i18n.js";
import { createArtSVG } from "../create-art.js";
import { weekStart, addDays } from "../goal-roadmap.js";
import { STEP_COLOR, stageOf } from "../stage-colors.js";
import { canSeePosting, canUsePosting, isClientView, isSoloBrand, isWepekaDesk, teamOn, clientsOf, clientTeam, postingState, stateColor, stateLabelOf, waitsOnMe, twinsAcross, reviewQueue, openNoteCount, ensureVideoCodes, editorChip, downloadCutOf, canDownloadCut, ownDownloadLabel } from "../posting.js";
import { canUseInstagramApi } from "../account.js";
import { videoCode } from "../video-codes.js";
import { showsFootage, bankHTML, wireBank, footageCount } from "../footage-bank.js";
import { matchesQuery } from "../search-text.js";
import { isMine, usualOf } from "../tugas.js";
import { myUid } from "../tugas-ui.js";
import { consumeNavContext, go } from "../nav-context.js";
import { remember, recall, setRow } from "../view-memory.js";
import { openWeekPlanMenu } from "../consultant-panel.js";
import { openContentEditor } from "./content-editor.js";
import { guideVideoButtonHTML } from "../guide-videos.js";
import { wireHelpButtons } from "../help.js";
import { setPageGuide } from "../section-guide.js";
import { startCreatorGuide, startCreatorGuideOnMount } from "../guides/creator-guide.js";
import { statsHTML } from "./creator.js";
import { whenLabel, TYPE_ICON, tileHTML, ordered, loadThumbs, toolsHTML, wireTools, unmatchedHTML, followFolder, feedHTML, loadGrid, igOf, IG, openReview } from "./video-tools.js";

const VIEW_KEY = "finder:view";
const VIEWS = [["grid", "grid"], ["list", "rows"]];
const PERIODS = ["all", "week", "next", "month"];
const PAGE = 48; // pieces before "Tampilkan lagi"
const readView = () => { try { return localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid"; } catch { return "grid"; } };
const typeOf = (c) => c.posting?.type || { Reels: "reels", Carousel: "carousel", "Static Post": "foto", Story: "story" }[c.format] || "reels";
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
  if (stage === "edit") return ["review", "client", "revision"].includes(s) ? s : "edit";
  if (stage === "upload") return s === "scheduled" ? s : "ready";
  return stage;
}
const PLAN = ["idea", "script", "shoot", "edit"];
// The chips, in the order the work goes. A client's own first: what waits on them.
export function chipsOf(items, { client = false, solo = false, posting = true, hasClient = false } = {}) {
  const has = (k) => items.some((x) => x.slot === k);
  const keys = client ? ["client", "revision", "ready", "scheduled", "published", ...PLAN]
    : [...PLAN, "review", "client", "revision", "ready", "scheduled", "published"].filter((k) => has(k)
      || (k === "client" ? hasClient && !solo : ["review", "revision"].includes(k) ? posting && !solo : k !== "scheduled" || posting));
  return keys.map((key) => ({ key, n: items.filter((x) => x.slot === key).length }));
}
const periodName = (k) => t(k === "all" ? "fd.period.all" : `pq.period.${k}`);
const slotColor = (k) => STEP_COLOR[k] || stateColor(k);
const slotName = (k, client) => t(PLAN.includes(k) ? `cw.step.${k}` : client && ["client", "revision"].includes(k) ? `fd.s.${k}.cl` : `fd.s.${k}`);
// What a tile says: its chip's word, unless there's more to tell (an hour, a failed post).
const slotLabel = (x, client) => (["scheduled", "published"].includes(x.slot) && hasCut(x.c) && x.state !== "none" ? stateLabelOf(x.c) : slotName(x.slot, client));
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
  const color = ed ? ed.color : slotColor(x.slot);
  return `<li class="fd-row ${x.sub ? "is-trial" : ""}">
      <button type="button" class="fd-row-open" data-open="${escapeHtml(c.id)}">
        <span class="fd-row-img" data-thumb="${escapeHtml(c.id)}" style="--pst:${color}">${icon(TYPE_ICON[typeOf(c)] || "play", { size: 18 })}</span>
        <span class="fd-row-name"><b>${escapeHtml(c.title || t("common.untitled"))}</b><small>${escapeHtml([c.platform, c.format].filter(Boolean).join(" · "))}</small></span>
        <span class="fd-row-state"><span style="--pst:${color}"><i></i>${escapeHtml(ed ? ed.label : slotLabel(x, ui.client))}</span>${notesHTML(c)}${twinHTML(x)}</span>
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
  return `<div class="pq-gal">${shown.map((x) => tileHTML({ ...x, mine: ui.mine, finder: true, label: slotLabel(x, ui.client), color: slotColor(x.slot) })).join("")}</div>${more}`;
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
  const paint = () => {
    const brand = getBrand(brandId);
    if (!brand) { location.hash = "#/"; return; }
    if (works) ensureVideoCodes(); // a piece made since: it gets its number now
    const every = finderItems(brandId);
    const series = listSeries(brandId);
    const tabs = ["list", ...(works ? ["feed"] : []), ...(works && showsFootage(brandId) ? ["footage"] : []), "stats"];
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
    const chips = chipsOf(items, { client, solo: isSoloBrand(brand), posting, hasClient: isWepekaDesk() || teamOn(brand) || clientsOf(brand).length > 0 });
    if (ui.status !== "all" && !chips.some((x) => x.key === ui.status)) ui.status = "all";
    const list = sorted(items.filter((x) => (ui.status === "all" ? inAll(x) : x.slot === ui.status)), ui.status);
    row = ui.tab === "list" ? list.map((x) => x.c.id) : [];
    rowName = ui.status === "all" ? t("fd.all") : slotName(ui.status, client);
    const { tab, status, q, period, scope, more } = ui;
    remember({ tab, status, q, period, series: ui.series, scope, more, fbOpen: [...ui.fbOpen] });

    // Typing in the search box survives the repaint: same box, same caret.
    const box = qs("#fd-search", root);
    const typing = box && document.activeElement === box ? box.selectionStart : null;
    const strip = qs(".pq-filters", root)?.scrollLeft || 0;
    const reviewN = works ? toReview().length : 0;
    const chip = (key, label, n, color, hot) => `<button type="button" class="pq-filter ${ui.status === key ? "is-on" : ""} ${hot ? "is-hot" : ""} ${n ? "" : "is-zero"}" data-status="${key}" aria-pressed="${ui.status === key}" style="--pst:${color}">${key === "all" ? "" : "<i></i>"}${escapeHtml(label)}<b>${n}</b></button>`;
    const seg = (kind, on, keys, label) => `<div class="segmented pq-seg" role="group">${keys.map((k) => `<button type="button" data-${kind}="${k}" class="${on === k ? "active" : ""}" aria-pressed="${on === k}">${escapeHtml(label(k))}</button>`).join("")}</div>`;
    root.innerHTML = `
      <div class="pq fd">
        <div class="calx-head">
          <div class="calx-head-title">
            <span class="cw-head-art">${createArtSVG("creator")}</span>
            <div class="calx-head-text"><h1>${t("contentOs.tab.creator")}</h1><p class="calx-head-what">${client ? escapeHtml(t("fd.lead.cl", { team: clientTeam(brandId) })) : t("fd.lead")}</p></div>
          </div>
          <div class="pq-actions">
            ${works && reviewN ? `<button type="button" class="cl-cta fd-review" id="pq-review"><span>${t("pq.review", { n: reviewN })}</span><span class="cl-cta-dot pq-dot">${icon("play", { size: 16 })}</span></button>` : ""}
            ${readOnly ? "" : `<button type="button" class="cl-cta" id="new-content"><span>${t("cl.new")}</span><span class="cl-cta-dot">${icon("plus", { size: 18 })}</span></button>`}
          </div>
        </div>
        <div class="fd-tools">
          ${readOnly ? "" : `<button type="button" class="btn cw-week is-hot" id="cr-week-plan">${icon("sparkle", { size: 15 })}<span>${t("chat.week.button")}</span><span class="btn-cost">${t("chat.week.cost")}</span></button>`}
          ${posting ? toolsHTML(brandId) : ""}
          ${guideVideoButtonHTML("creator")}
        </div>
        ${unmatchedHTML(ui.unmatched)}
        ${own.length && ui.tab === "list" ? `<div class="pq-scope">
          <div class="segmented pq-seg" role="group" aria-label="${escapeHtml(t("pq.mine.aria"))}">${[["mine", t("tg.home.pill"), ownOpen], ["all", t("fd.all"), 0]].map(([k, label, n]) => `<button type="button" data-scope="${k}" class="${(k === "mine") === ui.mine ? "active" : ""}" aria-pressed="${(k === "mine") === ui.mine}">${escapeHtml(label)}${n ? ` <b>${n}</b>` : ""}</button>`).join("")}</div>
          ${othersWait ? `<button type="button" class="pq-scope-check" data-scope="all" data-scope-status="${client ? "client" : "review"}">${escapeHtml(t("pq.mine.check", { n: othersWait }))}${icon("arrowRight", { size: 13 })}</button>` : ""}
        </div>` : ""}
        <div class="pq-bar">
          ${seg("tab", ui.tab, tabs, (k) => t(`fd.tab.${k}`))}
          ${ui.tab === "list" ? `${seg("period", ui.period, PERIODS, periodName)}
          <div class="fd-find">
            <div class="search-box pq-search">${icon("search", { size: 16 })}<input class="input" id="fd-search" type="search" autocomplete="off" aria-label="${escapeHtml(t("fd.search"))}" placeholder="${escapeHtml(t("pq.search.ph"))}" value="${escapeHtml(ui.q)}" /></div>
            <select class="input fd-pick is-period ${ui.period === "all" ? "" : "is-on"}" id="fd-period" aria-label="${escapeHtml(t("fd.period"))}">${PERIODS.map((k) => `<option value="${k}" ${ui.period === k ? "selected" : ""}>${escapeHtml(periodName(k))}</option>`).join("")}</select>
            ${series.length ? `<select class="input fd-pick ${ui.series === "all" ? "" : "is-on"}" id="fd-series" aria-label="${escapeHtml(t("fd.series"))}">${[["all", t("fd.series.all")], ...series.map((s) => [s.id, s.name || t("common.untitled")]), ["none", t("cr.sr.none")]].map(([v, label]) => `<option value="${escapeHtml(v)}" ${ui.series === v ? "selected" : ""}>${escapeHtml(label)}</option>`).join("")}</select>` : ""}
            <div class="segmented fd-views" role="group" aria-label="${escapeHtml(t("fd.views"))}">${VIEWS.map(([key, ic]) => `<button type="button" data-view="${key}" class="${ui.view === key ? "active" : ""}" aria-pressed="${ui.view === key}" title="${escapeHtml(t(`fd.view.${key}`))}" aria-label="${escapeHtml(t(`fd.view.${key}`))}">${icon(ic, { size: 16 })}</button>`).join("")}</div>
          </div>` : ""}
        </div>
        ${ui.tab === "stats" ? statsHTML(every.map((x) => x.c)) : ui.tab === "feed" ? feedHTML(brandId) : ui.tab === "footage" ? bankHTML(brandId, ui, { whenLabel })
          : every.length ? `<div class="pq-filters" role="group" aria-label="${escapeHtml(t("pq.filterLabel"))}">${chip("all", t("pq.f.all"), items.filter(inAll).length, "var(--text)")}${chips.map(({ key, n }) => chip(key, slotName(key, client), n, slotColor(key), items.some((x) => x.slot === key && waiting(x, client)))).join("")}</div>${piecesHTML(list, ui)}`
            : `<div class="cw-empty"><span class="cw-empty-art">${createArtSVG("creator")}</span><h2>${t("cr.empty.title")}</h2><p>${t("cr.empty.body")}</p>${readOnly ? "" : `<button type="button" class="cl-cta" id="new-content-empty"><span>${t("cl.new")}</span><span class="cl-cta-dot">${icon("plus", { size: 18 })}</span></button>`}</div>`}
      </div>`;
    if (typing !== null) {
      const again = qs("#fd-search", root);
      if (again) { again.focus(); again.setSelectionRange(typing, typing); }
    }
    // On a phone the chips are a strip: the picked one stays in sight.
    const bar = qs(".pq-filters", root);
    if (bar) {
      bar.scrollLeft = strip;
      const a = bar.getBoundingClientRect(), b = qs(".pq-filter.is-on", bar)?.getBoundingClientRect();
      if (b && (b.left < a.left || b.right > a.right)) bar.scrollLeft += b.left - a.left - 16;
    }
    wire();
    loadThumbs(root, brandId);
    if (ui.tab === "footage") wireBank(root, ui, paint);
    if (ui.tab === "feed" && igOf(brand) && canUseInstagramApi()) {
      const before = IG.get(brandId);
      loadGrid(brandId).then((g) => { if (g && g !== before && ui.tab === "feed" && root.isConnected) paint(); });
    }
  };

  const openPiece = (id) => {
    if (row.includes(id)) setRow(row, rowName);
    // A piece at Edit with a video opens on the video itself.
    const c = getContent(id);
    go(`#/brand/${brandId}/content/creator/${id}`, { contentId: id, quiet: true, ...(posting && hasCut(c) && stageOf(c) === "edit" ? { step: "edit" } : {}) });
  };
  const wire = () => {
    wireHelpButtons(root);
    wireTools(root, brandId, { sync: (...a) => follow.sync(...a), paint });
    const on = (sel, fn) => qsa(sel, root).forEach((b) => b.addEventListener("click", () => fn(b)));
    const pick = (change) => { Object.assign(ui, { more: PAGE }, change); paint(); };
    qs("#cr-week-plan", root)?.addEventListener("click", (e) => openWeekPlanMenu(e.currentTarget, brandId));
    ["#new-content", "#new-content-empty"].forEach((id) => qs(id, root)?.addEventListener("click", () => newContent()));
    qs("#pq-review", root)?.addEventListener("click", () => openReview(toReview(), paint));
    on("[data-tab]", (b) => pick({ tab: b.dataset.tab }));
    on("[data-scope]", (b) => pick({ scope: b.dataset.scope, status: b.dataset.scopeStatus || "all" }));
    on("[data-period]", (b) => pick({ period: b.dataset.period }));
    on("[data-status]", (b) => pick({ status: b.dataset.status }));
    on("[data-view]", (b) => { try { localStorage.setItem(VIEW_KEY, b.dataset.view); } catch { /* this visit only */ } ui.view = b.dataset.view; paint(); });
    on("[data-more]", () => { ui.more += PAGE; paint(); });
    on("[data-clear]", () => pick({ q: "", period: "all", series: "all", status: "all" }));
    on("[data-open]", (b) => openPiece(b.dataset.open));
    on("[data-select]", (b) => openPiece(b.dataset.select));
    qs("#fd-series", root)?.addEventListener("change", (e) => pick({ series: e.target.value }));
    qs("#fd-period", root)?.addEventListener("change", (e) => pick({ period: e.target.value }));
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
