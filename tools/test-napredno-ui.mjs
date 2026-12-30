/* UI test of the old portal's Napredno page (racun.html?stari=1 -> a feeder -> Napredno) in real
   Chrome, the Worker mocked: the terminal (its place kept on redraws, held while text is
   selected, To the end), the topic filters, Clear / Show all / Copy, the saved sessions
   (Odpri / Zapri), the log-detail slider, Restart and the update's rate and time left.
   The log lines are made up here (no real feeder log: those hold the SIM's ICCID).

   Run (playwright-core is resolved from the CURRENT folder, so install it in a scratch one):
     cd <scratch> && npm i playwright-core
     node <miha-portfolio>/tools/test-napredno-ui.mjs [<miha-portfolio>] [<screenshot dir>]
   Chrome: $CHROME, else the usual Windows install, else Playwright's own.
   Exit status 0 = every check passed.                                                  */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const { chromium } = createRequire(path.join(process.cwd(), "x.js"))("playwright-core");
const repo = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), ".."));
const outDir = process.argv[3] || path.join(os.tmpdir(), "hf-napredno-ui");
fs.mkdirSync(outDir, { recursive: true });
const API = "https://huntersfeeder.miha-peterlea.workers.dev";
const ID = "HF-975738";
const now = () => Math.floor(Date.now() / 1000);
let pass = 0, fail = 0;
const ok = (c, what, extra) => { if (c) { pass++; console.log("  ok   " + what); } else { fail++; console.log("  FAIL " + what + (extra !== undefined ? "  -> " + JSON.stringify(extra).slice(0, 300) : "")); } };

/* ---- static files ---- */
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".woff2": "font/woff2" };
const srv = http.createServer((q, r) => {
  const u = decodeURIComponent(new URL(q.url, "http://x").pathname);
  const f = path.join(repo, u === "/" ? "index.html" : u);
  if (!f.startsWith(repo) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "Content-Type": types[path.extname(f)] || "application/octet-stream" });
  fs.createReadStream(f).pipe(r);
}).listen(0, "127.0.0.1");
await new Promise(ok => srv.once("listening", ok));
const BASE = "http://127.0.0.1:" + srv.address().port;

/* ---- the mocked Worker ---- */
/* 600 made-up log lines, in the firmware's shape: "<mark> [TAG] text", replies untagged */
const CYCLE = [
  i => `  [STORE] saved cfg rev ${i}`,
  i => `  [SIM7070G] → AT+CSQ`,
  i => `  +CSQ: ${14 + i % 9},99`,
  i => `  [SMS] inbox: ${i % 3} message(s)`,
  i => `✅ [NET] registered, RSRP -${90 + i % 15} dBm`,
  i => `  [CLOUD] sync ${(1 + i % 4) / 2} KB, answer 200`,
  i => i % 4 === 1 ? `⚠️ [SIM7070G] slow reply (${1200 + i} ms)` : `  [SIM7070G] OK (${40 + i % 30} ms)`,
  i => `  [BATT] ${(3.7 + (i % 5) / 20).toFixed(2)} V`,
  i => `  [MOTOR] idle`,
  i => i % 7 === 3 ? `❌ [CLOUD] sync failed: no answer` : `  [GNSS] off`,
  i => `  [SYS] heap ${100 + i % 40} KB free`,
  i => `  [LTE] cell ${4000 + i}`,
];
const lines = Array.from({ length: 600 }, (_, k) => CYCLE[k % CYCLE.length](Math.floor(k / CYCLE.length)));
const ram1 = lines.slice(0, 260).join("\n") + "\n", ram2 = lines.slice(260, 330).join("\n") + "\n";
const sessTxt = "HuntersFeeder session 000404 | part 1\nfw 3.2.3 | HF-975738 | boot #250 | reset: SW\n---- log ----\n" +
                lines.slice(330, 600).join("\n") + "\n[ERROR] E_OTA_FAIL 11\n---- end: deep sleep (RING) | 20 s\n";
