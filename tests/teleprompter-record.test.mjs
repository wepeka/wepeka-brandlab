import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  RECORDING_TYPES,
  pickRecordingType,
  recordingExtension,
  recordingFileName,
  cameraErrorKind,
  devicePlatform,
  formatDuration,
  canPauseRecording,
  openCamera,
  recordingPlans,
} from "../js/views/teleprompter-record.js";

describe("teleprompter record mode: recording format", () => {
  test("MP4 wins whenever the browser can record it (iPhone Safari, recent Chrome)", () => {
    const safari = (type) => type === "video/mp4";
    assert.equal(pickRecordingType(safari), "video/mp4");
    const chrome = (type) => /mp4;codecs=avc1,mp4a|webm/.test(type);
    assert.equal(pickRecordingType(chrome), "video/mp4;codecs=avc1,mp4a");
  });
  test("WebM when MP4 isn't there; empty when nothing is (the browser picks)", () => {
    assert.equal(pickRecordingType((type) => type.startsWith("video/webm")), "video/webm;codecs=vp9,opus");
    assert.equal(pickRecordingType(() => false), "");
    assert.equal(pickRecordingType(() => {
      throw new Error("unknown codec");
    }), "");
  });
  test("every candidate is a video type, MP4 ones first", () => {
    const firstWebm = RECORDING_TYPES.findIndex((type) => type.includes("webm"));
    assert.ok(RECORDING_TYPES.slice(0, firstWebm).every((type) => type.startsWith("video/mp4")));
    assert.ok(RECORDING_TYPES.slice(firstWebm).every((type) => type.startsWith("video/webm")));
  });
  test("file extension follows the recorded type", () => {
    assert.equal(recordingExtension("video/mp4"), "mp4");
    assert.equal(recordingExtension("video/x-matroska;codecs=avc1"), "mkv");
    assert.equal(recordingExtension("video/webm"), "webm");
    assert.equal(recordingExtension(""), "webm");
  });
});

describe("teleprompter record mode: file name", () => {
  const when = new Date(2026, 9, 15, 9, 5);
  test("brandlab-<title>-<date-time>, safe characters only", () => {
    assert.equal(recordingFileName("Video jendela drive-thru!", "video/mp4", when), "brandlab-video-jendela-drive-thru-20261015-0905.mp4");
    assert.equal(recordingFileName("Kopi Señor ☕ #1", "video/webm", when), "brandlab-kopi-senor-1-20261015-0905.webm");
  });
  test("no title → 'video'; long titles are cut without a trailing dash", () => {
    assert.equal(recordingFileName("", "video/mp4", when), "brandlab-video-20261015-0905.mp4");
    const name = recordingFileName("satu dua tiga empat lima enam tujuh delapan sembilan", "video/mp4", when);
    assert.match(name, /^brandlab-[a-z0-9-]+[a-z0-9]-20261015-0905\.mp4$/);
    assert.ok(name.length <= "brandlab-".length + 40 + "-20261015-0905.mp4".length);
  });
});

