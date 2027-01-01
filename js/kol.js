// KOL (owner, 2027-01-01: "aku mau buat dashboard untuk KOL … per brand, list
// KOL-nya, link Instagram-nya kalau diklik bisa langsung view profile,
// harganya berapa, statusnya gimana, demand-nya apa aja"). Wepeka's own page
// for the brands it runs: who is asked, where each one stands, what we ask of
// them, the brief, and what they cost.
//
// Pure: no store, no Firestore — js/store.js (the docs), js/views/kol.js (the
// page), js/main.js and the tests read the same rules from here. What they
// say is enforced in firestore.rules ("KOL"); keep the two in sync.
//
// Two collections, so the price can be closed to people who see the rest:
//   brands/{id}/kol/{kolId}        name, username, followers, followersOn, tier, paket, status, demand, brief, note
//   brands/{id}/kol/_brief         the brand's own brief link
//   brands/{id}/kol/_paket         the brand's packages: their names
//   brands/{id}/kol/_kategori      the brand's groups: name, description, picture, colour
//   brands/{id}/kolPrices/{kolId}  ask, deal, paid, note (money only)
//   brands/{id}/kolPrices/_paket   what each package is worth
import { isAdmin } from "./account.js";
import { memberPerms } from "./permissions.js";

// ---------- Who may do what ----------
// Each question has its own function; change an answer here AND in
// firestore.rules (kolLevel).
const isOwnerOf = (brand, uid) => !brand.ownerId || brand.ownerId === uid;
// "Tim Wepeka" on this brand (api/team.js setTim), not merely invited to it:
// a client, or a client's own staff with an Editor or Admin role, is not.
function timMember(brand, uid) {
  const m = brand.members?.[uid];
  return m?.tim === true && !m.disabled && !m.seatPaused && !m.klien ? m : null;
}
// Opens the page and its Beranda card: Wepeka's account and its whole team.
export function canOpenKol(brand, uid) {
  if (!brand || !uid || !isAdmin(brand.ownerId || uid)) return false;
  return isOwnerOf(brand, uid) || !!timMember(brand, uid);
}
// Sees money (owner, 2027-01-01: "yang bisa lihat harga cuma admin aja"):
// the account itself and team members whose role is Admin, unchanged.
export function canSeeKolPrices(brand, uid) {
  if (!canOpenKol(brand, uid)) return false;
  if (isOwnerOf(brand, uid)) return true;
  const m = timMember(brand, uid);
  return m.preset === "admin" && m.custom !== true;
}
// Changes status, group, demand, brief and note, and the brand's own groups:
// whoever may edit content.
export function canEditKol(brand, uid) {
  if (!canOpenKol(brand, uid)) return false;
  return isOwnerOf(brand, uid) || (memberPerms(timMember(brand, uid)).create || []).includes("edit");
}
// Adds, renames and deletes a KOL: with the price doc that goes with it.
export const canManageKol = (brand, uid) => canSeeKolPrices(brand, uid);

// ---------- Status & demand ----------
export const KOL_STATUSES = ["belum", "dihubungi", "nego", "confirm", "syuting", "tayang", "batal"];
// Somebody has talked to them: everything past "belum".
export const kolContacted = (status) => !!status && status !== "belum";
// Said yes: everything from Confirm on.
export const KOL_CONFIRMED = ["confirm", "syuting", "tayang"];
// What Wepeka asks for: a fixed list, each one a button that's on or off.
export const KOL_DEMANDS = ["reels", "tiktok", "threads", "story", "collab", "lokasi", "iklan"];
// The fields a team member without prices may change (firestore.rules).
export const KOL_TEAM_FIELDS = ["status", "tier", "demand", "brief", "note", "links"];
// Where the finished video can be: one link for each (owner, 2027-01-01: "bisa
// dicentang, terus keluar widget buat masukin link videonya").
export const KOL_POSTED_ON = ["tiktok", "instagram", "threads"];
const POST_HOSTS = { tiktok: /(^|\.)tiktok\.com$/, instagram: /(^|\.)instagram\.com$/, threads: /(^|\.)threads\.(net|com)$/ };
// The link of one post, out of whatever was pasted (an app's share text has
// words around it). "" when it isn't that platform's, or only a profile.
export function postLink(on, v) {
  const found = text(v, 2000).split(/\s+/).find((w) => /^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}\//i.test(w));
  if (!found || !POST_HOSTS[on]) return "";
  try {
    const u = new URL(found.replace(/^(https?:\/\/)?/i, "https://"));
    const short = /^v[tm]\.tiktok\.com$/.test(u.hostname);
    return POST_HOSTS[on].test(u.hostname) && u.pathname.split("/").filter(Boolean).length >= (short ? 1 : 2) && u.href.length <= 500 ? u.href : "";
  } catch {
    return "";
  }
}
export const KOL_BRIEF_DOC = "_brief";
export const KOL_PAKET_DOC = "_paket";
export const KOL_KATEGORI_DOC = "_kategori";

