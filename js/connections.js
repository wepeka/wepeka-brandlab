// Pengaturan → Sambungan (2026-12-30): the other accounts Brandlab works
// with, in the place people look for them. Google Drive is the person's own
// (js/posting.js, the same connection as Creator's button); Instagram and the
// rest of Meta are per brand (js/meta-connect.js), and open only to the
// accounts Meta lets in until its App Review passes: everyone else reads that
// here instead of finding nothing.
import { ensureDrive, driveInfo, connectOwnDrive, disconnectOwnDrive } from "./posting.js";
import { renderMetaPanel } from "./meta-connect.js";
import { canUseOwnMeta } from "./account.js";
import { PLATFORM_ICON } from "./icons.js";
import { qs, escapeHtml } from "./dom.js";
import { t } from "./i18n.js";

const DRIVE_LOGO = `<svg width="20" height="18" viewBox="0 0 87.3 78" aria-hidden="true"><path fill="#0066DA" d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3L27.5 53H0c0 1.55.4 3.1 1.2 4.5z"/><path fill="#00AC47" d="M43.65 25 29.9 1.2c-1.35.8-2.5 1.9-3.3 3.3L1.2 48.5C.4 49.9 0 51.45 0 53h27.5z"/><path fill="#EA4335" d="M73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75L86.1 57.5c.8-1.4 1.2-2.95 1.2-4.5H59.8l5.85 11.5z"/><path fill="#00832D" d="M43.65 25 57.4 1.2C56.05.4 54.5 0 52.9 0H34.4c-1.6 0-3.15.45-4.5 1.2z"/><path fill="#2684FC" d="M59.8 53H27.5L13.75 76.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z"/><path fill="#FFBA00" d="M73.4 26.5 60.7 4.5c-.8-1.4-1.95-2.5-3.3-3.3L43.65 25 59.8 53h27.45c0-1.55-.4-3.1-1.2-4.5z"/></svg>`;

// What the Drive row says and offers. Only a clear "no" from the server reads
// as not connected: a lost connection must not look like a lost Drive.
export function driveRow(d) {
  if (!d.checked) return { text: t("conn.checking"), act: "" };
  if (d.connected) return { text: d.email ? t("conn.drive.on", { email: d.email }) : t("conn.drive.onPlain"), act: "off" };
  if (d.reason === "reconnect") return { text: t("conn.drive.again"), act: "on" };
  if (d.reason === "not-connected") return { text: t("conn.drive.none"), act: "on" };
  return { text: t("conn.drive.unknown"), act: "retry" };
}
const ACT = { on: ["btn-primary", "conn.connect"], off: ["btn-secondary", "meta.disconnect"], retry: ["btn-secondary", "conn.retry"] };

const rowHTML = (logo, name, text, act = "") => `
  <div class="conn-row">
    <span class="conn-logo">${logo}</span>
    <div class="conn-text"><b>${name}</b><small>${escapeHtml(text)}</small></div>
    ${act ? `<button type="button" class="btn ${ACT[act][0]} btn-sm" data-drive="${act}">${t(ACT[act][1])}</button>` : ""}
  </div>`;

export function renderConnections(content) {
  const own = canUseOwnMeta();
  content.innerHTML = `
    <div class="card">
      <h3 style="font-size:16px;margin-bottom:6px;">${t("settings.panel.meta")}</h3>
      <p class="text-muted" style="font-size:13px;margin:0 0 10px;">${t("conn.lead")}</p>
      <div data-drive-row></div>
      ${own ? "" : rowHTML(PLATFORM_ICON.instagram || "", "Instagram", t("conn.ig.closed"))}
    </div>
    ${own ? `<div data-meta style="margin-top:16px;"></div>` : ""}`;
  if (own) renderMetaPanel(qs("[data-meta]", content));

  const slot = qs("[data-drive-row]", content);
  const paint = () => {
    if (!slot.isConnected) return;
    const { text, act } = driveRow(driveInfo());
    slot.innerHTML = rowHTML(DRIVE_LOGO, "Google Drive", text, act);
    qs("[data-drive]", slot)?.addEventListener("click", async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      if (act === "on") {
        // Google sends the person back to the address they left: this panel.
        history.replaceState(null, "", "#/settings/meta");
        await connectOwnDrive();
      } else if (act === "off") await disconnectOwnDrive();
      else await ensureDrive(true);
      paint();
    });
  };
  paint();
  ensureDrive().then(paint);
}
