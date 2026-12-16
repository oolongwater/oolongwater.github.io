import {
  BoxGeometry,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  MeshToonMaterial,
  Vector3,
  type Scene,
} from 'three';
import { cellIndex, roomOf } from '../nav/grid';
import {
  CONNECTORS,
  GRID_D,
  GRID_W,
  MAP,
  PLACE_BY_ID,
  ROOMS,
  SPAWN_PLACE,
  wallHeightAt,
  type RoomId,
} from './layout';
import { PICO } from './palette';
import { mulberry32 } from './random';
import { BoxBatch, GLOW_VERTEX_MATERIAL, GRADIENT_MAP, TOON_VERTEX_MATERIAL } from './voxel-batch';

const SLAB = 0.25;
const ISLAND_MARGIN = 3;
const GRASS_TOP = -0.25;
const DROP_DURATION = 0.42;
const HOVER_BOOST = 0.32;
const HOVER_RATE = 10;

// Window openings on the two tall back walls: [x, z] of the first cell, and run direction.
const WINDOWS: { x: number; z: number; alongX: boolean }[] = [
  { x: 3, z: 0, alongX: true },
  { x: 10, z: 0, alongX: true },
  { x: 17, z: 0, alongX: true },
  { x: 0, z: 2, alongX: false },
  { x: 0, z: 9, alongX: false },
  { x: 0, z: 17, alongX: false },
];

function isWindow(x: number, z: number, layer: number): boolean {
  if (layer < 3 || layer > 5) return false;
  return WINDOWS.some((w) => (w.alongX ? z === w.z && (x === w.x || x === w.x + 1) : x === w.x && (z === w.z || z === w.z + 1)));
}

function shade(hex: string, factor: number): Color {
  return new Color(hex).multiplyScalar(factor);
}

function floorColor(room: RoomId, x: number, z: number): Color {
  const def = ROOMS.find((r) => r.id === room)!;
  const odd = (x + z) % 2 === 1;
  switch (room) {
    case 'lobby':
      return new Color(odd ? PICO.lightGrey : PICO.white);
    case 'workshop':
      return shade(def.floor, z % 2 ? 0.86 : 1);
    default:
      return shade(def.floor, odd ? 0.86 : 1);
  }
}

interface VoxelSpec {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  color: Color;
  delay: number;
  drop: number;
}

export class Building {
  readonly group = new Group();
  readonly decor = new Group();
  readonly light: DirectionalLight;
  private readonly voxels: InstancedMesh;
  private readonly specs: VoxelSpec[] = [];
  private readonly floorTiles = new Map<RoomId, { index: number; color: Color }[]>();
  private readonly hover = new Map<RoomId, number>();
  private hoverTarget: RoomId | null = null;
  private readonly rocks: { mesh: Mesh; base: number; phase: number }[] = [];
  private readonly tmpColor = new Color();
  readonly introEnd: number;

  constructor(scene: Scene) {
    this.buildIsland();
    this.buildFloorsAndWalls();

    this.voxels = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshToonMaterial({ gradientMap: GRADIENT_MAP }), this.specs.length);
    this.voxels.castShadow = true;
    this.voxels.receiveShadow = true;
    this.voxels.frustumCulled = false;
    this.specs.forEach((s, i) => this.voxels.setColorAt(i, s.color));
    this.group.add(this.voxels);
    this.introEnd = Math.max(...this.specs.map((s) => s.delay)) + DROP_DURATION;
    this.setIntroTime(Infinity);

    this.buildDecor();
    this.group.add(this.decor);
    for (const room of ROOMS) this.hover.set(room.id, 0);

