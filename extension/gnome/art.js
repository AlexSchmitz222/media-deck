// SPDX-License-Identifier: GPL-3.0-or-later
//
// Album art for the panel button and the pop-up. St loads a CSS background image
// synchronously inside the shell, which would freeze the desktop for a remote art URL
// (Spotify, browsers) or a slow file. So the picture is checked and fetched here
// asynchronously, and the style only gets a plain local file.
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_FILES = 40;

const files = new Map();    // art URL → local file (insertion order = age)
const pending = new Map();  // art URL → Promise of the local file
const folder = () => GLib.build_filenamev([GLib.get_user_cache_dir(), 'media-deck-art']);

function cacheDir() {
    const dir = folder();
    GLib.mkdir_with_parents(dir, 0o700);
    return dir;
}

const call = (start, finish) => new Promise((resolve, reject) => {
    start((obj, res) => {
        try {
            resolve(finish(obj, res));
        } catch (e) {
            reject(e);
        }
    });
});

async function fetch(url) {
    const file = Gio.File.new_for_uri(url);
    // only plain files: not a FIFO, a device or a folder
    const info = await call(cb => file.query_info_async('standard::type,standard::size',
        Gio.FileQueryInfoFlags.NONE, GLib.PRIORITY_DEFAULT, null, cb), (f, r) => f.query_info_finish(r));
    if (info.get_file_type() !== Gio.FileType.REGULAR)
        throw new Error('not a regular file');
    if (info.get_size() > MAX_BYTES)
        throw new Error('too large');
    if (file.is_native())
        return file;    // local: St can read it directly

    const [bytes] = await call(cb => file.load_bytes_async(null, cb), (f, r) => f.load_bytes_finish(r));
    if (bytes.get_size() > MAX_BYTES)
        throw new Error('too large');
    const name = GLib.compute_checksum_for_string(GLib.ChecksumType.SHA256, url, -1);
    const path = GLib.build_filenamev([cacheDir(), name]);
    GLib.file_set_contents(path, bytes.get_data());
    return Gio.File.new_for_path(path);
}

function trim() {
    while (files.size > MAX_FILES) {
        const [oldUrl, old] = files.entries().next().value;
        files.delete(oldUrl);
        if (old.get_path()?.startsWith(folder()))   // only our own downloads
            old.delete_async(GLib.PRIORITY_LOW, null, () => {});
    }
}

/** The art of `url` as a local file URI for CSS, or null if it cannot be used. */
export async function localArtUri(url) {
    if (!url)
        return null;
    if (!files.has(url)) {
        if (!pending.has(url)) {
            pending.set(url, fetch(url)
                .then(file => {
                    files.set(url, file);
                    trim();
                })
                .catch(e => console.warn(`Media Deck: album art not loadable: ${e.message}`))
                .finally(() => pending.delete(url)));
        }
        await pending.get(url);
    }
    return files.get(url)?.get_uri() ?? null;
}

/** Forget everything and delete the downloaded pictures (enable and disable). */
export function clearArt() {
    files.clear();
    try {
        const enumerator = Gio.File.new_for_path(folder()).enumerate_children('standard::name', Gio.FileQueryInfoFlags.NONE, null);
        for (let info = enumerator.next_file(null); info; info = enumerator.next_file(null))
            enumerator.get_child(info).delete(null);
    } catch {
        // folder not there yet
    }
}
