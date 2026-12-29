// The same file in two pieces (js/cut-check.js, owner 2026-12-29: "Ada
// beberapa konten dobel footagenya (sebelum upload wajib dobel cek)").
import { test } from "node:test";
import assert from "node:assert/strict";
import { twinsOf, twinMap, clipTwins } from "../js/cut-check.js";

const MB = 1048576;
const piece = (id, ...sizes) => ({ id, title: id, posting: { versions: sizes.map((size, i) => ({ id: `${id}${i}`, size })) } });
const size = (_c, v) => v.size || 0;

test("twinsOf: the same bytes in another piece, or in an older cut of this one", () => {
  const all = [piece("a", 9 * MB, 12 * MB), piece("b", 12 * MB), piece("c", 12 * MB + 1), piece("d", 0)];
  assert.deepEqual(twinsOf({ contentId: "a", versionId: "a1", size: 12 * MB }, all, size).map((x) => [x.c.id, x.own]), [["b", false]]);
  // Picked by hand, no version yet: this piece's own older cut counts too.
  assert.deepEqual(twinsOf({ contentId: "a", size: 9 * MB }, all, size).map((x) => [x.c.id, x.v.id, x.own]), [["a", "a0", true]]);
  assert.deepEqual(twinsOf({ contentId: "d", versionId: "d0", size: 0 }, all, size), [], "unknown size: no guess");
  assert.deepEqual(twinsOf({ contentId: "x", size: 100 }, [piece("y", 100)], size), [], "tiny files match by chance");
});

test("twinMap: marks both pieces, by the cut that's going out", () => {
  const a = piece("a", 9 * MB, 12 * MB), b = piece("b", 12 * MB), c = piece("c", 9 * MB);
  a.posting.finalId = "a1";
  const m = twinMap([a, b, c], size);
  assert.equal(m.get("a").id, "b");
  assert.equal(m.get("b").id, "a");
  assert.equal(m.get("c").id, "a", "its cut is an older one of a");
  assert.equal(twinMap([piece("x", 5 * MB, 5 * MB)], size).size, 0, "two cuts of one piece aren't two pieces");
});

test("clipTwins: raw clips already on a piece of the brand", () => {
  const has = { id: "p", footage: { files: [{ name: "KP-1 01.mov", size: 40 * MB }] } };
  const files = [{ name: "DJI_1.mov", size: 40 * MB }, { name: "DJI_2.mov", size: 41 * MB }];
  assert.deepEqual(clipTwins(files, [has]).map((x) => [x.file.name, x.c.id]), [["DJI_1.mov", "p"]]);
});
