// One-off check (not part of npm test): the real api/review and api/drive
// handlers end to end, with an in-memory Firestore, a fake Google (token
// endpoint + Drive REST) and Firebase auth replaced. Run with
//   node --experimental-test-module-mocks --test tests/review-api.check.mjs
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const ADMIN = "iSwfTtIQm6VkYoHFbI6wl7BzBF53";
Object.assign(process.env, { GOOGLE_OAUTH_CLIENT_ID: "cid", GOOGLE_OAUTH_CLIENT_SECRET: "sec", TOKEN_VAULT_KEY: crypto.randomBytes(32).toString("base64") });

// ---- Firestore (Admin SDK shape, the parts the handlers use) ----
const docs = new Map();
const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
function setPath(obj, dotted, value) {
  const parts = dotted.split(".");
  let o = obj;
  for (const p of parts.slice(0, -1)) { if (!o[p] || typeof o[p] !== "object") o[p] = {}; o = o[p]; }
  o[parts[parts.length - 1]] = value;
}
const ref = (path) => ({
  path,
  id: path.split("/").pop(),
  get: async () => ({ exists: docs.has(path), id: path.split("/").pop(), data: () => clone(docs.get(path)) }),
  set: async (v, opt) => { docs.set(path, opt?.merge ? { ...(docs.get(path) || {}), ...clone(v) } : clone(v)); },
  update: async (v) => {
    if (!docs.has(path)) throw new Error(`no doc ${path}`);
    const cur = docs.get(path);
    for (const [k, val] of Object.entries(v)) setPath(cur, k, clone(val));
  },
  delete: async () => { docs.delete(path); },
});
const db = {
  doc: ref,
  collection: (name) => ({ doc: (id) => ref(`${name}/${id}`) }),
  runTransaction: async (fn) => {
    const writes = [];
    const out = await fn({ get: (r) => r.get(), update: (r, v) => writes.push([r, v]) });
    for (const [r, v] of writes) await r.update(v);
    return out;
  },
};
const deleted = [];
mock.module("../api/_firebaseAdmin.js", {
  namedExports: {
    adminDb: () => db,
    adminBucket: async () => ({ file: (p) => ({ delete: async () => { deleted.push(p); } }) }),
    requireAuth: async (req) => {
      const uid = /^Bearer (.+)$/.exec(req.headers.authorization || "")?.[1];
      if (!uid) throw Object.assign(new Error("auth"), { status: 401 });
      return { uid, email: `${uid}@x.test` };
    },
  },
});

// ---- Google: OAuth token endpoint + a Drive in memory ----
const drive = new Map([["root", { id: "root", mimeType: "application/vnd.google-apps.folder" }]]);
let n = 0;
let revoked = false;
const json = (status, body) => ({ status, ok: status < 300, headers: new Map(), json: async () => body });
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  if (u.host === "oauth2.googleapis.com") {
    // Brandlab's own identity (a signed claim), not someone's connected Drive.
    if (String(init.body).includes("jwt-bearer")) return json(200, { access_token: "robot", expires_in: 3600 });
    if (revoked) return json(400, { error: "invalid_grant" });
    return json(200, { access_token: "tok", expires_in: 3600 });
  }
  // Brandlab's own identity: public files only.
  if (init.headers?.authorization === "Bearer robot") {
    const one = u.pathname.match(/\/files\/([^/]+)$/);
    if (one) { const f = drive.get(one[1]); return f?.public ? json(200, f) : json(404, {}); }
    const parent = u.searchParams.get("q").match(/^'([^']*)' in parents/)[1];
    return json(200, { files: [...drive.values()].filter((f) => f.parents?.includes(parent)) });
  }
  if (init.headers?.authorization !== "Bearer tok") return json(401, {});
  const m = u.pathname.match(/\/drive\/v3\/files\/([^/]+)$/);
  const method = init.method || "GET";
  if (m) {
    const f = drive.get(decodeURIComponent(m[1]));
    if (!f || f.theirs) return json(404, {});
    if (method === "DELETE") { drive.delete(f.id); return json(204, {}); }
    if (method === "PATCH") { Object.assign(f, JSON.parse(init.body)); return json(200, { id: f.id }); }
    return json(200, f);
  }
  if (method === "POST") { const into = drive.get(JSON.parse(init.body).parents[0]); if (into?.theirs && !into.editable) return json(404, {}); const id = `fold${String(++n).padStart(8, "0")}`; drive.set(id, { id, ...JSON.parse(init.body) }); return json(200, { id }); }
  const q = u.searchParams.get("q");
  const name = q.match(/name='([^']*)'/)[1], parent = q.match(/and '([^']*)' in parents/)[1];
  return json(200, { files: [...drive.values()].filter((f) => f.name === name && f.parents?.includes(parent)).map((f) => ({ id: f.id })) });
};
// What the owner's browser does with the key: a resumable upload into the folder.
const browserUpload = (folderId, name) => { const id = `file${String(++n).padStart(8, "0")}`; drive.set(id, { id, name, size: "100", mimeType: "video/mp4", parents: [folderId] }); return id; };

