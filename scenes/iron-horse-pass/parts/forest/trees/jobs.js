import { groveJob, groveTransfers } from './grove/job.js';
import { buildTree } from './build.js';
import { buildSpec } from './bake2.js';
import { makeGrain } from './grain.js';
import { packCrown } from '../../../core/x/leaf/boughs.js';
import { closeJob, closeTransfers } from '../fir/close/mods.js';
const b8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
export function packSpec(B, ef, eu, at) {
  B.el.forEach((e, j) => {
    const o = at + j * 12;
    ef[o] = e.x;
    ef[o + 1] = e.y;
    ef[o + 2] = e.z;
    ef[o + 3] = e.w;
    ef[o + 4] = e.ax;
    ef[o + 5] = e.ay;
    ef[o + 6] = e.az;
    eu[o + 7] = e.xl || 0;
    let a = 0,
      b = 0;
    for (let q = 0; q < 4; q++) {
      a |= b8(e.tau[q] / 8) << (q * 8);
      b |= b8(e.tau[q + 4] / 8) << (q * 8);
    }
    eu[o + 8] = a >>> 0;
    eu[o + 9] = b >>> 0;
    eu[o + 10] =
      (b8(e.n[0] * 0.5 + 0.5) | (b8(e.n[1] * 0.5 + 0.5) << 8) | (b8(e.n[2] * 0.5 + 0.5) << 16) | (b8(e.ao) << 24)) >>>
      0;
    eu[o + 11] = (e.kind | (b8(e.tone) << 8) | (b8((e.fx + 1.5) / 3) << 16) | (b8((e.fz + 1.5) / 3) << 24)) >>> 0;
  });
}
export function runJob(j) {
  if (j.k === 'grove') return groveJob(j);
  if (j.k === 'tree') {
    const B = buildTree(j.spec, j.sunEl);
    B.g.out = null;
    B.g.limbs = null;
    for (const l of [...B.F, ...B.W]) l.tau = null;
    return B;
  }
  if (j.k === 'close') return closeJob(j);
  if (j.k === 'spec') {
    const B = buildSpec(j.spec, j.i, j.sunEl),
      buf = new ArrayBuffer(B.el.length * 48);
    packCrown(B.el, j.spec.kind === 'larch', j.sunEl, j.i + 1);
    packSpec(B, new Float32Array(buf), new Uint32Array(buf), 0);
    return { sp: B.sp, n: B.n, A: B.A, buf };
  }
  return makeGrain(j.from, j.to);
}
export function transfers(k, r) {
  if (k === 'grove') return groveTransfers(r);
  if (k === 'tree') return [r.buf, r.tbuf, ...[...r.F, ...r.W].map((l) => l.d.buffer)];
  if (k === 'spec') return [r.buf];
  if (k === 'close') return closeTransfers(r);
  return r.map((m) => m.buffer);
}
