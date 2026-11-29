// kb.mjs — the run, step by step. It writes the job files src/plan.mjs makes, runs bench/kb.py on them, and keeps the
// outputs. Every choice is made in src/bridge.mjs and src/plan.mjs; this file only moves files. Each step is skipped
// when its output is already there, so a run that is stopped carries on.
//   node bench/kb.mjs <fact set folder>            the whole run, then data/run.json
//   KB_SMOKE=n node bench/kb.mjs <folder>          a smoke test: n facts a part; written to bench/cache/kb-smoke, never
//                                                  to data/run.json
//   KB_PYTHON=<python> (default: the laptop's venv)
// It loads models (via kb.py): run it on a quiet machine, never beside a sealed run.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import B from '../src/bridge.mjs';
import P from '../src/plan.mjs';
import { MODELS, PAIRS } from './models.mjs';
import { check as sealCheck } from '../scripts/seal.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), raw = process.argv[2];
if (!raw) { console.error('usage: node bench/kb.mjs <the folder holding the fact set>'); process.exit(2); }
const SMOKE = Number(process.env.KB_SMOKE) > 0 ? Number(process.env.KB_SMOKE) : 0;
const PY = process.env.KB_PYTHON || 'C:/Users/sjgan/.si-didy/slm/venv/Scripts/python.exe';
// a measured run starts only on a whole seal, and its cache is the seal's own: work made under another seal is never reused
let SEAL = null;
if (!SMOKE) {
  const s = sealCheck(ROOT), bad = [...s.changed.map((f) => `changed after the seal: ${f}`), ...s.missing.map((f) => `not in the seal: ${f}`)];
  if (!s.exists) { console.error('no SEAL.json: make the seal (node scripts/seal.mjs) and commit it before the measured run'); process.exit(3); }
  if (bad.length) { console.error(['the seal is not whole:', ...bad].join('; ')); process.exit(3); }
  SEAL = s.hash;
}
const DIR = join(ROOT, 'bench', 'cache', SMOKE ? 'kb-smoke' : `kb-${SEAL.slice(0, 12)}`); mkdirSync(DIR, { recursive: true });
const at = (f) => join(DIR, f), json = (f) => JSON.parse(readFileSync(f, 'utf8')), put = (f, x) => writeFileSync(f, JSON.stringify(x));
const say = (s) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${s}`);

// the facts, from the files the manifest names, each checked against its hash
const manifest = json(join(ROOT, 'data', 'raw-manifest.json')), relations = {};
for (const r of B.RELATIONS) {
  const b = readFileSync(join(raw, r));
  if (!manifest.files[r] || createHash('sha256').update(b).digest('hex') !== manifest.files[r].sha256) throw new Error(`${r}: not the file the manifest names`);
  relations[r] = JSON.parse(b.toString('utf8'));
}
let facts = B.pool(relations);
if (SMOKE) facts = ['fit', 'tune', 'eval'].flatMap((p) => facts.filter((f) => f.part === p).slice(0, SMOKE));
const byId = new Map(facts.map((f) => [f.id, f]));
say(`${facts.length} facts${SMOKE ? ` (smoke test: ${SMOKE} a part)` : ''}`);

const outputs = [];
function py(cmd, name, job) {
  const jf = at(`${name}.job.json`), of = at(`${name}.out.json`);
  if (!existsSync(of)) {
    put(jf, job);
    say(`${cmd} ${name}: ${job.facts ? job.facts.length + ' facts' : job.runs.length + ' runs'}`);
    const r = spawnSync(PY, ['-I', join(ROOT, 'bench', 'kb.py'), cmd, jf, of], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`kb.py ${cmd} ${name} ended with ${r.status}`);
  }
  const o = json(of);
  outputs.push({ model: job.model.name, weights: o.weights });
  return o;
}
const model = (name) => ({ name, dir: MODELS[name].dir });
const layersOf = (name) => json(join(MODELS[name].dir, 'config.json')).num_hidden_layers;
const keysOf = (name) => at(`keys-${name}.pt`);

// 1 what each model knows, and its keys
const knownBy = {};
for (const name of Object.keys(MODELS)) {
  const o = py('know', `know-${name}`, { model: model(name), newTokens: B.NEW_TOKENS, keys: keysOf(name), facts: facts.map((f) => ({ id: f.id, prompt: f.prompt, upto: f.upto })) });
  knownBy[name] = B.known(facts, o.answers);
  say(`${name} knows ${knownBy[name].size} of ${facts.length}`);
}
// 2 each model's layer, on the tune part
const layer = {}, used = [], choices = { layers: {}, widths: {} };
for (const name of Object.keys(MODELS)) {
  const j = P.layerJob(name, facts, knownBy[name], layersOf(name));
  const o = py('patch', `layers-${name}`, { model: model(name), newTokens: B.NEW_TOKENS, keys: { [name]: keysOf(name) }, maps: [], runs: j.runs });
  const c = P.chooseLayer(o.answers, j.runs, byId, layersOf(name));
  layer[name] = c.layer; choices.layers[name] = c; used.push(j.used);
  say(`${name}: layer ${c.layer} (${JSON.stringify(c.counts)})`);
}
// 3 each pair's width on the tune part, then the held-out tests
const rows = [];
for (const pair of PAIRS) {
  const both = new Set([...knownBy[pair.donor]].filter((id) => knownBy[pair.recipient].has(id))), tag = `${pair.donor}--${pair.recipient}`;
  const keys = { [pair.donor]: keysOf(pair.donor), [pair.recipient]: keysOf(pair.recipient) };
  const wj = P.widthJob(pair, facts, both, layer);
  const wo = py('patch', `widths-${tag}`, { model: model(pair.recipient), newTokens: B.NEW_TOKENS, keys, maps: wj.maps, runs: wj.runs });
  const w = P.chooseWidth(wo.answers, wj.runs, byId);
  choices.widths[tag] = { ...w, maps: wo.maps }; used.push(wj.used);
  const ej = P.evalJob(pair, facts, both, layer, w.width);
  const eo = py('patch', `eval-${tag}`, { model: model(pair.recipient), newTokens: B.NEW_TOKENS, keys, maps: ej.maps, runs: ej.runs });
  used.push(ej.used);
  const r = P.evalRows(eo.answers, ej.runs);
  put(at(`rows-${tag}.json`), { pair, layers: { donor: layer[pair.donor], recipient: layer[pair.recipient] }, width: w.width, maps: eo.maps, skipped: eo.skipped, rows: r });
  rows.push({ ...pair, ...B.tally(r, byId), knownBoth: both.size });
  say(`${tag}: width ${w.width}; ${JSON.stringify(B.tally(r, byId))}`);
}
// 4 the run
const run = { v: 'key-bridge-run/1', seal: SEAL, smoke: SMOKE || null, facts: facts.length, known: Object.fromEntries(Object.entries(knownBy).map(([k, s]) => [k, s.size])), choices,
  pairs: rows.map(({ donor, recipient, family, n, cross, shuffled, native, kept }) => ({ donor, recipient, family, n, cross, shuffled, native, kept })), knownBoth: Object.fromEntries(rows.map((r) => [`${r.donor}--${r.recipient}`, r.knownBoth])),
  integrity: B.integrity(facts, used, P.weights(outputs)) };
const target = SMOKE ? at('run.json') : join(ROOT, 'data', 'run.json');
writeFileSync(target, JSON.stringify(run, null, 1) + '\n');
say(`written ${target}${SMOKE ? ' (a smoke test: never a claim)' : '. It is NOT published until data/published.json says so.'}`);
