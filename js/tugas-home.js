// Beranda's big block for someone on a team: their checklist (owner,
// 2026-12-14: "di widget gede itu to do list nya … checklist otomatis kalau
// sudah upload footage"). It takes the place of the brand's step-of-the-day
// for a team member who has work on the brand; the owner keeps that block,
// since running the brand is theirs. A row per step of each piece they're
// on ticks itself (js/tugas.js rowDone: footage in, edited video in,
// scheduled); their own to-dos they tick here. A row opens the piece at
// that step in Creator.
import { getBrand, updateBrand, isOwnBrand } from "./store.js";
import { isAdmin } from "./account.js";
import { checklistOf, pruneTodos, currentPart, rowDone, clipsOf, postedOf, PART_ROWS, noteFor, assignedAt, usualOf } from "./tugas.js";
import { brandHasTeam, myUid } from "./tugas-ui.js";
import { createArtSVG } from "./create-art.js";
import { videoCode } from "./video-codes.js";
import { go } from "./nav-context.js";
import { escapeHtml as esc, qsa, toast } from "./dom.js";
import { icon } from "./icons.js";
import { t, getLang } from "./i18n.js";

const SHOWN = 4;

// "Baru": what was handed to this person (or its note changed) since they
// last opened Beranda on this brand. The mark stays for the whole visit,
// so a repaint doesn't take it away while they read; the next visit it's gone.
const SEEN_KEY = (brandId) => `tugas:seen:${brandId}:${myUid() || ""}`;
const visits = new Map();
export function beginTugasVisit(brandId) {
  let before = 0;
  try {
    before = Number(localStorage.getItem(SEEN_KEY(brandId))) || 0;
    localStorage.setItem(SEEN_KEY(brandId), String(Date.now()));
  } catch { /* private mode: nothing is new */ before = Date.now(); }
  visits.set(brandId, before);
}
const seenBefore = (brandId) => visits.get(brandId) ?? Date.now();
const isNew = (r, since, usual) => (r.kind === "todo" ? r.todo.by !== myUid() && (r.todo.at || 0) > since : assignedAt(r.c, r.part, usual) > since);

// Raw footage goes up from Brandlab only on a brand Wepeka runs for a
// client (js/footage.js canSendFootage); anywhere else "Selesai syuting"
// is what ticks Syuting.
const footageOn = (brand) => !!brand && isAdmin(brand.ownerId) && Object.values(brand.members || {}).some((m) => m?.klien && !m.disabled);

const dayLabel = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return "";
  return new Date(`${iso}T00:00:00`).toLocaleDateString(getLang() === "en" ? "en-GB" : "id-ID", { weekday: "short", day: "numeric", month: "short" });
};
const pieceName = (c) => [videoCode(c), c.title || t("common.untitled")].filter(Boolean).join(" · ");

// The checklist for this person on this brand, or null when the block
// stays the brand's own (the owner, no team, nothing on them).
export function tugasHome(brand, content) {
  if (!brand || isOwnBrand(brand) || !brandHasTeam(brand.id)) return null;
  const usual = usualOf(brand);
  const list = checklistOf(myUid(), content, brand.todos || {}, { usual });
  return list.total ? { ...list, footage: footageOn(brand), usual } : null;
}

function doneNote(r) {
  if (r.row === "script") return t("tg.home.done.script");
  if (r.row === "shoot") return clipsOf(r.c) ? t("tg.home.done.footage", { n: clipsOf(r.c) }) : t("tg.home.done.shoot");
  if (r.row === "edit") return t("tg.home.done.edit");
  return postedOf(r.c) === "scheduled" ? t("tg.home.done.scheduled") : t("tg.home.done.published");
}
const autoNote = (r, footage) => t(`tg.home.auto.${r.row === "shoot" && !footage ? "shootBtn" : r.row}`);

// Which step a piece is waiting on, said plainly ("Menunggu Syuting").
function waitNote(c) {
  const part = currentPart(c);
  const row = part && PART_ROWS[part].find((x) => !rowDone(c, x));
  return row ? t("tg.waitsFor", { step: t(`tg.home.row.${row}`) }) : "";
}

// `lead`: the first row of its piece's part here (Syuting before Edit): the
// note and the "Baru" mark show there once, not on every row of the part.
function rowHTML(r, footage, since, lead = true, usual = null) {
  const cls = `lh-check-row${r.done ? " is-done" : ""}${r.turn ? " is-turn" : ""}${!r.done && !r.turn ? " is-wait" : ""}`;
  const tick = icon("check", { size: 14 });
  const fresh = lead && !r.done && isNew(r, since, usual) ? `<i class="lh-new">${esc(t("tg.new"))}</i>` : "";
  if (r.kind === "todo") {
    const when = dayLabel(r.todo.due);
    return `
      <li class="${cls}">
        <button type="button" class="lh-tick is-hand" data-tick-todo="${esc(r.todo.id)}" aria-pressed="${r.done}" aria-label="${esc(t("tg.todo.tick"))}">${tick}</button>
        <span class="lh-check-main">
          <b>${esc(r.todo.text)}${fresh}</b>
          <span>${esc(t("tg.todo.kind"))}${when ? ` · ${esc(when)}` : ""}</span>
        </span>
      </li>`;
  }
  const note = r.done ? doneNote(r) : r.turn ? autoNote(r, footage) : waitNote(r.c);
  const word = r.done || !lead ? "" : noteFor(r.c, r.part);
  return `
    <li class="${cls}">
      <span class="lh-tick is-auto" title="${esc(t("tg.home.autoTip"))}">${tick}</span>
      <button type="button" class="lh-check-main" data-go-piece="${esc(r.c.id)}" data-go-step="${r.row}">
        <b>${esc(t(`tg.home.row.${r.row}`))}${fresh}<em>${esc(pieceName(r.c))}</em></b>
        <span>${r.turn && !r.done ? icon("refresh", { size: 11 }) : ""}${esc(note)}</span>
        ${word ? `<span class="lh-check-note"><b>${esc(t("tg.note.label"))}</b> ${esc(word)}</span>` : ""}
      </button>
    </li>`;
}

