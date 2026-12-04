// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – actions offered to other extensions (keyboard shortcuts and swipes in Quick
// Actions) through the D-Bus interface io.github.alexschmitz222.Actions1. Desktop-neutral;
// the D-Bus part is gnome/actions.js. Contract: Quick Actions, HACKING.md "Actions1".
//
//   volume       (adjust)    volume of the device the music plays on, when that is another device
//   play-pause, next, previous, open-popup (activate)   for the player in the panel

import {_} from './i18n.js';

export const PROVIDER = 'MediaDeck';
export const VOLUME = 'volume';

const ACTIVATE = {
    'play-pause': () => _('Play or pause'),
    'next': () => _('Next track'),
    'previous': () => _('Previous track'),
    'open-popup': () => _('Show the Media Deck pop-up'),
};

/** The offered actions: [[id, kind, label]], labels translated. */
export const deckActions = () => [
    [VOLUME, 'adjust', _('Volume where the music plays')],
    ...Object.entries(ACTIVATE).map(([id, label]) => [id, 'activate', label()]),
];

/** Whether `id` is one of the activate actions. */
export const isDeckActivate = id => Object.hasOwn(ACTIVATE, id);
