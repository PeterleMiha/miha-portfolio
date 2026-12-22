/* Screenshots for the gallery's "Novosti" entry (galerija/data.js) and the newsletter's eye links.
   Same local stack as test-naprava-ui.mjs: the real Worker module, the real website app
   (naprava/index.html) and simulated feeders. One account with three feeders, 45 days of history.

     cd <scratch> && npm i playwright-core
     CHROME=/path/to/chrome node <miha-portfolio>/tools/gallery-novosti-shots.mjs [<out dir>]

   Writes 390 x 844 @2x PNGs; convert them with tools/gallery-images.ps1 (or Pillow) into
   galerija/img/ and galerija/img/thumbs/.                                                    */
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { stack, time } from "./local-stack.mjs";

const { chromium } = createRequire(path.join(process.cwd(), "x.js"))("playwright-core");
const outDir = process.argv[2] || path.join(os.tmpdir(), "hf-novosti");
fs.mkdirSync(outDir, { recursive: true });
const print = console.log.bind(console);
console.log = (...a) => { if (!/^\{"t":"/.test(String(a[0]))) print(...a); };

const k = await stack({});
k.files.set("latest.json", Buffer.from(JSON.stringify({ ver: "3.4.0", file: "HuntersFeeder-3.4.0.hfu", size: 60000,
  notes: { sl: "Servis na daljavo s poročilom meritev. Dnevnik je hitrejši, vsako bujenje pove svoj razlog.",
           en: "Servicing from afar with a report of measurements. A faster log, and every wake says why." } })));
k.files.set("HuntersFeeder-3.4.0.hfu", Buffer.alloc(60000, 7));

time.add(-120 * 86400);
let me = await k.login("lovec@example.si");
const a = await k.feeder("HF-0A0001", me.token, "3.3.1");
Object.assign(a.s.cfg, { "sys.name": "Pri jezeru", "cloud.share_pos": true, "cloud.sync_min": 60, "feed.barrel_kg": 24 });
a.fill(true);
for (let d = 0; d < 120; d++) {
  a.s.batt = 96 - (d % 20) * 1.4;
  a.feed(d % 9 === 4 ? 5000 : 3000, d % 9 === 4 ? "sms" : "sched");
  if (a.s.hop.in <= 0) a.fill(true);
  await a.session(true);
  time.add(86400);
}
time.shift = 0; a.s.skew = 0;
me = await k.login("lovec@example.si");
await a.session(true);
for (const [id, name] of [["HF-0B0002", "Bobrova dolina"], ["HF-0C0003", "Severni klanec"]]) {
  const f = await k.feeder(id, me.token, "3.4.0");
  f.s.cfg["sys.name"] = name; f.fill(true); f.feed(3000, "sched");
  await f.session(true);
}

const br = await chromium.launch({ executablePath: process.env.CHROME, headless: true });
const cx = await br.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: "sl-SI", hasTouch: true });
await cx.addInitScript(([t]) => {
  localStorage.setItem("hf_session", JSON.stringify({ t, exp: Date.now() + 864e5 }));
  localStorage.setItem("hf_lang", "sl");
}, [me.token]);
await k.route(cx);
await cx.route(/openstreetmap|accounts\.google/, r => r.fulfill({ contentType: "text/html", body: "" }));
const p = await cx.newPage();
await p.goto(k.BASE + "/naprava/");
await p.waitForFunction(() => document.getElementById("app").getAttribute("data-conn") === "ok" && !document.querySelector("#splash"), null, { timeout: 15000 }).catch(() => {});
await p.waitForTimeout(1200);
const go = async r => { await p.evaluate(x => { location.hash = "#" + x; }, r); await p.waitForTimeout(900); };
const shot = n => p.screenshot({ path: path.join(outDir, n + ".png") });

await shot("novo-pregled");
await go("/feeding");   await shot("novo-spletne-nastavitve");
await go("/menu/devices"); await shot("novo-vec-naprav");
await go("/menu/system/update"); await p.waitForTimeout(600); await shot("novo-posodobitev");
await go("/menu/sim");  await shot("novo-sim-splet");
await go("/stats"); await p.waitForTimeout(800);
const month = p.getByRole("button", { name: "30 dni", exact: true });
if (await month.count()) { await month.click(); await p.waitForTimeout(700); }
await shot("novo-zgodovina");
await br.close();
print("shots: " + outDir);
process.exit(0);
