import { icon } from "../icons.js";
import { escapeHtml } from "../dom.js";
import { t } from "../i18n.js";
import { makeAdjustable } from "../box-adjust.js";
import { currentUid } from "../account.js";
import { takesInFlight } from "../footage.js";
import { startClip, addPart, patchClip, dropClip, listClips, nextPlace, inOrder, isLoose, holdClip, releaseClip, roomLeft, keepStorage, storageStuck } from "../clip-store.js";
import { openClipSheet, clipTileHTML } from "./clip-sheet.js";

// Record mode for the teleprompter (opened from js/views/teleprompter.js):
// the front camera fills the screen, the script rolls in a narrow band at
// the very top — right under the lens, so the eyes stay near the camera
// while reading — with a big record button, a 3-2-1 countdown, and the text
// starting to roll the moment recording starts. MediaRecorder records the
// camera, never the screen: the text and the buttons never end up in the
// video. "Video cermin" (on by default, owner's ask 2026-10-15) saves the
// file mirrored like the preview, by drawing each camera frame flipped onto
// a canvas and recording that. Phone and laptop webcam work the same way.
// A take can be paused and continued (owner's ask, 2026-10-17); the file
// keeps only the recorded parts.
//
// Filming in cuts (owner, 2026-12-30: "cut selesai bisa langsung masukin …
// ditambah-tambahin di stack"): Stop puts the clip in the row above the
// button and the camera is ready for the next one at once. The row is the
// piece's (js/clip-store.js): it outlives this screen. "Selesai" opens it
// (js/views/clip-sheet.js) to watch, redo, sort, and send to Footage.
// Continuing after a pause films right away; the countdown is a timer one
// sets, off by default ("Pause-nya jangan pakai 3 2 1 kelamaan").
//
// No dead ends (owner, 2026-12-31: "kameranya gabisa dipencet", "error
// terus"): whatever the phone, its camera or its storage doesn't answer is
// waited for a few seconds at most, tried another way, and there is always a
// button that works.

const PREFS_KEY = "contentos:tp-rec";
// One clip at most this long. Where clips have to stay in memory (no room
// in the browser's storage) it is the limit for all of them together: a phone
// tab that holds several hundred MB can get killed and lose them.
const MAX_MS = 10 * 60 * 1000;
export const TIMERS = [0, 3, 5, 10]; // seconds before a clip starts
const SLOW_MS = 7000; // the camera still hasn't answered: say what to do
const STOP_MS = 4000; // the recorder never said it stopped: go on without it
const DOUBLE_TAP_MS = 600; // a second tap this soon is not a Stop
const BITS = 6_000_000;
const MB_PER_MIN = (BITS / 8 / 1024 / 1024) * 60 * 1.05;
// Speed is words per second, not pixels: the band is narrow and the text
// size changes, so "4" should read at the same pace whatever the layout.
const WORDS_PER_SEC_PER_STEP = 0.7;

// First one the browser can record wins. MP4 first: iPhone Safari (14.3+)
// only records MP4, recent Chrome does too, and MP4 is what Instagram,
// TikTok and every gallery app take without fuss. WebM is the fallback for
// browsers that can't.
export const RECORDING_TYPES = [
  "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
  "video/mp4;codecs=avc1,mp4a",
  "video/mp4",
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
];

export function pickRecordingType(isSupported = (type) => globalThis.MediaRecorder?.isTypeSupported?.(type)) {
  for (const type of RECORDING_TYPES) {
    try {
      if (isSupported(type)) return type;
    } catch {
      /* some browsers throw on codec strings they don't know */
    }
  }
  return "";
}

// Ways to record, best first; the next one is used when a device says yes to
// the first and then delivers nothing. Only the first can be mirrored.
export function recordingPlans(isSupported = (type) => globalThis.MediaRecorder?.isTypeSupported?.(type)) {
  const can = RECORDING_TYPES.filter((type) => { try { return isSupported(type); } catch { return false; } });
  const webm = can.find((type) => type.includes("webm")) || "";
  return [
    { type: pickRecordingType(isSupported), mirror: true },
    { type: can.filter((type) => type.includes("mp4")).at(-1) || webm, mirror: false },
    { type: webm, mirror: false },
  ];
}

// The camera, asked in simpler and simpler ways: some phones and webcams
// refuse Full HD, or answer "in use" for a moment after another app had them.
// A busy or missing microphone doesn't stop the picture; `mic` says so, and
// `low` that only the device's smallest picture was to be had.
export async function openCamera(media, side, { wanted = () => true, rest = 350 } = {}) {
  // Landscape numbers on purpose: phones swap them for an upright screen,
  // so this asks for 1080×1920 portrait on a phone and 1080p on a laptop.
  const size = (w, h) => ({ facingMode: side, width: { ideal: w }, height: { ideal: h }, frameRate: { ideal: 30 } });
  const plain = { facingMode: side };
  const tries = [
    { video: size(1920, 1080), audio: true },
    { video: size(1920, 1080), audio: true },
    { video: size(1280, 720), audio: true },
    { video: plain, audio: true },
    { video: size(1920, 1080), audio: false },
    { video: plain, audio: false },
  ];
  let first = null;
  for (const ask of tries) {
    // No microphone at all: smaller pictures won't bring one.
    if (first?.name === "NotFoundError" && ask.audio) continue;
    try {
      const stream = await media.getUserMedia(ask);
      return { stream, low: ask.video === plain, mic: ask.audio ? "" : first?.name === "NotFoundError" ? "missing" : "busy" };
    } catch (err) {
      first ||= err;
      // A "no" is an answer: asking again would only nag.
      if (cameraErrorKind(err) === "denied") throw err;
      if (!wanted()) break;
      await new Promise((r) => setTimeout(r, rest));
    }
  }
  throw first;
}

export function recordingExtension(type = "") {
  if (/mp4/i.test(type)) return "mp4";
  if (/matroska/i.test(type)) return "mkv";
  return "webm";
}

