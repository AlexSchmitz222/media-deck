// SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';

import {albumIsRedundant, fieldText, subtitle, trackInfo, NO_TRACK} from '../extension/core/metadata.js';
import {buildLabel, filterSegments, sanitizeFilterList, truncate} from '../extension/core/label.js';
import {filterPlayers, nextPlayer, pickPlayer} from '../extension/core/selection.js';
import {PositionTracker, formatRemaining, formatTime, progressFraction} from '../extension/core/progress.js';
import {BUTTON, ClickResolver, Throttle, clickSettingKey, scrollStep} from '../extension/core/input.js';
import {matchStreams, nextVolume, volumeIconName} from '../extension/core/volume.js';

const RAW = {
    'xesam:title': 'Map of the Problematique',
    'xesam:artist': ['Muse', 'Someone'],
    'xesam:album': 'Black Holes and Revelations',
    'mpris:artUrl': 'https://example.org/art.jpg',
    'mpris:trackid': '/org/mpris/track/1',
    'mpris:length': 257000000,
};

// ---- metadata ----

test('fieldText takes the first entry of list values', () => {
    assert.equal(fieldText(RAW, 'xesam:artist'), 'Muse');
    assert.equal(fieldText(RAW, 'xesam:title'), 'Map of the Problematique');
    assert.equal(fieldText(RAW, 'xesam:missing'), '');
    assert.equal(fieldText(null, 'xesam:title'), '');
    assert.equal(fieldText({'xesam:artist': []}, 'xesam:artist'), '');
});

test('trackInfo normalizes fields and drops the NoTrack id', () => {
    const track = trackInfo(RAW);
    assert.equal(track.length, 257000000);
    assert.equal(track.trackId, '/org/mpris/track/1');
    assert.equal(trackInfo({...RAW, 'mpris:trackid': NO_TRACK}).trackId, '');
    assert.equal(trackInfo({...RAW, 'mpris:length': -1}).length, 0);
    assert.equal(trackInfo({}).length, 0);
});

test('albumIsRedundant: artist, title and "- Single" suffix', () => {
    assert.equal(albumIsRedundant({album: 'Song', artist: 'Artist', title: 'Song'}), true);
    assert.equal(albumIsRedundant({album: 'Song - Single', artist: 'Artist', title: 'Song'}), true);
    assert.equal(albumIsRedundant({album: 'Song (Single)', artist: 'Artist', title: 'song'}), true);
    assert.equal(albumIsRedundant({album: ' Channel ', artist: 'channel', title: 'Video'}), true);
    assert.equal(albumIsRedundant({album: 'Real Album', artist: 'Artist', title: 'Song'}), false);
    assert.equal(albumIsRedundant({album: '', artist: '', title: ''}), false);
});

test('subtitle joins artist and album, hiding duplicates when asked', () => {
    assert.equal(subtitle({artist: 'A', album: 'B', title: 'T'}), 'A — B');
    assert.equal(subtitle({artist: 'A', album: 'A', title: 'T'}), 'A');
    assert.equal(subtitle({artist: 'A', album: 'A', title: 'T'}, {hideRedundantAlbum: false}), 'A — A');
    assert.equal(subtitle({artist: '', album: 'B', title: 'T'}), 'B');
});

// ---- label ----

test('filterSegments removes bracketed and hyphenated segments with filter words', () => {
    assert.equal(filterSegments('Song (2011 Remaster)', 'remaster,live'), 'Song');
    assert.equal(filterSegments('Song - Live at Wembley', 'remaster,live'), 'Song');
    assert.equal(filterSegments('Song [Remix]', 'remix'), 'Song');
    assert.equal(filterSegments('Hyphen-ated Song', 'live'), 'Hyphen-ated Song');
    assert.equal(filterSegments('Song (Live)', ''), 'Song (Live)');
    // every comma separated word is used, not just the first two
    assert.equal(filterSegments('Song (feat. X)', 'remaster,live,feat'), 'Song');
});

test('sanitizeFilterList strips regex control characters', () => {
    assert.equal(sanitizeFilterList('re(master),li.ve'), 'remaster,live');
});

