import { readFronds } from '../../fern/read.js';
import { glance } from './fit.js';
import { rng, add, sub, mul, dot, norm, clamp, ss } from './frond.js';

const MASSES = [
  [0.5, -3.3, 0.75, 0.16, 1.1, 0.5, 0.85],
  [-0.15, -4.4, 0.9, -0.2, 0.94, -0.6, 0.9],
  [1.05, -3.5, 0.6, -0.18, 0.95, -0.5, 0.6],
  [1.5, -2.4, 0.95, 0.1, 1.0, 0.3, 0.8],
  [2.3, -4.95, 0.85, 0.08, 1.06, 0.4, 0.9],
  [1.0, -6.3, 1.1, -0.2, 1.0, -0.6, 1.0],
  [4.1, -3.3, 1.0, 0.12, 1.08, 0.5, 0.9],
  [4.3, -4.7, 1.0, -0.16, 0.97, -0.5, 0.9],
];
const LOOK = {
  shape: 1,
  dome: 0.16,
  turn: 0.35,
  amp: 0.75,
  lo: 0.75,
  hi: 0.6,
  tone: 1,
  lead: 0.35,
  alb: 0.55,
  hue: 1,
  bias: -0.08,
  gain: 1,
  area: 1.06,
  calm: 0.25,
  along: 0.3,
  tr: 0.25,
  red: 1,
  blue: 1,
  sun: 1,
};

const SUNLIT = [
  [0.13, 0.34, 0.07],
  [0.45, 0.31, 0.08],
];
const same = (q) => q,
  K = 16;
const CH = { position: 3, normal: 3, uv: 2, color: 4, wind: 4, extra: 4 };

function even(g) {
  const W = g.wind.slice(),
    n = W.length / 4;
  let ph = 0;
  for (let v = n - 1; v >= 0; v--) {
    if (W[v * 4] > 0 || W[v * 4 + 2] > 0) ph = W[v * 4 + 1];
    else W[v * 4 + 1] = ph;
  }
  return { ...g, wind: W };
}

function cut(g, v0, v1, t0, t1) {
  const o = {};
  for (const c in CH) o[c] = g[c].slice(v0 * CH[c], (v1 + 1) * CH[c]);
  const I = (o.index = new Uint32Array(t1 - t0));
  for (let t = t0; t < t1; t++) I[t - t0] = g.index[t] - v0;
  return o;
}

function rot(ax, a) {
  const c = Math.cos(a),
    s = Math.sin(a),
    t = 1 - c,
    [x, y, z] = ax;
  return [
    t * x * x + c,
    t * x * y - s * z,
    t * x * z + s * y,
    t * y * x + s * z,
    t * y * y + c,
    t * y * z - s * x,
    t * z * x - s * y,
    t * z * y + s * x,
    t * z * z + c,
  ];
}
const ap = (M, v) => [
  M[0] * v[0] + M[1] * v[1] + M[2] * v[2],
  M[3] * v[0] + M[4] * v[1] + M[5] * v[2],
  M[6] * v[0] + M[7] * v[1] + M[8] * v[2],
];
const mm = (A, B) => {
  const o = [];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) o.push(A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]);
  return o;
};

