// The client's folder by its link, on screen (owner, 2026-12-28; the server
// side is api/_clientFolder.js). A client who won't connect their Google
// Drive makes one folder, shares it as "Anyone with the link · Editor" and
// sends the link; Wepeka pastes it here, once per brand. Everything sent to
// that client then lands in it: the cuts and the shoot's raw clips.
// Since 2026-12-30 the client pastes it themselves, on top of their own list
// in Creator (owner: "dia itu nggak tahu linknya harus ditempel di mana").
//
// The same box shows wherever sending stops for want of a Drive: the
// Footage box (js/footage.js), the Client block of a cut (js/posting.js) and
// the Client menu of the Antrean (js/views/posting-queue.js).
import { auth } from "./firebase.js";
import { getBrand, isClientMember } from "./store.js";
import { isAdmin } from "./account.js";
import { confirmDialog } from "./modals.js";
import { icon } from "./icons.js";
import { qsa, toast, escapeHtml } from "./dom.js";
import { t } from "./i18n.js";

// Folder links, never on Quatro's brands: children are on camera
// (api/_footage.js has the same two lines).
export const NO_LINK_BRANDS = ["20f14022-4a6b-41b3-8942-34fdd052af24", "831a9c89-6037-4837-8757-1afdc09a2a01"];
export const linkAllowed = (brand) => !!brand && !NO_LINK_BRANDS.includes(brand.id) && !/quatro/i.test(brand.name || "");
const hasClient = (brand) => Object.values(brand?.members || {}).some((m) => m?.klien && !m.disabled);

// The folder in use, or null: on one of Wepeka's brands, while it has a client.
export const clientFolderOf = (brand) => (brand?.clientFolder?.id && isAdmin(brand.ownerId) && linkAllowed(brand) && hasClient(brand) ? brand.clientFolder : null);
export const folderURL = (cf) => `https://drive.google.com/drive/folders/${encodeURIComponent(cf.id)}`;

// What this tab knows per brand: the text typed, busy, the last error.
const STATE = new Map();
const stateOf = (id) => { if (!STATE.has(id)) STATE.set(id, { value: "", busy: false, error: "" }); return STATE.get(id); };
const ERRORS = {
  "link-bad": "ft.link.err.bad", "link-file": "ft.link.err.file", "link-private": "cf.err.private", "link-view": "cf.err.view", "link-company": "cf.err.company",
  "link-setup": "ft.link.err.setup", "link-off": "cf.err.off", google: "ft.link.err.google", "own-off": "cf.err.ownOff", "own-full": "cf.err.ownFull", "drive-on": "cf.err.driveOn", "not-team": "ft.err.notTeam",
};
// The same, said to the client who pastes it themselves.
const ERRORS_CLIENT = { ...ERRORS, "link-private": "cf.cl.err.private", "link-view": "cf.cl.err.view", "link-company": "cf.cl.err.company", "own-off": "cf.cl.err.wepeka", "own-full": "cf.cl.err.wepeka", "drive-on": "cf.cl.err.driveOn" };

