import gsap from 'gsap';
import type { Achievement } from '../content/resume';
import { h } from './dom';
import { TROPHY_ICON } from './icons';

const VISIBLE_SECONDS = 4.8;

export class Toasts {
  private readonly el: HTMLElement;

  constructor(
    root: HTMLElement,
    private readonly reducedMotion: boolean,
  ) {
    this.el = h('div', 'toasts');
    root.append(this.el);
  }

  show(achievement: Achievement): void {
    const toast = h('div', 'toast px');
    toast.setAttribute('role', 'status');
    const icon = h('span');
    icon.innerHTML = TROPHY_ICON;
    const text = h('div');
    text.append(
      h('p', 'toast__kicker', 'ACHIEVEMENT UNLOCKED'),
      h('p', 'toast__name', achievement.name),
      h('p', 'toast__metric', achievement.metric),
    );
    toast.append(icon, text);
    this.el.append(toast);
    if (this.reducedMotion) {
      window.setTimeout(() => toast.remove(), VISIBLE_SECONDS * 1000);
      return;
    }
    gsap.fromTo(toast, { xPercent: 120 }, { xPercent: 0, duration: 0.45, ease: 'back.out(1.6)' });
    gsap.to(toast, { xPercent: 120, duration: 0.35, ease: 'power2.in', delay: VISIBLE_SECONDS, onComplete: () => toast.remove() });
  }
}
