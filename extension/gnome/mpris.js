// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – MPRIS access over Gio D-Bus (GNOME adapter).
//
// Exposes players as plain-ish objects the core understands
// ({identity, playbackStatus, statusTimestamp, raw, track, ...}).
// Based on players.js of gnome-mpris-label by Moon-0xff and contributors (GPL-3.0).

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {trackInfo} from '../core/metadata.js';
import {acceptReportedVolume} from '../core/output.js';

const MPRIS_PREFIX = 'org.mpris.MediaPlayer2';
const MPRIS_PATH = '/org/mpris/MediaPlayer2';
const PLAYER_IFACE = 'org.mpris.MediaPlayer2.Player';

const PlayerProxy = Gio.DBusProxy.makeProxyWrapper(`
<node>
    <interface name="org.mpris.MediaPlayer2.Player">
        <method name="PlayPause"/>
        <method name="Play"/>
        <method name="Stop"/>
        <method name="Next"/>
        <method name="Previous"/>
        <method name="Seek"><arg direction="in" type="x" name="Offset"/></method>
        <method name="SetPosition">
            <arg direction="in" type="o" name="TrackId"/>
            <arg direction="in" type="x" name="Position"/>
        </method>
        <property name="CanPlay" type="b" access="read"/>
        <property name="CanPause" type="b" access="read"/>
        <property name="CanGoNext" type="b" access="read"/>
        <property name="CanGoPrevious" type="b" access="read"/>
        <property name="CanSeek" type="b" access="read"/>
        <property name="Rate" type="d" access="read"/>
        <property name="Volume" type="d" access="readwrite"/>
        <property name="Metadata" type="a{sv}" access="read"/>
        <property name="PlaybackStatus" type="s" access="read"/>
    </interface>
</node>`);

// Optional extra interface of players that know where they play (e.g. Home Bar),
// see HACKING.md "Other sources". Players without it simply leave the values empty.
const DeckProxy = Gio.DBusProxy.makeProxyWrapper(`
<node>
    <interface name="io.github.alexschmitz222.MediaDeck1">
        <property name="DeviceName" type="s" access="read"/>
        <property name="Remote" type="b" access="read"/>
    </interface>
</node>`);

const AppProxy = Gio.DBusProxy.makeProxyWrapper(`
<node>
    <interface name="org.mpris.MediaPlayer2">
        <method name="Raise"/>
        <property name="CanRaise" type="b" access="read"/>
        <property name="DesktopEntry" type="s" access="read"/>
        <property name="Identity" type="s" access="read"/>
    </interface>
</node>`);

function unpackMetadata(metadata) {
    const raw = {};
    for (const [key, variant] of Object.entries(metadata ?? {})) {
        try {
            raw[key] = variant instanceof GLib.Variant ? variant.recursiveUnpack() : variant;
        } catch {
            // ignore fields with unexpected types
        }
    }
    return raw;
}

export class MprisPlayer {
    /**
     * @param {string} address  bus name, e.g. org.mpris.MediaPlayer2.spotify
     * @param {Function} onChanged  called when properties change
     */
    constructor(address, onChanged) {
        this.address = address;
        this.statusTimestamp = Date.now();
        this.playbackStatus = 'Stopped';
        this.raw = null;
        this.track = trackInfo(null);
        this.identity = '';
        this.desktopEntry = '';
        this.canRaise = false;
        this.windowState = {};   // used by gnome/app.js to toggle the player window
        this.output = 'unknown'; // local / remote / unknown, see core/output.js (set by the indicator)
        this.outputDevice = null;  // {kind, name} for display, see describeOutput()
        this.outputDeclared = false; // output came from the MediaDeck1 interface
        this.volumeRestore = null;
        this.deck = {remote: null, deviceName: null};   // from the MediaDeck1 interface, if any
        this._volumeSetAt = -Infinity;
        this._onChanged = onChanged;
        this._cancellable = new Gio.Cancellable();

        this._proxy = new PlayerProxy(Gio.DBus.session, address, MPRIS_PATH, (proxy, error) => {
            if (error || this._cancellable.is_cancelled())
                return;
            this._propsId = proxy.connect('g-properties-changed', () => this._update());
            this._update();
        }, this._cancellable);

        this._deck = new DeckProxy(Gio.DBus.session, address, MPRIS_PATH, (proxy, error) => {
            if (error || this._cancellable.is_cancelled())
                return;
            this._deckPropsId = proxy.connect('g-properties-changed', () => this._updateDeck());
            this._updateDeck();
        }, this._cancellable);

        this._app = new AppProxy(Gio.DBus.session, address, MPRIS_PATH, (proxy, error) => {
            if (error || this._cancellable.is_cancelled())
                return;
            this.identity = proxy.Identity ?? '';
            this.desktopEntry = proxy.DesktopEntry ?? '';
            this.canRaise = !!proxy.CanRaise;
            this._onChanged?.(this);
        }, this._cancellable);
    }

