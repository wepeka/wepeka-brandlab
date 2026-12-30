// Several clips from Brandlab's camera → one MP4, without encoding again
// (owner, 2026-12-30). The pictures and the sound are left exactly as they
// were filmed; only the table that says where each one is gets written anew.
// So it takes a moment instead of minutes, and hardly any memory: the clips
// are never read whole, the new file points at pieces of them (Blob.slice).
//
// That works because one camera on one device writes every clip the same
// way. Clips that differ (front and back camera, one without sound) can't
// be put in one file like this: joinClips throws { code: "different" }. A
// format it doesn't know (WebM, from Firefox) throws { code: "format" }.
const fail = (code) => Object.assign(new Error(code), { code });

// ---- reading -------------------------------------------------------------------
const u32 = (d, o) => d.getUint32(o);
const u64 = (d, o) => d.getUint32(o) * 2 ** 32 + d.getUint32(o + 4);
const kind = (d, o) => String.fromCharCode(d.getUint8(o), d.getUint8(o + 1), d.getUint8(o + 2), d.getUint8(o + 3));
const view = (bytes) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

function* boxes(bytes, from = 0, to = bytes.byteLength) {
  const d = view(bytes);
  let o = from;
  while (o + 8 <= to) {
    let size = u32(d, o);
    let head = 8;
    if (size === 1) { size = u64(d, o + 8); head = 16; }
    else if (size === 0) size = to - o;
    if (size < head || o + size > to) return;
    yield { type: kind(d, o + 4), bytes: bytes.subarray(o, o + size), body: bytes.subarray(o + head, o + size) };
    o += size;
  }
}
const find = (bytes, ...path) => {
  let cur = bytes;
  let hit = null;
  for (const type of path) {
    hit = null;
    for (const b of boxes(cur)) if (b.type === type) { hit = b; break; }
    if (!hit) return null;
    cur = hit.body;
  }
  return hit;
};
const all = (bytes, type) => [...boxes(bytes)].filter((b) => b.type === type);

// The file's outer boxes: moov and every moof read whole (they are small),
// mdat (the pictures and sound) only by where it is.
async function outline(blob) {
  const out = { moov: null, moofs: [], mdats: [] };
  const WINDOW = 64 * 1024;
  let off = 0;
  while (off + 8 <= blob.size) {
    const win = new Uint8Array(await blob.slice(off, Math.min(blob.size, off + WINDOW)).arrayBuffer());
    const d = view(win);
    let o = 0;
    // Several small boxes often fit in one read.
    while (o + 16 <= win.length || (off + o + 8 <= blob.size && o + 8 <= win.length)) {
      let size = u32(d, o);
      const type = kind(d, o + 4);
      let head = 8;
      if (size === 1) { size = u64(d, o + 8); head = 16; } else if (size === 0) size = blob.size - off - o;
      if (size < head || !/^[\x20-\x7e]{4}$/.test(type)) throw fail("format");
      const at = off + o;
      if (type === "moov" || type === "moof") {
        const whole = o + size <= win.length ? win.slice(o, o + size) : new Uint8Array(await blob.slice(at, at + size).arrayBuffer());
        if (type === "moov") out.moov ||= whole.subarray(head);
        else out.moofs.push({ at, body: whole.subarray(head) });
      } else if (type === "mdat") out.mdats.push({ from: at + head, to: Math.min(blob.size, at + size) });
      o += size;
      if (o >= win.length) break;
    }
    off += o;
  }
  if (!out.moov || !out.mdats.length) throw fail("format");
  return out;
}

function readTracks(moov) {
  const trex = new Map();
  const mvex = find(moov, "mvex");
  if (mvex) for (const b of all(mvex.body, "trex")) {
    const d = view(b.body);
    trex.set(u32(d, 4), { dur: u32(d, 12), size: u32(d, 16), flags: u32(d, 20) });
  }
  const tracks = [];
  for (const { body } of all(moov, "trak")) {
    const tkhd = find(body, "tkhd");
    const mdhd = find(body, "mdia", "mdhd");
    const hdlr = find(body, "mdia", "hdlr");
    const minf = find(body, "mdia", "minf");
    const stbl = minf && find(minf.body, "stbl");
    const stsd = stbl && find(stbl.body, "stsd");
    if (!tkhd || !mdhd || !hdlr || !stsd) continue;
    const type = kind(view(hdlr.body), 8);
    if (type !== "vide" && type !== "soun") continue;
    const td = view(tkhd.body);
    const md = view(mdhd.body);
    const v1 = md.getUint8(0) === 1;
    const track = {
      type, id: u32(td, td.getUint8(0) === 1 ? 20 : 12), scale: u32(md, v1 ? 20 : 12),
      tkhd: tkhd.bytes, mdhd: mdhd.bytes, hdlr: hdlr.bytes, stsd: stsd.bytes,
      extra: [...boxes(minf.body)].filter((b) => b.type !== "stbl").map((b) => b.bytes),
      skip: 0, samples: [],
    };
    // The first edit says how much of the start isn't meant to be shown (the
    // sound encoder's run-in).
    const elst = find(body, "edts", "elst");
    if (elst) {
      const d = view(elst.body);
      const long = d.getUint8(0) === 1;
      const start = long ? u64(d, 16) : u32(d, 12);
      if (u32(d, 4) && start < 2 ** 31) track.skip = start;
    }
    track.def = trex.get(track.id) || { dur: 0, size: 0, flags: 0 };
    readTables(stbl.body, track);
    tracks.push(track);
  }
  return tracks;
}

