// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – Now Playing card shown at the top of the pop-up (GNOME adapter).

import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';
import {Slider} from 'resource:///org/gnome/shell/ui/slider.js';

import {subtitle} from '../core/metadata.js';
import {KIND, VOLUME_OUTPUT, VOLUME_PLAYER, outputIcon, takesVolumeKeys, volumeSliderTarget} from '../core/output.js';
import {volumeIconName} from '../core/volume.js';
import {outputVolume, setOutputVolume, showVolumeKeysTarget} from './volume.js';
import {localArtUri} from './art.js';
import {icon as namedIcon} from './icons.js';
import {PositionTracker, formatRemaining, formatTime, progressFraction} from '../core/progress.js';
import {_} from '../core/i18n.js';

/** Name of the device a player plays on, for texts about the volume keys. */
const remoteName = player => player?.deck?.deviceName || _('the other device');

const TICK_MS = 250;            // redraw interval while the pop-up is open
const POLLS_EVERY_TICKS = 4;    // ask the player for its real position once per second

function iconButton(iconName, styleClass, accessibleName, onClick) {
    const icon = new St.Icon({gicon: namedIcon(iconName)});
    const button = new St.Button({
        style_class: styleClass,
        can_focus: true,
        child: icon,
        accessible_name: accessibleName,
        y_align: Clutter.ActorAlign.CENTER,
    });
    button.connect('clicked', onClick);
    return [button, icon];
}

function setEnabled(button, enabled) {
    button.reactive = enabled;
    button.can_focus = enabled;
    button.opacity = enabled ? 255 : 100;
}

/** "Playing on …" line of the card. */
function outputText({kind, name}) {
    switch (kind) {
    case KIND.REMOTE:
        return name ? _('Playing on: %s').replace('%s', () => name) : _('Playing on another device');
    case KIND.SPEAKERS:
        return _('Playing on the speakers');
    case KIND.HEADPHONES:
        return _('Playing on headphones');
    case KIND.BLUETOOTH:
        return name ? _('Playing on %s (Bluetooth)').replace('%s', () => name) : _('Playing via Bluetooth');
    default:
        return name ? _('Playing on %s').replace('%s', () => name) : _('Playing on this computer');
    }
}

const cssUrl = url => url.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
const monotonicUs = () => GLib.get_monotonic_time();

