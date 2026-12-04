// Mail to @wepeka.com → a copy in the team's Gmail (api/_inboundForward.js +
// api/inbound-email.js). Resend's API is faked; nothing leaves the machine.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  verifySvix, forwardTarget, skipReason, composeForward, pickAttachments, receivedAt, parseAddress, FORWARD_SENDER,
} from "../api/_inboundForward.js";
import { handleDelivery, readRaw, secretShape } from "../api/inbound-email.js";
import { OWNER_EMAIL } from "../api/_ownerNotify.js";

const SECRET = "whsec_" + Buffer.from("rahasia-tes-webhook-0123456789ab").toString("base64");
const NOW = 1_796_000_000;
function sign(raw, { id = "msg_1", ts = NOW, secret = SECRET } = {}) {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const sig = crypto.createHmac("sha256", key).update(`${id}.${ts}.${raw}`).digest("base64");
  return { "svix-id": id, "svix-timestamp": String(ts), "svix-signature": `v1,${sig}` };
}

const EMAIL = {
  object: "email",
  id: "4ef9a417-02e9-4d39-ad75-9611e0fcc33c",
  to: ["winson@wepeka.com"],
  from: "no-reply@mail.anthropic.com",
  subject: "Your Claude login code",
  html: "<html><body style=\"margin:0\"><p>Kode: <b>123456</b></p><img src=\"cid:logo1\"></body></html>",
  html_format: "cid",
  text: null,
  headers: { from: "Anthropic <no-reply@mail.anthropic.com>" },
  cc: [], bcc: [], reply_to: [],
  authentication: { spf: "pass", dkim: "pass", dmarc: "pass" },
  attachments: [
    { id: "a1", filename: "logo.png", content_type: "image/png", content_disposition: "inline", content_id: "logo1", size: 4 },
  ],
};

describe("signature (Svix)", () => {
  const raw = JSON.stringify({ type: "email.received", data: { email_id: "x" } });
  test("a correct signature passes", () => {
    assert.equal(verifySvix(raw, sign(raw), SECRET, NOW), true);
  });
  test("a changed body, another secret, or a missing header fails", () => {
    assert.equal(verifySvix(raw + " ", sign(raw), SECRET, NOW), false);
    assert.equal(verifySvix(raw, sign(raw, { secret: "whsec_" + Buffer.from("lain").toString("base64") }), SECRET, NOW), false);
    const h = sign(raw);
    delete h["svix-signature"];
    assert.equal(verifySvix(raw, h, SECRET, NOW), false);
    assert.equal(verifySvix(raw, sign(raw), "", NOW), false);
  });
  test("older than 5 minutes fails (replay)", () => {
    assert.equal(verifySvix(raw, sign(raw, { ts: NOW - 301 }), SECRET, NOW), false);
    assert.equal(verifySvix(raw, sign(raw, { ts: NOW - 299 }), SECRET, NOW), true);
  });
  test("several signatures in the header: one good one is enough", () => {
    const h = sign(raw);
    h["svix-signature"] = `v1,AAAA ${h["svix-signature"]}`;
    assert.equal(verifySvix(raw, h, SECRET, NOW), true);
  });
});

describe("where the copies go", () => {
  test("the owner's Gmail while nothing is set", () => {
    assert.equal(forwardTarget({}), OWNER_EMAIL);
  });
  test("INBOUND_FORWARD_TO replaces it; off turns it off", () => {
    assert.equal(forwardTarget({ INBOUND_FORWARD_TO: " Tim@Gmail.com " }), "tim@gmail.com");
    assert.equal(forwardTarget({ INBOUND_FORWARD_TO: "off" }), null);
  });
  test("never back to @wepeka.com (it would loop)", () => {
    assert.equal(forwardTarget({ INBOUND_FORWARD_TO: "admin@wepeka.com" }), null);
  });
});

