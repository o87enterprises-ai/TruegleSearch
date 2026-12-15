#!/usr/bin/env bash
# Build the Samsung and LG TV apps with no CI, $0. Output: apps/tv/dist/
#   truegle-lg.ipk              (LG webOS; unsigned, which is what LG expects: LG signs on store submission,
#                                and TVs in Developer Mode install it directly)
#   truegle-samsung-unsigned.wgt (Samsung Tizen; a zip that MUST be signed with a free Samsung certificate
#                                before a TV will install it, see README.md)
# Needs: Node 22, python3. The LG packager (@webos-tools/cli, Apache-2.0) is fetched to a temp folder.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT="$HERE/dist"; WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
rm -rf "$OUT"; mkdir -p "$OUT"

echo "==> LG webOS"
mkdir -p "$WORK/lg"
cp "$HERE/ui/index.html" "$HERE/ui/icon.png" "$HERE/lg/"* "$WORK/lg/"
npm install --prefix "$WORK/cli" @webos-tools/cli --no-audit --no-fund --silent
"$WORK/cli/node_modules/.bin/ares-package" "$WORK/lg" --outdir "$OUT" >/dev/null
mv "$OUT"/info.truegle.tv_*.ipk "$OUT/truegle-lg.ipk"

echo "==> Samsung Tizen (unsigned)"
mkdir -p "$WORK/sam"
cp "$HERE/ui/index.html" "$HERE/ui/icon.png" "$WORK/sam/"
cp "$HERE/samsung/config.xml" "$WORK/sam/"
cp "$HERE/samsung/icon.png" "$WORK/sam/icon.png"   # the 117x117 launcher icon replaces the launch-page icon
python3 - "$WORK/sam" "$OUT/truegle-samsung-unsigned.wgt" <<'PY'
import sys, zipfile, os
src, dst = sys.argv[1:3]
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as z:
    for f in sorted(os.listdir(src)):
        z.write(os.path.join(src, f), f)
PY

echo "==> checks"
python3 - "$OUT" <<'PY'
import sys, zipfile, tarfile, json, io
out = sys.argv[1]
# LG .ipk is an ar archive holding control.tar.gz + data.tar.gz; look inside data for the app files
import subprocess
names = subprocess.run(['ar', 't', out + '/truegle-lg.ipk'], capture_output=True, text=True).stdout.split()
assert 'data.tar.gz' in names, names
data = subprocess.run(['ar', 'p', out + '/truegle-lg.ipk', 'data.tar.gz'], capture_output=True).stdout
files = tarfile.open(fileobj=io.BytesIO(data), mode='r:gz').getnames()
assert any(f.endswith('appinfo.json') for f in files) and any(f.endswith('index.html') for f in files), files
z = zipfile.ZipFile(out + '/truegle-samsung-unsigned.wgt')
assert {'config.xml', 'index.html', 'icon.png'} <= set(z.namelist()), z.namelist()
print('OK: LG ipk has appinfo.json + index.html; Samsung wgt has config.xml + index.html + icon.png')
PY
ls -la "$OUT"
