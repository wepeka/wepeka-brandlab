// KOL in firestore.rules (js/kol.js), against the LOCAL emulator like
// firestore-rules.test.mjs (`npm run test:rules`).
// Brand w1 is Wepeka's: nave = Tim Wepeka, Admin; steffi = Tim Wepeka, SMM;
// rara = Tim Wepeka, only looks; staff = the client's own Admin; klien = the
// client. Brand c1 is a customer's.
import { test, describe, before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import { initializeTestEnvironment, assertFails, assertSucceeds } from "@firebase/rules-unit-testing";
import { doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, collection, query, where, getDocs, setLogLevel } from "firebase/firestore";

const W = "iSwfTtIQm6VkYoHFbI6wl7BzBF53";
let env;
before(async () => {
  setLogLevel("silent");
  env = await initializeTestEnvironment({
    projectId: "demo-brandlab",
    firestore: { rules: readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8"), host: "127.0.0.1", port: 8080 },
  });
});
after(async () => { await env?.cleanup(); });

const looks = { brand: ["view"], goals: ["view"], create: ["view"], video: ["view"], report: ["view"], board: ["view"] };
const works = { ...looks, create: ["view", "edit"] };
const everything = { ...works, sales: ["view", "edit"] };
const members = {
  nave: { role: "editor", preset: "admin", p: everything, tim: true },
  steffi: { role: "editor", preset: "smm", p: works, tim: true },
  rara: { role: "viewer", preset: "viewer", p: looks, tim: true },
  custom: { role: "editor", preset: "admin", p: works, custom: true, tim: true },
  paused: { role: "editor", preset: "admin", p: everything, tim: true, seatPaused: true },
  off: { role: "editor", preset: "admin", p: everything, tim: true, disabled: true },
  staff: { role: "editor", preset: "admin", p: everything },
  klien: { role: "viewer", preset: "klien", p: looks, klien: true },
};
const kol = (by, x = {}) => ({ ownerId: W, brandId: "w1", name: "Siti", username: "siti", followers: null, status: "belum", demand: {}, brief: "", note: "", createdAt: 1, updatedAt: 1, updatedBy: by, ...x });
const price = (by, x = {}) => ({ ownerId: W, brandId: "w1", ask: null, deal: 350000, paid: false, note: "", updatedAt: 1, updatedBy: by, ...x });
const names = (by, x = {}) => ({ ownerId: W, brandId: "w1", items: [{ id: "life", name: "Lifetime" }], updatedAt: 1, updatedBy: by, ...x });
const worth = (by, x = {}) => ({ ownerId: W, brandId: "w1", values: { life: 874000 }, updatedAt: 1, updatedBy: by, ...x });
const as = (uid) => env.authenticatedContext(uid).firestore();

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const uid of [W, "owen"]) await setDoc(doc(db, `accounts/${uid}`), { status: "active", plan: "lifetime" });
    await setDoc(doc(db, "brands/w1"), { id: "w1", ownerId: W, name: "Pinter", memberIds: Object.keys(members), members });
    await setDoc(doc(db, "brands/c1"), { id: "c1", ownerId: "owen", name: "Kopi", memberIds: ["nave"], members: { nave: members.nave } });
    await setDoc(doc(db, "brands/w1/kol/k1"), kol(W));
    await setDoc(doc(db, "brands/w1/kol/_brief"), { ownerId: W, brandId: "w1", brief: "https://docs.test/a", updatedAt: 1, updatedBy: W });
    await setDoc(doc(db, "brands/w1/kolPrices/k1"), price(W));
    await setDoc(doc(db, "brands/w1/kol/_paket"), names(W));
    await setDoc(doc(db, "brands/w1/kolPrices/_paket"), worth(W));
  });
});
const list = (uid, sub) => getDocs(query(collection(as(uid), `brands/w1/${sub}`), where("ownerId", "==", W)));

