/* Local test of the Worker's customer accounts (worker/worker.js: /auth/*, /api/*,
   /device/pair) and of the firmware 3.1 feeder sync (/device/sync).

   Runs the real Worker module against:
     - an in-memory SQLite database that behaves like D1 (node:sqlite, Node 22.13 or newer);
     - a Resend stand-in that keeps every mail, so the test reads the sign-in codes;
     - a Google stand-in: its own RSA key pair, with fetch() returning that public key
       as Google's key list. No network is used.

   Run:  node tools/test-accounts.mjs      (CI runs it before every Worker deploy)
   Exit status 0 = every check passed.                                                  */
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
import { SimFeeder, newFeeder, JAM_WHY } from "./hf-sim.mjs";
import { SIM_DEV_PASS } from "./hf-sim-app.mjs";
import vm from "node:vm";
import fs from "node:fs";
import zlib from "node:zlib";
import { createHash, createHmac } from "node:crypto";

const here = path.dirname(fileURLToPath(import.meta.url));
const workerUrl = pathToFileURL(path.join(here, "..", "worker", "worker.js")).href;
/* The Worker keeps per-instance state (schema done, rate limits, Google's keys); a
   fresh import is a fresh instance, as after a cold start. */
let loads = 0;
const load = async () => (await import(workerUrl + "?i=" + (++loads))).default;

/* ---------- D1 on node:sqlite: prepare/bind/first/all/run/batch, foreign keys on ---------- */
function d1() {
  const sq = new DatabaseSync(":memory:");
  sq.exec("PRAGMA foreign_keys = ON");
  const conv = v => {
    if (v === undefined) throw new Error("D1_TYPE_ERROR: undefined is not a valid bind value");
    return typeof v === "boolean" ? (v ? 1 : 0) : v;
  };
  const stmt = (sql, args) => ({
    bind: (...a) => stmt(sql, a.map(conv)),
    first: async () => { const r = sq.prepare(sql).get(...args); return r === undefined ? null : { ...r }; },
    all: async () => ({ success: true, results: sq.prepare(sql).all(...args).map(r => ({ ...r })), meta: {} }),
    run: async () => {
      const r = sq.prepare(sql).run(...args);
      return { success: true, meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
    }
  });
  return {
    prepare: sql => stmt(sql, []),
    batch: async list => {
      sq.exec("BEGIN");
      try { const out = []; for (const s of list) out.push(await s.run()); sq.exec("COMMIT"); return out; }
      catch (e) { sq.exec("ROLLBACK"); throw e; }
    },
    exec: sql => sq.exec(sql),
    q: (sql, ...a) => sq.prepare(sql).all(...a).map(r => ({ ...r })),
    rows: table => sq.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?").get(table).n
      ? sq.prepare("SELECT COUNT(*) AS n FROM " + table).get().n : 0
  };
}

/* ---------- js/portal.js's own functions (window.HFPortal), loaded once in a sandbox ---------- */
function portal() {
  if (!portal.hf) {
    const win = { addEventListener() {} };
    const ctx = { window: win, document: { addEventListener() {}, getElementById: () => null, querySelector: () => null },
                  navigator: { language: "sl" }, location: { hash: "", search: "" }, console, setTimeout, clearTimeout, setInterval, clearInterval,
                  Date };                            /* the test's clock, not the sandbox's own */
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(here, "..", "js", "portal.js"), "utf8"), ctx);
    portal.hf = win.HFPortal;
  }
  return portal.hf;
}
const portalCmdState = c => portal().cmdState(c);           /* a command's status line */
const portalCfgVal = (det, k) => portal().cfgVal(det, k);   /* the value a setting shows */

/* ---------- Google and Resend stand-ins ---------- */
const JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const CLIENT = "123-test.apps.googleusercontent.com";
const gen = () => crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const k1 = await gen(), k2 = await gen(), evil = await gen();
const pub = async (kp, kid) => Object.assign(await crypto.subtle.exportKey("jwk", kp.publicKey), { kid, use: "sig", alg: "RS256" });
let published = [await pub(k1, "k1")];
let jwksCalls = 0;
let mails = [];
let resendDown = false;
globalThis.fetch = async (url, opt) => {
  if (String(url) === JWKS_URL) {
    jwksCalls++;
    return new Response(JSON.stringify({ keys: published }), { headers: { "Cache-Control": "public, max-age=20000" } });
  }
  if (String(url) === "https://api.resend.com/emails") {
    if (resendDown) return new Response("{}", { status: 500 });
    mails.push(JSON.parse(opt.body));
    return new Response(JSON.stringify({ id: "m" + mails.length }), { status: 200 });
  }
  const fw = /^https:\/\/huntersfeeder\.com\/fw\/([^/?#]+)$/.exec(String(url));
  if (fw) {                                           /* the site's /fw/, as GitHub Pages serves it */
    fwFetches++;
    if (fwOrigin === "down") return new Response("down", { status: 503 });
    const b = FW_FILES.get(fw[1]);
    if (!b) return new Response("Not Found", { status: 404 });
    const rg = /^bytes=(\d+)-(\d+)$/.exec(new Headers(opt && opt.headers).get("Range") || "");
    if (!rg || fwOrigin === "full") return new Response(b.slice(), { status: 200 });
    const a = +rg[1], e = Math.min(+rg[2], b.length - 1);
    if (a >= b.length) return new Response("", { status: 416, headers: { "Content-Range": "bytes */" + b.length } });
    return new Response(b.slice(a, e + 1), { status: 206, headers: { "Content-Range": `bytes ${a}-${e}/${b.length}` } });
  }
  const g = /^https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\/([^:]+):generateContent$/.exec(String(url));
  if (g) { const q = { model: g[1], key: new Headers(opt.headers).get("x-goog-api-key"), body: JSON.parse(opt.body) }; aiCalls.push(q); return aiSays(q); }
  if (String(url).startsWith("https://huntersfeeder.com/data/")) return new Response("HuntersFeeder je krmilnica.");
  throw new Error("unexpected fetch: " + url);
};
/* Gemini, as the Worker calls it */
let aiCalls = [];
const aiText = t => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: t }] } }] }));
let aiSays = () => aiText("Baterija zdr\u017ei mesec.");
/* huntersfeeder.com/fw/<name> -> bytes; "range": 206 for a Range request (GitHub Pages),
   "full": 200 and the whole file, "down": 503 */
const FW_FILES = new Map();
let fwOrigin = "range";
let fwFetches = 0;
const lastMail = () => mails[mails.length - 1];
const codeIn = m => /\b(\d{3}) (\d{3})\b/.exec(m.text).slice(1).join("");
const linkIn = m => /#k=([A-Za-z0-9_-]{43})/.exec(m.text)[1];

/* The Worker reads Date.now(); shifting it lets the test pass days in a second. */
const realNow = Date.now;
let shift = 0;
Date.now = () => realNow() + shift;
const sec = () => Math.floor(Date.now() / 1000);

const b64 = o => Buffer.from(JSON.stringify(o)).toString("base64url");
async function mint(over = {}, { key = k1.privateKey, kid = "k1", alg = "RS256" } = {}) {
  const claims = Object.assign({ iss: "https://accounts.google.com", aud: CLIENT, sub: "1001", email: "Janez.Novak@gmail.com",
    email_verified: true, name: "Janez Novak", iat: sec(), exp: sec() + 3600 }, over);
  const head = b64({ alg, kid, typ: "JWT" }), body = b64(claims);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(head + "." + body));
  return head + "." + body + "." + Buffer.from(sig).toString("base64url");
}

/* ---------- calling the Worker ---------- */
const OWNER = "mihapeterlea@gmail.com";
const VERIFIED = "HuntersFeeder <obvestila@huntersfeeder.com>";
let worker = await load();
let env = { DB: d1(), GOOGLE_CLIENT_ID: CLIENT, RESEND_API_KEY: "re_test", NOTIFY_FROM: VERIFIED };
const later = [];                                    /* what the Worker does after its answer */
const ctx = { waitUntil(p) { later.push(p); } };
const settled = async () => { while (later.length) await later.shift(); };
let ip = "198.51.100.1";
/* Sign-in mails and Google sign-ins share a per-IP hourly limit; a section that is not
   about that limit starts from an address of its own. */
let ips = 0;
const freshIp = () => { ip = "10.0." + (++ips >> 8) + "." + (ips & 255); };
async function call(method, p, { body, token, raw, headers: extra } = {}) {
  const headers = Object.assign({ "Origin": "https://huntersfeeder.com", "CF-Connecting-IP": ip }, extra || {});
  if (body !== undefined || raw !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = "Bearer " + token;
  const res = await worker.fetch(new Request("https://w.test" + p, { method, headers,
    body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined }), env, ctx);
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text, headers: res.headers };
}
const login = async (cred, lang = "sl") => call("POST", "/auth/google", { body: { credential: cred, lang } });
const ask = async (email, lang = "sl", mode) => call("POST", "/auth/email", { body: { email, lang, mode } });
const enter = async (email, code) => call("POST", "/auth/email/code", { body: { email, code } });
/* a full e-mail sign-in, a minute after the last mail so it is not held back */
async function mailLogin(email, lang) {
  shift += 61000;
  freshIp();
  const n = mails.length;
  const r = await ask(email, lang);
  if (r.status !== 200 || mails.length !== n + 1) throw new Error("no mail: " + JSON.stringify(r.json));
  return enter(email, codeIn(lastMail()));
}

/* ---------- checks ---------- */
let pass = 0, fail = 0;
function ok(cond, name, info) {
  if (cond) { pass++; console.log("  ok   " + name); }
  else { fail++; console.log("  FAIL " + name + (info !== undefined ? "  -> " + JSON.stringify(info) : "")); }
}

console.log("on and off");
{
  freshIp();
  const save = { worker, env };
  const cfg = async e => { worker = await load(); env = e; return (await call("GET", "/auth/config")).json; };
  let c = await cfg({ DB: d1() });
  ok(c.on === false && c.email === false && c.google === null, "no mail, no Google: off", c);
  ok((await call("POST", "/auth/email", { body: { email: "a@b.si" } })).status === 503, "off: sign-in answers 503");
  c = await cfg({ GOOGLE_CLIENT_ID: CLIENT, RESEND_API_KEY: "re", NOTIFY_FROM: VERIFIED });
  ok(c.on === false, "no database: off", c);
  c = await cfg({ DB: d1(), RESEND_API_KEY: "re" });
  ok(c.on === true && c.email === "test" && c.google === null, "Resend without a sender of ours: test mode", c);
  c = await cfg({ DB: d1(), RESEND_API_KEY: "re", NOTIFY_FROM: "HuntersFeeder <onboarding@resend.dev>" });
  ok(c.email === "test", "Resend's own test sender: test mode", c);
  c = await cfg({ DB: d1(), RESEND_API_KEY: "re", NOTIFY_FROM: VERIFIED });
  ok(c.on === true && c.email === "on", "a sender on our domain: e-mail sign-in on", c);
  c = await cfg({ DB: d1(), GOOGLE_CLIENT_ID: CLIENT });
  ok(c.on === true && c.email === false && c.google === CLIENT, "Google only", c);
  ok((await call("POST", "/auth/email", { body: { email: "a@b.si" } })).status === 503, "Google only: e-mail sign-in 503");
  ({ worker, env } = save);
  const r = await call("GET", "/auth/config");
  ok(r.json.on === true && r.json.email === "on" && r.json.google === CLIENT, "both", r.json);
  ok(r.headers.get("Cache-Control") === "no-store", "account answers are not cached");
  ok(r.headers.get("Access-Control-Allow-Origin") === "https://huntersfeeder.com", "CORS for the site");
  const p = await call("OPTIONS", "/api/me");
  ok(p.status === 204 && /Authorization/.test(p.headers.get("Access-Control-Allow-Headers")) &&
     /GET/.test(p.headers.get("Access-Control-Allow-Methods")), "preflight allows GET and Authorization");
}

console.log("the first accounts table (#30) is replaced");
{
  freshIp();
  const save = { worker, env };
  const OLD = ["CREATE TABLE customers (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, name TEXT, phone TEXT, place TEXT, lang TEXT, news INTEGER NOT NULL DEFAULT 0, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL, note TEXT)",
    "CREATE TABLE accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, google_sub TEXT NOT NULL UNIQUE, customer_id INTEGER NOT NULL REFERENCES customers(id), email TEXT NOT NULL, created INTEGER NOT NULL, last_login INTEGER NOT NULL)",
    "CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id), created INTEGER NOT NULL, expires INTEGER NOT NULL)",
    "CREATE INDEX sessions_by_account ON sessions (account_id)"];
  const db1 = d1(); OLD.forEach(s => db1.exec(s));
  worker = await load(); env = { DB: db1, RESEND_API_KEY: "re", NOTIFY_FROM: VERIFIED };
  let r = await call("GET", "/auth/config");
  const sql = db1.q("SELECT sql FROM sqlite_master WHERE name = 'accounts'")[0].sql;
  ok(r.json.on === true && /pair_code/.test(sql) && !/google_sub TEXT NOT NULL/.test(sql), "empty old table: replaced, accounts on", r.json);
  r = await mailLogin("ana@example.si");
  ok(r.status === 200 && r.json.token, "and an e-mail sign-in works on it", r.json);

  const db2 = d1(); OLD.forEach(s => db2.exec(s));
  db2.exec("INSERT INTO customers (email, first_seen, last_seen) VALUES ('x@y.si', 1, 1)");
  db2.exec("INSERT INTO accounts (google_sub, customer_id, email, created, last_login) VALUES ('9', 1, 'x@y.si', 1, 1)");
  worker = await load(); env = { DB: db2, RESEND_API_KEY: "re", NOTIFY_FROM: VERIFIED };
  r = await call("GET", "/auth/config");
  ok(r.json.on === false && db2.rows("accounts") === 1, "old table with rows: left alone, accounts off", r.json);
  r = await call("POST", "/device/report", { body: { v: 1, id: "HF-0A0B0C", ev: "check", fw: "3.0.7", n: "0000abcd" } });
  ok(r.status === 204, "reports still work then", r.text);
  ({ worker, env } = save);
}

console.log("e-mail sign-up and sign-in");
let tok;
{
  freshIp();
  ok((await call("GET", "/api/me", { token: "y".repeat(43) })).status === 401, "unknown token: 401 (tables now exist)");
  /* what the contact form stores (worker.js contactAfter) */
  const now = Date.now();
  await env.DB.prepare("INSERT INTO customers (email, name, phone, place, lang, news, first_seen, last_seen) VALUES (?,?,?,?,?,?,?,?)")
    .bind("janez.novak@gmail.com", "Janez N.", "041 123 456", "Kočevje", "sl", 1, now, now).run();
  const jan = env.DB.q("SELECT id FROM customers WHERE email = 'janez.novak@gmail.com'")[0].id;
  await env.DB.prepare("INSERT INTO tickets (customer_id, t, lang, message) VALUES (?, ?, 'sl', 'Koliko stane?')").bind(jan, now).run();

  const base = mails.length;
  for (const bad of ["", "janez", "janez@", "@gmail.com", "a b@c.si", "Janez <j@x.si>", "j@x", "x".repeat(200) + "@a.si"]) {
    const r = await ask(bad);
    ok(r.status === 400 && r.json.error === "email", "refuses address " + JSON.stringify(bad.slice(0, 30)), r.json);
  }
  ok(mails.length === base, "no mail for those");

  let r = await ask("  Janez.Novak@GMAIL.com ", "en");
  const m = lastMail();
  ok(r.status === 200 && r.json.ok === true && r.json.wait === 60, "mail asked for", r.json);
  ok(mails.length === base + 1 && m.to[0] === "janez.novak@gmail.com" && m.from === VERIFIED, "one mail, to the address, from our sender", m);
  ok(/^Your sign-in code: \d{3} \d{3}$/.test(m.subject) && /huntersfeeder\.com\/racun\.html\?lang=en#k=[A-Za-z0-9_-]{43}/.test(m.text),
     "in English, with the code and the link", m);
  const code = codeIn(m);
  const row = env.DB.q("SELECT * FROM login_codes")[0];
  ok(row && !JSON.stringify(row).includes(code) && !JSON.stringify(row).includes(linkIn(m)), "only hashes of the code and link stored");

  r = await ask("janez.novak@gmail.com");
  ok(r.status === 200 && r.json.wait > 0 && r.json.wait <= 60 && mails.length === base + 1, "asked again at once: no second mail", r.json);

  const wrong = code === "000000" ? "111111" : "000000";
  r = await enter("janez.novak@gmail.com", wrong);
  ok(r.status === 400 && r.json.error === "code" && r.json.left === 4, "wrong code: 4 tries left", r.json);
  r = await enter("janez.novak@gmail.com", "12a456");
  ok(r.status === 400 && r.json.error === "code" && r.json.left === undefined, "not six digits: refused without using a try", r.json);
  r = await enter("ana@example.si", code);
  ok(r.status === 400 && r.json.error === "expired", "the code is for one address only", r.json);
  r = await enter("Janez.Novak@gmail.com", code.slice(0, 3) + " " + code.slice(3));
  ok(r.status === 200 && /^[A-Za-z0-9_-]{43}$/.test(r.json.token), "right code (with a space): signed in", r.json);
  tok = r.json.token;
  const me = r.json.me;
  ok(me.email === "janez.novak@gmail.com" && me.name === "Janez N." && me.phone === "041 123 456" && me.news === true && me.lang === "sl",
     "joined the contact-form customer, details kept", me);
  ok(me.pair === "" && me.pair_exp === null, "no pairing code until the owner asks for one", me.pair);
  ok(me.sessions === 1 && me.devices.length === 0 && me.google === false, "one session, no feeders, no Google", me);
  ok(r.json.expires - Date.now() > 29 * 86400000, "session lasts 30 days");
  const ses = env.DB.q("SELECT token_hash FROM sessions");
  ok(ses.length === 1 && /^[0-9a-f]{64}$/.test(ses[0].token_hash) && ses[0].token_hash !== tok, "only the token's SHA-256 is stored");
  r = await enter("janez.novak@gmail.com", code);
  ok(r.status === 400 && r.json.error === "expired", "a used code is void", r.json);
  const n = mails.length;
  r = await ask("janez.novak@gmail.com");
  ok(r.status === 200 && mails.length === n + 1, "within the minute, but the last code is used: a new mail goes out", r.json);
  ok((await call("GET", "/api/me", { token: tok })).json.email === "janez.novak@gmail.com", "the token reads the profile");
}

console.log("a new person signs up");
{
  freshIp();
  const r = await mailLogin("ana@example.si", "de");
  ok(r.status === 200 && r.json.me.name === "" && r.json.me.lang === "de" && r.json.me.news === false,
     "new customer, page language, no news by default", r.json.me);
  ok(/^Dein Anmeldecode/.test(lastMail().subject), "the mail was in German", lastMail().subject);
  const p1 = (await call("POST", "/api/me/pair", { token: tok })).json, p2 = (await call("POST", "/api/me/pair", { token: r.json.token })).json;
  ok(/^[0-9A-HJKMNP-TV-Z]{8}$/.test(p1.pair) && p1.pair_exp - Date.now() > 29 * 60000 && p1.pair_exp - Date.now() <= 30 * 60000,
     "a pairing code when asked: 8 characters (no I L O U), valid 30 minutes", p1);
  ok(/^[0-9A-HJKMNP-TV-Z]{8}$/.test(p2.pair) && p1.pair !== p2.pair, "each account its own pairing code", [p1.pair, p2.pair]);
}

console.log("Prijava and Registracija");
{
  freshIp();
  shift += 61000;
  let n = mails.length;
  let r = await ask("nobody@example.si", "sl", "login");
  ok(r.status === 404 && r.json.error === "none" && mails.length === n, "Prijava, an address without an account: 404 none, no mail", r.json);
  ok(env.DB.q("SELECT 1 FROM login_codes WHERE email = 'nobody@example.si'").length === 0, "and nothing stored for it");
  r = await ask("Ana@Example.si", "sl", "login");
  ok(r.status === 200 && mails.length === n + 1, "Prijava, an address with an account (any case): mailed", r.json);
  shift += 61000; n = mails.length;
  r = await ask("nova@example.si", "sl", "signup");
  ok(r.status === 200 && mails.length === n + 1, "Registracija, a new address: mailed", r.json);
  ok(env.DB.q("SELECT 1 FROM accounts WHERE email = 'nova@example.si'").length === 0, "no account before the code comes back");
  r = await enter("nova@example.si", codeIn(lastMail()));
  ok(r.status === 200 && r.json.me.email === "nova@example.si", "the code opens the account", r.json);
  shift += 61000; n = mails.length;
  r = await ask("ana@example.si", "sl", "signup");
  ok(r.status === 200 && mails.length === n + 1, "Registracija, an address that has an account: mailed, signs in to it", r.json);
  r = await enter("ana@example.si", codeIn(lastMail()));
  ok(r.status === 200 && env.DB.q("SELECT 1 FROM accounts WHERE email = 'ana@example.si'").length === 1, "still one account per address");
  shift += 61000;
  r = await ask("nobody@example.si", "sl", "whatever");
  ok(r.status === 200, "an unknown mode is Registracija (older pages send none)", r.json);
}

console.log("the link");
{
  freshIp();
  shift += 61000;
  await ask("ana@example.si");
  const link = linkIn(lastMail());
  let r = await call("POST", "/auth/email/code", { body: { link } });
  ok(r.status === 200 && r.json.me.email === "ana@example.si", "the link signs in", r.json);
  r = await call("POST", "/auth/email/code", { body: { link } });
  ok(r.status === 400 && r.json.error === "expired", "a used link is void", r.json);
  r = await call("POST", "/auth/email/code", { body: { link: "x".repeat(43) } });
  ok(r.status === 400 && r.json.error === "expired", "an unknown link", r.json);
  shift += 61000;
  await ask("ana@example.si");
  const late = lastMail();
  shift += 16 * 60000;
  r = await call("POST", "/auth/email/code", { body: { link: linkIn(late) } });
  ok(r.status === 400 && r.json.error === "expired", "a 16-minute-old link", r.json);
  r = await enter("ana@example.si", codeIn(late));
  ok(r.status === 400 && r.json.error === "expired", "a 16-minute-old code", r.json);
}

console.log("guessing");
{
  freshIp();
  shift += 3600000;
  await ask("ana@example.si");
  const code = codeIn(lastMail());
  const others = ["000001", "000002", "000003", "000004", "000005", "000006", "000007", "000008"].filter(c => c !== code);
  const rs = await Promise.all(others.map(c => enter("ana@example.si", c)));
  ok(rs.every(r => r.status === 400), "eight guesses at once all refused");
  ok(rs.filter(r => r.json.error === "code").length === 4, "only five tries counted; the rest found the code void",
     rs.map(r => r.json));
  const r = await enter("ana@example.si", code);
  ok(r.status === 400 && r.json.error === "expired", "after five wrong tries even the right code is void", r.json);
}

console.log("mail limits");
{
  freshIp();
  shift += 3600000;
  let codes = [];
  for (let i = 0; i < 6; i++) { shift += 61000; codes.push((await ask("limit@example.si")).status); }
  ok(codes.slice(0, 5).every(c => c === 200) && codes[5] === 429, "a sixth mail to one address in an hour: 429", codes);
  shift += 3600000;
  ok((await ask("limit@example.si")).status === 200, "an hour later: mails again");
  const day = new Date(Date.now()).toISOString().slice(0, 10);
  env.DB.exec("UPDATE mail_count SET n = 50 WHERE day = '" + day + "'");
  const n = mails.length;
  let r = await ask("someone@example.si");
  ok(r.status === 429 && mails.length === n, "50 sign-in mails in a day: no more", r.json);
  env.DB.exec("UPDATE mail_count SET n = 30 WHERE day = '" + day + "'");
  r = await ask("someone@example.si");
  ok(r.status === 429 && mails.length === n, "30 of them to addresses without an account: a stranger gets no more", r.json);
  freshIp();
  shift += 61000;
  ok((await ask("ana@example.si", "sl", "login")).status === 200 && mails.length === n + 1, "a customer still gets the code (20 are kept for them)");
  env.DB.exec("UPDATE mail_count SET n = 0");
  resendDown = true;
  r = await ask("down@example.si");
  ok(r.status === 502 && r.json.error === "mail" && env.DB.q("SELECT * FROM login_codes WHERE email = 'down@example.si'").length === 0,
     "Resend fails: 502, nothing kept", r.json);
  resendDown = false;
  r = await ask("down@example.si");
  ok(r.status === 200, "and asking again right away works", r.json);
  ip = "198.51.100.50";
  codes = [];
  for (let i = 0; i < 21; i++) codes.push((await ask("ip" + i + "@example.si")).status);
  ok(codes.slice(0, 20).every(c => c === 200) && codes[20] === 429, "21 mails asked from one address (IP) in an hour: 429", codes.slice(-2));
  codes = [];
  for (let i = 0; i < 31; i++) codes.push((await enter("ana@example.si", "123456")).status);
  ok(codes[30] === 429, "31 codes tried from one IP in an hour: 429", codes.slice(-2));
  ip = "198.51.100.1";
}

console.log("test mode (no sender of our own yet)");
{
  freshIp();
  const save = env;
  env = Object.assign({}, env, { NOTIFY_FROM: undefined });
  shift += 61000;
  let r = await ask("ana@example.si");
  ok(r.status === 403 && r.json.error === "test", "a customer's address: refused with 'test'", r.json);
  r = await ask("stranger@example.si", "sl", "login");
  ok(r.status === 404 && r.json.error === "none", "Prijava without an account says so before the test-mode refusal", r.json);
  const n = mails.length;
  r = await ask("Miha.Peterlea+hf@gmail.com");
  ok(r.status === 200 && mails.length === n + 1 && lastMail().to[0] === OWNER && /onboarding@resend\.dev/.test(lastMail().from),
     "the owner's mailbox (dots, +tag): mailed to NOTIFY_TO from the test sender", lastMail());
  r = await enter("miha.peterlea+hf@gmail.com", codeIn(lastMail()));
  ok(r.status === 200 && r.json.me.email === "miha.peterlea+hf@gmail.com", "and the owner signs in", r.json);
  env = save;
}

console.log("Google refusals");
{
  freshIp();
  const cases = [
    ["wrong audience", await mint({ aud: "someone-else.apps.googleusercontent.com" })],
    ["wrong issuer", await mint({ iss: "https://evil.example" })],
    ["expired", await mint({ exp: sec() - 120, iat: sec() - 4000 })],
    ["issued in the future", await mint({ iat: sec() + 3600, exp: sec() + 7200 })],
    ["e-mail not verified", await mint({ email_verified: false })],
    ["no e-mail", await mint({ email: undefined })],
    ["no sub", await mint({ sub: "" })],
    ["signed by another key", await mint({}, { key: evil.privateKey })],
    ["unknown kid", await mint({}, { kid: "nope" })],
    ["alg HS256", await mint({}, { alg: "HS256" })],
    ["garbage", "abc.def.ghi"],
    ["two parts", "abc.def"]
  ];
  const before = env.DB.rows("accounts");
  for (const [name, cred] of cases) {
    const r = await login(cred);
    ok(r.status === 401 && r.json.error === "bad token", "refuses: " + name, r.json);
  }
  const unsigned = (await mint()).split(".").slice(0, 2).join(".") + ".";
  ok((await login(unsigned)).status === 401, "refuses: empty signature");
  const a = (await mint()).split("."), b = (await mint({ sub: "666" })).split(".");
  ok((await login(a[0] + "." + b[1] + "." + a[2])).status === 401, "refuses: claims swapped under a valid signature");
  ok((await call("POST", "/auth/google", { raw: "{nope" })).status === 400, "refuses: broken JSON");
  ok((await call("POST", "/auth/google", { raw: JSON.stringify({ credential: "x".repeat(9000) }) })).status === 400, "refuses: oversized body");
  ok(env.DB.rows("accounts") === before, "no account made by refusals");
  ok(jwksCalls === 1, "Google's key list fetched once for all of that (unknown kid waits a minute)", jwksCalls);
}

