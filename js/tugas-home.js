// Beranda's big block for someone on a team: their checklist (owner,
// 2026-12-14: "di widget gede itu to do list nya … checklist otomatis kalau
// sudah upload footage"). It takes the place of the brand's step-of-the-day
// for a team member who has work on the brand. The owner has both, as two
// tabs on the block (owner, 2026-12-18: "buat muncul di home page ini …
// munculin semua yang di assign"): "Tugas tim" — their own and everything
// handed to the team, with whose it is — and "Hari ini". A row per step of each piece they're
// on ticks itself (js/tugas.js rowDone: footage in, edited video in,
// scheduled); their own to-dos they tick here. A row opens the piece at
// that step in Creator.
import { getBrand, updateBrand, isOwnBrand, isTimOn, listBrands, listContent, onChange } from "./store.js";
import { isAdmin } from "./account.js";
import { checklistOf, teamChecklist, soloUsual, pruneTodos, currentPart, rowDone, clipsOf, postedOf, PART_ROWS, noteFor, assignedAt, usualOf } from "./tugas.js";
import { brandHasTeam, myUid, teamOf, nameOf, personDotHTML } from "./tugas-ui.js";
import { createArtSVG } from "./create-art.js";
import { videoCode } from "./video-codes.js";
import { go } from "./nav-context.js";
import { escapeHtml as esc, qsa, toast } from "./dom.js";
import { icon } from "./icons.js";
import { t, getLang } from "./i18n.js";

const SHOWN = 5;
// "Tampilkan semua" opens the rest in place, up to this many; the Tugas page has them all.
const MAX = 40;
const EXPANDED = new Set();
// The owner's tab per brand, for this visit ("tugas" | "today").
const TAB = new Map();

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

// Raw footage goes up from Brandlab only on a brand of Wepeka's: with a
// client on it by anyone who works there, without one by Wepeka and its
// team (js/footage.js canSendFootage); anywhere else "Selesai syuting" is
// what ticks Syuting.
const footageOn = (brand) => !!brand && isAdmin(brand.ownerId)
  && (Object.values(brand.members || {}).some((m) => m?.klien && !m.disabled) || isOwnBrand(brand) || isTimOn(brand));

const dayLabel = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return "";
  return new Date(`${iso}T00:00:00`).toLocaleDateString(getLang() === "en" ? "en-GB" : "id-ID", { weekday: "short", day: "numeric", month: "short" });
};
const pieceName = (c) => [videoCode(c), c.title || t("common.untitled")].filter(Boolean).join(" · ");

// The checklist for this person on this brand, or null when the block
// stays the brand's own (no team, nothing handed out). `show`: whether the
// block opens on it; a member's always does, the owner's while something is
// still to do, until they pick the other tab.
export function tugasHome(brand, content) {
  if (!brand) return null;
  if (!brandHasTeam(brand.id)) return soloHome(brand, content);
  const usual = usualOf(brand);
  const owner = isOwnBrand(brand);
  const todos = brand.todos || {};
  const list = owner ? teamChecklist(myUid(), teamOf(brand), content, todos, { usual }) : checklistOf(myUid(), content, todos, { usual });
  if (!list.total) return null;
  const open = list.rows.filter((r) => !r.done).length;
  const tab = TAB.get(brand.id) || (open ? "tugas" : "today");
  return { ...list, footage: footageOn(brand), usual, owner, open, show: !owner || tab === "tugas" };
}

// Someone who works alone (owner, 2026-12-18: "buat tugas ada di semua
// akun"): the block stays on the step of the day, and a second tab has what
// they dated and their own to-dos. No names on it: it's all theirs.
function soloHome(brand, content) {
  if (!isOwnBrand(brand)) return null;
  const me = myUid();
  const usual = soloUsual(me);
  const dated = (content || []).filter((c) => c.scheduleDate);
  const all = teamChecklist(me, [], dated, brand.todos || {}, { usual });
  const rows = all.rows.map(({ who, ...r }) => r);
  if (!rows.length) return null;
  const open = rows.filter((r) => !r.done).length;
  return { rows, first: rows.find((r) => r.turn) || null, done: all.done, total: rows.length, footage: false, usual, owner: true, solo: true, open, show: TAB.get(brand.id) === "tugas" };
}

