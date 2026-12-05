<img src="docs/logo.svg" alt="" width="96" align="right">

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
- Speakers from [Home Bar](https://github.com/AlexSchmitz222/home-bar) (Music Assistant)
  appear as players with their room or device name
- Volume slider for exactly that output, including the other device
- While the music plays on another device, the keyboard's volume keys control that device;
  the keyboard button next to the volume slider switches them back to this computer. They
  stay with this computer while something plays here and the panel shows another player
- The same for the volume swipe of [Quick Actions](https://github.com/AlexSchmitz222/quick-actions);
  there you can also put play/pause, next and previous track and the pop-up on keyboard
  shortcuts – they act on the player in the panel, also on another device
- Player selection as a dropdown, shown only when more than one player is running
- Header with the name and a settings button (gear), the same in all of the author's extensions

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

Requires GNOME Shell 50. Media Deck is not published on extensions.gnome.org.

### From a release ZIP

Download the newest ZIP from [`releases/`](releases/) (or clone the repository) and run:

```bash
gnome-extensions install --force releases/media-deck@alexschmitz222.github.io-v0.6.0.shell-extension.zip
```

Log out and back in (on Wayland GNOME Shell cannot be restarted in place), then:

```bash
gnome-extensions enable media-deck@alexschmitz222.github.io
```

### From source

```bash
git clone https://github.com/AlexSchmitz222/media-deck.git
cd media-deck
npm install            # once, for the linter used by the tests
tools/build.sh install # test, pack into dist/ and install for this user
```

Then log out and back in and enable it as above.

### Coming from Mpris Label

Media Deck has its own settings. To take over your Mpris Label settings once:

```bash
tools/migrate-settings.sh
gnome-extensions disable mprisLabel@moon-0xff.github.com
```

## Usage

- Left or right click on the label opens the Now Playing pop-up; the gear in its header
  opens the preferences.
- With several players, choose one in the pop-up's dropdown or let Media Deck switch to
  the most recently started one.
- Mouse and scroll actions are off by default; turn them on under Preferences → Controls.
- Players that can play elsewhere (Spotify Connect) are listed under Preferences → Pop-up →
  Other devices.

## Data and privacy

Media Deck works only locally. It reads the MPRIS players on the session bus and the audio
streams of this computer (to tell where the music comes out). It sends nothing over the
network (the shell itself loads the album art from the URL a player names, which may be
remote) and stores nothing besides its settings.

## Known limitations

- Playback on another device (e.g. Spotify Connect) is guessed from the missing local audio
  stream; the name of that device is unknown unless the player reports it (Home Bar does).
- The volume of another device goes through the player's MPRIS volume; some receivers
  ignore it (seen with Spotify on a TV, while Sonos speakers follow it).
- The volume keys reach the other device by taking them before GNOME's settings daemon gets
  them (GNOME Shell offers no official way). Touchpad gestures reach it only through
  Quick Actions; other gesture extensions still change this computer's volume.
- Tested on GNOME Shell 50 only.

## Translating

Media Deck is available in English and German. By default it follows the system language;
under Preferences → Panel → Language you can pick another one independently of the system.
The pop-up switches immediately, the preferences window when reopened.

To add a language, copy `po/media-deck@alexschmitz222.github.io.pot` to `po/<language>.po`
(e.g. `po/fr.po`), translate it with Poedit or a text editor, add its native name to
`LANGUAGE_NAMES` in `extension/gnome/language.js` and run `tools/build.sh`; the language then
appears in the selection. `tools/build.sh test` checks that every translation is complete.

## Development

```
extension/
  core/      desktop-independent logic, plain ES modules (no GNOME imports)
  gnome/     GNOME adapters: MPRIS over Gio D-Bus, panel button, pop-up, volume, preferences
  extension.js, prefs.js, schemas/, icons/, stylesheet.css
tests/       node tests for core/ and translations; tests/gnome/ gjs smoke test of the preferences
po/          translations (gettext)
tools/       build, translations, conventions check, test shell, settings migration
```

```bash
tools/build.sh          # compile schema and translations in place (for a dev symlink)
tools/build.sh test     # node tests, lint, conventions, translations, gjs smoke test
tools/build.sh pack     # dist/<uuid>.shell-extension.zip
tools/build.sh install  # test, pack and install for this user
tools/build.sh release  # releases/<uuid>-v<version>.shell-extension.zip (bump version-name first)
```

For development a symlink instead of the installed copy picks up changes at the next login:

```bash
tools/build.sh
rm -rf ~/.local/share/gnome-shell/extensions/media-deck@alexschmitz222.github.io
ln -s "$PWD/extension" ~/.local/share/gnome-shell/extensions/media-deck@alexschmitz222.github.io
```

`tools/build.sh install` replaces such a symlink with the packed version again.

The core only works with plain data (unpacked MPRIS metadata, player objects with
`identity`, `playbackStatus`, `statusTimestamp`) and injected timers, so another
frontend – for example a KDE Plasma widget – can reuse it and only needs its own
MPRIS access and UI. See [HACKING.md](HACKING.md).

## License

GPL-3.0-or-later, see [LICENSE](LICENSE). Based on Mpris Label, also licensed under the GPL-3.0.

The logo (`docs/logo.svg`) uses the icon "music-box-multiple", the "playing on another device" icon (`extension/icons/media-deck-cast-symbolic.svg`) the icon "cast" from [Material Design Icons](https://pictogrammers.com/library/mdi/) by Pictogrammers, Apache-2.0. The other icons in `extension/icons/` (gear, playback, volume, …) are Material Design Icons as well; each SVG names its source.
