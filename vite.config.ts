import { defineConfig, type Plugin } from 'vite';
import { headMarkup, resumeMarkup } from './src/content/markup.ts';

// Renders the resume from src/content/resume.ts into index.html at build/serve time, so the
// full CV is real, indexable HTML that works without JavaScript or WebGL.
function injectResume(): Plugin {
  return {
    name: 'inject-resume',
    transformIndexHtml(html) {
      return html.replace('<!--site:head-->', headMarkup()).replace('<!--site:resume-->', resumeMarkup());
    },
  };
}

// GitHub Pages user site (oolongwater.github.io) is served from the domain root.
export default defineConfig({
  base: '/',
  plugins: [injectResume()],
  server: { port: 5173, strictPort: true },
  preview: { port: 4173, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 800 },
});
