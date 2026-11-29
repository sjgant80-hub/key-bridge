// app.js — the page. The kernels above it are this build's gated code, inlined byte for byte; the house kit draws.
// Every number it writes is worked out here from data/run.json by src/claims.mjs. With no run, it says "sealing now".
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const getJSON = async (p) => { try { const r = await fetch(p); return r.ok ? await r.json() : null; } catch { return null; } };
const SEALING = '<span class="tag gd">sealing now</span>';
const S = { run: null, verdicts: [], crystal: null };
// the claims kernel is sealed, so its words cannot change; on the page one trade word in its labels and results is
// said in plain words. Every number is the kernel's own. The pass marks, behind a click, keep the kernel's wording.
const plain = (s) => String(s ?? '').replaceAll('held-out', 'unseen');

// the lines that say what the run showed, each count read from data/run.json; with no run, the words before it
function lines() {
  if (!S.run) return ['That is the question. It is not answered yet. The six tests were written down first, and the real run has not been made. Only a small trial has run, and it proves nothing.',
    'Nothing yet. The six tests and their pass marks are written down. The run comes next. A test that fails will stay here, in red.',
    'Read the six tests below. When the run lands, press “Judge it again” and your own browser will rule on each one.',
    'When the run is on file, this line says what its numbers mean.', 'Until then, there is nothing to read here.',
    'Until then, there is nothing to read here.', 'Until then, there is nothing to read here.'];
  const pass = S.verdicts.filter((v) => v.pass === true).length, fail = S.verdicts.filter((v) => v.pass === false).map((v) => v.id);
  const P = Array.isArray(S.run.pairs) ? S.run.pairs : [], apart = P.filter((p) => p.family === 'independent'), kin = P.filter((p) => p.family === 'same');
  const best = apart.reduce((b, p) => (!b || p.cross * b.n > b.cross * p.n ? p : b), null);
  const and = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs.join(''));
  const failed = fail.length ? ` ${and(fail)} failed, and ${fail.length === 1 ? 'it stays' : 'they stay'} here, in red.` : '';
  const scaleOf = (p) => { const w = (S.run.choices && S.run.choices.widths || {})[`${p.donor}--${p.recipient}`], m = w && w.maps && w.maps[`w${w.width}`]; return m && typeof m.scale === 'number' ? m.scale : null; };
  const flat = apart.filter((p) => scaleOf(p) !== null && scaleOf(p) < 0.1);
  const keptPct = (p) => Math.round((100 * p.kept.still) / p.kept.was), ks = P.map(keptPct);
  return [
    `That was the question, and the run is in: ${pass} of the six tests passed. Between two AIs trained apart, a fact crossed in ${best ? `${best.cross} of ${best.n}` : 'none of the'} tests at best.`,
    `${pass} of the six tests passed.${failed} The result below says what the numbers mean.`,
    'Read the result and the six tests below. Then press “Judge it again”, and your own browser will rule on each one.',
    `What the numbers mean, for the two AIs trained apart. ${apart.map((p) => `From ${p.donor} to ${p.recipient}: ${p.cross} of ${p.n} tests crossed, and ${p.shuffled} through a scrambled map.`).join(' ')}`,
    `${apart.map((p) => `The map from ${p.donor} to ${p.recipient} had a scale of ${scaleOf(p) === null ? 'none' : String(Number(scaleOf(p).toPrecision(2)))}`).join('. ')}.${flat.length ? ` A scale near 0 shrinks every key to almost one point, so ${flat.map((p) => `the map from ${p.donor} to ${p.recipient}`).join(' and ')} could carry nothing.` : ''}`,
    `Between an AI and its own fine-tune, the fact crossed ${kin.map((p, i) => (i === 0 ? `${p.cross} times against ${p.native} with the AI's own key` : `${p.cross} against ${p.native} the other way`)).join(', and ')}.`,
    `Even for the same fact, a key passed through the map kept only ${Math.min(...ks)}% to ${Math.max(...ks)}% of the answers the AI already had right. The test asked for ${CLAIMS.BARS.keptPercent}%.`,
  ];
}
function render() {
  S.verdicts = CLAIMS.verdicts(S.run);
  [$('subLine').textContent, $('provedLine').textContent, $('startLine').textContent, $('readLine').textContent, $('readMore').textContent, $('readKin').textContent, $('readKept').textContent] = lines();
  const rc = CLAIMS.receipts(S.run);
  $('receipts').innerHTML = rc.length ? rc.map((r) => `<div class="stat reveal"><div class="n"><span class="was">${esc(r.was)}</span><span class="arrow">→</span><span class="now">${esc(r.now)}</span></div><div class="lab">${esc(plain(r.label))}</div><a class="src" href="data/run.json">receipt: the recorded run ↗</a></div>`).join('') : `<div class="stat reveal"><div class="n"><span class="wait">—</span></div><div class="lab">The first sealed run. ${SEALING}</div></div>`;
  $('claimStack').innerHTML = S.verdicts.map((v) => `<div class="srow ${v.pass === false ? 'red' : v.pass === null ? 'gold' : ''}"><div class="d">${v.id}</div><div class="nm"><b>${esc(v.name)}</b><span>${esc(plain(v.result))}</span>${v.pass === true ? '<span class="tag cy">pass</span>' : v.pass === false ? '<span class="tag rd">fail · kept</span>' : SEALING}</div></div>`).join('');
  const n = (p) => S.verdicts.filter((v) => v.pass === p).length;
  // each test's pass mark, word for word as the kernel holds it
  if ($('bars')) $('bars').innerHTML = CLAIMS.CLAIMS.map((c) => `<p><b>${c.id} · ${esc(c.name)}.</b> ${esc(c.bar[0].toUpperCase() + c.bar.slice(1))}.</p>`).join('') + '<p>Registered in <a href="CLAIMS.md">CLAIMS.md</a> before any model was run.</p>';
  $('facet').innerHTML = S.run ? `${n(true)} tests passed · ${n(false)} failed and kept · ${n(null)} not yet run · point at a face` : 'Sealing now · the gold faces are its six tests';
  if (S.crystal) S.crystal.setFaces(Array.from({ length: 32 }, (_, i) => (S.verdicts[i] ? (S.verdicts[i].pass === true ? 1 : S.verdicts[i].pass === false ? 3 : 2) : 0)));
}
function rejudge() {
  const again = CLAIMS.verdicts(S.run);
  $('rejudgeOut').innerHTML = S.run ? `<span class="pass">Judged again here.</span> ${again.map((v) => `${v.id} ${v.pass === true ? 'pass' : v.pass === false ? 'FAIL' : 'pending'}`).join(', ')}` : 'There is no recorded run yet: every test is still to be run.';
}
const ready = (async () => {
  const published = await getJSON('data/published.json');
  S.run = published && published.run ? await getJSON('data/run.json') : null;   // asked for only when it is on file
  render();
  $('rejudge').addEventListener('click', rejudge);
  S.crystal = CRYSTAL.mount($('crystal'), { energy: 0.9 });
  if (S.crystal) { render(); S.crystal.onHover((i) => { const v = S.verdicts[i]; if (v) $('facet').innerHTML = `<b>${v.id} ${esc(v.name)}</b> · ${v.pass === true ? 'pass' : v.pass === false ? 'FAIL, kept' : 'sealing now'} · ${esc(plain(v.result))}`; }); HOUSE.bindScroll(S.crystal, 0.9); }
  HOUSE.reveal(document); HOUSE.light(document);
})();
window.__build = { ready, S, render, rejudge };
