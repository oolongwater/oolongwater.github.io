# oolongwater.github.io

Ewen Low's personal site: an 8-bit / three.js "Robot Explorer" portfolio. A voxel TurtleBot grounds
free-form instructions to rooms of a cutaway building, plans with A*, and drives there with pure pursuit
while its LiDAR sweeps. The full resume is one click away (and is the whole page without WebGL).

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # typecheck + production build into dist/
npm run preview  # serve dist/ on http://localhost:4173
npm run qa       # headful Chrome screenshots + checks into qa-screenshots/
npm run og       # re-render the link-preview card public/og.png
```

CV content lives in `src/content/resume.ts`. See `AGENTS.md` for the code map.
