// Creator, as a Finder (owner, 2026-12-29: "Jadiin create dan antrean jadi
// satu … ubah konsepnya kaya finder view ada grid, list, dsb dan mau
// kategorinya sama tahap2 nya jadi client ceknya gampang"). One window over
// every piece of the brand, from an idea to what's posted:
//   • the side: what waits on you, then the stages Ide → Tayang with how
//     many sit in each (js/stage-colors.js stageOf, the same everywhere),
//     then the feed, the footage and the numbers;
//   • the pieces as pictures, a list, or columns with a preview — the choice
//     stays on this device;
//   • a piece opens its page (js/views/creator.js) with "Berikutnya" along
//     this very list, and coming back lands where you were.
import { getBrand, getContent, listContent, listSeries, onChange, localISODate, isOwnBrand, canDo } from "../store.js";
import { icon } from "../icons.js";
import { qs, qsa, escapeHtml, openMenu, closeMenu } from "../dom.js";
import { t, getLang } from "../i18n.js";
import { createArtSVG } from "../create-art.js";
import { weekStart, addDays } from "../goal-roadmap.js";
import { STEP_KEYS, STEP_COLOR, stageOf } from "../stage-colors.js";
import { canSeePosting, canUsePosting, isClientView, isSoloBrand, postingState, stateColor, stateLabelOf, waitsOnMe, twinsAcross, reviewQueue, openNoteCount, approvedByLine, ensureVideoCodes, editorChip, clientSendMark, downloadCutOf, canDownloadCut, ownDownloadLabel } from "../posting.js";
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
import { statsHTML, sidebarGroups } from "./creator.js";
import { whenLabel, TYPE_ICON, tileHTML, ordered, loadThumbs, toolsHTML, wireTools, unmatchedHTML, followFolder, feedHTML, loadGrid, igOf, IG, openReview } from "./video-tools.js";

const VIEW_KEY = "finder:view";
const GROUP_KEY = "finder:group";
const VIEWS = [["grid", "grid"], ["list", "rows"], ["columns", "columns"]];
const STAGES = STEP_KEYS; // idea … upload, done
const PAGE = 48; // pieces per section before "Tampilkan lagi"
const readView = () => { try { return localStorage.getItem(VIEW_KEY) || "grid"; } catch { return "grid"; } };
const readGroup = () => { try { return localStorage.getItem(GROUP_KEY) || "stage"; } catch { return "stage"; } };
const isNarrow = () => !!window.matchMedia?.("(max-width: 860px)").matches;
const stageName = (k) => t(`cw.step.${k}`);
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
    .map((c) => ({ brand, c, stage: stageOf(c), state: posting ? postingState(c) : "none", twin: twins.get(c.id) || null }));
}
// The shelves on the side, in order. Pure over the items (tests/finder.test.mjs).
export function shelvesOf(items, { client = false, solo = false, posting = true, mine = null } = {}) {
  const n = (test) => items.filter(test).length;
  const out = [];
  if (posting && !solo) {
    out.push({ key: "check", n: n((x) => waiting(x, client)) });
    out.push({ key: "fix", n: n((x) => x.state === "revision") });
  }
  if (mine) out.push({ key: "mine", n: n((x) => x.stage !== "done" && mine(x.c)) });
  out.push({ key: "all", n: n((x) => x.stage !== "done") });
  STAGES.forEach((k) => out.push({ key: k, n: n((x) => x.stage === k), stage: true }));
  return out;
}
const waiting = (x, client) => (client ? x.state === "client" : waitsOnMe(x.c));
const onShelf = (x, key, { client, mine }) => (key === "check" ? waiting(x, client)
  : key === "fix" ? x.state === "revision"
  : key === "mine" ? x.stage !== "done" && mine(x.c)
  : key === "all" ? x.stage !== "done"
  : x.stage === key);

