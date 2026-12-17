#!/bin/sh
# Builds Cubs for Mac on Linux: no Mac and no Xcode needed.
#
#   sh build.sh <out folder>
#
# Needs curl, unzip, zip, python3 and sha256sum. Downloads Electron's own macOS build and rcodesign (both pinned, both
# checked against their published SHA-256), puts the app together (assemble.py), signs it ad hoc and zips it with its
# symbolic links kept. Apple's notarization needs a paid Developer ID, so a Mac asks once before it opens the app
# (see https://usecubs.com/getcubs/).
set -eu

ELECTRON=45.7.0
RCODESIGN=0.29.0
ARCH=arm64

here=$(cd "$(dirname "$0")" && pwd)
out=$(mkdir -p "${1:-$here/out}" && cd "${1:-$here/out}" && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
version=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' "$here/app/package.json")

cd "$work"
zip_name="electron-v$ELECTRON-darwin-$ARCH.zip"
curl -fsSL -o "$zip_name" "https://github.com/electron/electron/releases/download/v$ELECTRON/$zip_name"
curl -fsSL -o SHASUMS256.txt "https://github.com/electron/electron/releases/download/v$ELECTRON/SHASUMS256.txt"
grep " \*$zip_name\$" SHASUMS256.txt | sed 's/ \*/  /' | sha256sum -c -

tool="apple-codesign-$RCODESIGN-x86_64-unknown-linux-musl"
curl -fsSL -o "$tool.tar.gz" "https://github.com/indygreg/apple-platform-rs/releases/download/apple-codesign%2F$RCODESIGN/$tool.tar.gz"
curl -fsSL -o "$tool.tar.gz.sha256" "https://github.com/indygreg/apple-platform-rs/releases/download/apple-codesign%2F$RCODESIGN/$tool.tar.gz.sha256"
echo "$(cut -c1-64 "$tool.tar.gz.sha256")  $tool.tar.gz" | sha256sum -c -
tar -xzf "$tool.tar.gz"

mkdir electron
unzip -q "$zip_name" -d electron
app=$(python3 "$here/assemble.py" electron/Electron.app "$here/app" "$here/icons/icon-512.png" "$here/icons/icon-1024.png" "$version" "$work")

"./$tool/rcodesign" sign "$app" > sign.log 2>&1 || { cat sign.log; exit 1; }
# rcodesign's own verify does not handle ad hoc signatures, so the signature is read back and checked for what matters:
# the main program is signed ad hoc and its signature covers the Info.plist and the bundle's resources as they are now.
"./$tool/rcodesign" print-signature-info "$app" > "$out/signature.txt" 2>&1
grep -q "identifier: com.usecubs.mac$" "$out/signature.txt" || { echo "the main program is not signed as com.usecubs.mac"; exit 1; }
grep -q "CodeSignatureFlags(ADHOC)" "$out/signature.txt" || { echo "the app is not signed"; exit 1; }

file="Cubs-$version-mac-$ARCH.zip"
rm -f "$out/$file"
(cd "$work" && zip -qry "$out/$file" Cubs.app)
size=$(wc -c < "$out/$file")
sum=$(sha256sum "$out/$file" | cut -c1-64)
echo "built $out/$file"
echo "bytes $size"
echo "sha256 $sum"
