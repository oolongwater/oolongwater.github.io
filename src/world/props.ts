import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  PlaneGeometry,
  Vector3,
  type Object3D,
} from 'three';
import { ACHIEVEMENTS } from '../content/resume';
import { PROPS, ROOMS, type Facing, type PlaceId, type PropDef, type PropKind } from './layout';
import { PICO } from './palette';
import { mulberry32 } from './random';
import { Screen, type ScreenKind } from './screens';
import { BoxBatch, GLOW_VERTEX_MATERIAL, TOON_VERTEX_MATERIAL, toon } from './voxel-batch';

type Animator = (time: number, dt: number) => void;

interface TrophySlot {
  id: string;
  cup: Object3D;
  locked: Object3D;
  light: MeshBasicMaterial;
  popAt: number;
}

interface PropCtx {
  def: PropDef;
  W: number;
  D: number;
  solid: BoxBatch;
  glow: BoxBatch;
  group: Group;
  overlay: Group;
  animators: Animator[];
  screens: Screen[];
  trophies: TrophySlot[];
  seed: number;
}

const YAW: Record<Facing, number> = { s: 0, e: Math.PI / 2, n: Math.PI, w: -Math.PI / 2 };
const PLACE_OF_KIND: Partial<Record<PropKind, PlaceId>> = { trophyCase: 'trophies', terminal: 'terminal' };
const POP_DURATION = 0.45;
const UNIT_BOX = new BoxGeometry(1, 1, 1);
const LED_GEO = new BoxGeometry(0.045, 0.035, 0.02);
const LED_COLORS = {
  off: new Color(PICO.darkGrey),
  green: new Color(PICO.green),
  yellow: new Color(PICO.yellow),
  red: new Color(PICO.red),
};
const BOOK_COLORS = [PICO.red, PICO.blue, PICO.yellow, PICO.darkGreen, PICO.orange, PICO.indigo, PICO.white, PICO.pink, PICO.darkPurple, PICO.peach];
const ROTORS: [number, number][] = [
  [0.46, 0],
  [-0.46, 0],
  [0, 0.46],
  [0, -0.46],
];
const ROTOR_GEO = new BoxGeometry(0.42, 0.012, 0.05);
const REEL_GEO = new CylinderGeometry(0.13, 0.13, 0.035, 8).rotateZ(Math.PI / 2);
const MANNEQUIN_MAT = toon(PICO.white);
const LANDMARK_MAT = new MeshBasicMaterial({ color: PICO.green });
const LOCKED_MAT = toon(PICO.darkGrey);
const CUP_GEO = new BoxBatch()
  .box(0, 0, 0, 0.17, 0.04, 0.17, PICO.orange)
  .box(0, 0.04, 0, 0.05, 0.07, 0.05, PICO.yellow)
  .box(0, 0.11, 0, 0.18, 0.13, 0.18, PICO.yellow)
  .box(0.12, 0.13, 0, 0.04, 0.08, 0.04, PICO.orange)
  .box(-0.12, 0.13, 0, 0.04, 0.08, 0.04, PICO.orange)
  .build();

function dark(hex: string, factor: number): Color {
  return new Color(hex).multiplyScalar(factor);
}

function backOut(p: number): number {
  const c1 = 1.70158;
  return 1 + (c1 + 1) * (p - 1) ** 3 + c1 * (p - 1) ** 2;
}

function part(mat: MeshToonMaterial | MeshBasicMaterial, sx: number, sy: number, sz: number, x: number, y: number, z: number): Mesh {
  const mesh = new Mesh(UNIT_BOX, mat);
  mesh.scale.set(sx, sy, sz);
  mesh.position.set(x, y, z);
  return mesh;
}

function landmark(x: number, y: number, z: number): Mesh {
  return part(LANDMARK_MAT, 0.05, 0.05, 0.05, x, y, z);
}

function screen(c: PropCtx, kind: ScreenKind, w: number, h: number, x: number, y: number, z: number): void {
  const display = new Screen(kind, c.seed + c.screens.length * 31);
  const mesh = new Mesh(new PlaneGeometry(w, h), display.material);
  mesh.position.set(x, y, z);
  c.group.add(mesh);
  c.screens.push(display);
}

function blinker(c: PropCtx, color: string, size: number, x: number, y: number, z: number, period: number, duty: number, phase = 0): void {
  const mat = new MeshBasicMaterial({ color });
  c.group.add(part(mat, size, size, size, x, y + size / 2, z));
  const on = new Color(color);
  c.animators.push((t) => mat.color.copy((t / period + phase) % 1 < duty ? on : LED_COLORS.off));
}

function bench(s: BoxBatch, top: number, color: string): void {
  s.box(0, top - 0.07, -0.05, 1.9, 0.07, 0.76, color);
  for (const x of [-0.86, 0.86]) {
    for (const z of [-0.36, 0.26]) s.box(x, 0, z, 0.07, top - 0.07, 0.07, PICO.darkGrey);
  }
  s.box(0, 0.14, -0.05, 1.78, 0.04, 0.66, dark(color, 0.75));
}

