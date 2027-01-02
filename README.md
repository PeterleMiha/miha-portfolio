# HuntersFeeder — website + chatbot + manual

This is your website plus a Gemini-powered chatbot and a manual page.

---

## Folder structure

```
huntersfeeder/                 <- this whole folder = your website (the GitHub repo)
├── index.html                 <- home page (since 2026-12-28 the page described below)
├── galerija/index.html        <- development gallery
├── manual.html, posodobitev.html, zasebnost.html, odjava.html, racun.html, naprava/, app/
├── css/  stran.css (home + gallery) · topbar.css (every page) · chat.css (Bambi) · portal.css (account)
├── js/   stran.js (home + gallery)  · topbar.js (every page)  · chat.js (Bambi)  · portal.js (account)
├── data/ knowledge.md + baza-znanja.md  <- what Bambi knows (edit these)
├── Slike/                     <- images; Slike/stran/ = the home page and the gallery
├── vid/                       <- films: uvod* = first screen, korak1-4 = the four steps, HuntersFeeder-720.mp4 = the whole film
└── worker/worker.js           <- NOT part of the website. Deployed to Cloudflare.
```

Note: `worker/worker.js` sits in the repo just for safekeeping. It is deployed to
Cloudflare separately and contains NO secret key, so it's safe to keep public.

---

## The 3 phases to go live

### Step 1 — Put the files on GitHub (easiest: the website, no coding)

You already host the site on GitHub, so you're adding files to your existing repo.

Using the GitHub website (no Git install needed):
1. Open your repo on github.com.
2. Click **Add file → Upload files**. Drag in the new files/folders:
   `css/`, `js/`, `data/`, and `manual.html`.
   - To create a folder in GitHub's web editor, use **Add file → Create new file**
     and type the path, e.g. `js/chat.js` — typing the `/` makes the folder.
3. Scroll down, click **Commit changes**.
4. Wait ~1 minute, then refresh your site. `manual.html` is now at
   `https://YOURNAME.github.io/huntersfeeder/manual.html`.

### Step 2 — Add 3 small lines to your existing index.html

Open `index.html` on GitHub (pencil icon to edit) and make these 3 additions:

**(a)** In the `<head>`, near your other `<link>` tags, add:
```html
<link rel="stylesheet" href="css/chat.css" />
```

**(b)** Just before the closing `</body>` tag, after your existing `<script>` block, add:
```html
<script src="js/chat.js"></script>
```

**(c)** (Optional but recommended) Add a link to the manual. For example, inside your
footer, next to the contact info, add:
```html
<a href="manual.html" class="text-[#EBC57E] hover:underline">Priročnik / Manual</a>
```

Commit. The chat button now appears on your home page too.

### Step 3 — Set up the Cloudflare Worker (this is what makes the bot actually answer)

The Worker holds your Gemini key so it never appears in your website.

1. **Get a Gemini API key** (free): go to https://aistudio.google.com → **Get API key**.
   Copy it somewhere safe for a moment. Do NOT paste it into any website file.

2. **Create the Worker:** sign up at https://cloudflare.com (free) →
   dashboard → **Workers & Pages** → **Create** → **Create Worker** →
   give it a name like `huntersfeeder-bot` → **Deploy**.

3. **Paste the code:** click **Edit code**, delete the sample, paste in everything from
   `worker/worker.js`. At the top, edit:
   - `KNOWLEDGE_URL`  → `https://YOURNAME.github.io/huntersfeeder/data/knowledge.md`
   - `ALLOWED_ORIGIN` → `https://YOURNAME.github.io`
   Click **Deploy**.

4. **Add the secret key:** Worker → **Settings** → **Variables and Secrets** →
   **Add** → type name `GEMINI_API_KEY`, paste your key as the value, choose
   **Secret (encrypt)** → Save.

5. **Copy the Worker's address**, e.g. `https://huntersfeeder-bot.yourname.workers.dev`.

6. **Connect the website to it:** edit `js/chat.js`, put that address inside the quotes:
   ```js
   const CONFIG = { WORKER_URL: "https://huntersfeeder-bot.yourname.workers.dev" };
   ```
   Commit. Done — the bot is live.

---

## How to change things later

- **Change what the bot knows:** edit `data/knowledge.md`, commit. (Updates within ~5 min.)
- **Add manual steps:** put `step-06.webp` etc. in `Slike/manual/`, then add a matching
  entry to the `steps` array in `manual.html`, and to Section 6 of `knowledge.md`.
