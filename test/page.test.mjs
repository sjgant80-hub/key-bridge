import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { page, KERNELS, body } from '../scripts/make-page.mjs';
import STANDARD from '../vendor/house/standard.mjs';
import { judge, inLane } from '../genome/cell.mjs';

const root = new URL('..', import.meta.url), ROOT = fileURLToPath(root).replace(/[\\/]$/, '');
const read = (p) => readFileSync(new URL(p, root), 'utf8').split('\r\n').join('\n');
const html = read('index.html'), seed = JSON.parse(read('seed.json'));

test('index.html is exactly the build of page/ and the kernels, baked from the recorded run', async () => {
  assert.equal(html, await page(ROOT), 'run node scripts/make-page.mjs');
});

test('every kernel is inlined byte for byte', () => {
  for (const [ns, file] of KERNELS) assert.ok(html.includes(`const ${ns} = (() => {\n${body(read(file), file).code}\n`), `${file} is not inlined as built`);
});

test('the page meets the house standard: the ship gate', () => {
  const r = STANDARD.check(html);
  assert.equal(r.pass, true, r.rules.filter((x) => !x.pass).map((x) => `${x.id} ${x.name}: ${x.why}`).join(' | '));
});

test('nothing on the page is dead: every button is wired, every link on the page has somewhere to go', () => {
  const template = read('page/template.html'), app = read('page/app.js'), ids = [...template.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  for (const m of template.matchAll(/<button[^>]*\sid="([^"]+)"/g)) assert.ok(app.includes(`$('${m[1]}').addEventListener('click'`), `the button #${m[1]} does nothing`);
  for (const m of template.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(m[1]), `a link goes to #${m[1]}, which is not on the page`);
  const visible = html.slice(html.indexOf('<body>'), html.indexOf('<script type="module">'));
  for (const m of visible.matchAll(/href="([^"#][^"]*)"/g)) if (!/^https?:/.test(m[1])) assert.ok(existsSync(new URL(m[1], root)), `a link goes to ${m[1]}, which is not in the repository`);
});

test('the genome cell tells the seed\'s good run from its bad one', async () => {
  assert.equal(await judge(seed.judge.cases.good), 'verified'); assert.equal(await judge(seed.judge.cases.bad), 'unverified');
  assert.equal(await judge(null), 'refused'); assert.equal(await inLane(seed.boundary.inLane), true); assert.equal(await inLane(seed.boundary.outOfLane), false);
  assert.ok(seed.purpose.length >= 20 && seed.purpose.length <= 400);
});

test('once the run is published, nothing on the page says it was not made, and the reading follows the run\'s own numbers', async () => {
  const published = JSON.parse(read('data/published.json')), readme = read('README.md');
  if (published.run !== true) { assert.ok(html.includes('the real run has not been made')); return; }
  const run = JSON.parse(read('data/run.json')), C = (await import('../src/claims.mjs')).default;
  const visible = html.slice(html.indexOf('<body>'), html.indexOf('<script type="module">'));   // what a reader sees, not the script's fallback text
  for (const stale of ['not answered yet', 'has not been made', 'Only a small trial', 'Nothing yet', 'When the run lands', 'nothing to read here']) assert.ok(!visible.includes(stale), `the page still says "${stale}"`);
  for (const stale of ['sealing now** | nothing is measured', 'Not run yet']) assert.ok(!readme.includes(stale), `the README still says "${stale}"`);
  const apart = run.pairs.filter((p) => p.family === 'independent'), kin = run.pairs.filter((p) => p.family === 'same');
  for (const p of apart) assert.ok(visible.includes(`From ${p.donor} to ${p.recipient}: ${p.cross} of ${p.n} tests crossed, and ${p.shuffled} through a scrambled map.`));
  for (const p of kin) assert.ok(visible.includes(`${p.cross} ${visible.includes(`${p.cross} times against ${p.native}`) ? 'times ' : ''}against ${p.native}`), `${p.donor} → ${p.recipient}`);
  const v = C.verdicts(run), fails = v.filter((x) => x.pass === false).map((x) => x.id);
  assert.ok(visible.includes(`${v.filter((x) => x.pass === true).length} of the six tests passed.`));
  for (const id of fails) assert.ok(visible.includes(id), `${id} failed but is not named`);
  // a map whose scale is near 0 is named as carrying nothing; a map that is not, is not
  for (const p of apart) {
    const w = run.choices.widths[`${p.donor}--${p.recipient}`], s = w.maps[`w${w.width}`].scale;
    assert.equal(visible.includes(`so the map from ${p.donor} to ${p.recipient} could carry nothing`) || visible.includes(`the map from ${p.donor} to ${p.recipient} could carry nothing`), s < 0.1, `${p.donor} → ${p.recipient}, scale ${s}`);
  }
  // the kernel's words, with one trade word said plainly; every number is the kernel's
  assert.ok(!visible.replace(/<details[\s\S]*?<\/details>/g, '').includes('held-out'), 'a trade word before any click (the pass marks, behind a click, keep the kernel\'s wording)');
  for (const x of v) assert.ok(visible.includes(x.result.replaceAll('held-out', 'unseen').replace(/'/g, '&#39;')), `${x.id}'s result is not on the page as the kernel wrote it`);
});
