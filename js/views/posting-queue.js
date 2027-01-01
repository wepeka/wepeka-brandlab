// Siap Upload (Create → Siap Upload): everything at the Upload step, each
// with its file to download (a phone: to the share sheet) and the words to
// copy, then "Sudah tayang" (owner, 2026-11-24). This page was Antrean
// Video; browsing, checking, the feed and the footage moved into Creator
// (js/views/content-finder.js), and this keeps only what goes up (owner,
// 2026-12-29: "fitur yang sekarang antrean ganti yang cuma siap upload aja").
import { getBrand, getContent, listContent, onChange, localISODate, isOwnBrand } from "../store.js";
import { icon } from "../icons.js";
import { qs, qsa, escapeHtml, toast } from "../dom.js";
import { t } from "../i18n.js";
import { createArtSVG } from "../create-art.js";
import { canUsePosting, canSeePosting, postingState, openPosting, stateColor, stateLabelOf, uploadKitHTML, uploadCopyHTML, wireUploadKit, markPostedByHand, stageUndo, ensureVideoCodes, isClientView } from "../posting.js";
import { videoCode } from "../video-codes.js";
import { matchesQuery } from "../search-text.js";
import { stageOf } from "../stage-colors.js";
import { isMine, usualOf } from "../tugas.js";
import { myUid } from "../tugas-ui.js";
import { remember, recall, setRow } from "../view-memory.js";
import { whenLabel, ordered, loadThumbs, toolsHTML, wireTools, unmatchedHTML, followFolder } from "./video-tools.js";

// The Upload step (js/stage-colors.js stageOf): approved (or, working alone,
// its newest cut), booked, refused by Instagram, or moved there by hand — and
// not up yet. Date order, so what's late leads. A client: only what they got.
const READY_STATES = new Set(["ready", "scheduled", "failed"]);
const onMe = (brand, c) => isMine(c, myUid(), usualOf(brand)) || (!!c.trialOf && isMine(getContent(c.trialOf), myUid(), usualOf(brand)));
export function uploadItems(brandId) {
  const brand = getBrand(brandId);
  const client = isClientView(brandId);
  return ordered(listContent(brandId)
    .filter((c) => (client ? READY_STATES.has(postingState(c)) : stageOf(c) === "upload"))
    .map((c) => ({ brand, c, state: postingState(c) })));
}
function uploadCardHTML({ c, state }, ui) {
  const code = videoCode(c);
  const late = !!c.scheduleDate && c.scheduleDate < localISODate();
  const twins = c.mirrorGroupId ? listContent(c.brandId).filter((x) => x.mirrorGroupId === c.mirrorGroupId && x.id !== c.id && x.status !== "archived") : [];
  const where = [c.platform || "Instagram", ...twins.map((x) => x.platform).filter(Boolean)];
  return `<article class="pqu-card ${late ? "is-late" : ""}" style="--pst:${stateColor(state)}">
      <button type="button" class="pqu-cover" data-open="${escapeHtml(c.id)}" aria-label="${escapeHtml(t("pqu.openPiece"))}"><span class="pq-g-img" data-thumb="${escapeHtml(c.id)}">${icon("play", { size: 22 })}</span></button>
      <div class="pqu-info">
        <div class="pqu-head">
          ${code ? `<button type="button" class="pq-g-code" data-copy="${escapeHtml(code)}" title="${escapeHtml(t("post.code.copy"))}">${escapeHtml(code)}</button>` : ""}
          <span class="pq-g-state"><i></i>${escapeHtml(stateLabelOf(c))}</span>
        </div>
        <b class="pqu-title">${escapeHtml(c.title || t("common.untitled"))}</b>
        <small class="pq-g-when ${late ? "is-late" : ""}">${icon("calendar", { size: 11 })}${late ? `<span class="pq-g-late">${escapeHtml(t("pq.late"))}</span>` : ""}${escapeHtml(c.scheduleDate ? whenLabel(c) : t("pq.noDate"))}</small>
        <small class="pqu-where">${icon("send", { size: 11 })}${escapeHtml(t("pqu.where", { where: where.join(", ") }))}</small>
      </div>
      <div class="pqu-body">
        ${uploadKitHTML(c)}
        <div class="pqu-cap">
          <div class="pqu-cap-head"><span class="pst-sub">${t("post.cl.caption")}</span>${uploadCopyHTML(c, "caption")}${uploadCopyHTML(c, "tags")}</div>
          ${c.caption ? `<p class="pqu-cap-text" data-u-expand title="${escapeHtml(t("pqu.capMore"))}">${escapeHtml(c.caption)}</p>` : `<p class="pqu-cap-none">${t("pqu.noCaption")} <a href="#/brand/${escapeHtml(c.brandId)}/content/creator/${escapeHtml(c.id)}" class="pst-link">${t("pqu.fillCaption")}</a></p>`}
        </div>
        ${ui.client ? "" : `<div class="pqu-done ${ui.linkOpen?.has(c.id) ? "has-link" : ""}">
          ${ui.linkOpen?.has(c.id)
            ? `<input class="input" data-u-link="${escapeHtml(c.id)}" inputmode="url" placeholder="${escapeHtml(t("pqu.linkPh"))}" aria-label="${escapeHtml(t("post.ig.linkLabel"))}" />`
            : `<button type="button" class="pst-link pqu-addlink" data-u-addlink="${escapeHtml(c.id)}">${icon("link", { size: 13 })}${t("pqu.addLink")}</button>`}
          <button type="button" class="btn btn-primary btn-sm" data-u-posted="${escapeHtml(c.id)}">${icon("check", { size: 14 })}${t("post.ig.alreadyPosted")}</button>
        </div>`}
      </div>
    </article>`;
}
function uploadHTML(list, ui) {
  if (!list.length && ui.q.trim()) return `<div class="pq-empty pqu-empty">${icon("search", { size: 20 })}<span>${escapeHtml(t("pq.search.none", { q: ui.q.trim() }))}</span></div>`;
  if (!list.length) return `<div class="pq-empty pqu-empty">${icon("check", { size: 20 })}<span>${t(ui.mine ? "pq.mine.empty" : ui.client ? "pqu.emptyClient" : "pqu.empty")}</span></div>`;
  return `<p class="pqu-lead">${t("pqu.lead", { n: list.length })}</p><div class="pqu-list">${list.map((x) => uploadCardHTML(x, ui)).join("")}</div>`;
}


