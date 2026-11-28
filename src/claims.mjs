// claims.mjs — the Key-Bridge's six claims, each a verdict worked out from the recorded run and nothing else.
// A claim whose part of the run has not been made is PENDING (pass: null): never passed, never failed, by default.
// The bars were written here BEFORE any model was run.
//
// What is tested. Two models each read the same fact as a short prompt ("The capital city of France is"). The KEY of a
// fact is the model's inner state at the last word of its subject, at one layer. A map between the two models' keys is
// fitted in closed form (centre, rotate, scale, shift) from facts both models know. No weight is trained or changed.
// A TEST then takes a donor's key for subject A, maps it, and puts it in place of the recipient's own key while the
// recipient reads the same kind of prompt about another subject, B. The crossing worked if the recipient now gives
// A's answer.
//
// The run (data/run.json):
//   pairs      [{ donor, recipient, family, n, cross, shuffled, native, kept: { was, still } }]
//              one row for each donor → recipient pair, on held-out subjects only
//       family    'independent' (two models trained apart) or 'same' (one is a fine-tune of the other)
//       n         the tests made      cross     tests where the recipient gave the donor-subject's answer
//       shuffled  the same tests through a map fitted on wrongly paired facts (a map that should not work)
//       native    the same tests with the recipient's OWN key for A in place of the donor's (no bridge at all)
//       kept      { was: facts the recipient answered right, still: of those, still right with the mapped key
//                   of the SAME subject put in }
//   integrity  { evalSubjectsInFit, evalSubjectsInTune, weightFilesChanged }
//
//   CLAIMS            the claims, each with its bar in words
//   verdicts(run)     → [{ id, name, bar, pass, result }]
//   receipts(run)     → the page's receipts: [{ was, now, label }], or [] while nothing is measured
// Pure and total.
const get = (o, k) => { try { return o == null ? undefined : o[k]; } catch { return undefined; } };
const arr = (x) => (Array.isArray(x) ? x : []);
const int = (x) => Number.isInteger(x) && x >= 0;

export const BARS = { crossPercent: 25, timesTheControl: 5, controlPercent: 2, shareOfNative: 2, keptPercent: 90, minTests: 100, minKept: 50 };
export const FAMILIES = ['independent', 'same'];
const NOT_MADE = 'this part of the run has not been made';
const pct = (a, n) => `${((100 * a) / n).toFixed(1)}%`;
const name = (p) => `${p.donor} → ${p.recipient}`;

// the pairs of a run that are whole: every count a whole number, and enough tests to rule on
const whole = (p) => typeof get(p, 'donor') === 'string' && p.donor !== '' && typeof get(p, 'recipient') === 'string' && p.recipient !== '' && FAMILIES.includes(get(p, 'family'))
  && int(get(p, 'n')) && p.n >= BARS.minTests && [get(p, 'cross'), get(p, 'shuffled'), get(p, 'native')].every((c) => int(c) && c <= p.n);
const pairs = (run, family) => { const all = arr(get(run, 'pairs')); return all.every(whole) ? all.filter((p) => p.family === family) : []; };

