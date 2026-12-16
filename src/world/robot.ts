import { BoxGeometry, Color, Group, Mesh, MeshBasicMaterial } from 'three';
import { blocked, cellIndex, inBounds } from '../nav/grid';
import { distance, type Pt } from '../nav/smooth';
import { CELL_METERS } from './layout';
import { PICO } from './palette';
import { BoxBatch, GLOW_VERTEX_MATERIAL, TOON_VERTEX_MATERIAL } from './voxel-batch';

export const ROBOT_RADIUS = 0.4;
// The real stack follows with a 0.75 m lookahead; at 0.5 m per cell that is 1.5 cells.
export const LOOKAHEAD = 0.75 / CELL_METERS;
export const V_MAX = 5.2;
export const V_PATROL = 1.2;
export const LIDAR_HEIGHT = 0.7;
const ACCEL = 6.5;
const DECEL = 6;
const MIN_CRAWL = 0.35;
const OMEGA_MAX = 4.5;
const ANGULAR_ACCEL = 16;
const ROTATE_GAIN = 4;
const LIDAR_SPIN = Math.PI * 2 * 1.4;
const ARRIVE_RADIUS = 0.1;
const SETTLE_TIME = 0.6;
const CONFUSED_TIME = 1.2;

type Mode = 'idle' | 'drive' | 'settle' | 'turn' | 'confused';
export type LedState = 'off' | 'idle' | 'plan' | 'drive' | 'error';

const LED_COLORS: Record<LedState, Color> = {
  off: new Color(PICO.darkGrey),
  idle: new Color(PICO.green),
  plan: new Color(PICO.yellow),
  drive: new Color(PICO.green),
  error: new Color(PICO.red),
};

