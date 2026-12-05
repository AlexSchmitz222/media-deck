// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – panel button: label, icon, mouse actions and pop-up (GNOME adapter).
//
// Based on extension.js of gnome-mpris-label by Moon-0xff and contributors (GPL-3.0).

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {buildLabel, sanitizeFilterList} from '../core/label.js';
import {filterPlayers, isPlaying, nameInList, nextPlayer, pickPlayer} from '../core/selection.js';
import {OUTPUT_LOCAL, OUTPUT_UNKNOWN, declaredOutput, volumeKeyPlayer, describeOutput, outputIcon, playbackOutput, showOutputInPanel} from '../core/output.js';
import {ClickResolver, Throttle, clickAction, scrollStep} from '../core/input.js';
import {_} from '../core/i18n.js';
import {activatePlayer, playerIcon} from './app.js';
import {adjustRemoteVolume, changeRemoteVolume, changeVolume, localAudio} from './volume.js';
import {NowPlayingItem} from './nowPlaying.js';
import {addMenuHeader, headerRow} from './settingsButton.js';
import {localArtUri} from './art.js';
import {icon as namedIcon} from './icons.js';

export const STATUS_AREA_ROLE = 'media-deck';

// settings that require the panel icon to be rebuilt
const ICON_KEYS = ['show-icon', 'use-album', 'symbolic-source-icon', 'album-size', 'album-radius',
    'album-blacklist', 'icon-padding', 'icon-desaturation'];

const STATUS_POLL_MS = 2000;

const glibTimer = {
    set: (callback, ms) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
        callback();
        return GLib.SOURCE_REMOVE;
    }),
    clear: id => GLib.Source.remove(id),
};

const cssUrl = url => url.replaceAll('\\', '\\\\').replaceAll("'", "\\'");

function updateStyle(widget, property, value) {
    const rules = (widget.get_style() || '').split(';').map(s => s.trim())
        .filter(s => s && !s.startsWith(`${property}:`));
    if (value !== null && value !== undefined)
        rules.push(`${property}: ${value}`);
    widget.set_style(rules.length ? `${rules.join('; ')};` : null);
}

