/**
 * Load File / Blob menjadi HTMLImageElement + DataURL
 */
export function loadImageFromBlob(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      loadImageFromUrl(dataUrl)
        .then((img) => resolve({ img, dataUrl }))
        .catch(reject);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(blob);
  });
}

export function loadImageFromUrl(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar.'));
    img.src = url;
  });
}

/**
 * Ekstrak file gambar dari DataTransfer (drag & drop atau clipboard paste)
 */
export function extractImageFiles(dataTransfer) {
  if (!dataTransfer) return [];
  const files = [];

  if (dataTransfer.items && dataTransfer.items.length > 0) {
    for (const item of dataTransfer.items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
  } else if (dataTransfer.files && dataTransfer.files.length > 0) {
    for (const file of dataTransfer.files) {
      if (file.type.startsWith('image/')) {
        files.push(file);
      }
    }
  }

  return files;
}
