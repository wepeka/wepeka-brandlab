// The Founder's Deal page (founder/): what it tells GA4 about how far people
// read, and the WhatsApp question door next to the buy button. Reads the
// markup; no browser.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sectionEvent, faqEvent } from "../founder/founder.js";
import { ADS, withAd } from "../founder/ads.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const html = await readFile(path.join(ROOT, "founder/index.html"), "utf8");
const values = (attr) => [...html.matchAll(new RegExp(`${attr}="([^"]*)"`, "g"))].map((m) => m[1]);

describe("Founder's Deal page: reading events", () => {
  test("every part and question has its own short, valid GA4 event name", () => {
    const parts = values("data-track");
    const faqs = values("data-faq");
    assert.ok(parts.length >= 8 && faqs.length >= 6);
    for (const list of [parts, faqs]) assert.equal(new Set(list).size, list.length, "no name twice");
    for (const name of [...parts.map(sectionEvent), ...faqs.map(faqEvent)]) {
      // GA4: letters, digits and underscores, starting with a letter, at most 40.
      assert.match(name, /^[a-z][a-z0-9_]{0,39}$/, name);
    }
  });

  test("the parts people decide on are all counted", () => {
    const parts = values("data-track");
    for (const part of ["fitur", "bimbing", "isi", "hitung", "faq", "akhir"]) assert.ok(parts.includes(part), part);
    assert.ok(values("data-faq").includes("bimbing"));
  });
});

describe("Founder's Deal page: asking before buying", () => {
  test("the hero has a WhatsApp question door right after the buy button", () => {
    const hero = html.slice(html.indexOf('class="fd-hero"'), html.indexOf("</section>"));
    const buy = hero.indexOf('data-buy="hero"');
    const ask = hero.indexOf('data-wa-at="hero"');
    assert.ok(buy > 0 && ask > buy);
  });

  test("every WhatsApp door says where it sits", () => {
    const doors = [...html.matchAll(/<a\b[^>]*\bdata-wa\b[^>]*>/g)].map((m) => m[0]);
    assert.ok(doors.length >= 3);
    for (const a of doors) assert.match(a, /data-wa-at="[a-z-]+"/, a);
  });
});

describe("Founder's Deal page: pictures", () => {
  test("every clip and still it points at ships with the app", () => {
    const clips = values("data-clip");
    assert.ok(clips.includes("/assets/landing/clips/ai-evaluasi"), "the AI evaluation clip");
    for (const clip of clips) for (const ext of ["mp4", "jpg"]) assert.ok(existsSync(path.join(ROOT, `${clip}.${ext}`)), `${clip}.${ext}`);
    const stills = [...html.matchAll(/<img [^>]*src="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
    assert.ok(stills.length >= 6, "the AI answer's stills");
    // every lazy video (clips and the moving app cards): its file and poster
    const lazy = [...html.matchAll(/data-(?:src|poster)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
    assert.ok(lazy.filter((f) => f.startsWith("/assets/landing/apps/")).length === 12, "six app cards, file + poster each");
    for (const src of [...stills, ...lazy]) assert.ok(existsSync(path.join(ROOT, src)), src);
  });
});

describe("Founder's Deal page: copies for an ad", () => {
  test("an ad copy changes the two hero lines and adds one part, nothing else", () => {
    for (const [key, ad] of Object.entries(ADS)) {
      const out = withAd(html, key);
      assert.ok(out.includes(ad.h1) && out.includes(ad.sub));
      assert.equal(out.match(/<h1 /g).length, 1);
      assert.equal(out.match(/data-buy="hero"/g).length, 1);
      assert.ok(out.indexOf(ad.section) > out.indexOf('data-buy="hero"') && out.indexOf(ad.section) < out.indexOf('data-track="kata"'));
      const back = out.replace(ad.section, "").replace(ad.h1, "").replace(ad.sub, "");
      const plain = html.replace(/(<h1 id="fd-title" class="fd-h1">)[\s\S]*?(<\/h1>)/, "$1$2").replace(/(<p class="fd-sub">)[\s\S]*?(<\/p>)/, "$1$2");
      assert.equal(back, plain);
    }
    assert.throws(() => withAd(html, "nope"));
  });

  test("every ad copy has its route, clips and a valid GA4 name", async () => {
    const routes = JSON.parse(await readFile(path.join(ROOT, "vercel.json"), "utf8")).rewrites;
    const normal = routes.findIndex((r) => r.source === "/founder" && !r.has);
    for (const [key, ad] of Object.entries(ADS)) {
      const i = routes.findIndex((r) => r.destination === `/founder/h-${key}.html`);
      assert.ok(i >= 0 && i < normal, key);
      assert.deepEqual(routes[i].has, [{ type: "query", key: "h", value: key }]);
      for (const [, src] of ad.section.matchAll(/data-clip="([^"]+)"/g)) assert.ok(existsSync(path.join(ROOT, `${src}.mp4`)) && existsSync(path.join(ROOT, `${src}.jpg`)), src);
      for (const [, src] of ad.section.matchAll(/<img src="([^"]+)"/g)) assert.ok(existsSync(path.join(ROOT, src)), src);
      for (const [, name] of ad.section.matchAll(/data-track="([^"]+)"/g)) assert.match(sectionEvent(name), /^[a-z][a-z0-9_]{0,39}$/);
    }
  });

  test("ad copies keep to what the app does", () => {
    for (const ad of Object.values(ADS)) assert.doesNotMatch(ad.h1 + ad.sub + ad.section, /otomatis|1-on-1|satu-satunya|gratis|terbaik|terbukti|omzet|upload video|\bgue\b|WPK/i);
  });
});
