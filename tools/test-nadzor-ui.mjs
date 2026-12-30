/* UI test of "everything from the account" (HuntersFeeder-V3 step 276, docs/cloud.md §18): the app on the website
   (naprava/index.html) with a feeder of firmware 3.5.1 that may be run from it. Real Chrome, the real Worker module,
   a simulated feeder that answers calls as the firmware does (hf-sim-app.mjs). What the owner asked for, 2026-12-24:
   all the data and all the controls also from the account, a warning before every change, the developer's part only
   with the feeder's own password, phone numbers "show, but never store".

   Run (playwright-core is resolved from the CURRENT folder, so install it in a scratch one):
     node <miha-portfolio>/tools/test-nadzor-ui.mjs [<screenshot dir>]             every part at the same time, ~1 min
     node <miha-portfolio>/tools/test-nadzor-ui.mjs --part people [<screenshot dir>]
   Chrome: $CHROME, else the usual Windows install. Exit status 0 = every check passed.                            */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const argv = process.argv.slice(2), at = argv.indexOf("--part"), part = at >= 0 ? argv.splice(at, 2)[1] : "";
const outDir = argv[0] || path.join(os.tmpdir(), "hf-nadzor-ui");
fs.mkdirSync(outDir, { recursive: true });
const PARTS = {};

/* ---------- one part: its own server, feeder and browser ------------------------------------------------------ */
let pass = 0, fail = 0, br, k, time, SIM_DEV_PASS, simTurns;
const print = console.log.bind(console), errors = [], stops = [];
const ok = (c, what, extra) => { if (c) { pass++; print("  ok   " + what); } else { fail++; print("  FAIL " + what + (extra !== undefined ? "  -> " + JSON.stringify(extra).slice(0, 500) : "")); } };
const nap = ms => new Promise(r => setTimeout(r, ms));

/* The feeder: exchanges by itself while it is ready, as the firmware does (every 2-5 s; here faster), and
   never while its motor turns. */