function rangeOf(period) {
  const today = localISODate();
  if (period === "week") { const a = weekStart(today); return [a, addDays(a, 6)]; }
  if (period === "next") { const a = addDays(weekStart(today), 7); return [a, addDays(a, 6)]; }
  if (period === "month") { const d = new Date(`${today.slice(0, 7)}-01T00:00:00`); d.setMonth(d.getMonth() + 1); d.setDate(0); return [`${today.slice(0, 7)}-01`, localISODate(d)]; }
  return null;
}
const SORTS = {
  date: null, // by day and hour, a trial right after its piece (ordered)
  updated: (a, b) => (b.c.updatedAt || 0) - (a.c.updatedAt || 0),
  name: (a, b) => (a.c.title || "").localeCompare(b.c.title || "", getLang(), { numeric: true }),
};
const postedDay = (x) => x.c.publishedDate || x.c.scheduleDate || "";
function sorted(list, sort, shelf) {
  if (SORTS[sort]) return [...list].sort(SORTS[sort]);
  if (shelf === "done") return [...list].sort((a, b) => postedDay(b).localeCompare(postedDay(a)));
  return ordered(list);
}

// Inside Edit, by what the video waits for; elsewhere by stage, week or series.
const EDIT_GROUPS = ["review", "client", "revision", "none"];
function sectionsOf(list, ui, { client, series }) {
  if (ui.shelf === "edit" && ui.group === "stage") {
    const groups = client ? ["client", "revision", "none"] : EDIT_GROUPS;
    const rest = list.filter((x) => !groups.includes(x.state));
    return [...groups.map((k) => ({ key: k, label: t(client ? `post.cst.${k}` : `fd.edit.${k}`), color: stateColor(k), items: list.filter((x) => x.state === k) })), { key: "rest", label: t("fd.edit.rest"), color: STEP_COLOR.edit, items: rest }];
  }
  if (ui.group === "stage") {
    if (STAGES.includes(ui.shelf)) return [{ key: ui.shelf, label: "", items: list }];
    return STAGES.map((k) => ({ key: k, label: stageName(k), color: STEP_COLOR[k], items: list.filter((x) => x.stage === k) }));
  }
  if (ui.group === "none" || ui.shelf === "done") return [{ key: "flat", label: "", items: list }];
  const by = new Map(list.map((x) => [x.c.id, x]));
  return sidebarGroups(list.map((x) => x.c), ui.group, series).map((g) => ({ key: g.key, html: g.label, items: g.items.map((c) => by.get(c.id)) }));
}

// ---- one piece, three ways ---------------------------------------------------
const stateChip = (x) => {
  const ed = hasCut(x.c) ? editorChip(x.c) : null;
  if (ed) return { color: ed.color, label: ed.label };
  if (!hasCut(x.c) || (x.state === "none")) return null;
  return { color: stateColor(x.state), label: stateLabelOf(x.c) };
};
const lateOf = (x) => x.stage !== "done" && !!x.c.scheduleDate && x.c.scheduleDate < localISODate();
const whenHTML = (x) => {
  const late = lateOf(x);
  const day = x.stage === "done" && x.c.publishedDate ? { ...x.c, scheduleDate: x.c.publishedDate } : x.c;
  return `<span class="fd-when ${late ? "is-late" : ""} ${day.scheduleDate ? "" : "is-faint"}">${late ? `<b>${escapeHtml(t("pq.late"))}</b> ` : ""}${escapeHtml(whenLabel(day))}</span>`;
};
const notesHTML = (c, long = false) => { const n = hasCut(c) ? openNoteCount(c) : 0; return n ? `<span class="fd-notes" title="${escapeHtml(t("post.appr.open", { n }))}">${icon("chat", { size: 13 })}${long ? escapeHtml(t("post.appr.open", { n })) : n}</span>` : ""; };
const codeHTML = (c) => { const code = videoCode(c); return code ? `<button type="button" class="fd-code" data-copy="${escapeHtml(code)}" title="${escapeHtml(t("post.code.copy"))}">${escapeHtml(code)}</button>` : ""; };
const coverHTML = (c, cls) => `<span class="${cls}" data-thumb="${escapeHtml(c.id)}" style="--pst:${STEP_COLOR[stageOf(c)]}">${icon(TYPE_ICON[typeOf(c)] || "play", { size: 18 })}</span>`;

const twinHTML = (x) => (x.twin ? `<span class="fd-twin" title="${escapeHtml(t("dc.mark.title"))}">${icon("copy", { size: 12 })}${escapeHtml(t("dc.mark", { code: videoCode(x.twin) || x.twin.title || "" }))}</span>` : "");

