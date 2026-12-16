import { CanvasTexture, MeshBasicMaterial, NearestFilter, SRGBColorSpace } from 'three';
import { PICO } from './palette';
import { mulberry32 } from './random';

export type ScreenKind = 'code' | 'map' | 'detect' | 'chat' | 'film' | 'terminal';

const SIZES: Record<ScreenKind, [number, number, number]> = {
  code: [24, 14, 4],
  map: [24, 14, 6],
  detect: [24, 14, 3],
  chat: [36, 20, 2],
  film: [36, 20, 12],
  terminal: [24, 15, 2],
};

const FLICKER_LEVELS = [0.8, 0.9, 1];

const MAP_PATH: [number, number][] = [
  [3, 10],
  [3, 7],
  [8, 7],
  [8, 4],
  [15, 4],
  [15, 8],
  [20, 8],
];

// A tiny pixel-art display: a canvas texture redrawn at a low frame rate, plus a
// quantised brightness flicker so screens feel like old CRTs.
export class Screen {
  readonly material: MeshBasicMaterial;
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: CanvasTexture;
  private readonly fps: number;
  private lastDraw = -Infinity;
  private nextFlicker = 0;
  private readonly rand: () => number;

  constructor(
    readonly kind: ScreenKind,
    seed: number,
  ) {
    const [w, h, fps] = SIZES[kind];
    this.canvas.width = w;
    this.canvas.height = h;
    this.fps = fps;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.magFilter = NearestFilter;
    this.texture.minFilter = NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.colorSpace = SRGBColorSpace;
    this.material = new MeshBasicMaterial({ map: this.texture });
    this.rand = mulberry32(seed);
    this.draw(0);
  }

  update(time: number): void {
    if (time >= this.nextFlicker) {
      this.material.color.setScalar(FLICKER_LEVELS[Math.floor(this.rand() * FLICKER_LEVELS.length)]);
      this.nextFlicker = time + 0.08 + this.rand() * 0.5;
    }
    if (time - this.lastDraw < 1 / this.fps) return;
    this.draw(time);
  }

  private draw(time: number): void {
    this.lastDraw = time;
    const { ctx } = this;
    const { width: w, height: h } = this.canvas;
    const step = Math.floor(time * this.fps);
    switch (this.kind) {
      case 'code':
        drawCode(ctx, w, h, step);
        break;
      case 'map':
        drawMap(ctx, w, h, step);
        break;
      case 'detect':
        drawDetect(ctx, w, h, step);
        break;
      case 'chat':
        drawChat(ctx, w, h, step);
        break;
      case 'film':
        drawFilm(ctx, w, h, step);
        break;
      case 'terminal':
        drawTerminal(ctx, w, h, step);
        break;
    }
    this.texture.needsUpdate = true;
  }
}

