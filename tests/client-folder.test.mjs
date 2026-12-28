// A client who gives one folder link instead of connecting their Drive
// (owner, 2026-12-28; api/_clientFolder.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { clientFolderOf, tryFolder, linkedPieceFolder } from "../api/_clientFolder.js";
import { openFolder } from "../api/_driveLink.js";
import { clientFolderPatch, clientDriveOf } from "../api/_review.js";
import { NO_LINK_BRANDS, applyFootageAdd } from "../api/_footage.js";

const ID = "1ClientFolder0001";
const isAdmin = (u) => u === "wpk";
const pinter = { id: "p", ownerId: "wpk", name: "Pinter Mandarin", members: { lao: { role: "viewer", klien: true } }, clientFolder: { id: ID, name: "Dari Wepeka" } };
const answer = (status, body = {}) => ({ ok: status < 300, status, json: async () => body });
const denied = (status, reason) => answer(status, { error: { errors: [{ reason }] } });

test("the folder counts only on Wepeka's brands with a client, never on Quatro's", () => {
  assert.equal(clientFolderOf(pinter, isAdmin).id, ID);
  for (const b of [
    null, { ...pinter, clientFolder: null }, { ...pinter, clientFolder: { id: "x/../y" } }, { ...pinter, members: {} }, { ...pinter, members: { lao: { klien: true, disabled: true } } },
    { ...pinter, ownerId: "someone" }, { ...pinter, name: "Quatro Kids Club" }, ...NO_LINK_BRANDS.map((id) => ({ ...pinter, id })),
  ]) assert.equal(clientFolderOf(b, isAdmin), null);
  // It is never taken for the client's own connected Drive, whose key others may hold.
  assert.equal(clientDriveOf(pinter), null);
});

test("trying the folder: something is put in and taken out again; only-to-look-at is told apart from Google busy", async () => {
  const calls = [];
  await tryFolder("tok", { id: ID, rk: "0-old" }, async (url, init) => { calls.push([init.method, new URL(url).pathname, init.headers["x-goog-drive-resource-keys"], init.body]); return init.method === "POST" ? answer(200, { id: "tried0000001" }) : answer(204); });
  assert.deepEqual(calls.map((c) => c.slice(0, 3)), [["POST", "/drive/v3/files", `${ID}/0-old`], ["DELETE", "/drive/v3/files/tried0000001", `${ID}/0-old`]]);
  assert.deepEqual(JSON.parse(calls[0][3]).parents, [ID]);
  for (const [res, code] of [
    [denied(404, "notFound"), "link-view"], [denied(403, "insufficientFilePermissions"), "link-view"], [denied(403, "insufficientParentPermissions"), "link-view"],
    [denied(403, "storageQuotaExceeded"), "own-full"], [denied(403, "userRateLimitExceeded"), "google"], [denied(500, "backendError"), "google"],
  ]) await assert.rejects(tryFolder("tok", { id: ID }, async () => res), { code });
  await assert.rejects(tryFolder("tok", { id: ID }, async () => { throw new Error("offline"); }), { code: "google" });
});

test("a folder in a company's shared drive is recognised", async () => {
  const top = { id: ID, name: "Klien", mimeType: "application/vnd.google-apps.folder" };
  const open = (f) => openFolder({ id: ID }, { token: "robot", fetchImpl: async () => answer(200, f) });
  assert.deepEqual(await open(top), { name: "Klien", shared: false });
  assert.equal((await open({ ...top, driveId: "0AXX" })).shared, true);
  await assert.rejects(open({ ...top, mimeType: "video/mp4" }), { code: "link-file" });
});

test("the piece's folder: the one it has, wherever the client moved it; a folder taken away says so", async () => {
  const kept = await linkedPieceFolder("tok", { id: ID }, { code: "PM-68", title: "Bank", known: "pieceFolder01" }, async (url) => { assert.match(url, /pieceFolder01/); return answer(200, { id: "pieceFolder01" }); });
  assert.equal(kept, "pieceFolder01");
  let made;
  const fresh = await linkedPieceFolder("tok", { id: ID }, { code: "PM-68", title: "Bank" }, async (url, init) => { if (init.method === "POST") { made = JSON.parse(init.body); return answer(200, { id: "new0000001" }); } return answer(200, { files: [] }); });
  assert.deepEqual([fresh, made.name, made.parents], ["new0000001", "PM-68 · Bank", [ID]]);
  await assert.rejects(linkedPieceFolder("tok", { id: ID }, { code: "PM-68", title: "Bank" }, async (url, init) => (init.method === "POST" ? answer(404) : answer(404))), { code: "folder-off", status: 409 });
});

test("the piece remembers which folder it was made in, and forgets it with the next one", () => {
  assert.deepEqual(clientFolderPatch({}, "F", ID), { posting: { versions: [], notes: [], clientFolder: "F", clientFolderIn: ID } });
  assert.deepEqual(clientFolderPatch({ posting: { versions: [] } }, "F", ID), { "posting.clientFolder": "F", "posting.clientFolderIn": ID });
  assert.deepEqual(clientFolderPatch({ posting: { versions: [], clientFolderIn: ID } }, "G"), { "posting.clientFolder": "G", "posting.clientFolderIn": "" });
  const add = applyFootageAdd({ footage: { folderId: "F", drive: "wpk", folderIn: ID, files: [] } }, { files: [{ id: "a", name: "a.mov", size: 1 }], folderId: "F", drive: "wpk", by: "wpk", who: "Wepeka" });
  assert.equal(add.patch.footage.folderIn, ID);
});
