// Tugas (Konten → Tugas, 2026-12-14): each person's list in one brand.
// The owner's client said their team "bingung harus kerja apa": here a
// person opens their name and sees
//   Kerjakan sekarang — pieces at their part's step (and their to-dos),
//   Belum giliran     — pieces they're on that an earlier part still holds,
//   Selesai           — what they finished in the last 7 days.
// Whoever may change content also sees "Belum ditugaskan": the open pieces
// nobody is on, to tick several and assign at once (David: videos A–E),
// and "Tambah tugas" for a to-do that isn't a piece.
// On a brand with nobody else on it (owner, 2026-12-18: "buat tugas ada di
// semua akun") it's one person's own list: what has a date, the pieces
// without one, what they finished, and their to-dos. No names, nothing to
// hand out; inviting someone turns it into the team's page by itself.
// Nothing is hidden from anyone (owner: "defaultnya all content buat semua
// org"): this page is a way to look, like the Kalender's "Tugasku" switch.
import { getBrand, listContent, onChange, updateBrand, localISODate } from "../store.js";
import { icon } from "../icons.js";
import { qs, qsa, escapeHtml, toast } from "../dom.js";
import { t, getLang } from "../i18n.js";
import { createArtSVG } from "../create-art.js";
import { STEP_COLOR, stepOfStatus } from "../stage-colors.js";
import { videoCode } from "../video-codes.js";
import { tugasOf, soloTugas, currentPart, newTodo, pruneTodos, isAssigned, nowCount, PARTS, assignOf, assignIdsOf, notesOf, noteFor, groupByPeriod, periodOf, weekStart, addDays, airDateOf } from "../tugas.js";
import { teamOf, myUid, canAssign, brandHasTeam, openAssignDialog, personDotHTML, nameOf, noteHTML, usualOfBrand, usualStripHTML, openUsualDialog } from "../tugas-ui.js";
import { matchesQuery } from "../search-text.js";
import { openPiecePreview } from "../piece-preview.js";
import { go } from "../nav-context.js";

const OPEN = new Set(["idea", "draft", "production", "editing", "scheduled"]);
// "Semua": every piece and who's on it (owner, 2026-12-14: "bisa secara
// jelas org di assign konten yang mana, bisa di search juga bisa di lihat
// untuk minggu brp atau di sort berdasarkan bulan").
const ALL = "__all";
const BY_KEY = (brandId) => `tugas:by:${brandId}`;
const byOf = (brandId) => { try { return localStorage.getItem(BY_KEY(brandId)) === "month" ? "month" : "week"; } catch { return "week"; } };
const setBy = (brandId, by) => { try { localStorage.setItem(BY_KEY(brandId), by); } catch { /* this visit only */ } };
// A to-do's id doubles as its field name on the brand doc (todos.<id>), so
// a shared brand saves just that one to-do: letters and digits only.
const rid = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function dayText(iso) {
  if (!iso) return t("tg.noDate");
  const today = localISODate();
  if (iso === today) return t("tg.today");
  return new Date(`${iso}T00:00:00`).toLocaleDateString(getLang() === "en" ? "en-US" : "id-ID", { weekday: "short", day: "numeric", month: "short" });
}
const lateOf = (iso, done) => !!iso && !done && iso < localISODate();
const locale = () => (getLang() === "en" ? "en-GB" : "id-ID");
const fmt = (iso, opts) => new Date(`${iso}T00:00:00`).toLocaleDateString(locale(), opts);

// "14–20 Des", or "28 Des – 3 Jan" across two months.
function rangeText(monday) {
  const sunday = addDays(monday, 6);
  if (monday.slice(0, 7) === sunday.slice(0, 7)) return `${Number(monday.slice(8))}–${fmt(sunday, { day: "numeric", month: "short" })}`;
  return `${fmt(monday, { day: "numeric", month: "short" })} – ${fmt(sunday, { day: "numeric", month: "short" })}`;
}
// A group's heading: "Minggu ini" + "14–20 Des", "Desember 2026" + "bulan ini".
function periodTitle(key, by) {
  if (!key) return { title: t("tg.all.noDate"), sub: "" };
  const today = localISODate();
  if (by === "month") {
    return { title: fmt(`${key}-01`, { month: "long", year: "numeric" }), sub: key === today.slice(0, 7) ? t("tg.all.month.this") : "" };
  }
  const weeks = Math.round((new Date(`${key}T00:00:00`) - new Date(`${weekStart(today)}T00:00:00`)) / (7 * 24 * 3600 * 1000));
  const title = weeks === 0 ? t("tg.all.week.this") : weeks === 1 ? t("tg.all.week.next") : weeks === -1 ? t("tg.all.week.last")
    : weeks > 1 ? t("tg.all.week.ahead", { n: weeks }) : t("tg.all.week.ago", { n: -weeks });
  return { title, sub: rangeText(key) };
}