console.log("Google joins the e-mail account");
{
  freshIp();
  const r = await login(await mint({ email: "JANEZ.novak@gmail.com" }));
  ok(r.status === 200 && r.json.me.email === "janez.novak@gmail.com" && r.json.me.google === true && r.json.me.sessions === 2,
     "same account, now with Google, two sessions", r.json.me);
  ok(env.DB.q("SELECT COUNT(*) AS n FROM accounts WHERE email = 'janez.novak@gmail.com'")[0].n === 1, "no second account");
  const g = await login(await mint({ sub: "3003", email: "petra@example.si", name: "  Petra\u0007 Kos " }), "it");
  ok(g.status === 200 && g.json.me.name === "Petra Kos" && g.json.me.lang === "it" && g.json.me.pair === "",
     "a new person by Google: name from Google, page language, no pairing code until asked", g.json.me);
  const back = await mailLogin("petra@example.si");
  ok(back.status === 200 && back.json.me.google === true && back.json.me.name === "Petra Kos", "and later by e-mail: the same account", back.json.me);
}

console.log("profile");
{
  freshIp();
  let r = await call("GET", "/api/me");
  ok(r.status === 401, "no token: 401");
  r = await call("GET", "/api/me", { token: "x".repeat(43) });
  ok(r.status === 401, "unknown token: 401");
  r = await call("GET", "/api/me", { token: tok + "x" });
  ok(r.status === 401, "malformed token: 401");
  r = await call("POST", "/api/me", { token: tok, body: { name: "Janez Novak", phone: "+386 41 123 456", place: "LD Kočevje", lang: "en", news: false } });
  ok(r.status === 200 && r.json.name === "Janez Novak" && r.json.phone === "+386 41 123 456" && r.json.place === "LD Kočevje" &&
     r.json.lang === "en" && r.json.news === false, "saves every field", r.json);
  r = await call("POST", "/api/me", { token: tok, body: { place: "" } });
  ok(r.status === 200 && r.json.place === "" && r.json.name === "Janez Novak", "only the sent field changes; empty clears it", r.json);
  for (const [body, field] of [[{ phone: "call me" }, "phone"], [{ phone: "12" }, "phone"], [{ name: "x".repeat(81) }, "name"],
                               [{ lang: "fr" }, "lang"], [{ news: "yes" }, "news"], [{ name: 5 }, "name"]]) {
    r = await call("POST", "/api/me", { token: tok, body });
    ok(r.status === 400 && r.json.error === field, "refuses " + JSON.stringify(body), r.json);
  }
  r = await call("GET", "/api/me", { token: tok });
  ok(r.json.name === "Janez Novak" && r.json.lang === "en", "a refused save changed nothing", r.json);
  const other = env.DB.q("SELECT name FROM customers WHERE email = 'petra@example.si'")[0];
  ok(other.name === "Petra Kos", "the other customer untouched", other);
}

console.log("a feeder pairs with the code");
const KEY_HEX = "5a".repeat(32);
const hmacKey = await crypto.subtle.importKey("raw", Buffer.from(KEY_HEX, "hex"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
const fkey = c => c.repeat(64);
async function pair(body, { sign = true, sig } = {}) {
  const raw = JSON.stringify(body);
  const headers = {};
  if (sign) {
    headers["X-HF-Key"] = "1";
    headers["X-HF-Sig"] = sig || Buffer.from(await crypto.subtle.sign("HMAC", hmacKey, new TextEncoder().encode(raw))).toString("hex");
  }
  const r = await call("POST", "/device/pair", { raw, headers });
  return r;
}
/* a pairing code asked for in Poveži napravo (it lives 30 minutes), the owner's
   confirmation, and the check number both sides show before it */
const codeOf = async token => (await call("POST", "/api/me/pair", { token })).json.pair;
const confirmOf = (token, id) => call("POST", "/api/me/confirm", { token, body: { id } });
async function checkOf(keyHex, id) {
  const k = await crypto.subtle.importKey("raw", Buffer.from(keyHex, "hex"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const m = Buffer.from(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode("HF-PAIR\n" + id)));
  return String(m.readUInt32BE(0) % 1000000).padStart(6, "0");
}
{
  freshIp();
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: KEY_HEX });
  let me = (await call("GET", "/api/me", { token: tok })).json;
  ok(me.pair === "", "(no live code yet)");
  const code = await codeOf(tok);
  const dev = { v: 1, id: "HF-2C19E4", code, key: fkey("a"), fw: "3.1.0", hw: "HF-V3", mac: "24:6F:28:2C:19:E4" };
  let r = await pair(dev, { sign: false });
  ok(r.status === 401 && r.text.trim() === "key", "unsigned: 401", r.text);
  r = await pair(dev, { sig: "00".repeat(32) });
  ok(r.status === 401 && r.text.trim() === "signature", "wrong signature: 401", r.text);
  for (const [over, why] of [[{ v: 2 }, "version"], [{ id: "HF-2c19e4" }, "id"], [{ code: "K7Q2" }, "code"], [{ code: "UUUUUUUU" }, "code"],
                             [{ key: "abc" }, "key"], [{ key: fkey("A") }, "key"], [{ fw: "" }, "fw"], [{ hw: "x".repeat(33) }, "hw"]]) {
    r = await pair(Object.assign({}, dev, over));
    ok(r.status === 400 && r.text.trim() === why, "refuses " + JSON.stringify(over).slice(0, 40), r.text);
  }
  r = await pair(Object.assign({}, dev, { code: code === "ZZZZZZZZ" ? "YYYYYYYY" : "ZZZZZZZZ" }));
  ok(r.status === 404 && r.text.trim() === "code", "a code no account has: 404", r.text);
  ok(env.DB.rows("device_keys") === 0, "nothing stored yet");
  r = await pair(dev);
  ok(r.status === 204 && !r.headers.get("Access-Control-Allow-Origin"), "paired: 204, no CORS", r.text);
  ok(!JSON.stringify(env.DB.q("SELECT * FROM device_keys")).includes(fkey("a")), "only the key's SHA-256 stored");
  me = (await call("GET", "/api/me", { token: tok })).json;
  const chk = await checkOf(fkey("a"), "HF-2C19E4");
  ok(me.devices.length === 1 && me.devices[0].id === "HF-2C19E4" && me.devices[0].fw === "3.1.0" && me.devices[0].paired > 0 &&
     me.devices[0].pending === true && me.devices[0].check === chk && /^\d{6}$/.test(chk),
     "the portal lists it as waiting, with the feeder's check number", me.devices);
  ok((await call("GET", "/api/devices", { token: tok })).json.devices.length === 0 &&
     (await call("GET", "/api/device/HF-2C19E4", { token: tok })).status === 404 &&
     env.DB.q("SELECT * FROM device_access WHERE device_id = 'HF-2C19E4'").length === 0,
     "waiting: the account cannot see or steer it yet");
  r = await pair(dev);
  ok(r.status === 204 && env.DB.rows("device_keys") === 1, "pairing again with the same code: 204, nothing new");
  r = await pair(Object.assign({}, dev, { key: fkey("b") }));
  ok(r.status === 409 && r.text.trim() === "owned", "the same feeder ID with another key: 409 owned", r.text);
  const typed = code.toLowerCase().slice(0, 4) + "-" + code.slice(4).replace(/0/g, "O").replace(/1/g, "l");
  r = await pair(Object.assign({}, dev, { id: "HF-00000A", key: fkey("c"), code: typed }));
  ok(r.status === 204, "code as a person types it (" + typed + "): pairs", r.text);

  /* the owner confirms; nobody else can */
  const petra = (await mailLogin("petra@example.si")).json;
  r = await confirmOf(petra.token, "HF-2C19E4");
  ok(r.status === 404 && r.json.error === "device", "another account cannot confirm it", r.json);
  r = await confirmOf(tok, "nope");
  ok(r.status === 400 && r.json.error === "id", "confirm: a bad ID refused", r.json);
  r = await confirmOf(tok, "HF-2C19E4");
  ok(r.status === 200 && r.json.devices.find(x => x.id === "HF-2C19E4").pending === false &&
     r.json.devices.find(x => x.id === "HF-2C19E4").check === null, "confirmed: no longer waiting", r.json.devices);
  ok((await call("GET", "/api/devices", { token: tok })).json.devices.map(x => x.id + ":" + x.role).join() === "HF-2C19E4:owner",
     "confirmed: the account sees it as its owner");
  r = await pair(dev);
  ok(r.status === 204 && env.DB.q("SELECT pending FROM device_keys WHERE device_id = 'HF-2C19E4'")[0].pending === 0,
     "paired again later to the same account: stays confirmed");

  r = await call("POST", "/api/me/pair", { token: tok });
  ok(r.status === 200 && /^[0-9A-HJKMNP-TV-Z]{8}$/.test(r.json.pair) && r.json.pair !== code && r.json.devices.length === 2,
     "Nova koda: a new code, the feeders stay", r.json);
  r = await pair(Object.assign({}, dev, { id: "HF-00000B", key: fkey("d") }));
  ok(r.status === 404, "the old code no longer pairs", r.text);

  /* sold on: Petra types her code into Janez's feeder; she must confirm it too */
  const pcode = await codeOf(petra.token);
  r = await pair(Object.assign({}, dev, { code: pcode }));
  ok(r.status === 204, "the feeder (with its key) moves to Petra's account");
  ok((await call("GET", "/api/me", { token: tok })).json.devices.every(x => x.id !== "HF-2C19E4") &&
     (await call("GET", "/api/devices", { token: tok })).json.devices.length === 0, "gone from Janez's list and portal");
  let pme = (await call("GET", "/api/me", { token: petra.token })).json;
  ok(pme.devices.length === 1 && pme.devices[0].id === "HF-2C19E4" && pme.devices[0].pending === true, "in Petra's list, waiting", pme.devices);
  ok((await confirmOf(petra.token, "HF-2C19E4")).status === 200 &&
     (await call("GET", "/api/devices", { token: petra.token })).json.devices.length === 1, "Petra confirms it: in her portal");

  r = await call("POST", "/api/me/unpair", { token: tok, body: { id: "HF-2C19E4" } });
  ok(r.status === 200 && (await call("GET", "/api/me", { token: petra.token })).json.devices.length === 1,
     "Janez cannot remove Petra's feeder");
  r = await call("POST", "/api/me/unpair", { token: petra.token, body: { id: "nope" } });
  ok(r.status === 400 && r.json.error === "id", "unpair: a bad ID refused", r.json);
  r = await call("POST", "/api/me/unpair", { token: petra.token, body: { id: "HF-2C19E4" } });
  ok(r.status === 200 && r.json.devices.length === 0 && env.DB.q("SELECT * FROM device_keys WHERE device_id = 'HF-2C19E4'").length === 0,
     "Petra removes it: off her list, its key forgotten", r.json);
  r = await pair(Object.assign({}, dev, { code: pcode, key: fkey("e") }));
  ok(r.status === 204, "after removal a wiped feeder (new key) pairs again", r.text);
  r = await call("POST", "/api/me/unpair", { token: petra.token, body: { id: "HF-2C19E4" } });
  ok(r.status === 200 && env.DB.q("SELECT * FROM device_keys WHERE device_id = 'HF-2C19E4'").length === 0,
     "a waiting feeder the owner does not know: Zavrni (unpair) forgets it");

  const codes = [];
  for (let i = 0; i < 11; i++) codes.push((await pair(Object.assign({}, dev, { id: "HF-0000FF", code: "ZZZZZZZZ" }))).status);
  ok(codes[9] === 404 && codes[10] === 429, "11 pairings of one feeder in an hour: 429", codes.slice(-2));
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: undefined });
  r = await pair(Object.assign({}, dev, { id: "HF-0000EE", code: pcode, key: fkey("f") }), { sign: false });
  ok(r.status === 204, "without DEVICE_REPORT_KEY the Worker takes it unsigned (as reports)", r.text);

  /* the code lives 30 minutes */
  shift += 31 * 60000;
  ok((await call("GET", "/api/me", { token: petra.token })).json.pair === "", "after 30 minutes the portal shows no code");
  r = await pair(Object.assign({}, dev, { id: "HF-0000ED", code: pcode, key: fkey("8") }), { sign: false });
  ok(r.status === 404 && r.text.trim() === "code", "an expired code does not pair: 404 code", r.text);
  r = await call("GET", "/device/pair");
  ok(r.status === 405, "GET: 405");
}

console.log("sign out");
{
  freshIp();
  const r2 = (await mailLogin("janez.novak@gmail.com")).json;
  const tok2 = r2.token;
  let r = await call("POST", "/auth/logout", { token: tok2, body: {} });
  ok(r.status === 200, "sign out this device");
  ok((await call("GET", "/api/me", { token: tok2 })).status === 401, "its token is dead");
  ok((await call("GET", "/api/me", { token: tok })).status === 200, "the other device still signed in");
  const r3 = (await mailLogin("janez.novak@gmail.com")).json;
  r = await call("POST", "/auth/logout", { token: r3.token, body: { all: true } });
  ok((await call("GET", "/api/me", { token: tok })).status === 401 && (await call("GET", "/api/me", { token: r3.token })).status === 401,
     "sign out everywhere kills every token");
}

console.log("session limits");
{
  freshIp();
  let last;
  for (let i = 0; i < 12; i++) { ip = "203.0.113." + i; last = await login(await mint()); }
  ok(env.DB.q("SELECT COUNT(*) AS n FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE a.google_sub = '1001'")[0].n === 10,
     "at most 10 sessions per account");
  tok = last.json.token;
  shift += 31 * 86400000;
  ok((await call("GET", "/api/me", { token: tok })).status === 401, "a 31-day-old session is refused");
  ip = "203.0.113.99";
  const fresh = await login(await mint());
  ok(fresh.status === 200, "signing in again works");
  ok(env.DB.q("SELECT COUNT(*) AS n FROM sessions WHERE expires <= ?", Date.now())[0].n === 0, "expired sessions deleted at sign-in");
  tok = fresh.json.token;
  ip = "198.51.100.7";
  const codes = [];
  for (let i = 0; i < 21; i++) codes.push((await login("bad.token.x")).status);
  ok(codes.slice(0, 20).every(c => c === 401) && codes[20] === 429, "21st Google sign-in from one IP in an hour: 429", codes.slice(-3));
}

console.log("Google rotates its key");
{
  freshIp();
  published = [await pub(k1, "k1"), await pub(k2, "k2")];
  ip = "198.51.100.9";
  ok((await login(await mint({}, { key: k2.privateKey, kid: "k2" }))).status === 401,
     "a new kid within a minute of the last fetch: refused, no refetch");
  shift += 61000;
  const before = jwksCalls;
  ip = "198.51.100.8";
  const r = await login(await mint({}, { key: k2.privateKey, kid: "k2" }));
  ok(r.status === 200 && jwksCalls === before + 1, "a new kid fetches the list again and signs in", { status: r.status, calls: jwksCalls - before });
  tok = r.json.token;
}

console.log("delete the account");
{
  freshIp();
  const now = Date.now();
  const jan = env.DB.q("SELECT customer_id FROM accounts WHERE email = 'janez.novak@gmail.com'")[0].customer_id;
  const code = await codeOf(tok);
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: undefined });
  ok((await pair({ v: 1, id: "HF-ABCDEF", code, key: fkey("9"), fw: "3.1.0" }, { sign: false })).status === 204, "(a feeder paired first)");
  let r = await call("POST", "/api/me/delete", { token: tok, body: { confirm: "someone@else.si" } });
  ok(r.status === 400 && r.json.error === "confirm", "wrong e-mail: refused");
  ok((await call("GET", "/api/me", { token: tok })).status === 200, "still there");
  r = await call("POST", "/api/me/delete", { token: tok, body: { confirm: "  Janez.Novak@gmail.com " } });
  ok(r.status === 200, "right e-mail: deleted");
  ok((await call("GET", "/api/me", { token: tok })).status === 401, "token dead");
  ok(env.DB.q("SELECT COUNT(*) AS n FROM accounts WHERE email = 'janez.novak@gmail.com'")[0].n === 0, "account row gone");
  ok(env.DB.q("SELECT * FROM customers WHERE id = ? OR email = 'janez.novak@gmail.com'", jan).length === 0, "name, phone, place and the e-mail gone");
  ok(env.DB.q("SELECT customer_id FROM devices WHERE id = 'HF-ABCDEF'")[0].customer_id === null &&
     env.DB.q("SELECT * FROM device_keys WHERE device_id = 'HF-ABCDEF'").length === 0, "its feeder let go, key forgotten");
  ok(env.DB.q("SELECT COUNT(*) AS n FROM login_codes WHERE email = 'janez.novak@gmail.com'")[0].n === 0, "its sign-in codes gone");
  ok(env.DB.q("SELECT COUNT(*) AS n FROM tickets")[0].n === 0, "its inquiry from the form gone too");
  ok(env.DB.q("SELECT COUNT(*) AS n FROM device_events WHERE device_id = 'HF-ABCDEF'")[0].n === 0, "and its feeder's update reports");
  ok(env.DB.q("SELECT d.id FROM devices d JOIN customers c ON c.id = d.customer_id WHERE c.email = 'petra@example.si'").length === 1,
     "the other customer's feeder (HF-0000EE) untouched");
  const again = await mailLogin("janez.novak@gmail.com");
  ok(again.status === 200 && again.json.me.name === "" && again.json.me.google === false && again.json.me.pair === "",
     "signing in later starts a fresh account", again.json.me);
  void now;
}

