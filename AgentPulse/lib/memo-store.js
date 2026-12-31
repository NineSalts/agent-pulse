import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {
    addMemoItem,
    deleteMemoItem,
    editMemoItem,
    parseMemoItems,
    serializeMemoItems,
    toggleMemoItem,
} from './memo.js';

function loadContents(file, cancellable) {
    return new Promise((resolve, reject) => {
        file.load_contents_async(cancellable, (source, result) => {
            try {
                resolve(source.load_contents_finish(result));
            } catch (error) {
                reject(error);
            }
        });
    });
}

function replaceContents(file, contents, cancellable) {
    return new Promise((resolve, reject) => {
        file.replace_contents_async(contents, null, false, Gio.FileCreateFlags.NONE,
            cancellable, (source, result) => {
                try {
                    source.replace_contents_finish(result);
                    resolve();
                } catch (error) {
                    reject(error);
                }
            });
    });
}

export class MemoStore {
    constructor(path, {onUpdate, onError}) {
        this._file = Gio.File.new_for_path(path);
        this._onUpdate = onUpdate;
        this._onError = onError;
        this._cancellable = new Gio.Cancellable();
        this._queue = Promise.resolve();
        this._reloadTimer = 0;
        this._destroyed = false;
        this._monitor = null;
        this._monitorSignal = 0;
    }

    start() {
        this._enqueue(() => this._refresh()).catch(() => {});
        const parent = this._file.get_parent();
        if (!parent || !parent.query_exists(null))
            return;
        this._monitor = parent.monitor_directory(Gio.FileMonitorFlags.NONE, null);
        this._monitorSignal = this._monitor.connect('changed', (_monitor, file) => {
            if (file.get_basename() !== this._file.get_basename())
                return;
            if (this._reloadTimer)
                GLib.source_remove(this._reloadTimer);
            this._reloadTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 120, () => {
                this._reloadTimer = 0;
                this._enqueue(() => this._refresh()).catch(() => {});
                return GLib.SOURCE_REMOVE;
            });
        });
    }

    refresh() {
        return this._enqueue(() => this._refresh());
    }

    add(text) {
        return this._enqueue(async () => {
            const items = addMemoItem(await this._read(), text);
            await this._write(items);
        });
    }

    edit(id, text) {
        return this._enqueue(async () => {
            const items = editMemoItem(await this._read(), id, text);
            await this._write(items);
        });
    }

    toggle(id) {
        return this._enqueue(async () => {
            const items = toggleMemoItem(await this._read(), id);
            await this._write(items);
        });
    }

    delete(id) {
        return this._enqueue(async () => {
            const items = deleteMemoItem(await this._read(), id);
            await this._write(items);
        });
    }

    destroy() {
        this._destroyed = true;
        this._cancellable.cancel();
        if (this._reloadTimer)
            GLib.source_remove(this._reloadTimer);
        this._reloadTimer = 0;
        if (this._monitorSignal)
            this._monitor.disconnect(this._monitorSignal);
        this._monitorSignal = 0;
        this._monitor?.cancel();
        this._monitor = null;
    }

    _enqueue(operation) {
        const result = this._queue.then(() => this._destroyed ? undefined : operation());
        this._queue = result.catch(error => {
            if (!this._destroyed && !error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
                this._onError(error);
        });
        return result;
    }

    async _refresh() {
        this._onUpdate(await this._read());
    }

    async _read() {
        try {
            const [, contents] = await loadContents(this._file, this._cancellable);
            return parseMemoItems(new TextDecoder().decode(contents));
        } catch (error) {
            if (error.matches?.(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                return [];
            throw error;
        }
    }

    async _write(items) {
        const contents = new TextEncoder().encode(serializeMemoItems(items));
        await replaceContents(this._file, contents, this._cancellable);
        this._onUpdate(items);
    }
}
