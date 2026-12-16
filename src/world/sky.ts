import { CanvasTexture, NearestFilter, SRGBColorSpace } from 'three';
import { mulberry32 } from './random';
import { PICO } from './palette';

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const STAR_DENSITY = 1 / 260;
const TWINKLE_FPS = 8;

interface Star {
  x: number;
  y: number;
  kind: 0 | 1 | 2;
  phase: number;
  speed: number;
}

// Screen-space night sky drawn at the pixelated render resolution, so one canvas pixel is one
// art pixel. Stars sit "at infinity": they do not move when the camera pans.
export class Sky {
  readonly texture: CanvasTexture;
  private readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly base = document.createElement('canvas');
  private stars: Star[] = [];
  private lastDraw = -1;

  constructor(private readonly animate: boolean) {
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.magFilter = NearestFilter;
    this.texture.minFilter = NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.colorSpace = SRGBColorSpace;
  }

  resize(width: number, height: number): void {
    this.canvas.width = width;
    this.canvas.height = height;
    this.base.width = width;
    this.base.height = height;
    this.drawBase(width, height);
    const rand = mulberry32(7);
    const count = Math.round(width * height * STAR_DENSITY);
    this.stars = Array.from({ length: count }, () => {
      const y = Math.floor(rand() ** 1.6 * height * 0.9);
      const roll = rand();
      return {
        x: Math.floor(rand() * width),
        y,
        kind: roll > 0.97 ? 2 : roll > 0.7 ? 1 : 0,
        phase: rand() * Math.PI * 2,
        speed: 0.6 + rand() * 2.2,
      };
    });
    this.lastDraw = -1;
    this.draw(0);
  }

  update(time: number): void {
    if (!this.animate) return;
    if (time - this.lastDraw < 1 / TWINKLE_FPS) return;
    this.draw(time);
  }

  private drawBase(width: number, height: number): void {
    const ctx = this.base.getContext('2d')!;
    const img = ctx.createImageData(width, height);
    const top = hexToRgb(PICO.black);
    const mid = hexToRgb(PICO.darkBlue);
    const glow = hexToRgb(PICO.darkPurple);
    for (let y = 0; y < height; y++) {
      const v = y / height;
      for (let x = 0; x < width; x++) {
        const threshold = (BAYER4[(y % 4) * 4 + (x % 4)] + 0.5) / 16;
        let c = mid;
        if (v < 0.42) c = v / 0.42 > threshold ? mid : top;
        else if (v > 0.8) c = (v - 0.8) / 0.2 > threshold + 0.35 ? glow : mid;
        const i = (y * width + x) * 4;
        img.data[i] = c[0];
        img.data[i + 1] = c[1];
        img.data[i + 2] = c[2];
        img.data[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    drawMoon(ctx, Math.round(width * 0.86), Math.round(height * 0.17), Math.max(5, Math.round(height * 0.045)));
  }

  private draw(time: number): void {
    this.lastDraw = time;
    const ctx = this.ctx;
    ctx.drawImage(this.base, 0, 0);
    for (const s of this.stars) {
      const level = this.animate ? Math.sin(time * s.speed + s.phase) : 1;
      if (s.kind === 0) {
        ctx.fillStyle = level > 0.2 ? PICO.indigo : PICO.darkGrey;
        ctx.fillRect(s.x, s.y, 1, 1);
      } else if (s.kind === 1) {
        ctx.fillStyle = level > -0.3 ? PICO.lightGrey : PICO.indigo;
        ctx.fillRect(s.x, s.y, 1, 1);
      } else {
        ctx.fillStyle = PICO.white;
        ctx.fillRect(s.x, s.y, 1, 1);
        if (level > 0) {
          ctx.fillStyle = level > 0.6 ? PICO.lightGrey : PICO.indigo;
          ctx.fillRect(s.x - 1, s.y, 1, 1);
          ctx.fillRect(s.x + 1, s.y, 1, 1);
          ctx.fillRect(s.x, s.y - 1, 1, 1);
          ctx.fillRect(s.x, s.y + 1, 1, 1);
        }
      }
    }
    this.texture.needsUpdate = true;
  }
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function drawMoon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y > r * r) continue;
      const shadow = (x + r * 0.55) ** 2 + (y - r * 0.2) ** 2 < (r * 0.95) ** 2;
      if (shadow) continue;
      ctx.fillStyle = (x * 3 + y * 5) % 11 === 0 ? PICO.lightGrey : PICO.white;
      ctx.fillRect(cx + x, cy + y, 1, 1);
    }
  }
}
