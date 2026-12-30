import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { pauseLeftovers, syncPausedTake } from "../js/recording-sync.js";

// A small stand-in for an iPhone Safari take, same box layout as the real
// ones: one moof + mdat a second, sound first, several runs per track. Every
// pause closes the sound encoder (rest of the packet filled with silence)
// and opens a new one (2112 samples of silence), while the picture's clock
// only counts what the microphone delivered.
const RATE = 48000;
const TICKS = 600;
const PACKET = 1024;
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u64 = (n) => [...u32(Math.floor(n / 2 ** 32)), ...u32(n % 2 ** 32)];
const box = (type, ...parts) => {
  const body = parts.flat(Infinity);
  return [...u32(body.length + 8), ...[...type].map((c) => c.charCodeAt(0)), ...body];
};
const zeros = (n) => Array(n).fill(0);
const trak = (id, handler, timescale, codec) =>
  box(
    "trak",
    box("tkhd", u32(0), u32(0), u32(0), u32(id), zeros(68)),
    box(
      "mdia",
      box("mdhd", u32(0), u32(0), u32(0), u32(timescale), u32(0), u32(0)),
      box("hdlr", u32(0), u32(0), [...handler].map((c) => c.charCodeAt(0)), zeros(13)),
      box("minf", box("stbl", box("stsd", u32(0), u32(1), box(codec, zeros(20))))),
    ),
  );

// segments: how many microphone packets each recorded part holds.
function phoneTake(segments, { restart = true } = {}) {
  const sound = []; // { bytes, real: microphone packet number or null }
  const frames = []; // { ticks, bytes }
  let real = 0;
  segments.forEach((count, s) => {
    // Opening silence (2112 samples = 2 packets and a bit), the sound, and
    // the packet that closes the part.
    if (s === 0 || restart) sound.push({ bytes: [0, 0xd0, 0, 7], real: null }, { bytes: [1, 0xd0, ...zeros(38)], real: null });
    for (let i = 0; i < count; i++) sound.push({ bytes: [2, s, real >> 8, real & 255, ...zeros(100 + ((real * 7) % 50))], real: real++ });
    if (restart) sound.push({ bytes: [3, s, ...zeros(30)], real: null });
    const from = real - count;
    for (let i = 0; i < count; i += 2) frames.push({ ticks: Math.floor((((from + i) * PACKET + 2112) / RATE) * TICKS), bytes: [4, frames.length & 255, ...zeros(300)] });
  });
  const end = Math.floor(((real * PACKET + 2112) / RATE) * TICKS);
  frames.forEach((f, i) => (f.duration = (frames[i + 1]?.ticks ?? end) - f.ticks));

  const out = [box("ftyp", zeros(20)), box("moov", box("mvhd", zeros(100)), trak(1, "soun", RATE, "mp4a"), trak(2, "vide", TICKS, "avc1"))];
  // Safari fills each fragment by the picture's clock; what the sound has
  // too much of piles up and comes out in the last one.
  let a = 0;
  let v = 0;
  for (let second = 1; a < sound.length || v < frames.length; second++) {
    const last = second * TICKS >= end;
    const a0 = a;
    const v0 = v;
    while (a < sound.length && (last || a * PACKET < second * RATE)) a++;
    while (v < frames.length && (last || frames[v].ticks < second * TICKS)) v++;
    const runs = (from, to, size) => {
      const list = [];
      for (let i = from; i < to; i += size) list.push([i, Math.min(to, i + size)]);
      return list;
    };
    const soundRuns = runs(a0, a, 20);
    const frameRuns = runs(v0, v, 9);
    const data = [];
    const places = new Map();
    // Interleaved, like the phone does it.
    for (let i = 0; i < Math.max(soundRuns.length, frameRuns.length); i++) {
      for (const [list, name, items] of [[soundRuns, "s", sound], [frameRuns, "f", frames]]) {
        if (!list[i]) continue;
        places.set(name + i, data.length);
        for (let n = list[i][0]; n < list[i][1]; n++) data.push(...items[n].bytes);
      }
    }
    const moof = (offset) =>
      box(
        "moof",
        box("mfhd", u32(0), u32(second)),
        box(
          "traf",
          box("tfhd", u32(0x2001a), u32(1), u32(1), u32(PACKET), u32(4)),
          box("tfdt", u32(0x1000000), u64(a0 * PACKET)),
          soundRuns.map(([from, to], i) => box("trun", u32(0x201), u32(to - from), u32(offset + places.get("s" + i)), sound.slice(from, to).map((p) => u32(p.bytes.length)))),
        ),
        box(
          "traf",
          box("tfhd", u32(0x20038), u32(2), u32(1), u32(20), u32(302), u32(0x10000)),
          box("tfdt", u32(0x1000000), u64(frames[v0]?.ticks ?? end)),
          frameRuns.map(([from, to], i) => box("trun", u32(i ? 0x301 : 0x305), u32(to - from), u32(offset + places.get("f" + i)), i ? [] : u32(0), frames.slice(from, to).map((f) => [u32(f.duration), u32(f.bytes.length)]))),
        ),
      );
    out.push(moof(moof(0).length + 8), box("mdat", data));
  }
  return { blob: new Blob(out.map((part) => new Uint8Array(part)), { type: "video/mp4" }), packets: sound.length, frames: frames.length };
}

