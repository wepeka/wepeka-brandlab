// The KOL page's small icons (js/views/kol.js), drawn like the launcher's
// (js/app-icons.js): solid shapes, `i-main` = the light tint, `i-ink` = the
// deep shade, coloured in css/campaign.css (.kol-pic). Twelve for a group to
// choose from (js/kol.js KOL_PICS), a tag for "no group yet", and a small
// icon for everything we can ask for.
import { icon } from "./icons.js";

const PICS = {
  toa: `
    <rect class="i-ink" x="8" y="42" width="22" height="38" rx="9"/>
    <path class="i-ink i-round" d="M36 76 L45 106 H59 L52 76 Z"/>
    <path class="i-main i-round" d="M32 45 L84 20 V102 L32 77 Z"/>
    <rect class="i-ink" x="82" y="12" width="13" height="98" rx="6.5"/>
    <path class="i-ink-line" d="M106 46 Q114 61 106 76"/>`,
  mic: `
    <g transform="rotate(32 60 60)">
      <path class="i-main i-round" d="M45 72 H75 L68 116 H52 Z"/>
      <rect class="i-main" x="34" y="0" width="52" height="62" rx="26"/>
      <rect class="i-ink" x="32" y="55" width="56" height="15" rx="7.5"/>
      <path class="i-ink-line" d="M48 22 H72 M48 37 H72"/>
      <rect class="i-ink" x="55" y="82" width="10" height="17" rx="5"/>
    </g>`,
  topi: `
    <path class="i-ink i-round" d="M30 58 V86 C30 101 90 101 90 86 V58 L60 74 Z"/>
    <path class="i-main i-round" d="M60 22 L112 47 L60 72 L8 47 Z"/>
    <path class="i-ink-line" d="M60 47 L101 56 V82"/>
    <circle class="i-ink" cx="101" cy="89" r="9"/>`,
  bintang: `
    <path class="i-main i-round" d="M58 18 L70.9 46.2 L101.7 49.8 L79 70.8 L85 101.2 L58 86 L31 101.2 L37 70.8 L14.3 49.8 L45.1 46.2 Z"/>
    <circle class="i-ink" cx="98" cy="22" r="11"/><circle class="i-ink" cx="14" cy="96" r="7"/>`,
  hati: `
    <path class="i-main i-round" d="M52 100 C20 78 10 60 10 44 C10 18 42 12 52 36 C62 12 94 18 94 44 C94 60 84 78 52 100 Z"/>
    <path class="i-ink" d="M90 114 C72 102 66 92 66 83 C66 68 84 65 90 78 C96 65 114 68 114 83 C114 92 108 102 90 114 Z"/>`,
  kamera: `
    <rect class="i-ink" x="38" y="18" width="44" height="34" rx="12"/>
    <rect class="i-main" x="6" y="32" width="108" height="76" rx="22"/>
    <circle class="i-ink" cx="60" cy="70" r="26"/><circle class="i-main" cx="60" cy="70" r="12"/>
    <circle class="i-ink" cx="97" cy="49" r="6"/>`,
  mahkota: `
    <path class="i-main i-round" d="M14 42 L36 60 L60 26 L84 60 L106 42 L97 92 H23 Z"/>
    <rect class="i-ink" x="16" y="84" width="88" height="20" rx="10"/>
    <circle class="i-ink" cx="14" cy="36" r="10"/><circle class="i-ink" cx="60" cy="19" r="11"/><circle class="i-ink" cx="106" cy="36" r="10"/>`,
  tas: `
    <path class="i-ink-line" d="M40 46 V36 C40 10 80 10 80 36 V46"/>
    <path class="i-main i-round" d="M24 46 H96 L104 106 H16 Z"/>
    <circle class="i-ink" cx="40" cy="60" r="7"/><circle class="i-ink" cx="80" cy="60" r="7"/>
    <path class="i-ink-line" d="M44 80 Q60 94 76 80"/>`,
  makan: `
    <path class="i-ink-line" d="M62 52 L92 8 M80 52 L110 16"/>
    <path class="i-main" d="M12 58 H108 C108 92 88 112 60 112 C32 112 12 92 12 58 Z"/>
    <rect class="i-ink" x="4" y="48" width="112" height="18" rx="9"/>`,
  game: `
    <path class="i-ink-line" d="M60 36 V24 C60 14 76 18 76 8"/>
    <rect class="i-main" x="4" y="34" width="112" height="68" rx="34"/>
    <rect class="i-ink" x="22" y="62" width="34" height="12" rx="6"/><rect class="i-ink" x="33" y="51" width="12" height="34" rx="6"/>
    <circle class="i-ink" cx="80" cy="76" r="8"/><circle class="i-ink" cx="97" cy="59" r="8"/>`,
  musik: `
    <path class="i-ink i-round" d="M40 22 L104 10 V30 L40 42 Z"/>
    <rect class="i-ink" x="36" y="24" width="12" height="70" rx="6"/><rect class="i-ink" x="94" y="12" width="12" height="70" rx="6"/>
    <ellipse class="i-main" cx="29" cy="94" rx="23" ry="18" transform="rotate(-18 29 94)"/><ellipse class="i-main" cx="87" cy="82" rx="23" ry="18" transform="rotate(-18 87 82)"/>`,
  buku: `
    <path class="i-ink i-round" d="M8 36 V104 H112 V36 Z"/>
    <path class="i-main i-round" d="M60 34 C46 20 28 18 14 22 V88 C30 84 48 86 60 98 C72 86 90 84 106 88 V22 C92 18 74 20 60 34 Z"/>
    <path class="i-ink-line" d="M60 38 V92 M28 42 L44 46 M28 60 L44 64 M92 42 L76 46 M92 60 L76 64"/>`,
  none: `
    <path class="i-main i-round" d="M18 20 H62 L106 64 L66 104 L18 58 Z"/>
    <circle class="i-ink" cx="41" cy="43" r="10"/>`,
};
export const kolPic = (pic) => `<svg viewBox="0 0 120 120" aria-hidden="true" focusable="false">${PICS[pic] || PICS.none}</svg>`;
// A group's colours (js/kol.js KOL_COLORS): its two bright ones for the picture,
// two deep ones for the block behind it, and the ink that reads on the deep
// ones. Yellow and lime stay light enough for dark ink: darker they turn brown.
const CREAM = "#fff6e8", DARK = "#1b1a17";
const COLORS = {
  pink: ["#FF86A0", "#FF4F70", "#C02B55", "#8E1B42", CREAM],
  kuning: ["#FFCB3D", "#FF9226", "#E2A11B", "#C67B12", DARK],
  hijau: ["#6BE08A", "#14B8A0", "#0F7D62", "#0A5A52", CREAM],
  ungu: ["#C9A2FF", "#9A6BFF", "#6F42CC", "#4B2A99", CREAM],
  oranye: ["#FFA27A", "#FF6B3D", "#BC451C", "#8F2F12", CREAM],
  biru: ["#8FB4FF", "#5C86FF", "#2F58C4", "#213F95", CREAM],
  lime: ["#D6F05A", "#9BCB2E", "#9DBB2C", "#7F9C1F", DARK],
  magenta: ["#FF9BE0", "#EC5BC4", "#AC3290", "#7E2270", CREAM],
  kol: ["#35D0D6", "#2F7BF0", "#14758C", "#174C9A", CREAM, "#3F8BFF"], // the page itself; the last one is its heart
  none: ["#CFC6B7", "#A89C8D", "#6E6557", "#514A40", CREAM],
};
export const kolLook = (color) => { const [a, b, deep, deep2, on, line] = COLORS[color] || COLORS.none; return `--app:${a};--app2:${b};--deep:${deep};--deep2:${deep2};--on:${on};${line ? `--line:${line};` : ""}`; };

