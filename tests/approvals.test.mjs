import { test } from "node:test";
import assert from "node:assert/strict";
import { approveCut, unapproveCut, approvalStand, approvalsOf, approversOf, canApproveCut, approverChoices } from "../js/approvals.js";
import { postingDiff } from "../js/collab/posting-diff.js";
import { applyDecision } from "../api/_review.js";

const W = "winson";
const brand = (approvers) => ({ id: "b", ownerId: W, ownerName: "Winson", approvers, members: {
  rina: { role: "viewer", klien: true, name: "Rina" },
  dodi: { role: "editor", preset: "smm", name: "Dodi", p: { create: ["view", "edit"], video: ["view", "upload", "comment", "revise", "approve"] } },
  cici: { role: "editor", preset: "creator", name: "Cici", p: { create: ["view", "edit"], video: ["view", "upload", "comment"] } },
} });
const cut = (id, status = "pending") => ({ id, n: 0, status });
const posting = (extra = {}) => ({ versions: [cut("a", "revision"), cut("b")], notes: [], ...extra });

test("nobody named: one approval is enough, as before, and it keeps the name", () => {
  const r = approveCut(brand(), posting(), { versionId: "b", uid: W, name: "Winson", now: 5 });
  assert.equal(r.complete, true);
  assert.deepEqual([r.posting.finalId, r.posting.versions[1].status], ["b", "approved"]);
  assert.deepEqual(approvalsOf(r.posting, cut("b")), [{ uid: W, name: "Winson", at: 5, by: "team" }]);
});

test("two accounts named: final only once both approved, in any order", () => {
  const b = brand({ uids: [W, "rina"] });
  const one = approveCut(b, posting(), { versionId: "b", uid: W, name: "Winson", now: 5 });
  assert.equal(one.complete, false);
  assert.deepEqual([one.posting.finalId, one.posting.versions[1].status], [undefined, "pending"]);
  assert.deepEqual(approvalStand(b, one.posting, cut("b")).missing, [{ uid: "rina", name: "Rina" }]);
  const two = approveCut(b, one.posting, { versionId: "b", uid: "rina", name: "Rina", by: "client", now: 9 });
  assert.equal(two.complete, true);
  assert.equal(two.posting.finalId, "b");
  assert.deepEqual(approvalsOf(two.posting, cut("b")).map((a) => a.name), ["Winson", "Rina"]);
  // one takes it back: the cut waits again, the other's stays
  const back = unapproveCut(b, two.posting, { versionId: "b", uid: W });
  assert.deepEqual([back.posting.finalId, back.posting.versions[1].status], [null, "pending"]);
  assert.deepEqual(approvalsOf(back.posting, cut("b")).map((a) => a.name), ["Rina"]);
});

test("only the named accounts approve; someone gone or without the right never blocks", () => {
  const b = brand({ uids: [W, "cici", "gone"] });
  assert.deepEqual(approversOf(b), [W]);
  assert.equal(canApproveCut(b, "dodi"), false);
  assert.equal(canApproveCut(brand(), "dodi"), true);
  assert.deepEqual(approverChoices(b).map((x) => [x.uid, x.may]), [[W, true], ["rina", true], ["dodi", true], ["cici", false]]);
});

test("a cut approved before names were kept still reads right", () => {
  const p = posting({ finalId: "b", versions: [cut("a"), cut("b", "approved")], client: { versionId: "b", status: "approved", name: "Rina", decidedAt: 3 } });
  assert.deepEqual(approvalsOf(p, p.versions[1]), [{ uid: "", name: "Rina", at: 3, by: "client" }]);
  assert.deepEqual(approvalsOf({ ...p, client: null }, p.versions[1]), []);
});

test("server: a comment on an approved cut leaves the approval; a revision takes it back; only the named approve", () => {
  const D = "x".repeat(20);
  const c = { status: "editing", posting: posting({ previews: { a: { drive: [{ id: D, name: "a.mp4" }] }, b: { drive: [{ id: `${D}b`, name: "b.mp4" }] } }, client: { versionId: "b", status: "waiting", code: "KP-1" } }) };
  const both = brand({ uids: [W, "rina"] });
  const mine = applyDecision(c, { brand: both, uid: "rina", versionId: "b", verdict: "approve", name: "Rina", now: 9 });
  assert.deepEqual([mine.patch.posting.client.status, mine.patch.posting.finalId, mine.removeDrive.length], ["approved", undefined, 0], "waiting for Winson: nothing is final or deleted yet");
  const done = applyDecision(c, { brand: brand(), uid: "rina", versionId: "b", verdict: "approve", name: "Rina", now: 9 });
  assert.equal(done.patch.posting.finalId, "b");
  const at = { ...c, posting: done.patch.posting };
  const said = applyDecision(at, { brand: brand(), uid: "rina", versionId: "b", verdict: "comment", note: { t: 3, text: "Bagus!" }, name: "Rina", now: 10 });
  assert.deepEqual([said.patch.posting.finalId, said.patch.posting.client.status, said.patch.posting.versions[1].status, said.patch.posting.notes.length], ["b", "approved", "approved", 1]);
  const again = applyDecision(at, { brand: brand(), uid: "rina", versionId: "b", verdict: "revise", note: { t: 3, text: "Eh, logonya" }, name: "Rina", now: 11 });
  assert.deepEqual([again.patch.posting.finalId, again.patch.posting.client.status, approvalsOf(again.patch.posting, cut("b")).length], [null, "revision", 0]);
  const undo = applyDecision(at, { brand: brand(), uid: "rina", versionId: "b", verdict: "unapprove", name: "Rina", now: 11 });
  assert.deepEqual([undo.patch.posting.finalId, undo.patch.posting.client.status], [null, "waiting"]);
  assert.throws(() => applyDecision(c, { brand: brand({ uids: [W] }), uid: "rina", versionId: "b", verdict: "approve" }), /not-approver/);
  // booked on Instagram: a late "revise" is kept as a comment, the slot stays
  const booked = applyDecision({ ...at, posting: { ...at.posting, ig: { state: "scheduled" } } }, { brand: brand(), uid: "rina", versionId: "b", verdict: "revise", note: { t: null, text: "Telat" }, now: 12 });
  assert.deepEqual([booked.patch.posting.finalId, booked.patch.posting.notes.length], ["b", 1]);
});

