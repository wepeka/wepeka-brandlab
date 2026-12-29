import { getBrand, listContent, getContent, listCampaigns, listSeries, getSettings, onChange, archiveContent, deleteContent, updateContent, trashContentBatch, TRASH_DAYS, METRIC_KEYS, STATUS_LABELS, FUNNELS, performanceCheckDue, performanceHasNumbers } from "../store.js";
import { postingBadgeHTML } from "../posting.js";
import { computeContentMetrics, HEALTH_LABEL, isHealthy } from "../formulas.js";
import { icon, platformIcon } from "../icons.js";
import { formatNumber, formatPercent, formatDate, debounce, resizeImageFile, qs, qsa, toast, openMenu, closeMenu, escapeHtml as escapeText, loadingHTML, wireClickableCards } from "../dom.js";
import { openContentEditor } from "./content-editor.js";
import { confirmDialog, openModal, closeOverlay } from "../modals.js";
import { openInstagramImportPicker } from "./instagram-import.js";
import { openReportModal } from "./report.js";
import { syncInstagramPerformance, refreshInstagramNow } from "../instagram-sync.js";
import { igRef, igViaVault } from "../instagram.js";
import { canUseInstagramApi } from "../account.js";
import { analyzeScreenshot } from "../ocr.js";
import { extractInsightsFromImage, hasAiKey, AiApiError } from "../ai.js";
import { analyzeRetention, retentionVerdict, hasRetentionData, normalizeRetention, ratingLabel } from "../retention.js";
import { getMode } from "../mode.js";
import { t, campaignDisplayName } from "../i18n.js";
import { helpButtonHTML, wireHelpButtons } from "../help.js";
import { guideVideoButtonHTML } from "../guide-videos.js";
import { consumeNavContext } from "../nav-context.js";
import { remember, recall } from "../view-memory.js";
import { funnelShort } from "../funnel-field.js";
import { aiReportButtonHTML } from "../ai-report.js";
import { openScriptBulkPdf } from "../script-pdf.js";
import { appIconSVG } from "../app-icons.js";
import { PLATFORM_CARDS, platformLink, platformCardName as platformName } from "../platforms.js";
import { metaBreakdown } from "../meta-breakdown.js";

// "Rincian dari Meta" on top of Isi angka: Instagram organic · from ads ·
// Facebook · total (js/meta-breakdown.js). Read-only; the boxes below stay
// the owner's own numbers.
function breakdownHTML(c) {
  const b = metaBreakdown(c);
  if (!b) return "";
  const n = (v) => (v === null || v === undefined ? "–" : formatNumber(v));
  const rows = (o, keys) => keys.map((k) => `<div class="bd-row"><span>${t(`store.metric.${k}`)}</span><b>${n(o?.[k])}</b></div>`).join("");
  const viaFb = getBrand(c.brandId)?.instagram?.via === "facebook";
  const adsBody = b.ads
    ? (b.ads.views || b.ads.likes || b.ads.comments ? rows(b.ads, ["views", "likes", "comments"]) : `<p class="bd-note">${t("bd.notBoosted")}</p>`)
    : `<p class="bd-note">${t(viaFb ? "bd.adsSoon" : "bd.adsViaFb")}</p>`;
  return `<section class="bd" aria-label="${escapeText(t("bd.title"))}">
    <div class="bd-head"><b>${t("bd.title")}</b><small>${t("bd.sub")}</small></div>
    <div class="bd-cols">
      <div class="bd-col is-ig"><div class="bd-tag">${icon("instagram", { size: 13 })}${t("bd.ig")}</div>${rows(b.ig, ["views", "reach", "likes", "comments", "shares", "saves"])}</div>
      <div class="bd-col is-ads"><div class="bd-tag">${icon("megaphone", { size: 13 })}${t("bd.ads")}</div>${adsBody}</div>
      <div class="bd-col is-fb"><div class="bd-tag">${icon("facebook", { size: 13 })}${t("bd.fb")}</div>${b.fb ? rows(b.fb, ["views", "likes", "comments"]) : `<p class="bd-note">${t("bd.noFb")}</p>`}</div>
    </div>
    <div class="bd-total"><span>${t("bd.total")}</span>${["views", "likes", "comments"].map((k) => `<b>${n(b.total[k])} <small>${t(`store.metric.${k}`).toLowerCase()}</small></b>`).join("")}</div>
  </section>`;
}

// One table, three quick views: everything, what's live, what's still in
// progress. Ideas/drafts are worked on in Creator — this is where you check
// what's out vs. still coming, and fill in how the live pieces performed.
const VIEWS = [
  { key: "all", labelKey: "contentList.views.all", test: () => true },
  { key: "published", labelKey: "contentList.views.published", test: (s) => s === "published" },
  { key: "drafts", labelKey: "contentList.views.drafts", test: (s) => s !== "published" },
  // Archived pieces used to vanish for good — listContent() hides them and
  // there was no view that showed them, so "Keluarkan dari arsip" could
  // never be reached. They live here, with the same row menu to restore.
  { key: "archived", labelKey: "contentList.views.archived", archived: true, test: () => true },
];

// Daftar Konten opens on one card per platform before any list (owner,
// 2026-10-30) — the cards and how a piece lands on one: js/platforms.js.

// A piece's numbers on one card: its own platform's in `performance`, a
// ticked crosspost's in `crossPostPerformance[key]` (empty until filled).
function onCard(x, card, settings) {
  const key = platformLink(x.c, card);
  if (key === null) return null;
  if (!key) return x;
  const perf = x.c.crossPostPerformance?.[key] || {};
  const platform = card.key === "reels" ? (key === "facebook" ? "Facebook" : "Instagram") : card.name;
  return { ...x, perf, crossKey: key, m: computeContentMetrics({ ...x.c, platform, performance: perf }, settings) };
}

// Set once the server says it has no AI that can read a picture (api/ai.js
// "vision"): screenshots go straight to OCR for the rest of this visit.
let screenshotAiOff = false;

export function render(root, { brandId }) {
  // pf: the platform card picked on Terbit ("" = show the cards, "all" =
  // skip them, e.g. arriving from a campaign). pfAnimate: play the cards'
  // entrance once, not again on every data refresh.
  const state = { view: "all", search: "", funnel: "", format: "", platform: "", age: "", campaignId: "", seriesId: "", sort: "updated", dir: "desc", pf: "", pfAnimate: true };
  // Arriving from a campaign: filter to that campaign, and for "Isi
  // performa" open Quick Fill on the piece straight away.
  const navCtx = consumeNavContext();
  // Coming back to it: the same tab, search and filters as when they left.
  if (!navCtx) Object.assign(state, recall() || {});
  // From a series card's "N episode": that series' episodes.
  if (navCtx?.seriesId) state.seriesId = navCtx.seriesId;
  if (navCtx?.campaignId) {
    state.campaignId = navCtx.campaignId;
    state.view = navCtx.status === "published" ? "published" : navCtx.status ? "drafts" : "all";
    state.pf = "all";
  }
  if (navCtx?.intent === "performance" && navCtx.contentId) {
    state.view = "published";
    state.pf = "all";
    setTimeout(() => {
      const c = getContent(navCtx.contentId);
      if (c) openQuickFillModal({ c, onSaved: refresh });
    }, 0);
  }
  const refresh = () => paint(root, brandId, state, refresh);
  refresh();
  return onChange(refresh);
}

