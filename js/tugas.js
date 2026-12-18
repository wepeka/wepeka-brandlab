// Tugas tim (owner, 2026-12-14, from a client whose team "bingung harus
// kerja apa"): the owner puts people on pieces — David does videos A–E,
// Selvi F–J — and each person sees their own list. Pure: no store, no DOM.
//
// A piece has the five Creator steps (Ide → Script → Syuting → Edit →
// Upload). People are put on four parts of it (owner, 2026-12-14, Quatro:
// the client's crew shoots, Wepeka writes, edits and posts):
//   naskah  = Ide + Script
//   syuting = Syuting
//   edit    = Edit
//   upload  = Upload
// On the content doc: assign {part: uid | NONE | null} and assignIds (who's
// on it, once each). A piece from before 2026-12-14 has assign.produksi,
// read as Syuting + Edit.
//
// "Biasanya dikerjakan oleh" (owner, same day: "di quatro semua naskah dan
// upload pasang dari wepeka"): the brand doc's assignDefault {part: uid},
// set once, puts that person on the part of every piece whose own assign
// says null. NONE ("-") on a piece means nobody, even though someone
// usually does it. assignDefaultAt {part: ms}: when the usual person last
// changed, for Beranda's "Baru".
//
// Everyone still sees every piece (owner: "defaultnya all content buat
// semua org"): an assignment only adds "Tugasku" — the person's own list —
// and the Kalender's "Tugasku" switch, which each person picks themselves.
//
// Small to-dos that aren't a piece ("beli lampu", "rekap insight") live on
// the brand doc: todos {id: {id, text, uid, due, done, doneAt, by, at}}.
import { STEP_KEYS, stepOfStatus } from "./stage-colors.js";

export const PARTS = ["naskah", "syuting", "edit", "upload"];
export const PART_STEPS = { naskah: ["idea", "script"], syuting: ["shoot"], edit: ["edit"], upload: ["upload"] };
export const STEP_PART = { idea: "naskah", script: "naskah", shoot: "syuting", edit: "edit", upload: "upload" };
export const NONE = "-";
const DAY = 24 * 60 * 60 * 1000;
// The old "produksi" part was Syuting + Edit together.
const OLD = { syuting: "produksi", edit: "produksi" };
const oldOf = (map, p) => (map?.[p] ?? (OLD[p] ? map?.[OLD[p]] : null)) || null;

// The brand's usual people: { who: {part: uid|null}, at: {part: ms} }.
export function usualOf(brand) {
  const d = brand?.assignDefault || {};
  const at = brand?.assignDefaultAt || {};
  return { who: Object.fromEntries(PARTS.map((p) => [p, d[p] || null])), at: Object.fromEntries(PARTS.map((p) => [p, Number(at[p]) || 0])) };
}
const whoOf = (usual) => usual?.who || {};
// A brand with nobody else on it (owner, 2026-12-18: "buat tugas ada di
// semua akun"): every part of every piece is that one person's, also one
// still carrying the name of someone who left.
export const soloUsual = (uid) => ({ who: Object.fromEntries(PARTS.map((p) => [p, uid])), at: Object.fromEntries(PARTS.map((p) => [p, 0])), solo: uid });

// What the piece itself says: a uid, NONE, or null (the usual person).
export function ownAssignOf(c) {
  const a = c?.assign || {};
  return Object.fromEntries(PARTS.map((p) => [p, oldOf(a, p)]));
}
// Who is on each part, the usual people filled in: a uid or null.
export function assignOf(c, usual = null) {
  const own = ownAssignOf(c);
  const who = whoOf(usual);
  if (usual?.solo) return { ...who };
  return Object.fromEntries(PARTS.map((p) => [p, own[p] === NONE ? null : own[p] || who[p] || null]));
}
// The part is on its usual person (not set on the piece itself).
export const isUsual = (c, part, usual) => !ownAssignOf(c)[part] && !!whoOf(usual)[part];
export const assignIdsOf = (a) => [...new Set(PARTS.map((p) => a?.[p]).filter((x) => x && x !== NONE))];
export const isAssigned = (c, usual = null) => assignIdsOf(assignOf(c, usual)).length > 0;
export const isMine = (c, uid, usual = null) => !!uid && assignIdsOf(assignOf(c, usual)).includes(uid);
export const myPartsOf = (c, uid, usual = null) => (uid ? PARTS.filter((p) => assignOf(c, usual)[p] === uid) : []);

