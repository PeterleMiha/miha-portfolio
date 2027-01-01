/* UI test of the app on the website (naprava/index.html, built in HuntersFeeder-V3 with
   tools/build_ui.py --cloud) in real Chrome: the real Worker module and a simulated feeder
   with firmware 3.3 behind it (local-stack.mjs, hf-sim.mjs). What the owner does with it:
   wake the feeder with BUDI, see how long it listens, change settings, feed, fill the
   barrel, read the statistics, update - and that no phone number is asked for or shown.
   (A feeder from 3.5.1, run from the website in full: test-nadzor-ui.mjs.)

   Run (playwright-core is resolved from the CURRENT folder, so install it in a scratch one):
     cd <scratch> && npm i playwright-core
     node <miha-portfolio>/tools/test-naprava-ui.mjs [<screenshot dir>]               every part, side by side, ~1.5 min
     node <miha-portfolio>/tools/test-naprava-ui.mjs --part phone [<screenshot dir>]
   Every part has its own server, feeders and browser and depends on no other.
   Chrome: $CHROME, else the usual Windows install. Exit status 0 = every check passed.     */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const argv = process.argv.slice(2), where = argv.indexOf("--part"), part = where >= 0 ? argv.splice(where, 2)[1] : "";
const outDir = argv[0] || path.join(os.tmpdir(), "hf-naprava-ui");
fs.mkdirSync(outDir, { recursive: true });
const PARTS = {};
let pass = 0, fail = 0;
const ok = (c, what, extra) => { if (c) { pass++; print("  ok   " + what); } else { fail++; print("  FAIL " + what + (extra !== undefined ? "  -> " + JSON.stringify(extra).slice(0, 400) : "")); } };
const print = console.log.bind(console);

