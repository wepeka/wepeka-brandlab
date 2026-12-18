// Tugas tim (2026-12-14): who is on which part of a piece, whose turn it
// is, the to-dos, and the search box's matching (js/search-text.js).
import test from "node:test";
import assert from "node:assert/strict";
import { assignOf, ownAssignOf, assignPatch, assignChanged, notesOf, assignedAt, standing, tugasOf, newTodo, pruneTodos, peopleOf, hasTeam, isMine, todosFor, rowDone, currentPart, checklistOf, teamChecklist, soloUsual, soloTugas, reopenStatus, weekStart, groupByPeriod, usualOf, usualPatch, isUsual, NONE } from "../js/tugas.js";
import { matchesQuery, normText } from "../js/search-text.js";

const NOW = Date.UTC(2026, 11, 14, 5);
const DAY = 24 * 60 * 60 * 1000;
const piece = (id, status, assign, extra = {}) => ({ id, status, assign, updatedAt: NOW - 2 * DAY, ...extra });

test("assignPatch sets only the parts it names and lists each uid once", () => {
  const c = piece("a", "idea", { naskah: "win", syuting: null, edit: null, upload: null });
  const p = assignPatch(c, { syuting: "david", edit: "david", upload: "david" }, { at: NOW });
  assert.deepEqual(p.assign, { naskah: "win", syuting: "david", edit: "david", upload: "david" });
  assert.deepEqual(p.assignIds, ["win", "david"]);
  assert.deepEqual(p.assignAt, { syuting: NOW, edit: NOW, upload: NOW });
  assert.deepEqual(assignPatch(c, { naskah: null }).assignIds, []);
  assert.deepEqual(assignOf({}), { naskah: null, syuting: null, edit: null, upload: null });
});

test("standing follows the piece's step: later → now → done", () => {
  const a = { naskah: "win", syuting: "david", edit: "david", upload: "selvi" };
  assert.equal(standing(piece("1", "idea", a), "david"), "later");
  assert.equal(standing(piece("1", "draft", a), "win"), "now");
  assert.equal(standing(piece("1", "production", a), "david"), "now");
  assert.equal(standing(piece("1", "editing", a), "david"), "now");
  assert.equal(standing(piece("1", "editing", a), "win"), "done");
  assert.equal(standing(piece("1", "scheduled", a), "selvi"), "now");
  assert.equal(standing(piece("1", "published", a), "selvi"), "done");
  assert.equal(standing(piece("1", "draft", a), "rina"), null);
});

test("tugasOf: David sees his turn first by air date, then what's coming, then what he finished this week", () => {
  const A = { naskah: "win", syuting: "david", edit: "david" };
  const list = [
    piece("late", "production", A, { scheduleDate: "2026-12-12" }),
    piece("soon", "editing", A, { scheduleDate: "2026-12-18" }),
    piece("nodate", "production", A),
    piece("script", "draft", A, { scheduleDate: "2026-12-20" }),
    piece("out", "published", A),
    piece("old", "published", A, { updatedAt: NOW - 30 * DAY }),
    piece("other", "production", { syuting: "selvi" }),
    piece("gone", "production", A, { deletedAt: NOW }),
  ];
  const todos = {
    t1: { id: "t1", text: "Beli lampu", uid: "david", due: "2026-12-15", done: false, at: 1 },
    t2: { id: "t2", text: "Rekap", uid: "david", done: true, doneAt: NOW - DAY, at: 2 },
    t3: { id: "t3", text: "Bukan punya David", uid: "selvi", done: false, at: 3 },
  };
  const g = tugasOf("david", list, todos, { now: NOW });
  assert.deepEqual(g.now.map((x) => x.c?.id || x.todo.id), ["late", "t1", "soon", "nodate"]);
  assert.deepEqual(g.later.map((x) => x.c.id), ["script"]);
  assert.deepEqual(g.done.map((x) => x.c?.id || x.todo.id), ["out", "t2"]);
  assert.deepEqual(g.now[0].parts, ["syuting", "edit"]);
});

