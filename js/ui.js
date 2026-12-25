// Small DOM helpers. User text is only ever set with textContent (never innerHTML).

import { icon } from './icons.js';

/** h('div', {class: 'x', onclick: fn, style: {'--c': red}}, 'text', childNode, [more]) */
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') {
      for (const [p, val] of Object.entries(v)) {
        if (p.startsWith('--')) el.style.setProperty(p, val); else el.style[p] = val; // camelCase works via the property
      }
    }
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'selected' || k === 'disabled') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  append(el, kids);
  return el;
}

function append(el, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) append(el, k);
    else if (k instanceof Node) el.append(k);
    else el.append(document.createTextNode(String(k)));
  }
}

/** Renders insight sentence parts: strings and {b: 'bold'}. */
export function parts(list) {
  return list.map((p) => (typeof p === 'string' ? p : h('b', {}, p.b)));
}

export function ico(name, o) { return icon(name, o); }

// ---------- bottom sheets ----------

let openSheet = null;

export function closeSheet() {
  if (!openSheet) return;
  const s = openSheet;
  openSheet = null;
  s.remove();
  document.removeEventListener('keydown', onKey);
}
function onKey(e) { if (e.key === 'Escape') closeSheet(); }

/** Opens a sheet; `build(close)` returns its content nodes. */
export function sheet(title, build, { color } = {}) {
  closeSheet();
  const body = h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title, style: color ? { '--c': color } : null },
    h('div', { class: 'grab' }), h('h3', {}, title));
  const back = h('div', { class: 'sheet-backdrop', onclick: (e) => { if (e.target === back) closeSheet(); } }, body);
  append(body, [build(closeSheet)]);
  document.body.append(back);
  document.addEventListener('keydown', onKey);
  openSheet = back;
  const first = body.querySelector('input, select, textarea');
  if (first && matchMedia('(pointer: fine)').matches) first.focus();
  return body;
}

export function errorBox() {
  const box = h('div', { class: 'error', role: 'alert', hidden: true });
  box.show = (msg) => { box.textContent = msg; box.hidden = false; };
  box.clear = () => { box.hidden = true; };
  return box;
}

export function field(label, control, extra) {
  return h('label', { class: 'form-field' }, label, control, extra || null);
}

export function select(options, value, attrs = {}) {
  return h('select', { class: 'select', ...attrs },
    options.map((o) => h('option', { value: o.value, selected: o.value === value }, o.label)));
}

// ---------- toast ----------

let toastTimer = null;
/** A short message; with `action: {label, run}` it shows a button (e.g. Undo) and stays longer. */
export function toast(text, { action = null, ms } = {}) {
  document.querySelectorAll('.toast').forEach((t) => t.remove());
  const t = h('div', { class: `toast${action ? ' has-action' : ''}`, role: 'status' }, h('span', {}, text));
  if (action) {
    t.append(h('button', { type: 'button', class: 'toast-btn', onclick: () => { t.remove(); action.run(); } }, action.label));
  }
  document.body.append(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), ms || (action ? 6000 : 2600));
}

export function confirmSheet(title, message, okLabel, onOk, { danger = false } = {}) {
  sheet(title, (close) => [
    h('p', {}, message),
    h('div', { class: 'actions' },
      h('button', { class: danger ? 'danger-btn' : 'primary-btn', type: 'button', onclick: async () => { close(); await onOk(); } }, okLabel),
      h('button', { class: 'ghost-btn', type: 'button', onclick: close }, 'Cancel')),
  ]);
}

/** Opens a file picker and resolves with the chosen file's text. */
export function pickFile(accept) {
  return new Promise((resolve) => {
    const input = h('input', { type: 'file', accept, style: { display: 'none' } });
    input.addEventListener('change', async () => {
      const f = input.files && input.files[0];
      input.remove();
      resolve(f ? { name: f.name, text: await f.text() } : null);
    });
    document.body.append(input);
    input.click();
  });
}

/** Saves a file: a string as it is (CSV), anything else as JSON. */
export function download(name, data) {
  const blob = typeof data === 'string' ? new Blob([data], { type: 'text/csv' })
    : new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