export function recordingFileName(title, type, now = new Date()) {
  const slug =
    String(title || "")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40)
      .replace(/-+$/, "") || "video";
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `brandlab-${slug}-${stamp}.${recordingExtension(type)}`;
}

// getUserMedia's error names → which help text to show.
export function cameraErrorKind(err) {
  const name = String(err?.name || "");
  if (/NotAllowed|Security|PermissionDenied/.test(name)) return "denied";
  if (/NotFound|DevicesNotFound|Overconstrained/.test(name)) return "notFound";
  if (/NotReadable|TrackStart|Abort/.test(name)) return "busy";
  return "generic";
}

// iPadOS reports itself as a Mac; the touch points give it away (checked
// after Android, whose UA always says so).
export function devicePlatform(nav = globalThis.navigator || {}) {
  const ua = String(nav.userAgent || "");
  if (/Android/i.test(ua)) return "android";
  if (/iPad|iPhone|iPod/.test(ua) || (nav.platform === "MacIntel" && nav.maxTouchPoints > 1)) return "ios";
  return "desktop";
}

// MediaRecorder.pause() is old news in Chrome and Firefox, Safari since
// 14.1; the button only shows where it's there.
export function canPauseRecording(Recorder = globalThis.MediaRecorder) {
  return typeof Recorder?.prototype?.pause === "function" && typeof Recorder?.prototype?.resume === "function";
}

export function formatDuration(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

// Minutes of filming that still fit, said only when it's getting tight.
export function minutesLeft(bytes) {
  const min = Math.floor(bytes / (1024 * 1024) / MB_PER_MIN);
  return Number.isFinite(min) && min < 12 ? min : null;
}

function loadPrefs(phone) {
  const fallback = { speed: 4, size: phone ? 26 : 30, mirror: true, text: true, timer: 0, facing: "user" };
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
    const prefs = saved && typeof saved === "object" ? { ...fallback, ...saved } : fallback;
    if (!TIMERS.includes(prefs.timer)) prefs.timer = 0;
    return prefs;
  } catch {
    return fallback;
  }
}
function savePrefs(prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* private mode — the settings still hold for this take */
  }
}

