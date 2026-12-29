// What the Finder (js/views/content-finder.js) and Siap Upload
// (js/views/posting-queue.js) share about a piece's video: its tile and
// cover, the folder on the Mac, the client and the editor of the brand, the
// Instagram grid, and the full-screen review. It was one page, Antrean
// Video, until the owner folded it into Creator (2026-12-29: "Jadiin create
// dan antrean jadi satu saja").
import { listBrands, listContent, getBrand, getContent, updateBrand, localISODate, organicViews, isClientMember } from "../store.js";
import { icon } from "../icons.js";
import { qs, qsa, escapeHtml, toast, formatNumber, openMenu, closeMenu } from "../dom.js";
import { t, getLang } from "../i18n.js";
import { addDays } from "../goal-roadmap.js";
import { canSeePosting, isWepekaDesk, teamOn, isBrandEditor, brandEditorOf, holdsHere, deskDriveKey, watchesCut, elsewhereText, drivePosterOf, isClientView, clientPosterOf, clientsOf, clientQueueURL, driveInfo, ensureDrive, connectOwnDrive, clientDriveGap, clientVideoURL, postingState, usesOutbox, ensureOutbox, outboxInfo, linkOutbox, versionLabelOf, latestVersion, stateColor, stateLabelOf, decide, copyCode, editorChip, clientDriveLine, clientSendMark, openNoteCount, readCutSizes, canSetApprovers, openApprovers, isSoloBrand, approvedToast, canDownloadCut, downloadCutOf, ownDownloadLabel, downloadCut, copyCutsForPhone } from "../posting.js";
import { outboxThumb, outboxFileURL } from "../outbox.js";
import { syncOutbox, pickBrand } from "../outbox-sync.js";
import { videoCode } from "../video-codes.js";
import { driveVideoURL, driveImageURL } from "../drive.js";
import { listRecentMedia, thumbnailFromMedia, testConnection, igRef } from "../instagram.js";
import { canUseInstagramApi, currentUid, isAdmin } from "../account.js";
import { footageCount } from "../footage-bank.js";
import { clientFolderOf, clientFolderHTML, folderURL, wireClientFolder } from "../client-folder.js";
import { myPartsOf, noteFor, usualOf } from "../tugas.js";
import { myUid } from "../tugas-ui.js";
import { STEP_COLOR } from "../stage-colors.js";
import { statusArt } from "../status-art.js";
import { volumeHTML, wireVolume } from "../volume.js";

export function whenLabel(c) {
  if (!c.scheduleDate) return t("pq.noDate");
  const today = localISODate();
  const time = c.posting?.time ? ` ${c.posting.time}` : "";
  if (c.scheduleDate === today) return `${t("pq.today")}${time}`;
  if (c.scheduleDate === addDays(today, 1)) return `${t("pq.tomorrow")}${time}`;
  const d = new Date(`${c.scheduleDate}T00:00:00`);
  return `${d.toLocaleDateString(getLang() === "en" ? "en-US" : "id-ID", { weekday: "short", day: "numeric", month: "short" })}${time}`;
}
export const typeOf = (c) => c.posting?.type || { Reels: "reels", Carousel: "carousel", "Static Post": "foto", Story: "story" }[c.format] || "reels";
export const TYPE_ICON = { reels: "play", carousel: "layers", foto: "image", story: "clock" };
// Posted: Instagram's own "verified" seal in the frame's corner (owner, 2026-11-02:
// "tanda centang verified di pojok kanan framenya"), so a piece that went out
// still sits in its week but reads as done at a glance.
export const SEAL = `<svg viewBox="0 0 40 40" width="26" height="26" aria-hidden="true"><path fill="#0095F6" d="M19.998 3.094 14.638 0l-2.972 5.15H5.432v6.354L0 14.64 3.094 20 0 25.359l5.432 3.137v5.905h5.975L14.638 40l5.36-3.094L25.358 40l3.232-5.6h6.162v-6.01L40 25.359 36.905 20 40 14.641l-5.248-3.03v-6.46h-6.419L25.358 0l-5.36 3.094Z"/><path fill="#fff" d="m17.2 27.5-6.6-6.6 2.4-2.4 4.2 4.2 9.8-9.8 2.4 2.4z"/></svg>`;

export function thumbHTML(c, cls = "pq-tile-img") {
  return `<span class="${cls}" data-thumb="${escapeHtml(c.id)}">${icon(TYPE_ICON[c.posting?.type] || "play", { size: 18 })}</span>`;
}

// On their own list: which part is theirs, and the note that came with it.
export function partLineHTML(brand, c) {
  const parts = myPartsOf(c, myUid(), usualOf(brand));
  const word = parts.map((p) => noteFor(c, p)).find(Boolean) || "";
  return parts.length ? `<span class="pq-g-mine"><b>${escapeHtml(parts.map((p) => t(`tg.part.${p}`)).join(", "))}</b>${word ? ` ${escapeHtml(word)}` : ""}</span>` : "";
}

// The picture and the colour that say where a piece stands (js/status-art.js):
// its status, unless Instagram refused it or the editor has it.
export const statusHue = (k) => STEP_COLOR[k] || stateColor(k);
export function signOf({ c, state, slot }) {
  const ed = state === "failed" ? null : editorChip(c);
  const sign = state === "failed" ? "failed" : ed ? (ed.key === "pending" ? "edit" : "review") : slot;
  return { sign, hue: statusHue(sign) };
}

