import { getCanvasInstance } from './canvasRegistry';
import {
  applyCompositeToFabricImage,
  getOriginalImageData,
  prepareWritableMask,
} from './maskEngine';
import { syncLayersFromCanvas } from './layerSync';
import { pushHistory } from './historyManager';
import { useEditorStore } from '../store/useEditorStore';

const MAX_RGB_DIST = Math.sqrt(255 * 255 * 3); // ~441.673

/**
 * Jalankan Magic Wand pada layer gambar aktif di koordinat piksel lokal (localX, localY).
 * - Membaca warna dari gambar asli (Original ImageData).
 * - Contiguous ON: BFS Flood Fill berbasis Int32Array queue (cepat & aman untuk gambar resolusi tinggi).
 * - Contiguous OFF: seleksi global semua piksel dengan jarak RGB <= threshold.
 * - Menerapkan Edge Feather (0..3px) sebelum mengaplikasikan Erase atau Restore ke maskCanvas.
 */
export function applyMagicWandAtPoint(fabricObj, localPt) {
  const canvas = getCanvasInstance();
  const store = useEditorStore.getState();
  if (!canvas || !fabricObj || !localPt) return false;

  const imgData = getOriginalImageData(fabricObj.originalAssetId);
  if (!imgData) return false;

  const { width, height, data } = imgData;
  const startX = Math.floor(localPt.x);
  const startY = Math.floor(localPt.y);

  // Pastikan klik berada di dalam batas piksel gambar
  if (startX < 0 || startX >= width || startY < 0 || startY >= height) {
    store.showToast('Klik di dalam area layer gambar yang dipilih', 'info');
    return false;
  }

  const { tolerance, contiguous, mode, feather } = store.magicWandSettings;
  const maxDist = (Math.max(0, Math.min(100, tolerance)) / 100) * MAX_RGB_DIST;
  const maxDistSq = maxDist * maxDist;

  const seedIdx = (startY * width + startX) * 4;
  const sr = data[seedIdx];
  const sg = data[seedIdx + 1];
  const sb = data[seedIdx + 2];
  const sa = data[seedIdx + 3];

  const totalPixels = width * height;
  const selected = new Uint8Array(totalPixels);
  let selectedCount = 0;

  const isPixelMatch = (pixelIndex) => {
    const off = pixelIndex * 4;
    const a = data[off + 3];
    // Jika seed transparan murni, cocokkan piksel transparan juga
    if (sa < 12) return a < 12;
    if (a < 12) return false;
    const dr = data[off] - sr;
    const dg = data[off + 1] - sg;
    const db = data[off + 2] - sb;
    return dr * dr + dg * dg + db * db <= maxDistSq;
  };

  if (contiguous) {
    // BFS Flood Fill dengan ring/flat Int32Array queue (anti stack overflow & super cepat)
    const queue = new Int32Array(totalPixels);
    let head = 0;
    let tail = 0;

    const startPixel = startY * width + startX;
    selected[startPixel] = 1;
    queue[tail++] = startPixel;
    selectedCount = 1;

    while (head < tail) {
      const idx = queue[head++];
      const x = idx % width;
      const y = (idx - x) / width;

      // 4-connected neighbors: kiri, kanan, atas, bawah
      if (x > 0) {
        const left = idx - 1;
        if (!selected[left] && isPixelMatch(left)) {
          selected[left] = 1;
          queue[tail++] = left;
          selectedCount++;
        }
      }
      if (x + 1 < width) {
        const right = idx + 1;
        if (!selected[right] && isPixelMatch(right)) {
          selected[right] = 1;
          queue[tail++] = right;
          selectedCount++;
        }
      }
      if (y > 0) {
        const up = idx - width;
        if (!selected[up] && isPixelMatch(up)) {
          selected[up] = 1;
          queue[tail++] = up;
          selectedCount++;
        }
      }
      if (y + 1 < height) {
        const down = idx + width;
        if (!selected[down] && isPixelMatch(down)) {
          selected[down] = 1;
          queue[tail++] = down;
          selectedCount++;
        }
      }
    }
  } else {
    // Global color match di seluruh gambar
    for (let i = 0; i < totalPixels; i += 1) {
      if (isPixelMatch(i)) {
        selected[i] = 1;
        selectedCount++;
      }
    }
  }

  if (selectedCount === 0) return false;

  // Buat offscreen canvas seleksi (putih alpha 255 pada area cocok)
  const selCanvas = document.createElement('canvas');
  selCanvas.width = width;
  selCanvas.height = height;
  const selCtx = selCanvas.getContext('2d');
  const selImgData = selCtx.createImageData(width, height);
  const out = selImgData.data;

  for (let i = 0; i < totalPixels; i += 1) {
    if (selected[i]) {
      const off = i * 4;
      out[off] = 255;
      out[off + 1] = 255;
      out[off + 2] = 255;
      out[off + 3] = 255;
    }
  }
  selCtx.putImageData(selImgData, 0, 0);

  // Edge Feather (0..3px) agar pinggiran tidak bergerigi (jagged)
  let finalSelectionCanvas = selCanvas;
  if (feather > 0) {
    const feathered = document.createElement('canvas');
    feathered.width = width;
    feathered.height = height;
    const fCtx = feathered.getContext('2d');
    fCtx.filter = `blur(${feather}px)`;
    fCtx.drawImage(selCanvas, 0, 0);
    fCtx.filter = 'none';
    finalSelectionCanvas = feathered;
  }

  // Terapkan ke salinan mask baru (Copy-on-Write agar Undo aman)
  const writable = prepareWritableMask(fabricObj);
  if (!writable) return false;

  const maskCtx = writable.maskCanvas.getContext('2d');
  maskCtx.save();
  maskCtx.globalCompositeOperation = mode === 'restore' ? 'source-over' : 'destination-out';
  maskCtx.drawImage(finalSelectionCanvas, 0, 0);
  maskCtx.restore();

  applyCompositeToFabricImage(fabricObj, {
    showOriginal: useEditorStore.getState().holdOriginal,
  });

  canvas.requestRenderAll();
  syncLayersFromCanvas();
  pushHistory();

  const pct = ((selectedCount / totalPixels) * 100).toFixed(1);
  store.showToast(
    `Magic Wand ${mode === 'restore' ? 'Restore' : 'Erase'} (${pct}% area)`,
    'success'
  );
  return true;
}