    _update() {
        this.raw = unpackMetadata(this._proxy.Metadata);
        this.track = trackInfo(this.raw);

        const status = this._proxy.PlaybackStatus ?? 'Stopped';
        if (status !== this.playbackStatus) {
            this.playbackStatus = status;
            this.statusTimestamp = Date.now();
        }
        this._onChanged?.(this);
    }

    _updateDeck() {
        const remote = this._deck.Remote;
        const deviceName = this._deck.DeviceName;
        this.deck = {
            remote: typeof remote === 'boolean' ? remote : null,
            deviceName: deviceName || null,
        };
        this._onChanged?.(this);
    }

    get canGoNext() { return !!this._proxy?.CanGoNext; }
    get canGoPrevious() { return !!this._proxy?.CanGoPrevious; }
    get canSeek() { return !!this._proxy?.CanSeek; }
    get rate() { return this._proxy?.Rate || 1; }

    /** MPRIS volume 0..1, or null when the player does not report one. */
    get volume() {
        const volume = this._proxy?.Volume;
        return typeof volume === 'number' && Number.isFinite(volume) ? volume : null;
    }

    setVolume(volume) {
        if (!this._proxy)
            return;
        this._volumeSetAt = Date.now();
        this._proxy.Volume = volume;
        this._proxy.set_cached_property('Volume', new GLib.Variant('d', volume));
    }

    playPause() {
        const p = this._proxy;
        if (p.CanPlay && p.CanPause)
            p.PlayPauseRemote();
        else if (p.CanPlay && p.PlaybackStatus === 'Paused')   // e.g. Plexamp reports CanPause=false while paused
            p.PlayRemote();
        else if (p.PlaybackStatus === 'Playing')
            p.StopRemote();
    }

    next() {
        if (this.canGoNext)
            this._proxy.NextRemote();
    }

    previous() {
        if (this.canGoPrevious)
            this._proxy.PreviousRemote();
    }

    raise() {
        this._app.RaiseRemote();
    }

    /** Seeks to `position` (µs). Uses SetPosition when a track id exists, else a relative Seek. */
    setPosition(position, currentPosition) {
        if (!this.canSeek)
            return;
        if (this.track.trackId)
            this._proxy.SetPositionRemote(this.track.trackId, Math.round(position));
        else if (currentPosition !== null && currentPosition !== undefined)
            this._proxy.SeekRemote(Math.round(position - currentPosition));
    }

    /** Position is not part of PropertiesChanged, so query it explicitly. callback(µs | null) */
    getPosition(callback) {
        Gio.DBus.session.call(
            this.address, MPRIS_PATH, 'org.freedesktop.DBus.Properties', 'Get',
            new GLib.Variant('(ss)', [PLAYER_IFACE, 'Position']),
            new GLib.VariantType('(v)'), Gio.DBusCallFlags.NONE, 1000, this._cancellable,
            (connection, result) => {
                let position = null;
                try {
                    position = Number(connection.call_finish(result).recursiveUnpack()[0]);
                } catch {
                    // cancelled, or the player does not report a position
                }
                if (!this._cancellable.is_cancelled())
                    callback(Number.isFinite(position) ? position : null);
            });
    }

