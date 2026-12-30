// Photo evidence for lane reports, kept on this device in IndexedDB (too big for normal storage).
const DB = 'greenlanes-photos';
const STORE = 'photos';

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
async function tx(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => resolve(out?.result ?? out);
    t.onerror = () => reject(t.error);
  });
}

/** Shrinks a photo to at most 1600 px and saves it; returns its id. */
export async function savePhoto(file) {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.82));
  const id = `ph-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  await tx('readwrite', (s) => s.put({ blob, taken: file.lastModified || Date.now(), name: file.name }, id));
  return id;
}

export async function getPhotoUrl(id) {
  const req = await new Promise((resolve) => { tx('readonly', (s) => { const r = s.get(id); r.onsuccess = () => resolve(r.result); return r; }).catch(() => resolve(null)); });
  return req?.blob ? URL.createObjectURL(req.blob) : null;
}

export async function deletePhoto(id) { try { await tx('readwrite', (s) => s.delete(id)); } catch { /* ignore */ } }
