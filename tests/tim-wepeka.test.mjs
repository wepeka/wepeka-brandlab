// "Tim Wepeka" (owner, 2026-12-06: "aku mau tampilan di brandlab timku yang
// nafeeqy dan steffy nanti bisa persis fiturnya kaya brandlabku"): someone
// Wepeka's account marked as its own team works Wepeka's brands the way that
// account does — while the laptop folder stays with the brand's editor.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { __docs, __reset } from "./stubs/firebase-firestore.js";
import * as store from "../js/store.js";
import { auth } from "../js/firebase.js";
import { ADMIN_UIDS, isWepekaTeam, canUseInstagramApi, canUseOwnMeta, lifetimeTools } from "../js/account.js";
import * as P from "../js/posting.js";
import { timOn, deskDriveOf, editorOn, sendableCut } from "../api/_review.js";
import { isAdminUid } from "../api/_aiQuota.js";

const W = ADMIN_UIDS[0];
const flush = () => new Promise((r) => setTimeout(r, 5));

function seed() {
  __docs.set("brands/b-eh", {
    id: "b-eh", ownerId: W, name: "English House", createdAt: 1, memberIds: ["u-nave", "u-steffi"], ownerName: "Wepeka",
    editor: { uid: "u-steffi", name: "Steffi" },
    members: { "u-nave": { role: "editor", preset: "admin", tim: true, name: "Nave" }, "u-steffi": { role: "editor", preset: "admin", name: "Steffi" } },
  });
  __docs.set("brands/b-q", {
    id: "b-q", ownerId: W, name: "Quatro", createdAt: 2, memberIds: ["u-nave"], ownerName: "Wepeka",
    members: { "u-nave": { role: "editor", preset: "admin", name: "Nave" } },
  });
  __docs.set("brands/b-other", {
    id: "b-other", ownerId: "u-owen", name: "Kopi Pagi", createdAt: 3, memberIds: ["u-nave"], ownerName: "Owen",
    members: { "u-nave": { role: "editor", tim: true, name: "Nave" } },
  });
}

beforeEach(() => __reset());

