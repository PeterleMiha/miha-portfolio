/* ============================================================================
   HuntersFeeder portal: the signed-in part of racun.html, as an app.
   Owner (2026-12-06): menu on the left (each feeder; Poveži napravo, Osebni podatki,
   ...), the chosen part in the middle, no page scrolling, friendly on a phone;
   feeding history, corn thrown out, battery over time, where the feeders are.

   Routes (location.hash):  #/<HF-xxxxxx>/over | feeds | set | batt | map
                            #/acct/pair | profile | data
   The account parts are racun.html's own cards (data-sec="pair|profile|data"); the
   feeder parts are drawn here into #devPane.

   Data (worker/worker.js, firmware 3.1 sync, HuntersFeeder-V3 plan/portal-in-3.1):
     GET  /api/devices, GET /api/device/<id>?days=N
     POST /api/device/<id>/cfg {set}, /cmd {c, a}, /cancel {id}, /prefs {g_per_10s}
   A feeder takes settings and commands at its next contact (cloud.sync_min, 30 min
   by default), so everything sent shows "waiting" until the feeder answers.

   racun.html?demo: no sign-in, no network - an invented account with two feeders and
   90 days of data (demoApi below). Writes work and the "feeder" answers in seconds.

   Rules: whatever a feeder or a person typed goes in with textContent, never
   innerHTML (only the constant icons below use innerHTML). Text: Slovenian and
   English here; hr/it/de show the English portal texts for now.
   ========================================================================= */
