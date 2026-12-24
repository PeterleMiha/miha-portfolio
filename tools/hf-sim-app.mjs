/* What the app at the feeder would get (firmware 3.5.1; HuntersFeeder-V3 docs/api.md), for the calls from the
   account that hf-sim.mjs takes (docs/cloud.md §18): the routes of the firmware's REMOTE_ROUTES with their checks
   that matter, on made-up data. Used by the simulated feeder only. Numbers and names here are invented. */
import { createHmac } from "node:crypto";

export const SIM_DEV_PASS = "sim-dev-42x";                  // a simulated feeder's developer password (never a real one)
const phoneOk = v => typeof v === "string" && /^\+?\d{8,15}$/.test(v.replace(/[\s\-/()]/g, ""));
const phone = v => { const n = v.replace(/[\s\-/()]/g, ""); return n[0] === "0" ? "+386" + n.slice(1) : n; };
const err = (code, e, more) => [code, Object.assign({ ok: false, err: e }, more)];
const good = more => [200, Object.assign({ ok: true }, more)];

/* What stays in the feeder and goes out only when the owner asks for it */
export function newApp() {
  return { owner: { name: "Janez", surname: "Vzorec", phone: "+38640111222" }, pin: "4321", remember: true, wifi: "gozd-2026", apn: "", net: 0,
           people: [{ slot: 0, name: "Ana Primer", phone: "+38640333444", rights: 1 }, { slot: 1, name: "Bor Zgled", phone: "+38640555666", rights: 0 }],
           home: [45.6601, 14.9012], balQuery: "", balNote: false, bal: null, balSeq: 0, dev: SIM_DEV_PASS, wrong: 0, lockUntil: 0, nonces: [],
           speedTest: 0, health: 96, calibAt: 0, throws: [], throwN: 0, sms: [], smsOut: { seq: 0, state: "none", to: "" }, faults: 2, errors: [{ t: 8162, code: "E_MODEM_TIMEOUT", param: 2 }],
           nvs: [{ ns: "cfg", key: "feed_dur", type: "u8", val: "4" }, { ns: "cfg", key: "phone", type: "str", val: "+38640111222" }] };
}

/* The whole /api/state: what the cloud gets (f.state()) and the owner's own */
export function appState(f) {
  const s = f.s, a = s.app, now = f.now();
  return Object.assign(f.state(), {
    "owner.name": a.owner.name, "owner.surname": a.owner.surname, "owner.phone": a.owner.phone, "persons.count": a.people.length + (a.owner.phone ? 1 : 0),
    "sim.msisdn": s.msisdn || "", "sim.pin_set": !!a.pin, "sim.remember_pin": a.remember, "sim.state": "READY", "sim.check_seq": 1, "sim.bal_op": "HoT",
    "sim.bal_from": "sim", "sim.bal_auto": "696:Stanje", "sim.bal_query": a.balQuery, "sim.bal_note": a.balNote, "sim.bal_seq": a.balSeq,
    ...(a.bal ? { "sim.bal_text": a.bal, "sim.bal_at": now } : {}),
    "ap.password_set": !!a.wifi, "net.mode": a.net, "net.step": 0, "sig.net": "registered", "sig.spn": "HoT", "sig.band": 20, "cloud.apn": a.apn, "cloud.paired": true, "cloud.pair": "",
    "cloud.check": "", "cloud.sync": "ok", "cloud.sync_ago_s": 3, "cloud.ready_s": f.ready(), "hw.modem": true, "batt.motor_ok": s.batt > 5, "batt.fresh": true, "batt.feed_min_mv": 3060,
    "batt.pack_mv": Math.round((3.3 + s.batt / 100 * 0.9) * 1000), "calib.curve_valid": true, "calib.curve_max_dac": 140, "calib.curve_points": 256, "calib.health_pct": a.health, "calib.running": false,
    "calib.motor_ref_adc": 1240, "calib.motor_last_adc": 1198, "calib.ir_live": 305, "calib.ir_thr": 418, "calib.ir_full": 310, "calib.ir_clear": 310, "feed.motor_busy": false, "feed.sensor_badref": false,
    "gnss.home_dist": "18 m", "gnss.sats_view": 0, "gnss.searching": false, "gnss.age_text": "2 h 14 m", "dev.unlocked": false, "sys.id": s.id, "sys.built": "Dec 24 2026 12:00:00", "sys.mac": "02:00:00:00:00:01",
    "sys.uptime_s": 320, "sys.restarts": s.boots || 1, "sys.reset_cause": "DEEPSLEEP_WAKE", "sys.free_heap": 121000, "sys.flash_pct": 75, "sms.today": 1, "time.now": now, "time.quality": "NITZ", "time.auto_calib": true,
    "portal.limit_s": 300, "portal.warn_s": 20, "portal.idle_s": 300, "ota.min_pct": 30
  });
}