test("a Tim Wepeka member: every cut on Wepeka's brands, not the client's view; the folder stays the editor's", async () => {
  seed();
  await store.initStore("u-nave");
  await flush();
  const was = auth.currentUser;
  try {
    auth.currentUser = { uid: "u-nave" };
    assert.equal(store.isTimOn("b-eh"), true);
    assert.equal(store.isTimOn("b-q"), false, "not marked on this one");
    assert.equal(store.isTimOn("b-other"), false, "only on Wepeka's brands");
    assert.equal(isWepekaTeam(), true);
    assert.equal(isWepekaTeam("b-q"), false);
    assert.equal(canUseInstagramApi(), true, "reads the Instagram numbers Wepeka connected");
    assert.equal(canUseOwnMeta(), false, "no Meta login of their own");
    assert.equal(lifetimeTools("b-eh"), true, "pay-once tools on Wepeka's brand");

    assert.equal(P.teamOn("b-eh"), true);
    assert.equal(P.canUsePosting("b-eh"), true);
    assert.equal(P.isClientView("b-eh"), false, "every cut, as Wepeka sees them");
    assert.equal(P.isClientView("b-q"), true, "an editor without the mark keeps the client view");
    assert.equal(P.deskOn("b-eh"), false, "the folder: Steffi's laptop, not theirs");

    // A piece cut on Wepeka's Mac, its newest copy in Wepeka's Drive.
    const mac = { id: "c1", brandId: "b-eh", posting: { local: { key: "EH/EH-1" }, notes: [], finalId: "a",
      versions: [{ id: "a", n: 0, status: "approved", kind: "video", local: { file: "v1.mp4" }, drive: { id: "d1" } }, { id: "b", n: 1, status: "pending", kind: "video", local: { file: "v2.mp4" } }] } };
    const [a, b] = mac.posting.versions;
    // Not out yet, on a brand with its editor: Steffi's now (2026-12-07), its
    // old cuts still on the Mac.
    assert.equal(P.workerOf(mac), "u-steffi", "the brand's editor takes it over");
    assert.equal(P.holderOf(mac, a), null, "its old cuts: still on Wepeka's Mac");
    assert.equal(P.workerOf({ ...mac, status: "published" }), null, "out already: stays with the Mac");
    assert.equal(P.watchesCut(mac, a), true, "from its Drive copy");
    assert.equal(P.watchesCut(mac, b), false, "not copied yet: says where it is");
    assert.equal(P.driveHolderOf(mac, a), W, "the copy sits in Wepeka's Drive");
    // Sent to the client before its own copy was made: plays from what the
    // client got, and the piece itself isn't changed (2026-12-30).
    const sent = { ...mac, posting: { ...mac.posting, previews: { b: { kind: "video", drive: [{ id: "cl1", name: "EH-1.mp4" }], poster: "cp" } } } };
    assert.equal(P.watchesCut(sent, b), true);
    assert.equal(P.playCut(sent, b).drive.id, "cl1");
    assert.equal(b.drive, undefined);
    assert.equal(P.playCut(sent, a), a, "its own copy comes first");
    assert.notEqual(P.deskDriveKey(sent, b), P.deskDriveKey(sent, a), "the client's Drive, not Wepeka's");
    assert.equal(P.canDownloadCut(sent, b), true);
    // No Drive of their own: the cut goes into Wepeka's, and says so.
    const to = P.copyTargets(mac, false);
    assert.deepEqual([to.length, to[0].by, !!to[0].key], [1, W, true]);
    assert.deepEqual(P.copyTargets(mac, true).map((x) => x.by), ["u-nave", W], "their own first");
    assert.deepEqual(P.copyTargets({ id: "q", brandId: "b-q", posting: {} }, false), [], "not marked: never Wepeka's key");
    assert.ok(P.deskDriveKey(mac, a), "a key to Wepeka's Drive (api/review view-key { of })");
    // Send to editor and the thumbnail go to the brand's editor.
    assert.match(P.editorBlockHTML(mac), /pst-ed-open/);
    assert.match(P.editorBlockHTML(mac), /Steffi/, "says where it goes");
    // A piece cut on Steffi's laptop, copied to Steffi's Drive.
    const st = { id: "c2", brandId: "b-eh", posting: { local: { key: "EH/EH-2", by: "u-steffi" }, notes: [],
      versions: [{ id: "a", n: 0, status: "pending", kind: "video", local: { file: "v1.mp4" }, drive: { id: "d2", by: "u-steffi" } }] } };
    assert.equal(P.driveHolderOf(st, st.posting.versions[0]), "u-steffi");
    // Their own upload into their own Drive: no key needed.
    const own = { id: "c3", brandId: "b-eh", posting: { notes: [], versions: [{ id: "a", n: 0, status: "pending", kind: "video", drive: { id: "d3", by: "u-nave" } }] } };
    assert.equal(P.deskDriveKey(own, own.posting.versions[0]), null);
    // A phone upload of Wepeka's (Drive, no folder): Wepeka's Drive.
    const phone = { id: "c4", brandId: "b-eh", posting: { notes: [], versions: [{ id: "a", n: 0, status: "pending", kind: "video", drive: { id: "d4" } }] } };
    assert.equal(P.driveHolderOf(phone, phone.posting.versions[0]), W);
    // Not marked: no key, the client's view.
    const q = { id: "c5", brandId: "b-q", posting: { local: { key: "Q/Q-1" }, notes: [], versions: [{ id: "a", n: 0, status: "approved", kind: "video", local: { file: "v1.mp4" }, drive: { id: "d5" } }] } };
    assert.equal(P.deskDriveKey(q, q.posting.versions[0]), null);
    assert.equal(P.editorBlockHTML(q), "");
  } finally {
    auth.currentUser = was;
  }
});