(function () {
  'use strict';
  var LOC = { sl: 'sl-SI', en: 'en-GB', hr: 'hr-HR', it: 'it-IT', de: 'de-DE' };
  var T = {
    sl: {
      load: 'Nalagam …', err: 'Podatkov ni bilo mogoče naložiti. Poskusi znova.', retry: 'Poskusi znova', refresh: 'Osveži',
      nv_devs: 'Naprave', nv_acct: 'Račun', nv_more: 'Več', nv_menu: 'Meni',
      s_over: 'Pregled', s_feeds: 'Hranjenja', s_set: 'Nastavitve', s_batt: 'Baterija', s_map: 'Lokacija',
      h_pair: 'Poveži napravo', h_profile: 'Osebni podatki', h_data: 'Prijava in podatki',
      demo: 'Predstavitev z izmišljenimi podatki. Spremembe ostanejo samo v tem zavihku.', demo_in: 'Prijava v pravi račun',
      fw: 'program %V', seen: 'zadnji stik %R', never: 'še brez stika',
      st_ok: 'V stiku', st_late: 'Ni stika', st_new: 'Čaka na prvi stik', member: 'deljen z mano',
      a_new: 'Krmilnik je povezan, a se še ni oglasil. Prvi stik pride ob naslednjem rednem javljanju (največ 30 min) – nato so tukaj stanje, zgodovina in nastavitve.',
      a_old: 'Krmilnik nima programa 3.1, zato portalu ne pošilja stanja. Posodobi ga prek domačega WiFi (Posodobitev programa).',
      a_jam: 'Motor je zagozden. Preveri izmetalnik in ga sprosti.',
      a_empty: 'Zalogovnik je prazen – hranjenje po urniku stoji, dokler ga ne napolniš.',
      a_short: 'Motor ne dobi dovolj napetosti (želeno %W V, dobil %G V).',
      a_batt: 'Baterija je skoraj prazna (%P %).',
      a_late: 'Krmilnik se ni oglasil od %R. Preveri baterijo in signal.',
      a_good: 'Vse v redu.',
      t_feed: 'Hrana', t_batt: 'Baterija', t_sig: 'Signal', t_next: 'Naslednje hranjenje', t_last: 'Zadnje hranjenje',
      next_off: 'urnik izklopljen', next_dusk: 'ob mraku %O', next_fixed: 'vsak dan ob %T', none: '—',
      act_h: 'Ukazi', act_feed: 'Nahrani zdaj', act_send: 'Pošlji', act_sync: 'Oglasi se', act_fix: 'Določi položaj',
      act_note: 'Krmilnik ukaz izvede ob naslednjem stiku (vsakih %M min). Ukaz velja eno uro.',
      act_member: 'Ukaze daje lastnik krmilnika.',
      c_feed: 'Nahrani %S s', c_feednow: 'Nahrani zdaj', c_stop: 'Ustavi hranjenje', c_fix: 'Določi položaj', c_sync: 'Oglasi se',
      cs_wait: 'čaka', cs_sent: 'poslano', cs_ok: 'izvedeno', cs_fail: 'ni uspelo', cs_expired: 'poteklo', cs_cancelled: 'preklicano',
      b_cancel: 'Prekliči', sent_ok: 'Poslano. Krmilnik ga prevzame ob naslednjem stiku.', q_full: 'Čaka že 5 ukazov. Počakaj na krmilnik.',
      ev_h: 'Zadnji dogodki', ev_none: 'Ni dogodkov.',
      e_feed: 'Hranjenje', e_jam: 'Motor zagozden', e_short: 'Premalo napetosti', e_empty: 'Prazen zalogovnik', e_refill: 'Zalogovnik napolnjen',
      e_boot: 'Zagon krmilnika', e_batt_low: 'Nizka baterija', e_pos: 'Nov položaj',
      w_sched: 'urnik', w_app: 'aplikacija', w_sms: 'SMS', w_cloud: 'portal', w_test: 'preizkus',
      x_ok: 'v redu', x_jam: 'zagozdeno', x_batt: 'baterija', x_stop: 'ustavljeno', x_cut: 'prekinjeno',
      d7: '7 dni', d30: '30 dni', d90: '90 dni',
      f_chart: 'Izmetana koruza po dneh', f_chart_s: 'Sekunde polne hitrosti po dneh', f_sum: '%N hranjenj · %A',
      f_sum_s: 'skupaj %S s polne hitrosti', f_g10: 'Gramov v 10 s', f_g10_h: 'Enkrat stehtaj, koliko koruze krmilnik vrže v 10 s pri polni hitrosti – potem portal kaže kilograme.',
      f_list: 'Zadnja hranjenja', f_none: 'V tem obdobju ni hranjenj.', f_level: 'Hrana v zalogovniku',
      b_h: 'Baterija skozi čas', b_now: 'zdaj %P %', b_min: 'najnižje %P %', b_v: '%V V', b_none: 'Za to obdobje še ni podatkov.',
      b_note: 'Krmilnik meri baterijo ob vsakem stiku. Mraz jo začasno zniža; po toplem dnevu se vrne.',
      sg_sched: 'Urnik', sg_motor: 'Motor in SMS', sg_dev: 'Naprava',
      k_sched_enabled: 'Hranjenje po urniku', k_sched_mode: 'Kdaj', k_sched_time_local: 'Ura hranjenja', k_sched_dusk_offset_min: 'Zamik od mraka',
      k_sched_run_ms: 'Trajanje hranjenja', k_motor_speed_pct: 'Hitrost motorja', k_sms_alert_level: 'SMS opozorila (glavni telefon)',
      k_sms_alert_level_others: 'SMS opozorila (ostali)', k_sms_day_cap: 'Največ SMS na dan', k_sys_name: 'Ime krmilnice',
      k_cloud_sync_min: 'Javljanje portalu', k_cloud_share_pos: 'Deli lokacijo s portalom', k_pwr_mode: 'Način delovanja',
      k_gnss_enabled: 'GPS', k_geo_enabled: 'Opozorilo ob premiku', k_geo_radius_m: 'Polmer za opozorilo',
      h_sched_dusk_offset_min: 'Negativno = pred mrakom, pozitivno = po mraku.', h_sched_run_ms: 'Toliko sekund se vrti izmetalnik.',
      h_cloud_sync_min: 'Pogosteje = sveži podatki, a več porabe baterije.', h_cloud_share_pos: 'Izklop takoj izbriše shranjene položaje v portalu.',
      o_dusk: 'ob mraku', o_fixed: 'ob uri', o_lvl0: 'Izklop', o_lvl1: 'Osnovno', o_lvl2: 'Razširjeno', o_lvl3: 'Vse',
      o_pwr0: 'Odzivno', o_pwr1: 'Uravnoteženo', o_pwr2: 'Varčno', o_min: 'vsakih %M min', o_h: 'vsake %H h', o_day: 'enkrat na dan',
      u_min: 'min', u_s: 's', u_m: 'm',
      p_wait: 'čaka na krmilnik', p_bad: 'krmilnik zavrnil: %R',
      save_send: 'Pošlji krmilniku', save_n: '(%N)', save_ok: 'Shranjeno. Krmilnik nastavitve prevzame ob naslednjem stiku.',
      save_err: 'Ni shranjeno. Poskusi znova.', save_bad: 'Vrednost ni dovoljena.', set_member: 'Nastavitve spreminja lastnik krmilnika.',
      set_note: 'Telefonske številke, PIN, WiFi in kalibracija se spreminjajo samo na krmilniku.', set_old: 'Vrednost bo znana po prvem stiku.',
      m_h: 'Kje so krmilniki', m_none: 'Noben krmilnik ne deli lokacije.', m_off: 'Ta krmilnik ne deli lokacije.',
      m_on: 'Vklopi deljenje lokacije', m_pending: 'Vklop čaka na krmilnik. Položaj pride po naslednjem stiku z GPS.',
      m_fail: 'Zemljevida ni bilo mogoče naložiti.', m_when: 'položaj %R',
      ago_now: 'pravkar', b_save: 'Shrani'
    },
    en: {
      load: 'Loading …', err: 'Could not load the data. Please try again.', retry: 'Try again', refresh: 'Refresh',
      nv_devs: 'Devices', nv_acct: 'Account', nv_more: 'More', nv_menu: 'Menu',
      s_over: 'Overview', s_feeds: 'Feedings', s_set: 'Settings', s_batt: 'Battery', s_map: 'Location',
      h_pair: 'Link a device', h_profile: 'Personal details', h_data: 'Sign-in and data',
      demo: 'A demo with invented data. Changes stay in this tab only.', demo_in: 'Sign in to a real account',
      fw: 'software %V', seen: 'last contact %R', never: 'no contact yet',
      st_ok: 'In contact', st_late: 'No contact', st_new: 'Waiting for first contact', member: 'shared with me',
      a_new: 'The feeder is linked but has not called in yet. Its first contact comes with its next regular call (30 min at most); then its status, history and settings appear here.',
      a_old: 'This feeder does not run software 3.1, so it sends nothing to the portal. Update it over your home WiFi (Software update).',
      a_jam: 'The motor is jammed. Check the spinner and free it.',
      a_empty: 'The hopper is empty – scheduled feeding stops until you refill it.',
      a_short: 'The motor does not get enough voltage (wanted %W V, got %G V).',
      a_batt: 'The battery is almost empty (%P %).',
      a_late: 'The feeder has not called in since %R. Check the battery and the signal.',
      a_good: 'All is well.',
      t_feed: 'Feed', t_batt: 'Battery', t_sig: 'Signal', t_next: 'Next feeding', t_last: 'Last feeding',
      next_off: 'schedule off', next_dusk: 'at dusk %O', next_fixed: 'daily at %T', none: '—',
      act_h: 'Commands', act_feed: 'Feed now', act_send: 'Send', act_sync: 'Call in', act_fix: 'Find position',
      act_note: 'The feeder carries a command out at its next contact (every %M min). A command lives one hour.',
      act_member: 'Commands are given by the feeder’s owner.',
      c_feed: 'Feed %S s', c_feednow: 'Feed now', c_stop: 'Stop feeding', c_fix: 'Find position', c_sync: 'Call in',
      cs_wait: 'waiting', cs_sent: 'sent', cs_ok: 'done', cs_fail: 'failed', cs_expired: 'expired', cs_cancelled: 'cancelled',
      b_cancel: 'Cancel', sent_ok: 'Sent. The feeder takes it at its next contact.', q_full: '5 commands are waiting already. Wait for the feeder.',
      ev_h: 'Latest events', ev_none: 'No events.',
      e_feed: 'Feeding', e_jam: 'Motor jammed', e_short: 'Low motor voltage', e_empty: 'Hopper empty', e_refill: 'Hopper refilled',
      e_boot: 'Feeder started', e_batt_low: 'Battery low', e_pos: 'New position',
      w_sched: 'schedule', w_app: 'app', w_sms: 'SMS', w_cloud: 'portal', w_test: 'test',
      x_ok: 'ok', x_jam: 'jammed', x_batt: 'battery', x_stop: 'stopped', x_cut: 'cut short',
      d7: '7 days', d30: '30 days', d90: '90 days',
      f_chart: 'Corn thrown out per day', f_chart_s: 'Full-speed seconds per day', f_sum: '%N feedings · %A',
      f_sum_s: '%S s at full speed in all', f_g10: 'Grams in 10 s', f_g10_h: 'Weigh once how much corn the feeder throws in 10 s at full speed – then the portal shows kilograms.',
      f_list: 'Latest feedings', f_none: 'No feedings in this period.', f_level: 'Feed in the hopper',
      b_h: 'Battery over time', b_now: 'now %P %', b_min: 'lowest %P %', b_v: '%V V', b_none: 'No data for this period yet.',
      b_note: 'The feeder measures the battery at every contact. Cold lowers it for a while; it comes back after a warm day.',
      sg_sched: 'Schedule', sg_motor: 'Motor and SMS', sg_dev: 'Device',
      k_sched_enabled: 'Scheduled feeding', k_sched_mode: 'When', k_sched_time_local: 'Time of day', k_sched_dusk_offset_min: 'Offset from dusk',
      k_sched_run_ms: 'Run length', k_motor_speed_pct: 'Motor speed', k_sms_alert_level: 'SMS alerts (master phone)',
      k_sms_alert_level_others: 'SMS alerts (others)', k_sms_day_cap: 'At most SMS a day', k_sys_name: 'Feeder name',
      k_cloud_sync_min: 'Calls to the portal', k_cloud_share_pos: 'Share location with the portal', k_pwr_mode: 'Operating mode',
      k_gnss_enabled: 'GPS', k_geo_enabled: 'Alert when moved', k_geo_radius_m: 'Radius for the alert',
      h_sched_dusk_offset_min: 'Negative = before dusk, positive = after dusk.', h_sched_run_ms: 'The spinner turns this many seconds.',
      h_cloud_sync_min: 'More often = fresher data, but more battery.', h_cloud_share_pos: 'Turning it off deletes the stored positions at once.',
      o_dusk: 'at dusk', o_fixed: 'at a time', o_lvl0: 'Off', o_lvl1: 'Basic', o_lvl2: 'Extended', o_lvl3: 'All',
      o_pwr0: 'Responsive', o_pwr1: 'Balanced', o_pwr2: 'Saving', o_min: 'every %M min', o_h: 'every %H h', o_day: 'once a day',
      u_min: 'min', u_s: 's', u_m: 'm',
      p_wait: 'waiting for the feeder', p_bad: 'refused by the feeder: %R',
      save_send: 'Send to the feeder', save_n: '(%N)', save_ok: 'Saved. The feeder takes the settings at its next contact.',
      save_err: 'Not saved. Please try again.', save_bad: 'This value is not allowed.', set_member: 'Settings are changed by the feeder’s owner.',
      set_note: 'Phone numbers, PIN, WiFi and calibration are changed on the feeder only.', set_old: 'Known after the first contact.',
      m_h: 'Where the feeders are', m_none: 'No feeder shares its location.', m_off: 'This feeder does not share its location.',
      m_on: 'Turn on location sharing', m_pending: 'Waiting for the feeder. The position comes after its next contact with a GPS fix.',
      m_fail: 'The map could not be loaded.', m_when: 'position %R',
      ago_now: 'just now', b_save: 'Save'
    }
  };
  var SECS = ['over', 'feeds', 'set', 'batt', 'map'], ACCT = ['pair', 'profile', 'data'];
  var ICON = {
    over: '<path d="M4 13a8 8 0 0 1 16 0"/><path d="M12 13l4-4"/><circle cx="12" cy="13" r="1.4"/><path d="M4 18h16"/>',
    feeds: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    set: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    batt: '<rect x="3" y="7" width="16" height="10" rx="2"/><path d="M21 10v4M6 10v4M9 10v4"/>',
    map: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    pair: '<path d="M12 5v14M5 12h14"/>', profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    data: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>', more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    warn: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>', ok: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.6 2.6L16 9.7"/>'
  };

  var lang = 'sl', api = null, signedOut = null, demo = false, active = false;
  var devs = [], listAt = 0, cache = {}, route = { dev: null, sec: 'pair' };
  var ranges = { feeds: 30, batt: 30 }, setTab = 'sched', edit = {}, editDev = null, feedSecs = 0, timer = null, leaflet = null;

  function t(k) { var d = T[lang] || T.en; return d[k] != null ? d[k] : T.en[k] != null ? T.en[k] : k; }
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function sv(tag, a) { var e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (var k in a) e.setAttribute(k, a[k]); return e; }
  function icon(name) {
    var s = sv('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.9', 'stroke-linecap': 'round',
                        'stroke-linejoin': 'round', 'aria-hidden': 'true' });
    s.innerHTML = ICON[name];                                   /* constants only */
    return s;
  }
  function num(v, d) { try { return new Intl.NumberFormat(LOC[lang], { maximumFractionDigits: d == null ? 0 : d, minimumFractionDigits: d || 0 }).format(v); } catch (e) { return String(v); } }
  function nowS() { return Math.floor(Date.now() / 1000); }
  function ago(s) {
    var d = nowS() - s, rtf;
    if (d < 60) return t('ago_now');
    try { rtf = new Intl.RelativeTimeFormat(LOC[lang], { numeric: 'auto' }); } catch (e) { rtf = null; }
    var u = d < 3600 ? ['minute', Math.round(d / 60)] : d < 86400 ? ['hour', Math.round(d / 3600)] : ['day', Math.round(d / 86400)];
    return rtf ? rtf.format(-u[1], u[0]) : u[1] + ' ' + u[0];
  }
  function when(s, withDay) {
    try {
      var o = { hour: '2-digit', minute: '2-digit' };
      if (withDay !== false) { o.day = 'numeric'; o.month = 'short'; }
      return new Date(s * 1000).toLocaleString(LOC[lang], o);
    } catch (e) { return new Date(s * 1000).toISOString().slice(0, 16).replace('T', ' '); }
  }
  function dayLabel(s) { try { return new Date(s * 1000).toLocaleDateString(LOC[lang], { day: 'numeric', month: 'short' }); } catch (e) { return ''; } }
  function devById(id) { for (var i = 0; i < devs.length; i++) if (devs[i].id === id) return devs[i]; return null; }
  function devName(d) { return (d && d.name) || (d && d.id) || ''; }
  function syncMin(det) { var m = det && det.state && det.state['cloud.sync_min']; return typeof m === 'number' && m >= 15 ? m : 30; }
  /* in contact: seen within 2.5 contact intervals */
  function contact(d, det) {
    if (!d.seen) return 'new';
    return nowS() - d.seen <= syncMin(det) * 60 * 2.5 + 300 ? 'ok' : 'late';
  }

  /* ---------- routing ---------- */
  function parse() {
    var m = /^#\/(HF-[0-9A-F]{6}|acct)\/([a-z]+)$/.exec(location.hash);
    if (m && m[1] === 'acct' && ACCT.indexOf(m[2]) >= 0) return { dev: null, sec: m[2] };
    if (m && SECS.indexOf(m[2]) >= 0 && devById(m[1])) return { dev: m[1], sec: m[2] };
    return devs.length ? { dev: devs[0].id, sec: 'over' } : { dev: null, sec: 'pair' };
  }
  function href(dev, sec) { return '#/' + (dev || 'acct') + '/' + sec; }
  function onHash() { if (active) render(); }

  /* ---------- data ---------- */
  function loadList() {
    return api('GET', '/api/devices').then(function (r) {
      if (r.status === 401) { signedOut(); return false; }
      if (r.status !== 200) return false;
      devs = r.body.devices || []; listAt = Date.now();
      return true;
    });
  }
  function daysFor(sec) { return sec === 'feeds' ? ranges.feeds : sec === 'batt' ? ranges.batt : 7; }
  function load(id, days) {
    return api('GET', '/api/device/' + id + '?days=' + days).then(function (r) {
      if (r.status === 401) { signedOut(); return null; }
      if (r.status !== 200) return null;
      cache[id + '|' + days] = r.body;
      return r.body;
    });
  }
  /* any cached detail of this feeder: settings and commands are the same in each */
  function anyDet(id) { for (var k in cache) if (k.indexOf(id + '|') === 0) return cache[k]; return null; }
  function patchAll(id, f) { for (var k in cache) if (k.indexOf(id + '|') === 0) f(cache[k]); }

  /* ---------- the frame: sidebar, phone bar, tabs, header ---------- */
  function navLink(hrefTo, label, ico, cls, current) {
    var a = el('a', cls || '');
    a.href = hrefTo;
    if (ico) a.appendChild(icon(ico));
    a.appendChild(el('span', '', label));
    if (current) a.setAttribute('aria-current', 'page');
    return a;
  }
  function drawNav() {
    var box = $('navDevs');
    box.textContent = '';
    devs.forEach(function (d) {
      var det = anyDet(d.id), on = route.dev === d.id;
      var a = el('a', 'dev');
      a.href = href(d.id, 'over');
      var dot = el('span', 'dot ' + ({ ok: 'ok', late: 'warn', 'new': '' })[contact(d, det)]);
      a.appendChild(dot);
      a.appendChild(el('span', '', devName(d)));
      box.appendChild(a);      /* its sub-link carries aria-current, never the feeder's own line too */
      if (on) SECS.forEach(function (s) { box.appendChild(navLink(href(d.id, s), t('s_' + s), s, 'sub', route.sec === s)); });
    });
    ACCT.forEach(function (s) {
      var a = $('nv_' + s);
      if (a) { if (!route.dev && route.sec === s) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
    });
  }
  function drawTabs() {
    var bar = $('tabbar'), dev = route.dev || (devs[0] && devs[0].id);
    bar.textContent = '';
    bar.hidden = !dev;
    if (!dev) return;
    ['over', 'feeds', 'set'].forEach(function (s) {
      var a = el('a');
      a.href = href(dev, s);
      a.appendChild(icon(s));
      a.appendChild(el('span', '', t('s_' + s)));
      if (route.dev === dev && route.sec === s) a.setAttribute('aria-current', 'page');
      bar.appendChild(a);
    });
    var more = el('button');
    more.type = 'button';
    more.appendChild(icon('more'));
    more.appendChild(el('span', '', t('nv_more')));
    if (!route.dev || route.sec === 'batt' || route.sec === 'map') more.setAttribute('aria-current', 'page');
    more.addEventListener('click', function () { $('app').classList.toggle('menu'); });
    bar.appendChild(more);
  }
  function head(title, sub, chip) {
    $('pTitle').textContent = title;
    $('pSub').textContent = sub || '';
    $('mTitle').textContent = title;
    var c = $('pChip');
    c.hidden = !chip;
    if (chip) { c.className = 'chip ' + chip[1]; c.textContent = chip[0]; }
    $('pRefresh').hidden = !route.dev;
    $('pTitle').parentNode.classList.toggle('bare', !sub && !chip && !route.dev);   /* a phone hides a header with only the title */
  }

  function render() {
    route = parse();
    $('app').classList.remove('menu');
    drawNav(); drawTabs();
    var acct = !route.dev;
    document.querySelectorAll('#pbody > [data-sec]').forEach(function (s) {
      s.hidden = acct ? s.getAttribute('data-sec') !== route.sec : s.getAttribute('data-sec') !== 'dev';
    });
    $('pbody').scrollTop = 0;
    if (acct) { head(t('h_' + route.sec)); return; }
    var d = devById(route.dev), days = daysFor(route.sec), key = route.dev + '|' + days, det = cache[key];
    devHead(d, det || anyDet(d.id));
    if (det) drawDev(d, det);
    else { var p = $('devPane'); p.textContent = ''; p.appendChild(el('p', 'empty', t('load'))); }
    var want = route.dev, sec = route.sec;
    load(route.dev, days).then(function (fresh) {
      if (!active || route.dev !== want || route.sec !== sec) return;
      if (!fresh) { if (!det) failed(); return; }
      devHead(d, fresh);
      if (!(sec === 'set' && dirty(fresh))) drawDev(d, fresh);
    });
  }
  function devHead(d, det) {
    var c = contact(d, det), bits = [d.id];
    if (d.fw) bits.push(t('fw').replace('%V', d.fw));
    bits.push(d.seen ? t('seen').replace('%R', ago(d.seen)) : t('never'));
    if (d.role !== 'owner') bits.push(t('member'));
    head(devName(d) + (route.sec === 'over' ? '' : ' · ' + t('s_' + route.sec)), bits.join(' · '),
         [t('st_' + c), c === 'ok' ? 'ok' : c === 'late' ? 'warn' : '']);
  }
  function failed() {
    var p = $('devPane'), b = el('button', 'btn ghost sm', t('retry'));
    p.textContent = '';
    p.appendChild(el('p', 'empty', t('err')));
    b.type = 'button';
    b.addEventListener('click', render);
    p.appendChild(b);
  }
  function drawDev(d, det) {
    var p = $('devPane');
    p.textContent = '';
    ({ over: drawOver, feeds: drawFeeds, set: drawSet, batt: drawBatt, map: drawMap })[route.sec](p, d, det);
  }
  function redraw() { if (!active || !route.dev) return; var det = cache[route.dev + '|' + daysFor(route.sec)]; if (det) drawDev(devById(route.dev), det); }

  /* ---------- Pregled ---------- */
  function alertBox(kind, text) {
    var a = el('div', 'alert ' + kind);
    a.appendChild(icon(kind === 'ok' ? 'ok' : 'warn'));
    a.appendChild(el('span', '', text));
    return a;
  }
  function tile(k, v, unit, sub, pct) {
    var b = el('div', 'tile'), vv = el('div', 'v', v);
    b.appendChild(el('div', 'k', k));
    if (unit) vv.appendChild(el('small', '', unit));
    b.appendChild(vv);
    if (sub) b.appendChild(el('div', 's', sub));
    if (pct != null) { var m = el('div', 'meter'), i = el('i'); i.style.width = Math.max(0, Math.min(100, pct)) + '%'; m.appendChild(i); b.appendChild(m); }
    return b;
  }
  function lastOf(det, k) { for (var i = det.log.length - 1; i >= 0; i--) if (det.log[i].k === k) return det.log[i]; return null; }
  function feedSecsOf(e) { return typeof e.d.fs === 'number' ? e.d.fs : typeof e.d.ms === 'number' ? e.d.ms / 1000 : 0; }
  function drawOver(p, d, det) {
    var s = det.state || {}, al = el('div', 'alerts'), v = function (k) { return typeof s[k] === 'number' ? s[k] : null; };
    if (!d.seen) al.appendChild(alertBox('warn', d.fw && !/^3\.(?:[1-9]|\d\d)|^[4-9]\./.test(d.fw) ? t('a_old') : t('a_new')));
    else {
      if (s['calib.motor_stuck']) al.appendChild(alertBox('bad', t('a_jam')));
      if (s['feed.empty_lock']) al.appendChild(alertBox('bad', t('a_empty')));
      if (v('calib.short_want_mv')) al.appendChild(alertBox('warn', t('a_short').replace('%W', num(v('calib.short_want_mv') / 1000, 1))
                                                                          .replace('%G', num((v('calib.short_got_mv') || 0) / 1000, 1))));
      if (v('batt.pct') !== null && v('batt.pct') < 20) al.appendChild(alertBox('warn', t('a_batt').replace('%P', num(v('batt.pct')))));
      if (contact(d, det) === 'late') al.appendChild(alertBox('warn', t('a_late').replace('%R', ago(d.seen))));
      if (!al.childNodes.length) al.appendChild(alertBox('ok', t('a_good')));
    }
    p.appendChild(al);
    if (d.seen) {
      var tl = el('div', 'tiles2'), last = lastOf(det, 'feed'), next = t('none');
      if (s['sched.enabled'] === false) next = t('next_off');
      else if (v('next.at')) next = when(v('next.at'));
      else if (s['sched.mode'] === 'dusk') next = t('next_dusk').replace('%O', (v('sched.dusk_offset_min') > 0 ? '+' : '') + num(v('sched.dusk_offset_min') || 0) + ' min');
      else if (typeof s['sched.time_local'] === 'string') next = t('next_fixed').replace('%T', s['sched.time_local']);
      tl.appendChild(tile(t('t_feed'), v('feed.pct') !== null ? num(v('feed.pct')) : t('none'), v('feed.pct') !== null ? '%' : '', '', v('feed.pct')));
      tl.appendChild(tile(t('t_batt'), v('batt.pct') !== null ? num(v('batt.pct')) : t('none'), v('batt.pct') !== null ? '%' : '',
                          v('batt.v') !== null ? t('b_v').replace('%V', num(v('batt.v'), 2)) : '', v('batt.pct')));
      tl.appendChild(tile(t('t_sig'), v('sig.pct') !== null ? num(v('sig.pct')) : t('none'), v('sig.pct') !== null ? '%' : '',
                          typeof s['sig.op'] === 'string' ? s['sig.op'] : '', v('sig.pct')));
      tl.appendChild(tile(t('t_next'), next, '', ''));
      tl.appendChild(tile(t('t_last'), last ? when(last.t) : t('none'), '', last ? num(feedSecsOf(last), 1) + ' s · ' + t('w_' + (last.d.why || 'sched')) : ''));
      tl.lastChild.querySelector('.v').style.fontSize = '22px';
      tl.childNodes[3].querySelector('.v').style.fontSize = '22px';
      p.appendChild(tl);
    }
    /* commands */
    var c = el('div', 'card');
    c.appendChild(el('h2', '', t('act_h')));
    if (d.role === 'owner') {
      var acts = el('div', 'acts'), step = el('div', 'step'), minus = el('button', '', '−'), plus = el('button', '', '+');
      if (!feedSecs) feedSecs = Math.min(20, Math.max(1, Math.round((v('sched.run_ms') || 3000) / 1000)));
      var shown = el('span', '', feedSecs + ' s');
      [minus, plus].forEach(function (b, i) {
        b.type = 'button';
        b.setAttribute('aria-label', i ? '+1 s' : '-1 s');
        b.addEventListener('click', function () { feedSecs = Math.min(20, Math.max(1, feedSecs + (i ? 1 : -1))); shown.textContent = feedSecs + ' s'; });
      });
      step.appendChild(minus); step.appendChild(shown); step.appendChild(plus);
      var feed = el('button', 'btn sm', t('act_feed'));
      feed.type = 'button';
      feed.addEventListener('click', function () { cmd(d, 'feed.now', { s: feedSecs }, feed); });
      acts.appendChild(step); acts.appendChild(feed);
      var sync = el('button', 'btn ghost sm', t('act_sync'));
      sync.type = 'button';
      sync.addEventListener('click', function () { cmd(d, 'sync', {}, sync); });
      acts.appendChild(sync);
      if (s['gnss.enabled'] !== false) {
        var fix = el('button', 'btn ghost sm', t('act_fix'));
        fix.type = 'button';
        fix.addEventListener('click', function () { cmd(d, 'gnss.fix', {}, fix); });
        acts.appendChild(fix);
      }
      c.appendChild(acts);
      c.appendChild(el('p', 'small', t('act_note').replace('%M', syncMin(det))));
    } else c.appendChild(el('p', 'small', t('act_member')));
    var msg = el('p', 'msg');
    msg.id = 'cmdMsg';
    msg.setAttribute('role', 'status');
    c.appendChild(msg);
    c.appendChild(cmdRows(d, det));
    p.appendChild(c);
    /* events */
    var e = el('div', 'card'), ul = el('ul', 'rows'), evs = det.log.slice(-6).reverse();
    e.appendChild(el('h2', '', t('ev_h')));
    evs.forEach(function (x) {
      var li = el('li');
      li.appendChild(el('span', 'when', when(x.t)));
      li.appendChild(el('span', 'grow', t('e_' + x.k) !== 'e_' + x.k ? t('e_' + x.k) : x.k));
      if (x.k === 'feed') li.appendChild(endChip(x));
      ul.appendChild(li);
    });
    e.appendChild(evs.length ? ul : el('p', 'small', t('ev_none')));
    p.appendChild(e);
  }
  function endChip(x) {
    var end = x.d.end || 'ok', k = { ok: 'ok', jam: 'bad', batt: 'warn', cut: 'warn' }[end] || '';
    return el('span', 'chip ' + k, (num(feedSecsOf(x), 1) + ' s · ') + (t('x_' + end) !== 'x_' + end ? t('x_' + end) : end));
  }
  function cmdName(c) {
    if (c.c === 'feed.now') return c.a && c.a.s ? t('c_feed').replace('%S', c.a.s) : t('c_feednow');
    return t({ 'feed.stop': 'c_stop', 'gnss.fix': 'c_fix', sync: 'c_sync' }[c.c] || c.c);
  }
  function cmdRows(d, det) {
    var ul = el('ul', 'rows');
    (det.cmds || []).slice(0, 5).forEach(function (c) {
      var li = el('li'), k = { ok: 'ok', fail: 'bad', expired: 'warn', wait: 'warn', sent: 'warn' }[c.status] || '';
      li.appendChild(el('span', 'when', when(c.created)));
      li.appendChild(el('span', 'grow', cmdName(c)));
      li.appendChild(el('span', 'chip ' + k, t('cs_' + c.status)));
      if (d.role === 'owner' && (c.status === 'wait' || c.status === 'sent')) {
        var b = el('button', 'btn ghost sm', t('b_cancel'));
        b.type = 'button';
        b.addEventListener('click', function () {
          b.disabled = true;
          api('POST', '/api/device/' + d.id + '/cancel', { id: c.id }).then(function (r) {
            if (r.status === 200) { patchAll(d.id, function (x) { x.cmds = r.body.cmds; }); redraw(); } else b.disabled = false;
          });
        });
        li.appendChild(b);
      }
      ul.appendChild(li);
    });
    return ul;
  }
  function cmd(d, c, a, btn) {
    btn.disabled = true;
    api('POST', '/api/device/' + d.id + '/cmd', { c: c, a: a }).then(function (r) {
      btn.disabled = false;
      var m = $('cmdMsg');
      if (r.status === 401) return signedOut();
      if (r.status === 200) {
        patchAll(d.id, function (x) { x.cmds = r.body.cmds; });
        redraw();
        m = $('cmdMsg');
        if (m) { m.textContent = t('sent_ok'); m.className = 'msg ok'; }
        return;
      }
      if (m) { m.textContent = r.body.error === 'queue' ? t('q_full') : t('save_err'); m.className = 'msg err'; }
    });
  }

  /* ---------- charts: one series, inline SVG, hover/touch tooltip ---------- */
  /* the y axis has 4 steps; a step is 1, 2, 2.5 or 5 x 10^n so every label is a round number */
  function niceStep(v) {
    if (!(v > 0)) return 0.25;
    var p = Math.pow(10, Math.floor(Math.log10(v))), n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  }
  function decOf(step) {
    for (var d = 0; d < 4; d++) { var m = step * Math.pow(10, d); if (Math.abs(m - Math.round(m)) < 1e-6) return d; }
    return 3;
  }
  /* o: {title, sub, kind: 'bar'|'line', pts: [{x: unix s, y, tip}], x0, x1, yMax, fmtY, step (bar width in s), gap (s: break the line)} */
  function chart(host, o) {
    var box = el('div', 'chart');
    box.appendChild(el('h2', '', o.title));
    if (o.sub) box.appendChild(el('p', 'small', o.sub));
    host.appendChild(box);
    if (!o.pts.length) { box.appendChild(el('p', 'empty', o.empty)); return; }
    var W = Math.max(280, box.clientWidth - 28), H = 220, L = 46, R = 12, TP = 12, B = 26;
    var pw = W - L - R, ph = H - TP - B, ystep = o.yMax ? o.yMax / 4 : niceStep(Math.max.apply(null, o.pts.map(function (q) { return q.y || 0; })) / 4);
    var ymax = ystep * 4, ydec = decOf(ystep);
    var X = function (x) { return L + (x - o.x0) / (o.x1 - o.x0) * pw; }, Y = function (y) { return TP + ph - y / ymax * ph; };
    var s = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': o.title }), g = sv('g', { 'class': 'grid' }), ax = sv('g', { 'class': 'axis' });
    s.style.height = H + 'px';
    for (var i = 0; i <= 4; i++) {
      var yv = ymax * i / 4, yy = Y(yv);
      g.appendChild(sv('line', { x1: L, x2: W - R, y1: yy, y2: yy }));
      var tx = sv('text', { x: L - 8, y: yy + 4, 'text-anchor': 'end' });
      tx.textContent = o.fmtY(yv, ydec);
      ax.appendChild(tx);
    }
    var ticks = Math.max(2, Math.min(6, Math.floor(pw / 110)));
    for (var j = 0; j <= ticks; j++) {
      var xv = o.x0 + (o.x1 - o.x0) * j / ticks, lx = sv('text', { x: X(xv), y: H - 6, 'text-anchor': j === 0 ? 'start' : j === ticks ? 'end' : 'middle' });
      lx.textContent = dayLabel(xv);
      ax.appendChild(lx);
    }
    s.appendChild(g); s.appendChild(ax);
    var marks = [];
    if (o.kind === 'bar') {
      var bw = Math.max(2, pw * o.step / (o.x1 - o.x0) - 2);     /* 2 px surface gap between bars */
      o.pts.forEach(function (q) {
        var x = X(q.x) + 1, h = Math.max(0, Y(0) - Y(q.y || 0)), r = Math.min(4, bw / 2, h);
        if (h <= 0) { marks.push(null); return; }
        var y0 = Y(0), yt = y0 - h;
        var path = sv('path', { 'class': 'bar', d: 'M' + x + ',' + y0 + 'V' + (yt + r) + 'Q' + x + ',' + yt + ' ' + (x + r) + ',' + yt +
                                                  'H' + (x + bw - r) + 'Q' + (x + bw) + ',' + yt + ' ' + (x + bw) + ',' + (yt + r) + 'V' + y0 + 'Z' });
        s.appendChild(path);
        marks.push(path);
      });
    } else {
      var dl = '', da = '', prev = null, start = null;
      o.pts.forEach(function (q) {
        if (q.y == null) return;
        var x = X(q.x), y = Y(q.y), brk = !prev || q.x - prev.x > o.gap;
        if (brk) { if (start !== null) da += 'L' + X(prev.x) + ',' + Y(0) + 'Z'; dl += 'M' + x + ',' + y; da += 'M' + x + ',' + Y(0) + 'L' + x + ',' + y; start = q; }
        else { dl += 'L' + x + ',' + y; da += 'L' + x + ',' + y; }
        prev = q;
      });
      if (prev) da += 'L' + X(prev.x) + ',' + Y(0) + 'Z';
      s.appendChild(sv('path', { 'class': 'area', d: da }));
      s.appendChild(sv('path', { 'class': 'line', d: dl }));
    }
    var cross = sv('line', { 'class': 'cross', y1: TP, y2: TP + ph, visibility: 'hidden' }), dot = sv('circle', { 'class': 'mark', r: 5, visibility: 'hidden' });
    s.appendChild(cross); s.appendChild(dot);
    var hit = sv('rect', { x: L, y: TP, width: pw, height: ph, fill: 'transparent' });
    s.appendChild(hit);
    box.appendChild(s);
    var tip = el('div', 'tip');
    tip.hidden = true;
    box.appendChild(tip);
    var hot = null;
    function at(ev) {
      var rc = s.getBoundingClientRect(), cx = ((ev.touches ? ev.touches[0].clientX : ev.clientX) - rc.left) * W / rc.width;
      var xv = o.x0 + (cx - L) / pw * (o.x1 - o.x0), best = null, bd = Infinity;
      o.pts.forEach(function (q, k) {
        if (q.y == null) return;
        var dd = Math.abs((o.kind === 'bar' ? q.x + o.step / 2 : q.x) - xv);
        if (dd < bd) { bd = dd; best = k; }
      });
      if (best === null) return;
      var q = o.pts[best], px = o.kind === 'bar' ? X(q.x + o.step / 2) : X(q.x), py = Y(q.y);
      if (hot) hot.setAttribute('class', 'bar');
      hot = o.kind === 'bar' ? marks[best] : null;
      if (hot) hot.setAttribute('class', 'bar hot');
      cross.setAttribute('x1', px); cross.setAttribute('x2', px); cross.setAttribute('visibility', o.kind === 'line' ? 'visible' : 'hidden');
      dot.setAttribute('cx', px); dot.setAttribute('cy', py); dot.setAttribute('visibility', o.kind === 'line' ? 'visible' : 'hidden');
      tip.textContent = '';
      tip.appendChild(el('b', '', q.tipX));
      tip.appendChild(document.createTextNode(q.tip));
      tip.style.left = (14 + px * rc.width / W) + 'px';
      tip.style.top = (box.querySelector('svg').offsetTop + py * rc.height / H) + 'px';
      tip.hidden = false;
    }
    function off() { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); dot.setAttribute('visibility', 'hidden'); if (hot) hot.setAttribute('class', 'bar'); hot = null; }
    hit.addEventListener('mousemove', at); hit.addEventListener('touchstart', at, { passive: true }); hit.addEventListener('touchmove', at, { passive: true });
    hit.addEventListener('mouseleave', off);
  }
  function rangeSeg(host, which) {
    var seg = el('div', 'seg');
    seg.setAttribute('role', 'group');
    [7, 30, 90].forEach(function (n) {
      var b = el('button', '', t('d' + n));
      b.type = 'button';
      b.setAttribute('aria-pressed', String(ranges[which] === n));
      b.addEventListener('click', function () { ranges[which] = n; render(); });
      seg.appendChild(b);
    });
    host.appendChild(seg);
  }

  /* ---------- Hranjenja ---------- */
  function drawFeeds(p, d, det) {
    rangeSeg(p, 'feeds');
    var g10 = d.prefs && typeof d.prefs.g_per_10s === 'number' ? d.prefs.g_per_10s : (det.prefs && det.prefs.g_per_10s) || null;
    var days = det.days, feeds = det.log.filter(function (x) { return x.k === 'feed'; });
    var start0 = new Date(); start0.setHours(0, 0, 0, 0);
    var first = Math.floor(start0.getTime() / 1000) - (days - 1) * 86400, buckets = [];
    for (var i = 0; i < days; i++) {
      var ds = new Date((first + i * 86400 + 43200) * 1000); ds.setHours(0, 0, 0, 0);
      buckets.push({ x: Math.floor(ds.getTime() / 1000), y: 0, n: 0 });
    }
    var total = 0;
    feeds.forEach(function (x) {
      var k = Math.floor((x.t - first) / 86400);
      if (k < 0 || k >= days) return;
      var fs = feedSecsOf(x);
      buckets[k].y += g10 ? fs * g10 / 10 / 1000 : fs;
      buckets[k].n++;
      total += fs;
    });
    buckets.forEach(function (b) {
      b.tipX = dayLabel(b.x);
      b.tip = (g10 ? num(b.y, 2) + ' kg' : num(b.y, 1) + ' s') + ' · ' + b.n + '×';
    });
    var amount = g10 ? num(total * g10 / 10 / 1000, 1) + ' kg' : t('f_sum_s').replace('%S', num(total, 0));
    chart(p, { title: g10 ? t('f_chart') : t('f_chart_s'), sub: t('f_sum').replace('%N', feeds.length).replace('%A', amount), kind: 'bar',
               pts: feeds.length ? buckets : [], x0: first, x1: first + days * 86400, step: 86400, empty: t('f_none'),
               fmtY: function (y, dc) { return num(y, dc); } });
    /* hopper level */
    var lv = det.samples.filter(function (r) { return r[3] != null; }).map(function (r) {
      return { x: r[0], y: r[3], tipX: when(r[0]), tip: num(r[3]) + ' %' };
    });
    chart(p, { title: t('f_level'), kind: 'line', pts: lv, x0: nowS() - days * 86400, x1: nowS(), yMax: 100, gap: gapFor(days), empty: t('b_none'),
               fmtY: function (y) { return num(y) + ' %'; } });
    /* grams in 10 s */
    var c = el('div', 'card'), row = el('div', 'acts'), inp = el('input'), sb = el('button', 'btn ghost sm', t('b_save')), msg = el('p', 'msg');
    var lab = el('label', '', t('f_g10'));
    lab.htmlFor = 'g10';
    inp.id = 'g10'; inp.type = 'number'; inp.min = '1'; inp.max = '5000'; inp.step = '1'; inp.inputMode = 'decimal';
    inp.style.maxWidth = '160px';
    inp.value = g10 || '';
    sb.type = 'button';
    sb.addEventListener('click', function () {
      var v = inp.value === '' ? null : Number(inp.value);
      if (v !== null && !(v > 0 && v <= 5000)) { msg.textContent = t('save_bad'); msg.className = 'msg err'; return; }
      sb.disabled = true;
      api('POST', '/api/device/' + d.id + '/prefs', { g_per_10s: v }).then(function (r) {
        sb.disabled = false;
        if (r.status === 200) { d.prefs = r.body.prefs; patchAll(d.id, function (x) { x.prefs = r.body.prefs; }); redraw(); return; }
        msg.textContent = t('save_err'); msg.className = 'msg err';
      });
    });
    c.appendChild(lab);
    row.appendChild(inp); row.appendChild(el('span', 'small', 'g')); row.appendChild(sb);
    c.appendChild(row);
    c.appendChild(el('p', 'small', t('f_g10_h')));
    c.appendChild(msg);
    /* the list (the chart's table view) */
    var l = el('div', 'card'), ul = el('ul', 'rows');
    l.appendChild(el('h2', '', t('f_list')));
    feeds.slice(-30).reverse().forEach(function (x) {
      var li = el('li');
      li.appendChild(el('span', 'when', when(x.t)));
      li.appendChild(el('span', 'grow', t('w_' + (x.d.why || 'sched')) + (g10 ? ' · ' + num(feedSecsOf(x) * g10 / 10) + ' g' : '')));
      li.appendChild(endChip(x));
      ul.appendChild(li);
    });
    l.appendChild(feeds.length ? ul : el('p', 'small', t('f_none')));
    p.appendChild(l);
    p.appendChild(c);
  }
  function gapFor(days) { return days <= 7 ? 3 * 3600 : days <= 31 ? 6 * 3600 : days <= 120 ? 18 * 3600 : 3 * 86400; }

  /* ---------- Baterija ---------- */
  function drawBatt(p, d, det) {
    rangeSeg(p, 'batt');
    var pts = det.samples.filter(function (r) { return r[1] != null; }).map(function (r) {
      return { x: r[0], y: r[1], tipX: when(r[0]), tip: num(r[1]) + ' %' + (r[2] ? ' · ' + num(r[2] / 1000, 2) + ' V' : '') };
    });
    var sub = '';
    if (pts.length) {
      var minP = Math.min.apply(null, pts.map(function (q) { return q.y; }));
      sub = t('b_now').replace('%P', num(pts[pts.length - 1].y)) + ' · ' + t('b_min').replace('%P', num(minP));
    }
    chart(p, { title: t('b_h'), sub: sub, kind: 'line', pts: pts, x0: nowS() - det.days * 86400, x1: nowS(), yMax: 100, gap: gapFor(det.days),
               empty: t('b_none'), fmtY: function (y) { return num(y) + ' %'; } });
    p.appendChild(el('p', 'small', t('b_note')));
  }

  /* ---------- Nastavitve ---------- */
  var LV = [[0, 'o_lvl0'], [1, 'o_lvl1'], [2, 'o_lvl2'], [3, 'o_lvl3']];
  var SET = {
    sched: [['sched.enabled', 'sw'], ['sched.mode', 'sel', [['dusk', 'o_dusk'], ['fixed', 'o_fixed']]],
            ['sched.time_local', 'time', null, function (v) { return v('sched.mode') === 'fixed'; }],
            ['sched.dusk_offset_min', 'num', { min: -360, max: 360, step: 5, unit: 'u_min' }, function (v) { return v('sched.mode') !== 'fixed'; }],
            ['sched.run_ms', 'secs', { min: 1, max: 20 }]],
    motor: [['motor.speed_pct', 'range', { min: 0, max: 100, step: 5 }], ['sms.alert_level', 'sel', LV], ['sms.alert_level_others', 'sel', LV],
            ['sms.day_cap', 'num', { min: 5, max: 50, step: 5 }]],
    dev: [['sys.name', 'text', { max: 32 }],
          ['cloud.sync_min', 'sel', [[15, 'm'], [30, 'm'], [60, 'h'], [120, 'h'], [240, 'h'], [720, 'h'], [1440, 'd']]],
          ['cloud.share_pos', 'sw'], ['pwr.mode', 'sel', [[0, 'o_pwr0'], [1, 'o_pwr1'], [2, 'o_pwr2']]],
          ['gnss.enabled', 'sw'], ['geo.enabled', 'sw'],
          ['geo.radius_m', 'num', { min: 10, max: 2000, step: 10, unit: 'u_m' }, function (v) { return v('geo.enabled') === true; }]]
  };
  function lbl(k) { return t('k_' + k.replace(/\./g, '_')); }
  function cfgVal(det, k) {
    var c = det.cfg || {}, s = det.state || {};
    if (c.pending && c.pending.indexOf(k) >= 0) return c.want[k];
    if (Object.prototype.hasOwnProperty.call(s, k)) return s[k];
    return c.want ? c.want[k] : undefined;
  }
  function dirty(det) { return editDev === det.id && Object.keys(edit).some(function (k) { return edit[k] !== cfgVal(det, k); }); }
  function okVal(f, v) {
    var o = f[2] || {};
    if (f[1] === 'num' || f[1] === 'range') return typeof v === 'number' && isFinite(v) && v >= o.min && v <= o.max && Math.round(v) === v &&
                                                   ((v - o.min) % (f[0] === 'sms.day_cap' ? 5 : 1) === 0);
    if (f[1] === 'secs') return typeof v === 'number' && v >= 1000 && v <= 20000 && v % 1000 === 0;
    if (f[1] === 'time') return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
    if (f[1] === 'text') return typeof v === 'string' && v === v.trim() && new TextEncoder().encode(v).length <= 32 && !/[\u0000-\u001f\u007f]/.test(v);
    return true;
  }
  function drawSet(p, d, det) {
    if (editDev !== d.id) { edit = {}; editDev = d.id; }
    var owner = d.role === 'owner', seg = el('div', 'seg');
    ['sched', 'motor', 'dev'].forEach(function (g) {
      var b = el('button', '', t('sg_' + g));
      b.type = 'button';
      b.setAttribute('aria-pressed', String(setTab === g));
      b.addEventListener('click', function () { setTab = g; drawDev(d, det); });
      seg.appendChild(b);
    });
    p.appendChild(seg);
    if (!owner) p.appendChild(alertBox('warn', t('set_member')));
    var card = el('div', 'card'), grid = el('div', 'fgrid'), shows = [], cfg = det.cfg || { pending: [], want: {} };
    var cur = function (k) { return Object.prototype.hasOwnProperty.call(edit, k) ? edit[k] : cfgVal(det, k); };
    var bar = el('div', 'savebar'), save = el('button', 'btn', ''), msg = el('p', 'msg');
    msg.setAttribute('role', 'status');
    function refresh() {
      shows.forEach(function (x) { x[0].hidden = !x[1](cur); });
      var n = Object.keys(edit).filter(function (k) { return edit[k] !== cfgVal(det, k); }).length;
      save.disabled = !owner || !n;
      bar.classList.toggle('idle', !n);       /* floats over the fields only while there is something to send */
      save.textContent = t('save_send') + (n ? ' ' + t('save_n').replace('%N', n) : '');
    }
    function set(k, v) { edit[k] = v; msg.textContent = ''; refresh(); }
    SET[setTab].forEach(function (f) {
      var k = f[0], box = el('div', 'fld'), id = 'f_' + k.replace(/\./g, '_'), v = cur(k), ctl;
      if (f[1] === 'sw') {
        var lab = el('label', 'sw');
        ctl = el('input'); ctl.type = 'checkbox'; ctl.checked = v === true;
        ctl.addEventListener('change', function () { set(k, ctl.checked); });
        lab.appendChild(ctl); lab.appendChild(el('span', '', lbl(k)));
        box.appendChild(lab);
      } else {
        var l2 = el('label', '', lbl(k));
        l2.htmlFor = id;
        box.appendChild(l2);
        if (f[1] === 'sel') {
          ctl = el('select');
          f[2].forEach(function (o) {
            var op = el('option', '', o[1] === 'm' ? t('o_min').replace('%M', o[0]) : o[1] === 'h' ? t('o_h').replace('%H', o[0] / 60) :
                                       o[1] === 'd' ? t('o_day') : t(o[1]));
            op.value = String(o[0]);
            ctl.appendChild(op);
          });
          ctl.value = v == null ? '' : String(v);
          ctl.addEventListener('change', function () { set(k, typeof f[2][0][0] === 'number' ? Number(ctl.value) : ctl.value); });
        } else if (f[1] === 'range') {
          var row = el('div', 'acts'), out = el('b', '', v == null ? '' : v + ' %');
          ctl = el('input'); ctl.type = 'range'; ctl.min = f[2].min; ctl.max = f[2].max; ctl.step = f[2].step;
          ctl.value = v == null ? 50 : v;
          ctl.style.flex = '1';
          ctl.addEventListener('input', function () { out.textContent = ctl.value + ' %'; set(k, Number(ctl.value)); });
          row.appendChild(ctl); row.appendChild(out);
          box.appendChild(row);
        } else {
          ctl = el('input');
          if (f[1] === 'text') { ctl.type = 'text'; ctl.maxLength = 64; ctl.value = v == null ? '' : v; }
          else if (f[1] === 'time') { ctl.type = 'time'; ctl.value = v == null ? '' : v; }
          else { ctl.type = 'number'; ctl.min = f[2].min; ctl.max = f[2].max; ctl.step = f[2].step || 1; ctl.inputMode = 'numeric';
                 ctl.value = v == null ? '' : f[1] === 'secs' ? v / 1000 : v; }
          ctl.addEventListener('input', function () {
            var x = f[1] === 'text' ? ctl.value.trim() : f[1] === 'time' ? ctl.value : f[1] === 'secs' ? Number(ctl.value) * 1000 : Number(ctl.value);
            ctl.classList.toggle('bad', !okVal(f, x));
            set(k, x);
          });
        }
        if (f[1] !== 'range') box.appendChild(ctl);
        var unit = f[1] === 'secs' ? t('u_s') : f[2] && f[2].unit ? t(f[2].unit) : '';
        if (unit) box.appendChild(el('div', 'hint', unit + ' · ' + f[2].min + '–' + f[2].max));
      }
      ctl.id = id;
      ctl.disabled = !owner;
      var hk = 'h_' + k.replace(/\./g, '_');
      if (t(hk) !== hk) box.appendChild(el('div', 'hint', t(hk)));
      if (v === undefined) box.appendChild(el('div', 'hint', t('set_old')));
      if (cfg.pending && cfg.pending.indexOf(k) >= 0) { var w = el('div', 'st'); w.appendChild(el('span', 'chip warn', t('p_wait'))); box.appendChild(w); }
      else if (cfg.ack && cfg.ack.bad && cfg.ack.bad[k]) { var bd = el('div', 'st'); bd.appendChild(el('span', 'chip bad', t('p_bad').replace('%R', cfg.ack.bad[k]))); box.appendChild(bd); }
      if (f[3]) shows.push([box, f[3]]);
      grid.appendChild(box);
    });
    card.appendChild(grid);
    p.appendChild(card);
    p.appendChild(el('p', 'small', t('set_note')));
    save.type = 'button';
    save.addEventListener('click', function () {
      var send = {}, bad = null;
      SET.sched.concat(SET.motor, SET.dev).forEach(function (f) {
        if (Object.prototype.hasOwnProperty.call(edit, f[0]) && edit[f[0]] !== cfgVal(det, f[0])) {
          if (!okVal(f, edit[f[0]])) bad = bad || f[0];
          send[f[0]] = edit[f[0]];
        }
      });
      if (bad) { msg.textContent = lbl(bad) + ': ' + t('save_bad'); msg.className = 'msg err'; return; }
      save.disabled = true;
      api('POST', '/api/device/' + d.id + '/cfg', { set: send }).then(function (r) {
        if (r.status === 401) return signedOut();
        if (r.status === 200) {
          patchAll(d.id, function (x) { x.cfg = r.body.cfg; });
          edit = {};
          if (send['sys.name'] !== undefined) { d.name = send['sys.name']; }
          drawDev(d, det); drawNav();
          var m = $('devPane').querySelector('.savebar .msg');
          if (m) { m.textContent = t('save_ok'); m.className = 'msg ok'; }
          return;
        }
        refresh();
        msg.textContent = r.status === 400 && r.body.key ? lbl(r.body.key) + ': ' + t('save_bad') : t('save_err');
        msg.className = 'msg err';
      });
    });
    bar.appendChild(save); bar.appendChild(msg);
    p.appendChild(bar);
    refresh();
  }

  /* ---------- Lokacija (Leaflet + OpenStreetMap, loaded on first use) ---------- */
  function loadLeaflet() {
    if (leaflet) return leaflet;
    leaflet = new Promise(function (ok, no) {
      var c = document.createElement('link');
      c.rel = 'stylesheet'; c.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      c.integrity = 'sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY='; c.crossOrigin = '';
      document.head.appendChild(c);
      var s = document.createElement('script');
      s.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
      s.integrity = 'sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo='; s.crossOrigin = '';
      s.onload = function () { ok(window.L); };
      s.onerror = function () { leaflet = null; no(); };
      document.head.appendChild(s);
    });
    return leaflet;
  }
  function drawMap(p, d, det) {
    var mine = d.pos, shared = devs.filter(function (x) { return x.pos; });
    if (!mine) {
      var pend = det.cfg && det.cfg.pending && det.cfg.pending.indexOf('cloud.share_pos') >= 0;
      var a = el('div', 'card');
      a.appendChild(el('p', '', pend ? t('m_pending') : t('m_off')));
      if (!pend && d.role === 'owner') {
        var on = el('button', 'btn sm', t('m_on'));
        on.type = 'button';
        on.addEventListener('click', function () {
          on.disabled = true;
          api('POST', '/api/device/' + d.id + '/cfg', { set: { 'cloud.share_pos': true } }).then(function (r) {
            if (r.status === 200) { patchAll(d.id, function (x) { x.cfg = r.body.cfg; }); redraw(); } else on.disabled = false;
          });
        });
        a.appendChild(on);
      }
      a.appendChild(el('p', 'small', t('h_cloud_share_pos')));
      p.appendChild(a);
    }
    if (!shared.length) { p.appendChild(el('p', 'empty', t('m_none'))); return; }
    var m = el('div', 'map');
    p.appendChild(m);
    loadLeaflet().then(function (L) {
      if (!m.isConnected) return;
      var map = L.map(m, { scrollWheelZoom: true, attributionControl: true });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(map);
      var pts = [];
      shared.forEach(function (x) {
        var pop = el('div'), b = el('b', '', devName(x));
        pop.appendChild(b);
        pop.appendChild(el('div', '', x.id));
        if (x.seen) pop.appendChild(el('div', '', t('m_when').replace('%R', ago(x.seen))));
        var mk = L.circleMarker(x.pos, { radius: x.id === d.id ? 10 : 7, color: '#151D17', weight: 2, fillColor: '#E9C37B', fillOpacity: 1 })
          .addTo(map).bindPopup(pop);
        if (x.id === d.id) mk.openPopup();
        pts.push(x.pos);
      });
      if (mine) map.setView(mine, 14); else if (pts.length === 1) map.setView(pts[0], 13); else map.fitBounds(pts, { padding: [40, 40] });
    }, function () { m.textContent = ''; m.appendChild(el('p', 'empty', t('m_fail'))); });
  }

  /* ---------- the outside: racun.html calls these ---------- */
  function tick() {
    if (!active || document.hidden) return;
    loadList().then(function (ok) {
      if (!ok || !active) return;
      drawNav();
      if (!route.dev) return;
      var d = devById(route.dev), days = daysFor(route.sec), want = route.dev, sec = route.sec;
      if (!d) return render();
      load(want, days).then(function (det) {
        if (!det || !active || route.dev !== want || route.sec !== sec) return;
        devHead(d, det);
        if (sec !== 'set' && sec !== 'map') drawDev(d, det);
      });
    });
  }
  window.HFPortal = {
    init: function (o) { api = o.api; signedOut = o.signedOut; demo = !!o.demo; },
    lang: function (l) {
      lang = l;
      ['pair', 'profile', 'data'].forEach(function (s) { var a = $('nv_' + s); if (a) a.lastChild.textContent = t('h_' + s); });
      $('nvDevsH').textContent = t('nv_devs'); $('nvAcctH').textContent = t('nv_acct');
      $('pRefresh').title = t('refresh'); $('mMenu').setAttribute('aria-label', t('nv_menu'));
      $('demoBar').firstChild.textContent = t('demo'); $('demoIn').textContent = t('demo_in');
      if (active) render();
    },
    enter: function () {
      var first = !active;
      active = true;
      $('demoBar').hidden = !demo;
      if (first) {
        window.addEventListener('hashchange', onHash);
        if (!timer) timer = setInterval(tick, 60000);
      }
      loadList().then(function () { if (active) render(); });
    },
    leave: function () {
      active = false; devs = []; cache = {}; edit = {}; editDev = null;
      window.removeEventListener('hashchange', onHash);
      if (timer) { clearInterval(timer); timer = null; }
    },
    /* after /api/me changed the feeders (unpair, delete): read the list again */
    refresh: function () { if (active) loadList().then(function () { if (active) render(); }); },
    /* everything kept about the account's feeders, for "Prenesi moje podatke" */
    exportAll: function () {
      return api('GET', '/api/devices').then(function (r) {
        var list = r.status === 200 ? r.body.devices || [] : [];
        return Promise.all(list.map(function (x) {
          return api('GET', '/api/device/' + x.id + '?days=400').then(function (q) { return q.status === 200 ? q.body : { id: x.id }; });
        }));
      });
    },
    demoApi: demoApi
  };
  document.addEventListener('DOMContentLoaded', function () {
    var m = $('mMenu'), rf = $('pRefresh');
    if (m) { m.appendChild(icon('menu')); m.addEventListener('click', function () { $('app').classList.toggle('menu'); }); }
    if (rf) { rf.appendChild(icon('refresh')); rf.addEventListener('click', function () { cache = {}; tick(); render(); }); }
    ['pair', 'profile', 'data'].forEach(function (s) { var a = $('nv_' + s); if (a) a.insertBefore(icon(s), a.firstChild); });
    var rs = null;
    window.addEventListener('resize', function () { clearTimeout(rs); rs = setTimeout(function () { if (active && route.dev && route.sec !== 'set' && route.sec !== 'map') redraw(); }, 200); });
  });

  /* ---------- racun.html?demo: an invented account, answered in the page ---------- */
  var D = null;
  function rnd(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; var x = Math.imul(seed ^ seed >>> 15, 1 | seed); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; }; }
  function demoDev(id, name, seed, share, pos, fw) {
    var r = rnd(seed), now = nowS(), t0 = now - 90 * 86400, hop = 92, batt = 97, n = 0, samples = [], log = [];
    var dayStart = new Date(); dayStart.setHours(0, 0, 0, 0);
    var feedsAt = [];
    for (var k = 90; k >= 0; k--) {
      var ft = Math.floor(dayStart.getTime() / 1000) - k * 86400 + 16 * 3600 + 30 * 60 + Math.floor(r() * 2400);
      if (ft < now) feedsAt.push(ft);
      if (r() < 0.12) feedsAt.push(ft - 6 * 3600 - Math.floor(r() * 3600));
    }
    feedsAt.sort(function (a, b) { return a - b; });
    var fi = 0, empty = false;
    for (var ts = t0; ts <= now; ts += 1800) {
      while (fi < feedsAt.length && feedsAt[fi] <= ts) {
        var x = feedsAt[fi++], fs = Math.round((2.4 + r() * 0.8) * 10) / 10, why = r() < 0.85 ? 'sched' : r() < 0.5 ? 'app' : 'sms', end = 'ok';
        if (empty) { continue; }
        if (seed === 7 && x > now - 41 * 86400 && x < now - 40 * 86400) { end = 'jam'; fs = 0.6; log.push({ n: n++, t: x + 2, k: 'jam', d: {} }); }
        log.push({ n: n++, t: x, k: 'feed', d: { ms: 3000, fs: fs, why: why, end: end } });
        hop -= fs * 1.15; batt -= 0.35;
        if (hop < 6) { hop = 2; empty = true; log.push({ n: n++, t: x + 5, k: 'empty', d: {} }); }
      }
      if (empty && r() < 0.03) { empty = false; hop = 100; log.push({ n: n++, t: ts, k: 'refill', d: {} }); }
      batt -= 0.0075;
      if (batt < 34 && seed === 7) { batt = 99; log.push({ n: n++, t: ts, k: 'boot', d: { why: 'power' } }); }
      var hour = new Date(ts * 1000).getHours(), cold = hour < 7 || hour > 20 ? 2.5 : 0;
      var bp = Math.max(1, Math.round(batt - cold + (r() - 0.5)));
      samples.push([ts, bp, Math.round(3300 + bp * 8.6), Math.max(0, Math.round(hop)), Math.round(55 + r() * 20)]);
    }
    var last = samples[samples.length - 1];
    var state = { 'sys.name': name, 'sys.fw': fw, 'batt.pct': last[1], 'batt.v': last[2] / 1000, 'feed.pct': last[3], 'sig.pct': last[4], 'sig.op': 'A1 SI',
                  'sched.enabled': true, 'sched.mode': seed === 7 ? 'dusk' : 'fixed', 'sched.time_local': '17:30', 'sched.dusk_offset_min': -30,
                  'sched.run_ms': 3000, 'motor.speed_pct': 85, 'sms.alert_level': 2, 'sms.alert_level_others': 1, 'sms.day_cap': 20,
                  'cloud.sync_min': 30, 'cloud.share_pos': share, 'pwr.mode': 1, 'gnss.enabled': true, 'geo.enabled': share, 'geo.radius_m': 100,
                  'feed.empty_lock': empty, 'calib.motor_stuck': false, 'next.at': feedsAt.length ? feedsAt[feedsAt.length - 1] + 86400 : 0 };
    if (share) { state['gnss.lat'] = pos[0]; state['gnss.lon'] = pos[1]; }
    return { id: id, role: 'owner', fw: fw, seen: now - 7 * 60 - Math.floor(r() * 600), paired: (now - 120 * 86400) * 1000, state: state,
             samples: samples, log: log, n: n, cfg: { rev: 0, acked_rev: 0, want: {}, pending: [], ack: null, acked: null, changed: null },
             cmds: [], prefs: seed === 7 ? { g_per_10s: 1200 } : {}, syncs: 4300 };
  }
  function demoData() {
    if (D) return D;
    D = { me: { email: 'demo@huntersfeeder.com', name: 'Janez Novak', phone: '', place: 'LD Dolina', lang: lang, news: false,
                since: Date.now() - 200 * 86400000, sessions: 1, google: false, pair: 'K7Q2M9XD', devices: [] },
          devs: [demoDev('HF-2C19E4', 'Krmilnica dolina', 7, true, [45.6402, 14.8521], '3.1.0'),
                 demoDev('HF-7A31B0', 'Krmilnica jasa', 11, true, [45.6519, 14.8297], '3.1.0')],
          cmdId: 100 };
    D.devs[1].state['cloud.share_pos'] = false; delete D.devs[1].state['gnss.lat']; delete D.devs[1].state['gnss.lon'];
    return D;
  }
  function demoMe() {
    var x = demoData();
    x.me.devices = x.devs.map(function (d) { return { id: d.id, fw: d.fw, seen: d.seen * 1000, paired: d.paired }; });
    return JSON.parse(JSON.stringify(x.me));
  }
  function demoCfgView(d) {
    var c = d.cfg, pending = Object.keys(c.want).filter(function (k) { return c.revs[k] > c.acked_rev; });
    return { rev: c.rev, acked_rev: c.acked_rev, want: JSON.parse(JSON.stringify(c.want)), pending: pending, ack: c.ack, acked: c.acked, changed: c.changed };
  }
  function demoDetail(d, days) {
    var from = nowS() - days * 86400, bucket = days <= 7 ? 1 : days <= 31 ? 7200 : days <= 120 ? 21600 : 86400, groups = {}, order = [];
    d.samples.forEach(function (s) {
      if (s[0] < from) return;
      var k = Math.floor(s[0] / bucket);
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(s);
    });
    var avg = function (g, i) { var a = g.filter(function (s) { return s[i] != null; }); return a.length ? Math.round(a.reduce(function (p, s) { return p + s[i]; }, 0) / a.length) : null; };
    if (!d.cfg.revs) d.cfg.revs = {};
    return JSON.parse(JSON.stringify({
      id: d.id, role: d.role, paired: d.paired, now: nowS(), days: days, fw: d.fw, seen: d.seen, syncs: d.syncs, state: d.state,
      cfg: demoCfgView(d), cmds: d.cmds.slice().reverse().slice(0, 20),
      log: d.log.filter(function (e) { return e.t >= from; }).slice(-2000),
      samples: order.map(function (k) { var g = groups[k]; return [g[0][0], avg(g, 1), avg(g, 2), avg(g, 3), avg(g, 4)]; }),
      prefs: d.prefs, writable: [], commands: ['feed.now', 'feed.stop', 'gnss.fix', 'sync']
    }));
  }
  /* the "feeder" calls in a few seconds after anything is sent to it */
  function demoContact(d) {
    setTimeout(function () {
      var now = nowS();
      d.seen = now; d.syncs++;
      if (d.cfg.rev > d.cfg.acked_rev) {
        var ok = [];
        Object.keys(d.cfg.want).forEach(function (k) { if (d.cfg.revs[k] > d.cfg.acked_rev) { d.state[k] = d.cfg.want[k]; ok.push(k); } });
        if (d.state['cloud.share_pos'] && d.state['gnss.lat'] == null) { d.state['gnss.lat'] = 45.6519; d.state['gnss.lon'] = 14.8297; }
        if (!d.state['cloud.share_pos']) { delete d.state['gnss.lat']; delete d.state['gnss.lon']; }
        d.cfg.acked_rev = d.cfg.rev; d.cfg.ack = { ok: ok, bad: {} }; d.cfg.acked = now;
      }
      d.cmds.forEach(function (c) {
        if (c.status !== 'wait' && c.status !== 'sent') return;
        c.status = 'ok'; c.sent = now; c.done = now;
        if (c.c === 'feed.now') {
          var fs = (c.a.s || 3) * 0.85;
          d.log.push({ n: d.n++, t: now, k: 'feed', d: { ms: (c.a.s || 3) * 1000, fs: Math.round(fs * 10) / 10, why: 'cloud', end: 'ok' } });
          d.state['feed.pct'] = Math.max(0, d.state['feed.pct'] - Math.round(fs * 1.15));
        }
      });
      var s = d.state;
      d.samples.push([now, s['batt.pct'], Math.round(s['batt.v'] * 1000), s['feed.pct'], s['sig.pct']]);
      tick();
    }, 4000);
  }
  function demoApi(method, path, body) {
    var x = demoData(), ok = function (b) { return Promise.resolve({ status: 200, body: b }); };
    var no = function (s, b) { return Promise.resolve({ status: s, body: b || {} }); };
    if (path === '/auth/config') return ok({ on: true, email: 'on', google: null });
    if (path === '/api/me' && method === 'GET') return ok(demoMe());
    if (path === '/api/me' && method === 'POST') { ['name', 'phone', 'place', 'lang', 'news'].forEach(function (k) { if (body[k] !== undefined) x.me[k] = body[k]; }); return ok(demoMe()); }
    if (path === '/api/me/pair') { x.me.pair = 'M9XD' + 'K7Q2'; return ok(demoMe()); }
    if (path === '/api/me/unpair') { x.devs = x.devs.filter(function (d) { return d.id !== body.id; }); return ok(demoMe()); }
    if (path === '/auth/logout' || path === '/api/me/delete') return ok({ ok: true });
    if (path === '/api/devices') {
      return ok({ now: nowS(), devices: x.devs.map(function (d) {
        var s = d.state;
        return { id: d.id, role: d.role, name: s['sys.name'], fw: d.fw, seen: d.seen, paired: d.paired, batt: s['batt.pct'], feed: s['feed.pct'],
                 sig: s['sig.pct'], pos: s['gnss.lat'] != null ? [s['gnss.lat'], s['gnss.lon']] : null,
                 cmds: d.cmds.filter(function (c) { return c.status === 'wait' || c.status === 'sent'; }).length,
                 cfg_pending: d.cfg.rev > d.cfg.acked_rev, prefs: JSON.parse(JSON.stringify(d.prefs)) };
      }) });
    }
    var m = /^\/api\/device\/(HF-[0-9A-F]{6})(?:\/(cfg|cmd|cancel|prefs))?(?:\?days=(\d+))?$/.exec(path);
    var d = m && x.devs.filter(function (q) { return q.id === m[1]; })[0];
    if (!d) return no(404, { error: 'device' });
    if (!d.cfg.revs) d.cfg.revs = {};
    if (!m[2]) return ok(demoDetail(d, Math.min(400, Math.max(1, +m[3] || 30))));
    if (m[2] === 'cfg') {
      var rev = d.cfg.rev + 1;
      Object.keys(body.set).forEach(function (k) { d.cfg.want[k] = body.set[k]; d.cfg.revs[k] = rev; });
      d.cfg.rev = rev; d.cfg.changed = nowS();
      demoContact(d);
      return ok({ cfg: demoCfgView(d) });
    }
    if (m[2] === 'cmd') {
      var waiting = d.cmds.filter(function (c) { return c.status === 'wait' || c.status === 'sent'; }).length;
      if (waiting >= 5) return no(429, { error: 'queue' });
      d.cmds.push({ id: ++x.cmdId, c: body.c, a: body.a || {}, status: 'wait', created: nowS(), expires: nowS() + 3600, sent: null, done: null, result: null });
      demoContact(d);
      return ok({ cmds: d.cmds.slice().reverse().slice(0, 20) });
    }
    if (m[2] === 'cancel') {
      var c = d.cmds.filter(function (q) { return q.id === body.id && (q.status === 'wait' || q.status === 'sent'); })[0];
      if (!c) return no(409, { error: 'state' });
      c.status = 'cancelled'; c.done = nowS();
      return ok({ cmds: d.cmds.slice().reverse().slice(0, 20) });
    }
    Object.keys(body).forEach(function (k) { if (body[k] === null) delete d.prefs[k]; else d.prefs[k] = body[k]; });
    return ok({ prefs: JSON.parse(JSON.stringify(d.prefs)) });
  }
})();
