// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – where a player's sound comes out (desktop-independent).
//
// Some players (e.g. Spotify with Spotify Connect) can act as a remote control: they report
// "Playing" while the music plays on a phone, speaker or TV. MPRIS does not say so, so it is
// inferred from the local audio system: a player that plays but has no audio stream here,
// or while no output device is active, plays elsewhere.

export const OUTPUT_LOCAL = 'local';
export const OUTPUT_REMOTE = 'remote';
export const OUTPUT_UNKNOWN = 'unknown';

/** Time a player may report "Playing" before missing local audio counts (stream start-up). */
export const REMOTE_GRACE_MS = 4000;

/**
 * New output verdict for a player.
 *
 * @param {string} previous             last verdict (OUTPUT_*), kept while there is no new evidence
 * @param {object} state
 * @param {boolean} state.playing       the player reports "Playing"
 * @param {number} state.playingForMs   how long it has been playing
 * @param {number} state.streams        number of local audio streams that belong to the player
 * @param {boolean} state.outputActive  any local output device is currently running
 * @param {number} [state.graceMs]
 * @returns {string} OUTPUT_LOCAL | OUTPUT_REMOTE | OUTPUT_UNKNOWN
 */
export function playbackOutput(previous, {playing, playingForMs, streams, outputActive, graceMs = REMOTE_GRACE_MS}) {
    if (!playing)
        return previous ?? OUTPUT_UNKNOWN;   // paused: still where it was
    if (streams > 0 && outputActive)
        return OUTPUT_LOCAL;
    if (playingForMs >= graceMs)
        return OUTPUT_REMOTE;
    return previous ?? OUTPUT_UNKNOWN;
}

/**
 * Volume (0..1) for players that set it themselves (MPRIS Volume), e.g. a remote device.
 * step: +1 louder, -1 quieter (may be fractional), 0 toggles mute.
 * Returns {volume, restore}: `restore` is the volume to return to after unmuting.
 */
export function playerVolume(current, step, restore = null, steps = 30) {
    const volume = Math.min(Math.max(current ?? 0, 0), 1);
    if (step === 0) {
        if (volume > 0)
            return {volume: 0, restore: volume};
        return {volume: restore > 0 ? restore : 0.5, restore: null};
    }
    const next = Math.round(Math.min(Math.max(volume + step / steps, 0), 1) * 100) / 100;
    return {volume: next, restore};
}