test('truncate cuts at a space', () => {
    assert.equal(truncate('short', 10), 'short');
    assert.equal(truncate('a long title here', 10), 'a long...');
    assert.equal(truncate('averyverylongword', 5), 'avery...');
});

const state = (extra = {}) => ({
    raw: RAW, playbackStatus: 'Playing', statusTimestamp: 0, now: 10000, otherPlayerPlaying: false, ...extra,
});

test('buildLabel joins fields with the divider', () => {
    assert.equal(buildLabel(state(), {fields: ['xesam:artist', 'xesam:title', '']}), 'Muse | Map of the Problematique');
    assert.equal(buildLabel(state(), {fields: ['xesam:title'], maxLength: 10}), 'Map of...');
});

test('buildLabel hides a redundant album', () => {
    const raw = {...RAW, 'xesam:album': 'Muse'};
    const fields = ['xesam:artist', 'xesam:album', 'xesam:title'];
    assert.equal(buildLabel(state({raw}), {fields}), 'Muse | Map of the Problematique');
    assert.equal(buildLabel(state({raw}), {fields, hideRedundantAlbum: false}), 'Muse | Muse | Map of the Problematique');
});

test('buildLabel placeholder and hide-when-paused', () => {
    const opts = {removeWhenPaused: true, removeDelaySeconds: 3, placeholder: '_'};
    // paused long enough, another player plays -> placeholder
    assert.equal(buildLabel(state({playbackStatus: 'Paused', otherPlayerPlaying: true}), opts), '_');
    // paused long enough, nothing else plays -> empty
    assert.equal(buildLabel(state({playbackStatus: 'Paused'}), opts), '');
    // paused only shortly -> still shows text
    assert.notEqual(buildLabel(state({playbackStatus: 'Paused', statusTimestamp: 9000}), opts), '');
    // no metadata
    assert.equal(buildLabel(state({raw: null})), '');
});

// ---- selection ----

const P = (identity, playbackStatus, statusTimestamp) => ({identity, playbackStatus, statusTimestamp});

test('filterPlayers: allow list wins, otherwise ignore list', () => {
    const players = [P('Spotify'), P('Mozilla Firefox'), P('VLC media player')];
    assert.deepEqual(filterPlayers(players, {ignoreList: 'mozilla firefox'}).map(p => p.identity), ['Spotify', 'VLC media player']);
    assert.deepEqual(filterPlayers(players, {allowList: 'spotify', useAllowList: true}).map(p => p.identity), ['Spotify']);
    assert.equal(filterPlayers(players, {allowList: 'spotify'}).length, 3);
    assert.equal(filterPlayers(players, {useAllowList: true}).length, 3);
});

test('pickPlayer: manual mode keeps the selection', () => {
    const a = P('A', 'Paused', 5), b = P('B', 'Playing', 9);
    assert.equal(pickPlayer([a, b], a), a);
    assert.equal(pickPlayer([a, b], null), b);
    assert.equal(pickPlayer([], a), null);
    assert.equal(pickPlayer([b], a), b);   // selected player vanished
});

test('pickPlayer: auto mode follows the most recent playing player', () => {
    const a = P('A', 'Playing', 5), b = P('B', 'Playing', 9), c = P('C', 'Paused', 20);
    assert.equal(pickPlayer([a, b, c], a, {autoSwitch: true}), b);
    assert.equal(pickPlayer([c], c, {autoSwitch: true}), c);   // nothing plays -> keep
});

test('nextPlayer cycles and wraps', () => {
    const a = P('A', 'Playing', 1), b = P('B', 'Paused', 2), c = P('C', 'Playing', 3);
    assert.equal(nextPlayer([a, b, c], a), b);
    assert.equal(nextPlayer([a, b, c], c), a);
    assert.equal(nextPlayer([a, b, c], a, {autoSwitch: true}), c);   // skips paused b
    assert.equal(nextPlayer([a], a), a);
});

// ---- progress ----

test('formatTime / formatRemaining', () => {
    assert.equal(formatTime(0), '0:00');
    assert.equal(formatTime(83e6), '1:23');
    assert.equal(formatTime(3723e6), '1:02:03');
    assert.equal(formatTime(-5), '0:00');
    assert.equal(formatRemaining(83e6, 217e6), '-2:14');
});

