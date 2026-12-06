/* Local test of the Worker's customer accounts (worker/worker.js, /auth/* and /api/*).

   Runs the real Worker module against:
     - an in-memory SQLite database that behaves like D1 (node:sqlite, Node 22.13 or newer);
     - a Google stand-in: its own RSA key pair, with fetch() returning that public key
       as Google's key list. No network is used.

   Run:  node tools/test-accounts.mjs      (CI runs it before every Worker deploy)
   Exit status 0 = every check passed.                                                  */
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const { default: worker } = await import(pathToFileURL(path.join(here, "..", "worker", "worker.js")).href);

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
    q: (sql, ...a) => sq.prepare(sql).all(...a).map(r => ({ ...r })),
    rows: table => sq.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?").get(table).n
      ? sq.prepare("SELECT COUNT(*) AS n FROM " + table).get().n : 0
  };
}

/* ---------- Google stand-in ---------- */
const JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const CLIENT = "123-test.apps.googleusercontent.com";
const gen = () => crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048,
  publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
const k1 = await gen(), k2 = await gen(), evil = await gen();
const pub = async (kp, kid) => Object.assign(await crypto.subtle.exportKey("jwk", kp.publicKey), { kid, use: "sig", alg: "RS256" });
let published = [await pub(k1, "k1")];
let jwksCalls = 0;
globalThis.fetch = async url => {
  if (String(url) === JWKS_URL) {
    jwksCalls++;
    return new Response(JSON.stringify({ keys: published }), { headers: { "Cache-Control": "public, max-age=20000" } });
  }
  throw new Error("unexpected fetch: " + url);
};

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
let env = { DB: d1(), GOOGLE_CLIENT_ID: CLIENT };
const ctx = { waitUntil() {} };
let ip = "198.51.100.1";
async function call(method, p, { body, token, raw } = {}) {
  const headers = { "Origin": "https://huntersfeeder.com", "CF-Connecting-IP": ip };
  if (body !== undefined || raw !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers["Authorization"] = "Bearer " + token;
  const res = await worker.fetch(new Request("https://w.test" + p, { method, headers,
    body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined }), env, ctx);
  const text = await res.text();
  let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, text, headers: res.headers };
}
const login = async (cred, lang = "sl") => call("POST", "/auth/google", { body: { credential: cred, lang } });

/* ---------- checks ---------- */
let pass = 0, fail = 0;
function ok(cond, name, info) {
  if (cond) { pass++; console.log("  ok   " + name); }
  else { fail++; console.log("  FAIL " + name + (info !== undefined ? "  -> " + JSON.stringify(info) : "")); }
}

console.log("off states");
{
  const save = env;
  env = { DB: d1() };
  let r = await call("GET", "/auth/config");
  ok(r.status === 200 && r.json.on === false && r.json.google === null, "no client id: config says off", r.json);
  r = await call("POST", "/auth/google", { body: { credential: "x" } });
  ok(r.status === 503 && r.json.error === "off", "no client id: sign-in answers 503 off", r);
  env = { GOOGLE_CLIENT_ID: CLIENT };
  r = await call("GET", "/auth/config");
  ok(r.json.on === false, "no database: config says off", r.json);
  env = save;
  r = await call("GET", "/auth/config");
  ok(r.json.on === true && r.json.google === CLIENT, "configured: config gives the client id", r.json);
  ok(r.headers.get("Cache-Control") === "no-store", "account answers are not cached");
  ok(r.headers.get("Access-Control-Allow-Origin") === "https://huntersfeeder.com", "CORS for the site");
  r = await call("OPTIONS", "/api/me");
  ok(r.status === 204 && /Authorization/.test(r.headers.get("Access-Control-Allow-Headers")) &&
     /GET/.test(r.headers.get("Access-Control-Allow-Methods")), "preflight allows GET and Authorization");
}

console.log("refused tokens");
{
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
  ok(env.DB.rows("accounts") === 0 && env.DB.rows("sessions") === 0, "nothing stored after refusals");
  ok(jwksCalls === 1, "Google's key list fetched once for all of that (unknown kid waits a minute)", jwksCalls);
}

