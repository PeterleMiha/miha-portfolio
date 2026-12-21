/* The whole portal on this computer, for the tests: the real Worker module on an in-memory
   SQLite that behaves like D1, a mail catcher, the site's files over http, and simulated
   feeders (hf-sim.mjs) that speak the firmware's protocol. No network, no real account.

   Used by tools/test-naprava-ui.mjs and tools/load-feeders.mjs.                            */
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL, fileURLToPath } from "node:url";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { SimFeeder, newFeeder } from "./hf-sim.mjs";

export const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const API = "https://huntersfeeder.miha-peterlea.workers.dev";
const KEY_HEX = "6b".repeat(32), WRAP_HEX = "21".repeat(32);      /* test keys, made up here */

/* D1 on node:sqlite (as in test-accounts.mjs), counting rows the way D1 bills them */
export function d1() {
  const sq = new DatabaseSync(":memory:"), used = { read: 0, written: 0, statements: 0 };
  sq.exec("PRAGMA foreign_keys = ON");
  const conv = v => {
    if (v === undefined) throw new Error("D1_TYPE_ERROR: undefined is not a valid bind value");
    return typeof v === "boolean" ? (v ? 1 : 0) : v;
  };
  const stmt = (sql, args) => ({
    bind: (...a) => stmt(sql, a.map(conv)),
    first: async () => { used.statements++; const r = sq.prepare(sql).get(...args); if (r) used.read++; return r === undefined ? null : { ...r }; },
    all: async () => { used.statements++; const r = sq.prepare(sql).all(...args).map(x => ({ ...x })); used.read += r.length; return { success: true, results: r, meta: {} }; },
    run: async () => {
      used.statements++;
      const r = sq.prepare(sql).run(...args);
      used.written += Number(r.changes);
      return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
    }
  });
  return {
    used,
    prepare: sql => stmt(sql, []),
    batch: async list => {
      sq.exec("BEGIN");
      try { const out = []; for (const s of list) out.push(await s.run()); sq.exec("COMMIT"); return out; }
      catch (e) { sq.exec("ROLLBACK"); throw e; }
    },
    exec: sql => sq.exec(sql),
    q: (sql, ...a) => sq.prepare(sql).all(...a).map(r => ({ ...r }))
  };
}

/* The Worker reads Date.now(); moving it passes days in a second (the page follows: it
   takes its clock from the Worker's answers). */
const realNow = Date.now;
export const time = { shift: 0, add(s) { this.shift += s * 1000; }, sec: () => Math.floor(Date.now() / 1000) };
Date.now = () => realNow() + time.shift;

