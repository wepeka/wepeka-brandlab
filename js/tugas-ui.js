// Tugas tim on screen (2026-12-14): the "Who works on this?" dialog, the
// "Dikerjakan oleh" rows a piece shows, and the Kalender's "Tugasku" switch.
// The rules of it (parts, whose turn) are in js/tugas.js.
import { getBrand, getContent, updateContent, updateBrand, canDo, storeUid, isOwnBrand } from "./store.js";
import { roleOfMember } from "./permissions.js";
import { getCachedAccount } from "./account.js";
import { auth } from "./firebase.js";
import { escapeHtml, toast, initials } from "./dom.js";
import { openModal, closeOverlay, confirmDialog } from "./modals.js";
import { stepOfStatus } from "./stage-colors.js";
import { t } from "./i18n.js";
import { icon } from "./icons.js";
import { PARTS, STEP_PART, assignOf, assignPatch, assignChanged, notesOf, noteFor, peopleOf, hasTeam, isMine, myPartsOf, usualOf, usualPatch, partDone, currentPart, reopenStatus } from "./tugas.js";

export const myUid = () => storeUid() || auth?.currentUser?.uid || null;
const ownName = () => getCachedAccount()?.displayName || auth?.currentUser?.displayName || (auth?.currentUser?.email || "").split("@")[0] || "";

// The people of a brand, the signed-in person's own name filled in.
export function teamOf(brandOrId) {
  const b = typeof brandOrId === "string" ? getBrand(brandOrId) : brandOrId;
  return peopleOf(b, { ownerName: b && b.ownerId === myUid() ? ownName() : "" });
}
export const brandHasTeam = (brandOrId) => hasTeam(typeof brandOrId === "string" ? getBrand(brandOrId) : brandOrId);
// The brand's "Biasanya dikerjakan oleh" (js/tugas.js usualOf).
export const usualOfBrand = (brandOrId) => usualOf(typeof brandOrId === "string" ? getBrand(brandOrId) : brandOrId);
// Who puts people on pieces and adds to-dos for others: the brand's owner
// and its Admins. Everyone else gets the simple view: their own list (they
// still tick their own to-dos and move their own pieces on as before).
export function canAssign(brandOrId) {
  const b = typeof brandOrId === "string" ? getBrand(brandOrId) : brandOrId;
  if (!b) return false;
  if (isOwnBrand(b)) return true;
  return roleOfMember(b.members?.[myUid()]) === "admin" && canDo(b, "create", "edit");
}

export function nameOf(brandId, uid) {
  if (!uid) return "";
  const p = teamOf(brandId).find((x) => x.uid === uid);
  return p?.name || "—";
}
// A person as a choice in a select: "Wepeka (kamu)", "Dessy (Klien)", and
// "· biasanya" on the part's usual person.
function optionText(x, { me, usual = false } = {}) {
  const tag = x.uid === me ? ` (${t("tg.you")})` : x.klien ? ` (${t("tg.klien")})` : "";
  return `${x.name || "—"}${tag}${usual ? ` · ${t("tg.usual.mark")}` : ""}`;
}

// A round initial in a colour of its own (the same person, the same colour).
const HUES = [212, 152, 28, 280, 340, 190, 48, 100];
export function personDotHTML(name, { size = 22 } = {}) {
  const n = String(name || "?");
  let h = 0;
  for (const ch of n) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  return `<span class="tg-dot" style="--h:${HUES[h % HUES.length]};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.46)}px;" aria-hidden="true">${escapeHtml(initials(n))}</span>`;
}

// A note handed out with a part, as people read it.
export const noteHTML = (text, cls = "tg-note") => (text ? `<span class="${cls}"><b>${t("tg.note.label")}</b> ${escapeHtml(text)}</span>` : "");