    const hemi = new HemisphereLight(PICO.white, PICO.darkBlue, 1.5);
    this.light = new DirectionalLight(PICO.white, 2.3);
    const center = new Vector3(GRID_W / 2, 0, GRID_D / 2);
    this.light.position.copy(center).add(new Vector3(-0.4, 1, 0.3).multiplyScalar(40));
    this.light.target.position.copy(center);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(2048, 2048);
    const cam = this.light.shadow.camera;
    cam.left = -24;
    cam.right = 24;
    cam.top = 24;
    cam.bottom = -24;
    cam.near = 1;
    cam.far = 90;
    this.light.shadow.bias = -0.0004;
    this.light.shadow.normalBias = 0.02;
    scene.add(hemi, this.light, this.light.target, this.group);
  }

  private push(spec: VoxelSpec): number {
    this.specs.push(spec);
    return this.specs.length - 1;
  }

  private buildIsland(): void {
    const rand = mulberry32(11);
    const cx = GRID_W / 2;
    const cz = GRID_D / 2;
    for (let z = -ISLAND_MARGIN; z < GRID_D + ISLAND_MARGIN; z++) {
      for (let x = -ISLAND_MARGIN; x < GRID_W + ISLAND_MARGIN; x++) {
        const px = x + 0.5;
        const pz = z + 0.5;
        const ox = Math.max(-px, 0, px - GRID_W);
        const oz = Math.max(-pz, 0, pz - GRID_D);
        const outside = Math.hypot(ox, oz);
        if (outside > ISLAND_MARGIN - 0.6 + rand() * 0.9) continue;
        const under = outside === 0;
        const rn = Math.hypot((px - cx) / (cx + ISLAND_MARGIN), (pz - cz) / (cz + ISLAND_MARGIN));
        const depth = Math.round((2 + 7.5 * Math.max(0, 1 - rn) ** 1.3 + rand() * 1.5) * 2) / 2;
        const top = under ? GRASS_TOP : GRASS_TOP - SLAB;
        const delay = rn * 0.35;
        if (!under) {
          const tuft = rand() < 0.07;
          this.push({ x: px, y: top + SLAB / 2, z: pz, sx: 1, sy: SLAB, sz: 1, color: new Color(tuft ? PICO.green : PICO.darkGreen), delay, drop: -4 });
        }
        const dirtTop = top;
        this.push({
          x: px,
          y: dirtTop - 0.5,
          z: pz,
          sx: 1,
          sy: 1,
          sz: 1,
          color: shade(PICO.brown, rand() < 0.3 ? 0.78 : 1),
          delay,
          drop: -4,
        });
        const stoneTop = dirtTop - 1;
        const stoneH = Math.max(0.5, depth - 1);
        this.push({
          x: px,
          y: stoneTop - stoneH / 2,
          z: pz,
          sx: 1,
          sy: stoneH,
          sz: 1,
          color: rand() < 0.2 ? new Color(PICO.indigo).multiplyScalar(0.8) : shade(PICO.darkGrey, rand() < 0.4 ? 0.8 : 1),
          delay,
          drop: -4,
        });
      }
    }
  }

  private buildFloorsAndWalls(): void {
    const spawn = PLACE_BY_ID[SPAWN_PLACE].goal;
    const maxDist = Math.hypot(GRID_W, GRID_D);
    MAP.forEach((row, z) => {
      [...row].forEach((c, x) => {
        const jitter = ((x * 7 + z * 13) % 10) / 10;
        if (c !== '#') {
          const room = roomOf[cellIndex(x, z)];
          const connector = c >= '1' && c <= '9';
          const color = connector ? new Color(PICO.darkGrey) : floorColor(room!, x, z);
          const delay = 0.2 + (Math.hypot(x - spawn[0], z - spawn[1]) / maxDist) * 0.55;
          const index = this.push({ x: x + 0.5, y: -SLAB / 2, z: z + 0.5, sx: 1, sy: SLAB, sz: 1, color, delay, drop: 3 });
          if (room && !connector) {
            const list = this.floorTiles.get(room) ?? [];
            list.push({ index, color: color.clone() });
            this.floorTiles.set(room, list);
          }
          return;
        }
        const layers = Math.round(wallHeightAt(x, z) / SLAB);
        for (let k = 0; k < layers; k++) {
          let color = shade(PICO.lightGrey, k % 2 ? 0.9 : 1);
          if (k === layers - 1) color = new Color(PICO.white);
          if (isWindow(x, z, k)) color = new Color(k === 4 ? PICO.blue : PICO.darkBlue);
          this.push({
            x: x + 0.5,
            y: k * SLAB + SLAB / 2,
            z: z + 0.5,
            sx: 1,
            sy: SLAB,
            sz: 1,
            color,
            delay: 0.5 + k * 0.045 + jitter * 0.25,
            drop: 2.5,
          });
        }
      });
    });
  }

  private buildDecor(): void {
    const solid = new BoxBatch();
    const glow = new BoxBatch();
    const rand = mulberry32(23);

    // Connector thresholds: a thin "sensor beam" across each doorway and a green
    // open-state light on both jambs (connectors are open/constrained/blocked in the schema).
    for (const connector of CONNECTORS) {
      const xs = connector.cells.map(([x]) => x);
      const z = connector.cells[0][1];
      const x0 = Math.min(...xs);
      const x1 = Math.max(...xs) + 1;
      glow.box((x0 + x1) / 2, 0.005, z + 0.5, x1 - x0 - 0.1, 0.02, 0.12, PICO.blue);
      for (const jx of [x0 - 0.5, x1 + 0.5]) {
        solid.box(jx, 0.75, z + 0.5, 0.36, 0.18, 0.36, PICO.darkGrey);
        glow.box(jx, 0.93, z + 0.5, 0.16, 0.1, 0.16, PICO.green);
      }
    }

    // Bushes and flowers scattered on the grass ring.
    const grassCells: [number, number][] = [];
    for (let z = -ISLAND_MARGIN + 1; z < GRID_D + ISLAND_MARGIN - 1; z++) {
      for (let x = -ISLAND_MARGIN + 1; x < GRID_W + ISLAND_MARGIN - 1; x++) {
        const outside = x < 0 || z < 0 || x >= GRID_W || z >= GRID_D;
        const nearEdge = x < -1 || z < -1 || x > GRID_W || z > GRID_D;
        if (outside && !nearEdge) grassCells.push([x, z]);
      }
    }
    for (const [x, z] of grassCells) {
      const roll = rand();
      if (roll < 0.09) {
        const s = 0.45 + rand() * 0.35;
        solid.box(x + 0.5, GRASS_TOP, z + 0.5, s, s * 0.8, s, PICO.darkGreen);
        solid.box(x + 0.5 + 0.08, GRASS_TOP + s * 0.5, z + 0.5 - 0.06, s * 0.6, s * 0.5, s * 0.6, PICO.green);
      } else if (roll < 0.2) {
        const color = [PICO.pink, PICO.yellow, PICO.white, PICO.red][Math.floor(rand() * 4)];
        glow.box(x + 0.3 + rand() * 0.4, GRASS_TOP, z + 0.3 + rand() * 0.4, 0.1, 0.12, 0.1, color);
      }
    }

    // Lamp posts at the two front corners of the plinth.
    for (const [x, z] of [
      [GRID_W + 0.9, GRID_D * 0.5],
      [GRID_W * 0.5, GRID_D + 0.9],
    ]) {
      solid.box(x, GRASS_TOP, z, 0.14, 1.6, 0.14, PICO.darkGrey);
      solid.box(x, GRASS_TOP + 1.6, z, 0.34, 0.06, 0.34, PICO.darkGrey);
      glow.box(x, GRASS_TOP + 1.66, z, 0.26, 0.24, 0.26, PICO.yellow);
      solid.box(x, GRASS_TOP + 1.9, z, 0.36, 0.06, 0.36, PICO.darkGrey);
    }

    const decorMesh = new Mesh(solid.build(), TOON_VERTEX_MATERIAL);
    decorMesh.castShadow = true;
    decorMesh.receiveShadow = true;
    this.decor.add(decorMesh, new Mesh(glow.build(), GLOW_VERTEX_MATERIAL));

    // A few floating rocks drifting around the island.
    for (const [x, y, z, s] of [
      [-6, -2.5, 6, 1],
      [GRID_W + 5, -1.5, 3, 0.7],
      [8, -3.5, GRID_D + 6, 0.8],
      [GRID_W + 4, -4, GRID_D + 2, 0.55],
    ]) {
      const b = new BoxBatch();
      b.box(0, -0.6 * s, 0, 1.2 * s, 0.6 * s, 1.2 * s, PICO.darkGrey);
      b.box(0.1 * s, -1.1 * s, 0, 0.7 * s, 0.5 * s, 0.7 * s, PICO.darkGrey);
      b.box(0, 0, 0, 1.2 * s, 0.2 * s, 1.2 * s, PICO.darkGreen);
      const mesh = new Mesh(b.build(), TOON_VERTEX_MATERIAL);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      this.rocks.push({ mesh, base: y, phase: x * 0.7 + z });
      this.decor.add(mesh);
    }
  }

  // Assembly animation: each voxel drops (or rises) into place on its own delay.
  setIntroTime(t: number): void {
    const arr = this.voxels.instanceMatrix.array as Float32Array;
    this.specs.forEach((s, i) => {
      const p = Math.min(1, Math.max(0, (t - s.delay) / DROP_DURATION));
      const e = 1 - (1 - p) ** 3;
      const scale = p <= 0 ? 0 : Math.min(1, 0.35 + p * 1.3);
      const o = i * 16;
      arr.fill(0, o, o + 16);
      arr[o] = s.sx * scale;
      arr[o + 5] = s.sy * scale;
      arr[o + 10] = s.sz * scale;
      arr[o + 12] = s.x;
      arr[o + 13] = s.y + (1 - e) * s.drop;
      arr[o + 14] = s.z;
      arr[o + 15] = 1;
    });
    this.voxels.instanceMatrix.needsUpdate = true;
  }

  setHover(room: RoomId | null): void {
    this.hoverTarget = room;
  }

  update(dt: number, time: number): void {
    for (const [room, value] of this.hover) {
      const goal = room === this.hoverTarget ? 1 : 0;
      if (Math.abs(goal - value) < 0.001) continue;
      const next = value + (goal - value) * Math.min(1, dt * HOVER_RATE);
      const settled = Math.abs(goal - next) < 0.01 ? goal : next;
      this.hover.set(room, settled);
      for (const tile of this.floorTiles.get(room) ?? []) {
        this.tmpColor.copy(tile.color).multiplyScalar(1 + HOVER_BOOST * settled);
        this.voxels.setColorAt(tile.index, this.tmpColor);
      }
      this.voxels.instanceColor!.needsUpdate = true;
    }
    for (const rock of this.rocks) {
      rock.mesh.position.y = rock.base + Math.sin(time * 0.6 + rock.phase) * 0.25;
    }
  }
}