// Reads a take back by its own index, the way a player does.
async function read(blob) {
  const view = new DataView(await blob.arrayBuffer());
  const type = (at) => String.fromCharCode(...[4, 5, 6, 7].map((i) => view.getUint8(at + i)));
  const boxes = (from, to) => {
    const list = [];
    for (let at = from; at < to; at += view.getUint32(at)) {
      assert.ok(view.getUint32(at) >= 8 && at + view.getUint32(at) <= to, `box ${type(at)} fits`);
      list.push({ type: type(at), at, end: at + view.getUint32(at) });
    }
    return list;
  };
  const tracks = { 1: [], 2: [] };
  const top = boxes(0, blob.size);
  top.forEach((moof, i) => {
    if (moof.type !== "moof") return;
    const mdat = top[i + 1];
    assert.equal(mdat.type, "mdat");
    let used = 0;
    for (const traf of boxes(moof.at + 8, moof.end).filter((b) => b.type === "traf")) {
      const parts = boxes(traf.at + 8, traf.end);
      const id = view.getUint32(parts[0].at + 12);
      let time = Number(view.getBigUint64(parts[1].at + 12));
      const before = tracks[id].at(-1);
      if (before) assert.equal(time, before.time + before.duration, "each fragment continues where the last one ended");
      for (const run of parts.slice(2)) {
        const flags = view.getUint32(run.at + 8);
        const count = view.getUint32(run.at + 12);
        let place = moof.at + view.getInt32(run.at + 16);
        let p = run.at + 20 + (flags & 4 ? 4 : 0);
        for (let n = 0; n < count; n++) {
          const duration = flags & 0x100 ? view.getUint32((p += 4) - 4) : PACKET;
          const size = view.getUint32((p += 4) - 4);
          assert.ok(place >= mdat.at + 8 && place + size <= mdat.end, "packet inside its data");
          tracks[id].push({ time, duration, bytes: [...new Uint8Array(view.buffer, place, Math.min(size, 4))] });
          place += size;
          used += size;
          time += duration;
        }
        assert.equal(p, run.end);
      }
    }
    assert.equal(used, mdat.end - mdat.at - 8, "no loose bytes");
  });
  return { sound: tracks[1], frames: tracks[2] };
}

// How far every microphone packet sits from where the picture's clock puts it, in ms.
const drift = (sound) =>
  sound.filter((p) => p.bytes[0] === 2).map((p) => (p.time / RATE - (((p.bytes[2] << 8) | p.bytes[3]) * PACKET + 2 * PACKET) / RATE) * 1000);
// Recorded milliseconds at each pause; the clock on screen runs a bit ahead of the microphone.
const clock = (segments, ahead = 120) => {
  let total = 0;
  return segments.slice(0, -1).map((count, i) => ((total += count) * PACKET * 1000) / RATE + ahead + i * 30);
};

