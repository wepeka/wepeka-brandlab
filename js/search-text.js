// Typing to find a piece (owner, 2026-12-14: "kasih tombol search di
// antrean biar cari kontenku gampang"). Pure: what a search box matches.
//
// Case and accents don't count ("Kafe" finds "kafé"), and every word typed
// must appear somewhere, in any order ("natal kelas" finds "Natal di kelas").
// A video code matches with or without its dash ("qkc78" finds "QKC-78").

export function normText(s) {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}

const squash = (s) => s.replace(/[\s\-_.·]+/g, "");

// fields: the texts of one item (title, code, caption…), empty ones allowed.
export function matchesQuery(fields, query) {
  const words = normText(query).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = normText((fields || []).filter(Boolean).join(" \n "));
  const tight = squash(hay);
  return words.every((w) => hay.includes(w) || tight.includes(squash(w)));
}
