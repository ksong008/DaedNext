#!/bin/sh
set -eu
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
hook="$(dirname "$0")/../package_before_install.sh"
old="$root/usr/share/daed"
new="$root/etc/daed"
mkdir -p "$old"
echo managed >"$old/geoip.dat"
echo bundled >"$old/geosite.dat"
echo tag >"$old/geoip.dat.version"
DPKG_ROOT="$root" sh "$hook"
test "$(cat "$new/geoip.dat")" = managed
test "$(cat "$new/geoip.dat.version")" = tag
test ! -e "$new/geosite.dat"
echo newer >"$new/geoip.dat"
echo newtag >"$new/geoip.dat.version"
IPKG_INSTROOT="$root" sh "$hook"
test "$(cat "$new/geoip.dat")" = newer
test "$(cat "$new/geoip.dat.version")" = newtag
echo tag >"$old/geosite.dat.version"
touch "$old/.geosite.dat.update-journal.json"
if DPKG_ROOT="$root" sh "$hook" 2>/dev/null; then exit 1; fi
test ! -e "$new/geosite.dat"
rm "$old/geosite.dat.version"
if DPKG_ROOT="$root" sh "$hook" 2>/dev/null; then exit 1; fi
rm "$old/.geosite.dat.update-journal.json"
echo tag >"$old/geosite.dat.version"
touch "$new/.geosite.dat.update-journal.json"
if DPKG_ROOT="$root" sh "$hook" 2>/dev/null; then exit 1; fi
test ! -e "$new/geosite.dat"
echo 'Legacy online update migration passed'
