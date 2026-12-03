// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – entry point for the preferences window; the content lives in gnome/prefsUi.js.

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {buildPreferences} from './gnome/prefsUi.js';

export default class MediaDeckPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        buildPreferences(window, this.getSettings(), this);
    }
}
