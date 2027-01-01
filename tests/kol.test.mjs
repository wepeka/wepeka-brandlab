// KOL (js/kol.js, js/store.js "KOL", js/views/kol.js), 2027-01-01: Wepeka's
// own page. The list is for Wepeka's whole team; the money only for the
// account itself and team members with the Admin role — whoever may not see a
// price never even asks for one. A client gets nothing until the account opens
// the list to them (kolKlien): then they look, without prices, and say yes.
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

globalThis.window.scrollTo ??= () => {};
globalThis.location ??= { hash: "#/", href: "http://localhost/", pathname: "/", replace() {} };
globalThis.sessionStorage ??= new globalThis.localStorage.constructor();

const { __docs, __writes, __listeners, __reset } = await import("./stubs/firebase-firestore.js");
const store = await import("../js/store.js");
const K = await import("../js/kol.js");
const { ADMIN_UIDS } = await import("../js/account.js");
const { PRESETS } = await import("../js/permissions.js");
const { APPS, KOL_APP, MORE, moreApps, appByKey } = await import("../js/apps.js");
const { moreAppsFor, moreMenuHTML } = await import("../js/more-menu.js");
const { kolPic, kolLook, kolDemandIcon, kolPlatformIcon } = await import("../js/kol-art.js");
const { shellHTML } = await import("../js/layout.js");
const { default: TEXTS } = await import("../js/i18n/kol.js");

const W = ADMIN_UIDS[0];
const flush = () => new Promise((r) => setTimeout(r, 8));
const ops = () => __writes.flatMap((w) => (w.op === "batch" ? w.ops : [w]));
const listens = (sub) => __listeners.filter((l) => l.ref.collRef?.path === `brands/b1/${sub}`);

const MEMBERS = {
  "u-admin": { role: "editor", preset: "admin", tim: true, name: "Nave" },
  "u-smm": { role: "editor", preset: "smm", tim: true, name: "Steffi" },
  "u-view": { role: "viewer", preset: "viewer", tim: true, name: "Rara" },
  "u-custom": { role: "editor", preset: "admin", custom: true, tim: true, name: "Bayu" },
  "u-paused": { role: "editor", preset: "admin", tim: true, seatPaused: true, name: "Jeda" },
  "u-off": { role: "editor", preset: "admin", tim: true, disabled: true, name: "Mati" },
  "u-staff": { role: "editor", preset: "admin", name: "Staf klien, Admin" },
  "u-editor": { role: "editor", preset: "smm", name: "Staf klien, editor" },
  "u-klien": { role: "viewer", preset: "klien", klien: true, name: "Klien" },
  "u-klien-tim": { role: "editor", preset: "admin", klien: true, tim: true, name: "Klien salah tanda" },
};
const BRAND = { id: "b1", ownerId: W, name: "Pinter", createdAt: 1, ownerName: "Wepeka", memberIds: Object.keys(MEMBERS), members: MEMBERS };

function seed() {
  __docs.set("brands/b1", BRAND);
  __docs.set("brands/b1/kol/k1", { ownerId: W, brandId: "b1", name: "Siti", username: "siti", followers: 1200, paket: "life", status: "confirm", demand: { reels: true }, brief: "", note: "", createdAt: 1 });
  __docs.set("brands/b1/kol/k2", { ownerId: W, brandId: "b1", name: "Karen", username: "", followers: null, status: "batal", demand: {}, brief: "https://docs.test/karen", note: "", createdAt: 2 });
  __docs.set("brands/b1/kol/_brief", { ownerId: W, brandId: "b1", brief: "https://docs.test/brief" });
  __docs.set("brands/b1/kol/_paket", { ownerId: W, brandId: "b1", items: [{ id: "life", name: "Lifetime" }, { id: "y1", name: "1 tahun" }] });
  __docs.set("brands/b1/kolPrices/_paket", { ownerId: W, brandId: "b1", values: { life: 874000 } });
  __docs.set("brands/b1/kolPrices/k1", { ownerId: W, brandId: "b1", ask: 500000, deal: 350000, paid: true, note: "" });
  __docs.set("brands/b1/kolPrices/k2", { ownerId: W, brandId: "b1", ask: 900000, deal: 900000, paid: false, note: "" });
}
async function open(uid) {
  await store.initStore(uid);
  await flush();
  await store.watchBrandScope("b1");
  await store.ensureBrandKol("b1");
  await flush();
}

beforeEach(() => {
  __reset();
  __listeners.length = 0;
  seed();
});

describe("who may open the page, and who sees the money", () => {
  const rows = [
    // uid, opens, prices, edits
    [W, true, true, true],
    ["u-admin", true, true, true],
    ["u-smm", true, false, true],
    ["u-view", true, false, false],
    ["u-custom", true, false, null],
    ["u-paused", false, false, false],
    ["u-off", false, false, false],
    ["u-staff", false, false, false],
    ["u-editor", false, false, false],
    ["u-klien", false, false, false],
    ["u-klien-tim", false, false, false],
    ["u-stranger", false, false, false],
  ];
  for (const [uid, opens, prices, edits] of rows) test(`${uid}: open ${opens}, prices ${prices}, edit ${edits}`, () => {
    assert.equal(K.canOpenKol(BRAND, uid), opens);
    assert.equal(K.canSeeKolPrices(BRAND, uid), prices);
    assert.equal(K.canManageKol(BRAND, uid), prices);
    if (edits !== null) assert.equal(K.canEditKol(BRAND, uid), edits);
  });

  test("a customer's own brand has no KOL, for its owner or anyone on it", () => {
    const b = { id: "x", ownerId: "u-owen", members: { "u-nave": { role: "editor", preset: "admin", tim: true } } };
    for (const uid of ["u-owen", "u-nave"]) assert.equal(K.canOpenKol(b, uid), false);
    assert.equal(K.canOpenKol({ id: "y" }, "u-owen"), false, "a brand without an ownerId is the viewer's own");
    assert.equal(K.canOpenKol({ id: "y" }, W), true);
    assert.equal(K.canOpenKol(null, W), false);
  });
});

