// A piece as one widget (owner, 2026-12-14, from the Kalender: "saat di klik
// konten bisa di preview dulu"; 2026-12-18, for Tugas Tim: "bisa lihat
// content dulu baru siapa yang ngerjain … ada scriptnya juga dan bisa lihat
// referensinya juga dan ngelink ke creator"). What the piece is comes first:
// the note left for whoever is looking, the idea, the script by part, the
// reference videos (one tap to watch), the shooting notes and the caption.
// Then who does each part, each with a note of their own, changed right here
// by whoever hands out the work. "Buka di Creator" opens the whole page.
import { getContent, getBrand, updateContent, canDo } from "./store.js";
import { STEP_KEYS, STEP_COLOR, STEP_COLOR2, stageOf } from "./stage-colors.js";
import { stageWord } from "./posting.js";
import { videoCode } from "./video-codes.js";
import { scriptBeatsHTML } from "./script-format.js";
import { gearItems, parseRefs } from "./rencana.js";
import { refsBodyHTML } from "./views/rencana.js";
import { escapeHtml, toast } from "./dom.js";
import { openModal, closeOverlay, confirmDialog } from "./modals.js";
import { icon } from "./icons.js";
import { t, getLang } from "./i18n.js";
import { assignRowsHTML, assignFormHTML, wireAssignForm, myNotesHTML, brandHasTeam, canAssign } from "./tugas-ui.js";

const isImg = (s) => /^(https:|data:image\/)/.test(String(s || ""));
const clean = (s) => String(s || "").trim();

function whenText(c) {
  if (!c.scheduleDate) return t("pv.noDate");
  const loc = getLang() === "en" ? "en-US" : "id-ID";
  const day = new Date(`${c.scheduleDate}T00:00:00`).toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long" });
  const time = c.posting?.time || "";
  return time ? `${day} · ${time}` : day;
}

// A long text starts short, with "Lihat semua" under it (wireClips drops the
// button where everything already fits).
const block = (key, label, body) => `
  <section class="pv-block" data-clip="${key}">
    <span class="pv-label">${label}</span>
    <div class="pv-clip">${body}</div>
    <button type="button" class="pv-more" data-clip-more hidden>${t("pv.more")}</button>
  </section>`;
const textBlock = (key, label, text) => (clean(text) ? block(key, label, `<p class="pv-text">${escapeHtml(clean(text))}</p>`) : "");
const fold = (label, body) => `<details class="pv-fold"><summary>${icon("chevronDown", { size: 14 })}<span>${label}</span></summary>${body}</details>`;

function contentHTML(c) {
  const script = clean(c.script);
  const refs = refsBodyHTML(c);
  const nRefs = parseRefs(c.reference).refs.length;
  const gear = gearItems(c.gear);
  const parts = [
    textBlock("idea", t("pv.idea"), c.idea),
    script ? block("script", t("pv.script"), scriptBeatsHTML(script, escapeHtml) || `<p class="pv-text">${escapeHtml(script)}</p>`) : "",
    refs ? `<section class="pv-block"><span class="pv-label">${t("rc.sec.refs")}${nRefs > 1 ? ` (${nRefs})` : ""}</span>${refs}</section>` : "",
    clean(c.notes) ? fold(t("rc.sec.notes"), `<p class="pv-text">${escapeHtml(clean(c.notes))}</p>`) : "",
    gear.length ? fold(t("rc.sec.gear"), `<p class="pv-text">${gear.map(escapeHtml).join("\n")}</p>`) : "",
    clean(c.caption) ? fold(t("pv.caption"), `<p class="pv-text">${escapeHtml(clean(c.caption))}</p>`) : "",
  ].join("");
  return parts || `<p class="pv-empty">${t("pv.empty")}</p>`;
}

function teamHTML(c) {
  if (!brandHasTeam(c.brandId)) return "";
  const editor = canAssign(c.brandId);
  return `
    <aside class="pv-side">
      <div class="pv-side-head"><b>${t(editor ? "tg.assign.title" : "tg.by")}</b>${editor ? `<span class="tg-autosave" data-assign-status role="status">${t("tg.autosave")}</span>` : ""}</div>
      ${editor ? assignFormHTML(c) : assignRowsHTML(c, { hideMine: true })}
    </aside>`;
}