// "Dikerjakan oleh": one line per part, for a piece's preview, each with
// the note that came with it.
// `hideMine`: my own note already stands on top of the piece (myNotesHTML).
export function assignRowsHTML(c, { hideMine = false } = {}) {
  const a = assignOf(c, usualOfBrand(c.brandId));
  const notes = notesOf(c);
  const me = myUid();
  return `<div class="tg-rows">${PARTS.map((p) => {
    const uid = a[p];
    const name = uid ? nameOf(c.brandId, uid) : "";
    return `<div class="tg-row">
      <span class="tg-row-part"><b>${t(`tg.part.${p}`)}</b><small>${t(`tg.part.${p}.sub`)}</small></span>
      <span class="tg-row-who ${uid ? "" : "is-none"}">${uid ? `${personDotHTML(name)}<span>${escapeHtml(name)}${uid === me ? ` <small>(${t("tg.you")})</small>` : ""}</span>` : t("tg.none")}</span>
      ${uid && notes[p] && !(hideMine && uid === me) ? noteHTML(notes[p], "tg-note tg-row-note") : ""}
    </div>`;
  }).join("")}</div>`;
}

// "Catatan buat kamu": what was left for the person looking at the piece,
// on top of it (owner, 2026-12-18: the one who shoots knows it's theirs from
// their login, but not who to film: "Christine tahu harus nyari Miss Maria").
const noteBoxHTML = (head, text) => `<div class="tg-callout">${icon("edit", { size: 15 })}<div><b>${escapeHtml(head)}</b><p>${escapeHtml(text)}</p></div></div>`;
export function myNotesHTML(c) {
  const parts = myPartsOf(c, myUid(), usualOfBrand(c.brandId)).filter((p) => noteFor(c, p));
  return parts.map((p) => noteBoxHTML(`${t("tg.note.forMe")} · ${t(`tg.part.${p}`)}`, noteFor(c, p))).join("");
}
// The same note on the piece's step in Creator and in Rencana, for whoever
// opens it there ("Catatan buat Christine").
export function stepNoteHTML(c, step) {
  const part = STEP_PART[step];
  const text = part && brandHasTeam(c.brandId) ? noteFor(c, part) : "";
  const uid = text ? assignOf(c, usualOfBrand(c.brandId))[part] : null;
  if (!uid) return "";
  return noteBoxHTML(uid === myUid() ? t("tg.note.forMe") : t("tg.note.for", { name: nameOf(c.brandId, uid) }), text);
}

const partStateHTML = (p, done, now) => (done ? `${icon("check", { size: 11 })}${t("tg.part.done")}` : t(now ? "tg.part.now" : `tg.part.${p}.sub`));

// Who does each part, with their note right under them, inside the piece's
// own widget (js/piece-preview.js). Every change saves by itself.
export function assignFormHTML(c) {
  const people = teamOf(c.brandId);
  const usual = usualOfBrand(c.brandId);
  const me = myUid();
  const a = assignOf(c, usual);
  const notes = notesOf(c);
  const cur = currentPart(c);
  return `<div class="tg-form tg-inline">${PARTS.map((p) => {
    const done = partDone(c, p);
    return `
    <div class="tg-inline-part ${done ? "is-done" : ""}${p === cur ? " is-now" : ""}" data-inline="${p}">
      <label class="tg-field">
        <span class="tg-field-part"><b>${t(`tg.part.${p}`)}</b><small data-part-state>${partStateHTML(p, done, p === cur)}</small></span>
        <select class="input" data-part="${p}">
          <option value="" ${a[p] ? "" : "selected"}>${t("tg.none")}</option>
          ${people.map((x) => `<option value="${escapeHtml(x.uid)}" ${a[p] === x.uid ? "selected" : ""}>${escapeHtml(optionText(x, { me, usual: usual.who[p] === x.uid }))}</option>`).join("")}
        </select>
      </label>
      <textarea class="input tg-note-input" rows="1" maxlength="500" data-note="${p}" ${a[p] ? "" : "hidden"} aria-label="${escapeHtml(t("tg.note.aria", { part: t(`tg.part.${p}`) }))}" placeholder="${escapeHtml(t(`tg.note.ph.${p}`))}">${escapeHtml(notes[p])}</textarea>
      <div data-back-slot="${p}">${backLineHTML(c, p)}</div>
    </div>`;
  }).join("")}</div>`;
}

