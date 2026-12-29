// "Dobel cek" before a video goes out (owner, 2026-12-29: "Ada beberapa
// konten dobel footagenya (sebelum upload wajib dobel cek)").
//
// Two halves:
//   1. twinsOf(): the very same file sitting in another piece (or in an older
//      cut of this one). A video re-exported is a different file, but the one
//      dropped in the wrong folder is the same to the byte, so the size in
//      bytes tells: no need to read hundreds of MB.
//   2. askCutCheck(): the video, its code, title and day side by side, and a
//      box to tick, before "Kirim ke klien", Instagram and Facebook.
import { icon } from "./icons.js";
import { qs, qsa, escapeHtml } from "./dom.js";
import { openModal, closeOverlay } from "./modals.js";
import { t } from "./i18n.js";

const TINY = 20_000; // bytes: below this the same size is chance (an empty clip, a small image)

// `sizeOf(c, v)` → bytes, 0 when unknown here. → [{ c, v, own }] — `own`:
// an older cut of the same piece ("Revisi 2" is the first cut again).
export function twinsOf({ contentId, versionId = "", size }, pieces, sizeOf) {
  if (!(size > TINY)) return [];
  const out = [];
  for (const c of pieces) {
    const hit = (c.posting?.versions || []).find((v) => !(c.id === contentId && v.id === versionId) && sizeOf(c, v) === size);
    if (hit) out.push({ c, v: hit, own: c.id === contentId });
  }
  return out;
}

// Every piece whose newest (or chosen) cut is also in another piece:
// contentId → the other piece. One pass, for a whole list.
export function twinMap(pieces, sizeOf) {
  const by = new Map();
  for (const c of pieces) for (const v of c.posting?.versions || []) {
    const size = sizeOf(c, v);
    if (size > TINY) by.set(size, [...(by.get(size) || []), c]);
  }
  const out = new Map();
  for (const c of pieces) {
    const p = c.posting || {};
    const v = p.versions?.find((x) => x.id === p.finalId) || p.versions?.at?.(-1);
    const other = v && by.get(sizeOf(c, v))?.find((x) => x.id !== c.id);
    if (other) out.set(c.id, other);
  }
  return out;
}

// Raw clips already attached to a piece: file → that piece. Drive keeps the
// size of every clip, whatever it was renamed to.
export function clipTwins(files, pieces) {
  const at = new Map();
  for (const c of pieces) for (const f of c.footage?.files || []) if (Number(f.size) > TINY && !at.has(Number(f.size))) at.set(Number(f.size), c);
  return files.filter((f) => at.has(f.size)).map((f) => ({ file: f, c: at.get(f.size) }));
}

const nameOf = (c, code) => [code(c), c.title || t("common.untitled")].filter(Boolean).join(" · ");
const twinLines = (twins, code) => twins.slice(0, 4).map((x) => `<li>${escapeHtml(x.own ? t("dc.twin.own", { label: x.label }) : nameOf(x.c, code))}${!x.own && x.c.status === "published" ? ` <small>${t("dc.twin.posted")}</small>` : ""}</li>`).join("");