// Marks the first open row of each piece's part (done rows don't count).
function leadRows(rows) {
  const seen = new Set();
  return rows.map((r) => {
    if (r.kind !== "piece" || r.done) return { r, lead: true };
    const key = `${r.c.id}:${r.part}`;
    const lead = !seen.has(key);
    seen.add(key);
    return { r, lead };
  });
}

export function tugasHomeHTML(brandId, k) {
  const first = k.first;
  const since = seenBefore(brandId);
  let title, why, cta = null;
  if (first?.kind === "piece") {
    const c = first.c;
    title = t(`tg.home.title.${first.row}`, { title: c.title || t("common.untitled") });
    const when = dayLabel(c.scheduleDate);
    const how = t(`tg.home.why.${first.row === "shoot" && !k.footage ? "shootBtn" : first.row}`);
    why = `${when ? `${t("tg.home.airs", { date: when })} ` : ""}${how}`;
    cta = { label: t(`tg.home.cta.${first.row === "shoot" && !k.footage ? "shootBtn" : first.row}`), piece: c.id, step: first.row };
  } else if (first?.kind === "todo") {
    title = first.todo.text;
    why = t("tg.home.why.todo");
  } else if (k.rows.some((r) => !r.done)) {
    title = t("tg.home.wait.title");
    why = t("tg.home.wait.why");
  } else {
    title = t("tg.home.clear.title");
    why = t("tg.home.clear.why");
  }
  const turns = k.rows.filter((r) => r.turn).length;
  const more = k.rows.length - SHOWN;
  const all = `#/brand/${brandId}/content/tugas`;
  const arrow = `<span class="lh-cta-dot">${icon("arrowRight", { size: 15 })}</span>`;
  const pct = k.total ? Math.round((k.done / k.total) * 100) : 0;
  return `
    <section class="lh-today lh-tugas" id="journey-hero" style="--app:#A974FF;--app2:#6A4CF0">
      <span class="lh-today-art" aria-hidden="true">${createArtSVG("tugas")}</span>
      <div class="lh-today-pills">
        <span class="lh-pill is-strong">${esc(t("tg.home.pill"))}</span>
        ${turns ? `<span class="lh-pill">${esc(t("tg.card.mine", { n: turns }))}</span>` : ""}
      </div>
      <h2>${esc(title)}</h2>
      <p class="lh-today-why">${esc(why)}</p>
      <ul class="lh-check" aria-label="${esc(t("tg.home.pill"))}">${leadRows(k.rows.slice(0, SHOWN)).map(({ r, lead }) => rowHTML(r, k.footage, since, lead, k.usual)).join("")}</ul>
      <div class="lh-today-actions">
        ${cta ? `<button type="button" class="lh-cta" data-go-piece="${esc(cta.piece)}" data-go-step="${cta.step}">${esc(cta.label)}${arrow}</button>` : `<a class="lh-cta" href="${all}">${esc(t("tg.home.all"))}${arrow}</a>`}
        ${cta ? `<a class="lh-plan-link" href="${all}">${esc(more > 0 ? t("tg.home.allMore", { n: more }) : t("tg.home.all"))}</a>` : ""}
      </div>
      <div class="lh-today-foot">
        <div class="lh-prog-title">${esc(t("tg.home.progress", { done: k.done, total: k.total }))}</div>
        <div class="lh-check-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${k.total}" aria-valuenow="${k.done}"><span style="width:${pct}%"></span></div>
      </div>
    </section>`;
}

export function wireTugasHome(root, brandId) {
  qsa("[data-go-piece]", root).forEach((el) => el.addEventListener("click", () => {
    const id = el.dataset.goPiece;
    go(`#/brand/${brandId}/content/creator/${id}`, { contentId: id, step: el.dataset.goStep, fromLabel: t("tg.home.from") });
  }));
  qsa("[data-tick-todo]", root).forEach((el) => el.addEventListener("click", async () => {
    const brand = getBrand(brandId);
    const cur = brand?.todos?.[el.dataset.tickTodo];
    if (!cur || cur.uid !== myUid()) return;
    const done = !cur.done;
    el.setAttribute("aria-pressed", String(done));
    el.closest(".lh-check-row")?.classList.toggle("is-done", done);
    try {
      await updateBrand(brandId, { todos: pruneTodos({ ...brand.todos, [cur.id]: { ...cur, done, doneAt: done ? Date.now() : null } }) }, { base: { todos: brand.todos || {} } });
    } catch (e) {
      console.warn("[tugas] tick", e);
      toast(t("tg.home.tickFail"), "error");
    }
  }));
}