// Groups Published content by how long ago it went live — a 60-item flat
// table of everything you've ever posted is hard to scan for "what needs a
// fresh look," a quick age cut isn't.
const AGE_BUCKETS = [
  { key: "week", labelKey: "contentList.age.week", maxDays: 7 },
  { key: "month", labelKey: "contentList.age.month", maxDays: 30 },
  { key: "old", labelKey: "contentList.age.old", maxDays: Infinity },
];
function ageBucket(c) {
  if (!c.publishedDate) return null;
  const days = (Date.now() - new Date(c.publishedDate + "T00:00:00").getTime()) / 86400000;
  return AGE_BUCKETS.find((b) => days <= b.maxDays)?.key || "old";
}

// The Quick Engagement Update queue: published posts whose numbers are due
// — asked ~2 and ~7 days after publishing, never after ~30 days (store.js
// performanceCheckDue, the same rule the campaign targets use). It used to
// re-queue every post a week after its last check, forever.
function needsEngagementUpdate(c) {
  return performanceCheckDue(c);
}

function paint(root, brandId, state, refresh) {
  const brand = getBrand(brandId);
  if (!brand) {
    location.hash = "#/";
    return;
  }
  const settings = getSettings();
  const { pfAnimate, ...kept } = state;
  remember({ ...kept, pfAnimate: false });
  const activeView = VIEWS.find((v) => v.key === state.view) || VIEWS[0];
  const isArchived = (c) => !!c.archived || c.status === "archived";
  const pool = activeView.archived ? listContent(brandId, { includeArchived: true }).filter(isArchived) : listContent(brandId).filter((c) => !isArchived(c));
  let items = pool.map((c) => ({ c, perf: c.performance, m: computeContentMetrics(c, settings) }));

  items = items.filter((x) => activeView.test(x.c.status));
  const isPublishedView = state.view === "published";
  const allContentCount = listContent(brandId, { includeArchived: true }).length;
  // Every tab but Arsip starts on the platform cards (the numbers on them
  // are always what went out); a brand with no content yet gets the
  // starter ideas instead.
  const pickPlatform = !activeView.archived && !state.pf && allContentCount > 0;
  const platformCards = pickPlatform
    ? platformCardData(listContent(brandId).filter((c) => !isArchived(c) && c.status === "published").map((c) => ({ c, perf: c.performance, m: computeContentMetrics(c, settings) })), settings)
    : [];
  const pfCard = activeView.archived ? null : PLATFORM_CARDS.find((x) => x.key === state.pf) || null;
  if (pfCard) items = items.map((x) => onCard(x, pfCard, settings)).filter(Boolean);
  // One platform at a time: the Platform/Format column says the same thing
  // on every row, so it makes room for follower conversion.
  const showFcr = !!pfCard;

  if (state.search.trim()) {
    const q = state.search.toLowerCase();
    items = items.filter((x) => (x.c.title + " " + x.c.idea).toLowerCase().includes(q));
  }
  if (state.funnel) items = items.filter((x) => x.c.funnel === state.funnel);
  if (state.format) items = items.filter((x) => x.c.format === state.format);
  if (state.platform) items = items.filter((x) => x.c.platform === state.platform);
  if (state.view === "published" && state.age) items = items.filter((x) => ageBucket(x.c) === state.age);
  if (state.campaignId) items = items.filter((x) => x.c.campaignId === state.campaignId);
  if (state.seriesId) items = items.filter((x) => x.c.seriesId === state.seriesId);

  items.sort((a, b) => {
    let av, bv;
    switch (state.sort) {
      case "title": av = a.c.title.toLowerCase(); bv = b.c.title.toLowerCase(); break;
      case "date": av = a.c.scheduleDate || a.c.publishedDate || ""; bv = b.c.scheduleDate || b.c.publishedDate || ""; break;
      case "views": av = a.perf?.views || 0; bv = b.perf?.views || 0; break;
      case "er": av = a.m.engagementRate ?? -1; bv = b.m.engagementRate ?? -1; break;
      case "fcr": av = a.m.followerConversionRate ?? -1; bv = b.m.followerConversionRate ?? -1; break;
      default: av = a.c.updatedAt; bv = b.c.updatedAt;
    }
    if (av < bv) return state.dir === "asc" ? -1 : 1;
    if (av > bv) return state.dir === "asc" ? 1 : -1;
    return 0;
  });

  const campaignsById = new Map(listCampaigns(brandId).map((c) => [c.id, c]));
  // "Filter" badge only counts what's inside that panel (Funnel/Format/
  // Platform/Age) — Campaign has its own always-visible dropdown.
  const panelFilterCount = (state.funnel ? 1 : 0) + (state.format ? 1 : 0) + (state.platform ? 1 : 0) + (state.age ? 1 : 0);
  const activeFilters = panelFilterCount + (state.campaignId ? 1 : 0) + (state.seriesId ? 1 : 0);
  const seriesList = listSeries(brandId);
  const igAllowed = canUseInstagramApi();
  const igConfigured = igAllowed && !!igRef(brand);
  const igUnavailableNote = t("contentList.connectInEditBrand");
  const staleQueue = listContent(brandId).filter(needsEngagementUpdate).sort((a, b) => (a.publishedDate || "").localeCompare(b.publishedDate || ""));

  root.innerHTML = `
    <div class="page-head">
      <div>
        <div class="page-eyebrow flex items-center gap-6">${t("contentList.eyebrow")}${helpButtonHTML("content-list")}${guideVideoButtonHTML("content-list")}</div>
        <h1>${t("contentOs.tab.list")}</h1>
        <p class="page-head-brand">${escapeText(brand.name)}</p>
        ${getMode() === "guided" ? `<p class="page-what">${t("contentList.whatGuided")}</p>` : ""}
      </div>
      <div class="flex gap-8">
        <button class="icon-btn" id="more-actions" aria-label="${t("contentList.moreActions")}" title="${t("contentList.moreActions")}">${icon("dots", { size: 16 })}${staleQueue.length ? `<span class="notif-badge">${staleQueue.length}</span>` : ""}</button>
        <button class="btn btn-primary" id="new-content">${icon("plus", { size: 16 })}${t("contentList.newContent")}</button>
      </div>
    </div>

    <div class="toolbar">
      <div class="segmented" style="width:fit-content;flex:none;">
        ${VIEWS.map((v) => `<button data-view="${v.key}" class="${state.view === v.key ? "active" : ""}" aria-pressed="${state.view === v.key}">${t(v.labelKey)}</button>`).join("")}
      </div>
      ${pickPlatform ? "" : `<div class="search-box">
        ${icon("search", { size: 16 })}
        <input class="input" id="search" type="search" aria-label="${escapeText(t("contentList.searchAria"))}" placeholder="${escapeText(t("contentList.searchPlaceholder"))}" value="${escapeText(state.search)}" />
      </div>
      <select class="select" id="filter-campaign" style="width:auto;">
        <option value="">${t("contentList.allCampaigns")}</option>
        ${[...campaignsById.values()].map((c) => `<option value="${c.id}" ${state.campaignId === c.id ? "selected" : ""}>${escapeText(campaignDisplayName(c.name) || t("common.untitled"))}</option>`).join("")}
      </select>
      ${seriesList.length ? `<select class="select" id="filter-series" style="width:auto;">
        <option value="">${t("contentList.allSeries")}</option>
        ${seriesList.map((s) => `<option value="${s.id}" ${state.seriesId === s.id ? "selected" : ""}>${escapeText(s.name || t("common.untitled"))}</option>`).join("")}
      </select>` : ""}
      <button type="button" class="btn btn-secondary btn-sm" id="filter-toggle">${icon("filter", { size: 13 })}${t("contentList.filter")}${panelFilterCount ? ` <span class="notif-badge" style="position:static;margin-left:2px;">${panelFilterCount}</span>` : ""}${icon("chevronDown", { size: 12 })}</button>
      ${activeFilters ? `<button class="btn btn-ghost btn-sm" id="clear-filters">${icon("x", { size: 13 })}${t("contentList.clearFilters")}</button>` : ""}`}
    </div>

    ${pickPlatform ? platformCardsHTML(platformCards, state.pfAnimate) : `
    ${pfCard ? platformHeadHTML(pfCard) : ""}
    <div class="table-wrap">
      <div class="table-scroll">
        <table class="data-table cl-cards">
          <thead>
            <tr>
              <th data-sort="title">${t("contentList.th.title")}</th>
              ${showFcr ? `<th data-sort="fcr" title="${escapeText(t("contentList.th.fcrHint"))}">${t("contentList.th.fcr")}</th>` : `<th>${t("contentList.th.platformFormat")}</th>`}
              <th>${t("contentList.th.campaign")}</th>
              <th>${t("contentList.th.status")}</th>
              <th data-sort="date">${t("contentList.th.date")}</th>
              <th data-sort="views">${t("contentList.th.views")}</th>
              <th data-sort="er">${t("contentList.th.engagement")}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${items.length ? items.map((x) => rowHTML(x, campaignsById, showFcr, pfCard?.key === "reels")).join("") : ""}
          </tbody>
        </table>
      </div>
      ${items.length ? "" : allContentCount ? emptyFilteredHTML() : emptyNoneHTML(brand)}
    </div>`}
  `;

  wireHelpButtons(root);
  qs("#new-content").addEventListener("click", () => openContentEditor({ brandId, onSaved: refresh }));

  // The ⋯ menu: the occasional jobs — refresh numbers, import, report,
  // wipe — out of the way of the everyday "find it and open it".
  qs("#more-actions").addEventListener("click", (e) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const menu = openMenu(e.currentTarget, { top: rect.bottom + 6, left: Math.min(rect.left, window.innerWidth - 260) });
    if (!menu) return;
    menu.innerHTML = `
      <button data-act="update-engagement">${icon("chart", { size: 15 })}${t("contentList.updateEngagement")}${staleQueue.length ? ` <span class="notif-badge" style="position:static;margin-left:auto;">${staleQueue.length}</span>` : ""}</button>
      ${igAllowed ? `
      <button data-act="import-ig" ${igConfigured ? "" : "disabled"}>${platformIcon("instagram")}${t("contentList.importInstagram")}${igConfigured ? "" : ` <span class="text-faint" style="font-size:11px;">${igUnavailableNote}</span>`}</button>
      <button data-act="refresh-all" ${igConfigured ? "" : "disabled"}>${icon("refresh", { size: 15 })}${t("contentList.refreshAllIg")}</button>` : ""}
      <button data-act="report">${icon("download", { size: 15 })}${t("home.report")}</button>
      <button data-act="scripts">${icon("download", { size: 15 })}${t("cr.bulk.open")}</button>
      <div class="menu-divider"></div>
      <button data-act="delete-all" class="danger">${icon("trash", { size: 15 })}${t("contentList.deleteAllContent", { count: allContentCount })}</button>
    `;
    menu.addEventListener("click", async (ev) => {
      ev.stopPropagation();
      const act = ev.target.closest("[data-act]:not(:disabled)")?.dataset.act;
      if (!act) return;
      closeMenu();
      if (act === "update-engagement") openEngagementQueueList({ brandId, allQueue: staleQueue, refresh });
      else if (act === "import-ig") openInstagramImportPicker(brandId, refresh);
      // Connected the new way: one server pass (numbers, new posts, followers,
      // the Page and ad spend); the pasted token: the per-post refresh below.
      else if (act === "refresh-all") await (igViaVault(brand) ? refreshInstagramNow(brandId).then(refresh) : refreshExistingInstagram(brandId, igRef(brand), refresh));
      else if (act === "report") openReportModal(brandId);
      else if (act === "scripts") openScriptBulkPdf({ brandId, seriesId: state.seriesId });
      else if (act === "delete-all") {
        if (!allContentCount) { toast(t("contentList.nothingToDelete"), "error"); return; }
        const ok = await confirmDialog({
          title: t("contentList.deleteAllTitle"),
          message: t("contentList.deleteAllMsg", { count: allContentCount, brand: escapeText(brand.name), days: TRASH_DAYS }),
          confirmLabel: t("contentList.deleteEverything"),
          danger: true,
        });
        if (ok) {
          trashContentBatch(listContent(brandId, { includeArchived: true }).map((c) => c.id));
          toast(t("contentList.allContentDeleted"));
        }
      }
    });
  });

  if (pickPlatform && state.pfAnimate) {
    state.pfAnimate = false;
    qsa("[data-count]", root).forEach(countUp);
  }
  qsa("[data-pf]", root).forEach((btn) => {
    btn.addEventListener("click", () => {
      state.pf = btn.dataset.pf;
      paint(root, brandId, state, refresh);
    });
  });
  qs("#pf-back")?.addEventListener("click", () => {
    state.pf = "";
    state.pfAnimate = true;
    paint(root, brandId, state, refresh);
  });

  qs("#search")?.addEventListener(
    "input",
    debounce((e) => {
      state.search = e.target.value;
      paint(root, brandId, state, refresh);
      qs("#search").focus();
      qs("#search").selectionStart = qs("#search").selectionEnd = state.search.length;
    }, 200)
  );
  qsa("[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.view = btn.dataset.view;
      paint(root, brandId, state, refresh);
    });
  });
  qs("#filter-campaign")?.addEventListener("change", (e) => {
    state.campaignId = e.target.value;
    paint(root, brandId, state, refresh);
  });
  qs("#filter-series")?.addEventListener("change", (e) => {
    state.seriesId = e.target.value;
    paint(root, brandId, state, refresh);
  });
  qs("#filter-toggle")?.addEventListener("click", (e) => {
    e.stopPropagation();
    openFilterPanel(e.currentTarget, { state, isPublishedView, settings, onChange: () => paint(root, brandId, state, refresh) });
  });
  qs("#clear-filters")?.addEventListener("click", () => {
    state.funnel = "";
    state.format = "";
    state.platform = "";
    state.age = "";
    state.campaignId = "";
    state.seriesId = "";
    paint(root, brandId, state, refresh);
  });

  // Empty-state actions (only present when the table has nothing to show).
  qs("#empty-clear-filters")?.addEventListener("click", () => {
    state.view = "all";
    state.search = "";
    state.funnel = "";
    state.format = "";
    state.platform = "";
    state.age = "";
    state.campaignId = "";
    state.seriesId = "";
    paint(root, brandId, state, refresh);
  });
  qs("#empty-new-content")?.addEventListener("click", () => openContentEditor({ brandId, onSaved: refresh }));
  qsa("[data-empty-idea]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idea = sampleContentIdeas(brand)[Number(btn.dataset.emptyIdea)];
      if (idea) openContentEditor({ brandId, defaults: { title: idea.title, idea: idea.idea, funnel: idea.funnel }, onSaved: refresh });
    });
  });

  qsa("[data-sort]").forEach((th) => {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      if (state.sort === key) state.dir = state.dir === "asc" ? "desc" : "asc";
      else { state.sort = key; state.dir = "desc"; }
      paint(root, brandId, state, refresh);
    });
  });

  qsa("tr[data-id]").forEach((tr) => {
    tr.addEventListener("click", (e) => {
      if (e.target.closest("[data-row-menu]") || e.target.closest(".menu")) return;
      const item = items.find((x) => x.c.id === tr.dataset.id)?.c;
      if (!item) return;
      if (item.status === "published") {
        // Once a piece is published there's nothing left to write — the one
        // thing someone clicking it almost always wants is to fill in how it
        // performed. Metadata is one click away via the row's "..." menu.
        openQuickFillModal({ c: item, platformKey: items.find((x) => x.c.id === tr.dataset.id)?.crossKey, onSaved: refresh });
      } else if (item.status !== "archived") {
        // Still-in-progress content is written and moved forward in Creator.
        location.hash = `#/brand/${brandId}/content/creator/${tr.dataset.id}`;
      } else {
        openContentEditor({ brandId, contentId: tr.dataset.id, onSaved: refresh });
      }
    });
  });
  // Keyboard: each row is a Tab stop and Enter/Space opens it (the click
  // handler above). The markup keeps role="row" so the table stays a table.
  wireClickableCards(root, "tr[data-id]");
  // The action cell (Quick Fill, ⋯) must not also open the row — an inline
  // onclick would need a CSP exception, so it is a listener here.
  qsa("td[data-row-actions]", root).forEach((td) => td.addEventListener("click", (e) => e.stopPropagation()));

  qsa("[data-quick-fill]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const x = items.find((it) => it.c.id === btn.dataset.quickFill);
      if (x) openQuickFillModal({ c: x.c, platformKey: x.crossKey, onSaved: refresh });
    });
  });

  qsa("[data-row-menu]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const item = items.find((x) => x.c.id === id)?.c;
      const rect = btn.getBoundingClientRect();
      const menu = openMenu(btn, { top: rect.bottom + 6, left: Math.min(rect.left, window.innerWidth - 190) });
      if (!menu) return;
      menu.innerHTML = `
        <button data-act="edit">${icon("edit", { size: 15 })}${t("common.edit")}</button>
        <button data-act="archive">${icon("archive", { size: 15 })}${item.archived || item.status === "archived" ? t("contentList.unarchive") : t("contentList.archive")}</button>
        <div class="menu-divider"></div>
        <button data-act="delete" class="danger">${icon("trash", { size: 15 })}${t("common.delete")}</button>
      `;
      menu.addEventListener("click", async (ev) => {
        ev.stopPropagation();
        const act = ev.target.closest("[data-act]")?.dataset.act;
        closeMenu();
        if (act === "edit") openContentEditor({ brandId, contentId: id, onSaved: refresh });
        else if (act === "archive") {
          const wasArchived = item.archived || item.status === "archived";
          archiveContent(id, !wasArchived);
          // The old drawer could also archive through the status list; a
          // piece restored from that comes back as a draft, not "Diarsipkan".
          if (wasArchived && item.status === "archived") updateContent(id, { status: "draft" });
          toast(wasArchived ? t("contentList.contentRestored") : t("contentList.contentArchived"));
        } else if (act === "delete") {
          const ok = await confirmDialog({ title: t("contentList.deleteContentTitle"), message: t("delete.toTrash.suffix", { days: TRASH_DAYS }), confirmLabel: t("delete.toTrash.confirm"), danger: true });
          if (ok) { deleteContent(id); toast(t("contentList.contentDeleted")); }
        }
      });
    });
  });
}

