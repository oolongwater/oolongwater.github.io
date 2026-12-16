import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
} from 'three';
import { createFadeMesh, type FadeMesh } from '../render/fade-material';
import { PICO } from '../world/palette';
import { LIDAR_HEIGHT, type Robot } from '../world/robot';
import { blocked, cellIndex, inBounds, obstacleTop } from './grid';

export const RAYS_PER_REV = 64;
export const RANGE = 7;
const DOT_CAPACITY = 192;
const DOT_LIFE = 1.1;
const RAY_CAPACITY = 40;
const RAY_LIFE = 0.22;
const RAY_ALPHA = 0.45;

interface RayHit {
  distance: number;
  cell: number;
}

// Amanatides-Woo DDA through the occupancy grid; returns the first blocked cell hit.
function castRay(ox: number, oz: number, angle: number, range: number): RayHit {
  const dx = Math.cos(angle);
  const dz = Math.sin(angle);
  let cx = Math.floor(ox);
  let cz = Math.floor(oz);
  const stepX = dx > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;
  const tDeltaX = Math.abs(dx) < 1e-9 ? Infinity : Math.abs(1 / dx);
  const tDeltaZ = Math.abs(dz) < 1e-9 ? Infinity : Math.abs(1 / dz);
  let tMaxX = tDeltaX === Infinity ? Infinity : (dx > 0 ? cx + 1 - ox : ox - cx) * tDeltaX;
  let tMaxZ = tDeltaZ === Infinity ? Infinity : (dz > 0 ? cz + 1 - oz : oz - cz) * tDeltaZ;
  for (;;) {
    let t: number;
    if (tMaxX < tMaxZ) {
      cx += stepX;
      t = tMaxX;
      tMaxX += tDeltaX;
    } else {
      cz += stepZ;
      t = tMaxZ;
      tMaxZ += tDeltaZ;
    }
    if (t > range) return { distance: range, cell: -1 };
    if (!inBounds(cx, cz)) return { distance: t, cell: -1 };
    const cell = cellIndex(cx, cz);
    if (blocked[cell]) return { distance: t, cell };
  }
}

// Spinning 2D LiDAR: rays fire as the puck sweeps past each angular bin; returns persist as
// glowing dots that fade like an accumulating scan, with faint beams for the newest rays.
export class Lidar {
  readonly group = new Group();
  hitsPerRev = 0;
  private readonly dots: FadeMesh;
  private readonly dotBirth = new Float32Array(DOT_CAPACITY).fill(-Infinity);
  private nextDot = 0;
  private readonly rayPositions = new Float32Array(RAY_CAPACITY * 6);
  private readonly rayColors = new Float32Array(RAY_CAPACITY * 8);
  private readonly rayBirth = new Float32Array(RAY_CAPACITY).fill(-Infinity);
  private readonly rays: LineSegments;
  private nextRay = 0;
  private lastSweep = 0;
  private hitCount = 0;
  private readonly m = new Matrix4();
  private readonly red = new Color(PICO.red);

  constructor() {
    this.dots = createFadeMesh(new BoxGeometry(0.11, 0.11, 0.11), DOT_CAPACITY);
    for (let i = 0; i < DOT_CAPACITY; i++) {
      this.dots.colors.setXYZ(i, this.red.r, this.red.g, this.red.b);
      this.dots.mesh.setMatrixAt(i, this.m.makeTranslation(0, -100, 0));
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(this.rayPositions, 3));
    geo.setAttribute('color', new BufferAttribute(this.rayColors, 4));
    this.rays = new LineSegments(
      geo,
      new LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending }),
    );
    this.rays.frustumCulled = false;
    this.group.add(this.dots.mesh, this.rays);
  }

  update(robot: Robot, time: number): void {
    if (robot.lidarOn) this.sweep(robot, time);
    this.fade(time);
  }

  private sweep(robot: Robot, time: number): void {
    const step = (Math.PI * 2) / RAYS_PER_REV;
    let k = Math.floor(this.lastSweep / step) + 1;
    const end = robot.lidarAngle;
    let fired = 0;
    while (k * step <= end && fired < RAYS_PER_REV) {
      this.fire(robot, (robot.heading + k * step) % (Math.PI * 2), time);
      if (k % RAYS_PER_REV === 0) {
        this.hitsPerRev = this.hitCount;
        this.hitCount = 0;
      }
      k++;
      fired++;
    }
    this.lastSweep = end;
  }

  private fire(robot: Robot, angle: number, time: number): void {
    const hit = castRay(robot.x, robot.z, angle, RANGE);
    const hx = robot.x + Math.cos(angle) * (hit.distance - 0.03);
    const hz = robot.z + Math.sin(angle) * (hit.distance - 0.03);
    const hy = hit.cell >= 0 ? Math.min(LIDAR_HEIGHT, obstacleTop[hit.cell] - 0.05) : LIDAR_HEIGHT;
    if (hit.cell >= 0) {
      this.hitCount++;
      const i = this.nextDot;
      this.nextDot = (i + 1) % DOT_CAPACITY;
      this.dots.mesh.setMatrixAt(i, this.m.makeTranslation(hx, hy, hz));
      this.dotBirth[i] = time;
      this.dots.mesh.instanceMatrix.needsUpdate = true;
    }
    const r = this.nextRay;
    this.nextRay = (r + 1) % RAY_CAPACITY;
    this.rayPositions.set([robot.x, LIDAR_HEIGHT, robot.z, hx, hy, hz], r * 6);
    this.rayBirth[r] = time;
  }

  private fade(time: number): void {
    for (let i = 0; i < DOT_CAPACITY; i++) {
      const age = time - this.dotBirth[i];
      this.dots.alphas.setX(i, age < DOT_LIFE ? 1 - age / DOT_LIFE : 0);
    }
    this.dots.alphas.needsUpdate = true;
    for (let r = 0; r < RAY_CAPACITY; r++) {
      const age = time - this.rayBirth[r];
      const a = age < RAY_LIFE ? RAY_ALPHA * (1 - age / RAY_LIFE) : 0;
      for (let v = 0; v < 2; v++) this.rayColors.set([this.red.r, this.red.g, this.red.b, v === 0 ? a * 0.4 : a], r * 8 + v * 4);
    }
    this.rays.geometry.attributes.position.needsUpdate = true;
    this.rays.geometry.attributes.color.needsUpdate = true;
  }
}
