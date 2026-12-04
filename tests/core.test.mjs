// SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';

import {albumIsRedundant, fieldText, subtitle, trackInfo, NO_TRACK} from '../extension/core/metadata.js';
import {buildLabel, filterSegments, sanitizeFilterList, truncate} from '../extension/core/label.js';
import {filterPlayers, nextPlayer, pickPlayer} from '../extension/core/selection.js';
import {PositionTracker, formatRemaining, formatTime, progressFraction} from '../extension/core/progress.js';
import {BUTTON, ClickResolver, Throttle, clickAction, clickSettingKey, scrollStep} from '../extension/core/input.js';
import {matchStreams, nextVolume, volumeIconName} from '../extension/core/volume.js';
import {KEYSYM, KIND, OUTPUT_LOCAL, OUTPUT_REMOTE, OUTPUT_UNKNOWN, VOLUME_OUTPUT, VOLUME_PLAYER, VOLUME_SETTLE_MS, acceptReportedVolume, declaredOutput, restoreAfter, describeOutput, volumeSliderTarget, volumeKeyPlayer, volumeKeyStep, keySteps, adjustedVolume, outputIcon, outputKind, playbackOutput, playerVolume, showOutputInPanel} from '../extension/core/output.js';
import {deckActions, isDeckActivate} from '../extension/core/actions.js';
import {nameInList} from '../extension/core/selection.js';
import {_, catalogTranslator, parseMo, setTranslator} from '../extension/core/i18n.js';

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

// ---- output (playing on another device) ----

const playingFor = (ms, extra) => ({playing: true, playingForMs: ms, streams: 0, outputActive: false, ...extra});

test('playbackOutput: own stream on a running output is local', () => {
    assert.equal(playbackOutput(OUTPUT_REMOTE, playingFor(100, {streams: 1, outputActive: true})), OUTPUT_LOCAL);
});

test('playbackOutput: no local audio counts only after the grace period', () => {
    assert.equal(playbackOutput(undefined, playingFor(1000)), OUTPUT_UNKNOWN);
    assert.equal(playbackOutput(OUTPUT_LOCAL, playingFor(1000)), OUTPUT_LOCAL);
    assert.equal(playbackOutput(OUTPUT_LOCAL, playingFor(5000)), OUTPUT_REMOTE);
});

test('playbackOutput: a corked stream while nothing is audible is remote (switched to Connect)', () => {
    assert.equal(playbackOutput(OUTPUT_LOCAL, playingFor(5000, {streams: 1, outputActive: false})), OUTPUT_REMOTE);
});

test('playbackOutput: other apps playing do not make a player without stream local', () => {
    assert.equal(playbackOutput(OUTPUT_UNKNOWN, playingFor(5000, {outputActive: true})), OUTPUT_REMOTE);
});

test('playbackOutput: paused keeps the last verdict', () => {
    const paused = {playing: false, playingForMs: 60000, streams: 0, outputActive: false};
    assert.equal(playbackOutput(OUTPUT_REMOTE, paused), OUTPUT_REMOTE);
    assert.equal(playbackOutput(OUTPUT_LOCAL, paused), OUTPUT_LOCAL);
    assert.equal(playbackOutput(undefined, paused), OUTPUT_UNKNOWN);
});

test('playerVolume steps, clamps and toggles mute with restore', () => {
    assert.deepEqual(playerVolume(0.5, 3), {volume: 0.6, restore: null});
    assert.deepEqual(playerVolume(0.99, 1), {volume: 1, restore: null});
    assert.deepEqual(playerVolume(0.01, -1), {volume: 0, restore: null});
    const muted = playerVolume(0.4, 0);
    assert.deepEqual(muted, {volume: 0, restore: 0.4});
    assert.deepEqual(playerVolume(0, 0, muted.restore), {volume: 0.4, restore: null});
    assert.deepEqual(playerVolume(0, 0, null), {volume: 0.5, restore: null});
    // steps after muting: at 0 the saved level stays, a level above 0 replaces it
    assert.deepEqual(playerVolume(0, -1, 0.4), {volume: 0, restore: 0.4});
    assert.deepEqual(playerVolume(0, 3, 0.4), {volume: 0.1, restore: null});
    assert.equal(restoreAfter(0.3, 0.4), null);
    assert.equal(restoreAfter(0, 0.4), 0.4);
});

