import { Rig } from './rig.js';
import { rng } from './geo.js';
import { CLASS_NAMES, SEG } from '../core/motion.js';

function plan(rig, seed) {
  const r = rng(seed + 11),
    k = rig.strands.length - 1,
    sweep = r.r(0.2, 0.4) * (r() < 0.5 ? 1 : -1),
    lead = r.r(0.1, 0.2);
  return rig.strands.map((s) =>
    s.o.parent
      ? { c: 0, s0: lead, s1: 1, gain: 1, lag: sweep * ((s.idx - 1) / (k - 1) - 0.5) }
      : { c: 0, s0: 0, s1: lead, gain: 1, lag: 0 },
  );
}

export function packRig(rig, seed) {
  rig.prepare();
  const Q = plan(rig, seed);
  return {
    origin: rig.origin,
    nd: rig.nd,
    data: rig.data.slice(),
    rest: rig.rest,
    mixes: rig.mixes,
    strands: rig.strands.map((s, i) => {
      const par = s.o.parent;
      let link = -1,
        w = 0;
      if (par) {
        const f = s.attach * par.n;
        link = Math.min(par.n - 1, Math.floor(f));
        w = f - link;
      }
      return {
        n: s.n,
        first: s.first,
        L: s.L,
        src: s.o3 / 3,
        o3: s.o3,
        rt: s.rt,
        par: par ? par.idx : -1,
        link,
        w,
        c: Q[i].c,
        s0: Q[i].s0,
        s1: Q[i].s1,
        gain: Q[i].gain,
        lag: Q[i].lag,
        normal: s.o.normal || null,
      };
    }),
  };
}
export function unpackRig(q) {
  const rig = new Rig(q.origin);
  Object.assign(rig, q);
  rig.strands = q.strands.map((s) => ({ ...s, G: {} }));
  rig.cur = new Float32Array(q.rest.length);
  rig.tmp = new Float32Array(q.data.length);
  rig.tt = new Float32Array(300);
  rig.zs = new Float32Array(300);
  return rig;
}

function curve(nT, T, get) {
  const data = new Float32Array(nT * SEG * 2);
  let peak = 1e-3;
  for (let j = 0; j < nT; j++)
    for (let k = 0; k < SEG; k++) {
      const v = get((j / nT) * T, k),
        o = (j * SEG + k) * 2;
      data[o] = v[0];
      data[o + 1] = v[2];
      if (k === SEG - 1) peak = Math.max(peak, Math.hypot(v[0], v[2]));
    }
  return { nT, T, data, seg: SEG, peak };
}

const WANT = { fan: ['seaFan', 'fan'] };
const PHYS = { fan: 'fan' };

export async function curvesFrom(shared, rt, T) {
  const out = {};
  const P = shared.physics;
  if (P?.soft?.bake) {
    const B = await P.soft.bake({ samples: 360, segments: SEG, materials: Object.values(PHYS) });
    for (const [n, m] of Object.entries(PHYS)) {
      const c = B.curves?.[m];
      if (c?.sample) out[n] = curve(360, T, (t, k) => c.sample(t, k / (SEG - 1)));
    }
    if (out.fan) return { ...out, source: 'physics', travel: (x, z) => (P.surge?.travel ? P.surge.travel(x, z) : 0) };
  }
  const b = rt.baked,
    kit = rt.kit;
  if (b?.table && b.slot) {
    const nT = b.nT || 288;
    for (const [n, names] of Object.entries(WANT)) {
      const q = kit.skel.nodes.find((e) => e.parent >= 0 && e.gain !== 0 && names.includes(CLASS_NAMES[e.cls]));
      if (!q) break;
      const row = b.slot[q.probe * b.nC + q.cls] * nT;
      out[n] = curve(nT, T, (t, k) => {
        const o = ((row + (Math.round((t / T) * nT) % nT)) * SEG + k) * 4;
        return [b.table[o], 0, b.table[o + 2]];
      });
    }
    if (out.fan) return { ...out, source: 'host', travel: () => 0 };
  }
  const om = (2 * Math.PI * Math.max(1, Math.round(T / 8))) / T;
  for (const [n, lag] of [['fan', 0.3]])
    out[n] = curve(144, T, (t, k) => {
      const v = 0.4 * (k / (SEG - 1)) ** 1.4 * Math.cos(om * (t - lag));
      return [v * 0.94, 0, v * 0.34];
    });
  return { ...out, source: 'plain', travel: (x, z) => (x * 0.94 + z * 0.34) / 12 };
}

const B0 = [0, 0],
  B1 = [0, 0];
function at(C, t, s, o) {
  const f = ((((t / C.T) % 1) + 1) % 1) * C.nT,
    j = Math.floor(f) % C.nT,
    j2 = (j + 1) % C.nT,
    u = f - Math.floor(f),
    g = clamp01(s) * (C.seg - 1),
    k = Math.min(C.seg - 2, Math.floor(g)),
    v = g - k,
    D = C.data;
  for (let c = 0; c < 2; c++) {
    const a = (j * C.seg + k) * 2 + c,
      b = (j2 * C.seg + k) * 2 + c;
    o[c] = (D[a] * (1 - v) + D[a + 2] * v) * (1 - u) + (D[b] * (1 - v) + D[b + 2] * v) * u;
  }
  return o;
}
const clamp01 = (x) => Math.min(1, Math.max(0, x));

