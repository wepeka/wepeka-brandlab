// Pitch Deck (js/views/deck.js): the story in front of the step tour
// (2026-10-30). Every slide needs its words and speaker notes in both
// languages, and the Beranda card's slide count must match the deck. Behind the
// story comes the module (2026-12-30, tests/modul.test.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";

globalThis.window.scrollTo ??= () => {};
globalThis.location ??= { hash: "#/", href: "http://localhost/", pathname: "/" };

const { SLIDES, CHAPTERS, DECK_SLIDES, slideIndexOf, deckHash, cariSlides } = await import("../js/views/deck.js");
const { default: ISI_ID } = await import("../js/modul/isi-id.js");
const { DECK_SLIDE_COUNT } = await import("../js/apps.js");
const { default: DICT } = await import("../js/i18n/deck.js");

const both = (key) => DICT[key] && DICT[key].en && DICT[key].id;

test("the Beranda card counts the deck's real slides", () => {
  assert.equal(DECK_SLIDE_COUNT, DECK_SLIDES.length);
});

test("the story keeps its old numbers and links; module slides go by name", () => {
  SLIDES.forEach((s, i) => {
    assert.equal(DECK_SLIDES[i].key, s.key);
    assert.equal(slideIndexOf(String(i + 1)), i);
  });
  DECK_SLIDES.forEach((s, i) => assert.equal(slideIndexOf(deckHash("b", i).split("/deck")[1].slice(1) || null), i, s.id));
  assert.equal(slideIndexOf("tidak-ada"), 0);
  assert.equal(slideIndexOf("999"), DECK_SLIDES.length - 1);
  assert.equal(slideIndexOf("0"), 0);
});

test("search finds a page by its words, and the role filter leaves out other people's pages", () => {
  assert.equal(cariSlides("undang anggota", ISI_ID)[0].s.id, "undang-anggota");
  assert.ok(cariSlides("google drive", ISI_ID).some((x) => x.s.id === "hubungkan-google-drive"));
  assert.ok(!cariSlides("undang anggota", ISI_ID, "sales").some((x) => x.s.id === "undang-anggota"));
  assert.deepEqual(cariSlides("zzzz", ISI_ID), []);
  assert.deepEqual(cariSlides("  ", ISI_ID), []);
});

test("every slide has a title (or is the cover), notes and a known chapter", () => {
  for (const s of SLIDES) {
    assert.ok(CHAPTERS.includes(s.ch), `${s.key}: chapter ${s.ch}`);
    assert.ok(both(`dk.${s.key}.notes`), `${s.key}: notes`);
    if (s.key !== "cover") assert.ok(both(`dk.${s.key}.title`), `${s.key}: title`);
    for (let n = 1; n <= (s.how?.length || 0); n++) {
      assert.ok(both(`dk.${s.key}.h${n}.t`) && both(`dk.${s.key}.h${n}.d`), `${s.key}: how ${n}`);
    }
  }
  for (const ch of CHAPTERS) assert.ok(both(`dk.ch.${ch}`), `chapter ${ch}`);
});

test("each .lt (Founders) wording has the general wording next to it", () => {
  for (const key of Object.keys(DICT).filter((k) => k.endsWith(".lt"))) {
    assert.ok(both(key.slice(0, -3)), key);
  }
});

test("the story comes before the demo, and the map opens the demo", () => {
  const order = SLIDES.map((s) => CHAPTERS.indexOf(s.ch));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.equal(SLIDES.find((s) => s.ch === "demo").key, "map");
  assert.deepEqual(SLIDES.filter((s) => s.step).map((s) => s.step), [1, 2, 3, 4, 5, 6, 7]);
});