// The owner's two tabs, where the block's pills stand.
export function homeTabsHTML(k, todayLabel) {
  const tab = (key, label, n = 0) => {
    const on = (key === "tugas") === k.show;
    return `<button type="button" class="lh-pill lh-tab${on ? " is-strong" : ""}" data-home-tab="${key}" aria-pressed="${on}">${esc(label)}${n ? ` <b>${n}</b>` : ""}</button>`;
  };
  const tugas = tab("tugas", t(k.solo ? "tg.home.pill" : "tg.home.pillTeam"), k.open);
  const today = tab("today", todayLabel);
  // Whichever the block opens on stands first.
  return k.solo ? today + tugas : tugas + today;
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
function rowHTML(r, footage, since, lead = true, usual = null, brandId = "") {
  const other = r.who && r.who !== myUid();
  const name = r.who ? nameOf(brandId, r.who) : "";
  const whose = r.who ? `<span class="lh-check-who">${personDotHTML(name, { size: 18 })}${esc(name)}${other ? "" : ` (${esc(t("tg.you"))})`}</span>` : "";
  const cls = `lh-check-row${r.done ? " is-done" : ""}${r.turn ? " is-turn" : ""}${!r.done && !r.turn ? " is-wait" : ""}`;
  const tick = icon("check", { size: 14 });
  // The owner handed these out: nothing is news to them.
  const fresh = !r.who && lead && !r.done && isNew(r, since, usual) ? `<i class="lh-new">${esc(t("tg.new"))}</i>` : "";
  if (r.kind === "todo") {
    const when = dayLabel(r.todo.due);
    return `
      <li class="${cls}">
        ${other ? `<span class="lh-tick is-auto">${tick}</span>` : `<button type="button" class="lh-tick is-hand" data-tick-todo="${esc(r.todo.id)}" aria-pressed="${r.done}" aria-label="${esc(t("tg.todo.tick"))}">${tick}</button>`}
        <span class="lh-check-main">
          <b>${esc(r.todo.text)}${fresh}</b>
          ${whose}
          <span>${esc(t("tg.todo.kind"))}${when ? ` · ${esc(when)}` : ""}</span>
        </span>
      </li>`;
  }
  const note = r.done ? doneNote(r) : r.turn ? autoNote(r, footage) : waitNote(r.c);
  const word = lead ? noteFor(r.c, r.part) : "";
  return `
    <li class="${cls}">
      <span class="lh-tick is-auto" title="${esc(t("tg.home.autoTip"))}">${tick}</span>
      <button type="button" class="lh-check-main" ${other ? `data-peek-piece="${esc(r.c.id)}"` : `data-go-piece="${esc(r.c.id)}" data-go-step="${r.row}"`}>
        <b>${esc(t(`tg.home.row.${r.row}`))}${fresh}<em>${esc(pieceName(r.c))}</em></b>
        ${whose}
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
    const key = `${r.who || ""}:${r.c.id}:${r.part}`;
    const lead = !seen.has(key);
    seen.add(key);
    return { r, lead };
  });
}

export function tugasHomeHTML(brandId, k, { todayLabel = "" } = {}) {
  const first = k.first;
  // Nothing is news to someone who gives themselves the work.
  const since = k.solo ? Infinity : seenBefore(brandId);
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
  } else if (k.owner && k.open) {
    const n = k.rows.filter((r) => r.turn).length;
    title = n ? t("tg.home.team.title", { n }) : t("tg.home.team.wait");
    why = t(n ? "tg.home.team.why" : "tg.home.team.waitWhy");
  } else if (k.rows.some((r) => !r.done)) {
    title = t("tg.home.wait.title");
    why = t("tg.home.wait.why");
  } else {
    title = t("tg.home.clear.title");
    why = t("tg.home.clear.why");
  }
  const turns = k.rows.filter((r) => r.turn).length;
  const open = EXPANDED.has(brandId);
  const rows = k.rows.slice(0, open ? MAX : SHOWN);
  const all = `#/brand/${brandId}/content/tugas`;
  const arrow = `<span class="lh-cta-dot">${icon("arrowRight", { size: 15 })}</span>`;
  const pct = k.total ? Math.round((k.done / k.total) * 100) : 0;
  return `
    <section class="lh-today lh-tugas" id="journey-hero" style="--app:#A974FF;--app2:#6A4CF0">
      <span class="lh-today-art" aria-hidden="true">${createArtSVG("tugas")}</span>
      <div class="lh-today-pills">
        ${k.owner ? homeTabsHTML(k, todayLabel) : `<span class="lh-pill is-strong">${esc(t("tg.home.pill"))}</span>
        ${turns ? `<span class="lh-pill">${esc(t("tg.card.mine", { n: turns }))}</span>` : ""}`}
      </div>
      <h2>${esc(title)}</h2>
      <p class="lh-today-why">${esc(why)}</p>
      <ul class="lh-check" aria-label="${esc(t(k.owner && !k.solo ? "tg.home.pillTeam" : "tg.home.pill"))}">${leadRows(rows).map(({ r, lead }) => rowHTML(r, k.footage, since, lead, k.usual, brandId)).join("")}</ul>
      ${k.rows.length > SHOWN ? `<button type="button" class="lh-more" data-home-more aria-expanded="${open}">${esc(open ? t("tg.home.less") : t("tg.home.more", { n: k.rows.length }))}${icon("chevronDown", { size: 14 })}</button>` : ""}
      <div class="lh-today-actions">
        ${cta ? `<button type="button" class="lh-cta" data-go-piece="${esc(cta.piece)}" data-go-step="${cta.step}">${esc(cta.label)}${arrow}</button>` : `<a class="lh-cta" href="${all}">${esc(t("tg.home.all"))}${arrow}</a>`}
        ${cta ? `<a class="lh-plan-link" href="${all}">${esc(t("tg.home.all"))}</a>` : ""}
      </div>
      <div class="lh-today-foot">
        <div class="lh-prog-title">${esc(t("tg.home.progress", { done: k.done, total: k.total }))}</div>
        <div class="lh-check-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${k.total}" aria-valuenow="${k.done}"><span style="width:${pct}%"></span></div>
      </div>
    </section>`;
}

// ---- across brands -----------------------------------------------------------
// Someone on more than one brand opens Brandlab on the list of brands, or on
// another brand's Beranda, where a brand's own checklist can't be seen
// (owner, 2026-12-18: "di akun dessy pranowo kok gak ada tugas"). So the list
// carries everything still open on them, and the other brands' Beranda one
// line per brand that has some.
// → [{ brand, r, usual }], their turns first, soonest first
export function myOpenTugas({ except = null, shared = false } = {}) {
  const me = myUid();
  const day = ({ r }) => (r.kind === "todo" ? r.todo.due : r.c.scheduleDate) || "9999-99-99";
  return listBrands()
    .filter((b) => b.id !== except && (!shared || !isOwnBrand(b)) && brandHasTeam(b.id))
    .flatMap((brand) => {
      const usual = usualOf(brand);
      return checklistOf(me, listContent(brand.id), brand.todos || {}, { usual }).rows.filter((r) => !r.done).map((r) => ({ brand, r, usual }));
    })
    .sort((a, b) => Number(b.r.turn) - Number(a.r.turn) || day(a).localeCompare(day(b)));
}

export function tugasElsewhereHTML(brandId) {
  const by = new Map();
  for (const { brand, r } of myOpenTugas({ except: brandId, shared: true })) by.set(brand, (by.get(brand) || 0) + (r.turn ? 1 : 0));
  return [...by].filter(([, n]) => n).map(([b, n]) => `
    <a class="trial-remind tg-elsewhere" href="#/brand/${b.id}">
      <span class="trial-remind-icon">${icon("users", { size: 15 })}</span>
      <p class="trial-remind-text"><b>${esc(t("tg.else.line", { n, brand: b.name }))}</b></p>
      <span class="tg-elsewhere-go">${esc(t("tg.else.open"))}${icon("arrowRight", { size: 14 })}</span>
    </a>`).join("");
}

const ALL_KEY = "*"; // the list's own "Tampilkan semua"
function myTugasHTML() {
  const list = myOpenTugas();
  if (!list.length) return "";
  const turns = list.filter(({ r }) => r.turn).length;
  const open = EXPANDED.has(ALL_KEY);
  const row = ({ brand, r }) => {
    const piece = r.kind === "piece";
    const when = dayLabel(piece ? r.c.scheduleDate : r.todo.due);
    const word = piece ? noteFor(r.c, r.part) : "";
    const sub = [r.turn || !piece ? "" : waitNote(r.c), when && piece ? t("tg.home.airs", { date: when }).replace(/\.$/, "") : when].filter(Boolean).join(" · ");
    return `
      <li class="lh-check-row${r.turn ? " is-turn" : " is-wait"}">
        <button type="button" class="lh-check-main" data-my-tugas="${esc(brand.id)}"${piece ? ` data-piece-id="${esc(r.c.id)}" data-step="${r.row}"` : ""}>
          <b>${esc(piece ? t(`tg.home.row.${r.row}`) : r.todo.text)}${piece ? `<em>${esc(pieceName(r.c))}</em>` : ""}</b>
          <span class="lh-check-who">${personDotHTML(brand.name, { size: 18 })}${esc(brand.name)}</span>
          ${sub ? `<span>${esc(sub)}</span>` : ""}
          ${word ? `<span class="lh-check-note"><b>${esc(t("tg.note.label"))}</b> ${esc(word)}</span>` : ""}
        </button>
        ${icon("chevronRight", { size: 16 })}
      </li>`;
  };
  return `
    <div class="lh tg-mine">
      <section class="lh-today lh-tugas" style="--app:#A974FF;--app2:#6A4CF0">
        <span class="lh-today-art" aria-hidden="true">${createArtSVG("tugas")}</span>
        <div class="lh-today-pills"><span class="lh-pill is-strong">${esc(t("tg.home.pill"))}</span></div>
        <h2>${esc(turns ? t("tg.else.title", { n: turns }) : t("tg.home.wait.title"))}</h2>
        <ul class="lh-check">${list.slice(0, open ? MAX : SHOWN).map(row).join("")}</ul>
        ${list.length > SHOWN ? `<button type="button" class="lh-more" data-my-more aria-expanded="${open}">${esc(open ? t("tg.home.less") : t("tg.home.more", { n: list.length }))}${icon("chevronDown", { size: 14 })}</button>` : ""}
      </section>
    </div>`;
}
// Keeps `slot` on the open tasks of every brand; a team's pieces can arrive
// after the page does. → stop()
export function mountMyTugas(slot) {
  let last = "";
  const paint = () => {
    const html = myTugasHTML();
    if (html === last) return;
    slot.innerHTML = last = html;
  };
  slot.addEventListener("click", (e) => {
    if (e.target.closest("[data-my-more]")) { if (!EXPANDED.delete(ALL_KEY)) EXPANDED.add(ALL_KEY); paint(); return; }
    const el = e.target.closest("[data-my-tugas]");
    if (!el) return;
    const { myTugas: brandId, pieceId: id, step } = el.dataset;
    if (id) go(`#/brand/${brandId}/content/creator/${id}`, { contentId: id, step, fromLabel: t("tg.home.from") });
    else go(`#/brand/${brandId}`);
  });
  paint();
  return onChange(paint);
}

export function wireTugasHome(root, brandId, refresh = () => {}) {
  qsa("[data-home-tab]", root).forEach((el) => el.addEventListener("click", () => { TAB.set(brandId, el.dataset.homeTab); refresh(); }));
  qsa("[data-home-more]", root).forEach((el) => el.addEventListener("click", () => { if (!EXPANDED.delete(brandId)) EXPANDED.add(brandId); refresh(); }));
  // Someone else's: the piece with who does what, to read or change.
  qsa("[data-peek-piece]", root).forEach((el) => el.addEventListener("click", async () => {
    const id = el.dataset.peekPiece;
    const { openPiecePreview } = await import("./piece-preview.js");
    openPiecePreview({ contentId: id, onChanged: refresh, onOpen: () => go(`#/brand/${brandId}/content/creator/${id}`, { contentId: id, fromLabel: t("tg.home.from") }) });
  }));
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
