#!/bin/bash
# The real click on "Update now", with a copy that has its own identity (io.backant.brotion.test), its own home and a local feed.
#   ./mac-update-test.sh PATH/TO/Brotion.app "Developer ID Application: NAME (TEAM)" https://YOUR.SERVER
# It repeats a real fault: an update waits, the app looks for updates again, and 0.6 s later comes the click.
set -euo pipefail
SRC=${1:?app} ID=${2:?identity} SERVER=${3:?server}; D=$(getconf DARWIN_USER_TEMP_DIR)brotion-uptest; W=$D/run; T=io.backant.brotion.test; PORT=8791; URL="http://127.0.0.1:$PORT/"; FEED=$(printf "%$((${#SERVER} + 9 - ${#URL}))s" | tr " " x)
clean() { kill ${WEB:-} 2>/dev/null || true; pkill -9 -f "$W/Brotion.app" 2>/dev/null || true; launchctl remove $T.ShipIt 2>/dev/null || true; /System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -u "$W/Brotion.app" 2>/dev/null || true; }
trap clean EXIT
rm -rf "$W" "$HOME/Library/Caches/$T.ShipIt"; mkdir -p "$W/home/Library/Caches" "$W/home/Library/Logs" "$W/home/Library/Application Support" "$W/feed/$FEED"
ditto "$SRC" "$W/Brotion.app"; A=$W/Brotion.app; P=$A/Contents/Info.plist; pb() { /usr/libexec/PlistBuddy -c "$1" "$2"; }

# 1. The copy: own identity, no brotion:// links, local feed, and each start (also one by the installer) uses the own home
pb "Set CFBundleIdentifier $T" $P; pb "Delete CFBundleURLTypes" $P 2>/dev/null || true
python3 - "$A" "$URL$FEED" "$SERVER/download" <<'E'
import sys, json, struct, hashlib, plistlib
app, feed, own = sys.argv[1:]; p = app + '/Contents/Resources/app.asar'; b = bytearray(open(p, 'rb').read())
n = struct.unpack('<I', b[12:16])[0]; size = struct.unpack('<I', b[4:8])[0]; base = 8 + size; head = json.loads(b[16:16 + n])
pairs = [(own.encode(), feed.encode()), (b'setAsDefaultProtocolClient', b'isDefaultProtocolClient   ')]
assert all(len(x) == len(y) for x, y in pairs); seen = [0, 0]
def walk(d):
    for f in d.get('files', {}).values():
        if 'files' in f: walk(f)
        elif 'offset' in f and not f.get('unpacked'):
            o, s = base + int(f['offset']), f['size']; t = bytes(b[o:o + s]); u = t
            if b'autoInstallOnAppQuit' not in t: continue
            for i, (x, y) in enumerate(pairs): seen[i] += u.count(x); u = u.replace(x, y)
            if u != t:
                b[o:o + s] = u; k = f['integrity']; z = k['blockSize']; k['hash'] = hashlib.sha256(u).hexdigest(); k['blocks'] = [hashlib.sha256(u[i:i + z]).hexdigest() for i in range(0, max(len(u), 1), z)]
walk(head); assert all(seen), seen
h = json.dumps(head, separators=(',', ':'), ensure_ascii=False).encode(); assert len(h) == n, (len(h), n)
b[16:16 + n] = h; open(p, 'wb').write(b)
q = app + '/Contents/Info.plist'; i = plistlib.load(open(q, 'rb')); i['ElectronAsarIntegrity']['Resources/app.asar']['hash'] = hashlib.sha256(h).hexdigest(); plistlib.dump(i, open(q, 'wb')); print('changed in the copy', seen)
E
mv $A/Contents/MacOS/Brotion $A/Contents/MacOS/Brotion-real
cat > $W/w.c <<E
#include <stdlib.h>
#include <unistd.h>
int main(void) { setenv("HOME", "$W/home", 1); setenv("CFFIXED_USER_HOME", "$W/home", 1); char *a[] = {"$A/Contents/MacOS/Brotion-real", "--remote-debugging-port=9337", "--user-data-dir=$W/ud", "--use-mock-keychain", 0}; return execv(a[0], a); }
E
cc -o $A/Contents/MacOS/Brotion $W/w.c
cat > $W/e.plist <<'P'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>com.apple.security.cs.allow-jit</key><true/></dict></plist>
P
codesign -f -o runtime --timestamp=none -i $T --entitlements $W/e.plist -s "$ID" $A/Contents/MacOS/Brotion-real 2>/dev/null; codesign -f -o runtime --timestamp=none -s "$ID" $A 2>/dev/null; codesign --verify --strict $A

