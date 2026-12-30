// The cover of a piece without a picture (js/cover-art.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { coverOf, coverColors, coverHTML, coverHolds, contrast } from "../js/cover-art.js";

const brands = [
  {}, { color: "#d9773c" }, { brandGuidelines: { colors: { primary: "#ffffff", secondary: "#000000" } } },
  { brandGuidelines: { colors: { primary: "#0b3d2e", secondary: "#f4d35e", accent: "#ee964b" } } }, { color: "#777777" },
];

test("the title reads on the field and on the shape, whatever the brand's colours", () => {
  for (const b of brands) {
    for (let n = 1; n <= 24; n++) {
      const { field, ink, shape } = coverOf(b, { id: `x${n}` });
      assert.ok(contrast(field, ink) >= 4.4, `${field} ${ink}`);
      assert.ok(contrast(shape, ink) >= 4.4, `shape ${shape} on ${field}, ${ink}`);
      assert.notEqual(field, shape);
    }
  }
  assert.ok(!coverColors(brands[2]).includes("#ffffff"), "white and black would look like a hole");
});

test("the same piece keeps its cover, the next one gets another", () => {
  const c = { id: "abc", title: "Kopi pagi" };
  assert.equal(coverHTML(brands[3], c), coverHTML(brands[3], { ...c, videoNo: 7 }));
  const looks = new Set([1, 2, 3, 4, 5, 6].map((n) => { const x = coverOf(brands[3], { id: `p${n}` }); return x.draw + x.field; }));
  assert.equal(looks.size, 6);
  assert.match(coverHTML({}, { id: "a", title: "<b>x" }), /&lt;b&gt;x/);
  assert.deepEqual([coverHolds({ title: "Pendek" }), coverHolds({ title: "" }), coverHolds({ title: "a".repeat(61) })], [true, false, false]);
});
