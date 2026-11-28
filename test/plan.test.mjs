import { test } from 'node:test';
import assert from 'node:assert/strict';
import P from '../src/plan.mjs';
import B from '../src/bridge.mjs';

const HOSTILE = [null, undefined, 7, 'x', {}, [], () => 1, NaN];
// five facts of one relation in each part; subjects and answers all differ
const fact = (part, i) => ({ id: `${part}${i}`, relation: 'r', subject: `${part} subject ${i}`, object: `answer${part}${i}`, prompt: `about ${part} subject ${i} is`, upto: `about ${part} subject ${i}`, part });
const FACTS = ['fit', 'tune', 'eval'].flatMap((p) => [0, 1, 2].map((i) => fact(p, i)));
const ALL = new Set(FACTS.map((f) => f.id));
const BYID = new Map(FACTS.map((f) => [f.id, f]));
const PAIR = { donor: 'd', recipient: 'r', family: 'independent' };
const LAYERS = { d: 5, r: 9 };

test('layerJob: the model\'s own key for A in place of its key for B, at every layer tried, on the tune part only', () => {
  const j = P.layerJob('m', FACTS, ALL, 6);
  assert.deepEqual(B.layers(6), [1, 3, 5]);
  assert.equal(j.runs.length, 3 * 3);
  assert.deepEqual(j.runs[0], { tag: '1|tune0|tune1', prompt: 'about tune subject 1 is', upto: 'about tune subject 1', layer: 1, key: { of: 'm', id: 'tune0', layer: 1, map: null } });
  assert.ok(j.runs.every((r) => r.key.layer === r.layer && r.key.of === 'm' && r.key.map === null));
  assert.deepEqual(j.used, { fit: [], tune: ['tune0', 'tune1', 'tune2'] });
  assert.deepEqual(P.layerJob('m', FACTS, new Set(), 6), { runs: [], used: { fit: [], tune: [] } });
});

test('chooseLayer: the layer where A\'s answer comes most often; of equals the lower; a missing answer counts as none', () => {
  const runs = P.layerJob('m', FACTS, ALL, 6).runs, ans = {};
  for (const r of runs) ans[r.tag] = r.layer === 3 ? BYID.get(r.key.id).object : 'nothing';
  assert.deepEqual(P.chooseLayer(ans, runs, BYID, 6), { layer: 3, counts: { 1: 0, 3: 3, 5: 0 } });
  delete ans['3|tune0|tune1']; ans['5|tune0|tune1'] = 'answertune0'; ans['5|tune2|tune0'] = 'answertune2';
  assert.deepEqual(P.chooseLayer(ans, runs, BYID, 6), { layer: 3, counts: { 1: 0, 3: 2, 5: 2 } }, 'of equals, the lower layer');
  assert.deepEqual(P.chooseLayer({}, runs, BYID, 6).layer, 1, 'nothing works anywhere: the first layer, and its count says nought');
  assert.deepEqual(P.chooseLayer(ans, [{ tag: '3|nope|tune1' }, { tag: 7 }, null], BYID, 6), { layer: 1, counts: {} });
  for (const x of HOSTILE) assert.equal(P.chooseLayer(x, runs, BYID, 6).layer, 1);
  assert.equal(P.chooseLayer(ans, runs, BYID, 1).layer, null, 'a model with no layer to try');
});

test('fitPairs and scrambled: the fit part\'s facts, each paired with itself; then each with another fact', () => {
  assert.deepEqual(P.fitPairs(FACTS, ALL), [['fit0', 'fit0'], ['fit1', 'fit1'], ['fit2', 'fit2']]);
  assert.deepEqual(P.fitPairs(FACTS, new Set(['fit1', 'eval0'])), [['fit1', 'fit1']], 'only facts both models know, and only from the fit part');
  assert.deepEqual(P.scrambled([['a', 'a'], ['b', 'b'], ['c', 'c'], ['d', 'd']]), [['a', 'c'], ['b', 'd'], ['c', 'a'], ['d', 'b']]);
  assert.deepEqual(P.scrambled([['a', 'a'], ['b', 'b'], ['c', 'c']]), [['a', 'b'], ['b', 'c'], ['c', 'a']], 'no fact is ever paired with itself');
  assert.deepEqual([P.scrambled([['a', 'a']]), P.scrambled([])], [[], []], 'one pair cannot be scrambled');
  assert.deepEqual(P.scrambled([['a', 'a'], ['b', 'b']]), [['a', 'b'], ['b', 'a']], 'two pairs swap');
  for (let n = 2; n < 40; n++) { const s = P.scrambled(Array.from({ length: n }, (_, i) => [`f${i}`, `f${i}`])); assert.ok(s.every(([d, r]) => d !== r), `n = ${n}`); assert.deepEqual(s.map(([, r]) => r).sort(), s.map(([d]) => d).sort()); }
  for (const x of HOSTILE) { assert.deepEqual(P.fitPairs(x, ALL), []); assert.deepEqual(P.fitPairs(FACTS, x), []); }
});

test('widthJob: one map a width, fitted on the fit part; the crossing on the tune part at each width', () => {
  const j = P.widthJob(PAIR, FACTS, ALL, LAYERS);
  assert.deepEqual(j.maps.map((m) => [m.name, m.width, m.from, m.to, m.fromLayer, m.toLayer, m.pairs.length]), B.WIDTHS.map((w) => [`w${w}`, w, 'd', 'r', 5, 9, 3]));
  assert.equal(j.runs.length, B.WIDTHS.length * 3);
  assert.deepEqual(j.runs[0], { tag: '32|tune0|tune1', prompt: 'about tune subject 1 is', upto: 'about tune subject 1', layer: 9, key: { of: 'd', id: 'tune0', layer: 5, map: 'w32' } });
  assert.deepEqual(j.used, { fit: ['fit0', 'fit1', 'fit2'], tune: ['tune0', 'tune1', 'tune2'] });
  assert.ok(j.runs.every((r) => BYID.get(r.key.id).part === 'tune' && BYID.get(r.tag.split('|')[2]).part === 'tune'));
});