// An ordinary MP4 lists its samples in tables.
function readTables(stbl, track) {
  const get = (type) => { const b = find(stbl, type); return b && view(b.body); };
  const stsz = get("stsz");
  const n = stsz ? u32(stsz, 8) : 0;
  if (!n) return;
  const [stts, stsc, stss, ctts] = ["stts", "stsc", "stss", "ctts"].map(get);
  const co = get("stco") || get("co64");
  if (!stts || !stsc || !co) return;
  const wide = !find(stbl, "stco");
  const same = u32(stsz, 4);
  const sync = stss && new Set(Array.from({ length: u32(stss, 4) }, (_, i) => u32(stss, 8 + i * 4) - 1));
  let i = 0;
  let run = 0;
  const chunks = u32(co, 4);
  for (let c = 0; c < chunks && i < n; c++) {
    while (run + 1 < u32(stsc, 4) && u32(stsc, 8 + (run + 1) * 12) <= c + 1) run++;
    let at = wide ? u64(co, 8 + c * 8) : u32(co, 8 + c * 4);
    for (let k = u32(stsc, 8 + run * 12 + 4); k > 0 && i < n; k--, i++) {
      const size = same || u32(stsz, 12 + i * 4);
      track.samples.push({ at, size, dts: 0, dur: 0, cto: 0, key: !sync || sync.has(i) });
      at += size;
    }
  }
  let s = 0;
  let dts = 0;
  for (let e = 0; e < u32(stts, 4); e++) for (let k = u32(stts, 8 + e * 8); k > 0 && s < n; k--, s++) {
    const dur = u32(stts, 12 + e * 8);
    Object.assign(track.samples[s], { dts, dur });
    dts += dur;
  }
  if (ctts) {
    let x = 0;
    for (let e = 0; e < u32(ctts, 4); e++) for (let k = u32(ctts, 8 + e * 8); k > 0 && x < n; k--, x++) track.samples[x].cto = ctts.getInt32(12 + e * 8);
  }
}

// What a browser writes while filming: a table per second or so (moof).
function readFragment({ at: moofAt, body }, tracks) {
  let next = moofAt;
  for (const traf of all(body, "traf")) {
    const tfhd = find(traf.body, "tfhd");
    if (!tfhd) throw fail("format");
    const h = view(tfhd.body);
    const flags = u32(h, 0) & 0xffffff;
    const track = tracks.find((x) => x.id === u32(h, 4));
    let o = 8;
    const take = (bit, bytes = 4) => { if (!(flags & bit)) return null; const v = bytes === 8 ? u64(h, o) : u32(h, o); o += bytes; return v; };
    const base = take(0x1, 8) ?? moofAt;
    take(0x2);
    const dur = take(0x8) ?? track?.def.dur ?? 0;
    const size = take(0x10) ?? track?.def.size ?? 0;
    const defFlags = take(0x20) ?? track?.def.flags ?? 0;
    const tfdt = find(traf.body, "tfdt");
    const last = track?.samples.at(-1);
    let dts = tfdt ? (tfdt.body[0] === 1 ? u64(view(tfdt.body), 4) : u32(view(tfdt.body), 4)) : last ? last.dts + last.dur : 0;
    // A hole between two tables belongs to the sample before it.
    if (last && dts > last.dts) last.dur = dts - last.dts;
    let first = true;
    for (const trun of all(traf.body, "trun")) {
      const d = view(trun.body);
      const f = u32(d, 0) & 0xffffff;
      const count = u32(d, 4);
      let p = 8;
      let at = first ? base : next;
      if (f & 0x1) { at = base + d.getInt32(p); p += 4; }
      let firstFlags = null;
      if (f & 0x4) { firstFlags = u32(d, p); p += 4; }
      for (let i = 0; i < count; i++) {
        const s = { at, size, dts, dur, cto: 0, key: true };
        let fl = i === 0 && firstFlags !== null ? firstFlags : defFlags;
        if (f & 0x100) { s.dur = u32(d, p); p += 4; }
        if (f & 0x200) { s.size = u32(d, p); p += 4; }
        if (f & 0x400) { fl = u32(d, p); p += 4; }
        if (f & 0x800) { s.cto = d.getInt32(p); p += 4; }
        s.key = !(fl & 0x10000);
        track?.samples.push(s);
        at += s.size;
        dts += s.dur;
      }
      next = at;
      first = false;
    }
  }
}