describe("reading", () => {
  test("the list: the account and all of Tim Wepeka", async () => {
    for (const uid of [W, "nave", "steffi", "rara", "custom"]) await assertSucceeds(list(uid, "kol"));
  });
  test("the prices: the account and Tim Wepeka's Admin only", async () => {
    for (const uid of [W, "nave"]) await assertSucceeds(list(uid, "kolPrices"));
    for (const uid of ["steffi", "rara", "custom"]) {
      await assertFails(list(uid, "kolPrices"));
      await assertFails(getDoc(doc(as(uid), "brands/w1/kolPrices/k1")));
    }
  });
  test("a client, a client's own Admin, a paused or switched-off member, a stranger: nothing", async () => {
    for (const uid of ["klien", "staff", "paused", "off", "zed"]) for (const sub of ["kol", "kolPrices"]) {
      await assertFails(list(uid, sub));
      await assertFails(getDoc(doc(as(uid), `brands/w1/${sub}/k1`)));
    }
    await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), "brands/w1/kol/k1")));
  });
});

// Two yeses per KOL (owner, 2027-01-02): brands/{id}/kolOk/{kolId}.
describe("approval", () => {
  const yes = (uid, x = {}) => ({ by: uid, name: uid, at: 5, ...x });
  const tick = (uid, side, value, id = "k1") => setDoc(doc(as(uid), `brands/w1/kolOk/${id}`), { [side]: value, ownerId: W, brandId: "w1", updatedAt: 5, updatedBy: uid }, { merge: true });
  const openTo = () => updateDoc(doc(as(W), "brands/w1"), { kolKlien: true });

  test("only the account opens the list to the client", async () => {
    for (const uid of ["nave", "staff", "klien"]) await assertFails(updateDoc(doc(as(uid), "brands/w1"), { kolKlien: true }));
    await assertFails(list("klien", "kol"));
    await assertFails(tick("klien", "klien", yes("klien")));
    await assertSucceeds(openTo());
    for (const sub of ["kol", "kolOk"]) await assertSucceeds(list("klien", sub));
    await assertFails(list("klien", "kolPrices"));
    await assertFails(getDoc(doc(as("klien"), "brands/w1/kolPrices/k1")));
    for (const uid of ["staff", "paused", "off", "zed"]) for (const sub of ["kol", "kolOk", "kolPrices"]) await assertFails(list(uid, sub));
  });
  test("each ticks their own, signed with their own name", async () => {
    await openTo();
    await assertSucceeds(tick("klien", "klien", yes("klien")));
    await assertSucceeds(tick("klien", "klien", null));
    await assertSucceeds(tick("klien", "klien", yes("klien")));
    await assertFails(tick("klien", "wepeka", yes("klien")));
    for (const uid of [W, "nave"]) {
      await assertSucceeds(tick(uid, "wepeka", yes(uid)));
      await assertSucceeds(tick(uid, "wepeka", null));
      await assertSucceeds(tick(uid, "wepeka", yes(uid)));
      await assertFails(tick("klien", "wepeka", null));
      await assertFails(tick(uid, "klien", null));
      await assertFails(tick(uid, "klien", yes(uid)));
    }
    for (const uid of ["steffi", "rara", "custom", "staff", "paused", "off", "zed"]) for (const side of ["klien", "wepeka"]) await assertFails(tick(uid, side, yes(uid)));
  });
  test("an admin notes a client's yes and takes that note back; the client may too", async () => {
    await assertSucceeds(tick("nave", "klien", yes("nave")));
    await assertSucceeds(tick(W, "klien", null));
    await assertSucceeds(tick(W, "klien", yes(W)));
    await openTo();
    await assertSucceeds(tick("klien", "klien", null));
  });
  test("nothing else on it: no other field, no one else's name, no KOL that isn't there", async () => {
    await openTo();
    for (const bad of [yes(W), yes("klien", { name: 5 }), yes("klien", { name: "x".repeat(121) }), yes("klien", { at: "x" }), yes("klien", { deal: 1 }), true, "ya"]) await assertFails(tick("klien", "klien", bad));
    await assertFails(tick("klien", "klien", yes("klien"), "k77"));
    await assertFails(setDoc(doc(as("klien"), "brands/w1/kolOk/k1"), { klien: yes("klien"), note: "x", ownerId: W, brandId: "w1", updatedAt: 5, updatedBy: "klien" }));
    await assertFails(setDoc(doc(as("klien"), "brands/w1/kolOk/k1"), { klien: yes("klien"), ownerId: "klien", brandId: "w1", updatedAt: 5, updatedBy: "klien" }));
  });
  test("with the list open a client still changes nothing on it", async () => {
    await openTo();
    await assertFails(updateDoc(doc(as("klien"), "brands/w1/kol/k1"), { status: "batal", updatedAt: 2, updatedBy: "klien" }));
    await assertFails(setDoc(doc(as("klien"), "brands/w1/kol/k9"), kol("klien")));
    for (const id of ["_brief", "_pesan"]) await assertFails(setDoc(doc(as("klien"), `brands/w1/kol/${id}`), { ...(id === "_brief" ? { brief: "" } : { text: "x" }), ownerId: W, brandId: "w1", updatedAt: 2, updatedBy: "klien" }));
    await assertFails(setDoc(doc(as("klien"), "brands/w1/kolPrices/k1"), price("klien")));
    for (const sub of ["kol", "kolPrices", "kolOk"]) await assertFails(deleteDoc(doc(as("klien"), `brands/w1/${sub}/k1`)));
  });
  test("a KOL goes with its price and its yeses, also when nobody ticked", async () => {
    await tick(W, "wepeka", yes(W));
    const db = as("nave"), gone = writeBatch(db);
    for (const sub of ["kol", "kolPrices", "kolOk"]) gone.delete(doc(db, `brands/w1/${sub}/k1`));
    await assertSucceeds(gone.commit());
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), "brands/w1/kol/k5"), kol(W)); });
    const again = writeBatch(db);
    for (const sub of ["kol", "kolPrices", "kolOk"]) again.delete(doc(db, `brands/w1/${sub}/k5`));
    await assertSucceeds(again.commit());
  });
});

