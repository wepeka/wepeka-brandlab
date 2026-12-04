// Resend's `email.received` webhook: a copy of every email sent to an
// address @wepeka.com goes to the team's Gmail (rules in
// api/_inboundForward.js). Webhooks carry only metadata, so the body and the
// files are fetched from the Receiving API first. The signature covers the
// raw body, so the body is read unparsed.
//
// Answers: 2xx = done or nothing to do (Resend stops); 401 = bad signature;
// 503 = not set up yet; 5xx = try again later (Resend retries; the send
// carries an Idempotency-Key, so a retry never makes a second copy).
import { verifySvix, forwardTarget, skipReason, composeForward, pickAttachments } from "./_inboundForward.js";

export const config = { api: { bodyParser: false } };

const API = "https://api.resend.com";

// On Vercel the runtime has usually read the stream already and req.body is
// the parsed JSON (the `config` above is a Next.js switch; api/instagram/
// webhook.js meets the same). Svix sends compact JSON, which JSON.stringify
// spells the same way, so the signed text can be rebuilt from the object.
export async function readRaw(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  if (chunks.length) return { raw: Buffer.concat(chunks).toString("utf8"), via: "stream" };
  const body = req.body;
  if (Buffer.isBuffer(body)) return { raw: body.toString("utf8"), via: "buffer" };
  if (typeof body === "string") return { raw: body, via: "string" };
  if (body && typeof body === "object") return { raw: JSON.stringify(body), via: "parsed" };
  return { raw: "", via: "empty" };
}

async function getJson(url, key, fetchImpl) {
  const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000) });
  const data = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok, data };
}

async function download(url, fetchImpl) {
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(20000) });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer()).toString("base64");
  } catch {
    return null;
  }
}

// What a refused delivery says about the secret without giving any of it
// away: a Resend signing secret is "whsec_" + base64 of 24–32 bytes. A value
// pasted while the dashboard still showed •••• has neither.
export function secretShape(secret) {
  const s = String(secret || "").trim();
  const key = s.replace(/^whsec_/, "");
  return { whsec: s.startsWith("whsec_"), base64: /^[A-Za-z0-9+/]+={0,2}$/.test(key), bytes: Buffer.from(key, "base64").length, chars: s.length };
}
const signatureHeaders = (h) => ["svix-id", "svix-timestamp", "svix-signature", "webhook-id", "webhook-signature"].filter((n) => h?.[n]).join(",") || "none";

// The whole job for one webhook delivery, without req/res, so the tests can
// run it with a fake fetch. → { status, body }.
export async function handleDelivery(raw, headers, { env = process.env, fetchImpl = globalThis.fetch, nowSec } = {}) {
  const secret = String(env.RESEND_INBOUND_SECRET || "").trim();
  if (!secret) return { status: 503, body: { ok: false, error: "not-configured" } };
  if (!verifySvix(raw, headers, secret, nowSec)) return { status: 401, body: { ok: false, error: "bad-signature", secret: secretShape(secret), headers: signatureHeaders(headers) } };

  let event;
  try { event = JSON.parse(raw); } catch { return { status: 400, body: { ok: false, error: "bad-json" } }; }
  if (event?.type !== "email.received") return { status: 200, body: { ok: true, ignored: event?.type || "unknown" } };
  const emailId = String(event?.data?.email_id || "");
  if (!/^[A-Za-z0-9-]{1,100}$/.test(emailId)) return { status: 400, body: { ok: false, error: "bad-id" } };

  const to = forwardTarget(env);
  if (!to) return { status: 200, body: { ok: true, off: true } };
  // Reading received mail needs a Full access key; the app's own
  // RESEND_API_KEY is Sending access only (Resend answers 401). So this
  // endpoint uses RESEND_INBOUND_KEY, and the main key only as a fallback.
  const key = String(env.RESEND_INBOUND_KEY || env.RESEND_API_KEY || "").trim();
  if (!key) return { status: 503, body: { ok: false, error: "no-api-key" } };

  try {
    // cid keeps inline pictures as files Gmail can show (it blocks data: URIs).
    const got = await getJson(`${API}/emails/receiving/${emailId}?html_format=cid`, key, fetchImpl);
    if (got.status === 404) return { status: 200, body: { ok: true, gone: true } };
    if (!got.ok || !got.data) return { status: 502, body: { ok: false, error: `get-email-${got.status}`, key: env.RESEND_INBOUND_KEY ? "inbound" : "main" } };
    const email = got.data;

    const skip = skipReason(email);
    if (skip) return { status: 200, body: { ok: true, skipped: skip } };

    let files = [];
    let filesLeftOut = 0;
    if ((email.attachments || []).length) {
      const list = await getJson(`${API}/emails/receiving/${emailId}/attachments?limit=100`, key, fetchImpl);
      const all = list.ok ? list.data?.data || [] : [];
      const { keep, leftOut } = pickAttachments(all);
      filesLeftOut = leftOut + Math.max(0, email.attachments.length - all.length);
      for (const a of keep) {
        const content = await download(a.download_url, fetchImpl);
        if (!content) { filesLeftOut += 1; continue; }
        files.push({
          filename: String(a.filename || "lampiran").slice(0, 200),
          content,
          ...(a.content_type ? { content_type: a.content_type } : {}),
          ...(a.content_id ? { content_id: String(a.content_id).replace(/^<|>$/g, "") } : {}),
        });
      }
    }

    const message = composeForward(email, { to, files, filesLeftOut });
    const res = await fetchImpl(`${API}/emails`, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `inbound-fwd-${emailId}` },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(30000),
    });
    const sent = await res.json().catch(() => null);
    if (!res.ok) return { status: 502, body: { ok: false, error: sent?.message || `send-${res.status}` } };
    return { status: 200, body: { ok: true, id: sent?.id || null, files: files.length, filesLeftOut } };
  } catch (err) {
    return { status: 500, body: { ok: false, error: err?.message || "network" } };
  }
}

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).end();
  const { raw, via } = await readRaw(req);
  const out = await handleDelivery(raw, req.headers);
  // How the body was read, so a bad signature can be told apart from a
  // wrong secret in Resend's delivery log (no secret in it).
  if (out.status === 401) out.body = { ...out.body, via, length: raw.length };
  if (out.status >= 400) console.warn("inbound-email", out.status, JSON.stringify(out.body));
  return res.status(out.status).json(out.body);
}