test("saving the video side sends only what changed", () => {
  const n = (id, done = false) => ({ id, text: id, done });
  const before = { versions: [cut("a")], notes: [n("1")], time: "19:00", ig: { state: "scheduled", at: "x" } };
  // a new note or cut is added to the list, never the list re-sent
  assert.deepEqual(postingDiff(before, { ...before, notes: [...before.notes, n("2")] }), { set: [], added: { notes: [n("2")] }, lists: {}, whole: {} });
  // approving touches neither the notes nor the slot
  const ok = postingDiff(before, { ...before, versions: [cut("a", "approved")], finalId: "a", approvals: { a: { w: { at: 1 } } } });
  assert.deepEqual(ok.set, [{ path: ["finalId"], value: "a" }, { path: ["approvals"], value: { a: { w: { at: 1 } } } }]);
  assert.deepEqual([Object.keys(ok.lists), Object.keys(ok.added)], [["versions"], []]);
  // nothing changed, or its first save: the whole thing, as before
  assert.equal(postingDiff(before, { ...before }), null);
  assert.equal(postingDiff(undefined, before), null);
});

test("store: a comment the server got meanwhile survives an approval from a tab that hasn't seen it", async () => {
  const fs = await import("./stubs/firebase-firestore.js");
  const { auth } = await import("../js/firebase.js");
  auth.currentUser = { uid: W, email: "w@x.test", displayName: "Winson" };
  const store = await import("../js/store.js");
  const b = { ...brand(), name: "Kopi", memberIds: ["rina", "dodi"], createdAt: 1 };
  const c = { id: "c1", brandId: "b", ownerId: W, title: "Video", status: "editing", createdAt: 1, posting: posting() };
  fs.__docs.set("brands/b", b);
  fs.__docs.set("content/c1", c);
  await store.initStore(W);
  assert.ok(store.getContent("c1"));
  // The client's comment and another laptop's new cut reach the server; this tab hasn't heard.
  const srv = structuredClone(fs.__docs.get("content/c1"));
  srv.posting.notes.push({ id: "k", versionId: "b", t: 2, text: "Logo kepotong", by: "client", done: false });
  srv.posting.versions.push(cut("z"));
  fs.__docs.set("content/c1", srv);
  store.changePosting("c1", (p) => approveCut(b, p, { versionId: "b", uid: W, name: "Winson" }).posting);
  await new Promise((r) => setTimeout(r, 20));
  let now = fs.__docs.get("content/c1").posting;
  assert.deepEqual([now.finalId, now.notes.map((x) => x.id), now.versions.map((x) => x.id)], ["b", ["k"], ["a", "b", "z"]]);
  // A plain save (the hour) doesn't touch them either.
  store.updateContent("c1", { posting: { ...store.getContent("c1").posting, time: "07:00" } });
  await new Promise((r) => setTimeout(r, 20));
  now = fs.__docs.get("content/c1").posting;
  assert.deepEqual([now.time, now.notes.length, now.versions.length], ["07:00", 1, 3]);
});

test("the server's copy (api/_approvals.js) is the app's js/approvals.js", async () => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  const mirror = read("api/_approvals.js").split("\n").slice(3).join("\n").replace("./_permissions.js", "./permissions.js");
  assert.equal(mirror, read("js/approvals.js"), "edit js/approvals.js, then copy it to api/_approvals.js");
  // api/ is bundled on its own: nothing in it may reach into js/.
  const files = readdirSync(new URL("../api", import.meta.url), { recursive: true }).filter((f) => String(f).endsWith(".js"));
  for (const f of files) assert.doesNotMatch(read(`api/${f}`), /(?:from|import\()\s*["'](?:\.\.\/)+js\//, `api/${f}`);
});
