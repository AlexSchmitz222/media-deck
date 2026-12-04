#!/usr/bin/env bash
# SPDX-License-Identifier: GPL-3.0-or-later
#
# Runs Media Deck in a nested, isolated GNOME Shell with a fake MPRIS player.
#
# Own session bus, XDG_RUNTIME_DIR, settings (dconf) and data folder under
# ~/.cache/media-deck-devshell – the real session and its extension list stay untouched.
# Only the PipeWire/PulseAudio sockets are shared (picture transport, volume/output info).
#
#   tools/devshell.sh                         shell with a fake "Spotify" (playing elsewhere)
#   FAKE_PLAYER=Rhythmbox tools/devshell.sh   fake player that is not in the remote list
#   FAKE_PLAYER=Wohnzimmer FAKE_DEVICE=Wohnzimmer tools/devshell.sh   like a Home Bar player
#   MEDIA_DECK_DEBUG=open tools/devshell.sh   open the pop-up after loading (for screenshots)
#   MEDIA_DECK_DEBUG=keys tools/devshell.sh   also press volume up 3× (see fake-media-keys.log)
#   MEDIA_DECK_LANGUAGE=de tools/devshell.sh  extension language setting (default: system language)
#   source ~/.cache/media-deck-devshell/env   run gsettings / gjs tools/screenshot.js against it
#   tools/devshell.sh --reset                 delete the test state
#
# Needs /usr/libexec/mutter-devkit (Debian/Ubuntu: mutter-dev-bin) to show a window.
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATE="${MEDIA_DECK_DEVSHELL:-$HOME/.cache/media-deck-devshell}"
UUID="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["uuid"])' "$DIR/extension/metadata.json")"

if [[ "${1:-}" == "--reset" ]]; then
    rm -rf "$STATE"
    echo "Test state deleted: $STATE"
    exit 0
fi

if [[ "${1:-}" != "--inner" ]]; then
    [[ -x /usr/libexec/mutter-devkit ]] ||
        echo "Note: mutter-devkit missing (package mutter-dev-bin) – the shell runs invisibly." >&2

    REAL_RUNTIME="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
    if [[ -n "${WAYLAND_DISPLAY:-}" && "$WAYLAND_DISPLAY" != /* ]]; then
        export WAYLAND_DISPLAY="$REAL_RUNTIME/$WAYLAND_DISPLAY"
    fi

    # Started from a snap (e.g. VS Code)? Its schema and module paths break the system shell.
    unset GSETTINGS_SCHEMA_DIR GIO_MODULE_DIR GTK_PATH GTK_EXE_PREFIX GTK_IM_MODULE_FILE \
        GDK_PIXBUF_MODULE_FILE GDK_PIXBUF_MODULEDIR LOCPATH GIO_LAUNCHED_DESKTOP_FILE \
        GIO_LAUNCHED_DESKTOP_FILE_PID
    while IFS='=' read -r name _; do unset "$name"; done < <(env | grep -E '^SNAP')
    export XDG_DATA_DIRS=/usr/local/share:/usr/share

    # IMPORTANT: set before dbus-run-session, so services started over D-Bus
    # (dconf-service) only see the test state as well.
    mkdir -p "$STATE"/{config,data,cache,runtime/pulse}
    chmod 700 "$STATE" "$STATE/runtime"
    export XDG_CONFIG_HOME="$STATE/config"
    export XDG_DATA_HOME="$STATE/data"
    export XDG_CACHE_HOME="$STATE/cache"
    export XDG_RUNTIME_DIR="$STATE/runtime"
    # mutter-devkit sends the picture over PipeWire; Gvc needs the PulseAudio socket
    for sock in pipewire-0 pipewire-0-manager; do
        [[ -S "$REAL_RUNTIME/$sock" ]] && ln -sfn "$REAL_RUNTIME/$sock" "$XDG_RUNTIME_DIR/$sock"
    done
    [[ -S "$REAL_RUNTIME/pulse/native" ]] && ln -sfn "$REAL_RUNTIME/pulse/native" "$XDG_RUNTIME_DIR/pulse/native"
    export GSETTINGS_BACKEND=dconf
    unset DBUS_SESSION_BUS_ADDRESS

    "$DIR/tools/build.sh"
    echo "Log: $STATE/shell.log"
    exec dbus-run-session -- "$0" --inner
fi

# ---- inside the own session bus

# safety net: never write to the real session
case "$XDG_CONFIG_HOME:$XDG_RUNTIME_DIR" in
    "$STATE/config:$STATE/runtime") ;;
    *) echo "Abort: test environment is not isolated" >&2; exit 1 ;;
esac

cat >"$STATE/env" <<EOF
unset GSETTINGS_SCHEMA_DIR GIO_MODULE_DIR
export DBUS_SESSION_BUS_ADDRESS='$DBUS_SESSION_BUS_ADDRESS'
export XDG_CONFIG_HOME='$XDG_CONFIG_HOME' XDG_DATA_HOME='$XDG_DATA_HOME'
export XDG_CACHE_HOME='$XDG_CACHE_HOME' XDG_RUNTIME_DIR='$XDG_RUNTIME_DIR'
export XDG_DATA_DIRS='$XDG_DATA_DIRS' GSETTINGS_BACKEND=dconf
EOF

mkdir -p "$XDG_DATA_HOME/gnome-shell/extensions"
ln -sfn "$DIR/extension" "$XDG_DATA_HOME/gnome-shell/extensions/$UUID"

gsettings set org.gnome.shell enabled-extensions "['$UUID']"
gsettings set org.gnome.shell disable-user-extensions false
gsettings set org.gnome.shell welcome-dialog-last-shown-version '999'
gsettings --schemadir "$DIR/extension/schemas" set org.gnome.shell.extensions.media-deck language "${MEDIA_DECK_LANGUAGE:-}"

gjs -m "$DIR/tools/fake-player.js" "${FAKE_PLAYER:-Spotify}" >"$STATE/fake-player.log" 2>&1 &
gjs -m "$DIR/tools/fake-media-keys.js" >"$STATE/fake-media-keys.log" 2>&1 &

exec gnome-shell --devkit >"$STATE/shell.log" 2>&1
