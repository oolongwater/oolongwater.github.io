import { Vector3, type Object3D } from 'three';
import { Sfx } from '../audio/sfx';
import { astar, type PlanResult } from '../nav/astar';
import { cellIndex, connectorOf, inBounds, isFree, proximityCost, roomOf } from '../nav/grid';
import { ground } from '../nav/grounding';
import { Lidar, RANGE, RAYS_PER_REV } from '../nav/lidar';
import { PlanViz } from '../nav/planviz';
import { distance, pathLength, shortcut, smoothPath, toWaypoints, type Pt } from '../nav/smooth';
import { Pipeline, type Box, type Insets, type View } from '../render/pipeline';
import { CommandBox } from '../ui/command';
import { Dialog } from '../ui/dialog';
import { h } from '../ui/dom';
import { Hud, type HudState } from '../ui/hud';
import { Labels } from '../ui/labels';
import type { ResumeView } from '../ui/resume';
import { Toasts } from '../ui/toasts';
import { TopBar } from '../ui/topbar';
import { Dust } from '../world/ambient';
import { Building } from '../world/building';
import { CELL_METERS, GRID_D, GRID_W, PLACE_BY_ID, SPAWN_PLACE, type PlaceDef, type PlaceId } from '../world/layout';
import { Props } from '../world/props';
import { LOOKAHEAD, ROBOT_RADIUS, Robot, V_MAX, V_PATROL } from '../world/robot';
import { Sky } from '../world/sky';
import { Achievements } from './achievements';
import { pagesFor } from './pages';
import { load, save } from './storage';

const SOUND_KEY = 'ewen.sound.v1';
const PATH_CLEARANCE = ROBOT_RADIUS + 0.08;
const INTRO_ROBOT_DROP = 1.45;
const INTRO_POWER_ON = 1.85;
const INTRO_UI = 2.05;
const INTRO_END = 2.45;
const GLIDE_SECONDS = 0.9;
const OVERVIEW_MAX_ZOOM = 2.2;
const ROUTE_MAX_ZOOM = 2.4;
const ROOM_MAX_ZOOM = 3.2;
const PATROL_RADIUS = 2.6;
const FIRST_PATROL_DELAY = 1;
const MAX_DT = 1 / 20;
const CLICK_SLOP = 8;
const IDLE_HINT = 'Try "take me to the drone hangar", or tap a room.';
const UNKNOWN_HINT = "Couldn't ground that. Try: lab · vault · hangar · comms · workshop · archive · trophies · contact";
const OVERVIEW_BOX: Box = { x0: -1, x1: GRID_W + 1, y0: -0.6, y1: 2.2, z0: -1, z1: GRID_D + 1 };

type Phase = 'intro' | 'idle' | 'planning' | 'driving' | 'arriving' | 'patrol';
type Framing = { kind: 'overview' } | { kind: 'route'; box: Box } | { kind: 'place'; place: PlaceDef };

interface PendingDrive {
  at: number;
  speed: number;
  onArrive: () => void;
}

function easeOutBounce(x: number): number {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (x < 1 / d1) return n1 * x * x;
  if (x < 2 / d1) return n1 * (x - 1.5 / d1) ** 2 + 0.75;
  if (x < 2.5 / d1) return n1 * (x - 2.25 / d1) ** 2 + 0.9375;
  return n1 * (x - 2.625 / d1) ** 2 + 0.984375;
}

function connectorsOn(path: number[]): number[] {
  const ids: number[] = [];
  for (const cell of path) {
    const id = connectorOf[cell];
    if (id && ids[ids.length - 1] !== id) ids.push(id);
  }
  return ids;
}

function placeBox(place: PlaceDef): Box {
  return { ...place.frame, y0: 0, y1: 2 };
}

function routeBox(dense: Pt[], place: PlaceDef): Box {
  const box = { ...placeBox(place), y1: 1.4 };
  for (const p of dense) {
    box.x0 = Math.min(box.x0, p.x - 1);
    box.x1 = Math.max(box.x1, p.x + 1);
    box.z0 = Math.min(box.z0, p.z - 1);
    box.z1 = Math.max(box.z1, p.z + 1);
  }
  return box;
}

function quote(words: string[]): string {
  return words.map((w) => `"${w}"`).join(' ');
}

