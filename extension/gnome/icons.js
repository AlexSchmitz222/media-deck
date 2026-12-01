// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – icons (GNOME adapter): bundled icons from the extension's icons/ folder,
// everything else from the icon theme. Bundled icons keep the same look in every theme.

import Gio from 'gi://Gio';

let iconsDir = null;

/** Called in enable() / disable() with the extension's icons/ folder (or null). */
export function setIconsDir(dir) {
    iconsDir = dir;
}

/** Gio.Icon for an icon name: the bundled file if there is one, otherwise the theme icon. */
export function icon(name) {
    const file = iconsDir?.get_child(`${name}.svg`);
    if (file?.query_exists(null))
        return new Gio.FileIcon({file});
    return new Gio.ThemedIcon({name});
}
