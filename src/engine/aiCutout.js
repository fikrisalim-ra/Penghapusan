import { getCanvasInstance } from './canvasRegistry';
import { ensureAutoTargetImageLayer } from './coordinateMapper';
import {
  applyCompositeToFabricImage,
  createMaskFromAlphaImage,
  getOriginalAsset,
} from './maskEngine';
import { syncLayersFromCanvas } from './layerSync';
import { pushHistory } from './historyManager';
import { useEditorStore } from '../store/useEditorStore';
import { loadImageFromUrl } from '../utils/imageLoader';

/**
 * Deteksi apakah WebGPU benar-benar tersedia & punya GPU adapter aktif
 */
async function isWebGpuSupported() {
  try {
    if (typeof navigator === 'undefined' || !navigator.gpu) return false;
    const adapter = await navigator.gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

/**
 * Menjalankan AI Auto Cutout 100% client-side menggunakan @imgly/background-removal.
 * - Default memakai device: 'gpu' (WebGPU) dengan auto-fallback ke 'cpu' jika tidak didukung / gagal.
 * - Mendukung model 'isnet_quint8' (Fast, default) & 'isnet_fp16' (High Quality).
 * - Hasilnya diterapkan sebagai Non-Destructive Alpha Mask di maskEngine.js.
 */
export async function runAiAutoCutout() {
  const store = useEditorStore.getState();
  if (store.aiStatus.active) return;

  const canvas = getCanvasInstance();
  if (!canvas) return;

  const active = ensureAutoTargetImageLayer();
  if (!active || !active.originalAssetId) {
    store.showToast('Tambahkan / buka 1 layer gambar terlebih dahulu untuk AI Auto Cutout', 'info');
    return;
  }

  const asset = getOriginalAsset(active.originalAssetId);
  if (!asset) {
    store.showToast('Sumber gambar asli tidak ditemukan', 'error');
    return;
  }

  const targetLayer = active;
  const selectedModel = store.aiModel || 'isnet_quint8';
  const modelLabel = selectedModel === 'isnet_fp16' ? 'High Quality (fp16)' : 'Fast (quint8)';

  const webGpuReady = await isWebGpuSupported();
  let activeDevice = webGpuReady ? 'gpu' : 'cpu';

  store.setAiStatus({
    active: true,
    layerId: targetLayer.layerId,
    engine: activeDevice === 'gpu' ? 'WebGPU' : 'CPU',
    stage: 'Menyiapkan engine AI...',
    progress: 5,
    detail: `Model: ${modelLabel} — aset model otomatis di-cache di browser.`,
  });

  const executeInference = async (removeBackground, device) => {
    const engineTag = device === 'gpu' ? 'WebGPU' : 'CPU';
    useEditorStore.getState().setAiStatus({ engine: engineTag });

    return removeBackground(asset.blob, {
      device,
      model: selectedModel,
      output: {
        format: 'image/png',
        quality: 1,
      },
      progress: (key, current, total) => {
        const ratio = total > 0 ? Math.min(1, current / total) : 0;
        const pct = Math.round(ratio * 100);
        const isFetch = typeof key === 'string' && key.includes('fetch');
        const isCompute = typeof key === 'string' && key.includes('compute');

        let stage = 'Memproses AI Cutout...';
        let detail = `Model: ${modelLabel}`;
        let visualProgress = 10 + Math.round(ratio * 85);

        if (isFetch) {
          stage = 'Mengunduh model AI ke browser...';
          detail = `${modelLabel} (${pct}%) — tersimpan di cache setelah selesai.`;
          visualProgress = Math.max(8, Math.round(ratio * 70));
        } else if (isCompute) {
          stage = 'Memisahkan objek dari background...';
          detail = `Inferensi lokal via ${engineTag} (${pct}%)`;
          visualProgress = 70 + Math.round(ratio * 25);
        }

        useEditorStore.getState().setAiStatus({
          stage,
          progress: Math.min(96, visualProgress),
          detail,
          engine: engineTag,
        });
      },
    });
  };

  try {
    const { removeBackground } = await import('@imgly/background-removal');

    let resultBlob;
    try {
      resultBlob = await executeInference(removeBackground, activeDevice);
    } catch (gpuErr) {
      if (activeDevice === 'gpu') {
        console.warn('[Penghapusan] WebGPU gagal, fallback ke CPU:', gpuErr);
        activeDevice = 'cpu';
        useEditorStore.getState().setAiStatus({
          engine: 'CPU',
          stage: 'Beralih ke mode CPU...',
          progress: 12,
          detail: 'WebGPU tidak didukung di perangkat ini, melanjutkan dengan CPU/WASM.',
        });
        resultBlob = await executeInference(removeBackground, 'cpu');
      } else {
        throw gpuErr;
      }
    }

    useEditorStore.getState().setAiStatus({
      stage: 'Menerapkan non-destructive mask...',
      progress: 98,
      detail: 'Menyusun layer mask agar bisa dirapikan dengan Brush/Wand/Pen.',
    });

    const cutoutUrl = URL.createObjectURL(resultBlob);
    try {
      const cutoutImg = await loadImageFromUrl(cutoutUrl);
      const maskAssetId = createMaskFromAlphaImage(cutoutImg, asset.width, asset.height);

      targetLayer.maskAssetId = maskAssetId;
      targetLayer.hasCutout = true;

      applyCompositeToFabricImage(targetLayer, {
        showOriginal: useEditorStore.getState().holdOriginal,
      });

      canvas.requestRenderAll();
      syncLayersFromCanvas();
      pushHistory();

      const engineLabel = activeDevice === 'gpu' ? 'WebGPU' : 'CPU';
      useEditorStore.getState().showToast(
        `AI Cutout selesai (${engineLabel} • ${selectedModel === 'isnet_fp16' ? 'HQ' : 'Fast'})! Tahan \` untuk intip asli.`,
        'success'
      );
    } finally {
      URL.revokeObjectURL(cutoutUrl);
    }
  } catch (err) {
    console.error('[Penghapusan] AI Cutout error:', err);
    useEditorStore
      .getState()
      .showToast(
        `AI Cutout gagal: ${err?.message || 'Cek koneksi internet saat unduh model pertama kali.'}`,
        'error'
      );
  } finally {
    useEditorStore.getState().resetAiStatus();
  }
}
