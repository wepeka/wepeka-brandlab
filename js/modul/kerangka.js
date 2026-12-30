// The Brandlab module (94-page PDF, 2026-12-30) inside the Pitch Deck: which
// chapters and pages there are, in what order, for which roles, with which
// pictures. No words here: those are in isi-id.js / isi-en.js, loaded only
// when a module slide or the chapter list is opened, so the app itself stays
// light. The SAME ids and words feed two things:
//   js/views/deck-modul.js  the slides,
//   js/modul/pengetahuan.js what "Tanya AI" knows (api/_guide.js),
// so an answer can never say something else than the slide it links to.
// Pure, no imports: the server and the tests read it too.
//
// To change ONE page (a feature got a new look or new steps): edit its entry
// under the same id in isi-id.js AND isi-en.js, replace its picture in
// assets/modul/<name>.webp, and if the picture's size or numbers changed, its
// line in GAMBAR below. Then run `node scripts/panduan-api.mjs`, which copies
// the words for the AI (api/_guideManual.js; tests/modul.test.mjs fails when
// that is forgotten). The slide and the search follow by themselves.
//
// jenis = how a page is laid out: langkah (steps + a picture), pasang (two
// pictures, each with its own steps), tabel, peranan (one role's working
// steps), centang (a checklist, `ke` = the chapter each row belongs to), urut
// (who does what, in order), galeri (phone pictures), kolom (three ways).
// peran = "semua" or the roles it is for. baris = rows in a table (long ones
// become two slides, susunSlides). buka = the page of the app it is about
// (js/modul/tujuan.js). tanpaAngka: the steps aren't matched with the numbers on the
// picture.
export const MODUL = [
  { id: "pahami", peran: "semua", gambar: "creator", slides: [
    { id: "apa-itu-brandlab", jenis: "tabel", peran: "semua", baris: 6, lebar: [46, 54] },
    { id: "fungsi-tiap-bagian", jenis: "tabel", peran: "semua", baris: 9, lebar: [16, 36, 28, 20], buka: "home" },
    { id: "perjalanan-satu-konten", jenis: "tabel", peran: "semua", baris: 8, lebar: [17, 38, 20, 25], buka: "creator" },
    { id: "siapa-mengerjakan-apa", jenis: "tabel", peran: "semua", baris: 7, lebar: [20, 52, 28] },
  ] },
  { id: "mulai", peran: "pemilik", gambar: "beranda", buka: "home", slides: [
    { id: "buat-brand-pertama", jenis: "langkah", peran: "pemilik", gambar: ["brand-baru"], tanpaAngka: true },
    { id: "kenalan-dengan-beranda", jenis: "langkah", peran: "semua", gambar: ["beranda"], buka: "home" },
    { id: "rencana-tujuh-hari-pertama", jenis: "centang", peran: "pemilik", ke: ["mybrand", "mybrand", "goals", "tim", "jadwal", "create", "report"] },
  ] },
  { id: "mybrand", peran: "pemilik admin", gambar: "mybrand", buka: "mybrand", slides: [
    { id: "dua-langkah-di-my-brand", jenis: "langkah", peran: "pemilik admin", gambar: ["mybrand"], buka: "mybrand" },
    { id: "tujuh-pertanyaan-brand-dna", jenis: "tabel", peran: "pemilik admin", baris: 7, lebar: [31, 29, 40], buka: "dna" },
    { id: "cara-mengisi-brand-dna", jenis: "langkah", peran: "pemilik admin", gambar: ["dna"], buka: "dna" },
    { id: "delapan-bagian-brand-book", jenis: "tabel", peran: "pemilik admin", baris: 8, lebar: [20, 46, 34], buka: "guidelines" },
    { id: "cara-mengisi-brand-book", jenis: "langkah", peran: "pemilik admin", gambar: ["book-color"], buka: "guidelines" },
    { id: "unduh-brand-book", jenis: "langkah", peran: "pemilik admin", gambar: ["book-review"], buka: "guidelines" },
  ] },
  { id: "goals", peran: "pemilik admin smm sales", gambar: "goals", buka: "goals", slides: [
    { id: "pilih-jenis-tujuan", jenis: "langkah", peran: "pemilik admin smm sales", gambar: ["goals"], tanpaAngka: true, buka: "goals" },
    { id: "level-di-tiap-jenis-tujuan", jenis: "tabel", peran: "pemilik admin smm sales", baris: 4, lebar: [18, 32, 50], buka: "goals" },
    { id: "buat-tujuan", jenis: "pasang", peran: "pemilik admin smm sales", gambar: ["goal-1", "goal-2"], buka: "goals" },
    { id: "baca-halaman-tujuan", jenis: "langkah", peran: "pemilik admin smm sales", gambar: ["goal-hal"], buka: "goals" },
    { id: "baca-pohon-target", jenis: "langkah", peran: "pemilik admin smm sales", gambar: ["goal-pohon"], buka: "goals" },
    { id: "jalankan-cara-goals", jenis: "langkah", peran: "pemilik admin smm sales", gambar: ["goal-cara"], buka: "goals" },
  ] },
  { id: "tim", peran: "semua", gambar: "tugas", slides: [
    { id: "bagi-peran-sesuai-jumlah-orang", jenis: "tabel", peran: "semua", baris: 6, lebar: [20, 36, 44] },
    { id: "yang-bisa-dilakukan-tiap-peran", jenis: "tabel", peran: "semua", baris: 10, matriks: true, lebar: [18, 14, 10, 12, 12, 9, 9, 16] },
    { id: "kalau-kamu-pemilik", jenis: "peranan", peran: "pemilik" },
    { id: "kalau-kamu-admin", jenis: "peranan", peran: "pemilik admin" },
    { id: "kalau-kamu-content-creator", jenis: "peranan", peran: "pemilik creator" },
    { id: "kalau-kamu-editor-sosmed", jenis: "peranan", peran: "pemilik smm" },
    { id: "kalau-kamu-sales", jenis: "peranan", peran: "pemilik sales" },
    { id: "kalau-kamu-klien", jenis: "tabel", peran: "klien pemilik", baris: 7, lebar: [30, 70] },
    { id: "undang-anggota", jenis: "langkah", peran: "pemilik", gambar: ["bagikan"], buka: "team" },
    { id: "atur-akses-satu-orang", jenis: "langkah", peran: "pemilik", gambar: ["akses"], tanpaAngka: true, buka: "team" },
    { id: "bagi-tugas", jenis: "langkah", peran: "pemilik admin", gambar: ["tugas-atur"], tanpaAngka: true, buka: "tasks" },
    { id: "pantau-dan-ubah-tugas", jenis: "langkah", peran: "pemilik admin", gambar: ["tugas"], buka: "tasks" },
    { id: "tugas-untuk-satu-konten", jenis: "langkah", peran: "pemilik admin", gambar: ["tugas-isi"], buka: "tasks" },
    { id: "yang-dilihat-anggota-tim", jenis: "langkah", peran: "creator smm admin sales", gambar: ["anggota-sinta"], buka: "home" },
    { id: "tugas-tercentang-sendiri", jenis: "tabel", peran: "semua", baris: 5, lebar: [18, 48, 34], buka: "tasks" },
    { id: "alur-video-dengan-editor", jenis: "urut", peran: "pemilik admin smm", buka: "creator" },
  ] },
  { id: "create", peran: "semua", gambar: "creator-feed", buka: "create", slides: [
    { id: "isi-halaman-create", jenis: "tabel", peran: "semua", baris: 7, lebar: [20, 54, 26], buka: "create" },
    { id: "buat-konten-baru", jenis: "pasang", peran: "pemilik admin creator smm", gambar: ["baru-1", "baru-2"], buka: "creator" },
    { id: "semua-konten-ada-di-creator", jenis: "langkah", peran: "semua", gambar: ["creator"], buka: "creator" },
    { id: "arti-setiap-status", jenis: "tabel", peran: "semua", baris: 7, lebar: [26, 38, 36], buka: "creator" },
    { id: "tahap-1-ide", jenis: "langkah", peran: "pemilik admin creator smm", gambar: ["creator-ide"], buka: "creator" },
    { id: "tahap-2-script", jenis: "langkah", peran: "pemilik admin creator smm", gambar: ["creator-script"], buka: "creator" },
    { id: "template-hook", jenis: "langkah", peran: "pemilik admin creator smm", gambar: ["hook"], tanpaAngka: true, buka: "creator" },
    { id: "tahap-3-syuting", jenis: "pasang", peran: "pemilik admin creator smm", gambar: ["kamera", "kamera-klip"], buka: "creator" },
    { id: "hubungkan-google-drive", jenis: "langkah", peran: "pemilik klien", gambar: ["drive"], tanpaAngka: true, buka: "creator" },
    { id: "tahap-4-edit", jenis: "langkah", peran: "pemilik admin creator smm", gambar: ["creator-edit"], buka: "creator" },
    { id: "cek-video-dan-minta-revisi", jenis: "langkah", peran: "pemilik admin smm", gambar: ["revisi"], buka: "creator" },
    { id: "setujui-video", jenis: "langkah", peran: "pemilik", gambar: ["mulai-review"], buka: "creator" },
    { id: "kirim-video-ke-klien", jenis: "langkah", peran: "pemilik klien", gambar: ["kirim-klien"], tanpaAngka: true, buka: "creator" },
    { id: "tahap-5-posting", jenis: "langkah", peran: "pemilik admin smm", gambar: ["creator-upload"], buka: "creator" },
    { id: "siap-upload", jenis: "langkah", peran: "pemilik klien smm", gambar: ["siap-upload"], tanpaAngka: true, buka: "ready" },
    { id: "brandlab-di-hp", jenis: "galeri", peran: "semua", gambar: ["hp-beranda", "hp-creator", "hp-kamera", "hp-upload"] },
  ] },
  { id: "jadwal", peran: "pemilik admin creator smm", gambar: "kalender", buka: "calendar", slides: [
    { id: "baca-kalender", jenis: "langkah", peran: "semua", gambar: ["kalender"], buka: "calendar" },
    { id: "cara-mengisi-jadwal", jenis: "tabel", peran: "pemilik admin creator smm", baris: 5, lebar: [22, 50, 28], buka: "calendar" },
    { id: "atur-jadwal-kerja", jenis: "langkah", peran: "pemilik admin creator smm", gambar: ["jadwal-kerja"], tanpaAngka: true, buka: "calendar" },
    { id: "seri", jenis: "langkah", peran: "pemilik admin creator smm", gambar: ["seri"], tanpaAngka: true, buka: "series" },
    { id: "tulisan-cepat", jenis: "langkah", peran: "pemilik admin creator smm", gambar: ["tulisan"], tanpaAngka: true, buka: "copy" },
  ] },
  { id: "chat", peran: "pemilik admin creator smm sales", gambar: "chat", slides: [
    { id: "cara-memakai-tanya-brandlab", jenis: "langkah", peran: "pemilik admin creator smm sales", gambar: ["chat"] },
    { id: "simpan-yang-berguna", jenis: "tabel", peran: "pemilik admin creator smm sales", baris: 3, lebar: [20, 16, 38, 26] },
    { id: "pertanyaan-yang-bagus", jenis: "tabel", peran: "pemilik admin creator smm sales", baris: 5, lebar: [20, 48, 32] },
  ] },
  { id: "report", peran: "pemilik admin smm", gambar: "report", buka: "report", slides: [
    { id: "isi-angka-konten", jenis: "langkah", peran: "pemilik admin creator smm", gambar: ["isi-angka"], tanpaAngka: true, buka: "list" },
    { id: "baca-halaman-report", jenis: "langkah", peran: "semua", gambar: ["report"], buka: "report" },
    { id: "arti-angka", jenis: "tabel", peran: "pemilik admin creator smm", baris: 5, lebar: [22, 40, 38], buka: "report" },
    { id: "dari-angka-ke-keputusan", jenis: "tabel", peran: "pemilik admin creator smm", baris: 6, lebar: [26, 38, 36], buka: "report" },
  ] },
  { id: "sales", peran: "pemilik admin sales", gambar: "sales", buka: "sales", slides: [
    { id: "catat-penjualan", jenis: "pasang", peran: "pemilik admin sales", gambar: ["sales-1", "sales-2"], buka: "sales" },
    { id: "baca-halaman-sales", jenis: "langkah", peran: "pemilik admin sales", gambar: ["sales"], buka: "sales" },
  ] },
  { id: "board", peran: "semua", gambar: "papan", buka: "board", slides: [
    { id: "mulai-dari-template", jenis: "langkah", peran: "pemilik admin creator smm", gambar: ["papan-1"], tanpaAngka: true, buka: "board" },
    { id: "bekerja-di-papan", jenis: "langkah", peran: "pemilik admin creator smm", gambar: ["papan"], buka: "board" },
  ] },
  { id: "rutin", peran: "semua", gambar: "anggota-sinta", slides: [
    { id: "rutinitas-tiap-peran", jenis: "tabel", peran: "semua", baris: 6, lebar: [17, 31, 28, 24] },
    { id: "contoh-satu-minggu", jenis: "tabel", peran: "semua", baris: 6, lebar: [17, 28, 28, 27] },
    { id: "tiga-cara-memakai-brandlab", jenis: "kolom", peran: "pemilik" },
  ] },
  { id: "akun", peran: "semua", gambar: "set-ingat", slides: [
    { id: "paket-dan-kredit-ai", jenis: "tabel", peran: "pemilik", baris: 7, lebar: [26, 74], buka: "plans" },
    { id: "nyalakan-pengingat", jenis: "langkah", peran: "semua", gambar: ["set-ingat"], tanpaAngka: true, buka: "reminders" },
    { id: "supaya-data-aman", jenis: "tabel", peran: "semua", baris: 6, lebar: [40, 60], buka: "trash" },
    { id: "tanya-jawab", jenis: "tabel", peran: "semua", baris: 9, lebar: [36, 64] },
    { id: "masih-bingung", jenis: "langkah", peran: "semua", gambar: ["menu"], tanpaAngka: true },
    { id: "arti-istilah", jenis: "tabel", peran: "semua", baris: 8, lebar: [15, 35, 14, 36] },
    { id: "siap-menjalankan-brandlab", jenis: "centang", peran: "pemilik", ke: ["mybrand", "goals", "tim", "jadwal", "create", "report"] },
  ] },
];

