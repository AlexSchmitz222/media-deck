// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – GNOME Shell frontend.
//
// Logic lives in core/ (desktop-independent, tested with node). This file only wires
// the GNOME adapters together: MPRIS over Gio D-Bus (gnome/mpris.js) and the panel
// button with its pop-up (gnome/indicator.js).
//
// Media Deck is a fork of gnome-mpris-label by Moon-0xff and contributors (GPL-3.0):
// https://github.com/Moon-0xff/gnome-mpris-label

import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {MprisWatcher} from './gnome/mpris.js';
import {MediaDeckIndicator} from './gnome/indicator.js';
import {clearAppCache} from './gnome/app.js';
import {setIconsDir} from './gnome/icons.js';
import {applyLanguage} from './gnome/language.js';
import {setTranslator} from './core/i18n.js';

export default class MediaDeckExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        applyLanguage(this, this._settings.get_string('language'));
        setIconsDir(this.dir.get_child('icons'));
        this._watcher = new MprisWatcher(() => this._indicator?.queueRefresh());
        this._indicator = new MediaDeckIndicator({
            settings: this._settings,
            extension: this,
            watcher: this._watcher,
        });
        // the pop-up is built on every opening and texts are produced per refresh
        this._settings.connectObject('changed::language', () => {
            applyLanguage(this, this._settings.get_string('language'));
            this._indicator?.languageChanged();
        }, this);

        // development only (tools/devshell.sh): open the pop-up once the player has settled
        if (GLib.getenv('MEDIA_DECK_DEBUG') === 'open') {
            this._debugId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 7, () => {
                this._debugId = 0;
                this._indicator?.openPopup();
                return GLib.SOURCE_REMOVE;
            });
        }
    }

    disable() {
        this._settings?.disconnectObject(this);
        if (this._debugId) {
            GLib.Source.remove(this._debugId);
            this._debugId = 0;
        }
        this._indicator?.destroy();
        this._indicator = null;
        this._watcher?.destroy();
        this._watcher = null;
        this._settings = null;
        clearAppCache();
        setIconsDir(null);
        setTranslator();
    }
}
