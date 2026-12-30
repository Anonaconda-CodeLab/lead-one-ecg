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
