import { EDUCATION, EXPERIENCE, PROFILE, PROJECTS, RESEARCH_INTERESTS, SKILLS, type Bullet } from './resume.ts';

// Pure string templates (no DOM) so the Vite build can render the resume straight into index.html.

const SITE_URL = 'https://oolongwater.github.io/';
// Must match the size scripts/og.mjs renders public/og.png at.
const OG_IMAGE = { path: 'og.png', width: 1200, height: 630 };
const OG_IMAGE_ALT =
  "Pixel-art voxel building on a floating island, with rooms for Ewen Low's research, work, projects and education";

function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function bullet(b: Bullet): string {
  return b.lead ? `<li><strong>${esc(b.lead)}:</strong> ${esc(b.text)}</li>` : `<li>${esc(b.text)}</li>`;
}

function pageTitle(): string {
  return `${PROFILE.name} — ${PROFILE.tagline}`;
}

function pageDescription(): string {
  return `${PROFILE.name}: ${PROFILE.intro} Research interests: ${RESEARCH_INTERESTS}`;
}

export function headMarkup(): string {
  const title = esc(pageTitle());
  const description = esc(pageDescription());
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${SITE_URL}" />`,
    `<meta property="og:image" content="${SITE_URL}${OG_IMAGE.path}" />`,
    `<meta property="og:image:width" content="${OG_IMAGE.width}" />`,
    `<meta property="og:image:height" content="${OG_IMAGE.height}" />`,
    `<meta property="og:image:alt" content="${esc(OG_IMAGE_ALT)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<link rel="canonical" href="${SITE_URL}" />`,
  ].join('\n    ');
}

export function resumeMarkup(): string {
  const experience = EXPERIENCE.map(
    (role) => `
        <article class="resume__item">
          <h3>${esc(role.title)} — ${esc(role.org)}</h3>
          <p class="resume__when">${esc(role.location)} · ${esc(role.dates)}</p>
          ${role.summary ? `<p class="resume__summary">${esc(role.summary)}</p>` : ''}
          <ul>${role.bullets.map(bullet).join('')}</ul>
        </article>`,
  ).join('');

  const projects = PROJECTS.map(
    (p) => `
        <article class="resume__item">
          <h3>${esc(p.name)} — ${esc(p.subtitle)}</h3>
          <ul>${p.bullets.map(bullet).join('')}</ul>
        </article>`,
  ).join('');

  const skills = SKILLS.map((g) => `<dt>${esc(g.label)}</dt><dd>${esc(g.items.join(', '))}</dd>`).join('');

  return `
    <div class="resume__sheet">
      <div class="resume__bar">
        <span class="resume__bar-title" aria-hidden="true">RESUME.TXT</span>
        <div class="resume__bar-actions">
          <a class="btn" href="${esc(PROFILE.cvPdf)}" target="_blank" rel="noopener">CV.PDF</a>
          <button type="button" class="btn" data-resume-close aria-label="Close resume">[X] CLOSE</button>
        </div>
      </div>
      <div class="resume__body">
        <header>
          <h1 id="resume-title">${esc(PROFILE.name)}</h1>
          <p class="resume__tagline">${esc(PROFILE.tagline)}</p>
          <ul class="resume__contact">
            <li><a href="mailto:${esc(PROFILE.email)}">${esc(PROFILE.email)}</a></li>
            <li><a href="${esc(PROFILE.linkedin)}" rel="me noopener" target="_blank">linkedin.com/in/${esc(PROFILE.linkedinHandle)}</a></li>
            <li><a href="${esc(PROFILE.github)}" rel="me noopener" target="_blank">github.com/${esc(PROFILE.githubHandle)}</a></li>
            <li>${esc(PROFILE.citizenship)}</li>
          </ul>
        </header>
        <section aria-labelledby="r-interests">
          <h2 id="r-interests">Research Interests</h2>
          <p>${esc(RESEARCH_INTERESTS)}</p>
        </section>
        <section aria-labelledby="r-experience">
          <h2 id="r-experience">Experience</h2>${experience}
        </section>
        <section aria-labelledby="r-projects">
          <h2 id="r-projects">Projects</h2>${projects}
        </section>
        <section aria-labelledby="r-education">
          <h2 id="r-education">Education</h2>
          <article class="resume__item">
            <h3>${esc(EDUCATION.school)} — ${esc(EDUCATION.degree)}</h3>
            <p class="resume__when">${esc(EDUCATION.location)} · ${esc(EDUCATION.dates)}</p>
            <p>Coursework: ${esc(EDUCATION.coursework.join(', '))}</p>
          </article>
        </section>
        <section aria-labelledby="r-skills">
          <h2 id="r-skills">Technical Skills</h2>
          <dl>${skills}</dl>
        </section>
        <section aria-labelledby="r-contact">
          <h2 id="r-contact">Contact</h2>
          <ul class="resume__contact">
            <li>Email: <a href="mailto:${esc(PROFILE.email)}">${esc(PROFILE.email)}</a></li>
            <li>LinkedIn: <a href="${esc(PROFILE.linkedin)}" rel="me noopener" target="_blank">${esc(PROFILE.linkedin)}</a></li>
            <li>GitHub: <a href="${esc(PROFILE.github)}" rel="me noopener" target="_blank">${esc(PROFILE.github)}</a></li>
          </ul>
        </section>
      </div>
    </div>`;
}