// One tile of the gallery (owner, 2026-11-02: "list videonya dibuat kaya
// galeri jadi gak pusing"): the cover big, its code, where it stands, and
// under it only the title and the hour. Everything else is one tap away.
export function tileHTML({ brand, c, state, sub, mine, slot = "", twin = null, label = "", art = false }) {
  const type = typeOf(c);
  const code = videoCode(c);
  const empty = state === "none";
  // At the editor (Claude), or its revision just in: said instead of the status.
  const ed = editorChip(c);
  const { sign, hue } = signOf({ c, state, slot });
  const word = ed ? ed.label : label;
  // Posted: how it did, on the tile (owner: "dibuka bisa juga lihat ada views").
  const views = state === "published" ? organicViews(c) : null;
  // Past its date and still not up: in the gallery like the rest, its date in
  // red (owner, 2026-11-12: "yang sudah terlambat pun masih bisa dilihat di semua").
  const late = slot !== "published" && !!c.scheduleDate && c.scheduleDate < localISODate();
  // The shoot's raw clips (owner, 2026-11-12: "video mana yang sudah ada
  // footage2nya"): "Footage siap" while there's no cut yet, a count after.
  const ft = footageCount(c);
  const ftLabel = t("pq.ft.clips", { n: ft });
  // Sent to the client or not (owner, 2026-11-14: "mana yang sudah aku kirim
  // client yang mana yang belum"), unless the status already says it: "Dicek
  // klien" has been sent; one still to check or to fix hasn't.
  const cm = clientSendMark(c);
  const said = cm && ((slot === "client" && cm.st === "waiting") || (cm.key === "none" && ["review", "revision"].includes(slot)));
  const mark = said ? null : cm;
  // Download on the cover (owner, 2026-11-14: "kasih tombol download video
  // di brandlab di antreannya"): the cut chosen for Instagram or else the
  // newest, from the Mac folder or the account's own Drive.
  const dlV = !empty && !isClientView(c) ? downloadCutOf(c) : null;
  const dl = dlV && canDownloadCut(c, dlV) ? ownDownloadLabel(c, dlV) : "";
  const notes = !empty ? openNoteCount(c) : 0;
  const booked = ["ready", "scheduled"].includes(slot) && c.scheduleDate && !c.posting?.time;
  // The status is a colour and a word: over the whole tile while there's no
  // cover, on a band under it once there is one. `art`: its picture too, once
  // that status is the one picked.
  return `<article class="pq-g fd-g ${sub ? "is-trial" : ""} ${empty ? "is-sheet" : ""} ${empty && ft ? "has-ft" : ""} ${late ? "is-late" : ""} ${dl ? "has-dl" : ""}" style="--pst:${hue}">
      <button type="button" class="pq-g-media" data-open="${escapeHtml(c.id)}" aria-label="${escapeHtml(`${code} ${c.title || ""}, ${word}`.trim())}">
        <span class="pq-g-img" ${empty ? "" : `data-thumb="${escapeHtml(c.id)}"`}><span class="fd-g-word">${art ? statusArt(sign) : ""}<b>${escapeHtml(word)}</b></span></span>
        ${ft ? `<span class="pq-g-ft" title="${escapeHtml(t("pq.ft.tileTitle", { n: ft }))}">${icon("film", { size: 12 })}${empty ? `${escapeHtml(t("pq.ft.ready"))} · ` : ""}${escapeHtml(ftLabel)}</span>` : ""}
        ${views !== null && views !== undefined && views !== "" ? `<span class="pq-g-views" title="${escapeHtml(t("pq.views"))}">${icon("eye", { size: 12 })}${formatNumber(views)}</span>` : ""}
        ${slot === "published" && !empty ? `<span class="pq-g-ok" title="${escapeHtml(t("pq.posted.seal"))}">${SEAL}</span>` : ""}
        <span class="fd-g-band">${art && slot !== "published" ? statusArt(sign) : ""}<span>${escapeHtml(word)}</span></span>
      </button>
      ${code ? `<button type="button" class="pq-g-code" data-copy="${escapeHtml(code)}" title="${escapeHtml(t("post.code.copy"))}">${escapeHtml(code)}</button>` : ""}
      ${dl ? `<button type="button" class="pq-g-dl" data-dl="${escapeHtml(c.id)}" data-vid="${escapeHtml(dlV.id)}" data-compact="1" title="${escapeHtml(dl)}" aria-label="${escapeHtml(dl)}">${icon("download", { size: 17 })}</button>` : ""}
      <div class="pq-g-info">
        <b>${escapeHtml(c.title || t("common.untitled"))}</b>
        ${mine && !c.trialOf ? partLineHTML(brand, c) : ""}
        <small class="pq-g-when ${c.scheduleDate ? "" : "is-faint"} ${late ? "is-late" : ""}">${icon(TYPE_ICON[type] || "play", { size: 12 })}${late ? `<span class="pq-g-late">${escapeHtml(t("pq.late"))}</span>` : ""}${escapeHtml(whenLabel(c))}${booked ? ` <span class="is-faint" title="${escapeHtml(t("pq.noTime"))}">· --:--</span>` : ""}${c.posting?.trialReel ? `<span class="pq-g-trial">${t("post.trialReel.label")}</span>` : ""}</small>
        ${twin ? `<span class="fd-twin" title="${escapeHtml(t("dc.mark.title"))}">${icon("copy", { size: 12 })}${escapeHtml(t("dc.mark", { code: videoCode(twin) || twin.title || "" }))}</span>` : ""}
        ${notes ? `<span class="fd-notes">${icon("chat", { size: 13 })}${escapeHtml(t("post.appr.open", { n: notes }))}</span>` : ""}
        ${mark ? `<span class="pq-g-cl is-${mark.key} ${mark.st ? `is-${mark.st}` : ""}" title="${escapeHtml(mark.title)}">${icon(mark.key === "sent" ? "check" : "send", { size: 12 })}${escapeHtml(mark.label)}</span>` : ""}
      </div>
    </article>`;
}

