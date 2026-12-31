// Brandlab's camera (2026-12-30): the row of clips, one video out of them,
// and their names in Footage. The fixtures are real recordings from Chrome.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { TIMERS, minutesLeft } from "../js/views/teleprompter-record.js";
import { clipFileNames } from "../js/footage.js";
import { startClip, addPart, patchClip, dropClip, isLoose, clipBlob, listClips, inOrder, nextPlace, movedClips, moveClip, outdated, holdClip, releaseClip, storageStuck, SAVED_DAYS } from "../js/clip-store.js";
import { readClip, joinClips } from "../js/clip-join.js";
import en from "../js/i18n/creator-copy.js";

const fixture = (name, type = "video/mp4") => new Blob([fs.readFileSync(new URL(`./fixtures/${name}`, import.meta.url))], { type });
const long = (track) => track.samples.reduce((n, s) => n + s.dur, 0) / track.scale;

describe("timer and room", () => {
  test("off comes first, then 3, 5 and 10 seconds", () => assert.deepEqual(TIMERS, [0, 3, 5, 10]));
  test("room is only mentioned when it's tight", () => {
    assert.equal(minutesLeft(Infinity), null);
    assert.equal(minutesLeft(50 * 1024 ** 3), null);
    assert.equal(minutesLeft(0), 0);
    const some = minutesLeft(300 * 1024 ** 2);
    assert.ok(some >= 1 && some < 12);
  });
});

describe("the row of clips", () => {
  const row = [{ id: "a", n: 1, at: 1 }, { id: "b", n: 2, at: 2 }, { id: "c", n: 5, at: 3 }];
  test("in order, and the next one goes last", () => {
    assert.deepEqual(inOrder([row[2], row[0], row[1]]).map((c) => c.id), ["a", "b", "c"]);
    assert.equal(nextPlace(row), 6);
    assert.equal(nextPlace([]), 1);
  });
  test("a clip moves one place, never off the ends", () => {
    assert.deepEqual(movedClips(row, "c", -1).map((c) => [c.id, c.n]), [["a", 1], ["c", 2], ["b", 3]]);
    assert.deepEqual(movedClips(row, "a", -1).map((c) => c.id), ["a", "b", "c"]);
    assert.deepEqual(movedClips(row, "c", 1).map((c) => c.id), ["a", "b", "c"]);
    assert.deepEqual(row.map((c) => c.n), [1, 2, 5], "the row given is left as it was");
  });
  test("only what's safe elsewhere, or whose content is gone, is cleared", () => {
    const day = 86_400_000, now = 100 * day;
    const clips = [
      { id: "saved long ago", at: now - 20 * day, savedAt: now - (SAVED_DAYS + 1) * day },
      { id: "just saved", at: now - 20 * day, savedAt: now - day },
      { id: "never saved", at: now - 90 * day, savedAt: 0, piece: "here" },
      { id: "content gone", at: now - 31 * day, savedAt: 0, piece: "gone" },
      { id: "content not known yet", at: now - 90 * day, savedAt: 0, piece: "?" },
    ];
    const exists = (p) => ({ here: true, gone: false }[p]);
    assert.deepEqual(outdated(clips, exists, now).map((c) => c.id), ["saved long ago", "content gone"]);
  });
  test("film, list, sort, delete — also where the browser has no storage", async () => {
    const make = async (id, n) => {
      await startClip({ id, uid: "u", piece: "p", n, at: Date.now(), type: "video/mp4;codecs=avc1", w: 9, h: 16 });
      await addPart(id, 1, new Blob(["dua"]), 2000);
      await addPart(id, 0, new Blob(["satu"]), 1000);
      await patchClip(id, { state: "ok", dur: 2000, size: 7 });
    };
    await make("k1", 1);
    await make("k2", 2);
    assert.ok(isLoose("k1"), "Node has no IndexedDB: the clip says it only lives in memory");
    let clips = await listClips("u", "p");
    assert.deepEqual(clips.map((c) => c.id), ["k1", "k2"]);
    const blob = await clipBlob(clips[0]);
    assert.equal(await blob.text(), "satudua", "parts in the order they were filmed");
    assert.equal(blob.type, "video/mp4");
    await moveClip(clips, "k2", -1);
    clips = await listClips("u", "p");
    assert.deepEqual(clips.map((c) => c.id), ["k2", "k1"]);
    assert.deepEqual(await listClips("someone else", "p"), []);
    await dropClip("k2", "p");
    await dropClip("k1", "p");
    assert.deepEqual(await listClips("u", "p"), []);
  });
  test("a clip cut off by a closed tab comes back; one being filmed is left alone", async () => {
    await startClip({ id: "cut", uid: "u", piece: "q", n: 1, at: Date.now() - 60_000, type: "video/mp4" });
    await addPart("cut", 0, new Blob(["abc"]), 1500);
    holdClip("cut");
    assert.deepEqual(await listClips("u", "q"), []);
    releaseClip("cut");
    await new Promise((r) => setTimeout(r, 20));
    const [back] = await listClips("u", "q");
    assert.deepEqual([back.id, back.state, back.dur, back.size], ["cut", "ok", 1500, 3]);
    await dropClip("cut", "q");
  });
});

