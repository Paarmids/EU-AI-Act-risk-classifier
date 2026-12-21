// Where the workspace lives: IndexedDB in the browser, memory in tests.
// Nothing is sent anywhere; the workspace never leaves the device.
import { emptyWorkspace, isWorkspace, type Workspace } from './workspace.ts';

export interface Store {
  load(): Promise<Workspace>;
  save(ws: Workspace): Promise<void>;
}

export function memoryStore(initial?: Workspace): Store {
  let data = initial ? structuredClone(initial) : emptyWorkspace();
  return {
    async load() { return structuredClone(data); },
    async save(ws) { data = structuredClone(ws); },
  };
}

const DB = 'cited';
const STORE = 'workspace';
const KEY = 'default';

function open(idb: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = idb.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function indexedDbStore(idb: IDBFactory = indexedDB): Store {
  const db = open(idb);
  const tx = async <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => {
    const d = await db;
    return new Promise<T>((resolve, reject) => {
      const req = f(d.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  };
  return {
    async load() {
      const v = await tx<unknown>('readonly', s => s.get(KEY));
      return isWorkspace(v) ? v : emptyWorkspace();
    },
    async save(ws) { await tx('readwrite', s => s.put(ws, KEY)); },
  };
}
