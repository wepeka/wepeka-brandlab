// Moving a piece back after a wrong press, and Upload that only opens once
// somebody approved the video (owner, 2027-01-02: "aku terlanjur klik selesai
// edit, ternyata itu salah klik … bisa aku balikin lagi ke edit", "kalau udah
// di approve salah 1 baru bisa di upload").
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { __docs, __reset } from "./stubs/firebase-firestore.js";
import * as store from "../js/store.js";
import { auth } from "../js/firebase.js";
import { stageOf, mayGoUp, cutMark, setSoloCheck } from "../js/stage-colors.js";
import * as P from "../js/posting.js";
import { uploadItems } from "../js/views/posting-queue.js";

const flush = () => new Promise((r) => setTimeout(r, 5));
const ME = "u-own";
const cut = (id, status) => ({ id, n: 0, status, at: 1 });
let calls = [];
let refuse = "";
globalThis.fetch = async (input, init) => {
  const url = String(input?.url || input);
  if (url.startsWith("/api/instagram/post")) {
    calls.push(JSON.parse(init.body).action);
    return refuse ? Response.json({ error: refuse }, { status: 409 }) : Response.json({ ok: true });
  }
  return Response.json({}, { status: 404 });
};

async function open({ team = true, approvers = null, client = false } = {}, piece = {}) {
  __docs.set("brands/b1", {
    id: "b1", ownerId: ME, name: "Kopi Pagi", createdAt: 1, ownerName: "Ayu",
    memberIds: team ? ["u-dodi", ...(client ? ["u-rina"] : [])] : [],
    members: team ? { "u-dodi": { role: "editor", preset: "admin", name: "Dodi" }, ...(client ? { "u-rina": { role: "viewer", klien: true, name: "Rina" } } : {}) } : {},
    ...(approvers ? { approvers: { uids: approvers } } : {}),
  });
  __docs.set("content/c1", { id: "c1", brandId: "b1", ownerId: ME, title: "Kopi", status: "editing", createdAt: 1, updatedAt: 1, ...piece });
  await store.initStore(ME);
  await flush();
  auth.currentUser = { uid: ME, getIdToken: async () => "t" };
}
const now = () => store.getContent("c1");
// Just enough of a page for the toast and the question to be put on: every
// element hands out the same child per selector, which remembers its clicks.
let made = [];
const fake = () => {
  const kids = new Map(), heard = {};
  return {
    style: {}, dataset: {}, children: [], isConnected: true,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    appendChild() {}, append() {}, remove() {}, focus() {}, setAttribute() {}, removeAttribute() {}, getAttribute: () => null, contains: () => false,
    addEventListener(k, fn) { (heard[k] ||= []).push(fn); }, removeEventListener() {},
    querySelector(sel) { if (!kids.has(sel)) kids.set(sel, fake()); return kids.get(sel); },
    querySelectorAll: () => [],
    click() { (heard.click || []).forEach((fn) => fn({ target: this, preventDefault() {} })); },
  };
};
document.createElement = () => { const el = fake(); made.push(el); return el; };
document.getElementById = (id) => (id === "toast-root" ? fake() : null);
const said = () => made.filter((el) => /^toast/.test(el.className || "")).map((el) => el.innerHTML);
// The question "Jadwalnya ikut dibatalkan?": answered once it's on the page.
const answer = async (yes) => {
  for (let i = 0; i < 50; i++) {
    const box = made.find((el) => /overlay/.test(el.className || ""));
    if (box) { made = []; box.querySelector(yes ? "[data-confirm]" : "[data-cancel]").click(); return true; }
    await flush();
  }
  return false;
};

beforeEach(() => { __reset(); calls = []; refuse = ""; made = []; });

test("Upload opens with one approval, not with 'Selesai editing'", async () => {
  await open({}, { status: "scheduled", posting: { versions: [cut("a", "pending")], notes: [] } });
  assert.equal(mayGoUp(now()), false);
  assert.equal(stageOf(now()), "edit", "pressed, but nobody approved it");
  assert.deepEqual(uploadItems("b1"), [], "and it isn't in Siap Upload");
  assert.match(P.uploadHold(now()), /satu orang|one person/);
  P.decide("c1", "a", "approve");
  assert.equal(stageOf(now()), "upload");
  assert.equal(P.uploadHold(now()), "");
  assert.equal(uploadItems("b1").length, 1);
});

test("a new cut after an approved one needs its own approval", () => {
  const c = { status: "scheduled", posting: { finalId: "a", versions: [cut("a", "approved"), cut("b", "pending")] } };
  assert.equal(stageOf(c), "edit");
  c.posting.ig = { state: "failed" };
  assert.equal(stageOf(c), "edit", "also after Instagram refused the old one");
  c.posting.ig = { state: "scheduled" };
  assert.equal(stageOf(c), "upload", "a booked post goes up at its hour: say so");
});

test("the client's approval is enough; a brand that named people needs them all", async () => {
  await open({ client: true }, { posting: { versions: [cut("a", "approved")], notes: [], finalId: "a", approvals: { a: { "u-rina": { name: "Rina", at: 5, by: "client" } } }, client: { versionId: "a", status: "approved", name: "Rina", decidedAt: 5 } } });
  assert.equal(stageOf(now()), "upload");
  __reset();
  await open({ approvers: [ME, "u-dodi"] }, { posting: { versions: [cut("a", "pending")], notes: [] } });
  P.decide("c1", "a", "approve");
  assert.equal(stageOf(now()), "edit", "Dodi was named too");
  assert.match(P.uploadHold(now()), /Dodi/);
});

