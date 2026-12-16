import { BoxGeometry, Color, Matrix4 } from 'three';
import { createFadeMesh, type FadeMesh } from '../render/fade-material';
import { GRID_D, GRID_W } from './layout';
import { PICO } from './palette';
import { mulberry32 } from './random';

const COUNT = 40;
const RISE = 1.8;

interface Mote {
  x: number;
  z: number;
  phase: number;
  speed: number;
}

// Dust motes drifting up through the building, one art-pixel each.
export class Dust {
  readonly mesh;
  private readonly fade: FadeMesh;
  private readonly motes: Mote[];
  private readonly m = new Matrix4();

  constructor() {
    this.fade = createFadeMesh(new BoxGeometry(0.06, 0.06, 0.06), COUNT);
    this.mesh = this.fade.mesh;
    const rand = mulberry32(5);
    const colors = [new Color(PICO.white), new Color(PICO.peach), new Color(PICO.lightGrey)];
    this.motes = Array.from({ length: COUNT }, (_, i) => {
      const c = colors[i % colors.length];
      this.fade.colors.setXYZ(i, c.r, c.g, c.b);
      return { x: 1 + rand() * (GRID_W - 2), z: 1 + rand() * (GRID_D - 2), phase: rand() * 10, speed: 0.08 + rand() * 0.12 };
    });
  }

  update(time: number): void {
    this.motes.forEach((mote, i) => {
      const cycle = (time * mote.speed + mote.phase) % 1;
      const y = 0.3 + cycle * RISE;
      this.m.makeTranslation(mote.x + Math.sin(time * 0.5 + mote.phase) * 0.3, y, mote.z + Math.cos(time * 0.4 + mote.phase) * 0.3);
      this.fade.mesh.setMatrixAt(i, this.m);
      this.fade.alphas.setX(i, Math.sin(cycle * Math.PI) * 0.6);
    });
    this.fade.mesh.instanceMatrix.needsUpdate = true;
    this.fade.alphas.needsUpdate = true;
  }
}
