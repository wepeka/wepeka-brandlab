// Update Brandlab (owner, 2026-11-24: "mulai sekarang ada updates apapun
// sekecil apapun masuk di updates brandlab di pengumuman dan email sertakan
// tutorial dan screenshootnya").
//
// Every change people can notice gets one entry in UPDATES, written in the
// same commit as the change itself, so the post goes live with the feature
// and never before it:
//   { id: "YYYY-MM-DD-slug", kind: "feature"|"fix", title, body,
//     steps: ["…", "…"],                    the tutorial, one tap per line
//     images: [{ src: "/assets/announcements/<date>/….jpg", caption }],
//     link: "#/route", linkLabel }          where "Coba sekarang" goes
// tests/updates.test.mjs checks each one has a tutorial and screenshots
// that exist.
//
// After a deploy, api/cron/updates.js (every 10 minutes) posts each new
// entry to Pengumuman as announcements/upd-<id> — the page and its "Baru"
// dot pick it up live — and fixes a post whose entry was edited. Then,
// once a day between 09.00 and 20.00 WIB, everything posted since the last
// email goes out as ONE email (composeUpdatesEmail): one email a day at
// most, never one per small fix, and Resend's daily limit (shared with
// invoices and payment reminders) keeps room — at most MAIL_DAILY a day,
// the rest the next day, nobody twice.
//
// Pure: the cron does the reading and writing.

// Newest first: the first entry sits on top of Pengumuman. Pictures live in
// assets/announcements/<date>/ (1280×800 JPG, a phone shot on a 16:10 card).
const IMG = (name, caption) => ({ src: `/assets/announcements/2026-11-24/${name}.jpg`, caption });

