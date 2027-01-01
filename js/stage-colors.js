// One colour per step of a piece (Pemula's Creator: Ide → Script → Syuting →
// Edit → Upload → Tayang), shared by Creator (js/views/creator.js) and the
// Kalender (js/views/calendar.js) so a piece wears the same colour wherever
// it shows. `STEP_COLOR2` is the second hue of a step's gradient.
export const STEP_KEYS = ["idea", "script", "shoot", "edit", "upload", "done"];
export const STEP_COLOR = { idea: "#FFC83D", script: "#3B9BFF", shoot: "#FF9F3D", edit: "#A974FF", upload: "#36D27F", done: "#E9E2D6" };
export const STEP_COLOR2 = { idea: "#FF8A3D", script: "#4F55F5", shoot: "#FF4F4F", edit: "#E04FD8", upload: "#0FA3A3", done: "#C9BFAE" };
export const STATUS_STEP = { idea: "idea", draft: "script", production: "shoot", editing: "edit", scheduled: "upload", published: "done", archived: "done" };
export const stepOfStatus = (status) => STATUS_STEP[status] || "idea";
// Where a piece really is, the same in Creator, Siap Upload, the Kalender
// and Tugas (owner, 2026-12-29: "tahap di antrean harus sama dengan yg di
// kreator"). The status people move by hand used to lag behind the video: a
// cut sent to the client still read "Syuting" in Creator. So the video pulls
// it along: a cut is at least Edit, an approved or booked one is Upload.
// A stage picked by hand (Creator → ⋯) stands until the cut changes:
// `stageHand` = the cut it was picked on (js/views/creator.js).
let solo = () => false;
export const setSoloCheck = (fn) => { solo = fn; };
export const cutMark = (c) => { const v = c?.posting?.versions?.at?.(-1); return v ? `${v.id}:${v.status}` : ""; };
export function stageOf(c) {
  const by = stepOfStatus(c?.status);
  const p = c?.posting;
  if (by === "done" || !p) return by;
  if (p.ig?.state === "published") return "done";
  const last = p.versions?.at?.(-1);
  if (!last) return by;
  // Booked: it goes up at its hour, whatever stage was picked by hand
  // (moving it back takes the booking off first, js/posting.js moveToStage).
  if (p.ig?.state === "scheduled") return "upload";
  const open = mayGoUp(c);
  if (c.stageHand && c.stageHand === cutMark(c)) return by === "upload" && !open ? "edit" : by;
  if (p.ig?.state === "failed" && open) return "upload";
  // Someone working alone doesn't approve their own cut (js/posting.js isSoloBrand).
  if (last.status === "pending" ? solo(c) : isFinal(p)) return "upload";
  // Sent back for changes, or nobody approved it yet: it's still at Edit,
  // also when "Selesai editing" was pressed.
  return by === "upload" && open && last.status !== "revision" ? "upload" : "edit";
}
const isFinal = (p) => !!p?.finalId && p.versions.some((v) => v.id === p.finalId && v.status === "approved");
// May this piece go up (owner, 2027-01-02: "kalau udah di approve salah 1 baru
// bisa di upload")? Its newest cut needs one approval, the team's or the
// client's; a brand that named who approves needs all of them, and only then
// is there a `finalId` (js/approvals.js). Someone working alone approves
// nothing, and a piece whose video isn't in Brandlab has nothing to approve.
export function mayGoUp(c) {
  const p = c?.posting;
  const last = p?.versions?.at?.(-1);
  if (!last || solo(c)) return true;
  return last.status !== "pending" && isFinal(p);
}
export const stageColor = (c) => STEP_COLOR[stageOf(c)];
