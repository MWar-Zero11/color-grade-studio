// Minimal promise wrapper over IndexedDB. Everything stays in the browser.
const DB_NAME = 'color-grade-studio';
const VERSION = 1;
export const STORES = ['projects', 'folders', 'presets', 'blobs', 'masks', 'luts', 'meta'] as const;
export type StoreName = (typeof STORES)[number];

let dbp: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  return (dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, VERSION);
    r.onupgradeneeded = () => {
      for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s);
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}

function req<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return open().then((db) => new Promise<T>((res, rej) => {
    const tx = db.transaction(store, mode);
    const r = fn(tx.objectStore(store));
    tx.oncomplete = () => res(r.result as T);
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error);
  }));
}

export const dbGet = <T>(s: StoreName, k: string) => req<T | undefined>(s, 'readonly', (o) => o.get(k));
export const dbPut = (s: StoreName, k: string, v: unknown) => req<IDBValidKey>(s, 'readwrite', (o) => o.put(v, k));
export const dbDel = (s: StoreName, k: string) => req<undefined>(s, 'readwrite', (o) => o.delete(k));
export const dbAll = <T>(s: StoreName) => req<T[]>(s, 'readonly', (o) => o.getAll());
