// SPDX-License-Identifier: GPL-3.0-or-later
//
// Translations keep the placeholders of their source text (completeness is checked by
// tools/i18n.py check).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';

const PO = new URL('../po/', import.meta.url);

/** msgid → msgstr of a .po file (single and continued lines, no plurals needed here). */
function parsePo(text) {
    const entries = new Map();
    let field = null, current = {};
    const finish = () => {
        if (current.msgid)
            entries.set(current.msgid, current.msgstr ?? '');
        current = {};
    };
    for (const line of text.split('\n')) {
        const start = line.match(/^(msgid|msgstr) (".*")$/);
        if (start) {
            if (start[1] === 'msgid')
                finish();
            field = start[1];
            current[field] = JSON.parse(start[2]);
        } else if (line.startsWith('"') && field) {
            current[field] += JSON.parse(line);
        } else if (!line.trim()) {
            field = null;
        }
    }
    finish();
    return entries;
}

const placeholders = s => (s.match(/%[sd]/g) ?? []).join('');

for (const name of readdirSync(PO).filter(n => n.endsWith('.po'))) {
    test(`${name} keeps the placeholders of every text`, () => {
        for (const [msgid, msgstr] of parsePo(readFileSync(new URL(name, PO), 'utf8')))
            assert.equal(placeholders(msgstr), placeholders(msgid), `${name}: "${msgid}"`);
    });
}
