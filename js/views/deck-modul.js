// The module ("Modul Brandlab", 13 chapters) as Pitch Deck slides
// (js/views/deck.js, which owns moving about, the address and the frame).
// This file only turns one entry of js/modul/kerangka.js plus its words
// (js/modul/isi-id.js / isi-en.js) into a slide: real text and tables, so it
// reads on a phone and can be searched, and one real picture that is only
// asked for when its slide opens (a slide isn't in the page before that).
//
// ctx = { isi, brandId, brand, uid, peran, order (visible slide ids),
//         tick(id) → bool }
import { icon } from "../icons.js";
import { escapeHtml as esc } from "../dom.js";
import { MODUL, BACA, GAMBAR, gambarUrl, modulSlide, untukPeran } from "../modul/kerangka.js";
import { tujuanLink } from "../guide-links.js";
import { getLang, t } from "../i18n.js";

// A chapter wears the colours of the part of the app it is about.
export const BAB_WARNA = {
  cara: ["#FFD23F", "#FF9F1C"], pahami: ["#FFD23F", "#FF9F1C"], mulai: ["#FF8A6B", "#FF4F9A"], mybrand: ["#FFA52B", "#FF5F2E"],
  goals: ["#30D97D", "#0FA3A3"], tim: ["#B79BFF", "#7C5CF5"], create: ["#5AABFF", "#4F6DF5"], jadwal: ["#FF8FC0", "#C06CF0"],
  chat: ["#2FD3C6", "#3B9BFF"], report: ["#A974FF", "#E04FD8"], sales: ["#C8F03C", "#2BC96B"], board: ["#FF6FAE", "#FF7A45"],
  rutin: ["#FFC94A", "#FF8A3D"], akun: ["#8FD0FF", "#4FA3E8"],
};

// The words in the app's language, fetched once, when the deck needs them.
let isiLang = "", isiLoad = null;
export function loadIsi() {
  const lang = getLang() === "en" ? "en" : "id";
  if (isiLoad && isiLang === lang) return isiLoad;
  isiLang = lang;
  isiLoad = (lang === "en" ? import("../modul/isi-en.js") : import("../modul/isi-id.js")).then((m) => m.default);
  isiLoad.catch(() => { isiLoad = null; });
  return isiLoad;
}

const a = (i) => `data-a style="--i:${i}"`;
// **bold** = a button or page; everything else is plain text.
const rich = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
const plain = (s) => String(s || "").replace(/\*\*/g, "");
const babNo = (id) => MODUL.findIndex((b) => b.id === id) + 1;
export const peranLabel = (k) => t(`dk.m.role.${k}`);

export function judulModul(s, isi) {
  if (!isi) return "";
  if (s.jenis === "cara") return isi.cara.judul;
  if (s.jenis === "bab") return isi.bab[s.bab].judul;
  return isi.slides[s.page.id].judul + (s.bagianDari ? ` (${s.bagian}/${s.bagianDari})` : "");
}
export const babLabel = (s, isi) => (s.bab === "cara" ? t("dk.m.module") : t("dk.m.babOf", { n: babNo(s.bab), title: isi ? isi.bab[s.bab].judul : "" }).replace(/ · $/, ""));

// Everything written on a slide, lowercase, for "Cari di modul".
const cari = new WeakMap();
export function teksSlide(s, isi) {
  let all = cari.get(isi);
  if (!all) cari.set(isi, (all = new Map()));
  if (all.has(s.id)) return all.get(s.id);
  const words = [];
  const walk = (x) => { if (typeof x === "string") words.push(x); else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === "object") Object.values(x).forEach(walk); };
  if (s.jenis === "cara") walk(isi.cara);
  else if (s.jenis === "bab") walk(isi.bab[s.bab]);
  else {
    const x = isi.slides[s.page.id];
    walk(s.bagianDari ? { ...x, baris: x.baris.slice(s.dari, s.sampai) } : x);
  }
  const text = plain(words.join(" ")).toLowerCase();
  all.set(s.id, text);
  return text;
}

function bukaHTML(key, ctx) {
  const to = key && tujuanLink(key, ctx);
  if (!to) return "";
  const label = t("dk.m.open", { page: to.label });
  const dot = `<span class="dk-btn-dot">${icon("arrowRight", { size: 16 })}</span>`;
  return to.gate
    ? `<button type="button" class="dk-btn" data-gate>${icon("lock", { size: 15 })}${esc(label)}${dot}</button>`
    : `<a class="dk-btn" href="${esc(to.href)}">${esc(label)}${dot}</a>`;
}

