import { icon } from "./icons.js";
import { listBrands, getBrand, listOverdueAndDueSoon, onChange, isOwnBrand, canDo } from "./store.js";
import { logout, getUserEmail, getUserName, getUserFirstName } from "./auth.js";
import { avatarHTML, escapeHtml, formatDate, getDominantColor, pickTintTextColor, pickTintForeground, pickTintForegroundLight, qs, qsa, openMenu, closeMenu, toast } from "./dom.js";
import { getTheme, toggleTheme } from "./theme.js";
import { getMode, toggleMode, MODE_SWITCH_ENABLED } from "./mode.js";
import { t, getLang } from "./i18n.js";
import { mountNotesFloat, unmountNotesFloat } from "./notes-float.js";
import { mountIdeaSearch, unmountIdeaSearch } from "./idea-search.js";
import { returnTo, clearNavContext } from "./nav-context.js";
import { getCachedAccount, isTrial, isReadOnly, isLifetime, trialDaysLeft, TRIAL_DAYS, accessState } from "./account.js";
import { aiDailyLimit, aiUsageToday, aiQuotaPeriod, aiExtras } from "./ai-usage.js";
import { identityDone, identityGate, identityGateCopy } from "./brand-progress.js";
import { startAnnouncements, onAnnouncements, unreadCount, listAnnouncements, announcementsSeenAt, isAnnouncementAdmin } from "./announcements.js";
import { installTopUpNotice, canTopUp } from "./ai-topup.js";
import { rememberLastBrand } from "./back-link.js";
import { brandTintColor } from "./brand-tint.js";
import { openModal, closeOverlay, confirmDialog } from "./modals.js";
import { waTopbarHTML, wireWaTopbar } from "./community.js";
import { APPS, KOL_APP, MORE } from "./apps.js";
import { moreAppsFor, wireMore } from "./more-menu.js";

// consultant-panel.js (142 KB) drags in ai.js (133 KB) — by far the heaviest
// chunk in the app, and the whole reason the logged-out login/pricing
// screen used to have to wait on it: this file is a static import of
// main.js's own import graph, so anything imported here at the top used to
// load before the very first paint, brand or no brand. Loaded on first use
// instead — the moment a brand route actually mounts the floating panel, or
// someone opens it from the ⋯ menu — and cached after that so it only ever
// costs one fetch per session. Same story for tour.js and guide-videos.js:
// smaller, but neither is needed until someone opens the ⋯ menu, either.
let consultantPanelPromise = null;
function loadConsultantPanel() {
  if (!consultantPanelPromise) consultantPanelPromise = import("./consultant-panel.js");
  return consultantPanelPromise;
}
// Keeps the mountConsultantPanel/unmountConsultantPanel/openConsultantPanel
// call sites below unchanged — they used to be the imported bindings
// themselves; now they're thin wrappers that load-then-call, in order (each
// call chains off the same cached promise, so a mount immediately followed
// by an unmount on the next route still lands in the right order once the
// module resolves).
function mountConsultantPanel(brandId) {
  loadConsultantPanel().then((m) => m.mountConsultantPanel(brandId)).catch((e) => console.warn("[consultant panel] unavailable", e));
}
function unmountConsultantPanel() {
  if (!consultantPanelPromise) return; // never loaded — nothing mounted, nothing to tear down
  consultantPanelPromise.then((m) => m.unmountConsultantPanel()).catch(() => {});
}
function openConsultantPanel(opts) {
  loadConsultantPanel().then((m) => m.openConsultantPanel(opts)).catch((e) => console.warn("[consultant panel] unavailable", e));
}

function startOnboardingTour() {
  import("./tour.js").then((m) => m.startOnboardingTour()).catch((e) => console.warn("[tour] unavailable", e));
}

// Avoid re-sampling the same logo's color every navigation — it's not
// going to change until the avatar itself does.
const tintCache = new Map();
async function applyBrandTint(brand) {
  // The Brand Book's primary colour wins once it's set, then the colour
  // picked for the brand (Edit Brand → Brand Color) — js/brand-tint.js.
  // Both are instant (no image sampling). Falls back to auto-sampling the
  // logo's dominant color only when neither exists yet.
  const picked = brandTintColor(brand);
  const source = picked || brand?.avatar;
  if (!source) {
    document.body.classList.remove("has-brand-tint");
    document.body.style.removeProperty("--brand-tint");
    document.body.style.removeProperty("--brand-tint-text");
    document.body.style.removeProperty("--brand-tint-fg");
    document.body.style.removeProperty("--brand-tint-fg-light");
    return;
  }
  try {
    const cacheKey = brand.id + ":" + source;
    let tint = tintCache.get(cacheKey);
    if (!tint) {
      const color = picked || (await getDominantColor(brand.avatar));
      tint = { color, text: pickTintTextColor(color), fg: pickTintForeground(color), fgLight: pickTintForegroundLight(color) };
      tintCache.set(cacheKey, tint);
    }
    document.body.style.setProperty("--brand-tint", tint.color);
    document.body.style.setProperty("--brand-tint-text", tint.text);
    document.body.style.setProperty("--brand-tint-fg", tint.fg);
    document.body.style.setProperty("--brand-tint-fg-light", tint.fgLight);
    document.body.classList.add("has-brand-tint");
  } catch {
    document.body.classList.remove("has-brand-tint");
    document.body.style.removeProperty("--brand-tint");
    document.body.style.removeProperty("--brand-tint-text");
    document.body.style.removeProperty("--brand-tint-fg");
    document.body.style.removeProperty("--brand-tint-fg-light");
  }
}

