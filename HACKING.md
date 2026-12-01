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

User-visible text is wrapped in `_('…')`, imported as `gettext` from
`resource:///org/gnome/shell/extensions/extension.js` (shell) or
`…/extensions/prefs.js` (preferences). `core/` contains no user-visible text.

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
