import gsap from 'gsap';
import { h } from './dom';

const EXAMPLES = [
  'take me to the drone hangar',
  'show me your research',
  'where did you study?',
  'what have you built?',
  'how do I contact you?',
];
const TYPE_MS = 55;
const ERASE_MS = 22;
const HOLD_MS = 1700;
const STATIC_SWAP_MS = 3200;

// Terminal-style instruction box with a self-typing placeholder that cycles real examples.
export class CommandBox {
  readonly el: HTMLElement;
  readonly input: HTMLInputElement;
  private readonly status: HTMLElement;
  private readonly field: HTMLElement;
  private readonly ghost: HTMLElement;
  private example = 0;
  private chars = 0;
  private erasing = false;

  constructor(
    root: HTMLElement,
    onSubmit: (text: string) => void,
    private readonly reducedMotion: boolean,
  ) {
    this.el = h('div', 'cmd');
    this.status = h('p', 'cmd__status');
    this.status.setAttribute('aria-live', 'polite');

    const form = h('form', 'cmd__form px');
    const prompt = h('label', 'cmd__prompt', '>');
    prompt.htmlFor = 'cmd-input';
    prompt.setAttribute('aria-hidden', 'true');

    this.field = h('div', 'cmd__field');
    this.input = h('input', 'cmd__input');
    Object.assign(this.input, { id: 'cmd-input', type: 'text', autocomplete: 'off', spellcheck: false, maxLength: 120 });
    this.input.setAttribute('enterkeyhint', 'go');
    this.input.setAttribute('aria-label', 'Instruction for the robot, for example: take me to the drone hangar');
    const ghostWrap = h('div', 'cmd__ghost');
    ghostWrap.setAttribute('aria-hidden', 'true');
    this.ghost = h('span');
    ghostWrap.append(this.ghost, h('span', 'cmd__cursor'));
    this.field.append(this.input, ghostWrap);

    const run = h('button', 'btn cmd__run', 'RUN');
    run.type = 'submit';
    form.append(prompt, this.field, run);
    this.el.append(this.status, form);
    root.append(this.el);

    this.input.addEventListener('input', () => this.field.classList.toggle('has-text', this.input.value.length > 0));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.input.value.trim();
      this.input.value = '';
      this.field.classList.remove('has-text');
      if (matchMedia('(pointer: coarse)').matches) this.input.blur();
      onSubmit(text);
    });
    this.cycleGhost();
  }

  setStatus(text: string, tone: 'info' | 'warn' = 'info'): void {
    this.status.textContent = text;
    this.status.dataset.tone = tone;
  }

  reveal(animate: boolean): void {
    this.el.style.visibility = 'visible';
    if (animate) gsap.fromTo(this.el, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.45, ease: 'back.out(1.7)' });
  }

  conceal(): void {
    this.el.style.visibility = 'hidden';
  }

  private cycleGhost = (): void => {
    const text = EXAMPLES[this.example];
    if (this.reducedMotion) {
      this.ghost.textContent = text;
      this.example = (this.example + 1) % EXAMPLES.length;
      window.setTimeout(this.cycleGhost, STATIC_SWAP_MS);
      return;
    }
    let delay = this.erasing ? ERASE_MS : TYPE_MS;
    this.chars += this.erasing ? -1 : 1;
    if (this.chars >= text.length) {
      this.erasing = true;
      delay = HOLD_MS;
    } else if (this.chars <= 0) {
      this.erasing = false;
      this.example = (this.example + 1) % EXAMPLES.length;
      delay = 300;
    }
    this.ghost.textContent = text.slice(0, Math.max(0, this.chars));
    window.setTimeout(this.cycleGhost, delay);
  };
}