const review = (await import("../api/review/[action].js")).default;
const driveApi = (await import("../api/drive/[action].js")).default;
const { seal } = await import("../api/_drive.js");
async function call(handler, action, uid, body = {}) {
  let status = 200, out = null;
  const res = { setHeader() {}, status(s) { status = s; return this; }, json(o) { out = o; return this; }, end() { return this; } };
  await handler({ method: "POST", query: { action }, headers: uid ? { authorization: `Bearer ${uid}` } : {}, body }, res);
  return { status, ...out };
}

// ---- Data: Wepeka's brand with a client (Rina) and a plain viewer (Sari) ----
docs.set("brands/q", { ownerId: ADMIN, name: "Quatro (New)", members: { rina: { role: "viewer", klien: true, name: "Rina (Quatro)", email: "rina@q.id" }, sari: { role: "viewer", name: "Sari" }, dodi: { role: "editor", name: "Dodi" } }, memberIds: ["rina", "sari", "dodi"] });
docs.set("content/c1", { ownerId: ADMIN, brandId: "q", title: "Kenalan Quatro", status: "editing", posting: { versions: [{ id: "a", n: 0, status: "pending", kind: "video" }, { id: "b", n: 1, status: "pending", kind: "video" }], notes: [] } });
docs.set("memberships/rina", { ownerIds: [ADMIN], brands: { q: { ownerId: ADMIN, role: "viewer", klien: true } } });
docs.set("memberships/sari", { ownerIds: [ADMIN], brands: { q: { ownerId: ADMIN, role: "viewer" } } });
const files = [{ name: "v1.mp4", type: "video/mp4", size: 100 }];

test("end to end: connect, send two cuts, client notes, approves; older cut leaves their Drive", async () => {
  // Nobody signed in, or not the piece's owner, for the owner's actions.
  assert.equal((await call(review, "upload", null, { contentId: "c1" })).status, 401);
  assert.equal((await call(review, "upload", "rina", { contentId: "c1", versionId: "a", files })).error, "owner");
  // No client Drive yet.
  const off = await call(review, "upload", ADMIN, { contentId: "c1", versionId: "a", code: "QN-1", files });
  assert.deepEqual([off.status, off.error], [409, "drive-off"]);

  // Drive: everyone uses their own (2026-11-16); the client connects theirs.
  // Since 2026-11-16 every account may keep its own cuts in its own Drive:
  // someone who never connected one hears "not-connected", not "private".
  assert.equal((await call(driveApi, "token", "sari")).error, "not-connected");
  assert.equal((await call(driveApi, "token", "rina")).error, "not-connected");
  docs.set("driveConnections/rina", { refresh: seal("1//r"), email: "rina@gmail.test" });
  assert.equal((await call(driveApi, "token", "rina")).accessToken, "tok");
  docs.get("brands/q").clientDrive = { uid: "rina", email: "rina@gmail.test", at: 1 };

  // Cut A: folder made, uploaded "by the browser", sent.
  const up = await call(review, "upload", ADMIN, { contentId: "c1", versionId: "a", code: "QN-1", files });
  assert.equal(up.status, 200);
  assert.deepEqual(up.names, ["QN-1 · Versi pertama.mp4"]);
  assert.equal(drive.get(up.folderId).name, "QN-1 · Kenalan Quatro");
  assert.equal(docs.get("content/c1").posting.clientFolder, up.folderId);
  assert.ok(docs.get("brands/q").clientDrive.folders.rootId, "root and brand folders remembered");
  const fa = browserUpload(up.folderId, up.names[0]);
  const pa = browserUpload(up.folderId, up.poster);
  assert.equal((await call(review, "send", ADMIN, { contentId: "c1", versionId: "a", kind: "video", code: "QN-1", drive: [fa], poster: pa })).status, 200);
  assert.equal(docs.get("content/c1").posting.client.status, "waiting");
  // A file outside the folder is refused.
  const stray = browserUpload("root", "x.mp4");
  assert.equal((await call(review, "send", ADMIN, { contentId: "c1", versionId: "a", drive: [stray] })).error, "missing");

  // Notes: only the client; a plain viewer and an outsider are refused.
  assert.equal((await call(review, "decide", "sari", { contentId: "c1", versionId: "a", verdict: "revise", note: { t: 2, text: "x" } })).error, "not-client");
  assert.equal((await call(review, "decide", "stranger", { contentId: "c1", versionId: "a", verdict: "approve" })).error, "not-client");
  assert.equal((await call(review, "decide", "rina", { contentId: "c1", versionId: "a", verdict: "revise", note: { t: null, text: "Musik kekencangan" } })).status, 200);
  assert.equal((await call(review, "decide", "rina", { contentId: "c1", versionId: "a", verdict: "revise", note: { t: 3.6, text: "Logo kepotong" } })).status, 200);
  const notes = docs.get("content/c1").posting.notes;
  assert.deepEqual(notes.map((x) => [x.t, x.text, x.by, x.name]), [[null, "Musik kekencangan", "client", "Rina (Quatro)"], [3, "Logo kepotong", "client", "Rina (Quatro)"]]);
  assert.equal(docs.get("content/c1").posting.client.status, "revision");

  // An editor on the brand works it like the client (owner, 2026-11-10):
  // notes, and a short key to watch the cuts in the client's Drive.
  assert.equal((await call(review, "decide", "dodi", { contentId: "c1", versionId: "a", verdict: "revise", note: { t: 5, text: "Teksnya kekecilan" } })).status, 200);
  assert.deepEqual(["by", "name"].map((k) => docs.get("content/c1").posting.notes.at(-1)[k]), ["client", "Dodi"]);
  for (const uid of ["dodi", "rina", ADMIN]) assert.equal((await call(review, "view-key", uid, { brandId: "q" })).accessToken, "tok", uid);
  assert.equal((await call(review, "view-key", "sari", { brandId: "q" })).error, "not-client", "a plain viewer");
  assert.equal((await call(review, "view-key", "stranger", { brandId: "q" })).error, "not-client");

  // Cut B: both stay to compare.
  const up2 = await call(review, "upload", ADMIN, { contentId: "c1", versionId: "b", code: "QN-1", files });
  assert.equal(up2.folderId, up.folderId, "same folder");
  const fb = browserUpload(up2.folderId, up2.names[0]);
  const pb = browserUpload(up2.folderId, up2.poster);
  await call(review, "send", ADMIN, { contentId: "c1", versionId: "b", kind: "video", code: "QN-1", drive: [fb], poster: pb });
  assert.deepEqual(Object.keys(docs.get("content/c1").posting.previews).sort(), ["a", "b"]);
  // Approving the old cut is refused (a newer one went out).
  assert.equal((await call(review, "decide", "rina", { contentId: "c1", versionId: "a", verdict: "approve" })).error, "stale");
  // Approve B: A and its cover deleted from the client's Drive, B named FINAL.
  assert.equal((await call(review, "decide", "rina", { contentId: "c1", versionId: "b", verdict: "approve" })).status, 200);
  assert.ok(!drive.has(fa) && !drive.has(pa), "older cut gone for good");
  assert.equal(drive.get(fb).name, "QN-1 · FINAL.mp4");
  assert.ok(drive.has(pb));
  const p = docs.get("content/c1").posting;
  assert.deepEqual([p.finalId, p.client.status, Object.keys(p.previews)], ["b", "approved", ["b"]]);

  // Posted: the final stays in their Drive.
  assert.equal((await call(review, "clean", ADMIN, { contentId: "c1" })).status, 200);
  assert.ok(drive.has(fb));
  assert.deepEqual(deleted, [], "no Cloud Storage involved");
});

