import { SLICE, wrapT, onRoute } from './route.js';
import { chaseBodiesAt as bodiesAt } from '../wild-chase/wild-chase-bodies.js';

export const WAKE = { reach: 1.8, share: 0.5, full: 0.2, floor: 0.1, outward: 0.75, along: 0.6, trail: 1.0 };
const STEM = {
  whip: [1, 3.6, 0.5, 0.5],
  fan: [1, 2.8, 0.45, 0.5],
  colony: [1, 2.6, 0.45, 0.4],
  tip: [1, 1.8, 0.5, 0.25],
};

const FINE = { fan: [1, 2.8, 0.4, 0.34], coral: [1, 2.8, 0.45, 0.38] };

let FR = null;
onRoute(() => {
  FR = null;
});
function frames(n = 288, span = SLICE) {
  const nb = [].concat(bodiesAt(0)).length;
  if (FR && FR.length === n && FR[0].length === nb) return FR;
  return (FR = Array.from({ length: n }, (_, j) =>
    [].concat(bodiesAt((j / n) * span)).map((b) => {
      const f = b.fwd,
        u = b.up,
        sp = b.span || (b.radii ? b.radii[0] * 1.8 : 3.6),
        v = b.vel || [0, 0, 0],
        sp2 = Math.hypot(v[0], v[2]);
      return {
        p: b.pos,
        f,
        r: [u[1] * f[2] - u[2] * f[1], u[2] * f[0] - u[0] * f[2], u[0] * f[1] - u[1] * f[0]],
        R: sp * 0.47,
        C: sp * 0.2,
        v,
        sp: sp2 > 4 ? 0 : sp2,
      };
    }),
  ));
}

function forcing(F, pts, span) {
  const n = F.length,
    out = new Float32Array(n * 2);
  let peak = 0,
    at = 0;
  for (let j = 0; j < n; j++)
    for (const B of F[j]) {
      if (!B.sp) continue;
      const q0 = pts[0];
      if (Math.abs(B.p[0] - q0[0]) + Math.abs(B.p[2] - q0[2]) > 16) continue;
      let g = 1e9,
        away = null;
      for (const p of pts) {
        const x = p[0] - B.p[0],
          y = p[1] - B.p[1],
          z = p[2] - B.p[2];
        const s = Math.max(-B.R, Math.min(B.R, x * B.r[0] + y * B.r[1] + z * B.r[2])),
          c = Math.max(-B.C, Math.min(B.C, x * B.f[0] + y * B.f[1] + z * B.f[2]));
        const dx = x - B.r[0] * s - B.f[0] * c,
          dy = y - B.r[1] * s - B.f[1] * c,
          dz = z - B.r[2] * s - B.f[2] * c,
          d = Math.hypot(dx, dy, dz);
        if (d < g) {
          g = d;
          away = [x, z];
        }
      }
      if (g > 5) continue;
      const m = WAKE.share * B.sp * Math.exp(-g / WAKE.reach) * Math.min(1, (5 - g) / 1.5);
      const vx = B.v[0] / B.sp,
        vz = B.v[2] / B.sp,
        al = away[0] * vx + away[1] * vz;
      let ox = away[0] - al * vx,
        oz = away[1] - al * vz;
      const ol = Math.hypot(ox, oz) || 1;
      ox /= ol;
      oz /= ol;
      const lag = ((0.3 + g / 2.5) / span) * n,
        k = Math.round(lag),
        i = (j + k) % n;
      out[i * 2] += m * (WAKE.outward * ox + WAKE.along * vx);
      out[i * 2 + 1] += m * (WAKE.outward * oz + WAKE.along * vz);
      if (m > peak) {
        peak = m;
        at = (j / n) * span;
      }
    }
  return { out, peak, at };
}

