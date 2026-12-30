#!/usr/bin/env node
/* HuntersFeeder simulator: one feeder that speaks firmware 3.1's cloud protocol
   (worker/worker.js /device/pair and /device/sync; HuntersFeeder-V3
   plan/portal-in-3.1-2026-12-06.md §3). With it the cloud and the portal can be tried
   without hardware, and the firmware (step P4) has a reference that is known to work:
   tools/test-accounts.mjs drives this same class against the real Worker code.

   What the feeder must do, and this does:
     - its own 32-byte key, made once and kept (the feeder: NVS; here ~/.hf-sim/<id>.json);
     - pairs once with the account's code (valid 30 min), signed with the report key all
       feeders share, then shows its check number = first 4 bytes (big-endian) of
       HMAC-SHA256(key, "HF-PAIR\n" + id) mod 1000000, six digits; the owner confirms
       the feeder in the portal when the numbers match. Until then sync answers 403 confirm;
     - seq one up on EVERY attempt, saved before the request leaves;
     - X-HF-T = 0 until a signed answer gave it the time; 401 "time" -> 0, and again;
     - applies nothing from an answer whose X-HF-Sig is wrong;
     - drops its events up to ev_ok, and its event counter n never goes back;
     - a signed 409 -> goes on from the cloud's last seq + 1;
     - cfg: every key checked as the feeder's own /api/config would; ack {rev, ok, bad}
       goes out with the next exchange;
     - (2026-12-15) a session is up to 3 requests and only the FIRST carries the state, as
       cloud.cpp runSync does (session()); 3.1.3 sends it again after taking settings;
     - commands: runs each id once (keeps the last one run), reports done next time - with
       the firmware's own words in r: "3 s" after a feeding, and (2026-12-14) a jammed feeder
       (calib.motor_stuck, "jam on") refuses feed.now with "motor is flagged JAMMED", exactly
       as firmware 3.1 does (cloud.cpp addDone keeps 23 characters of the safety gate's reason).
   Firmware 3.2 (fw "3.2.0" and newer; HuntersFeeder-V3 plan/oddaljeno-upravljanje-3.2-2026-12-15.md):
     - once an answer said caps ["part", ...], a state carries only the keys that changed since
       the last one the cloud took ("part": 1, a key gone = null); the whole state after a start,
       when the answer says "full": 1, and while live;
     - sys.reboot: done "restarting" goes out, then the feeder starts again;
     - fw.update {v, f, s, o}: refuses an older or the same version (without o) and a battery
       under 30 %, else fetches f from GET /device/fw in pieces of FW_PIECE bytes (each signed:
       X-HF-T + "\n" + the query; each answer ends with the piece's CRC-32, a piece that does
       not check is asked for again, 4 tries), takes it and reports "now <v>" (the firmware:
       after its self-test, from the new version);
     - log.get {k: ram | ls | file, f}: POST /device/log, one JSON line + raw deflate of the
       text (phone numbers masked); 400 inflate -> the same piece plain (z 0);
     - live {m}: m minutes "V živo" (0 = off), every request says "live": 1, and what is new in
       the log goes after the exchange without being asked for.
   Firmware 3.3 (fw "3.3.0" and newer; HuntersFeeder-V3 plan/ista-aplikacija-na-spletu-2026-12-15.md):
     - ready: after an SMS BUDI (wake()) or anything it takes from the cloud it stays awake
       300 s and says in every request how many are left ("ready"; once 0 when it ends); an
       answer with "stay": 1 opens the window too, but never renews an open one;
     - a throw is kept with its full-speed seconds (fs), what is left after it (lv) and the
       battery (b); the hopper's size is learned when the sensor first sees it empty after
       "Napolnil sod" (hop.fill), and until then feed.level_pct is absent.
   Firmware 3.4 (fw "3.4.0" and newer; HuntersFeeder-V3 docs/cloud.md §15):
     - svc.report: the service report (svcreport.cpp) to POST /device/log as k "svc", one JSON
       object with what each part measures; report(parts) lets a test break a part;
     - log.cloud_auto: the new log lines go after every exchange, not only while live.
   Firmware 3.5.1 (fw "3.5.1" and newer; HuntersFeeder-V3 docs/cloud.md §18):
     - api, at: what the app at the feeder can do (hf-sim-app.mjs), the answer to POST /device/log as
       k "rpc" in the same session; cloud.remote = false refuses all ("remote off"); a restart or a reset
       waits until its answer went out; a wrong developer proof counts, five lock for a minute.

   Use (Node 22 or newer: zlib.crc32):
     node tools/hf-sim.mjs pair K7Q2-M9XD      a new simulated feeder joins the account with this code
     node tools/hf-sim.mjs sync                 one session (up to 3 requests), prints what came back
     node tools/hf-sim.mjs run [--every 120]    keeps exchanging (Ctrl+C stops)
     node tools/hf-sim.mjs feed [--s 3]         a feeding as if from the app; goes out with the next exchange
     node tools/hf-sim.mjs jam on|off           its jam flag: a jammed feeder refuses every feeding
     node tools/hf-sim.mjs wake                 as if an SMS BUDI came: exchanges every 5 s while it is ready
     node tools/hf-sim.mjs show                 its state (never the key)
     node tools/hf-sim.mjs forget               deletes the simulated feeder here
   Options: --id HF-XXXXXX when there is more than one, --url <Worker> (default: the live one).

   Pairing needs the report key the real feeders share (the Worker's DEVICE_REPORT_KEY).
   In PowerShell, from the firmware folder:
     $env:HF_REPORT_KEY = python tools/hf_release.py report-key
   It is read from the environment only, never printed or saved. A simulated feeder
   waits in Moj račun -> Poveži napravo until you confirm it (compare the check number
   printed here), then shows like a real one; remove it there when done (Moji krmilniki
   -> Odstrani), then "forget" it here.                                                  */