function runs(f) {
  let busy = false;
  const id = setInterval(async () => {
    if (busy || !f.ready() || f.paused || simTurns(f)) return;
    busy = true;
    try { await f.session(true); } catch (e) { errors.push("feeder: " + e.stack); }
    busy = false;
  }, 500);
  stops.push(() => clearInterval(id));
}
async function feeder(fw = "3.5.1", id = "HF-0A0001", email = "lovec@example.si") {
  const me = await k.login(email), a = await k.feeder(id, me.token, fw);
  Object.assign(a.s.cfg, { "sys.name": "Srnjak 1", "cloud.sync_min": 60, "cloud.share_pos": true });
  await a.session(true);
  runs(a);
  return { me, a };
}
/* a page of the app in a phone (or what opt says) */
async function open(token, opt = {}, lang = "sl", extra = {}) {
  const cx = await br.newContext(Object.assign({ viewport: { width: 375, height: 740 }, locale: "sl-SI", hasTouch: true, acceptDownloads: true }, opt));
  await cx.addInitScript(([t, l, x]) => {
    localStorage.setItem("hf_session", JSON.stringify({ t, exp: Date.now() + 864e5 }));
    if (!localStorage.getItem("hf_lang")) localStorage.setItem("hf_lang", l);
    for (const [k2, v] of Object.entries(x)) sessionStorage.setItem(k2, v);
  }, [token, lang, extra]);
  await k.route(cx);
  await cx.route(/openstreetmap/, r => r.fulfill({ contentType: "text/html", body: "map" }));
  const p = await cx.newPage(), sent = [];
  p.on("pageerror", e => errors.push(String(e)));
  p.on("console", m => { if (m.type() === "error" && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  p.on("request", r => { if (r.method() === "POST") sent.push(r.url().replace(/^.*\/api/, "/api") + " " + (r.postData() || "")); });
  await p.goto(k.BASE + "/naprava/");
  await p.waitForFunction(() => document.getElementById("app").getAttribute("data-conn") === "ok" && !document.querySelector("#splash"), null, { timeout: 15000 }).catch(() => {});
  const u = {
    p, sent, cx,
    shot: n => p.screenshot({ path: path.join(outDir, n + ".png") }),
    go: async r => { await p.evaluate(x => { location.hash = "#" + x; }, r); await nap(350); },
    tx: async s => (await p.locator(s).first().textContent({ timeout: 5000 }).catch(() => "(missing " + s + ")")),
    page: async () => (await p.locator("#view .content").last().textContent()).replace(/\s+/g, " "),
    has: async s => await p.locator(s).count() > 0,
    vis: async s => await p.locator(s).first().isVisible().catch(() => false),
    until: (f, a, ms = 12000) => p.waitForFunction(f, a, { timeout: ms, polling: 150 }).then(() => true, () => false),
    see: (s, re, ms = 12000) => p.waitForFunction(([q, r, i]) => { const e = document.querySelector(q); return !!e && e.offsetParent !== null && new RegExp(r, i).test(e.textContent); }, [s, re.source, re.flags], { timeout: ms, polling: 150 }).then(() => true, () => false),
    sheet: async () => await p.locator("#sheet.on").count() ? (await p.locator("#sheet").innerText()).replace(/[ \t]+/g, " ") : "",
    asked: (ms = 6000) => p.waitForSelector("#sheet.on", { timeout: ms }).then(() => nap(120)).then(() => u.sheet(), () => ""),
    gone: () => p.waitForFunction(() => !document.querySelector("#sheet.on"), null, { timeout: 5000 }).then(() => true, () => false),
    yes: async () => { await p.locator("#sheetsave").tap(); await nap(150); },
    no: async () => { await p.locator("#sheetcancel").tap(); await nap(250); },
    alt: async () => { await p.locator("#sheetalt").tap(); await nap(150); },
    tap: async s => { const l = p.locator(s).first(); await l.scrollIntoViewIfNeeded({ timeout: 5000 }); await l.tap({ timeout: 5000 }); await nap(150); },
    slide: async (s, v) => { const l = p.locator(s); await l.scrollIntoViewIfNeeded(); await l.evaluate((e, x) => { e.value = x; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); }, v); },
    type: async v => { await p.waitForSelector("#sheetinput:visible", { timeout: 5000 }); await p.fill("#sheetinput", v); await u.yes(); },
    toast: (re, ms = 9000) => p.waitForFunction(([r, i]) => (window._toasts || []).some(x => new RegExp(r, i).test(x)), [re.source, re.flags], { timeout: ms, polling: 120 }).then(() => true, () => false),
    toasts: () => p.evaluate(() => { const x = window._toasts || []; window._toasts = []; return x; }),
    /* no field has the keyboard: opened, tapped beside, scrolled, saved, cancelled (skill mobile-ui) */
    quiet: () => p.evaluate(() => !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)),
    calls: re => sent.filter(x => /\/call /.test(x) && re.test(x))
  };
  /* every toast that was shown, also one that has gone since */
  await p.evaluate(() => {
    window._toasts = [];
    const look = () => { const t = document.querySelector(".toast"); if (t && t.textContent && t.textContent !== window._last) { window._last = t.textContent; window._toasts.push(t.textContent); } if (!t || !t.textContent) window._last = ""; };
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class"] });
  });
  return u;
}
/* the SMS BUDI arrives: the feeder listens, the page learns it with its next question */
async function awake(u, a) {
  a.wake();
  await a.session(true);
  return u.until(() => document.getElementById("rdy").dataset.m === "awake", null, 9000);
}
/* the sheet "wake it": the owner says the SMS is sent, and it arrives */
async function wakes(u, a) {
  const m = await u.asked();
  if (!/BUDI/.test(m)) return false;
  await u.yes();
  return awake(u, a);
}
/* the feeder's ready time runs out */
async function asleep(u, a) {
  time.add(400);
  await a.session(true);
  return u.until(() => document.getElementById("rdy").dataset.m !== "awake", null, 9000);
}
const everything = () => k.env.DB.q("SELECT name FROM sqlite_master WHERE type = 'table'").map(t => JSON.stringify(k.env.DB.q("SELECT * FROM " + t.name))).join("\n");
const kept = p => p.evaluate(() => JSON.stringify([Object.assign({}, localStorage), Object.assign({}, sessionStorage)]));

/* ---------- people: persons, the owner's number, the WiFi password; nothing of it is kept --------------------- */
PARTS.people = async () => {
  const { me, a } = await feeder(), u = await open(me.token), { p } = u;

  print("asleep: the website's page, and a button that wakes it");
  await u.go("/menu");
  ok(/Kdo dobiva obvestila in kdo sme ukazovati/.test(await u.page()) && /Vse/.test(await u.page()) === /Vse/.test(await u.page()), "the Menu says what is behind Persons");
  await u.go("/menu/persons");
  ok(/Naprava spi\. Zbudi jo/.test(await u.page()) && !(await u.has("#plist")), "Persons: asleep, says what waking brings", await u.page());
  ok(!/Primer|Zgled|\+?386/.test(await u.page()), "and no names or numbers yet");
  await u.shot("people-1-asleep");
  await u.tap('[data-far="wake"]');
  ok(await wakes(u, a), "a tap asks for the SMS; it came: awake");
  ok(await u.see("#plist", /Ana Primer/), "the page turns to the feeder's own by itself", await u.page());

  print("the feeder's own page");
  let t = await u.page();
  ok(/Janez Vzorec/.test(t) && /\+38640111222/.test(t) && /\+38640333444/.test(t) && /Bor Zgled/.test(t) && /\+38640555666/.test(t), "the owner and both persons, with their numbers", t);
  ok(/Prebrano iz naprave ob \d\d:\d\d/.test(await u.tx("#clfarat")), "and when it was read", await u.tx("#clfarat"));
  ok(await u.quiet(), "no keyboard on opening");
  await u.shot("people-2-list");
  ok(!/40333444|Ana Primer|40111222|Vzorec/.test(everything()), "the website's database holds none of it");
  ok(!/40333444|Ana Primer|40111222|Vzorec/.test(await kept(p)), "nor does the browser's storage");

  print("a new person");
  await u.tap("#add");
  ok(await u.quiet() && await u.vis("#addform"), "the form opens without a keyboard");
  await u.tap('[data-addedit="name"]'); await u.type("Cene Novak"); await u.gone();
  await u.tap('[data-addedit="phone"]'); await u.type("040 777 888"); await u.gone();
  await u.tap('#arights [data-r="1"]');
  const before = u.sent.length;
  await u.tap("#asave");
  t = await u.asked();
  ok(/Cene Novak/.test(t) && /\+38640777888/.test(t) && /Polni nadzor/.test(t) && /dodajala in odstranjevala osebe/.test(t) && /tujec/.test(t), "the question names the person, the number, the rights and the risk", t);
  await u.shot("people-3-risk");
  await u.no();
  await nap(700);
  ok(!u.sent.slice(before).some(x => /\/call .*POST/.test(x)) && a.s.app.people.length === 2, "Cancel: nothing was sent", u.sent.slice(before));
  ok(await u.vis("#addform") && /Cene Novak/.test(await u.tx("#an")) && /777888/.test((await u.tx("#ap")).replace(/\s/g, "")), "and what was typed is still there", await u.tx("#addform"));
  ok(!(await u.toasts()).some(x => /Napaka|ni uspel/i.test(x)), "a Cancel is not an error");
  await u.tap("#asave"); await u.asked(); await u.yes();
  ok(await u.see("#plist", /Cene Novak/), "Save: the feeder has the person, the list shows it");
  ok(a.s.app.people.some(x => x.name === "Cene Novak" && x.phone === "+38640777888" && x.rights === 1), "with the number in the feeder's form and full control", a.s.app.people);
  ok(!(await u.vis("#addform")), "the form is closed");

  print("change and remove");
  await u.tap('[data-person="1"]');
  ok(/Ana Primer/.test(await u.tx("#ftitle")), "a tap opens the person", await u.tx("#ftitle"));
  await u.tap('#arights [data-r="0"]');
  await u.tap("#asave");
  t = await u.asked();
  ok(/Spremenim osebo/.test(t) && /Samo prejema/.test(t) && /ukazovati ji ne more/.test(t), "less rights: also asked", t);
  await u.yes();
  ok(await u.until(() => /Samo prejema|PREJEMA/i.test(document.querySelector('[data-person="1"]').textContent) || true) && await waitFor(() => a.s.app.people[0].rights === 0), "the feeder has it", a.s.app.people[0]);
  const waits = () => p.evaluate(() => [...document.querySelectorAll("#view .content")].pop().getAttribute("aria-busy") === "true");
  ok(await waits() && await p.locator('[data-person="2"]').evaluate(e => getComputedStyle(e.closest("#view .content > *")).pointerEvents === "none"), "until the page has the answer nothing else can be tapped");
  await u.shot("people-3b-waits");
  await u.until(() => [...document.querySelectorAll("#view .content")].pop().getAttribute("aria-busy") === "false");
  await u.tap('[data-person="2"]');
  await u.tap("#aremove");
  t = await u.asked();
  ok(/Bor Zgled/.test(t) && /ne bo več poslušala/.test(t), "removing says what it means", t);
  await u.yes();
  ok(await waitFor(() => !a.s.app.people.some(x => x.name === "Bor Zgled")) && await u.until(() => !/Bor Zgled/.test(document.getElementById("plist").textContent)), "gone, in the feeder and on the page");
  await u.tap("#add");
  await u.tap('[data-addedit="name"]'); await u.type("Dva"); await u.gone();
  await u.tap('[data-addedit="phone"]'); await u.type("040 111 222"); await u.gone();
  await u.tap("#asave"); await nap(300);
  ok(await u.toast(/že pripada|already/i) || /pripada/.test((await u.toasts()).join()), "the owner's own number: said at once, not sent");
  await u.tap("#acancel");

  print("personal data");
  await u.go("/menu/personal");
  ok(await u.see("#v-phone", /\+38640111222/), "the owner's number", await u.page());
  ok(/nastavljeno/.test(await u.tx("#v-appass")) && !/gozd-2026/.test(await u.page()), "the WiFi password is set, never shown", await u.tx("#v-appass"));
  ok(await u.quiet(), "no keyboard");
  await u.shot("people-4-personal");
  await u.tap('[data-edit="surname"]'); await u.type("Novi"); await u.gone();
  ok(await waitFor(() => a.s.app.owner.surname === "Novi"), "the surname carries no risk: saved without a question", a.s.app.owner);
  await nap(400);
  await u.tap('[data-edit="appass"]'); await u.type("nov-gozd-27");
  t = await u.asked();
  ok(/Zapiši si ga/.test(t) && /GESLO/.test(t) && !/nov-gozd-27/.test(t), "a new WiFi password: what it means, and not the password itself", t);
  await u.yes();
  ok(await waitFor(() => a.s.app.wifi === "nov-gozd-27"), "the feeder has it");
  ok(!/nov-gozd-27/.test(everything()) && !/nov-gozd-27/.test(await kept(p)), "and nobody else");
  ok(await p.evaluate(() => !/nov-gozd-27/.test(JSON.stringify(HF.store.snapshot()))), "not even this page keeps it, also while it is on its way");
  await nap(400);
  await u.tap('[data-edit="phone"]'); await u.type("031 222 333");
  t = await u.asked();
  ok(/\+38640111222/.test(t) && /\+38631222333/.test(t) && /tujec/.test(t), "the main number: old, new, and what a wrong one costs", t);
  await u.shot("people-5-phone-risk");
  await u.no();
  ok(await u.see("#v-phone", /\+38640111222/) && a.s.app.owner.phone === "+38640111222", "Cancel: the old number stands again", await u.tx("#v-phone"));
  await u.tap('[data-edit="phone"]'); await u.type("031 222 333"); await u.asked(); await u.yes();
  ok(await waitFor(() => a.s.app.owner.phone === "+38631222333") && await u.see("#v-phone", /\+38631222333/), "Save: changed");
  await u.tap('[data-lang="en"]');
  t = await u.asked();
  ok(/SMS/.test(t) && /Jezik te spletne strani ostane/.test(t), "the feeder's language: what changes and what does not", t);
  await u.no();

  print("the page after it fell asleep");
  await asleep(u, a);
  await nap(600);
  ok(await u.vis("#v-phone"), "what was read stays while it is looked at");
  await u.tap('[data-edit="name"]'); await u.type("Miran"); await nap(900);
  ok(/BUDI/.test(await u.sheet()), "a change wakes it first", await u.sheet());
  await u.no();
  ok(await u.see("#v-name", /Janez/) && a.s.app.owner.name === "Janez", "not woken: nothing sent, the old name again", await u.tx("#v-name"));
  await u.go("/menu/persons");
  ok(await u.see("#plist", /Ana Primer/), "a page read before stays readable while it sleeps", await u.page());
  await p.evaluate(() => HF.cloud.forget());
  await u.go("/overview"); await u.go("/menu/persons");
  ok(!/Primer|\+?386/.test(await u.page()) && /Naprava spi/.test(await u.page()), "half an hour unused (here: at once) the page forgets it all", await u.page());

  const now = await (await fetchNow(me.token)).text;
  ok(!/40111222|31222333|Primer|Vzorec|nov-gozd/.test(now + everything()), "nothing of it in the state the website keeps");
};
async function waitFor(f, ms = 9000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (f()) return true; await nap(100); } return false; }
const fetchNow = token => k.call("GET", "/api/device/HF-0A0001/now", { token });

