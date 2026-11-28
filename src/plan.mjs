// plan.mjs — the Key-Bridge's job lists and the reading of their outputs. Pure and total. bench/kb.mjs only writes these
// jobs to files, runs bench/kb.py on them, and hands the outputs back here. The rules themselves are src/bridge.mjs.
//
//   layerJob(model, facts, knownIds, nLayers)      → { runs, used }   the model's own key for A in place of its key for B,
//                                                    at each layer tried, on the tune part
//   chooseLayer(answers, runs, factsById)          → { layer, counts }
//   fitPairs(facts, knownBoth)                     → [[id, id]]   the fit part's facts both models know
//   scrambled(pairs)                               → the same pairs, each donor key with another fact's recipient key
//   widthJob(pair, facts, knownBoth, layersOf)     → { maps, runs, used }   the crossing on the tune part, at each width
//   chooseWidth(answers, runs, factsById)          → { width, counts }
//   evalJob(pair, facts, knownBoth, layersOf, width) → { maps, runs, used }   cross, shuffled, native and kept, held out
//   evalRows(answers, runs)                        → [{ a, b, cross, shuffled, native, kept }]   for bridge.tally
//   weights(outputs)                               → [{ file, before, after }]   one row per model and weight file
import B from './bridge.mjs';

const get = (o, k) => { try { return o == null ? undefined : o[k]; } catch { return undefined; } };
const list = (x) => (Array.isArray(x) ? x : []);
const byId = (facts) => new Map(list(facts).filter((f) => typeof get(f, 'id') === 'string').map((f) => [f.id, f]));
const run = (tag, b, layer, key) => ({ tag, prompt: b.prompt, upto: b.upto, layer, key });
const usedOf = (ts) => [...new Set(ts.flatMap((t) => [t.a, t.b]))];

export function layerJob(model, facts, knownIds, nLayers) {
  const F = byId(facts), ts = B.tests(facts, knownIds, 'tune'), runs = [];
  for (const layer of B.layers(nLayers)) for (const t of ts) runs.push(run(`${layer}|${t.a}|${t.b}`, F.get(t.b), layer, { of: model, id: t.a, layer, map: null }));
  return { runs, used: { fit: [], tune: usedOf(ts) } };
}

// count, for each option, the runs whose answer is A's; the runs' tags begin "<option>|"
function counts(answers, runs, factsById) {
  const F = factsById instanceof Map ? factsById : new Map(), said = Object(answers), c = {};
  for (const r of list(runs)) {
    const [opt, a, b] = String(get(r, 'tag')).split('|');
    if (!F.has(a) || !F.has(b)) continue;
    c[opt] = (c[opt] || 0) + (Object.hasOwn(said, r.tag) && B.outcome(said[r.tag], F.get(a), F.get(b)) === 'donor' ? 1 : 0);
  }
  return c;
}

export function chooseLayer(answers, runs, factsById, nLayers) {
  const c = counts(answers, runs, factsById), order = B.layers(nLayers);
  return { layer: B.best(Object.fromEntries(order.map((l) => [l, c[String(l)] ?? 0])), order), counts: c };
}

export function fitPairs(facts, knownBoth) {
  const ok = knownBoth instanceof Set ? knownBoth : new Set();
  return list(facts).filter((f) => get(f, 'part') === 'fit' && ok.has(get(f, 'id'))).map((f) => [f.id, f.id]);
}

export function scrambled(pairs) {
  const P = list(pairs), n = P.length, half = Math.floor(n / 2);
  return n < 2 ? [] : P.map(([d], i) => [d, P[(i + half) % n][1]]);
}

const mapsAt = (pair, layersOf, pairs, width, name) => ({ name, from: pair.donor, to: pair.recipient, fromLayer: get(layersOf, pair.donor), toLayer: get(layersOf, pair.recipient), width, pairs });

