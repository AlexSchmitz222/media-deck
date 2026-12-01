#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Builds the extension:
#   tools/build.sh          compile settings schema and translations in place (for a symlinked install)
#   tools/build.sh pack     additionally create build/<uuid>.shell-extension.zip (install with gnome-extensions install)
set -euo pipefail

REPO=$(cd "$(dirname "$0")/.." && pwd)
EXT="$REPO/extension"
UUID=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['uuid'])" "$EXT/metadata.json")
SCHEMA=$(cd "$EXT/schemas" && ls ./*.gschema.xml | head -1)

glib-compile-schemas --strict "$EXT/schemas"
node "$REPO/tools/i18n.mjs" compile

if [ "${1:-}" = "pack" ]; then
    mkdir -p "$REPO/build"
    # GNOME 45+ compiles schemas itself; the package must not contain gschemas.compiled
    gnome-extensions pack "$EXT" --force --out-dir="$REPO/build" \
        --schema="schemas/${SCHEMA#./}" --extra-source=core --extra-source=gnome --extra-source=locale
    echo "build/$UUID.shell-extension.zip"
fi