import { createHmac, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { newApp, appCall, atCall, proofOf } from "./hf-sim-app.mjs";

export const LIVE = "https://huntersfeeder.miha-peterlea.workers.dev";
const hmac = (keyHex, text) => createHmac("sha256", Buffer.from(keyHex, "hex")).update(text, "utf8").digest("hex");
const sameHex = (a, b) => typeof a === "string" && /^[0-9a-f]{64}$/i.test(a) &&
  timingSafeEqual(Buffer.from(a.toLowerCase(), "hex"), Buffer.from(b, "hex"));

/* The feeder's own checks for what the cloud may set (the firmware: /api/config). They
   match the Worker's CLOUD_CFG; a key the feeder does not know is refused, not guessed. */
const int = (lo, hi, step = 1) => v => Number.isInteger(v) && v >= lo && v <= hi && (v - lo) % step === 0;
const bool = v => typeof v === "boolean";
export const FEEDER_CFG = {
  "sched.enabled": bool,
  "sched.mode": v => v === "fixed" || v === "dusk",
  "sched.time_local": v => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v),
  "sched.dusk_offset_min": int(-360, 360),
  "sched.run_ms": int(1000, 20000, 1000),
  "motor.speed_pct": int(0, 100),
  "sms.alert_level": int(0, 3),
  "sms.alert_level_others": int(0, 3),
  "sms.day_cap": int(5, 50, 5),
  "sys.name": v => typeof v === "string" && v === v.trim() && Buffer.byteLength(v) <= 32 && !/[\u0000-\u001f\u007f]/.test(v),
  "gnss.enabled": bool,
  "geo.enabled": bool,
  "geo.radius_m": int(10, 2000),
  "pwr.mode": int(0, 2),
  "cloud.sync_min": int(15, 1440),
  "cloud.share_pos": bool,
  "log.cloud_lvl": int(0, 4),
  "ota.auto": bool,
  "feed.barrel_kg": v => typeof v === "number" && v >= 0 && v <= 500,
  "feed.g_fs": v => typeof v === "number" && v >= 0 && v <= 2000,
  "log.cloud_auto": bool,
  "log.save_on_fault": bool,
  "log.keep_faults": int(1, 5),
  "app.look": v => typeof v === "string" && /^(light|dark)(,(#[0-9A-Fa-f]{6})?){3}$/.test(v)
};
const DEFAULTS = {
  "sched.enabled": true, "sched.mode": "fixed", "sched.time_local": "17:30", "sched.dusk_offset_min": -30, "sched.run_ms": 3000,
  "motor.speed_pct": 100, "sms.alert_level": 2, "sms.alert_level_others": 1, "sms.day_cap": 20, "sys.name": "Simulator",
  "gnss.enabled": true, "geo.enabled": false, "geo.radius_m": 200, "pwr.mode": 1, "cloud.sync_min": 30, "cloud.share_pos": false
};
/* firmware 3.3: its own settings, and what a full simulated hopper holds (fs) */
const DEFAULTS33 = { "log.cloud_lvl": 1, "ota.auto": false, "feed.barrel_kg": 0, "feed.g_fs": 0 };
const DEFAULTS34 = { "log.cloud_auto": false, "log.save_on_fault": true, "log.keep_faults": 3 };
const DEFAULTS351 = { "app.look": "light,,," };
export const READY_S = 300;
const SIM_HOPPER_FS = 120;
const EVENTS_KEPT = 200;                  // the feeder's ring: the oldest unsent go first when it is full
/* firmware 3.1: safetyCanFeed()'s reason for a jammed motor, cut to CLOUD_DONE_R_LEN - 1 */
export const JAM_WHY = "motor is flagged JAMMED";
/* firmware 3.2 (config.h): a piece of the update is what one answer holds (CLOUD_BODY_MAX);
   a log piece starts from at most CLOUD_LOG_RAW_MAX bytes of text; OTA_MIN_BATT_PCT */
export const FW_PIECE = 3072;
const LOG_RAW_MAX = 12288, LOG_BODY_MAX = 3072, LOG_LINES_KEPT = 400, MIN_BATT_PCT = 30;
const REPLIES_MAX = 6, REPLY_TRIES = 5, GUARD_MIN_S = 60;      // 3.5.1 (config.h REMOTE_*)

/* "3.1.10" > "3.1.9"; a part that is not a number counts as 0 */
export function verCmp(a, b) {
  const x = String(a).split("."), y = String(b).split(".");
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (parseInt(x[i], 10) || 0) - (parseInt(y[i], 10) || 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}
/* A piece of an update as GET /device/fw sends it: the bytes, then their CRC-32 (4 bytes,
   little-endian, zlib's crc32 = the firmware's hfCrc32). The bytes, or null when they do not check. */
export function fwPiece(bytes) {
  if (!bytes || bytes.length < 5) return null;
  const b = Buffer.from(bytes), n = b.length - 4;
  return b.readUInt32LE(n) === zlib.crc32(b.subarray(0, n)) ? b.subarray(0, n) : null;
}

/* Phone numbers never leave the feeder: +38641234567 -> +386*****567 (hfzip.cpp hfMaskPhones, the same rule) */
export function maskPhones(s) {
  return String(s).replace(/(^|[^0-9A-Za-z_.*])(\+\d{8,15}|0\d{8,14}|[1-9]\d{10,14})(?![0-9A-Za-z_])/g,
                           (m, pre, num) => pre + num.slice(0, 4) + "*".repeat(num.length - 7) + num.slice(-3));
}

/* A feeder as it is kept between runs (JSON). */
export function newFeeder(id) {
  return {
    id: id || "HF-" + randomBytes(3).toString("hex").toUpperCase(),
    key: randomBytes(32).toString("hex"),
    paired: false, seq: 0, n: -1, ev: [], cfg: Object.assign({}, DEFAULTS), rev: 0, ack: null, lastCmd: 0, done: [],
    clock: false, skew: 0, batt: 92, feed: 70, pos: [45.64 + Math.random() * 0.05, 14.84 + Math.random() * 0.05], at: 0,
    jam: false,
    /* firmware 3.2 */
    caps: false, sent: null, needFull: true, boots: 1, rebootAfter: 0, liveUntil: 0,
    log: [], logBase: 0, logSent: 0, zipFails: 0, image: null, pieces: 0,
    files: [{ num: 3, size: 0, txt: "08:00:00 [BOOT] saved session 3\n08:00:05 [MOTOR] jam: motor stalled\n" }]
  };
}

export class SimFeeder {
  /* s: the kept state (newFeeder); send(path, headers, body, method = "POST") -> {status, text, sig, bytes};
     save(s) after every change. */
  constructor(s, send, { save = () => {}, fw = "3.1.0" } = {}) {
    this.s = s; this.send = send; this.keep = save; this.fw = s.fw || fw;
    this.badZip = false;                              // a test: the next log piece goes out as broken deflate
    this.damage = 0;                                  // a test: this many update pieces arrive with a bit flipped
    this.answerCut = 0;                               // a test: an answer to a call goes in pieces of this many bytes
    this.after = "";                                  // restart | factory, once the answers are out
    if (this.v351() && !s.app) s.app = newApp();
    if (this.v351() && !s.replies) s.replies = [];
  }
  save() { this.keep(this.s); }
  now() { return Math.floor(Date.now() / 1000) + this.s.skew; }
  v32() { return verCmp(this.fw, "3.2.0") >= 0; }
  v33() { return verCmp(this.fw, "3.3.0") >= 0; }
  v34() { return verCmp(this.fw, "3.4.0") >= 0; }
  v351() { return verCmp(this.fw, "3.5.1") >= 0; }
  cfgOk(k) { return k === "app.look" && !this.v351() ? undefined : FEEDER_CFG[k]; }
  ready() { return this.v33() && (this.s.readyUntil || 0) > this.now() ? this.s.readyUntil - this.now() : 0; }
  /* an SMS BUDI from a person */
  wake() { if (this.v33()) { this.s.readyUntil = this.now() + READY_S; this.s.readyTell = true; this.save(); } }
  /* firmware 3.3 src/hopper.cpp: used since the last fill, the learned size, the weights */
  hop() {
    const s = this.s;
    if (!s.hop) s.hop = { used: 0, cap: 0, at: 0, sure: false, last: 0, in: SIM_HOPPER_FS };
    for (const [k, v] of Object.entries(Object.assign({}, DEFAULTS33, this.v34() ? DEFAULTS34 : null, this.v351() ? DEFAULTS351 : null))) if (s.cfg[k] === undefined) s.cfg[k] = v;
    return s.hop;
  }
  level() { const h = this.hop(); return h.in <= 0 ? 0 : h.cap ? Math.max(0, Math.min(100, Math.round(100 - h.used / h.cap * 100))) : null; }
  fill(sure = true) {
    const h = this.hop();
    Object.assign(h, { used: 0, at: this.now(), sure, in: SIM_HOPPER_FS });
    this.event("fill", { end: sure ? "full" : "seen" });
  }
  live() { return this.v32() && this.s.liveUntil > this.now(); }
  logLine(text) {
    const s = this.s, d = new Date(this.now() * 1000), p = n => String(n).padStart(2, "0");
    if (!s.log) Object.assign(s, { log: [], logBase: 0, logSent: 0 });
    s.log.push(p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds()) + " " + text);
    if (s.log.length > LOG_LINES_KEPT) { const k = s.log.length - LOG_LINES_KEPT; s.log.splice(0, k); s.logBase += k; }
  }

  /* lines exactly as the firmware prints them, without this simulator's own clock in front */
  logRaw(text) { const s = this.s; if (!s.log) Object.assign(s, { log: [], logBase: 0, logSent: 0 }); s.log.push(...String(text).split("\n")); }
  /* a start as log.cpp errRingPrintAll() prints it; errs: [[code, param, seconds since 1970 or "+<s>s up"]], oldest first */
  logBoot(errs = []) {
    this.logRaw("🚀 [BOOT] Error ring: " + errs.length + " of 32 record(s)");
    if (!errs.length) return this.logRaw("  (none since last clear)");
    this.logRaw("   #  when (UTC, or +s after a boot)  code                 param");
    errs.forEach(([c, p, at], i) => this.logRaw("  " + String(i + 1).padStart(2) + "  " +
      (typeof at === "number" ? new Date(at * 1000).toISOString().slice(0, 16).replace("T", " ") : at).padEnd(30) + "  " + c.padEnd(18) + "  " + p));
  }

  event(k, d = {}) {
    const s = this.s;
    s.ev.push(Object.assign({ n: ++s.n, t: s.clock ? this.now() : 0, k }, d));
    if (s.ev.length > EVENTS_KEPT) s.ev.splice(0, s.ev.length - EVENTS_KEPT);
    this.save();
  }
  /* fs = seconds at full speed, the unit the portal turns into kg */
  feed(ms, why) {
    const s = this.s, fs = Math.round(ms / 1000 * s.cfg["motor.speed_pct"] / 10) / 10;
    if (this.v33()) {
      const h = this.hop();
      h.used = Math.round((h.used + fs) * 10) / 10;
      h.in = Math.round((h.in - fs) * 10) / 10;
      h.last = fs;
      s.batt = Math.max(5, s.batt - 0.15);
      if (h.in <= 0 && h.sure && !h.seen) { h.cap = h.used; h.seen = true; }       // the first emptying: learned
      const lv = this.level();
      if (s.app) s.app.throws.unshift([s.app.throwN++, this.now(), "feed", ms, fs, why, 0, lv === null ? -1 : lv, Math.round(s.batt)]);
      this.event("feed", Object.assign({ ms, fs, why, end: "ok", b: Math.round(s.batt) }, lv === null ? {} : { lv }));
      return;
    }
    s.feed = Math.max(0, s.feed - fs * 0.8);
    s.batt = Math.max(5, s.batt - 0.15);
    this.event("feed", { ms, fs, why, end: s.feed > 0 ? "ok" : "empty" });
    if (s.feed === 0) this.event("empty");
  }
  /* the scheduled feeding, if its time came since the last look (run mode) */
  tick() {
    const s = this.s, t = this.now(), at = this.nextFeed(s.at || t);
    if (s.at && at !== null && at <= t) this.feed(s.cfg["sched.run_ms"], "sched");
    s.at = t;
    s.batt = Math.max(5, s.batt - 0.002);
    this.save();
  }
  nextFeed(from) {
    const c = this.s.cfg;
    if (!c["sched.enabled"]) return null;
    let hm = c["sched.time_local"].split(":").map(Number);
    if (c["sched.mode"] === "dusk") { const m = 16 * 60 + 30 + c["sched.dusk_offset_min"]; hm = [Math.floor(m / 60), m % 60]; }
    const d = new Date(from * 1000);
    d.setHours(hm[0], hm[1], 0, 0);
    let at = Math.floor(d.getTime() / 1000);
    if (at <= from) at += 86400;
    return at;
  }
  state() {
    const s = this.s, st = Object.assign({}, s.cfg);
    st["batt.pct"] = Math.round(s.batt);
    st["batt.v"] = Math.round((3.3 + s.batt / 100 * 0.9) * 100) / 100;
    st["feed.pct"] = Math.round(s.feed);
    st["sig.pct"] = 52 + Math.floor(Math.random() * 12);
    st["sig.op"] = "A1 SI";
    st["next.at"] = s.clock ? this.nextFeed(this.now()) : null;
    st["calib.motor_stuck"] = !!s.jam;
    if (s.cfg["cloud.share_pos"]) { st["gnss.lat"] = s.pos[0]; st["gnss.lon"] = s.pos[1]; }
    if (this.v33()) {
      const h = this.hop(), lv = this.level(), one = s.cfg["sched.run_ms"] / 1000 * s.cfg["motor.speed_pct"] / 100;
      const g = s.cfg["feed.g_fs"] || (h.cap && s.cfg["feed.barrel_kg"] ? s.cfg["feed.barrel_kg"] * 1000 / h.cap : 0);
      Object.assign(st, { "sys.fw": this.fw, "cloud.on": true, "feed.pct": h.in > 0 ? 100 : 0, "feed.sensor_ok": true, "feed.sensor_covered": h.in > 0,
        "feed.empty_lock": false, "feed.used_fs": h.used, "feed.fill_sure": h.sure, "feed.last_fs": h.last, "next.mode": s.cfg["sched.mode"],
        "sig.rat": "catm", "gnss.acc_text": undefined }, s.cfg);
      delete st["gnss.acc_text"];
      if (h.cap) st["feed.cap_fs"] = h.cap;
      if (lv !== null) { st["feed.level_pct"] = lv; st["feed.doses_left"] = Math.floor(Math.max(0, (h.cap || 0) - h.used) / one); st["feed.days_left"] = st["feed.doses_left"]; }
      if (g) st["feed.g_now"] = Math.round(g * 10) / 10;
      if (h.at) st["feed.fill_at"] = h.at;
      if (this.v351()) { st["cloud.remote"] = s.remote !== false; st["cloud.guard"] = s.guard || ""; if (s.msisdn) st["sim.msisdn"] = s.msisdn; }
    }
    return st;
  }

  async pair(code, reportKey) {
    const s = this.s, body = JSON.stringify({ v: 1, id: s.id, code, key: s.key, fw: this.fw, hw: "simulator" });
    const headers = { "Content-Type": "application/json" };
    if (reportKey) { headers["X-HF-Key"] = "1"; headers["X-HF-Sig"] = hmac(reportKey, body); }
    let r;
    try { r = await this.send("/device/pair", headers, body); } catch (e) { return { ok: false, why: "net: " + e.message }; }
    if (r.status === 204) { s.paired = true; this.save(); }
    return { ok: r.status === 204, status: r.status, why: r.text.trim().slice(0, 40), check: this.check() };
  }

  /* The six digits the portal shows before its owner confirms this feeder. */
  check() {
    const m = createHmac("sha256", Buffer.from(this.s.key, "hex")).update("HF-PAIR\n" + this.s.id).digest();
    return String(m.readUInt32BE(0) % 1000000).padStart(6, "0");
  }

  /* One session as the firmware runs it (cloud.cpp runSync): up to 3 requests on one
     connection while an ack or a done waits, the state in the FIRST only. Firmware 3.1.3
     sends it again in the request right after it took portal settings (stateAfterCfg),
     so the portal sees the values it applied. Returns every request's result. */
  async session(stateAfterCfg = false) {
    const out = [];
    let withState = true;
    for (let i = 0; i < 3; i++) {
      const r = await this.sync(2, withState);
      out.push(r);
      if (r.ok && this.v351() && !(await this.sendAnswers())) break;       // the connection broke under one of them
      if (!r.ok || !r.again) break;
      withState = (stateAfterCfg && !!r.cfg) || !!r.called || !!r.proven || (this.v32() && (!!r.full || this.s.needFull));
    }
    /* "V živo": the log goes by itself (cloud.cpp runSync: every CLOUD_LIVE_LOG_S; here with every
       session); from 3.4 also without it, when log.cloud_auto is on */
    if ((this.live() || (this.v34() && this.s.cfg["log.cloud_auto"])) && out[out.length - 1].ok && this.s.log && this.s.logSent < this.s.logBase + this.s.log.length) await this.sendLog({ k: "ram" });
    return out;
  }

  /* 3.5.1: a call from the account (remote.cpp). null = its answer goes by itself (sendAnswers) */
  remote(c) {
    const s = this.s, a = c.a || {}, at = c.c === "at";
    const put = r => {
      if (s.replies.length >= REPLIES_MAX) s.done.push({ id: s.replies.shift().id, ok: false, r: "reply not sent" });
      s.replies.push({ id: c.id, code: r[0], text: typeof r[1] === "string" ? r[1] : JSON.stringify(r[1]), tries: 0 });
      return null;
    };
    if (s.remote === false) return { ok: false, r: "remote off" };
    let dev = false;
    if (a.k !== undefined) {
      const p = proofOf(this, a.n || "", at ? (a.l || []).join("\n") : a.m + " " + a.p + "?" + (a.q || "") + "\n" + (a.b || ""), a.k);
      if (p === "locked") return put([423, { ok: false, err: "locked", lockoutS: s.app.lockUntil - this.now() }]);
      if (p !== "ok") return put(p === "old" ? [408, { ok: false, err: "old" }] : [401, { ok: false, err: "devpw" }]);
      dev = true;
    }
    this.logLine("☁️ [CLOUD] from the website: " + (at ? a.l.length + " AT" : a.m + " " + a.p) + (dev ? " (developer)" : ""));
    return put(at ? atCall(this, a.l || [], dev) : appCall(this, a.m, a.p, a.q, a.b, dev));
  }
  /* The answers that wait, each in pieces to /device/log; then the restart one of them asked for. false = one did not get through */
  async sendAnswers() {
    const s = this.s;
    while (s.replies.length) {
      const r = s.replies[0], all = Buffer.from(r.text);
      let at = 0, st = 200, plain = false;
      do {
        const piece = all.subarray(at, Math.min(all.length, at + (this.answerCut || LOG_RAW_MAX)));
        const z = this.badZip && !plain ? Buffer.from("this is not deflate") : zlib.deflateRawSync(piece);
        const head = { v: 1, id: s.id, k: "rpc", f: r.id, t: all.length, s: r.code, a: at, b: at + piece.length, z: plain ? 0 : 1 };
        const body = Buffer.concat([Buffer.from(JSON.stringify(head) + "\n"), plain ? piece : z]);
        const sig = createHmac("sha256", Buffer.from(s.key, "hex")).update(Buffer.from("0\n")).update(body).digest("hex");
        try { st = (await this.send("/device/log", { "X-HF-Id": s.id, "X-HF-T": "0", "X-HF-Sig": sig }, body)).status; } catch (e) { st = 599; }
        if (st === 400 && !plain) { plain = true; continue; }
        if (st !== 200) break;
        at += piece.length;
      } while (at < all.length);
      this.answered = st;
      if (st === 200 || (st >= 400 && st < 500 && st !== 408 && st !== 429)) { s.replies.shift(); continue; }
      if (++r.tries >= REPLY_TRIES) { s.replies.shift(); s.done.push({ id: r.id, ok: false, r: "reply not sent" }); }
      this.save();
      return false;
    }
    if (this.after && !s.replies.length) {
      if (this.after === "factory") {                  // (owner, 2026-12-24) keeps the SIM's PIN, the APN, the link and the developer password
        const keep = { pin: s.app.pin, apn: s.app.apn, dev: s.app.dev };
        s.app = Object.assign(newApp(), keep, { owner: { name: "", surname: "", phone: "" }, people: [], wifi: "" });
        s.cfg = Object.assign({}, DEFAULTS, DEFAULTS33, DEFAULTS34, DEFAULTS351, { "sys.name": "", "sched.enabled": false });
        s.remote = true;
      }
      this.restart(this.after);
      this.after = "";
    }
    this.save();
    return true;
  }

  /* One exchange. retry: how many times a 409 or a 401 "time" may be put right at once;
     withState false: a session's later request, which carries no state. */
  async sync(retry = 2, withState = true) {
    const s = this.s;
    s.seq += 1;
    this.save();                                       // before the request leaves: never the same seq twice
    const body = { v: 1, id: s.id, fw: this.fw, seq: s.seq };
    let st = null;
    if (withState) {
      st = this.state();
      if (this.v32() && s.caps && s.sent && !s.needFull && !this.live()) {
        const part = {};                               // 3.2: only what changed since the last state the cloud took
        for (const [k, v] of Object.entries(st)) if (JSON.stringify(v) !== JSON.stringify(s.sent[k])) part[k] = v;
        for (const k of Object.keys(s.sent)) if (!(k in st)) part[k] = null;
        body.part = 1;
        body.state = part;
      } else body.state = st;
    }
    if (this.live()) body.live = 1;
    if (this.ready() || s.readyTell) body.ready = this.ready();
    if (s.ev.length) body.ev = s.ev.slice(0, 100);
    if (s.ack) body.ack = s.ack;
    if (s.done.length) body.done = s.done.slice(0, 20);
    const text = JSON.stringify(body), T = s.clock ? this.now() : 0;
    let r;
    try {
      r = await this.send("/device/sync", { "Content-Type": "application/json", "X-HF-Id": s.id, "X-HF-T": String(T),
                                            "X-HF-Sig": hmac(s.key, T + "\n" + text) }, text);
    } catch (e) { return { ok: false, why: "net: " + e.message }; }
    const signed = sameHex(r.sig, hmac(s.key, "r\n" + s.seq + "\n" + r.text));
    if (r.status === 409 && signed) {                  // the cloud took a higher seq once (an NVS restore, a copy)
      s.seq = JSON.parse(r.text).seq;
      this.save();
      return retry ? this.sync(retry - 1, withState) : { ok: false, status: 409, why: "seq" };
    }
    if (r.status === 401 && r.text.trim() === "time" && s.clock) {
      s.clock = false;                                 // the clock is off: 0 until the cloud's answer sets it
      this.save();
      return retry ? this.sync(retry - 1, withState) : { ok: false, status: 401, why: "time" };
    }
    if (r.status !== 200) {
      const why = r.text.trim().slice(0, 40);
      return { ok: false, status: r.status, why, pairAgain: r.status === 403 && why === "pair", confirm: r.status === 403 && why === "confirm" };
    }
    if (!signed) return { ok: false, status: 200, why: "unsigned" };   // applies nothing, sends it all again
    const a = JSON.parse(r.text);

    s.skew = a.t - Math.floor(Date.now() / 1000);
    s.clock = true;
    const proven = s.guard === "wait" && this.now() - s.guardAt >= GUARD_MIN_S;           // 3.5.1: an exchange proves the new network settings
    if (proven) s.guard = "";                                                             // and another one tells it at once
    if (body.ready !== undefined) s.readyTell = body.ready > 0;   // once more with 0 when the window ends
    s.ev = s.ev.filter(e => e.n > a.ev_ok);
    if (body.ack) s.ack = null;
    if (body.done) s.done = s.done.slice(body.done.length);
    if (this.v32()) {
      s.caps = Array.isArray(a.caps) && a.caps.includes("part");
      if (st) { s.sent = st; s.needFull = false; }
      if (a.full === 1) s.needFull = true;             // the cloud keeps no state of ours: the whole one next
    }
    this.logLine("☁️ [CLOUD] exchange " + s.seq + ": 200" + (body.part ? " (part, " + Object.keys(body.state).length + " keys)" : ""));
    const restart = s.rebootAfter && body.done && body.done.some(d => d.id === s.rebootAfter);

    let cfg = null;
    if (a.cfg && a.cfg.rev > s.rev) {
      const ok = [], bad = {};
      for (const [k, v] of Object.entries(a.cfg.set || {})) {
        if (!FEEDER_CFG[k]) bad[k] = "unknown";
        else if (!FEEDER_CFG[k](v)) bad[k] = "range";
        else { s.cfg[k] = v; ok.push(k); }
      }
      s.rev = a.cfg.rev;
      s.ack = cfg = { rev: a.cfg.rev, ok, bad };
    }
    const ran = [];
    for (const c of a.cmd || []) {
      if (c.id <= s.lastCmd) continue;                 // ran already; its done may still be on the way
      s.lastCmd = c.id;
      this.logLine("☁️ [CLOUD] command #" + c.id + " " + c.c);
      const res = c.exp <= this.now() ? { ok: false, r: "expired" } : await this.run(c);
      if (res) s.done.push(Object.assign({ id: c.id }, res));
      ran.push(Object.assign({ c: c.c }, res));
    }
    const called = ran.some(x => x.c === "api" || x.c === "at");
    if (this.v33() && ((a.cfg && cfg) || ran.length || (a.stay === 1 && !this.ready()))) {
      s.readyUntil = this.now() + READY_S;                          // whatever came from the cloud: the full time again
      s.readyTell = true;
    }
    if (restart) this.restart("cloud");
    this.save();
    return { ok: true, status: 200, seq: s.seq, ev_ok: a.ev_ok, cfg, cmd: ran, next_s: a.next_s, full: this.v32() && a.full === 1,
             part: !!body.part, keys: body.state ? Object.keys(body.state).length : 0, live: !!body.live, ready: this.ready(), stay: a.stay === 1, called, proven,
             bytes: Buffer.byteLength(r.text), again: !!(s.ack || s.done.length) || called || proven || ran.some(x => x.c === "sync") || (this.v32() && a.full === 1) };
  }

  /* The feeder starts again: the whole state next, not live, a new log session. */
  restart(why) {
    const s = this.s;
    s.boots = (s.boots || 0) + 1;
    s.needFull = true; s.liveUntil = 0; s.rebootAfter = 0; s.readyUntil = 0; s.readyTell = false;
    this.logLine("🔄 [BOOT] start " + s.boots + " (" + why + ") fw " + this.fw);
  }

  async run(c) {
    const s = this.s, a = c.a || {};
    if (c.c === "feed.now") {
      if (s.jam) return { ok: false, r: JAM_WHY };
      const ms = a.s ? a.s * 1000 : s.cfg["sched.run_ms"];
      this.feed(ms, "cloud");
      return { ok: true, r: Math.round(ms / 1000) + " s" };
    }
    if (c.c === "feed.stop") return { ok: true, r: "idle" };
    if (c.c === "sync") return { ok: true };
    if (c.c === "gnss.fix") {
      if (!s.cfg["gnss.enabled"]) return { ok: false, r: "gnss_off" };
      s.pos = [s.pos[0] + (Math.random() - 0.5) * 1e-4, s.pos[1] + (Math.random() - 0.5) * 1e-4];
      if (s.cfg["cloud.share_pos"]) this.event("pos", { lat: s.pos[0], lon: s.pos[1], acc: 8 });
      return { ok: true };
    }
    if (!this.v32()) return { ok: false, r: "unknown" };
    if ((c.c === "api" || c.c === "at") && this.v351()) return this.remote(c);
    if (c.c === "hop.fill" && this.v33()) { this.fill(true); return { ok: true, r: "counting from full" }; }
    if (c.c === "sys.reboot") { s.rebootAfter = c.id; return { ok: true, r: "restarting" }; }
    if (c.c === "live") {
      s.liveUntil = a.m ? this.now() + a.m * 60 : 0;
      return { ok: true, r: a.m ? "live " + a.m + " min" : "off" };
    }
    if (c.c === "log.get") return this.sendLog(a);
    if (c.c === "svc.report" && this.v34()) return this.sendLog({ k: "svc" });
    if (c.c === "fw.update") return this.update(a);
    return { ok: false, r: "unknown" };
  }

  /* fw.update: the gates the firmware has, then the file in pieces from GET /device/fw. */
  async update(a) {
    const s = this.s;
    if (!/^HuntersFeeder-[0-9A-Za-z.+-]{1,24}\.hfu$/.test(a.f || "") || !(a.s >= 1024)) return { ok: false, r: "bad args" };
    if (!a.o && verCmp(a.v, this.fw) <= 0) return { ok: false, r: "older" };
    if (s.batt < MIN_BATT_PCT) return { ok: false, r: "battery " + Math.round(s.batt) + "%" };
    const parts = [];
    let got = 0, pieces = 0;
    s.badPieces = 0;
    while (got < a.s) {
      const want = Math.min(FW_PIECE, a.s - got);
      const q = "f=" + a.f + "&o=" + got + "&n=" + want, T = s.clock ? this.now() : 0;
      let piece = null;
      for (let i = 0; i < 4 && !piece; i++) {
        let r = null;
        try { r = await this.send("/device/fw?" + q, { "X-HF-Id": s.id, "X-HF-T": String(T), "X-HF-Sig": hmac(s.key, T + "\n" + q) }, undefined, "GET"); }
        catch (e) { r = null; }
        if (!r || r.status !== 200 || !r.bytes) continue;
        let bytes = Buffer.from(r.bytes);
        if (this.damage > 0) { this.damage--; bytes[bytes.length >> 1] ^= 0x10; }
        piece = fwPiece(bytes);
        if (piece && piece.length !== want) piece = null;  // the firmware: a short piece is asked for again
        if (!piece) s.badPieces++;
      }
      if (!piece) return { ok: false, r: "dl stall " + Math.floor(got * 100 / a.s) + "%" };
      parts.push(piece);
      got += piece.length;
      pieces++;
    }
    const all = Buffer.concat(parts);
    if (all.length !== a.s) return { ok: false, r: "size" };
    s.image = createHash("sha256").update(all).digest("hex");
    s.pieces = pieces;
    this.fw = s.fw = a.v;                              // the firmware: the image's signature, a restart, the self-test, then done
    this.restart("update");
    return { ok: true, r: "now " + a.v };
  }

  /* The service report as svcreport.cpp builds it, of a healthy feeder; this.parts (a test) is
     laid over it, part by part. One top-level key per line. */
  report() {
    const s = this.s, t = this.now(), mv = Math.round((3.3 + s.batt / 100 * 0.9) * 1000), want = 12000;
    const r = {
      v: 1, id: s.id, t, fw: { ver: this.fw, built: "Dec 16 2026 12:00:00", slot: "app0" },
      sys: { up: 320, boots: s.boots || 1, reset: "DEEPSLEEP_WAKE", wake: "TIMER", heap: 121000, heap_min: 84000, heap_big: 69620 },
      batt: { mv, pct: Math.round(s.batt), adc_mv: mv, modem_mv: mv + 20, sag: [[t - 3600, mv, mv - 240, mv - 20, 11900, 1], [t - 90000, mv + 10, mv - 230, mv - 10, 11900, 1]] },
      motor: { stuck: !!s.jam, health: 98, curve: true, points: 143, stop: 1, max_dac: 142, speed: s.cfg["motor.speed_pct"], want: 0, got: 0, idle_mv: 0,
               run: { ago: 120, t: t - 120, kind: 1, end: 1, pct: 98, target: want, best: 11900, best_dac: 120, pack_min: mv - 240, c: [[90, 3800, mv - 40], [120, 11900, mv - 240]] } },
      ir: { ref: 310, empty: 418, ok: true, refused: 0, last: 305, covered: true, dark: [2, 4, 7], lit: [298, 305, 311] },
      net: { absent: false, ready: true, sim: "READY", reg: 1, op: "A1 SI", rat: "catm", band: 20, mode: 0, sig: 55, dbm: -79, state: "Online", rsrq: -11, rsrp: -96, rssi: -70, snr: 12, rev: "1951B16SIM7070" },
      clock: { q: "NITZ", sync_ago: 1800, ppm: 120 },
      gnss: { on: true, state: "IDLE", fix_t: t - 86400, view: 0, used: 0, home: true },
      fs: { ok: true, used: 49152, total: 131072, save: true, files: s.files.length, faults: s.files.length },
      err: []
    };
    for (const [k, v] of Object.entries(this.parts || {})) r[k] = Array.isArray(v) ? v : Object.assign({}, r[k], v);
    return "{" + Object.entries(r).map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v)).join(",\n") + "}\n";
  }

  /* log.get: the text in pieces (one JSON line + raw deflate), done says how much it saved */
  async sendLog(a) {
    const s = this.s;
    let text, head;
    if (a.k === "ram") {
      const from = Math.max(s.logSent, s.logBase), lines = s.log.slice(from - s.logBase);
      text = lines.length ? lines.join("\n") + "\n" : "";
      head = { k: "ram", a: from, b: s.logBase + s.log.length };
    } else if (a.k === "ls") {
      /* as faultfs.cpp writes it since 2026-12-18: boot, time (HF epoch), wake, errors, end; then the days */
      const hf = this.now() - 946684800;
      text = s.files.map(x => "f" + String(x.num).padStart(6, "0") + ".txt " + Buffer.byteLength(x.txt) + " F|b=" + (s.boots || 1) + "|t=" + (hf - 600) +
                              "|w=RTC_TIMER|s=1: E_MOTOR_JAM|e=deep sleep (RTC_CYCLE_DONE)").join("\n") + "\n" +
             [3, 2, 1, 0].map(i => "D " + (Math.floor(hf / 86400) - i) + " " + (90 + i * 3) + " " + (i % 2) + " " + i).join("\n") + "\n";
      head = { k: "ls", a: 0, b: 0 };
    } else if (a.k === "svc") {
      text = this.report();
      head = { k: "svc", t: Buffer.byteLength(text), a: 0, b: Buffer.byteLength(text) };
      /* a feeder that learned a small request size (CloudRtc.bodyCap) sends it in pieces, cut at line ends */
      if (this.svcCut) {
        const at = text.indexOf("\n", text.length >> 1) + 1, all = text;
        text = all.slice(0, at);
        head.b = Buffer.byteLength(text);
        const one = await this.sendPiece(text, head);
        if (!one.ok) return one;
        text = all.slice(at);
        head = { k: "svc", t: Buffer.byteLength(all), a: head.b, b: Buffer.byteLength(all) };
      }
      return this.sendPiece(text, head);
    } else {
      const x = s.files.find(y => y.num === a.f);
      if (!x) return { ok: false, r: "no file" };
      text = x.txt;
      head = { k: "file", f: x.num, a: 0, b: Buffer.byteLength(x.txt) };
    }
    const r = await this.sendPiece(text, head);
    if (r.ok && a.k === "ram") s.logSent = head.b;
    return r;
  }
  async sendPiece(text, head) {
    const s = this.s;
    text = maskPhones(text).slice(0, LOG_RAW_MAX);
    const raw = Buffer.from(text);
    let z = zlib.deflateRawSync(raw);
    if (this.badZip) z = Buffer.from("this is not deflate");
    const post = async (zz, payload) => {
      const body = Buffer.concat([Buffer.from(JSON.stringify(Object.assign({ v: 1, id: s.id }, head, { z: zz })) + "\n"), payload]);
      const T = s.clock ? this.now() : 0;
      const sig = createHmac("sha256", Buffer.from(s.key, "hex")).update(Buffer.from(T + "\n")).update(body).digest("hex");
      return this.send("/device/log", { "X-HF-Id": s.id, "X-HF-T": String(T), "X-HF-Sig": sig }, body);
    };
    if (z.length > LOG_BODY_MAX) return { ok: false, r: "too big" };
    let r = await post(1, z);
    if (r.status === 400 && r.text.trim() === "inflate") { s.zipFails = (s.zipFails || 0) + 1; r = await post(0, raw); }
    if (r.status !== 200) return { ok: false, r: "log " + r.status };
    return { ok: true, r: raw.length + " B -> " + z.length + " B" };
  }
}