// The platforms wear their own marks (TikTok's is the one in js/app-icons.js);
// the rest are in js/icons.js' line.
const solid = (d, size, box = 24) => `<svg width="${size}" height="${size}" viewBox="0 0 ${box} ${box}" fill="currentColor" aria-hidden="true">${d}</svg>`;
const line = (d, size) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const DEMAND = {
  reels: (s) => line('<rect x="3" y="3" width="18" height="18" rx="5.2"/><path d="M3.2 8.4h17.6M8.2 3.2l3 5.2M14 3.2l3 5.2"/><path d="M10.2 12.2v5l4.3-2.5z" fill="currentColor"/>', s),
  tiktok: (s) => solid('<path d="M12.53.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/>', s),
  threads: (s) => solid('<path d="M12.186 24h-.007c-3.581-.024-6.334-1.205-8.184-3.509C2.35 18.44 1.5 15.586 1.472 12.01v-.017c.03-3.579.879-6.43 2.525-8.482C5.845 1.205 8.6.024 12.18 0h.014c2.746.02 5.043.725 6.826 2.098 1.677 1.29 2.858 3.13 3.509 5.467l-2.04.569c-1.104-3.96-3.898-5.984-8.304-6.015-2.91.022-5.11.936-6.54 2.717C4.307 6.504 3.616 8.914 3.589 12c.027 3.086.718 5.496 2.057 7.164 1.43 1.783 3.631 2.698 6.54 2.717 2.623-.02 4.358-.631 5.8-2.045 1.647-1.613 1.618-3.593 1.09-4.798-.31-.71-.873-1.3-1.634-1.75-.192 1.352-.622 2.446-1.284 3.272-.886 1.102-2.14 1.704-3.73 1.79-1.202.065-2.361-.218-3.259-.801-1.063-.689-1.685-1.74-1.752-2.964-.065-1.19.408-2.285 1.33-3.082.88-.76 2.119-1.207 3.583-1.291a13.853 13.853 0 0 1 3.02.142c-.126-.742-.375-1.332-.75-1.757-.513-.586-1.308-.883-2.359-.89h-.029c-.844 0-1.992.232-2.721 1.32L7.734 7.847c.98-1.454 2.568-2.256 4.478-2.256h.044c3.194.02 5.097 1.975 5.287 5.388.108.046.216.094.321.142 1.49.7 2.58 1.761 3.154 3.07.797 1.82.871 4.79-1.548 7.158-1.85 1.81-4.094 2.628-7.277 2.65Zm1.003-11.69c-.242 0-.487.007-.739.021-1.836.103-2.98.946-2.916 2.143.067 1.256 1.452 1.839 2.784 1.767 1.224-.065 2.818-.543 3.086-3.71a10.5 10.5 0 0 0-2.215-.221z"/>', s),
  story: (s) => line('<circle cx="12" cy="12" r="9" stroke-dasharray="6.2 3.22" stroke-dashoffset="2"/><path d="M12 8.6v6.8M8.6 12h6.8"/>', s),
  collab: (s) => icon("users", { size: s }),
  lokasi: (s) => line('<path d="M12 21.5s-7.2-6.3-7.2-11.7a7.2 7.2 0 0114.4 0c0 5.4-7.2 11.7-7.2 11.7z"/><circle cx="12" cy="9.8" r="2.6"/>', s),
  iklan: (s) => icon("megaphone", { size: s }),
};
export const giftIcon = (size = 16) => line('<rect x="3.5" y="8" width="17" height="4.6" rx="1.4"/><path d="M5.2 12.6V19a1.8 1.8 0 001.8 1.8h10a1.8 1.8 0 001.8-1.8v-6.4M12 8v12.8"/><path d="M12 8S10.6 3.2 7.9 3.2a2.4 2.4 0 000 4.8zM12 8s1.4-4.8 4.1-4.8a2.4 2.4 0 010 4.8z"/>', size);
// Where a follower count was read: the platform's own mark.
export const kolPlatformIcon = (key, size = 15) =>
  key === "instagram" ? icon("instagram", { size })
    : key === "youtube" ? line('<rect x="2.4" y="5.2" width="19.2" height="13.6" rx="4.2"/><path d="M10.2 9.3v5.4l4.6-2.7z" fill="currentColor"/>', size)
    : DEMAND[key]?.(size) || icon("users", { size });