// Changing the Brand Book's primary colour (or the brand colour) re-tints
// the app straight away, without waiting for the next full shell render.
// One subscription for the whole session; it follows whichever brand the
// shell was last wired for.
let tintBrandId = null;
let tintWatching = false;
function watchBrandTint(brandId) {
  tintBrandId = brandId || null;
  if (tintWatching) return;
  tintWatching = true;
  let last = null;
  onChange(() => {
    const b = tintBrandId ? getBrand(tintBrandId) : null;
    const now = b ? brandTintColor(b) || b.avatar || "" : "";
    if (now === last) return;
    last = now;
    if (b) applyBrandTint(b);
  });
}

// Pemula's lock on Tujuan opens the moment the identity is done — not at the
// next page change. The Brand Book moves between its sections without a
// route change (replaceState), so the tab used to keep its padlock after
// colours & fonts were saved, and a tap on it did nothing at all: the gate
// had nothing left to explain. One subscription per session, like the tint
// above; it follows whichever brand the shell was last wired for.
let gateBrandId = null;
let gateWatching = false;
function unlockTabsIfDone(brandId) {
  const locked = qsa("[data-locked-tab]");
  if (!locked.length) return false;
  const brand = brandId ? getBrand(brandId) : null;
  if (!brand || !identityDone(brand)) return false;
  locked.forEach((a) => {
    const tab = TABS.find((x) => x.key === a.dataset.tabKey);
    if (!tab) return;
    const label = t(tab.labelKey);
    a.classList.remove("is-locked");
    a.classList.add("is-just-unlocked");
    a.removeAttribute("data-locked-tab");
    a.setAttribute("href", tab.path(brand.id));
    a.setAttribute("title", label);
    a.innerHTML = `${icon(tab.icon, { size: 16 })}<span class="tab-label">${label}</span>`;
  });
  return true;
}
function watchIdentityGate(brandId) {
  gateBrandId = brandId || null;
  if (gateWatching) return;
  gateWatching = true;
  onChange(() => unlockTabsIfDone(gateBrandId));
}

// The only place the shell reads the experience mode. Everything else in
// this file is identical for Pemula and Pro.
const MODE_CONFIG = {
  guided: { bell: false, lockTabs: true },
  advanced: { bell: true, lockTabs: false },
};
const modeConfig = () => MODE_CONFIG[getMode()] || MODE_CONFIG.guided;

// One tab row for both modes: Beranda, then the five apps (js/apps.js —
// the same list the Beranda launcher shows as big icons, so a tab and its
// icon always carry the same name, symbol and colour). `matches` = which
// route views light a tab up (Brand DNA / Brand Book live under My Brand; the
// Sales Tracker and goal roadmap under My Goals; Copy Studio is a sub-tab of
// Create). The chat's own page (#/brand/:id/chat) belongs to no tab.
// Pemula keeps My Goals locked until the identity is done (`gated`).
const TABS = [
  { key: "home", labelKey: "nav.home", icon: "grid", path: (id) => `#/brand/${id}`, tour: "tab-home", matches: ["home"] },
  ...APPS.filter((a) => a.tab !== false).map((a) => ({ key: a.key, module: a.module, labelKey: a.labelKey, icon: a.icon, color: a.color, color2: a.color2, path: a.path, tour: a.tour, matches: a.matches, gated: !!a.gated })),
];
// Every tab a row can have, to find one again by its key.
const ALL_TABS = [...TABS, KOL_APP, MORE];
// This person's row on this brand. With KOL (Wepeka's own team, js/kol.js)
// Board's place becomes More; everyone else's row is exactly TABS.
function tabsFor(brand) {
  const row = TABS.filter((tab) => !tab.module || canDo(brand, tab.module, "view"));
  const more = moreAppsFor(brand.id);
  if (!more.includes(KOL_APP)) return row;
  return [...row.filter((tab) => tab.key !== "papan"), more.length > 1 ? MORE : KOL_APP];
}