describe("what is not passed on", () => {
  test("our own copies, DMARC fail, SPF+DKIM fail", () => {
    assert.equal(skipReason({ ...EMAIL, headers: { from: `X <${FORWARD_SENDER}>` } }), "own-copy");
    assert.equal(skipReason({ ...EMAIL, authentication: { spf: "pass", dkim: "pass", dmarc: "fail" } }), "dmarc-fail");
    assert.equal(skipReason({ ...EMAIL, authentication: { spf: "fail", dkim: "fail", dmarc: "unknown" } }), "auth-fail");
  });
  test("normal mail, and mail without authentication data, goes through", () => {
    assert.equal(skipReason(EMAIL), null);
    assert.equal(skipReason({ ...EMAIL, authentication: null }), null);
    assert.equal(skipReason({ ...EMAIL, authentication: { spf: "fail", dkim: "pass", dmarc: "pass" } }), null);
  });
});

describe("the copy", () => {
  test("from terusan@ with the sender's name, reply goes to the sender, subject kept", () => {
    const m = composeForward(EMAIL, { to: OWNER_EMAIL });
    assert.equal(m.from, `"Anthropic via wepeka.com" <${FORWARD_SENDER}>`);
    assert.deepEqual(m.to, [OWNER_EMAIL]);
    assert.deepEqual(m.reply_to, ["no-reply@mail.anthropic.com"]);
    assert.equal(m.subject, "Your Claude login code");
  });
  test("a line on top says which @wepeka.com address it was for, inside <body>", () => {
    const m = composeForward(EMAIL, { to: OWNER_EMAIL });
    assert.match(m.html, /^<html><body style="margin:0"><div[^>]*>Diterima di winson@wepeka\.com · dari Anthropic &lt;no-reply@mail\.anthropic\.com&gt;<\/div><p>Kode/);
    assert.equal(m.text, undefined, "no text part: Resend makes one from the HTML");
  });
  test("plain-text mail gets the line in its text", () => {
    const m = composeForward({ ...EMAIL, html: null, text: "Halo" }, { to: OWNER_EMAIL });
    assert.equal(m.html, undefined);
    assert.match(m.text, /^Diterima di winson@wepeka\.com · dari .+\n\nHalo$/);
  });
  test("the sender's own Reply-To wins; a @wepeka.com sender gets none", () => {
    assert.deepEqual(composeForward({ ...EMAIL, reply_to: ["Tim <cs@toko.id>"] }, { to: OWNER_EMAIL }).reply_to, ["cs@toko.id"]);
    assert.equal(composeForward({ ...EMAIL, headers: { from: "Wepeka <invoice@wepeka.com>" } }, { to: OWNER_EMAIL }).reply_to, undefined);
  });
  test("a quote or angle bracket in the name can't break the From line", () => {
    const m = composeForward({ ...EMAIL, headers: { from: "\"Evil\\\" <x@y.z>, a\" <bad@spam.test>" } }, { to: OWNER_EMAIL });
    assert.match(m.from, /^"[^"<>\\]+ via wepeka\.com" <terusan@wepeka\.com>$/);
  });
  test("files left out are mentioned", () => {
    assert.match(composeForward(EMAIL, { to: OWNER_EMAIL, filesLeftOut: 2 }).html, /2 lampiran terlalu besar/);
  });
  test("which address it was for: To first, then CC / received_for", () => {
    assert.equal(receivedAt({ to: ["someone@gmail.com"], cc: ["Admin <admin@wepeka.com>"] }), "admin@wepeka.com");
    assert.equal(receivedAt({ to: [], received_for: ["akun@wepeka.com"] }), "akun@wepeka.com");
    assert.deepEqual(parseAddress("Nama Orang <A@B.co>"), { name: "Nama Orang", address: "a@b.co" });
  });
  test("attachments under the cap, smallest first", () => {
    const list = [
      { id: "big", size: 20, download_url: "u1" },
      { id: "s1", size: 5, download_url: "u2" },
      { id: "s2", size: 6, download_url: "u3" },
    ];
    const { keep, leftOut } = pickAttachments(list, 15);
    assert.deepEqual(keep.map((a) => a.id), ["s1", "s2"]);
    assert.equal(leftOut, 1);
  });
});

