/* ============================================================================
   manual-shots.js - screenshots of the real app for manual.html (Slike/manual/)

   Runs the interactive preview (app/demo-sl.html) in a phone-sized Chromium,
   walks to a screen, draws the numbered amber boxes the manual's captions
   refer to (① ② ...), and saves a 780 x 1688 WebP (390 x 844 @2x).

     cd miha-portfolio
     python3 -m http.server 8765 &          # the site, locally
     npm i playwright                       # once (in a scratch folder is fine)
     node tools/manual-shots.js             # all shots
     node tools/manual-shots.js 02-pregled  # only the ones named

   The update page (posodobitev.html) shows the same update screens in
   Slovene and English (the app exists in those two):
     HF_LANG=en HF_OUT=Slike/posodobitev/en node tools/manual-shots.js 12a-meni-posodobitev 12c-omrezja 12d-nova 12e-datoteka
     (and HF_LANG=sl HF_OUT=Slike/posodobitev/sl ...)

   Needs Python 3 with Pillow for the PNG -> WebP step. Set CHROMIUM to a
   Chromium binary when Playwright's own download is not available.
   Rebuild the preview first (tools/update-app-demo.sh) so the shots show the
   current app.
   ========================================================================= */
"use strict";
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const path = require("path");
const fs = require("fs");

const LANG = process.env.HF_LANG || "sl";
const BASE = process.env.HF_BASE || "http://localhost:8765/app/demo-" + LANG + ".html";
const OUT = process.env.HF_OUT || path.join(__dirname, "..", "Slike", "manual");
const ONLY = process.argv.slice(2);

/* Boxes: [selector or {sel, text}, number]. text = the element whose own text
   contains it (the innermost match), for rows that have no id. */
const SHOTS = [
  { name: "02-pregled", route: "/overview", wait: 2600,
    hl: [["#battcard", 1], ["#sigcard", 2], ["#feedcard", 3], ["#hero", 4], ["#feedbtn", 5]] },
  { name: "03-napolnil", route: "/overview", wait: 2600, hl: [[".fillbtn", 1]] },
  { name: "03b-napolnil-potrdi", route: "/overview", wait: 2600,
    act: async (p) => { await p.click(".fillbtn"); await p.waitForTimeout(700); } },
  { name: "04b-koliko", route: "/feeding", scrollTo: "#howcard",
    hl: [["#howcard .sldhead >> nth=0", 1], ["#howcard .sldhead >> nth=1", 2]] },
  { name: "05-meni", route: "/menu", hl: [['a[data-go="/menu/sim"]', 1]] },
  { name: "11-sistem", route: "/menu/system",
    hl: [['a[data-go="/menu/system/update"]', 1], [{ sel: ".row", text: "Samodejni portal" }, 2]],
    scrollTo: 'a[data-go="/menu/system/update"]' },
  /* D · Posodobitev programa - the step-by-step update in the app (V3 3.0.2) */
  { name: "12a-meni-posodobitev", route: "/menu",
    hl: [['a[data-go="/menu/system/update"]', 1]], scrollTo: 'a[data-go="/menu/system/update"]' },
  { name: "12b-nacin", route: "/menu/system/update",
    act: async (p) => { await p.click("#up-start"); await p.waitForTimeout(500); },
    hl: [["[data-way=home]", 1], ["[data-way=file]", 2]] },
  { name: "12c-omrezja", route: "/menu/system/update",
    act: async (p) => {
      await p.click("#up-start"); await p.click("[data-way=home]");
      await p.waitForSelector("#up-nets .up-net", { timeout: 8000 }); await p.waitForTimeout(400);
    },
    hl: [["#up-nets .up-net", 1]] },
  { name: "12d-nova", route: "/menu/system/update",
    act: async (p) => {
      await p.click("#up-start"); await p.click("[data-way=home]");
      await p.waitForSelector("#up-nets .up-net", { timeout: 8000 });
      await p.click("#up-nets .up-net >> nth=0"); await p.waitForTimeout(500);
      await p.keyboard.type("geslo1234");
      await p.getByRole("button", { name: /^(Poveži|Connect)$/ }).last().click();
      await p.waitForSelector("[data-step=w4a]:not([hidden])", { timeout: 8000 }); await p.waitForTimeout(400);
    },
    hl: [["#up-install", 1]] },
  { name: "12e-datoteka", route: "/menu/system/update",
    act: async (p) => { await p.click("#up-start"); await p.click("[data-way=file]"); await p.waitForTimeout(500); },
    hl: [["#up-pick", 1]] },
];

