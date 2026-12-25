// Hand-drawn doodle icons as inline SVG (copied from X; clock, cal, book, play, pause, stop, timer added) (no innerHTML: elements are built with createElementNS).

const NS = 'http://www.w3.org/2000/svg';

export function svg(tag, attrs = {}, children = []) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, String(v));
  for (const c of children) if (c) n.append(c);
  return n;
}

// Two slightly bowed marker strokes — the signature "X".
export const X_STROKES = ['M12 11 C 19 18, 28 29, 37 38', 'M37 10 C 29 18, 20 28, 11 38'];

const P = {
  flame: 'M24 4.5c2.6 7.4 11.5 10.6 11.5 23 0 8.2-5.6 15-11.8 15-6.8 0-11.7-5.4-11.7-13 0-6.8 4.6-9.8 6-15.5 2.4 3.3 3.6 6.1 4.3 8.6 1.9-5.3 2.4-11.1 1.7-18.1z',
  flameInner: 'M24.2 25c1.5 3.6 5.4 5.4 5.4 10.2 0 3.6-2.6 6-5.6 6-3.2 0-5.4-2.4-5.4-5.6 0-3.6 2.8-5.5 3.4-8.4 1 1.3 1.6 2.4 1.8 3.4.6-1.8.6-3.6.4-5.6z',
  star: 'M24 5.5l5.4 11.6 12.6 1.6-9.3 8.7 2.4 12.5L24 33.8l-11.1 6.1 2.4-12.5L6 18.7l12.6-1.6z',
  trophy: 'M15 8h18v9c0 6-4 10.5-9 10.5S15 23 15 17zM15 11H9.5c0 6 2.4 9 6.6 9.6M33 11h5.5c0 6-2.4 9-6.6 9.6M24 27.5v6M17 40.5h14l-1.5-7h-11z',
  heart: 'M24 40S7 30 7 18.5C7 12.6 11.3 9 15.8 9c3.6 0 6.4 2.2 8.2 5 1.8-2.8 4.6-5 8.2-5C36.7 9 41 12.6 41 18.5 41 30 24 40 24 40z',
  bars: 'M9 39V25M19 39V12M29 39V19M39 39V8',
  gear: 'M24 15.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 1 0 0-17zM24 5v5M24 38v5M5 24h5M38 24h5M10.6 10.6l3.5 3.5M33.9 33.9l3.5 3.5M10.6 37.4l3.5-3.5M33.9 14.1l3.5-3.5',
  plus: 'M24 10v28M10 24h28',
  chevL: 'M29 10L15 24l14 14',
  chevR: 'M19 10l14 14-14 14',
  close: 'M13 13l22 22M35 13L13 35',
  squiggle: 'M6 28c4-8 8-8 12 0s8 8 12 0 8-8 12 0',
  link: 'M17 16h14a8 8 0 0 1 0 16H17a8 8 0 0 1 0-16z',
  download: 'M24 8v22M15 21l9 9 9-9M10 38h28',
  upload: 'M24 30V8M15 17l9-9 9 9M10 38h28',
  bell: 'M14 33V22a10 10 0 0 1 20 0v11l3 4H11zM20 40.5a4 4 0 0 0 8 0',
  moon: 'M33 31.5A14 14 0 0 1 19.5 9.5a14 14 0 1 0 13.5 22z',
  clock: 'M24 8a16 16 0 1 0 0.1 0zM24 15v10l7 4',
  cal: 'M9 13h30v26H9zM9 21h30M17 8v9M31 8v9M16 28h4M24 28h4M16 33h4',
  book: 'M24 13c-4-3-10-4-16-3v27c6-1 12 0 16 3 4-3 10-4 16-3V10c-6-1-12 0-16 3zM24 13v27',
  play: 'M17 11l20 13-20 13z',
  pause: 'M18 12v24M30 12v24',
  stop: 'M14 14h20v20H14z',
  timer: 'M24 14a13 13 0 1 0 0.1 0zM24 20v8l4 3M20 6h8',
  check: 'M10 25l9 9 19-20',
  trash: 'M9 14h30M18 14V8h12v6M13 14l2 26h18l2-26M20.5 21v12M27.5 21v12',
  pencil: 'M30 9l9 9-20 20-11 2 2-11zM26 13l9 9',
  expand: 'M28 9h11v11M39 9L27 21M20 39H9V28M9 39l12-12',
  speaker: 'M9 19h7l10-8v26l-10-8H9zM32 18a8 8 0 0 1 0 12M36.5 13a14 14 0 0 1 0 22',
  speakerOff: 'M9 19h7l10-8v26l-10-8H9zM32 19l9 10M41 19l-9 10',
  target: 'M24 8a16 16 0 1 0 .1 0zM24 16a8 8 0 1 0 .1 0zM24 23.5v1',
  sparkle: 'M24 6c1.2 9.4 3.6 12 13 13.5-9.4 1.6-11.8 4.1-13 13.5-1.2-9.4-3.6-11.9-13-13.5 9.4-1.5 11.8-4.1 13-13.5z',
};

