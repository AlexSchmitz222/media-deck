// SPDX-License-Identifier: GPL-3.0-or-later
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';

import {DOMAIN, REPO, buildMo, extractFromRepo, extractFromSources, parsePo} from '../tools/i18n.mjs';

const readPo = name => parsePo(readFileSync(join(REPO, 'po', name), 'utf8'));

test('extracts _() calls with escapes, but not obj._()', () => {
    const entries = extractFromSources([{path: 'a.js', text: "x(_('One')); y._('no');\n_(\"It's\\nTwo\")"}]);
    assert.deepEqual(entries.map(e => e.msgid), ['One', "It's\nTwo"]);
    assert.deepEqual(entries[1].refs, ['a.js:2']);
});

test('template is up to date (run: node tools/i18n.mjs extract)', () => {
    const pot = readPo(`${DOMAIN}.pot`).filter(e => e.msgid !== '').map(e => e.msgid);
    assert.deepEqual(pot, extractFromRepo().map(e => e.msgid));
});

for (const name of readdirSync(join(REPO, 'po')).filter(n => n.endsWith('.po'))) {
    test(`${name} is complete and keeps placeholders`, () => {
        const expected = extractFromRepo().map(e => e.msgid);
        const entries = new Map(readPo(name).map(e => [e.msgid, e]));
        for (const msgid of expected) {
            const entry = entries.get(msgid);
            assert.ok(entry?.msgstr && !entry.fuzzy, `${name}: missing translation for "${msgid}"`);
            assert.equal((entry.msgstr.match(/%s/g) ?? []).length, (msgid.match(/%s/g) ?? []).length, `${name}: "${msgid}"`);
        }
    });
}

test('MO output has the gettext layout', () => {
    const mo = buildMo({'': 'Content-Type: text/plain; charset=UTF-8\n', b: 'B', a: 'Ä'});
    assert.equal(mo.readUInt32LE(0), 0x950412de);
    assert.equal(mo.readUInt32LE(8), 3);
    const string = (table, i) => {
        const pos = mo.readUInt32LE(table) + i * 8;
        return mo.subarray(mo.readUInt32LE(pos + 4), mo.readUInt32LE(pos + 4) + mo.readUInt32LE(pos)).toString();
    };
    assert.deepEqual([0, 1, 2].map(i => string(12, i)), ['', 'a', 'b']);   // sorted by msgid
    assert.equal(string(16, 1), 'Ä');
});
