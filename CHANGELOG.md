# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.9.3] - 2026-12-05

### Fixed

- Album art is checked and fetched asynchronously (plain files only, at most 8 MiB, remote
  pictures are copied to a cache folder first) instead of being loaded by the shell while
  it draws: a remote art URL or a slow file no longer freezes the desktop, and a player
  can no longer point at a FIFO or a device file.
- The pop-up is also built when another panel menu hands over to it (pointer moves over the
  button while that menu is open).
- Clicking the button with "reposition on button press" no longer adds signal handlers on
  every click.
- The colour settings use `Gtk.ColorDialogButton` (`ColorButton` is deprecated) and
  disconnect their handler when the window closes.

## [0.9.2] - 2026-12-05

### Fixed

- The panel button now frees its menu, pointer and panel entry when it is destroyed (its
  destroy handler replaced the one of `PanelMenu.Button`). This also stops the refresh from
  touching a disposed menu at shutdown ("BoxPointer disposed").
- Changing the language while the pop-up is open no longer freezes the progress bar.
- Volume scrolling in "application" mode changes only the player's playback streams, not
  its recording streams (microphone during a call).
- README: the privacy section mentions remote album art.

## [0.9.1] - 2026-12-05

### Fixed

- The reset buttons in the preferences use the bundled icon too (they still used the theme's
  mirrored "clear" icon).
- Shared preferences frame: the icons folder is added to GTK's icon theme only once per
  preferences process, the language choice disconnects from the settings when the window
  closes, and a stored language that is not bundled stays visible instead of being reset.
- Icons that are not bundled fall back to the theme's generic icons again.

## [0.9.0] - 2026-12-05

### Changed

- All icons the extension shows itself – including those that came from GNOME's icon theme
  before (gear, play, volume, trash, …) – are Material Design Icons by Pictogrammers, bundled
  in `extension/icons/`, so they look the same on every desktop theme. App and file icons
  stay the theme's.
- The preferences are built like those of the author's other extensions: every page starts
  with the logo and the name and version of the extension; the first page is "General" and
  ends with the language setting.
- The language setting moved from the top of the first page to its end.

## [0.8.1] - 2026-12-04

### Changed

- The "playing on another device" icon is "cast" from Material Design Icons (Pictogrammers),
  like the other icons of the author's extensions.

## [0.8.0] - 2026-12-04

### Changed

- The pop-up starts with a header: "Media Deck" on the left, the settings button (gear) on the
  right – the same in all of the author's extensions. The gear moved there from the card;
  the "Settings" menu entry without a player is gone, the header is always there.

### Added

- Logo (`docs/logo.svg`) from Material Design Icons by Pictogrammers.

## [0.7.1] - 2026-12-04

### Changed

- The actions for other extensions use the generic Actions1 provider (`gnome/actions.js`,
  the same file as in Home Bar, Quick Run, Emoji Everywhere and Framework Port Advisor); the
  list of actions moved to `core/actions.js`. No change in behaviour.

## [0.7.0] - 2026-12-04

### Added

- Actions for keyboard shortcuts in Quick Actions: play or pause, next and previous track,
  and showing the pop-up, for the player in the panel.

### Changed

- The actions for other extensions moved to their own D-Bus object path
  (`/io/github/alexschmitz222/Actions/MediaDeck`), so several extensions can offer actions at
  the same time. Needs Quick Actions 0.3.0 or newer.
- The volume keys and the volume swipe stay with this computer while something plays here,
  unless the panel shows the player on the other device.
- A volume level set with a key or swipe replaces the level saved by muting.

### Fixed

- Media Deck still starts when the actions for other extensions cannot be offered, instead
  of failing half-enabled with the volume keys still taken.
- The keyboard button in the pop-up says when the keys only reach the other device while it
  plays, and follows the setting when it changes in the preferences.
- Holding a volume key while the other device stops no longer leaves the settings daemon
  with a key press but no release.

## [0.6.1] - 2026-12-04

### Changed

- Trackpad Gestures is now called Quick Actions; texts and links follow the new name.

## [0.6.0] - 2026-12-04

### Added

- Actions for other extensions over D-Bus (`io.github.alexschmitz222.Actions1`): the volume
  swipe of Trackpad Gestures changes the volume of the device the music plays on, like the
  volume keys.

### Changed

- The switch under Pop-up → Other devices now covers volume keys and gestures.