export const kolDemandIcon = (key, size = 22) => DEMAND[key]?.(size) || "";
export const waIcon = (size = 17) => solid('<path d="M12.04 2a9.9 9.9 0 00-8.5 14.98L2 22l5.15-1.5A9.93 9.93 0 1012.04 2zm0 1.8a8.12 8.12 0 016.9 12.42 8.13 8.13 0 01-10.97 2.7l-.3-.17-3.06.9.9-2.98-.2-.31A8.12 8.12 0 0112.04 3.8zM8.6 7.3c-.2 0-.5.07-.75.35-.26.28-.99.96-.99 2.35 0 1.38 1.01 2.72 1.15 2.9.14.2 1.96 3.13 4.84 4.26 2.4.94 2.88.75 3.4.7.52-.04 1.68-.68 1.92-1.34.24-.66.24-1.23.17-1.35-.07-.11-.26-.18-.54-.32-.28-.14-1.68-.83-1.94-.92-.26-.1-.45-.14-.64.14-.19.28-.73.92-.9 1.11-.16.19-.33.21-.61.07-.28-.14-1.2-.44-2.28-1.4a8.56 8.56 0 01-1.58-1.97c-.17-.28-.02-.44.12-.58.13-.12.28-.33.42-.5.14-.16.19-.28.28-.47.1-.19.05-.35-.02-.5-.07-.14-.63-1.55-.88-2.12-.22-.52-.45-.45-.62-.46z"/>', size);