/* ---------- firmware 3.1: a paired feeder syncs (POST /device/sync) ---------- */
const WRAP_HEX = "7c".repeat(32);
const te = s => new TextEncoder().encode(s);
const hmacOf = async keyHex => crypto.subtle.importKey("raw", Buffer.from(keyHex, "hex"), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
/* A feeder as the firmware will be: its own key, a seq that only grows. */
function feeder(id, keyChar) { return { id, key: fkey(keyChar), seq: 0 }; }
async function sync(f, body = {}, { t = sec(), sig, id = f.id, raw, seq, sigIn } = {}) {
  const b = Object.assign({ v: 1, id: f.id, fw: "3.1.0", seq: seq !== undefined ? seq : ++f.seq }, body);
  const text = raw !== undefined ? raw : JSON.stringify(b);
  const k = await hmacOf(f.key);
  const s = sig || Buffer.from(await crypto.subtle.sign("HMAC", k, te(String(t) + "\n" + text))).toString("hex");
  const h = { "X-HF-Id": id, "X-HF-T": String(t), "X-HF-Sig": s };
  if (sigIn) h["X-HF-Sig-In"] = "body";               /* as firmware 3.1.0 asks: the modem cannot read headers */
  const r = await call("POST", "/device/sync", { raw: text, headers: h });
  if (sigIn) {                                        /* <json> "\n" <64 hex>: what the feeder reads */
    const cut = r.text.lastIndexOf("\n");
    r.bodySig = cut > 0 ? r.text.slice(cut + 1) : "";
    r.text = cut > 0 ? r.text.slice(0, cut) : r.text;
    try { r.json = JSON.parse(r.text); } catch { r.json = null; }
  }
  const got = r.headers.get("X-HF-Sig");
  r.signed = !!got && await crypto.subtle.verify("HMAC", k, Buffer.from(got, "hex"), te("r\n" + b.seq + "\n" + r.text));
  if (sigIn) r.signed = r.signed && /^[0-9a-f]{64}$/.test(r.bodySig) && r.bodySig === got;
  return r;
}
const pairF = async (f, code) => pair({ v: 1, id: f.id, code, key: f.key, fw: "3.1.0" });
/* pairs with a fresh code from the account and, when that worked, its owner confirms it */
const pairOk = async (f, token) => { const r = await pairF(f, await codeOf(token)); if (r.status === 204) await confirmOf(token, f.id); return r; };
const stateOf = id => JSON.parse(env.DB.q("SELECT state FROM device_state WHERE device_id = ?", id)[0].state);
const DEV_TABLES = ["device_access", "device_state", "device_samples", "device_log", "device_cfg", "device_cmds", "device_prefs",
                    "device_term", "device_wake", "device_fw"];

console.log("a paired feeder syncs");
{
  freshIp();
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: KEY_HEX, DEVICE_KEY_WRAP: undefined });
  const lov = (await mailLogin("lovec@example.si")).json;
  const f = feeder("HF-5A1B2C", "1");
  ok((await pairOk(f, lov.token)).status === 204, "(paired while the Worker has no DEVICE_KEY_WRAP)");
  let r = await sync(f);
  ok(r.status === 503 && r.text.trim() === "config", "no DEVICE_KEY_WRAP: 503 config", r.text);
  env = Object.assign({}, env, { DEVICE_KEY_WRAP: "abc" });
  ok((await sync(f)).status === 503 && (await pairOk(f, lov.token)).status === 503, "a DEVICE_KEY_WRAP that is not 64 hex: 503 for sync and pair");
  env = Object.assign({}, env, { DEVICE_KEY_WRAP: WRAP_HEX });
  r = await sync(f);
  ok(r.status === 403 && r.text.trim() === "pair", "paired before the secret existed: 403 pair", r.text);
  ok((await pairOk(f, lov.token)).status === 204, "pairs again (same code, same key)");
  const kr = env.DB.q("SELECT key_enc FROM device_keys WHERE device_id = ?", f.id)[0];
  ok(/^1\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{60,}$/.test(kr.key_enc) && !kr.key_enc.includes(f.key), "key kept encrypted (key_enc), never as is", kr);
  ok(env.DB.q("SELECT role FROM device_access WHERE device_id = ?", f.id).map(x => x.role).join() === "owner", "the account is its owner (device_access)");

  r = await sync(feeder("HF-000777", "2"));
  ok(r.status === 403 && r.text.trim() === "pair", "a feeder nobody paired: 403 pair", r.text);
  r = await sync(f, {}, { sig: "00".repeat(32) });
  ok(r.status === 401 && r.text.trim() === "signature", "wrong signature: 401", r.text);
  r = await sync(Object.assign({}, f, { key: fkey("3") }));
  ok(r.status === 401 && r.text.trim() === "signature", "signed with another key (DEVICE_REPORT_KEY is not enough): 401", r.text);
  r = await sync(f, {}, { t: sec() - 700 });
  ok(r.status === 401 && r.text.trim() === "time", "a clock 11 min off: 401 time", r.text);
  for (const [opt, why] of [[{ id: "HF-5a1b2c" }, "id"], [{ t: "x" }, "time"]]) {
    r = await sync(f, {}, opt);
    ok(r.status === 400 && r.text.trim() === why, "header " + JSON.stringify(opt) + ": 400 " + why, r.text);
  }
  for (const [body, why] of [[{ v: 2 }, "version"], [{ id: "HF-5A1B2D" }, "id"], [{ fw: "" }, "fw"], [{ state: [] }, "state"],
                             [{ ev: {} }, "ev"], [{ ack: { rev: "1" } }, "ack"], [{ done: "x" }, "done"]]) {
    r = await sync(f, body);
    ok(r.status === 400 && r.text.trim() === why, "body " + JSON.stringify(body) + ": 400 " + why, r.text);
  }
  r = await sync(f, {}, { raw: "{not json" });
  ok(r.status === 400 && r.text.trim() === "json", "not JSON: 400", r.text);
  r = await sync(f, {}, { raw: "x".repeat(16385) });
  ok(r.status === 413, "over 16 KB: 413", r.status);
  ok(env.DB.rows("device_state") === 0, "nothing kept from a refused call");

  /* the first good exchange */
  const t0 = sec();
  const state = { "batt.pct": 81, "batt.v": 3.95, "feed.pct": 64, "sig.pct": 70, "sched.mode": "dusk", "sys.name": "Krmilnica dolina",
                  "owner.name": "Janez", "owner.phone": "+38641000000", "sim.msisdn": "+38641999999", "sim.pin_set": true,
                  "persons.count": 2, "ap.password_set": true, "gnss.home_dist": 12, "dev.unlocked": false,
                  "gnss.lat": 46.05, "gnss.lon": 14.5, "cloud.share_pos": false, "Bad Key": 1, "x": 2 };
  const ev = [{ n: 40, t: t0 - 3600, k: "feed", ms: 3000, fs: 2.4, why: "sched", end: "ok", lat: 46.05 },
              { n: 41, t: t0 - 60, k: "jam" },
              { n: 42, t: t0, k: "pos", lat: 46.05, lon: 14.5 }];
  r = await sync(f, { state, ev });
  ok(r.status === 200 && r.signed, "200, the answer signed with the feeder's key", r.text);
  const a = r.json;
  ok(a.v === 1 && a.seq === f.seq && Math.abs(a.t - sec()) <= 1 && a.ev_ok === 42 && Array.isArray(a.cmd) && a.cmd.length === 0 &&
     a.cfg === undefined && a.next_s === 1800, "answer: time, seq, ev_ok 42, no cfg, no commands, next in 30 min", a);
  const st = stateOf(f.id);
  ok(st["batt.pct"] === 81 && st["sys.name"] === "Krmilnica dolina" && st["sched.mode"] === "dusk", "state kept", st);
  ok(["owner.name", "owner.phone", "sim.pin_set", "persons.count", "ap.password_set", "gnss.home_dist", "dev.unlocked",
      "Bad Key", "x"].every(k => !(k in st)), "personal and developer keys dropped", Object.keys(st));
  /* (V3 step 236, owner) the feeder SIM's own number is shown; the owner's is not */
  ok(st["sim.msisdn"] === "+38641999999" && !("owner.phone" in st), "(step 236) the feeder's own number kept, the owner's dropped", st["sim.msisdn"]);
  ok(!("gnss.lat" in st) && !("gnss.lon" in st), "no position while the feeder does not share it");
  const log = env.DB.q("SELECT n, t, k, d FROM device_log WHERE device_id = ? ORDER BY n", f.id);
  ok(log.length === 2 && log[0].k === "feed" && log[0].t === t0 - 3600 && JSON.parse(log[0].d).fs === 2.4 && !("lat" in JSON.parse(log[0].d)) &&
     log[1].k === "jam", "events kept; the pos event and a stray lat dropped", log);
  const smp = env.DB.q("SELECT * FROM device_samples WHERE device_id = ?", f.id);
  ok(smp.length === 1 && smp[0].batt_pct === 81 && smp[0].batt_mv === 3950 && smp[0].feed_pct === 64 && smp[0].sig_pct === 70,
     "one sample for the charts", smp);
  const dv = env.DB.q("SELECT fw, last_ev, batt FROM devices WHERE id = ?", f.id)[0];
  ok(dv.last_ev === "sync" && dv.batt === 81, "the device list sees the contact", dv);

  /* replay and resend */
  r = await sync(f, { state }, { seq: f.seq });
  ok(r.status === 409 && r.signed && r.json.seq === f.seq, "the same seq again: 409, signed, with the last seq", r.text);
  r = await sync(f, { ev: ev.slice(0, 2).concat([{ n: 43, t: 0, k: "refill" }]) });
  const log2 = env.DB.q("SELECT n, t FROM device_log WHERE device_id = ? ORDER BY n", f.id);
  ok(r.status === 200 && r.json.ev_ok === 43 && log2.length === 3 && log2[2].t >= t0, "events sent twice kept once; t 0 = time received", log2);
  ok(stateOf(f.id)["batt.pct"] === 81 && env.DB.rows("device_samples") === 1, "no state in the call: the last one stays, no sample");
  r = await sync(f, { state }, { t: 0 });
  ok(r.status === 200, "X-HF-T 0 (no clock yet): taken", r.text);
  r = await sync(f, { state }, { t: 0, sigIn: true });
  ok(r.status === 200 && r.signed && r.json && r.json.seq === f.seq && /^text\/plain/.test(r.headers.get("Content-Type")),
     "as firmware 3.1.0 asks (X-HF-T 0, X-HF-Sig-In: body): the signature also as the body's last line", r.text);
  r = await sync(f, { state }, { t: 0, seq: f.seq, sigIn: true });
  ok(r.status === 409 && r.signed && r.json.seq === f.seq, "... and on a signed 409", r.text);

  /* sharing the position */
  r = await sync(f, { state: Object.assign({}, state, { "cloud.share_pos": true }), ev: [{ n: 44, k: "pos", lat: 46.06, lon: 14.51 }] });
  const st2 = stateOf(f.id);
  ok(r.status === 200 && st2["gnss.lat"] === 46.05 && st2["cloud.share_pos"] === true, "shares the position: kept", st2);
  ok(env.DB.q("SELECT d FROM device_log WHERE device_id = ? AND k = 'pos'", f.id).length === 1, "and the pos event");
  r = await sync(f, { state: Object.assign({}, state, { "cloud.sync_min": 60 }) });
  ok(r.json.next_s === 3600 && !("gnss.lat" in stateOf(f.id)) &&
     env.DB.q("SELECT COUNT(*) AS n FROM device_log WHERE device_id = ? AND k = 'pos'", f.id)[0].n === 0,
     "stops sharing: the position and its history go at once; next_s from cloud.sync_min", r.json);

  /* settings from the portal (W2 writes device_cfg; here by hand) */
  env.DB.exec("INSERT INTO device_cfg (device_id, rev, want, changed) VALUES ('HF-5A1B2C', 1, " +
              "'{\"sched.run_ms\":[4000,1],\"owner.phone\":[\"+386\",1],\"geo.radius_m\":[5,1],\"sys.name\":[\"Jasa\",1]}', 0)");
  r = await sync(f);
  ok(r.status === 200 && r.signed && JSON.stringify(r.json.cfg) === JSON.stringify({ rev: 1, set: { "sched.run_ms": 4000, "sys.name": "Jasa" } }),
     "cfg rev 1: only keys the cloud may set, with values the feeder takes", r.json.cfg);
  r = await sync(f);
  ok(r.json.cfg && r.json.cfg.rev === 1, "sent again until the feeder acknowledges it");
  r = await sync(f, { ack: { rev: 1, ok: ["sched.run_ms"], bad: { "sys.name": "too long", "owner.phone": "x" } } });
  const cf = env.DB.q("SELECT acked_rev, ack FROM device_cfg WHERE device_id = ?", f.id)[0];
  ok(r.json.cfg === undefined && cf.acked_rev === 1 && JSON.stringify(JSON.parse(cf.ack)) === JSON.stringify({ ok: ["sched.run_ms"], bad: { "sys.name": "too long" } }),
     "acknowledged: no more cfg; what it took and refused kept for the portal", cf);
  env.DB.exec("UPDATE device_cfg SET rev = 2, want = '{\"sched.run_ms\":[4000,1],\"sys.name\":[\"Jasa\",1],\"cloud.share_pos\":[true,2]}' WHERE device_id = 'HF-5A1B2C'");
  r = await sync(f, { ack: { rev: 5 } });
  ok(JSON.stringify(r.json.cfg) === JSON.stringify({ rev: 2, set: { "cloud.share_pos": true } }) &&
     env.DB.q("SELECT acked_rev FROM device_cfg")[0].acked_rev === 1,
     "rev 2 sends only what changed since rev 1; an ack for a rev that never was is ignored", r.json.cfg);

  /* commands */
  const mk = (c, exp) => env.DB.q("INSERT INTO device_cmds (device_id, cmd, args, created, expires) VALUES (?,?,?,?,?) RETURNING id",
                                  f.id, c, "{\"s\":3}", sec(), exp)[0].id;
  const c1 = mk("feed.now", sec() + 3600), c2 = mk("gnss.fix", sec() - 1);
  r = await sync(f);
  const cmdOf = id => env.DB.q("SELECT status, result FROM device_cmds WHERE id = ?", id)[0];
  ok(r.json.cmd.length === 1 && r.json.cmd[0].id === c1 && r.json.cmd[0].c === "feed.now" && r.json.cmd[0].a.s === 3 &&
     cmdOf(c1).status === "sent" && cmdOf(c2).status === "expired", "a waiting command goes out (sent); an old one expires", r.json.cmd);
  r = await sync(f);
  ok(r.json.cmd.length === 1 && r.json.cmd[0].id === c1, "sent again until done (the feeder skips an id it ran)");
  r = await sync(f, { done: [{ id: c1, ok: true, r: "3 s" }, { id: c2, ok: false }, { id: 999, ok: true }] });
  ok(r.json.cmd.length === 0 && cmdOf(c1).status === "ok" && cmdOf(c1).result === "3 s" && cmdOf(c2).status === "fail",
     "done: ok / fail kept, not sent again", [cmdOf(c1), cmdOf(c2)]);

  /* paired, but its owner has not confirmed it yet */
  const w = feeder("HF-0000C0", "6");
  ok((await pairF(w, await codeOf(lov.token))).status === 204 && (r = await sync(w)).status === 403 && r.text.trim() === "confirm",
     "paired but not confirmed: 403 confirm", r && r.text);
  ok((await confirmOf(lov.token, w.id)).status === 200 && (await sync(w)).status === 200, "confirmed: it syncs");

  /* someone else's feeder ID with this feeder's key does not get in */
  const g = feeder("HF-0000C1", "4");
  ok((await pairOk(g, lov.token)).status === 204, "(a second feeder)");
  r = await sync(Object.assign({}, g, { key: f.key }));
  ok(r.status === 401, "another feeder's key: 401", r.text);
  ok((await sync(g)).status === 200, "its own key: 200");

  /* sold on: the history stays behind */
  const nov = (await mailLogin("novi@example.si")).json;
  ok((await pairOk(f, nov.token)).status === 204, "the feeder moves to another account");
  const left = DEV_TABLES.map(t => t + "=" + env.DB.q("SELECT COUNT(*) AS n FROM " + t + " WHERE device_id = ?", f.id)[0].n).join(" ");
  ok(left === "device_access=1 device_state=0 device_samples=0 device_log=0 device_cfg=0 device_cmds=0 device_prefs=0 " +
              "device_term=0 device_wake=0 device_fw=0" &&
     env.DB.q("SELECT account_id FROM device_access WHERE device_id = ?", f.id)[0].account_id ===
     env.DB.q("SELECT id FROM accounts WHERE email = 'novi@example.si'")[0].id, "the new owner starts from nothing", left);
  r = await sync(f);
  ok(r.status === 200 && r.json.ev_ok === -1, "it syncs on (same key), from nothing", r.json);
  /* the owner removes it: its data goes with it */
  r = await call("POST", "/api/me/unpair", { token: lov.token, body: { id: f.id } });
  ok(r.status === 200 && env.DB.q("SELECT COUNT(*) AS n FROM device_state WHERE device_id = ?", f.id)[0].n === 1, "the old owner cannot remove it");
  r = await call("POST", "/api/me/unpair", { token: nov.token, body: { id: f.id } });
  ok(r.status === 200 && DEV_TABLES.every(t => env.DB.q("SELECT COUNT(*) AS n FROM " + t + " WHERE device_id = ?", f.id)[0].n === 0),
     "the owner removes it: everything about it gone");
  ok((await sync(f)).status === 403, "and it is refused (403 pair) until paired again");
  /* the account is deleted: its feeders' data goes */
  r = await call("POST", "/api/me/delete", { token: lov.token, body: { confirm: "lovec@example.si" } });
  ok(r.status === 200 && DEV_TABLES.every(t => env.DB.q("SELECT COUNT(*) AS n FROM " + t + " WHERE device_id = ?", g.id)[0].n === 0),
     "deleting the account deletes its feeders' data");

  /* a loop: 90 an hour (30 until 3.2.2, which looks every 2 min while awake) */
  const h = feeder("HF-0000C2", "5");
  ok((await pairOk(h, nov.token)).status === 204, "(a third feeder)");
  const codes = [];
  for (let i = 0; i < 91; i++) codes.push((await sync(h)).status);
  ok(codes.slice(0, 90).every(c => c === 200) && codes[90] === 429, "91st sync in an hour: 429", codes.slice(-2));
  r = await sync(h, {}, { raw: "" });
  ok(r.status === 413, "empty body: 413");
  r = await call("GET", "/device/sync");
  ok(r.status === 405 && !r.headers.get("Access-Control-Allow-Origin"), "GET: 405, no CORS");
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: undefined, DEVICE_KEY_WRAP: undefined });
}

console.log("the portal reads and steers a feeder");
{
  freshIp();
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: KEY_HEX, DEVICE_KEY_WRAP: WRAP_HEX });
  const own = (await mailLogin("lastnik@example.si")).json;
  const oth = (await mailLogin("sosed@example.si")).json;
  const f = feeder("HF-0000E1", "7");
  ok((await pairOk(f, own.token)).status === 204, "(paired)");
  const api = (m, p, body, who = own) => call(m, p, { token: who.token, body });
  const P = "/api/device/" + f.id;
  ok((await call("GET", "/api/devices")).status === 401, "signed out: 401");
  let r = await api("GET", "/api/devices");
  ok(r.status === 200 && r.json.devices.length === 1 && r.json.devices[0].id === f.id && r.json.devices[0].role === "owner" &&
     r.json.devices[0].seen === null && r.json.devices[0].name === "", "the list: paired, no contact yet", r.json);
  const base = { "batt.pct": 90, "batt.v": 4.1, "feed.pct": 80, "sig.pct": 60, "sys.name": "Krmilnica jasa",
                 "cloud.share_pos": true, "gnss.lat": 46.1, "gnss.lon": 14.6 };
  for (let i = 0; i < 6; i++) {                      // six contacts, an hour apart
    r = await sync(f, { state: Object.assign({}, base, { "batt.pct": 90 - i }), ev: [{ n: i, t: sec(), k: "feed", ms: 3000, fs: 3 }] });
    shift += 3600000;
  }
  ok(r.status === 200, "(six contacts)", r.text);
  r = await api("GET", "/api/devices");
  const it = r.json.devices[0];
  ok(it.name === "Krmilnica jasa" && it.batt === 85 && it.feed === 80 && it.sig === 60 && JSON.stringify(it.pos) === "[46.1,14.6]" &&
     it.seen > 0 && it.fw === "3.1.0" && it.cmds === 0 && it.cfg_pending === false, "the list: name, battery, hopper, signal, shared position", it);
  ok((await api("GET", "/api/devices", undefined, oth)).json.devices.length === 0, "another account's list: empty");
  ok(it.sig_last === 60 && it.lvl === null && it.cal === null, "(step 226) the list: the last signal, no level learned, the sensor not reported", it);
  {                                                  // (step 226) a contact that read 0 signal and an unset hopper sensor
    const g = feeder("HF-0000E9", "9"), tri = (await mailLogin("tretji@example.si")).json;
    ok((await pairOk(g, tri.token)).status === 204, "(paired a second feeder)");
    await sync(g, { state: { "batt.pct": 70, "sig.pct": 55, "feed.pct": 0, "feed.sensor_ok": false } });
    shift += 3600000;
    await sync(g, { state: { "batt.pct": 69, "sig.pct": 0, "feed.pct": 0, "feed.sensor_ok": false, "feed.level_pct": 40 } });
    shift += 3600000;
    const x = (await call("GET", "/api/devices", { token: tri.token })).json.devices[0];
    ok(x.sig === 0 && x.sig_last === 55 && x.cal === false && x.lvl === 40, "(step 226) a 0 signal: the list also gives the last one above 0; the sensor not set says so", x);
    const gs = (await call("GET", "/api/device/HF-0000E9?days=7", { token: tri.token })).json.samples || [];
    ok(gs.length > 0 && gs.every(r => r[4] !== 0) && gs.some(r => r[4] === 55), "(step 228) a 0 signal is kept as not measured: the chart never shows 0 for it", gs);
  }
  r = await api("GET", P, undefined, oth);
  ok(r.status === 404 && r.json.error === "device", "another account opens it: 404, as for no feeder", r.json);
  ok((await api("GET", "/api/device/HF-FFFFFF")).status === 404, "a feeder that does not exist: 404");
  r = await api("GET", P + "?days=7");
  const dt = r.json;
  ok(r.status === 200 && dt.role === "owner" && dt.state["sys.name"] === "Krmilnica jasa" && dt.syncs === 6 && dt.days === 7,
     "detail: state, contacts", { role: dt.role, syncs: dt.syncs });
  ok(dt.log.length === 6 && dt.log[0].n === 0 && dt.log[5].n === 5 && dt.log[5].d.fs === 3, "detail: events, oldest first", dt.log);
  ok(dt.samples.length === 6 && dt.samples[0][1] === 90 && dt.samples[5][1] === 85 && dt.samples[0][2] === 4100 && dt.samples[0][3] === 80,
     "detail: one sample per contact [t, %, mV, hopper, signal]", dt.samples);
  ok(dt.writable.includes("sched.run_ms") && !dt.writable.includes("owner.phone") && dt.commands.join() === "feed.now,feed.stop,gnss.fix,sync,sys.reboot,fw.update,log.get,live,hop.fill,svc.report",
     "detail: what may be set and sent (3.2: restart, update, log, live; 3.3: hopper filled)", dt.commands);
  r = await api("GET", P + "?days=30");
  ok(r.json.samples.length >= 3 && r.json.samples.length < 6 && r.json.days === 30, "30 days: samples averaged per 2 h", r.json.samples);
  ok((await api("GET", P + "?days=0")).json.days === 1 && (await api("GET", P + "?days=x")).json.days === 30 &&
     (await api("GET", P + "?days=9999")).json.days === 400, "days kept within 1-400");

  /* settings */
  r = await api("POST", P + "/cfg", { set: { "owner.phone": "+38641000000" } });
  ok(r.status === 400 && r.json.error === "value" && r.json.key === "owner.phone", "a key the cloud may not set: 400", r.json);
  r = await api("POST", P + "/cfg", { set: { "sched.run_ms": 4000, "geo.radius_m": 5 } });
  ok(r.status === 400 && r.json.key === "geo.radius_m" && env.DB.rows("device_cfg") === 0, "one bad value: nothing saved", r.json);
  for (const body of [{}, { set: {} }, { set: [] }]) ok((await api("POST", P + "/cfg", body)).status === 400, "cfg " + JSON.stringify(body) + ": 400");
  r = await api("POST", P + "/cfg", { set: { "sched.run_ms": 4000, "sys.name": "Jasa" } });
  ok(r.status === 200 && r.json.cfg.rev === 1 && r.json.cfg.pending.join() === "sched.run_ms,sys.name" && r.json.cfg.want["sys.name"] === "Jasa",
     "saved: rev 1, both pending", r.json.cfg);
  ok((await api("POST", P + "/cfg", { set: { "sys.name": "X" } }, oth)).status === 404, "another account cannot set it");
  ok((await api("GET", "/api/devices")).json.devices[0].cfg_pending === true, "the list shows it pending");
  r = await sync(f);
  ok(JSON.stringify(r.json.cfg) === JSON.stringify({ rev: 1, set: { "sched.run_ms": 4000, "sys.name": "Jasa" } }), "the feeder gets it", r.json.cfg);
  r = await sync(f, { ack: { rev: 1, ok: ["sched.run_ms", "sys.name"] } });
  let cfg = (await api("GET", P)).json.cfg;
  ok(cfg.acked_rev === 1 && cfg.pending.length === 0 && cfg.ack.ok.length === 2, "acknowledged: nothing pending", cfg);
  r = await api("POST", P + "/cfg", { set: { "sys.name": "Jasa 2" } });
  ok(r.json.cfg.rev === 2 && r.json.cfg.pending.join() === "sys.name" && r.json.cfg.want["sched.run_ms"] === 4000, "a second change: only it pending", r.json.cfg);
  ok(JSON.stringify((await sync(f)).json.cfg) === JSON.stringify({ rev: 2, set: { "sys.name": "Jasa 2" } }), "and only it goes to the feeder");

  /* commands */
  r = await api("POST", P + "/cmd", { c: "reboot" });
  ok(r.status === 400 && r.json.error === "cmd", "an unknown command: 400", r.json);
  r = await api("POST", P + "/cmd", { c: "feed.now", a: { s: 30 } });
  ok(r.status === 400 && r.json.error === "args", "feed.now 30 s: 400 (1-20 s)", r.json);
  ok((await api("POST", P + "/cmd", { c: "sync", a: { x: 1 } })).json.error === "args", "arguments a command does not take: 400");
  r = await api("POST", P + "/cmd", { c: "feed.now", a: { s: 3 } });
  const cid = r.json.cmds[0].id;
  ok(r.status === 200 && r.json.cmds[0].c === "feed.now" && r.json.cmds[0].status === "wait" && r.json.cmds[0].expires - r.json.cmds[0].created === 3600,
     "Nahrani zdaj: waiting, an hour to live", r.json.cmds[0]);
  r = await sync(f);
  ok(r.json.cmd.length === 1 && r.json.cmd[0].id === cid && r.json.cmd[0].a.s === 3, "the feeder gets it");
  ok((await api("GET", P)).json.cmds[0].status === "sent", "the portal sees it sent");
  await sync(f, { done: [{ id: cid, ok: true }] });
  ok((await api("GET", P)).json.cmds[0].status === "ok", "and done");
  const codes = [];
  for (let i = 0; i < 9; i++) codes.push((await api("POST", P + "/cmd", { c: "feed.stop" })).status);
  ok(codes.slice(0, 8).every(c => c === 200) && codes[8] === 429, "at most 8 waiting: the 9th 429 queue", codes);
  const last = (await api("GET", P)).json.cmds[0].id;
  r = await api("POST", P + "/cancel", { id: last });
  ok(r.status === 200 && r.json.cmds[0].status === "cancelled", "cancel a waiting one", r.json.cmds[0]);
  ok((await api("POST", P + "/cancel", { id: last })).status === 409 && (await api("POST", P + "/cancel", { id: cid })).status === 409,
     "cancel one cancelled or done: 409");
  ok((await sync(f)).json.cmd.length === 7, "the feeder gets the 7 still waiting");

  /* portal-only notes */
  r = await api("POST", P + "/prefs", { g_per_10s: 120 });
  ok(r.status === 200 && r.json.prefs.g_per_10s === 120, "grams in 10 s saved", r.json);
  ok((await api("GET", "/api/devices")).json.devices[0].prefs.g_per_10s === 120, "the list carries it");
  for (const body of [{ g_per_10s: -1 }, { g_per_10s: "120" }, { x: 1 }, {}])
    ok((await api("POST", P + "/prefs", body)).status === 400, "prefs " + JSON.stringify(body) + ": 400");
  r = await api("POST", P + "/prefs", { g_per_10s: null });
  ok(r.status === 200 && !("g_per_10s" in r.json.prefs), "null removes it");

  /* a member (sharing, later): reads, does not steer */
  const othId = env.DB.q("SELECT id FROM accounts WHERE email = 'sosed@example.si'")[0].id;
  env.DB.exec("INSERT INTO device_access (device_id, account_id, role, since) VALUES ('" + f.id + "', " + othId + ", 'member', 1)");
  r = await api("GET", P, undefined, oth);
  ok(r.status === 200 && r.json.role === "member" && r.json.log.length === 6, "a member reads it", r.json.role);
  r = await api("POST", P + "/cfg", { set: { "sys.name": "Moja" } }, oth);
  ok(r.status === 403 && r.json.error === "role", "a member's setting: 403 role", r.json);
  ok((await api("POST", P + "/cmd", { c: "feed.now" }, oth)).status === 403, "a member's command: 403");
  r = await api("POST", P + "/prefs", { g_per_10s: 95 }, oth);
  ok(r.status === 200 && (await api("GET", "/api/devices")).json.devices[0].prefs.g_per_10s === undefined, "a member's notes are his own");
  r = await call("POST", "/api/me/unpair", { token: oth.token, body: { id: f.id } });
  ok(env.DB.q("SELECT role FROM device_access WHERE device_id = ?", f.id).map(x => x.role).join() === "owner" &&
     env.DB.q("SELECT COUNT(*) AS n FROM device_state WHERE device_id = ?", f.id)[0].n === 1, "a member leaving takes nothing from the owner");
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: undefined, DEVICE_KEY_WRAP: undefined });
}

