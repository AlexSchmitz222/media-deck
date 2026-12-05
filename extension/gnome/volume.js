// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – volume control with on-screen display (GNOME adapter).
//
// Based on extension.js of gnome-mpris-label by Moon-0xff and contributors (GPL-3.0).

import Gvc from 'gi://Gvc';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Volume from 'resource:///org/gnome/shell/ui/status/volume.js';

import {matchStreams, nextVolume, volumeIconName} from '../core/volume.js';
import {OUTPUT_REMOTE, adjustedVolume, playerVolume, restoreAfter} from '../core/output.js';
import {_} from '../core/i18n.js';
import {icon as namedIcon} from './icons.js';

/**
 * Local audio facts for core/output.js: the player's streams, whether any output device runs,
 * and the output device ({name, port, formFactor, description}). Gvc does not tell which device
 * a stream goes to, so it is the only running device, otherwise the default one.
 */
function readyControl() {
    const control = Volume.getMixerControl();
    return control.get_state() === Gvc.MixerControlState.READY ? control : null;
}

const runningSinks = control => control.get_sinks().filter(s => s.get_state() === Gvc.MixerStreamState.RUNNING);

/** The output device the music most likely goes to: the only running one, otherwise the default. */
function outputSink(control, running = runningSinks(control)) {
    return running.length === 1 ? running[0] : control.get_default_sink();
}

export function localAudio(player) {
    const control = readyControl();
    if (!control)
        return null;
    const inputs = control.get_sink_inputs();
    const running = runningSinks(control);
    const sink = outputSink(control, running);
    return {
        streams: matchStreams(inputs.map(s => s.get_name()), player.identity).length,
        outputActive: running.length > 0,
        sink: sink ? {
            name: sink.get_name(),
            port: sink.get_port()?.port ?? '',
            formFactor: sink.get_form_factor() ?? '',
            description: control.lookup_device_from_stream(sink)?.get_description() || sink.get_description(),
        } : null,
    };
}

/** Volume (0..1) of the output device, 0 when muted; null when unavailable. */
export function outputVolume() {
    const control = readyControl();
    const sink = control && outputSink(control);
    if (!sink)
        return null;
    return sink.is_muted ? 0 : Math.min(sink.volume / control.get_vol_max_norm(), 1);
}

/** Sets the output device volume (0..1), unmuting it, like the system volume slider. */
export function setOutputVolume(ratio) {
    const control = readyControl();
    const sink = control && outputSink(control);
    if (!sink)
        return;
    sink.volume = Math.round(ratio * control.get_vol_max_norm());
    sink.push_volume();
    if (sink.is_muted && ratio > 0)
        sink.change_is_muted(false);
}

function showOsd(ratio, name) {
    const icon = namedIcon(volumeIconName(ratio));
    Main.osdWindowManager.showOne(global.display.get_current_monitor(), icon, name, ratio);
}

/** Confirms where the volume keys go: `deviceName`, or this computer when null. */
export function showVolumeKeysTarget(deviceName) {
    const icon = namedIcon('input-keyboard-symbolic');
    const text = deviceName ? _('Volume keys: %s').replace('%s', () => deviceName) : _('Volume keys: this computer');
    Main.osdWindowManager.showOne(global.display.get_current_monitor(), icon, text, null);
}

/**
 * Volume of a player that plays elsewhere, through MPRIS, with an OSD naming the device.
 * `steps`: key presses from silent to full (see keySteps()). False when the player has none.
 */
export function changeRemoteVolume(player, step, steps = undefined) {
    const current = player.volume;
    if (current === null)
        return false;
    const {volume, restore} = playerVolume(current, step, player.volumeRestore, steps);
    player.volumeRestore = restore;
    player.setVolume(volume);
    showOsd(volume, player.deck?.deviceName || _('%s (other device)').replace('%s', () => player.identity));
    return true;
}

/** Continuous change (e.g. a touchpad swipe) of a player that plays elsewhere, with OSD. */
export function adjustRemoteVolume(player, delta) {
    if (player.volume === null)
        return false;
    const volume = adjustedVolume(player.volume, delta);
    player.volumeRestore = restoreAfter(volume, player.volumeRestore);
    player.setVolume(volume);
    showOsd(volume, player.deck?.deviceName || _('%s (other device)').replace('%s', () => player.identity));
    return true;
}

/**
 * Changes the volume of the player's own audio streams (scheme 'application')
 * or of the default output (scheme 'global'); for a player that plays on another device its
 * own MPRIS volume. step: +1 louder, -1 quieter, 0 toggles mute.
 */
export function changeVolume(player, step, scheme) {
    // changing the local volume would not reach a remote device
    if (player?.output === OUTPUT_REMOTE && changeRemoteVolume(player, step))
        return;

    const control = Volume.getMixerControl();
    const sink = control.get_default_sink();
    let streams = sink ? [sink] : [];
    let name = _('System Volume (Global)');

    if (scheme === 'application' && player?.identity) {
        const all = control.get_sink_inputs();   // playback only, not recording streams
        const matched = matchStreams(all.map(s => s.get_name()), player.identity).map(i => all[i]);
        if (matched.length > 0) {
            streams = matched;
            name = player.identity;
        }
    }
    if (streams.length === 0)
        return;

    const max = control.get_vol_max_norm();
    let ratio;

    if (step === 0) {
        const mute = !streams[0].is_muted;
        streams.forEach(s => s.change_is_muted(mute));
        ratio = mute ? 0 : Math.min(...streams.map(s => s.volume)) / max;
    } else {
        // several streams: use the quietest as reference
        const volume = nextVolume(Math.min(...streams.map(s => s.volume)), max, step);
        streams.forEach(s => {
            s.volume = volume;
            s.push_volume();
        });
        ratio = volume / max;
    }

    showOsd(ratio, name);
}
