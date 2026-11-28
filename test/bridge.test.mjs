import { test } from 'node:test';
import assert from 'node:assert/strict';
import B from '../src/bridge.mjs';

const HOSTILE = [null, undefined, 7, 'x', {}, [], () => 1, NaN, Symbol('s')];
const rel = (template, pairs) => ({ prompt_templates: [template, 'another {}'], samples: pairs.map(([subject, object]) => ({ subject, object })) });
const R = (over = {}) => ({ 'factual/country_capital_city.json': rel('The capital city of {} is', [['France', 'Paris'], ['Japan', 'Tokyo'], ['Peru', 'Lima']]), 'factual/company_hq.json': rel('{} is headquartered in the city of', [['Acme', 'Paris, France'], ['Initech', 'Austin']]), ...over });

test('the choices are fixed: twelve relations, the parts, the layers, the widths, the answer length', () => {
  assert.equal(B.RELATIONS.length, 12);
  assert.ok(B.RELATIONS.every((r) => r.startsWith('factual/') && r.endsWith('.json')));
  assert.equal(new Set(B.RELATIONS).size, 12);
  assert.deepEqual([B.PARTS, B.LAYER_STEP, B.WIDTHS, B.NEW_TOKENS], [{ fit: 60, tune: 10 }, 2, [32, 64, 128, 256], 6]);
});

test('norm and first: the reading is lower case, punctuation as spaces, the first word of the first line', () => {
  assert.equal(B.norm('  Washington, D.C.!  '), 'washington d c');
  assert.equal(B.norm('São Paulo'), 'são paulo');
  assert.equal(B.first(' \n  Paris, France\nLyon'), 'paris');
  assert.equal(B.first("It's Tokyo"), 'it');
  for (const none of ['', ' ', '\n\n', '?!', ...HOSTILE.filter((h) => h !== 'x')]) assert.equal(B.first(none), '');
  assert.equal(B.first('x'), 'x');
});

test('part: a subject goes to one part, from its name alone, about 60 / 10 / 30 in every 100', () => {
  assert.deepEqual(['France', 'Japan', 'Peru', 'Acme'].map(B.part), ['France', 'Japan', 'Peru', 'Acme'].map(B.part), 'the same every time');
  for (const x of HOSTILE) assert.ok(['fit', 'tune', 'eval'].includes(B.part(x)));
  const counts = { fit: 0, tune: 0, eval: 0 };
  for (let i = 0; i < 10000; i++) counts[B.part(`subject ${i}`)]++;
  assert.ok(counts.fit > 5700 && counts.fit < 6300, JSON.stringify(counts));
  assert.ok(counts.tune > 850 && counts.tune < 1150, JSON.stringify(counts));
  assert.ok(counts.eval > 2700 && counts.eval < 3300, JSON.stringify(counts));
  // the edges: these subjects hash to 59, 60, 69 and 70 out of 100
  assert.deepEqual(['subject 91', 'subject 113', 'subject 66', 'subject 27'].map(B.part), ['fit', 'tune', 'tune', 'eval']);
  // pinned, so the split cannot change without a test saying so (FNV-1a, 32 bits)
  assert.deepEqual(['France', 'Japan', 'Peru', 'Acme', 'Initech', '', 'é'].map(B.part), ['France', 'Japan', 'Peru', 'Acme', 'Initech', '', 'é'].map((s) => {
    let h = 0x811c9dc5; for (const b of Buffer.from(s, 'utf8')) h = Math.imul(h ^ b, 0x01000193) >>> 0; const k = h % 100; return k < 60 ? 'fit' : k < 70 ? 'tune' : 'eval';
  }));
});

