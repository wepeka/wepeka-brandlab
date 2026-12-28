// A shoot's clips from a Google Drive folder by its link (api/_driveLink.js,
// api/_footage.js, 2026-12-28).
import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { readFile } from "node:fs/promises";
import { folderFromLink, readFolder } from "../api/_driveLink.js";
import { robotAccess } from "../api/_drive.js";
import { linkMember, linkAllowed, NO_LINK_BRANDS, applyFootageLink, applyFootageUnlink, applyFootageAdd, applyFootageRemove, MAX_CLIPS } from "../api/_footage.js";

const ID = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";
const FOLDER = "application/vnd.google-apps.folder";

test("the folder in a pasted link, in every shape Drive gives it", () => {
  for (const url of [
    `https://drive.google.com/drive/folders/${ID}?usp=sharing`,
    `https://drive.google.com/drive/folders/${ID}`,
    `https://drive.google.com/drive/u/1/folders/${ID}?usp=drive_link`,
    `https://drive.google.com/drive/mobile/folders/${ID}?usp=sharing`,
    `https://drive.google.com/open?id=${ID}&usp=drive_copy`,
    `https://drive.google.com/folderview?id=${ID}`,
    `  drive.google.com/drive/folders/${ID}  `,
  ]) assert.deepEqual(folderFromLink(url), { id: ID, rk: "" }, url);
  assert.deepEqual(folderFromLink(`https://drive.google.com/drive/folders/${ID}?resourcekey=0-aB_c1&usp=sharing`), { id: ID, rk: "0-aB_c1" });
});

test("a link that isn't a folder says which kind of wrong it is", () => {
  for (const url of [`https://drive.google.com/file/d/${ID}/view`, `https://docs.google.com/document/d/${ID}/edit`]) assert.throws(() => folderFromLink(url), { code: "link-file" }, url);
  for (const url of ["", "halo", "https://www.dropbox.com/sh/abc", `https://drive.google.com.evil.test/drive/folders/${ID}`, "https://drive.google.com/drive/my-drive", "https://drive.google.com/drive/folders/a'b"]) assert.throws(() => folderFromLink(url), { code: "link-bad" }, url);
});

// Google as Brandlab's own identity sees it: public files, "not found" for the rest.
function google(tree, { broken = null } = {}) {
  const calls = [];
  const res = (status, body) => ({ ok: status < 300, status, json: async () => body });
  const fetchImpl = async (url, init) => {
    const u = new URL(url);
    calls.push({ u, headers: init?.headers || {} });
    if (broken) { const b = broken(u); if (b) return res(b.status, { error: { errors: [{ reason: b.reason }], message: "x" } }); }
    const one = /\/files\/([^/]+)$/.exec(u.pathname);
    if (one) { const f = tree[one[1]]; return f ? res(200, { id: one[1], name: f.name, mimeType: f.type || FOLDER, trashed: false }) : res(404, {}); }
    const parent = /^'([^']+)' in parents and trashed=false$/.exec(u.searchParams.get("q"))[1];
    const all = tree[parent].files;
    const from = Number(u.searchParams.get("pageToken") || 0);
    return res(200, { files: all.slice(from, from + 2), ...(from + 2 < all.length ? { nextPageToken: String(from + 2) } : {}) });
  };
  return { fetchImpl, calls };
}
const vid = (id, name, more = {}) => ({ id, name, mimeType: "video/quicktime", size: "100", capabilities: { canDownload: true }, ...more });

test("reads the whole folder: every page, and the folders inside", async () => {
  const { fetchImpl, calls } = google({
    [ID]: { name: "Syuting PM-64", files: [vid("a", "IMG_1.MOV"), { id: "cam2", name: "Kamera 2", mimeType: FOLDER }, vid("b", "IMG_2.MOV")] },
    cam2: { files: [vid("c", "IMG_1.MOV")] },
  });
  const out = await readFolder({ id: ID, rk: "0-k" }, { token: "T1", fetchImpl });
  assert.equal(out.name, "Syuting PM-64");
  assert.deepEqual(out.files.map((f) => [f.id, f.size, f.locked]), [["a", 100, false], ["b", 100, false], ["c", 100, false]]);
  assert.ok(calls.every((c) => c.headers.authorization === "Bearer T1" && c.u.origin === "https://www.googleapis.com"));
  assert.equal(calls[0].headers["x-goog-drive-resource-keys"], `${ID}/0-k`);
});

