// Local-first project storage. Originals go into IndexedDB untouched; recipes sit beside them.
// Nothing leaves the device.

import type { Recipe } from '@/lib/recipe/recipe';

export type ProjectSource = { kind: 'file'; fileName: string; type: string } | { kind: 'scene'; sceneId: string } | { kind: 'merge'; fileName: string; type: string };

export type Snapshot = { id: string; name: string; recipe: Recipe; createdAt: number };

export type Flag = 'pick' | 'reject' | null;
export type ColorLabel = 'red' | 'yellow' | 'green' | 'blue' | 'purple' | null;
export type PhotoMeta = {
  make?: string; model?: string; lens?: string; iso?: number; exposureTime?: number; fNumber?: number; focalLength?: number;
  capturedAt?: number; gps?: { lat: number; lon: number }; software?: string; copyright?: string; artist?: string;
};

export type ProjectRecord = {
  id: string;
  name: string;
  source: ProjectSource;
  width: number;
  height: number;
  recipe: Recipe;
  snapshots: Snapshot[];
  thumbnail?: string; // small JPEG data URL of the graded result
  engineVersion: string;
  createdAt: number;
  updatedAt: number;
  // library metadata (all optional, so first-version records still load)
  rating?: number;
  flag?: Flag;
  label?: ColorLabel;
  keywords?: string[];
  meta?: PhotoMeta;
  fileSize?: number;
  /** 64-bit difference hash as 16 hex chars, for duplicate finding */
  dhash?: string;
  /** variance of the Laplacian on a small greyscale copy; higher is sharper */
  sharpness?: number;
  raw?: boolean;
  /** scene features of the original (see lib/brain.ts), used for style memory */
  features?: number[];
};

const DB = 'chromalab';
const VERSION = 2;

let dbPromise: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB unavailable'));
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt');
      if (!db.objectStoreNames.contains('blobs')) db.createObjectStore('blobs');
      if (db.objectStoreNames.contains('project')) db.deleteObjectStore('project'); // prototype store
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { dbPromise = null; reject(req.error); };
  });
  return dbPromise;
}

function request<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then((db) => new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  }));
}

export const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

export async function listProjects(): Promise<ProjectRecord[]> {
  try {
    const all = await request<ProjectRecord[]>('projects', 'readonly', (s) => s.getAll());
    return all.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch { return []; }
}

export const getProject = (id: string) => request<ProjectRecord | undefined>('projects', 'readonly', (s) => s.get(id)).catch(() => undefined);
/** Fired on window whenever the catalog changes, so lists can refresh. */
export const CATALOG_EVENT = 'chromalab:catalog';
const notify = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event(CATALOG_EVENT)); };

export const putProject = (p: ProjectRecord) => request('projects', 'readwrite', (s) => s.put(p)).then((r) => { notify(); return r; });
export const getBlob = (id: string) => request<Blob | undefined>('blobs', 'readonly', (s) => s.get(id)).catch(() => undefined);
export const putBlob = (id: string, blob: Blob) => request('blobs', 'readwrite', (s) => s.put(blob, id));

export async function updateProject(id: string, patch: Partial<ProjectRecord>) {
  const p = await getProject(id);
  if (!p) return;
  await putProject({ ...p, ...patch, updatedAt: patch.recipe ? Date.now() : p.updatedAt });
}

export async function deleteProject(id: string) {
  await request('projects', 'readwrite', (s) => s.delete(id));
  await request('blobs', 'readwrite', (s) => s.delete(id)).catch(() => undefined);
  notify();
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  try {
    const e = await navigator.storage?.estimate?.();
    return e ? { usage: e.usage ?? 0, quota: e.quota ?? 0 } : null;
  } catch { return null; }
}

const LAST = 'chromalab.lastProject';
export const setLastProject = (id: string) => { try { localStorage.setItem(LAST, id); } catch {} };
export const getLastProject = () => { try { return localStorage.getItem(LAST); } catch { return null; } };