test("server: Tim Wepeka reads Wepeka's Drive and the editor's; nobody else does", () => {
  const brand = {
    id: "b1", ownerId: W, editor: { uid: "u-st", name: "Steffi" },
    members: { "u-nave": { role: "editor", tim: true }, "u-st": { role: "editor" }, "u-ed": { role: "editor" }, "u-kl": { role: "viewer", klien: true, tim: true } },
  };
  assert.equal(timOn(brand, "u-nave", isAdminUid), true);
  assert.equal(timOn(brand, "u-st", isAdminUid), false);
  assert.equal(timOn(brand, "u-kl", isAdminUid), false, "a client is never the team");
  assert.equal(timOn({ ...brand, ownerId: "u-owen" }, "u-nave", isAdminUid), false, "Wepeka's brands only");
  assert.equal(timOn({ ...brand, members: { "u-nave": { role: "editor", tim: true, disabled: true } } }, "u-nave", isAdminUid), false);
  // The team: Wepeka's Drive (its Mac's copies) and the brand editor's.
  assert.equal(deskDriveOf(brand, W, "u-nave", isAdminUid), W);
  assert.equal(deskDriveOf(brand, "u-st", "u-nave", isAdminUid), "u-st");
  assert.throws(() => deskDriveOf(brand, "u-ed", "u-nave", isAdminUid), /not-editor/, "a plain editor's Drive: no");
  assert.throws(() => deskDriveOf(brand, "u-nave", "u-nave", isAdminUid), /not-editor/, "their own: their own token");
  // Wepeka's account: the editor's, and now a team member's too.
  assert.equal(deskDriveOf(brand, "u-st", W, isAdminUid), "u-st");
  assert.equal(deskDriveOf(brand, "u-nave", W, isAdminUid), "u-nave");
  // Not the team: nothing.
  assert.throws(() => deskDriveOf(brand, W, "u-ed", isAdminUid), /private/);
  assert.throws(() => deskDriveOf(brand, W, "u-kl", isAdminUid), /private/);
});

// Owner, 2026-12-07 ("kenapa dia nggak bisa revisi editan?"): "Upload revisi"
// by the brand's editor (also Tim Wepeka) keeps the piece theirs.
test("a cut added by hand: into this laptop's folder only for its own pieces, and the folder says whose", async () => {
  __docs.set("brands/b-cs", {
    id: "b-cs", ownerId: W, name: "Cahaya Sentosa", createdAt: 1, memberIds: ["u-nave"], ownerName: "Wepeka",
    editor: { uid: "u-nave", name: "Nave" },
    members: { "u-nave": { role: "editor", preset: "admin", tim: true, name: "Nave" } },
  });
  await store.initStore("u-nave");
  await flush();
  const was = auth.currentUser;
  const hadPicker = globalThis.window?.showDirectoryPicker;
  globalThis.window ||= globalThis;
  window.showDirectoryPicker = async () => null;
  try {
    auth.currentUser = { uid: "u-nave" };
    assert.equal(P.deskOn("b-cs"), true, "the brand's editor works it from this laptop");
    // A new piece: no folder yet → this laptop's folder, marked as Nave's.
    const fresh = { id: "n1", brandId: "b-cs", posting: { notes: [], versions: [] } };
    assert.equal(P.handCutToFolder(fresh), true);
    assert.deepEqual(P.handFolderOf(fresh, "Cahaya Sentosa/CS-30 2026-12-20 Judul"), { key: "Cahaya Sentosa/CS-30 2026-12-20 Judul", by: "u-nave" });
    assert.equal(P.workerOf({ ...fresh, posting: { ...fresh.posting, local: P.handFolderOf(fresh, "Cahaya Sentosa/CS-30") } }), "u-nave", "still Nave's after the upload");
    // Their own folder piece: the same folder, unchanged.
    const mine = { id: "n2", brandId: "b-cs", posting: { local: { key: "Cahaya Sentosa/CS-31", by: "u-nave" }, notes: [], versions: [] } };
    assert.equal(P.handCutToFolder(mine), true);
    assert.deepEqual(P.handFolderOf(mine, "Cahaya Sentosa/CS-31"), { key: "Cahaya Sentosa/CS-31", by: "u-nave" });
    // A piece whose folder began on Wepeka's Mac, not out yet: Nave's brand,
    // so Nave's laptop now (2026-12-07) — the same folder name, made here.
    const mac = { id: "n3", brandId: "b-cs", posting: { local: { key: "Cahaya Sentosa/CS-21" }, notes: [], versions: [] } };
    assert.equal(P.handCutToFolder(mac), true);
    assert.deepEqual(P.handFolderOf(mac, "Cahaya Sentosa/CS-21"), { key: "Cahaya Sentosa/CS-21" });
    // Wepeka's account: a piece already out stays in the Mac folder; the rest is Nave's.
    auth.currentUser = { uid: W };
    assert.equal(P.handCutToFolder(mac), false, "Nave's brand: his laptop");
    const out = { ...mac, id: "n4", status: "published" };
    assert.equal(P.handCutToFolder(out), true);
    assert.deepEqual(P.handFolderOf(out, "Cahaya Sentosa/CS-21"), { key: "Cahaya Sentosa/CS-21" });
    assert.equal(P.handCutToFolder(mine), false, "Nave's piece stays on Nave's laptop");
  } finally {
    auth.currentUser = was;
    if (hadPicker) window.showDirectoryPicker = hadPicker; else delete window.showDirectoryPicker;
  }
});

