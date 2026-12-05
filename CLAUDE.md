# Media Deck – notes for Claude Code

Fork of Mpris Label by Moon-0xff (`upstream` remote). The general rules for extensions
(layout, build script, releases, language, shared files) are in the user's global
CLAUDE.md; this file only adds what is specific to Media Deck. Development notes are in
[HACKING.md](HACKING.md).

## Project-specific notes

- License stays GPL-3.0-or-later everywhere (Mpris Label is GPL-3.0); `--sync` keeps it.
- `tools/migrate-settings.sh` stays a manual one-time step, not a `post_install` hook.
- The `v16` … `v43` tags come from upstream and are not pushed to `origin`.
- Integration with Home Bar only via MPRIS plus `io.github.alexschmitz222.MediaDeck1`
  (see HACKING.md "Other sources").
- Offers its actions to other extensions (Quick Actions) only through the shared D-Bus
  interface `io.github.alexschmitz222.Actions1` (`gnome/actions.js`, HACKING.md).
- Header row (name left, gear right) and the logo follow the global CLAUDE.md ("Kopfzeile mit
  Einstellungen-Knopf", "Logo"): `gnome/settingsButton.js` is the same file in all of the
  author's extensions (only the SPDX line differs) but not a synced shared file – change it
  in all of them at once. Logo source: `docs/logo.svg` (Material Design Icons, Apache-2.0).
- The icons in `extension/icons/` are Material Design Icons (Pictogrammers, Apache-2.0) or
  drawn in their style; generated with an SVG header naming the source – keep it that way.
- All own icons, including former GNOME theme symbols, are bundled MDI files
  (`extension/icons/<prefix>-<name>-symbolic.svg`), resolved by `gnome/icons.js`; the
  preferences use the shared frame `gnome/prefsCommon.js` (header with logo, name and
  version; "General" first; language last). Both are shared files – see the global
  CLAUDE.md "Einstellungsfenster". Since 0.9.0.
