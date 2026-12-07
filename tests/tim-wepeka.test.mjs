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
import { timOn, deskDriveOf } from "../api/_review.js";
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
    assert.equal(P.workerOf(mac), null, "Wepeka's Mac");
    assert.equal(P.watchesCut(mac, a), true, "from its Drive copy");
    assert.equal(P.watchesCut(mac, b), false, "not copied yet: says where it is");
    assert.equal(P.driveHolderOf(mac, a), W, "the copy sits in Wepeka's Drive");
    assert.ok(P.deskDriveKey(mac, a), "a key to Wepeka's Drive (api/review view-key { of })");
    // Send to editor and the thumbnail go to the Mac's queue from here too.
    assert.match(P.editorBlockHTML(mac), /pst-ed-open/);
    assert.match(P.editorBlockHTML(mac), /Wepeka/, "says where it goes");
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
    // A piece whose folder is on Wepeka's Mac: not into this laptop's folder
    // (it would never reach the Mac) — the revision goes to Nave's Drive.
    const mac = { id: "n3", brandId: "b-cs", posting: { local: { key: "Cahaya Sentosa/CS-21" }, notes: [], versions: [] } };
    assert.equal(P.handCutToFolder(mac), false);
    // Wepeka's account: its own pieces into the Mac folder, no owner mark.
    auth.currentUser = { uid: W };
    assert.equal(P.handCutToFolder(mac), true);
    assert.deepEqual(P.handFolderOf(mac, "Cahaya Sentosa/CS-21"), { key: "Cahaya Sentosa/CS-21" });
    assert.equal(P.handCutToFolder(mine), false, "Nave's piece stays on Nave's laptop");
  } finally {
    auth.currentUser = was;
    if (hadPicker) window.showDirectoryPicker = hadPicker; else delete window.showDirectoryPicker;
  }
});