// Owns the scene and UI and runs the instruction -> grounding -> plan -> control loop.
export class Explorer {
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly canvas = document.getElementById('scene') as HTMLCanvasElement;
  private readonly pipeline: Pipeline;
  private readonly sky: Sky;
  private readonly building: Building;
  private readonly props: Props;
  private readonly robot = new Robot();
  private readonly lidar = new Lidar();
  private readonly planViz = new PlanViz();
  private readonly dust = new Dust();
  private readonly sfx = new Sfx();
  private readonly achievements = new Achievements();
  private readonly topbar: TopBar;
  private readonly command: CommandBox;
  private readonly dialog: Dialog;
  private readonly labels: Labels;
  private readonly hud: Hud;
  private readonly toasts: Toasts;
  private readonly skipHint: HTMLElement;
  private phase: Phase = 'intro';
  private time = 0;
  private lastFrame = performance.now() / 1000;
  private introStart = 0;
  private poweredOn = false;
  private uiRevealed = false;
  private here: PlaceId = SPAWN_PLACE;
  private target: PlaceId = SPAWN_PLACE;
  private dense: Pt[] = [];
  private pending: PendingDrive | null = null;
  private nextPatrol = Infinity;
  private patrols = 0;
  private framing: Framing = { kind: 'overview' };
  private pointerDown: { x: number; y: number } | null = null;
  private pointer: { x: number; y: number } | null = null;
  private readonly floorHit = new Vector3();
  private readonly telemetry: HudState = {
    state: 'BOOT',
    instr: 'awaiting instruction',
    goal: '—',
    plan: '—',
    ctrl: '—',
    lidar: '—',
  };

  constructor(private readonly resume: ResumeView) {
    const ui = document.getElementById('ui')!;
    this.pipeline = new Pipeline(this.canvas, new Vector3(GRID_W / 2, 0, GRID_D / 2));
    this.sky = new Sky(!this.reducedMotion);
    this.pipeline.sky = this.sky.texture;
    this.building = new Building(this.pipeline.scene);
    this.props = new Props(this.pipeline.scene, this.pipeline.overlays);
    this.props.setUnlocked(this.achievements.ids, false);
    this.pipeline.scene.add(this.robot.root);
    this.pipeline.overlays.add(this.lidar.group, this.planViz.mesh);
    if (!this.reducedMotion) this.pipeline.overlays.add(this.dust.mesh);
    const spawn = PLACE_BY_ID[SPAWN_PLACE];
    this.robot.place(spawn.goal[0] + 0.5, spawn.goal[1] + 0.5, Math.PI / 4);

    // DOM order is tab order: resume button first, then the prompt, then room labels.
    this.topbar = new TopBar(ui, () => this.openResume(this.topbar.resumeButton), () => this.toggleSound());
    this.command = new CommandBox(ui, (text) => this.instruct(text), this.reducedMotion);
    this.command.conceal();
    this.labels = new Labels(ui, (id) => this.goTo(id));
    this.dialog = new Dialog(ui, this.sfx, this.reducedMotion, () => this.onDialogClosed());
    this.hud = new Hud(ui);
    this.toasts = new Toasts(ui, this.reducedMotion);
    this.skipHint = h('p', 'skip-hint', 'CLICK OR PRESS ANY KEY TO SKIP');
    ui.append(this.skipHint);

    this.sfx.enabled = load(SOUND_KEY) === 'on';
    this.topbar.setSound(this.sfx.enabled);
    // An AudioContext may only start inside a user gesture, so create it on the first one.
    for (const type of ['pointerdown', 'keydown'] as const) {
      window.addEventListener(type, () => this.sfx.enabled && this.sfx.setEnabled(true), { once: true, capture: true });
    }

    this.bindInput();
    window.addEventListener('resize', () => this.resize());
    document.fonts.ready.then(() => this.labels.measure());
    document.addEventListener('visibilitychange', () => {
      this.pipeline.renderer.setAnimationLoop(document.hidden ? null : this.tick);
      this.lastFrame = performance.now() / 1000;
    });
    this.resize();
    if (this.reducedMotion) this.skipIntro();
    this.pipeline.renderer.setAnimationLoop(this.tick);
  }