function fill(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function drawCode(ctx: CanvasRenderingContext2D, w: number, h: number, step: number): void {
  fill(ctx, PICO.darkBlue, 0, 0, w, h);
  const colors = [PICO.green, PICO.blue, PICO.white, PICO.pink, PICO.yellow];
  for (let row = 0; row < h / 2; row++) {
    const line = row + step;
    const indent = (line * 7) % 3;
    const len = 4 + ((line * 13) % 13);
    fill(ctx, colors[line % colors.length], 2 + indent * 2, 1 + row * 2, Math.min(len, w - 4 - indent * 2), 1);
  }
}

function drawMap(ctx: CanvasRenderingContext2D, w: number, h: number, step: number): void {
  fill(ctx, PICO.darkBlue, 0, 0, w, h);
  fill(ctx, PICO.indigo, 1, 1, w - 2, 1);
  fill(ctx, PICO.indigo, 1, h - 2, w - 2, 1);
  fill(ctx, PICO.indigo, 1, 1, 1, h - 2);
  fill(ctx, PICO.indigo, w - 2, 1, 1, h - 2);
  fill(ctx, PICO.indigo, 6, 1, 1, 5);
  fill(ctx, PICO.indigo, 12, 7, 1, 6);
  fill(ctx, PICO.indigo, 17, 1, 1, 5);
  const cells: [number, number][] = [];
  for (let i = 0; i < MAP_PATH.length - 1; i++) {
    const [ax, ay] = MAP_PATH[i];
    const [bx, by] = MAP_PATH[i + 1];
    const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
    for (let k = 0; k < n; k++) cells.push([ax + Math.sign(bx - ax) * k, ay + Math.sign(by - ay) * k]);
  }
  cells.push(MAP_PATH[MAP_PATH.length - 1]);
  const head = step % (cells.length + 8);
  cells.forEach(([x, y], i) => fill(ctx, i < head ? PICO.darkGrey : PICO.yellow, x, y, 1, 1));
  const [rx, ry] = cells[Math.min(head, cells.length - 1)];
  fill(ctx, PICO.red, rx, ry, 1, 1);
}

function drawDetect(ctx: CanvasRenderingContext2D, w: number, h: number, step: number): void {
  fill(ctx, PICO.darkGrey, 0, 0, w, h);
  fill(ctx, PICO.indigo, 0, 0, w, 4);
  const x = 6 + (step % 6);
  fill(ctx, PICO.darkGreen, x, 7, 9, 3);
  fill(ctx, PICO.darkGreen, x + 6, 5, 3, 2);
  fill(ctx, PICO.black, x + 1, 10, 2, 1);
  fill(ctx, PICO.black, x + 6, 10, 2, 1);
  if (step % 4 !== 0) {
    ctx.strokeStyle = PICO.red;
    ctx.lineWidth = 1;
    ctx.strokeRect(x - 1.5, 3.5, 13, 9);
    fill(ctx, PICO.red, x - 2, 1, 6, 2);
  }
  fill(ctx, PICO.white, 0, (step * 3) % h, w, 1);
}

function drawChat(ctx: CanvasRenderingContext2D, w: number, h: number, step: number): void {
  fill(ctx, PICO.darkBlue, 0, 0, w, h);
  fill(ctx, PICO.darkPurple, 0, 0, w, 3);
  fill(ctx, PICO.white, 2, 1, 6, 1);
  const visible = 4;
  const offset = step % 6;
  for (let i = 0; i < visible; i++) {
    const msg = offset + i;
    const mine = msg % 2 === 1;
    const len = 9 + ((msg * 7) % 12);
    const y = 5 + i * 4;
    if (mine) {
      fill(ctx, PICO.indigo, w - 2 - len, y, len, 3);
      fill(ctx, PICO.white, w - len, y + 1, len - 5, 1);
    } else {
      fill(ctx, PICO.lightGrey, 2, y, len, 3);
      fill(ctx, PICO.darkGrey, 4, y + 1, len - 5, 1);
    }
  }
}

function drawFilm(ctx: CanvasRenderingContext2D, w: number, h: number, step: number): void {
  fill(ctx, PICO.black, 0, 0, w, h);
  fill(ctx, PICO.darkGrey, 3, h / 2, w - 6, 1);
  fill(ctx, PICO.darkGrey, 4, 2, 1, h - 4);
  const progress = step % (w + 10);
  for (let x = 5; x < Math.min(w - 3, 5 + progress); x++) {
    const y = Math.round(h / 2 - Math.sin((x - 5) * 0.35) * (h * 0.32));
    fill(ctx, PICO.yellow, x, y, 1, 1);
    const y2 = Math.round(h / 2 - Math.cos((x - 5) * 0.35) * (h * 0.2));
    fill(ctx, PICO.blue, x, y2, 1, 1);
  }
}

function drawTerminal(ctx: CanvasRenderingContext2D, w: number, h: number, step: number): void {
  fill(ctx, PICO.black, 0, 0, w, h);
  const at = ['.###.', '#...#', '#.###', '#.#.#', '#.###', '#....', '.###.'];
  at.forEach((row, y) => [...row].forEach((c, x) => c === '#' && fill(ctx, PICO.green, 3 + x, 3 + y, 1, 1)));
  fill(ctx, PICO.green, 10, 4, 10, 1);
  fill(ctx, PICO.darkGreen, 10, 7, 8, 1);
  fill(ctx, PICO.green, 3, 12, 2, 1);
  if (step % 2 === 0) fill(ctx, PICO.green, 6, 11, 2, 2);
}