console.log("the simulator does what firmware 3.1 must (tools/hf-sim.mjs)");
{
  freshIp();
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: KEY_HEX, DEVICE_KEY_WRAP: WRAP_HEX });
  const own = (await mailLogin("simulator@example.si")).json;
  const send = async (p, headers, raw) => {
    const r = await call("POST", p, { raw, headers });
    return { status: r.status, text: r.text, sig: r.headers.get("X-HF-Sig") };
  };
  const api = (m, p, body) => call(m, p, { token: own.token, body });
  const f = new SimFeeder(newFeeder("HF-00051A"), send);
  const P = "/api/device/HF-00051A";
  ok(/^[0-9a-f]{64}$/.test(f.s.key) && f.s.seq === 0 && !f.s.clock, "a new feeder: its own key, seq 0, no clock");
  let r = await new SimFeeder(newFeeder("HF-00051B"), send).pair(await codeOf(own.token));
  ok(!r.ok && r.status === 401, "pairing without the report key: refused", r);
  r = await f.pair(await codeOf(own.token), KEY_HEX);
  ok(r.ok && f.s.paired, "pairs with the account's code", r);
  const pend = (await call("GET", "/api/me", { token: own.token })).json.devices.find(x => x.id === "HF-00051A");
  ok(pend && pend.pending && pend.check === r.check, "the simulator's check number is the portal's", [r.check, pend]);
  ok((await f.sync()).confirm === true, "before the owner confirms: sync says confirm");
  ok((await confirmOf(own.token, "HF-00051A")).status === 200, "(the owner confirms it)");
  f.feed(3000, "app");
  ok(f.s.ev.length === 1 && f.s.ev[0].t === 0, "(a feeding before it has the time: t = 0)");
  r = await f.sync();
  ok(r.ok && r.ev_ok === 0 && f.s.ev.length === 0 && f.s.clock && Math.abs(f.s.skew) < 5 && r.next_s === 1800,
     "first exchange: the event taken and dropped, the clock from the signed answer", r);
  ok((await api("POST", P + "/cfg", { set: { "sched.run_ms": 5000, "cloud.share_pos": true } })).status === 200 &&
     (await api("POST", P + "/cmd", { c: "feed.now", a: { s: 4 } })).status === 200, "(the owner changes two settings and feeds now)");
  r = await f.sync();
  ok(r.ok && r.cfg && r.cfg.ok.join() === "sched.run_ms,cloud.share_pos" && f.s.cfg["sched.run_ms"] === 5000 &&
     r.cmd.length === 1 && r.cmd[0].ok && f.s.ev.length === 1 && f.s.ev[0].why === "cloud" && f.s.ev[0].ms === 4000 && r.again,
     "the settings applied, the command run once, both to report", r);
  r = await f.sync();
  ok(r.ok && !r.cfg && r.cmd.length === 0 && !f.s.ack && f.s.done.length === 0 && !r.again, "reported; nothing comes twice", r);
  let dt = (await api("GET", P + "?days=7")).json;
  ok(dt.cfg.pending.length === 0 && dt.cfg.acked_rev === dt.cfg.rev && dt.cfg.ack.ok.length === 2 && dt.cmds[0].status === "ok" &&
     dt.log.some(e => e.k === "feed" && e.d.why === "cloud" && e.d.ms === 4000) && typeof dt.state["gnss.lat"] === "number",
     "the portal: settings confirmed, the command done, its feeding, the position now shared", { cfg: dt.cfg, cmds: dt.cmds });
  const seqNow = f.s.seq;
  f.s.seq = 1;                                       // an NVS restore brought an old seq back
  r = await f.sync();
  ok(r.ok && f.s.seq === seqNow + 1, "an old seq: the signed 409 puts it right and the exchange goes through", { r, seq: f.s.seq });
  f.s.skew = 3600;                                   // the clock an hour ahead
  r = await f.sync();
  ok(r.ok && Math.abs(f.s.skew) < 5 && f.s.clock, "a clock an hour off: 401 time, again with 0, then the cloud's time", r);
  ok((await api("POST", P + "/cfg", { set: { "motor.speed_pct": 60 } })).status === 200, "(another setting)");
  const forged = new SimFeeder(f.s, async (...a) => Object.assign(await send(...a), { sig: "00".repeat(32) }));
  r = await forged.sync();
  ok(!r.ok && r.why === "unsigned" && f.s.cfg["motor.speed_pct"] === 100, "an answer with a wrong signature: nothing applied", r);
  r = await f.sync();
  ok(r.ok && r.cfg && f.s.cfg["motor.speed_pct"] === 60, "the next good answer brings it again", r);
  /* (2026-12-14) The owner's "Nahrani 3 s ... NI USPELO" on HF-975738: its jam flag was set
     (a dead motor booster), so firmware 3.1 refused the feeding and said why - and the
     portal showed only "ni uspelo". Feeder -> Worker -> the portal's own words. */
  f.s.jam = true;
  ok((await api("POST", P + "/cmd", { c: "feed.now", a: { s: 3 } })).status === 200, "(Nahrani 3 s while the feeder is jammed)");
  const fedBefore = f.s.ev.length;
  r = await f.sync();
  ok(r.ok && r.cmd.length === 1 && r.cmd[0].ok === false && r.cmd[0].r === JAM_WHY && f.s.ev.length === fedBefore,
     "a jammed feeder refuses it with the firmware's words, nothing fed", r);
  r = await f.sync();
  dt = (await api("GET", P)).json;
  const jc = dt.cmds.find(x => x.c === "feed.now" && x.a.s === 3);
  ok(jc && jc.status === "fail" && jc.result === JAM_WHY && dt.state["calib.motor_stuck"] === true,
     "the portal reads status fail, the reason, and the jam in the state", jc);
  const shown = portalCmdState(jc);
  ok(shown.label === "napaka" && shown.cls === "bad" && /zagozden/.test(shown.why) && /Počisti napako/.test(shown.why) && /SMS KALIBRIRAJ/.test(shown.why),
     "the portal shows NAPAKA with the reason (it showed only 'ni uspelo')", shown);
  f.s.jam = false;
  ok((await api("POST", P + "/cmd", { c: "feed.now", a: { s: 3 } })).status === 200, "(the jam cleared, Nahrani 3 s again)");
  await f.sync(); await f.sync();
  const okc = (await api("GET", P)).json.cmds[0];
  ok(okc.status === "ok" && okc.result === "3 s" && portalCmdState(okc).label === "izvedeno · 3 s", "then IZVEDENO · 3 s", okc);
  ok(portalCmdState({ status: "expired", result: null }).label === "poteklo" && portalCmdState({ status: "sent" }).label === "poslano" &&
     portalCmdState({ status: "wait" }).label === "čaka" && portalCmdState({ status: "fail", result: null }).why === "Krmilnik ni sporočil razloga.",
     "ČAKA / POSLANO / POTEKLO, and NAPAKA without a reason says so");
  /* (2026-12-15) The owner set 16:27 in the portal ("čaka na krmilnik"). The firmware's
     session sends the state in its FIRST request only and the ack in the next, so the
     Worker kept the state from before the change: once nothing was pending, the portal
     showed the old time again until the next exchange (30 min). The simulator now runs
     sessions as the firmware does (3.1.2: no state after the first request). */
  ok(f.s.cfg["sched.time_local"] === "17:30", "(the feeder feeds at 17:30)");
  ok((await api("POST", P + "/cfg", { set: { "sched.time_local": "16:27" } })).status === 200, "(the owner sets 16:27 in the portal)");
  dt = (await api("GET", P)).json;
  ok(dt.cfg.pending.join() === "sched.time_local" && portalCfgVal(dt, "sched.time_local") === "16:27",
     "before the feeder's next contact: pending, the portal shows 16:27", dt.cfg);
  let ses = await f.session(false);
  ok(ses.length === 2 && ses[0].cfg && ses[0].cfg.ok.join() === "sched.time_local" && f.s.cfg["sched.time_local"] === "16:27",
     "a 3.1.2 session: the first request brings it, the feeder takes it, the second carries the ack (no state)", ses);
  dt = (await api("GET", P)).json;
  ok(dt.cfg.pending.length === 0 && portalCfgVal(dt, "sched.time_local") === "16:27" && dt.state["sched.time_local"] === "16:27",
     "taken: nothing pending and the portal still shows 16:27, not the old 17:30", { cfg: dt.cfg, state: dt.state["sched.time_local"] });
  ok((await api("POST", P + "/cfg", { set: { "sched.time_local": "06:05" } })).status === 200, "(and 06:05)");
  ses = await f.session(true);
  dt = (await api("GET", P)).json;
  ok(ses.length === 2 && dt.cfg.pending.length === 0 && portalCfgVal(dt, "sched.time_local") === "06:05" &&
     dt.state["next.at"] === f.nextFeed(f.now()),
     "a 3.1.3 session sends the state again after taking it: the portal has the feeder's own values, its next feeding too", ses);
  const hp = portal(), sNow = Math.floor(Date.now() / 1000);
  ok(!hp.fwAtLeast({ fw: "3.1.2" }, "3.1.3") && hp.fwAtLeast({ fw: "3.1.3" }, "3.1.3") && hp.fwAtLeast({ fw: "3.1.10" }, "3.1.3") &&
     hp.fwAtLeast({ fw: "3.2.0" }, "3.1.3") && !hp.fwAtLeast({ fw: "" }, "3.1.3") && !hp.fwAtLeast({ fw: "2.9.9" }, "3.1.3"),
     "the SMS tip only for 3.1.3 and newer (an SMS makes it call the portal from 3.1.3 on)");
  ok(hp.nextCall({ seen: sNow - 60 }, { state: { "cloud.sync_min": 30 } }) === sNow - 60 + 1800 &&
     hp.nextCall({ seen: sNow - 4000 }, { state: { "cloud.sync_min": 30 } }) === null && hp.nextCall({}, {}) === null,
     "'predvidoma do' = last contact + its interval; overdue or never seen: no time promised");
  /* Napredno (firmware 3.2, plan task 5): the portal's helpers */
  ok(hp.fwAtLeast({ fw: "3.2.0" }, "3.2.0") && !hp.fwAtLeast({ fw: "3.1.3" }, "3.2.0") && hp.fwAtLeast({ fw: "3.2.0-test1" }, "3.2.0"),
     "Napredno's commands only for firmware 3.2.0 and newer");
  const up = { c: "fw.update", a: { v: "3.2.1", f: "HuntersFeeder-3.2.1.hfu", s: 1340953 }, status: "sent", result: null };
  const fj = { file: "HuntersFeeder-3.2.1.hfu", size: 1340953, got: 603429 };
  ok(hp.cmdState(up, fj).label === "prenos 45 %" && hp.cmdState(up, Object.assign({}, fj, { file: "HuntersFeeder-3.2.0.hfu" })).label === "poslano" &&
     hp.cmdState(Object.assign({}, up, { status: "wait" }), fj).label === "čaka",
     "an update being downloaded shows how far - only for the file it asked for", hp.cmdState(up, fj));
  const rb = hp.cmdState(Object.assign({}, up, { status: "fail", result: "rolled back" }));
  const st = hp.cmdState(Object.assign({}, up, { status: "fail", result: "dl stall 45%" }));
  ok(rb.cls === "bad" && /ni prestala preverjanja/.test(rb.why) && st.cls === "bad" && /pri 45%/.test(st.why),
     "rolled back and a stalled download say why in words", { rb, st });
  const nw = hp.cmdState(Object.assign({}, up, { status: "ok", result: "now 3.2.1" }));
  ok(nw.cls === "ok" && nw.label === "izvedeno · now 3.2.1" &&
     hp.cmdState({ c: "log.get", a: { k: "ram" }, status: "ok", result: "12 KB -> 3 KB" }).label === "izvedeno · 12 KB -> 3 KB" &&
     hp.cmdState({ c: "feed.now", a: { s: 3 }, status: "ok", result: "idle" }).label === "izvedeno",
     "3.2 commands show the feeder's own result; older ones as before", nw);
  ok(hp.cmdName({ c: "sys.reboot", a: {} }) === "Ponovni zagon" && hp.cmdName(up) === "Posodobitev na 3.2.1" &&
     hp.cmdName({ c: "log.get", a: { k: "file", f: 123 } }) === "Seja 123" && hp.cmdName({ c: "live", a: { m: 15 } }) === "V živo 15 min" &&
     hp.cmdName({ c: "live", a: { m: 0 } }) === "V živo izklop", "the 3.2 commands have names");
  const lv = (cmds, now) => hp.liveState({ cmds }, now);
  ok(lv([{ c: "live", a: { m: 15 }, status: "ok", done: 1000 }], 1500).until === 1900 &&
     lv([{ c: "live", a: { m: 15 }, status: "ok", done: 1000 }], 2000).until === 0 &&
     lv([{ c: "live", a: { m: 0 }, status: "wait" }, { c: "live", a: { m: 15 }, status: "ok", done: 1000 }], 1500).until === 0 &&
     lv([{ c: "live", a: { m: 5 }, status: "sent" }], 1500).wait === true && lv([], 1).until === 0,
     "V živo: the newest live command decides; it ends by itself");
  const clean = hp.lsFiles("s000124.txt 900\nf000123.txt 31022 F\n");
  ok(clean.length === 2 && clean[0].f === 124 && clean[0].name === "s124.txt" && !clean[0].fault && clean[1].fault, "a session without a fault (s000124.txt) is in the list too", clean);
  {
    const n = Math.floor(Date.now() / 1000), st = { state: { "cloud.sync_min": 15 }, cmds: [] }, dv = { seen: n - 30 };
    const lv = { state: st.state, cmds: [{ c: "live", a: { m: 5 }, status: "ok", done: n - 40 }] };
    ok(hp.standing(dv, st) === "ok" && hp.standing(dv, lv) === "live" && hp.standing({ seen: n - 200 }, lv) === "ok" && hp.standing({ seen: n - 9000 }, lv) === "late" && hp.standing({}, st) === "new",
       "the chip: live only while it really is, else how regularly the feeder calls");
    ok(/predvidoma do \d/.test(hp.waitText({ status: "wait" }, dv, st)) && /vsakih 15 min/.test(hp.waitText({ status: "wait" }, { seen: n - 4000 }, st)) &&
       /v živo/.test(hp.waitText({ status: "wait" }, dv, lv)) && /prevzel/.test(hp.waitText({ status: "sent" }, dv, st)) && hp.waitText({ status: "ok" }, dv, st) === "",
       "a waiting command says when the feeder takes it");
  }
  const ls = hp.lsFiles("f000123.txt 31022 F\nf000122.txt 8120 F\nrubbish\n");
  ok(ls.length === 2 && ls[0].f === 123 && ls[0].size === 31022 && ls[1].name === "f122.txt", "the saved sessions are read from an ls answer", ls);
  const tt = hp.termText([{ k: "ram", t: 1, txt: "a\nb" }, { k: "file", f: 7, t: 1, txt: "c\n" }]);
  ok(/^── dnevnik · .* ──\na\nb\n── seja 7 · .* ──\nc\n$/.test(tt), "the terminal: each piece under what and when, ending in a newline", tt);
  ok((await api("POST", "/api/me/unpair", { id: "HF-00051A" })).status === 200, "(the owner removes it in the portal)");
  r = await f.sync();
  ok(!r.ok && r.status === 403 && r.pairAgain, "removed: 403, the feeder asks to pair again", r);
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: undefined, DEVICE_KEY_WRAP: undefined });
}

console.log("firmware 3.2: terminal, restart and update over mobile data, partial state, live");
{
  freshIp();
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: KEY_HEX, DEVICE_KEY_WRAP: WRAP_HEX });
  const own = (await mailLogin("napredno@example.si")).json;
  const api = (m, p, body) => call(m, p, { token: own.token, body });
  const f = feeder("HF-0032A0", "7");
  ok((await pairOk(f, own.token)).status === 204, "(a feeder paired and confirmed)");
  const P = "/api/device/HF-0032A0";
  const cmd = async (c, a) => (await api("POST", P + "/cmd", a === undefined ? { c } : { c, a })).status;
  const FILE = "HuntersFeeder-3.2.1.hfu";
  const good = [await cmd("sys.reboot", {}), await cmd("fw.update", { v: "3.2.1", f: FILE, s: 1327849 }),
                await cmd("log.get", { k: "ram" }), await cmd("log.get", { k: "file", f: 123 }), await cmd("live", { m: 15 })];
  ok(good.every(s => s === 200), "sys.reboot, fw.update, log.get (ram, file) and live are commands the portal may give", good);
  const bad = [await cmd("sys.reboot", { now: true }), await cmd("fw.update", { v: "3.2.1", f: "../../keys/ota.pem", s: 1327849 }),
               await cmd("fw.update", { v: "3.2.1", f: FILE, s: 100 }), await cmd("fw.update", { v: "3.2.1", f: FILE, s: 1327849, o: "yes" }),
               await cmd("fw.update", { f: FILE, s: 1327849 }), await cmd("log.get", { k: "all" }), await cmd("log.get", { k: "file" }),
               await cmd("log.get", { k: "ram", f: 3 }), await cmd("live", { m: 31 }), await cmd("live", {})];
  ok(bad.every(s => s === 400), "their arguments are checked: a path for a file, too small, o not true/false, no version, ...", bad);
  ok((await cmd("at", { cmd: "AT+CFUN=1,1" })) === 400, "no remote AT commands");
  let cl = (await api("GET", P)).json.cmds;
  const fu = cl.find(c => c.c === "fw.update"), lc = cl.find(c => c.c === "live");
  ok(fu.expires - fu.created === 3 * 3600 && lc.expires - lc.created === 3600,
     "an update waits 3 h (the feeder reports it after its self-test), other commands 1 h", [fu, lc]);
  for (const c of cl) if (c.status === "wait") await api("POST", P + "/cancel", { id: c.id });

  /* POST /device/log: the feeder's log for the portal's terminal */
  const logPost = async (g, head, payload, { t = 0, sig } = {}) => {
    const body = Buffer.concat([Buffer.from(JSON.stringify(Object.assign({ v: 1, id: g.id }, head)) + "\n"), Buffer.from(payload)]);
    const k = await hmacOf(g.key);
    const s = sig || Buffer.from(await crypto.subtle.sign("HMAC", k, Buffer.concat([Buffer.from(String(t) + "\n"), body]))).toString("hex");
    return call("POST", "/device/log", { raw: body, headers: { "X-HF-Id": g.id, "X-HF-T": String(t), "X-HF-Sig": s } });
  };
  const text = "12:00:01 ☁️ [CLOUD] session: 2 requests\n12:00:02 ✉️ [SMS] IN #3 +38641234567 -> feeder: \"INFO\"\n";
  const term = () => env.DB.q("SELECT k, f, a, b, txt FROM device_term WHERE device_id = ? ORDER BY id", f.id);
  let r = await logPost(f, { k: "ram", a: 1000, b: 1000 + Buffer.byteLength(text), z: 1 }, zlib.deflateRawSync(text));
  ok(r.status === 200 && term().length === 1 && term()[0].txt.includes("[CLOUD] session: 2 requests") && term()[0].txt.includes("☁"),
     "a piece of the log in raw deflate: 200, kept as text (emoji too)", [r.text, term()]);
  ok(!term()[0].txt.includes("41234567") && term()[0].txt.includes("+386*****567"), "a phone number in it is masked here too", term()[0].txt);
  r = await logPost(f, { k: "ram", a: 1000, b: 1000 + Buffer.byteLength(text), z: 1 }, zlib.deflateRawSync(text));
  ok(r.status === 200 && term().length === 1, "the same piece again (its answer was lost): kept once");
  r = await logPost(f, { k: "ram", a: 2000, b: 2010, z: 1 }, Buffer.from("not deflate at all"));
  ok(r.status === 400 && r.text.trim() === "inflate" && term().length === 1, "deflate the Worker cannot read: 400 inflate, nothing kept", r.text);
  r = await logPost(f, { k: "ram", a: 2000, b: 2010, z: 0 }, "plain line\r\n");
  ok(r.status === 200 && term()[1].txt === "plain line\n", "the same piece plain (z 0): kept", term()[1]);
  r = await logPost(f, { k: "ls", a: 0, b: 0, z: 0 }, "f000123.txt 31022 F\nf000122.txt 8120 F\n");
  ok(r.status === 200 && term()[2].k === "ls", "the list of saved sessions (ls)", term()[2]);
  r = await logPost(f, { k: "file", f: 123, a: 0, b: 18, t: 1796550000, z: 1 }, zlib.deflateRawSync("saved session 123\n"));
  ok(r.status === 200 && term()[3].k === "file" && term()[3].f === 123 && term()[3].txt === "saved session 123\n", "a saved session (file)", term()[3]);
  const lr = [await logPost(f, { k: "all", a: 0, b: 0, z: 0 }, "x"), await logPost(f, { k: "file", a: 0, b: 0, z: 0 }, "x"),
              await logPost(f, { k: "ram", a: 5, b: 4, z: 0 }, "x"), await logPost(f, { k: "ram", a: 0, b: 1, z: 2 }, "x"),
              await logPost(f, { id: "HF-0032A1", k: "ram", a: 0, b: 1, z: 0 }, "x")];
  ok(lr.map(x => x.status + " " + x.text.trim()).join() === "400 kind,400 file,400 range,400 z,400 id",
     "a piece that is not well-formed: 400 and the part that is not", lr.map(x => x.status + " " + x.text.trim()));
  r = await logPost(f, { k: "ram", a: 0, b: 1, z: 0 }, "x", { sig: "00".repeat(32) });
  ok(r.status === 401 && r.text.trim() === "signature", "a wrong signature: 401", r.text);
  r = await logPost(feeder("HF-0032A2", "8"), { k: "ram", a: 0, b: 1, z: 0 }, "x");
  ok(r.status === 403 && r.text.trim() === "pair", "a feeder that is not paired: 403 pair", r.text);
  r = await logPost(f, { k: "ram", a: 0, b: 5000, z: 0 }, "y".repeat(5000));
  ok(r.status === 413, "more than 4.5 KB in one piece: 413", r.text);
  r = await logPost(f, { k: "ram", a: 0, b: 70000, z: 1 }, zlib.deflateRawSync("z".repeat(70000)));
  ok(r.status === 413 && r.text.trim() === "size", "more than 64 KB once inflated: 413 size", r.text);
  const rowsBefore = term().length;
  for (let i = 0; i < 10; i++) {
    const big = ("line " + i + " " + "x".repeat(70) + "\n").repeat(800);
    r = await logPost(f, { k: "ram", a: 10000 + i * 100000, b: 10000 + i * 100000 + big.length, z: 1 }, zlib.deflateRawSync(big));
  }
  const kept = env.DB.q("SELECT SUM(LENGTH(txt)) AS n, COUNT(*) AS c FROM device_term WHERE device_id = ?", f.id)[0];
  ok(r.status === 200 && kept.n > 524288 && kept.c === rowsBefore + 10 && term()[term().length - 1].txt.startsWith("line 9 "),
     "(2026-12-18) a busy day stays whole: kept by days now, 32 MB at most per feeder", kept);
  let tr = await api("GET", P + "/term");
  ok(tr.status === 200 && tr.json.rows.length === kept.c && tr.json.last === tr.json.rows[kept.c - 1].id &&
     tr.json.rows[kept.c - 1].txt.startsWith("line 9 "), "the portal reads the terminal", tr.json && { n: tr.json.rows.length, last: tr.json.last });
  {
    /* (2026-12-18) by day: the summary, a day's rows by time, how many days stay */
    const ids = () => env.DB.q("SELECT id FROM device_term WHERE device_id = ? ORDER BY id", f.id).map(x => x.id), first = ids()[0], s0 = sec();
    let dd = await api("GET", P + "/termdays?tz=60");
    ok(dd.status === 200 && dd.json.keep === 7 && JSON.stringify(dd.json.keeps) === "[1,7,31]" && dd.json.cap === 33554432 &&
       dd.json.days.length === 1 && dd.json.days[0].n === kept.c && dd.json.bytes === kept.n, "termdays: one day so far, kept 7 days by default", dd.json);
    env.DB.q("UPDATE device_term SET t = t - 3 * 86400 WHERE id = ?", first);
    dd = await api("GET", P + "/termdays?tz=60");
    let fr = await api("GET", P + "/term?from=" + (s0 - 3600) + "&to=" + (s0 + 3600));
    ok(dd.json.days.length === 2 && dd.json.days[0].n === 1 && fr.status === 200 && !fr.json.rows.some(x => x.id === first) && fr.json.rows.length === Math.min(200, kept.c - 1),
       "a row of 3 days ago: its own day; from/to leaves it out", { days: dd.json.days.map(x => x.n), rows: fr.json.rows.length });
    ok((await api("POST", P + "/termkeep", { days: 3 })).status === 400 && (await api("POST", P + "/termkeep", { days: 31 })).status === 200 &&
       ids()[0] === first, "termkeep: 1, 7 or 31 days only; 31 keeps the old row", ids()[0]);
    ok((await api("POST", P + "/termkeep", { days: 1 })).status === 200 && term()[0].id !== first && (await api("GET", P + "/termdays?tz=60")).json.keep === 1,
       "termkeep 1: the row of 3 days ago goes at once", term()[0].id);
    await api("POST", P + "/termkeep", { days: 7 });
  }
  tr = await api("GET", P + "/term?after=" + tr.json.last);
  ok(tr.status === 200 && tr.json.rows.length === 0, "?after=<last>: only what is new", tr.json);
  ok((await call("GET", P + "/term")).status === 401, "signed out: 401");
  {
    /* (2026-12-19) the calendar: every wake the running log brings, with its warnings and faults */
    const wk = () => env.DB.q("SELECT w, e FROM device_wake WHERE device_id = ? ORDER BY id", f.id).map(x => x.w + "/" + x.e).join(" ");
    const none = wk();
    const a = "08:00:00 ⚠️ [GSM] weak signal\n08:00:01 🚀 [BOOT] wake reason: TIMER — feeding time (esp cause=4) | why=FEED\n" +
              "08:00:02 ⚠️ [BATT] low\n08:00:03 🚀 [BOOT] wake reason: RING — call or SMS (esp cause=7) | why=RING\n" +
              "08:00:04 ❌ [ERROR] E_GSM_REG: no network\n";
    let r = await logPost(f, { k: "ram", a: 900000000, b: 900000000 + Buffer.byteLength(a), z: 0 }, a);
    ok(none === "" && r.status === 200 && wk() === "1/0 1/0 0/1",
       "a piece with two wake lines: the line before them goes to a wake of its own (the feeder had none), then one row a wake", [none, wk()]);
    r = await logPost(f, { k: "ram", a: 900000000, b: 900000000 + Buffer.byteLength(a), z: 0 }, a);
    ok(r.status === 200 && wk() === "1/0 1/0 0/1", "the same piece again: not counted twice", wk());
    const b = "08:01:00 ⌛ [GSM] slow\n08:01:01 ⚡ [BATT] sag\n08:01:02 ⚠️ x\n08:01:03 ⚠️ y\n08:01:04 🚨 [CRIT] Guru Meditation\n08:01:05 fine\n";
    r = await logPost(f, { k: "ram", a: 900001000, b: 900001000 + Buffer.byteLength(b), z: 1 }, zlib.deflateRawSync(b));
    ok(r.status === 200 && wk() === "1/0 1/0 4/2", "a piece without a wake line: its lines count in the feeder's last wake", wk());
    const today = Math.floor((sec() + 3600) / 86400), ago = today - 2;
    env.DB.q("UPDATE device_wake SET t = t - 2 * 86400 WHERE id IN (SELECT id FROM device_wake WHERE device_id = ? ORDER BY id LIMIT 2)", f.id);
    env.DB.q("UPDATE device_term SET t = t - 2 * 86400 WHERE id = (SELECT MIN(id) FROM device_term WHERE device_id = ?)", f.id);
    let dd = await api("GET", P + "/termdays?tz=60");
    const lvOf = d => (dd.json.days.find(x => x.day === d) || {}).lv;
    ok(dd.status === 200 && lvOf(ago) === 1 && lvOf(today) === 4, "termdays: whole days (G16), lv a day's worst wake (warnings, a fault 4)",
       dd.json.days.map(x => x.day + ":" + x.lv));
    env.DB.q("DELETE FROM device_wake WHERE device_id = ? AND t > ?", f.id, sec() - 86400);
    dd = await api("GET", P + "/termdays?tz=60");
    ok(lvOf(ago) === 1 && lvOf(today) === null, "a day whose log came before wakes were counted: lv null", dd.json.days.map(x => x.day + ":" + x.lv));
    await api("POST", P + "/termkeep", { days: 1 });
    ok(wk() === "", "termkeep 1: the wakes of 2 days ago go with their log", wk());
    await api("POST", P + "/termkeep", { days: 7 });
  }

  /* GET /device/fw: the update in pieces, through the Worker */
  const img = crypto.getRandomValues(new Uint8Array(10000));
  FW_FILES.set("HuntersFeeder-9.9.9.hfu", img);
  const fwGet = async (g, q, { t = 0, sig } = {}) => {
    const k = await hmacOf(g.key);
    const s = sig || Buffer.from(await crypto.subtle.sign("HMAC", k, te(String(t) + "\n" + q))).toString("hex");
    const res = await worker.fetch(new Request("https://w.test/device/fw?" + q, { method: "GET",
      headers: { "X-HF-Id": g.id, "X-HF-T": String(t), "X-HF-Sig": s, "CF-Connecting-IP": ip } }), env, ctx);
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { status: res.status, bytes, text: new TextDecoder().decode(bytes), type: res.headers.get("Content-Type") };
  };
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  /* an answer is the piece and its CRC-32 (4 bytes, little-endian, zlib's crc32): the piece when that checks */
  const body = g => {
    if (g.bytes.length < 5) return null;
    const n = g.bytes.length - 4, p = g.bytes.subarray(0, n);
    return Buffer.from(g.bytes.subarray(n)).readUInt32LE(0) === zlib.crc32(p) ? p : null;
  };
  const fwRow = () => env.DB.q("SELECT file, size, got FROM device_fw WHERE device_id = ?", f.id)[0];
  let g = await fwGet(f, "f=HuntersFeeder-9.9.9.hfu&o=0&n=3072");
  ok(g.status === 200 && g.type === "application/octet-stream" && g.bytes.length === 3076 && body(g) && same(body(g), img.subarray(0, 3072)),
     "a piece of the update: those bytes of the site's file, as they are, then their CRC-32", { status: g.status, n: g.bytes.length, text: g.text.slice(0, 40) });
  ok(JSON.stringify(fwRow()) === JSON.stringify({ file: "HuntersFeeder-9.9.9.hfu", size: 10000, got: 3072 }), "how far it got, for the portal", fwRow());
  g = await fwGet(f, "f=HuntersFeeder-9.9.9.hfu&o=9000&n=3072");
  ok(g.status === 200 && body(g) && same(body(g), img.subarray(9000)) && fwRow().got === 10000, "the last piece is shorter: the rest of the file", g.bytes.length);
  FW_FILES.set("HuntersFeeder-0.0.1-crc.hfu", te("123456789"));
  g = await fwGet(f, "f=HuntersFeeder-0.0.1-crc.hfu&o=0&n=9");
  ok(g.status === 200 && Buffer.from(g.bytes).toString("hex") === Buffer.from("123456789").toString("hex") + "2639f4cb",
     "the CRC is zlib's crc32: 123456789 -> CBF43926 (the firmware's hfCrc32 is checked against the same)", Buffer.from(g.bytes).toString("hex"));
  fwOrigin = "full";
  g = await fwGet(f, "f=HuntersFeeder-9.9.9.hfu&o=4096&n=100");
  ok(g.status === 200 && body(g) && same(body(g), img.subarray(4096, 4196)), "an origin that ignores Range (200): the Worker cuts the piece itself");
  fwOrigin = "range";
  const fr = [await fwGet(f, "f=HuntersFeeder-1.0.0.hfu&o=0&n=100"), await fwGet(f, "f=../worker.js&o=0&n=100"),
              await fwGet(f, "f=HuntersFeeder-9.9.9.hfu&o=0&n=5000"), await fwGet(f, "o=0&f=HuntersFeeder-9.9.9.hfu&n=100"),
              await fwGet(f, "f=HuntersFeeder-9.9.9.hfu&o=20000&n=100")];
  ok(fr.map(x => x.status + " " + x.text.trim()).join() === "404 file,400 file,400 query,400 query,416 range",
     "no such file 404, a name that is not an update 400, more than 4 KB or another order 400, past the end 416",
     fr.map(x => x.status + " " + x.text.trim()));
  g = await fwGet(f, "f=HuntersFeeder-9.9.9.hfu&o=0&n=100", { sig: "00".repeat(32) });
  ok(g.status === 401, "a wrong signature: 401", g.text);
  const srvRows = id => env.DB.q("SELECT txt FROM device_term WHERE device_id = ? AND k = 'srv' ORDER BY id", id).map(x => x.txt);
  ok(srvRows(f.id).length === 0, "a wrong signature with no update asked for: nothing written to the terminal");
  /* (2026-12-15, bench: "HTTP 401 signature" on the first piece) a modem that sends the query
     percent-encoded: the feeder signed the plain one, the Worker accepts that spelling and says so */
  {
    const plainQ = "f=HuntersFeeder-9.9.9.hfu&o=0&n=100";
    const k = await hmacOf(f.key);
    const s = Buffer.from(await crypto.subtle.sign("HMAC", k, te("0\n" + plainQ))).toString("hex");
    const res = await worker.fetch(new Request("https://w.test/device/fw?" + plainQ.replace(/&/g, "%26"), { method: "GET",
      headers: { "X-HF-Id": f.id, "X-HF-T": "0", "X-HF-Sig": s, "CF-Connecting-IP": ip } }), env, ctx);
    const bytes = new Uint8Array(await res.arrayBuffer());
    ok(res.status === 200 && bytes.length === 104 && srvRows(f.id).length === 1 && /accepted/.test(srvRows(f.id)[0]),
       "a query that came percent-encoded but was signed plain: served, and the terminal says how it came", { status: res.status, rows: srvRows(f.id) });
  }
  {
    const fd = feeder("HF-0032A5", "b");
    ok((await pairOk(fd, own.token)).status === 204 &&
       (await api("POST", "/api/device/" + fd.id + "/cmd", { c: "fw.update", a: { v: "9.9.9", f: "HuntersFeeder-9.9.9.hfu", s: 10000 } })).status === 200,
       "(a feeder whose owner asked for an update)");
    g = await fwGet(fd, "f=HuntersFeeder-9.9.9.hfu&o=0&n=100", { sig: "ab".repeat(32) });
    const rows = srvRows(fd.id);
    ok(g.status === 401 && rows.length === 1 && /update refused \(401 signature\)/.test(rows[0]) && /GET \/device\/fw\?f=HuntersFeeder-9\.9\.9\.hfu&o=0&n=100/.test(rows[0]) &&
       /x-hf-sig/i.test(rows[0]) && /signed as: none of/.test(rows[0]) && !/(ab){32}/.test(rows[0]),
       "a refused piece while an update is asked for: the terminal shows what came (never the signature itself)", rows);
    g = await fwGet(fd, "f=HuntersFeeder-9.9.9.hfu&o=0&n=100", { sig: "ab".repeat(32) });
    ok(srvRows(fd.id).length === 1, "at most one such note a minute", srvRows(fd.id).length);
    /* 3.2.2: the signed query again in X-HF-Q - served even when the URL's came mangled */
    const plainQ = "f=HuntersFeeder-9.9.9.hfu&o=100&n=100";
    const k = await hmacOf(fd.key);
    const s2 = Buffer.from(await crypto.subtle.sign("HMAC", k, te("0\n" + plainQ))).toString("hex");
    const res = await worker.fetch(new Request("https://w.test/device/fw?f=HuntersFeeder-9.9.9.hfu&o=100&n=100&junk=1", { method: "GET",
      headers: { "X-HF-Id": fd.id, "X-HF-T": "0", "X-HF-Sig": s2, "X-HF-Q": plainQ, "CF-Connecting-IP": ip } }), env, ctx);
    const by = new Uint8Array(await res.arrayBuffer());
    ok(res.status === 200 && by.length === 104 && same(by.subarray(0, 100), img.subarray(100, 200)),
       "X-HF-Q (3.2.2): the signed query from the header is used when the URL's does not sign", res.status);
    /* (2026-12-15, bench, the terminal's note) the SIM7070G appends the last AT+SHBOD body to the
       GET as a second "?...": 3.2.0 / 3.2.1 (no X-HF-Q) are served from what comes before it */
    const q3 = "f=HuntersFeeder-9.9.9.hfu&o=200&n=100";
    const s3 = Buffer.from(await crypto.subtle.sign("HMAC", k, te("0\n" + q3))).toString("hex");
    const junk = "?{%22v%22:1,%22id%22:%22" + fd.id + "%22,%22fw%22:%223.2.0%22,%22seq%22:72,%22part%22:1,%22state%22:{%22batt.pct%22:53}}";
    const r3 = await worker.fetch(new Request("https://w.test/device/fw?" + q3 + junk, { method: "GET",
      headers: { "X-HF-Id": fd.id, "X-HF-T": "0", "X-HF-Sig": s3, "CF-Connecting-IP": ip } }), env, ctx);
    const b3 = new Uint8Array(await r3.arrayBuffer());
    ok(r3.status === 200 && b3.length === 104 && same(b3.subarray(0, 100), img.subarray(200, 300)),
       "the modem's last body appended as a second \"?\" (3.2.0 on the bench): served from the signed part before it", r3.status);
    /* a terminal piece (deflate) as the last body: newline, "&", "?" and "#" in it, the query's own "&" encoded */
    const q4 = "f=HuntersFeeder-9.9.9.hfu&o=300&n=100";
    const s4 = Buffer.from(await crypto.subtle.sign("HMAC", k, te("0\n" + q4))).toString("hex");
    const url4 = "https://w.test/device/fw?" + q4.replace(/&/g, "%26") + "?{%22k%22:%22ram%22}%0A%01%FF&x=1?y#z";
    const r4 = await worker.fetch(new Request(url4, { method: "GET",
      headers: { "X-HF-Id": fd.id, "X-HF-T": "0", "X-HF-Sig": s4, "CF-Connecting-IP": ip } }), env, ctx);
    const b4 = new Uint8Array(await r4.arrayBuffer());
    ok(r4.status === 200 && b4.length === 104 && same(b4.subarray(0, 100), img.subarray(300, 400)),
       "a deflated terminal piece appended, the query's \"&\" encoded: the signed part is found anyway", r4.status);
  }
  fwOrigin = "down";
  g = await fwGet(f, "f=HuntersFeeder-9.9.9.hfu&o=0&n=100");
  ok(g.status === 502 && g.text.trim() === "origin", "the site does not answer: 502 origin (the feeder asks for the piece again)", g.text);
  fwOrigin = "range";
  const det = (await api("GET", P)).json;
  ok(det.fwjob && det.fwjob.file === "HuntersFeeder-9.9.9.hfu" && det.fwjob.size === 10000 && det.term && det.term.last > 0,
     "the portal sees the download and the terminal", { fwjob: det.fwjob, term: det.term });

  /* firmware 3.2 reports only what changed (part) */
  const h = feeder("HF-0032A3", "9");
  ok((await pairOk(h, own.token)).status === 204, "(another feeder)");
  r = await sync(h, { fw: "3.2.0", part: 1, state: { "batt.pct": 80 } });
  ok(r.status === 200 && r.json.full === 1 && JSON.stringify(r.json.caps) === '["part","log","fw"]',
     "a part while the Worker keeps no state: it asks for the whole one (full) and says what it takes (caps)", r.json);
  r = await sync(h, { fw: "3.2.0", state: { "batt.pct": 80, "feed.pct": 60, "sig.op": "A1 SI", "next.at": 1796550000 } });
  ok(r.status === 200 && r.json.full === undefined, "the whole state: no full", r.json);
  r = await sync(h, { fw: "3.2.0", part: 1, state: { "batt.pct": 79, "sig.op": null, "owner.phone": "+38641234567" } });
  ok(r.status === 200 && JSON.stringify(stateOf(h.id)) === JSON.stringify({ "batt.pct": 79, "feed.pct": 60, "next.at": 1796550000 }),
     "a part: a changed key replaces, null removes, the rest stays (and nothing personal)", stateOf(h.id));
  ok(env.DB.q("SELECT batt_pct, feed_pct FROM device_samples WHERE device_id = ? ORDER BY t DESC LIMIT 1", h.id)[0].feed_pct === 60,
     "the chart's sample takes the kept values a part left out");
  r = await sync(h, { fw: "3.2.0", part: 2 });
  ok(r.status === 400 && r.text.trim() === "part", "part other than 1: 400 part", r.text);
  /* "V živo": a feeder its owner put live may call every 10 s */
  let codes = [];
  for (let i = 0; i < 91; i++) codes.push((await sync(h, { fw: "3.2.0", live: 1 })).status);
  ok(codes[codes.length - 1] === 429, "live without the owner's command: counted as usual (429)", codes.slice(-2));
  const lv = feeder("HF-0032A4", "a");
  ok((await pairOk(lv, own.token)).status === 204 && (await api("POST", "/api/device/" + lv.id + "/cmd", { c: "live", a: { m: 5 } })).status === 200,
     "(a third feeder; its owner: V živo 5 min)");
  r = await sync(lv, { fw: "3.2.0" });
  ok(r.status === 200 && r.json.cmd.length === 1 && r.json.cmd[0].c === "live", "the command reaches it", r.json);
  codes = [];
  for (let i = 0; i < 40; i++) codes.push((await sync(lv, { fw: "3.2.0", live: 1 })).status);
  ok(codes.every(c => c === 200), "while it is live: 40 exchanges in minutes all pass (900 an hour)", codes.filter(c => c !== 200));
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: undefined, DEVICE_KEY_WRAP: undefined });
}

