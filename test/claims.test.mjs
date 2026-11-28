import { test } from 'node:test';
import assert from 'node:assert/strict';
import K from '../src/claims.mjs';

const HOSTILE = [null, undefined, 7, 'x', {}, [], () => 1, NaN];
const pair = (donor, recipient, family, over = {}) => ({ donor, recipient, family, n: 200, cross: 80, shuffled: 2, native: 120, kept: { was: 150, still: 140 }, ...over });
const good = () => ({
  pairs: [pair('qwen-0.5b', 'llama-1b', 'independent'), pair('llama-1b', 'qwen-0.5b', 'independent', { cross: 60, shuffled: 0, native: 110 }), pair('legal-reader', 'qwen-0.5b', 'same', { cross: 150, shuffled: 1, native: 160 }), pair('qwen-0.5b', 'legal-reader', 'same', { cross: 90, shuffled: 3, native: 150 })],
  integrity: { evalSubjectsInFit: 0, evalSubjectsInTune: 0, weightFilesChanged: 0 },
});
const V = (run, id) => K.verdicts(run).find((v) => v.id === id);
const NOT = 'this part of the run has not been made';

test('with no run every claim is pending: never passed, never failed, by default', () => {
  for (const bad of [...HOSTILE, { pairs: [] }, { pairs: [null] }, { pairs: 'x', integrity: {} }]) {
    assert.deepEqual(K.verdicts(bad).map((v) => v.pass), [null, null, null, null, null, null], JSON.stringify(bad));
    for (const v of K.verdicts(bad)) assert.equal(v.result, NOT);
    assert.deepEqual(K.receipts(bad), []);
  }
  assert.deepEqual(K.verdicts(null).map((v) => [v.id, v.name, v.bar]), K.CLAIMS.map((c) => [c.id, c.name, c.bar]));
  assert.deepEqual(K.CLAIMS.map((c) => [c.id, c.name]), [['B1', 'The crossing works'], ['B2', 'A broken map does not cross'], ['B3', 'The bridge keeps half'], ['B4', 'It does no harm'], ['B5', 'Same family is easier'], ['B6', 'Kept apart, and nothing trained']]);
  assert.deepEqual(K.BARS, { crossPercent: 25, timesTheControl: 5, controlPercent: 2, shareOfNative: 2, keptPercent: 90, minTests: 100, minKept: 50 });
  assert.deepEqual(K.FAMILIES, ['independent', 'same']);
  const trap = new Proxy({}, { get() { throw new Error('trap'); } });
  assert.deepEqual(K.verdicts(trap).map((v) => v.pass), [null, null, null, null, null, null]);
  assert.deepEqual(K.verdicts({ pairs: [trap], integrity: trap }).map((v) => v.pass), [null, null, null, null, null, null]);
});

test('a whole good run passes all six; a pair that is not whole leaves every pair claim pending', () => {
  assert.deepEqual(K.verdicts(good()).map((v) => v.pass), [true, true, true, true, true, true]);
  for (const bad of [{ n: 99 }, { n: 1.5 }, { cross: 201 }, { cross: -1 }, { shuffled: 201 }, { native: '5' }, { native: 201 }, { donor: '' }, { donor: 7 }, { recipient: '' }, { recipient: null }, { family: 'cousin' }]) {
    const run = good(); Object.assign(run.pairs[2], bad);
    assert.deepEqual(K.verdicts(run).map((v) => v.pass), [null, null, null, null, null, true], JSON.stringify(bad));
  }
  const edge = good(); edge.pairs[0].n = 100; Object.assign(edge.pairs[0], { cross: 100, shuffled: 0, native: 100 });
  assert.equal(V(edge, 'B1').pass, true, 'a hundred tests is enough, and a count may equal the tests');
});

