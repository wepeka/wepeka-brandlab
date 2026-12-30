// The cover of a piece without a picture (js/cover-art.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { coverHTML, coverHolds, darkOf, titleSize, contrast, COVER_INK } from "../js/cover-art.js";
import { STEP_COLOR } from "../js/stage-colors.js";

const hues = [...Object.values(STEP_COLOR), "#ff7ac0", "#e5484d", "#777777", "", undefined];
const strongest = (hex) => { const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); return v.indexOf(Math.max(...v)); };

test("a dark solid of the status' colour, and the title reads on it", () => {
  for (const h of hues) assert.ok(contrast(darkOf(h), COVER_INK) >= 7, `${h} ${darkOf(h)}`);
  for (const h of ["#ff7ac0", STEP_COLOR.script, STEP_COLOR.upload]) assert.equal(strongest(darkOf(h)), strongest(h), `${h} keeps its hue`);
  assert.notEqual(darkOf(STEP_COLOR.script), darkOf(STEP_COLOR.upload));
});

test("the title sits on it as text, nothing drawn behind", () => {
  const c = { id: "abc", title: "Kopi pagi" };
  assert.doesNotMatch(coverHTML(c, "#ff7ac0"), /<svg/);
  assert.match(coverHTML(c, "#ff7ac0"), new RegExp(`--cv:${darkOf("#ff7ac0")}`));
  assert.match(coverHTML({ id: "a", title: "<b>x" }, "#ff7ac0"), /&lt;b&gt;x/);
  assert.doesNotMatch(coverHTML({ id: "a", title: " " }, "#ff7ac0"), /<b/);
  assert.deepEqual([coverHolds({ title: "Pendek" }), coverHolds({ title: "" }), coverHolds({ title: "a".repeat(61) })], [true, false, false]);
});

test("a short title comes out bigger than a long one", () => {
  // On a phone's tile: 145 by 110 px inside.
  const px = (t) => Math.max(...[...titleSize(t).matchAll(/min\(([\d.]+)cqw,([\d.]+)cqh\)/g)].map((m) => Math.min(m[1] * 1.45, m[2] * 1.1)));
  const [a, b, c] = ["Kopi pagi", "Resep es kopi 1 menit", "Kenapa pelanggan lama tidak pernah balik lagi ke kedai kopimu"].map(px);
  assert.ok(a > b && b > c && c >= 14, `${a} ${b} ${c}`);
  assert.equal(titleSize(""), "");
});
