// Veröffentlichte Pläne der schriftlichen Abiturprüfungen, zum Übernehmen in „Prüfungstermine“.
// Jede Schule legt ihre Termine selbst fest. Die Pläne tragen bewusst keinen Schulnamen; die Auswahl
// zeigt die Termine selbst, damit man den Plan der eigenen Schule erkennt.
// Neuer Plan: Eintrag mit Stand anlegen, Fächer über ihren Namen zuordnen.

import { KIND } from './dates.js';

export const SCHOOLS = [
  {
    id: 'abi27-a',
    name: 'Abitur 2027: D 13.1., E 15.1., M 20.1., Bio 22.1.',
    year: 2027,
    asOf: '2026-12-22',
    period: ['2027-01-12', '2027-02-02'],
    written: [
      { date: '2027-01-13', subjects: ['Deutsch', 'Informatik'] },
      { date: '2027-01-15', subjects: ['Englisch'] },
      { date: '2027-01-18', subjects: ['Erdkunde', 'Geschichte', 'Sozialkunde', 'Sport'] },
      { date: '2027-01-20', subjects: ['Mathematik'] },
      { date: '2027-01-22', subjects: ['Biologie'] },
      { date: '2027-01-25', subjects: ['Französisch'] },
      { date: '2027-01-27', subjects: ['Physik'] },
      { date: '2027-01-29', subjects: ['Chemie'] },
    ],
  },
];

export const schoolById = (id) => SCHOOLS.find((s) => s.id === id) ?? null;

/** Datum der schriftlichen Prüfung eines Fachs, über den Namen; Kombifächer wie „Sozialkunde/Erdkunde“ über ihre Teile. */
export function writtenDate(school, subjectName) {
  const parts = String(subjectName).split('/').map((p) => p.trim().toLowerCase());
  const hit = school.written.find((w) => w.subjects.some((n) => parts.includes(n.toLowerCase())));
  return hit?.date ?? null;
}

/**
 * Was die Übernahme ändern würde, für die schriftlichen Prüfungen (PF 1–3) aus examSlots():
 * add – Termin fehlt noch; same – steht schon so da; differs – anderes Datum eingetragen (bleibt);
 * unknown – Fach steht nicht im Plan der Schule.
 */
export function planSchool(school, slots, dates) {
  const plan = { add: [], same: [], differs: [], unknown: [] };
  for (const slot of slots) {
    if (slot.kind !== KIND.WRITTEN) continue;
    const date = writtenDate(school, slot.name);
    if (!date) { plan.unknown.push(slot); continue; }
    const have = dates[slot.key]?.date;
    if (!have) plan.add.push({ ...slot, date });
    else if (have === date) plan.same.push(slot);
    else plan.differs.push({ ...slot, date, have });
  }
  return plan;
}

/** Trägt die fehlenden Termine ein; vorhandene bleiben unverändert. Gibt die Zahl der neuen Termine zurück. */
export function applySchool(dates, plan) {
  for (const x of plan.add) dates[x.key] = { date: x.date, time: null, note: '' };
  return plan.add.length;
}
