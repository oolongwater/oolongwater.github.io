import { defineConfig } from 'vite';

// GitHub Pages user site (oolongwater.github.io) is served from the domain root.
export default defineConfig({
  base: '/',
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 800 },
});