// Filter/search matched nothing, but the brand does have content — the fix
// is "loosen the filter", not "write something", so a single ghost button
// is enough (no starter ideas here, unlike the true-empty case below).
function emptyFilteredHTML() {
  return `
    <div class="empty-state" style="padding:48px 20px;">
      <div class="icon-wrap">${icon("filter", { size: 20 })}</div>
      <h3>${t("contentList.emptyFiltered.title")}</h3>
      <p>${t("contentList.emptyFiltered.body")}</p>
      <button type="button" class="btn btn-secondary" id="empty-clear-filters">${icon("x", { size: 13 })}${t("contentList.clearFilters")}</button>
    </div>`;
}

// A brand-new list (nothing at all yet, archived included). The one thing
// that actually gets someone unstuck here isn't the empty explanation — it's
// three ready-to-click starting points, so pick one and go straight into the
// editor already half-written instead of facing a blank "New content" form.
function emptyNoneHTML(brand) {
  const ideas = sampleContentIdeas(brand);
  return `
    <div class="empty-state" style="padding:48px 20px 8px;">
      <div class="icon-wrap">${icon("edit", { size: 22 })}</div>
      <h3>${t("contentList.emptyNone.title")}</h3>
      <p>${t("contentList.emptyNone.body")}</p>
      <button type="button" class="btn btn-primary" id="empty-new-content">${icon("plus", { size: 15 })}${t("contentList.newContent")}</button>
    </div>
    <div class="empty-state-ideas">
      <p class="page-eyebrow">${t("contentList.emptyNone.ideasLabel")}</p>
      <div class="content-view-grid">
        ${ideas
          .map(
            (idea, i) => `
          <button type="button" class="content-view-card" data-empty-idea="${i}">
            <div class="icon-wrap">${icon("sparkle", { size: 18 })}</div>
            <h3>${escapeText(idea.title)}</h3>
            <p>${escapeText(idea.idea)}</p>
          </button>`
          )
          .join("")}
      </div>
    </div>`;
}