export async function stack(extraEnv = {}) {
  const mails = [], files = new Map(), realFetch = globalThis.fetch;
  globalThis.fetch = async (url, opt) => {
    if (String(url) === "https://api.resend.com/emails") { mails.push(JSON.parse(opt.body)); return new Response('{"id":"m"}'); }
    const fw = /^https:\/\/huntersfeeder\.com\/fw\/([^/?#]+)$/.exec(String(url));
    if (fw) {
      const b = files.get(fw[1]), rg = /^bytes=(\d+)-(\d+)$/.exec(new Headers(opt && opt.headers).get("Range") || "");
      if (!b) return new Response("Not Found", { status: 404 });
      if (!rg) return new Response(b.slice());
      const e = Math.min(+rg[2], b.length - 1);
      return new Response(b.slice(+rg[1], e + 1), { status: 206, headers: { "Content-Range": `bytes ${rg[1]}-${e}/${b.length}` } });
    }
    if (/^http:\/\/127\.0\.0\.1/.test(String(url))) return realFetch(url, opt);
    throw new Error("unexpected fetch: " + url);
  };
  const worker = (await import(pathToFileURL(path.join(repo, "worker", "worker.js")).href)).default;
  const env = Object.assign({ DB: d1(), RESEND_API_KEY: "re_test", NOTIFY_FROM: "HuntersFeeder <obvestila@huntersfeeder.com>",
                              DEVICE_REPORT_KEY: KEY_HEX, DEVICE_KEY_WRAP: WRAP_HEX }, extraEnv);
  const cx = { waitUntil() {} };
  let ips = 0;
  const call = async (method, p, { body, token } = {}) => {
    const headers = { Origin: "https://huntersfeeder.com", "CF-Connecting-IP": "10.0." + (ips >> 8) + "." + (ips & 255) };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (token) headers.Authorization = "Bearer " + token;
    const res = await worker.fetch(new Request("https://w.test" + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env, cx);
    const text = await res.text();
    let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, json, text };
  };
  const login = async (email, lang = "sl") => {
    ips++;
    const r = await call("POST", "/auth/email", { body: { email, lang } });
    if (r.status !== 200) throw new Error("sign-in: " + r.text);
    const code = /\b(\d{3}) (\d{3})\b/.exec(mails[mails.length - 1].text).slice(1).join("");
    return (await call("POST", "/auth/email/code", { body: { email, code } })).json;
  };
  /* a feeder's request; its own address, as real ones have */
  const sender = () => {
    const ip = "10.1." + (++ips >> 8) + "." + (ips & 255);
    return async (p, headers, body, method = "POST") => {
      const res = await worker.fetch(new Request("https://w.test" + p, { method, headers: Object.assign({ "CF-Connecting-IP": ip }, headers), body }), env, cx);
      const bytes = new Uint8Array(await res.arrayBuffer());
      return { status: res.status, text: new TextDecoder().decode(bytes), bytes, sig: res.headers.get("X-HF-Sig") };
    };
  };
  const sim = (id, fw = "3.3.0") => new SimFeeder(newFeeder(id), sender(), { fw });      /* not paired yet */
  const feeder = async (id, token, fw = "3.3.0") => {
    const sim = new SimFeeder(newFeeder(id), sender(), { fw });
    const code = (await call("POST", "/api/me/pair", { token })).json.pair;
    const p = await sim.pair(code, KEY_HEX);
    if (!p.ok) throw new Error("pair: " + JSON.stringify(p));
    const c = await call("POST", "/api/me/confirm", { token, body: { id } });
    if (c.status !== 200) throw new Error("confirm: " + c.status + " " + c.text);
    return sim;
  };
  /* the site's files */
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png",
                  ".json": "application/json", ".woff2": "font/woff2", ".txt": "text/plain" };
  const srv = http.createServer((q, r) => {
    let u = decodeURIComponent(new URL(q.url, "http://x").pathname);
    if (u.endsWith("/")) u += "index.html";
    const f = path.join(repo, u), own = /^\/fw\/([^/]+)$/.exec(u);
    if (own && files.has(own[1])) { r.writeHead(200, { "Content-Type": types[path.extname(u)] || "application/octet-stream" }); return r.end(files.get(own[1])); }
    if (!f.startsWith(repo) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    r.writeHead(200, { "Content-Type": types[path.extname(f)] || "application/octet-stream" });
    fs.createReadStream(f).pipe(r);
  }).listen(0, "127.0.0.1");
  await new Promise(ok => srv.once("listening", ok));
  /* Playwright: the page's requests to the Worker's address go to the module here */
  const route = ctx => ctx.route(API + "/**", async rt => {
    const q = rt.request(), u = new URL(q.url()), m = q.method(), h = { Origin: "https://huntersfeeder.com", "CF-Connecting-IP": "10.2.0.1" };
    const auth = await q.headerValue("authorization");
    if (auth) h.Authorization = auth;
    const as = await q.headerValue("x-hf-as");
    if (as) h["X-HF-As"] = as;
    const ct = await q.headerValue("content-type");
    if (ct) h["Content-Type"] = ct;
    const res = await worker.fetch(new Request("https://w.test" + u.pathname + u.search, { method: m, headers: h, body: m === "GET" || m === "OPTIONS" ? undefined : q.postData() || undefined }), env, cx);
    const headers = Object.fromEntries(res.headers);
    headers["access-control-allow-origin"] = "*";
    headers["access-control-allow-headers"] = "*, authorization, content-type, x-hf-as";
    await rt.fulfill({ status: res.status, headers, body: Buffer.from(await res.arrayBuffer()) }).catch(() => {});
  });
  return { env, call, login, feeder, sim, KEY_HEX, files, mails, route, BASE: "http://127.0.0.1:" + srv.address().port, close: () => srv.close() };
}
