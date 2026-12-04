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

// Kinds of output, from the user's point of view
export const KIND = Object.freeze({
    SPEAKERS: 'speakers',       // built-in speakers
    HEADPHONES: 'headphones',   // headphone jack
    BLUETOOTH: 'bluetooth',
    HDMI: 'hdmi',               // HDMI / DisplayPort (monitor, TV)
    USB: 'usb',                 // USB audio (headset, DAC)
    OTHER: 'other',
    REMOTE: 'remote',           // another device (e.g. Spotify Connect)
});

// freedesktop icon names, available in GNOME and KDE icon themes
const KIND_ICONS = {
    [KIND.SPEAKERS]: 'audio-speakers-symbolic',
    [KIND.HEADPHONES]: 'audio-headphones-symbolic',
    [KIND.BLUETOOTH]: 'bluetooth-active-symbolic',
    [KIND.HDMI]: 'video-display-symbolic',
    [KIND.USB]: 'audio-card-symbolic',
    [KIND.OTHER]: 'audio-card-symbolic',
    [KIND.REMOTE]: 'media-deck-cast-symbolic',   // bundled with the frontend (themes differ a lot)
};

export const outputIcon = kind => KIND_ICONS[kind] ?? null;

/**
 * Kind of a local output device from what the audio system reports.
 * @param {object} sink  {name, port, formFactor} – PulseAudio/PipeWire sink name
 *                       (e.g. bluez_output.…, alsa_output.usb-…), active port name
 *                       (e.g. analog-output-speaker, analog-output-headphones, hdmi-output-0)
 */
export function outputKind({name = '', port = '', formFactor = ''} = {}) {
    const sink = (name ?? '').toLowerCase();
    const activePort = (port ?? '').toLowerCase();
    if (sink.startsWith('bluez_output'))
        return KIND.BLUETOOTH;
    if (/hdmi|displayport|iec958-stereo-hdmi/.test(`${activePort} ${sink}`))
        return KIND.HDMI;
    if (sink.startsWith('alsa_output.usb'))
        return KIND.USB;
    if (activePort.includes('headphone') || formFactor === 'headphone' || formFactor === 'headset')
        return KIND.HEADPHONES;
    if (activePort.includes('speaker') || formFactor === 'internal')
        return KIND.SPEAKERS;
    return KIND.OTHER;
}

/**
 * Where a player says it plays, from the optional MediaDeck1 interface ({remote, deviceName},
 * see HACKING.md "Other sources"): OUTPUT_REMOTE / OUTPUT_LOCAL, or null when it does not say.
 * A declared value wins over the guess from local audio.
 */
export function declaredOutput(deck) {
    if (deck?.remote === true)
        return OUTPUT_REMOTE;
    if (deck?.remote === false)
        return OUTPUT_LOCAL;
    return null;
}

/**
 * Output shown for a player: {kind, name} or null when unknown.
 * `name` is the device description where it says more than the kind (Bluetooth, USB, HDMI),
 * or for another device the name the player reports (e.g. "Wohnzimmer" from Home Bar).
 * Without new evidence (no own stream, e.g. paused) the previous output is kept, except a
 * previous other device once the player is no longer said to play elsewhere.
 */
export function describeOutput(where, {streams = 0, sink = null} = {}, previous = null, deviceName = null) {
    if (where === OUTPUT_REMOTE)
        return {kind: KIND.REMOTE, name: deviceName || null};
    if (streams === 0 || !sink)    // no longer elsewhere: a previous other device is stale
        return previous?.kind === KIND.REMOTE ? null : previous;
    const kind = outputKind(sink);
    const named = [KIND.BLUETOOTH, KIND.USB, KIND.HDMI, KIND.OTHER].includes(kind);
    return {kind, name: named ? sink.description || null : null};
}

/** The panel shows the output only when it is not the usual built-in speakers. */
export const showOutputInPanel = output => !!output && output.kind !== KIND.SPEAKERS;

/** After changing a player's volume, values it reports are ignored this long (they may be stale). */
export const VOLUME_SETTLE_MS = 1500;

export const acceptReportedVolume = (now, lastSetAt) => !(now - lastSetAt < VOLUME_SETTLE_MS);

// What the card's volume slider controls
export const VOLUME_PLAYER = 'player';   // the player's own (MPRIS) volume – the other device
export const VOLUME_OUTPUT = 'output';   // the local output device, like the system volume slider

/**
 * Target of the card's volume slider, or null to hide it.
 * Always the volume where the music comes out: on another device the player's volume
 * (when it reports one), otherwise the local output device unless mode is 'remote'.
 * @param {string} mode  'always' | 'remote' (setting card-volume)
 */
export function volumeSliderTarget(output, reportedVolume, mode) {
    if (output?.kind === KIND.REMOTE)
        return typeof reportedVolume === 'number' ? VOLUME_PLAYER : null;
    return mode === 'always' ? VOLUME_OUTPUT : null;
}

/**
 * Level to unmute to after a change by hand (key step or swipe) to `volume`: a level set
 * above 0 replaces the one saved by muting; at 0 the saved one stays.
 */
export const restoreAfter = (volume, restore) => (volume > 0 ? null : restore);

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
    return {volume: next, restore: restoreAfter(next, restore)};
}


// ---- volume keys ----

/** X keysyms of the volume keys (the same on every desktop). */
export const KEYSYM = Object.freeze({
    AUDIO_LOWER_VOLUME: 0x1008ff11,
    AUDIO_MUTE: 0x1008ff12,
    AUDIO_RAISE_VOLUME: 0x1008ff13,
});

/** Step of a volume key for playerVolume(): +1 louder, -1 quieter, 0 mute; null for other keys. */
export function volumeKeyStep(keysym) {
    switch (keysym) {
    case KEYSYM.AUDIO_RAISE_VOLUME:
        return 1;
    case KEYSYM.AUDIO_LOWER_VOLUME:
        return -1;
    case KEYSYM.AUDIO_MUTE:
        return 0;
    default:
        return null;
    }
}

/** Whether the volume keys could control this player: it plays on another device and reports a volume. */
export const takesVolumeKeys = player => player?.output === OUTPUT_REMOTE &&
    player.playbackStatus === 'Playing' && typeof player.volume === 'number';

/**
 * Player whose own volume the volume keys control instead of this computer, or null: the keys
 * stay with this computer (also when turned off: setting volume-keys-remote).
 * The selected player (the one in the panel) when it plays on another device. Otherwise
 * another player that plays elsewhere – but only while neither the selected player nor any
 * other player plays on this computer, so the keys never leave sound that is heard here.
 */
export function volumeKeyPlayer(players, selected, enabled) {
    if (!enabled)
        return null;
    if (takesVolumeKeys(selected))
        return selected;
    const playsHere = p => p?.playbackStatus === 'Playing' && p.output !== OUTPUT_REMOTE;
    if (playsHere(selected) || players.some(playsHere))
        return null;
    return players.find(takesVolumeKeys) ?? null;
}

/** Volume (0..1) after a continuous change, e.g. a touchpad swipe; rounded to 1 %. */
export const adjustedVolume = (current, delta) =>
    Math.round(Math.min(Math.max((current ?? 0) + delta, 0), 1) * 100) / 100;

/** Number of key presses from silent to full for a step in percent (GNOME: volume-step, Shift: 1). */
export const keySteps = (stepPercent, precise) => 100 / (precise ? 1 : Math.min(Math.max(stepPercent || 6, 1), 100));
