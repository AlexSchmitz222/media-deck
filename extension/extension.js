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

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {MprisWatcher} from './gnome/mpris.js';
import {MediaDeckIndicator} from './gnome/indicator.js';
import {clearAppCache} from './gnome/app.js';
import {clearArt} from './gnome/art.js';
import {setIconsDir} from './gnome/icons.js';
import {applyLanguage} from './gnome/language.js';
import {VolumeKeys} from './gnome/volumeKeys.js';
import {ActionsService} from './gnome/actions.js';
import {PROVIDER, VOLUME, deckActions, isDeckActivate} from './core/actions.js';
import {setTranslator} from './core/i18n.js';

export default class MediaDeckExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        clearArt();   // leftovers of a crashed session
        applyLanguage(this, this._settings.get_string('language'));
        setIconsDir(this.dir.get_child('icons'), 'media-deck');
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
            this._actions?.changed();
        }, this);

        this._volumeKeys = new VolumeKeys((step, steps) => this._indicator?.handleVolumeKey(step, steps) ?? false);
        // optional: Media Deck works without it (e.g. when the bus refuses the export)
        try {
            this._actions = new ActionsService(PROVIDER, {
                list: () => deckActions(),
                adjust: (id, delta) => id === VOLUME && (this._indicator?.adjustVolume(delta) ?? false),
                activate: id => isDeckActivate(id) && (this._indicator?.activateAction(id) ?? false),
            });
        } catch (e) {
            console.warn(`Media Deck: actions for other extensions are not available: ${e.message}`);
            this._actions = null;
        }

        // development only (tools/devshell.sh): open the pop-up once the player has settled,
        // or press the volume-up key three times through a virtual keyboard
        const debug = GLib.getenv('MEDIA_DECK_DEBUG');
        if (debug === 'open' || debug === 'keys') {
            this._debugId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 7, () => {
                this._debugId = 0;
                if (debug === 'keys')
                    pressVolumeUp(3);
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
        this._volumeKeys?.destroy();
        this._volumeKeys = null;
        this._actions?.destroy();
        this._actions = null;
        this._indicator?.destroy();
        this._indicator = null;
        this._watcher?.destroy();
        this._watcher = null;
        this._settings = null;
        clearAppCache();
        clearArt();
        setIconsDir(null);
        setTranslator();
    }
}

/** Development only (MEDIA_DECK_DEBUG=keys): presses volume up like a real keyboard would. */
function pressVolumeUp(times) {
    const keyboard = Clutter.get_default_backend().get_default_seat()
        .create_virtual_device(Clutter.InputDeviceType.KEYBOARD_DEVICE);
    for (let i = 0; i < times; i++) {
        const time = GLib.get_monotonic_time();
        keyboard.notify_keyval(time, Clutter.KEY_AudioRaiseVolume, Clutter.KeyState.PRESSED);
        keyboard.notify_keyval(time + 1000, Clutter.KEY_AudioRaiseVolume, Clutter.KeyState.RELEASED);
    }
}