function wrapAngle(a: number): number {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function buildBody(): Mesh {
  const b = new BoxBatch();
  for (const z of [-0.3, 0.3]) b.box(0.02, 0, z, 0.24, 0.13, 0.07, PICO.black);
  b.prism(0, 0.04, 0, 0.41, 0.06, 10, PICO.darkGrey);
  b.prism(0, 0.1, 0, 0.4, 0.12, 10, PICO.white);
  b.box(0.34, 0.12, 0, 0.1, 0.07, 0.32, PICO.blue);
  for (const [x, z] of [
    [0.2, 0.2],
    [0.2, -0.2],
    [-0.2, 0.2],
    [-0.2, -0.2],
  ]) {
    b.box(x, 0.22, z, 0.045, 0.19, 0.045, PICO.lightGrey);
  }
  b.prism(0, 0.41, 0, 0.36, 0.04, 10, PICO.darkBlue);
  for (const [x, z] of [
    [0.15, 0.15],
    [0.15, -0.15],
    [-0.15, 0.15],
    [-0.15, -0.15],
  ]) {
    b.box(x, 0.45, z, 0.035, 0.14, 0.035, PICO.lightGrey);
  }
  b.prism(0, 0.59, 0, 0.3, 0.04, 10, PICO.white);
  b.prism(0, 0.63, 0, 0.13, 0.04, 8, PICO.black);
  return new Mesh(b.build(), TOON_VERTEX_MATERIAL);
}

function buildPuck(): Group {
  const b = new BoxBatch();
  b.prism(0, 0, 0, 0.115, 0.08, 8, PICO.darkGrey);
  b.prism(0, 0.08, 0, 0.09, 0.02, 8, PICO.lightGrey);
  const emitter = new BoxBatch().box(0.11, 0.02, 0, 0.03, 0.04, 0.07, PICO.red);
  const puck = new Group();
  puck.add(new Mesh(b.build(), TOON_VERTEX_MATERIAL), new Mesh(emitter.build(), GLOW_VERTEX_MATERIAL));
  puck.position.y = 0.67;
  return puck;
}

// Voxel TurtleBot plus a pure-pursuit path follower with alignment-scaled velocity.
export class Robot {
  readonly root = new Group();
  x = 0;
  z = 0;
  heading = 0;
  v = 0;
  omega = 0;
  alpha = 0;
  lidarAngle = 0;
  lidarOn = false;
  closest = 0;
  lift = 0;
  private readonly body = new Group();
  private readonly puck = buildPuck();
  private readonly led = new MeshBasicMaterial({ color: PICO.darkGrey });
  private lidarRate = 0;
  private ledState: LedState = 'off';
  private mode: Mode = 'idle';
  private modeTime = 0;
  private path: Pt[] = [];
  private cumulative: number[] = [];
  private vmax = V_MAX;
  private onDone: (() => void) | null = null;
  private turnFrom = 0;
  private turnTo = 0;
  private turnDuration = 0;
  private settleFrom: Pt = { x: 0, z: 0 };
  private settleTo: Pt = { x: 0, z: 0 };

  constructor() {
    this.body.add(buildBody(), this.puck);
    const ledMesh = new Mesh(new BoxGeometry(0.07, 0.06, 0.07), this.led);
    ledMesh.position.set(-0.2, 0.66, 0.13);
    this.body.add(ledMesh);
    this.root.add(this.body);
    this.root.traverse((o) => {
      if (o instanceof Mesh && o.material === TOON_VERTEX_MATERIAL) o.castShadow = true;
    });
  }

  get isIdle(): boolean {
    return this.mode === 'idle';
  }

  get pathPoints(): readonly Pt[] {
    return this.path;
  }

  place(x: number, z: number, heading: number): void {
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.syncTransform();
  }

  powerOn(): void {
    this.lidarOn = true;
    this.ledState = 'idle';
  }

  setLed(state: LedState): void {
    this.ledState = state;
  }

  follow(path: Pt[], vmax: number, onArrive: () => void): void {
    this.path = path;
    this.cumulative = [0];
    for (let i = 1; i < path.length; i++) this.cumulative.push(this.cumulative[i - 1] + distance(path[i - 1], path[i]));
    this.closest = 0;
    this.vmax = vmax;
    this.onDone = onArrive;
    this.setMode('drive');
  }

  turnTowards(heading: number, onDone: () => void): void {
    this.turnFrom = this.heading;
    this.turnTo = this.heading + wrapAngle(heading - this.heading);
    this.turnDuration = Math.min(0.9, Math.max(0.25, Math.abs(this.turnTo - this.turnFrom) / 3.5));
    this.onDone = onDone;
    this.setMode('turn');
  }

  confused(onDone: () => void): void {
    this.turnFrom = this.heading;
    this.onDone = onDone;
    this.setMode('confused');
  }

  stop(): void {
    this.v = 0;
    this.omega = 0;
    this.onDone = null;
    this.setMode('idle');
  }

  private setMode(mode: Mode): void {
    this.mode = mode;
    this.modeTime = 0;
  }

  private finish(): void {
    const done = this.onDone;
    this.onDone = null;
    this.setMode('idle');
    done?.();
  }

  update(dt: number, time: number): void {
    this.modeTime += dt;
    switch (this.mode) {
      case 'drive':
        this.drive(dt);
        break;
      case 'settle':
        this.settle();
        break;
      case 'turn':
        this.turn();
        break;
      case 'confused':
        this.wiggle();
        break;
      case 'idle':
        this.body.rotation.z = 0;
        break;
    }

    this.lidarRate += ((this.lidarOn ? LIDAR_SPIN : 0) - this.lidarRate) * Math.min(1, dt * 2.5);
    this.lidarAngle += this.lidarRate * dt;
    this.puck.rotation.y = -this.lidarAngle;
    this.updateLed(time);
    this.syncTransform();
  }

  // One pure-pursuit step: chase the path point one lookahead ahead, scale speed by heading
  // alignment, blend into rotate-in-place when badly misaligned, and limit accelerations.
  private drive(dt: number): void {
    const path = this.path;
    const last = path.length - 1;
    const pos = { x: this.x, z: this.z };
    let best = distance(path[this.closest], pos);
    for (let k = this.closest + 1; k < Math.min(path.length, this.closest + 60); k++) {
      const d = distance(path[k], pos);
      if (d < best) {
        best = d;
        this.closest = k;
      }
    }
    let target = this.closest;
    while (target < last && distance(path[target], pos) < LOOKAHEAD) target++;
    const goal = path[last];
    const toGoal = distance(goal, pos);
    const remaining = this.cumulative[last] - this.cumulative[this.closest] + best;

    const dx = path[target].x - this.x;
    const dz = path[target].z - this.z;
    const ld = Math.max(1e-3, Math.hypot(dx, dz));
    this.alpha = wrapAngle(Math.atan2(dz, dx) - this.heading);
    const nearGoal = toGoal < 0.3 && target === last;

    const aligned = Math.max(0, Math.cos(this.alpha)) ** 2;
    const vProfile = Math.max(MIN_CRAWL, Math.sqrt(2 * DECEL * Math.max(0, remaining)));
    const vTarget = Math.min(this.vmax * aligned, vProfile);
    this.v += Math.min(ACCEL * dt, Math.max(-DECEL * 2 * dt, vTarget - this.v));

    const omegaPursuit = (this.v * 2 * Math.sin(this.alpha)) / ld;
    const omegaRotate = ROTATE_GAIN * this.alpha;
    const blend = smoothstep(0.35, 1.1, Math.abs(this.alpha));
    const omegaTarget = nearGoal ? 0 : Math.max(-OMEGA_MAX, Math.min(OMEGA_MAX, omegaPursuit + (omegaRotate - omegaPursuit) * blend));
    this.omega += Math.min(ANGULAR_ACCEL * dt, Math.max(-ANGULAR_ACCEL * dt, omegaTarget - this.omega));

    this.heading = wrapAngle(this.heading + this.omega * dt);
    this.x += Math.cos(this.heading) * this.v * dt;
    this.z += Math.sin(this.heading) * this.v * dt;
    this.resolveCollisions();

    const passed = (goal.x - this.x) * Math.cos(this.heading) + (goal.z - this.z) * Math.sin(this.heading) < 0;
    if (distance(goal, { x: this.x, z: this.z }) < ARRIVE_RADIUS || (nearGoal && passed)) {
      this.settleFrom = { x: this.x, z: this.z };
      this.settleTo = goal;
      this.v = 0;
      this.omega = 0;
      this.alpha = 0;
      this.setMode('settle');
    }
  }

  // Keep the robot's disc out of blocked cells, standing in for the reactive LiDAR layer.
  private resolveCollisions(): void {
    for (let iter = 0; iter < 2; iter++) {
      const x0 = Math.floor(this.x - ROBOT_RADIUS);
      const x1 = Math.floor(this.x + ROBOT_RADIUS);
      const z0 = Math.floor(this.z - ROBOT_RADIUS);
      const z1 = Math.floor(this.z + ROBOT_RADIUS);
      for (let cz = z0; cz <= z1; cz++) {
        for (let cx = x0; cx <= x1; cx++) {
          if (inBounds(cx, cz) && !blocked[cellIndex(cx, cz)]) continue;
          const nx = Math.max(cx, Math.min(this.x, cx + 1));
          const nz = Math.max(cz, Math.min(this.z, cz + 1));
          const d = Math.hypot(this.x - nx, this.z - nz);
          if (d >= ROBOT_RADIUS || d < 1e-6) continue;
          this.x += ((this.x - nx) / d) * (ROBOT_RADIUS - d);
          this.z += ((this.z - nz) / d) * (ROBOT_RADIUS - d);
        }
      }
    }
  }

  private settle(): void {
    const t = this.modeTime;
    const k = Math.min(1, t / 0.25);
    const e = 1 - (1 - k) ** 3;
    this.x = this.settleFrom.x + (this.settleTo.x - this.settleFrom.x) * e;
    this.z = this.settleFrom.z + (this.settleTo.z - this.settleFrom.z) * e;
    this.body.rotation.z = -0.13 * Math.exp(-7 * t) * Math.sin(20 * t);
    if (t >= SETTLE_TIME) {
      this.body.rotation.z = 0;
      this.finish();
    }
  }

  private turn(): void {
    const p = Math.min(1, this.modeTime / this.turnDuration);
    this.heading = this.turnFrom + (this.turnTo - this.turnFrom) * easeInOutCubic(p);
    this.alpha = wrapAngle(this.turnTo - this.heading);
    if (p >= 1) {
      this.heading = wrapAngle(this.heading);
      this.finish();
    }
  }

  private wiggle(): void {
    const t = this.modeTime;
    const envelope = 1 - t / CONFUSED_TIME;
    this.heading = this.turnFrom + 0.6 * Math.sin((t / CONFUSED_TIME) * Math.PI * 4) * envelope;
    this.body.rotation.x = 0.06 * Math.sin(t * 30) * envelope;
    if (t >= CONFUSED_TIME) {
      this.heading = this.turnFrom;
      this.body.rotation.x = 0;
      this.finish();
    }
  }

  private updateLed(time: number): void {
    const state = this.mode === 'confused' ? 'error' : this.ledState;
    let on = true;
    if (state === 'idle') on = time % 1.6 < 0.14;
    if (state === 'plan') on = Math.floor(time * 8) % 2 === 0;
    if (state === 'error') on = Math.floor(time * 10) % 2 === 0;
    this.led.color.copy(on ? LED_COLORS[state] : LED_COLORS.off);
  }

  private syncTransform(): void {
    this.root.position.set(this.x, this.lift, this.z);
    this.root.rotation.y = -this.heading;
  }
}