// Deterministic (no AI call) — three angles that work for almost any brand,
// filled in with whatever it already told us about itself in Brand DNA
// (first product/service, target audience), falling back to a generic UMKM
// phrasing when that's still blank.
function sampleContentIdeas(brand) {
  const dna = brand?.brandDNA || {};
  const firstSentence = (brand?.businessDescription || "").split(/[.\n]/)[0]?.trim();
  const subject = dna.productsServices?.[0]?.trim() || firstSentence || t("contentList.emptyNone.genericSubject");
  const audience = dna.targetAudience?.trim() || t("contentList.emptyNone.genericAudience");
  return [
    { title: t("contentList.emptyNone.idea1Title", { subject }), idea: t("contentList.emptyNone.idea1Body", { subject }), funnel: "TOFU" },
    { title: t("contentList.emptyNone.idea2Title"), idea: t("contentList.emptyNone.idea2Body", { subject, audience }), funnel: "MOFU" },
    { title: t("contentList.emptyNone.idea3Title"), idea: t("contentList.emptyNone.idea3Body", { subject }), funnel: "BOFU" },
  ];
}

// markPlatform: the Reels list holds Instagram and Facebook together, so
// each title carries its platform's icon.
function rowHTML({ c, perf, m, crossKey }, campaignsById, showFcr, markPlatform) {
  // Views/Engagement only mean anything once something has actually been
  // posted — showing them for an idea or draft implies data that isn't there.
  const isPublished = c.status === "published";
  const campaign = c.campaignId ? campaignsById.get(c.campaignId) : null;
  return `
    <tr data-id="${c.id}" role="row">
      <td class="cell-title">${markPlatform ? `<span class="platform-pill" title="${escapeText(crossKey || c.platform || "")}" style="margin-right:6px;vertical-align:-2px;">${platformIcon(crossKey || c.platform)}</span>` : ""}${escapeText(c.title || t("common.untitled"))}${isPublished && m.erRating === "excellent" ? `<span class="er-flame" role="img" title="${escapeText(t("contentList.erExcellentMark"))}" aria-label="${escapeText(t("contentList.erExcellentMark"))}">${icon("flame", { size: 13 })}</span>` : ""}</td>
      ${showFcr ? fcrCellHTML(c, m) : `<td class="cell-muted" data-label="${escapeText(t("contentList.th.platformFormat"))}"><span class="platform-pill">${platformIcon(c.platform)} ${escapeText(c.platform || "—")}</span><div class="text-faint" style="font-size:11.5px;margin-top:2px;">${escapeText(c.format || "—")}</div></td>`}
      <td class="cell-muted" data-label="${escapeText(t("contentList.th.campaign"))}">${campaign ? `<span class="tag" style="max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeText(campaignDisplayName(campaign.name) || t("common.untitled"))}</span>` : "—"}</td>
      <td data-label="${escapeText(t("contentList.th.status"))}"><span class="status-pill status-${escapeText(c.status)}"><span class="status-dot"></span>${escapeText(STATUS_LABELS[c.status] || c.status)}</span>${c.status === "published" ? "" : postingBadgeHTML(c) ? `<div class="cl-video-state">${postingBadgeHTML(c)}</div>` : ""}</td>
      <td class="cell-muted" data-label="${escapeText(t("contentList.th.date"))}">${formatDate(c.scheduleDate || c.publishedDate)}</td>
      <td class="cell-muted" data-label="${escapeText(t("contentList.th.views"))}">${isPublished ? formatNumber(perf?.views) : "—"}</td>
      <td data-label="${escapeText(t("contentList.th.engagement"))}">${isPublished && m.health ? `<span class="health-badge health-${m.health}" title="${escapeText(HEALTH_LABEL[m.health])}">${m.health === "excellent" ? icon("flame", { size: 13 }) : `<span class="health-dot"></span>`}${formatPercent(m.engagementRate)}</span>` : `<span class="cell-muted">${isPublished ? formatPercent(m.engagementRate) : "—"}</span>`}</td>
      <td data-row-actions>
        <div class="flex gap-4">
          ${isPublished ? `<button type="button" class="icon-btn" data-quick-fill="${c.id}" aria-label="${t("contentList.fillEngagement")}" title="${t("contentList.fillEngagement")}" style="width:30px;height:30px;">${icon("chart", { size: 15 })}</button>` : ""}
          <button class="icon-btn" data-row-menu data-id="${c.id}" aria-label="${t("contentList.moreActions")}" style="width:30px;height:30px;">${icon("dots", { size: 15 })}</button>
        </div>
      </td>
    </tr>
  `;
}

// Follower conversion = new followers ÷ reach (the formula in Settings;
// ÷ views for TikTok, which has no reach — formulas.js).
function fcrCellHTML(c, m) {
  const label = escapeText(t("contentList.th.fcr"));
  if (c.status !== "published") return `<td class="cell-muted" data-label="${label}">—</td>`;
  const v = m.followerConversionRate;
  return `<td data-label="${label}">${m.fcrRating ? `<span class="health-badge health-${m.fcrRating}" title="${escapeText(HEALTH_LABEL[m.fcrRating])}"><span class="health-dot"></span>${formatPercent(v)}</span>` : `<span class="cell-muted">${formatPercent(v)}</span>`}</td>`;
}

// The numbers on each platform card: what went out there, its views and
// its average engagement. "Lainnya" drops out when nothing went elsewhere.
function platformCardData(published, settings) {
  return PLATFORM_CARDS.map((card) => {
    const list = published.map((x) => onCard(x, card, settings)).filter(Boolean);
    const ers = list.map((x) => x.m.engagementRate).filter((v) => v !== null && v !== undefined);
    const names = [...new Set(list.map((x) => x.c.platform).filter(Boolean))];
    return {
      card,
      count: list.length,
      views: list.reduce((sum, x) => sum + (Number(x.perf?.views) || 0), 0),
      er: ers.length ? ers.reduce((a, b) => a + b, 0) / ers.length : null,
      sub: card.key === "other" ? names.join(", ") || t("contentList.pf.sub.other") : t(`contentList.pf.sub.${card.key}`),
    };
  }).filter((d) => d.card.key !== "other" || d.count);
}


function platformCardsHTML(cards, animate) {
  return `
    <p class="cl-pf-hint">${t("contentList.pf.hint")}</p>
    <div class="cl-pf${animate ? " is-entering" : ""}">
      ${cards.map(({ card, count, views, er, sub }) => `
        <button type="button" class="lh-card" data-pf="${card.key}" style="--app:${card.app};--app2:${card.app2}" aria-label="${escapeText(`${platformName(card)} — ${t("contentList.pf.count", { count })}`)}">
          <span class="lh-card-name">${platformName(card)}</span>
          <span class="lh-card-sub">${escapeText(sub)}</span>
          <span class="cl-pf-num"><b data-count="${count}" data-fmt="num">${formatNumber(count)}</b><span>${t("contentList.pf.countLabel")}</span></span>
          <span class="cl-pf-stats">
            <span class="lh-card-status"><b data-count="${views}" data-fmt="num">${formatNumber(views)}</b>&nbsp;views</span>
            <span class="lh-card-status">ER&nbsp;<b ${er === null ? "" : `data-count="${er}" data-fmt="pct"`}>${formatPercent(er)}</b></span>
          </span>
          <span class="lh-card-go" aria-hidden="true">${icon("arrowRight", { size: 16 })}</span>
          <span class="lh-card-art" aria-hidden="true">${appIconSVG(card.art)}</span>
        </button>`).join("")}
    </div>`;
}

function platformHeadHTML(card) {
  return `
    <div class="cl-pf-head">
      <span class="cl-pf-chip" style="--app:${card.app};--app2:${card.app2}"><i>${appIconSVG(card.art)}</i>${platformName(card)}</span>
      <button type="button" class="btn btn-ghost btn-sm" id="pf-back">${icon("chevronLeft", { size: 13 })}${t("contentList.pf.back")}</button>
    </div>`;
}

// The card numbers run up from zero as the cards come in.
function countUp(el) {
  const target = Number(el.dataset.count) || 0;
  const fmt = el.dataset.fmt === "pct" ? (n) => formatPercent(n) : (n) => formatNumber(Math.round(n));
  const final = el.textContent;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const t0 = performance.now();
  const step = () => {
    const k = Math.min(1, (performance.now() - t0) / 1000);
    el.textContent = k >= 1 ? final : fmt(target * (1 - Math.pow(1 - k, 3)));
    if (k < 1) requestAnimationFrame(step);
  };
  el.textContent = fmt(0);
  requestAnimationFrame(step);
}

// "Update Engagement" opens this list first — every published piece that's
// due for a check, scannable at once, instead of forcing a fixed one-by-one
// march through them. Pick whichever one you actually want to update.
function openEngagementQueueList({ brandId, allQueue, refresh }) {
  const overlay = openModal({
    title: `${t("contentList.eq.title")}${allQueue.length ? ` (${allQueue.length})` : ""}`,
    wide: true,
    bodyHTML: allQueue.length
      ? `<div style="display:flex;flex-direction:column;gap:2px;max-height:420px;overflow-y:auto;">
           ${allQueue
             .map(
               (c) => `
             <div class="flex items-center gap-10" data-eq-row="${c.id}" style="padding:10px 0;border-bottom:1px solid var(--border-soft);">
               <span class="platform-pill">${platformIcon(c.platform)}</span>
               <div style="flex:1;min-width:0;">
                 <div style="font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeText(c.title || t("common.untitled"))}</div>
                 <div class="text-faint" style="font-size:11.5px;">${escapeText(c.platform || "—")} · ${t("contentList.eq.published", { date: formatDate(c.publishedDate) })}${c.performance?.confirmedAt ? "" : t("contentList.eq.neverFilled")}</div>
               </div>
               <button type="button" class="btn btn-secondary btn-sm" data-eq-fill="${c.id}">${icon("chart", { size: 13 })}${t("contentList.eq.fill")}</button>
             </div>`
             )
             .join("")}
         </div>`
      : `<div style="text-align:center;padding:28px 0;">${icon("check", { size: 30 })}<p class="text-muted" style="margin-top:10px;">${t("contentList.eq.allDone")}</p></div>`,
    footHTML: `<button class="btn btn-secondary" id="eq-close">${t("contentList.eq.close")}</button>`,
  });
  qs("#eq-close", overlay).addEventListener("click", () => {
    closeOverlay(overlay);
    refresh();
  });
  qsa("[data-eq-fill]", overlay).forEach((btn) => {
    btn.addEventListener("click", () => {
      const c = allQueue.find((x) => x.id === btn.dataset.eqFill);
      closeOverlay(overlay);
      openQuickFillModal({
        c,
        onSaved: () => {
          const stillDue = listContent(brandId).filter(needsEngagementUpdate);
          openEngagementQueueList({ brandId, allQueue: stillDue, refresh });
        },
        onBack: () => openEngagementQueueList({ brandId, allQueue, refresh }),
      });
    });
  });
}

// The actual entry form — screenshot+OCR or manual numbers for exactly one
// piece of content. Reused from two places: the queue list above, and the
// per-row quick-fill icon in the table (rowHTML) for updating any post on
// the spot, not just ones that showed up as "due."
// Pro adds the retention section (js/retention.js) under the numbers:
// the same screenshot drop reads Instagram's / TikTok's retention graph,
// the four figures stay editable, and a verdict line says what it means.
const RET_INPUTS = ["videoLengthSec", "avgWatchTimeSec", "hookPct", "completionPct"];
function retentionSectionHTML(ret) {
  return `
    <div class="qe-ret" id="qe-ret">
      <div class="qe-ret-head">
        <div>
          <div class="qe-ret-title">${t("ret.qf.section")}</div>
          <div class="text-faint" style="font-size:12px;">${t("ret.qf.sectionSub")}</div>
        </div>
      </div>
      <div class="metric-grid" style="margin-top:10px;">
        ${RET_INPUTS.map((k) => `
          <div class="field metric-field" style="margin-bottom:0;">
            <label for="qe-ret-${k}">${t(`ret.field.${k}`)}</label>
            <input class="input" type="number" min="0" step="${k.endsWith("Pct") ? "1" : "0.1"}" id="qe-ret-${k}" value="${ret[k] ?? ""}" placeholder="—" />
          </div>`).join("")}
      </div>
      <div id="qe-ret-verdict" class="qe-ret-verdict"></div>
    </div>`;
}

// platformKey: fill a crosspost's numbers — a platform ticked as uploaded
// in Creator that isn't the piece's own (TikTok on an Instagram reel, say).
// Those live in crossPostPerformance[platformKey]; `performance` stays the
// piece's own platform's.
export function openQuickFillModal({ c, onSaved, onBack, platformKey = "" }) {
  const perf = (platformKey ? c.crossPostPerformance?.[platformKey] : c.performance) || {};
  const shownPlatform = platformKey ? (platformKey === "tiktok" ? "TikTok" : platformKey.charAt(0).toUpperCase() + platformKey.slice(1)) : c.platform;
  const metricsOf = (performance) => computeContentMetrics({ ...c, platform: shownPlatform, performance }, getSettings());
  // The Pemula/Pro choice is hidden (everyone is "guided"), so gating the
  // retention section on Pro left it unreachable. Show it to everyone.
  const isPro = true;
  const savedRet = normalizeRetention(perf.retention || {});
  // The curve read off a graph screenshot (not editable by hand) rides
  // along with the typed numbers on save.
  let readCurve = savedRet.curve;
  let readSource = perf.retention?.source || "manual";
  const overlay = openModal({
    title: t("contentList.qf.title"),
    wide: true,
    bodyHTML: `
      <div style="margin-bottom:14px;">
        <div style="font-weight:700;font-size:14px;">${escapeText(c.title || t("common.untitled"))}</div>
        <div class="text-faint" style="font-size:12px;"><span class="platform-pill">${platformIcon(platformKey || c.platform)} ${escapeText(shownPlatform || "—")}</span> · ${t("contentList.eq.published", { date: formatDate(c.publishedDate) })}</div>
      </div>
      ${platformKey ? "" : breakdownHTML(c)}
      <div class="field">
        <label>${t("contentList.qf.screenshotLabel")}</label>
        <div id="qe-dropzone" class="dropzone">
          ${icon("upload")}
          <div>${t("ret.qf.dropTitle")}</div>
          <div class="text-faint" style="font-size:12px;margin-top:4px;">${isPro ? t("ret.qf.dropSub") : t("contentList.qf.dropSub")}</div>
          <input type="file" id="qe-screenshot-file" accept="image/*" multiple style="display:none;" />
        </div>
        <div id="qe-ocr-status" style="margin-top:8px;"></div>
      </div>
      <div class="metric-grid">
        ${METRIC_KEYS.map(
          (m) => `
          <div class="field metric-field" style="margin-bottom:0;">
            <label for="qe-metric-${m.key}">${m.label}</label>
            <input class="input" type="number" min="0" id="qe-metric-${m.key}" value="${perf[m.key] ?? ""}" placeholder="—" />
          </div>`
        ).join("")}
      </div>
      ${isPro ? retentionSectionHTML(savedRet) : ""}
    `,
    footHTML: `
      ${onBack ? `<button class="btn btn-secondary" id="qe-back">${icon("chevronLeft", { size: 12 })}${t("contentList.qf.backToList")}</button>` : ""}
      <button class="btn btn-primary" id="qe-save">${t("common.save")}</button>
    `,
  });

  const dropzone = qs("#qe-dropzone", overlay);
  const fileInput = qs("#qe-screenshot-file", overlay);
  dropzone.addEventListener("click", () => fileInput.click());
  ["dragover", "dragenter"].forEach((ev) =>
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropzone.classList.add("drag");
    })
  );
  ["dragleave", "drop"].forEach((ev) =>
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault();
      dropzone.classList.remove("drag");
    })
  );
  dropzone.addEventListener("drop", (e) => handleFiles(e.dataTransfer.files));
  fileInput.addEventListener("change", (e) => { handleFiles(e.target.files); e.target.value = ""; });

  // The retention verdict follows the four inputs live (typed or read).
  const retInput = (k) => qs(`#qe-ret-${k}`, overlay);
  const readRetention = () => {
    if (!isPro) return null;
    const raw = { curve: readCurve, source: readSource };
    RET_INPUTS.forEach((k) => { const v = retInput(k)?.value; raw[k] = v === "" || v === undefined ? null : Number(v); });
    return raw;
  };
  const renderVerdict = () => {
    const box = qs("#qe-ret-verdict", overlay);
    if (!box) return;
    const raw = readRetention();
    const a = analyzeRetention(raw);
    if (a.diagnosis === "none") { box.innerHTML = `<div class="text-faint" style="font-size:12.5px;">${t("ret.qf.noVerdict")}</div>`; return; }
    const chip = (key, value, rating) => `<span class="qe-ret-chip ${rating ? `health-${rating}` : ""}"><b>${value}</b>${t(`ret.kpi.${key}`)}${rating ? ` · ${ratingLabel(rating)}` : ""}</span>`;
    const chips = [
      a.hookPct !== null ? chip("hook", formatPercent(a.hookPct, 0), a.ratings.hook) : "",
      a.avgWatchPct !== null ? chip("watch", formatPercent(a.avgWatchPct, 0), a.ratings.watch) : "",
      a.completionPct !== null ? chip("completion", formatPercent(a.completionPct, 0), a.ratings.completion) : "",
    ].filter(Boolean).join("");
    const lines = retentionVerdict(a, metricsOf(readPerformance()));
    box.innerHTML = `<div class="qe-ret-chips">${chips}</div>${lines.map((l) => `<p>${escapeText(l)}</p>`).join("")}`;
  };
  RET_INPUTS.forEach((k) => retInput(k)?.addEventListener("input", renderVerdict));
  METRIC_KEYS.forEach((m) => qs(`#qe-metric-${m.key}`, overlay)?.addEventListener("input", renderVerdict));
  renderVerdict();

  function readPerformance() {
    const performance = { ...perf };
    METRIC_KEYS.forEach((m) => {
      const v = qs(`#qe-metric-${m.key}`, overlay).value;
      performance[m.key] = v === "" ? null : Number(v);
    });
    return performance;
  }

  // Each screenshot is read by the AI (numbers AND the retention graph):
  // the server sends it to a model that can see pictures even when the
  // text AI is DeepSeek (api/ai.js pickProvider), free like the OCR it
  // replaces. When the server has no such model ("vision"), or the AI call
  // fails, that file and the rest are read by OCR instead (numbers and the
  // labelled retention figures only). Every number found lands in its box
  // for the owner to check before saving; nothing typed is overwritten
  // with a blank.
  async function handleFiles(fileList) {
    const files = Array.from(fileList || []).filter((f) => f && f.type.startsWith("image/")).slice(0, 6);
    if (!files.length) return;
    const statusEl = qs("#qe-ocr-status", overlay);
    const ai = getSettings().ai || {};
    let useAi = hasAiKey(ai) && !screenshotAiOff;
    let aiReads = 0;
    let metricsFound = 0;
    let retFound = false;
    let lastError = "";
    for (let i = 0; i < files.length; i++) {
      statusEl.innerHTML = `${loadingHTML(files.length > 1 ? t("ret.qf.reading", { n: i + 1, total: files.length }) : t("contentList.qf.analyzing"))}`;
      try {
        const dataUrl = await resizeImageFile(files[i], { maxDimension: 1400, format: "image/jpeg", quality: 0.88 });
        let result = null;
        if (useAi) {
          try {
            result = await extractInsightsFromImage(ai, dataUrl);
            aiReads++;
          } catch (err) {
            if (err?.code === "vision") screenshotAiOff = true;
            useAi = false;
          }
        }
        if (!result) result = await analyzeScreenshot(dataUrl, (pct) => { statusEl.innerHTML = `${loadingHTML(t("contentList.qf.analyzingPct", { pct }))}`; });
        Object.entries(result.metrics || {}).forEach(([key, val]) => {
          const input = qs(`#qe-metric-${key}`, overlay);
          if (input && val !== null && val !== undefined) { input.value = val; metricsFound++; }
        });
        if (isPro && hasRetentionData(result.retention)) {
          const r = normalizeRetention(result.retention);
          RET_INPUTS.forEach((k) => { if (r[k] !== null && retInput(k)) retInput(k).value = k.endsWith("Pct") ? Math.round(r[k]) : Math.round(r[k] * 10) / 10; });
          if (r.curve.length) readCurve = r.curve;
          readSource = result.source || "ocr";
          retFound = true;
        }
      } catch (err) {
        lastError = err instanceof AiApiError ? err.message : err?.message || t("contentList.qf.analyzeFailed");
      }
    }
    renderVerdict();
    const how = aiReads ? t("ret.qf.readAi") : t("ret.qf.readOcr");
    const summary = isPro ? t("ret.qf.found", { metrics: metricsFound, ret: retFound ? t("ret.qf.foundRet") : t("ret.qf.noRet") }) : metricsFound ? t("contentList.qf.foundMetrics", { count: metricsFound, metricWord: t(metricsFound === 1 ? "cnt.metric.one" : "cnt.metric.many") }) : t("contentList.qf.noMetricsFound");
    statusEl.innerHTML = lastError && !metricsFound && !retFound
      ? `<div class="ocr-status">${icon("info", { size: 14 })}<span>${escapeText(lastError)}</span></div>`
      : `<div class="ocr-status">${icon(metricsFound || retFound ? "check" : "info", { size: 14 })}<span>${escapeText(summary)} · ${escapeText(how)}</span>${aiReads ? aiReportButtonHTML("insights-read", { recent: "insights" }) : ""}</div>`;
  }

  qs("#qe-back", overlay)?.addEventListener("click", () => {
    closeOverlay(overlay);
    onBack();
  });
  qs("#qe-save", overlay).addEventListener("click", () => {
    // #12: an ad-hoc "big win" celebration when this save is what pushes
    // the content's ER rating into "good" (or past 10% into "excellent") —
    // compare before/after so a re-save doesn't celebrate every time.
    const before = metricsOf(perf).erRating;
    const performance = readPerformance();
    if (isPro) {
      const raw = readRetention();
      if (hasRetentionData(raw)) performance.retention = { ...normalizeRetention(raw), analyzedAt: Date.now() };
      else if (perf.retention) performance.retention = null;
    }
    // Only a save with real numbers counts as a check — an empty form keeps
    // the post in the queue instead of silently marking it done.
    if (performanceHasNumbers(performance)) performance.confirmedAt = Date.now();
    updateContent(c.id, platformKey ? { crossPostPerformance: { ...(c.crossPostPerformance || {}), [platformKey]: performance } } : { performance });
    closeOverlay(overlay);
    toast(t("contentList.qf.updatedToast", { title: c.title || t("common.untitled") }));
    const updated = metricsOf(performance);
    if (updated.erRating === "excellent" && before !== "excellent") {
      toast(t("celebrate.erExcellentTitle"));
    } else if (!isHealthy(before) && updated.erRating === "good") {
      toast(t("celebrate.erWinTitle"));
    }
    onSaved?.();
  });
}

