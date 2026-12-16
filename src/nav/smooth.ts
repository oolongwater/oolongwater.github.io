import { CatmullRomCurve3, Vector3 } from 'three';
import { CONNECTORS, GRID_W } from '../world/layout';
import { connectorOf, discIsFree } from './grid';

export interface Pt {
  x: number;
  z: number;
}

const LOS_STEP = 0.1;
const SAMPLE_SPACING = 0.08;
const START_GRACE = 0.6;

const CONNECTOR_CENTER_X = new Map(CONNECTORS.map((c) => [c.id, c.cells.reduce((sum, [x]) => sum + x + 0.5, 0) / c.cells.length]));

export function distance(a: Pt, b: Pt): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function segmentIsClear(a: Pt, b: Pt, radius: number): boolean {
  const steps = Math.max(1, Math.ceil(distance(a, b) / LOS_STEP));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    if (!discIsFree(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, radius)) return false;
  }
  return true;
}

// Cell path -> waypoints that start at the robot's actual position. Doorway (connector)
// cells are pulled onto the connector's centre line so the robot passes through the middle.
// A start that hugs an obstacle first returns to its cell centre before heading off.
export function toWaypoints(path: number[], start: Pt, clearance: number): Pt[] {
  const cells = path.length > 1 && discIsFree(start.x, start.z, clearance) ? path.slice(1) : path;
  const pts: Pt[] = [start];
  for (const cell of cells) {
    const connector = connectorOf[cell];
    const p = { x: connector ? CONNECTOR_CENTER_X.get(connector)! : (cell % GRID_W) + 0.5, z: Math.floor(cell / GRID_W) + 0.5 };
    if (distance(p, pts[pts.length - 1]) > 1e-3) pts.push(p);
  }
  return pts;
}

// Line-of-sight shortcutting: keep only the waypoints needed to stay `radius` clear of obstacles.
export function shortcut(points: Pt[], radius: number): Pt[] {
  const out = [points[0]];
  let i = 0;
  while (i < points.length - 1) {
    let j = points.length - 1;
    while (j > i + 1 && !segmentIsClear(points[i], points[j], radius)) j--;
    out.push(points[j]);
    i = j;
  }
  return out;
}

function densifyLinear(points: Pt[]): Pt[] {
  const out: Pt[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const n = Math.max(1, Math.ceil(distance(a, b) / SAMPLE_SPACING));
    for (let k = 1; k <= n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  return out;
}

// Centripetal Catmull-Rom through the shortcut waypoints, resampled at even arc length.
// Falls back to the polyline if the curve would bulge into an obstacle.
export function smoothPath(points: Pt[], clearance: number): Pt[] {
  if (points.length < 3) return densifyLinear(points);
  const curve = new CatmullRomCurve3(
    points.map((p) => new Vector3(p.x, 0, p.z)),
    false,
    'centripetal',
  );
  const n = Math.max(2, Math.ceil(curve.getLength() / SAMPLE_SPACING));
  const dense = curve.getSpacedPoints(n).map((v) => ({ x: v.x, z: v.z }));
  const start = points[0];
  const valid = dense.every((p) => distance(p, start) < START_GRACE || discIsFree(p.x, p.z, clearance));
  return valid ? dense : densifyLinear(points);
}

export function pathLength(points: Pt[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += distance(points[i - 1], points[i]);
  return total;
}
