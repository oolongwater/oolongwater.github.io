import { ACHIEVEMENTS, type Achievement } from '../content/resume';
import { load, save } from './storage';

const STORAGE_KEY = 'ewen.achievements.v1';
const VALID = new Set(ACHIEVEMENTS.map((a) => a.id));

export class Achievements {
  private readonly unlocked: Set<string>;

  constructor() {
    this.unlocked = new Set((load(STORAGE_KEY) ?? '').split(',').filter((id) => VALID.has(id)));
  }

  get ids(): ReadonlySet<string> {
    return this.unlocked;
  }

  // Returns the achievement only the first time it is unlocked.
  unlock(id: string): Achievement | null {
    if (this.unlocked.has(id)) return null;
    this.unlocked.add(id);
    save(STORAGE_KEY, [...this.unlocked].join(','));
    return ACHIEVEMENTS.find((a) => a.id === id)!;
  }
}