/* ---------- the command line ---------- */
function cli(argv) {
  const opt = {}, args = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--")) opt[argv[i].slice(2)] = argv[i + 1] !== undefined && !argv[i + 1].startsWith("--") ? argv[++i] : true;
    else args.push(argv[i]);
  }
  return { cmd: args[0], arg: args[1], opt };
}
async function main() {
  const { cmd, arg, opt } = cli(process.argv.slice(2));
  const dir = path.join(os.homedir(), ".hf-sim"), url = String(opt.url || process.env.HF_URL || LIVE).replace(/\/+$/, "");
  const fileOf = id => path.join(dir, id + ".json");
  const send = async (p, headers, body, method = "POST") => {
    const res = await fetch(url + p, { method, headers, body });
    const bytes = new Uint8Array(await res.arrayBuffer());
    return { status: res.status, text: new TextDecoder().decode(bytes), bytes, sig: res.headers.get("X-HF-Sig") };
  };
  const fw = String(opt.fw || "3.3.0");
  const save = s => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(fileOf(s.id), JSON.stringify(s, null, 1)); };
  const open = () => {
    let id = opt.id;
    if (!id) {
      const all = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /^HF-[0-9A-F]{6}\.json$/.test(f)) : [];
      if (all.length !== 1) throw new Error(all.length ? "several feeders here, give --id: " + all.map(f => f.slice(0, 9)).join(" ")
                                                       : "no simulated feeder yet: pair one first");
      id = all[0].slice(0, 9);
    }
    if (!fs.existsSync(fileOf(id))) throw new Error("no simulated feeder " + id);
    return new SimFeeder(JSON.parse(fs.readFileSync(fileOf(id), "utf8")), send, { save, fw });
  };
  const print = (label, r) => console.log(label + " " + JSON.stringify(r));

  if (cmd === "pair") {
    if (!arg) throw new Error("pair <code>: the code from Moj račun -> Poveži napravo");
    const key = process.env.HF_REPORT_KEY || "";
    if (key && !/^[0-9a-f]{64}$/i.test(key)) throw new Error("HF_REPORT_KEY is not 64 hex digits");
    if (opt.id && fs.existsSync(fileOf(opt.id))) throw new Error(opt.id + " exists here already");
    const f = new SimFeeder(Object.assign(newFeeder(opt.id), { fw }), send, { save });
    const r = await f.pair(arg, key.toLowerCase());
    if (r.ok) {
      console.log("paired " + f.s.id + " (kept in " + fileOf(f.s.id) + ")");
      console.log("check number " + r.check.slice(0, 3) + " " + r.check.slice(3) + ": confirm it in Moj račun -> Poveži napravo");
      f.save(); f.event("boot", { why: "power" });
    }
    else print("not paired", r.status === 401 ? Object.assign(r, { hint: "set HF_REPORT_KEY (see the top of this file)" }) : r);
    return;
  }
  if (cmd === "sync") { const f = open(); f.tick(); print("session", await f.session(true)); return; }
  if (cmd === "run") {
    const f = open(), every = opt.every ? Math.max(120, Number(opt.every) || 0) : 0;   // the cloud takes 30 an hour
    for (;;) {
      f.tick();
      const all = await f.session(true), r = all[all.length - 1];
      print(new Date().toLocaleTimeString() + " session", all);
      if (r.pairAgain) return;
      const wait = r.again ? 30 : every || (r.next_s || 1800);
      await new Promise(ok => setTimeout(ok, wait * 1000));
    }
  }
  if (cmd === "wake") {                                /* an SMS BUDI: every 5 s until the window ends */
    const f = open();
    f.wake();
    for (;;) {
      f.tick();
      const all = await f.session(true);
      print(new Date().toLocaleTimeString() + " ready " + f.ready() + " s", all);
      if (!f.ready() && !f.s.readyTell) return;
      await new Promise(ok => setTimeout(ok, 5000));
    }
  }
  if (cmd === "feed") {
    const f = open(), s = Number(opt.s) || f.s.cfg["sched.run_ms"] / 1000;
    if (!(s >= 1 && s <= 20)) throw new Error("--s 1..20");
    f.feed(Math.round(s) * 1000, "app");
    console.log("fed " + Math.round(s) + " s; goes out with the next sync");
    return;
  }
  if (cmd === "jam") {
    const f = open();
    f.s.jam = arg === "on";
    f.save();
    console.log(f.s.id + ": jam flag " + (f.s.jam ? "SET - every feeding is refused" : "clear"));
    return;
  }
  if (cmd === "show") { const f = open(), s = Object.assign({}, f.s); delete s.key; console.log(JSON.stringify(s, null, 1)); return; }
  if (cmd === "forget") {
    const f = open();
    fs.unlinkSync(fileOf(f.s.id));
    console.log("forgot " + f.s.id + " here; remove it in the portal too (Moj račun -> Poveži napravo -> Upravljanje)");
    return;
  }
  console.log("node tools/hf-sim.mjs pair <code> | sync | run [--every s] | wake | feed [--s n] | jam on|off | show | forget   [--id HF-XXXXXX] [--url ...]");
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch(e => { console.error("hf-sim: " + e.message); process.exit(1); });