// ---------- Groups ("kategori") ----------
// Each brand has its own (owner, 2027-01-01: "orang itu bisa edit nama makro,
// mikro, biasa … bisa kasih deskripsi dan bisa tambahin kategori sebanyak-
// banyaknya"): a name, a description, a picture and a colour. Until somebody
// changes one, a brand has these three (named in js/i18n/kol.js). A KOL's
// `tier` is the id of its group, picked by a person; "" = none yet.
export const KOL_TIERS = ["makro", "mikro", "biasa"];
export const KOL_PICS = ["toa", "mic", "topi", "bintang", "hati", "kamera", "mahkota", "tas", "makan", "game", "musik", "buku"];
export const KOL_COLORS = ["pink", "kuning", "hijau", "ungu", "oranye", "biru", "lime", "magenta"];
// Far more than anyone needs: it keeps one doc from growing without end.
export const KOL_KATEGORI_MAX = 200;
export const startKategoris = (word) => KOL_TIERS.map((id, i) => ({ id, name: word(id), desc: word(`${id}.sub`), pic: KOL_PICS[i], color: KOL_COLORS[i] }));
export function cleanKategoris(items) {
  const seen = new Set();
  return (Array.isArray(items) ? items : [])
    .map((c, i) => ({ id: plainId(c?.id), name: text(c?.name, 40), desc: text(c?.desc, 100), pic: KOL_PICS.includes(c?.pic) ? c.pic : KOL_PICS[i % KOL_PICS.length], color: KOL_COLORS.includes(c?.color) ? c.color : KOL_COLORS[i % KOL_COLORS.length] }))
    .filter((c) => c.id && c.name && !seen.has(c.id) && seen.add(c.id))
    .slice(0, KOL_KATEGORI_MAX);
}
// A new group's picture and colour: the one used least, so it stands out
// without anyone having to choose.
const leastUsed = (all, used) => all.reduce((best, x) => (used.filter((u) => u === x).length < used.filter((u) => u === best).length ? x : best));
export const nextKategoriLook = (list) => ({ pic: leastUsed(KOL_PICS, list.map((c) => c.pic)), color: leastUsed(KOL_COLORS, list.map((c) => c.color)) });
// Which of the three a number of followers suggests, for the form to offer.
export const KOL_TIER_FROM = { makro: 100000, mikro: 10000 };
export const tierFor = (followers) => (followers === null || followers === undefined ? "" : followers >= KOL_TIER_FROM.makro ? "makro" : followers >= KOL_TIER_FROM.mikro ? "mikro" : "biasa");
// Where the number was read: next to an Instagram name it would pass for
// Instagram's, and it often is TikTok's ("" = nobody said).
export const KOL_FOLLOWERS_ON = ["instagram", "tiktok"]; // only these two (owner, 2027-01-02)