function respond(u, n, span, [gain, period, zeta, most]) {
  const w = (2 * Math.PI) / period,
    sub = 4,
    h = span / n / sub,
    out = new Float32Array(n * 2),
    x = [0, 0],
    v = [0, 0];
  const L = new Float32Array(n * 2),
    keep = Math.exp(-span / n / WAKE.trail);
  for (let pass = 0; pass < 2; pass++)
    for (let j = 0; j < n; j++)
      for (let c = 0; c < 2; c++) {
        const p = L[((j + n - 1) % n) * 2 + c] * keep,
          q = u[j * 2 + c];
        L[j * 2 + c] = Math.abs(q) > Math.abs(p) ? q : p;
      }
  for (let pass = 0; pass < 2; pass++)
    for (let j = 0; j < n; j++)
      for (let c = 0; c < 2; c++) {
        const goal = most * Math.tanh((gain * 1.3 * L[j * 2 + c]) / WAKE.full);
        for (let s = 0; s < sub; s++) {
          v[c] += (w * w * (goal - x[c]) - 2 * zeta * w * v[c]) * h;
          x[c] += v[c] * h;
        }
        out[j * 2 + c] = x[c];
      }
  return out;
}

export function addWake(kit, { table, slot, nC }, nT, SEG, span, names, info) {
  if (Math.abs(span - SLICE) > 1e-3) return { table, slot, nC };
  const F = frames(nT, span),
    N = kit.skel.nodes,
    size = nT * SEG * 4,
    extra = [],
    rows = slot.length / nC,
    hit = [];
  const slots = Array.from(slot);
  info.wake = [];
  for (const org of kit.orgs) {
    const a = org.nodeStart,
      b = a + org.nodeCount;
    if (org.disabled || b <= a || org.kind === 'anemone') continue;
    let top = -1e9;
    const step = Math.max(1, Math.floor((b - a) / 200)),
      used = new Set();
    let delay = null;
    for (let i = a; i < b; i++) {
      const n = N[i];
      if (n.p[1] > top) top = n.p[1];
      if (n.parent >= 0 && n.gain) {
        used.add(slot[n.probe * nC + n.cls]);
        delay ??= n.delay || 0;
      }
    }
    const S = [...used].filter((s) => STEM[names[s]]);
    if (!S.length) continue;
    const pts = [];
    for (let i = a; i < b; i += step) if (N[i].p[1] > (top + org.pos[1]) / 2) pts.push(N[i].p);
    if (!pts.length) continue;
    const few = pts.filter((_, i) => i % Math.ceil(pts.length / 6) === 0),
      W = forcing(F, few, span);
    if (W.peak < WAKE.floor) continue;
    info.wake.push([org.kind, ...org.pos.map((v) => +v.toFixed(1)), +wrapT(W.at).toFixed(1), +W.peak.toFixed(2)]);
    const probe = rows + hit.length,
      row = Array.from(slot.slice(0, nC));
    hit.push(org);
    const sh = Math.round((delay / span) * nT);
    const mine = new Map();
    for (const s of S) {
      const R = respond(W.out, nT, span, STEM[names[s]]),
        T = table.slice(s * size, (s + 1) * size);
      for (let j = 0; j < nT; j++)
        for (let k = 0; k < SEG; k++) {
          const q = k / (SEG - 1),
            i = (((j + sh - Math.round((q * 0.5 * nT) / span)) % nT) + nT) % nT,
            o = (j * SEG + k) * 4,
            f = q ** 1.2;
          T[o] += R[i * 2] * f;
          T[o + 2] += R[i * 2 + 1] * f;
          T[o + 3] = Math.hypot(T[o], T[o + 2]);
        }
      mine.set(s, names.length + extra.length);
      extra.push(T);
    }
    for (let c = 0; c < nC; c++) row[c] = mine.get(row[c]) ?? row[c];
    slots.push(...row);
    for (let i = a; i < b; i++) N[i].probe = probe;
  }
  if (!extra.length) return { table, slot, nC };
  const all = new Float32Array(table.length + extra.length * size);
  all.set(table);
  extra.forEach((T, i) => all.set(T, table.length + i * size));
  return { table: all, slot: Int32Array.from(slots), nC };
}