// Under a person put on a part the piece already went past: it just moved
// back for them ("Batalkan" puts it where it was), or it can be.
function backLineHTML(c, p, movedFrom = "") {
  const uid = assignOf(c, usualOfBrand(c.brandId))[p];
  if (!uid) return "";
  const step = (status) => t(`cw.step.${stepOfStatus(status)}`);
  if (movedFrom) return `<div class="tg-back is-moved"><span>${escapeHtml(t("tg.back.moved", { step: t(`tg.part.${p}`), name: uid === myUid() ? t("tg.you") : nameOf(c.brandId, uid) }))}</span><button type="button" data-back-undo="${p}">${escapeHtml(t("tg.back.undo", { step: step(movedFrom) }))}</button></div>`;
  if (!reopenStatus(c, p)) return "";
  return `<div class="tg-back"><span>${escapeHtml(t("tg.back.past", { step: step(c.status) }))}</span><button type="button" data-back="${p}">${escapeHtml(t("tg.back.btn", { step: t(`tg.part.${p}`) }))}</button></div>`;
}

export function wireAssignForm(root, contentId, { onSaved = () => {}, onStep = () => {} } = {}) {
  const status = root.querySelector("[data-assign-status]");
  const say = (key, cls = "") => { if (status) { status.textContent = t(key); status.className = `tg-autosave ${cls}`; } };
  const timers = {};
  const save = (p) => {
    clearTimeout(timers[p]);
    const c = getContent(contentId);
    if (!c) return;
    const who = root.querySelector(`[data-part="${p}"]`).value;
    const note = root.querySelector(`[data-note="${p}"]`).value;
    const patch = assignPatch(c, { [p]: who || null }, { notes: { [p]: note }, usual: usualOfBrand(c.brandId) });
    if (!assignChanged(c, patch)) return;
    if (!updateContent(contentId, patch)) { say("tg.autosave.fail", "is-bad"); return; }
    say("tg.autosave.done", "is-ok");
    onSaved();
  };
  // What each part says about itself follows the piece's step.
  let moved = null; // { part, from }: the part that just brought it back
  const refreshParts = () => {
    const c = getContent(contentId);
    if (!c) return;
    const cur = currentPart(c);
    root.querySelectorAll("[data-inline]").forEach((box) => {
      const p = box.dataset.inline;
      const done = partDone(c, p);
      box.classList.toggle("is-done", done);
      box.classList.toggle("is-now", p === cur);
      box.querySelector("[data-part-state]").innerHTML = partStateHTML(p, done, p === cur);
      box.querySelector("[data-back-slot]").innerHTML = backLineHTML(c, p, moved?.part === p ? moved.from : "");
    });
  };
  const setStatus = (status) => {
    if (!updateContent(contentId, { status })) { say("tg.autosave.fail", "is-bad"); return false; }
    say("tg.autosave.done", "is-ok");
    return true;
  };
  const bringBack = (p) => {
    const c = getContent(contentId);
    const to = c && reopenStatus(c, p);
    const from = c?.status;
    if (!to || !setStatus(to)) return;
    moved = { part: p, from };
    onStep();
    onSaved();
  };
  root.addEventListener("click", (e) => {
    const back = e.target.closest("[data-back]");
    const undo = e.target.closest("[data-back-undo]");
    if (back) bringBack(back.dataset.back);
    else if (undo && moved && setStatus(moved.from)) { moved = null; onStep(); onSaved(); }
    else return;
    refreshParts();
  });
  const grow = (box) => { box.style.height = "auto"; box.style.height = `${box.scrollHeight + 2}px`; };
  root.querySelectorAll("[data-part]").forEach((s) => s.addEventListener("change", () => {
    const box = root.querySelector(`[data-note="${s.dataset.part}"]`);
    box.hidden = !s.value;
    if (s.value) grow(box);
    save(s.dataset.part);
    // Handed to someone after the piece went past that part: it comes back
    // to it, so it lands on their Beranda as their turn.
    if (s.value) bringBack(s.dataset.part);
    refreshParts();
  }));
  root.querySelectorAll("[data-note]").forEach((box) => {
    if (!box.hidden) grow(box);
    box.addEventListener("input", () => {
      grow(box);
      clearTimeout(timers[box.dataset.note]);
      timers[box.dataset.note] = setTimeout(() => save(box.dataset.note), 700);
    });
    box.addEventListener("blur", () => save(box.dataset.note));
  });
}