function ledBank(c: PropCtx, positions: [number, number, number][]): void {
  const mesh = new InstancedMesh(LED_GEO, new MeshBasicMaterial(), positions.length);
  const m = new Matrix4();
  positions.forEach(([x, y, z], i) => {
    mesh.setMatrixAt(i, m.makeTranslation(x, y, z));
    mesh.setColorAt(i, LED_COLORS.off);
  });
  c.group.add(mesh);
  const rand = mulberry32(c.seed);
  const kinds = positions.map(() => rand());
  const phases = positions.map(() => rand() * 10);
  let last = -1;
  c.animators.push((t) => {
    if (t - last < 0.09) return;
    last = t;
    kinds.forEach((k, i) => {
      const on = Math.sin(t * (1.5 + k * 9) + phases[i]) > (k < 0.6 ? -0.7 : 0.1);
      mesh.setColorAt(i, !on ? LED_COLORS.off : k < 0.6 ? LED_COLORS.green : k < 0.93 ? LED_COLORS.yellow : LED_COLORS.red);
    });
    mesh.instanceColor!.needsUpdate = true;
  });
}

function toLocal(c: PropCtx, world: Vector3): Vector3 {
  c.group.updateMatrixWorld();
  return c.group.worldToLocal(world.clone());
}

function labDesk(c: PropCtx): void {
  const { solid: s, W } = c;
  const top = 0.5;
  s.box(0, top - 0.06, -0.08, W - 0.14, 0.06, 0.72, PICO.lightGrey);
  for (const x of [-W / 2 + 0.12, W / 2 - 0.12]) {
    for (const z of [-0.38, 0.2]) s.box(x, 0, z, 0.07, top - 0.06, 0.07, PICO.darkGrey);
  }
  s.box(0, 0.12, -0.4, W - 0.3, 0.26, 0.04, PICO.darkGrey);
  for (let i = 0; i < W; i++) {
    const x = -W / 2 + 0.5 + i;
    s.box(x, top, -0.28, 0.08, 0.14, 0.06, PICO.darkGrey);
    s.box(x, top + 0.13, -0.3, 0.58, 0.38, 0.05, PICO.black);
    screen(c, i === 1 ? 'map' : 'code', 0.5, 0.3, x, top + 0.32, -0.272);
    s.box(x, top, 0.06, 0.38, 0.025, 0.13, PICO.darkGrey);
  }
  s.prism(W / 2 - 0.22, top, 0.2, 0.05, 0.1, 6, PICO.red);
}

function robotRig(c: PropCtx): void {
  const { solid: s } = c;
  s.box(0, 0, 0, 1.8, 0.1, 1.8, PICO.darkGrey);
  for (let i = 0; i < 6; i++) s.box(-0.75 + i * 0.3, 0.1, 0.86, 0.3, 0.015, 0.08, i % 2 ? PICO.black : PICO.yellow);
  for (const x of [-0.82, 0.82]) s.box(x, 0.1, 0, 0.08, 1.12, 0.08, PICO.lightGrey);
  s.box(0, 1.22, 0, 1.74, 0.08, 0.08, PICO.orange);
  s.box(0, 0.6, 0, 0.02, 0.62, 0.02, PICO.lightGrey);
  // A small quadruped on the test rig: the same planner targets wheeled and legged bodies.
  s.box(0, 0.42, 0, 0.36, 0.17, 0.62, PICO.yellow);
  s.box(0, 0.47, 0.34, 0.22, 0.1, 0.08, PICO.black);
  for (const x of [-0.16, 0.16]) {
    for (const z of [-0.22, 0.22]) {
      s.box(x, 0.24, z, 0.08, 0.2, 0.08, PICO.darkGrey);
      s.box(x, 0.12, z + 0.03, 0.07, 0.14, 0.07, PICO.darkGrey);
      s.box(x, 0.1, z + 0.05, 0.09, 0.03, 0.1, PICO.black);
    }
  }
  blinker(c, PICO.blue, 0.05, 0.06, 0.5, 0.385, 1.4, 0.5);
}

function hologram(c: PropCtx): void {
  const { solid: s, glow: g } = c;
  s.prism(0, 0, 0, 0.2, 0.42, 6, PICO.darkGrey);
  s.prism(0, 0.42, 0, 0.74, 0.08, 8, PICO.lightGrey);
  s.prism(0, 0.5, 0, 0.28, 0.06, 8, PICO.darkGrey);
  g.prism(0, 0.56, 0, 0.2, 0.02, 8, PICO.blue);

  // Scene-graph hologram: building/floor -> room/region -> connector -> object/target.
  const levels = [
    { count: 1, radius: 0, y: 0.4, color: PICO.yellow, size: 0.13 },
    { count: 2, radius: 0.24, y: 0.17, color: PICO.blue, size: 0.1 },
    { count: 3, radius: 0.36, y: -0.06, color: PICO.pink, size: 0.085 },
    { count: 5, radius: 0.44, y: -0.3, color: PICO.green, size: 0.07 },
  ];
  const nodes: Vector3[] = [];
  const nodeBatch = new BoxBatch();
  levels.forEach((level, li) => {
    for (let k = 0; k < level.count; k++) {
      const a = (k / level.count) * Math.PI * 2 + li * 0.6;
      const p = new Vector3(Math.cos(a) * level.radius, level.y, Math.sin(a) * level.radius);
      nodes.push(p);
      nodeBatch.box(p.x, p.y - level.size / 2, p.z, level.size, level.size, level.size, level.color);
    }
  });
  const edges = [
    [0, 1],
    [0, 2],
    [1, 3],
    [1, 4],
    [2, 4],
    [2, 5],
    [3, 6],
    [3, 7],
    [4, 8],
    [5, 9],
    [5, 10],
    [1, 10],
  ];
  const linePositions = edges.flatMap(([a, b]) => [...nodes[a].toArray(), ...nodes[b].toArray()]);
  const lineGeo = new BufferGeometry();
  lineGeo.setAttribute('position', new Float32BufferAttribute(linePositions, 3));
  const holo = new Group();
  holo.add(new Mesh(nodeBatch.build(), GLOW_VERTEX_MATERIAL));
  holo.add(new LineSegments(lineGeo, new LineBasicMaterial({ color: PICO.blue })));
  const cone = new Mesh(
    new CylinderGeometry(0.5, 0.2, 0.95, 8, 1, true),
    new MeshBasicMaterial({ color: PICO.blue, transparent: true, opacity: 0.1, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }),
  );
  cone.position.y = 1.04;
  c.overlay.add(holo, cone);
  c.animators.push((t) => {
    holo.rotation.y = t * 0.45;
    holo.position.y = 1.12 + Math.sin(t * 1.3) * 0.04;
  });
}