test("footage: the crew sends raw clips into the piece's Footage folder in the client's Drive", async () => {
  docs.set("content/c2", { ownerId: ADMIN, brandId: "q", title: "Mic'd Up Coach Andi", status: "production" });
  const clips = [{ name: "IMG_0412.MOV", type: "video/quicktime", size: 3 * 1024 ** 3 }, { name: "IMG_0413.MOV", type: "video/quicktime", size: 1200 }, { name: "mic.wav", type: "audio/wav", size: 800 }];
  // A plain viewer and an outsider may not; a PDF isn't footage.
  assert.equal((await call(review, "footage-start", "sari", { contentId: "c2", code: "QN-2", files: clips })).error, "not-team");
  assert.equal((await call(review, "footage-start", "stranger", { contentId: "c2", code: "QN-2", files: clips })).error, "not-team");
  assert.equal((await call(review, "footage-start", "rina", { contentId: "c2", code: "QN-2", files: [{ name: "a.pdf", type: "application/pdf", size: 9 }] })).error, "type");

  const st = await call(review, "footage-start", "rina", { contentId: "c2", code: "QN-2", files: clips });
  assert.equal(st.status, 200);
  assert.equal(st.accessToken, "tok");
  assert.deepEqual(st.names, ["IMG_0412.MOV", "IMG_0413.MOV", "mic.wav"]);
  const folder = drive.get(st.folderId);
  assert.equal(folder.name, "Footage");
  assert.equal(drive.get(folder.parents[0]).name, "QN-2 · Mic'd Up Coach Andi", "one folder per piece");
  assert.equal(docs.get("content/c2").footage.folderId, st.folderId);
  assert.equal(docs.get("content/c2").posting.clientFolder, folder.parents[0]);

  const ids = st.names.map((name) => browserUpload(st.folderId, name));
  assert.equal((await call(review, "footage-add", "rina", { contentId: "c2", ids: ids.slice(0, 2) })).added, 2);
  assert.equal((await call(review, "footage-add", "rina", { contentId: "c2", ids })).added, 1, "a clip listed twice counts once");
  let f = docs.get("content/c2").footage;
  assert.deepEqual(f.files.map((x) => [x.name, x.by, x.who]), [["IMG_0412.MOV", "rina", "Rina (Quatro)"], ["IMG_0413.MOV", "rina", "Rina (Quatro)"], ["mic.wav", "rina", "Rina (Quatro)"]]);
  // A file outside the Footage folder is refused.
  const stray = browserUpload("root", "x.mov");
  assert.equal((await call(review, "footage-add", "rina", { contentId: "c2", ids: [stray] })).error, "missing");

  // The editor (Kerja Tim) can send more; the same camera name gets (2); same folder.
  const st2 = await call(review, "footage-start", "dodi", { contentId: "c2", code: "QN-2", files: [{ name: "IMG_0412.MOV", type: "video/quicktime", size: 50 }] });
  assert.deepEqual([st2.folderId, st2.names], [st.folderId, ["IMG_0412 (2).MOV"]]);
  const extra = browserUpload(st2.folderId, st2.names[0]);
  await call(review, "footage-add", "dodi", { contentId: "c2", ids: [extra] });
  assert.equal(docs.get("content/c2").footage.files.at(-1).who, "Dodi");

  // A wrong take goes from the list and from the client's Drive.
  assert.equal((await call(review, "footage-remove", "rina", { contentId: "c2", id: extra })).status, 200);
  assert.ok(!drive.has(extra));
  assert.equal(docs.get("content/c2").footage.files.length, 3);

  // The key to copy them to the Mac: Wepeka only.
  assert.equal((await call(review, "footage-key", "rina", { contentId: "c2" })).error, "private");
  const key = await call(review, "footage-key", ADMIN, { contentId: "c2" });
  assert.deepEqual([key.accessToken, key.folderId], ["tok", st.folderId]);
  // Wepeka itself may send clips too.
  assert.equal((await call(review, "footage-start", ADMIN, { contentId: "c2", code: "QN-2", files: [clips[1]] })).names[0], "IMG_0413 (2).MOV");
});