console.log("first sign-in joins the contact-form customer");
let tok;
{
  /* what the contact form stores (worker.js contactAfter); any request that reaches
     the database first makes the Worker create its tables */
  ok((await call("GET", "/api/me", { token: "y".repeat(43) })).status === 401, "unknown token: 401 (tables now exist)");
  const now = Date.now();
  await env.DB.prepare("INSERT INTO customers (email, name, phone, place, lang, news, first_seen, last_seen) VALUES (?,?,?,?,?,?,?,?)")
    .bind("janez.novak@gmail.com", "Janez N.", "041 123 456", "Kočevje", "sl", 1, now, now).run();
  await env.DB.prepare("INSERT INTO tickets (customer_id, t, lang, message) VALUES (1, ?, 'sl', 'Koliko stane?')").bind(now).run();
  const r = await login(await mint(), "en");
  ok(r.status === 200 && /^[A-Za-z0-9_-]{43}$/.test(r.json.token), "signed in, 43-character token", r.json);
  tok = r.json.token;
  const me = r.json.me;
  ok(me.email === "janez.novak@gmail.com", "e-mail lower-cased", me.email);
  ok(me.name === "Janez N." && me.phone === "041 123 456" && me.place === "Kočevje" && me.news === true,
     "contact-form details kept (name not overwritten by Google's)", me);
  ok(me.lang === "sl", "an existing customer's language stays", me.lang);
  ok(me.sessions === 1 && Array.isArray(me.devices) && me.devices.length === 0, "one session, no feeders", me);
  const acc = env.DB.q("SELECT * FROM accounts");
  ok(acc.length === 1 && acc[0].customer_id === 1 && acc[0].google_sub === "1001", "account row linked to customer 1", acc);
  const ses = env.DB.q("SELECT token_hash FROM sessions");
  ok(ses.length === 1 && /^[0-9a-f]{64}$/.test(ses[0].token_hash) && ses[0].token_hash !== tok, "only the token's SHA-256 is stored");
  ok(r.json.expires - Date.now() > 29 * 86400000, "session lasts 30 days");
}

console.log("a new person");
{
  const r = await login(await mint({ sub: "2002", email: "ana@example.si", name: "  Ana\u0007 Kos " }), "de");
  ok(r.status === 200 && r.json.me.name === "Ana Kos" && r.json.me.lang === "de" && r.json.me.news === false,
     "new customer from Google's name, page language, no mail by default", r.json.me);
  ok(env.DB.q("SELECT COUNT(*) AS n FROM customers")[0].n === 2, "two customers");
}

console.log("profile");
{
  let r = await call("GET", "/api/me");
  ok(r.status === 401, "no token: 401");
  r = await call("GET", "/api/me", { token: "x".repeat(43) });
  ok(r.status === 401, "unknown token: 401");
  r = await call("GET", "/api/me", { token: tok + "x" });
  ok(r.status === 401, "malformed token: 401");
  r = await call("GET", "/api/me", { token: tok });
  ok(r.status === 200 && r.json.email === "janez.novak@gmail.com", "token reads the profile", r.json);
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
  const other = env.DB.q("SELECT name FROM customers WHERE email = 'ana@example.si'")[0];
  ok(other.name === "Ana Kos", "the other customer untouched", other);
}

console.log("feeders");
{
  const now = Date.now();
  await env.DB.prepare("INSERT INTO devices (id, fw, first_seen, last_seen, customer_id) VALUES ('HF-2C19E4', '3.0.6', ?, ?, 1)").bind(now, now).run();
  const ana = env.DB.q("SELECT id FROM customers WHERE email = 'ana@example.si'")[0].id;
  await env.DB.prepare("INSERT INTO devices (id, fw, first_seen, last_seen, customer_id) VALUES ('HF-AAAAAA', '3.0.5', ?, ?, ?)").bind(now, now, ana).run();
  const r = await call("GET", "/api/me", { token: tok });
  ok(r.json.devices.length === 1 && r.json.devices[0].id === "HF-2C19E4" && r.json.devices[0].fw === "3.0.6",
     "only the customer's own feeder", r.json.devices);
}