describe("writing", () => {
  test("an Admin adds a KOL with its price, changes both and deletes both", async () => {
    for (const uid of [W, "nave"]) {
      const db = as(uid);
      const add = writeBatch(db);
      add.set(doc(db, `brands/w1/kol/new-${uid}`), kol(uid));
      add.set(doc(db, `brands/w1/kolPrices/new-${uid}`), price(uid));
      await assertSucceeds(add.commit());
      await assertSucceeds(updateDoc(doc(db, `brands/w1/kol/new-${uid}`), { name: "Aulia", followers: 7800, followersOn: "tiktok", updatedAt: 2, updatedBy: uid }));
      await assertSucceeds(setDoc(doc(db, `brands/w1/kolPrices/new-${uid}`), { paid: true, ownerId: W, brandId: "w1", updatedAt: 2, updatedBy: uid }, { merge: true }));
      const gone = writeBatch(db);
      gone.delete(doc(db, `brands/w1/kol/new-${uid}`));
      gone.delete(doc(db, `brands/w1/kolPrices/new-${uid}`));
      await assertSucceeds(gone.commit());
    }
  });
  test("a team member who edits content: status, demand, brief, note and the brand's brief, not who or how much", async () => {
    const db = as("steffi");
    const mine = { updatedAt: 2, updatedBy: "steffi" };
    await assertSucceeds(updateDoc(doc(db, "brands/w1/kol/k1"), { status: "confirm", ...mine }));
    await assertSucceeds(updateDoc(doc(db, "brands/w1/kol/k1"), { "demand.reels": true, ...mine }));
    await assertSucceeds(updateDoc(doc(db, "brands/w1/kol/k1"), { brief: "https://docs.test/b", note: "jam 10", ...mine }));
    await assertSucceeds(setDoc(doc(db, "brands/w1/kol/_brief"), { brief: "https://docs.test/c", ownerId: W, brandId: "w1", ...mine }, { merge: true }));
    await assertSucceeds(updateDoc(doc(db, "brands/w1/kol/k1"), { tiers: ["guru", "makro"], wa: "628123456789", msg: "Halo", ...mine }));
    await assertSucceeds(setDoc(doc(db, "brands/w1/kol/_brief"), { brief: "", text: "Ceritain yang jujur.", ownerId: W, brandId: "w1", ...mine }, { merge: true }));
    await assertSucceeds(setDoc(doc(db, "brands/w1/kol/_pesan"), { text: "Halo Kak [nama]", ownerId: W, brandId: "w1", ...mine }, { merge: true }));
    await assertSucceeds(getDoc(doc(as("rara"), "brands/w1/kol/_pesan")));
    await assertFails(getDoc(doc(as("klien"), "brands/w1/kol/_pesan")));
    for (const [id, bad] of [["_pesan", { text: "x".repeat(2001) }], ["_pesan", { text: 5 }], ["_pesan", { text: "x", brief: "https://x.test" }], ["_brief", { brief: "", text: "x".repeat(3001) }]]) await assertFails(setDoc(doc(db, `brands/w1/kol/${id}`), { ...bad, ownerId: W, brandId: "w1", ...mine }));
    await assertFails(updateDoc(doc(db, "brands/w1/kol/k1"), { reach: { tiktok: 5 }, ...mine }));
    await assertFails(updateDoc(doc(db, "brands/w1/kol/k1"), { tiktok: "lain", ...mine }));
    await assertFails(updateDoc(doc(db, "brands/w1/kol/k1"), { name: "Lain", ...mine }));
    await assertFails(setDoc(doc(db, "brands/w1/kol/k9"), kol("steffi")));
    await assertFails(deleteDoc(doc(db, "brands/w1/kol/k1")));
    await assertFails(setDoc(doc(db, "brands/w1/kolPrices/k1"), price("steffi")));
    await assertFails(deleteDoc(doc(db, "brands/w1/kolPrices/k1")));
  });
  test("the packages: an Admin writes both docs, the team reads the names only", async () => {
    for (const uid of [W, "nave"]) {
      const db = as(uid);
      const b = writeBatch(db);
      b.set(doc(db, "brands/w1/kol/_paket"), names(uid, { items: [{ id: "life", name: "Lifetime" }, { id: "y1", name: "1 tahun" }] }));
      b.set(doc(db, "brands/w1/kolPrices/_paket"), worth(uid, { values: { life: 874000, y1: 499000 } }));
      await assertSucceeds(b.commit());
      await assertSucceeds(updateDoc(doc(db, "brands/w1/kol/k1"), { tier: "biasa", paket: "life", updatedAt: 2, updatedBy: uid }));
      await assertFails(setDoc(doc(db, "brands/w1/kol/_paket"), names(uid, { values: { life: 1 } })));
      await assertFails(setDoc(doc(db, "brands/w1/kol/_paket"), names(uid, { items: Array.from({ length: 13 }, (_, i) => ({ id: `p${i}`, name: "x" })) })));
      await assertFails(setDoc(doc(db, "brands/w1/kolPrices/_paket"), worth(uid, { values: "874000" })));
    }
    for (const uid of ["steffi", "rara", "custom"]) {
      await assertSucceeds(getDoc(doc(as(uid), "brands/w1/kol/_paket")));
      await assertFails(getDoc(doc(as(uid), "brands/w1/kolPrices/_paket")));
    }
    for (const uid of ["steffi", "rara", "custom", "klien", "staff"]) {
      await assertFails(setDoc(doc(as(uid), "brands/w1/kol/_paket"), names(uid)));
      await assertFails(setDoc(doc(as(uid), "brands/w1/kolPrices/_paket"), worth(uid)));
      await assertFails(updateDoc(doc(as(uid), "brands/w1/kol/k1"), { paket: "y1", updatedAt: 2, updatedBy: uid }));
    }
  });
  test("the categories: whoever edits content adds, changes and gives them; the rest only look", async () => {
    const items = [{ id: "guru", name: "Guru", desc: "Guru les", pic: "buku", color: "biru" }];
    for (const uid of [W, "nave", "steffi"]) {
      const db = as(uid);
      await assertSucceeds(setDoc(doc(db, "brands/w1/kol/_kategori"), names(uid, { items })));
      await assertSucceeds(updateDoc(doc(db, "brands/w1/kol/k1"), { tier: "guru", updatedAt: 2, updatedBy: uid }));
      await assertFails(setDoc(doc(db, "brands/w1/kol/_kategori"), names(uid, { items: "guru" })));
      await assertFails(setDoc(doc(db, "brands/w1/kol/_kategori"), names(uid, { items, ask: 1 })));
      await assertFails(setDoc(doc(db, "brands/w1/kol/_kategori"), names(uid, { items: Array.from({ length: 201 }, (_, i) => ({ id: `k${i}`, name: "x" })) })));
    }
    await assertSucceeds(getDoc(doc(as("rara"), "brands/w1/kol/_kategori")));
    for (const uid of ["rara", "klien", "staff", "paused", "zed"]) {
      await assertFails(setDoc(doc(as(uid), "brands/w1/kol/_kategori"), names(uid, { items })));
      await assertFails(updateDoc(doc(as(uid), "brands/w1/kol/k1"), { tier: "guru", updatedAt: 2, updatedBy: uid }));
    }
  });
  test("someone who only looks, a client and a client's Admin change nothing", async () => {
    for (const uid of ["rara", "klien", "staff", "paused", "zed"]) {
      await assertFails(updateDoc(doc(as(uid), "brands/w1/kol/k1"), { status: "batal", updatedAt: 2, updatedBy: uid }));
      await assertFails(setDoc(doc(as(uid), "brands/w1/kol/_brief"), { brief: "", ownerId: W, brandId: "w1", updatedAt: 2, updatedBy: uid }));
      await assertFails(setDoc(doc(as(uid), "brands/w1/kol/_pesan"), { text: "x", ownerId: W, brandId: "w1", updatedAt: 2, updatedBy: uid }));
      await assertFails(updateDoc(doc(as(uid), "brands/w1/kol/k1"), { wa: "628123456789", updatedAt: 2, updatedBy: uid }));
      await assertFails(setDoc(doc(as(uid), "brands/w1/kolPrices/k1"), price(uid)));
    }
  });
  test("only the fields and words the app knows; no money on the KOL doc; no one else's name on a write", async () => {
    const db = as(W);
    const at = doc(db, "brands/w1/kol/k2");
    for (const bad of [{ deal: 1 }, { status: "ngawur" }, { brief: "javascript:alert(1)" }, { username: "a/b" }, { tiktok: "a/b" }, { youtube: "a b" }, { reach: { tiktok: -1 } }, { reach: { tiktok: "5" } }, { reach: { myspace: 5 } }, { reach: 5 }, { tiers: "guru" }, { tiers: ["a/b"] }, { tiers: [{ a: 1 }] }, { demand: "reels" }, { tiers: Array(21).fill("x") }, { wa: "0812-3" }, { wa: 62812 }, { msg: "x".repeat(2001) }, { msg: 5 }, { demand: { uang: true } }, { tier: "a/b" }, { paket: "a/b" }, { followers: -1 }, { followersOn: "myspace" }, { name: "x".repeat(121) }, { brandId: "c1" }, { ownerId: "owen" }, { updatedBy: "nave" }]) {
      await assertFails(setDoc(at, kol(W, bad))).catch(() => { throw new Error(`let through: ${JSON.stringify(bad).slice(0, 80)}`); });
    }
    await assertSucceeds(setDoc(at, kol(W)));
    await assertFails(setDoc(doc(db, "brands/w1/kolPrices/k2"), price(W, { deal: "350000" })));
  });
  // Firestore stops a request at 1,000 expressions: the fullest KOL there can
  // be, written by every kind of member, an older one without p included.
  test("a KOL with every field filled still saves, for the whole team", async () => {
    const demand = { reels: true, tiktok: true, threads: true, story: true, collab: true, lokasi: true, iklan: true };
    const full = { followers: 475400, followersOn: "threads", tier: "k".repeat(64), paket: "p".repeat(64), status: "batal", demand, brief: `https://docs.test/${"a".repeat(900)}`, note: "n".repeat(1000), name: "x".repeat(120), username: "a".repeat(30), tiktok: "b".repeat(30), youtube: "C".repeat(40), reach: { instagram: 1, tiktok: 2, youtube: 3 }, tiers: Array.from({ length: 20 }, (_, i) => `${"k".repeat(60)}${i}`), wa: "628123456789012", msg: "m".repeat(2000), links: { tiktok: `https://vt.tiktok.com/${"a".repeat(470)}`, instagram: `https://www.instagram.com/reel/${"b".repeat(460)}`, threads: `https://www.threads.net/@m/post/${"c".repeat(460)}` } };
    await env.withSecurityRulesDisabled(async (ctx) => {
      const { p, ...old } = members.steffi;
      await updateDoc(doc(ctx.firestore(), "brands/w1"), { "members.lama": old, memberIds: [...Object.keys(members), "lama"] });
      await setDoc(doc(ctx.firestore(), "brands/w1/kol/full"), kol(W, full));
    });
    for (const uid of [W, "nave", "steffi", "custom", "lama"]) {
      const at = doc(as(uid), "brands/w1/kol/full");
      await assertSucceeds(updateDoc(at, { status: "tayang", tier: "guru", tiers: full.tiers.slice(1), wa: "628123456789", msg: "h".repeat(2000), brief: "https://docs.test/z", note: "m".repeat(1000), "demand.iklan": false, updatedAt: 3, updatedBy: uid }));
      await assertSucceeds(updateDoc(at, { "demand.iklan": true, updatedAt: 4, updatedBy: uid }));
      await assertSucceeds(updateDoc(at, { status: "tayang", links: full.links, updatedAt: 5, updatedBy: uid }));
      for (const links of [{ tiktok: "javascript:alert(1)" }, { tiktok: 7 }, { youtube: "https://youtube.com/a/b" }, "https://vt.tiktok.com/a", { tiktok: `https://vt.tiktok.com/${"a".repeat(500)}` }]) await assertFails(updateDoc(at, { links, updatedAt: 6, updatedBy: uid }));
    }
    await assertFails(setDoc(doc(as("steffi"), "brands/w1/kol/baru"), kol("steffi", full)));
    // Added with its price in one go, the way the app does it.
    for (const uid of [W, "nave"]) {
      const db = as(uid), both = writeBatch(db);
      both.set(doc(db, `brands/w1/kol/baru-${uid}`), kol(uid, full));
      both.set(doc(db, `brands/w1/kolPrices/baru-${uid}`), { ownerId: W, brandId: "w1", ask: 1, deal: 2, paid: true, note: "n".repeat(500), updatedAt: 1, updatedBy: uid });
      await assertSucceeds(both.commit());
    }
  });
  test("a customer's brand has no KOL, not even for its owner", async () => {
    for (const uid of ["owen", "nave"]) {
      await assertFails(getDocs(query(collection(as(uid), "brands/c1/kol"), where("ownerId", "==", "owen"))));
      await assertFails(setDoc(doc(as(uid), "brands/c1/kol/k1"), kol(uid, { ownerId: "owen", brandId: "c1" })));
    }
  });
});