// Wepeka's own brand, no Klien (owner, 2026-12-26): into Wepeka's own Drive.
test("footage on a brand without a client: Wepeka's own Drive, for Wepeka and its team", async () => {
  docs.set("brands/pm", { ownerId: ADMIN, name: "Pinter Mandarin", members: { nave: { role: "editor", tim: true, name: "Nave" }, dodi: { role: "editor", name: "Dodi" } }, memberIds: ["nave", "dodi"] });
  docs.set("content/p1", { ownerId: ADMIN, brandId: "pm", title: "Kantor Cina", status: "production" });
  const clips = [{ name: "IMG_0001.MOV", type: "video/quicktime", size: 2 * 1024 ** 3 }];
  const start = (uid, list = clips) => call(review, "footage-start", uid, { contentId: "p1", code: "PM-64", files: list });
  assert.deepEqual([(await start(ADMIN)).error, (await start("dodi")).error, (await start("stranger")).error], ["drive-off", "not-team", "not-team"]);

  docs.set(`driveConnections/${ADMIN}`, { refresh: seal("1//w"), email: "w@gmail.test" });
  const st = await start(ADMIN);
  assert.deepEqual([st.status, st.accessToken, st.names], [200, "tok", ["IMG_0001.MOV"]]);
  const path = [];
  for (let f = drive.get(st.folderId); f && f.id !== "root"; f = drive.get(f.parents[0])) path.unshift(f.name);
  assert.deepEqual(path, ["Brandlab", "Pinter Mandarin", "PM-64 · Kantor Cina", "Footage"]);
  let c = docs.get("content/p1");
  assert.deepEqual([c.footage.folderId, c.footage.drive, c.posting, docs.get("brands/pm").clientDrive], [st.folderId, ADMIN, undefined, undefined], "nothing half-made on the piece or the brand");
  const a = browserUpload(st.folderId, "IMG_0001.MOV");
  assert.equal((await call(review, "footage-add", ADMIN, { contentId: "p1", ids: [a] })).added, 1);
  assert.equal(docs.get("content/p1").footage.files[0].drive, ADMIN);

  // The title changed since: same folder. Its team member sends one more.
  docs.get("content/p1").title = "Kantor Cina (baru)";
  const st2 = await start("nave");
  assert.deepEqual([st2.folderId, st2.names], [st.folderId, ["IMG_0001 (2).MOV"]]);
  assert.ok(![...drive.values()].some((f) => f.name === "PM-64 · Kantor Cina (baru)"), "no empty second folder");
  const b = browserUpload(st2.folderId, st2.names[0]);
  await call(review, "footage-add", "nave", { contentId: "p1", ids: [b] });
  assert.deepEqual(docs.get("content/p1").footage.files.map((f) => f.who), ["Wepeka", "Nave"]);
  assert.equal((await call(review, "footage-add", "dodi", { contentId: "p1", ids: [b] })).error, "not-team");

  // The key for the laptop and the player; a plain editor gets none.
  for (const uid of [ADMIN, "nave"]) assert.equal((await call(review, "footage-key", uid, { contentId: "p1", own: true })).accessToken, "tok", uid);
  for (const uid of ["dodi", "stranger"]) assert.equal((await call(review, "footage-key", uid, { contentId: "p1", own: true })).error, "private", uid);
  // On a client's brand the client and a plain editor can't ask for Wepeka's own.
  for (const uid of ["rina", "dodi"]) assert.ok((await call(review, "footage-key", uid, { contentId: "c2", own: true })).error, uid);

  // A wrong take: out of the list and out of Wepeka's Drive.
  assert.equal((await call(review, "footage-remove", ADMIN, { contentId: "p1", id: b })).status, 200);
  assert.ok(!drive.has(b) && drive.has(a));

  // A Klien joins later: new clips go to theirs; the old one stays put and
  // is still deleted from Wepeka's.
  Object.assign(docs.get("brands/pm").members, { lala: { role: "viewer", klien: true, name: "Lala" } });
  assert.equal((await start(ADMIN)).error, "drive-off", "theirs isn't connected yet");
  docs.set("driveConnections/lala", { refresh: seal("1//l"), email: "lala@gmail.test" });
  docs.get("brands/pm").clientDrive = { uid: "lala", email: "lala@gmail.test", at: 1 };
  const st3 = await start("lala");
  assert.notEqual(st3.folderId, st.folderId);
  const d = browserUpload(st3.folderId, st3.names[0]);
  await call(review, "footage-add", "lala", { contentId: "p1", ids: [d] });
  c = docs.get("content/p1");
  assert.deepEqual([c.footage.drive || "", c.footage.files.map((f) => f.drive || "")], ["", [ADMIN, ""]]);
  assert.equal((await call(review, "footage-remove", ADMIN, { contentId: "p1", id: a })).status, 200);
  assert.ok(!drive.has(a) && drive.has(d));
});