export const NowPlayingItem = GObject.registerClass(
class NowPlayingItem extends PopupMenu.PopupBaseMenuItem {
    /**
     * @param {object} params
     * @param {Function} params.getPlayer       returns the current MprisPlayer (or null)
     * @param {Function} params.onActivatePlayer
     * @param {Gio.Settings} params.settings
     */
    constructor({getPlayer, onActivatePlayer, settings}) {
        super({reactive: false, can_focus: false, style_class: 'media-deck-item'});
        this._getPlayer = getPlayer;
        this._settings = settings;
        this._artUrl = null;
        this._trackKey = null;
        this._tracker = new PositionTracker();
        this._dragging = false;
        this._settingSlider = false;
        this._tickId = 0;
        this._ticks = 0;

        // one wide row: art | text + output + progress | controls + volume | settings
        const card = new St.BoxLayout({style_class: 'media-deck-card', x_expand: true});
        const width = settings.get_int('card-width');
        if (width > 0)
            card.set_style(`width: ${width}px;`);
        this.add_child(card);

        this._art = new St.Bin({style_class: 'media-deck-art'});
        this._artFallback = new St.Icon({gicon: namedIcon('audio-x-generic-symbolic'), style_class: 'media-deck-art-fallback'});
        this._art.set_child(this._artFallback);
        const artButton = new St.Button({
            style_class: 'media-deck-art-button',
            child: this._art,
            y_align: Clutter.ActorAlign.CENTER,
            accessible_name: _('Open player'),
            visible: settings.get_boolean('card-show-art'),
        });
        artButton.connect('clicked', onActivatePlayer);
        card.add_child(artButton);

        const middle = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'media-deck-middle',
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
        });
        card.add_child(middle);

        const textBox = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL, style_class: 'media-deck-text', x_expand: true});
        const header = new St.Button({
            style_class: 'media-deck-header-button',
            can_focus: true,
            x_expand: true,
            child: textBox,
            accessible_name: _('Open player'),
        });
        header.connect('clicked', onActivatePlayer);
        middle.add_child(header);

        this._title = this._label('media-deck-title');
        this._subtitle = this._label('media-deck-subtitle');
        textBox.add_child(this._title);
        textBox.add_child(this._subtitle);

        // where the sound comes out: speakers, headphones, Bluetooth, another device, …
        this._output = new St.BoxLayout({style_class: 'media-deck-output', visible: false});
        this._outputIcon = new St.Icon({style_class: 'media-deck-output-icon'});
        this._outputLabel = new St.Label({y_align: Clutter.ActorAlign.CENTER});
        this._output.add_child(this._outputIcon);
        this._output.add_child(this._outputLabel);
        textBox.add_child(this._output);

        // progress: elapsed | slider | remaining
        this._progressBox = new St.BoxLayout({style_class: 'media-deck-progress', x_expand: true});
        this._elapsed = new St.Label({style_class: 'media-deck-time', y_align: Clutter.ActorAlign.CENTER});
        this._remaining = new St.Label({style_class: 'media-deck-time media-deck-time-remaining', y_align: Clutter.ActorAlign.CENTER});
        this._slider = new Slider(0);
        this._slider.x_expand = true;
        this._slider.y_align = Clutter.ActorAlign.CENTER;
        this._slider.accessible_name = _('Playback position');
        this._progressBox.add_child(this._elapsed);
        this._progressBox.add_child(this._slider);
        this._progressBox.add_child(this._remaining);
        middle.add_child(this._progressBox);

        // volume where the music comes out: the other device (player's MPRIS volume) or the local output
        this._volumeBox = new St.BoxLayout({style_class: 'media-deck-volume', visible: false});
        this._volumeIcon = new St.Icon({style_class: 'media-deck-volume-icon', y_align: Clutter.ActorAlign.CENTER});
        this._volumeSlider = new Slider(0);
        this._volumeSlider.x_expand = true;
        this._volumeSlider.y_align = Clutter.ActorAlign.CENTER;
        this._volumeTarget = null;
        // which device the volume keys control while the music plays elsewhere (volume-keys-remote)
        this._keysButton = new St.Button({
            style_class: 'media-deck-keys-button',
            toggle_mode: true,
            can_focus: true,
            y_align: Clutter.ActorAlign.CENTER,
            child: new St.Icon({gicon: namedIcon('input-keyboard-symbolic')}),
            visible: false,
        });
        this._keysButton.connect('clicked', () => {
            const remote = this._keysButton.checked;
            this._settings.set_boolean('volume-keys-remote', remote);
            showVolumeKeysTarget(remote ? remoteName(this._getPlayer()) : null);
            this._renderKeysButton(this._getPlayer());
        });
        // the switch can also change in the preferences while the pop-up is open
        this._settings.connectObject('changed::volume-keys-remote', () => {
            if (this._volumeTarget === VOLUME_PLAYER)
                this._renderKeysButton(this._getPlayer());
        }, this);
        this._volumeBox.add_child(this._volumeIcon);
        this._volumeBox.add_child(this._volumeSlider);
        this._volumeBox.add_child(this._keysButton);
        this._settingVolume = false;
        this._volumeDragging = false;
        this._volumeSlider.connect('drag-begin', () => {
            this._volumeDragging = true;
        });
        this._volumeSlider.connect('drag-end', () => {
            this._volumeDragging = false;
        });
        this._volumeSlider.connect('notify::value', () => {
            if (this._settingVolume)
                return;
            const value = this._volumeSlider.value;
            if (this._volumeTarget === VOLUME_PLAYER)
                this._getPlayer()?.setVolume(value);
            else if (this._volumeTarget === VOLUME_OUTPUT)
                setOutputVolume(value);
            this._volumeIcon.gicon = namedIcon(volumeIconName(value));
        });

        this._slider.connect('drag-begin', () => {
            this._dragging = true;
        });
        this._slider.connect('drag-end', () => {
            this._dragging = false;
            this._seekToSlider();
        });
        this._slider.connect('notify::value', () => {
            if (this._dragging)
                this._showTimes(this._slider.value * this._length());
            else if (!this._settingSlider)   // keyboard / scroll
                this._seekToSlider();
        });

        // transport buttons
        const controls = new St.BoxLayout({style_class: 'media-deck-controls', x_align: Clutter.ActorAlign.CENTER});
        [this._prev] = iconButton('media-skip-backward-symbolic', 'media-deck-button', _('Previous track'),
            () => this._getPlayer()?.previous());
        [this._playPause, this._playPauseIcon] = iconButton('media-playback-start-symbolic', 'media-deck-button media-deck-play', _('Play or pause'),
            () => this._getPlayer()?.playPause());
        [this._next] = iconButton('media-skip-forward-symbolic', 'media-deck-button', _('Next track'),
            () => this._getPlayer()?.next());
        [this._prev, this._playPause, this._next].forEach(b => controls.add_child(b));

        const right = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            style_class: 'media-deck-right',
            y_align: Clutter.ActorAlign.END,   // volume slider on one line with the progress bar
        });
        right.add_child(controls);
        right.add_child(this._volumeBox);
        card.add_child(right);


        this.connect('destroy', () => this._onDestroy());
        this.update();
    }

    _label(styleClass) {
        const label = new St.Label({style_class: styleClass, x_expand: true});
        label.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        return label;
    }

    _setText(label, text) {
        label.text = text || '';
        label.visible = !!text;
    }

    /** Refreshes text, art and buttons from the current player. */
    update() {
        const player = this._getPlayer();
        const playing = player?.playbackStatus === 'Playing';
        this._playPauseIcon.gicon = namedIcon(playing ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic');
        this._playPause.accessible_name = playing ? _('Pause') : _('Play');
        setEnabled(this._prev, !!player?.canGoPrevious);
        setEnabled(this._next, !!player?.canGoNext);
        setEnabled(this._playPause, !!player);

        this._showOutput(player?.outputDevice);
        this._renderVolume(player);

        if (!player) {
            this._setText(this._title, _('Nothing playing'));
            this._setText(this._subtitle, '');
            this._setArt(null);
            this._renderProgress();
            return;
        }

        const track = player.track;
        this._setText(this._title, track.title || player.identity || _('Unknown track'));
        this._setText(this._subtitle, subtitle(track, {hideRedundantAlbum: this._settings.get_boolean('hide-album-if-artist')}));
        this._setArt(track.artUrl);

        const key = `${player.address}|${track.trackId}|${track.title}`;
        if (this._trackKey !== null && key !== this._trackKey && this._tickId) {
            this._tracker.reset();
            this._pollPosition();
        }
        this._trackKey = key;
        this._renderProgress();
    }

    _renderVolume(player) {
        const target = volumeSliderTarget(player?.outputDevice, player?.volume ?? null, this._settings.get_string('card-volume'));
        const volume = target === VOLUME_PLAYER ? player.volume : target === VOLUME_OUTPUT ? outputVolume() : null;
        this._volumeTarget = volume === null ? null : target;
        this._volumeBox.visible = this._volumeTarget !== null;
        if (!this._volumeBox.visible)
            return;
        this._volumeSlider.accessible_name = target === VOLUME_PLAYER ? _('Volume of the other device') : _('Volume');
        this._renderKeysButton(player);
        if (this._volumeDragging)
            return;
        this._settingVolume = true;
        this._volumeSlider.value = volume;
        this._settingVolume = false;
        this._volumeIcon.gicon = namedIcon(volumeIconName(volume));
    }

    _renderKeysButton(player) {
        this._keysButton.visible = this._volumeTarget === VOLUME_PLAYER;
        if (!this._keysButton.visible)
            return;
        // checked: the setting; the keys only go to the other device while it plays there
        const remote = this._settings.get_boolean('volume-keys-remote');
        this._keysButton.checked = remote;
        if (!remote)
            this._keysButton.accessible_name = _('Volume keys control this computer');
        else if (takesVolumeKeys(player))
            this._keysButton.accessible_name = _('Volume keys control %s').replace('%s', () => remoteName(player));
        else
            this._keysButton.accessible_name = _('Volume keys control %s while it plays').replace('%s', () => remoteName(player));
    }

    _showOutput(output) {
        this._output.visible = !!output;
        if (!output)
            return;
        this._outputIcon.gicon = namedIcon(outputIcon(output.kind));
        this._output.remove_style_class_name('media-deck-output-remote');
        if (output.kind === KIND.REMOTE)
            this._output.add_style_class_name('media-deck-output-remote');
        this._outputLabel.text = outputText(output);
    }

    _setArt(url) {
        if (url === this._artUrl)
            return;
        this._artUrl = url;
        if (url) {
            this._art.set_child(null);
            this._art.set_style(null);
            localArtUri(url).then(uri => {
                if (uri && url === this._artUrl && !this._destroyedFlag)
                    this._art.set_style(`background-image: url('${cssUrl(uri)}');`);
            });
        } else {
            this._art.set_style(null);
            this._art.set_child(this._artFallback);
        }
    }

    // ---- progress ----

    /** Live position updates, only while the pop-up is open. */
    setActive(active) {
        if (active && !this._tickId) {
            this._ticks = 0;
            this._pollPosition();
            this._tickId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, TICK_MS, () => {
                if (++this._ticks % POLLS_EVERY_TICKS === 0)
                    this._pollPosition();
                this._renderProgress();
                return GLib.SOURCE_CONTINUE;
            });
        } else if (!active && this._tickId) {
            GLib.Source.remove(this._tickId);
            this._tickId = 0;
        }
    }

    _length() {
        return this._getPlayer()?.track.length || 0;
    }

    _position() {
        const player = this._getPlayer();
        return this._tracker.current(monotonicUs(), {
            playing: player?.playbackStatus === 'Playing',
            length: this._length(),
            rate: player?.rate ?? 1,
        });
    }

    _pollPosition() {
        const player = this._getPlayer();
        player?.getPosition(position => {
            if (!this._tickId || player !== this._getPlayer())   // closed or switched meanwhile
                return;
            if (position !== null)
                this._tracker.set(position, monotonicUs());
            this._renderProgress();
        });
    }

    _renderProgress() {
        const player = this._getPlayer();
        const length = this._length();
        const position = this._position();

        this._progressBox.visible = this._settings.get_boolean('card-show-progress') &&
            !!player && length > 0 && position !== null;
        if (!this._progressBox.visible)
            return;

        this._slider.reactive = player.canSeek;
        this._slider.can_focus = player.canSeek;
        if (this._dragging)
            return;

        this._settingSlider = true;
        this._slider.value = progressFraction(position, length);
        this._settingSlider = false;
        this._showTimes(position);
    }

    _showTimes(position) {
        this._elapsed.text = formatTime(position);
        this._remaining.text = formatRemaining(position, this._length());
    }

    _seekToSlider() {
        const player = this._getPlayer();
        const length = this._length();
        if (!player?.canSeek || length <= 0)
            return;
        const target = this._slider.value * length;
        player.setPosition(target, this._position());
        this._tracker.set(target, monotonicUs());
        this._renderProgress();
    }

    _onDestroy() {
        this._destroyedFlag = true;
        this.setActive(false);
        this._settings.disconnectObject(this);
        if (!this._artFallback.get_parent())   // detached while art is shown
            this._artFallback.destroy();
    }
});
