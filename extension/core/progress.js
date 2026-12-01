// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – playback position (desktop-independent).
//
// MPRIS players do not announce position changes, so the frontend polls the
// position now and then and extrapolates in between. All times in microseconds.

/** 83_000_000 -> "1:23", 3_723_000_000 -> "1:02:03" */
export function formatTime(us) {
    const total = Math.max(0, Math.floor(us / 1000000));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const seconds = String(total % 60).padStart(2, '0');
    return hours > 0
        ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}`
        : `${minutes}:${seconds}`;
}

/** "-2:14" style remaining time. */
export function formatRemaining(position, length) {
    return `-${formatTime(Math.max(0, length - position))}`;
}

export class PositionTracker {
    constructor() {
        this.reset();
    }

    reset() {
        this._position = null;
        this._measuredAt = 0;
    }

    get known() {
        return this._position !== null;
    }

    /** Store a measured (or just seeked-to) position. */
    set(position, now) {
        this._position = position;
        this._measuredAt = now;
    }

    /** Extrapolated position, clamped to the track length (if known). null when unknown. */
    current(now, {playing = false, length = 0, rate = 1} = {}) {
        if (this._position === null)
            return null;
        let position = this._position;
        if (playing)
            position += (now - this._measuredAt) * rate;
        position = Math.max(0, position);
        return length > 0 ? Math.min(position, length) : position;
    }
}

/** Fraction 0..1 for a slider. */
export function progressFraction(position, length) {
    if (!(length > 0) || position === null)
        return 0;
    return Math.min(Math.max(position / length, 0), 1);
}
