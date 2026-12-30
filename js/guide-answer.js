// One "Tanya AI" answer about Brandlab (api/_guide.js), read apart: the text,
// the module page it points at ([[slide:undang-anggota]]), the app page
// ([[goto:team]]), or a hand-over to the assistant that should answer instead
// ([[handoff:brainstorm]]). "Ask the Wepeka team" ([[goto:wa]]) next to
// another page is kept too, so nobody is told to ask without a way to do it.
// Only pages that exist are kept — the model names them, js/modul/ decides. Pure, no imports of its own beyond the lists.
import { slideIdOf } from "./modul/kerangka.js";
import { TUJUAN } from "./modul/tujuan.js";

export function parseGuide(raw) {
  let slide = null, go = null, wa = false, handoff = null;
  const text = String(raw || "")
    .replace(/\[\[\s*(slide|goto|handoff)\s*:\s*([^\]\n]*)\]\]/gi, (_, kind, value) => {
      const v = value.trim().toLowerCase();
      if (/slide/i.test(kind)) slide ||= slideIdOf(v);
      else if (/goto/i.test(kind)) {
        if (v === "wa") wa = true;
        else if (Object.hasOwn(TUJUAN, v)) go ||= v;
      }
      else if (v === "consultant" || v === "brainstorm") handoff ||= v;
      return "";
    })
    // Any other tag, or one the reply was cut off in, is never shown.
    .replace(/\[\[[^\]\n]*\]\]/g, "")
    .replace(/\[\[[^\]]*$/, "")
    // "[undang-anggota]" copied out of the manual reads as noise.
    .replace(/\s*\[((?:bab-)?[a-z0-9]+(?:-[a-z0-9]+)+)\]/g, (m, id) => (slideIdOf(id) ? "" : m))
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return { text, slide, goto: go, wa, handoff };
}
