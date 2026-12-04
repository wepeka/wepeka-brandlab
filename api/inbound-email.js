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

async function readRaw(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  if (chunks.length) return Buffer.concat(chunks).toString("utf8");
  const body = req.body;
  if (Buffer.isBuffer(body)) return body.toString("utf8");
  return typeof body === "string" ? body : "";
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

// The whole job for one webhook delivery, without req/res, so the tests can
// run it with a fake fetch. → { status, body }.
export async function handleDelivery(raw, headers, { env = process.env, fetchImpl = globalThis.fetch, nowSec } = {}) {
  const secret = String(env.RESEND_INBOUND_SECRET || "").trim();
  if (!secret) return { status: 503, body: { ok: false, error: "not-configured" } };
  if (!verifySvix(raw, headers, secret, nowSec)) return { status: 401, body: { ok: false, error: "bad-signature" } };

  let event;
  try { event = JSON.parse(raw); } catch { return { status: 400, body: { ok: false, error: "bad-json" } }; }
  if (event?.type !== "email.received") return { status: 200, body: { ok: true, ignored: event?.type || "unknown" } };
  const emailId = String(event?.data?.email_id || "");
  if (!/^[A-Za-z0-9-]{1,100}$/.test(emailId)) return { status: 400, body: { ok: false, error: "bad-id" } };

  const to = forwardTarget(env);
  if (!to) return { status: 200, body: { ok: true, off: true } };
  const key = String(env.RESEND_API_KEY || "").trim();
  if (!key) return { status: 503, body: { ok: false, error: "no-api-key" } };

  try {
    // cid keeps inline pictures as files Gmail can show (it blocks data: URIs).
    const got = await getJson(`${API}/emails/receiving/${emailId}?html_format=cid`, key, fetchImpl);
    if (got.status === 404) return { status: 200, body: { ok: true, gone: true } };
    if (!got.ok || !got.data) return { status: 502, body: { ok: false, error: `get-email-${got.status}` } };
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
  const raw = await readRaw(req);
  const out = await handleDelivery(raw, req.headers);
  if (out.status >= 400) console.warn("inbound-email", out.status, out.body?.error);
  return res.status(out.status).json(out.body);
}