console.log("the simulator does what firmware 3.2 must (tools/hf-sim.mjs)");
{
  freshIp();
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: KEY_HEX, DEVICE_KEY_WRAP: WRAP_HEX });
  const own = (await mailLogin("sim32@example.si")).json;
  const send = async (p, headers, raw, method = "POST") => {
    const res = await worker.fetch(new Request("https://w.test" + p, { method, body: raw,
      headers: Object.assign({ "CF-Connecting-IP": ip }, headers) }), env, ctx);
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { status: res.status, text: new TextDecoder().decode(bytes), bytes, sig: res.headers.get("X-HF-Sig") };
  };
  const api = (m, p, body) => call(m, p, { token: own.token, body });
  const f = new SimFeeder(newFeeder("HF-00052A"), send, { fw: "3.2.0" });
  const P = "/api/device/HF-00052A";
  ok((await f.pair(await codeOf(own.token), KEY_HEX)).ok && (await confirmOf(own.token, f.s.id)).status === 200, "(a 3.2 feeder paired and confirmed)");
  let ses = await f.session(true);
  ok(ses[0].ok && !ses[0].part && f.s.caps, "its first session after a start: the whole state; the Worker takes parts (caps)", ses);
  f.s.batt = 50;
  ses = await f.session(true);
  ok(ses[0].ok && ses[0].part && ses[0].keys < 6 && stateOf(f.s.id)["batt.pct"] === 50 &&
     Object.keys(stateOf(f.s.id)).length === Object.keys(f.state()).length,
     "then only what changed (battery, signal): the portal still has every key", { s: ses[0], n: Object.keys(stateOf(f.s.id)).length });
  const img = crypto.getRandomValues(new Uint8Array(20000));
  FW_FILES.set("HuntersFeeder-3.2.9.hfu", img);
  ok((await api("POST", P + "/cmd", { c: "fw.update", a: { v: "3.2.9", f: "HuntersFeeder-3.2.9.hfu", s: img.length } })).status === 200,
     "(the owner: update over mobile data)");
  f.damage = 2;
  ses = await f.session(true);
  let dt = (await api("GET", P)).json;
  const fc = dt.cmds.find(c => c.c === "fw.update");
  ok(f.fw === "3.2.9" && f.s.image === createHash("sha256").update(img).digest("hex") && f.s.pieces === 7 && fc.status === "ok" &&
     fc.result === "now 3.2.9" && dt.fw === "3.2.9" && dt.fwjob.got === img.length,
     "it fetches the file in 7 pieces of 3 KB, starts the new version and says so: IZVEDENO · now 3.2.9", { fw: f.fw, pieces: f.s.pieces, fc, fwjob: dt.fwjob });
  ok(f.s.badPieces === 2, "two pieces came damaged: their CRC did not check, each was asked for again and the image is whole", f.s.badPieces);
  ok((await api("POST", P + "/cmd", { c: "fw.update", a: { v: "3.2.0", f: "HuntersFeeder-3.2.9.hfu", s: img.length } })).status === 200,
     "(again, but an older version)");
  await f.session(true);
  let c0 = (await api("GET", P)).json.cmds[0];
  ok(c0.status === "fail" && c0.result === "older" && f.fw === "3.2.9", "an older one without o: refused, NAPAKA · older", c0);
  f.s.batt = 20;
  ok((await api("POST", P + "/cmd", { c: "fw.update", a: { v: "3.3.0", f: "HuntersFeeder-3.2.9.hfu", s: img.length } })).status === 200,
     "(a newer one, the battery at 20 %)");
  await f.session(true);
  c0 = (await api("GET", P)).json.cmds[0];
  ok(c0.status === "fail" && c0.result === "battery 20%", "below 30 %: refused, NAPAKA · battery 20%", c0);
  f.s.batt = 80;
  ok((await api("POST", P + "/cmd", { c: "sys.reboot" })).status === 200, "(Ponovni zagon)");
  const boots = f.s.boots;
  await f.session(true);
  c0 = (await api("GET", P)).json.cmds[0];
  ok(c0.status === "ok" && c0.result === "restarting" && f.s.boots === boots + 1, "restart: done (restarting) goes out first, then it starts", c0);
  ses = await f.session(true);
  ok(ses[0].ok && !ses[0].part, "after a start: the whole state again", ses[0]);
  ok((await api("POST", P + "/cmd", { c: "log.get", a: { k: "ram" } })).status === 200, "(Pridobi dnevnik)");
  await f.session(true);
  let tr = (await api("GET", P + "/term")).json;
  c0 = (await api("GET", P)).json.cmds[0];
  ok(tr.rows.length === 1 && tr.rows[0].k === "ram" && tr.rows[0].txt.includes("[CLOUD]") && c0.status === "ok" && /^\d+ B -> \d+ B$/.test(c0.result),
     "Pridobi dnevnik: the log in raw deflate, in the terminal; done says how much it saved", { rows: tr.rows.length, c0 });
  f.badZip = true;
  f.logLine("[TEST] after the first piece");
  ok((await api("POST", P + "/cmd", { c: "log.get", a: { k: "ram" } })).status === 200, "(again, with a broken deflate)");
  await f.session(true);
  tr = (await api("GET", P + "/term?after=" + tr.last)).json;
  ok(tr.rows.length === 1 && tr.rows[0].txt.includes("[TEST] after the first piece") && f.s.zipFails === 1,
     "deflate the Worker cannot read: 400 inflate, the same piece plain, nothing lost", { rows: tr.rows, fails: f.s.zipFails });
  f.badZip = false;
  ok((await api("POST", P + "/cmd", { c: "log.get", a: { k: "ls" } })).status === 200 &&
     (await api("POST", P + "/cmd", { c: "log.get", a: { k: "file", f: 7 } })).status === 200, "(Shranjene seje, then one that is not there)");
  await f.session(true);
  tr = (await api("GET", P + "/term?after=" + tr.last)).json;
  const cs = (await api("GET", P)).json.cmds;
  ok(tr.rows.length === 1 && tr.rows[0].k === "ls" && /^f\d{6}\.txt \d+/.test(tr.rows[0].txt) && cs[0].status === "fail" && cs[0].result === "no file",
     "the saved sessions listed; a session that is not there: NAPAKA · no file", { tr: tr.rows, c: cs[0] });
  ok((await api("POST", P + "/cmd", { c: "live", a: { m: 5 } })).status === 200, "(V živo 5 min)");
  await f.session(true);
  c0 = (await api("GET", P)).json.cmds[0];
  ok(c0.status === "ok" && c0.result === "live 5 min" && f.live(), "V živo: done (live 5 min), the feeder is live", c0);
  ses = await f.session(true);
  ok(ses[0].ok && ses[0].live && !ses[0].part, "a live exchange says so and carries the whole state", ses[0]);

  /* firmware 3.4: the service report, the log at every exchange */
  let no = await api("POST", P + "/cmd", { c: "svc.report" });
  ok(no.status === 400 && no.json.error === "fw" && no.json.need === "3.4.0", "svc.report for an older feeder: refused, it says from which version", no.json);
  no = await api("POST", P + "/cfg", { set: { "log.cloud_auto": true } });
  ok(no.status === 400 && no.json.error === "fw" && no.json.need === "3.4.0", "log.cloud_auto too", no.json);
  f.fw = f.s.fw = "3.4.0"; f.s.needFull = true; f.s.liveUntil = 0;
  await f.session(true);
  ok((await api("POST", P + "/cmd", { c: "svc.report", a: { x: 1 } })).status === 400 && (await api("POST", P + "/cmd", { c: "svc.report" })).status === 200 &&
     (await api("POST", P + "/cmd", { c: "log.get", a: { k: "ls" } })).status === 200, "(Preglej napravo: the report and the list of sessions)");
  tr = (await api("GET", P + "/term")).json;
  await f.session(true);
  tr = (await api("GET", P + "/term?after=" + tr.last)).json;
  const rep = tr.rows.filter(x => x.k === "svc"), cr = (await api("GET", P)).json.cmds;
  ok(rep.length === 1 && rep[0].a === 0 && JSON.parse(rep[0].txt).ir.lit[1] === 305 && tr.rows.some(x => x.k === "ls") && cr[0].status === "ok" && cr[1].status === "ok",
     "both answered in one session, one after the other; the report is whole JSON", { k: tr.rows.map(x => x.k), c: cr.slice(0, 2) });
  f.svcCut = true;
  ok((await api("POST", P + "/cmd", { c: "svc.report" })).status === 200, "(again, from a feeder that may only send small requests)");
  await f.session(true);
  tr = (await api("GET", P + "/term?after=" + tr.last)).json;
  ok(tr.rows.length === 2 && tr.rows[0].b === tr.rows[1].a && JSON.parse(tr.rows.map(x => x.txt).join("")).v === 1, "in two pieces that fit together", tr.rows.map(x => [x.a, x.b]));
  ok((await api("POST", P + "/cfg", { set: { "log.cloud_auto": true, "log.keep_faults": 5 } })).status === 200 &&
     (await api("POST", P + "/cfg", { set: { "log.keep_faults": 6 } })).status === 400, "(the log at every contact on; five sessions kept, six is too many)");
  await f.session(true);
  f.logLine("[MOTOR] feed at night");
  await f.session(true);
  tr = (await api("GET", P + "/term?after=" + tr.last)).json;
  ok(f.s.cfg["log.cloud_auto"] === true && f.s.cfg["log.keep_faults"] === 5 && !f.live() && tr.rows.some(x => x.k === "ram" && x.txt.includes("feed at night")),
     "log.cloud_auto: the new lines come with an ordinary exchange, nobody watching", tr.rows.map(x => x.k));
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: undefined, DEVICE_KEY_WRAP: undefined });
}

console.log("an older database gets the new columns and tables");
{
  const save = { worker, env };
  const D = d1();
  D.exec("CREATE TABLE customers (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, name TEXT, phone TEXT, place TEXT, " +
         "lang TEXT, news INTEGER NOT NULL DEFAULT 0, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL, note TEXT)");
  D.exec("CREATE TABLE accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, customer_id INTEGER NOT NULL " +
         "REFERENCES customers(id), google_sub TEXT UNIQUE, pair_code TEXT UNIQUE, created INTEGER NOT NULL, last_login INTEGER NOT NULL)");
  /* as they were until 2026-12-15 */
  D.exec("CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id), created INTEGER NOT NULL, expires INTEGER NOT NULL)");
  D.exec("CREATE TABLE device_watch (device_id TEXT PRIMARY KEY, until INTEGER NOT NULL)");
  D.exec("CREATE TABLE device_state (device_id TEXT PRIMARY KEY, state TEXT NOT NULL, fw TEXT, seen INTEGER NOT NULL, " +
         "syncs INTEGER NOT NULL DEFAULT 0, seq INTEGER NOT NULL DEFAULT 0, ev_ok INTEGER NOT NULL DEFAULT -1)");
  D.exec("CREATE TABLE device_keys (device_id TEXT PRIMARY KEY, key_hash TEXT NOT NULL, account_id INTEGER NOT NULL " +
         "REFERENCES accounts(id), created INTEGER NOT NULL)");
  D.exec("INSERT INTO customers (email, first_seen, last_seen) VALUES ('stari@example.si', 1, 1)");
  D.exec("INSERT INTO accounts (email, customer_id, pair_code, created, last_login) VALUES ('stari@example.si', 1, 'ABCDEFGH', 1, 1)");
  D.exec("INSERT INTO device_keys VALUES ('HF-0000D1', 'h', 1, 1700000000000)");
  worker = await load();
  env = { DB: D, DEVICE_KEY_WRAP: WRAP_HEX };
  const r = await sync(feeder("HF-0000D1", "6"));
  ok(r.status === 403 && r.text.trim() === "pair", "a feeder paired before 3.1 is asked to pair again", r.text);
  ok(D.q("SELECT sql FROM sqlite_master WHERE name = 'device_keys'")[0].sql.includes("key_enc"), "device_keys got key_enc");
  const cols = t => D.q("SELECT name FROM pragma_table_info('" + t + "')").map(c => c.name);
  ok(cols("sessions").includes("dev") && cols("device_watch").includes("touch") && cols("device_state").includes("ready_until") && cols("fw_rollout").includes("stage"),
     "sessions, device_watch and device_state got their new columns, fw_rollout is there");
  ok(JSON.stringify(D.q("SELECT device_id, account_id, role, since FROM device_access")) ===
     JSON.stringify([{ device_id: "HF-0000D1", account_id: 1, role: "owner", since: 1700000000000 }]), "device_access filled from device_keys");
  ({ worker, env } = save);
}

console.log("2026-12-15: one log.get at a time, the restart 3.2.0-3.2.2 slept through, next_s while watched");
{
  freshIp();
  const envBefore = env;
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: KEY_HEX, DEVICE_KEY_WRAP: WRAP_HEX });
  const own = (await mailLogin("gleda@example.si")).json;
  const api = (m, p, body) => call(m, p, { token: own.token, body });
  const f = feeder("HF-0032B0", "9");
  ok((await pairOk(f, own.token)).status === 204, "(a feeder paired and confirmed)");
  const P = "/api/device/HF-0032B0";
  const cmd = async (c, a) => { const j = (await api("POST", P + "/cmd", a === undefined ? { c } : { c, a })).json; return { id: j.cmds[0].id }; };
  const st = id => env.DB.q("SELECT status FROM device_cmds WHERE id = ?", id)[0].status;
  /* no watch yet: the feeder's usual next_s */
  env.DB.q("DELETE FROM device_watch");
  let r = await sync(f, { fw: "3.2.0" });
  ok(r.status === 200 && r.json.next_s === 1800, "nobody has it open: next_s is the usual 30 min", r.json);
  const l1 = (await cmd("log.get", { k: "file", f: 403 })).id, l2 = (await cmd("log.get", { k: "file", f: 404 })).id;
  const sy = (await cmd("sync")).id;
  r = await sync(f, { fw: "3.2.0" });
  ok(r.status === 200 && r.json.cmd.map(c => c.id).join() === String(l1),
     "two sessions asked for: the answer stops before the second log.get (the feeder skips ids under the highest it saw)", r.json.cmd);
  ok(st(l1) === "sent" && st(l2) === "wait" && st(sy) === "wait", "only the first is marked sent", [st(l1), st(l2), st(sy)]);
  r = await sync(f, { fw: "3.2.0", done: [{ id: l1, ok: true, r: "30 KB -> 8 KB" }] });
  ok(r.json.cmd.map(c => c.id).join() === l2 + "," + sy, "its done is in: the second one goes, and what came after it", r.json.cmd);
  r = await sync(f, { fw: "3.2.0", done: [{ id: l2, ok: true, r: "30 KB -> 8 KB" }, { id: sy, ok: true }] });
  /* the update 3.2.0 slept through: "rolled back" -> the Worker restarts it */
  const up = (await cmd("fw.update", { v: "3.2.3", f: "HuntersFeeder-3.2.3.hfu", s: 1341000 })).id;
  r = await sync(f, { fw: "3.2.0" });
  ok(r.json.cmd.some(c => c.id === up), "(the update goes out)", r.json.cmd);
  r = await sync(f, { fw: "3.2.0", done: [{ id: up, ok: false, r: "rolled back" }] });
  const rb = r.json.cmd.find(c => c.c === "sys.reboot");
  ok(rb && st(up) === "fail", "3.2.0 reports \"rolled back\": the same answer carries a restart (the new slot starts)", r.json.cmd);
  ok(env.DB.q("SELECT txt FROM device_term WHERE device_id = ? AND k = 'srv' ORDER BY id DESC LIMIT 1", f.id)[0].txt.includes("slept before its restart"),
     "the terminal says why");
  r = await sync(f, { fw: "3.2.0", done: [{ id: up, ok: false, r: "rolled back" }] });
  ok(env.DB.q("SELECT COUNT(*) AS n FROM device_cmds WHERE device_id = ? AND cmd = 'sys.reboot'", f.id)[0].n === 1,
     "the same report again: no second restart while one waits");
  r = await sync(f, { fw: "3.2.3", done: [{ id: rb.id, ok: true, r: "restarting" }] });
  const up2 = (await cmd("fw.update", { v: "3.2.4", f: "HuntersFeeder-3.2.4.hfu", s: 1341000 })).id;
  r = await sync(f, { fw: "3.2.3" });
  r = await sync(f, { fw: "3.2.3", done: [{ id: up2, ok: false, r: "rolled back" }] });
  ok(!r.json.cmd.some(c => c.c === "sys.reboot"), "3.2.3 restarts by itself: its \"rolled back\" is a real one, no restart", r.json.cmd);
  r = await sync(f, { fw: "3.2.3", done: [{ id: up, ok: false, r: "rolled back" }] });
  /* somebody looks at it in the portal: next_s 60 */
  ok((await api("GET", P)).status === 200, "(the owner opens the feeder)");
  r = await sync(f, { fw: "3.2.3" });
  ok(r.json.next_s === 60, "while it is open: next_s 60", r.json.next_s);
  env.DB.q("UPDATE device_watch SET until = ? WHERE device_id = ?", sec() - 1, f.id);
  r = await sync(f, { fw: "3.2.3" });
  ok(r.json.next_s === 1800, "WATCH_HOLD_S after the last look: the usual again", r.json.next_s);
  env = envBefore;
}

