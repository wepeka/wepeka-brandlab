// Pure data, no imports: js/guide-links.js turns a key into a link for this
// person, api/_guide.js tells the AI which keys exist.
//
// The app pages a slide or an answer can send someone to. `path` is inside
// the brand, `hash` outside it; `module` = the permission that page needs
// (js/permissions.js), `need` = something else it needs to exist.
export const TUJUAN = {
  home: { path: "" },
  mybrand: { path: "builder", module: "brand" },
  dna: { path: "dna", module: "brand" },
  guidelines: { path: "guidelines", module: "brand" },
  goals: { path: "campaigns", module: "goals", need: "identity" },
  create: { path: "content", module: "create" },
  creator: { path: "content/creator", module: "create" },
  calendar: { path: "content/calendar", module: "create" },
  list: { path: "content/list", module: "create" },
  copy: { path: "content/copy", module: "create" },
  series: { path: "content/series", module: "create" },
  ready: { path: "content/upload", module: "create", need: "posting" },
  tasks: { path: "content/tugas", module: "create", need: "team" },
  report: { path: "report", module: "report" },
  sales: { path: "sales", module: "sales" },
  board: { path: "papan", module: "board" },
  team: { hash: "#/settings/team" },
  reminders: { hash: "#/settings/reminders" },
  trash: { hash: "#/settings/trash" },
  plans: { hash: "#/pricing" },
  updates: { hash: "#/updates" },
  wa: { wa: true },
};