- **Bambi is on the home page only** (owner, 2026-12-06): `index.html` is the only page with `css/chat.css` and `js/chat.js`. Other pages link to it; `index.html?bambi=<question>` opens the chat and asks the question (the manual's *Vprašaj Bambija*).

---

## Good to know

- **Free-tier data:** on Gemini's free tier, prompts may be used by Google to improve
  their models. Fine for a public product FAQ; don't send private data through it.
- **EU/EEA terms:** Google's terms say API clients offered to users in the EEA/UK/
  Switzerland should use the paid tier. Paid Flash is extremely cheap (fractions of a
  cent per chat). Worth checking before a full commercial launch.
- **Costs:** GitHub Pages free (site under 1 GB, 100 GB/month traffic), Cloudflare
  Workers free (100,000 requests/day), Gemini free tier. Google no longer publishes how many
  answers a day that is: see https://aistudio.google.com/rate-limit (per model; ours are the
  `GEMINI_MODELS` in `worker/worker.js`).
- **How much a visitor may ask** (`AI_...` in `worker/worker.js`): 3 questions a minute, after 10 in a
  row 10 minutes of rest, 40 a day; one address 15 a minute and 150 a day; everybody together 500 a
  day. The contact form's helpers count apart, and the form is sent whatever the limits say.

## The language by the country (`js/jezik.js`)

Owner, 2027-01-02: the site opens in the language of the country it is opened from. The file stands in `<head>` of every public page, before anything reads
`hf_lang` (`naprava/` and `app/demo-*.html` are built elsewhere and do not have it).

- Order: `?lang=xx` (this visit) → what the visitor chose with the flag or in the account's app → search engines: Slovenian → the country.
- SI sl · HR, BA, RS, ME hr · IT, SM, VA it · DE, AT, LI, LU de · CH de or it by the browser · elsewhere the browser's language if we have it, else English.
- The country: `loc=` from `/cdn-cgi/trace` on the Worker's address (Cloudflare answers it, no Worker code). It is not asked when the time zone and the
  browser already name the same language. No answer in 1.2 s: the last language, the time zone, the browser.
- A new public page needs `<script src="js/jezik.js?v=..."></script>` in `<head>`; with `js/stran.js` also `data-caka="1"`. Another country: one entry in `DRZAVE`.
- Test: HuntersFeeder-V3, `plan/splet-predogled/orodja/zivo/tH.mjs` (parts A, B, C).

---

## Words must not lie on words

Owner, 2027-01-02: in Croatian a longer title lay on the corn graph. On a computer the drawing over a caption now takes only the height that the caption leaves
(`--cap`, set by `js/stran.js` section 3, used in `css/stran.css` before section 7), in every language. After any change of text, size or language run
HuntersFeeder-V3 `plan/splet-predogled/orodja/zivo/prekriv.mjs`: it goes through the whole site, the cards, scenes, menus and windows, and lists writing on writing, on a drawing, covered or cut off.

---

## App preview (`app/`)

The phone icon (bottom-left of the main page) opens `app/index.html`, which frames
the **real HuntersFeeder V3 web app** running on built-in demo data:

- `app/demo-{sl,en,hr,it,de}.html` — generated, never edit by hand. Slovene and
  English come from V3; Croatian, Italian and German from `tools/lang/*.json`
  (English shows for any string V3 adds until it is translated there)
- `tools/demo-extras.js` — added to every build: real clock, today's real dusk,
  real "next feeding" from the schedule
- `app/SOURCE.txt` — which V3 commit they were built from
- `app/index.html` — the frame around them (bezel on desktop, full screen on phones)

