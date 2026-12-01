// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – which player to show (desktop-independent).
//
// Players are plain objects with at least
//   {identity: string, playbackStatus: string, statusTimestamp: number}
// Based on players.js of gnome-mpris-label by Moon-0xff and contributors (GPL-3.0).

const normalizeName = name => (name || '').toLowerCase().replaceAll(' ', '');

/** Parses a comma separated list of player names. */
export function parseNameList(text) {
    return (text || '').split(',').map(normalizeName).filter(name => name);
}

/** True when the player's name is in a comma separated list (case and spaces ignored). */
export function nameInList(list, identity) {
    const name = normalizeName(identity);
    return name !== '' && parseNameList(list).includes(name);
}

/**
 * Applies the allow / ignore lists. The allow list only applies when
 * useAllowList is set and the list is not empty.
 */
export function filterPlayers(players, {ignoreList = '', allowList = '', useAllowList = false} = {}) {
    const allowed = parseNameList(allowList);
    if (useAllowList && allowed.length > 0)
        return players.filter(p => allowed.includes(normalizeName(p.identity)));

    const ignored = parseNameList(ignoreList);
    if (ignored.length > 0)
        return players.filter(p => !ignored.includes(normalizeName(p.identity)));

    return players;
}

export const isPlaying = player => player?.playbackStatus === 'Playing';

function mostRecent(players) {
    let best = players[0];
    for (const player of players) {
        if (player.statusTimestamp > best.statusTimestamp)
            best = player;
    }
    return best;
}

/**
 * Picks the player to show.
 * Manual mode: keep the selected player while it exists, otherwise the most recently changed one.
 * Auto mode: the most recently changed *playing* player; keep the current one when nothing plays.
 */
export function pickPlayer(players, selected, {autoSwitch = false} = {}) {
    if (players.length === 0)
        return null;

    const current = players.includes(selected) ? selected : null;

    if (!autoSwitch)
        return current ?? mostRecent(players);

    const playing = players.filter(isPlaying);
    if (playing.length === 0)
        return current;
    return mostRecent(playing);
}

/**
 * The player after `selected` (wrapping around). In auto mode only playing players
 * are cycled; the caller should then bump the returned player's statusTimestamp so
 * that pickPlayer() keeps it.
 */
export function nextPlayer(players, selected, {autoSwitch = false} = {}) {
    const list = autoSwitch ? players.filter(isPlaying) : players;
    if (list.length < 2)
        return selected;
    const index = list.indexOf(selected);
    return list[(index + 1) % list.length];
}
