// What "Tanya AI" knows about Brandlab: the module's own pages written out as
// plain text, from the very same words the Pitch Deck slides show
// (isi-id.js / isi-en.js through kerangka.js), plus the story slides in front
// (js/i18n/deck.js). One source for both, so an answer and its slide can't
// drift apart. Pure: scripts/panduan-api.mjs writes it out for the server.
//
// Every page starts with "[id] Title"; the model ends an answer with
// [[slide:id]] and the chat turns that into a button to the slide.
import { MODUL, BACA } from "./kerangka.js";

const WORDS = {
  id: { untuk: "untuk", semua: "semua orang", hasil: "Selesai kalau", ingat: "Ingat", catatan: "Catatan", peran: { pemilik: "Pemilik", admin: "Admin", creator: "Content Creator", smm: "Editor & Sosmed", sales: "Sales", viewer: "Viewer", klien: "Klien" }, bab: "BAB", cerita: "KENALAN DENGAN BRANDLAB", oleh: "Dikerjakan oleh", mulai: "baca dulu", lanjut: "lanjut ke" },
  en: { untuk: "for", semua: "everyone", hasil: "Done when", ingat: "Remember", catatan: "Note", peran: { pemilik: "Owner", admin: "Admin", creator: "Content Creator", smm: "Editor & Social Media", sales: "Sales", viewer: "Viewer", klien: "Client" }, bab: "CHAPTER", cerita: "MEET BRANDLAB", oleh: "Done by", mulai: "read first", lanjut: "then" },
};

export const namaPeran = (peran, lang) => (WORDS[lang] || WORDS.id).peran[peran] || "";
const numbered = (list, from = 1) => list.map((x, i) => `${i + from}. ${x}`);

// One page as text: every word of it, in the order it is read.
export function halamanTeks(s, x, w) {
  const who = s.peran === "semua" ? w.semua : s.peran.split(" ").map((p) => w.peran[p]).join(", ");
  const out = [`[${s.id}] ${x.judul} (${w.untuk}: ${who})`];
  if (x.guna) out.push(x.guna);
  if (x.oleh) out.push(`${w.oleh}: ${x.oleh}`);
  if (s.jenis === "langkah") out.push(...numbered(x.langkah));
  else if (s.jenis === "pasang") {
    let n = 1;
    for (const b of x.bagian) {
      out.push(...numbered(b.langkah, n));
      n += b.langkah.length;
      if (b.catatan) out.push(`${w.catatan}: ${b.catatan}`);
    }
  } else if (s.jenis === "peranan") {
    out.push(...numbered(x.langkah), `${w.hasil}: ${x.selesai.join("; ")}`, `${w.ingat}: ${x.ingat.join(" ")}`);
  } else if (s.jenis === "tabel") {
    out.push(x.kepala.join(" | "), ...x.baris.map((r) => `- ${r.join(" | ")}`));
  } else if (s.jenis === "centang" || s.jenis === "urut") out.push(...x.baris.map((r) => `- ${r.join(" | ")}`));
  else if (s.jenis === "galeri") out.push(...x.isi.map((r) => `- ${r}`));
  else if (s.jenis === "kolom") for (const k of x.isi) out.push(`${k.judul}:`, ...k.isi.map((r) => `- ${r}`));
  if (x.catatan) out.push(`${w.catatan}: ${x.catatan}`);
  return out.join("\n");
}

// The whole module. `isi` = isi-id.js or isi-en.js, `lang` = "id" | "en".
export function modulTeks(isi, lang = "id") {
  const w = WORDS[lang] || WORDS.id;
  const judulOf = (id) => isi.bab[id]?.judul || isi.slides[id]?.judul || id;
  const cara = [`[cara-baca] ${isi.cara.judul}`, isi.cara.guna, ...BACA.map((b) => `- ${w.peran[b.peran]}: ${w.mulai} ${b.dulu.map(judulOf).join(", ")}; ${w.lanjut} ${b.lanjut.length ? b.lanjut.map(judulOf).join(", ") : isi.cara.sisanya}`), isi.cara.catatan].join("\n");
  return [cara, ...MODUL.map((b) => {
    const bab = isi.bab[b.id];
    return [`${w.bab} [bab-${b.id}] ${bab.judul}\n${bab.lead}`, ...b.slides.map((s) => halamanTeks(s, isi.slides[s.id], w))].join("\n\n");
  })].join("\n\n");
}

// The story slides: only their title and first paragraph (the module says how
// everything works; an answer about "why Brandlab" needs these).
const CERITA = ["problem", "scatter", "market", "whatif", "home", "intro", "ai", "diff", "flow", "eco", "together", "feedback"];
export function ceritaTeks(dict, lang = "id") {
  const w = WORDS[lang] || WORDS.id;
  const say = (key) => String(dict[key]?.[lang] || dict[key]?.id || "").replace(/<[^>]+>/g, "").replace(/\n/g, " ").trim();
  return [w.cerita, ...CERITA.map((k) => `- ${say(`dk.${k}.title`)} ${say(`dk.${k}.def`)} ${say(`dk.${k}.lead`)}`.replace(/\s+/g, " ").trim())].join("\n");
}

export function pengetahuan({ isi, dict, lang = "id" }) {
  return `${ceritaTeks(dict, lang)}\n\n${modulTeks(isi, lang)}`;
}