// The dialog: one select per part. With several pieces, a part they don't
// share starts at "Biarkan (beda-beda)" and stays untouched unless changed.
export function openAssignDialog({ brandId, contentIds, onDone = () => {} }) {
  const pieces = (contentIds || []).map(getContent).filter(Boolean);
  if (!pieces.length) return null;
  const people = teamOf(brandId);
  const usual = usualOfBrand(brandId);
  const me = myUid();
  const KEEP = "__keep";
  const startOf = (p) => {
    const vals = new Set(pieces.map((c) => assignOf(c, usual)[p] || ""));
    return vals.size === 1 ? [...vals][0] : KEEP;
  };
  const optionHTML = (p) => {
    const start = startOf(p);
    return `${start === KEEP ? `<option value="${KEEP}" selected>${t("tg.keep")}</option>` : ""}
      <option value="" ${start === "" ? "selected" : ""}>${t("tg.none")}</option>
      ${people.map((x) => `<option value="${escapeHtml(x.uid)}" ${start === x.uid ? "selected" : ""}>${escapeHtml(optionText(x, { me, usual: usual.who[p] === x.uid }))}</option>`).join("")}`;
  };
  // A note per part: the pieces' own when they share it; when they differ,
  // an empty box leaves each piece's note as it is.
  const noteStart = (p) => {
    const vals = new Set(pieces.map((c) => notesOf(c)[p]));
    return vals.size === 1 ? { text: [...vals][0], mixed: false } : { text: "", mixed: true };
  };
  const many = pieces.length > 1;
  const overlay = openModal({
    title: escapeHtml(many ? t("tg.assign.titleN", { n: pieces.length }) : t("tg.assign.title")),
    width: "min(460px, 94vw)",
    bodyHTML: `
      <p class="tg-lead">${t("tg.assign.lead")}</p>
      ${many ? "" : `<p class="tg-piece">${escapeHtml(pieces[0].title || t("common.untitled"))}</p>`}
      <div class="tg-form">${PARTS.map((p) => {
        const n = noteStart(p);
        return `
        <div class="tg-field-wrap" data-wrap="${p}">
          <label class="tg-field">
            <span class="tg-field-part"><b>${t(`tg.part.${p}`)}</b><small>${t(`tg.part.${p}.sub`)}</small></span>
            <select class="input" data-part="${p}">${optionHTML(p)}</select>
          </label>
          <button type="button" class="tg-note-add" data-note-add="${p}" ${n.text ? "hidden" : ""}>${icon("plus", { size: 13 })}${t("tg.note.add")}</button>
          <textarea class="input tg-note-input" rows="2" maxlength="500" data-note="${p}" ${n.text ? "" : "hidden"} ${n.mixed ? `data-mixed="1"` : ""} aria-label="${escapeHtml(t("tg.note.aria", { part: t(`tg.part.${p}`) }))}" placeholder="${escapeHtml(n.mixed ? t("tg.note.mixed") : t(`tg.note.ph.${p}`))}">${escapeHtml(n.text)}</textarea>
        </div>`;
      }).join("")}
      </div>`,
    footHTML: `<button type="button" class="btn btn-secondary" data-cancel>${t("common.cancel")}</button><button type="button" class="btn btn-primary" data-save>${t("common.save")}</button>`,
    onMount: (el) => {
      // A note only means something with someone on the part; its box opens
      // on "Tambah catatan" (or when there's one already), so four parts
      // stay short on a phone.
      const showNote = (s) => {
        const p = s.dataset.part;
        const box = el.querySelector(`[data-note="${p}"]`);
        const add = el.querySelector(`[data-note-add="${p}"]`);
        const none = s.value === "";
        const open = !!box?.value.trim() || box?.dataset.open === "1";
        if (box) box.hidden = none || !open;
        if (add) add.hidden = none || open;
      };
      el.querySelectorAll("[data-part]").forEach((s) => { showNote(s); s.addEventListener("change", () => showNote(s)); });
      el.querySelectorAll("[data-note-add]").forEach((b) => b.addEventListener("click", () => {
        const box = el.querySelector(`[data-note="${b.dataset.noteAdd}"]`);
        if (!box) return;
        box.dataset.open = "1";
        showNote(el.querySelector(`[data-part="${b.dataset.noteAdd}"]`));
        box.focus();
      }));
      el.querySelector("[data-cancel]").addEventListener("click", () => closeOverlay(el));
      el.querySelector("[data-save]").addEventListener("click", () => {
        const parts = {};
        const notes = {};
        el.querySelectorAll("[data-part]").forEach((s) => { if (s.value !== KEEP) parts[s.dataset.part] = s.value || null; });
        el.querySelectorAll("[data-note]").forEach((x) => { if (!(x.dataset.mixed && !x.value.trim())) notes[x.dataset.note] = x.value; });
        let n = 0;
        for (const c of pieces) {
          const patch = assignPatch(c, parts, { notes, usual });
          if (!assignChanged(c, patch)) continue;
          if (updateContent(c.id, patch)) n++;
        }
        closeOverlay(el);
        toast(many ? t("tg.assign.savedN", { n: n || pieces.length }) : t("tg.assign.saved"));
        onDone();
        // Some of them already went past a part just handed out: ask once.
        const named = PARTS.filter((p) => parts[p]);
        const back = pieces.map((x) => { const c = getContent(x.id); return { c, to: c && named.map((p) => reopenStatus(c, p)).find(Boolean) }; }).filter((x) => x.to);
        if (!back.length) return;
        confirmDialog({ title: t("tg.back.askTitle", { n: back.length }), message: t("tg.back.askMsg"), confirmLabel: t("tg.back.askYes"), cancelLabel: t("tg.back.askNo") }).then((yes) => {
          if (!yes) return;
          for (const x of back) updateContent(x.c.id, { status: x.to });
          onDone();
        });
      });
    },
  });
  return overlay;
}