export async function late(parts, ctx, data, H) {
  const bold = clamp(H.k('bold', 1), 0, 1.5);
  if (bold < 0.02) return;
  const L = (await H.group('nlow')).filter(
    (p) => p.kind === 'fern' && p.src !== 'detail' && p.species !== 'rockfern' && p.height > 0.3 && H.free(p),
  );
  if (!L.length) return;
  const O = { ...LOOK };
  for (const k in O) O[k] = H.k(k, O[k]);
  const cam = H.cam('perch'),
    camO = H.cam('open'),
    walk = [10.2, 11.2, 12.2, 13.2, 14.5].map((t) => H.cam(t));
  const inWalk = (q) =>
    walk.some((c) => {
      const s = c.at(q[0], q[1], q[2]);
      return !!s && s[2] < 4.5 && s[0] > -0.03 && s[0] < 1.03 && s[1] < 1.03 && s[1] > -0.05;
    });
  const right = norm([cam.r[0], 0, cam.r[2]]),
    back = norm([-cam.f[0], 0, -cam.f[2]]);
  const calm = (q) => {
    const s = cam.at(q[0], q[1], q[2]);
    return s ? 1 - ss(0.08, 0.2, Math.hypot((s[0] - 0.425) * 1.3, (s[1] - 0.49) * 1.1)) : 0;
  };
  const sunny = (q) => {
    const s = cam.at(q[0], q[1], q[2]);
    if (!s) return 0;
    let k = 0;
    for (const [x, y, r] of SUNLIT)
      k = Math.max(k, 1 - ss(r * 0.6, r * 1.4, Math.hypot((s[0] - x) * 1.78, s[1] - y) * 0.6));
    return k * O.sun;
  };
  const onPath = (q) => {
    if (q[2] < -4.2) return false;
    const s = cam.at(q[0], q[1], q[2]);
    return !!s && s[1] > 0.36 && s[0] > 0.5 + Math.max(0, 0.5 - s[1]) * 0.5 && s[0] < 0.68;
  };
  const G = MASSES.map(([x, z, r, tone, size, hue, w], i) => ({ i, x, z, r, tone, size, hue, w, F: [], A: 0 })),
    all = [],
    rest = [];
  for (const p of L) {
    let best = null,
      bd = 1;
    for (const g of G) {
      const d = Math.hypot(p.root[0] - g.x, p.root[2] - g.z) / g.r;
      if (d < bd) {
        bd = d;
        best = g;
      }
    }
    if (!best) continue;
    const old = H.partsOf(p),
      mine = [],
      left = [];
    let ok = true;
    for (const q of old) {
      const g = q.geometry;
      if (q.mat !== 'leaf' || q.wood) {
        left.push(q);
        continue;
      }
      if (!q.occlCoded || q.material || !g.extra || !g.wind || !g.uv) {
        ok = false;
        break;
      }
      const fs = readFronds(q.botInst ? even(g) : g),
        used = new Uint8Array(g.index.length / 3);
      for (const F of fs) {
        const m = glance(g, F, same, same, (v) => H.gain(g, v));
        if (!m || m.L < 0.15) continue;
        used.fill(1, F.t0 / 3, F.t1 / 3);
        mine.push({ q, g, F, m, p, M: best, A: m.area });
      }
      const J = [];
      for (let t = 0; t < used.length; t++) if (!used[t]) J.push(t * 3);
      if (J.length) left.push({ ...q, geometry: H.util.extract(g, J) });
    }
    if (!ok || !mine.length || !H.remove(p)) continue;
    rest.push(...left);
    for (const f of mine) {
      best.F.push(f);
      best.A += f.A;
      all.push(f);
    }
  }
  if (!all.length) return;
  const W = 128,
    Hh = 72;
  for (const [c, key] of [
    [cam, 'vis'],
    [camO, 'visO'],
  ]) {
    const D = new Float32Array(W * Hh).fill(1e9),
      cells = [];
    for (const f of all) {
      const P = f.g.position,
        st = Math.max(1, ((f.F.hi - f.F.b0) / 60) | 0),
        C = [];
      for (let v = f.F.b0; v <= f.F.hi; v += st) {
        const s = c.at(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]);
        if (!s || s[0] < 0 || s[1] < 0 || s[0] >= 1 || s[1] >= 1) continue;
        const k = ((s[1] * Hh) | 0) * W + ((s[0] * W) | 0);
        C.push(k, s[2]);
        if (s[2] < D[k]) D[k] = s[2];
      }
      cells.push(C);
    }
    all.forEach((f, i) => {
      const C = cells[i];
      let n = 0;
      for (let j = 0; j < C.length; j += 2) if (C[j + 1] < D[C[j]] + 0.12) n++;
      f[key] = n / 60;
    });
  }
  const r = rng(4111),
    shape = O.shape * Math.min(1.2, bold),
    live = G.filter((g) => g.F.length);
  for (const g of live) {
    let cx = 0,
      cz = 0,
      cw = 0;
    for (const f of g.F) {
      f.c = f.m.o[10];
      const w = f.A * (0.2 + f.vis);
      cx += f.c[0] * w;
      cz += f.c[2] * w;
      cw += w;
    }
    g.c = [cx / cw, 0, cz / cw];
    let y0 = 1e9,
      y1 = -1e9;
    for (const f of g.F) {
      y0 = Math.min(y0, f.c[1]);
      y1 = Math.max(y1, f.c[1]);
    }
    g.y0 = y0;
    g.y1 = Math.max(y1, y0 + 0.2);
    for (const f of g.F) {
      const d = sub(f.c, g.c);
      f.ac = dot(d, right) / g.w;
      f.fr = dot(d, back) / g.w;
      f.hy = (f.c[1] - g.y0) / (g.y1 - g.y0);
      const ch = sub(f.m.o[K], f.m.o[0]);
      f.ch = ch;
      f.az = Math.atan2(ch[2], ch[0]);
      f.hz = norm([ch[0], 0, ch[2]]);
      f.across = Math.abs(dot(f.hz, right));
      f.fixed = [6, 10, 13, 16].some((i) => inWalk(f.m.o[i]));
      f.fine = f.F.tris > 1500;
      f.cq = calm(f.c);
      f.sn = Math.max(sunny(f.c), sunny(f.m.o[14]));
      f.merit =
        (f.vis + 0.4 * f.visO) *
        Math.sqrt(f.A) *
        (0.6 + 0.6 * f.across) *
        (0.6 + 0.6 * f.hy) *
        (1 - 0.7 * f.cq) *
        (1 - 0.5 * f.sn) *
        r.r(0.85, 1.15);
      f.j = r.s(1);
    }
    const leads = [];
    for (const f of [...g.F].sort((a, b) => b.merit - a.merit)) {
      if (leads.length >= (g.tone > 0 ? 3 : 1) || f.vis < 0.15) break;
      if (leads.some((l) => Math.cos(l.az - f.az) > 0.5)) continue;
      leads.push(f);
      f.lead = 1;
    }
  }
  const sideAz = Math.atan2(right[2], right[0]);
  for (const f of all) {
    const g = f.M,
      o = f.m.o[0];
    f.R = rot([0, 1, 0], 0);
    f.s = 1;
    if (f.fixed || shape <= 0) continue;
    const hold = (f.fine ? 0.5 : 1) * (1 - 0.75 * f.sn),
      rim = clamp(Math.abs(f.ac), 0, 1.3);
    let s = 1 + (g.size - 1 + O.dome * (0.55 - rim * rim * 0.8) + (f.lead ? 0.06 : 0)) * shape * hold;
    s = clamp(s, 0.82, 1.22);
    const d2 = Math.atan2(Math.sin(2 * (sideAz - f.az)), Math.cos(2 * (sideAz - f.az))) / 2,
      yaw = clamp(d2 * O.turn * (f.lead ? 1.3 : 0.6) * shape * hold, -0.45, 0.45);
    const az = f.az + yaw,
      hx = Math.cos(az),
      hz = Math.sin(az),
      pitch = (0.08 * (0.5 - rim) + (f.lead ? 0.04 : 0)) * shape * hold;
    for (let k = 0; k < 3; k++) {
      const w = [1, 0.5, 0][k],
        Y = rot([0, 1, 0], -yaw * w),
        R = mm(rot([hz, 0, -hx], pitch * w), Y),
        sc = 1 + (s - 1) * w;
      const at = (i) => add(o, mul(ap(R, sub(f.m.o[i], o)), sc));
      const bad =
        w > 0 &&
        [8, 12, 16].some((i) => {
          const q = at(i);
          return (
            (onPath(q) && !onPath(f.m.o[i])) || inWalk(q) || (H.blocked(q[0], q[1], q[2]) && !H.blocked(...f.m.o[i]))
          );
        });
      if (!bad) {
        f.R = R;
        f.s = sc;
        break;
      }
    }
  }
  {
    let a0 = 0,
      a1 = 0;
    for (const f of all)
      if (!f.fixed) {
        a0 += f.A;
        a1 += f.A * f.s * f.s;
      }
    const k = a1 > 0 ? Math.min(1, Math.sqrt((O.area * a0) / a1)) : 1;
    for (const f of all) if (!f.fixed && f.s !== 1) f.s *= k;
  }
  for (const f of all) {
    const o = f.m.o[0];
    f.pts = f.m.o.map((q) => add(o, mul(ap(f.R, sub(q, o)), f.s)));
    f.n = f.pts[10];
    f.A1 = f.A * f.s * f.s;
  }
  const sunX = clamp(dot(H.sun, right), -1, 1) * 0.3;
  for (const g of live) {
    for (const f of g.F)
      f.raw =
        f.hy * 1.3 -
        0.7 * Math.min(1.5, Math.abs(f.ac - sunX)) +
        0.25 * clamp(f.fr, -1, 1) +
        0.35 * f.j +
        (f.lead ? 0.8 : 0);
    const S = [...g.F].sort((a, b) => a.raw - b.raw);
    let acc = 0;
    for (const f of S) {
      const q = (acc + f.A / 2) / g.A;
      acc += f.A;
      const e = clamp((q - 0.5) * 2.3, -1, 1);
      f.G = ((e < 0 ? e * O.lo : e * O.hi) * O.amp + (f.lead ? O.lead : 0) + g.tone * O.tone) * bold;
    }
  }
  let mean = 0,
    mw = 0;
  for (const f of all) {
    f.w = f.A * (0.05 + f.vis + 0.5 * f.visO);
    mean += Math.exp(f.G) * f.w;
    mw += f.w;
  }
  mean = Math.log(mean / mw);
  for (const f of all) {
    let G0 = f.G - mean;
    if (G0 > 0) G0 *= (1 - 0.8 * f.cq) * (1 - 0.7 * f.sn);
    G0 -= O.calm * f.cq * Math.min(1, bold);
    if (f.fixed) G0 *= 0.6;
    f.G = G0 + O.bias;
  }
  const out = [];
  let A0 = 0,
    A1 = 0;
  const tint = (f, G0) => {
    const a = G0 * O.alb,
      hu = f.M.hue * O.hue * Math.min(1.2, bold),
      k = Math.exp(a) * O.gain;
    return [
      k * Math.exp(a * (a > 0 ? 0.08 : 0.12)) * (1 + 0.07 * hu) * O.red,
      k,
      k * Math.exp(a * (a > 0 ? -0.25 : 0.08)) * (1 - 0.1 * hu) * O.blue,
    ];
  };
  for (const f of all) {
    A0 += f.A;
    const o = f.m.o[0],
      F = f.F,
      g = f.g;
    const along = (u) => O.along * bold * (u - 0.55) * 1.4 * (1 - 0.6 * f.cq);
    A1 += f.A1;
    const h = cut(g, F.lo, F.hi, F.t0, F.t1),
      P = h.position,
      Nn = h.normal,
      C = h.color,
      E = h.extra,
      R = f.R,
      s = f.s,
      ch = sub(f.pts[K], o),
      il = 1 / (dot(ch, ch) || 1);
    const k0 = Math.exp(f.G * O.tr),
      T = [];
    for (let b = 0; b <= 8; b++) {
      const G0 = f.G + along(b / 8);
      T.push([G0, tint(f, G0)]);
    }
    for (let v = 0, n = P.length / 3; v < n; v++) {
      const a = v * 3,
        c = v * 4,
        x = P[a] - o[0],
        y = P[a + 1] - o[1],
        z = P[a + 2] - o[2];
      const X = (R[0] * x + R[1] * y + R[2] * z) * s,
        Y = (R[3] * x + R[4] * y + R[5] * z) * s,
        Z = (R[6] * x + R[7] * y + R[8] * z) * s;
      P[a] = o[0] + X;
      P[a + 1] = o[1] + Y;
      P[a + 2] = o[2] + Z;
      const p = Nn[a],
        q = Nn[a + 1],
        w = Nn[a + 2];
      Nn[a] = R[0] * p + R[1] * q + R[2] * w;
      Nn[a + 1] = R[3] * p + R[4] * q + R[5] * w;
      Nn[a + 2] = R[6] * p + R[7] * q + R[8] * w;
      const [G0, t] = T[Math.round(clamp((X * ch[0] + Y * ch[1] + Z * ch[2]) * il) * 8)];
      if (E[c] < 2.9) {
        C[c] = clamp(C[c] * t[0], 0.003, 0.6);
        C[c + 1] = clamp(C[c + 1] * t[1], 0.003, 0.6);
        C[c + 2] = clamp(C[c + 2] * t[2], 0.003, 0.6);
        E[c + 3] = clamp(E[c + 3] * k0, 0.05, 1.2);
        H.setGain(h, v, H.gain(h, v) + G0);
      } else H.setGain(h, v, H.gain(h, v) + G0 * 0.6);
    }
    out.push(h);
  }
  const base = { mat: 'leaf', doubleSided: true, occlCoded: 1, gen: 'understory' };
  if (out.length) H.add({ ...base, name: 'bot-fern-nlow', geometry: H.util.concat(out) });
  for (const q of rest) H.add(q);
  H.stat({
    masses: live.length,
    fronds: all.length,
    fixed: all.filter((f) => f.fixed).length,
    area: +(A1 / A0).toFixed(2),
  });
}
