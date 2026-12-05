#!/bin/sh
# Rebuild the interactive app preview (app/demo-<lang>.html) from the
# HuntersFeeder-V3 firmware repo.
#
# The source of truth is V3's "huntersfeeder-ui" package. Its build has a demo
# profile: one self-contained HTML file with the demo backend (80-mock.js)
# inlined, so the real app runs in a browser with no device behind it. This
# script builds that profile from V3's last COMMIT (git archive), not from the
# working tree, so half-finished local edits in V3 never reach the website.
#
# V3 ships Slovene and English. Croatian, Italian and German live HERE, in
# tools/lang/<code>.json, and are laid over English at build time: a key V3
# adds later shows in English until it is translated, instead of failing the
# build's parity check. Developer-only screens stay English on purpose.
#
# tools/demo-extras.js is appended to every build: real clock, real dusk and
# a real "next feeding" (see the header of that file).
#
#   sh tools/update-app-demo.sh                       # V3 at ~/HuntersFeeder-V3
#   sh tools/update-app-demo.sh /path/to/HuntersFeeder-V3
#
# Needs Python 3 (PlatformIO's own is used when no other is on PATH).
set -e

V3="${1:-$HOME/HuntersFeeder-V3}"
PKG="HuntersFeeder Web GUI esp32 oriented V2/huntersfeeder-ui"
HERE="$(cd "$(dirname "$0")/.." && pwd)"
LANGS="sl en hr it de"

PY=""
for c in "$HOME/.platformio/penv/Scripts/python.exe" "$HOME/.platformio/penv/bin/python" python3 python; do
  if "$c" -c "import sys; sys.exit(sys.version_info < (3,6))" >/dev/null 2>&1; then PY="$c"; break; fi
done
[ -n "$PY" ] || { echo "no Python 3 found"; exit 1; }

# Short temp path: the package folder name is long and Windows tools choke
# on deep paths.
TMP="${TMPDIR:-${TEMP:-/tmp}}/hfdemo.$$"
rm -rf "$TMP"; mkdir -p "$TMP"
trap 'rm -rf "$TMP"' EXIT

git -C "$V3" archive HEAD "$PKG" | tar -x -C "$TMP"
mv "$TMP/$PKG" "$TMP/ui"
REV="$(git -C "$V3" log -1 --format='%h %ad %s' --date=short)"

# Demo-only fix for a V3 bug (since 1542229, 2026-09-21): when the first
# /api/state fails, 20-api.js switches to the mock and calls pollOnce() while
# `inflight` is still true, so it gets its own pending promise back - a cycle
# that rejects and leaves the app with no data, ever. The device build has no
# mock, so only the demo hangs. Clearing the flag first is the fix; this does
# nothing once V3 has it.
API="$TMP/ui/ui/src/kernel/20-api.js"
sed 's/HF\.mock\.enable(); return pollOnce();/HF.mock.enable(); inflight = false; return pollOnce();/' \
  "$API" > "$API.new" && mv "$API.new" "$API"

