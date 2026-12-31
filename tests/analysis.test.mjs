import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './helpers.mjs';
const L = load();
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (±${tol})`);

test('resting recording: beats, ectopics, pause, HRV sources agree, breathing from motion', async () => {
  const d = L.makeDemo(46, 7, 'rest');
  const A = await L.analyze(d.raw, { age: 45, rr: d.rr, acc: d.acc });
  assert.equal(A.ectopicBeats, 4, 'four synthetic ectopic beats');
  assert.equal(A.pauses.length, 1, 'one 2.2 s pause');
  near(A.pauses[0].ms, 2220, 15, 'pause length');
  assert.equal(A.hrvSource, 'h10');
  near(A.rmssd, A.ecgRmssd, 1.5, 'strap vs ECG RMSSD');
  assert.equal(A.breathSource, 'acc');
  near(A.breath.median, 13.8, 0.5, 'breathing rate');
  near(A.qrs, 85, 15, 'QRS width');
  assert.ok(A.qtc > 350 && A.qtc < 450, 'QTc plausible');
});

test('meditation: slow breathing and strong coupling', async () => {
  const d = L.makeDemo(10, 7, 'meditation');
  const A = L.ctxView(await L.analyze(d.raw, { age: 45, rr: d.rr, acc: d.acc }), 'meditation');
  near(A.breath.median, 6, 0.4, 'breathing rate');
  assert.ok(A.breathShare > 60, 'breathing-linked HRV share');
});

test('training: peak heart rate and recovery; breathing falls back to ECG while walking', async () => {
  const d = L.makeDemo(20, 7, 'training');
  const A = await L.analyze(d.raw, { age: 35, rr: d.rr, acc: d.acc });
  near(A.exercise.peak, 166, 4, 'peak HR');
  assert.ok(A.exercise.hrr60 > 12, 'recovery after 1 minute');
  assert.equal(A.breathSource, 'ecg');
  assert.ok(A.stillPct < 60, 'movement detected');
});

test('motion-based breathing ignores slow body sway and rejects walking', () => {
  const fs = 12.5, n = 160 * fs, a = new Int16Array(3 * n);
  for (let i = 0; i < n; i++) { const t = i / fs, b = Math.sin(2 * Math.PI * 0.233 * t), sway = 6 * Math.sin(2 * Math.PI * 0.07 * t);
    a[3 * i] = Math.round(40 + 5 * b + sway); a[3 * i + 1] = Math.round(-990 + 3 * b); a[3 * i + 2] = Math.round(90 + 9 * b); }
  near(L.accBreathing({ fs, t0: 0, data: a }).median, 14, 0.4, 'breathing with sway');
  for (let i = 0; i < n; i++) a[3 * i + 1] = Math.round(-990 + 250 * Math.sin(2 * Math.PI * 1.7 * i / fs));
  assert.equal(L.accBreathing({ fs, t0: 0, data: a }), null);
});

test('short and empty recordings', async () => {
  const d = L.makeDemo(1, 4, 'rest');
  const A = await L.analyze(d.raw, { age: 40, rr: d.rr, acc: d.acc });
  assert.ok(A.rmssd > 0 && A.breath, '1-minute reading analysed');
  await assert.rejects(L.analyze(new Int32Array(130 * 10), {}), /shorter than 30 seconds/);
});

test('weak, fuzzy signal: false beats between real ones are not counted as extra beats or set the heart rate', async () => {
  const d = L.makeDemo(12, 7, 'rest');
  const clean = await L.analyze(d.raw, { age: 45 });
  // minutes 3 to 8: the QRS shrinks to a third, muscle noise rises, and spikes land between most beats
  const x = Int32Array.from(d.raw), FS = 130; let s = 1;
  const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296) - 0.5;
  let lo = Infinity, hi = -Infinity; for (let i = 0; i < 4 * FS; i++) { lo = Math.min(lo, x[i]); hi = Math.max(hi, x[i]); }
  const R = hi - lo, base = x.slice(0, 4 * FS).reduce((a, b) => a + b, 0) / (4 * FS);
  for (let i = 180 * FS; i < 480 * FS; i++) x[i] = base + 0.35 * (x[i] - base) + R * 0.06 * rnd();
  for (const b of clean.r.filter(r => r > 180 * FS && r < 478 * FS)) if (rnd() > 0.3) {
    const at = b + Math.round((0.35 + 0.3 * (rnd() + 0.5)) * 0.9 * FS); for (let j = -2; j <= 2; j++) x[at + j] += R * 0.4 * (1 - Math.abs(j) / 3);
  }
  const A = await L.analyze(x, { age: 45 });
  assert.equal(clean.falseBeats, 0, 'nothing is removed from a clean recording');
  assert.ok(A.ectopicBeats <= clean.ectopicBeats + 1, `extra beats ${A.ectopicBeats} vs ${clean.ectopicBeats} clean`);
  // blips that split an interval unevenly are removed (ones almost exactly halfway are kept: a faster rhythm looks the same)
  assert.ok(A.falseBeats >= 20 && Math.abs(A.beats - clean.beats) <= 0.03 * clean.beats, `false beats removed: ${A.beats} beats vs ${clean.beats} clean (${A.falseBeats} removed)`);
  near(A.maxHR.v, clean.maxHR.v, 2, 'max HR'); near(A.minHR.v, clean.minHR.v, 2, 'min HR');
  const old = await L.analyze(x, { age: 45, snrNoise: 0, snrShape: 0, snrPrem: 0, noiseEdge: 0, steady: 0, dropSplits: false });
  assert.ok(old.ectopicBeats > A.ectopicBeats + 3, 'the test signal does fool the checks when they are off');
});

test('max and min heart rate need a steady run of beats', async () => {
  const d = L.makeDemo(8, 7, 'rest');
  const A = await L.analyze(d.raw, { age: 45 }), B = await L.analyze(d.raw, { age: 45, steady: 0 });
  near(A.maxHR.v, B.maxHR.v, 3, 'a clean recording keeps its maximum'); near(A.minHR.v, B.minHR.v, 3, 'and its minimum');
});

// an ECG with beats at chosen times (the demo's normal beat shape, light noise), to test rules about beat timing
function ecgFromIntervals(intervalsMs, seed = 3, scale = () => 1) {
  const FS = 130, t = [0.5]; for (const iv of intervalsMs) t.push(t[t.length - 1] + iv / 1000);
  const n = Math.ceil((t[t.length - 1] + 1.5) * FS), y = new Float64Array(n); let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296) - 0.5;
  for (const [bi, tc] of t.entries()) {
    const sc = scale(bi);
    for (let i = Math.max(0, Math.floor((tc - 0.35) * FS)); i <= Math.min(n - 1, Math.ceil((tc + 0.7) * FS)); i++) {
      const dt = i / FS - tc; let v = 0;
      for (const [a, mu, sg] of [[110, -0.17, 0.022], [-90, -0.03, 0.008], [1250, 0, 0.0105], [-300, 0.028, 0.0105], [310, 0.285, 0.044]]) v += a * Math.exp(-((dt - mu) ** 2) / (2 * sg * sg));
      y[i] += sc * v;
    }
  }
  return Int32Array.from(y, v => Math.round(v + 8 * rnd()));
}
const repeat = (pattern, total) => { const out = []; while (out.length < total) out.push(...pattern); return out.slice(0, total); };

test('max heart rate: an unsteady five-beat window cannot set it; with no steady window, still a five-beat median', async () => {
  // 1 s beats with a stretch alternating 720 and 1000 ms: a five-beat median there says 83 bpm, but the rate isn't steady
  const iv = [...repeat([1000], 60), ...repeat([720, 1000], 12), ...repeat([1000], 60)];
  const A = await L.analyze(ecgFromIntervals(iv), { age: 45 }), B = await L.analyze(ecgFromIntervals(iv), { age: 45, steady: 0 });
  assert.ok(B.maxHR.v > 80, `without the check the alternating stretch sets the maximum (${B.maxHR.v.toFixed(0)})`);
  assert.ok(A.maxHR.v < 65, `with it, the maximum comes from steady beats (${A.maxHR.v.toFixed(0)})`);
  // nothing steady at all (800, 1000, 1200 ms repeating): five-beat medians, not single intervals (75 or 50 bpm)
  const C = await L.analyze(ecgFromIntervals(repeat([800, 1000, 1200], 150)), { age: 45 });
  near(C.maxHR.v, 60, 3, 'max'); near(C.minHR.v, 60, 3, 'min');
});

test('false-beat removal keeps a regular run of full-size beats at twice the rate', async () => {
  const iv = [...repeat([1000], 60), ...repeat([500], 20), ...repeat([1000], 70)];
  const A = await L.analyze(ecgFromIntervals(iv), { age: 45 });
  assert.equal(A.falseBeats, 0, 'nothing removed');
  assert.ok(A.maxHR.v > 110, `the 120 bpm stretch is kept (${A.maxHR.v.toFixed(0)})`);
});

test('full-size beats in an alternating rhythm on a fair signal are never removed for their timing alone', async () => {
  // 400/600 ms pairs (bigeminy-like) between one-second beats: every beat full size
  const iv = [...repeat([1000], 60), ...repeat([400, 600], 24), ...repeat([1000], 70)];
  const A = await L.analyze(ecgFromIntervals(iv), { age: 45 });
  assert.equal(A.falseBeats, 0, 'nothing removed');
  assert.ok(A.maxHR.v > 90, `the faster stretch is kept (${A.maxHR.v.toFixed(0)})`);
});

test('unusable time: a one-sample last block counts for one sample; gaps and noise share one denominator', async () => {
  const d = L.makeDemo(10, 7, 'rest');
  const A = await L.analyze(d.raw, { age: 45 }), B = await L.analyze(Int32Array.from([...d.raw, d.raw[d.raw.length - 1]]), { age: 45 });
  assert.ok(B.unusablePct - A.unusablePct < 0.5, `one extra sample adds almost nothing (${A.unusablePct.toFixed(2)} → ${B.unusablePct.toFixed(2)})`);
  // a 60-s Bluetooth gap and 54 s of flat signal: each stretch counted once (noisy blocks, plus beats found missing just
  // after the gap), never the parts added up
  const x = Int32Array.from(d.raw); x.fill(L.GAP, 60 * 130, 120 * 130); x.fill(0, 180 * 130, 234 * 130);
  const C = await L.analyze(x, { age: 45 });
  assert.ok(C.unusablePct >= C.noiseTimePct && C.unusablePct < 23, `combined ${C.unusablePct.toFixed(2)} %, noisy blocks ${C.noiseTimePct.toFixed(2)} %`);
  assert.ok(C.gapPct > 9.5 && C.gapPct < 10.5, `gap ${C.gapPct.toFixed(2)} %`);
});

test('a faster run with alternating beat sizes is kept; beats over 200 bpm count as fast beats', async () => {
  // 1 s beats, then 20 at 500 ms where every other beat is 65 % of the size (evenly spaced: a real faster rhythm)
  const iv = [...repeat([1000], 60), ...repeat([500], 20), ...repeat([1000], 70)];
  const A = await L.analyze(ecgFromIntervals(iv, 3, b => (b > 60 && b <= 80 && b % 2) ? 0.65 : 1), { age: 45 });
  assert.equal(A.falseBeats, 0, 'nothing removed');
  assert.ok(A.maxHR.v > 110, `the 120 bpm stretch is kept (${A.maxHR.v.toFixed(0)})`);
  // twelve clean 280 ms intervals (214 bpm): counted in "beats over 150 bpm", not dropped by the HRV interval limits
  const B = await L.analyze(ecgFromIntervals([...repeat([1000], 60), ...repeat([280], 12), ...repeat([1000], 60)]), { age: 45 });
  assert.ok(B.tachyPct > 5, `fast beats counted (${B.tachyPct.toFixed(2)} %)`);
});
