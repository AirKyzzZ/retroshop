import deck from '../oral/deck.json';
import '../oral/deck.css';
import './diapo.css';
import compareHtml from './diapos/avant-apres.html?raw';

const GRAPH = 'graphe';
const COMPARE = 'avant-apres';
const INSERT_AFTER = { cover: COMPARE, projet: GRAPH };
const SWEEP_MS = 2600;
const WIDTH = 1920;
const HEIGHT = 1080;

const files = import.meta.glob('../oral/slides/*.html', { query: '?raw', import: 'default', eager: true });
const images = import.meta.glob('./diapos/*.webp', { query: '?url', import: 'default', eager: true });
const slides = deck.order.flatMap((id) => (INSERT_AFTER[id] ? [id, INSERT_AFTER[id]] : [id]));

const stage = document.getElementById('stage');
const count = document.getElementById('count');
const prev = document.getElementById('prev');
const next = document.getElementById('next');
const notes = document.getElementById('notes');
let current = -1;
let sweep = 0;

function slideHtml(id) {
  const html = files[`../oral/slides/${id}.html`];
  if (!html) throw new Error(`Diapo introuvable : ${id}`);
  return html;
}

function showCompare() {
  stage.innerHTML = compareHtml.replace(/src="([^"]+)"/g, (_, name) => `src="${images[`./diapos/${name}`]}"`);
  const zone = stage.querySelector('.compare');
  const range = stage.querySelector('.wipe');
  const set = (value) => {
    range.value = value;
    zone.style.setProperty('--wipe', `${value}%`);
  };
  range.addEventListener('input', () => {
    cancelAnimationFrame(sweep);
    set(range.value);
  });
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    set(50);
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const k = Math.min(Math.max((now - start - 900) / SWEEP_MS, 0), 1);
    set(100 - 50 * (1 - (1 - k) ** 3));
    if (k < 1) sweep = requestAnimationFrame(step);
  };
  set(100);
  sweep = requestAnimationFrame(step);
}

function showGraph() {
  const frame = document.createElement('iframe');
  frame.src = './index.html';
  frame.title = 'Graphe 3D des tickets';
  frame.addEventListener('load', () => {
    frame.contentWindow.addEventListener('keydown', onKey);
    frame.contentWindow.focus();
  });
  stage.replaceChildren(frame);
}

function show(index) {
  const target = Math.min(Math.max(index, 0), slides.length - 1);
  if (target === current) return;
  current = target;
  cancelAnimationFrame(sweep);
  const id = slides[current];
  document.body.classList.toggle('on-graph', id === GRAPH);
  if (id === GRAPH) showGraph();
  else if (id === COMPARE) showCompare();
  else stage.innerHTML = slideHtml(id);
  if (id !== GRAPH) window.focus();
  count.textContent = `${current + 1} / ${slides.length}`;
  prev.disabled = current === 0;
  next.disabled = current === slides.length - 1;
  window.history.replaceState(null, '', `#${id}`);
}

function toggleNotes() {
  notes.setAttribute('aria-pressed', document.body.classList.toggle('notes'));
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen();
}

const KEYS = {
  ArrowRight: () => show(current + 1),
  PageDown: () => show(current + 1),
  ArrowLeft: () => show(current - 1),
  PageUp: () => show(current - 1),
  Home: () => show(0),
  End: () => show(slides.length - 1),
  n: toggleNotes,
  f: toggleFullscreen,
};

function onKey(event) {
  if (event.target.matches?.('input:not([type="range"])') || event.metaKey || event.ctrlKey || event.altKey) return;
  const action = KEYS[event.key.length === 1 ? event.key.toLowerCase() : event.key];
  if (!action) return;
  event.preventDefault();
  action();
}

function fit() {
  const scale = Math.min(window.innerWidth / WIDTH, window.innerHeight / HEIGHT);
  document.documentElement.style.setProperty('--scale', scale);
}

function fromHash() {
  show(Math.max(slides.indexOf(window.location.hash.slice(1)), 0));
}

for (const face of Object.values(deck.faces)) {
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = face.href;
  document.head.append(link);
}

prev.addEventListener('click', () => show(current - 1));
next.addEventListener('click', () => show(current + 1));
notes.addEventListener('click', toggleNotes);
document.getElementById('full').addEventListener('click', toggleFullscreen);
window.addEventListener('keydown', onKey);
window.addEventListener('hashchange', fromHash);
window.addEventListener('resize', fit);
fit();
fromHash();