// Trials right after their piece when both are in the gallery.
export function ordered(list) {
  const ids = new Set(list.map((x) => x.c.id));
  const byHour = (a, b) => `${a.c.scheduleDate || "9999"}${a.c.posting?.time || "99"}`.localeCompare(`${b.c.scheduleDate || "9999"}${b.c.posting?.time || "99"}`) || (a.c.videoNo || 0) - (b.c.videoNo || 0);
  return list.filter((x) => !x.c.trialOf || !ids.has(x.c.trialOf)).sort(byHour)
    .flatMap((m) => [m, ...list.filter((x) => x.c.trialOf === m.c.id).sort((a, b) => (a.c.trial || "").localeCompare(b.c.trial || "")).map((x) => ({ ...x, sub: true }))]);
}

export function sourceHTML(brandId) {
  if (!usesOutbox(brandId)) return "";
  const o = outboxInfo();
  if (!o.checked) return "";
  if (o.connected) return `<span class="pq-source">${icon("folder", { size: 14 })}<span>${t("pq.source.on", { name: escapeHtml(o.name) })}</span><button type="button" class="pq-icon-btn" id="pq-sync" title="${escapeHtml(t("pq.source.sync"))}" aria-label="${escapeHtml(t("pq.source.sync"))}">${icon("refresh", { size: 14 })}</button></span>`;
  return `<button type="button" class="btn btn-secondary" id="pq-link">${icon("folder", { size: 15 })}${t(o.needsPermission ? "post.local.againCta" : "post.local.cta")}</button>`;
}

// The account's real grid (owner, 2026-11-02: "pastikan instagramnya sudah
// ter-fetch sesuai akun"): read from Instagram with the brand's own
// connection — the same one Brandlab's insights use — and kept a few
// minutes. The username Instagram answers with is the account it really is.
export const IG = new Map(); // brandId → { at, key, media, username, error }
// Connected the new way (the server reads for us) or with the older pasted token.
export const igOf = (brand) => igRef(brand);
export async function loadGrid(brandId) {
  const ig = igOf(getBrand(brandId));
  if (!ig || !canUseInstagramApi()) return null;
  const hit = IG.get(brandId);
  if (hit && hit.key === ig.igUserId && Date.now() - hit.at < 5 * 60 * 1000) return hit;
  let out;
  try {
    const [media, username] = await Promise.all([listRecentMedia(ig, { maxItems: 18 }), testConnection(ig)]);
    out = { at: Date.now(), key: ig.igUserId, media, username: String(username || "") };
  } catch (e) {
    out = { at: Date.now(), key: ig.igUserId, media: [], username: "", error: e.message || String(e) };
  }
  IG.set(brandId, out);
  return out;
}

