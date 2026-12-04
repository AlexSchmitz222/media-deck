// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – volume keys for a player on another device (GNOME adapter).
//
// The volume keys are grabbed by gnome-settings-daemon through GNOME Shell's D-Bus service,
// which forwards every activated accelerator in _emitAcceleratorActivated(). Media Deck wraps
// that method: for a volume key it first asks `handler(step, steps)`; when the handler takes
// the key (a player plays elsewhere), the settings daemon does not get it and this computer's
// volume stays as it is. Everything else passes through unchanged.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import {keySteps, volumeKeyStep} from '../core/output.js';

const MEDIA_KEYS_SCHEMA = 'org.gnome.settings-daemon.plugins.media-keys';

export class VolumeKeys {
    /**
     * @param {(step: number, steps: number) => boolean} handler  step: +1/-1/0 (mute); steps: key
     *   presses from silent to full, following GNOME's volume step (Shift: 1 %); true = key taken
     */
    constructor(handler) {
        this._handler = handler;
        this._mediaKeys = mediaKeysSettings();
        this._taken = new Set();   // actions whose last press was taken: their release is taken too
        this._service = Main.shellDBusService;
        const emitActivated = this._service?._emitAcceleratorActivated;
        const emitDeactivated = this._service?._emitAcceleratorDeactivated;
        if (typeof emitActivated !== 'function' || typeof emitDeactivated !== 'function') {
            console.warn('Media Deck: GNOME Shell does not forward accelerators as expected, volume keys stay with this computer');
            this._service = null;
            return;
        }
        const self = this;
        this._activated = function (action, ...args) {
            // per press: a repeat that passes through (e.g. the remote player paused while
            // the key is held) must give the release back to the settings daemon as well
            if (self._take()) {
                self._taken.add(action);
                return;
            }
            self._taken.delete(action);
            emitActivated.call(this, action, ...args);
        };
        this._deactivated = function (action, ...args) {
            if (self._taken.delete(action))
                return;
            emitDeactivated.call(this, action, ...args);
        };
        // the methods normally come from the prototype; restore that state on destroy
        this._own = {
            activated: Object.hasOwn(this._service, '_emitAcceleratorActivated'),
            deactivated: Object.hasOwn(this._service, '_emitAcceleratorDeactivated'),
        };
        this._originals = {emitActivated, emitDeactivated};
        this._service._emitAcceleratorActivated = this._activated;
        this._service._emitAcceleratorDeactivated = this._deactivated;
    }

    /** The key event behind the accelerator decides; without one the key passes through. */
    _take() {
        const event = Clutter.get_current_event();
        if (!event || event.type() !== Clutter.EventType.KEY_PRESS)
            return false;
        const step = volumeKeyStep(event.get_key_symbol());
        if (step === null)
            return false;
        let taken = false;
        try {
            const precise = (event.get_state() & Clutter.ModifierType.SHIFT_MASK) !== 0;
            taken = this._handler(step, keySteps(this._mediaKeys?.get_int('volume-step'), precise));
        } catch (e) {
            console.error(`Media Deck: volume key: ${e}`);
        }
        return taken;
    }

    destroy() {
        if (!this._service)
            return;
        // only restore what is still ours (another extension may have wrapped it afterwards)
        const restore = (name, mine, own, original) => {
            if (this._service[name] !== mine)
                return;
            if (own)
                this._service[name] = original;
            else
                delete this._service[name];
        };
        restore('_emitAcceleratorActivated', this._activated, this._own.activated, this._originals.emitActivated);
        restore('_emitAcceleratorDeactivated', this._deactivated, this._own.deactivated, this._originals.emitDeactivated);
        this._taken.clear();
        this._service = null;
        this._handler = null;
        this._mediaKeys = null;
    }
}

/** GNOME's media key settings (volume step in Settings → Sound), null when not installed. */
function mediaKeysSettings() {
    const schema = Gio.SettingsSchemaSource.get_default()?.lookup(MEDIA_KEYS_SCHEMA, true);
    return schema?.has_key('volume-step') ? new Gio.Settings({settings_schema: schema}) : null;
}
