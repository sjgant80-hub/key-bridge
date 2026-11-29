import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, cpSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { sealed, check, make, HANDS } from '../scripts/seal.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const sha = (b) => createHash('sha256').update(b).digest('hex');

// a copy of every file the seal covers, in a folder of its own, so the real repository is never touched
function copy() {
  const dir = mkdtempSync(join(tmpdir(), 'kb-seal-'));
  for (const f of sealed(ROOT)) { mkdirSync(join(dir, f, '..'), { recursive: true }); cpSync(join(ROOT, f), join(dir, f)); }
  return dir;
}

test('the seal covers every file that can change a result: the kernels, the claims, the run\'s hands, its models and its facts', () => {
  const s = sealed(ROOT);
  for (const f of ['src/bridge.mjs', 'src/plan.mjs', 'src/claims.mjs', 'CLAIMS.md', 'bench/kb.mjs', 'bench/kb.py', 'bench/models.mjs', 'data/raw-manifest.json']) assert.ok(s.includes(f), `${f} is not sealed`);
  assert.deepEqual(HANDS, ['bench/kb.mjs', 'bench/kb.py', 'bench/models.mjs', 'data/raw-manifest.json']);
  for (const f of s) assert.ok(existsSync(join(ROOT, f)), `${f} is sealed but not in the repository`);
});

test('a seal is whole only while every sealed file has its bytes, and every file that should be sealed is in it', () => {
  const dir = copy();
  try {
    assert.deepEqual(check(dir), { exists: false, hash: null, changed: [], missing: sealed(dir) }, 'no seal yet');
    const m = make(dir), s = check(dir);
    assert.equal(m.files, sealed(dir).length);
    assert.deepEqual([s.exists, s.changed, s.missing], [true, [], []]);
    assert.equal(s.hash, sha(readFileSync(join(dir, 'SEAL.json'))), 'the hash is of the seal file\'s own bytes');
    writeFileSync(join(dir, 'bench/kb.py'), readFileSync(join(dir, 'bench/kb.py'), 'utf8') + '\n# one line more\n');
    assert.deepEqual(check(dir).changed, ['bench/kb.py'], 'a change to the hands breaks the seal');
    rmSync(join(dir, 'bench/models.mjs'));
    assert.deepEqual(check(dir).changed, ['bench/kb.py', 'bench/models.mjs'], 'a sealed file gone breaks the seal');
    const seal = JSON.parse(readFileSync(join(dir, 'SEAL.json'), 'utf8'));
    delete seal.files['data/raw-manifest.json'];
    writeFileSync(join(dir, 'SEAL.json'), JSON.stringify(seal));
    assert.deepEqual(check(dir).missing, ['data/raw-manifest.json'], 'a seal that leaves a file out is not whole');
    writeFileSync(join(dir, 'CLAIMS.md'), 'a line\r\n');
    assert.throws(() => make(dir), /carriage return/, 'the seal hashes LF bytes only');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the runner refuses a measured run without a whole seal, keeps its cache under the seal, and writes the seal into the run', () => {
  const kb = readFileSync(join(ROOT, 'bench/kb.mjs'), 'utf8');
  assert.match(kb, /if \(!SMOKE\) \{\n  const s = sealCheck\(ROOT\)/);
  assert.match(kb, /if \(!s\.exists\) \{[^\n]*process\.exit\(3\)/);
  assert.match(kb, /if \(bad\.length\) \{[^\n]*process\.exit\(3\)/);
  assert.ok(kb.includes("SMOKE ? 'kb-smoke' : `kb-${SEAL.slice(0, 12)}`"), 'the cache is the seal\'s own');
  assert.ok(kb.includes("const run = { v: 'key-bridge-run/1', seal: SEAL,"), 'the run records the seal');
});

test('a run on file counts only with the seal it was made under, and that seal is still whole', () => {
  const at = join(ROOT, 'data/run.json');
  if (!existsSync(at)) return;
  const run = JSON.parse(readFileSync(at, 'utf8')), s = check(ROOT);
  assert.equal(run.smoke, null, 'a smoke test is never a run');
  assert.ok(s.exists, 'a run with no seal');
  assert.equal(run.seal, s.hash, 'the run was made under another seal');
  assert.deepEqual([s.changed, s.missing], [[], []], 'the seal is not whole');
});
