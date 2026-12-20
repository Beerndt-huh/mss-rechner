import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { normalize, demoState, toCoreProfile, examNumbers, emptyState, makeSubject, setupProblems, detailEstimate } from '../src/app/state.js';
import { evaluate, checklist } from '../src/app/evaluate.js';
import { parsePoints } from '../src/app/dom.js';
import { AREA } from '../src/core/rules.js';

test('Beispieldaten ergeben Block I = 365 wie in der Broschüre', () => {
  const r = evaluate(demoState());
  assert.equal(r.ready, true);
  assert.equal(r.blockOne.result, 365);
  assert.equal(r.estimated.size, 0);
});

test('Speichern und Laden erhält alles', () => {
  const s = demoState();
  s.settings.onlyCounted = true;
  s.exams[s.subjects[0].id] = { written: 9, oral: null };
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(s))), s);
});

test('kaputte Daten werden verworfen statt abzustürzen', () => {
  assert.deepEqual(normalize(null), emptyState());
  assert.deepEqual(normalize('quatsch'), emptyState());
  const s = normalize({ subjects: [
    { name: 'X', area: 'gibtsnicht' },
    { id: 'a', name: 'Mathe', area: AREA.MATH, points: [16, -1, 7.5, 9], taken: [true, false] },
  ], facharbeit: { subjectId: 'fehlt', points: 9 } });
  assert.equal(s.subjects.length, 1);
  assert.deepEqual(s.subjects[0].points, [null, null, null, 9]);
  assert.deepEqual(s.subjects[0].taken, [true, false, true, true]);
  assert.equal(s.facharbeit, null);
});

test('Leistungsfächer bekommen Prüfungsnummern 1–3 in ihrer Reihenfolge', () => {
  const s = demoState();
  const nos = examNumbers(s);
  assert.deepEqual(s.subjects.slice(0, 4).map((x) => nos.get(x.id)), [1, 2, 3, 4]);
});

test('fehlende Punkte werden mit dem Fachschnitt geschätzt', () => {
  const s = demoState();
  const mathe = s.subjects.find((x) => x.name === 'Mathematik');
  mathe.points = [8, 11, 7, null];
  const { profile, estimated } = toCoreProfile(s);
  assert.equal(profile.subjects.find((x) => x.id === mathe.id).courses[3], 9); // (8+11+7)/3 = 8,67
  assert.deepEqual([...estimated], [`${mathe.id}:3`]);
});

test('Fach ganz ohne Punkte: Schätzung mit dem Schnitt aller Kurse', () => {
  const s = demoState();
  const sport = s.subjects.find((x) => x.name === 'Sport');
  sport.points = [null, null, null, null];
  const { profile } = toCoreProfile(s);
  const guess = profile.subjects.find((x) => x.id === sport.id).courses[0];
  assert.ok(guess >= 7 && guess <= 9);
});

test('nicht belegte Halbjahre bleiben leer', () => {
  const s = demoState();
  s.subjects[8].taken = [false, true, true, false];
  const { profile } = toCoreProfile(s);
  assert.deepEqual(profile.subjects[8].courses, [null, 7, 6, null]);
});

test('Checkliste und Einrichtungsfehler', () => {
  const s = emptyState();
  assert.equal(evaluate(s).ready, false);
  s.subjects.push(makeSubject({ name: 'Deutsch', area: AREA.GERMAN, level: 'LF' }));
  assert.equal(checklist(s).find((c) => c.text === 'Deutsch').done, true);
  assert.match(setupProblems(s)[0], /3 Leistungsfächer/);
  const d = demoState();
  d.subjects[5].exam = 4;
  assert.match(setupProblems(d).join(), /4\. Prüfungsfach ist mehrfach/);
});

test('„nur eingebrachte“ Halbjahresschnitte', () => {
  const s = demoState();
  s.settings.onlyCounted = true;
  const r = evaluate(s);
  assert.equal(r.onlyCounted, true);
  assert.equal(r.semesters[0].courses, 8);
});

test('Punkte-Eingabe', () => {
  assert.equal(parsePoints(''), null);
  assert.equal(parsePoints(' 7 '), 7);
  assert.equal(parsePoints('15'), 15);
  assert.equal(parsePoints('16'), undefined);
  assert.equal(parsePoints('1,5'), undefined);
  assert.equal(parsePoints('-1'), undefined);
});