describe("the price gate in the data", () => {
  for (const uid of [W, "u-admin"]) test(`${uid === W ? "the account" : "a Wepeka Admin"} loads the list and the prices`, async () => {
    await open(uid);
    assert.equal(store.kolState("b1"), "ready");
    assert.deepEqual(store.listKols("b1").map((k) => k.name), ["Siti", "Karen"]);
    assert.equal(store.kolPriceOf("b1", "k1").deal, 350000);
    assert.equal(listens("kolPrices").length, 1);
  });

  for (const uid of ["u-smm", "u-view", "u-custom"]) test(`${uid}: the list without a price, and no price is ever asked for`, async () => {
    await open(uid);
    assert.equal(store.kolState("b1"), "ready");
    assert.equal(store.listKols("b1").length, 2);
    assert.deepEqual(store.kolBrandBrief("b1"), { text: "", link: "https://docs.test/brief" }, "a brief from before it had a text");
    assert.equal(listens("kol").length, 1);
    assert.equal(listens("kolPrices").length, 0);
    assert.equal(store.kolPriceOf("b1", "k1"), null);
    assert.ok(!/350000|500000|900000/.test(JSON.stringify(store.listKols("b1"))));
    assert.deepEqual(store.kolPakets("b1"), [{ id: "life", name: "Lifetime" }, { id: "y1", name: "1 tahun" }], "the package's name, not its worth");
    store.setKolPakets("b1", [{ name: "Gratis", value: "1" }]);
    store.updateKolPrice("b1", "k1", { deal: 1 });
    await flush();
    assert.equal(ops().filter((o) => o.path.includes("kolPrices")).length, 0);
  });

  for (const uid of ["u-klien", "u-staff", "u-editor", "u-paused"]) test(`${uid}: nothing at all`, async () => {
    await open(uid);
    assert.equal(store.kolAccess("b1").open, false);
    assert.equal(listens("kol").length + listens("kolPrices").length, 0);
    assert.deepEqual(store.listKols("b1"), []);
    assert.deepEqual(store.kolBrandBrief("b1"), { text: "", link: "" });
    assert.equal(store.kolPesan("b1"), "");
    assert.deepEqual(store.kolPakets("b1"), []);
    store.setKolStatus("b1", "k1", "batal");
    store.setKolBrandBrief("b1", { link: "https://x.test" });
    store.setKolPesan("b1", "Halo");
    await flush();
    assert.equal(ops().filter((o) => o.path.includes("/kol")).length, 0);
  });

  test("an Admin whose role changes loses the prices at once, and the listener with them", async () => {
    await open("u-admin");
    assert.equal(store.kolPriceOf("b1", "k1").deal, 350000);
    store.getBrand("b1").members["u-admin"].preset = "smm";
    assert.equal(store.kolPriceOf("b1", "k1"), null);
    await store.ensureBrandKol("b1");
    await flush();
    assert.equal(listens("kolPrices").length, 0);
    assert.equal(listens("kol").length, 1);
  });
});

// A yes per account (owner, 2027-01-02: "yang bisa centang itu cuma akun
// tersebut, jadi aku nggak bisa centangin punya klien").
describe("approval", () => {
  const openTo = (on = true) => __docs.set("brands/b1", { ...BRAND, members: structuredClone(MEMBERS), kolKlien: on });
  const kol = (id) => store.listKols("b1").find((k) => k.id === id);
  const who = (id) => kol(id).ok.map((x) => x.uid);
  const said = (ok) => __docs.set("brands/b1/kolOk/k1", { ownerId: W, brandId: "b1", ok });

  test("who may say yes, and who sees the list once the account opened it", () => {
    const shared = { ...BRAND, kolKlien: true };
    for (const [uid, may] of [[W, true], ["u-admin", true], ["u-smm", false], ["u-view", false], ["u-custom", false], ["u-klien", true], ["u-klien-tim", false], ["u-staff", false], ["u-editor", false], ["u-off", false], ["u-stranger", false]]) assert.equal(K.canApproveKol(shared, uid), may, uid);
    assert.equal(K.canApproveKol(BRAND, "u-klien"), false);
    for (const uid of ["u-staff", "u-editor", "u-klien-tim"]) assert.equal(K.canOpenKol(shared, uid), false, uid);
    assert.deepEqual([K.canOpenKol, K.canSeeKolPrices, K.canEditKol, K.canManageKol].map((f) => f(shared, "u-klien")), [true, false, false, false]);
    for (const off of [{ disabled: true }, { seatPaused: true }]) assert.equal(K.canOpenKol({ ...shared, members: { "u-klien": { ...MEMBERS["u-klien"], ...off } } }, "u-klien"), false);
    assert.equal(K.canOpenKol({ ...shared, ownerId: "u-owen" }, "u-klien"), false, "a customer's brand has no KOL");
    assert.equal(K.kolClients(BRAND).length, 1);
    assert.deepEqual(K.cleanKolOk({ ok: { a: null, b: { name: "B", at: 2 }, c: { name: "C", at: 9, klien: true }, d: 5 } }).map((x) => x.uid), ["c", "b"], "the client first; one taken back is none");
    for (const d of [undefined, {}, { ok: "x" }, { klien: { by: "x" } }]) assert.deepEqual(K.cleanKolOk(d), []);
  });

  test("the client sees the list without a price, says yes for themselves and changes nothing else", async () => {
    openTo();
    said({ [W]: { name: "Wepeka", at: 5 } });
    await open("u-klien");
    assert.equal(store.kolState("b1"), "ready");
    assert.equal(store.listKols("b1").length, 2);
    assert.equal(listens("kolPrices").length, 0);
    assert.equal(store.kolPriceOf("b1", "k1"), null);
    assert.ok(moreAppsFor("b1").includes(KOL_APP));
    __writes.length = 0;
    store.setKolOk("b1", "k1", true);
    store.setKolOk("b1", "k1", true);
    store.setKolOk("b1", "nobody", true);
    store.setKolStatus("b1", "k1", "batal");
    store.updateKol("b1", "k1", { note: "x" });
    store.setKolDemand("b1", "k1", "story", true);
    store.deleteKol("b1", "k1");
    store.setKolClient("b1", false);
    await flush();
    assert.deepEqual(ops().map((o) => o.path), ["brands/b1/kolOk/k1"]);
    assert.deepEqual(Object.keys(ops()[0].data.ok), ["u-klien"], "nobody else's yes is in the write");
    assert.deepEqual([who("k1"), kol("k1").okMine, kol("k1").ok[0].klien], [["u-klien", W], true, true]);
    store.setKolOk("b1", "k1", false);
    await flush();
    assert.deepEqual([who("k1"), kol("k1").okMine], [[W], false]);
  });

  for (const uid of [W, "u-admin"]) test(`${uid === W ? "the account" : "an admin"}: only their own, never the client's`, async () => {
    openTo();
    said({ "u-klien": { name: "Klien", at: 5, klien: true } });
    await open(uid);
    assert.equal(kol("k1").okMine, false);
    __writes.length = 0;
    store.setKolOk("b1", "k1", false);
    await flush();
    assert.equal(ops().length, 0, "nothing of theirs to take back");
    store.setKolOk("b1", "k1", true);
    store.setKolOk("b1", "k2", true);
    await flush();
    for (const o of ops()) assert.deepEqual(Object.keys(o.data.ok), [uid]);
    assert.ok(ops().every((o) => !("klien" in o.data.ok[uid])), "and it isn't the client's");
    assert.deepEqual([who("k1"), who("k2")], [["u-klien", uid], [uid]]);
    store.setKolOk("b1", "k1", false);
    await flush();
    assert.deepEqual(who("k1"), ["u-klien"]);
  });

  for (const uid of ["u-smm", "u-view", "u-custom"]) test(`${uid}: sees who said yes, says none`, async () => {
    said({ [W]: { name: "Wepeka", at: 5 } });
    await open(uid);
    assert.equal(kol("k1").ok[0].name, "Wepeka");
    __writes.length = 0;
    store.setKolOk("b1", "k1", true);
    await flush();
    assert.equal(ops().length, 0);
  });

  test("only the account opens the list to a client, and a KOL that goes takes its yeses along", async () => {
    await open("u-admin");
    __writes.length = 0;
    store.setKolClient("b1", true);
    await flush();
    assert.equal(ops().length, 0);
    await open(W);
    store.setKolClient("b1", true);
    await flush();
    assert.equal(__docs.get("brands/b1").kolKlien, true);
    store.setKolOk("b1", "k1", true);
    await flush();
    store.deleteKol("b1", "k1");
    await flush();
    assert.ok(!__docs.has("brands/b1/kolOk/k1") && !__docs.has("brands/b1/kol/k1"));
  });
});