test('nameInList ignores case and spaces', () => {
    assert.equal(nameInList('spotify, Google Chrome', 'Spotify'), true);
    assert.equal(nameInList('spotify, Google Chrome', 'googlechrome'), true);
    assert.equal(nameInList('spotify', 'VLC'), false);
    assert.equal(nameInList('', 'Spotify'), false);
    assert.equal(nameInList('spotify', ''), false);
});

// ---- click actions with and without custom controls ----

test('clickAction without custom controls: left/right open the pop-up, others do nothing', () => {
    const readSetting = () => 'play-pause';
    assert.equal(clickAction(BUTTON.PRIMARY, false, {custom: false, readSetting}), 'open-menu');
    assert.equal(clickAction(BUTTON.SECONDARY, false, {custom: false, readSetting}), 'open-menu');
    assert.equal(clickAction(BUTTON.MIDDLE, false, {custom: false, readSetting}), 'none');
    assert.equal(clickAction(BUTTON.FORWARD, false, {custom: false, readSetting}), 'none');
});

test('clickAction with custom controls reads the bound setting', () => {
    const settings = {'middle-click-action': 'play-pause', 'left-double-click-action': 'next-track'};
    const readSetting = key => settings[key];
    assert.equal(clickAction(BUTTON.MIDDLE, false, {custom: true, readSetting}), 'play-pause');
    assert.equal(clickAction(BUTTON.PRIMARY, true, {custom: true, readSetting}), 'next-track');
    assert.equal(clickAction(42, false, {custom: true, readSetting}), 'none');
});

// ---- output kinds ----

test('outputKind recognizes speakers, jack, Bluetooth, HDMI and USB', () => {
    const analog = 'alsa_output.pci-0000_c1_00.6.analog-stereo';
    assert.equal(outputKind({name: analog, port: 'analog-output-speaker'}), KIND.SPEAKERS);
    assert.equal(outputKind({name: analog, port: 'analog-output-headphones'}), KIND.HEADPHONES);
    assert.equal(outputKind({name: 'bluez_output.AC_80_0A_12_34_56.1', port: 'headphone-output', formFactor: 'headphone'}), KIND.BLUETOOTH);
    assert.equal(outputKind({name: 'alsa_output.pci-0000_c1_00.1.hdmi-stereo', port: 'hdmi-output-0'}), KIND.HDMI);
    assert.equal(outputKind({name: 'alsa_output.usb-Focusrite_Scarlett-00.analog-stereo', port: 'analog-output'}), KIND.USB);
    assert.equal(outputKind({name: 'something', port: ''}), KIND.OTHER);
    assert.equal(outputKind(), KIND.OTHER);
});

test('every kind has an icon, and remote is not a speaker icon', () => {
    for (const kind of Object.values(KIND))
        assert.ok(outputIcon(kind), kind);
    assert.ok(!outputIcon(KIND.REMOTE).includes('speaker'));
});

test('describeOutput: remote, local with name only where useful, previous kept without stream', () => {
    const bt = {name: 'bluez_output.x.1', port: 'headphone-output', formFactor: 'headphone', description: 'WH-1000XM4'};
    const speakers = {name: 'alsa_output.pci.analog-stereo', port: 'analog-output-speaker', description: 'Speakers'};
    assert.deepEqual(describeOutput(OUTPUT_REMOTE, {streams: 1, sink: speakers}), {kind: KIND.REMOTE, name: null});
    assert.deepEqual(describeOutput(OUTPUT_LOCAL, {streams: 1, sink: bt}), {kind: KIND.BLUETOOTH, name: 'WH-1000XM4'});
    assert.deepEqual(describeOutput(OUTPUT_LOCAL, {streams: 1, sink: speakers}), {kind: KIND.SPEAKERS, name: null});
    const previous = {kind: KIND.BLUETOOTH, name: 'WH-1000XM4'};
    assert.equal(describeOutput(OUTPUT_LOCAL, {streams: 0, sink: speakers}, previous), previous);
    assert.equal(describeOutput(OUTPUT_UNKNOWN, {streams: 0}, {kind: KIND.REMOTE, name: null}), null);
    // declared local again (e.g. Home Bar Remote=false) without a stream yet: drop the other device
    assert.equal(describeOutput(OUTPUT_LOCAL, {streams: 0}, {kind: KIND.REMOTE, name: 'Wohnzimmer'}), null);
});

