// Winson, 2026-12-30: "UI-nya Brandlab ribet banget". What the seven small
// changes promise: one way in, sign-up opens sign-up, Sambungan says the
// truth about Drive, menu names are the same everywhere, and a client's
// invite talks to a client.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const { t } = await import("../js/i18n.js");
const { landingHTML } = await import("../js/views/landing.js");
const { driveRow } = await import("../js/connections.js");
const { APPS } = await import("../js/apps.js");
const { composeInviteEmail } = await import("../api/_team.js");
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

describe("kemudahan pakai 12-30", () => {
  test("every trial button on the landing page opens the sign-up page", () => {
    const links = [...landingHTML().matchAll(/href="([^"]*brandlab\/connect[^"]*)"/g)].map((m) => m[1]).filter((u) => !u.includes("to=pricing"));
    assert.ok(links.length > 0);
    for (const u of links) assert.match(u, /\?join=1$/);
  });

  test("Sambungan: only the server's clear no reads as not connected", () => {
    assert.equal(driveRow({ checked: false }).act, "");
    assert.equal(driveRow({ checked: true, connected: true, email: "a@b.test" }).act, "off");
    assert.equal(driveRow({ checked: true, connected: false, reason: "not-connected" }).act, "on");
    assert.equal(driveRow({ checked: true, connected: false, reason: "reconnect" }).act, "on");
    assert.equal(driveRow({ checked: true, connected: false, reason: "server" }).act, "retry");
  });

  test("breadcrumbs and links use the menu's own names", () => {
    const name = (key) => t(APPS.find((a) => a.key === key).labelKey);
    for (const k of ["nav.campaigns", "ai.route.campaigns", "cons.route.campaigns"]) assert.equal(t(k), name("campaigns"), k);
    for (const k of ["nav.content", "ai.route.contentOs", "cons.route.content-os"]) assert.equal(t(k), name("content-os"), k);
  });

  test("no instruction sends anyone to a menu that isn't there", () => {
    const files = readdirSync(new URL("../js/i18n/", import.meta.url)).map((f) => `../js/i18n/${f}`);
    for (const f of ["../js/i18n.js", "../js/help.js", ...files]) assert.doesNotMatch(read(f), /→ Akun (Meta|Sosmed)|→ (Meta|Social) accounts|tab Konten|tab Tujuan|Content tab|Goals tab/, f);
  });

  test("a client's invite email talks about the content, a teammate's about the team", () => {
    const mail = (role) => composeInviteEmail({ ownerName: "Dewi", brandNames: ["Kopi Pagi"], role, link: "https://x.test/1", email: "a@b.test" });
    for (const role of ["klien", "klienEdit"]) {
      const m = mail(role);
      assert.match(m.subject, /melihat konten Kopi Pagi/);
      assert.doesNotMatch(m.subject + m.html + m.text, /ke timnya|Gabung ke tim|bergabung/);
    }
    assert.match(mail("creator").html, /Gabung ke tim/);
  });
});