function notifRowHTML({ content, brand }, tone) {
  return `
    <button type="button" class="notif-row" data-go="${brand.id}/content/creator/${content.id}">
      ${avatarHTML(brand, "width:26px;height:26px;border-radius:7px;font-size:11px;flex:none;")}
      <div class="ti">
        <div class="t">${escapeHtml(content.title || t("common.untitled"))}</div>
        <div class="m">${escapeHtml(brand.name)} · <span class="notif-${tone}">${formatDate(content.scheduleDate)}</span></div>
      </div>
    </button>
  `;
}

function notifPanelHTML({ overdue, dueToday, dueSoon }) {
  if (!overdue.length && !dueToday.length && !dueSoon.length) {
    return `<div class="notif-empty">${icon("check", { size: 15 })}${t("notif.allCaughtUp")}</div>`;
  }
  const section = (label, items, tone) =>
    items.length
      ? `<div class="notif-section-head">${label}</div>${items.map((x) => notifRowHTML(x, tone)).join("")}`
      : "";
  return `
    ${section(t("notif.overdue"), overdue, "overdue")}
    ${section(t("notif.dueToday"), dueToday, "today")}
    ${section(t("notif.dueSoon"), dueSoon, "soon")}
  `;
}

// Kerja Tim, Docs-style: person+ next to "Update" opens "Bagikan" for the
// open brand (js/views/team-panel.js openShareDialog) — the owner invites
// and switches access; a teammate sees who's there. Outside a brand it's
// for owners with a plan (they pick the brand in the dialog).
function shareBtnHTML(brand) {
  const ownPlan = ["paid", "trial"].includes(accessState(getCachedAccount()));
  const show = brand ? (!isOwnBrand(brand) || ownPlan) : ownPlan && listBrands().some(isOwnBrand);
  if (!show) return "";
  return `<button class="icon-btn share-btn" id="share-btn" data-tour="share" title="${t("share.topbar")}" aria-label="${t("share.topbar")}">${icon("userPlus", { size: 18 })}</button>`;
}

// "Update" — one button for both what used to be two (2026-10-22, owner's
// ask): the Wepeka team's announcements (js/views/announcements.js) and,
// in Pro, the content reminders the bell held (overdue / today / soon).
// Its number is unread announcements + overdue pieces; it opens a panel
// with the newest announcements ("Lihat semua" → the Pengumuman page) and
// the reminders under them.
const remindersOn = () => modeConfig().bell;
function updatesCount() {
  return unreadCount() + (remindersOn() ? listOverdueAndDueSoon().overdue.length : 0);
}
function updatesBtnHTML(active) {
  const n = updatesCount();
  const overdue = remindersOn() && listOverdueAndDueSoon().overdue.length > 0;
  return `<button type="button" class="icon-btn updates-btn ${active === "announcements" ? "is-active" : ""} ${overdue ? "has-overdue" : ""}" id="updates-btn" data-tour="updates" title="${t("ann.topbarTitle")}" aria-label="${t("ann.topbarTitle")}" aria-haspopup="menu" aria-expanded="false">
      ${icon("bell", { size: 17 })}<span class="updates-label">${t("ann.topbar")}</span>
      <span class="notif-badge updates-badge" ${n ? "" : "hidden"}>${n > 9 ? "9+" : n || ""}</span>
    </button>`;
}
function updatesPanelHTML() {
  const seen = announcementsSeenAt();
  const recent = listAnnouncements().slice(0, 3);
  const date = (ms) => (ms ? new Date(ms).toLocaleDateString(getLang() === "en" ? "en-GB" : "id-ID", { day: "numeric", month: "short" }) : "");
  return `
    <div class="notif-section-head notif-head-row"><span>${t("ann.panel.title")}</span><a href="#/updates" data-updates-all>${t("ann.panel.seeAll")}</a></div>
    ${recent.length ? recent.map((a) => `
      <button type="button" class="notif-row ${(a.createdAt || 0) > seen ? "is-new" : ""}" data-updates-all>
        <span class="notif-ann-icon">${icon("megaphone", { size: 14 })}</span>
        <div class="ti">
          <div class="t">${escapeHtml(a.title || t("ann.topbar"))}</div>
          <div class="m">${escapeHtml(date(a.createdAt))}${(a.createdAt || 0) > seen ? ` · <b class="notif-new">${t("ann.panel.new")}</b>` : ""}</div>
        </div>
      </button>`).join("") : `<div class="notif-empty notif-empty-sm">${t("ann.panel.none")}</div>`}
    ${remindersOn() ? `<div class="notif-divider"></div><div class="notif-section-head">${t("ann.panel.reminders")}</div>${notifPanelHTML(listOverdueAndDueSoon())}` : ""}`;
}

