/* ===== {{APP_NAME}} · report renderer (A4, SVG charts in mm) =====
   Copyright (C) 2026 Anonaconda Code Lab
   SPDX-License-Identifier: GPL-3.0-or-later
*/
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (v, d = 0) => (v == null || !isFinite(v)) ? '—' : Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
let _uid = 0; const uid = p => p + (++_uid);

function niceTicks(lo, hi, count = 5) {
  const span = hi - lo || 1, raw = span / count, mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => span / s <= count) || 10 * mag;
  const out = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}
function timeTicks(startMs, dur) {
  const steps = [60, 120, 300, 600, 900, 1800, 3600, 7200];
  const step = steps.find(s => dur / s <= 8) || 7200;
  const t0 = startMs / 1000, out = [];
  for (let a = Math.ceil(t0 / step) * step; a <= t0 + dur; a += step) out.push(a - t0);
  return out;
}

/* generic time-series frame */
function frame({ W, H, padL = 10, padR = 4, padT = 3, padB = 6, x0, x1, y0, y1, yTicks, yFmt = v => v, startMs, xLabel = true }) {
  const iw = W - padL - padR, ih = H - padT - padB;
  const X = v => padL + (v - x0) / (x1 - x0) * iw, Y = v => padT + ih - (v - y0) / (y1 - y0) * ih;
  let g = '';
  for (const v of yTicks) {
    g += `<line x1="${padL}" x2="${W - padR}" y1="${Y(v).toFixed(2)}" y2="${Y(v).toFixed(2)}" stroke="var(--p-line)" stroke-width="0.2"/>`;
    g += `<text x="${padL - 1.4}" y="${(Y(v) + 0.9).toFixed(2)}" text-anchor="end" font-size="2.3" fill="var(--p-muted)" font-family="var(--f-mono)">${yFmt(v)}</text>`;
  }
  if (xLabel) for (const t of timeTicks(startMs, x1)) {
    if (t < x0) continue;
    const lab = new Date(startMs + t * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    g += `<line x1="${X(t).toFixed(2)}" x2="${X(t).toFixed(2)}" y1="${padT}" y2="${H - padB + 0.8}" stroke="var(--p-line)" stroke-width="0.2"/>`;
    g += `<text x="${X(t).toFixed(2)}" y="${H - padB + 3.4}" text-anchor="middle" font-size="2.3" fill="var(--p-muted)" font-family="var(--f-mono)">${lab}</text>`;
  }
  g += `<line x1="${padL}" x2="${W - padR}" y1="${padT + ih}" y2="${padT + ih}" stroke="var(--p-ink)" stroke-width="0.25"/>`;
  return { g, X, Y, iw, ih, padL, padT, padR, padB };
}

/* range bar for measurement rows */
function rangeBar(v, lo, hi, opts = {}) {
  const W = 44, H = 5;
  if (v == null || !isFinite(v) || lo == null) return `<svg viewBox="0 0 ${W} ${H}" width="44mm" height="5mm"><line x1="1" x2="${W - 1}" y1="2.5" y2="2.5" stroke="var(--p-line)" stroke-width="0.6" stroke-linecap="round"/></svg>`;
  const span = hi - lo || 1; let d0 = lo - 0.6 * span, d1 = hi + 0.6 * span;
  if (opts.floor0 !== false) d0 = Math.max(0, d0);
  if (opts.max != null) d1 = Math.min(opts.max, d1);
  d0 = Math.min(d0, v - 0.05 * span); d1 = Math.max(d1, v + 0.05 * span);
  const X = q => 1 + (q - d0) / (d1 - d0) * (W - 2), inR = v >= lo && v <= hi;
  return `<svg viewBox="0 0 ${W} ${H}" width="44mm" height="5mm" aria-hidden="true">
    <line x1="1" x2="${W - 1}" y1="2.5" y2="2.5" stroke="var(--p-line)" stroke-width="0.9" stroke-linecap="round"/>
    <line x1="${X(lo).toFixed(2)}" x2="${X(hi).toFixed(2)}" y1="2.5" y2="2.5" stroke="var(--p-ok-soft)" stroke-width="2.6"/>
    <line x1="${X(lo).toFixed(2)}" x2="${X(lo).toFixed(2)}" y1="1" y2="4" stroke="var(--p-ok)" stroke-width="0.25"/>
    <line x1="${X(hi).toFixed(2)}" x2="${X(hi).toFixed(2)}" y1="1" y2="4" stroke="var(--p-ok)" stroke-width="0.25"/>
    <circle cx="${X(v).toFixed(2)}" cy="2.5" r="1.45" fill="${opts.col || (inR ? 'var(--p-ok)' : 'var(--p-warn)')}" stroke="var(--p-bg)" stroke-width="0.5"/></svg>`;
}
function status(v, lo, hi) { if (v == null || !isFinite(v) || lo == null) return 'info'; return v < lo ? 'low' : v > hi ? 'high' : 'in'; }
function chip(st, txt) { const c = st === 'in' ? 'in' : st === 'info' ? 'info' : 'out'; return `<span class="chip ${c}">${esc(txt || (st === 'in' ? 'Within range' : st === 'low' ? 'Below range' : st === 'high' ? 'Above range' : '—'))}</span>`; }

/* ---------- charts ---------- */
function hrChart(A, startMs, pauses = [], recEnd = null, zones = true) {
  const W = 186, H = 66, tr = A.hrTrend; if (!tr.length) return '';
  const lo = Math.min(...tr.map(p => p.min)), hi = Math.max(...tr.map(p => p.max));
  const y0 = Math.max(0, Math.floor((lo - 8) / 10) * 10), y1 = Math.ceil((hi + 8) / 10) * 10;
  const F = frame({ W, H, x0: 0, x1: A.dur, y0, y1, yTicks: niceTicks(y0, y1, 5), startMs });
  let s = '';
  // zone bands within domain
  const zc = ['', 'var(--p-teal-soft)', 'var(--p-ok-soft)', 'var(--p-warn-soft)', 'var(--p-accent-soft)'];
  // training zone bands: training recordings only (asleep or at rest they mean nothing)
  if (zones) A.zones.forEach((z, i) => {
    if (!i) return; const a = Math.max(y0, z.bpmLo), b = Math.min(y1, i === 4 ? y1 : z.bpmHi); if (b <= a) return;
    s += `<rect x="${F.padL}" width="${F.iw}" y="${F.Y(b).toFixed(2)}" height="${(F.Y(a) - F.Y(b)).toFixed(2)}" fill="${zc[i]}" opacity=".7"/>`;
    s += `<text x="${W - F.padR - 1}" y="${(F.Y(b) + 2.6).toFixed(2)}" text-anchor="end" font-size="2.1" fill="var(--p-muted)">${z.name} zone</text>`;
  });
  for (const p of pauses) if (p.t1 > p.t0) { const xa = F.X(p.t0), xb = F.X(p.t1); s += `<rect x="${xa.toFixed(2)}" y="${F.padT}" width="${Math.max(0.4, xb - xa).toFixed(2)}" height="${F.ih}" fill="var(--p-soft)"/><text x="${((xa + xb) / 2).toFixed(2)}" y="${F.padT + 3}" text-anchor="middle" font-size="2" fill="var(--p-muted)">Paused</text>`; }
  if (recEnd != null) s += `<line x1="${F.X(recEnd).toFixed(2)}" x2="${F.X(recEnd).toFixed(2)}" y1="${F.padT}" y2="${F.padT + F.ih}" stroke="var(--p-teal)" stroke-width="0.35" stroke-dasharray="1.2 0.8"/><text x="${(F.X(recEnd) + 1).toFixed(2)}" y="${F.padT + 2.4}" font-size="2.1" fill="var(--p-teal)" font-weight="600">Recovery</text>`;
  // min-max band
  let band = '', line = '';
  tr.forEach((p, i) => { band += (i ? 'L' : 'M') + F.X(p.t).toFixed(2) + ' ' + F.Y(p.max).toFixed(2); });
  for (let i = tr.length - 1; i >= 0; i--) band += 'L' + F.X(tr[i].t).toFixed(2) + ' ' + F.Y(tr[i].min).toFixed(2);
  let prev = null;
  tr.forEach(p => { const gapped = prev && p.t - prev.t > A.hrBin * 2.5; line += (prev && !gapped ? 'L' : 'M') + F.X(p.t).toFixed(2) + ' ' + F.Y(p.hr).toFixed(2); prev = p; });
  s += `<path d="${band}Z" fill="var(--p-accent)" opacity=".13"/>`;
  s += `<path d="${line}" fill="none" stroke="var(--p-accent)" stroke-width="0.45" stroke-linejoin="round"/>`;
  // mean HR reference
  s += `<line x1="${F.padL}" x2="${W - F.padR}" y1="${F.Y(A.meanHR).toFixed(2)}" y2="${F.Y(A.meanHR).toFixed(2)}" stroke="var(--p-ink)" stroke-width="0.2" stroke-dasharray="1 1"/>`;
  s += `<text x="${F.padL + 1}" y="${(F.Y(A.meanHR) - 1).toFixed(2)}" font-size="2.2" fill="var(--p-ink)">Average ${fmt(A.meanHR)} bpm</text>`;
  // extremes
  const mk = (t, v, lab, up) => `<circle cx="${F.X(t).toFixed(2)}" cy="${F.Y(v).toFixed(2)}" r="0.8" fill="var(--p-ink)"/><text x="${F.X(t).toFixed(2)}" y="${(F.Y(v) + (up ? -1.6 : 3.4)).toFixed(2)}" text-anchor="middle" font-size="2.2" font-weight="600" fill="var(--p-ink)">${lab}</text>`;
  s += mk(A.maxHR.t, Math.min(y1, A.maxHR.v), 'Max ' + fmt(A.maxHR.v), true) + mk(A.minHR.t, Math.max(y0, A.minHR.v), 'Min ' + fmt(A.minHR.v), false);
  // ectopic events
  for (const e of A.events) s += `<path d="M${F.X(e.time).toFixed(2)} ${(F.padT + F.ih).toFixed(2)}l-0.9 -1.6h1.8z" fill="var(--p-warn)"/>`;
  for (const p of A.pauses) s += `<path d="M${F.X(p.time).toFixed(2)} ${(F.padT + F.ih).toFixed(2)}l-0.9 -1.6h1.8z" fill="var(--p-accent)"/>`;
  s += `<text x="1" y="${F.padT + 1}" font-size="2.2" fill="var(--p-muted)" transform="rotate(-90 1 ${F.padT + 1})" text-anchor="end">bpm</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Heart rate over time">${F.g}${s}</svg>`;
}
function zoneBar(A) {
  const W = 186, H = 13, tot = A.zones.reduce((a, z) => a + z.sec, 0) || 1;
  const cols = ['var(--p-faint)', 'var(--p-teal)', 'var(--p-ok)', 'var(--p-warn)', 'var(--p-accent)'];
  let x = 0, s = '', lab = '';
  A.zones.forEach((z, i) => {
    const w = z.sec / tot * W; if (w > 0) s += `<rect x="${x.toFixed(2)}" y="0" width="${Math.max(0.4, w).toFixed(2)}" height="3.2" fill="${cols[i]}"/>`; x += w;
    const lx = i * (W / 5);
    lab += `<rect x="${lx}" y="6" width="2.4" height="2.4" rx=".4" fill="${cols[i]}"/><text x="${lx + 3.4}" y="8.1" font-size="2.3" fill="var(--p-ink)" font-weight="600">${z.name}</text>`;
    lab += `<text x="${lx + 3.4}" y="11.6" font-size="2.1" fill="var(--p-muted)" font-family="var(--f-mono)">${i === 0 ? '<' + z.bpmHi : i === 4 ? '≥' + z.bpmLo : z.bpmLo + '–' + z.bpmHi} bpm · ${durShort(z.sec)}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Time in heart-rate zones"><rect x="0" y="0" width="${W}" height="3.2" rx="1" fill="var(--p-soft)"/>${s}${lab}</svg>`;
}
function hrHistogram(A) {
  const W = 186, H = 40, vals = [];
  for (let k = 1; k < A.beats; k++) if (A.nn[k]) vals.push(60000 / A.rr[k]);
  if (!vals.length) return '';
  const lo = Math.floor(Math.min(...vals) / 2) * 2, hi = Math.ceil(Math.max(...vals) / 2) * 2 + 2, nb = (hi - lo) / 2;
  const cnt = new Array(nb).fill(0); for (const v of vals) cnt[Math.min(nb - 1, Math.floor((v - lo) / 2))]++;
  const mx = Math.max(...cnt), padL = 10, padB = 6, padT = 2, iw = W - padL - 4, ih = H - padB - padT, bw = iw / nb;
  let s = '';
  for (const t of niceTicks(0, 100 * mx / vals.length, 3)) { const y = padT + ih - t / (100 * mx / vals.length) * ih; s += `<line x1="${padL}" x2="${W - 4}" y1="${y.toFixed(2)}" y2="${y.toFixed(2)}" stroke="var(--p-line)" stroke-width="0.2"/><text x="${padL - 1.4}" y="${(y + 0.8).toFixed(2)}" text-anchor="end" font-size="2.2" fill="var(--p-muted)" font-family="var(--f-mono)">${t}%</text>`; }
  cnt.forEach((c, i) => {
    const bpm = lo + i * 2, h = c / mx * ih, col = bpm < 50 ? 'var(--p-teal)' : bpm >= 100 ? 'var(--p-warn)' : 'var(--p-accent)';
    s += `<rect x="${(padL + i * bw + 0.15).toFixed(2)}" y="${(padT + ih - h).toFixed(2)}" width="${Math.max(0.3, bw - 0.3).toFixed(2)}" height="${h.toFixed(2)}" fill="${col}" opacity=".85"/>`;
    if (i % Math.ceil(nb / 14) === 0) s += `<text x="${(padL + i * bw).toFixed(2)}" y="${H - 2.4}" text-anchor="middle" font-size="2.2" fill="var(--p-muted)" font-family="var(--f-mono)">${bpm}</text>`;
  });
  s += `<line x1="${padL}" x2="${W - 4}" y1="${padT + ih}" y2="${padT + ih}" stroke="var(--p-ink)" stroke-width="0.25"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Heart rate distribution">${s}</svg>`;
}
function durShort(sec) { if (sec < 60) return Math.round(sec) + ' s'; const m = Math.round(sec / 60); return m >= 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : m + ' min'; }

function hrvChart(A, startMs, ref) {
  const W = 186, H = 38, w = A.hrvWin; if (!w.length) return '<p class="cap">Not enough clean beats to chart HRV over time.</p>';
  const vals = w.map(p => p.rmssd), y1 = Math.max(ref ? ref[1] * 1.25 : 0, Math.ceil(Math.max(...vals) / 10) * 10 + 10);
  const F = frame({ W, H, x0: 0, x1: A.dur, y0: 0, y1, yTicks: niceTicks(0, y1, 4), startMs });
  let s = ref ? `<rect x="${F.padL}" width="${F.iw}" y="${F.Y(ref[1]).toFixed(2)}" height="${(F.Y(ref[0]) - F.Y(ref[1])).toFixed(2)}" fill="var(--p-ok-soft)" opacity=".8"/><text x="${W - F.padR - 1}" y="${(F.Y(ref[1]) + 2.6).toFixed(2)}" text-anchor="end" font-size="2.1" fill="var(--p-ok)">Reference ${ref[0]}–${ref[1]} ms</text>` : '';
  // pNN50 bars (secondary, scaled 0-100 to full height)
  for (const p of w) { const x = F.X(p.t0), x2 = F.X(p.t1), h = p.pnn50 / 100 * F.ih; s += `<rect x="${(x + 0.15).toFixed(2)}" width="${Math.max(0.2, x2 - x - 0.3).toFixed(2)}" y="${(F.padT + F.ih - h).toFixed(2)}" height="${h.toFixed(2)}" fill="var(--p-teal)" opacity=".22"/>`; }
  let d = '', prev = null;
  for (const p of w) { const gap = prev && p.t0 - prev.t1 > 1; d += (prev && !gap ? 'L' + F.X(p.t0).toFixed(2) + ' ' + F.Y(p.rmssd).toFixed(2) : 'M' + F.X(p.t0).toFixed(2) + ' ' + F.Y(p.rmssd).toFixed(2)) + 'L' + F.X(p.t1).toFixed(2) + ' ' + F.Y(p.rmssd).toFixed(2); prev = p; }
  s += `<path d="${d}" fill="none" stroke="var(--p-teal)" stroke-width="0.55" stroke-linejoin="round"/>`;
  s += `<text x="${W - 0.5}" y="${F.padT + 1}" font-size="2.1" fill="var(--p-muted)" text-anchor="end">pNN50 bars: 0–100 %</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="HRV over time">${F.g}${s}</svg>`;
}
function gauge(v, ref) {
  const W = 62, H = 38, cx = 31, cy = 32, R = 25, max = 100, vv = Math.max(0, Math.min(max, v || 0));
  const ang = q => Math.PI * (1 - q / max), P = (q, r) => [cx + r * Math.cos(ang(q)), cy - r * Math.sin(ang(q))];
  const arc = (a, b, col) => { const [x0, y0] = P(a, R), [x1, y1] = P(b, R); return `<path d="M${x0.toFixed(2)} ${y0.toFixed(2)}A${R} ${R} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}" fill="none" stroke="${col}" stroke-width="5.2"/>`; };
  let s = arc(0, ref[0], 'var(--p-warn-soft)') + arc(ref[0], ref[1], 'var(--p-ok)') + arc(ref[1], max, 'var(--p-teal-soft)');
  for (const q of [0, 20, 40, 60, 80, 100]) { const [x, y] = P(q, R + 4.6); s += `<text x="${x.toFixed(2)}" y="${(y + 0.8).toFixed(2)}" text-anchor="middle" font-size="2.1" fill="var(--p-muted)" font-family="var(--f-mono)">${q}</text>`; }
  const [ax, ay] = P(vv, R - 6.5), [bx, by] = P(vv, R + 2.8);
  s += `<line x1="${ax.toFixed(2)}" y1="${ay.toFixed(2)}" x2="${bx.toFixed(2)}" y2="${by.toFixed(2)}" stroke="var(--p-ink)" stroke-width="1.1" stroke-linecap="round"/>`;
  s += `<text x="${cx}" y="${cy - 2}" text-anchor="middle" font-size="10" font-weight="500" font-family="var(--f-mono)" fill="var(--p-ink)">${fmt(v)}</text>`;
  s += `<text x="${cx}" y="${cy + 2}" text-anchor="middle" font-size="2.3" fill="var(--p-muted)">ms RMSSD</text>`;
  s += `<text x="${cx - R}" y="${cy + 4.6}" text-anchor="middle" font-size="2.1" fill="var(--p-warn)">Sympathetic</text><text x="${cx + R}" y="${cy + 4.6}" text-anchor="middle" font-size="2.1" fill="var(--p-teal)">Parasympathetic</text>`;
  return `<svg viewBox="0 0 ${W} ${H + 3}" role="img" aria-label="HRV gauge">${s}</svg>`;
}
function scatter({ pts, xr, yr, xLab, yLab, W = 88, H = 57, identity = false, ellipse = null, band = null }) {
  const padL = 11, padB = 8, padT = 2, padR = 2, iw = W - padL - padR, ih = H - padT - padB;
  const X = v => padL + (v - xr[0]) / (xr[1] - xr[0]) * iw, Y = v => padT + ih - (v - yr[0]) / (yr[1] - yr[0]) * ih;
  let s = `<rect x="${padL}" y="${padT}" width="${iw}" height="${ih}" fill="var(--p-bg)" stroke="var(--p-line)" stroke-width="0.2"/>`;
  if (band) s += `<rect x="${padL}" width="${iw}" y="${Y(band[1]).toFixed(2)}" height="${(Y(band[0]) - Y(band[1])).toFixed(2)}" fill="var(--p-ok-soft)" opacity=".7"/>`;
  for (const v of niceTicks(xr[0], xr[1], 5)) s += `<line x1="${X(v).toFixed(2)}" x2="${X(v).toFixed(2)}" y1="${padT}" y2="${padT + ih}" stroke="var(--p-line)" stroke-width="0.15"/><text x="${X(v).toFixed(2)}" y="${padT + ih + 3}" font-size="2.1" text-anchor="middle" fill="var(--p-muted)" font-family="var(--f-mono)">${fmt(v)}</text>`;
  for (const v of niceTicks(yr[0], yr[1], 5)) s += `<line x1="${padL}" x2="${padL + iw}" y1="${Y(v).toFixed(2)}" y2="${Y(v).toFixed(2)}" stroke="var(--p-line)" stroke-width="0.15"/><text x="${padL - 1.2}" y="${(Y(v) + 0.8).toFixed(2)}" font-size="2.1" text-anchor="end" fill="var(--p-muted)" font-family="var(--f-mono)">${fmt(v)}</text>`;
  if (identity) s += `<line x1="${X(Math.max(xr[0], yr[0]))}" y1="${Y(Math.max(xr[0], yr[0]))}" x2="${X(Math.min(xr[1], yr[1]))}" y2="${Y(Math.min(xr[1], yr[1]))}" stroke="var(--p-faint)" stroke-width="0.2" stroke-dasharray="1 1"/>`;
  const cid = uid('c');
  s += `<clipPath id="${cid}"><rect x="${padL}" y="${padT}" width="${iw}" height="${ih}"/></clipPath><g clip-path="url(#${cid})">`;
  for (const p of pts) s += `<circle cx="${X(p[0]).toFixed(2)}" cy="${Y(p[1]).toFixed(2)}" r="${p[2] ? 0.6 : 0.32}" fill="${p[2] ? 'var(--p-warn)' : 'var(--p-teal)'}" opacity="${p[2] ? 1 : 0.35}"/>`;
  if (ellipse) { const { cx, cy, sd1, sd2 } = ellipse; const sx = iw / (xr[1] - xr[0]); s += `<ellipse cx="${X(cx).toFixed(2)}" cy="${Y(cy).toFixed(2)}" rx="${(sd2 * 2 * sx).toFixed(2)}" ry="${(sd1 * 2 * sx).toFixed(2)}" transform="rotate(-45 ${X(cx).toFixed(2)} ${Y(cy).toFixed(2)})" fill="none" stroke="var(--p-ink)" stroke-width="0.35"/>`; }
  s += '</g>';
  s += `<text x="${padL + iw / 2}" y="${H - 1}" font-size="2.3" text-anchor="middle" fill="var(--p-ink)">${xLab}</text>`;
  s += `<text x="2" y="${padT + ih / 2}" font-size="2.3" text-anchor="middle" fill="var(--p-ink)" transform="rotate(-90 2 ${padT + ih / 2})">${yLab}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(xLab)} vs ${esc(yLab)}">${s}</svg>`;
}
function thin(arr, max) { if (arr.length <= max) return arr; const out = [], st = arr.length / max; for (let f = 0; f < arr.length; f += st) out.push(arr[Math.floor(f)]); return out; }
function poincareRR(A) {
  const pts = [], vals = [];
  for (let k = 2; k < A.beats; k++) if (A.rrOk[k] && A.rrOk[k - 1]) { const e = A.ect[k] || A.ect[k - 1] || A.ect[k - 2]; pts.push([A.rr[k - 1], A.rr[k], e ? 1 : 0]); vals.push(A.rr[k]); }
  const normal = thin(pts.filter(p => !p[2]), 3500), ect = pts.filter(p => p[2]);
  const lo = Math.floor((Math.min(...vals) - 100) / 200) * 200, hi = Math.ceil((Math.max(...vals) + 100) / 200) * 200;
  return scatter({ pts: normal.concat(ect), xr: [Math.max(200, lo), hi], yr: [Math.max(200, lo), hi], xLab: 'RR interval n (ms)', yLab: 'RR interval n+1 (ms)', identity: true, ellipse: { cx: A.meanNN, cy: A.meanNN, sd1: A.sd1, sd2: A.sd2 } });
}
/* q = reference range, drawn only when QTc is graded; spans = the steady stretches the grade comes from */
function qtcChart(A, startMs, q = null, spans = []) {
  const W = 186, H = 40, pts = thin(A.qtcPts, 2500); if (!pts.length) return '<p class="cap">QTc could not be measured reliably in this recording.</p>';
  const F = frame({ W, H, x0: 0, x1: A.dur, y0: 300, y1: 560, yTicks: [300, 350, 400, 450, 500, 550], startMs });
  let s = '';
  for (const sp of spans) s += `<rect x="${F.X(sp.t0).toFixed(2)}" width="${Math.max(0.3, F.X(sp.t1) - F.X(sp.t0)).toFixed(2)}" y="${F.padT}" height="${F.ih}" fill="var(--p-ink)" opacity=".05"/>`;
  if (q) {
    s += `<rect x="${F.padL}" width="${F.iw}" y="${F.Y(q[1]).toFixed(2)}" height="${(F.Y(q[0]) - F.Y(q[1])).toFixed(2)}" fill="var(--p-ok-soft)" opacity=".6"/>`;
    s += `<line x1="${F.padL}" x2="${W - F.padR}" y1="${F.Y(q[1])}" y2="${F.Y(q[1])}" stroke="var(--p-ok)" stroke-width="0.25" stroke-dasharray="1.2 0.8"/><text x="${W - F.padR - 1}" y="${F.Y(q[1]) - 1}" text-anchor="end" font-size="2.1" fill="var(--p-ok)">${q[1]} ms</text>`;
  }
  const cid = uid('q'); s += `<clipPath id="${cid}"><rect x="${F.padL}" y="${F.padT}" width="${F.iw}" height="${F.ih}"/></clipPath><g clip-path="url(#${cid})">`;
  for (const p of pts) s += `<circle cx="${F.X(p.t).toFixed(2)}" cy="${F.Y(p.qtc).toFixed(2)}" r="0.3" fill="var(--p-accent)" opacity=".28"/>`;
  let d = '', prev = null; for (const p of A.qtcTrend) { d += (prev && p.t - prev.t < 700 ? 'L' : 'M') + F.X(p.t).toFixed(2) + ' ' + F.Y(p.med).toFixed(2); prev = p; }
  s += `<path d="${d}" fill="none" stroke="var(--p-accent)" stroke-width="0.6"/></g>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="QTc over time">${F.g}${s}</svg>`;
}
/* ramp test: 10-s heart rate with the steps behind it; each step's value drawn over the 30 s it comes from, lost signal
   shaded, so a step whose value doesn't match the trace is visible at a glance */
function rampChart(A, r, startMs) {
  const W = 186, H = 46, end = Math.min(A.dur, r.fail + 30), hr = rollingHR(A, 10, 2).filter(p => p.t <= end);
  if (hr.length < 10) return '';
  const vals = hr.map(p => p.v).concat(r.steps.map(st => st.hr).filter(isFinite));
  const y0 = Math.floor((Math.min(...vals) - 5) / 10) * 10, y1 = Math.ceil((Math.max(...vals) + 5) / 10) * 10;
  const ticks = []; for (let v = y0; v <= y1; v += y1 - y0 > 60 ? 20 : 10) ticks.push(v);
  const F = frame({ W, H, x0: 0, x1: end, y0, y1, yTicks: ticks, startMs });
  let s = '';
  r.steps.forEach((st, i) => { if (i % 2) s += `<rect x="${F.X(st.t0).toFixed(2)}" width="${(F.X(st.t1) - F.X(st.t0)).toFixed(2)}" y="${F.padT}" height="${F.ih}" fill="var(--p-ink)" opacity=".04"/>`;
    s += `<text x="${((F.X(st.t0) + F.X(st.t1)) / 2).toFixed(2)}" y="${F.padT + 2.6}" text-anchor="middle" font-size="2" fill="var(--p-muted)">${st.n}</text>`; });
  for (const sp of A.lost || []) if (sp.t0 < end) s += `<rect x="${F.X(sp.t0).toFixed(2)}" width="${(F.X(Math.min(sp.t1, end)) - F.X(sp.t0)).toFixed(2)}" y="${F.padT}" height="${F.ih}" fill="var(--p-warn)" opacity=".16"/><text x="${((F.X(sp.t0) + F.X(Math.min(sp.t1, end))) / 2).toFixed(2)}" y="${F.padT + F.ih - 1.5}" text-anchor="middle" font-size="2" fill="var(--p-warn)">contact lost</text>`;
  let d = '', prev = null; for (const p of hr) { d += (prev && p.t - prev.t < 8 ? 'L' : 'M') + F.X(p.t).toFixed(2) + ' ' + F.Y(p.v).toFixed(2); prev = p; }
  s += `<path d="${d}" fill="none" stroke="var(--p-accent)" stroke-width="0.5"/>`;
  for (const st of r.steps) if (isFinite(st.hr)) s += `<line x1="${F.X(st.w0).toFixed(2)}" x2="${F.X(st.w1).toFixed(2)}" y1="${F.Y(st.hr).toFixed(2)}" y2="${F.Y(st.hr).toFixed(2)}" stroke="${st.flag ? 'var(--p-warn)' : 'var(--p-ink)'}" stroke-width="1.1" stroke-linecap="round"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Heart rate during the ramp test, with each step's value">${F.g}${s}</svg>`;
}
function rrQtc(A, q = null) {
  const pts = thin(A.qtcPts, 3000).map(p => [p.rr, p.qtc, 0]);
  if (!pts.length) return '';
  const rv = pts.map(p => p[0]); const lo = Math.floor((Math.min(...rv) - 100) / 200) * 200, hi = Math.ceil((Math.max(...rv) + 100) / 200) * 200;
  return scatter({ pts, xr: [Math.max(200, lo), hi], yr: [300, 560], xLab: 'RR interval (ms)', yLab: 'QTc (ms)', band: q });
}
function avgBeatSvg(A) {
  const B = A.avgBeat; if (!B) return '';
  const W = 88, H = 54, tp = B.tp, D = B.D, f = B.fsu, base = D.base, pad = 4;
  const t0 = -B.pre / f, t1 = (tp.length - 1 - B.pre) / f;
  let mn = Infinity, mx = -Infinity; for (const v of tp) { mn = Math.min(mn, v - base); mx = Math.max(mx, v - base); }
  const ylo = Math.min(-300, mn - 100), yhi = mx + 150;
  const X = s => pad + (s / f) / (t1 - t0) * (W - 2 * pad), Y = v => 6 + (yhi - v) / (yhi - ylo) * (H - 20);
  let s = '';
  // ECG paper grid at 40 ms / 100 µV
  for (let tt = Math.ceil(t0 / 0.04) * 0.04; tt <= t1; tt += 0.04) { const x = X(B.pre + tt * f); const big = Math.abs(Math.round(tt / 0.04) % 5) === 0; s += `<line x1="${x.toFixed(2)}" x2="${x.toFixed(2)}" y1="6" y2="${H - 14}" stroke="${big ? 'var(--p-grid-l)' : 'var(--p-grid-s)'}" stroke-width="${big ? 0.22 : 0.12}"/>`; }
  for (let v = Math.ceil(ylo / 100) * 100; v <= yhi; v += 100) { const y = Y(v); const big = v % 500 === 0; s += `<line x1="${pad}" x2="${W - pad}" y1="${y.toFixed(2)}" y2="${y.toFixed(2)}" stroke="${big ? 'var(--p-grid-l)' : 'var(--p-grid-s)'}" stroke-width="${big ? 0.22 : 0.12}"/>`; }
  let d = ''; tp.forEach((v, i) => d += (i ? 'L' : 'M') + X(i).toFixed(2) + ' ' + Y(v - base).toFixed(2));
  const abClip = uid('ab');
  s += `<clipPath id="${abClip}"><rect x="${pad}" y="6" width="${W - 2 * pad}" height="${H - 20}"/></clipPath><path d="${d}" fill="none" stroke="var(--p-ink)" stroke-width="0.55" stroke-linejoin="round" clip-path="url(#${abClip})"/>`;
  const mark = (i, lab, col = 'var(--p-accent)') => `<line x1="${X(i).toFixed(2)}" x2="${X(i).toFixed(2)}" y1="6" y2="${H - 14}" stroke="${col}" stroke-width="0.25" stroke-dasharray="0.8 0.6"/><text x="${X(i).toFixed(2)}" y="5" font-size="2.2" text-anchor="middle" fill="${col}" font-weight="600">${lab}</text>`;
  s += mark(D.on, 'Q') + mark(D.R, 'R', 'var(--p-ink)') + mark(D.J, 'J') + mark(D.tpk, 'T', 'var(--p-ink)') + mark(D.tEnd, 'T end');
  const br = (a, b, y, lab) => `<path d="M${X(a).toFixed(2)} ${y - 1}v1H${X(b).toFixed(2)}v-1" fill="none" stroke="var(--p-ink)" stroke-width="0.3"/><text x="${((X(a) + X(b)) / 2).toFixed(2)}" y="${y + 3}" font-size="2.3" text-anchor="middle" fill="var(--p-ink)">${lab}</text>`;
  s += br(D.on, D.J, H - 10.5, D.qrsOk === false ? 'QRS end unclear' : 'QRS ' + fmt(D.qrs) + ' ms') + br(D.on, D.tEnd, H - 4.5, 'QT ' + fmt(D.qt) + ' ms');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Average heartbeat">${s}</svg>`;
}

/* ECG strip (25 mm/s) */
const STRIP_S = 7.2;
function stripSvg(A, startSample, opt = {}) {
  const W = 180, Ht = 34, top = 4.5, gh = 28.5, sig = A.sig, gain = opt.gain || 10;
  const s0 = Math.max(0, Math.min(A.n - Math.round(STRIP_S * A.fs), Math.round(startSample))), s1 = s0 + Math.round(STRIP_S * A.fs);
  const baseY = top + gh * 0.62;
  // local baseline: median of strip
  const seg = []; for (let i = s0; i < s1; i++) seg.push(sig[i]); const med = median(seg);
  const pid = uid('g'), cid = uid('k');
  let s = `<defs><pattern id="${pid}" width="5" height="5" patternUnits="userSpaceOnUse" x="0" y="${(baseY % 5).toFixed(2)}">
    <path d="M1 0V5M2 0V5M3 0V5M4 0V5M0 1H5M0 2H5M0 3H5M0 4H5" stroke="var(--p-grid-s)" stroke-width="0.1"/>
    <path d="M0 0H5M0 0V5" stroke="var(--p-grid-l)" stroke-width="0.22"/></pattern>
    <clipPath id="${cid}"><rect x="0" y="${top}" width="${W}" height="${gh}"/></clipPath></defs>`;
  s += `<rect x="0" y="${top}" width="${W}" height="${gh}" fill="url(#${pid})"/>`;
  // 1 mV calibration pulse
  s += `<path d="M0.6 ${baseY}h1v${-gain}h2.5v${gain}h1" fill="none" stroke="var(--p-ink)" stroke-width="0.3"/>`;
  let d = '';
  for (let i = s0; i < s1; i++) { const x = 5 + (i - s0) / A.fs * 25 * (175 / 180); d += (i > s0 ? 'L' : 'M') + x.toFixed(2) + ' ' + (baseY - (sig[i] - med) / 1000 * gain).toFixed(2); }
  s += `<g clip-path="url(#${cid})"><path d="${d}" fill="none" stroke="var(--p-ink)" stroke-width="0.32" stroke-linejoin="round"/></g>`;
  const X = i => 5 + (i - s0) / A.fs * 25 * (175 / 180);
  // beat labels
  const k0 = lowerBound(A.r, s0), k1 = lowerBound(A.r, s1);
  for (let k = k0; k < k1; k++) {
    const x = X(A.r[k]).toFixed(2);
    if (A.ect[k]) s += `<text x="${x}" y="3.3" text-anchor="middle" font-size="2.4" font-weight="700" fill="var(--p-warn)">E</text>`;
    // no rate over an interval that starts at an ectopic beat: it is a timing artefact, not the heart rate
    else if (k > 0 && isFinite(A.rr[k]) && !A.noise[k] && !A.ect[k - 1]) s += `<text x="${x}" y="3.3" text-anchor="middle" font-size="2.2" fill="var(--p-muted)" font-family="var(--f-mono)">${Math.round(60000 / A.rr[k])}</text>`;
    if (k > 0 && A.rrOk[k] && A.rr[k] > 2000 && A.r[k - 1] >= s0) {
      const xa = X(A.r[k - 1]), xb = X(A.r[k]);
      s += `<path d="M${(xa + 1).toFixed(2)} ${top + gh - 1.2}H${(xb - 1).toFixed(2)}" stroke="var(--p-accent)" stroke-width="0.4" marker-end="none"/><rect x="${((xa + xb) / 2 - 5.5).toFixed(2)}" y="${top + gh - 4.6}" width="11" height="3.2" rx="0.6" fill="var(--p-bg)" stroke="var(--p-accent)" stroke-width="0.2"/><text x="${((xa + xb) / 2).toFixed(2)}" y="${top + gh - 2.2}" text-anchor="middle" font-size="2.3" font-weight="600" fill="var(--p-accent)">${(A.rr[k] / 1000).toFixed(2)} s</text>`;
    }
  }
  s += `<text x="${W - 0.5}" y="${top + gh + 3.2}" text-anchor="end" font-size="2" fill="var(--p-faint)" font-family="var(--f-mono)">25 mm/s · ${gain} mm/mV</text>`;
  s += `<text x="0" y="${top + gh + 3.2}" font-size="2" fill="var(--p-faint)" font-family="var(--f-mono)">${opt.startLabel || ''}</text>`;
  return `<svg viewBox="0 0 ${W} ${Ht + 4}" role="img" aria-label="ECG strip">${s}</svg>`;
}


/* ---------- recording context, references, baseline ---------- */
const CTX = {
  morning: { label: 'Morning baseline (on waking)', short: 'Morning baseline', sub: 'on waking', rest: true },
  ortho: { label: 'Orthostatic test (lie, then stand)', short: 'Orthostatic test', sub: 'lie 3 min, then stand', rest: true, noPos: true },
  training: { label: 'Training (during exercise)', short: 'Training', sub: 'during exercise', active: true },
  evening: { label: 'Evening', short: 'Evening', rest: true },
  meditation: { label: 'Meditation / breathing practice', short: 'Meditation', sub: 'breathing practice' },
  sleep: { label: 'Sleep (overnight)', short: 'Sleep', sub: 'overnight', rest: true, fixedPos: 'lying' },   // asleep is lying: no position to choose
  rest: { label: 'General rest', short: 'General rest', rest: true },
  spot: { label: 'Spot check (something felt off)', short: 'Spot check', sub: 'something felt off', rest: true }
};
const POS = {
  lying: { label: 'Lying (supine)', short: 'Lying' }, seated: { label: 'Seated', short: 'Seated' },
  standing: { label: 'Standing', short: 'Standing' }, walking: { label: 'Walking / moving', short: 'Walking / moving', active: true }
};
function ageAt(dob, ms) {
  if (!dob) return null; const d = new Date(dob + 'T00:00:00'), t = new Date(ms); if (isNaN(d)) return null;
  let a = t.getFullYear() - d.getFullYear(); if (t.getMonth() < d.getMonth() || (t.getMonth() === d.getMonth() && t.getDate() < d.getDate())) a--; return a;
}
/* Population norms (approximate).
   Short-term HRV: Nunan et al. 2010 pooled norms (RMSSD 42 ± 15 ms, SDNN 50 ± 16 ms, supine 5-min), with age decline
   and sex differences approximated from Voss et al. 2015; position factors for seated / standing.
   Grades: below 5th percentile = outside, 5th–15th = borderline, 15th–75th = normal, above 75th = favourable. */
function hrvNorms(age, sex, pos) {
  const a = age || 35;
  const pR = pos === 'standing' ? 0.6 : pos === 'seated' ? 0.85 : 1, pS = pos === 'standing' ? 0.85 : pos === 'seated' ? 0.95 : 1;
  const mR = 42 * Math.exp(-0.017 * (a - 40)) * pR * (sex === 'F' ? 1.05 : 1);
  const mS = 50 * Math.exp(-0.012 * (a - 40)) * pS * (sex === 'F' ? 0.95 : 1);
  const q = (m, sd) => ({ m, p5: m * Math.exp(-1.645 * sd), p15: m * Math.exp(-1.036 * sd), p75: m * Math.exp(0.674 * sd) });
  return { rmssd: q(mR, 0.38), sdnn: q(mS, 0.32) };
}
/* QTc (Bazett) limits after Goldenberg et al. 2006: men ≤430 normal, 431–450 borderline, >450 prolonged;
   women ≤450 normal, 451–470 borderline, >470 prolonged; short side: from 330 ms normal, 320-329 borderline, below 320 outside (short QT is diagnosed at 320 ms or
   less, ESC 2022; a chest strap's tangent T end reads QT slightly short, so values just under 350 are not flagged). */
const QTC_RATE_NOTE = 'Not assessed: QTc is graded only on steady stretches at 50–100 bpm. Above 100 bpm, below 50 bpm, or before the heart rate has settled, heart-rate corrections aren’t reliable and a chest strap’s T wave is hard to time exactly.';
function qtcLimits(sex) { return sex === 'M' ? { norm: 430, bord: 450 } : sex === 'F' ? { norm: 450, bord: 470 } : { norm: 440, bord: 460 }; }
function refsFor(age, sex, ctx, pos) {
  const a = age || 35;
  const active = (ctx && CTX[ctx] && CTX[ctx].active) || pos === 'walking';
  const N = hrvNorms(age, sex, pos), Q = qtcLimits(sex);
  const hrv = active ? null : [Math.round(N.rmssd.p15), Math.round(N.rmssd.p75)];
  return {
    active, hrv, norms: N, hrvJudge: !!hrv && ctx !== 'meditation',
    hrvNote: hrv ? `age ${a}${sex ? ', ' + (sex === 'M' ? 'male' : 'female') : ''}${pos ? ', ' + POS[pos].short.toLowerCase() : ''}` : '',
    hr: active ? null : ctx === 'sleep' ? [40, 75] : pos === 'standing' ? [50, 90] : [40, 79],
    qtc: [330, Q.norm], qtcLim: Q, age: a, ageKnown: !!age, sex
  };
}
function computeBaseline(hist, cur) {
  const tr = cur.ctx === 'training', noPos = tr || (CTX[cur.ctx] && (CTX[cur.ctx].noPos || CTX[cur.ctx].fixedPos));
  if (!cur.ctx || (!cur.pos && !noPos)) return { state: 'nocontext' };
  // training is compared by training type and recovery type (body position matters little during exercise)
  const match = tr ? h => h.ctx === 'training' && (h.trainType || 'session') === (cur.trainType || 'session') && (h.recovery || 'active') === (cur.recovery || 'active')
                   : noPos ? h => h.ctx === cur.ctx
                   // a spot check is compared with your general rest readings in the same position
                   : cur.ctx === 'spot' ? h => (h.ctx === 'spot' || h.ctx === 'rest') && h.pos === cur.pos
                   : h => h.ctx === cur.ctx && h.pos === cur.pos;
  const prior = hist.filter(h => match(h) && h.id !== cur.id && h.start < cur.start && h.start >= cur.start - 30 * 864e5).sort((a, b) => a.start - b.start).slice(-30);
  const pts = hist.filter(h => match(h) && h.id !== cur.id && h.start < cur.start).sort((a, b) => a.start - b.start).slice(-20).concat([Object.assign({ current: true }, cur)]);
  const B = { n: prior.length, pts, need: Math.max(0, 5 - prior.length) };
  const vals = (k) => prior.map(h => h[k]).filter(v => v != null && isFinite(v));
  const ms = k => { const v = vals(k); return v.length >= 3 ? { m: mean(v), sd: std(v), n: v.length } : null; };
  B.hr = ms('hr'); B.br = ms('br'); B.share = ms('brShare'); B.peak = ms('peak'); B.hrr = ms('hrr60');
  B.oLie = ms('oLie'); B.oRise = ms('oRise'); B.oRmssd = ms('oRmssd');
  const ln = vals('ln');
  if (ln.length >= 5) {
    const m = mean(ln), sd = Math.max(std(ln), 0.05);
    B.lnMean = m; B.lnSd = sd; B.lo = Math.exp(m - sd); B.hi = Math.exp(m + sd); B.typical = Math.exp(m);
    let streak = 0; for (let i = prior.length - 1; i >= 0; i--) { if (prior[i].ln < m - sd) streak++; else break; }
    B.streak = streak;
    const last7 = prior.slice(-6).map(h => h.ln).concat(isFinite(cur.ln) ? [cur.ln] : []);
    if (prior.length >= 7) B.roll7 = (mean(last7) - m) / sd;
  }
  B.state = prior.length >= 5 ? 'ready' : 'building';
  return B;
}
function commentary(A, meta, R, B, X = null) {
  const ctx = meta.ctx, pos = meta.pos, out = [], f0 = v => fmt(v), name = ctx ? CTX[ctx].short.toLowerCase() : '';
  const where = ctx === 'training' && X ? `${TRAIN_TYPES[X.tt]} · ${X.rec} recovery` : ctx === 'ortho' ? 'orthostatic' : ctx === 'spot' && pos ? `${CTX.rest.short} · ${POS[pos].short}` : ctx && pos ? `${CTX[ctx].short} · ${POS[pos].short}` : '';
  let verdict = null;
  const brNote = A.breath && A.breath.median < 9 ? ` Breathing averaged ${fmt(A.breath.median, 1)} breaths/min, below the 9/min threshold, so respiratory heart-rate oscillations fall in the LF band; the LF/HF ratio should not be read as autonomic balance for this recording.` : '';
  if (ctx === 'spot') { const ev = A.events.length, pz = A.pauses.length;
    out.push(`Spot check: heart rate averaged ${f0(A.meanHR)} bpm (${f0(A.minHR.v)}–${f0(A.maxHR.v)} bpm). ${ev ? `${ev} ectopic ${ev === 1 ? 'event was' : 'events were'} flagged; ${ev === 1 ? 'it is' : 'they are'} shown on the rhythm strips.` : 'No ectopic beats were detected.'} ${pz ? `${pz} ${pz === 1 ? 'pause' : 'pauses'} over 2 seconds ${pz === 1 ? 'was' : 'were'} found.` : 'No pauses over 2 seconds were found.'}`);
    out.push('This report shows only the minutes you recorded. It cannot tell what caused how you felt, and it cannot rule anything out. A recording made while the feeling is happening is the most useful; if it keeps coming back, take this report to a doctor.');
  }
  if (B.state === 'nocontext') {
    out.push('Select a recording context and body position (Details, at the top of the report) to compare this reading with your personal baseline. Comparisons are made only between readings taken under the same conditions.');
    return { verdict, paras: out };
  }
  if (ctx === 'training' && X) {
    const E = X.ER, W = X.WM, L = HRR_LIMITS[X.rec];
    if (E) out.push(`Peak 20-second heart rate was ${f0(E.peak20)} bpm (${f0(100 * E.peak20 / W.v)} % of your working maximum of ${f0(W.v)} bpm${W.src === 'tanaka' ? ', estimated from age' : ''}).${B.peak ? ` Your usual training peak is ${f0(B.peak.m)} bpm.` : ''}`);
    if (X.tt === 'dfa' && X.dfa) out.push(X.dfa.valid ? `DFA α1 fell from ${X.dfa.startA1.toFixed(2)} at easy effort to ${X.dfa.minA1.toFixed(2)}; it crossed 0.75 (aerobic threshold) at about ${f0(X.dfa.vt1)} bpm${isFinite(X.dfa.vt2) ? ` and 0.5 (anaerobic threshold) at about ${f0(X.dfa.vt2)} bpm` : ''}.${X.dfa.steep ? ' DFA α1 fell steeply, so both thresholds sit close together; the aerobic threshold is the more reliable of the two.' : ''}` : 'The DFA α1 thresholds could not be determined from this recording (see the training pages).');
    if (X.tt === 'session' || X.tt === 'intervals' || X.tt === 'tempo') out.push('Training sessions, including intervals such as 4 × 4, rarely reach true maximum heart rate: peaks seen in them are a floor, not a ceiling. A ramp test gives a measured value.');
    if (X.tt === 'intervals' && X.plan && X.plan.done) { const P = X.plan;
      out.push(`${P.done} ${P.done === 1 ? 'round' : 'rounds'} of ${mmss(P.w)} work${P.r ? ` / ${mmss(P.r)} rest` : ''} (your interval plan, ${P.anchor === 'timed' ? 'timed by the app' : 'lined up with ' + (P.anchor === 'marked' ? 'Start recovery' : 'the end of exercise')}): ${planHR(P, f0)}${isFinite(P.peak) ? `, peaking at ${f0(P.peak)} bpm` : ''}.${P.r && P.r <= 15 ? ' Rests this short barely let heart rate fall, so it climbs from round to round; that is expected.' : ''}`); }
    if (X.tt === 'intervals' && X.iv && X.iv.bouts.length) { const b = X.iv.bouts, rec = b.filter(x => !x.last && isFinite(x.recDrop));
      out.push(`${b.length} hard ${b.length === 1 ? 'effort was' : 'efforts were'} detected, peaking at ${f0(Math.min(...b.map(x => x.peak)))}–${f0(Math.max(...b.map(x => x.peak)))} bpm${rec.length ? `, with heart rate falling ${f0(Math.min(...rec.map(x => x.recDrop)))}–${f0(Math.max(...rec.map(x => x.recDrop)))} bpm in the recoveries between them` : ''}.${isFinite(X.iv.fade) && X.iv.fade >= 5 ? ` Peak heart rate rose ${f0(X.iv.fade)} bpm from the first to the last effort, a common sign of accumulating fatigue (or of pushing harder on later repeats).` : ''}`); }
    if (X.tt === 'tempo' && X.tempo && X.tempo.valid) { const T = X.tempo;
      out.push(`The sustained block lasted ${f0(T.dur / 60)} minutes at an average of ${f0(T.avg)} bpm (${f0(100 * T.avg / X.WM.v)} % of your working maximum). Heart rate drifted ${T.drift >= 0 ? 'up' : 'down'} ${f0(Math.abs(T.drift))} % from the first to the second half${T.drift > 5 ? ', more than the 5 % usually seen at a steady effort; heat, dehydration or fatigue are the common causes' : ', a steady effort'}.`); }
    if (E && E.end != null && isFinite(E.hrr60)) {
      const ok = E.hrr60 > L.out;
      out.push(`Recovery was measured from the end of exercise at ${meta._clock(E.end)} (${E.src === 'marked' ? 'marked with Start recovery' : 'detected automatically'}): heart rate fell from ${f0(E.stop)} to ${f0(E.at60)} bpm in the first minute (${f0(E.hrr60)} bpm)${isFinite(E.hrr120) ? ` and to ${f0(E.at120)} bpm after two minutes (${f0(E.hrr120)} bpm)` : ''}. `
        + (X.rec === 'active' ? `Recovery was active, so it is graded against a relaxed limit of ${L.out} bpm rather than ${HRR_LIMITS.passive.out} bpm for passive recovery. Relative to the recovery floor of ${f0(E.floor)} bpm, ${f0(E.pct60)} % of the total fall happened in the first minute.` : `Recovery was passive (standing or sitting still); a first-minute fall above ${L.out} bpm is expected.`)
        + (B.hrr ? ` Your usual first-minute recovery is ${f0(B.hrr.m)} bpm.` : ''));
      verdict = ok ? ['in', 'Recovery within expected range'] : ['out', 'Slow heart-rate recovery'];
    } else if (E) out.push(E.end == null ? 'Recovery was not measured: the recording ended while you were still exercising, so no recovery flag is raised. To measure it, tap “Start recovery” when you stop and keep recording for two minutes.' : E.cut ? `Recovery was cut short: the recording stopped ${Math.round(E.after)} s after ${E.src === 'marked' ? 'Start recovery' : 'the end of exercise'}${meta.stopWhy === 'user' ? ' (Stop was held)' : meta.stopWhy === 'auto' ? ' (auto-stop)' : ''}, so it was not measured.` : 'Recovery was not measured: the strap signal was missing around one minute after you stopped, so no recovery flag is raised.');
    if (W.highMax) out.push(`High-max individual: your recorded maximum is more than 12 % above the Tanaka age estimate (${f0(W.AF.tanaka)} bpm), so age formulas under-read your maximum. Zones in this report use your own data.`);
    if (A.events.length) out.push(`${A.events.length} ectopic ${A.events.length === 1 ? 'event was' : 'events were'} flagged during this session (see the strips). Occasional ectopic beats during exercise are common; frequent or symptomatic ectopic activity during exertion warrants medical review.`);
    out.push('A chest strap provides a single ECG lead. It cannot assess ST-segment changes in the way a clinical exercise stress test does.');
    if (B.state !== 'ready') out.push(`Personal baseline: ${B.n} earlier ${where} reading${B.n === 1 ? '' : 's'} in the past 30 days. Comparisons with your usual values start after ${B.need} more.`);
    return { verdict, paras: out };
  }
  if (ctx === 'meditation') {
    if (A.breath) {
      const sh = A.breathShare;
      out.push(`Breathing averaged ${fmt(A.breath.median, 1)} breaths/min (range ${fmt(A.breath.lo, 1)}–${fmt(A.breath.hi, 1)}). ${isFinite(sh) ? `${f0(sh)} % of heart-rate variability power was concentrated at the breathing frequency${sh >= 60 ? ', indicating strong cardiorespiratory coupling, the pattern sought in slow-paced (resonance) breathing.' : sh >= 35 ? ', indicating moderate coupling between breathing and heart rate.' : '; heart-rate oscillations were only loosely linked to breathing.'}` : ''}`);
      if (B.br && B.share) out.push(`Your usual meditation breathing rate is ${fmt(B.br.m, 1)} breaths/min with ${f0(B.share.m)} % breathing-linked HRV.`);
      verdict = isFinite(sh) ? (sh >= 60 ? ['in', 'Strong breathing–heart coupling'] : ['info', 'Moderate coupling']) : null;
    }
    if (B.state === 'ready') out.push(`RMSSD of ${fmt(A.rmssd, 0)} ms compares with your usual ${f0(B.lo)}–${f0(B.hi)} ms for meditation sessions in this position.`);
    else out.push(`Personal baseline: ${B.n} earlier ${where} reading${B.n === 1 ? '' : 's'} in the past 30 days; comparisons start after ${B.need} more.`);
    out.push('During paced breathing, RMSSD and LF power rise because of the larger breathing-driven oscillation; these values are not comparable with resting readings.');
    return { verdict, paras: out };
  }
  if (ctx === 'ortho') {
    const O = X && X.ortho;
    if (!O || !O.valid) { out.push(ORTHO_WHY[O ? O.reason : 'short'] || ORTHO_WHY.short); return { verdict: ['info', 'Test incomplete'], paras: out }; }
    out.push(`Lying, your heart rate averaged ${f0(O.lieHR)} bpm (RMSSD ${fmt(O.rmssdLie, 0)} ms). On standing${O.src === 'detected' ? ` (found from the rise in heart rate, at ${meta._clock(O.st)})` : ''} it peaked at ${f0(O.peakHR)} bpm after ${f0(O.peakT - O.st)} seconds, then settled at ${f0(O.standHR)} bpm, ${f0(O.sustained)} bpm above lying (RMSSD ${fmt(O.rmssdStand, 0)} ms).${isFinite(O.r3015) ? ` The 30:15 ratio was ${O.r3015.toFixed(2)}.` : ''}`);
    if (O.rmssdStand > O.rmssdLie * 1.15) out.push('HRV was higher standing than lying, the reverse of the usual pattern. Deeper or slower breathing, sighs or shifting your weight while standing can cause it; in some fit people lying HRV also reads lower than expected (vagal saturation). Watch the pattern across tests rather than this one number; the lying values and the heart-rate response are unaffected.');
    if (B.oLie && B.oRise) {
      const dLie = O.lieHR - B.oLie.m, dRise = O.sustained - B.oRise.m, rel = B.oRmssd && isFinite(O.rmssdLie) ? O.rmssdLie / B.oRmssd.m : NaN;
      const hiLie = dLie > Math.max(4, 1.5 * B.oLie.sd), hiRise = dRise > Math.max(5, 1.5 * B.oRise.sd), loHrv = rel < 0.8, n = hiLie + hiRise + loHrv;
      out.push(`Compared with your previous ${B.oLie.n} tests: lying heart rate ${f0(O.lieHR)} bpm (usual ${f0(B.oLie.m)}), rise on standing ${f0(O.sustained)} bpm (usual ${f0(B.oRise.m)})${B.oRmssd ? `, lying RMSSD ${fmt(O.rmssdLie, 0)} ms (usual ${f0(B.oRmssd.m)})` : ''}. `
        + (n >= 2 ? 'Two or more of these point the same way, a common sign of incomplete recovery from training, illness, poor sleep or stress. An easier day is a sensible choice.'
          : n === 1 ? `Only ${hiLie ? 'lying heart rate is higher' : hiRise ? 'the rise on standing is larger' : 'lying HRV is lower'} than usual. One change on its own is often day-to-day variation; watch tomorrow's test.`
          : 'All are in line with your usual values.'));
      verdict = n >= 2 ? ['out', 'Signs of incomplete recovery'] : ['in', n ? 'Mostly as usual' : 'In line with your usual'];
    } else {
      out.push(`Personal baseline: ${B.n} earlier orthostatic ${B.n === 1 ? 'test' : 'tests'} in the past 30 days. Comparisons with your own usual values start after ${Math.max(1, 3 - B.n)} more.`);
      verdict = O.sustained >= 30 ? ['out', 'Large rise on standing'] : ['in', 'Typical response'];
    }
    out.push('Do the test the same way each time: on waking, before caffeine, lying still for 3 minutes, then standing still for 3 minutes. Changes from your own usual values matter more than any single result.');
    return { verdict, paras: out };
  }
  // resting contexts
  if (B.state !== 'ready') {
    out.push(`Personal baseline: ${B.n} of 5 ${where} readings recorded in the past 30 days. Comparisons with your own usual range begin after ${B.need} more. For the most reliable baseline, record at the same time of day, in the same position, for the same duration.`);
    if (brNote) out.push(brNote.trim());
    return { verdict, paras: out };
  }
  const v = A.rmssd, below = v < B.lo, above = v > B.hi;
  const lead = `RMSSD of ${fmt(v, 0)} ms is ${below ? 'below' : above ? 'above' : 'within'} your usual range for ${where} (${f0(B.lo)}–${f0(B.hi)} ms; typical ${f0(B.typical)} ms, from ${B.n} readings over the past 30 days).`;
  if (below) {
    out.push(lead + ' A reduction of this kind commonly accompanies incomplete recovery from training, short or disturbed sleep, alcohol, acute psychological stress, dehydration, or the early phase of an illness. A single low reading has limited significance; consecutive low readings are more meaningful.');
    if (B.streak >= 1) out.push(`This is the ${ordinal(B.streak + 1)} consecutive reading below your usual range. Consider reducing training intensity and prioritising sleep until values return to range.`);
    verdict = ['out', B.streak >= 1 ? 'Below baseline · consecutive' : 'Below your baseline'];
  } else if (above) {
    out.push(lead + ' Higher-than-usual values typically follow rest days or a lighter training period. If accompanied by an unusually low heart rate and persistent fatigue during a heavy training block, high values can also reflect accumulated training load.');
    verdict = ['in', 'Above your baseline'];
  } else { out.push(lead + ' This indicates an autonomic state consistent with your recent norm.'); verdict = ['in', 'Within your baseline']; }
  if (B.hr) {
    const d = A.meanHR - B.hr.m, thr = Math.max(4, 1.5 * B.hr.sd);
    if (d > thr) out.push(`Mean heart rate of ${f0(A.meanHR)} bpm is ${f0(d)} bpm above your usual ${f0(B.hr.m)} bpm.${below ? ' The combination of reduced HRV and raised heart rate is a stronger indicator of physiological strain than either alone.' : ''}`);
    else if (d < -thr) out.push(`Mean heart rate of ${f0(A.meanHR)} bpm is ${f0(-d)} bpm below your usual ${f0(B.hr.m)} bpm.`);
    else out.push(`Mean heart rate (${f0(A.meanHR)} bpm) is in line with your usual ${f0(B.hr.m)} bpm.`);
  }
  if (B.roll7 != null) out.push(B.roll7 < -0.5 ? 'Across your last seven readings RMSSD has trended downward relative to your 30-day baseline, which suggests accumulating fatigue or stress over several days.' : B.roll7 > 0.5 ? 'Across your last seven readings RMSSD has trended upward relative to your 30-day baseline, which typically reflects improving recovery or adaptation.' : 'Across your last seven readings RMSSD has been stable relative to your 30-day baseline.');
  if (brNote) out.push(brNote.trim());
  return { verdict, paras: out };
}
function ordinal(n) { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
function trendChart(B, key, unit, d = 0) {
  const pts = B.pts.filter(p => p[key] != null && isFinite(p[key])); if (pts.length < 2) return '';
  const W = 89, H = 36, padL = 9, padR = 2, padT = 3, padB = 6, iw = W - padL - padR, ih = H - padT - padB;
  const vals = pts.map(p => p[key]); let lo = Math.min(...vals), hi = Math.max(...vals);
  if (key === 'rmssd' && B.lo) { lo = Math.min(lo, B.lo); hi = Math.max(hi, B.hi); }
  const pad = (hi - lo) * 0.15 || 2; lo = Math.max(0, lo - pad); hi += pad;
  const X = i => padL + (pts.length === 1 ? iw / 2 : i / (pts.length - 1) * iw), Y = v => padT + ih - (v - lo) / (hi - lo) * ih;
  let s = '';
  if (key === 'rmssd' && B.lo) s += `<rect x="${padL}" width="${iw}" y="${Y(B.hi).toFixed(2)}" height="${(Y(B.lo) - Y(B.hi)).toFixed(2)}" fill="var(--p-ok-soft)"/>`;
  if (key === 'hr' && B.hr) s += `<rect x="${padL}" width="${iw}" y="${Y(B.hr.m + B.hr.sd).toFixed(2)}" height="${(Y(B.hr.m - B.hr.sd) - Y(B.hr.m + B.hr.sd)).toFixed(2)}" fill="var(--p-ok-soft)"/>`;
  for (const v of niceTicks(lo, hi, 3)) s += `<line x1="${padL}" x2="${W - padR}" y1="${Y(v).toFixed(2)}" y2="${Y(v).toFixed(2)}" stroke="var(--p-line)" stroke-width="0.15"/><text x="${padL - 1}" y="${(Y(v) + 0.8).toFixed(2)}" text-anchor="end" font-size="2.1" fill="var(--p-muted)" font-family="var(--f-mono)">${fmt(v, d)}</text>`;
  s += `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + X(i).toFixed(2) + ' ' + Y(p[key]).toFixed(2)).join('')}" fill="none" stroke="var(--p-teal)" stroke-width="0.4"/>`;
  pts.forEach((p, i) => { s += `<circle cx="${X(i).toFixed(2)}" cy="${Y(p[key]).toFixed(2)}" r="${p.current ? 1.2 : 0.65}" fill="${p.current ? 'var(--p-accent)' : 'var(--p-teal)'}"/>`; });
  const lab = i => new Date(pts[i].start).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  s += `<text x="${padL}" y="${H - 1.2}" font-size="2.1" fill="var(--p-muted)">${lab(0)}</text><text x="${W - padR}" y="${H - 1.2}" font-size="2.1" fill="var(--p-accent)" text-anchor="end">Today</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(key)} trend">${s}</svg>`;
}
/* synthetic history for sample reports only */
function sampleHistory(A, meta) {
  let s = 99; const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const out = [], E = A.exercise || {};
  for (let i = 14; i >= 1; i--) {
    const day = meta.start - i * 864e5 * 1.6, ln = Math.log(A.rmssd * 0.97) + (rnd() - 0.5) * 0.3;
    out.push({ id: 'sample-h' + i, start: day, ctx: meta.ctx, pos: meta.pos, hr: A.meanHR - 3 + (rnd() - 0.5) * 5, rmssd: Math.exp(ln), ln,
      br: A.breath ? A.breath.median * (1 + (rnd() - 0.5) * 0.15) : null, brShare: isFinite(A.breathShare) ? Math.min(99, A.breathShare * (0.85 + rnd() * 0.2)) : null,
      peak: isFinite(E.peak20) ? E.peak20 - 6 + rnd() * 5 : null, peak20: isFinite(E.peak20) ? E.peak20 - 6 + rnd() * 5 : null,
      hrr60: isFinite(E.hrr60) ? E.hrr60 + (rnd() - 0.5) * 8 : null, trainType: meta.ctx === 'training' ? 'session' : '' });
  }
  if (meta.ctx === 'ortho') { const O = orthoTest(A, meta.standMark); if (O.valid) for (const h of out) { h.oLie = O.lieHR - 1.5 + (rnd() - 0.5) * 4; h.oRise = O.sustained + (rnd() - 0.5) * 6; h.oRmssd = O.rmssdLie * (0.9 + rnd() * 0.25); } }
  if (meta.ctx === 'training') out.push({ id: 'sample-lthr', start: meta.start - 9 * 864e5, ctx: 'training', pos: 'walking', trainType: 'lthr', lthr: 158, lthrValid: true, peak20: 163 });
  return out;
}

const ORTHO_WHY = {
  short: 'The recording was too short. Lie still for 3 minutes, stand up at the signal, and stand still for 3 minutes.',
  nostand: 'No change of position was found: heart rate did not rise as it does on standing. Choose the orthostatic test before you start so the app signals when to stand.',
  shortLie: 'You stood up too soon after starting. Lie still for at least 90 seconds (3 minutes is better) before standing.',
  shortStand: 'The recording stopped less than 2 minutes after standing. Stand still for 3 minutes before stopping.',
  signal: 'Too much of the recording was unusable (strap contact or movement). Moisten the electrodes and keep still while lying.'
};
/* ---------- plain-language grading ---------- */
const GRADE = {
  fav: { label: 'Favourable', cls: 'fav', rank: 0 }, norm: { label: 'Within normal range', cls: 'in', rank: 1 },
  bord: { label: 'Borderline', cls: 'bord', rank: 2 }, out: { label: 'Outside normal range', cls: 'red', rank: 3 },
  na: { label: 'Not assessed', cls: 'info', rank: -1 }
};
const gchip = g => `<span class="chip ${GRADE[g].cls}">${GRADE[g].label}</span>`;
const higherBetter = (v, q) => !isFinite(v) ? 'na' : v < q.p5 ? 'out' : v < q.p15 ? 'bord' : v < q.p75 ? 'norm' : 'fav';
function gradeAll(A, meta, R, X = null) {
  const ctx = meta.ctx, pos = meta.pos, sleep = ctx === 'sleep', med = ctx === 'meditation', train = ctx === 'training' || pos === 'walking';
  const f = (v, d = 0) => fmt(v, d), sexW = R.sex === 'M' ? 'men' : R.sex === 'F' ? 'women' : 'adults';
  const hrNote = A.meanHR > 75 && !train ? ` Your heart rate averaged ${f(A.meanHR)} bpm during this reading, and HRV is naturally lower at faster heart rates.` : '';
  const G = {}, add = (k, o) => { G[k] = o; };
  // heart rate
  { const v = A.meanHR; let g, t;
    if (train) { g = 'na'; t = 'During exercise your heart rate is meant to rise, so the average is not graded. See peak heart rate and recovery instead.'; }
    else if (sleep) { g = v < 35 ? 'out' : v < 40 ? 'bord' : v <= 60 ? 'fav' : v <= 75 ? 'norm' : v <= 90 ? 'bord' : 'out';
      t = { fav: 'A low, steady heart rate during sleep is typical of good fitness and restful sleep.', norm: 'A typical heart rate for sleep.', bord: v < 40 ? 'Slower than usual even for sleep. This can be normal in endurance athletes; mention it to a doctor if you also feel faint or unusually tired during the day.' : 'Higher than usual for sleep. Alcohol, a late meal, heat, stress or illness can keep night-time heart rate up.', out: v < 35 ? 'Very slow for sleep. Please discuss this with a doctor, especially if you have dizziness or fainting.' : 'Well above the usual range for sleep. If this is repeated on other nights, discuss it with a doctor.' }[g]; }
    else { const lo = pos === 'standing' ? 50 : 40, hi = pos === 'standing' ? 90 : 79;
      g = v < 40 ? 'out' : v > 100 ? 'out' : v < lo ? 'bord' : v < 60 ? 'fav' : v <= hi ? 'norm' : 'bord';
      t = { fav: 'A resting heart rate in the 40s or 50s usually reflects good aerobic fitness.', norm: 'A typical resting heart rate.', bord: v < lo ? 'Slower than usual for this position. Often normal in fit people; mention it to a doctor if you feel light-headed.' : 'A little higher than ideal for rest. Caffeine, stress, heat, dehydration, poor sleep, illness or recent activity can raise it. If your heart rate on waking is regularly above 80, mention it at your next check-up.', out: v > 100 ? 'Above 100 beats per minute at rest (tachycardia). This is often temporary, for example with fever, dehydration, anxiety or stimulants, but a resting rate that stays this high should be checked by a doctor.' : 'Below 40 beats per minute while awake is unusually slow unless you are a trained endurance athlete. If you also feel dizzy, faint or unusually tired, see a doctor.' }[g]; }
    add('hr', { title: 'Heart rate', short: 'heart rate', value: f(v) + ' bpm', g, what: 'How many times your heart beat per minute, on average, during the recording.', text: t }); }
  // RMSSD
  { const q = R.norms.rmssd, v = A.rmssd; let g, t;
    if (train) { g = 'na'; t = 'HRV falls sharply during exercise, so it is not compared with resting norms.'; }
    else if (med) { g = 'na'; t = 'Slow, paced breathing raises HRV on purpose, so it is not compared with resting norms. See breathing coupling instead.'; }
    else { g = higherBetter(v, q);
      t = { fav: `Higher than most ${sexW} of your age in this position. This points to strong "rest and recover" activity in your nervous system.`, norm: `Typical for ${sexW} of your age in this position.`, bord: 'On the low side. HRV drops temporarily with stress, short or poor sleep, alcohol, hard training, illness or dehydration. Compare it with morning readings over several days before drawing conclusions.' + hrNote, out: `Lower than about 95 % of ${sexW} of your age in this position. A single low reading is common and usually temporary.${hrNote} If your morning readings stay this low, it is worth discussing with a doctor. Regular exercise, good sleep and stress management usually raise HRV over time.` }[g]; }
    add('rmssd', { title: 'Heart rate variability (RMSSD)', short: 'heart rate variability', value: f(v, 1) + ' ms', g, what: 'How much the time between heartbeats changes from one beat to the next. At rest, higher values usually mean your body is relaxed and recovering well.', text: t, ref: q }); }
  // SDNN
  { const q = R.norms.sdnn, v = A.sdnn, short = A.dur - A.gapSec <= 1200; let g, t;
    if (train || med) { g = 'na'; t = 'Not graded during exercise or breathing practice.'; }
    else if (!short) { g = 'na'; t = 'SDNN grows with the length of the recording, so it is only graded for readings of 20 minutes or less.'; }
    else { g = higherBetter(v, q); t = { fav: 'Higher than typical: your heart rhythm adapts well over minutes as well as beat to beat.', norm: 'Typical overall variability for your age.', bord: 'Somewhat low overall variability. Like RMSSD, it varies with sleep, stress and fitness.', out: 'Low overall variability for your age. If this recurs on morning readings, it is worth mentioning to a doctor.' }[g]; }
    add('sdnn', { title: 'Overall variability (SDNN)', short: 'overall variability', value: f(v, 1) + ' ms', g, what: 'How much your heart rate varied over the whole recording, including slower ups and downs.', text: t }); }
  // orthostatic test: the whole-recording values mix lying and standing, so the test's own results are graded instead
  const O = ctx === 'ortho' && X ? X.ortho : null;
  if (ctx === 'ortho') {
    add('hr', { title: 'Heart rate', short: 'heart rate', value: f(A.meanHR) + ' bpm', g: 'na', what: 'Average over the whole test, lying and standing together.', text: 'Not graded: lying and standing heart rates are shown separately in the orthostatic test result.' });
    add('rmssd', { title: 'Heart rate variability (RMSSD)', short: 'heart rate variability', value: f(A.rmssd, 1) + ' ms', g: 'na', what: 'Beat-to-beat variation over the whole test.', text: 'Not graded: standing up lowers HRV, so lying and standing values are shown separately in the orthostatic test result.' });
    add('sdnn', { title: 'Overall variability (SDNN)', short: 'overall variability', value: f(A.sdnn, 1) + ' ms', g: 'na', what: 'Overall variation over the whole test.', text: 'Not graded: the change of position on purpose makes SDNN large.' });
    if (O && O.valid) {
      const v = O.sustained, g = v >= 30 ? 'bord' : 'norm';
      add('ortho', { title: 'Heart rate on standing', short: 'heart rate on standing', value: '+' + f(v) + ' bpm', g,
        what: `How much higher your heart rate stayed after standing (${f(O.standHR)} bpm) than while lying (${f(O.lieHR)} bpm). It jumps first, to ${f(O.peakHR)} bpm here, then settles.`,
        text: g === 'norm' ? 'A typical response: heart rate rises on standing, then settles 10–20 bpm above lying. Compared with your own earlier tests, a larger rise or a higher lying heart rate than usual can mean you have not recovered from training, illness, poor sleep or dehydration.'
          : 'A rise of 30 bpm or more that lasts while standing is larger than usual. Dehydration, illness, heat or a hard training block can cause it. If it happens repeatedly, or you feel dizzy, light-headed or faint when standing, mention it to a doctor.' });
    } else add('ortho', { title: 'Orthostatic test', short: 'orthostatic test', value: '—', g: 'na', what: 'Heart rate lying, then after standing up.', text: ORTHO_WHY[O ? O.reason : 'short'] || ORTHO_WHY.short });
  }
  // breathing
  if (A.breath) { const v = A.breath.median; let g, t;
    if (med) { g = v <= 7 ? 'fav' : v <= 12 ? 'norm' : 'bord'; t = { fav: 'In the slow "resonance" range of about 4.5–7 breaths per minute used in HRV-biofeedback breathing.', norm: 'Slow, relaxed breathing. Slowing to about 6 breaths per minute (5 seconds in, 5 seconds out) strengthens the effect.', bord: 'Faster than usual for a breathing practice. Try slower, even breaths.' }[g]; }
    else if (train) { g = 'na'; t = 'Breathing speeds up during exercise, so it is not graded.'; }
    else { g = v > 24 ? 'out' : v > 20 ? 'bord' : 'norm'; t = { norm: v < 8 ? 'Very slow breathing, which is normal when deeply relaxed or asleep. It does make the LF/HF ratio unreliable.' : 'A normal resting breathing rate.', bord: 'Slightly fast for rest. This can reflect anxiety, recent activity, heat or congestion.', out: 'Fast breathing at rest. If you were resting and felt short of breath, seek medical advice.' }[g]; }
    add('br', { title: 'Breathing rate', short: 'breathing rate', value: f(v, 1) + ' /min', g, what: A.breathSource === 'acc' ? 'Breaths per minute, measured from the rise and fall of your chest by the motion sensor in the strap.' : 'Breaths per minute, estimated indirectly from small changes in the ECG that follow your breathing.' + (A.hasAcc ? ' The motion sensor could not be used because you were moving.' : ''), text: t }); }
  else if (A.breathSource === 'none') add('br', { title: 'Breathing rate', short: 'breathing rate', value: 'Not measured', g: 'na',
    what: 'Breaths per minute, measured from the rise and fall of your chest by the motion sensor in the strap.',
    text: (A.hasAcc ? 'Your chest moved too much during the session (pedalling or running rocks the upper body), so the motion sensor could not pick out your breathing. ' : 'The motion sensor was not available, so breathing could not be measured. ') + 'An estimate from the ECG isn\u2019t reliable during exercise, so none is shown.' });
  if (med && isFinite(A.breathShare)) { const v = A.breathShare, g = v >= 60 ? 'fav' : v >= 35 ? 'norm' : 'bord';
    add('coupling', { title: 'Breathing–heart coupling', short: 'breathing–heart coupling', value: f(v) + ' %', g, what: 'How closely your heart rate rose and fell with each breath. This is the main goal of paced breathing.', text: { fav: 'Your heart rate followed your breathing very closely, which is exactly what paced breathing aims for.', norm: 'Moderate coupling. Smooth, unhurried breaths at about 6 per minute usually increase it.', bord: 'Heart rate and breathing were only loosely linked. Try slower, even breaths, for example 5 seconds in and 5 seconds out.' }[g] }); }
  // exercise (training context, or any recording that reached a hard effort)
  X = X || { ER: A.exercise, WM: { v: A.hrMax, src: 'age', label: 'age formula', AF: ageFormulas(R.age, R.sex) }, rec: meta.recovery === 'passive' ? 'passive' : 'active', tt: ctx === 'training' ? 'session' : null };
  const E = X.ER, WMv = X.WM.v;
  if (E && (ctx === 'training' || E.peak20 > 0.75 * WMv)) {
    const pk = isFinite(E.peak20) ? E.peak20 : E.peak, pct = 100 * pk / WMv;
    add('peak', { title: 'Peak heart rate', short: 'peak heart rate', value: f(pk) + ' bpm', g: 'na', what: 'The highest heart rate held for 20 seconds during the recording.',
      text: `${f(pct)} % of your working maximum (${f(WMv)} bpm). ${pct >= 95 ? 'A maximal or near-maximal effort.' : pct >= 85 ? 'A hard effort.' : pct >= 70 ? 'A moderate effort.' : 'A light effort.'} Peak heart rate reflects how hard you worked, not fitness, so it is not graded.` });
    if (ctx === 'training') {
      const W = X.WM, AF = W.AF;
      add('maxhr', { title: 'Maximum heart rate', short: 'maximum heart rate', value: f(WMv) + ' bpm', g: 'na', what: 'The highest heart rate your heart can reach. It sets your training zones.',
        text: (W.src === 'observed' ? `Based on the highest 20-second heart rate in your training recordings (${f(W.raw)} bpm), plus 2 % because your true maximum is likely a few beats higher than anything recorded so far.`
          : W.src === 'ramp' ? `Measured directly in a ramp test where your heart rate levelled off, the most reliable way to find it.`
          : `No training recordings yet, so this is estimated from your age (Tanaka formula). Record training sessions or do a ramp test to replace it with your own value.`)
          + ` Age formulas give ${f(AF.lo)}–${f(AF.hi)} bpm.` + (W.highMax ? ' Your recorded maximum is more than 12 % above the Tanaka estimate: you are a high-max individual, and age formulas under-read your maximum.' : '') });
      const L = HRR_LIMITS[X.rec], recW = X.rec === 'active' ? 'active' : 'passive';
      if (E.end == null) add('hrr', { title: 'Heart-rate recovery (1 min)', short: 'heart-rate recovery', value: 'Not measured', g: 'na', what: 'How far your heart rate falls in the first minute after you stop exercising.',
        text: 'The recording ended while you were still exercising, so recovery could not be measured. This says nothing bad about your heart. To measure it, tap “Start recovery” when you stop and keep recording for at least two minutes.' });
      else if (isFinite(E.hrr60)) {
        const v = E.hrr60, g = v <= L.out ? 'out' : v <= L.bord ? 'bord' : v < L.fav ? 'norm' : 'fav';
        add('hrr', { title: 'Heart-rate recovery (1 min)', short: 'heart-rate recovery', value: f(v) + ' bpm', g, what: `How far your heart rate fell in the first minute after you stopped exercising (${recW} recovery).`,
          text: { fav: 'A fast recovery, typical of good aerobic fitness.', norm: 'A normal recovery after exercise.',
            bord: `Slightly slower than expected for ${recW} recovery. Heat, dehydration, fatigue and how abruptly you stopped all affect it. Check it again after your next session.`,
            out: `A fall of ${L.out} bpm or less in the first minute is slower than expected for ${recW} recovery. If it stays this slow on repeat tests, discuss it with a doctor.` }[g]
            + (X.rec === 'active' ? ` Because you kept moving, the threshold is relaxed (${L.out} bpm instead of ${HRR_LIMITS.passive.out} bpm for standing still).` : '') });
      } else if (!E.cut) add('hrr', { title: 'Heart-rate recovery (1 min)', short: 'heart-rate recovery', value: 'Not measured', g: 'na', what: 'How far your heart rate falls in the first minute after you stop exercising.',
        text: `The recording continued for ${f(E.after)} s after ${E.src === 'marked' ? 'you tapped Start recovery' : 'you finished'}, but the strap signal was missing around one minute, so recovery could not be measured. This says nothing about your heart. Moisten the electrodes and keep the strap snug for the whole recovery.` });
      else add('hrr', { title: 'Heart-rate recovery (1 min)', short: 'heart-rate recovery', value: 'Cut short', g: 'na', cut: true, what: 'How far your heart rate falls in the first minute after you stop exercising.',
        text: `The recording stopped ${f(E.after)} s after ${E.src === 'marked' ? 'you tapped Start recovery' : 'you finished'}${meta.stopWhy === 'user' ? ' (Stop was held)' : meta.stopWhy === 'auto' ? ' (auto-stop)' : ''}, so recovery could not be measured. This says nothing about your heart. Keep recording for at least two minutes after Start recovery.` });
      if (X.tt === 'ramp' && X.ramp) { const r = X.ramp;
        add('ramp', { title: 'Ramp test result', short: 'ramp test', value: r.valid ? f(r.max) + ' bpm' : 'Incomplete', g: 'na', what: 'A step test to exhaustion that measures your maximum heart rate directly.',
          text: !r.valid ? rampInvalid(r, true)
            : r.plateau ? `Your heart rate levelled off at ${f(r.max)} bpm over the final steps, so this is your true maximum. It now sets your training zones.`
            : `Your heart rate was still rising when you stopped (${f(r.max)} bpm), so your true maximum is probably higher. This value is a floor, not a ceiling.` }); }
      if (X.tt === 'dfa' && X.dfa) { const r = X.dfa;
        add('dfa', { title: 'Aerobic threshold (DFA α1)', short: 'aerobic threshold', value: r.valid ? f(r.vt1) + ' bpm' : 'Not determined', g: 'na', what: 'The heart rate where easy effort turns moderate, found from how orderly your beat-to-beat variation is (DFA α1 falls to 0.75).',
          text: r.valid ? `Your aerobic threshold is about ${f(r.vt1)} bpm${isFinite(r.vt2) ? `, and your anaerobic threshold about ${f(r.vt2)} bpm (α1 = 0.5)` : ''}.${r.steep ? ' DFA α1 fell steeply, so both thresholds sit close together; the aerobic threshold is the more reliable of the two.' : ''} Easy, base-building training stays below the aerobic threshold.` : DFA_WHY[r.reason] || DFA_WHY.flat }); }
      if (X.tt === 'intervals' && X.plan) { const P = X.plan;
        add('intervals', { title: 'Interval rounds', short: 'interval rounds', value: P.notStarted ? 'None done' : P.done + (P.done === 1 ? ' round' : ' rounds'), g: 'na', what: 'Your heart rate in each round of your interval plan.',
          text: P.notStarted ? planNotStarted(P) : P.done ? `${planHR(P, f).replace(/^a/, 'A')}${isFinite(P.peak) ? ` (peak ${f(P.peak)} bpm)` : ''}. See the training pages for every round.` : 'Round 1 was stopped part-way by Start recovery. See the training pages.' }); }
      if (X.tt === 'intervals' && X.iv) { const b = X.iv.bouts;
        add('intervals', { title: 'Interval efforts', short: 'interval efforts', value: b.length ? b.length + (b.length === 1 ? ' effort' : ' efforts') : 'None found', g: 'na', what: 'The hard efforts in this session, found automatically from your heart rate, and how far it fell between them.',
          text: b.length ? `Peaks ranged from ${f(Math.min(...b.map(x => x.peak)))} to ${f(Math.max(...b.map(x => x.peak)))} bpm. ${isFinite(X.iv.fade) && X.iv.fade >= 5 ? `Your peak rose ${f(X.iv.fade)} bpm over the session, a sign of building fatigue.` : 'Your peaks stayed consistent across the session.'} See the training pages for each effort.` : 'No distinct efforts stood out from the rest of the session. Efforts are detected when heart rate rises well above the session’s easy level for at least 20 seconds.' }); }
      if (X.tt === 'tempo' && X.tempo) { const T = X.tempo;
        add('tempo', { title: 'Tempo steadiness', short: 'tempo steadiness', value: T.valid ? 'Drift ' + (T.drift >= 0 ? '+' : '−') + f(Math.abs(T.drift), 1) + ' %' : 'Too short', g: 'na', what: 'How evenly you held a sustained effort. Cardiac drift is how much your heart rate crept up in the second half at the same effort.',
          text: !T.valid ? 'The sustained part lasted less than 10 minutes, too short to judge drift. Hold the tempo effort for at least 10 minutes.'
            : T.drift > 10 ? 'A large drift: your heart rate climbed well above where it started. Heat, dehydration, fatigue or going too hard early are the usual reasons.'
            : T.drift > 5 ? 'A moderate drift. Some rise is normal on long or warm efforts; less drift at the same pace over time is a sign of improving endurance.'
            : `A steady effort: heart rate stayed within ±5 bpm of ${f(T.avg)} bpm for ${f(100 * T.within)} % of the block.` }); }
      if (X.tt === 'lthr' && X.lt) { const r = X.lt;
        add('lthr', { title: 'Threshold heart rate (LTHR)', short: 'threshold heart rate', value: r.valid ? f(r.lthr) + ' bpm' : 'Incomplete', g: 'na', what: 'The heart rate you can sustain for about an hour: your average over the last 20 minutes of a 30-minute all-out effort.',
          text: r.valid ? `Your threshold heart rate is ${f(r.lthr)} bpm. Zones based on it are more accurate than percentages of maximum for hard training.${r.noPlateau ? ` Heart rate was still climbing over the last 5 minutes (+${f(r.slope5, 1)} bpm a minute), so the effort did not level off and this threshold is less certain. Repeat the test, holding an even effort from the start, to confirm it.` : ''}` : 'The effort lasted less than 25 minutes, so the threshold could not be measured reliably. Warm up first, press Start as the effort begins, and hold the hardest pace you can for the full 30 minutes.' }); }
    }
  }
  // QTc: graded (Bazett, the correction the reference range was set with) only on steady stretches at 50-100 bpm
  { const QS = A.qtcSteady, v = QS && isFinite(QS.qtc) ? QS.qtc : NaN, L = R.qtcLim, rate = !QS && isFinite(A.qtc);
    let g = !isFinite(v) ? 'na' : v < 320 ? 'out' : v < 330 ? 'bord' : v <= L.norm ? 'norm' : v <= L.bord ? 'bord' : 'out';
    const urgent = v >= 500;
    const t = { na: 'Could not be measured reliably in this recording.', norm: 'Within the normal range.', bord: v < 330 ? 'Slightly shorter than typical. This is usually a measurement effect with a chest strap; a standard ECG can confirm.' : `Slightly longer than typical for ${sexW}. This may be a measurement limit of a chest strap, or due to certain medicines or low potassium or magnesium. Worth a standard ECG if it repeats.`, out: urgent ? 'Well above 500 ms. Chest straps can over-estimate QTc, but a value this high should be checked with a standard 12-lead ECG promptly. Arrange a medical review soon, and seek urgent care if you have fainting or palpitations.' : v < 320 ? 'Shorter than the normal range. This needs confirming with a standard 12-lead ECG; please mention it to a doctor.' : `Longer than the normal limit for ${sexW}. Chest straps can over-estimate QTc, so it needs confirming with a standard 12-lead ECG. Please discuss it with a doctor, especially if you take medicines known to affect the QT interval.` }[g];
    const how = isFinite(v) ? ` Graded on ${QS.sec >= 120 ? f(QS.sec / 60) + ' minutes' : f(QS.sec) + ' seconds'} of steady heart rate (about ${f(QS.hr)} bpm) with the Bazett correction, the one the normal range was set with; Fridericia gives ${f(QS.qtcF)} ms.` : '';
    add('qtc', { title: 'QTc (heart reset time)', short: 'QTc', value: rate ? 'Not assessed (rate)' : f(v) + ' ms', g, urgent, rate, what: 'The time your heart’s main chambers take to electrically reset after each beat, adjusted for heart rate. Values that are too long can increase the risk of rhythm problems.',
      text: rate ? `${QTC_RATE_NOTE} Over the whole recording (mean heart rate ${f(A.meanHR)} bpm) it measured ${f(A.qtc)} ms (Bazett) and ${f(A.qtcF)} ms (Fridericia); these are not compared with the normal range. For a graded QTc, record at rest, for example a morning reading.`
        : QS && QS.few ? 'Too few clear T waves in the steady part of this recording to measure it reliably.' : t + how }); }
  // QRS
  { const v = A.qrs, g = !isFinite(v) ? 'na' : v >= 120 ? 'out' : v > 100 ? 'bord' : v < 50 ? 'bord' : 'norm';
    add('qrs', { title: 'QRS width', short: 'QRS width', value: f(v) + ' ms', g, what: 'How long the electrical signal takes to spread through the heart’s main pumping chambers.', text: { na: 'Could not be measured reliably.', norm: 'Normal conduction through the pumping chambers.', bord: v < 50 ? 'Unusually narrow, most likely a measurement effect.' : 'Slightly wide. Often harmless (a minor conduction variant), but a standard ECG can confirm.', out: 'Wide. This can indicate a bundle branch block. A chest strap cannot confirm it; please arrange a standard ECG.' }[g] }); }
  // ectopic beats
  { const pct = 100 * A.ectopicBeats / A.beats, g = pct > 10 ? 'out' : pct >= 1 ? 'bord' : 'norm';
    const weakTxt = A.weakSec >= 60 ? ` For ${durShort(A.weakSec)} the strap's signal was too weak to judge extra beats (the spikes shrank, usually because the strap shifted or lost contact); moisten the electrodes and check the strap sits snugly.` : '';
    add('ect', { title: 'Extra beats (ectopics)', short: 'extra beats', value: f(A.ectopicBeats) + (A.ectopicBeats === 1 ? ' beat · ' : ' beats · ') + f(pct, 2) + ' %', g, what: 'Early or extra heartbeats, often felt as a "skipped" or "thumping" beat. Occasional ectopic beats are very common in healthy people.', text: { norm: A.ectopicBeats ? 'A small number of extra beats, which is common and usually harmless.' : 'No extra beats were detected.', bord: 'More extra beats than usual. They are often linked to caffeine, alcohol, stress or poor sleep. If they are frequent on repeat recordings, mention it to a doctor.', out: 'A high number of extra beats (over 10 % of all beats). Please discuss this with a doctor; a longer heart monitor may be recommended.' }[g] + weakTxt }); }
  // pauses
  { const lp = A.pauses.reduce((a, p) => Math.max(a, p.ms), 0) / 1000, g = lp >= 3 ? 'out' : lp > 2 ? (sleep ? 'norm' : 'bord') : 'norm';
    add('pause', { title: 'Pauses between beats', short: 'pauses between beats', value: A.pauses.length ? A.pauses.length + ' · longest ' + lp.toFixed(2) + ' s' : 'None over 2 s', g, urgent: lp >= 3, what: 'Gaps of more than 2 seconds between heartbeats.', text: { norm: A.pauses.length ? 'Brief pauses of 2–3 seconds during sleep are common and usually normal.' : 'No long gaps between beats.', bord: 'A brief gap of 2–3 seconds. This can be normal, for example during deep relaxation or in fit people, but note it if it recurs or you feel light-headed.', out: 'A gap of 3 seconds or more between beats. Please have this reviewed by a doctor, especially if you have had dizziness or fainting. Seek urgent care if you faint.' }[g] }); }
  // T waves & J point
  if (ctx === 'training') {
    { const v = A.tPosPct, g = isFinite(v) && v < 70 ? 'bord' : 'na';
      add('t', { title: 'T-wave shape', short: 'T-wave shape', value: f(v) + ' % upright', g, what: 'The shape of the “recovery” wave after each beat.', text: g === 'bord' ? 'Many recovery waves were inverted during exercise. Strap movement often causes this, but if it recurs, mention it to a doctor.' : 'T waves often flatten at high heart rates and when the strap moves, so during exercise they are not compared with resting values.' }); }
    { const v = A.jAmp, g = isFinite(v) && v < -200 ? 'bord' : 'na';
      add('j', { title: 'ST level (J-point)', short: 'ST level', value: f(v) + ' µV', g, what: 'The level of the ECG just after each beat, compared with the baseline.', text: (g === 'bord' ? 'A large dip during exercise (more than 200 µV). It is often positional or normal with a chest strap, but worth mentioning to a doctor. ' : 'During exercise this level normally dips (junctional depression), so it is not compared with resting values. ') + 'A single chest lead cannot tell a normal exercise pattern from an abnormal one: if you have chest pain, pressure or unusual breathlessness on exertion, see a doctor about a clinical exercise stress test.' }); }
  } else {
  { const v = A.tPosPct, g = !isFinite(v) ? 'na' : v >= 90 ? 'norm' : v >= 70 ? 'bord' : 'out';
    add('t', { title: 'T-wave shape', short: 'T-wave shape', value: f(v) + ' % upright', g, what: 'The shape of the “recovery” wave after each beat.', text: { na: 'Could not be assessed.', norm: 'Recovery waves had the expected upright shape.', bord: 'Some recovery waves were flattened or inverted. With a chest strap this often reflects strap or body position; if it persists, check with a standard ECG.', out: 'Many recovery waves were inverted. This can be positional with a chest strap, but should be checked with a standard ECG.' }[g] }); }
  { const v = A.jAmp, g = !isFinite(v) ? 'na' : (v < -150 || v > 300) ? 'out' : (v < -100 || v > 200) ? 'bord' : 'norm';
    add('j', { title: 'ST level (J-point)', short: 'ST level', value: f(v) + ' µV', g, what: 'The level of the ECG just after each beat, compared with the resting baseline.', text: { na: 'Could not be assessed.', norm: 'At the expected level.', bord: 'Slightly shifted. A chest strap gives a single view and cannot diagnose heart strain; mention it to a doctor if you have chest discomfort on exertion.', out: 'Clearly shifted. A chest strap cannot diagnose the cause, but this should be checked with a standard ECG, and urgently if you have chest pain.' }[g] }); }
  }
  // signal quality
  { // unusable share of the whole recording: gaps, noise and lost contact counted once (unusablePct), or noisy beats
    // on top of the gaps when that is higher (noise the block check missed)
    const lost = 100 * (meta.gap || 0) / FS / Math.max(1, A.dur), noisy = A.noisePct, v = Math.min(100, Math.max(A.unusablePct || 0, noisy * (1 - lost / 100) + lost)), g = v > 20 ? 'out' : v >= 5 ? 'bord' : 'norm';
    const lostMin = (meta.gap || 0) / FS / 60, lostTxt = lostMin >= 1 ? Math.round(lostMin) + ' min' : Math.round(lostMin * 60) + ' s';
    // say what actually happened: a lost connection needs different advice from a noisy signal
    // the part that isn't Bluetooth loss: noisy blocks, lost contact or flat signal, or noisy beats, whichever is higher
    const bad = Math.max(noisy, (A.unusablePct || 0) - (A.gapPct || 0));
    const why = lost > 0.5 && lost >= bad
      ? `The strap's signal was lost for ${lostTxt} (the Bluetooth connection dropped); ${bad >= 0.05 ? `noise or lost contact affected ${f(bad, 1)} % of the recording.` : 'the rest was clean.'} Lost and noisy stretches are left out of every measurement. Keeping the phone close to the strap, for example in a chest or front pocket, helps.`
      : `${f(bad, 1)} % of the recording was noisy, flat or without strap contact${lost > 0.5 ? ` and ${lostTxt} was lost over Bluetooth` : ''}. Those stretches are left out of every measurement. Moisten the electrodes, tighten the strap and keep still where possible.`;
    const clk = sec => meta.start ? new Date(meta.start + sec * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : durShort(sec);
    // a few spans are listed; many (a loose strap overnight) are summed up, with the longest
    const lostQ = !(A.lost && A.lost.length) ? '' : A.lost.length <= 4
      ? ` The strap lost contact ${A.lost.map(sp => `at ${clk(sp.t0)}–${clk(sp.t1)}`).join(', ')} (${durShort(A.lostSec)} in all): beats went missing there, so that stretch is left out of extra beats, pauses and averages.`
      : (() => { const lg = A.lost.reduce((a, b) => (b.t1 - b.t0 > a.t1 - a.t0 ? b : a)); return ` The strap lost contact ${A.lost.length} times (${durShort(A.lostSec)} in all; longest at ${clk(lg.t0)}–${clk(lg.t1)}): beats went missing there, so those stretches are left out of extra beats, pauses and averages.`; })();
    const gapQ = A.gaps && A.gaps.length ? ` ${A.gaps.length === 1 ? 'One gap' : A.gaps.length + ' gaps'} of over 2 s with your heart rate above 100 bpm on both sides ${A.gaps.length === 1 ? 'was' : 'were'} a signal dropout, not a pause, and ${A.gaps.length === 1 ? 'is' : 'are'} not graded.` : '';
    const weakQ = A.weakSec >= 60 ? ` For ${durShort(A.weakSec)} the heartbeat spikes were much smaller than usual (the strap had probably shifted or lost some contact): heart rate was still measured, but extra beats were not judged there.` : '';
    G.noisyRec = g === 'bord' || g === 'out';
    add('quality', { title: 'Signal quality', short: 'signal quality', value: f(100 - v) + ' % usable', unusable: v, g, what: 'How much of the recording was clean enough to analyse.', text: { norm: weakQ || lostQ || gapQ ? 'Good signal overall.' + lostQ + gapQ + weakQ : 'Good signal; the results are reliable.', bord: 'Part of the recording could not be used, so the results are a little less precise. ' + why + lostQ + gapQ, out: 'Much of the recording could not be used, so treat these results with caution and repeat the reading. ' + why + lostQ + gapQ }[g] }); }
  // a noisy recording: noise can look like extra beats, so they are not graded (the count stays, marked unreliable)
  if (G.noisyRec && G.ect) {
    G.ect.g = 'na'; G.ect.unreliable = true;
    G.ect.text = 'Not graded: part of the signal was noisy, and noise can look like extra beats, so this count is probably too high. Repeat the reading with moistened electrodes and a snug strap to check.';
  }
  return G;
}
function overallVerdict(G) {
  const base = verdictOf(G);
  if (!G.noisyRec) return base;
  base.text = base.text.replace(' No action is needed based on this reading.', '');
  // borderline or poor signal: the warning comes first, and the verdict is never better than borderline
  const out = G.quality.g === 'out';
  return { g: GRADE[base.g].rank >= GRADE.bord.rank ? base.g : 'bord',
    head: out ? 'Poor signal: treat these results with caution' : 'Partly noisy signal: some results are less reliable',
    text: `${out ? 'Much' : 'Part'} of the recording was noisy or lost, so the extra-beat count and the highest heart rate can't be trusted and are not graded. ${base.text}` };
}
function verdictOf(G) {
  const list = Object.values(G).filter(x => x && typeof x === 'object' && x.g !== 'na' && x !== G.quality);
  const urgent = list.filter(x => x.urgent && x.g === 'out'), reds = list.filter(x => x.g === 'out'), ambers = list.filter(x => x.g === 'bord'), favs = list.filter(x => x.g === 'fav');
  const join = a => { const n = a.map(x => x.short); return n.length < 2 ? n.join('') : n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1]; };
  const cap = t => t.charAt(0).toUpperCase() + t.slice(1), are = a => a.length > 1 ? 'are' : 'is';
  const favTxt = favs.length ? ` ${cap(join(favs))} ${are(favs)} better than typical for your age.` : '';
  if (urgent.length) return { g: 'out', head: 'One finding should be reviewed by a doctor soon', text: `The ${join(urgent)} result is outside the normal range by a margin that warrants medical review. Chest-strap readings can be affected by strap position and movement, so a doctor may confirm it with a standard ECG. If you have fainting, chest pain, a racing heart or severe breathlessness, seek urgent care.` };
  if (reds.length) return { g: 'out', head: `${reds.length} value${reds.length > 1 ? 's' : ''} outside the normal range`, text: `${cap(join(reds))} ${reds.length > 1 ? 'were' : 'was'} outside the normal range in this reading${ambers.length ? `, and ${join(ambers)} ${ambers.length > 1 ? 'were' : 'was'} borderline` : ''}.${favTxt} Single readings vary with sleep, stress, caffeine and activity, so repeat the reading under similar conditions. If the result persists, discuss it with a doctor and bring this report.` };
  if (ambers.length >= 2) return { g: 'bord', head: 'Largely normal, with a few values worth watching', text: `${cap(join(ambers))} are borderline; the other measurements are within the normal range.${favTxt} Borderline values are common in a single reading; watch the trend over several readings.` };
  if (ambers.length === 1) return { g: favs.length >= 2 ? 'fav' : 'norm', head: favs.length >= 2 ? 'A favourable result, with one value to watch' : 'Normal overall, with one value to watch', text: `Everything except ${join(ambers)} is within or better than the normal range.${favTxt} ${cap(join(ambers))} is borderline, which on its own in a single reading is not a concern; see its card for details.` };
  return { g: favs.length ? 'fav' : 'norm', head: favs.length ? 'All values normal, several favourable' : 'All values within the normal range', text: `Every graded measurement is within the normal range for your age and sex.${favTxt} No action is needed based on this reading.` };
}
const plain = t => `<div class="plain"><b>In plain terms</b> ${t}</div>`;
/* short summary for the "Recording complete" screen: the report's own verdict and grades, 4-6 rows by context */
let LAST_SUM = '';
function summaryCard(A, meta, G, OV, B, X, O) {
  const row = (label, value, g, note) => `<div class="sum-row"><span>${label}</span><b>${value}</b>${g && g !== 'na' ? gchip(g) : ''}${note ? `<small>${note}</small>` : ''}</div>`;
  const worst = ks => ks.map(k => G[k]).filter(x => x && x.g !== 'na').sort((a, b) => GRADE[b.g].rank - GRADE[a.g].rank)[0];
  const rows = [];
  if (meta.ctx === 'training') {
    const E = A.exercise || {};
    const test = X.tt === 'ramp' && X.ramp && X.ramp.valid ? ['Maximum heart rate', fmt(X.ramp.max) + ' bpm'] : X.tt === 'dfa' && X.dfa && X.dfa.valid ? ['Aerobic threshold', fmt(X.dfa.vt1) + ' bpm']
      : X.tt === 'lthr' && X.lt && X.lt.valid ? ['Threshold heart rate', fmt(X.lt.lthr) + ' bpm'] : null;
    if (test) rows.push(row(test[0], test[1]));
    rows.push(row('Avg heart rate', fmt(A.meanHR) + ' bpm'));
    rows.push(G.peak ? row('Peak heart rate', G.peak.value, G.peak.g) : row('Peak heart rate', fmt(E.peak20) + ' bpm'));
    if (G.hrr) rows.push(row('Recovery after 1 min', G.hrr.value, G.hrr.g));
  } else if (meta.ctx === 'ortho' && O) {
    rows.push(row('Avg heart rate lying / standing', fmt(O.lieHR) + ' / ' + fmt(O.standHR) + ' bpm'));
    rows.push(row('Rise on standing', '+' + fmt(O.sustained) + ' bpm', G.ortho && G.ortho.g));
    rows.push(row('HRV lying / standing', fmt(O.rmssdLie, 0) + ' / ' + fmt(O.rmssdStand, 0) + ' ms'));
  } else {
    if (meta.ctx === 'sleep' && A.minHR) rows.push(row('Lowest heart rate', fmt(A.minHR.v) + ' bpm'));
    if (G.hr) rows.push(row('Avg heart rate', G.hr.value, G.hr.g));
    if (G.rmssd) {
      const vs = B && B.typical && isFinite(A.rmssd) ? Math.round(100 * (A.rmssd / B.typical - 1)) : null;
      rows.push(row('HRV (RMSSD)', G.rmssd.value, G.rmssd.g, vs == null ? '' : (vs >= 0 ? '↑ ' : '↓ ') + Math.abs(vs) + ' % vs your usual'));
    }
  }
  const nE = A.ectopicBeats || 0, nP = (A.pauses || []).length, rh = worst(['ect', 'pause']);
  // extra beats not assessed (noisy): no normal badge, the note even with none found; a borderline or worse pause stays
  const unrel = G.ect && G.ect.unreliable, rg = unrel ? (G.pause && GRADE[G.pause.g].rank >= GRADE.bord.rank ? G.pause.g : 'na') : rh ? rh.g : 'na';
  rows.push(row('Rhythm', nE || nP ? [nE ? nE + ' extra beat' + (nE > 1 ? 's' : '') : '', nP ? nP + ' pause' + (nP > 1 ? 's' : '') : ''].filter(Boolean).join(', ') : unrel ? 'None found' : 'Regular', rg, unrel ? 'unreliable: noisy signal' : ''));
  const sh = worst(['pr', 'qrs', 'qtc', 'j', 't']);
  rows.push(row('ECG shape', sh && GRADE[sh.g].rank >= 2 ? 'Check ' + sh.short : 'As expected', sh ? sh.g : 'na', G.qtc && G.qtc.rate ? 'QTc not assessed (rate)' : ''));
  if (G.quality) rows.push(row('Signal quality', G.quality.value, G.quality.g));
  return `<div class="sum-card g-${GRADE[OV.g].cls}"><div class="sum-head">${esc(OV.head)}</div>${rows.join('')}</div>`;
}

/* ---------- training: working maximum heart rate, recovery, tests, zones ---------- */
const DFA_WHY = {
  short: 'Too little steady signal to analyse. The test needs at least 4 minutes of clean beat intervals; aim for 20–30 minutes in 3-minute steps.',
  artifacts: 'Too many irregular or missed beats (over 5 % in most windows), so α1 could not be measured reliably. Moisten the electrodes, fit the strap snugly and keep the phone close.',
  startLow: 'α1 was already below 0.75 at the start, so the threshold could not be found. Start the test at a truly easy effort (you could chat comfortably) for the first 6 minutes.',
  notHard: 'α1 never dropped below 0.75, so the effort did not reach the aerobic threshold. Keep raising the effort at each step until breathing is clearly hard.',
  flat: 'α1 did not fall steadily as the effort rose, so no threshold could be read from it. Keep the effort rising in even steps and the movement smooth (no stopping, coasting or talking).'
};
const TRAIN_TYPES = { session: 'Training session', intervals: 'Interval training', tempo: 'Tempo session', dfa: 'DFA-α1 threshold test', ramp: 'Max HR ramp test', lthr: 'LTHR 30-min test' };
const REC_TYPES = { active: 'Active recovery (kept moving)', passive: 'Passive recovery (stood, sat or lay still)' };
/* HRR at 1 min: active cool-down after Cole et al. 1999 (<= 12 bpm abnormal); passive recovery produces larger falls, so its limit is higher */
const HRR_LIMITS = { active: { out: 12, bord: 17, fav: 30 }, passive: { out: 18, bord: 22, fav: 40 } };
function ageFormulas(age, sex) {
  const a = age || 35, f = [
    { k: 'Fox', v: 220 - a, eq: '220 − age' }, { k: 'Tanaka', v: 208 - 0.7 * a, eq: '208 − 0.7 × age' },
    { k: 'Nes', v: 211 - 0.64 * a, eq: '211 − 0.64 × age' }];
  if (sex === 'F') f.push({ k: 'Gulati', v: 206 - 0.88 * a, eq: '206 − 0.88 × age (women)' });
  const vs = f.map(x => x.v);
  return { list: f, lo: Math.min(...vs), hi: Math.max(...vs), tanaka: 208 - 0.7 * a };
}
/* Working max HR: highest 20-s rolling mean from any training recording (+2 %), or a ramp-test plateau as measured;
   Tanaka only when no training data exists. */
function maxHrEstimate(hist, cur, age, sex) {
  const AF = ageFormulas(age, sex), all = hist.filter(h => h.id !== cur.id).concat([cur]);
  const tr = all.filter(h => h.ctx === 'training' && isFinite(h.peak20) && h.peak20 > 60 && h.peak20 < 240);
  const obs = tr.length ? tr.reduce((a, b) => b.peak20 > a.peak20 ? b : a) : null;
  const pl = all.filter(h => h.trainType === 'ramp' && h.rampPlateau && isFinite(h.rampMax)).reduce((a, b) => !a || b.rampMax > a.rampMax ? b : a, null);
  const cands = [];
  if (obs) cands.push({ v: obs.peak20 * 1.02, raw: obs.peak20, src: 'observed', from: obs });
  if (pl) cands.push({ v: pl.rampMax, raw: pl.rampMax, src: 'ramp', from: pl });
  const W = cands.length ? cands.reduce((a, b) => b.v > a.v ? b : a) : { v: AF.tanaka, raw: NaN, src: 'tanaka', from: null };
  const rawBest = Math.max(obs ? obs.peak20 : 0, pl ? pl.rampMax : 0);
  const top = tr.slice().sort((a, b) => b.peak20 - a.peak20).slice(0, 5);
  return Object.assign(W, { AF, highMax: rawBest > 1.12 * AF.tanaka, rawBest, top, nTraining: tr.length,
    label: W.src === 'observed' ? 'Observed maximum + 2 %' : W.src === 'ramp' ? 'Measured in a ramp test (plateau reached)' : 'Tanaka age formula (no training data yet)' });
}
function latestLthr(hist, cur) {
  const all = hist.filter(h => h.id !== cur.id).concat([cur]).filter(h => h.trainType === 'lthr' && isFinite(h.lthr) && h.lthrValid);
  return all.length ? all.reduce((a, b) => b.start > a.start ? b : a) : null;
}
function trainingContext(A, meta, hist, age, sex) {
  const ER = A.exercise || null, tt = meta.ctx === 'training' ? (TRAIN_TYPES[meta.trainType] ? meta.trainType : 'session') : null;
  const ramp = tt === 'ramp' ? rampTest(A, ER) : null, lt = tt === 'lthr' ? lthrTest(A, ER) : null;
  const plan = tt === 'intervals' && meta.plan ? planWork(A, ER, meta.plan, meta.recMark, meta.planT0, meta.pauses) : null;
  const iv = tt === 'intervals' && !plan ? intervalWork(A, ER) : null, tempo = tt === 'tempo' ? tempoWork(A, ER) : null;
  const dfa = tt === 'dfa' || tt === 'ramp' ? dfaTest(A, ER) : null;
  const cur = { id: meta.id || ('file-' + meta.start), start: meta.start, ctx: meta.ctx, trainType: tt, peak20: ER ? ER.peak20 : NaN,
    rampMax: ramp ? ramp.max : NaN, rampPlateau: ramp ? ramp.plateau : false, lthr: lt ? lt.lthr : NaN, lthrValid: lt ? lt.valid : false };
  const WM = maxHrEstimate(hist, cur, age, sex), LR = latestLthr(hist, cur);
  return { ER, tt, rec: meta.recovery === 'passive' ? 'passive' : 'active', ramp, lt, iv, plan, tempo, dfa, WM, LR,
    zonesPct: zoneTime(A, WM.v, PCT_ZONES), zonesL: LR ? zoneTime(A, LR.lthr, LTHR_ZONES) : null };
}
const mmss = sec => Math.floor(sec / 60) + ':' + String(Math.round(sec % 60)).padStart(2, '0');
function recoveryChart(A, ER, startMs) {
  if (!ER || ER.end == null) return '';
  const s = rollingHR(A, 10, 2), t0 = Math.max(0, ER.end - 120), t1 = Math.min(A.dur, ER.end + Math.max(150, Math.min(ER.after || 0, 300)));
  const pts = s.filter(p => p.t >= t0 && p.t <= t1); if (pts.length < 5) return '';
  const W = 186, H = 44, lo = Math.floor((Math.min(...pts.map(p => p.v)) - 8) / 10) * 10, hi = Math.ceil((Math.max(...pts.map(p => p.v)) + 6) / 10) * 10;
  const F = frame({ W, H, x0: t0, x1: t1, y0: lo, y1: hi, yTicks: niceTicks(lo, hi, 4), startMs });
  let g = `<rect x="${F.X(ER.end).toFixed(2)}" y="${F.padT}" width="${(F.X(t1) - F.X(ER.end)).toFixed(2)}" height="${F.ih}" fill="var(--p-teal-soft)" opacity=".55"/>`;
  g += `<path d="${pts.map((p, i) => (i ? 'L' : 'M') + F.X(p.t).toFixed(2) + ' ' + F.Y(p.v).toFixed(2)).join('')}" fill="none" stroke="var(--p-accent)" stroke-width="0.55"/>`;
  const mk = (t, v, lab, left) => isFinite(v) && t <= t1 ? `<circle cx="${F.X(t).toFixed(2)}" cy="${F.Y(v).toFixed(2)}" r="0.9" fill="var(--p-ink)"/><text x="${(F.X(t) + (left ? -1.4 : 1.2)).toFixed(2)}" y="${(F.Y(v) + (left ? 3.4 : -1.2)).toFixed(2)}" text-anchor="${left ? 'end' : 'start'}" font-size="2.2" fill="var(--p-ink)">${lab} ${fmt(v)}</text>` : '';
  g += `<line x1="${F.X(ER.end).toFixed(2)}" x2="${F.X(ER.end).toFixed(2)}" y1="${F.padT}" y2="${F.padT + F.ih}" stroke="var(--p-ink)" stroke-width="0.3" stroke-dasharray="1 0.8"/>`;
  g += `<text x="${(F.X(ER.end) + 1).toFixed(2)}" y="${F.padT + F.ih - 1.6}" font-size="2.2" fill="var(--p-teal)" font-weight="600">Recovery ${ER.src === 'marked' ? '(marked)' : '(detected)'}</text>`;
  g += mk(ER.end, ER.stop, 'Stop', true) + mk(ER.end + 60, ER.at60, '+1 min') + mk(ER.end + 120, ER.at120, '+2 min');
  if (isFinite(ER.floor) && ER.floorT > ER.end + 130 && ER.floorT <= t1) g += mk(ER.floorT, ER.floor, 'Floor');
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Heart rate around the end of exercise">${F.g}${g}</svg>`;
}

/* interval plan: heart rate with the work rounds shaded */
function planChart(A, P, startMs) {
  const t0 = Math.max(0, P.t0 - 60), t1 = Math.min(A.dur, P.end + 120), s = rollingHR(A, 5, 2).filter(p => p.t >= t0 && p.t <= t1);
  if (s.length < 5) return '';
  const W = 186, H = 46, lo = Math.floor((Math.min(...s.map(p => p.v)) - 6) / 10) * 10, hi = Math.ceil((Math.max(...s.map(p => p.v)) + 6) / 10) * 10;
  const F = frame({ W, H, x0: t0, x1: t1, y0: lo, y1: hi, yTicks: niceTicks(lo, hi, 4), startMs });
  let g = '';
  for (const r of P.rounds) { const a = Math.max(t0, r.t0), b = Math.min(t1, r.t1); if (b > a) g += `<rect x="${F.X(a).toFixed(2)}" y="${F.padT}" width="${(F.X(b) - F.X(a)).toFixed(2)}" height="${F.ih}" fill="var(--p-accent-soft)" opacity=".8"/>`; }
  g += `<path d="${s.map((p, i) => (i ? 'L' : 'M') + F.X(p.t).toFixed(2) + ' ' + F.Y(p.v).toFixed(2)).join('')}" fill="none" stroke="var(--p-accent)" stroke-width="0.55"/>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Heart rate during the interval rounds">${F.g}${g}</svg>`;
}
/* orthostatic test: 5-s heart rate with the lying and standing windows shaded and the moment of standing marked */
function orthoChart(A, o, startMs) {
  const t0 = Math.max(0, o.st - 150), t1 = Math.min(A.dur, o.st + o.standSec), s = rollingHR(A, 5, 2).filter(p => p.t >= t0 && p.t <= t1);
  if (s.length < 5) return '';
  const W = 186, H = 50, lo = Math.floor((Math.min(...s.map(p => p.v)) - 6) / 10) * 10, hi = Math.ceil((Math.max(...s.map(p => p.v)) + 6) / 10) * 10;
  const F = frame({ W, H, x0: t0, x1: t1, y0: lo, y1: hi, yTicks: niceTicks(lo, hi, 4), startMs });
  let g = '';
  for (const [a, b] of [[Math.max(t0, o.lie0), o.lie1], [Math.max(o.st + 60, o.st + o.standSec - 60), o.st + o.standSec]]) if (b > a) g += `<rect x="${F.X(a).toFixed(2)}" y="${F.padT}" width="${(F.X(b) - F.X(a)).toFixed(2)}" height="${F.ih}" fill="var(--p-teal-soft)" opacity=".7"/>`;
  g += `<line x1="${F.X(o.st).toFixed(2)}" x2="${F.X(o.st).toFixed(2)}" y1="${F.padT}" y2="${F.padT + F.ih}" stroke="var(--p-ink)" stroke-width="0.35" stroke-dasharray="1 0.7"/><text x="${(F.X(o.st) + 1).toFixed(2)}" y="${F.padT + 3}" font-size="2.4" fill="var(--p-ink)">Stand</text>`;
  g += `<path d="${s.map((p, i) => (i ? 'L' : 'M') + F.X(p.t).toFixed(2) + ' ' + F.Y(p.v).toFixed(2)).join('')}" fill="none" stroke="var(--p-accent)" stroke-width="0.55"/>`;
  if (isFinite(o.peakT)) g += `<circle cx="${F.X(o.peakT).toFixed(2)}" cy="${F.Y(o.peakHR).toFixed(2)}" r="1" fill="var(--p-ink)"/><text x="${(F.X(o.peakT) + 1.6).toFixed(2)}" y="${(F.Y(o.peakHR) + 0.8).toFixed(2)}" font-size="2.4" fill="var(--p-ink)" stroke="var(--p-bg)" stroke-width="0.8" paint-order="stroke">Peak ${fmt(o.peakHR)}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Heart rate before and after standing up">${F.g}${g}</svg>`;
}
/* DFA alpha1 against heart rate: each 2-minute window as a dot, the fitted line, and the 0.75 / 0.5 thresholds */
function dfaChart(r) {
  const ok = r.pts.filter(p => p.ok); if (ok.length < 5) return '';
  const W = 92, H = 64, hrs = ok.map(p => p.hr), x0 = Math.floor((Math.min(...hrs) - 3) / 10) * 10, x1 = Math.ceil((Math.max(...hrs) + 3) / 10) * 10;
  const y1 = Math.max(1.5, Math.ceil(Math.max(...ok.map(p => p.a1)) * 4) / 4), F = frame({ W, H, padB: 8, x0, x1, y0: 0, y1, yTicks: niceTicks(0, y1, 5), yFmt: v => v.toFixed(2), xLabel: false });
  let g = '';
  for (const v of niceTicks(x0, x1, 5)) g += `<text x="${F.X(v).toFixed(2)}" y="${H - 8 + 3.2}" text-anchor="middle" font-size="2.3" fill="var(--p-muted)" font-family="var(--f-mono)">${v}</text>`;
  g += `<text x="${(F.X((x0 + x1) / 2)).toFixed(2)}" y="${H - 0.8}" text-anchor="middle" font-size="2.3" fill="var(--p-muted)">heart rate (bpm)</text>`;
  for (const [v, lab] of [[0.75, 'aerobic 0.75'], [0.5, 'anaerobic 0.5']]) g += `<line x1="${F.X(x0)}" x2="${F.X(x1)}" y1="${F.Y(v).toFixed(2)}" y2="${F.Y(v).toFixed(2)}" stroke="var(--p-teal)" stroke-width="0.35" stroke-dasharray="1.2 0.8"/><text x="${(F.X(x1) - 0.6).toFixed(2)}" y="${(F.Y(v) - 0.8).toFixed(2)}" text-anchor="end" font-size="2.1" fill="var(--p-teal)">${lab}</text>`;
  for (const p of ok) g += `<circle cx="${F.X(p.hr).toFixed(2)}" cy="${F.Y(Math.min(y1, p.a1)).toFixed(2)}" r="0.55" fill="var(--p-accent)" opacity=".55"/>`;
  if (r.fit && r.fit.b < 0) { const a = r.fit.a, b = r.fit.b, h0 = Math.max(x0, r.fit.hrLo), h1 = Math.min(x1, r.fit.hrHi); g += `<line x1="${F.X(h0).toFixed(2)}" y1="${F.Y(a + b * h0).toFixed(2)}" x2="${F.X(h1).toFixed(2)}" y2="${F.Y(a + b * h1).toFixed(2)}" stroke="var(--p-ink)" stroke-width="0.45"/>`; }
  for (const [v, y, lab] of [[r.vt1, 0.75, 'HRVT1'], [r.vt2, 0.5, r.steep ? 'HRVT2 ≈' : 'HRVT2']]) if (isFinite(v)) g += `<line x1="${F.X(v).toFixed(2)}" x2="${F.X(v).toFixed(2)}" y1="${F.Y(y).toFixed(2)}" y2="${F.padT + F.ih}" stroke="var(--p-ink)" stroke-width="0.3" stroke-dasharray="0.8 0.6"/><circle cx="${F.X(v).toFixed(2)}" cy="${F.Y(y).toFixed(2)}" r="1" fill="var(--p-ink)"/><text x="${(F.X(v) + 1.4).toFixed(2)}" y="${(F.Y(y) + 3.6).toFixed(2)}" font-size="2.3" font-weight="600" fill="var(--p-ink)" stroke="var(--p-bg)" stroke-width="0.9" paint-order="stroke" stroke-linejoin="round">${lab} ${fmt(v)}</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="DFA alpha1 against heart rate">${F.g}${g}</svg>`;
}

/* ---------- page assembly ---------- */
function ctxView(A, ctx) {
  const V = ctx === 'meditation' ? Object.assign({}, A, { breath: A.breathSlow, breathShare: A.breathShareSlow }) : Object.assign({}, A);
  // QTc steady stretches: in training the heart rate must settle within the recording; at rest the start counts as settled
  if (A.qtcWin && !('qtcSteady' in A)) V.qtcSteady = ctx === 'training' ? A.qtcWin.strict : A.qtcWin.rest;
  return V;
}
/* why a recovery value at +60 or +120 s is missing: the recording ended first, or the strap signal was missing then */
function recMissing(E, sec) { return E.after < sec ? 'recording too short' : 'strap signal missing at that point'; }
/* why a ramp test is not valid (rampTest: three completed steps with a measured heart rate and no signal loss, and a
   20-s peak). `plain` = the plain-language card, otherwise the short line on the test panel */
/* interval plans: the heart rate of the rounds actually measured (not always round 1 and the last), in neutral words;
   why no round was done; and the table rows, thinned for long plans but always keeping a round stopped part-way */
function planHR(P, f) {
  if (P.measured >= 2) return `average heart rate went from ${f(P.first)} bpm in round ${P.firstN} to ${f(P.last)} bpm in round ${P.lastN}`;
  if (P.measured === 1) return `average heart rate was ${f(P.first)} bpm in round ${P.firstN}`;
  return 'heart rate could not be measured in the rounds';
}
function planNotStarted(P) {
  return P.byMark ? 'Start recovery came before round 1 began (during the 3-2-1), so no rounds were done and none are shown.'
    : 'The recording ended before round 1 began (during the 3-2-1), so no rounds were done and none are shown.';
}
function planRows(rounds) {
  const t = thin(rounds, 16), stopped = rounds.filter(x => x.partial && !t.includes(x));
  return stopped.length ? [...t.slice(0, 16 - stopped.length), ...stopped] : t;
}
function rampInvalid(r, plain) {
  // causes counted over completed steps only: an unfinished last step with lost contact doesn't make the test invalid
  const done = (r.steps || []).filter(x => x.done), lost = done.filter(x => x.flag).length, gone = done.filter(x => !x.flag && !isFinite(x.hr)).length;
  const why = r.completed < 3 ? 'few' : !isFinite(r.max) ? 'peak' : lost && gone ? 'mixed' : lost ? 'lost' : 'data';
  return plain ? {
    few: 'Fewer than three 3-minute steps were completed, so the test is not valid. Start easier and increase the load every 3 minutes until you cannot continue.',
    lost: 'The strap lost contact during too many steps: fewer than three completed steps had a clean heart rate, so the test is not valid. Moisten the electrodes, keep the strap snug, and repeat the test.',
    data: 'Heart-rate data was missing in too many steps: fewer than three completed steps had a measurable heart rate, so the test is not valid. Keep the strap in good contact and repeat the test.',
    mixed: 'The strap lost contact in some steps and heart-rate data was missing in others: fewer than three completed steps had a clean, measurable heart rate, so the test is not valid. Moisten the electrodes, keep the strap snug, and repeat the test.',
    peak: 'No 20-second peak heart rate could be measured, so the test is not valid. Keep the strap in good contact and repeat the test.' }[why]
    : 'Test not valid: ' + {
    few: 'fewer than three steps were completed.',
    lost: 'fewer than three completed steps were free of signal loss.',
    data: 'fewer than three completed steps had a measurable heart rate.',
    mixed: 'fewer than three completed steps had a clean, measurable heart rate (signal loss in some, missing data in others).',
    peak: 'no 20-second peak heart rate could be measured.' }[why];
}
const EV_LOG_MAX = 200;   // event-log rows; longer logs are thinned evenly
function renderReport(A, meta0, st, hist = []) {
  _uid = 0;
  const okKey = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k) ? k : '';
  const meta = Object.assign({}, meta0, { ctx: okKey(CTX, meta0.ctx), pos: CTX[meta0.ctx] && CTX[meta0.ctx].fixedPos && Object.hasOwn(CTX, meta0.ctx) ? CTX[meta0.ctx].fixedPos : okKey(POS, meta0.pos), battery: isFinite(+meta0.battery) && meta0.battery !== null && meta0.battery !== '' ? Math.round(+meta0.battery) : null });
  st = Object.assign({}, st, { sex: st.sex === 'M' || st.sex === 'F' ? st.sex : '' });
  hist = hist.filter(h => h && typeof h === 'object');
  A = ctxView(A, meta.ctx);
  const startMs = meta.start || Date.now(), age = ageAt(st.dob, startMs), sex = st.sex || '';
  const R = refsFor(age, sex, meta.ctx, meta.pos);
  const X = trainingContext(A, meta, hist, R.age, sex);
  if (meta.ctx === 'ortho') X.ortho = orthoTest(A, meta.standMark);
  const O = X.ortho && X.ortho.valid ? X.ortho : null;
  A = Object.assign({}, A, { zones: X.zonesPct, hrMax: Math.round(X.WM.v) });
  const G = gradeAll(A, meta, R, X), OV = overallVerdict(G), gc = k => G[k] ? gchip(G[k].g) : '';
  // QTc: the value graded is the value shown next to the range (Bazett on the steady stretches); without a grade the
  // whole-recording values are shown and the range is left out, so nobody compares them with it
  const QS = A.qtcSteady, qGraded = !!(QS && isFinite(QS.qtc)), qRate = !!(G.qtc && G.qtc.rate);
  const qB = qGraded ? QS.qtc : A.qtc, qF = qGraded ? QS.qtcF : A.qtcF;
  const qtcTile = unit => qRate ? kpi('QTc', fmt(A.qtc), 'ms', chip('info', 'Not assessed (rate)'), `Bazett · not graded at ${fmt(A.meanHR)} bpm`)
    : !qGraded ? kpi('QTc', fmt(qB), 'ms', gc('qtc'), 'Bazett · not graded')
    : kpi('QTc', fmt(qB), 'ms', gc('qtc'), 'Bazett · ref ' + R.qtc[0] + '–' + R.qtc[1] + unit);
  const gcol = g => g === 'out' ? 'var(--p-red)' : g === 'bord' ? 'var(--p-warn)' : g === 'na' ? 'var(--p-faint)' : 'var(--p-ok)';
  const clock = sec => new Date(startMs + sec * 1000).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  meta._clock = s => clock(s).slice(0, 5);
  const date = new Date(startMs).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const name = st.name ? esc(st.name) : '';
  const pausedSec = (meta.pauses || []).reduce((a, p) => a + Math.max(0, (p.t1 || 0) - p.t0), 0);
  const lostSec = (meta.gap || 0) / FS, recSec = A.dur - A.gapSec;
  const ctxL = meta.ctx ? CTX[meta.ctx].label : null, posL = meta.ctx === 'ortho' ? 'Lying, then standing' : meta.pos ? POS[meta.pos].label : null;
  const headR = `${name ? name + ' · ' : ''}${new Date(startMs).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · ${clock(0).slice(0, 5)}${ctxL ? ' · ' + esc(CTX[meta.ctx].short) : ''}`;
  const cur = { id: meta.id || ('file-' + startMs), start: startMs, ctx: meta.ctx, pos: meta.pos, hr: A.meanHR, rmssd: A.rmssd, ln: A.lnRmssd, br: A.breath ? A.breath.median : null, brShare: A.breathShare, peak: X.ER ? X.ER.peak20 : null, hrr60: X.ER && X.ER.end != null ? X.ER.hrr60 : null, trainType: X.tt, recovery: X.tt ? X.rec : '',
    oLie: O ? O.lieHR : null, oRise: O ? O.sustained : null, oRmssd: O ? O.rmssdLie : null };
  const B = computeBaseline(hist, cur), C = commentary(A, meta, R, B, X);
  try { LAST_SUM = summaryCard(A, meta, G, OV, B, X, O); } catch (e) { LAST_SUM = ''; }
  const pages = [], page = inner => pages.push(inner);
  const isTraining = meta.ctx === 'training', isMed = meta.ctx === 'meditation';
  const srcTxt = A.hrvSource === 'h10' ? 'strap beat intervals (1 ms)' : 'ECG R-peaks (sub-sample timing)';

  // measurements
  const hrvRef = R.hrv, nEv = A.events.length, evPct = 100 * A.ectopicBeats / A.beats;
  const longP = A.pauses.reduce((a, p) => p.ms > a.ms ? p : a, { ms: 0 });
  const M = [
    { gk: 'hr', label: 'Mean heart rate', key: 'meanHR', v: A.meanHR, d: 0, u: 'bpm', lo: R.hr && R.hr[0], hi: R.hr && R.hr[1] },
    { gk: 'rmssd', label: 'RMSSD', key: 'HRV', v: A.rmssd, d: 1, u: 'ms', lo: R.hrvJudge ? hrvRef[0] : null, hi: R.hrvJudge ? hrvRef[1] : null, refNote: R.hrvJudge ? R.hrvNote : (hrvRef ? 'not judged during practice' : 'not applicable during activity') },
    { label: 'SDNN', key: 'SDNN', v: A.sdnn, d: 1, u: 'ms', lo: G.sdnn.g !== 'na' ? Math.round(R.norms.sdnn.p15) : null, hi: G.sdnn.g !== 'na' ? Math.round(R.norms.sdnn.p75) : null, gk: 'sdnn' },
    { label: 'pNN50', key: 'pNN50', v: A.pnn50, d: 1, u: '%', lo: 0, hi: 55 },
    { label: 'pNN200', key: 'pNN200', v: A.pnn200, d: 1, u: '%', lo: 0, hi: 15 },
    { label: 'LF power', key: '0.04–0.15 Hz', v: A.fd ? A.fd.lf : NaN, d: 0, u: 'ms²' },
    { label: 'HF power', key: '0.15–0.40 Hz', v: A.fd ? A.fd.hf : NaN, d: 0, u: 'ms²' },
    { label: 'LF/HF ratio', key: 'LF/HF', v: A.lfhf, d: 2, u: '', refNote: A.breath && A.breath.median < 9 ? 'not interpretable: slow breathing' : '' },
    { label: 'HF share', key: 'meanHF', v: A.hfPct, d: 0, u: '%', lo: 0, hi: 90, max: 100 },
    { gk: 'br', label: 'Breathing rate', key: A.breathSource === 'acc' ? 'chest movement' : A.breathSource === 'none' ? 'not measured while moving' : 'ECG-derived', v: A.breath ? A.breath.median : NaN, d: 1, u: '/min', lo: isTraining ? null : 8, hi: isTraining ? null : 20, refNote: isMed ? 'slow breathing expected' : '' },
    { gk: 'coupling', label: 'Breathing-linked HRV', key: 'coupling', v: A.breathShare, d: 0, u: '%' },
    { gk: 'qrs', label: 'QRS duration', key: 'meanQRS', v: A.qrs, d: 0, u: 'ms', lo: 50, hi: 100 },
    { gk: 'qtc', label: 'QTc (Bazett)', key: qGraded ? 'steady stretches' : 'meanQTc', v: qB, d: 0, u: 'ms', lo: qGraded ? R.qtc[0] : null, hi: qGraded ? R.qtc[1] : null,
      refNote: qGraded ? (sex ? (sex === 'M' ? 'male' : 'female') : 'sex not set') : qRate ? 'n/a at this rate' : '', naTxt: qRate ? 'Not assessed (rate)' : '' },
    { label: 'QTc (Fridericia)', key: 'QTcF', v: qF, d: 0, u: 'ms', refNote: qGraded ? 'secondary · not graded' : qRate ? 'n/a at this rate' : '' },
    { gk: 't', label: 'Upright T waves', key: 'meanTPositive', v: A.tPosPct, d: 0, u: '%', lo: 90, hi: 100, max: 100 },
    { gk: 'j', label: 'J-point level', key: 'meanJPoint', v: A.jAmp, d: 0, u: 'µV', lo: -100, hi: 200, floor0: false },
    { label: 'Systolic amplitude', key: 'meanSystole', v: A.sysAmp, d: 0, u: 'µV', lo: 60, hi: 2600 },
    { label: 'R-wave amplitude', key: 'R amp', v: A.rAmp, d: 0, u: 'µV' },
    // ungraded (noisy recording): no range shown beside it
    G.ect && G.ect.unreliable ? { gk: 'ect', label: 'Ectopic beats (unreliable: noisy signal)', key: 'ectopic %', v: evPct, d: 2, u: '%' } : { gk: 'ect', label: 'Ectopic beats', key: 'ectopic %', v: evPct, d: 2, u: '%', lo: 0, hi: 1 },
    { gk: 'quality', label: 'Unusable signal (noise or lost)', key: 'noise %', v: G.quality ? G.quality.unusable : A.noisePct, d: 2, u: '%', lo: 0, hi: 5 }
  ];
  for (const m of M) { m.st = status(m.v, m.lo, m.hi); m.g = m.gk && G[m.gk] ? G[m.gk].g : 'na'; m.col = gcol(m.g); }
  const outs = M.filter(m => m.g === 'out' && m.key !== 'ectopic %');

  // summary
  const durTxt = recSec < 600 ? Math.floor(recSec / 60) + ' min ' + String(Math.round(recSec % 60)).padStart(2, '0') + ' s' : durShort(recSec);
  let summ = G.noisyRec ? `<b>${G.quality.g === 'out' ? 'Poor signal' : 'Partly noisy signal'}</b> (${G.quality.value}): the extra-beat count and maximum heart rate are unreliable. ` : '';
  summ += `${ctxL ? `${esc(ctxL)}${posL ? ', ' + esc(posL.toLowerCase()) : ''}` : 'Recording'}, <b>${durTxt}</b> of ECG${pausedSec > 1 ? ` (paused ${durShort(pausedSec)})` : ''}${lostSec > 1 ? `; signal unavailable for ${durShort(lostSec)}` : ''}. `;
  summ += `Mean heart rate <b>${fmt(A.meanHR)} bpm</b> (${fmt(A.minHR.v)}–${fmt(A.maxHR.v)} bpm) across ${fmt(A.beats)} beats. `;
  summ += O ? `Orthostatic test: lying <b>${fmt(O.lieHR)} bpm</b>, peak ${fmt(O.peakHR)} bpm on standing, then <b>${fmt(O.standHR)} bpm</b> standing (+${fmt(O.sustained)} bpm). ` : isTraining && X.ER ? `${esc(TRAIN_TYPES[X.tt])}. Peak <b>${fmt(X.ER.peak20)} bpm</b> (20-s mean; ${fmt(100 * X.ER.peak20 / X.WM.v)} % of working maximum ${fmt(X.WM.v)} bpm). ${X.ER.end != null && isFinite(X.ER.hrr60) ? `Recovery ${fmt(X.ER.hrr60)} bpm in the first minute (${X.rec}). ` : X.ER.cut ? `Recovery cut short (recording stopped ${fmt(X.ER.after)} s after ${X.ER.src === 'marked' ? 'Start recovery' : 'finishing'}). ` : 'Recovery not measured. '}` : `RMSSD <b>${fmt(A.rmssd, 1)} ms</b>, SDNN ${fmt(A.sdnn, 1)} ms${A.breath ? `, breathing ${fmt(A.breath.median, 1)}/min` : ''}. `;
  summ += nEv ? `<b>${nEv} ectopic ${nEv === 1 ? 'event' : 'events'}</b> (${fmt(evPct, 2)} % of beats). ` : 'No ectopic beats detected. ';
  summ += A.pauses.length ? `<b>${A.pauses.length} ${A.pauses.length === 1 ? 'pause' : 'pauses'} over 2 s</b>, longest ${(longP.ms / 1000).toFixed(2)} s at ${clock(longP.time)}. ` : 'No pauses over 2 s. ';
  summ += outs.length ? `Outside the normal range: ${outs.map(m => m.label).join(', ')}.` : 'All other graded values are within or better than the normal range.';

  const head = `<header class="pg-head"><span class="b"><svg viewBox="0 0 32 32"><rect x="1" y="1" width="30" height="30" rx="8" fill="var(--p-accent)"/><path d="M5 17h6l2-5 3 11 3-15 2 9h6" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>ECG Recording Report</span><span>${headR}${meta.sample ? ' · <span class="sample-tag">Sample data</span>' : ''}</span></header>`;
  const kpi = (l, v, u, ch, sub) => `<div class="kpi"><div class="l">${l}</div><div class="v">${v}<small>${u}</small></div>${ch}<div class="s">${sub}</div></div>`;
  const bChip = (v, key) => B.state === 'ready' && key === 'rmssd' && B.lo ? chip(v < B.lo ? 'low' : v > B.hi ? 'high' : 'in', v < B.lo ? 'Below your baseline' : v > B.hi ? 'Above your baseline' : 'Within your baseline') : '';
  const rhythmTile = kpi('Ectopy &amp; pauses', fmt(nEv), nEv === 1 ? 'event' : 'events', G.ect.unreliable ? gchip(GRADE[G.pause.g].rank >= GRADE.bord.rank ? G.pause.g : 'na') : gchip(GRADE[G.pause.g].rank >= GRADE[G.ect.g].rank ? G.pause.g : G.ect.g), (G.ect.unreliable ? 'unreliable: noisy signal · ' : '') + (A.pauses.length ? A.pauses.length + ' pause' + (A.pauses.length > 1 ? 's' : '') + ' > 2 s · ' : '') + fmt(evPct, 2) + ' % of beats');
  let tiles;
  if (isTraining) {
    const E = X.ER || {}, W = X.WM, hi80 = A.zones.slice(3).reduce((a, z) => a + z.sec, 0);
    const recTile = kpi('Recovery · 1 min', E.end != null && isFinite(E.hrr60) ? fmt(E.hrr60) : '—', E.end != null && isFinite(E.hrr60) ? 'bpm' : '', E.end != null && isFinite(E.hrr60) ? gc('hrr') : chip('info', E.cut ? 'Cut short' : 'Not measured'),
      E.end != null && isFinite(E.hrr60) ? `${X.rec} · from ${fmt(E.stop)} bpm at stop` : E.end == null ? 'ended while exercising' : E.cut ? `stopped ${fmt(E.after)} s after the mark` : 'record 2 min after stopping');
    const maxTile = kpi('Working max HR', fmt(W.v), 'bpm', W.highMax ? chip('info', 'High-max individual') : chip('info', W.src === 'tanaka' ? 'Age estimate' : W.src === 'ramp' ? 'Ramp test' : 'Your data + 2 %'), `age formulas ${fmt(W.AF.lo)}–${fmt(W.AF.hi)}`);
    const peakTile = kpi('Peak heart rate', fmt(E.peak20), 'bpm', chip('info', fmt(100 * E.peak20 / W.v) + ' % of max'), '20-s mean at ' + clock(E.peak20T || 0));
    const first = X.tt === 'ramp' && X.ramp ? kpi('Measured max HR', X.ramp.valid ? fmt(X.ramp.max) : '—', X.ramp.valid ? 'bpm' : '', X.ramp.valid ? chip(X.ramp.plateau ? 'in' : 'info', X.ramp.plateau ? 'Plateau: true max' : 'No plateau: a floor') : chip('info', 'Test incomplete'), `${X.ramp.completed} steps of 3 min`)
      : X.tt === 'dfa' && X.dfa ? kpi('Aerobic threshold', X.dfa.valid ? fmt(X.dfa.vt1) : '—', X.dfa.valid ? 'bpm' : '', X.dfa.valid ? chip('info', 'DFA α1 = 0.75') : chip('info', 'Not determined'), isFinite(X.dfa.vt2) ? `anaerobic (α1 0.5) ${X.dfa.steep ? '≈ ' : ''}${fmt(X.dfa.vt2)} bpm${X.dfa.steep ? ', approximate' : ''}` : 'HRVT1 from beat-to-beat variation')
      : X.tt === 'lthr' && X.lt ? kpi('Threshold HR (LTHR)', X.lt.valid ? fmt(X.lt.lthr) : '—', X.lt.valid ? 'bpm' : '', X.lt.valid ? chip('info', X.lt.noPlateau ? 'Effort did not level off' : 'Last 20 min of 30') : chip('info', 'Test too short'), `effort ${fmt(X.lt.effortMin)} min`)
      : kpi('Time ≥ 80 % max', durShort(hi80).split(' ')[0], durShort(hi80).split(' ').slice(1).join(' '), chip('info', 'Anaerobic + maximum'), '≥ ' + A.zones[3].bpmLo + ' bpm');
    tiles = [first, peakTile, recTile, maxTile, qtcTile(''), rhythmTile];
  } else if (meta.ctx === 'ortho') {
    const usual = (k, d = 0) => B[k] ? 'usual ' + fmt(B[k].m, d) : '';
    tiles = O ? [
      kpi('Lying heart rate', fmt(O.lieHR), 'bpm', chip('info', '2 min before the beep'), usual('oLie') || 'before standing'),
      kpi('Peak on standing', fmt(O.peakHR), 'bpm', chip('info', fmt(O.peakT - O.st) + ' s after standing'), '+' + fmt(O.rise) + ' bpm from lying'),
      kpi('Rise when standing', '+' + fmt(O.sustained), 'bpm', gc('ortho'), (usual('oRise') ? usual('oRise') + ' · ' : '') + 'settled at ' + fmt(O.standHR) + ' bpm'),
      kpi('RMSSD lying', fmt(O.rmssdLie, 1), 'ms', chip('info', 'standing ' + fmt(O.rmssdStand, 1) + ' ms'), usual('oRmssd') || 'beat-to-beat variation'),
      kpi('30:15 ratio', isFinite(O.r3015) ? O.r3015.toFixed(2) : '—', '', chip('info', 'Heart-rate reflex'), 'beat 30 / beat 15 after standing'),
      rhythmTile]
      : [kpi('Orthostatic test', '—', '', chip('info', 'Test incomplete'), 'see the results page'), kpi('Mean heart rate', fmt(A.meanHR), 'bpm', chip('info', 'Whole recording'), 'range ' + fmt(A.minHR.v) + '–' + fmt(A.maxHR.v)), rhythmTile];
  } else if (isMed) {
    tiles = [
      kpi('Breathing rate', A.breath ? fmt(A.breath.median, 1) : '—', '/min', gc('br'), A.breath ? 'range ' + fmt(A.breath.lo, 1) + '–' + fmt(A.breath.hi, 1) : 'not estimated'),
      kpi('Breathing-linked HRV', fmt(A.breathShare), '%', gc('coupling'), 'power at breathing frequency'),
      kpi('RMSSD', fmt(A.rmssd, 1), 'ms', bChip(A.rmssd, 'rmssd') || chip('info', 'Not judged in practice'), srcTxt),
      kpi('Mean heart rate', fmt(A.meanHR), 'bpm', gc('hr'), 'range ' + fmt(A.minHR.v) + '–' + fmt(A.maxHR.v)),
      qtcTile(''),
      rhythmTile];
  } else {
    tiles = [
      kpi('Mean heart rate', fmt(A.meanHR), 'bpm', gc('hr'), 'range ' + fmt(A.minHR.v) + '–' + fmt(A.maxHR.v) + ' bpm'),
      kpi('RMSSD', fmt(A.rmssd, 1), 'ms', gc('rmssd') + ' ' + bChip(A.rmssd, 'rmssd'), hrvRef ? 'population ' + hrvRef[0] + '–' + hrvRef[1] + ' ms' : srcTxt),
      kpi('SDNN', fmt(A.sdnn, 1), 'ms', gc('sdnn'), 'ln RMSSD ' + fmt(A.lnRmssd, 2)),
      kpi('Breathing rate', A.breath ? fmt(A.breath.median, 1) : '—', '/min', A.breath ? gc('br') : chip('info', 'Not estimated'), A.breathSource === 'acc' ? 'measured from chest movement' : A.breathSource === 'none' ? 'chest moving too much' : 'ECG-derived estimate'),
      qtcTile(' ms'),
      rhythmTile];
  }
  const baseCharts = B.pts && B.pts.length >= 2 ? (isTraining ? `<div class="cols2"><div class="fig"><div class="cap">Peak heart rate, recent ${esc(CTX.training.short.toLowerCase())} sessions</div>${trendChart(B, 'peak', 'bpm')}</div><div class="fig"><div class="cap">1-minute recovery (bpm)</div>${trendChart(B, 'hrr60', 'bpm')}</div></div>`
    : meta.ctx === 'ortho' ? `<div class="cols2"><div class="fig"><div class="cap">Lying heart rate (bpm), recent tests</div>${trendChart(B, 'oLie', 'bpm')}</div><div class="fig"><div class="cap">Rise when standing (bpm)</div>${trendChart(B, 'oRise', 'bpm')}</div></div>`
    : isMed ? `<div class="cols2"><div class="fig"><div class="cap">Breathing rate (/min)</div>${trendChart(B, 'br', '/min', 1)}</div><div class="fig"><div class="cap">Breathing-linked HRV (%)</div>${trendChart(B, 'brShare', '%')}</div></div>`
    : `<div class="cols2"><div class="fig"><div class="cap">RMSSD (ms) · green band = your usual range</div>${trendChart(B, 'rmssd', 'ms')}</div><div class="fig"><div class="cap">Mean heart rate (bpm) · green band = usual ±1 SD</div>${trendChart(B, 'hr', 'bpm')}</div></div>`) : '';
  const tags = `<div class="ctxline">${ctxL ? `<span class="tag ac">${esc(ctxL)}</span>` : '<span class="tag">Context not set</span>'}${posL ? `<span class="tag">${esc(posL)}</span>` : '<span class="tag">Position not set</span>'}${age ? `<span class="tag">Age ${age}</span>` : ''}${sex ? `<span class="tag">${sex === 'M' ? 'Male' : 'Female'}</span>` : ''}</div>`;

  /* ---- page 1 ---- */
  page(`
    <div class="ttl"><div><h1>${meta.sample ? 'Sample ECG report' : 'Single-lead ECG report'}</h1>
      <div class="when">${date} · <span class="mono">${clock(0)} – ${clock(A.dur)}</span></div>${tags}${meta.notes ? `<div class="notes-p"><b>Notes</b>${esc(String(meta.notes).slice(0, 200))}</div>` : ''}</div>
      <div class="who">${name ? `<b>${name}</b>` : ''}<span>${esc(meta.device || 'Polar H10')}${meta.fw ? ' · fw ' + esc(meta.fw) : ''}${meta.battery != null ? ' · battery ' + meta.battery + '%' : ''}</span><span>HRV source: ${srcTxt}</span></div></div>
    ${meta.sample ? '<div class="summary" style="background:var(--p-warn-soft)"><b>Sample report.</b> Generated from a synthetic ECG and synthetic history to illustrate the layout. It is not a recording of any person.</div>' : ''}
    ${meta.ctx === 'spot' ? '<div class="summary spot-box"><b>Spot check.</b> If you have chest pain or pressure, fainting, severe shortness of breath, or a racing or very irregular heartbeat with dizziness, call emergency services now; do not wait for this report. Otherwise, this report shows your heart rhythm during these minutes only. It cannot diagnose or rule out any condition.</div>' : ''}
    <div class="summary">${summ}</div>
    <div class="kpis k6">${tiles.join('')}</div>
    <div class="base"><div class="verdict"><h3>Personal baseline${B.state === 'ready' ? (isTraining ? ` · ${esc(TRAIN_TYPES[X.tt])} · ${esc(X.rec)} recovery` : ` · ${esc(meta.ctx === 'spot' ? CTX.rest.short : CTX[meta.ctx].short)}${meta.pos && POS[meta.pos] && meta.ctx !== 'ortho' ? ' · ' + esc(POS[meta.pos].short) : ''}`) : ''}</h3>${C.verdict ? chip(C.verdict[0] === 'out' ? 'low' : C.verdict[0], C.verdict[1]) : ''}</div>
      ${C.paras.map(p => `<p>${p}</p>`).join('')}${baseCharts}</div>`);

  /* ---- plain-language page(s) ---- */
  const order = ['ortho', 'hr', 'rmssd', 'sdnn', 'br', 'coupling', 'dfa', 'ramp', 'lthr', 'intervals', 'tempo', 'peak', 'maxhr', 'hrr', 'ect', 'pause', 'qtc', 'qrs', 't', 'j', 'quality'].filter(k => G[k]);
  const card = k => { const x = G[k]; return `<div class="pl-card g-${x.g}"><div class="pl-top"><b>${x.title}</b><span class="pl-val">${x.value}</span></div>${gchip(x.g)}<p class="pl-what">${x.what}</p><p>${x.text}</p></div>`; };
  const legend = `<div class="pl-legend">${['fav', 'norm', 'bord', 'out', 'na'].map(g => gchip(g)).join('')}</div>`;
  const help = `<div class="pl-help"><b>When to seek medical help.</b> Whatever this report shows, seek urgent care for chest pain or pressure, fainting, severe shortness of breath, or a racing or very irregular heartbeat with dizziness. This report is for general wellness and education only: it cannot diagnose or rule out any condition. For any health concern, see a doctor rather than relying on this report. The pages that follow give the detailed measurements.</div>`;
  const per = 8;
  for (let i = 0; i < order.length; i += per) {
    const first = i === 0, last = i + per >= order.length;
    page(`<div class="sec-h"><h2>What this means for you${first ? '' : ' (continued)'}</h2><span>Plain-language guide to each result</span></div>
      ${first ? `<div class="pl-verdict g-${OV.g}"><div class="pl-vh">${gchip(OV.g)}<b>${esc(OV.head)}</b></div><p>${OV.text}</p></div>
      <p class="note-p">Each result is compared with typical values for ${R.ageKnown ? 'your age (' + R.age + ')' : 'adults (age not set)'}${sex ? ' and sex' : ''}${posL ? ', ' + esc(posL.toLowerCase()) : ''}. Grades: ${legend}</p>` : ''}
      <div class="pl-grid">${order.slice(i, i + per).map(card).join('')}</div>${last ? help : ''}`);
  }

  /* ---- training pages ---- */
  if (isTraining) {
    const W = X.WM, E = X.ER || {}, Lm = HRR_LIMITS[X.rec], kvT = (l, v, sub, warn) => `<div class="kv"><span>${l}${sub ? `<small>${sub}</small>` : ''}</span><b class="${warn ? 'warn' : ''}">${v}</b></div>`;
    const dShort = ms => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
    const topRows = W.top.map(h => `<tr><td class="m">${dShort(h.start)}</td><td>${esc(TRAIN_TYPES[h.trainType] || 'Training session')}${h.id === (meta.id || '') ? ' · this recording' : ''}</td><td class="m">${fmt(h.peak20)} bpm</td></tr>`).join('');
    page(`<div class="sec-h"><h2>Maximum heart rate and recovery</h2><span>${esc(TRAIN_TYPES[X.tt])} · ${esc(REC_TYPES[X.rec])}</span></div>
      ${plain('Your maximum heart rate sets your training zones. Age formulas are only averages and can be wrong by 10–20 bpm for an individual, so this app uses the highest heart rate you have actually held for 20 seconds in training, with a small margin. Recovery shows how quickly your heart rate falls once you stop, measured from the moment exercise ended, not from the highest point of the session.')}
      <div class="cols2">
        <div class="panel"><h3>Working maximum · used for zones</h3>
          <div class="bignum">${fmt(W.v)}<small>bpm</small></div><div class="srcl">${esc(W.label)}</div>
          ${kvT('Highest 20-s heart rate recorded', isFinite(W.rawBest) && W.rawBest > 0 ? fmt(W.rawBest) + ' bpm' : '—', W.nTraining ? `${W.nTraining} training recording${W.nTraining === 1 ? '' : 's'}` : 'no training recordings yet')}
          ${kvT('Margin applied', W.src === 'observed' ? '+2 %' : 'none', W.src === 'observed' ? 'true maximum sits a few bpm above anything recorded' : W.src === 'ramp' ? 'plateau reached: measured value used as is' : 'age estimate')}</div>
        <div class="panel"><h3>Age-predicted · for context only</h3>
          ${W.AF.list.map(x => kvT(x.k, fmt(x.v) + ' bpm', x.eq)).join('')}
          ${kvT('Range', fmt(W.AF.lo) + '–' + fmt(W.AF.hi) + ' bpm', `age ${R.age}`)}</div>
      </div>
      ${W.highMax ? `<div class="flag"><b>High-max individual: age formulas under-read.</b> Your recorded maximum (${fmt(W.rawBest)} bpm) is more than 12 % above the Tanaka estimate (${fmt(W.AF.tanaka)} bpm). Zones in this report use your own data.</div>` : ''}
      <p class="note-p">Interval sessions (for example 4 × 4 minutes) rarely reach true maximum: peaks observed in them are a floor, not a ceiling. For a measured value, use the Max HR ramp test. ${W.src === 'tanaka' ? 'Until then, zones use the Tanaka formula.' : ''}</p>
      ${topRows ? `<div class="sec-h"><h2>Highest heart rates recorded</h2><span>20-second rolling means, training recordings</span></div><table class="ev"><thead><tr><th>Date</th><th>Recording</th><th>Highest 20-s HR</th></tr></thead><tbody>${topRows}</tbody></table>` : ''}`);
    let tests = '';
    if (X.tt === 'ramp' && X.ramp) { const r = X.ramp;
      tests = `<div class="sec-h"><h2>Max HR ramp test</h2><span>3-minute steps to failure</span></div>
        <div class="cols2"><div><table class="ev"><thead><tr><th>Step</th><th>Elapsed</th><th>HR, last 30 s</th></tr></thead><tbody>${thin(r.steps, 14).map(st => `<tr><td class="m">${st.n}${st.done ? '' : ' (stopped)'}</td><td class="m">${mmss(st.t0)}–${mmss(st.t1)}</td><td class="m">${st.flag === 'lost' ? '— <span class="note-p">strap lost contact</span>' : fmt(st.hr) + ' bpm' + (st.flag ? ` <span class="note-p">${mmss(st.w0)}–${mmss(st.w1)}*</span>` : '')}</td></tr>`).join('')}</tbody></table>${r.steps.some(st => st.flag) ? `<p class="note-p" style="margin:1mm 0 0">${r.steps.some(st => st.flag === 'moved') ? '* The strap lost contact in this step’s last 30 s, so its latest clean 30 s are used. ' : ''}Marked steps are left out of the plateau check.</p>` : ''}</div>
        <div class="panel"><h3>Result</h3>${kvT('Steps completed', fmt(r.completed))}${kvT('Failure point', clock(r.fail), r.failSrc === 'marked' ? 'marked with Start recovery' : r.failSrc === 'auto' ? 'detected automatically' : 'end of recording')}${kvT('Measured maximum', isFinite(r.max) ? fmt(r.max) + ' bpm' : '—', 'highest 20-s heart rate before failure')}${kvT('Heart-rate plateau', r.plateau ? 'Yes' : 'No', r.plateau ? 'levelled off: true maximum reached' : 'still rising: the true maximum is higher')}
        <p class="note-p" style="margin:0">${!r.valid ? rampInvalid(r, false) : r.plateau ? 'The measured maximum is used as your working maximum without a margin.' : 'Without a plateau, this value is a floor; the +2 % margin applies.'}</p></div></div>
        <div class="fig"><div class="sec-h"><h2>Heart rate through the steps</h2><span>Line = 10-s heart rate · bars = each step’s value, over the 30 s it comes from${(A.lost || []).length ? ' · shaded = strap lost contact' : ''}</span></div>${rampChart(A, r, startMs)}</div>`; }
    if (X.tt === 'lthr' && X.lt) { const r = X.lt;
      tests = `<div class="sec-h"><h2>LTHR test</h2><span>30-minute time trial</span></div>
        <div class="panel"><h3>Result</h3>${kvT('Threshold heart rate (LTHR)', r.valid ? fmt(r.lthr) + ' bpm' : '—', 'mean heart rate over the last 20 minutes of the effort')}${kvT('Window used', clock(r.from) + ' – ' + clock(r.end), r.cover < 0.995 ? `signal for ${fmt(20 * r.cover)} of the 20 minutes; gaps are left out` : '')}${kvT('Effort duration', fmt(r.effortMin) + ' min', r.short ? 'shorter than the 25 minutes needed' : r.onset > 30 ? `from ${clock(r.onset)}, when heart rate first reached effort level` : '')}
${isFinite(r.slope5) ? kvT('Final 5 minutes', (r.slope5 >= 0 ? '+' : '−') + fmt(Math.abs(r.slope5), 1) + ' bpm/min', r.noPlateau ? 'effort did not level off: threshold less certain' : 'heart rate levelled off') : ''}
        <p class="note-p" style="margin:0">${r.valid ? 'This threshold now sets your LTHR zones in later training reports.' + (r.noPlateau ? ' Heart rate was still climbing at the end, so treat it with some caution and repeat the test, holding an even effort from the start, to confirm it.' : '') : 'Not valid: warm up first, press Start as the 30-minute effort begins, hold the hardest pace you can for the full 30 minutes, and tap Start recovery when you finish.'}</p></div>`; }
    let dfaAfter = '';
    if (X.dfa && (X.tt === 'dfa' ? X.dfa.pts.length >= 12 : X.dfa.valid)) { const r = X.dfa;   // a ramp test shows DFA thresholds only when they were found
      const dfaSec = `<div class="sec-h"><h2>DFA α1 thresholds</h2><span>2-minute windows every 10 s · ${r.src === 'strap' ? 'strap beat intervals' : 'ECG beats'}</span></div>
        <div class="cols2"><div>${dfaChart(r)}</div>
        <div class="panel"><h3>Result</h3>${kvT('Aerobic threshold (HRVT1)', r.valid ? fmt(r.vt1) + ' bpm' : '—', 'heart rate where α1 = 0.75')}${kvT('Anaerobic threshold (HRVT2)', isFinite(r.vt2) ? (r.steep ? '≈ ' : '') + fmt(r.vt2) + ' bpm' : '—', isFinite(r.vt2) ? (r.steep ? 'approximate: α1 fell steeply, so it sits close to HRVT1' : 'heart rate where α1 = 0.5') : 'α1 did not reach 0.5')}${kvT('α1 at easy effort', isFinite(r.startA1) ? r.startA1.toFixed(2) : '—', 'about 1.0 or higher is expected')}${kvT('Lowest α1', isFinite(r.minA1) ? r.minA1.toFixed(2) : '—')}${r.fit ? kvT('Fit', 'r² ' + r.fit.r2.toFixed(2), r.fit.n + ' windows on the falling part') : ''}${kvT('Artifacts', fmt(r.artPct, 1) + ' %', 'windows over 5 % are left out')}
        <p class="note-p" style="margin:0">${r.valid ? (X.tt === 'ramp' ? 'Estimated from the ramp test. A dedicated DFA-α1 test, stopped once α1 is below 0.5, gives the same result without going to exhaustion.' : 'Thresholds from α1 agree with laboratory gas-exchange thresholds within a few beats per minute in most studies, best in cycling with smooth effort. Repeat the test every 6–8 weeks.') + (r.steep ? ' <b>DFA α1 fell steeply, so both thresholds sit close together; the aerobic threshold is the more reliable of the two.</b> Smaller steps around this heart rate next time will separate them more clearly.' : '') : DFA_WHY[r.reason] || DFA_WHY.flat}</p></div></div>`;
      if (X.tt === 'dfa') tests = dfaSec; else dfaAfter = dfaSec; }
    if (X.tt === 'intervals' && X.plan && X.plan.notStarted) tests = `<div class="sec-h"><h2>Interval rounds</h2><span>${X.plan.n} × ${mmss(X.plan.w)}${X.plan.r ? ' / ' + mmss(X.plan.r) : ''} · timed by the app</span></div>
        <p class="note-p">${planNotStarted(X.plan)}</p>`;
    else if (X.tt === 'intervals' && X.plan) { const P = X.plan;
      tests = `<div class="sec-h"><h2>Interval rounds</h2><span>${P.n} × ${mmss(P.w)}${P.r ? ' / ' + mmss(P.r) : ''} · ${P.anchor === 'timed' ? 'timed by the app' : 'lined up with ' + (P.anchor === 'marked' ? 'Start recovery' : 'the end of exercise')}</span></div>
        <div class="fig">${planChart(A, P, startMs)}<div class="cap">Heart rate (5-s means); shaded bands = work rounds of your plan.</div></div>
        <table class="ev"><thead><tr><th>Round</th><th>Start</th><th>Average</th><th>Peak</th><th>End of work</th>${P.r ? '<th>After rest</th>' : ''}</tr></thead><tbody>${planRows(P.rounds).map(x => `<tr><td class="m">${x.n}${x.partial ? ' (stopped)' : ''}</td><td class="m">${clock(x.t0)}</td><td class="m">${fmt(x.avg)} bpm</td><td class="m">${fmt(x.peak)} bpm</td><td class="m">${fmt(x.endHR)} bpm</td>${P.r ? `<td class="m">${isFinite(x.afterRest) ? fmt(x.afterRest) + ' bpm' : '—'}</td>` : ''}</tr>`).join('')}</tbody></table>
        <p class="note-p">${P.clipped ? 'The recording started after the plan would have begun, so the first rounds are missing. ' : ''}${P.anchor === 'timed' ? `The app timed the rounds with its beeps, so they are placed exactly${P.done < P.n ? ` (${P.done} of ${P.n} done before Start recovery${P.done < P.rounds.length ? '; the last one was stopped part-way, so it is measured only up to then' : ''})` : ''}.` : `Rounds are placed so the last work round ends ${P.anchor === 'marked' ? 'when you tapped Start recovery' : 'at the detected end of exercise'}.`} ${P.r && P.r <= 15 ? 'With rests this short, heart rate cannot fall between rounds, so it climbs through the session; the round-by-round rise shows how hard the set was.' : 'The fall during each rest shows how quickly you recover between efforts.'}</p>`; }
    if (X.tt === 'intervals' && X.iv) { const v = X.iv;
      tests = `<div class="sec-h"><h2>Interval efforts</h2><span>detected from 10-s heart rate</span></div>
        ${v.bouts.length ? `<table class="ev"><thead><tr><th>#</th><th>Start</th><th>Effort</th><th>Peak</th><th>Average</th><th>Recovery</th><th>HR fall</th></tr></thead><tbody>${thin(v.bouts, 14).map(b => `<tr><td class="m">${b.n}</td><td class="m">${clock(b.t0)}</td><td class="m">${mmss(b.dur)}</td><td class="m">${fmt(b.peak)} bpm</td><td class="m">${fmt(b.mean)} bpm</td><td class="m">${b.last ? 'end of session' : mmss(b.recSec)}</td><td class="m">${b.last ? 'see below' : isFinite(b.recDrop) ? fmt(b.recDrop) + ' bpm' : '—'}</td></tr>`).join('')}</tbody></table>
        <p class="note-p">An effort is a stretch of at least 20 s above ${fmt(v.thr)} bpm (60 % of the way from this session’s easy level, ${fmt(v.lo)} bpm, to its high, ${fmt(v.hi)} bpm). HR fall is the drop from the effort’s peak to the lowest point before the next effort; faster falls between efforts usually come with better fitness.${isFinite(v.fade) ? ` Peak heart rate changed by ${v.fade >= 0 ? '+' : '−'}${fmt(Math.abs(v.fade))} bpm from the first to the last effort.` : ''}</p>`
          : '<p class="note-p">No distinct efforts were found: heart rate never rose well above the session’s easy level for 20 seconds or more.</p>'}`; }
    if (X.tt === 'tempo' && X.tempo) { const T = X.tempo;
      tests = `<div class="sec-h"><h2>Tempo steadiness</h2><span>the sustained block of this session</span></div>
        <div class="panel"><h3>Sustained block</h3>${kvT('Block', clock(T.t0) + ' – ' + clock(T.end), mmss(T.dur) + ' long')}${kvT('Average heart rate', fmt(T.avg) + ' bpm', fmt(100 * T.avg / X.WM.v) + ' % of working maximum')}${kvT('First half / second half', fmt(T.m1) + ' / ' + fmt(T.m2) + ' bpm')}${kvT('Cardiac drift', (T.drift >= 0 ? '+' : '−') + fmt(Math.abs(T.drift), 1) + ' %', 'under 5 % = steady')}${kvT('Held within ±5 bpm', fmt(100 * T.within) + ' % of the block')}
        <p class="note-p" style="margin:0">${!T.valid ? 'The block lasted less than 10 minutes, too short to judge drift reliably.' : 'Cardiac drift is the rise in heart rate at a steady effort as the session goes on. Less drift at the same pace over the weeks is a sign of improving endurance; heat and dehydration increase it.'}</p></div>`; }
    page(`${tests}
      <div class="sec-h"><h2>Recovery after exercise</h2><span>${E.end == null ? 'Not measured' : E.cut ? 'Cut short: the recording stopped ' + fmt(E.after) + ' s after ' + clock(E.end) : 'Measured from the end of exercise at ' + clock(E.end)}</span></div>
      ${E.end == null ? `<p class="note-p" style="font-size:8.6pt">The recording ended while you were still exercising, so recovery was not measured and no recovery flag is raised. To measure it, tap <b>Start recovery</b> on the recording screen when you stop, then keep recording for at least two minutes.</p>` : `
      <div class="cols2">
        <div class="panel"><h3>End-of-session recovery</h3>
          ${kvT('Recovery type', X.rec === 'active' ? 'Active' : 'Passive', X.rec === 'active' ? 'kept moving (walking, easy spinning)' : 'stood, sat or lay still')}
          ${kvT('End of exercise', clock(E.end), E.src === 'marked' ? 'marked with Start recovery' : 'detected automatically')}
          ${kvT('Heart rate at stop', fmt(E.stop) + ' bpm')}
          ${kvT('After 1 minute', isFinite(E.at60) ? fmt(E.at60) + ' bpm' : '—', isFinite(E.hrr60) ? 'fall ' + fmt(E.hrr60) + ' bpm' : recMissing(E, 60), G.hrr && (G.hrr.g === 'out' || G.hrr.g === 'bord'))}
          ${kvT('After 2 minutes', isFinite(E.at120) ? fmt(E.at120) + ' bpm' : '—', isFinite(E.hrr120) ? 'fall ' + fmt(E.hrr120) + ' bpm' : recMissing(E, 120))}
          ${E.cut ? kvT('Recording after the mark', fmt(E.after) + ' s', 'cut short: at least 60 s are needed, 2 minutes ideally') : `${kvT('Recovery floor', fmt(E.floor) + ' bpm', 'lowest 10-s heart rate after stopping, at ' + clock(E.floorT))}
          ${kvT('Share of fall in first minute', isFinite(E.pct60) ? fmt(E.pct60) + ' %' : '—', 'of the total fall from stop to floor')}`}</div>
        <div class="panel"><h3>How it is graded</h3>
          <p class="note-p" style="margin:0">${X.rec === 'active' ? `<b>Active recovery: limit relaxed.</b> Moving keeps heart rate higher, so a first-minute fall of more than ${Lm.out} bpm is normal (borderline up to ${Lm.bord} bpm), instead of ${HRR_LIMITS.passive.out} bpm for standing still. The share of the fall to your recovery floor is shown as well, because a fixed target suits active recovery less well.` : `<b>Passive recovery.</b> Standing or sitting still lets heart rate fall fastest, so a first-minute fall of more than ${Lm.out} bpm is expected (borderline up to ${Lm.bord} bpm).`}</p>
          <p class="note-p" style="margin:0">Recovery is measured from the end of the session, never from a peak in the middle of it, so intervals with active recovery between efforts do not produce false flags.</p>
          ${G.hrr ? `<div>${gchip(G.hrr.g)}</div>` : ''}</div>
      </div>
      <div class="fig">${recoveryChart(A, E, startMs)}<div class="cap">Heart rate (10-s means) from two minutes before the end of exercise; shaded area = recovery.</div></div>`}`);
    if (dfaAfter) page(dfaAfter);

    const zRows = (zs, base, unit) => zs.map(z => `<tr><td>${esc(z.name)}</td><td class="m">${Math.round(z.lo * 100)}${z.hi > 5 ? '+' : '–' + Math.round(z.hi * 100)} %</td><td class="m">${z.hi > 5 ? '≥ ' + z.bpmLo : z.bpmLo + '–' + z.bpmHi} bpm</td><td class="m">${durShort(z.sec)}</td></tr>`).join('');
    page(`
      <div class="sec-h"><h2>Training zones</h2><span>Time in each zone during this recording</span></div>
      ${plain('Zones divide effort into bands. Threshold (LTHR) zones come from a 30-minute test and are the most accurate for hard training; zones based on maximum heart rate are shown alongside for comparison.')}
      ${X.zonesL ? `<h3 class="zh">Threshold zones · LTHR ${fmt(X.LR.lthr)} bpm (test on ${dShort(X.LR.start)})</h3><table class="ev"><thead><tr><th>Zone</th><th>% LTHR</th><th>Heart rate</th><th>Time</th></tr></thead><tbody>${zRows(X.zonesL)}</tbody></table><p class="note-p">Z4 runs up to your threshold; Z5a covers the first 3 % above it (${X.zonesL[4].bpmLo}–${X.zonesL[4].bpmHi} bpm). A threshold test or a hard steady effort held right at LTHR therefore splits its time between Z4 and Z5a, so time in Z5a on such a day is expected.</p>` : '<p class="note-p">No threshold zones yet: complete an LTHR 30-minute test to add them.</p>'}
      <h3 class="zh">Zones by maximum heart rate · working max ${fmt(W.v)} bpm (${esc(W.label.toLowerCase())})</h3>
      <table class="ev"><thead><tr><th>Zone</th><th>% max</th><th>Heart rate</th><th>Time</th></tr></thead><tbody>${zRows(X.zonesPct)}</tbody></table>`);
  }

  /* ---- orthostatic test page ---- */
  if (meta.ctx === 'ortho' && X.ortho) { const o = X.ortho, kvT = (l, v, sub) => `<div class="kv"><span>${l}${sub ? `<small>${sub}</small>` : ''}</span><b>${v}</b></div>`;
    page(`<div class="sec-h"><h2>Orthostatic test</h2><span>Lie still 3 min, then stand still 3 min${o.src === 'detected' ? ' · stand found from heart rate' : ''}</span></div>
      ${o.valid ? `<div class="fig">${orthoChart(A, o, startMs)}<div class="cap">Heart rate (5-s means). Shaded: the 2 minutes lying and the last minute standing that the results use; dashed line: standing up.</div></div>
      <div class="cols2"><div class="panel"><h3>Result</h3>${kvT('Lying heart rate', fmt(o.lieHR) + ' bpm', '2 minutes, ending before the get-ready beep')}${kvT('Peak on standing', fmt(o.peakHR) + ' bpm', fmt(o.peakT - o.st) + ' s after standing (5-s mean)')}${kvT('Standing heart rate', fmt(o.standHR) + ' bpm', 'last minute of standing')}${kvT('Rise when standing', '+' + fmt(o.sustained) + ' bpm', 'standing minus lying')}${kvT('RMSSD lying / standing', fmt(o.rmssdLie, 1) + ' / ' + fmt(o.rmssdStand, 1) + ' ms', 'beat-to-beat variation')}${kvT('30:15 ratio', isFinite(o.r3015) ? o.r3015.toFixed(2) : '—', 'longest interval near beat 30 ÷ shortest near beat 15')}</div>
      <div class="panel"><h3>How to read it</h3><p class="note-p" style="margin:0">Standing up pools blood in the legs. Your heart rate jumps within about 10–20 seconds, then settles, usually 10–20 bpm above lying. Athletes use this test on waking to check recovery: compared with your own usual values, a higher lying heart rate, a larger rise or lower lying HRV can mean you have not recovered from training, illness, poor sleep or stress. The 30:15 ratio reflects how briskly heart rate rebounds after the first jump; values of about 1.04 or more are usual in healthy adults, and it falls with age. A rise of 30 bpm or more that lasts while standing, especially with dizziness, is worth mentioning to a doctor.</p></div></div>`
      : `<div class="panel"><h3>Test incomplete</h3><p class="note-p" style="margin:0">${ORTHO_WHY[o.reason] || ORTHO_WHY.short}</p></div>`}`); }

  /* ---- page 2: measurements ---- */
  page(`
    <div class="sec-h"><h2>All measurements</h2><span>Green band = normal range · dot = this recording</span></div>
    ${plain('Every value measured in this recording, with its normal range. The coloured dot shows where your value sits: green is within or better than normal, amber is borderline, red is outside the normal range. Values without a grade are shown for completeness and are explained in the clinical pages.')}
    <table class="mt"><thead><tr><th>Measurement</th><th style="text-align:right">Value</th><th>Position in interval</th><th>Normal range</th><th>Assessment</th></tr></thead><tbody>
      ${M.map(m => `<tr class="${m.g === 'out' ? 'red' : m.g === 'bord' ? 'out' : ''}"><td>${m.label}<span class="key">${m.key}</span></td><td class="val">${fmt(m.v, m.d)}<small>${m.u}</small></td><td class="rbar">${rangeBar(m.v, m.lo, m.hi, m)}</td><td class="ref">${m.lo != null ? fmt(m.lo) + ' – ' + fmt(m.hi) + (m.u && m.u !== '/min' ? ' ' + m.u : m.u) + (m.refNote ? ' · ' + m.refNote : '') : (m.refNote || '—')}</td><td>${m.g !== 'na' ? gchip(m.g) : `<span class="note-p">${m.naTxt || '—'}</span>`}</td></tr>`).join('')}
    </tbody></table>
    <p class="note-p">Reference intervals: heart rate by context and position; RMSSD approximate, by age${R.ageKnown ? '' : ' (age not set, 35 assumed)'} and position, applied only to resting contexts; QTc upper limit ${R.qtc[1]} ms (${sex === 'M' ? 'male' : sex === 'F' ? 'female' : 'sex not set; combined limit'}); other intervals follow the Polar ECG Analysis app. HRV values are calculated from ${srcTxt}${A.hrvSource === 'h10' ? `; ${fmt(A.h10Artifacts)} of ${fmt(A.h10Total)} intervals were removed as artifacts or ectopic beats. ECG-derived RMSSD for comparison: ${fmt(A.ecgRmssd, 1)} ms` : ''}.</p>`);

  /* ---- page 3: heart rate & rhythm ---- */
  const kv = (l, v, sub, warn) => `<div class="kv"><span>${l}${sub ? `<small>${sub}</small>` : ''}</span><b class="${warn ? 'warn' : ''}">${v}</b></div>`;
  const E = X.ER || {};
  const thirdPanel = isTraining || (E.peak20 && E.peak20 > 0.75 * X.WM.v)
    ? `<div class="panel"><h3>Exercise response</h3>${kv('Peak heart rate (20 s)', fmt(E.peak20) + ' bpm', fmt(100 * E.peak20 / X.WM.v) + ' % of working max ' + fmt(X.WM.v) + ' bpm')}${kv('End of exercise', E.end != null ? clock(E.end) : 'not reached', E.end != null ? (E.src === 'marked' ? 'marked with Start recovery' : 'detected automatically') : 'recording ended during effort')}${kv('Recovery at 1 / 2 min', E.end != null ? (isFinite(E.hrr60) ? fmt(E.hrr60) : '—') + ' / ' + (isFinite(E.hrr120) ? fmt(E.hrr120) : '—') + ' bpm' : '—', X.rec + ' recovery', G.hrr && (G.hrr.g === 'out' || G.hrr.g === 'bord'))}${kv('Heart rate at end', fmt(E.endHR) + ' bpm')}</div>`
    : `<div class="panel"><h3>Rhythm</h3>${kv('Beats under 50 bpm', fmt(A.bradyPct, 2) + ' %', 'bradycardia range')}${kv('Beats over 150 bpm', fmt(A.tachyPct, 2) + ' %', 'tachycardia range')}${kv('Pauses over 2 s', fmt(A.pauses.length), A.pauses.length ? 'longest ' + (longP.ms / 1000).toFixed(2) + ' s at ' + clock(longP.time) : 'longest gap ' + (A.longest.v / 1000).toFixed(2) + ' s', A.pauses.length > 0)}${kv('pNN50 episodes', fmt(A.pnnEpisodes), 'minutes with pNN50 over 55 %')}</div>`;
  page(`
    <div class="sec-h"><h2>Heart rate and rhythm</h2><span>${durShort(recSec)} recorded · ${fmt(A.beats)} beats</span></div>
    ${plain(isTraining ? 'How hard your heart worked during the session and how quickly it settled afterwards. The chart traces your heart rate through the session; coloured bands show the training zones.' : 'How fast your heart beat and whether the rhythm was steady. The chart shows your heart rate minute by minute; small triangles along the bottom mark extra beats (orange) and long gaps between beats (red).')}
    <div class="grid3">
      <div class="panel"><h3>Beats</h3>${A.stillPct != null ? kv('Time still', fmt(A.stillPct) + ' %', 'from the motion sensor') : ''}${kv('Number of beats', fmt(A.beats))}${kv('Ectopic beats / events', fmt(A.ectopicBeats) + ' / ' + fmt(nEv), null, nEv > 0)}${kv('Ectopic share', fmt(evPct, 2) + ' %')}${kv('Artifact or noise', fmt(A.noisePct, 2) + ' %')}${kv('Paused / signal lost', (pausedSec > 1 ? durShort(pausedSec) : 'none') + ' / ' + (lostSec + (A.lostSec || 0) > 1 ? durShort(lostSec + (A.lostSec || 0)) : 'none'), (A.lostSec || 0) > 1 ? 'signal lost: Bluetooth ' + (lostSec > 1 ? durShort(lostSec) : 'none') + ' · strap contact ' + durShort(A.lostSec) : null)}</div>
      <div class="panel"><h3>Heart rate</h3>${kv('Maximum', fmt(A.maxHR.v) + ' bpm', 'at ' + clock(A.maxHR.t) + ' · 5-beat median')}${kv('Minimum', fmt(A.minHR.v) + ' bpm', 'at ' + clock(A.minHR.t) + ' · 5-beat median')}${A.hi1 ? kv('Highest 1-min mean', fmt(A.hi1.v) + ' bpm', clock(A.hi1.t0) + ' – ' + clock(A.hi1.t1)) : ''}${A.lo1 ? kv('Lowest 1-min mean', fmt(A.lo1.v) + ' bpm', clock(A.lo1.t0) + ' – ' + clock(A.lo1.t1)) : ''}</div>
      ${thirdPanel}
    </div>
    <div class="fig"><div class="sec-h"><h2>Heart rate over time</h2><span>${A.hrBin}-second means · shaded band = minimum to maximum</span></div>${hrChart(A, startMs, meta.pauses || [], isTraining && X.ER ? X.ER.end : null, isTraining)}
      <div class="legend"><span><i style="background:var(--p-accent)"></i>Mean heart rate</span><span><i style="background:var(--p-accent);opacity:.25"></i>Range within interval</span><span><i style="background:var(--p-warn)"></i>Ectopic event</span><span><i style="background:var(--p-accent)"></i>Pause over 2 s</span></div></div>
    <div class="fig"><div class="sec-h"><h2>Heart rate distribution</h2><span>Share of normal beats in 2-bpm bins · teal under 50 bpm</span></div>${hrHistogram(A)}</div>
    ${isTraining ? `<div class="fig"><div class="sec-h"><h2>Time in heart-rate zones</h2><span>Working maximum ${fmt(X.WM.v)} bpm · ${esc(X.WM.label)}</span></div>${zoneBar(A)}</div>` : ''}`);

  /* ---- page 4: HRV ---- */
  const fd = A.fd || {};
  page(`
    <div class="sec-h"><h2>Heart rate variability</h2><span>Normal-to-normal intervals · source: ${srcTxt}</span></div>
    ${plain('A healthy heart does not tick like a metronome: the gap between beats changes slightly all the time, mostly with your breathing. At rest, more variability usually means your body is relaxed and recovering well; it falls with stress, poor sleep, illness, alcohol and hard training. Your own trend matters more than comparisons with other people.')}
    <div class="cols-hrv${hrvRef && R.hrvJudge ? '' : ' one'}">
      ${hrvRef && R.hrvJudge ? `<div class="fig">${gauge(A.rmssd, hrvRef)}<div class="cap" style="text-align:center">${gc('rmssd') + '&nbsp; normal range ' + hrvRef[0] + '–' + hrvRef[1] + ' ms (' + R.hrvNote + ', approximate)'}</div></div>` : ''}
      <div class="panel"><h3>Time and frequency domain</h3>
        ${kv('RMSSD · ln RMSSD', fmt(A.rmssd, 1) + ' ms · ' + fmt(A.lnRmssd, 2), 'short-term, vagally mediated variability')}
        ${kv('SDNN', fmt(A.sdnn, 1) + ' ms', 'overall variability, includes slow oscillations')}
        ${kv('pNN50 / pNN200', fmt(A.pnn50, 1) + ' % / ' + fmt(A.pnn200, 1) + ' %')}
        ${kv('SD1 / SD2', fmt(A.sd1, 1) + ' / ' + fmt(A.sd2, 1) + ' ms', 'Poincaré short- / long-term spread')}
        ${kv('LF power · peak', fmt(fd.lf) + ' ms² · ' + fmt(fd.lfPeak, 3) + ' Hz', '0.04–0.15 Hz')}
        ${kv('HF power · peak', fmt(fd.hf) + ' ms² · ' + fmt(fd.hfPeak, 3) + ' Hz', '0.15–0.40 Hz')}
        ${kv('LF/HF · HF share', fmt(A.lfhf, 2) + ' · ' + fmt(A.hfPct) + ' %', A.breath && A.breath.median < 9 ? 'not interpretable at this breathing rate' : '', A.breath && A.breath.median < 9)}
        ${kv('Breathing rate', A.breath ? fmt(A.breath.median, 1) + ' /min' : '—', isFinite(A.breathShare) ? fmt(A.breathShare) + ' % of HRV power at breathing frequency' : '')}</div>
      ${!hrvRef ? '<p class="cap">No population reference applies during activity, so these values are not graded.</p>' : !R.hrvJudge ? '<p class="cap">These values are not graded for this kind of reading, so no population range is shown beside them.</p>' : ''}
    </div>
    <div class="fig"><div class="sec-h"><h2>HRV over time</h2><span>${A.hrvWinSec / 60}-minute windows · line = RMSSD · bars = pNN50</span></div>${hrvChart(A, startMs, R.hrvJudge ? hrvRef : null)}
      ${A.hrvWin.length ? `<div class="cap">RMSSD across windows ranged ${fmt(Math.min(...A.hrvWin.map(w => w.rmssd)))}–${fmt(Math.max(...A.hrvWin.map(w => w.rmssd)))} ms.</div>` : ''}</div>
    <div class="cols2">
      <div class="fig"><div class="sec-h"><h2>Poincaré plot</h2><span>Each interval against the next</span></div>${poincareRR(A)}
        <div class="cap">A narrow cluster along the diagonal indicates a steady rhythm. Orange points involve an ectopic beat. Ellipse: ±2 SD1 × SD2.</div></div>
      <div class="fig"><div class="sec-h"><h2>Interpretation notes</h2><span></span></div>
        <div class="methods" style="columns:1">
          <p><b>RMSSD</b> reflects beat-to-beat (parasympathetic) modulation and is the most robust short-term HRV measure. It falls as heart rate rises, so compare readings taken in the same context and position.</p>
          <p><b>Breathing and LF/HF.</b> The breathing-driven heart-rate oscillation is counted as HF only when breathing exceeds 9 breaths/min. Slower breathing moves it into the LF band and inflates LF/HF, which is why the ratio is flagged at low breathing rates.</p>
        </div></div>
    </div>`);

  /* ---- page 5: waveform ---- */
  const mw = A.morphWin;
  page(`
    <div class="sec-h"><h2>Waveform and repolarization</h2><span>Averaged beats · ${fmt(A.qtcPts.length)} beats with a measurable T wave</span></div>
    ${plain('The shape of your average heartbeat. Q to J is the electrical spread through the pumping chambers (QRS); J to T end is the recovery, or reset, phase. The most important value here is QTc, the heart’s reset time adjusted for heart rate. A chest strap shows one view of the heart, so waveform findings should be confirmed with a standard ECG before any decisions are made.')}
    <div class="cols2">
      <div class="fig"><div class="sec-h"><h2 style="font-size:9.5pt">Average beat</h2><span>${A.avgBeat ? fmt(A.avgBeat.count) + ' beats averaged' : ''}</span></div>${avgBeatSvg(A)}
        <div class="cap">Grid 40 ms × 100 µV. Q = QRS onset; J = QRS end; T end by the tangent method.</div></div>
      <div class="panel"><h3>Waveform measurements</h3>
        ${kv('QRS duration', fmt(A.qrs) + ' ms', 'reference 50–100 ms')}
        ${kv('QT (median)', fmt(A.qt) + ' ms')}
        ${qGraded ? kv('QTc Bazett', fmt(qB) + ' ms', `QT / √RR · steady stretches (${fmt(QS.hr)} bpm) · reference ${R.qtc[0]}–${R.qtc[1]} ms`, G.qtc.g === 'bord' || G.qtc.g === 'out')
          : kv('QTc Bazett', fmt(qB) + ' ms', 'QT / √RR · ' + (qRate ? `not assessed at this heart rate (${fmt(A.meanHR)} bpm)` : 'not assessed'))}
        ${kv('QTc Fridericia', fmt(qF) + ' ms', 'QT / ∛RR · ' + (qGraded ? 'secondary, not graded' : qRate ? 'not assessed at this heart rate' : 'not assessed'))}
        ${kv('Upright T waves', fmt(A.tPosPct) + ' %', 'reference 90–100 %', status(A.tPosPct, 90, 100) !== 'in')}
        ${kv('J-point level', fmt(A.jAmp) + ' µV', 'relative to the PR segment')}
        ${kv('R-wave amplitude', fmt(A.rAmp) + ' µV')}
        ${kv('T-wave amplitude', fmt(A.tAmp) + ' µV')}
        ${kv('Systolic amplitude', fmt(A.sysAmp) + ' µV', 'mean |signal|, QRS onset to T end')}
        ${qRate ? `<p class="note-p" style="margin:1mm 0 0">${QTC_RATE_NOTE}</p>` : ''}</div>
    </div>
    <div class="fig"><div class="sec-h"><h2>QTc (Bazett) over time</h2><span>Points = individual beats · line = ${A.dur <= 7200 ? '1' : '5'}-minute median · ${qGraded ? 'green = reference · shaded = steady stretches graded' : 'no reference shown: not assessed at this heart rate'}</span></div>${qtcChart(A, startMs, qGraded ? R.qtc : null, qGraded ? QS.spans : [])}</div>
    <div class="cols2">
      <div class="fig"><div class="sec-h"><h2>RR interval vs QTc</h2><span>Rate-correction check</span></div>${rrQtc(A, qGraded ? R.qtc : null)}<div class="cap">A flat cloud indicates that the correction formula suits this heart-rate range: the rate dependence has been removed. The level is graded separately, only in steady stretches below 100 bpm. Bazett over-corrects at high heart rates.</div></div>
      <div class="fig"><div class="sec-h"><h2>Waveform trend</h2><span>5-minute averaged beats</span></div>
        ${mw.length ? `<table class="ev"><thead><tr><th>Start</th><th>RR</th><th>QRS</th><th>QTc</th><th>T</th></tr></thead><tbody>${thin(mw, 10).map(m => `<tr><td class="m">${clock(m.t0).slice(0, 5)}</td><td class="m">${fmt(m.rr)}</td><td class="m">${m.qrsOk === false ? '—' : fmt(m.qrs)}</td><td class="m">${fmt(m.qt / Math.sqrt(m.rr / 1000))}</td><td class="m">${fmt(m.tAmp)}</td></tr>`).join('')}</tbody></table>` : '<p class="cap">Insufficient clean beats.</p>'}</div>
    </div>`);

  /* ---- strips ---- */
  const gain = A.rAmp > 1600 ? 5 : 10, strips = [], center = sec => sec * A.fs - STRIP_S * A.fs / 2;
  const cleanStart = (() => { for (let s0 = 5; s0 < A.dur - 8; s0 += 2) { const k0 = lowerBound(A.t, s0), k1 = lowerBound(A.t, s0 + STRIP_S); let ok = k1 - k0 >= 3; for (let k = k0; k < k1 && ok; k++) if (A.noise[k] || A.ect[k]) ok = false; if (ok) return s0; } return 0; })();
  strips.push({ t: 'Representative sample', s: cleanStart * A.fs, at: cleanStart });
  if (A.pauses.length) strips.push({ t: `Longest pause · <em>${(longP.ms / 1000).toFixed(2)} s</em>`, s: center(longP.time + longP.ms / 2000), at: longP.time });
  else strips.push({ t: `Longest RR interval · ${(A.longest.v / 1000).toFixed(2)} s`, s: center(A.t[A.longest.k] - A.longest.v / 2000), at: A.t[A.longest.k] });
  strips.push({ t: `Minimum heart rate · <em>${fmt(A.minHR.v)} bpm</em>`, s: center(A.minHR.t), at: A.minHR.t });
  if (A.lo1) strips.push({ t: `Lowest 1-minute mean · ${fmt(A.lo1.v)} bpm`, s: center((A.lo1.t0 + A.lo1.t1) / 2), at: A.lo1.t0, range: A.lo1 });
  strips.push({ t: `Maximum heart rate · <em>${fmt(A.maxHR.v)} bpm</em>`, s: center(A.maxHR.t), at: A.maxHR.t });
  if (A.hi1) strips.push({ t: `Highest 1-minute mean · ${fmt(A.hi1.v)} bpm`, s: center((A.hi1.t0 + A.hi1.t1) / 2), at: A.hi1.t0, range: A.hi1 });
  A.events.slice(0, 24).forEach((e, i) => strips.push({ t: `Ectopic event ${i + 1} of ${nEv} · <em>${esc(e.kind)}</em>`, s: center(e.time), at: e.time }));
  if (A.dur > 5400) for (let h = 3600; h < A.dur - 60; h += 3600) strips.push({ t: `Hourly sample · hour ${h / 3600}`, s: h * A.fs, at: h });
  for (let i = 0; i < strips.length; i += (i ? 5 : 4)) {
    const grp = strips.slice(i, i + (i ? 5 : 4));
    page(`<div class="sec-h"><h2>ECG strips${i ? ' (continued)' : ''}</h2><span>7.2 s per strip · values above beats = instantaneous heart rate · E = ectopic beat</span></div>${i ? '' : plain('Snapshots of your actual ECG at key moments, printed on standard ECG paper: each large square is 0.2 seconds wide. Each tall spike is one heartbeat; the number above it is your heart rate at that moment. Beats marked E arrived early or had an unusual shape.')}
      ${grp.map(g => `<div class="strip"><div class="sh"><b>${g.t}</b><span>${g.range ? clock(g.range.t0) + ' – ' + clock(g.range.t1) : clock(g.at)}</span></div>${stripSvg(A, g.s, { gain, startLabel: clock(Math.max(0, g.s / A.fs)) })}</div>`).join('')}`);
  }

  /* ---- final page ---- */
  const evRowArr = A.events.map((e, i) => `<tr><td class="m">${i + 1}</td><td class="m">${clock(e.time)}</td><td>${esc(e.kind)}</td><td class="m">${fmt(A.rr[e.first])} ms</td></tr>`);
  const pRows = A.pauses.map(p => `<tr><td class="m">${clock(p.time)}</td><td class="m">${(p.ms / 1000).toFixed(2)} s</td></tr>`).join('');
  const psRows = (meta.pauses || []).filter(p => p.t1 > p.t0).map(p => `<tr><td class="m">${clock(p.t0)}</td><td class="m">${durShort(p.t1 - p.t0)}</td></tr>`).join('');
  page(`
    <div class="sec-h"><h2>Event log</h2><span>${nEv} ectopic events · ${A.pauses.length} pauses over 2 s${psRows ? ' · recording paused ' + (meta.pauses || []).length + '×' : ''}</span></div>
    ${plain('A list of every extra beat and long gap that was detected, with the time it happened, so you or your doctor can find it in the ECG strips. The methods section explains how each value was calculated.')}
    <div class="cols2">
      <div>${nEv ? `<table class="ev"><thead><tr><th>#</th><th>Time</th><th>Type</th><th>Coupling RR</th></tr></thead><tbody>${thin(evRowArr, EV_LOG_MAX).join('')}</tbody></table>${nEv > EV_LOG_MAX ? `<p class="cap">Showing ${EV_LOG_MAX} of ${nEv} events, evenly spaced through the recording.</p>` : ''}` : '<p class="cap">No ectopic beats detected.</p>'}</div>
      <div style="display:flex;flex-direction:column;gap:3mm">${A.pauses.length ? `<table class="ev"><thead><tr><th>Pause begins</th><th>Duration</th></tr></thead><tbody>${pRows}</tbody></table>` : '<p class="cap">No pauses longer than 2 seconds.</p>'}
        ${psRows ? `<table class="ev"><thead><tr><th>Recording paused at</th><th>For</th></tr></thead><tbody>${psRows}</tbody></table>` : ''}</div>
    </div>
    <div class="sec-h"><h2>Methods</h2><span>{{APP_NAME}} automated analysis</span></div>
    <div class="methods">
      <p><b>Acquisition.</b> Single-lead chest ECG from a Polar H10 at 130 samples/s (µV), recorded together with the strap’s own beat-to-beat intervals (1/1024 s resolution). Paused periods and Bluetooth drop-outs are excluded from all calculations.</p>
      <p><b>Signal conditioning.</b> Zero-phase 0.5 Hz high-pass, 40 Hz low-pass and 50 Hz notch filters. Two-second segments with flat signal, clipping or muscle noise are classed as artifact.</p>
      <p><b>Beat detection.</b> Pan–Tompkins-type energy detector with adaptive thresholds and search-back; R-peak times refined to sub-sample precision by parabolic interpolation.</p>
      <p><b>Ectopic beats.</b> Flagged when a beat is more than 20 % premature and followed by a compensatory interval, or, if it arrives on time, only when its QRS clearly differs from the surrounding beats (local template; correlation below 0.6 or abnormal amplitude). A late beat followed by an early one, together two ordinary intervals, is a timing slip, not an extra beat; beats with a QRS under 30 % of the usual size are not judged. Each beat's signal-to-noise ratio (QRS size against the noise between beats, median of 9 beats) decides how much it can be trusted: below 15 a beat counts as noise; premature beats need 25 and shape differences 60. Beats within 10 s of a noisy stretch are not judged. False detections are removed before anything is measured. Where the signal is weak (ratio below 100), a beat with a smaller spike that splits one ordinary interval unevenly into two short ones adding up to it (within 15 %) is one; below 40, so is any small-spiked split, or an uneven split of one interval into two to four parts (within 10 %) whatever the spike size. Full-size beats on a fair signal, and evenly spaced beats, are never removed for their timing alone. Beats within 3 s form one event; only consecutive ectopic beats count as a run. When more than 5 % of the recording is noisy or lost, extra beats are not graded.</p>
      <p><b>HRV.</b> Time-domain indices follow Task Force (1996) definitions. Spectral analysis: 4 Hz resampling, linear detrending, Hann window, 5-minute segments; LF 0.04–0.15 Hz, HF 0.15–0.40 Hz. Strap intervals deviating more than 20 % from the local median are removed.</p>
      <p><b>Breathing.</b> Measured from the strap’s accelerometer (chest wall movement, about 8–10 Hz after averaging; 8.3 Hz on the H10): spectral peak of the three axes in 60-s windows, 3–42 breaths/min; windows with body movement or no clear rhythm are rejected. If fewer than 40 % of windows are usable, breathing is estimated instead (except during training, where it is reported as not measured) from R-wave amplitude modulation and respiratory sinus arrhythmia (6–42/min at rest). Breathing-linked HRV is the share of 0.033–0.4 Hz HRV power within ±0.03 Hz of the breathing frequency.</p>
      <p><b>Waveform.</b> Beats averaged in 5-minute blocks and upsampled; QRS onset by slope threshold, QRS end by following each QRS wave until its slope levels off (either polarity; not measured if no clear end), T end by the tangent method. T-wave direction comes from the averaged beats (upright when above baseline by more than 5 % of the QRS size), not single beats. QTc is the median of per-beat values; it is graded only on steady stretches (at least 60 s at 50–100 bpm, after 150 s in that range; at rest the start of the recording counts as settled), using Bazett, and is otherwise shown without a grade or reference range.</p>
      <p><b>Grading.</b> HRV norms are approximate, based on Nunan et al. 2010 (RMSSD 42 ± 15 ms, SDNN 50 ± 16 ms) adjusted for age, sex and position after Voss et al. 2015: below the 5th percentile = outside normal range, 5th–15th = borderline, above the 75th = favourable. QTc limits follow Goldenberg et al. 2006 (men ≤ 430 ms normal, 431–450 borderline; women ≤ 450, 451–470); on the short side 320–329 ms is borderline and below 320 outside; applied to the Bazett value from steady stretches. Heart-rate recovery: 12 bpm or less at 1 minute is outside the normal range (Cole et al. 1999).</p>
      <p><b>Training.</b> Working maximum heart rate is the highest 20-s rolling mean from any training recording plus 2 % (a ramp-test plateau is used as measured); Tanaka (208 − 0.7 × age) is used only without training data. Fox, Tanaka, Nes and Gulati (women) are shown for context; a maximum more than 12 % above Tanaka is flagged. Recovery is measured from the end of exercise (marked, or the start of the final sustained fall) at 1 and 2 min; limits: active ≤ 12 bpm, passive ≤ 18 bpm at 1 min. DFA α1 (detrended fluctuation analysis, box sizes 4–16 beats) is computed in 2-min windows every 10 s from the strap's beat intervals (artifacts removed; windows with over 5 % artifacts excluded); a line fitted to α1 against heart rate on its falling part gives HRVT1 at α1 = 0.75 and HRVT2 at 0.5 (Rogers et al. 2021). LTHR is the mean heart rate of the last 20 min of a 30-min time trial (gaps excluded; at least 80 % coverage); the effort is timed from when heart rate first reaches 90 % of that value. Threshold zones follow Friel. Session maximum and minimum heart rate are taken from a 5-beat running median of normal beats, so a single stray interval cannot set them; the five beats must agree within 20 %, and beats within 10 s of a noisy stretch are left out.</p>
      <p><b>Personal baseline.</b> Readings with the same context and position from the previous 30 days (minimum 5). Usual range: mean ± 1 SD of ln RMSSD; heart rate mean ± 1 SD. Exercise recovery is the fall from the 10-s peak heart rate at 60 and 120 s.</p>
    </div>
    <div class="disclaimer"><b>For general wellness and education only. Not a medical device.</b> {{APP_NAME}} is independent open-source software, has not been evaluated or cleared by any medical regulator, and is not affiliated with or endorsed by Polar Electro or any device manufacturer. This report is produced by automated analysis of a consumer heart-rate strap and may contain errors. It must not be used to diagnose, treat, rule out or monitor any medical condition, or to make decisions about medicines or treatment. A normal result does not mean your heart is healthy. Seek medical attention for symptoms such as chest pain, fainting, palpitations or breathlessness, and share this report with a clinician if you would like it reviewed.</div>`);

  const total = pages.length;
  return pages.map((inner, i) => `<div class="zoomer"><section class="page">${head}${inner}<footer class="pg-foot"><span>{{APP_NAME}} {{VERSION}} · for wellness and education only · not a medical device</span><span>Generated ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · page <span class="pg-n">${i + 1}</span> of <span class="pg-t">${total}</span></span></footer></section></div>`).join('');
}

/* Report pages are A4 sheets of fixed height. After layout (fonts loaded, at zoom 1), any page whose content runs past
   its footer moves the overflow onto continuation pages with the same header and footer: whole blocks first; a long
   table is split between rows with its heading row repeated, and a group of cards between cards. Pictures, strips and
   charts are never cut. A section heading is not left alone at the bottom of a page. Works on screen and in print
   (the PDF is the browser's print of these pages). Returns the number of pages added. */
const KEEP_WHOLE = 'svg,canvas,img,.strip,.pl-card,.kpi,.kpis,.fig,.gauge,.sec-h,.plain,.summary,.ttl,p,h1,h2,h3';
function paginate(wrap) {
  const over = pg => pg.scrollHeight > pg.clientHeight + 1;
  const parts = pg => { const kids = [...pg.children]; return { head: kids.find(c => c.classList.contains('pg-head')), foot: kids.find(c => c.classList.contains('pg-foot')), blocks: kids.filter(c => !c.classList.contains('pg-head') && !c.classList.contains('pg-foot')) }; };
  const shallow = el => { const c = el.cloneNode(false); c.removeAttribute('id'); return c; };
  // move the tail of el into a copy of el until the page fits; returns the copy, or null if nothing could move
  const split = (el, pg) => {
    if (el.matches(KEEP_WHOLE)) return null;
    if (el.tagName === 'TABLE') {
      const body = el.tBodies[0]; if (!body || body.rows.length < 4) return null;
      const tail = shallow(el); if (el.tHead) tail.appendChild(el.tHead.cloneNode(true)); const tb = tail.appendChild(shallow(body));
      while (over(pg) && body.rows.length > 2) tb.insertBefore(body.rows[body.rows.length - 1], tb.firstChild);
      if (over(pg)) { while (tb.rows.length) body.appendChild(tb.rows[0]); return null; }   // fewer than 2 rows would fit: move it whole
      return tail;
    }
    const kids = [...el.children]; if (!kids.length) return null;
    const tail = shallow(el);
    while (over(pg) && el.children.length > 1) tail.insertBefore(el.lastElementChild, tail.firstChild);
    if (over(pg)) { const sub = split(el.lastElementChild, pg); if (sub) tail.insertBefore(sub, tail.firstChild); }
    if (over(pg) || !tail.children.length) { while (tail.firstChild) el.appendChild(tail.firstChild); return null; }
    return tail;
  };
  let added = 0;
  for (let i = 0, pgs = [...wrap.querySelectorAll('.page')]; i < pgs.length && added < 60; i++, pgs = [...wrap.querySelectorAll('.page')]) {
    const pg = pgs[i]; if (!over(pg)) continue;
    const { head, foot } = parts(pg), cont = shallow(pg);
    if (head) cont.appendChild(head.cloneNode(true)); if (foot) cont.appendChild(foot.cloneNode(true));
    const at = () => cont.children[head ? 1 : 0];   // moved blocks go in front of earlier ones, keeping their order
    for (let guard = 0; over(pg) && guard < 400; guard++) {
      const { blocks } = parts(pg); const last = blocks[blocks.length - 1]; if (!last) break;
      const piece = split(last, pg);
      if (piece) { cont.insertBefore(piece, at()); break; }
      if (blocks.length < 2) break;   // one block that can't be cut: it stays (clipped) rather than loop
      cont.insertBefore(last, at());
    }
    // a heading with nothing under it goes with its section
    for (let b = parts(pg).blocks; b.length > 1 && b[b.length - 1].matches('.sec-h'); b = parts(pg).blocks) cont.insertBefore(b[b.length - 1], at());
    if (cont.children.length > (head ? 1 : 0) + (foot ? 1 : 0)) {
      const z = document.createElement('div'); z.className = 'zoomer'; z.appendChild(cont);
      const host = pg.parentElement.classList.contains('zoomer') ? pg.parentElement : pg; host.after(z); added++;
    }
  }
  const all = [...wrap.querySelectorAll('.page')];
  all.forEach((pg, i) => { const n = pg.querySelector('.pg-n'), t = pg.querySelector('.pg-t'); if (n) n.textContent = i + 1; if (t) t.textContent = all.length; });
  return added;
}
