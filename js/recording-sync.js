// Sound and picture back in step after a paused take (iPhone Safari).
//
// What goes wrong (found 2026-12-28 on five real iPhone takes): on every
// pause Safari closes its sound encoder and opens a new one on continue. A
// closed encoder fills up its last packet with silence and a new one always
// starts with 2112 samples of silence, so each pause leaves about 64 ms of
// extra silence in the sound. The picture's clock counts only what the
// microphone really delivered, so the sound falls 64 ms further behind on
// every pause: more than a second after 18 of them. Takes without a pause,
// and Chrome, are fine.
//
// The fix: take that silence out again. The recording is a fragmented MP4
// (a small index, `moof`, in front of each second of data, `mdat`), so only
// the indexes are rewritten and the sound packets in question are left out;
// picture and sound are never re-encoded, and the rest of the file is passed
// on as slices of the original without loading it into memory.
//
// Anything unexpected — another browser's file, no matching silence at a
// pause, a layout this doesn't know — returns the take exactly as it was.

const PRIMING = 2112; // silence every new AAC encoder starts with, in samples
const PACKET = 1024; // samples in one AAC packet
const SILENT_MAX = 16; // bytes; a packet of pure silence is 4, speech 100+
// How far the clock on screen and the sound may disagree about where a pause
// was: the microphone starts a moment after the clock, never much before it.
const EARLY_S = 1.5;
const LATE_S = 0.5;

const HEADER = 16;
const typeAt = (view, at) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));

function boxAt(view, at, end) {
  if (at + 8 > end) return null;
  let size = view.getUint32(at);
  let head = 8;
  if (size === 1) {
    if (at + 16 > end) return null;
    size = Number(view.getBigUint64(at + 8));
    head = 16;
  }
  return { type: typeAt(view, at + 4), at, head, size, body: at + head, end: at + size };
}

function children(view, start, end) {
  const out = [];
  let at = start;
  while (at < end) {
    const box = boxAt(view, at, end);
    if (!box || box.size < box.head || box.end > end) throw new Error("broken box");
    out.push(box);
    at = box.end;
  }
  return out;
}
const child = (view, box, type) => children(view, box.body, box.end).find((b) => b.type === type);

async function readView(blob, start, end) {
  return new DataView(await blob.slice(start, end).arrayBuffer());
}

// Top-level boxes of the file, reading only their headers.
async function topLevel(blob) {
  const out = [];
  let at = 0;
  while (at < blob.size) {
    const view = await readView(blob, at, Math.min(blob.size, at + HEADER));
    const box = boxAt(view, 0, view.byteLength);
    if (!box || box.size < box.head || at + box.size > blob.size) throw new Error("broken file");
    out.push({ type: box.type, at, head: box.head, size: box.size });
    at += box.size;
  }
  return out;
}

// The sound track (AAC only) and the picture track of the recording.
function readTracks(view) {
  const moov = boxAt(view, 0, view.byteLength);
  const tracks = {};
  for (const trak of children(view, moov.body, moov.end).filter((b) => b.type === "trak")) {
    const tkhd = child(view, trak, "tkhd");
    const mdia = child(view, trak, "mdia");
    const mdhd = child(view, mdia, "mdhd");
    const hdlr = child(view, mdia, "hdlr");
    const stbl = child(view, child(view, mdia, "minf"), "stbl");
    const stsd = child(view, stbl, "stsd");
    const wide = (box) => view.getUint8(box.body) === 1;
    tracks[typeAt(view, hdlr.body + 8)] = {
      id: view.getUint32(tkhd.body + (wide(tkhd) ? 20 : 12)),
      timescale: view.getUint32(mdhd.body + (wide(mdhd) ? 20 : 12)),
      codec: typeAt(view, stsd.body + 12),
    };
  }
  return { sound: tracks.soun, picture: tracks.vide };
}