// Alone, every part is theirs: the line says what to do next instead.
function soloStepText(c) {
  const p = currentPart(c);
  return p ? t("tg.solo.step", { part: t(`tg.part.${p}`), what: t(`tg.part.${p}.sub`) }) : t("tg.part.done");
}

function pieceRowHTML({ c, parts }, { mine, standing, solo = false }) {
  const step = stepOfStatus(c.status);
  const code = videoCode(c);
  const late = lateOf(c.scheduleDate, standing === "done") && standing === "now";
  const partNames = parts.map((p) => t(`tg.part.${p}`)).join(" + ");
  const wait = standing === "later" ? t("tg.waitsFor", { step: t(`cw.step.${step}`) }) : "";
  const notes = standing === "done" ? [] : parts.map((p) => noteFor(c, p)).filter(Boolean);
  return `
    <div class="calx-card tg-card ${standing === "done" ? "is-done" : ""}" data-piece="${escapeHtml(c.id)}" role="button" tabindex="0" style="--stage:${STEP_COLOR[step]};">
      <span class="calx-card-bar" aria-hidden="true"></span>
      <span class="calx-card-main">
        <span class="calx-card-title">${code ? `<span class="tg-code">${escapeHtml(code)}</span>` : ""}${escapeHtml(c.title || t("common.untitled"))}</span>
        <span class="calx-step"><i aria-hidden="true"></i>${escapeHtml(solo ? soloStepText(c) : t(mine ? "tg.yourPart" : "tg.theirPart", { part: partNames }))}${wait ? ` · ${escapeHtml(wait)}` : ""}</span>
        ${notes.length ? noteHTML(notes.join(" · ")) : ""}
      </span>
      ${solo && !airDateOf(c) ? "" : `<span class="tg-when ${late ? "is-late" : ""}">${late ? `<b>${t("tg.late")}</b> · ` : ""}${escapeHtml(dayText(airDateOf(c)))}</span>`}
      <span class="calx-stage">${escapeHtml(t(`cw.step.${step}`))}</span>
    </div>`;
}

function todoRowHTML(todo, { canTick, canDelete }) {
  const late = lateOf(todo.due, todo.done);
  return `
    <div class="calx-card tg-card tg-todo ${todo.done ? "is-done" : ""}" style="--stage:#9aa0a6;">
      <span class="calx-card-bar" aria-hidden="true"></span>
      <button type="button" class="tg-tick ${todo.done ? "is-on" : ""}" data-tick="${escapeHtml(todo.id)}" aria-pressed="${!!todo.done}" aria-label="${escapeHtml(t("tg.todo.tick"))}" ${canTick ? "" : "disabled"}>${todo.done ? icon("check", { size: 13 }) : ""}</button>
      <span class="calx-card-main">
        <span class="calx-card-title">${escapeHtml(todo.text)}</span>
        <span class="calx-step">${escapeHtml(t("tg.todo.kind"))}</span>
      </span>
      ${todo.due ? `<span class="tg-when ${late ? "is-late" : ""}">${late ? `<b>${t("tg.late")}</b> · ` : ""}${escapeHtml(dayText(todo.due))}</span>` : ""}
      ${canDelete ? `<button type="button" class="icon-btn tg-del" data-del="${escapeHtml(todo.id)}" aria-label="${escapeHtml(t("tg.todo.del"))}" title="${escapeHtml(t("tg.todo.del"))}">${icon("trash", { size: 14 })}</button>` : ""}
    </div>`;
}

function groupHTML(title, rows, { sub = "", empty = "", count = rows.length } = {}) {
  if (!rows.length && !empty) return "";
  return `<section class="tg-group">
      <h2 class="tg-group-title">${title}${rows.length ? ` <span>${count}</span>` : ""}</h2>
      ${sub && rows.length ? `<p class="tg-group-sub">${sub}</p>` : ""}
      ${rows.length ? `<div class="tg-list">${rows.join("")}</div>` : `<p class="tg-empty">${empty}</p>`}
    </section>`;
}

