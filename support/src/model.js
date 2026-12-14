import data from './data.json';

export { data };

export const PEOPLE = ['Maxime', 'Simon', 'Maël'];
export const PERSON_COLOR = { Maxime: '#ffb13b', Simon: '#ff86a6', 'Maël': '#6ef2cf' };
export const STEPS = [
  ['sprint0', 'Sprint 0'],
  ['mesurer', 'Mesurer'],
  ['filet', 'Filet de tests'],
  ['securite', 'Sécurité'],
  ['bugs', 'Bugs'],
  ['assainir', 'Assainir'],
  ['moderniser', 'Moderniser'],
  ['livrer', 'Livrer'],
];
export const STEP_NAME = Object.fromEntries(STEPS);

const SIZE = { Critique: 10, Haute: 6, Moyenne: 3.5, Basse: 2 };
const STEP_GAP = 70;
const ERA_X = ((STEPS.length - 1) / 2) * STEP_GAP + 90;

export const tickets = data.nodes.map((n) => ({ ...n, id: `t${n.n}`, kind: 'ticket', val: SIZE[n.gravite] || 2 }));
export const ticketByNumber = new Map(tickets.map((t) => [t.n, t]));

const steps = STEPS.map(([key, label], i) => ({ id: `s-${key}`, kind: 'step', key, label, x0: (i - (STEPS.length - 1) / 2) * STEP_GAP }));
const people = PEOPLE.map((name, i) => {
  const a = (i / PEOPLE.length) * Math.PI * 2 - Math.PI / 2;
  return { id: `p-${name}`, kind: 'person', label: name, x0: Math.cos(a) * 110, y0: -Math.sin(a) * 110 };
});
const eras = [
  { id: 'era-2004', kind: 'era', label: '2004', x0: -ERA_X },
  { id: 'era-2026', kind: 'era', label: '2026', x0: ERA_X },
];

const pin = (hubs, on) => {
  for (const h of hubs) {
    h.fx = on ? h.x0 : undefined;
    h.fy = on ? h.y0 || 0 : undefined;
    h.fz = on ? 0 : undefined;
  }
};

const depLinks = tickets.flatMap((t) => t.dependances.filter((d) => ticketByNumber.has(d)).map((d) => ({ source: `t${d}`, target: t.id, kind: 'dep' })));
const stackLinks = tickets.filter((t) => t.stackParent && ticketByNumber.has(t.stackParent)).map((t) => ({ source: `t${t.stackParent}`, target: t.id, kind: 'stack', color: PERSON_COLOR[t.qui] }));
const chain = [eras[0], ...steps, eras[1]];
const spine = chain.slice(1).map((h, i) => ({ source: chain[i].id, target: h.id, kind: 'spine' }));

export const graphFor = (view) => {
  if (view === 'equipe') {
    pin(people, true);
    return {
      nodes: [...people, ...tickets],
      links: [...tickets.filter((t) => t.qui).map((t) => ({ source: `p-${t.qui}`, target: t.id, kind: 'member' })), ...stackLinks],
    };
  }
  pin([...steps, ...eras], true);
  return {
    nodes: [...eras, ...steps, ...tickets],
    links: [...spine, ...tickets.map((t) => ({ source: `s-${t.etape}`, target: t.id, kind: 'member' })), ...depLinks],
  };
};

export const statusAt = (t, time) => {
  if (time == null) return t.statut;
  if (Date.parse(t.ouverte) > time) return 'hidden';
  const p = t.pr;
  if (t.statut === 'main' && t.fermee && Date.parse(t.fermee) <= time) return 'main';
  if (!p) return t.statut === 'main' ? 'found' : 'todo';
  if (Date.parse(p.creee) > time) return 'found';
  return p.fusionnee && p.base === 'main' && Date.parse(p.fusionnee) <= time ? 'main' : 'pr';
};

export const timeline = [...new Set(tickets.flatMap((t) => [t.ouverte, t.fermee, t.pr && t.pr.creee, t.pr && t.pr.fusionnee]).filter(Boolean).map(Date.parse))]
  .filter((x) => x <= Date.parse(data.genere))
  .sort((a, b) => a - b);

export const mix = (hex, other, k) => {
  const a = parseInt(hex.slice(1), 16);
  const b = parseInt(other.slice(1), 16);
  const ch = (s) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
};

export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const find = (re) => data.measures.find((m) => re.test(m.mesure));
const lastPart = (s) => String(s).split('/').pop().trim();
const asMo = (s) => {
  const k = parseFloat(s);
  return /Ko/.test(s) && k >= 1000 ? `${(k / 1000).toFixed(1).replace('.', ',')} Mo` : s;
};

export const kpis = () => {
  const out = [];
  const w = find(/Poids/);
  if (w) out.push([asMo(lastPart(w.avant)), lastPart(w.apres), 'page catalogue']);
  const lcp = find(/LCP/);
  if (lcp) out.push([lcp.avant, lcp.apres, 'catalogue sur mobile']);
  const tests = find(/test/i);
  if (tests) out.push([tests.avant, (tests.apres.match(/(\d+) tests/) || [, tests.apres])[1], 'tests automatisés']);
  const graves = tickets.filter((t) => t.gravite === 'Critique' || t.gravite === 'Haute');
  out.push([String(graves.length), `${graves.filter((t) => t.statut !== 'todo').length}/${graves.length}`, 'failles graves corrigées']);
  return out;
};