// The profile grid: what's coming on top (newest first, as Instagram shows
// it), then what's already on the account.
const isIG = (c) => !c.platform || /instagram/i.test(c.platform);
export function feedHTML(brandId) {
  const brand = getBrand(brandId);
  const handle = String(brand?.instagram?.username || "").replace(/^@/, "");
  const connected = !!igOf(brand) && canUseInstagramApi();
  const grid = connected ? IG.get(brandId) : null;
  // Trial reels go to non-followers first and aren't on the grid.
  const all = listContent(brandId).filter((c) => isIG(c) && !c.trialOf && !c.posting?.trialReel);
  const coming = all.filter((c) => ["review", "client", "revision", "ready", "scheduled"].includes(postingState(c)))
    .sort((a, b) => `${b.scheduleDate || ""}${b.posting?.time || ""}`.localeCompare(`${a.scheduleDate || ""}${a.posting?.time || ""}`));
  const real = grid?.media?.length ? grid.media : null;
  const out = real ? [] : all.filter((c) => c.status === "published").sort((a, b) => (b.publishedDate || "").localeCompare(a.publishedDate || "")).slice(0, 12);
  const tile = (c, upcoming) => {
    const state = postingState(c);
    return `<button type="button" class="pq-tile ${upcoming ? "is-coming" : ""}" data-open="${escapeHtml(c.id)}" style="--pst:${stateColor(state)}" title="${escapeHtml(c.title || "")}">
        ${!upcoming && /^(https:|data:image\/)/.test(c.thumbnail || "") ? `<span class="pq-tile-img has-img" style="background-image:url('${escapeHtml(c.thumbnail)}')"></span>` : thumbHTML(c, "pq-tile-img")}
        ${upcoming ? `<span class="pq-tile-tag">${escapeHtml(whenLabel(c))}</span><span class="pq-tile-state">${escapeHtml(stateLabelOf(c))}</span>` : `<span class="pq-tile-title">${escapeHtml(c.title || "")}</span>`}
      </button>`;
  };
  const igTile = (m) => {
    const src = thumbnailFromMedia(m);
    return `<a class="pq-tile is-ig" href="${escapeHtml(m.permalink || "#")}" target="_blank" rel="noopener" title="${escapeHtml(String(m.caption || "").slice(0, 120))}">
        <span class="pq-tile-img ${src ? "has-img" : ""}" ${src ? `style="background-image:url('${escapeHtml(src)}')"` : ""}>${icon("instagram", { size: 18 })}</span>
        ${m.media_product_type === "REELS" || m.media_type === "VIDEO" ? `<span class="pq-tile-kind">${icon("play", { size: 12 })}</span>` : m.media_type === "CAROUSEL_ALBUM" ? `<span class="pq-tile-kind">${icon("layers", { size: 12 })}</span>` : ""}
      </a>`;
  };
  const shown = grid?.username || handle;
  const mismatch = grid?.username && handle && grid.username.toLowerCase() !== handle.toLowerCase();
  let source;
  if (!connected) source = `<span class="pq-feed-src is-off">${icon("info", { size: 13 })}${t(canUseInstagramApi() ? "pq.feed.noIg" : "pq.feed.fromBrandlab")}</span>`;
  else if (!grid) source = `<span class="pq-feed-src">${icon("refresh", { size: 13 })}${t("pq.feed.loading")}</span>`;
  else if (grid.error) source = `<span class="pq-feed-src is-off">${icon("info", { size: 13 })}${t("pq.feed.igError", { msg: escapeHtml(grid.error) })}</span>`;
  else source = `<span class="pq-feed-src is-on">${icon("instagram", { size: 13 })}${t("pq.feed.fromIg", { time: escapeHtml(new Date(grid.at).toLocaleTimeString(getLang() === "en" ? "en-US" : "id-ID", { hour: "2-digit", minute: "2-digit" })) })}</span>`;
  return `<div class="pq-feed">
      <div class="pq-feed-head"><span class="pq-feed-av" style="background:${escapeHtml(brand?.color || "var(--accent)")}">${escapeHtml((brand?.name || "?")[0])}</span><span class="pq-feed-who"><b>${escapeHtml(shown ? `@${shown}` : brand?.name || "")}</b>${source}</span></div>
      ${mismatch ? `<p class="pq-warn">${icon("info", { size: 15 })}<span>${t("pq.feed.otherAccount", { got: escapeHtml(grid.username), want: escapeHtml(handle) })}</span></p>` : ""}
      <div class="pq-grid">${coming.map((c) => tile(c, true)).join("")}${real ? real.map(igTile).join("") : out.map((c) => tile(c, false)).join("")}</div>
      ${!coming.length && !out.length && !real ? `<p class="pq-col-empty">${t("pq.feed.empty")}</p>` : ""}
    </div>`;
}

// "Klien": who the brand's client is, whether their Drive is on, and the
// way in to send them (their Antrean in Brandlab).
export function openClientMenu(btn, brandId) {
  const r = btn.getBoundingClientRect();
  const menu = openMenu(btn, { className: "pq-client-menu", top: r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - 340)) });
  if (!menu) return; // the same button again closes it
  const brand = getBrand(brandId);
  const people = clientsOf(brand);
  const line = clientDriveLine(brand);
  const url = clientQueueURL(brandId);
  menu.innerHTML = `<div class="pq-client-pop">
      <b>${t("pq.client.head")}</b>
      <p>${t("pq.client.what")}</p>
      ${clientFolderOf(brand) ? "" : `<p class="pst-client-drive is-${line.tone}"><i></i>${line.text}</p>`}
      ${clientFolderHTML(brand)}
      <div class="pq-client-row">
        ${people.length ? `<button type="button" class="btn btn-primary btn-sm" data-client-copy>${icon("link", { size: 14 })}${t("post.client.copy")}</button>
        <a class="btn btn-secondary btn-sm" href="https://wa.me/?text=${encodeURIComponent(t("post.client.waText", { brand: brand?.name || "", url }))}" target="_blank" rel="noopener">${icon("chat", { size: 14 })}WhatsApp</a>` : ""}
        <button type="button" class="btn ${people.length ? "btn-ghost" : "btn-primary"} btn-sm" data-client-invite>${icon("users", { size: 14 })}${t(people.length ? "pq.client.more" : "post.client.invite")}</button>
      </div></div>`;
  // Pasted: the button's dot and this menu both say so, from a fresh look.
  wireClientFolder(menu, () => { if (menu.isConnected) { closeMenu(); document.getElementById("pq-client")?.click(); } });
  qs("[data-client-copy]", menu)?.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(url); } catch { /* the WhatsApp button has it too */ }
    toast(t("post.client.copied"));
  });
  qs("[data-client-invite]", menu)?.addEventListener("click", async () => {
    closeMenu();
    const { openShareDialog } = await import("./team-panel.js");
    openShareDialog({ brandId, role: "klien" });
  });
}

// Who does this brand's videos (owner, 2026-12-06): Wepeka's own desk, or an
// editor from its Kerja Tim, who works from their own laptop and Claude
// (js/posting.js brandEditorOf). Send to editor on this brand goes there.
const teamEditors = (b) => Object.entries(b?.members || {})
  .filter(([, m]) => m && m.role === "editor" && !m.klien && !m.disabled)
  .map(([uid, m]) => ({ uid, name: m.name || m.email || uid }));
