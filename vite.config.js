import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Konfigurasi Vite siap deploy ke GitHub Pages (pakai relative base './' agar aman di subpath repo mana pun)
export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  optimizeDeps: {
    // Hindari Vite mem-bundle ulang modul WASM/ONNX milik @imgly/background-removal saat dev
    exclude: ['@imgly/background-removal'],
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
