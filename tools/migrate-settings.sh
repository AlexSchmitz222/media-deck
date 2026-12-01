#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# One-time import of settings from Mpris Label (mprisLabel@moon-0xff.github.com).
# Only keys that exist in both schemas are copied; values that equal Mpris Label's
# defaults are skipped, so Media Deck's own defaults stay in effect for them.
set -euo pipefail

REPO=$(cd "$(dirname "$0")/.." && pwd)
OLD_SCHEMA=org.gnome.shell.extensions.mpris-label
NEW_SCHEMA=org.gnome.shell.extensions.media-deck
OLD_DIR="$HOME/.local/share/gnome-shell/extensions/mprisLabel@moon-0xff.github.com/schemas"
NEW_DIR="$REPO/extension/schemas"

[ -f "$NEW_DIR/gschemas.compiled" ] || glib-compile-schemas "$NEW_DIR"
if [ ! -f "$OLD_DIR/gschemas.compiled" ]; then
    echo "Mpris Label schema not found in $OLD_DIR – nothing to migrate." >&2
    exit 1
fi

old() { gsettings --schemadir "$OLD_DIR" "$@"; }
new() { gsettings --schemadir "$NEW_DIR" "$@"; }

copied=0
for key in $(old list-keys "$OLD_SCHEMA"); do
    new range "$NEW_SCHEMA" "$key" >/dev/null 2>&1 || continue      # key unknown to Media Deck
    value=$(old get "$OLD_SCHEMA" "$key")
    # skip values the user never changed
    if [ "$(dconf read "/org/gnome/shell/extensions/mpris-label/$key")" = "" ]; then
        continue
    fi
    new set "$NEW_SCHEMA" "$key" "$value"
    echo "  $key = $value"
    copied=$((copied + 1))
done
echo "Copied $copied settings from Mpris Label to Media Deck."