# Demo-only: version numbers that make sense next to the website. V3's mock
# says "installed 3.4.1" and offers "3.0.1" over WiFi - a lower number as the
# "new" one. The preview instead offers V3's FW_VERSION (include/config.h) and
# shows the release published in fw/latest.json as the installed one.
OFFER="$(git -C "$V3" show HEAD:include/config.h | sed -n 's/^#define FW_VERSION *"\([^"]*\)".*/\1/p' | head -1)"
INST="$(sed -n 's/.*"ver": *"\([^"]*\)".*/\1/p' "$HERE/fw/latest.json" 2>/dev/null | head -1)"
[ -n "$INST" ] && [ "$INST" != "$OFFER" ] || INST="3.0.0"
CDATE="$(git -C "$V3" log -1 --format='%ad' --date=format:'%Y-%m-%d %H:%M')"
CHASH="$(git -C "$V3" log -1 --format='%h')"
MOCK="$TMP/ui/ui/src/kernel/80-mock.js"
if [ -n "$OFFER" ]; then
  sed -e "s/\"sys\.fw\": \"[^\"]*\"/\"sys.fw\": \"$INST\"/" \
      -e "s/\"sys\.built\": \"[^\"]*\"/\"sys.built\": \"$CDATE\"/" \
      -e "s/\"sys\.commit\": \"[^\"]*\"/\"sys.commit\": \"$CHASH\"/" \
      -e "s/r\.ver = \"[^\"]*\"; r\.size/r.ver = \"$OFFER\"; r.size/" \
      "$MOCK" > "$MOCK.new" && mv "$MOCK.new" "$MOCK"
fi

# Demo-only fix for a V3 layout bug (seen 2026-11-26, still in 3.0.2): .content
# is a scrolling flex column, and a card with overflow:hidden (Sistemski podatki
# -> Vzdrževanje) has min-height 0 there, so it shrinks to 2 px when the page is
# taller than the screen - the "Posodobi program" row disappears. Cards must
# keep their height and let .content scroll. Does nothing once V3 has it.
SHELL="$TMP/ui/ui/src/styles/shell.css"
grep -q '\.content *> *\* *{ *flex-shrink: *0' "$SHELL" || \
  printf '\n/* website demo: cards keep their height in the scrolling column */\n.content>*{flex-shrink:0}\n' >> "$SHELL"

# Extra languages: English as the base, our translation on top.
for L in hr it de; do
  "$PY" - "$TMP/ui/ui/src/lang/en.json" "$HERE/tools/lang/$L.json" "$TMP/ui/ui/src/lang/$L.json" <<'EOF'
import json, sys
base = json.load(open(sys.argv[1], encoding="utf-8"))
tr = json.load(open(sys.argv[2], encoding="utf-8"))
missing = [k for k in base if k not in tr and not k.startswith(("pw.", "mem.", "lg.", "fa.", "tm.", "ph."))]
if missing:
    print("  %s: %d strings still in English: %s" % (sys.argv[2][-7:-5], len(missing), ", ".join(missing[:8])))
out = {k: tr.get(k, v) for k, v in base.items()}
json.dump(out, open(sys.argv[3], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
EOF
done

for L in $LANGS; do
  ( cd "$TMP/ui" && "$PY" tools/build_ui.py --with-mock --no-split-dev \
      --device-chrome on --no-headers --max-bytes 400000 --lang "$L" \
      --emit-html "$TMP/demo-$L.html" ) | grep -E "main|error|missing" || true
  "$PY" - "$TMP/demo-$L.html" "$HERE/tools/demo-extras.js" "$HERE/app/demo-$L.html" "$L" <<'EOF'
import sys
html = open(sys.argv[1], encoding="utf-8").read()
js = open(sys.argv[2], encoding="utf-8").read()
i = html.rfind("</body>")
if i < 0: sys.exit("no </body> in " + sys.argv[1])
html = html[:i] + "<script>\n" + js + "\n</script>\n" + html[i:]
html = html.replace('<html lang="en"', '<html lang="%s"' % sys.argv[4], 1)
# Visitors on http:// go to https:// (GitHub Pages' "Enforce HTTPS" is off so
# that /fw/ stays plain http for the feeders). Must be the first <script> in
# <head>, right after <meta charset>, on every HTML page of the site.
import re
REDIR = '<script>if (location.protocol === "http:") location.replace("https:" + location.href.slice(5));</script>'
if REDIR not in html:
    m = re.search(r'<meta charset[^>]*>\n?', html, re.I) or re.search(r'<head[^>]*>\n?', html, re.I)
    if not m: sys.exit("no <head> in " + sys.argv[1])
    html = html[:m.end()] + ('' if html[m.end()-1] == '\n' else '\n') + REDIR + '\n' + html[m.end():]
open(sys.argv[3], "w", encoding="utf-8", newline="\n").write(html)
EOF
done

printf '%s\n' "$REV" > "$HERE/app/SOURCE.txt"
echo "app/demo-{$(echo $LANGS | tr ' ' ',')}.html <- V3 $REV"