# 2. The "next version": a very small app that only writes a file, and 200 MB of filling, so that it is as slow as the real one
N=$W/next/Brotion.app; mkdir -p $N/Contents/MacOS $N/Contents/Resources $N/Contents/Frameworks; for f in Squirrel Mantle ReactiveObjC; do ditto $A/Contents/Frameworks/$f.framework $N/Contents/Frameworks/$f.framework; done
printf '#include <stdio.h>\nint main(void) { FILE *f = fopen("%s/new-version-started", "w"); fputs("yes", f); fclose(f); return 0; }\n' "$W" > $W/n.c; cc -o $N/Contents/MacOS/Brotion $W/n.c
head -c 200000000 /dev/urandom > $N/Contents/Resources/fill
printf '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict><key>CFBundleIdentifier</key><string>%s</string><key>CFBundleExecutable</key><string>Brotion</string><key>CFBundleName</key><string>Brotion</string><key>CFBundlePackageType</key><string>APPL</string><key>LSUIElement</key><true/><key>CFBundleShortVersionString</key><string>0.27.599</string><key>CFBundleVersion</key><string>0.27.599</string></dict></plist>\n' $T > $N/Contents/Info.plist
codesign -f -o runtime --timestamp=none -s "$ID" $N 2>/dev/null; codesign --verify --strict $N
Z=Brotion-0.27.599-arm64.zip; ditto -c -k --sequesterRsrc --keepParent $N $W/feed/$FEED/$Z; SUM=$(openssl dgst -sha512 -binary $W/feed/$FEED/$Z | base64 | tr -d '\n')
printf 'version: 0.27.599\nfiles:\n  - url: %s\n    sha512: %s\n    size: %s\npath: %s\nsha512: %s\nreleaseDate: "2026-12-31T00:00:00.000Z"\n' $Z $SUM $(stat -f %z $W/feed/$FEED/$Z) $Z $SUM > $W/feed/$FEED/latest-mac.yml
(cd $W/feed && exec python3 -m http.server $PORT --bind 127.0.0.1 > $W/web.log 2>&1) & WEB=$!

# 3. Start, wait for the update, look again, click
$A/Contents/MacOS/Brotion > $W/app.log 2>&1 &
W=$W T=$T node --input-type=module <<'J'
import fs from 'node:fs';
const { W, T } = process.env, wait = ms => new Promise(r => setTimeout(r, ms)), dirs = [`${W}/home/Library/Caches/${T}.ShipIt`, `${process.env.HOME}/Library/Caches/${T}.ShipIt`];
const staged = () => dirs.flatMap(d => { try { return fs.readdirSync(d).filter(x => x.startsWith('update.') && fs.existsSync(`${d}/${x}/Brotion.app/Contents/Info.plist`)); } catch { return []; } }).join();
let ws, id = 0; const P = {};
const ev = e => new Promise(r => { P[++id] = r; ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: e, awaitPromise: true, returnByValue: true } })); setTimeout(() => r({}), 5000); }).then(d => d.result?.result?.value);
const end = Date.now() + 60000;
while (Date.now() < end) {
  try { for (const t of await (await fetch('http://127.0.0.1:9337/json/list')).json()) { if (!t.webSocketDebuggerUrl || !t.url.startsWith('assets:')) continue; ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, x) => { ws.onopen = r; ws.onerror = x; }); ws.onmessage = m => { const d = JSON.parse(m.data); P[d.id]?.(d); }; if (await ev('typeof window.__apis?.updater?.ready') === 'function') break; ws.close(); ws = undefined; } } catch { /* not up yet */ }
  if (ws) break; await wait(500);
}
if (!ws) { console.log('no window of the app'); process.exit(1); }
while (Date.now() < end && !(await ev('window.__apis.updater.ready()') && staged())) await wait(500);
await wait(4000); const one = staged(); console.log('update waits:', await ev('window.__apis.updater.ready()'), one);
ev('window.__apis.updater.checkForUpdates()'); await wait(600); console.log('0.6 s after the second look the waiting copy is', staged() === one ? 'still there' : 'GONE'); ev('window.__apis.updater.quitAndInstall()');
const stop = Date.now() + 70000; const log = () => dirs.map(d => { try { return fs.readFileSync(`${d}/ShipIt_stderr.log`, 'utf8'); } catch { return ''; } }).join('');
while (Date.now() < stop && !fs.existsSync(`${W}/new-version-started`) && !/Too many attempts/.test(log())) await wait(500);
for (const l of log().split('\n').filter(l => /Failed|Too many|completed|Still Running/.test(l))) console.log('installer:', l.slice(24, 150));
const ok = fs.existsSync(`${W}/new-version-started`); console.log(ok ? 'OK: the new version is installed and started' : 'BAD: the old version is still there'); process.exit(ok ? 0 : 1);
J
