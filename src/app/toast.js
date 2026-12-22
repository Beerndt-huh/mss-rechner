// Kurze Meldung unten über der Tab-Leiste, wahlweise mit einer Taste („Rückgängig“).
// Immer nur eine; eine neue ersetzt die alte. Bleibt stehen, solange Zeiger oder Fokus darauf liegen.

import { h } from './dom.js';

let shown = null; // { id, el, timer, left, since }
let counter = 0;

function region() {
  let el = document.getElementById('toast');
  if (!el) {
    el = h('div', { id: 'toast', class: 'toast-region', role: 'status', 'aria-live': 'polite' });
    document.body.append(el);
  }
  return el;
}

/**
 * Zeigt text für duration ms. Mit action und onAction gibt es eine Taste daneben.
 * Gibt eine Kennung zurück, mit der hideToast(id) genau diese Meldung schließt.
 */
export function showToast(text, { action = null, onAction = null, duration = 7000 } = {}) {
  hideToast();
  const id = ++counter;
  const el = h('div', { class: 'toast' },
    h('span', { class: 'toast-text' }, text),
    action ? h('button', {
      type: 'button', class: 'toast-action',
      onClick: () => { hideToast(id); onAction?.(); },
    }, action) : null);
  shown = { id, el, timer: null, left: duration, since: 0 };
  const pause = () => {
    if (shown?.id !== id || !shown.timer) return;
    clearTimeout(shown.timer);
    shown.timer = null;
    shown.left = Math.max(2000, shown.left - (Date.now() - shown.since));
  };
  const resume = () => {
    if (shown?.id !== id || shown.timer || el.matches(':hover') || el.contains(document.activeElement)) return;
    shown.since = Date.now();
    shown.timer = setTimeout(() => hideToast(id), shown.left);
  };
  el.addEventListener('pointerenter', pause);
  el.addEventListener('focusin', pause);
  el.addEventListener('pointerleave', resume);
  el.addEventListener('focusout', () => setTimeout(resume));
  el.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideToast(id); });
  region().replaceChildren(el);
  resume();
  return id;
}

/** Schließt die Meldung id (ohne id: jede). */
export function hideToast(id) {
  if (!shown || (id !== undefined && shown.id !== id)) return;
  clearTimeout(shown.timer);
  shown.el.remove();
  shown = null;
}