export const UPDATES = [
  {
    id: "2027-01-02-balikin-tahap",
    kind: "feature",
    title: "Salah klik? Tahap konten bisa dibalikin",
    body: "Terlanjur menekan **Selesai editing** padahal videonya belum beres? Sekarang kontennya bisa kamu balikin ke tahap sebelumnya.\n\n- Begitu tahapnya pindah, ada tombol **Batalkan** di bawah layar\n- Lewat dari itu, di bagian bawah tiap tahap ada **Balikin ke Edit**, **Balikin ke Syuting**, dan seterusnya\n- Konten yang sudah dijadwalkan juga bisa dibalikin. Brandlab bertanya dulu, karena jadwalnya ikut dibatalkan\n- Kalau kamu bekerja bareng tim atau klien, tahap **Upload** baru kebuka setelah videonya disetujui. Cukup satu orang, kecuali kamu sudah memilih siapa saja yang harus menyetujui",
    steps: [
      "Buka **Create**, lalu **Creator**, dan pilih kontennya.",
      "Baru saja salah klik? Tekan **Batalkan** di pesan yang muncul di bawah layar.",
      "Pesannya sudah hilang? Geser ke bagian paling bawah, lalu tekan **Balikin ke Edit**.",
      "Videonya sudah siap? Tekan **Setujui**, dan tahap **Upload** langsung kebuka.",
    ],
    images: [
      { src: "/assets/announcements/2027-01-02/batalkan.jpg", caption: "Setelah Selesai editing ditekan, tombol Batalkan muncul di bawah layar." },
      { src: "/assets/announcements/2027-01-02/balikin-hp.jpg", caption: "Di HP juga bisa. Tekan Balikin ke Edit kalau videonya masih mau diubah." },
      { src: "/assets/announcements/2027-01-02/upload-terkunci.jpg", caption: "Videonya belum disetujui, jadi Upload masih terkunci." },
    ],
    link: "#/go/content/creator",
    linkLabel: "Buka Creator",
  },
  {
    id: "2027-01-02-thumbnail",
    kind: "feature",
    title: "Thumbnail: pasang sendiri, lalu unduh waktu mau upload",
    body: "Sekarang kamu bisa memasang thumbnail sendiri di langkah **Edit**, lalu mengunduhnya bareng videonya waktu mau upload.\n\n- Pilih gambar dari HP atau laptop. Di laptop, gambarnya juga bisa ditarik langsung ke kotaknya\n- Gambarnya langsung tampil dan langsung jadi thumbnail konten itu. Mau ganti atau hapus, tombolnya ada di sebelahnya\n- Tidak punya gambar? Berhentikan videonya di bagian yang bagus, lalu tekan **Pakai frame ini**\n- Di langkah **Upload** dan di **Siap Upload** ada tombol untuk mengunduh thumbnail. Nama filenya sudah pakai judul kontenmu\n- Kalau Google Drive kamu terhubung, gambar aslinya disimpan di sana, jadi yang diunduh tetap ukuran penuh. Tanpa Google Drive, ukurannya lebih kecil",
    steps: [
      "Buka **Create**, lalu **Creator**, dan pilih kontennya.",
      "Di langkah **Edit**, cari kotak **Thumbnail**, lalu tekan **Pilih gambar**.",
      "Mau diubah? Tekan **Ganti gambar**, **Pakai frame ini**, atau **Hapus**.",
      "Buka langkah **Upload**. Di bawah tombol video, tekan **Unduh thumbnail**. Di HP tombolnya bernama **Simpan thumbnail ke HP**.",
      "Waktu posting di Instagram, TikTok, atau YouTube, pakai gambar itu sebagai covernya.",
    ],
    images: [
      { src: "/assets/announcements/2027-01-02/thumbnail-edit.jpg", caption: "Kotak Thumbnail di langkah Edit." },
      { src: "/assets/announcements/2027-01-02/thumbnail-upload.jpg", caption: "Di langkah Upload, thumbnail diunduh di bawah videonya." },
      { src: "/assets/announcements/2027-01-02/thumbnail-hp.jpg", caption: "Di HP, tekan Simpan thumbnail ke HP." },
    ],
    link: "#/go/content/creator",
    linkLabel: "Buka Creator",
  },
  {
    id: "2027-01-01-about-brandlab",
    kind: "feature",
    title: "Pitch Deck ganti nama jadi About Brandlab",
    body: "Panduan Brandlab sekarang namanya **About Brandlab**, supaya langsung kelihatan isinya: kenapa Brandlab dibuat, dan cara memakainya dari awal sampai konten tayang.\n\nIsinya tetap sama. Halaman terakhir yang kamu baca juga masih tersimpan.",
    steps: [
      "Di Beranda, cari kotak kuning **About Brandlab**.",
      "Tekan kotaknya, lalu pilih **Mulai** atau **Daftar bab**.",
      "Bingung sesuatu? Tulis pertanyaanmu di kotak **Bingung? Tanya AI**.",
    ],
    images: [
      { src: "/assets/announcements/2027-01-01/about-brandlab-beranda.jpg", caption: "About Brandlab ada di Beranda, di kotak kuning yang dulu bernama Pitch Deck." },
    ],
    link: "#/go/deck",
    linkLabel: "Buka About Brandlab",
  },
  {
    id: "2026-12-31-kamera-macet",
    kind: "fix",
    title: "Kamera Brandlab: tombolnya tidak macet lagi",
    body: "Sebelumnya kamera Brandlab bisa berhenti di **Menyalakan kamera**, atau tombol **Rekam** tidak bisa dipencet lagi setelah **Stop**. Sekarang selalu ada tombol yang bisa kamu tekan.\n\n- Kalau kamera lagi sibuk atau menolak, Brandlab mencoba lagi sendiri sebelum menampilkan pesan\n- Ada telepon masuk atau kamu pindah aplikasi waktu merekam? Klip yang sudah direkam tetap tersimpan, dan kameranya menyala lagi sendiri\n- Ketukan dobel di tombol **Rekam** tidak lagi langsung menghentikan rekaman\n- Kalau tetap gagal, pesannya sekarang menyebut kodenya. Kirim screenshot-nya ke kami supaya cepat dibantu",
    steps: [
      "Tutup halaman Brandlab yang masih terbuka, lalu buka lagi supaya dapat versi barunya.",
      "Buka **Create**, lalu **Creator**, dan pilih kontennya. Di langkah **Syuting**, tekan **Rekam di sini**.",
      "Kalau browser bertanya soal kamera dan mikrofon, tekan **Izinkan**.",
      "Kalau muncul tulisan **Kameranya belum menjawab**, tutup aplikasi lain yang memakai kamera, lalu tekan **Coba lagi**.",
    ],
    images: [
      { src: "/assets/announcements/2026-12-31/kamera-rekam.jpg", caption: "Setelah Stop, klipnya masuk ke barisan dan tombol Rekam siap lagi." },
      { src: "/assets/announcements/2026-12-31/kamera-belum-menjawab.jpg", caption: "Kalau kameranya belum menyala, kamu bisa tekan Coba lagi atau Kembali." },
    ],
    link: "#/go/content/creator",
    linkLabel: "Buka Creator",
  },
  {
    id: "2026-12-30-tugas-semua-akun",
    kind: "feature",
    title: "Tugas sekarang ada di semua akun",
    body: "Kerja sendiri juga bisa pakai **Tugas**. Semua konten yang perlu kamu kerjakan terkumpul di satu daftar, dari tanggal yang paling dekat, jadi kamu tahu mana yang harus dikerjakan dulu.\n\n- Tiap konten menunjukkan langkah berikutnya: naskah, syuting, edit, atau upload\n- Konten yang telat ada paling atas\n- Kerjaan di luar konten, misalnya beli lampu, bisa ditambah sendiri\n- Di Beranda ada tab **Tugasmu** di sebelah langkah hari ini\n- Mengajak tim? Daftarnya otomatis jadi **Tugas Tim** dan kontennya bisa dibagi per orang",
    steps: [
      "Buka **Create**, lalu pilih **Tugas**.",
      "Lihat **Kerjakan sekarang**. Klik kontennya untuk membaca isinya, lalu tekan **Buka di Creator** untuk mengerjakannya.",
      "Tekan **Tambah tugas** untuk kerjaan di luar konten. Isi tanggalnya kalau ada tenggat.",
      "Centang tugas itu kalau sudah beres. Konten pindah sendiri begitu tahapnya selesai.",
      "Buka **Beranda** dan tekan **Tugasmu** untuk melihat daftar yang sama.",
      "Mau dikerjakan bareng? Tekan **Undang tim** di bawah daftar.",
    ],
    images: [
      { src: "/assets/announcements/2026-12-18/tugas-sendiri.jpg", caption: "Daftar kerjaanmu, dari tanggal yang paling dekat." },
      { src: "/assets/announcements/2026-12-18/tugas-sendiri-beranda.jpg", caption: "Tab Tugasmu di Beranda, di sebelah langkah hari ini." },
      { src: "/assets/announcements/2026-12-18/tugas-sendiri-hp.jpg", caption: "Daftar yang sama di HP." },
    ],
    link: "#/go/content/tugas",
    linkLabel: "Buka Tugas",
  },
  {
    id: "2026-12-30-creator-sampul",
    kind: "feature",
    title: "Creator lebih gampang dilihat",
    body: "Konten yang belum punya video sekarang punya cover sendiri: judulnya tampil besar di tengah, dan warnanya mengikuti tahapnya. Jadi dari jauh kamu sudah tahu itu konten apa dan sampai mana, bukan cuma tulisan Ide atau Script.\n\n- Ikon kecil di pojok kanan atas menunjukkan tahapnya, jadi sekilas kamu tahu mana yang masih script dan mana yang perlu dicek\n- **Semua konten** dan **Statistik** jadi tombol di atas, tidak lagi di dalam menu\n- Kotak pencarian jadi ikon di kanan atas, dan terbuka waktu ditekan\n- Klien yang kamu undang melihat semua tahap, dari **Ide** sampai **Sudah tayang**. Video yang menunggu mereka ditulis **Perlu dicek**, dan yang masih dikerjakan ditulis **Sedang dibuat**",
    steps: [
      "Buka **Create**, lalu **Creator**. Konten yang belum punya video tampil dengan judulnya.",
      "Tekan **Statistik** di atas untuk melihat angkanya, dan **Semua konten** untuk kembali.",
      "Tekan ikon cari di kanan atas, lalu ketik kode, judul, atau caption.",
      "Lihat warnanya: kuning berarti **Ide**, biru **Script**, oranye **Syuting**, ungu **Edit**. Warnanya ganti sendiri waktu kontennya lanjut ke tahap berikutnya.",
    ],
    images: [
      { src: "/assets/announcements/2026-12-30/creator-sampul.jpg", caption: "Judul jadi cover. Tahapnya kelihatan dari warna dan ikon di pojok kanan atas." },
      { src: "/assets/announcements/2026-12-30/creator-cari.jpg", caption: "Tekan ikon cari, lalu ketik." },
      { src: "/assets/announcements/2026-12-30/creator-tombol-hp.jpg", caption: "Di HP tombolnya sama, tepat di bawah judul." },
    ],
    link: "#/go/content/creator",
    linkLabel: "Buka Creator",
  },
  {
    id: "2026-12-30-kamera-klip",
    kind: "feature",
    title: "Kamera Brandlab: rekam klip demi klip",
    body: "Sekarang kamu bisa syuting per potongan langsung di Brandlab. Tiap kali kamu tekan **Stop**, klipnya masuk ke barisan di bawah layar dan kamu bisa langsung merekam klip berikutnya, tanpa buka galeri.\n\n- Tampilan kameranya dibuat seperti kamera HP: satu tombol merah besar, dan naskahmu jalan di bagian atas\n- **Jeda** lalu **Lanjut** langsung merekam lagi, tanpa hitungan 3 2 1\n- Suara tetap pas dengan gambar walau dijeda berkali-kali. Di iPhone, sebelumnya suara bisa makin telat tiap kali dijeda\n- Mau ada waktu untuk siap-siap? Nyalakan **Timer** 3, 5, atau 10 detik. Pilihanmu diingat\n- Tiap klip bisa ditonton, diulang, dihapus, dan digeser urutannya\n- Selesai syuting, simpan semuanya jadi satu video atau sebagai klip terpisah\n- Kalau halamannya tertutup di tengah rekaman, klip yang sudah direkam tetap ada waktu kontennya dibuka lagi di HP atau laptop yang sama",
    steps: [
      "Buka **Create**, lalu **Creator**, dan pilih kontennya. Di langkah **Syuting**, tekan **Rekam di sini**.",
      "Tekan **Rekam**, baca naskahnya, lalu tekan **Stop**. Klip pertamamu muncul di bawah layar.",
      "Tekan **Rekam** lagi untuk klip berikutnya. Mau berhenti sebentar di tengah klip? Tekan **Jeda**, lalu **Lanjut**.",
      "Kalau butuh waktu untuk siap-siap, tekan **Timer** dan pilih 3, 5, atau 10 detik.",
      "Tekan **Selesai**. Tonton klipnya, atur urutannya, lalu tekan **Simpan** dan pilih satu video atau klip terpisah.",
    ],
    images: [
      { src: "/assets/announcements/2026-12-30/kamera-rekam.jpg", caption: "Tekan Rekam di sini, lalu Rekam. Naskahnya jalan sendiri di atas." },
      { src: "/assets/announcements/2026-12-30/kamera-klip.jpg", caption: "Klipnya terkumpul di bawah layar. Setelah Selesai, simpan jadi satu video atau terpisah." },
      { src: "/assets/announcements/2026-12-30/kamera-timer.jpg", caption: "Timer 3, 5, atau 10 detik, kalau kamu mau." },
      { src: "/assets/announcements/2026-12-30/kamera-laptop.jpg", caption: "Di laptop caranya sama. Spasi untuk mulai dan stop." },
    ],
    link: "#/go/content/creator",
    linkLabel: "Buka Creator",
  },
  {
    id: "2026-12-30-menu-akun-sambungan",
    kind: "feature",
    title: "Pengaturan, Google Drive, dan login sekarang lebih gampang dicari",
    body: "Titik tiga di kanan atas sekarang jadi inisial namamu, di tempat yang sama. Pengaturan ada di paling atas menunya.\n\n- Menu baru **Sambungan**: lihat apakah Google Drive sudah tersambung, sambungkan, atau putuskan dari situ\n- Tombol Google Drive di Creator tetap ada\n- Halaman masuk lebih ringkas: Google, atau email dan password. **Daftar gratis** langsung membuka halaman buat akun\n- Di HP, nama brand di atas terbaca utuh, dan halaman Pengaturan pas di layar\n- Undangan untuk klien sekarang mengajak melihat konten, bukan bergabung ke tim",
    steps: [
      "Klik inisial namamu di kanan atas.",
      "Pilih **Sambungan (Drive, Instagram)**.",
      "Di baris Google Drive, tekan **Sambungkan**, lalu ikuti halaman Google sampai selesai.",
      "Mau berhenti atau ganti akun Google? Tekan **Putuskan**, lalu sambungkan lagi. Videomu tetap ada di Google Drive.",
    ],
    images: [
      { src: "/assets/announcements/2026-12-30/menu-akun.jpg", caption: "Klik inisial namamu di kanan atas untuk membuka akun dan Pengaturan." },
      { src: "/assets/announcements/2026-12-30/sambungan.jpg", caption: "Sambungan: Google Drive dan Instagram di satu tempat." },
      { src: "/assets/announcements/2026-12-30/menu-akun-hp.jpg", caption: "Di HP: menu akun dan Kelola Brand." },
      { src: "/assets/announcements/2026-12-30/masuk-brandlab.jpg", caption: "Halaman masuk yang baru." },
    ],
    link: "#/settings/meta",
    linkLabel: "Buka Sambungan",
  },
  {
    id: "2026-12-30-pitch-deck-panduan",
    kind: "feature",
    title: "About Brandlab: panduan lengkap yang bisa ditanya",
    body: "Bingung mau mulai dari mana? Buka **About Brandlab** (dulu namanya Pitch Deck). Isinya sekarang bukan cuma perkenalan, tapi juga cara memakai Brandlab dari awal sampai konten tayang: 13 bab dengan gambar layar aslinya.\n\n- **Tanya AI**: tulis pertanyaanmu, jawabannya diambil dari panduan ini, lengkap dengan tombol ke halaman yang dimaksud\n- Bertanya soal cara pakai Brandlab tidak memakai kredit AI, sampai 40 pertanyaan sehari\n- **Daftar bab** bisa dicari, dan bisa disaring sesuai peranmu: pemilik, Admin, Content Creator, Editor & Sosmed, Sales, atau klien\n- Halaman terakhir yang kamu baca diingat, jadi besok tinggal lanjut\n- Ada tombol untuk langsung membuka bagian yang sedang dijelaskan",
    steps: [
      "Di Beranda, tekan **About Brandlab**.",
      "Tulis pertanyaanmu di kotak **Bingung? Tanya AI**, misalnya \"gimana cara undang tim?\", lalu tekan tombol kirim.",
      "Baca jawabannya, lalu tekan **Lihat halamannya** untuk melihat gambarnya.",
      "Mau baca sendiri? Tekan **Daftar bab**, pilih peranmu di **Tampilkan untuk**, lalu pilih halamannya.",
      "Belum terjawab? Tekan **Tanya tim Wepeka di WhatsApp**.",
    ],
    images: [
      { src: "/assets/announcements/2026-12-30/deck-pembuka.jpg", caption: "Halaman pertama About Brandlab, dengan kotak Tanya AI." },
      { src: "/assets/announcements/2026-12-30/deck-tanya-ai.jpg", caption: "Jawabannya singkat, dengan tombol ke halaman panduan dan ke aplikasinya." },
      { src: "/assets/announcements/2026-12-30/deck-halaman.jpg", caption: "Tiap halaman: gambar layar aslinya dan langkahnya, nomornya sama." },
      { src: "/assets/announcements/2026-12-30/deck-daftar-bab.jpg", caption: "Daftar bab bisa dicari dan disaring sesuai peranmu." },
      { src: "/assets/announcements/2026-12-30/deck-hp.jpg", caption: "Di HP isinya sama." },
    ],
    link: "#/go/deck",
    linkLabel: "Buka About Brandlab",
  },
  {
    id: "2026-12-30-creator-satu-layar",
    kind: "feature",
    title: "Creator dan Antrean Video sekarang jadi satu",
    body: "Semua konten brand kamu ada di satu layar **Creator**, dari ide sampai sudah tayang. Antrean Video tidak lagi terpisah, jadi tahapnya selalu sama di mana pun kamu melihatnya.\n\n- Satu baris tahap: Ide, Script, Syuting, Edit, Perlu dicek, Dicek klien, Perlu revisi, Siap upload, Terjadwal, Sudah tayang\n- Tiap tahap punya warna sendiri, dan warnanya sama di Kalender\n- **Mulai review** membuka video yang menunggu kamu cek, lalu **Berikutnya** untuk video selanjutnya\n- Waktu kembali ke daftar, kamu tetap di posisi terakhir, tidak mulai dari atas lagi\n- Volume video bisa diatur waktu review\n- **Statistik** ada di sebelah **Semua konten**. Saringan tanggal dan seri ada di tombol saringan di kanan atas\n- Video yang sudah disetujui dan tinggal diposting ada di **Siap Upload**",
    steps: [
      "Buka **Create**, lalu **Creator**.",
      "Klik salah satu tahap, misalnya **Perlu dicek**, untuk melihat konten di tahap itu saja. Klik **Semua** untuk kembali.",
      "Tekan **Mulai review** untuk menonton video yang menunggu kamu cek.",
      "Setujui atau tulis catatan, lalu tekan **Berikutnya** di bawah untuk pindah ke video selanjutnya.",
      "Tekan tombol saringan di kanan atas untuk menyaring per tanggal atau seri, atau mengganti tampilan jadi **Daftar**.",
    ],
    images: [
      { src: "/assets/announcements/2026-12-30/creator-semua.jpg", caption: "Semua konten di satu layar, dengan tahapnya di baris atas." },
      { src: "/assets/announcements/2026-12-30/creator-tahap.jpg", caption: "Klik satu tahap untuk melihat konten di tahap itu saja." },
      { src: "/assets/announcements/2026-12-30/creator-lainnya.jpg", caption: "Tombol saringan di kanan atas: tanggal, seri, tampilan, dan pengaturan." },
      { src: "/assets/announcements/2026-12-30/creator-hp.jpg", caption: "Di HP, geser baris tahapnya ke samping." },
    ],
    link: "#/go/content/creator",
    linkLabel: "Buka Creator",
  },
  {
    id: "2026-12-30-persetujuan-per-akun",
    kind: "feature",
    title: "Atur siapa saja yang harus menyetujui video",
    body: "Kalau brand kamu dikerjakan bareng tim atau klien, sekarang kamu bisa memilih akun mana saja yang harus menyetujui. Video baru jadi final setelah semuanya setuju.\n\n- Nama yang sudah menyetujui dan yang belum kelihatan di samping videonya\n- Video yang sudah disetujui tetap bisa dikomentari, dan komentar tidak membatalkan persetujuan\n- Persetujuan bisa dibatalkan selama videonya belum dijadwalkan\n- Kalau tidak diatur, caranya tetap seperti sebelumnya: cukup satu persetujuan",
    steps: [
      "Buka **Create**, lalu **Creator**, dan tekan tombol saringan di kanan atas.",
      "Pilih **Persetujuan**, centang akun yang harus menyetujui, lalu tekan **Simpan**. Ini bisa dilakukan pemilik brand dan Admin.",
      "Buka video yang perlu dicek. Di sampingnya kelihatan siapa yang sudah dan belum menyetujui.",
      "Tekan **Setujui**. Kalau masih ada yang belum, videonya menunggu sampai semuanya setuju.",
      "Mau menambah sesuatu setelah disetujui? Tulis di **Komentar**, lalu tekan **Kirim komentar**.",
    ],
    images: [
      { src: "/assets/announcements/2026-12-30/persetujuan-atur.jpg", caption: "Centang akun yang harus menyetujui setiap video." },
      { src: "/assets/announcements/2026-12-30/persetujuan-video.jpg", caption: "Satu sudah setuju, satu lagi belum." },
      { src: "/assets/announcements/2026-12-30/persetujuan-final.jpg", caption: "Semua sudah setuju, lengkap dengan nama dan jamnya." },
    ],
    link: "#/go/content/creator",
    linkLabel: "Buka Creator",
  },
  {
    id: "2026-12-30-cek-dobel",
    kind: "feature",
    title: "Cek sekali lagi sebelum video diposting",
    body: "Supaya tidak ada video yang salah tempat atau terposting dua kali, Brandlab sekarang memperlihatkan videonya sekali lagi sebelum kamu mengunduh, menjadwalkan, atau mengirimnya ke klien.\n\n- Judul, versi, dan tanggal tayangnya tampil di samping video\n- Kalau file yang sama persis juga ada di konten lain, Brandlab memberi tahu di konten mana\n- Waktu upload file yang sudah pernah dipakai, ada peringatannya juga",
    steps: [
      "Buka konten yang sudah **Siap upload**, lalu tekan **Unduh video**.",
      "Tonton videonya dan cocokkan dengan judul di sampingnya.",
      "Kalau ada tulisan **Video yang sama persis juga ada di**, cek dulu konten yang disebut.",
      "Sudah benar? Centang **Sudah aku tonton, videonya cocok dengan judul ini**, lalu lanjutkan.",
    ],
    images: [{ src: "/assets/announcements/2026-12-30/cek-dobel.jpg", caption: "Di contoh ini, video yang sama ternyata juga ada di konten lain." }],
    link: "#/go/content/upload",
    linkLabel: "Buka Siap Upload",
  },
  {
    id: "2026-12-30-tanya-kerjaan",
    kind: "feature",
    title: "Tanya Brandlab soal revisi dan syuting",
    body: "**Tanya Brandlab** sekarang tahu kondisi semua konten di brand kamu, jadi kamu tidak perlu membuka satu per satu.\n\n- Revisi apa saja yang belum beres, di konten mana, dan di detik berapa\n- Video yang masih menunggu persetujuan, dan siapa yang belum menyetujui\n- Hari ini hari syuting atau bukan, dan konten apa yang perlu disyuting\n- Apa saja yang siap upload dan mana yang sudah lewat jadwal",
    steps: [
      "Tekan tombol **Tanya Brandlab** di kanan bawah.",
      "Pilih **Revisi apa aja yang belum beres?**, atau tulis pertanyaanmu sendiri, misalnya “hari ini syuting apa aja?”",
      "Kalau ada tombol di bawah jawabannya, tekan untuk langsung membuka kontennya.",
    ],
    images: [{ src: "/assets/announcements/2026-12-30/tanya-kerjaan.jpg", caption: "Tulis pertanyaannya seperti ngobrol biasa." }],
    link: "#/go/content/creator",
    linkLabel: "Buka Creator",
  },
  {
    id: "2026-12-29-hubungkan-drive",
    kind: "fix",
    title: "Menghubungkan Google Drive sekarang ada petunjuknya",
    body: "Kalau di halaman izin Google yang tertekan **Batal**, Drive tidak terhubung, dan sebelumnya Brandlab tidak memberi tahu kenapa.\n\n- Halaman Google sekarang menulis **Wepeka Brandlab**, bukan lagi wepeka.com\n- Sebelum halaman Google terbuka, ada petunjuk singkat tombol mana yang ditekan\n- Kalau belum berhasil, Brandlab bilang alasannya dan ada tombol **Coba lagi**\n- Berlaku untuk pemilik brand dan untuk klien yang kamu undang",
    steps: [
      "Buka **Create**, lalu **Creator**, tekan tombol saringan di kanan atas, dan pilih **Hubungkan Google Drive**. Klien yang kamu undang menekan tombol yang sama di halaman Creator akunnya sendiri.",
      "Baca petunjuknya, lalu tekan **Lanjut ke Google**.",
      "Pilih akun Google yang mau dipakai menyimpan video, lalu tekan **Lanjutkan**, jangan Batal.",
      "Kalau ada kotak izin Google Drive, centang dulu, baru tekan **Lanjutkan**.",
      "Kembali di Brandlab, alamat Drive-mu tampil di menu yang sama. Kalau muncul **Drive belum terhubung**, tekan **Coba lagi**.",
    ],
    images: [
      { src: "/assets/announcements/2026-12-29/drive-petunjuk.jpg", caption: "Petunjuk singkat sebelum halaman Google terbuka." },
      { src: "/assets/announcements/2026-12-29/drive-coba-lagi-hp.jpg", caption: "Kalau belum terhubung, alasannya jelas dan bisa langsung dicoba lagi." },
      { src: "/assets/announcements/2026-12-30/creator-lainnya.jpg", caption: "Sudah terhubung: alamat Drive tampil di menu saringan." },
    ],
    link: "#/go/content/creator",
    linkLabel: "Buka Creator",
  },
  {
    id: "2026-12-18-tugas-widget",
    kind: "feature",
    title: "Tugas Tim: lihat isi kontennya dulu, baru pilih orangnya",
    body: "Klik konten di **Tugas Tim** dan semuanya ada di satu jendela: ide, script, video referensi, lalu siapa yang mengerjakan. Di bawah tiap nama ada tempat untuk catatan, jadi orangnya tahu persis harus apa, misalnya siapa yang tampil di video.\n\n- Script bisa dibaca lengkap dan referensi bisa langsung ditonton\n- Pilihan orang dan catatan tersimpan sendiri\n- Orang yang ditugaskan melihat catatannya di Beranda, di atas script, dan di Creator\n- Satu tombol untuk membuka konten itu di Creator\n- Pemilik brand melihat semua tugas yang dibagikan di Beranda, lengkap dengan nama orangnya\n- Ikut di beberapa brand? Semua tugasmu juga tampil di halaman daftar brand\n- Di **Antrean Video**, orang yang punya tugas langsung melihat videonya sendiri. Tekan **Semua video** untuk melihat sisanya",
    steps: [
      "Buka **Create**, lalu **Tugas**, dan klik salah satu konten.",
      "Baca ide dan script-nya. Tekan **Lihat semua** untuk script lengkap, atau klik video referensinya untuk menonton.",
      "Di **Siapa yang mengerjakan?**, pilih orang untuk tiap bagian.",
      "Tulis catatan di bawah namanya. Untuk **Syuting**, tulis siapa yang tampil di video.",
      "Kalau kontennya sudah lewat bagian itu, kontennya kembali ke tahap tersebut supaya jadi tugas orangnya. Tekan **Batalkan** kalau tidak perlu.",
      "Buka **Beranda** untuk melihat semua tugas di kotak **Tugas tim**. Tekan tab di sebelahnya untuk langkah hari ini.",
      "Tekan **Buka di Creator** kalau mau mengubah isi kontennya.",
    ],
    images: [
      { src: "/assets/announcements/2026-12-18/tugas-isi.jpg", caption: "Isi konten di kiri, orang dan catatannya di kanan." },
      { src: "/assets/announcements/2026-12-18/tugas-isi-hp.jpg", caption: "Yang dilihat orang yang ditugaskan: catatannya ada paling atas." },
      { src: "/assets/announcements/2026-12-18/tugas-tim-beranda.jpg", caption: "Beranda pemilik brand: semua tugas yang dibagikan dan siapa yang mengerjakan." },
    ],
    link: "#/go/content/tugas",
    linkLabel: "Buka Tugas Tim",
  },
  {
    id: "2026-12-18-tugas-tim",
    kind: "feature",
    title: "Tugas Tim: siapa mengerjakan apa, langsung kelihatan",
    body: "Sekarang kamu bisa membagi kerjaan konten ke anggota tim. Tiap konten punya 4 bagian: **Naskah**, **Syuting**, **Edit**, dan **Upload**. Begitu satu bagian selesai, konten itu pindah sendiri ke orang berikutnya.\n\n- Atur sekali siapa yang biasanya mengerjakan tiap bagian, semua konten langsung ikut\n- Titip catatan per bagian, misalnya jam dan angle untuk take\n- Anggota tim melihat daftar tugasnya di Beranda, dan tercentang sendiri saat videonya masuk atau posting-nya dijadwalkan\n- Semua orang tetap bisa melihat semua konten",
    steps: [
      "Buka **Create**, lalu pilih **Tugas**. Belum punya anggota tim? Tekan **Undang tim** di bawah daftarnya dulu.",
      "Di kotak **Biasanya dikerjakan oleh**, tekan **Atur**, pilih orang untuk tiap bagian, lalu **Simpan**.",
      "Ada konten yang dikerjakan orang lain? Centang kontennya, tekan **Tugaskan**, lalu ganti orangnya.",
      "Tekan **Tambah catatan** kalau ada pesan untuk orang itu.",
      "Untuk kerjaan di luar konten, misalnya beli lampu, tekan **Tambah tugas**.",
      "Cari lewat kode, judul, atau nama orang, dan lihat **Per minggu** atau **Per bulan**.",
    ],
    images: [
      { src: "/assets/announcements/2026-12-18/tugas-semua.jpg", caption: "Semua konten per minggu, lengkap dengan siapa mengerjakan bagian apa." },
      { src: "/assets/announcements/2026-12-18/tugas-catatan.jpg", caption: "Pilih orang untuk tiap bagian dan titip catatan." },
      { src: "/assets/announcements/2026-12-18/tugas-beranda.jpg", caption: "Yang dilihat anggota tim di Beranda: daftar tugasnya sendiri." },
      { src: "/assets/announcements/2026-12-18/tugas-beranda-hp.jpg", caption: "Daftar yang sama di HP." },
    ],
    link: "#/go/content/tugas",
    linkLabel: "Buka Tugas Tim",
  },
  {
    id: "2026-12-18-preview-kalender",
    kind: "feature",
    title: "Klik konten di Kalender, isinya langsung kelihatan",
    body: "Sekarang kamu tidak perlu membuka konten satu per satu. Klik konten di Kalender untuk melihat tahapnya, tanggal tayang, ide, script, caption, dan siapa yang mengerjakan.",
    steps: [
      "Buka **Create**, lalu **Kalender**.",
      "Klik salah satu konten. Ringkasannya muncul di tengah layar.",
      "Tekan **Buka di Creator** untuk mengubah isinya, atau **Hapus dari kalender** kalau batal tayang.",
    ],
    images: [{ src: "/assets/announcements/2026-12-18/kalender-preview.jpg", caption: "Ringkasan konten dari Kalender: tahap, tanggal, isi, dan siapa yang mengerjakan." }],
    link: "#/go/content/calendar",
    linkLabel: "Buka Kalender",
  },
  {
    id: "2026-12-18-cari-antrean",
    kind: "feature",
    title: "Cari video di Antrean Video",
    body: "Antrean Video sekarang punya kotak cari. Ketik kode video, judul, atau potongan caption, dan yang cocok langsung muncul.",
    steps: [
      "Buka **Create**, lalu **Antrean Video**.",
      "Ketik di kotak **Cari kode, judul, atau caption**. Kode boleh tanpa tanda strip, misalnya KP8.",
      "Hapus tulisannya untuk melihat semua video lagi.",
    ],
    images: [{ src: "/assets/announcements/2026-12-18/antrean-cari.jpg", caption: "Ketik satu kata, videonya langsung ketemu." }],
    link: "#/go/content/antrean",
    linkLabel: "Buka Antrean Video",
  },
  {
    id: "2026-12-05-script-milik-sendiri",
    kind: "fix",
    title: "Script tidak lagi tertimpa script konten lain",
    body: "Di brand yang dikerjakan bareng tim, script satu konten bisa masuk ke konten lain kalau Create dibuka dari Kalender atau Antrean lalu kamu pindah konten lewat daftar. Sekarang kotak Script selalu tersambung ke konten yang sedang kamu buka.",
    steps: [
      "Buka **Create**, lalu pilih konten dari daftar di kiri.",
      "Tulis di kotak **Script**, lalu pindah ke konten lain. Script tiap konten tetap miliknya sendiri.",
    ],
    images: [{ src: "/assets/announcements/2026-12-05/script-milik-sendiri.jpg", caption: "Kotak Script di Create: isinya hanya milik konten yang sedang dibuka." }],
    link: "#/go/content/creator",
    linkLabel: "Buka Create",
  },
  {
    id: "2026-11-24-antrean-video",
    kind: "feature",
    title: "Antrean Video sekarang bisa dipakai semua akun",
    body: "Taruh video yang sudah jadi di Antrean Video, langsung di brand kamu. Videonya disimpan di Google Drive kamu sendiri.\n\n- Tiap konten punya kode video (misalnya KP-6), jadi gampang dicari\n- Tulis catatan revisi tepat di detik yang mau diubah\n- Status kelihatan jelas: Belum ada video, Perlu dicek, Direvisi, Siap, Terjadwal, Sudah tayang",
    steps: [
      "Buka **Create**, lalu pilih **Antrean Video**.",
      "Pertama kali, tekan **Hubungkan Google Drive** dan pilih akun Google kamu. Cukup sekali.",
      "Buka kontennya, lalu tekan **Pilih video** (atau seret file MP4/MOV ke kotaknya).",
      "Putar videonya. Berhenti di bagian yang mau diubah, tulis catatannya, lalu tekan **Tambah catatan**.",
      "Sudah oke? Tekan **Setujui**. Videonya pindah ke **Siap upload**.",
    ],
    images: [
      IMG("antrean-galeri", "Semua video brand kamu di satu galeri, lengkap dengan statusnya."),
      IMG("antrean-catatan", "Catatan revisi menempel di detik videonya (di sini 0:04)."),
    ],
    link: "#/go/content/antrean",
    linkLabel: "Buka Antrean Video",
  },
  {
    id: "2026-11-24-siap-upload",
    kind: "feature",
    title: "Siap upload: video, caption, dan thumbnail di satu tempat",
    body: "Di Antrean Video sekarang ada tab **Siap upload**. Semua yang kamu butuhkan buat posting ada di satu kartu, jadi tidak perlu bolak-balik.\n\n- Unduh video final (di HP: langsung simpan ke galeri)\n- Salin caption dan hashtag sekali ketuk\n- Unduh atau ganti thumbnail\n- Tandai **Sudah tayang** setelah diposting",
    steps: [
      "Buka **Antrean Video**, lalu pilih tab **Siap upload**.",
      "Tekan **Unduh video**. Di HP, tekan **Simpan video ke HP** supaya masuk ke galeri.",
      "Tekan **Unduh thumbnail** untuk sampulnya, atau **Ganti thumbnail** kalau mau pakai gambar lain.",
      "Tekan **Salin caption** dan **Salin hashtag**, lalu tempel waktu posting di Instagram.",
      "Setelah tayang, tekan **Sudah tayang**. Kalau mau, tempel link postingannya lewat **Tambah link postingan**.",
    ],
    images: [
      IMG("siap-upload", "Tab Siap upload di laptop."),
      IMG("siap-upload-hp", "Di HP: Simpan video ke HP, lalu salin caption."),
    ],
    link: "#/go/content/antrean",
    linkLabel: "Buka Siap upload",
  },
  {
    id: "2026-11-24-create-upload",
    kind: "feature",
    title: "Di Create juga bisa unduh video dan upload",
    body: "Kalau kamu kerja dari **Creator**, tidak perlu pindah ke Antrean Video. Di tahap **Upload**, video final, thumbnail, judul, dan caption sudah siap diambil.",
    steps: [
      "Buka **Create**, lalu **Creator**, dan pilih kontennya.",
      "Pilih tahap **5 Upload** di bagian atas.",
      "Tekan **Unduh video**, **Unduh thumbnail**, dan **Salin caption**.",
      "Posting di Instagram, lalu tekan **Sudah aku posting**.",
    ],
    images: [IMG("create-upload", "Tahap Upload di Creator: semua bahan posting dalam satu kotak.")],
    link: "#/go/content/creator",
    linkLabel: "Buka Creator",
  },
  {
    id: "2026-11-24-peran-tim",
    kind: "feature",
    title: "Peran tim: pilih siapa bisa apa",
    body: "Sekarang ada 5 peran untuk anggota tim, masing-masing dengan ikon dan warna sendiri: **Admin**, **Content Creator**, **Editor & Sosmed**, **Sales**, dan **Viewer (lihat saja)**. Ada juga **Klien** untuk klienmu.\n\nAksesnya benar-benar dikunci, bukan cuma menunya yang disembunyikan. Misalnya Editor & Sosmed tidak bisa melihat angka penjualan.",
    steps: [
      "Buka **Pengaturan**, lalu **Tim**, dan tekan **Undang anggota**.",
      "Isi email anggota dan pilih brand yang dibagikan.",
      "Pilih perannya. Penjelasan singkat tiap peran muncul di bawahnya.",
      "Tekan **Kirim undangan**.",
      "Mau atur lebih detail? Di dalam brand, tekan ikon **tambah orang** di kanan atas, lalu **Atur akses** di samping nama anggota.",
    ],
    images: [
      IMG("undang-peran", "Pilih peran waktu mengundang anggota."),
      IMG("tim-peran", "Peran tiap anggota kelihatan dari ikon dan warnanya."),
      IMG("atur-akses", "Atur akses: pilih level untuk tiap bagian Brandlab."),
    ],
    link: "#/settings/team",
    linkLabel: "Buka Pengaturan Tim",
  },
  {
    id: "2026-11-24-panduan-peran",
    kind: "feature",
    title: "Panduan peran: lihat tiap peran bisa apa",
    body: "Bingung pilih peran? Sekarang ada **Panduan peran**. Klik salah satu peran untuk melihat apa yang bisa dan tidak bisa dilakukan, plus tabel perbandingan semua peran.",
    steps: [
      "Tekan **Apa bedanya tiap peran?** Tautan ini ada di dialog Bagikan, di menu pilih peran, di Pengaturan Tim, dan di Atur akses.",
      "Klik nama peran di bagian atas untuk melihat daftar **Bisa** dan **Tidak bisa**.",
      "Geser ke bawah untuk tabel semua peran. Di HP, tabelnya bisa digeser ke samping.",
      "Anggota tim bisa membuka panduan ini dari chip **Kamu di sini sebagai …** di Beranda.",
    ],
    images: [
      IMG("panduan-peran", "Klik peran, langsung kelihatan bisa apa saja."),
      IMG("panduan-tabel", "Tabel perbandingan semua peran."),
    ],
    link: "#/settings/team",
    linkLabel: "Buka Pengaturan Tim",
  },
  {
    id: "2026-11-24-klien",
    kind: "feature",
    title: "Kirim video ke klien lewat Brandlab",
    body: "Sekarang kamu bisa mengundang klien ke brand-nya. Revisi di dalam tim tetap di tim. Klien baru melihat videonya setelah kamu tekan **Kirim ke klien**.\n\n- Klien bisa melihat semua isi brand, tapi tidak bisa mengubah apa pun\n- Di Antrean Video, klien menonton, memberi catatan revisi per detik, dan menyetujui\n- Video untuk klien disimpan di Google Drive milik klien",
    steps: [
      "Buka **Pengaturan**, lalu **Tim**, tekan **Undang anggota**, dan pilih peran **Klien**.",
      "Klien membuka Brandlab dan menghubungkan Google Drive-nya di **Antrean Video**.",
      "Upload video dan revisi bareng tim seperti biasa, lalu tekan **Setujui**.",
      "Di video yang sudah disetujui, tekan **Kirim ke klien**.",
      "Klien menonton, memberi catatan atau menyetujui. Catatannya langsung masuk ke kamu.",
    ],
    images: [
      IMG("klien-kirim", "Kirim ke klien muncul setelah video disetujui tim."),
      IMG("klien-panduan", "Klien bisa melihat semua, tapi tidak bisa mengubah apa pun."),
    ],
    link: "#/settings/team",
    linkLabel: "Undang klien",
  },
  {
    id: "2026-11-24-uang-per-konten",
    kind: "feature",
    title: "Lihat uang yang dihasilkan tiap konten",
    body: "Di **Pelacak Penjualan** sekarang ada kartu **Konten yang menghasilkan uang**. Kamu bisa lihat konten mana yang benar-benar menjual, berapa biaya produksinya, dan apakah iklannya balik modal.\n\n- **ROAS iklan**: uang dari iklan dibagi biaya iklan\n- **Balik modal konten organik**: uang dari konten dibagi biaya produksi\n- Penjualan dipisah: pasti, perkiraan, dan belum diketahui, jadi angkanya tidak dihitung dobel",
    steps: [
      "Buka **Pelacak Penjualan**, lalu tekan **Catat Pemasukan**.",
      "Pilih produknya, lalu di **Dari mana** pilih **Konten sosmed** atau **Iklan (Ads)**.",
      "Di **Dari konten yang mana?** pilih kontennya. Kalau kamu cuma menebak, centang **Sumbernya cuma perkiraan**.",
      "Isi **Biaya produksi** tiap konten di kartu **Konten yang menghasilkan uang**.",
      "Biaya iklan dicatat lewat **Catat Pengeluaran**, pilih **Iklan & promosi**, lalu pilih kontennya.",
    ],
    images: [
      IMG("sales-konten", "ROAS, balik modal, dan ROI tiap konten."),
      IMG("sales-catat", "Waktu mencatat penjualan, pilih konten asalnya."),
    ],
    link: "#/go/sales",
    linkLabel: "Buka Pelacak Penjualan",
  },
  {
    id: "2026-11-24-billboard",
    kind: "feature",
    title: "Wepeka Billboard sekarang ada di Brandlab",
    body: "Berita branding dan marketing terbaru dari Wepeka Billboard sekarang bisa dibaca langsung di Brandlab. Berita terbaru juga muncul sebagai banner di Beranda.",
    steps: [
      "Lihat banner **Wepeka Billboard** di Beranda, lalu tekan **Baca di Wepeka Billboard**.",
      "Atau klik inisial namamu di kanan atas, lalu pilih **Wepeka Billboard**.",
      "Tidak mau lihat bannernya? Tekan **✕**. Banner muncul lagi kalau ada berita baru.",
    ],
    images: [
      IMG("billboard-beranda", "Banner berita terbaru di Beranda."),
      IMG("billboard-halaman", "Halaman Wepeka Billboard di Brandlab."),
    ],
    link: "#/billboard",
    linkLabel: "Buka Wepeka Billboard",
  },
  {
    id: "2026-11-24-status-video-daftar",
    kind: "feature",
    title: "Status video kelihatan di Daftar Konten",
    body: "Di **Daftar Konten**, di bawah status tiap konten sekarang ada kode video dan status videonya (misalnya **KP-3 · Terjadwal 07:00**). Jadi kamu langsung tahu video mana yang belum siap.",
    steps: [
      "Buka **Create**, lalu **Daftar Konten**.",
      "Pilih platformnya, misalnya **Reels**.",
      "Lihat kolom **Status**: kode dan status video ada di bawahnya.",
    ],
    images: [IMG("daftar-konten-status", "Kode dan status video di bawah status konten.")],
    link: "#/go/content/list",
    linkLabel: "Buka Daftar Konten",
  },
  {
    id: "2026-11-24-cara-pakai-update",
    kind: "feature",
    title: "Tiap update sekarang ada cara pakai dan screenshot",
    body: "Mulai sekarang, setiap update Brandlab sekecil apa pun masuk ke **Pengumuman**, lengkap dengan cara pakai langkah demi langkah, contoh tampilannya, dan tombol yang langsung membuka halamannya.\n\nUpdate yang sama juga dikirim lewat email, paling banyak sekali sehari.",
    steps: [
      "Tekan **Update** (ikon lonceng) di kanan atas, lalu **Lihat semua**. Di HP, klik dulu inisial namamu di kanan atas.",
      "Baca bagian **Cara pakai** di tiap update.",
      "Tekan tombol di bawahnya untuk langsung membuka halamannya.",
      "Tidak mau terima emailnya? Buka **Pengaturan**, lalu **Pengingat**, dan matikan **Email pengumuman**.",
    ],
    images: [
      IMG("pengumuman-cara-pakai", "Cara pakai dan screenshot di tiap update."),
      IMG("email-update", "Email update: semua update hari itu dalam satu email."),
    ],
    link: "#/updates",
    linkLabel: "Buka Pengumuman",
  },
  {
    id: "2026-11-24-hp-halaman-pas",
    kind: "fix",
    title: "Pengumuman dan Pengaturan pas di layar HP",
    body: "Di HP, halaman di luar brand (Pengumuman, Pengaturan, Wepeka Billboard) tadinya sedikit lebih lebar dari layar, jadi tampilannya mengecil. Sekarang sudah pas.",
    steps: [
      "Buka Brandlab di HP.",
      "Buka **Pengumuman** atau **Pengaturan**. Halamannya sekarang pas di layar, tidak perlu di-zoom.",
    ],
    images: [IMG("hp-pengumuman-pas", "Pengumuman di HP, pas selebar layar.")],
    link: "#/updates",
    linkLabel: "Buka Pengumuman",
  },
];

