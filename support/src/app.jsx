import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ForceGraph3D from 'react-force-graph-3d';
import { Mesh, MeshBasicMaterial, TorusGeometry } from 'three';
import SpriteText from 'three-spritetext';
import { Panel } from './panel.jsx';
import { data, esc, graphFor, kpis, PERSON_COLOR, statusAt, ticketByNumber, tickets, timeline } from './model.js';

const BG = '#0b2366';
const RETRO_BG = '#000080';
const LINK_COLOR = { spine: '#ffffff', member: '#2d4c98', dep: '#c9d6ff' };
const LINK_WIDTH = { spine: 2, stack: 1.4, dep: 0.5, member: 0 };
const LINK_DISTANCE = { member: 38, dep: 60, stack: 34 };
const LINK_STRENGTH = { member: 0.9, dep: 0.04, stack: 0.25 };
const REPLAY_MS = 18000;
const NODE_SIZE = 4;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const shortDay = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const endOf = (end) => (typeof end === 'object' ? end : null);

export function App() {
  const fg = useRef(null);
  const raf = useRef(0);
  const fitted = useRef(false);
  const [view, setView] = useState('etape');
  const [time, setTime] = useState(null);
  const [onlySlips, setOnlySlips] = useState(false);
  const [retro, setRetro] = useState(false);
  const [panel, setPanel] = useState(null);
  const [jump, setJump] = useState('');
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  const graph = useMemo(() => graphFor(view), [view]);
  const figures = useMemo(kpis, []);

  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    document.body.classList.toggle('retro', retro);
  }, [retro]);

  useEffect(() => {
    const f = fg.current;
    if (!f) return;
    f.d3Force('charge').strength(-75);
    f.d3Force('link').distance((l) => LINK_DISTANCE[l.kind] ?? 60).strength((l) => LINK_STRENGTH[l.kind] ?? 0);
    f.d3ReheatSimulation();
  }, [graph]);

  const frame = useCallback((ms) => {
    const d = 1150 / Math.min(size.w / size.h, 1.8);
    fg.current?.cameraPosition({ x: -d * 0.22, y: d * 0.24, z: d * 0.62 }, { x: 0, y: 25, z: 0 }, ms);
  }, [size]);

  useEffect(() => {
    const timer = setTimeout(() => frame(fitted.current ? 1200 : 0), 60);
    fitted.current = true;
    return () => clearTimeout(timer);
  }, [frame, graph]);

  const visible = useCallback((n) => n.kind !== 'ticket' || statusAt(n, time) !== 'hidden', [time]);

  const fly = useCallback((n) => {
    const f = fg.current;
    if (!f || n.x == null) return;
    const r = 1 + 170 / Math.max(Math.hypot(n.x, n.y, n.z), 1);
    f.cameraPosition({ x: n.x * r, y: n.y * r, z: n.z * r }, n, 1200);
  }, []);

  const openTicket = useCallback((num) => {
    const t = ticketByNumber.get(num);
    if (!t) return false;
    setPanel({ type: 'ticket', n: num });
    fly(t);
    if (window.location.hash !== `#t-${num}`) window.location.hash = `t-${num}`;
    return true;
  }, [fly]);

  const closePanel = useCallback(() => {
    setPanel(null);
    if (window.location.hash.startsWith('#t-')) window.location.hash = 'carte';
  }, []);

  useEffect(() => {
    const fromHash = () => {
      const m = window.location.hash.match(/^#t-(\d+)$/);
      if (m) openTicket(Number(m[1]));
    };
    const onKey = (e) => { if (e.key === 'Escape') closePanel(); };
    const timer = setTimeout(fromHash, 1500);
    window.addEventListener('hashchange', fromHash);
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('hashchange', fromHash);
      window.removeEventListener('keydown', onKey);
    };
  }, [openTicket, closePanel]);

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const replay = () => {
    cancelAnimationFrame(raf.current);
    setPanel(null);
    const start = performance.now();
    const radius = Math.max(420, size.w * 0.42);
    let last = 0;
    const tick = (now) => {
      const k = reduced ? 1 : Math.min(1, (now - start) / REPLAY_MS);
      if (now - last > 90 || k === 1) {
        last = now;
        const f = k * (timeline.length - 1);
        const i = Math.floor(f);
        setTime(i >= timeline.length - 1 ? timeline[timeline.length - 1] : timeline[i] + (timeline[i + 1] - timeline[i]) * (f - i));
      }
      if (!reduced) {
        const a = k * Math.PI * 1.25;
        fg.current?.cameraPosition({ x: radius * Math.sin(a), y: 80, z: radius * Math.cos(a) }, { x: 0, y: 0, z: 0 });
      }
      if (k < 1) {
        raf.current = requestAnimationFrame(tick);
        return;
      }
      setTime(null);
      frame(1500);
    };
    raf.current = requestAnimationFrame(tick);
  };

  const nodeColor = useCallback((n) => {
    if (n.kind !== 'ticket') return '#ffffff';
    if (panel && panel.type === 'ticket' && panel.n === n.n) return '#ffe600';
    if (retro) return '#ff0000';
    if (onlySlips && !(n.carnet && n.carnet.erreurIA)) return '#22397a';
    const c = PERSON_COLOR[n.qui] || '#ffffff';
    const s = statusAt(n, time);
    return s === 'main' || s === 'pr' ? c : '#6f86c2';
  }, [panel, retro, onlySlips, time]);

  const nodeObject = useCallback((n) => {
    if (n.kind === 'ticket') {
      if (statusAt(n, time) !== 'main') return null;
      const r = Math.cbrt(n.val) * NODE_SIZE;
      const ring = new Mesh(new TorusGeometry(r * 1.7, 0.45, 8, 40), new MeshBasicMaterial({ color: retro ? '#ffff00' : '#ffffff' }));
      ring.rotation.x = Math.PI / 2.6;
      return ring;
    }
    const s = new SpriteText(n.label);
    s.fontFace = 'Archivo, Arial, sans-serif';
    s.fontWeight = '800';
    s.borderRadius = 4;
    if (n.kind === 'era') {
      s.textHeight = 16;
      s.padding = 5;
      s.color = '#0b1d4d';
      s.backgroundColor = retro ? '#ffff00' : '#ffe600';
    } else {
      s.textHeight = 10;
      s.padding = 3;
      s.color = n.kind === 'person' ? PERSON_COLOR[n.label] : '#ffffff';
      s.backgroundColor = retro ? 'rgba(0,0,96,0.9)' : 'rgba(9,27,82,0.85)';
    }
    return s;
  }, [retro, time]);

  const nodeLabel = useCallback((n) => {
    if (n.kind === 'ticket') return `<div class="tip">#${esc(n.n)} ${esc(n.titre)}</div>`;
    if (n.kind === 'era') return `<div class="tip">${n.label === '2004' ? 'Le dépôt reçu : cliquez pour son historique' : 'Le bilan avant, après'}</div>`;
    return '';
  }, []);

  const linkVisible = useCallback((l) => {
    const a = endOf(l.source);
    const b = endOf(l.target);
    return (!a || visible(a)) && (!b || visible(b));
  }, [visible]);

  const onNodeClick = useCallback((n) => {
    if (n.kind === 'ticket') return openTicket(n.n);
    if (n.id === 'era-2004') setPanel({ type: 'legacy' });
    if (n.id === 'era-2026') setPanel({ type: 'bilan' });
    fly(n);
  }, [openTicket, fly]);

  const counts = tickets.reduce((acc, t) => {
    const s = statusAt(t, time);
    acc[s] = (acc[s] || 0) + 1;
    return acc;
  }, {});
  const shown = tickets.length - (counts.hidden || 0);

  const submitJump = (e) => {
    e.preventDefault();
    const num = Number(jump.replace(/\D/g, ''));
    if (openTicket(num)) setJump('');
  };

  return (
    <>
      <div className="marquee" aria-hidden="true">
        <span>*** BIENVENUE SUR MEGASHOP 2000 *** Le site est mieux vu en 800x600 avec Internet Explorer 6 *** Livraison gratuite dès 40 € (ou 50 €, ça dépend de la page) ***</span>
      </div>
      <ForceGraph3D
        ref={fg}
        width={size.w}
        height={size.h}
        graphData={graph}
        backgroundColor={retro ? RETRO_BG : BG}
        showNavInfo={false}
        nodeRelSize={NODE_SIZE}
        nodeVal="val"
        nodeColor={nodeColor}
        nodeOpacity={0.95}
        nodeResolution={16}
        nodeThreeObject={nodeObject}
        nodeThreeObjectExtend={(n) => n.kind === 'ticket'}
        nodeLabel={nodeLabel}
        nodeVisibility={visible}
        linkVisibility={linkVisible}
        linkColor={(l) => (retro ? '#ffff00' : l.color || LINK_COLOR[l.kind])}
        linkWidth={(l) => LINK_WIDTH[l.kind] ?? 0.5}
        linkOpacity={0.55}
        linkDirectionalArrowLength={(l) => (l.kind === 'dep' ? 3 : 0)}
        linkDirectionalArrowRelPos={1}
        linkDirectionalParticles={(l) => (l.kind === 'spine' ? 3 : l.kind === 'stack' ? 2 : 0)}
        linkDirectionalParticleWidth={(l) => (l.kind === 'spine' ? 2.2 : 1.6)}
        linkDirectionalParticleColor={(l) => (l.kind === 'spine' ? '#ffe600' : l.color)}
        linkDirectionalParticleSpeed={0.005}
        onNodeClick={onNodeClick}
        onBackgroundClick={closePanel}
        cooldownTime={6000}
      />

      <header className="hud">
        <h1>MEGASHOP 2000, sauvé sans le casser</h1>
        <p className="lede">Chaque sphère est un ticket. Faites tourner, zoomez, cliquez pour voir le constat, le correctif et ce que l'IA a fait.</p>
        <div className="kpis">
          {figures.map(([before, after, label]) => (
            <div className="kpi" key={label}><s>{before}</s><b>{after}</b><span>{label}</span></div>
          ))}
        </div>
      </header>

      <nav className="tools" aria-label="Commandes">
        <button className="btn go" type="button" onClick={replay}>Rejouer le chantier</button>
        <div className="seg" role="group" aria-label="Disposition">
          <button className={`btn${view === 'etape' ? ' on' : ''}`} type="button" onClick={() => setView('etape')}>Par étape</button>
          <button className={`btn${view === 'equipe' ? ' on' : ''}`} type="button" onClick={() => setView('equipe')}>Par personne</button>
        </div>
        <button className={`btn${onlySlips ? ' on' : ''}`} type="button" aria-pressed={onlySlips} onClick={() => setOnlySlips((v) => !v)}>Erreurs de l'IA</button>
        <button className={`btn${retro ? ' on' : ''}`} type="button" aria-pressed={retro} onClick={() => setRetro((v) => !v)}>{retro ? 'Revenir en 2026' : 'Voir en 2004'}</button>
        <button className="btn" type="button" onClick={() => setPanel({ type: 'bilan' })}>Bilan</button>
        <form className="jump" onSubmit={submitJump}>
          <label htmlFor="jump">Ticket #</label>
          <input id="jump" inputMode="numeric" autoComplete="off" placeholder="16" value={jump} onChange={(e) => setJump(e.target.value)} />
        </form>
      </nav>

      <footer className="status">
        <span className="clock">{time == null ? "Aujourd'hui" : shortDay(time)}</span>
        <span>{(counts.main || 0) + (counts.pr || 0)} corrigés sur {shown}, dont {counts.main || 0} sur main</span>
        <span className="legend">
          <i style={{ background: PERSON_COLOR.Maxime }} />Maxime
          <i style={{ background: PERSON_COLOR.Simon }} />Simon
          <i style={{ background: PERSON_COLOR['Maël'] }} />Maël
          <span>anneau : sur main · sans anneau : PR ouverte · gris : à faire · taille : gravité</span>
        </span>
        <span className="src">Données du {new Date(data.genere).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}</span>
      </footer>

      <Panel panel={panel} onClose={closePanel} onOpen={openTicket} />
    </>
  );
}