const CSS = `
.hfm-box{position:fixed;z-index:2147483646;border:3px solid #E9B421;border-radius:12px;pointer-events:none;
  box-shadow:0 0 0 2px rgba(255,255,255,.55)}
.hfm-n{position:fixed;z-index:2147483647;width:24px;height:24px;border-radius:50%;background:#E9B421;color:#1d1a10;
  font:800 14px/24px -apple-system,"Segoe UI",Roboto,sans-serif;text-align:center;pointer-events:none;
  box-shadow:0 1px 3px rgba(0,0,0,.35)}`;

async function find(p, t) {
  if (typeof t === "string") return p.$(t);
  const all = await p.$$(t.sel);
  for (const h of all) {
    const ok = await h.evaluate((e, s) => e.offsetParent !== null && e.textContent.includes(s), t.text);
    if (ok) return h;
  }
  return null;
}

async function boxes(p, list) {
  const rects = [];
  for (const [t, n] of list) {
    const h = await find(p, t);
    if (!h) throw new Error("no element for " + JSON.stringify(t));
    const r = await h.boundingBox();
    rects.push({ x: r.x, y: r.y, w: r.width, h: r.height, n });
  }
  await p.evaluate(({ rects, css }) => {
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    for (const r of rects) {
      const pad = 3, b = document.createElement("div"), n = document.createElement("div");
      b.className = "hfm-box";
      Object.assign(b.style, { left: (r.x - pad) + "px", top: (r.y - pad) + "px", width: (r.w + 2 * pad) + "px", height: (r.h + 2 * pad) + "px" });
      n.className = "hfm-n"; n.textContent = String(r.n);
      Object.assign(n.style, { left: Math.min(innerWidth - 28, r.x + r.w - 14) + "px", top: Math.max(2, r.y - 12) + "px" });
      document.body.appendChild(b); document.body.appendChild(n);
    }
  }, { rects, css: CSS });
}

(async () => {
  const exe = process.env.CHROMIUM || (fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined);
  const browser = await chromium.launch(exe ? { executablePath: exe } : {});
  let done = 0;
  for (const s of SHOTS) {
    if (ONLY.length && !ONLY.includes(s.name)) continue;
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2,
      isMobile: true, hasTouch: true, locale: "sl-SI" });
    /* The site's http -> https line would leave localhost; drop it for the shots. */
    await ctx.route(/localhost[:\d]*\/.*\.html/, async (r) => {
      const res = await r.fetch();
      const body = (await res.text()).replace(/<script>if \(location\.protocol === "http:"\)[^<]*<\/script>/, "");
      r.fulfill({ response: res, body });
    });
    await ctx.route(/workers\.dev/, (r) => r.abort());
    const p = await ctx.newPage();
    await p.goto(BASE + "#" + s.route);
    await p.waitForTimeout(s.wait || 1800);
    if (s.act) await s.act(p);
    if (s.scrollTo) {
      const h = await find(p, s.scrollTo);
      if (h) { await h.evaluate((e) => e.scrollIntoView({ block: "center" })); await p.waitForTimeout(300); }
    }
    /* the demo's "Demo način" toast would sit on top of the content */
    await p.evaluate(() => { const t = document.getElementById("toast"); if (t) t.style.display = "none"; });
    if (s.hl) await boxes(p, s.hl);
    const png = path.join(OUT, s.name + ".png");
    await p.screenshot({ path: png });
    execFileSync("python3", ["-c",
      "import sys;from PIL import Image;Image.open(sys.argv[1]).save(sys.argv[2],'WEBP',quality=82,method=6)",
      png, png.replace(/\.png$/, ".webp")]);
    fs.unlinkSync(png);
    console.log("  " + s.name + ".webp");
    done++;
    await ctx.close();
  }
  await browser.close();
  console.log(done + " shot(s) -> " + path.relative(path.join(__dirname, ".."), OUT));
})().catch((e) => { console.error(e); process.exit(1); });