test('chooseWidth: the width that crosses most often on the tune part; of equals the smaller', () => {
  const runs = P.widthJob(PAIR, FACTS, ALL, LAYERS).runs, ans = {};
  for (const r of runs) ans[r.tag] = r.tag.startsWith('128|') || r.tag === '64|tune0|tune1' ? BYID.get(r.key.id).object : 'no';
  assert.deepEqual(P.chooseWidth(ans, runs, BYID), { width: 128, counts: { 32: 0, 64: 1, 128: 3, 256: 0 } });
  for (const r of runs) if (r.tag.startsWith('64|')) ans[r.tag] = BYID.get(r.key.id).object;
  assert.equal(P.chooseWidth(ans, runs, BYID).width, 64, 'of equals, the smaller');
  assert.equal(P.chooseWidth({}, runs, BYID).width, 32);
});

test('evalJob: on the held-out part, four runs a test: across the map, across the scrambled map, the recipient\'s own key, and the same subject kept', () => {
  const j = P.evalJob(PAIR, FACTS, ALL, LAYERS, 64);
  assert.deepEqual(j.maps.map((m) => [m.name, m.width, m.pairs]), [['map', 64, [['fit0', 'fit0'], ['fit1', 'fit1'], ['fit2', 'fit2']]], ['scrambled', 64, [['fit0', 'fit1'], ['fit1', 'fit2'], ['fit2', 'fit0']]]]);
  assert.equal(j.runs.length, 4 * 3);
  assert.deepEqual(j.runs.slice(0, 4), [
    { tag: 'cross|eval0|eval1', prompt: 'about eval subject 1 is', upto: 'about eval subject 1', layer: 9, key: { of: 'd', id: 'eval0', layer: 5, map: 'map' } },
    { tag: 'shuffled|eval0|eval1', prompt: 'about eval subject 1 is', upto: 'about eval subject 1', layer: 9, key: { of: 'd', id: 'eval0', layer: 5, map: 'scrambled' } },
    { tag: 'native|eval0|eval1', prompt: 'about eval subject 1 is', upto: 'about eval subject 1', layer: 9, key: { of: 'r', id: 'eval0', layer: 9, map: null } },
    { tag: 'kept|eval0|eval1', prompt: 'about eval subject 1 is', upto: 'about eval subject 1', layer: 9, key: { of: 'd', id: 'eval1', layer: 5, map: 'map' } },
  ]);
  assert.deepEqual(j.used, { fit: ['fit0', 'fit1', 'fit2'], tune: [] });
  assert.ok(j.runs.every((r) => r.layer === 9 && BYID.get(r.tag.split('|')[1]).part === 'eval'));
});

test('evalRows and tally: the raw answers become one row a test, and the counts the claims rule on', () => {
  const runs = P.evalJob(PAIR, FACTS, ALL, LAYERS, 64).runs, ans = {};
  for (const r of runs) {
    const [kind, a, b] = r.tag.split('|');
    ans[r.tag] = { cross: a === 'eval0' ? BYID.get(a).object : 'no', shuffled: 'no', native: BYID.get(a).object, kept: BYID.get(b).object }[kind];
  }
  const rows = P.evalRows(ans, runs);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], { a: 'eval0', b: 'eval1', cross: 'answereval0', shuffled: 'no', native: 'answereval0', kept: 'answereval1' });
  assert.deepEqual(B.tally(rows, BYID), { n: 3, cross: 1, shuffled: 0, native: 3, kept: { was: 3, still: 3 } });
  delete ans['native|eval2|eval0'];
  assert.equal(P.evalRows(ans, runs).length, 2, 'a test with a run missing is left out, never filled in');
  assert.deepEqual(P.evalRows(ans, [{ tag: 'other|eval0|eval1' }, null, 7]), []);
  for (const x of HOSTILE) { assert.deepEqual(P.evalRows(x, runs), []); assert.deepEqual(P.evalRows(ans, x), []); }
});

test('weights: one row a model and file; moved in any run, or between runs, shows as changed', () => {
  const o = (model, file, before, after) => ({ model, weights: [{ file, before, after }] });
  assert.deepEqual(P.weights([o('a', 'w', 'h', 'h'), o('a', 'w', 'h', 'h'), o('b', 'w', 'k', 'k')]), [{ file: 'a/w', before: 'h', after: 'h' }, { file: 'b/w', before: 'k', after: 'k' }]);
  assert.deepEqual(P.weights([o('a', 'w', 'h', 'h'), o('a', 'w', 'h', 'x')]), [{ file: 'a/w', before: 'h', after: 'x (moved)' }]);
  assert.deepEqual(P.weights([o('a', 'w', 'h', 'x'), o('a', 'w', 'x', 'h')]), [{ file: 'a/w', before: 'h', after: 'h (moved)' }], 'moved and moved back is still moved');
  assert.deepEqual(P.weights([o('a', 'w', 'h', 'h'), o('a', 'w', 'z', 'z')]), [{ file: 'a/w', before: 'h', after: 'z (moved)' }], 'changed between runs');
  assert.equal(B.integrity([], [], P.weights([o('a', 'w', 'h', 'h'), o('a', 'w', 'h', 'x')])).weightFilesChanged, 1);
  for (const x of HOSTILE) assert.deepEqual(P.weights(x), []);
});
