import { getCanvasInstance } from './canvasRegistry';
import { refreshAllLayerComposites } from './maskEngine';
import { useEditorStore } from '../store/useEditorStore';

/**
 * Render area Artboard secara bersih (tanpa checkerboard, tanpa selection box,
 * tanpa red mask overlay / ghost original / holdOriginal) presisi sesuai resolusi Artboard.
 */
function renderArtboardToCanvas() {
  const canvas = getCanvasInstance();
  if (!canvas) return null;

  const store = useEditorStore.getState();
  const { width, height } = store.artboard;

  const prevVpt = [...canvas.viewportTransform];
  const prevActive = canvas.getActiveObject();

  try {
    // Pastikan semua layer dirender bersih (tanpa overlay merah/ghost/holdOriginal)
    refreshAllLayerComposites(canvas, { isExporting: true });

    canvas.discardActiveObject();
    canvas.__isExporting = true;
    canvas.setViewportTransform([1, 0, 0, 1, 0, 0]);
    canvas.renderAll();

    const outCanvas = canvas.toCanvasElement(1, {
      left: 0,
      top: 0,
      width,
      height,
    });

    return outCanvas;
  } finally {
    canvas.__isExporting = false;
    canvas.setViewportTransform(prevVpt);
    // Kembalikan visual preview (misal Live Mask Overlay / Ghost Original / Hold Original)
    refreshAllLayerComposites(canvas);
    if (prevActive) {
      canvas.setActiveObject(prevActive);
    }
    canvas.requestRenderAll();
  }
}

function canvasToBlob(canvasEl, mimeType = 'image/png', quality = 0.92) {
  return new Promise((resolve, reject) => {
    canvasEl.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Gagal mengonversi kanvas ke gambar.'));
      },
      mimeType,
      quality
    );
  });
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportArtboard(format = 'png') {
  const store = useEditorStore.getState();
  const out = renderArtboardToCanvas();
  if (!out) return;

  try {
    const isWebp = format === 'webp';
    const mime = isWebp ? 'image/webp' : 'image/png';
    const ext = isWebp ? 'webp' : 'png';
    const blob = await canvasToBlob(out, mime, 0.92);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    triggerDownload(blob, `penghapusan-${stamp}.${ext}`);
    store.showToast(`Berhasil export ${ext.toUpperCase()} (${out.width}×${out.height})`, 'success');
  } catch (err) {
    console.error('[Penghapusan] Export error:', err);
    store.showToast('Gagal mengekspor gambar', 'error');
  }
}

export async function copyArtboardPngToClipboard() {
  const store = useEditorStore.getState();
  const out = renderArtboardToCanvas();
  if (!out) return;

  try {
    if (!navigator.clipboard || typeof window.ClipboardItem === 'undefined') {
      throw new Error('Browser tidak mendukung Clipboard Image API (butuh HTTPS / localhost).');
    }
    const blob = await canvasToBlob(out, 'image/png');
    await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
    store.showToast('PNG transparan disalin ke clipboard!', 'success');
  } catch (err) {
    console.error('[Penghapusan] Copy PNG error:', err);
    store.showToast(err?.message || 'Gagal menyalin PNG ke clipboard', 'error');
  }
}