const st = { cmds: [], cfg: { rev: 0, acked_rev: 0, want: {}, pending: [], ack: null }, rows: [], nextId: 1, posts: [] };
function addRow(k, txt, extra) { st.rows.push(Object.assign({ id: st.nextId++, t: now(), k, a: 0, b: txt.length, txt }, extra || {})); }
addRow("ram", ram1);
addRow("ls", "f000403.txt 31022 F\nf000404.txt " + sessTxt.length + " F\n");
const state = { "batt.pct": 56, "sys.fw": "3.2.4", "cloud.sync_min": 15, "log.cloud_lvl": 1, "sig.pct": 80 };
let fwjob = null;
function det(days) {
  return { id: ID, days, state, cfg: st.cfg, cmds: st.cmds.slice().reverse(), log: [], samples: [], prefs: {}, syncs: 12, fwjob };
}
function cmdOf(c, a) { const x = { id: 100 + st.cmds.length, c, a: a || {}, status: "wait", created: now(), expires: now() + 3600 }; st.cmds.push(x); return x; }
async function worker(route) {
  const q = route.request(), u = new URL(q.url()), p = u.pathname, m = q.method();
  const json = (b, s = 200) => route.fulfill({ status: s, contentType: "application/json", headers: { "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(b) });
  if (m === "OPTIONS") return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" } });
  if (p === "/auth/config") return json({ on: true, google: false, test: false });
  if (p === "/api/me") return json({ email: "test@example.si", name: "Test", phone: "", place: "", lang: "sl", news: false, since: Date.now() - 864e5, pair: null, devices: [{ id: ID }] });
  if (p === "/api/devices") return json({ now: now(), devices: [{ id: ID, role: "owner", name: "Bench", fw: "3.2.4", seen: now() - 60, batt: 56, paired: true }] });
  const dm = /^\/api\/device\/([^/]+)(?:\/(\w+))?$/.exec(p);
  if (dm) {
    const what = dm[2];
    if (!what && m === "GET") return json(det(Number(u.searchParams.get("days") || 7)));
    if (what === "term") { const after = Number(u.searchParams.get("after") || 0); const rows = st.rows.filter(r => r.id > after); return json({ rows, last: st.rows.length ? st.rows[st.rows.length - 1].id : 0 }); }
    const body = q.postDataJSON ? q.postDataJSON() : null;
    st.posts.push({ what, body });
    if (what === "cmd") { cmdOf(body.c, body.a); return json({ cmds: st.cmds.slice().reverse() }); }
    if (what === "cfg") {
      st.cfg.rev++;
      for (const [k, v] of Object.entries(body.set)) st.cfg.want[k] = v;
      st.cfg.pending = Object.keys(body.set);
      return json({ cfg: st.cfg });
    }
    if (what === "cancel") { const c = st.cmds.find(x => x.id === body.id); if (c) c.status = "expired"; return json({ cmds: st.cmds.slice().reverse() }); }
    return json({});
  }
  return json({ error: "not mocked " + p }, 404);
}

const browser = await chromium.launch({ executablePath: process.env.CHROME || ["C:/Program Files/Google/Chrome/Application/chrome.exe"].find(f => fs.existsSync(f)), headless: true, args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost"] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 1000 }, locale: "sl-SI" });
await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
await ctx.addInitScript(() => {
  localStorage.setItem("hf_session", JSON.stringify({ t: "tok", exp: Date.now() + 864e5 }));
  if (!localStorage.getItem("hf_lang")) localStorage.setItem("hf_lang", "sl");
});
await ctx.route(API + "/**", worker);
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", e => errors.push(String(e)));
page.on("console", m => { if (m.type() === "error" && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text()); });
page.on("dialog", d => d.accept());
const shot = n => page.screenshot({ path: path.join(outDir, n + ".png"), fullPage: false });

await page.goto(BASE + "/racun.html?stari=1#/" + ID + "/adv");
await page.waitForSelector("pre.term", { timeout: 15000 });
await page.waitForFunction(() => document.querySelector("pre.term").textContent.length > 1000, null, { timeout: 15000 });
const pre = page.locator("pre.term").first();
console.log("terminal");
ok((await pre.textContent()).includes("[STORE]"), "the terminal shows the log");
ok(await page.locator(".tcat").count() === 10, "ten topic filters");
const cnt = await page.locator('.tcn[data-cat="modem"]').textContent();
ok(Number(cnt.replace(/\D/g, "")) > 10, "the modem chip counts its lines", cnt);
await page.evaluate(() => { window.__pre = document.querySelector("pre.term"); });

/* scroll up, then something redraws the page: the place stays, the same <pre> */
await page.evaluate(() => { const p = document.querySelector("pre.term"); p.scrollTop = 400; p.dispatchEvent(new Event("scroll")); });
await page.waitForTimeout(150);
ok(await page.locator(".tfollow input").isChecked() === false, "scrolled up: Follow the end switches off");
ok(await page.locator(".tfollow button").isVisible(), "To the end shows");
await page.getByRole("button", { name: "5 min", exact: true }).click();
await page.waitForTimeout(400);
const after = await page.evaluate(() => ({ same: window.__pre === document.querySelector("pre.term"), top: document.querySelector("pre.term").scrollTop }));
ok(after.same && Math.abs(after.top - 400) < 3, "a redraw (V živo 5 min) leaves the terminal where it was", after);
ok(await page.locator('.msg[data-slot="live"]').textContent().then(t => /Naročeno ob/.test(t)), "V živo: the answer stands next to its buttons");
ok(await page.getByRole("button", { name: "5 min (čaka)" }).count() === 1, "the 5 min button says it waits");
await shot("1-live-asked");

/* To the end */
await page.locator(".tfollow button").click();
await page.waitForTimeout(150);
const end = await page.evaluate(() => { const p = document.querySelector("pre.term"); return p.scrollHeight - p.scrollTop - p.clientHeight; });
ok(end < 30, "To the end: at the end and following", end);

/* Get the log: new text comes while text is selected -> held, then appended */
await page.getByRole("button", { name: "Pridobi dnevnik" }).click();
await page.waitForTimeout(300);
ok(await page.getByRole("button", { name: "Dnevnik naročen …" }).isDisabled(), "Get the log: the button says it is asked for");
ok(/Naročeno ob/.test(await page.locator('.msg[data-slot="term"]').textContent()), "and the answer stands under it");
await page.evaluate(() => { const p = document.querySelector("pre.term"); p.scrollTop = 300; p.dispatchEvent(new Event("scroll")); });
await page.evaluate(() => {
  const p = document.querySelector("pre.term"), r = document.createRange(), tn = p.firstChild;
  r.setStart(tn, 10); r.setEnd(tn, 200); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
});
const before = await pre.textContent();
addRow("ram", ram2);                                  /* the feeder sent more */
st.cmds[st.cmds.length - 1].status = "ok"; st.cmds[st.cmds.length - 1].result = "12 KB -> 3 KB";
await page.waitForTimeout(6500);                      /* the 5 s poll (a log.get waits: hot) */
ok((await pre.textContent()) === before, "while text is selected nothing changes");
ok(await page.locator("p.msg", { hasText: "Osveževanje je zadržano" }).isVisible(), "and the page says why");
ok(await page.evaluate(() => getSelection().toString().length) === 190, "the selection is still there");
await page.evaluate(() => getSelection().removeAllRanges());
await page.waitForTimeout(800);
const grown = await pre.textContent();
ok(grown.length > before.length && grown.startsWith(before.slice(0, 1000)), "selection let go: the new lines are added at the end", [before.length, grown.length]);
const top2 = await page.evaluate(() => document.querySelector("pre.term").scrollTop);
ok(Math.abs(top2 - 300) < 3, "and the place is kept", top2);

/* the page itself: scrolled down to the terminal, a poll draws the page again -> it stays */
await page.getByRole("button", { name: "Pridobi dnevnik" }).click();   /* a log.get waits: polls every 5 s, the page every 15 s */
await page.waitForTimeout(300);
const y0 = await page.evaluate(() => { const b = document.querySelector(".pbody"); b.scrollTop = b.scrollHeight - b.clientHeight - 250; return b.scrollTop; });
await page.evaluate(() => { window.__draws = 0; new MutationObserver(() => window.__draws++).observe(document.getElementById("devPane"), { childList: true }); });
await page.waitForFunction(() => window.__draws > 0, null, { timeout: 25000 });
await page.waitForTimeout(300);
const y1 = await page.evaluate(() => document.querySelector(".pbody").scrollTop);
ok(y0 > 300 && Math.abs(y1 - y0) < 3, "the page drawn again while scrolled down: it stays where it was", [y0, y1]);
st.cmds[st.cmds.length - 1].status = "ok";

/* filters */
console.log("filters");
await page.getByRole("button", { name: "Nič", exact: true }).click();
await page.locator(".tcat", { hasText: "SMS" }).locator("input").check();
await page.waitForTimeout(200);
const smsOnly = await pre.textContent();
const bad = smsOnly.split("\n").filter(l => l && !/^── /.test(l) && !/\[SMS\]/.test(l));
ok(smsOnly.includes("[SMS]") && bad.length === 0, "only SMS ticked: only SMS lines and headings", bad.slice(0, 3));
ok(/Filter skriva/.test(await page.locator(".tfollow .small").textContent()), "the hidden count shows");
await page.locator(".tcat", { hasText: "Napake in opozorila" }).locator("input").check();
await page.waitForTimeout(200);
const smsBad = await pre.textContent();
ok(smsBad.split("\n").some(l => /⚠️ \[SIM7070G\]|⚠️ \[SIM\]|❌/.test(l)), "+ faults: faults from other topics show too");
const hl = smsOnly.split("\n");
ok(!hl.some((l, i) => /^── /.test(l) && (i + 1 >= hl.length || /^── /.test(hl[i + 1]) || hl[i + 1] === "")), "a heading whose piece shows nothing is left out");
await shot("2-filter-sms-faults");
await page.reload();
await page.waitForSelector("pre.term");
await page.waitForTimeout(800);
ok(!(await page.locator(".tcat", { hasText: "Modem (AT)" }).locator("input").isChecked()) &&
   await page.locator(".tcat", { hasText: "SMS" }).locator("input").isChecked(), "the filter is kept after a reload");
await page.getByRole("button", { name: "Vse", exact: true }).click();
await page.waitForTimeout(200);
ok((await page.locator("pre.term").first().textContent()).includes("[STORE]"), "All: everything again");

/* clear the screen / show all */
await page.getByRole("button", { name: "Počisti zaslon" }).click();
await page.waitForTimeout(200);
ok(/Zaslon počiščen ob/.test(await page.locator("pre.term").first().textContent()), "Clear: the screen says when, not \"no log yet\"");
await page.getByRole("button", { name: "Pokaži vse" }).click();
await page.waitForTimeout(200);
ok((await page.locator("pre.term").first().textContent()).includes("[STORE]"), "Show all brings it back");

/* copy */
await page.getByRole("button", { name: "Kopiraj" }).first().click();
await page.waitForTimeout(300);
const clip = await page.evaluate(() => navigator.clipboard.readText());
ok(clip.length > 1000 && clip.includes("[STORE]"), "Copy: the text shown is on the clipboard", clip.length);
ok(/kopirano/.test(await page.locator('.msg[data-slot="term"]').textContent()), "and it says so");

/* sessions: Odpri / Zapri (the 2026-12-15 screenshot) */
console.log("saved sessions");
const sessRow = n => page.locator(".sess li", { hasText: "Seja " + n });
ok(await sessRow(404).count() === 1 && await sessRow(403).count() === 1, "both sessions listed");
await sessRow(404).getByRole("button", { name: "Prenesi" }).click();
await page.waitForTimeout(300);
ok(/Naročeno ob/.test(await page.locator('.msg[data-slot="sess"]').textContent()), "Download: the answer under the list");
ok(await sessRow(404).getByRole("button", { name: "Čaka na krmilnik" }).isDisabled(), "and the row waits");
addRow("file", sessTxt, { f: 404, a: 0, b: sessTxt.length });
st.cmds[st.cmds.length - 1].status = "ok";
await page.waitForTimeout(6500);
ok(await page.locator(".sessview").count() === 1, "it came: it opens by itself below the list");
const head = await page.locator(".sessview h3").textContent();
ok(/^Seja 404 · E_OTA_FAIL · zagon #250 · 3\.2\.3$/.test(head), "the heading: session, first fault, boot, firmware (not the sub-line)", head);
await sessRow(404).getByRole("button", { name: "Zapri" }).click();
await page.waitForTimeout(200);
ok(await page.locator(".sessview").count() === 0, "Zapri in the list closes it");
await page.waitForTimeout(6500);                      /* a redraw must not open it again */
ok(await page.locator(".sessview").count() === 0, "and it stays closed after the page redraws");
await sessRow(404).getByRole("button", { name: "Odpri" }).click();
await page.waitForTimeout(200);
ok(await page.locator(".sessview").count() === 1, "Odpri opens it again");
await page.evaluate(() => { const p = document.querySelector(".sessview pre"); p.scrollTop = 500; p.dispatchEvent(new Event("scroll")); });
await page.getByRole("button", { name: "15 min", exact: true }).click();
await page.waitForTimeout(500);
const stop = await page.evaluate(() => document.querySelector(".sessview pre").scrollTop);
ok(Math.abs(stop - 500) < 3, "the open session keeps its place when the page redraws", stop);
await shot("3-session-open");
await page.locator(".sessview").getByRole("button", { name: "Zapri" }).click();
await page.waitForTimeout(200);
ok(await page.locator(".sessview").count() === 0, "Zapri in the viewer closes it");

/* the detail slider */
console.log("log detail");
const sl = page.locator("#f_log_cloud_lvl");
ok(await page.locator(".lvlbox .sldval").textContent() === "Srednje", "the slider shows the feeder's value (medium)");
await sl.fill("0");
await page.waitForTimeout(400);
const cfgPost = st.posts.filter(x => x.what === "cfg").pop();
ok(cfgPost && cfgPost.body.set["log.cloud_lvl"] === 0, "let go at Low: sent at once", cfgPost);
ok(/Shranjeno/.test(await page.locator('.msg[data-slot="lvl"]').textContent()), "Saved: the feeder takes it at its next contact");
ok(await page.locator(".lvlbox .chip.warn").count() === 1, "and it waits for the feeder");
ok(await page.locator(".lvlbox .sldval").textContent() === "Nizko", "the slider shows Low");

/* restart */
console.log("restart, update progress");
await page.getByRole("button", { name: "Zaženi znova" }).click();
await page.waitForTimeout(400);
ok(await page.getByRole("button", { name: "Zagon naročen …" }).isDisabled(), "Restart: the button says it is asked for");
ok(/Naročeno ob/.test(await page.locator('.msg[data-slot="boot"]').textContent()), "and the answer stands under it");

/* the update: rate and time left */
const up = cmdOf("fw.update", { v: "3.2.5", f: "HuntersFeeder-3.2.5.hfu", s: 1342000 });
up.status = "sent";
fwjob = { file: "HuntersFeeder-3.2.5.hfu", size: 1342000, got: 300000, t0: now() - 240, t: now() - 5 };
await page.getByRole("button", { name: "30 min", exact: true }).click();     /* something to redraw with */
await page.waitForFunction(() => /\/s · /.test((document.querySelector(".advupd") || {}).textContent || ""), null, { timeout: 25000 }).catch(() => {});
const upTxt = await page.locator(".advupd").textContent();
ok(/Prenos 22 %/.test(upTxt) && /\/s · še približno \d+ min/.test(upTxt) && /začetek ob/.test(upTxt), "the update shows %, rate and time left", upTxt);
ok(await page.locator(".advupd .pbar[role=progressbar]").getAttribute("aria-valuenow") === "22", "the bar is a progressbar at 22");
await shot("4-update-progress");

ok(errors.length === 0, "no script errors on the page", errors);
await browser.close();
srv.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