function rowHTML(x, ui) {
  const { c } = x;
  const chip = stateChip(x);
  const dlV = hasCut(c) && !isClientView(c) ? downloadCutOf(c) : null;
  const dl = dlV && canDownloadCut(c, dlV) ? ownDownloadLabel(c, dlV) : "";
  return `<li class="fd-row ${x.sub ? "is-trial" : ""} ${ui.view === "columns" && ui.picked === c.id ? "is-on" : ""}">
      <button type="button" class="fd-row-open" ${ui.view === "columns" ? `data-peek="${escapeHtml(c.id)}" aria-pressed="${ui.picked === c.id}"` : `data-open="${escapeHtml(c.id)}"`}>
        ${coverHTML(c, "fd-row-img")}
        <span class="fd-row-name"><b>${escapeHtml(c.title || t("common.untitled"))}</b><small>${escapeHtml([c.platform, c.format].filter(Boolean).join(" · "))}</small></span>
        <span class="fd-stage" style="--sc:${STEP_COLOR[x.stage]}"><i></i>${escapeHtml(stageName(x.stage))}</span>
        <span class="fd-row-state">${twinHTML(x)}${chip ? `<span style="--pst:${chip.color}"><i></i>${escapeHtml(chip.label)}</span>` : ""}${notesHTML(c)}</span>
        ${whenHTML(x)}
      </button>
      ${codeHTML(c)}
      ${dl ? `<button type="button" class="fd-row-dl" data-dl="${escapeHtml(c.id)}" data-vid="${escapeHtml(dlV.id)}" data-compact="1" title="${escapeHtml(dl)}" aria-label="${escapeHtml(dl)}">${icon("download", { size: 16 })}</button>` : `<span class="fd-row-dl" aria-hidden="true"></span>`}
    </li>`;
}

// Columns: the piece picked in the list, seen without leaving it.
function peekHTML(x) {
  if (!x) return `<div class="fd-peek is-empty"><p>${t("fd.peek.none")}</p></div>`;
  const { c } = x;
  const chip = stateChip(x);
  const mark = clientSendMark(c);
  const ok = hasCut(c) ? approvedByLine(c) : "";
  const about = (c.caption || c.idea || "").trim();
  return `<div class="fd-peek">
      <button type="button" class="fd-peek-img" data-open="${escapeHtml(c.id)}" aria-label="${escapeHtml(t("pqu.openPiece"))}">${coverHTML(c, "pq-g-img")}</button>
      <div class="fd-peek-info">
        <h3>${escapeHtml(c.title || t("common.untitled"))}</h3>
        <p class="fd-peek-line"><span class="fd-stage" style="--sc:${STEP_COLOR[x.stage]}"><i></i>${escapeHtml(stageName(x.stage))}</span>${chip ? `<span class="fd-stage" style="--sc:${chip.color}"><i></i>${escapeHtml(chip.label)}</span>` : ""}</p>
        <p class="fd-peek-line">${whenHTML(x)}${codeHTML(c)}</p>
        ${twinHTML(x)}
        ${ok ? `<p class="fd-peek-ok">${icon("check", { size: 14 })}${escapeHtml(ok)}</p>` : ""}
        ${mark ? `<p class="fd-peek-line">${escapeHtml(mark.label)}</p>` : ""}
        ${notesHTML(c, true)}
        ${about ? `<p class="fd-peek-about">${escapeHtml(about.slice(0, 260))}${about.length > 260 ? "…" : ""}</p>` : ""}
        <button type="button" class="cl-cta" data-open="${escapeHtml(c.id)}"><span>${t("fd.open")}</span><span class="cl-cta-dot">${icon("arrowRight", { size: 16 })}</span></button>
      </div>
    </div>`;
}

const sectionHTML = (s, ui, inner, left) => `<section class="fd-sec">
    ${s.label || s.html ? `<h2 class="fd-sec-head">${s.color ? `<i style="--sc:${s.color}"></i>` : ""}<span>${s.html || escapeHtml(s.label)}</span><small>${s.items.length}</small></h2>` : ""}
    ${inner}
    ${left > 0 ? `<button type="button" class="btn btn-secondary btn-sm fd-more" data-more="${escapeHtml(s.key)}">${t("fd.more", { n: Math.min(left, PAGE) })}</button>` : ""}
  </section>`;