// One listener for the whole session: keeps the badge current, and says
// "Update baru: …" once when a post lands while the app is open.
let annWired = false;
const annToasted = new Set();
const sessionStart = Date.now();
function wireAnnouncements() {
  startAnnouncements();
  if (annWired) return;
  annWired = true;
  onAnnouncements(() => {
    const n = updatesCount();
    const badge = qs("#updates-btn .updates-badge");
    if (badge) { badge.hidden = !n; badge.textContent = n > 9 ? "9+" : n ? String(n) : ""; }
    const dot = qs("#app-menu-btn .app-menu-badge");
    if (dot) dot.hidden = !n;
    if (location.hash.startsWith("#/updates") || isAnnouncementAdmin()) return;
    const seen = announcementsSeenAt();
    listAnnouncements()
      .filter((a) => (a.createdAt || 0) > Math.max(seen, sessionStart) && !annToasted.has(a.id))
      .slice(0, 1)
      .forEach((a) => { annToasted.add(a.id); toast(t("ann.toast", { title: a.title || "" })); });
  });
}

export function shellHTML({ brandId, active }) {
  const brand = brandId ? getBrand(brandId) : null;

  // Pemula: Campaign stays visible but locked until the brand identity is
  // done — the tab is a promise of what comes next, the lock says why it
  // isn't open yet. Konten is open from the start.
  const lock = brand && modeConfig().lockTabs && !identityDone(brand);
  const tabsHTML = brand
    ? tabsFor(brand).map((tab) => {
        const locked = lock && tab.gated;
        const label = t(tab.labelKey);
        const on = tab.matches.includes(active);
        if (tab === MORE) return `<button type="button" class="tab ${on ? "active" : ""}" ${on ? `aria-current="page"` : ""} title="${escapeHtml(t("app.more.open"))}" aria-haspopup="menu" aria-expanded="false" data-more data-tour="${tab.tour}" data-tab-key="${tab.key}" style="--app:${tab.color};--app2:${tab.color2}">${icon(tab.icon, { size: 16 })}<span class="tab-label">${label}</span></button>`;
        return `<a class="tab ${tab.matches.includes(active) ? "active" : ""} ${locked ? "is-locked" : ""}" ${tab.matches.includes(active) ? `aria-current="page"` : ""} href="${locked ? "#" : tab.path(brand.id)}" title="${escapeHtml(locked ? t("nav.locked") : label)}" aria-label="${escapeHtml(label)}" ${locked ? `data-locked-tab` : ""} data-tour="${tab.tour}" data-tab-key="${tab.key}"${tab.color ? ` style="--app:${tab.color};--app2:${tab.color2 || tab.color}"` : ""}>${icon(locked ? "lock" : tab.icon, { size: 16 })}<span class="tab-label">${label}</span></a>`;
      }).join("")
    : "";

  const brandSwitchHTML = brand
    ? `<button class="brand-switch" id="brand-switch-btn" data-tour="brand-switch" aria-haspopup="menu" aria-expanded="false">
         ${avatarHTML(brand)}
         <span>${escapeHtml(brand.name)}</span>
         ${icon("chevronDown", { size: 14 })}
       </button>`
    : "";

  return `
    <header class="topbar">
      <a class="brand-mark" href="#/" title="${t("nav.allBrands")}">
        <span class="brand-logo" role="img" aria-label="Wepeka"></span>
        <span class="brand-mark-divider"></span>
        Brandlab
      </a>
      ${brand ? `<div class="topbar-sep"></div>${brandSwitchHTML}` : ""}
      ${brand ? `<nav class="tabs" aria-label="${t("nav.main")}">${tabsHTML}</nav>` : ""}
      <div class="topbar-right">
        ${planBadgeHTML()}
        ${shareBtnHTML(brand)}
        ${updatesBtnHTML(active)}
        ${waTopbarHTML()}
        <button class="icon-btn account-btn" id="app-menu-btn" title="${t("topbar.account")}" aria-label="${t("topbar.account")}" aria-haspopup="menu" aria-expanded="false" data-tour="settings">${accountInitialHTML()}<span class="notif-badge app-menu-badge" ${unreadCount() ? "" : "hidden"}></span></button>
      </div>
    </header>
    ${brand ? `<nav class="bottom-nav" aria-label="${t("nav.main")}">${tabsHTML}</nav>` : ""}
    ${returnChipHTML()}
    <main class="view view-enter view-${active} ${active === "content-os" || active === "papan" ? "wide" : ""}" id="view-root"></main>
  `;
}

