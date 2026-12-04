# Hacking on Media Deck

## Layout

| Path | What lives there | May import GNOME (`gi://`, `resource://`)? |
|---|---|---|
| `extension/core/` | Label text, metadata helpers, player selection, progress/time, click & scroll handling, volume math | **No** – plain JavaScript, tested with node |
| `extension/gnome/` | MPRIS over Gio D-Bus (`mpris.js`), panel button (`indicator.js`), pop-up card (`nowPlaying.js`), app icon & window activation (`app.js`), volume/OSD (`volume.js`), volume keys (`volumeKeys.js`), actions for other extensions (`actions.js`) | Yes |
| `extension/extension.js` | Wires watcher and indicator together in `enable()` / `disable()` | Yes |
| `extension/prefs.js` | Entry point of the preferences window | Yes |
| `extension/gnome/prefsUi.js` | Content of the preferences window (`buildPreferences(window, settings, ext)`), smoke-tested by `tests/gnome/prefs_smoke.js` | Yes |

Rule of thumb: if a piece of code decides *what* to show or do, it belongs in `core/`.
If it talks to D-Bus, GSettings, St/Clutter or the window manager, it belongs in `gnome/`.
Platform services (timers, clocks) are injected into core classes, see `ClickResolver`.

## Workflow

```bash
tools/build.sh       # compile schema and translations for a symlinked dev install (see README)
tools/build.sh test  # all tests: node, lint, conventions, translations, gjs smoke test
```

- **CSS changes** (`stylesheet.css`) apply after turning the extension off and on:
  `gnome-extensions disable media-deck@alexschmitz222.github.io && gnome-extensions enable media-deck@alexschmitz222.github.io`
- **JavaScript changes** need a new GNOME Shell: log out and back in, or test in a
  separate shell (`dbus-run-session gnome-shell --devkit --wayland`, package `mutter-dev-bin`).
- **Preferences** (`gnome/prefsUi.js`) are reloaded every time the window opens.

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
`MEDIA_DECK_DEBUG=open` and `MEDIA_DECK_DEBUG=keys` are the only development hooks in the
extension (`extension.js`). `keys` also presses volume up three times through a virtual
keyboard; `tools/fake-media-keys.js` stands in for gnome-settings-daemon and logs every volume
key that reaches it to `~/.cache/media-deck-devshell/fake-media-keys.log`.

## Volume keys

gnome-settings-daemon grabs the volume keys through GNOME Shell's D-Bus service
(`GrabAccelerators`); the shell forwards each press in `Main.shellDBusService._emitAcceleratorActivated()`.
`gnome/volumeKeys.js` wraps that method (and restores it on disable): it reads the key from
`Clutter.get_current_event()` and asks the indicator, which uses `volumeKeyPlayer()` from
`core/output.js`. A taken key changes the player's MPRIS volume (step from GNOME's
`volume-step`, Shift 1 %) and never reaches the daemon. Other keys, local players and
`volume-keys-remote = false` pass through unchanged. This is a private shell method; if it
disappears, Media Deck logs a warning and the keys stay with this computer.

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

## Actions for other extensions

`core/actions.js` lists the actions; `gnome/actions.js` (a generic provider, the same file in
all of the author's extensions) offers the D-Bus interface `io.github.alexschmitz222.Actions1` under the
bus name `io.github.alexschmitz222.Actions.MediaDeck` on the object path
`/io/github/alexschmitz222/Actions/MediaDeck` (contract: Quick Actions, HACKING.md
"Actions1"). All extensions share GNOME Shell's bus connection, so every provider needs its
own path. If the export fails, Media Deck runs on without it.

- `volume` (kind `adjust`): `Adjust('volume', delta)` changes the volume of a player that
  plays on another device – the same player and setting (`volume-keys-remote`) as the volume
  keys – and returns false otherwise, so the caller changes this computer's volume.
  `Adjust('volume', 0)` only asks.
- `play-pause`, `next`, `previous`, `open-popup` (kind `activate`): act on the player in the
  panel (also one that plays on another device); false when there is none or it cannot skip.

Which player the volume keys and `volume` control (`volumeKeyPlayer()` in `core/output.js`):
the player in the panel when it plays elsewhere; otherwise another player playing elsewhere,
but only while nothing plays on this computer.

Try it in the test shell:

```bash
source ~/.cache/media-deck-devshell/env
gdbus call --session -d io.github.alexschmitz222.Actions.MediaDeck -o /io/github/alexschmitz222/Actions/MediaDeck \
    -m io.github.alexschmitz222.Actions1.Adjust volume 0.1
gdbus call --session -d io.github.alexschmitz222.Actions.MediaDeck -o /io/github/alexschmitz222/Actions/MediaDeck \
    -m io.github.alexschmitz222.Actions1.Activate play-pause
```

## Releases

1. Raise `version-name` in `extension/metadata.json` (SemVer) and add a
   `## [<version>] - <date>` section plus its link to `CHANGELOG.md`.
2. `tools/build.sh release` runs all tests and writes
   `releases/<uuid>-v<version>.shell-extension.zip` (it never overwrites an existing release).
3. Commit as `Release <version>`, tag `v<version>`, then `tools/build.sh install`
   (it removes a development symlink without following it) and log out and back in (Wayland).

`tools/build.sh`, `tools/i18n.py`, `tools/check_conventions.py`, `eslint.config.js`,
`.gitignore` and `tests/gnome/prefs_smoke.js` are shared with the author's other
extensions (template: framework-port-advisor). Change them there and sync with
`python3 ../framework-port-advisor/tools/check_conventions.py --sync .`; only the hook block
of `build.sh`, the `EXPECTED` line of the smoke test and the license line stay per project.
`tools/migrate-settings.sh` stays a manual one-time step, not an install hook: run on every
install it would overwrite Media Deck's settings with the old Mpris Label values.

## Translations

User-visible text is wrapped in `_('…')`, imported from `core/i18n.js` in the shell part and
the preferences alike. `gnome/language.js` installs the translator for the `language` setting:
`''` uses GNOME's gettext (system language), any other code reads the extension's own
`locale/<code>/LC_MESSAGES/media-deck@alexschmitz222.github.io.mo` (the gettext domain is the UUID) with `parseMo` – the language of the shell process
itself must not be changed. Same approach as Framework Port Advisor. Test it with
`MEDIA_DECK_LANGUAGE=de tools/devshell.sh`.

```bash
python3 tools/i18n.py update    # after changing texts: update the .pot and merge it into po/*.po
python3 tools/i18n.py check     # every translation complete (part of tools/build.sh test)
python3 tools/i18n.py compile   # po/*.po -> extension/locale/ (also done by tools/build.sh)
```

The tool needs no GNU gettext; the files are standard PO/MO. Texts must be single-quoted
inside `_()` to be extracted. `tests/translations.test.mjs` checks that translations keep
their `%s` placeholders. `extension/locale/` is generated
and not committed.

## Rules

- Everything connected or scheduled in `enable()` is disconnected / removed in `disable()`
  (`connectObject` / `disconnectObject`, `GLib.Source.remove`, `Gio.Cancellable`).
- No `gschemas.compiled` in the repository or package; `tools/build.sh` compiles it locally.
- No `Extension.lookupByUUID()`; pass the extension object where it is needed.