export function widthJob(pair, facts, knownBoth, layersOf) {
  const F = byId(facts), ts = B.tests(facts, knownBoth, 'tune'), fit = fitPairs(facts, knownBoth), runs = [];
  const maps = B.WIDTHS.map((w) => mapsAt(pair, layersOf, fit, w, `w${w}`));
  for (const w of B.WIDTHS) for (const t of ts) runs.push(run(`${w}|${t.a}|${t.b}`, F.get(t.b), get(layersOf, pair.recipient), { of: pair.donor, id: t.a, layer: get(layersOf, pair.donor), map: `w${w}` }));
  return { maps, runs, used: { fit: fit.map(([id]) => id), tune: usedOf(ts) } };
}

export function chooseWidth(answers, runs, factsById) {
  const c = counts(answers, runs, factsById);
  return { width: B.best(Object.fromEntries(B.WIDTHS.map((w) => [w, c[String(w)] ?? 0])), B.WIDTHS), counts: c };
}

export function evalJob(pair, facts, knownBoth, layersOf, width) {
  const F = byId(facts), ts = B.tests(facts, knownBoth, 'eval'), fit = fitPairs(facts, knownBoth);
  const Ld = get(layersOf, pair.donor), Lr = get(layersOf, pair.recipient), runs = [];
  const maps = [mapsAt(pair, layersOf, fit, width, 'map'), mapsAt(pair, layersOf, scrambled(fit), width, 'scrambled')];
  for (const t of ts) {
    const b = F.get(t.b);
    runs.push(run(`cross|${t.a}|${t.b}`, b, Lr, { of: pair.donor, id: t.a, layer: Ld, map: 'map' }));
    runs.push(run(`shuffled|${t.a}|${t.b}`, b, Lr, { of: pair.donor, id: t.a, layer: Ld, map: 'scrambled' }));
    runs.push(run(`native|${t.a}|${t.b}`, b, Lr, { of: pair.recipient, id: t.a, layer: Lr, map: null }));
    runs.push(run(`kept|${t.a}|${t.b}`, b, Lr, { of: pair.donor, id: t.b, layer: Ld, map: 'map' }));
  }
  return { maps, runs, used: { fit: fit.map(([id]) => id), tune: [] } };
}

// the answers of an eval job, one row a test. A test with any run missing is left out, never filled in.
export function evalRows(answers, runs) {
  const said = Object(answers), rows = new Map();
  for (const r of list(runs)) {
    const [kind, a, b] = String(get(r, 'tag')).split('|');
    if (!['cross', 'shuffled', 'native', 'kept'].includes(kind)) continue;
    const k = `${a}|${b}`;
    if (!rows.has(k)) rows.set(k, { a, b });
    if (Object.hasOwn(said, r.tag)) rows.get(k)[kind] = said[r.tag];
  }
  return [...rows.values()].filter((x) => ['cross', 'shuffled', 'native', 'kept'].every((k) => typeof x[k] === 'string'));
}

// outputs: [{ model, weights: [{ file, before, after }] }] in the order they were made. For each model and file: the
// hash before the first run and after the last; a file whose hash moved in any run is shown as changed.
export function weights(outputs) {
  const seen = new Map();
  for (const o of list(outputs)) for (const w of list(get(o, 'weights'))) {
    const k = `${get(o, 'model')}/${get(w, 'file')}`, moved = get(w, 'before') !== get(w, 'after');
    if (!seen.has(k)) seen.set(k, { file: k, before: get(w, 'before'), after: get(w, 'after'), moved });
    else { const s = seen.get(k); s.after = get(w, 'after'); s.moved = s.moved || moved || s.before !== get(w, 'before'); }
  }
  return [...seen.values()].map((s) => ({ file: s.file, before: s.before, after: s.moved ? `${s.after} (moved)` : s.after }));
}

export default { layerJob, chooseLayer, fitPairs, scrambled, widthJob, chooseWidth, evalJob, evalRows, weights };