test("a folder not shared, the wrong kind, Brandlab turned away, Google down: each its own answer", async () => {
  const tree = { [ID]: { name: "F", files: [] }, vid: { name: "x.mov", type: "video/mp4" } };
  const read = (id, broken) => readFolder({ id }, { token: "T", fetchImpl: google(tree, { broken }).fetchImpl });
  const warn = console.warn;
  console.warn = () => {};
  try {
    await assert.rejects(read("nope"), { code: "link-private", status: 404 });
    await assert.rejects(read("vid"), { code: "link-file" });
    await assert.rejects(read(ID, () => ({ status: 403, reason: "accessNotConfigured" })), { code: "link-setup", status: 503 });
    await assert.rejects(read(ID, () => ({ status: 401, reason: "authError" })), { code: "link-setup" });
    await assert.rejects(read(ID, () => ({ status: 403, reason: "userRateLimitExceeded" })), { code: "google" });
    // The list failing half way is an error, never a shorter folder.
    await assert.rejects(read(ID, (u) => (u.searchParams.get("q") ? { status: 500, reason: "backendError" } : null)), { code: "google" });
    await assert.rejects(readFolder({ id: ID }, { token: "T", fetchImpl: async () => { throw new Error("offline"); } }), { code: "google" });
    const many = { [ID]: { name: "F", files: Array.from({ length: 1001 }, (_, i) => vid(`v${i}`, `${i}.mov`)) } };
    await assert.rejects(readFolder({ id: ID }, { token: "T", fetchImpl: google(many).fetchImpl }), { code: "link-many" });
  } finally { console.warn = warn; }
});

test("Brandlab's own Google identity: signed, read only, reused for the hour", async () => {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048, publicKeyEncoding: { type: "spki", format: "pem" }, privateKeyEncoding: { type: "pkcs8", format: "pem" } });
  // Vercel keeps the key's line breaks as "\\n".
  const env = { FIREBASE_ADMIN_CLIENT_EMAIL: "robot@x.test", FIREBASE_ADMIN_PRIVATE_KEY: privateKey.replace(/\n/g, "\\n") };
  const sent = [];
  const fetchImpl = async (url, init) => { sent.push([url, new URLSearchParams(init.body)]); return { ok: true, status: 200, json: async () => ({ access_token: `r${sent.length}`, expires_in: 3600 }) }; };
  const T = 1_800_000_000_000;
  assert.deepEqual(await robotAccess({ env, fetchImpl, now: T }), { accessToken: "r1", expiresIn: 3600 });
  assert.equal(sent[0][0], "https://oauth2.googleapis.com/token");
  const [head, claim, sig] = sent[0][1].get("assertion").split(".");
  assert.ok(crypto.createVerify("RSA-SHA256").update(`${head}.${claim}`).verify(publicKey, sig, "base64url"));
  assert.deepEqual(JSON.parse(Buffer.from(claim, "base64url")), { iss: "robot@x.test", scope: "https://www.googleapis.com/auth/drive.readonly", aud: "https://oauth2.googleapis.com/token", iat: T / 1000, exp: T / 1000 + 3600 });
  assert.deepEqual(await robotAccess({ env, fetchImpl, now: T + 30 * 60_000 }), { accessToken: "r1", expiresIn: 1800 });
  assert.equal((await robotAccess({ env, fetchImpl, now: T + 55 * 60_000 })).accessToken, "r2", "a new one before it runs out");
  await assert.rejects(robotAccess({ env: {}, fetchImpl }), { code: "link-setup" });
  const warn = console.warn; console.warn = () => {};
  try {
    const no = (status) => async () => ({ ok: false, status, json: async () => ({ error: "invalid_grant" }) });
    await assert.rejects(robotAccess({ env, now: T * 2, fetchImpl: no(400) }), { code: "link-setup" });
    await assert.rejects(robotAccess({ env, now: T * 2, fetchImpl: no(503) }), { code: "google" });
  } finally { console.warn = warn; }
});

const f = (id, name, more = {}) => ({ id, name, size: 10, type: "video/quicktime", locked: false, ...more });
const folder = { id: ID, name: "Syuting" };
const put = (c, files, now = 5) => applyFootageLink(c, { folder, files, by: "wpk", who: "Wepeka", now });

test("the folder's clips on the piece: only clips, uploaded ones kept, a name used once", () => {
  const c = { footage: { folderId: "F1", drive: "wpk", files: [{ id: "up", name: "IMG_1.MOV", size: 5, drive: "wpk" }] } };
  const out = put(c, [f("a", "IMG_1.MOV"), f("b", "C0001.MTS", { type: "application/octet-stream" }), f("doc", "Catatan", { size: 0, type: "application/vnd.google-apps.document" }), f("pdf", "brief.pdf", { type: "application/pdf" }), f("up", "IMG_1.MOV")]);
  assert.deepEqual([out.count, out.added, out.skipped], [2, 2, 2]);
  assert.deepEqual(out.patch.footage.files.map((x) => [x.id, x.name, !!x.link, x.drive || ""]), [["up", "IMG_1.MOV", false, "wpk"], ["a", "IMG_1 (2).MOV", true, ""], ["b", "C0001.MTS", true, ""]]);
  assert.deepEqual([out.patch.footage.folderId, out.patch.footage.drive, out.patch.footage.link], ["F1", "wpk", { id: ID, name: "Syuting", at: 5, by: "wpk", who: "Wepeka" }]);
});