// One moof: its tracks' runs, with every packet's size, length and place.
function readFragment(view, at) {
  const moof = boxAt(view, 0, view.byteLength);
  const frag = { at, view, trafs: [] };
  for (const box of children(view, moof.body, moof.end)) {
    if (box.type !== "traf") continue;
    const traf = { box, runs: [], extra: [] };
    let defDuration = 0;
    let defSize = 0;
    for (const part of children(view, box.body, box.end)) {
      if (part.type === "tfhd") {
        const flags = view.getUint32(part.body) & 0xffffff;
        // Only offsets counted from the moof itself survive a rewrite.
        if (flags & 0x1 || !(flags & 0x20000)) throw new Error("absolute offsets");
        traf.id = view.getUint32(part.body + 4);
        let p = part.body + 8;
        if (flags & 0x2) p += 4;
        if (flags & 0x8) (defDuration = view.getUint32(p)), (p += 4);
        if (flags & 0x10) defSize = view.getUint32(p);
      } else if (part.type === "tfdt") {
        traf.tfdt = part;
        traf.wide = view.getUint8(part.body) === 1;
        traf.time = traf.wide ? Number(view.getBigUint64(part.body + 4)) : view.getUint32(part.body + 4);
      } else if (part.type === "trun") {
        const flags = view.getUint32(part.body) & 0xffffff;
        if (!(flags & 0x1)) throw new Error("run without offset");
        const count = view.getUint32(part.body + 4);
        const run = { box: part, offset: view.getInt32(part.body + 8), entries: part.body + 12 + (flags & 0x4 ? 4 : 0), packets: [] };
        run.entry = 4 * [0x100, 0x200, 0x400, 0x800].filter((f) => flags & f).length;
        let place = at + run.offset;
        for (let i = 0; i < count; i++) {
          const p = run.entries + i * run.entry;
          const duration = flags & 0x100 ? view.getUint32(p) : defDuration;
          const size = flags & 0x200 ? view.getUint32(p + (flags & 0x100 ? 4 : 0)) : defSize;
          run.packets.push({ size, duration, at: place });
          place += size;
        }
        run.bytes = place - at - run.offset;
        traf.runs.push(run);
      } else throw new Error(`unknown ${part.type}`);
    }
    if (traf.time === undefined) throw new Error("no time");
    frag.trafs.push(traf);
  }
  return frag;
}

/**
 * Which sound packets are the leftovers of a pause. Pure, for the tests.
 * silent: packet numbers holding the encoder's opening silence.
 * pauses: recorded milliseconds at each pause (the clock on screen).
 * pictureTimes: every frame's time in seconds, on the microphone's clock,
 * rounded down to a `tick`.
 * Returns the packet numbers to leave out.
 */
export function pauseLeftovers({ silent, pauses, rate, pictureTimes, tick = 1 / 600, packets }) {
  const drop = [];
  let start = 0; // first packet of the running part
  let last = 0; // clock at the previous pause, ms
  let extra = 0; // samples Safari added so far
  for (const at of pauses) {
    // Every part is measured from the restart before it, so the little the
    // clock and the microphone disagree about never adds up.
    const expected = start + (((at - last) / 1000) * rate + PRIMING) / PACKET;
    last = at;
    const from = Math.max(start + 2, expected - (EARLY_S * rate) / PACKET);
    const to = expected + (LATE_S * rate) / PACKET;
    const near = silent.filter((n) => n >= from && n <= to).sort((a, b) => Math.abs(a - expected) - Math.abs(b - expected));
    if (!near.length) {
      start = expected;
      continue;
    }
    // Two in a row: the first one still closes the part before the pause.
    const n = silent.includes(near[0] + 1) ? near[0] + 1 : near[0];
    // The first frame after a pause usually carries the exact moment of the
    // pause, somewhere in the last packet before the restart; the rest of
    // that packet is filling. A phone's own microphone delivers sound in
    // whole packets, which always leaves 960 samples: that is the answer
    // when no frame says otherwise, frame times being rounded to a tick.
    const packetEnd = (n * PACKET - extra) / rate;
    const frame = pictureTimes.filter((s) => s > packetEnd - PACKET / rate && s < packetEnd - 2 * tick).pop();
    const usual = PACKET - (PRIMING % PACKET);
    const seen = frame === undefined ? usual : Math.round((packetEnd - frame) * rate);
    const filling = Math.abs(seen - usual) <= 2 * tick * rate ? usual : seen;
    extra += filling + PRIMING;
    // Whole packets only; what doesn't fit is settled at the next pause, so
    // the sound is never more than half a packet (11 ms) off.
    const count = Math.min(3, Math.max(2, Math.round(extra / PACKET) - drop.length));
    const first = count === 3 ? n - 1 : n;
    for (let i = 0; i < count; i++) if (first + i < packets) drop.push(first + i);
    start = n;
  }
  return drop;
}

