// The thumbnail (2027-01-02: "di siap upload, orang bisa download thumbnail
// juga … dan bisa masukkan thumbnail yang dengan gampang juga di edit"): one
// per piece, whoever sets it and from where; the image in full goes to the
// piece's folder and Drive, and everything that takes it reads the same one.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { __docs, __reset } from "./stubs/firebase-firestore.js";
import * as store from "../js/store.js";
import { auth } from "../js/firebase.js";
import { ADMIN_UIDS } from "../js/account.js";
import * as T from "../js/thumbnail.js";
import * as P from "../js/posting.js";
import { planSync } from "../js/outbox-sync.js";

const W = ADMIN_UIDS[0];
const flush = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const SMALL = `data:image/jpeg;base64,${Buffer.from("small").toString("base64")}`;
const jpg = (text, name = "x.jpg") => new File([text], name, { type: "image/jpeg" });

// ---- fakes: a folder on the laptop, and Google Drive ------------------------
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
      return { kind: "file", name: n, getFile: async () => new File([files[path] ?? ""], n, { type: /\.jpg$/.test(n) ? "image/jpeg" : "", lastModified: 1 }), createWritable: async () => ({ async write(d) { files[path] = d; }, async close() {} }) };
    },
  });
  return dir("", "Brandlab Outbox");
};
window.showDirectoryPicker = async () => folder({});
let drive = {}, asked = [], keys = [];
const real = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = String(input?.url || input);
  if (url.startsWith("blob:") || url.startsWith("data:")) return real(input, init);
  if (url.startsWith("/api/review/view-key")) { keys.push(JSON.parse(init.body)); return Response.json({ accessToken: "team", expiresIn: 3600 }); }
  if (url.startsWith("/api/drive/token")) return Response.json({ accessToken: "own", expiresIn: 3600, email: "x@contoh.test" });
  const id = /drive\/v3\/files\/([^?]+)/.exec(url)?.[1];
  if (id) {
    asked.push(id);
    return drive[id] ? new Response(drive[id], { headers: { "content-type": "image/jpeg" } }) : Response.json({ error: "notFound" }, { status: 404 });
  }
  return Response.json({}, { status: 404 });
};

const cut = { id: "a", n: 0, kind: "video", status: "approved", at: Date.now(), drive: { id: "d1", ext: "mp4" } };
const KEY = "Kopi Pagi/KP-1 Menu";
const wepeka = () => __docs.set("brands/b-w", {
  id: "b-w", ownerId: W, name: "Kopi Pagi", createdAt: 1, memberIds: ["u-tim", "u-klien", "u-lihat"], ownerName: "Wepeka",
  members: { "u-tim": { role: "editor", preset: "admin", tim: true, name: "Tim" }, "u-klien": { role: "viewer", preset: "klien", klien: true, name: "Klien" }, "u-lihat": { role: "viewer", preset: "viewer", tim: true, name: "Lihat" } },
});
const own = (uid) => __docs.set("brands/b-o", { id: "b-o", ownerId: uid, name: "Roti Kita", createdAt: 1 });
const as = async (uid, fn) => {
  const was = auth.currentUser;
  await store.initStore(uid);
  await flush();
  auth.currentUser = { uid, getIdToken: async () => "t" };
  try { return await fn(); } finally { auth.currentUser = was; }
};
const c1 = (brandId, posting = {}, extra = {}) => ({ id: "c1", brandId, title: "Menu pagi", status: "scheduled", platform: "Instagram", format: "Reels", ...extra, posting: { type: "reels", versions: [cut], notes: [], finalId: "a", ...posting } });
const inFolder = (posting = {}) => ({ local: { key: KEY }, covers: ["cover-1.jpg"], cover: "cover-1.jpg", thumbFrom: "cover-1.jpg", versions: [{ id: "a", n: 0, kind: "video", status: "approved", at: Date.now(), local: { file: "v1.mp4" } }], ...posting });
const section = (c, opts) => P.thumbSectionHTML(c, c.posting, c.posting.versions[0], {}, opts);