export const MediaDeckIndicator = GObject.registerClass(
class MediaDeckIndicator extends PanelMenu.Button {
    /**
     * @param {object} params
     * @param {Gio.Settings} params.settings
     * @param {object} params.extension   the Extension object (for openPreferences)
     * @param {MprisWatcher} params.watcher
     */
    constructor({settings, extension, watcher}) {
        super(0.5, 'Media Deck', false);   // 0.5: pop-up centered below the button
        this._settings = settings;
        this._extension = extension;
        this._watcher = watcher;
        this._player = null;
        this._selected = null;
        this._players = [];
        this._nowPlaying = null;
        this._icon = null;
        this._iconKey = null;
        this._iconVersion = 0;
        this._refreshId = 0;
        this._idleId = 0;
        this._repositionId = 0;
        this._clicks = new ClickResolver({timer: glibTimer});
        this._trackScroll = new Throttle();
        this._statusPoll = new Throttle();

        this._box = new St.BoxLayout({x_align: Clutter.ActorAlign.FILL, reactive: true});
        this.add_child(this._box);
        this._label = new St.Label({text: '', y_align: Clutter.ActorAlign.CENTER});
        this._box.add_child(this._label);
        // where the sound comes out, unless it is the built-in speakers (Bluetooth, another device, …)
        this._outputIcon = new St.Icon({
            style_class: 'system-status-icon media-deck-output-icon',
            y_align: Clutter.ActorAlign.CENTER,
            visible: false,
        });
        this._box.add_child(this._outputIcon);

        this._box.connect('button-press-event', (_actor, event) => this._onClick(event));
        this.connect('scroll-event', (_actor, event) => this._onScroll(event));
        this.menu.connect('open-state-changed', (_menu, open) => {
            // PopupMenuManager can open the menu directly (pointer moves over the button while
            // another panel menu is open), which skips openPopup() and the click handler
            if (open && !this._menuBuilt)
                this._buildMenu();
            if (!open)
                this._menuBuilt = false;
            this._nowPlaying?.setActive(open);
        });
        // name and settings button; not a menu item, so it stays when the menu is rebuilt
        addMenuHeader(this.menu, headerRow('media-deck', 'Media Deck', () => this._openPreferences()));
        this.connect('destroy', () => this._onIndicatorDestroy());

        const s = this._settings;
        s.connectObject(
            'changed::left-padding', () => this._applyPadding(),
            'changed::right-padding', () => this._applyPadding(),
            'changed::font-color', () => this._applyLabelStyle(),
            'changed::extension-place', () => this._reposition(),
            'changed::extension-index', () => this._reposition(),
            'changed::refresh-rate', () => this._startRefreshTimer(),
            'changed::label-filtered-list', () => this._sanitizeFilterList(),
            'changed::remote-detection-players', () => this.queueRefresh(),
            'changed::show-output-icon', () => this.queueRefresh(),
            ...ICON_KEYS.flatMap(key => [`changed::${key}`, () => {
                this._iconVersion++;
                this._applyPadding();
                this.queueRefresh();
            }]),
            this);

        this._applyPadding();
        this._applyLabelStyle();
        Main.panel.addToStatusArea(STATUS_AREA_ROLE, this,
            s.get_int('extension-index'), s.get_string('extension-place'));

        // other extensions may move items around at startup; re-apply our position once
        this._repositionId = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, s.get_int('reposition-delay'), () => {
            this._repositionId = 0;
            this._reposition();
            return GLib.SOURCE_REMOVE;
        });

        this._startRefreshTimer();
        this._refresh();
    }

    // ---- layout ----

    _applyPadding() {
        const iconPlace = this._settings.get_string('show-icon');
        let left = this._settings.get_int('left-padding');
        let right = this._settings.get_int('right-padding');
        if (iconPlace === 'right')
            right = Math.max(0, right - 5);
        else if (iconPlace === 'left')
            left = Math.max(0, left - 5);
        this._box.set_style(`padding-left: ${left}px; padding-right: ${right}px;`);
    }

    _applyLabelStyle() {
        updateStyle(this._label, 'color', this._settings.get_string('font-color') || null);
    }

    _sanitizeFilterList() {
        const list = this._settings.get_string('label-filtered-list');
        const clean = sanitizeFilterList(list);
        if (clean !== list)
            this._settings.set_string('label-filtered-list', clean);
    }

    _reposition() {
        const parent = this.container.get_parent();
        if (!parent)
            return;
        // Move the actor only: addToStatusArea() again would connect its signal handlers
        // once more on every click
        const boxes = {left: Main.panel._leftBox, center: Main.panel._centerBox, right: Main.panel._rightBox};
        const box = boxes[this._settings.get_string('extension-place')] ?? Main.panel._rightBox;
        parent.remove_child(this.container);
        box.insert_child_at_index(this.container, this._settings.get_int('extension-index'));
    }

    // ---- refresh ----

    _startRefreshTimer() {
        if (this._refreshId)
            GLib.Source.remove(this._refreshId);
        this._refreshId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.max(30, this._settings.get_int('refresh-rate')), () => {
            this._refresh();
            return GLib.SOURCE_CONTINUE;
        });
    }

    /** Coalesces bursts of player changes into one refresh. */
    queueRefresh() {
        if (this._destroyed || this._idleId)
            return;
        this._idleId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._idleId = 0;
            this._refresh();
            return GLib.SOURCE_REMOVE;
        });
    }

    _refresh() {
        if (this._destroyed)
            return;
        const s = this._settings;
        const autoSwitch = s.get_boolean('auto-switch-to-most-recent');

        this._players = filterPlayers(this._watcher.players, {
            ignoreList: s.get_string('mpris-sources-blacklist'),
            allowList: s.get_string('mpris-sources-whitelist'),
            useAllowList: s.get_boolean('use-whitelisted-sources-only'),
        });

        if (this._players.length === 0) {
            this._player = this._selected = null;
            if (this.menu.isOpen)
                this.menu.close();
            this.hide();
            return;
        }
        this.show();

        // some players (Spotify) do not announce every status change
        if (this._statusPoll.pass(STATUS_POLL_MS))
            this._players.forEach(p => p.refreshStatus());
        this._updateOutputs();
        this._player = this._selected = pickPlayer(this._players, this._selected, {autoSwitch});
        this._label.text = this._labelText();
        this._updateOutputIcon();
        this._updateIcon();

        if (this.menu.isOpen)
            this._nowPlaying?.update();
    }

    /**
     * Where each player's sound comes out. Players that declare it (MediaDeck1 interface,
     * e.g. Home Bar) are taken at their word; otherwise playback on another device is only
     * guessed for players listed in remote-detection-players.
     */
    _updateOutputs() {
        const list = this._settings.get_string('remote-detection-players');
        const now = Date.now();
        for (const player of this._players) {
            const declared = declaredOutput(player.deck);
            if (!declared && player.outputDeclared) {
                // the player stopped declaring its output: forget it, guess again below
                player.output = OUTPUT_UNKNOWN;
                player.outputDevice = null;
            }
            player.outputDeclared = !!declared;
            const audio = localAudio(player);
            if (!audio && !declared)
                continue;
            if (declared) {
                player.output = declared;
            } else if (nameInList(list, player.identity)) {
                player.output = playbackOutput(player.output, {
                    playing: isPlaying(player),
                    playingForMs: now - player.statusTimestamp,
                    ...audio,
                });
            } else {
                player.output = audio.streams > 0 ? OUTPUT_LOCAL : OUTPUT_UNKNOWN;
            }
            player.outputDevice = describeOutput(player.output, audio ?? {}, player.outputDevice, player.deck.deviceName);
        }
    }

    _updateOutputIcon() {
        const output = this._player?.outputDevice;
        const show = this._settings.get_boolean('show-output-icon') && showOutputInPanel(output) && this._label.text !== '';
        if (show)
            this._outputIcon.gicon = namedIcon(outputIcon(output.kind));
        this._outputIcon.visible = show;
    }

    _labelText() {
        const player = this._player;
        if (!player)
            return '';
        const s = this._settings;
        try {
            return buildLabel({
                raw: player.raw,
                playbackStatus: player.playbackStatus,
                statusTimestamp: player.statusTimestamp,
                now: Date.now(),
                otherPlayerPlaying: this._players.some(p => p !== player && isPlaying(p)),
            }, {
                fields: [s.get_string('first-field'), s.get_string('second-field'), s.get_string('last-field')],
                divider: s.get_string('divider-string'),
                maxLength: s.get_int('max-string-length'),
                filterList: s.get_string('label-filtered-list'),
                placeholder: s.get_string('button-placeholder'),
                removeWhenPaused: s.get_boolean('remove-text-when-paused'),
                removeDelaySeconds: s.get_int('remove-text-paused-delay'),
                hideRedundantAlbum: s.get_boolean('hide-album-if-artist'),
            });
        } catch (e) {
            console.warn(`Media Deck: building the label failed: ${e.message}`);
            return '';
        }
    }

    _updateIcon() {
        const s = this._settings;
        const place = s.get_string('show-icon');
        const text = this._label.text;
        const visible = place && this._player && text !== '' && text !== s.get_string('button-placeholder');
        const useArt = s.get_boolean('use-album') && !nameInList(s.get_string('album-blacklist'), this._player?.identity);
        const artUrl = useArt ? this._player?.track.artUrl : '';

        const key = visible
            ? `${this._iconVersion}|${place}|${this._player.address}|${this._player.identity}|${artUrl}|${Main.panel.height}`
            : null;
        if (key === this._iconKey)
            return;
        this._iconKey = key;

        this._icon?.destroy();
        this._icon = null;
        if (!visible)
            return;

        if (artUrl) {
            const size = Math.floor(Main.panel.height * s.get_int('album-size') / 100);
            const radius = Math.floor(size * s.get_int('album-radius') / 200);
            const base = `border-radius: ${radius}px; width: ${size}px; height: ${size}px; `;
            const art = new St.Bin({style: base});
            this._icon = new St.Bin({y_align: Clutter.ActorAlign.CENTER, child: art});
            localArtUri(artUrl).then(uri => {
                // the player or the settings may have changed while it loaded
                if (uri && !this._destroyed && this._icon?.child === art)
                    art.set_style(`${base}background-image: url('${cssUrl(uri)}'); background-size: cover; background-position: center;`);
            });
        } else {
            this._icon = playerIcon(this._player);
            if (s.get_boolean('symbolic-source-icon'))
                this._icon.set_style('-st-icon-style: symbolic;');
        }

        const padding = `${s.get_int('icon-padding')}px`;
        if (place === 'right') {
            updateStyle(this._label, 'margin-right', padding);
            this._box.add_child(this._icon);
        } else {
            updateStyle(this._label, 'margin-right', null);
            updateStyle(this._icon, 'margin-right', padding);
            this._box.insert_child_at_index(this._icon, 0);
        }

        const desaturation = s.get_int('icon-desaturation');
        if (desaturation > 0)
            this._icon.add_effect(new Clutter.DesaturateEffect({factor: desaturation / 100}));
    }

    // ---- input ----

    vfunc_event(_event) {
        // PanelMenu.Button would toggle the menu on every click; actions decide instead
        return Clutter.EVENT_PROPAGATE;
    }

    _onClick(event) {
        if (this._settings.get_boolean('reposition-on-button-press'))
            this._reposition();

        const custom = this._settings.get_boolean('custom-controls');
        this._clicks.click(event.get_button(), {
            doubleClicks: custom && this._settings.get_boolean('enable-double-clicks'),
            delayMs: this._settings.get_int('double-click-time'),
        }, (button, isDouble) => {
            this._runAction(clickAction(button, isDouble, {
                custom,
                readSetting: key => this._settings.get_string(key),
            }));
        });
        return Clutter.EVENT_STOP;
    }

    _onScroll(event) {
        if (!this._settings.get_boolean('custom-controls'))
            return Clutter.EVENT_PROPAGATE;
        const action = this._settings.get_string('scroll-action');
        if (action === 'none')
            return Clutter.EVENT_STOP;
        if (event.is_pointer_emulated())
            return Clutter.EVENT_PROPAGATE;

        const directions = {
            [Clutter.ScrollDirection.UP]: 'up',
            [Clutter.ScrollDirection.DOWN]: 'down',
            [Clutter.ScrollDirection.SMOOTH]: 'smooth',
        };
        const direction = directions[event.get_scroll_direction()];
        if (!direction)
            return Clutter.EVENT_PROPAGATE;

        const step = scrollStep(direction, direction === 'smooth' ? event.get_scroll_delta()[1] : 0);
        if (step === 0)
            return Clutter.EVENT_STOP;

        if (action === 'volume-controls') {
            changeVolume(this._player, step, this._settings.get_string('volume-control-scheme'));
        } else if (action === 'track-change' && Math.abs(step) >= 0.3 &&
                   this._trackScroll.pass(this._settings.get_int('scroll-delay'))) {
            this._runAction(step > 0 ? 'next-track' : 'prev-track');
        }
        return Clutter.EVENT_STOP;
    }

    _runAction(action) {
        const player = this._player;
        switch (action) {
        case 'play-pause':
            player?.playPause();
            break;
        case 'next-track':
            player?.next();
            break;
        case 'prev-track':
            player?.previous();
            break;
        case 'activate-player':
            if (player)
                activatePlayer(player);
            break;
        case 'open-menu':
            this._buildMenu();
            this.menu.toggle();
            break;
        case 'next-player': {
            const autoSwitch = this._settings.get_boolean('auto-switch-to-most-recent');
            this._selected = nextPlayer(this._players, this._selected, {autoSwitch});
            if (autoSwitch && this._selected)
                this._selected.statusTimestamp = Date.now();
            this._refresh();
            break;
        }
        case 'volume-up':
            changeVolume(player, 1, this._settings.get_string('volume-control-scheme'));
            break;
        case 'volume-down':
            changeVolume(player, -1, this._settings.get_string('volume-control-scheme'));
            break;
        case 'volume-mute':
            changeVolume(player, 0, this._settings.get_string('volume-control-scheme'));
            break;
        }
    }

    /**
     * Volume key (see gnome/volumeKeys.js): taken for a player that plays on another device,
     * unless turned off (setting volume-keys-remote); otherwise left to this computer.
     */
    handleVolumeKey(step, steps) {
        const player = volumeKeyPlayer(this._players, this._player, this._settings.get_boolean('volume-keys-remote'));
        if (!player || !changeRemoteVolume(player, step, steps))
            return false;
        this.queueRefresh();
        return true;
    }

    /**
     * Volume swipe from Quick Actions (gnome/actions.js): changes the volume of a player
     * that plays on another device, like the volume keys. A delta of 0 only asks whether
     * there is one. False = the gesture should change this computer's volume.
     */
    adjustVolume(delta) {
        const player = volumeKeyPlayer(this._players, this._player, this._settings.get_boolean('volume-keys-remote'));
        if (!player)
            return false;
        if (delta === 0)
            return true;
        if (!adjustRemoteVolume(player, delta))
            return false;
        this.queueRefresh();
        return true;
    }

    /**
     * Action from another extension (gnome/actions.js), e.g. a keyboard shortcut of Quick
     * Actions: play-pause, next, previous or open-popup for the player in the panel.
     * False = nothing to act on (no player, or it cannot do that now).
     */
    activateAction(id) {
        const player = this._player;
        if (!player)
            return false;
        switch (id) {
        case 'play-pause':
            player.playPause();
            return true;
        case 'next':
            if (!player.canGoNext)
                return false;
            player.next();
            return true;
        case 'previous':
            if (!player.canGoPrevious)
                return false;
            player.previous();
            return true;
        case 'open-popup':
            if (this.menu.isOpen)
                this.menu.close();
            else
                this.openPopup();
            return true;
        }
        return false;
    }

    /** Re-renders texts after a language change; an open pop-up is rebuilt in place. */
    languageChanged() {
        if (this.menu.isOpen) {
            this._buildMenu();
            this._nowPlaying?.setActive(true);   // the new item missed 'open-state-changed'
        }
        this.queueRefresh();
    }

    // ---- pop-up ----

    /** Opens the pop-up (used by the development hook in extension.js). */
    openPopup() {
        if (this.menu.isOpen || !this._player)
            return;
        this._buildMenu();
        this.menu.open();
    }

    _openPreferences() {
        this.menu.close();
        this._extension.openPreferences();
    }

    _buildMenu() {
        const s = this._settings;
        const autoSwitch = s.get_boolean('auto-switch-to-most-recent');

        this._menuBuilt = true;
        this._nowPlaying = null;
        this.menu.removeAll();

        if (this._player) {
            this._nowPlaying = new NowPlayingItem({
                getPlayer: () => this._player,
                onActivatePlayer: () => {
                    this.menu.close();
                    if (this._player)
                        activatePlayer(this._player);
                },
                settings: s,
            });
            this.menu.addMenuItem(this._nowPlaying);

            // with a single player the selector is redundant (settings: the gear in the header)
            if (s.get_boolean('player-selector-only-multiple') && this._players.length < 2)
                return;
            this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
        }

        if (this._players.length > 0) {
            const current = this._player?.identity || _('None');
            const submenu = new PopupMenu.PopupSubMenuMenuItem(
                (autoSwitch ? _('Automatic · %s') : _('Player: %s')).replace('%s', () => current), true);
            submenu.icon.gicon = namedIcon('multimedia-player-symbolic');
            this.menu.addMenuItem(submenu);

            for (const player of this._players) {
                const item = new PopupMenu.PopupMenuItem(player.identity || player.address);
                item.setOrnament(PopupMenu.Ornament.NONE);
                if (autoSwitch) {
                    item.label.set_style('font-style: italic;');
                    item.opacity = 170;
                }
                if (player === this._player) {
                    item.setOrnament(autoSwitch ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.CHECK);
                    if (!autoSwitch)
                        item.label.set_style('font-weight: bold;');
                }
                item.connect('activate', () => {
                    if (autoSwitch)
                        s.set_boolean('auto-switch-to-most-recent', false);
                    this._selected = player;
                    this._refresh();
                });
                submenu.menu.addMenuItem(item);
            }

            submenu.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
            const auto = new PopupMenu.PopupMenuItem(_('Switch Automatically'));
            auto.setOrnament(autoSwitch ? PopupMenu.Ornament.CHECK : PopupMenu.Ornament.NONE);
            if (autoSwitch)
                auto.label.set_style('font-weight: bold;');
            auto.connect('activate', () => s.set_boolean('auto-switch-to-most-recent', !autoSwitch));
            submenu.menu.addMenuItem(auto);
        }
    }

    // ---- cleanup ----

    // Not named _onDestroy: that would replace PanelMenu.Button's own handler, which then
    // never frees the menu, its pointer and the panel entry.
    _onIndicatorDestroy() {
        this._destroyed = true;
        this._settings.disconnectObject(this);
        this._clicks.cancel();
        for (const id of [this._refreshId, this._idleId, this._repositionId]) {
            if (id)
                GLib.Source.remove(id);
        }
        this._refreshId = this._idleId = this._repositionId = 0;
        this._nowPlaying = null;
        this._player = this._selected = null;
        this._players = [];
    }
});