test("isMine, todosFor and peopleOf", () => {
  assert.equal(isMine(piece("1", "idea", { upload: "u" }), "u"), true);
  assert.equal(isMine(piece("1", "idea", {}), "u"), false);
  assert.deepEqual(todosFor({ b: { id: "b", text: "x", uid: "u", at: 2 }, a: { id: "a", text: "y", uid: "u", at: 1 } }, "u").map((x) => x.id), ["a", "b"]);
  const brand = {
    ownerId: "win", ownerName: "Winson",
    members: {
      david: { name: "David", preset: "smm" },
      dessy: { name: "Dessy", klien: true },
      off: { name: "Off", disabled: true },
      selvi: { email: "selvi@x.id", preset: "creator" },
    },
  };
  // A client (Quatro's crew) comes last, marked, so they can be put on Syuting.
  assert.deepEqual(peopleOf(brand).map((p) => `${p.uid}:${p.name}${p.klien ? ":klien" : ""}`), ["win:Winson", "david:David", "selvi:selvi", "dessy:Dessy:klien"]);
  assert.equal(hasTeam(brand), true);
  assert.equal(hasTeam({ ownerId: "win", members: { dessy: { name: "Dessy", klien: true } } }), true);
  assert.equal(hasTeam({ ownerId: "solo" }), false);
});

test("newTodo cleans its input; pruneTodos drops ticks older than 30 days", () => {
  assert.equal(newTodo({ id: "x", text: "   ", uid: "u" }), null);
  assert.equal(newTodo({ id: "x", text: "Beli", uid: "" }), null);
  const t = newTodo({ id: "x", text: "  Beli lampu ", uid: "u", due: "besok", at: 5 });
  assert.deepEqual(t, { id: "x", text: "Beli lampu", uid: "u", due: "", done: false, doneAt: null, by: null, at: 5 });
  const kept = pruneTodos({
    open: { id: "open", done: false },
    fresh: { id: "fresh", done: true, doneAt: NOW - 2 * DAY },
    old: { id: "old", done: true, doneAt: NOW - 40 * DAY },
  }, { now: NOW });
  assert.deepEqual(Object.keys(kept), ["open", "fresh"]);
});

test("search: any case, any accent, words in any order, codes with or without the dash", () => {
  assert.equal(normText("Kafé"), "kafe");
  assert.equal(matchesQuery(["QKC-78", "Bukan Cuma Main #17 Cocomelon"], "qkc78"), true);
  assert.equal(matchesQuery(["QKC-78", "Bukan Cuma Main"], "qkc-78"), true);
  assert.equal(matchesQuery(["", "Natal di kelas"], "kelas natal"), true);
  assert.equal(matchesQuery(["", "Natal di kelas", "caption: jingle bells"], "JINGLE"), true);
  assert.equal(matchesQuery(["", "Natal di kelas"], "paskah"), false);
  assert.equal(matchesQuery(["anything"], "   "), true);
});

test("rows tick themselves from what the work leaves: footage, an edited video, a schedule", () => {
  const A = { naskah: "win", syuting: "david", edit: "david", upload: "selvi" };
  const shooting = piece("1", "production", A);
  assert.equal(rowDone(shooting, "script"), true);
  assert.equal(rowDone(shooting, "shoot"), false);
  const footage = piece("1", "production", A, { footage: { files: [{ id: "f1" }, { id: "f2" }] } });
  assert.equal(rowDone(footage, "shoot"), true);
  assert.equal(rowDone(footage, "edit"), false);
  assert.equal(currentPart(footage), "edit");
  // An edited video in Antrean: Edit is done, Selvi's turn, though nobody moved the step.
  const cut = piece("1", "production", A, { posting: { versions: [{ id: "v1" }], notes: [] } });
  assert.equal(rowDone(cut, "edit"), true);
  assert.equal(currentPart(cut), "upload");
  assert.equal(standing(cut, "david"), "done");
  assert.equal(standing(cut, "selvi"), "now");
  // Scheduled on Instagram: all done.
  const ig = piece("1", "editing", A, { posting: { versions: [{ id: "v1" }], notes: [], ig: { state: "scheduled" } } });
  assert.equal(rowDone(ig, "upload"), true);
  assert.equal(standing(ig, "selvi"), "done");
  // Footage on an idea still counts the script as written.
  assert.equal(rowDone(piece("1", "idea", A, { footage: { files: [{}] } }), "script"), true);
});

