// Mail sent to any address @wepeka.com lands in Resend Receiving (the root
// MX points there since 2026-11-20, catch-all). Resend has no inbox app, so
// every received email is passed on to the team's Gmail (owner, 2026-12-04:
// "aku gabisa buka email itu di gmail?"). api/inbound-email.js is the
// `email.received` webhook; everything here is pure (no network), tested in
// tests/inbound-email.test.mjs.
//
// Vercel env:
//   RESEND_INBOUND_SECRET  the webhook's signing secret (whsec_…), from the
//                          webhook's page in the Resend dashboard. Without it
//                          the webhook answers 503 and forwards nothing.
//   INBOUND_FORWARD_TO     where the copies go; OWNER_EMAIL while unset,
//                          "off" = forward nothing.
//   RESEND_INBOUND_KEY     a Full access Resend key: reading received mail
//                          is refused to the app's Sending access key.
//   RESEND_API_KEY         already there (api/_email.js); fallback only.
import crypto from "node:crypto";
import { OWNER_EMAIL } from "./_ownerNotify.js";

export const OWN_DOMAIN = "wepeka.com";
export const FORWARD_SENDER = `terusan@${OWN_DOMAIN}`;
// Resend refuses an email over 40 MB; base64 adds a third. Over this, the
// copy goes without its files and says where to find them.
export const MAX_ATTACH_BYTES = 25 * 1024 * 1024;
const TOLERANCE_SEC = 5 * 60;

const looksLikeEmail = (v) => typeof v === "string" && v.length <= 254 && /^[^\s@<>()",;]+@[^\s@<>()",;]+\.[^\s@<>()",;]+$/.test(v);
const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const ownAddress = (a) => String(a || "").toLowerCase().endsWith(`@${OWN_DOMAIN}`);

export function forwardTarget(env = process.env) {
  const raw = String(env.INBOUND_FORWARD_TO || "").trim().toLowerCase();
  if (/^(off|none|false|0)$/.test(raw)) return null;
  const to = raw || OWNER_EMAIL;
  // An @wepeka.com target would come straight back here: a loop.
  if (!looksLikeEmail(to) || ownAddress(to)) return null;
  return to;
}

const header = (headers, name) => {
  if (!headers) return "";
  const v = typeof headers.get === "function" ? headers.get(name) : headers[name] ?? headers[name.toLowerCase()];
  return String(Array.isArray(v) ? v[0] : v ?? "").trim();
};

// Resend signs webhooks the Svix way: HMAC-SHA256 over "id.timestamp.body",
// keyed with the base64 part of the whsec_ secret; the header may carry
// several "v1,<base64>" signatures separated by spaces.
export function verifySvix(rawBody, headers, secret, nowSec = Math.floor(Date.now() / 1000)) {
  const id = header(headers, "svix-id") || header(headers, "webhook-id");
  const ts = header(headers, "svix-timestamp") || header(headers, "webhook-timestamp");
  const sig = header(headers, "svix-signature") || header(headers, "webhook-signature");
  const key = String(secret || "").trim().replace(/^whsec_/, "");
  if (!id || !ts || !sig || !key) return false;
  const t = Number(ts);
  if (!Number.isFinite(t) || Math.abs(nowSec - t) > TOLERANCE_SEC) return false;
  const expected = crypto.createHmac("sha256", Buffer.from(key, "base64")).update(`${id}.${ts}.${rawBody}`).digest();
  return sig.split(/\s+/).some((part) => {
    const [version, b64] = part.split(",");
    if (version !== "v1" || !b64) return false;
    const got = Buffer.from(b64, "base64");
    return got.length === expected.length && crypto.timingSafeEqual(got, expected);
  });
}

// "Name <a@b.c>" → { name, address }.
export function parseAddress(v) {
  const s = String(v || "").trim();
  const m = s.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  if (m) return { name: m[1].trim(), address: m[2].trim().toLowerCase() };
  return { name: "", address: s.toLowerCase() };
}

// Not passed on: our own copies (a loop) and mail that fails DMARC, or both
// SPF and DKIM (forged senders; forwarding them would hurt wepeka.com's
// standing with Gmail).
export function skipReason(email) {
  const from = parseAddress(email?.headers?.from || email?.from).address;
  if (from === FORWARD_SENDER) return "own-copy";
  const auth = email?.authentication || {};
  if (auth.dmarc === "fail") return "dmarc-fail";
  if (auth.spf === "fail" && auth.dkim === "fail") return "auth-fail";
  return null;
}

// Which @wepeka.com address the mail was sent to, for the line on top.
export function receivedAt(email) {
  const all = [...(email?.to || []), ...(email?.cc || []), ...(email?.received_for || [])].map((a) => parseAddress(a).address);
  return all.find(ownAddress) || all[0] || `?@${OWN_DOMAIN}`;
}

// The Send Email body for the copy. `files`: [{ filename, content (base64),
// content_type, content_id }] already downloaded; `filesLeftOut` = how many
// were too big to carry.
export function composeForward(email, { to, files = [], filesLeftOut = 0 }) {
  const sender = parseAddress(email?.headers?.from || email?.from);
  const replyTo = (email?.reply_to || []).map((a) => parseAddress(a).address).filter(looksLikeEmail);
  const at = receivedAt(email);
  const who = sender.name ? `${sender.name} <${sender.address}>` : sender.address;
  const displayName = (sender.name || sender.address || "Email masuk").replace(/["\\<>\r\n]/g, "").slice(0, 60);
  const note = filesLeftOut
    ? ` · ${filesLeftOut} lampiran terlalu besar untuk diteruskan, buka di resend.com/emails/receiving`
    : "";
  const banner = `Diterima di ${at} · dari ${who}${note}`;
  const bannerHtml = `<div style="font:12px/1.5 Arial,sans-serif;color:#666;border-bottom:1px solid #ddd;padding:0 0 8px;margin:0 0 12px">${esc(banner)}</div>`;
  const html = email?.html
    ? (/<body[^>]*>/i.test(email.html) ? email.html.replace(/<body[^>]*>/i, (tag) => tag + bannerHtml) : bannerHtml + email.html)
    : null;
  // No text part of its own: leave it out and Resend makes one from the HTML.
  const text = email?.text ? `${banner}\n\n${email.text}` : html ? undefined : `${banner}\n\n(email ini tidak ada isinya)`;
  // Replying in Gmail answers the real sender, not terusan@.
  const reply = replyTo.length ? replyTo : looksLikeEmail(sender.address) && !ownAddress(sender.address) ? [sender.address] : [];
  return {
    from: `"${displayName} via ${OWN_DOMAIN}" <${FORWARD_SENDER}>`,
    to: [to],
    ...(reply.length ? { reply_to: reply } : {}),
    subject: String(email?.subject || "(tanpa subjek)").slice(0, 200),
    ...(html ? { html } : {}),
    ...(text ? { text } : {}),
    ...(files.length ? { attachments: files } : {}),
  };
}

// Which attachments fit under the cap, smallest first so one huge file
// doesn't push out the small ones. → { keep, leftOut }.
export function pickAttachments(list, cap = MAX_ATTACH_BYTES) {
  const keep = [];
  let total = 0;
  for (const a of [...(list || [])].sort((x, y) => (x.size || 0) - (y.size || 0))) {
    if (!a?.download_url) continue;
    if (total + (a.size || 0) > cap) continue;
    total += a.size || 0;
    keep.push(a);
  }
  return { keep, leftOut: (list || []).length - keep.length };
}
