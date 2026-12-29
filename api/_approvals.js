// MIRROR of js/approvals.js for the serverless functions (api/ is bundled
// on its own). tests/approvals.test.mjs fails if the two drift apart:
// edit js/approvals.js, then copy it here below these three lines.
// Who approved a cut, and whose approval it still needs (owner, 2026-12-29:
// "approval perlu double verification jadi per account *(admin bisa edit)
// punya wewenang buat setujui konten … kalau approve ada tulisannya approved
// by"). Pure: no store, no Firebase — the app (js/posting.js), the server
// (api/_review.js) and the tests read the same rules.
//
//   brand.approvers     { uids: [uid] }  who has to approve, all of them. Not
//                       set (or empty) = as before: one approval is enough.
//   posting.approvals   { [cutId]: { [uid]: { name, at, by: "team"|"client" } } }
//                       one entry per account, so two people approving at the
//                       same moment never overwrite each other.
// `versions[].status` and `finalId` stay what everything else reads: they
// turn "approved" once everyone needed has approved.
import { can } from "./_permissions.js";

const nameOf = (brand, uid) => (brand?.ownerId === uid ? brand.ownerName : brand?.members?.[uid]?.name || brand?.members?.[uid]?.email) || "";

// May this account approve cuts on the brand at all (Kerja Tim's "Setujui")?
export const mayApprove = (brand, uid) => !!brand && !!uid && can(brand, uid, "video", "approve");

// Everyone who could be asked to approve, the owner first.
export function approverChoices(brand) {
  if (!brand) return [];
  const people = Object.entries(brand.members || {}).filter(([, m]) => m && !m.disabled);
  return [
    ...(brand.ownerId ? [{ uid: brand.ownerId, name: nameOf(brand, brand.ownerId), owner: true, klien: false, may: true }] : []),
    ...people.map(([uid, m]) => ({ uid, name: m.name || m.email || "", owner: false, klien: !!m.klien, may: mayApprove(brand, uid) })),
  ];
}

// The accounts whose approval is required. Someone who left the team, or
// lost the right to approve, never blocks a cut.
export function approversOf(brand) {
  const uids = Array.isArray(brand?.approvers?.uids) ? brand.approvers.uids : [];
  return [...new Set(uids)].filter((uid) => mayApprove(brand, uid));
}
// Nobody named: everyone who reaches the button may approve, as before.
export const canApproveCut = (brand, uid) => { const list = approversOf(brand); return !list.length || list.includes(uid); };

// Who approved this cut, first to last. A cut approved before names were
// kept: the client's name if it was them, else nobody's ("" = the team).
export function approvalsOf(p, v) {
  if (!v) return [];
  const mine = Object.entries(p?.approvals?.[v.id] || {}).filter(([, a]) => a && a.at).map(([uid, a]) => ({ uid, name: a.name || "", at: a.at, by: a.by === "client" ? "client" : "team" }));
  const cl = p?.client;
  if (!mine.some((a) => a.by === "client") && cl?.versionId === v.id && cl.status === "approved") mine.push({ uid: "", name: cl.name || "", at: cl.decidedAt || 0, by: "client" });
  return mine.sort((a, b) => a.at - b.at);
}

// Where a cut stands: { list, need, missing: [{ uid, name }], complete }.
export function approvalStand(brand, p, v) {
  const list = approvalsOf(p, v);
  const need = approversOf(brand);
  const done = new Set(list.map((a) => a.uid));
  const missing = need.filter((uid) => !done.has(uid)).map((uid) => ({ uid, name: nameOf(brand, uid) }));
  return { list, need, missing, complete: need.length ? !missing.length : list.length > 0 };
}

const setCut = (p, vid, status) => (p.versions || []).map((x) => (x.id === vid && x.status !== status ? { ...x, status } : x));

// One account approves a cut. → { posting, complete }
export function approveCut(brand, p, { versionId, uid, name = "", by = "team", now = Date.now() }) {
  const v = (p.versions || []).find((x) => x.id === versionId);
  if (!v) return { posting: p, complete: false };
  const approvals = { ...(p.approvals || {}), [versionId]: { ...(p.approvals?.[versionId] || {}), [uid]: { name, at: now, by } } };
  const next = { ...p, approvals };
  const { complete } = approvalStand(brand, next, v);
  // Still waiting on someone: the cut goes on waiting, also after a note.
  next.versions = setCut(p, versionId, complete || v.status === "approved" ? "approved" : "pending");
  if (complete) next.finalId = versionId;
  return { posting: next, complete };
}

// One account takes its approval back ("" = a cut approved before names were
// kept). The cut waits again unless enough approvals are left.
export function unapproveCut(brand, p, { versionId, uid, client = false }) {
  const v = (p.versions || []).find((x) => x.id === versionId);
  if (!v) return { posting: p, complete: false };
  const { [uid]: gone, ...rest } = p.approvals?.[versionId] || {};
  const next = { ...p, approvals: { ...(p.approvals || {}), [versionId]: rest } };
  if ((client || gone?.by === "client") && next.client?.versionId === versionId && next.client.status === "approved") next.client = { ...next.client, status: "waiting", decidedAt: 0, name: "" };
  const { complete } = approvalStand(brand, next, v);
  if (!complete) {
    next.versions = setCut(p, versionId, "pending");
    if (next.finalId === versionId) next.finalId = null;
  }
  return { posting: next, complete };
}

// Asking for changes takes the asker's own approval of that cut back.
export function dropApproval(p, versionId, uid) {
  if (!p.approvals?.[versionId]?.[uid]) return p;
  const { [uid]: _gone, ...rest } = p.approvals[versionId];
  return { ...p, approvals: { ...p.approvals, [versionId]: rest } };
}
