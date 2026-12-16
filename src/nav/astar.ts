import { GRID_D, GRID_W } from '../world/layout';
import { blocked, cellIndex, proximityCost } from './grid';

const SQRT2 = Math.SQRT2;
const NEIGHBORS: [number, number, number][] = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, SQRT2],
  [1, -1, SQRT2],
  [-1, 1, SQRT2],
  [-1, -1, SQRT2],
];

export interface PlanResult {
  path: number[];
  expanded: number[];
  cost: number;
}

function octile(ax: number, az: number, bx: number, bz: number): number {
  const dx = Math.abs(ax - bx);
  const dz = Math.abs(az - bz);
  return dx + dz + (SQRT2 - 2) * Math.min(dx, dz);
}

interface OpenEntry {
  cell: number;
  f: number;
  h: number;
}

// Binary min-heap keyed by f; ties go to the smaller h so the search dives toward the goal.
// Stale entries are skipped on pop (lazy decrease-key).
class OpenSet {
  private items: OpenEntry[] = [];

  get size(): number {
    return this.items.length;
  }

  private static less(a: OpenEntry, b: OpenEntry): boolean {
    return a.f < b.f - 1e-9 || (Math.abs(a.f - b.f) <= 1e-9 && a.h < b.h);
  }

  push(entry: OpenEntry): void {
    const items = this.items;
    items.push(entry);
    let k = items.length - 1;
    while (k > 0) {
      const parent = (k - 1) >> 1;
      if (!OpenSet.less(items[k], items[parent])) break;
      [items[k], items[parent]] = [items[parent], items[k]];
      k = parent;
    }
  }

  pop(): OpenEntry {
    const items = this.items;
    const top = items[0];
    const last = items.pop()!;
    if (items.length === 0) return top;
    items[0] = last;
    let k = 0;
    for (;;) {
      const l = 2 * k + 1;
      const r = l + 1;
      let m = k;
      if (l < items.length && OpenSet.less(items[l], items[m])) m = l;
      if (r < items.length && OpenSet.less(items[r], items[m])) m = r;
      if (m === k) break;
      [items[k], items[m]] = [items[m], items[k]];
      k = m;
    }
    return top;
  }
}

// 8-connected A* with an octile heuristic. Diagonal moves are only allowed when both
// orthogonal neighbours are free, so the plan never cuts a wall corner.
export function astar(start: [number, number], goal: [number, number]): PlanResult | null {
  const n = GRID_W * GRID_D;
  const g = new Float64Array(n).fill(Infinity);
  const parent = new Int32Array(n).fill(-1);
  const closed = new Uint8Array(n);
  const open = new OpenSet();
  const expanded: number[] = [];

  const s = cellIndex(start[0], start[1]);
  const t = cellIndex(goal[0], goal[1]);
  if (blocked[s] || blocked[t]) return null;
  g[s] = 0;
  const h0 = octile(start[0], start[1], goal[0], goal[1]);
  open.push({ cell: s, f: h0, h: h0 });

  while (open.size > 0) {
    const { cell: cur } = open.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === t) break;
    expanded.push(cur);
    const cx = cur % GRID_W;
    const cz = (cur / GRID_W) | 0;
    for (const [dx, dz, step] of NEIGHBORS) {
      const nx = cx + dx;
      const nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= GRID_W || nz >= GRID_D) continue;
      const ni = cellIndex(nx, nz);
      if (blocked[ni] || closed[ni]) continue;
      if (dx !== 0 && dz !== 0 && (blocked[cellIndex(cx + dx, cz)] || blocked[cellIndex(cx, cz + dz)])) continue;
      const cost = g[cur] + step + proximityCost[ni];
      if (cost >= g[ni]) continue;
      g[ni] = cost;
      parent[ni] = cur;
      const h = octile(nx, nz, goal[0], goal[1]);
      open.push({ cell: ni, f: cost + h, h });
    }
  }

  if (!closed[t]) return null;
  const path: number[] = [];
  for (let c = t; c !== -1; c = parent[c]) path.push(c);
  path.reverse();
  return { path, expanded, cost: g[t] };
}