// Route changed but the shell stayed (same brand, same mode — see
// main.js renderRoute): re-point the active tab and refresh the
// "← Kembali ke ..." chip without touching the rest of the topbar.
export function updateShellForRoute({ active }) {
  const moveTabs = () => qsa(".topbar .tabs .tab, .bottom-nav .tab").forEach((a) => {
    const tab = ALL_TABS.find((x) => x.key === a.dataset.tabKey);
    const on = !!tab?.matches.includes(active);
    a.classList.toggle("active", on);
    if (on) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  // The coloured pill slides from the old tab to the new one instead of
  // jumping (css: view-transition-name on .tab.active). Browsers without
  // View Transitions, or with reduced motion, just switch.
  const tabChanges = qsa(".topbar .tabs .tab, .bottom-nav .tab").some((a) => a.classList.contains("active") !== !!ALL_TABS.find((x) => x.key === a.dataset.tabKey)?.matches.includes(active));
  if (tabChanges && typeof document.startViewTransition === "function" && document.visibilityState === "visible" && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    // A transition that never gets a frame (tab hidden mid-way) must not
    // leave the old tab lit: the switch happens anyway after 400ms.
    let moved = false;
    const once = () => { if (!moved) { moved = true; moveTabs(); } };
    try {
      // A skipped transition (another navigation, the tab hidden) rejects
      // these promises; that's expected, not an error worth logging.
      const vt = document.startViewTransition(once);
      [vt?.ready, vt?.finished, vt?.updateCallbackDone].forEach((p) => p?.catch?.(() => {}));
    } catch { once(); }
    setTimeout(once, 400);
  } else moveTabs();
  const oldChip = qs(".nav-return");
  const html = returnChipHTML();
  if (oldChip) oldChip.remove();
  if (html) {
    qs(".topbar")?.insertAdjacentHTML("afterend", html);
    qs("#nav-return-btn")?.addEventListener("click", () => {
      const r = returnTo();
      clearNavContext();
      if (r) location.hash = r.hash;
    });
  }
}

// Plan status in the topbar, only when there's a decision to make: a
// running trial (days left) or a read-only account (ended trial / lapsed
// plan). Paid and lifetime accounts see nothing here — the plan is in
// Settings → Akun.
function planBadgeHTML() {
  const account = getCachedAccount();
  if (!account) return "";
  const readOnly = isReadOnly(account);
  const trial = isTrial(account);
  if (!readOnly && !trial) return "";
  const label = readOnly
    ? t(trial ? "app.plan.trialEnded" : "app.plan.readonly")
    : t("app.plan.trialShort", { days: trialDaysLeft(account) });
  return `<a class="plan-badge ${readOnly ? "is-readonly" : ""}" href="#/pricing" title="${t("app.plan.badgeTitle")}">
    ${icon("arrowUp", { size: 13 })}<span>${label}</span><strong>${t("app.plan.upgrade")}</strong>
  </a>`;
}

// The account button's face: the first letter of the person's own name, the
// way Gmail and Drive do it. No name or email yet: the dots it used to be.
const accountInitialHTML = () => {
  const letter = [...getUserFirstName()][0];
  return letter ? `<span class="account-initial" aria-hidden="true">${escapeHtml(letter.toUpperCase())}</span>` : icon("dots", { size: 18 });
};

// Daily AI meter — one row inside the account menu, so people see how much of
// today's quota is used before they hit the wall mid-task.
function aiUsageRowHTML() {
  const used = aiUsageToday();
  const limit = aiDailyLimit();
  if (limit === Infinity) return `${icon("bot", { size: 15 })}<span>AI · ${used}</span>`;
  const pct = Math.min(100, Math.round((used / limit) * 100));
  const tone = pct >= 100 ? "is-out" : pct >= 80 ? "is-low" : "";
  return `${icon("bot", { size: 15 })}<span>AI · ${used}/${limit}</span><span class="ai-usage-bar ${tone}"><span style="width:${pct}%"></span></span>`;
}

// AI Sepuasnya / top-up balance under the plan's meter, when there is any.
function extrasLineHTML() {
  const x = aiExtras();
  const parts = [];
  if (x.unlimited) parts.push(t("ai.offer.balanceUnlimited", { date: new Date(x.unlimitedUntil).toLocaleDateString(getLang() === "en" ? "en-GB" : "id-ID", { day: "numeric", month: "long" }) }));
  if (x.credits) parts.push(t("ai.offer.balanceCredits", { n: x.credits.toLocaleString(getLang() === "en" ? "en-US" : "id-ID") }));
  return parts.length ? `<p class="help-popover-body"><b>${parts.join(" · ")}</b></p>` : "";
}

function aiUsagePopoverHTML() {
  const used = aiUsageToday();
  const limit = aiDailyLimit();
  const left = limit === Infinity ? null : Math.max(0, limit - used);
  // Founder lifetime plans are capped per month, the trial is one pool for
  // the whole trial (TRIAL_DAYS), everything else is per day.
  const period = aiQuotaPeriod();
  const m = period === "month" ? "Month" : period === "total" ? "Total" : "";
  return `
    <div class="help-popover-title">${t(`app.aiUsage.title${m}`)}</div>
    <p class="help-popover-body">${limit === Infinity ? t("app.aiUsage.unlimited", { used }) : left ? t(`app.aiUsage.left${m}`, { used, limit, left, days: TRIAL_DAYS }) : t(`app.aiUsage.out${m}`, { used, limit })}</p>
    <p class="help-popover-body">${t(`app.aiUsage.explain${m}`, { days: TRIAL_DAYS })}</p>
    ${extrasLineHTML()}
    ${limit === Infinity ? "" : `<button type="button" class="btn ${left ? "btn-secondary" : "btn-primary"} btn-sm btn-block" data-ai-topup style="margin-top:10px;">${icon(canTopUp() ? "plus" : "arrowUp", { size: 13 })}${t(canTopUp() ? "ai.topup.button" : "ai.topup.upgradeButton")}</button>`}
  `;
}

// The account menu (the initial top right, until 2026-12-30 a ⋯): the
// account and settings first, then help, then the rest. Everything that used
// to be its own topbar button is here (mode,
// theme, AI meter, settings, logout). Copy Studio lives under Konten and the
// Sales Tracker under Tujuan — neither is listed here.
// On phones the topbar is one row (brand switcher + this), so the trial badge
// and "Update" live at the top of this menu there (.menu-mobile-only). Help
// that isn't about the page on screen (ask the AI, every guide video, website
// tour) is here too — the page's own help is its "Panduan" pill.
function appMenuHTML(brandId, hasVideos) {
  const mode = getMode();
  const other = mode === "guided" ? "advanced" : "guided";
  const account = getCachedAccount();
  const unread = unreadCount();
  const trialRow = account && (isTrial(account) || isReadOnly(account))
    ? `<button type="button" class="menu-mobile-only" data-go="#/pricing">${icon("arrowUp", { size: 15 })}${isReadOnly(account) ? t(isTrial(account) ? "app.plan.trialEnded" : "app.plan.readonly") : t("app.plan.trialShort", { days: trialDaysLeft(account) })} · ${t("app.plan.upgrade")}</button>`
    : "";
  const name = getUserName();
  const email = getUserEmail();
  return `
    ${email ? `<div class="menu-account">${name ? `<b>${escapeHtml(name)}</b>` : ""}<span>${escapeHtml(email)}</span></div><div class="menu-divider"></div>` : ""}
    <button type="button" data-go="#/settings">${icon("gear", { size: 15 })}${t("topbar.settings")}</button>
    <button type="button" data-go="#/settings/meta">${icon("cloud", { size: 15 })}${t("topbar.connections")}</button>
    ${trialRow}
    <button type="button" class="menu-mobile-only" data-go="#/updates">${icon("megaphone", { size: 15 })}${t("ann.topbar")}${unread ? `<span class="menu-count">${unread > 9 ? "9+" : unread}</span>` : ""}</button>
    <div class="menu-divider"></div>
    ${brandId ? `<button type="button" data-act="consultant">${icon("chat", { size: 15 })}${t("help.askAi")}</button>` : ""}
    ${hasVideos ? `<button type="button" data-act="videos">${icon("play", { size: 15 })}${t("guide.library.menu")}</button>` : ""}
    <button type="button" data-act="tour">${icon("target", { size: 15 })}${t("help.tour")}</button>
    <button type="button" data-act="report">${icon("flag", { size: 15 })}${t("lapor.menu")}</button>
    <div class="menu-divider"></div>
    <button type="button" data-act="community">${icon("users", { size: 15 })}${t("community.menu")}</button>
    <button type="button" data-go="#/billboard">${icon("megaphone", { size: 15 })}${t("bb.menu")}</button>
    <button type="button" data-act="founder-circle">${icon("sparkle", { size: 15 })}${t("circle.menu")}</button>
    ${MODE_SWITCH_ENABLED ? `<button type="button" data-act="mode">${icon(other === "guided" ? "target" : "sparkle", { size: 15 })}${t("menu.modeSwitch", { current: t(`mode.${mode}.name`), other: t(`mode.${other}.name`) })}</button>` : ""}
    <button type="button" data-act="theme">${icon(getTheme() === "light" ? "moon" : "sun", { size: 15 })}${t("topbar.toggleTheme")}</button>
    <button type="button" class="menu-ai-row" data-act="ai">${aiUsageRowHTML()}</button>
    <div class="menu-divider"></div>
    <button type="button" data-act="logout">${icon("logout", { size: 15 })}${t("topbar.logout")}</button>
  `;
}

// "← Kembali ke Campaign X" while a cross-feature trip (js/nav-context.js)
// is in progress — the way back after "Buka di Creator" from a campaign.
function returnChipHTML() {
  const r = returnTo();
  return r ? `<div class="nav-return"><button type="button" id="nav-return-btn">${icon("chevronLeft", { size: 13 })}${escapeHtml(r.label ? t("common.backTo", { label: r.label }) : t("common.back"))}</button></div>` : "";
}

function menuBelow(btn, { className = "", width = 240 } = {}) {
  const rect = btn.getBoundingClientRect();
  return openMenu(btn, { className, top: rect.bottom + 8, left: Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8)) });
}

