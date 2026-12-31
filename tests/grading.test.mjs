import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers.mjs';
const L = load();
const base = async () => { const d = L.makeDemo(5, 7, 'rest'); return L.analyze(d.raw, { age: 45, rr: d.rr, acc: d.acc }); };

test('J-point uses the -100..200 µV normal range', async () => {
  const A = await base(), R = L.refsFor(45, 'M', 'rest', 'lying'), meta = { ctx: 'rest', pos: 'lying', gap: 0 };
  assert.equal(L.gradeAll({ ...A, jAmp: -81 }, meta, R).j.g, 'norm');
  assert.equal(L.gradeAll({ ...A, jAmp: -120 }, meta, R).j.g, 'bord');
  assert.equal(L.gradeAll({ ...A, jAmp: -200 }, meta, R).j.g, 'out');
});

test('a single borderline value does not make the overall verdict borderline', async () => {
  const A = await base(), R = L.refsFor(45, 'M', 'rest', 'lying'), meta = { ctx: 'rest', pos: 'lying', gap: 0 };
  const V1 = L.overallVerdict(L.gradeAll({ ...A, jAmp: -120 }, meta, R));
  assert.notEqual(V1.g, 'bord');
  const V2 = L.overallVerdict(L.gradeAll({ ...A, jAmp: -120, qrs: 110 }, meta, R));
  assert.equal(V2.g, 'bord');
});

test('QTc limits depend on sex', async () => {
  const A = await base(), meta = { ctx: 'rest', pos: 'lying', gap: 0 }, qs = v => ({ qtc: v, qtcF: v, hr: 60, sec: 300, beats: 300, spans: [] });
  assert.equal(L.gradeAll({ ...A, qtcSteady: qs(445) }, meta, L.refsFor(50, 'M', 'rest', 'lying')).qtc.g, 'bord');
  assert.equal(L.gradeAll({ ...A, qtcSteady: qs(445) }, meta, L.refsFor(50, 'F', 'rest', 'lying')).qtc.g, 'norm');
  const g = L.gradeAll({ ...A, qtcSteady: qs(520) }, meta, L.refsFor(50, 'F', 'rest', 'lying')).qtc;
  assert.equal(g.g, 'out'); assert.ok(g.urgent);
});

test('HRV is not graded during training or meditation', async () => {
  const A = await base();
  assert.equal(L.gradeAll(A, { ctx: 'training', pos: 'walking' }, L.refsFor(40, 'M', 'training', 'walking')).rmssd.g, 'na');
  assert.equal(L.gradeAll(A, { ctx: 'meditation', pos: 'seated' }, L.refsFor(40, 'M', 'meditation', 'seated')).rmssd.g, 'na');
});

test('report escapes user-supplied text', async () => {
  const A = await base();
  const html = L.renderReport(A, { start: Date.now(), ctx: 'rest', pos: 'lying', notes: '<img src=x onerror=alert(1)>', device: '<b>x</b>', battery: '<script>' },
    { name: '<svg onload=alert(1)>', sex: 'M', dob: '1985-01-01' }, []);
  assert.ok(!/<img src=x/.test(html) && !/<svg onload/.test(html) && !/<b>x<\/b>/.test(html) && !/battery <script>/.test(html));
});

test('noisy recording: extra beats are not graded and the verdict leads with a signal warning', async () => {
  const d = L.makeDemo(8, 7, 'rest'), A = await L.analyze(d.raw, { age: 45, rr: d.rr });
  const R = L.refsFor(45, 'M', 'rest', 'lying');
  const clean = L.gradeAll({ ...A, noisePct: 1 }, { ctx: 'rest', pos: 'lying', gap: 0 }, R);
  assert.notEqual(clean.ect.g, 'na'); assert.ok(!/signal/i.test(L.overallVerdict(clean).head));
  for (const [noise, word] of [[12, 'Partly noisy'], [25, 'Poor signal']]) {
    const G = L.gradeAll({ ...A, noisePct: noise }, { ctx: 'rest', pos: 'lying', gap: 0 }, R), V = L.overallVerdict(G);
    assert.equal(G.ect.g, 'na', 'extra beats not graded'); assert.ok(G.ect.unreliable);
    assert.ok(V.head.startsWith(word), V.head); assert.notEqual(V.g, 'norm'); assert.notEqual(V.g, 'fav');
  }
});

test('sleep: lying is assumed, no position asked, and no training zones on the charts', async () => {
  const d = L.makeDemo(8, 7, 'rest'), A = await L.analyze(d.raw, { age: 45, rr: d.rr, ctx: 'sleep' });
  const html = L.renderReport(A, { ctx: 'sleep', pos: '', start: Date.now(), gap: 0 }, { sex: 'M', dob: '1980-01-01' }, []);
  assert.ok(!/Position not set/.test(html), 'no "Position not set"');
  assert.ok(/Lying/.test(html), 'shown as lying');
  assert.ok(!/ zone<\/text>/.test(html) && !/Time in heart-rate zones/.test(html), 'no zone bands or time in zones');
  const T = L.renderReport(A, { ctx: 'training', start: Date.now(), gap: 0 }, { sex: 'M', dob: '1980-01-01' }, []);
  assert.ok(/Time in heart-rate zones/.test(T), 'training keeps its zones');
});

