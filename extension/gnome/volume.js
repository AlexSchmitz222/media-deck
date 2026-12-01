// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – volume control with on-screen display (GNOME adapter).
//
// Based on extension.js of gnome-mpris-label by Moon-0xff and contributors (GPL-3.0).

import Gio from 'gi://Gio';
import Gvc from 'gi://Gvc';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as Volume from 'resource:///org/gnome/shell/ui/status/volume.js';
import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {matchStreams, nextVolume, volumeIconName} from '../core/volume.js';
import {OUTPUT_REMOTE, playerVolume} from '../core/output.js';

/**
 * Local audio facts for core/output.js: the player's streams, whether any output device runs,
 * and the output device ({name, port, formFactor, description}). Gvc does not tell which device
 * a stream goes to, so it is the only running device, otherwise the default one.
 */
export function localAudio(player) {
    const control = Volume.getMixerControl();
    if (control.get_state() !== Gvc.MixerControlState.READY)
        return null;
    const inputs = control.get_sink_inputs();
    const running = control.get_sinks().filter(s => s.get_state() === Gvc.MixerStreamState.RUNNING);
    const sink = running.length === 1 ? running[0] : control.get_default_sink();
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

function showOsd(ratio, name) {
    const icon = Gio.Icon.new_for_string(volumeIconName(ratio));
    Main.osdWindowManager.showOne(global.display.get_current_monitor(), icon, name, ratio);
}

/** Volume of a player that plays elsewhere, through MPRIS. False when the player has none. */
function changeRemoteVolume(player, step) {
    const current = player.volume;
    if (current === null)
        return false;
    const {volume, restore} = playerVolume(current, step, player.volumeRestore);
    player.volumeRestore = restore;
    player.setVolume(volume);
    showOsd(volume, _('%s (other device)').replace('%s', () => player.identity));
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
        const all = control.get_streams();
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
