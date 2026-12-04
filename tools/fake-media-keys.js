// SPDX-License-Identifier: GPL-3.0-or-later
//
// Stand-in for gnome-settings-daemon's media keys in the test shell (tools/devshell.sh):
// grabs the volume keys through GNOME Shell like the daemon does and prints every key that
// reaches it. A key Media Deck takes for another device must not show up here.
// Uses the bus name org.gnome.Settings (also allowed to grab keys), because
// tools/screenshot.js takes org.gnome.SettingsDaemon.MediaKeys.
//
//   gjs -m tools/fake-media-keys.js        (started by tools/devshell.sh)
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const KEYS = ['XF86AudioRaiseVolume', 'XF86AudioLowerVolume', 'XF86AudioMute'];
const ALL_MODES = 0xffffffff;
const bus = Gio.DBus.session;
const names = new Map();

bus.signal_subscribe('org.gnome.Shell', 'org.gnome.Shell', 'AcceleratorActivated', '/org/gnome/Shell',
    null, Gio.DBusSignalFlags.NONE, (_c, _s, _p, _i, _n, params) => {
        const [action] = params.deepUnpack();
        print(`reached settings daemon: ${names.get(action) ?? action}`);
    });

function grab() {
    try {
        const reply = bus.call_sync('org.gnome.Shell', '/org/gnome/Shell', 'org.gnome.Shell',
            'GrabAccelerators', new GLib.Variant('(a(suu))', [KEYS.map(k => [k, ALL_MODES, 0])]),
            null, Gio.DBusCallFlags.NONE, 5000, null);
        const [actions] = reply.deepUnpack();
        actions.forEach((action, i) => names.set(action, KEYS[i]));
        print(`grabbed ${KEYS.map((k, i) => `${k}=${actions[i]}`).join(' ')}`);
        return GLib.SOURCE_REMOVE;
    } catch {
        return GLib.SOURCE_CONTINUE;  // shell not up yet
    }
}

Gio.bus_own_name(Gio.BusType.SESSION, 'org.gnome.Settings', Gio.BusNameOwnerFlags.NONE, null,
    () => GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, grab), () => print('name lost'));
new GLib.MainLoop(null, false).run();