function piecesHTML(sections, ui, emptyKey) {
  const full = sections.filter((s) => s.items.length);
  if (!full.length) {
    const q = ui.q.trim();
    const filtered = q || ui.period !== "all";
    return `<div class="fd-empty">${icon(q ? "search" : "check", { size: 22 })}<p>${q ? escapeHtml(t("pq.search.none", { q })) : t(ui.period !== "all" ? "fd.empty.period" : emptyKey)}</p>${filtered ? `<button type="button" class="btn btn-secondary btn-sm" data-clear>${t("fd.clear")}</button>` : ui.shelf !== "all" ? `<button type="button" class="btn btn-secondary btn-sm" data-shelf="all">${t("fd.seeAll")}</button>` : ""}</div>`;
  }
  const cut = (s) => s.items.slice(0, ui.more[s.key] || PAGE);
  if (ui.view === "grid") return full.map((s) => { const list = cut(s); return sectionHTML(s, ui, `<div class="pq-gal">${list.map((x) => tileHTML({ ...x, finder: true })).join("")}</div>`, s.items.length - list.length); }).join("");
  const rows = full.map((s) => { const list = cut(s); return sectionHTML(s, ui, `<ul class="fd-rows">${list.map((x) => rowHTML(x, ui)).join("")}</ul>`, s.items.length - list.length); }).join("");
  if (ui.view === "list") return `<div class="fd-table">${rows}</div>`;
  const all = full.flatMap((s) => s.items);
  return `<div class="fd-cols"><div class="fd-table is-narrow">${rows}</div>${peekHTML(all.find((x) => x.c.id === ui.picked) || all[0])}</div>`;
}

function sideHTML(shelves, ui, extra) {
  const row = (s) => `<button type="button" class="fd-shelf ${ui.shelf === s.key ? "is-on" : ""} ${s.key === "check" && s.n ? "is-hot" : ""}" data-shelf="${s.key}" aria-current="${ui.shelf === s.key}">
      ${s.stage ? `<i class="fd-dot" style="--sc:${STEP_COLOR[s.key]}"></i>` : icon(SHELF_ICON[s.key] || "layers", { size: 17 })}
      <span>${escapeHtml(s.stage ? stageName(s.key) : t(`fd.shelf.${s.key}${ui.client && (s.key === "fix" || s.key === "check") ? ".cl" : ""}`))}</span>${s.n === null || s.n === undefined ? "" : `<b>${s.n}</b>`}
    </button>`;
  const lead = shelves.filter((s) => !s.stage), stages = shelves.filter((s) => s.stage);
  return `<nav class="fd-side" aria-label="${escapeHtml(t("fd.side"))}">
      <div class="fd-shelves">${lead.map(row).join("")}</div>
      <div class="fd-shelves is-stages">${stages.map(row).join("")}</div>
      ${extra.length ? `<div class="fd-shelves is-extra">${extra.map((key) => row({ key })).join("")}</div>` : ""}
    </nav>`;
}
const SHELF_ICON = { check: "eye", fix: "edit", mine: "users", all: "layers", feed: "instagram", footage: "film", stats: "chart" };
const EMPTY = { check: "fd.empty.check", fix: "fd.empty.fix", mine: "pq.mine.empty", all: "fd.empty.all" };