// "Biasanya dikerjakan oleh": who usually does each part on this brand
// (owner, 2026-12-14: "di quatro semua naskah dan upload pasang dari
// wepeka"). Every piece follows it unless the piece says otherwise.
export function usualStripHTML(brandId, { editor = false } = {}) {
  const usual = usualOfBrand(brandId);
  const set = PARTS.some((p) => usual.who[p]);
  if (!set && !editor) return "";
  const me = myUid();
  return `<div class="tg-usual">
      <div class="tg-usual-head"><b>${t("tg.usual.title")}</b>${editor ? `<button type="button" class="btn btn-ghost btn-sm" data-usual>${icon("users", { size: 14 })}${t("tg.assign.btn")}</button>` : ""}</div>
      ${set ? `<span class="tg-who">${PARTS.map((p) => {
        const uid = usual.who[p];
        const name = uid ? nameOf(brandId, uid) : "";
        return `<span class="tg-who-part ${uid ? "" : "is-none"}"><small>${t(`tg.part.${p}`)}</small>${uid ? `${personDotHTML(name, { size: 18 })}<b>${escapeHtml(name)}${uid === me ? ` <i>(${t("tg.you")})</i>` : ""}</b>` : `<b>${t("tg.none")}</b>`}</span>`;
      }).join("")}</span>` : `<p class="tg-usual-empty">${t("tg.usual.empty")}</p>`}
    </div>`;
}

