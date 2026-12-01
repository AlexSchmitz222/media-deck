// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – mouse input → actions (desktop-independent).
//
// Based on extension.js of gnome-mpris-label by Moon-0xff and contributors (GPL-3.0).

export const ACTIONS = Object.freeze([
    'open-menu', 'play-pause', 'next-track', 'prev-track', 'next-player',
    'activate-player', 'volume-mute', 'volume-up', 'volume-down', 'none',
]);

// X11/evdev button numbers, the same on Wayland in GNOME and KDE
export const BUTTON = Object.freeze({PRIMARY: 1, MIDDLE: 2, SECONDARY: 3, BACK: 8, FORWARD: 9});

const BUTTON_KEYS = {
    [BUTTON.PRIMARY]: ['left-click-action', 'left-double-click-action'],
    [BUTTON.MIDDLE]: ['middle-click-action', 'middle-double-click-action'],
    [BUTTON.SECONDARY]: ['right-click-action', 'right-double-click-action'],
    [BUTTON.BACK]: ['thumb-backward-action', 'thumb-double-backward-action'],
    [BUTTON.FORWARD]: ['thumb-forward-action', 'thumb-double-forward-action'],
};

/** Settings key holding the action for a button, or null for unknown buttons. */
export function clickSettingKey(button, isDouble) {
    return BUTTON_KEYS[button]?.[isDouble ? 1 : 0] ?? null;
}

/**
 * Action for a click. Without custom controls, left and right click open the pop-up and
 * other buttons do nothing; with them the action comes from the settings (readSetting(key)).
 */
export function clickAction(button, isDouble, {custom, readSetting}) {
    if (!custom)
        return button === BUTTON.PRIMARY || button === BUTTON.SECONDARY ? 'open-menu' : 'none';
    const key = clickSettingKey(button, isDouble);
    return key ? readSetting(key) : 'none';
}

/**
 * Distinguishes single from double clicks. Without double clicks enabled every
 * click fires immediately; otherwise a single click fires after `delayMs` unless a
 * second click of the same button arrives first.
 *
 * timer: {set(callback, ms) -> id, clear(id)} – injected so it works with GLib or Qt timers.
 */
export class ClickResolver {
    constructor({timer, now = () => Date.now()}) {
        this._timer = timer;
        this._now = now;
        this._last = new Map();   // button -> timestamp of a pending first click
        this._pending = null;
    }

    click(button, {doubleClicks, delayMs}, fire) {
        if (!doubleClicks) {
            fire(button, false);
            return;
        }

        const now = this._now();
        const last = this._last.get(button);
        if (last !== undefined && now - last <= delayMs) {
            this.cancel();
            fire(button, true);
            return;
        }

        this.cancel();
        this._last.set(button, now);
        this._pending = this._timer.set(() => {
            this._pending = null;
            this._last.delete(button);
            fire(button, false);
        }, delayMs);
    }

    cancel() {
        if (this._pending !== null) {
            this._timer.clear(this._pending);
            this._pending = null;
        }
        this._last.clear();
    }
}

/**
 * Turns a scroll event into a step: +1 = up / louder / next.
 * direction: 'up' | 'down' | 'smooth'; dy: smooth scroll delta (positive = down).
 */
export function scrollStep(direction, dy = 0) {
    switch (direction) {
    case 'up':
        return 1;
    case 'down':
        return -1;
    case 'smooth':
        return Math.min(Math.max(-dy, -1), 1);
    default:
        return 0;
    }
}

/** Lets an action through at most once per `delayMs` (e.g. track change on scroll). */
export class Throttle {
    constructor(now = () => Date.now()) {
        this._now = now;
        this._last = -Infinity;
    }

    pass(delayMs) {
        const now = this._now();
        if (now - this._last < delayMs)
            return false;
        this._last = now;
        return true;
    }
}
