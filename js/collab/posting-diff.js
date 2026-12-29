// What changed between two versions of a piece's `posting` (its cuts, notes,
// approvals, Instagram slot), so a save sends only that and never undoes a
// comment or a cut that came in meanwhile. Pure (tests/approvals.test.mjs).
//
// postingDiff(before, after) → {
//   set:   [{ path, value } | { path, delete: true }]   fields, one by one
//   added: { notes: [note], versions: [cut] }           only added at the end
//   lists: { notes: listEdit }                          changed or removed in it
//   whole: { notes: [...] }                             that list as it is now
// } — or null when the whole `posting` is the thing to save (its first save,
// or nothing in it changed: Kirim ke klien re-sending a cut the server never got).
import { leafDiff, listEdit, isPlainObject } from "./diff.js";

const LISTS = ["versions", "notes"];
const FIELD = /^[^.~*/[\]]+$/;

export function postingDiff(before, after) {
  if (!isPlainObject(before) || !isPlainObject(after)) return null;
  const out = { set: [], added: {}, lists: {}, whole: {} };
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (LISTS.includes(k) && Array.isArray(before[k]) && Array.isArray(after[k])) {
      const edit = listEdit(before[k], after[k]);
      if (edit?.empty) continue;
      const atEnd = edit && !edit.changed.length && !edit.removed.length && edit.added.every((a, i) => a.index === before[k].length + i);
      if (atEnd) out.added[k] = edit.added.map((a) => a.item);
      else if (edit) { out.lists[k] = edit; out.whole[k] = after[k]; }
      else out.set.push({ path: [k], value: after[k] });
      continue;
    }
    out.set.push(...leafDiff({ [k]: before[k] }, { [k]: after[k] }));
  }
  if (!out.set.length && !Object.keys(out.added).length && !Object.keys(out.lists).length) return null;
  // A name that can't be part of a field path: the whole thing, as before.
  if (!out.set.every((c) => c.path.every((seg) => FIELD.test(String(seg))))) return null;
  return out;
}

// `posting` with its two lists always there, whatever else it holds.
export const mergePosting = (p) => ({ ...(isPlainObject(p) ? p : {}), versions: Array.isArray(p?.versions) ? p.versions : [], notes: Array.isArray(p?.notes) ? p.notes : [] });