export const PATHS = P;

const SNOW = ['M24 5v38', 'M7.5 14.5l33 19', 'M7.5 33.5l33-19',
  'M19 8.5l5 4.5 5-4.5', 'M19 39.5l5-4.5 5 4.5',
  'M6.5 20.5l6.4-1.6-2-6.3', 'M41.5 27.5l-6.4 1.6 2 6.3',
  'M6.5 27.5l6.4 1.6-2 6.3', 'M41.5 20.5l-6.4-1.6 2-6.3'];

/**
 * icon(name, {size, fill, stroke, width, cls})
 * Stroke icons use the ink colour; filled ones get a colour fill plus ink outline.
 */
export function icon(name, o = {}) {
  const size = o.size || 24;
  const stroke = o.stroke || 'currentColor';
  const w = o.width || 3.4;
  const root = svg('svg', {
    viewBox: '0 0 48 48', width: size, height: size, class: `ico ico-${name} ${o.cls || ''}`,
    'aria-hidden': 'true', fill: 'none', stroke, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  });
  if (name === 'x') {
    for (const d of X_STROKES) root.append(svg('path', { d }));
  } else if (name === 'snow') {
    for (const d of SNOW) root.append(svg('path', { d }));
  } else if (name === 'flame') {
    root.append(svg('path', { d: P.flame, fill: o.fill || '#ff8a3d' }));
    root.append(svg('path', { d: P.flameInner, fill: o.fill2 || '#ffd23f', 'stroke-width': w * 0.75 }));
  } else if (name === 'stop') { // a filled rounded square, the same weight as pause's two bars
    root.append(svg('rect', { x: 14, y: 14, width: 20, height: 20, rx: 5, fill: stroke === 'currentColor' ? 'currentColor' : stroke }));
  } else if (name === 'play') {
    root.append(svg('path', { d: P.play, fill: 'currentColor' }));
  } else if (name === 'pause') {
    root.append(svg('rect', { x: 14, y: 12, width: 7, height: 24, rx: 3, fill: 'currentColor', 'stroke-width': w * 0.6 }));
    root.append(svg('rect', { x: 27, y: 12, width: 7, height: 24, rx: 3, fill: 'currentColor', 'stroke-width': w * 0.6 }));
  } else if (name === 'trophy') {
    root.append(svg('path', { d: P.trophy, fill: o.fill || 'none' }));
  } else if (name === 'chain') {
    root.append(svg('path', { d: 'M8 19h11a5 5 0 0 1 0 10H8a5 5 0 0 1 0-10z', transform: 'rotate(-20 13.5 24)' }));
    root.append(svg('path', { d: 'M29 19h11a5 5 0 0 1 0 10H29a5 5 0 0 1 0-10z', transform: 'rotate(-20 34.5 24)' }));
    root.append(svg('path', { d: 'M18 24h12' }));
  } else if (P[name]) {
    root.append(svg('path', { d: P[name], fill: o.fill || 'none' }));
  }
  return root;
}

