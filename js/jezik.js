/* =========================================================================
   The language of the page by the COUNTRY it is opened from
   (owner, 2027-01-02: "da se avtomatsko jezik prilagodi državi").
   Loaded in <head> of every public page, before anything reads "hf_lang".

   Order:  1) ?lang=xx in the address, for this visit
           2) what the visitor chose with the flag, for good
           3) search engines and link previews: Slovenian, without asking
              (Google looks from the USA; the other languages have ?lang=)
           4) the country: see DRZAVE. Elsewhere the browser's language, or English.
   Where the country comes from: when the device's time zone and language already
   name the same country nothing is asked. Otherwise our own Cloudflare Worker's
   address answers /cdn-cgi/trace with "loc=SI". Only these two letters are read and
   they are kept in this tab only. No answer in 1.2 s: the last language, the time zone, the browser.

   data-caka="1"  the page stays hidden (html.prevod, css/stran.css) until the
                  language is in, 2.5 s at most. Other pages change over by their <select>.
   hf_lang         the language now, read and written by all pages, the chat and the account's app
   hf_lang_izbran  what the visitor chose by hand
   hf_lang_sam     what this file last put into hf_lang: another value there = chosen in the account's app
   ========================================================================= */
(function () {
  var D = document, H = D.documentElement, me = D.currentScript, caka = me.getAttribute('data-caka') === '1';
  var KJE = 'https://huntersfeeder.miha-peterlea.workers.dev/cdn-cgi/trace';
  var DRZAVE = { SI: 'sl', HR: 'hr', BA: 'hr', RS: 'hr', ME: 'hr', IT: 'it', SM: 'it', VA: 'it', DE: 'de', AT: 'de', LI: 'de', LU: 'de' };
  var PASOVI = { Ljubljana: 'sl', Zagreb: 'hr', Sarajevo: 'hr', Podgorica: 'hr', Rome: 'it', San_Marino: 'it', Vatican: 'it', Berlin: 'de', Busingen: 'de', Vienna: 'de', Vaduz: 'de', Luxembourg: 'de' };
  var jezik = null, znan = false, cakajo = [];

  function ok(l) { return /^(sl|en|hr|it|de)$/.test(l || ''); }
  function beri(s, k) { try { return window[s].getItem(k); } catch (e) { return null; } }
  function pisi(s, k, v) { try { window[s].setItem(k, v); } catch (e) { } }
  function brskalnik() {
    var a = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    for (var i = 0; i < a.length; i++) { var l = String(a[i]).slice(0, 2).toLowerCase(); if (ok(l)) return l; }
    return '';
  }
  function pas() { try { return PASOVI[Intl.DateTimeFormat().resolvedOptions().timeZone.replace('Europe/', '')] || ''; } catch (e) { return ''; } }
  function shrani(l) { pisi('localStorage', 'hf_lang', l); pisi('localStorage', 'hf_lang_sam', l); }
  function izDrzave(c) {
    var b = brskalnik();
    if (c === 'CH') return b === 'it' ? 'it' : 'de';
    return DRZAVE[c] || b || 'en';
  }
  function izberi() { /* a page with a <select> changes over by it, as the flag in the top bar does */
    var s = D.getElementById('langSelect') || D.getElementById('lang');
    if (caka || !s || s.value === jezik) return;
    s.value = jezik; s.dispatchEvent(new Event('change', { bubbles: true }));
  }
  function je(l) {
    if (znan) return;
    znan = true; jezik = l; shrani(l);
    if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', izberi); else izberi();
    cakajo.splice(0).forEach(function (f) { f(l); });
  }
  function izbran(l) { /* by the visitor's own hand */
    if (!ok(l)) return;
    jezik = l; znan = true; cakajo = [];
    shrani(l); pisi('localStorage', 'hf_lang_izbran', l); pisi('sessionStorage', 'hf_lang_obisk', l);
    try { /* ?lang=xx would win again after a reload */
      var u = new URL(location.href);
      if (u.searchParams.has('lang')) { u.searchParams.delete('lang'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); }
    } catch (e) { }
  }
  window.hfJezik = { izbran: izbran, ko: function (f) { if (znan) f(jezik); else cakajo.push(f); } };
  D.addEventListener('change', function (e) { if (e.isTrusted && /^(langSelect|lang)$/.test(e.target.id || '')) izbran(e.target.value); });

  var q = new URLSearchParams(location.search).get('lang'), bil = beri('localStorage', 'hf_lang'), sam = beri('localStorage', 'hf_lang_sam'), moj = beri('localStorage', 'hf_lang_izbran');
  var robot = /bot|crawl|spider|slurp|inspection|lighthouse|preview|facebookexternalhit/i.test(navigator.userAgent);
  if (!sam) { /* before 2027-01-02 every visit saved its language: only one that differs from the browser's was chosen */
    var n = (navigator.language || '').slice(0, 2).toLowerCase(); sam = ok(n) ? n : 'sl';
  }
  if (ok(bil) && bil !== sam) { moj = bil; pisi('localStorage', 'hf_lang_izbran', bil); pisi('sessionStorage', 'hf_lang_obisk', bil); }
  var obisk = beri('sessionStorage', 'hf_lang_obisk'), drzava = beri('sessionStorage', 'hf_drzava');
  if (ok(q)) { pisi('sessionStorage', 'hf_lang_obisk', q); je(q); }
  else if (ok(obisk)) je(obisk);
  else if (ok(moj)) je(moj);
  else if (robot) je('sl');
  else if (drzava) je(izDrzave(drzava));
  else if (pas() && pas() === brskalnik()) je(pas());
  else {
    var sicer = ok(bil) ? bil : pas() || brskalnik() || 'en', x = new XMLHttpRequest();
    shrani(sicer);          /* what a page shows while the answer is on its way */
    x.onload = function () { var m = /^loc=([A-Z]{2})$/m.exec(x.status === 200 ? x.responseText : ''); if (m && m[1] !== 'XX') { pisi('sessionStorage', 'hf_drzava', m[1]); je(izDrzave(m[1])); } else je(sicer); };
    x.onerror = x.ontimeout = function () { je(sicer); };
    try { x.open('GET', KJE); x.timeout = 1200; x.send(); } catch (e) { je(sicer); }
  }
  if (caka && !(znan && jezik === 'sl')) { H.classList.add('prevod'); setTimeout(function () { H.classList.remove('prevod'); }, 2500); }
})();