function setSize(view, at, size) {
  view.setUint32(at, size);
}

// The same fragment without the dropped packets: a new moof, and the pieces
// of the old mdat to keep.
function rewriteFragment(blob, frag, mdat, soundId, dropped, shift) {
  const { view } = frag;
  const gone = []; // byte ranges in the file
  for (const traf of frag.trafs) {
    if (traf.id !== soundId) continue;
    for (const run of traf.runs) for (const p of run.packets) if (dropped.has(p)) gone.push([p.at, p.at + p.size]);
  }
  gone.sort((a, b) => a[0] - b[0]);
  const goneBefore = (place) => gone.reduce((sum, [a, b]) => (b <= place ? sum + (b - a) : sum), 0);
  const entriesGone = frag.trafs
    .filter((traf) => traf.id === soundId)
    .flatMap((traf) => traf.runs)
    .reduce((sum, run) => sum + run.packets.filter((p) => dropped.has(p)).length * run.entry, 0);
  const runsGone = (run) => run.packets.length > 0 && run.packets.every((p) => dropped.has(p));
  const emptyBytes = frag.trafs.flatMap((traf) => traf.runs).reduce((sum, run) => sum + (runsGone(run) ? run.entries - run.box.at : 0), 0);
  const smaller = entriesGone + emptyBytes;

  const old = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  const out = new Uint8Array(old.length - smaller);
  const outView = new DataView(out.buffer);
  let w = 0;
  const copy = (from, to) => {
    out.set(old.subarray(from, to), w);
    w += to - from;
  };
  let r = 0;
  for (const traf of frag.trafs) {
    copy(r, traf.box.at);
    const trafStart = w;
    copy(traf.box.at, traf.box.body);
    r = traf.box.body;
    if (traf.id === soundId) {
      copy(r, traf.tfdt.body + 4);
      if (traf.wide) outView.setBigUint64(w, BigInt(traf.time - shift));
      else outView.setUint32(w, traf.time - shift);
      w += traf.wide ? 8 : 4;
      r = traf.tfdt.end;
    }
    for (const run of traf.runs) {
      copy(r, run.box.at);
      r = run.box.end;
      if (runsGone(run)) continue;
      const runStart = w;
      copy(run.box.at, run.entries);
      let kept = 0;
      run.packets.forEach((p, i) => {
        if (dropped.has(p)) return;
        copy(run.entries + i * run.entry, run.entries + (i + 1) * run.entry);
        kept += 1;
      });
      copy(run.entries + run.packets.length * run.entry, run.box.end);
      const firstKept = run.packets.find((p) => !dropped.has(p));
      setSize(outView, runStart, w - runStart);
      outView.setUint32(runStart + 12, kept);
      const place = firstKept ? firstKept.at : frag.at + run.offset;
      outView.setInt32(runStart + 16, place - frag.at - smaller - goneBefore(place));
    }
    copy(r, traf.box.end);
    r = traf.box.end;
    setSize(outView, trafStart, w - trafStart);
  }
  copy(r, old.length);
  if (w !== out.length) throw new Error("moof size");
  setSize(outView, 0, w);

  const parts = [out];
  if (!gone.length) {
    parts.push(blob.slice(mdat.at, mdat.at + mdat.size));
    return parts;
  }
  const size = mdat.size - gone.reduce((sum, [a, b]) => sum + (b - a), 0);
  const head = new DataView(new ArrayBuffer(mdat.head));
  if (mdat.head === 16) {
    head.setUint32(0, 1);
    head.setBigUint64(8, BigInt(size));
  } else head.setUint32(0, size);
  "mdat".split("").forEach((c, i) => head.setUint8(4 + i, c.charCodeAt(0)));
  parts.push(head.buffer);
  let from = mdat.at + mdat.head;
  for (const [a, b] of gone) {
    if (a < from || b > mdat.at + mdat.size) throw new Error("packet outside its data");
    if (a > from) parts.push(blob.slice(from, a));
    from = b;
  }
  if (from < mdat.at + mdat.size) parts.push(blob.slice(from, mdat.at + mdat.size));
  return parts;
}

