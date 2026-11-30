import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// base = nombre del repositorio en GitHub Pages (https://usuario.github.io/vidri-productividad/)
export default defineConfig({
  base: process.env.VITE_BASE ?? '/vidri-productividad/',
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        preparadores: resolve(import.meta.dirname, 'preparadores/index.html'),
      },
    },
  },
});