test('B1: a quarter of the tests, and five times the scrambled map, in each direction between the independent models', () => {
  assert.equal(V(good(), 'B1').result, 'qwen-0.5b → llama-1b: the recipient gave the donor\'s answer in 80 of 200 tests (40.0%); through a scrambled map, 2; llama-1b → qwen-0.5b: the recipient gave the donor\'s answer in 60 of 200 tests (30.0%); through a scrambled map, 0');
  const on = good(); on.pairs[1].cross = 50;
  assert.equal(V(on, 'B1').pass, true, 'exactly a quarter passes');
  const under = good(); under.pairs[1].cross = 49;
  assert.equal(V(under, 'B1').pass, false, 'one direction under a quarter fails the claim');
  const five = good(); five.pairs[0].shuffled = 16;
  assert.equal(V(five, 'B1').pass, true, '80 is exactly five times 16');
  const four = good(); four.pairs[0].shuffled = 17;
  assert.equal(V(four, 'B1').pass, false, 'not five times the scrambled map');
  // the same-family pairs do not carry this claim
  const same = good(); same.pairs[2].cross = 0; same.pairs[3].cross = 0;
  assert.equal(V(same, 'B1').pass, true);
  const none = good(); none.pairs = none.pairs.slice(2);
  assert.deepEqual([V(none, 'B1').pass, V(none, 'B1').result, V(none, 'B3').pass], [null, NOT, null]);
});

test('B2: a map fitted on wrongly paired facts crosses in at most 2% of tests, for every pair', () => {
  assert.equal(V(good(), 'B2').result, 'qwen-0.5b → llama-1b: 2 of 200 (1.0%); llama-1b → qwen-0.5b: 0 of 200 (0.0%); legal-reader → qwen-0.5b: 1 of 200 (0.5%); qwen-0.5b → legal-reader: 3 of 200 (1.5%)');
  const on = good(); on.pairs[3].shuffled = 4;
  assert.equal(V(on, 'B2').pass, true, 'exactly 2% passes');
  const over = good(); over.pairs[3].shuffled = 5;
  assert.equal(V(over, 'B2').pass, false, 'a same-family pair counts too');
  const ind = good(); ind.pairs[0].shuffled = 5;
  assert.equal(V(ind, 'B2').pass, false);
  const only = good(); only.pairs = only.pairs.slice(0, 2);
  assert.equal(V(only, 'B2').pass, true, 'with no same-family pair it is ruled on the pairs there are');
});

test('B3: across the bridge at least half as often as with the recipient\'s own key', () => {
  assert.equal(V(good(), 'B3').result, 'qwen-0.5b → llama-1b: 80 across the bridge against 120 with the recipient\'s own key, of 200; llama-1b → qwen-0.5b: 60 across the bridge against 110 with the recipient\'s own key, of 200');
  const on = good(); on.pairs[0].native = 160;
  assert.equal(V(on, 'B3').pass, true, 'exactly half passes');
  const under = good(); under.pairs[0].native = 161;
  assert.equal(V(under, 'B3').pass, false);
  const dead = good(); Object.assign(dead.pairs[1], { native: 0, cross: 60 });
  assert.equal(V(dead, 'B3').pass, false, 'if the recipient\'s own key does nothing, the test has shown nothing');
  const same = good(); same.pairs[2].native = 200; same.pairs[2].cross = 1;
  assert.equal(V(same, 'B3').pass, true, 'only the independent pairs carry this claim');
});

test('B4: the mapped key of the same subject keeps nine in ten of the answers the recipient had right', () => {
  assert.equal(V(good(), 'B4').result, ['qwen-0.5b → llama-1b', 'llama-1b → qwen-0.5b', 'legal-reader → qwen-0.5b', 'qwen-0.5b → legal-reader'].map((p) => `${p}: 140 of 150 right answers kept (93.3%)`).join('; '));
  const on = good(); on.pairs[2].kept = { was: 150, still: 135 };
  assert.equal(V(on, 'B4').pass, true, 'exactly 90% passes');
  const under = good(); under.pairs[2].kept = { was: 150, still: 134 };
  assert.equal(V(under, 'B4').pass, false);
  const few = good(); few.pairs[0].kept = { was: 50, still: 50 };
  assert.equal(V(few, 'B4').pass, true, 'fifty kept answers is enough to rule on');
  for (const kept of [{ was: 49, still: 49 }, { was: 150, still: 151 }, { was: 150 }, { was: '150', still: 140 }, { was: 150, still: -1 }, null]) {
    const run = good(); run.pairs[1].kept = kept;
    assert.deepEqual([V(run, 'B4').pass, V(run, 'B4').result], [null, NOT], JSON.stringify(kept));
    assert.equal(V(run, 'B1').pass, true, 'the other claims do not need it');
  }
});

