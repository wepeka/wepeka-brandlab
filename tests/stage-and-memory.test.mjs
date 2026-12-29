// Where a piece stands (js/stage-colors.js stageOf) — one answer for Creator,
// Siap Upload, Kalender and Tugas — and going back to where you were
// (js/view-memory.js). Owner, 2026-12-29.
import { test } from "node:test";
import assert from "node:assert/strict";
import { stageOf, cutMark, setSoloCheck } from "../js/stage-colors.js";
import { walk, rowAt } from "../js/view-memory.js";

const cut = (id, status) => ({ id, status });
const piece = (status, versions = [], more = {}, extra = {}) => ({ status, posting: { versions, ...more }, ...extra });

test("stageOf: the video pulls the piece along", () => {
  assert.equal(stageOf({ status: "idea" }), "idea");
  assert.equal(stageOf(piece("production")), "shoot", "no cut: the status people set");
  assert.equal(stageOf(piece("production", [cut("a", "pending")])), "edit", "a cut is in: Edit, even while marked Syuting");
  assert.equal(stageOf(piece("editing", [cut("a", "revision")])), "edit");
  assert.equal(stageOf(piece("editing", [cut("a", "approved")], { finalId: "a" })), "upload", "approved: Upload");
  assert.equal(stageOf(piece("editing", [cut("a", "approved")], { finalId: null })), "edit", "still missing an approval");
  assert.equal(stageOf(piece("editing", [cut("a", "approved")], { finalId: "a", ig: { state: "scheduled" } })), "upload");
  assert.equal(stageOf(piece("scheduled", [cut("a", "revision")])), "edit", "sent back for changes");
  assert.equal(stageOf(piece("editing", [cut("a", "approved")], { finalId: "a", ig: { state: "published" } })), "done");
  assert.equal(stageOf(piece("published", [cut("a", "revision")])), "done");
});

test("stageOf: a stage picked by hand stands until the video changes", () => {
  const c = piece("production", [cut("a", "pending")]);
  c.stageHand = cutMark(c);
  assert.equal(stageOf(c), "shoot");
  c.posting.versions.push(cut("b", "pending"));
  assert.equal(stageOf(c), "edit");
});

test("stageOf: working alone, a fresh cut is ready to post", () => {
  setSoloCheck(() => true);
  try { assert.equal(stageOf(piece("editing", [cut("a", "pending")])), "upload"); } finally { setSoloCheck(() => false); }
});

test("walk: a page already walked through is a return; what came after it is dropped", () => {
  let r = walk([], "#/a");
  r = walk(r.trail, "#/list");
  r.trail.at(-1).y = 900;
  r = walk(r.trail, "#/piece");
  assert.equal(r.back, false);
  r = walk(r.trail, "#/list");
  assert.equal(r.back, true);
  assert.deepEqual(r.trail.map((x) => [x.h, x.y]), [["#/a", 0], ["#/list", 900]]);
  // The very same address again (a reload) is a return too.
  assert.equal(walk(r.trail, "#/list").back, true);
});

test("rowAt: previous and next along the list the piece was opened from", () => {
  const row = { ids: ["a", "b", "c"], label: "Edit" };
  assert.deepEqual(rowAt(row, "b"), { i: 1, n: 3, prev: "a", next: "c", label: "Edit" });
  assert.deepEqual([rowAt(row, "a").prev, rowAt(row, "c").next], [null, null]);
  assert.equal(rowAt(row, "x"), null);
  assert.equal(rowAt(null, "x"), null);
});