test('showOutputInPanel hides the usual built-in speakers', () => {
    assert.equal(showOutputInPanel({kind: KIND.SPEAKERS}), false);
    assert.equal(showOutputInPanel({kind: KIND.BLUETOOTH}), true);
    assert.equal(showOutputInPanel({kind: KIND.REMOTE}), true);
    assert.equal(showOutputInPanel(null), false);
});

// ---- volume of the other device ----

test('volumeSliderTarget: other device uses the player volume, otherwise the local output', () => {
    const remote = {kind: KIND.REMOTE};
    assert.equal(volumeSliderTarget(remote, 0.4, 'always'), VOLUME_PLAYER);
    assert.equal(volumeSliderTarget(remote, 0, 'remote'), VOLUME_PLAYER);
    assert.equal(volumeSliderTarget(remote, null, 'always'), null);   // player reports no volume
    assert.equal(volumeSliderTarget({kind: KIND.BLUETOOTH}, 0.4, 'always'), VOLUME_OUTPUT);
    assert.equal(volumeSliderTarget(null, null, 'always'), VOLUME_OUTPUT);
    assert.equal(volumeSliderTarget({kind: KIND.SPEAKERS}, null, 'remote'), null);
});

test('acceptReportedVolume ignores reported values right after a change', () => {
    assert.equal(acceptReportedVolume(10000, 10000 - 200), false);
    assert.equal(acceptReportedVolume(10000, 10000 - VOLUME_SETTLE_MS), true);
    assert.equal(acceptReportedVolume(10000, -Infinity), true);
});

// ---- players that declare where they play (MediaDeck1 interface, e.g. Home Bar) ----

test('declaredOutput: Remote true/false wins, missing interface says nothing', () => {
    assert.equal(declaredOutput({remote: true, deviceName: 'Wohnzimmer'}), OUTPUT_REMOTE);
    assert.equal(declaredOutput({remote: false, deviceName: null}), OUTPUT_LOCAL);
    assert.equal(declaredOutput({remote: null, deviceName: null}), null);
    assert.equal(declaredOutput(undefined), null);
});

test('describeOutput names the other device when the player reports it', () => {
    assert.deepEqual(describeOutput(OUTPUT_REMOTE, {}, null, 'Wohnzimmer'), {kind: KIND.REMOTE, name: 'Wohnzimmer'});
    assert.deepEqual(describeOutput(OUTPUT_REMOTE, {}, null, ''), {kind: KIND.REMOTE, name: null});
});

// ---- language selection ----

// Minimal GNU .mo writer (same layout as tools/i18n.py write_mo): header, key and value tables, strings
function buildMo(messages) {
    const pairs = Object.entries(messages).map(([k, v]) => [Buffer.from(k), Buffer.from(v)]).sort((a, b) => Buffer.compare(a[0], b[0]));
    const n = pairs.length, keysAt = 28, valuesAt = keysAt + n * 8;
    let offset = valuesAt + n * 8;
    const table = [], blobs = [];
    for (const index of [0, 1]) {
        for (const pair of pairs) {
            table.push(pair[index].length, offset);
            blobs.push(pair[index], Buffer.alloc(1));
            offset += pair[index].length + 1;
        }
    }
    const head = Buffer.alloc(valuesAt + n * 8);
    [0x950412de, 0, n, keysAt, valuesAt, 0, 0, ...table].forEach((v, i) => head.writeUInt32LE(v, i * 4));
    return Buffer.concat([head, ...blobs]);
}