function unassignedHTML(brandId, ui) {
  const usual = usualOfBrand(brandId);
  const open = listContent(brandId).filter((c) => OPEN.has(c.status) && !isAssigned(c, usual))
    .sort((a, b) => (a.scheduleDate || "9999").localeCompare(b.scheduleDate || "9999"));
  if (!open.length) return `<section class="tg-group"><h2 class="tg-group-title">${t("tg.unassigned", { n: 0 })}</h2><p class="tg-empty">${t("tg.unassigned.none")}</p></section>`;
  ui.picked = new Set([...ui.picked].filter((id) => open.some((c) => c.id === id)));
  const all = open.every((c) => ui.picked.has(c.id));
  return `<section class="tg-group tg-unassigned">
      <div class="tg-group-head">
        <h2 class="tg-group-title">${t("tg.unassigned", { n: open.length })}</h2>
        <button type="button" class="btn btn-ghost btn-sm" data-pick-all="${all ? "0" : "1"}">${t(all ? "tg.pickNone" : "tg.pickAll")}</button>
      </div>
      <p class="tg-group-sub">${t("tg.unassigned.sub")}</p>
      <div class="tg-list">${open.map((c) => {
        const step = stepOfStatus(c.status);
        const on = ui.picked.has(c.id);
        return `<div class="calx-card tg-card tg-pick ${on ? "is-picked" : ""}" data-piece="${escapeHtml(c.id)}" role="button" tabindex="0" style="--stage:${STEP_COLOR[step]};">
          <span class="calx-card-bar" aria-hidden="true"></span>
          <input type="checkbox" class="tg-check" data-pick="${escapeHtml(c.id)}" ${on ? "checked" : ""} aria-label="${escapeHtml(t("tg.pickOne"))}" />
          <span class="calx-card-main">
            <span class="calx-card-title">${videoCode(c) ? `<span class="tg-code">${escapeHtml(videoCode(c))}</span>` : ""}${escapeHtml(c.title || t("common.untitled"))}</span>
          </span>
          <span class="tg-when">${escapeHtml(dayText(c.scheduleDate))}</span>
          <span class="calx-stage">${escapeHtml(t(`cw.step.${step}`))}</span>
        </div>`;
      }).join("")}</div>
      ${ui.picked.size ? `<div class="tg-pickbar"><button type="button" class="btn btn-primary" data-assign-picked>${icon("users", { size: 15 })}${t("tg.assignPicked", { n: ui.picked.size })}</button></div>` : ""}
    </section>`;
}

// One piece in "Semua": its code, title, air date and step, and under it
// who's on each part, then the notes that came with them.
function allRowHTML(c, { brandId, me, editor, picked, usual }) {
  const a = assignOf(c, usual);
  const notes = notesOf(c);
  const step = stepOfStatus(c.status);
  const code = videoCode(c);
  const who = PARTS.map((p) => {
    const uid = a[p];
    const name = uid ? nameOf(brandId, uid) : "";
    return `<span class="tg-who-part ${uid ? "" : "is-none"}"><small>${t(`tg.part.${p}`)}</small>${uid
      ? `${personDotHTML(name, { size: 18 })}<b>${escapeHtml(name)}${uid === me ? ` <i>(${t("tg.you")})</i>` : ""}</b>`
      : `<b>${t("tg.none")}</b>`}</span>`;
  }).join("");
  return `
    <div class="calx-card tg-card tg-all-row ${step === "done" ? "is-done" : ""}${picked ? " is-picked" : ""}" data-piece="${escapeHtml(c.id)}" role="button" tabindex="0" style="--stage:${STEP_COLOR[step]};">
      <span class="calx-card-bar" aria-hidden="true"></span>
      ${editor ? `<input type="checkbox" class="tg-check" data-all-pick="${escapeHtml(c.id)}" ${picked ? "checked" : ""} aria-label="${escapeHtml(t("tg.pickOne"))}" />` : ""}
      <span class="calx-card-main">
        <span class="calx-card-title">${code ? `<span class="tg-code">${escapeHtml(code)}</span>` : ""}${escapeHtml(c.title || t("common.untitled"))}</span>
        <span class="tg-all-meta">${escapeHtml(dayText(airDateOf(c)))} · ${escapeHtml(t(`cw.step.${step}`))}</span>
        <span class="tg-who">${who}</span>
        ${PARTS.filter((p) => a[p] && notes[p]).map((p) => `<span class="tg-note"><b>${t("tg.note.for", { name: escapeHtml(nameOf(brandId, a[p])) })}:</b> ${escapeHtml(notes[p])}</span>`).join("")}
      </span>
      <span class="tg-when">${escapeHtml(dayText(airDateOf(c)))}</span>
      <span class="calx-stage">${escapeHtml(t(`cw.step.${step}`))}</span>
    </div>`;
}