describe("teleprompter record mode: camera errors and device", () => {
  test("getUserMedia error names map to the right help text", () => {
    assert.equal(cameraErrorKind({ name: "NotAllowedError" }), "denied");
    assert.equal(cameraErrorKind({ name: "SecurityError" }), "denied");
    assert.equal(cameraErrorKind({ name: "NotFoundError" }), "notFound");
    assert.equal(cameraErrorKind({ name: "OverconstrainedError" }), "notFound");
    assert.equal(cameraErrorKind({ name: "NotReadableError" }), "busy");
    assert.equal(cameraErrorKind({ name: "TypeError" }), "generic");
    assert.equal(cameraErrorKind(undefined), "generic");
  });
  test("iPhone, iPad (reports as a Mac with touch), Android, desktop", () => {
    assert.equal(devicePlatform({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" }), "ios");
    assert.equal(devicePlatform({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 5 }), "ios");
    assert.equal(devicePlatform({ userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8)", platform: "Linux armv8l", maxTouchPoints: 5 }), "android");
    // Chrome's phone emulation on a Mac: Android UA, Mac platform, touch.
    assert.equal(devicePlatform({ userAgent: "Mozilla/5.0 (Linux; Android 14)", platform: "MacIntel", maxTouchPoints: 5 }), "android");
    assert.equal(devicePlatform({ userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", platform: "MacIntel", maxTouchPoints: 0 }), "desktop");
    assert.equal(devicePlatform({ userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }), "desktop");
  });
  test("timer reads m:ss", () => {
    assert.equal(formatDuration(0), "0:00");
    assert.equal(formatDuration(4_900), "0:04");
    assert.equal(formatDuration(61_000), "1:01");
    assert.equal(formatDuration(600_000), "10:00");
  });
});

describe("teleprompter record mode: pause", () => {
  test("the pause button needs both pause() and resume() on the recorder", () => {
    class Full { pause() {} resume() {} }
    class NoResume { pause() {} }
    assert.equal(canPauseRecording(Full), true);
    assert.equal(canPauseRecording(NoResume), false);
    assert.equal(canPauseRecording(undefined), false);
  });
});

describe("teleprompter record mode: a camera that says no", () => {
  const fail = (name) => Object.assign(new Error(name), { name });
  const camera = (answer) => {
    const asked = [];
    return { asked, getUserMedia: async (c) => { asked.push(c); const e = answer(c, asked.length); if (e) throw fail(e); return { c }; } };
  };
  const open = (cam) => openCamera(cam, "user", { rest: 0 });

  test("the first answer is used when there is one", async () => {
    const cam = camera(() => "");
    assert.equal((await open(cam)).mic, "");
    assert.equal(cam.asked.length, 1);
    assert.equal(cam.asked[0].video.width.ideal, 1920);
  });
  test("busy for a moment: asked again, still Full HD", async () => {
    const { stream, low } = await open(camera((c, n) => (n === 1 ? "NotReadableError" : "")));
    assert.deepEqual([stream.c.video.width.ideal, low], [1920, false]);
    assert.equal((await open(camera((c) => (c.video.width ? "OverconstrainedError" : "")))).low, true);
  });
  test("no Full HD: a smaller picture", async () => {
    const cam = camera((c) => (c.video.width?.ideal === 1920 ? "NotReadableError" : ""));
    const { stream, mic } = await open(cam);
    assert.equal(stream.c.video.width.ideal, 1280);
    assert.ok(stream.c.audio);
    assert.equal(mic, "");
  });
  test("a busy or missing microphone doesn't stop the picture, which stays Full HD", async () => {
    const busy = await open(camera((c) => (c.audio ? "NotReadableError" : "")));
    assert.deepEqual([busy.mic, busy.stream.c.video.width.ideal], ["busy", 1920]);
    const cam = camera((c) => (c.audio ? "NotFoundError" : ""));
    assert.equal((await open(cam)).mic, "missing");
    assert.equal(cam.asked.length, 2, "smaller pictures don't bring a microphone");
  });
  test("a no is asked once; a camera that never works gives its first reason", async () => {
    const no = camera(() => "NotAllowedError");
    await assert.rejects(open(no), { name: "NotAllowedError" });
    assert.equal(no.asked.length, 1);
    await assert.rejects(open(camera((c, n) => (n === 1 ? "NotReadableError" : "AbortError"))), { name: "NotReadableError" });
  });
  test("three ways to record: the best, a plain MP4, then what's left", () => {
    const chrome = recordingPlans((type) => /avc1.42E01E|^video\/mp4$|webm/.test(type));
    assert.deepEqual(chrome.map((p) => [p.type, p.mirror]), [["video/mp4;codecs=avc1.42E01E,mp4a.40.2", true], ["video/mp4", false], ["video/webm;codecs=vp9,opus", false]]);
    const safari = recordingPlans((type) => type.startsWith("video/mp4"));
    assert.deepEqual(safari.map((p) => p.type), ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", ""]);
    assert.deepEqual(recordingPlans(() => false).map((p) => p.type), ["", "", ""]);
  });
});