export const DOC_PREFIX = "upd-";
export const docIdOf = (u) => `${DOC_PREFIX}${u.id}`;
// Email window (WIB) and how many update emails a day may use.
export const MAIL_FROM_HOUR = 9;
export const MAIL_TO_HOUR = 20;
export const MAIL_DAILY = 80;

const WIB_MS = 7 * 3600 * 1000;
export const wibDay = (ms) => new Date(ms + WIB_MS).toISOString().slice(0, 10);
export const wibHour = (ms) => new Date(ms + WIB_MS).getUTCHours();
export const inMailWindow = (ms) => wibHour(ms) >= MAIL_FROM_HOUR && wibHour(ms) < MAIL_TO_HOUR;

// A short fingerprint of what a post shows, so an edited entry updates it.
export function hashOf(u) {
  const s = JSON.stringify([u.kind, u.title, u.body, u.steps, u.images, u.link, u.linkLabel]);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16);
}

// The fields of a post (announcements/{id}, read by js/announcements.js).
export function postFields(u) {
  return {
    kind: u.kind === "fix" ? "fix" : "feature",
    title: String(u.title || "").trim().slice(0, 140),
    body: String(u.body || "").trim().slice(0, 4000),
    steps: (u.steps || []).map((s) => String(s).trim()).filter(Boolean).slice(0, 10),
    images: (u.images || []).filter((x) => x?.src).slice(0, 6).map((x) => ({ src: String(x.src), caption: String(x.caption || "") })),
    link: String(u.link || ""),
    linkLabel: String(u.linkLabel || ""),
    source: "updates",
    updateId: u.id,
    hash: hashOf(u),
  };
}

