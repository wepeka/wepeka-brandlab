// The clips filmed with Brandlab's camera, put in a row (owner, 2026-12-30):
// watch one, film it again, change the order, delete it — then all of them
// go into the piece's Footage in that order, or into the phone's gallery,
// as separate clips or as one video. Two places show them:
//   openClipSheet()  the full screen after "Selesai" (or a tap on a clip)
//   clipsBoxHTML()   the box on the Syuting step, while clips wait here
// What a clip is and where it is kept: js/clip-store.js.
import { icon } from "../icons.js";
import { escapeHtml, toast } from "../dom.js";
import { t, getLang } from "../i18n.js";
import { currentUid } from "../account.js";
import { getContent } from "../store.js";
import { footageReady, checkFootageDrive, sendTakes, takesInFlight } from "../footage.js";
import { listClips, clipBlob, moveClip, dropClip, patchClip, tidyClips, isLoose, onClips, SAVED_DAYS } from "../clip-store.js";
import { joinClips } from "../clip-join.js";
import { recordingFileName, recordingExtension, devicePlatform, formatDuration } from "./teleprompter-record.js";

const size = (bytes) => {
  const mb = bytes / (1024 * 1024);
  const loc = getLang() === "en" ? "en-US" : "id-ID";
  return mb >= 1024 ? `${(mb / 1024).toLocaleString(loc, { maximumFractionDigits: 1 })} GB` : `${Math.max(0.1, mb).toLocaleString(loc, { maximumFractionDigits: mb >= 10 ? 0 : 1 })} MB`;
};
const sum = (clips, key) => clips.reduce((n, c) => n + (c[key] || 0), 0);
const count = (n) => t(n === 1 ? "cs.countOne" : "cs.count", { n });
const isPhone = () => devicePlatform() !== "desktop";
const here = () => t(isPhone() ? "cs.device.phone" : "cs.device.laptop");

export function clipTileHTML(c, number, { on = false, fresh = false } = {}) {
  return `<button type="button" class="ctile${on ? " is-on" : ""}${fresh ? " is-fresh" : ""}${c.w > c.h ? " is-wide" : ""}" data-clip="${escapeHtml(c.id)}" role="listitem" aria-label="${escapeHtml(t("cs.tile", { n: number, time: formatDuration(c.dur) }))}"${on ? ` aria-current="true"` : ""}>
      ${c.thumb ? `<img src="${c.thumb}" alt="" draggable="false">` : icon("film", { size: 18 })}
      <b>${number}</b><small>${formatDuration(c.dur)}</small>
    </button>`;
}

// Every clip of a piece that isn't on its way to Footage already.
async function waiting(piece, contentId) {
  const sending = takesInFlight(contentId);
  return (await listClips(currentUid() || "", piece)).filter((c) => !sending.has(c.id));
}
// Into Footage, in this order. A clip leaves this device once Drive has it.
async function send(contentId, piece, clips, blobs) {
  const takes = [];
  for (const c of clips) takes.push({ id: c.id, ext: recordingExtension(c.type), blob: blobs?.get(c.id) || (await clipBlob(c)) });
  sendTakes(contentId, takes, (id) => dropClip(id, piece));
  toast(t(takes.length === 1 ? "cs.sendingOne" : "cs.sending", { n: takes.length }));
  heard(piece);
}

