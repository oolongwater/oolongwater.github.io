import type { PlaceId } from '../world/layout';

export type GroundTarget = PlaceId | 'resume';

export type Grounding =
  | { kind: 'goal'; target: GroundTarget; matched: string[] }
  | { kind: 'unknown' }
  | { kind: 'empty' };

// Keyword grounding: free-form instruction -> symbolic goal. Stems of 4+ letters match as
// prefixes ("robots", "studied"); shorter ones must match exactly. Earlier entries win ties.
const LEXICON: { target: GroundTarget; stems: string[] }[] = [
  {
    target: 'svl',
    stems: ['research', 'stanford', 'svl', 'lab', 'labs', 'robot', 'navigat', 'embodi', 'turtlebot', 'scene', 'graph', 'hadr', 'rescue', 'lidar', 'planner', 'omnigibson', 'isaac'],
  },
  { target: 'fusion', stems: ['fusion', 'fund', 'rag', 'retriev', 'agent', 'vault', 'chroma', 'embedding'] },
  { target: 'dso', stems: ['dso', 'drone', 'hangar', 'jetson', 'yolo', 'vision', 'defen', 'detect', 'percept', 'intern', 'military'] },
  { target: 'comms', stems: ['startup', 'stealth', 'nlp', 'viber', 'chatbot', 'chat', 'booking', 'appointment', 'comms', 'radio'] },
  { target: 'workshop', stems: ['project', 'built', 'build', 'made', 'make', 'videograph', 'video', 'sculptsync', 'sculpt', 'pose', 'workshop', 'manim'] },
  { target: 'archive', stems: ['nus', 'stud', 'school', 'educat', 'universit', 'uni', 'degree', 'skill', 'archive', 'course', 'class', 'librar', 'books'] },
  { target: 'trophies', stems: ['achiev', 'troph', 'award', 'badge', 'prize'] },
  { target: 'resume', stems: ['contact', 'email', 'mail', 'linkedin', 'hire', 'hiring', 'resume', 'cv', 'pdf', 'reach', 'recruit'] },
  { target: 'lobby', stems: ['lobby', 'home', 'dock', 'spawn', 'start', 'back'] },
];

function matches(token: string, stem: string): boolean {
  return stem.length >= 4 ? token.startsWith(stem) : token === stem;
}

export function ground(instruction: string): Grounding {
  const tokens = instruction
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter(Boolean);
  if (tokens.length === 0) return { kind: 'empty' };
  let best: { target: GroundTarget; matched: string[] } | null = null;
  for (const entry of LEXICON) {
    const matched = tokens.filter((t) => entry.stems.some((s) => matches(t, s)));
    if (matched.length > 0 && (!best || matched.length > best.matched.length)) best = { target: entry.target, matched };
  }
  return best ? { kind: 'goal', ...best } : { kind: 'unknown' };
}
