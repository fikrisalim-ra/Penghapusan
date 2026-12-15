const DB_NAME = 'penghapusan-fonts';
const DB_VERSION = 1;
const STORE_NAME = 'fonts';

function openFontDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia di browser ini.'));
      return;
    }

    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'family' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Gagal membuka IndexedDB font.'));
  });
}

/**
 * Simpan binary font (ArrayBuffer) ke IndexedDB agar tetap ada setelah refresh
 */
export async function saveFontRecord({ family, sourceName, buffer }) {
  const db = await openFontDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put({
      family,
      sourceName,
      buffer,
      addedAt: Date.now(),
    });
    tx.oncomplete = () => {
      db.close();
      resolve(true);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Gagal menyimpan font ke IndexedDB.'));
    };
  });
}

/**
 * Ambil seluruh font tersimpan dari IndexedDB
 */
export async function getAllFontRecords() {
  const db = await openFontDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const rows = Array.isArray(req.result) ? req.result : [];
      rows.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
      db.close();
      resolve(rows);
    };
    req.onerror = () => {
      db.close();
      reject(req.error || new Error('Gagal membaca font dari IndexedDB.'));
    };
  });
}

/**
 * Hapus satu font dari IndexedDB berdasarkan family name
 */
export async function deleteFontRecord(family) {
  const db = await openFontDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(family);
    tx.oncomplete = () => {
      db.close();
      resolve(true);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Gagal menghapus font dari IndexedDB.'));
    };
  });
}