function allHTML(brandId, ui, { contents, editor, me }) {
  const by = ui.by;
  const usual = usualOfBrand(brandId);
  const names = (c) => assignIdsOf(assignOf(c, usual)).map((uid) => nameOf(brandId, uid));
  const list = contents.filter((c) => !c.deletedAt && !c.archived);
  const found = ui.q ? list.filter((c) => matchesQuery([videoCode(c), c.title, c.idea, ...names(c), ...Object.values(notesOf(c))], ui.q)) : list;
  const groups = groupByPeriod(found, by);
  // Weeks (months) already behind wait behind one button, unless searching.
  const nowKey = periodOf(localISODate(), by);
  const before = ui.q ? [] : groups.filter((g) => g.key && g.key < nowKey);
  const nBefore = before.reduce((n, g) => n + g.items.length, 0);
  const shown = ui.q || ui.showEarlier ? groups : groups.filter((g) => !g.key || g.key >= nowKey);
  ui.allPicked = new Set([...ui.allPicked].filter((id) => list.some((c) => c.id === id)));
  const tools = `
    <div class="tg-tools">
      <div class="search-box tg-search">${icon("search", { size: 16 })}<input class="input" id="tg-search" type="search" value="${escapeHtml(ui.q)}" placeholder="${escapeHtml(t("tg.all.searchPh"))}" aria-label="${escapeHtml(t("tg.all.searchAria"))}" autocomplete="off" /></div>
      <div class="segmented tg-by" role="group" aria-label="${escapeHtml(t("tg.all.byLabel"))}">
        <button type="button" data-by="week" class="${by === "week" ? "active" : ""}" aria-pressed="${by === "week"}">${t("tg.all.byWeek")}</button>
        <button type="button" data-by="month" class="${by === "month" ? "active" : ""}" aria-pressed="${by === "month"}">${t("tg.all.byMonth")}</button>
      </div>
    </div>`;
  const strip = usualStripHTML(brandId, { editor });
  if (!list.length) return `${strip}${tools}<p class="tg-empty">${t("tg.all.empty")}</p>`;
  if (!found.length) return `${strip}${tools}<p class="tg-empty">${escapeHtml(t("tg.all.noMatch", { q: ui.q }))}</p>`;
  return `${strip}${tools}
    ${nBefore ? `<button type="button" class="btn btn-ghost btn-sm tg-earlier${ui.showEarlier ? " is-open" : ""}" data-earlier aria-expanded="${ui.showEarlier}">${icon("chevronDown", { size: 14 })}${ui.showEarlier ? t("tg.all.earlierHide") : t("tg.all.earlier", { n: nBefore })}</button>` : ""}
    ${shown.map((g) => {
      const head = periodTitle(g.key, by);
      return `<section class="tg-group">
        <h2 class="tg-group-title">${escapeHtml(head.title)}${head.sub ? ` <em class="tg-range">${escapeHtml(head.sub)}</em>` : ""} <span>${g.items.length}</span></h2>
        <div class="tg-list">${g.items.map((c) => allRowHTML(c, { brandId, me, editor, picked: ui.allPicked.has(c.id), usual })).join("")}</div>
      </section>`;
    }).join("")}
    ${editor && ui.allPicked.size ? `<div class="tg-pickbar"><button type="button" class="btn btn-primary" data-assign-all-picked>${icon("users", { size: 15 })}${t("tg.assignPicked", { n: ui.allPicked.size })}</button></div>` : ""}`;
}