// What to write. `existing`: { docId: data } of the posts already there.
// New ones are posted oldest first, a millisecond apart, so the newest
// entry (first in UPDATES) sits on top of Pengumuman.
// → { create: [{ id, data }], change: [{ id, patch }] }
export function planUpdatePosts(updates, existing, now) {
  const create = [];
  const change = [];
  const fresh = [...updates].reverse().filter((u) => !existing[docIdOf(u)]);
  fresh.forEach((u, i) => create.push({ id: docIdOf(u), data: { ...postFields(u), createdAt: now + i, updatedAt: now + i, authorUid: "brandlab" } }));
  for (const u of updates) {
    const had = existing[docIdOf(u)];
    if (had && had.hash !== hashOf(u)) change.push({ id: docIdOf(u), patch: { ...postFields(u), updatedAt: now } });
  }
  return { create, change };
}

// Whether the email may go now, and which: `state` is mailings/updates-digest
// ({ day, ids, sentTo, total, sentToday: { day, n } }); `unmailed` the update
// posts nobody was emailed yet (newest first).
// → { mode: "continue" | "start" | "none", budget, why }
export function digestStep(state, unmailed, now, { daily = MAIL_DAILY } = {}) {
  if (!inMailWindow(now)) return { mode: "none", why: "window" };
  const today = wibDay(now);
  const usedToday = state?.sentToday?.day === today ? state.sentToday.n || 0 : 0;
  const budget = Math.max(0, daily - usedToday);
  if (!budget) return { mode: "none", why: "budget" };
  const pending = state?.ids?.length && state.total != null && (state.sentTo || []).length < state.total;
  if (pending) return { mode: "continue", budget };
  if (state?.day === today) return { mode: "none", why: "today" };
  if (!unmailed.length) return { mode: "none", why: "nothing" };
  return { mode: "start", budget };
}
