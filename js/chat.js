/* =========================================================
   HUNTERSFEEDER CHATBOT WIDGET — "Bambi"
   ---------------------------------------------------------
   Handles the button + window UI, memory, and talking to
   your Cloudflare Worker (which safely holds the Gemini key).

   >>> THE ONE THING YOU MUST EDIT <<<
   After you deploy your Cloudflare Worker, paste its URL into
   CONFIG.WORKER_URL below. Until then the bot shows a friendly
   "not connected yet" message instead of erroring.
========================================================= */

const CONFIG = {
  WORKER_URL: "https://huntersfeeder.miha-peterlea.workers.dev",
  /* Every chat with Bambi is mailed to you: one email per conversation, sent
     after IDLE_MS without a new message or when the visitor leaves / switches
     away. First through the Worker (Resend, 100 a day free); if the Worker
     can't send (no RESEND_API_KEY yet, daily cap reached), through Formspree. */
  LOG_URL: "https://formspree.io/f/xyznjgvd",
  IDLE_MS: 2 * 60 * 1000
};

(function () {

  /* ---------- Text shown in the chat window, per language ----------
     quick: four questions with ready answers (no AI, nothing is counted against the Worker's limits). The facts are
     the owner's (2026-12-28); the same ones stand in data/knowledge.md, change both. */
  const chatText = {
    sl: {
      unclear: 'Ne razumem popolnoma, mogoče misliš', topics: [['Delovanje', 'Kako deluje HuntersFeeder?'], ['Cena', 'Koliko stane HuntersFeeder?'], ['Nastavitev', 'Kako nastavim napravo?']],
      title: "Bambi",
      sub: "virtualni pomočnik HuntersFeeder",
      note: "Pogovori se shranjujejo za izboljšanje odgovorov.",
      placeholder: "Vprašaj me karkoli o napravi...",
      hi: "Zdravo, sem Bambi! 🦌", ask: "Kaj te zanima?",
      more: "Kaj te še zanima?",      // in the panel beside the form
      close: "Zapri",
      quickLabel: "Pogosta vprašanja",
      quick: [["Koliko zdrži baterija?", "1 mesec in več na eni polnitvi. Napolniš jo prek USB."],
        ["Na kateri sod gre?", "Na vsak sod z ravnim dnom. Pritrdiš jo s štirimi vijaki. S standardnim podnožjem Herkules še ni združljiva, a to postopoma spreminjamo."],
        ["Ali rabim internet?", "Ne. Krmi sama po urniku in ti piše SMS. Internet potrebuješ samo za račun na spletu."],
        ["Kdaj bo naprodaj?", "Testna serija je razprodana. Pusti e-pošto v obrazcu in Miha se ti oglasi."]],
      hint: "Vprašaj me karkoli 🌲",
      send: "Pošlji",
      typing: "Razmišljam...",
      notConnected: "Klepetalnik še ni povezan. Prosim, kontaktirajte mihapeterlea@gmail.com.",
      error: "Oprostite, prišlo je do napake. Poskusite znova ali pišite na mihapeterlea@gmail.com.",
      slower: "Malo počasneje, prosim 🌲 Vprašaj znova čez %T. Vprašanje te čaka spodaj.",
      tomorrow: "Danes sem odgovoril že na veliko vprašanj. Pridi jutri ali piši na mihapeterlea@gmail.com."
    },
    en: {
      unclear: 'I don\'t quite understand — maybe you mean', topics: [['How it works', 'How does HuntersFeeder work?'], ['Price', 'How much does HuntersFeeder cost?'], ['Setup', 'How do I set up the device?']],
      title: "Bambi",
      sub: "HuntersFeeder virtual assistant",
      note: "Chats are saved to improve the answers.",
      placeholder: "Ask me anything about the device...",
      hi: "Hi, I'm Bambi! 🦌", ask: "What would you like to know?",
      more: "What else would you like to know?",      // in the panel beside the form
      close: "Close",
      quickLabel: "Common questions",
      quick: [["How long does the battery last?", "1 month and more on a single charge. You charge it over USB."],
        ["Which barrel does it fit?", "Any barrel with a flat bottom. You fix it with four screws. It is not yet compatible with the standard Herkules base, but we are gradually changing that."],
        ["Do I need internet?", "No. It feeds by itself on schedule and texts you. You only need internet for the online account."],
        ["When will it be on sale?", "The test series is sold out. Leave your email in the form and Miha will get back to you."]],
      hint: "Ask me anything 🌲",
      send: "Send",
      typing: "Thinking...",
      notConnected: "The chatbot isn't connected yet. Please contact mihapeterlea@gmail.com.",
      error: "Sorry, something went wrong. Please try again or email mihapeterlea@gmail.com.",
      slower: "A little slower, please 🌲 Ask again in %T. Your question is waiting below.",
      tomorrow: "I've answered a lot of questions today. Come back tomorrow or email mihapeterlea@gmail.com."
    },
    hr: {
      unclear: 'Ne razumijem sasvim, možda misliš', topics: [['Kako radi', 'Kako radi HuntersFeeder?'], ['Cijena', 'Koliko košta HuntersFeeder?'], ['Postavljanje', 'Kako postaviti uređaj?']],
      title: "Bambi",
      sub: "virtualni pomoćnik HuntersFeeder",
      note: "Razgovori se spremaju radi poboljšanja odgovora.",
      placeholder: "Pitajte me bilo što o uređaju...",
      hi: "Bok, ja sam Bambi! 🦌", ask: "Što te zanima?",
      more: "Što te još zanima?",      // in the panel beside the form
      close: "Zatvori",
      quickLabel: "Česta pitanja",
      quick: [["Koliko traje baterija?", "1 mjesec i više na jedno punjenje. Puniš je preko USB-a."],
        ["Na koju bačvu ide?", "Na svaku bačvu s ravnim dnom. Pričvrstiš je s četiri vijka. Sa standardnim postoljem Herkules još nije kompatibilna, ali to postupno mijenjamo."],
        ["Trebam li internet?", "Ne. Hrani sama po rasporedu i piše ti SMS. Internet trebaš samo za račun na webu."],
        ["Kada će biti u prodaji?", "Testna serija je rasprodana. Ostavi e-poštu u obrascu i Miha će ti se javiti."]],
      hint: "Pitaj me bilo što 🌲",
      send: "Pošalji",
      typing: "Razmišljam...",
      notConnected: "Chatbot još nije povezan. Kontaktirajte mihapeterlea@gmail.com.",
      error: "Nažalost, došlo je do pogreške. Pokušajte ponovno ili pišite na mihapeterlea@gmail.com.",
      slower: "Malo sporije, molim 🌲 Pitaj ponovno za %T. Pitanje te čeka ispod.",
      tomorrow: "Danas sam odgovorio na puno pitanja. Vrati se sutra ili piši na mihapeterlea@gmail.com."
    },
    it: {
      unclear: 'Non ho capito bene, forse intendi', topics: [['Funzionamento', 'Come funziona HuntersFeeder?'], ['Prezzo', 'Quanto costa HuntersFeeder?'], ['Configurazione', 'Come configuro il dispositivo?']],
      title: "Bambi",
      sub: "assistente virtuale HuntersFeeder",
      note: "Le conversazioni vengono salvate per migliorare le risposte.",
      placeholder: "Chiedimi qualsiasi cosa sul dispositivo...",
      hi: "Ciao, sono Bambi! 🦌", ask: "Cosa ti interessa?",
      more: "Cos'altro vuoi sapere?",      // in the panel beside the form
      close: "Chiudi",
      quickLabel: "Domande frequenti",
      quick: [["Quanto dura la batteria?", "1 mese e oltre con una sola carica. La ricarichi via USB."],
        ["Su quale fusto si monta?", "Su qualsiasi fusto con fondo piatto. Si fissa con quattro viti. Non è ancora compatibile con la base standard Herkules, ma ci stiamo lavorando gradualmente."],
        ["Mi serve internet?", "No. Distribuisce da sola a orario e ti scrive un SMS. Internet serve solo per l'account online."],
        ["Quando sarà in vendita?", "La serie di prova è esaurita. Lascia la tua email nel modulo e Miha ti risponderà."]],
      hint: "Chiedimi qualsiasi cosa 🌲",
      send: "Invia",
      typing: "Sto pensando...",
      notConnected: "Il chatbot non è ancora collegato. Contatta mihapeterlea@gmail.com.",
      error: "Spiacente, qualcosa è andato storto. Riprova o scrivi a mihapeterlea@gmail.com.",
      slower: "Un po' più piano, per favore 🌲 Chiedi di nuovo tra %T. La tua domanda ti aspetta qui sotto.",
      tomorrow: "Oggi ho già risposto a molte domande. Torna domani o scrivi a mihapeterlea@gmail.com."
    },
    de: {
      unclear: 'Ich verstehe das nicht ganz – meinst du vielleicht', topics: [['Funktion', 'Wie funktioniert HuntersFeeder?'], ['Preis', 'Was kostet HuntersFeeder?'], ['Einrichtung', 'Wie richte ich das Gerät ein?']],
      title: "Bambi",
      sub: "virtueller Assistent von HuntersFeeder",
      note: "Gespräche werden gespeichert, um die Antworten zu verbessern.",
      placeholder: "Frag mich alles über das Gerät...",
      hi: "Hallo, ich bin Bambi! 🦌", ask: "Was möchtest du wissen?",
      more: "Was möchtest du noch wissen?",      // in the panel beside the form
      close: "Schließen",
      quickLabel: "Häufige Fragen",
      quick: [["Wie lange hält der Akku?", "1 Monat und mehr mit einer Ladung. Du lädst ihn über USB."],
        ["Auf welches Fass passt er?", "Auf jedes Fass mit flachem Boden. Befestigt wird er mit vier Schrauben. Mit dem Standardsockel von Herkules ist er noch nicht kompatibel, das ändern wir aber nach und nach."],
        ["Brauche ich Internet?", "Nein. Er füttert von selbst nach Zeitplan und schreibt dir SMS. Internet brauchst du nur für das Online-Konto."],
        ["Wann kommt er in den Verkauf?", "Die Testserie ist ausverkauft. Lass deine E-Mail im Formular da, und Miha meldet sich bei dir."]],
      hint: "Frag mich einfach 🌲",
      send: "Senden",
      typing: "Ich denke nach...",
      notConnected: "Der Chatbot ist noch nicht verbunden. Bitte kontaktiere mihapeterlea@gmail.com.",
      error: "Entschuldigung, etwas ist schiefgelaufen. Bitte versuche es erneut oder schreibe an mihapeterlea@gmail.com.",
      slower: "Bitte etwas langsamer 🌲 Frag in %T noch einmal. Deine Frage wartet unten.",
      tomorrow: "Ich habe heute schon viele Fragen beantwortet. Komm morgen wieder oder schreibe an mihapeterlea@gmail.com."
    }
  };

  /* ---------- "Show me" buttons under Bambi's answers ----------
     Bambi ends an answer with tags like [[go:manual]]; they are cut from the
     text and become buttons. A keyword check on the visitor's question adds
     the same buttons when the model forgets (or the Worker is older). The
     button opens the burger menu, pulses the right item, then follows it
     (top bar's window.hfMenuShow), so the visitor also learns where it is. */
  const GO = { features: 'f', how: 'h', price: 'p', pricing: 'p', faq: 'c', contact: 'c',
               gallery: 'g', app: 'a', manual: 'm' };
  const GO_HREF = { f: '#prednosti', h: '#delovanje', p: '#cena', c: '#kontakt',
                    g: 'galerija/index.html', a: 'app/index.html', m: 'manual.html' };
  const GO_WORDS = [
    ['m', /navodil|priro[čc]nik|manual|anleitung|handbuch|istruzion|upute|uputstv|kako (jo |ga )?(nastavim|za[žz]enem|pove[žz]em|vklopim)|v delovanje|setup|einricht/],
    ['p', /cen[aeiou]?|cenik|koliko stane|price|preis|kostet|prezz|costa|cijen/],
    ['g', /galerij|slik[eo]|fotk|fotografij|gallery|galerie|galleri|photo|bilder|foto/],
    ['a', /aplikacij|app|demo/],
    ['c', /naro[čc]|rezerv|kupi|kupim|order|buy|bestell|kaufen|ordin|acquist|narud/]
  ];
  function parseGo(text) {
    const keys = [];
    const clean = text.replace(/\[\[\s*go\s*:\s*([a-z]+)\s*\]\]/gi, (m, k) => {
      const c = GO[k.toLowerCase()]; if (c && !keys.includes(c)) keys.push(c); return '';
    }).replace(/[ \t]+\n/g, '\n').trim();
    return { clean, keys };
  }
  function guessGo(question) {
    const q = question.toLowerCase();
    return GO_WORDS.filter(([, re]) => re.test(q)).map(([k]) => k);
  }
  function addGoButtons(bubble, keys) {
    if (!keys.length) return;
    const row = document.createElement('div');
    row.className = 'hfGo';
    keys.slice(0, 3).forEach(k => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.k = k;
      b.textContent = (window.hfMenuLabel && window.hfMenuLabel(k)) || k;
      b.insertAdjacentHTML('afterbegin', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>');
      b.addEventListener('click', () => {
        flushLog();
        document.dispatchEvent(new CustomEvent('hf-chat-close'));
        if (!(window.hfMenuShow && window.hfMenuShow(k))) {
          const h = GO_HREF[k], onHome = !/\/(galerija|app)\/|manual\.html/.test(location.pathname);
          location.href = (h[0] === '#' && !onHome) ? 'index.html' + h : h;
        }
      });
      row.appendChild(b);
    });
    bubble.appendChild(row);
    const box = document.getElementById('hfChatMessages');
    box.scrollTop = box.scrollHeight;
  }

  /* "[[unclear]]" from the Worker (or an input with no letters at all): Bambi
     echoes the message and offers three topics as buttons; a button sends its
     question as if the visitor had typed it. */
  function unclearBubble(question) {
    const t = chatText[currentLang()];
    const short = question.length > 40 ? question.slice(0, 40) + '…' : question;
    const text = '"' + short + '"? ' + t.unclear + ' ' +
      t.topics.map(x => x[0].toLowerCase()).join(', ') + '?';
    const bubble = addMessage(text, 'bot');
    const row = document.createElement('div');
    row.className = 'hfGo';
    t.topics.forEach(([label, q]) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = label;
      b.addEventListener('click', () => {
        row.querySelectorAll('button').forEach(x => { x.disabled = true; });
        window.hfBambiSend && window.hfBambiSend(q);
      });
      row.appendChild(b);
    });
    bubble.appendChild(row);
    document.getElementById('hfChatMessages').scrollTop = 1e9;
    return text;
  }

  /* Read the site language the page already stored in localStorage. */
  function currentLang() {
    const pageLang = document.documentElement.lang;
    if (chatText[pageLang]) return pageLang;
    try {
      const stored = localStorage.getItem('hf_lang');
      if (stored && chatText[stored]) return stored;
    } catch (e) {}
    return 'sl';
  }

  /* ---------- Build button + window, inject into page ---------- */
  function buildWidget() {
    const wrap = document.createElement('div');
    wrap.id = 'hfChatWidget';
    wrap.innerHTML = `
      <button type="button" id="hfChatToggle" aria-expanded="false">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
             stroke-linecap="round" stroke-linejoin="round" width="26" height="26">
          <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>
        </svg>
      </button>
      <div id="hfChatWindow" class="hidden" role="dialog" aria-labelledby="hfChatTitle">
        <div id="hfChatHeader">
          <span class="hfTitleWrap"><span id="hfChatTitle">Bambi</span><span id="hfChatSub"></span></span>
          <button type="button" id="hfChatClose">&times;</button>
        </div>
        <div id="hfChatTalk">
          <div id="hfChatMessages" role="log" aria-live="polite"></div>
          <div id="hfChatQuick" role="group"></div>
          <form id="hfChatForm">
            <input id="hfChatInput" type="text" autocomplete="off" />
            <button type="submit" id="hfChatSend"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6"/></svg></button>
          </form>
          <p id="hfChatNote"></p>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);
  }

  function applyWidgetLanguage() {
    const t = chatText[currentLang()];
    document.getElementById('hfChatTitle').textContent = t.title;
    document.getElementById('hfChatSub').textContent = t.sub;
    document.getElementById('hfChatNote').textContent = t.note;
    document.getElementById('hfChatToggle').setAttribute('aria-label', t.title + ' — ' + t.sub);
    const inp = document.getElementById('hfChatInput'), send = document.getElementById('hfChatSend');
    inp.placeholder = t.placeholder; inp.setAttribute('aria-label', t.placeholder);
    send.setAttribute('aria-label', t.send); send.title = t.send;
    document.getElementById('hfChatClose').setAttribute('aria-label', t.close);
  }

  function addMessage(text, who, extraClass) {
    const box = document.getElementById('hfChatMessages');
    const bubble = document.createElement('div');
    bubble.className = 'hfMsg hfMsg' + who + (extraClass ? ' ' + extraClass : '');
    if (extraClass === 'hfTyping') { bubble.innerHTML = '<i></i><i></i><i></i>'; bubble.setAttribute('aria-label', text); }
    else bubble.textContent = text;
    box.appendChild(bubble);
    box.scrollTop = box.scrollHeight;
    return bubble;
  }

  /* ---------- Memory: this tab's RAM only, on purpose ----------
     No localStorage/sessionStorage: `history` is just a variable in this
     closure, so it lives exactly as long as the page does and is gone on
     the next reload. Nothing about a chat with a device assistant needs to
     outlive the visit. */
  let history = [];

  /* ---------- Talk to the Cloudflare Worker (which calls Gemini) ---------- */
  async function sendToBot() {
    const t = chatText[currentLang()];

    if (!CONFIG.WORKER_URL) {
      return t.notConnected;
    }
    /* Two tries, 3 s apart: a busy model (the free tier's per-minute limit) is
       usually free again a moment later, so the visitor gets an answer instead
       of "Oprostite, prišlo je do napake". */
    const body = JSON.stringify({
      history: history.slice(-20).map(m => ({ role: m.role, text: m.text })),
      lang: currentLang()
    });
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) await new Promise(r => setTimeout(r, 3000));
      try {
        const res = await fetch(CONFIG.WORKER_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.reply) return data.reply;
        } else if (res.status === 429) {
          /* asked too much for now (the Worker's AI_PER_MIN, AI_RUN, AI_PER_DAY): s = seconds to wait */
          const s = Number((await res.json().catch(() => ({}))).s) || 60;
          return { wait: s > 3600 ? t.tomorrow : t.slower.replace('%T', s > 90 ? Math.ceil(s / 60) + ' min' : s + ' s') };
        } else if (res.status === 400) {
          break;                         /* our request is wrong: trying again does not help */
        }
      } catch (e) { /* network: try again */ }
    }
    return t.error;
  }

  /* ---------- Conversation log -> your email (Formspree) ----------
     Only the visitor's questions and Bambi's answers since the last send,
     plus language, page and time. No IP or device data is added here.
     fetch(keepalive) instead of sendBeacon: it can send the
     "Accept: application/json" header, which is what makes Formspree treat
     this as an AJAX submission (no reCAPTCHA page, nothing to click). */
  const convId = Math.random().toString(36).slice(2, 8).toUpperCase();
  let loggedUpTo = 0;      // history index already sent
  let logPart = 0;
  let idleTimer = null;

  function flushLog() {
    clearTimeout(idleTimer);
    const slice = history.slice(loggedUpTo);
    /* only ready questions (canned) so far: nothing to learn from, no email */
    if (!CONFIG.LOG_URL || !slice.some(m => m.role === 'user' && !m.canned)) return;
    loggedUpTo = history.length;
    logPart += 1;
    const transcript = slice.map(m =>
      (m.role === 'user' ? 'Obiskovalec: ' : 'Bambi: ') + m.text).join('\n\n');
    const subject = 'Bambi pogovor ' + convId + (logPart > 1 ? ' (nadaljevanje ' + logPart + ')' : '');
    const meta = { jezik: currentLang(), stran: location.pathname,
                   cas: new Date().toLocaleString('sl-SI', { timeZone: 'Europe/Ljubljana' }),
                   vprasanj: String(slice.filter(m => m.role === 'user').length) };
    const viaFormspree = () => {
    const fd = new FormData();
    fd.append('_subject', 'Bambi pogovor ' + convId + (logPart > 1 ? ' (nadaljevanje ' + logPart + ')' : ''));
    fd.append('vrsta', 'Bambi pogovor');
    fd.append('pogovor', transcript);
    fd.append('vprasanj', String(slice.filter(m => m.role === 'user').length));
    fd.append('jezik', currentLang());
    fd.append('stran', location.pathname);
    fd.append('cas', new Date().toLocaleString('sl-SI', { timeZone: 'Europe/Ljubljana' }));
    try {
      fetch(CONFIG.LOG_URL, { method: 'POST', body: fd, keepalive: true,
                              headers: { 'Accept': 'application/json' } }).catch(() => {});
    } catch (e) {}
    };
    if (!CONFIG.WORKER_URL) return viaFormspree();
    try {
      /* text/plain keeps this a "simple" CORS request (no preflight), which
         keepalive needs to survive the page closing; the Worker parses JSON anyway. */
      fetch(CONFIG.WORKER_URL, { method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify({ mode: 'notify', kind: 'bambi', subject, text: transcript, meta })
      }).then(r => r.ok ? r.json() : null).then(d => { if (!d || !d.ok) viaFormspree(); })
        .catch(viaFormspree);
    } catch (e) { viaFormspree(); }
  }
  function scheduleLog() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(flushLog, CONFIG.IDLE_MS);
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushLog(); });
  window.addEventListener('pagehide', flushLog);


  /* ---------- Bambi's roe buck ------------------------------------------------
     A small srnjak lives just past the RIGHT EDGE of the screen, under the chat
     button, so he never walks over the page's text. Now and then he peeks out
     from behind the edge, looks around and either slips back, or steps into the
     corner under the button for a moment (grazes, looks up at the button) and
     walks out again. Pointing at the chat button calls him out; clicking him
     opens the chat. Once per visit Bambi says "ask me" beside the button.
     Decorative only (aria-hidden). With prefers-reduced-motion he just peeks. */
  const DEER_SVG = `
<svg class="hfDeerSvg" viewBox="0 -10 84 70" aria-hidden="true" focusable="false">
  <ellipse class="hfDeerShadow" cx="40" cy="57.5" rx="24" ry="2.6"/>
  <g class="hfLeg hfLegFarBack"><path d="M25 34 L28 45 L25.5 56" class="hfLegFar"/></g>
  <g class="hfLeg hfLegFarFront"><path d="M50 35 L50.5 46 L50 56" class="hfLegFar"/></g>
  <path class="hfBody" d="M17 30 C17 22 25 18.5 36 18.5 C46 18.5 53 19.5 56.5 23.5 C59.5 27.5 58 34.5 52 36.6 C44 39 30 39.2 23.5 37.8 C19.5 36.8 17 34 17 30 Z"/>
  <path class="hfBelly" d="M24 36.5 C32 38.6 45 38.4 52 36.4 C49 34.6 41 34.3 33 34.6 C29 34.8 26 35.3 24 36.5 Z"/>
  <ellipse class="hfRump" cx="18.6" cy="28.5" rx="3.6" ry="5.2"/>
  <g class="hfLeg hfLegBack"><path d="M22 33 L25.5 45 L22.5 56" class="hfLegNear"/></g>
  <g class="hfLeg hfLegFront"><path d="M53 35 L53.5 46 L53 56" class="hfLegNear"/></g>
  <g class="hfHead">
    <path class="hfNeck" d="M49 26 C52 19 55.5 13.5 60 9.5 L66.5 12.5 C62.5 17.5 59.5 23.5 57.5 30 Z"/>
    <g class="hfAntlers">
      <path d="M62.6 5.5 C62.9 1.5 62.3 -2.5 63.2 -7"/><path d="M62.8 -0.8 L66.4 -2.8"/><path d="M63 -4.6 L60.2 -6.6"/>
      <path d="M60.6 5.8 C60 2 59.2 -1.8 59.6 -5.6"/><path d="M59.6 -1.6 L57 -2.8"/>
    </g>
    <g class="hfEar"><ellipse cx="59.6" cy="5.4" rx="2.4" ry="5" transform="rotate(-38 59.6 5.4)"/></g>
    <path class="hfFace" d="M58 8.5 C61.5 5.2 67.5 5.6 70.8 8.8 L76.2 13.6 C77.4 15.4 75.6 17.2 73.4 16.4 L66.4 15.6 C62 15.2 58.2 12.6 58 8.5 Z"/>
    <circle class="hfNose" cx="75.4" cy="14.8" r="1.6"/>
    <circle class="hfEye" cx="65.6" cy="10" r="1.1"/>
  </g>
</svg>`;

  function initDeer(toggle) {
    const stage = document.createElement('div');
    stage.id = 'hfDeerStage';
    stage.setAttribute('aria-hidden', 'true');
    stage.innerHTML = '<div id="hfDeer"><div class="hfDeerFlip">' + DEER_SVG + '</div></div>';
    document.body.appendChild(stage);
    const say = document.createElement('div');
    say.id = 'hfDeerSay';
    say.setAttribute('aria-hidden', 'true');
    document.body.appendChild(say);
    const el = document.getElementById('hfDeer');
    const flip = el.querySelector('.hfDeerFlip');

    const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // x = left edge of the deer inside the stage (the stage hugs the right edge
    // of the screen and clips him, so x > stage width means "behind the edge").
    let x = 0, hidden = true, wake = null;
    const W = () => stage.clientWidth, D = () => el.offsetWidth;
    const OUT = () => W() + 6;            // fully behind the edge
    const PEEK = () => W() - 34;          // only head and neck show
    function place() { el.style.transform = 'translateX(' + x.toFixed(1) + 'px)'; }
    function face(d) { flip.style.transform = d > 0 ? 'none' : 'scaleX(-1)'; }
    function pose(c) {
      el.classList.toggle('walk', c === 'walk');
      el.classList.toggle('graze', c === 'graze');
      el.classList.toggle('alert', c === 'look');
    }
    function rnd(a, b) { return a + Math.random() * (b - a); }
    function wait(ms) {
      return new Promise((res) => { const t = setTimeout(res, ms); wake = () => { clearTimeout(t); wake = null; res(); }; });
    }
    function walk(to, speed) {
      return new Promise((res) => {
        face(to > x ? 1 : -1); pose('walk');
        let last = 0;
        function step(t) {
          const dt = last ? Math.min(0.05, (t - last) / 1000) : 0; last = t;
          const d = to - x, s = speed * dt;
          if (Math.abs(d) <= s) { x = to; place(); pose('idle'); res(); return; }
          x += Math.sign(d) * s; place();
          requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
      });
    }
    let said = false;
    try { said = sessionStorage.getItem('hf_deer_said') === '1'; } catch (e) {}
    function talk() {
      if (said || document.body.classList.contains('hf-chat-open') || getComputedStyle(stage).visibility === 'hidden') return;
      said = true;
      try { sessionStorage.setItem('hf_deer_said', '1'); } catch (e) {}
      say.textContent = chatText[currentLang()].hint;
      say.classList.add('on');
      setTimeout(() => say.classList.remove('on'), 5200);
    }

    async function life() {
      x = OUT(); place(); face(-1);
      await wait(rnd(2500, 4500));
      for (;;) {
        // peek out from behind the edge
        hidden = false;
        await walk(PEEK(), 20); face(-1); pose('look');
        await wait(rnd(1600, 2800));
        if (Math.random() < 0.4) {
          face(1); await walk(OUT(), 26);               // changed his mind
        } else {
          await walk(rnd(4, Math.max(4, W() - D() - 8)), 18);  // into the corner
          face(-1); pose('graze'); await wait(rnd(2600, 4600));
          face(1); pose('look'); talk(); await wait(rnd(1500, 2400));
          if (Math.random() < 0.5) { pose('graze'); await wait(rnd(1800, 3200)); }
          face(1); await walk(OUT(), 24);               // back behind the edge
        }
        pose('idle'); hidden = true;
        await wait(rnd(7000, 16000));
      }
    }

    if (still) { x = PEEK(); place(); face(-1); pose('look'); }
    else life();

    // pointing at the chat button calls him out, or makes him hop if he is out
    toggle.addEventListener('mouseenter', () => {
      if (still) return;
      if (hidden && wake) { wake(); return; }
      el.classList.remove('hop'); void el.offsetWidth; el.classList.add('hop');
    });
    el.addEventListener('animationend', (e) => { if (e.animationName === 'hfHop') el.classList.remove('hop'); });
    el.addEventListener('click', () => toggle.click());
    document.addEventListener('hf-chat-toggle', (e) => { if (e.detail) say.classList.remove('on'); });
  }

  /* ---------- The button goes where the finger puts it ----------
     A press that moves more than 8 px is a drag, anything less a tap. It stays inside the screen (under the top bar) and is
     kept as a share of the screen, so it survives turning the phone; the place is forgotten when the tab is closed. */
  function initDrag(wrap, toggle) {
    const KEY = 'hf_bambi_xy';
    let from = null, dragged = false, place = null;
    const room = () => {
      const bar = document.querySelector('.tb'), top = (bar ? bar.offsetHeight : 0) + 8;
      return { x0: 6, y0: top, x1: document.documentElement.clientWidth - toggle.offsetWidth - 6, y1: window.innerHeight - toggle.offsetHeight - 10 };
    };
    const keep = (v, a, b) => Math.max(a, Math.min(Math.max(a, b), v));
    function put(x, y) {
      const r = room(); x = keep(x, r.x0, r.x1); y = keep(y, r.y0, r.y1);
      Object.assign(wrap.style, { left: x + 'px', top: y + 'px', right: 'auto', bottom: 'auto', marginBottom: '0' });
      document.body.classList.add('hfMoved');
      place = [(x - r.x0) / Math.max(1, r.x1 - r.x0), (y - r.y0) / Math.max(1, r.y1 - r.y0)];
    }
    const restore = () => { if (place) { const r = room(); put(r.x0 + place[0] * (r.x1 - r.x0), r.y0 + place[1] * (r.y1 - r.y0)); } };
    toggle.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && window.innerWidth > 820) return;
      const r = toggle.getBoundingClientRect(); from = { x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top }; dragged = false;
      try { toggle.setPointerCapture(e.pointerId); } catch (_) {}
    });
    toggle.addEventListener('pointermove', (e) => {
      if (!from) return;
      if (!dragged && Math.hypot(e.clientX - from.x, e.clientY - from.y) < 8) return;
      if (!dragged) { dragged = true; wrap.classList.add('vleka'); }
      put(e.clientX - from.dx, e.clientY - from.dy);
    });
    const end = () => {
      if (!from) return;
      from = null; wrap.classList.remove('vleka');
      if (dragged) { try { sessionStorage.setItem(KEY, JSON.stringify(place)); } catch (_) {} setTimeout(() => { dragged = false; }, 60); }
    };
    toggle.addEventListener('pointerup', end);
    toggle.addEventListener('pointercancel', end);
    toggle.addEventListener('click', (e) => { if (dragged) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
    window.addEventListener('resize', restore);
    try { const p = JSON.parse(sessionStorage.getItem(KEY)); if (Array.isArray(p) && p.every(Number.isFinite) && window.innerWidth <= 820) { place = p; restore(); } } catch (_) {}
  }

  /* ---------- The phone's keyboard ----------
     It covers the lower half of the page without telling the page's layout, so a window that stands at the bottom is pushed up and its
     top is cut off. visualViewport knows what is really seen: while the window is open and more than 150 px are missing, the window
     fills exactly that (css: body.hfKey). */
  function initKeyboard(win, box) {
    const vv = window.visualViewport;
    if (!vv) return;
    let full = 0, wide = 0;
    function fit() {
      const w = Math.round(vv.width * vv.scale), h = vv.height * vv.scale;
      if (w !== wide) { wide = w; full = 0; }                    // the phone was turned
      full = Math.max(full, h, window.innerHeight);
      const on = !win.classList.contains('hidden') && full - h > 150, was = document.body.classList.contains('hfKey');
      if (on) { win.style.setProperty('--vt', Math.max(0, vv.offsetTop) + 'px'); win.style.setProperty('--vh', vv.height + 'px'); }
      if (on === was) return;
      document.body.classList.toggle('hfKey', on);
      box.scrollTop = box.scrollHeight;
    }
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    document.addEventListener('hf-chat-toggle', fit);
    fit();
  }

  /* ---------- Wire everything up ---------- */
  function initWidget() {
    buildWidget();
    applyWidgetLanguage();

    const toggle = document.getElementById('hfChatToggle');
    const win = document.getElementById('hfChatWindow');
    const closeBtn = document.getElementById('hfChatClose');
    const form = document.getElementById('hfChatForm');
    const input = document.getElementById('hfChatInput');
    const talk = document.getElementById('hfChatTalk'), box = document.getElementById('hfChatMessages'), quick = document.getElementById('hfChatQuick');
    const touch = 'ontouchstart' in window;
    try { initDeer(toggle); } catch (e) { /* the deer is decoration only */ }

    /* two bubbles: hello, then the question; in the panel beside the form the question is "what else ..." (css shows the right one) */
    const greeting = () => { const t = chatText[currentLang()]; return t.hi + ' ' + t.ask; };
    const helloBubble = addMessage('', 'bot'), askBubble = addMessage('', 'bot', 'hfAsk');
    askBubble.innerHTML = '<span class="hfInWin"></span><span class="hfInPanel"></span>';
    function paintGreeting() {
      const t = chatText[currentLang()];
      helloBubble.textContent = t.hi;
      askBubble.firstChild.textContent = t.ask; askBubble.lastChild.textContent = t.more;
    }
    paintGreeting();
    history.push({ role: 'bot', text: greeting() });
    loggedUpTo = history.length;   // the greeting itself is not worth an email

    /* ---------- One conversation, two places ----------
       On a computer the home page has a panel beside the contact form (#bambi, the frame is in css/stran.css). While it is
       on the screen, the conversation (#hfChatTalk) stands in it and the round button, its window and the deer step aside
       (css: body.pri). It returns to the window only when that is opened, so nothing jumps while the visitor scrolls. */
    const slot = document.getElementById('bamSlot'), panel = document.getElementById('bambi');
    const inPanel = () => document.body.classList.contains('pri');
    function place(where) {
      if (!where || talk.parentNode === where) return;
      const typing = document.activeElement === input, y = box.scrollTop;   // moving a node loses both
      where.appendChild(talk);
      box.scrollTop = y;
      if (typing) input.focus({ preventScroll: true });
    }
    if (slot && panel && 'IntersectionObserver' in window) {
      new IntersectionObserver((e) => {
        const on = e[e.length - 1].isIntersecting;
        document.body.classList.toggle('pri', on);
        if (on) { const typing = document.activeElement === input; if (!win.classList.contains('hidden')) setOpen(false); place(slot); if (typing) input.focus({ preventScroll: true }); }
      }, { threshold: .15 }).observe(panel);
    }

    function setOpen(isOpen) {
      if (isOpen && inPanel()) { if (!touch) input.focus({ preventScroll: true }); return; }
      if (isOpen) place(win);
      win.classList.toggle('hidden', !isOpen);
      toggle.classList.toggle('hfActive', isOpen);
      toggle.setAttribute('aria-expanded', String(isOpen));
      document.body.classList.toggle('hf-chat-open', isOpen);
      document.dispatchEvent(new CustomEvent('hf-chat-toggle', { detail: isOpen }));
      // Focus on open, but not on touch devices: there, focusing an input
      // pops the keyboard immediately, which is an unrequested extra
      // motion on top of the window appearing. Desktop keeps the
      // convenience since there's no keyboard animation to fight.
      if (isOpen) { box.scrollTop = box.scrollHeight; if (!touch) input.focus({ preventScroll: true }); }
    }
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !win.classList.contains('hidden') && !document.querySelector('dialog[open]')) { setOpen(false); toggle.focus(); } });

    /* the four ready questions; a used one disappears, in the small window all of them after the first question */
    const used = new Set();
    function paintQuick() {
      const t = chatText[currentLang()];
      quick.setAttribute('aria-label', t.quickLabel);
      quick.innerHTML = '';
      t.quick.forEach(([q], i) => {
        if (used.has(i)) return;
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = q;
        b.addEventListener('click', () => readyAnswer(i));
        quick.appendChild(b);
      });
      quick.hidden = !quick.children.length;
    }
    function readyAnswer(i) {
      const [q, a] = chatText[currentLang()].quick[i];
      used.add(i); paintQuick(); talk.classList.add('begun');
      addMessage(q, 'user');
      history.push({ role: 'user', text: q, canned: true });
      if (!touch) input.focus({ preventScroll: true });     // the used button is gone, the keyboard stays in the chat
      const dots = addMessage(chatText[currentLang()].typing, 'bot', 'hfTyping');
      setTimeout(() => {
        dots.remove();
        const bubble = addMessage(a, 'bot');
        if (i === 3 && !inPanel()) addGoButtons(bubble, ['c']);     // "leave your email in the form": beside the panel it is already there
        history.push({ role: 'bot', text: a, canned: true });
        scheduleLog();
      }, 700);
    }
    paintQuick();

    toggle.addEventListener('click', () => setOpen(win.classList.contains('hidden')));
    initDrag(document.getElementById('hfChatWidget'), toggle);
    initKeyboard(win, box);
    closeBtn.addEventListener('click', () => setOpen(false));
    document.addEventListener('hf-chat-close', () => setOpen(false));

    async function ask(text) {
      talk.classList.add('begun');
      addMessage(text, 'user');
      history.push({ role: 'user', text });

      // nothing to read at all (no letters or digits): no need to ask the model
      let reply = /[\p{L}\p{N}]/u.test(text) ? null : '[[unclear]]';
      if (!reply) {
        const typingBubble = addMessage(chatText[currentLang()].typing, 'bot', 'hfTyping');
        reply = await sendToBot();
        typingBubble.remove();
        if (reply.wait) {                /* not answered: out of the conversation, back into the box */
          addMessage(reply.wait, 'bot');
          const i = history.map(m => m.text).lastIndexOf(text);
          if (i >= 0) { history.splice(i, 1); if (loggedUpTo > i) loggedUpTo--; }
          if (!input.value) input.value = text;
          return;
        }
      }

      if (/\[\[\s*unclear\s*\]\]/i.test(reply)) {
        history.push({ role: 'bot', text: unclearBubble(text) });
      } else {
        const go = parseGo(reply);
        const keys = go.keys.length ? go.keys : guessGo(text);
        const bubble = addMessage(go.clean || reply, 'bot');
        addGoButtons(bubble, keys);
        history.push({ role: 'bot', text: go.clean || reply });
      }
      scheduleLog();
    }
    window.hfBambiSend = ask;

    /* Bambi lives on the home page only (owner, 2026-12-06). The other pages link
       here with the question: index.html?bambi=<question> opens the chat and asks
       it. The question leaves the address bar at once, so a reload does not ask again. */
    const asked = new URLSearchParams(location.search).get('bambi');
    if (asked && asked.trim()) {
      try {
        const u = new URL(location.href);
        u.searchParams.delete('bambi');
        window.history.replaceState(null, '', u.pathname + u.search + u.hash);
      } catch (e) {}
      setOpen(true);
      ask(asked.trim().slice(0, 300));
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      ask(text);
    });

    /* Contact form hand-off (index.html): the visitor's form message was only a
       general question, so Bambi answers it here. `actions` are buttons under
       the answer, e.g. "That answers it" / "Send anyway"; each runs once and
       then the row is disabled. The exchange is logged like any chat. */
    window.hfBambiAnswer = function (question, answer, actions) {
      setOpen(true);
      talk.classList.add('begun');
      addMessage(question, 'user');
      history.push({ role: 'user', text: question });
      const go = parseGo(answer);
      const bubble = addMessage(go.clean || answer, 'bot');
      addGoButtons(bubble, go.keys);
      history.push({ role: 'bot', text: go.clean || answer });
      if (actions && actions.length) {
        const row = document.createElement('div');
        row.className = 'hfAct';
        actions.forEach((a, i) => {
          const b = document.createElement('button');
          b.type = 'button';
          b.textContent = a.label;
          if (i === 0) b.className = 'hfActMain';
          b.addEventListener('click', () => {
            row.querySelectorAll('button').forEach(x => { x.disabled = true; });
            b.classList.add('hfActChosen');
            history.push({ role: 'user', text: '[' + a.label + ']' });
            if (a.reply) { addMessage(a.reply, 'bot'); history.push({ role: 'bot', text: a.reply }); }
            if (a.onClick) a.onClick();
            scheduleLog();
          });
          row.appendChild(b);
        });
        document.getElementById('hfChatMessages').appendChild(row);
      }
      box.scrollTop = box.scrollHeight;
      scheduleLog();
    };

    /* index.html fires this on every language change. Until the visitor
       has written anything, the greeting follows the language too. */
    document.addEventListener('hf-lang-change', () => {
      applyWidgetLanguage();
      paintQuick();
      if (history.length === 1) { paintGreeting(); history[0].text = greeting(); }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initWidget);
  } else {
    initWidget();
  }

})();