/* ---- what every part starts with: an account with two feeders, one 45 days old with 3.3, one still on 3.2.4 ---- */
let k, time, me, a, b, br, p;
const errors = [], sent = [], N0 = Math.floor(Date.now() / 1000);
async function setup() {
  let stack;
  ({ stack, time } = await import("./local-stack.mjs"));
  k = await stack({ DEV_CODE: "Srna-42", ADMIN_EMAILS: "podjetje@example.si" });
  k.files.set("latest.json", Buffer.from(JSON.stringify({ ver: "3.3.1", file: "HuntersFeeder-3.3.1.hfu", size: 60000, notes: { sl: "Poskusna nova različica.", en: "A test version." } })));
  k.files.set("HuntersFeeder-3.3.1.hfu", Buffer.alloc(60000, 7));
  time.add(-45 * 86400);
  me = await k.login("lovec@example.si");
  a = await k.feeder("HF-0A0001", me.token);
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
  b = await k.feeder("HF-0B0002", me.token, "3.2.4");
  b.s.cfg["sys.name"] = "Jelen Krim";
  await b.session(true);
  const { chromium } = createRequire(path.join(process.cwd(), "x.js"))("playwright-core");
  br = await chromium.launch({ executablePath: process.env.CHROME || ["C:/Program Files/Google/Chrome/Application/chrome.exe"].find(f => fs.existsSync(f)), headless: true, args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost"] });
}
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
/* the page of the part, and what is done with it */
const shot = n => p.screenshot({ path: path.join(outDir, n + ".png") });
const go = async r => { await p.evaluate(x => { location.hash = "#" + x; }, r); await p.waitForTimeout(450); };
const tx = s => p.locator(s).first().textContent();
const bar = () => p.evaluate(() => { const e = document.getElementById("rdy"); return { m: e.dataset.m, low: e.dataset.low, w: parseFloat(e.querySelector("i").style.width), t: e.querySelector("#rdytx").textContent, btn: !e.querySelector("#rdybtn").hidden }; });
const until = (f, what, ms = 9000) => p.waitForFunction(f, null, { timeout: ms }).then(() => true, () => { print("       (waited for " + what + ")"); return false; });
const sync = async (f = a) => { await f.session(true); };                /* the feeder's 5 s exchange */
const yes = () => p.locator("#sheetsave").click();
const cmds = c => sent.filter(x => x.includes('/cmd ') && x.includes('"c":"' + c + '"'));
const partOf = id => p.evaluate(i => { const e = document.querySelector('[data-p="' + i + '"]'); return { lv: e.dataset.lv, t: e.textContent }; }, id);
/* what the story had done before some of the parts */
const firmware = async v => { a.fw = a.s.fw = v; a.s.needFull = true; await sync(); };
const developer = () => k.call("POST", "/api/me/dev", { token: me.token, body: { code: "Srna-42" } });
const numbers = async () => {
  /* (V3 step 236, owner: "številka krmilnika naj se pokaže, številka uporabnika/lastnika naj bo skrita") the feeders' own numbers */
  a.s.cfg["sim.msisdn"] = "+38641000001"; a.s.cfg["owner.phone"] = "+38641000009"; b.s.cfg["sim.msisdn"] = "+38631000002";
  await a.session(true); await b.session(true);
};

/* ================ phone: what the owner does on a phone: wake, change, feed, the barrel, a fault, the update ================ */
PARTS.phone = async () => {
  p = await open();
  print("asleep: the overview");
  await p.waitForTimeout(700);
  let x = await bar();
  ok(x.m === "sleep" && x.btn && /pogleda (jutri )?ob \d\d:\d\d/.test(x.t), "the bar: it sleeps, when it looks in next, a Wake button", x);
  ok(await tx("#title") === "Srnjak 1", "the feeder's name on top", await tx("#title"));
  /* (step 235, owner: "dodaš logo, da ne vtipkavam huntersfeeder.com, ampak samo kliknem nanj") a phone: the overview's logo is the link */
  ok(await p.evaluate(() => { const h = document.querySelector(".topbar>a.cl-home"), r = h && h.getBoundingClientRect();
    return !!h && h.contains(document.getElementById("brand")) && new URL(h.href).pathname === "/" && r.height >= 44 && !!h.getAttribute("aria-label") && !document.querySelector("#app>.cl-logo").offsetParent; }),
     "(step 235) a phone: the logo over the overview opens the home page", await p.evaluate(() => (document.querySelector(".cl-home") || {}).outerHTML));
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
};

/* ================ log: developer mode: the live log ================ */
PARTS.log = async () => {
  await firmware("3.3.1");
  p = await open();
  print("the developer mode");
  await go("/menu/dev"); await p.waitForTimeout(500);
  ok(!(await p.locator("#tpre").isVisible()), "locked without the code");
  await shot("13-dev-locked");
  await p.locator("#dvcode").click(); await p.waitForTimeout(300);
  await p.fill("#sheetinput", "Srna-42"); await yes(); await p.waitForTimeout(1200);
  ok(await p.locator("#tpre").isVisible(), "the code opens the terminal");
  print("developer mode: the log runs by itself (2026-12-16)");
  ok(/Naprava spi/.test(await tx("#tlive")) && await p.locator("#twake").isVisible() && !cmds("live").length, "asleep: it says so, offers to wake it, and asks for nothing yet", await tx("#tlive"));
  a.logBoot([["E_GNSS_TIMEOUT", 0, N0 - 5 * 86400], ["E_MOTOR_JAM", 35, "+4s up"], ["E_MODEM_TIMEOUT", 9000, N0 - 3600]]);
  a.logRaw("📶 [NET] on A1 SI, Cat-M, band 20\n📨 [SMS] queued for +38641234567\n⚠️ [GNSS] search failed after 180s");
  a.wake(); await sync();
  for (let i = 0; i < 16 && !cmds("live").length; i++) await p.waitForTimeout(500);
  ok(await until(() => /Zaganjam|teče/.test(document.getElementById("tlive").textContent), "the start", 9000) && cmds("live").length === 1 && /"m":10/.test(cmds("live")[0]), "awake: the page asks for the live log by itself, once", cmds("live"));
  await sync(); await sync();
  ok(await until(() => /\[NET\] on A1 SI/.test(document.getElementById("tpre").textContent), "the log", 9000), "the feeder's log arrives without a button", (await tx("#tpre")).slice(0, 200));
  ok(await until(() => /^Dnevnik teče/.test(document.getElementById("tlive").textContent) && /pred \d+ s/.test(document.getElementById("tlivep").textContent), "the status", 5000), "it says the log runs and when the last lines came", [await tx("#tlive"), await tx("#tlivep")]);
  ok(!/\+?38641234567/.test(await tx("#tpre")), "no whole phone number in it");
  a.logRaw("🔎 [NET] searching Cat-M: 12 / 60 s"); await sync();
  ok(await until(() => /searching Cat-M: 12/.test(document.getElementById("tpre").textContent), "the next line", 9000), "a new line follows in a few seconds");
  await shot("14-terminal");
  const names = [], nCfg = () => sent.filter(x => /\/cfg .*"log\.cloud_lvl"/.test(x)).length, n0 = nCfg();
  for (let v = 0; v < 5; v++) names.push(await p.evaluate(v => { const i = document.getElementById("tlvls"); i.value = v; i.dispatchEvent(new Event("input", { bubbles: true })); return document.getElementById("tlvln").textContent; }, v));
  ok(JSON.stringify(names) === JSON.stringify(["Nizko", "Srednje", "Visoko", "Zelo visoko", "Max"]), "the slider: five levels by name", names);
  /* back to where it was: Chrome sends "change" only when a drag ends at another value than the script had set */
  await p.evaluate(() => { const i = document.getElementById("tlvls"); i.value = 1; i.dispatchEvent(new Event("input", { bubbles: true })); });
  await p.waitForTimeout(1300);
  ok(nCfg() === n0, "nothing is sent while it is dragged", sent.slice(-1));
  const sl = await p.locator("#tlvls").boundingBox();
  await p.mouse.move(sl.x + 14, sl.y + sl.height / 2); await p.mouse.down(); await p.mouse.move(sl.x + sl.width / 2, sl.y + 20, { steps: 4 }); await p.mouse.move(sl.x + sl.width - 14, sl.y + 20, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(1400);
  ok(nCfg() === n0 + 1 && sent.some(x => /\/cfg .*"log\.cloud_lvl":4/.test(x)) && await tx("#tlvln") === "Max", "dragged to Max: sent once, when let go", sent.slice(-2));
  await sync();
  ok(a.s.cfg["log.cloud_lvl"] === 4, "and the feeder has it");
  ok(await p.locator("#tcats [data-cat]:visible").count() === 10, "ten filters are on the screen without opening anything", await p.locator("#tcats [data-cat]").count());
  ok(JSON.stringify((await p.locator("#tcats button").allTextContents()).slice(0, 2)) === '["Vse","Samo napake"]' && await p.locator("#tcats .on").count() === 1, "Vse and Samo napake come first; Vse is on");
  await p.locator('#tcats [data-cat="sms"]').click(); await p.waitForTimeout(200);
  ok(!/\[NET\]/.test(await tx("#tpre")) && /\[SMS\]/.test(await tx("#tpre")) && /skriva \d+ vrstic/.test(await tx("#thid")), "one tap: only that topic stays", await tx("#thid"));
  await p.locator('#tcats [data-cat="net"]').click(); await p.waitForTimeout(200);
  ok(/\[NET\]/.test(await tx("#tpre")) && /\[SMS\]/.test(await tx("#tpre")) && !/\[GNSS\]/.test(await tx("#tpre")), "the next tap adds a topic");
  await p.locator('#tcats [data-cat="sms"]').click(); await p.waitForTimeout(200);
  ok(/\[NET\]/.test(await tx("#tpre")) && !/\[SMS\]/.test(await tx("#tpre")), "a tap on a chosen one takes it away");
  await p.locator('#tcats [data-cat="net"]').click(); await p.waitForTimeout(200);
  ok(/\[SMS\]/.test(await tx("#tpre")) && /\[GNSS\]/.test(await tx("#tpre")) && await p.locator('#tcats [data-quick="all"].on').count() === 1, "the last one taken away: everything shows again");
  await p.getByRole("button", { name: "Samo napake", exact: true }).click(); await p.waitForTimeout(200);
  ok(/\[GNSS\] search failed/.test(await tx("#tpre")) && !/\[SMS\]/.test(await tx("#tpre")), "faults only", (await tx("#tpre")).slice(0, 200));
  await p.getByRole("button", { name: "Vse", exact: true }).click();
  await p.fill("#tfind", "cat-m"); await p.waitForTimeout(400);
  ok(/searching Cat-M/.test(await tx("#tpre")) && !/\[SMS\]/.test(await tx("#tpre")), "search: only the lines with the word", (await tx("#tpre")).slice(0, 200));
  await p.fill("#tfind", ""); await p.waitForTimeout(400);
  ok(/^\d\d:\d\d:\d\d  .*\[NET\]/m.test(await tx("#tpre")) && /^── /m.test(await tx("#tpre")), "every line has its time in front, a heading does not", (await tx("#tpre")).slice(0, 200));
  await p.locator("#ttime").scrollIntoViewIfNeeded(); await shot("14t-times");
  await p.locator("#ttime").click(); await p.waitForTimeout(300);
  ok(!/^\d\d:\d\d:\d\d  /m.test(await tx("#tpre")) && await p.evaluate(() => localStorage.getItem("hf_ttime")) === "0", "the switch off: without the time, and remembered", (await tx("#tpre")).slice(0, 200));
  await p.locator("#ttime").click(); await p.waitForTimeout(300);
  time.add(8 * 60 + 45); a.wake(); await sync();
  ok(await until(() => true, "") && await (async () => { for (let i = 0; i < 12 && cmds("live").length < 2; i++) { await p.waitForTimeout(700); } return cmds("live").length === 2; })(), "before the ten minutes end it asks again", cmds("live"));
  await sync();
  /* (HuntersFeeder step 250) one switch, "Dnevnik ob vsakem stiku" (3.4+); this feeder has 3.3: no switch, the stream runs */
  ok(await p.locator("#tauto").count() === 0 && await p.locator("#tcauto").isDisabled() && a.live(), "before 3.4: no switch, the stream runs by itself");
};

/* ================ service: developer mode: Servis, and what a feeder from 3.4 measures of itself ================ */
PARTS.service = async () => {
  /* the feeder's own log has come in through the Terminal, as in the part "log" */
  await firmware("3.3.1"); await developer();
  p = await open();
  a.logBoot([["E_GNSS_TIMEOUT", 0, N0 - 5 * 86400], ["E_MOTOR_JAM", 35, "+4s up"], ["E_MODEM_TIMEOUT", 9000, N0 - 3600]]);
  a.wake(); await sync(); await go("/menu/dev");
  for (let i = 0; i < 24 && !cmds("live").length; i++) await p.waitForTimeout(500);
  await sync(); await sync();
  await until(() => /E_MODEM_TIMEOUT/.test(document.getElementById("tpre").textContent), "the feeder's list of faults in the Terminal", 12000);
  print("developer mode: service");
  await go("/menu/service"); await p.waitForTimeout(900);
  ok(await p.locator("#svlist .cl-part").count() === 9, "nine parts of the feeder", await p.locator("#svlist .cl-part").count());
  ok((await partOf("motor")).lv === "ok" && (await partOf("link")).lv === "ok" && (await partOf("clock")).lv === "na", "what works is fine; what nobody reported on says no data", [await partOf("motor"), await partOf("clock")]);
  ok(/Motor zagozden/.test(await tx("#sverrs")) && /GPS ni našel položaja/.test(await tx("#sverrs")) && /E_MODEM_TIMEOUT/.test(await tx("#sverrs")), "the faults from the feeder's start are listed in words", await tx("#sverrs"));
  a.s.jam = true;
  a.logRaw("🚨 [MOTOR] JAM: no voltage by DAC 96 (booster off, or cut at once) — rail 0.12V at DAC 96 (target 12.0V, best 3.5V this run) — motor cut + stuck flag");
  a.wake(); await sync(); await sync();
  ok(await until(() => /Pretvornik za motor ne daje napetosti/.test(document.querySelector('[data-p="motor"]').textContent), "the motor's verdict", 14000) && (await partOf("motor")).lv === "trip", "a dead motor converter is told from a stuck impeller", await partOf("motor"));
  ok(/Do naprave bo treba/.test(await tx("#svsum")) && /spajkalnik/.test(await tx("#svsum")) && !/čiščenje veternice/.test(await tx("#svsum")), "the sum: go there, take the soldering iron", await tx("#svsum"));
  await shot("14a-service");
  a.logRaw("🚨 [MOTOR] JAM: the booster cut its output — rail 1.10V at DAC 140 (target 12.0V, best 11.6V this run) — motor cut + stuck flag"); await sync(); await sync();
  ok(await until(() => /Veternica se je zataknila/.test(document.querySelector('[data-p="motor"]').textContent), "the other verdict", 12000) && !/spajkalnik/.test(await tx("#svsum")), "voltage first, then the cut: the impeller; no soldering iron", await tx("#svsum"));
  a.s.jam = false; await sync(); await sync();
  const dx = (st, o) => p.evaluate(([st, o]) => { const D = HF.cloud.dev, x = D.facts(); Object.assign(x, o || {}); x.s = Object.assign({}, x.s, st || {}); if (o && o.cmds) x.det = Object.assign({}, x.det, { cmds: o.cmds }); const v = D.diagnose(x), m = {}; v.parts.forEach(q => { m[q.id] = q; }); return { worst: v.worst, bring: v.bring, m }; }, [st, o]);
  let d = await dx({ "calib.motor_stuck": false }, { cmds: [{ id: 999, c: "fw.update", a: { v: "9.9.9" }, status: "fail", created: N0, done: await p.evaluate(() => HF.cloud.sec()), result: "rolled back: modem" }] });
  ok(d.m.fw.lv === "far" && /Samo neuspešna posodobitev/.test(d.m.fw.head) && !d.bring.length, "a failed update: from here, nothing to bring", d.m.fw);
  d = await dx({ "feed.sensor_covered": true, "feed.cap_fs": 100, "feed.used_fs": 170 });
  ok(d.m.sensor.lv === "watch" && d.m.sensor.bring.includes("iron"), "a sensor that always sees feed is suspected", d.m.sensor);
  const nowS = await p.evaluate(() => HF.cloud.sec()), sk = [{ k: "skip", t: nowS - 90000, d: { why: "late" } }, { k: "skip", t: nowS - 3600, d: { why: "empty" } }];
  d = await dx({ "feed.empty_lock": true, "feed.sensor_covered": false, "feed.sensor_ok": true, "feed.level_pct": 0 }, { ev: sk });
  ok(d.m.sensor.lv === "watch" && /stoji/.test(d.m.sensor.head) && /do krme|krma spet v sodu/.test(d.m.sensor.why.join()) && d.m.motor.why.some(x => /Preskočena krmljenja po urniku v 14 dneh: 2, .*\(sod je prazen\)/.test(x)),
     "(step 294) the schedule waits for food: said under the sensor, and the skipped feedings with the last reason", [d.m.sensor, d.m.motor.why]);
  d = await dx({ "batt.pct": 9 });
  ok(d.m.batt.lv === "trip" && d.bring.includes("batt") && d.worst === "trip", "an empty battery: bring one", d.m.batt);
  d = await dx({}, { errs: null, ls: [] });
  ok(d.m.store.lv === "na", "without the log nothing claims there are no faults", d.m.store);
  const n1 = cmds("log.get").length;
  a.wake(); await sync(); await until(() => document.getElementById("rdy").dataset.m === "awake", "awake");
  await p.locator("#svcheck").click(); await p.waitForTimeout(1500);
  ok(cmds("log.get").length === n1 + 2 && /"k":"ls"/.test(cmds("log.get").pop()), "Preglej napravo asks for the log and the saved sessions", cmds("log.get").slice(n1));
  await sync(); await sync(); await p.waitForTimeout(5000);
  ok(/Preglej napravo/.test(await tx("#svcheck")) && await p.locator("#svcheck").isEnabled(), "and is ready again when they came", await tx("#svcheck"));

  print("firmware 3.4: the feeder measures its own parts");
  ok(/od različice 3\.4\.0/.test(await tx("#svms")), "an older feeder: it says from which version", await tx("#svms"));
  await go("/menu/settings"); await p.waitForTimeout(500);
  ok(await p.locator("[data-row] [data-set]:disabled").count() === 4, "three settings wait for 3.4, the look for 3.5.1", await p.locator("[data-row] [data-set]:disabled").count());
  a.fw = a.s.fw = "3.4.0"; a.s.needFull = true; a.logBoot([]);
  await sync(); await p.waitForTimeout(4000);
  await go("/menu/service"); await p.waitForTimeout(900);
  time.add(420); await sync(); await until(() => document.getElementById("rdy").dataset.m === "sleep", "it to fall asleep", 17000);
  await p.locator("#svcheck").click(); await p.waitForTimeout(400);
  ok(/Ob naslednjem stiku/.test(await tx("#sheetalt")) && /motor ne zavrti/.test(await tx("#sheet")), "asleep: wake it, or let it measure at its next contact", await tx("#sheet"));
  await shot("14d-service-asleep");
  await p.locator("#sheetalt").click(); await p.waitForTimeout(1200);
  ok(cmds("svc.report").length === 1 && /"k":"ls"/.test(cmds("log.get").pop()) && !sent.slice(-3).some(x => /"wake":1/.test(x)), "both are asked for, nobody sends an SMS", sent.slice(-3));
  await sync();
  ok(await until(() => /lučka ugasnjena 4, prižgana 305/.test(document.getElementById("svms").textContent), "the measurements", 25000), "the measurements are on the page", await tx("#svms"));
  const ms = await tx("#svms");
  ok(/pas 20 · RSRP -96 dBm/.test(ms) && /1951B16SIM7070/.test(ms) && /dobil 11,9 V od 12,0 V/.test(ms) && /prosto 118 KB/.test(ms), "signal, modem, motor and memory among them", ms);
  ok(/nima zapisanih napak/.test(await tx("#sverrs")) && (await partOf("store")).lv === "ok", "the feeder's own list of faults is empty, so the old ones are gone", await tx("#sverrs"));
  ok(/Lučka in sprejemnik delata/.test((await partOf("sensor")).t) && (await partOf("sensor")).lv === "ok", "the sensor: tested, the lamp and the receiver work", await partOf("sensor"));
  await shot("14e-service-measured");
  const repOf = parts => { a.parts = parts; const o = JSON.parse(a.report()); a.parts = null; return { t: Math.floor(Date.now() / 1000) + time.shift / 1000, r: o }; };
  const FULL = { "feed.sensor_covered": true, "feed.cap_fs": 100, "feed.used_fs": 170 };
  d = await dx(FULL, { rep: repOf({ ir: { dark: [0, 1, 2], lit: [0, 2, 4] } }) });
  ok(d.m.sensor.lv === "trip" && /lučka ali sprejemnik je okvarjen/.test(d.m.sensor.head) && d.bring.includes("iron") && d.bring.includes("sensor"), "no light gets through after more than a barrel was thrown: the sensor is dead, take the iron", d.m.sensor);
  d = await dx(FULL, { rep: repOf({}) });
  ok(d.m.sensor.lv === "watch" && /Senzor dela/.test(d.m.sensor.head) && !d.m.sensor.bring.includes("iron"), "the same barrel, but the parts work: caked feed, no iron", d.m.sensor);
  d = await dx({ "feed.sensor_covered": true, "feed.used_fs": 5 }, { rep: repOf({ ir: { dark: [3900, 4000, 4095], lit: [4000, 4050, 4095] } }) });
  ok(d.m.sensor.lv === "watch" && /ponoči/.test(d.m.sensor.why.join(" ")), "light without the lamp: check again at night", d.m.sensor);
  d = await dx({ "calib.motor_stuck": true }, { ls: [], rep: repOf({ motor: { jam: { t: N0, kind: 1, end: 3, pct: 0, target: 12000, best: 1200, best_dac: 96, pack_min: 3900, c: [] } } }) });
  ok(/Pretvornik/.test(d.m.motor.head) && d.bring.includes("booster") && d.bring.includes("iron"), "a jam known only from the report: the converter", d.m.motor);
  d = await dx({ "calib.motor_stuck": true }, { ls: [], rep: repOf({ motor: { jam: { t: N0, kind: 1, end: 3, pct: 0, target: 12000, best: 3400, best_dac: 96, pack_min: 3900, c: [] } } }) });
  ok(/Veternica/.test(d.m.motor.head) && /ni šla čez 5 V/.test(d.m.motor.why.join(" ")) && d.bring.includes("tools") && d.bring.includes("booster"), "3.4 V: under 5 V the motor is stuck (step 304)", d.m.motor);
  d = await dx({ "calib.motor_stuck": true }, { ls: [], rep: repOf({ motor: { jam: { t: N0, kind: 1, end: 3, pct: 0, target: 12000, best: 11600, best_dac: 140, pack_min: 3600, c: [] } } }) });
  ok(/Veternica/.test(d.m.motor.head) && !d.bring.includes("iron"), "or the impeller", d.m.motor);
  d = await dx({}, { rep: repOf({ batt: { adc_mv: 0 }, net: { rsrp: -121, rsrq: -17, snr: -5 }, fw: { last: { from: "3.4.0", to: "3.4.1", ok: false, check: "modem", detail: "no answer" } } }) });
  ok(d.m.batt.lv === "trip" && d.m.modem.lv === "watch" && d.m.modem.bring.includes("antenna") && d.m.fw.lv === "far" && /3\.4\.1/.test(d.m.fw.why.join(" ")), "a dead battery gauge, a weak signal, an update that went back", [d.m.batt.head, d.m.modem, d.m.fw]);
  await go("/menu/dev"); await p.waitForTimeout(700);
  await p.locator("#tcauto").click(); await p.waitForTimeout(1500); await sync();
  ok(a.s.cfg["log.cloud_auto"] === true && await p.locator("#tcauto.on").count() === 1, "the log at every contact: one switch under the levels", a.s.cfg["log.cloud_auto"]);
  a.logRaw("🌙 [FEED] while nobody watched"); await sync();
  ok(await until(() => /while nobody watched/.test(document.getElementById("tpre").textContent), "the line", 25000) && !/"dark":/.test(await tx("#tpre")), "its lines come without the live log; the report itself is not in the terminal");
  await shot("14f-terminal-auto");
  await p.reload();
  ok(await until(() => /while nobody watched/.test((document.getElementById("tpre") || {}).textContent || ""), "the log after a reload", 8000), "the page loaded again right here: the log is back at once");
};

/* ================ days: developer mode: the log by day and by wake ================ */
PARTS.days = async () => {
  await firmware("3.4.0"); await developer(); a.s.cfg["log.cloud_auto"] = true;
  a.logBoot([]); a.wake(); await sync();
  p = await open(); await go("/menu/dev");
  print("developer mode: the log by day and by wake (owner, 2026-12-18), the calendar and the real reasons (2026-12-19)");
  a.logRaw("🚀 [BOOT] wake reason: RTC_TIMER — RTC timer: scheduled wake (esp cause=4)\n💾 [STORE] boot #41, schema v9\n✅ [CLOUD] exchange ok");
  a.logRaw("🚀 [BOOT] wake reason: RING — EXT0: SIM7070G RI pulled GPIO35 LOW (SMS/call)\n⚠️ [SIM] slow answer\n❌ [ERROR] E_MOTOR_JAM param=3");
  a.logRaw("🚀 [BOOT] wake reason: RTC_TIMER — RTC timer: scheduled wake (esp cause=4) | why=FEED\n⚠️ [BATT] sag one\n⚡ [BATT] sag two\n✅ [FEED] done");
  a.logRaw("🚀 [BOOT] wake reason: RING — EXT0: SIM7070G RI pulled GPIO35 LOW (SMS/call) (esp cause=2) | why=RING\n✉️ [SMS] from +386*****567: \"INFO\" -> INFO (reply ok)");
  await sync();
  const wkOf = s => p.locator("#twakes .cl-wk", { hasText: s }).first();
  ok(await until(() => [...document.querySelectorAll("#twakes .cl-wk")].some(b => /SMS ukaz/.test(b.textContent)), "the wakes", 25000) &&
     /Danes/.test(await tx("#tdayn")) && await p.locator("#tcal .cl-cd.now.sel.lv4").count() === 1,
     "the calendar: today chosen and red (a wake had an error), its wakes listed", [await tx("#tdayn"), await p.locator("#tcal .cl-cd.now").getAttribute("class")]);
  ok(await p.locator("#tcal .cl-cd").count() >= 28 && await p.locator("#tcal .cl-cd.now ~ .cl-cd:not([disabled])").count() === 0 && await p.locator("#tleg .cl-cd").count() === 7 &&
     await p.locator("#tmnext").isDisabled(), "a month of days, none after today can be chosen, the legend, no month after this one");
  const wk = await p.locator("#twakes .cl-wk").allTextContents();
  ok(wk.some(x => /Bujenje \d+ · \d\d:\d\d · Bujenje z uro/.test(x) && /Brez težav/.test(x) && /zagon #41/.test(x)) &&
     /E_MOTOR_JAM/.test(await wkOf("Klic ali SMS").textContent()) && /1 opozorilo/.test(await wkOf("Klic ali SMS").textContent()) &&
     /\blv4\b/.test(await wkOf("Klic ali SMS").getAttribute("class")),
     "each wake: its number, time, reason, errors; an older feeder's (no why=) by its three words; one with an error red", wk);
  ok(/\blv2\b/.test(await wkOf("Ura hranjenja").getAttribute("class")) && /2 opozorili/.test(await wkOf("Ura hranjenja").textContent()) &&
     /\blv0\b/.test(await wkOf("SMS ukaz").getAttribute("class")),
     "3.4.0 says why: Ura hranjenja (two warnings: yellow-orange), SMS ukaz (an [SMS] from line in it, green)", wk);
  await wkOf("Klic ali SMS").click(); await p.waitForTimeout(300);
  ok(/E_MOTOR_JAM/.test(await tx("#tpre")) && !/exchange ok/.test(await tx("#tpre")), "one wake chosen: the terminal shows only it", (await tx("#tpre")).slice(0, 200));
  const prb = await p.locator("#twakes .cl-probs li").allTextContents();
  ok(prb.length === 2 && /^Opozorilo · \d\d:\d\d:\d\d/.test(prb[0]) && /slow answer/.test(prb[0]) && /^Napaka/.test(prb[1]) && /E_MOTOR_JAM/.test(prb[1]),
     "under it, its warnings and errors, so it is clear whether to read the terminal", prb);
  ok(/Klic ali SMS/.test(await tx("#tvt")) && await p.locator("#tallday").isVisible(), "above the terminal: the day and the wake shown, and the way back to the whole day", await tx("#tvt"));
  await wkOf("SMS ukaz").click(); await p.waitForTimeout(300);
  ok(/Brez napak in opozoril/.test(await tx("#twakes .cl-probs")), "a clean wake says so", await tx("#twakes .cl-probs"));
  await p.locator("#tonly").check(); await p.waitForTimeout(200);
  ok(!(await p.locator("#twakes .cl-wk.lv0:not(.all)").count()) && await p.locator("#twakes .cl-wk.lv4").count() >= 1, "only the wakes with problems");
  await p.locator("#tonly").uncheck();
  await p.locator("#tallday").click(); await p.waitForTimeout(300);
  ok(/E_MOTOR_JAM/.test(await tx("#tpre")) && /exchange ok/.test(await tx("#tpre")) && !(await p.locator("#tallday").isVisible()), "Cel dan: all of today again");
  const f2 = await p.evaluate(() => { document.querySelector('#tcats [data-quick="all"]').click(); const b = [...document.querySelectorAll("#tcats .cl-cat[data-cat]")].slice(0, 2); b.forEach(x => x.click()); return b.filter(x => x.classList.contains("on") || x.getAttribute("aria-pressed") === "true").length; });
  ok(f2 === 2, "two filters at once", f2);
  await p.locator('#tcats [data-quick="all"]').click(); await p.waitForTimeout(200);
  ok(await p.locator("#tpre .ln.e").count() >= 1 && await p.locator("#tpre .ln.w").count() >= 1 && await p.locator("#tpre .ln.o").count() >= 3 &&
     await p.evaluate(() => { const l = document.querySelector("#tpre .ln.e"); return getComputedStyle(l).backgroundColor !== getComputedStyle(document.querySelector("#tpre .ln.o")).backgroundColor; }),
     "lines (2026-12-21): errors red, warnings orange, the rest a faint green");
  await wkOf("Klic ali SMS").click(); await p.waitForTimeout(300);
  const [aiDl] = await Promise.all([p.waitForEvent("download", { timeout: 8000 }).catch(() => null), p.locator("#tai").click()]);
  const ai = aiDl ? fs.readFileSync(await aiDl.path(), "utf8") : "";
  ok(aiDl && /_za-claude_/.test(aiDl.suggestedFilename()) && /^\uFEFF?# HuntersFeeder terminal export for Claude/.test(ai) && /wake \d+ at \d\d:\d\d \(RING: /.test(ai) &&
     /E_MOTOR_JAM/.test(ai) && !/exchange ok/.test(ai) && /\d\d:\d\d:\d\d  ❌/.test(ai), "🤖 Za Claude: the chosen wake, whole, with a header and the times", aiDl && [aiDl.suggestedFilename(), ai.slice(0, 300)]);
  await p.locator("#tallday").click(); await p.waitForTimeout(300);
  await shot("14h-terminal-days");
  ok(/^7 dni$/.test(await tx("#tkeep .on")) && /31 dni ≈/.test(await tx("#tkeeph")) && /na bujenje/.test(await tx("#tkeeph")) && /Shranjeno/.test(await tx("#tkeeps")),
     "kept 7 days (three buttons); how much space, per wake, per day, per choice, folded under one line", [await tx("#tkeep .on"), await tx("#tkeeps")]);
  await p.locator('#tkeep [data-k="31"]').click();
  ok(await until(() => /31 dni/.test(document.querySelector("#tkeep .on").textContent), "31", 5000) && await (async () => { await p.waitForTimeout(1200); return sent.some(x => /termkeep \{"days":31\}/.test(x)); })(),
     "31 days: saved for this feeder, without asking (nothing is thrown away)", sent.slice(-2));
  await p.locator('#tkeep [data-k="7"]').click(); await p.waitForTimeout(400);
  ok(await p.locator("#sheet.on").count() === 1, "fewer days: asked first, the older ones go at once", await tx("#sheet"));
  await yes(); await p.waitForTimeout(1500);
  ok(sent.some(x => /termkeep \{"days":7\}/.test(x)), "and then saved", sent.slice(-2));
  a.wake(); await sync(); await p.waitForTimeout(3600);
};

/* ================ export: developer mode: several days of the log in one file, for Claude ================ */
PARTS.export = async () => {
  await firmware("3.4.0"); await developer(); a.s.cfg["log.cloud_auto"] = true;
  a.logBoot([]); a.wake(); await sync();
  print("developer mode: 3 days, 7 days or all of the log in one file (owner, 2026-12-28)");
  /* straight into the table, at noon of that day: 5 days back (4 has no log), one of them longer than ten pages of 200 */
  const noon = d => { const x = new Date(); x.setHours(12, 0, 0, 0); x.setDate(x.getDate() - d); return Math.floor(x.getTime() / 1000); };
  const iso = d => { const x = new Date(noon(d) * 1000); return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0"); };
  const put = (t, kind, txt) => k.env.DB.prepare("INSERT INTO device_term (device_id, t, k, f, a, b, txt) VALUES (?,?,?,?,?,?,?)").bind("HF-0A0001", t, kind, null, t, t + 1, txt).run();
  const BOOT = "🚀 [BOOT] wake reason: RTC_TIMER — RTC timer: scheduled wake (esp cause=4)\n", LONG = 2350;
  const NO = n => "📦 [STORE] boot #" + n + " (schemaVer 1)\n";
  await put(noon(5), "ram", BOOT + NO(100) + "✅ [TEST] five days ago\n");
  await put(noon(3), "ram", BOOT + NO(101) + "✅ [TEST] three days ago\n");
  await k.env.DB.prepare("INSERT INTO device_term (device_id, t, k, f, a, b, txt) VALUES (?,?,?,?,?,?,?)").bind("HF-0A0001", noon(3) + 5, "file", 77, 0, 16, "a saved session\n").run();
  await put(noon(2), "ram", BOOT + NO(105) + "✅ [TEST] two days ago\n");
  for (let i = 0; i < LONG; i++) await put(noon(2) + 60 + i, "ram", "[TEST] piece " + i + "\n");
  await put(noon(1), "ram", BOOT + "⚠️ [TEST] a warning\n❌ [ERROR] E_MOTOR_JAM param=3\n❌ [ERROR] E_MOTOR_JAM param=3\n");
  p = await open(); await go("/menu/dev"); await p.waitForTimeout(1500);
  const save = async sel => { const [d] = await Promise.all([p.waitForEvent("download", { timeout: 20000 }).catch(() => null), p.locator(sel).click()]); return d ? { name: d.suggestedFilename(), txt: fs.readFileSync(await d.path(), "utf8").replace(/^\uFEFF/, "") } : { name: "", txt: "" }; };
  const days = s => [...s.matchAll(/^# ===== day (\S+) =====$/gm)].map(m => m[1]);
  ok(await p.locator("#tdays").isHidden(), "closed until it is wanted");
  await p.locator("#taid").click(); await p.waitForTimeout(300);
  const b = await p.locator("#tdays [data-n]").allTextContents();
  ok(b.length === 3 && /3 dnevi/.test(b[0]) && /7 dni/.test(b[1]) && /Vse/.test(b[2]) && b.every(x => /(KB|MB)/.test(x)) && /dnevnikom: 3\b/.test(b[0]) && /dnevnikom: 5\b/.test(b[1]) && /7 dni/.test(await tx("#tdayk")),
     "three choices: which days, how many have a log, how much; and how long the website keeps it", [b, await tx("#tdayk")]);
  ok(await p.evaluate(() => [...document.querySelectorAll("#tdays [data-n]")].every(x => x.getBoundingClientRect().height >= 44 && x.getBoundingClientRect().right <= innerWidth) && document.documentElement.scrollWidth <= innerWidth), "a phone: 44 px or more, nothing over the edge");
  await shot("14i-terminal-more-days");
  let f = await save('#tdays [data-n="3"]');
  ok(/_za-claude_3d_/.test(f.name) && /^# HuntersFeeder terminal export for Claude/.test(f.txt) && /HF-0A0001 "Srnjak 1"/.test(f.txt) && JSON.stringify(days(f.txt)) === JSON.stringify([iso(2), iso(1), iso(0)]) &&
     /two days ago/.test(f.txt) && !/three days ago/.test(f.txt), "3 days: today and the two before it, in order, the feeder's own name in the header", [f.name, days(f.txt), f.txt.slice(0, 500)]);
  ok((f.txt.match(/piece \d+/g) || []).length === LONG && new RegExp("piece " + (LONG - 1) + "\n").test(f.txt), "a day of " + LONG + " pieces is whole", (f.txt.match(/piece \d+/g) || []).length);
  const idx = f.txt.split("\n").filter(l => /^# \d{4}-\d\d-\d\d \| line \d+/.test(l)), all = f.txt.split("\n");
  ok(idx.length === 3 && idx.every(l => { const m = /^# (\S+) \| line (\d+)/.exec(l); return all[+m[2] - 1] === "# ===== day " + m[1] + " ====="; }), "the list of days on top points at the right lines", idx);
  ok(/^# ===== wakes whose log never reached the website: none =====$/m.test(f.txt), "no hole in the boot numbers of these days: said so", (f.txt.match(/^# =+ wakes whose.*$/m) || [])[0]);
  ok(idx.some(l => l.includes(iso(1)) && /1 wakes \| 1 warnings \| 2 errors \| 0 crashes \| E_MOTOR_JAM x2/.test(l)), "and says what each day had", idx);
  /* (step 285) the settings, the state, the commands, the events, the measurements and the service report */
  const sec = (s, h) => { const i = s.indexOf("\n## " + h); return i < 0 ? "" : s.slice(i + 1, (s + "\n## ").indexOf("\n## ", i + 5)); };
  const st = sec(f.txt, "state at the last contact");
  ok(/^sys\.name = "Srnjak 1"$/m.test(st) && /^sched\.time_local = /m.test(st) && /^motor\.speed_pct = \d/m.test(st) && /^cloud\.sync_min = 60$/m.test(st) && st.split("\n").length > 40,
     "every setting and value the feeder reports is in it", st.slice(0, 500));
  ok(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d feed \{/m.test(sec(f.txt, "events")) && sec(f.txt, "measurements").split("\n").length > 3 && /last contact = \d{4}/.test(sec(f.txt, "contact")),
     "the feeds, the measurements, the last contact", [sec(f.txt, "events").slice(0, 300), sec(f.txt, "measurements").slice(0, 200)]);
  ok(!/\+386\d{6}/.test(f.txt) && !/lovec@example/.test(f.txt) && !/(lat|lon)"?( =|:) ?-?\d+\.\d\d/.test(f.txt), "no phone number, no e-mail, no exact position", (f.txt.match(/.{0,40}(\+386\d{6}|lovec@|(lat|lon)"?( =|:) ?-?\d+\.\d\d).{0,20}/) || [])[0]);
  ok(await until(() => /_za-claude_3d_/.test(document.getElementById("tdayp").textContent) && !document.querySelector("#tdays [data-n]:disabled"), "done", 5000), "the page says what was saved, the buttons work again", await tx("#tdayp"));
  f = await save('#tdays [data-n="7"]');
  ok(/_za-claude_7d_/.test(f.name) && JSON.stringify(days(f.txt)) === JSON.stringify([iso(5), iso(3), iso(2), iso(1), iso(0)]) && /after the days: 1 saved sessions/.test(f.txt) &&
     /# ===== saved session f77, read from the feeder [\d :-]+ =====\na saved session\n$/.test(f.txt), "7 days: a day without a log is left out; a saved session that was opened is at the end", [f.name, days(f.txt), f.txt.slice(0, 900)]);
  ok(f.txt.includes("# ===== wakes whose log never reached the website: 3 =====\n#   boot 102-104 (3): between " + iso(3) + " 12:00:00 and " + iso(2) + " 12:00:00\n"), "the wakes that never came are listed: which, how many, between when", (f.txt.match(/^# =+ wakes whose.*\n.*$/m) || [])[0]);
  { const l7 = f.txt.split("\n"); ok(l7.filter(l => /^# \d{4}-\d\d-\d\d \| line \d+/.test(l)).every(l => { const m = /^# (\S+) \| line (\d+)/.exec(l); return l7[+m[2] - 1] === "# ===== day " + m[1] + " ====="; }), "and the list of days still points at the right lines"); }
  await k.env.DB.prepare("UPDATE device_term_keep SET days = 31 WHERE device_id = ?").bind("HF-0A0001").run();
  await put(noon(20), "ram", BOOT + "✅ [TEST] twenty days ago\n");
  f = await save('#tdays [data-n="0"]');
  ok(/_za-claude_vse_/.test(f.name) && days(f.txt)[0] === iso(20) && /twenty days ago/.test(f.txt) && days(f.txt).length === 6, "all: everything the website still has", [f.name, days(f.txt)]);
  /* the filters and one chosen wake do not touch it */
  await p.locator('#tcats [data-quick="only"]').click(); await p.waitForTimeout(200);
  f = await save('#tdays [data-n="3"]');
  ok(/two days ago/.test(f.txt), "a filter on the screen does not thin the file out");
  await p.locator('#tcats [data-quick="all"]').click();
  /* a piece that does not come: tried again, and if it never comes there is no file */
  let miss = 1;
  await p.context().route(/\/term\?after=[1-9]/, r => miss-- > 0 ? r.fulfill({ status: 503, headers: { "access-control-allow-origin": "*" }, body: "{}" }) : r.fallback());
  f = await save('#tdays [data-n="3"]');
  ok((f.txt.match(/piece \d+/g) || []).length === LONG, "one piece did not come: asked for again, the file is whole", f.name);
  miss = 1e6;
  f = await save('#tdays [data-n="3"]');
  ok(!f.name && /ni prišel v celoti/.test(await tx("#tdayp")) && await p.locator("#tdays [data-n]:disabled").count() === 0, "it never comes: no file, and it says so", [f.name, await tx("#tdayp")]);
  await p.context().unroute(/\/term\?after=[1-9]/);
  /* one day as before, now to its end */
  await p.locator('#tcal .cl-cd:not([disabled])').first().waitFor();
  await p.evaluate(d => document.querySelector('#tcal [data-day="' + d + '"]') || document.getElementById("tmprev").click(), Math.floor((noon(2) - new Date().getTimezoneOffset() * 60) / 86400));
  await p.locator('#tcal [data-day="' + Math.floor((noon(2) - new Date().getTimezoneOffset() * 60) / 86400) + '"]').click();
  await until(() => /piece 0/.test(document.getElementById("tpre").textContent), "that day", 20000);
  f = await save("#tai");
  ok(/## state at the last contact/.test(f.txt) && /^sys\.name = "Srnjak 1"$/m.test(f.txt), "one day: the settings and the data are in it as well");
  ok((f.txt.match(/piece \d+/g) || []).length === LONG, "Za Claude for one day: all " + LONG + " pieces (it used to stop at 2000 rows)", (f.txt.match(/piece \d+/g) || []).length);
  await p.locator("#taid").click(); await p.waitForTimeout(200);
  ok(await p.locator("#tdays").isHidden(), "a second tap closes it");
};

/* ================ history: developer mode: every setting, history, saved logs; the older feeder ================ */
PARTS.history = async () => {
  await firmware("3.4.0"); await developer(); a.wake(); await sync();
  p = await open();
  print("developer mode: every setting");
  await go("/menu/settings"); await p.waitForTimeout(500);
  ok(await p.locator("[data-row]").count() === 24 && await p.locator("[data-row] [data-set]:disabled").count() === 1 && await p.locator('[data-set="app.look"]:disabled').count() === 1, "twenty-four settings, all but the look (3.5.1) can be changed", [await p.locator("[data-row]").count(), await p.locator("[data-row] [data-set]:disabled").count()]);
  ok(await p.evaluate(() => JSON.stringify([...document.querySelectorAll("[data-row]")].map(e => e.dataset.row).sort()) === JSON.stringify(HF.cloud.det.writable.slice().sort())), "exactly what the Worker lets the web change");
  await p.fill('[data-set="sched.run_ms"]', "7"); await p.locator('[data-set="sched.run_ms"]').blur();
  await p.selectOption('[data-set="sms.alert_level_others"]', "3");
  await p.locator('[data-set="geo.enabled"]').click();
  await p.fill('[data-set="cloud.sync_min"]', "5"); await p.locator('[data-set="cloud.sync_min"]').blur(); await p.waitForTimeout(1500);
  ok(await p.locator('[data-set="cloud.sync_min"]').inputValue() === "15", "too small a number goes to the smallest allowed", await p.locator('[data-set="cloud.sync_min"]').inputValue());
  ok(/Čaka na napravo/.test(await p.locator('[data-row="sched.run_ms"]').textContent()), "it says the feeder has yet to take it");
  await p.locator('[data-set="log.cloud_lvl"]').focus(); const lv0 = +(await p.locator('[data-set="log.cloud_lvl"]').inputValue()); await p.keyboard.press(lv0 ? "ArrowLeft" : "ArrowRight"); await p.waitForTimeout(1400);
  ok(sent.some(x => x.includes('"log.cloud_lvl":' + (lv0 ? lv0 - 1 : 1))) && ["Nizko", "Srednje", "Visoko", "Zelo visoko", "Max"][lv0 ? lv0 - 1 : 1] === await tx('[data-row="log.cloud_lvl"] b'), "the log's slider works here too, with the keyboard", sent.slice(-1));
  await shot("14c-settings");
  await sync();
  ok(a.s.cfg["sched.run_ms"] === 7000 && a.s.cfg["sms.alert_level_others"] === 3 && a.s.cfg["geo.enabled"] === true && a.s.cfg["cloud.sync_min"] === 15, "the feeder has all four", a.s.cfg);

  print("developer mode: history (3.3.1, the old portal's graphs) and a jam that threw nothing");
  a.event("feed", { ms: 3000, fs: 1.5, why: "sched", end: "ok", b: 81, lv: 66 });  /* the hopper model knows the hopper: lv */
  time.add(60); a.event("feed", { ms: 5000, fs: 2.5, why: "sched", end: "stop", b: 80, lv: 64 });       /* 3.3.0: a stopped feed ... */
  time.add(6); a.event("jam");                                                    /* ... and the jam flag after it */
  time.add(60); a.event("jam", { ms: 4200, why: "app", b: 80 });                  /* 3.3.1: the run itself is the jam */
  a.wake(); await sync(); await p.waitForTimeout(4000);
  await go("/menu/history"); await p.waitForTimeout(1200);
  ok(await p.locator(".cl-devseg button", { hasText: "Zgodovina" }).count() === 1, "a Zgodovina tab in developer mode");
  ok(await p.evaluate(() => { const b = [...document.querySelectorAll(".cl-devseg button")], r = new Set(b.map(x => x.getBoundingClientRect().top)); return b.every(x => x.querySelector("svg")) && r.size === 2 && b.every(x => { const s = x.querySelector("span"); return s.scrollWidth <= s.clientWidth; }) && document.documentElement.scrollWidth <= innerWidth; }), "on a phone: tiles in two rows, every name whole, nothing sideways");
  ok(!(await p.locator("#vwfull").isVisible()) && !(await p.evaluate(() => document.getElementById("app").dataset.full)), "and no full-screen button on a phone");
  ok(await p.locator("#hbat .cl-svg path:not(.gap):not(.pt)").count() === 1 && await p.locator("#hlvl .cl-svg path:not(.gap):not(.pt)").count() === 1 && await p.locator("#hsig .cl-svg path:not(.gap):not(.pt)").count() === 1,
     "battery, the predicted hopper and signal over time are drawn");
  ok(/≈ 64 %/.test(await tx("#hlvl .cl-chsub")) && /izmet ≈ \d+ % soda/.test(await tx("#hlvl .cl-chsub")) && /kalibraciji/.test(await tx("#hlvl .hint")),
     "the hopper: the predicted level and throw, from the throws, and when it works", await tx("#hlvl .cl-chsub"));
  ok(await p.locator("#hbat .cl-xax span").count() >= 4 && /^\d+\. \d+\.$/.test(await tx("#hbat .cl-xax span")) && await p.locator("#hbat line.g.v").count() === 7,
     "7 days: a date under each midnight", await p.locator("#hbat .cl-xax span").allTextContents());
  ok(await p.evaluate(() => { const C = HF.cloud;
    return C.fwCmp("3.4.0-test1", "3.4.0-test3") < 0 && C.fwCmp("3.4.0-test3", "3.4.0") < 0 && C.fwCmp("3.4.0", "3.3.1") > 0 && C.fwCmp("3.4.0-test10", "3.4.0-test9") > 0 &&
           C.fwCmp("3.4.0-test3", "3.4.0-test3") === 0 && C.fwAtLeast("3.4.0-test1", "3.4.0") ; }), "versions: 3.4.0-test1 is older than -test3, a test older than its release; features still gate on 3.4.0");
  ok(await p.evaluate(() => { const f = HF.cloud.dev.files("f000123.txt 31022 F|b=812|t=850755069|w=RTC_TIMER|s=2: E_MOTOR_JAM, E_BROWNOUT|e=deep sleep (RTC_CYCLE_DONE)\ns000124.txt 900\nD 9846 96 2 7\n");
    const d = HF.cloud.dev.logDays("D 9846 96 2 7\nD 0 0 0 0\n");
    return f.length === 2 && f[0].fault && f[0].b === 812 && f[0].t === 850755069 + 946684800 && f[0].w === "RTC_TIMER" && f[0].n === 2 && f[0].codes === "E_MOTOR_JAM, E_BROWNOUT" && /^deep sleep/.test(f[0].e) &&
           !f[1].fault && f[1].n === undefined && d.length === 1 && d[0].w === 96 && d[0].k === 7 && Math.abs(HF.cloud.dev.pearson([1, 2, 3], [2, 4, 6]) - 1) < 1e-9; }),
     "saved sessions: the new list line, the old one, the days");
  ok(/Zdaj \d+ % · najmanj \d+ %/.test(await tx("#hbat .cl-chsub")), "the battery says now and lowest", await tx("#hbat .cl-chsub"));
  const bb = await p.locator("#hbat .cl-svg").boundingBox();
  await p.mouse.move(bb.x + bb.width * 0.6, bb.y + bb.height / 2); await p.waitForTimeout(200);
  ok(await p.locator("#hbat .cl-tip").isVisible() && /%/.test(await tx("#hbat .cl-tip")), "hover: the time and the value", await tx("#hbat .cl-tip"));
  ok(await p.locator("#hmot .cl-jam").count() >= 1 && /zagozdenj: 2/.test(await tx("#hmot .cl-chsub")), "motor per day: today has the jams marked, both counted as jams", await tx("#hmot .cl-chsub"));
  const ev0 = await p.locator("#hev .row").nth(0).textContent(), ev1 = await p.locator("#hev .row").nth(1).textContent();
  ok(/Zagozdenje/.test(ev0) && /4,2 s/.test(ev0) && /Zagozdenje/.test(ev1) && /nič vrženo/.test(ev1) && /5,0 s/.test(ev1),
     "events: the stopped feed with the jam after it is shown as that jam, nothing thrown", [ev0, ev1]);
  await p.locator("#hlvl").scrollIntoViewIfNeeded(); await p.waitForTimeout(300); await shot("14b-hopper");
  await p.locator("#hrange button", { hasText: "31 dni" }).click(); await p.waitForTimeout(300);
  ok(await p.locator("#hmot .cl-bar").count() === 31, "31 days: one bar a day");
  await shot("14b-history");
  const gapsvg = await p.evaluate(() => { const C = HF.cloud, s0 = C.det.samples; C.det.samples = [[C.sec() - 6 * 86400, 50], [C.sec() - 5.9 * 86400, 52], [C.sec() - 86400, 60], [C.sec() - 0.9 * 86400, 61]].map(r => [r[0], r[1], 3900, 0, 50]);
    document.querySelector("#hbat")._k = ""; document.querySelector('#hrange [data-d="7"]').click(); const n = document.querySelectorAll("#hbat path.gap").length; C.det.samples = s0; document.querySelector("#hbat")._k = ""; return n; });
  ok(gapsvg === 1, "five days without data: one dashed line across them", gapsvg);
  await go("/menu/logs"); await p.waitForTimeout(600);
  await p.locator("#sls").click(); await p.waitForTimeout(400); await sync(); await sync(); await p.waitForTimeout(3600);
  ok(await until(() => document.querySelectorAll("#slist .cl-day").length === 1, "a day", 15000) && /Danes|Včeraj/.test(await tx("#slist .cl-day")) && /Bujenje z uro/.test(await tx("#slist .row .name")) &&
     /1 napaka: E_MOTOR_JAM/.test(await tx("#slist .row .hint")), "Dnevniki: by day, named by its wake, its errors", await tx("#slist"));
  ok(/r = /.test(await tx("#sstat .banner")) && await p.locator("#sstat .cl-dr").count() === 4, "wakes against saved logs: the correlation, one line a day", await tx("#sstat"));
  await shot("14g-logs");
  await go("/stats"); await p.waitForTimeout(1200);
  const st0 = await p.locator("#ss-rows .row").nth(0).innerHTML(), st1 = await p.locator("#ss-rows .row").nth(1).innerHTML();
  ok(/class="bad"/.test(st0) && /class="bad"/.test(st1), "Statistika: both are jams, not throws", [st0.slice(0, 160), st1.slice(0, 160)]);
  const tot0 = await tx("#ss-tot");
  time.add(60); a.event("skip", { why: "empty", lv: 0, b: 80 }); await sync(); await p.waitForTimeout(3600);
  ok(await until(() => /Krmljenje po urniku preskočeno: sod je prazen/.test(document.querySelector("#ss-rows .row").textContent), "the skipped one", 12000) &&
     /class="bad"/.test(await p.locator("#ss-rows .row").nth(0).innerHTML()) && await tx("#ss-tot") === tot0, "(step 294) Statistika: a scheduled feeding that was skipped, with the reason, not counted as a throw", [await tx("#ss-rows .row"), tot0, await tx("#ss-tot")]);
  await go("/menu/history"); await p.waitForTimeout(1200);
  ok(/Krmljenje po urniku preskočeno/.test(await tx("#hev .row")) && /sod je prazen/.test(await tx("#hev .row .hint")) && /zagozdenj: 2/.test(await tx("#hmot .cl-chsub")), "(step 294) Zgodovina: the same, and it is no run of the motor", await tx("#hev .row"));

  print("the other feeder, with older firmware");
  await go("/overview");
  ok(await p.evaluate(() => { const s = document.querySelector("#navbar>.cl-side"); return !s || s.offsetParent === null; }) && /\u25BE/.test(await p.evaluate(() => getComputedStyle(document.getElementById("title"), "::after").content)),
     "(step 225) a phone: no feeder list under the tabs, the name on top has a small arrow");
  ok(await p.evaluate(() => !document.getElementById("clovfeed")), "(step 227) a phone: Pregled stays as it was, Krmljenje has its own tab");
  await p.locator("#title").tap(); await p.waitForTimeout(600);
  ok(await p.evaluate(() => location.hash) === "#/menu/devices", "a phone: a tap on the name opens the list of feeders", await p.evaluate(() => location.hash));
  await p.locator('[data-dev="HF-0B0002"]').click(); await p.waitForTimeout(2500);
  ok(await tx("#title") === "Jelen Krim", "chosen", await tx("#title"));
  ok(!/%/.test(await tx("#ovbeam")), "3.2.4 does not count: no per cent, it says what to do", await tx("#ovbeam"));
  await shot("15-old-feeder");
};

/* ================ wide: a computer's screen, in English ================ */
PARTS.wide = async () => {
  await firmware("3.4.0"); await developer();
  print("a computer, in English");
  await numbers();
  /* (step 226) Srnjak sends a 0 signal (read before the network), Jelen's hopper sensor was never set */
  a.s.cfg["sig.pct"] = 0; b.s.cfg["feed.sensor_ok"] = false;
  await a.session(true); await b.session(true);
  const q = await open({ viewport: { width: 1280, height: 900 }, hasTouch: false }, "en");
  await q.waitForTimeout(800);
  await q.screenshot({ path: path.join(outDir, "16-computer.png") });
  ok(/feeder/i.test(await q.locator("#rdytx").textContent()), "English", await q.locator("#rdytx").textContent());
  ok(await q.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "no sideways scroll");
  /* (step 225) the rail on the left: the pages, then every feeder with its numbers, Add a feeder, My account */
  const side = () => q.evaluate(() => { const s = document.querySelector("#navbar>.cl-side"); return s && s.offsetParent !== null ? { devs: [...s.querySelectorAll("[data-sdev]")].map(e => e.dataset.sdev + (e.classList.contains("on") ? "*" : "")),
    nums: [...s.querySelectorAll("[data-sdev] .nums")].map(e => e.textContent), add: !!s.querySelector(".cl-sadd"), acc: !!s.querySelector(".cl-sacc"), w: Math.round(document.getElementById("navbar").getBoundingClientRect().width) } : null; });
  let sd = await side();
  ok(sd && sd.devs.length === 2 && sd.devs.filter(d => /\*$/.test(d)).length === 1 && sd.add && sd.acc && sd.w >= 260 && sd.nums.every(n => /%/.test(n)), "a computer: the rail lists both feeders with battery, signal and feed, Add a feeder and My account", sd);
  /* (step 235) the logo in the top left corner, to the home page, drawn dark on the light bar; the dark band's own logo not twice */
  const lgo = () => q.evaluate(() => { const lg = document.querySelector("#app>.cl-logo"), vis = e => !!e && e.offsetParent !== null && e.getBoundingClientRect().height > 0;
    const r = lg && lg.getBoundingClientRect(), wm = lg && lg.querySelector(".wm");
    return lg ? { at: Math.round(r.left) + "," + Math.round(r.top), path: new URL(lg.href).pathname, label: lg.getAttribute("aria-label"), wm: vis(wm), mk: vis(lg.querySelector(".mk")),
                  dark: /^data:image\/svg/.test(wm.src) && !/F0EDE4/i.test(wm.src), brand: vis(document.getElementById("brand")) } : null; });
  const tels = await q.evaluate(() => [...document.querySelectorAll("#navbar [data-sdev]")].map(e => e.dataset.sdev + "=" + ((e.querySelector(".tel") || {}).textContent || "")));
  ok(tels.includes("HF-0A0001=📱 041 000 001") && tels.includes("HF-0B0002=📱 031 000 002") && !/41000009|041 000 009/.test(await q.evaluate(() => document.body.innerText)),
     "(step 236) a computer: each feeder's own number under its name, the owner's number nowhere", tels);
  let lo = await lgo();
  ok(lo && lo.at === "0,0" && lo.path === "/" && /home page/i.test(lo.label) && lo.wm && !lo.mk && lo.dark && !lo.brand,
     "(step 235) a computer: the logo top left, to the home page, drawn dark; the overview's own logo not shown twice", lo);
  const sdx = await q.evaluate(() => [...document.querySelectorAll("#navbar [data-sdev]")].map(e => ({ id: e.dataset.sdev, html: e.querySelector(".nums").innerHTML })));
  ok(sdx.length === 2 && /class="old" title="[^"]+">📶 [1-9]\d* %/.test(sdx.find(x => x.id === "HF-0A0001").html) && /class="warn" title="[^"]+">🌾 ⚠/.test(sdx.find(x => x.id === "HF-0B0002").html),
     "(step 226) a 0 signal: the last one above 0, grey; a hopper sensor never set: a warning sign, not 0 %", sdx);
  ok(await q.evaluate(() => { const p = document.querySelector("#sigcard .sigpct"); return p.classList.contains("old") && /^[1-9]\d* %$/.test(p.textContent) && document.querySelectorAll("#sigbars span.lit").length > 0 && document.getElementById("sigcard").dataset.state === "good"; }),
     "(step 226) the signal card: the last signal, not 0", await q.evaluate(() => document.querySelector("#sigcard .sigpct").textContent));
  /* (step 228) no signal above 0 kept either: "-" in grey, no bar, the card plain - never "0 %" on orange */
  ok(await q.evaluate(() => { HF.cloud.devs.forEach(d => { d.sig_last = null; }); HF.router.again(); return new Promise(r => setTimeout(r, 400)); }).then(() =>
     q.evaluate(() => { const p = document.querySelector("#sigcard .sigpct"); return p.textContent === "–" && p.classList.contains("old") && !document.querySelector("#sigbars span.lit") && !document.getElementById("sigcard").dataset.state; })),
     "(step 228) no signal kept: the card says -, grey, no bar lit, plain", await q.evaluate(() => document.querySelector("#sigcard").outerHTML.slice(0, 200)));
  delete a.s.cfg["sig.pct"]; delete b.s.cfg["feed.sensor_ok"];
  await a.session(true); await b.session(true);
  const other = sd ? sd.devs.find(d => !/\*$/.test(d)) : "";
  await q.locator('#navbar [data-sdev="' + other + '"]').click(); await q.waitForTimeout(2500);
  sd = await side();
  ok(sd && sd.devs.includes(other + "*") && await q.evaluate(() => location.hash) === "#/overview", "one click on the other feeder in the rail opens it", sd);
  await q.locator("#navbar .cl-sadd").click(); await q.waitForTimeout(600);
  ok(await q.evaluate(() => location.hash) === "#/menu/devices/add", "+ Add a feeder in the rail opens the adding page", await q.evaluate(() => location.hash));
  await q.evaluate(() => { location.hash = "#/overview"; }); await q.waitForTimeout(600);
  /* (step 227) the full window: Krmljenje under Pregled, its tab gone; Prilagodi scrolls down to it; #/feeding opens Pregled */
  const ovf = await q.evaluate(() => { const b = document.querySelector('#navbar button[data-tab="feeding"]');
    return { sec: !!document.querySelector(".content #clovfeed #howcard") && !!document.querySelector(".content #clovfeed #autolabel"), tab: !!b && b.offsetParent === null,
             h: document.querySelector("#clovfeed .cl-ovfh").textContent }; });
  ok(ovf.sec && ovf.tab && ovf.h === "Feeding", "(step 227) a computer: Krmljenje under Pregled on one page, its tab gone", ovf);
  const fh = () => q.evaluate(() => Math.round(document.querySelector("#clovfeed .cl-ovfh").getBoundingClientRect().top)), fh0 = await fh();
  await q.locator(".content .btn.adjust").click(); await q.waitForTimeout(900);
  ok(await q.evaluate(() => location.hash === "#/overview"),
     "(step 227) Prilagodi scrolls down to it, the page stays", await q.evaluate(() => location.hash));
  const fh1 = await fh();
  ok(fh1 < fh0 && fh1 >= 0 && fh1 < 700, "(step 227) ... the heading Krmljenje moved up into view", [fh0, fh1]);
  await q.screenshot({ path: path.join(outDir, "16b-computer-feeding.png") });
  await q.evaluate(() => { location.hash = "#/feeding"; }); await q.waitForTimeout(1200);
  ok(await q.evaluate(() => location.hash === "#/overview" && !!document.getElementById("clovfeed")), "(step 227) #/feeding on a computer: Pregled with Krmljenje", await q.evaluate(() => location.hash));

  await q.evaluate(() => { location.hash = "#/menu/dev"; }); await q.waitForTimeout(1500);
  await q.screenshot({ path: path.join(outDir, "17-computer-dev.png") });
  const app = () => q.evaluate(() => { const e = document.getElementById("app"), r = e.getBoundingClientRect(); return { full: e.dataset.full, w: r.width, h: r.height, side: e.querySelector("#navbar").getBoundingClientRect().height > 500 }; });
  let v = await app();
  ok(v.full === "1" && v.w === 1280 && v.h === 900 && v.side, "a computer: the app fills the window, the tabs are on the left", v);
  /* (step 235, owner: "ko smo enkrat v razvijalskem načinu, ime naprave ne kaže več") the narrow rail keeps the feeder on the screen */
  const nr = await q.evaluate(() => { const s = document.querySelector("#navbar>.cl-side"), vis = e => !!e && e.offsetParent !== null && e.getBoundingClientRect().height > 0;
    const on = s ? [...s.querySelectorAll("[data-sdev]")].filter(vis) : [];
    return { w: Math.round(document.getElementById("navbar").getBoundingClientRect().width), devs: on.map(e => e.dataset.sdev + (e.classList.contains("on") ? "*" : "") + ":" + e.querySelector("b").textContent),
             add: vis(s && s.querySelector(".cl-sadd")), acc: vis(s && s.querySelector(".cl-sacc")), sec: vis(s && s.querySelector(".cl-sidesec")) }; });
  const ntel = await q.evaluate(() => { const e = document.querySelector("#navbar .cl-sdev.on .tel"); return e ? [e.innerText, e.scrollWidth <= e.parentNode.clientWidth] : null; });
  ok(ntel && /^0\d\d \d{3} \d{3}$/.test(ntel[0]) && ntel[1], "(step 236) the narrow rail: the feeder's number under its name, whole, without the icon", ntel);
  ok(v.full === "1" && nr.w < 140 && nr.devs.length === 1 && /\*:\S/.test(nr.devs[0]) && !nr.add && !nr.acc && !nr.sec,
     "(step 235) the developer pages: the narrow rail, only the feeder on the screen with its name, the terminal keeps its width", nr);
  lo = await lgo();
  ok(lo && lo.at === "0,0" && lo.path === "/" && lo.mk && !lo.wm, "(step 235) the developer pages: the round logo top left, to the home page", lo);
  ok(await q.evaluate(() => { const b = [...document.querySelectorAll("#app .topbar .cl-devtabs button")], top = document.querySelector("#app .topbar").getBoundingClientRect();
    return b.length === 8 && b.every(x => x.querySelector("svg.cl-ic") && x.textContent && x.getBoundingClientRect().top === b[0].getBoundingClientRect().top && x.getBoundingClientRect().bottom <= top.bottom) &&
           document.querySelector(".content .cl-devseg").offsetParent === null && document.querySelectorAll(".cl-devtabs").length === 1; }),
     "(2026-12-19, step 276) a computer: the eight pages are tabs in the top bar, the tiles gone, the terminal has the room");
  /* (step 229, owner: "Razvijals..." and the tabs cut off at 1200 px) too narrow for one row: the tabs under the title, all whole */
  for (const w of [1100, 900, 1920]) {
    await q.setViewportSize({ width: w, height: 900 }); await q.waitForTimeout(500);
    const tb = await q.evaluate(() => {
      const top = document.querySelector("#app .topbar"), n = top.querySelector(".cl-devtabs"), nr = n.getBoundingClientRect(), h = top.querySelector("h1"), tr = top.getBoundingClientRect();
      const b = [...n.querySelectorAll("button")].map(x => x.getBoundingClientRect());
      return { two: top.classList.contains("cl-tabs2"), all: b.every(r => r.left >= nr.left - 1 && r.right <= nr.right + 1 && r.right <= innerWidth && r.bottom <= tr.bottom + 1),
               title: h.scrollWidth <= h.clientWidth + 1, n: b.length, rows: new Set(b.map(r => Math.round(r.top))).size,
               panes: ["#tleft", "#tmid", "#tright"].every(s => document.querySelector(s).getBoundingClientRect().right <= innerWidth + 1) && document.documentElement.scrollWidth <= innerWidth };
    });
    ok(tb.all && tb.title && tb.n === 8 && tb.panes && (w === 1920 ? !tb.two && tb.rows === 1 : true), "(step 229) " + w + " px: every developer tab whole, the title whole, the three panels inside the window" + (w === 1920 ? ", one row" : ""), tb);
    if (w === 1100) await q.screenshot({ path: path.join(outDir, "17a-computer-dev-1100.png") });
  }
  await q.setViewportSize({ width: 1280, height: 900 }); await q.waitForTimeout(500);
  const pan = () => q.evaluate(() => ["#tleft", "#tmid", "#tright"].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.left), Math.round(r.width), Math.round(r.top)]; }));
  let pn = await pan();
  ok(pn[0][0] < pn[1][0] && pn[1][0] < pn[2][0] && pn[0][2] === pn[1][2] && pn[1][2] === pn[2][2] && pn[1][1] > pn[0][1] && await q.locator("#tcal .cl-cd").count() >= 28,
     "settings and the calendar on the left, filters and the terminal in the middle, the wakes on the right", pn);
  const spl = await q.locator("#tsl").boundingBox();
  await q.mouse.move(spl.x + 3, spl.y + 40); await q.mouse.down(); await q.mouse.move(spl.x + 83, spl.y + 40, { steps: 4 }); await q.mouse.up(); await q.waitForTimeout(200);
  let pn2 = await pan();
  ok(Math.abs(pn2[0][1] - pn[0][1] - 80) <= 2 && pn2[1][1] < pn[1][1], "the edge dragged 80 px: the left panel wider, the terminal narrower", [pn[0][1], pn2[0][1]]);
  await q.locator("#tlay_l").click(); await q.waitForTimeout(200);
  ok(!(await q.locator("#tleft").isVisible()) && (await pan())[1][1] > pn2[1][1], "the left panel hidden with its button: the terminal takes the room");
  await q.reload(); await q.waitForTimeout(2500);
  ok(!(await q.locator("#tleft").isVisible()), "kept after a reload");
  await q.locator("#tlay_0").click(); await q.waitForTimeout(200);
  pn2 = await pan();
  ok(await q.locator("#tleft").isVisible() && Math.abs(pn2[0][1] - 330) <= 2 && Math.abs(pn2[2][1] - 340) <= 2, "the reset button: both panels back at their first width", pn2);
  await q.screenshot({ path: path.join(outDir, "17b-computer-terminal.png") });
  await q.evaluate(() => { location.hash = "#/menu/history"; }); await q.waitForTimeout(800);
  ok(await q.locator(".topbar .cl-devtabs button.active", { hasText: "History" }).count() === 1 && await q.locator(".cl-devtabs").count() === 1, "another page: its own tabs, the current one marked, never two bars");
  await q.evaluate(() => { location.hash = "#/overview"; }); await q.waitForTimeout(600);
  ok(await q.locator(".cl-devtabs").count() === 0, "outside developer mode: no tabs in the top bar");
  await q.evaluate(() => { location.hash = "#/menu/dev"; }); await q.waitForTimeout(1200);
  for (const r of ["/menu", "/stats", "/menu/service", "/menu/settings", "/menu/logs", "/menu/history", "/menu/versions", "/menu/data"]) {
    await q.evaluate(x => { location.hash = "#" + x; }, r); await q.waitForTimeout(500);
    const bad = await q.evaluate(() => [...document.querySelectorAll(".content, .content *")].filter(e => e.scrollWidth > e.clientWidth + 1 && e.clientWidth && getComputedStyle(e).overflowX !== "visible" && !e.closest(".cl-term")).map(e => e.className || e.id || e.tagName).slice(0, 4));
    ok(!bad.length, "nothing sticks out sideways: " + r, bad);
  }
  await q.locator("#vwfull").click(); await q.waitForTimeout(700);
  ok(await q.evaluate(() => !!document.fullscreenElement) && await q.locator("#vwsize").isHidden(), "full screen");
  await q.locator("#vwfull").click(); await q.waitForTimeout(700);
  ok(await q.evaluate(() => !document.fullscreenElement), "and back");
  await q.locator("#vwsize").click(); await q.evaluate(() => { location.hash = "#/overview"; }); await q.waitForTimeout(500);
  v = await app();
  ok(!v.full && v.w === 430 && !v.side, "phone size: the frame is back", v);
  await q.reload(); await q.waitForSelector("#vwsize", { timeout: 15000 }); await q.waitForTimeout(1500);
  ok(!(await app()).full, "remembered after a reload");
  await q.locator("#vwsize").click(); await q.waitForTimeout(200);
  ok((await app()).full === "1", "one tap fills the window again");
  await q.setViewportSize({ width: 600, height: 800 }); await q.waitForTimeout(300);
  ok(!(await app()).full && await q.locator("#vwfull").isHidden(), "a narrow window: the phone's layout, no such buttons");
};

/* ================ wake: Wake on a phone; woken without a word; a feeder before 3.3 ================ */
PARTS.wake = async () => {
  await numbers();
  print("on a phone, Wake opens the SMS app");
  const r = await open({ userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36" });
  const cdp = await r.context().newCDPSession(r), nav = [];
  cdp.on("Page.frameRequestedNavigation", e => nav.push(e.url));
  await cdp.send("Page.enable");
  await r.locator("#rdybtn").click(); await r.waitForTimeout(300);
  await r.screenshot({ path: path.join(outDir, "18-phone-wake.png") });
  await r.locator("#sheetsave").click(); await r.waitForTimeout(600);
  /* (V3 step 236) to the feeder's own number when the feeder sent it; before that with the text only */
  const want = { "HF-0A0001": "sms:+38641000001?body=BUDI", "HF-0B0002": "sms:+38631000002?body=BUDI" }[await r.evaluate(() => HF.cloud.id)];
  ok(!!want && nav.some(u => u === want), "(step 236) the SMS app with BUDI written, to the feeder's own number", [want, nav]);
  const rb = await r.evaluate(() => [document.getElementById("rdy").dataset.m, document.getElementById("rdytx").textContent, document.querySelector("#sheet.on") ? document.getElementById("sheet").textContent : "", (document.querySelector(".toast") || {}).textContent]);
  ok(rb[0] === "waking", "the page waits for the feeder meanwhile", rb);

  print("woken, but it does not reach the website");
  /* a fresh page without the SMS app: Chrome's "open the app?" question swallows the taps */
  const z = await open();
  await z.locator("#rdybtn").click(); await z.waitForTimeout(300);
  await z.locator("#sheetsave").click(); await z.waitForTimeout(400);
  ok(/Čakam, da se naprava oglasi · 0:0\d/.test(await z.locator("#rdytx").textContent()), "while it waits the bar counts how long", await z.locator("#rdytx").textContent());
  time.add(600); await z.waitForTimeout(3600);
  let w = await z.evaluate(() => ({ m: document.getElementById("rdy").dataset.m, t: document.getElementById("rdytx").textContent, b: document.getElementById("rdybtn").hidden }));
  ok(w.m === "late" && /ni prišla na splet/.test(w.t) && !w.b, "after three minutes the bar says so, with Wake", w);
  await z.locator("#rdytx").click(); await z.waitForTimeout(300);
  const why = await z.locator("#sheet").textContent();
  ok(/INFO/.test(why) && /mobilni podatki/.test(why) && /Zadnji stik/.test(why), "a tap tells what it can be, and how to find out", why);
  await z.screenshot({ path: path.join(outDir, "18b-missed.png") });
  await z.keyboard.press("Escape"); await z.waitForTimeout(400);
  if (await z.locator("#sheet.on").count()) await z.getByText("Zapri", { exact: true }).first().click();
  a.wake(); await a.session(true);
  ok(await z.waitForFunction(() => document.getElementById("rdy").dataset.m === "awake", null, { timeout: 20000 }).then(() => true, () => false), "it calls after all: ready");

  print("a feeder before 3.3.0 calls once and never says it is ready");
  const o = await open();
  await o.evaluate(() => localStorage.setItem("hf_dev", "HF-0B0002")); await o.reload(); await o.waitForTimeout(2500);
  await o.locator("#rdybtn").click(); await o.waitForTimeout(300);
  ok(/3\.2\.4/.test(await o.locator("#sheet").textContent()), "the question says what this firmware can do", await o.locator("#sheet").textContent());
  await o.locator("#sheetsave").click(); await o.waitForTimeout(1200);
  ok(await o.evaluate(() => document.getElementById("rdy").dataset.m) === "waking", "waiting");
  await b.session(true);
  ok(await o.waitForFunction(() => document.getElementById("rdy").dataset.m === "sleep" && /se je oglasila/.test(document.body.textContent), null, { timeout: 8000 }).then(() => true, () => false), "it called: the page sees it and stops waiting");
  await o.screenshot({ path: path.join(outDir, "18c-old.png") });
};

/* ================ account: sign-in, the first feeder, the account's pages, deleting it ================ */
PARTS.account = async () => {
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
  const at = re => s1.waitForURL(re, { timeout: 8000 }).then(() => true, () => false);
  const on = (q, ms = 8000) => s1.waitForSelector(q, { timeout: ms }).then(() => true, () => false);
  for (const [old, now] of [["pair", "devices\\/add"], ["profile", "account\\/profile"], ["data", "account\\/data"]]) {
    await s1.goto("about:blank"); await s1.goto(k.BASE + "/racun.html#/acct/" + old);
    ok(await at(new RegExp("/naprava/#/menu/" + now + "$")), "an old link to the account (" + old + ") opens its page in the app", s1.url());
  }
  await s1.goto(k.BASE + "/racun.html#/HF-0B0002/over");
  ok(await s1.waitForURL(/\/naprava\//, { timeout: 8000 }).then(() => true, () => false) && await s1.evaluate(() => localStorage.getItem("hf_dev")) === "HF-0B0002", "an old link to a feeder opens that feeder in the app");
  await s1.goto("about:blank"); await s1.goto(k.BASE + "/racun.html?stari=1"); await s1.waitForTimeout(1800);
  ok(/stari=1/.test(s1.url()) && await s1.locator("#devPane").isVisible(), "?stari=1: the old portal", s1.url());
  await s1.evaluate(() => localStorage.clear());
  ok(await signIn("novinec@example.si"), "(a new account)");
  await s1.waitForTimeout(1500);
  ok(await at(/naprava\/#\/menu\/devices\/add$/) && await on("#admk:visible"), "a new account without a feeder: the app opens at Add a feeder", s1.url());
  ok(await s1.locator("#navbar").isHidden() && await s1.locator("#rdy").isHidden() && await s1.locator("#app").getAttribute("data-conn") === "ok", "without the tabs and the ready bar, not dimmed");
  await s1.screenshot({ path: path.join(outDir, "20-first-feeder.png") });
  await s1.evaluate(() => { location.hash = "#/overview"; }); await s1.waitForTimeout(400);
  ok(await s1.locator("#admk, #acmail").count() === 1, "the overview stays shut: there is no feeder to show", s1.url());
  await s1.click("#admk"); await on("#adcode:visible");
  const code1 = (await s1.locator("#adcode").textContent()).trim();
  ok(/^[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(code1) && /29|30/.test(await s1.locator("#adleft").textContent()), "the code, and how long it is valid", code1);
  ok(/POVEZI/.test(await s1.locator("#adhow").textContent()) && await s1.locator("#adhow li").count() === 3, "what to do with it, in three steps");
  await s1.screenshot({ path: path.join(outDir, "21-code.png"), fullPage: true });
  await s1.click("#adnew"); await s1.waitForTimeout(600);
  const code2 = (await s1.locator("#adcode").textContent()).trim();
  ok(code2 !== code1 && /Nova koda/.test(await s1.locator("#toast").textContent()), "a new code replaces it", [code1, code2]);
  const nw = k.sim("HF-0C0003"), pr = await nw.pair(code2, k.KEY_HEX);
  ok(pr.ok && await on("[data-yes]", 12000), "the feeder took the code: it appears by itself", pr);
  ok((await s1.locator("#adpend .cl-code").textContent()).replace(/\s/g, "") === String(nw.check()) && await s1.locator("#adlive").isHidden(), "with the number the feeder shows", nw.check());
  await s1.screenshot({ path: path.join(outDir, "22-confirm.png") });
  await s1.click("[data-yes]");
  ok(await at(/naprava\/#\/overview$/) && await s1.waitForFunction(() => !document.getElementById("app").classList.contains("nodev") && window.HF.cloud.id === "HF-0C0003", null, { timeout: 10000 }).then(() => true, () => false), "confirmed: its overview opens", s1.url());
  await s1.waitForTimeout(1200);

  print("the account in the app");
  const hash = async r => { await s1.evaluate(x => { location.hash = "#" + x; }, r); await s1.waitForTimeout(500); };
  const posts = [];
  s1.on("request", r => { if (r.method() === "POST") posts.push(r.url().replace(/^.*workers\.dev/, "") + " " + (r.postData() || "")); });
  await hash("/menu/account");
  ok(/novinec@example\.si/.test(await s1.locator("#acmail").textContent()) && /Račun od/.test(await s1.locator("#acsince").textContent()), "who is signed in, and since when");
  ok(await s1.locator('#view a[href*="racun"]').count() === 0 && !/Stari portal/.test(await s1.locator("#view").textContent()), "nothing leads to the old portal any more");
  await s1.screenshot({ path: path.join(outDir, "19-account.png") });
  await hash("/menu/account/profile");
  await s1.click("#prname"); await s1.waitForTimeout(200); await s1.fill("#sheetinput", "Janez Lovec"); await s1.click("#sheetsave"); await s1.waitForTimeout(700);
  ok(await s1.locator("#prname .v").textContent() === "Janez Lovec" && posts.some(x => /^\/api\/me .*Janez Lovec/.test(x) && /"phone":""/.test(x)), "the name is saved at once, and no phone number kept", posts);
  await s1.click('#prlang [data-l="de"]'); await s1.waitForTimeout(600);
  const news0 = await s1.locator("#prnews").getAttribute("aria-pressed");
  await s1.click("#prnews"); await s1.waitForTimeout(600);
  ok(await s1.locator('#prlang [data-l="de"].on').count() === 1 && await s1.locator("#prnews").getAttribute("aria-pressed") !== news0, "the language of our e-mails, and the news switch");
  ok(await s1.locator("#view input[type=tel]").count() === 0 && !/telefon/i.test(await s1.locator("#view").textContent()), "no phone number is asked for");
  await s1.screenshot({ path: path.join(outDir, "23-profile.png") });
  await s1.goto("about:blank"); await s1.goto(k.BASE + "/naprava/#/menu/account/profile"); await on("#prname"); await s1.waitForTimeout(1500);
  ok(await s1.locator("#prname .v").textContent() === "Janez Lovec", "still there after a reload");
  await hash("/menu/account/data");
  const dl = s1.waitForEvent("download", { timeout: 10000 }).catch(() => null);
  await s1.click("#mdexp");
  const file = await dl, whole = file ? JSON.parse(fs.readFileSync(await file.path(), "utf8").replace(/^\uFEFF/, "")) : {};
  ok(!!file && /moji-podatki.*\.txt$/.test(file.suggestedFilename()) && whole.email === "novinec@example.si" && whole.feeders.length === 1 && whole.feeders[0].id === "HF-0C0003", "Download my data: the profile and the feeder in one file", file && file.suggestedFilename());
  await s1.click("#mddel"); await s1.fill("#mdmail", "nekdo@drug.si"); await s1.click("#mdgo"); await s1.waitForTimeout(600);
  ok(/ne ujema/.test(await s1.locator("#toast").textContent()) && /naprava/.test(s1.url()), "deleting needs the account's own address", await s1.locator("#toast").textContent());
  await s1.screenshot({ path: path.join(outDir, "24-data.png"), fullPage: true });
  await s1.click("#mdno");
  await hash("/menu/devices");
  ok(await s1.locator("#dvlist [data-dev]").count() === 1 && await s1.locator("[data-rm]").count() === 1, "My feeders: the feeder, and Remove");
  await s1.screenshot({ path: path.join(outDir, "25-devices.png") });
  await s1.click("[data-rm]"); await s1.waitForTimeout(250); await s1.click("#sheetcancel"); await s1.waitForTimeout(250);
  ok(!posts.some(x => /unpair/.test(x)), "Remove asks first");
  await s1.click("[data-rm]"); await s1.waitForTimeout(250); await s1.click("#sheetsave");
  ok(await at(/devices\/add$/) && await on("#adnone:visible, #adlive:visible"), "the only feeder removed: back to Add a feeder", s1.url());
  /* one that is refused, with the page opened later */
  const c3 = (await k.call("POST", "/api/me/pair", { token: await s1.evaluate(() => JSON.parse(localStorage.getItem("hf_session")).t) })).json.pair;
  await k.sim("HF-0D0004").pair(c3, k.KEY_HEX);
  await s1.goto("about:blank"); await s1.goto(k.BASE + "/naprava/");
  ok(await on("[data-no]"), "opened while a feeder waits: the question is the first thing");
  await s1.click("[data-no]"); await s1.waitForTimeout(250); await s1.click("#sheetsave"); await s1.waitForTimeout(900);
  ok(await s1.locator("[data-no]").count() === 0, "refused: gone");
  await hash("/menu/account");
  await s1.click("#acout");
  ok(await at(/racun\.html/) && await s1.evaluate(() => localStorage.getItem("hf_session")) === null && await on("#fMail:visible"), "Sign out: the sign-in page", s1.url());
  ok(await signIn("novinec@example.si") && await at(/naprava/), "(signed in again)");
  await on("#admk"); await hash("/menu/account/data");
  await s1.click("#mddel"); await s1.fill("#mdmail", "novinec@example.si"); await s1.click("#mdgo"); await s1.waitForTimeout(900);
  ok(/izbrisan/.test(await s1.locator("#sheet").textContent()), "deleted: it says so");
  await s1.click("#sheetsave"); await s1.waitForTimeout(1500);
  ok(!/naprava|racun/.test(s1.url()), "and leaves for the site's first page", s1.url());      /* it asks for https, which is not here */
  await s1.goto(k.BASE + "/naprava/").catch(async () => { await s1.waitForTimeout(1500); await s1.goto(k.BASE + "/naprava/"); });      /* that https page may still be failing to load */
  ok(await at(/racun\.html/) && await on("#fMail:visible"), "nobody is signed in any more", s1.url());
  ok((await k.call("POST", "/auth/email", { body: { email: "novinec@example.si", lang: "sl" } })).status === 200 && k.mails.length > 0, "(the server is fine after it)");
};

/* ================ support: the company lets itself in with the customer's code ================ */
PARTS.support = async () => {
  print("support access: the customer lets the company in");
  {
    const page = async (token, opt = {}) => {
      const cx = await br.newContext(Object.assign({ viewport: { width: 390, height: 844 }, locale: "sl-SI", hasTouch: true, permissions: ["clipboard-read", "clipboard-write"] }, opt));
      await cx.addInitScript(t => { if (!/^http/.test(location.href)) return; localStorage.setItem("hf_session", JSON.stringify({ t, exp: Date.now() + 864e5 })); localStorage.setItem("hf_lang", "sl"); }, token);
      await k.route(cx);
      await cx.route(/openstreetmap/, r => r.fulfill({ contentType: "text/html", body: "map" }));
      const q = await cx.newPage();
      q.on("pageerror", e => errors.push("support: " + e));
      q.on("console", m => { if (m.type() === "error" && !/favicon|Failed to load resource/.test(m.text())) errors.push("support: " + m.text()); });
      return q;
    };
    const see = (q, s, ms = 9000) => q.waitForSelector(s, { timeout: ms }).then(() => true, () => false);
    const text = (q, s) => q.locator(s).first().textContent();
    const at = async (q, r) => { await q.goto("about:blank"); await q.goto(k.BASE + "/naprava/#" + r); };
    const snap = (q, n) => q.screenshot({ path: path.join(outDir, n + ".png") });
    const PASS = "Hrast in jelen 1987";
    const cu = await k.login("lovec@example.si"), co = await k.login("podjetje@example.si"), empty = await k.login("brez@example.si");
    await k.call("POST", "/api/me", { token: cu.token, body: { name: "Janez Gozdni", phone: "041 000 000", place: "Kras" } });
    const c = await page(cu.token), s = await page(co.token);

    /* the customer */
    await at(c, "/menu/account");
    ok(await see(c, '[data-go="/menu/account/support"]') && await c.locator('[data-go="/menu/support"]').count() === 0, "Account: Dostop za podporo, and nothing of the company's");
    await c.click('[data-go="/menu/account/support"]');
    ok(await see(c, "#spyes:visible") && /^\d{4}-\d{4}$/.test(await text(c, "#spno")) && /vse v tvojem računu/.test(await text(c, "#spask")), "the number, and what one agrees to", await text(c, "#spno"));
    await snap(c, "30-support-ask");
    await c.click("#spyes");
    ok(await see(c, "#spcode:visible") && /^[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(await text(c, "#spcode")) && /15 min/.test(await text(c, "#spleft")), "a code for 15 minutes", await text(c, "#spleft"));
    await c.click("#spmsg"); await c.waitForTimeout(200);
    const msg = await c.evaluate(() => navigator.clipboard.readText());
    ok(msg.includes(await text(c, "#spno")) && msg.includes(await text(c, "#spcode")), "one message with both, ready to paste", msg);
    await snap(c, "31-support-code");

    /* the company: no password set, then a wrong one, then in. It has no feeder of its own. */
    await at(s, "/menu/support");
    ok(await see(s, "#cooff:visible") && /ADMIN_PASS/.test(await text(s, "#cooff")), "no ADMIN_PASS: the page says what is missing");
    k.env.ADMIN_PASS = PASS;
    await at(s, "/menu/account");
    ok(await see(s, '[data-go="/menu/support"]'), "an account without a feeder gets there from Account");
    await s.click('[data-go="/menu/support"]');
    ok(await see(s, "#copass:visible") && await s.locator("#coopen:visible, #colist:visible").count() === 0, "the password first");
    await snap(s, "32-support-pass");
    await s.fill("#copass", "napacno geslo"); await s.press("#copass", "Enter"); await s.waitForTimeout(500);
    ok(/Napačno geslo.*2/.test(await text(s, "#toast")), "a wrong one: how many tries are left", await text(s, "#toast"));
    await s.fill("#copass", PASS); await s.press("#copass", "Enter");
    ok(await see(s, "#cono:visible") && /Nobena stranka/.test(await text(s, "#colist")), "in: number and code, an empty list");
    await s.fill("#cono", "1234"); await s.click("#coopen [type=submit]"); await s.waitForTimeout(300);
    ok(/8 števk/.test(await text(s, "#toast")), "a number too short is not sent");
    await s.fill("#cono", msg);
    ok(msg.includes(await s.inputValue("#cono")) && msg.includes(await s.inputValue("#cocode")) && (await s.inputValue("#cocode")).length === 9, "the pasted message fills both fields", [await s.inputValue("#cono"), await s.inputValue("#cocode")]);
    await snap(s, "33-support-open");
    await s.click("#coopen [type=submit]");
    ok(await see(s, "#supband") && await s.waitForFunction(() => /Srnjak 1|Jelen Krim/.test(document.getElementById("title").textContent), null, { timeout: 9000 }).then(() => true, () => false), "the customer's app opens", await text(s, "#title"));
    ok(/Podpora: Janez Gozdni · \d{4}-\d{4}/.test(await text(s, "#supband span")) && /%/.test(await text(s, "#ovbeam")), "with a band that says whose it is, and the feeder's figures", await text(s, "#supband span"));
    await snap(s, "34-support-in");
    ok(await see(c, "#spon:visible") && /Podpora ima dostop/.test(await text(c, "#spsince")) && !await c.locator("#splive:visible").count(), "the customer's page says so by itself");
    await snap(c, "35-support-on");

    /* what works there */
    const hash = async r => { await s.evaluate(x => { location.hash = "#" + x; }, r); await s.waitForTimeout(500); };
    await hash("/menu/dev");
    ok(await see(s, "#tterm, .cl-term") && !await s.locator("#dvcode:visible").count(), "the terminal is open without the developer code");
    await hash("/menu/sim");
    await s.locator('[data-min="30"]').click(); await s.waitForTimeout(1500);
    ok(k.env.DB.q("SELECT want FROM device_cfg WHERE device_id IN ('HF-0A0001','HF-0B0002') ORDER BY changed DESC")[0].want.includes('"cloud.sync_min":[30,'), "a setting changed there goes to the customer's feeder");
    await hash("/menu/account");
    ok(/lovec@example\.si/.test(await text(s, "#acmail")) && !await s.locator("#acout:visible, #acoutall:visible").count() && !await s.locator('[data-go="/menu/account/support"]').count(), "the customer's account: no sign-out there, no code to give out");
    await hash("/menu/account/profile");
    await s.click("#prplace"); await s.waitForTimeout(200); await s.fill("#sheetinput", "Snežnik"); await s.click("#sheetsave"); await s.waitForTimeout(700);
    const prof = (await k.call("GET", "/api/me", { token: cu.token })).json;
    ok(prof.place === "Snežnik" && prof.phone === "041 000 000", "the profile changes, the phone number stays", [prof.place, prof.phone]);
    await hash("/menu/account/data");
    ok(await s.locator("#mdexp:visible").count() === 1 && !await s.locator("#mddelw:visible").count(), "no deleting there");
    await hash("/menu/devices");
    await s.locator('#dvlist [data-dev]:not(.on)').click();
    ok(await see(s, "#supband") && await s.waitForFunction(() => location.hash === "#/overview" && window.HF && HF.cloud.det, null, { timeout: 9000 }).then(() => true, () => false) &&
       await s.evaluate(() => localStorage.getItem("hf_dev") === null && !!sessionStorage.getItem("hf_as_dev")), "the customer's other feeder; our own choice is not touched");
    const s2 = await s.context().newPage();
    await s2.goto(k.BASE + "/naprava/#/menu/account");
    ok(await see(s2, "#acmail") && await s2.waitForFunction(() => /podjetje@/.test(document.getElementById("acmail").textContent), null, { timeout: 9000 }).then(() => true, () => false) && !await s2.locator("#supband").count(), "another tab stays our own account", await text(s2, "#acmail"));
    await s2.close();

    /* out and in again without a code, the list; a computer's screen */
    await s.setViewportSize({ width: 1440, height: 900 }); await s.waitForTimeout(400);
    await snap(s, "36-support-wide");
    const boxes = await s.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(); return [r("#supband"), r("#rdy"), r(".topbar")].map(x => [Math.round(x.top), Math.round(x.bottom)]); });
    ok(boxes[0][1] <= boxes[1][0] + 1 && boxes[1][1] <= boxes[2][0] + 1, "band, bar and title one under the other", boxes);
    await s.click("#supband button");
    ok(await see(s, "[data-in]:visible") && !await s.locator("#supband").count() && /lovec@example\.si/.test(await text(s, "#colist")) && /041 000 000/.test(await text(s, "#colist")) && /Srnjak 1/.test(await text(s, "#colist")), "Končaj: back to the list, with who, the phone and the feeders", await text(s, "#colist"));
    await snap(s, "37-support-list");
    await s.click("[data-in]");
    ok(await see(s, "#supband"), "open again from the list, no code");

    /* the customer ends it while we look */
    await s.waitForFunction(() => window.HF && HF.cloud.det, null, { timeout: 9000 }).catch(() => {});
    await c.click("#spoff"); await c.waitForTimeout(250); await c.click("#sheetsave");
    ok(await see(c, "#spyes:visible"), "the customer takes the access back");
    ok(await see(s, "#cowhy:visible", 20000) && /preklicala/.test(await text(s, "#cowhy")) && !await s.locator("#supband").count(), "we are out at the next request, and told why", s.url());
    ok(await s.evaluate(() => !!localStorage.getItem("hf_session")), "our own sign-in stays");

    /* a customer without a feeder */
    const e = await page(empty.token);
    await at(e, "/menu/account");
    ok(await see(e, '[data-go="/menu/account/support"]') && await e.waitForFunction(() => /brez@/.test(document.getElementById("acmail").textContent), null, { timeout: 6000 }).then(() => true, () => false), "an account without a feeder, opened by its address: who is signed in, and the support line", await text(e, "#acmail"));
    await e.click('[data-go="/menu/account/support"]'); await e.click("#spyes"); await see(e, "#spcode:visible");
    await s.fill("#cono", await text(e, "#spno")); await s.fill("#cocode", (await text(e, "#spcode")).toLowerCase());
    await s.click("#coopen [type=submit]");
    ok(await see(s, "#supband") && await see(s, "#admk"), "opens too: the band, and Add a feeder");
    await snap(s, "38-support-nofeeder");
    await s.click("#supband button");
    await see(s, "#colocknow:visible"); await s.click("#colocknow");
    ok(await see(s, "#copass:visible") && !await s.locator("#colist:visible").count(), "Zakleni: the password again");
    for (const q of [c, s, e]) await q.context().close();
  }
};

/* ================ small: the update's bar, sliders, foreign scripts, when the page asks the server ================ */
PARTS.small = async () => {
  print("an update downloads: the bar on top and the page say the same");
  const u = await open();
  await u.evaluate(() => { location.hash = "#/menu/system/update"; }); await u.waitForTimeout(600);
  const both = got => u.evaluate(async got => {
    const C = HF.cloud, now = C.sec();
    C.det.ready_until = 0;
    C.det.cmds = [{ id: 998, c: "fw.update", a: { v: "9.9.9", f: "x.hfu" }, status: "sent", sent: now - 60, created: now - 60, expires: now + 3600 }];
    C.det.fwjob = { file: "x.hfu", size: 1000000, got, t0: now - 60, t: now };
    C.paintBar();
    await HF.api.pollOnce();
    await new Promise(r => setTimeout(r, 50));
    return [document.getElementById("rdytx").textContent, document.getElementById("uprog").textContent];
  }, got);
  let ub = await both(780000);
  ok(/78 %/.test(ub[0]) && /78 %/.test(ub[1]), "78 % in both", ub);
  ub = await both(910000);
  ok(/91 %/.test(ub[0]) && /91 %/.test(ub[1]), "the page follows the download", ub);
  ub = await both(1000000);
  ok(/preizkuša/.test(ub[0]) && /preizkuša/.test(ub[1]), "all of it: both say that the new version is being tested", ub);

  print("the sliders tell the truth; nothing foreign runs in the page");
  {
    const co = await k.login("podjetje@example.si"), page = async token => {
      const cx = await br.newContext({ viewport: { width: 1200, height: 900 }, locale: "sl-SI" });
      await cx.addInitScript(t => { localStorage.setItem("hf_session", JSON.stringify({ t, exp: Date.now() + 864e5 })); localStorage.setItem("hf_lang", "sl"); }, token);
      await k.route(cx);
      const q = await cx.newPage();
      q.on("pageerror", e => errors.push("sliders: " + e));
      await q.goto(k.BASE + "/naprava/"); await q.waitForTimeout(1800);
      return q;
    };
    const f = await k.feeder("HF-0C0003", co.token, "3.4.0");
    let q = await page(co.token);
    const go2 = async r => { await q.evaluate(x => { location.hash = "#" + x; }, r); await q.waitForTimeout(700); };
    const sl = n => q.evaluate(n => { const e = document.querySelector("#" + n + "sld"); return { v: +e.value, max: +e.max, off: e.disabled, l: document.querySelector("#" + n + "val").textContent, a: e.getAttribute("aria-label") }; }, n);
    await go2("/feeding");
    let r = [await sl("dusk"), await sl("run"), await sl("speed")];
    ok(r.every(x => x.off && x.l === "–" && x.a), "a feeder that has said nothing yet: no value, sliders off, each with a name", r);
    Object.assign(f.s.cfg, { "sched.mode": "dusk", "sched.enabled": true, "sched.dusk_offset_min": 300, "sched.run_ms": 45000, "motor.speed_pct": 63 });
    await f.session(true);
    await q.reload(); await q.waitForTimeout(1800); await go2("/feeding");
    r = [await sl("dusk"), await sl("run"), await sl("speed")];
    ok(r[0].l === "+5h 00min" && r[0].v === 300 && r[0].max === 360 && r[1].l === "45s" && r[1].v === 20 && r[2].l === "63%" && !r[0].off, "values beyond the slider: the label says the real one", r);
    await q.locator("#runsld").scrollIntoViewIfNeeded();
    const n = sent.length, bx = await q.locator("#runsld").boundingBox(), y = bx.y + bx.height / 2;
    await q.mouse.move(bx.x + bx.width - 17, y); await q.mouse.down(); await q.mouse.move(bx.x + bx.width / 2, y, { steps: 5 }); await q.mouse.up(); await q.waitForTimeout(1200);
    await f.session(true);
    r = await sl("run");
    ok(r.v < 14 && r.v > 7 && f.s.cfg["sched.run_ms"] === r.v * 1000, "dragged with the mouse: saved", [r, f.s.cfg["sched.run_ms"], n]);
    f.s.cfg["sched.run_ms"] = 2000; await f.session(true);
    ok(await q.waitForFunction(() => document.querySelector("#runsld").value === "2" && document.activeElement.id === "runsld", null, { timeout: 20000 }).then(() => true, () => false),
       "and it follows the feeder again, although it still has the focus", await sl("run"));
    const x = await q.evaluate(async () => {
      window.__x = 0;
      const d = document.createElement("div"); d.innerHTML = '<img src="/none.png" onerror="window.__x=1">'; document.body.appendChild(d);
      const s = document.createElement("script"); s.textContent = "window.__x=2"; document.body.appendChild(s);
      await new Promise(r => setTimeout(r, 300));
      return [window.__x, await fetch("https://example.org/", { mode: "no-cors" }).then(() => "out", () => "stopped")];
    });
    ok(x[0] === 0 && x[1] === "stopped", "a foreign script does not run, and nothing goes to a foreign address", x);

    /* the company: a release only after the password */
    k.env.ADMIN_PASS = "Hrast in jelen 1987";
    await k.call("POST", "/api/me/dev", { token: co.token, body: { code: "Srna-42" } });
    await q.reload(); await q.waitForTimeout(1800); await go2("/menu/fleet");
    ok(await q.locator('#flroll a[href="#/menu/support"]').count() === 1 && await q.locator("#flroll [data-stage]:not([disabled])").count() === 0, "all feeders: the release buttons are locked, with a way to the password");
    await q.screenshot({ path: path.join(outDir, "40-fleet-locked.png") });
    await k.call("POST", "/api/support/unlock", { token: co.token, body: { pass: "Hrast in jelen 1987" } });
    await go2("/menu/support"); await go2("/menu/fleet");
    ok(await q.locator("#flroll a").count() === 0 && await q.locator("#flroll [data-stage]:not([disabled])").count() >= 4, "with the password: open");
    await q.context().close();
  }

  /* (HuntersFeeder step 247, owner 2026-12-23: "it said 53 minutes ago ... I refreshed and it said 7") The page asks
     /now every 5 s while it is used, never while hidden, and again once it is visible - also when the browser sends no
     visibilitychange (the chain used to end there, and the bar turned the old answer into "the feeder did not call"). */
  {
    const v = await open();
    const asks = [];
    v.on("request", r => { if (/\/now\?/.test(r.url())) asks.push(Date.now()); });
    await v.evaluate(() => { window.__hid = false; Object.defineProperty(document, "hidden", { configurable: true, get: () => window.__hid }); });
    const since = t0 => asks.filter(x => x >= t0).length;
    let t0 = Date.now();
    for (let i = 0; i < 6; i++) { await v.keyboard.press("Shift"); await v.waitForTimeout(2000); }
    ok(since(t0) >= 2, "in use: /now every 5 s", since(t0));
    await v.evaluate(() => { window.__hid = true; });
    await v.waitForTimeout(1500);
    t0 = Date.now();
    await v.waitForTimeout(17000);
    ok(since(t0) === 0, "hidden: no /now", since(t0));
    await v.evaluate(() => { window.__hid = false; });
    t0 = Date.now();
    await v.waitForTimeout(4000);
    ok(since(t0) >= 1, "visible again, no event from the browser: /now within 4 s", since(t0));
    await v.context().close();
  }
};

/* ================ all of them, or the one that was asked for ================ */
if (part) {
  if (!PARTS[part]) { print("no such part; there are: " + Object.keys(PARTS).join(", ")); process.exit(2); }
  console.log = (...x) => { if (!/^\{"t":"/.test(String(x[0]))) print(...x); };      /* the Worker's own log lines */
  await setup();
  try { await PARTS[part](); } catch (e) { ok(false, part + " stopped: " + String(e.stack || e).slice(0, 700)); }
  ok(errors.length === 0, "no script errors", errors);
  await br.close(); k.close();
  print(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
} else {
  /* half of the computer's threads at once: every part is a Chrome of its own, and the waits are counted in seconds */
  const t0 = Date.now(), self = fileURLToPath(import.meta.url), names = Object.keys(PARTS), res = {};
  const one = n => new Promise(done => {
    const c = spawn(process.execPath, ["--no-warnings", self, "--part", n, outDir], { cwd: process.cwd(), env: process.env }), t = Date.now();
    let text = "";
    c.stdout.on("data", d => { text += d; });
    c.stderr.on("data", d => { text += d; });
    c.on("close", code => { res[n] = { code, text, s: Math.round((Date.now() - t) / 1000) }; done(); });
  });
  const queue = names.slice(), lane = async () => { while (queue.length) await one(queue.shift()); };
  await Promise.all(Array.from({ length: Math.max(2, Math.floor(os.cpus().length / 2)) }, lane));
  let good = 0, bad = 0;
  for (const n of names) {
    const m = /(\d+) passed, (\d+) failed/.exec(res[n].text) || [0, 0, 1];
    good += +m[1]; bad += +m[2];
    print("== " + n + " (" + res[n].s + " s)\n" + res[n].text);
  }
  print(`${good} passed, ${bad} failed in ${Math.round((Date.now() - t0) / 1000)} s  (screenshots: ${outDir})`);
  process.exit(bad || names.some(n => res[n].code) ? 1 : 0);
}
