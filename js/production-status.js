// What "Tanya Brandlab" knows about the work itself (owner, 2026-12-29: "AI
// brandlab buat bisa baca kondisi keseluruhan brandlab termasuk revisi apa
// aja di konten mana aja (buat editor) / buat orang yg syuting bisa tanya di
// AI agenda syuting apa aja hari ini"): how many pieces sit at each stage,
// every open revision note with its second and who asked, who still has to
// approve what, what's ready to post, what's waiting to be shot.
//
// Pure: js/consultant-panel.js hands in the pieces and the helpers that know
// the store. It reads what this person may see in Creator, nothing more: a
// client gets the cuts sent to them (`client`).
import { STEP_KEYS, stageOf } from "./stage-colors.js";
import { approvalStand } from "./approvals.js";
import { assignOf, noteFor, usualOf, standing } from "./tugas.js";
import { gearItems } from "./rencana.js";

const STAGE = { idea: "Ide", script: "Script", shoot: "Syuting", edit: "Edit", upload: "Upload", done: "Tayang" };
const DAY = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const KEY = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const weekday = (iso) => new Date(`${iso}T00:00:00`).getDay();
// "Sabtu 2 Jan 2027": the model repeats a date the way it reads it.
const day = (iso) => { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return `${DAY[weekday(iso.slice(0, 10))]} ${d} ${MONTH[m - 1]} ${y}`; };
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const one = (s, n) => { const x = String(s || "").replace(/\s+/g, " ").replace(/\[\[|\]\]/g, "").trim(); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };
const add = (iso, n) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const byAir = (a, b) => (a.scheduleDate || "9999").localeCompare(b.scheduleDate || "9999") || String(a.posting?.time || "").localeCompare(String(b.posting?.time || ""));

// The cut its notes are read on: a client's is the one sent to them.
const cutOf = (c, client) => { const p = c.posting || {}; const v = p.versions || []; return client ? v.find((x) => x.id === p.client?.versionId) || null : v[v.length - 1] || null; };
// Notes still to do on a piece: on its newest cut, and what's left of the
// cut before when the new one hasn't been checked yet.
export function openNotes(c, client = false) {
  const v = cutOf(c, client);
  if (!v) return [];
  return (c.posting.notes || []).filter((n) => n.versionId === v.id && !n.done && n.text).sort((a, b) => (a.t ?? -1) - (b.t ?? -1));
}