test('Service Worker kennt jede Datei der App', () => {
  const root = new URL('..', import.meta.url).pathname;
  const sw = readFileSync(join(root, 'sw.js'), 'utf8');
  const walk = (dir) => readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
  const files = [...walk(join(root, 'src')), ...walk(join(root, 'icons')).filter((f) => !f.endsWith('maskable.svg'))];
  for (const f of files) assert.ok(sw.includes(`'./${relative(root, f)}'`), `fehlt in sw.js: ${relative(root, f)}`);
});

test('Beispiel: Block II = 153, gesamt 518, Note 2,7, keine Prognose', () => {
  const r = evaluate(demoState());
  assert.equal(r.blockTwo.result, 153);
  assert.equal(r.abi.total, 518);
  assert.equal(r.abi.grade, '2,7');
  assert.equal(r.abi.rangeFrom, 517);
  assert.equal(r.abi.rangeTo, 534);
  assert.equal(r.abi.pointsToNextGrade, 17);
  assert.equal(r.prognosis, false);
  assert.ok(r.checks.every((c) => c.ok === true));
});

test('fehlende Prüfungen werden mit dem Kursschnitt geschätzt', () => {
  const s = demoState();
  s.exams = {};
  const r = evaluate(s);
  assert.equal(r.prognosis, true);
  const englisch = r.exams.rows.find((x) => x.no === 1);
  assert.equal(englisch.written, 9); // (8+6+10+10)/4 = 8,5 -> 9
  assert.equal(englisch.oral, null, 'freiwillige mündliche Prüfung wird nicht geschätzt');
  const bio = r.exams.rows.find((x) => x.no === 4);
  assert.equal(bio.oral, 8); // (5+8+6+11)/4 = 7,5 -> 8
  assert.ok(r.abi.total > 0);
});

test('5. Prüfungsfach: alles vierfach', () => {
  const s = demoState();
  const sk = s.subjects.find((x) => x.name === 'Sozialkunde/Erdkunde');
  sk.exam = 5;
  s.exams[sk.id] = { written: null, oral: 10 };
  const r = evaluate(s);
  assert.equal(r.blockTwo.factor, 4);
  assert.equal(r.blockTwo.rows.length, 5);
});

test('Besondere Lernleistung als 5. Fach', () => {
  const s = demoState();
  s.bll = { subjectId: s.subjects[4].id, points: 12 };
  const r = evaluate(s);
  assert.equal(r.blockTwo.factor, 4);
  assert.equal(r.blockTwo.rows.at(-1).value, 48);
});

test('ohne 4. Prüfungsfach kein Abischnitt, aber Block I', () => {
  const s = demoState();
  s.subjects.find((x) => x.name === 'Biologie').exam = null;
  const r = evaluate(s);
  assert.equal(r.abi, null);
  assert.equal(r.exams.missingFourth, true);
  assert.equal(r.blockOne.result, 365);
});

test('nicht bestanden, wenn Block II zu wenige Fächer mit 5 Punkten hat', () => {
  const s = demoState();
  for (const id of Object.keys(s.exams)) s.exams[id] = { written: s.exams[id].written === null ? null : 2, oral: s.exams[id].written === null ? 2 : null };
  const r = evaluate(s);
  assert.ok(r.checks.some((c) => c.ok === false));
});

test('Einzelnoten: Schätzung geht vor Fachschnitt, Zeugnispunkte gehen vor beides', () => {
  const s = demoState();
  const mathe = s.subjects.find((x) => x.name === 'Mathematik');
  mathe.points[3] = null;
  mathe.details[3] = { exams: [14], others: [11, 12] }; // GF 1:2 -> (14 + 2 * 11,5) / 3 = 12,33 -> 12
  let { profile, estimated, fromDetails } = toCoreProfile(s);
  assert.equal(profile.subjects.find((x) => x.id === mathe.id).courses[3], 12);
  assert.ok(estimated.has(`${mathe.id}:3`) && fromDetails.has(`${mathe.id}:3`));
  mathe.points[3] = 5;
  ({ profile, estimated } = toCoreProfile(s));
  assert.equal(profile.subjects.find((x) => x.id === mathe.id).courses[3], 5);
  assert.equal(estimated.size, 0);
});

