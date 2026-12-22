import { h, icon } from './dom.js';
import { subscribe, demo, askPersistence, onUndo, undo } from './store.js';
import { showToast, hideToast } from './toast.js';
import { renderSubjects } from './views/subjects.js';
import { renderGrades } from './views/grades.js';
import { renderResults } from './views/results.js';
import { renderMore, inAndroidApp } from './views/more.js';
import { startSync } from './sync/index.js';

const TABS = [
  { id: 'faecher', label: 'Fächer', icon: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01', render: renderSubjects },
  { id: 'noten', label: 'Noten', icon: 'M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4', render: renderGrades },
  { id: 'ergebnis', label: 'Ergebnis', icon: 'M5 20v-8M12 20V5M19 20v-5', render: renderResults },
  { id: 'mehr', label: 'Mehr', icon: 'M4 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M11 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0M18 12a1 1 0 1 0 2 0a1 1 0 1 0-2 0', render: renderMore },
];

const view = document.getElementById('view');
const nav = document.getElementById('tabs');
const banner = document.getElementById('banner');

function currentTab() {
  const id = location.hash.slice(1);
  return TABS.find((t) => t.id === id) ?? TABS[0];
}

function render() {
  const tab = currentTab();
  const y = window.scrollY;
  view.replaceChildren(tab.render());
  window.scrollTo(0, y);
  nav.replaceChildren(...TABS.map((t) => h('a', {
    href: `#${t.id}`, class: t === tab ? 'on' : '', 'aria-current': t === tab ? 'page' : null,
  }, icon(t.icon), h('span', null, t.label))));
  document.title = `${tab.label} · MSS-Rechner`;
}

if (demo) {
  banner.hidden = false;
  banner.replaceChildren(
    h('span', null, 'Beispiel aus der MSS-Broschüre. Änderungen werden nicht gespeichert.'),
    h('a', { href: './' }, 'Zu meinen Daten'),
  );
}

window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

// Rückgängig: nach einer benannten Änderung eine Meldung mit Taste; Strg+Z (⌘Z) geht auch,
// außer in Eingabefeldern, wo es das Getippte zurücknimmt.
let offer = null;
onUndo(({ entry, undone }) => {
  if (undone) {
    offer = null;
    showToast(`Rückgängig gemacht: ${entry.label}`, { duration: 3000 });
  } else if (entry) {
    offer = showToast(entry.label, { action: 'Rückgängig', onAction: undo });
  } else if (offer) {
    hideToast(offer); // verfallen, etwa weil seitdem etwas anderes geändert wurde
    offer = null;
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key?.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
  if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
  if (undo()) e.preventDefault();
});
subscribe(render);
render();
askPersistence();
startSync();

// In der Android-App kommen die Dateien aus der APK; dort braucht es keinen Service Worker.
if ('serviceWorker' in navigator && location.protocol === 'https:' && !inAndroidApp()) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
