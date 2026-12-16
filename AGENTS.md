# AGENTS.md

Ewen Low's personal site: an 8-bit / three.js "Robot Explorer" portfolio (Vite + vanilla TypeScript + three + GSAP).

## Commands

- `npm install`
- `npm run dev`: dev server on http://localhost:5173 (strict port). Restart it after editing `src/content/resume.ts` or `src/content/markup.ts`: the resume HTML is rendered by the Vite config, which the dev server does not reload.
- `npm run build`: `tsc --noEmit` typecheck, then the production build into `dist/`.
- `npm run preview`: serves `dist/` on http://localhost:4173.
- `npm run qa [url]`: headful Chrome via puppeteer-core (real GPU). Saves screenshots to `qa-screenshots/` (gitignored) and prints a JSON report (FPS, GPU, reduced-motion / no-WebGL / blocked-audio checks). Needs the dev or preview server running; Chrome must be at `/Applications/Google Chrome.app`.
- `npm run og [url]`: re-renders the link-preview card `public/og.png` (1200x630) from the running site. Re-run and commit it after visible changes to the landing view.

## Where things live

- **All CV content: `src/content/resume.ts`.** Single source of truth. Never add claims that are not on the CV, and never put the phone number in the site's text or code. The only copy is inside `public/Ewen_Low_CV.pdf`, Ewen's original CV, which he chose to publish as-is.
- The LinkedIn URL in `PROFILE` is not on the CV; Ewen supplied it directly.
- `src/content/markup.ts` renders the resume into `index.html` at build/serve time (plugin in `vite.config.ts`), so the full CV is indexable and works without JavaScript or WebGL.
- `src/world/layout.ts`: ASCII map, rooms, connectors (doorways), prop footprints, destinations.
- `src/nav/`: occupancy grid, A*, path smoothing, LiDAR raycasts, A* visualisation, instruction grounding.
- `src/world/`: building voxels, props, robot and pure-pursuit controller, sky, in-world screens.
- `src/render/pipeline.ts`: renderer, orthographic camera, RenderPixelatedPass, pixel snapping, camera framing.
- `src/ui/`: DOM UI (top bar, instruction box, dialog, toasts, labels, HUD, resume overlay) and the one stylesheet `pixel.css`.
- `src/app/explorer.ts`: orchestration (intro, instruction -> plan -> drive loop, camera, achievements).

## Conventions

- Constants are hardcoded at module top; no env-var tunables.
- Flat colours come from the PICO-8 palette in `src/world/palette.ts` (`pixel.css` mirrors it as CSS variables).
- Anything that must not get pixel-pass outlines (transparent or line overlays) goes under `pipeline.overlays`.

## Deploy

GitHub Pages user site (`base: '/'`) at https://oolongwater.github.io. `.github/workflows/deploy.yml` builds every pull request as a check; pushes to `main` build and deploy `dist/` to Pages. Ship changes through a PR into `main`; never push site changes to `main` directly.