// Pemula ⇄ Pro used to switch silently: the page just looked different.
// Right after the switch, one small sheet says what changed and that the
// data is the same.
function showModeSwitched(mode) {
  const points = [1, 2, 3].map((i) => `<li>${escapeHtml(t(`mode.switched.${mode}.${i}`, { campaign: "campaign", funnel: "TOFU/MOFU/BOFU" }))}</li>`).join("");
  const overlay = openModal({
    title: t(`mode.switched.title.${mode}`),
    bodyHTML: `
      <ul class="mode-switched-list">${points}</ul>
      <p class="text-muted" style="margin:12px 0 0;font-size:13px;">${escapeHtml(t("mode.switched.same"))}</p>
    `,
    footHTML: `<button class="btn btn-primary" data-ok>${t("mode.switched.ok")}</button>`,
  });
  overlay.querySelector("[data-ok]").addEventListener("click", () => closeOverlay(overlay));
}

// Offline: a slim banner across the top while the connection is gone, so
// an edit that hasn't reached the cloud yet doesn't look lost or broken —
// Firestore keeps the writes and sends them when the connection is back.
let offlineWired = false;
function wireOfflineBanner() {
  if (offlineWired) return;
  offlineWired = true;
  const show = () => {
    if (document.getElementById("offline-banner")) return;
    const el = document.createElement("div");
    el.id = "offline-banner";
    el.className = "offline-banner";
    el.setAttribute("role", "status");
    el.innerHTML = `${icon("info", { size: 15 })}<span>${escapeHtml(t("app.offline"))}</span>`;
    document.body.appendChild(el);
    // The page (and the sticky header) move down by the banner's height.
    document.body.style.setProperty("--offline-h", `${el.offsetHeight}px`);
    document.body.classList.add("is-offline");
  };
  const hide = () => {
    const el = document.getElementById("offline-banner");
    if (!el) return;
    el.remove();
    document.body.classList.remove("is-offline");
    document.body.style.removeProperty("--offline-h");
    toast(t("app.backOnline"));
  };
  window.addEventListener("offline", show);
  window.addEventListener("online", hide);
  if (navigator.onLine === false) show();
}

