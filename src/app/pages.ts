import {
  ACHIEVEMENTS,
  EDUCATION,
  EXPERIENCE,
  PROFILE,
  PROJECTS,
  RESEARCH_INTERESTS,
  SITE_HELP,
  SKILLS,
  type Role,
} from '../content/resume';
import type { DialogContent, DialogPage } from '../ui/dialog';
import { h } from '../ui/dom';
import { LOCKED_TROPHY_ICON, TROPHY_ICON } from '../ui/icons';
import { PLACE_BY_ID, type PlaceId } from '../world/layout';

export interface PageHooks {
  unlocked: ReadonlySet<string>;
  unlock: (id: string) => void;
  openResume: (trigger: HTMLElement) => void;
}

// First visit to a room unlocks its achievement; some unlock when a specific page is read.
const ARRIVAL_UNLOCK: Partial<Record<PlaceId, string>> = {
  svl: 'navigator',
  fusion: 'whisperer',
  dso: 'edge',
  comms: 'conversationalist',
  workshop: 'director',
  archive: 'polyglot',
};

const UNLOCK_HINT: Record<string, string> = {
  navigator: 'Visit the STANFORD SVL LAB',
  architect: 'Read the scene-graph page in the SVL LAB',
  whisperer: 'Visit the FUSION VAULT',
  edge: 'Visit the DSO HANGAR',
  conversationalist: 'Visit the COMMS ROOM',
  director: 'Visit the WORKSHOP',
  mocap: 'Read the SculptSync page in the WORKSHOP',
  polyglot: 'Visit the NUS ARCHIVE',
};

function role(id: string): Role {
  return EXPERIENCE.find((r) => r.id === id)!;
}

function rolePages(r: Role, hooks: PageHooks, pageUnlocks: Record<number, string>): DialogPage[] {
  const pages: DialogPage[] = r.summary ? [{ text: r.summary, metric: r.headline }] : [];
  r.bullets.forEach((b, i) => pages.push({ lead: b.lead, text: b.text, metric: pages.length === 0 && i === 0 ? r.headline : undefined }));
  return pages.map((p, i) => (pageUnlocks[i] ? { ...p, onShow: () => hooks.unlock(pageUnlocks[i]) } : p));
}

function skillsGrid(): HTMLElement {
  const wrap = h('div');
  for (const group of SKILLS) {
    const list = h('ul', 'inv');
    for (const item of group.items) list.append(h('li', 'inv__slot', item));
    wrap.append(h('h4', 'inv-title', group.label.toUpperCase()), list);
  }
  return wrap;
}

function trophyList(unlocked: ReadonlySet<string>): HTMLElement {
  const list = h('ul', 'trophy-list');
  for (const a of ACHIEVEMENTS) {
    const open = unlocked.has(a.id);
    const item = h('li', open ? 'trophy-item' : 'trophy-item is-locked');
    const icon = h('span');
    icon.innerHTML = open ? TROPHY_ICON : LOCKED_TROPHY_ICON;
    const text = h('div');
    text.append(h('p', 'trophy-item__name', a.name), h('p', 'trophy-item__metric', open ? a.metric : `Locked · ${UNLOCK_HINT[a.id]}`));
    item.append(icon, text);
    list.append(item);
  }
  return list;
}

function linkItem(label: string, text: string, href: string, rel?: string): HTMLElement {
  const link = h('a', '', text);
  link.href = href;
  if (rel) {
    link.target = '_blank';
    link.rel = rel;
  }
  const item = h('li', '', `${label}: `);
  item.append(link);
  return item;
}

function contactCard(openResume: (trigger: HTMLElement) => void): HTMLElement {
  const wrap = h('div');
  const list = h('ul', 'contact-list');
  list.append(
    linkItem('Email', PROFILE.email, `mailto:${PROFILE.email}`),
    linkItem('LinkedIn', `linkedin.com/in/${PROFILE.linkedinHandle}`, PROFILE.linkedin, 'me noopener'),
    linkItem('GitHub', `github.com/${PROFILE.githubHandle}`, PROFILE.github, 'me noopener'),
    linkItem('CV', 'Ewen_Low_CV.pdf', PROFILE.cvPdf, 'noopener'),
    h('li', '', PROFILE.citizenship),
  );
  const button = h('button', 'btn btn--primary', 'OPEN FULL RESUME');
  button.type = 'button';
  button.addEventListener('click', () => openResume(button));
  wrap.append(list, button);
  return wrap;
}

function withArrivalUnlock(place: PlaceId, pages: DialogPage[], hooks: PageHooks): DialogPage[] {
  const id = ARRIVAL_UNLOCK[place];
  if (!id) return pages;
  const [first, ...rest] = pages;
  const prior = first.onShow;
  const onShow = (): void => {
    hooks.unlock(id);
    prior?.();
  };
  return [{ ...first, onShow }, ...rest];
}

function build(place: PlaceId, hooks: PageHooks): DialogContent {
  const title = PLACE_BY_ID[place].label;
  switch (place) {
    case 'svl':
    case 'fusion':
    case 'dso':
    case 'comms': {
      const r = role(place);
      return {
        id: place,
        title,
        role: r.title,
        org: `${r.org} · ${r.location} · ${r.dates}`,
        pages: rolePages(r, hooks, place === 'svl' ? { 1: 'architect' } : {}),
      };
    }
    case 'workshop':
      return {
        id: place,
        title,
        role: 'Projects',
        pages: PROJECTS.map((p, i) => ({
          lead: `${p.name} — ${p.subtitle}`,
          text: p.bullets.map((b) => b.text).join(' '),
          metric: p.headline,
          onShow: i === 1 ? () => hooks.unlock('mocap') : undefined,
        })),
      };
    case 'archive':
      return {
        id: place,
        title,
        role: EDUCATION.degree,
        org: `${EDUCATION.school} · ${EDUCATION.location} · ${EDUCATION.dates}`,
        pages: [
          { lead: 'Coursework', text: EDUCATION.coursework.join(' · ') },
          { lead: 'Inventory: technical skills', extra: skillsGrid() },
        ],
      };
    case 'lobby':
      return {
        id: place,
        title,
        role: PROFILE.name,
        org: PROFILE.tagline,
        pages: [
          { text: PROFILE.intro },
          { lead: 'Research interests', text: RESEARCH_INTERESTS },
          { lead: 'How this works', text: SITE_HELP },
        ],
      };
    case 'trophies':
      return {
        id: place,
        title,
        role: `${hooks.unlocked.size} / ${ACHIEVEMENTS.length} unlocked`,
        pages: [{ extra: trophyList(hooks.unlocked) }],
      };
    case 'terminal':
      return {
        id: place,
        title: 'CONTACT TERMINAL',
        role: PROFILE.name,
        org: PROFILE.tagline,
        pages: [{ extra: contactCard(hooks.openResume) }],
      };
  }
}

export function pagesFor(place: PlaceId, hooks: PageHooks): DialogContent {
  const content = build(place, hooks);
  return { ...content, pages: withArrivalUnlock(place, content.pages, hooks) };
}