## [0.5.0] - 2026-12-04

### Added

- While a player plays on another device (Spotify Connect, Home Bar), the keyboard's volume
  keys control that device's volume, with an OSD naming it; Shift changes it by 1 %.
- Keyboard button next to the volume slider in the pop-up, and a switch under Pop-up →
  Other devices, to keep the volume keys on this computer instead.
- Test shell: stand-in for gnome-settings-daemon's media keys (`tools/fake-media-keys.js`)
  and `MEDIA_DECK_DEBUG=keys`.

## [0.4.2] - 2026-12-03

### Changed

- Follows the shared conventions of the author's extensions: `tools/build.sh` with the
  modes `test`, `pack`, `install` and `release`, packages in `dist/`; translations with
  `tools/i18n.py`; the gettext domain is now the UUID
  (`media-deck@alexschmitz222.github.io`). No visible change.
- The preferences window content moved to `extension/gnome/prefsUi.js`, so a smoke test
  can build it without GNOME Shell (`tests/gnome/prefs_smoke.js`).
- `shell-version` lists only GNOME 50, the version Media Deck is tested on.

### Removed

- `tools/install.sh` (development symlink, described in the README instead) and
  `tools/i18n.mjs`.

## [0.4.1] - 2026-12-02

### Fixed

- A player that stops playing elsewhere (Home Bar sets Remote to false or drops the
  interface) no longer keeps showing the other device or sending volume there.
- Changing the language while the pop-up is open now rebuilds all of it, including the
  player selector.
- Preferences: a stored language that is no longer shipped is still shown in the selection.

## [0.4.0] - 2026-12-02

### Added

- Language selectable in the preferences (Panel → Language): system language, English or
  German, independent of the system language; the pop-up switches immediately.

### Changed

- German: "Läuft auf einem anderen Gerät" instead of the longer wording.

## [0.3.0] - 2026-12-02

### Added

- Home Bar integration: players that offer the `io.github.alexschmitz222.MediaDeck1`
  interface next to MPRIS (Home Bar's Music Assistant speakers) show their device name
  ("Wiedergabe auf: Wohnzimmer") and are known to play elsewhere right away, without
  the audio-based guess; the volume slider and OSD control that device.
- Test player can offer the interface (`FAKE_DEVICE=… tools/devshell.sh`).

## [0.2.0] - 2026-12-02

### Added

- Shows where the music comes out: built-in speakers, headphone jack, Bluetooth
  (with device name), HDMI, USB – or another device, e.g. Spotify Connect to a phone,
  Sonos speaker or TV. A line in the pop-up, and an icon in the panel unless it is the
  built-in speakers (own cast icon for other devices).
- Playback on another device is detected from local audio for players listed under
  Pop-up → Other devices (default: Spotify).
- Volume slider in the pop-up, always for where the music comes out: the output of this
  computer, or the other device through the player's MPRIS volume (setting: always /
  other devices only).
- Development: isolated test shell with a fake player and screenshots (`tools/devshell.sh`).

### Changed

- Roomier pop-up: volume below the playback buttons, larger album art.
- Custom mouse and scroll actions are now optional and off by default: left and right
  click open the pop-up.

### Fixed

- Playback status is re-read every 2 s, because Spotify does not always announce it
  (e.g. after opening it while it already plays on another device).

## [0.1.0] - 2026-12-01

