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
- Offers its actions to other extensions (Trackpad Gestures) only through the shared D-Bus
  interface `io.github.alexschmitz222.Actions1` (`gnome/actions.js`, HACKING.md).