describe("writes", () => {
  test("a team member without prices: status, demand, brief and note, nothing else", async () => {
    await open("u-smm");
    __writes.length = 0;
    store.setKolStatus("b1", "k1", "syuting");
    store.setKolStatus("b1", "k1", "ngawur");
    store.setKolDemand("b1", "k1", "story", true);
    store.setKolDemand("b1", "k1", "uang", true);
    store.updateKol("b1", "k1", { note: "Datang jam 10", name: "Diganti", reach: { tiktok: 5 }, tiktok: "lain", tiers: ["makro", "biasa"], wa: "0812-3456-789", msg: "Halo Siti", paket: "y1" });
    assert.equal(store.addKol("b1", { name: "Baru" }), null);
    store.deleteKol("b1", "k1");
    await flush();
    const w = ops();
    assert.equal(w.length, 3);
    for (const o of w) assert.equal(o.path, "brands/b1/kol/k1");
    const fields = new Set(w.flatMap((o) => Object.keys(o.data).map((k) => k.split(".")[0])));
    for (const f of fields) assert.ok([...K.KOL_TEAM_FIELDS, "updatedAt", "updatedBy"].includes(f), f);
    const d = __docs.get("brands/b1/kol/k1");
    assert.equal(d.name, "Siti");
    assert.ok(!("reach" in d) && !("tiktok" in d), "who they are is for whoever manages the list");
    assert.deepEqual([d.tiers, d.wa, d.msg], [["makro", "biasa"], "628123456789", "Halo Siti"]);
    assert.equal(d.status, "syuting");
    assert.deepEqual(d.demand, { reels: true, story: true }, "one demand at a time; the others stay");
    assert.equal(d.updatedBy, "u-smm");
  });

  test("a member who only looks changes nothing", async () => {
    await open("u-view");
    __writes.length = 0;
    store.setKolStatus("b1", "k1", "batal");
    store.setKolDemand("b1", "k1", "story", true);
    store.updateKol("b1", "k1", { note: "x", wa: "08123456789", msg: "x", tiers: ["makro"] });
    store.setKolBrandBrief("b1", { text: "x" });
    store.setKolPesan("b1", "x");
    await flush();
    assert.equal(ops().length, 0);
  });

  test("adding writes the KOL and its price apart, the money never on the KOL doc", async () => {
    await open("u-admin");
    __writes.length = 0;
    const id = store.addKol("b1", { name: " Aulia ", username: "https://www.instagram.com/Aulia.N/", tiktok: "https://www.tiktok.com/@Aulia.Nadya?lang=id", youtube: "@AuliaN", reach: { instagram: "7.800", tiktok: 330300, myspace: 9 }, wa: "+62 812 3456 789", tiers: ["makro", "biasa", "makro", "a/b"], status: "belum" }, { ask: "Rp 400.000", deal: "" });
    await flush();
    const kol = __docs.get(`brands/b1/kol/${id}`);
    const price = __docs.get(`brands/b1/kolPrices/${id}`);
    assert.equal(kol.username, "aulia.n");
    assert.deepEqual([kol.tiktok, kol.youtube, kol.wa], ["aulia.nadya", "AuliaN", "628123456789"]);
    assert.deepEqual(kol.reach, { instagram: 7800, tiktok: 330300 }, "a number per platform, and no platform we don't know");
    assert.deepEqual(kol.tiers, ["makro", "biasa"], "several groups, none twice");
    assert.equal(kol.ownerId, W, "stamped with the brand's owner");
    for (const k of ["ask", "deal", "paid"]) assert.ok(!(k in kol), k);
    assert.equal(price.ask, 400000);
    assert.equal(price.deal, null);
    assert.equal(ops().length, 2);
    store.deleteKol("b1", id);
    await flush();
    assert.ok(!__docs.has(`brands/b1/kol/${id}`) && !__docs.has(`brands/b1/kolPrices/${id}`), "both go together");
  });

  test("packages: names on the list, values with the money; a new one gets an id, one that's gone is no package", async () => {
    await open("u-admin");
    assert.deepEqual(store.kolPakets("b1").map((p) => [p.name, p.value]), [["Lifetime", 874000], ["1 tahun", null]]);
    __writes.length = 0;
    store.setKolPakets("b1", [{ id: "y1", name: "1 tahun", value: "499.000" }, { name: " 3 bulan ", value: "Rp 237.000" }, { name: "", value: "5" }]);
    await flush();
    assert.deepEqual(ops().map((o) => o.path).sort(), ["brands/b1/kol/_paket", "brands/b1/kolPrices/_paket"]);
    const names = __docs.get("brands/b1/kol/_paket");
    const worth = __docs.get("brands/b1/kolPrices/_paket");
    assert.deepEqual(names.items.map((p) => p.name), ["1 tahun", "3 bulan"]);
    assert.ok(names.items.every((p) => Object.keys(p).every((key) => ["id", "name"].includes(key))), "no value in the doc the whole team reads"); // by field: a random id can hold "237" by chance
    assert.deepEqual(worth.values, { y1: 499000, [names.items[1].id]: 237000 });
    assert.equal(names.ownerId, W);
    assert.equal(store.listKols("b1")[0].paket, "", "Lifetime is off the list");
    assert.deepEqual(store.listKols("b1").map((k) => k.name), ["Siti", "Karen"], "_brief and _paket are no KOLs");
  });

  test("categories: three to start with, renamed, described and added by whoever edits; gone means no category", async () => {
    await open("u-smm");
    assert.deepEqual(store.kolKategoris("b1").map((c) => c.id), ["makro", "mikro", "biasa"]);
    assert.ok(store.kolKategoris("b1").every((c) => c.name && c.desc));
    assert.ok(!__docs.has("brands/b1/kol/_kategori"), "nothing is written before somebody changes one");
    __writes.length = 0;
    store.saveKolKategori("b1", { id: "makro", name: "Artis", desc: "Yang terkenal", pic: "mahkota", color: "ungu" });
    const guru = store.saveKolKategori("b1", { name: " Guru ", desc: "", pic: "buku", color: "biru" });
    assert.equal(store.saveKolKategori("b1", { name: "  " }), null, "a name is needed");
    store.updateKol("b1", "k1", { tiers: [guru, "makro"] });
    await flush();
    assert.deepEqual(store.kolKategoris("b1").map((c) => c.name).filter((n) => ["Artis", "Guru"].includes(n)), ["Artis", "Guru"]);
    assert.equal(store.kolKategoris("b1").length, 4, "the others stay, the new one comes last");
    const saved = __docs.get("brands/b1/kol/_kategori");
    assert.deepEqual(Object.keys(saved).sort(), ["brandId", "items", "ownerId", "updatedAt", "updatedBy"]);
    assert.equal(saved.items[0].desc, "Yang terkenal");
    assert.deepEqual(store.listKols("b1").find((k) => k.id === "k1").tiers, [guru, "makro"]);
    assert.equal(store.listKols("b1").length, 2, "the categories aren't KOLs");
    store.deleteKolKategori("b1", guru);
    await flush();
    const k1 = store.listKols("b1").find((k) => k.id === "k1");
    assert.deepEqual([k1.name, k1.tiers], ["Siti", ["makro"]], "the KOL stays, in the one it has left");
    for (const { id } of store.kolKategoris("b1")) store.deleteKolKategori("b1", id);
    await flush();
    assert.deepEqual(store.kolKategoris("b1"), [], "none at all is a choice too");
  });

  test("categories: someone who only looks changes none, a client sees none", async () => {
    await open("u-view");
    __writes.length = 0;
    assert.equal(store.saveKolKategori("b1", { name: "Baru" }), null);
    store.deleteKolKategori("b1", "makro");
    await flush();
    assert.equal(ops().length, 0);
    assert.equal(store.kolKategoris("b1").length, 3);
    await open("u-klien");
    assert.deepEqual(store.kolKategoris("b1"), []);
  });

  test("the brief and the first message: whoever edits writes them, the whole team reads them, none is a KOL", async () => {
    await open("u-smm");
    __writes.length = 0;
    store.setKolBrandBrief("b1", { text: " Ceritain yang jujur. ", link: "docs.test/baru" });
    store.setKolPesan("b1", " Halo Kak [nama] ");
    await flush();
    assert.deepEqual(ops().map((o) => o.path).sort(), ["brands/b1/kol/_brief", "brands/b1/kol/_pesan"]);
    assert.deepEqual(store.kolBrandBrief("b1"), { text: "Ceritain yang jujur.", link: "https://docs.test/baru" });
    assert.equal(store.listKols("b1").length, 2);
    await open("u-view");
    assert.equal(store.kolPesan("b1"), "Halo Kak [nama]");
  });

  test("marking as paid leaves the deal alone", async () => {
    await open(W);
    __writes.length = 0;
    store.updateKolPrice("b1", "k2", { paid: true });
    await flush();
    assert.ok(!("deal" in ops()[0].data));
    assert.equal(__docs.get("brands/b1/kolPrices/k2").deal, 900000);
    assert.equal(store.kolPriceOf("b1", "k2").paid, true);
  });
});