function serverRack(c: PropCtx): void {
  const { solid: s, W } = c;
  const leds: [number, number, number][] = [];
  for (let i = 0; i < W; i++) {
    const x = -W / 2 + 0.5 + i;
    s.box(x, 0, -0.06, 0.88, 1.56, 0.8, PICO.darkBlue);
    s.box(x, 0.08, 0.34, 0.74, 1.4, 0.03, PICO.black);
    for (let r = 0; r < 7; r++) s.box(x + 0.08, 0.17 + r * 0.19, 0.36, 0.5, 0.02, 0.01, PICO.darkGrey);
    s.box(x, 1.56, -0.06, 0.92, 0.04, 0.84, PICO.darkGrey);
    for (let r = 0; r < 7; r++) {
      for (let k = 0; k < 3; k++) leds.push([x - 0.29 + k * 0.07, 0.21 + r * 0.19, 0.37]);
    }
  }
  ledBank(c, leds);
}

function vaultDoor(c: PropCtx): void {
  const { solid: s } = c;
  s.box(0, 0, -0.36, 1.92, 1.82, 0.26, PICO.darkGrey);
  s.box(0, 0, -0.2, 1.7, 0.06, 0.1, PICO.black);
  s.disc(0, 0.92, -0.2, 0.8, 0.14, 12, PICO.lightGrey);
  s.disc(0, 0.92, -0.12, 0.62, 0.04, 12, PICO.white);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    s.box(Math.cos(a) * 0.71, 0.88 + Math.sin(a) * 0.71, -0.12, 0.08, 0.08, 0.04, PICO.orange);
  }
  s.box(-0.86, 0.35, -0.18, 0.12, 1.1, 0.16, PICO.darkGrey);
  blinker(c, PICO.green, 0.08, 0.8, 1.22, -0.215, 2.2, 0.85);
  const wb = new BoxBatch();
  wb.disc(0, 0, 0.02, 0.1, 0.08, 8, PICO.orange);
  wb.box(0, -0.4, 0.04, 0.05, 0.8, 0.04, PICO.orange);
  wb.box(0, -0.025, 0.04, 0.8, 0.05, 0.04, PICO.orange);
  for (const [x, y] of [
    [0.4, 0],
    [-0.4, 0],
    [0, 0.4],
    [0, -0.4],
  ]) {
    wb.box(x, y - 0.045, 0.05, 0.09, 0.09, 0.06, PICO.yellow);
  }
  const wheel = new Mesh(wb.build(), TOON_VERTEX_MATERIAL);
  wheel.position.set(0, 0.92, -0.08);
  c.group.add(wheel);
  c.animators.push((t) => {
    wheel.rotation.z = Math.sin(t * 0.5) * 1.2;
  });
}

function jetsonBench(c: PropCtx): void {
  const { solid: s } = c;
  bench(s, 0.58, PICO.brown);
  s.box(-0.4, 0.58, 0.05, 0.5, 0.03, 0.4, PICO.darkGreen);
  s.box(-0.4, 0.61, 0.05, 0.24, 0.1, 0.24, PICO.black);
  for (let k = 0; k < 3; k++) s.box(-0.48 + k * 0.08, 0.71, 0.05, 0.03, 0.03, 0.24, PICO.darkGrey);
  s.box(-0.6, 0.61, 0.21, 0.08, 0.04, 0.06, PICO.lightGrey);
  s.box(-0.48, 0.61, 0.21, 0.06, 0.04, 0.06, PICO.lightGrey);
  blinker(c, PICO.green, 0.04, -0.2, 0.61, 0.2, 0.9, 0.5);
  s.box(0.45, 0.58, -0.28, 0.08, 0.14, 0.08, PICO.darkGrey);
  s.box(0.45, 0.72, -0.3, 0.64, 0.42, 0.05, PICO.black);
  screen(c, 'detect', 0.56, 0.34, 0.45, 0.93, -0.272);
  s.box(0.02, 0.58, -0.1, 0.36, 0.015, 0.015, PICO.black);
}

