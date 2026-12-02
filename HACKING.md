# Hacking on Media Deck

## Layout

| Path | What lives there | May import GNOME (`gi://`, `resource://`)? |
|---|---|---|
| `extension/core/` | Label text, metadata helpers, player selection, progress/time, click & scroll handling, volume math | **No** – plain JavaScript, tested with node |
| `extension/gnome/` | MPRIS over Gio D-Bus (`mpris.js`), panel button (`indicator.js`), pop-up card (`nowPlaying.js`), app icon & window activation (`app.js`), volume/OSD (`volume.js`) | Yes |
| `extension/extension.js` | Wires watcher and indicator together in `enable()` / `disable()` | Yes |
| `extension/prefs.js` | Preferences window (GTK/Adwaita) | Yes |

Rule of thumb: if a piece of code decides *what* to show or do, it belongs in `core/`.
If it talks to D-Bus, GSettings, St/Clutter or the window manager, it belongs in `gnome/`.
Platform services (timers, clocks) are injected into core classes, see `ClickResolver`.

## Workflow

```bash
tools/install.sh     # development: symlink extension/ into the extensions directory (see Releases)
npm test             # core tests
```

- **CSS changes** (`stylesheet.css`) apply after turning the extension off and on:
  `gnome-extensions disable media-deck@alexschmitz222.github.io && gnome-extensions enable media-deck@alexschmitz222.github.io`
- **JavaScript changes** need a new GNOME Shell: log out and back in, or test in a
  separate shell (`dbus-run-session gnome-shell --devkit --wayland`, package `mutter-dev-bin`).
- **Preferences** (`prefs.js`) are reloaded every time the window opens.

Logs: `journalctl --user -b -o cat | grep -iA5 "media deck\|media-deck"`

## Test shell and screenshots

`tools/devshell.sh` runs Media Deck in a nested, isolated GNOME Shell (own session bus,
`XDG_RUNTIME_DIR`, dconf and data under `~/.cache/media-deck-devshell`; only the PipeWire and
PulseAudio sockets are shared). It starts `tools/fake-player.js`, an MPRIS player without audio
– as "Spotify" it counts as playing on another device. Needs `mutter-dev-bin`.

```bash
MEDIA_DECK_DEBUG=open tools/devshell.sh            # pop-up opens after ~7 s
FAKE_PLAYER=Rhythmbox MEDIA_DECK_DEBUG=open tools/devshell.sh   # local playback layout
source ~/.cache/media-deck-devshell/env && gjs -m tools/screenshot.js /tmp/card.png
tools/devshell.sh --reset                          # delete the test state
```

Stop it by closing its window. When scripting, only match the test processes
(`pkill -f '^gnome-shell --devkit'`), never plain `gnome-shell`.
`MEDIA_DECK_DEBUG=open` is the only development hook in the extension (`extension.js`).

## Other sources (e.g. Home Bar)

Decided 2026-12-01: **MPRIS stays the only interface.** Other sources do not plug into
Media Deck directly; they appear as MPRIS players on the session bus. Home Bar will export
its Music Assistant players itself, from the shell process. No direct JavaScript coupling
between extensions (load order, joint updates). This way GNOME's own media controls, the lock
screen and media keys see these players as well.

What MPRIS lacks is added as an optional extra interface on the same object path
(`/org/mpris/MediaPlayer2`). Home Bar provides it since its v8; Media Deck reads it since 0.3.0:

| Interface `io.github.alexschmitz222.MediaDeck1` | Type | Meaning |
|---|---|---|
| `DeviceName` | `s` | Where it plays, e.g. "Wohnzimmer" – shown instead of "another device" |
| `Remote` | `b` | `true`: does not play on this computer; skips the audio-based guess |

`gnome/mpris.js` reads it with an optional proxy (missing interface = empty values);
`declaredOutput()` in `core/output.js` lets a declared `Remote` win over the audio-based guess,
and the card shows `DeviceName` ("Wiedergabe auf: Wohnzimmer"). `Raise` on such a player opens
the source's own UI (Home Bar: its menu); `Volume` is the device volume for the slider.
Test it with `FAKE_PLAYER=Wohnzimmer FAKE_DEVICE=Wohnzimmer tools/devshell.sh`.

## Releases

1. Raise `version-name` in `extension/metadata.json` and add a `CHANGELOG.md` entry.
2. `tools/build.sh release` writes `releases/<uuid>-v<version>.shell-extension.zip`
   (it refuses to overwrite an existing release).
3. Install it instead of the development symlink and commit the ZIP:

```bash
rm ~/.local/share/gnome-shell/extensions/media-deck@alexschmitz222.github.io   # only if it is the dev symlink
gnome-extensions install --force releases/media-deck@alexschmitz222.github.io-v<version>.shell-extension.zip
```

Remove the symlink with `rm` first – never let `install --force` work through it, it
would delete `extension/` in the repository. Then log out and back in (Wayland).

## Translations

User-visible text is wrapped in `_('…')`, imported from `core/i18n.js` in the shell part and
the preferences alike. `gnome/language.js` installs the translator for the `language` setting:
`''` uses GNOME's gettext (system language), any other code reads the extension's own
`locale/<code>/LC_MESSAGES/media-deck.mo` with `parseMo` – the language of the shell process
itself must not be changed. Same approach as Framework Port Advisor. Test it with
`MEDIA_DECK_LANGUAGE=de tools/devshell.sh`.

```bash
node tools/i18n.mjs extract   # after changing texts: update po/media-deck.pot and merge into po/*.po
node tools/i18n.mjs compile   # po/*.po -> extension/locale/ (also done by tools/build.sh)
```

The tool needs no GNU gettext; the files are standard PO/MO. `npm test` fails when the
template is out of date or a translation is incomplete. `extension/locale/` is generated
and not committed.

## Rules

- Everything connected or scheduled in `enable()` is disconnected / removed in `disable()`
  (`connectObject` / `disconnectObject`, `GLib.Source.remove`, `Gio.Cancellable`).
- No `gschemas.compiled` in the repository or package; `tools/build.sh` compiles it locally.
- No `Extension.lookupByUUID()`; pass the extension object where it is needed.
