/* ============================================================================
   HuntersFeeder: the home page and the development gallery (2026-12-28).

   One script for both pages, loaded at the end of <body>:
     1 language      texts in the markup are Slovenian; the page's own translations are in
                     window.HF_STRAN (inline in the page), the shared ones in UI below
     2 clips         muted films that play while they are in view, the sound button, steps
     3 slideshow     "Prednosti" [data-dia]       4 moving strip  "Razvoj" [data-tece]
     5 larger view   pictures (.gs), the film ([data-film]), old newsletter links (#zadnja-vezja ...)
     6 sharing       the QR code                  7 the sky (the app's own drawing) and the setting
     8 the phone that types                       9 the phone beside the film
     10 the feeder in 30 seconds (phone only)
   The form's logic is inline in index.html, Bambi is js/chat.js, the top bar js/topbar.js.

   The feeder's app and its SMS exist in Slovenian and English only: keys x_... are the words
   of the app and <img data-en="..."> the English pictures; both serve every language but sl.
   ========================================================================== */
(function () {
  "use strict";
  var D = document, $ = function (i) { return D.getElementById(i); }, all = function (s, r) { return [].slice.call((r || D).querySelectorAll(s)); };
  var me = D.currentScript, base = (me && me.getAttribute("data-base")) || "", P = window.HF_STRAN || {};
  var still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // data saver: the clips wait for the play button (a guess of the browser that the signal is slow is no reason, they wait until enough is loaded)
  var varcno = !!(navigator.connection || {}).saveData;

  /* ---------- 1 language ---------- */
  var LANGS = ["sl", "en", "hr", "it", "de"];
  var UI = {
    sl: { u_vec: "Povečana slika", u_prej: "Prejšnja slika", u_nasl: "Naslednja slika", u_zap: "Zapri", u_kor: "Navodila za ta korak", u_deli: "Deli stran", u_hv: "Hvala, ker deliš moje trdo delo. To mi veliko pomeni.", u_qr: "Koda QR za huntersfeeder.com", u_poslji: "Deli povezavo", u_kop: "Kopiraj povezavo", u_shr: "Shrani kodo QR",
          kopirano: "Povezava kopirana", nikop: "Kopiranje tu ni mogoče", odpri: "Povečaj", korak: "Predvajaj video pri koraku", film: "Od paketa do prvega SMS-a", igraj: "Predvajaj posnetke", ustavi: "Ustavi posnetke", zvok1: "Vklopi zvok", zvok0: "Izklopi zvok", dia1: "Menjaj samodejno", dia0: "Ustavi menjavanje", trak1: "Slike naj se premikajo", trak0: "Ustavi premikanje slik", pog1: "Predvajaj pogovor", pog0: "Ustavi pogovor", danes: "SMS, danes ob 12:16", tipke: "QWERTZUIOPŠ|ASDFGHJKLČŽ|YXCVBNM", presledek: "presledek", poslji: "Pošlji", meseci: "FMAMJJASOND" },
    en: { u_vec: "Enlarged picture", u_prej: "Previous picture", u_nasl: "Next picture", u_zap: "Close", u_kor: "Instructions for this step", u_deli: "Share this page", u_hv: "Thank you for sharing my hard work. It means a lot to me.", u_qr: "QR code for huntersfeeder.com", u_poslji: "Share the link", u_kop: "Copy the link", u_shr: "Save the QR code",
          kopirano: "Link copied", nikop: "Copying is not possible here", odpri: "Enlarge", korak: "Play the video at step", film: "From the box to the first SMS", igraj: "Play the clips", ustavi: "Pause the clips", zvok1: "Turn sound on", zvok0: "Turn sound off", dia1: "Change automatically", dia0: "Stop changing", trak1: "Let the pictures move", trak0: "Stop the pictures", pog1: "Play the conversation", pog0: "Stop the conversation", danes: "Text message, today 12:16", tipke: "QWERTYUIOP|ASDFGHJKL|ZXCVBNM", presledek: "space", poslji: "Send", meseci: "FMAMJJASOND" },
    hr: { u_vec: "Povećana slika", u_prej: "Prethodna slika", u_nasl: "Sljedeća slika", u_zap: "Zatvori", u_kor: "Upute za ovaj korak", u_deli: "Podijeli stranicu", u_hv: "Hvala što dijeliš moj trud. To mi puno znači.", u_qr: "QR kod za huntersfeeder.com", u_poslji: "Podijeli poveznicu", u_kop: "Kopiraj poveznicu", u_shr: "Spremi QR kod",
          kopirano: "Poveznica kopirana", nikop: "Kopiranje ovdje nije moguće", odpri: "Povećaj", korak: "Pokreni video kod koraka", film: "Od paketa do prvog SMS-a", igraj: "Pokreni snimke", ustavi: "Zaustavi snimke", zvok1: "Uključi zvuk", zvok0: "Isključi zvuk", dia1: "Mijenjaj automatski", dia0: "Zaustavi izmjenu", trak1: "Neka se slike pomiču", trak0: "Zaustavi slike", pog1: "Pokreni razgovor", pog0: "Zaustavi razgovor", danes: "SMS, danas u 12:16", tipke: "QWERTZUIOPŠĐ|ASDFGHJKLČĆŽ|YXCVBNM", presledek: "razmak", poslji: "Pošalji", meseci: "VOTSLSKRLSP" },
    it: { u_vec: "Immagine ingrandita", u_prej: "Immagine precedente", u_nasl: "Immagine successiva", u_zap: "Chiudi", u_kor: "Istruzioni per questo passo", u_deli: "Condividi la pagina", u_hv: "Grazie perché condividi il mio duro lavoro. Per me significa molto.", u_qr: "Codice QR per huntersfeeder.com", u_poslji: "Condividi il link", u_kop: "Copia il link", u_shr: "Salva il codice QR",
          kopirano: "Link copiato", nikop: "Qui non è possibile copiare", odpri: "Ingrandisci", korak: "Guarda il video al passo", film: "Dalla scatola al primo SMS", igraj: "Avvia i filmati", ustavi: "Ferma i filmati", zvok1: "Attiva l'audio", zvok0: "Disattiva l'audio", dia1: "Cambia automaticamente", dia0: "Ferma il cambio", trak1: "Fai scorrere le immagini", trak0: "Ferma le immagini", pog1: "Avvia la conversazione", pog0: "Ferma la conversazione", danes: "SMS, oggi alle 12:16", tipke: "QWERTYUIOP|ASDFGHJKL|ZXCVBNM", presledek: "spazio", poslji: "Invia", meseci: "FMAMGLASOND" },
    de: { u_vec: "Vergrößertes Bild", u_prej: "Vorheriges Bild", u_nasl: "Nächstes Bild", u_zap: "Schließen", u_kor: "Anleitung zu diesem Schritt", u_deli: "Seite teilen", u_hv: "Danke, dass Sie meine Arbeit teilen. Das bedeutet mir viel.", u_qr: "QR-Code für huntersfeeder.com", u_poslji: "Link teilen", u_kop: "Link kopieren", u_shr: "QR-Code speichern",
          kopirano: "Link kopiert", nikop: "Kopieren ist hier nicht möglich", odpri: "Vergrößern", korak: "Video abspielen bei Schritt", film: "Vom Paket zur ersten SMS", igraj: "Filme abspielen", ustavi: "Filme anhalten", zvok1: "Ton einschalten", zvok0: "Ton ausschalten", dia1: "Automatisch wechseln", dia0: "Wechsel anhalten", trak1: "Bilder laufen lassen", trak0: "Bilder anhalten", pog1: "Gespräch abspielen", pog0: "Gespräch anhalten", danes: "SMS, heute um 12:16", tipke: "QWERTZUIOPÜ|ASDFGHJKLÖÄ|YXCVBNM", presledek: "Leerzeichen", poslji: "Senden", meseci: "FMAMJJASOND" }
  };
  // the words of the feeder: the exact texts of its SMS and app (src/feeding.cpp, sms.cpp, safety.cpp, the app's lang files)
  var APP = {
    sl: { x_info: "Bat 91%|Omr A1 100%|Hrana ZADOSTI|Avto DA cez 5h14m", x_poro2: "Hranjenje (SMS): 100% 3s|Zdravje motorja: 96%|Nivo hrane: ZADOSTI|Naslednje krmljenje: Cez 5h", x_hrani: "HRANI 3", x_hranim: "Hranjenje 3s" },
    en: { x_info: "Bat 91%|Net A1 100%|Food ENOUGH|Auto ON next 5h14m", x_poro2: "Feed (SMS): 100% 3s|Motor health: 96%|Food level: ENOUGH|Next feed: in 5h", x_hrani: "FEED 3", x_hranim: "Feeding 3s",
          x_stop: "STOP", x_poro: "Feed (schedule): 100% 3s<br>Motor health: 96%<br>Food level: ENOUGH<br>Next feed: in 24h", x_porok: "Feed (schedule): 100% 3s<br>Food level: ENOUGH", x_prazno: "Feed (schedule): SKIPPED<br>Food level: EMPTY - refill!", x_bat: "Warning: battery 19%.", x_niv: "Food level:<br>EMPTY",
          x_samo: "Automatic feeding at", x_ob: "At", x_mrak: "Dusk offset", x_zamik: "Offset", x_i1: "Lakeside", x_i2: "Beaver Valley", x_i3: "North Slope" }
  };
  var VRSTE = [["data-i18n", null], ["data-i18n-aria", "aria-label"], ["data-i18n-alt", "alt"]], SL = {}, lang = "sl", ob = [];
  function vsi(f) { VRSTE.forEach(function (v) { all("[" + v[0] + "]").forEach(function (e) { f(e, e.getAttribute(v[0]), v[1]); }); }); }
  vsi(function (e, k, a) { if (SL[k] === undefined) SL[k] = a ? e.getAttribute(a) || "" : e.innerHTML; });
  function T(k) { return UI[lang][k]; }
  function A(k) { return APP[lang === "sl" ? "sl" : "en"][k]; }
  function obJeziku(f) { ob.push(f); }                    // called at the start and on every change of language
  function naslov(e, t) { e.setAttribute("aria-label", t); }
  function nastaviJezik(l) {
    if (LANGS.indexOf(l) < 0) l = "sl";
    lang = l;
    var d = l === "sl" ? SL : Object.assign({}, SL, APP.en, UI[l], (P.tr || {})[l]);
    vsi(function (e, k, a) { if (d[k] === undefined) return; if (a) e.setAttribute(a, d[k]); else e.innerHTML = String(d[k]).replace(/SMS-(?!\u2060)/g, "SMS-\u2060"); });
    // a picture that still waits (data-src, chapter 2) gets the language's picture when its turn comes
    all("img[data-en]").forEach(function (i) { var s = i.dataset.sl || (i.dataset.sl = i.getAttribute("src") || i.dataset.src), n = l === "sl" ? s : i.dataset.en; if (i.dataset.src) i.dataset.src = n; else if (i.getAttribute("src") !== n) i.src = n; });
    all(".gs").forEach(function (b) { var s = b.querySelector("span"), i = b.querySelector("img"); if (!s) return; i.alt = s.textContent.replace(/\u00AD/g, "").trim(); naslov(b, T("odpri") + ": " + i.alt); });
    all(".ks").forEach(function (b, n) { var h = b.closest("li").querySelector("h3"); naslov(b, T("korak") + " " + (n + 1) + ": " + h.textContent); });
    all(".stol span").forEach(function (s, n) { s.textContent = T("meseci").charAt(n); });
    ob.forEach(function (f) { f(); });
    D.documentElement.lang = l; D.documentElement.classList.remove("prevod");
    if (P.titles && P.titles[l]) D.title = P.titles[l];
    try { localStorage.setItem("hf_lang", l); } catch (e) { }
    D.dispatchEvent(new CustomEvent("hf-lang-change", { detail: l }));   // the chat, the form and the top bar listen
  }
  window.hfSetLang = nastaviJezik;                          // the flag in the top bar calls this
  /* 1) ?lang=xx in the address (shared links, search results)  2) the visitor's earlier choice
     3) the browser's language, except for search engines, which always get Slovenian so that the
     main address is indexed in Slovenian (the others have their own ?lang= addresses, see <head>) */
  function zacetniJezik() {
    var l = new URLSearchParams(location.search).get("lang");
    if (LANGS.indexOf(l) < 0) { l = null; try { l = localStorage.getItem("hf_lang"); } catch (e) { } }
    if (LANGS.indexOf(l) < 0) { var n = (navigator.language || "").slice(0, 2).toLowerCase(), bot = /bot|crawl|spider|slurp|inspection|lighthouse|preview|facebookexternalhit/i.test(navigator.userAgent); l = !bot && LANGS.indexOf(n) >= 0 ? n : "sl"; }
    return l;
  }

  var IP = '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M3 2h3.6v12H3zM9.4 2H13v12H9.4z"/></svg>', II = '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M3.5 1.5v13l10.5-6.5z"/></svg>';
  function gledaj(e, f, t) { new IntersectionObserver(function (E) { f(E[E.length - 1].isIntersecting); }, { threshold: t || .3 }).observe(e); }
  var o = $("vecja");

  /* ---------- 2 clips: play in view, can be stopped, still for those who asked for less motion ---------- */
  var KL = all("video[data-klip]"), UST = all(".ust"), off = still || varcno;
  // a phone or a tablet, also one that says it has a mouse (some Samsung phones do)
  var prst = !matchMedia("(hover:hover)").matches || (navigator.maxTouchPoints > 0 && innerWidth <= 1024), jabolko = !!window.WebKitPlaybackTargetAvailabilityEvent || !!(window.CSS && CSS.supports && CSS.supports("-webkit-touch-callout", "none"));
  /* A phone that saves its battery refuses to play even a muted clip. Then js/film.js draws the same clip on a canvas over it (v.hfP);
     if that does not work either, zal(): the still picture stays and the first tap anywhere starts the clip. */
  var platno = null;
  function predvajaj(v, znova, zal) {
    v.hfHoce = true; if (v.hfP) { v.hfP.go(znova); return; } if (v.hfN) return; if (znova) v.currentTime = 0;
    var p = v.play(); if (p) p.catch(function (e) {
      if (!e || e.name !== "NotAllowedError" || !v.hfHoce) return; if (!v.muted) { v.muted = true; predvajaj(v, false, zal); return; } if (v.hfN || v.hfP) return; v.hfN = true;
      platno = platno || new Promise(function (ok, ne) { var s = D.createElement("script"); s.src = base + "js/film.js?v=20261228c"; s.onload = ok; s.onerror = ne; D.head.appendChild(s); });
      platno.then(function () { return window.hfPlatno(v); }).then(function (P) { v.hfN = false; v.hfP = P; if (v.hfHoce) P.go(); }).catch(function () { v.hfN = false; if (zal) zal(); });
    });
  }
  function stoj(v) { v.hfHoce = false; v.pause(); if (v.hfP) v.hfP.stop(); }
  var zavrnjen = false;
  function brez() { off = true; klipi(); zdaj(); if (zavrnjen) return; zavrnjen = true; D.addEventListener("click", function prvi(e) { D.removeEventListener("click", prvi, true); zavrnjen = false; if (e.target.closest && e.target.closest(".ust,.zvok")) return; off = false; klipi(); }, true); }
  function klipi() {   // data-mir: the still picture for those whose clip does not play (less motion, data saver, a phone that refuses)
    KL.forEach(function (v) { if (off && v.dataset.mir && !v.currentTime) v.poster = v.dataset.mir; if (off || v.dataset.caka || v.dataset.proc !== "1" || D.hidden) stoj(v); else predvajaj(v, false, brez); });
    UST.forEach(function (b) { b.innerHTML = off ? II : IP; naslov(b, T(off ? "igraj" : "ustavi")); });
  }
  KL.forEach(function (v) { gledaj(v, function (a) { v.dataset.proc = a ? "1" : "0"; klipi(); }, .25); });
  UST.forEach(function (b) { b.addEventListener("click", function () { off = !off; KL.forEach(function (v) { v.dataset.caka = ""; }); klipi(); }); });
  // The clip starts when nothing can stop it any more; until then its first picture stands (the same picture, so nobody sees the wait):
  // the page has been drawing evenly for 0.3 s (1.5 s at most) and the browser says that the clip can run through on this signal, or 2 s of it are
  // loaded ahead and the connection does not say it is slow (7 s at most, or when nothing is being loaded). (2026-12-30, owner: "video naj se začne
  // nekje 3 sekunde prej": it waited for 0.3 s of even drawing, 3 s at most, and always for "run through"; a good connection now starts up to 1 s sooner.
  // index.html loads it from the start. Only "can go on playing" was tried too: at 4 Mbit/s it stopped for 0.4 s right after the start.)
  // Safari waits by itself and loads nothing before play(), so there it is called at once.
  var pocasi = ((navigator.connection || {}).downlink || 10) < 2;
  function dovolj(v) { var B = v.buffered, k = B.length ? B.end(B.length - 1) - v.currentTime : 0; return v.readyState > 3 || !pocasi && v.readyState > 2 && k >= 2; }
  KL.forEach(function (v) {
    if (off || jabolko) return;
    var t = 0, mir = 0, p = 0, u = setInterval(function () { t += 100; if (v.dataset.caka && (t < 1500 && mir < 300 || t < 7000 && !dovolj(v) && (v.networkState === 2 || t < 700))) return; clearInterval(u); v.dataset.caka = ""; klipi(); }, 100);
    function risanje(n) { var d = n - p; p = n; mir = d < 45 ? mir + d : 0; if (v.dataset.caka) requestAnimationFrame(risanje); }
    v.dataset.caka = "1"; v.preload = "auto"; requestAnimationFrame(risanje);
  });
  D.addEventListener("visibilitychange", klipi); obJeziku(klipi);

  /* The pictures lower on the page wait for the clip (2026-12-30, owner: "naloži jih ko se začne skrolanje navzdol, + 1.5 sekunde"): index.html gives
     them data-src, and they get their src at the first scroll down (also a jump to a heading, or the browser putting back where one was), 1.5 s after
     the clip on top runs, at once where no clip will run (less motion, data saver, a refused clip, the gallery) and after 10 s whatever happened.
     On 4 Mbit/s the clip had waited 3.6 s for its first bytes behind 0.9 MB of them. loading="lazy" stays: with a src they still come only as the page
     nears them. One already on the screen (a tall window) gets it at once. */
  var y0 = scrollY, nalozene = false;
  function slike(vse) { all("img[data-src]").forEach(function (i) { var r = vse || i.getBoundingClientRect(); if (vse || r.bottom > 0 && r.top < innerHeight + 200) { i.src = i.dataset.src; i.removeAttribute("data-src"); } }); }   // bottom 0: not drawn (a hidden card)
  function zdaj() { if (nalozene) return; nalozene = true; removeEventListener("scroll", dolSlike); slike(true); }
  function dolSlike() { if (scrollY > y0) zdaj(); }
  addEventListener("scroll", dolSlike, { passive: true }); slike(false);
  if (!KL.length || off || scrollY > 100) zdaj(); else { KL[0].addEventListener("playing", function () { setTimeout(zdaj, 1500); }, { once: true }); setTimeout(zdaj, 10000); }

  /* the steps. With a mouse: the clip plays under it, a click opens the film at that step. With a finger: the step that stands a little above
     the middle of the screen plays by itself, a tap stops it or starts it, nothing opens (owner, 2026-12-28). */
  var dotikKoraka = null;
  all("[data-lebdi]").forEach(function (d) {
    var K = all(".ks", d), rocno = null, zadnji = null, cak = 0;
    function igraj(b) { K.forEach(function (k) { var v = k.querySelector("video"), a = k === b; if (a === k.classList.contains("igra")) return; k.classList.toggle("igra", a); if (a) predvajaj(v, true, function () { k.classList.remove("igra"); }); else stoj(v); }); }
    if (prst) {
      d.classList.add("prst");
      var naj = function () { // the nearest to the line at 42 % of the free screen; one tapped by hand keeps its state until another is nearest
        cak = 0; var h = innerHeight, r0 = 70 + (h - 70) * .42, b = null, m = 1e9; if (D.hidden) { igraj(null); return; }
        K.forEach(function (k) { var r = k.getBoundingClientRect(), y = r.top + r.height / 2, x = Math.abs(y - r0); if (y > 90 && y < h * .9 && x < m) { m = x; b = k; } });
        if (b !== zadnji) { zadnji = b; rocno = null; } if (!rocno) igraj(still || varcno ? null : b);
      };
      dotikKoraka = function (b) { rocno = b; igraj(b.classList.contains("igra") ? null : b); };
      addEventListener("scroll", function () { if (!cak) cak = setTimeout(naj, 120); }, { passive: true }); D.addEventListener("visibilitychange", naj); naj();
    } else if (!still) K.forEach(function (k) { k.addEventListener("mouseenter", function () { igraj(k); }); k.addEventListener("mouseleave", function () { igraj(null); }); k.addEventListener("focus", function () { var t = true; try { t = k.matches(":focus-visible"); } catch (e) { } if (t) igraj(k); }); k.addEventListener("blur", function () { igraj(null); }); });
    gledaj(d, function (v) { if (v) { if (!varcno && !still) K.forEach(function (k) { k.querySelector("video").preload = "auto"; }); } else igraj(null); }, .05);
  });

  // on a phone the deer comes out under Bambi's button only at the end of the page (css: body.dol)
  function dol() { D.body.classList.toggle("dol", scrollY + innerHeight > D.documentElement.scrollHeight - 160); }
  addEventListener("scroll", dol, { passive: true }); dol();

  /* ---------- 3 slideshow. On a computer the slides change in one place; on a phone (820 px and less) they are cards on a strip that is
     pushed left and right with the finger and moves on by itself (css: section 7 of stran.css).
     (owner, 2027-01-01: "nobody will wait or push left and right before they know what it is about") First all six at once (.vsi). When they have
     stood whole on the screen for VSE ms they blur, zoom out and the first card is there; a tap on a picture opens its card at once. Once a visit. ---------- */
  var VSE = 1900;
  all("[data-dia]").forEach(function (d) {
    var S = all(".sl", d), n = S.length, B = all("[data-na]", d), run = !still, vid = false, nad = false, mir = 0, t = 0, i = -1, us = 0, p = d.querySelector(".pav"), k = d.querySelector(".kup"), ozko = matchMedia("(max-width:820px)");
    var Z = S[0].cloneNode(true); Z.classList.add("dv"); Z.classList.remove("on"); Z.setAttribute("aria-hidden", "true"); k.appendChild(Z); d.classList.add("zivo");   // the first card once more at the end: the strip has no end
    var V = d.querySelector(".vsi"), O = d.querySelector(".oder"), ck = 0; if (V) S[0].classList.remove("on");   // V: still open
    function zapri(q) {
      clearTimeout(ck); if (!V) return; var v = V, f = v.contains(D.activeElement); V = null; d.classList.remove("vse");
      if (still) v.hidden = true; else { d.classList.add("prehod"); setTimeout(function () { d.classList.remove("prehod"); v.hidden = true; }, 670); }
      go(q, true); if (f) B[q].focus({ preventScroll: true });
    }
    function glej() { // whole on the screen (or as much of it as the screen can hold)?
      if (!V) { removeEventListener("scroll", glej); return; }
      var r = O.getBoundingClientRect(), h = innerHeight - 67, v = Math.min(r.bottom, innerHeight) - Math.max(r.top, 67), c = !D.hidden && v >= Math.min(r.height * .94, h * .88);
      if (!c) { clearTimeout(ck); ck = 0; } else if (!ck) ck = setTimeout(function () { zapri(0); }, VSE);
    }
    function arm() {
      if (V) return; clearTimeout(t); var tece = run && vid && !nad && !D.hidden, w = Math.max(+S[i].dataset.ms || +d.dataset.dia, mir - Date.now()); d.style.setProperty("--ms", w + "ms");
      if (tece) t = setTimeout(function () { go(i + 1); }, w); p.innerHTML = run ? IP : II; naslov(p, T(run ? "dia0" : "dia1")); d.classList.toggle("tece", tece);
    }
    function kaz(q) { if (q === i) return; i = q; S.forEach(function (s, j) { var a = j === i; s.classList.toggle("on", a); if (a) s.classList.add("bil"); s.setAttribute("aria-hidden", String(!a)); }); Z.classList.toggle("on", !i); Z.classList.toggle("bil", !i); B.forEach(function (b) { b.setAttribute("aria-current", String(+b.dataset.na === i)); }); S[i].dispatchEvent(new CustomEvent("dia")); arm(); }
    function lega(e) { return e.offsetLeft - S[0].offsetLeft; }
    function go(q, takoj) { if (!ozko.matches) { kaz((q + n) % n); return; } k.scrollTo({ left: lega(q >= n ? Z : S[Math.max(0, q)]), behavior: still || takoj ? "instant" : "smooth" }); if (takoj) kaz(q % n); }
    function umiri() { if (!ozko.matches || nad) return; if (Math.abs(k.scrollLeft - lega(Z)) < 4) k.scrollTo({ left: 0, behavior: "instant" }); S.forEach(function (s, j) { if (j !== i) s.classList.remove("bil"); }); }
    k.addEventListener("scroll", function () { if (!ozko.matches || V) return; var m = 1e9, b = 0; S.concat(Z).forEach(function (s, j) { var x = Math.abs(lega(s) - k.scrollLeft); if (x < m) { m = x; b = j; } }); kaz(b % n); clearTimeout(us); us = setTimeout(umiri, 140); }, { passive: true });
    // the finger has it: no moving on by itself while it is held, and 5 s after
    k.addEventListener("touchstart", function () { nad = true; arm(); }, { passive: true }); ["touchend", "touchcancel"].forEach(function (e) { k.addEventListener(e, function () { nad = false; mir = Date.now() + 5000; arm(); clearTimeout(us); us = setTimeout(umiri, 140); }, { passive: true }); });
    B.forEach(function (b) { b.addEventListener("click", function () { if (ozko.matches) mir = Date.now() + 5000; else run = false; go(+b.dataset.na); arm(); }); }); p.addEventListener("click", function () { run = !run; mir = 0; arm(); });
    if (V) {
      all("[data-vk]", V).forEach(function (b) { b.addEventListener("click", function () { if (ozko.matches) mir = Date.now() + 5000; else run = false; zapri(+b.dataset.vk); }); });
      addEventListener("scroll", glej, { passive: true }); addEventListener("resize", glej); D.addEventListener("visibilitychange", glej); glej();
    } else kaz(0);
    var sir = innerWidth; addEventListener("resize", function () { if (innerWidth === sir) return; sir = innerWidth; if (ozko.matches && !V) go(i, true); arm(); });
    gledaj(d, function (v) { vid = v; arm(); }, .35); D.addEventListener("visibilitychange", arm); obJeziku(function () { if (ozko.matches && !V) go(i, true); arm(); });
  });

  /* ---------- 4 pictures that move on by themselves: one card every data-tece ms; a touch or the arrows give them a rest, the button stops them ---------- */
  all("[data-tece]").forEach(function (d) {
    var r = d.querySelector(".drs"), C = all(".gs", r), n = C.length, ms = +d.dataset.tece, run = !still, vid = false, nad = false, mir = 0, i = 0, p = d.querySelector(".pav"), tx = 0;
    C.forEach(function (c, k) { c.dataset.i = k; var z = c.cloneNode(true); z.classList.add("dv"); z.tabIndex = -1; z.setAttribute("aria-hidden", "true"); r.appendChild(z); });
    function kje(k) { return r.children[k].offsetLeft - r.children[0].offsetLeft; }
    function zdaj() { var s = r.scrollLeft, b = 0, m = 1e9; for (var k = 0; k < r.children.length; k++) { var x = Math.abs(kje(k) - s); if (x < m) { m = x; b = k; } } return b; }
    function na(k) { i = zdaj(); if (i >= n) { i -= n; r.scrollTo({ left: r.scrollLeft - kje(n), behavior: "instant" }); } if (i + k < 0) { r.scrollTo({ left: kje(i + n), behavior: "instant" }); i += n; } i += k; r.scrollTo({ left: kje(i), behavior: still ? "instant" : "smooth" }); }
    function znak() { p.innerHTML = run ? IP : II; naslov(p, T(run ? "trak0" : "trak1")); }
    function pocij(t) { mir = Date.now() + t; }
    setInterval(function () { if (run && vid && !nad && !D.hidden && Date.now() > mir && !o.open) na(1); }, ms);
    d.querySelector(".pre").addEventListener("click", function () { pocij(6000); na(-1); }); d.querySelector(".nas").addEventListener("click", function () { pocij(6000); na(1); }); p.addEventListener("click", function () { run = !run; mir = 0; znak(); });
    r.addEventListener("touchstart", function (e) { nad = true; tx = e.touches[0].clientX; }, { passive: true }); ["touchend", "touchcancel"].forEach(function (t) { r.addEventListener(t, function (e) { nad = false; if (e.changedTouches[0] && Math.abs(e.changedTouches[0].clientX - tx) > 12) pocij(5000); }, { passive: true }); });
    r.addEventListener("wheel", function (e) { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) pocij(5000); }, { passive: true }); r.addEventListener("keydown", function () { pocij(5000); });
    gledaj(d, function (v) { vid = v; }, .4); obJeziku(function () { znak(); naslov(d.querySelector(".pre"), T("u_prej")); naslov(d.querySelector(".nas"), T("u_nasl")); });
  });

  /* ---------- 5 larger view ---------- */
  var vs = $("vs"), vv = $("vv"), vn = $("vn"), vk = $("vk"), L = [], j = 0;
  function pok(i) { j = (i + L.length) % L.length; var b = L[j], s = b.querySelector("img"), u = b.dataset.video, z = s.getAttribute("src") || s.dataset.src; vv.pause(); vs.hidden = !!u; vv.hidden = !u; if (u) { vv.src = u; vv.poster = z; vv.play().catch(function () { }); } else { vv.removeAttribute("src"); vs.src = z; vs.alt = s.alt; vs.style.background = b.classList.contains("ris") ? "#fff" : ""; } vn.textContent = s.alt; }
  function odpri(b) { if (b.classList.contains("dv")) b = b.parentNode.querySelector('.gs[data-i="' + b.dataset.i + '"]'); L = all(".gs:not(.dv)").filter(function (x) { return x.offsetParent; }); var i = L.indexOf(b); if (i < 0) { L = [b]; i = 0; } o.classList.toggle("sam", L.length < 2); if (vk) vk.hidden = true; pok(i); if (!o.open) o.showModal(); }
  D.addEventListener("click", function (e) {
    var b = e.target.closest(".gs"); if (b) { odpri(b); return; }
    // the whole film starts where the owner's own footage starts, a step at its own second
    b = e.target.closest("[data-film]"); if (!b) return; if (dotikKoraka && b.classList.contains("ks")) { dotikKoraka(b); return; }
    var li = b.closest("li"), h = li && li.querySelector("h3");
    o.classList.add("sam"); vs.hidden = true; vv.hidden = false; vv.poster = base + "vid/HuntersFeeder.jpg"; vv.src = base + "vid/HuntersFeeder-720.mp4#t=" + (b.dataset.film || 12.2);
    vn.textContent = h ? b.querySelector(".st1").textContent + ". " + h.textContent : T("film"); vk.hidden = !h; if (h) vk.querySelector("a").href = base + "manual.html#" + b.dataset.nav;
    o.showModal(); vv.play().catch(function () { });
  });
  $("vl").addEventListener("click", function () { pok(j - 1); }); $("vd").addEventListener("click", function () { pok(j + 1); }); $("vz").addEventListener("click", function () { o.close(); });
  o.addEventListener("click", function (e) { if (e.target === o) o.close(); }); o.addEventListener("close", function () { vv.pause(); });
  o.addEventListener("keydown", function (e) { if (o.classList.contains("sam")) return; if (e.key === "ArrowLeft") pok(j - 1); if (e.key === "ArrowRight") pok(j + 1); });
  // galerija/?zavihek=posodobitve#zadnja-vezja: the eye links of the newsletter of 22 December open their picture (data-id)
  function izNaslova() { var h = decodeURIComponent(location.hash.slice(1)), b = h && D.querySelector('.gs[data-id="' + h.replace(/[^\w-]/g, "") + '"]'); if (b) { var c = b.closest("section"); if (c) c.scrollIntoView(); odpri(b); } }
  addEventListener("hashchange", izNaslova);

  /* ---------- 6 sharing: the QR code, the link, the picture ---------- */
  var dl = $("deli"); if (dl) {
    var NASLOV = "https://huntersfeeder.com/", kop = dl.querySelector(".kop"), pos = dl.querySelector(".pos"), shr = dl.querySelector(".shr"), kt = 0;
    D.addEventListener("hf-share", function () { if (!dl.open) dl.showModal(); });   // "Deli stran" in the menu
    kop.addEventListener("click", function () { var k = function (t) { kop.textContent = T(t); clearTimeout(kt); kt = setTimeout(function () { kop.textContent = T("u_kop"); }, 2500); }; if (navigator.clipboard) navigator.clipboard.writeText(NASLOV).then(function () { k("kopirano"); }, function () { k("nikop"); }); else k("nikop"); });
    pos.hidden = !navigator.share; pos.addEventListener("click", function () {
      var d = { title: "HuntersFeeder", text: "HuntersFeeder", url: NASLOV };
      fetch(shr.href).then(function (r) { return r.blob(); }).then(function (b) { var f = new File([b], "HuntersFeeder-QR.png", { type: "image/png" }); if (navigator.canShare && navigator.canShare({ files: [f] })) d.files = [f]; }).catch(function () { }).then(function () { navigator.share(d).catch(function () { }); });
    });
    dl.querySelector(".zap").addEventListener("click", function () { dl.close(); }); dl.addEventListener("click", function (e) { if (e.target === dl) dl.close(); });
  }

  /* ---------- 7 the sky: the same drawing as in the feeder's app (HuntersFeeder-V3, ui/src/cloud/15-sky.js) ----------
     The sun and the moon where they really stand over Slovenia at that minute, the moon in its real phase, an eclipse as one
     (Meeus, Astronomical Algorithms, ch. 25 and the largest terms of ch. 47). The view faces south.
         nebo.draw(kind, pos) -> { el, set(v) }: "fixed": v = minutes of the day, "dusk": v = minutes from dusk
         nebo.dusk(ms, pos)   -> civil dusk of that day as the firmware counts it (src/dusk.cpp), ms
         nebo.sun(m), nebo.cols(alt) -> how high the sun stands at minute m of today, the sky's two colours for that (only here, not in the app) */
  var nebo = (function () {
    function sv(tag, a) { var e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (var k in a) e.setAttribute(k, a[k]); return e; }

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

    return { draw: function (kind, pos) { return sky(kind, pos || SKYPOS); }, dusk: function (ms, pos) { return fwDusk(ms, pos || SKYPOS); },
      sun: function (m) { var x = new Date(); x.setHours(0, m, 0, 0); return skyAt(x.getTime(), SKYPOS).sun.alt; }, cols: skyCols };
  })();

  // "at a time or at dusk" (owner, 2027-01-01: "the clock faster, so that one sees in the background that it goes from day to night"):
  // in the card the time runs from day to night in 1 s ("once more faster", the same day: T15), then the offset from dusk does the same; the app's sky and the photo behind go dark with it
  var dv = function (n) { return (n < 10 ? "0" : "") + n; }, ura = function (q) { return dv(Math.floor(q / 60) % 24) + ":" + dv(q % 60); }, mehko = function (x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  var T15 = 1.5, mrk = new Date(nebo.dusk(Date.now(), null)), mr = mrk.getHours() * 60 + mrk.getMinutes(), DAN = mr - 300, NOC = mr + 100;   // minutes: full day, full night
  var N = D.querySelector(".nebo"), U = D.querySelector(".tfn.urn"); if (N) (function () {
    var sl = N.closest(".sl"), S = [N, U].map(function (e) { var s = nebo.draw("fixed", null); e.querySelector(".sk").appendChild(s.el); return s; }), F = sl.querySelector(".noc");
    var vid = false, t0 = 0, teceN = false, zad = "";
    function kaz(m, mrak, o) {
      S.forEach(function (s) { s.set(m); }); var a0 = nebo.sun(m), c = nebo.cols(a0); F.style.background = "linear-gradient(" + c[0] + "," + c[1] + ")"; F.style.opacity = (.8 * Math.max(0, Math.min(1, (6 - a0) / 16))).toFixed(3);
      var q = Math.round(mrak ? m : Math.round(m / 5) * 5), u = ura(q), k = u + mrak + o; if (k === zad) return; zad = k;
      all(".ura", sl).forEach(function (x) { if (!mrak || x.closest(".zg")) x.textContent = u; });
      [N, U].forEach(function (x) { x.classList.toggle("mrak", mrak); var b = all(".sgm>span", x); b[0].classList.toggle("on", !mrak); b[1].classList.toggle("on", mrak); });
      if (mrak) { var z = Math.round(o / 15) * 15, a = Math.abs(z); N.querySelector(".zam2").textContent = (z < 0 ? "\u2212" : "+") + (a >= 60 ? Math.floor(a / 60) + " h " + (a % 60 ? a % 60 + " min" : "") : a + " min"); N.querySelector(".pl2 u").style.left = 50 + o / 240 * 50 + "%"; }
    }
    function ob(t) { // seconds
      if (t < 2.6) kaz(DAN + (NOC - DAN) * mehko((t - .3) / 1.5), false, 0);
      else if (t < 6) { var o = t < 3.6 ? 100 - 220 * mehko((t - 2.9) / .6) : -120 + 220 * mehko((t - 3.7) / 1.5); kaz(mr + o, true, o); }
      else kaz(NOC - (NOC - DAN) * mehko((t - 6) / .5), false, 0);
    }
    function krog(n) { if (!teceN) return; if (!sl.classList.contains("on") || !vid || D.hidden) { teceN = false; return; } if (!t0) t0 = n; var t = (n - t0) / 1000 * T15; if (t > 6.5) { t0 = n; t = 0; } ob(t); requestAnimationFrame(krog); }
    function start() { if (still || teceN || !vid || !sl.classList.contains("on")) return; teceN = true; t0 = 0; requestAnimationFrame(krog); }
    kaz(still ? mr : DAN, false, 0); sl.addEventListener("dia", start); gledaj(N.closest("[data-dia]"), function (v) { vid = v; start(); }); D.addEventListener("visibilitychange", start);
  })();
  // ... and the small picture of it among the six: day, night, and quickly through the morning to the next day, for as long as it is on the screen
  var Q = D.querySelector(".vsi .dn"); if (Q && !still) (function () {
    var st = all("stop", Q), so = Q.querySelector(".so"), lu = Q.querySelector(".lu"), zv = Q.querySelector(".zv"), tx = Q.querySelector("text"), vid = false, tece = false, t0 = 0;
    function kaz(m) {
      var a = nebo.sun(m), c = nebo.cols(a), n = Math.max(0, Math.min(1, (-a - 4) / 9)), d = m - mr; if (d > 720) d -= 1440;
      st[0].setAttribute("stop-color", c[0]); st[1].setAttribute("stop-color", c[1]); st[2].setAttribute("stop-color", c[1]); st[3].setAttribute("stop-color", c[1]);
      so.setAttribute("cy", 66 - Math.min(a, 24) * 2.3); so.setAttribute("cx", 92 + d * .2); so.setAttribute("opacity", a > -9 ? 1 : 0); lu.setAttribute("opacity", n); zv.setAttribute("opacity", n); tx.textContent = ura(Math.round(m / 10) * 10);
    }
    function krog(n) {
      if (!vid || D.hidden || !Q.getClientRects().length) { tece = false; return; } if (!t0) t0 = n; var t = (n - t0) / 1000 * T15; if (t > 3) { t0 = n; t = 0; }
      kaz(t < 2.4 ? DAN + (NOC - DAN) * mehko((t - .25) / 1.4) : NOC + (1440 + DAN - NOC) * mehko((t - 2.4) / .6)); requestAnimationFrame(krog);
    }
    function start() { if (tece || !vid || D.hidden) return; tece = true; t0 = 0; requestAnimationFrame(krog); }
    gledaj(Q, function (v) { vid = v; start(); }, .6); D.addEventListener("visibilitychange", start);
  })();
  // the day on the locked phone is today, in the visitor's language
  obJeziku(function () { var d = ""; try { d = new Date().toLocaleDateString({ sl: "sl-SI", en: "en-GB", hr: "hr-HR", it: "it-IT", de: "de-DE" }[lang], { weekday: "long", day: "numeric", month: "long" }); } catch (e) { } all(".tz .dan").forEach(function (x) { x.textContent = d; }); });

  /* ---------- 8 the phone that types: INFO and HRANI 3 (FEED 3), answered as the real feeder does (the reply comes when the motor stops) ---------- */
  var K = $("klepet"); if (K) (function () {
    var Z = K.querySelector(".pog"), V = K.querySelector(".vp"), G = D.querySelector(".kpav"), H = K.querySelector(".tip"), vid = false, stoj = false, Q = [], i = 0, ost = 0, zad = 0, vr = function (k) { return A(k).split("|").join("<br>"); };
    function tipke() { // the keyboard of the visitor's language
      var t = function (c, k, n) { return "<i" + (c ? ' class="' + c + '"' : "") + (k ? ' data-t="' + k + '"' : "") + ">" + n + "</i>"; }, R = T("tipke").split("|").map(function (r) { return r.split("").map(function (c) { return t("", c, c); }).join(""); });
      H.innerHTML = "<div>" + R[0] + "</div><div>" + R[1] + "</div><div>" + t("s", "", "⇧") + R[2] + t("s", "", "⌫") + "</div><div>" + t("s", "3", "123") + t("pr2", " ", T("presledek")) + t("s po", "", T("poslji")) + "</div>";
    }
    function mehur(c, h) { var p = D.createElement("p"); p.className = c + (still ? "" : " nov"); p.innerHTML = h; Z.appendChild(p); return p; }
    function dod(ms, f) { Q.push([ms, f]); }
    function crka(c) { all(".dol", H).forEach(function (x) { x.classList.remove("dol"); }); if (c) { var k = H.querySelector('[data-t="' + c + '"]'); if (k) k.classList.add("dol"); } }
    function pisi(t) { t.split("").forEach(function (c, n) { dod(n ? 230 : 900, function () { V.textContent += c; K.classList.add("ima"); crka(c); }); dod(110, function () { crka(null); }); }); dod(520, function () { K.classList.add("stisk"); }); dod(170, function () { K.classList.remove("stisk", "ima"); V.textContent = ""; mehur("ja", t); }); }
    function odgovor(po, piseMs, h) { dod(po, function () { mehur("on pise", "<i></i><i></i><i></i>"); }); dod(piseMs, function () { var p = Z.querySelector(".pise"); if (p) p.remove(); mehur("on", h); }); }
    function prazno() { Z.innerHTML = ""; V.textContent = ""; K.classList.remove("ima", "stisk", "konec"); mehur("cas", T("danes")); }
    function nacrt() { // from the beginning in the language of the page
      tipke(); prazno(); Q = []; i = 0;
      if (still) { mehur("ja", "INFO"); mehur("on", vr("x_info")); mehur("ja", A("x_hrani")); mehur("on", A("x_hranim")); mehur("on", vr("x_poro2")); K.classList.add("konec"); G.hidden = true; return; }
      dod(0, prazno); pisi("INFO"); odgovor(700, 1900, vr("x_info")); dod(1300, function () { }); pisi(A("x_hrani")); odgovor(700, 3000, A("x_hranim")); odgovor(500, 1500, vr("x_poro2")); dod(700, function () { K.classList.add("konec"); }); dod(7500, function () { });
      ost = Q[0][0]; zad = Date.now(); znak();
    }
    function znak() { G.innerHTML = stoj ? II : IP; naslov(G, T(stoj ? "pog1" : "pog0")); K.classList.toggle("stoji", stoj); }
    obJeziku(nacrt); if (still) return;
    setInterval(function () { var n = Date.now(), d = Math.min(n - zad, 120); zad = n; if (!Q.length || !vid || stoj || D.hidden) return; ost -= d; if (ost > 0) return; Q[i][1](); i = (i + 1) % Q.length; ost = Q[i][0]; }, 40);
    G.addEventListener("click", function () { stoj = !stoj; znak(); }); gledaj(K, function (v) { vid = v; }, .45);
  })();

  /* ---------- 9 the phone beside the film: what it shows at which second (the feeder throws, the app counts, the SMS comes, HRANI 3 is answered, the app again) ---------- */
  var W = D.querySelector(".v12"); if (W) (function () {
    var v = W.querySelector("video"), F = W.querySelector(".tel1"), Z = W.querySelector(".zvok"), zad = "", ura = 0, prej = Date.now();
    var S = [[0, "s0 krmi"], [2.1, "s0"], [2.9, "s1 sms tres"], [4.1, "s1 sms"], [7.2, "s2"], [9.2, "s2 d2"], [10.3, "s2 d2 d3"], [12.4, "s2 d2 d4"], [14.8, "s3"], [20.2, "s4"]];   // the clip is 25.13 s long and throws at 0.5-1.8 s
    function kaz(t) { var c = S[0][1]; for (var i = 0; i < S.length && S[i][0] <= t; i++) c = S[i][1]; if (c !== zad) { zad = c; F.className = "tel1 " + c; } }
    if (still) kaz(6); else { kaz(0); setInterval(function () { var n = Date.now(), d = Math.min(300, n - prej); prej = n; if (D.hidden) return; if (v.hfP && v.hfP.tece()) ura = v.hfP.cas(); else if (!v.paused && v.readyState > 2) ura = v.currentTime; else if (varcno || zavrnjen || v.hfN || v.error || v.readyState < 3 || v.dataset.caka) ura = (ura + d / 1000) % 25.1; kaz(ura); }, 100); }
    var bilo = null;
    function znak() { var on = !v.muted, t = T(on ? "zvok0" : "zvok1"); bilo = v.muted; Z.setAttribute("aria-pressed", String(on)); Z.querySelector("span").textContent = t; naslov(Z, t); mesto(); }
    // its words only where they do not go under the phone beside the clip (narrow phones, longer languages): otherwise a gold circle
    function mesto() { Z.classList.remove("kratko"); var a = Z.getBoundingClientRect(), b = F.getBoundingClientRect(); if (b.left > a.left && a.right > b.left - 6 && b.bottom > a.top) Z.classList.add("kratko"); }
    addEventListener("resize", mesto); if (D.fonts && D.fonts.ready) D.fonts.ready.then(mesto);
    // the button too brings the sound from silence, in 2.5 s (2026-12-30, owner: "da ni glasne spremembe")
    Z.addEventListener("click", function () {
      var on = v.muted; if (on) glasneje(2500); v.muted = !on;
      if (on && v.hfP) { v.currentTime = ostro ? 0 : v.hfP.cas(); v.hfP.konec(); v.hfP = null; off = false; klipi(); }
      if (on && (off || v.dataset.caka)) { off = false; v.dataset.caka = ""; klipi(); }
      znak();
    });
    v.addEventListener("volumechange", function () { if (v.muted !== bilo) znak(); });   // not at every step of the rise
    all("[data-film]").forEach(function (b) { b.addEventListener("click", function () { v.muted = true; znak(); }); }); obJeziku(znak);
    /* (2026-12-30, owner: "na začetku ob skrolanju vklopi še zvok ... zvok počasi povečuj") The sound comes on by itself, once, rising over 4 s: at the first
       tap, click or scrolling key while the clip is on the screen, or at a scroll once the page has had one of those. Browsers allow sound only after a tap,
       a click or a key; a scroll alone is none (navigator.userActivation says whether there was one; Safari wants the tap itself). Whoever used the sound
       button, stopped the clips or opened the film keeps what they chose.
       (2026-12-30, owner: "tudi glasnost samega videa naj počasi narašča, da ni glasne spremembe") The film itself is at 0.8 of its old loudness and its
       sound rises over its first 3 s and falls over its last 1.2 s (vid/uvod*.mp4), so the loop has no loud seam either. iPhone and iPad do not let a page
       change a film's loudness (ostro): there the clip starts again from its beginning when its sound comes on, and rises with the file. */
    var sam = !still && !varcno, ua = navigator.userActivation, rasti = 0, ostro = false;
    function glasneje(ms) {   // from silence to full in ms, as x*x: the ear hears loudness that way
      clearInterval(rasti); rasti = 0; v.volume = 0; ostro = !!v.volume;
      if (ostro) { if (v.currentTime > .3) v.currentTime = 0; return; }   // iPhone: stays 1
      var z = Date.now(); rasti = setInterval(function () { var x = Math.min(1, (Date.now() - z) / ms); if (v.muted) x = 1; v.volume = x * x; if (x >= 1) { clearInterval(rasti); rasti = 0; } }, 50);
    }
    function vklopi() {
      if (!sam || v.dataset.proc !== "1" || D.hidden || off && !zavrnjen) return;
      sam = false; var tekel = !v.paused; glasneje(4000); v.muted = false;
      if (v.hfP) { v.currentTime = ostro ? 0 : v.hfP.cas(); v.hfP.konec(); v.hfP = null; klipi(); }
      if (v.dataset.caka) { v.dataset.caka = ""; klipi(); }
      // a browser that does not allow it stops the clip instead: quiet again, and the next tap tries once more
      setTimeout(function () { if (tekel && v.paused && v.hfHoce && !v.muted) { v.muted = true; sam = true; predvajaj(v, false, brez); } }, 250);
    }
    function dotik(e) {
      if (e.target && e.target.closest && e.target.closest(".zvok,.ust,[data-film]")) { sam = false; return; }
      if (e.type === "keydown" && !/^( |Spacebar|PageDown|PageUp|ArrowDown|ArrowUp|End|Home)$/.test(e.key)) return;
      vklopi();
    }
    D.addEventListener("click", dotik, true); D.addEventListener("keydown", dotik, true);
    if (ua && !jabolko) addEventListener("scroll", function () { if (sam && ua.hasBeenActive) vklopi(); }, { passive: true });
    v.addEventListener("play", function () { if (!v.muted && !rasti) glasneje(1200); });   // back on the screen: it rises again, in a second
    gledaj(F, function (a) { D.body.classList.toggle("tel", a); }, .05);   // the deer waits until the phone has left the screen
  })();

  // Bambi beside the form comes in from the right (the conversation itself is js/chat.js)
  var B = $("bambi"); if (B && !still) { B.classList.add("cak"); var bo = new IntersectionObserver(function (E) { if (E[E.length - 1].isIntersecting) { B.classList.remove("cak"); bo.disconnect(); } }, { threshold: .15 }); bo.observe($("hfForm")); }

  /* ---------- 10 the feeder in 30 seconds (data-ms of the seven scenes together), on a phone only (css: section 8). The mark under the scene is its clock: when it is
     full the next one comes. It runs while it is on the screen; a tap on the picture goes on, a mark opens its scene, the button stops it. ---------- */
  var M = $("min1"); if (M) (function () {
    var L = all("li", M), B = all("[data-m]", M), p = M.querySelector(".mpv"), i = 0, run = !still, vid = false, kon = false;
    var IR = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.6-5.900"/><path d="M4 3.500v5h5"/></svg>';
    M.classList.add("zivo"); L.forEach(function (l, n) { B[n].style.setProperty("--ms", l.dataset.ms + "ms"); });
    function kaz(q) {
      i = q; L.concat(B).forEach(function (e) { e.classList.remove("on"); e.removeAttribute("aria-current"); }); void M.offsetWidth;   // the same scene again: from its beginning
      L.forEach(function (l, n) { l.classList.toggle("on", n === q); l.setAttribute("aria-hidden", String(n !== q)); });
      B.forEach(function (b, n) { b.classList.toggle("bil", n < q || still && n === q); b.setAttribute("aria-current", String(n === q)); });
    }
    function znak() { M.classList.toggle("tece", run && vid && !kon && !D.hidden); p.innerHTML = kon ? IR : run ? IP : II; naslov(p, T(run && !kon ? "dia0" : "dia1")); }
    function na(q) { kon = false; if (!still) run = true; kaz(q); znak(); }
    B.forEach(function (b, n) { b.addEventListener("click", function () { na(n); }); });
    L.forEach(function (l) { l.querySelector("svg").addEventListener("click", function () { na((i + 1) % L.length); }); });
    p.addEventListener("click", function () { if (kon) return na(0); if (still) return na((i + 1) % L.length); run = !run; znak(); });
    M.addEventListener("animationend", function (e) { if (e.animationName !== "m-tek") return; if (i < L.length - 1) kaz(i + 1); else { kon = true; znak(); } });
    gledaj(M, function (v) { vid = v; znak(); }, .55); D.addEventListener("visibilitychange", znak); obJeziku(znak); kaz(0);
  })();

  nastaviJezik(zacetniJezik()); izNaslova();
})();
