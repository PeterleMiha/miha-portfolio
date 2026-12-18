/* ============================================================================
   HuntersFeeder portal: the signed-in part of racun.html, as an app.
   Owner (2026-12-06): menu on the left (each feeder; Poveži napravo, Osebni podatki,
   ...), the chosen part in the middle, no page scrolling, friendly on a phone;
   feeding history, corn thrown out, battery over time, where the feeders are.

   Routes (location.hash):  #/<HF-xxxxxx>/over | feed | dev | adv   (#/preview/... before any feeder)
                            #/acct/pair | profile | data
   Owner (2026-12-06, "simpler and more useful"): three sections per feeder -
     Pregled   battery, signal, status on top; commands; charts; events
     Hranjenje schedule with a sky slider (sun sinking before dusk, blue night and
               the moon after), run time, motor speed, grams in 10 s
     Naprava   name, location, theft protection, SMS alerts, battery and calls,
               more users (soon)
     Napredno  (firmware 3.2, owner only; plan/oddaljeno-upravljanje-3.2 §3) the 3.2 trials on
               top (update over mobile data, restart, V živo), the terminal (the feeder's
               log through GET /api/device/<id>/term), diagnostics. In the sidebar under
               each feeder; on a phone a link at the bottom of Naprava.
   On a phone: those three and Račun as the bottom tabs, nothing else.
   The account parts are racun.html's own cards (data-sec="pair|profile|data"); the
   feeder parts are drawn here into #devPane.

   Data (worker/worker.js, firmware 3.1 sync, HuntersFeeder-V3 plan/portal-in-3.1):
     GET  /api/devices, GET /api/device/<id>?days=N
     POST /api/device/<id>/cfg {set}, /cmd {c, a}, /cancel {id}, /prefs {g_per_10s}
   A feeder takes settings and commands at its next contact (cloud.sync_min, 30 min
   by default), so everything sent shows "waiting" until the feeder answers.

   Only real data: the invented demo account (racun.html?demo) was removed on
   2026-12-06 so the owner tests with a real feeder.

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
      fw: 'program %V', seen: 'zadnji stik %R', never: 'še brez stika',
      st_ok: 'Redno se javlja', st_live: 'V živo', st_late: 'Ni stika', st_new: 'Čaka na prvi stik', member: 'deljen z mano',
      a_new: 'Krmilnik je povezan, a se še ni oglasil. Ukaze in nastavitve lahko pošlješ že zdaj – prevzame jih ob prvem stiku. Stanje in zgodovina se pokažeta takrat.',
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
      act_note: 'Krmilnik ni ves čas povezan: oglasi se vsakih %M min in takrat izvede ukaz. Ukaz velja eno uro.',
      nx_call: 'naslednji do %T', wt_next: 'Krmilnik ga prevzame ob naslednjem stiku, predvidoma do %T.', wt_next0: 'Krmilnik ga prevzame ob naslednjem stiku (vsakih %M min).',
      wt_live: 'Krmilnik je v živo in ga prevzame v nekaj sekundah.', wt_sent: 'Krmilnik ga je prevzel, izida še ni sporočil.',
      act_member: 'Ukaze daje lastnik krmilnika.',
      c_feed: 'Nahrani %S s', c_feednow: 'Nahrani zdaj', c_stop: 'Ustavi hranjenje', c_fix: 'Določi položaj', c_sync: 'Oglasi se',
      cs_wait: 'čaka', cs_sent: 'poslano', cs_ok: 'izvedeno', cs_fail: 'napaka', cs_expired: 'poteklo', cs_cancelled: 'preklicano',
      w_jam: 'Motor je označen kot zagozden, zato krmilnik ne hrani. Z glavnega telefona mu pošlji SMS KALIBRIRAJ (preizkusi motor in napako počisti, če se vrti) ali jo počisti v aplikaciji krmilnika (rdeči klicaj → Počisti napako).',
      w_batt: 'Baterija je preprazna za motor.', w_busy: 'Motor je ravno tekel (drugo hranjenje).', w_driver: 'Motor se ni zagnal.',
      w_expired: 'Ukaz je potekel, preden ga je krmilnik prevzel.', w_noend: 'Krmilnik ni zaznal konca hranjenja.',
      w_gnss: 'GPS je na krmilniku izklopljen.', w_busy2: 'Krmilnik je bil zaseden.', w_unknown: 'Krmilnik tega ukaza ne pozna (starejši program).',
      w_refused: 'Krmilnik je ukaz zavrnil.', w_none: 'Krmilnik ni sporočil razloga.', w_late: 'Krmilnik se v eni uri ni javil.',
      act_jam: 'Motor je zagozden: krmilnik bo hranjenje zavrnil, dokler napaka ni počiščena. Z glavnega telefona mu pošlji SMS KALIBRIRAJ ali jo počisti v aplikaciji krmilnika.',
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
      h_sched_run_ms: 'Toliko sekund se vrti izmetalnik.',
      h_cloud_sync_min: 'Pogosteje = sveži podatki, a več porabe baterije.', h_cloud_share_pos: 'Izklop takoj izbriše shranjene položaje v portalu.',
      o_dusk: 'ob mraku', o_fixed: 'ob uri', o_lvl0: 'Izklop', o_lvl1: 'Osnovno', o_lvl2: 'Razširjeno', o_lvl3: 'Vse',
      o_pwr0: 'Odzivno', o_pwr1: 'Uravnoteženo', o_pwr2: 'Varčno', o_min: 'vsakih %M min', o_h: 'vsake %H h', o_day: 'enkrat na dan',
      u_min: 'min', u_s: 's', u_m: 'm',
      p_wait: 'čaka na krmilnik', p_bad: 'krmilnik zavrnil: %R',
      p_next: 'Krmilnik spremembe prevzame ob naslednjem stiku s portalom, predvidoma do %T.',
      p_next0: 'Krmilnik spremembe prevzame ob naslednjem stiku s portalom (vsakih %M min).',
      p_sms: 'Če ne želiš čakati, mu pošlji katerikoli SMS ukaz (npr. INFO): takoj se poveže s portalom.',
      save_send: 'Pošlji krmilniku', save_n: '(%N)', save_ok: 'Shranjeno. Krmilnik nastavitve prevzame ob naslednjem stiku.',
      save_err: 'Ni shranjeno. Poskusi znova.', save_bad: 'Vrednost ni dovoljena.', set_member: 'Nastavitve spreminja lastnik krmilnika.',
      set_note: 'Telefonske številke, PIN, WiFi in kalibracija se spreminjajo samo na krmilniku.', set_old: 'Vrednost bo znana po prvem stiku.',
      m_h: 'Kje so krmilniki', m_none: 'Noben krmilnik ne deli lokacije.', m_off: 'Ta krmilnik ne deli lokacije.',
      m_on: 'Vklopi deljenje lokacije', m_pending: 'Vklop čaka na krmilnik. Položaj pride po naslednjem stiku z GPS.',
      m_fail: 'Zemljevida ni bilo mogoče naložiti.', m_when: 'položaj %R',
      ago_now: 'pravkar', b_save: 'Shrani',
      s_feed: 'Hranjenje', s_dev: 'Naprava', t_state: 'Stanje', hist_h: 'Skozi čas',
      sk_at: 'ob mraku', sk_before: '%T pred mrakom', sk_after: '%T po mraku', sk_e_before: '4 h prej', sk_e_after: '4 h pozneje',
      sky_full: 'polna luna', sky_new: 'mlaj', sky_lecl: 'lunin mrk', sky_secl: 'sončev mrk',
      fg_when: 'Urnik', fg_much: 'Koliko', fg_corn: 'Koliko koruze', save_ok_p: 'Shranjeno.',
      fg_calib: 'Kalibracija motorja in senzorja se dela samo na krmilniku (aplikacija), da napaka na daljavo ne ustavi hranjenja.',
      dg_name: 'Ime', dg_loc: 'Lokacija', dg_theft: 'Zaščita pred krajo',
      dg_theft_p: 'Ko se krmilnik premakne dlje od izbranega polmera, pošlje SMS opozorilo na glavni telefon. Potrebuje GPS.',
      dg_sms: 'SMS opozorila', dg_power: 'Baterija in javljanje', dg_users: 'Več uporabnikov', tag_soon: 'Kmalu',
      dg_users_p: 'Krmilnik boš lahko delil z drugimi lovci – samo ogled ali tudi upravljanje. Vsak se prijavi s svojim računom.',
      g_name: 'Moj krmilnik', g_chip: 'brez podatkov', g_sub: 'še ni povezan',
      g_note: 'Tako bo videti tvoj krmilnik. Vse je sivo, dokler ga ne povežeš in ne pošlje prvih podatkov.', g_go: 'Poveži napravo',
      g_wait: 'Krmilnik je povezan in potrjen – upravljaš ga lahko že zdaj. Ukaze in nastavitve prevzame ob prvem stiku: s programom 3.1 se po potrditvi oglasi v nekaj minutah, sicer ob naslednjem rednem javljanju. Stanje, baterija in zgodovina se pokažejo po prvem stiku.',
      s_adv: 'Napredno', ad_tag: 'Preizkus', ad_try: 'Preizkusi (3.2)',
      ad_old: 'Napredno upravljanje potrebuje program 3.2.0 ali novejši (krmilnik ima %V). Posodobi ga najprej prek domačega WiFi (Posodobitev programa).',
      ad_upd: 'Posodobi prek mobilnih podatkov', ad_has: 'Na krmilniku: %V', ad_latest: 'Najnovejši: %V (%S MB)',
      ad_upd_go: 'Posodobi na %V', ad_upd_again: 'Namesti %V znova', ad_upd_same: 'Krmilnik ima najnovejši program.',
      ad_upd_q: 'Krmilnik bo prek mobilnih podatkov prenesel program %V (%S MB, okoli 10 min), se ponovno zagnal in preveril novo različico. Če preverjanje ne uspe, se vrne na sedanjo. Nadaljujem?',
      ad_upd_note: 'Baterija mora imeti vsaj 30 %. Med prenosom krmilnik hrani po urniku in sprejema SMS.',
      ad_upd_nolatest: 'Podatkov o najnovejši različici ni bilo mogoče naložiti.',
      ad_dl: 'Prenos %P % (%G od %S MB)', ad_dl_wait: 'Čaka na krmilnik, da začne prenos.',
      ad_boot: 'Ponovni zagon', ad_boot_go: 'Zaženi znova', ad_boot_q: 'Krmilnik se bo ob naslednjem stiku ponovno zagnal (hranjenje, ki teče, se prej konča). Nadaljujem?',
      ad_live: 'V živo', ad_live_p: 'Krmilnik ostane buden in se javlja vsakih 10 s; dnevnik se osvežuje sproti. Porabi več baterije.',
      ad_live_m: '%M min', ad_live_off: 'Ustavi', ad_live_on: 'V živo do %T', ad_live_wait: 'V živo čaka na krmilnik.',
      ad_term: 'Terminal', ad_get: 'Pridobi dnevnik', ad_ls: 'Shranjene seje', ad_save: 'Shrani .txt', ad_clear: 'Počisti zaslon',
      ad_term_empty: 'Še ni dnevnika. Pritisni Pridobi dnevnik: krmilnik ga pošlje ob naslednjem stiku.',
      ad_term_wait: 'Dnevnik čaka na krmilnik …', ad_sess: 'Shranjene seje na krmilniku', ad_sess_get: 'Prenesi',
      ad_sess_none: 'Seznam pride s krmilnika: pritisni Shranjene seje (in mu pošlji SMS, če spi).',
      ad_sess_at: 'Seznam s krmilnika, %T. Najnovejša je zgoraj.', ad_sess_n: 'Seja %N', ad_sess_f: 'napaka',
      ad_sess_open: 'Odpri', ad_sess_close: 'Zapri', ad_sess_save: 'Shrani .txt', ad_sess_wait: 'Čaka na krmilnik',
      ad_sess_part: 'del %P', ad_sess_boot: 'zagon #%B', ad_sess_end: 'konec: %E', ad_sess_cont: 'nadaljuje se v seji %N',
      ad_sess_err: 'prva težava: %E', ad_sess_got: 'prenesenega %P %', ad_sess_gap: 'manjka',
      ad_sess_hint: 'Prenesi lahko več sej naenkrat: krmilnik jih pošlje eno za drugo. Prenesena seja se odpre tukaj spodaj.',
      ad_budi: 'Krmilnik spi? Pošlji mu SMS BUDI: od različice 3.2.3 ne odgovori, zato nič ne stane. Ko je portal odprt, se 3.2.3 javi vsako minuto.',
      ad_k_ram: 'dnevnik', ad_k_srv: 'portal', ad_k_ls: 'seznam sej', ad_k_file: 'seja %F',
      ad_flt: 'Prikaži:', ad_flt_all: 'Vse', ad_flt_none: 'Nič', ad_flt_hid: 'Filter skriva %N vrstic.',
      ad_flt_p: 'Filter velja le na tej strani; Napake in opozorila pokaže vse vrstice z ❌ ali ⚠️, tudi iz sklopov, ki niso obkljukani.',
      ad_cat_net: 'Omrežje in signal', ad_cat_modem: 'Modem (AT)', ad_cat_sms: 'SMS', ad_cat_cloud: 'Oblak in posodobitve',
      ad_cat_store: 'Shramba', ad_cat_feed: 'Hranjenje', ad_cat_power: 'Napajanje in spanje', ad_cat_gps: 'Lokacija (GPS)',
      ad_cat_sys: 'Sistem in zagon', ad_cat_bad: 'Napake in opozorila',
      ad_follow: 'Sledi koncu', ad_toend: 'Na konec ↓',
      ad_held: 'Osveževanje je zadržano, ker je izbrano besedilo. Ko izbiro opustiš, se nadaljuje.',
      ad_copy: 'Kopiraj', ad_copied: 'Prikazano besedilo je kopirano.', ad_copy_err: 'Kopiranje ni uspelo: besedilo je označeno, pritisni Ctrl+C.',
      ad_cleared: 'Zaslon počiščen ob %T. Novi dnevnik se prikaže tukaj.', ad_showall: 'Pokaži vse',
      ad_lvl: 'Podrobnost pošiljanja',
      ad_lvl_p: 'Koliko dnevnika krmilnik pošlje portalu (Pridobi dnevnik, V živo). Manj podrobnosti pomeni manj prenesenih podatkov, ki jih plačaš. Shranjene seje gredo vedno cele.',
      ad_lvl_0: 'Nizko', ad_lvl_1: 'Srednje', ad_lvl_2: 'Visoko', ad_lvl_3: 'Zelo visoko', ad_lvl_4: 'Največ',
      ad_lvl_h0: 'Napake, opozorila in izidi: okoli 10–40 vrstic na vklop.', ad_lvl_h1: 'Vsi dogodki: okoli 40–100 vrstic na vklop.',
      ad_lvl_h2: 'Dogodki in koraki: okoli 100–300 vrstic na vklop.', ad_lvl_h3: 'Še ukazi in odgovori modema brez rutinskih OK: okoli 500 vrstic na vklop.',
      ad_lvl_h4: 'Vse, kar krmilnik zapiše: 1000 vrstic in več na vklop.',
      ad_lvl_old: 'Nastavitev potrebuje program 3.2.4 (krmilnik ima %V). Do takrat krmilnik pošilja vse.',
      ad_lvl_sent: 'Shranjeno. Krmilnik nastavitev prevzame ob naslednjem stiku.', ad_lvl_bad: 'Krmilnik nastavitve ni sprejel: %R',
      q_sent: 'Naročeno ob %T. Krmilnik ukaz izvede ob naslednjem stiku%N.', q_next: ' (predvidoma ob %T)', q_next0: ' (najkasneje v %M min)',
      q_sleep: ' Če spi, mu pošlji SMS BUDI.', q_fw: 'Krmilnik potrebuje program %V ali novejši.',
      ad_get_wait: 'Dnevnik naročen …', ad_ls_wait: 'Seznam naročen …', ad_boot_wait: 'Zagon naročen …', ad_live_cur: '%M min (teče)',
      ad_live_q: '%M min (čaka)',
      ad_dl_rate: '%R/s · še približno %E', ad_dl_when: 'začetek ob %T · zadnji del %A',
      ad_dl_stall: 'Zadnji del je prišel %A. Prenos morda stoji; krmilnik ga sam nadaljuje, ko se omrežje popravi.',
      u_s: '%N s', u_m: '%N min', u_h: '%H h %M min',
      ad_diag: 'Diagnostika', ad_syncs: 'Stikov s portalom', ad_seen: 'Zadnji stik', ad_none: 'Krmilnik še ni poslal stanja.',
      ad_more: 'Napredno: posodobitev, ponovni zagon, terminal',
      c_boot: 'Ponovni zagon', c_upd: 'Posodobitev na %V', c_log: 'Dnevnik', c_ls: 'Seznam sej', c_file: 'Seja %F',
      c_live: 'V živo %M min', c_liveoff: 'V živo izklop', cs_dl: 'prenos %P %',
      w_older: 'Krmilnik ima že to ali novejšo različico.', w_rolled: 'Nova različica ni prestala preverjanja; krmilnik se je vrnil na prejšnjo.',
      w_slept: 'Prenos je uspel, a krmilnik je pred ponovnim zagonom zaspal in se zbudil na stari različici (napaka 3.2.0–3.2.2). Portal ga zato znova zažene: nova različica se zažene in preizkusi.',
      w_stall: 'Prenos se je ustavil (slab signal) pri %P.', w_selftest: 'Krmilnik je ravno preverjal novo različico.',
      w_update: 'Na krmilniku že teče posodobitev.', w_failedbefore: 'Ta različica na tem krmilniku že ni prestala preverjanja.',
      w_app: 'Posodobitev je bila med prenosom zagnana v aplikaciji (WiFi ima prednost).', w_nofile: 'Datoteke ni na strani.',
      w_slow: 'Prenos je trajal predolgo (40 min).', w_bigfw: 'Datoteka je prevelika za krmilnik.'
    },
    en: {
      load: 'Loading …', err: 'Could not load the data. Please try again.', retry: 'Try again', refresh: 'Refresh',
      nv_devs: 'Devices', nv_acct: 'Account', nv_more: 'More', nv_menu: 'Menu',
      s_over: 'Overview', s_feeds: 'Feedings', s_set: 'Settings', s_batt: 'Battery', s_map: 'Location',
      h_pair: 'Link a device', h_profile: 'Personal details', h_data: 'Sign-in and data',
      fw: 'software %V', seen: 'last contact %R', never: 'no contact yet',
      st_ok: 'Calls in regularly', st_live: 'Live', st_late: 'No contact', st_new: 'Waiting for first contact', member: 'shared with me',
      a_new: 'The feeder is linked but has not called in yet. You can send commands and settings now - it takes them at its first contact. Its status and history appear then.',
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
      act_note: 'The feeder is not connected all the time: it calls every %M min and carries the command out then. A command lives one hour.',
      nx_call: 'next by %T', wt_next: 'The feeder takes it at its next contact, expected by %T.', wt_next0: 'The feeder takes it at its next contact (every %M min).',
      wt_live: 'The feeder is live and takes it within seconds.', wt_sent: 'The feeder took it and has not reported the result yet.',
      act_member: 'Commands are given by the feeder’s owner.',
      c_feed: 'Feed %S s', c_feednow: 'Feed now', c_stop: 'Stop feeding', c_fix: 'Find position', c_sync: 'Call in',
      cs_wait: 'waiting', cs_sent: 'sent', cs_ok: 'done', cs_fail: 'error', cs_expired: 'expired', cs_cancelled: 'cancelled',
      w_jam: 'The motor is flagged as jammed, so the feeder does not feed. Send it the SMS CALIBRATE from the master phone (it tests the motor and clears the error if it turns) or clear it in the feeder app (the red ! → Clear the error).',
      w_batt: 'The battery is too low for the motor.', w_busy: 'The motor was running (another feeding).', w_driver: 'The motor did not start.',
      w_expired: 'The command expired before the feeder took it.', w_noend: 'The feeder did not see the feeding end.',
      w_gnss: 'GPS is switched off on the feeder.', w_busy2: 'The feeder was busy.', w_unknown: 'The feeder does not know this command (older software).',
      w_refused: 'The feeder refused the command.', w_none: 'The feeder gave no reason.', w_late: 'The feeder did not call in within an hour.',
      act_jam: 'The motor is jammed: the feeder will refuse to feed until the error is cleared. Send it the SMS CALIBRATE from the master phone or clear it in the feeder app.',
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
      h_sched_run_ms: 'The spinner turns this many seconds.',
      h_cloud_sync_min: 'More often = fresher data, but more battery.', h_cloud_share_pos: 'Turning it off deletes the stored positions at once.',
      o_dusk: 'at dusk', o_fixed: 'at a time', o_lvl0: 'Off', o_lvl1: 'Basic', o_lvl2: 'Extended', o_lvl3: 'All',
      o_pwr0: 'Responsive', o_pwr1: 'Balanced', o_pwr2: 'Saving', o_min: 'every %M min', o_h: 'every %H h', o_day: 'once a day',
      u_min: 'min', u_s: 's', u_m: 'm',
      p_wait: 'waiting for the feeder', p_bad: 'refused by the feeder: %R',
      p_next: 'The feeder takes the changes at its next contact with the portal, expected by %T.',
      p_next0: 'The feeder takes the changes at its next contact with the portal (every %M min).',
      p_sms: 'To skip the wait, send it any SMS command (e.g. INFO): it calls the portal right away.',
      save_send: 'Send to the feeder', save_n: '(%N)', save_ok: 'Saved. The feeder takes the settings at its next contact.',
      save_err: 'Not saved. Please try again.', save_bad: 'This value is not allowed.', set_member: 'Settings are changed by the feeder’s owner.',
      set_note: 'Phone numbers, PIN, WiFi and calibration are changed on the feeder only.', set_old: 'Known after the first contact.',
      m_h: 'Where the feeders are', m_none: 'No feeder shares its location.', m_off: 'This feeder does not share its location.',
      m_on: 'Turn on location sharing', m_pending: 'Waiting for the feeder. The position comes after its next contact with a GPS fix.',
      m_fail: 'The map could not be loaded.', m_when: 'position %R',
      ago_now: 'just now', b_save: 'Save',
      s_feed: 'Feeding', s_dev: 'Device', t_state: 'Status', hist_h: 'Over time',
      sk_at: 'at dusk', sk_before: '%T before dusk', sk_after: '%T after dusk', sk_e_before: '4 h before', sk_e_after: '4 h after',
      sky_full: 'full moon', sky_new: 'new moon', sky_lecl: 'lunar eclipse', sky_secl: 'solar eclipse',
      fg_when: 'Schedule', fg_much: 'How much', fg_corn: 'How much corn', save_ok_p: 'Saved.',
      fg_calib: 'Motor and sensor calibration is done on the feeder only (its app), so a mistake from afar cannot stop the feeding.',
      dg_name: 'Name', dg_loc: 'Location', dg_theft: 'Theft protection',
      dg_theft_p: 'When the feeder moves further than the chosen radius, it sends an SMS alert to the master phone. Needs GPS.',
      dg_sms: 'SMS alerts', dg_power: 'Battery and calls', dg_users: 'More users', tag_soon: 'Soon',
      dg_users_p: 'You will be able to share the feeder with other hunters – view only, or control too. Each signs in with their own account.',
      g_name: 'My feeder', g_chip: 'no data', g_sub: 'not linked yet',
      g_note: 'This is how your feeder will look. Everything stays grey until you link it and it sends its first data.', g_go: 'Link a device',
      g_wait: 'The feeder is linked and confirmed - you can control it now. It takes commands and settings at its first contact: with software 3.1 it calls within a few minutes of your confirmation, otherwise at its next regular call. Its status, battery and history appear after that first contact.',
      s_adv: 'Advanced', ad_tag: 'Trial', ad_try: 'Trials (3.2)',
      ad_old: 'Advanced control needs software 3.2.0 or newer (the feeder has %V). Update it over your home WiFi first (Software update).',
      ad_upd: 'Update over mobile data', ad_has: 'On the feeder: %V', ad_latest: 'Newest: %V (%S MB)',
      ad_upd_go: 'Update to %V', ad_upd_again: 'Install %V again', ad_upd_same: 'The feeder has the newest software.',
      ad_upd_q: 'The feeder will download software %V over mobile data (%S MB, about 10 min), restart and check the new version. If the check fails, it goes back to the current one. Go on?',
      ad_upd_note: 'The battery needs at least 30 %. While downloading, the feeder keeps its schedule and takes SMS.',
      ad_upd_nolatest: 'Could not load the newest version.',
      ad_dl: 'Downloading %P % (%G of %S MB)', ad_dl_wait: 'Waiting for the feeder to start the download.',
      ad_boot: 'Restart', ad_boot_go: 'Restart now', ad_boot_q: 'The feeder restarts at its next contact (a running feeding ends first). Go on?',
      ad_live: 'Live', ad_live_p: 'The feeder stays awake and calls every 10 s; the log refreshes as it goes. Uses more battery.',
      ad_live_m: '%M min', ad_live_off: 'Stop', ad_live_on: 'Live until %T', ad_live_wait: 'Live is waiting for the feeder.',
      ad_term: 'Terminal', ad_get: 'Get the log', ad_ls: 'Saved sessions', ad_save: 'Save .txt', ad_clear: 'Clear the screen',
      ad_term_empty: 'No log yet. Press Get the log: the feeder sends it at its next contact.',
      ad_term_wait: 'The log is waiting for the feeder …', ad_sess: 'Sessions saved on the feeder', ad_sess_get: 'Download',
      ad_sess_none: 'The list comes from the feeder: press Saved sessions (and text it if it sleeps).',
      ad_sess_at: 'List from the feeder, %T. The newest is on top.', ad_sess_n: 'Session %N', ad_sess_f: 'fault',
      ad_sess_open: 'Open', ad_sess_close: 'Close', ad_sess_save: 'Save .txt', ad_sess_wait: 'Waiting for the feeder',
      ad_sess_part: 'part %P', ad_sess_boot: 'boot #%B', ad_sess_end: 'end: %E', ad_sess_cont: 'continues in session %N',
      ad_sess_err: 'first problem: %E', ad_sess_got: '%P % downloaded', ad_sess_gap: 'missing',
      ad_sess_hint: 'You can ask for several sessions at once: the feeder sends them one after another. A downloaded session opens below.',
      ad_budi: 'Feeder asleep? Text it BUDI (or WAKE): from version 3.2.3 it does not answer, so it costs nothing. With the portal open, 3.2.3 checks in every minute.',
      ad_k_ram: 'log', ad_k_srv: 'portal', ad_k_ls: 'session list', ad_k_file: 'session %F',
      ad_flt: 'Show:', ad_flt_all: 'All', ad_flt_none: 'None', ad_flt_hid: 'The filter hides %N lines.',
      ad_flt_p: 'The filter works on this page only; Faults and warnings shows every line with ❌ or ⚠️, also from topics that are not ticked.',
      ad_cat_net: 'Network and signal', ad_cat_modem: 'Modem (AT)', ad_cat_sms: 'SMS', ad_cat_cloud: 'Cloud and updates',
      ad_cat_store: 'Storage', ad_cat_feed: 'Feeding', ad_cat_power: 'Power and sleep', ad_cat_gps: 'Location (GPS)',
      ad_cat_sys: 'System and boot', ad_cat_bad: 'Faults and warnings',
      ad_follow: 'Follow the end', ad_toend: 'To the end ↓',
      ad_held: 'Refreshing is on hold while text is selected. It goes on once you let go of the selection.',
      ad_copy: 'Copy', ad_copied: 'The text shown is copied.', ad_copy_err: 'Could not copy: the text is selected, press Ctrl+C.',
      ad_cleared: 'Screen cleared at %T. The new log shows here.', ad_showall: 'Show all',
      ad_lvl: 'Detail sent',
      ad_lvl_p: 'How much of its log the feeder sends to the portal (Get the log, Live). Less detail means less mobile data, which you pay for. Saved sessions always go whole.',
      ad_lvl_0: 'Low', ad_lvl_1: 'Medium', ad_lvl_2: 'High', ad_lvl_3: 'Extra high', ad_lvl_4: 'Max',
      ad_lvl_h0: 'Faults, warnings and results: about 10–40 lines a power-on.', ad_lvl_h1: 'Every event: about 40–100 lines a power-on.',
      ad_lvl_h2: 'Events and steps: about 100–300 lines a power-on.', ad_lvl_h3: 'Also the modem\'s commands and replies without the routine OKs: about 500 lines a power-on.',
      ad_lvl_h4: 'Everything the feeder logs: 1000 lines and more a power-on.',
      ad_lvl_old: 'This setting needs software 3.2.4 (the feeder has %V). Until then the feeder sends everything.',
      ad_lvl_sent: 'Saved. The feeder takes it at its next contact.', ad_lvl_bad: 'The feeder refused the setting: %R',
      q_sent: 'Asked at %T. The feeder carries it out at its next contact%N.', q_next: ' (expected at %T)', q_next0: ' (within %M min)',
      q_sleep: ' If it sleeps, text it BUDI.', q_fw: 'The feeder needs software %V or newer.',
      ad_get_wait: 'Log asked for …', ad_ls_wait: 'List asked for …', ad_boot_wait: 'Restart asked for …', ad_live_cur: '%M min (on)',
      ad_live_q: '%M min (waiting)',
      ad_dl_rate: '%R/s · about %E to go', ad_dl_when: 'started at %T · last piece %A',
      ad_dl_stall: 'The last piece came %A. The download may be stuck; the feeder goes on by itself once the network is back.',
      u_s: '%N s', u_m: '%N min', u_h: '%H h %M min',
      ad_diag: 'Diagnostics', ad_syncs: 'Contacts with the portal', ad_seen: 'Last contact', ad_none: 'The feeder has not sent its status yet.',
      ad_more: 'Advanced: update, restart, terminal',
      c_boot: 'Restart', c_upd: 'Update to %V', c_log: 'Log', c_ls: 'Session list', c_file: 'Session %F',
      c_live: 'Live %M min', c_liveoff: 'Live off', cs_dl: 'downloading %P %',
      w_older: 'The feeder already has this or a newer version.', w_rolled: 'The new version failed its check; the feeder went back to the previous one.',
      w_slept: 'The download worked, but the feeder slept before its restart and woke on the old version (a 3.2.0–3.2.2 fault). So the portal restarts it: the new version starts and runs its check.',
      w_stall: 'The download stopped (weak signal) at %P.', w_selftest: 'The feeder was checking a new version.',
      w_update: 'An update is already running on the feeder.', w_failedbefore: 'This version already failed its check on this feeder.',
      w_app: 'An update was started in the app during the download (WiFi wins).', w_nofile: 'The file is not on the website.',
      w_slow: 'The download took too long (40 min).', w_bigfw: 'The file is too big for the feeder.'
    }
  };
  var SECS = ['over', 'feed', 'dev'], ACCT = ['pair', 'profile', 'data'];
  /* Napredno (firmware 3.2): a feeder's fourth part, not one of the phone's bottom tabs */
  function secsOf(d) { return d && !d.ghost && d.role === 'owner' ? SECS.concat('adv') : SECS; }
  /* links from before the three sections (2026-12-06) still land in the right one */
  var OLD_SECS = { feeds: 'over', batt: 'over', set: 'feed', map: 'dev' };
  var ICON = {
    feed: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.6 2.6M9.5 2.5h5"/>',
    dev: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    acct: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    over: '<path d="M4 13a8 8 0 0 1 16 0"/><path d="M12 13l4-4"/><circle cx="12" cy="13" r="1.4"/><path d="M4 18h16"/>',
    feeds: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    set: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    batt: '<rect x="3" y="7" width="16" height="10" rx="2"/><path d="M21 10v4M6 10v4M9 10v4"/>',
    map: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    adv: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 9l3 3-3 3M13 15h4"/>',
    pair: '<path d="M12 5v14M5 12h14"/>', profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    data: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>', more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', refresh: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    warn: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>', ok: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.6 2.6L16 9.7"/>'
  };

  var lang = 'sl', api = null, signedOut = null, active = false;
  var devs = [], listAt = 0, cache = {}, route = { dev: null, sec: 'pair' };
  var ranges = { over: 30 }, edit = {}, editDev = null, feedSecs = 0, timer = null, leaflet = null;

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
  function devById(id) {
    if (id === 'preview') return GHOST;
    for (var i = 0; i < devs.length; i++) if (devs[i].id === id) return devs[i];
    return null;
  }
  /* No feeder yet: a grey "Moj krmilnik" with every section and empty charts, so the
     owner sees what is coming; only Poveži napravo is lit (owner, 2026-12-06). A linked
     feeder that has not sent data yet is grey the same way. Nothing here is invented:
     the preview has no data at all. */
  var GHOST = { id: 'preview', ghost: true, role: 'owner', seen: null, name: '', fw: null, prefs: {} };
  function ghostDet(days) { return { id: 'preview', days: days, state: {}, cfg: { pending: [], want: {} }, cmds: [], log: [], samples: [], prefs: {} }; }
  /* Grey and still: only the preview, and a feeder whose software cannot talk to the portal.
     A linked feeder that has not called in yet is live (owner, 2026-12-14: "control it right
     after linking"): what is sent now waits for its first contact (worker.js keeps it). */
  function oldFw(d) { return !!d && !d.ghost && !!d.fw && !/^3\.(?:[1-9]|\d\d)|^[4-9]\./.test(d.fw); }
  /* 3.1.3: any SMS command makes the feeder call the portal at once */
  function fwAtLeast(d, v) {
    var a = d && d.fw ? String(d.fw).split(/[.+-]/) : [], b = v.split('.');
    for (var i = 0; i < 3; i++) { var x = Number(a[i]) || 0, y = Number(b[i]) || 0; if (x !== y) return x > y; }
    return true;
  }
  /* when the feeder should call next: its last contact + its interval; null when overdue or unknown */
  function nextCall(d, det) { var c = d && d.seen ? d.seen + syncMin(det) * 60 : 0; return c > nowS() ? c : null; }
  function grey(d) { return !!d && (d.ghost || (!d.seen && oldFw(d))); }
  function devName(d) { return (d && d.name) || (d && d.id) || ''; }
  function syncMin(det) { var m = det && det.state && det.state['cloud.sync_min']; return typeof m === 'number' && m >= 15 ? m : 30; }
  /* in contact: seen within 2.5 contact intervals */
  function contact(d, det) {
    if (!d.seen) return 'new';
    return nowS() - d.seen <= syncMin(det) * 60 * 2.5 + 300 ? 'ok' : 'late';
  }
  /* what the chip says: live now, or how regularly the feeder calls. Never "connected" (2026-12-15:
     the owner took "V stiku" for a connection that is open now - the feeder calls and is gone again) */
  function standing(d, det) { return det && d.seen && nowS() - d.seen <= 60 && liveState(det).until ? 'live' : contact(d, det); }
  /* a command on its way: when the feeder should take it */
  function waitText(c, d, det) {
    if (c.status === 'sent') return t('wt_sent');
    if (c.status !== 'wait') return '';
    if (standing(d, det) === 'live') return t('wt_live');
    var nc = nextCall(d, det);
    return nc ? t('wt_next').replace('%T', when(nc, false)) : t('wt_next0').replace('%M', syncMin(det));
  }

  /* ---------- routing ---------- */
  function parse() {
    var m = /^#\/(HF-[0-9A-F]{6}|acct|preview)\/([a-z]+)$/.exec(location.hash);
    if (m && OLD_SECS[m[2]]) m[2] = OLD_SECS[m[2]];
    if (m && m[1] === 'acct' && ACCT.indexOf(m[2]) >= 0) return { dev: null, sec: m[2] };
    if (appUrl) return { dev: null, sec: 'pair' };       /* the feeders are in the app: only the account is here */
    if (m && m[1] === 'preview' && SECS.indexOf(m[2]) >= 0 && !devs.length) return { dev: 'preview', sec: m[2] };
    if (m && devById(m[1]) && secsOf(devById(m[1])).indexOf(m[2]) >= 0) return { dev: m[1], sec: m[2] };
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
  function daysFor(sec) { return sec === 'over' ? ranges.over : 7; }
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
  /* (2026-12-15) a feeder opens in the app on the website (naprava/) */
  function appLink(d) {
    var a = el('a', d ? 'dev' : '');
    a.href = appUrl;
    if (d) { a.appendChild(el('span', 'dot ' + (contact(d, null) === 'ok' ? 'ok' : ''))); a.addEventListener('click', function () { try { localStorage.setItem('hf_dev', d.id); } catch (e) {} }); }
    a.appendChild(el('span', '', d ? devName(d) : t('nv_devs')));
    return a;
  }
  function drawNav() {
    var box = $('navDevs');
    box.textContent = '';
    $('nvDevsH').hidden = !!appUrl && !devs.length;
    if (appUrl) devs.forEach(function (d) { box.appendChild(appLink(d)); });
    var list = appUrl ? [] : devs.length ? devs : [GHOST];
    list.forEach(function (d) {
      var det = anyDet(d.id), on = route.dev === d.id;
      var a = el('a', 'dev' + (grey(d) ? ' ghost' : ''));
      a.href = href(d.id, 'over');
      var dot = el('span', 'dot ' + ({ ok: 'ok', late: 'warn', 'new': '' })[contact(d, det)]);
      a.appendChild(dot);
      a.appendChild(el('span', '', d.ghost ? t('g_name') : devName(d)));
      box.appendChild(a);      /* its sub-link carries aria-current, never the feeder's own line too */
      /* the whole menu shows: a lone feeder (or the grey preview) always open, several
         feeders open the chosen one (owner, 2026-12-06) */
      if (on || list.length === 1) secsOf(d).forEach(function (s) { box.appendChild(navLink(href(d.id, s), t('s_' + s), s, 'sub' + (grey(d) ? ' ghost' : ''), on && route.sec === s)); });
    });
    /* until a feeder is linked, Poveži napravo is the one lit item */
    var pl = $('nv_pair');
    if (pl) pl.classList.toggle('lit', !devs.length);
    ACCT.forEach(function (s) {
      var a = $('nv_' + s);
      if (a) { if (!route.dev && route.sec === s) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
    });
  }
  /* The phone's bottom bar: the feeder's three sections and the account - the whole
     portal in four taps, nothing listed twice (owner, 2026-12-06). With more than one
     feeder the top bar picks which. */
  function drawTabs() {
    var bar = $('tabbar'), dev = route.dev || (devs[0] && devs[0].id) || 'preview';
    bar.textContent = '';
    bar.hidden = !!appUrl && !devs.length;
    if (appUrl) {                             /* one way back to the feeders, and where you are */
      if (devs.length) { var dv = appLink(null); dv.insertBefore(icon('over'), dv.firstChild); bar.appendChild(dv); }
    } else
    /* (2026-12-15, owner: "Napredno naj se pokaže tudi na telefonu") its own tab for the owner */
    secsOf(devById(dev)).forEach(function (s) {
      var a = el('a');
      a.href = href(dev, s);
      a.appendChild(icon(s));
      a.appendChild(el('span', '', t('s_' + s)));
      if (route.dev && route.sec === s) a.setAttribute('aria-current', 'page');
      bar.appendChild(a);
    });
    var ac = el('a', devs.length ? '' : 'lit');
    ac.href = href(null, route.dev ? lastAcct : route.sec);
    ac.appendChild(icon('acct'));
    ac.appendChild(el('span', '', t('nv_acct')));
    if (!route.dev) ac.setAttribute('aria-current', 'page');
    bar.appendChild(ac);
    var sel = $('mDev');
    if (sel) {
      sel.hidden = devs.length < 2 || !route.dev;
      sel.textContent = '';
      devs.forEach(function (d) { var o = el('option', '', devName(d)); o.value = d.id; sel.appendChild(o); });
      if (route.dev) sel.value = route.dev;
    }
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

  var lastAcct = 'pair', appUrl = null;
  function render() {
    route = parse();
    $('app').classList.remove('menu');
    if (!route.dev) lastAcct = route.sec;
    drawNav(); drawTabs(); acctSeg(); advPoll(route.dev && route.sec === 'adv');
    var acct = !route.dev;
    document.querySelectorAll('#pbody > [data-sec]').forEach(function (s) {
      s.hidden = acct ? s.getAttribute('data-sec') !== route.sec : s.getAttribute('data-sec') !== 'dev';
    });
    $('pbody').scrollTop = 0;
    if (acct) { head(t('h_' + route.sec)); return; }
    var d = devById(route.dev), days = daysFor(route.sec), key = route.dev + '|' + days, det = cache[key];
    if (d.ghost) { devHead(d, null); drawDev(d, ghostDet(days)); return; }
    devHead(d, det || anyDet(d.id));
    if (det) drawDev(d, det);
    else { var p = $('devPane'); p.textContent = ''; p.appendChild(el('p', 'empty', t('load'))); }
    var want = route.dev, sec = route.sec;
    load(route.dev, days).then(function (fresh) {
      if (!active || route.dev !== want || route.sec !== sec) return;
      if (!fresh) { if (!det) failed(); return; }
      devHead(d, fresh);
      if (!(sec !== 'over' && dirty(fresh))) drawDev(d, fresh);
    });
  }
  /* On a phone the account's three parts are a segmented control on top (the sidebar
     with them is the desktop's). */
  function acctSeg() {
    var box = $('acctSeg');
    if (!box) {
      box = el('div', 'seg acctseg');
      box.id = 'acctSeg';
      $('pbody').insertBefore(box, $('pbody').firstChild);
    }
    box.hidden = !!route.dev;
    box.textContent = '';
    if (route.dev) return;
    ACCT.forEach(function (s) {
      var b = el('button', '', t('h_' + s));
      b.type = 'button';
      b.setAttribute('aria-pressed', String(route.sec === s));
      b.addEventListener('click', function () { location.hash = href(null, s); });
      box.appendChild(b);
    });
  }
  function devHead(d, det) {
    if (d.ghost) {
      head(t('g_name') + (route.sec === 'over' ? '' : ' · ' + t('s_' + route.sec)), t('g_sub'), [t('g_chip'), '']);
      $('pRefresh').hidden = true;
      return;
    }
    var c = standing(d, det), bits = [d.id];
    if (d.fw) bits.push(t('fw').replace('%V', d.fw));
    bits.push(d.seen ? t('seen').replace('%R', ago(d.seen)) : t('never'));
    if (d.role !== 'owner') bits.push(t('member'));
    head(devName(d) + (route.sec === 'over' ? '' : ' · ' + t('s_' + route.sec)), bits.join(' · '),
         [t('st_' + c), c === 'ok' || c === 'live' ? 'ok' : c === 'late' ? 'warn' : '']);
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
    /* (2026-12-15, owner: "na vsake toliko časa skoči do konca gor") Drawn again every few
       seconds in Napredno: held at its height meanwhile, so .pbody's scroll is not cut short
       by an empty pane and the page stays where the owner was reading. */
    p.style.minHeight = p.offsetHeight + 'px';
    p.textContent = '';
    ({ over: drawOver, feed: drawFeed, dev: drawDevice, adv: drawAdv })[route.sec](p, d, det);
    if (grey(d)) ghostify(p, d);
    else if (!d.seen) {                       /* linked, not heard from yet: live, with a word on top */
      var note = el('div', 'card lit ghostnote');
      note.appendChild(el('p', '', t('g_wait')));
      p.insertBefore(note, p.firstChild);
    }
    p.style.minHeight = '';
  }
  /* Everything drawn goes grey and still (only the range and settings tabs still switch);
     on top, lit, what to do next. */
  function ghostify(p, d) {
    var body = el('div', 'ghostbody'), note = el('div', 'card lit ghostnote');
    while (p.firstChild) body.appendChild(p.firstChild);
    body.setAttribute('aria-disabled', 'true');
    body.querySelectorAll('button, input, select, textarea').forEach(function (x) {
      if (!x.closest('.seg') || x.closest('.segf')) { x.disabled = true; x.tabIndex = -1; }
    });
    note.appendChild(el('p', '', d.ghost ? t('g_note') : oldFw(d) ? t('a_old') : t('g_wait')));
    if (d.ghost) { var go = el('a', 'btn sm', t('g_go')); go.href = href(null, 'pair'); note.appendChild(go); }
    p.appendChild(note);
    p.appendChild(body);
  }
  function redraw() { if (!active || !route.dev) return; var det = cache[route.dev + '|' + daysFor(route.sec)]; if (det) drawDev(devById(route.dev), det); }

  /* ---------- Pregled: the state on top, then commands, charts and events ---------- */
  function alertBox(kind, text) {
    var a = el('div', 'alert ' + kind);
    a.appendChild(icon(kind === 'ok' ? 'ok' : 'warn'));
    a.appendChild(el('span', '', text));
    return a;
  }
  function tile(k, v, unit, sub, pct, small) {
    var b = el('div', 'tile'), vv = el('div', 'v' + (small ? ' sm' : ''), v);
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
    var s = det.state || {}, v = function (k) { return typeof s[k] === 'number' ? s[k] : null; };
    /* 1. at a glance (owner: "first and on top: battery, signal, status") */
    var c = d.ghost ? 'new' : standing(d, det), nc = nextCall(d, det), tl = el('div', 'tiles2'), last = lastOf(det, 'feed'), next = t('none');
    if (s['sched.enabled'] === false) next = t('next_off');
    else if (v('next.at')) next = when(v('next.at'));
    else if (s['sched.mode'] === 'dusk') next = t('next_dusk').replace('%O', duskText(v('sched.dusk_offset_min') || 0));
    else if (typeof s['sched.time_local'] === 'string') next = t('next_fixed').replace('%T', s['sched.time_local']);
    tl.appendChild(tile(t('t_state'), t('st_' + c), '', !d.seen ? t('never') : t('seen').replace('%R', ago(d.seen)) +
                        (nc && c !== 'live' ? ' · ' + t('nx_call').replace('%T', when(nc, false)) : ''), null, true));
    tl.appendChild(tile(t('t_batt'), v('batt.pct') !== null ? num(v('batt.pct')) : t('none'), v('batt.pct') !== null ? '%' : '',
                        v('batt.v') !== null ? t('b_v').replace('%V', num(v('batt.v'), 2)) : '', v('batt.pct')));
    tl.appendChild(tile(t('t_sig'), v('sig.pct') !== null ? num(v('sig.pct')) : t('none'), v('sig.pct') !== null ? '%' : '',
                        typeof s['sig.op'] === 'string' ? s['sig.op'] : '', v('sig.pct')));
    tl.appendChild(tile(t('t_feed'), v('feed.pct') !== null ? num(v('feed.pct')) : t('none'), v('feed.pct') !== null ? '%' : '', '', v('feed.pct')));
    tl.appendChild(tile(t('t_next'), next, '', '', null, true));
    tl.appendChild(tile(t('t_last'), last ? when(last.t) : t('none'), '', last ? num(feedSecsOf(last), 1) + ' s · ' + t('w_' + (last.d.why || 'sched')) : '', null, true));
    p.appendChild(tl);
    /* 2. what needs a hand */
    if (d.seen) {
      var al = el('div', 'alerts');
      if (s['calib.motor_stuck']) al.appendChild(alertBox('bad', t('a_jam')));
      if (s['feed.empty_lock']) al.appendChild(alertBox('bad', t('a_empty')));
      if (v('calib.short_want_mv')) al.appendChild(alertBox('warn', t('a_short').replace('%W', num(v('calib.short_want_mv') / 1000, 1))
                                                                          .replace('%G', num((v('calib.short_got_mv') || 0) / 1000, 1))));
      if (v('batt.pct') !== null && v('batt.pct') < 20) al.appendChild(alertBox('warn', t('a_batt').replace('%P', num(v('batt.pct')))));
      if (c === 'late') al.appendChild(alertBox('warn', t('a_late').replace('%R', ago(d.seen))));
      if (al.childNodes.length) p.appendChild(al);
    }
    /* 3. commands */
    var cc = el('div', 'card');
    cc.appendChild(el('h2', '', t('act_h')));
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
      cc.appendChild(acts);
      if (s['calib.motor_stuck']) cc.appendChild(el('p', 'msg err', t('act_jam')));
      cc.appendChild(el('p', 'small', t('act_note').replace('%M', syncMin(det)) + (fwAtLeast(d, '3.1.3') ? ' ' + t('p_sms') : '')));
    } else cc.appendChild(el('p', 'small', t('act_member')));
    var msg = el('p', 'msg');
    msg.id = 'cmdMsg';
    msg.setAttribute('role', 'status');
    cc.appendChild(msg);
    cc.appendChild(cmdRows(d, det));
    p.appendChild(cc);
    /* 4. over time: one range for every chart */
    var hh = el('div', 'histhead');
    hh.appendChild(el('h2', '', t('hist_h')));
    rangeSeg(hh, 'over');
    p.appendChild(hh);
    feedChart(p, d, det);
    battChart(p, det);
    levelChart(p, det);
    /* 5. events */
    var e = el('div', 'card'), ul = el('ul', 'rows'), evs = det.log.slice(-10).reverse();
    e.appendChild(el('h2', '', t('ev_h')));
    evs.forEach(function (x) {
      var li = el('li');
      li.appendChild(el('span', 'when', when(x.t)));
      li.appendChild(el('span', 'grow', (t('e_' + x.k) !== 'e_' + x.k ? t('e_' + x.k) : x.k) + (x.k === 'feed' ? ' · ' + t('w_' + (x.d.why || 'sched')) : '')));
      if (x.k === 'feed') li.appendChild(endChip(x));
      ul.appendChild(li);
    });
    e.appendChild(evs.length ? ul : el('p', 'small', t('ev_none')));
    p.appendChild(e);
  }
  function feedChart(p, d, det) {
    var g10 = gramsOf(d, det), days = det.days, feeds = det.log.filter(function (x) { return x.k === 'feed'; });
    var start0 = new Date(); start0.setHours(0, 0, 0, 0);
    var first = Math.floor(start0.getTime() / 1000) - (days - 1) * 86400, buckets = [], total = 0, n = 0;
    for (var i = 0; i < days; i++) {
      var ds = new Date((first + i * 86400 + 43200) * 1000); ds.setHours(0, 0, 0, 0);
      buckets.push({ x: Math.floor(ds.getTime() / 1000), y: 0, n: 0 });
    }
    feeds.forEach(function (x) {
      var k = Math.floor((x.t - first) / 86400);
      if (k < 0 || k >= days) return;
      var fs = feedSecsOf(x);
      buckets[k].y += g10 ? fs * g10 / 10 / 1000 : fs;
      buckets[k].n++;
      total += fs; n++;
    });
    buckets.forEach(function (b) {
      b.tipX = dayLabel(b.x);
      b.tip = (g10 ? num(b.y, 2) + ' kg' : num(b.y, 1) + ' s') + ' · ' + b.n + '×';
    });
    var amount = g10 ? num(total * g10 / 10 / 1000, 1) + ' kg' : t('f_sum_s').replace('%S', num(total, 0));
    chart(p, { title: g10 ? t('f_chart') : t('f_chart_s'), sub: t('f_sum').replace('%N', n).replace('%A', amount), kind: 'bar',
               pts: n ? buckets : [], x0: first, x1: first + days * 86400, step: 86400, empty: t('f_none'),
               fmtY: function (y, dc) { return num(y, dc); } });
  }
  function battChart(p, det) {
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
  }
  function levelChart(p, det) {
    var lv = det.samples.filter(function (r) { return r[3] != null; }).map(function (r) {
      return { x: r[0], y: r[3], tipX: when(r[0]), tip: num(r[3]) + ' %' };
    });
    chart(p, { title: t('f_level'), kind: 'line', pts: lv, x0: nowS() - det.days * 86400, x1: nowS(), yMax: 100, gap: gapFor(det.days),
               empty: t('b_none'), fmtY: function (y) { return num(y) + ' %'; } });
  }
  function gramsOf(d, det) { return d.prefs && typeof d.prefs.g_per_10s === 'number' ? d.prefs.g_per_10s : (det.prefs && det.prefs.g_per_10s) || null; }
  function endChip(x) {
    var end = x.d.end || 'ok', k = { ok: 'ok', jam: 'bad', batt: 'warn', cut: 'warn' }[end] || '';
    return el('span', 'chip ' + k, (num(feedSecsOf(x), 1) + ' s · ') + (t('x_' + end) !== 'x_' + end ? t('x_' + end) : end));
  }
  function cmdName(c) {
    if (c.c === 'feed.now') return c.a && c.a.s ? t('c_feed').replace('%S', c.a.s) : t('c_feednow');
    var a = c.a || {};
    if (c.c === 'fw.update') return t('c_upd').replace('%V', a.v || '');
    if (c.c === 'log.get') return a.k === 'ls' ? t('c_ls') : a.k === 'file' ? t('c_file').replace('%F', a.f) : t('c_log');
    if (c.c === 'live') return a.m ? t('c_live').replace('%M', a.m) : t('c_liveoff');
    return t({ 'feed.stop': 'c_stop', 'gnss.fix': 'c_fix', sync: 'c_sync', 'sys.reboot': 'c_boot' }[c.c] || c.c);
  }
  /* (2026-12-14, owner: "Nahrani 3 s - NI USPELO", with nothing to say why) The feeder sends
     why in done (firmware 3.1 cloud.cpp addDone, at most 23 characters, English) and the
     Worker keeps it as result - it was never shown. A jammed feeder answers
     "motor is flagged JAMMED": every feeding is refused until the jam flag is cleared. */
  var CMD_WHY = [[/^motor is flagged jam/i, 'w_jam'], [/^battery/i, 'w_batt'], [/^(motor is already|another feed)/i, 'w_busy'],
                 [/^motor driver/i, 'w_driver'], [/^expired/i, 'w_expired'], [/^no end of the run/i, 'w_noend'],
                 [/^gnss_off/i, 'w_gnss'], [/^busy/i, 'w_busy2'], [/^unknown/i, 'w_unknown'], [/^refused/i, 'w_refused'],
                 /* firmware 3.2 (cloud.cpp fwStart/fwFail/fwBootReport): the update over mobile data */
                 [/^older/i, 'w_older'], [/^rolled back/i, 'w_rolled'], [/^dl stall/i, 'w_stall'], [/^self-test running/i, 'w_selftest'],
                 [/^an update runs/i, 'w_update'], [/^failed its test before/i, 'w_failedbefore'], [/^update in the app/i, 'w_app'],
                 [/^no file/i, 'w_nofile'], [/^too slow/i, 'w_slow'], [/^too big/i, 'w_bigfw']];
  /* a command's status chip and the reason under it: ČAKA / POSLANO / IZVEDENO / POTEKLO / NAPAKA */
  /* fwjob (optional): the detail's fwjob - an update the feeder is downloading shows how far */
  function cmdState(c, fwjob, fw) {
    var r = typeof c.result === 'string' ? c.result.trim() : '', why = '';
    if (c.status === 'fail') {
      why = r ? r : t('w_none');
      for (var i = 0; i < CMD_WHY.length; i++) if (CMD_WHY[i][0].test(r)) {
        /* (2026-12-15) 3.2.0-3.2.2 slept before the restart: "rolled back" was "never started" (worker.js FW_SLEPT_BEFORE_RESTART) */
        var wk = CMD_WHY[i][1] === 'w_rolled' && /^3\.2\.[0-2]$/.test(fw || '') ? 'w_slept' : CMD_WHY[i][1];
        why = t(wk).replace('%P', (/\d+%/.exec(r) || [''])[0]); break;
      }
    } else if (c.status === 'expired') why = r ? t('w_expired') : t('w_late');
    var label = t('cs_' + c.status);
    if (c.status === 'ok' && /^\d+ s$/.test(r)) label += ' · ' + r;
    /* 3.2: now 3.2.1, 12 KB -> 3 KB, live 15 min, restarting - the feeder's own words */
    else if (c.status === 'ok' && r && /^(fw\.update|log\.get|live|sys\.reboot)$/.test(c.c)) label += ' · ' + r;
    var dl = c.c === 'fw.update' && c.status === 'sent' ? fwPct(fwjob, c) : null;
    if (dl !== null) label = t('cs_dl').replace('%P', dl);
    return { label: label, cls: { ok: 'ok', fail: 'bad', expired: 'warn', wait: 'warn', sent: 'warn' }[c.status] || '', why: why };
  }
  function cmdRows(d, det) {
    var ul = el('ul', 'rows');
    (det.cmds || []).slice(0, 5).forEach(function (c) {
      var li = el('li'), st = cmdState(c, det.fwjob, d.fw), nm = el('span', 'grow', cmdName(c));
      li.appendChild(el('span', 'when', when(c.created)));
      var why = st.why || waitText(c, d, det);
      if (why) nm.appendChild(el('small', 'why' + (c.status === 'wait' || c.status === 'sent' ? ' soft' : ''), why));
      li.appendChild(nm);
      li.appendChild(el('span', 'chip ' + st.cls, st.label));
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
  /* (2026-12-15, owner: "določeni gumbi ne naredijo ničesar") A button's answer stands next to
     it (slot) and outlives the page's redraws for 15 min; without a slot, #cmdMsg as before. */
  var notes = {};
  function note(slot, dev, txt, cls) { notes[slot] = { dev: dev, txt: txt, cls: cls, t: nowS() }; }
  function noteEl(slot, d) {
    var n = notes[slot], m = el('p', 'msg');
    m.setAttribute('role', 'status');
    m.setAttribute('data-slot', slot);
    if (n && n.dev === d.id && nowS() - n.t < 900) { m.textContent = n.txt; m.className = 'msg ' + n.cls; }
    return m;
  }
  function showNote(slot) {
    var n = notes[slot], m = document.querySelector('.msg[data-slot="' + slot + '"]');
    if (m && n) { m.textContent = n.txt; m.className = 'msg ' + n.cls; }
  }
  /* "Naročeno ob 12:40. Krmilnik ukaz izvede ob naslednjem stiku (predvidoma ob 12:55)." */
  function queuedText(d, det) {
    var nc = nextCall(d, det);
    var tail = nc ? t('q_next').replace('%T', when(nc, false)) : t('q_next0').replace('%M', syncMin(det));
    return t('q_sent').replace('%T', when(nowS(), false)).replace('%N', tail) + (fwAtLeast(d, '3.2.3') ? t('q_sleep') : '');
  }
  function cmd(d, c, a, btn, slot) {
    btn.disabled = true;
    api('POST', '/api/device/' + d.id + '/cmd', { c: c, a: a }).then(function (r) {
      btn.disabled = false;
      var m = $('cmdMsg');
      if (r.status === 401) return signedOut();
      if (r.status === 200) {
        patchAll(d.id, function (x) { x.cmds = r.body.cmds; });
        if (slot) note(slot, d.id, queuedText(d, cache[d.id + '|' + daysFor(route.sec)]), 'ok');
        redraw();
        if (slot) return showNote(slot);
        m = $('cmdMsg');
        if (m) { m.textContent = t('sent_ok'); m.className = 'msg ok'; }
        return;
      }
      var why = r.body && r.body.error === 'queue' ? t('q_full') : r.body && r.body.error === 'fw' ? t('q_fw').replace('%V', r.body.need || '') : t('save_err');
      if (slot) { note(slot, d.id, why, 'err'); return showNote(slot); }
      if (m) { m.textContent = why; m.className = 'msg err'; }
    }, function () {
      btn.disabled = false;
      if (slot) { note(slot, d.id, t('save_err'), 'err'); showNote(slot); }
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
    var none = !o.pts.length;           /* no data: the frame and axes all the same, the words in the middle */
    var W = Math.max(280, box.clientWidth - 28), H = 220, L = 46, R = 12, TP = 12, B = 26;
    var pw = W - L - R, ph = H - TP - B, ystep = o.yMax ? o.yMax / 4 : none ? 1 : niceStep(Math.max.apply(null, o.pts.map(function (q) { return q.y || 0; })) / 4);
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
    if (none) {
      var nt = sv('text', { x: L + pw / 2, y: TP + ph / 2 + 5, 'text-anchor': 'middle', 'class': 'nodata' });
      nt.textContent = o.empty;
      s.appendChild(nt);
      box.appendChild(s);
      return;
    }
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

  function gapFor(days) { return days <= 7 ? 3 * 3600 : days <= 31 ? 6 * 3600 : days <= 120 ? 18 * 3600 : 3 * 86400; }

  /* ---------- settings: Hranjenje and Naprava ----------
     Sliders as in the feeder app (one gesture, gloves, dark field). What may change
     from afar is the Worker's CLOUD_CFG; VALID repeats its checks so a value the
     feeder would refuse is caught here first. Never from afar: phone numbers, PIN,
     WiFi, calibration (a mistake must not stop the feeding). */
  var intIn = function (lo, hi, st) { return function (v) { return typeof v === 'number' && Math.round(v) === v && v >= lo && v <= hi && (v - lo) % (st || 1) === 0; }; };
  var isB = function (v) { return typeof v === 'boolean'; };
  var VALID = {
    'sched.enabled': isB, 'sched.mode': function (v) { return v === 'fixed' || v === 'dusk'; },
    'sched.time_local': function (v) { return typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v); },
    'sched.dusk_offset_min': intIn(-360, 360), 'sched.run_ms': intIn(1000, 20000, 1000), 'motor.speed_pct': intIn(0, 100),
    'sms.alert_level': intIn(0, 3), 'sms.alert_level_others': intIn(0, 3), 'sms.day_cap': intIn(5, 50, 5),
    'sys.name': function (v) { return typeof v === 'string' && v === v.trim() && new TextEncoder().encode(v).length <= 32 && !/[\u0000-\u001f\u007f]/.test(v); },
    'gnss.enabled': isB, 'geo.enabled': isB, 'geo.radius_m': intIn(10, 2000), 'pwr.mode': intIn(0, 2),
    'cloud.sync_min': intIn(15, 1440), 'cloud.share_pos': isB, 'log.cloud_lvl': intIn(0, 4)
  };
  var LV = [[0, 'o_lvl0'], [1, 'o_lvl1'], [2, 'o_lvl2'], [3, 'o_lvl3']];
  var SYNC_OPTS = [15, 30, 60, 120, 240, 720, 1440];
  function lbl(k) { return t('k_' + k.replace(/\./g, '_')); }
  function cfgVal(det, k) {
    var c = det.cfg || {}, s = det.state || {};
    if (c.pending && c.pending.indexOf(k) >= 0) return c.want[k];
    if (Object.prototype.hasOwnProperty.call(s, k)) return s[k];
    return c.want ? c.want[k] : undefined;
  }
  function changed(det) { return Object.keys(edit).filter(function (k) { return edit[k] !== cfgVal(det, k); }); }
  function dirty(det) { return editDev === det.id && changed(det).length > 0; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function hm(min) {
    var a = Math.abs(min), h = Math.floor(a / 60), m = a % 60;
    return h ? h + ' h' + (m ? ' ' + m + ' min' : '') : m + ' min';
  }
  function duskText(o) { return o === 0 ? t('sk_at') : (o < 0 ? t('sk_before') : t('sk_after')).replace('%T', hm(o)); }
  function syncText(m) { return m >= 1440 ? t('o_day') : m >= 60 ? t('o_h').replace('%H', m / 60) : t('o_min').replace('%M', m); }

  /* The sky over the feeder (owner, 2026-12-06). Since 2026-12-14 (owner: "the moon and the
     sun move wrong - full moon, eclipse, every transition tied to the place and the time") it
     is the real sky: at the moment of the next feed - a fixed time of day, or dusk plus the
     offset, counted exactly as the feeder counts it (dusk.cpp) - the sun and the moon stand
     where they will be over the feeder (its shared GNSS position, else Ljubljana, the
     firmware's DUSK_FALLBACK), the moon in its real phase with the lit side towards the sun.
     A full moon lights the night and dims the stars, a new moon is not drawn, an eclipse of
     the moon (Earth's shadow, copper red) or of the sun (the moon in front of it) is drawn as
     one. Low-precision formulas (Meeus, Astronomical Algorithms, ch. 25 and the largest terms
     of ch. 47): the sun to ~0.01 deg, the moon to ~0.2 deg - plenty for a 320 px picture.
     The view faces south: east on the left, west on the right, north at both edges. */
  var SKYC = { day: ['#3B6EA5', '#A9CBE3'], gold: ['#4F6A9C', '#F1C27D'], set: ['#3A3D78', '#EE8A4E'],
               dusk: ['#1C2352', '#7A4566'], night: ['#060B20', '#15224A'], moon: ['#1A2A57', '#3A5584'] };
  function rgbOf(c) {
    if (c.charAt(0) === '#') return [1, 3, 5].map(function (i) { return parseInt(c.substr(i, 2), 16); });
    return c.replace(/[^\d,]/g, '').split(',').map(Number);
  }
  function mixC(a, b, f) {
    var x = rgbOf(a), y = rgbOf(b);
    return 'rgb(' + x.map(function (q, i) { return Math.round(q + (y[i] - q) * f); }).join(',') + ')';
  }
  function clamp01(x) { return Math.max(0, Math.min(1, x)); }
  /* the sky's two colours (top, horizon) for a sun altitude in degrees */
  function skyCols(alt) {
    var pick = function (a, b, f) { f = clamp01(f); return [mixC(SKYC[a][0], SKYC[b][0], f), mixC(SKYC[a][1], SKYC[b][1], f)]; };
    if (alt >= 10) return pick('gold', 'day', 1);
    if (alt >= 0) return pick('gold', 'day', alt / 10);
    if (alt >= -6) return pick('set', 'gold', (alt + 6) / 6);
    if (alt >= -12) return pick('dusk', 'set', (alt + 12) / 6);
    return pick('night', 'dusk', (alt + 18) / 6);
  }

  var RAD = Math.PI / 180, SKYPOS = [46.0569, 14.5058];
  function sinD(x) { return Math.sin(x * RAD); }
  function cosD(x) { return Math.cos(x * RAD); }
  function skyPos(d) {
    if (d && d.pos) return d.pos;
    for (var i = 0; i < devs.length; i++) if (devs[i].pos) return devs[i].pos;
    return SKYPOS;
  }
  function jd2k(ms) { return (ms - 946728000000) / 864e5; }          /* days from 2000-01-01 12:00 UT */
  function sunEcl(d) {                                                 /* ecliptic, of date; km */
    var M = 357.52911 + 0.98560028 * d;
    return { l: 280.46646 + 0.98564736 * d + 1.914602 * sinD(M) + 0.019993 * sinD(2 * M) + 0.000289 * sinD(3 * M) - 0.00569,
             b: 0, r: 149598000 };
  }
  function moonEcl(d) {
    var L = 218.3164477 + 13.17639648 * d, D = 297.8501921 + 12.19074912 * d, M = 357.5291092 + 0.98560028 * d,
        m = 134.9633964 + 13.06499295 * d, F = 93.2720950 + 13.22935024 * d;
    return {
      l: L + 6.288774 * sinD(m) + 1.274027 * sinD(2 * D - m) + 0.658314 * sinD(2 * D) + 0.213618 * sinD(2 * m)
         - 0.185116 * sinD(M) - 0.114332 * sinD(2 * F) + 0.058793 * sinD(2 * D - 2 * m) + 0.057066 * sinD(2 * D - M - m)
         + 0.053322 * sinD(2 * D + m) + 0.045758 * sinD(2 * D - M) - 0.040923 * sinD(M - m) - 0.034720 * sinD(D)
         - 0.030383 * sinD(M + m),
      b: 5.128122 * sinD(F) + 0.280602 * sinD(m + F) + 0.277693 * sinD(m - F) + 0.173237 * sinD(2 * D - F)
         + 0.055413 * sinD(2 * D - m + F) + 0.046271 * sinD(2 * D - m - F) + 0.032573 * sinD(2 * D + F),
      r: 385000.56 - 20905.355 * cosD(m) - 3699.111 * cosD(2 * D - m) - 2955.968 * cosD(2 * D) - 569.925 * cosD(2 * m)
    };
  }
  function toEq(e, d) {
    var eps = (23.4393 - 0.0000004 * d) * RAD, l = e.l * RAD, b = e.b * RAD;
    return { ra: Math.atan2(Math.sin(l) * Math.cos(eps) - Math.tan(b) * Math.sin(eps), Math.cos(l)),
             dec: Math.asin(Math.sin(b) * Math.cos(eps) + Math.cos(b) * Math.sin(eps) * Math.sin(l)) };
  }
  function toHz(q, d, pos) {                                           /* altitude, azimuth from north via east; deg */
    var H = (280.46061837 + 360.98564736629 * d + pos[1]) * RAD - q.ra, ph = pos[0] * RAD;
    return { alt: Math.asin(Math.sin(ph) * Math.sin(q.dec) + Math.cos(ph) * Math.cos(q.dec) * Math.cos(H)) / RAD,
             az: Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(ph) - Math.tan(q.dec) * Math.cos(ph)) / RAD + 180 };
  }
  /* bearing on the sky from a to b, 0 = straight up, 90 = towards higher azimuth */
  function bearing(a, b) {
    var dz = b.az - a.az;
    return Math.atan2(sinD(dz) * cosD(b.alt), cosD(a.alt) * sinD(b.alt) - sinD(a.alt) * cosD(b.alt) * cosD(dz)) / RAD;
  }
  function skyAt(ms, pos) {
    var d = jd2k(ms), se = sunEcl(d), me = moonEcl(d);
    var sun = toHz(toEq(se, d), d, pos), moon = toHz(toEq(me, d), d, pos);
    var par = Math.asin(6378.14 / me.r) / RAD;                        /* the moon's parallax, ~0.95 deg */
    moon.alt -= par * cosD(moon.alt);                                  /* as seen from the ground */
    var el = Math.acos(cosD(me.b) * cosD(me.l - se.l)) / RAD;          /* elongation, 0 new .. 180 full */
    var inc = Math.atan2(se.r * sinD(el), me.r - se.r * cosD(el)) / RAD;
    var sm = 0.2725 * par, ss = 0.2666;                                /* half-diameters, deg */
    var cs = sinD(sun.alt) * sinD(moon.alt) + cosD(sun.alt) * cosD(moon.alt) * cosD(sun.az - moon.az);
    return { sun: sun, moon: moon, frac: (1 + cosD(inc)) / 2, sm: sm, ss: ss,
             shadow: 180 - el, umbra: 1.02 * (par + 0.0024 - ss), pen: 1.02 * (par + 0.0024 + ss),
             sepSun: Math.acos(Math.max(-1, Math.min(1, cs))) / RAD };
  }
  /* dusk.cpp civilDuskEpochForDay for the UTC day of ms, without the offset; ms */
  function fwDusk(ms, pos) {
    var day = Math.floor(ms / 864e5), y = new Date(day * 864e5).getUTCFullYear();
    var doy = day - Math.floor(Date.UTC(y, 0, 1) / 864e5), dec = -23.44 * cosD(360 / 365 * (doy + 10));
    var c = Math.max(-0.9999, Math.min(0.9999, (sinD(-6) - sinD(pos[0]) * sinD(dec)) / (cosD(pos[0]) * cosD(dec))));
    return day * 864e5 + (12 - pos[1] / 15) * 36e5 + Math.acos(c) / RAD / 15 * 36e5;
  }

  var skyN = 0, STARS = [[22, 14], [48, 30], [70, 10], [104, 24], [131, 8], [158, 34], [176, 16], [212, 9], [236, 28], [262, 14], [289, 33], [305, 12], [88, 44], [196, 46], [120, 52], [250, 50]];
  function sky(kind, pos) {
    var id = 'sky' + (++skyN), H0 = 94, MR = 9, SR = 11;
    var s = sv('svg', { viewBox: '0 0 320 120', 'class': 'sky', 'aria-hidden': 'true', preserveAspectRatio: 'xMidYMid slice' });
    var defs = sv('defs', {}), g = sv('linearGradient', { id: id, x1: 0, y1: 0, x2: 0, y2: 1 }), s0 = sv('stop', { offset: '0' }), s1 = sv('stop', { offset: '1' });
    var clip = sv('clipPath', { id: id + 'm' }), clipS = sv('clipPath', { id: id + 's' });
    clip.appendChild(sv('circle', { r: MR })); clipS.appendChild(sv('circle', { r: SR }));
    g.appendChild(s0); g.appendChild(s1); defs.appendChild(g); defs.appendChild(clip); defs.appendChild(clipS); s.appendChild(defs);
    s.appendChild(sv('rect', { x: 0, y: 0, width: 320, height: 120, fill: 'url(#' + id + ')' }));
    var stars = sv('g', {});
    STARS.forEach(function (q, i) { stars.appendChild(sv('circle', { cx: q[0], cy: q[1], r: i % 3 ? 0.9 : 1.4, fill: '#FFF8E7' })); });
    s.appendChild(stars);
    /* the moon: a glow that grows towards full, the dark disc, the lit part, Earth's shadow */
    var moon = sv('g', {}), mHalo = sv('circle', { r: MR, fill: '#F3EBD3' }), mDark = sv('circle', { r: MR, fill: '#8C93A8' });
    var mLit = sv('path', { fill: '#F3EBD3' }), mSh = sv('g', { 'clip-path': 'url(#' + id + 'm)' });
    var mPen = sv('circle', { fill: '#3A1A10', opacity: 0.22 }), mUmb = sv('circle', { fill: '#7A2E1A', opacity: 0.88 });
    mSh.appendChild(mPen); mSh.appendChild(mUmb);
    moon.appendChild(mHalo); moon.appendChild(mDark); moon.appendChild(mLit); moon.appendChild(mSh);
    s.appendChild(moon);
    var sun = sv('g', {}), sGlow = sv('circle', { r: 22, fill: '#FFD27A' }), sDisc = sv('circle', { r: SR, fill: '#FFD27A' });
    var sEcl = sv('circle', { fill: '#1B2238', 'clip-path': 'url(#' + id + 's)' });     /* only where it covers the sun */
    sun.appendChild(sGlow); sun.appendChild(sDisc); sun.appendChild(sEcl);
    s.appendChild(sun);
    s.appendChild(sv('path', { d: 'M0 98 Q40 86 84 93 T170 90 T252 92 T320 89 V120 H0Z', fill: '#16251A' }));
    s.appendChild(sv('path', { d: 'M0 106 Q60 96 120 104 T236 101 T320 104 V120 H0Z', fill: '#0D160F' }));
    /* a few spruces on the ridge */
    [[30, 95], [44, 93], [228, 94], [262, 93], [276, 95]].forEach(function (q) {
      s.appendChild(sv('path', { d: 'M' + q[0] + ' ' + (q[1] - 16) + 'l6 16h-12z', fill: '#0D160F' }));
    });
    /* when the picture is, and a word for a full moon, a new moon or an eclipse */
    var txt = { fill: '#FFFFFF', 'font-size': 9, 'font-family': 'system-ui,sans-serif', 'paint-order': 'stroke',
                stroke: 'rgba(0,0,0,.35)', 'stroke-width': 2 };
    var tWhen = sv('text', txt), tWhat = sv('text', txt);
    tWhen.setAttribute('x', 8); tWhen.setAttribute('y', 14);
    tWhat.setAttribute('x', 312); tWhat.setAttribute('y', 14); tWhat.setAttribute('text-anchor', 'end');
    s.appendChild(tWhen); s.appendChild(tWhat);

    var X = function (az) { return 160 + (az - 180) * 150 / 180; }, Y = function (alt) { return H0 - alt * 1.3; };
    function paint(ms) {
      var k = skyAt(ms, pos), sa = k.sun.alt, ma = k.moon.alt, f = k.frac;
      var dark = clamp01(-sa / 12);                                    /* 0 day .. 1 night */
      /* Earth's shadow on the moon: 0 none .. 1 the whole disc in the umbra */
      var umb = clamp01((k.umbra + k.sm - k.shadow) / (2 * k.sm)), pen = clamp01((k.pen + k.sm - k.shadow) / (2 * k.sm));
      /* the moon in front of the sun: 0 none .. 1 covered */
      var ecl = k.sepSun < k.ss + k.sm && sa > -3 ? clamp01((k.ss + k.sm - k.sepSun) / (2 * k.ss)) : 0;
      var showMoon = (f >= 0.03 || umb > 0) && ma > -4;
      /* the full moon lights the night sky (less in Earth's shadow) */
      var lit = showMoon ? f * f * clamp01(ma / 15) * clamp01((-sa - 4) / 6) * (1 - 0.85 * umb) : 0;
      var c = skyCols(sa);
      if (lit > 0) c = [mixC(c[0], SKYC.moon[0], lit * 0.6), mixC(c[1], SKYC.moon[1], lit * 0.6)];
      if (ecl > 0.6) { var e3 = Math.pow((ecl - 0.6) / 0.4, 2); c = [mixC(c[0], SKYC.night[0], e3 * 0.85), mixC(c[1], SKYC.dusk[1], e3 * 0.7)]; }
      s0.setAttribute('stop-color', c[0]); s1.setAttribute('stop-color', c[1]);
      stars.setAttribute('opacity', clamp01((-sa - 6) / 8) * (1 - 0.7 * lit) + (ecl > 0.95 ? 0.5 : 0));

      sun.setAttribute('transform', 'translate(' + X(k.sun.az).toFixed(1) + ',' + Y(sa).toFixed(1) + ')');
      sun.setAttribute('opacity', sa > -12 ? 1 : 0);
      sDisc.setAttribute('fill', mixC('#FF8A3D', '#FFD27A', clamp01((sa + 2) / 12)));
      sGlow.setAttribute('fill', mixC('#FF8A3D', '#FFD27A', clamp01((sa + 2) / 12)));
      sGlow.setAttribute('opacity', 0.3 * clamp01((sa + 10) / 10) * (1 - 0.8 * ecl));
      if (ecl > 0) {
        var kS = SR / k.ss, bs = bearing(k.sun, k.moon), dd = k.sepSun * kS;
        sEcl.setAttribute('r', (k.sm * kS).toFixed(1));
        sEcl.setAttribute('cx', (sinD(bs) * dd).toFixed(1)); sEcl.setAttribute('cy', (-cosD(bs) * dd).toFixed(1));
        sEcl.setAttribute('fill', c[0]);
        sEcl.setAttribute('display', 'inline');
      } else sEcl.setAttribute('display', 'none');

      if (showMoon) {
        /* lit part towards +x, then the group turns it towards the sun */
        var bm = bearing(k.moon, k.sun), rot = Math.atan2(-cosD(bm), sinD(bm)) / RAD, a = MR * Math.abs(1 - 2 * f);
        mLit.setAttribute('d', 'M0 ' + -MR + 'A' + MR + ' ' + MR + ' 0 0 1 0 ' + MR + 'A' + a.toFixed(2) + ' ' + MR + ' 0 0 ' + (f < 0.5 ? 0 : 1) + ' 0 ' + -MR + 'Z');
        mLit.setAttribute('fill', mixC('#F3EBD3', '#C9A88A', 0.45 * pen));
        mDark.setAttribute('opacity', 0.08 + 0.3 * dark);
        mHalo.setAttribute('r', (MR + 4 + 18 * f * f).toFixed(1));
        mHalo.setAttribute('opacity', (0.2 * f * f * dark * (1 - 0.8 * umb)).toFixed(3));
        if (pen > 0) {
          var kM = MR / k.sm;
          mUmb.setAttribute('cx', (-k.shadow * kM).toFixed(1)); mUmb.setAttribute('r', (k.umbra * kM).toFixed(1));
          mPen.setAttribute('cx', (-k.shadow * kM).toFixed(1)); mPen.setAttribute('r', (k.pen * kM).toFixed(1));
          mSh.setAttribute('display', 'inline');
        } else mSh.setAttribute('display', 'none');
        moon.setAttribute('transform', 'translate(' + X(k.moon.az).toFixed(1) + ',' + Y(ma).toFixed(1) + ') rotate(' + rot.toFixed(1) + ')');
        moon.setAttribute('opacity', (0.55 + 0.45 * dark).toFixed(2));
        moon.setAttribute('display', 'inline');
      } else moon.setAttribute('display', 'none');

      var dt = new Date(ms), day = '';
      try { day = dt.toLocaleDateString(LOC[lang], { weekday: 'short', day: 'numeric', month: 'numeric' }); } catch (e) { day = ''; }
      tWhen.textContent = day + ' ' + pad2(dt.getHours()) + ':' + pad2(dt.getMinutes());
      tWhat.textContent = ecl > 0 ? t('sky_secl') : umb > 0 ? t('sky_lecl') : f > 0.97 ? t('sky_full') : f < 0.03 ? t('sky_new') : '';
    }
    var now = Date.now(), duskA = fwDusk(now, pos), duskB = fwDusk(now + 864e5, pos);
    return { el: s, set: kind === 'dusk' ? function (o) {             /* o: minutes from dusk */
      var at = duskA + o * 6e4;
      paint(at > now ? at : duskB + o * 6e4);                          /* the next one, as nextDuskEpoch */
    } : function (m) {                                                  /* m: minutes of the day */
      var x = new Date(now);
      x.setHours(Math.floor(m / 60), m % 60, 0, 0);
      if (x.getTime() <= now) x.setDate(x.getDate() + 1);
      paint(x.getTime());
    } };
  }

  /* one setting: switch, choice, slider (plain, stepped, sky) or text */
  function field(f, ctx) {
    var k = f[0], type = f[1], o = f[2] || {}, box = el('div', 'fld'), v = ctx.cur(k), id = 'f_' + k.replace(/\./g, '_');
    if (type === 'sw') {
      var lab = el('label', 'sw'), cb = el('input');
      cb.type = 'checkbox'; cb.id = id; cb.checked = v === true;
      cb.addEventListener('change', function () { ctx.set(k, cb.checked); });
      lab.appendChild(cb); lab.appendChild(el('span', '', lbl(k)));
      box.appendChild(lab); ctx.ctl(cb);
    } else if (type === 'seg') {
      box.appendChild(el('div', 'flab', lbl(k)));
      var seg = el('div', 'seg segf');
      seg.setAttribute('role', 'group');
      seg.setAttribute('aria-label', lbl(k));
      o.opts.forEach(function (op) {
        var b = el('button', '', t(op[1]));
        b.type = 'button';
        b.setAttribute('aria-pressed', String(v === op[0]));
        b.addEventListener('click', function () {
          seg.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
          ctx.set(k, op[0]);
        });
        seg.appendChild(b); ctx.ctl(b);
      });
      box.appendChild(seg);
    } else if (type === 'text') {
      var l2 = el('label', '', lbl(k)), inp = el('input');
      l2.htmlFor = id;
      inp.type = 'text'; inp.id = id; inp.maxLength = 32; inp.value = v == null ? '' : v; inp.className = 'tin';
      inp.addEventListener('input', function () { var x = inp.value.trim(); inp.classList.toggle('bad', !VALID[k](x)); ctx.set(k, x); });
      box.appendChild(l2); box.appendChild(inp); ctx.ctl(inp);
    } else {
      var head = el('div', 'sldhead'), l3 = el('label', '', lbl(k)), out = el('span', 'sldval'), r = el('input', 'sld');
      l3.htmlFor = id; head.appendChild(l3); head.appendChild(out);
      var sc = type === 'dusk' || type === 'time' ? sky(type, skyPos(ctx.d)) : null, toPos, fromPos, show;
      if (sc) box.appendChild(sc.el);
      box.appendChild(head);
      r.type = 'range'; r.id = id;
      if (type === 'dusk') {
        r.min = -240; r.max = 240; r.step = 15;
        toPos = function (x) { return typeof x === 'number' ? Math.max(-240, Math.min(240, Math.round(x / 15) * 15)) : 0; };
        fromPos = function (n) { return n; }; show = duskText;
      } else if (type === 'time') {
        /* step 1 (2026-12-14): with 5 the browser snapped a feeder's 20:33 to 20:35 on screen */
        r.min = 0; r.max = 1439; r.step = 1;
        toPos = function (x) { var m = /^(\d\d):(\d\d)$/.exec(x || '') || [0, '19', '00']; return +m[1] * 60 + +m[2]; };
        fromPos = function (n) { return pad2(Math.floor(n / 60)) + ':' + pad2(n % 60); }; show = function (x) { return x; };
      } else if (type === 'steps') {
        r.min = 0; r.max = o.opts.length - 1; r.step = 1;
        toPos = function (x) { var i = o.opts.indexOf(x); return i < 0 ? o.def : i; };
        fromPos = function (i) { return o.opts[i]; }; show = o.fmt;
      } else {
        r.min = o.min; r.max = o.max; r.step = o.step;
        toPos = function (x) { return typeof x === 'number' ? x : o.def; };
        fromPos = function (n) { return n; }; show = o.fmt;
      }
      r.value = toPos(v);
      var paint = function () { var n = Number(r.value), val = fromPos(n); out.textContent = show(val); if (sc) sc.set(n); return val; };
      paint();
      r.addEventListener('input', function () { ctx.set(k, paint()); });
      /* (2026-12-14) a minute at a time: a slider alone cannot hit 20:33 on a phone */
      if (type === 'time') {
        var vw = el('span', 'sldvw');
        head.replaceChild(vw, out);
        [[-1, '\u2212'], [1, '+']].forEach(function (q, i) {
          var nb = el('button', 'nud', q[1]);
          nb.type = 'button'; nb.setAttribute('aria-label', (q[0] < 0 ? '-1' : '+1') + ' min');
          nb.addEventListener('click', function () { r.value = (Number(r.value) + q[0] + 1440) % 1440; ctx.set(k, paint()); });
          if (i) vw.appendChild(out);
          vw.appendChild(nb); ctx.ctl(nb);
        });
      }
      box.appendChild(r);
      if (o.ends) { var en = el('div', 'sldends'); en.appendChild(el('span', '', o.ends[0])); en.appendChild(el('span', '', o.ends[1])); box.appendChild(en); }
      ctx.ctl(r);
    }
    var hk = 'h_' + k.replace(/\./g, '_');
    if (t(hk) !== hk) box.appendChild(el('div', 'hint', t(hk)));
    if (v === undefined && !ctx.d.ghost) box.appendChild(el('div', 'hint', t('set_old')));
    if (ctx.cfg.pending && ctx.cfg.pending.indexOf(k) >= 0) { var w = el('div', 'st'); w.appendChild(el('span', 'chip warn', t('p_wait'))); box.appendChild(w); }
    else if (ctx.cfg.ack && ctx.cfg.ack.bad && ctx.cfg.ack.bad[k]) { var bd = el('div', 'st'); bd.appendChild(el('span', 'chip bad', t('p_bad').replace('%R', ctx.cfg.ack.bad[k]))); box.appendChild(bd); }
    if (f[3]) ctx.shows.push([box, f[3]]);
    return box;
  }
  /* cards of settings and one "Pošlji krmilniku" for everything changed on this feeder */
  function settingsPane(p, d, det, groups) {
    if (editDev !== d.id) { edit = {}; editDev = d.id; }
    var owner = d.role === 'owner', cfg = det.cfg || { pending: [], want: {} }, shows = [], ctls = [];
    var bar = el('div', 'savebar'), save = el('button', 'btn', ''), msg = el('p', 'msg');
    msg.setAttribute('role', 'status');
    var ctx = { d: d, cfg: cfg, shows: shows,
      cur: function (k) { return Object.prototype.hasOwnProperty.call(edit, k) ? edit[k] : cfgVal(det, k); },
      set: function (k, v) { edit[k] = v; msg.textContent = ''; refresh(); },
      ctl: function (c) { ctls.push(c); } };
    function refresh() {
      shows.forEach(function (x) { x[0].hidden = !x[1](ctx.cur); });
      var n = changed(det).length;
      save.disabled = !owner || !n;
      bar.classList.toggle('idle', !n);
      save.textContent = t('save_send') + (n ? ' ' + t('save_n').replace('%N', n) : '');
    }
    if (!owner) p.appendChild(alertBox('warn', t('set_member')));
    groups.forEach(function (g) {
      var c = el('div', 'card setcard');
      var h = el('h2', '', t(g.h));
      if (g.soon) h.appendChild(el('span', 'tag', t('tag_soon')));
      c.appendChild(h);
      if (g.p) c.appendChild(el('p', 'small', t(g.p)));
      (g.fields || []).forEach(function (f) { c.appendChild(field(f, ctx)); });
      if (g.after) g.after(c);
      p.appendChild(c);
    });
    ctls.forEach(function (x) { x.disabled = !owner; });
    save.type = 'button';
    save.addEventListener('click', function () {
      var send = {}, bad = null;
      changed(det).forEach(function (k) { if (!VALID[k] || !VALID[k](edit[k])) bad = bad || k; send[k] = edit[k]; });
      if (bad) { msg.textContent = lbl(bad) + ': ' + t('save_bad'); msg.className = 'msg err'; return; }
      save.disabled = true;
      api('POST', '/api/device/' + d.id + '/cfg', { set: send }).then(function (r) {
        if (r.status === 401) return signedOut();
        if (r.status === 200) {
          patchAll(d.id, function (x) { x.cfg = r.body.cfg; });
          edit = {};
          if (send['sys.name'] !== undefined) d.name = send['sys.name'];
          drawDev(d, det); drawNav(); devHead(d, det);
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
    if (cfg.pending && cfg.pending.length) {
      var nc = nextCall(d, det), wait = nc ? t('p_next').replace('%T', when(nc, false)) : t('p_next0').replace('%M', syncMin(det));
      p.appendChild(el('p', 'small', wait + (fwAtLeast(d, '3.1.3') ? ' ' + t('p_sms') : '')));
    }
    p.appendChild(bar);
    refresh();
  }

  /* Hranjenje: when, how much, how much corn */
  function drawFeed(p, d, det) {
    var fixed = function (v) { return v('sched.mode') === 'fixed'; }, on = function (v) { return v('sched.enabled') !== false; };
    settingsPane(p, d, det, [
      { h: 'fg_when', fields: [
        ['sched.enabled', 'sw'],
        ['sched.mode', 'seg', { opts: [['dusk', 'o_dusk'], ['fixed', 'o_fixed']] }, on],
        ['sched.dusk_offset_min', 'dusk', { ends: [t('sk_e_before'), t('sk_e_after')] }, function (v) { return on(v) && !fixed(v); }],
        ['sched.time_local', 'time', { ends: ['00:00', '23:59'] }, function (v) { return on(v) && fixed(v); }]] },
      { h: 'fg_much', fields: [
        ['sched.run_ms', 'slider', { min: 1000, max: 20000, step: 1000, def: 3000, fmt: function (x) { return num(x / 1000) + ' s'; }, ends: ['1 s', '20 s'] }],
        ['motor.speed_pct', 'slider', { min: 0, max: 100, step: 5, def: 100, fmt: function (x) { return num(x) + ' %'; }, ends: ['0 %', '100 %'] }]],
        after: function (c) { c.appendChild(el('p', 'small', t('fg_calib'))); } }
    ]);
    gramsCard(p, d, det);
  }
  function gramsCard(p, d, det) {
    var g10 = gramsOf(d, det), c = el('div', 'card'), row = el('div', 'acts'), inp = el('input'), sb = el('button', 'btn ghost sm', t('b_save')), msg = el('p', 'msg');
    var lab = el('label', '', t('f_g10'));
    lab.htmlFor = 'g10';
    inp.id = 'g10'; inp.type = 'number'; inp.min = '1'; inp.max = '5000'; inp.step = '1'; inp.inputMode = 'decimal'; inp.className = 'tin';
    inp.style.maxWidth = '160px';
    inp.value = g10 || '';
    sb.type = 'button';
    sb.addEventListener('click', function () {
      var v = inp.value === '' ? null : Number(inp.value);
      if (v !== null && !(v > 0 && v <= 5000)) { msg.textContent = t('save_bad'); msg.className = 'msg err'; return; }
      sb.disabled = true;
      api('POST', '/api/device/' + d.id + '/prefs', { g_per_10s: v }).then(function (r) {
        sb.disabled = false;
        if (r.status === 200) { d.prefs = r.body.prefs; patchAll(d.id, function (x) { x.prefs = r.body.prefs; }); msg.textContent = t('save_ok_p'); msg.className = 'msg ok'; return; }
        msg.textContent = t('save_err'); msg.className = 'msg err';
      });
    });
    c.appendChild(el('h2', '', t('fg_corn')));
    c.appendChild(lab);
    row.appendChild(inp); row.appendChild(el('span', 'small', 'g')); row.appendChild(sb);
    c.appendChild(row);
    c.appendChild(el('p', 'small', t('f_g10_h')));
    c.appendChild(msg);
    p.appendChild(c);
  }

  /* Naprava: name, where it is and theft alarm, SMS, battery and calls, more people */
  function drawDevice(p, d, det) {
    settingsPane(p, d, det, [
      { h: 'dg_name', fields: [['sys.name', 'text']] },
      { h: 'dg_loc', fields: [['gnss.enabled', 'sw'], ['cloud.share_pos', 'sw']], after: function (c) {
        mapInto(c, d, det);
        if (d.role !== 'owner' || d.ghost) return;
        var fx = el('button', 'btn ghost sm', t('act_fix')), m = el('p', 'msg');
        fx.type = 'button'; m.id = 'cmdMsg'; m.setAttribute('role', 'status');
        fx.addEventListener('click', function () { cmd(d, 'gnss.fix', {}, fx); });
        c.appendChild(fx); c.appendChild(m);
      } },
      { h: 'dg_theft', p: 'dg_theft_p', fields: [['geo.enabled', 'sw'],
        ['geo.radius_m', 'slider', { min: 10, max: 2000, step: 10, def: 100, fmt: function (x) { return num(x) + ' m'; }, ends: ['10 m', '2 km'] },
         function (v) { return v('geo.enabled') === true; }]] },
      { h: 'dg_sms', p: 'set_note', fields: [['sms.alert_level', 'seg', { opts: LV }], ['sms.alert_level_others', 'seg', { opts: LV }],
        ['sms.day_cap', 'slider', { min: 5, max: 50, step: 5, def: 20, fmt: function (x) { return num(x); }, ends: ['5', '50'] }]] },
      { h: 'dg_power', fields: [['pwr.mode', 'seg', { opts: [[0, 'o_pwr0'], [1, 'o_pwr1'], [2, 'o_pwr2']] }],
        ['cloud.sync_min', 'steps', { opts: SYNC_OPTS, def: 1, fmt: syncText, ends: [syncText(15), syncText(1440)] }]] },
      { h: 'dg_users', soon: true, p: 'dg_users_p' }
    ]);
    /* Napredno has no bottom tab on a phone: its link at the end of Naprava */
    if (d.role === 'owner' && !d.ghost) {
      var al = navLink(href(d.id, 'adv'), t('ad_more'), 'adv', 'card advlink');
      p.appendChild(al);
    }
  }

  /* ---------- Napredno (firmware 3.2): trials, terminal, diagnostics ----------
     plan/oddaljeno-upravljanje-3.2-2026-12-15.md §3. Owner only (worker.js refuses the
     commands and the terminal to anyone else). What is ready for a trial goes first. */
  /* how far the feeder's update is, in %: only the file this command asked for */
  function fwPct(fw, c) {
    if (!fw || !fw.size || (c && c.a && fw.file !== c.a.f)) return null;
    return Math.min(100, Math.floor(fw.got * 100 / fw.size));
  }
  /* (2026-12-15, owner: "hitrost prenosa, status bar in predviden čas do konca") The rate from
     what this page saw in the last 5 min (seen: [[t, got]]), else the average since the start;
     eta in s; stale = s since the last piece. */
  var dlSeen = {};
  function dlInfo(fw, now, seen) {
    if (!fw || !fw.size) return null;
    var rate = 0, pts = (seen || []).filter(function (x) { return x[0] >= (fw.t || now) - 300; });
    if (pts.length > 1 && pts[pts.length - 1][0] - pts[0][0] >= 30) rate = (pts[pts.length - 1][1] - pts[0][1]) / (pts[pts.length - 1][0] - pts[0][0]);
    if (!(rate > 0) && fw.t > fw.t0) rate = fw.got / (fw.t - fw.t0);
    var left = Math.max(0, fw.size - fw.got);
    return { pct: Math.min(100, Math.floor(fw.got * 100 / fw.size)), rate: rate > 0 ? rate : 0,
             eta: rate > 0 ? Math.round(left / rate) : null, stale: fw.t ? Math.max(0, now - fw.t) : null };
  }
  function dlNote(fw) {
    if (!fw || !fw.t) return;
    var k = fw.file, h = dlSeen[k] = dlSeen[k] || [];
    if (!h.length || h[h.length - 1][0] !== fw.t) h.push([fw.t, fw.got]);
    if (h.length > 60) h.splice(0, h.length - 60);
  }
  function dur(sec) {
    if (sec < 90) return t('u_s').replace('%N', Math.max(1, Math.round(sec)));
    if (sec < 3600) return t('u_m').replace('%N', Math.round(sec / 60));
    return t('u_h').replace('%H', Math.floor(sec / 3600)).replace('%M', Math.round((sec % 3600) / 60));
  }
  function bytesText(b) { return b >= 1048576 ? num(b / 1048576, 2) + ' MB' : b >= 1024 ? num(b / 1024, 1) + ' KB' : num(b) + ' B'; }
  /* "V živo": the newest live command decides. until = when it ends (0 = off), wait = not taken yet */
  function liveState(det, now) {
    var cs = (det.cmds || []).filter(function (c) { return c.c === 'live'; });
    var c = cs[0];                                    /* the Worker lists the newest first */
    if (!c || !c.a || !c.a.m) return { until: 0, wait: false };
    if (c.status === 'wait' || c.status === 'sent') return { until: 0, wait: true };
    var u = c.status === 'ok' && c.done ? c.done + c.a.m * 60 : 0;
    return { until: u > (now || nowS()) ? u : 0, wait: false };
  }
  /* the terminal's text: each piece the feeder sent under a line saying what and when */
  function termText(rows) {
    return rows.map(function (r) {
      var k = r.k === 'ls' ? t('ad_k_ls') : r.k === 'file' ? t('ad_k_file').replace('%F', r.f) : r.k === 'srv' ? t('ad_k_srv') : t('ad_k_ram');
      var txt = String(r.txt || '');
      return '── ' + k + ' · ' + when(r.t) + ' ──\n' + txt + (txt && txt.slice(-1) !== '\n' ? '\n' : '');
    }).join('');
  }
  /* the saved sessions in an "ls" answer: "f000123.txt 31022 F" -> [{f: 123, name, size}] */
  function lsFiles(txt) {
    var out = [];
    String(txt || '').split('\n').forEach(function (l) {
      var m = /^([fs])0*(\d+)\.txt\s+(\d+)/.exec(l.trim());      /* s = a session without a fault (faultfs.cpp) */
      if (m) out.push({ f: Number(m[2]), name: m[1] + m[2] + '.txt', size: Number(m[3]), fault: /\sF(\||\s*$)/.test(l.trim()) });      /* 2026-12-18: fields after F|... */
    });
    return out;
  }
  var term = { dev: null, last: 0, rows: [], cut: 0, pre: null, busy: false, follow: true };
  function termFor(id) {
    if (term.dev !== id) { term = { dev: id, last: 0, rows: [], cut: 0, pre: null, busy: false, follow: true }; sessKnown = null; sessOpen = 0; sessView = null; }
    return term;
  }
  /* ---- the topics a line belongs to (2026-12-15, owner: "dodaj opcije za izbiro signal,
     omrežje, SMS, shramba ... to filtrira sporočila; lahko jih obkljukamo več. Kateri so
     obkljukani je le filter na spletni strani") From its tag ([NET], [SMS] ...); a line with
     none belongs with the line above it (a table, a reply that goes on). Faults and warnings
     (❌ ⚠️ ⌛ 🚨) add a line to whatever else is ticked. Kept in this browser. */
  var TERM_CATS = ['net', 'modem', 'sms', 'cloud', 'store', 'feed', 'power', 'gps', 'sys', 'bad'];
  var TAG_CAT = {};
  [['net', 'NET LTE TELEM NET_ICCID_LEN'], ['modem', 'SIM7070G ESP32 SIM URC'], ['sms', 'SMS'],
   ['cloud', 'CLOUD OTA WEBUPD'], ['store', 'STORE LOGFS FLASH-LOG LOG'], ['feed', 'MOTOR FEED IR HOPPER'],
   ['power', 'BATT SLEEP BROWNOUT SAFETY PWR'], ['gps', 'GNSS GEO']].forEach(function (x) {
    x[1].split(' ').forEach(function (g) { TAG_CAT[g] = x[0]; });
  });
  var TAG_RX = /^\s*[^\s[]{0,8}\s*\[([A-Z][A-Z0-9_/-]*)/, BAD_RX = /❌|⚠|⌛|🚨|\[ERROR\]/;
  /* each line: [topic, fault?]; a "── dnevnik · 12:40 ──" heading: ['hdr'] */
  function lineCats(lines) {
    var prev = 'sys';
    return lines.map(function (l) {
      if (/^── /.test(l)) { prev = 'sys'; return ['hdr', false]; }
      var m = TAG_RX.exec(l), c = m ? TAG_CAT[m[1]] || 'sys' : /^\s*📍/.test(l) ? 'sys' : prev;
      prev = c;
      return [c, BAD_RX.test(l)];
    });
  }
  /* the text through the filter: {txt, hid: lines hidden, n: {topic: lines}} */
  function filterText(txt, off) {
    var lines = String(txt || '').split('\n'), cats = lineCats(lines), hid = 0, n = {};
    var vis = lines.map(function (l, i) {
      var c = cats[i];
      if (c[0] === 'hdr' || l === '') return true;
      n[c[0]] = (n[c[0]] || 0) + 1;
      if (c[1]) n.bad = (n.bad || 0) + 1;
      var v = off.indexOf(c[0]) < 0 || (c[1] && off.indexOf('bad') < 0);
      if (!v) hid++;
      return v;
    });
    /* with a filter on, a heading whose piece shows nothing goes too */
    for (var i = lines.length - 1, any = false; i >= 0; i--) {
      if (cats[i][0] === 'hdr') { vis[i] = !off.length || any; any = false; }
      else if (vis[i] && lines[i] !== '') any = true;
    }
    return { txt: lines.filter(function (l, j) { return vis[j]; }).join('\n'), hid: hid, n: n };
  }
  var catOff = (function () { try { var v = JSON.parse(localStorage.getItem('hf_tcat_off') || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } })();
  function setCatOff(list) { catOff = list; try { localStorage.setItem('hf_tcat_off', JSON.stringify(list)); } catch (e) { /* private mode */ } }
  function catChips(onChange) {
    var box = el('div', 'tcats');
    box.setAttribute('role', 'group'); box.setAttribute('aria-label', t('ad_flt'));
    box.appendChild(el('span', 'tlab', t('ad_flt')));
    TERM_CATS.forEach(function (c) {
      var lab = el('label', 'tcat' + (c === 'bad' ? ' bad' : '')), cb = el('input'), k = el('span', 'tcn');
      cb.type = 'checkbox'; cb.checked = catOff.indexOf(c) < 0; cb.setAttribute('data-cat', c);
      cb.addEventListener('change', function () {
        setCatOff(catOff.filter(function (x) { return x !== c; }).concat(cb.checked ? [] : [c]));
        onChange();
      });
      k.setAttribute('data-cat', c);
      lab.appendChild(cb); lab.appendChild(el('span', '', t('ad_cat_' + c))); lab.appendChild(k);
      box.appendChild(lab);
    });
    [['ad_flt_all', function () { return []; }], ['ad_flt_none', function () { return TERM_CATS.slice(); }]].forEach(function (x) {
      var b = el('button', 'btn ghost sm', t(x[0]));
      b.type = 'button';
      b.addEventListener('click', function () {
        setCatOff(x[1]());
        box.querySelectorAll('input[data-cat]').forEach(function (cb) { cb.checked = catOff.indexOf(cb.getAttribute('data-cat')) < 0; });
        onChange();
      });
      box.appendChild(b);
    });
    return box;
  }
  function paintCounts(box, n) {
    if (box) box.querySelectorAll('.tcn').forEach(function (k) { var v = n[k.getAttribute('data-cat')] || 0; k.textContent = v ? num(v) : ''; });
  }
  /* (2026-12-15, owner: "terminal na vsake toliko časa skoči do konca gor, če ga berem ali
     kopiram je to problematično") The page is drawn again every few seconds; the <pre> is
     kept, its place remembered (top, follow) and put back, new text is added at the end
     instead of replacing it, and nothing is touched while text in it is selected. */
  function selIn(node) {
    var s = window.getSelection ? window.getSelection() : null;
    return !!(node && s && !s.isCollapsed && s.rangeCount && node.contains(s.getRangeAt(0).commonAncestorContainer));
  }
  function setText(pre, txt) {
    var cur = pre.getAttribute('data-len') === null ? null : pre.textContent;
    if (cur === txt) return;
    if (cur && txt.length > cur.length && txt.slice(0, cur.length) === cur) pre.appendChild(document.createTextNode(txt.slice(cur.length)));
    else pre.textContent = txt;
    pre.setAttribute('data-len', String(txt.length));
  }
  function keepPlace(pre, st) {
    pre.addEventListener('scroll', function () {
      if (!pre.isConnected || !pre.clientHeight) return;
      var atEnd = pre.scrollHeight - pre.scrollTop - pre.clientHeight < 24;
      st.top = pre.scrollTop;
      if (st.follow !== atEnd) { st.follow = atEnd; if (st.onFollow) st.onFollow(); }
    });
  }
  function putPlace(pre, st) {
    if (!pre || !pre.isConnected) return;
    if (st.follow) pre.scrollTop = pre.scrollHeight;
    else if (Math.abs(pre.scrollTop - (st.top || 0)) > 2) pre.scrollTop = st.top || 0;
  }
  var heldNow = false;
  document.addEventListener('selectionchange', function () {
    if (!heldNow || selIn(term.pre) || selIn(sessHost)) return;
    heldNow = false;
    if (advDirty) { advDirty = false; redraw(); } else { termPaint(); drawSessions(); }
  });
  function termShown() { return term.rows.filter(function (r) { return r.id > term.cut && r.k !== 'file'; }); }
  function termPaint() {
    var tm = term;
    if (!tm.pre) return;
    if (selIn(tm.pre)) { heldNow = true; if (tm.ui) tm.ui.held.hidden = false; return; }
    if (tm.ui) tm.ui.held.hidden = true;
    var shown = termShown(), f = filterText(shown.length ? termText(shown) : '', catOff);
    if (tm.ui) {
      paintCounts(tm.ui.chips, f.n);
      tm.ui.hid.textContent = f.hid ? t('ad_flt_hid').replace('%N', num(f.hid)) : '';
    }
    setText(tm.pre, shown.length ? f.txt : tm.cut ? t('ad_cleared').replace('%T', when(tm.cutT || nowS(), false)) : t('ad_term_empty'));
    putPlace(tm.pre, tm);
  }
  /* reads what is new; up to 5 pages of 200 rows at once */
  function termFetch(id, pages) {
    var tm = termFor(id);
    if (tm.busy) return Promise.resolve(false);
    tm.busy = true;
    var got = false;
    function step(n) {
      return api('GET', '/api/device/' + id + '/term?after=' + tm.last).then(function (r) {
        if (term !== tm) return got;
        if (r.status === 401) { signedOut(); return got; }
        if (r.status !== 200 || !r.body || !r.body.rows) return got;
        if (r.body.rows.length) { tm.rows = tm.rows.concat(r.body.rows); tm.last = r.body.last; got = true; }
        return r.body.rows.length >= 200 && n > 1 ? step(n - 1) : got;
      });
    }
    return step(pages || 5).then(function (g) { tm.busy = false; if (g) { termPaint(); drawSessions(); } return g; },
                                  function () { tm.busy = false; return false; });
  }
  var sessHost = null, sessDev = null, sessOpen = 0, sessKnown = null, sessView = null;
  /* (2026-12-15, owner: "pričakoval sem, da se spodaj pojavi okno odpri sejo / prenesi sejo,
     z imenom napake") A saved session no longer pours into the terminal: its pieces (term rows
     k file) are put together here, named from its own header and first [ERROR] line, and open
     below the list. Several can be asked for at once: worker.js hands the feeder one log.get
     at a time. */
  function sessPieces(f) {
    var seen = {}, out = [];
    term.rows.forEach(function (r) {
      var k = r.a + ':' + r.b;
      if (r.k === 'file' && r.f === f && !seen[k]) { seen[k] = 1; out.push(r); }
    });
    return out.sort(function (x, y) { return x.a - y.a || y.b - x.b; });
  }
  function sessText(ps) {
    var out = '', at = 0;
    ps.forEach(function (r) {
      if (r.b <= at) return;                          /* the same bytes came already */
      if (r.a > at) out += '\n[… ' + num(r.a - at) + ' B ' + t('ad_sess_gap') + ' …]\n';
      out += String(r.txt || '');
      at = r.b;
    });
    return out;
  }
  /* from the file's own lines: part, firmware, boot, reset, end, the next file, the first problem */
  function sessInfo(txt) {
    var i = {}, m, body = txt.split('---- log ----')[1] || txt;
    if ((m = /\| part (\d+)/.exec(txt))) i.part = m[1];
    if ((m = /^fw (\S+) \|.*?\| boot #(\d+) \| reset: ([^|(\n]+)/m.exec(txt))) { i.fw = m[1]; i.boot = m[2]; i.reset = m[3].trim(); }
    if ((m = /recovered at boot #(\d+)/.exec(txt))) i.rec = m[1];
    if ((m = /---- end: ([^|\n]+)/.exec(txt))) i.end = m[1].trim();
    if ((m = /---- continues in file 0*(\d+)/.exec(txt))) i.cont = m[1];
    if ((m = /\[ERROR\] (E_[A-Z0-9_]+)/.exec(body))) i.err = m[1];
    else if ((m = /^.*❌.*$/m.exec(body))) i.err = m[0].trim().slice(0, 80);
    return i;
  }
  function saveTxt(name, txt) {
    /* as racun.html's export: octet-stream + BOM, so an iPhone saves a real .txt */
    var blob = new Blob(['\ufeff', txt], { type: 'application/octet-stream' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.style.display = 'none';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 120000);
  }
  function sessSave(f, txt) { saveTxt((sessDev ? sessDev.id + '_' : '') + 'seja_' + f + '.txt', txt); }
  /* copies what a <pre> shows; where the browser refuses, selects it for Ctrl+C */
  function copyPre(pre, slot, d) {
    var txt = pre ? pre.textContent : '';
    function sel() { var r = document.createRange(); r.selectNodeContents(pre); var s = window.getSelection(); s.removeAllRanges(); s.addRange(r); }
    var done = function (ok) { if (!ok) sel(); note(slot, d.id, t(ok ? 'ad_copied' : 'ad_copy_err'), ok ? 'ok' : 'err'); showNote(slot); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { done(true); }, function () { done(false); });
    else done(false);
  }
  function drawSessions() {
    if (!sessHost || !term.dev) return;
    if (selIn(sessHost)) { heldNow = true; return; }
    var ls = null;
    for (var i = term.rows.length - 1; i >= 0; i--) if (term.rows[i].k === 'ls') { ls = term.rows[i]; break; }
    /* the open session's box is kept across drawings (its <pre> keeps its place) */
    if (sessView && sessView.box && sessView.box.parentNode) sessView.box.parentNode.removeChild(sessView.box);
    sessHost.textContent = '';
    var files = ls ? lsFiles(ls.txt) : [], have = {};
    term.rows.forEach(function (r) { if (r.k === 'file') have[r.f] = true; });
    /* a session that just came opens by itself (a copy: the list below takes from `have`) */
    if (sessKnown) Object.keys(have).forEach(function (f) { if (!sessKnown[f]) sessOpen = Number(f); });
    sessKnown = Object.assign({}, have);
    files.forEach(function (x) { delete have[x.f]; });
    /* sessions that came but are no longer on the feeder's list stay viewable */
    Object.keys(have).forEach(function (f) { files.push({ f: Number(f), size: 0, fault: true, gone: true }); });
    files.sort(function (x, y) { return x.f - y.f; });
    sessHost.appendChild(el('h3', '', t('ad_sess')));
    if (!files.length) { sessHost.appendChild(el('p', 'small', t('ad_sess_none'))); sessView = null; return; }
    if (ls) sessHost.appendChild(el('p', 'small', t('ad_sess_at').replace('%T', when(ls.t))));
    sessHost.appendChild(el('p', 'small', t('ad_sess_hint')));
    var det = sessDev ? cache[sessDev.id + '|' + daysFor('adv')] : null;
    var waits = {};
    ((det && det.cmds) || []).forEach(function (c) {
      if (c.c === 'log.get' && c.a && c.a.k === 'file' && (c.status === 'wait' || c.status === 'sent')) waits[c.a.f] = true;
    });
    var ul = el('ul', 'rows'), view = null;
    files.slice().reverse().forEach(function (x) {
      var ps = sessPieces(x.f), txt = ps.length ? sessText(ps) : '', inf = txt ? sessInfo(txt) : {};
      var li = el('li'), nm = el('span', 'grow', t('ad_sess_n').replace('%N', x.f));
      var bits = [];
      if (inf.err) bits.push(inf.err); else if (x.fault) bits.push(t('ad_sess_f'));
      if (inf.boot || inf.rec) bits.push(t('ad_sess_boot').replace('%B', inf.boot || inf.rec));
      if (inf.fw) bits.push(inf.fw);
      if (inf.part && inf.part !== '1') bits.push(t('ad_sess_part').replace('%P', inf.part));
      if (bits.length) nm.appendChild(document.createTextNode(' · ' + bits.join(' · ')));
      var sub = [];
      if (inf.end) sub.push(t('ad_sess_end').replace('%E', inf.end));
      else if (inf.cont) sub.push(t('ad_sess_cont').replace('%N', inf.cont));
      var got = ps.length && x.size ? Math.min(100, Math.floor(ps[ps.length - 1].b * 100 / x.size)) : 100;
      if (ps.length && got < 100) sub.push(t('ad_sess_got').replace('%P', got));
      if (sub.length) nm.appendChild(el('small', 'why', sub.join(' · ')));
      li.appendChild(nm);
      if (x.size) li.appendChild(el('span', 'when', num(Math.round(x.size / 1024)) + ' KB'));
      var b = el('button', 'btn ghost sm');
      b.type = 'button';
      if (ps.length) {
        b.textContent = sessOpen === x.f ? t('ad_sess_close') : t('ad_sess_open');
        b.setAttribute('aria-expanded', String(sessOpen === x.f));
        b.addEventListener('click', function () { sessOpen = sessOpen === x.f ? 0 : x.f; drawSessions(); });
      } else if (waits[x.f]) {
        b.textContent = t('ad_sess_wait'); b.disabled = true;
      } else {
        b.textContent = t('ad_sess_get');
        b.addEventListener('click', function () { cmd(sessDev, 'log.get', { k: 'file', f: x.f }, b, 'sess'); });
      }
      li.appendChild(b);
      ul.appendChild(li);
      if (sessOpen === x.f && ps.length) view = { f: x.f, txt: txt, name: t('ad_sess_n').replace('%N', x.f) + (bits.length ? ' · ' + bits.join(' · ') : '') };
    });
    sessHost.appendChild(ul);
    if (sessDev) sessHost.appendChild(noteEl('sess', sessDev));
    if (!view) { sessView = null; return; }
    /* the open session, below the list: the same box and <pre> while it stays open */
    if (!sessView || sessView.f !== view.f) {
      var box = el('div', 'sessview'), pre = el('pre', 'term');
      pre.setAttribute('tabindex', '0');
      sessView = { f: view.f, box: box, pre: pre, follow: false, top: 0 };
      keepPlace(pre, sessView);
    }
    var sv0 = sessView, bx = sv0.box;
    bx.textContent = '';
    bx.appendChild(el('h3', '', view.name));
    var va = el('div', 'acts'), sv = el('button', 'btn sm', t('ad_sess_save')), cp = el('button', 'btn ghost sm', t('ad_copy')),
        cl = el('button', 'btn ghost sm', t('ad_sess_close'));
    sv.type = cp.type = cl.type = 'button';
    var fv = filterText(view.txt, catOff);
    sv.addEventListener('click', function () { sessSave(view.f, fv.txt); });
    cp.addEventListener('click', function () { copyPre(sv0.pre, 'sess', sessDev); });
    cl.addEventListener('click', function () { sessOpen = 0; drawSessions(); });
    va.appendChild(sv); va.appendChild(cp); va.appendChild(cl);
    bx.appendChild(va);
    if (fv.hid) bx.appendChild(el('p', 'small', t('ad_flt_hid').replace('%N', num(fv.hid))));
    setText(sv0.pre, fv.txt);
    bx.appendChild(sv0.pre);
    sessHost.appendChild(bx);
    putPlace(sv0.pre, sv0);
  }
  function termSave(d) {
    var dt = new Date(), p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    var name = d.id + '_terminal_' + dt.getFullYear() + '-' + p2(dt.getMonth() + 1) + '-' + p2(dt.getDate()) + '_' +
               p2(dt.getHours()) + p2(dt.getMinutes()) + '.txt';
    saveTxt(name, filterText(termText(termShown()), catOff).txt);
  }
  var latestFw = null;
  function loadLatest() {
    if (!latestFw) latestFw = fetch('fw/latest.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { if (!j || typeof j.ver !== 'string') latestFw = null; return j && typeof j.ver === 'string' ? j : null; },
            function () { latestFw = null; return null; });
    return latestFw;
  }
  function busyWith(det, c) { return (det.cmds || []).some(function (x) { return x.c === c && (x.status === 'wait' || x.status === 'sent'); }); }
  function busyArg(det, c, k) {
    return (det.cmds || []).some(function (x) { return x.c === c && x.a && x.a.k === k && (x.status === 'wait' || x.status === 'sent'); });
  }
  /* (firmware 3.2.4, owner: "low medium high extra high max kot slider, ta pove ploščici kako
     detailno naj pošilja ... količina podatkov je plačljiva") log.cloud_lvl, stored on the
     feeder; sent the moment the slider is let go (HuntersFeeder-V3 docs/cloud.md §12). */
  function lvlBox(d, det) {
    var box = el('div', 'fld lvlbox'), ok = fwAtLeast(d, '3.2.4'), cfg = det.cfg || {};
    var v = cfgVal(det, 'log.cloud_lvl');
    if (typeof v !== 'number' || v < 0 || v > 4) v = ok ? 1 : 4;
    var head = el('div', 'sldhead'), lab = el('label', '', t('ad_lvl')), out = el('span', 'sldval'), r = el('input', 'sld');
    lab.htmlFor = 'f_log_cloud_lvl';
    head.appendChild(lab); head.appendChild(out);
    box.appendChild(head);
    r.type = 'range'; r.id = 'f_log_cloud_lvl'; r.min = 0; r.max = 4; r.step = 1; r.value = v; r.disabled = !ok || d.role !== 'owner';
    var hint = el('div', 'hint');
    var paint = function () { var n = Number(r.value); out.textContent = t('ad_lvl_' + n); hint.textContent = t('ad_lvl_h' + n); r.setAttribute('aria-valuetext', t('ad_lvl_' + n)); };
    paint();
    r.addEventListener('input', paint);
    r.addEventListener('change', function () {
      var n = Number(r.value);
      r.disabled = true;
      api('POST', '/api/device/' + d.id + '/cfg', { set: { 'log.cloud_lvl': n } }).then(function (res) {
        r.disabled = false;
        if (res.status === 401) return signedOut();
        if (res.status === 200) { patchAll(d.id, function (x) { x.cfg = res.body.cfg; }); note('lvl', d.id, t('ad_lvl_sent'), 'ok'); redraw(); return showNote('lvl'); }
        note('lvl', d.id, res.body && res.body.error === 'fw' ? t('q_fw').replace('%V', res.body.need || '3.2.4') : t('save_err'), 'err');
        showNote('lvl');
      }, function () { r.disabled = false; note('lvl', d.id, t('save_err'), 'err'); showNote('lvl'); });
    });
    box.appendChild(r);
    var ends = el('div', 'sldends lvlends');
    [0, 1, 2, 3, 4].forEach(function (n) { ends.appendChild(el('span', '', t('ad_lvl_' + n))); });
    box.appendChild(ends);
    box.appendChild(hint);
    box.appendChild(el('div', 'hint', ok ? t('ad_lvl_p') : t('ad_lvl_old').replace('%V', d.fw || '?')));
    if (cfg.pending && cfg.pending.indexOf('log.cloud_lvl') >= 0) { var w = el('div', 'st'); w.appendChild(el('span', 'chip warn', t('p_wait'))); box.appendChild(w); }
    else if (cfg.ack && cfg.ack.bad && cfg.ack.bad['log.cloud_lvl']) { var bd = el('div', 'st'); bd.appendChild(el('span', 'chip bad', t('ad_lvl_bad').replace('%R', cfg.ack.bad['log.cloud_lvl']))); box.appendChild(bd); }
    box.appendChild(noteEl('lvl', d));
    return box;
  }
  /* while Napredno is open: the terminal every 5 s when something is coming (V živo, a log
     asked for, an update), else every 30 s; the commands' state with it */
  var advTimer = null, advN = 0, advDirty = false;
  function advPoll(on) {
    if (!on) { if (advTimer) { clearInterval(advTimer); advTimer = null; } return; }
    if (advTimer) return;
    advN = 0;
    advTimer = setInterval(function () {
      if (!active || document.hidden || route.sec !== 'adv' || !route.dev) return;
      var id = route.dev, det = cache[id + '|' + daysFor('adv')];
      var hot = det && (liveState(det).until || liveState(det).wait || busyWith(det, 'log.get') || busyWith(det, 'fw.update') || busyWith(det, 'sys.reboot'));
      advN++;
      if (!hot && advN % 6) return;
      termFetch(id, 2);
      if (advN % 3 && hot) return;
      load(id, daysFor('adv')).then(function (fresh) {
        if (!fresh || !active || route.dev !== id || route.sec !== 'adv') return;
        devHead(devById(id), fresh);
        if (selIn(term.pre) || selIn(sessHost)) { advDirty = true; heldNow = true; return; }
        drawDev(devById(id), fresh);
      });
    }, 5000);
  }
  function drawAdv(p, d, det) {
    if (d.role !== 'owner') { p.appendChild(el('p', 'small', t('act_member'))); return; }
    var ok32 = fwAtLeast(d, '3.2.0'), s = det.state || {};
    if (!ok32) p.appendChild(alertBox('warn', t('ad_old').replace('%V', d.fw || '?')));
    var msg = el('p', 'msg');
    msg.id = 'cmdMsg'; msg.setAttribute('role', 'status');
    /* 1. the 3.2 trials */
    var tc = el('div', 'card'), h = el('h2', '', t('ad_try') + ' ');
    h.appendChild(el('span', 'tag', t('ad_tag')));
    tc.appendChild(h);
    /* the update over mobile data */
    tc.appendChild(el('h3', '', t('ad_upd')));
    var up = el('div', 'advupd');
    up.appendChild(el('p', 'small', t('ad_has').replace('%V', d.fw || '?')));
    tc.appendChild(up);
    var upCmd = null;
    (det.cmds || []).some(function (c) { if (c.c === 'fw.update' && (c.status === 'wait' || c.status === 'sent')) { upCmd = c; return true; } return false; });
    if (upCmd) {
      var pc = upCmd.status === 'sent' ? fwPct(det.fwjob, upCmd) : null, bar = el('div', 'pbar'), fill = el('span');
      if (pc !== null) dlNote(det.fwjob);
      var di = pc !== null ? dlInfo(det.fwjob, nowS(), dlSeen[det.fwjob.file]) : null;
      fill.style.width = (pc || 0) + '%';
      bar.appendChild(fill);
      bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', '100');
      bar.setAttribute('aria-valuenow', String(pc || 0));
      up.appendChild(bar);
      up.appendChild(el('p', 'small', pc === null ? t('ad_dl_wait') :
        t('ad_dl').replace('%P', pc).replace('%G', num(det.fwjob.got / 1048576, 2)).replace('%S', num(det.fwjob.size / 1048576, 2)) +
        (di && di.rate ? ' · ' + t('ad_dl_rate').replace('%R', bytesText(di.rate)).replace('%E', di.eta !== null ? dur(di.eta) : '?') : '')));
      if (di && det.fwjob.t0) up.appendChild(el('p', 'small', t('ad_dl_when').replace('%T', when(det.fwjob.t0, false)).replace('%A', ago(det.fwjob.t))));
      if (di && di.stale !== null && di.stale > 180 && pc < 100) up.appendChild(alertBox('warn', t('ad_dl_stall').replace('%A', ago(det.fwjob.t))));
    } else if (ok32) {
      var info = el('p', 'small', t('load'));
      up.appendChild(info);
      var ua = el('div', 'acts');
      up.appendChild(ua);
      loadLatest().then(function (L) {
        if (!info.isConnected) return;
        if (!L) { info.textContent = t('ad_upd_nolatest'); return; }
        var mb = num(L.size / 1048576, 2), newer = !fwAtLeast(d, L.ver) ;
        info.textContent = t('ad_latest').replace('%V', L.ver).replace('%S', mb) + (newer ? '' : ' · ' + t('ad_upd_same'));
        var b = el('button', newer ? 'btn sm' : 'btn ghost sm', t(newer ? 'ad_upd_go' : 'ad_upd_again').replace('%V', L.ver));
        b.type = 'button';
        b.addEventListener('click', function () {
          if (!window.confirm(t('ad_upd_q').replace('%V', L.ver).replace('%S', mb))) return;
          var a = { v: L.ver, f: L.file, s: L.size };
          if (!newer) a.o = true;
          cmd(d, 'fw.update', a, b, 'upd');
        });
        ua.appendChild(b);
      });
      up.appendChild(el('p', 'small', t('ad_upd_note')));
    }
    up.appendChild(noteEl('upd', d));
    /* restart */
    tc.appendChild(el('h3', '', t('ad_boot')));
    var bootWait = busyWith(det, 'sys.reboot');
    var ra = el('div', 'acts'), rb = el('button', 'btn ghost sm', t(bootWait ? 'ad_boot_wait' : 'ad_boot_go'));
    rb.type = 'button'; rb.disabled = !ok32 || bootWait;
    rb.addEventListener('click', function () { if (window.confirm(t('ad_boot_q'))) cmd(d, 'sys.reboot', {}, rb, 'boot'); });
    ra.appendChild(rb);
    tc.appendChild(ra);
    tc.appendChild(noteEl('boot', d));
    /* V živo */
    var lv = liveState(det);
    tc.appendChild(el('h3', '', t('ad_live')));
    tc.appendChild(el('p', 'small', lv.until ? t('ad_live_on').replace('%T', when(lv.until, false)) : lv.wait ? t('ad_live_wait') : t('ad_live_p')));
    var la = el('div', 'acts'), lc = (det.cmds || []).filter(function (c) { return c.c === 'live'; })[0];
    var lm = (lv.until || lv.wait) && lc && lc.a ? lc.a.m : 0;
    [5, 15, 30].forEach(function (m) {
      var on = lm === m, b = el('button', on ? 'btn sm' : 'btn ghost sm', t(on ? (lv.wait ? 'ad_live_q' : 'ad_live_cur') : 'ad_live_m').replace('%M', m));
      b.type = 'button'; b.disabled = !ok32;
      b.setAttribute('aria-pressed', String(on));
      b.addEventListener('click', function () { cmd(d, 'live', { m: m }, b, 'live'); });
      la.appendChild(b);
    });
    if (lv.until || lv.wait) {
      var lo = el('button', 'btn ghost sm', t('ad_live_off'));
      lo.type = 'button';
      lo.addEventListener('click', function () { cmd(d, 'live', { m: 0 }, lo, 'live'); });
      la.appendChild(lo);
    }
    tc.appendChild(la);
    tc.appendChild(noteEl('live', d));
    tc.appendChild(el('p', 'small', t('act_note').replace('%M', syncMin(det)) + (fwAtLeast(d, '3.1.3') ? ' ' + t('p_sms') : '')));
    tc.appendChild(msg);
    tc.appendChild(cmdRows(d, det));
    p.appendChild(tc);
    /* 2. the terminal */
    var tm = termFor(d.id), kc = el('div', 'card');
    kc.appendChild(el('h2', '', t('ad_term')));
    kc.appendChild(lvlBox(d, det));
    var logWait = busyArg(det, 'log.get', 'ram'), lsWait = busyArg(det, 'log.get', 'ls');
    var ka = el('div', 'acts');
    [[logWait ? 'ad_get_wait' : 'ad_get', function (b) { cmd(d, 'log.get', { k: 'ram' }, b, 'term'); }, 'btn sm', !ok32 || logWait],
     [lsWait ? 'ad_ls_wait' : 'ad_ls', function (b) { cmd(d, 'log.get', { k: 'ls' }, b, 'term'); }, 'btn ghost sm', !ok32 || lsWait],
     ['ad_copy', function () { copyPre(tm.pre, 'term', d); }, 'btn ghost sm', false],
     ['ad_save', function () { termSave(d); }, 'btn ghost sm', false],
     [tm.cut ? 'ad_showall' : 'ad_clear', function () {
       if (tm.cut) tm.cut = 0; else { tm.cut = tm.last; tm.cutT = nowS(); }
       redraw();
     }, 'btn ghost sm', false]].forEach(function (x) {
      var b = el('button', x[2], t(x[0]));
      b.type = 'button';
      b.disabled = x[3];
      b.addEventListener('click', function () { x[1](b); });
      ka.appendChild(b);
    });
    kc.appendChild(ka);
    kc.appendChild(noteEl('term', d));
    kc.appendChild(el('p', 'small', t('ad_budi')));
    if (logWait || lsWait) kc.appendChild(el('p', 'small', t('ad_term_wait')));
    /* the filters, "follow the end", the <pre> kept from the last drawing */
    if (!tm.pre) {
      tm.pre = el('pre', 'term'); tm.pre.setAttribute('tabindex', '0'); tm.pre.setAttribute('aria-label', t('ad_term'));
      keepPlace(tm.pre, tm);
    }
    var chips = catChips(function () { termPaint(); drawSessions(); });
    kc.appendChild(chips);
    kc.appendChild(el('p', 'small', t('ad_flt_p')));
    var fr = el('div', 'tfollow'), fl = el('label', 'sw'), fc = el('input'), te = el('button', 'btn ghost sm', t('ad_toend'));
    fc.type = 'checkbox'; fc.checked = tm.follow;
    fl.appendChild(fc); fl.appendChild(el('span', '', t('ad_follow')));
    te.type = 'button'; te.hidden = tm.follow;
    fc.addEventListener('change', function () { tm.follow = fc.checked; te.hidden = tm.follow; putPlace(tm.pre, tm); });
    te.addEventListener('click', function () { tm.follow = true; fc.checked = true; te.hidden = true; putPlace(tm.pre, tm); });
    tm.onFollow = function () { fc.checked = tm.follow; te.hidden = tm.follow; };
    var hid = el('span', 'small'), held = el('p', 'msg', t('ad_held'));
    held.hidden = true;
    fr.appendChild(fl); fr.appendChild(te); fr.appendChild(hid);
    kc.appendChild(fr);
    kc.appendChild(held);
    tm.ui = { chips: chips, hid: hid, held: held };
    kc.appendChild(tm.pre);
    sessHost = el('div', 'sess'); sessDev = d;
    kc.appendChild(sessHost);
    p.appendChild(kc);
    termPaint();
    drawSessions();
    if (!tm.last && !tm.fetched) { tm.fetched = true; termFetch(d.id, 5); }
    /* 3. diagnostics: every key the feeder sent */
    var dc = el('div', 'card');
    dc.appendChild(el('h2', '', t('ad_diag')));
    var ul = el('ul', 'rows diag'), keys = Object.keys(s).sort();
    [[t('ad_seen'), d.seen ? when(d.seen) + ' (' + ago(d.seen) + ')' : t('never')], [t('ad_syncs'), num(det.syncs || 0)]].concat(
      keys.map(function (k) { var v = s[k]; return [k, typeof v === 'string' ? v : JSON.stringify(v)]; })).forEach(function (x) {
      var li = el('li');
      li.appendChild(el('span', 'when', x[0]));
      li.appendChild(el('span', 'grow', x[1]));
      ul.appendChild(li);
    });
    dc.appendChild(ul);
    if (!keys.length) dc.appendChild(el('p', 'small', t('ad_none')));
    p.appendChild(dc);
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
  function mapInto(host, d, det) {
    if (d.ghost) { var gm = el('div', 'map mapempty'); gm.appendChild(el('p', 'empty', t('m_none'))); host.appendChild(gm); return; }
    var mine = d.pos, shared = devs.filter(function (x) { return x.pos; });
    if (!mine) {
      var pend = det.cfg && det.cfg.pending && det.cfg.pending.indexOf('cloud.share_pos') >= 0;
      host.appendChild(el('p', 'small', pend ? t('m_pending') : t('m_off')));
    }
    if (!shared.length) return;
    var m = el('div', 'map');
    host.appendChild(m);
    loadLeaflet().then(function (L) {
      if (!m.isConnected) return;
      var map = L.map(m, { scrollWheelZoom: false, attributionControl: true });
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
      if (route.dev === 'preview') { if (devs.length) render(); return; }
      var d = devById(route.dev), days = daysFor(route.sec), want = route.dev, sec = route.sec;
      if (!d) return render();
      load(want, days).then(function (det) {
        if (!det || !active || route.dev !== want || route.sec !== sec) return;
        devHead(d, det);
        if (sec === 'over') drawDev(d, det);
      });
    });
  }
  window.HFPortal = {
    standing: standing, waitText: waitText,
    cmdState: cmdState,           /* for tools/test-accounts.mjs */
    cmdName: cmdName, liveState: liveState, fwPct: fwPct, termText: termText, lsFiles: lsFiles,
    cfgVal: cfgVal, fwAtLeast: fwAtLeast, nextCall: nextCall,
    lineCats: lineCats, filterText: filterText, dlInfo: dlInfo, dur: dur, sessInfo: sessInfo, sessText: sessText,
    init: function (o) { api = o.api; signedOut = o.signedOut; appUrl = o.app || null; },
    lang: function (l) {
      lang = l;
      ['pair', 'profile', 'data'].forEach(function (s) { var a = $('nv_' + s); if (a) a.lastChild.textContent = t('h_' + s); });
      $('nvDevsH').textContent = t('nv_devs'); $('nvAcctH').textContent = t('nv_acct');
      $('pRefresh').title = t('refresh'); if ($('mMenu')) $('mMenu').setAttribute('aria-label', t('nv_menu'));
      if (active) render();
    },
    enter: function () {
      var first = !active;
      active = true;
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
    }
  };
  document.addEventListener('DOMContentLoaded', function () {
    var m = $('mMenu'), rf = $('pRefresh'), sel = $('mDev');
    if (m) { m.appendChild(icon('menu')); m.addEventListener('click', function () { $('app').classList.toggle('menu'); }); }
    if (sel) sel.addEventListener('change', function () { location.hash = href(sel.value, route.dev ? route.sec : 'over'); });
    if (rf) { rf.appendChild(icon('refresh')); rf.addEventListener('click', function () { cache = {}; tick(); render(); }); }
    ['pair', 'profile', 'data'].forEach(function (s) { var a = $('nv_' + s); if (a) a.insertBefore(icon(s), a.firstChild); });
    var rs = null;
    window.addEventListener('resize', function () { clearTimeout(rs); rs = setTimeout(function () { if (active && route.dev && route.sec === 'over') redraw(); }, 200); });
  });
})();