console.log("2026-12-15: the log detail (log.cloud_lvl, firmware 3.2.4), the terminal's filters, the download's rate");
{
  freshIp();
  const envBefore = env;
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: KEY_HEX, DEVICE_KEY_WRAP: WRAP_HEX });
  const own = (await mailLogin("podrobno@example.si")).json;
  const api = (m, p, body) => call(m, p, { token: own.token, body });
  const f = feeder("HF-0032C0", "9");
  ok((await pairOk(f, own.token)).status === 204, "(a feeder paired and confirmed)");
  const P = "/api/device/HF-0032C0";
  let r = await sync(f, { fw: "3.2.3" });
  r = await api("POST", P + "/cfg", { set: { "log.cloud_lvl": 0 } });
  ok(r.status === 400 && r.json.error === "fw" && r.json.key === "log.cloud_lvl" && r.json.need === "3.2.4",
     "3.2.3 does not know it: refused (it would wait for the feeder forever)", r.json);
  for (const v of [-1, 5, 1.5, "1", null, true])
    ok((await api("POST", P + "/cfg", { set: { "log.cloud_lvl": v } })).status === 400, "log.cloud_lvl " + JSON.stringify(v) + ": 400");
  r = await sync(f, { fw: "3.2.4", state: { "log.cloud_lvl": 1 } });
  r = await api("POST", P + "/cfg", { set: { "log.cloud_lvl": 0 } });
  ok(r.status === 200 && r.json.cfg.pending.join() === "log.cloud_lvl" && r.json.cfg.want["log.cloud_lvl"] === 0,
     "3.2.4: taken, waiting for the feeder", r.json.cfg);
  ok(portalCfgVal(r.json.cfg && { cfg: r.json.cfg, state: { "log.cloud_lvl": 1 } }, "log.cloud_lvl") === 0, "the portal shows the value sent, not the old one");
  r = await sync(f, { fw: "3.2.4" });
  ok(JSON.stringify(r.json.cfg) === JSON.stringify({ rev: 1, set: { "log.cloud_lvl": 0 } }), "the feeder gets it", r.json.cfg);
  r = await sync(f, { fw: "3.2.4", ack: { rev: 1, ok: ["log.cloud_lvl"] }, state: { "log.cloud_lvl": 0 } });
  const det = (await api("GET", P)).json;
  ok(det.cfg.pending.length === 0 && det.state["log.cloud_lvl"] === 0, "acknowledged: the state says low", det.cfg);
  env = envBefore;

  /* the terminal's filters: a line's topic from its tag, a line without one goes with the one above */
  const hp = portal();
  const txt = "── dnevnik · 12:40 ──\n📶 [NET] registered\n✉️ [SMS] IN #0 \"INFO\"\n⚠️ [SMS] send failed\n🚀 [BOOT] Error ring: 2\n" +
              "   1  2026-12-15 03:06  E_MOTOR_JAM  0\n📡 [ESP32]-->[SIM7070G]: AT+CSQ\n📡 [SIM:INFO] busy\n💾 [LOGFS] saved\n" +
              "☁️ [CLOUD] exchange\n⚙️ [MOTOR] init\n🔋 [BATT] 3675 mV\n🛰️ [GNSS] fix\n\t📍 setup(): 📍 loop(): \n❌ [OTA] bad\n";
  const cats = hp.lineCats(txt.split("\n").slice(0, -1)).map(c => c[0] + (c[1] ? "!" : ""));
  ok(cats.join() === "hdr,net,sms,sms!,sys,sys,modem,modem,store,cloud,feed,power,gps,sys,cloud!",
     "topics: [NET] net, [SMS] sms (⚠️ a fault too), the error table goes with [BOOT], [SIM:INFO] modem, 📍 sys", cats.join());
  let fl = hp.filterText(txt, []);
  ok(fl.txt === txt && fl.hid === 0 && fl.n.sms === 2 && fl.n.bad === 2 && fl.n.sys === 3, "nothing off: the text as it is", fl.n);
  fl = hp.filterText(txt, ["net", "modem", "cloud", "store", "feed", "power", "gps", "sys", "bad"]);
  ok(fl.txt === "── dnevnik · 12:40 ──\n✉️ [SMS] IN #0 \"INFO\"\n⚠️ [SMS] send failed\n" && fl.hid === 12,
     "only SMS: the heading stays, the rest hidden", JSON.stringify(fl.txt));
  fl = hp.filterText(txt, ["net", "sms", "modem", "cloud", "store", "feed", "power", "gps", "sys"]);
  ok(fl.txt === "── dnevnik · 12:40 ──\n⚠️ [SMS] send failed\n❌ [OTA] bad\n", "only faults and warnings: from every topic", JSON.stringify(fl.txt));
  fl = hp.filterText(txt, ["sms"]);
  ok(fl.txt.includes("⚠️ [SMS] send failed") && !fl.txt.includes("IN #0"), "SMS off, faults on: the SMS fault still shows");
  /* the session's header line names it */
  const inf = hp.sessInfo("HuntersFeeder session 000404 | part 2\nfw 3.2.3 | x | boot #250 | reset: SW\n---- log ----\n" +
                          "🚀 [BOOT] x\n[ERROR] E_OTA_FAIL 11\n---- end: deep sleep (RING) | 20 s\n");
  ok(inf.fw === "3.2.3" && inf.boot === "250" && inf.part === "2" && inf.err === "E_OTA_FAIL" && inf.end === "deep sleep (RING)",
     "a session's name: firmware, boot, part, first fault, its end", inf);
  /* the update's rate and time left: from what the page saw lately, else since the start */
  const fw = { file: "u.hfu", size: 1300000, got: 650000, t0: 1000, t: 1500 };
  let di = hp.dlInfo(fw, 1510, []);
  ok(di.pct === 50 && di.rate === 1300 && di.eta === 500 && di.stale === 10, "average since the start: 1300 B/s, 500 s to go", di);
  di = hp.dlInfo(fw, 1510, [[1400, 520000], [1500, 650000]]);
  ok(di.rate === 1300 && di.eta === 500, "two looks 100 s apart: the same rate", di);
  di = hp.dlInfo(fw, 1510, [[1490, 640000], [1500, 650000]]);
  ok(di.rate === 1300, "looks under 30 s apart: the average", di);
  di = hp.dlInfo({ file: "u.hfu", size: 100, got: 0, t0: 0, t: 0 }, 50, []);
  ok(di.rate === 0 && di.eta === null, "nothing yet: no rate, no time", di);
  ok(hp.dur(42) === "42 s" && hp.dur(600) === "10 min" && hp.dur(3900) === "1 h 5 min", "durations", [hp.dur(42), hp.dur(600), hp.dur(3900)]);
}

console.log("firmware 3.3: the ready window, the light answer, how long a command lives");
{
  freshIp();
  const envBefore = env;
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: KEY_HEX, DEVICE_KEY_WRAP: WRAP_HEX });
  const own = (await mailLogin("pripravljen@example.si")).json;
  const api = (m, p, body) => call(m, p, { token: own.token, body });
  const f = feeder("HF-0033A0", "7"), P = "/api/device/HF-0033A0", V = { fw: "3.3.0" };
  ok((await pairOk(f, own.token)).status === 204, "(a feeder paired and confirmed)");
  const base = { "cloud.sync_min": 15, "batt.pct": 80, "batt.v": 4.05, "feed.pct": 100, "feed.level_pct": 62, "sig.pct": 50 };
  let r = await sync(f, Object.assign({ state: base, ready: 300 }, V));
  ok(r.status === 200 && r.json.next_s === 900 && r.json.stay === undefined, "nobody has the page open: no stay, the usual next_s", r.json);
  let n = (await api("GET", P + "/now")).json;
  ok(n.ready_until === n.now + 300 && n.state["feed.level_pct"] === 62 && n.fw === "3.3.0" && n.role === "owner", "GET now: ready for 300 s, the state with it", n);
  ok(n.next === n.seen + 900 && n.cfg.rev === 0 && Array.isArray(n.cmds) && Array.isArray(n.log), "its next contact, settings, commands, events", n);
  const n2 = (await api("GET", P + "/now?seq=" + n.seq + "&n=-1")).json;
  ok(n2.state === undefined && n2.seq === n.seq, "the same seq known: no state again", Object.keys(n2));
  ok((await sync(f, Object.assign({ ready: 3601 }, V))).status === 400 && (await sync(f, Object.assign({ ready: "x" }, V))).status === 400, "a ready that is no number of seconds: 400");
  r = await sync(f, Object.assign({ ready: 0 }, V));
  ok(r.status === 200 && (await api("GET", P + "/now")).json.ready_until === 0, "ready 0: the window is over");
  await sync(f, Object.assign({ ready: 200 }, V));
  await sync(f, V);
  ok((await api("GET", P + "/now")).json.ready_until === 0, "a request without ready: asleep again after it");

  /* stay: the page is used, not only open */
  env.DB.q("DELETE FROM device_watch");
  await api("GET", P + "/now");
  r = await sync(f, V);
  ok(r.json.stay === undefined && r.json.next_s === 900, "open but not touched: no stay, next_s not shortened (3.3 is woken by SMS)", r.json);
  await api("GET", P + "/now?touch=1");
  r = await sync(f, V);
  ok(r.json.stay === 1, "the page touched: stay 1", r.json);
  shift += 150000;
  r = await sync(f, V);
  ok(r.json.stay === undefined, "two and a half minutes later: no stay any more", r.json);
  const w0 = env.DB.q("SELECT until, touch FROM device_watch WHERE device_id = ?", f.id)[0];
  await api("GET", P + "/now?touch=1");
  const w1 = env.DB.q("SELECT until, touch FROM device_watch WHERE device_id = ?", f.id)[0];
  shift += 5000;
  await api("GET", P + "/now?touch=1");
  const w2 = env.DB.q("SELECT until, touch FROM device_watch WHERE device_id = ?", f.id)[0];
  ok(w1.touch > w0.touch && w2.touch === w1.touch && w2.until === w1.until, "the watch row is written once in a while, not on every look", [w0, w1, w2]);

  /* an exchange every 5 s is taken, only while ready */
  let bad = 0;
  for (let i = 0; i < 300; i++) if ((await sync(f, Object.assign({ ready: 250 }, V))).status !== 200) bad++;
  ok(bad === 0, "300 exchanges in an hour while ready: all taken", bad);
  const s0 = env.DB.q("SELECT COUNT(*) AS n FROM device_samples WHERE device_id = ?", f.id)[0].n;
  for (let i = 0; i < 5; i++) await sync(f, Object.assign({ ready: 250, state: base }, V));
  ok(env.DB.q("SELECT COUNT(*) AS n FROM device_samples WHERE device_id = ?", f.id)[0].n - s0 <= 1, "one sample per 10 min, not one per exchange");
  shift += 660000;
  await sync(f, Object.assign({ state: base }, V));
  const smp = env.DB.q("SELECT feed_pct, batt_pct FROM device_samples WHERE device_id = ? ORDER BY t DESC LIMIT 1", f.id)[0];
  ok(smp.feed_pct === 62 && smp.batt_pct === 80, "the sample has what is left, not the sensor's 100", smp);

  /* how long a command lives */
  const life = async (c, a, x) => { const j = (await api("POST", P + "/cmd", Object.assign({ c, a: a || {} }, x || {}))).json; const q = j.cmds[0]; await api("POST", P + "/cancel", { id: q.id }); return q.expires - q.created; };
  shift += 60000;
  const seen = (await api("GET", P + "/now")).json, left = seen.next - seen.now;
  let t = await life("feed.now", { s: 3 });
  ok(Math.abs(t - left - 600) <= 2, "asleep, feed now: until its next contact and 10 min more", [t, left]);
  t = await life("feed.now", { s: 3 }, { wake: 1 });
  ok(t === 600, "with the SMS on its way (wake): 10 min", t);
  await sync(f, Object.assign({ ready: 300 }, V));
  t = await life("feed.now", {});
  ok(t === 600, "ready: 10 min", t);
  await sync(f, Object.assign({ state: Object.assign({}, base, { "cloud.sync_min": 300 }) }, V));
  t = await life("hop.fill");
  ok(Math.abs(t - 18600) <= 2, "a feeder that looks in every 5 h: a command lives until then", t);
  t = await life("fw.update", { v: "3.3.1", f: "HuntersFeeder-3.3.1.hfu", s: 1341000 });
  ok(Math.abs(t - 28800) <= 2, "an update: until then and the 3 h it may take", t);

  /* the settings and the command of 3.3 */
  ok((await api("POST", P + "/cfg", { set: { "ota.auto": true, "feed.barrel_kg": 25.5, "feed.g_fs": 0 } })).status === 200, "ota.auto, kg and g/fs are taken");
  ok((await api("POST", P + "/cfg", { set: { "feed.barrel_kg": 501 } })).status === 400 && (await api("POST", P + "/cfg", { set: { "feed.g_fs": -1 } })).status === 400, "out of range: 400");
  const g = feeder("HF-0033A1", "8");
  await pairOk(g, own.token);
  await sync(g, { fw: "3.2.4", state: base });
  r = await api("POST", "/api/device/HF-0033A1/cfg", { set: { "ota.auto": true } });
  ok(r.status === 400 && r.json.error === "fw" && r.json.need === "3.3.0", "a 3.2.4 feeder does not know them: 400 fw", r.json);
  r = await api("POST", "/api/device/HF-0033A1/cmd", { c: "hop.fill" });
  ok(r.status === 400 && r.json.error === "fw", "nor hop.fill", r.json);

  /* the events of 3.3 and the year */
  const day = 86400, t0 = sec();
  r = await sync(f, Object.assign({ ev: [{ n: 0, t: t0 - 70 * day, k: "feed", ms: 4000, fs: 4, why: "sched", end: "ok", lv: 90, b: 81 },
                                         { n: 1, t: t0 - 10, k: "feed", ms: 3000, fs: 2.5, why: "cloud", end: "stop", lv: 60, b: 80 },
                                         { n: 2, t: t0 - 5, k: "fill", end: "full" }, { n: 3, t: t0 - 2, k: "jam", ms: 900, fs: 0.4, why: "sms" }] }, V));
  ok(r.json.ev_ok === 3, "throws, a jam and a fill are taken", r.json);
  n = (await api("GET", P + "/now?n=0")).json;
  ok(n.log.length === 3 && n.log[0].n === 1 && n.log[0].d.lv === 60 && n.log[0].d.end === "stop" && n.log[1].k === "fill", "now?n=0: the events after 0, oldest first", n.log);
  r = await api("GET", P + "/year");
  ok(r.status === 200 && r.json.months.length >= 1 && r.json.months.reduce((a, m) => a + m[2], 0) === 1 &&
     Math.abs(r.json.months.reduce((a, m) => a + m[3], 0) - 4) < 0.01,
     "the year: throws and full-speed seconds per month; a stopped feed with a jam 8 s after it threw nothing (3.3.1), jams not counted", r.json);
  r = await sync(f, Object.assign({ ev: [{ n: 4, t: t0 + 1, k: "feed", ms: 2000, fs: 1.5, why: "app", end: "stop", lv: 59, b: 80 },
                                         { n: 5, t: t0 + 300, k: "jam" }] }, V));
  r = await api("GET", P + "/year");
  ok(Math.abs(r.json.months.reduce((a, m) => a + m[3], 0) - 5.5) < 0.01, "a stopped feed with its jam 5 min later still counts (not that jam's run)", r.json);

  /* strangers */
  const other = (await mailLogin("tujec33@example.si")).json;
  ok((await call("GET", P + "/now", { token: other.token })).status === 404 && (await call("GET", P + "/year", { token: other.token })).status === 404 &&
     (await call("GET", P + "/now")).status === 401, "another account: 404; signed out: 401");
  ok((await api("POST", P + "/now", {})).status === 404 && (await api("POST", P + "/year", {})).status === 404, "now and year are only read");
  env = envBefore;
}

console.log("the developer code and the company's list (DEV_CODE, ADMIN_EMAILS)");
{
  freshIp();
  const envBefore = env;
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: KEY_HEX, DEVICE_KEY_WRAP: WRAP_HEX });
  const own = (await mailLogin("razvijalec@example.si")).json;
  const api = (m, p, body) => call(m, p, { token: own.token, body });
  const f = feeder("HF-0033B0", "6"), P = "/api/device/HF-0033B0", V = { fw: "3.3.0" };
  await pairOk(f, own.token);
  await sync(f, Object.assign({ state: { "cloud.sync_min": 15 } }, V));
  let me = (await api("GET", "/api/me")).json;
  ok(me.dev.need === false && me.dev.open === true && me.admin === false, "no DEV_CODE set: the developer mode is open, nobody is the company", me.dev);
  ok((await api("GET", P + "/term")).status === 200 && (await api("GET", "/api/fleet")).status === 404, "the terminal answers; the list of feeders does not exist");
  env = Object.assign({}, env, { DEV_CODE: "Srna-42" });
  me = (await api("GET", "/api/me")).json;
  ok(me.dev.need === true && me.dev.open === false, "DEV_CODE set: locked", me.dev);
  const st = async (m, p, b) => { const r = await api(m, p, b); return r.status + " " + ((r.json && r.json.error) || ""); };
  ok(await st("GET", P + "/term") === "403 dev" && await st("POST", P + "/cmd", { c: "log.get", a: { k: "ram" } }) === "403 dev" &&
     await st("POST", P + "/cmd", { c: "live", a: { m: 5 } }) === "403 dev" && await st("POST", P + "/cfg", { set: { "log.cloud_lvl": 2 } }) === "403 dev" &&
     await st("POST", P + "/cmd", { c: "fw.update", a: { v: "3.2.4", f: "HuntersFeeder-3.2.4.hfu", s: 1341000, o: true } }) === "403 dev",
     "locked: the terminal, the log, live, the log detail, an older version: 403 dev");
  ok((await api("POST", P + "/cmd", { c: "fw.update", a: { v: "3.3.1", f: "HuntersFeeder-3.3.1.hfu", s: 1341000 } })).status === 200 &&
     (await api("POST", P + "/cmd", { c: "sys.reboot" })).status === 200, "a newer version and a restart stay the user's own");
  ok(await st("POST", "/api/me/dev", { code: "srna" }) === "403 code", "a wrong code: 403");
  let r = await api("POST", "/api/me/dev", { code: " Srna-42 " });
  ok(r.status === 200 && r.json.dev.open === true && (await api("GET", P + "/term")).status === 200, "the code: open", r.json);
  const second = (await mailLogin("razvijalec@example.si")).json;
  ok((await call("GET", P + "/term", { token: second.token })).status === 403, "another sign-in of the same account is still locked");
  await api("POST", "/api/me/dev", { off: 1 });
  ok((await api("GET", P + "/term")).status === 403, "off: locked again");
  await api("POST", "/api/me/dev", { code: "Srna-42" });
  shift += 31 * 86400000;
  const again = (await mailLogin("razvijalec@example.si")).json;
  ok((await call("GET", P + "/term", { token: again.token })).status === 403, "a month later: the code again");
  let busy = 0;
  for (let i = 0; i < 12; i++) if ((await call("POST", "/api/me/dev", { token: again.token, body: { code: "x" + i } })).status === 429) busy++;
  ok(busy >= 2, "guessing is limited", busy);

  /* the company's list */
  env = Object.assign({}, env, { ADMIN_EMAILS: "nekdo@example.si, Razvijalec@example.si", DEV_CODE: undefined });
  const adm = (m, p, body) => call(m, p, { token: again.token, body });
  await sync(f, Object.assign({ state: { "cloud.sync_min": 15, "batt.pct": 12, "calib.motor_stuck": true, "sys.name": "Skrivna dolina", "ota.auto": false } }, V));
  ok((await adm("GET", "/api/me")).json.admin === true, "an ADMIN_EMAILS account is the company");
  r = await adm("GET", "/api/fleet");
  const row = r.json.devices.find(x => x.id === f.id);
  ok(r.status === 200 && row && row.fw === "3.3.0" && row.batt === 12 && row.bad.join() === "jam,batt" && row.mine === true && row.auto === false, "every feeder: version, battery, faults", row);
  ok(!/Skrivna|example\.si|gnss/.test(r.text), "no name, no owner, no place in it");
  shift += 7200000;
  ok((await adm("GET", "/api/fleet")).json.devices.find(x => x.id === f.id).bad.includes("silent"), "two hours of silence from one that looks in every 15 min: silent");
  ok((await adm("POST", "/api/fleet/rollout", { v: "3.3.1", stage: "x" })).status === 400 && (await adm("POST", "/api/fleet/rollout", { v: "3.3.1", stage: "mine" })).json.rollout[0].stage === "mine",
     "a stage is kept, an unknown one refused");
  const str = (await mailLogin("navaden@example.si")).json;
  ok((await call("GET", "/api/fleet", { token: str.token })).status === 404 && (await call("POST", "/api/fleet/rollout", { token: str.token, body: { v: "3.3.1", stage: "all" } })).status === 404,
     "anyone else: 404");
  env = envBefore;
}

console.log("a release needs the company's password");
{
  freshIp();
  const envBefore = env;
  env = Object.assign({}, env, { ADMIN_EMAILS: "izdaja@example.si", ADMIN_PASS: "dolgo-geslo-podjetja" });
  const co = (await mailLogin("izdaja@example.si")).json;
  const go = () => call("POST", "/api/fleet/rollout", { token: co.token, body: { v: "9.9.9", stage: "all" } });
  let r = await call("GET", "/api/fleet", { token: co.token });
  ok(r.status === 200 && r.json.lock === true, "the list is there, and says that the release is locked");
  r = await go();
  ok(r.status === 403 && r.json.error === "pass" && env.DB.q("SELECT * FROM fw_rollout WHERE v = '9.9.9'").length === 0, "signed in but no password: refused, nothing kept", r.json);
  ok((await call("POST", "/api/support/unlock", { token: co.token, body: { pass: "dolgo-geslo-podjetja" } })).json.open === true, "(the password)");
  r = await go();
  ok(r.status === 200 && r.json.lock === false && r.json.rollout.some(x => x.v === "9.9.9" && x.stage === "all"), "with it: released", r.json.rollout);
  shift += 12 * 3600000 + 1000;
  ok((await go()).status === 403, "12 hours later it asks again");
  env.DB.q("DELETE FROM fw_rollout");
  env = envBefore;
}