export async function readClip(blob) {
  const { moov, moofs, mdats } = await outline(blob);
  const tracks = readTracks(moov);
  for (const m of moofs) readFragment(m, tracks);
  const video = tracks.find((x) => x.type === "vide" && x.samples.length);
  const audio = tracks.find((x) => x.type === "soun" && x.samples.length) || null;
  if (!video) throw fail("format");
  for (const s of [...video.samples, ...(audio?.samples || [])]) if (s.at + s.size > blob.size) throw fail("format");
  return { blob, video, audio, mdats };
}

// ---- one timeline ----------------------------------------------------------------
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

// Every clip behind the one before it. The sound leads: it runs on without a
// gap or a click, and the pictures are laid along it (a frame held a few
// thousandths longer or shorter at each end). → per track [{ clip, s, t }]
// with t in seconds, plus the total length.
export function layOut(clips) {
  const video = [];
  const audio = [];
  let T = 0;
  clips.forEach((clip, k) => {
    const { video: v, audio: a } = clip;
    const vAt = (s) => (s.dts - v.skip) / v.scale;
    let sound = a ? a.samples : [];
    if (a?.skip) sound = sound.filter((s) => s.dts + s.dur > a.skip);
    const from = sound.length ? (sound[0].dts - (a.skip || 0)) / a.scale : vAt(v.samples[0]) + v.samples[0].cto / v.scale;
    const tail = v.samples.at(-1);
    const seen = vAt(tail) + tail.dur / v.scale - from;
    const heardFor = sound.length ? (sound.at(-1).dts + sound.at(-1).dur - sound[0].dts) / a.scale : 0;
    const length = sound.length ? heardFor : seen;
    for (const s of sound) audio.push({ clip: k, s, t: T + (s.dts - sound[0].dts) / a.scale });
    const reordered = v.samples.some((s) => s.cto !== v.samples[0].cto);
    let prev = -Infinity;
    v.samples.forEach((s, i) => {
      const want = i === 0 ? 0 : vAt(s) - from;
      // Pictures after the sound has ended: let go, unless later ones need them.
      if (i > 0 && want >= length - 0.002 && !reordered) return;
      const t = T + Math.max(prev + 0.001, Math.min(want, length - 0.001));
      prev = t - T;
      video.push({ clip: k, s, t });
    });
    T += Math.max(length, prev + 0.001);
  });
  return { video, audio, length: T };
}

