// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – actions for other extensions over D-Bus (GNOME adapter).
//
// Offers io.github.alexschmitz222.Actions1 under the bus name
// io.github.alexschmitz222.Actions.MediaDeck (contract: HACKING.md "Actions for other
// extensions"; consumer: Trackpad Gestures). The only action is the well-known `volume`:
// the volume of the device the music plays on, when that is another device.

import Gio from 'gi://Gio';

import {_} from '../core/i18n.js';

const BUS_NAME = 'io.github.alexschmitz222.Actions.MediaDeck';
const OBJECT_PATH = '/io/github/alexschmitz222/Actions';
const INTERFACE_XML = `
<node>
  <interface name="io.github.alexschmitz222.Actions1">
    <method name="ListActions">
      <arg name="actions" type="a(sss)" direction="out"/>
    </method>
    <method name="Adjust">
      <arg name="id" type="s" direction="in"/>
      <arg name="delta" type="d" direction="in"/>
      <arg name="handled" type="b" direction="out"/>
    </method>
    <method name="Activate">
      <arg name="id" type="s" direction="in"/>
      <arg name="handled" type="b" direction="out"/>
    </method>
    <signal name="ActionsChanged"/>
  </interface>
</node>`;

export class ActionsService {
    /** @param {(delta: number) => boolean} adjustVolume  see MediaDeckIndicator.adjustVolume() */
    constructor(adjustVolume) {
        this._adjustVolume = adjustVolume;
        this._dbus = Gio.DBusExportedObject.wrapJSObject(INTERFACE_XML, this);
        this._dbus.export(Gio.DBus.session, OBJECT_PATH);
        this._nameId = Gio.bus_own_name_on_connection(Gio.DBus.session, BUS_NAME,
            Gio.BusNameOwnerFlags.NONE, null, null);
    }

    ListActions() {
        return [['volume', 'adjust', _('Volume where the music plays')]];
    }

    Adjust(id, delta) {
        return id === 'volume' && Number.isFinite(delta) && this._adjustVolume(delta);
    }

    Activate(_id) {
        return false;
    }

    /** Tells consumers to read the action list again (e.g. after a language change). */
    changed() {
        this._dbus?.emit_signal('ActionsChanged', null);
    }

    destroy() {
        if (this._nameId)
            Gio.bus_unown_name(this._nameId);
        this._nameId = 0;
        this._dbus?.unexport();
        this._dbus = null;
        this._adjustVolume = () => false;
    }
}