First release as **Media Deck**, a fork of
[Mpris Label](https://github.com/Moon-0xff/gnome-mpris-label) (version 43).

### Added

- Now Playing pop-up: album art, title, artist/album, previous / play-pause / next,
  seekable progress bar with elapsed and remaining time, settings gear.
- Pop-up centered below the panel button; player selection as a dropdown that is
  hidden while only one player runs.
- New "Pop-up" settings page: card width, album art, progress bar, player dropdown.
- Translations: German, plus `po/` and a translation tool for further languages.
- `tools/migrate-settings.sh` imports settings from Mpris Label.

### Changed

- Album is hidden when it repeats the artist or the title ("- Single" included).
- Restructured into a desktop-independent core (`extension/core`, tested with node)
  and thin GNOME adapters (`extension/gnome`), so the logic can be reused for e.g. KDE Plasma.
- Signals, D-Bus subscriptions and timers are cleaned up on disable; no compiled
  schema in the package; no `lookupByUUID()`.
- New UUID `media-deck@alexschmitz222.github.io` and settings schema
  `org.gnome.shell.extensions.media-deck`.

### Fixed

- Label filter used only the first two filter words.
- Regex characters in player names broke per-application volume.
- A third quick click counted as a second double click.

---

# Mpris Label history

# Version 3
- Adds support for GNOME 42 and 43

# Version 4
Adds 3 new options:
- Remove text when paused
- Delay for "Remove text when paused" option
- Switch to the most recent source automatically

Aditionally:
- A few minor bugs fixed
- A few warnings cleared

# Version 7
- Adds source icon alongside the label as an option
- Big performance improvements
- Prevents shell slowdowns or freezes when players respond slowly to D-Bus calls

# Version 10
- Fixes for GNOME 3.3x

# Version 12
- Fixes issues with the panel position being "stolen" by other extensions
- Adds filters to allow/disallow specified mpris sources
- Adds tooltips(hints) for various options

# Version 13
- Adds support for GNOME 44
- Adds a menu for player selection
- Improves filtering
- Increases the chance of finding the application icon
- Adds bindable mouse controls
- Improves performance (refresh time down from 5-9ms to 1ms or less)

# Version 14
- Action 'open app' will focus to the last window/workspace if the focused
  window is the player window
- Action 'play/pause' will send a 'Stop' signal to the player if the player is
  active and 'Pause' isn't available

# Version 15
- Merges the scroll up/down actions and makes them optional

# Version 16
- Changes the 'Remove remaster text' option for a user-definable list of
  strings that trigger the filter

# Version 17
Includes new options to customize the icon alongside the label:
- Icon padding: adjust the distance between the label text and icon
- Use symbolic icon: Use the simplified, monochromatic version of the app icon
- Use album art as icon when available
- Album art scaling: adjust the size of the album art image on the panel

# Version 18
- Hide the label widget completely when there's no available mpris sources
- Uncouple refresh from shell main loop (this virtually gives the extension a
  "refresh time" of 0ms)
- Allow smaller sizes of album art (the minimum scale is now 20%)

# Version 23
- Allows binding of two actions per button, for single and double click
- Uses Adwaita for the preferences window
- Removes support for GNOME 3.36, 3.38, 40, 41, and 42
  (The extension may still work in GNOME 42 but it's untested)

# Version 25
- Uses Adwaita extensively, giving a polished and up-to-date look to the
  preferences window
- Adds 'individual' reset buttons for every settings row

# Version 27 (v28 for GNOME 45)
- Solves various problems triggered by an empty `Identity` field on a player
- Allows binding the action 'Next/Prev track' to scroll up/down
- Allows different font colors for the label text

Note: The unlisted version 26 for GNOME 45 users already included the `Identity` fixes

# Version 29 (v30 for GNOME 45/46)
- Adds support for GNOME 46
- Prevents shell crashes when changing the extension position in the panel

# Version 31 (v32 for GNOME 45/46)
- Captures UP/DOWN scroll signals, fixing a regression experienced by GNOME 46
  users
- Replaces the "info-symbolic" icon with an standard icon (v32 only)

# Version 33
- Adds support for GNOME 47

# Version 38 (v38 for GNOME 45/46, v37 for GNOME 47, v34 for GNOME 43/44)
- Fixes problems with the player selection menu
- Adds a workaround for plexamp

Note: In interim versions, the problems with the selection menu were fixed for
GNOME 47, but introduced as a bug in GNOME 45/46.

# Version 40
- Adds support for GNOME 48

# Version 41
- Adds support for GNOME 49

[0.7.1]: https://github.com/AlexSchmitz222/media-deck/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/AlexSchmitz222/media-deck/compare/v0.6.1...v0.7.0
[0.6.1]: https://github.com/AlexSchmitz222/media-deck/compare/v0.6.0...v0.6.1
[0.6.0]: https://github.com/AlexSchmitz222/media-deck/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/AlexSchmitz222/media-deck/compare/v0.4.2...v0.5.0
[0.4.2]: https://github.com/AlexSchmitz222/media-deck/compare/v0.4.1...v0.4.2
[0.4.1]: https://github.com/AlexSchmitz222/media-deck/compare/v0.4.0...v0.4.1
[0.4.0]: https://github.com/AlexSchmitz222/media-deck/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/AlexSchmitz222/media-deck/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/AlexSchmitz222/media-deck/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/AlexSchmitz222/media-deck/releases/tag/v0.1.0