// A folder by its link (owner, 2026-12-28): no Drive connected at all.
test("footage from a Drive folder link: read, read again, copied, let go — with Brandlab's own Google identity", async () => {
  docs.set("brands/lk", { ownerId: ADMIN, name: "Wepeka Daily", members: { nave: { role: "editor", tim: true, name: "Nave" }, dodi: { role: "editor", name: "Dodi" } }, memberIds: ["nave", "dodi"] });
  docs.set("content/l1", { ownerId: ADMIN, brandId: "lk", title: "Vlog", status: "production" });
  const had = docs.get(`driveConnections/${ADMIN}`);
  docs.delete(`driveConnections/${ADMIN}`);
  const FID = "1PublicFolder0001", url = `https://drive.google.com/drive/folders/${FID}?usp=sharing`;
  const link = (uid, body = { url }) => call(review, "footage-link", uid, { contentId: "l1", ...body });
  assert.deepEqual([(await link(ADMIN)).status, (await link(ADMIN)).error], [503, "link-setup"], "the server has no identity set");
  Object.assign(process.env, { FIREBASE_ADMIN_CLIENT_EMAIL: "robot@x.test", FIREBASE_ADMIN_PRIVATE_KEY: crypto.generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } }).privateKey });
  drive.set(FID, { id: FID, name: "Syuting vlog", mimeType: "application/vnd.google-apps.folder", parents: [] });
  assert.equal((await link(ADMIN)).error, "link-private", "not shared by link");
  drive.get(FID).public = true;
  const a = browserUpload(FID, "IMG_1.MOV"), b = browserUpload(FID, "IMG_2.MOV");
  assert.equal((await link("dodi")).error, "not-team");
  // A client's brand: Wepeka may, the client's side may not; Quatro's never.
  docs.set("brands/pm", { ownerId: ADMIN, name: "Pinter Mandarin", members: { budi: { role: "viewer", klien: true, name: "Budi" } }, memberIds: ["budi"] });
  docs.set("content/p1", { ownerId: ADMIN, brandId: "pm", title: "Tato", status: "production" });
  assert.equal((await call(review, "footage-link", "budi", { contentId: "p1", url })).error, "not-team");
  assert.equal((await call(review, "footage-link", ADMIN, { contentId: "p1", url })).count, 2);
  assert.equal((await call(review, "footage-key", ADMIN, { contentId: "p1", link: true })).accessToken, "robot");
  assert.equal((await call(review, "footage-key", "budi", { contentId: "p1", link: true })).error, "private");
  assert.equal((await call(review, "footage-unlink", "budi", { contentId: "p1" })).error, "not-team");
  assert.equal((await call(review, "footage-unlink", ADMIN, { contentId: "p1" })).status, 200);
  docs.get("brands/pm").name = "Quatro Kids Club";
  assert.equal((await call(review, "footage-link", ADMIN, { contentId: "p1", url })).error, "link-off");
  for (const k of ["brands/pm", "content/p1"]) docs.delete(k);
  assert.equal((await link(ADMIN, {})).error, "link-none", "nothing to read again yet");
  const on = await link("nave");
  assert.deepEqual([on.status, on.link, on.name, on.count], [200, FID, "Syuting vlog", 2]);
  assert.deepEqual(docs.get("content/l1").footage.files.map((f) => [f.id, f.link, f.who]), [[a, true, "Nave"], [b, true, "Nave"]]);

  // Read again: one more in, one out; nothing changed writes nothing.
  drive.delete(a);
  const c = browserUpload(FID, "IMG_3.MOV");
  assert.equal((await link(ADMIN, {})).added, 1);
  assert.deepEqual(docs.get("content/l1").footage.files.map((f) => f.id), [b, c]);
  const at = docs.get("content/l1").updatedAt;
  await new Promise((r) => setTimeout(r, 5));
  assert.equal((await link(ADMIN, {})).added, 0);
  assert.equal(docs.get("content/l1").updatedAt, at);

  // Copying: Brandlab's own identity, not anyone's Drive. Not for a plain editor.
  const key = await call(review, "footage-key", "nave", { contentId: "l1", link: true });
  assert.equal(key.accessToken, "robot");
  assert.equal((await call(review, "footage-key", "dodi", { contentId: "l1", link: true })).error, "private");

  // Never deleted from here; letting go leaves the folder alone.
  assert.equal((await call(review, "footage-remove", ADMIN, { contentId: "l1", id: b })).error, "linked");
  assert.equal((await call(review, "footage-unlink", "dodi", { contentId: "l1" })).error, "not-team");
  assert.equal((await call(review, "footage-unlink", ADMIN, { contentId: "l1" })).status, 200);
  assert.deepEqual([docs.get("content/l1").footage.files, docs.get("content/l1").footage.link, drive.has(b)], [[], undefined, true]);
  if (had) docs.set(`driveConnections/${ADMIN}`, had);
});