beforeEach(() => { __reset(); drive = {}; asked = []; keys = []; });

// ---- the small parts ---------------------------------------------------------
test("the file's name: code and title, nothing a file name can't hold, the real extension", () => {
  assert.equal(T.thumbFileName({ code: "KP-12", title: "5 menu favorit" }), "KP-12 · 5 menu favorit · thumbnail.jpg");
  assert.equal(T.thumbFileName({ code: "KP-12", title: 'Mau ini/itu: "apa?" …', ext: "png" }), "KP-12 · Mau ini itu apa … · thumbnail.png");
  assert.equal(T.thumbFileName({ title: "Judul." }), "Judul · thumbnail.jpg");
  assert.equal(T.thumbFileName({}), "Konten · thumbnail.jpg");
  assert.ok(T.thumbFileName({ code: "KP-1", title: "a".repeat(300) }).length < 90);
  assert.equal(T.thumbExt(new File(["x"], "salah.jpg", { type: "image/png" })), "png", "a renamed file");
  assert.equal(T.thumbExt(new File(["x"], "a.JPEG")), "jpg");
});

test("only images the app can show and Instagram can take are let in", () => {
  for (const [name, type, ok] of [["a.jpg", "image/jpeg", true], ["a.png", "image/png", true], ["a.webp", "image/webp", true], ["a.png", "", true], ["a.mp4", "video/mp4", false], ["a.heic", "image/heic", false], ["a.jpg", "application/pdf", false]]) {
    assert.equal(T.isThumbFile(new File(["x"], name, { type })), ok, `${name} ${type}`);
  }
  assert.equal(T.isThumbFile(null), false);
});

test("a name of its own never answers the editor's thumbnail request", async () => {
  const { THUMB_RE } = await import("../js/outbox-sync.js");
  const name = T.coverNameFor(new File(["x"], "thumbnail-1.png", { type: "image/png" }));
  assert.match(name, /^cover-[a-z0-9]{6}\.png$/);
  assert.doesNotMatch(name, THUMB_RE);
});

test("set, pick another, take off: the fields always tell one story", () => {
  const set = T.withThumb({ versions: [], notes: [], covers: ["cover-1.jpg"], cover: "cover-1.jpg", coverFile: { id: "d", of: "cover-1.jpg" } }, "cover-new.jpg", { folder: true, at: 5 });
  assert.deepEqual([set.cover, set.thumbFrom, set.covers, set.coverFile, set.coverOff, set.coverAt], ["cover-new.jpg", "cover-new.jpg", ["cover-1.jpg", "cover-new.jpg"], null, false, 5]);
  const phone = T.withThumb({ versions: [], notes: [], covers: ["cover-1.jpg"], local: { key: KEY } }, "cover-hp.jpg");
  assert.deepEqual(phone.covers, ["cover-1.jpg"], "not in the folder yet");
  assert.equal(T.coverMissingHere(phone), true, "the laptop fetches it");
  assert.equal(T.coverMissingHere(T.withThumb({ covers: [] }, "x.jpg")), false, "no folder, nothing to fetch it into");
  const other = T.withCover({ ...set, coverFile: { id: "d", of: "cover-new.jpg" } }, "cover-1.jpg");
  assert.equal(other.coverFile, null, "Drive's copy is of the other one");
  const off = T.withoutThumb(set);
  assert.deepEqual([off.cover, off.thumbFrom, off.coverFile, off.coverOff], ["", "", null, true]);
  assert.deepEqual(off.covers, set.covers, "the folder's images stay");
  for (const x of [set, phone, other, off]) assert.ok(!Object.values(x).includes(undefined), "Firestore refuses undefined");
});