    /**
     * Re-reads PlaybackStatus and Volume from the player. Spotify does not always announce
     * changes (e.g. it reports the wrong status right after start while playing on another
     * device, or a volume changed on that device), so the proxy cache can be stale.
     */
    refreshStatus() {
        Gio.DBus.session.call(
            this.address, MPRIS_PATH, 'org.freedesktop.DBus.Properties', 'GetAll',
            new GLib.Variant('(s)', [PLAYER_IFACE]),
            new GLib.VariantType('(a{sv})'), Gio.DBusCallFlags.NONE, 1000, this._cancellable,
            (connection, result) => {
                let props = null;
                try {
                    [props] = connection.call_finish(result).deepUnpack();
                } catch {
                    // cancelled, or the player went away
                }
                if (this._cancellable.is_cancelled() || !props)
                    return;
                let changed = false;
                const status = props.PlaybackStatus?.deepUnpack();
                if (typeof status === 'string' && status !== this._proxy.PlaybackStatus) {
                    // keep the proxy cache in sync, playPause() reads it as well
                    this._proxy.set_cached_property('PlaybackStatus', props.PlaybackStatus);
                    changed = true;
                }
                const volume = props.Volume?.deepUnpack();
                if (typeof volume === 'number' && volume !== this._proxy.Volume &&
                    acceptReportedVolume(Date.now(), this._volumeSetAt)) {
                    this._proxy.set_cached_property('Volume', props.Volume);
                    changed = true;
                }
                if (changed)
                    this._update();
            });
    }

    destroy() {
        this._cancellable.cancel();
        if (this._propsId) {
            this._proxy.disconnect(this._propsId);
            this._propsId = 0;
        }
        if (this._deckPropsId) {
            this._deck.disconnect(this._deckPropsId);
            this._deckPropsId = 0;
        }
        this._onChanged = null;
    }
}

/** Keeps the list of MPRIS players on the session bus up to date. */
export class MprisWatcher {
    constructor(onChanged) {
        this._players = new Map();   // bus name -> MprisPlayer
        this._onChanged = onChanged;
        this._cancellable = new Gio.Cancellable();
        const changed = () => this._onChanged?.();

        this._subscription = Gio.DBus.session.signal_subscribe(
            'org.freedesktop.DBus', 'org.freedesktop.DBus', 'NameOwnerChanged', '/org/freedesktop/DBus',
            MPRIS_PREFIX, Gio.DBusSignalFlags.MATCH_ARG0_NAMESPACE,
            (_conn, _sender, _path, _iface, _signal, params) => {
                const [name, oldOwner, newOwner] = params.deepUnpack();
                if (newOwner && !oldOwner)
                    this._add(name, changed);
                else if (oldOwner && !newOwner)
                    this._remove(name);
                changed();
            });

        Gio.DBus.session.call(
            'org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'ListNames',
            null, new GLib.VariantType('(as)'), Gio.DBusCallFlags.NONE, -1, this._cancellable,
            (connection, result) => {
                try {
                    const [names] = connection.call_finish(result).deepUnpack();
                    names.filter(n => n.startsWith(`${MPRIS_PREFIX}.`)).forEach(n => this._add(n, changed));
                    changed();
                } catch (e) {
                    if (!e.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                        console.warn(`Media Deck: listing MPRIS players failed: ${e.message}`);
                }
            });
    }

    _add(name, changed) {
        if (!this._players.has(name))
            this._players.set(name, new MprisPlayer(name, changed));
    }

    _remove(name) {
        this._players.get(name)?.destroy();
        this._players.delete(name);
    }

    /** All known players, in discovery order. */
    get players() {
        return [...this._players.values()];
    }

    destroy() {
        this._cancellable.cancel();
        Gio.DBus.session.signal_unsubscribe(this._subscription);
        for (const player of this._players.values())
            player.destroy();
        this._players.clear();
        this._onChanged = null;
    }
}
