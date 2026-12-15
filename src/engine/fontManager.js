import { useEditorStore } from '../store/useEditorStore';
import { deleteFontRecord, getAllFontRecords, saveFontRecord } from './fontStorage';

export const GOOGLE_FONTS = [
  { family: 'Inter', category: 'Sans', weights: '400;600;700' },
  { family: 'Poppins', category: 'Sans', weights: '400;600;700' },
  { family: 'Montserrat', category: 'Sans', weights: '400;600;700' },
  { family: 'Plus Jakarta Sans', category: 'Sans', weights: '400;600;700' },
  { family: 'Roboto', category: 'Sans', weights: '400;700' },
  { family: 'Bebas Neue', category: 'Display', weights: '400' },
  { family: 'Oswald', category: 'Display', weights: '400;600;700' },
  { family: 'Anton', category: 'Display', weights: '400' },
  { family: 'Playfair Display', category: 'Serif', weights: '400;700' },
  { family: 'Merriweather', category: 'Serif', weights: '400;700' },
  { family: 'Bangers', category: 'Comic', weights: '400' },
  { family: 'Comic Neue', category: 'Comic', weights: '400;700' },
  { family: 'Caveat', category: 'Handwriting', weights: '400;700' },
  { family: 'JetBrains Mono', category: 'Mono', weights: '400;700' },
  { family: 'Fira Code', category: 'Mono', weights: '400;700' },
];

const loadedGoogleFonts = new Set();
const loadedLocalFontFaces = new Map();

function buildGoogleFontHref(fontObj) {
  const familyParam = fontObj.family.replace(/\s+/g, '+');
  if (fontObj.weights === '400') {
    return `https://fonts.googleapis.com/css2?family=${familyParam}&display=swap`;
  }
  return `https://fonts.googleapis.com/css2?family=${familyParam}:ital,wght@0,400;0,700;1,400;1,700&display=swap`;
}

/**
 * Load Google Font secara on-demand via CDN CSS lalu tunggu siap dirender oleh browser
 */
export async function ensureFontLoaded(family) {
  if (!family) return;
  const gFont = GOOGLE_FONTS.find((f) => f.family === family);

  if (gFont && !loadedGoogleFonts.has(family)) {
    const linkId = `gf-${family.toLowerCase().replace(/\s+/g, '-')}`;
    if (!document.getElementById(linkId)) {
      const link = document.createElement('link');
      link.id = linkId;
      link.rel = 'stylesheet';
      link.href = buildGoogleFontHref(gFont);
      document.head.appendChild(link);
    }
    loadedGoogleFonts.add(family);
  }

  try {
    if (document.fonts && typeof document.fonts.load === 'function') {
      await Promise.allSettled([
        document.fonts.load(`400 32px "${family}"`),
        document.fonts.load(`700 32px "${family}"`),
      ]);
    }
  } catch {
    // Abaikan jika offline / fallback ke font sistem
  }
}

/**
 * Muat semua font lokal yang sebelumnya disimpan user di IndexedDB ('penghapusan-fonts')
 * saat aplikasi pertama kali dibuka / di-refresh.
 */
export async function initSavedLocalFonts() {
  try {
    const records = await getAllFontRecords();
    const store = useEditorStore.getState();

    for (const rec of records) {
      if (!rec?.family || !rec?.buffer) continue;
      try {
        const fontFace = new FontFace(rec.family, rec.buffer);
        const loaded = await fontFace.load();
        document.fonts.add(loaded);
        loadedLocalFontFaces.set(rec.family, loaded);
        store.addCustomFont({
          family: rec.family,
          sourceName: rec.sourceName || rec.family,
        });
      } catch (err) {
        console.warn(`[Penghapusan] Gagal register saved font "${rec.family}":`, err);
      }
    }
  } catch (err) {
    console.warn('[Penghapusan] Gagal membaca IndexedDB font:', err);
  }
}

/**
 * Load font lokal (.ttf / .otf / .woff2) milik user ke document.fonts
 * sekaligus menyimpannya secara permanen di IndexedDB ('penghapusan-fonts')!
 */
export async function loadLocalFontFile(file) {
  const store = useEditorStore.getState();
  if (!file) return null;

  try {
    const cleanFamily =
      file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .trim() || `LocalFont_${Date.now()}`;

    const buffer = await file.arrayBuffer();
    // Buat salinan buffer untuk disimpan ke IndexedDB agar tidak detached oleh FontFace
    const persistBuffer = buffer.slice(0);

    const fontFace = new FontFace(cleanFamily, buffer);
    const loadedFace = await fontFace.load();
    document.fonts.add(loadedFace);
    loadedLocalFontFaces.set(cleanFamily, loadedFace);

    try {
      await saveFontRecord({
        family: cleanFamily,
        sourceName: file.name,
        buffer: persistBuffer,
      });
    } catch (dbErr) {
      console.warn('[Penghapusan] Font dimuat tapi gagal simpan ke IndexedDB:', dbErr);
    }

    store.addCustomFont({
      family: cleanFamily,
      sourceName: file.name,
    });
    store.showToast(`Font tersimpan: ${cleanFamily}`, 'success');
    return cleanFamily;
  } catch (err) {
    console.error('[Penghapusan] Gagal load font lokal:', err);
    store.showToast('Gagal memuat file font. Pastikan format .ttf / .otf / .woff2 valid.', 'error');
    return null;
  }
}

/**
 * Hapus font lokal tersimpan dari IndexedDB, document.fonts, dan store
 */
export async function deleteSavedLocalFont(family) {
  const store = useEditorStore.getState();
  if (!family) return;

  try {
    await deleteFontRecord(family);
  } catch (err) {
    console.warn('[Penghapusan] Gagal hapus font dari IndexedDB:', err);
  }

  const face = loadedLocalFontFaces.get(family);
  if (face && document.fonts) {
    try {
      document.fonts.delete(face);
    } catch {
      // ignore
    }
    loadedLocalFontFaces.delete(family);
  }

  store.removeCustomFont(family);
  store.showToast(`Font dihapus: ${family}`, 'info');
}