// Owner, 2026-12-07: "editorku bisa lihat preview videonya di Brandlab, habis
// edit dari Claude-nya otomatis lempar ke Brandlab mereka, terus dia klik
// kirim ke klien". A piece begun on Wepeka's Mac, on a brand whose editor is
// Steffi: her Claude's next cut lands from her folder, plays on her laptop,
// goes to the client from there; the Mac's cuts play from their Drive copy.
test("a Mac piece handed to the brand's editor: her Claude's cut comes in, plays, and goes to the client", async () => {
  const { planSync } = await import("../js/outbox-sync.js");
  __docs.set("brands/b-q", {
    id: "b-q", ownerId: W, name: "Quatro Kids Club", createdAt: 1, memberIds: ["u-steffi"], ownerName: "Wepeka",
    editor: { uid: "u-steffi", name: "Steffi" },
    members: { "u-steffi": { role: "editor", preset: "admin", tim: true, name: "Steffi" } },
  });
  await store.initStore("u-steffi");
  await flush();
  const was = auth.currentUser;
  try {
    auth.currentUser = { uid: "u-steffi" };
    const key = "Quatro Kids Club/QKC-78 2026-12-04 Bukan Cuma Main 17";
    const c = { id: "q78", brandId: "b-q", status: "editing", videoNo: 78, posting: { local: { key }, notes: [],
      versions: [
        { id: "v1", n: 0, status: "revision", kind: "video", local: { file: "v1.mp4" }, drive: { id: "d1", copy: true } },
        { id: "v2", n: 1, status: "pending", kind: "video", local: { file: "v2.mp4", by: W }, drive: { id: "d2", copy: true } },
      ] } };
    assert.equal(P.editsHere(c), true, "hers to edit now");
    assert.equal(P.holdsHere(c, c.posting.versions[1]), false, "v2 is on the Mac");
    assert.equal(P.watchesCut(c, c.posting.versions[1]), true, "plays from Wepeka's Drive copy");
    assert.equal(P.readsFromMac(c.posting.versions[1], true, c), false, "never from her folder");
    // Her Claude drops v3.mp4 into the same folder on her laptop.
    const plan = planSync([{ key, brand: "Quatro Kids Club", code: "QKC-78", type: "reels", covers: [], versions: [{ file: "v3.mp4", kind: "video" }] }], [{ id: "b-q", name: "Quatro Kids Club" }],
      { byKey: (k) => (k === key ? c : null) }, {}, "u-steffi");
    assert.equal(plan.update.length, 1, "into the same piece");
    const vs = plan.update[0].patch.posting.versions;
    assert.equal(vs.length, 3, "the Mac's cuts kept");
    const v3 = vs[2];
    assert.deepEqual(v3.local, { file: "v3.mp4", by: "u-steffi" }, "marked as on her laptop");
    const after = { ...c, posting: plan.update[0].patch.posting };
    assert.equal(P.holdsHere(after, v3), true);
    assert.equal(P.readsFromMac(v3, true, after), true, "plays from her folder");
    assert.equal(P.watchesCut(after, v3), true);
    // Wepeka's account watches it from Steffi's Drive copy once it's there.
    auth.currentUser = { uid: W };
    assert.equal(P.holdsHere(after, v3), false);
    assert.equal(P.watchesCut(after, { ...v3, drive: { id: "d3", by: "u-steffi" } }), true);
    assert.equal(P.driveHolderOf(after, { ...v3, drive: { id: "d3", by: "u-steffi" } }), "u-steffi");
    assert.equal(P.driveHolderOf(after, c.posting.versions[0]), W, "the Mac's copies stay in Wepeka's Drive");
  } finally {
    auth.currentUser = was;
  }
});

