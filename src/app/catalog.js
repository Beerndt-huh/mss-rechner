// Fächer der Mainzer Studienstufe (MSS-Broschüre, „Welche Fächer gibt es?“).
// gfOnly: nur als Grundfach möglich.

import { AREA } from '../core/rules.js';

const f = (name, area, gfOnly = false) => ({ name, area, gfOnly });

export const CATALOG = [
  { group: 'Sprachen', items: [
    f('Deutsch', AREA.GERMAN),
    f('Englisch', AREA.LANGUAGE), f('Französisch', AREA.LANGUAGE), f('Latein', AREA.LANGUAGE),
    f('Spanisch', AREA.LANGUAGE), f('Italienisch', AREA.LANGUAGE), f('Russisch', AREA.LANGUAGE),
    f('Griechisch', AREA.LANGUAGE), f('Japanisch', AREA.LANGUAGE, true),
  ] },
  { group: 'Kunst und Musik', items: [
    f('Bildende Kunst', AREA.ARTS), f('Musik', AREA.ARTS), f('Darstellendes Spiel', AREA.ARTS, true),
  ] },
  { group: 'Gesellschaftswissenschaften', items: [
    f('Geschichte', AREA.SOCIAL), f('Erdkunde', AREA.SOCIAL), f('Sozialkunde', AREA.SOCIAL),
    f('Geschichte/Erdkunde', AREA.SOCIAL, true), f('Sozialkunde/Erdkunde', AREA.SOCIAL, true),
    f('Sozialkunde/Geschichte', AREA.SOCIAL, true),
  ] },
  { group: 'Mathematik und Naturwissenschaften', items: [
    f('Mathematik', AREA.MATH), f('Biologie', AREA.SCIENCE), f('Chemie', AREA.SCIENCE),
    f('Physik', AREA.SCIENCE), f('Naturwissenschaften', AREA.SCIENCE), f('Informatik', AREA.CS),
  ] },
  { group: 'Weitere', items: [
    f('Ev. Religion', AREA.RELIGION), f('Kath. Religion', AREA.RELIGION), f('Ethik', AREA.RELIGION, true),
    f('Jüdische Religion', AREA.RELIGION, true), f('Mennonitische Religion', AREA.RELIGION, true),
    f('Philosophie', AREA.OTHER), f('Sport', AREA.SPORT),
  ] },
];

export const AREA_LABEL = {
  [AREA.GERMAN]: 'Deutsch',
  [AREA.LANGUAGE]: 'Fremdsprache',
  [AREA.MATH]: 'Mathematik',
  [AREA.SCIENCE]: 'Naturwissenschaft',
  [AREA.SOCIAL]: 'Gesellschaftswissenschaft',
  [AREA.RELIGION]: 'Religion/Ethik',
  [AREA.ARTS]: 'Kunst/Musik',
  [AREA.SPORT]: 'Sport',
  [AREA.CS]: 'Informatik',
  [AREA.OTHER]: 'Sonstiges',
};

export function findInCatalog(name) {
  for (const g of CATALOG) for (const item of g.items) if (item.name === name) return item;
  return null;
}
