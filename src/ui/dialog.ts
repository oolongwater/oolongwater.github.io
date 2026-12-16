import gsap from 'gsap';
import type { Sfx } from '../audio/sfx';
import { h } from './dom';

export interface DialogPage {
  lead?: string;
  text?: string;
  metric?: string;
  extra?: HTMLElement;
  onShow?: () => void;
}

export interface DialogContent {
  id: string;
  title: string;
  role?: string;
  org?: string;
  pages: DialogPage[];
}

const CHARS_PER_SECOND = 120;
const TICK_EVERY = 3;

// RPG dialog box. Body text types out, but the full string is in the DOM from the start
// (the untyped tail is visibility:hidden), so layout never jumps and text stays real.
export class Dialog {
  readonly el: HTMLElement;
  private readonly title: HTMLElement;
  private readonly pageLabel: HTMLElement;
  private readonly scroll: HTMLElement;
  private readonly nextButton: HTMLButtonElement;
  private content: DialogContent | null = null;
  private page = 0;
  private shown: Text | null = null;
  private hidden: Text | null = null;
  private full = '';
  private revealed = 0;
  private extra: HTMLElement | null = null;

  constructor(
    root: HTMLElement,
    private readonly sfx: Sfx,
    private readonly reducedMotion: boolean,
    private readonly onClose: () => void,
  ) {
    this.el = h('section', 'dialog px');
    this.el.hidden = true;
    this.el.setAttribute('aria-labelledby', 'dialog-title');
    const head = h('header', 'dialog__head');
    this.title = h('h2', 'dialog__title');
    this.title.id = 'dialog-title';
    this.pageLabel = h('span', 'dialog__page');
    head.append(this.title, this.pageLabel);
    this.scroll = h('div', 'dialog__scroll');
    this.scroll.tabIndex = 0;
    this.scroll.addEventListener('click', (e) => {
      if (this.typing && !(e.target as HTMLElement).closest('a, button')) this.revealAll();
    });

    const foot = h('footer', 'dialog__foot');
    this.nextButton = h('button', 'btn');
    this.nextButton.type = 'button';
    this.nextButton.dataset.act = 'next';
    this.nextButton.addEventListener('click', () => this.advance());
    const closeButton = h('button', 'btn');
    closeButton.type = 'button';
    closeButton.dataset.act = 'close';
    closeButton.innerHTML = '<kbd>B</kbd> CLOSE';
    closeButton.setAttribute('aria-label', 'Close (B or Escape)');
    closeButton.addEventListener('click', () => this.close());
    foot.append(this.nextButton, closeButton);
    this.el.append(head, this.scroll, foot);
    root.append(this.el);
  }

  get isOpen(): boolean {
    return this.content !== null;
  }

  get openId(): string | null {
    return this.content?.id ?? null;
  }

  get typing(): boolean {
    return this.revealed < this.full.length;
  }

  focus(): void {
    this.nextButton.focus();
  }

  get scrollFocused(): boolean {
    return document.activeElement === this.scroll;
  }

  open(content: DialogContent): void {
    const wasOpen = this.isOpen;
    this.content = content;
    this.page = 0;
    this.el.hidden = false;
    document.body.classList.add('dialog-open');
    this.title.textContent = content.title;
    this.render();
    if (!wasOpen && !this.reducedMotion) {
      // Animate only one axis: the centred bottom layout keeps its CSS translateX(-50%).
      const axis = this.el.offsetTop < window.innerHeight / 3 ? 'x' : 'y';
      const tween = { duration: 0.35, ease: 'back.out(1.5)', clearProps: 'transform,opacity' };
      gsap.fromTo(this.el, { [axis]: axis === 'x' ? -60 : 60, opacity: 0 }, { [axis]: 0, opacity: 1, ...tween });
    }
  }

  // `notify` is false when a new navigation replaces the dialog and owns the camera instead.
  close(notify = true): void {
    if (!this.content) return;
    this.content = null;
    this.full = '';
    this.revealed = 0;
    this.el.hidden = true;
    document.body.classList.remove('dialog-open');
    if (notify) this.onClose();
  }

  // [A]: finish the typewriter first, then page forward, then close on the last page.
  advance(): void {
    if (!this.content) return;
    this.sfx.select();
    if (this.typing) {
      this.revealAll();
      return;
    }
    if (this.page < this.content.pages.length - 1) {
      this.page++;
      this.render();
      return;
    }
    this.close();
  }

  update(dt: number): void {
    if (!this.typing || !this.shown || !this.hidden) return;
    const before = this.revealed;
    this.revealed = Math.min(this.full.length, this.revealed + CHARS_PER_SECOND * dt);
    const n = Math.floor(this.revealed);
    if (n === Math.floor(before)) return;
    this.shown.data = this.full.slice(0, n);
    this.hidden.data = this.full.slice(n);
    if (Math.floor(n / TICK_EVERY) !== Math.floor(Math.floor(before) / TICK_EVERY)) this.sfx.tick();
    if (!this.typing) this.finishTyping();
  }

  private revealAll(): void {
    this.revealed = this.full.length;
    if (this.shown && this.hidden) {
      this.shown.data = this.full;
      this.hidden.data = '';
    }
    this.finishTyping();
  }

  private finishTyping(): void {
    if (this.extra) this.extra.style.visibility = 'visible';
  }

  private render(): void {
    const content = this.content!;
    const page = content.pages[this.page];
    const last = this.page === content.pages.length - 1;
    this.pageLabel.textContent = `${this.page + 1}/${content.pages.length}`;
    this.nextButton.innerHTML = `<kbd>A</kbd> ${last ? 'DONE' : 'NEXT'}`;
    this.nextButton.setAttribute('aria-label', last ? 'Done (A or Enter)' : 'Next page (A or Enter)');
    this.scroll.replaceChildren();
    this.scroll.scrollTop = 0;

    if (content.role) this.scroll.append(h('p', 'dialog__role', content.role));
    if (content.org) this.scroll.append(h('p', 'dialog__org', content.org));
    if (page.metric) this.scroll.append(h('p', 'dialog__metric', page.metric));
    if (page.lead) this.scroll.append(h('h3', 'dialog__lead', page.lead));

    this.full = page.text ?? '';
    this.revealed = this.reducedMotion ? this.full.length : 0;
    this.shown = null;
    this.hidden = null;
    if (this.full) {
      const typed = h('p', 'dialog__text');
      typed.setAttribute('aria-hidden', 'true');
      this.shown = document.createTextNode(this.full.slice(0, this.revealed));
      this.hidden = document.createTextNode(this.full.slice(this.revealed));
      const tail = h('span', 'tw-hidden');
      tail.append(this.hidden);
      typed.append(this.shown, tail);
      this.scroll.append(typed, h('p', 'sr-only', this.full));
    }

    this.extra = page.extra ?? null;
    if (this.extra) {
      this.extra.style.visibility = this.typing ? 'hidden' : 'visible';
      this.scroll.append(this.extra);
    }
    page.onShow?.();
  }
}
