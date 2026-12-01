#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
//
// Translation tooling without GNU gettext installed:
//   node tools/i18n.mjs extract   update po/<domain>.pot from _('...') calls and merge it into po/*.po
//   node tools/i18n.mjs compile   compile po/*.po to extension/locale/<lang>/LC_MESSAGES/<domain>.mo
//
// The files are standard gettext PO/MO, so Poedit or msgfmt work on them as well.

import {readFileSync, writeFileSync, readdirSync, mkdirSync, statSync} from 'node:fs';
import {join, relative, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

export const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const EXT = join(REPO, 'extension');
const PO_DIR = join(REPO, 'po');

export const DOMAIN = JSON.parse(readFileSync(join(EXT, 'metadata.json'), 'utf8'))['gettext-domain'];

// ---- JavaScript extraction ----

const JS_ESCAPES = {n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"'};
const unescapeJs = s => s.replace(/\\(.)/g, (_m, c) => JS_ESCAPES[c] ?? c);

// _('text') or _("text"), not obj._('text')
const CALL = /(?<![\w$.])_\(\s*(['"])((?:\\.|(?!\1)[^\\\n])*)\1\s*\)/g;

/** [{msgid, refs: ['file:line', ...]}] in order of first appearance. */
export function extractFromSources(files) {
    const entries = new Map();
    for (const {path, text} of files) {
        for (const match of text.matchAll(CALL)) {
            const msgid = unescapeJs(match[2]);
            const line = text.slice(0, match.index).split('\n').length;
            if (!entries.has(msgid))
                entries.set(msgid, {msgid, refs: []});
            entries.get(msgid).refs.push(`${path}:${line}`);
        }
    }
    return [...entries.values()];
}

function jsFiles(dir) {
    return readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        if (statSync(path).isDirectory())
            return name === 'locale' ? [] : jsFiles(path);
        return name.endsWith('.js') ? [path] : [];
    }).sort();
}

export function extractFromRepo() {
    return extractFromSources(jsFiles(EXT).map(path => ({
        path: relative(REPO, path),
        text: readFileSync(path, 'utf8'),
    })));
}

// ---- PO reading / writing ----

const PO_ESCAPES = {n: '\n', t: '\t', '\\': '\\', '"': '"'};
const unescapePo = s => s.replace(/\\(.)/g, (_m, c) => PO_ESCAPES[c] ?? c);
const escapePo = s => s.replaceAll('\\', '\\\\').replaceAll('"', '\\"').replaceAll('\n', '\\n').replaceAll('\t', '\\t');

/** Parses a PO file into [{msgid, msgstr, fuzzy, comments}] (header has msgid ''). */
export function parsePo(text) {
    const entries = [];
    let entry = null;
    let field = null;
    const flush = () => {
        if (entry && entry.msgid !== undefined)
            entries.push(entry);
        entry = null;
        field = null;
    };
    for (const raw of text.split('\n')) {
        const line = raw.trim();
        if (line === '') {
            flush();
            continue;
        }
        entry ??= {comments: [], fuzzy: false};
        if (line.startsWith('#~'))
            continue;   // obsolete
        if (line.startsWith('#')) {
            if (line.startsWith('#,') && line.includes('fuzzy'))
                entry.fuzzy = true;
            entry.comments.push(line);
            continue;
        }
        const keyword = line.match(/^(msgid|msgstr)\s+"(.*)"$/);
        if (keyword) {
            field = keyword[1];
            entry[field] = unescapePo(keyword[2]);
        } else if (line.startsWith('"') && field) {
            entry[field] += unescapePo(line.slice(1, -1));
        }
    }
    flush();
    return entries;
}

function poString(keyword, value) {
    if (!value.includes('\n') || value.indexOf('\n') === value.length - 1)
        return `${keyword} "${escapePo(value)}"\n`;
    const parts = value.split(/(?<=\n)/);
    return `${keyword} ""\n${parts.map(p => `"${escapePo(p)}"\n`).join('')}`;
}

export function writePo(header, entries) {
    let out = `${header.comments.join('\n')}\n${poString('msgid', '')}${poString('msgstr', header.msgstr)}`;
    for (const e of entries) {
        out += '\n';
        if (e.refs?.length)
            out += `#: ${e.refs.join(' ')}\n`;
        if (e.fuzzy)
            out += '#, fuzzy\n';
        out += poString('msgid', e.msgid) + poString('msgstr', e.msgstr ?? '');
    }
    return out;
}

const POT_HEADER = {
    comments: [
        '# Media Deck translations.',
        '# This file is distributed under the same license as Media Deck (GPL-3.0-or-later).',
        '#',
    ],
    msgstr: `Project-Id-Version: ${DOMAIN}\nMIME-Version: 1.0\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit\n`,
};

function poFiles() {
    return readdirSync(PO_DIR).filter(n => n.endsWith('.po')).sort();
}

function extract() {
    const entries = extractFromRepo();
    writeFileSync(join(PO_DIR, `${DOMAIN}.pot`), writePo(POT_HEADER, entries));
    console.log(`po/${DOMAIN}.pot: ${entries.length} strings`);

    for (const name of poFiles()) {
        const old = parsePo(readFileSync(join(PO_DIR, name), 'utf8'));
        const header = old.find(e => e.msgid === '') ?? {...POT_HEADER};
        const translations = new Map(old.filter(e => e.msgid !== '').map(e => [e.msgid, e]));
        const merged = entries.map(e => ({
            ...e,
            msgstr: translations.get(e.msgid)?.msgstr ?? '',
            fuzzy: translations.get(e.msgid)?.fuzzy ?? false,
        }));
        writeFileSync(join(PO_DIR, name), writePo(header, merged));
        const missing = merged.filter(e => !e.msgstr || e.fuzzy).length;
        console.log(`po/${name}: ${missing ? `${missing} untranslated` : 'complete'}`);
    }
}

// ---- MO compilation ----

/** Binary MO file for {msgid: msgstr} (header under the empty msgid). */
export function buildMo(messages) {
    const keys = Object.keys(messages).sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)));
    const ids = keys.map(k => Buffer.from(k));
    const strs = keys.map(k => Buffer.from(messages[k]));
    const n = keys.length;
    const headerSize = 28;
    const tablesSize = n * 16;
    let offset = headerSize + tablesSize;

    const head = Buffer.alloc(headerSize + tablesSize);
    head.writeUInt32LE(0x950412de, 0);
    head.writeUInt32LE(0, 4);              // revision
    head.writeUInt32LE(n, 8);
    head.writeUInt32LE(headerSize, 12);    // original strings table
    head.writeUInt32LE(headerSize + n * 8, 16);  // translated strings table
    head.writeUInt32LE(0, 20);             // no hash table
    head.writeUInt32LE(0, 24);

    const data = [];
    [ids, strs].forEach((list, table) => {
        list.forEach((buf, i) => {
            const pos = headerSize + table * n * 8 + i * 8;
            head.writeUInt32LE(buf.length, pos);
            head.writeUInt32LE(offset, pos + 4);
            data.push(buf, Buffer.from([0]));
            offset += buf.length + 1;
        });
    });
    return Buffer.concat([head, ...data]);
}

function compile() {
    for (const name of poFiles()) {
        const lang = name.slice(0, -3);
        const messages = {};
        for (const e of parsePo(readFileSync(join(PO_DIR, name), 'utf8'))) {
            if (e.msgid === '' || (e.msgstr && !e.fuzzy))
                messages[e.msgid] = e.msgstr;
        }
        const dir = join(EXT, 'locale', lang, 'LC_MESSAGES');
        mkdirSync(dir, {recursive: true});
        writeFileSync(join(dir, `${DOMAIN}.mo`), buildMo(messages));
        console.log(`extension/locale/${lang}/LC_MESSAGES/${DOMAIN}.mo: ${Object.keys(messages).length - 1} strings`);
    }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const commands = {extract, compile};
    const command = commands[process.argv[2]];
    if (!command) {
        console.error('usage: node tools/i18n.mjs extract|compile');
        process.exit(1);
    }
    command();
}
