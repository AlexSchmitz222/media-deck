// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – volume helpers (desktop-independent).
//
// Based on extension.js of gnome-mpris-label by Moon-0xff and contributors (GPL-3.0).

export const VOLUME_STEPS = 30;

/** New raw volume after `step` steps (may be fractional), clamped to 0..max. */
export function nextVolume(current, max, step) {
    return Math.round(Math.min(Math.max(current + (max / VOLUME_STEPS) * step, 0), max));
}

/** Symbolic icon name for a volume ratio (0..1). */
export function volumeIconName(ratio) {
    if (ratio <= 0)
        return 'audio-volume-muted-symbolic';
    if (ratio < 0.33)
        return 'audio-volume-low-symbolic';
    if (ratio < 0.67)
        return 'audio-volume-medium-symbolic';
    return 'audio-volume-high-symbolic';
}

function escapeRegex(text) {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Indices of the audio streams that belong to a player, matched by name.
 * Exact (case-insensitive) matches win; otherwise one name containing the other.
 */
export function matchStreams(streamNames, identity) {
    if (!identity)
        return [];
    const id = identity.toLowerCase();
    const exact = [];
    streamNames.forEach((name, i) => {
        if (name && name.toLowerCase() === id)
            exact.push(i);
    });
    if (exact.length > 0)
        return exact;

    const idPattern = new RegExp(escapeRegex(identity), 'i');
    const partial = [];
    streamNames.forEach((name, i) => {
        if (name && (idPattern.test(name) || new RegExp(escapeRegex(name), 'i').test(identity)))
            partial.push(i);
    });
    return partial;
}
