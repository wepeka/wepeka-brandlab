// A picture and a colour for where a piece stands, so it reads from across
// the room without the word (owner, 2026-12-30: "ada gambarnya kayak icon …
// jadi secara visual aja dari jauh kita udah tahu itu apa"). Same language as
// the pictures in Create (js/create-art.js): solid shapes in two tones of the
// status' own colour, `i-main` light and `i-ink` deep. One drawing serves the
// chip, the row and the whole card. The colours: js/stage-colors.js for the
// stages before a video, js/posting.js STATE_COLOR for what a video waits for.
const PAGE = '<rect class="i-main" x="16" y="8" width="76" height="104" rx="13"/>';
const DRAW = {
  // A light bulb.
  idea: `<path class="i-main" d="M60 6C35 6 18 24 18 47c0 15 8 24 15 32 5 6 8 10 8 15h38c0-5 3-9 8-15 7-8 15-17 15-32C102 24 85 6 60 6Z"/>
    <path class="i-ink" d="M43 44 53 54 60 47 67 54 77 44 83 51 65 69V94H55V69L37 51Z"/><rect class="i-ink" x="41" y="99" width="38" height="15" rx="7"/>`,
  // A written page and the pen on it.
  script: `${PAGE}<rect class="i-ink" x="30" y="27" width="48" height="10" rx="5"/><rect class="i-ink" x="30" y="47" width="48" height="10" rx="5"/><rect class="i-ink" x="30" y="67" width="24" height="10" rx="5"/>
    <g transform="rotate(42 86 82)"><rect class="i-main" x="70" y="32" width="32" height="92" rx="8"/><path class="i-ink" d="M76 42Q76 36 82 36H90Q96 36 96 42V92L86 114 76 92Z"/></g>`,
  // A film camera with its two reels.
  shoot: `<circle class="i-ink" cx="32" cy="27" r="19"/><circle class="i-ink" cx="69" cy="24" r="22"/><circle class="i-main" cx="32" cy="27" r="6"/><circle class="i-main" cx="69" cy="24" r="7"/>
    <rect class="i-main" x="8" y="48" width="78" height="58" rx="13"/><path class="i-ink" d="M90 68 108 56Q114 53 114 60V94Q114 101 108 98L90 86Z"/><circle class="i-ink" cx="47" cy="77" r="14"/>`,
  // Scissors.
  edit: `<g transform="rotate(30 60 58)"><path class="i-main" d="M52 6Q60 -4 68 14V80H52Z"/></g><g transform="rotate(-30 60 58)"><path class="i-main" d="M68 6Q60 -4 52 14V80H68Z"/></g>
    <g fill="none" class="i-line"><circle cx="35" cy="92" r="17"/><circle cx="85" cy="92" r="17"/></g><circle class="i-ink" cx="60" cy="58" r="7"/>`,
  // An open eye: someone has to look.
  review: `<path class="i-main" d="M4 60Q30 20 60 20T116 60Q90 100 60 100T4 60Z"/><circle class="i-ink" cx="60" cy="60" r="26"/><circle class="i-main" cx="70" cy="51" r="8"/>`,
  // The client, with an answer still to come.
  client: `<circle class="i-main" cx="45" cy="52" r="22"/><path class="i-main" d="M4 114Q4 80 45 80T86 114Z"/>
    <path class="i-ink" d="M70 4H102Q116 4 116 18V32Q116 46 102 46H88L74 60V46H70Q58 46 58 32V18Q58 4 70 4Z"/><circle class="i-main" cx="73" cy="25" r="5"/><circle class="i-main" cx="87" cy="25" r="5"/><circle class="i-main" cx="101" cy="25" r="5"/>`,
  // Round again: back to the editor.
  revision: `<circle class="i-main" cx="60" cy="60" r="54"/><g fill="none" class="i-line" stroke-linecap="round"><path d="M34 54A28 28 0 0 1 82 42"/><path d="M86 66A28 28 0 0 1 38 78"/></g>
    <path class="i-ink" d="M94 26V56H64Z"/><path class="i-ink" d="M26 94V64H56Z"/>`,
  // Up it goes.
  ready: `<path class="i-main" d="M8 72H32V90H88V72H112V98Q112 114 96 114H24Q8 114 8 98Z"/><path class="i-ink" d="M55 8Q60 3 65 8L95 40Q99 47 91 47H74V78H46V47H29Q21 47 25 40Z"/>`,
  // The clock is set.
  scheduled: `<circle class="i-main" cx="60" cy="60" r="54"/><path class="i-ink" d="M53 26H67V56L88 70 80 82 53 64Z"/>`,
  // Out: the blue seal with its tick, the same sign Instagram uses.
  published: `<path fill="#0095F6" d="M60 4 75 14 93 13 99 30 114 40 109 58 114 76 99 87 93 104 75 103 60 114 45 103 27 104 21 87 6 76 11 58 6 40 21 30 27 13 45 14Z"/><path fill="#fff" d="M34 60 44 50 54 60 77 37 87 47 54 80Z"/>`,
  // Instagram refused it.
  failed: `<path class="i-main" d="M50 12Q60 -2 70 12L114 92Q120 108 104 108H16Q0 108 6 92Z"/><rect class="i-ink" x="53" y="36" width="14" height="38" rx="7"/><circle class="i-ink" cx="60" cy="90" r="8"/>`,
};
// "Semua": one square of each kind.
const ALL = `<rect fill="#FFC83D" x="8" y="8" width="46" height="46" rx="12"/><rect fill="#FF7AC6" x="66" y="8" width="46" height="46" rx="12"/><rect fill="#36D27F" x="8" y="66" width="46" height="46" rx="12"/><rect fill="#3B9BFF" x="66" y="66" width="46" height="46" rx="12"/>`;
export const statusArt = (key) => { const d = key === "all" ? ALL : DRAW[key]; return d ? `<svg class="st-art" viewBox="0 0 120 120" aria-hidden="true" focusable="false">${d}</svg>` : ""; };
export const STATUS_KEYS = Object.keys(DRAW);