test("read again: new ones join, ones taken out leave, names stay, and nothing new writes nothing", () => {
  const first = put({}, [f("b", "IMG_1.MOV"), f("c", "IMG_2.MOV")]).patch;
  assert.equal(put(first, [f("b", "IMG_1.MOV"), f("c", "IMG_2.MOV")], 9).patch, null);
  // "a" sorts first and has b's name: b keeps it, the copy on the laptop still matches.
  const again = put(first, [f("a", "IMG_1.MOV"), f("b", "IMG_1.MOV")], 9);
  assert.deepEqual(again.patch.footage.files.map((x) => [x.id, x.name, x.at]), [["a", "IMG_1 (2).MOV", 9], ["b", "IMG_1.MOV", 5]]);
  assert.deepEqual([again.count, again.added], [2, 1]);
  assert.deepEqual(put(first, []).patch.footage.files, [], "emptied");
});

test("too many, or not allowed to be downloaded: refused before anything is written", () => {
  assert.throws(() => put({}, Array.from({ length: MAX_CLIPS + 1 }, (_, i) => f(`v${i}`, `${i}.mov`))), { code: "link-many" });
  assert.throws(() => put({}, [f("a", "a.mov"), f("b", "b.mov", { locked: true })]), { code: "link-locked" });
});

test("a linked clip is never deleted from here; the link lets go of them all, uploads stay", () => {
  const c = put({ footage: { files: [{ id: "up", name: "x.mov", size: 1 }] } }, [f("a", "a.mov")]).patch;
  assert.throws(() => applyFootageRemove(c, "a"), { code: "linked" });
  // An upload meanwhile keeps the link.
  assert.equal(applyFootageAdd(c, { files: [{ id: "n", name: "n.mov", size: 2 }], folderId: "F", by: "u", who: "" }).patch.footage.link.id, ID);
  assert.deepEqual(applyFootageUnlink(c).patch.footage, { folderId: "", files: [{ id: "up", name: "x.mov", size: 1 }] });
  assert.throws(() => applyFootageUnlink({}), { code: "link-none" });
});

test("who may link: Wepeka and its team, on every brand but Quatro's", async () => {
  const isAdminUid = (u) => u === "wpk";
  const solo = { ownerId: "wpk", members: { nave: { role: "editor", tim: true, name: "Nave" }, dodi: { role: "editor" } } };
  assert.equal(linkMember(solo, "wpk", isAdminUid).name, "Wepeka");
  assert.equal(linkMember(solo, "nave", isAdminUid).name, "Nave");
  for (const uid of ["dodi", "nobody"]) assert.throws(() => linkMember(solo, uid, isAdminUid), { code: "not-team" });
  // A brand with a client too, but not by the client or their crew.
  const pinter = { ...solo, id: "p", name: "Pinter Mandarin", members: { ...solo.members, rina: { role: "viewer", klien: true } } };
  assert.equal(linkMember(pinter, "wpk", isAdminUid).name, "Wepeka");
  assert.equal(linkMember(pinter, "nave", isAdminUid).name, "Nave");
  for (const uid of ["rina", "dodi"]) assert.throws(() => linkMember(pinter, uid, isAdminUid), { code: "not-team" });
  // Quatro's: by id whatever it's called, by name whatever its id, client or not.
  for (const b of [...NO_LINK_BRANDS.map((id) => ({ ...solo, id, name: "QKC" })), { ...solo, id: "new", name: "QUATRO Holiday Club" }, { ...pinter, name: "Quatro Kids Club" }]) {
    assert.throws(() => linkMember(b, "wpk", isAdminUid), { code: "link-off" });
  }
  assert.equal(linkAllowed(null), false);
  // The screen and the server keep the same rule.
  const lines = (s) => s.split("\n").filter((l) => /^export const (NO_LINK_BRANDS|linkAllowed) /.test(l));
  const [a, b] = await Promise.all(["../api/_footage.js", "../js/client-folder.js"].map((p) => readFile(new URL(p, import.meta.url), "utf8")));
  assert.equal(lines(a).length, 2);
  assert.deepEqual(lines(a), lines(b));
  assert.throws(() => linkMember({ ownerId: "customer", members: {} }, "customer", isAdminUid), { code: "not-team" });
});
