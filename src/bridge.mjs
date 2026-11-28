// bridge.mjs — the Key-Bridge's rules, fixed in code before any model is run. Every choice that could bend a result is
// made here, by mutation-gated code; the model harness (bench/kb.py) only runs models and fits maps, and decides nothing.
//
//   RELATIONS        the relations asked: short answers, and many different answers, so a right one is hard to guess
//   PARTS            of every 100 subjects: 60 fit the map, 10 tune it (choose the layer and the width), 30 are held out
//   LAYER_STEP       every second layer is tried, from layer 1 to the one before the last
//   WIDTHS           the map's shared widths tried on the tune part
//   NEW_TOKENS       how many tokens a model is allowed for an answer
//   norm(s) first(s) the reading: lower case, punctuation to spaces, one space between words; the first word
//   part(subject)    'fit' | 'tune' | 'eval', from a hash of the subject alone: the same for every model and every pair,
//                    and the same for a subject that appears in several relations
//   pool(relations)  → the facts that can be asked, in a fixed order: [{ id, relation, subject, object, prompt, upto, part }]
//                    (upto: the prompt up to the end of the subject)
//   known(facts, outputs) → the ids a model answered right when asked plainly
//   tests(facts, known, which) → [{ a, b }]: each known fact A of that part, with the next known fact B of the same
//                    relation (in pool order, round the end) whose answer and subject both differ from A's
//   outcome(output, a, b) → 'donor' (A's answer) | 'own' (B's answer) | 'other'
//   layers(n)        → the layers tried for a model with n layers
//   best(counts, order) → the option with the most; of equals, the first in order
//   tally(rows)      → { n, cross, shuffled, native, kept: { was, still } } from a pair's raw outputs, read here
//   integrity(facts, used, weights) → { evalSubjectsInFit, evalSubjectsInTune, weightFilesChanged }
// Pure and total: nothing here throws on any input.
const get = (o, k) => { try { return o == null ? undefined : o[k]; } catch { return undefined; } };
const str = (x) => (typeof x === 'string' ? x : '');
const list = (x) => (Array.isArray(x) ? x : []);

export const RELATIONS = [
  'factual/landmark_in_country.json', 'factual/company_hq.json', 'factual/product_by_company.json', 'factual/star_constellation.json',
  'factual/superhero_person.json', 'factual/country_capital_city.json', 'factual/country_currency.json', 'factual/country_largest_city.json',
  'factual/country_language.json', 'factual/city_in_country.json', 'factual/food_from_country.json', 'factual/person_band_lead_singer.json',
];
export const PARTS = { fit: 60, tune: 10 };
export const LAYER_STEP = 2;
export const WIDTHS = [32, 64, 128, 256];
export const NEW_TOKENS = 6;

export function norm(s) {
  return str(s).toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean).join(' ');
}
export function first(s) {
  return norm(str(s).split(/\r?\n/).find((l) => norm(l) !== '') || '').split(' ')[0];
}

// FNV-1a, 32 bits, over the subject's UTF-8 bytes: the same number on every machine
function hash(s) {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(s)) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  return h;
}
export function part(subject) {
  const k = hash(str(subject)) % 100;
  return k < PARTS.fit ? 'fit' : k < PARTS.fit + PARTS.tune ? 'tune' : 'eval';
}

export function pool(relations) {
  const out = [], seen = new Set();
  for (const rel of RELATIONS) {
    const r = get(relations, rel), template = str(list(get(r, 'prompt_templates'))[0]);
    if (template.split('{}').length !== 2) continue;                 // one place for the subject, so its end is one token
    list(get(r, 'samples')).forEach((s, i) => {
      const subject = str(get(s, 'subject')).trim(), object = str(get(s, 'object')).trim();
      if (subject === '' || first(object) === '' || seen.has(`${rel}\u0000${subject}`)) return;
      seen.add(`${rel}\u0000${subject}`);
      const [before, after] = template.split('{}');
      // upto: the prompt to the end of the subject, so the harness finds the subject's last token without searching
      out.push({ id: `${rel}#${i}`, relation: rel, subject, object, prompt: before + subject + after, upto: before + subject, part: part(subject) });
    });
  }
  return out;
}