async function rebuild(blob, pauses) {
  const boxes = await topLevel(blob);
  if (boxes.some((b) => !["ftyp", "styp", "moov", "moof", "mdat", "free", "skip"].includes(b.type))) return null;
  const moov = boxes.find((b) => b.type === "moov");
  if (!moov || !boxes.some((b) => b.type === "moof")) return null;
  const { sound, picture } = readTracks(await readView(blob, moov.at, moov.at + moov.size));
  if (!sound || !picture || sound.codec !== "mp4a") return null;

  const frags = [];
  for (let i = 0; i < boxes.length; i++) {
    if (boxes[i].type !== "moof") continue;
    if (boxes[i + 1]?.type !== "mdat") return null;
    const frag = readFragment(await readView(blob, boxes[i].at, boxes[i].at + boxes[i].size), boxes[i].at);
    frag.mdat = boxes[i + 1];
    frags.push(frag);
  }
  const trafsOf = (track) => frags.flatMap((f) => f.trafs.filter((traf) => traf.id === track.id));
  const packets = trafsOf(sound).flatMap((traf) => traf.runs.flatMap((run) => run.packets));
  if (packets.length < 4 || packets.some((p) => p.duration !== PACKET)) return null;
  const pictureTimes = [];
  for (const traf of trafsOf(picture)) {
    let time = traf.time;
    for (const run of traf.runs)
      for (const p of run.packets) {
        pictureTimes.push(time / picture.timescale);
        time += p.duration;
      }
  }
  if (!pictureTimes.length) return null;

  // A file from such an encoder opens with the same silence. Packets this
  // small can't hold any sound, whatever the phone, bitrate or channels.
  if (packets[0].size > SILENT_MAX) return null;
  const silent = packets.flatMap((p, n) => (n > 1 && p.size <= SILENT_MAX ? [n] : []));

  const numbers = pauseLeftovers({ silent, pauses, rate: sound.timescale, pictureTimes, tick: 1 / picture.timescale, packets: packets.length });
  if (!numbers.length) return null;
  // The sound always runs at least as long as the picture. If it wouldn't
  // any more, that silence was not what put the two out of step.
  const soundEnd = ((packets.length - numbers.length) * PACKET) / sound.timescale;
  if (soundEnd < pictureTimes[pictureTimes.length - 1] - 0.03) return null;

  const dropped = new Set(numbers.map((n) => packets[n]));
  const parts = [];
  let at = 0;
  let shift = 0;
  for (const frag of frags) {
    if (at < frag.at) parts.push(blob.slice(at, frag.at));
    parts.push(...rewriteFragment(blob, frag, frag.mdat, sound.id, dropped, shift));
    at = frag.mdat.at + frag.mdat.size;
    for (const traf of frag.trafs) if (traf.id === sound.id) for (const run of traf.runs) for (const p of run.packets) if (dropped.has(p)) shift += p.duration;
  }
  if (at < blob.size) parts.push(blob.slice(at));
  return new Blob(parts, { type: blob.type });
}

/** The take with its pauses' leftover silence removed, or the same take when there's nothing to fix. */
export async function syncPausedTake(blob, pauses = []) {
  if (!blob?.size || !pauses.length || !/mp4/i.test(blob.type || "")) return blob;
  try {
    return (await rebuild(blob, pauses)) || blob;
  } catch {
    return blob;
  }
}
