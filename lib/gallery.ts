// The project's gallery: every image the user uploads, kept so it can be put on
// the canvas as a card again. Each image is scaled down and encoded the same way
// as an image card (components/editor/own-image.ts), so a gallery item and a card
// made from it hold the same data URL.
//
// The gallery lives in IndexedDB, not localStorage: localStorage holds only
// about 5 MB, which the diagram itself needs. It is saved with the diagram in a
// project file (lib/diagram/file.ts, `gallery`).
import { IMAGE_RATIO, IMAGE_SRC_RE, MAX_IMAGE_CHARS } from "./diagram/model";

export type GalleryItem = {
  id: string;
  /** The file's name without its extension. */
  name: string;
  /** A JPEG/PNG/WebP data URL (model.ts IMAGE_SRC_RE). */
  src: string;
  /** Height to width. */
  ratio: number;
  addedAt: number;
};

export const MAX_GALLERY_ITEMS = 500;
const MAX_NAME = 120;

export const newGalleryId = () =>
  `media-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** A gallery item read from a file, or null if it isn't one. */
export function toGalleryItem(value: unknown, now = Date.now()): GalleryItem | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.src !== "string" || v.src.length > MAX_IMAGE_CHARS || !IMAGE_SRC_RE.test(v.src)) return null;
  if (typeof v.ratio !== "number" || !Number.isFinite(v.ratio)) return null;
  const name = typeof v.name === "string" && v.name.trim() ? v.name.trim().slice(0, MAX_NAME) : "Image";
  const id = typeof v.id === "string" && /^[\w-]{1,64}$/.test(v.id) ? v.id : newGalleryId();
  const addedAt = typeof v.addedAt === "number" && Number.isFinite(v.addedAt) ? v.addedAt : now;
  return { id, name, src: v.src, ratio: Math.min(IMAGE_RATIO.max, Math.max(IMAGE_RATIO.min, v.ratio)), addedAt };
}

/** The valid items of a file's gallery (duplicate ids and images dropped), and how many were left out. */
export function readGallery(value: unknown): { items: GalleryItem[]; skipped: number } {
  if (!Array.isArray(value)) return { items: [], skipped: 0 };
  const ids = new Set<string>();
  const srcs = new Set<string>();
  const items: GalleryItem[] = [];
  for (const raw of value.slice(0, MAX_GALLERY_ITEMS)) {
    const item = toGalleryItem(raw);
    if (!item || srcs.has(item.src)) continue;
    if (ids.has(item.id)) item.id = newGalleryId();
    ids.add(item.id);
    srcs.add(item.src);
    items.push(item);
  }
  return { items, skipped: value.length - items.length };
}

// IndexedDB: one database, one object store keyed by id.
const DB_NAME = "wireflow-gallery";
const STORE = "items";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await openDb();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function loadGallery(): Promise<GalleryItem[]> {
  const all = (await run<GalleryItem[]>("readonly", (s) => s.getAll())) ?? [];
  return all.sort((a, b) => a.addedAt - b.addedAt);
}

export async function putGalleryItems(items: GalleryItem[]): Promise<void> {
  await run("readwrite", (s) => void items.forEach((item) => s.put(item)));
}

export async function deleteGalleryItem(id: string): Promise<void> {
  await run("readwrite", (s) => s.delete(id));
}

/** Replace the whole gallery (opening a project file). */
export async function replaceGallery(items: GalleryItem[]): Promise<void> {
  await run("readwrite", (s) => {
    s.clear();
    items.forEach((item) => s.put(item));
  });
}