test('parseMo reads GNU .mo catalogs, and the translator falls back to English', () => {
    const mo = buildMo({'': 'Content-Type: text/plain; charset=UTF-8\n', 'Volume': 'Lautstärke', 'Play': 'Abspielen'});
    const catalog = parseMo(new Uint8Array(mo));
    assert.equal(catalog.get('Volume'), 'Lautstärke');
    assert.equal(catalog.has(''), false);
    const translate = catalogTranslator(catalog);
    assert.equal(translate('Play'), 'Abspielen');
    assert.equal(translate('Unknown'), 'Unknown');
});

test('_() uses the installed translator and resets to English', () => {
    setTranslator(s => `<${s}>`);
    assert.equal(_('Play'), '<Play>');
    setTranslator();
    assert.equal(_('Play'), 'Play');
});

test('parseMo rejects other files', () => {
    assert.throws(() => parseMo(new Uint8Array(32)), /not a .mo file/);
});

// ---- volume keys ----

test('volumeKeyStep maps the volume keys and ignores others', () => {
    assert.equal(volumeKeyStep(KEYSYM.AUDIO_RAISE_VOLUME), 1);
    assert.equal(volumeKeyStep(KEYSYM.AUDIO_LOWER_VOLUME), -1);
    assert.equal(volumeKeyStep(KEYSYM.AUDIO_MUTE), 0);
    assert.equal(volumeKeyStep(0x61), null);
});

test('volumeKeyPlayer: only a player playing elsewhere with a volume, selected first, and only when enabled', () => {
    const remote = {output: OUTPUT_REMOTE, playbackStatus: 'Playing', volume: 0.4};
    const remote2 = {...remote, volume: 0.7};
    const paused = {...remote, playbackStatus: 'Paused'};
    const noVolume = {...remote, volume: null};
    const local = {output: OUTPUT_LOCAL, playbackStatus: 'Playing', volume: 1};
    const localPaused = {...local, playbackStatus: 'Paused'};
    assert.equal(volumeKeyPlayer([remote, remote2], remote2, true), remote2);
    assert.equal(volumeKeyPlayer([localPaused, remote], localPaused, true), remote);
    assert.equal(volumeKeyPlayer([remote], null, true), remote);
    assert.equal(volumeKeyPlayer([paused, noVolume, localPaused], null, true), null);
    assert.equal(volumeKeyPlayer([remote], remote, false), null);
});

test('volumeKeyPlayer: sound heard on this computer keeps the keys here', () => {
    const remote = {output: OUTPUT_REMOTE, playbackStatus: 'Playing', volume: 0.4};
    const local = {output: OUTPUT_LOCAL, playbackStatus: 'Playing', volume: 1};
    const unknown = {output: OUTPUT_UNKNOWN, playbackStatus: 'Playing', volume: 1};
    // someone else plays on the speaker while a video plays here
    assert.equal(volumeKeyPlayer([local, remote], local, true), null);
    assert.equal(volumeKeyPlayer([remote, local], null, true), null);
    assert.equal(volumeKeyPlayer([remote, unknown], null, true), null);
    // the panel shows the remote player: it is what the user listens to
    assert.equal(volumeKeyPlayer([local, remote], remote, true), remote);
});

test('keySteps follows GNOME\'s volume step, Shift is 1 %', () => {
    assert.equal(keySteps(5, false), 20);
    assert.equal(keySteps(6, true), 100);
    assert.equal(keySteps(0, false), 100 / 6);
    assert.equal(playerVolume(0.5, 1, null, keySteps(5, false)).volume, 0.55);
});

test('adjustedVolume: continuous changes stay within 0..1 in 1 % steps', () => {
    assert.equal(adjustedVolume(0.5, 0.123), 0.62);
    assert.equal(adjustedVolume(0.95, 0.2), 1);
    assert.equal(adjustedVolume(0.05, -0.2), 0);
    assert.equal(adjustedVolume(null, 0.3), 0.3);
});

test('deckActions: volume to adjust, player controls and the pop-up to activate', () => {
    assert.deepEqual(deckActions().map(([id, kind]) => `${kind} ${id}`), [
        'adjust volume', 'activate play-pause', 'activate next', 'activate previous', 'activate open-popup']);
    assert.equal(isDeckActivate('next'), true);
    assert.equal(isDeckActivate('volume'), false);
    assert.equal(isDeckActivate('toString'), false);
});