function addTodoHTML(people, ui) {
  if (!ui.adding) return "";
  return `<form class="tg-add${people.length < 2 ? " is-solo" : ""}" data-add-form>
      <input class="input" name="text" maxlength="200" required placeholder="${escapeHtml(t("tg.todo.ph"))}" aria-label="${escapeHtml(t("tg.todo.ph"))}" />
      ${people.length < 2 ? "" : `<label class="tg-add-field"><span>${t("tg.todo.for")}</span><select class="input" name="uid">${people.filter((p) => !p.klien).map((p) => `<option value="${escapeHtml(p.uid)}" ${p.uid === ui.person ? "selected" : ""}>${escapeHtml(p.name || "—")}${p.uid === myUid() ? ` (${t("tg.you")})` : ""}</option>`).join("")}</select></label>`}
      <label class="tg-add-field"><span>${t("tg.todo.due")}</span><input class="input" type="date" name="due" /></label>
      <div class="tg-add-actions"><button type="button" class="btn btn-secondary" data-add-cancel>${t("common.cancel")}</button><button type="submit" class="btn btn-primary">${t("tg.todo.save")}</button></div>
    </form>`;
}

// The list of someone who works on the brand alone. A long one shows its
// first rows and opens in place.
const SOLO_FIRST = { now: 12, undated: 5 };
function soloHTML(g, ui, { invite }) {
  const rowOf = (standing) => (x) => (x.todo ? todoRowHTML(x.todo, { canTick: true, canDelete: true }) : pieceRowHTML(x, { mine: true, standing, solo: true }));
  const part = (key, title, list, opts) => {
    const cut = !ui.more.has(key) && list.length > SOLO_FIRST[key] ? list.slice(0, SOLO_FIRST[key]) : list;
    return `${groupHTML(title, cut.map(rowOf("now")), { ...opts, count: list.length })}${cut.length < list.length ? `<button type="button" class="btn btn-ghost btn-sm tg-more" data-more="${key}">${icon("chevronDown", { size: 14 })}${t("tg.solo.more", { n: list.length })}</button>` : ""}`;
  };
  return `
    ${part("now", t("tg.g.now"), g.now, { empty: t(g.undated.length ? "tg.solo.emptyDated" : "tg.solo.empty") })}
    ${part("undated", t("tg.solo.undated"), g.undated, {})}
    ${groupHTML(t("tg.g.done"), g.done.map(rowOf("done")))}
    ${invite ? `<div class="tg-invite"><div><b>${t("tg.solo.invite.title")}</b><p>${t("tg.solo.invite.body")}</p></div><button type="button" class="btn btn-secondary btn-sm" data-invite>${icon("userPlus", { size: 15 })}${t("tg.inviteCta")}</button></div>` : ""}`;
}