function landingPad(c: PropCtx): void {
  const { solid: s } = c;
  s.box(0, 0, 0, 1.9, 0.04, 1.9, PICO.darkGrey);
  for (let i = 0; i < 8; i++) {
    const color = i % 2 ? PICO.black : PICO.yellow;
    const t = -0.84 + i * 0.24;
    s.box(t, 0.04, -0.88, 0.24, 0.012, 0.1, color);
    s.box(-t, 0.04, 0.88, 0.24, 0.012, 0.1, color);
    s.box(-0.88, 0.04, -t, 0.1, 0.012, 0.24, color);
    s.box(0.88, 0.04, t, 0.1, 0.012, 0.24, color);
  }
  s.box(-0.3, 0.04, 0, 0.12, 0.012, 0.8, PICO.white);
  s.box(0.3, 0.04, 0, 0.12, 0.012, 0.8, PICO.white);
  s.box(0, 0.04, 0, 0.48, 0.012, 0.12, PICO.white);
  [
    [-0.85, -0.85],
    [0.85, -0.85],
    [0.85, 0.85],
    [-0.85, 0.85],
  ].forEach(([x, z], i) => blinker(c, PICO.green, 0.08, x, 0.04, z, 1.6, 0.5, i * 0.25));

  const body = new BoxBatch();
  body.box(0, -0.06, 0, 0.36, 0.12, 0.36, PICO.lightGrey);
  body.box(0, 0.06, 0, 0.22, 0.05, 0.22, PICO.white);
  body.box(0, -0.02, 0, 0.92, 0.04, 0.06, PICO.darkGrey);
  body.box(0, -0.02, 0, 0.06, 0.04, 0.92, PICO.darkGrey);
  body.box(0, -0.15, 0.05, 0.1, 0.09, 0.1, PICO.black);
  for (const [x, z] of ROTORS) body.prism(x, 0.02, z, 0.05, 0.06, 6, PICO.black);
  const lights = new BoxBatch();
  lights.box(0.46, -0.06, 0, 0.05, 0.04, 0.05, PICO.red);
  lights.box(-0.46, -0.06, 0, 0.05, 0.04, 0.05, PICO.green);
  lights.box(0, -0.13, 0.1, 0.04, 0.04, 0.02, PICO.red);
  const drone = new Group();
  drone.add(new Mesh(body.build(), TOON_VERTEX_MATERIAL), new Mesh(lights.build(), GLOW_VERTEX_MATERIAL));
  const rotorMat = toon(PICO.lightGrey);
  const rotors = ROTORS.map(([x, z]) => {
    const rotor = new Mesh(ROTOR_GEO, rotorMat);
    rotor.position.set(x, 0.09, z);
    drone.add(rotor);
    return rotor;
  });
  c.group.add(drone);
  c.animators.push((t, dt) => {
    drone.position.set(Math.sin(t * 0.7) * 0.08, 1.25 + Math.sin(t * 2.1) * 0.06, Math.cos(t * 0.9) * 0.06);
    drone.rotation.y = Math.sin(t * 0.4) * 0.5;
    rotors.forEach((r, i) => {
      r.rotation.y += dt * (i % 2 ? 38 : -38);
    });
  });
}

function targetTruck(c: PropCtx): void {
  const { solid: s } = c;
  s.box(0, 0.1, 0, 1.4, 0.08, 0.46, PICO.darkGrey);
  s.box(0.5, 0.18, 0, 0.38, 0.3, 0.48, PICO.darkGreen);
  s.box(0.7, 0.32, 0, 0.02, 0.12, 0.38, PICO.blue);
  s.box(-0.22, 0.18, 0, 0.96, 0.1, 0.5, PICO.darkGreen);
  s.box(-0.22, 0.28, 0, 0.96, 0.24, 0.5, dark(PICO.darkGreen, 0.72));
  for (const x of [-0.5, -0.15, 0.5]) {
    for (const z of [-0.25, 0.25]) s.box(x, 0, z, 0.2, 0.2, 0.08, PICO.black);
  }
  // YOLO-style detection box, drawn in the overlay layer as crisp 1-px lines.
  const box = new LineSegments(new EdgesGeometry(new BoxGeometry(1.7, 0.7, 0.72)), new LineBasicMaterial({ color: PICO.red }));
  box.position.y = 0.35;
  const tab = part(new MeshBasicMaterial({ color: PICO.red }), 0.42, 0.1, 0.02, -0.64, 0.75, 0.36);
  c.overlay.add(box, tab);
  c.animators.push((t) => {
    const on = Math.floor(t * 3) % 7 !== 0;
    box.visible = on;
    tab.visible = on;
  });
}

function antenna(c: PropCtx): void {
  const { solid: s } = c;
  s.box(0, 0, 0, 0.5, 0.24, 0.5, PICO.darkGrey);
  s.box(0, 0.24, 0, 0.08, 2.2, 0.08, PICO.lightGrey);
  [1, 1.45, 1.9].forEach((y, k) => {
    const w = 0.62 - k * 0.14;
    s.box(0, y, 0, w, 0.04, 0.04, PICO.lightGrey);
    s.box(0, y, 0, 0.04, 0.04, w, PICO.lightGrey);
  });
  s.box(0.14, 0.62, 0, 0.06, 0.3, 0.3, PICO.white);
  blinker(c, PICO.red, 0.12, 0, 2.44, 0, 1.2, 0.35);
}

