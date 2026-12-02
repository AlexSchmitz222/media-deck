// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – language selection (GNOME adapter): the system language through GNOME's
// gettext, or a chosen language from the extension's own compiled catalog (see core/i18n.js).
// Used by the shell part and the preferences window alike.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {catalogTranslator, parseMo, setTranslator} from '../core/i18n.js';

/** Source language of all strings. */
export const SOURCE_LANGUAGE = 'en';

/** Native language names for the selection; unknown codes are shown as code. */
export const LANGUAGE_NAMES = {en: 'English', de: 'Deutsch'};

function catalogFile(ext, lang) {
    return Gio.File.new_for_path(GLib.build_filenamev(
        [ext.path, 'locale', lang, 'LC_MESSAGES', `${ext.metadata['gettext-domain']}.mo`]));
}

/** Languages that can be chosen: the source language plus every compiled translation. */
export function availableLanguages(ext) {
    const translated = [];
    let children = null;
    try {
        children = Gio.File.new_for_path(GLib.build_filenamev([ext.path, 'locale']))
            .enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
        for (let info; (info = children.next_file(null));) {
            const lang = info.get_name();
            if (lang !== SOURCE_LANGUAGE && catalogFile(ext, lang).query_exists(null))
                translated.push(lang);
        }
    } catch {
        // no locale folder: only English
    } finally {
        children?.close(null);
    }
    return [SOURCE_LANGUAGE, ...translated.sort()];
}

/** Installs the translator for `lang` ('' = system language). */
export function applyLanguage(ext, lang) {
    if (!lang) {
        setTranslator(ext.gettext.bind(ext));
        return;
    }
    if (lang === SOURCE_LANGUAGE) {
        setTranslator();
        return;
    }
    try {
        const [, bytes] = catalogFile(ext, lang).load_contents(null);
        setTranslator(catalogTranslator(parseMo(bytes)));
    } catch (e) {
        console.warn(`Media Deck: translation "${lang}" unavailable, using the system language: ${e.message}`);
        setTranslator(ext.gettext.bind(ext));
    }
}