const B1 = (run) => {
  const P = pairs(run, 'independent');
  if (P.length === 0) return { pass: null, result: NOT_MADE };
  const ok = (p) => p.cross * 100 >= BARS.crossPercent * p.n && p.cross >= BARS.timesTheControl * p.shuffled;
  return { pass: P.every(ok), result: P.map((p) => `${name(p)}: the recipient gave the donor's answer in ${p.cross} of ${p.n} tests (${pct(p.cross, p.n)}); through a scrambled map, ${p.shuffled}`).join('; ') };
};
const B2 = (run) => {
  const P = [...pairs(run, 'independent'), ...pairs(run, 'same')];
  if (P.length === 0) return { pass: null, result: NOT_MADE };
  return { pass: P.every((p) => p.shuffled * 100 <= BARS.controlPercent * p.n), result: P.map((p) => `${name(p)}: ${p.shuffled} of ${p.n} (${pct(p.shuffled, p.n)})`).join('; ') };
};
const B3 = (run) => {
  const P = pairs(run, 'independent');
  if (P.length === 0) return { pass: null, result: NOT_MADE };
  return { pass: P.every((p) => p.native > 0 && p.cross * BARS.shareOfNative >= p.native), result: P.map((p) => `${name(p)}: ${p.cross} across the bridge against ${p.native} with the recipient's own key, of ${p.n}`).join('; ') };
};
const B4 = (run) => {
  const P = [...pairs(run, 'independent'), ...pairs(run, 'same')];
  const ok = (p) => int(get(get(p, 'kept'), 'was')) && int(get(get(p, 'kept'), 'still')) && p.kept.was >= BARS.minKept && p.kept.still <= p.kept.was;
  if (P.length === 0 || !P.every(ok)) return { pass: null, result: NOT_MADE };
  return { pass: P.every((p) => p.kept.still * 100 >= BARS.keptPercent * p.kept.was), result: P.map((p) => `${name(p)}: ${p.kept.still} of ${p.kept.was} right answers kept (${pct(p.kept.still, p.kept.was)})`).join('; ') };
};
const B5 = (run) => {
  const I = pairs(run, 'independent'), S = pairs(run, 'same');
  if (I.length === 0 || S.length === 0) return { pass: null, result: NOT_MADE };
  // the weakest same-family pair against the strongest independent pair, compared as whole numbers: a/n ≥ b/m
  // (of pairs that tie, the first in the run's order is the one named)
  const low = S.reduce((a, p) => (p.cross * a.n < a.cross * p.n ? p : a)), high = I.reduce((a, p) => (p.cross * a.n > a.cross * p.n ? p : a));
  return { pass: low.cross * high.n >= high.cross * low.n, result: `the weakest same-family pair, ${name(low)}: ${pct(low.cross, low.n)}; the strongest independent pair, ${name(high)}: ${pct(high.cross, high.n)}` };
};
const B6 = (run) => {
  const I = get(run, 'integrity'), c = ['evalSubjectsInFit', 'evalSubjectsInTune', 'weightFilesChanged'].map((k) => get(I, k));
  if (!c.every(int)) return { pass: null, result: NOT_MADE };
  return { pass: c.every((x) => x === 0), result: `${c[0]} held-out subjects were used to fit a map; ${c[1]} to choose a layer; ${c[2]} weight files changed during the run` };
};

export const CLAIMS = [
  { id: 'B1', name: 'The crossing works', bar: 'between the two independently trained models, in each direction: the recipient gives the donor-subject\'s answer in at least 25% of the held-out tests, and at least 5 times as often as it does through a scrambled map', test: B1 },
  { id: 'B2', name: 'A broken map does not cross', bar: 'through a map fitted on wrongly paired facts, the recipient gives the donor-subject\'s answer in at most 2% of the tests, for every pair', test: B2 },
  { id: 'B3', name: 'The bridge keeps half', bar: 'between the two independent models, in each direction: the crossing succeeds at least half as often as putting in the recipient\'s own key for the same subject', test: B3 },
  { id: 'B4', name: 'It does no harm', bar: 'when the mapped key of the SAME subject is put in, the recipient keeps at least 90% of the answers it already had right, for every pair', test: B4 },
  { id: 'B5', name: 'Same family is easier', bar: 'the weakest pair of a model and its own fine-tune crosses at least as often as the strongest pair of independent models', test: B5 },
  { id: 'B6', name: 'Kept apart, and nothing trained', bar: 'no held-out subject was used to fit a map or to choose a layer, and no weight file changed during the run', test: B6 },
];

export function verdicts(run) {
  return CLAIMS.map((c) => { const r = c.test(run); return { id: c.id, name: c.name, bar: c.bar, pass: r.pass, result: r.result }; });
}

export function receipts(run) {
  const P = pairs(run, 'independent');
  if (P.length === 0) return [];
  const sum = (k) => P.reduce((a, p) => a + p[k], 0), n = sum('n');
  return [
    { was: pct(sum('shuffled'), n), now: pct(sum('cross'), n), label: `the recipient gave the donor's answer: through a scrambled map, then through the fitted one (${n} held-out tests, independent models)` },
    { was: pct(sum('native'), n), now: pct(sum('cross'), n), label: 'the same tests with the recipient\'s own key, then with the donor\'s key across the bridge' },
  ];
}

export default { BARS, FAMILIES, CLAIMS, verdicts, receipts };