export function render(root, { brandId }) {
  const posting = canSeePosting(brandId);
  const client = posting && isClientView(brandId);
  const works = posting && canUsePosting(brandId);
  const readOnly = !canDo(brandId, "create", "edit");
  const back = recall() || {};
  const ui = {
    shelf: back.shelf || "", view: readView(), q: back.q || "", period: back.period || "all", sort: back.sort || "date",
    group: back.group || readGroup(), more: back.more || {}, picked: back.picked || "",
    client, unmatched: [], fbOpen: new Set(back.fbOpen || []),
  };

  const newContent = (defaults = {}) => openContentEditor({
    brandId, stay: true, defaults: { status: "idea", ...defaults },
    onSaved: (made) => {
      const newest = made || [...listContent(brandId)].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0];
      if (newest) location.hash = `#/brand/${brandId}/content/creator/${newest.id}`;
    },
  });
  const useContext = () => { const ctx = consumeNavContext(); if (ctx?.intent === "new-content") setTimeout(() => newContent(ctx.defaults || {}), 0); if (ctx?.shelf) ui.shelf = ctx.shelf; };
  useContext();

  // This brand's own; the Kalender's review button lists every brand's.
  const toReview = () => reviewQueue().filter((x) => x.brand.id === brandId);
  let row = []; // the pieces on screen, in order: what "Berikutnya" walks
  const paint = () => {
    const brand = getBrand(brandId);
    if (!brand) { location.hash = "#/"; return; }
    if (works) ensureVideoCodes(); // a piece made since: it gets its number now
    const items = finderItems(brandId);
    const series = listSeries(brandId);
    const usual = usualOf(brand);
    // Someone with work handed to them opens on just that (owner,
    // 2026-12-18); the brand's owner sees everything.
    const isMineHere = (c) => isMine(c, myUid(), usual) || (!!c.trialOf && isMine(getContent(c.trialOf), myUid(), usual));
    const mine = !isOwnBrand(brand) && items.some((x) => isMineHere(x.c)) ? isMineHere : null;
    const shelves = shelvesOf(items, { client, solo: isSoloBrand(brand), posting, mine });
    const extra = [...(works ? ["feed"] : []), ...(works && showsFootage(brandId) ? ["footage"] : []), "stats"];
    if (!ui.shelf || ![...shelves.map((s) => s.key), ...extra].includes(ui.shelf)) {
      const n = (key) => shelves.find((s) => s.key === key)?.n || 0;
      ui.shelf = client && n("check") ? "check" : n("mine") ? "mine" : "all";
    }
    if (ui.group === "series" && !series.length) ui.group = "stage";
    if (ui.view === "columns" && isNarrow()) ui.view = "list";
    const isExtra = extra.includes(ui.shelf);
    const range = rangeOf(ui.period);
    const list = isExtra ? [] : sorted(items.filter((x) => onShelf(x, ui.shelf, { client, mine: isMineHere })
      && (!range || (x.c.scheduleDate && x.c.scheduleDate >= range[0] && x.c.scheduleDate <= range[1]))
      && (!ui.q.trim() || matchesQuery([videoCode(x.c), x.c.title, x.c.idea, x.c.caption], ui.q))), ui.sort, ui.shelf);
    const sections = isExtra ? [] : sectionsOf(list, ui, { client, series });
    row = sections.flatMap((s) => s.items.map((x) => x.c.id));
    if (ui.view === "columns" && !row.includes(ui.picked)) ui.picked = row[0] || "";
    const { shelf, q, period, sort, group, more, picked } = ui;
    remember({ shelf, q, period, sort, group, more, picked, fbOpen: [...ui.fbOpen] });

    // Typing in the search box survives the repaint: same box, same caret.
    const box = qs("#fd-search", root);
    const typing = box && document.activeElement === box ? box.selectionStart : null;
    const strip = qs(".fd-side", root)?.scrollLeft || 0;
    const colTop = qs(".fd-cols .fd-table", root)?.scrollTop || 0;
    const reviewN = works ? toReview().length : 0;
    const name = isExtra || !STAGES.includes(ui.shelf) ? t(`fd.shelf.${ui.shelf}${client && (ui.shelf === "fix" || ui.shelf === "check") ? ".cl" : ""}`) : stageName(ui.shelf);
    const opt = (key, value, label) => `<option value="${value}" ${ui[key] === value ? "selected" : ""}>${escapeHtml(label)}</option>`;
    root.innerHTML = `
      <div class="fd">
        <div class="cw-head">
          <div class="cw-head-title"><span class="cw-head-art">${createArtSVG("creator")}</span><h1>${t("contentOs.tab.creator")}</h1></div>
          <div class="cw-head-actions">
            ${guideVideoButtonHTML("creator")}
            ${readOnly ? "" : `<button type="button" class="btn cw-week is-hot" id="cr-week-plan">${icon("sparkle", { size: 15 })}<span>${t("chat.week.button")}</span><span class="btn-cost">${t("chat.week.cost")}</span></button>
            <button type="button" class="cl-cta" id="new-content"><span>${t("cl.new")}</span><span class="cl-cta-dot">${icon("plus", { size: 18 })}</span></button>`}
          </div>
        </div>
        ${posting ? `<div class="fd-tools">${toolsHTML(brandId)}${works && reviewN ? `<button type="button" class="cl-cta fd-review" id="pq-review"><span>${t("pq.review", { n: reviewN })}</span><span class="cl-cta-dot pq-dot">${icon("play", { size: 16 })}</span></button>` : ""}</div>` : ""}
        ${unmatchedHTML(ui.unmatched)}
        <div class="fd-window">
          ${sideHTML(shelves, ui, extra)}
          <div class="fd-main">
            <div class="fd-bar">
              <h2 class="fd-title">${escapeHtml(name)}${isExtra ? "" : ` <small>${list.length}</small>`}</h2>
              ${isExtra ? "" : `
              <div class="search-box fd-search">${icon("search", { size: 16 })}<input class="input" id="fd-search" type="search" autocomplete="off" aria-label="${escapeHtml(t("fd.search"))}" placeholder="${escapeHtml(t("pq.search.ph"))}" value="${escapeHtml(ui.q)}" /></div>
              <button type="button" class="btn btn-secondary fd-arrange" id="fd-arrange" aria-haspopup="true">${icon("sliders", { size: 15 })}<span>${t("fd.arrange")}</span>${ui.period !== "all" || ui.sort !== "date" || ui.group !== "stage" ? `<i class="fd-dot" style="--sc:var(--accent)"></i>` : ""}</button>
              <div class="segmented fd-views" role="group" aria-label="${escapeHtml(t("fd.views"))}">${VIEWS.map(([key, ic]) => `<button type="button" data-view="${key}" class="${ui.view === key ? "active" : ""}" aria-pressed="${ui.view === key}" title="${escapeHtml(t(`fd.view.${key}`))}">${icon(ic, { size: 16 })}<span>${t(`fd.view.${key}`)}</span></button>`).join("")}</div>`}
            </div>
            ${ui.shelf === "stats" ? statsHTML(items.map((x) => x.c)) : ui.shelf === "feed" ? feedHTML(brandId) : ui.shelf === "footage" ? bankHTML(brandId, ui, { whenLabel })
              : items.length ? piecesHTML(sections, ui, EMPTY[ui.shelf] || "fd.empty.stage") : `<div class="cw-empty"><span class="cw-empty-art">${createArtSVG("creator")}</span><h2>${t("cr.empty.title")}</h2><p>${t("cr.empty.body")}</p>${readOnly ? "" : `<button type="button" class="cl-cta" id="new-content-empty"><span>${t("cl.new")}</span><span class="cl-cta-dot">${icon("plus", { size: 18 })}</span></button>`}</div>`}
          </div>
        </div>
      </div>`;
    if (typing !== null) {
      const again = qs("#fd-search", root);
      if (again) { again.focus(); again.setSelectionRange(typing, typing); }
    }
    const side = qs(".fd-side", root);
    if (side) {
      side.scrollLeft = strip;
      // On a phone the side is a strip: the picked shelf stays in sight.
      const on = qs(".fd-shelf.is-on", side), a = side.getBoundingClientRect(), b = on?.getBoundingClientRect();
      if (b && (b.left < a.left || b.right > a.right)) side.scrollLeft += b.left - a.left - 16;
    }
    const col = qs(".fd-cols .fd-table", root);
    if (col) col.scrollTop = colTop;
    wire(opt);
    loadThumbs(root, brandId);
    if (ui.shelf === "footage") wireBank(root, ui, paint);
    if (ui.shelf === "feed" && igOf(brand) && canUseInstagramApi()) {
      const before = IG.get(brandId);
      loadGrid(brandId).then((g) => { if (g && g !== before && ui.shelf === "feed" && root.isConnected) paint(); });
    }
  };

  const openPiece = (id) => {
    if (row.includes(id)) setRow(row, qs(".fd-title", root)?.firstChild?.textContent.trim() || "");
    // A piece at Edit with a video opens on the video itself.
    const c = getContent(id);
    go(`#/brand/${brandId}/content/creator/${id}`, { contentId: id, quiet: true, ...(posting && hasCut(c) && stageOf(c) === "edit" ? { step: "edit" } : {}) });
  };
  // Period, order and grouping in one small menu: three plain lists.
  const openArrange = (btn, opt) => {
    const r = btn.getBoundingClientRect();
    const menu = openMenu(btn, { className: "fd-arrange-menu", top: r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - 276)) });
    if (!menu) return;
    const field = (key, options) => `<label><span>${t(`fd.${key}`)}</span><select class="input" data-set="${key}">${options.map(([v, l]) => opt(key, v, l)).join("")}</select></label>`;
    menu.innerHTML = `${field("period", ["all", "week", "next", "month"].map((v) => [v, t(`pq.period.${v}`)]))}
      ${field("sort", Object.keys(SORTS).map((v) => [v, t(`fd.sort.${v}`)]))}
      ${field("group", ["stage", "week", ...(listSeries(brandId).length ? ["series"] : []), "none"].map((v) => [v, t(`fd.group.${v}`)]))}`;
    qsa("[data-set]", menu).forEach((sel) => sel.addEventListener("change", () => {
      ui[sel.dataset.set] = sel.value;
      ui.more = {};
      if (sel.dataset.set === "group") { try { localStorage.setItem(GROUP_KEY, sel.value); } catch { /* this visit only */ } };
      paint();
    }));
  };
  const wire = (opt) => {
    wireHelpButtons(root);
    wireTools(root, brandId, { sync: (...a) => follow.sync(...a), paint });
    qs("#cr-week-plan", root)?.addEventListener("click", (e) => openWeekPlanMenu(e.currentTarget, brandId));
    ["#new-content", "#new-content-empty"].forEach((id) => qs(id, root)?.addEventListener("click", () => newContent()));
    qs("#pq-review", root)?.addEventListener("click", () => openReview(toReview(), paint));
    qs("#fd-arrange", root)?.addEventListener("click", (e) => openArrange(e.currentTarget, opt));
    qsa("[data-shelf]", root).forEach((b) => b.addEventListener("click", () => {
      ui.shelf = b.dataset.shelf;
      ui.more = {};
      closeMenu();
      paint();
      // A shelf starts at its top: no scrolling back up through the last one.
      const top = qs(".fd-window", root)?.getBoundingClientRect().top ?? 0;
      const bar = document.querySelector(".topbar")?.getBoundingClientRect().bottom || 0;
      if (top < bar) window.scrollTo({ top: window.scrollY + top - bar - 10, behavior: "instant" });
    }));
    qsa("[data-view]", root).forEach((b) => b.addEventListener("click", () => { ui.view = b.dataset.view; try { localStorage.setItem(VIEW_KEY, ui.view); } catch { /* this visit only */ } paint(); }));
    qsa("[data-more]", root).forEach((b) => b.addEventListener("click", () => { ui.more[b.dataset.more] = (ui.more[b.dataset.more] || PAGE) + PAGE; paint(); }));
    qs("[data-clear]", root)?.addEventListener("click", () => { ui.q = ""; ui.period = "all"; paint(); });
    qsa("[data-open]", root).forEach((b) => b.addEventListener("click", () => openPiece(b.dataset.open)));
    qsa("[data-select]", root).forEach((b) => b.addEventListener("click", () => openPiece(b.dataset.select)));
    qsa("[data-peek]", root).forEach((b) => {
      b.addEventListener("click", () => { if (ui.picked === b.dataset.peek) return; ui.picked = b.dataset.peek; paint(); qs(`[data-peek="${CSS.escape(ui.picked)}"]`, root)?.focus({ preventScroll: true }); });
      b.addEventListener("dblclick", () => openPiece(b.dataset.peek));
      // The arrows walk the column, Enter opens — as in the Finder.
      b.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && ui.picked === b.dataset.peek) { e.preventDefault(); openPiece(b.dataset.peek); return; }
        const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
        const next = step ? row[row.indexOf(b.dataset.peek) + step] : null;
        if (!next) return;
        e.preventDefault();
        ui.picked = next;
        paint();
        qs(`[data-peek="${CSS.escape(next)}"]`, root)?.focus();
      });
    });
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
  return () => { follow.stop(); off(); document.removeEventListener("nav:context", onContext); closeMenu(); };
}