// A word from whoever handed a part out (owner, 2026-12-14: "kasih notes
// tentang takenya": "take di jendela jam 7, 3 angle"), one per part, and
// when the part was last handed out or its note changed, so Beranda can mark
// it "Baru" for the person. On the content doc: assignNote {part: text},
// assignAt {part: ms}.
export function notesOf(c) {
  const n = c?.assignNote || {};
  // The old Produksi note was about the take: it goes with Syuting.
  return { naskah: n.naskah || "", syuting: n.syuting ?? n.produksi ?? "", edit: n.edit || "", upload: n.upload || "" };
}
export const noteFor = (c, part) => notesOf(c)[part] || "";
// When the part came to whoever is on it: the piece's own date, or the day
// the usual person was set when the piece follows them.
export function assignedAt(c, part, usual = null) {
  const own = Number(oldOf(c?.assignAt, part)) || 0;
  return isUsual(c, part, usual) ? Math.max(own, Number(usual?.at?.[part]) || 0) : own;
}

// What updateContent gets: `parts` sets only the parts it names ({syuting:
// "u1"}, {upload: null}); the others stay as they are. `notes` the same.
// Picking the usual person stores null (the piece follows them from then
// on); picking nobody where someone usually works stores NONE. A part with
// nobody on it keeps no note.
export function assignPatch(c, parts, { notes = {}, at = Date.now(), usual = null } = {}) {
  const who = whoOf(usual);
  const own = ownAssignOf(c);
  const before = assignOf(c, usual);
  const n = notesOf(c);
  const when = Object.fromEntries(PARTS.map((p) => [p, Number(oldOf(c?.assignAt, p)) || 0]).filter(([, v]) => v));
  for (const p of PARTS) {
    const was = { uid: before[p], note: n[p] };
    if (Object.hasOwn(parts || {}, p)) {
      const uid = parts[p] && parts[p] !== NONE ? parts[p] : null;
      own[p] = uid ? (uid === who[p] ? null : uid) : who[p] ? NONE : null;
    }
    if (Object.hasOwn(notes || {}, p)) n[p] = String(notes[p] || "").trim().slice(0, 500);
    const now = own[p] === NONE ? null : own[p] || who[p] || null;
    if (!now) { n[p] = ""; delete when[p]; continue; }
    if (now !== was.uid || n[p] !== was.note) when[p] = at;
  }
  return { assign: own, assignIds: assignIdsOf(assignOf({ assign: own }, usual)), assignNote: n, assignAt: when };
}
// Did the patch change anything worth saving?
export const assignChanged = (c, patch) =>
  JSON.stringify([patch.assign, patch.assignNote]) !== JSON.stringify([ownAssignOf(c), notesOf(c)]) || !!c?.assign?.produksi;

// The brand patch for "Biasanya dikerjakan oleh": `parts` names the parts
// to set (a uid, or null for nobody usual).
export function usualPatch(brand, parts, { at = Date.now() } = {}) {
  const cur = usualOf(brand);
  const who = { ...cur.who };
  const when = { ...cur.at };
  for (const p of PARTS) {
    if (!Object.hasOwn(parts || {}, p)) continue;
    const uid = parts[p] || null;
    if (uid !== who[p]) when[p] = uid ? at : 0;
    who[p] = uid;
  }
  return { assignDefault: who, assignDefaultAt: when };
}

// ---- what the work leaves behind ---------------------------------------------
// A part ticks itself off from what its work leaves on the piece (owner,
// 2026-12-14: "checklist otomatis kalau sudah upload footage"), so nobody
// has to remember to press anything:
//   script — the piece moved on from Script (or anything later exists),
//   shoot  — footage came in (js/footage.js: content.footage.files),
//   edit   — an edited video is in Antrean (content.posting.versions),
//   upload — it's scheduled on Instagram or out.
// Moving the piece's step on by hand still counts, as it always did.
export const PART_ROWS = { naskah: ["script"], syuting: ["shoot"], edit: ["edit"], upload: ["upload"] };
export const clipsOf = (c) => (Array.isArray(c?.footage?.files) ? c.footage.files.length : 0);
export const cutsOf = (c) => (Array.isArray(c?.posting?.versions) ? c.posting.versions.length : 0);
export const postedOf = (c) => ["scheduled", "published"].includes(c?.posting?.ig?.state) ? c.posting.ig.state : ["published", "archived"].includes(c?.status) ? "published" : null;
const pastStep = (c, step) => STEP_KEYS.indexOf(stepOfStatus(c?.status)) > STEP_KEYS.indexOf(step);