export function render(root, { brandId }) {
  if (!canSeePosting(brandId)) { location.hash = `#/brand/${brandId}/content`; return () => {}; }
  const client = !canUsePosting(brandId);
  const back = recall() || {};
  const ui = { q: back.q || "", mine: back.mine ?? null, unmatched: [], client, linkOpen: new Set() };

  const paint = () => {
    if (!client) ensureVideoCodes(); // a piece made in Creator since: it gets its number now
    const all = uploadItems(brandId);
    const brand = getBrand(brandId);
    // Their own tasks first, until they ask for every video (owner, 2026-12-18).
    const own = isOwnBrand(brand) ? [] : all.filter((x) => onMe(brand, x.c));
    const mine = !!own.length && (ui.mine ?? true);
    const found = (list) => (ui.q.trim() ? list.filter(({ c }) => matchesQuery([videoCode(c), c.title, c.idea, c.caption], ui.q)) : list);
    const list = found(mine ? own : all);
    remember({ q: ui.q, mine: ui.mine });
    // Typing in the search box survives the repaint: same box, same caret.
    const box = qs("#pq-search", root);
    const typing = box && document.activeElement === box ? box.selectionStart : null;
    root.innerHTML = `
      <div class="pq">
        <div class="calx-head">
          <div class="calx-head-title">
            <span class="calx-head-art cl-pic" style="--cat:#36D27F;--cat2:#0FA3A3">${createArtSVG("video")}</span>
            <div class="calx-head-text"><h1>${t("pqu.title")}</h1><p class="calx-head-what">${t(client ? "pqu.whatClient" : "pqu.what")}</p></div>
          </div>
          <div class="pq-actions">${toolsHTML(brandId)}</div>
        </div>
        ${unmatchedHTML(ui.unmatched)}
        <div class="pq-bar">
          ${own.length ? `<div class="segmented pq-seg" role="group" aria-label="${escapeHtml(t("pq.mine.aria"))}"><button type="button" data-mine="1" class="${mine ? "active" : ""}" aria-pressed="${mine}">${t("tg.home.pill")} <b>${own.length}</b></button><button type="button" data-mine="" class="${mine ? "" : "active"}" aria-pressed="${!mine}">${t("pq.mine.all")}</button></div>` : ""}
          <a class="btn btn-secondary" href="#/brand/${escapeHtml(brandId)}/content/creator">${icon("layers", { size: 15 })}${t("pqu.toCreator")}</a>
          <div class="search-box pq-search">${icon("search", { size: 16 })}<input class="input" id="pq-search" type="search" autocomplete="off" aria-label="${escapeHtml(t("pq.search.aria"))}" placeholder="${escapeHtml(t("pq.search.ph"))}" value="${escapeHtml(ui.q)}" /></div>
        </div>
        ${uploadHTML(list, { ...ui, mine })}
      </div>`;
    if (typing !== null) {
      const again = qs("#pq-search", root);
      if (again) { again.focus(); again.setSelectionRange(typing, typing); }
    }
    wire(list);
    loadThumbs(root, brandId);
  };

  const wire = (list) => {
    wireTools(root, brandId, { sync: (...a) => follow.sync(...a), paint });
    qsa("[data-open]", root).forEach((b) => b.addEventListener("click", () => {
      setRow(list.map((x) => x.c.id), t("pqu.title"));
      openPosting({ contentId: b.dataset.open, step: "upload", from: t("pqu.title") });
    }));
    qsa("[data-mine]", root).forEach((b) => b.addEventListener("click", () => { ui.mine = !!b.dataset.mine; paint(); }));
    qs("#pq-search", root)?.addEventListener("input", (e) => {
      ui.q = e.target.value;
      clearTimeout(ui.qTimer);
      ui.qTimer = setTimeout(paint, 150);
    });
    // The kit (js/posting.js), then this page's own bits.
    wireUploadKit(root, { repaint: paint });
    qsa("[data-u-expand]", root).forEach((el) => el.addEventListener("click", () => el.classList.toggle("is-open")));
    // The post link is optional: a small "+ Tambah link" until it's wanted.
    qsa("[data-u-addlink]", root).forEach((b) => b.addEventListener("click", () => {
      ui.linkOpen.add(b.dataset.uAddlink);
      paint();
      qs(`[data-u-link="${CSS.escape(b.dataset.uAddlink)}"]`, root)?.focus();
    }));
    qsa("[data-u-posted]", root).forEach((b) => b.addEventListener("click", () => {
      const id = b.dataset.uPosted;
      const link = qs(`[data-u-link="${CSS.escape(id)}"]`, root)?.value || "";
      const undo = stageUndo(id);
      if (!markPostedByHand(id, link)) { toast(t("post.ig.linkBad"), "error"); return; }
      toast(t("post.toast.posted"), "success", { action: link.trim() ? null : undo });
    }));
  };

  const follow = { sync: async () => {}, stop: () => {} };
  paint();
  Object.assign(follow, followFolder(root, brandId, { onUnmatched: (list) => { ui.unmatched = list; }, paint }));
  const off = onChange(paint);
  return () => { follow.stop(); off(); };
}