// The client gives one folder link and connects nothing (owner, 2026-12-28).
test("the client's folder by link: cuts and footage land in it, and Wepeka's key stays with Wepeka", async () => {
  const had = docs.get(`driveConnections/${ADMIN}`);
  docs.delete(`driveConnections/${ADMIN}`);
  const CF = "1ClientFolder0001", url = `https://drive.google.com/drive/folders/${CF}?usp=drive_link`;
  docs.set("brands/pf", { ownerId: ADMIN, name: "Pinter Mandarin", editor: { uid: "dodi", name: "Dodi" }, members: { lao: { role: "viewer", klien: true, name: "Lao" }, nave: { role: "editor", tim: true, name: "Nave" }, dodi: { role: "editor", name: "Dodi" }, sari: { role: "viewer" } }, memberIds: ["lao", "nave", "dodi", "sari"] });
  docs.set("content/f1", { ownerId: ADMIN, brandId: "pf", title: "Nyari bank", status: "editing", posting: { versions: [{ id: "a", n: 0, status: "pending", kind: "video" }, { id: "b", n: 1, status: "pending", kind: "video" }], notes: [] } });
  const link = (uid, u = url) => call(review, "client-link", uid, { brandId: "pf", url: u });
  const upload = (uid, versionId = "a") => call(review, "upload", uid, { contentId: "f1", versionId, code: "PM-68", files });
  drive.set(CF, { id: CF, name: "Dari Wepeka", mimeType: "application/vnd.google-apps.folder", parents: [], theirs: true });

  // Who, and each way the folder can be wrong. Nothing is saved until it works.
  for (const uid of ["dodi", "sari", "stranger"]) assert.equal((await link(uid)).error, "not-team", uid);
  assert.equal((await link(ADMIN, "https://drive.google.com/file/d/1abcdefghijklmnop/view")).error, "link-file");
  assert.equal((await link(ADMIN)).error, "link-private", "not shared by link");
  drive.get(CF).public = true;
  assert.equal((await link(ADMIN)).error, "own-off", "Wepeka's own Drive isn't connected");
  docs.set(`driveConnections/${ADMIN}`, { refresh: seal("1//w"), email: "w@gmail.test" });
  assert.equal((await link(ADMIN)).error, "link-view", "shared to look at, not to edit");
  drive.get(CF).driveId = "0ACompany";
  assert.equal((await link(ADMIN)).error, "link-company");
  delete drive.get(CF).driveId;
  assert.equal(docs.get("brands/pf").clientFolder, undefined);
  assert.equal((await upload(ADMIN)).error, "drive-off", "still nowhere to send to");
  drive.get(CF).editable = true;
  assert.deepEqual([(await link("nave")).name, docs.get("brands/pf").clientFolder.id, docs.get("brands/pf").clientFolder.by], ["Dari Wepeka", CF, "nave"]);
  assert.ok(![...drive.values()].some((f) => f.parents?.includes(CF)), "nothing left behind from trying");

  // The client says it themselves (2026-12-30): the same checks, only on
  // their own brand, never on Quatro's, and no key comes back with it.
  docs.get("brands/pf").clientFolder = null;
  assert.equal((await link("lao", "https://drive.google.com/file/d/1abcdefghijklmnop/view")).error, "link-file");
  const mine = await link("lao");
  assert.deepEqual([mine.status, mine.name, mine.accessToken, docs.get("brands/pf").clientFolder.id, docs.get("brands/pf").clientFolder.by], [200, "Dari Wepeka", undefined, CF, "lao"]);
  assert.equal((await call(review, "client-unlink", "lao", { brandId: "pf" })).status, 200);
  assert.equal(docs.get("brands/pf").clientFolder, null);
  assert.equal((await link("lao")).status, 200, "and again");
  docs.set("brands/pf-other", { ownerId: ADMIN, name: "Kopi Lain", members: { mira: { role: "viewer", klien: true } }, memberIds: ["mira"] });
  docs.set("brands/pf-quatro", { ownerId: ADMIN, name: "Quatro Piano", members: { lao: { role: "viewer", klien: true } }, memberIds: ["lao"] });
  docs.set("brands/pf-owen", { ownerId: "owen", name: "Kopi Owen", members: { lao: { role: "viewer", klien: true } }, memberIds: ["lao"] });
  docs.set("brands/pf-paused", { ownerId: ADMIN, name: "Kopi Off", members: { lao: { role: "viewer", klien: true, disabled: true } }, memberIds: ["lao"] });
  for (const [id, why] of [["pf-other", "not-team"], ["pf-quatro", "link-off"], ["pf-owen", "not-team"], ["pf-paused", "not-team"]]) {
    for (const action of ["client-link", "client-unlink"]) assert.equal((await call(review, action, "lao", { brandId: id, url })).error, why, `${id} ${action}`);
    assert.equal(docs.get(`brands/${id}`).clientFolder, undefined, id);
  }

  // A cut: straight into a folder of the piece, in the client's folder.
  assert.equal((await upload("dodi")).error, "link-team", "the brand's editor doesn't get Wepeka's key");
  const up = await upload(ADMIN);
  assert.deepEqual([up.status, up.accessToken, drive.get(up.folderId).name, drive.get(up.folderId).parents], [200, "tok", "PM-68 · Nyari bank", [CF]]);
  assert.deepEqual([docs.get("content/f1").posting.clientFolder, docs.get("content/f1").posting.clientFolderIn], [up.folderId, CF]);
  const fa = browserUpload(up.folderId, up.names[0]);
  assert.equal((await call(review, "send", ADMIN, { contentId: "f1", versionId: "a", kind: "video", code: "PM-68", drive: [fa] })).status, 200);
  assert.equal(docs.get("content/f1").posting.client.status, "waiting");

  // The client watches as anyone with the link does: never with Wepeka's key.
  for (const uid of ["lao", "dodi", ADMIN]) assert.equal((await call(review, "view-key", uid, { brandId: "pf" })).accessToken, "robot", uid);
  assert.equal((await call(review, "view-key", "sari", { brandId: "pf" })).error, "not-client");

  // The next cut into the same folder, also after the client moved it; approved: the older one goes.
  drive.get(up.folderId).parents = ["elsewhere"];
  const up2 = await upload("nave", "b");
  assert.equal(up2.folderId, up.folderId);
  const fb = browserUpload(up2.folderId, up2.names[0]);
  await call(review, "send", "nave", { contentId: "f1", versionId: "b", kind: "video", code: "PM-68", drive: [fb] });
  assert.equal((await call(review, "decide", "lao", { contentId: "f1", versionId: "b", verdict: "approve" })).status, 200);
  assert.deepEqual([drive.has(fa), drive.get(fb).name], [false, "PM-68 · FINAL.mp4"]);

  // The shoot's clips: beside the cuts, on Wepeka's key; the client and an editor can't get it.
  const clips = [{ name: "IMG_1.MOV", type: "video/quicktime", size: 2 * 1024 ** 3 }];
  docs.set("content/f2", { ownerId: ADMIN, brandId: "pf", title: "Tebak gabungan", status: "production" });
  const start = (uid) => call(review, "footage-start", uid, { contentId: "f2", code: "PM-69", files: clips });
  for (const uid of ["lao", "dodi", "sari"]) assert.equal((await start(uid)).error, "not-team", uid);
  const st = await start(ADMIN);
  const path = [];
  for (let f = drive.get(st.folderId); f; f = drive.get(f.parents[0])) path.unshift(f.name);
  assert.deepEqual(path, ["Dari Wepeka", "PM-69 · Tebak gabungan", "Footage"]);
  const clip = browserUpload(st.folderId, st.names[0]);
  assert.equal((await call(review, "footage-add", ADMIN, { contentId: "f2", ids: [clip] })).added, 1);
  let c = docs.get("content/f2");
  assert.deepEqual([c.footage.folderIn, c.footage.files[0].drive, c.posting.clientFolderIn], [CF, ADMIN, CF]);
  assert.equal((await start(ADMIN)).folderId, st.folderId, "same folder next time");
  assert.equal((await call(review, "footage-key", "nave", { contentId: "f2", own: true })).accessToken, "tok");
  for (const uid of ["lao", "dodi"]) assert.ok((await call(review, "footage-key", uid, { contentId: "f2", own: true })).error, uid);
  assert.equal((await call(review, "footage-remove", ADMIN, { contentId: "f2", id: clip })).status, 200);
  assert.ok(!drive.has(clip));

  // The client takes the folder back: said plainly, the brand keeps its setting.
  drive.get(CF).editable = false;
  docs.set("content/f3", { ownerId: ADMIN, brandId: "pf", title: "Baru", status: "production" });
  assert.equal((await call(review, "footage-start", ADMIN, { contentId: "f3", code: "PM-70", files: clips })).error, "folder-off");
  drive.get(CF).editable = true;

  // Another folder: the piece gets a new one there.
  const CF2 = "1ClientFolder0002";
  drive.set(CF2, { id: CF2, name: "Folder baru", mimeType: "application/vnd.google-apps.folder", parents: [], theirs: true, public: true, editable: true });
  assert.equal((await link(ADMIN, `https://drive.google.com/drive/folders/${CF2}`)).folder, CF2);
  const moved = await start(ADMIN);
  assert.equal(drive.get(drive.get(moved.folderId).parents[0]).parents[0], CF2);

  // Let go, by Wepeka or the client; the client then connects their Drive: theirs, as before.
  for (const uid of ["dodi", "sari", "stranger"]) assert.equal((await call(review, "client-unlink", uid, { brandId: "pf" })).error, "not-team", uid);
  assert.equal((await call(review, "client-unlink", ADMIN, { brandId: "pf" })).status, 200);
  assert.equal((await start(ADMIN)).error, "drive-off");
  docs.set("driveConnections/lao", { refresh: seal("1//l"), email: "lao@gmail.test" });
  docs.get("brands/pf").clientDrive = { uid: "lao", email: "lao@gmail.test", at: 1 };
  assert.equal((await link(ADMIN)).error, "drive-on");
  const theirs = await start("lao");
  c = docs.get("content/f2");
  assert.deepEqual([theirs.status, c.footage.drive, c.footage.folderIn], [200, "", ""]);

  // Quatro never, even with a folder left on the brand.
  Object.assign(docs.get("brands/pf"), { name: "Quatro Kids Club", clientDrive: null, clientFolder: { id: CF, name: "x" } });
  assert.equal((await link(ADMIN)).error, "link-off");
  assert.equal((await upload(ADMIN)).error, "drive-off");
  assert.equal((await call(review, "view-key", "lao", { brandId: "pf" })).error, "drive-off");
  for (const k of ["brands/pf", "content/f1", "content/f2", "content/f3", "driveConnections/lao"]) docs.delete(k);
  if (had) docs.set(`driveConnections/${ADMIN}`, had);
});