To refresh it after the app changes in V3 (builds from V3's last commit):

```
sh tools/update-app-demo.sh ~/HuntersFeeder-V3
```

---

## Home page and gallery (new on 2026-12-28)

`index.html` and `galerija/index.html` are plain pages, edited by hand. No build step.

- **Texts.** The Slovenian text stands in the markup. Every element with `data-i18n="key"` has its English,
  Croatian, Italian and German text under the same key in `window.HF_STRAN.tr` at the end of the page
  (`data-i18n-alt` = text of a picture, `data-i18n-aria` = label for screen readers). Change all five.
  Keys `x_...` are the words of the feeder's app and SMS (Slovenian and English only) and stand in `js/stran.js`,
  together with the few texts both pages share (`UI`).
- **Pictures.** `Slike/stran/*.webp`, up to 1200 px wide. A picture of the app has an English copy: `data-en="...-en.webp"`.
  Photos of a modem only with its label blurred: it carries the IMEI. Photos of a phone only without numbers.
- **A new picture in the gallery:** copy one `<button class="gs ...">` in the right chapter of `galerija/index.html`,
  change the picture, its size and the text, and add the text in four languages below.
- **Links in newsletters:** `galerija/#zadnja-vezja` opens the picture with that `data-id`. Do not remove a `data-id`.
- **The steps** ("Kako jo postaviš"): `data-film` = the second of `vid/HuntersFeeder-720.mp4` where the step starts,
  `data-nav` = the step in the manual (`manual.html#korak-1` ... `#korak-9`).
- **The clip on top** (`vid/uvod.mp4`, on a phone `vid/uvod-m.mp4`, 25.1 s) and the four step clips are cut picture by picture, a constant
  30 pictures/s, with `plan/splet-predogled/orodja/zivo/rezi-video.mjs` in HuntersFeeder-V3. Never record a clip in the browser: whatever the
  computer is late with stands still in the file. `poster` is exactly the first picture of the clip, `data-mir` the still picture for those whose
  clip does not play. New shots mean new times for the phone beside it (`S` and `% 25.1` in `js/stran.js`, section 9) and a higher `?v=`.
- **Its sound** (owner, 2026-12-30; `js/stran.js`, section 9): it comes on by itself, once, rising from silence over 4 s, at the first
  tap, click or scrolling key while the clip is on the screen, or at a scroll after one of those. Browsers allow sound only after a tap, a
  click or a key, never after a scroll alone. Whoever used the sound button, stopped the clips or opened the film keeps what they chose; "less
  motion" and data saver get no sound by themselves. The button brings it from silence too, in 2.5 s. The rise is also in
  the file: `vid/uvod*.mp4` is at 0.8 of the old loudness, rises over its first 3 s and falls over its last 1.2 s (`zvok-uvod.mjs` in V3, always
  from a clip that `rezi-video.mjs` has just cut). iPhone and iPad do not let a page change a film's loudness: there the clip starts again from
  its beginning when the sound comes on. Until it is on, the button is gold with its words; where the words would lie under the drawn phone it is a gold circle. Test: `tF.mjs` in V3.
- **It starts** when the page has drawn evenly for 0.3 s (1.5 s at most) and the browser says it can run through, or 2 s of it are loaded
  ahead and the connection does not say it is slow (7 s at most). Only "can go on playing" stuttered at 4 Mbit/s; do not go back to it.
  **The pictures lower on the page wait for it** (owner, 2026-12-30): write them as `<img data-src="..." loading="lazy">`. They get their `src` at the
  first scroll down, 1.5 s after the clip runs, at once where no clip runs, and after 10 s in any case. At 4 Mbit/s the clip now starts at 2.1 s (4.5 s before).
- **"Prednosti" opens with all six together** (`.vsi`, phone and computer; owner, 2027-01-01). Once the section fills the screen for 1.9 s (`VSE` in
  `js/stran.js`) the overview blurs and shrinks into the cards; a tap on a tile goes straight to that card. It shows once per visit of the page. The order
  is corn thrown, by the clock and at dusk, SMS, then the rest: `data-na` is the place in the strip, `k` only names the texts. The overview and the 30 seconds share the symbols `mK ... mM`
  (`<svg class="sim">`). Test: `tG.mjs` in V3. All of it went 1.5 times faster the same day (owner: "še enkrat večjo hitrost, vsaj 1.3X hitreje"): a card stands
  for `data-ms` (2.7 to 4.3 s), what moves on it is done after three quarters of that, and after a touch the strip rests for 5 s.
- **The clock goes from day to night, the SMS comes in on a phone** (owner, 2027-01-01, second round; `css/stran.css` section 9, `js/stran.js` section 7).
  In the overview and on the card the time runs from day to full night in 1 s, around the real dusk of that day in Slovenia; on the card the photo
  behind goes dark with it (`.noc`), then the offset from dusk does the same. The SMS lands on a drawn locked phone (`.tz`: today's date in the
  visitor's language, the doe of `srna2.webp` as wallpaper). In the overview the message stands right over the title, so a longer language pushes it
  up; on low pictures only its sign is left, then nothing. "Less motion": the clock stands at dusk. Test: `tG.mjs` in V3.
- **On a phone** (up to 820 px wide; `css/stran.css` section 7):
  - A phone that saves its battery refuses to play even a muted clip. Then `js/film.js` (loaded only in that case) draws the same file on a
    canvas over the video. It reads our own mp4 only: H.264 with the index in front, as `rezi-video.mjs` writes it. If that does not work either,
    a still picture stands and the first tap starts the clip. Data saver and "less motion" always wait for a tap.
  - **Less text than on a computer** (owner, 2027-01-01: "odstranjevanje besedila naj bo samo za telefon"): the lead and the list in *Delovanje*, the
    specification under the camera box and the sentence over the form are hidden by `css/stran.css`, not deleted; a computer shows them all. In their
    place *Delovanje* has two lines (`.kra`) and the price **the feeder in 30 seconds** (`#min1`, seven scenes of inline SVG, section 10 of
    `js/stran.js`; the scenes' `data-ms` add up to 30,000, no caption has more than 2.8 words a second in any language): it runs only while it is on the screen, a tap on a bar goes to that scene, "less motion" shows it without moving.
  - "Prednosti" is as high as the screen under the bar. The cards are a strip that is pushed with the finger and moves on by itself; the picture
    takes the room the text leaves. After a change look at it in five languages, German and Italian are the longest.
  - The step nearest to the middle of the screen plays by itself, a tap stops it. The whole film opens with the link under the steps.
  - The drawn phone's STOP lies exactly over "Krmi zdaj" on the picture of the app (`.tel1 .gmb`, measured on `rt.webp` and `rt-en.webp`):
    a new picture of the app means measuring it again.
  - Bambi's button is always there and stays where it is dragged to. With the keyboard open the window fills the width above it (`visualViewport`).
- **Buttons with a ready message:** `data-msg="reserve|offer|camera"`; from other pages `index.html?m=reserve#kontakt`.
- **After a change** of a css or js file raise the number behind `?v=` in both pages.
- Bambi: on a computer the chat also stands beside the contact form (`#bambi`), the same conversation as in the window.
  His four ready answers are in `js/chat.js` (`quick`) and in `data/knowledge.md`: change both.

---

## Bambi (chatbot) and the "Popravi besedilo" button — Worker update

`worker/worker.js` now has two modes:

- chat (as before) — the assistant now introduces itself as **Bambi**;
- `mode: "fix"` — used by the contact form's **Popravi besedilo** button: fixes the
  capitalisation of the name and polishes the message, returns JSON.

### Worker: automatic deploy

`.github/workflows/deploy-worker.yml` deploys `worker/` to Cloudflare on every push to
`main` that changes it (config: `worker/wrangler.toml`), then sends one test request to
check that it answers. Your `GEMINI_API_KEY` secret in Cloudflare is kept.

One-time setup (two GitHub secrets):
1. Cloudflare → My Profile → API Tokens → Create Token → template
   **Edit Cloudflare Workers** → Account Resources: your account; Zone Resources:
   All zones → Continue → Create Token → copy it (shown once).
2. Cloudflare → Workers & Pages → right column **Account ID** → copy.
3. GitHub repo → Settings → Secrets and variables → Actions → New repository secret:
   `CLOUDFLARE_API_TOKEN` = the token, then `CLOUDFLARE_ACCOUNT_ID` = the ID.
4. GitHub repo → Actions → **Deploy Bambi worker** → Run workflow (green check = live).

Until then the chat keeps working with the old Worker; the form button falls back to
checking the fields only (it says AI help is unavailable).

**Conversation log:** `js/chat.js` mails each Bambi conversation to the Formspree form
in `CONFIG.LOG_URL` (one email per conversation, after 2 minutes of silence or when the
visitor leaves the page). Subject: `Bambi pogovor XXXXXX`. Formspree's free plan allows
50 submissions a month for the form, shared with the contact form; for a separate
inbox/quota create a second Formspree form and put its URL in `CONFIG.LOG_URL`.

### Email notifications (contact form + Bambi chats) via Resend

Both the contact form and every Bambi conversation are sent by the Worker
through [Resend](https://resend.com) — free: 3,000 emails a month, max 100 a day
(Formspree free: 50 a month). If the Worker cannot send (no key, daily cap,
error), the browser falls back to Formspree automatically, so nothing is lost.
The 100 a day are shared out: sign-in codes 50 (at most 30 to addresses without an account), feeder
reports 20, contact form 12, reply drafts 8, Bambi conversations 10 (more of those are dropped).

One-time setup:
1. Sign up at resend.com **with mihapeterlea@gmail.com** — without your own
   domain, Resend may only send to the address of its own account.
2. Resend → API Keys → Create API Key (permission "Sending access") → copy it.
3. Cloudflare → Workers & Pages → huntersfeeder → Settings → Variables and
   Secrets → Add → Type **Secret**, name `RESEND_API_KEY`, value = the key → Deploy.
4. Optional: plain variable `NOTIFY_TO` if the Resend account uses another address.

### Feeder update reports (firmware 3.0.6+)

A feeder that updates over its owner's home WiFi tells the Worker
(`POST http://huntersfeeder.miha-peterlea.workers.dev/device/report`): when it checks,
starts, fails or finishes an update. You get a mail for **start, failure and success**
(subject like `HF-2C19E4: posodobitev 3.0.6 → 3.0.7 se začenja`) and when a feeder came
back on its old version after an update; plain checks are only logged. A report holds
the device ID, firmware versions, battery, WiFi signal and uptime - never the feeder's
name, people, phone numbers, WiFi or place.

Reports are signed (HMAC). One-time setup, on the PC with the release key:
1. In `HuntersFeeder-V3`: `python tools/hf_release.py report-key` prints 64 hex digits.
2. Cloudflare → Workers & Pages → huntersfeeder → Settings → Variables and Secrets →
   Add → Type **Secret**, name `DEVICE_REPORT_KEY`, value = those digits → Deploy.
   Never put the value in a file or a chat.

Without the secret, reports are still taken and mailed, marked "NEPREVERJEN"
(unchecked). Limits: 30 reports and 6 mails an hour per feeder, 20 report mails a day.
Logs: Cloudflare → huntersfeeder → Logs (`device_report`, `device_report_refused`; pairing: `device_paired`, `device_pair_refused`).

### AI reply drafts and customer records

After a contact-form mail you get a second mail, **"Predlog odgovora: …"**: a draft
reply by Gemini in the customer's language, from the product knowledge only, with
`[CENA]`-style gaps for what only you know. "Reply" answers the customer directly;
nothing is ever sent to a customer automatically. Spam gets no draft.

Optional D1 database (records of customers, inquiries with their drafts, and feeder
reports): Cloudflare → Storage & Databases → D1 → Create, name `huntersfeeder` → copy
its ID into `worker/wrangler.toml` (the commented `[[d1_databases]]` lines; remove the
`#`) → merge. The Worker creates its tables on first use. (If the deploy then fails
with an authorization error, give the `CLOUDFLARE_API_TOKEN` token the permission
**D1: Edit** as well.) Look at the data in
Cloudflare → D1 → huntersfeeder → Console, e.g.
`SELECT * FROM device_events ORDER BY t DESC LIMIT 20`.

Bambi's answers can end with tags such as `[[go:manual]]`; js/chat.js turns them
into buttons that open the burger menu, highlight the item and follow it.

### Customer accounts: "Moj račun" (`racun.html`)

Every page's top bar has an account button next to the menu: **Prijava** when signed out, **Moj račun** (with a green dot) when signed in. *Prijava* leads to `racun.html` (only the sign-in); everything behind it, linking a feeder and the account included, is the app at `naprava/`:
- **One short card, two tabs: Prijava (sign in) | Registracija (sign up)**, no password and no explanations (owner: "only sign-up and login, simple, responsive, at the end it takes us to the account").
  - **Google** on top once `GOOGLE_CLIENT_ID` is set (steps below). An **@gmail.com** address typed into the field gets Google's button in place of *Nadaljuj*: one tap, and no mail from the daily quota. A small *Raje pošlji kodo na e-pošto* stays for browsers where Google's window does not open (an app's built-in browser).
  - **Any other address** (@siol.net …) gets a 6-digit code and a link by mail. They work once, for 15 minutes.
  - **Prijava** mails only an address that has an account (`/auth/email` with `mode:"login"` answers 404 `none` otherwise, without a mail); the page then offers *Ustvari račun*. **Registracija** opens the account when the code comes back, so only a real mailbox gets one. Google opens it at the first sign-in from either tab.
  - One account per e-mail address: Google and the code with the same address land in the same account.
  - After the code, the link or Google the page shows the account at once. `racun.html?m=signup` opens on Registracija.
- **Pairing (owner, 2026-12-06: "nobody may try codes and join someone else's account"):**
  - **Ustvari kodo** makes the account's code: 8 characters, e.g. `K7Q2-M9XD`, **valid 30 minutes** (`PAIR_CODE_MIN`); none exists until asked for. **Nova koda** replaces it.
  - The customer sends it to the feeder as the SMS `KODA K7Q2-M9XD` (also `POVEZI`; English `CODE`, `LINK`) from the master phone, or (firmware 3.5) types it in the feeder's own app, *Meni → Spletni račun*. The feeder calls `POST /device/pair`.
  - **Check number, then confirm.** A feeder new to the account waits (`device_keys.pending = 1`): the account does not see it and `/device/sync` answers `403 confirm`. The feeder and the Worker each work out six digits from the feeder's own key, `HMAC-SHA256(key, "HF-PAIR\n" + id)` (first 4 bytes, big-endian, mod 1 000 000); the app shows them under *Dodaj napravo* with **Potrdi** / **Zavrni** (`POST /api/me/confirm`, refusing = `/api/me/unpair`).
  - A feeder confirmed before stays confirmed when it pairs again to the same account; moving to another account waits for the new owner. Feeders paired before this change stay confirmed; old codes (no expiry) stop working.
  - Feeders accept the code from firmware **3.1**.
- **Before a feeder sends data** the old portal shows a grey **Moj krmilnik** (`#/preview/...`) with every section and empty charts, nothing invented; a linked feeder without data is grey the same way. Only **Poveži napravo** is lit.
- **Signed in = the feeder's own app** (`naprava/index.html`, 2026-12-16, firmware 3.3). Owner: people should learn one system, so it is the same app as on the feeder: *Pregled · Krmljenje · Lokacija · Statistika · Meni*, with a bar at the very top that shows how long the feeder still listens (4 of its 5 minutes, emptying right to left) and *Zbudi* (opens the SMS `BUDI`).
  - **Never edit `naprava/index.html`: it is built.** Source: HuntersFeeder-V3, `huntersfeeder-ui/ui/src` + `ui/src/cloud/`. Rebuild there: `PYTHONUTF8=1 python tools/build_ui.py --cloud --emit-html <this repo>/naprava/index.html` (HuntersFeeder-V3 `docs/web-gui.md` §4a). Do it with every firmware release, then run `tools/test-naprava-ui.mjs`.
  - What stays on the feeder only: phone numbers, PIN, WiFi password, network choice, motor and sensor calibration, factory reset. The app says where to find them.
  - *Meni → Razvijalski način*: the live terminal, saved logs, every version, the data, and for the company's accounts the list of all feeders with the staged release. Two Worker secrets (Cloudflare → Workers & Pages → huntersfeeder → Settings → Variables and Secrets → Add → **Secret** → Deploy; **never write their values here, this repository is public**): `DEV_CODE` = the code that opens it (not set: open to each owner for their own feeders), `ADMIN_EMAILS` = the company's sign-in addresses, separated by commas (not set: nobody sees the list, no version can be released for automatic updates).
  - **Automatic updates** are off by default; a version goes out by itself only after it is released in that list (*Moje* → *10* → *Vse*). Publishing `fw/` alone does not start them.
- **The old portal** (`js/portal.js`, `css/portal.css`) stays for one release at `racun.html?stari=1`; then it goes. `racun.html` itself stays as the sign-in. Linking a feeder, the profile and the data are pages of the app since 2026-12-16 (`naprava/#/menu/devices/add`, `#/menu/account`); the old `racun.html#/acct/…` addresses lead there.
- **Cache:** GitHub Pages lets browsers keep `js/` and `css/` for 10 minutes. `racun.html` and `index.html` load `portal.js/css` and `chat.js/css` with `?v=<date+letter>`: **change that `v` whenever you change one of those files**, or a browser mixes the new page with the old script (2026-12-06: the page hung on *Nalagam …*).
- **Real data only.** The invented demo account (`racun.html?demo`) was removed on 2026-12-06 so the owner tests with a real feeder; to try the portal without hardware use the simulator `tools/hf-sim.mjs` (below).
- **Support access (2026-12-21).** The customer: *Meni → Račun → Dostop za podporo* gives the account number and a code (15 minutes, once). The company, signed in with an address from `ADMIN_EMAILS`: *Meni → Podpora*, the password `ADMIN_PASS`, the number and the code; from then on the customer's app opens with one tap, until either side ends it. How it is checked: the "support access" section of `worker/worker.js` and HuntersFeeder-V3 `docs/cloud.md` §16. What the customer is told: `zasebnost.html`.
  - A third Worker secret, set like the two above: **`ADMIN_PASS`**, at least 12 characters. Missing or shorter = support access is off. **Never write it here, this repository is public.**
- **Profile** (name, place; **no phone** since 2026-12-15, owner: "telefonska številka naj ne bo prikazana na spletu" - saving the profile also clears an old one), **e-mail settings** (language, news), **sign out** (here or everywhere), **download my data**, **delete the account** (with the inquiries sent through the form, since 2026-12-21).

The Worker does the work (the "customer accounts" section of `worker/worker.js`). D1 tables:
- `accounts`: e-mail, the `customers` row (someone who wrote through the contact form gets their row back), optional Google identity, pairing code.
- `sessions`: SHA-256 of each sign-in token. A token lasts 30 days, with at most 10 per person.
- `login_codes`: SHA-256 of each mailed code and link, the tries and the hourly count.
- `mail_count`: mails per day, by kind.
- `ai_use`: how much AI each visitor used (a hash, two days).
- `device_keys`: SHA-256 of each paired feeder's own key. The key proves the feeder later; a wiped feeder (new key) cannot be taken over until its owner removes it in the portal. Since 3.1 also `key_enc`: the key itself, encrypted (AES-GCM) with the secret `DEVICE_KEY_WRAP`.
- Firmware 3.1 sync (`POST /device/sync`, below): `device_access` (who sees a feeder: owner now, members later), `device_state` (last state), `device_samples` (battery, hopper, signal per contact, for the charts), `device_log` (feeds, jams, alarms …), `device_cfg` (settings the portal wants on the feeder), `device_cmds` (commands and their fate), `device_prefs` (portal-only notes). Kept 400 days. A feeder that is removed or moves to another account takes none of it along.
- Support access (2026-12-21): `accounts` also has the account number and the hash of the customer's code, `sessions.adm` = until when `ADMIN_PASS` is unlocked, `code_tries` = wrong codes per address, `support_log` = what the company did in a customer's account (12 months).

The first `accounts` table (#30, Google only, never used) is replaced automatically when it is empty. The log line is `schema_migrated`.

Limits:
- 5 sign-in mails an hour per address, one a minute;
- 50 sign-in mails a day in all, at most 30 of them to addresses without an account, so a stranger cannot use up the customers' codes;
- 5 wrong codes, then the code is void;
- support access, codes and the company's password: 3 tries, 5 minutes, 3 tries, 15 minutes, 3 tries, a day, per IP (kept in D1);
- 20 mail requests and 30 code tries an hour per IP;
- 10 pairings an hour per feeder.

**Turn e-mail sign-in on for customers.** Until the sender is on our own domain, the page runs in **test mode**: only your own address (`NOTIFY_TO`) gets a code. Resend's test sender writes to no one else, and customers see "Prijava z e-pošto se odpira v teh dneh". To turn it on for everyone:
1. In [resend.com](https://resend.com), go to **Domains → Add domain**, enter `huntersfeeder.com`, choose region EU, then **Auto configure** (it adds the DNS records in Cloudflare for you). Wait for **Verified**.
2. In Cloudflare, open **Workers & Pages → huntersfeeder → Settings → Variables and Secrets → Add** and add:
   - type **Text**;
   - name `NOTIFY_FROM`;
   - value `HuntersFeeder <obvestila@huntersfeeder.com>`.
   Then **Deploy**.
3. Check that `https://huntersfeeder.miha-peterlea.workers.dev/auth/config` says `"email":"on"`.

**Optional: Google sign-in as well.**
1. Go to [console.cloud.google.com](https://console.cloud.google.com) and create a project named `HuntersFeeder`.
2. Open **Google Auth Platform**.
3. Under **Branding**, fill in:
   - app name `HuntersFeeder`;
   - your e-mail as the support e-mail;
   - authorised domain `huntersfeeder.com`.
4. Under **Audience**, choose **External**, then **Publish app** (state: *In production*).
   - Only name and e-mail are asked for, which normally needs no Google review.
   - A logo does need one, so leave it out at first.
5. Under **Clients**, choose **Create client** → **Web application**, then under **Authorised JavaScript origins** add `https://huntersfeeder.com` and `https://www.huntersfeeder.com`. No redirect URIs are needed.
6. Copy the **Client ID** (`….apps.googleusercontent.com`). It is public, not a secret. The **Client secret** is not used: keep it out of this repository and out of Cloudflare.
7. Put the ID in `worker/wrangler.toml` under `[vars]` as `GOOGLE_CLIENT_ID` and push. The deploy sends it with the Worker, and CI checks that `/auth/config` returns it. **Done 2026-12-06** (client "HuntersFeeder").
   - A dashboard variable of the same name would be overwritten by the file on the next deploy, so change it in the file.
   - @gmail.com addresses then get Google's button in place of *Nadaljuj*.

**Feeder sync (firmware 3.1, `POST /device/sync`).** A paired feeder calls every 30 minutes (its `cloud.sync_min`) and after a feed or an alarm, over the modem's TLS. It sends its state and events; the answer brings the settings changed in the portal, waiting commands (*Nahrani zdaj* …) and the time. Each request and each answer is signed with the feeder's own key (HMAC-SHA256), so neither a stranger nor a copy of the database can send it a command. The protocol is in the Worker's comment and in HuntersFeeder-V3 `plan/portal-in-3.1-2026-12-06.md` §3.
- Never kept: names, phone numbers, PIN, WiFi, home position. The position only while the owner turns on *Deli lokacijo* on the feeder; turning it off deletes the stored positions.
- **One-time setup, before the first 3.1 feeder pairs:** make 64 random hex digits (`python -c "import secrets; print(secrets.token_hex(32))"`), then Cloudflare → Workers & Pages → huntersfeeder → Settings → Variables and Secrets → Add → Type **Secret**, name `DEVICE_KEY_WRAP`, value = those digits → Deploy. Never put the value in a file or a chat, and **never change it**: every 3.1 feeder would have to pair again. Without it `/device/sync` answers 503 `config`, and a feeder paired in the meantime pairs again (same code) once it is set.
- Limits: 16 KB a call, 30 calls an hour per feeder. Logs: `device_sync`, `device_sync_refused`, `sync_error`.
- The portal reads and steers through `/api/devices` and `/api/device/<id>` (`/cfg`, `/cmd`, `/cancel`, `/prefs`), described in the Worker's account section. Only the owner changes settings and gives commands (*Nahrani zdaj*, *Ustavi*, *Določi položaj*, *Oglasi se*); a command waits for the feeder's next contact and 10 min more (at least an hour; *Krmi zdaj* exactly that long). The open app asks `/api/device/<id>/now` every 3 s while the feeder listens, every 15 s while it sleeps. Logs: `device_cfg`, `device_cmd`.
- **Simulator** `tools/hf-sim.mjs`: a feeder that speaks the protocol exactly as firmware 3.1 must (the reference for its step P4), to try the cloud and the portal without hardware. `pair <code>` (needs `HF_REPORT_KEY` in the environment: from the firmware folder, `$env:HF_REPORT_KEY = python tools/hf_release.py report-key`), then `sync`, `run`, `feed`, `show`, `forget`. It keeps its key in `~/.hf-sim/`. Remove the simulated feeder in the portal when done.

**Tests:**
- `node tools/test-naprava-ui.mjs [screenshots folder]` - the app at `naprava/` in a real Chrome, against the real Worker code and a simulated feeder with firmware 3.3 (`tools/local-stack.mjs`). Needs `playwright-core` in the folder it is started from. Run it after every rebuild of the app.
- `node tools/test-napredno-ui.mjs` - the same for the old portal. `node tools/load-feeders.mjs 200 30` - what a day of 200 feeders costs on the free plan.
- `node tools/test-accounts.mjs` (Node 22.13+) runs the Worker against a local D1, a mail catcher and a fake Google key: sign-in, limits, test mode, pairing, feeder sync (signatures both ways, privacy filters, settings, commands, moving and removing a feeder), the simulator's full round trip (lost seq, wrong clock, forged answer), deletion, and the table migrations.
- CI runs it before every Worker deploy, and a failure stops the deploy.
- After the deploy, CI checks that `/auth/config` says `"on":true` and that `/device/pair` answers.

**Look at the accounts:** in the D1 Console, run `SELECT a.id, a.email, a.pair_code, c.name, c.phone, c.place, c.news, a.created FROM accounts a JOIN customers c ON c.id = a.customer_id`.

**Link a feeder to a customer** by hand (before 3.1): `UPDATE devices SET customer_id = <customers.id> WHERE id = 'HF-xxxxxx'`.

## Domain huntersfeeder.com

Registered at Cloudflare; the site is still served by GitHub Pages.
- `CNAME` (repo root) tells GitHub Pages to serve the site at huntersfeeder.com;
  peterlemiha.github.io/miha-portfolio/… then redirects there (old links and QR codes keep working).
- DNS at Cloudflare, all **DNS only** (grey cloud): apex A 185.199.108–111.153,
  AAAA 2606:50c0:8000–8003::153, `www` CNAME peterlemiha.github.io.
- After the certificate is issued: GitHub → Settings → Pages → tick "Enforce HTTPS".
- Worker accepts calls from huntersfeeder.com, www.huntersfeeder.com and the old github.io
  address (SITE_ORIGINS) and reads knowledge.md from the new domain, with the old one as fallback.
- QR codes for https://huntersfeeder.com: `Slike/qr/` (QR 4-H, 33×33, logo zone 11×13 modules).