test("working alone, and a piece with no video in Brandlab, are never held", async () => {
  await open({ team: false }, { posting: { versions: [cut("a", "pending")], notes: [] } });
  assert.equal(stageOf(now()), "upload");
  assert.equal(P.uploadHold(now()), "");
  assert.equal(stageOf({ status: "scheduled" }), "upload");
  assert.equal(stageOf({ status: "scheduled", posting: { clientDrive: {} } }), "upload");
});

test("back to Edit and on again: an approved video", async () => {
  await open({}, { status: "scheduled", posting: { versions: [cut("a", "approved")], notes: [], finalId: "a" } });
  assert.equal(await P.moveToStage("c1", "edit"), true);
  assert.equal(stageOf(now()), "edit");
  assert.equal(now().stageHand, cutMark(now()));
  assert.equal(now().posting.finalId, "a", "the approval stays");
  assert.equal(await P.moveToStage("c1", "upload"), true);
  assert.equal(stageOf(now()), "upload");
  assert.equal(now().stageHand, "", "no mark left behind");
});

test("back to Edit and on again: a piece with no video in Brandlab", async () => {
  await open({}, { status: "scheduled" });
  assert.equal(await P.moveToStage("c1", "edit"), true);
  assert.equal(now().status, "editing");
  assert.equal(stageOf(now()), "edit");
  assert.equal(await P.moveToStage("c1", "upload"), true);
  assert.equal(stageOf(now()), "upload");
});

test("Upload can't be picked by hand before an approval", async () => {
  await open({}, { posting: { versions: [cut("a", "pending")], notes: [] } });
  assert.equal(await P.moveToStage("c1", "upload"), false);
  assert.match(said().join(), /satu orang|one person/, "and it says why");
  assert.equal(stageOf(now()), "edit");
  assert.equal(now().status, "editing");
});

const booked = { status: "scheduled", scheduleDate: "2027-02-01", posting: { time: "19:00", versions: [cut("a", "approved")], notes: [], finalId: "a", ig: { state: "scheduled", auto: true, at: "2027-02-01T12:00:00Z" }, fb: { state: "scheduled" } } };
test("a booked piece: asks, takes the booking off Instagram, then moves", async () => {
  await open({}, structuredClone(booked));
  const moving = P.moveToStage("c1", "edit");
  assert.equal(await answer(true), true);
  assert.equal(await moving, true);
  assert.deepEqual(calls, ["cancel"]);
  assert.equal(now().posting.ig, null);
  assert.equal(now().posting.fb, null);
  assert.equal(stageOf(now()), "edit");
});

test("a booked piece stays put when they say no, or Instagram is already taking it", async () => {
  await open({}, structuredClone(booked));
  let moving = P.moveToStage("c1", "edit");
  await answer(false);
  assert.equal(await moving, false);
  assert.deepEqual(calls, []);
  refuse = "busy";
  moving = P.moveToStage("c1", "edit");
  await answer(true);
  assert.equal(await moving, false);
  assert.equal(now().posting.ig.state, "scheduled");
  assert.equal(stageOf(now()), "upload");
});

test("posted: one only marked goes back, one Brandlab put up does not", async () => {
  const up = (ig) => ({ status: "published", publishedDate: "2027-01-02", posting: { versions: [cut("a", "approved")], notes: [], finalId: "a", ig } });
  await open({}, up({ state: "published", byHand: true }));
  assert.equal(P.canUnpost(now()), true);
  assert.equal(await P.moveToStage("c1", "upload"), true);
  assert.equal(stageOf(now()), "upload");
  assert.equal(now().publishedDate, "");
  __reset();
  await open({}, up({ state: "published", auto: true, mediaId: "1", permalink: "https://www.instagram.com/reel/x/" }));
  assert.equal(P.canUnpost(now()), false);
  assert.equal(await P.moveToStage("c1", "upload"), false);
  assert.equal(stageOf(now()), "done");
});

test("'Batalkan' right after a press puts everything back", async () => {
  await open({}, { status: "scheduled", publishedDate: "", posting: { versions: [cut("a", "approved")], notes: [], finalId: "a" } });
  const undo = P.stageUndo("c1");
  P.markPostedByHand("c1");
  assert.equal(stageOf(now()), "done");
  undo.run();
  assert.equal(stageOf(now()), "upload");
  assert.equal(now().status, "scheduled");
  assert.equal(now().publishedDate, "");
  assert.equal(now().posting.ig, null);
  assert.equal(now().posting.versions.length, 1);
});

test("'Batalkan' never says a cancelled booking is still on", async () => {
  await open({}, structuredClone(booked));
  const undo = P.stageUndo("c1");
  const moving = P.moveToStage("c1", "edit");
  await answer(true);
  await moving;
  undo.run();
  assert.equal(now().posting.ig, null);
  assert.equal(now().posting.fb, null);
});

test.after(() => setSoloCheck(() => false));