// Which picture has which numbers on it, in % of its width and height.
export const GAMBAR = {
  "creator": { w: 1120, h: 860, titik: {"1": [56.8, 14.6], "2": [62.9, 14.6], "3": [73.8, 14.6], "4": [1.2, 37.1], "5": [2.2, 44.3]} },
  "beranda": { w: 1120, h: 760, titik: {"1": [1.2, 4.2], "2": [3.8, 46.4], "3": [40.1, 32.1], "4": [83.9, 9.6], "5": [89.7, 9.6], "6": [96.6, 9.6]} },
  "brand-baru": { w: 480, h: 752, titik: {"1": [2.9, 34.9], "2": [2.9, 75.9], "3": [57.5, 95.2]} },
  "mybrand": { w: 1120, h: 760, titik: {"1": [32.7, 29.5], "2": [1.5, 65.8], "3": [49.7, 65.8]} },
  "dna": { w: 1120, h: 760, titik: {"1": [1.5, 32.5], "2": [1.5, 65.7], "3": [1.5, 76.3], "4": [1.5, 87.2], "5": [64.6, 35.7]} },
  "book-color": { w: 1120, h: 760, titik: {"1": [1.5, 34.0], "2": [1.5, 67.9], "3": [43.4, 46.2], "4": [71.8, 25.5]} },
  "book-review": { w: 1120, h: 760, titik: {"1": [1.5, 51.2], "2": [3.0, 65.1]} },
  "goals": { w: 1120, h: 760 },
  "goal-1": { w: 640, h: 680, titik: {"1": [2.2, 35.0], "2": [2.2, 49.0], "3": [2.2, 66.6], "4": [2.2, 96.0]} },
  "goal-2": { w: 640, h: 680, titik: {"5": [4.5, 86.0], "6": [2.2, 93.5]} },
  "goal-hal": { w: 1120, h: 760, titik: {"1": [43.5, 56.3], "2": [8.9, 51.6], "3": [7.8, 69.2]} },
  "goal-pohon": { w: 1120, h: 700, titik: {"1": [17.9, 42.1], "2": [80.9, 72.7], "3": [80.8, 89.3]} },
  "goal-cara": { w: 1120, h: 700, titik: {"1": [6.5, 10.4], "2": [6.8, 52.4], "3": [5.3, 67.3]} },
  "tugas": { w: 1120, h: 760, titik: {"1": [88.4, 45.3], "2": [27.0, 32.0], "3": [5.1, 91.8], "4": [80.7, 23.7]} },
  "bagikan": { w: 580, h: 676, titik: {"1": [2.4, 18.5], "2": [58.8, 18.5], "3": [78.3, 18.5], "4": [58.3, 53.5], "5": [79.3, 53.5]} },
  "akses": { w: 480, h: 752 },
  "tugas-atur": { w: 460, h: 490 },
  "tugas-isi": { w: 960, h: 728, titik: {"1": [1.5, 35.6], "2": [74.5, 23.1], "3": [63.9, 31.6], "4": [79.0, 95.0]} },
  "anggota-sinta": { w: 1120, h: 760, titik: {"1": [21.4, 27.9], "2": [3.8, 45.5]} },
  "creator-feed": { w: 620, h: 670 },
  "baru-1": { w: 820, h: 740, titik: {"1": [7.8, 25.9], "2": [22.7, 68.9], "3": [74.9, 86.1]} },
  "baru-2": { w: 820, h: 660, titik: {"4": [7.8, 37.0], "5": [7.8, 63.9], "6": [75.7, 76.5]} },
  "creator-ide": { w: 830, h: 605, titik: {"1": [4.7, 36.9], "2": [4.7, 64.6], "3": [4.7, 75.0]} },
  "creator-script": { w: 830, h: 625, titik: {"1": [14.2, 44.2], "2": [45.2, 36.6], "3": [4.7, 52.0], "4": [4.9, 63.2], "5": [71.9, 36.6]} },
  "hook": { w: 640, h: 780 },
  "kamera": { w: 462, h: 912, titik: {"2": [33.0, 89.8], "3": [77.0, 29.3], "4": [20.5, 77.5]} },
  "kamera-klip": { w: 336, h: 728, titik: {"5": [2.5, 60.0], "6": [2.5, 68.7], "7": [2.5, 79.1]} },
  "drive": { w: 480, h: 420 },
  "creator-edit": { w: 1030, h: 840, titik: {"1": [3.4, 37.0], "2": [40.7, 72.7], "3": [1.8, 88.1]} },
  "revisi": { w: 1030, h: 840, titik: {"1": [4.8, 7.0], "2": [43.2, 25.4], "3": [43.2, 40.5], "4": [74.0, 58.5], "5": [52.0, 74.4]} },
  "mulai-review": { w: 600, h: 1010, titik: {"1": [4.8, 95.5], "2": [49.2, 95.5]} },
  "kirim-klien": { w: 620, h: 556, titik: {"1": [37.7, 59.9], "2": [73.5, 93.5]} },
  "creator-upload": { w: 1030, h: 840, titik: {"1": [4.7, 36.7], "2": [68.2, 56.0], "3": [3.5, 45.2], "4": [5.4, 80.2], "5": [3.5, 86.5]} },
  "siap-upload": { w: 1120, h: 760 },
  "hp-beranda": { w: 390, h: 780 },
  "hp-creator": { w: 390, h: 780 },
  "hp-kamera": { w: 390, h: 780 },
  "hp-upload": { w: 390, h: 780 },
  "kalender": { w: 1120, h: 760, titik: {"1": [79.3, 32.6], "2": [58.5, 48.8], "3": [68.0, 23.7], "4": [53.9, 23.7], "5": [93.0, 32.9]} },
  "jadwal-kerja": { w: 480, h: 752 },
  "seri": { w: 1120, h: 500 },
  "tulisan": { w: 1120, h: 700 },
  "chat": { w: 1120, h: 760, titik: {"1": [25.5, 52.2], "2": [28.2, 94.3], "3": [74.6, 75.8]} },
  "report": { w: 1120, h: 760, titik: {"1": [1.5, 25.9], "2": [1.5, 31.8], "3": [4.5, 63.7], "4": [76.7, 16.6]} },
  "isi-angka": { w: 640, h: 752, titik: {"1": [5.5, 36.6], "2": [2.2, 55.8], "3": [80.5, 95.2]} },
  "sales": { w: 1120, h: 760, titik: {"1": [3.0, 30.5], "2": [50.4, 30.5], "3": [14.4, 56.6], "4": [5.4, 68.4]} },
  "sales-1": { w: 620, h: 630 },
  "sales-2": { w: 620, h: 746 },
  "papan": { w: 1120, h: 640, titik: {"1": [1.2, 42.8], "2": [60.0, 5.3], "3": [73.8, 5.4], "4": [83.5, 5.4]} },
  "papan-1": { w: 978, h: 612 },
  "set-ingat": { w: 1120, h: 560 },
  "menu": { w: 380, h: 440 },
};