/* /api/config beyond what the cloud may set itself (f.cfgOk: CLOUD_CFG's keys) */
const CFG = {
  "owner.name": (a, v) => typeof v === "string" && v.length < 24 && ((a.owner.name = v), true),
  "owner.surname": (a, v) => typeof v === "string" && v.length < 24 && ((a.owner.surname = v), true),
  "owner.phone": (a, v) => phoneOk(v) && ((a.owner.phone = phone(v)), true),
  "sim.pin": (a, v) => typeof v === "string" && /^\d{4,8}$/.test(v) && ((a.pin = v), true),
  "sim.remember_pin": (a, v) => v === true && ((a.remember = true), true),
  "sim.bal_query": (a, v) => typeof v === "string" && v.length < 40 && ((a.balQuery = v), true),
  "sim.bal_note": (a, v) => typeof v === "boolean" && ((a.balNote = v), true),
  "ap.password": (a, v) => typeof v === "string" && (v === "" || (v.length >= 8 && v.length < 64)) && ((a.wifi = v), true),
  "net.mode": (a, v) => Number.isInteger(v) && v >= 0 && v <= 3 && ((a.net = v), true),
  "cloud.apn": (a, v) => typeof v === "string" && /^[A-Za-z0-9._-]{0,32}$/.test(v) && ((a.apn = v), true)
};

function config(f, b) {
  const s = f.s, a = s.app, was = [a.net, a.apn, a.pin].join("|");
  if (b["cloud.remote"] === true) return err(400, "cloud.remote only at the feeder");
  if (b["sim.remember_pin"] === false) return err(400, "sim.remember_pin only at the feeder");
  for (const [k, v] of Object.entries(b)) {
    if (k === "cloud.remote" && v === false) { s.remote = false; continue; }
    if (k === "sim.msisdn") { if (v !== "" && !phoneOk(v)) return err(400, "invalid sim.msisdn"); s.msisdn = v ? phone(v) : ""; continue; }
    if (f.cfgOk(k)) { if (!f.cfgOk(k)(v)) return err(400, k + " range"); s.cfg[k] = v; continue; }
    if (!CFG[k]) continue;                                   /* the feeder ignores a key it does not know */
    if (!CFG[k](a, v)) return err(400, k === "owner.phone" ? "invalid owner.phone" : k + " range");
  }
  if ([a.net, a.apn, a.pin].join("|") !== was) { s.guard = "wait"; s.guardAt = f.now(); }
  return good();
}