function radioDesk(c: PropCtx): void {
  const { solid: s, glow: g } = c;
  bench(s, 0.52, PICO.brown);
  s.box(-0.3, 0.52, -0.15, 0.84, 0.32, 0.38, PICO.darkGrey);
  for (let k = 0; k < 4; k++) s.box(-0.62 + k * 0.12, 0.56, 0.045, 0.06, 0.06, 0.03, k % 2 ? PICO.orange : PICO.yellow);
  g.box(-0.08, 0.6, 0.042, 0.36, 0.14, 0.01, PICO.black);
  s.box(-0.3, 0.84, -0.18, 0.62, 0.2, 0.3, PICO.black);
  g.box(-0.5, 0.9, -0.025, 0.05, 0.05, 0.01, PICO.orange);
  g.box(-0.42, 0.9, -0.025, 0.05, 0.05, 0.01, PICO.green);
  s.box(0.45, 0.52, 0.05, 0.12, 0.03, 0.12, PICO.black);
  s.box(0.45, 0.55, 0.05, 0.02, 0.2, 0.02, PICO.darkGrey);
  s.box(0.45, 0.75, 0.05, 0.07, 0.1, 0.07, PICO.darkGrey);
  const barMat = new MeshBasicMaterial({ color: PICO.green });
  const bars = Array.from({ length: 5 }, (_, k) => {
    const bar = part(barMat, 0.045, 0.1, 0.006, -0.22 + k * 0.07, 0.66, 0.05);
    c.group.add(bar);
    return bar;
  });
  c.animators.push((t) => {
    bars.forEach((bar, k) => {
      const h = 0.02 + Math.round(Math.abs(Math.sin(t * (3 + k * 1.7) + k)) * 4) * 0.025;
      bar.scale.y = h;
      bar.position.y = 0.61 + h / 2;
    });
  });
}

function chatScreen(c: PropCtx): void {
  const { solid: s, glow: g } = c;
  s.box(0, 0.42, -0.45, 1.92, 1.12, 0.06, PICO.black);
  screen(c, 'chat', 1.78, 0.98, 0, 0.98, -0.418);
  s.box(0, 0, -0.28, 1.6, 0.34, 0.38, PICO.darkGrey);
  s.box(0, 0.34, -0.28, 1.66, 0.03, 0.42, PICO.lightGrey);
  s.box(0.45, 0.37, -0.22, 0.12, 0.02, 0.22, PICO.black);
  g.box(0.45, 0.39, -0.22, 0.09, 0.004, 0.17, PICO.indigo);
}

function workbench(c: PropCtx): void {
  const { solid: s, glow: g } = c;
  bench(s, 0.6, PICO.brown);
  s.box(-0.7, 0.6, 0.12, 0.18, 0.12, 0.16, PICO.darkGrey);
  s.box(-0.7, 0.72, 0.12, 0.22, 0.04, 0.1, PICO.lightGrey);
  s.box(0.28, 0.6, 0.08, 0.44, 0.025, 0.3, PICO.lightGrey);
  s.box(0.28, 0.625, -0.08, 0.44, 0.3, 0.02, PICO.lightGrey);
  g.box(0.28, 0.65, -0.068, 0.38, 0.24, 0.005, PICO.blue);
  s.prism(-0.28, 0.6, -0.2, 0.13, 0.04, 8, PICO.orange);
  s.prism(-0.08, 0.6, -0.26, 0.08, 0.04, 6, PICO.yellow);
  s.box(0.55, 0, -0.05, 0.5, 0.26, 0.36, PICO.red);
  s.box(0.55, 0.26, -0.05, 0.2, 0.04, 0.06, PICO.darkGrey);
}

function filmScreen(c: PropCtx): void {
  const { solid: s } = c;
  for (const x of [-0.86, 0.86]) {
    s.box(x, 0, 0, 0.06, 1.28, 0.06, PICO.darkGrey);
    s.box(x, 0, 0, 0.12, 0.04, 0.46, PICO.darkGrey);
  }
  s.box(0, 0.34, -0.02, 1.82, 1, 0.05, PICO.black);
  screen(c, 'film', 1.7, 0.9, 0, 0.84, 0.007);
  s.disc(-0.25, 1.5, -0.02, 0.15, 0.04, 8, PICO.darkGrey);
  s.disc(0.15, 1.5, -0.02, 0.15, 0.04, 8, PICO.darkGrey);
}

