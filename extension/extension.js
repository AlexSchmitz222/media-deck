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

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {MprisWatcher} from './gnome/mpris.js';
import {MediaDeckIndicator} from './gnome/indicator.js';
import {clearAppCache} from './gnome/app.js';

export default class MediaDeckExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._watcher = new MprisWatcher(() => this._indicator?.queueRefresh());
        this._indicator = new MediaDeckIndicator({
            settings: this._settings,
            extension: this,
            watcher: this._watcher,
        });
    }

    disable() {
        this._indicator?.destroy();
        this._indicator = null;
        this._watcher?.destroy();
        this._watcher = null;
        this._settings = null;
        clearAppCache();
    }
}