// contentId: the piece the clips belong to. facing: "environment" to start on
// the back camera (a POV has no one talking). retake: the clip to film again.
export function openRecordMode({ text = "", title = "", contentId = "", facing = "", retake = null, onExit } = {}) {
  const platform = devicePlatform();
  const phone = platform !== "desktop" || !!globalThis.matchMedia?.("(pointer: coarse)").matches;
  const prefs = loadPrefs(phone);
  const hasText = !!text.trim();
  const plans = recordingPlans();
  const wordCount = Math.max(1, (text.match(/\S+/g) || []).length);
  const uid = currentUid() || "";
  const piece = contentId || "lepas";
  let side = phone ? facing || prefs.facing : "user";

  const el = document.createElement("div");
  el.className = `tpr${phone ? " is-phone" : ""}`;
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", t("tp.rec.label"));
  el.style.setProperty("--tpr-size", `${prefs.size}px`);
  const switchHTML = (key, on, label, note = "") => `
        <div class="tpr-line">
          <span id="tpr-${key}-label">${label}${note ? `<small>${note}</small>` : ""}</span>
          <button type="button" class="tpr-switch" id="tpr-${key}" role="switch" aria-checked="${on}" aria-labelledby="tpr-${key}-label"><i></i></button>
        </div>`;
  const panelHead = (label) => `<header>${label}<button type="button" data-panel-close aria-label="${t("tp.rec.close")}" title="${t("tp.rec.close")}">${icon("x", { size: 20 })}</button></header>`;
  el.innerHTML = `
    <video class="tpr-cam" playsinline muted autoplay></video>
    <div class="tpr-top">
      <div class="tpr-band" id="tpr-band" title="${t("tp.rec.tapText")}">
        <span class="tpr-band-move" id="tpr-band-move" title="${t("tp.rec.moveBand")}" aria-hidden="true"></span>
        <div class="tpr-scroll" id="tpr-scroll">
          <div class="tpr-text" id="tpr-text">${escapeHtml(text)}</div>
        </div>
      </div>
      <div class="tpr-under">
        <button type="button" class="tpr-tool tpr-exit" id="tpr-exit"><i>${icon("x", { size: 22 })}</i><span>${t("tp.rec.close")}</span></button>
        <span class="tpr-timer" id="tpr-timer" role="timer" hidden><i></i><span id="tpr-time">0:00</span><b id="tpr-timer-label" hidden>${t("tp.rec.paused")}</b></span>
        <button type="button" class="tpr-chip" id="tpr-roll" hidden></button>
        <div class="tpr-rail" id="tpr-rail">
          ${phone ? `<button type="button" class="tpr-tool" id="tpr-flip"><i>${icon("cameraFlip", { size: 22 })}</i><span>${t("tp.rec.flip")}</span></button>` : ""}
          <button type="button" class="tpr-tool" id="tpr-timer-btn" aria-expanded="false" aria-controls="tpr-panel-timer"><i>${icon("clock", { size: 22 })}</i><span id="tpr-timer-name"></span></button>
          <button type="button" class="tpr-tool" id="tpr-aa" aria-expanded="false" aria-controls="tpr-panel-set"><i>${icon("sliders", { size: 22 })}</i><span>${t("tp.rec.settings")}</span></button>
        </div>
      </div>
    </div>
    <div class="tpr-count" id="tpr-count" hidden aria-live="assertive"></div>
    <div class="tpr-bottom" id="tpr-bottom">
      <div class="tpr-panel" id="tpr-panel-timer" hidden>
        ${panelHead(t("tp.rec.timerTitle"))}
        <div class="tpr-options" role="radiogroup" aria-label="${t("tp.rec.timerTitle")}">
          ${TIMERS.map((n) => `<button type="button" role="radio" data-timer="${n}" aria-checked="${n === prefs.timer}">${n ? t("tp.rec.timerSec", { n }) : t("tp.rec.off")}</button>`).join("")}
        </div>
      </div>
      <div class="tpr-panel" id="tpr-panel-set" hidden>
        ${panelHead(t("tp.rec.settings"))}
        ${hasText ? `${switchHTML("text-on", prefs.text, t("tp.rec.showText"))}
        <label class="tpr-line"><span>${t("tp.speed")}<small>${t("tp.rec.tapText")}</small></span><input type="range" id="tpr-speed" min="1" max="10" step="0.5" value="${prefs.speed}" /></label>
        <label class="tpr-line"><span>${t("tp.size")}</span><input type="range" id="tpr-size" min="18" max="48" value="${prefs.size}" /></label>` : ""}
        ${switchHTML("mirror", prefs.mirror, t("tp.rec.mirror"), t("tp.rec.mirrorNote"))}
      </div>
      <p class="tpr-hint" id="tpr-hint" hidden><span id="tpr-hint-text"></span><button type="button" id="tpr-hint-stop" hidden>${t("tp.rec.retakeStop")}</button></p>
      <div class="tpr-strip" id="tpr-strip" role="list" aria-label="${t("cs.row")}" hidden></div>
      <div class="tpr-bar">
        <button type="button" class="tpr-side tpr-pause" id="tpr-pause" hidden></button>
        <button type="button" class="tpr-main" id="tpr-rec" disabled><span class="tpr-rec"><i></i></span><b id="tpr-rec-label"></b></button>
        <button type="button" class="tpr-side tpr-done" id="tpr-done" hidden><i>${icon("check", { size: 24 })}</i><b>${t("tp.rec.done")}</b></button>
      </div>
    </div>
    <div class="tpr-msg" id="tpr-msg" hidden>
      <div class="tpr-msg-card" role="alert">
        <h3 id="tpr-msg-title"></h3>
        <p id="tpr-msg-body"></p>
        <small id="tpr-msg-code" hidden></small>
        <div class="tpr-msg-actions" id="tpr-msg-actions">
          <button type="button" class="btn btn-primary" id="tpr-retry">${icon("refresh", { size: 14 })}<span>${t("tp.rec.retry")}</span></button>
          <button type="button" class="btn btn-secondary" id="tpr-back">${t("tp.rec.back")}</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(el);

  const $ = (sel) => el.querySelector(sel);
  const cam = $(".tpr-cam");
  const band = $("#tpr-band");
  // Move the black band by its top handle, pull a bottom corner to resize it.
  const bandAdjust = makeAdjustable(band, { key: "contentos:tpr-band", dragHandle: $("#tpr-band-move"), minW: 220, minH: 72, centerY: false });
  $("#tpr-band-move").addEventListener("click", (e) => e.stopPropagation());
  const scrollEl = $("#tpr-scroll");
  const textEl = $("#tpr-text");
  const timerEl = $("#tpr-timer");
  const timeEl = $("#tpr-time");
  const timerLabel = $("#tpr-timer-label");
  const rollBtn = $("#tpr-roll");
  const railEl = $("#tpr-rail");
  const hintEl = $("#tpr-hint");
  const hintText = $("#tpr-hint-text");
  const hintStop = $("#tpr-hint-stop");
  const countEl = $("#tpr-count");
  const stripEl = $("#tpr-strip");
  const exitBtn = $("#tpr-exit");
  const pauseBtn = $("#tpr-pause");
  const recBtn = $("#tpr-rec");
  const recLabel = $("#tpr-rec-label");
  const doneBtn = $("#tpr-done");
  const mirrorBtn = $("#tpr-mirror");
  const msgEl = $("#tpr-msg");
  const panels = { timer: [$("#tpr-timer-btn"), $("#tpr-panel-timer")], set: [$("#tpr-aa"), $("#tpr-panel-set")] };

  // starting → live → countdown → recording ⇄ paused → finishing → live again
  // (error can replace starting/live).
  let state = "starting";
  let stream = null;
  let recorder = null;
  let clip = null; // the one being filmed
  let clips = []; // the row so far
  let redo = retake; // the clip the next one takes the place of
  let justIn = 0; // number of the clip that just joined the row
  let saving = Promise.resolve();
  // Recorded time only: the parts before each pause, plus the running one.
  let recordedMs = 0;
  let segmentStart = 0;
  let elapsed = 0;
  let limit = MAX_MS;
  let rollAfterPause = false;
  const pausable = canPauseRecording();
  let timerId = null;
  let thumbTimer = null;
  let countdownTimer = null;
  let closed = false;
  let noMic = ""; // "missing" | "busy": why there's no sound
  let lowRes = false;
  let plan = 0; // which of `plans` works on this device
  let gaveUp = false; // the recorder stopped by itself
  let turn = 0; // only the latest try to turn the camera on counts
  let slowTimer = null;
  let stopTimer = null;
  let revived = []; // when the camera was turned on again by itself
  let hitMax = false;
  let full = false; // the device's storage ran out mid-clip
  let tight = null; // minutes that still fit, when few
  let enteredFullscreen = false;
  let stopMirror = null;
  let sheet = null;

  // ---- Rolling text ----
  // Our own float position, written to scrollTop each frame: scrollTop
  // rounds on some screens, and at slow speeds a frame's step is under a
  // pixel — rounding alone would freeze the text.
  let rolling = false;
  let raf = null;
  let lastTs = null;
  let pos = 0;
  let pxPerWord = 0;
  const textOn = () => hasText && prefs.text;

  const maxScroll = () => Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
  function measure() {
    pxPerWord = textEl.offsetHeight / wordCount;
  }
  function roll(ts) {
    if (!rolling) return;
    if (lastTs === null) lastTs = ts;
    const dt = Math.min(0.1, (ts - lastTs) / 1000);
    lastTs = ts;
    if (!pxPerWord) measure();
    const end = maxScroll();
    pos = Math.min(end, pos + prefs.speed * WORDS_PER_SEC_PER_STEP * pxPerWord * dt);
    scrollEl.scrollTop = pos;
    if (pos >= end - 1) {
      stopRolling();
      if (state === "recording") showHint(t("tp.rec.textEnd"));
      return;
    }
    raf = requestAnimationFrame(roll);
  }
  function startRolling() {
    if (!textOn() || rolling) return;
    if (pos >= maxScroll() - 1) jumpTo(0);
    rolling = true;
    lastTs = null;
    raf = requestAnimationFrame(roll);
    paintRoll();
  }
  function stopRolling() {
    rolling = false;
    if (raf) cancelAnimationFrame(raf);
    raf = null;
    paintRoll();
  }
  function jumpTo(y) {
    pos = y;
    scrollEl.scrollTop = y;
    paintRoll();
  }
  // One small button under the text, for what makes sense right then. While
  // filming the text is held by tapping it: a "Jeda teks" button beside the
  // "Jeda" one read as two ways to pause the video.
  function paintRoll() {
    const what = !textOn() ? "" : state === "recording" ? (rolling ? "" : "runText") : state === "live" && (rolling || pos >= 2) ? (rolling ? "pauseText" : "fromTop") : "";
    rollBtn.hidden = !what;
    if (what && rollBtn.dataset.do !== what) {
      rollBtn.dataset.do = what;
      rollBtn.innerHTML = `${icon({ pauseText: "pause", runText: "play", fromTop: "refresh" }[what], { size: 14 })}<span>${t(`tp.rec.${what}`)}</span>`;
    }
  }
  scrollEl.addEventListener("scroll", () => {
    // A finger dragging the text moves our position along with it.
    if (Math.abs(scrollEl.scrollTop - pos) > 2) {
      pos = scrollEl.scrollTop;
      paintRoll();
    }
  });
  const toggleRolling = () => (rolling ? stopRolling() : startRolling());
  band.addEventListener("click", () => {
    if (state === "live" || state === "recording") toggleRolling();
  });
  rollBtn.addEventListener("click", () => (rollBtn.dataset.do === "fromTop" ? jumpTo(0) : toggleRolling()));
  // Where in the script a clip starts, as a share of it (sizes can change).
  const place = () => (textEl.offsetHeight ? pos / textEl.offsetHeight : 0);
  const goTo = (share) => jumpTo(Math.min(maxScroll(), (share || 0) * textEl.offsetHeight));

  // ---- Timer and settings: one small panel at a time ----
  function openPanel(name = "") {
    for (const [key, [btn, panel]] of Object.entries(panels)) {
      const on = key === name && panel.hidden;
      panel.hidden = !on;
      btn.setAttribute("aria-expanded", String(on));
    }
    el.classList.toggle("has-panel", Object.values(panels).some(([, panel]) => !panel.hidden));
  }
  el.querySelectorAll("[data-panel-close]").forEach((b) => b.addEventListener("click", () => openPanel()));
  panels.timer[0].addEventListener("click", () => openPanel("timer"));
  panels.set[0].addEventListener("click", () => openPanel("set"));
  // A tap on the picture puts the panel away.
  cam.addEventListener("click", () => openPanel());
  function paintTimer() {
    $("#tpr-timer-name").innerHTML = `${t("tp.rec.timer")}<small>${prefs.timer ? t("tp.rec.timerSec", { n: prefs.timer }) : t("tp.rec.off")}</small>`;
    panels.timer[0].classList.toggle("is-on", !!prefs.timer);
    el.querySelectorAll("[data-timer]").forEach((b) => b.setAttribute("aria-checked", String(Number(b.dataset.timer) === prefs.timer)));
  }
  el.querySelectorAll("[data-timer]").forEach((b) => b.addEventListener("click", () => {
    prefs.timer = Number(b.dataset.timer);
    savePrefs(prefs);
    paintTimer();
    openPanel();
  }));
  $("#tpr-speed")?.addEventListener("input", (e) => {
    prefs.speed = Number(e.target.value);
    savePrefs(prefs);
  });
  $("#tpr-size")?.addEventListener("input", (e) => {
    const at = place();
    prefs.size = Number(e.target.value);
    el.style.setProperty("--tpr-size", `${prefs.size}px`);
    measure();
    goTo(at);
    savePrefs(prefs);
  });
  function paintText() {
    band.hidden = !textOn();
    if (!textOn()) stopRolling();
    else measure();
    paintRoll();
  }
  $("#tpr-text-on")?.addEventListener("click", (e) => {
    prefs.text = !prefs.text;
    e.currentTarget.setAttribute("aria-checked", String(prefs.text));
    savePrefs(prefs);
    paintText();
  });
  mirrorBtn.addEventListener("click", () => {
    prefs.mirror = !prefs.mirror;
    mirrorBtn.setAttribute("aria-checked", String(prefs.mirror));
    savePrefs(prefs);
  });

  // ---- The line under the text ----
  function showHint(textValue, stoppable = false) {
    hintText.textContent = textValue;
    hintStop.hidden = !stoppable;
    hintEl.hidden = !textValue;
  }
  function idleHint() {
    if (redo) return showHint(t("tp.rec.retaking", { n: numberOf(redo) }), true);
    const lines = [];
    if (full) lines.push(t("tp.rec.full"));
    else if (justIn) lines.push(t("tp.rec.clipIn", { n: justIn }));
    else if (!clips.length) {
      lines.push(t(textOn() ? "tp.rec.hint.read" : "tp.rec.hint.tap"));
      if (!phone) lines.push(t(pausable ? "tp.rec.hint.keys" : "tp.rec.hint.space"));
    }
    if (noMic) lines.push(t(noMic === "busy" ? "tp.rec.micBusy" : "tp.rec.noMic"));
    if (lowRes) lines.push(t("tp.rec.lowRes"));
    if (plan && prefs.mirror && side === "user") lines.push(t("tp.rec.noMirror"));
    if (hitMax) lines.push(t("tp.rec.maxReached"));
    if (tight !== null && !full) lines.push(t(tight ? "tp.rec.tight" : "tp.rec.tightNone", { n: tight }));
    showHint(lines.join(" "));
  }
  hintStop.addEventListener("click", () => { redo = null; setState("live"); });

  const IN_TAKE = ["recording", "paused", "finishing"];
  function setState(next) {
    state = next;
    el.dataset.state = next;
    const inTake = IN_TAKE.includes(next);
    const quiet = inTake || next === "countdown"; // nothing on screen but what filming needs
    const label = t(inTake ? "tp.rec.stop" : next === "countdown" ? "tp.rec.cancel" : "tp.rec.start");
    recLabel.textContent = label;
    recBtn.disabled = !["live", "countdown", "recording", "paused"].includes(next);
    exitBtn.hidden = quiet;
    railEl.hidden = quiet || next === "starting" || next === "error";
    if (quiet) openPanel();
    pauseBtn.hidden = !pausable || !["recording", "paused"].includes(next);
    const paused = next === "paused";
    pauseBtn.innerHTML = `<i>${icon(paused ? "play" : "pause", { size: 24 })}</i><b>${t(paused ? "tp.rec.resume" : "tp.rec.pause")}</b>`;
    timerEl.hidden = !inTake;
    timerLabel.hidden = !paused;
    countEl.hidden = next !== "countdown";
    if (next === "live") idleHint();
    else if (paused) showHint(textOn() ? t("tp.rec.pausedHint") : "");
    else if (next !== "recording" || hintStop.hidden === false) showHint("");
    if (next === "recording") showHint("");
    paintStrip();
    paintRoll();
  }

  // ---- The row of clips ----
  const numberOf = (c) => Math.max(1, inOrder(clips).findIndex((x) => x.id === c.id) + 1);
  function paintStrip() {
    const show = clips.length > 0 && (state === "live" || state === "starting");
    stripEl.hidden = !show;
    doneBtn.hidden = !show || !!redo;
    if (!show) return;
    stripEl.innerHTML = clips.map((c, i) => clipTileHTML(c, i + 1, { on: redo?.id === c.id, fresh: justIn === i + 1 })).join("");
    const at = redo ? numberOf(redo) - 1 : clips.length - 1;
    const tile = stripEl.children[at];
    if (tile) stripEl.scrollLeft = tile.offsetLeft - stripEl.clientWidth / 2 + tile.offsetWidth / 2;
  }
  async function loadClips() {
    const sending = takesInFlight(contentId);
    clips = (await listClips(uid, piece)).filter((c) => !sending.has(c.id));
    if (redo && !clips.some((c) => c.id === redo.id)) redo = null;
    if (!closed && state === "live") { idleHint(); paintStrip(); }
  }
  stripEl.addEventListener("click", (e) => {
    const tile = e.target.closest("[data-clip]");
    if (tile && state === "live") openSheet({ startId: tile.dataset.clip });
  });
  doneBtn.addEventListener("click", () => openSheet({ done: true }));
  // `done`: filming is over, so closing the row leaves the camera too.
  // Otherwise it's a look at one clip, and closing it is back to filming.
  function openSheet({ startId = "", done = false }) {
    if (sheet || state !== "live") return;
    openPanel();
    stopRolling();
    if (done) stopStream(); // the camera light off, and a phone's sound back to normal
    const back = () => {
      sheet = null;
      justIn = 0;
      full = false;
      if (closed) return;
      loadClips();
      if (cameraAlive()) { playCam(); setState("live"); } else startCamera();
    };
    sheet = openClipSheet({
      piece, contentId, title, startId,
      onFilm: (again) => { redo = again || null; back(); if (redo) goTo(redo.from); },
      onClose: ({ sent }) => { if (done || sent) { sheet = null; exit(); } else back(); },
    });
  }

  function showMessage({ title: heading, body = "", actions = "", code = "" }) {
    $("#tpr-msg-title").textContent = heading;
    $("#tpr-msg-body").textContent = body;
    $("#tpr-msg-body").hidden = !body;
    $("#tpr-retry").hidden = actions === "back";
    $("#tpr-msg-code").hidden = !code;
    $("#tpr-msg-code").textContent = code ? t("tp.rec.err.code", { code }) : "";
    msgEl.hidden = false;
  }
  function hideMessage() {
    msgEl.hidden = true;
  }
  function showError(kind, err = null) {
    if (closed) return;
    clearTimeout(slowTimer);
    stopStream();
    setState("error");
    const body = kind === "denied" ? t(`tp.rec.err.denied.${platform}`) : t(`tp.rec.err.${kind}.body`);
    showMessage({ title: t(`tp.rec.err.${kind}.title`), body, actions: kind === "unsupported" ? "back" : "", code: ["busy", "generic"].includes(kind) ? err?.name || "" : "" });
  }

  // ---- Camera ----
  function stopStream() {
    if (stream) stream.getTracks().forEach((tr) => tr.stop());
    stream = null;
    cam.srcObject = null;
  }
  const cameraTrack = () => stream?.getVideoTracks()[0];
  const cameraAlive = () => cameraTrack()?.readyState === "live";
  const playCam = () => { cam.play?.()?.catch?.(() => {}); };
  // An iPhone can hold the picture when another sound starts; the mirrored
  // file is drawn from it and would stand still with it.
  cam.addEventListener("pause", () => { if (stream && !closed && !sheet) playCam(); });
  // The phone took the camera away (a call, another app, a locked screen).
  // What was being filmed is kept, and the camera comes back by itself.
  function onTrackEnded() {
    if (closed || sheet) return;
    if (["recording", "paused"].includes(state)) stopRecording();
    else if (state === "live" || state === "countdown") {
      clearTimeout(countdownTimer);
      setState("live");
      reviveCamera();
    }
  }
  function reviveCamera() {
    // Not while the page is away: onVisibility looks again.
    if (closed || document.visibilityState === "hidden") return;
    const now = Date.now();
    revived = revived.filter((at) => now - at < 60_000);
    if (revived.length >= 3) return showError("generic");
    revived.push(now);
    startCamera();
  }
  async function startCamera() {
    const mine = ++turn;
    const wanted = () => mine === turn && !closed;
    stopStream();
    setState("starting");
    showMessage({ title: t("tp.rec.starting"), body: t("tp.rec.startingHint"), actions: "back" });
    clearTimeout(slowTimer);
    slowTimer = setTimeout(() => {
      if (wanted() && state === "starting") showMessage({ title: t("tp.rec.slow.title"), body: t("tp.rec.slow.body") });
    }, SLOW_MS);
    const media = globalThis.navigator?.mediaDevices;
    if (!media?.getUserMedia || typeof globalThis.MediaRecorder === "undefined") return showError("unsupported");
    let s = null;
    let mic = "";
    let low = false;
    try {
      ({ stream: s, mic, low } = await openCamera(media, side, { wanted }));
    } catch (err) {
      if (wanted()) showError(cameraErrorKind(err), err);
      return;
    }
    if (!wanted()) {
      s.getTracks().forEach((tr) => tr.stop());
      return;
    }
    clearTimeout(slowTimer);
    noMic = mic;
    stream = s;
    const { width = 0, height = 0 } = s.getVideoTracks()[0]?.getSettings?.() || {};
    lowRes = low && Math.min(width, height) < 720;
    el.classList.toggle("is-back", side === "environment");
    mirrorBtn.disabled = side === "environment";
    cam.muted = true;
    cam.srcObject = s;
    playCam();
    s.getVideoTracks()[0]?.addEventListener("ended", () => { if (stream === s) onTrackEnded(); });
    keepAwake(true);
    hideMessage();
    setState("live");
    measure();
    if (redo) goTo(redo.from);
    recBtn.focus?.({ preventScroll: true });
  }
  $("#tpr-flip")?.addEventListener("click", () => {
    if (state !== "live") return;
    side = side === "user" ? "environment" : "user";
    if (!facing) { prefs.facing = side; savePrefs(prefs); }
    startCamera();
  });

  // ---- Recording ----
  function onRecPress() {
    if (state === "live") prefs.timer ? startCountdown() : beginRecording();
    else if (state === "countdown") cancelCountdown();
    else if (state === "paused") stopRecording();
    else if (state === "recording" && recordedMs + performance.now() - segmentStart > DOUBLE_TAP_MS) stopRecording();
  }
  function startCountdown() {
    setState("countdown");
    let n = prefs.timer;
    const tick = () => {
      if (closed || state !== "countdown") return;
      if (n === 0) {
        countEl.textContent = "";
        beginRecording();
        return;
      }
      // A fresh span each second restarts the pop animation.
      countEl.innerHTML = `<span>${n}</span>`;
      n -= 1;
      countdownTimer = setTimeout(tick, 1000);
    };
    tick();
  }
  function cancelCountdown() {
    clearTimeout(countdownTimer);
    countdownTimer = null;
    setState("live");
  }
  // Mirrored file: each new camera frame is drawn flipped onto a canvas and
  // the canvas is recorded together with the microphone. Falls back to the
  // plain camera where a canvas can't be recorded or the frame size isn't
  // known yet. The back camera is never mirrored.
  function recordingStream() {
    if (!prefs.mirror || !plans[plan].mirror || side === "environment" || typeof HTMLCanvasElement === "undefined" || !HTMLCanvasElement.prototype.captureStream) return stream;
    const w = cam.videoWidth;
    const h = cam.videoHeight;
    const canvas = document.createElement("canvas");
    const ctx = w && h ? canvas.getContext("2d") : null;
    if (!ctx) return stream;
    canvas.width = w;
    canvas.height = h;
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    let drawing = true;
    let byFrame = !!cam.requestVideoFrameCallback;
    let late = null;
    function nextFrame() {
      let drawn = false;
      const next = () => { if (drawn) return; drawn = true; clearTimeout(late); draw(); };
      byFrame ? cam.requestVideoFrameCallback(next) : requestAnimationFrame(next);
      // No new frame for a while: wake the picture, or stop counting on the
      // browser to announce them. The file never waits for it.
      late = setTimeout(() => {
        if (drawn) return;
        if (cam.paused) playCam(); else byFrame = false;
        next();
      }, 300);
    }
    function draw() {
      if (!drawing) return;
      ctx.drawImage(cam, 0, 0, w, h);
      nextFrame();
    }
    draw();
    const out = canvas.captureStream(30);
    stream.getAudioTracks().forEach((tr) => out.addTrack(tr));
    stopMirror = () => {
      drawing = false;
      clearTimeout(late);
      // Only the canvas track: the microphone belongs to the camera stream
      // and is needed again for the next clip.
      out.getVideoTracks().forEach((tr) => tr.stop());
      canvas.width = canvas.height = 0; // its memory back, clip after clip
    };
    return out;
  }
  function endMirror() {
    stopMirror?.();
    stopMirror = null;
  }
  function makeRecorder(s) {
    // Chrome only hands over an MP4 at a key frame, by default one in 100
    // frames: without this a clip cut off in its first seconds is lost whole.
    const options = { videoBitsPerSecond: BITS, videoKeyFrameIntervalDuration: 1000 };
    if (plans[plan].type) options.mimeType = plans[plan].type;
    try {
      return new MediaRecorder(s, options);
    } catch {
      return new MediaRecorder(s);
    }
  }
  // A small picture of the clip for its place in the row, as the file has it.
  function still(mirrored) {
    const w = cam.videoWidth;
    const h = cam.videoHeight;
    if (!w || !h) return "";
    try {
      const cv = document.createElement("canvas");
      cv.width = 120;
      cv.height = Math.round((120 * h) / w);
      const x = cv.getContext("2d");
      if (mirrored) { x.translate(cv.width, 0); x.scale(-1, 1); }
      x.drawImage(cam, 0, 0, cv.width, cv.height);
      return cv.toDataURL("image/jpeg", 0.72);
    } catch {
      return "";
    }
  }
  // Another way to record, for a device that delivers nothing this way.
  // false when all of them were tried; the next tap starts from the best again.
  function nextPlan() {
    plan = (plan + 1) % plans.length;
    return plan > 0;
  }
  function beginRecording() {
    if (!cameraAlive()) return reviveCamera();
    if (cam.paused) playCam();
    // Clips that only live in memory share one limit.
    const loose = clips.filter((c) => isLoose(c.id)).reduce((sum, c) => sum + c.dur, 0);
    limit = loose ? MAX_MS - loose : MAX_MS;
    if (limit < 5000) { full = true; setState("live"); return; }
    hitMax = false;
    const source = recordingStream();
    const mirrored = source !== stream;
    const mine = {
      id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      uid, piece, n: redo ? redo.n : nextPlace(clips), at: Date.now(), type: plans[plan].type, w: cam.videoWidth, h: cam.videoHeight, from: textOn() ? place() : 0,
    };
    let seq = 0;
    let kept = false;
    try {
      recorder = makeRecorder(source);
      recorder.ondataavailable = (e) => {
        if (!e.data?.size) return;
        const n = seq++;
        const ms = recordedMs + (state === "recording" ? performance.now() - segmentStart : 0);
        mine.size = (mine.size || 0) + e.data.size;
        saving = saving.then(() => addPart(mine.id, n, e.data, Math.max(1, Math.round(ms)))).then((ok) => {
          if (ok) kept = true;
          else if (kept && !full && !storageStuck()) {
            // It fitted until now: the device is full. Stop while it's all there.
            full = true;
            stopRecording();
          }
        });
      };
      recorder.onstop = finishRecording;
      recorder.onerror = () => { gaveUp = true; stopRecording(); };
      gaveUp = false;
      recorder.start(1000);
    } catch {
      recorder = null;
      endMirror();
      setState("live");
      if (nextPlan()) return beginRecording();
      showHint(t("tp.rec.err.recordFailed"));
      return;
    }
    mine.type = recorder.mimeType || plans[plan].type || "video/webm";
    clip = mine;
    holdClip(mine.id);
    saving = saving.then(() => startClip(mine));
    recordedMs = 0;
    segmentStart = performance.now();
    elapsed = 0;
    justIn = 0;
    timeEl.textContent = formatDuration(0);
    timerId = setInterval(tickTimer, 250);
    thumbTimer = setTimeout(() => {
      mine.thumb = still(mirrored);
      saving = saving.then(() => patchClip(mine.id, { thumb: mine.thumb }));
    }, 600);
    setState("recording");
    startRolling();
  }
  function tickTimer() {
    elapsed = recordedMs + (performance.now() - segmentStart);
    timeEl.textContent = formatDuration(elapsed);
    if (elapsed >= limit) {
      hitMax = true;
      stopRecording();
    }
  }
  // Pause: the recorder stops taking frames, the clock and the text stop
  // with it. The text can still be dragged back a line before continuing.
  function pauseRecording() {
    if (state !== "recording" || !recorder) return;
    try {
      recorder.pause();
    } catch {
      return;
    }
    clearInterval(timerId);
    timerId = null;
    recordedMs += performance.now() - segmentStart;
    elapsed = recordedMs;
    if (clip) {
      const mine = clip;
      mine.pauses = [...(mine.pauses || []), Math.round(recordedMs)];
      saving = saving.then(() => patchClip(mine.id, { pauses: mine.pauses }));
    }
    timeEl.textContent = formatDuration(elapsed);
    rollAfterPause = rolling;
    stopRolling();
    setState("paused");
    // What's filmed so far goes to storage now: the phone may close the tab.
    try { recorder.requestData(); } catch { /* it comes with the next second */ }
  }
  // Films again at once: a second look at the text is what the pause was for.
  function resumeRecording() {
    if (state !== "paused") return;
    if (!recorder || recorder.state === "inactive") return stopRecording();
    try {
      recorder.resume();
    } catch {
      return stopRecording();
    }
    segmentStart = performance.now();
    timerId = setInterval(tickTimer, 250);
    setState("recording");
    if (rollAfterPause) startRolling();
  }
  const onPausePress = () => (state === "recording" ? pauseRecording() : resumeRecording());
  function stopRecording() {
    if (!["recording", "paused"].includes(state)) return;
    clearInterval(timerId);
    timerId = null;
    elapsed = state === "recording" ? recordedMs + (performance.now() - segmentStart) : recordedMs;
    recordedMs = elapsed;
    if (clip && !clip.thumb) { clearTimeout(thumbTimer); clip.thumb = still(!!stopMirror); }
    stopRolling();
    setState("finishing");
    setTimeout(() => { if (state === "finishing") showHint(t("tp.rec.savingClip")); }, 700);
    try {
      if (recorder && recorder.state !== "inactive") {
        stopTimer = setTimeout(finishRecording, STOP_MS);
        recorder.stop();
      } else finishRecording();
    } catch {
      finishRecording();
    }
  }
  // The clip joins the row and the camera is ready for the next one. Leaving
  // mid-clip comes through here too: it is kept, only nothing is drawn.
  async function finishRecording() {
    clearTimeout(stopTimer);
    const done = clip;
    clip = null;
    // One that never said it stopped adds nothing more to a finished clip.
    if (recorder) recorder.ondataavailable = recorder.onstop = recorder.onerror = null;
    recorder = null;
    endMirror();
    if (!done) return;
    try {
      await keepClip(done);
    } catch {
      if (!closed) { setState("live"); showHint(t("tp.rec.err.recordFailed")); }
    }
    if (state === "live" && !sheet && !cameraAlive()) reviveCamera();
  }
  async function keepClip(done) {
    const old = redo;
    saving = saving.catch(() => {});
    await saving;
    if (!done.size) {
      await dropClip(done.id, piece);
      releaseClip(done.id);
      if (closed) return;
      const other = nextPlan();
      setState("live");
      // It stopped by itself, with nothing: film on at once, another way.
      if (other && gaveUp && cameraAlive()) return beginRecording();
      showHint(t("tp.rec.err.recordFailed"));
      return;
    }
    await patchClip(done.id, { state: "ok", dur: Math.max(1, Math.round(elapsed)), size: done.size, thumb: done.thumb || "", type: done.type, pauses: done.pauses || [] }, done);
    releaseClip(done.id);
    // The one it replaces only goes once the new one is there.
    if (old) await dropClip(old.id, piece);
    keepStorage();
    if (closed) return;
    redo = null;
    await loadClips();
    justIn = clips.findIndex((c) => c.id === done.id) + 1;
    setState("live");
    checkRoom();
  }
  async function checkRoom() {
    const next = minutesLeft(await roomLeft());
    if (next === tight) return;
    tight = next;
    if (!closed && state === "live") idleHint();
  }

  // ---- Screen awake, app switches, leaving ----
  let wakeLock = null;
  async function keepAwake(on) {
    try {
      if (on && !wakeLock && navigator.wakeLock) {
        wakeLock = await navigator.wakeLock.request("screen");
        wakeLock.addEventListener("release", () => {
          wakeLock = null;
        });
      } else if (!on && wakeLock) {
        await wakeLock.release();
        wakeLock = null;
      }
    } catch {
      wakeLock = null;
    }
  }
  // Switching apps mid-take freezes the camera on phones: the take pauses
  // there (or ends, where pausing isn't possible) so no frozen frames get
  // in. Back in the app, a paused take continues with the pause button; if
  // the phone shut the camera meanwhile, the track ends and the take is
  // kept up to the pause.
  const onVisibility = () => {
    if (document.visibilityState === "hidden") {
      if (state === "recording") pausable ? pauseRecording() : stopRecording();
      else if (state === "countdown") cancelCountdown();
    } else if (!sheet && (state === "live" || state === "paused")) {
      keepAwake(true);
      playCam();
      if (state === "live" && !cameraAlive()) reviveCamera();
      // Back from another app the camera can stay black without a word.
      else if (state === "live") setTimeout(() => { if (state === "live" && !sheet && cameraTrack()?.muted) reviveCamera(); }, 1500);
    }
  };
  const onResize = () => measure();
  // Laptop: Space starts and stops a take wherever the focus is (the record
  // button handles its own Space; text fields keep theirs).
  // P pauses and continues. Esc leaves when nothing is running; a take only
  // stops with the stop button.
  const onKey = (e) => {
    if (sheet || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "Escape") {
      if (state === "countdown") cancelCountdown();
      else if (Object.values(panels).some(([, panel]) => !panel.hidden)) openPanel();
      else if (redo) { redo = null; setState("live"); } else if (!IN_TAKE.includes(state)) exit();
      return;
    }
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || "") && e.target.type !== "range") return;
    if ((e.key === "p" || e.key === "P") && pausable && ["recording", "paused"].includes(state)) {
      e.preventDefault();
      onPausePress();
      return;
    }
    if (e.key !== " " || (e.target?.closest?.("button") && el.contains(e.target))) return;
    if (!["live", "countdown", "recording", "paused"].includes(state)) return;
    e.preventDefault();
    onRecPress();
  };
  // Moving to another page must never leave the camera on.
  const onLeave = () => { sheet?.close(); exit(); };
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("resize", onResize);
  document.addEventListener("keydown", onKey);
  window.addEventListener("hashchange", onLeave);
  window.addEventListener("pagehide", onLeave);

  function exit() {
    if (closed) return;
    // A clip still running is stopped and kept (finishRecording).
    if (["recording", "paused"].includes(state)) stopRecording();
    closed = true;
    clearTimeout(countdownTimer);
    clearTimeout(thumbTimer);
    clearTimeout(slowTimer);
    clearInterval(timerId);
    stopRolling();
    stopStream();
    keepAwake(false);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("resize", onResize);
    bandAdjust.destroy();
    document.removeEventListener("keydown", onKey);
    window.removeEventListener("hashchange", onLeave);
    window.removeEventListener("pagehide", onLeave);
    if (enteredFullscreen && document.fullscreenElement) document.exitFullscreen?.()?.catch?.(() => {});
    el.remove();
    onExit?.();
  }

  recBtn.addEventListener("click", onRecPress);
  pauseBtn.addEventListener("click", onPausePress);
  exitBtn.addEventListener("click", exit);
  $("#tpr-retry").addEventListener("click", startCamera);
  $("#tpr-back").addEventListener("click", exit);

  // On a phone, full screen hides the browser's address bar so the text
  // band sits right under the camera. Asked for while the tap that opened
  // record mode still counts as a user gesture; iPhone Safari has no
  // full screen for pages and simply skips this.
  const root = document.documentElement;
  if (phone && root.requestFullscreen && !document.fullscreenElement) {
    try {
      root
        .requestFullscreen({ navigationUI: "hide" })
        .then(() => {
          enteredFullscreen = true;
          if (closed) document.exitFullscreen?.()?.catch?.(() => {});
        })
        .catch(() => {});
    } catch {
      /* not allowed here */
    }
  }

  paintTimer();
  paintText();
  loadClips();
  checkRoom();
  startCamera();
  return { close: exit };
}