console.log("sign-in again, sign out");
{
  const r2 = await login(await mint({ email: "JANEZ.novak@gmail.com" }));
  ok(r2.status === 200 && r2.json.me.sessions === 2 && r2.json.me.name === "Janez Novak", "second device: same account, two sessions", r2.json.me);
  ok(env.DB.q("SELECT COUNT(*) AS n FROM accounts")[0].n === 2, "no duplicate account");
  const tok2 = r2.json.token;
  let r = await call("POST", "/auth/logout", { token: tok2, body: {} });
  ok(r.status === 200, "sign out this device");
  ok((await call("GET", "/api/me", { token: tok2 })).status === 401, "its token is dead");
  ok((await call("GET", "/api/me", { token: tok })).status === 200, "the other device still signed in");
  const r3 = await login(await mint());
  r = await call("POST", "/auth/logout", { token: r3.json.token, body: { all: true } });
  ok((await call("GET", "/api/me", { token: tok })).status === 401 && (await call("GET", "/api/me", { token: r3.json.token })).status === 401,
     "sign out everywhere kills every token");
  ok(env.DB.q("SELECT COUNT(*) AS n FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE a.google_sub = '1001'")[0].n === 0, "no sessions left");
}

console.log("session limits");
{
  let last;
  for (let i = 0; i < 12; i++) { ip = "203.0.113." + i; last = await login(await mint()); }
  ok(env.DB.q("SELECT COUNT(*) AS n FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE a.google_sub = '1001'")[0].n === 10,
     "at most 10 sessions per account");
  tok = last.json.token;
  shift = 31 * 86400000;
  ok((await call("GET", "/api/me", { token: tok })).status === 401, "a 31-day-old session is refused");
  ip = "203.0.113.99";
  const fresh = await login(await mint());
  ok(fresh.status === 200, "signing in again works");
  ok(env.DB.q("SELECT COUNT(*) AS n FROM sessions WHERE expires <= ?", Date.now())[0].n === 0, "expired sessions deleted at sign-in");
  tok = fresh.json.token;
  ip = "198.51.100.7";
  let codes = [];
  for (let i = 0; i < 21; i++) codes.push((await login("bad.token.x")).status);
  ok(codes.slice(0, 20).every(c => c === 401) && codes[20] === 429, "21st sign-in from one address in an hour: 429", codes.slice(-3));
}

console.log("Google rotates its key");
{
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
  let r = await call("POST", "/api/me/delete", { token: tok, body: { confirm: "someone@else.si" } });
  ok(r.status === 400 && r.json.error === "confirm", "wrong e-mail: refused");
  ok((await call("GET", "/api/me", { token: tok })).status === 200, "still there");
  r = await call("POST", "/api/me/delete", { token: tok, body: { confirm: "  Janez.Novak@gmail.com " } });
  ok(r.status === 200, "right e-mail: deleted");
  ok((await call("GET", "/api/me", { token: tok })).status === 401, "token dead");
  ok(env.DB.q("SELECT COUNT(*) AS n FROM accounts WHERE google_sub = '1001'")[0].n === 0, "account row gone");
  const c = env.DB.q("SELECT * FROM customers WHERE id = 1")[0];
  ok(c.name === null && c.phone === null && c.place === null && c.news === 0, "profile cleared", c);
  ok(env.DB.q("SELECT customer_id FROM devices WHERE id = 'HF-2C19E4'")[0].customer_id === null, "feeder unlinked");
  ok(env.DB.q("SELECT COUNT(*) AS n FROM tickets")[0].n === 1, "the inquiry stays (and the page says so)");
  ok(env.DB.q("SELECT d.customer_id FROM devices d JOIN customers c ON c.id = d.customer_id WHERE d.id = 'HF-AAAAAA' AND c.email = 'ana@example.si'").length === 1,
     "the other customer's feeder untouched");
  const again = await login(await mint());
  ok(again.status === 200 && again.json.me.name === "Janez Novak" && again.json.me.phone === "",
     "signing in later starts a fresh account on the same customer row, name from Google", again.json.me);
}

console.log("the other routes still answer");
{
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
