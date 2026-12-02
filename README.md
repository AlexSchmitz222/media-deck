# Media Deck

A GNOME Shell extension that shows what is playing in the top bar and opens a compact
**Now Playing** pop-up with album art, playback controls and a seekable progress bar.
It works with every [MPRIS](https://specifications.freedesktop.org/mpris-spec/latest/) player:
Spotify, Firefox and Chromium based browsers, VLC, Rhythmbox and many more.

![Now Playing pop-up](docs/screenshots/popup.png "Now Playing pop-up")

Media Deck is a fork of [Mpris Label](https://github.com/Moon-0xff/gnome-mpris-label)
by Moon-0xff and contributors.

## Features

**Pop-up** (click the label)
- Album art, title and artist/album – click the art or title to bring the player to the front
- Previous / play-pause / next buttons
- Seekable progress bar with elapsed and remaining time (hidden for live streams)
- Where the music comes out: speakers, headphones, Bluetooth, HDMI, USB or another
  device (e.g. Spotify Connect to a Sonos speaker) – also as an icon in the panel
- Speakers from [Home Bar](https://github.com/alexschmitz222/home-bar) (Music Assistant)
  appear as players with their room or device name
- Volume slider for exactly that output, including the other device
- Player selection as a dropdown, shown only when more than one player is running
- Settings shortcut (gear icon)

**Panel label**
- Choose which fields are shown (artist, album, title) and in which order
- Filter words like "remaster" or "live", maximum length, custom divider and font color
- Source icon or album art next to the label
- Album is hidden when it only repeats the artist (e.g. YouTube channels) or the title (singles)

**Mouse actions** (optional, off by default – then left and right click open the pop-up)
- Configurable single and double clicks for left, middle, right and thumb buttons:
  open the pop-up, play/pause, next/previous track, next player, open the player app, volume
- Scrolling changes the volume (per player, global, or of the other device) or the track

## Installation

Requires GNOME Shell 49 or 50. Media Deck is not published on extensions.gnome.org;
install it from the release ZIP in [`releases/`](releases/):

```bash
git clone https://github.com/Alexschmitz222/media-deck.git
cd media-deck
gnome-extensions install --force releases/media-deck@alexschmitz222.github.io-v0.4.0.shell-extension.zip
```

Or download the ZIP from [`releases/`](releases/) on GitHub and run the same
`gnome-extensions install --force <zip>` on it.

Log out and back in (on Wayland GNOME Shell cannot be restarted in place), then:

```bash
gnome-extensions enable media-deck@alexschmitz222.github.io
```

### Coming from Mpris Label

Media Deck has its own settings. To take over your Mpris Label settings once:

```bash
tools/migrate-settings.sh
gnome-extensions disable mprisLabel@moon-0xff.github.com
```

## Translations

Media Deck is available in English and German. By default it follows the system language;
under Preferences → Panel → Language you can pick another one independently of the system.
The pop-up switches immediately, the preferences window when reopened.

To add a language, copy `po/media-deck.pot` to `po/<language>.po` (e.g. `po/fr.po`),
translate it with Poedit or a text editor and run `tools/build.sh`; the language then appears
in the selection (add its native name to `LANGUAGE_NAMES` in `extension/gnome/language.js`). `npm test` checks that
every translation is complete.

## Development

```
extension/
  core/      desktop-independent logic, plain ES modules (no GNOME imports)
  gnome/     GNOME adapters: MPRIS over Gio D-Bus, panel button, pop-up, volume
  extension.js, prefs.js, schemas/, stylesheet.css
tests/       node tests for core/
po/          translations (gettext)
tools/       build, install, translations, settings migration
```

```bash
npm test               # node --test tests/
npm run lint           # needs `npm install` once
tools/build.sh pack    # build/<uuid>.shell-extension.zip
tools/build.sh release # releases/<uuid>-v<version>.shell-extension.zip (bump version-name first)
tools/install.sh       # development only: symlink extension/ instead of installing the ZIP
```

The core only works with plain data (unpacked MPRIS metadata, player objects with
`identity`, `playbackStatus`, `statusTimestamp`) and injected timers, so another
frontend – for example a KDE Plasma widget – can reuse it and only needs its own
MPRIS access and UI. See [HACKING.md](HACKING.md).

## License

GPL-3.0-or-later, see [LICENSE](LICENSE). Based on Mpris Label, also licensed under the GPL-3.0.
