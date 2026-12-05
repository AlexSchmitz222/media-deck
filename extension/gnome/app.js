// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – player app lookup, icon and window activation (GNOME adapter).
//
// Based on players.js of gnome-mpris-label by Moon-0xff and contributors (GPL-3.0).

import GioUnix from 'gi://GioUnix';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {icon as namedIcon} from './icons.js';

const appCache = new Map();   // "identity|desktopEntry" -> desktop file id | null

/** Desktop file id of the app behind a player, preferring a running app. */
export function desktopAppId(player) {
    const key = `${player.identity}|${player.desktopEntry}`;
    if (appCache.has(key))
        return appCache.get(key);

    let matches = [];
    if (player.identity)
        matches = GioUnix.DesktopAppInfo.search(player.identity).flat();
    if (matches.length === 0 && player.desktopEntry)
        matches = GioUnix.DesktopAppInfo.search(player.desktopEntry).flat();

    let id = null;
    if (matches.length > 0) {
        const appSystem = Shell.AppSystem.get_default();
        const running = appSystem.get_running();
        id = matches.find(entry => running.includes(appSystem.lookup_app(entry))) ?? matches[0];
    }
    // only cache once the identity is known, the D-Bus proxy may still be loading
    if (player.identity)
        appCache.set(key, id);
    return id;
}

export function clearAppCache() {
    appCache.clear();
}

/** St.Icon of the player's app, or a generic audio icon. */
export function playerIcon(player) {
    const icon = new St.Icon({style_class: 'system-status-icon', fallback_gicon: namedIcon('audio-volume-high-symbolic')});
    const id = desktopAppId(player);
    const info = id ? GioUnix.DesktopAppInfo.new(id) : null;
    if (info)
        icon.set_gicon(info.get_icon());
    return icon;
}

function playerWindow(player) {
    const id = desktopAppId(player);
    const app = id ? Shell.AppSystem.get_default().lookup_app(id) : null;
    if (!app)
        return null;
    const pids = app.get_pids();
    return global.get_window_actors()
        .map(actor => actor.get_meta_window())
        .find(win => win.get_window_type() === Meta.WindowType.NORMAL && pids.includes(win.get_pid())) ?? null;
}

/**
 * Toggles the player: brings its window to the front, or – when it already is in
 * front – returns to the previously focused window / workspace.
 */
export function activatePlayer(player) {
    const state = player.windowState;
    const time = global.get_current_time();
    const focused = global.display.get_focus_window();
    const workspace = global.workspace_manager.get_active_workspace();
    const win = playerWindow(player);

    if (!win) {
        if (player.canRaise) {
            Object.assign(state, {previousWorkspace: workspace, previousWindow: focused, raisedFromBackground: true});
            player.raise();
        }
        return;
    }

    if (focused === win) {
        if (state.raisedFromBackground) {
            state.raisedFromBackground = false;
            win.delete(time);
            return;
        }
        if (workspace === state.previousWorkspace) {
            if (state.wasMinimized)
                win.minimize();
            state.previousWindow?.activate(time);
        } else {
            state.previousWorkspace?.activate(time);
        }
        return;
    }

    Object.assign(state, {
        raisedFromBackground: false,
        previousWorkspace: workspace,
        previousWindow: focused,
        wasMinimized: win.minimized,
    });
    win.activate(time);
    if (player.canRaise)   // focuses the right browser tab where supported
        player.raise();
}
