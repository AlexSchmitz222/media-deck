// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – panel label text (desktop-independent).
//
// Based on label.js of gnome-mpris-label by Moon-0xff and contributors (GPL-3.0).

import {albumIsRedundant, fieldText, trackInfo} from './metadata.js';

const REGEX_CONTROL_CHARS = /[.?*+^$[\]\\(){}|-]/g;

/** Removes characters from the filter list that would break the filter regex. */
export function sanitizeFilterList(list) {
    return (list || '').replace(REGEX_CONTROL_CHARS, '');
}

/**
 * Removes segments that contain one of the filter words. A segment is a part
 * enclosed in parentheses / square brackets, or the rest of the string after a hyphen:
 *   "Song (2011 Remaster)" -> "Song",  "Song - Live at X" -> "Song"
 */
export function filterSegments(text, filterList) {
    const words = sanitizeFilterList(filterList).split(',').map(w => w.trim()).filter(w => w);
    if (words.length === 0)
        return text;
    const regex = new RegExp(`\\s*(?:-|\\(|\\[)[^-\\(\\[]*(?:${words.join('|')}).*(?:$|\\)|\\])`, 'gi');
    return text.replace(regex, '');
}

/** Cuts text to maxLength, preferably at a space, and appends "...". */
export function truncate(text, maxLength) {
    if (text.length <= maxLength)
        return text;
    const cut = text.substring(0, maxLength);
    const lastSpace = cut.lastIndexOf(' ');
    return `${cut.substring(0, lastSpace === -1 ? cut.length : lastSpace)}...`;
}

function formatField(text, {filterList, maxLength}) {
    if (!text || text.includes('xesam:') || text.includes('mpris:'))
        return '';
    text = text.replace(/ \| /g, ' / ');
    text = filterSegments(text, filterList);
    return truncate(text, maxLength);
}

export const DEFAULT_LABEL_OPTIONS = Object.freeze({
    fields: ['xesam:artist', 'xesam:album', 'xesam:title'],
    divider: ' | ',
    maxLength: 30,
    filterList: 'remaster,remix,featuring,live',
    placeholder: '＿',
    removeWhenPaused: false,
    removeDelaySeconds: 3,
    hideRedundantAlbum: true,
});

/**
 * Builds the label shown in the panel.
 *
 * @param {object} state
 * @param {object|null} state.raw          unpacked MPRIS metadata of the selected player
 * @param {string} state.playbackStatus    'Playing' | 'Paused' | 'Stopped'
 * @param {number} state.statusTimestamp   ms, when playbackStatus last changed
 * @param {number} state.now               ms
 * @param {boolean} state.otherPlayerPlaying  another (not selected) player is playing
 * @param {object} options                 see DEFAULT_LABEL_OPTIONS
 */
export function buildLabel(state, options = {}) {
    const opts = {...DEFAULT_LABEL_OPTIONS, ...options};
    const playing = state.playbackStatus === 'Playing';

    // the placeholder hints that another player is active
    const placeholder = state.otherPlayerPlaying && !playing ? opts.placeholder : '';

    if (opts.removeWhenPaused && !playing &&
        state.statusTimestamp + opts.removeDelaySeconds * 1000 <= state.now)
        return placeholder;

    if (!state.raw)
        return placeholder;

    const skipAlbum = opts.hideRedundantAlbum && albumIsRedundant(trackInfo(state.raw));
    const parts = opts.fields
        .filter(field => field && !(skipAlbum && field === 'xesam:album'))
        .map(field => formatField(fieldText(state.raw, field), opts))
        .filter(text => text.length > 0);

    return parts.length > 0 ? parts.join(opts.divider) : placeholder;
}
