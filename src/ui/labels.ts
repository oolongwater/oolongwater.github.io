import { Vector2, Vector3 } from 'three';
import type { Pipeline } from '../render/pipeline';
import { PLACES, type PlaceDef, type PlaceId } from '../world/layout';
import { h } from './dom';

const MINOR: PlaceId[] = ['trophies', 'terminal'];
const HIDDEN: PlaceId[] = ['lobby'];
const TAIL = 8;
const GAP = 4;

interface LabelItem {
  place: PlaceDef;
  minor: boolean;
  anchor: HTMLElement;
  button: HTMLButtonElement;
  world: Vector3;
  x: number;
  y: number;
  w: number;
  h: number;
}

// HTML labels pinned to 3D anchor points by projecting them through the camera every frame.
// Room labels always show; minor labels step aside (hide) when they would overlap one.
export class Labels {
  private readonly el: HTMLElement;
  private readonly items: LabelItem[] = [];
  private readonly bubbleAnchor: HTMLElement;
  private readonly bubble: HTMLElement;
  private bubbleUntil = -1;
  private readonly screen = new Vector2();
  private readonly robotTop = new Vector3();

  constructor(root: HTMLElement, onPick: (id: PlaceId) => void) {
    this.el = h('div', 'labels');
    this.el.style.visibility = 'hidden';
    for (const place of PLACES) {
      if (HIDDEN.includes(place.id)) continue;
      const minor = MINOR.includes(place.id);
      const anchor = h('div', 'label-anchor');
      const button = h('button', minor ? 'label label--minor' : 'label', place.label);
      button.type = 'button';
      button.setAttribute('aria-label', `Send the robot to ${place.label}`);
      button.addEventListener('click', () => onPick(place.id));
      anchor.append(button);
      this.el.append(anchor);
      this.items.push({ place, minor, anchor, button, world: new Vector3(...place.labelAnchor), x: NaN, y: NaN, w: 0, h: 0 });
    }
    this.items.sort((a, b) => Number(a.minor) - Number(b.minor));
    this.bubbleAnchor = h('div', 'label-anchor');
    this.bubble = h('div', 'bubble', '?');
    this.bubble.setAttribute('aria-hidden', 'true');
    this.bubbleAnchor.append(this.bubble);
    this.bubbleAnchor.style.display = 'none';
    this.el.append(this.bubbleAnchor);
    root.append(this.el);
    this.measure();
  }

  // Label sizes are cached; call again after fonts load or the layout breakpoint changes.
  measure(): void {
    for (const item of this.items) {
      item.w = item.button.offsetWidth;
      item.h = item.button.offsetHeight;
    }
  }

  setVisible(visible: boolean): void {
    this.el.style.visibility = visible ? 'visible' : 'hidden';
  }

  setActive(id: PlaceId | null): void {
    for (const item of this.items) item.button.classList.toggle('is-hidden', item.place.id === id);
  }

  showBubble(text: string, until: number): void {
    this.bubble.textContent = text;
    this.bubbleUntil = until;
  }

  update(pipeline: Pipeline, robotX: number, robotZ: number, time: number): void {
    const placed: [number, number, number, number][] = [];
    for (const item of this.items) {
      pipeline.toScreen(item.world, this.screen);
      const x = Math.round(this.screen.x);
      const y = Math.round(this.screen.y);
      if (x !== item.x || y !== item.y) {
        item.x = x;
        item.y = y;
        item.anchor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      }
      const rect: [number, number, number, number] = [x - item.w / 2 - GAP, y - TAIL - item.h - GAP, x + item.w / 2 + GAP, y - TAIL + GAP];
      const overlaps = item.minor && placed.some((r) => r[0] < rect[2] && rect[0] < r[2] && r[1] < rect[3] && rect[1] < r[3]);
      item.button.classList.toggle('is-occluded', overlaps);
      if (!overlaps) placed.push(rect);
    }
    const showBubble = time < this.bubbleUntil;
    this.bubbleAnchor.style.display = showBubble ? '' : 'none';
    if (showBubble) {
      pipeline.toScreen(this.robotTop.set(robotX, 1.05, robotZ), this.screen);
      this.bubbleAnchor.style.transform = `translate3d(${Math.round(this.screen.x)}px, ${Math.round(this.screen.y)}px, 0)`;
    }
  }
}