describe("paused takes on iPhone: sound and picture stay together", () => {
  const segments = [251, 114, 212, 332, 189, 480, 590, 293, 283, 197, 172];

  test("without the fix the sound falls 64 ms behind at every pause", async () => {
    const { sound } = await read(phoneTake(segments).blob);
    const late = drift(sound);
    assert.equal(late[0], 0);
    assert.equal(Math.round(late.at(-1)), 64 * (segments.length - 1));
  });

  test("with it, every sound is back within a packet of its picture, to the end", async () => {
    const take = phoneTake(segments);
    const { sound, frames } = await read(await syncPausedTake(take.blob, clock(segments)));
    assert.ok(drift(sound).every((ms) => Math.abs(ms) < 1), "no drift");
    assert.equal(sound.filter((p) => p.bytes[0] === 2).length, segments.reduce((a, b) => a + b), "no recorded sound is lost");
    assert.equal(frames.length, take.frames);
    assert.deepEqual(frames, (await read(take.blob)).frames, "the picture is untouched");
  });

  test("the clock on screen may be off by a good part of a second", async () => {
    for (const ahead of [-300, 0, 700, 1200]) {
      const { sound } = await read(await syncPausedTake(phoneTake(segments).blob, clock(segments, ahead)));
      assert.ok(drift(sound).every((ms) => Math.abs(ms) < 1), `${ahead} ms`);
    }
  });

  test("the type stays, so saving still names it .mp4", async () => {
    assert.equal((await syncPausedTake(phoneTake(segments).blob, clock(segments))).type, "video/mp4");
  });
});

describe("paused takes: everything else is left exactly as it was", () => {
  const segments = [60, 80, 70];
  test("a take without a pause", async () => {
    const { blob } = phoneTake([200]);
    assert.equal(await syncPausedTake(blob, []), blob);
  });
  test("a browser that doesn't restart its encoder (Chrome, older Safari)", async () => {
    const { blob } = phoneTake(segments, { restart: false });
    assert.equal(await syncPausedTake(blob, clock(segments)), blob);
  });
  test("WebM, broken or unknown files", async () => {
    const webm = new Blob([new Uint8Array(64)], { type: "video/webm" });
    assert.equal(await syncPausedTake(webm, [1000]), webm);
    const junk = new Blob([new Uint8Array(500).fill(9)], { type: "video/mp4" });
    assert.equal(await syncPausedTake(junk, [1000]), junk);
    const { blob } = phoneTake(segments);
    const cut = blob.slice(0, blob.size - 40, "video/mp4");
    assert.equal(await syncPausedTake(cut, clock(segments)), cut);
    const empty = new Blob([], { type: "video/mp4" });
    assert.equal(await syncPausedTake(empty, [1000]), empty);
  });
});

describe("pauseLeftovers: which packets go", () => {
  const base = { rate: RATE, packets: 1000, pictureTimes: [] };
  test("the closing packet and the two of opening silence", () => {
    assert.deepEqual(pauseLeftovers({ ...base, silent: [254], pauses: [5400] }), [253, 254, 255]);
  });
  test("two silent packets in a row: the restart is the second", () => {
    assert.deepEqual(pauseLeftovers({ ...base, silent: [290, 291], pauses: [6200] }), [290, 291, 292]);
  });
  test("silence nowhere near a pause is the room, not a pause", () => {
    assert.deepEqual(pauseLeftovers({ ...base, silent: [700], pauses: [5400] }), []);
  });
  test("a pause without leftovers doesn't throw off the next one", () => {
    assert.deepEqual(pauseLeftovers({ ...base, silent: [482], pauses: [5400, 10200] }), [481, 482, 483]);
  });
  test("odd microphone packets: whole packets only, never more than half a packet off", () => {
    // Pauses that leave 500 samples of filling: 2612 extra samples each time.
    const pauses = [];
    const silent = [];
    const pictureTimes = [];
    let n = 0;
    let real = 0;
    for (let i = 0; i < 12; i++) {
      n += 200;
      real += 200 * PACKET - 500 - 2112;
      silent.push(n);
      pauses.push((real / RATE) * 1000);
      pictureTimes.push((real + 2112) / RATE);
    }
    const drop = pauseLeftovers({ rate: RATE, packets: 3000, silent, pauses, pictureTimes, tick: 1 / 48000 });
    for (let i = 1; i <= 12; i++) {
      const gone = drop.filter((p) => p < silent[i - 1] + 10).length;
      assert.ok(Math.abs(gone * PACKET - i * 2612) <= PACKET / 2 + 1, `after pause ${i}`);
    }
  });
});
