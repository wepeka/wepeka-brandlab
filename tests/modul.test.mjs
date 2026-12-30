// The module inside the Pitch Deck (js/modul/, 2026-12-30) and "Tanya AI",
// which answers from the same words. What can go wrong without anyone seeing
// it: a page translated in one language only, a table with a row too many, a
// link to a page that isn't there, and the server's copy of the words
// (api/_guideManual.js) falling behind the slides.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";

import ID from "../js/modul/isi-id.js";
import EN from "../js/modul/isi-en.js";
import DECK from "../js/i18n/deck.js";
import { MODUL, GAMBAR, PERAN, BACA, MODUL_SLIDES, modulSlide, slideIdOf, untukPeran } from "../js/modul/kerangka.js";
import { TUJUAN } from "../js/modul/tujuan.js";
import { parseGuide } from "../js/guide-answer.js";
import { isAppQuestion } from "../js/chat-router.js";
import { guidePrompt, guideSystem, GUIDE_GOTO, GUIDE_MAX_TOKENS } from "../api/_guide.js";
import { manualFile } from "../scripts/panduan-api.mjs";

const root = new URL("../", import.meta.url);
const PAGES = MODUL.flatMap((b) => b.slides);
// The shape of a value: same keys, same number of rows, same kind of cell.
const shape = (v) => (Array.isArray(v) ? v.map(shape) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, shape(v[k])])) : typeof v);

describe("the module's pages", () => {
  test("every page has its words in both languages, and nothing is left over", () => {
    for (const isi of [ID, EN]) {
      assert.deepEqual(Object.keys(isi.slides).sort(), PAGES.map((s) => s.id).sort());
      assert.deepEqual(Object.keys(isi.bab).sort(), MODUL.map((b) => b.id).sort());
    }
  });
  test("Indonesian and English say the same things: same steps, rows and notes", () => {
    for (const s of PAGES) assert.deepEqual(shape(EN.slides[s.id]), shape(ID.slides[s.id]), s.id);
    for (const b of MODUL) assert.deepEqual(shape(EN.bab[b.id]), shape(ID.bab[b.id]), b.id);
    assert.deepEqual(shape(EN.cara), shape(ID.cara));
  });
  test("tables have as many rows and columns as kerangka.js says", () => {
    for (const s of PAGES.filter((x) => x.jenis === "tabel")) {
      const x = ID.slides[s.id];
      if (s.baris) assert.equal(x.baris.length, s.baris, s.id);
      if (s.lebar) assert.equal(x.kepala.length, s.lebar.length, s.id);
      for (const r of x.baris) assert.equal(r.length, x.kepala.length, s.id);
    }
    for (const s of PAGES.filter((x) => x.ke)) assert.equal(ID.slides[s.id].baris.length, s.ke.length, s.id);
  });
  test("no page is empty and no id is used twice", () => {
    for (const isi of [ID, EN]) for (const s of PAGES) assert.ok(isi.slides[s.id].judul.trim(), s.id);
    assert.equal(new Set(MODUL_SLIDES.map((s) => s.id)).size, MODUL_SLIDES.length);
  });
  test("every picture is there, has a size, and none is shipped unused", () => {
    const used = new Set([...PAGES.flatMap((s) => s.gambar || []), ...MODUL.map((b) => b.gambar)].filter(Boolean));
    for (const n of used) {
      assert.ok(GAMBAR[n]?.w && GAMBAR[n]?.h, `${n}: size`);
      assert.ok(existsSync(new URL(`assets/modul/${n}.webp`, root)), `${n}: file`);
    }
    assert.deepEqual(readdirSync(new URL("assets/modul/", root)).filter((f) => f.endsWith(".webp") && !used.has(f.slice(0, -5))), []);
  });
  test("chapters, app pages and roles it points at exist", () => {
    for (const s of [...MODUL, ...PAGES]) {
      if (s.buka) assert.ok(Object.hasOwn(TUJUAN, s.buka), `${s.id}: ${s.buka}`);
      for (const k of s.ke || []) assert.ok(slideIdOf(k), `${s.id}: ${k}`);
      if (s.peran !== "semua") for (const p of s.peran.split(" ")) assert.ok(PERAN.includes(p), `${s.id}: ${p}`);
    }
    for (const b of BACA) for (const k of [...b.dulu, ...b.lanjut]) assert.ok(slideIdOf(k), `${b.peran}: ${k}`);
    for (const p of PERAN) assert.ok(MODUL_SLIDES.some((s) => untukPeran(s, p) && s.page), p);
  });
  test("every place a slide or an answer can open has a name in both languages", () => {
    for (const k of Object.keys(TUJUAN)) assert.ok(DECK[`dk.m.to.${k}`]?.id && DECK[`dk.m.to.${k}`]?.en, k);
  });
  test("the AI is never called by a maker's name", () => {
    const words = JSON.stringify([ID, EN]) + JSON.stringify(Object.entries(DECK));
    assert.doesNotMatch(words, /claude|anthropic|deepseek|chatgpt-?\d|gemini/i);
  });
});

