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
//   brands/{id}/kol/{kolId}        name, username (Instagram), tiktok, youtube, reach, tiers, paket, status, demand, brief, note, wa, msg, links
//   brands/{id}/kol/_brief         the brand's own brief: its text and a link
//   brands/{id}/kol/_pesan         the first message the brand sends to a KOL
//   brands/{id}/kol/_paket         what the brand trades ("produk barter"): the names
//   brands/{id}/kol/_kategori      the brand's groups: name, description, picture, colour
//   brands/{id}/kolPrices/{kolId}  ask, deal, paid, note (money only)
//   brands/{id}/kolPrices/_paket   what each of those is worth
//   brands/{id}/kolOk/{kolId}      ok: { uid: name, at, klien }: every account's own yes
// Before 2027-01-02 a KOL had one group (`tier`) and one number (`followers`,
// read on `followersOn`); cleanKol still reads those.
import { isAdmin } from "./account.js";
import { memberPerms } from "./permissions.js";
import { instagramUrl } from "./site-links.js";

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
// The brand's client ("Klien", Kerja Tim), once the account has opened the
// list to them (brand.kolKlien, owner only): looks without prices, and says
// yes or not (owner, 2027-01-02: "ada approve-nya dari klien ya").
export function isKolClient(brand, uid) {
  const m = brand?.members?.[uid];
  return !!brand && isAdmin(brand.ownerId) && brand.ownerId !== uid && brand.kolKlien === true && m?.klien === true && !m.tim && !m.disabled && !m.seatPaused;
}
export const kolClients = (brand) => Object.values(brand?.members || {}).filter((m) => m?.klien === true && !m.tim && !m.disabled);
// Opens the page: Wepeka's account, its whole team, and that client.
export function canOpenKol(brand, uid) {
  if (!brand || !uid || !isAdmin(brand.ownerId || uid)) return false;
  return isOwnerOf(brand, uid) || !!timMember(brand, uid) || isKolClient(brand, uid);
}
// Sees money (owner, 2027-01-01: "yang bisa lihat harga cuma admin aja"):
// the account itself and team members whose role is Admin, unchanged.
export function canSeeKolPrices(brand, uid) {
  if (!canOpenKol(brand, uid)) return false;
  if (isOwnerOf(brand, uid)) return true;
  const m = timMember(brand, uid);
  return m?.preset === "admin" && m.custom !== true;
}
// Changes status, group, demand, brief and note, and the brand's own groups:
// whoever may edit content.
export function canEditKol(brand, uid) {
  if (!canOpenKol(brand, uid)) return false;
  if (isOwnerOf(brand, uid)) return true;
  const m = timMember(brand, uid);
  return !!m && (memberPerms(m).create || []).includes("edit");
}
// Adds, renames and deletes a KOL: with the price doc that goes with it.
export const canManageKol = (brand, uid) => canSeeKolPrices(brand, uid);
// A yes per account (owner, 2027-01-02: "yang bisa centang itu cuma akun
// tersebut, jadi aku nggak bisa centangin punya klien"): the account, its
// admins and the client each tick for themselves, nobody for another.
export const canApproveKol = (brand, uid) => canSeeKolPrices(brand, uid) || isKolClient(brand, uid);
export function cleanKolOk(d) {
  const all = d?.ok && typeof d.ok === "object" ? Object.entries(d.ok) : [];
  return all.filter(([, v]) => v && typeof v === "object").map(([uid, v]) => ({ uid, name: String(v.name || "").slice(0, 120), at: Number(v.at) || 0, klien: v.klien === true })).sort((a, b) => Number(b.klien) - Number(a.klien) || a.at - b.at);
}

// ---------- Status & demand ----------
export const KOL_STATUSES = ["belum", "dihubungi", "nego", "confirm", "syuting", "tayang", "batal"];
// Somebody has talked to them: everything past "belum".
export const kolContacted = (status) => !!status && status !== "belum";
// Said yes: everything from Confirm on.
export const KOL_CONFIRMED = ["confirm", "syuting", "tayang"];
// What Wepeka asks for: a fixed list, each one a button that's on or off.
export const KOL_DEMANDS = ["reels", "tiktok", "threads", "story", "collab", "lokasi", "iklan"];
// The fields a team member without prices may change (firestore.rules).
export const KOL_TEAM_FIELDS = ["status", "tiers", "demand", "brief", "note", "links", "wa", "msg"];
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
export const KOL_PESAN_DOC = "_pesan";
export const KOL_PAKET_DOC = "_paket";
export const KOL_KATEGORI_DOC = "_kategori";