function reelProjector(c: PropCtx): void {
  const { solid: s, glow: g } = c;
  s.box(0, 0, 0, 0.46, 0.44, 0.46, PICO.darkGrey);
  s.box(0, 0.44, 0, 0.54, 0.04, 0.54, PICO.brown);
  s.box(0, 0.48, 0, 0.32, 0.2, 0.4, PICO.darkGrey);
  s.disc(0, 0.58, 0.23, 0.07, 0.06, 8, PICO.black);
  g.disc(0, 0.58, 0.262, 0.05, 0.006, 8, PICO.yellow);
  const reelMat = toon(PICO.lightGrey);
  const reels = [-0.11, 0.11].map((z) => {
    const reel = new Mesh(REEL_GEO, reelMat);
    reel.position.set(0, 0.84, z);
    c.group.add(reel);
    return reel;
  });

  // Light beam from the lens to the film screen in the same room.
  const target = PROPS.find((p) => p.kind === 'filmScreen' && p.room === c.def.room)!;
  const cx = target.x + target.w / 2;
  const cz = target.z + target.d / 2 + 0.01;
  const corners = [
    [cx - 0.85, 0.39],
    [cx + 0.85, 0.39],
    [cx + 0.85, 1.29],
    [cx - 0.85, 1.29],
  ].map(([x, y]) => toLocal(c, new Vector3(x, y, cz)));
  const apex = new Vector3(0, 0.58, 0.27);
  const beam = new BufferGeometry();
  beam.setAttribute(
    'position',
    new Float32BufferAttribute(
      corners.flatMap((p, i) => [...apex.toArray(), ...p.toArray(), ...corners[(i + 1) % 4].toArray()]),
      3,
    ),
  );
  const beamMat = new MeshBasicMaterial({
    color: PICO.yellow,
    transparent: true,
    opacity: 0.09,
    blending: AdditiveBlending,
    depthWrite: false,
    side: DoubleSide,
  });
  c.overlay.add(new Mesh(beam, beamMat));
  c.animators.push((t, dt) => {
    reels.forEach((r) => {
      r.rotation.x += dt * 2.5;
    });
    beamMat.opacity = Math.floor(t * 9) % 5 === 0 ? 0.06 : 0.09;
  });
}

function mannequin(c: PropCtx): void {
  c.solid.box(0, 0, 0, 0.84, 0.02, 0.84, PICO.pink);
  const pelvis = new Group();
  c.group.add(pelvis);
  pelvis.add(part(MANNEQUIN_MAT, 0.24, 0.08, 0.12, 0, 0.02, 0));
  const torso = new Group();
  torso.position.y = 0.06;
  pelvis.add(torso);
  torso.add(part(MANNEQUIN_MAT, 0.2, 0.3, 0.1, 0, 0.15, 0), part(MANNEQUIN_MAT, 0.14, 0.14, 0.14, 0, 0.4, 0), landmark(0, 0.4, 0.08));
  const arms = [-1, 1].map((side) => {
    const shoulder = new Group();
    shoulder.position.set(side * 0.14, 0.28, 0);
    torso.add(shoulder);
    shoulder.add(part(MANNEQUIN_MAT, 0.06, 0.22, 0.06, 0, -0.11, 0), landmark(0, 0, 0));
    const elbow = new Group();
    elbow.position.y = -0.22;
    shoulder.add(elbow);
    elbow.add(part(MANNEQUIN_MAT, 0.05, 0.2, 0.05, 0, -0.1, 0), landmark(0, 0, 0), landmark(0, -0.2, 0));
    return { shoulder, elbow };
  });
  const legs = [-1, 1].map((side) => {
    const hip = new Group();
    hip.position.set(side * 0.08, 0, 0);
    pelvis.add(hip);
    hip.add(part(MANNEQUIN_MAT, 0.08, 0.25, 0.08, 0, -0.125, 0), landmark(0, 0, 0));
    const knee = new Group();
    knee.position.y = -0.25;
    hip.add(knee);
    knee.add(part(MANNEQUIN_MAT, 0.07, 0.25, 0.07, 0, -0.125, 0), landmark(0, 0, 0), landmark(0, -0.25, 0));
    knee.add(part(MANNEQUIN_MAT, 0.08, 0.04, 0.14, 0, -0.27, 0.03));
    return { hip, knee };
  });
  const LEG = 0.25;
  const ANKLE_Y = 0.07;
  // Slow squat reps with two-link leg IK: feet stay planted while the hips drop.
  c.animators.push((t) => {
    const s = 0.5 - 0.5 * Math.cos(((t % 2.8) / 2.8) * Math.PI * 2);
    const hipY = ANKLE_Y + 2 * LEG - 0.2 * s;
    const theta = Math.acos(Math.min(1, (hipY - ANKLE_Y) / (2 * LEG)));
    pelvis.position.y = hipY;
    torso.rotation.x = 0.45 * s;
    legs.forEach(({ hip, knee }) => {
      hip.rotation.x = -theta;
      knee.rotation.x = 2 * theta;
    });
    arms.forEach(({ shoulder, elbow }) => {
      shoulder.rotation.x = -1.6 * s;
      elbow.rotation.x = -0.25 * s;
    });
  });
}

function bookshelf(c: PropCtx): void {
  const { solid: s, W, def } = c;
  const h = def.h;
  const depth = 0.44;
  const z = -0.5 + depth / 2 + 0.02;
  const rand = mulberry32(c.seed);
  for (const x of [-W / 2 + 0.04, W / 2 - 0.04]) s.box(x, 0, z, 0.07, h, depth, PICO.brown);
  s.box(0, 0, z - depth / 2 + 0.02, W - 0.06, h, 0.03, dark(PICO.brown, 0.7));
  s.box(0, h - 0.05, z, W, 0.05, depth + 0.02, PICO.brown);
  const shelves = Math.floor((h - 0.1) / 0.38);
  for (let k = 0; k < shelves; k++) {
    const y = 0.02 + k * 0.38;
    s.box(0, y, z, W - 0.1, 0.04, depth - 0.02, PICO.brown);
    let x = -W / 2 + 0.1;
    while (x < W / 2 - 0.16) {
      const bw = 0.05 + rand() * 0.06;
      if (rand() < 0.08) {
        x += bw * 2;
        continue;
      }
      const bh = 0.18 + rand() * 0.12;
      s.box(x + bw / 2, y + 0.04, z + 0.03, bw - 0.012, bh, depth - 0.14, BOOK_COLORS[Math.floor(rand() * BOOK_COLORS.length)]);
      x += bw;
    }
  }
}