export function known(facts, outputs) {
  const said = Object(outputs), ids = new Set();
  for (const f of list(facts)) {
    const id = str(get(f, 'id'));
    if (id !== '' && Object.hasOwn(said, id) && first(said[id]) !== '' && first(said[id]) === first(get(f, 'object'))) ids.add(id);
  }
  return ids;
}

export function tests(facts, knownIds, which) {
  const ok = knownIds instanceof Set ? knownIds : new Set(), byRel = new Map();
  for (const f of list(facts)) {
    if (get(f, 'part') !== which || !ok.has(get(f, 'id'))) continue;
    if (!byRel.has(f.relation)) byRel.set(f.relation, []);
    byRel.get(f.relation).push(f);
  }
  const out = [];
  for (const fs of byRel.values()) {
    fs.forEach((a, i) => {
      // the facts after A, then round the end to those before it: every other fact once, A never
      const b = [...fs.slice(i + 1), ...fs.slice(0, i)].find((x) => first(x.object) !== first(a.object) && x.subject !== a.subject);
      if (b) out.push({ a: a.id, b: b.id });
    });
  }
  return out;
}

export function outcome(output, a, b) {
  const w = first(output);
  if (w !== '' && w === first(get(a, 'object'))) return 'donor';
  if (w !== '' && w === first(get(b, 'object'))) return 'own';
  return 'other';
}

export function layers(n) {
  const out = [];
  if (!Number.isInteger(n) || n < 2) return out;
  for (let l = 1; l < n; l += LAYER_STEP) out.push(l);
  return out;
}

export function best(counts, order) {
  let pick = null, most = -1;
  for (const o of list(order)) {
    const c = get(counts, o);
    if (Number.isInteger(c) && c > most) { pick = o; most = c; }
  }
  return pick;
}

// a pair's raw outputs → its counts. rows: [{ a, b, cross, shuffled, native, kept }], each a model's raw text;
// facts: by id. A row whose facts are not in the pool is not counted.
export function tally(rows, factsById) {
  const F = factsById instanceof Map ? factsById : new Map(), t = { n: 0, cross: 0, shuffled: 0, native: 0, kept: { was: 0, still: 0 } };
  for (const r of list(rows)) {
    const a = F.get(get(r, 'a')), b = F.get(get(r, 'b'));
    if (!a || !b) continue;
    t.n++;
    if (outcome(get(r, 'cross'), a, b) === 'donor') t.cross++;
    if (outcome(get(r, 'shuffled'), a, b) === 'donor') t.shuffled++;
    if (outcome(get(r, 'native'), a, b) === 'donor') t.native++;
    // kept: B's own subject, mapped across from the donor, put in place of the recipient's key for B
    t.kept.was++;
    if (outcome(get(r, 'kept'), a, b) === 'own') t.kept.still++;
  }
  return t;
}

// used: [{ fit: [ids], tune: [ids] }] for every pair and every layer choice; weights: [{ file, before, after }]
export function integrity(facts, used, weights) {
  const subjectOf = new Map(list(facts).map((f) => [get(f, 'id'), f])), held = (id) => get(subjectOf.get(id), 'part') === 'eval';
  const evalIn = (k) => new Set(list(used).flatMap((u) => list(get(u, k))).filter(held).map((id) => subjectOf.get(id).subject)).size;
  const W = list(weights);
  return {
    evalSubjectsInFit: evalIn('fit'),
    evalSubjectsInTune: evalIn('tune'),
    weightFilesChanged: W.length === 0 ? null : W.filter((w) => !str(get(w, 'before')) || get(w, 'before') !== get(w, 'after')).length,
  };
}

export default { RELATIONS, PARTS, LAYER_STEP, WIDTHS, NEW_TOKENS, norm, first, part, pool, known, tests, outcome, layers, best, tally, integrity };