// A fake Resend: the received email, its attachment list, the file, and the send.
function fakeResend({ email = EMAIL, getStatus = 200, sendStatus = 200 } = {}) {
  const calls = [];
  const json = (status, data) => ({ ok: status < 300, status, json: async () => data });
  const fetchImpl = async (url, opts = {}) => {
    calls.push({ url, opts });
    if (url === `https://api.resend.com/emails/receiving/${email.id}?html_format=cid`) return json(getStatus, getStatus === 200 ? email : { message: "nope" });
    if (url === `https://api.resend.com/emails/receiving/${email.id}/attachments?limit=100`) {
      return json(200, { object: "list", has_more: false, data: email.attachments.map((a) => ({ ...a, download_url: `https://cdn.resend.app/${a.id}` })) });
    }
    if (url.startsWith("https://cdn.resend.app/")) return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1, 2, 3, 4]).buffer };
    if (url === "https://api.resend.com/emails" && opts.method === "POST") return json(sendStatus, sendStatus === 200 ? { id: "sent-1" } : { message: "limit" });
    throw new Error(`unexpected ${url}`);
  };
  return { calls, fetchImpl };
}
const ENV = { RESEND_INBOUND_SECRET: SECRET, RESEND_API_KEY: "re_test" };
const delivery = (email_id = EMAIL.id, type = "email.received") => {
  const raw = JSON.stringify({ type, created_at: "2026-12-04T05:00:00Z", data: { email_id, from: EMAIL.from, to: EMAIL.to, subject: EMAIL.subject } });
  return [raw, sign(raw)];
};

describe("the webhook", () => {
  test("not set up yet → 503, nothing fetched", async () => {
    const r = fakeResend();
    const out = await handleDelivery(...delivery(), { env: { RESEND_API_KEY: "re_test" }, fetchImpl: r.fetchImpl, nowSec: NOW });
    assert.equal(out.status, 503);
    assert.equal(r.calls.length, 0);
  });
  test("bad signature → 401, nothing fetched", async () => {
    const r = fakeResend();
    const [raw, h] = delivery();
    const out = await handleDelivery(raw.replace("email.received", "email.receivee"), h, { env: ENV, fetchImpl: r.fetchImpl, nowSec: NOW });
    assert.equal(out.status, 401);
    assert.equal(r.calls.length, 0);
  });
  test("other event types are acknowledged and ignored", async () => {
    const r = fakeResend();
    const out = await handleDelivery(...delivery(EMAIL.id, "email.delivered"), { env: ENV, fetchImpl: r.fetchImpl, nowSec: NOW });
    assert.deepEqual([out.status, out.body.ignored], [200, "email.delivered"]);
    assert.equal(r.calls.length, 0);
  });
  test("a received email is fetched with its file and sent on once (Idempotency-Key)", async () => {
    const r = fakeResend();
    const out = await handleDelivery(...delivery(), { env: ENV, fetchImpl: r.fetchImpl, nowSec: NOW });
    assert.equal(out.status, 200);
    assert.deepEqual(out.body, { ok: true, id: "sent-1", files: 1, filesLeftOut: 0 });
    const send = r.calls.find((c) => c.opts.method === "POST");
    assert.equal(send.opts.headers["Idempotency-Key"], `inbound-fwd-${EMAIL.id}`);
    assert.equal(send.opts.headers.Authorization, "Bearer re_test");
    const body = JSON.parse(send.opts.body);
    assert.deepEqual(body.to, [OWNER_EMAIL]);
    assert.deepEqual(body.attachments, [{ filename: "logo.png", content: Buffer.from([1, 2, 3, 4]).toString("base64"), content_type: "image/png", content_id: "logo1" }]);
  });
  test("INBOUND_FORWARD_TO=off → nothing fetched or sent", async () => {
    const r = fakeResend();
    const out = await handleDelivery(...delivery(), { env: { ...ENV, INBOUND_FORWARD_TO: "off" }, fetchImpl: r.fetchImpl, nowSec: NOW });
    assert.equal(out.body.off, true);
    assert.equal(r.calls.length, 0);
  });
  test("forged mail (DMARC fail) is not sent on", async () => {
    const r = fakeResend({ email: { ...EMAIL, authentication: { spf: "fail", dkim: "fail", dmarc: "fail" } } });
    const out = await handleDelivery(...delivery(), { env: ENV, fetchImpl: r.fetchImpl, nowSec: NOW });
    assert.equal(out.body.skipped, "dmarc-fail");
    assert.equal(r.calls.some((c) => c.opts.method === "POST"), false);
  });
  test("email already gone → 200 (no retries); Resend down or send refused → 5xx (retry)", async () => {
    assert.equal((await handleDelivery(...delivery(), { env: ENV, fetchImpl: fakeResend({ getStatus: 404 }).fetchImpl, nowSec: NOW })).status, 200);
    assert.equal((await handleDelivery(...delivery(), { env: ENV, fetchImpl: fakeResend({ getStatus: 500 }).fetchImpl, nowSec: NOW })).status, 502);
    assert.equal((await handleDelivery(...delivery(), { env: ENV, fetchImpl: fakeResend({ sendStatus: 429 }).fetchImpl, nowSec: NOW })).status, 502);
  });
});

