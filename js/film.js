/* ============================================================================
   HuntersFeeder: a muted clip drawn picture by picture (2026-12-28).

   js/stran.js loads this file only when a phone refuses to play a muted clip by itself (an iPhone or an Android
   phone saving its battery, some browsers inside other apps). The clip is then read whole, taken apart here and
   decoded with WebCodecs onto a canvas over the <video>. Without WebCodecs the promise is refused and the still
   picture stays, with the play button.

       hfPlatno(video) -> Promise of { go(again), stop(), cas(), tece(), konec() }
         go(true) = from the beginning; cas() = second of the clip; konec() = the canvas is taken away

   Only for our own clips: H.264 in an ordinary mp4 (index in front, one video track), cut with
   plan/splet-predogled/orodja/zivo/rezi-video.mjs in HuntersFeeder-V3.
   ========================================================================== */
(function () {
  "use strict";

  /* the mp4: where every picture stands in the file, when it is shown, and what the decoder has to know */
  function beri(B) {
    var D = new DataView(B), ime = function (p) { return String.fromCharCode(D.getUint8(p), D.getUint8(p + 1), D.getUint8(p + 2), D.getUint8(p + 3)); };
    function skatle(a, z) { var o = [], n; while (a + 8 <= z) { n = D.getUint32(a); if (n < 8) break; o.push([ime(a + 4), a + 8, a + n]); a += n; } return o; }
    function najdi(pot, a, z) { return pot.reduce(function (k, i) { return k && skatle(k[1], k[2]).filter(function (x) { return x[0] === i; })[0]; }, ["", a, z]); }
    var moov = najdi(["moov"], 0, B.byteLength), trak = moov && skatle(moov[1], moov[2]).filter(function (x) { if (x[0] !== "trak") return false; var h = najdi(["mdia", "hdlr"], x[1], x[2]); return h && ime(h[1] + 8) === "vide"; })[0];
    if (!trak) throw new Error("mp4");
    var mdhd = najdi(["mdia", "mdhd"], trak[1], trak[2]), T = D.getUint32(mdhd[1] + (D.getUint8(mdhd[1]) ? 20 : 12)), st = najdi(["mdia", "minf", "stbl"], trak[1], trak[2]), t = {};
    skatle(st[1], st[2]).forEach(function (x) { t[x[0]] = x[1]; });
    var e = t.stsd + 8, w = D.getUint16(e + 32), h = D.getUint16(e + 34), av = skatle(e + 86, e + D.getUint32(e)).filter(function (x) { return x[0] === "avcC"; })[0];
    if (!av) throw new Error("avcC");
    var n = D.getUint32(t.stsz + 8), en = D.getUint32(t.stsz + 4), S = [], i, k, j;
    function razvij(p, sir, f) { var c = 0, q = D.getUint32(p + 4); for (var r = 0; r < q; r++) { var g = D.getUint32(p + 8 + r * sir); for (var s = 0; s < g; s++) f(c++, p + 12 + r * sir); } }
    for (i = 0; i < n; i++) S.push({ n: en || D.getUint32(t.stsz + 12 + 4 * i), t: 0, d: 0, k: !t.stss });
    var ura = 0; razvij(t.stts, 8, function (c, p) { S[c].t = ura; S[c].d = D.getUint32(p); ura += S[c].d; });
    if (t.ctts) razvij(t.ctts, 8, function (c, p) { S[c].t += D.getInt32(p); });
    if (t.stss) for (i = 0, k = D.getUint32(t.stss + 4); i < k; i++) S[D.getUint32(t.stss + 8 + 4 * i) - 1].k = true;
    var co = t.stco || t.co64, nc = D.getUint32(co + 4), ns = D.getUint32(t.stsc + 4), r = 0;
    for (i = 0, j = 0; i < nc; i++) {
      while (r + 1 < ns && D.getUint32(t.stsc + 8 + 12 * (r + 1)) <= i + 1) r++;
      var p = t.stco ? D.getUint32(co + 8 + 4 * i) : D.getUint32(co + 8 + 8 * i) * 4294967296 + D.getUint32(co + 12 + 8 * i);
      for (k = D.getUint32(t.stsc + 12 + 12 * r); k-- && j < n; j++) { S[j].o = p; p += S[j].n; }
    }
    var prvi = S.reduce(function (m, s) { return Math.min(m, s.t); }, Infinity), us = 1e6 / T;
    S.forEach(function (s) { s.t = Math.round((s.t - prvi) * us); s.d = Math.round(s.d * us); });
    var hx = function (b) { return ("0" + D.getUint8(av[1] + b).toString(16)).slice(-2); };
    return { S: S, us: Math.round(ura * us), w: w, h: h, cfg: { codec: "avc1." + hx(1) + hx(2) + hx(3), description: new Uint8Array(B, av[1], av[2] - av[1]), codedWidth: w, codedHeight: h } };
  }

  function igralec(v, B, F) {
    var c = document.createElement("canvas"), g = c.getContext("2d", { alpha: false }), S = F.S, dec = null, Q = [], i = 0, krog = 0, t0 = 0, cas = 0, raf = 0, tek = false, napak = 0;
    c.width = F.w; c.height = F.h; c.className = "platno"; c.setAttribute("aria-hidden", "true"); c.style.objectPosition = getComputedStyle(v).objectPosition;
    function odpri() {
      Q.forEach(function (f) { f.close(); }); Q = []; i = 0; krog = 0; cas = 0; tek = false;
      if (dec && dec.state !== "closed") dec.close();
      var d = dec = new VideoDecoder({ output: function (f) { if (d === dec) Q.push(f); else f.close(); }, error: function () { napak++; } });
      dec.configure(F.cfg);
    }
    // a few pictures ahead, no more: the phone has only a few places for them; the clip begins with a key picture, so the next round simply follows
    function hrani() { while (dec.state === "configured" && dec.decodeQueueSize + Q.length < 6) { var s = S[i]; dec.decode(new EncodedVideoChunk({ type: s.k ? "key" : "delta", timestamp: s.t + krog * F.us, duration: s.d, data: new Uint8Array(B, s.o, s.n) })); if (++i === S.length) { i = 0; krog++; } } }
    function korak(n) {
      raf = requestAnimationFrame(korak);
      if (dec.state === "closed") { if (napak > 3) { stop(); return; } odpri(); }        // the phone took the decoder away (the page was in the background)
      hrani(); if (!tek) { if (!Q.length) return; t0 = n - cas; tek = true; }
      var t = n - t0, f = null; while (Q.length && Q[0].timestamp / 1000 <= t) { if (f) f.close(); f = Q.shift(); }
      if (f) { var z = t - f.timestamp / 1000; g.drawImage(f, 0, 0, c.width, c.height); f.close(); cas = t; if (z > 150) { t0 += z; cas -= z; } if (!c.parentNode) v.parentNode.insertBefore(c, v.nextSibling); }
      else if (!Q.length && t - cas > 150) t0 = n - cas;                                   // the phone is late: the clip waits, it does not jump
    }
    function stop() { cancelAnimationFrame(raf); raf = 0; tek = false; }
    odpri();
    return { go: function (znova) { if (znova && cas) odpri(); if (!raf) raf = requestAnimationFrame(korak); }, stop: stop, tece: function () { return !!raf && tek; }, cas: function () { return cas % (F.us / 1000) / 1000; },
             konec: function () { stop(); Q.forEach(function (f) { f.close(); }); Q = []; if (dec.state !== "closed") dec.close(); if (c.parentNode) c.parentNode.removeChild(c); } };
  }

  window.hfPlatno = function (v) {
    if (!window.VideoDecoder || !window.EncodedVideoChunk) return Promise.reject(new Error("WebCodecs"));
    var s = [].filter.call(v.querySelectorAll("source"), function (s) { return !s.media || matchMedia(s.media).matches; })[0], url = v.currentSrc || v.getAttribute("src") || (s && s.src);
    return fetch(url).then(function (r) { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(function (B) {
      var F = beri(B); return VideoDecoder.isConfigSupported(F.cfg).then(function (x) { if (!x.supported) throw new Error("H.264"); return igralec(v, B, F); });
    });
  };
})();