test('noisy recording: unusable time counts even with no beats in it; no range beside ungraded ectopy; pauses keep their grade', async () => {
  const d = L.makeDemo(10, 7, 'rest'), x = Int32Array.from(d.raw); x.fill(0, 180 * 130, 300 * 130);   // 2 of 10 minutes flat
  const A = await L.analyze(x, { age: 45, rr: d.rr });
  assert.ok(A.unusablePct >= 18, `unusable time ${A.unusablePct}`);
  const R = L.refsFor(45, 'M', 'rest', 'lying'), G = L.gradeAll(A, { ctx: 'rest', pos: 'lying', gap: 0 }, R);
  assert.notEqual(G.quality.g, 'norm', 'signal quality not "good"'); assert.ok(G.ect.unreliable, 'extra beats not graded');
  const html = L.renderReport(A, { ctx: 'rest', pos: 'lying', start: Date.now(), gap: 0 }, { sex: 'M', dob: '1980-01-01' }, []);
  const row = html.split('<tr').find(r => r.includes('Ectopic beats (unreliable'));
  assert.ok(row && /<td class="ref">—<\/td>/.test(row), 'no reference range beside the ungraded ectopy row');
  // an outside-range pause still shows on the combined tile when extra beats are unreliable
  const P = { ...A, pauses: [{ k: 100, ms: 3200, time: 400 }] }, GP = L.gradeAll(P, { ctx: 'rest', pos: 'lying', gap: 0 }, R);
  assert.equal(GP.pause.g, 'out', 'a 3.2-s pause is outside the normal range');
  const tile = L.renderReport(P, { ctx: 'rest', pos: 'lying', start: Date.now(), gap: 0 }, { sex: 'M', dob: '1980-01-01' }, []).split('Ectopy &amp; pauses')[1].slice(0, 400);
  assert.ok(/Outside/.test(tile), 'pause grade kept on the tile');
});

test('summary: when extra beats are not assessed, the rhythm row never says normal, even with none found', async () => {
  const d = L.makeDemo(10, 7, 'rest'), x = Int32Array.from(d.raw); x.fill(0, 70 * 130, 160 * 130);
  const A = await L.analyze(x, { age: 45, rr: d.rr });
  L.renderReport({ ...A, events: [], ectopicBeats: 0, pauses: [] }, { ctx: 'rest', pos: 'lying', start: Date.now(), gap: 0 }, { sex: 'M', dob: '1980-01-01' }, []);
  const row = L.lastSummary().split('<div class="sum-row">').find(r => r.startsWith('<span>Rhythm'));
  assert.ok(row, 'rhythm row'); assert.ok(!/Regular/.test(row) && !/Within normal/.test(row), row);
  assert.ok(/unreliable: noisy signal/.test(row), 'says why');
});

test('signal quality: the explanation names flat or noisy time, and the graded value is the one shown beside the range', async () => {
  const d = L.makeDemo(10, 7, 'rest'), x = Int32Array.from(d.raw); x.fill(0, 180 * 130, 300 * 130);
  const A = await L.analyze(x, { age: 45, rr: d.rr }), R = L.refsFor(45, 'M', 'rest', 'lying');
  const G = L.gradeAll(A, { ctx: 'rest', pos: 'lying', gap: 0 }, R);
  assert.ok(!/Bluetooth/.test(G.quality.text) && !/ 0\.0 %/.test(G.quality.text), G.quality.text);
  assert.ok(/flat|without strap contact/.test(G.quality.text), 'says the signal was flat or lost');
  // Bluetooth gap and flat signal: the row's value is the graded one
  const y = Int32Array.from(d.raw); y.fill(L.GAP, 60 * 130, 84 * 130); y.fill(0, 180 * 130, 198 * 130);
  const B = await L.analyze(y, { age: 45, rr: d.rr }), meta = { ctx: 'rest', pos: 'lying', start: Date.now(), gap: 24 * 130 };
  const GB = L.gradeAll(B, meta, R), html = L.renderReport(B, meta, { sex: 'M', dob: '1980-01-01' }, []);
  const row = html.split('<tr').find(r => r.includes('Unusable signal'));
  const shown = parseFloat(row.match(/<td class="val">([\d.]+)/)[1]);
  assert.ok(Math.abs(shown - GB.quality.unusable) < 0.01, `shown ${shown} vs graded ${GB.quality.unusable}`);
  assert.equal(GB.quality.g, shown > 20 ? 'out' : shown >= 5 ? 'bord' : 'norm', 'badge matches the value beside the range');
});