export function render(root, { brandId }) {
  const ui = { person: null, picked: new Set(), allPicked: new Set(), adding: false, q: "", by: byOf(brandId), showEarlier: false, qTimer: 0, more: new Set() };
  const paint = () => {
    const brand = getBrand(brandId);
    if (!brand) { location.hash = "#/"; return; }
    // Someone is typing a to-do: leave the page as it is until they finish.
    if (ui.adding && root.contains(document.activeElement) && document.activeElement.closest?.("[data-add-form]")) return;
    const people = teamOf(brand);
    const me = myUid();
    const team = brandHasTeam(brand);
    const contents = listContent(brandId);
    const todos = brand.todos || {};
    const usual = usualOfBrand(brand);
    const editor = canAssign(brandId);
    // Whoever hands out work starts on "Semua"; everyone else on their own list.
    if (ui.person !== ALL && !people.some((p) => p.uid === ui.person)) ui.person = editor ? ALL : people.some((p) => p.uid === me) ? me : people[0]?.uid || null;
    const all = ui.person === ALL;
    // The search box keeps its focus and caret through a repaint.
    const typing = document.activeElement?.id === "tg-search" && root.contains(document.activeElement);
    const caret = typing ? document.activeElement.selectionStart : null;
    const mine = ui.person === me;
    const g = ui.person && !all ? tugasOf(ui.person, contents, todos, { usual }) : { now: [], later: [], done: [] };
    const personName = people.find((p) => p.uid === ui.person)?.name || "—";
    const row = (standing) => (x) => (x.todo ? todoRowHTML(x.todo, { canTick: editor || x.todo.uid === me, canDelete: editor }) : pieceRowHTML(x, { mine, standing }));
    root.innerHTML = `
      <div class="tg-page">
        <div class="calx-head">
          <div class="calx-head-title">
            <span class="calx-head-art cl-pic" style="--cat:#A974FF;--cat2:#6A4CF0">${createArtSVG("tugas")}</span>
            <div class="calx-head-text"><h1>${t(team ? "tg.title" : "tg.titleSolo")}</h1><p class="calx-head-what">${t(team ? "tg.lead" : "tg.leadSolo")}</p></div>
          </div>
          <div class="pq-actions">
            ${editor ? `<button type="button" class="cl-cta" data-add-open><span>${t("tg.todo.add")}</span><span class="cl-cta-dot">${icon("plus", { size: 18 })}</span></button>` : ""}
          </div>
        </div>
        ${team ? `
        ${addTodoHTML(people, ui)}
        <div class="tg-people" role="tablist" aria-label="${escapeHtml(t("tg.peopleLabel"))}">
          <button type="button" role="tab" class="tg-person tg-person-all ${all ? "is-on" : ""}" data-person="${ALL}" aria-selected="${all}">
            <span class="tg-all-dot" aria-hidden="true">${icon("users", { size: 14 })}</span><span>${t("tg.tab.all")}</span>
          </button>
          ${people.map((p) => {
            const n = nowCount(p.uid, contents, todos, usual);
            return `<button type="button" role="tab" class="tg-person ${p.uid === ui.person ? "is-on" : ""}" data-person="${escapeHtml(p.uid)}" aria-selected="${p.uid === ui.person}">
              ${personDotHTML(p.name, { size: 26 })}<span>${escapeHtml(p.name || "—")}${p.uid === me ? ` <small>(${t("tg.you")})</small>` : p.klien ? ` <small>(${t("tg.klien")})</small>` : ""}</span>${n ? `<b>${n}</b>` : ""}
            </button>`;
          }).join("")}
        </div>
        ${all ? allHTML(brandId, ui, { contents, editor, me }) : `
        ${groupHTML(t("tg.g.now"), g.now.map(row("now")), { empty: g.later.length || g.done.length ? t("tg.empty.now") : t("tg.empty.person", { name: escapeHtml(personName) }) })}
        ${groupHTML(t("tg.g.later"), g.later.map(row("later")), { sub: t("tg.g.later.sub") })}
        ${groupHTML(t("tg.g.done"), g.done.map(row("done")))}
        ${editor ? unassignedHTML(brandId, ui) : ""}`}` : `
        ${addTodoHTML(people, ui)}
        ${soloHTML(soloTugas(me, contents, todos), ui, { invite: editor && brand.ownerId === me })}`}
      </div>`;
    // A phone shows a few names at a time: bring the picked one into view.
    const on = qs(".tg-person.is-on", root);
    const strip = on?.parentElement;
    if (on && strip && strip.scrollWidth > strip.clientWidth) strip.scrollLeft = Math.max(0, on.offsetLeft - (strip.clientWidth - on.offsetWidth) / 2);
    if (typing) {
      const box = qs("#tg-search", root);
      box?.focus();
      if (box && caret != null) box.setSelectionRange(caret, caret);
    }
    wire(brand);
  };

  const saveTodos = (brand, next) => {
    updateBrand(brandId, { todos: pruneTodos(next) }, { base: { todos: brand.todos || {} } });
  };

  const wire = (brand) => {
    qsa("[data-person]", root).forEach((b) => b.addEventListener("click", () => { ui.person = b.dataset.person; paint(); }));
    qsa("[data-piece]", root).forEach((el) => {
      const open = () => openPiecePreview({ contentId: el.dataset.piece, onOpen: () => go(`#/brand/${brandId}/content/creator/${el.dataset.piece}`, { contentId: el.dataset.piece, fromLabel: t(brandHasTeam(brandId) ? "tg.title" : "tg.titleSolo") }), onChanged: paint });
      el.addEventListener("click", (e) => {
        const box = qs(".tg-check", el);
        if (box && e.target === box) return;
        // A finger that lands next to the small box still means the box
        // (detail 0: a click without a pointer, e.g. a screen reader's).
        if (box && e.detail && e.clientX < qs(".calx-card-main", el).getBoundingClientRect().left) { box.click(); return; }
        open();
      });
      el.addEventListener("keydown", (e) => { if (e.target === el && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); open(); } });
    });
    qsa("[data-all-pick]", root).forEach((box) => box.addEventListener("change", () => {
      if (box.checked) ui.allPicked.add(box.dataset.allPick);
      else ui.allPicked.delete(box.dataset.allPick);
      paint();
    }));
    qs("[data-usual]", root)?.addEventListener("click", () => openUsualDialog({ brandId, onDone: paint }));
    qs("[data-assign-all-picked]", root)?.addEventListener("click", () => {
      openAssignDialog({ brandId, contentIds: [...ui.allPicked], onDone: () => { ui.allPicked = new Set(); paint(); } });
    });
    qs("#tg-search", root)?.addEventListener("input", (e) => {
      ui.q = e.currentTarget.value;
      clearTimeout(ui.qTimer);
      ui.qTimer = setTimeout(paint, 150);
    });
    qsa("[data-by]", root).forEach((b) => b.addEventListener("click", () => { ui.by = b.dataset.by; setBy(brandId, ui.by); ui.showEarlier = false; paint(); }));
    qs("[data-earlier]", root)?.addEventListener("click", () => { ui.showEarlier = !ui.showEarlier; paint(); });
    qsa("[data-pick]", root).forEach((box) => box.addEventListener("change", () => {
      if (box.checked) ui.picked.add(box.dataset.pick);
      else ui.picked.delete(box.dataset.pick);
      paint();
    }));
    qs("[data-pick-all]", root)?.addEventListener("click", (e) => {
      const on = e.currentTarget.dataset.pickAll === "1";
      ui.picked = new Set(on ? qsa("[data-pick]", root).map((x) => x.dataset.pick) : []);
      paint();
    });
    qs("[data-assign-picked]", root)?.addEventListener("click", () => {
      openAssignDialog({ brandId, contentIds: [...ui.picked], onDone: () => { ui.picked = new Set(); paint(); } });
    });
    qsa("[data-more]", root).forEach((b) => b.addEventListener("click", () => { ui.more.add(b.dataset.more); paint(); }));
    qs("[data-invite]", root)?.addEventListener("click", async () => {
      const { openShareDialog } = await import("./team-panel.js");
      openShareDialog({ brandId });
    });
    qs("[data-add-open]", root)?.addEventListener("click", () => {
      ui.adding = true;
      paint();
      qs("[data-add-form] [name=text]", root)?.focus();
    });
    qs("[data-add-cancel]", root)?.addEventListener("click", () => { ui.adding = false; paint(); });
    qs("[data-add-form]", root)?.addEventListener("submit", (e) => {
      e.preventDefault();
      const f = new FormData(e.currentTarget);
      const todo = newTodo({ id: rid(), text: f.get("text"), uid: f.get("uid") || myUid(), due: f.get("due") || "", by: myUid() });
      if (!todo) return;
      ui.adding = false;
      ui.person = todo.uid;
      saveTodos(brand, { ...(brand.todos || {}), [todo.id]: todo });
      toast(t("tg.todo.added"));
      paint();
    });
    qsa("[data-tick]", root).forEach((b) => b.addEventListener("click", () => {
      const cur = brand.todos?.[b.dataset.tick];
      if (!cur) return;
      const done = !cur.done;
      saveTodos(brand, { ...brand.todos, [cur.id]: { ...cur, done, doneAt: done ? Date.now() : null } });
      paint();
    }));
    qsa("[data-del]", root).forEach((b) => b.addEventListener("click", () => {
      const next = { ...(brand.todos || {}) };
      delete next[b.dataset.del];
      saveTodos(brand, next);
      paint();
    }));
  };

  paint();
  return onChange(paint);
}

// The Konten card's line: what's the signed-in person's turn, else how
// much the team has to do.
export function cardStatus(brandId) {
  const brand = getBrand(brandId);
  if (!brand) return { text: t("tg.card.none") };
  const contents = listContent(brandId);
  const todos = brand.todos || {};
  if (!brandHasTeam(brand)) {
    const { now } = soloTugas(myUid(), contents, todos);
    const late = now.filter((x) => lateOf(x.todo ? x.todo.due : x.c.scheduleDate, false)).length;
    if (late) return { text: t("tg.card.late", { n: late }), warn: true };
    return { text: now.length ? t("tg.card.solo", { n: now.length }) : t("tg.card.none") };
  }
  const usual = usualOfBrand(brand);
  const mine = nowCount(myUid(), contents, todos, usual);
  if (mine) return { text: t("tg.card.mine", { n: mine }), warn: true };
  const all = teamOf(brand).reduce((n, p) => n + nowCount(p.uid, contents, todos, usual), 0);
  return { text: all ? t("tg.card.team", { n: all }) : t("tg.card.none") };
}