function readingTable(c: PropCtx): void {
  const { solid: s, glow: g } = c;
  s.box(0, 0.44, 0, 1.84, 0.06, 0.72, PICO.brown);
  for (const x of [-0.82, 0.82]) {
    for (const z of [-0.28, 0.28]) s.box(x, 0, z, 0.07, 0.44, 0.07, dark(PICO.brown, 0.7));
  }
  s.box(0.62, 0.5, -0.18, 0.16, 0.03, 0.16, PICO.darkGrey);
  s.box(0.62, 0.53, -0.18, 0.03, 0.3, 0.03, PICO.darkGrey);
  g.box(0.62, 0.78, -0.12, 0.22, 0.1, 0.22, PICO.yellow);
  s.box(-0.52, 0.5, 0, 0.3, 0.06, 0.22, PICO.red);
  s.box(-0.52, 0.56, 0, 0.28, 0.05, 0.2, PICO.blue);
  s.box(-0.52, 0.61, 0, 0.26, 0.05, 0.21, PICO.darkGreen);
  s.box(0.06, 0.5, 0.06, 0.44, 0.02, 0.3, PICO.white);
  s.box(0.06, 0.52, 0.06, 0.02, 0.006, 0.3, PICO.lightGrey);
  s.prism(-0.12, 0.5, -0.22, 0.06, 0.04, 6, PICO.darkGrey);
  s.prism(-0.12, 0.54, -0.22, 0.12, 0.2, 8, PICO.blue);
}

function trophyCase(c: PropCtx): void {
  const { solid: s } = c;
  s.box(0, 0, -0.05, 3.9, 0.36, 0.8, PICO.brown);
  s.box(0, 0.36, -0.05, 3.94, 0.04, 0.84, dark(PICO.brown, 0.8));
  s.box(0, 0.4, -0.42, 3.9, 0.72, 0.06, PICO.darkBlue);
  s.box(0, 0.4, -0.2, 3.86, 0.3, 0.38, PICO.darkPurple);
  for (let k = 0; k < 4; k++) s.box(-1.5 + k, 0.08, 0.36, 0.5, 0.18, 0.01, dark(PICO.brown, 0.75));
  ACHIEVEMENTS.forEach((a, i) => {
    const back = i >= 4;
    const x = -1.5 + (i % 4);
    const y0 = back ? 0.7 : 0.4;
    const z = back ? -0.2 : 0.18;
    s.box(x, y0, z, 0.3, 0.08, 0.3, PICO.lightGrey);
    const light = new MeshBasicMaterial({ color: PICO.darkGrey });
    const cup = new Mesh(CUP_GEO, GLOW_VERTEX_MATERIAL);
    cup.position.set(x, y0 + 0.1, z);
    const locked = part(LOCKED_MAT, 0.12, 0.12, 0.12, x, y0 + 0.16, z);
    c.group.add(part(light, 0.32, 0.02, 0.32, x, y0 + 0.09, z), cup, locked);
    c.trophies.push({ id: a.id, cup, locked, light, popAt: -1 });
  });
}

function terminal(c: PropCtx): void {
  const { solid: s } = c;
  s.box(0, 0, -0.06, 0.5, 0.74, 0.4, PICO.darkGrey);
  s.box(0, 0.74, -0.1, 0.62, 0.44, 0.36, PICO.lightGrey);
  screen(c, 'terminal', 0.5, 0.31, 0, 0.96, 0.085);
  s.box(0, 0.7, 0.2, 0.58, 0.04, 0.24, PICO.darkGrey);
  s.box(0, 0.74, 0.2, 0.5, 0.015, 0.18, PICO.lightGrey);
  const eb = new BoxBatch();
  eb.box(0, -0.13, 0, 0.4, 0.26, 0.05, PICO.white);
  eb.box(-0.09, -0.04, 0.03, 0.18, 0.04, 0.01, PICO.red);
  eb.box(0.09, -0.04, 0.03, 0.18, 0.04, 0.01, PICO.red);
  eb.box(0, -0.08, 0.03, 0.08, 0.04, 0.01, PICO.red);
  const envelope = new Mesh(eb.build(), GLOW_VERTEX_MATERIAL);
  c.group.add(envelope);
  c.animators.push((t) => {
    envelope.position.y = 1.62 + Math.sin(t * 2) * 0.06;
    envelope.rotation.y = Math.sin(t * 0.8) * 0.6;
  });
}