export function wakeDetail(items, info = {}) {
  const F = frames(),
    n = F.length;
  info.wakeDetail = [];
  for (const d of items || []) {
    const rig = d.org?.rig,
      spec = FINE[d.kind];
    if (!spec || !rig?.rest || !d.src?.sample) continue;
    const R = rig.rest,
      o = rig.origin,
      N = R.length / 3;
    let H = 0;
    let top = null;
    for (let i = 0; i < N; i++) {
      const r = Math.hypot(R[i * 3], R[i * 3 + 1], R[i * 3 + 2]);
      if (r > H) {
        H = r;
        top = [R[i * 3], R[i * 3 + 1], R[i * 3 + 2]];
      }
    }
    if (!(H > 0.05)) continue;
    const step = Math.max(1, Math.floor(N / 60)),
      pts = [];
    for (let i = 0; i < N; i += step)
      if (Math.hypot(R[i * 3], R[i * 3 + 1], R[i * 3 + 2]) > 0.6 * H)
        pts.push([o[0] + R[i * 3], o[1] + R[i * 3 + 1], o[2] + R[i * 3 + 2]]);
    const W = forcing(
      F,
      pts.filter((_, i) => i % Math.ceil(pts.length / 6) === 0),
      SLICE,
    );
    if (W.peak < WAKE.floor) continue;
    info.wakeDetail.push([
      d.kind,
      ...Array.from(o)
        .slice(0, 3)
        .map((v) => +v.toFixed(1)),
      +W.at.toFixed(1),
      +W.peak.toFixed(2),
    ]);
    const A = respond(W.out, n, SLICE, spec),
      nz = rig.strands?.find?.((s) => s.normal)?.normal;
    if (nz) {
      const h = Math.hypot(nz[0], nz[2]) || 1,
        fx = nz[0] / h,
        fz = nz[2] / h;
      let pk = 0,
        sg = 1;
      for (let j = 0; j < n; j++) {
        const m = Math.hypot(A[j * 2], A[j * 2 + 1]);
        if (m > pk) {
          pk = m;
          sg = A[j * 2] * fx + A[j * 2 + 1] * fz < 0 ? -1 : 1;
        }
      }
      let ux = 0,
        uz = 0;
      for (let j = 0; j < n; j++)
        if (Math.hypot(A[j * 2], A[j * 2 + 1]) === pk) {
          ux = A[j * 2] / pk;
          uz = A[j * 2 + 1] / pk;
        }
      const k = sg * Math.max(0.65, Math.abs(ux * fx + uz * fz));
      for (let j = 0; j < n; j++) {
        const m = (A[j * 2] * ux + A[j * 2 + 1] * uz) * k;
        A[j * 2] = fx * m;
        A[j * 2 + 1] = fz * m;
      }
    }
    const ax = [top[0] / H, top[1] / H, top[2] / H],
      inner = d.src,
      out = new Float32Array(N * 4);
    d.src = {
      ...inner,
      sample(t) {
        const S = inner.sample(t),
          u = ((((t / SLICE) % 1) + 1) % 1) * n,
          i = Math.floor(u) % n,
          j = (i + 1) % n,
          w = u - Math.floor(u);
        const bx = A[i * 2] + (A[j * 2] - A[i * 2]) * w,
          bz = A[i * 2 + 1] + (A[j * 2 + 1] - A[i * 2 + 1]) * w,
          an = Math.hypot(bx, bz);
        if (an < 1e-3) return S;
        let kx = ax[1] * bz,
          ky = ax[2] * bx - ax[0] * bz,
          kz = -ax[1] * bx;
        const kl = Math.hypot(kx, ky, kz) || 1;
        kx /= kl;
        ky /= kl;
        kz /= kl;
        const P = S.strands;
        for (let q = 0; q < N; q++) {
          const x = P[q * 4] - o[0],
            y = P[q * 4 + 1] - o[1],
            z = P[q * 4 + 2] - o[2],
            s = Math.max(0, (x * ax[0] + y * ax[1] + z * ax[2]) / H);
          const a = an * 0.6 * Math.min(1.2, s) ** 1.3,
            c = Math.cos(a),
            sn = Math.sin(a),
            dd = (kx * x + ky * y + kz * z) * (1 - c);
          out[q * 4] = o[0] + x * c + (ky * z - kz * y) * sn + kx * dd;
          out[q * 4 + 1] = o[1] + y * c + (kz * x - kx * z) * sn + ky * dd;
          out[q * 4 + 2] = o[2] + z * c + (kx * y - ky * x) * sn + kz * dd;
        }
        return { strands: out, mesh: S.mesh };
      },
    };
  }
}