// Pemula's locked Tujuan (the tab, and its step on Beranda): says exactly
// what's still missing — Brand DNA, Warna, Font — and offers a button
// straight to the first missing piece, instead of a toast with no way there.
// Read fresh on click: the shell isn't repainted when only half the gate
// changes (main.js keys it on identityDone).
export async function explainIdentityGate(brandId) {
  const brand = getBrand(brandId);
  const gate = brand ? identityGate(brand) : null;
  const copy = identityGateCopy(gate, t);
  if (!copy) {
    if (!gate?.done) toast(t("home.next.lockedToast"));
    return;
  }
  const go = await confirmDialog({ title: t("gate.title"), message: escapeHtml(copy.message), confirmLabel: escapeHtml(copy.action), cancelLabel: t("gate.later") });
  if (go && gate.href) location.hash = gate.href;
}

export function wireShell({ brandId }) {
  wireAnnouncements();
  wireOfflineBanner();
  rememberLastBrand(brandId);
  installTopUpNotice();
  qs("#nav-return-btn")?.addEventListener("click", () => {
    const r = returnTo();
    clearNavContext();
    if (r) location.hash = r.hash;
  });

  applyBrandTint(brandId ? getBrand(brandId) : null);
  watchBrandTint(brandId);

  watchIdentityGate(brandId);
  qsa("[data-locked-tab]").forEach((a) =>
    a.addEventListener("click", (e) => {
      // Unlocked in place since this shell was built: an ordinary link now.
      if (!a.hasAttribute("data-locked-tab")) return;
      e.preventDefault();
      // Done, but no store change has reached the tab yet: open it rather
      // than explain a gate that has nothing left on it.
      if (unlockTabsIfDone(brandId)) { location.hash = a.getAttribute("href"); return; }
      explainIdentityGate(brandId);
    })
  );

  qsa(".topbar .tabs, .bottom-nav").forEach((row) => wireMore(row, brandId));

  wireWaTopbar();
  if (brandId) mountConsultantPanel(brandId);
  else unmountConsultantPanel();
  if (brandId) mountNotesFloat(brandId);
  else unmountNotesFloat();
  if (brandId) mountIdeaSearch(brandId);
  else unmountIdeaSearch();

  const menuBtn = qs("#app-menu-btn");
  menuBtn?.addEventListener("click", async (e) => {
    e.stopPropagation();
    // guide-videos.js is only needed to decide whether "Video panduan"
    // belongs in this menu (any video published) and to open that list —
    // loaded here, on first ⋯ click, instead of statically at boot. Cached
    // after the first click, same as consultant-panel.js/tour.js above. A
    // first click can land before the published list has arrived: wait for
    // it a moment rather than leave the row out.
    const { libraryVideoKeys, openVideoLibrary, guideVideosReady } = await import("./guide-videos.js");
    await Promise.race([guideVideosReady, new Promise((r) => setTimeout(r, 800))]);
    if (menuBtn !== qs("#app-menu-btn")) return; // shell rebuilt while this awaited
    const menu = menuBelow(menuBtn, { className: "app-menu", width: 250 });
    if (!menu) return;
    menu.innerHTML = appMenuHTML(brandId, libraryVideoKeys().length > 0);
    menu.addEventListener("click", async (ev) => {
      const go = ev.target.closest("[data-go]");
      if (go) {
        location.hash = go.dataset.go;
        closeMenu();
        return;
      }
      const target = ev.target.closest("[data-act]");
      if (!target) return;
      const act = target.dataset.act;
      closeMenu();
      if (act === "mode") showModeSwitched(toggleMode());
      else if (act === "consultant") openConsultantPanel();
      else if (act === "videos") openVideoLibrary();
      else if (act === "tour") startOnboardingTour();
      else if (act === "community") import("./community.js").then((m) => m.openCommunityModal()).catch((e) => console.warn("[community] unavailable", e));
      // A Lifetime account's circle is the Update page's "Sesi Founder" tab;
      // anyone else gets the sheet saying what's in it.
      else if (act === "founder-circle" && isLifetime(getCachedAccount())) location.hash = "#/updates/sesi";
      else if (act === "founder-circle") import("./founder-circle.js").then((m) => m.openFounderCircle()).catch((e) => console.warn("[founder-circle] unavailable", e));
      else if (act === "report") import("./report-problem.js").then((m) => m.openReportProblem()).catch((e) => console.warn("[report] unavailable", e));
      else if (act === "theme") toggleTheme();
      else if (act === "ai") {
        const pop = menuBelow(menuBtn, { className: "help-popover", width: 280 });
        if (pop) pop.innerHTML = aiUsagePopoverHTML();
      } else if (act === "logout") {
        await logout();
        location.hash = "";
        location.reload();
      }
    });
  });

  qs("#share-btn")?.addEventListener("click", () => {
    import("./views/team-panel.js").then((m) => m.openShareDialog({ brandId: brandId || null })).catch((e) => console.warn("[share] unavailable", e));
  });

  const updatesBtn = qs("#updates-btn");
  updatesBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    const panel = menuBelow(updatesBtn, { className: "notif-panel", width: 380 });
    if (!panel) return;
    panel.innerHTML = updatesPanelHTML();
    panel.addEventListener("click", (ev) => {
      if (ev.target.closest("[data-updates-all]")) {
        ev.preventDefault();
        location.hash = "#/updates";
        closeMenu();
        return;
      }
      const target = ev.target.closest("[data-go]");
      if (!target) return;
      location.hash = `#/brand/${target.dataset.go}`;
      closeMenu();
    });
  });

  const btn = qs("#brand-switch-btn");
  if (!btn) return;
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    const rect = btn.getBoundingClientRect();
    const menu = openMenu(btn, { top: rect.bottom + 8, left: rect.left });
    if (!menu) return;
    const others = listBrands().filter((b) => b.id !== brandId);
    const item = (b) => `<button data-go="${escapeHtml(b.id)}">${avatarHTML(b, "width:18px;height:18px;border-radius:5px;font-size:9px;flex:none;")}${escapeHtml(b.name)}</button>`;
    // Kerja Tim: brands shared with this account, one group per owner.
    const owners = new Map();
    others.filter((b) => !isOwnBrand(b)).forEach((b) => {
      if (!owners.has(b.ownerId)) owners.set(b.ownerId, { name: b.ownerName || "", brands: [] });
      owners.get(b.ownerId).brands.push(b);
    });
    const label = (text) => `<div class="text-faint" style="font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;padding:8px 12px 4px;">${escapeHtml(text)}</div>`;
    menu.innerHTML = `
      ${others.filter(isOwnBrand).map(item).join("")}
      ${[...owners.values()].map((o) => `<div class="menu-divider"></div>${label(t("team.sharedBy", { name: o.name || "—" }))}${o.brands.map(item).join("")}`).join("")}
      ${others.length ? '<div class="menu-divider"></div>' : ""}
      <button data-go="all">${icon("grid", { size: 15 })}${t("nav.allBrands")}</button>
    `;
    menu.addEventListener("click", (ev) => {
      const target = ev.target.closest("[data-go]");
      if (!target) return;
      const id = target.dataset.go;
      location.hash = id === "all" ? "#/" : `#/brand/${id}`;
      closeMenu();
    });
  });
}