export function rowDone(c, row) {
  const posted = !!postedOf(c);
  if (row === "upload") return posted;
  if (row === "edit") return posted || cutsOf(c) > 0 || pastStep(c, "edit");
  if (row === "shoot") return posted || cutsOf(c) > 0 || clipsOf(c) > 0 || pastStep(c, "shoot");
  if (row === "script") return posted || cutsOf(c) > 0 || clipsOf(c) > 0 || pastStep(c, "script");
  return false;
}
// When a piece was finished with: the day it went out, for a posted one —
// its updatedAt moves again with every look at its Instagram numbers, so
// last month's posts would keep coming back as "just done". Anything else:
// its last change.
export function finishedAt(c) {
  if (postedOf(c) !== "published") return Number(c?.updatedAt) || 0;
  const day = c?.publishedDate || c?.scheduleDate || "";
  return Number(c?.posting?.ig?.postedAt) || (/^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T12:00:00`).getTime() : 0) || Number(c?.updatedAt) || 0;
}
// When a row's work came in: the newest clip (api/_footage.js stamps each
// one), the newest cut, or the day it went out; 0 when it ticked from the
// step alone.
export function rowDoneAt(c, row) {
  const newest = (xs) => Math.max(0, ...(Array.isArray(xs) ? xs : []).map((x) => Number(x?.at) || 0));
  if (row === "shoot") return newest(c?.footage?.files);
  if (row === "edit") return newest(c?.posting?.versions);
  if (row === "upload") return postedOf(c) ? finishedAt(c) : 0;
  return 0;
}
export const partDone = (c, part) => PART_ROWS[part].every((r) => rowDone(c, r));
// The part the piece is at: the first one not done yet (null: all done).
export const currentPart = (c) => PARTS.find((p) => !partDone(c, p)) || null;

// Someone is put on a part the piece already went past by its step alone (no
// footage, no cut, not posted): the status that brings it back to that part,
// so it's really theirs to do (owner, 2026-12-18: "muncul di beranda dessy
// kalau aku assign di dessy" — the piece stood at Edit, so Syuting counted
// as done). null when the part is still open, or its work is really there.
export function reopenStatus(c, part) {
  if (!c || !partDone(c, part) || postedOf(c) || cutsOf(c)) return null;
  if (part === "edit") return "editing";
  if (clipsOf(c)) return null;
  if (part === "syuting") return "production";
  if (part === "naskah") return String(c.script || "").trim() ? null : "draft";
  return null;
}

// Where a piece stands for one person on it:
//   "now"   — the piece is at one of their parts: their turn,
//   "later" — it hasn't reached their part yet (they can read it already),
//   "done"  — their parts are done, or the piece is out.
// null when they aren't on it.
export function standing(c, uid, usual = null) {
  const parts = myPartsOf(c, uid, usual);
  if (!parts.length) return null;
  const cur = currentPart(c);
  if (!cur || stepOfStatus(c?.status) === "done") return "done";
  if (parts.includes(cur)) return "now";
  const open = parts.filter((p) => !partDone(c, p));
  if (!open.length) return "done";
  return PARTS.indexOf(cur) < PARTS.indexOf(open[0]) ? "later" : "done";
}

// When a piece is due: its air date. Open pieces with no date go last.
const due = (c) => c?.scheduleDate || "9999-99-99";
const byDue = (a, b) => due(a.c || a).localeCompare(due(b.c || b));
const whenOf = (e) => (e.todo ? e.todo.due || "9999-99-99" : due(e.c));
const byWhen = (a, b) => whenOf(a).localeCompare(whenOf(b));

// One person's list in one brand: pieces, then their to-dos.
//   now   — their turn, soonest first (late ones on top, as dates sort),
//   later — waiting for an earlier part,
//   done  — finished in the last 7 days (their part passed, or the to-do ticked).
// Each piece entry: { c, parts, step }; each to-do entry: { todo }.
export function tugasOf(uid, contents, todos = {}, { now = Date.now(), usual = null } = {}) {
  const out = { now: [], later: [], done: [] };
  for (const c of contents || []) {
    if (!c || c.deletedAt || c.archived) continue;
    const s = standing(c, uid, usual);
    if (!s) continue;
    const entry = { c, parts: myPartsOf(c, uid, usual), step: stepOfStatus(c.status) };
    if (s === "done") {
      if (now - finishedAt(c) <= 7 * DAY) out.done.push(entry);
    } else out[s].push(entry);
  }
  out.later.sort(byDue);
  out.done.sort((a, b) => finishedAt(b.c) - finishedAt(a.c));
  for (const todo of todosFor(todos, uid)) {
    if (!todo.done) out.now.push({ todo });
    else if (now - (todo.doneAt || 0) <= 7 * DAY) out.done.push({ todo });
  }
  // To-dos mix into "now" by their date, like the pieces.
  out.now.sort(byWhen);
  return out;
}

// The list of someone who works on the brand alone: what has a date (and
// their to-dos) first, the pieces nobody dated yet apart, so a bank of ideas
// doesn't bury this week.
export function soloTugas(uid, contents, todos = {}, { now = Date.now() } = {}) {
  const g = tugasOf(uid, contents, todos, { now, usual: soloUsual(uid) });
  return { now: g.now.filter((e) => e.todo || e.c.scheduleDate), undated: g.now.filter((e) => e.c && !e.c.scheduleDate), done: g.done };
}

// The to-dos of one person (or everyone's with uid null), oldest first.
export function todosFor(todos, uid = null) {
  return Object.values(todos || {})
    .filter((x) => x && x.id && x.text && (uid === null || x.uid === uid))
    .sort((a, b) => (a.at || 0) - (b.at || 0));
}

// A new to-do (the id is the caller's, so it can be tested).
export function newTodo({ id, text, uid, due = "", by = null, at = Date.now() }) {
  const clean = String(text || "").trim().slice(0, 200);
  if (!id || !clean || !uid) return null;
  return { id, text: clean, uid, due: /^\d{4}-\d{2}-\d{2}$/.test(due) ? due : "", done: false, doneAt: null, by, at };
}

// Ticked to-dos older than 30 days leave the brand doc, so it never grows
// without end (Firestore caps a doc at 1 MiB).
export function pruneTodos(todos, { now = Date.now() } = {}) {
  const out = {};
  for (const [id, x] of Object.entries(todos || {})) {
    if (x && !(x.done && now - (x.doneAt || 0) > 30 * DAY)) out[id] = x;
  }
  return out;
}

// Who can be put on a piece: the owner, the team members who work on the
// brand, then its clients (owner, 2026-12-14: Quatro's own crew shoots), not
// someone switched off, each once. `klien` marks a client: they get pieces,
// not to-dos (a client who only looks can't tick one on the brand doc).
export function peopleOf(brand, { ownerName = "" } = {}) {
  if (!brand) return [];
  const list = [];
  if (brand.ownerId) list.push({ uid: brand.ownerId, name: brand.ownerName || ownerName || "", owner: true, klien: false, preset: "owner" });
  const members = Object.entries(brand.members || {}).filter(([uid, m]) => m && !m.disabled && uid !== brand.ownerId);
  for (const [uid, m] of [...members.filter(([, m]) => !m.klien), ...members.filter(([, m]) => m.klien)]) {
    list.push({ uid, name: m.name || (m.email || "").split("@")[0] || "", owner: false, klien: !!m.klien, preset: m.preset || m.role || "" });
  }
  return list;
}
// A brand with a team at all: only then is there anyone else to put on a
// piece. Without one, Tugas is the owner's own list (soloUsual).
export const hasTeam = (brand) => peopleOf(brand).length > 1;

// How many things are someone's turn right now (the number on their tab).
export const nowCount = (uid, contents, todos, usual = null) => tugasOf(uid, contents, todos, { usual }).now.length;

// ---- the Beranda checklist ---------------------------------------------------
// The big Beranda block, for someone on the team (owner, 2026-12-14: "di
// widget gede itu to do list nya … checklist otomatis kalau sudah upload
// footage"): one row per step of each piece they're on — Naskah, Syuting,
// Edit, Upload — that ticks itself (rowDone), and their to-dos, which they
// tick by hand. Pieces they're done with leave; to-dos ticked in the last
// day stay a while, ticked, so the count reads "2 dari 5 beres".
// Each row: { key, kind: "piece"|"todo", c?, todo?, row?, done, turn }
//   turn — this row is the piece's current part, or an open to-do: what
//          they can do now (the first one is what the block asks for).
export function checklistOf(uid, contents, todos = {}, { now = Date.now(), usual = null } = {}) {
  const g = tugasOf(uid, contents, todos, { now, usual });
  // A to-do ticked, or a piece whose part just ticked itself from its work
  // (footage in, a cut in, posted), in the last day keeps its place, ticked,
  // so it doesn't jump away the moment it's done.
  const fresh = (e) => e.parts.some((p) => PART_ROWS[p].some((r) => now - rowDoneAt(e.c, r) <= DAY));
  const recent = g.done.filter((e) => (e.todo ? now - (e.todo.doneAt || 0) <= DAY : fresh(e)));
  // What was handed to them on the piece itself never drops off before it's
  // posted (owner, 2026-12-18: "munculin semua yang di assign"): once done it
  // stands at the end, ticked. A piece they only have as the usual person does.
  const shown = new Set([...g.now, ...recent, ...g.later].map((e) => e.c?.id).filter(Boolean));
  const kept = (contents || [])
    .filter((c) => c && !c.deletedAt && !c.archived && !shown.has(c.id) && !postedOf(c) && standing(c, uid, usual) === "done")
    .map((c) => ({ c, parts: PARTS.filter((p) => ownAssignOf(c)[p] === uid) }))
    .filter((e) => e.parts.length)
    .sort(byDue);
  const rows = [];
  for (const e of [...[...g.now, ...recent].sort(byWhen), ...g.later, ...kept]) {
    if (e.todo) { rows.push({ key: `t:${e.todo.id}`, kind: "todo", todo: e.todo, done: !!e.todo.done, turn: !e.todo.done }); continue; }
    // The turn is the first open step of the piece's current part: Edit
    // waits for Syuting even when both are the same person's.
    const cur = currentPart(e.c);
    const next = cur && PART_ROWS[cur].find((r) => !rowDone(e.c, r));
    for (const part of e.parts) {
      for (const row of PART_ROWS[part]) {
        const done = rowDone(e.c, row);
        rows.push({ key: `${e.c.id}:${row}`, kind: "piece", c: e.c, part, row, done, turn: !done && part === cur && row === next });
      }
    }
  }
  const first = rows.find((r) => r.turn) || null;
  return { rows, first, done: rows.filter((r) => r.done).length, total: rows.length };
}

// The owner's list on Beranda: their own rows and everyone else's, each with
// whose it is (`who`). Their turn first, then the team's turns, then what
// waits, then what's ticked. Someone who is only the usual person on a piece
// comes in when it's their turn, so a whole backlog doesn't fill the block.
export function teamChecklist(uid, people, contents, todos = {}, opts = {}) {
  const ids = [uid, ...(people || []).map((p) => p.uid).filter((x) => x && x !== uid)];
  const rows = ids.flatMap((who) => checklistOf(who, contents, todos, opts).rows
    .filter((r) => r.kind === "todo" || r.turn || ownAssignOf(r.c)[r.part] === who)
    .map((r) => ({ ...r, key: `${who}/${r.key}`, who })));
  const day = (r) => (r.kind === "todo" ? r.todo.due : r.c.scheduleDate) || "9999-99-99";
  const rank = (r) => (r.done ? 3 : !r.turn ? 2 : r.who === uid ? 0 : 1);
  rows.sort((a, b) => rank(a) - rank(b) || day(a).localeCompare(day(b)));
  return { rows, first: rows.find((r) => r.turn && r.who === uid) || null, done: rows.filter((r) => r.done).length, total: rows.length };
}

// ---- the "Semua" list: by week or by month ------------------------------------
// Dates are calendar days ("2026-12-17"), never clock times, so a week is
// Monday to Sunday wherever the phone is.
const pad = (n) => String(n).padStart(2, "0");
const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function weekStart(iso) {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return isoOf(d);
}
export function addDays(iso, n) {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + n);
  return isoOf(d);
}
export const periodOf = (iso, by) => (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "") ? "" : by === "month" ? iso.slice(0, 7) : weekStart(iso));

// The day a piece airs: its schedule, or the day it went out when it was
// posted without one (so it isn't listed as having no date).
export const airDateOf = (c) => c?.scheduleDate || (c?.status === "published" || c?.status === "archived" ? c?.publishedDate : "") || "";

// Pieces in groups by air date: [{ key, items }], oldest first; pieces with
// no date last (key ""). Inside a group, by date, then title.
export function groupByPeriod(list, by = "week") {
  const groups = new Map();
  const sorted = [...(list || [])].sort((a, b) => (airDateOf(a) || "9999").localeCompare(airDateOf(b) || "9999") || String(a.title || "").localeCompare(String(b.title || "")));
  for (const c of sorted) {
    const key = periodOf(airDateOf(c), by);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(c);
  }
  return [...groups.entries()].map(([key, items]) => ({ key, items })).sort((a, b) => (a.key || "9999").localeCompare(b.key || "9999"));
}