  private bindInput(): void {
    const canvas = this.canvas;
    canvas.addEventListener('pointermove', (e) => {
      this.pointer = { x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener('pointerleave', () => {
      this.pointer = null;
      this.building.setHover(null);
      canvas.classList.remove('is-hovering');
    });
    canvas.addEventListener('pointerdown', (e) => {
      this.pointerDown = { x: e.clientX, y: e.clientY };
      this.skipIntro();
    });
    canvas.addEventListener('pointerup', (e) => {
      const down = this.pointerDown;
      this.pointerDown = null;
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > CLICK_SLOP) return;
      const place = this.placeAt(e.clientX, e.clientY);
      if (place) this.goTo(place);
    });
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  private onKey(e: KeyboardEvent): void {
    if (this.phase === 'intro') {
      this.skipIntro();
      return;
    }
    if (this.resume.isOpen) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const typing = document.activeElement === this.command.input;
    if (e.key === 'Escape') {
      if (this.dialog.isOpen) this.dialog.close();
      else if (typing) this.command.input.blur();
      return;
    }
    if (typing) return;
    if (e.key === '/') {
      e.preventDefault();
      this.command.input.focus();
      return;
    }
    if (this.dialog.isOpen && (e.key === 'a' || e.key === 'A')) {
      this.dialog.advance();
      return;
    }
    if (this.dialog.isOpen && (e.key === 'b' || e.key === 'B')) {
      this.dialog.close();
      return;
    }
    const onControl = document.activeElement instanceof HTMLButtonElement || document.activeElement instanceof HTMLAnchorElement;
    const scrolling = e.key === ' ' && this.dialog.scrollFocused;
    if ((e.key === 'Enter' || e.key === ' ') && this.dialog.isOpen && !onControl && !scrolling) {
      e.preventDefault();
      this.dialog.advance();
    }
  }

  private tick = (): void => {
    const now = performance.now() / 1000;
    const dt = Math.min(MAX_DT, Math.max(0, now - this.lastFrame));
    this.lastFrame = now;
    this.time += dt;
    const t = this.time;

    if (this.phase === 'intro') this.updateIntro();
    if (this.pending && t >= this.pending.at) this.startPendingDrive();
    if (this.phase === 'idle' && this.robot.isIdle && t >= this.nextPatrol && !this.resume.isOpen) this.patrol();

    this.robot.update(dt, t);
    if (!this.pending && (this.phase === 'driving' || this.phase === 'patrol')) this.planViz.markProgress(this.robot.closest, t);
    this.lidar.update(this.robot, t);
    this.planViz.update(t);
    this.building.update(dt, t);
    this.props.update(t, dt);
    if (!this.reducedMotion) this.dust.update(t);
    this.sky.update(t);
    this.dialog.update(dt);
    this.updateHover();
    this.updateTelemetry(t);
    this.pipeline.render([this.robot.root]);
    this.labels.update(this.pipeline, this.robot.x, this.robot.z, t);
  };

  // ---------- Intro ----------

  private updateIntro(): void {
    const it = this.time - this.introStart;
    this.building.setIntroTime(it);
    this.props.setIntroTime(it);
    this.building.decor.visible = it > 0.9;
    const drop = Math.min(1, Math.max(0, (it - INTRO_ROBOT_DROP) / 0.4));
    this.robot.root.visible = it >= INTRO_ROBOT_DROP;
    this.robot.lift = (1 - easeOutBounce(drop)) * 2.5;
    if (it >= INTRO_POWER_ON && !this.poweredOn) {
      this.poweredOn = true;
      this.robot.powerOn();
    }
    if (it >= INTRO_UI && !this.uiRevealed) this.revealUi(it < INTRO_END);
    if (it < INTRO_END) return;
    this.building.setIntroTime(Infinity);
    this.props.setIntroTime(Infinity);
    this.robot.lift = 0;
    this.skipHint.remove();
    this.phase = 'idle';
    this.telemetry.state = 'IDLE';
    this.nextPatrol = this.time + FIRST_PATROL_DELAY;
  }

  private skipIntro(): void {
    if (this.phase !== 'intro') return;
    this.introStart = this.time - INTRO_END;
    this.updateIntro();
  }

  private revealUi(animate: boolean): void {
    this.uiRevealed = true;
    this.command.reveal(animate);
    this.command.setStatus(IDLE_HINT);
    this.labels.setVisible(true);
    this.hud.reveal();
  }

  // ---------- Navigation ----------

  private robotPos(): Pt {
    return { x: this.robot.x, z: this.robot.z };
  }

  private robotCell(): [number, number] {
    const cx = Math.floor(this.robot.x);
    const cz = Math.floor(this.robot.z);
    if (isFree(cx, cz)) return [cx, cz];
    let best: [number, number] = [cx, cz];
    let bestDist = Infinity;
    for (let z = cz - 2; z <= cz + 2; z++) {
      for (let x = cx - 2; x <= cx + 2; x++) {
        const d = Math.hypot(x + 0.5 - this.robot.x, z + 0.5 - this.robot.z);
        if (isFree(x, z) && d < bestDist) {
          best = [x, z];
          bestDist = d;
        }
      }
    }
    return best;
  }

  // Global plan on the grid, then line-of-sight shortcutting and a Catmull-Rom curve for the controller.
  private plan(goal: [number, number]): PlanResult | null {
    const result = astar(this.robotCell(), goal);
    if (result) this.dense = smoothPath(shortcut(toWaypoints(result.path, this.robotPos(), PATH_CLEARANCE), PATH_CLEARANCE), ROBOT_RADIUS);
    return result;
  }

  private goTo(id: PlaceId, instruction?: { text: string; matched: string[] }): void {
    this.skipIntro();
    const place = PLACE_BY_ID[id];
    this.dialog.close(false);
    this.labels.setActive(null);
    this.robot.stop();
    this.pending = null;
    this.planViz.clear(this.time);
    this.target = id;
    this.sfx.select();
    this.telemetry.instr = instruction ? `"${instruction.text}"` : `tap → ${place.label}`;
    this.telemetry.goal = place.symbol;
    const grounded = instruction ? `${quote(instruction.matched)} → ${place.symbol}` : `${place.label} → ${place.symbol}`;

    if (distance(this.robotPos(), { x: place.goal[0] + 0.5, z: place.goal[1] + 0.5 }) < 0.35) {
      this.command.setStatus(`${grounded} · already here`);
      this.arrive();
      return;
    }
    const result = this.plan(place.goal)!;
    const timeline = this.planViz.start(result, this.dense, this.time, true);
    const connectors = connectorsOn(result.path);
    const meters = pathLength(this.dense) * CELL_METERS;
    this.telemetry.goal = connectors.length ? `${place.symbol} via ${connectors.map((c) => `connector/${c}`).join(' → ')}` : place.symbol;
    this.telemetry.plan = `8-conn · octile · ${timeline.expanded} expanded · ${result.path.length} cells · ${meters.toFixed(1)} m`;
    this.command.setStatus(`${grounded} · planning A*…`);
    this.phase = 'planning';
    this.robot.setLed('plan');
    this.pending = { at: timeline.driveAt, speed: V_MAX, onArrive: () => this.arrive() };
    this.framing = { kind: 'route', box: routeBox(this.dense, place) };
    this.applyFraming(GLIDE_SECONDS);
  }

  private startPendingDrive(): void {
    const { speed, onArrive } = this.pending!;
    this.pending = null;
    this.robot.setLed('drive');
    this.robot.follow(this.dense, speed, onArrive);
    if (this.phase !== 'planning') return;
    this.phase = 'driving';
    const place = PLACE_BY_ID[this.target];
    this.command.setStatus(`pure pursuit → ${place.label} · ${(pathLength(this.dense) * CELL_METERS).toFixed(1)} m`);
  }

  private arrive(): void {
    this.phase = 'arriving';
    this.planViz.clear(this.time);
    this.robot.setLed('idle');
    const place = PLACE_BY_ID[this.target];
    this.here = this.target;
    const heading = Math.atan2(place.look[1] - this.robot.z, place.look[0] - this.robot.x);
    this.robot.turnTowards(heading, () => this.present(place));
  }

  private present(place: PlaceDef): void {
    this.phase = 'idle';
    this.nextPatrol = this.time + 3 + Math.random() * 2;
    const fromLabel = document.activeElement?.classList.contains('label') ?? false;
    this.dialog.open(
      pagesFor(place.id, {
        unlocked: this.achievements.ids,
        unlock: (id) => this.unlock(id),
        openResume: (trigger) => this.openResume(trigger),
      }),
    );
    // A keyboard user who picked a label keeps focus with the content instead of on a now-hidden label.
    if (fromLabel) this.dialog.focus();
    this.labels.setActive(place.id);
    this.command.setStatus(`arrived: ${place.label} · [A] next · [B] close`);
    this.sfx.confirm();
    this.framing = { kind: 'place', place };
    this.applyFraming(GLIDE_SECONDS);
  }

  private onDialogClosed(): void {
    this.labels.setActive(null);
    this.command.setStatus(IDLE_HINT);
    this.framing = { kind: 'overview' };
    this.applyFraming(GLIDE_SECONDS);
  }

  // Idle behaviour: short patrols around the current parking spot. The first one after boot
  // shows the full A* search as a self-test; later ones only draw a faint path.
  private patrol(): void {
    const place = PLACE_BY_ID[this.here];
    const [gx, gz] = place.goal;
    const start = this.robotCell();
    const candidates: [number, number][] = [];
    for (let z = gz - 3; z <= gz + 3; z++) {
      for (let x = gx - 3; x <= gx + 3; x++) {
        const i = cellIndex(x, z);
        const fits = isFree(x, z) && roomOf[i] === place.room && proximityCost[i] === 0;
        if (fits && Math.hypot(x - gx, z - gz) <= PATROL_RADIUS && (x !== start[0] || z !== start[1])) candidates.push([x, z]);
      }
    }
    const selfTest = this.patrols === 0;
    const farthest = [...candidates].sort((a, b) => Math.hypot(b[0] - start[0], b[1] - start[1]) - Math.hypot(a[0] - start[0], a[1] - start[1]))[0];
    const wander = selfTest ? farthest : candidates[Math.floor(Math.random() * candidates.length)];
    const atHome = start[0] === gx && start[1] === gz;
    const goal = atHome || this.patrols % 2 === 0 ? wander : place.goal;
    this.patrols++;
    const result = goal ? this.plan(goal) : null;
    if (!result || result.path.length < 2) {
      this.nextPatrol = this.time + 3;
      return;
    }
    const timeline = this.planViz.start(result, this.dense, this.time, selfTest);
    this.phase = 'patrol';
    this.robot.setLed('plan');
    this.telemetry.instr = selfTest ? 'self-test patrol' : 'idle patrol';
    this.telemetry.goal = `${place.symbol} · waypoint (${goal![0]}, ${goal![1]})`;
    this.telemetry.plan = `8-conn · octile · ${timeline.expanded} expanded · ${result.path.length} cells · ${(pathLength(this.dense) * CELL_METERS).toFixed(1)} m`;
    this.pending = {
      at: timeline.driveAt,
      speed: selfTest ? V_MAX * 0.5 : V_PATROL,
      onArrive: () => this.endPatrol(),
    };
  }

  private endPatrol(): void {
    this.planViz.clear(this.time);
    this.phase = 'idle';
    this.robot.setLed('idle');
    this.nextPatrol = this.time + 2.5 + Math.random() * 3;
    const place = PLACE_BY_ID[this.here];
    const heading = Math.atan2(place.look[1] - this.robot.z, place.look[0] - this.robot.x);
    this.robot.turnTowards(heading, () => undefined);
  }

  // ---------- Instructions & actions ----------

  private instruct(text: string): void {
    this.skipIntro();
    const result = ground(text);
    if (result.kind === 'empty') {
      // Enter on an empty prompt pages the open dialog, so the keyboard never has to leave the box.
      if (this.dialog.isOpen) this.dialog.advance();
      return;
    }
    if (result.kind === 'unknown') {
      this.telemetry.instr = `"${text}"`;
      this.telemetry.goal = 'ungrounded: no matching room or object';
      this.command.setStatus(UNKNOWN_HINT, 'warn');
      this.sfx.error();
      this.labels.showBubble('?', this.time + 1.4);
      if (this.phase === 'idle' || this.phase === 'patrol') {
        this.pending = null;
        this.planViz.clear(this.time);
        this.robot.stop();
        this.phase = 'idle';
        this.robot.confused(() => undefined);
      }
      return;
    }
    if (result.target === 'resume') {
      this.telemetry.instr = `"${text}"`;
      this.telemetry.goal = 'action/open_resume';
      this.command.setStatus(`${quote(result.matched)} → action/open_resume`);
      this.openResume(this.command.input);
      return;
    }
    this.goTo(result.target, { text, matched: result.matched });
  }

  private unlock(id: string): void {
    const achievement = this.achievements.unlock(id);
    if (!achievement) return;
    this.toasts.show(achievement);
    this.sfx.jingle();
    this.props.setUnlocked(this.achievements.ids, true);
  }

  private openResume(trigger: HTMLElement): void {
    this.sfx.select();
    this.resume.open(trigger);
  }

  private toggleSound(): void {
    const on = !this.sfx.enabled;
    this.sfx.setEnabled(on);
    save(SOUND_KEY, on ? 'on' : 'off');
    this.topbar.setSound(on);
    this.sfx.confirm();
  }

  // ---------- Pointer picking ----------

  private placeAt(x: number, y: number): PlaceId | null {
    let node: Object3D | null = this.pipeline.pick(x, y, this.props.pickables);
    while (node && node.userData.place === undefined) node = node.parent;
    if (node) return node.userData.place as PlaceId;
    if (!this.pipeline.floorPoint(x, y, this.floorHit)) return null;
    const cx = Math.floor(this.floorHit.x);
    const cz = Math.floor(this.floorHit.z);
    return inBounds(cx, cz) ? roomOf[cellIndex(cx, cz)] : null;
  }

  private updateHover(): void {
    if (!this.pointer || this.phase === 'intro') return;
    const place = this.placeAt(this.pointer.x, this.pointer.y);
    this.pointer = null;
    this.building.setHover(place ? PLACE_BY_ID[place].room : null);
    this.canvas.classList.toggle('is-hovering', place !== null);
  }

  // ---------- Camera ----------

  // Screen area left free by the UI. Layout boxes (offset*) are used because the dialog may
  // still be mid slide-in transform when the camera target is computed.
  private insets(): Insets {
    const top = document.querySelector<HTMLElement>('.topbar')!.offsetHeight + 8;
    const cmd = this.command.el;
    const cmdTop = cmd.offsetHeight > 0 ? cmd.offsetTop : window.innerHeight;
    const insets = { top, bottom: window.innerHeight - cmdTop + 8, left: 12, right: 12 };
    const d = this.dialog.el;
    if (this.framing.kind === 'place' && this.dialog.isOpen) {
      const sidePanel = d.offsetTop < window.innerHeight / 3;
      if (sidePanel) insets.left = d.offsetLeft + d.offsetWidth + 16;
      else insets.bottom = window.innerHeight - d.offsetTop + 12;
    } else if (this.framing.kind !== 'overview' && this.hud.el.offsetWidth > 0) {
      insets.left = this.hud.el.offsetLeft + this.hud.el.offsetWidth + 12;
    }
    return insets;
  }

  private viewFor(framing: Framing): View {
    switch (framing.kind) {
      case 'overview':
        return this.pipeline.frame(OVERVIEW_BOX, this.insets(), OVERVIEW_MAX_ZOOM);
      case 'route':
        return this.pipeline.frame(framing.box, this.insets(), ROUTE_MAX_ZOOM);
      case 'place':
        return this.pipeline.frame(placeBox(framing.place), this.insets(), ROOM_MAX_ZOOM);
    }
  }

  private applyFraming(duration: number): void {
    this.pipeline.glideTo(this.viewFor(this.framing), this.reducedMotion ? 0 : duration);
  }

  private resize(): void {
    this.pipeline.resize(window.innerWidth, window.innerHeight);
    this.sky.resize(this.pipeline.lowWidth, this.pipeline.lowHeight);
    this.pipeline.setView(this.viewFor(this.framing));
    this.labels.measure();
  }

  private updateTelemetry(time: number): void {
    const r = this.robot;
    if (this.phase !== 'intro') this.telemetry.state = this.phase.toUpperCase();
    this.telemetry.ctrl = `pure pursuit · L ${(LOOKAHEAD * CELL_METERS).toFixed(2)} m · α ${Math.round((r.alpha * 180) / Math.PI)}° · v ${(r.v / V_MAX).toFixed(2)} vmax`;
    this.telemetry.lidar = r.lidarOn ? `${RAYS_PER_REV} rays/rev · ${RANGE * CELL_METERS} m range · ${this.lidar.hitsPerRev} returns` : 'off';
    this.hud.update(this.telemetry, time);
  }
}