test("checklistOf: one row per step of my parts, ticked or not, my turn first", () => {
  const A = { naskah: "win", syuting: "david", edit: "david" };
  const list = [
    piece("kp3", "production", A, { scheduleDate: "2026-12-17", footage: { files: [{ id: "f" }] } }),
    piece("kp4", "draft", A, { scheduleDate: "2026-12-18" }),
    piece("kp9", "published", A, { updatedAt: NOW - 3 * DAY }),
  ];
  const todos = {
    t1: { id: "t1", text: "Beli lampu", uid: "david", due: "2026-12-16", done: false, at: 1 },
    t2: { id: "t2", text: "Rekap", uid: "david", done: true, doneAt: NOW - 3600e3, at: 2 },
    t3: { id: "t3", text: "Lama", uid: "david", done: true, doneAt: NOW - 3 * DAY, at: 3 },
  };
  const k = checklistOf("david", list, todos, { now: NOW });
  assert.deepEqual(k.rows.map((r) => `${r.key}${r.done ? "✓" : ""}${r.turn ? "*" : ""}`), ["t:t1*", "kp3:shoot✓", "kp3:edit*", "t:t2✓", "kp4:shoot", "kp4:edit"]);
  // Without footage yet, Syuting is the turn and Edit waits for it.
  const k0 = checklistOf("david", [piece("kp3", "production", A)], {}, { now: NOW });
  assert.deepEqual(k0.rows.map((r) => `${r.key}${r.turn ? "*" : ""}`), ["kp3:shoot*", "kp3:edit"]);
  assert.equal(k.first.key, "t:t1");
  assert.deepEqual([k.done, k.total], [2, 6]);
  // Winson wrote both scripts: kp4 is his turn; kp3 is past his part and
  // stays, ticked, until it's posted (kp9 is, so it's gone).
  assert.deepEqual(checklistOf("win", list, {}, { now: NOW }).rows.map((r) => `${r.key}${r.done ? "✓" : ""}`), ["kp4:script", "kp3:script✓"]);
  assert.equal(checklistOf("rina", list, {}, { now: NOW }).total, 0);
});

test("notes per part: set, kept, changed (and marked new), dropped with the person", () => {
  const c = piece("a", "idea", { naskah: "win", syuting: "david" }, { assignNote: { syuting: "Take jam 7" }, assignAt: { naskah: 1, syuting: 2 } });
  assert.equal(notesOf(c).syuting, "Take jam 7");
  // Only the note changes: syuting is marked new, naskah keeps its time.
  const p = assignPatch(c, {}, { notes: { syuting: "  Take jam 7, 3 angle " }, at: NOW });
  assert.equal(p.assignNote.syuting, "Take jam 7, 3 angle");
  assert.deepEqual(p.assignAt, { naskah: 1, syuting: NOW });
  assert.equal(assignChanged(c, p), true);
  // Nothing changed.
  assert.equal(assignChanged(c, assignPatch(c, { syuting: "david" }, { notes: { syuting: "Take jam 7" }, at: NOW })), false);
  // Taking David off drops his note and his time.
  const off = assignPatch(c, { syuting: null }, { at: NOW });
  assert.equal(off.assignNote.syuting, "");
  assert.equal(assignedAt({ ...c, ...off }, "syuting"), 0);
});

test("groupByPeriod: Monday-to-Sunday weeks or months, no date last", () => {
  assert.equal(weekStart("2026-12-17"), "2026-12-14");
  assert.equal(weekStart("2026-12-14"), "2026-12-14");
  assert.equal(weekStart("2026-12-20"), "2026-12-14");
  assert.equal(weekStart("2027-01-01"), "2026-12-28");
  const list = [
    { id: "x", title: "B", scheduleDate: "2026-12-18" },
    { id: "y", title: "A", scheduleDate: "2026-12-29" },
    { id: "z", title: "C" },
    { id: "w", title: "D", scheduleDate: "2026-12-14" },
    { id: "v", title: "E", scheduleDate: "2027-01-02" },
  ];
  assert.deepEqual(groupByPeriod(list, "week").map((g) => [g.key, g.items.map((c) => c.id)]), [["2026-12-14", ["w", "x"]], ["2026-12-28", ["y", "v"]], ["", ["z"]]]);
  assert.deepEqual(groupByPeriod(list, "month").map((g) => [g.key, g.items.map((c) => c.id)]), [["2026-12", ["w", "x", "y"]], ["2027-01", ["v"]], ["", ["z"]]]);
  // Posted without a schedule: it sits in the week it went out.
  const out = { id: "p", title: "F", status: "published", publishedDate: "2026-12-09" };
  assert.deepEqual(groupByPeriod([out], "week").map((g) => g.key), ["2026-12-07"]);
});

test("a piece from before the split: Produksi reads as Syuting + Edit, its note goes with Syuting", () => {
  const old = piece("o", "production", { naskah: "win", produksi: "david", upload: null }, { assignNote: { produksi: "Take pagi" }, assignAt: { produksi: 7 } });
  assert.deepEqual(assignOf(old), { naskah: "win", syuting: "david", edit: "david", upload: null });
  assert.deepEqual(notesOf(old), { naskah: "", syuting: "Take pagi", edit: "", upload: "" });
  assert.equal(assignedAt(old, "edit"), 7);
  // Saved again, it's written the new way (and counts as a change).
  const p = assignPatch(old, {}, { at: NOW });
  assert.deepEqual(p.assign, { naskah: "win", syuting: "david", edit: "david", upload: null });
  assert.equal(assignChanged(old, p), true);
});