function action(f, b, dev) {
  const s = f.s, a = s.app, c = b.cmd, args = b.args || {};
  switch (c) {
    case "feed.now": case "gnss.fix": return err(409, "own command");
    case "motor.test": if (s.jam) return err(409, "motor is flagged JAMMED"); a.speedTest = args.speed; a.health = 97; return good();
    case "motor.unjam": s.jam = false; return good();
    case "motor.clearjam": s.jam = false; return good();
    case "calib.start": a.calibAt = f.now(); return [202, { ok: true }];
    case "calib.ir": f.fill(true); return [202, { ok: true, irFull: 310 }];
    case "gnss.sethome": a.home = s.pos.slice(); return good();
    case "sim.balance": a.balSeq++; a.bal = "Vase stanje je 5,23 EUR."; return good();
    case "sim.check": case "motor.calsuggest.later": case "feed.stop": case "pwr.brownok": case "state.refresh": return good();
    case "cloud.guard_seen": if (s.guard === "back") s.guard = ""; return good();
    case "reboot": f.after = "restart"; return good();
    case "factory.reset": f.after = "factory"; return good();
    case "dev.unlock": return dev ? good() : err(401, "wrong password");
    case "dev.lock": return good();
    case "nvs.erase": if (!dev) return err(403, "locked"); f.after = "factory"; return good();
    case "dev.crash": if (!dev) return err(403, "locked"); f.after = "restart"; return good();
    default: return err(400, "unknown cmd");
  }
}

function users(f, b) {
  const p = f.s.app.people;
  if (!b.name || !b.phone) return err(400, "name/phone required");
  if (String(b.name).length > 23) return err(400, "name too long");
  if (!phoneOk(b.phone)) return err(400, "invalid phone");
  if (b.slot !== undefined) {
    const u = p.find(x => x.slot === b.slot);
    if (!u) return err(400, "invalid slot");
    Object.assign(u, { name: b.name, phone: phone(b.phone), rights: b.rights ? 1 : 0 });
    return good({ slot: b.slot });
  }
  if (p.some(x => x.phone === phone(b.phone))) return err(409, "exists");
  if (p.length >= 6) return err(409, "full");
  let slot = 0;
  while (p.some(x => x.slot === slot)) slot++;
  p.push({ slot, name: b.name, phone: phone(b.phone), rights: b.rights ? 1 : 0 });
  p.sort((x, y) => x.slot - y.slot);
  return good({ slot });
}

const DEV = ["GET sms-inbox", "GET errors", "GET nvs-dump", "GET faults", "GET logs-snapshot", "POST sms-send", "POST nvs-set", "POST dev-password", "POST faults-clear", "POST logs-clear"];