// Funnel/Format/Platform/Age used to be 4 separate toolbar controls —
// consolidated into one "Filter" popover instead. Appended to document.body
// (like the existing row/import menus) so it survives the table repaint
// each control triggers, instead of closing on every single change.
function openFilterPanel(anchorBtn, { state, isPublishedView, settings, onChange }) {
  const rect = anchorBtn.getBoundingClientRect();
  const panel = openMenu(anchorBtn, { className: "filter-panel", top: rect.bottom + 6, left: Math.min(rect.left, window.innerWidth - 280) });
  if (!panel) return;
  panel.innerHTML = `
    <div class="filter-panel-section">
      <div class="page-eyebrow" style="margin-bottom:8px;">${t("contentList.fp.funnel")}</div>
      <div class="chip-select" id="fp-funnel" role="group" aria-label="${escapeText(t("contentList.fp.funnel"))}">
        ${FUNNELS.map((f) => `<button type="button" data-val="${f}" class="${state.funnel === f ? "active" : ""}" aria-pressed="${state.funnel === f}">${funnelShort(f)}</button>`).join("")}
      </div>
    </div>
    <div class="filter-panel-section">
      <div class="page-eyebrow" style="margin-bottom:8px;">${t("contentList.fp.format")}</div>
      <select class="select" id="fp-format" aria-label="${escapeText(t("contentList.fp.format"))}">
        <option value="">${t("contentList.fp.allFormats")}</option>
        ${settings.formats.map((f) => `<option value="${escapeText(f.name)}" ${state.format === f.name ? "selected" : ""}>${escapeText(f.name)}</option>`).join("")}
      </select>
    </div>
    <div class="filter-panel-section">
      <div class="page-eyebrow" style="margin-bottom:8px;">${t("contentList.fp.platform")}</div>
      <select class="select" id="fp-platform" aria-label="${escapeText(t("contentList.fp.platform"))}">
        <option value="">${t("contentList.fp.allPlatforms")}</option>
        ${settings.platforms.map((p) => `<option value="${escapeText(p.name)}" ${state.platform === p.name ? "selected" : ""}>${escapeText(p.name)}</option>`).join("")}
      </select>
    </div>
    ${
      isPublishedView
        ? `<div class="filter-panel-section">
             <div class="page-eyebrow" style="margin-bottom:8px;">${t("contentList.fp.age")}</div>
             <select class="select" id="fp-age" aria-label="${escapeText(t("contentList.fp.age"))}">
               <option value="">${t("contentList.fp.allAges")}</option>
               ${AGE_BUCKETS.map((b) => `<option value="${b.key}" ${state.age === b.key ? "selected" : ""}>${t(b.labelKey)}</option>`).join("")}
             </select>
           </div>`
        : ""
    }
  `;
  panel.addEventListener("click", (e) => e.stopPropagation());

  qsa("#fp-funnel button", panel).forEach((btn) => {
    btn.addEventListener("click", () => {
      state.funnel = state.funnel === btn.dataset.val ? "" : btn.dataset.val;
      qsa("#fp-funnel button", panel).forEach((b) => { b.classList.toggle("active", b.dataset.val === state.funnel); b.setAttribute("aria-pressed", String(b.dataset.val === state.funnel)); });
      onChange();
    });
  });
  qs("#fp-format", panel).addEventListener("change", (e) => {
    state.format = e.target.value;
    onChange();
  });
  qs("#fp-platform", panel).addEventListener("change", (e) => {
    state.platform = e.target.value;
    onChange();
  });
  qs("#fp-age", panel)?.addEventListener("change", (e) => {
    state.age = e.target.value;
    onChange();
  });
}

