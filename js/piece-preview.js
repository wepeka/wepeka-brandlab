// A piece at a glance from the Kalender (owner, 2026-12-14: "dari kalender
// saat di klik konten bisa di preview dulu … jadi aku gak perlu ke daftar
// konten dulu"): tapping a piece opens this card — where it is, when it
// goes out, the idea, the script and the caption, who works on it — with
// "Buka konten" for the whole page and "Hapus dari kalender".
import { getContent, getBrand, updateContent, canDo } from "./store.js";
import { STEP_KEYS, STEP_COLOR, STEP_COLOR2, stepOfStatus } from "./stage-colors.js";
import { videoCode } from "./video-codes.js";
import { escapeHtml, toast } from "./dom.js";
import { openModal, closeOverlay, confirmDialog } from "./modals.js";
import { icon } from "./icons.js";
import { t, getLang } from "./i18n.js";
import { assignRowsHTML, brandHasTeam, canAssign, openAssignDialog } from "./tugas-ui.js";

const isImg = (s) => /^(https:|data:image\/)/.test(String(s || ""));

function whenText(c) {
  if (!c.scheduleDate) return t("pv.noDate");
  const loc = getLang() === "en" ? "en-US" : "id-ID";
  const day = new Date(`${c.scheduleDate}T00:00:00`).toLocaleDateString(loc, { weekday: "long", day: "numeric", month: "long" });
  const time = c.posting?.time || "";
  return time ? `${day} · ${time}` : day;
}

const textBlock = (label, text, lines) => (String(text || "").trim()
  ? `<div class="pv-block"><span class="pv-label">${label}</span><p class="pv-text" style="-webkit-line-clamp:${lines};">${escapeHtml(String(text).trim())}</p></div>`
  : "");

function bodyHTML(c) {
  const step = stepOfStatus(c.status);
  const n = Math.min(STEP_KEYS.indexOf(step) + 1, 5);
  const stepName = t(`cw.step.${step}`);
  const code = videoCode(c);
  const meta = [c.platform, c.format].filter(Boolean).map(escapeHtml).join(" · ");
  const texts = `${textBlock(t("pv.idea"), c.idea, 3)}${textBlock(t("pv.script"), c.script, 6)}${textBlock(t("pv.caption"), c.caption, 3)}`;
  const team = brandHasTeam(c.brandId)
    ? `<div class="pv-team">
        <div class="pv-team-head"><span class="pv-label">${t("tg.by")}</span>${canAssign(c.brandId) ? `<button type="button" class="btn btn-ghost btn-sm" data-pv-assign>${icon("users", { size: 14 })}${t("tg.assign.btn")}</button>` : ""}</div>
        ${assignRowsHTML(c)}
      </div>`
    : "";
  return `
    <div class="pv">
      <div class="pv-top">
        ${isImg(c.thumbnail) ? `<span class="pv-thumb" style="background-image:url('${escapeHtml(c.thumbnail.replace(/'/g, "%27"))}')"></span>` : ""}
        <div class="pv-head">
          <div class="pv-chips">
            <span class="pv-step" style="--stage:${STEP_COLOR[step]};--stage2:${STEP_COLOR2[step]};">${step === "done" ? escapeHtml(t("cw.step.done")) : escapeHtml(t("pv.step", { step: stepName, n }))}</span>
            ${code ? `<span class="pv-code">${escapeHtml(code)}</span>` : ""}
          </div>
          <p class="pv-when">${icon("calendar", { size: 14 })}<span>${escapeHtml(whenText(c))}</span></p>
          ${meta ? `<p class="pv-meta">${meta}</p>` : ""}
        </div>
      </div>
      ${texts || `<p class="pv-empty">${t("pv.empty")}</p>`}
      ${team}
    </div>`;
}

export function openPiecePreview({ contentId, onOpen, onChanged = () => {} }) {
  const c = getContent(contentId);
  if (!c) return null;
  const canEdit = canDo(c.brandId, "create", "edit");
  const overlay = openModal({
    title: escapeHtml(c.title || t("common.untitled")),
    width: "min(520px, 94vw)",
    bodyHTML: bodyHTML(c),
    footHTML: `${c.scheduleDate && canEdit && c.status !== "published" ? `<button type="button" class="btn btn-ghost pv-remove" data-pv-remove>${icon("x", { size: 14 })}${t("calendar.removeFromCalendar")}</button>` : ""}
      <button type="button" class="btn btn-primary" data-pv-open>${t("pv.open")}${icon("arrowRight", { size: 15 })}</button>`,
    onMount: (el) => {
      el.querySelector(".modal")?.classList.add("pv-modal");
      el.querySelector(".modal")?.setAttribute("aria-label", t("pv.label"));
      const repaint = () => {
        const now = getContent(contentId);
        const body = el.querySelector(".modal-body");
        if (now && body) { body.innerHTML = bodyHTML(now); wire(); }
      };
      const wire = () => {
        el.querySelector("[data-pv-assign]")?.addEventListener("click", () => openAssignDialog({ brandId: c.brandId, contentIds: [contentId], onDone: () => { repaint(); onChanged(); } }));
      };
      wire();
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
