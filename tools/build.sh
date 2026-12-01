#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Builds the extension:
#   tools/build.sh           compile settings schema and translations in place (for a symlinked install)
#   tools/build.sh pack      additionally create build/<uuid>.shell-extension.zip (install with gnome-extensions install)
#   tools/build.sh release   pack and copy the zip to releases/<uuid>-v<version-name>.shell-extension.zip;
#                            refuses to overwrite an existing release – bump version-name in metadata.json first
set -euo pipefail

REPO=$(cd "$(dirname "$0")/.." && pwd)
EXT="$REPO/extension"
meta() { python3 -c "import json,sys; print(json.load(open(sys.argv[1]))[sys.argv[2]])" "$EXT/metadata.json" "$1"; }
UUID=$(meta uuid)
VERSION=$(meta version-name)
SCHEMA=$(cd "$EXT/schemas" && ls ./*.gschema.xml | head -1)
ZIP="$REPO/build/$UUID.shell-extension.zip"
RELEASE="$REPO/releases/$UUID-v$VERSION.shell-extension.zip"

if [ "${1:-}" = "release" ] && [ -e "$RELEASE" ]; then
    echo "releases/$(basename "$RELEASE") already exists – bump version-name in extension/metadata.json." >&2
    exit 1
fi

glib-compile-schemas --strict "$EXT/schemas"
node "$REPO/tools/i18n.mjs" compile

case "${1:-}" in
pack|release)
    mkdir -p "$REPO/build"
    # GNOME 45+ compiles schemas itself; the package must not contain gschemas.compiled
    gnome-extensions pack "$EXT" --force --out-dir="$REPO/build" \
        --schema="schemas/${SCHEMA#./}" --extra-source=core --extra-source=gnome --extra-source=locale --extra-source=icons
    echo "build/$(basename "$ZIP")"
    if [ "$1" = "release" ]; then
        mkdir -p "$REPO/releases"
        cp "$ZIP" "$RELEASE"
        echo "releases/$(basename "$RELEASE")"
    fi
    ;;
"") ;;
*)
    echo "usage: tools/build.sh [pack|release]" >&2
    exit 1
    ;;
esac
