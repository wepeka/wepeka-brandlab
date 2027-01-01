// A piece's thumbnail (owner, 2027-01-02: "di siap upload, orang bisa
// download thumbnail juga … dan bisa masukkan thumbnail yang dengan gampang
// juga di edit"). One thumbnail per piece, whoever sets it and from where —
// the Edit step, the Upload step, a frame of the video, the folder on the
// Mac, the editor's own thumbnail-N.jpg. What the piece keeps:
//   content.thumbnail          // small (a phone-sized JPEG in the doc): every preview
//   posting.cover              // its name: a file in the piece's folder ("cover-….jpg")
//   posting.thumbFrom          // which cover `thumbnail` was made from
//   posting.coverFile = { id, of, by }  // the full-size image in Google Drive; of = the cover it is
//   posting.coverOff           // taken off by hand: the folder sync picks none by itself
//   posting.coverAt            // when it was last set
// Here only the parts that need no account, folder or Drive; the rest is in
// js/posting.js.

export const THUMB_MAX_BYTES = 25 * 1048576;
// Instagram's own limits for a Reels cover: a JPEG of at most 8 MB.
const IG_COVER_BYTES = 8 * 1048576;

// What people can pick. iPhones turn their HEIC photos into JPEG for a
// picker that asks for these.
export const THUMB_ACCEPT = "image/jpeg,image/png,image/webp";
export const isThumbFile = (f) => !!f && (/^image\/(jpeg|png|webp)$/.test(f.type || "") || (!f.type && /\.(jpe?g|png|webp)$/i.test(f.name || "")));
export const isJpeg = (f) => !!f && (f.type ? /^image\/jpe?g$/.test(f.type) : /\.jpe?g$/i.test(f.name || ""));
export const isImageSrc = (src) => /^(https:|data:image\/)/.test(String(src || ""));

const TYPE_OF = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" };
// The extension a file really is: its type first, a renamed file lies.
export function thumbExt(f) {
  const byType = { "image/jpeg": "jpg", "image/jpg": "jpg", "image/png": "png", "image/webp": "webp" }[f?.type || ""];
  return byType || (/\.(jpe?g|png|webp)$/i.exec(f?.name || "")?.[1] || "jpg").toLowerCase().replace("jpeg", "jpg");
}
export const thumbType = (ext) => TYPE_OF[ext] || "image/jpeg";

// "cover-…" never answers a thumbnail asked of the editor (js/outbox-sync.js THUMB_RE).
export const coverNameFor = (file, at = Date.now()) => `cover-${at.toString(36).slice(-6)}.${thumbExt(file)}`;

// "KP-12 · 5 menu favorit · thumbnail.jpg": the code and the title, without
// what a file name can't hold.
export function thumbFileName({ code = "", title = "", ext = "jpg" } = {}) {
  const name = String(title || "").replace(/[\\/:*?"<>|#%\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60).replace(/[.\s]+$/, "");
  return `${[String(code || "").trim(), name].filter(Boolean).join(" · ") || "Konten"} · thumbnail.${ext}`;
}

// The cover picked is one Google Drive holds in full.
export const coverInDrive = (p) => (p?.cover && p.coverFile?.id && p.coverFile.of === p.cover ? p.coverFile : null);
// The thumbnail was put there before thumbnails and covers were one thing
// (or by Instagram): it has no cover of its own.
export const thumbAlone = (c) => isImageSrc(c?.thumbnail) && !c?.posting?.thumbFrom;

// On the laptop with the piece's folder its tile is the cover there, or a
// frame of the video. The small one instead when the cover was set on a
// phone and isn't in the folder yet, or there's a thumbnail and no cover.
export const smallInstead = (c) => {
  const p = c?.posting || {};
  return /^data:image\//.test(c?.thumbnail || "") && !(p.cover && (p.covers || []).includes(p.cover)) ? c.thumbnail : "";
};
// The client's tile is the still sent along with the cut; the small one
// once the thumbnail was changed after that.
export const newerThanSent = (c) => {
  const p = c?.posting || {};
  const pv = p.previews?.[p.client?.versionId] || p.previews?.[p.finalId];
  return isImageSrc(c?.thumbnail) && p.coverAt > 0 && p.coverAt > (pv?.at || 0) ? c.thumbnail : "";
};

// What a piece's fields become: a new thumbnail (folder = the image is in
// its folder already), another cover from the folder, or none.
export function withThumb(p, name, { folder = false, at = Date.now() } = {}) {
  return {
    ...p, cover: name, thumbFrom: name, coverFile: null, coverOff: false, coverAt: at,
    ...(folder ? { covers: [...new Set([...(p.covers || []), name])] } : {}),
  };
}
export const withCover = (p, name, { at = Date.now() } = {}) => ({ ...p, cover: name, coverFile: p.coverFile?.of === name ? p.coverFile : null, coverOff: false, coverAt: at });
export const withoutThumb = (p, { at = Date.now() } = {}) => ({ ...p, cover: "", thumbFrom: "", coverFile: null, coverOff: true, coverAt: at });

// A cover set on a phone or another laptop, not in the piece's folder yet:
// the laptop with the folder fetches it (js/posting.js coversHome).
export const coverMissingHere = (p) => !!p?.local?.key && !!p.cover && p.thumbFrom === p.cover && !(p.covers || []).includes(p.cover);

// A JPEG Instagram takes: as it is when it already is one, else drawn again
// on white (a PNG's see-through parts would go black). null = can't be read.
export async function toJpeg(blob, { maxDimension = 1920, quality = 0.92 } = {}) {
  if (!blob) return null;
  if (isJpeg(blob) && blob.size <= IG_COVER_BYTES) return blob;
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("not an image"));
      el.src = url;
    });
    const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(img.naturalWidth * scale));
    cv.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = cv.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    return await new Promise((resolve) => cv.toBlob(resolve, "image/jpeg", quality));
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