// ---------- Groups ("kategori") ----------
// Each brand has its own (owner, 2027-01-01: "orang itu bisa edit nama makro,
// mikro, biasa … bisa kasih deskripsi dan bisa tambahin kategori sebanyak-
// banyaknya"): a name, a description, a picture and a colour. Until somebody
// changes one, a brand has these three (named in js/i18n/kol.js). A KOL's
// `tiers` are the ids of its groups, picked by a person: one KOL can be in
// several (owner, 2027-01-02), and [] = none yet.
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
// A number for each platform a KOL has (owner, 2027-01-02: "kasih IG sama
// TikTok sama YouTube kalau ada"), and who they are there.
export const KOL_FOLLOWERS_ON = ["instagram", "tiktok", "youtube"];
export const kolNameOn = (k, on) => (on === "instagram" ? k.username : k[on]) || "";
export const topFollowers = (k) => { const all = Object.values(k.reach || {}).concat(k.followers ?? []); return all.length ? Math.max(...all) : null; };
// 330300 → [330, "k"], 7600000 → [7.6, "jt"], 848 → [848, ""]: how a number
// reads at a glance. Rounded down, so nobody gets more than they have.
export function shortCount(n) {
  const [by, unit] = n >= 1e6 ? [1e6, "jt"] : n >= 1000 ? [1000, "k"] : [1, ""];
  const x = n / by;
  return [x >= 100 || by === 1 ? Math.floor(x) : Math.floor(x * 10 + 1e-9) / 10, unit];
}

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
// The same for TikTok and YouTube ("" when it isn't one). A YouTube channel
// without a name of its own has an id (UC…) instead, whose capitals count.
export function tiktokUsername(v) {
  const s = String(v ?? "").trim();
  const name = (/tiktok\.com\/@([^/?#\s]+)/i.exec(s)?.[1] || s).replace(/^@+/, "").toLowerCase();
  return /^[a-z0-9._]{1,30}$/.test(name) && !/tiktok\.com/.test(name) ? name : "";
}
export function youtubeName(v) {
  const s = String(v ?? "").trim();
  const name = (/youtube\.com\/(?:@|channel\/|c\/|user\/)([^/?#\s]+)/i.exec(s)?.[1] || s).replace(/^@+/, "");
  return /^[A-Za-z0-9._-]{1,40}$/.test(name) && !/youtube\.com|youtu\.be/i.test(name) ? name : "";
}
export const KOL_NAME_ON = { instagram: igUsername, tiktok: tiktokUsername, youtube: youtubeName };
export const profileLink = (on, name) =>
  !name ? "" : on === "tiktok" ? `https://www.tiktok.com/@${name}` : on === "youtube" ? `https://www.youtube.com/${/^UC[\w-]{22}$/.test(name) ? "channel/" : "@"}${name}` : instagramUrl(name);
// "330K", "14,5 rb", "7.6M" as people copy it from a profile, or the number.
export function followerNumber(v) {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(k|rb|ribu|jt|juta|m)\s*$/i.exec(String(v ?? ""));
  return m ? Math.round(Number(m[1].replace(",", ".")) * (/^(k|rb|ribu)$/i.test(m[2]) ? 1000 : 1e6)) : wholeNumber(v);
}
// A WhatsApp number the way wa.me wants it: digits with the country first
// (0812… and 812… are Indonesian). "" when it can't be one.
export function waNumber(v) {
  const s = String(v ?? "").trim();
  let d = (/(?:wa\.me\/|phone=)\+?(\d+)/i.exec(s)?.[1] || s).replace(/\D/g, "");
  if (d.startsWith("0")) d = `62${d.slice(1)}`;
  else if (/^8\d{8,11}$/.test(d) && !s.startsWith("+")) d = `62${d}`;
  d = d.replace(/^620+/, "62"); // "+62 0812…"
  return /^[1-9]\d{8,14}$/.test(d) ? d : "";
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

export const KOL_TIERS_MAX = 20; // groups one KOL can be in
export const KOL_PESAN_MAX = 2000;
export const KOL_BRIEF_MAX = 3000;
function cleanReach(x) {
  const from = x.reach || { [x.followersOn]: x.followers };
  return Object.fromEntries(KOL_FOLLOWERS_ON.map((on) => [on, wholeNumber(from[on])]).filter(([, n]) => n !== null));
}
export function cleanKol(x = {}) {
  const demand = {};
  for (const key of KOL_DEMANDS) if (x.demand?.[key] === true) demand[key] = true;
  const links = {};
  for (const on of KOL_POSTED_ON) { const link = postLink(on, x.links?.[on]); if (link) links[on] = link; }
  return {
    name: text(x.name, 120),
    username: igUsername(x.username),
    tiktok: tiktokUsername(x.tiktok),
    youtube: youtubeName(x.youtube),
    reach: cleanReach(x),
    // A number nobody said the platform of (only from before `reach`).
    followers: x.reach || KOL_FOLLOWERS_ON.includes(x.followersOn) ? null : wholeNumber(x.followers),
    tiers: [...new Set((Array.isArray(x.tiers) ? x.tiers : [x.tier]).map(plainId).filter(Boolean))].slice(0, KOL_TIERS_MAX),
    wa: waNumber(x.wa),
    msg: text(x.msg, KOL_PESAN_MAX),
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

// ---------- The first message ----------
// Ready to send (owner, 2027-01-02: "jadi bisa langsung kontak terus ada sudah
// jadi DM-nya"). The brand has one text, [words in brackets] are filled in per
// KOL, and a KOL's own version is kept in `msg`. What can't be filled in stays
// in its brackets, and nothing is sent while there are any (openSlots).
export const KOL_SLOTS = ["nama", "barter", "minta"];
export const fillPesan = (words, values) => String(words).replace(/\[(\w+)\]/g, (all, key) => values[key.toLowerCase()] || all);
export const openSlots = (words) => [...new Set(String(words).match(/\[[^[\]\n]{1,40}\]/g) || [])];
// What to call somebody: their first name, the whole one when that's too
// short to be a name by itself ("Yu Yong Chia").
export const callName = (name) => { const s = String(name).replace(/\(.*?\)/g, " ").trim().replace(/\s+/g, " "); const first = s.split(" ")[0]; return first.length < 3 ? s : first; };
export const waLink = (wa, words) => `https://wa.me/${wa}?text=${encodeURIComponent(words)}`;
// Instagram opens the chat but can't be handed a text: it is copied instead.
export const dmLink = (username) => `https://ig.me/m/${username}`;

// ---------- What the brand gives in return ("produk barter") ----------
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
// one last; a KOL with several is in each of them. When nobody has a group it's just the list (kat: null) on top.
// `empty`: show the groups nobody is in yet as well.
export function groupKols(list, kats, { empty = false } = {}) {
  const loose = list.filter((k) => !kats.some((c) => k.tiers.includes(c.id)));
  const rooms = kats.map((kat) => ({ kat, kols: list.filter((k) => k.tiers.includes(kat.id)) })).filter((g) => empty || g.kols.length);
  if (loose.length && loose.length === list.length) return [{ kat: null, kols: loose }, ...rooms];
  return loose.length ? [...rooms, { kat: NO_KATEGORI, kols: loose }] : rooms;
}
export const NO_KATEGORI = { id: "none" };
// The filters: "" = everything, "none" = those without one.
const fits = (want, have) => !want || (want === "none" ? !have : have === want);
export const filterKols = (list, { status = "", tier = "", paket = "", q = "" } = {}) =>
  list.filter((k) => fits(status, k.status) && (!tier || (tier === "none" ? !k.tiers.length : k.tiers.includes(tier))) && fits(paket, k.paket) && named(k, q));
// The search: every word typed is somewhere in the name or the usernames.
const plain = (s) => String(s || "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
function named(k, q) {
  const words = plain(q).replace(/@/g, " ").split(/\s+/).filter(Boolean);
  const have = plain(`${k.name} ${k.username} ${k.tiktok || ""} ${k.youtube || ""}`);
  return words.every((w) => have.includes(w));
}

// The line on top. `priceOf(id)` is null for someone who may not see prices:
// then there is no money in the answer at all. A cancelled KOL costs nothing.
export function kolSummary(list, priceOf = null) {
  const out = { total: list.length, contacted: list.filter((k) => kolContacted(k.status)).length, confirmed: list.filter((k) => KOL_CONFIRMED.includes(k.status)).length, live: list.filter((k) => k.status === "tayang").length };
  if (!priceOf) return out;
  const prices = list.filter((k) => k.status !== "batal").map((k) => priceOf(k.id)).filter((p) => p && p.deal !== null && p.deal !== undefined);
  return { ...out, deal: prices.reduce((n, p) => n + p.deal, 0), dealCount: prices.length, paid: prices.filter((p) => p.paid).reduce((n, p) => n + p.deal, 0) };
}