function mulq(o, a, x, y, z, w) {
  const bx = o[a],
    by = o[a + 1],
    bz = o[a + 2],
    bw = o[a + 3];
  o[a] = w * bx + x * bw + y * bz - z * by;
  o[a + 1] = w * by - x * bz + y * bw + z * bx;
  o[a + 2] = w * bz + x * by - y * bx + z * bw;
  o[a + 3] = w * bw - x * bx - y * by - z * bz;
}
function rot(q, a, x, y, z, o) {
  const qx = q[a],
    qy = q[a + 1],
    qz = q[a + 2],
    qw = q[a + 3],
    tx = 2 * (qy * z - qz * y),
    ty = 2 * (qz * x - qx * z),
    tz = 2 * (qx * y - qy * x);
  o[0] = x + qw * tx + (qy * tz - qz * ty);
  o[1] = y + qw * ty + (qz * tx - qx * tz);
  o[2] = z + qw * tz + (qx * ty - qy * tx);
}

export function driver(rig, curves, peaks, delay) {
  const R = rig.rest,
    N = R.length / 3,
    [ox, oy, oz] = rig.origin;
  const P = new Float32Array(N * 3),
    Q = new Float32Array(N * 4),
    out = { strands: new Float32Array(N * 4), mesh: null },
    v = [0, 0, 0];
  const K = curves.map((C, i) => peaks[i] / C.peak);
  let ax = [1, 0],
    face = null,
    lift = 0,
    top = 0;
  const D = curves[0].data;
  for (let j = 0; j < curves[0].nT; j++) {
    const o = (j * SEG + SEG - 1) * 2,
      m = Math.hypot(D[o], D[o + 1]);
    if (m > top) {
      top = m;
      ax = [D[o] / m, D[o + 1] / m];
    }
  }
  const nz0 = rig.strands.find((s) => s.normal)?.normal;
  if (nz0) {
    const h = Math.hypot(nz0[0], nz0[2]) || 1;
    face = [nz0[0] / h, nz0[2] / h];
    const m = face[0] * ax[0] + face[1] * ax[1];
    lift = Math.max(0, 0.7 - Math.abs(m)) * (m < 0 ? -1 : 1);
  }
  return {
    sample(t) {
      for (const s of rig.strands) {
        const C = curves[s.c],
          g = K[s.c] * s.gain,
          tt = t - delay - s.lag,
          n0 = s.src;
        if (s.par < 0) {
          for (let c = 0; c < 3; c++) P[n0 * 3 + c] = R[n0 * 3 + c];
          Q.fill(0, n0 * 4, n0 * 4 + 3);
          Q[n0 * 4 + 3] = 1;
        } else {
          const a = rig.strands[s.par].src + s.link,
            b = a + 1,
            w = s.w;
          for (let c = 0; c < 3; c++) P[n0 * 3 + c] = P[a * 3 + c] * (1 - w) + P[b * 3 + c] * w;
          for (let c = 0; c < 4; c++) Q[n0 * 4 + c] = Q[b * 4 + c];
        }
        at(C, tt, s.s0, B0);
        for (let k = 1; k <= s.n; k++) {
          const i = n0 + k,
            i3 = i * 3;
          Q.copyWithin(i * 4, i * 4 - 4, i * 4);
          const ex = R[i3] - R[i3 - 3],
            ey = R[i3 + 1] - R[i3 - 2],
            ez = R[i3 + 2] - R[i3 - 1],
            l = Math.hypot(ex, ey, ez) || 1;
          rot(Q, i * 4, ex / l, ey / l, ez / l, v);
          at(C, tt, s.s0 + ((s.s1 - s.s0) * k) / s.n, B1);
          let dx = (B1[0] - B0[0]) * g,
            dz = (B1[1] - B0[1]) * g;
          B0[0] = B1[0];
          B0[1] = B1[1];
          if (face) {
            const m = dx * face[0] + dz * face[1] + (dx * ax[0] + dz * ax[1]) * lift;
            dx = face[0] * m;
            dz = face[1] * m;
          }
          const wx = v[1] * dz,
            wy = v[2] * dx - v[0] * dz,
            wz = -v[1] * dx,
            an = Math.hypot(wx, wy, wz);
          if (an > 1e-7) {
            const h = Math.sin(Math.min(an, 1) / 2) / an;
            mulq(Q, i * 4, wx * h, wy * h, wz * h, Math.cos(Math.min(an, 1) / 2));
          }
          rot(Q, i * 4, ex, ey, ez, v);
          P[i3] = P[i3 - 3] + v[0];
          P[i3 + 1] = P[i3 - 2] + v[1];
          P[i3 + 2] = P[i3 - 1] + v[2];
        }
      }
      for (let i = 0; i < N; i++) {
        out.strands[i * 4] = P[i * 3] + ox;
        out.strands[i * 4 + 1] = P[i * 3 + 1] + oy;
        out.strands[i * 4 + 2] = P[i * 3 + 2] + oz;
      }
      return out;
    },
  };
}