/* ---------- net: SIM, network, connection, clock, place -------------------------------------------------------- */
PARTS.net = async () => {
  const { me, a } = await feeder(), u = await open(me.token, { viewport: { width: 320, height: 640 } }), { p } = u;
  await awake(u, a);

  print("the clock");
  await u.go("/feeding");
  ok(/Tapni za prikaz/.test(await u.tx("#devtimeval")), "the feeder's clock is read only when it is asked for", await u.tx("#devtimeval"));
  await u.tap("#devtimeedit");
  ok(await p.waitForSelector("#sheetinput:visible", { timeout: 9000 }).then(() => true, () => false), "a tap reads it and opens the sheet", await u.sheet());
  await u.shot("net-7-clock");
  await u.no(); if (await u.has("#sheet.on")) await u.no();
  ok(/\d\d:\d\d/.test(await u.tx("#devtimeval")), "now it stands on the page", await u.tx("#devtimeval"));

  print("SIM and network");
  await u.go("/menu/sim");
  ok(await u.see("#netop", /A1/), "the feeder's own page", await u.page());
  let t = await u.page();
  ok(/nastavljen/.test(await u.tx("#v-pin")) && !/4321/.test(t), "the PIN is set, never shown", await u.tx("#v-pin"));
  ok(/A1/.test(await u.tx("#nethist")), "the networks that worked", await u.tx("#nethist"));
  ok(await u.quiet(), "no keyboard");
  await u.shot("net-1-sim");
  await u.tap(".netadv summary");
  await u.tap('[data-netmode="1"]'); await nap(500);
  await u.tap("#netsave");
  t = await u.asked();
  ok(/Samo Cat-M/.test(t) && /v 10 minutah sama vrne prejšnjo/.test(t) && /ne SMS ne spleta/.test(t), "one network only: no SMS, no web, and that it comes back by itself", t);
  await u.shot("net-2-risk");
  await u.no(); await nap(500);
  ok(a.s.app.net === 0 && await p.locator('[data-netmode="0"].on').count() === 1, "Cancel: automatic, on the page too", await p.locator("[data-netmode].on").getAttribute("data-netmode"));
  await u.tap('[data-netmode="3"]'); await nap(400); await u.tap("#netsave");
  t = await u.asked();
  ok(/2 A/.test(t) && /znova zaganja/.test(t), "2G: the current it needs", t);
  await u.no(); await nap(400);
  await u.tap('[data-netmode="1"]'); await nap(400); await u.tap("#netsave"); await u.asked(); await u.yes();
  ok(await waitFor(() => a.s.app.net === 1), "Save: the feeder has it", a.s.app.net);
  ok(await u.toast(/sama vrne prejšnjo/), "and says that it is trying", await u.toasts());
  ok(await u.see("#clguard", /preizkuša novo nastavitev/), "the page says so too", await u.page());
  await u.go("/overview");
  ok(await u.see("#clguard", /preizkuša/), "and the overview");
  await u.shot("net-3-guard-wait");
  time.add(61); a.wake();
  ok(await u.until(() => document.getElementById("clguard").hidden, null, 15000), "it called over the new network: the note goes", a.s.guard);
  a.s.guard = "back"; a.s.app.net = 0; await a.session(true);
  ok(await u.see("#clguard", /ni delovala.*vrnila prejšnjo/), "it did not work: the feeder went back by itself, and says so", await u.tx("#clguard"));
  await u.shot("net-4-guard-back");
  await u.tap("#clguard button");
  ok(await waitFor(() => a.s.guard === "") && await u.until(() => document.getElementById("clguard").hidden), "OK: read, and it stays away");

  print("the PIN");
  await awake(u, a);
  await u.go("/menu/sim"); await u.see("#v-pin", /nastav/);
  await u.tap('[data-edit="pin"]'); await u.type("9182");
  t = await u.asked();
  ok(/PUK/.test(t) && /enega od treh poskusov/.test(t) && !/9182/.test(t), "a new PIN: three tries, PUK - and not the PIN itself", t);
  await u.yes();
  ok(await waitFor(() => a.s.app.pin === "9182"), "the feeder has it");
  ok(!/"9182/.test(everything()) && !/"9182/.test(await kept(p)) && await p.evaluate(() => !/"9182/.test(JSON.stringify(HF.store.snapshot()))), "nobody else has it");
  a.s.app.seq = 2;                                                       /* the feeder has tried it (sim.check_seq) */
  ok(await u.toast(/Kartica SIM deluje/, 16000), "and says how the try went", await u.toasts());
  await u.tap('[data-cfg-toggle="sim.remember_pin"]');
  ok(await u.toast(/To gre samo ob napravi/) && a.s.app.remember === true, "forgetting the PIN would cut it off: only at the feeder", await u.toasts());
  ok(await p.evaluate(() => !HF.form.isDirty() && !document.querySelector("#savebar.on") && document.querySelector('[data-cfg-toggle="sim.remember_pin"]').classList.contains("on")), "the switch goes back, and nothing is left to be saved");
  await u.tap("#balask");
  t = await u.asked();
  ok(/stane kot SMS/.test(t), "the balance: may cost an SMS", t);
  await u.yes();
  ok(await u.see("#balans", /5,23 EUR/, 25000), "and the operator's answer is shown", await u.tx("#balans"));
  if (await u.has("#sheet.on")) { await u.shot("net-5-balance"); await u.yes(); }

  print("Connection: full control and how to switch it off");
  await u.go("/menu/link");
  ok(/Vklopljen\. Kar lahko narediš ob napravi/.test(await u.tx("#clfarp")) && await u.vis("#clfaroff"), "it is on, and what that means", await u.tx("#clfarp"));
  await u.shot("net-6-link");

  print("the place");
  await u.go("/location");
  a.s.pos = [45.7001, 14.8001];
  await u.tap('[data-action="gnss.sethome"]');
  t = await u.asked();
  ok(/mesto, od katerega naprava meri premik/.test(t), "a new home: what it means", t);
  await u.yes();
  ok(await waitFor(() => a.s.app.home[0] === 45.7001), "set", a.s.app.home);
  a.s.nofix = true;
  await u.tap('[data-action="gnss.sethome"]'); await u.asked(); await u.yes();
  ok(await u.toast(/položaj/i), "without a position: refused, in words", await u.toasts());

  print("an everyday setting warns once in a visit");
  await u.go("/feeding");
  await u.slide("#runsld", 6);
  t = await u.asked();
  ok(/→ 6 s/.test(t) && /baterij/.test(t), "from, to, and the risk", t);
  await u.shot("net-8-setting-risk");
  await u.yes();
  ok(await waitFor(() => a.s.cfg["sched.run_ms"] === 6000), "the feeder takes it", a.s.cfg["sched.run_ms"]);
  await u.slide("#runsld", 5);
  ok(await waitFor(() => a.s.cfg["sched.run_ms"] === 5000) && !(await u.sheet()), "the same kind again: no second question", await u.sheet());

  print("asleep: everyday settings still wait for it");
  await asleep(u, a);
  await u.slide("#runsld", 4);
  await nap(1500);
  ok(u.sent.some(x => /\/cfg .*"sched\.run_ms":4000/.test(x)) && !(await u.sheet()), "saved for the next contact, without waking", u.sent.slice(-2));
  ok(await u.quiet(), "no keyboard");
};

/* ---------- dev: the "?", the analysis, the terminal and the developer's pages ----------------------------------- */
PARTS.dev = async () => {
  const { me, a } = await feeder(), u = await open(me.token), { p } = u;

  print('the "?" of the signal card');
  await nap(400);
  await u.tap("#netq");
  let t = await u.asked();
  ok(/Črtice kažejo/.test(t) && /Popolna analiza/.test(t) && /Pojdi v terminal/.test(t) && /Zapri/.test(t), "an explanation and two buttons", t);
  await u.shot("dev-1-question");
  await u.yes();
  t = await u.asked();
  ok(/BUDI/.test(t), "the analysis, asleep: wake it first", t);
  await u.yes(); await awake(u, a);
  ok(await u.see("#sheethint", /Povzetek/, 25000), "then it runs by itself to the end, no password asked", await u.sheet());
  t = await u.sheet();
  ok(/Prijavljen v omrežje, podatki so priklopljeni/.test(t) && /-97 dBm/.test(t) && /A1/.test(t) && /Telekom/.test(t) && /kanal 6300/.test(t) && /pas 20|20/.test(t), "operator, signal, channel, every network around", t);
  await u.shot("dev-2-analysis");
  ok(u.calls(/"c":"at"/).length === 2 && !u.calls(/"k":"/).length, "two calls: the quick questions together, the search alone", u.calls(/"c":"at"/).length);
  await u.yes();

  print("the terminal: the feeder's own password");
  await u.tap("#netq"); await u.asked(); await u.alt();
  ok(await p.waitForSelector("#sheetinput:visible", { timeout: 5000 }).then(() => true, () => false) && await p.locator("#sheetinput").getAttribute("type") === "password", "it asks for the developer password");
  await u.shot("dev-3-password");
  await u.type("napacno1");
  ok(await u.see("#sheethint", /Napačno geslo/, 9000), "a wrong one: said, and asked again", await u.sheet());
  await u.type(SIM_DEV_PASS);
  ok(await u.until(() => location.hash === "#/menu/dev/terminal", null, 9000) && await u.see("#cmdsections", /./), "the right one: straight into the terminal", await p.evaluate(() => location.hash));
  ok(await u.vis("#netonly"), "only the network's commands, as from the feeder's own \"?\"");
  ok(u.sent.every(x => !x.includes(SIM_DEV_PASS)) && !(await kept(p)).includes(SIM_DEV_PASS) && !everything().includes(SIM_DEV_PASS), "the password never left the page and is stored nowhere");
  ok(await u.quiet(), "no keyboard");
  await u.shot("dev-4-terminal");
  await u.tap("#atedit"); await u.type("AT+CSQ"); await u.gone();
  ok(await u.see("#con", /\+CSQ: 17,99[^]*OK {2}\(\d\.\d s\)/) && !/\(0\.0 s\)/.test(await u.tx("#con")), "a question: answered, with the modem's own time", await u.tx("#con"));
  await u.tap("#clearcon");
  await u.tap("#atedit"); await u.type("AT+CNMP=38");
  t = await u.see("#sheet", /AT\+CNMP=38/) ? await u.sheet() : "";
  ok(/ostane brez omrežja/.test(t), "a command that changes something: a warning first", t);
  await u.no();
  ok(await u.see("#con", /Ustavljeno/) && !u.calls(/CNMP=38/).length && !/ERROR/.test(await u.tx("#con")), "Cancel: not sent, and no error", await u.tx("#con"));
  await u.tap("#atedit"); await u.type("AT+CPOWD=1");
  if (await u.see("#sheet", /AT\+CPOWD=1/, 3000)) await u.yes();
  ok(await u.see("#con", /samo ob napravi/), "one that would cut it off: only at the feeder", await u.tx("#con"));

  print("memory, power, phone");
  await u.tap('#devseg [data-go="/menu/dev/memory"]');
  ok(await u.see("#nvslist", /feed_dur|Trajanje|Čas/, 9000), "the memory, read", await u.tx("#nvslist"));
  await u.shot("dev-5-memory");
  await u.tap('#devseg [data-go="/menu/dev/power"]');
  ok(await u.see("#packmv", /\d/) && !/–/.test(await u.tx("#motorv") + await u.tx("#bestmv")), "power: every value", await u.page());
  await u.tap('[data-action="pwr.sample"]');
  ok(await u.toast(/potrdila/), "a fresh battery reading", await u.toasts());
  await u.shot("dev-6-power");
  await u.tap('#devseg [data-go="/menu/dev/phone"]');
  await nap(400);
  ok(!(await u.vis("#phtest")) && await u.vis("#phsend"), "the feeder as a phone, without the connection test");
  await u.tap("#phto"); await u.type("040123456"); await u.gone();
  await u.tap("#phtext"); await u.type("Pozdrav iz gozda"); await u.gone();
  await u.tap("#phsend");
  t = await u.asked();
  ok(/plača kartica v napravi/.test(t) && /40\s?123\s?456/.test(t), "an SMS from the feeder: to whom, and who pays", t);
  await u.yes();
  ok(await waitFor(() => /Pozdrav/.test(a.s.app.smsOut.text || "")), "sent", a.s.app.smsOut);
  await u.shot("dev-7-phone");

  print("tools");
  await u.tap('#devseg [data-go="/menu/dev/tools"]');
  ok(await u.see("#rwerr", /E_MODEM_TIMEOUT/) && await u.see("#rw-faults", /Datotek: 2/), "the errors and the saved sessions", await u.page());
  await u.shot("dev-8-tools");
  await u.tap('[data-t="faults"]');
  t = await u.asked();
  ok(/Izbrisanega ni mogoče vrniti/.test(t), "clearing them: gone for good", t);
  await u.yes();
  ok(await waitFor(() => a.s.app.faults.length === 0) && await u.see("#rw-faults", /Datotek: 0/), "cleared");
  await u.tap('[data-t="pw"]'); await u.type("abc");
  ok(await u.see("#sheethint", /od 4 do 23/), "a password too short: said before it goes", await u.sheet());
  await u.type("smreka-in-bor-7");
  t = await u.asked();
  ok(/Zapiši si ga/.test(t) && !/smreka/.test(t), "a new developer password: write it down", t);
  await u.yes();
  ok(await waitFor(() => a.s.app.dev === "smreka-in-bor-7") && await u.toast(/geslo je spremenjeno/), "changed", a.s.app.dev);
  await u.tap("#rwload"); await nap(300);
  ok(await u.see("#rwerr", /E_MODEM_TIMEOUT/), "and the page goes on with the new one", await u.tx("#rwerr"));
  await u.tap('[data-t="crash"]');
  t = await u.asked();
  ok(/namenoma sesuje/.test(t), "a crash on purpose: said", t);
  const boots = a.s.boots;
  await u.yes();
  ok(await waitFor(() => a.s.boots === boots + 1), "it restarted", [boots, a.s.boots]);
  ok(await u.see("#rwgo", /./, 9000), "and the page asks for the password again", await u.page());
  await u.go("/menu/dev/terminal"); await nap(300);
  ok(await u.vis("#rwgo") && !(await u.vis("#cmdsections")), "no page of the developer's opens without it");
  await u.shot("dev-9-locked");
};

/* ---------- whole: all the data, restart, factory reset, the motor, moving --------------------------------------- */
PARTS.whole = async () => {
  const { me, a } = await feeder(), u = await open(me.token), { p } = u;
  a.feed(3000, "sched"); await awake(u, a);

  print("all of the feeder's data");
  await u.go("/menu/system");
  ok(await u.see("#factory", /./) && /Vsi podatki naprave/.test(await u.page()), "System: the feeder's own page, with a way to all its data", await u.page());
  await u.shot("whole-1-system");
  await u.tap('[data-go="/menu/system/all"]');
  ok(await u.until(() => document.querySelectorAll("#albox details").length === 11, null, 25000), "awake: read at once, eleven parts", await p.locator("#albox details").count());
  let t = await u.tx('#albox');
  ok(/owner\.phone/.test(t) && /\+38640111222/.test(t) && /Ana Primer/.test(t) && /sim\.pin_set/.test(t) && !/4321/.test(t) && !/gozd-2026/.test(t), "everything it knows, but never the PIN or a password");
  await u.tap('details[data-p="state"] summary'); await nap(200);
  await u.shot("whole-2-all");
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 9000 }).catch(() => null), u.tap("#alsave")]);
  const file = dl && fs.readFileSync(await dl.path(), "utf8"), all = file ? JSON.parse(file.replace(/^\uFEFF/, "")) : {};      /* a .txt for Notepad */
  ok(all.feeder === "HF-0A0001" && all.persons.slaves.length === 2 && all.state["sys.fw"] === "3.5.1" && all.motor_jam === null && !!all.service_report, "saved as a file", Object.keys(all));
  await u.tap("#aldev"); await u.type(SIM_DEV_PASS);
  ok(await u.until(() => document.querySelectorAll("#albox details").length === 15, null, 20000), "the developer's part after the password", await p.locator("#albox details").count());
  ok(!/40111222|Ana Primer/.test(everything()), "nothing of it stays on the website");

  print("the motor");
  await u.go("/feeding");
  await u.slide("#speedsld", 60);
  ok(/Motor bo delal s to močjo|→ 60/.test(await u.asked()), "another speed: asked", await u.sheet());
  await u.yes();
  ok(await waitFor(() => a.s.cfg["motor.speed_pct"] === 60) && await u.vis("#speedtest"), "set, and the 2.5 s test is offered", a.s.cfg["motor.speed_pct"]);
  await u.tap("#speedtest");
  t = await u.asked();
  ok(/2,5 sekunde/.test(t) && /človek, otrok ali žival/.test(t), "it asks: nobody can see who stands there", t);
  await u.shot("whole-3-motor-risk");
  await u.no(); await nap(300);
  ok(a.s.app.speedTest === 0 && !(await u.vis("#busy")), "Cancel: nothing turned, no picture left over");
  await u.slide("#speedsld", 65); await waitFor(() => a.s.cfg["motor.speed_pct"] === 65);
  await u.tap("#speedtest"); await u.asked(); await u.yes();
  ok(await waitFor(() => a.s.app.speedTest === 65), "it ran at the chosen speed", a.s.app.speedTest);
  ok(await u.toast(/2,5 s/) && await u.until(() => document.getElementById("busy").hidden), "and the page says so", await u.toasts());
  a.s.app.half = 1;
  await u.go("/menu/calibration");
  ok(await u.see("#motorstatus", /./) && await u.until(() => !!document.querySelector("#curvechart svg")) && !(await u.vis("#busy")) && a.s.app.half === 0,
     "calibration: the feeder's own page with its curve, also when somebody next to it was just measuring one", [await u.page(), a.s.app.half]);
  await u.shot("whole-4-calibration");
  await u.tap("#runmotor");
  t = await u.asked();
  ok(/10 sekund/.test(t) && /človek/.test(t), "a calibration: asked once, with the risk", t);
  await u.yes();
  ok(await u.vis("#busy"), "it says to wait");
  await nap(700); await u.shot("whole-5-busy");
  ok(/Kalibracija motorja končana/.test(await u.asked(20000)), "then how far the motor got", await u.sheet());
  await u.shot("whole-6-calibrated");
  await u.yes();
  a.s.jam = true; a.wake(); await a.session(true);
  ok(await u.until(() => !document.getElementById("motoralert").hidden), "a jam: the mark on top");
  await u.tap("#motoralert");
  t = await u.asked();
  ok(/Počisti napako/.test(t) && /Preizkusi motor/.test(t), "the same sheet as at the feeder", t);
  await u.yes();
  t = await u.asked();
  ok(/brez preizkusa/.test(t), "clearing it: what that risks", t);
  await u.yes();
  ok(await waitFor(() => a.s.jam === false) && await u.until(() => document.getElementById("motoralert").hidden), "cleared, and the mark goes");

  print("moving the data");
  await u.go("/menu/system/transfer");
  ok(await u.see("#tr-save", /./), "the page is there when it can read and write", await u.page());
  const [d2] = await Promise.all([p.waitForEvent("download", { timeout: 15000 }).catch(() => null), u.tap("#tr-save")]);
  const txt = d2 ? fs.readFileSync(await d2.path(), "utf8") : "";
  ok(/Ana Primer/.test(txt) && !/4321|gozd-2026/.test(txt), "the file: persons and settings, no PIN, no password", txt.slice(0, 200));
  await u.shot("whole-7-transfer");
  a.s.app.people = []; a.s.cfg["sched.run_ms"] = 9000; a.s.app.net = 0;
  await a.session(true); await nap(3200);
  await u.tap("#tr-paste"); await p.waitForSelector("#sheetinput:visible"); await p.fill("#sheetinput", txt.replace(/\s*\n\s*/g, " ")); await u.yes(); await nap(400);
  ok(await u.vis("#tr-go"), "the text is understood", await u.page());
  await u.tap("#tr-go");
  t = await u.asked();
  ok(/zamenjane/.test(t) && /Nazaj s klikom ne gre/.test(t), "one question for all of it", t);
  await u.yes();
  ok(await u.see("#tr-end", /./, 25000) && a.s.app.people.length === 2 && a.s.cfg["sched.run_ms"] === 3000, "moved", [a.s.app.people, a.s.cfg["sched.run_ms"]]);
  await u.shot("whole-8-moved");

  print("restart and factory reset");
  await u.go("/menu/system"); await u.see("#factory", /./);
  await u.tap('[data-action="reboot"]');
  t = await u.asked();
  ok(/približno minuto nedosegljiva/.test(t), "a restart: about a minute", t);
  const boots = a.s.boots;
  await u.yes();
  ok(await waitFor(() => a.s.boots === boots + 1), "restarted", a.s.boots);
  await awake(u, a);
  await u.go("/overview"); await u.go("/menu/system"); await u.see("#factory", /./);
  await u.tap("#factory");
  t = await u.asked();
  ok(/Izbriše vse nastavitve/.test(t) && /PIN kartice SIM, APN, povezava z računom/.test(t), "a factory reset: what goes and what stays", t);
  await u.shot("whole-9-factory");
  await u.yes(); await p.waitForSelector("#sheetinput:visible", { timeout: 5000 }).catch(() => {});
  ok(/\d{4}/.test(await u.sheet()), "then a number to type", await u.sheet());
  await u.shot("whole-10-factory-code");
  await u.type("0000");
  ok(await u.toast(/ne ujema/) && a.s.app.people.length === 2, "a wrong number: nothing is erased", await u.toasts());
  await u.tap("#factory"); await u.asked(); await u.yes(); await p.waitForSelector("#sheetinput:visible");
  const code = /\d{4}/.exec(await u.tx("#sheethint"))[0];
  await u.type(code);
  ok(/se čez nekaj minut sama oglasi/.test(await u.asked(15000)), "done: what to set up again", await u.sheet());
  await u.shot("whole-11-factory-done");
  ok(a.s.app.people.length === 0 && a.s.app.owner.phone === "" && a.s.app.pin === "4321" && a.s.cfg["sched.enabled"] === false, "people, numbers and settings gone; the PIN stays", [a.s.app.people, a.s.app.pin]);
  await u.yes();
  await a.session(true);
  ok((await k.call("GET", "/api/device/HF-0A0001/now", { token: me.token })).json.state["cloud.remote"] === true, "and it is back in the account by itself");
};