function stepChipHTML(c) {
  const step = stageOf(c);
  const n = Math.min(STEP_KEYS.indexOf(step) + 1, 5);
  return `<span class="pv-step" style="--stage:${STEP_COLOR[step]};--stage2:${STEP_COLOR2[step]};">${escapeHtml(step === "done" ? t("cw.step.done") : t("pv.step", { step: stageWord(c, step), n }))}</span>`;
}

function bodyHTML(c) {
  const code = videoCode(c);
  const meta = [c.platform, c.format].filter(Boolean).map(escapeHtml).join(" · ");
  return `
    <div class="pv">
      <div class="pv-main">
        <div class="pv-top">
          ${isImg(c.thumbnail) ? `<span class="pv-thumb" style="background-image:url('${escapeHtml(c.thumbnail.replace(/'/g, "%27"))}')"></span>` : ""}
          <div class="pv-head">
            <div class="pv-chips">
              ${stepChipHTML(c)}
              ${code ? `<span class="pv-code">${escapeHtml(code)}</span>` : ""}
            </div>
            <p class="pv-when">${icon("calendar", { size: 14 })}<span>${escapeHtml(whenText(c))}</span></p>
            ${meta ? `<p class="pv-meta">${meta}</p>` : ""}
          </div>
        </div>
        ${brandHasTeam(c.brandId) ? myNotesHTML(c) : ""}
        ${contentHTML(c)}
      </div>
      ${teamHTML(c)}
    </div>`;
}

function wireClips(el) {
  el.querySelectorAll("[data-clip]").forEach((box) => {
    const clip = box.querySelector(".pv-clip");
    const more = box.querySelector("[data-clip-more]");
    // A few lines over isn't worth a button: show them.
    if (clip.scrollHeight <= clip.clientHeight + 48) { box.classList.add("is-open"); return; }
    more.hidden = false;
    more.addEventListener("click", () => {
      const open = box.classList.toggle("is-open");
      more.textContent = t(open ? "pv.less" : "pv.more");
      if (!open) box.scrollIntoView({ block: "nearest" });
    });
  });
}

// `canUnschedule`: "Hapus dari kalender" at the bottom, for the Kalender only.
export function openPiecePreview({ contentId, onOpen, onChanged = () => {}, canUnschedule = false }) {
  const c = getContent(contentId);
  if (!c) return null;
  const canEdit = canDo(c.brandId, "create", "edit");
  const team = brandHasTeam(c.brandId);
  const overlay = openModal({
    title: escapeHtml(c.title || t("common.untitled")),
    width: team ? "min(960px, 94vw)" : "min(560px, 94vw)",
    bodyHTML: bodyHTML(c),
    footHTML: `${canUnschedule && c.scheduleDate && canEdit && c.status !== "published" ? `<button type="button" class="btn btn-ghost pv-remove" data-pv-remove>${icon("x", { size: 14 })}${t("calendar.removeFromCalendar")}</button>` : ""}
      <button type="button" class="btn btn-primary" data-pv-open>${t("pv.open")}${icon("arrowRight", { size: 15 })}</button>`,
    onMount: (el) => {
      const modal = el.querySelector(".modal");
      modal?.classList.add("pv-modal");
      modal?.classList.toggle("has-team", team);
      modal?.setAttribute("aria-label", t("pv.label"));
      wireClips(el);
      const side = el.querySelector(".pv-side");
      if (side && canAssign(c.brandId)) wireAssignForm(side, contentId, { onSaved: onChanged, onStep: () => { el.querySelector(".pv-step").outerHTML = stepChipHTML(getContent(contentId)); } });
      el.querySelector("[data-pv-open]").addEventListener("click", () => { closeOverlay(el); onOpen?.(); });
      el.querySelector("[data-pv-remove]")?.addEventListener("click", async () => {
        const ok = await confirmDialog({ title: t("calendar.removeConfirmTitle"), message: t("calendar.removeConfirmMsg"), confirmLabel: t("common.remove") });
        if (!ok) return;
        updateContent(contentId, { scheduleDate: "" });
        closeOverlay(el);
        toast(t("calendar.removedToast"));
        onChanged();
      });
    },
  });
  return overlay;
}
// The brand a preview belongs to (callers that only hold the id).
export const brandOfPiece = (contentId) => getBrand(getContent(contentId)?.brandId);
