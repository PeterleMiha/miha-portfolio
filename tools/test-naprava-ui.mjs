/* UI test of the app on the website (naprava/index.html, built in HuntersFeeder-V3 with
   tools/build_ui.py --cloud) in real Chrome: the real Worker module and a simulated feeder
   with firmware 3.3 behind it (local-stack.mjs, hf-sim.mjs). What the owner does with it:
   wake the feeder with BUDI, see how long it listens, change settings, feed, fill the
   barrel, read the statistics, update - and that no phone number is asked for or shown.

   Run (playwright-core is resolved from the CURRENT folder, so install it in a scratch one):
     cd <scratch> && npm i playwright-core
     node <miha-portfolio>/tools/test-naprava-ui.mjs [<screenshot dir>]
   Chrome: $CHROME, else the usual Windows install. Exit status 0 = every check passed.     */
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { stack, time } from "./local-stack.mjs";

const { chromium } = createRequire(path.join(process.cwd(), "x.js"))("playwright-core");
const outDir = process.argv[2] || path.join(os.tmpdir(), "hf-naprava-ui");
fs.mkdirSync(outDir, { recursive: true });
let pass = 0, fail = 0;
const ok = (c, what, extra) => { if (c) { pass++; print("  ok   " + what); } else { fail++; print("  FAIL " + what + (extra !== undefined ? "  -> " + JSON.stringify(extra).slice(0, 400) : "")); } };
const print = console.log.bind(console);
console.log = (...a) => { if (!/^\{"t":"/.test(String(a[0]))) print(...a); };      /* the Worker's own log lines */

/* ---- an account with two feeders: one 45 days old with 3.3, one still on 3.2.4 ---- */
const k = await stack({ DEV_CODE: "Srna-42" });
k.files.set("latest.json", Buffer.from(JSON.stringify({ ver: "3.3.1", file: "HuntersFeeder-3.3.1.hfu", size: 60000, notes: { sl: "Poskusna nova različica.", en: "A test version." } })));
k.files.set("HuntersFeeder-3.3.1.hfu", Buffer.alloc(60000, 7));
time.add(-45 * 86400);
let me = await k.login("lovec@example.si");
const a = await k.feeder("HF-0A0001", me.token);
Object.assign(a.s.cfg, { "sys.name": "Srnjak 1", "cloud.share_pos": true, "cloud.sync_min": 60 });
a.fill(true);
for (let d = 0; d < 45; d++) {
  a.s.batt = 96 - (d % 20) * 1.4;
  a.feed(d % 9 === 4 ? 5000 : 3000, d % 9 === 4 ? "sms" : "sched");
  if (d === 30) a.event("pos", { lat: a.s.pos[0], lon: a.s.pos[1], acc: 8 });
  if (a.s.hop.in <= 0) a.fill(true);
  await a.session(true);
  time.add(86400);
}
time.shift = 0; a.s.skew = 0;
me = await k.login("lovec@example.si");
await a.session(true);
const b = await k.feeder("HF-0B0002", me.token, "3.2.4");
b.s.cfg["sys.name"] = "Jelen Krim";
await b.session(true);

const br = await chromium.launch({ executablePath: process.env.CHROME || ["C:/Program Files/Google/Chrome/Application/chrome.exe"].find(f => fs.existsSync(f)), headless: true });
const errors = [], sent = [];
async function open(opt = {}, lang = "sl") {
  const cx = await br.newContext(Object.assign({ viewport: { width: 390, height: 844 }, locale: "sl-SI", hasTouch: true }, opt));
  await cx.addInitScript(([t, l]) => {
    localStorage.setItem("hf_session", JSON.stringify({ t, exp: Date.now() + 864e5 }));
    if (!localStorage.getItem("hf_lang")) localStorage.setItem("hf_lang", l);
  }, [me.token, lang]);
  await k.route(cx);
  await cx.route(/openstreetmap/, r => r.fulfill({ contentType: "text/html", body: "map" }));
  const p = await cx.newPage();
  p.on("pageerror", e => errors.push(String(e)));
  p.on("console", m => { if (m.type() === "error" && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  p.on("request", r => { if (r.method() === "POST") sent.push(r.url().replace(/^.*\/api/, "/api") + " " + (r.postData() || "")); });
  await p.goto(k.BASE + "/naprava/");
  await p.waitForFunction(() => document.getElementById("app").getAttribute("data-conn") === "ok" && !document.querySelector("#splash"), null, { timeout: 15000 }).catch(() => {});
  return p;
}
const p = await open();
const shot = n => p.screenshot({ path: path.join(outDir, n + ".png") });
const go = async r => { await p.evaluate(x => { location.hash = "#" + x; }, r); await p.waitForTimeout(450); };
const tx = s => p.locator(s).first().textContent();
const bar = () => p.evaluate(() => { const e = document.getElementById("rdy"); return { m: e.dataset.m, low: e.dataset.low, w: parseFloat(e.querySelector("i").style.width), t: e.querySelector("#rdytx").textContent, btn: !e.querySelector("#rdybtn").hidden }; });
const until = (f, what, ms = 9000) => p.waitForFunction(f, null, { timeout: ms }).then(() => true, () => { print("       (waited for " + what + ")"); return false; });
const sync = async (f = a) => { await f.session(true); };                /* the feeder's 5 s exchange */
const yes = () => p.locator("#sheetsave").click();

print("asleep: the overview");
await p.waitForTimeout(700);
let x = await bar();
ok(x.m === "sleep" && x.btn && /pogleda ob \d\d:\d\d/.test(x.t), "the bar: it sleeps, when it looks in next, a Wake button", x);
ok(await tx("#title") === "Srnjak 1", "the feeder's name on top", await tx("#title"));
ok(/Podatki z naprave: /.test(await tx("#clfresh")), "how old the figures are");
ok(/^\d+ %/.test((await tx("#ovbeam")).trim()), "the barrel in per cent", await tx("#ovbeam"));
ok(!/kg/.test(await tx("#ovbeam")), "no kilograms before anybody said how many go in");
await shot("01-overview");

print("feed now while it sleeps");
await p.locator("#feedbtn").click(); await p.waitForTimeout(300);
ok(await p.locator("#sheet.on").count() === 1 && /zbudi/i.test(await tx("#sheetsave")), "asked: wake it now, or at its next contact", await tx("#sheet"));
await shot("02-feed-asleep");
await p.locator("#sheetalt").click(); await p.waitForTimeout(600);
ok(sent.some(s => /\/cmd .*feed\.now/.test(s) && !/wake/.test(s)), "at its next contact: the command waits, without wake", sent);
x = await bar();
ok(/čaka/.test(x.t), "the bar says something waits", x);
ok(/Krmljenje čaka|čaka/i.test(await tx("#clcmd")) && await p.locator("#clcmd [data-cancel]").count() === 1, "the overview too, with Cancel", await tx("#clcmd"));
await p.locator("#clcmd [data-cancel]").click();
ok(await until(() => document.getElementById("clcmd").hidden, "the command line to go"), "Cancel: gone");

print("wake it");
await p.locator("#rdybtn").click(); await p.waitForTimeout(300);
const sheet = await tx("#sheet");
ok(/BUDI/.test(sheet), "the question tells what to send", sheet);
ok(!/\+?386|\b0[3-7]\d[ \d]{6,}/.test(sheet), "and shows no phone number");
await shot("03-wake");
await yes(); await p.waitForTimeout(400);
x = await bar();
ok(x.m === "waking" && !x.btn, "waiting for the feeder", x);
a.wake(); await sync();
ok(await until(() => document.getElementById("rdy").dataset.m === "awake", "the bar to be ready", 6000), "BUDI came: within a few seconds it is ready");
x = await bar();
ok(x.w > 96 && /(4:00|3:5\d)/.test(x.t), "the bar is full and counts from 4:00 (one minute is kept back)", x);
await shot("04-awake");

print("a change starts the time again");
await p.waitForTimeout(100);
time.add(100);
await sync();
await p.waitForTimeout(3600);
x = await bar();
ok(x.w < 62 && x.w > 50, "100 s later the bar has emptied to about 58 %", x);
ok(await p.evaluate(() => { const i = document.querySelector("#rdy i").getBoundingClientRect(), r = document.getElementById("rdy").getBoundingClientRect(); return Math.abs(i.left - r.left) < 2 && i.right < r.right - 50; }), "it empties from right to left");
await go("/menu/sim");
await p.locator('[data-min="15"]').click(); await p.waitForTimeout(1500);      /* settings save themselves, as on the feeder */
ok(sent.some(s => /\/cfg .*"cloud\.sync_min":15/.test(s)), "a tap is enough: the setting is sent", sent.slice(-2));
ok(await p.locator('[data-min="15"].on').count() === 1, "it stays on the screen while it waits");
await sync();
ok(await until(() => /4:00|3:5\d/.test(document.getElementById("rdytx").textContent), "the bar to be full again", 8000), "the feeder took it: the full time again");
ok(a.s.cfg["cloud.sync_min"] === 15, "and has it");
await shot("05-sim");

print("feed now while it listens");
await go("/overview");
await p.locator("#feedbtn").click(); await p.waitForTimeout(300);
if (await p.locator("#sheet.on").count()) await yes();
await p.waitForTimeout(500);
const before = a.s.hop.used;
await sync();
ok(a.s.hop.used === before + 3 || a.s.hop.used > before, "the motor ran", [before, a.s.hop.used]);
ok(await until(() => document.getElementById("clcmd").classList.contains("ok"), "the result", 8000), "the overview says it fed", await tx("#clcmd"));
await shot("06-fed");

print("the barrel: kilograms");
await go("/stats");
await shot("07-stats-percent");
ok(!/kg/.test(await tx("#ss-total, .bigtot")), "thrown: no kilograms yet", await tx(".bigtot"));
await p.locator("#ss-kg").click(); await p.waitForTimeout(300);
await p.fill("#sheetinput", "24"); await yes(); await p.waitForTimeout(1500);
ok(sent.some(s => /"feed\.barrel_kg":24/.test(s)), "24 kg sent", sent.slice(-2));
await sync(); await sync(); await p.waitForTimeout(3600);
ok(/kg/.test(await tx(".bigtot")), "the feeder worked out a throw's weight: thrown in kilograms", await tx(".bigtot"));
await shot("08-stats-kg");
await p.getByRole("button", { name: "Leto", exact: true }).click(); await p.waitForTimeout(700);
ok(/kg/.test(await tx(".bigtot")), "the year comes from the website's store", await tx(".bigtot"));
await shot("09-stats-year");
await p.locator('.content [data-action="calib.ir"]').first().click(); await p.waitForTimeout(300);
if (await p.locator("#sheet.on").count()) await yes();
await p.waitForTimeout(500);
await sync(); await sync(); await p.waitForTimeout(3600);
ok(a.s.hop.used === 0 && a.level() === 100, "Napolnil sod: it counts from full", a.s.hop);
await go("/overview");
ok(/^100 %/.test((await tx("#ovbeam")).trim()) && /24,0 kg/.test(await tx("#ovbeam")), "the overview: 100 %, about 24 kg", await tx("#ovbeam"));

print("weighing a throw");
await go("/stats");
await p.locator("#ss-weigh").click(); await p.waitForTimeout(400);
ok(/posodo/.test(await tx("#sheet")), "ready: straight to the first step");
await yes(); await p.waitForTimeout(800);
await sync(); await sync();
ok(await p.waitForSelector("#sheetinput:visible", { timeout: 40000 }).then(() => true, () => false), "it threw for 10 s, then asks for the grams");
await shot("09b-weigh");
await p.fill("#sheetinput", "1500"); await yes(); await p.waitForTimeout(1800);
await sync(); await sync(); await p.waitForTimeout(3600);
ok(a.s.cfg["feed.g_fs"] === 150, "1500 g in 10 s: 150 g per second goes to the feeder", a.s.cfg["feed.g_fs"]);
await go("/overview");

print("the time runs out");
time.add(205); await sync(); await p.waitForTimeout(3700);
x = await bar();
ok(x.m === "awake" && x.low === "1", "under 45 s the bar warns", x);
await shot("10-low");
time.add(42); await sync(); await p.waitForTimeout(3700);
x = await bar();
ok(x.m === "sleep" && a.ready() > 0, "the bar says asleep while the feeder still listens for its spare minute", [x, a.ready()]);
time.add(130); await sync();                       /* nobody has touched the page for two minutes */
ok(!a.ready(), "then the feeder goes to sleep");

print("a fault");
a.s.jam = true; await sync(); await p.reload(); await p.waitForTimeout(2500);
ok(await p.locator("#motoralert").getAttribute("data-level") === "jam" && await p.locator("#motoralert").isVisible(), "a jam: the warning turns up on top");
await p.locator("#motoralert").click(); await p.waitForTimeout(400);
ok(/blokiran/.test(await tx("#sheet")) && !/Preizkusi motor/.test(await tx("#sheet")), "a tap says where it is cleared; no motor test from afar", await tx("#sheet"));
await shot("11-jam");
await yes(); await p.waitForTimeout(300);
a.s.jam = false; await sync();

print("no phone numbers");
for (const r of ["/menu", "/menu/persons", "/menu/personal", "/menu/sim", "/menu/sms", "/menu/account", "/menu/system", "/menu/calibration", "/menu/link", "/menu/devices", "/location", "/feeding"]) {
  await go(r);
  const t = await p.locator(".content").last().textContent();
  if (/Missing view/.test(t) || t.trim().length < 20) ok(false, r + " shows its page", t);
  if (/\+\d{8,}|\b0\d{8}\b/.test(t) || await p.locator(".content input[type=tel]").count()) ok(false, r + ": a phone number", t);
}
ok(true, "twelve pages open; none shows or asks for a phone number");

print("the update");
await go("/menu/system/update");
await p.waitForTimeout(400);
ok(/3\.3\.1/.test(await tx("#unote")) && await p.locator("#ugo").isVisible(), "a newer version is offered", await tx("#unote"));
await shot("12-update");
await p.locator("#ugo").click(); await p.waitForTimeout(300); await yes(); await p.waitForTimeout(600);
ok(sent.some(s => /fw\.update/.test(s)) && /čaka|naprav/i.test(await tx("#uprog")), "asked for: it waits for the feeder", await tx("#uprog"));
a.wake(); await sync(); await sync(); await p.waitForTimeout(3800);
ok(a.fw === "3.3.1" && await until(() => document.getElementById("uv").textContent === "3.3.1", "the new version on the page", 16000), "installed, and the page shows it", [a.fw, await tx("#uv")]);

print("the developer mode");
await go("/menu/dev"); await p.waitForTimeout(500);
ok(!(await p.locator("#tpre").isVisible()), "locked without the code");
await shot("13-dev-locked");
await p.locator("#dvcode").click(); await p.waitForTimeout(300);
await p.fill("#sheetinput", "Srna-42"); await yes(); await p.waitForTimeout(1200);
ok(await p.locator("#tpre").isVisible(), "the code opens the terminal");
await p.getByRole("button", { name: "Pridobi dnevnik" }).click(); await p.waitForTimeout(400);
a.wake(); await sync(); await p.waitForTimeout(6000);
ok(/\[CLOUD\]/.test(await tx("#tpre")), "the feeder's log arrives", (await tx("#tpre")).slice(0, 200));
await shot("14-terminal");

print("developer mode: history (3.3.1, the old portal's graphs) and a jam that threw nothing");
a.event("feed", { ms: 5000, fs: 2.5, why: "sched", end: "stop", b: 80 });       /* 3.3.0: a stopped feed ... */
time.add(6); a.event("jam");                                                    /* ... and the jam flag after it */
time.add(60); a.event("jam", { ms: 4200, why: "app", b: 80 });                  /* 3.3.1: the run itself is the jam */
a.wake(); await sync(); await p.waitForTimeout(4000);
await go("/menu/history"); await p.waitForTimeout(1200);
ok(await p.locator(".cl-devseg button", { hasText: "Zgodovina" }).count() === 1, "a Zgodovina tab in developer mode");
ok(await p.locator("#hbat .cl-svg path").count() === 1 && await p.locator("#hlvl .cl-svg path").count() === 1 && await p.locator("#hsig .cl-svg path").count() === 1,
   "battery, feed sensor and signal over time are drawn");
ok(/Zdaj \d+ % · najmanj \d+ %/.test(await tx("#hbat .cl-chsub")), "the battery says now and lowest", await tx("#hbat .cl-chsub"));
const bb = await p.locator("#hbat .cl-svg").boundingBox();
await p.mouse.move(bb.x + bb.width * 0.6, bb.y + bb.height / 2); await p.waitForTimeout(200);
ok(await p.locator("#hbat .cl-tip").isVisible() && /%/.test(await tx("#hbat .cl-tip")), "hover: the time and the value", await tx("#hbat .cl-tip"));
ok(await p.locator("#hmot .cl-jam").count() >= 1 && /zagozdenj: 2/.test(await tx("#hmot .cl-chsub")), "motor per day: today has the jams marked, both counted as jams", await tx("#hmot .cl-chsub"));
const ev0 = await p.locator("#hev .row").nth(0).textContent(), ev1 = await p.locator("#hev .row").nth(1).textContent();
ok(/Zagozdenje/.test(ev0) && /4,2 s/.test(ev0) && /Zagozdenje/.test(ev1) && /nič vrženo/.test(ev1) && /5,0 s/.test(ev1),
   "events: the stopped feed with the jam after it is shown as that jam, nothing thrown", [ev0, ev1]);
await p.locator("#hrange button", { hasText: "31 dni" }).click(); await p.waitForTimeout(300);
ok(await p.locator("#hmot .cl-bar").count() === 31, "31 days: one bar a day");
await shot("14b-history");
await go("/stats"); await p.waitForTimeout(1200);
const st0 = await p.locator("#ss-rows .row").nth(0).innerHTML(), st1 = await p.locator("#ss-rows .row").nth(1).innerHTML();
ok(/class="bad"/.test(st0) && /class="bad"/.test(st1), "Statistika: both are jams, not throws", [st0.slice(0, 160), st1.slice(0, 160)]);

print("the other feeder, with older firmware");
await go("/menu/devices");
await p.locator('[data-dev="HF-0B0002"]').click(); await p.waitForTimeout(2500);
ok(await tx("#title") === "Jelen Krim", "chosen", await tx("#title"));
ok(!/%/.test(await tx("#ovbeam")), "3.2.4 does not count: no per cent, it says what to do", await tx("#ovbeam"));
await shot("15-old-feeder");

print("a computer, in English");
const q = await open({ viewport: { width: 1280, height: 900 }, hasTouch: false }, "en");
await q.waitForTimeout(800);
await q.screenshot({ path: path.join(outDir, "16-computer.png") });
ok(/feeder/i.test(await q.locator("#rdytx").textContent()), "English", await q.locator("#rdytx").textContent());
ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll");
await q.evaluate(() => { location.hash = "#/menu/dev"; }); await q.waitForTimeout(1500);
await q.screenshot({ path: path.join(outDir, "17-computer-dev.png") });

print("on a phone, Wake opens the SMS app");
const r = await open({ userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36" });
time.add(600); await r.waitForTimeout(3600);
const cdp = await r.context().newCDPSession(r), nav = [];
cdp.on("Page.frameRequestedNavigation", e => nav.push(e.url));
await cdp.send("Page.enable");
await r.locator("#rdybtn").click(); await r.waitForTimeout(300);
await r.screenshot({ path: path.join(outDir, "18-phone-wake.png") });
await r.locator("#sheetsave").click(); await r.waitForTimeout(600);
ok(nav.some(u => u === "sms:?body=BUDI"), "the SMS app with BUDI written and no number in it", nav);
ok(await r.evaluate(() => document.getElementById("rdy").dataset.m) === "waking", "the page waits for the feeder meanwhile");

print("the way in: racun.html");
const cx = await br.newContext({ viewport: { width: 390, height: 844 }, locale: "sl-SI" });
await k.route(cx);
const s1 = await cx.newPage();
s1.on("pageerror", e => errors.push("racun: " + e));
const signIn = async mail => {
  await s1.goto(k.BASE + "/racun.html");
  await s1.waitForSelector("#fMail:visible", { timeout: 10000 });
  const n = k.mails.length;
  await s1.fill("#fMail", mail); await s1.click("#mailGo"); await s1.waitForTimeout(700);
  if (await s1.locator("#mkAcct:visible").count()) { await s1.click("#mkAcct"); await s1.waitForTimeout(700); }
  if (k.mails.length === n) return false;
  await s1.fill("#fCode", /\b(\d{3}) (\d{3})\b/.exec(k.mails[k.mails.length - 1].text).slice(1).join(""));
  return true;
};
time.add(120);
ok(await signIn("lovec@example.si") && await s1.waitForURL(/\/naprava\//, { timeout: 10000 }).then(() => true, () => false), "signed in: the app opens by itself", s1.url());
await s1.goto(k.BASE + "/racun.html#/acct/profile"); await s1.waitForTimeout(1500);
ok(/racun\.html#\/acct\/profile$/.test(s1.url()) && await s1.locator("#fName").isVisible() && await s1.locator("input[type=tel]").count() === 0, "the account's details stay here, without a phone number");
await s1.screenshot({ path: path.join(outDir, "19-account.png") });
await s1.locator("#tabbar a").first().click(); await s1.waitForTimeout(1500);
ok(/\/naprava\//.test(s1.url()), "Naprave leads back to the app", s1.url());
await s1.goto(k.BASE + "/racun.html#/HF-0B0002/over");
ok(await s1.waitForURL(/\/naprava\//, { timeout: 8000 }).then(() => true, () => false) && await s1.evaluate(() => localStorage.getItem("hf_dev")) === "HF-0B0002", "an old link to a feeder opens that feeder in the app");
await s1.goto("about:blank"); await s1.goto(k.BASE + "/racun.html?stari=1"); await s1.waitForTimeout(1800);
ok(/stari=1/.test(s1.url()) && await s1.locator("#devPane").isVisible(), "?stari=1: the old portal", s1.url());
await s1.evaluate(() => localStorage.clear());
ok(await signIn("novinec@example.si"), "(a new account)");
await s1.waitForTimeout(1500);
ok(/racun\.html/.test(s1.url()) && await s1.locator("#mkCode").isVisible(), "a new account without a feeder: the pairing code", s1.url());
await s1.goto(k.BASE + "/naprava/"); await s1.waitForTimeout(2500);
ok(/racun\.html#\/acct\/pair/.test(s1.url()), "the app sends it there too", s1.url());
await s1.screenshot({ path: path.join(outDir, "20-pair.png") });

ok(errors.length === 0, "no script errors", errors);
await br.close(); k.close();
print(`\n${pass} passed, ${fail} failed  (screenshots: ${outDir})`);
process.exit(fail ? 1 : 0);