// ---- the folder sync ---------------------------------------------------------
const post = (over = {}) => ({ key: KEY, brand: "Kopi Pagi", code: "", title: "Menu", date: "", time: "", caption: "", type: "reels", versions: [{ file: "v1.mp4", kind: "video" }], covers: ["cover-1.jpg"], ...over });
const sync = (c, over) => planSync([post(over)], [{ id: "b-w", name: "Kopi Pagi" }], (k) => (k === KEY ? c : null)).update[0]?.patch.posting;
test("the folder sync never puts back a thumbnail somebody took off, and keeps one set on a phone", () => {
  const base = { id: "c1", brandId: "b-w", caption: "x" };
  const v = [{ id: "a", n: 0, local: { file: "v1.mp4" }, status: "pending" }];
  const off = sync({ ...base, posting: { local: { key: KEY }, versions: v, notes: [], covers: [], cover: "", coverOff: true } });
  assert.deepEqual(off.covers, ["cover-1.jpg"]);
  assert.equal(off.cover, "", "taken off by hand");
  assert.equal(sync({ ...base, posting: { local: { key: KEY }, versions: v, notes: [], covers: [], cover: "" } }).cover, "cover-1.jpg", "as before for everything else");
  assert.equal(sync({ ...base, posting: { local: { key: KEY }, versions: v, notes: [], covers: [], cover: "cover-hp.jpg", thumbFrom: "cover-hp.jpg" } }).cover, "cover-hp.jpg");
});

test("the editor's thumbnail gets picked, also over one uploaded by hand before", () => {
  const ask = { local: { key: KEY }, versions: [{ id: "a", n: 0, local: { file: "v1.mp4" }, status: "pending" }], notes: [], covers: ["cover-1.jpg"], cover: "cover-1.jpg", coverOff: true, coverFile: { id: "d", of: "cover-1.jpg" }, thumb: { status: "requested", had: ["cover-1.jpg"] } };
  const c = { id: "c1", brandId: "b-w", status: "editing", caption: "x", thumbnail: SMALL, posting: ask };
  const got = sync(c, { covers: ["cover-1.jpg", "thumbnail-1.jpg"] });
  assert.equal(got.cover, "thumbnail-1.jpg");
  assert.equal(got.thumb.status, "done");
  assert.equal(got.coverOff, false);
  assert.equal(got.coverFile, null);
  assert.equal(P.coverThumbWanted({ ...c, posting: got }), "thumbnail-1.jpg", "the piece's thumbnail follows it");
  const none = sync({ ...c, thumbnail: "" }, { covers: ["cover-1.jpg", "thumbnail-1.jpg"] });
  assert.ok(!("thumbFrom" in none), "no undefined field");
});

test("a cover from the folder goes up to Drive once, for pieces still in the works", () => {
  const now = Date.now();
  const c = (posting, extra) => ({ status: "editing", ...extra, posting: inFolder(posting) });
  assert.equal(P.coverUpWanted(c()), "cover-1.jpg");
  assert.equal(P.coverUpWanted(c({ coverFile: { id: "d", of: "cover-1.jpg" } })), null, "already there");
  assert.equal(P.coverUpWanted(c({ coverFile: { id: "d", of: "cover-0.jpg" } })), "cover-1.jpg", "another one is there");
  assert.equal(P.coverUpWanted(c({}, { status: "published" })), null);
  assert.equal(P.coverUpWanted(c({ cover: "" })), null);
  assert.equal(P.coverUpWanted(c({ versions: [{ id: "a", at: now - 60 * 864e5, local: { file: "v1.mp4" } }] })), null, "old pieces: no backlog");
  assert.equal(P.coverUpWanted({ status: "editing", posting: { cover: "x.jpg", thumbFrom: "x.jpg", covers: [], versions: [cut], notes: [] } }), null, "no folder");
});

