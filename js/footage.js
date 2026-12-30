// "Footage syuting" on the Syuting step (owner, 2026-11-09: "clientku ini
// nanti di fase syuting ada suruh upload videonya nanti auto nyambung ke
// drive mereka … video yang di upload ini maksudnya raw footage, jadi
// otomatis ke grouping kan?").
//
// On a brand of Wepeka's that has a client, the crew (the "Klien", or a
// Kerja Tim editor — and Wepeka itself) picks the raw clips of a piece and
// they go straight from the browser into the client's own Google Drive,
// grouped per piece (Wepeka Brandlab / <brand> / <code · title> / Footage).
// The server opens the folder and hands a short-lived key for it
// (api/_footage.js); the clips are sent in pieces, so a phone on a shaky
// connection picks up where it stopped instead of starting over. They stay
// in that Drive; "Salin ke Mac" brings a piece's clips into its Outbox folder
// on Wepeka's Mac when it's about to be edited (js/footage-mac.js; owner,
// 2026-11-13: "Copy pas mau edit").
//
// Wepeka's own brands, with no Klien (owner, 2026-12-26: "aku langsung
// syuting di brandlab, terus aku biar langsung upload di sana"): the same
// box for Wepeka's account and its team, into Wepeka's own Google Drive
// (Brandlab / <brand> / <code · title> / Footage).
//
// Or without connecting a Drive (owner, 2026-12-28: "aku lebih prefer lek isa
// aku cuma kasih 1 folder link aja"): the link of a folder shared as "Anyone
// with the link" — its clips join the piece's list (api/_driveLink.js) and
// are watched and copied to the laptop like the uploaded ones. On a brand
// with a client the link is the client's folder instead, once for the whole
// brand, and the clips uploaded here go INTO it (js/client-folder.js).
import { auth } from "./firebase.js";
import { getBrand, getContent, listContent, brandRole, isClientMember, isOwnBrand } from "./store.js";
import { isAdmin, currentUid } from "./account.js";
import { teamOn, clientsOf, clientDriveLine, connectOwnDrive, driveInfo, ensureDrive, macFootage, outboxInfo, ensureOutbox, folderKeyOf, copyFootageToMac } from "./posting.js";
import { macStateOf, onMacProgress } from "./footage-mac.js";
import { FOOTAGE_DIR } from "./outbox.js";
import { clientFolderOf, clientFolderHTML, folderURL, linkAllowed, wireClientFolder } from "./client-folder.js";
import { videoCode } from "./video-codes.js";
import { confirmDialog } from "./modals.js";
import { clipTwins, askTwinClips } from "./cut-check.js";
import { icon } from "./icons.js";
import { qs, toast, escapeHtml } from "./dom.js";
import { t, getLang } from "./i18n.js";

const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const CHUNK = 16 * 1024 * 1024; // a multiple of 256 KiB, as Google asks
const ACCEPT = "video/*,image/*,audio/*,.mov,.mp4,.m4v,.mts,.wav,.m4a,.mp3";

// ---- who sees it --------------------------------------------------------------
// A brand of Wepeka's. With a client on it: Wepeka, the client, or an
// editor. Without: Wepeka and its team only — the clips go into Wepeka's
// own Drive, and the key to it is theirs alone (api/_footage.js).
const ownDrive = (b) => !clientsOf(b).length;
// Sent with Wepeka's own key: its own Drive, or the folder a client gave by link.
const wepekaSends = (b) => ownDrive(b) || !!clientFolderOf(b);
export function canSendFootage(c) {
  const b = c && getBrand(c.brandId);
  if (!b || !isAdmin(b.ownerId)) return false;
  if (ownDrive(b)) return teamOn(b);
  return isAdmin(currentUid()) || isClientMember(b) || brandRole(b) === "editor";
}