export function editorBtnHTML(brandId) {
  const b = getBrand(brandId);
  if (!b || !isAdmin(b.ownerId) || !teamEditors(b).length && !b.editor) return "";
  const ed = brandEditorOf(b);
  return `<button type="button" class="btn btn-secondary pq-editor-btn" id="pq-editor" aria-haspopup="true">${icon("edit", { size: 15 })}<span>${t("pq.editor.btn", { name: escapeHtml(ed ? ed.name : "Wepeka") })}</span></button>`;
}
export function openEditorMenu(btn, brandId) {
  const r = btn.getBoundingClientRect();
  const menu = openMenu(btn, { className: "pq-client-menu", top: r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - 340)) });
  if (!menu) return;
  const b = getBrand(brandId);
  const cur = brandEditorOf(b)?.uid || "";
  const opts = [{ uid: "", name: t("pq.editor.wepeka") }, ...teamEditors(b)];
  menu.innerHTML = `<div class="pq-client-pop">
      <b>${t("pq.editor.head")}</b>
      <p>${t("pq.editor.what")}</p>
      <div class="pq-editor-list">${opts.map((o) => `<button type="button" class="menu-item ${o.uid === cur ? "is-on" : ""}" data-editor="${escapeHtml(o.uid)}">${icon(o.uid === cur ? "check" : "users", { size: 14 })}<span>${escapeHtml(o.name)}</span></button>`).join("")}</div>
    </div>`;
  qsa("[data-editor]", menu).forEach((el) => el.addEventListener("click", () => {
    closeMenu();
    const pick = opts.find((o) => o.uid === el.dataset.editor);
    if (!pick || pick.uid === cur) return;
    updateBrand(brandId, { editor: pick.uid ? { uid: pick.uid, name: pick.name, at: new Date().toISOString() } : null });
    toast(t("pq.editor.set", { brand: b?.name || "", name: pick.uid ? pick.name : "Wepeka" }));
  }));
}

// The client's header: their Google Drive, where the videos land. An editor
// (or a second Klien) reads the client's: whose it is, or that it isn't
// connected yet — only the client connects it.
export function clientDriveHTML(brandId) {
  const brand = getBrand(brandId);
  const cf = clientFolderOf(brand);
  if (cf) return `<a class="pq-source" href="${escapeHtml(folderURL(cf))}" target="_blank" rel="noopener">${icon("folder", { size: 14 })}<span>${t("pq.cl.folder", { name: escapeHtml(cf.name || "") })}</span></a>`;
  if (clientDriveGap(brand) === "wait") return `<span class="pq-source">${icon("folder", { size: 14 })}<span>${t("pq.cl.driveTeamOff")}</span></span>`;
  if (brand?.clientDrive?.uid && !(isClientMember(brand) && brand.clientDrive.uid === currentUid())) {
    return `<span class="pq-source">${icon("folder", { size: 14 })}<span>${t("pq.cl.driveTeam", { email: escapeHtml(brand.clientDrive.email || "") })}</span></span>`;
  }
  const d = driveInfo();
  if (!d.checked) return "";
  if (d.connected) return `<span class="pq-source">${icon("folder", { size: 14 })}<span>${t("pq.cl.driveOn", { email: escapeHtml(d.email || "") })}</span></span>`;
  return `<button type="button" class="cl-cta" id="pq-drive"><span>${t("post.cl.driveCta")}</span><span class="cl-cta-dot pq-dot">${icon("link", { size: 16 })}</span></button>`;
}

// Everyone but Wepeka's account keeps the cuts in their own Google Drive:
// whose Drive it is, or the button to connect it.
export function ownDriveHTML() {
  const d = driveInfo();
  if (!d.checked) return "";
  if (d.connected) return `<span class="pq-source">${icon("folder", { size: 14 })}<span>${t("pq.cl.driveOn", { email: escapeHtml(d.email || "") })}</span></span>`;
  return `<button type="button" class="btn btn-secondary" id="pq-drive">${icon("link", { size: 15 })}${t("post.cl.driveCta")}</button>`;
}

// Covers, each when it comes near the screen: a brand has hundreds, and
// coming back to a list has to be quick.
export function loadThumbs(root, brandId) {
  const client = isClientView(brandId);
  if (client && clientDriveGap(brandId)) return;
  const put = (el, src) => { if (src && el.isConnected) { el.style.backgroundImage = `url("${src.replace(/"/g, "%22")}")`; el.classList.add("has-img"); } };
  const load = (el) => {
    const c = getContent(el.dataset.thumb);
    if (!c) return;
    if (client) {
      // The cover of the cut sent last, from the client's Drive.
      const poster = clientPosterOf(c);
      if (poster) clientVideoURL(c, poster).then((src) => put(el, src)).catch(() => {});
      return;
    }
    const key = c.posting?.local?.key;
    // No cut in the folder yet: the thumbnail made in Creator, if any.
    if ((!key || !outboxInfo().connected) && /^(https:|data:image\/)/.test(c.thumbnail || "")) { put(el, c.thumbnail); return; }
    // A cut in the account's own Drive: the still saved next to it.
    if (!key && drivePosterOf(c)) { driveImageURL(drivePosterOf(c)).then((src) => put(el, src)).catch(() => {}); return; }
    if (!key || !outboxInfo().connected) return;
    outboxThumb(key, latestVersion(c), c.posting.cover).then((src) => put(el, src)).catch(() => {});
  };
  const els = qsa("[data-thumb]", root);
  if (typeof IntersectionObserver !== "function") { els.forEach(load); return; }
  const seen = new IntersectionObserver((list) => list.forEach((x) => { if (x.isIntersecting) { seen.unobserve(x.target); load(x.target); } }), { rootMargin: "600px 0px" });
  els.forEach((el) => seen.observe(el));
}

