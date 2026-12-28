/**
 * Client-side IndexedDB media & project library store for Cutout Studio.
 * Stores uploaded audio tracks, reference video files, and saved projects
 * so they persist reliably without hitting localStorage's ~5MB quota limit.
 */

import type { StudioProject } from "../types/studio";

export type StoredMediaKind = "audio" | "video";

export interface StoredMediaRecord {
  id: string;
  blob: Blob;
  name: string;
  type: string;
  kind: StoredMediaKind;
  size: number;
  updatedAt: number;
}

export interface StoredMediaSummary {
  id: string;
  name: string;
  type: string;
  kind: StoredMediaKind;
  size: number;
  updatedAt: number;
}

export interface SavedProjectRecord {
  id: string;
  name: string;
  fps: number;
  frameCount: number;
  totalDurationSec: number;
  thumbnailDataUrl: string | null;
  updatedAt: number;
  project: StudioProject;
}

const DB_NAME = "cutout_studio_media_v1";
const DB_VERSION = 2;
const FILES_STORE = "files";
const PROJECTS_STORE = "projects";

let dbPromise: Promise<IDBDatabase> | null = null;

function openMediaDb(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB is not available in this browser."));
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FILES_STORE)) {
        const store = db.createObjectStore(FILES_STORE, { keyPath: "id" });
        store.createIndex("by_name", "name", { unique: false });
      }
      if (!db.objectStoreNames.contains(PROJECTS_STORE)) {
        db.createObjectStore(PROJECTS_STORE, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error("Could not open browser storage."));
    };
  });

  return dbPromise;
}

export async function saveMediaFile(
  id: string,
  file: Blob,
  meta: { name: string; type?: string; kind: StoredMediaKind }
): Promise<boolean> {
  try {
    const db = await openMediaDb();
    const record: StoredMediaRecord = {
      id,
      blob: file,
      name: meta.name,
      type: meta.type || file.type || "",
      kind: meta.kind,
      size: file.size,
      updatedAt: Date.now(),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(FILES_STORE, "readwrite");
      tx.objectStore(FILES_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to save media file."));
      tx.onabort = () => reject(tx.error ?? new Error("Media storage write aborted."));
    });
    return true;
  } catch {
    return false;
  }
}

export async function loadMediaFile(id: string): Promise<StoredMediaRecord | null> {
  if (!id) return null;
  try {
    const db = await openMediaDb();
    return await new Promise<StoredMediaRecord | null>((resolve, reject) => {
      const tx = db.transaction(FILES_STORE, "readonly");
      const req = tx.objectStore(FILES_STORE).get(id);
      req.onsuccess = () => resolve((req.result as StoredMediaRecord | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error("Failed to read media file."));
    });
  } catch {
    return null;
  }
}

export async function findMediaByName(
  name: string,
  kind?: StoredMediaKind
): Promise<StoredMediaRecord | null> {
  if (!name) return null;
  try {
    const db = await openMediaDb();
    return await new Promise<StoredMediaRecord | null>((resolve, reject) => {
      const tx = db.transaction(FILES_STORE, "readonly");
      const index = tx.objectStore(FILES_STORE).index("by_name");
      const req = index.getAll(IDBKeyRange.only(name));
      req.onsuccess = () => {
        const matches = (req.result as StoredMediaRecord[] | undefined) ?? [];
        const filtered = kind ? matches.filter((m) => m.kind === kind) : matches;
        if (filtered.length === 0) {
          resolve(null);
          return;
        }
        filtered.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(filtered[0]);
      };
      req.onerror = () => reject(req.error ?? new Error("Failed to search media files."));
    });
  } catch {
    return null;
  }
}

export async function listMediaFiles(): Promise<StoredMediaSummary[]> {
  try {
    const db = await openMediaDb();
    return await new Promise<StoredMediaSummary[]>((resolve, reject) => {
      const tx = db.transaction(FILES_STORE, "readonly");
      const req = tx.objectStore(FILES_STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result as StoredMediaRecord[] | undefined) ?? [];
        rows.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(
          rows.map((r) => ({
            id: r.id,
            name: r.name,
            type: r.type,
            kind: r.kind,
            size: r.size || r.blob?.size || 0,
            updatedAt: r.updatedAt,
          }))
        );
      };
      req.onerror = () => reject(req.error ?? new Error("Failed to list media files."));
    });
  } catch {
    return [];
  }
}

export async function deleteMediaFile(id: string): Promise<void> {
  if (!id) return;
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(FILES_STORE, "readwrite");
      tx.objectStore(FILES_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to delete media file."));
    });
  } catch {
    // Ignore storage cleanup errors
  }
}

export async function saveProjectRecord(record: SavedProjectRecord): Promise<boolean> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PROJECTS_STORE, "readwrite");
      tx.objectStore(PROJECTS_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to save project."));
      tx.onabort = () => reject(tx.error ?? new Error("Project save aborted."));
    });
    return true;
  } catch {
    return false;
  }
}

export async function listProjectRecords(): Promise<SavedProjectRecord[]> {
  try {
    const db = await openMediaDb();
    return await new Promise<SavedProjectRecord[]>((resolve, reject) => {
      const tx = db.transaction(PROJECTS_STORE, "readonly");
      const req = tx.objectStore(PROJECTS_STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result as SavedProjectRecord[] | undefined) ?? [];
        rows.sort((a, b) => b.updatedAt - a.updatedAt);
        resolve(rows);
      };
      req.onerror = () => reject(req.error ?? new Error("Failed to list projects."));
    });
  } catch {
    return [];
  }
}

export async function loadProjectRecord(id: string): Promise<SavedProjectRecord | null> {
  if (!id) return null;
  try {
    const db = await openMediaDb();
    return await new Promise<SavedProjectRecord | null>((resolve, reject) => {
      const tx = db.transaction(PROJECTS_STORE, "readonly");
      const req = tx.objectStore(PROJECTS_STORE).get(id);
      req.onsuccess = () => resolve((req.result as SavedProjectRecord | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error("Failed to load project."));
    });
  } catch {
    return null;
  }
}

export async function deleteProjectRecord(id: string): Promise<void> {
  if (!id) return;
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PROJECTS_STORE, "readwrite");
      tx.objectStore(PROJECTS_STORE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Failed to delete project."));
    });
  } catch {
    // Ignore
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