// ---- Pieces ----
function headHTML(s, x, ctx) {
  return `<header class="dk-md-head">
    <p class="dk-md-bab" ${a(0)}>${esc(babLabel(s, ctx.isi))}</p>
    <h2 class="dk-h dk-md-h" ${a(1)}>${esc(x.judul)}${s.bagianDari ? ` <small>${s.bagian}/${s.bagianDari}</small>` : ""}</h2>
    ${x.guna ? `<p class="dk-lead" ${a(2)}>${rich(x.guna)}</p>` : ""}
    ${x.oleh ? `<p class="dk-md-oleh" ${a(2)}>${icon("users", { size: 15 })}<span>${esc(t("dk.m.by"))}: <b>${esc(plain(x.oleh))}</b></span></p>` : ""}
  </header>`;
}

function footHTML(s, x, ctx) {
  // A table on two slides: its note and its button close the second one.
  const last = !s.bagianDari || s.bagian === s.bagianDari;
  const note = last && x.catatan ? `<p class="dk-md-note">${icon("info", { size: 16 })}<span>${rich(x.catatan)}</span></p>` : "";
  const open = last ? bukaHTML(s.page.buka, ctx) : "";
  return note || open ? `<footer class="dk-md-foot" ${a(6)}>${note}${open}</footer>` : "";
}

// Steps. A step whose number is on the picture is black, like the number
// there; the others wear the slide's colour.
function langkahHTML(list, { from = 1, marked = [] } = {}) {
  return `<ol class="dk-md-steps">${list.map((x, i) => {
    const n = i + from;
    return `<li class="${marked.includes(n) ? "is-marked" : ""}"><span class="dk-md-n">${n}</span><span>${rich(x)}</span></li>`;
  }).join("")}</ol>`;
}

const tall = (g) => g.h > g.w;
const phone = (g) => g.h > g.w * 1.7;
function gambarHTML(nama, { pins = true, alt = "" } = {}) {
  const g = GAMBAR[nama];
  const dots = pins && g.titik ? Object.entries(g.titik).map(([n, [x, y]]) => `<span class="dk-pin" style="left:${x}%;top:${y}%">${n}</span>`).join("") : "";
  return `<button type="button" class="dk-pic${tall(g) ? " is-tall" : ""}" data-zoom="${nama}" data-pins="${pins ? 1 : ""}" aria-label="${esc(t("dk.m.zoom", { title: alt }))}" style="--w:${g.w};--h:${g.h}">
    <img src="${gambarUrl(nama)}" width="${g.w}" height="${g.h}" alt="${esc(alt)}" decoding="async" />${dots}</button>`;
}
export function zoomHTML(nama, pins, alt) {
  const g = GAMBAR[nama];
  if (!g) return "";
  const dots = pins && g.titik ? Object.entries(g.titik).map(([n, [x, y]]) => `<span class="dk-pin" style="left:${x}%;top:${y}%">${n}</span>`).join("") : "";
  return `<div class="dk-zoom-scroll"><div class="dk-zoom-pic" style="--w:${g.w};--h:${g.h}"><img src="${gambarUrl(nama)}" width="${g.w}" height="${g.h}" alt="${esc(alt)}" />${dots}</div></div>
    <button type="button" class="dk-x" data-close>${icon("x", { size: 18 })}${esc(t("dk.m.close"))}</button>`;
}

// Numbers that are on the picture, unless the page says they don't match.
const markedOf = (nama, page) => (page.tanpaAngka ? [] : Object.keys(GAMBAR[nama]?.titik || {}).map(Number));