describe("what Tanya AI knows", () => {
  test("the server's copy is the slides' own words (else: node scripts/panduan-api.mjs)", () => {
    assert.ok(readFileSync(new URL("api/_guideManual.js", root), "utf8") === manualFile(), "api/_guideManual.js is behind js/modul/: run node scripts/panduan-api.mjs");
  });
  test("every chapter and page is in it, in both languages", () => {
    for (const [lang, isi] of [["id", ID], ["en", EN]]) {
      const text = guideSystem(lang);
      for (const s of PAGES) assert.ok(text.includes(`[${s.id}] ${isi.slides[s.id].judul}`), `${lang}: ${s.id}`);
      for (const b of MODUL) assert.ok(text.includes(`[bab-${b.id}] ${isi.bab[b.id].judul}`), `${lang}: ${b.id}`);
    }
  });
  test("it may send people to the same pages the app knows", () => {
    assert.deepEqual([...GUIDE_GOTO].sort(), Object.keys(TUJUAN).sort());
  });
  test("the prompt is the server's: only the question, a known slide and role, and a short history get in", () => {
    const p = guidePrompt({ question: " Gimana caranya? ", slide: "undang-anggota", role: "smm", lang: "id", system: "x", history: [...Array(20)].map((_, i) => ({ role: "user", content: `${i}`.repeat(2000) })) });
    assert.equal(p.system, guideSystem("id"));
    assert.match(p.user, /^\[context\] slide \[undang-anggota\] Undang anggota; this person's role: Editor & Sosmed\nGimana caranya\?$/);
    assert.equal(p.maxTokens, GUIDE_MAX_TOKENS);
    assert.equal(p.history.length, 6);
    assert.ok(p.history.every((m) => m.content.length <= 900));
    const odd = guidePrompt({ question: "hai", slide: "constructor", role: "__proto__", lang: "xx" });
    assert.equal(odd.user, "[context] no slide of the manual is open\nhai");
    assert.equal(odd.system, guideSystem("id"));
    assert.equal(guidePrompt({ question: "   " }), null);
    assert.ok(guidePrompt({ question: "a".repeat(9000) }).user.length < 1300);
  });
});

describe("reading an answer", () => {
  test("links come off the text, and only pages that exist are kept", () => {
    assert.deepEqual(parseGuide("Tekan **Undang**.\n\n[[slide:undang-anggota]]\n[[goto:team]]"), { text: "Tekan **Undang**.", slide: "undang-anggota", goto: "team", wa: false, handoff: null });
    assert.deepEqual(parseGuide("Oke.\n[[slide:karangan]]\n[[goto:constructor]]"), { text: "Oke.", slide: null, goto: null, wa: false, handoff: null });
    assert.equal(parseGuide("[[slide:goals]]").slide, "bab-goals");
  });
  test("being told to ask the team always comes with a way to do it", () => {
    const a = parseGuide("Aku nggak tahu harganya.\n[[goto:plans]]\n[[goto:wa]]");
    assert.equal(a.goto, "plans");
    assert.equal(a.wa, true);
  });
  test("a hand-over is read, any other or half tag is never shown", () => {
    assert.equal(parseGuide("[[handoff:consultant]]").handoff, "consultant");
    assert.equal(parseGuide("[[handoff:hacker]]").handoff, null);
    assert.equal(parseGuide("Halo [[apa:saja]]").text, "Halo");
    assert.equal(parseGuide("Tekan Simpan.\n[[slide:undang").text, "Tekan Simpan.");
    assert.equal(parseGuide(`Lihat [${"undang-anggota"}] ya`).text, "Lihat ya");
  });
  test("a page's second half is still that page", () => {
    assert.ok(modulSlide("perjalanan-satu-konten-2"));
    assert.equal(slideIdOf("Perjalanan-Satu-Konten"), "perjalanan-satu-konten");
  });
});

test("the chat sends questions about the app here, and questions about their brand to the Konsultan", () => {
  for (const q of ["gimana cara undang tim?", "how do I connect Google Drive?", "gimana cara pakai teleprompter?"]) assert.ok(isAppQuestion(q), q);
  for (const q of ["gimana cara naikin followers?", "bikinin caption promo", "kenapa views aku turun?"]) assert.ok(!isAppQuestion(q), q);
});