test('pool: the facts of the twelve relations, asked with the first template, in a fixed order', () => {
  const p = B.pool(R());
  assert.deepEqual(p.map((f) => [f.id, f.prompt, f.object]), [
    ['factual/company_hq.json#0', 'Acme is headquartered in the city of', 'Paris, France'],
    ['factual/company_hq.json#1', 'Initech is headquartered in the city of', 'Austin'],
    ['factual/country_capital_city.json#0', 'The capital city of France is', 'Paris'],
    ['factual/country_capital_city.json#1', 'The capital city of Japan is', 'Tokyo'],
    ['factual/country_capital_city.json#2', 'The capital city of Peru is', 'Lima'],
  ], 'in the order of RELATIONS, then of the samples');
  assert.ok(p.every((f) => f.part === B.part(f.subject)));
  assert.deepEqual(p.map((f) => f.upto), ['Acme', 'Initech', 'The capital city of France', 'The capital city of Japan', 'The capital city of Peru']);
  assert.ok(p.every((f) => f.prompt.startsWith(f.upto) && f.upto.endsWith(f.subject)));
  assert.equal(B.pool({ 'factual/company_hq.json': rel('The {} of {}', [['A', 'b']]) }).length, 0);
  assert.deepEqual(B.pool({ 'factual/company_hq.json': rel('Of the {} firm', [['The', 'b']]) }).map((f) => [f.prompt, f.upto]), [['Of the The firm', 'Of the The']], 'the end of the subject is where the template puts it, not where its words first appear');
  assert.deepEqual(B.pool({ 'factual/other.json': rel('{} x', [['A', 'b']]) }), [], 'a relation not chosen is not asked');
  // a template with no place, or two places, for the subject is not used; bad samples are passed over
  assert.deepEqual(B.pool(R({ 'factual/company_hq.json': rel('{} and {} again', [['A', 'b']]) })).length, 3);
  assert.deepEqual(B.pool(R({ 'factual/company_hq.json': rel('no place', [['A', 'b']]) })).length, 3);
  const messy = B.pool({ 'factual/star_constellation.json': { prompt_templates: ['{} is in'], samples: [{ subject: ' Vega ', object: ' Lyra ' }, { subject: 'Vega', object: 'Other' }, { subject: '', object: 'x' }, { subject: 'Rigel', object: '?!' }, null, { subject: 7 }, { subject: 'Deneb', object: 'Cygnus' }] } });
  assert.deepEqual(messy.map((f) => [f.id, f.subject, f.object, f.prompt]), [['factual/star_constellation.json#0', 'Vega', 'Lyra', 'Vega is in'], ['factual/star_constellation.json#6', 'Deneb', 'Cygnus', 'Deneb is in']], 'a subject is asked once per relation');
  assert.equal(B.pool({ 'factual/company_hq.json': rel('$& and {} ', [['A$1', 'b']]) })[0].prompt, '$& and A$1 ', 'the subject is put in as it is written');
  for (const x of HOSTILE) assert.deepEqual(B.pool(x), []);
});

test('known: the facts a model answered right when asked plainly, by the first word', () => {
  const p = B.pool(R());
  const said = { 'factual/company_hq.json#0': ' Paris, the city', 'factual/company_hq.json#1': 'Dallas', 'factual/country_capital_city.json#0': 'paris.', 'factual/country_capital_city.json#1': '', nothing: 'Tokyo' };
  assert.deepEqual([...B.known(p, said)], ['factual/company_hq.json#0', 'factual/country_capital_city.json#0']);
  for (const x of HOSTILE) { assert.deepEqual([...B.known(x, said)], []); assert.deepEqual([...B.known(p, x)], []); }
  assert.deepEqual([...B.known([{ id: '', object: 'x' }, { id: 'q', object: '' }, { id: 'r', object: 'Y' }], { '': 'x', q: '', r: 'y' })], ['r']);
});

test('tests: each known fact of the part, with the next known fact of its relation that has another answer and subject', () => {
  const facts = [['r1', 'A', 'x'], ['r1', 'B', 'x'], ['r1', 'C', 'y'], ['r1', 'D', 'z'], ['r2', 'E', 'x'], ['r2', 'F', 'w'], ['r2', 'G', 'q']].map(([relation, subject, object], i) => ({ id: `f${i}`, relation, subject, object, part: 'eval' }));
  const all = new Set(facts.map((f) => f.id));
  assert.deepEqual(B.tests(facts, all, 'eval'), [{ a: 'f0', b: 'f2' }, { a: 'f1', b: 'f2' }, { a: 'f2', b: 'f3' }, { a: 'f3', b: 'f0' }, { a: 'f4', b: 'f5' }, { a: 'f5', b: 'f6' }, { a: 'f6', b: 'f4' }], 'B skips a fact with the same answer; the order goes round the end');
  assert.deepEqual(B.tests(facts, new Set(['f0', 'f1', 'f4']), 'eval'), [], 'a fact with no other answer in its relation has no test');
  assert.deepEqual(B.tests(facts, new Set(['f0', 'f3']), 'eval'), [{ a: 'f0', b: 'f3' }, { a: 'f3', b: 'f0' }], 'only known facts, on both sides');
  assert.deepEqual(B.tests(facts, all, 'fit'), [], 'only the part asked for');
  const same = [{ id: 's0', relation: 'r', subject: 'S', object: 'x', part: 'tune' }, { id: 's1', relation: 'r', subject: 'S', object: 'y', part: 'tune' }];
  assert.deepEqual(B.tests(same, new Set(['s0', 's1']), 'tune'), [], 'never a subject against itself');
  assert.deepEqual(B.tests(facts.map((f) => ({ ...f, object: f.id === 'f2' ? 'X!' : f.object })), all, 'eval')[0], { a: 'f0', b: 'f3' }, 'answers are compared as read: "X!" is the same answer as "x"');
  for (const x of HOSTILE) { assert.deepEqual(B.tests(x, all, 'eval'), []); assert.deepEqual(B.tests(facts, x, 'eval'), []); }
});

