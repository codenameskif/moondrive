import type { Photo } from './wallpaper';
export type Size = 'small' | 'full' | 'tiny';
function database() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('moondrive-wallpapers', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('photos');
    r.onerror = () => reject(r.error);
    r.onsuccess = () => resolve(r.result);
  });
}
export async function loadPhoto(key: Photo, size: Size) {
  const db = await database();
  try {
    return await new Promise<Blob | undefined>((resolve, reject) => {
      const r = db
        .transaction('photos')
        .objectStore('photos')
        .get(key + size);
      r.onerror = () => reject(r.error);
      r.onsuccess = () => resolve(r.result instanceof Blob ? r.result : undefined);
    });
  } finally {
    db.close();
  }
}
async function write(key: Photo, images: Blob[]) {
  const db = await database();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('photos', 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      const s = tx.objectStore('photos');
      try {
        ['tiny', 'small', 'full'].forEach((size, i) =>
          images[i] ? s.put(images[i], key + size) : s.delete(key + size),
        );
      } catch (e) {
        tx.abort();
        reject(e);
      }
    });
  } finally {
    db.close();
  }
  window.dispatchEvent(new Event('md-wall-change'));
}
export const deletePhoto = (key: Photo) => write(key, []);
export async function importPhoto(key: Photo, file: File, low: boolean) {
  if (file.size > 20 * 1024 * 1024 || !/^image\/(jpeg|webp|png)$/i.test(file.type)) throw Error('format');
  const url = URL.createObjectURL(file),
    img = new Image();
  try {
    await new Promise<void>((ok, fail) => {
      img.onload = () => ok();
      img.onerror = fail;
      img.src = url;
    });
    const w = img.naturalWidth,
      h = img.naturalHeight;
    if (!w || !h || w * h > (low ? 16000000 : 40000000)) throw Error('size');
    const blobs: Blob[] = [];
    for (const edge of [400, 1024, low ? 1024 : 2048]) {
      if (edge === 1024 && blobs.length === 2) {
        blobs.push(blobs[1]);
        break;
      }
      const c = document.createElement('canvas'),
        s = Math.min(1, edge / Math.max(w, h));
      c.width = Math.max(1, Math.round(w * s));
      c.height = Math.max(1, Math.round(h * s));
      const ctx = c.getContext('2d');
      if (!ctx) throw Error('canvas');
      ctx.drawImage(img, 0, 0, c.width, c.height);
      blobs.push(
        await new Promise<Blob>((ok, fail) =>
          c.toBlob((b) => (b ? ok(b) : fail(Error('encode'))), 'image/jpeg', 0.93),
        ),
      );
      c.width = c.height = 1;
    }
    await write(key, blobs);
  } finally {
    img.removeAttribute('src');
    URL.revokeObjectURL(url);
  }
}
