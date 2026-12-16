import { CONNECTORS, GRID_D, GRID_W, MAP, PROPS, roomLetterToId, wallHeightAt, type RoomId } from '../world/layout';

// Object-aware occupancy grid derived from the ASCII map plus prop footprints.
export const blocked = new Uint8Array(GRID_W * GRID_D);
export const obstacleTop = new Float32Array(GRID_W * GRID_D);
export const connectorOf = new Uint8Array(GRID_W * GRID_D);
export const roomOf: (RoomId | null)[] = new Array(GRID_W * GRID_D).fill(null);

export function cellIndex(x: number, z: number): number {
  return z * GRID_W + x;
}

export function inBounds(x: number, z: number): boolean {
  return x >= 0 && z >= 0 && x < GRID_W && z < GRID_D;
}

export function isFree(x: number, z: number): boolean {
  return inBounds(x, z) && blocked[cellIndex(x, z)] === 0;
}

export function cellOf(worldX: number, worldZ: number): [number, number] {
  return [Math.floor(worldX), Math.floor(worldZ)];
}

MAP.forEach((row, z) => {
  [...row].forEach((c, x) => {
    const i = cellIndex(x, z);
    if (c === '#') {
      blocked[i] = 1;
      obstacleTop[i] = wallHeightAt(x, z);
      return;
    }
    roomOf[i] = roomLetterToId(c);
  });
});

for (const connector of CONNECTORS) {
  for (const [x, z] of connector.cells) connectorOf[cellIndex(x, z)] = connector.id;
}

for (const p of PROPS) {
  if (!p.blocks) continue;
  for (let z = p.z; z < p.z + p.d; z++) {
    for (let x = p.x; x < p.x + p.w; x++) {
      blocked[cellIndex(x, z)] = 1;
      obstacleTop[cellIndex(x, z)] = p.h;
    }
  }
}

// Cells touching an obstacle cost a little more, which keeps plans centred in corridors and doorways.
export const proximityCost = new Float32Array(GRID_W * GRID_D);
for (let z = 0; z < GRID_D; z++) {
  for (let x = 0; x < GRID_W; x++) {
    let near = false;
    for (let dz = -1; dz <= 1 && !near; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (inBounds(x + dx, z + dz) && blocked[cellIndex(x + dx, z + dz)]) near = true;
      }
    }
    proximityCost[cellIndex(x, z)] = near ? 0.6 : 0;
  }
}

// True when a disc of `radius` centred at (px, pz) overlaps no blocked cell.
export function discIsFree(px: number, pz: number, radius: number): boolean {
  const x0 = Math.floor(px - radius);
  const x1 = Math.floor(px + radius);
  const z0 = Math.floor(pz - radius);
  const z1 = Math.floor(pz + radius);
  for (let z = z0; z <= z1; z++) {
    for (let x = x0; x <= x1; x++) {
      if (inBounds(x, z) && !blocked[cellIndex(x, z)]) continue;
      const nx = Math.max(x, Math.min(px, x + 1));
      const nz = Math.max(z, Math.min(pz, z + 1));
      if ((px - nx) ** 2 + (pz - nz) ** 2 < radius * radius) return false;
    }
  }
  return true;
}