// onFilm(clip|null): back to the camera — to film that one again, or one more.
// onClose({ sent }): the screen is gone.
export function openClipSheet({ piece, contentId, title = "", startId = "", saving = false, onFilm, onClose } = {}) {
  const platform = devicePlatform();
  const phone = isPhone();
  let clips = [];
  let at = startId; // the clip being watched
  let blobs = new Map();
  let url = "";
  let save = saving; // the ways to save are open
  let joined = null; // { key, state: "busy"|"ok"|"fail", file, code }
  let note = "";
  let closed = false;

  const el = document.createElement("div");
  el.className = "cs";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", t("cs.title"));
  el.innerHTML = `
    <div class="cs-card">
      <div class="cs-head">
        <strong id="cs-count"></strong><span id="cs-total"></span>
        <button type="button" class="icon-btn" id="cs-close" aria-label="${t("cs.close")}" title="${t("cs.close")}">${icon("x", { size: 20 })}</button>
      </div>
      <video class="cs-view" id="cs-view" controls playsinline></video>
      <div class="cs-row" id="cs-row" role="list" aria-label="${t("cs.row")}"></div>
      <div class="cs-act" id="cs-act"></div>
      <div class="cs-foot" id="cs-foot"></div>
    </div>`;
  document.body.appendChild(el);
  const $ = (sel) => el.querySelector(sel);
  const view = $("#cs-view");
  const cur = () => clips.find((c) => c.id === at) || clips[0];
  const drive = () => footageReady(getContent(contentId));

  // ---- drawing ----
  function paintHead() {
    $("#cs-count").textContent = count(clips.length);
    $("#cs-total").textContent = `${formatDuration(sum(clips, "dur"))} · ${size(sum(clips, "size"))}`;
  }
  function paintRow() {
    const c = cur();
    $("#cs-row").innerHTML = `${clips.map((x, i) => clipTileHTML(x, i + 1, { on: x.id === c?.id })).join("")}
      <button type="button" class="ctile ctile-add" data-more>${icon("plus", { size: 20 })}<small>${t("cs.more")}</small></button>`;
    const tile = $(".ctile.is-on");
    const row = $("#cs-row");
    if (tile) row.scrollLeft = tile.offsetLeft - row.clientWidth / 2 + tile.offsetWidth / 2;
  }
  function paintAct(asking = false) {
    const c = cur();
    if (!c) return;
    const i = clips.indexOf(c);
    $("#cs-act").innerHTML = asking
      ? `<b class="cs-ask">${t("cs.deleteAsk", { n: i + 1 })}</b>
         <button type="button" class="btn btn-secondary btn-sm" data-keep>${t("cs.deleteNo")}</button>
         <button type="button" class="btn btn-danger btn-sm" data-delete>${t("cs.delete")}</button>`
      : `<b>${t("cs.clip", { n: i + 1 })}</b>
         ${clips.length > 1 ? `<span class="cs-move">${t("cs.move")}
           <button type="button" class="icon-btn" data-move="-1" ${i ? "" : "disabled"} aria-label="${t("cs.earlier")}" title="${t("cs.earlier")}">${icon("chevronLeft", { size: 18 })}</button>
           <button type="button" class="icon-btn" data-move="1" ${i < clips.length - 1 ? "" : "disabled"} aria-label="${t("cs.later")}" title="${t("cs.later")}">${icon("chevronRight", { size: 18 })}</button>
         </span>` : ""}
         <button type="button" class="btn btn-ghost btn-sm" data-again>${t("cs.again")}</button>
         <button type="button" class="btn btn-ghost btn-sm" data-ask>${t("cs.delete")}</button>`;
    if (asking) $("[data-keep]").focus();
  }
  function paintFoot() {
    const d = drive();
    const n = clips.length;
    const send = d.can && (d.on || d.checking);
    const saveLabel = t(phone ? "cs.save.phone" : "cs.save.laptop");
    const waysOpen = save && n > 1;
    const lines = [];
    if (clips.some((c) => isLoose(c.id))) lines.push(`<p class="cs-warn">${icon("info", { size: 15 })}<span>${t("cs.loose")}</span></p>`);
    else if (d.can && !send) lines.push(`<p>${t("cs.driveOff", { device: here() })}</p>`);
    else if (send && !save) lines.push(`<p>${t("cs.sendNote")}</p>`);
    if (save || !send) lines.push(`<p>${t(`cs.saveHint.${platform}`)}</p>`);
    const share = platform === "android" && (save || !send) && canShare(files());
    $("#cs-foot").innerHTML = `
      ${send ? `<button type="button" class="btn btn-primary" data-send ${d.checking ? "disabled" : ""}>${icon("upload", { size: 16 })}<span>${d.checking ? t("ft.own.checking") : t(n === 1 ? "cs.sendOne" : "cs.send", { n })}</span></button>` : ""}
      ${waysOpen ? `
      <div class="cs-ways">
        <b>${saveLabel}</b>
        ${wayHTML(!send)}
        <button type="button" class="btn btn-secondary" data-save="each">${t("cs.each", { n })}</button>
      </div>` : `<button type="button" class="btn ${send ? "btn-secondary" : "btn-primary"}" data-save="${n > 1 ? "ask" : "each"}">${icon("download", { size: 16 })}<span>${saveLabel}</span></button>`}
      ${share ? `<button type="button" class="btn btn-ghost" data-share>${icon("send", { size: 15 })}<span>${t("cs.share")}</span></button>` : ""}
      ${lines.join("")}
      <p class="cs-note" role="status">${escapeHtml(note)}</p>`;
  }
  // One video out of all of them: made as soon as the choice is on screen,
  // so the tap that saves it can open the phone's own menu at once.
  function wayHTML(lead) {
    if (joined?.state === "fail") return `<p>${t(joined.code === "different" ? "cs.join.different" : "cs.join.cant")}</p>`;
    const busy = joined?.state !== "ok";
    return `<button type="button" class="btn ${lead ? "btn-primary" : "btn-secondary"}" data-save="one" ${busy ? "disabled" : ""}>${t(busy ? "cs.join.busy" : "cs.one")}</button>`;
  }
  const paint = () => { paintHead(); paintRow(); paintAct(); paintFoot(); };

  function watch(id, play = false) {
    at = id;
    const c = cur();
    if (url) URL.revokeObjectURL(url);
    url = "";
    const blob = c && blobs.get(c.id);
    if (!blob) return;
    url = URL.createObjectURL(blob);
    view.src = url;
    view.classList.toggle("is-wide", c.w > c.h);
    if (play) view.play?.()?.catch?.(() => {});
  }

  async function load() {
    clips = await waiting(piece, contentId);
    for (const c of clips) if (!blobs.has(c.id)) blobs.set(c.id, await clipBlob(c));
    if (closed) return;
    if (!clips.length) return end({ sent: false });
    if (!clips.some((c) => c.id === at)) at = clips[0].id;
  }

  // ---- saving ----
  const fileOf = (c, i) => new File([blobs.get(c.id)], recordingFileName(clips.length > 1 ? `${title || "video"} klip ${i + 1}` : title, c.type, new Date(c.at)), { type: blobs.get(c.id).type });
  const files = () => clips.filter((c) => blobs.has(c.id)).map(fileOf);
  function canShare(list) {
    try { return !!list.length && !!navigator.canShare?.({ files: list }); } catch { return false; }
  }
  async function makeOne() {
    const key = clips.map((c) => c.id).join();
    if (joined?.key === key && joined.state !== "fail") return;
    const mine = (joined = { key, state: "busy" });
    try {
      const { blob, duration } = await joinClips(clips.map((c) => blobs.get(c.id)));
      if (!(await opens(blob, duration))) throw new Error("broken");
      mine.file = new File([blob], recordingFileName(title, "video/mp4"), { type: "video/mp4" });
      mine.state = "ok";
    } catch (e) {
      mine.state = "fail";
      mine.code = e.code || "";
    }
    if (!closed && joined === mine) paintFoot();
  }
  async function saveFiles(list) {
    // iPhone: the share sheet is the only way into Photos ("Simpan Video");
    // a download lands in the Files app instead. Files only — a title or a
    // text beside them takes "Simpan Video" off that sheet.
    if (platform === "ios" && canShare(list)) {
      try {
        await navigator.share({ files: list });
        return saved("");
      } catch (err) {
        if (err?.name === "AbortError") return;
        if (err?.name === "NotAllowedError") { note = t("cs.tapAgain"); return paintFoot(); }
      }
    }
    for (const [i, f] of list.entries()) {
      if (i) await new Promise((r) => setTimeout(r, 700)); // one after another, or the browser drops some
      download(f);
    }
    saved(t(phone ? "cs.saved.phone" : "cs.saved.laptop"));
  }
  function saved(text) {
    note = text || t("cs.saved.done");
    clips.forEach((c) => patchClip(c.id, { savedAt: Date.now() }));
    paintFoot();
  }

  // ---- taps ----
  el.addEventListener("click", async (e) => {
    const hit = (sel) => e.target.closest(sel);
    if (hit("#cs-close")) return end({ sent: false });
    if (hit("[data-more]")) return film(null);
    if (hit("[data-again]")) return film(cur());
    const tile = hit("[data-clip]");
    if (tile) { watch(tile.dataset.clip, true); paintRow(); paintAct(); return; }
    const move = hit("[data-move]");
    if (move) {
      const dir = move.dataset.move;
      clips = await moveClip(clips, at, Number(dir));
      note = "";
      paint();
      if (save && clips.length > 1) { makeOne(); paintFoot(); }
      ($(`[data-move="${dir}"]:not(:disabled)`) || $("[data-move]:not(:disabled)"))?.focus();
      return;
    }
    if (hit("[data-ask]")) return paintAct(true);
    if (hit("[data-keep]")) return paintAct();
    if (hit("[data-delete]")) {
      const gone = cur();
      const i = clips.indexOf(gone);
      at = (clips[i + 1] || clips[i - 1])?.id || "";
      blobs.delete(gone.id);
      await dropClip(gone.id, piece);
      await load();
      if (closed) return;
      watch(at);
      note = "";
      if (save && clips.length > 1) makeOne();
      return paint();
    }
    if (hit("[data-send]")) {
      const row = clips;
      const kept = blobs;
      end({ sent: true });
      return send(contentId, piece, row, kept);
    }
    if (hit("[data-share]")) {
      try { await navigator.share({ files: files() }); saved(""); } catch (err) { if (err?.name !== "AbortError") { note = t("cs.shareFailed"); paintFoot(); } }
      return;
    }
    const way = hit("[data-save]")?.dataset.save;
    if (way === "ask") { save = true; note = ""; makeOne(); return paintFoot(); }
    if (way === "each") return saveFiles(files());
    if (way === "one" && joined?.file) return saveFiles([joined.file]);
  });
  // Before the screens underneath: Esc closes this one only.
  const onKey = (e) => {
    if (e.key !== "Escape") return;
    e.stopImmediatePropagation();
    if ($("[data-keep]")) paintAct();
    else end({ sent: false });
  };
  document.addEventListener("keydown", onKey, true);
  const onLeave = () => end({ sent: false });
  window.addEventListener("hashchange", onLeave);

  function gone() {
    if (closed) return false;
    closed = true;
    view.pause?.();
    view.removeAttribute("src");
    if (url) URL.revokeObjectURL(url);
    blobs = new Map();
    document.removeEventListener("keydown", onKey, true);
    window.removeEventListener("hashchange", onLeave);
    el.remove();
    return true;
  }
  const end = (how) => { if (gone()) onClose?.(how); };
  const film = (clip) => { if (gone()) onFilm?.(clip); };

  load().then(() => {
    if (closed) return;
    watch(at);
    paint();
    if (save && clips.length > 1) { makeOne(); paintFoot(); }
    $("#cs-close").focus({ preventScroll: true });
    if (drive().checking) checkFootageDrive().then(() => { if (!closed) paintFoot(); });
  });
  return { close: () => end({ sent: false }) };
}

