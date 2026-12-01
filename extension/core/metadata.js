// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – track metadata helpers (desktop-independent).
//
// Input is plain MPRIS metadata with already unpacked values, e.g.
//   {'xesam:title': 'Song', 'xesam:artist': ['Artist'], 'mpris:length': 215000000}
// The desktop adapter is responsible for unpacking D-Bus variants.

export const NO_TRACK = '/org/mpris/MediaPlayer2/TrackList/NoTrack';

/** Text of a metadata field; for list values (e.g. xesam:artist) the first entry. */
export function fieldText(raw, field) {
    if (!raw || !field || !(field in raw))
        return '';
    let value = raw[field];
    if (Array.isArray(value))
        value = value[0];
    if (value === undefined || value === null)
        return '';
    return String(value);
}

/** Track length in microseconds, 0 when unknown. */
export function trackLength(raw) {
    const value = Number(raw?.['mpris:length'] ?? 0);
    return Number.isFinite(value) && value > 0 ? value : 0;
}

/** Normalized view of the fields the UI needs. */
export function trackInfo(raw) {
    const trackId = fieldText(raw, 'mpris:trackid');
    return {
        title: fieldText(raw, 'xesam:title'),
        artist: fieldText(raw, 'xesam:artist'),
        album: fieldText(raw, 'xesam:album'),
        artUrl: fieldText(raw, 'mpris:artUrl'),
        trackId: trackId === NO_TRACK ? '' : trackId,
        length: trackLength(raw),
    };
}

const normalize = text => (text || '').trim().toLowerCase();
const SINGLE_SUFFIX = /\s*(?:-\s*single|\(single\))$/;

/**
 * True when the album only repeats the artist (e.g. YouTube channel names)
 * or the title (singles, optionally suffixed with "- Single" / "(Single)").
 */
export function albumIsRedundant({album, artist, title}) {
    const normalizedAlbum = normalize(album);
    if (normalizedAlbum.length === 0)
        return false;
    const albumBase = normalizedAlbum.replace(SINGLE_SUFFIX, '');
    return [normalize(artist), normalize(title)].some(other =>
        other.length > 0 && (normalizedAlbum === other || albumBase === other));
}

/** "Artist — Album" line for the Now Playing card. */
export function subtitle(track, {hideRedundantAlbum = true} = {}) {
    const hideAlbum = hideRedundantAlbum && albumIsRedundant(track);
    return [track.artist, hideAlbum ? '' : track.album].filter(text => text).join(' — ');
}