test("Biasanya dikerjakan oleh (Quatro): Wepeka on Naskah, Edit and Upload, the client's crew on Syuting", () => {
  const brand = { ownerId: "wpk", assignDefault: { naskah: "wpk", syuting: "dessy", edit: "wpk", upload: "wpk" }, assignDefaultAt: { syuting: 100 } };
  const usual = usualOf(brand);
  // Every piece, old or new, follows it without being touched.
  const fresh = piece("q1", "production", undefined, { footage: { files: [] } });
  assert.deepEqual(assignOf(fresh, usual), { naskah: "wpk", syuting: "dessy", edit: "wpk", upload: "wpk" });
  assert.equal(standing(fresh, "dessy", usual), "now");
  assert.equal(isMine(fresh, "dessy", usual), true);
  assert.equal(isUsual(fresh, "syuting", usual), true);
  assert.equal(assignedAt(fresh, "syuting", usual), 100);
  assert.deepEqual(checklistOf("dessy", [fresh], {}, { now: NOW, usual }).rows.map((r) => `${r.key}${r.turn ? "*" : ""}`), ["q1:shoot*"]);
  // Footage in: her row stays a day, ticked, then leaves.
  const shot = { ...fresh, footage: { files: [{ id: "f", at: NOW - 3600e3 }] }, updatedAt: NOW - 3600e3 };
  assert.deepEqual(checklistOf("dessy", [shot], {}, { now: NOW, usual }).rows.map((r) => `${r.key}${r.done ? "✓" : ""}`), ["q1:shoot✓"]);
  assert.equal(checklistOf("dessy", [{ ...shot, footage: { files: [{ id: "f", at: NOW - 2 * DAY }] } }], {}, { now: NOW, usual }).total, 0);
  // A piece moved past Syuting by hand today, with no footage, doesn't fill her list.
  assert.equal(checklistOf("dessy", [{ ...fresh, status: "published", updatedAt: NOW - 60e3 }], {}, { now: NOW, usual }).total, 0);
  // One piece shot by someone else: only that part is set on the piece.
  const other = assignPatch(fresh, { syuting: "rina" }, { usual, at: NOW });
  assert.deepEqual(other.assign, { naskah: null, syuting: "rina", edit: null, upload: null });
  assert.deepEqual(other.assignAt, { syuting: NOW });
  // Back to the usual person: the piece follows the brand again.
  assert.deepEqual(assignPatch({ ...fresh, ...other }, { syuting: "dessy" }, { usual, at: NOW }).assign.syuting, null);
  // Nobody on Upload for this one, though Wepeka usually posts.
  const none = assignPatch(fresh, { upload: null }, { usual, at: NOW });
  assert.equal(none.assign.upload, NONE);
  assert.equal(assignOf({ ...fresh, ...none }, usual).upload, null);
  assert.deepEqual(ownAssignOf({ ...fresh, ...none }).upload, NONE);
  // Picking the same people as usual changes nothing.
  assert.equal(assignChanged(fresh, assignPatch(fresh, { naskah: "wpk", syuting: "dessy" }, { usual, at: NOW })), false);
});

test("usualPatch sets only the parts it names and dates each change", () => {
  const brand = { assignDefault: { naskah: "wpk" }, assignDefaultAt: { naskah: 5 } };
  assert.deepEqual(usualPatch(brand, { syuting: "dessy", naskah: "wpk" }, { at: 9 }), {
    assignDefault: { naskah: "wpk", syuting: "dessy", edit: null, upload: null },
    assignDefaultAt: { naskah: 5, syuting: 9, edit: 0, upload: 0 },
  });
  assert.deepEqual(usualPatch(brand, { naskah: null }, { at: 9 }).assignDefault.naskah, null);
});