async function call(action, body) {
  const idToken = await auth.currentUser?.getIdToken();
  const res = await fetch(`/api/review/${action}`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${idToken || ""}` }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(json.error || "server"), { code: json.error || "server" });
  return json;
}
// The server wrote the brand; this browser hears it from Firestore a moment later.
async function heard(brandId, test) {
  for (let i = 0; i < 40 && !test(getBrand(brandId)?.clientFolder); i++) await new Promise((r) => setTimeout(r, 150));
}

function innerHTML(brand) {
  const cf = clientFolderOf(brand);
  const st = stateOf(brand.id);
  const client = isClientMember(brand);
  const err = st.error ? `<p class="ft-link-err" role="alert">${icon("info", { size: 14 })}<span>${t((client ? ERRORS_CLIENT : ERRORS)[st.error] || "cf.err.other")}</span></p>` : "";
  const field = `<div class="ft-link-form">
          <input class="input" id="cf-url" data-cf-url type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" ${client ? `aria-label="${escapeHtml(t("cf.cl.title"))}"` : ""} placeholder="drive.google.com/drive/folders/…" value="${escapeHtml(st.value)}" ${st.busy ? "disabled" : ""} />
          <button type="submit" class="btn btn-primary" ${st.busy ? "disabled" : ""}>${t(st.busy ? "cf.busy" : "cf.cta")}</button>
        </div>`;
  if (client && cf && !st.change) {
    return `
      <div class="ft-link-row">
        <span class="ft-ico">${icon("folder", { size: 15 })}</span>
        <span class="cf-line">${t("cf.cl.on", { name: escapeHtml(cf.name || t("ft.link.folder")) })}</span>
        <span class="ft-link-acts">
          <a class="btn btn-ghost btn-sm" href="${escapeHtml(folderURL(cf))}" target="_blank" rel="noopener">${t("cf.cl.open.btn")}</a>
          <button type="button" class="btn btn-ghost btn-sm" data-cf-change>${t("cf.cl.change")}</button>
        </span>
      </div>`;
  }
  if (client) {
    return `
      <form data-cf-form novalidate>
        <b class="cf-title">${t("cf.cl.title")}</b>
        <p>${t(cf ? "cf.cl.changeNote" : "cf.cl.lead")}</p>
        ${field}
        ${err}
        <details class="cf-how" ${st.how ? "open" : ""}><summary>${t("cf.cl.how")}</summary>
          <ol class="cf-steps"><li>${t("cf.cl.s1")}</li><li>${t("cf.cl.s2")}</li><li>${t("cf.cl.s3")}</li></ol>
          <p class="ft-muted">${t("cf.cl.open")}</p>
        </details>
        ${cf ? `<button type="button" class="btn btn-ghost btn-sm" data-cf-keep>${t("common.cancel")}</button>` : ""}
      </form>`;
  }
  if (cf) {
    return `
      <div class="ft-link-row">
        <span class="ft-ico">${icon("folder", { size: 15 })}</span>
        <span class="ft-name"><b>${escapeHtml(cf.name || t("ft.link.folder"))}</b><small>${t("cf.on")}</small></span>
        <span class="ft-link-acts">
          <a class="btn btn-secondary btn-sm" href="${escapeHtml(folderURL(cf))}" target="_blank" rel="noopener">${t("cf.open")}</a>
          <button type="button" class="btn btn-ghost btn-sm" data-cf-off ${st.busy ? "disabled" : ""}>${t("cf.off")}</button>
        </span>
      </div>${err}`;
  }
  return `
      <form data-cf-form novalidate>
        <label for="cf-url">${t("cf.title")}</label>
        ${field}
        ${err}
        <p class="ft-muted">${t("cf.how")}</p>
      </form>`;
}

// "" where there's nothing to show: another's brand, Quatro's, no client, or
// a client who connected their own Drive.
export function clientFolderHTML(brand) {
  if (!brand || !isAdmin(brand.ownerId) || !linkAllowed(brand) || !hasClient(brand)) return "";
  const cf = clientFolderOf(brand);
  if (!cf && brand.members?.[brand.clientDrive?.uid]?.klien) return "";
  return `<div class="ft-link cf-box ${isClientMember(brand) ? "is-client" : ""} ${cf ? "is-on" : ""}" data-cf="${escapeHtml(brand.id)}">${innerHTML(brand)}</div>`;
}

function paint(brandId) {
  const brand = getBrand(brandId);
  if (!brand) return;
  qsa(`[data-cf="${CSS.escape(brandId)}"]`).forEach((el) => {
    el.classList.toggle("is-on", !!clientFolderOf(brand));
    el.innerHTML = innerHTML(brand);
  });
}

async function run(brandId, fn, after) {
  const st = stateOf(brandId);
  if (st.busy) return;
  Object.assign(st, { busy: true, error: "" });
  paint(brandId);
  let ok = false;
  try {
    await fn(st);
    ok = true;
  } catch (e) {
    st.error = e.code || "network";
  }
  st.busy = false;
  paint(brandId);
  if (ok) after?.();
}

// `after`: what's around the box changes with it (the upload field, the send
// button), so whoever drew it draws again.
export function wireClientFolder(root, after) {
  qsa("[data-cf]", root).forEach((box) => {
    if (box.dataset.wired) return;
    box.dataset.wired = "1";
    const id = box.dataset.cf;
    box.addEventListener("input", (e) => { if (e.target.matches("[data-cf-url]")) stateOf(id).value = e.target.value; });
    box.addEventListener("submit", (e) => {
      if (!e.target.matches("[data-cf-form]")) return;
      e.preventDefault();
      e.stopPropagation();
      run(id, async (st) => {
        const url = st.value.trim();
        if (!url) throw Object.assign(new Error("link-bad"), { code: "link-bad" });
        const r = await call("client-link", { brandId: id, url });
        await heard(id, (cf) => cf?.id === r.folder);
        Object.assign(st, { value: "", change: false });
        toast(t(isClientMember(getBrand(id)) ? "cf.cl.toast" : "cf.toast.on", { name: r.name }));
      }, after);
    });
    box.addEventListener("click", async (e) => {
      // The steps stay open while the box is drawn again.
      const how = e.target.closest(".cf-how > summary");
      if (how) stateOf(id).how = !how.parentElement.open;
      const flip = e.target.closest("[data-cf-change], [data-cf-keep]");
      if (flip) {
        Object.assign(stateOf(id), { change: flip.matches("[data-cf-change]"), value: "", error: "" });
        paint(id);
        box.querySelector("[data-cf-url]")?.focus();
        return;
      }
      if (!e.target.closest("[data-cf-off]")) return;
      const cf = clientFolderOf(getBrand(id));
      const ok = await confirmDialog({ title: t("cf.off.title"), message: t("cf.off.body", { name: escapeHtml(cf?.name || "") }), confirmLabel: t("cf.off") });
      if (ok) run(id, async () => { await call("client-unlink", { brandId: id }); await heard(id, (x) => !x); }, after);
    });
  });
}
