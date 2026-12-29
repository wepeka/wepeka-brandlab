// Copies of the Founder's Deal page that carry on from one ad.
// `/founder?h=<key>` serves dist/founder/h-<key>.html (scripts/build.mjs writes
// it, vercel.json routes to it): the ad's own headline, plus the part the ad
// talks about right under the price. Built into the HTML, so nobody sees the
// normal headline flash first. /founder without the parameter stays as it is.

const clip = (name, label, h, m, m2) => `<figure class="fd-show fd-show--phone" style="--m:${m};--m2:${m2};"><div class="fd-show-view"><button type="button" class="fd-show-shot" data-clip="/assets/landing/clips/${name}" aria-label="Putar lebih besar: ${label}"><video muted loop playsinline preload="none" data-poster="/assets/landing/clips/${name}.jpg" data-src="/assets/landing/clips/${name}.mp4" width="920" height="${h}" aria-hidden="true" tabindex="-1"></video><span class="fd-show-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg></span></button></div></figure>`;

// The ad's torn content card: five strips that come back together (founder.js
// scatters them until the card is on screen; without it the card is whole).
const strip = (i, what, icon, app) => `<li style="--i:${i}"><div><b>${what}</b><span>dulu di <img src="/assets/landing/satu/${icon}.webp" alt="" width="72" height="72" loading="lazy" decoding="async"> ${app}</span></div></li>`;
const role = (name, does) => `<div><dt>${name}</dt><dd>${does}</dd></div>`;

export const ADS = {
  // The 54-second "Sosmedmu nggak keurus?" film (26 Dec 2026): one content card
  // torn over five apps, whole again in Brandlab, handed from person to person.
  // On customers' accounts only the owner uploads and reviews in Antrean Video
  // (js/posting.js canUsePosting), so no role here may promise that.
  kepencar: {
    h1: 'Berhenti nanya<br><span class="fd-grad">“udah sampai mana?”</span>',
    sub: "Ini masa depan social media management: ide, naskah, jadwal, tugas tim, dan video di satu sistem. Kamu tahu semuanya sampai mana.",
    section: `  <!-- Only on the copy for this ad: what the film promised, shown in the real app -->
  <section class="fd-section fd-adpart" aria-labelledby="fd-adpart" data-track="alur">
    <span class="fd-kicker">Cara kerjanya</span>
    <h2 id="fd-adpart" class="fd-h2">Kontennya yang jalan,<br><span class="fd-grad">bukan kamu yang ngejar.</span></h2>
    <ol class="fd-strips" data-strips aria-label="Yang dulu tersebar di lima aplikasi">
      ${strip(0, "Ide", "notes", "Notes")}
      ${strip(1, "Naskah", "docs", "Docs")}
      ${strip(2, "Jadwal", "sheets", "Sheets")}
      ${strip(3, "Video", "drive", "Drive")}
      ${strip(4, "Revisi", "whatsapp", "WhatsApp")}
    </ol>
    <p class="fd-strips-end">Sekarang semuanya di Brandlab.</p>
    <ol class="fd-rail">
      <li>
        <span class="fd-step-n" aria-hidden="true">1</span>
        <div class="fd-step-body">
          <span class="fd-step-tag fd-tag-konten">Naskah</span>
          <h3>AI yang udah kenal brand kamu</h3>
          <p>Dia baca Brand DNA dan hasil konten sebelumnya, baru kasih pilihan hook dan naskah. Kamu yang mutusin mana yang dipakai.</p>
          ${clip("naskah-ai", "AI membaca Brand DNA dan hasil konten sebelumnya, lalu kasih pilihan hook dan naskah", 1072, "#3B9BFF", "#6366F1")}
        </div>
      </li>
      <li>
        <span class="fd-step-n" aria-hidden="true">2</span>
        <div class="fd-step-body">
          <span class="fd-step-tag fd-tag-board">Tugas Tim</span>
          <h3>Selesai satu bagian, pindah sendiri</h3>
          <p>Naskah ditandai selesai, kontennya masuk ke yang syuting. Lalu ke editor, lalu ke yang upload. Ada yang telat? Kelihatan berhentinya di siapa.</p>
          ${clip("alur-tim", "Satu konten pindah dari penulis naskah ke yang syuting, editor, lalu yang upload; yang telat kelihatan", 1176, "#FF6FAE", "#A974FF")}
        </div>
      </li>
    </ol>
    <p class="fd-adpart-note">Potongan layar asli Brandlab. Nama dan isinya dari brand contoh.</p>
  </section>

  <section class="fd-section fd-roles-part" aria-labelledby="fd-roles" data-track="peran">
    <span class="fd-kicker">Siapa bisa ngapain</span>
    <h2 id="fd-roles" class="fd-h2">Timmu buka Brandlab,<br><span class="fd-grad">langsung tahu bagiannya.</span></h2>
    <dl class="fd-roles">
      ${role("Kamu, pemilik brand", "Undang tim, bagi tugas, cek dan setujui videonya.")}
      ${role("Admin", "Tangan kananmu. Bagi tugas dan ubah semua isi brand.")}
      ${role("Content Creator", "Nulis ide dan naskah bareng AI, atur kalendernya.")}
      ${role("Editor &amp; Sosmed", "Lihat giliran edit dan upload, baca naskah dan catatannya, lalu tandai selesai.")}
      ${role("Klien", "Nonton video yang kamu kirim, kasih catatan, atau setujui. Nggak bisa ngubah isi brand.")}
    </dl>
    <p class="fd-roles-note">Founder dapat 3 kursi tim, klien ikut dihitung. Nambah orang Rp&nbsp;15.000 per 30 hari. Aksesnya bisa kamu atur per orang.</p>
  </section>

`,
  },
};

const H1 = /<h1 id="fd-title" class="fd-h1">[\s\S]*?<\/h1>/;
const SUB = /<p class="fd-sub">[\s\S]*?<\/p>/;
const AFTER_HERO = "  <!-- 1a · What Founders say";

export function withAd(html, key) {
  const ad = ADS[key];
  if (!ad) throw new Error(`founder/ads.mjs: no ad "${key}"`);
  if (!H1.test(html) || !SUB.test(html) || !html.includes(AFTER_HERO)) throw new Error("founder/ads.mjs: the page's hero markup changed, update the anchors");
  return html
    .replace(H1, () => `<h1 id="fd-title" class="fd-h1">${ad.h1}</h1>`)
    .replace(SUB, () => `<p class="fd-sub">${ad.sub}</p>`)
    .replace(AFTER_HERO, () => ad.section + AFTER_HERO);
}