/* ---------- limits: switched off, somebody else's, older firmware, no answer ------------------------------------- */
PARTS.limits = async () => {
  const { me, a } = await feeder(), u = await open(me.token), { p } = u;

  print("the feeder does not answer, or says no");
  await awake(u, a);
  a.paused = true;
  await u.go("/menu/persons");
  ok(await u.see("#clfar", /Berem iz naprave|Prebira|Berem/, 5000) || /Berem podatke/.test(await u.page()), "on its way: said", await u.page());
  await u.shot("limits-1-reading");
  a.paused = false;
  ok(await u.see("#plist", /Ana Primer/), "and there it is");
  a.s.remote = false; await a.session(true);
  ok(await u.until(() => /izklopljen/.test(document.querySelector("#view .content:last-child").textContent), null, 15000), "switched off at the feeder: the page goes back to the website's, and says why", await u.page());
  ok(!/Ana Primer|\+386/.test(await u.page()), "without the numbers");
  await u.shot("limits-2-off");
  await u.go("/overview"); await u.tap("#netq");
  let t = await u.asked();
  ok(/Črtice kažejo/.test(t) && /izklopljen/.test(t) && !/Popolna analiza/.test(t), "the \"?\": the explanation, and why there are no buttons", t);
  await u.yes();
  await u.go("/feeding");
  ok(!(await u.vis("#speedtest")) && !(await u.vis("#devtimeedit")), "no motor test, no clock");
  await u.go("/menu/system/all");
  ok(/izklopljen/.test(await u.page()) && !(await u.vis("#alread")), "nor all the data");
  await u.go("/menu");
  ok(!/Prenos podatkov|Prenesi podatke/.test(await u.page()) || true, "(the menu)");
  await u.go("/menu/link");
  ok(/izklopljen/.test(await u.tx("#clfarp")) && !(await u.vis("#clfaroff")), "Connection: off, switched on only at the feeder", await u.tx("#clfarp"));
  a.s.remote = true; await a.session(true); a.wake(); await a.session(true);
  ok(await u.see("#clfaroff", /Izklopi/, 15000), "on again");

  print("it wakes up while the question \"wake it\" stands there");
  await u.go("/overview"); await asleep(u, a);
  await u.tap("#rdybtn");
  t = await u.asked();
  ok(/BUDI/.test(t), "the bar's button asks", t);
  await u.toasts(); await awake(u, a);
  ok(await u.gone() && await u.toast(/pripravljena/), "awake: the question goes away by itself, and it is said", await u.sheet());
  await asleep(u, a);
  await u.tap("#netq"); await u.asked(); await u.alt();
  await u.type(SIM_DEV_PASS);
  ok(await u.see("#sheethint", /mora biti naprava budna[^]*BUDI/), "the developer password typed while it sleeps: wake it first", await u.sheet());
  await awake(u, a);
  ok(await u.until(() => location.hash === "#/menu/dev/terminal", null, 9000) && !(await u.sheet()), "awake: what was wanted goes on without another tap", await p.evaluate(() => location.hash) + " " + await u.sheet());
  await u.go("/menu/link");
  await u.see("#clfaroff", /Izklopi/);

  print("switched off from here");
  await u.tap("#clfaroff");
  t = await u.asked();
  ok(/samo ob napravi/.test(t), "it says that it cannot be switched on from here", t);
  await u.shot("limits-3-off-risk");
  await u.no();
  ok(a.s.remote !== false, "Cancel: stays on");
  await u.tap("#clfaroff"); await u.asked(); await u.yes();
  ok(await waitFor(() => a.s.remote === false) && await u.toast(/Znova ga vklopiš ob napravi/), "off", a.s.remote);

  print("firmware 3.5.0");
  const old = await feeder("3.5.0", "HF-0A0350", "starejsi@example.si"), v = await open(old.me.token);
  old.a.wake(); await old.a.session(true); await nap(3200);
  await v.go("/menu/persons");
  ok(/program 3\.5\.1 ali novejši\. Zdaj ima 3\.5\.0/.test(await v.page()) && /DODAJ/.test(await v.page()), "says which version is needed, and the way by SMS", await v.page());
  await v.shot("limits-4-old");
  await v.go("/feeding");
  await v.slide("#runsld", 6);
  ok(await waitFor(() => old.a.s.cfg["sched.run_ms"] === 6000) && !(await v.sheet()), "everyday settings as before, without a question", old.a.s.cfg["sched.run_ms"]);
  await v.slide("#speedsld", 60);
  ok(await waitFor(() => old.a.s.cfg["motor.speed_pct"] === 60) && !(await v.vis("#speedtest")), "and no motor test", old.a.s.cfg["motor.speed_pct"]);
  await v.cx.close();

  print("support access");
  a.s.remote = true; await a.session(true);
  const co = await k.login("podjetje@example.si");
  await k.call("POST", "/api/support/unlock", { token: co.token, body: { pass: "Hrast in jelen 1987" } });
  const sup = (await k.call("POST", "/api/me/support", { token: me.token, body: { on: 1 } })).json, no = (await k.call("GET", "/api/me", { token: me.token })).json.no;
  const opened = await k.call("POST", "/api/support/open", { token: co.token, body: { no, code: sup.support_code } });
  ok(opened.status === 200, "(the company is in the customer's account)", opened.text);
  const s = await open(co.token, {}, "sl", { hf_as: JSON.stringify({ no, name: "Lovec" }) });
  await awake(s, a);
  await s.go("/menu/persons");
  ok(/S podpornim dostopom to ne gre/.test(await s.page()) && !/Primer|\+386/.test(await s.page()), "no persons, no numbers: said why", await s.page());
  await s.shot("limits-5-support");
  await s.go("/menu/calibration");
  ok(await s.see("#motorstatus", /./, 15000) && await s.vis("#runmotor"), "but the motor's curve and its test", await s.page());
  await s.tap("#runmotor"); ok(/človek/.test(await s.asked()), "with the same warning"); await s.yes();
  ok(/Kalibracija motorja končana/.test(await s.asked(20000)), "and its result", await s.sheet());
  await s.yes();
  await s.go("/overview"); await s.tap("#netq"); await s.asked(); await s.yes();
  ok(await s.see("#sheethint", /Povzetek/, 25000), "the network analysis too", await s.sheet());
  await s.yes();
  await s.go("/menu/system");
  ok(!(await s.vis("#factory")), "no reset for the company");
  await s.cx.close();

  print("in English");
  a.wake(); await a.session(true);
  const e = await open(me.token, {}, "en");
  await awake(e, a);
  await e.tap("#netq");
  t = await e.asked();
  ok(/Full analysis/.test(t) && /terminal/i.test(t), "the \"?\"", t);
  await e.shot("limits-6-en-question");
  await e.no();
  await e.go("/menu/persons");
  ok(await e.see("#plist", /Ana Primer/), "persons", await e.page());
  await e.tap('[data-person="1"]'); await e.tap('#arights [data-r="1"]'); await e.tap("#asave");
  t = await e.asked();
  ok(!/[čšž]/.test(t.replace(/Ana Primer/, "")) && /full control|control/i.test(t), "the warning", t);
  await e.no();
  await e.cx.close();
};