export function productionText({ brand, pieces, today, uid = "", client = false, codeOf, nameOf = () => "", stateOf, others = [], max = 12000 }) {
  const usual = usualOf(brand);
  const live = pieces.filter((c) => c && !c.archived && !c.deletedAt && c.status !== "archived" && !(client && c.trialOf && !c.posting?.client));
  const at = (k) => live.filter((c) => stageOf(c) === k);
  const label = (c) => `${codeOf(c) ? `${codeOf(c)} ` : ""}"${one(c.title || "(tanpa judul)", 70)}"`;
  const air = (c) => (c.scheduleDate ? `tayang ${day(c.scheduleDate)}${c.posting?.time ? ` ${c.posting.time}` : ""}${stageOf(c) !== "done" && c.scheduleDate < today ? " (TERLAMBAT)" : ""}` : "belum ada tanggal tayang");
  const who = (c, part) => { const id = assignOf(c, usual)[part]; const n = id && id !== "-" && nameOf(id); return n && n !== "—" ? `, dikerjakan ${n}${id === uid ? " (yang bertanya)" : ""}` : ""; };
  const you = (id) => (id && id === uid ? " (yang bertanya)" : "");
  const out = [];
  // Each part has its own room: forty revisions never push the shoot out.
  const section = (title, rows, none, cap = 25, count = rows.length, room = max * 0.16) => {
    if (!rows.length) { if (none) out.push(`${title}: ${none}`); return; }
    const shown = [];
    let used = 0;
    for (const r of rows.slice(0, cap)) {
      if (shown.length && used + r.length > room) break;
      shown.push(r);
      used += r.length;
    }
    const left = rows.length - shown.length;
    out.push(`${title} (${count}):\n${shown.join("\n")}${left ? `\n- … dan ${left} konten lagi yang tidak muat di sini (sebutkan jumlahnya, lengkapnya ada di Creator)` : ""}`);
  };

  out.push(`Hari ini ${day(today)}. Konten per tahap: ${STEP_KEYS.map((k) => `${STAGE[k]} ${at(k).length}`).join(", ")}.`);

  // 1. Revisions: which piece, which second, who asked.
  const withNotes = live.filter((c) => stageOf(c) !== "done").map((c) => ({ c, v: cutOf(c, client), notes: openNotes(c, client) }));
  const revising = withNotes.filter((x) => x.v && (x.notes.length || stateOf(x.c) === "revision")).sort((a, b) => byAir(a.c, b.c));
  section("REVISI YANG BELUM BERES", revising.map(({ c, v, notes }) => {
    const head = `- ${label(c)}, ${v.n ? `Revisi ${v.n}` : "Original"}, ${air(c)}${who(c, "edit")}${v.status === "approved" ? " [video sudah disetujui, ini komentar tambahan]" : stateOf(c) === "revision" ? " [minta revisi]" : ""}`;
    const list = notes.slice(0, 12).map((n) => `  • ${n.t === null || n.t === undefined ? "seluruh video" : `detik ${clock(n.t)}`}: ${one(n.text, 220)} (${n.by === "client" ? "klien" : "tim"}${n.name && !(client && n.by !== "client") ? ` ${one(n.name, 30)}` : ""})`);
    return [head, ...(list.length ? list : ["  • (belum ada catatan tertulis)"]), ...(notes.length > 12 ? [`  • … dan ${notes.length - 12} catatan lagi`] : [])].join("\n");
  }), "tidak ada.", 25, `${revising.length} konten, ${revising.reduce((n, x) => n + x.notes.length, 0)} catatan`, max * 0.5);

  // 2. Who still has to look or approve.
  const waiting = live.filter((c) => ["review", "client"].includes(stateOf(c))).sort(byAir);
  section("MENUNGGU DICEK / DISETUJUI", waiting.map((c) => {
    const s = approvalStand(brand, c.posting, cutOf(c, client));
    const done = s.list.map((a) => `${a.name || (a.by === "client" ? "klien" : "tim")}${you(a.uid)}`).join(", ");
    const left = s.missing.map((a) => `${a.name || "seseorang di tim"}${you(a.uid)}`).join(", ");
    return `- ${label(c)}, ${air(c)}: ${client ? "menunggu persetujuan klien (yang bertanya)" : stateOf(c) === "client" ? "sedang di klien" : "menunggu dicek tim"}${done ? `; sudah disetujui ${done}` : ""}${left ? `; belum: ${left}` : ""}`;
  }), "tidak ada.");

  // 3. Shooting. Brandlab keeps shoot DAYS (Jadwal Kerja), not a date per piece.
  const days = (brand?.contentCadence?.shootDays || []).filter((d) => KEY.includes(d));
  const isDay = days.includes(KEY[weekday(today)]);
  const next = days.length && !isDay ? [1, 2, 3, 4, 5, 6].map((n) => add(today, n)).find((d) => days.includes(KEY[weekday(d)])) : "";
  const shoot = at("shoot").sort(byAir);
  out.push(days.length
    ? `JADWAL SYUTING: hari syuting brand ini ${days.map((d) => DAY[KEY.indexOf(d)]).join(", ")}. Hari ini ${isDay ? "HARI SYUTING" : `bukan hari syuting, berikutnya ${day(next)}`}.`
    : "JADWAL SYUTING: hari syuting belum diatur (Kalender → Atur jadwal).");
  section("KONTEN YANG MENUNGGU SYUTING, urut dari yang paling dekat tayang (tanggal di sini tanggal TAYANG, bukan tanggal syuting)", shoot.map((c) => {
    const clips = c.footage?.files?.length || 0;
    const note = noteFor(c, "syuting");
    return [`- ${label(c)}, ${air(c)}${who(c, "syuting")}`,
      `  • ${clips ? `footage sudah ada ${clips} klip` : "footage belum ada"}${String(c.script || "").trim() ? "" : "; script masih kosong"}`,
      ...(note ? [`  • catatan syuting: ${one(note, 200)}`] : []),
      ...(gearItems(c.gear).length ? [`  • alat: ${one(gearItems(c.gear).join(", "), 160)}`] : [])].join("\n");
  }), "tidak ada.", 15);
  const soon = at("script").filter((c) => c.scheduleDate && c.scheduleDate <= add(today, 10)).sort(byAir);
  section("SCRIPT BELUM SELESAI PADAHAL TAYANG ≤10 HARI LAGI", soon.map((c) => `- ${label(c)}, ${air(c)}${who(c, "naskah")}`), "", 10);

  // 4. Ready to post, and what's late.
  section("SIAP UPLOAD", at("upload").sort(byAir).map((c) => `- ${label(c)}, ${air(c)}${stateOf(c) === "scheduled" ? " [sudah terjadwal di Instagram]" : stateOf(c) === "failed" ? " [GAGAL diposting Instagram]" : ""}`), "tidak ada.", 15);
  const editing = at("edit").filter((c) => stateOf(c) === "none").sort(byAir);
  section(client ? "SEDANG DIEDIT, videonya belum dikirim ke klien" : "SEDANG DIEDIT, belum ada videonya", editing.map((c) => `- ${label(c)}, ${air(c)}${who(c, "edit")}`), "", 15);

  // The rest by name, so "rangkum semua konten" leaves none out.
  const names = (list, n) => `${list.slice(0, n).map((c) => `${label(c)}${c.scheduleDate ? ` (${air(c)})` : ""}`).join("; ")}${list.length > n ? `; dan ${list.length - n} lagi` : ""}`;
  const early = ["idea", "script"].map((k) => [k, at(k).filter((c) => !soon.includes(c)).sort(byAir)]).filter(([, l]) => l.length);
  early.forEach(([k, l]) => out.push(`MASIH ${STAGE[k].toUpperCase()} (${l.length}): ${names(l, 12)}.`));
  const posted = at("done").sort((a, b) => byAir(b, a));
  if (posted.length) out.push(`TERAKHIR TAYANG: ${names(posted, 3)}.`);

  // 5. The person asking.
  if (uid && !client) {
    // A cut that came back with notes is its editor's turn again.
    const back = new Set(revising.filter(({ c }) => assignOf(c, usual).edit === uid).map(({ c }) => c));
    const own = (k) => live.filter((c) => (back.has(c) ? "now" : standing(c, uid, usual)) === k).sort(byAir).slice(0, 25).map((c) => `${codeOf(c) || one(c.title, 40)} (${STAGE[stageOf(c)]})`).join(", ");
    const now = own("now"), later = own("later");
    if (now || later) out.push(`TUGAS YANG BERTANYA: ${now ? `gilirannya sekarang ${now}` : "belum ada yang gilirannya"}${later ? `; nanti, masih menunggu tahap orang lain ${later}` : ""}.`);
    const todos = Object.values(brand?.todos || {}).filter((x) => x && !x.done && x.uid === uid && x.text);
    section("TO-DO YANG BERTANYA", todos.map((x) => `- ${one(x.text, 120)}${x.due ? ` (sampai ${x.due})` : ""}`), "", 12);
  }

  // 6. The other brands they're on, in one line each.
  const rest = others.map(({ name, pieces: list, codeOf: code, stateOf: st }) => {
    const l = list.filter((c) => c && !c.archived && !c.deletedAt && stageOf(c) !== "done");
    const names = (xs) => xs.sort(byAir).slice(0, 8).map((c) => code(c) || one(c.title, 30)).join(", ");
    const rev = l.filter((c) => st(c) === "revision"), chk = l.filter((c) => st(c) === "review"), sh = l.filter((c) => stageOf(c) === "shoot");
    const bits = [rev.length && `${rev.length} minta revisi (${names(rev)})`, chk.length && `${chk.length} menunggu dicek (${names(chk)})`, sh.length && `${sh.length} menunggu syuting (${names(sh)})`].filter(Boolean);
    return bits.length ? `- ${one(name, 40)}: ${bits.join("; ")}` : "";
  }).filter(Boolean);
  section("BRAND LAIN yang juga dipegang yang bertanya (detail catatannya dibaca dari chat di brand itu)", rest, "", 12);

  const text = out.join("\n\n");
  return text.length > max ? `${text.slice(0, max).replace(/\n[^\n]*$/, "")}\n… (daftar dipotong, sebutkan bahwa masih ada lagi di Creator)` : text;
}
