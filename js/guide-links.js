// Where "Tanya AI" about Brandlab and the module's slides may send someone:
// js/modul/tujuan.js says which pages there are, this says what the page is
// for THIS person — its address, or nothing when their role or their brand
// doesn't have it.
import { identityDone } from "./brand-progress.js";
import { can } from "./permissions.js";
import { canSeePosting } from "./posting.js";
import { brandHasTeam } from "./tugas-ui.js";
import { SUPPORT_WA_NUMBER } from "./site-links.js";
import { TUJUAN } from "./modul/tujuan.js";
import { t } from "./i18n.js";

// Where a [[goto:KEY]] / "Buka …" leads for this person: { href, label,
// gate?, external? }, or null when their role or brand doesn't have it.
export function tujuanLink(key, { brandId, brand, uid }) {
  const to = Object.hasOwn(TUJUAN, key) ? TUJUAN[key] : null;
  if (!to) return null;
  const label = t(`dk.m.to.${key}`);
  if (to.wa) return { href: `https://wa.me/${SUPPORT_WA_NUMBER}`, label, external: true };
  if (to.hash) return { href: to.hash, label };
  if (!brandId) return null;
  if (to.module && brand && !can(brand, uid, to.module)) return null;
  if (to.need === "team" && !brandHasTeam(brandId)) return null;
  if (to.need === "posting" && !canSeePosting(brandId)) return null;
  const gate = to.need === "identity" && brand && !identityDone(brand);
  return { href: `#/brand/${brandId}${to.path ? `/${to.path}` : ""}`, label, ...(gate ? { gate: true } : {}) };
}
