import { h } from './dom';

export interface HudState {
  state: string;
  instr: string;
  goal: string;
  plan: string;
  ctrl: string;
  lidar: string;
}

const ROWS: [keyof HudState, string][] = [
  ['state', 'STATE'],
  ['instr', 'INSTR'],
  ['goal', 'GOAL'],
  ['plan', 'A*'],
  ['ctrl', 'CTRL'],
  ['lidar', 'LIDAR'],
];
const REFRESH_SECONDS = 0.12;

// Live telemetry for the navigation stack: grounding -> global plan -> controller -> sensor.
export class Hud {
  readonly el: HTMLElement;
  private readonly values = new Map<keyof HudState, HTMLElement>();
  private last = -Infinity;

  constructor(root: HTMLElement) {
    this.el = h('aside', 'hud');
    this.el.setAttribute('aria-label', 'Robot telemetry');
    this.el.style.visibility = 'hidden';
    this.el.append(h('p', 'hud__title', 'TURTLEBOT · NAV STACK'));
    for (const [key, label] of ROWS) {
      const row = h('div', 'hud__row');
      const value = h('span', 'hud__val');
      row.append(h('span', 'hud__key', label), value);
      this.values.set(key, value);
      this.el.append(row);
    }
    root.append(this.el);
  }

  reveal(): void {
    this.el.style.visibility = 'visible';
  }

  update(state: HudState, time: number): void {
    if (time - this.last < REFRESH_SECONDS) return;
    this.last = time;
    for (const [key] of ROWS) {
      const node = this.values.get(key)!;
      if (node.textContent !== state[key]) node.textContent = state[key];
    }
  }
}