console.log("support access: the company in a customer's account (ADMIN_PASS, account number, a 15 min code)");
{
  freshIp();
  const envBefore = env, PASS = "Hrast in jelen 1987";
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: KEY_HEX, DEVICE_KEY_WRAP: WRAP_HEX, ADMIN_EMAILS: "Pod.Jetje@gmail.com", ADMIN_PASS: undefined, DEV_CODE: "Srna-42" });
  const cu = (await mailLogin("stranka@example.si")).json, other = (await mailLogin("druga@example.si")).json, co = (await mailLogin("podjetje@gmail.com")).json;
  const his = (m, p, body) => call(m, p, { token: cu.token, body });
  const us = (m, p, body) => call(m, p, { token: co.token, body });
  const f = feeder("HF-00CC01", "9"), P = "/api/device/HF-00CC01";
  await pairOk(f, cu.token);
  await sync(f, { fw: "3.4.0", state: { "cloud.sync_min": 15, "sys.name": "Hrastov rob", "cloud.share_pos": true, "gnss.lat": 46.1, "gnss.lon": 14.5 } });
  await his("POST", "/api/me", { name: "Stranka Prva", phone: "+386 41 000 000", place: "Kras" });
  const st = r => r.status + " " + ((r.json && r.json.error) || "");
  let r, me = (await his("GET", "/api/me")).json;
  const no = me.no, id = env.DB.q("SELECT id FROM accounts WHERE acct_no = ?", no)[0].id;
  const as = (m, p, body, n = no, token = co.token) => call(m, p, { token, body, headers: { "X-HF-As": n } });

  /* the number */
  ok(/^[1-9]\d{7}$/.test(no) && (await his("GET", "/api/me")).json.no === no && me.support.since === null && me.support.exp === null, "every account has a number of its own, always the same", me.support);
  ok((await call("GET", "/api/me", { token: other.token })).json.no !== no && env.DB.q("SELECT COUNT(*) AS n, COUNT(DISTINCT acct_no) AS u FROM accounts WHERE acct_no IS NOT NULL").every(x => x.n === x.u), "no two alike");
  ok((await us("GET", "/api/me")).json.admin === true, "ADMIN_EMAILS goes by mailbox: Gmail's dots do not matter");

  /* without the company's password there is no support at all */
  r = await us("GET", "/api/support");
  ok(r.status === 200 && r.json.on === false && r.json.open === false && st(await us("POST", "/api/support/unlock", { pass: "" })) === "503 off", "no ADMIN_PASS: off", r.json);
  env = Object.assign({}, env, { ADMIN_PASS: "kratko" });
  ok((await us("GET", "/api/support")).json.on === false && st(await us("POST", "/api/support/unlock", { pass: "kratko" })) === "503 off", "a short ADMIN_PASS: off too");
  env = Object.assign({}, env, { ADMIN_PASS: PASS });
  for (const [m, p, b] of [["GET", "/api/support"], ["POST", "/api/support/unlock", { pass: PASS }], ["POST", "/api/support/open", { no, code: "AAAAAAAA" }], ["POST", "/api/support/end", { no }]])
    ok(st(await call(m, p, { token: other.token, body: b })) === "404 not found", "a customer who tries " + p + ": 404, also with the right password");
  ok(st(await us("POST", "/api/support/open", { no, code: "AAAAAAAA" })) === "403 pass" && st(await as("GET", "/api/me")) === "403 support", "before the password: no code can be tried, no account opened");
  r = await us("GET", "/api/support");
  ok(r.json.on === true && r.json.open === false && r.json.list.length === 0, "and no list", r.json);

  /* the password, with the waits */
  ok(st(r = await us("POST", "/api/support/unlock", { pass: "nekaj drugega" })) === "403 pass" && r.json.left === 2, "a wrong password: two tries left", r.json);
  r = await us("POST", "/api/support/unlock", { pass: " " + PASS + " " });
  ok(r.status === 200 && r.json.open === true && r.json.until > Date.now() + 11 * 3600000, "the password: open for 12 hours", r.json);
  ok(st(await as("GET", "/api/me")) === "403 support" && st(await as("GET", P)) === "403 support", "a customer who has not let us in stays closed");

  /* the code */
  r = await his("POST", "/api/me/support", { on: 1 });
  const code = r.json.support_code;
  ok(r.status === 200 && /^[0-9A-HJKMNP-TV-Z]{8}$/.test(code) && r.json.support.exp > Date.now() + 14 * 60000 && r.json.support.exp <= Date.now() + 15 * 60000, "the customer gets a code for 15 minutes", r.json.support);
  ok(!JSON.stringify((await his("GET", "/api/me")).json).includes(code) && !JSON.stringify(env.DB.q("SELECT * FROM accounts")).includes(code), "shown once, kept only as a hash");
  ok(st(await as("GET", "/api/me")) === "403 support", "a code alone opens nothing");
  const second = (await his("POST", "/api/me/support", { on: 1 })).json.support_code;
  ok(st(r = await us("POST", "/api/support/open", { no, code })) === "403 code" && r.json.left === 2, "a new code voids the one before", r.json);
  shift += 16 * 60000;
  ok(st(await us("POST", "/api/support/open", { no, code: second })) === "403 code", "after 15 minutes it is void");

  /* wrong codes from one address: 3, 5 min, 3, 15 min, 3, a day */
  freshIp();
  const guess = n => us("POST", "/api/support/open", { no, code: "0000000" + n });
  let live = (await his("POST", "/api/me/support", { on: 1 })).json.support_code;
  const tri = async () => { const a = []; for (let i = 0; i < 3; i++) a.push(await guess(i)); return a.map(x => x.status + (x.json.left !== undefined ? ":" + x.json.left : "") + (x.json.s ? ">" + x.json.s : "")).join(" "); };
  ok((r = await tri()) === "403:2 403:1 429>300", "three wrong codes: five minutes", r);
  ok(st(await us("POST", "/api/support/open", { no, code: live })) === "429 wait", "the right one has to wait as well");
  worker = await load();
  ok(st(await us("POST", "/api/support/open", { no, code: live })) === "429 wait", "a new Worker instance remembers it");
  { const was = ip; freshIp(); ok(st(await guess(1)) === "403 code", "another address has tries of its own"); ip = was; }
  shift += 301000;
  ok((r = await tri()) === "403:2 403:1 429>900", "three more: fifteen minutes", r);
  shift += 901000;
  ok((r = await tri()) === "403:2 403:1 429>86400", "three more: a day", r);
  shift += 23 * 3600000;
  live = (await his("POST", "/api/me/support", { on: 1 })).json.support_code;
  await us("POST", "/api/support/unlock", { pass: PASS });
  ok(st(await us("POST", "/api/support/open", { no, code: live })) === "429 wait", "23 hours later: still");
  shift += 3700000;
  await us("POST", "/api/support/unlock", { pass: PASS });
  live = (await his("POST", "/api/me/support", { on: 1 })).json.support_code;
  ok((await guess(1)).json.left === 2, "a day later it starts from the beginning");
  freshIp();
  const many = await Promise.all(Array.from({ length: 12 }, (_, i) => guess(i % 8)));
  ok(many.filter(x => x.status === 403).length === 2 && many.filter(x => x.status === 429).length === 10, "twelve at once count one by one", many.map(x => x.status));
  { const a = ip; ip = "2001:db8:1:2::7"; await guess(1); ip = "2001:0db8:1:2:aaaa:bbbb:cccc:1"; ok((await guess(1)).json.left === 1, "an IPv6 /64 is one address"); ip = a; }
  ok(!JSON.stringify(env.DB.q("SELECT * FROM code_tries")).includes("2001"), "no address is kept, only its hash");

  /* in */
  freshIp();
  ok(st(await us("POST", "/api/support/open", { no: "12345678", code: live })) === "403 code", "somebody else's number with a good code: as a wrong code");
  r = await us("POST", "/api/support/open", { no: no.slice(0, 4) + "-" + no.slice(4), code: live.slice(0, 4).toLowerCase() + " " + live.slice(4) });
  ok(r.status === 200 && r.json.no === no && r.json.list.length === 1, "the number and the code: in", r.json);
  ok(r.json.list[0].name === "Stranka Prva" && r.json.list[0].email === "stranka@example.si" && r.json.list[0].phone === "+386 41 000 000" && r.json.list[0].devices[0].id === f.id && r.json.list[0].devices[0].name === "Hrastov rob", "the list says who it is and which feeders", r.json.list[0]);
  ok(st(await us("POST", "/api/support/open", { no, code: live })) === "403 code", "the code works once");
  me = (await as("GET", "/api/me")).json;
  ok(me.email === "stranka@example.si" && me.place === "Kras" && me.acting === true && me.admin === false && me.dev.open === true && me.dev.need === true, "the customer's profile, whole; the developer mode open without its code", me.dev);
  ok((await his("GET", "/api/me")).json.dev.open === false, "the customer's own stays locked");
  r = await as("GET", "/api/devices");
  ok(r.json.devices.length === 1 && r.json.devices[0].name === "Hrastov rob" && r.json.devices[0].pos.length === 2 && r.json.devices[0].role === "owner", "the feeder with its name and place, as its owner sees it", r.json.devices[0]);
  ok((await as("GET", P)).status === 200 && (await as("GET", P + "/term")).status === 200 && (await as("GET", P + "/termdays")).status === 200 && (await as("GET", P + "/now")).status === 200, "the feeder and its terminal");
  ok((await us("GET", P)).status === 404, "without the header it stays the company's own account: 404");
  ok((await as("POST", P + "/cfg", { set: { "cloud.sync_min": 30 } })).status === 200 && (await as("POST", P + "/cmd", { c: "log.get", a: { k: "ram" } })).status === 200, "settings and commands");
  const coId = env.DB.q("SELECT id FROM accounts WHERE email = 'podjetje@gmail.com'")[0].id;
  ok(env.DB.q("SELECT made_by FROM device_cmds WHERE device_id = ? ORDER BY id DESC", f.id)[0].made_by === coId && env.DB.q("SELECT changed_by FROM device_cfg WHERE device_id = ?", f.id)[0].changed_by === coId, "written down as the company's, not the customer's");
  ok((await as("POST", "/api/me", { place: "Kras 2" })).json.place === "Kras 2" && (await us("GET", "/api/me")).json.place !== "Kras 2", "the profile that changes is the customer's");
  await as("GET", "/api/me");
  const log = env.DB.q("SELECT what, device_id, actor FROM support_log WHERE account_id = ? ORDER BY id", id);
  ok(log.filter(x => x.what === "looked").length === 1 && log.some(x => x.what === "cfg cloud.sync_min" && x.device_id === f.id && x.actor === coId) && log.some(x => x.what === "cmd log.get") && log.some(x => x.what === "customer: agreed, code made" && x.actor === id), "the record: who, what, on which feeder", log.map(x => x.what));

  /* what is not in there */
  for (const [m, p, b] of [["POST", "/api/me/delete", { confirm: "stranka@example.si" }], ["POST", "/auth/logout", { all: true }], ["POST", "/api/me/support", { on: 1 }], ["POST", "/api/me/support", { off: 1 }], ["GET", "/api/fleet"], ["POST", "/api/me/dev", { off: 1 }]])
    ok(st(await as(m, p, b)) === "403 support", "not from there: " + m + " " + p);
  ok(st(await as("GET", "/api/support")) === "404 not found" && (await his("GET", "/api/me")).status === 200, "nor the company's list; the customer is still signed in");

  /* who may not */
  ok(st(await as("GET", "/api/me", undefined, no, other.token)) === "403 support" && st(await as("GET", "/api/me", undefined, no, cu.token)) === "403 support", "another customer with the header: 403");
  ok(st(await as("GET", "/api/me", undefined, "")) === "403 support" && st(await as("GET", "/api/me", undefined, "1 OR 1=1")) === "403 support" && st(await as("GET", "/api/me", undefined, (await call("GET", "/api/me", { token: other.token })).json.no)) === "403 support", "a bad number, or a customer who did not let us in: 403");
  const co2 = (await mailLogin("podjetje@gmail.com")).json;
  r = await as("GET", "/api/me", undefined, no, co2.token);
  ok(st(r) === "403 support" && r.json.why === "pass", "another sign-in of ours needs the password again", r.json);
  { const e = env; env = Object.assign({}, env, { ADMIN_EMAILS: "nekdo@example.si" }); ok(st(await as("GET", "/api/me")) === "403 support" && st(await us("GET", "/api/support")) === "404 not found", "out of ADMIN_EMAILS: out at once"); env = e; }
  shift += 12 * 3600000 + 1000;
  r = await as("GET", "/api/me");
  ok(st(r) === "403 support" && r.json.why === "pass", "twelve hours later: the password again", r.json);
  await us("POST", "/api/support/unlock", { pass: PASS });
  ok((await as("GET", "/api/me")).status === 200, "then the customer opens without a new code");

  /* the end */
  ok((await his("GET", "/api/me")).json.support.since > 0, "the customer sees that we may come in");
  r = await his("POST", "/api/me/support", { off: 1 });
  ok(r.json.support.since === null && st(await as("GET", P)) === "403 support" && (await us("GET", "/api/support")).json.list.length === 0, "the customer ends it: closed at the next request");
  const c3 = (await his("POST", "/api/me/support", { on: 1 })).json.support_code;
  await us("POST", "/api/support/open", { no, code: c3 });
  ok((await as("GET", P)).status === 200 && (await us("POST", "/api/support/end", { no })).json.list.length === 0 && st(await as("GET", P)) === "403 support", "or we do");
  const c4 = (await his("POST", "/api/me/support", { on: 1 })).json.support_code;
  await us("POST", "/api/support/open", { no, code: c4 });
  await us("POST", "/api/support/unlock", { off: 1 });
  ok(st(await as("GET", P)) === "403 support" && (await us("GET", "/api/support")).json.open === false, "locked by hand: closed");

  /* the password's own waits hold for the account from every address */
  const seq = [];
  for (let i = 0; i < 4; i++) { freshIp(); seq.push((await us("POST", "/api/support/unlock", { pass: "ugibam " + i })).status); }
  ok(seq.join() === "403,403,429,429" && (await us("POST", "/api/support/unlock", { pass: PASS })).status === 429, "wrong passwords from many addresses are counted together", seq);
  shift += 301000;
  ok((await us("POST", "/api/support/unlock", { pass: PASS })).status === 200, "five minutes later the right one is good");
  await his("POST", "/api/me/delete", { confirm: "stranka@example.si" });
  ok(st(await as("GET", "/api/me")) === "403 support" && (await us("GET", "/api/support")).json.list.length === 0, "a deleted account: gone from the list");
  ok(/X-HF-As/.test((await call("OPTIONS", "/api/me")).headers.get("Access-Control-Allow-Headers")), "the browser may send the header");
  env = envBefore;
}

console.log("a database from before support access gets its columns");
{
  freshIp();
  const save = { worker, env }, db1 = d1();
  ["CREATE TABLE customers (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, name TEXT, phone TEXT, place TEXT, lang TEXT, news INTEGER NOT NULL DEFAULT 0, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL, note TEXT)",
   "CREATE TABLE accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, customer_id INTEGER NOT NULL REFERENCES customers(id), google_sub TEXT UNIQUE, pair_code TEXT UNIQUE, created INTEGER NOT NULL, last_login INTEGER NOT NULL, pair_exp INTEGER)",
   "CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id), created INTEGER NOT NULL, expires INTEGER NOT NULL, dev INTEGER NOT NULL DEFAULT 0)",
   "INSERT INTO customers (id, email, first_seen, last_seen) VALUES (1, 'stari@example.si', 1, 1)",
   "INSERT INTO accounts (id, email, customer_id, created, last_login) VALUES (1, 'stari@example.si', 1, 1, 1)"].forEach(q => db1.exec(q));
  worker = await load(); env = { DB: db1, RESEND_API_KEY: "re", NOTIFY_FROM: VERIFIED };
  const s = (await mailLogin("stari@example.si")).json;
  const r = await call("GET", "/api/me", { token: s && s.token });
  ok(r.status === 200 && /^\d{8}$/.test(r.json.no) && r.json.since === 1, "the old account signs in and has a number", r.json);
  ({ worker, env } = save);
}

console.log("automatic updates: by day, a good battery, no feeding soon, only what is released");
{
  freshIp();
  const envBefore = env;
  worker = await load();                     /* the latest version is cached per instance */
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: KEY_HEX, DEVICE_KEY_WRAP: WRAP_HEX, ADMIN_EMAILS: "podjetje@example.si" });
  env.DB.q("DELETE FROM fw_rollout");
  FW_FILES.set("latest.json", Buffer.from(JSON.stringify({ ver: "3.4.0", file: "HuntersFeeder-3.4.0.hfu", size: 1350000 })));
  const co = (await mailLogin("podjetje@example.si")).json, cu = (await mailLogin("kupec@example.si")).json;
  const mine = feeder("HF-00AA01", "5"), his = feeder("HF-00AA02", "4");
  await pairOk(mine, co.token); await pairOk(his, cu.token);
  const hour = () => +new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Ljubljana", hour: "2-digit", hourCycle: "h23" }).format(new Date(Date.now()));
  const goHour = h => { while (hour() !== h) shift += 1800000; };
  const roll = (v, stage) => call("POST", "/api/fleet/rollout", { token: co.token, body: { v, stage } });
  const S = (x = {}) => ({ fw: "3.3.0", state: Object.assign({ "cloud.sync_min": 15, "ota.auto": true, "batt.pct": 80, "next.at": sec() + 6 * 3600 }, x) });
  const up = r => (r.json.cmd || []).filter(c => c.c === "fw.update");
  goHour(11);
  ok(up(await sync(mine, S())).length === 0, "not released to anyone: nothing goes out");
  await roll("3.4.0", "mine");
  goHour(8);
  ok(up(await sync(mine, S())).length === 0, "at 8 in the morning: not yet");
  goHour(11);
  ok(up(await sync(mine, S({ "ota.auto": false }))).length === 0, "the switch is off: nothing");
  ok(up(await sync(mine, S({ "batt.pct": 50 }))).length === 0, "a battery at 50 %: nothing");
  ok(up(await sync(mine, S({ "next.at": sec() + 3600 }))).length === 0, "a feeding in an hour: nothing");
  ok(up(await sync(his, S())).length === 0, "stage mine: a customer's feeder gets nothing");
  await call("GET", "/api/device/HF-00AA01/now?touch=1", { token: co.token });
  ok(up(await sync(mine, S())).length === 0, "somebody is using the feeder: not now");
  shift += 180000;
  let r = await sync(mine, S());
  ok(up(r).length === 1 && up(r)[0].a.v === "3.4.0" && up(r)[0].a.s === 1350000 && up(r)[0].a.o === undefined, "all conditions met: the update goes out", r.json.cmd);
  ok(up(await sync(mine, Object.assign(S(), { done: [{ id: up(r)[0].id, ok: false, r: "dl stall 45%" }] }))).length === 0, "it failed: not again the same day");
  shift += 24 * 3600000;
  r = await sync(mine, S());
  ok(up(r).length === 1, "the next day: the second try", r.json.cmd);
  await sync(mine, Object.assign(S(), { done: [{ id: up(r)[0].id, ok: false, r: "dl stall 45%" }] }));
  shift += 24 * 3600000;
  ok(up(await sync(mine, S())).length === 0, "two tries and no more");
  await roll("3.4.0", "all");
  r = await sync(his, S());
  ok(up(r).length === 1, "stage all: the customer's feeder too", r.json.cmd);
  await sync(his, Object.assign(S(), { done: [{ id: up(r)[0].id, ok: false, r: "rolled back battery" }] }));
  shift += 24 * 3600000;
  ok(up(await sync(his, S())).length === 0, "its self-test sent that version back: never again by itself");
  env.DB.q("DELETE FROM device_cmds WHERE cmd = 'fw.update'");
  await roll("3.4.0", "ten");
  for (let i = 0; i < 10; i++) env.DB.q("INSERT INTO device_cmds (device_id, cmd, args, created, expires, status) VALUES (?, 'fw.update', '{\"v\":\"3.4.0\"}', 1, 2, 'ok')", "HF-0000" + (10 + i));
  ok(up(await sync(his, S())).length === 0, "stage ten: ten feeders have it, the eleventh waits");
  env.DB.q("DELETE FROM device_cmds WHERE device_id = 'HF-000010'");
  ok(up(await sync(his, S())).length === 1, "nine: it is the tenth");
  env.DB.q("DELETE FROM device_cmds WHERE cmd = 'fw.update'");
  await roll("3.4.0", "stop");
  ok(up(await sync(his, S())).length === 0, "stopped: nothing");
  await roll("3.4.0", "all");
  ok(up(await sync(his, Object.assign(S(), { fw: "3.4.0" }))).length === 0, "it runs that version already: nothing");
  FW_FILES.delete("latest.json");
  env = envBefore;
}

console.log("the simulator does what firmware 3.3 must (tools/hf-sim.mjs)");
{
  freshIp();
  const envBefore = env;
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: KEY_HEX, DEVICE_KEY_WRAP: WRAP_HEX });
  const own = (await mailLogin("sim33@example.si")).json;
  const api = (m, p, body) => call(m, p, { token: own.token, body });
  const send = async (p, headers, body, method = "POST") => {
    const res = await worker.fetch(new Request("https://w.test" + p, { method, headers, body }), env, ctx);
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { status: res.status, text: new TextDecoder().decode(bytes), bytes, sig: res.headers.get("X-HF-Sig") };
  };
  const sim = new SimFeeder(newFeeder("HF-0033C0"), send, { fw: "3.3.0" }), P = "/api/device/HF-0033C0";
  ok((await sim.pair(await codeOf(own.token), KEY_HEX)).ok, "(paired)");
  await confirmOf(own.token, sim.s.id);
  await sim.session(true);
  ok((await api("GET", P + "/now")).json.ready_until === 0, "a look without news: not ready");
  sim.wake();
  await sim.session(true);
  let n = (await api("GET", P + "/now")).json;
  ok(n.ready_until - n.now > 295, "an SMS BUDI: ready for 300 s", n.ready_until - n.now);
  shift += 200000;
  await sim.session(true);
  n = (await api("GET", P + "/now")).json;
  ok(n.ready_until - n.now <= 101, "200 s later 100 are left", n.ready_until - n.now);
  await api("POST", P + "/cfg", { set: { "feed.barrel_kg": 24 } });
  await sim.session(true);
  n = (await api("GET", P + "/now")).json;
  ok(n.ready_until - n.now > 295 && n.cfg.pending.length === 0 && n.state["feed.barrel_kg"] === 24, "a change it takes: the full time again", [n.ready_until - n.now, n.cfg]);
  shift += 301000;
  await sim.session(true);
  ok((await api("GET", P + "/now")).json.ready_until === 0 && !sim.ready(), "then it is over, and the portal hears it");
  await api("GET", P + "/now?touch=1");
  await sim.session(true);
  ok(sim.ready() > 295, "somebody uses the page when it looks in: it stays");

  /* the hopper: filled, emptied once, then kilograms */
  ok((await api("POST", P + "/cmd", { c: "hop.fill" })).status === 200, "(hop.fill)");
  await sim.session(true);
  await sim.session(true);                   /* 5 s later: the state after it */
  n = (await api("GET", P + "/now")).json;
  ok(n.cmds[0].c === "hop.fill" && n.cmds[0].status === "ok" && n.state["feed.fill_sure"] === true && n.state["feed.level_pct"] === undefined, "filled: it counts, and does not know a per cent yet", n.state);
  for (let i = 0; i < 40; i++) sim.feed(3000, "sched");
  await sim.session(true);
  n = (await api("GET", P + "/now")).json;
  ok(n.state["feed.cap_fs"] === 120 && n.state["feed.g_now"] === 200 && n.state["feed.level_pct"] === 0, "the first emptying: 24 kg / 120 fs = 200 g", n.state);
  await api("POST", P + "/cmd", { c: "hop.fill" });
  await sim.session(true);
  sim.feed(12000, "sched");
  await sim.session(true);
  n = (await api("GET", P + "/now")).json;
  ok(n.state["feed.level_pct"] === 90 && n.log.some(e => e.k === "feed" && e.d.lv === 90 && e.d.fs === 12), "filled again and 12 fs thrown: 90 %", n.state["feed.level_pct"]);
  env = envBefore;
}

console.log("Bambi: how much one visitor may ask");
{
  const envBefore = env, aiBefore = aiSays;
  env = Object.assign({}, env, { GEMINI_API_KEY: "g-test" });
  env.DB.q("DELETE FROM ai_use");
  shift += 86400000 - (Date.now() % 86400000) + 3600000;       /* 01:00 UTC: a whole day ahead */
  const say = (text = "Koliko zdr\u017ei baterija?", o = {}) => call("POST", "/", Object.assign({ body: { history: [{ role: "user", text }], lang: "sl" } }, o));
  freshIp();
  aiCalls = [];
  let r = await say();
  ok(r.status === 200 && r.json.reply === "Baterija zdr\u017ei mesec." && aiCalls.length === 1, "answered", r.json);
  ok(aiCalls[0].model === "gemini-3.5-flash-lite" && aiCalls[0].key === "g-test" && aiCalls[0].body.generationConfig.thinkingConfig.thinkingLevel === "minimal",
     "by 3.5 Flash-Lite, the key in a header", aiCalls[0].body.generationConfig);
  await say(); await say();
  r = await say();
  ok(r.status === 429 && r.json.error === "wait" && r.json.s > 50 && r.json.s <= 60 && aiCalls.length === 3, "a 4th in the same minute: wait, and the AI is not asked", r.json);
  ok((await call("POST", "/", { body: { mode: "triage", message: "Koliko stane?" } })).status === 200, "the contact form counts apart: it still works");
  shift += 61000;
  let st = [];
  for (let i = 0; i < 7; i++) { if (i % 3 === 0) shift += 61000; st.push((await say()).status); }
  ok(st.every(x => x === 200), "ten questions in a row are answered", st);
  shift += 61000;
  r = await say();
  ok(r.status === 429 && r.json.s > 500 && r.json.s <= 600, "then ten minutes of rest", r.json);
  const same = ip;
  ok((await say(undefined, { headers: { "User-Agent": "Druga naprava" } })).status === 200, "somebody else behind the same address is not held back");
  shift += 600000;
  ok((await say()).status === 200, "after the rest: again");
  /* ten a day ago do not count today; one with a rest between never waits */
  st = [];
  for (let i = 0; i < 12; i++) { shift += 601000; st.push((await say()).status); }
  ok(st.every(x => x === 200), "a question every ten minutes: never a pause", st);
  env.DB.q("UPDATE ai_use SET nday = 40 WHERE key LIKE 'c|%'");
  shift += 601000;
  r = await say();
  ok(r.status === 429 && r.json.s > 3600, "40 in a day: until midnight (UTC)", r.json);
  env.DB.q("UPDATE ai_use SET nday = 0");
  /* somebody who changes the browser's name every time */
  freshIp();
  st = [];
  for (let i = 0; i < 16; i++) st.push((await say(undefined, { headers: { "User-Agent": "bot " + i } })).status);
  ok(st.slice(0, 15).every(x => x === 200) && st[15] === 429, "15 a minute from one address, whatever the browser says", st);
  freshIp();
  const par = await Promise.all(Array.from({ length: 12 }, () => say()));
  ok(par.filter(x => x.status === 200).length === 3, "12 at once: three", par.map(x => x.status));
  env.DB.q("UPDATE ai_use SET nday = 500 WHERE key = 'all'");
  freshIp();
  r = await say();
  ok(r.status === 429 && r.json.s > 3600, "500 a day for everybody: a flood stops there", r.json);
  env.DB.q("DELETE FROM ai_use");
  ip = "2a00:ee2:1:2:aaaa::1";
  await say(); await say(); await say();
  ip = "2a00:ee2:1:2:bbbb::9";
  ok((await say()).status === 429, "another address of the same IPv6 network: the same visitor");
  ok(!env.DB.q("SELECT key FROM ai_use").some(x => /2a00|10\.0\./.test(x.key)), "no address is kept, only its hash", env.DB.q("SELECT key FROM ai_use"));

  /* a model that fails */
  freshIp();
  aiCalls = [];
  aiSays = q => q.model === "gemini-3.5-flash-lite" ? new Response("{}", { status: 503 }) : aiText("Iz drugega.");
  r = await say();
  ok(r.status === 200 && r.json.reply === "Iz drugega." && aiCalls.map(x => x.model).join() === "gemini-3.5-flash-lite,gemini-3.1-flash-lite", "the first model down: the second answers", aiCalls.map(x => x.model));
  aiCalls = [];
  aiSays = q => q.body.generationConfig.thinkingConfig ? new Response("{}", { status: 400 }) : aiText("Brez.");
  r = await say();
  ok(r.json.reply === "Brez." && aiCalls.length === 2, "a model that refuses our thinking setting: asked without it", r.json);
  aiSays = () => new Response("{}", { status: 429 });
  freshIp();
  st = [];
  for (let i = 0; i < 6; i++) st.push((await say()).status);
  ok(st.every(x => x === 502), "all of them busy: 502, and it does not use up the visitor's questions", st);
  aiSays = aiBefore;
  ok((await say()).status === 200, "when they are back, the question goes through");

  /* a long conversation */
  freshIp();
  aiCalls = [];
  const long = [];
  for (let i = 0; i < 300; i++) long.push({ role: i % 2 ? "bot" : "user", text: "x".repeat(i % 2 ? 900 : 90) });
  long.push({ role: "user", text: "z".repeat(5000) });
  ok((await call("POST", "/", { body: { history: long, lang: "sl" } })).status === 413 && aiCalls.length === 0, "150 KB in one request: refused");
  await call("POST", "/", { body: { history: long.slice(-61), lang: "sl" } });
  const c = aiCalls[0].body.contents;
  ok(c.length <= 20 && c[0].role === "user" && c[c.length - 1].parts[0].text === "z".repeat(1500) && c.reduce((a, t) => a + t.parts[0].text.length, 0) <= 16000,
     "of a long conversation the last 20 messages go to the model, the question cut at 1500 characters", c.length);
  env = envBefore;
}

console.log("the contact form and somebody else's address");
{
  freshIp();
  const envBefore = env;
  env = Object.assign({}, env, { GEMINI_API_KEY: "g-test" });
  env.DB.q("DELETE FROM mail_count");
  const own = (await mailLogin("gozdni@example.si")).json;
  await call("POST", "/api/me", { token: own.token, body: { name: "Janez Gozdni", place: "Kras", phone: "041 000 111", news: false, lang: "sl" } });
  const row = e => env.DB.q("SELECT * FROM customers WHERE email = ?", e)[0];
  const before = row("gozdni@example.si");
  const form = (email, o = {}) => call("POST", "/", { body: { mode: "notify", kind: "contact", lang: "de", fields: Object.assign({ name: "Nekdo Drug", email, phone: "000", location: "Drugje", news: true, message: "Koliko stane?" }, o) } });
  const n = mails.length;
  let r = await form("Gozdni@example.si");
  await settled();
  const now = row("gozdni@example.si");
  ok(r.status === 200 && ["name", "phone", "place", "lang", "news"].every(k => now[k] === before[k]) && now.name === "Janez Gozdni",
     "the account's name, phone, place, language and news stay as its owner left them", now);
  ok(env.DB.q("SELECT t.message, t.draft FROM tickets t WHERE t.customer_id = ?", now.id).length === 1 && mails.length === n + 2 && /Nekdo Drug/.test(mails[n].text),
     "the inquiry itself is kept, mailed and answered with a draft", mails.length - n);
  await form("nov@example.si");
  await settled();
  ok(row("nov@example.si").name === "Nekdo Drug" && row("nov@example.si").news === 1, "an address without an account: kept as before");
  /* the day's mails are shared out */
  env.DB.q("UPDATE mail_count SET n = 12 WHERE kind = 'contact'");
  r = await form("nov@example.si");
  ok(r.status === 429 && r.json.ok === false, "over the form's share: refused, so the page sends it through Formspree", r.json);
  env.DB.q("INSERT OR REPLACE INTO mail_count (day, kind, n) VALUES (?, 'bambi', 10)", new Date(Date.now()).toISOString().slice(0, 10));
  const m = mails.length;
  r = await call("POST", "/", { body: { mode: "notify", kind: "bambi", subject: "Bambi", text: "x", meta: {} } });
  ok(r.status === 200 && r.json.kept === false && mails.length === m, "a chat log over its share: dropped quietly", r.json);
  env = envBefore;
}

