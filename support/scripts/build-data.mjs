import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const SLUG = 'AirKyzzZ/retroshop';
const PEOPLE = { AirKyzzZ: 'Maxime', 'Simon-grd': 'Simon', 'mael-bourdin': 'Maël' };

const run = (cmd, args) => execFileSync(cmd, args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 << 20 });
const gh = (args) => JSON.parse(run('gh', args));
const show = (ref, file) => {
  try {
    return run('git', ['show', `${ref}:${file}`]);
  } catch {
    return '';
  }
};
const cells = (line) => line.split('|').slice(1, -1).map((c) => c.trim());
const ticketsOf = (title) => ((title.match(/\(#\d+(?:, #\d+)*\)/) || [''])[0].match(/\d+/g) || []).map(Number);
const ticketOf = (title) => ticketsOf(title)[0] || null;

run('git', ['fetch', '-q', 'origin', '--prune']);

const issues = gh(['issue', 'list', '-R', SLUG, '--state', 'all', '--limit', '300',
  '--json', 'number,title,state,labels,assignees,createdAt,closedAt,body']);
const prs = gh(['pr', 'list', '-R', SLUG, '--state', 'all', '--limit', '300',
  '--json', 'number,title,author,state,createdAt,mergedAt,baseRefName,headRefName,reviews,additions,deletions']);

const gravity = {};
const proof = {};
let level = null;
for (const line of show('origin/main', 'AUDIT.md').split('\n')) {
  const h = line.match(/^### (Critique|Haute|Moyenne|Basse|Hors périmètre)/);
  if (h) level = h[1];
  if (!level || !line.startsWith('| ')) continue;
  const c = cells(line);
  const n = Number((c[c.length - 1].match(/#(\d+)/) || [])[1]);
  if (!n) continue;
  gravity[n] = level;
  proof[n] = { probleme: c[0], reproduction: c[2] || '' };
}

const carnetRows = new Map();
for (const line of show('origin/main', 'CARNET.md').split('\n')) {
  if (!line.startsWith('| ') || line.startsWith('| Ticket') || line.startsWith('|---')) continue;
  const c = cells(line);
  if (c.length < 6) continue;
  carnetRows.set(c[0], { cle: c[0], outil: c[1], demande: c[2], verdict: c[3], temps: c[4], ref: c[5] });
}
const AI_SLIP = /erreur de l'ia|l'ia avait|fausse alerte|l'ia ne l'avait pas|promesse inventée|commité par erreur|faux négatif/i;
const carnet = [...carnetRows.values()].map((r) => ({ ...r, erreurIA: AI_SLIP.test(r.verdict) }));

const measures = [];
for (const line of (show('origin/main', 'RAPPORT.md') || show('origin/docs/rapport-audit', 'RAPPORT.md')).split('\n')) {
  if (!line.startsWith('| ') || line.startsWith('| Mesure') || line.startsWith('|---')) continue;
  const c = cells(line);
  if (c.length === 3 && /Avant|Ko|s$|\d/.test(c[1])) measures.push({ mesure: c[0], avant: c[1], apres: c[2] });
  if (measures.length && c.length !== 3) break;
}

const legacy = run('git', ['log', 'origin/main', '--reverse', '--before=2010-01-01', '--format=%h|%ad|%an|%s', '--date=short'])
  .trim().split('\n').filter(Boolean).map((l) => {
    const [h, d, a, ...s] = l.split('|');
    return { hash: h, date: d, auteur: a, message: s.join('|') };
  });

const stepOf = (labels, title) => {
  if (labels.includes('setup')) return /bilan|readme|support|oral/i.test(title) ? 'livrer' : 'sprint0';
  if (labels.includes('measure')) return /nouveau|après|compar|rapport/i.test(title) ? 'livrer' : 'mesurer';
  if (labels.includes('tests')) return 'filet';
  if (labels.includes('debt')) return 'assainir';
  if (labels.includes('front')) return 'moderniser';
  return labels.includes('security') ? 'securite' : 'bugs';
};
const field = (body, name) => ((body || '').match(new RegExp(`\\*\\*${name}\\*\\*\\s*:?\\s*([^\\n]+)`, 'i')) || [])[1] || '';

const prByTicket = {};
for (const p of prs) {
  const t = ticketOf(p.title);
  if (!t || p.state === 'CLOSED') continue;
  if (!prByTicket[t] || p.number > prByTicket[t].number) prByTicket[t] = p;
}
for (const p of prs) {
  if (p.state === 'CLOSED') continue;
  for (const t of ticketsOf(p.title)) prByTicket[t] ??= p;
}
const prByHead = Object.fromEntries(prs.filter((p) => p.state !== 'CLOSED').map((p) => [p.headRefName, p]));

const nodes = issues.map((i) => {
  const labels = i.labels.map((l) => l.name);
  const p = prByTicket[i.number];
  const onMain = i.state === 'CLOSED' || (p && p.mergedAt && p.baseRefName === 'main');
  const owner = p ? p.author.login : (i.assignees[0] || {}).login;
  const reviewers = p ? [...new Set(p.reviews.map((r) => r.author.login).filter((l) => PEOPLE[l] && l !== p.author.login))] : [];
  const deps = (field(i.body, 'Dépend de').match(/#\d+/g) || []).map((d) => Number(d.slice(1)));
  const row = carnet.find((r) => r.cle === `#${i.number}`);
  return {
    n: i.number,
    titre: i.title,
    etape: stepOf(labels, i.title),
    gravite: gravity[i.number] || (field(i.body, 'Gravité').replace(/\.$/, '') || null),
    moscow: ['must', 'should', 'could', "won't"].find((m) => labels.includes(m)) || null,
    taille: (labels.find((l) => l.startsWith('size: ')) || '').slice(6) || null,
    statut: i.state === 'CLOSED' && !p ? 'main' : onMain ? 'main' : p ? 'pr' : 'todo',
    qui: PEOPLE[owner] || null,
    relecteurs: reviewers.map((l) => PEOPLE[l]),
    constat: field(i.body, 'Constat') || (proof[i.number] || {}).probleme || '',
    reproduction: field(i.body, 'Reproduction') || (proof[i.number] || {}).reproduction || '',
    dependances: deps,
    pr: p ? { n: p.number, titre: p.title, creee: p.createdAt, fusionnee: p.mergedAt, base: p.baseRefName, plus: p.additions, moins: p.deletions } : null,
    stackParent: p && p.baseRefName !== 'main' && prByHead[p.baseRefName] ? ticketOf(prByHead[p.baseRefName].title) : null,
    ouverte: i.createdAt,
    fermee: i.closedAt,
    carnet: row || null,
  };
});

const reviews = {};
for (const p of prs) {
  for (const l of new Set(p.reviews.map((r) => r.author.login))) {
    if (PEOPLE[l] && l !== p.author.login) reviews[PEOPLE[l]] = (reviews[PEOPLE[l]] || 0) + 1;
  }
}
const activity = prs.filter((p) => PEOPLE[p.author.login]).map((p) => ({ qui: PEOPLE[p.author.login], creee: p.createdAt, fusionnee: p.mergedAt, main: p.baseRefName === 'main' }));

const data = {
  reviews,
  activity,
  genere: new Date().toISOString(),
  depot: `https://github.com/${SLUG}`,
  commitsMain: Number(run('git', ['rev-list', '--count', 'origin/main']).trim()),
  legacy,
  measures,
  nodes,
  carnet,
};

writeFileSync(join(HERE, '..', 'src', 'data.json'), `${JSON.stringify(data, null, 1)}\n`);
console.log(`${nodes.length} tickets, ${carnet.length} lignes de carnet, ${measures.length} mesures, ${legacy.length} commits hérités`);