describe("what people type", () => {
  test("Instagram: a name, an @name or a profile link", () => {
    for (const v of ["karentedjaa", "@karentedjaa", "https://www.instagram.com/karentedjaa/?hl=id", "instagram.com/KarenTedjaa"]) assert.equal(K.igUsername(v), "karentedjaa");
    for (const v of ["", "Karen Tedja", "https://www.instagram.com/p/Cabc/", "https://www.instagram.com/reel/Cabc/", '"><img>']) assert.equal(K.igUsername(v), "");
  });
  test("a KOL from before 2 January keeps its group and its number, on the platform it was read", () => {
    const old = K.cleanKol({ name: "Randy", username: "chinese_server", followers: 330300, followersOn: "tiktok", tier: "makro" });
    assert.deepEqual([old.tiers, old.reach, old.followers, K.topFollowers(old)], [["makro"], { tiktok: 330300 }, null, 330300]);
    const unsaid = K.cleanKol({ followers: 1200 });
    assert.deepEqual([unsaid.reach, unsaid.followers, K.topFollowers(unsaid)], [{}, 1200, 1200], "nobody said where: still shown");
    const cleared = K.cleanKol({ followers: 330300, followersOn: "tiktok", tier: "makro", reach: {}, tiers: [] });
    assert.deepEqual([cleared.reach, cleared.followers, cleared.tiers, K.topFollowers(cleared)], [{}, null, [], null], "emptied since: the old ones don't come back");
  });
  test("TikTok and YouTube: a name, an @name or a profile link, and the link back", () => {
    for (const v of ["karen_tedja", "@Karen_Tedja", "https://www.tiktok.com/@karen_tedja?is_from=x", "tiktok.com/@karen_tedja/video/7"]) assert.equal(K.tiktokUsername(v), "karen_tedja", v);
    for (const v of ["", "Karen Tedja", "https://vt.tiktok.com/ZS1/", "https://www.tiktok.com/", '"><img>']) assert.equal(K.tiktokUsername(v), "", v);
    for (const v of ["NicoAndrean", "@NicoAndrean", "https://www.youtube.com/@NicoAndrean/videos", "youtube.com/c/NicoAndrean"]) assert.equal(K.youtubeName(v), "NicoAndrean", v);
    for (const v of ["", "Nico Andrean", "https://youtu.be/abc", "https://www.youtube.com/watch?v=abc"]) assert.equal(K.youtubeName(v), "", v);
    assert.equal(K.profileLink("tiktok", "karen_tedja"), "https://www.tiktok.com/@karen_tedja");
    assert.equal(K.profileLink("youtube", "NicoAndrean"), "https://www.youtube.com/@NicoAndrean");
    assert.equal(K.profileLink("youtube", K.youtubeName("https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv")), "https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv");
    assert.match(K.profileLink("instagram", "karentedjaa"), /instagram\.com\/karentedjaa$/);
    assert.equal(K.profileLink("tiktok", ""), "");
  });
  test("followers: typed the way a profile says them, shown short and never more than there are", () => {
    for (const [v, n] of [["330K", 330000], ["14,5K", 14500], ["14.5k", 14500], ["7,6 jt", 7600000], ["7.6M", 7600000], ["12 rb", 12000], ["14.500", 14500], ["848", 848], ["", null]]) assert.equal(K.followerNumber(v), n, v);
    for (const [n, want] of [[330300, [330, "k"]], [7600000, [7.6, "jt"]], [14500, [14.5, "k"]], [1638, [1.6, "k"]], [99999, [99.9, "k"]], [999999, [999, "k"]], [848, [848, ""]], [0, [0, ""]], [2000, [2, "k"]], [4100, [4.1, "k"]]]) assert.deepEqual(K.shortCount(n), want, String(n));
  });
  test("a WhatsApp number, however it's written", () => {
    for (const v of ["0812-3456-7890", "+62 812 3456 7890", "81234567890", "+62 0812 3456 7890", "6281234567890", "https://wa.me/6281234567890?text=halo 3", "https://api.whatsapp.com/send?phone=6281234567890&text=x"]) assert.equal(K.waNumber(v), "6281234567890", v);
    assert.equal(K.waNumber("+86 138 1234 5678"), "8613812345678", "a number in China stays one");
    assert.equal(K.waNumber("+81 90 1234 5678"), "819012345678");
    for (const v of ["", "0812", "belum ada", "0".repeat(12), "1".repeat(20)]) assert.equal(K.waNumber(v), "", v);
  });
  test("the first message: filled in per KOL, and what's missing stays to be seen", () => {
    const words = K.fillPesan("Halo Kak [nama], dapat [barter], minta [MINTA]. [kalimat pembuka]", { nama: "Randy", barter: "", minta: "1 video TikTok" });
    assert.equal(words, "Halo Kak Randy, dapat [barter], minta 1 video TikTok. [kalimat pembuka]");
    assert.deepEqual(K.openSlots(words), ["[barter]", "[kalimat pembuka]"]);
    assert.deepEqual(K.openSlots("Halo Kak Randy"), []);
    for (const [name, call] of [["Randy Chinese_Server", "Randy"], ["Marcellino CW (Cliffton Wijaya)", "Marcellino"], ["Yu Yong Chia", "Yu Yong Chia"], ["Iza", "Iza"], [" Isabelle  C. ", "Isabelle"]]) assert.equal(K.callName(name), call);
    for (const lang of ["en", "id"]) for (const slot of K.KOL_SLOTS) assert.ok(TEXTS["kol.pesan.default"][lang].includes(`[${slot}]`), `${lang} ${slot}`);
    const link = K.waLink("628123456789", "Halo Kak & teman\n100%");
    assert.equal(new URL(link).searchParams.get("text"), "Halo Kak & teman\n100%");
    assert.equal(K.dmLink("chinese_server"), "https://ig.me/m/chinese_server");
  });
  test("a brief link opens the web and nothing else", () => {
    assert.equal(K.briefLink("docs.google.com/document/d/1"), "https://docs.google.com/document/d/1");
    for (const v of ["javascript:alert(1)", "data:text/html,x", "belum ada", ""]) assert.equal(K.briefLink(v), "");
  });
  test("nothing typed is unknown, not zero", () => {
    assert.equal(K.wholeNumber(""), null);
    assert.equal(K.wholeNumber("0"), 0);
    assert.equal(K.wholeNumber("Rp 1.250.000"), 1250000);
  });
  test("a group is the one somebody picked; the followers only propose one", () => {
    for (const [followers, tier] of [[0, "biasa"], [9999, "biasa"], [10000, "mikro"], [99999, "mikro"], [100000, "makro"], [5e6, "makro"], [null, ""], [undefined, ""]]) assert.equal(K.tierFor(followers), tier, String(followers));
    assert.deepEqual(K.cleanKol({ reach: { tiktok: 250000 } }).tiers, []);
    assert.deepEqual(K.cleanKol({ tier: "a/b", paket: "a/b" }).tiers, []);
    assert.equal(K.cleanKol({ paket: "a/b" }).paket, "");
  });
  test("groups in the brand's order, empty ones on request, and the three filters together", () => {
    const kats = K.cleanKategoris([{ id: "guru", name: "Guru" }, { id: "makro", name: "Artis" }, { id: "kosong", name: "Kosong" }]);
    const list = [
      { id: "a", tiers: ["guru", "makro"], status: "belum", paket: "life" },
      { id: "b", tiers: ["makro"], status: "nego", paket: "" },
      { id: "c", tiers: [], status: "belum", paket: "life" },
      { id: "d", tiers: ["guru"], status: "belum", paket: "y1" },
    ];
    const cut = (l, o) => K.groupKols(l, kats, o).map((g) => [g.kat?.name ?? g.kat?.id ?? null, g.kols.map((k) => k.id).join()]);
    assert.deepEqual(cut(list), [["Guru", "a,d"], ["Artis", "a,b"], ["none", "c"]], "a is in both of its groups");
    assert.deepEqual(cut(list, { empty: true }), [["Guru", "a,d"], ["Artis", "a,b"], ["Kosong", ""], ["none", "c"]]);
    assert.deepEqual(cut([list[2]]), [[null, "c"]], "nobody has a group yet: just the list");
    assert.deepEqual(cut([list[2]], { empty: true }).map(([name]) => name), [null, "Guru", "Artis", "Kosong"], "the people come first");
    const ids = (f) => K.filterKols(list, f).map((k) => k.id);
    assert.deepEqual(ids({}), ["a", "b", "c", "d"]);
    assert.deepEqual(ids({ status: "belum", paket: "life" }), ["a", "c"]);
    assert.deepEqual(ids({ status: "belum", paket: "life", tier: "guru" }), ["a"]);
    assert.deepEqual(ids({ tier: "makro" }), ["a", "b"]);
    assert.deepEqual(ids({ tier: "none" }), ["c"]);
    assert.deepEqual(ids({ paket: "none" }), ["b"]);
  });
  test("search: every word somewhere in the name or the username, however it's typed", () => {
    const list = [{ id: "a", name: "Mike Go", username: "hungrymikego", status: "belum" }, { id: "b", name: "Renée Lim", username: "", status: "nego" }, { id: "c", name: "Nico Andrean", username: "nicoandreann", status: "belum" }];
    const ids = (q, more = {}) => K.filterKols(list, { q, ...more }).map((k) => k.id).join();
    assert.equal(ids(""), "a,b,c");
    assert.equal(ids("   "), "a,b,c");
    assert.equal(ids("MIKE"), "a");
    assert.equal(ids("renee"), "b");
    assert.equal(ids("andrean nico"), "c", "in any order");
    assert.equal(ids("@hungry"), "a", "a username, with its @");
    assert.equal(ids("ni", { status: "nego" }), "", "together with the other filters");
    assert.equal(ids("(.*"), "", "not a pattern");
  });
  test("a posted video's link: that platform's, a post and not a profile, out of whatever was pasted", () => {
    const good = [
      ["tiktok", "https://www.tiktok.com/@mike/video/73?is_from_webapp=1"], ["tiktok", "https://vt.tiktok.com/ZS123abc/"], ["instagram", "https://www.instagram.com/reel/DAbc/?igsh=x"], ["instagram", "https://www.instagram.com/mike/p/DAbc/"],
      ["threads", "https://www.threads.net/@mike/post/DAbc"], ["threads", "https://www.threads.com/@mike/post/DAbc"],
    ];
    for (const [on, link] of good) assert.equal(K.postLink(on, link), link, link);
    assert.equal(K.postLink("instagram", "instagram.com/reel/DAbc/"), "https://instagram.com/reel/DAbc/");
    assert.equal(K.postLink("tiktok", "http://vt.tiktok.com/ZS1/"), "https://vt.tiktok.com/ZS1/");
    assert.equal(K.postLink("tiktok", "Lihat video Mike! https://vt.tiktok.com/ZS1/ bagus"), "https://vt.tiktok.com/ZS1/");
    const wrong = [["tiktok", "https://www.instagram.com/reel/DAbc/"], ["tiktok", "https://www.tiktok.com/@mike"], ["instagram", "https://www.instagram.com/mike/"], ["threads", "https://www.threads.net/@mike"], ["tiktok", "https://tiktok.com.jahat.test/a/b"], ["tiktok", "https://jahattiktok.com/a/b"],
      ["tiktok", "javascript:alert(1)//tiktok.com/a/b"], ["tiktok", "sudah"], ["tiktok", ""], ["tiktok", null], ["youtube", "https://youtube.com/watch/x"], ["tiktok", `https://www.tiktok.com/@m/video/${"1".repeat(500)}`]];
    for (const [on, link] of wrong) assert.equal(K.postLink(on, link), "", String(link).slice(0, 60));
    assert.deepEqual(K.cleanKol({ links: { tiktok: "https://vt.tiktok.com/ZS1/", instagram: "x", youtube: "https://vt.tiktok.com/ZS1/" } }).links, { tiktok: "https://vt.tiktok.com/ZS1/" });
    assert.deepEqual(K.cleanKol({}).links, {});
  });
  test("categories: a name is enough, a look of its own, and as many as someone likes", () => {
    const list = [];
    for (let i = 0; i < 40; i++) list.push({ id: `k${i}`, name: `Kategori ${i}`, ...K.nextKategoriLook(list) });
    const clean = K.cleanKategoris(list);
    assert.equal(clean.length, 40);
    assert.equal(new Set(clean.slice(0, 8).map((c) => c.color)).size, 8, "no colour twice before all are used");
    assert.equal(new Set(clean.slice(0, 12).map((c) => c.pic)).size, 12);
    const [c] = K.cleanKategoris([{ id: "x", name: "N".repeat(90), desc: "D".repeat(400), pic: "<b>", color: "red" }, { id: "x", name: "dobel" }, { id: "y", name: " " }, { id: "a/b", name: "C" }, null]);
    assert.deepEqual([c.name.length, c.desc.length, K.KOL_PICS.includes(c.pic), K.KOL_COLORS.includes(c.color)], [40, 100, true, true]);
    assert.deepEqual(K.cleanKategoris(undefined), []);
  });
  test("packages: no doubles, no empty ones, twelve at most; an empty value is unknown", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ id: `p${i}`, name: `Paket ${i}` }));
    assert.equal(K.cleanPakets(many).length, K.KOL_PAKET_MAX);
    assert.deepEqual(K.cleanPakets([{ id: "a", name: "A" }, { id: "a", name: "B" }, { id: "b", name: " " }, { id: "x/y", name: "C" }, null]), [{ id: "a", name: "A" }]);
    assert.deepEqual(K.cleanPakets(undefined), []);
    assert.deepEqual(K.cleanPaketValues([{ id: "a" }, { id: "b" }], { a: "Rp 5.000", b: "", c: 9 }), { a: 5000 });
  });
  test("the line on top: confirmed counts shooting and live; a cancelled deal isn't spent; no prices, no money", () => {
    const list = ["belum", "nego", "confirm", "syuting", "tayang", "batal"].map((status, i) => ({ id: `k${i}`, status }));
    const prices = { k2: { deal: 100, paid: true }, k3: { deal: 200, paid: false }, k4: { deal: null, paid: false }, k5: { deal: 999, paid: true } };
    assert.deepEqual(K.kolSummary(list, (id) => prices[id]), { total: 6, contacted: 5, confirmed: 3, live: 1, deal: 300, dealCount: 2, paid: 100 });
    assert.deepEqual(K.kolSummary(list), { total: 6, contacted: 5, confirmed: 3, live: 1 });
    assert.deepEqual(["", "belum", "dihubungi", "batal"].map(K.kolContacted), [false, false, true, true]);
  });
});