export const gambarUrl = (nama) => `/assets/modul/${nama}.webp`;

// The roles of the module's filter, in the order of the role table. The keys
// are the app's own role presets (js/permissions.js) plus the owner.
export const PERAN = ["pemilik", "admin", "creator", "smm", "sales", "viewer", "klien"];

// "Cara membaca modul ini": where each role starts and what comes next. An id
// is a chapter or a page.
export const BACA = [
  { peran: "pemilik", dulu: ["pahami", "mulai", "mybrand", "goals", "tim"], lanjut: [] },
  { peran: "admin", dulu: ["pahami", "kalau-kamu-admin"], lanjut: ["create", "jadwal", "report"] },
  { peran: "creator", dulu: ["pahami", "kalau-kamu-content-creator"], lanjut: ["create", "jadwal"] },
  { peran: "smm", dulu: ["pahami", "kalau-kamu-editor-sosmed"], lanjut: ["create", "report"] },
  { peran: "sales", dulu: ["pahami", "kalau-kamu-sales"], lanjut: ["sales", "goals"] },
  { peran: "klien", dulu: ["kalau-kamu-klien"], lanjut: ["report"] },
];

// A table longer than this is two slides, so nobody has to scroll a deck.
const BARIS_MUAT = 6;

// Every module slide in order: how to read it, then per chapter an opening
// slide ("bab-<id>") and its pages. { id, bab, jenis, peran, page?, dari?,
// sampai?, bagian?, bagianDari? }; `page` = the entry in MODUL above.
export function susunSlides() {
  const out = [{ id: "cara-baca", bab: "cara", jenis: "cara", peran: "semua" }];
  for (const b of MODUL) {
    // The opening slide shows for everyone who has a page in the chapter.
    const roles = new Set(b.slides.flatMap((s) => s.peran.split(" ")));
    out.push({ id: `bab-${b.id}`, bab: b.id, jenis: "bab", peran: roles.has("semua") ? "semua" : [...roles].join(" "), page: b });
    for (const s of b.slides) {
      const base = { bab: b.id, jenis: s.jenis, peran: s.peran, page: s };
      if (s.jenis === "tabel" && !s.matriks && s.baris > BARIS_MUAT) {
        const half = Math.ceil(s.baris / 2);
        out.push({ ...base, id: s.id, dari: 0, sampai: half, bagian: 1, bagianDari: 2 });
        out.push({ ...base, id: `${s.id}-2`, dari: half, sampai: s.baris, bagian: 2, bagianDari: 2 });
      } else out.push({ ...base, id: s.id });
    }
  }
  return out;
}

export const MODUL_SLIDES = susunSlides();
const byId = new Map(MODUL_SLIDES.map((s) => [s.id, s]));
export const modulSlide = (id) => byId.get(id) || null;

// Which slide an id means: a page, a page's second half, or a chapter.
export function slideIdOf(id) {
  const k = String(id || "").trim().toLowerCase();
  if (byId.has(k)) return k;
  return byId.has(`bab-${k}`) ? `bab-${k}` : null;
}

// The role filter: no role chosen = everything.
export const untukPeran = (s, peran) => !peran || !s.peran || s.peran === "semua" || s.peran.split(" ").includes(peran);