// → Promise<boolean>. `src` and `twins` may be promises: the dialog opens at
// once and the go button waits for the look for doubles.
export function askCutCheck({ c, src = "", image = false, facts = [], twins, code, title, note = "", confirmLabel }) {
  return new Promise((resolve) => {
    let done = false;
    const end = (v) => { if (done) return; done = true; resolve(v); };
    const mediaHTML = (url) => (url ? (image ? `<img src="${escapeHtml(url)}" alt="">` : `<video src="${escapeHtml(url)}" controls playsinline preload="auto"></video>`) : `<span class="dc-nomedia">${icon("play", { size: 22 })}<small>${t("dc.noMedia")}</small></span>`);
    const overlay = openModal({
      title: title || t("dc.title"),
      width: "min(620px, 94vw)",
      bodyHTML: `<div class="dc">
          <div class="dc-media"><span class="dc-nomedia">${icon("cloud", { size: 22 })}<small>${t("dc.loading")}</small></span></div>
          <div class="dc-side">
            <p class="dc-ask">${t("dc.ask")}</p>
            <h3>${escapeHtml(nameOf(c, code))}</h3>
            <ul class="dc-facts">${facts.filter(Boolean).map((f) => `<li>${escapeHtml(f)}</li>`).join("")}</ul>
            <div class="dc-twins" aria-live="polite"><p class="dc-wait">${icon("refresh", { size: 14 })}${t("dc.looking")}</p></div>
            <label class="dc-tick"><input type="checkbox" data-dc-tick><span>${t("dc.tick")}</span></label>
            ${note ? `<p class="dc-note">${note}</p>` : ""}
          </div>
        </div>`,
      footHTML: `<button type="button" class="btn btn-secondary" data-dc-no>${t("common.cancel")}</button><button type="button" class="btn btn-primary" data-dc-go disabled>${escapeHtml(confirmLabel)}</button>`,
    });
    Promise.resolve(src).catch(() => "").then((url) => { const box = qs(".dc-media", overlay); if (box) box.innerHTML = mediaHTML(url); });
    let looked = false;
    const go = qs("[data-dc-go]", overlay), tick = qs("[data-dc-tick]", overlay);
    const ready = () => { go.disabled = !(looked && tick.checked); };
    tick.addEventListener("change", ready);
    go.addEventListener("click", () => { end(true); closeOverlay(overlay); });
    qsa("[data-dc-no], [data-close]", overlay).forEach((b) => b.addEventListener("click", () => { end(false); closeOverlay(overlay); }));
    // Closed any other way (Esc, a click outside) = no.
    const gone = new MutationObserver(() => { if (!overlay.isConnected) { gone.disconnect(); end(false); } });
    gone.observe(document.body, { childList: true });
    Promise.resolve(twins).catch(() => null).then((list) => {
      looked = true;
      const box = qs(".dc-twins", overlay);
      if (box) {
        box.innerHTML = list === null ? `<p class="dc-wait">${t("dc.unknown")}</p>`
          : list?.length ? `<div class="dc-warn" role="alert"><b>${icon("info", { size: 15 })}${t("dc.twin.title")}</b><ul>${twinLines(list, code)}</ul></div>`
          : `<p class="dc-ok">${icon("check", { size: 14 })}${t("dc.clean")}</p>`;
      }
      ready();
    });
  });
}

// A file picked that already sits in another piece, before it's uploaded.
export function askTwinUpload({ twins, code }) {
  return new Promise((resolve) => {
    let done = false;
    const end = (v) => { if (!done) { done = true; resolve(v); } };
    const overlay = openModal({
      title: t("dc.up.title"),
      width: "min(460px, 94vw)",
      bodyHTML: `<div class="dc-warn" role="alert"><b>${icon("info", { size: 15 })}${t("dc.twin.title")}</b><ul>${twinLines(twins, code)}</ul></div><p class="dc-note">${t("dc.up.body")}</p>`,
      footHTML: `<button type="button" class="btn btn-secondary" data-dc-go>${t("dc.up.anyway")}</button><button type="button" class="btn btn-primary" data-dc-no>${t("dc.up.other")}</button>`,
    });
    qs("[data-dc-go]", overlay).addEventListener("click", () => { end(true); closeOverlay(overlay); });
    qsa("[data-dc-no], [data-close]", overlay).forEach((b) => b.addEventListener("click", () => { end(false); closeOverlay(overlay); }));
    const gone = new MutationObserver(() => { if (!overlay.isConnected) { gone.disconnect(); end(false); } });
    gone.observe(document.body, { childList: true });
  });
}

// Raw clips already in Brandlab → "skip" (the default), "all" or null.
export function askTwinClips({ twins, total, code }) {
  return new Promise((resolve) => {
    let done = false;
    const end = (v) => { if (!done) { done = true; resolve(v); } };
    const rows = twins.slice(0, 6).map((x) => `<li>${escapeHtml(x.file.name)} <small>${escapeHtml(t("dc.clip.in", { name: nameOf(x.c, code) }))}</small></li>`).join("");
    const left = total - twins.length;
    const overlay = openModal({
      title: t("dc.clip.title", { n: twins.length }),
      width: "min(480px, 94vw)",
      bodyHTML: `<ul class="dc-clips">${rows}</ul>${twins.length > 6 ? `<p class="dc-note">${t("dc.clip.more", { n: twins.length - 6 })}</p>` : ""}<p class="dc-note">${t("dc.clip.body")}</p>`,
      footHTML: `<button type="button" class="btn btn-secondary" data-dc="all">${t("dc.clip.all")}</button><button type="button" class="btn btn-primary" data-dc="skip">${left ? t("dc.clip.skip", { n: left }) : t("dc.clip.none")}</button>`,
    });
    qsa("[data-dc]", overlay).forEach((b) => b.addEventListener("click", () => { end(b.dataset.dc); closeOverlay(overlay); }));
    const gone = new MutationObserver(() => { if (!overlay.isConnected) { gone.disconnect(); end(null); } });
    gone.observe(document.body, { childList: true });
  });
}
