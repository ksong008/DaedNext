#!/bin/sh
# Package data in /usr/share is replaceable. Preserve online updates from
# installations predating the writable /etc/daed overlay before unpacking.
set -eu
root=${IPKG_INSTROOT:-${DPKG_ROOT:-}}
old="$root/usr/share/daed"
dest="$root/etc/daed"
for name in geoip.dat geosite.dat; do
    src="$old/$name"
    # Never copy a file generation during activation or rollback.
    if [ -e "$old/.$name.update-journal.json" ]; then
        echo "Cannot migrate $name during a Geo update. Retry after recovery." >&2
        exit 1
    fi
    if [ ! -s "$src" ] || [ ! -s "$src.version" ] ||
       [ -L "$src" ] || [ -L "$src.version" ] ||
       [ -e "$dest/$name" ] || [ -L "$dest/$name" ]; then
        continue
    fi
    mkdir -p "$dest"
    tmp=$(mktemp -d "$dest/.geo-migrate.XXXXXX")
    trap 'rm -f "$tmp/data" "$tmp/version"; rmdir "$tmp"' EXIT
    cp -p "$src" "$tmp/data"
    cp -p "$src.version" "$tmp/version"
    if [ -e "$old/.$name.update-journal.json" ] ||
       ! cmp -s "$src" "$tmp/data" || ! cmp -s "$src.version" "$tmp/version"; then
        echo "Geo update in progress. Retry the upgrade." >&2
        exit 1
    fi
    if [ -e "$dest/$name" ] || [ -L "$dest/$name" ] ||
       [ -e "$dest/.$name.update-journal.json" ]; then
        echo "Geo destination changed. Retry the upgrade." >&2
        exit 1
    fi
    mv "$tmp/version" "$dest/$name.version"
    mv "$tmp/data" "$dest/$name"
    rmdir "$tmp"
    trap - EXIT
done
