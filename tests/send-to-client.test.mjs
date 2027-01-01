// "Kirim ke klien" from a teammate's laptop (2027-01-01: "aku kok nggak bisa
// kirim ke klien di brandlab"): the cut is in the laptop's folder AND has its
// automatic copy in Wepeka's Drive. It goes out from the folder; the copy is
// for when the file isn't there. Wepeka's Mac and a cut with no folder stay
// as they were.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { __docs, __reset } from "./stubs/firebase-firestore.js";
import * as store from "../js/store.js";
import { auth } from "../js/firebase.js";
import { ADMIN_UIDS } from "../js/account.js";
import * as P from "../js/posting.js";

const W = ADMIN_UIDS[0];
const flush = () => new Promise((r) => setTimeout(r, 5));

// ---- fakes: the saved folder, and Google Drive ------------------------------
const saved = new Map();
globalThis.indexedDB = {
  open() {
    const req = {};
    const db = { transaction() {
      const tx = {};
      tx.objectStore = () => ({ get: (k) => ({ result: saved.get(k) }), put: (v, k) => { saved.set(k, v); return { result: k }; }, createObjectStore() {} });
      setTimeout(() => tx.oncomplete?.());
      return tx;
    } };
    setTimeout(() => { req.result = db; req.onsuccess?.(); });
    return req;
  },
};
const folder = (files) => {
  const dir = (prefix, name) => ({
    kind: "directory", name,
    queryPermission: async () => "granted",
    async *values() { /* nothing new to take in */ },
    async getDirectoryHandle(n) { return dir(`${prefix}${n}/`, n); },
    async getFileHandle(n, opts = {}) {
      const path = `${prefix}${n}`;
      if (!(path in files) && !opts.create) throw new DOMException("not found", "NotFoundError");
      return { kind: "file", name: n, getFile: async () => new File([files[path] ?? ""], n, { lastModified: 1 }), createWritable: async () => ({ async write(d) { files[path] = d; }, async close() {} }) };
    },
  });
  return dir("", "Brandlab Outbox");
};
window.showDirectoryPicker = async () => folder({});
let drive = {}; // file id → its bytes
let asked = []; // what was asked of Drive
const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input?.url || input);
  if (url.startsWith("blob:") || url.startsWith("data:")) return real(input, init);
  if (url.startsWith("/api/review/view-key")) return Response.json({ accessToken: "team", expiresIn: 3600 });
  if (url.startsWith("/api/drive/token")) return Response.json({ error: "not-connected" }, { status: 404 });
  const id = /drive\/v3\/files\/([^?]+)/.exec(url)?.[1];
  if (id) {
    asked.push(id);
    return drive[id] ? new Response(drive[id], { headers: { "content-type": "video/mp4" } }) : Response.json({ error: "notFound" }, { status: 404 });
  }
  return Response.json({}, { status: 404 });
};
const read = async (files) => Promise.all(files.map((f) => f.text()));

async function signIn(uid, files) {
  __docs.set("brands/b-q", {
    id: "b-q", ownerId: W, name: "Quatro", createdAt: 1, memberIds: ["u-steffi"], ownerName: "Wepeka", editor: { uid: "u-steffi", name: "Steffi" },
    members: { "u-steffi": { role: "editor", preset: "admin", tim: true, name: "Steffi" } },
  });
  await store.initStore(uid);
  await flush();
  auth.currentUser = { uid, getIdToken: async () => "t" };
  saved.set("root", folder(files));
  assert.equal((await P.ensureOutbox(true)).connected, true);
}
const KEY = "Quatro/QKC-170 Konser";
const piece = (v, local = { key: KEY, by: "u-steffi" }) => ({ id: "c1", brandId: "b-q", title: "Konser", posting: { ...(local ? { local } : {}), cover: "cover.jpg", notes: [], versions: [v] } });

beforeEach(() => { __reset(); drive = {}; asked = []; });

test("her cut, already copied into Wepeka's Drive: sent from her folder, Drive isn't asked", async () => {
  const was = auth.currentUser;
  try {
    await signIn("u-steffi", { [`${KEY}/v1.mp4`]: "her video", [`${KEY}/cover.jpg`]: "still" });
    drive = { d1: "the copy" };
    const v = { id: "a", n: 0, kind: "video", status: "pending", local: { file: "v1.mp4", by: "u-steffi" }, drive: { id: "d1", ext: "mp4", copy: true, by: W } };
    const c = piece(v);
    assert.equal(P.holdsHere(c, v), true);
    const out = await P.cutFilesToSend(c, v);
    assert.deepEqual(await read(out.files), ["her video"]);
    assert.equal(out.files[0].name, "v1.mp4");
    assert.deepEqual(asked, []);
  } finally { auth.currentUser = was; }
});

test("her carousel: every slide from the folder, in order", async () => {
  const was = auth.currentUser;
  try {
    await signIn("u-steffi", { [`${KEY}/v1/01.png`]: "one", [`${KEY}/v1/02.png`]: "two" });
    const v = { id: "a", n: 0, kind: "set", status: "pending", local: { file: "v1", slides: ["01.png", "02.png"], by: "u-steffi" }, driveFiles: [{ id: "s1", name: "1.png" }, { id: "s2", name: "2.png" }], driveBy: W };
    const out = await P.cutFilesToSend(piece(v), v);
    assert.deepEqual(await read(out.files), ["one", "two"]);
    assert.equal(out.poster, null);
    assert.deepEqual(asked, []);
  } finally { auth.currentUser = was; }
});