// Re-fetches metrics for content already tracked here (platform Instagram +
// a Published URL) — no new imports, just refreshed numbers on what you
// already have.
async function refreshExistingInstagram(brandId, ig, refresh) {
  const targets = listContent(brandId).filter((c) => c.platform === "Instagram" && c.publishedUrl);
  if (!targets.length) {
    toast(t("contentList.ig.noneTracked"), "error");
    return;
  }

  const overlay = openModal({
    title: t("contentList.ig.refreshTitle"),
    bodyHTML: `<div style="display:flex;flex-direction:column;gap:2px;max-height:360px;overflow-y:auto;">
      ${targets
        .map(
          (c) => `
        <div class="flex items-center gap-10" data-row="${c.id}" style="padding:9px 0;border-bottom:1px solid var(--border-soft);">
          <span class="sync-status" style="width:18px;flex:none;display:flex;color:var(--text-faint);">${icon("clock", { size: 14 })}</span>
          <span style="font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeText(c.title || t("common.untitled"))}</span>
        </div>`
        )
        .join("")}
    </div>`,
    footHTML: `<button class="btn btn-secondary" id="refresh-close" disabled>${t("contentList.ig.refreshing")}</button>`,
  });
  const closeBtn = overlay.querySelector("#refresh-close");
  closeBtn.addEventListener("click", () => closeOverlay(overlay));

  const rowStatus = (c) => overlay.querySelector(`[data-row="${c.id}"] .sync-status`);
  let ok = 0;
  let failed = 0;
  try {
    ({ ok, failed } = await syncInstagramPerformance(brandId, ig, {
      onRowStart: (c) => {
        const statusEl = rowStatus(c);
        if (statusEl) statusEl.innerHTML = `<div class="spinner"></div>`;
      },
      onRowDone: (c, err) => {
        const statusEl = rowStatus(c);
        if (!statusEl) return;
        statusEl.style.color = err ? "var(--health-poor)" : "var(--health-good)";
        statusEl.innerHTML = icon(err ? "x" : "check", { size: 14 });
        if (err) statusEl.setAttribute("title", err.message);
      },
    }));
  } catch (e) {
    toast(t("contentList.ig.unreachable", { msg: e.message }), "error");
    closeBtn.disabled = false;
    closeBtn.textContent = t("contentList.ig.close");
    return;
  }

  closeBtn.disabled = false;
  closeBtn.textContent = t("contentList.ig.done", { ok, failedPart: failed ? t("contentList.ig.failedPart", { count: failed }) : "" });
  refresh();
}