/* One request of the app: [status, body]; a string body is sent as it is */
export function appCall(f, m, path, q, body, dev) {
  const s = f.s, a = s.app, r = m + " " + path.replace(/^\/api\//, ""), args = new URLSearchParams(q || "");
  let b = {};
  if (m === "POST") { try { b = JSON.parse(body); } catch (e) { return err(400, "bad json"); } }
  if (DEV.includes(r) && !dev) return err(403, "locked");
  switch (r) {
    case "GET state": {
      const st = appState(f), pre = (args.get("pre") || "").split(",").filter(Boolean);
      return [200, pre.length ? Object.fromEntries(Object.entries(st).filter(([k]) => pre.some(p => k.startsWith(p)))) : st];
    }
    case "GET net": return [200, { hist: [{ op: "A1", plmn: 29340, rat: "catm", band: 20, sig: 61, first: f.now() - 6 * 86400, last: f.now(), lat: a.home[0], lon: a.home[1] }] }];
    case "GET throws": return [200, { next: a.throwN, rows: a.throws.slice(0, +(args.get("max") || 32)) }];
    case "GET users": return [200, { slaves: a.people }];
    case "GET location": return [200, { hasFix: true, gnssLat: s.pos[0], gnssLon: s.pos[1], homeSet: true, homeLat: a.home[0], homeLon: a.home[1],
                                        fixHistory: [{ lat: s.pos[0], lon: s.pos[1], epoch: f.now() - 946684800, mode: "HOT" }] }];
    case "GET motor-curve": {
      const mv = [], pk = [];
      for (let i = 0; i < 256; i++) { const v = i < 62 ? 20 : i < 102 ? 2200 : Math.min(8800, 2200 + (i - 102) * 174); mv.push(v); pk.push(i <= 140 ? 3560 - Math.round(v / 40) : 0); }
      return [200, { valid: true, step: 1, points: 256, max_dac: 140, jam_pct: 80, sweeping: false, sweep_idx: 141, mv, pk, measured: 141, stop: 2, paused_ms: 0, sag_mv: 3000, stop_v_mv: 13900,
                     knees: true, on_dac: 62, lo_dac: 102, hi_dac: 140, lo_mv: 2200, hi_mv: 8800, plateau_mv: 2200, v_min_mv: 2200, v_max_mv: 8800 }];
    }
    case "GET motor-trace": return [200, { w: args.get("w") || "run", kind: 1, end: 1, pct: 98, at: f.now() - 900, target_mv: 7300, d: [62, 80, 102, 120], v: [2200, 2210, 2190, 7300], p: [3540, 3530, 3500, 3400] }];
    case "GET batt-sag": return [200, { n: 1, rows: [{ at: f.now() - 3600, rest: 3920, min: 3680, after: 3900, rail_mv: 7300, kind: 1 }] }];
    case "GET ir-trace": return [200, { full: true, thr: 418, live: 305, blocked: true, ms: 333, raw: Array.from({ length: 48 }, (x, i) => 300 + i % 7) }];
    case "GET svc-report": return [200, f.report()];
    case "POST config": return config(f, b);
    case "POST action": return action(f, b, dev);
    case "POST users": return users(f, b);
    case "POST users-delete": { const n = a.people.length; a.people = a.people.filter(x => x.slot !== b.slot); return a.people.length < n ? good() : err(400, "invalid slot"); }
    case "POST users-rights": { const u = a.people.find(x => x.slot === b.slot); if (!u) return err(400, "invalid slot"); u.rights = b.rights ? 1 : 0; return good(); }
    case "POST location": if (b.action === "sethomexy") a.home = [b.lat, b.lon]; else if (b.action === "sethome") a.home = s.pos.slice(); return good();
    case "POST set-time": return Number.isInteger(b.epoch) ? good() : err(400, "epoch");
    case "POST reset": if (b.confirm !== "RESET") return err(400, "confirm required"); f.after = "factory"; return good();
    case "GET sms-inbox": return [200, { seq: a.sms.length + a.smsOut.seq, reg: true, pending: 0, day: 1, cap: s.cfg["sms.day_cap"], topup: "696", out: a.smsOut, items: a.sms }];
    case "POST sms-send": if (!/^(\+?\d{8,15}|\d{3,6})$/.test(String(b.to || ""))) return err(400, "to"); a.smsOut = { seq: a.smsOut.seq + 1, state: "sent", to: b.to }; return good({ seq: a.smsOut.seq, to: b.to });
    case "GET errors": return [200, { errors: a.errors }];
    case "GET nvs-dump": return [200, { ram: { heapFree: 121000, heapSize: 327680, heapMinFree: 84000 }, flash: { sketchUsed: 1470429, sketchFree: 495651 }, partitions: [{ label: "nvs", addr: "0x009000", end: "0x00EFFF", size: 24576 }], nvs: a.nvs }];
    case "POST nvs-set": { if (b.ns === "cloud") return err(409, "the link's own keys only at the feeder"); const e = a.nvs.find(x => x.ns === b.ns && x.key === b.key); if (!e) return err(404, "no such key"); e.val = String(b.val); return good(); }
    case "POST dev-password": if (!b.pw || String(b.pw).length > 31) return err(400, "pw"); a.dev = String(b.pw); return good();
    case "GET faults": return [200, { save: true, files: Array.from({ length: a.faults }, (x, i) => ({ n: i + 1, size: 900 })) }];
    case "POST faults-clear": a.faults = 0; return good();
    case "POST logs-clear": s.log = []; s.logBase = 0; s.logSent = 0; return good();
    case "GET logs-snapshot": return [200, (s.log || []).slice(-40).join("\n") + "\n"];
    default: return err(404, "not from the website");
  }
}

/* The developer's proof, as devauth.cpp devRemoteProof(): ok | wrong | old | locked */
export function proofOf(f, n, payload, k) {
  const a = f.s.app, now = f.now();
  if (a.lockUntil > now) return "locked";
  const want = createHmac("sha256", a.dev).update("hfdev1\n" + f.s.id + "\n" + n + "\n" + payload).digest("hex");
  if (want !== k) { if (++a.wrong >= 5) { a.wrong = 0; a.lockUntil = now + 60; } return "wrong"; }
  a.wrong = 0;
  if (Math.abs(parseInt(n, 10) - now) > 900 || a.nonces.includes(n)) return "old";
  a.nonces = [n, ...a.nonces].slice(0, 16);
  return "ok";
}

export const AT_OPEN = ["AT+CPSI?", "AT+CSQ", "AT+CEREG?", "AT+CGREG?", "AT+CREG?", "AT+CGATT?", "AT+COPS?", "AT+CNMP?", "AT+CMNB?", "AT+CBANDCFG?", "AT+COPS=?"];
const AT_NEVER = /^(AT\+IPR=|AT\+IFC=|AT\+ICF=|AT\+CPOWD|AT\+CREBOOT|AT\+CFUN=1,1|AT\+CSCLK=|AT&|ATZ|ATE)/i;
const AT_SAYS = {
  "AT": "OK", "ATI": "SIM7070G R1951.07\r\n\r\nOK",
  "AT+CPSI?": "+CPSI: LTE CAT-M1,Online,293-40,0x1A2B,12345678,301,EUTRAN-BAND20,6300,3,3,-12,-97,-66,11\r\n\r\nOK",
  "AT+COPS?": '+COPS: 0,2,"29340",7\r\n\r\nOK', "AT+CSQ": "+CSQ: 17,99\r\n\r\nOK", "AT+CEREG?": '+CEREG: 2,5,"1A2B","0BC614E",7\r\n\r\nOK',
  "AT+CREG?": "+CREG: 0,5\r\n\r\nOK", "AT+CGREG?": "+CGREG: 0,5\r\n\r\nOK", "AT+CGATT?": "+CGATT: 1\r\n\r\nOK", "AT+CNMP?": "+CNMP: 38\r\n\r\nOK", "AT+CMNB?": "+CMNB: 3\r\n\r\nOK",
  "AT+CBANDCFG?": '+CBANDCFG: "CAT-M",1,2,3,4,5,8,12,13,18,19,20,25,26,27,28,66,85\r\n+CBANDCFG: "NB-IOT",1,2,3,4,5,8,12,13,18,19,20,25,26,28,66,71,85\r\n\r\nOK',
  "AT+COPS=?": '+COPS: (2,"A1 SI","A1","29340",7),(1,"A1 SI","A1","29340",0),(1,"Telekom.si","TS","29341",7),(3,"Telemach","TM","29370",9),,(0,1,2,3,4),(0,1,2)\r\n\r\nOK',
  "AT+CBC": "+CBC: 0,81,3935\r\n\r\nOK", "AT+CFUN?": "+CFUN: 1\r\n\r\nOK"
};
/* A list of AT commands, one after another: [status, body] */
export function atCall(f, l, dev) {
  if (!l.every(c => AT_OPEN.includes(c.toUpperCase())) && !dev) return err(403, "locked");
  return [200, { ok: true, r: l.map(c => {
    if (AT_NEVER.test(c)) return { c, ok: false, ms: 0, o: "", e: "only at the feeder" };
    const u = c.toUpperCase(), o = AT_SAYS[u] || (/=/.test(u) && !/\?$/.test(u) ? "OK" : "ERROR");
    if (/^AT\+(CNMP|CMNB|CBANDCFG|COPS|CFUN)=[^?]/.test(u)) { f.s.guard = "wait"; f.s.guardAt = f.now(); }
    return { c, ok: !/ERROR/.test(o), ms: u === "AT+COPS=?" ? 41200 : 40, o };
  }) }];
}