// ---------- Cleaning what people type ----------
const text = (v, max) => String(v ?? "").trim().slice(0, max);
const plainId = (v) => (/^[A-Za-z0-9_-]{1,64}$/.test(String(v ?? "")) ? String(v) : "");
// "@nama", "nama" or a pasted profile link → "nama"; "" when it isn't one.
const NOT_A_PROFILE = ["p", "reel", "reels", "tv", "stories", "explore", "accounts"];
export function igUsername(v) {
  let s = String(v ?? "").trim();
  const link = /instagram\.com\/([^/?#\s]+)/i.exec(s);
  if (link) {
    s = link[1];
    if (NOT_A_PROFILE.includes(s.toLowerCase())) return "";
  }
  s = s.replace(/^@+/, "").toLowerCase();
  return /^[a-z0-9._]{1,30}$/.test(s) ? s : "";
}
// A brief link that is safe to open: http(s) only; "" when it isn't a link.
export function briefLink(v) {
  let s = text(v, 1000);
  if (!s) return "";
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    return /^https?:$/.test(u.protocol) && (u.hostname.includes(".") || u.hostname === "localhost") ? u.href.slice(0, 1000) : "";
  } catch {
    return "";
  }
}
// "Rp 1.500.000" → 1500000; nothing typed → null (unknown, not zero).
export function wholeNumber(v) {
  const digits = String(v ?? "").replace(/[^\d]/g, "").slice(0, 12);
  return digits === "" ? null : Number(digits);
}

export function cleanKol(x = {}) {
  const demand = {};
  for (const key of KOL_DEMANDS) if (x.demand?.[key] === true) demand[key] = true;
  const links = {};
  for (const on of KOL_POSTED_ON) { const link = postLink(on, x.links?.[on]); if (link) links[on] = link; }
  return {
    name: text(x.name, 120),
    username: igUsername(x.username),
    followers: wholeNumber(x.followers),
    followersOn: KOL_FOLLOWERS_ON.includes(x.followersOn) ? x.followersOn : "",
    tier: plainId(x.tier),
    paket: plainId(x.paket),
    status: KOL_STATUSES.includes(x.status) ? x.status : "",
    demand,
    brief: briefLink(x.brief),
    note: text(x.note, 1000),
    links,
  };
}
export function cleanKolPrice(x = {}) {
  return { ask: wholeNumber(x.ask), deal: wholeNumber(x.deal), paid: x.paid === true, note: text(x.note, 500) };
}

// ---------- Packages (what the brand gives in return: "bagi per paket") ----------
// Each brand has its own list, typed in on the page. The names are for the
// whole team, the values for whoever sees prices — so they're two docs.
export const KOL_PAKET_MAX = 12;
export function cleanPakets(items) {
  const seen = new Set();
  return (Array.isArray(items) ? items : [])
    .map((p) => ({ id: plainId(p?.id), name: text(p?.name, 60) }))
    .filter((p) => p.id && p.name && !seen.has(p.id) && seen.add(p.id))
    .slice(0, KOL_PAKET_MAX);
}
export function cleanPaketValues(pakets, values = {}) {
  return Object.fromEntries(pakets.map((p) => [p.id, wholeNumber(values?.[p.id])]).filter(([, v]) => v !== null));
}

// The page's order: as added, the cancelled ones last.
export function sortKols(list) {
  return [...list].sort((a, b) => (a.status === "batal") - (b.status === "batal") || (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id)));
}
// The list cut into the brand's groups, in the brand's order, the KOLs without
// one last. When nobody has a group it's just the list (kat: null) on top.
// `empty`: show the groups nobody is in yet as well.
export function groupKols(list, kats, { empty = false } = {}) {
  const loose = list.filter((k) => !kats.some((c) => c.id === k.tier));
  const rooms = kats.map((kat) => ({ kat, kols: list.filter((k) => k.tier === kat.id) })).filter((g) => empty || g.kols.length);
  if (loose.length && loose.length === list.length) return [{ kat: null, kols: loose }, ...rooms];
  return loose.length ? [...rooms, { kat: NO_KATEGORI, kols: loose }] : rooms;
}
export const NO_KATEGORI = { id: "none" };
// The filters: "" = everything, "none" = those without one.
const fits = (want, have) => !want || (want === "none" ? !have : have === want);
export const filterKols = (list, { status = "", tier = "", paket = "", q = "" } = {}) =>
  list.filter((k) => fits(status, k.status) && fits(tier, k.tier) && fits(paket, k.paket) && named(k, q));
// The search: every word typed is somewhere in the name or the username.
const plain = (s) => String(s || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
function named(k, q) {
  const words = plain(q).replace(/@/g, " ").split(/\s+/).filter(Boolean);
  const have = plain(`${k.name} ${k.username}`);
  return words.every((w) => have.includes(w));
}

// The line on top. `priceOf(id)` is null for someone who may not see prices:
// then there is no money in the answer at all. A cancelled KOL costs nothing.
export function kolSummary(list, priceOf = null) {
  const out = { total: list.length, contacted: list.filter((k) => kolContacted(k.status)).length, confirmed: list.filter((k) => KOL_CONFIRMED.includes(k.status)).length };
  if (!priceOf) return out;
  const prices = list.filter((k) => k.status !== "batal").map((k) => priceOf(k.id)).filter((p) => p && p.deal !== null && p.deal !== undefined);
  return { ...out, deal: prices.reduce((n, p) => n + p.deal, 0), dealCount: prices.length, paid: prices.filter((p) => p.paid).reduce((n, p) => n + p.deal, 0) };
}