// ---- writing ---------------------------------------------------------------------
const enc = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
function box(type, ...parts) {
  const size = 8 + parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(size);
  view(out).setUint32(0, size);
  out.set(enc(type), 4);
  let o = 8;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
// From a list, not from arguments: Safari takes 65,536 of those at most, and
// half an hour of sound is more pieces than that.
const wordsOf = (ns) => { const out = new Uint8Array(ns.length * 4); const d = view(out); ns.forEach((n, i) => d.setUint32(i * 4, n >>> 0)); return out; };
const words = (...ns) => wordsOf(ns);
const table = (type, rows) => box(type, words(0, rows.length), wordsOf(rows.flat()));
const runs = (list) => {
  const out = [];
  for (const v of list) { const last = out.at(-1); if (last && last[1] === v) last[0]++; else out.push([1, v]); }
  return out;
};
// A copy with its length written in (version 0 and 1 keep it in different places).
function withLength(bytes, at0, at1, value) {
  const out = bytes.slice();
  const d = view(out);
  if (d.getUint8(8) === 1) { d.setUint32(at1, Math.floor(value / 2 ** 32)); d.setUint32(at1 + 4, value >>> 0); } else d.setUint32(at0, value >>> 0);
  return out;
}

function trackBox(src, row, length, place, wide, scaleAll) {
  const scale = src.scale;
  const ticks = row.map((r) => Math.round(r.t * scale));
  const end = Math.round(length * scale);
  const durs = ticks.map((t, i) => Math.max(1, (i + 1 < ticks.length ? ticks[i + 1] : end) - t));
  // Samples lying one after another in the file make one chunk.
  const chunks = [];
  row.forEach((r) => {
    const at = place(r.clip, r.s.at);
    const last = chunks.at(-1);
    if (last && last.next === at) { last.n++; last.next += r.s.size; } else chunks.push({ at, n: 1, next: at + r.s.size });
  });
  const stsc = [];
  chunks.forEach((c, i) => { if (!stsc.length || stsc.at(-1)[1] !== c.n) stsc.push([i + 1, c.n, 1]); });
  const shift = row[0].s.cto;
  const cto = row.some((r) => r.s.cto !== 0);
  const keys = row.flatMap((r, i) => (r.s.key ? [i + 1] : []));
  const offsets = wide
    ? box("co64", words(0, chunks.length), wordsOf(chunks.flatMap((c) => [Math.floor(c.at / 2 ** 32), c.at])))
    : box("stco", words(0, chunks.length), wordsOf(chunks.map((c) => c.at)));
  const stbl = box("stbl", src.stsd, table("stts", runs(durs)),
    ...(cto ? [table("ctts", runs(row.map((r) => r.s.cto)))] : []),
    ...(keys.length < row.length ? [box("stss", words(0, keys.length), wordsOf(keys))] : []),
    table("stsc", stsc), box("stsz", words(0, 0, row.length), wordsOf(row.map((r) => r.s.size))), offsets);
  const whole = Math.round(length * scaleAll);
  return box("trak",
    withLength(src.tkhd, 28, 36, whole),
    ...(cto ? [box("edts", box("elst", words(0, 1, whole, shift, 0x10000)))] : []),
    box("mdia", withLength(src.mdhd, 24, 32, end), src.hdlr, box("minf", ...src.extra, stbl)));
}

// How a track is turned and how big it's shown (the end of its `tkhd`): one
// video has one of these, so a phone turned between two clips can't be joined.
const shown = (track) => track.tkhd.slice(-44);

// → { blob, duration }. `clips`: Blobs in the order they are to be seen.
export async function joinClips(blobs) {
  const clips = [];
  for (const b of blobs) clips.push(await readClip(b));
  const [first] = clips;
  for (const c of clips) {
    if (!!c.audio !== !!first.audio || !same(c.video.stsd, first.video.stsd) || !same(shown(c.video), shown(first.video)) || (c.audio && !same(c.audio.stsd, first.audio.stsd))) throw fail("different");
  }
  const { video, audio, length } = layOut(clips);
  // The new file: head, tables, then every clip's pictures and sound as they are.
  const pieces = [];
  const starts = clips.map((c) => c.mdats.map((m) => { const at = pieces.reduce((n, p) => n + p.size, 0); pieces.push(c.blob.slice(m.from, m.to)); return { ...m, at }; }));
  const payload = pieces.reduce((n, p) => n + p.size, 0);
  const wide = payload > 2 ** 32 - 2 ** 24;
  const ftyp = box("ftyp", enc("isom"), words(0x200), enc("isomiso2avc1mp41"));
  const head = new Uint8Array(wide ? 16 : 8);
  view(head).setUint32(0, wide ? 1 : payload + 8);
  head.set(enc("mdat"), 4);
  if (wide) { view(head).setUint32(8, Math.floor((payload + 16) / 2 ** 32)); view(head).setUint32(12, (payload + 16) >>> 0); }
  const SCALE = 1000;
  const matrix = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];
  const makeMoov = (dataAt) => {
    const place = (k, at) => { const m = starts[k].find((x) => at >= x.from && at < x.to); if (!m) throw fail("format"); return dataAt + m.at + at - m.from; };
    const ids = Math.max(first.video.id, first.audio?.id || 0) + 1;
    return box("moov",
      box("mvhd", words(0, 0, 0, SCALE, Math.round(length * SCALE), 0x10000, 0x1000000, 0, 0, ...matrix, 0, 0, 0, 0, 0, 0, ids)),
      trackBox(first.video, video, length, place, wide, SCALE),
      ...(audio.length ? [trackBox(first.audio, audio, length, place, wide, SCALE)] : []));
  };
  // Its own size decides where the data starts; the size doesn't depend on that.
  const size = makeMoov(0).length;
  const moov = makeMoov(ftyp.length + size + head.length);
  return { blob: new Blob([ftyp, moov, head, ...pieces], { type: "video/mp4" }), duration: length };
}
