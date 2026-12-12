import { createRainScene } from '../js/scene-rain.js';

const grid = document.getElementById('grid');
const q = new URLSearchParams(location.search);
const progress = q.has('p') ? Number(q.get('p')) : 0.6;
const still = q.has('still');
const ALL = [['Day 12:30', 12, 30], ['Dusk 17:40', 17, 40], ['Night 22:40', 22, 40]];
const only = q.get('only');
if (only) grid.classList.add('one');
for (const [label, h, m] of ALL.filter((a) => !only || a[0].toLowerCase().startsWith(only))) {
  const sc = createRainScene();
  const d = new Date(2026, 11, 12, h, m);
  sc.update({ now: d.getTime(), progress, color: '#ff6589', colors: ['#ff6589', '#0d9c8b'] });
  sc.root.classList.toggle('still', still);
  const wrap = document.createElement('div');
  wrap.className = 'scene-wrap';
  wrap.append(sc.root);
  const fig = document.createElement('figure');
  const cap = document.createElement('figcaption');
  cap.textContent = label;
  fig.append(wrap, cap);
  grid.append(fig);
}