test("the file left the folder: its Drive copy goes instead; with no copy it says so", async () => {
  const was = auth.currentUser;
  try {
    await signIn("u-steffi", {});
    drive = { d2: "the copy" };
    const v = { id: "a", n: 0, kind: "video", status: "pending", local: { file: "v1.mp4", by: "u-steffi" }, drive: { id: "d2", ext: "mp4", copy: true, by: W } };
    const out = await P.cutFilesToSend(piece(v), v);
    assert.deepEqual(await read(out.files), ["the copy"]);
    assert.match(out.files[0].name, /\.mp4$/);
    assert.deepEqual(asked, ["d2"], "a real id, never 'undefined'");
    const { drive: _, ...alone } = v;
    await assert.rejects(P.cutFilesToSend(piece(alone), alone), { name: "NotFoundError" });
  } finally { auth.currentUser = was; }
});

test("a cut made on Wepeka's Mac, sent by a teammate: still from its Drive copy", async () => {
  const was = auth.currentUser;
  try {
    await signIn("u-steffi", { [`${KEY}/v1.mp4`]: "not this one" });
    drive = { d3: "the Mac's cut" };
    const v = { id: "a", n: 0, kind: "video", status: "pending", local: { file: "v1.mp4" }, drive: { id: "d3", ext: "mp4", copy: true } };
    const c = piece(v, { key: KEY });
    assert.equal(P.holdsHere(c, v), false);
    assert.deepEqual(await read((await P.cutFilesToSend(c, v)).files), ["the Mac's cut"]);
    assert.deepEqual(asked, ["d3"]);
  } finally { auth.currentUser = was; }
});

test("Wepeka's Mac: from the folder, as before", async () => {
  const was = auth.currentUser;
  try {
    await signIn(W, { [`${KEY}/v1.mp4`]: "the Mac's cut", [`${KEY}/cover.jpg`]: "still" });
    const v = { id: "a", n: 0, kind: "video", status: "pending", local: { file: "v1.mp4" }, drive: { id: "d4", ext: "mp4", copy: true } };
    assert.deepEqual(await read((await P.cutFilesToSend(piece(v, { key: KEY }), v)).files), ["the Mac's cut"]);
    assert.deepEqual(asked, []);
  } finally { auth.currentUser = was; }
});

// Since Creator and Antrean became one page (2026-12-30) an approved cut
// opens on Upload, where the client's box wasn't.
test("the box that sends to the client is on Upload too, until the client approved that cut", async () => {
  const was = auth.currentUser;
  try {
    const owner = "u-rina";
    const brand = (over = {}) => ({
      id: "b-r", ownerId: owner, name: "Rina Kopi", createdAt: 1, memberIds: ["u-klien", "u-staf"], ownerName: "Rina",
      members: { "u-klien": { role: "editor", klien: true, name: "Klien" }, "u-staf": { role: "editor", name: "Staf" } }, ...over,
    });
    __docs.set("brands/b-r", brand());
    __docs.set("brands/b-none", brand({ id: "b-none", memberIds: ["u-staf"], members: { "u-staf": { role: "editor", name: "Staf" } } }));
    await store.initStore(owner);
    await flush();
    auth.currentUser = { uid: owner, getIdToken: async () => "t" };
    const v = { id: "a", n: 0, kind: "video", status: "approved", drive: { id: "d1", ext: "mp4" } };
    const c = { id: "c2", brandId: "b-r", title: "Kopi" };
    const p = (client) => ({ finalId: "a", versions: [v], notes: [], ...(client ? { client } : {}) });
    assert.equal(P.clientOnUpload(c, p(), v), true, "never sent: the button is here");
    assert.equal(P.clientOnUpload(c, p({ versionId: "a", status: "waiting" }), v), true, "waiting: says so");
    assert.equal(P.clientOnUpload(c, p({ versionId: "old", status: "approved" }), v), true, "they approved another cut");
    assert.equal(P.clientOnUpload(c, p({ versionId: "a", status: "approved" }), v), false, "approved: nothing left to do");
    assert.equal(P.clientOnUpload({ ...c, brandId: "b-none" }, p(), v), false, "a brand without a client sees no box");
    assert.equal(P.clientOnUpload(c, p(), undefined), false);
  } finally { auth.currentUser = was; }
});

test("the client's piece waits for their check: so it opens on the video; the team's own view doesn't", async () => {
  const was = auth.currentUser;
  try {
    const brand = {
      id: "b-k", ownerId: "u-rina", name: "Rina Kopi", createdAt: 1, memberIds: ["u-klien"], ownerName: "Rina",
      members: { "u-klien": { role: "viewer", klien: true, name: "Klien" } },
    };
    const v = { id: "a", n: 0, kind: "video", status: "approved", drive: { id: "d1", ext: "mp4" } };
    const c = (status) => ({ id: "c3", brandId: "b-k", title: "Kopi", status: "editing", posting: { finalId: "a", versions: [v], notes: [], ...(status ? { client: { versionId: "a", status } } : {}) } });
    __docs.set("brands/b-k", brand);
    __docs.set("memberships/u-klien", { ownerIds: ["u-rina"], brands: { "b-k": { ownerId: "u-rina", role: "viewer", klien: true, brandName: "Rina Kopi", ownerName: "Rina" } } });
    await store.initStore("u-klien");
    await flush();
    auth.currentUser = { uid: "u-klien", getIdToken: async () => "t" };
    assert.equal(P.isClientView(c()), true);
    assert.equal(P.waitsForMyCheck(c("waiting")), true);
    for (const s of ["approved", "revision", null]) assert.equal(P.waitsForMyCheck(c(s)), false, String(s));
    __reset();
    __docs.set("brands/b-k", brand);
    await store.initStore("u-rina");
    await flush();
    auth.currentUser = { uid: "u-rina", getIdToken: async () => "t" };
    assert.equal(P.waitsForMyCheck(c("waiting")), false, "the owner keeps opening on Upload");
  } finally { auth.currentUser = was; }
});
