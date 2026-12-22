// Rückgängig: merkt sich zu jeder benannten Änderung den Stand davor und danach, nur im Speicher.
// Ohne DOM, getestet. Die Stände sind JSON-Text, damit ein Vergleich billig und genau ist.
//
// Ein Eintrag gilt nur, solange der Zustand noch genau so aussieht wie direkt nach der Änderung.
// Hat sich seitdem etwas anderes geändert (eine getippte Zahl, ein Stand vom Sync, ein anderer Tab),
// verfällt der ganze Verlauf: Ein Zurückspringen würde sonst diese späteren Änderungen still mit
// verwerfen, beim Sync sogar die von anderen Geräten.

export function createHistory({ limit = 10 } = {}) {
  let entries = []; // { label, before, after }; der letzte ist der neueste

  return {
    /** Merkt sich eine Änderung; null, wenn sie nichts geändert hat. */
    record(label, before, after) {
      if (before === after) return null;
      // Passt der Stand davor nicht zum letzten Eintrag, ist dazwischen etwas anderes passiert.
      if (entries.at(-1)?.after !== before) entries = [];
      const entry = { label, before, after };
      entries.push(entry);
      if (entries.length > limit) entries.shift();
      return entry;
    },
    /** Der Eintrag, den man beim Stand now rückgängig machen kann, oder null (dann ist der Verlauf leer). */
    current(now) {
      const top = entries.at(-1);
      if (top && top.after === now) return top;
      entries = [];
      return null;
    },
    /** Nimmt den Eintrag zum Stand now heraus; danach ist der Eintrag davor an der Reihe. */
    take(now) {
      const top = this.current(now);
      if (top) entries.pop();
      return top;
    },
    clear() { entries = []; },
    get size() { return entries.length; },
  };
}