describe("reading the body the way Vercel hands it over", () => {
  // Compact JSON as Svix sends it, with a non-ASCII subject and a slash.
  const sent = JSON.stringify({ type: "email.received", created_at: "2026-12-04T03:23:14.000Z", data: { email_id: EMAIL.id, from: "a@b.co", to: ["winson@wepeka.com"], subject: "dor 🎉 é / tes", attachments: [] } });
  const empty = { async *[Symbol.asyncIterator]() {} };
  test("stream already read, req.body parsed: the signed text is rebuilt and still verifies", async () => {
    const { raw, via } = await readRaw({ ...empty, [Symbol.asyncIterator]: empty[Symbol.asyncIterator], body: JSON.parse(sent) });
    assert.equal(via, "parsed");
    assert.equal(raw, sent);
    assert.equal(verifySvix(raw, sign(sent), SECRET, NOW), true);
  });
  test("an unread stream is used as is", async () => {
    const req = { async *[Symbol.asyncIterator]() { yield Buffer.from(sent.slice(0, 10)); yield Buffer.from(sent.slice(10)); } };
    assert.deepEqual(await readRaw(req), { raw: sent, via: "stream" });
  });
  test("string or Buffer bodies too; nothing at all is empty", async () => {
    assert.deepEqual(await readRaw({ [Symbol.asyncIterator]: empty[Symbol.asyncIterator], body: sent }), { raw: sent, via: "string" });
    assert.deepEqual(await readRaw({ [Symbol.asyncIterator]: empty[Symbol.asyncIterator], body: Buffer.from(sent) }), { raw: sent, via: "buffer" });
    assert.deepEqual(await readRaw({ [Symbol.asyncIterator]: empty[Symbol.asyncIterator] }), { raw: "", via: "empty" });
  });
});

describe("a refused delivery says what shape the secret has, never the secret", () => {
  test("a real-looking secret vs. pasted dots vs. an API key", () => {
    assert.deepEqual(secretShape(SECRET), { whsec: true, base64: true, bytes: 32, chars: SECRET.length });
    assert.equal(secretShape("••••••••••••").base64, false);
    assert.equal(secretShape("re_abc123").whsec, false);
  });
  test("the 401 body carries the shape and which signature headers came", async () => {
    const [raw, h] = delivery();
    const out = await handleDelivery(raw, h, { env: { ...ENV, RESEND_INBOUND_SECRET: "••••" }, nowSec: NOW, fetchImpl: async () => { throw new Error("no fetch"); } });
    assert.equal(out.status, 401);
    assert.equal(out.body.secret.whsec, false);
    assert.equal(out.body.headers, "svix-id,svix-timestamp,svix-signature");
    assert.equal(JSON.stringify(out.body).includes("••••"), false);
  });
});

describe("which Resend key reads the mail", () => {
  test("RESEND_INBOUND_KEY (Full access) wins over the app's Sending-only key", async () => {
    const r = fakeResend();
    await handleDelivery(...delivery(), { env: { ...ENV, RESEND_INBOUND_KEY: "re_full" }, fetchImpl: r.fetchImpl, nowSec: NOW });
    assert.ok(r.calls.filter((c) => c.url.startsWith("https://api.resend.com/")).every((c) => c.opts.headers.Authorization === "Bearer re_full"));
  });
  test("a refused read says which key was used", async () => {
    const out = await handleDelivery(...delivery(), { env: ENV, fetchImpl: fakeResend({ getStatus: 401 }).fetchImpl, nowSec: NOW });
    assert.deepEqual([out.status, out.body.error, out.body.key], [502, "get-email-401", "main"]);
  });
});