test('B5: the weakest fine-tune pair crosses at least as often as the strongest independent pair', () => {
  assert.equal(V(good(), 'B5').result, 'the weakest same-family pair, qwen-0.5b → legal-reader: 45.0%; the strongest independent pair, qwen-0.5b → llama-1b: 40.0%');
  const tie = good(); tie.pairs[3].cross = 80;
  assert.equal(V(tie, 'B5').pass, true, 'as often passes');
  const under = good(); under.pairs[3].cross = 79;
  assert.equal(V(under, 'B5').pass, false);
  // compared as rates, whatever the number of tests
  const sized = good(); Object.assign(sized.pairs[3], { n: 400, cross: 160, native: 300 });
  assert.deepEqual([V(sized, 'B5').pass, /qwen-0\.5b → legal-reader: 40\.0%/.test(V(sized, 'B5').result)], [true, true]);
  sized.pairs[3].cross = 159;
  assert.equal(V(sized, 'B5').pass, false);
  const order = good(); [order.pairs[0], order.pairs[1]] = [order.pairs[1], order.pairs[0]]; [order.pairs[2], order.pairs[3]] = [order.pairs[3], order.pairs[2]];
  assert.equal(V(order, 'B5').result, V(good(), 'B5').result, 'whatever order the pairs are in');
  for (const cut of [[0, 2], [2, 4]]) { const run = good(); run.pairs = run.pairs.slice(...cut); assert.deepEqual([V(run, 'B5').pass, V(run, 'B5').result], [null, NOT]); }
  // pairs that tie: the first in the run's order is the one named
  const ties = good(); ties.pairs[1].cross = 80; ties.pairs[2].cross = 90;
  assert.equal(V(ties, 'B5').result, 'the weakest same-family pair, legal-reader → qwen-0.5b: 45.0%; the strongest independent pair, qwen-0.5b → llama-1b: 40.0%');
});

test('B6: no held-out subject in a fit or a layer choice, and no weight file changed', () => {
  assert.equal(V(good(), 'B6').result, '0 held-out subjects were used to fit a map; 0 to choose a layer; 0 weight files changed during the run');
  for (const k of ['evalSubjectsInFit', 'evalSubjectsInTune', 'weightFilesChanged']) {
    const run = good(); run.integrity[k] = 1;
    assert.equal(V(run, 'B6').pass, false, k);
    for (const bad of [undefined, -1, 0.5, '0', null]) { const r = good(); r.integrity[k] = bad; assert.deepEqual([V(r, 'B6').pass, V(r, 'B6').result], [null, NOT], `${k} = ${String(bad)}`); }
  }
  const alone = { integrity: good().integrity };
  assert.deepEqual(K.verdicts(alone).map((v) => v.pass), [null, null, null, null, null, true]);
});

test('receipts: the page\'s numbers are counts over the independent pairs', () => {
  assert.deepEqual(K.receipts(good()), [
    { was: '0.5%', now: '35.0%', label: 'the recipient gave the donor\'s answer: through a scrambled map, then through the fitted one (400 held-out tests, independent models)' },
    { was: '57.5%', now: '35.0%', label: 'the same tests with the recipient\'s own key, then with the donor\'s key across the bridge' },
  ]);
  const same = good(); same.pairs = same.pairs.slice(2);
  assert.deepEqual(K.receipts(same), []);
});