describe("where it shows", () => {
  test("not one of the brand's apps, so no customer screen lists it", () => {
    assert.ok(!APPS.some((a) => a.key === "kol"));
    assert.equal(KOL_APP.tab, false);
    assert.equal(KOL_APP.path("b1"), "#/brand/b1/kol");
    assert.equal(appByKey("kol"), null);
  });
  test("More: Board and KOL for Wepeka's team, and Board by itself for everyone else", () => {
    assert.deepEqual(moreApps({ board: true, kol: true }).map((a) => a.key), ["papan", "kol"]);
    assert.deepEqual(moreApps({ board: true, kol: false }).map((a) => a.key), ["papan"]);
    assert.deepEqual(moreApps({ board: false, kol: true }).map((a) => a.key), ["kol"]);
    assert.deepEqual(MORE.matches, ["papan", "kol"], "lit on both pages");
  });
  // The tab row a person gets, as [key, tag] per tab (top row; the phone's bar is the same HTML).
  const row = (active) => [...shellHTML({ brandId: "b1", active }).split("</nav>")[0].matchAll(/<(a|button)[^>]*class="tab ([^"]*)"[^>]*data-tab-key="([^"]+)"/g)].map((m) => `${m[3]}:${m[1]}${m[2].includes("active") ? "*" : ""}`);
  for (const uid of [W, "u-admin", "u-smm", "u-view"]) test(`${uid === W ? "the account" : uid}: More where Board was, opening Board and KOL`, async () => {
    await open(uid);
    const tabs = row("kol");
    assert.equal(tabs.at(-1), "more:button*");
    assert.ok(!tabs.some((x) => x.startsWith("papan") || x.startsWith("kol")));
    assert.equal(row("papan").at(-1), "more:button*");
    assert.equal(row("home").at(-1), "more:button");
    const html = moreMenuHTML("b1");
    assert.match(html, /href="#\/brand\/b1\/papan"/);
    assert.match(html, /href="#\/brand\/b1\/kol"/);
  });
  for (const uid of ["u-staff", "u-editor", "u-klien"]) test(`${uid}: Board stays a link, and no word of KOL`, async () => {
    await open(uid);
    const tabs = row("papan");
    assert.equal(tabs.at(-1), "papan:a*");
    assert.ok(!moreAppsFor("b1").includes(KOL_APP));
    assert.ok(!/data-more|\/kol"/.test(shellHTML({ brandId: "b1", active: "home" })));
  });
  test("the page is about one brand: no way to another brand's list on it", () => {
    const view = readFileSync(new URL("../js/views/kol.js", import.meta.url), "utf8");
    assert.ok(!/listBrands|listKolBrands|kol-tabs/.test(view));
  });
  test("main.js asks before it opens the page", () => {
    const main = readFileSync(new URL("../js/main.js", import.meta.url), "utf8");
    assert.match(main, /route\.view === "kol" && !kolAccess\(route\.brandId\)\.open/);
  });
  test("every text in both languages, and a word for every status and demand", () => {
    for (const [key, v] of Object.entries(TEXTS)) assert.ok(v.en && v.id, key);
    for (const s of K.KOL_STATUSES) assert.ok(TEXTS[`kol.status.${s}`], s);
    for (const d of K.KOL_DEMANDS) assert.ok(TEXTS[`kol.demand.${d}`] && TEXTS[`kol.say.${d}`], d);
    for (const x of [...K.KOL_TIERS, "none"]) assert.ok(TEXTS[`kol.tier.${x}`] && TEXTS[`kol.tier.${x}.sub`], x);
    for (const x of K.KOL_PICS) assert.ok(TEXTS[`kol.pic.${x}`], x);
    for (const x of K.KOL_COLORS) assert.ok(TEXTS[`kol.color.${x}`], x);
  });
  test("a picture for every group, an icon for everything we ask for", () => {
    for (const d of K.KOL_DEMANDS) assert.match(kolDemandIcon(d), /<svg/, d);
    for (const x of K.KOL_FOLLOWERS_ON) assert.ok(/<svg/.test(kolPlatformIcon(x)) && TEXTS[`kol.on.${x}`], x);
    const pics = [...K.KOL_PICS, "none"].map((x) => kolPic(x));
    assert.equal(new Set(pics).size, pics.length);
    const looks = [...K.KOL_COLORS, "none"].map(kolLook);
    assert.equal(new Set(looks).size, looks.length);
    const css = readFileSync(new URL("../css/campaign.css", import.meta.url), "utf8");
    for (const s of K.KOL_STATUSES.slice(1)) assert.ok(css.includes(`.kol-card.st-${s}{ --s:`) && css.includes(`.kol-filter .is-${s}{`), `${s} has its colour`);
  });
  test("calm: no big pictures, and nothing on the page moves by itself or with the scroll", () => {
    const css = readFileSync(new URL("../css/campaign.css", import.meta.url), "utf8");
    const kol = css.slice(css.indexOf("/* ---------- KOL"), css.indexOf("/* ---------- More"));
    assert.match(kol, /@media \(prefers-reduced-motion: reduce\)\{\s*\.kol \*\{ animation:none !important; \}/);
    assert.ok(!/animation-timeline|infinite/.test(kol));
    const view = readFileSync(new URL("../js/views/kol.js", import.meta.url), "utf8");
    assert.equal(view.match(/class="kol-pic"/g).length, 5, "the icon row (everybody, a group, no group), the icons to choose from and the groups in the form");
  });
  test("the store's brand purge takes KOL along on Wepeka's account only", () => {
    const src = readFileSync(new URL("../js/store.js", import.meta.url), "utf8");
    assert.match(src, /BRAND_SUBCOLLECTIONS = \["assets", "sales", "kol", "kolPrices", "kolOk"\]/);
    assert.match(src, /BRAND_SUBCOLLECTIONS\.filter\(\(x\) => isAdmin\(ownerUid\) \|\| !WEPEKA_SUBCOLLECTIONS\.includes\(x\)\)/);
  });
});

// The text of the rules (what they DO is tests/rules/kol-rules.test.mjs, on
// the emulator): the two doors stay apart and in step with js/kol.js.
describe("firestore.rules", () => {
  const rules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
  const fn = (name) => rules.slice(rules.indexOf(`function ${name}(`)).split("\n    }")[0];
  const block = (path) => rules.slice(rules.indexOf(`match /brands/{brandId}/${path} {`)).split("\n    }")[0];
  const level = fn("kolLevel"), writes = fn("kolWrites"), prices = fn("kolPriceWrites"), shape = fn("kolShape");

  test("who opens it: Wepeka's brands, its account, its marked team, and a client the account opened it to", () => {
    assert.ok(level.includes(`b.ownerId != '${W}' ? 0`), "a customer's brand stops first");
    assert.match(level, /me\.get\('disabled', false\) == true \|\| me\.get\('seatPaused', false\) == true \? 0/);
    assert.match(level, /me\.get\('klien', false\) == true \? \(me\.get\('tim', false\) != true && b\.get\('kolKlien', false\) == true \? -1 : 0\)\s*: me\.get\('tim', false\) != true \? 0/);
    assert.match(rules.slice(rules.indexOf("function ownerOnlyKeys()")).split("}")[0], /'kolKlien'/, "only the account opens it to a client");
    assert.match(level, /get\('preset', ''\) == 'admin' && me\.get\('custom', false\) != true \? 3/);
    assert.match(level, /can\(b, 'create', 'edit'\) \? 2 : 1;/);
  });
  test("the money: the top level only, on every way in", () => {
    const at = block("kolPrices/{kolId}");
    assert.match(at, /allow read: [^;]*kolLevel\(brandAt\(brandId\)\) == 3 /);
    assert.match(at, /allow create, update: if request\.auth != null && kolPriceWrites\(brandId, kolId\);/);
    assert.match(at, /allow delete: if request\.auth != null && kolDeletes\(brandId\);/);
    assert.match(prices, /return kolLevel\(b\) == 3 && kolStamped\(brandId, b\) && \(/);
    assert.match(fn("kolDeletes"), /kolLevel\(brandAt\(brandId\)\) == 3 && \(resource == null \|\| ownerActive/);
    assert.ok(!/>=/.test(at + prices.replace(/size\(\) <= \d+/g, "")));
  });
  test("the same words and fields as the app", () => {
    for (const w of [...K.KOL_STATUSES, ...K.KOL_DEMANDS, ...K.KOL_FOLLOWERS_ON, ...K.KOL_POSTED_ON]) assert.ok(shape.includes(`'${w}'`), w);
    for (const f of Object.keys(K.cleanKol())) assert.ok(shape.includes(`'${f}'`), `the rules let the app's own field through: ${f}`);
    for (const money of ["'ask'", "'deal'", "'paid'", "'values'"]) assert.ok(!(shape + writes).includes(money), `${money} can't be stored where the team reads`);
    for (const b of [writes, prices]) assert.ok(b.includes(`kolId == '${K.KOL_PAKET_DOC}' ?`) && b.includes(`size() <= ${K.KOL_PAKET_MAX}`));
    assert.ok(writes.includes(`kolId == '${K.KOL_KATEGORI_DOC}' ?`) && writes.includes(`size() <= ${K.KOL_KATEGORI_MAX}`) && writes.includes(`kolId == '${K.KOL_BRIEF_DOC}' ?`) && writes.includes(`kolId == '${K.KOL_PESAN_DOC}' ?`));
    assert.ok(writes.includes(`kolText(d, 'text', ${K.KOL_BRIEF_MAX})`) && writes.includes(`kolText(d, 'text', ${K.KOL_PESAN_MAX})`) && shape.includes(`kolText(d, 'msg', ${K.KOL_PESAN_MAX})`) && shape.includes(`size() <= ${K.KOL_TIERS_MAX}`));
    // Editing content starts at 2; the packages, a new KOL and who they are at 3.
    assert.match(writes, /return level >= 2 && kolStamped\(brandId, b\)/);
    assert.match(writes, /'_paket' \? level == 3 &&/);
    const team = writes.slice(writes.indexOf("(level == 3 || (resource != null && d.diff(resource.data).affectedKeys()"));
    assert.deepEqual([...team.match(/hasOnly\(\[(.*?)\]/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]).sort(), [...K.KOL_TEAM_FIELDS, "tier", "updatedAt", "updatedBy"].sort(), "tier: a page opened before 2 January still saves");
  });
  test("a client's presets are still the ones without Tim Wepeka", () => {
    assert.ok(PRESETS.admin && PRESETS.klien, "preset names the rules rely on");
  });
});
