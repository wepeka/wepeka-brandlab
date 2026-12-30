// What the brand's client reads in Creator (owner, 2026-12-30: "di Brandlab
// klien masih bingung ngeceknya … tulisannya bukan edit yang di klien, tapi
// perlu dicek"; "ada semua di klien itu, mulai dari ideas, script, syuting,
// terus editnya ganti to check"; "with the clients, need changes itu cuma di
// tampilan kita, internal").
import { test } from "node:test";
import assert from "node:assert/strict";
import { slotOf, chipsOf } from "../js/views/content-finder.js";
import { statusArt } from "../js/status-art.js";
import { statusHue } from "../js/views/video-tools.js";

const keys = (list) => list.map((x) => x.key);

test("the client's row: the whole way is always there, in order, without Edit", () => {
  assert.deepEqual(keys(chipsOf([], { client: true })), ["idea", "script", "shoot", "client", "ready", "scheduled", "published"]);
  assert.deepEqual(keys(chipsOf([], {})), [], "the team's row still shows only what there is");
});

test("a video being edited is not theirs to check, one sent to them is", () => {
  assert.equal(slotOf({ stage: "edit", state: "none" }, true), "making");
  assert.equal(slotOf({ stage: "edit", state: "client" }, true), "client");
  assert.equal(slotOf({ stage: "edit", state: "revision" }, true), "revision");
  assert.equal(slotOf({ stage: "shoot", state: "none" }, true), "shoot", "to shoot: the client films too");
  assert.equal(slotOf({ stage: "edit", state: "none" }), "edit", "the team keeps its own words");
  const items = [{ slot: "making" }, { slot: "revision" }, { slot: "client" }];
  assert.deepEqual(keys(chipsOf(items, { client: true })), ["idea", "script", "shoot", "making", "client", "revision", "ready", "scheduled", "published"]);
  assert.ok(statusArt("making").includes("<svg") && statusHue("making"), "with its own picture and colour");
});
