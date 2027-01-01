// The five apps of a brand (owner's ask, 2026-10-26: "kaya aplikasi" —
// a home screen of big icons instead of a page full of widgets). One list
// for everything that names them: the Beranda launcher (js/views/home.js),
// the tab row and the phone's bottom bar (js/layout.js). Order = the order a
// new brand walks through them: identity first, then a goal, then content.
//
// `matches` = which route views light the app's tab up; `tab: false` = a
// launcher card with no tab (the Pitch Deck, 2026-10-29, sits next to Board
// on Beranda; Sales, 2026-10-30 — "jadi apps juga" — under today's step; the
// phone's bar stays at five); `gated` = locked in
// Pemula until the brand identity is done (js/brand-progress.js identityDone);
// `color` = the app's own colour (the colours approved for the Kenalan Fitur
// videos, so a feature looks the same in the videos and here); `color2` = the
// second stop of its card's gradient, a neighbouring hue so the gradient
// reads clearly (owner, 2026-10-27: "gradasinya kurang kelihatan").
export const APPS = [
  { key: "builder", module: "brand", labelKey: "app.brand.name", subKey: "app.brand.sub", icon: "target", color: "#FFA52B", color2: "#FF5F2E", path: (id) => `#/brand/${id}/builder`, tour: "tab-builder", matches: ["builder", "dna", "guidelines"], guide: "brand-builder" },
  { key: "campaigns", module: "goals", labelKey: "app.goals.name", subKey: "app.goals.sub", icon: "flag", color: "#30D97D", color2: "#0FA3A3", path: (id) => `#/brand/${id}/campaigns`, tour: "tab-campaigns", matches: ["campaigns", "goals"], gated: true, guide: "campaigns" },
  { key: "content-os", module: "create", labelKey: "app.create.name", subKey: "app.create.sub", icon: "edit", color: "#3B9BFF", color2: "#4F55F5", path: (id) => `#/brand/${id}/content`, tour: "tab-content-os", matches: ["content-os"], guide: "creator" },
  { key: "report", module: "report", labelKey: "app.report.name", subKey: "app.report.sub", icon: "chart", color: "#A974FF", color2: "#E04FD8", path: (id) => `#/brand/${id}/report`, tour: "tab-report", matches: ["report"] },
  { key: "papan", module: "board", labelKey: "app.board.name", subKey: "app.board.sub", icon: "papan", color: "#FF4F9A", color2: "#FF7A45", path: (id) => `#/brand/${id}/papan`, tour: "tab-papan", matches: ["papan"] },
  { key: "sales", module: "sales", labelKey: "app.sales.name", subKey: "app.sales.sub", icon: "wallet", color: "#C8F03C", color2: "#2BC96B", path: (id) => `#/brand/${id}/sales`, matches: ["sales"], tab: false, guide: "sales" },
  { key: "deck", module: "brand", labelKey: "app.deck.name", subKey: "app.deck.sub", icon: "play", color: "#FFD23F", color2: "#FF9F1C", path: (id) => `#/brand/${id}/deck`, matches: ["deck"], tab: false },
];

// How many slides the Pitch Deck has (js/views/deck.js DECK_SLIDES), for its
// launcher card — kept here so Beranda doesn't load the deck to count them.
export const DECK_SLIDE_COUNT = 128;

// Wepeka's own page, not one of the brand's apps (2027-01-01): for Wepeka's
// account and its team only (js/kol.js canOpenKol), so it's kept out of APPS —
// the Pitch Deck and every customer's screen never meet it.
export const KOL_APP = { key: "kol", labelKey: "app.kol.name", subKey: "app.kol.sub", icon: "users", color: "#35D0D6", color2: "#2F7BF0", path: (id) => `#/brand/${id}/kol`, tour: "tab-kol", matches: ["kol"], tab: false };

// More (owner, 2027-01-01: "yang board kamu ganti more, terus waktu more-nya
// diklik ada beberapa kayak toggle aplikasi kecil-kecil"): where Board was, in
// the tab row and on Beranda, a button that opens the small apps behind it
// (js/more-menu.js). It's there only when there is more than one of them;
// with Board alone — every customer — Board keeps its own name and place and
// opens straight away.
export const MORE = { key: "more", labelKey: "app.more.name", subKey: "app.more.sub", icon: "dots", color: "#FF4F9A", color2: "#FF7A45", tour: "tab-more", matches: ["papan", "kol"] };

export const appByKey = (key) => APPS.find((a) => a.key === key) || null;

// What's in More, in order. One more app in there = one more line here, its
// yes or no in js/more-menu.js moreAppsFor, and its route in MORE.matches; the
// panel lays them out three to a row.
const MORE_APPS = [
  { app: appByKey("papan"), when: "board" },
  { app: KOL_APP, when: "kol" },
];
export const moreApps = (may) => MORE_APPS.filter((x) => may[x.when]).map((x) => x.app);

// `module` = the permission each app needs to be seen (Kerja Tim roles,
// js/permissions.js): a Video Editor's Beranda and tab row have no Sales,
// no Report and no My Goals. The pages check the same (js/main.js).
// Route views → module, for the pages that aren't an app of their own.
export const VIEW_MODULE = { builder: "brand", dna: "brand", guidelines: "brand", campaigns: "goals", goals: "goals", "content-os": "create", report: "report", papan: "board", sales: "sales", deck: "brand", chat: "chat" };