function tabelHTML(s, x, ctx) {
  const rows = s.bagianDari ? x.baris.slice(s.dari, s.sampai) : x.baris;
  const cols = (s.page.lebar || []).map((w) => `<col style="width:${w}%">`).join("");
  if (s.page.matriks) return matriksHTML(s, x, cols, ctx);
  return `<div class="dk-sheet" ${a(3)}><table class="dk-tbl"><colgroup>${cols}</colgroup>
    <thead><tr>${x.kepala.map((h) => `<th scope="col">${rich(h)}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td data-k="${esc(plain(x.kepala[i]))}"><div>${rich(c)}</div></td>`).join("")}</tr>`).join("")}</tbody>
  </table></div>`;
}

// Who can do what. On a phone eight columns don't fit, so each part lists
// the roles per answer instead ("Ubah: Pemilik, Admin").
const PERAN_KOLOM = ["", "pemilik", "admin", "creator", "smm", "sales", "viewer", "klien"];
function matriksHTML(s, x, cols, ctx) {
  const mine = Math.max(0, PERAN_KOLOM.indexOf(ctx.peran || "-"));
  const off = x.baris.at(-1).at(-1); // "Tidak" / "No"
  const cls = (c, i) => [i && c === off ? "is-off" : "", mine && i === mine ? "is-mine" : ""].filter(Boolean).join(" ");
  const table = `<table class="dk-tbl is-matrix"><colgroup>${cols}</colgroup>
    <thead><tr>${x.kepala.map((h, i) => `<th scope="col" class="${mine && i === mine ? "is-mine" : ""}">${rich(h)}</th>`).join("")}</tr></thead>
    <tbody>${x.baris.map((r) => `<tr>${r.map((c, i) => `<td class="${cls(c, i)}">${rich(c)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
  const list = `<dl class="dk-mx">${x.baris.map((r) => {
    const by = new Map();
    r.slice(1).forEach((c, i) => by.set(c, [...(by.get(c) || []), x.kepala[i + 1]]));
    return `<div><dt>${rich(r[0])}</dt>${[...by].map(([v, who]) => `<dd class="${v === off ? "is-off" : ""}"><b>${rich(v)}</b><span>${esc(who.join(", "))}</span></dd>`).join("")}</div>`;
  }).join("")}</dl>`;
  return `<div class="dk-sheet" ${a(3)}>${table}${list}</div>`;
}

function centangHTML(s, x, ctx) {
  return `<ol class="dk-checks" ${a(3)}>${x.baris.map(([title, what, result], i) => {
    const id = `${s.page.id}:${i}`;
    const bab = s.page.ke?.[i];
    return `<li><label><input type="checkbox" data-tick="${id}" ${ctx.tick(id) ? "checked" : ""} /><span class="dk-check-box" aria-hidden="true">${icon("check", { size: 15 })}</span>
      <span class="dk-check-t"><b>${rich(title)}</b><span>${rich(what)}</span><small>${rich(result)}</small></span></label>
      ${bab ? `<button type="button" class="dk-check-go" data-go="bab-${bab}">${esc(t("dk.m.readBab", { n: babNo(bab) }))}</button>` : ""}</li>`;
  }).join("")}</ol>`;
}

// ---- Whole slides ----
function pageHTML(s, ctx) {
  const x = ctx.isi.slides[s.page.id];
  const head = headHTML(s, x, ctx), foot = footHTML(s, x, ctx);
  const alt = plain(x.judul);
  switch (s.jenis) {
    case "langkah": {
      const nama = s.page.gambar[0];
      return `<div class="dk-md-cols${tall(GAMBAR[nama]) ? " is-tall" : ""}">
        <div class="dk-md-copy">${head}<div class="dk-sheet" ${a(3)}>${langkahHTML(x.langkah, { marked: markedOf(nama, s.page) })}</div>${foot}</div>
        <div class="dk-md-pic" ${a(2)}>${gambarHTML(nama, { alt, pins: !s.page.tanpaAngka })}</div>
      </div>`;
    }
    case "pasang": {
      let n = 1;
      const parts = x.bagian.map((b, k) => {
        const nama = s.page.gambar[k];
        const html = `<section class="dk-md-part${phone(GAMBAR[nama]) ? " is-phone" : ""}" ${a(3 + k)}>${gambarHTML(nama, { alt, pins: !s.page.tanpaAngka })}<div class="dk-sheet">${langkahHTML(b.langkah, { from: n, marked: markedOf(nama, s.page) })}${b.catatan ? `<p class="dk-md-hint">${rich(b.catatan)}</p>` : ""}</div></section>`;
        n += b.langkah.length;
        return html;
      }).join("");
      return `<div class="dk-md">${head}<div class="dk-md-pair">${parts}</div>${foot}</div>`;
    }
    case "peranan":
      return `<div class="dk-md">${head}<div class="dk-md-role">
        <div class="dk-sheet" ${a(3)}>${langkahHTML(x.langkah)}</div>
        <div class="dk-md-side"><section class="dk-sheet" ${a(4)}><h3>${esc(t("dk.m.doneWhen"))}</h3><ul class="dk-md-done">${x.selesai.map((r) => `<li>${icon("check", { size: 15 })}<span>${rich(r)}</span></li>`).join("")}</ul></section>
        <section class="dk-sheet" ${a(5)}><h3>${esc(t("dk.m.remember"))}</h3>${x.ingat.map((r) => `<p>${rich(r)}</p>`).join("")}</section></div>
      </div>${foot}</div>`;
    case "tabel":
      return `<div class="dk-md">${head}${tabelHTML(s, x, ctx)}${foot}</div>`;
    case "centang":
      return `<div class="dk-md">${head}${centangHTML(s, x, ctx)}${foot}</div>`;
    case "urut":
      return `<div class="dk-md">${head}<ol class="dk-relay dk-sheet" ${a(3)}>${x.baris.map(([who, what], i) => `<li><span class="dk-md-n">${i + 1}</span><b>${esc(plain(who))}</b><span>${rich(what)}</span></li>`).join("")}</ol>${foot}</div>`;
    case "galeri":
      return `<div class="dk-md">${head}<div class="dk-phones">${x.isi.map((cap, i) => `<figure ${a(3 + i)}>${gambarHTML(s.page.gambar[i], { alt: plain(cap), pins: false })}<figcaption>${rich(cap)}</figcaption></figure>`).join("")}</div>${foot}</div>`;
    case "kolom":
      return `<div class="dk-md">${head}<div class="dk-three">${x.isi.map((k, i) => `<section class="dk-sheet" ${a(3 + i)}><h3>${esc(plain(k.judul))}</h3><ul>${k.isi.map((r) => `<li>${rich(r)}</li>`).join("")}</ul></section>`).join("")}</div>${foot}</div>`;
    default:
      return "";
  }
}

// A chapter's opening: what it is for and its pages, each a jump.
function babHTML(s, ctx) {
  const b = s.page, x = ctx.isi.bab[b.id];
  const pages = b.slides.filter((p) => untukPeran(p, ctx.peran));
  return `<div class="dk-md-cols is-bab">
    <div class="dk-md-copy">
      <p class="dk-md-bab" ${a(0)}>${esc(t("dk.m.bab", { n: babNo(b.id), total: MODUL.length }))}</p>
      <h2 class="dk-h" ${a(1)}>${esc(x.judul)}</h2>
      <p class="dk-lead" ${a(2)}>${rich(x.lead)}</p>
      <ol class="dk-md-list${pages.length > 6 ? " is-long" : ""}" ${a(3)}>${pages.map((p) => `<li><button type="button" data-go="${p.id}"><span>${esc(plain(ctx.isi.slides[p.id].judul))}</span>${icon("chevronRight", { size: 16 })}</button></li>`).join("")}</ol>
    </div>
    <div class="dk-md-pic" ${a(2)}>${gambarHTML(b.gambar, { alt: x.judul, pins: false })}</div>
  </div>`;
}

const roleOptions = (sel) => [["", t("dk.m.role.all")], ...["pemilik", "admin", "creator", "smm", "sales", "viewer", "klien"].map((k) => [k, peranLabel(k)])]
  .map(([k, label]) => `<option value="${k}" ${k === (sel || "") ? "selected" : ""}>${esc(label)}</option>`).join("");
export const rolePickHTML = (sel) => `<label class="dk-role"><span>${esc(t("dk.m.roleLabel"))}</span><select data-role>${roleOptions(sel)}</select></label>`;

// "Cara membaca modul ini": where each role starts, every item a jump.
function caraHTML(s, ctx) {
  const x = ctx.isi.cara;
  const name = (id) => plain(ctx.isi.bab[id]?.judul || ctx.isi.slides[id]?.judul || id);
  const jump = (id) => `<button type="button" class="dk-link" data-go="${modulSlide(id) ? id : `bab-${id}`}">${esc(name(id))}</button>`;
  return `<div class="dk-md">
    <header class="dk-md-head"><p class="dk-md-bab" ${a(0)}>${esc(t("dk.m.module"))}</p>
      <h2 class="dk-h dk-md-h" ${a(1)}>${esc(x.judul)}</h2><p class="dk-lead" ${a(2)}>${rich(x.guna)}</p></header>
    <div class="dk-md-bar" ${a(3)}>${rolePickHTML(ctx.peran)}<p>${esc(t("dk.m.roleHint"))}</p></div>
    <div class="dk-sheet" ${a(4)}><table class="dk-tbl"><colgroup><col style="width:20%"><col style="width:48%"><col style="width:32%"></colgroup>
      <thead><tr>${x.kepala.map((h) => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead>
      <tbody>${BACA.map((b) => `<tr class="${b.peran === ctx.peran ? "is-mine" : ""}"><td data-k="${esc(x.kepala[0])}"><div><b>${esc(peranLabel(b.peran))}</b></div></td>
        <td data-k="${esc(x.kepala[1])}"><div>${b.dulu.map(jump).join(", ")}</div></td><td data-k="${esc(x.kepala[2])}"><div>${b.lanjut.length ? b.lanjut.map(jump).join(", ") : esc(x.sisanya)}</div></td></tr>`).join("")}</tbody></table></div>
    <footer class="dk-md-foot is-legend" ${a(6)}><p class="dk-legend"><span class="dk-md-n is-black">1</span>${esc(x.angka[0])}</p><p class="dk-legend"><span class="dk-md-n">1</span>${esc(x.angka[1])}</p>
      <p class="dk-md-note">${icon("info", { size: 16 })}<span>${rich(x.catatan)}</span></p></footer>
  </div>`;
}

export function modulHTML(s, ctx) {
  if (!ctx.isi) return `<div class="dk-md dk-md-wait"><p class="dk-md-bab">${esc(babLabel(s, null))}</p><p class="dk-lead">${esc(t("dk.m.loading"))}</p></div>`;
  if (s.jenis === "cara") return caraHTML(s, ctx);
  if (s.jenis === "bab") return babHTML(s, ctx);
  return pageHTML(s, ctx);
}