function download(file) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
// The joined video is looked at before it's offered: it opens, and it is as
// long as it should be.
function opens(blob, seconds) {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    const url = URL.createObjectURL(blob);
    const done = (ok) => { clearTimeout(timer); v.removeAttribute("src"); URL.revokeObjectURL(url); resolve(ok); };
    const timer = setTimeout(() => done(false), 15_000);
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => done(Math.abs(v.duration - seconds) < 1);
    v.onerror = () => done(false);
    v.src = url;
  });
}

// ---- the box on the Syuting step -------------------------------------------------
// Drawn from what this tab last read, then read again: the page is redrawn
// often and the box must not blink.
const ROWS = new Map(); // piece → clips
let tidied = false;

function boxHTML(c) {
  const clips = ROWS.get(c.id) || [];
  if (!clips.length) return "";
  const d = footageReady(c);
  const allSaved = clips.every((x) => x.savedAt);
  const say = clips.some((x) => isLoose(x.id)) ? t("cs.loose")
    : d.can ? t(d.on || d.checking ? "cs.box.footage" : "cs.driveOff", { device: here() })
    : t(allSaved ? "cs.box.saved" : "cs.box.here", { device: here(), days: SAVED_DAYS });
  return `
      <div class="ft-head"><b>${icon("film", { size: 15 })}${t("cs.box.title")}</b><span class="ft-count">${count(clips.length)} · ${formatDuration(sum(clips, "dur"))}</span></div>
      <p class="ft-lead">${say}</p>
      <div class="cs-row" role="list" aria-label="${t("cs.row")}">${clips.map((x, i) => clipTileHTML(x, i + 1)).join("")}</div>
      <button type="button" class="btn btn-primary" ${d.can && (d.on || d.checking) ? `data-box-send ${d.checking ? "disabled" : ""}` : "data-box-save"}>${d.can && (d.on || d.checking) ? `${icon("upload", { size: 15 })}${t("cs.sendOne")}` : `${icon("download", { size: 15 })}${t(isPhone() ? "cs.save.phone" : "cs.save.laptop")}`}</button>`;
}
export function clipsBoxHTML(c) {
  const inner = boxHTML(c);
  return `<section class="cw-foot-box cw-clips" data-clips="${escapeHtml(c.id)}" ${inner ? "" : "hidden"}>${inner}</section>`;
}
const boxOf = (piece) => [...document.querySelectorAll("[data-clips]")].find((x) => x.dataset.clips === piece);
function heard(piece) {
  const box = boxOf(piece);
  const c = box && getContent(piece);
  if (!c) return;
  waiting(piece, piece).then((clips) => {
    ROWS.set(piece, clips);
    const live = boxOf(piece);
    if (!live) return;
    const next = boxHTML(getContent(piece) || c);
    if (live.innerHTML === next) return;
    live.innerHTML = next;
    live.hidden = !next;
  });
}
if (typeof window !== "undefined") onClips((piece) => heard(piece));

// film(clip|null): opens the camera on this piece.
export function wireClipsBox(root, c, { film }) {
  const box = root.querySelector("[data-clips]");
  if (!box) return;
  heard(c.id);
  if (!tidied) {
    tidied = true;
    // Not known (the list isn't here yet) is not the same as gone.
    tidyClips(currentUid() || "", (id) => (getContent(id) ? true : undefined));
  }
  const d = footageReady(c);
  if (d.checking) checkFootageDrive().then(() => heard(c.id));
  const open = (opts) => openClipSheet({ piece: c.id, contentId: c.id, title: c.title || "", onFilm: film, onClose: () => heard(c.id), ...opts });
  box.addEventListener("click", (e) => {
    const tile = e.target.closest("[data-clip]");
    if (tile) return open({ startId: tile.dataset.clip });
    if (e.target.closest("[data-box-save]")) return open({ saving: true });
    const go = e.target.closest("[data-box-send]");
    if (go) { go.disabled = true; send(c.id, c.id, ROWS.get(c.id) || []); }
  });
}