test('Einzelnoten fließen in den Fachschnitt für andere fehlende Halbjahre ein', () => {
  const s = demoState();
  const sport = s.subjects.find((x) => x.name === 'Sport');
  sport.points = [null, null, null, null];
  sport.details[0] = { exams: [], others: [15] };
  const { profile } = toCoreProfile(s);
  assert.deepEqual(profile.subjects.find((x) => x.id === sport.id).courses, [15, 15, 15, 15]);
});

test('Einzelnoten werden gespeichert und geprüft geladen', () => {
  const s = demoState();
  s.subjects[0].details[2] = { exams: [9, 10], others: [12], kinds: ['hue'] };
  assert.deepEqual(normalize(JSON.parse(JSON.stringify(s))).subjects[0].details[2], { exams: [9, 10], others: [12], kinds: ['hue'], examW: [1, 1], otherW: [1] });
  const raw = JSON.parse(JSON.stringify(s));
  raw.subjects[0].details = [{ exams: [3, 99, 'x'], others: null }];
  const empty = { exams: [], others: [], kinds: [], examW: [], otherW: [] };
  assert.deepEqual(normalize(raw).subjects[0].details, [{ ...empty, exams: [3], examW: [1] }, empty, empty, empty]);
  delete raw.subjects[1].details;
  assert.equal(normalize(raw).subjects[1].details.length, 4, 'ältere Daten ohne Einzelnoten');
});

test('Zielrechner: offene Prüfungen, gleichmäßiger Punktwert', async () => {
  const { targetNeeds } = await import('../src/app/target.js');
  const s = demoState();
  s.exams = {};
  const r = evaluate(s);
  // Block I = 365. Für 2,0 (643) braucht es 278 in Block II: 4 Fächer x 5 -> 14 Punkte (280) reichen, 13 (260) nicht
  const t = targetNeeds(r, 20);
  assert.equal(t.needTotal, 643);
  assert.equal(t.needTwo, 278);
  assert.equal(t.open, 4);
  assert.equal(t.points, 14);
  // 4,0 braucht in Block II nur die Bestehensregeln: 2 Fächer mit 5 Punkten und 100 Punkte -> 5
  assert.equal(targetNeeds(r, 40).points, 5);
  assert.equal(targetNeeds(r, 10).points, null, '1,0 ist mit Block I = 365 nicht mehr erreichbar');
});

test('Zielrechner: alle Prüfungen eingetragen', async () => {
  const { targetNeeds } = await import('../src/app/target.js');
  const r = evaluate(demoState()); // 518 -> 2,7
  assert.equal(targetNeeds(r, 27).reached, true);
  assert.equal(targetNeeds(r, 26).reached, false);
});

test('Wunschnote wird gespeichert und geprüft geladen', () => {
  const s = demoState();
  s.settings.target = 23;
  assert.equal(normalize(JSON.parse(JSON.stringify(s))).settings.target, 23);
  assert.equal(normalize({ settings: { target: 99 } }).settings.target, null);
});

test('Sicherung: speichern und wieder laden', async () => {
  const { makeBackup, readBackup, backupFileName } = await import('../src/app/backup.js');
  const s = demoState();
  s.settings.target = 20;
  assert.deepEqual(readBackup(makeBackup(s)), s);
  assert.equal(backupFileName(new Date('2027-01-05T10:00:00Z')), 'mss-rechner-2027-01-05.json');
  assert.deepEqual(readBackup(JSON.stringify(s)), s, 'auch der nackte Zustand');
  assert.throws(() => readBackup('kein json'), /keine Sicherung/);
  assert.throws(() => readBackup('{"foo": 1}'), /keine Sicherung/);
  assert.throws(() => readBackup('{"subjects": [{"name": 1}]}'), /keine lesbaren/);
});

