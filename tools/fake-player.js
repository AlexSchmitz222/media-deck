// SPDX-License-Identifier: GPL-3.0-or-later
//
// Minimal MPRIS player for tools/devshell.sh: a playing track with art, length, position and
// volume. It produces no audio, so as "Spotify" Media Deck treats it as playing on another device.
// With FAKE_DEVICE set it also offers the MediaDeck1 interface like Home Bar (Remote, DeviceName).
//
//   gjs -m tools/fake-player.js [Identity]
//   FAKE_DEVICE=Wohnzimmer gjs -m tools/fake-player.js Wohnzimmer
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {programArgs} from 'system';

const identity = programArgs[0] || 'Spotify';
const busName = `org.mpris.MediaPlayer2.${identity.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
const art = ['/usr/share/backgrounds/ubuntu-wallpaper-d.png', '/usr/share/backgrounds/ubuntu-default-greyscale-wallpaper.png']
    .find(path => GLib.file_test(path, GLib.FileTest.EXISTS));

const XML = `
<node>
  <interface name="org.mpris.MediaPlayer2">
    <method name="Raise"/>
    <property name="Identity" type="s" access="read"/>
    <property name="DesktopEntry" type="s" access="read"/>
    <property name="CanRaise" type="b" access="read"/>
  </interface>
  <interface name="org.mpris.MediaPlayer2.Player">
    <method name="PlayPause"/><method name="Play"/><method name="Pause"/><method name="Stop"/>
    <method name="Next"/><method name="Previous"/>
    <method name="Seek"><arg direction="in" type="x" name="Offset"/></method>
    <method name="SetPosition"><arg direction="in" type="o" name="TrackId"/><arg direction="in" type="x" name="Position"/></method>
    <property name="PlaybackStatus" type="s" access="read"/>
    <property name="Metadata" type="a{sv}" access="read"/>
    <property name="Position" type="x" access="read"/>
    <property name="Volume" type="d" access="readwrite"/>
    <property name="Rate" type="d" access="read"/>
    <property name="CanPlay" type="b" access="read"/><property name="CanPause" type="b" access="read"/>
    <property name="CanGoNext" type="b" access="read"/><property name="CanGoPrevious" type="b" access="read"/>
    <property name="CanSeek" type="b" access="read"/>
  </interface>
  <interface name="io.github.alexschmitz222.MediaDeck1">
    <property name="DeviceName" type="s" access="read"/>
    <property name="Remote" type="b" access="read"/>
  </interface>
</node>`;

const started = GLib.get_monotonic_time() - 83_000_000;   // 1:23 into the track
const state = {status: 'Playing', volume: 0.6};

const app = {Raise() {}, Identity: identity, DesktopEntry: '', CanRaise: false};
const player = {
    PlayPause() {
        state.status = state.status === 'Playing' ? 'Paused' : 'Playing';
        print(`PlayPause → ${state.status}`);
    },
    Play() {
        state.status = 'Playing';
    },
    Pause() {
        state.status = 'Paused';
    },
    Stop() {
        state.status = 'Stopped';
    },
    Next() {
        print('Next');
    },
    Previous() {
        print('Previous');
    },
    Seek() {},
    SetPosition() {},
    get PlaybackStatus() {
        return state.status;
    },
    get Metadata() {
        return {
            'mpris:trackid': new GLib.Variant('o', '/org/mpris/fake/1'),
            'xesam:title': new GLib.Variant('s', 'Map of the Problematique'),
            'xesam:artist': new GLib.Variant('as', ['Muse']),
            'xesam:album': new GLib.Variant('s', 'Black Holes and Revelations'),
            'mpris:length': new GLib.Variant('x', 257_000_000),
            ...art ? {'mpris:artUrl': new GLib.Variant('s', `file://${art}`)} : {},
        };
    },
    get Position() {
        return GLib.get_monotonic_time() - started;
    },
    get Volume() {
        return state.volume;
    },
    set Volume(volume) {
        state.volume = volume;
        print(`Volume = ${volume}`);
    },
    Rate: 1,
    CanPlay: true,
    CanPause: true,
    CanGoNext: true,
    CanGoPrevious: true,
    CanSeek: true,
};

const info = Gio.DBusNodeInfo.new_for_xml(XML);
const exportedApp = Gio.DBusExportedObject.wrapJSObject(info.interfaces[0], app);
const exportedPlayer = Gio.DBusExportedObject.wrapJSObject(info.interfaces[1], player);
exportedApp.export(Gio.DBus.session, '/org/mpris/MediaPlayer2');
exportedPlayer.export(Gio.DBus.session, '/org/mpris/MediaPlayer2');
const device = GLib.getenv('FAKE_DEVICE');
if (device) {
    Gio.DBusExportedObject.wrapJSObject(info.interfaces[2], {DeviceName: device, Remote: true})
        .export(Gio.DBus.session, '/org/mpris/MediaPlayer2');
}
Gio.bus_own_name(Gio.BusType.SESSION, busName, Gio.BusNameOwnerFlags.NONE, null,
    () => print(`${busName} ready`), () => print(`${busName} lost`));

new GLib.MainLoop(null, false).run();
