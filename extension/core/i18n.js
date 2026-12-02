// SPDX-License-Identifier: GPL-3.0-or-later
//
// Media Deck – translation (desktop-independent).
//
// All modules translate with _() from here. The frontend installs a translator on
// enable / when the preferences open (gnome/language.js): the desktop's gettext for the
// system language, or the extension's own catalog for a chosen language – gettext follows
// the language of the whole GNOME Shell process, which an extension must not change.
// Without a translator the English source strings are returned.
// Same approach as Framework Port Advisor.

const identity = s => s;

let translate = identity;

/** Installs a gettext function; called without arguments it resets to English. */
export function setTranslator(gettextFunc = identity) {
    translate = gettextFunc;
}

export function _(msgid) {
    return translate(msgid);
}

/** Parses a GNU gettext .mo file (Uint8Array) into a Map: msgid → translation. */
export function parseMo(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const little = view.getUint32(0, true) === 0x950412de;
    if (!little && view.getUint32(0, false) !== 0x950412de)
        throw new Error('not a .mo file');
    const u32 = offset => view.getUint32(offset, little);
    const count = u32(8), keysAt = u32(12), valuesAt = u32(16);
    const decoder = new TextDecoder();
    const string = (table, i) => {
        const length = u32(table + i * 8), offset = u32(table + i * 8 + 4);
        return decoder.decode(bytes.subarray(offset, offset + length));
    };
    const catalog = new Map();
    for (let i = 0; i < count; i++) {
        const key = string(keysAt, i);
        if (key !== '')     // '' is the header
            catalog.set(key.split('\0')[0], string(valuesAt, i).split('\0')[0]);
    }
    return catalog;
}

/** gettext function for a parsed catalog; untranslated strings stay English. */
export const catalogTranslator = catalog => msgid => catalog.get(msgid) || msgid;
