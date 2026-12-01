#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Development install: symlinks extension/ into the user's GNOME Shell extensions
# directory, so edits in the repository take effect after the next login.
set -euo pipefail

REPO=$(cd "$(dirname "$0")/.." && pwd)
EXT="$REPO/extension"
UUID=$(python3 -c "import json,sys; print(json.load(open(sys.argv[1]))['uuid'])" "$EXT/metadata.json")
TARGET="$HOME/.local/share/gnome-shell/extensions/$UUID"

"$REPO/tools/build.sh"

if [ -e "$TARGET" ] && [ ! -L "$TARGET" ]; then
    echo "$TARGET exists and is not a symlink – remove it first." >&2
    exit 1
fi
mkdir -p "$(dirname "$TARGET")"
ln -sfn "$EXT" "$TARGET"
echo "Linked $TARGET -> $EXT"
echo "Log out and back in (Wayland), then: gnome-extensions enable $UUID"