console.log("the feeder run from its owner's account (firmware 3.5.1, /api/device/<id>/call)");
{
  freshIp();
  const envBefore = env, PASS = "Hrast in jelen 1987";
  env = Object.assign({}, env, { DEVICE_REPORT_KEY: KEY_HEX, DEVICE_KEY_WRAP: WRAP_HEX, ADMIN_EMAILS: "podjetje@gmail.com", ADMIN_PASS: PASS });
  const own = (await mailLogin("sim351@example.si")).json, other = (await mailLogin("tujec351@example.si")).json;
  const api = (m, p, body) => call(m, p, { token: own.token, body });
  const send = async (p, headers, body, method = "POST") => {
    const res = await worker.fetch(new Request("https://w.test" + p, { method, headers, body }), env, ctx);
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { status: res.status, text: new TextDecoder().decode(bytes), bytes, sig: res.headers.get("X-HF-Sig") };
  };
  const st = r => r.status + " " + ((r.json && r.json.error) || "");
  const sim = new SimFeeder(newFeeder("HF-0351C0"), send, { fw: "3.5.0" }), P = "/api/device/HF-0351C0";
  await sim.pair(await codeOf(own.token), KEY_HEX);
  await confirmOf(own.token, sim.s.id);
  /* everything the database holds, and everything the Worker logs from here on */
  const dump = () => env.DB.q("SELECT name FROM sqlite_master WHERE type = 'table'").map(t => JSON.stringify(env.DB.q("SELECT * FROM " + t.name))).join("\n");
  const lines = [], say = console.log;
  console.log = (...a) => { if (/^\{"t":"/.test(String(a[0]))) lines.push(a[0]); say(...a); };
  const post = (c, a, token = own.token) => call("POST", P + "/call", { token, body: { c, a } });
  const take = async (...ids) => (await api("GET", P + "/call?ids=" + ids.join(","))).json;
  /* one call from the page to its answer */
  const run = async (c, a) => { const p = await post(c, a); if (p.status !== 200) return p; await sim.session(true); return (await take(p.json.id)).r[0]; };
  const get = (p, q) => run("api", q ? { m: "GET", p: "/api/" + p, q } : { m: "GET", p: "/api/" + p });
  const put = (p, b) => run("api", { m: "POST", p: "/api/" + p, b: JSON.stringify(b) });
  let nonce = 0;
  const proof = (payload, pass = SIM_DEV_PASS, n = sec() + ".test" + String(++nonce).padStart(6, "0")) =>
    ({ n, k: createHmac("sha256", pass).update("hfdev1\n" + sim.s.id + "\n" + n + "\n" + payload).digest("hex") });
  const devCall = (m, p, b, pass) => { const t = b === undefined ? "" : JSON.stringify(b); return Object.assign({ m, p: "/api/" + p }, b === undefined ? {} : { b: t }, proof(m + " /api/" + p + "?\n" + t, pass)); };
  const devAt = (l, pass) => Object.assign({ l }, proof(l.join("\n"), pass));

  sim.wake();
  await sim.session(true);
  let r = await post("api", { m: "GET", p: "/api/users" });
  ok(r.status === 400 && r.json.error === "fw" && r.json.need === "3.5.1", "firmware 3.5.0 cannot: says from which version", r.json);
  const look = v => api("POST", P + "/cfg", { set: { "app.look": v } });
  r = await look("dark,,,"); ok(r.status === 400 && r.json.error === "fw" && r.json.need === "3.5.1" && !("app.look" in (await api("GET", P + "/now")).json.state), "the look of the app: 3.5.0 does not know it, so it is refused", r.json);
  sim.fw = sim.s.fw = "3.5.1";
  Object.assign(sim, new SimFeeder(sim.s, send, { fw: "3.5.1" }));
  await sim.session(true);
  let n = (await api("GET", P + "/now")).json;
  ok(n.calls === 1 && n.state["cloud.remote"] === true && (await api("GET", P)).json.calls === 1, "3.5.1: the page learns that it can", [n.calls, n.state["cloud.remote"]]);
  ok(n.state["app.look"] === "light,,,", "...and how the feeder's app looks", n.state["app.look"]);
  const no = []; for (const v of ["", "dark", "light,,", "blue,,,", "light,red,,", "light,#12345,,", "light,,,#1234567", "light,,,,", "light,,,#D95F27\"", 1, null]) if ((await look(v)).status !== 400) no.push(v);
  ok(!no.length, "a look that is none is refused", no);
  ok((await look("dark,#101722,,#E0A83a")).status === 200, "a theme with colours of one's own is taken"); await sim.session(true);
  ok(sim.s.cfg["app.look"] === "dark,#101722,,#E0A83a" && (await api("GET", P + "/now")).json.cfg.pending.length === 0, "...and the feeder has it", sim.s.cfg["app.look"]);
  shift += 301000;
  await sim.session(true);
  ok(st(await post("api", { m: "GET", p: "/api/users" })) === "409 asleep", "a feeder that is not ready: refused, never kept for later");

  /* people's numbers: shown, never kept where somebody could read them */
  sim.wake();
  await sim.session(true);
  r = await post("api", { m: "GET", p: "/api/users" });
  const id1 = r.json.id;
  ok(r.status === 200 && Number.isInteger(id1) && r.json.until > sec() + 100, "the page asks for the people", r.json);
  ok((await take(id1)).r[0].st === "wait", "before the feeder's next exchange: wait");
  await sim.session(true);
  ok(sim.answered === 200 && env.DB.q("SELECT * FROM device_rpc").length === 1 && !/40333444|Ana Primer/.test(dump()), "the answer is here, and unreadable in the database");
  ok((await call("GET", P + "/call?ids=" + id1, { token: other.token })).status === 404, "another account: 404");
  r = (await take(id1)).r[0];
  ok(r.st === "answer" && r.code === 200 && JSON.parse(r.text).slaves[0].phone === "+38640333444" && JSON.parse(r.text).slaves[0].name === "Ana Primer", "its owner reads it, numbers and all", r);
  ok(env.DB.q("SELECT * FROM device_rpc").length === 0 && env.DB.q("SELECT * FROM device_cmds WHERE cmd = 'api'").length === 0, "read: the answer and the call are deleted");
  ok((await take(id1)).r[0].st === "gone", "a second look: gone");
  r = await post("api", { m: "POST", p: "/api/users", b: JSON.stringify({ name: "Cene Žagar", phone: "040 777 888", rights: 1 }) });
  ok(r.status === 200 && !/777 888|40777888|Žagar/.test(dump()), "a new person on the way there: unreadable in the database too");
  await sim.session(true);
  ok((await take(r.json.id)).r[0].code === 200 && sim.s.app.people.some(x => x.name === "Cene Žagar" && x.phone === "+38640777888"), "and the feeder has them", sim.s.app.people);
  r = await put("users", { slot: 0, name: "Ana Primer", phone: "+38640999000", rights: 0 });
  ok(r.code === 200 && sim.s.app.people[0].phone === "+38640999000", "a number changed", sim.s.app.people[0]);
  r = await put("users-delete", { slot: 1 });
  ok(r.code === 200 && sim.s.app.people.length === 2, "a person removed");
  r = await put("users", { name: "Brez", phone: "12" });
  ok(r.st === "answer" && r.code === 400 && JSON.parse(r.text).err === "invalid phone", "the feeder's own refusal comes back as it is", r);

  /* settings that never go through /cfg */
  r = await put("config", { "sim.pin": "73519462", "ap.password": "novo-geslo-1", "owner.phone": "+38640222333", "net.mode": 1 });
  ok(r.code === 200 && sim.s.app.pin === "73519462" && sim.s.app.wifi === "novo-geslo-1" && sim.s.app.owner.phone === "+38640222333" && sim.s.app.net === 1, "PIN, WiFi password, the owner's number, the network", r);
  await sim.session(true);
  n = (await api("GET", P + "/now")).json;
  ok(n.state["cloud.guard"] === "wait" && !Object.keys(n.state).some(k => /^(owner|persons?|ap)\.|sim\.pin/.test(k)), "the kept state has none of it, only that the network is on trial", n.state["cloud.guard"]);
  ok(!/73519462|novo-geslo|40222333/.test(dump()), "nor has the database");
  shift += 61000;
  await sim.session(true);
  ok((await api("GET", P + "/now")).json.state["cloud.guard"] === "", "an exchange a minute later proves the new network");
  r = await get("state", "pre=owner.,sim.");
  ok(r.code === 200 && JSON.parse(r.text)["owner.phone"] === "+38640222333" && JSON.parse(r.text)["sim.pin"] === undefined && JSON.parse(r.text)["batt.pct"] === undefined, "GET state with pre=: only those keys, and never the PIN", r);
  ok((await put("config", { "cloud.remote": true })).code === 400 && (await put("config", { "sim.remember_pin": false })).code === 400, "two switches only at the feeder");

  /* long answers, broken pieces, a lost piece */
  r = await get("state");
  const whole = r.text;
  sim.answerCut = 700;
  r = await get("state");
  ok(r.st === "answer" && Object.keys(JSON.parse(r.text)).length === Object.keys(JSON.parse(whole)).length, "an answer in many pieces is put together", r.st);
  sim.answerCut = 0; sim.badZip = true;
  r = await get("users");
  ok(r.code === 200 && JSON.parse(r.text).slaves.length === 2, "a piece whose deflate is broken comes again plain", r);
  sim.badZip = false; sim.answerCut = 700;
  {
    const real = sim.send; let k = 0;
    sim.send = async (p, ...a) => { if (p === "/device/log" && ++k === 3) throw new Error("no signal"); return real(p, ...a); };
    const c = (await post("api", { m: "GET", p: "/api/state" })).json.id;
    await sim.session(true);
    r = (await take(c)).r[0];
    ok(r.st === "sent" && r.got === 1400 && r.of > 1400, "the connection broke: the page sees how much is here", r);
    sim.send = real;
    await sim.session(true);
    r = (await take(c)).r[0];
    ok(r.st === "answer" && JSON.parse(r.text)["owner.name"] === "Janez", "with the next exchange it is whole", r.st);
  }
  sim.answerCut = 0;

  /* the motor, and nothing late */
  r = await put("action", { cmd: "motor.test", args: { speed: 60 } });
  ok(r.code === 200 && sim.s.app.speedTest === 60, "the motor test runs", r);
  let c = (await post("api", { m: "POST", p: "/api/action", b: JSON.stringify({ cmd: "motor.test", args: { speed: 99 } }) })).json.id;
  shift += 121000;
  ok((r = (await take(c)).r[0]).st === "late" && r.sent === 0, "not taken in two minutes: late, and it did not run", r);
  c = (await post("api", { m: "POST", p: "/api/action", b: JSON.stringify({ cmd: "motor.test", args: { speed: 98 } }) })).json.id;
  shift += 121000;
  await sim.session(true);
  ok(sim.s.app.speedTest === 60 && (await take(c)).r[0].st === "late", "a feeder that comes later does not get it", sim.s.app.speedTest);
  r = await put("action", { cmd: "feed.now" });
  ok(r.code === 409, "a feeding has its own command", r);

  /* sent and never answered */
  sim.wake();
  await sim.session(true);
  c = (await post("api", { m: "GET", p: "/api/net" })).json.id;
  {
    const real = sim.sendAnswers;
    sim.sendAnswers = async () => { sim.s.replies = []; };
    await sim.session(true);
    ok((r = (await take(c)).r[0]).st === "sent", "the feeder has it", r);
    shift += 40000;
    const seen = [], all = sim.send;
    sim.send = async (p, h, b, m) => { const x = await all(p, h, b, m); if (p === "/device/sync") seen.push(JSON.parse(x.text).cmd.length); return x; };
    await sim.session(true);
    ok(seen.every(x => x === 0), "after half a minute it is not sent again: mobile data", seen);
    sim.send = all;
    sim.sendAnswers = real;
    shift += 900000;
    ok((r = (await take(c)).r[0]).st === "late" && r.sent === 1, "no answer in 15 minutes: late, it may have run", r);
  }

  /* what does not run is told apart from what was refused */
  sim.wake();
  await sim.session(true);
  c = (await post("api", { m: "GET", p: "/api/net" })).json.id;
  sim.s.remote = false;
  await sim.session(true);
  await sim.session(true);
  ok((r = (await take(c)).r[0]).st === "none" && r.why === "remote off", "switched off at the feeder meanwhile: none, and why", r);
  ok(st(await post("api", { m: "GET", p: "/api/net" })) === "403 remote", "and the next one is refused here");
  sim.s.remote = true;
  await sim.session(true);

  /* the developer: a proof of the feeder's own password */
  ok(st(await post("api", { m: "GET", p: "/api/nvs-dump" })) === "403 devpw" && st(await post("at", { l: ["AT+CSQ", "AT+CGSN"] })) === "403 devpw", "the developer's own without a proof: refused here");
  r = await run("api", devCall("GET", "nvs-dump"));
  ok(r.code === 200 && JSON.parse(r.text).nvs.length === 2 && !/40111222/.test(dump()), "with the proof: the memory", r.code);
  const old = devCall("POST", "nvs-set", { ns: "cfg", key: "feed_dur", type: "u8", value: "5" });
  r = await run("api", old);
  ok(r.code === 200 && sim.s.app.nvs[0].val === "5", "and a write", r);
  r = await run("api", old);
  ok(r.code === 408, "the same proof again: too old", r);
  r = await run("api", Object.assign({}, devCall("POST", "nvs-set", { ns: "cfg", key: "feed_dur", type: "u8", value: "5" }), { b: '{"ns":"cfg","key":"feed_dur","type":"u8","value":"9"}' }));
  ok(r.code === 401 && sim.s.app.nvs[0].val === "5", "a proof is good only for what it was made for", r);
  for (let i = 0; i < 4; i++) r = await run("api", devCall("GET", "errors", undefined, "narobe" + i));
  ok(r.code === 401, "a wrong password: 401", r);
  r = await run("api", devCall("GET", "errors"));
  ok(r.code === 423 && JSON.parse(r.text).lockoutS > 50, "five wrong ones: locked for a minute, also for the right one", r);
  shift += 61000;
  r = await run("api", devCall("POST", "action", { cmd: "dev.unlock" }));
  ok(r.code === 200, "then it is good again", r);
  r = await run("at", { l: ["AT+CPSI?", "at+csq", "AT+COPS=?"], ms: 9000 });
  ok(r.code === 200 && JSON.parse(r.text).r.length === 3 && /LTE CAT-M1/.test(JSON.parse(r.text).r[0].o), "the network analysis needs no password", r);
  r = await run("at", devAt(["AT+CGSN", "AT+IPR=9600", "ATE0"]));
  ok(r.code === 200 && JSON.parse(r.text).r.slice(1).every(x => x.e === "only at the feeder"), "any AT command with it, but not the ones that cut the modem off", r);
  ok(!lines.some(l => /CGSN|IPR/.test(l)) && lines.some(l => /"device_call"/.test(l) && /at x3 dev/.test(l)), "the log lines say how many, never which (a PIN can be in one)");

  /* malformed */
  const J = JSON.stringify, bad = [
    ["api", undefined], ["api", {}], ["api", { m: "GET" }], ["api", { m: "DELETE", p: "/api/users" }], ["api", { m: "GET", p: "/api/wifi" }], ["api", { m: "GET", p: "/api/config" }],
    ["api", { m: "POST", p: "/api/config" }], ["api", { m: "POST", p: "/api/config", b: "x" }], ["api", { m: "POST", p: "/api/config", b: "[]" }], ["api", { m: "GET", p: "/api/users", b: "{}" }],
    ["api", { m: "GET", p: "/api/state", q: "a b" }], ["api", { m: "GET", p: "/api/state", q: "x".repeat(201) }], ["api", { m: "GET", p: "/api/../users" }], ["api", { m: "GET", p: "/api/users", x: 1 }],
    ["api", { m: "POST", p: "/api/config", b: J({ "sys.name": "š".repeat(700) }) }], ["api", { m: "GET", p: "/api/errors", n: "1", k: "2" }], ["api", { m: "GET", p: "/api/errors", k: "0".repeat(64) }],
    ["at", { l: [] }], ["at", { l: Array(13).fill("AT+CSQ") }], ["at", { l: ["CSQ"] }], ["at", { l: ["AT+CSQ\r\nAT"] }], ["at", { l: ["AT" + "1".repeat(94)] }], ["at", { l: ["AT+CSQ"], ms: -1 }], ["at", { l: [5] }]];
  const got = [];
  for (const [k, a] of bad) { const x = await post(k, a); if (x.status !== 400 || x.json.error !== "args") got.push([k, a, x.status, x.json]); }
  ok(got.length === 0, bad.length + " malformed calls: 400 args", got);
  ok(st(await post("feed.now", {})) === "400 cmd" && st(await api("POST", P + "/cmd", { c: "api", a: { m: "GET", p: "/api/users" } })) === "400 cmd", "a call is not a command, nor the other way round");
  ok(st(await api("GET", P + "/call")) === "400 ids" && st(await api("GET", P + "/call?ids=x,-1")) === "400 ids", "no ids: 400");

  /* how many fit into one answer (the feeder reads 2048 bytes) */
  sim.wake();
  await sim.session(true);
  await api("POST", P + "/cmd", { c: "sync" });
  const many = [], sizes = [], counts = [], big = J({ "sys.name": "Krmilnica", x: "y".repeat(1100) });
  for (let i = 0; i < 12; i++) many.push((await post("api", i % 3 ? { m: "GET", p: "/api/throws" } : { m: "POST", p: "/api/config", b: big })).json.id);
  ok(st(await post("api", { m: "GET", p: "/api/net" })) === "429 queue" && (await api("POST", P + "/cmd", { c: "sync" })).status === 200, "twelve wait: no more calls, but a command still goes");
  await api("POST", P + "/cfg", { set: { "sms.day_cap": 25, "sched.run_ms": 4000, "sys.name": "Krmilnica pri dolgem mostu" } });
  {
    const all = sim.send;
    sim.send = async (p, h, b, m) => { const x = await all(p, h, b, m); if (p === "/device/sync" && x.status === 200) { sizes.push(x.bytes.length); counts.push(JSON.parse(x.text).cmd.filter(q => q.c === "api").length); } return x; };
    for (let i = 0; i < 6; i++) await sim.session(true);
    sim.send = all;
  }
  ok(Math.max(...sizes) <= 1983 && Math.max(...counts) <= 4, "no answer over what the feeder reads, at most four calls in one", [sizes, counts]);
  r = await take(...many);
  ok(r.r.length === 12 && r.r.every(x => x.st === "answer" && x.code === 200), "and all twelve were answered", r.r.map(x => x.st));
  n = (await api("GET", P + "/now")).json;
  ok(!n.cmds.some(x => x.c === "api" || x.c === "at") && (await api("GET", "/api/devices")).json.devices[0].cmds === 0, "calls are not among the commands the page lists");

  /* an answer nobody waits for */
  c = (await post("api", { m: "GET", p: "/api/net" })).json.id;
  ok((await api("POST", P + "/cancel", { id: c })).status === 200 && (await take(c)).r[0].st === "gone", "a call taken back: gone");
  sim.s.replies.push({ id: c, code: 200, text: "{}", tries: 0 });
  await sim.session(true);
  ok(sim.answered === 410 && sim.s.replies.length === 0, "its answer: 410, and the feeder drops it", sim.answered);
  c = (await post("api", { m: "GET", p: "/api/users" })).json.id;
  await sim.session(true);
  ok(env.DB.q("SELECT * FROM device_rpc").length === 1, "(an answer nobody reads)");
  shift += 300000;
  await worker.scheduled({ cron: "*/5 * * * *" }, env, ctx);
  await settled();
  ok(env.DB.q("SELECT * FROM device_rpc").length === 0 && (await take(c)).r[0].st === "gone", "five minutes later it is deleted");
  sim.wake();
  await sim.session(true);
  c = (await post("api", { m: "GET", p: "/api/users" })).json.id;
  shift += 300000;
  await worker.scheduled({ cron: "*/5 * * * *" }, env, ctx);
  await settled();
  ok(env.DB.q("SELECT args FROM device_cmds WHERE id = ?", c)[0].args === "{}", "so is the text of a call no feeder came for");
  shift += 3400000;
  await worker.scheduled({ cron: "*/5 * * * *" }, env, ctx);
  await settled();
  ok(env.DB.q("SELECT * FROM device_cmds WHERE id = ?", c).length === 0, "and in an hour the call itself");

  /* off for everybody */
  sim.wake();
  await sim.session(true);
  env = Object.assign({}, env, { REMOTE_FULL: "0" });
  ok(st(await post("api", { m: "GET", p: "/api/net" })) === "403 off" && (await api("GET", P + "/now")).json.calls === 0, "REMOTE_FULL = 0: off, and the page knows");
  env = Object.assign({}, env, { REMOTE_FULL: undefined });

  /* the company in a customer's account: the motor and the measurements, never people's numbers */
  {
    const co = (await mailLogin("podjetje@gmail.com")).json, us = (m, p, body) => call(m, p, { token: co.token, body });
    await us("POST", "/api/support/unlock", { pass: PASS });
    const code = (await api("POST", "/api/me/support", { on: 1 })).json.support_code, no = (await api("GET", "/api/me")).json.no;
    ok((await us("POST", "/api/support/open", { no, code })).status === 200, "(support is in)");
    const as = (m, p, body) => call(m, p, { token: co.token, body, headers: { "X-HF-As": no } });
    ok((await as("GET", P + "/now")).json.calls === 2, "the page learns that it may only some of it");
    const no403 = [];
    for (const [k, a] of [["api", { m: "GET", p: "/api/users" }], ["api", { m: "GET", p: "/api/state" }], ["api", { m: "GET", p: "/api/net" }], ["api", { m: "GET", p: "/api/location" }],
                          ["api", { m: "POST", p: "/api/config", b: '{"net.mode":1}' }], ["api", { m: "POST", p: "/api/reset", b: '{"confirm":"RESET"}' }], ["api", { m: "POST", p: "/api/action", b: '{"cmd":"factory.reset"}' }],
                          ["api", devCall("GET", "nvs-dump")], ["at", devAt(["AT+CGSN"])]]) {
      const x = await as("POST", P + "/call", { c: k, a });
      if (x.status !== 403 || x.json.error !== "support" || x.json.why !== "not here") no403.push([k, a, x.status, x.json]);
    }
    ok(no403.length === 0, "people, places, passwords, resets, the developer's: 403 for the company", no403);
    const m1 = (await as("POST", P + "/call", { c: "api", a: { m: "POST", p: "/api/action", b: '{"cmd":"motor.test","args":{"speed":40}}' } })).json.id;
    const m2 = (await as("POST", P + "/call", { c: "at", a: { l: ["AT+CPSI?"] } })).json.id;
    await sim.session(true);
    ok((await take(m1, m2)).r.every(x => x.st === "gone"), "the customer does not get the company's answers");
    r = (await as("GET", P + "/call?ids=" + m1 + "," + m2)).json.r;
    ok(r.every(x => x.st === "answer" && x.code === 200) && sim.s.app.speedTest === 40, "the motor test and the network analysis work", r);
    const notes = env.DB.q("SELECT what FROM support_log WHERE device_id = ? ORDER BY id", sim.s.id).map(x => x.what);
    ok(notes.join("|") === "call POST /api/action motor.test|call at x1", "both are written down", notes);
    await us("POST", "/api/support/end", { no });
  }

  /* a factory reset, and the feeder comes back by itself */
  r = await put("reset", { confirm: "no" });
  ok(r.code === 400, "a reset without its word: refused", r);
  c = (await post("api", { m: "POST", p: "/api/reset", b: '{"confirm":"RESET"}' })).json.id;
  await sim.session(true);
  ok((r = (await take(c)).r[0]).code === 200 && sim.s.app.people.length === 0 && sim.s.app.owner.phone === "" && sim.s.app.pin === "73519462" && sim.s.app.dev === SIM_DEV_PASS,
     "a factory reset answers first, clears the people and keeps the PIN", sim.s.app.people);
  await sim.session(true);
  n = (await api("GET", P + "/now")).json;
  ok(n.seen === n.now && n.state["sys.name"] === "" && n.state["cloud.remote"] === true, "and the feeder is still in the account", [n.seen, n.now]);
  sim.wake();
  await sim.session(true);
  r = await put("action", { cmd: "reboot" });
  const boots = sim.s.boots;
  ok(r.code === 200 && boots >= 3, "a restart answers first too", boots);

  ok(!lines.some(l => /40333444|40777888|40222333|73519462|novo-geslo|Žagar|Primer/.test(l)), "no name, number, PIN or password in any log line (" + lines.length + ")");
  sim.wake();
  await sim.session(true);
  c = (await post("api", { m: "GET", p: "/api/users" })).json.id;
  await sim.session(true);
  await api("POST", "/api/me/unpair", { id: sim.s.id });
  ok(env.DB.q("SELECT * FROM device_rpc").length === 0 && env.DB.q("SELECT * FROM device_cmds WHERE device_id = ?", sim.s.id).length === 0, "the feeder leaves the account: its calls and answers too");
  console.log = say;
  env = envBefore;
}

console.log("every night: what is past its time");
{
  freshIp();
  const day = 86400, now = Date.now(), nowS = sec();
  const put = (sql, ...a) => env.DB.q(sql, ...a);
  put("DELETE FROM device_state"); put("DELETE FROM device_term");
  for (const [id, seen] of [["HF-0C0001", nowS - 500 * day], ["HF-0C0002", nowS - 60]]) {
    put("INSERT INTO device_state (device_id, state, fw, seen) VALUES (?, '{}', '3.4.0', ?)", id, seen);
    for (const t of [nowS - 450 * day, nowS - 10 * day, nowS - day / 2]) {
      put("INSERT INTO device_samples (device_id, t, batt_pct) VALUES (?, ?, 50)", id, t);
      put("INSERT INTO device_term (device_id, t, k, a, b, txt) VALUES (?, ?, 'ram', 0, 1, 'x')", id, t);
    }
  }
  put("INSERT INTO device_events (device_id, t, ev, nonce, signed) VALUES ('HF-0C0001', ?, 'check', 'old', 1), ('HF-0C0001', ?, 'check', 'new', 1)", now - 401 * day * 1000, now - day * 1000);
  put("INSERT INTO ai_use (key, day, nday, m0, nmin, n, last, until) VALUES ('c|old', '2020-01-01', 1, 0, 1, 1, ?, 0), ('c|new', '2020-01-01', 1, 0, 1, 1, ?, 0)", now - 3 * day * 1000, now);
  put("INSERT INTO mail_count (day, kind, n) VALUES ('2020-01-01', 'login', 3)");
  const accounts = env.DB.rows("accounts"), customers = env.DB.rows("customers");
  await worker.scheduled({ cron: "17 2 * * *" }, env, ctx);
  await settled();
  const left = (tb, id) => put("SELECT COUNT(*) AS n FROM " + tb + " WHERE device_id = ?", id)[0].n;
  ok(left("device_samples", "HF-0C0001") === 2 && left("device_term", "HF-0C0001") === 1, "a silent feeder: history over 400 days and the log over 7 days gone", [left("device_samples", "HF-0C0001"), left("device_term", "HF-0C0001")]);
  ok(left("device_samples", "HF-0C0002") === 3 && left("device_term", "HF-0C0002") === 3, "one that talks clears its own rows: untouched here");
  ok(put("SELECT nonce FROM device_events WHERE device_id = 'HF-0C0001'").map(x => x.nonce).join() === "new", "update reports over 400 days gone");
  ok(put("SELECT key FROM ai_use WHERE key IN ('c|old', 'c|new')").length === 1 && put("SELECT * FROM mail_count WHERE day = '2020-01-01'").length === 0, "old counters gone");
  ok(env.DB.rows("accounts") === accounts && env.DB.rows("customers") === customers, "accounts and customers untouched");
  put("DELETE FROM device_state"); put("DELETE FROM device_term");
}

console.log("the other routes still answer");
{
  freshIp();
  let r = await call("OPTIONS", "/");
  ok(r.status === 204, "chat preflight 204");
  r = await call("POST", "/", { body: {} });
  ok(r.status === 400 && r.json.error === "empty history", "chat route reached", r.json);
  r = await call("GET", "/");
  ok(r.status === 405, "chat route still POST only");
  r = await call("POST", "/device/report", { body: { v: 0 } });
  ok(r.status === 400 && !r.headers.get("Access-Control-Allow-Origin"), "feeder report route, no CORS", r.text);
  r = await call("GET", "/api/nothing", { token: tok });
  ok(r.status === 401, "unknown account route without a valid session: 401");
}

Date.now = realNow;
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
