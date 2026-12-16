import { Color, Matrix4, PlaneGeometry } from 'three';
import { createFadeMesh, type FadeMesh } from '../render/fade-material';
import { GRID_D, GRID_W } from '../world/layout';
import { PICO } from '../world/palette';
import type { PlanResult } from './astar';
import { distance, type Pt } from './smooth';

const CELLS = GRID_W * GRID_D;
const EXPANDED_PEAK = 0.75;
const EXPANDED_RESIDUAL = 0.22;
const EXPANDED_FLASH = 0.3;
const RESIDUAL_FADE = 0.5;
const PATH_FADE = 0.4;
const POP_TIME = 0.1;

export interface PlanTimeline {
  driveAt: number;
  expanded: number;
}

// A* made visible: expanded cells flash dim blue in expansion order, then the final path
// lights up cell by cell in yellow, and path cells fade out once the robot has passed them.
export class PlanViz {
  readonly mesh;
  private readonly fade: FadeMesh;
  private readonly expandedAt = new Float32Array(CELLS);
  private readonly pathAt = new Float32Array(CELLS);
  private readonly goneAt = new Float32Array(CELLS);
  private order: { cell: number; denseIndex: number }[] = [];
  private nextVisit = 0;
  private residualFadeAt = Infinity;
  private goal = -1;
  private pathAlpha = 1;
  private activeUntil = -Infinity;
  private readonly colors = {
    expanded: new Color(PICO.blue),
    path: new Color(PICO.yellow),
    pop: new Color(PICO.white),
    goal: new Color(PICO.orange),
  };

  constructor() {
    this.fade = createFadeMesh(new PlaneGeometry(0.84, 0.84).rotateX(-Math.PI / 2), CELLS);
    const m = new Matrix4();
    for (let i = 0; i < CELLS; i++) this.fade.mesh.setMatrixAt(i, m.makeTranslation((i % GRID_W) + 0.5, 0.035, Math.floor(i / GRID_W) + 0.5));
    this.mesh = this.fade.mesh;
    this.reset();
  }

  private reset(): void {
    this.expandedAt.fill(Infinity);
    this.pathAt.fill(Infinity);
    this.goneAt.fill(Infinity);
  }

  // `showSearch` false draws only a faint path (idle patrols).
  start(plan: PlanResult, dense: Pt[], time: number, showSearch: boolean): PlanTimeline {
    this.reset();
    const n = plan.expanded.length;
    const expandDuration = showSearch ? Math.min(0.8, Math.max(0.4, n * 0.005)) : 0;
    if (showSearch) plan.expanded.forEach((cell, k) => (this.expandedAt[cell] = time + (k / n) * expandDuration));
    const pathStart = time + expandDuration + 0.08;
    const step = showSearch ? Math.min(0.03, Math.max(0.012, 0.4 / plan.path.length)) : 0.01;
    plan.path.forEach((cell, k) => (this.pathAt[cell] = pathStart + k * step));
    this.goal = plan.path[plan.path.length - 1];
    this.pathAlpha = showSearch ? 0.95 : 0.4;
    this.order = plan.path.map((cell) => {
      const c = { x: (cell % GRID_W) + 0.5, z: Math.floor(cell / GRID_W) + 0.5 };
      let best = 0;
      dense.forEach((p, i) => {
        if (distance(p, c) < distance(dense[best], c)) best = i;
      });
      return { cell, denseIndex: best };
    });
    this.nextVisit = 0;
    const driveAt = pathStart + plan.path.length * step + (showSearch ? 0.15 : 0);
    this.residualFadeAt = driveAt;
    this.activeUntil = Infinity;
    return { driveAt, expanded: n };
  }

  markProgress(denseIndex: number, time: number): void {
    while (this.nextVisit < this.order.length - 1 && this.order[this.nextVisit].denseIndex <= denseIndex) {
      this.goneAt[this.order[this.nextVisit].cell] = time;
      this.nextVisit++;
    }
  }

  // Fade everything that is still lit (arrival, or a new instruction interrupting the plan).
  clear(time: number): void {
    for (let i = 0; i < CELLS; i++) {
      if (this.pathAt[i] !== Infinity && this.goneAt[i] === Infinity) this.goneAt[i] = time;
    }
    this.residualFadeAt = Math.min(this.residualFadeAt, time);
    this.activeUntil = time + Math.max(PATH_FADE, RESIDUAL_FADE) + 0.05;
  }

  update(time: number): void {
    if (time > this.activeUntil) return;
    const { colors, alphas } = this.fade;
    for (let i = 0; i < CELLS; i++) {
      let a = 0;
      let color = this.colors.expanded;
      const te = this.expandedAt[i];
      if (time >= te) {
        a = Math.max(EXPANDED_RESIDUAL, EXPANDED_PEAK * (1 - (time - te) / EXPANDED_FLASH));
        if (time > this.residualFadeAt) a *= Math.max(0, 1 - (time - this.residualFadeAt) / RESIDUAL_FADE);
      }
      const tp = this.pathAt[i];
      if (time >= tp) {
        let pa = this.pathAlpha;
        if (time > this.goneAt[i]) pa *= Math.max(0, 1 - (time - this.goneAt[i]) / PATH_FADE);
        if (pa > 0) {
          a = pa;
          if (time - tp < POP_TIME) color = this.colors.pop;
          else if (i === this.goal) color = Math.floor(time * 6) % 2 ? this.colors.goal : this.colors.path;
          else color = this.colors.path;
        }
      }
      alphas.setX(i, a);
      colors.setXYZ(i, color.r, color.g, color.b);
    }
    alphas.needsUpdate = true;
    colors.needsUpdate = true;
  }
}