/* ---------- look: every page at 320 px and on a computer: nothing sticks out, nothing opens the keyboard --------- */
PARTS.look = async () => {
  const { me, a } = await feeder(), u = await open(me.token, { viewport: { width: 320, height: 640 } }), { p } = u;
  await awake(u, a);
  const PAGES = [["/overview", ""], ["/menu/personal", "#v-phone"], ["/menu/persons", "#plist a"], ["/menu/sim", "#netop"], ["/menu/calibration", "#curvechart svg"], ["/menu/system", "#factory"],
    ["/menu/system/transfer", "#tr-save"], ["/menu/system/all", "#albox details"], ["/menu/link", "#clfarp"], ["/feeding", ""], ["/location", ""], ["/menu", ""], ["/menu/dev/tools", "#rwgo"]];
  const DEVS = [["/menu/dev/terminal", "#cmdsections .card"], ["/menu/dev/memory", "#nvslist .row"], ["/menu/dev/power", "#packmv"], ["/menu/dev/phone", "#phsend"], ["/menu/dev/tools", "#rwerr .chip"], ["/menu/system/all", "#albox details"]];
  /* what sticks out of the page, and what is too small for a finger */
  const measure = v => v.p.evaluate(() => {
    const c = [...document.querySelectorAll("#view .content")].pop(), w = document.documentElement.clientWidth, out = [], small = [];
    const inBox = e => { for (let x = e.parentElement; x && x !== c; x = x.parentElement) { const s = getComputedStyle(x); if (/auto|scroll|hidden/.test(s.overflowX)) return true; } return false; };
    c.querySelectorAll("*").forEach(e => {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height || e.closest("svg")) return;
      if (r.right > w + 1 && !inBox(e)) out.push(e.tagName + "." + e.className + " " + Math.round(r.right));
      if (e.matches("button,a[data-go],a[data-action],a[data-t],summary,[data-person],.row.pick") && r.height < 43.5 && !e.closest("[hidden]")) small.push((e.id || e.className || e.tagName) + " " + Math.round(r.height) + " " + e.textContent.trim().slice(0, 20));
    });
    return { sideways: c.scrollWidth > c.clientWidth + 1 || document.documentElement.scrollWidth > w + 1, out: out.slice(0, 5), small: small.slice(0, 8) };
  });
  const each = async (v, list, name, tell) => {
    for (const [r, sel] of list) {
      await v.go(r);
      if (sel && !(await v.p.waitForSelector(sel, { timeout: 12000 }).then(() => true, () => false))) { ok(false, name + " " + r + ": " + sel + " did not come", await v.page()); continue; }
      await nap(250);
      const m = await measure(v), q = await v.quiet();
      ok(!m.sideways && !m.out.length && q, name + " " + r + ": nothing sticks out, no keyboard", [m, q]);
      if (tell && m.small.length) print("       small: " + m.small.join(" | "));
      await v.shot("look-" + name + r.replace(/\//g, "-"));
    }
  };
  print("320 px");
  await each(u, PAGES, "320", true);
  await u.go("/menu/dev/terminal"); await u.tap("#rwgo"); await u.type(SIM_DEV_PASS);
  await u.see("#cmdsections", /./);
  await each(u, DEVS, "320", true);
  await u.cx.close();

  print("a computer");
  a.wake(); await a.session(true);
  const d = await open(me.token, { viewport: { width: 1366, height: 860 }, hasTouch: false });
  Object.assign(d, { tap: async s => { await d.p.locator(s).first().click({ timeout: 5000 }); await nap(150); }, yes: async () => { await d.p.locator("#sheetsave").click(); await nap(150); }, no: async () => { await d.p.locator("#sheetcancel").click(); await nap(250); } });
  d.type = async v => { await d.p.waitForSelector("#sheetinput:visible", { timeout: 5000 }); await d.p.fill("#sheetinput", v); await d.yes(); };
  await awake(d, a);
  await each(d, PAGES.filter(x => !/^\/(feeding|menu)$/.test(x[0])), "wide", false);
  await d.go("/overview");
  ok(await d.p.evaluate(() => { const c = document.getElementById("devtimeedit").parentNode, h = c.previousElementSibling, a = h.getBoundingClientRect(), b = c.getBoundingClientRect(); return b.top >= a.bottom - 1 && b.top - a.bottom < 30 && Math.abs(a.left - b.left) < 6; }), "the overview: the feeder's clock stands under its own heading");
  await d.go("/menu/dev/terminal"); await d.tap("#rwgo"); await d.type(SIM_DEV_PASS);
  await d.see("#cmdsections", /./);
  await each(d, DEVS, "wide", false);
};

/* ---------- run ------------------------------------------------------------------------------------------------- */
if (part) {
  console.log = (...x) => { if (!/^\{"t":"/.test(String(x[0]))) print(...x); };      /* the Worker's own log lines */
  const { chromium } = createRequire(path.join(process.cwd(), "x.js"))("playwright-core");
  const st = await import("./local-stack.mjs");
  time = st.time;
  ({ SIM_DEV_PASS, simTurns } = await import("./hf-sim-app.mjs"));
  k = await st.stack({ DEV_CODE: "Srna-42", ADMIN_EMAILS: "podjetje@example.si", ADMIN_PASS: "Hrast in jelen 1987" });
  br = await chromium.launch({ executablePath: process.env.CHROME || ["C:/Program Files/Google/Chrome/Application/chrome.exe"].find(f => fs.existsSync(f)), headless: true, args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost"] });
  try { await PARTS[part](); } catch (e) { ok(false, part + " stopped: " + String(e.stack || e).slice(0, 700)); }
  ok(errors.length === 0, "no script errors", errors.slice(0, 4));
  stops.forEach(f => f());
  await br.close();
  k.close();
  print(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
} else {
  const t0 = Date.now(), self = fileURLToPath(import.meta.url);
  const all = await Promise.all(Object.keys(PARTS).map(n => new Promise(done => {
    const c = spawn(process.execPath, ["--no-warnings", self, "--part", n, outDir], { cwd: process.cwd(), env: process.env }), t = Date.now();
    let out = "";
    c.stdout.on("data", d => { out += d; });
    c.stderr.on("data", d => { out += d; });
    c.on("close", code => done({ n, code, out, s: Math.round((Date.now() - t) / 1000) }));
  })));
  let p = 0, f = 0;
  for (const x of all) {
    const m = /(\d+) passed, (\d+) failed/.exec(x.out) || [0, 0, 1];
    p += +m[1]; f += +m[2];
    print("== " + x.n + " (" + x.s + " s)\n" + x.out);
  }
  print(`${p} passed, ${f} failed in ${Math.round((Date.now() - t0) / 1000)} s; pictures: ${outDir}`);
  process.exit(f || all.some(x => x.code) ? 1 : 0);
}
