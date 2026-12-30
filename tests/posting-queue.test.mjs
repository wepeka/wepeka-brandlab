// Creator's gallery (js/views/content-finder.js, what was
// Antrean Video until 2026-12-29) and Siap Upload (js/views/posting-queue.js).
// What's past its date and still not up is IN the gallery, first, marked late
// (owner, 2026-11-12: "yang sudah terlambat pun masih bisa dilihat di semua").
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.TZ = "Asia/Jakarta";
globalThis.location ??= { hash: "#/", href: "http://localhost/", pathname: "/" };
globalThis.fetch = async () => {
  throw new Error("no network in tests");
};

const DAY = 86400000;

// Come back to the page with these picks (js/view-memory.js).
const kept = new Map();
globalThis.sessionStorage ??= { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
const comeBackWith = async (picks) => {
  const { arrive, remember } = await import("../js/view-memory.js");
  location.hash = "#/a";
  arrive("#/a");
  remember(picks);
  arrive("#/b");
  arrive("#/a");
};

test("Creator: one gallery by date, the late piece first and marked; posted pieces wait under Sudah tayang", async () => {
  const store = await import("../js/store.js");
  const { auth } = await import("../js/firebase.js");
  const { ADMIN_UIDS } = await import("../js/account.js");
  const { render } = await import("../js/views/content-finder.js");
  await store.initStore("test-uid-antrean");
  const day = (n) => store.localISODate(new Date(Date.now() + n * DAY));
  const b = store.createBrand({ name: "Kopi Pagi" });
  const cut = (status) => ({ type: "reels", versions: [{ id: "v1", n: 0, status, kind: "video" }], finalId: status === "approved" ? "v1" : null, notes: [] });
  store.createContent(b.id, { title: "Besok tayang", status: "production", scheduleDate: day(1), platform: "Instagram", format: "Reels", posting: cut("pending") });
  store.createContent(b.id, { title: "Kemarin belum naik", status: "editing", scheduleDate: day(-1), platform: "Instagram", format: "Reels", posting: { ...cut("pending"), time: "23:00" } });
  store.createContent(b.id, { title: "Kemarin sudah naik", status: "published", publishedDate: day(-1), scheduleDate: day(-1), platform: "Instagram", format: "Reels", posting: { ...cut("approved"), ig: { state: "published", byHand: true } } });
  const was = auth.currentUser;
  try {
    auth.currentUser = { uid: ADMIN_UIDS[0] };
    const root = { innerHTML: "", isConnected: true, querySelector: () => null, querySelectorAll: () => [], classList: { contains: () => false } };
    render(root, { brandId: b.id })?.();
    const html = root.innerHTML;
    const galleries = html.match(/<div class="pq-gal">/g) || [];
    assert.equal(galleries.length, 1, "one gallery");
    const tile = (title) => {
      const at = html.indexOf(title);
      assert.ok(at > 0, `${title} is in the gallery`);
      return html.slice(html.lastIndexOf("<article", at), html.indexOf("</article>", at));
    };
    assert.ok(html.indexOf("Kemarin belum naik") < html.indexOf("Besok tayang"), "the late piece comes first");
    assert.match(tile("Kemarin belum naik"), /class="pq-g [^"]*is-late/);
    assert.match(tile("Kemarin belum naik"), /pq-g-late">Terlambat</);
    assert.doesNotMatch(tile("Besok tayang"), /is-late/);
    // The newest cut pulls a piece to Edit, even one still marked Syuting.
    assert.doesNotMatch(html, /data-status="shoot"/, "no piece there: no button for it");
    assert.match(html, /data-status="review"[^>]*>[^]*?<b>2<\/b>/);
    assert.match(html, /data-status="all"[^>]*>[^]*?<b>2<\/b>/);
    // A posted piece stays under Sudah tayang.
    assert.match(html, /data-status="published"[^>]*>[^]*?<b>1<\/b>/);
    assert.doesNotMatch(html, /Kemarin sudah naik/);
  } finally {
    auth.currentUser = was;
  }
});

// Sent to the client or not, on every tile of a brand with a Klien (owner,
// 2026-11-14: "aku bingung di brandlab mana yang sudah aku kirim client yang
// mana yang belum, bisa kamu kasih tanda?").
test("Finder: each tile says whether its newest cut went to the client", async () => {
  const store = await import("../js/store.js");
  const { auth } = await import("../js/firebase.js");
  const { ADMIN_UIDS } = await import("../js/account.js");
  const { render } = await import("../js/views/content-finder.js");
  await store.initStore("test-uid-antrean-klien");
  const day = (n) => store.localISODate(new Date(Date.now() + n * DAY));
  const b = store.createBrand({ name: "Quatro" });
  store.updateBrand(b.id, { members: { "u-klien": { role: "viewer", klien: true, name: "Dessy" } }, memberIds: ["u-klien"] });
  const other = store.createBrand({ name: "Tanpa klien" });
  const v = (id, n, status) => ({ id, n, status, kind: "video" });
  const piece = (brandId, title, posting, extra = {}) => store.createContent(brandId, { title, status: "editing", scheduleDate: day(2), platform: "Instagram", format: "Reels", posting: { type: "reels", notes: [], finalId: null, ...posting }, ...extra });
  piece(b.id, "Belum pernah dikirim", { versions: [v("a1", 0, "pending")] });
  piece(b.id, "Terbaru sudah dikirim", { versions: [v("b1", 0, "revision"), v("b2", 1, "pending")], client: { versionId: "b2", status: "waiting", sentAt: Date.now() - 3600000 }, previews: { b1: { drive: [{ id: "d1" }] }, b2: { drive: [{ id: "d2" }] } } });
  piece(b.id, "Ada versi baru", { versions: [v("c1", 0, "revision"), v("c2", 1, "revision"), v("c3", 2, "pending")], client: { versionId: "c2", status: "revision", sentAt: Date.now() - 7200000 }, previews: { c2: { drive: [{ id: "d3" }] } } });
  piece(b.id, "Disetujui, belum dikirim", { versions: [v("i1", 0, "approved")], finalId: "i1" });
  piece(b.id, "Klien setuju", { versions: [v("e1", 0, "approved")], finalId: "e1", client: { versionId: "e1", status: "approved", sentAt: Date.now() - 9000000 } });
  piece(b.id, "Klien minta ubah", { versions: [v("f1", 0, "revision")], client: { versionId: "f1", status: "revision", sentAt: Date.now() - 9000000 } });
  piece(b.id, "Sudah naik", { versions: [v("g1", 0, "approved")], finalId: "g1", ig: { state: "published", byHand: true } }, { status: "published", publishedDate: day(-1), scheduleDate: day(-1) });
  piece(other.id, "Brand tanpa klien", { versions: [v("h1", 0, "pending")] });
  const was = auth.currentUser;
  try {
    auth.currentUser = { uid: ADMIN_UIDS[0] };
    const paint = (brandId) => {
      const root = { innerHTML: "", isConnected: true, querySelector: () => null, querySelectorAll: () => [], classList: { contains: () => false } };
      render(root, { brandId })?.();
      return root.innerHTML;
    };
    const html = paint(b.id);
    const tile = (title) => {
      const at = html.indexOf(title);
      assert.ok(at > 0, `${title} is in the gallery`);
      return html.slice(html.lastIndexOf("<article", at), html.indexOf("</article>", at));
    };
    // Where the status says it already, the tile doesn't say it twice.
    assert.match(tile("Belum pernah dikirim"), /fd-g-band">[^]*Perlu dicek</);
    assert.doesNotMatch(tile("Belum pernah dikirim"), /pq-g-cl/);
    assert.match(tile("Terbaru sudah dikirim"), /fd-g-band">[^]*Dicek klien</);
    assert.doesNotMatch(tile("Terbaru sudah dikirim"), /pq-g-cl/);
    assert.match(tile("Disetujui, belum dikirim"), /pq-g-cl is-none[^>]*>.*Belum dikirim ke klien</s);
    assert.match(tile("Ada versi baru"), /pq-g-cl is-newer[^>]*title="Klien masih memegang Revisi 1 \(dikirim [^)]+\); versi terbaru belum dikirim">.*Revisi 2 belum dikirim</s);
    assert.match(tile("Klien setuju"), /pq-g-cl is-sent is-approved[^>]*>.*Disetujui klien</s);
    assert.match(tile("Klien minta ubah"), /pq-g-cl is-sent is-revision[^>]*>.*Klien minta revisi</s);
    // Posted: done, no mark; a brand without a client: no mark at all.
    const posted = paint(b.id).includes("Sudah naik") ? tile("Sudah naik") : "";
    assert.doesNotMatch(posted, /pq-g-cl/);
    assert.doesNotMatch(paint(other.id), /pq-g-cl/);
  } finally {
    auth.currentUser = was;
  }
});

// Every account on its own brands (owner, 2026-11-16): the same gallery,
// Drive in the header, no Mac folder, clients, footage or "Dicek klien".
test("Finder: a customer's own brand gets the gallery with codes and Drive, without Wepeka's desk", async () => {
  const store = await import("../js/store.js");
  const { auth } = await import("../js/firebase.js");
  const { render } = await import("../js/views/content-finder.js");
  await store.initStore("u-customer-antrean");
  const day = (n) => store.localISODate(new Date(Date.now() + n * DAY));
  const b = store.createBrand({ name: "Kopi Pagi" });
  store.createContent(b.id, { title: "Video jendela", status: "editing", scheduleDate: day(2), platform: "Instagram", format: "Reels", posting: { type: "reels", notes: [], versions: [{ id: "v1", n: 0, status: "pending", kind: "video", drive: { id: "d1" } }] } });
  store.createContent(b.id, { title: "Belum ada video", status: "draft", scheduleDate: day(3), platform: "Instagram", format: "Reels" });
  const was = auth.currentUser;
  try {
    auth.currentUser = { uid: "u-customer-antrean" };
    const root = { innerHTML: "", isConnected: true, querySelector: () => null, querySelectorAll: () => [], classList: { contains: () => false } };
    render(root, { brandId: b.id })?.();
    const html = root.innerHTML;
    assert.match(html, /Video jendela/);
    assert.match(html, /Belum ada video/);
    assert.match(html, /class="pq-g-code"[^>]*>KP-\d+</, "each piece gets its code");
    const { toolItems } = await import("../js/views/video-tools.js");
    const { tabsOf } = await import("../js/views/content-finder.js");
    assert.ok(!toolItems(b.id, {}).some((x) => ["client", "editor", "folder"].includes(x.key)), "no Klien, Editor or Mac folder");
    assert.doesNotMatch(html, /data-status="(review|client|revision)"/, "working alone: nobody else checks the video");
    assert.deepEqual(tabsOf(b.id), ["list", "stats"], "no footage bank");
    assert.match(html, /class="fd-tabs"[^]*data-tab="list"[^]*Semua konten[^]*data-tab="stats"[^]*Statistik/, "the views stand on the page, not in a menu");
    assert.match(html, /id="fd-find"/, "the search is an icon until it is wanted");
    assert.doesNotMatch(html, /id="fd-search"/);
    // Working alone: the new cut is the one to post, nothing waits for a review.
    assert.match(html, /data-status="ready"[^>]*><span>Siap upload<\/span><b>1<\/b>/);
    assert.doesNotMatch(html, /Mulai review/);
    // Once a teammate works on the brand, the cut waits for a look.
    store.updateBrand(b.id, { memberIds: ["u-editor"], members: { "u-editor": { role: "editor", name: "Dodi" } } });
    render(root, { brandId: b.id })?.();
    assert.match(root.innerHTML, /Mulai review \(1\)/);
    assert.match(root.innerHTML, /class="fd-st +is-hot +" data-status="review"[^>]*><span>Perlu dicek<\/span><b>1<\/b>/);
  } finally {
    auth.currentUser = was;
  }
});

// Download on the tile (owner, 2026-11-14: "kasih tombol download video di
// brandlab di antreannya"): Wepeka's side, a tile with a cut it can read
// gets the button, labelled with the cut it saves; an empty tile doesn't.
test("Finder: a tile with a cut gets a download button for the IG pick (else the newest); no cut, no button", async () => {
  const store = await import("../js/store.js");
  const { auth } = await import("../js/firebase.js");
  const { ADMIN_UIDS } = await import("../js/account.js");
  const { render } = await import("../js/views/content-finder.js");
  const { canDownloadCut, downloadCutOf, ownDownloadLabel } = await import("../js/posting.js");
  await store.initStore("test-uid-antrean-dl");
  const day = (n) => store.localISODate(new Date(Date.now() + n * DAY));
  const b = store.createBrand({ name: "Kopi Unduh" });
  const v = (id, n, status, extra = {}) => ({ id, n, status, kind: "video", drive: { id: `d-${id}`, ext: "mp4" }, ...extra });
  const two = store.createContent(b.id, { title: "Dua versi", status: "editing", scheduleDate: day(2), platform: "Instagram", format: "Reels", posting: { type: "reels", versions: [v("a", 0, "revision"), v("b", 1, "pending")], finalId: null, notes: [] } });
  const picked = store.createContent(b.id, { title: "Sudah dipilih", status: "editing", scheduleDate: day(3), platform: "Instagram", format: "Reels", posting: { type: "reels", versions: [v("c", 0, "approved"), v("d", 1, "pending")], finalId: "c", notes: [] } });
  store.createContent(b.id, { title: "Belum ada cut", status: "draft", scheduleDate: day(4), platform: "Instagram", format: "Reels", posting: { type: "reels", versions: [], notes: [] } });
  const was = auth.currentUser;
  try {
    auth.currentUser = { uid: ADMIN_UIDS[0] };
    assert.equal(downloadCutOf(store.getContent(two.id)).id, "b", "no IG pick: the newest cut");
    assert.equal(downloadCutOf(store.getContent(picked.id)).id, "c", "the cut picked for Instagram");
    assert.equal(ownDownloadLabel(store.getContent(picked.id), downloadCutOf(store.getContent(picked.id))), "Unduh video · FINAL");
    // A Mac-folder cut needs the folder open in this browser (none in tests).
    assert.equal(canDownloadCut(store.getContent(two.id), { id: "x", n: 0, status: "pending", kind: "video", local: { file: "v1.mp4" } }), false);
    const root = { innerHTML: "", isConnected: true, querySelector: () => null, querySelectorAll: () => [], classList: { contains: () => false } };
    render(root, { brandId: b.id })?.();
    const html = root.innerHTML;
    const tile = (title) => {
      const at = html.indexOf(title);
      assert.ok(at > 0, `${title} is in the gallery`);
      return html.slice(html.lastIndexOf("<article", at), html.indexOf("</article>", at));
    };
    assert.match(tile("Dua versi"), /class="pq-g-dl" data-dl="[^"]+" data-vid="b"[^>]*aria-label="Unduh video · Revisi 1"/);
    assert.match(tile("Sudah dipilih"), /data-vid="c"[^>]*aria-label="Unduh video · FINAL"/);
    assert.doesNotMatch(tile("Belum ada cut"), /pq-g-dl/);
  } finally {
    auth.currentUser = was;
  }
});

// Siap upload (owner, 2026-11-24: "kalau orang sudah siap upload bisa
// download videonya langsung dari brandlab trs bisa copas caption dsb").
test("Siap Upload: only what's ready and not up yet, each with its file, its words and 'Sudah tayang'", async () => {
  const store = await import("../js/store.js");
  const { auth } = await import("../js/firebase.js");
  const { render } = await import("../js/views/posting-queue.js");
  const { uploadCutOf, hashtagsOf, markPostedByHand } = await import("../js/posting.js");
  await store.initStore("u-siap-upload");
  const day = (n) => store.localISODate(new Date(Date.now() + n * DAY));
  const b = store.createBrand({ name: "Kopi Siap" });
  const v = (id, n, status) => ({ id, n, status, kind: "video", drive: { id: `d-${id}`, ext: "mp4" } });
  const piece = (title, posting, extra = {}) => store.createContent(b.id, { title, status: "editing", scheduleDate: day(2), platform: "Instagram", format: "Reels", posting: { type: "reels", notes: [], finalId: null, ...posting }, ...extra });
  const ready = piece("Sudah disetujui", { versions: [v("a", 0, "revision"), v("b", 1, "approved")], finalId: "b" }, { caption: "Kopi baru!\n#kopi #pagi" });
  piece("Masih direvisi", { versions: [v("c", 0, "revision")] });
  piece("Belum ada video", { versions: [] });
  const posted = piece("Sudah naik", { versions: [v("e", 0, "approved")], finalId: "e", ig: { state: "published", byHand: true } }, { status: "published", publishedDate: day(-1) });
  const was = auth.currentUser;
  try {
    auth.currentUser = { uid: "u-siap-upload" };
    assert.equal(uploadCutOf(store.getContent(ready.id)).v.id, "b", "the approved cut");
    assert.equal(uploadCutOf(store.getContent(ready.id)).label, "Unduh video · FINAL");
    assert.deepEqual(hashtagsOf(store.getContent(ready.id).caption), ["#kopi", "#pagi"]);
    const root = { innerHTML: "", isConnected: true, querySelector: () => null, querySelectorAll: () => [], classList: { contains: () => false } };
    render(root, { brandId: b.id })?.();
    const html = root.innerHTML;
    assert.match(html, /class="pqu-list"/);
    assert.match(html, /Sudah disetujui/);
    assert.doesNotMatch(html, /Masih direvisi/);
    assert.doesNotMatch(html, /pqu-card[^]*Sudah naik/);
    assert.match(html, /data-u-dl="[^"]+"/, "a computer gets the download");
    assert.match(html, /Salin hashtag \(2\)/);
    assert.match(html, /data-u-posted=/);
    // "Sudah tayang": a post link is tidied, anything else refused.
    assert.equal(markPostedByHand(ready.id, "bukan link"), false);
    assert.equal(store.getContent(ready.id).status, "editing");
    assert.equal(markPostedByHand(ready.id, "https://www.instagram.com/reel/DAbc123xyz/?igsh=x"), true);
    const after = store.getContent(ready.id);
    assert.equal(after.status, "published");
    assert.equal(after.publishedUrl, "https://www.instagram.com/reel/DAbc123xyz/");
    assert.deepEqual([after.posting.ig.state, after.posting.ig.byHand], ["published", true]);
    assert.equal(store.getContent(posted.id).status, "published");
  } finally {
    auth.currentUser = was;
  }
});

// The same kit on Creator's Upload step (owner, 2026-11-24: "tampilan di
// create juga sama bisa download video dan upload").
test("upload kit: one component for Antrean and Creator — the cut, the cover, the title, caption and hashtags", async () => {
  const store = await import("../js/store.js");
  const { auth } = await import("../js/firebase.js");
  const { uploadKitHTML, uploadCopyHTML } = await import("../js/posting.js");
  await store.initStore("u-kit");
  const b = store.createBrand({ name: "Kopi Kit" });
  const v = (id, n, status) => ({ id, n, status, kind: "video", drive: { id: `d-${id}`, ext: "mp4" } });
  const withCover = store.createContent(b.id, { title: "Ada cover", status: "editing", platform: "Instagram", format: "Reels", caption: "Halo #kopi", thumbnail: "data:image/png;base64,AAAA", posting: { type: "reels", notes: [], versions: [v("a", 0, "approved")], finalId: "a" } });
  const noCut = store.createContent(b.id, { title: "Belum ada video", status: "editing", platform: "Instagram", format: "Reels", posting: { type: "reels", notes: [], versions: [] } });
  const was = auth.currentUser;
  try {
    auth.currentUser = { uid: "u-kit" };
    const kit = uploadKitHTML(store.getContent(withCover.id), { captionCopy: true });
    assert.match(kit, /data-u-dl="[^"]+"[^>]*><span>Unduh video · FINAL</);
    assert.match(kit, /data-u-cover=/);
    assert.match(kit, /data-u-copy="title"/);
    assert.match(kit, /data-u-copy="caption"/);
    assert.match(kit, /Salin hashtag \(1\)/);
    // No cut yet: says so instead of a dead button; no cover without one.
    const empty = uploadKitHTML(store.getContent(noCut.id));
    assert.doesNotMatch(empty, /data-u-dl|data-u-prep/);
    assert.match(empty, /pqu-nofile/);
    assert.doesNotMatch(empty, /data-u-cover/);
    assert.equal(uploadCopyHTML(store.getContent(noCut.id), "caption"), "", "nothing to copy");
  } finally {
    auth.currentUser = was;
  }
});

// The old Antrean's statuses and Creator's stages in ONE row (owner,
// 2026-12-30: "antrian yang lama ada yang belum dicek, sudah dicek dan
// lain-lain. Nah itu kamu gabungin").
test("Creator: every piece sits in exactly one chip, and the stage leads", async () => {
  const { slotOf, chipsOf } = await import("../js/views/content-finder.js");
  const at = (stage, state, client) => slotOf({ stage, state }, client);
  assert.deepEqual(["idea", "script", "shoot", "edit"].map((k) => at(k, "none")), ["idea", "script", "shoot", "edit"]);
  assert.deepEqual(["review", "client", "revision"].map((s) => at("edit", s)), ["review", "client", "revision"]);
  assert.deepEqual([at("upload", "ready"), at("upload", "none"), at("upload", "scheduled"), at("upload", "failed")], ["ready", "ready", "scheduled", "scheduled"]);
  assert.deepEqual([at("done", "none"), at("done", "ready"), at("upload", "published")], ["published", "published", "published"]);
  // Moved back to Syuting by hand: the stage wins over the cut it already has.
  assert.equal(at("shoot", "review"), "shoot");
  // The client's side says what they were sent, whatever the team is doing.
  assert.deepEqual([at("edit", "ready", true), at("edit", "client", true), at("edit", "none", true)], ["ready", "client", "making"]);
  const items = [{ slot: "idea" }, { slot: "review" }, { slot: "review" }, { slot: "published" }];
  // Only the statuses the brand has pieces in, in the order the work goes.
  const keys = (o) => chipsOf(items, o).map((x) => x.key);
  assert.deepEqual(keys(), ["idea", "review", "published"]);
  // A filter narrows the counts, not the row: it holds still while you search.
  assert.deepEqual(chipsOf([items[0]], { among: items }).map((x) => [x.key, x.n]), [["idea", 1], ["review", 0], ["published", 0]]);
  assert.deepEqual(chipsOf([], { among: [], keep: "shoot" }).map((x) => x.key), ["shoot"], "the picked one stays to be tapped off");
    assert.equal(chipsOf(items).reduce((n, x) => n + x.n, 0), items.length, "nobody counted twice or left out");
});

// "Dari jauh kita udah tahu itu apa" (owner, 2026-12-30): a picture and a
// colour of its own for every status. Blue used to mean both Script and
// Perlu dicek, orange both Syuting and Perlu revisi.
test("Creator: every status has its own picture and its own colour", async () => {
  const { statusArt } = await import("../js/status-art.js");
  const { statusHue, signOf } = await import("../js/views/video-tools.js");
  const all = ["idea", "script", "shoot", "edit", "review", "client", "revision", "ready", "scheduled", "published"];
  all.forEach((k) => assert.match(statusArt(k), /^<svg /, k));
  assert.equal(new Set(all.map(statusArt)).size, all.length);
  assert.equal(new Set(all.map((k) => statusHue(k).toLowerCase())).size, all.length);
  // Words everywhere; the picture only for the status that is picked (owner,
  // the same day: "bentuknya teks, tapi ketika kamu klik … muncul icon").
  const store = await import("../js/store.js");
  const { render } = await import("../js/views/content-finder.js");
  await store.initStore("u-status-words");
  const b = store.createBrand({ name: "Kopi Pagi" });
  store.createContent(b.id, { title: "Satu", status: "draft" });
  store.createContent(b.id, { title: "Dua", status: "idea" });
  const root = { innerHTML: "", isConnected: true, querySelector: () => null, querySelectorAll: () => [], classList: { contains: () => false } };
  await comeBackWith({});
  render(root, { brandId: b.id })?.();
  const row = () => root.innerHTML.match(/class="fd-sts"[^]*?<\/nav>|class="fd-sts"[^]*?(?=class="pq-gal")/)[0];
  assert.doesNotMatch(row(), /st-art/, "Semua: the row is words");
  // On a tile: small, in the corner, one each (owner, the same day: "ikon kecil di pojok kanan atas").
  assert.equal((root.innerHTML.match(/class="fd-sign fd-g-sign is-(script|idea)"><svg class="st-art"/g) || []).length, 2);
  assert.match(root.innerHTML, /fd-g-band"><span>Script</);
  // No picture yet: the title is the cover, not the stage again and again.
  assert.match(root.innerHTML, /class="fd-cv"[^>]*><b[^>]*>Satu<\/b><\/span>/);
  assert.equal(new Set([...root.innerHTML.matchAll(/class="fd-cv" style="--cv:(#[0-9a-f]{6})"/g)].map((m) => m[1])).size, 2, "a script and an idea stand on their own dark colours");
  assert.equal((root.innerHTML.match(/>Satu</g) || []).length, 1, "and isn't repeated under it");
  await comeBackWith({ status: "script" });
  render(root, { brandId: b.id })?.();
  assert.equal((root.innerHTML.match(/<button[^>]*data-status="[a-z]+"[^>]*><svg class="st-art"/g) || []).length, 1, "one status picked, one picture in the row");
  assert.match(root.innerHTML, /fd-g-sign is-script"><svg class="st-art"[^]*?fd-g-band"><span>Script</);
  // Refused by Instagram: a warning, not the clock of its Terjadwal.
  assert.equal(signOf({ c: {}, state: "failed", slot: "scheduled" }).sign, "failed");
  assert.match(statusArt("failed"), /^<svg /);
});

test("Creator: the series filter shows only that series, and one tap clears it", async () => {
  const store = await import("../js/store.js");
  const { render } = await import("../js/views/content-finder.js");
  await store.initStore("u-series-filter");
  const b = store.createBrand({ name: "Kopi Pagi" });
  const s = store.createSeries(b.id, { name: "Barista Cerita" });
  store.createContent(b.id, { title: "Satu dari series", status: "draft", seriesId: s.id });
  store.createContent(b.id, { title: "Bukan series", status: "draft" });
  const root = { innerHTML: "", isConnected: true, querySelector: () => null, querySelectorAll: () => [], classList: { contains: () => false } };
  await comeBackWith({});
  render(root, { brandId: b.id })?.();
  const { menuHTML, tabsOf } = await import("../js/views/content-finder.js");
  const menu = (ui) => menuHTML({ tabs: tabsOf(b.id), series: store.listSeries(b.id), ui: { tab: "list", period: "all", series: "all", view: "grid", unmatched: [], ...ui }, own: [], ownOpen: 0, tools: [] });
  assert.match(menu({}), /id="fd-series"[^]*Semua seri[^]*Barista Cerita/);
  assert.match(menu({ series: s.id }), /selected>Barista Cerita/);
  assert.doesNotMatch(root.innerHTML, /data-off=/, "nothing filtered: no chip for it");
  assert.match(root.innerHTML, /Bukan series/);
  await comeBackWith({ series: s.id });
  render(root, { brandId: b.id })?.();
  assert.match(root.innerHTML, /Satu dari series/);
  assert.doesNotMatch(root.innerHTML, /Bukan series/);
  assert.match(root.innerHTML, /data-off="series"[^>]*>Barista Cerita/, "what is filtered stays in sight");
  await comeBackWith({ series: s.id, status: "shoot" });
  render(root, { brandId: b.id })?.();
  assert.match(root.innerHTML, /data-clear/);
});

// Every tab opens: one once lost a helper on its way here and silently did
// nothing. The Feed view went on 2026-12-30 (owner: "yang feed kamu hapus saja").
test("Creator: Konten and Statistik each render, and an old visit to Feed lands on Konten", async () => {
  const store = await import("../js/store.js");
  const { auth } = await import("../js/firebase.js");
  const { render } = await import("../js/views/content-finder.js");
  await store.initStore("u-tabs");
  const b = store.createBrand({ name: "Kopi Pagi" });
  store.createContent(b.id, { title: "Satu video", status: "editing", platform: "Instagram", format: "Reels", posting: { type: "reels", notes: [], versions: [{ id: "v1", n: 0, status: "pending", kind: "video" }] } });
  const was = auth.currentUser;
  try {
    auth.currentUser = { uid: "u-tabs" };
    const root = { innerHTML: "", isConnected: true, querySelector: () => null, querySelectorAll: () => [], classList: { contains: () => false } };
    for (const [tab, shows] of [["list", /class="pq-gal"/], ["feed", /class="pq-gal"/], ["stats", /cw-stats-view/]]) {
      await comeBackWith({ tab });
      render(root, { brandId: b.id })?.();
      assert.match(root.innerHTML, shows, tab);
      assert.match(root.innerHTML, new RegExp(`data-tab="${tab === "feed" ? "list" : tab}" class="is-on"`), tab);
    }
  } finally {
    auth.currentUser = was;
  }
});

test("moving between statuses: the motion never gets in the way of the page", async () => {
  // Owner, 2026-12-30: "kasih animasi motion waktu pindah".
  const motion = await import("../js/views/finder-motion.js");
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../js/views/finder-motion.js", import.meta.url), "utf8");
  assert.match(src, /prefers-reduced-motion: reduce/, "still for people who asked for less motion");
  assert.equal(motion.before({ querySelector: () => null, querySelectorAll: () => [] }), null, "nothing painted yet: nothing to move");
  assert.doesNotThrow(() => motion.after({ querySelector: () => null, querySelectorAll: () => [] }, null));
  // What stays on top for a moment can't be tapped or read out.
  assert.match(src, /layer\.inert = true/);
  assert.match(src, /then\(off, \(\) => layer\.remove\(\)\)/);
});