/** A sticker-style X: thick ink stroke under a coloured stroke. Paths get pathLength=1 for drawing. */
export function stickerX({ size = 64, color = '#ffffff', ink = '#24212d', width = 7 } = {}) {
  const root = svg('svg', { viewBox: '0 0 48 48', width: size, height: size, class: 'sticker-x', 'aria-hidden': 'true', fill: 'none', 'stroke-linecap': 'round' });
  X_STROKES.forEach((d, i) => {
    const g = svg('g', { class: `xs xs-${i}` });
    g.append(svg('path', { d, stroke: ink, 'stroke-width': width + 4.5, pathLength: 1, class: 'xs-ink' }));
    g.append(svg('path', { d, stroke: color, 'stroke-width': width, pathLength: 1, class: 'xs-col' }));
    root.append(g);
  });
  return root;
}

/** The app logo: two-tone sticker X with sparkles. */
export function logo(size = 52) {
  return semLogo(size);
}

/** Semester OS logo: a sticker book with a chain-link spine and a sparkle. */
export function semLogo(size = 52) {
  const root = svg('svg', { viewBox: '0 0 64 64', width: size, height: size, class: 'logo-svg', 'aria-hidden': 'true', fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  root.append(svg('path', { d: 'M32 17c-6-4-14-5-22-4v34c8-1 16 0 22 4 6-4 14-5 22-4V13c-8-1-16 0-22 4z', fill: '#fff2d3', stroke: '#24212d', 'stroke-width': 4 }));
  root.append(svg('path', { d: 'M32 17v34', stroke: '#24212d', 'stroke-width': 4 }));
  root.append(svg('path', { d: 'M15 24c4-1 8-.6 11 1M15 31c4-1 8-.6 11 1', stroke: '#0d9c8b', 'stroke-width': 4 }));
  root.append(svg('path', { d: 'M38 25c4-1.2 7-1 11 0M38 32c4-1.2 7-1 11 0', stroke: '#ff6589', 'stroke-width': 4 }));
  root.append(svg('path', { d: 'M55 4c.6 4.4 1.7 5.6 6 6.3-4.3.7-5.4 1.9-6 6.3-.6-4.4-1.7-5.6-6-6.3 4.3-.7 5.4-1.9 6-6.3z', fill: '#ffd23f', stroke: '#24212d', 'stroke-width': 2, class: 'logo-spark' }));
  return root;
}

export function xLogo(size = 52) {
  const root = svg('svg', { viewBox: '0 0 64 64', width: size, height: size, class: 'logo-svg', 'aria-hidden': 'true', fill: 'none', 'stroke-linecap': 'round' });
  const a = 'M16 15 C 25 24, 37 38, 48 49';
  const b = 'M48 14 C 38 24, 27 37, 15 50';
  root.append(svg('path', { d: a, stroke: '#24212d', 'stroke-width': 15 }));
  root.append(svg('path', { d: b, stroke: '#24212d', 'stroke-width': 15 }));
  root.append(svg('path', { d: a, stroke: '#ff6589', 'stroke-width': 9, class: 'logo-a' }));
  root.append(svg('path', { d: b, stroke: '#0d9c8b', 'stroke-width': 9, class: 'logo-b' }));
  root.append(svg('path', { d: 'M18 19.5 C 21 22, 23 24.5, 25 27', stroke: '#fff', 'stroke-width': 2.6, opacity: 0.85 }));
  root.append(svg('path', { d: 'M55 6c.6 4.4 1.7 5.6 6 6.3-4.3.7-5.4 1.9-6 6.3-.6-4.4-1.7-5.6-6-6.3 4.3-.7 5.4-1.9 6-6.3z', fill: '#ffd23f', stroke: '#24212d', 'stroke-width': 2, 'stroke-linejoin': 'round', class: 'logo-spark' }));
  return root;
}