test("where a clip was paused is kept, and its file goes through the iPhone sound fix", async () => {
  await startClip({ id: "paused", uid: "u", piece: "r", n: 1, at: Date.now(), type: "video/mp4" });
  await addPart("paused", 0, fixture("klip-a.mp4"), 1300);
  const clip = await patchClip("paused", { state: "ok", dur: 1300, pauses: [600] });
  assert.deepEqual(clip.pauses, [600]);
  const blob = await clipBlob(clip);
  assert.equal(blob.size, fixture("klip-a.mp4").size, "Chrome leaves no silence behind: the file stays as it was");
  assert.match(fs.readFileSync(new URL("../js/clip-store.js", import.meta.url), "utf8"), /syncPausedTake\(new Blob\(/);
  await dropClip("paused", "r");
});

test("storage that never answers: the clip goes to memory, whole, and nothing waits for ever", { timeout: 30_000 }, async () => {
  globalThis.indexedDB = { open: () => ({}) }; // neither works nor fails
  try {
    const from = Date.now();
    await startClip({ id: "silent", uid: "u", piece: "s", n: 1, at: Date.now(), type: "video/mp4" });
    assert.ok(storageStuck());
    assert.ok(Date.now() - from < 10_000);
    const next = Date.now();
    await addPart("silent", 0, new Blob(["satu"]), 1000);
    await addPart("silent", 1, new Blob(["dua"]), 2000);
    await patchClip("silent", { state: "ok", dur: 2000, size: 7 });
    const [clip] = await listClips("u", "s");
    assert.equal(await (await clipBlob(clip)).text(), "satudua");
    assert.ok(Date.now() - next < 500, "once is enough: the rest doesn't wait again");
    await dropClip("silent", "s");
    const whole = await patchClip("unread", { state: "ok", dur: 5 }, { id: "unread", uid: "u", piece: "s", n: 1, at: 1 });
    assert.equal(whole.dur, 5, "a stored clip that can't be read is kept as the camera knows it");
    await dropClip("unread", "s");
  } finally {
    delete globalThis.indexedDB;
  }
});

describe("one video out of several clips", () => {
  test("as long as the clips together, every picture and sound still there, in order", async () => {
    const blobs = [fixture("klip-a.mp4"), fixture("klip-b.mp4"), fixture("klip-a.mp4")];
    const parts = await Promise.all(blobs.map(readClip));
    const { blob, duration } = await joinClips(blobs);
    assert.equal(blob.type, "video/mp4");
    const one = await readClip(blob);
    assert.equal(one.video.samples.length, parts.reduce((n, p) => n + p.video.samples.length, 0));
    assert.equal(one.audio.samples.length, parts.reduce((n, p) => n + p.audio.samples.length, 0));
    const want = parts.reduce((n, p) => n + long(p.audio), 0);
    assert.ok(Math.abs(long(one.audio) - want) < 0.05, `${long(one.audio)} s, wanted ${want}`);
    assert.ok(Math.abs(duration - want) < 0.15);
    // The bytes of the second clip's first picture sit right after the first clip's.
    const bytes = async (b, s) => Buffer.from(await b.slice(s.at, s.at + s.size).arrayBuffer());
    const second = one.video.samples[parts[0].video.samples.length];
    assert.ok((await bytes(blob, second)).equals(await bytes(blobs[1], parts[1].video.samples[0])));
  });
  test("a joined video can be joined again", async () => {
    const { blob } = await joinClips([fixture("klip-a.mp4"), fixture("klip-b.mp4")]);
    const again = await readClip((await joinClips([blob, blob])).blob);
    assert.equal(again.video.samples.length, 2 * (await readClip(blob)).video.samples.length);
  });
  test("the phone turned between two clips: not joined, or one would lie on its side", async () => {
    const bytes = Buffer.from(await fixture("klip-b.mp4").arrayBuffer());
    for (let at = bytes.indexOf("tkhd"); at > 0; at = bytes.indexOf("tkhd", at + 4)) {
      const matrix = at - 4 + bytes.readUInt32BE(at - 4) - 44;
      [0, 0x10000, 0, -0x10000, 0, 0].forEach((v, i) => bytes.writeInt32BE(v, matrix + i * 4));
    }
    await assert.rejects(joinClips([fixture("klip-a.mp4"), new Blob([bytes], { type: "video/mp4" })]), { code: "different" });
  });
  test("it says so when they don't fit together", async () => {
    await assert.rejects(joinClips([fixture("klip-a.mp4"), fixture("klip-lebar.mp4")]), { code: "different" });
    await assert.rejects(joinClips([fixture("klip.webm", "video/webm"), fixture("klip.webm", "video/webm")]), { code: "format" });
    await assert.rejects(joinClips([fixture("klip-a.mp4").slice(0, 900)]));
  });
});

describe("names in Footage", () => {
  test("Klip 01, 02 … and on from the ones already there", () => {
    assert.deepEqual(clipFileNames(2, []), ["Klip 01.mp4", "Klip 02.mp4"]);
    assert.deepEqual(clipFileNames(2, ["IMG_0412.MOV", "Klip 09.mp4", "klip 3.mp4", ""], (i) => ["mp4", "webm"][i]), ["Klip 10.mp4", "Klip 11.webm"]);
  });
});

test("the camera's words are there in both languages, without leftovers", () => {
  const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  const code = ["js/views/teleprompter-record.js", "js/views/clip-sheet.js", "js/views/teleprompter.js"].map(read).join("\n");
  const used = [...code.matchAll(/\bt\(\s*"((?:tp\.rec|cs)\.[\w.]+)"/g)].map((m) => m[1]);
  assert.ok(used.length > 30);
  for (const k of used) assert.ok(en[k]?.en && en[k]?.id, k);
});