export function openUsualDialog({ brandId, onDone = () => {} }) {
  const brand = getBrand(brandId);
  if (!brand) return null;
  const people = teamOf(brand);
  const usual = usualOf(brand);
  const me = myUid();
  return openModal({
    title: escapeHtml(t("tg.usual.title")),
    width: "min(460px, 94vw)",
    bodyHTML: `
      <p class="tg-lead">${t("tg.usual.lead")}</p>
      <div class="tg-form">${PARTS.map((p) => `
        <label class="tg-field">
          <span class="tg-field-part"><b>${t(`tg.part.${p}`)}</b><small>${t(`tg.part.${p}.sub`)}</small></span>
          <select class="input" data-usual-part="${p}">
            <option value="" ${usual.who[p] ? "" : "selected"}>${t("tg.none")}</option>
            ${people.map((x) => `<option value="${escapeHtml(x.uid)}" ${usual.who[p] === x.uid ? "selected" : ""}>${escapeHtml(optionText(x, { me }))}</option>`).join("")}
          </select>
        </label>`).join("")}
      </div>`,
    footHTML: `<button type="button" class="btn btn-secondary" data-cancel>${t("common.cancel")}</button><button type="button" class="btn btn-primary" data-save>${t("common.save")}</button>`,
    onMount: (el) => {
      el.querySelector("[data-cancel]").addEventListener("click", () => closeOverlay(el));
      el.querySelector("[data-save]").addEventListener("click", () => {
        const parts = {};
        el.querySelectorAll("[data-usual-part]").forEach((s) => { parts[s.dataset.usualPart] = s.value || null; });
        const cur = getBrand(brandId) || brand;
        const ok = updateBrand(brandId, usualPatch(cur, parts), { base: { assignDefault: cur.assignDefault || {}, assignDefaultAt: cur.assignDefaultAt || {} } });
        closeOverlay(el);
        toast(ok === null ? t("tg.usual.fail") : t("tg.usual.saved"));
        onDone();
      });
    },
  });
}

// The Kalender's switch: everyone starts on "Semua konten"; "Tugasku" is
// there once this person is on at least one piece of the brand, and the
// pick is kept per brand on this device.
const VIEW_KEY = (brandId) => `tugas:mine:${brandId}`;
export function mineOnly(brandId) {
  try { return localStorage.getItem(VIEW_KEY(brandId)) === "1"; } catch { return false; }
}
export function setMineOnly(brandId, on) {
  try { localStorage.setItem(VIEW_KEY(brandId), on ? "1" : "0"); } catch { /* this tab only */ }
}
export function mineCount(brandId, list) {
  const me = myUid();
  const usual = usualOfBrand(brandId);
  return (list || []).filter((c) => isMine(c, me, usual)).length;
}
export function mineSwitchHTML(brandId, list) {
  if (!brandHasTeam(brandId)) return "";
  const n = mineCount(brandId, list);
  if (!n) return "";
  const on = mineOnly(brandId);
  return `<div class="segmented tg-switch" role="group" aria-label="${escapeHtml(t("tg.view.label"))}">
    <button type="button" data-mine="0" class="${on ? "" : "active"}" aria-pressed="${!on}">${t("tg.view.all")}</button>
    <button type="button" data-mine="1" class="${on ? "active" : ""}" aria-pressed="${on}">${t("tg.view.mine", { n })}</button>
  </div>`;
}
// What the Kalender draws: every piece, or only this person's when they
// picked "Tugasku" (and are on any piece at all).
export function filterMine(brandId, list) {
  if (!mineOnly(brandId) || !brandHasTeam(brandId) || !mineCount(brandId, list)) return list;
  const me = myUid();
  const usual = usualOfBrand(brandId);
  return list.filter((c) => isMine(c, me, usual));
}
