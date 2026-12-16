import { PROFILE } from '../content/resume';
import { h } from './dom';
import { SPEAKER_OFF_ICON, SPEAKER_ON_ICON } from './icons';

export class TopBar {
  readonly resumeButton: HTMLButtonElement;
  private readonly soundButton: HTMLButtonElement;

  constructor(root: HTMLElement, onResume: () => void, onSound: () => void) {
    const bar = h('header', 'topbar');
    const brand = h('div', 'brand');
    brand.append(h('h1', 'brand__name', PROFILE.name.toUpperCase()), h('p', 'brand__tag', PROFILE.tagline));

    this.resumeButton = h('button', 'btn btn--primary', '[ RESUME ]');
    this.resumeButton.type = 'button';
    this.resumeButton.setAttribute('aria-haspopup', 'dialog');
    this.resumeButton.setAttribute('aria-controls', 'resume');
    this.resumeButton.addEventListener('click', onResume);

    this.soundButton = h('button', 'btn');
    this.soundButton.type = 'button';
    this.soundButton.addEventListener('click', onSound);

    const actions = h('nav', 'topbar__actions');
    actions.setAttribute('aria-label', 'Site');
    actions.append(this.resumeButton, this.soundButton);
    bar.append(brand, actions);
    root.append(bar);
  }

  setSound(on: boolean): void {
    this.soundButton.setAttribute('aria-pressed', String(on));
    this.soundButton.setAttribute('aria-label', on ? 'Sound on' : 'Sound off');
    this.soundButton.innerHTML = `${on ? SPEAKER_ON_ICON : SPEAKER_OFF_ICON}<span aria-hidden="true">${on ? 'ON' : 'OFF'}</span>`;
  }
}