function plant(c: PropCtx): void {
  const { solid: s } = c;
  s.box(0, 0, 0, 0.42, 0.34, 0.42, PICO.orange);
  s.box(0, 0.34, 0, 0.48, 0.06, 0.48, PICO.brown);
  s.box(0, 0.4, 0, 0.4, 0.28, 0.4, PICO.darkGreen);
  s.box(0.08, 0.6, -0.05, 0.28, 0.24, 0.28, PICO.green);
  s.box(-0.1, 0.72, 0.08, 0.18, 0.18, 0.18, PICO.darkGreen);
}

function homePad(c: PropCtx): void {
  const count = 12;
  const mesh = new InstancedMesh(UNIT_BOX, new MeshBasicMaterial(), count);
  const m = new Matrix4();
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2;
    m.makeScale(0.14, 0.014, 0.14).setPosition(Math.cos(a) * 0.62, 0.008, Math.sin(a) * 0.62);
    mesh.setMatrixAt(k, m);
    mesh.setColorAt(k, LED_COLORS.off);
  }
  c.group.add(mesh);
  const bright = new Color(PICO.white);
  const mid = new Color(PICO.blue);
  const dim = new Color(PICO.darkBlue);
  c.animators.push((t) => {
    const head = Math.floor(t * 10) % count;
    for (let k = 0; k < count; k++) {
      const d = (head - k + count) % count;
      mesh.setColorAt(k, d === 0 ? bright : d < 3 ? mid : dim);
    }
    mesh.instanceColor!.needsUpdate = true;
  });
}

const BUILDERS: Record<PropKind, (c: PropCtx) => void> = {
  labDesk,
  robotRig,
  hologram,
  serverRack,
  vaultDoor,
  jetsonBench,
  landingPad,
  targetTruck,
  antenna,
  radioDesk,
  chatScreen,
  workbench,
  filmScreen,
  reelProjector,
  mannequin,
  bookshelf,
  readingTable,
  trophyCase,
  terminal,
  plant,
  homePad,
};

interface PropItem {
  group: Group;
  overlay: Group;
  delay: number;
}

export class Props {
  readonly introEnd: number;
  // Solid prop groups tagged with the destination they stand for (userData.place).
  readonly pickables: Group[] = [];
  private readonly items: PropItem[] = [];
  private readonly animators: Animator[] = [];
  private readonly screens: Screen[] = [];
  private readonly trophies: TrophySlot[] = [];
  private time = 0;

  constructor(scene: Object3D, overlays: Object3D) {
    PROPS.forEach((def, i) => {
      const sideways = def.facing === 'e' || def.facing === 'w';
      const group = new Group();
      group.position.set(def.x + def.w / 2, 0, def.z + def.d / 2);
      group.rotation.y = YAW[def.facing];
      const overlay = new Group();
      overlay.position.copy(group.position);
      overlay.rotation.copy(group.rotation);
      scene.add(group);
      overlays.add(overlay);
      const ctx: PropCtx = {
        def,
        W: sideways ? def.d : def.w,
        D: sideways ? def.w : def.d,
        solid: new BoxBatch(),
        glow: new BoxBatch(),
        group,
        overlay,
        animators: this.animators,
        screens: this.screens,
        trophies: this.trophies,
        seed: 100 + i * 17,
      };
      BUILDERS[def.kind](ctx);
      if (!ctx.solid.isEmpty) group.add(new Mesh(ctx.solid.build(), TOON_VERTEX_MATERIAL));
      if (!ctx.glow.isEmpty) group.add(new Mesh(ctx.glow.build(), GLOW_VERTEX_MATERIAL));
      group.traverse((o) => {
        if (o instanceof Mesh && o.material instanceof MeshToonMaterial) {
          o.castShadow = true;
          o.receiveShadow = true;
        }
      });
      group.userData.place = PLACE_OF_KIND[def.kind] ?? def.room;
      if (def.blocks) this.pickables.push(group);
      const roomOrder = ROOMS.findIndex((r) => r.id === def.room);
      this.items.push({ group, overlay, delay: 0.95 + roomOrder * 0.05 + (i % 4) * 0.04 });
    });
    this.introEnd = Math.max(...this.items.map((it) => it.delay)) + POP_DURATION;
  }

  setIntroTime(t: number): void {
    for (const item of this.items) {
      const p = Math.min(1, Math.max(0, (t - item.delay) / POP_DURATION));
      const s = Math.max(0.001, backOut(p));
      item.group.visible = p > 0;
      item.overlay.visible = p > 0;
      item.group.scale.setScalar(s);
      item.overlay.scale.setScalar(s);
    }
  }

  setUnlocked(ids: ReadonlySet<string>, animate: boolean): void {
    for (const slot of this.trophies) {
      const unlocked = ids.has(slot.id);
      if (unlocked && !slot.cup.visible && animate) slot.popAt = this.time;
      slot.cup.visible = unlocked;
      slot.locked.visible = !unlocked;
      slot.light.color.set(unlocked ? PICO.yellow : PICO.darkGrey);
    }
  }

  update(time: number, dt: number): void {
    this.time = time;
    for (const animate of this.animators) animate(time, dt);
    for (const display of this.screens) display.update(time);
    for (const slot of this.trophies) {
      if (slot.popAt < 0) continue;
      const p = Math.min(1, (time - slot.popAt) / 0.6);
      slot.cup.scale.setScalar(Math.max(0.001, backOut(p)));
      if (p >= 1) slot.popAt = -1;
    }
  }
}