test('Teile der anderen Leistungen: ältere Daten, kaputte Teile, eigene Teile', () => {
  const s = demoState();
  const x = JSON.parse(JSON.stringify(s.subjects[0]));
  delete x.otherParts; delete x.otherWeights;
  x.details[0] = { exams: [], others: [8, 99, 9] }; // ältere Version ohne Teile
  let [n] = normalize({ subjects: [x] }).subjects;
  assert.deepEqual(n.details[0], { exams: [], others: [8, 9], kinds: ['misc', 'misc'], examW: [], otherW: [1, 1] });
  assert.deepEqual([n.otherParts, n.otherWeights], [[], {}]);
  x.otherParts = [{ id: 'p1', name: '  Praxis ' }, { id: 'oral', name: 'doppelt' }, { id: 'p2', name: '' }, { id: 'p1', name: 'noch mal' }];
  x.otherWeights = { oral: 50, p1: 25, hue: 101, nix: 10, test: 0 };
  x.details[0] = { exams: [], others: [8, 9, 10], kinds: ['p1', 'gibtsnicht', 'oral'] };
  [n] = normalize({ subjects: [x] }).subjects;
  assert.deepEqual(n.otherParts, [{ id: 'p1', name: 'Praxis' }]);
  assert.deepEqual(n.otherWeights, { oral: 50, p1: 25, test: 0 });
  assert.deepEqual(n.details[0].kinds, ['p1', 'misc', 'oral']);
});

test('Teile mit Gewichten ändern die Schätzung', () => {
  const s = demoState();
  const m = s.subjects.find((x) => x.name === 'Mathematik'); // Grundfach: Kursarbeiten : andere = 1 : 2
  m.details[3] = { exams: [], others: [15, 15, 15, 6], kinds: ['hue', 'hue', 'hue', 'oral'] };
  let e = detailEstimate(m, 3);
  assert.equal(e.value, 12.75, 'ohne Gewichte zählt jede Note gleich');
  assert.equal(e.others.weighted, false);
  m.otherWeights = { oral: 75, hue: 25 };
  e = detailEstimate(m, 3);
  assert.equal(e.value, 0.75 * 6 + 0.25 * 15);
  assert.equal(e.points, 8);
  assert.equal(e.others.weighted, true);
  m.details[3].exams = [9];
  assert.equal(detailEstimate(m, 3).value, (9 + 2 * 8.25) / 3);
  // Teil ohne Gewicht: lieber jede Note gleich als falsch gewichtet, und Hinweis
  m.details[3].others.push(3); m.details[3].kinds.push('talk');
  e = detailEstimate(m, 3);
  assert.equal(e.others.weighted, false);
  assert.deepEqual(e.others.missing, ['talk']);
  // Gewicht 0: zählt nicht; Teile ohne Noten fallen heraus, der Rest im Verhältnis
  m.otherWeights = { oral: 60, hue: 20, talk: 0, test: 20 };
  m.details[3].exams = [];
  assert.equal(detailEstimate(m, 3).value, (60 * 6 + 20 * 15) / 80);
});

test('Gewicht je Einzelnote: wie in Notan, mit Teilen, alte Daten, Grenzen', () => {
  const s = demoState();
  const musik = s.subjects.find((x) => x.name === 'Musik'); // Grundfach 1 : 2
  // Zahlen aus einer Notan-Übersicht: 15 | 14 / 10 (0,5x) / 10 / 12 -> Notan zeigt 12,81
  musik.details[2] = { exams: [15], examW: [1], others: [14, 10, 10, 12], otherW: [1, 0.5, 1, 1], kinds: ['misc', 'misc', 'misc', 'misc'] };
  assert.equal(detailEstimate(musik, 2).value.toFixed(2), '12.81');
  musik.details[2].examW = [2];
  musik.details[2].exams = [15, 9]; // (2·15 + 9) / 3 = 13
  musik.details[2].examW = [2, 1];
  assert.equal(detailEstimate(musik, 2).value, (13 + 2 * (41 / 3.5)) / 3);
  // Gewicht innerhalb eines Teils, Teile nach Gewicht
  musik.otherWeights = { oral: 50, hue: 50 };
  musik.details[2] = { exams: [], examW: [], others: [12, 6, 15], otherW: [1, 2, 1], kinds: ['oral', 'oral', 'hue'] };
  assert.equal(detailEstimate(musik, 2).value, 0.5 * (24 / 3) + 0.5 * 15);
  assert.equal(detailEstimate(musik, 2).others.groups.get('oral').mean, 8);
  // Laden: fehlende oder kaputte Gewichte werden 1, Grenzen 0,1 bis 10
  const raw = JSON.parse(JSON.stringify(s));
  raw.subjects[0].details[0] = { exams: [9, 'x', 10], examW: [0.5, 3, 'y'], others: [8], otherW: [20] };
  const [n] = normalize(raw).subjects;
  assert.deepEqual([n.details[0].examW, n.details[0].otherW], [[0.5, 1], [1]]);
});