test("a piece posted long ago doesn't come back as just done when its numbers are refreshed", () => {
  const A = { naskah: null, syuting: null, edit: "david", upload: "david" };
  const old = piece("o", "published", A, { publishedDate: "2026-11-20", updatedAt: NOW - 60e3 });
  const fresh = piece("f", "published", A, { publishedDate: "2026-12-14", updatedAt: NOW - 60e3 });
  const week = piece("w", "published", A, { publishedDate: "2026-12-10", updatedAt: NOW - 60e3 });
  const g = tugasOf("david", [old, week, fresh], {}, { now: NOW });
  assert.deepEqual(g.done.map((x) => x.c.id), ["f", "w"]);
  assert.deepEqual([...new Set(checklistOf("david", [old, week, fresh], {}, { now: NOW }).rows.map((r) => r.c.id))], ["f"]);
});

test("reopenStatus: a part passed by its step alone can come back, real work can't", () => {
  const A = { syuting: "dessy" };
  assert.equal(reopenStatus(piece("a", "editing", A), "syuting"), "production");
  assert.equal(reopenStatus(piece("a", "scheduled", A), "edit"), "editing");
  assert.equal(reopenStatus(piece("a", "production", A), "syuting"), null);
  assert.equal(reopenStatus(piece("a", "editing", A, { footage: { files: [{ id: "f" }] } }), "syuting"), null);
  assert.equal(reopenStatus(piece("a", "editing", A, { posting: { versions: [{ id: "v" }] } }), "syuting"), null);
  assert.equal(reopenStatus(piece("a", "published", A), "syuting"), null);
  assert.equal(reopenStatus(piece("a", "editing", A, { script: "Halo" }), "naskah"), null);
  assert.equal(reopenStatus(piece("a", "editing", A), "naskah"), "draft");
  // Brought back, it's Dessy's turn.
  assert.equal(standing(piece("a", "production", A), "dessy"), "now");
});

test("teamChecklist: the owner sees their own turn first, then everyone's, with whose it is", () => {
  const usual = usualOf({ assignDefault: { upload: "win" } });
  const list = [
    piece("q1", "production", { syuting: "dessy", edit: "win" }, { scheduleDate: "2026-12-21" }),
    piece("q2", "editing", { syuting: "rina", edit: "win" }, { scheduleDate: "2026-12-26" }),
    piece("q3", "draft", {}, { scheduleDate: "2026-12-28" }),
  ];
  const k = teamChecklist("win", [{ uid: "win" }, { uid: "dessy" }, { uid: "rina" }], list, {}, { now: NOW, usual });
  // q3 (and q1, q2) only have win as the usual person on Upload: not listed before his turn.
  assert.deepEqual(k.rows.map((r) => `${r.key}${r.done ? "✓" : ""}${r.turn ? "*" : ""}`), ["win/q2:edit*", "dessy/q1:shoot*", "win/q1:edit", "rina/q2:shoot✓"]);
  assert.equal(k.first.key, "win/q2:edit");
});

test("soloTugas: on a brand with nobody else, every open piece is theirs, undated ones apart", () => {
  const list = [
    piece("late", "editing", {}, { scheduleDate: "2026-12-10" }),
    piece("next", "draft", { syuting: "left-the-team", edit: NONE }, { scheduleDate: "2026-12-20" }),
    piece("bank", "idea"),
    piece("out", "published", {}, { publishedDate: "2026-12-12" }),
    piece("old", "published", {}, { publishedDate: "2026-11-01" }),
    piece("gone", "draft", {}, { scheduleDate: "2026-12-15", deletedAt: NOW }),
  ];
  const todos = { t1: newTodo({ id: "t1", text: "Beli lampu", uid: "win", due: "2026-12-15", at: NOW }) };
  const g = soloTugas("win", list, todos, { now: NOW });
  assert.deepEqual(g.now.map((e) => e.todo?.id || e.c.id), ["late", "t1", "next"]);
  assert.deepEqual(g.undated.map((e) => e.c.id), ["bank"]);
  assert.deepEqual(g.done.map((e) => e.c.id), ["out"]);
  assert.deepEqual(soloTugas("win", [], {}, { now: NOW }), { now: [], undated: [], done: [] });
  // One row per piece on Beranda: the step it's at.
  const k = teamChecklist("win", [], list.slice(0, 2), todos, { now: NOW, usual: soloUsual("win") });
  assert.deepEqual(k.rows.map((r) => r.key), ["win/late:edit", "win/t:t1", "win/next:script"]);
});

test("a team brand's lists don't change: nobody is put on a piece by themselves", () => {
  const brand = { ownerId: "win", members: { dessy: { name: "Dessy" } } };
  assert.equal(usualOf(brand).solo, undefined);
  assert.equal(tugasOf("win", [piece("a", "draft", {}, { scheduleDate: "2026-12-20" })], {}, { now: NOW, usual: usualOf(brand) }).now.length, 0);
});