// Whether a clip sent now would arrive: the Drive it goes into is connected.
// `checking`: Wepeka's own Drive hasn't been looked at yet in this tab.
function driveOn(b) {
  if (!wepekaSends(b)) return { on: clientDriveLine(b).tone === "on", checking: false };
  if (!isOwnBrand(b)) return { on: teamOn(b), checking: false };
  const me = driveInfo();
  return { on: me.connected, checking: !me.checked };
}
// For Brandlab's camera (js/views/clip-sheet.js). `can`: this piece has a
// Footage box for this account at all.
export function footageReady(c) {
  if (!canSendFootage(c)) return { can: false, on: false, checking: false };
  return { can: true, ...driveOn(getBrand(c.brandId)) };
}
export const checkFootageDrive = () => ensureDrive();

// A folder to read clips from, by its link: Wepeka and its team, on a brand
// with no client (or a piece that has one already), never on Quatro's.
const canLink = (c) => { const b = getBrand(c.brandId); return linkAllowed(b) && teamOn(b) && canSendFootage(c) && (ownDrive(b) || !!c.footage?.link); };

// ---- the server ---------------------------------------------------------------
async function review(action, body) {
  const idToken = await auth.currentUser?.getIdToken();
  const res = await fetch(`/api/review/${action}`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${idToken || ""}` },
    body: JSON.stringify(body || {}),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.error || "server"), { code: json.error || "server", status: res.status });
  return json;
}

// ---- one clip into Drive, in pieces --------------------------------------------
const MIME = { mov: "video/quicktime", mp4: "video/mp4", m4v: "video/x-m4v", mts: "video/mp2t", wav: "audio/wav", m4a: "audio/mp4", mp3: "audio/mpeg", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", heic: "image/heic" };
export const typeOf = (f) => f.type || MIME[(/\.([A-Za-z0-9]+)$/.exec(f.name || "") || [])[1]?.toLowerCase()] || "";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (code, status = 0) => Object.assign(new Error(code), { code, status });

// Google answers 308 with "Range: bytes=0-N" for the part it holds.
export const nextOffset = (range, fallback) => {
  const m = /-(\d+)\s*$/.exec(String(range || ""));
  return m ? Number(m[1]) + 1 : fallback;
};

function put(session, body, contentRange, onLoaded) {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", session);
    xhr.setRequestHeader("content-range", contentRange);
    if (onLoaded) xhr.upload.onprogress = (e) => onLoaded(e.loaded);
    xhr.onload = () => resolve({ status: xhr.status, range: xhr.getResponseHeader("range"), text: xhr.responseText });
    xhr.onerror = () => resolve({ status: 0 });
    xhr.ontimeout = () => resolve({ status: 0 });
    xhr.send(body);
  });
}
const idOf = (r) => { try { return JSON.parse(r.text).id || ""; } catch { return ""; } };

export async function sendClip(file, { accessToken, folderId, name, onProgress }) {
  const type = typeOf(file) || "application/octet-stream";
  const init = await fetch(`${UPLOAD}?uploadType=resumable&fields=id`, {
    method: "POST",
    headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json", "x-upload-content-type": type, "x-upload-content-length": String(file.size) },
    body: JSON.stringify({ name, parents: [folderId], mimeType: type }),
  }).catch(() => null);
  const session = init?.ok && init.headers.get("location");
  if (!session) throw fail(init?.status === 403 ? "drive-full" : init ? "drive" : "network", init?.status || 0);
  const total = file.size;
  let off = 0;
  let tries = 0;
  for (;;) {
    const end = Math.min(off + CHUNK, total);
    const r = await put(session, file.slice(off, end), `bytes ${off}-${end - 1}/${total}`, (n) => onProgress?.((off + n) / total));
    if ((r.status === 200 || r.status === 201) && idOf(r)) return idOf(r);
    if (r.status === 308) { off = nextOffset(r.range, end); tries = 0; onProgress?.(off / total); continue; }
    if (r.status === 403) throw fail("drive-full", 403);
    if (r.status === 404 || r.status === 410) throw fail("expired", r.status);
    if (r.status && r.status < 500 && r.status !== 408 && r.status !== 429) throw fail("drive", r.status);
    // Cut off or Google busy: wait, ask how much arrived, carry on from there.
    if (++tries > 7) throw fail("network");
    await sleep(Math.min(30_000, 1000 * 2 ** tries));
    const s = await put(session, null, `bytes */${total}`);
    if ((s.status === 200 || s.status === 201) && idOf(s)) return idOf(s);
    if (s.status === 308) off = nextOffset(s.range, 0);
    else if (s.status === 404 || s.status === 410) throw fail("expired", s.status);
  }
}

// ---- the queue, per piece (kept while the tab lives) ---------------------------
// { items: [{ file, size, name, pct, state: "wait"|"up"|"done"|"fail", error }], running }
const JOBS = new Map();
const busy = () => [...JOBS.values()].some((j) => j.running);
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (e) => {
    if (!busy()) return;
    e.preventDefault();
    e.returnValue = "";
  });
}

function addClips(c, files) {
  const job = JOBS.get(c.id) || { items: [], running: false };
  JOBS.set(c.id, job);
  for (const file of files) job.items.push({ file, size: file.size, name: file.name, pct: 0, state: "wait", error: "" });
  paint(c.id);
  if (!job.running) run(c.id);
}

// Clips from Brandlab's camera, in the order they are in there: "Klip 01.mp4",
// "Klip 02.mp4" …, on from the ones this piece already has, so Drive and the
// laptop list them in the order of the story. `onSent(id)`: that clip is in
// Drive and on the piece's list, so its copy on this device can go.
const CLIP_NAME = /^Klip (\d+)\b/i;
export function clipFileNames(count, taken, ext = () => "mp4") {
  const last = taken.reduce((m, n) => Math.max(m, Number(CLIP_NAME.exec(n || "")?.[1]) || 0), 0);
  return Array.from({ length: count }, (_, i) => `Klip ${String(last + i + 1).padStart(2, "0")}.${ext(i)}`);
}
export function sendTakes(contentId, takes, onSent) {
  const c = getContent(contentId);
  if (!c || !takes.length) return;
  const job = JOBS.get(contentId) || { items: [], running: false };
  JOBS.set(contentId, job);
  const names = clipFileNames(takes.length, [...(c.footage?.files || []), ...job.items].map((x) => x.name), (i) => takes[i].ext);
  takes.forEach(({ id, blob }, i) => {
    const file = new File([blob], names[i], { type: blob.type || "video/mp4" });
    job.items.push({ file, size: file.size, name: file.name, pct: 0, state: "wait", error: "", take: id, sent: () => onSent?.(id) });
  });
  paint(contentId);
  if (!job.running) run(contentId);
}
// Camera clips on their way (or waiting for "Coba lagi"): not offered twice.
export const takesInFlight = (contentId) => new Set((JOBS.get(contentId)?.items || []).filter((x) => x.take && x.state !== "done").map((x) => x.take));

async function run(contentId) {
  const job = JOBS.get(contentId);
  if (!job || job.running) return;
  job.running = true;
  try {
    for (;;) {
      const waiting = job.items.filter((x) => x.state === "wait");
      if (!waiting.length) break;
      const c = getContent(contentId);
      let key;
      try {
        key = await review("footage-start", { contentId, code: videoCode(c), files: waiting.map((x) => ({ name: x.file.name, size: x.size, type: typeOf(x.file) })) });
      } catch (e) {
        const code = e.code === "drive-off" || e.code === "own-off" ? driveOffCode(c) : e.code;
        waiting.forEach((x) => { x.state = "fail"; x.error = code; });
        toast(errorText(code), "error");
        // Their own Drive let go meanwhile: the box offers to connect it again.
        if (code === "own-off") ensureDrive(true).then(() => paint(contentId));
        break;
      }
      const exp = Date.now() + (key.expiresIn || 3600) * 1000;
      for (const [i, item] of waiting.entries()) {
        // The key lasts an hour: past ~50 minutes, ask for a new one first.
        if (Date.now() > exp - 10 * 60_000) break;
        item.name = key.names[i] || item.name;
        item.state = "up";
        paint(contentId);
        try {
          const id = await sendClip(item.file, { accessToken: key.accessToken, folderId: key.folderId, name: item.name, onProgress: (p) => { item.pct = p; paintRow(contentId, item); } });
          await review("footage-add", { contentId, ids: [id] });
          item.state = "done";
          item.file = null; // let the memory go
          item.sent?.();
        } catch (e) {
          item.state = "fail";
          item.error = e.code || "network";
        }
        paint(contentId);
      }
    }
  } finally {
    job.running = false;
    const left = job.items.filter((x) => x.state !== "done");
    const sent = job.items.length - left.length;
    if (!left.length) {
      JOBS.delete(contentId);
      if (sent) toast(t(sent === 1 ? "ft.toast.sentOne" : "ft.toast.sent", { n: sent }));
    } else job.items = left;
    paint(contentId);
  }
}

// Whose Drive isn't connected: the client's, one's own, or Wepeka's.
function driveOffCode(c) {
  const b = c && getBrand(c.brandId);
  if (!b || !wepekaSends(b)) return "drive-off";
  return isOwnBrand(b) ? "own-off" : "team-off";
}
function errorText(code) {
  return t({
    "drive-off": "ft.err.driveOff", "own-off": "ft.err.ownOff", "team-off": "ft.err.teamOff", "drive-full": "ft.err.full", "not-team": "ft.err.notTeam", size: "ft.err.size", type: "ft.err.type",
    full: "ft.err.tooMany", "folder-off": "ft.err.folderOff", network: "ft.err.network", expired: "ft.err.network", setup: "post.drive.setup",
  }[code] || "ft.err.other");
}

// ---- a folder by its link ------------------------------------------------------
// What this tab knows per piece: { value: the text typed, busy, error }.
const LINKS = new Map();
const linkState = (id) => { if (!LINKS.has(id)) LINKS.set(id, { value: "", busy: false, error: "" }); return LINKS.get(id); };
const LINK_ERRORS = { "link-bad": "bad", "link-file": "file", "link-private": "private", "link-locked": "locked", "link-many": "many", "link-setup": "setup", "link-none": "none", "link-off": "off", google: "google" };
const linkErrorText = (code) => t(LINK_ERRORS[code] ? `ft.link.err.${LINK_ERRORS[code]}` : code === "not-team" ? "ft.err.notTeam" : "ft.link.err.other");

// The server wrote the piece; this browser hears it from Firestore a moment
// later. Until then the box keeps saying it's busy, not the old state.
async function heard(contentId, test) {
  for (let i = 0; i < 40 && !test(getContent(contentId)?.footage?.link); i++) await sleep(150);
}
async function linkCall(contentId, fn) {
  const st = linkState(contentId);
  if (st.busy) return;
  Object.assign(st, { busy: true, error: "" });
  paint(contentId);
  try {
    await fn(st);
  } catch (e) {
    st.error = e.code || "network";
  }
  st.busy = false;
  paint(contentId);
}
const pasteLink = (contentId) => linkCall(contentId, async (st) => {
  const url = st.value.trim();
  if (!url) throw fail("link-bad");
  const r = await review("footage-link", { contentId, url });
  await heard(contentId, (l) => l?.id === r.link);
  st.value = "";
  toast(t(r.count ? "ft.link.toast.on" : "ft.link.toast.empty", { n: r.count, name: r.name }));
});
// Read again: by hand it says what came of it; on opening the box, quietly.
const checkLink = (contentId, quiet = false) => linkCall(contentId, async () => {
  const r = await review("footage-link", { contentId });
  if (!quiet || r.added) toast(t(r.added ? "ft.link.toast.new" : "ft.link.toast.same", { n: r.added }));
});
const dropLink = (contentId) => linkCall(contentId, async () => {
  await review("footage-unlink", { contentId });
  await heard(contentId, (l) => !l);
});

function linkHTML(c) {
  const link = c.footage?.link;
  const can = canLink(c);
  if (!link && !can) return "";
  const st = linkState(c.id);
  const err = st.error ? `<p class="ft-link-err" role="alert">${icon("info", { size: 14 })}<span>${escapeHtml(linkErrorText(st.error))}</span></p>` : "";
  if (link) {
    const n = (c.footage.files || []).filter((f) => f.link).length;
    return `
      <div class="ft-link is-on">
        <div class="ft-link-row">
          <span class="ft-ico">${icon("folder", { size: 15 })}</span>
          <span class="ft-name"><b>${escapeHtml(link.name || t("ft.link.folder"))}</b><small>${st.busy ? t("ft.link.busy") : t(n ? "ft.link.from" : "ft.link.fromEmpty", { n })}</small></span>
          ${teamOn(getBrand(c.brandId)) ? `<span class="ft-link-acts">
            ${can ? `<button type="button" class="btn btn-secondary btn-sm" data-ft-relink ${st.busy ? "disabled" : ""}>${icon("refresh", { size: 13 })}${t("ft.link.check")}</button>` : ""}
            <button type="button" class="btn btn-ghost btn-sm" data-ft-unlink ${st.busy ? "disabled" : ""}>${t("ft.link.off")}</button>
          </span>` : ""}
        </div>
        ${err || (can ? `<p class="ft-muted">${t("ft.link.follow")}</p>` : "")}
      </div>`;
  }
  return `
      <form class="ft-link" data-ft-linkform novalidate>
        <label for="ft-link-url">${t("ft.link.title")}</label>
        <p class="ft-muted">${t("ft.link.body")}</p>
        <div class="ft-link-form">
          <input class="input" id="ft-link-url" data-ft-url type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="drive.google.com/drive/folders/…" value="${escapeHtml(st.value)}" ${st.busy ? "disabled" : ""} />
          <button type="submit" class="btn btn-secondary" ${st.busy ? "disabled" : ""}>${t(st.busy ? "ft.link.busy" : "ft.link.cta")}</button>
        </div>
        ${err}
      </form>`;
}

// ---- on screen -----------------------------------------------------------------
const mb = (n) => {
  const v = Number(n) || 0;
  const loc = getLang() === "en" ? "en-US" : "id-ID";
  if (v >= 1024 ** 3) return `${(v / 1024 ** 3).toLocaleString(loc, { maximumFractionDigits: 1 })} GB`;
  return `${Math.max(0.1, v / 1024 ** 2).toLocaleString(loc, { maximumFractionDigits: v >= 100 * 1024 ** 2 ? 0 : 1 })} MB`;
};
const when = (ms) => new Date(ms).toLocaleString(getLang() === "en" ? "en-US" : "id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const kindIcon = (type, name) => (/^audio\//.test(type) || /\.(wav|m4a|mp3|aac)$/i.test(name) ? "mic" : /^image\//.test(type) ? "image" : "play");

function rowHTML(item, i) {
  const pct = Math.round((item.pct || 0) * 100);
  const state = item.state === "fail"
    ? `<span class="ft-err">${escapeHtml(errorText(item.error))}</span><button type="button" class="btn btn-ghost btn-sm" data-ft-retry="${i}">${icon("refresh", { size: 13 })}${t("ft.retry")}</button>`
    : item.state === "wait" ? `<span class="ft-muted">${t("ft.waiting")}</span>`
    : `<span class="ft-pct" data-ft-pct>${pct}%</span>`;
  return `
      <li class="ft-row is-${item.state}" data-ft-row="${i}">
        <span class="ft-ico">${icon(kindIcon(typeOf(item.file || {}), item.name), { size: 15 })}</span>
        <span class="ft-name"><b>${escapeHtml(item.name)}</b><small>${mb(item.size)}</small>
          ${item.state === "up" || item.state === "wait" ? `<span class="ft-bar"><i data-ft-bar style="width:${pct}%"></i></span>` : ""}</span>
        <span class="ft-state">${state}</span>
      </li>`;
}

function macLineHTML(c) {
  if (!macFootage(c)) return "";
  const o = outboxInfo();
  const p = o.connected ? macStateOf(c, folderKeyOf(c)) : null;
  if (o.connected && !p) return `<p class="ft-mac">${icon("folder", { size: 14 })}<span>${t("ft.mac.checking")}</span></p>`;
  if (p?.name) return `<p class="ft-mac is-busy">${icon("download", { size: 14 })}<span>${t("ft.mac.copying", { done: p.done, total: p.total, name: escapeHtml(p.name), pct: Math.round(p.pct * 100) })}</span></p>`;
  if (p && p.total && p.done >= p.total) return `<p class="ft-mac is-on">${icon("check", { size: 14 })}<span>${t("ft.mac.done", { done: p.done, total: p.total, where: `<code>${escapeHtml(`${p.key}/${FOOTAGE_DIR}`)}</code>` })}</span></p>`;
  // Only in Drive (or part of it on the Mac): copied when asked.
  const left = p ? p.left : (c.footage?.files || []).reduce((s, f) => s + (Number(f.size) || 0), 0);
  const some = p && p.done > 0;
  const say = p?.error ? t("ft.mac.failed", { done: p.done, total: p.total }) : some ? t("ft.mac.part", { done: p.done, total: p.total }) : t((c.footage?.files || []).every((f) => f.drive || f.link) ? "ft.mac.driveOwn" : "ft.mac.drive");
  return `<div class="ft-mac ft-mac-ask">${icon("cloud", { size: 14 })}<span>${say}</span>
      <button type="button" class="btn btn-secondary btn-sm" data-ft-tomac>${icon("download", { size: 13 })}${t(some ? "ft.mac.copyRest" : "ft.mac.copy", { size: mb(left) })}</button>
    </div>`;
}

function innerHTML(c) {
  const b = getBrand(c.brandId);
  const files = c.footage?.files || [];
  const total = files.reduce((s, f) => s + (Number(f.size) || 0), 0);
  const cf = clientFolderOf(b);
  const own = wepekaSends(b);
  const mine = own && isOwnBrand(b);
  // Wepeka's account knows its own Drive; its team hears it from the server.
  const me = driveInfo();
  const { on, checking } = driveOn(b);
  const amClient = isClientMember(b);
  const job = JOBS.get(c.id);
  const email = own ? (mine ? me.email : "Wepeka") : b.clientDrive?.email || "";
  const lead = cf ? (amClient ? "ft.lead.folderClient" : "ft.lead.folder") : own ? (mine ? "ft.lead.own" : "ft.lead.ownTeam") : amClient ? "ft.lead.client" : "ft.lead.team";
  const folder = [...(cf ? [cf.name] : [own ? "Brandlab" : "Wepeka Brandlab", b.name]), [videoCode(c), c.title].filter(Boolean).join(" · "), "Footage"].map((x) => escapeHtml(x)).join(" › ");
  const byFolder = teamOn(b) ? clientFolderHTML(b) : "";
  const pick = checking ? `<p class="ft-muted ft-wait">${icon("cloud", { size: 14 })}<span>${t("ft.own.checking")}</span></p>` : on ? `
      <label class="ft-drop" data-ft-drop>
        <input type="file" multiple accept="${ACCEPT}" data-ft-input hidden />
        ${icon("upload", { size: 20 })}
        <span><b>${t("ft.pick")}</b><small>${t("ft.pickHint")}</small></span>
      </label>` : c.footage?.link || (cf && !mine) ? "" : amClient || mine ? `
      <div class="ft-connect">
        <p>${t(cf ? "ft.connect.folder" : "ft.connect.body")}</p>
        <button type="button" class="btn btn-primary btn-sm" data-ft-connect>${icon("link", { size: 14 })}${t("post.drive.cta")}</button>
      </div>` : `<p class="ft-muted ft-wait">${icon("info", { size: 14 })}<span>${t(byFolder ? "ft.connect.waitLink" : "ft.connect.wait")}</span></p>${byFolder}`;
  // Where the uploads go: said right under them when the link box follows.
  const where = on ? `<p class="ft-where">${icon("folder", { size: 13 })}<span>${cf ? t("ft.where.folder", { folder }) : t("ft.where", { email: escapeHtml(email), folder })}</span>${cf ? `<a href="${escapeHtml(folderURL(cf))}" target="_blank" rel="noopener">${t("cf.open")}</a>` : ""}</p>` : "";
  const byLink = linkHTML(c);
  return `
      <div class="ft-head">
        <b>${icon("play", { size: 15 })}${t("ft.title")}</b>
        ${files.length ? `<span class="ft-count">${t(files.length === 1 ? "ft.countOne" : "ft.count", { n: files.length, size: mb(total) })}</span>` : ""}
      </div>
      ${pick || cf ? `<p class="ft-lead">${t(lead)}</p>` : ""}
      ${pick}
      ${byLink ? where + byLink : ""}
      ${job?.items.some((x) => x.state !== "done") ? `<ul class="ft-list ft-jobs">${job.items.map((x, i) => (x.state === "done" ? "" : rowHTML(x, i))).join("")}</ul>${job.running ? `<p class="ft-muted ft-keep">${icon("info", { size: 13 })}<span>${t("ft.keepOpen")}</span></p>` : ""}` : ""}
      ${files.length ? `
      <ul class="ft-list">
        ${files.map((f) => `
        <li class="ft-row is-done">
          <span class="ft-ico">${icon(kindIcon(f.type, f.name), { size: 15 })}</span>
          <span class="ft-name"><b>${escapeHtml(f.name)}</b><small>${mb(f.size)} · ${escapeHtml(f.who || "")}${f.at ? ` · ${when(f.at)}` : ""}</small></span>
          <span class="ft-state">${icon("check", { size: 14 })}${f.link ? "" : `<button type="button" class="icon-btn ft-del" data-ft-del="${escapeHtml(f.id)}" aria-label="${escapeHtml(t("ft.remove"))}" title="${escapeHtml(t("ft.remove"))}">${icon("trash", { size: 14 })}</button>`}</span>
        </li>`).join("")}
      </ul>` : ""}
      ${byLink ? "" : where}
      ${files.length ? macLineHTML(c) : ""}`;
}

export function footageBoxHTML(c) {
  if (!canSendFootage(c)) return "";
  return `<section class="cw-foot-box" data-ft="${escapeHtml(c.id)}">${innerHTML(c)}</section>`;
}

// Progress moves many times a second: only the row's bar and number.
function paintRow(contentId, item) {
  const box = document.querySelector(`[data-ft="${CSS.escape(contentId)}"]`);
  const job = JOBS.get(contentId);
  const i = job?.items.indexOf(item);
  const row = box && i >= 0 ? qs(`[data-ft-row="${i}"]`, box) : null;
  if (!row) return;
  const pct = Math.round((item.pct || 0) * 100);
  const bar = qs("[data-ft-bar]", row);
  if (bar) bar.style.width = `${pct}%`;
  const num = qs("[data-ft-pct]", row);
  if (num) num.textContent = `${pct}%`;
}
function paint(contentId) {
  const box = document.querySelector(`[data-ft="${CSS.escape(contentId)}"]`);
  const c = getContent(contentId);
  if (!box || !c) return;
  // A redraw while the link is being typed keeps the caret where it was.
  const typing = document.activeElement?.matches?.("[data-ft-url]") && box.contains(document.activeElement) ? document.activeElement.selectionStart : null;
  box.innerHTML = innerHTML(c);
  keepPicker(box);
  wireFolder(box);
  const url = typing === null ? null : qs("[data-ft-url]", box);
  if (url && !url.disabled) { url.focus(); url.setSelectionRange(typing, typing); }
}
if (typeof window !== "undefined") onMacProgress((id) => paint(id));

// The file picker is one element per piece, put back after every redraw: a
// phone's gallery can stay open for a minute, and the box is redrawn
// meanwhile (a clip done, Drive checked) — a picker that had been thrown
// away would lose what was chosen in it.
const PICKERS = new Map();
function keepPicker(box) {
  const slot = qs("[data-ft-input]", box);
  if (!slot) return;
  const id = box.dataset.ft;
  const kept = PICKERS.get(id);
  if (kept) { if (kept !== slot) slot.replaceWith(kept); return; }
  PICKERS.set(id, slot);
  slot.addEventListener("change", () => {
    const c = getContent(id);
    if (c) take(c, slot.files);
    slot.value = "";
  });
}
async function take(c, list) {
  let files = [...(list || [])].filter((f) => f.size > 0);
  // Clips this brand already has (here or on another piece): say so first.
  const twins = clipTwins(files, listContent(c.brandId, { includeArchived: true }));
  if (twins.length) {
    const say = await askTwinClips({ twins, total: files.length, code: videoCode });
    if (!say) return;
    if (say === "skip") files = files.filter((f) => !twins.some((x) => x.file === f));
  }
  if (files.length) addClips(c, files);
}

// The client's folder pasted or taken off: Wepeka's own Drive is what sends
// into it, so that is looked at before the upload field shows.
const wireFolder = (box) => wireClientFolder(box, () => {
  const b = getBrand(getContent(box.dataset.ft)?.brandId);
  (b && clientFolderOf(b) && isOwnBrand(b) && !driveInfo().checked ? ensureDrive() : Promise.resolve()).then(() => paint(box.dataset.ft));
});

const linkSeen = new Set(); // pieces whose linked folder this tab read already

// One listener per box, on the box itself (its insides are redrawn).
export function wireFootage(root, getPiece) {
  const box = qs("[data-ft]", root);
  if (!box || box.dataset.wired) return;
  box.dataset.wired = "1";
  keepPicker(box);
  wireFolder(box);
  if (macFootage() && !outboxInfo().checked) ensureOutbox().then(() => paint(box.dataset.ft));
  const brand = getBrand(getPiece()?.brandId);
  if (brand && wepekaSends(brand) && isOwnBrand(brand) && !driveInfo().checked) ensureDrive().then(() => paint(box.dataset.ft));
  // Opened again: what was put in the linked folder since comes along.
  const piece = getPiece();
  if (piece?.footage?.link && canLink(piece) && !linkSeen.has(piece.id)) { linkSeen.add(piece.id); checkLink(piece.id, true); }
  box.addEventListener("input", (e) => {
    if (!e.target.matches("[data-ft-url]")) return;
    linkState(box.dataset.ft).value = e.target.value;
  });
  box.addEventListener("submit", (e) => {
    if (!e.target.matches("[data-ft-linkform]")) return;
    e.preventDefault();
    linkSeen.add(box.dataset.ft);
    pasteLink(box.dataset.ft);
  });
  box.addEventListener("dragover", (e) => {
    const drop = e.target.closest("[data-ft-drop]");
    if (!drop) return;
    e.preventDefault();
    drop.classList.add("is-over");
  });
  box.addEventListener("dragleave", (e) => e.target.closest("[data-ft-drop]")?.classList.remove("is-over"));
  box.addEventListener("drop", (e) => {
    const drop = e.target.closest("[data-ft-drop]");
    if (!drop) return;
    e.preventDefault();
    drop.classList.remove("is-over");
    take(getPiece(), e.dataTransfer?.files);
  });
  box.addEventListener("click", async (e) => {
    const c = getPiece();
    if (e.target.closest("[data-ft-connect]")) { connectOwnDrive(); return; }
    if (e.target.closest("[data-ft-relink]")) { checkLink(c.id); return; }
    if (e.target.closest("[data-ft-unlink]")) {
      const n = (c.footage?.files || []).filter((f) => f.link).length;
      // An empty folder has nothing to lose: no question.
      const ok = !n || await confirmDialog({ title: t("ft.link.off.title"), message: t("ft.link.off.body", { n, name: escapeHtml(c.footage?.link?.name || "") }), confirmLabel: t("ft.link.off") });
      if (ok) dropLink(c.id);
      return;
    }
    const toMac = e.target.closest("[data-ft-tomac]");
    if (toMac) {
      toMac.disabled = true;
      const ok = await copyFootageToMac(c.id).catch(() => false);
      if (!ok && toMac.isConnected) toMac.disabled = false;
      paint(c.id);
      return;
    }
    const retry = e.target.closest("[data-ft-retry]");
    if (retry) {
      const job = JOBS.get(c.id);
      const item = job?.items[Number(retry.dataset.ftRetry)];
      if (item?.file) { item.state = "wait"; item.error = ""; item.pct = 0; paint(c.id); run(c.id); }
      return;
    }
    const del = e.target.closest("[data-ft-del]");
    if (del) {
      const f = (c.footage?.files || []).find((x) => x.id === del.dataset.ftDel);
      if (!f) return;
      const ok = await confirmDialog({ title: t("ft.remove.title"), message: t("ft.remove.body", { name: escapeHtml(f.name) }), confirmLabel: t("ft.remove"), danger: true });
      if (!ok) return;
      del.disabled = true;
      try {
        await review("footage-remove", { contentId: c.id, id: f.id });
        toast(t("ft.removed"));
      } catch (err) {
        del.disabled = false;
        toast(errorText(err.code), "error");
      }
    }
  });
}
