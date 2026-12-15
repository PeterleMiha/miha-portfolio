/* How much one day of many feeders costs: the real Worker module against an in-memory D1
   (local-stack.mjs), N simulated feeders with firmware 3.3 looking in every M minutes for a
   simulated day, each woken once for a 5-minute window with its owner on the page. Prints the
   requests, the D1 rows as Cloudflare bills them (here: rows returned and rows changed, so
   the rows read are a lower bound - an index scan that returns nothing is not counted) and
   the Worker's own time per request. Limits of the free plan: 100,000 requests, 5 million
   rows read, 100,000 rows written a day.

   Run:  node tools/load-feeders.mjs [feeders 200] [minutes between looks 30]              */
import { stack, time } from "./local-stack.mjs";
const N = Number(process.argv[2]) || 200, EVERY = Number(process.argv[3]) || 30;
const print = console.log.bind(console);
console.log = (...a) => { if (!/^\{"t":"/.test(String(a[0]))) print(...a); };
const k = await stack();
time.shift -= 86400000 * (3 + Math.ceil(N / 40));
const all = [];
for (let i = 0; i < N; i++) {
  if (i && i % 40 === 0) time.add(86400);                  /* 50 sign-in mails a day */
  const me = await k.login("u" + i + "@example.si");
  const f = await k.feeder("HF-" + (0x100000 + i).toString(16).toUpperCase(), me.token);
  f.s.cfg["cloud.sync_min"] = EVERY;
  await f.session(true);
  all.push({ f, me });
  time.add(2);
}
print(N + " feeders paired, every " + EVERY + " min");
Object.assign(k.env.DB.used, { read: 0, written: 0, statements: 0 });
let dev = 0, page = 0, slow = 0, bad = 0;
const t0 = performance.now();
const timed = async fn => { const a = performance.now(); const r = await fn(); slow = Math.max(slow, performance.now() - a); return r; };
const sync = async f => { const r = await timed(() => f.session(true)); dev += r.length; if (r.some(x => !x.ok)) bad++; };
for (let m = 0; m < 1440; m += EVERY) {
  const at = m / EVERY;
  for (let i = 0; i < N; i++) {
    const { f, me } = all[i];
    if (at === 20) f.feed(3000, "sched");
    await sync(f);
    if (at === i % Math.floor(1440 / EVERY)) {            /* its owner: BUDI, five minutes on the page, three changes */
      f.wake();
      for (let s = 0; s < 300; s += 5) {
        if (s === 30 || s === 120 || s === 210) { await timed(() => k.call("POST", "/api/device/" + f.s.id + "/cfg", { token: me.token, body: { set: { "motor.speed_pct": 60 + s / 10 } } })); page++; }
        await sync(f);
        await timed(() => k.call("GET", "/api/device/" + f.s.id + "/now?touch=1&n=-1&seq=" + f.s.seq, { token: me.token })); page++;
      }
    }
  }
  time.add(EVERY * 60);
}
const ms = performance.now() - t0, u = k.env.DB.used, req = dev + page, pct = (a, b) => Math.round(a / b * 100) + " %";
print(`one day: ${req} requests (${dev} feeders, ${page} page) = ${pct(req, 1e5)} of the free plan`);
print(`D1: ${u.read} rows read (at least; ${pct(u.read, 5e6)}), ${u.written} rows written (${pct(u.written, 1e5)}), ${u.statements} statements`);
print(`time: ${(ms / req).toFixed(2)} ms a request on this computer, the longest session ${slow.toFixed(0)} ms; sessions that failed: ${bad}`);
k.close();
process.exit(bad ? 1 : 0);