test('PositionTracker extrapolates while playing and clamps to length', () => {
    const t = new PositionTracker();
    assert.equal(t.current(0), null);
    t.set(10e6, 1000);
    assert.equal(t.current(2e6 + 1000, {playing: true}), 12e6);
    assert.equal(t.current(2e6 + 1000, {playing: false}), 10e6);
    assert.equal(t.current(100e6, {playing: true, length: 20e6}), 20e6);
    t.reset();
    assert.equal(t.known, false);
});

test('progressFraction', () => {
    assert.equal(progressFraction(5, 10), 0.5);
    assert.equal(progressFraction(15, 10), 1);
    assert.equal(progressFraction(5, 0), 0);
    assert.equal(progressFraction(null, 10), 0);
});

// ---- input ----

test('clickSettingKey maps buttons to settings keys', () => {
    assert.equal(clickSettingKey(BUTTON.PRIMARY, false), 'left-click-action');
    assert.equal(clickSettingKey(BUTTON.SECONDARY, true), 'right-double-click-action');
    assert.equal(clickSettingKey(BUTTON.FORWARD, false), 'thumb-forward-action');
    assert.equal(clickSettingKey(42, false), null);
});

function fakeTimer() {
    const timers = new Map();
    let id = 0;
    return {
        set(cb, _ms) { timers.set(++id, cb); return id; },
        clear(t) { timers.delete(t); },
        fireAll() { for (const [t, cb] of [...timers]) { timers.delete(t); cb(); } },
        get size() { return timers.size; },
    };
}

test('ClickResolver: immediate without double clicks', () => {
    const fired = [];
    const r = new ClickResolver({timer: fakeTimer()});
    r.click(1, {doubleClicks: false, delayMs: 400}, (b, d) => fired.push([b, d]));
    assert.deepEqual(fired, [[1, false]]);
});

test('ClickResolver: single vs double click', () => {
    let now = 0;
    const timer = fakeTimer();
    const fired = [];
    const r = new ClickResolver({timer, now: () => now});
    const fire = (b, d) => fired.push([b, d]);
    const opts = {doubleClicks: true, delayMs: 400};

    r.click(1, opts, fire);
    assert.equal(fired.length, 0);
    timer.fireAll();
    assert.deepEqual(fired, [[1, false]]);

    now = 1000;
    r.click(1, opts, fire);
    now = 1200;
    r.click(1, opts, fire);
    assert.deepEqual(fired.at(-1), [1, true]);
    assert.equal(timer.size, 0);

    // a third click starts over instead of being another double click
    now = 1300;
    r.click(1, opts, fire);
    assert.equal(fired.length, 2);
    assert.equal(timer.size, 1);
});

test('scrollStep and Throttle', () => {
    assert.equal(scrollStep('up'), 1);
    assert.equal(scrollStep('down'), -1);
    assert.equal(scrollStep('smooth', 0.3), -0.3);
    assert.equal(scrollStep('smooth', -5), 1);
    assert.equal(scrollStep('left'), 0);

    let now = 0;
    const throttle = new Throttle(() => now);
    assert.equal(throttle.pass(100), true);
    now = 50;
    assert.equal(throttle.pass(100), false);
    now = 150;
    assert.equal(throttle.pass(100), true);
});

// ---- volume ----

test('nextVolume and volumeIconName', () => {
    assert.equal(nextVolume(0, 300, 1), 10);
    assert.equal(nextVolume(295, 300, 1), 300);
    assert.equal(nextVolume(5, 300, -1), 0);
    assert.equal(volumeIconName(0), 'audio-volume-muted-symbolic');
    assert.equal(volumeIconName(0.5), 'audio-volume-medium-symbolic');
    assert.equal(volumeIconName(1), 'audio-volume-high-symbolic');
});

test('matchStreams prefers exact names and escapes regex characters', () => {
    assert.deepEqual(matchStreams(['Firefox', 'Spotify', 'spotify'], 'Spotify'), [1, 2]);
    assert.deepEqual(matchStreams(['Mozilla Firefox', 'VLC'], 'Firefox'), [0]);
    assert.deepEqual(matchStreams(['C++ Player (beta)'], 'C++ Player (beta) 2'), [0]);
    assert.deepEqual(matchStreams(['VLC'], ''), []);
});
