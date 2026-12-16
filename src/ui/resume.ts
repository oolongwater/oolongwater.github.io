const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

// Controls the server-rendered resume: a focus-trapped modal over the scene, or the whole
// page when WebGL is unavailable. The markup ships as role="main" so it also reads right without JS.
export class ResumeView {
  private trigger: HTMLElement | null = null;
  private pageMode = false;

  constructor(
    private readonly el: HTMLElement,
    private readonly app: HTMLElement,
  ) {
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.querySelector('[data-resume-close]')!.addEventListener('click', () => this.close());
    el.querySelector('[data-resume-print]')!.addEventListener('click', () => window.print());
    el.addEventListener('click', (e) => {
      if (e.target === el) this.close();
    });
    el.addEventListener('keydown', (e) => this.onKey(e));
  }

  get isOpen(): boolean {
    return this.el.classList.contains('is-open');
  }

  open(trigger: HTMLElement): void {
    if (this.isOpen) return;
    this.trigger = trigger;
    this.el.classList.add('is-open');
    this.el.scrollTop = 0;
    this.app.inert = true;
    this.el.querySelector<HTMLElement>('[data-resume-close]')!.focus();
  }

  close(): void {
    if (!this.isOpen || this.pageMode) return;
    this.el.classList.remove('is-open');
    this.app.inert = false;
    this.trigger?.focus();
  }

  openAsPage(): void {
    this.pageMode = true;
    this.el.classList.add('is-open', 'resume--page');
    this.el.removeAttribute('aria-modal');
    this.el.setAttribute('role', 'main');
    document.body.classList.add('page-mode');
    this.app.inert = true;
  }

  private onKey(e: KeyboardEvent): void {
    if (this.pageMode) return;
    if (e.key === 'Escape') {
      // Keep Escape from also reaching the scene's handler and closing the room dialog underneath.
      e.preventDefault();
      e.stopPropagation();
      this.close();
      return;
    }
    if (e.key !== 'Tab') return;
    const nodes = [...this.el.querySelectorAll<HTMLElement>(FOCUSABLE)];
    const index = nodes.indexOf(document.activeElement as HTMLElement);
    if (e.shiftKey && index <= 0) {
      e.preventDefault();
      nodes[nodes.length - 1].focus();
    } else if (!e.shiftKey && (index === -1 || index === nodes.length - 1)) {
      e.preventDefault();
      nodes[0].focus();
    }
  }
}