// Owner, 2026-12-07: "jangan buat editorku harus nunggu aku setujuin baru ke
// kirim ke client, buat dia bisa kirim ke client langsung".
test("the team and the brand's editor send a cut to the client straight away, nobody approves first", () => {
  const brand = { id: "b-q", ownerId: W, editor: { uid: "u-steffi" },
    members: { "u-steffi": { role: "editor" }, "u-nave": { role: "editor", tim: true }, "u-rina": { role: "viewer", klien: true }, "u-old": { role: "editor", disabled: true } } };
  assert.equal(editorOn(brand, "u-steffi", isAdminUid), true, "the editor named on the brand, even without the Tim mark");
  assert.equal(timOn(brand, "u-nave", isAdminUid), true);
  assert.equal(editorOn(brand, "u-rina", isAdminUid), false, "the client never");
  assert.equal(editorOn({ ...brand, editor: { uid: "u-old" } }, "u-old", isAdminUid), false, "not a seat that was turned off");
  assert.equal(editorOn({ ...brand, ownerId: "u-owen" }, "u-steffi", isAdminUid), false, "only on Wepeka's brands");
  // Acting as Wepeka's desk (teamFirst false): a cut nobody approved goes.
  const c = { posting: { versions: [{ id: "v3", status: "pending" }] } };
  assert.equal(sendableCut(c, "v3", { teamFirst: false }).id, "v3");
  assert.throws(() => sendableCut(c, "v3", { teamFirst: true }), /not-approved|409/);
});

test("Edit step: a carousel piece takes slides, a reel a video; a slide set uploaded as v3/ reads back as one cut", async () => {
  const { readPostEntries } = await import("../js/outbox.js");
  assert.equal(P.takesSlides({ format: "Carousel" }), true);
  assert.equal(P.takesSlides({ format: "Static Post" }), true);
  assert.equal(P.takesSlides({ format: "Reels" }), false);
  assert.equal(P.takesSlides({ format: "Reels", posting: { type: "carousel" } }), true, "its own post type wins over the planned format");
  assert.equal(P.postTypeOf({}), "reels");
  // What the upload writes: v1/01.png … and post.json type carousel.
  const post = readPostEntries("EH-2 2026-12-10 5 salah kaprah", [
    { kind: "file", name: "post.json" },
    { kind: "directory", name: "v1", slides: ["01.png", "02.png", "03.png"] },
    { kind: "directory", name: "v2", slides: ["01.jpg", "02.jpg"] },
  ], { type: "carousel" });
  assert.deepEqual(post.versions.map((v) => [v.file, v.kind, v.slides.length]), [["v1", "set", 3], ["v2", "set", 2]]);
});