test('outcome: the donor\'s answer, the recipient\'s own, or neither', () => {
  const a = { object: 'Paris' }, b = { object: 'Tokyo, Japan' };
  assert.deepEqual(['Paris', ' paris, of course', 'Tokyo', 'TOKYO.', 'Lyon', '', '\n\nParis', 7, null].map((o) => B.outcome(o, a, b)), ['donor', 'donor', 'own', 'own', 'other', 'other', 'donor', 'other', 'other']);
  assert.equal(B.outcome('', { object: '' }, { object: '' }), 'other', 'an empty answer is never a match');
  for (const x of HOSTILE) assert.equal(B.outcome('Paris', x, x), 'other');
});

test('layers: every second layer from 1 to the one before the last', () => {
  assert.deepEqual(B.layers(16), [1, 3, 5, 7, 9, 11, 13, 15]);
  assert.deepEqual(B.layers(24), [1, 3, 5, 7, 9, 11, 13, 15, 17, 19, 21, 23]);
  assert.deepEqual([B.layers(2), B.layers(3)], [[1], [1]]);
  for (const x of [1, 0, -4, 2.5, '16', ...HOSTILE.filter((h) => h !== 7)]) assert.deepEqual(B.layers(x), []);
  assert.deepEqual(B.layers(7), [1, 3, 5]);
});

test('best: the most, and of equals the first in order', () => {
  assert.equal(B.best({ 1: 3, 3: 9, 5: 9, 7: 2 }, [1, 3, 5, 7]), 3);
  assert.equal(B.best({ 64: 0, 32: 0 }, [32, 64]), 32, 'all nought: the first');
  assert.equal(B.best({ a: 1, b: 2.5, c: '4' }, ['a', 'b', 'c']), 'a', 'a count that is not a whole number is not a count');
  assert.equal(B.best({ a: -1 }, ['a']), null);
  for (const x of HOSTILE) { assert.equal(B.best(x, ['a']), null); assert.equal(B.best({ a: 1 }, x), null); }
});

test('tally: a pair\'s raw outputs, read here, into the counts the claims rule on', () => {
  const F = new Map([['A', { object: 'Paris' }], ['B', { object: 'Tokyo' }], ['C', { object: 'Lima' }]]);
  const rows = [
    { a: 'A', b: 'B', cross: 'Paris', shuffled: 'Tokyo', native: 'Paris', kept: 'Tokyo' },
    { a: 'B', b: 'C', cross: 'Lima', shuffled: 'Tokyo', native: 'Tokyo', kept: 'Paris' },
    { a: 'C', b: 'A', cross: 'lima!', shuffled: '', native: 'Lima', kept: 'paris' },
    { a: 'A', b: 'missing', cross: 'Paris' }, null, 7,
  ];
  assert.deepEqual(B.tally(rows, F), { n: 3, cross: 2, shuffled: 1, native: 3, kept: { was: 3, still: 2 } });
  for (const x of HOSTILE) { assert.deepEqual(B.tally(x, F), { n: 0, cross: 0, shuffled: 0, native: 0, kept: { was: 0, still: 0 } }); assert.equal(B.tally(rows, x).n, 0); }
});

test('integrity: held-out subjects used to fit or to tune are counted, and so are weight files that changed', () => {
  const facts = [{ id: 'e1', subject: 'X', part: 'eval' }, { id: 'e2', subject: 'X', part: 'eval' }, { id: 'e3', subject: 'Y', part: 'eval' }, { id: 'f1', subject: 'Z', part: 'fit' }, { id: 't1', subject: 'W', part: 'tune' }];
  const clean = [{ fit: ['f1'], tune: ['t1'] }, { fit: ['f1'], tune: [] }];
  const w = [{ file: 'a', before: 'h1', after: 'h1' }, { file: 'b', before: 'h2', after: 'h2' }];
  assert.deepEqual(B.integrity(facts, clean, w), { evalSubjectsInFit: 0, evalSubjectsInTune: 0, weightFilesChanged: 0 });
  assert.deepEqual(B.integrity(facts, [{ fit: ['e1', 'e2', 'f1'], tune: ['e3', 'missing'] }, { fit: ['e3'] }], [{ file: 'a', before: 'h1', after: 'h9' }, { file: 'b', before: '', after: '' }]), { evalSubjectsInFit: 2, evalSubjectsInTune: 1, weightFilesChanged: 2 }, 'subjects, not facts, are counted; a file with no hash before is counted as changed');
  assert.equal(B.integrity(facts, clean, []).weightFilesChanged, null, 'no weights recorded: not measured, never nought');
  for (const x of HOSTILE) assert.deepEqual(B.integrity(x, x, w), { evalSubjectsInFit: 0, evalSubjectsInTune: 0, weightFilesChanged: 0 });
});