// ---- what each person gets ---------------------------------------------------
test("Edit: an ordinary account, without the folder, adds, changes and removes its thumbnail", async () => {
  own("u-biasa");
  await as("u-biasa", async () => {
    const none = section(c1("b-o"), { frame: true });
    assert.match(none, /data-tn-drop/);
    assert.match(none, /Pilih gambar/);
    assert.match(none, /id="pst-cover-frame"/);
    assert.doesNotMatch(none, /pst-tn-remove|pst-th-open/, "nothing to remove, no editor to ask");
    const has = section(c1("b-o", { cover: "cover-x.jpg", thumbFrom: "cover-x.jpg" }, { thumbnail: SMALL }));
    assert.match(has, /<img src="data:image\/jpeg/);
    assert.match(has, /Ganti gambar/);
    assert.match(has, /id="pst-tn-remove"/);
    assert.doesNotMatch(has, /pst-cover-frame/, "no video on screen, no frame to take");
    // Before the first cut too; a carousel's cover is its first slide.
    assert.match(P.thumbSectionHTML(c1("b-o", { versions: [] }), { versions: [], notes: [] }, null), /Pilih gambar/);
    assert.equal(section(c1("b-o", { type: "carousel" })), "");
    assert.equal(section({ ...c1("b-o", { type: "" }), format: "Static Post" }), "");
  });
});

test("Edit: Wepeka's team changes it; someone who only looks sees it and can't", async () => {
  wepeka();
  await as("u-tim", async () => {
    assert.equal(P.mayThumb(c1("b-w")), true);
    assert.match(section(c1("b-w", inFolder(), { thumbnail: SMALL })), /pst-tn-remove/);
  });
  __reset(); wepeka();
  await as("u-lihat", async () => {
    assert.equal(P.mayThumb(c1("b-w")), false);
    const html = section(c1("b-w", { cover: "cover-x.jpg", thumbFrom: "cover-x.jpg" }, { thumbnail: SMALL }));
    assert.match(html, /<img src="data:/);
    assert.doesNotMatch(html, /data-tn-pick|data-tn-drop|pst-tn-remove|pst-cover-frame/);
    assert.equal(section(c1("b-w")), "", "nothing there, nothing shown");
  });
});

test("Upload: a button with words when there's a thumbnail; without one, the way to add it; a client only downloads", async () => {
  wepeka();
  await as(W, async () => {
    const has = P.thumbKitHTML(c1("b-w", { cover: "cover-x.jpg", thumbFrom: "cover-x.jpg" }, { thumbnail: SMALL }));
    assert.match(has, /data-u-cover="c1"[\s\S]*Unduh thumbnail/);
    assert.match(has, /data-u-thumb="c1"/);
    const none = P.thumbKitHTML(c1("b-w"));
    assert.doesNotMatch(none, /data-u-cover/, "no dead button");
    assert.match(none, /Belum ada thumbnail[\s\S]*Upload thumbnail/);
    assert.doesNotMatch(P.thumbKitHTML(c1("b-w", { type: "carousel" })), /Belum ada/, "a carousel needs none");
  });
  __reset(); wepeka();
  await as("u-klien", async () => {
    const has = P.thumbKitHTML(c1("b-w", { cover: "cover-x.jpg", thumbFrom: "cover-x.jpg" }, { thumbnail: SMALL }));
    assert.match(has, /data-u-cover/);
    assert.doesNotMatch(has, /data-u-thumb/);
    assert.equal(P.thumbKitHTML(c1("b-w")), "", "none yet: nothing to press");
  });
});

// ---- the file itself ---------------------------------------------------------
const text = async (f) => (f ? f.text() : null);
test("the download: full size from Drive, named by the title; the small one when Drive can't give it", async () => {
  own("u-biasa");
  await as("u-biasa", async () => {
    drive = { full1: "FULL" };
    const c = c1("b-o", { cover: "cover-x.jpg", thumbFrom: "cover-x.jpg", coverFile: { id: "full1", of: "cover-x.jpg", by: "u-biasa" } }, { thumbnail: SMALL });
    const f = await P.thumbFile(c);
    assert.equal(await text(f), "FULL");
    assert.match(f.name, /Menu pagi · thumbnail\.jpg$/);
    assert.equal(keys.length, 0, "her own Drive, no key asked");
    assert.equal(await text(await P.thumbFile({ ...c, posting: { ...c.posting, coverFile: { id: "gone", of: "cover-x.jpg" } } })), "small");
    asked = [];
    assert.equal(await text(await P.thumbFile({ ...c, posting: { ...c.posting, coverFile: { id: "full1", of: "cover-old.jpg" } } })), "small", "Drive's is of another thumbnail");
    assert.deepEqual(asked, []);
    // From before covers and thumbnails were one: what was uploaded by hand.
    assert.equal(await text(await P.thumbFile(c1("b-o", { cover: "cover-1.jpg", covers: ["cover-1.jpg"] }, { thumbnail: SMALL }))), "small");
    await assert.rejects(P.thumbFile(c1("b-o")), /no thumbnail/);
  });
});

test("the download: Wepeka's team reads it from Wepeka's Drive with a key; the client gets the one sent along, or the newer small one", async () => {
  wepeka();
  await as("u-tim", async () => {
    drive = { full2: "FULL" };
    const c = c1("b-w", { cover: "cover-x.jpg", thumbFrom: "cover-x.jpg", coverFile: { id: "full2", of: "cover-x.jpg" } }, { thumbnail: SMALL });
    assert.equal(await text(await P.thumbFile(c)), "FULL");
    assert.deepEqual(keys, [{ brandId: "b-w", of: W }]);
  });
  __reset(); wepeka();
  const b = __docs.get("brands/b-w");
  __docs.set("brands/b-w", { ...b, clientDrive: { uid: "u-klien", email: "k@contoh.test" } });
  await as("u-klien", async () => {
    drive = { still1: "SENT", full2: "FULL" };
    const sent = (coverAt) => c1("b-w", { cover: "cover-x.jpg", thumbFrom: "cover-x.jpg", coverAt, coverFile: { id: "full2", of: "cover-x.jpg" }, client: { versionId: "a", status: "approved" }, previews: { a: { kind: "video", at: 100, poster: "still1", drive: [{ id: "k1", name: "v.mp4" }] } } }, { thumbnail: SMALL });
    asked = [];
    assert.equal(await text(await P.thumbFile(sent(50))), "SENT");
    assert.equal(await text(await P.thumbFile(sent(200))), "small", "changed after it was sent");
    assert.equal(await text(await P.thumbFile(sent(undefined))), "small", "not known which one went along");
    assert.ok(!asked.includes("full2"), "never Wepeka's own Drive");
    assert.equal(T.newerThanSent(sent(200)), SMALL);
    assert.equal(T.newerThanSent(sent(50)), "");
  });
});

test("Wepeka's Mac: from the piece's folder; Kirim ke klien and Instagram take the same one", async () => {
  wepeka();
  await as(W, async () => {
    saved.set("root", folder({ [`${KEY}/v1.mp4`]: "video", [`${KEY}/cover-1.jpg`]: "IN FOLDER" }));
    assert.equal((await P.ensureOutbox(true)).connected, true);
    const c = c1("b-w", inFolder(), { thumbnail: SMALL });
    assert.match(section(c), /data-local-img="cover-1\.jpg"/);
    assert.equal(await text(await P.thumbFile(c)), "IN FOLDER");
    const v = c.posting.versions[0];
    assert.equal(await text((await P.cutFilesToSend(c, v)).poster), "IN FOLDER");
    // Set on the phone: not in the folder yet, so from Drive, else the small one.
    const phone = c1("b-w", inFolder({ cover: "cover-hp.jpg", thumbFrom: "cover-hp.jpg", coverFile: { id: "hp", of: "cover-hp.jpg" } }), { thumbnail: SMALL });
    drive = { hp: "FROM PHONE" };
    assert.equal(await text((await P.cutFilesToSend(phone, v)).poster), "FROM PHONE");
    assert.equal(T.smallInstead(phone), SMALL, "its tile meanwhile");
    assert.equal(T.smallInstead(c), "", "the folder's own cover");
    const noDrive = c1("b-w", inFolder({ cover: "cover-h2.jpg", thumbFrom: "cover-h2.jpg" }), { thumbnail: SMALL });
    assert.equal(await text((await P.cutFilesToSend(noDrive, v)).poster), "small");
    // Several covers in the folder: one tap each, the chosen one marked.
    const many = section(c1("b-w", inFolder({ covers: ["cover-1.jpg", "thumbnail-1.jpg"], thumb: { status: "done", file: "thumbnail-1.jpg" } }), { thumbnail: SMALL }));
    assert.match(many, /pst-cover is-on" data-cover="cover-1\.jpg"/);
    assert.match(many, /data-cover="thumbnail-1\.jpg"[\s\S]*?pst-cover-ed/);
    assert.match(many, /id="pst-th-open"/, "asking the editor stays");
  });
});

// ---- putting one in, start to finish -----------------------------------------
// A browser's image decoding isn't here: the picture comes out as SMALL.
const withImages = async (fn) => {
  const was = { FileReader: globalThis.FileReader, Image: globalThis.Image, create: document.createElement, xhr: globalThis.XMLHttpRequest, byId: document.getElementById };
  const el = () => ({ setAttribute() {}, appendChild() {}, remove() {}, classList: { add() {} } });
  document.getElementById = el; // where the toasts go
  globalThis.FileReader = class { readAsDataURL() { this.result = SMALL; setTimeout(() => this.onload()); } };
  globalThis.Image = class { constructor() { this.width = 1080; this.height = 1920; } set src(_) { setTimeout(() => this.onload()); } };
  document.createElement = (tag) => (tag === "canvas" ? { getContext: () => ({ drawImage() {} }), toDataURL: () => SMALL } : el());
  try { return await fn(); } finally { Object.assign(globalThis, { FileReader: was.FileReader, Image: was.Image, XMLHttpRequest: was.xhr }); document.createElement = was.create; document.getElementById = was.byId; }
};
test("an image picked: shown and chosen at once, the original in Drive next to the cuts", async () => {
  own("u-biasa");
  __docs.set("content/c1", { ...c1("b-o"), ownerId: "u-biasa" });
  const before = globalThis.fetch;
  const made = [];
  await as("u-biasa", () => withImages(async () => {
    globalThis.fetch = async (input, init = {}) => {
      const url = String(input?.url || input);
      if (url.includes("/upload/drive/v3/files")) { made.push(JSON.parse(init.body).name); return new Response("", { headers: { location: "https://up.test/1" } }); }
      if (url.startsWith("https://www.googleapis.com/drive/v3/files")) return Response.json(init.method === "POST" ? { id: "dir" } : { files: [] });
      return before(input, init);
    };
    let sentType = "";
    globalThis.XMLHttpRequest = class {
      upload = {}; open() {} setRequestHeader(k, v) { if (k === "content-type") sentType = v; }
      send() { setTimeout(() => { this.status = 200; this.responseText = JSON.stringify({ id: "full-9" }); this.onload(); }); }
    };
    try {
      let painted = 0;
      assert.equal(await P.setThumbnail("c1", new File(["ORIGINAL"], "Cover Canva.png", { type: "image/png" }), () => { painted++; }), true);
      const now = store.getContent("c1");
      assert.equal(now.thumbnail, SMALL);
      assert.match(now.posting.cover, /^cover-.*\.png$/);
      assert.equal(now.posting.thumbFrom, now.posting.cover);
      assert.ok(painted >= 1, "on screen before the upload is done");
      await flush(60);
      assert.deepEqual(store.getContent("c1").posting.coverFile, { id: "full-9", of: now.posting.cover, by: "u-biasa" });
      assert.match(made[0], /Menu pagi · thumbnail\.png$/);
      assert.equal(sentType, "image/png", "never stored as a video");
      assert.deepEqual(store.getContent("c1").posting.versions.map((v) => v.id), ["a"], "not a new cut");
      assert.equal(store.getContent("c1").status, "scheduled", "nor a step back");
      assert.equal(await P.setThumbnail("c1", new File(["x"], "a.mp4", { type: "video/mp4" })), false);
      assert.equal(store.getContent("c1").posting.cover, now.posting.cover);
    } finally { globalThis.fetch = before; }
  }));
});