// The brand's video tools next to a page's title: the folder on this Mac or
// the account's Drive, who edits, the client, who approves.
export function toolsHTML(brandId) {
  if (!canSeePosting(brandId)) return "";
  if (isClientView(brandId)) return clientDriveHTML(brandId);
  const b = getBrand(brandId);
  const approve = canSetApprovers(b) && !isSoloBrand(b) ? `<button type="button" class="btn btn-secondary" id="pq-approvers">${icon("check", { size: 15 })}<span>${t("post.appr.btn")}</span></button>` : "";
  if (isBrandEditor(brandId)) return `${sourceHTML(brandId)}${ownDriveHTML()}${approve}`;
  if (!isWepekaDesk()) return `${ownDriveHTML()}${approve}`;
  return `${sourceHTML(brandId)}${editorBtnHTML(brandId)}
    <button type="button" class="btn btn-secondary pq-client-btn" id="pq-client" aria-haspopup="true">${icon("users", { size: 15 })}<span>${t("pq.client.btn")}</span><i class="pq-client-dot is-${clientDriveLine(b).tone}"></i></button>${approve}`;
}
// The same tools as rows of Creator's one menu (js/views/content-finder.js):
// what each is called, whether it still needs doing (`hot`), and what it does.
export function toolItems(brandId, { sync, paint }) {
  if (!canSeePosting(brandId) || isClientView(brandId)) return [];
  const b = getBrand(brandId);
  const items = [];
  if (usesOutbox(brandId)) {
    const o = outboxInfo();
    if (o.checked && o.connected) items.push({ key: "folder", icon: "folder", label: t("pq.source.on", { name: o.name }), hint: t("pq.source.sync"), after: "refresh", run: () => sync(true) });
    else if (o.checked) items.push({ key: "folder", icon: "folder", label: t(o.needsPermission ? "post.local.againCta" : "post.local.cta"), hot: true, run: async () => { await linkOutbox(); await sync(); } });
  }
  if (isBrandEditor(brandId) || !isWepekaDesk()) {
    const d = driveInfo();
    if (d.checked) items.push(d.connected ? { key: "drive", icon: "folder", label: t("pq.cl.driveOn", { email: d.email || "" }) } : { key: "drive", icon: "link", label: t("post.cl.driveCta"), hot: true, run: () => connectOwnDrive() });
  }
  if (!isBrandEditor(brandId) && isWepekaDesk()) {
    if (editorBtnHTML(brandId)) items.push({ key: "editor", icon: "edit", label: t("pq.editor.btn", { name: brandEditorOf(b)?.name || "Wepeka" }), run: (at) => openEditorMenu(at, brandId) });
    items.push({ key: "client", icon: "users", label: t("pq.client.btn"), dot: clientDriveLine(b).tone, run: (at) => openClientMenu(at, brandId) });
  }
  if (canSetApprovers(b) && !isSoloBrand(b)) items.push({ key: "approvers", icon: "check", label: t("post.appr.btn"), run: () => openApprovers(brandId, { onSaved: paint }) });
  return items;
}
export function unmatchedHTML(list) {
  if (!list.length) return "";
  const brands = listBrands();
  return `<div class="pq-warn is-soft">${icon("folder", { size: 15 })}<b>${t("pq.unmatched")}</b><div class="pq-warn-list">${list.map((u) => `<label class="pq-pick"><span>${escapeHtml(u.brandFolder)}</span><select data-folder="${escapeHtml(u.brandFolder)}"><option value="">${t("pq.pickBrand")}</option>${brands.map((b) => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.name)}</option>`).join("")}</select></label>`).join("")}</div></div>`;
}
export function wireTools(root, brandId, { sync, paint }) {
  qsa("[data-copy]", root).forEach((b) => b.addEventListener("click", (e) => { e.stopPropagation(); copyCode(b.dataset.copy); }));
  qsa("[data-dl]", root).forEach((b) => b.addEventListener("click", (e) => {
    e.stopPropagation();
    const c = getContent(b.dataset.dl);
    const v = c?.posting?.versions?.find((x) => x.id === b.dataset.vid);
    if (v) downloadCut(c, v, b);
  }));
  qs("#pq-link", root)?.addEventListener("click", async () => { await linkOutbox(); await sync(); });
  // The brand's client (Kerja Tim "Klien", 2026-11-09).
  qs("#pq-client", root)?.addEventListener("click", (e) => openClientMenu(e.currentTarget, brandId));
  qs("#pq-editor", root)?.addEventListener("click", (e) => openEditorMenu(e.currentTarget, brandId));
  qs("#pq-approvers", root)?.addEventListener("click", () => openApprovers(brandId, { onSaved: paint }));
  qs("#pq-drive", root)?.addEventListener("click", () => connectOwnDrive());
  qs("#pq-sync", root)?.addEventListener("click", () => sync(true));
  qsa("select[data-folder]", root).forEach((sel) => sel.addEventListener("change", () => { if (sel.value) { pickBrand(sel.dataset.folder, sel.value); sync(); } }));
}

// New cuts from Claude show up by themselves while a page with them is open.
export function followFolder(root, brandId, { onUnmatched, paint }) {
  const sync = async () => {
    if (!canSeePosting(brandId) || !usesOutbox(brandId)) return;
    const o = await ensureOutbox();
    if (o.connected) {
      try { onUnmatched((await syncOutbox()).unmatched); if (teamOn(brandId)) await readCutSizes(); copyCutsForPhone().catch(() => {}); } catch (e) { console.warn("[antrean] sync", e); }
    }
    if (root.isConnected) paint();
  };
  sync();
  if (canSeePosting(brandId) && (isClientView(brandId) || !isWepekaDesk())) ensureDrive().then(() => { if (root.isConnected) paint(); });
  const timer = setInterval(() => { if (document.visibilityState === "visible" && outboxInfo().connected) sync(); }, 15000);
  return { sync, stop: () => clearInterval(timer) };
}

// ---- Review: the waiting cuts one by one, full screen ----------------------
export function openReview(queue, onClose) {
  if (!queue.length) return;
  let i = 0;
  let noting = false;
  const el = document.createElement("div");
  el.className = "pq-review";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", t("pq.reviewTitle"));
  document.body.appendChild(el);
  document.body.classList.add("pq-review-open");

  const close = () => { el.remove(); document.body.classList.remove("pq-review-open"); document.removeEventListener("keydown", onKey); onClose?.(); };
  const media = () => qs("video", el);
  const now = () => media()?.currentTime || 0;
  const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

  const show = () => {
    if (i >= queue.length) {
      el.innerHTML = `<div class="pq-rv-done"><span class="pq-rv-done-ic">${icon("check", { size: 30 })}</span><b>${t("pq.reviewDone")}</b><span>${t("pq.reviewDoneBody", { n: queue.length })}</span><button type="button" class="cl-cta" id="pq-rv-close"><span>${t("common.close")}</span><span class="cl-cta-dot pq-dot">${icon("x", { size: 16 })}</span></button></div>`;
      qs("#pq-rv-close", el).addEventListener("click", close);
      return;
    }
    const { brand, c } = queue[i];
    const v = latestVersion(c);
    const key = c.posting?.local?.key;
    const isVideo = (v.kind || "video") === "video";
    const files = isVideo ? [] : !v.local ? (v.driveFiles || []).map((f) => f.name || f.id) : v.kind === "set" ? (v.local.slides || []).map((f) => (v.local.file === "slides" ? f : `${v.local.file}/${f}`)) : v.kind === "image" ? [v.local.file] : [];
    noting = false;
    el.innerHTML = `
      <div class="pq-rv-top">
        <span class="pq-rv-av" style="background:${escapeHtml(brand.color || "var(--accent)")}">${escapeHtml((brand.name || "?")[0])}</span>
        <span class="pq-rv-what"><b>${videoCode(c) ? `<em class="pq-rv-code">${escapeHtml(videoCode(c))}</em>` : ""}${escapeHtml(c.title || t("common.untitled"))}</b><small>${escapeHtml(brand.name)} · ${escapeHtml(versionLabelOf(v))} · ${escapeHtml(whenLabel(c))}</small></span>
        <span class="pq-rv-n">${i + 1}/${queue.length}</span>
        ${isVideo ? volumeHTML() : ""}
        <button type="button" class="pq-rv-x" id="pq-rv-x" aria-label="${escapeHtml(t("common.close"))}">${icon("x", { size: 18 })}</button>
      </div>
      <div class="pq-rv-stage">
        ${isVideo ? `<video playsinline loop ${v.url ? `src="${escapeHtml(v.url)}"` : ""}></video>` : `<div class="pq-rv-slides">${files.map((f) => `<img data-f="${escapeHtml(f)}" alt="">`).join("")}</div>${files.length > 1 ? `<span class="pq-rv-slide-n">1/${files.length}</span>` : ""}`}
        <button type="button" class="pq-rv-nav is-prev" id="pq-rv-prev" ${i ? "" : "disabled"} aria-label="${escapeHtml(t("pq.prev"))}">${icon("chevronLeft", { size: 22 })}</button>
        <button type="button" class="pq-rv-nav is-next" id="pq-rv-next" aria-label="${escapeHtml(t("pq.skip"))}">${icon("chevronRight", { size: 22 })}</button>
      </div>
      ${c.caption ? `<p class="pq-rv-cap">${escapeHtml(c.caption)}</p>` : ""}
      <div class="pq-rv-sent" id="pq-rv-sent"></div>
      <div class="pq-rv-note" id="pq-rv-note" hidden><input class="input" id="pq-rv-text" placeholder="${escapeHtml(t("post.note.ph"))}"><button type="button" class="btn btn-primary btn-sm" id="pq-rv-send">${t("pq.sendNote")}</button></div>
      <div class="pq-rv-actions" id="pq-rv-actions"></div>`;
    wireVolume(el, media);
    if (!watchesCut(c, v)) qs(".pq-rv-stage", el)?.insertAdjacentHTML("beforeend", `<p class="pq-rv-away">${escapeHtml(elsewhereText(c, v))}</p>`);
    else if (key && outboxInfo().connected && holdsHere(c, v)) {
      if (isVideo) outboxFileURL(key, v.local.file).then((u) => { const m = media(); if (m) { m.src = u; m.play().catch(() => {}); } });
      qsa("img[data-f]", el).forEach((img) => outboxFileURL(key, img.dataset.f).then((u) => { img.src = u; }));
    } else if (v.url) media()?.play().catch(() => {});
    else if (v.drive?.id && isVideo) {
      // A cut in the account's own Drive: fetched into the tab first.
      const stage = qs(".pq-rv-stage", el);
      stage?.classList.add("is-loading");
      const at = i;
      driveVideoURL(v.drive.id, { key: deskDriveKey(c, v) }).then((u) => { const m = media(); if (m && at === i && el.isConnected) { m.src = u; m.play().catch(() => {}); } })
        .catch(() => toast(t("post.loadFailed"), "error"))
        .finally(() => stage?.classList.remove("is-loading"));
    } else if (!isVideo && v.driveFiles?.length) {
      // A Mac-folder photo or carousel away from the Mac: its slides' Drive copy, in order.
      qsa("img[data-f]", el).forEach((img, k) => { const f = v.driveFiles[k]; if (f) driveImageURL(f.id, { key: deskDriveKey(c, v) }).then((u) => { img.src = u; }).catch(() => {}); });
    }
    const strip = qs(".pq-rv-slides", el);
    strip?.addEventListener("scroll", () => { const n = qs(".pq-rv-slide-n", el); if (n) n.textContent = `${Math.round(strip.scrollLeft / strip.clientWidth) + 1}/${files.length}`; }, { passive: true });
    // Tap the video to pause or carry on; a mark says it's paused.
    const m = media();
    if (m) {
      const stage = qs(".pq-rv-stage", el);
      stage.insertAdjacentHTML("beforeend", `<span class="pq-rv-paused" aria-hidden="true">${icon("play", { size: 30 })}</span>`);
      const mark = () => stage.classList.toggle("is-paused", m.paused && !!m.currentSrc);
      ["play", "pause", "loadeddata"].forEach((ev) => m.addEventListener(ev, mark));
      m.addEventListener("click", () => (m.paused ? m.play().catch(() => {}) : m.pause()));
    }
    qs("#pq-rv-x", el).addEventListener("click", close);
    qs("#pq-rv-prev", el).addEventListener("click", () => { if (i) { i--; show(); } });
    qs("#pq-rv-next", el).addEventListener("click", () => { i++; show(); });

    // Notes stay on this cut (owner, 2026-11-02: after a note the video
    // doesn't go back to 0:00 or jump to the next one). Once it has notes,
    // the buttons are "another note" and "next video".
    const notesHere = () => (getContent(c.id)?.posting?.notes || []).filter((n) => n.versionId === v.id && !n.done).sort((a, b) => (a.t ?? -1) - (b.t ?? -1));
    const paintNotes = () => {
      const ns = notesHere();
      qs("#pq-rv-sent", el).innerHTML = ns.map((n) => `<button type="button" class="pq-rv-chip" data-t="${n.t || 0}"><b>${clock(n.t || 0)}</b><span>${escapeHtml(n.text)}</span></button>`).join("");
      qsa(".pq-rv-chip", el).forEach((b) => b.addEventListener("click", () => { const mm = media(); if (mm) mm.currentTime = +b.dataset.t; }));
      qs("#pq-rv-actions", el).innerHTML = ns.length
        ? `<button type="button" class="pq-rv-btn is-rev" id="pq-rv-rev">${icon("edit", { size: 20 })}<span>${t("pq.addNote")}</span></button>
           <button type="button" class="pq-rv-btn is-next" id="pq-rv-go"><span>${t("pq.nextCut")}</span>${icon("chevronRight", { size: 20 })}</button>`
        : `<button type="button" class="pq-rv-btn is-rev" id="pq-rv-rev">${icon("edit", { size: 20 })}<span>${t("post.decide.revise")}</span></button>
           <button type="button" class="pq-rv-btn is-ok" id="pq-rv-ok">${icon("check", { size: 22 })}<span>${t("post.decide.ok")}</span></button>`;
      qs("#pq-rv-ok", el)?.addEventListener("click", () => { toast(approvedToast(versionLabelOf(v), decide(c.id, v.id, "approve"))); i++; show(); });
      qs("#pq-rv-go", el)?.addEventListener("click", () => { i++; show(); });
      qs("#pq-rv-rev", el).addEventListener("click", () => {
        noting = true;
        media()?.pause();
        const row = qs("#pq-rv-note", el);
        row.hidden = false;
        qs("#pq-rv-send", el).textContent = t("post.note.send", { time: clock(now()) });
        qs("#pq-rv-text", el).focus();
      });
    };
    paintNotes();
    const send = () => {
      const text = qs("#pq-rv-text", el).value.trim();
      if (!text) { qs("#pq-rv-text", el).focus(); return; }
      const at = now();
      decide(c.id, v.id, "revise", { t: at, text });
      noting = false;
      qs("#pq-rv-text", el).value = "";
      qs("#pq-rv-note", el).hidden = true;
      paintNotes();
      toast(t("post.note.added", { time: clock(at) }));
    };
    qs("#pq-rv-send", el).addEventListener("click", send);
    qs("#pq-rv-text", el).addEventListener("keydown", (e) => { if (e.key === "Enter") send(); e.stopPropagation(); });
  };

  // Arrows move between cuts; Escape closes (or leaves the note first).
  const onKey = (e) => {
    if (e.key === "Escape") { if (noting) { noting = false; qs("#pq-rv-note", el).hidden = true; } else close(); }
    else if (!noting && (e.key === "ArrowDown" || e.key === "ArrowRight")) { i = Math.min(i + 1, queue.length); show(); }
    else if (!noting && (e.key === "ArrowUp" || e.key === "ArrowLeft") && i) { i--; show(); }
  };
  document.addEventListener("keydown", onKey);
  show();
}
