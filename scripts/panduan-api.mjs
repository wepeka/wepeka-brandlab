// The manual "Tanya AI" answers from, copied for the server.
//   node scripts/panduan-api.mjs   writes api/_guideManual.js
// The words live in js/modul/ (what the Pitch Deck shows) and the story slides
// in js/i18n/deck.js; api/ is bundled on its own and may not import from js/,
// so it gets them written out. Run this after changing any of those;
// tests/modul.test.mjs compares the file with what this makes.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ISI_ID from "../js/modul/isi-id.js";
import ISI_EN from "../js/modul/isi-en.js";
import DECK_DICT from "../js/i18n/deck.js";
import { MODUL_SLIDES, PERAN } from "../js/modul/kerangka.js";
import { pengetahuan, namaPeran } from "../js/modul/pengetahuan.js";

const judul = (s, isi) => (s.jenis === "cara" ? isi.cara.judul : s.jenis === "bab" ? isi.bab[s.bab].judul : isi.slides[s.page.id].judul);

export function manualFile() {
  const line = (k, v) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`;
  return [
    "// Written by scripts/panduan-api.mjs from js/modul/ and js/i18n/deck.js.",
    "// Don't edit it here: change the words there, then run the script again.",
    "export const MANUAL = {",
    line("id", pengetahuan({ isi: ISI_ID, dict: DECK_DICT, lang: "id" })),
    line("en", pengetahuan({ isi: ISI_EN, dict: DECK_DICT, lang: "en" })),
    "};",
    "// Every slide of the module: the id the manual gives its page, and its title.",
    "export const PAGES = {",
    ...MODUL_SLIDES.map((s) => line(s.id, { page: s.jenis === "bab" || !s.page ? s.id : s.page.id, id: judul(s, ISI_ID), en: judul(s, ISI_EN) })),
    "};",
    "export const ROLES = {",
    ...PERAN.map((p) => line(p, { id: namaPeran(p, "id"), en: namaPeran(p, "en") })),
    "};",
    "",
  ].join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = manualFile();
  writeFileSync(new URL("../api/_guideManual.js", import.meta.url), text);
  console.log(`api/_guideManual.js: ${Math.round(text.length / 1024)} KB`);
}