test("access taken away in Google: the brand forgets the client's Drive", async () => {
  revoked = true;
  const r = await call(review, "upload", ADMIN, { contentId: "c1", versionId: "b", code: "QN-1", files });
  assert.deepEqual([r.status, r.error], [409, "drive-off"]);
  assert.equal(docs.get("brands/q").clientDrive, null);
  assert.ok(!docs.has("driveConnections/rina"));
  revoked = false;
});

test("a client whose access was turned off can't act any more", async () => {
  docs.get("brands/q").members.rina.disabled = true;
  docs.get("content/c1").posting.client = { versionId: "b", status: "waiting" };
  assert.equal((await call(review, "decide", "rina", { contentId: "c1", versionId: "b", verdict: "approve" })).error, "not-client");
});

// Every owner's Klien (owner, 2026-11-24: "aku mau ada pilihan role client
// juga, ini baru bisa masuk di brandlab kalau di setujui tim dulu videonya"):
// a cut goes to the client only once the team approved it; the client then
// watches it in their own Drive, notes or approves.
test("any owner: only a team-approved cut goes to the Klien, who then approves it", async () => {
  revoked = false;
  docs.set("accounts/owen", { status: "active", plan: "pro", subscriptionExpiresAt: Date.now() + 30 * 86400000 });
  docs.set("brands/k", { ownerId: "owen", name: "Kopi Owen", members: { kiki: { role: "viewer", klien: true, preset: "klien", name: "Kiki (klien)" }, edo: { role: "editor", preset: "smm", name: "Edo" } }, memberIds: ["kiki", "edo"] });
  docs.set("memberships/kiki", { ownerIds: ["owen"], brands: { k: { ownerId: "owen", role: "viewer", klien: true } } });
  docs.set("content/k1", { ownerId: "owen", brandId: "k", title: "Promo Owen", status: "editing", posting: { versions: [{ id: "x", n: 0, status: "pending", kind: "video" }, { id: "y", n: 1, status: "approved", kind: "video" }], finalId: "y", notes: [] } });
  // The Klien connects their own Drive (any owner's Klien may now).
  const started = await call(driveApi, "start", "kiki", { ret: "#/brand/k/content/antrean" });
  assert.ok(started.url, "a Klien without a plan of their own may connect Drive");
  docs.set("driveConnections/kiki", { refresh: seal("1//k"), email: "kiki@gmail.test" });
  docs.set("brands/k", { ...docs.get("brands/k"), clientDrive: { uid: "kiki", email: "kiki@gmail.test", at: 1 } });
  // Not yet approved by the team: refused.
  assert.equal((await call(review, "upload", "owen", { contentId: "k1", versionId: "x", code: "KO-1", files })).error, "not-approved");
  // A teammate isn't the piece's owner.
  assert.equal((await call(review, "upload", "edo", { contentId: "k1", versionId: "y", code: "KO-1", files })).error, "owner");
  // The approved cut: into the Klien's Drive, then recorded.
  const slot = await call(review, "upload", "owen", { contentId: "k1", versionId: "y", code: "KO-1", files });
  assert.equal(slot.status, 200);
  const fileId = browserUpload(slot.folderId, slot.names[0]);
  assert.equal((await call(review, "send", "owen", { contentId: "k1", versionId: "y", code: "KO-1", kind: "video", drive: [fileId] })).status, 200);
  assert.equal(docs.get("content/k1").posting.client.status, "waiting");
  // A teammate isn't the Klien on someone else's brand.
  assert.equal((await call(review, "decide", "edo", { contentId: "k1", versionId: "y", verdict: "approve" })).error, "not-client");
  // The Klien approves.
  assert.equal((await call(review, "decide", "kiki", { contentId: "k1", versionId: "y", verdict: "approve" })).status, 200);
  assert.equal(docs.get("content/k1").posting.client.status, "approved");
  // An owner whose plan lapsed can't send.
  docs.set("accounts/owen", { status: "expired", plan: "pro" });
  assert.equal((await call(review, "upload", "owen", { contentId: "k1", versionId: "y", code: "KO-1", files })).error, "inactive");
});
