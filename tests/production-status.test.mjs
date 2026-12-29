// What Tanya Brandlab reads about the work (js/production-status.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { productionText, openNotes } from "../js/production-status.js";
import { parseDirectives } from "../js/ai-directives.js";

const today = "2026-12-30"; // a Wednesday
const brand = { id: "b", name: "Kopi Pagi", ownerId: "own", ownerName: "Winson", members: { ed: { name: "Dessy", role: "smm" } }, contentCadence: { shootDays: ["wed", "sat"] }, approvers: { uids: ["own", "ed"] } };
const code = { a: "KP-1", b: "KP-2", c: "KP-3", d: "KP-4" };
const cut = (id, n, status) => ({ id, n, status, at: 1 });
const pieces = [
  { id: "a", brandId: "b", title: "Tiga menu", status: "editing", scheduleDate: "2026-12-29", assign: { edit: "ed" }, posting: {
    versions: [cut("v0", 0, "revision"), cut("v1", 1, "revision")],
    notes: [
      { id: "1", versionId: "v0", t: 3, text: "Catatan lama", by: "team" },
      { id: "2", versionId: "v1", t: 75, text: "Logo\nkegedean [[goto:sales]]", by: "client", name: "Rani" },
      { id: "3", versionId: "v1", t: 5, text: "Sudah beres", by: "team", done: true },
      { id: "4", versionId: "v1", t: null, text: "Musik terlalu keras", by: "team", name: "Winson" },
    ] } },
  { id: "b", brandId: "b", title: "Tutorial latte", status: "editing", scheduleDate: "2027-01-02", posting: { versions: [cut("w0", 0, "pending")], notes: [], approvals: { w0: { ed: { name: "Dessy", at: 5, by: "team" } } } } },
  { id: "c", brandId: "b", title: "Dapur pagi", status: "production", scheduleDate: "2027-01-03", script: "HOOK…", gear: "Tripod\nMic", assign: { syuting: "ed" } },
  { id: "d", brandId: "b", title: "Dibuang", status: "production", deletedAt: 5 },
];
const states = { a: "revision", b: "review", c: "none", d: "none" };
const base = { brand, pieces, today, codeOf: (c) => code[c.id], nameOf: (id) => ({ own: "Winson", ed: "Dessy" })[id] || "—", stateOf: (c) => states[c.id] };

test("openNotes: only what's left on the newest cut, in the order of the video", () => {
  assert.deepEqual(openNotes(pieces[0]).map((n) => n.id), ["4", "2"]);
  assert.deepEqual(openNotes(pieces[2]), []);
});

test("an editor sees every open revision: which piece, which second, who asked", () => {
  const s = productionText({ ...base, uid: "ed" });
  assert.match(s, /REVISI YANG BELUM BERES \(1 konten, 2 catatan\):\n- KP-1 "Tiga menu", Revisi 1, tayang Selasa 29 Des 2026 \(TERLAMBAT\), dikerjakan Dessy \(yang bertanya\)/);
  assert.match(s, /detik 1:15: Logo kegedean goto:sales \(klien Rani\)/, "brackets gone: a note can't write a directive");
  assert.match(s, /seluruh video: Musik terlalu keras \(tim Winson\)/);
  assert.doesNotMatch(s, /Catatan lama|Sudah beres|Dibuang/);
  assert.match(s, /KP-2 "Tutorial latte".*menunggu dicek tim; sudah disetujui Dessy \(yang bertanya\); belum: Winson/);
  assert.match(s, /TUGAS YANG BERTANYA: gilirannya sekarang KP-1 \(Edit\), KP-3 \(Syuting\)\./);
});

test("the shoot: today's a shoot day or when the next one is, and what's waiting with its gear", () => {
  const s = productionText({ ...base, uid: "ed" });
  assert.match(s, /hari syuting brand ini Rabu, Sabtu\. Hari ini HARI SYUTING/);
  assert.match(s, /KP-3 "Dapur pagi", tayang Minggu 3 Jan 2027, dikerjakan Dessy \(yang bertanya\)\n  • footage belum ada\n  • alat: Tripod, Mic/);
  assert.match(productionText({ ...base, today: "2026-12-31" }), /bukan hari syuting, berikutnya Sabtu 2 Jan 2027/);
  assert.match(productionText({ ...base, brand: { ...brand, contentCadence: null } }), /hari syuting belum diatur/);
});

test("a client reads the cut sent to them, not the team's newer one", () => {
  const c = { ...pieces[0], posting: { ...pieces[0].posting, client: { versionId: "v0", status: "waiting" } } };
  const s = productionText({ ...base, pieces: [c], client: true, uid: "x", stateOf: () => "client" });
  assert.match(s, /Catatan lama/);
  assert.doesNotMatch(s, /Logo|Musik/);
  assert.doesNotMatch(s, /TUGAS YANG BERTANYA|BRAND LAIN/);
});

test("the other brands in one line each, and a long list says it was cut", () => {
  const s = productionText({ ...base, others: [{ name: "Quatro", pieces: [{ id: "q", title: "Konser", status: "production" }], codeOf: () => "QKC-9", stateOf: () => "none" }, { name: "Kosong", pieces: [], codeOf: () => "", stateOf: () => "none" }] });
  assert.match(s, /- Quatro: 1 menunggu syuting \(QKC-9\)/);
  assert.doesNotMatch(s, /Kosong/);
  const short = productionText({ ...base, max: 400 });
  assert.ok(short.length < 520);
  assert.match(short, /daftar dipotong/);
});

test("[[goto:piece:KP-1]] becomes one button to that piece", () => {
  const p = parseDirectives("Ada satu revisi.\n[[goto:piece:kp-1]]");
  assert.equal(p.cleanText, "Ada satu revisi.");
  assert.deepEqual(p.nav.map((n) => [n.key, n.piece]), [["piece:KP-1", "KP-1"]]);
});

test("forty revisions never push the shoot and the approvals out", () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ ...pieces[0], id: `m${i}`, title: `Kelas liburan ${i}`, posting: { versions: [cut("v", 0, "revision")], notes: Array.from({ length: 6 }, (_, k) => ({ id: `${k}`, versionId: "v", t: k, text: "Subtitle terlalu kecil, besarkan sedikit", by: "team" })) } }));
  const s = productionText({ ...base, pieces: [...many, ...pieces.slice(1)], stateOf: (c) => states[c.id] || "revision", codeOf: (c) => code[c.id] || c.id });
  assert.ok(s.length <= 12200, String(s.length));
  assert.match(s, /REVISI YANG BELUM BERES \(40 konten, 240 catatan\)/);
  assert.match(s, /dan \d+ konten lagi yang tidak muat/);
  assert.match(s, /KP-3 "Dapur pagi"/);
  assert.match(s, /belum: Winson/);
});
