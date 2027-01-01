import { G, clamp, len, norm, mul, dot, rng } from '../solver/common.js';
import { eCount, eSpeed } from './ejecta.js';

export const SPRAY_F = 20;

export const SPRAY_SCALE = { scale: 1.8, grit: 0.85, gritMore: 0.2, fines: 0.9, finesMore: 0.0 };
const SS = SPRAY_SCALE.scale,
  FS = Math.sqrt(SS);

export const GRIT_TUNE = {
  landGrit: 900,
  pushGrit: 750,
  gritSize: 0.8,
  gritFlight: 1.8,
  gritDrag: 0.6,
  gritTone: 0.6,
  fingers: 6,
  tightness: 0.6,
  landElev: 0.8,
  pushElev: 0.6,
  gritSpeed: 0.85,
  landFines: 300,
  pushFines: 320,
  finesAlpha: 0.5,
  finesElev: 0.45,
  pushFinesElev: 0.32,
  finesLife: 1.5,
  finesStart: 1.4,
};
Object.assign(GRIT_TUNE, {
  landGrit: 3200,
  pushGrit: 2600,
  gritSize: 1.05,
  gritTone: 0.9,
  fingers: 7,
  gritSpeed: 1.1,
  landFines: 340,
  pushFines: 420,
  finesAlpha: 0.8,
  finesElev: 0.6,
  pushFinesElev: 0.4,
});

Object.assign(GRIT_TUNE, {
  landGrit: 1400,
  pushGrit: 1100,
  gritSize: 1.2,
  tightness: 1.3,
  landElev: 0.9,
  pushElev: 0.82,
  gritDrag: 0.4,
  finesStart: 1.8,
});

Object.assign(GRIT_TUNE, {
  landGrit: 1700,
  pushGrit: 1400,
  gritSize: 1.25,
  gritTone: 0.8,
  gritSpeed: 1.2,
  gritCap: 13.5,
  gritFlight: 2.0,
  landElev: 0.84,
  pushElev: 0.76,
  gritRest: 2.5,
  restShare: 0.3,
  landFines: 260,
  finesAlpha: 0.7,
});

function fly(p, v, w, k, t, o) {
  const e = (1 - Math.exp(-k * t)) / k,
    ty = w[1] - G / k;
  o[0] = p[0] + w[0] * t + (v[0] - w[0]) * e;
  o[1] = p[1] + ty * t + (v[1] - ty) * e;
  o[2] = p[2] + w[2] * t + (v[2] - w[2]) * e;
  return o;
}
function flyV(v, w, k, t) {
  const d = Math.exp(-k * t),
    ty = w[1] - G / k;
  return [w[0] + (v[0] - w[0]) * d, ty + (v[1] - ty) * d, w[2] + (v[2] - w[2]) * d];
}

export function makeSpray({ I, gnd, cover, wind, viewAt, tail, seed = 1, gain = 1, cap = 60000, grow: GK = 1 }) {
  GK = clamp(GK, 1, 2.5);
  const VK = Math.sqrt(GK);
  const R = rng(seed * 211 + 3),
    P = I.perch,
    data = [],
    o = [0, 0, 0];
  const gs = () => (R() + R() + R()) / 1.5 - 1;
  const floor = P.position[1] - 30,
    still = [wind.dir[0] * 1.2, 0, wind.dir[1] * 1.2];
  const c = [0, 0, 0];
  for (const s of I.strikes) for (let i = 0; i < 3; i++) c[i] += s.position[i] / I.strikes.length;
  const hit = (p, v, w, k, max, step) => {
    let a = 0.03;
    for (let t = step; t <= max; t += step) {
      fly(p, v, w, k, t, o);
      if (o[1] < floor) return -t;
      if (o[1] < gnd(o[0], o[2])) {
        let b = t;
        for (let i = 0; i < 4; i++) {
          const m = (a + b) / 2;
          fly(p, v, w, k, m, o);
          if (o[1] < gnd(o[0], o[2])) b = m;
          else a = m;
        }
        return a;
      }
      a = t;
    }
    return -max;
  };
  let count = 0;
  const first = Math.min(I.TD, ...I.strikes.map((s) => s.t));
  const full = () => count >= cap;
  const put = (p, v, t0, r, k, T1, T2, wt, tone, w, kind) => {
    data.push(
      p[0],
      p[1],
      p[2],
      Math.max(t0, first),
      v[0] / FS,
      v[1] / FS,
      v[2] / FS,
      r,
      k / FS,
      T1 * FS,
      T2 * FS,
      wt,
      clamp(tone),
      w[0] / FS,
      w[1] / FS,
      w[2] / FS,
      R(),
      R(),
      R(),
      kind,
    );
    count++;
  };
  const R2 = rng(seed * 223 + 9),
    j2 = (s) => (R2() - 0.5) * 2 * s;
  const twin = (v, s) => {
    const l = len(v),
      m = 0.85 + 0.25 * R2();
    return [v[0] * m + j2(s * l), v[1] * m + j2(s * l), v[2] * m + j2(s * l)];
  };
  const vel = (a, e, s) => [Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s, Math.sin(a) * Math.cos(e) * s];
  function grit(p, v, t0, r = 0.02 + 0.05 * R() ** 3, o_ = {}) {
    grain(p, v, t0, r, o_);
    if (R2() < SPRAY_SCALE.gritMore)
      grain([p[0] + j2(0.15), p[1], p[2] + j2(0.15)], twin(v, 0.1), t0 + R2() * 0.06, r * (0.75 + 0.4 * R2()), {
        k: clamp(0.012 / r, 0.2, 0.6),
        ...o_,
      });
  }
  function grain(
    p,
    v,
    t0,
    r,
    { max = 1.2, wt = 0.8, tone = R() * 0.6, w = still, k = clamp(0.012 / r, 0.2, 0.6), rest = 0 } = {},
  ) {
    if (count >= cap || !(t0 > 0)) return;
    let T1 = hit(p, v, w, k, max * (0.8 + 0.4 * R()), 0.12),
      T2 = 0,
      lie = 0;
    if (T1 < 0) T1 = rest ? Math.min(-T1, 1.5) : -T1;
    else if (rest && R() < GRIT_TUNE.restShare) {
      const q = fly(p, v, w, k, T1, [0, 0, 0]),
        u = flyV(v, w, k, T1),
        hv = [u[0] * HOP, Math.abs(u[1]) * HOP_UP, u[2] * HOP];
      const h2 = hit(q, hv, ZERO, k, 0.6, 0.08);
      T2 = h2 > 0 ? h2 : 0;
      const z = T2 ? fly(q, hv, ZERO, k, T2, [0, 0, 0]) : q;
      if (z[1] > c[1] - 3) lie = rest * (0.7 + 0.6 * R());
    } else if (R() < 0.3) {
      const q = fly(p, v, w, k, T1, [0, 0, 0]),
        u = flyV(v, w, k, T1);
      T2 = Math.abs(hit(q, [u[0] * HOP, Math.abs(u[1]) * HOP_UP, u[2] * HOP], ZERO, k, 0.5, 0.1));
    }
    put(p, v, t0, r * SPRAY_SCALE.grit, k, T1, T2, wt, tone, w, 1);
    data[data.length - 2] = lie;
  }
  function puff(p, v, t0, r, { k = 2.5, life = 1.0, wt = 0.3, tone = 0.5, w = still, sink = 0.6 } = {}) {
    if (count >= cap || !(t0 > 0)) return;
    const L = Math.max(0.1, life * (0.8 + 0.4 * R())),
      tn = tone + gs() * 0.2,
      air_ = [w[0], w[1] + G / k - sink, w[2]],
      rr = r * SPRAY_SCALE.fines;
    put(p, v, t0, rr, k, L, 0, wt, tn, air_, -1);
    if (count < cap && R2() < SPRAY_SCALE.finesMore)
      put(
        [p[0] + j2(0.4), p[1] + Math.abs(j2(0.2)), p[2] + j2(0.4)],
        twin(v, 0.12),
        t0 + R2() * 0.08,
        rr * (0.75 + 0.4 * R2()),
        k,
        L,
        0,
        wt,
        tn + j2(0.1),
        air_,
        -1,
      );
  }
  function hidden(V, t) {
    if (!V) return () => 0;
    const GW = 160,
      GH = 90,
      Z = new Float32Array(GW * GH).fill(1e9);
    const mark = (x, y, z, r) => {
      const q = V.screen([x, y, z]);
      if (!q) return;
      const k = (V.mpp([x, y, z]) * 1080) / 2;
      const cx = (q[0] * 0.5 + 0.5) * GW,
        cy = (q[1] * 0.5 + 0.5) * GH,
        rr = (r / k) * GH * 0.5;
      if (!(rr < 40)) return;
      for (let j = Math.max(0, Math.floor(cy - rr)); j <= Math.min(GH - 1, cy + rr); j++)
        for (let i = Math.max(0, Math.floor(cx - rr)); i <= Math.min(GW - 1, cx + rr); i++)
          Z[j * GW + i] = Math.min(Z[j * GW + i], q[2]);
    };
    try {
      const seg = (a, b, r) => {
        const n = Math.min(12, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / Math.max(0.4, r)) + 1);
        for (let i = 0; i <= n; i++) {
          const f = i / n;
          mark(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, r);
        }
      };
      for (const k of I.capsules?.(t) || []) seg(k.a, k.b, k.ra);
      const B = I.body?.at(t);
      if (B)
        seg(
          [0, 1, 2].map((i) => B[i] - B[6 + i] * 2.5),
          [0, 1, 2].map((i) => B[i] + B[6 + i] * 3),
          1.4,
        );
      const M = I.membrane?.sample(t);
      if (M) {
        const n = Math.min(Math.floor(M.length / 3), I.membrane.count || 1e9),
          st = Math.max(1, Math.floor(n / 600));
        for (let i = 0; i < n; i += st) mark(M[i * 3], M[i * 3 + 1], M[i * 3 + 2], 0.9);
      }
    } catch {}
    return (p) => {
      const q = V.screen(p);
      if (!q) return 1;
      let h = 0;
      for (const [dx, dy] of [
        [0, 0],
        [-2, 0],
        [2, 0],
        [0, -2],
        [0, 2],
      ]) {
        const i = Math.round((q[0] * 0.5 + 0.5) * GW) + dx,
          j = Math.round((q[1] * 0.5 + 0.5) * GH) + dy;
        if (i < 0 || j < 0 || i >= GW || j >= GH || Z[j * GW + i] < q[2] - 0.3) h += 0.2;
      }
      return h;
    };
  }
  const power = (s) => len(s.impulse) * (0.5 + (s.strength ?? 0.7)),
    top = {},
    phases = {};
  for (const s of I.strikes) {
    if (s.gentle) continue;
    top[s.kind] = Math.max(top[s.kind] || 0, power(s));
    if (!(s.kind in phases)) phases[s.kind] = viewAt(s.t + 0.4);
  }
  const K = TUNE,
    Q = GRIT_TUNE;
  const rels = I.strikes.filter((s) => s.kind === 'release'),
    carry = Math.min(1.5, Math.sqrt(rels.length / Math.max(1, rels.filter((s) => !s.gentle).length)));
  for (const s of I.strikes) {
    const pad = I.pads[s.pad],
      [x0, , z0] = s.position,
      push = s.kind === 'release',
      cov = cover(x0, z0);
    if (cov < 0.02 || s.t > I.duration) continue;
    if (s.gentle) {
      const W = viewAt(s.t + 0.4),
        y1 = gnd(x0, z0),
        n = Math.round((push ? 18 : 80) * gain * clamp(cov / 0.12, 0.6, 1));
      for (let i = 0; i < n; i++) {
        const a = R() * 6.2832,
          ca = Math.cos(a),
          sa = Math.sin(a);
        if (W && Math.cos(a - Math.atan2(W.p[2] - z0, W.p[0] - x0)) > 0.4) continue;
        const e = pad.halfWidth * (0.9 + 0.5 * R()),
          x = x0 + ca * e,
          z = z0 + sa * e,
          p = [x, Math.max(y1 - 0.4, Math.min(y1 + 0.6, gnd(x, z))) + 0.25, z],
          v = (push ? 1.5 : 3.5) * (0.4 + 0.8 * R());
        if (i % 3 === 0) grit(p, vel(a, 0.5 + 0.3 * R(), v + 1.5), s.t + R() * 0.15, undefined, { max: 0.6 });
        else
          puff(p, [ca * v, 0.6 + R(), sa * v], s.t + 0.05 + R() * 0.3, 0.4 + 0.35 * R(), {
            life: 1.0,
            wt: 0.35,
            tone: 0.3 + 0.3 * R(),
            sink: 0.1,
          });
      }
      continue;
    }
    const rel = clamp(power(s) / Math.max(1e-6, top[s.kind]), 0.3, 1),
      ek = s.eRel !== undefined ? clamp(eCount(s), 0.4, 1.3) : 1;
    const V = phases[s.kind],
      y0 = gnd(x0, z0),
      grow = V ? clamp(V.mpp(s.position) / 0.028, 0.7, 1.3) : 1;
    const sp = clamp(len(s.impulse) / Math.max(1, s.mass || 1000), 2.5, 6),
      soil = clamp(cov / 0.12, 0.6, 1);
    const str = (push ? 0.75 + 0.25 * rel : 0.45 + 0.55 * rel) * soil;
    let hd = norm([s.impulse[0], 0, s.impulse[2]], push ? mul(P.forward, -1) : P.forward);
    if (push && dot(hd, P.forward) > -0.3) hd = mul(P.forward, -1);
    const base = Math.atan2(hd[2], hd[0]),
      out = Math.atan2(z0 - c[2], x0 - c[0]);
    const vmax =
      s.eRel !== undefined
        ? Math.min(13, 1.3 * eSpeed(s))
        : Math.min(
            12.5,
            (push ? K.pv : 9 + 0.8 * sp) * (0.65 + 0.35 * rel) * clamp(0.8 + 0.3 * (s.strength ?? 0.7), 0.8, 1.1),
          );
    const reach = (push ? K.pr : K.lr) * (0.5 + 0.5 * rel) * (0.5 + 0.5 * GK);
    const across = V ? Math.atan2(V.r[2], V.r[0]) : null,
      toCam = V ? Math.atan2(V.p[2] - z0, V.p[0] - x0) : 0;
    const head = (a) => (V ? Math.max(0, Math.cos(a - toCam)) ** 3 : 0);
    const hide = hidden(V, s.t + 0.45);
    const lobes = [];
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * 6.2832 + R() * 0.15,
        al = Math.cos(a - base);
      if (push && al < 0.3) continue;
      let q = (push ? 1.2 : 0.5) * al + (push ? 0.6 : 1.2) * Math.cos(a - out) + 0.2 * R();
      if (V) {
        q += 1.5 * Math.abs(Math.cos(a - across)) - (push ? 2.4 : 2.4) * head(a);
        const m = V.screen([x0 + Math.cos(a) * 5, y0 + 1.5, z0 + Math.sin(a) * 5]),
          b = V.screen([c[0], c[1] + 1.5, c[2]]),
          f = V.screen([c[0] + 6 * V.r[0], c[1] + 1.5, c[2] + 6 * V.r[2]]);
        if (m && b && f) q += 1.0 * clamp(Math.abs(m[0] - b[0]) / Math.abs(f[0] - b[0]), 0, 1.2);
        let hh = 0;
        for (const d of [2, 3.5, 5])
          hh += hide([x0 + Math.cos(a) * d, y0 + 0.3 + d * (push ? 0.25 : 0.4), z0 + Math.sin(a) * d]) / 3;
        q -= K.occ * hh;
      }
      lobes.push({ a, q });
    }
    lobes.sort((m, n) => n.q - m.q);
    const use = [];
    for (const l of lobes) if (use.length < 2 && use.every((q) => Math.cos(q.a - l.a) < 0.7)) use.push(l.a);
    const at = (a, e = 1, lift = 0.2) => {
      const x = x0 + Math.cos(a) * e,
        z = z0 + Math.sin(a) * e;
      return [x, Math.max(y0 - 0.4, Math.min(y0 + 0.6, gnd(x, z))) + lift, z];
    };
    use.forEach((a0, li) => {
      if (push) {
        const wk = (li ? 0.5 : 1) * (pad.kind === 'knuckle' ? K.fk : 1),
          np = Math.round(K.pn * str * wk * gain * carry),
          F = Q.fingers,
          ca = Math.cos(a0),
          sa = Math.sin(a0);
        const L = Array.from({ length: F }, (_, j) => {
          const x = ((j + R()) / F) * 2 - 1,
            b = clamp((li ? 0.3 : K.pe) + x * K.pw),
            sp2 = 1.1 - 0.45 * Math.max(0, x) + (R() - 0.5) * 0.3;
          return {
            a: a0 + gs() * 0.35,
            s: sp2,
            e: b,
            tn: R(),
            w: [ca * (2 + 2 * R()) + gs() * 0.6, 0.4 * R(), sa * (2 + 2 * R()) + gs() * 0.6],
          };
        });
        for (let i = 0; i < np; i++) {
          const f = L[i % F],
            u = 0.25 + 0.75 * R() ** 0.8,
            k = 2.0 + 0.6 * R();
          const a = f.a + gs() * 0.3 * Q.tightness,
            e = clamp(f.e + gs() * 0.1, 0.06, 0.7),
            v = k * reach * f.s * u * (0.5 + 0.5 * wk);
          puff(
            at(a, pad.halfWidth * Q.finesStart * (0.7 + 0.6 * R()), 0.3),
            vel(a, e, v),
            s.t + (1 - u) * 0.2 + R() * 0.06,
            (0.5 + K.ps * u) * (0.7 + 0.6 * R()) * grow,
            {
              k,
              life: K.pl * Q.finesLife,
              wt: Q.finesAlpha * K.pa * (1.2 - 0.45 * u) * (0.6 + 0.4 * str),
              tone: K.pt + 0.4 * u + 0.3 * (f.e / 0.7) + 0.15 * f.tn,
              sink: 0.5,
              w: [f.w[0] + gs() * 0.5, f.w[1] + gs() * 0.4, f.w[2] + gs() * 0.5],
            },
          );
        }
        const ng = Math.round(K.pg * str * wk * gain * carry * ek);
        for (let i = 0; i < ng; i++) {
          const f = L[i % F],
            u = 0.45 + 0.55 * R() ** 1.1,
            a = f.a + gs() * 0.32 * Q.tightness;
          const r = (0.04 + 0.08 * R() ** 2.5) * grow * K.gr * Q.gritSize;
          grit(
            at(a, pad.halfWidth, 0.15),
            vel(
              a,
              clamp(Q.pushElev + (f.e - K.pe) * 0.8 + gs() * 0.12 * Q.tightness, 0.25, 1.1),
              Math.min(Q.gritCap, vmax * Q.gritSpeed * (0.5 + 0.5 * f.s) * u * (0.6 + 0.4 * wk)) * VK,
            ),
            s.t + (1 - u) * 0.15 + R() * 0.04,
            r,
            {
              rest: Q.gritRest,
              max: Q.gritFlight * VK,
              k: clamp(0.012 / r, 0.2, 0.6) * Q.gritDrag,
              wt: 1.0,
              tone: Q.gritTone * (1.5 * K.pm * (0.5 * f.tn + 0.5 * u) + gs() * 0.25),
            },
          );
        }
        return;
      }
      const wide = 0.75,
        F = Q.fingers,
        wk = li ? 0.7 : 1,
        el = K.le;
      const fingers = Array.from({ length: F }, (_, j) => {
        const x = ((j + R()) / F) * 2 - 1;
        return {
          a: a0 + x * wide,
          s: (1 - 0.35 * x * x) * (0.7 + 0.4 * R()),
          e: el + 0.2 * (R() - 0.5),
          ge: Q.landElev + 0.15 * (R() - 0.5),
          tn: R(),
        };
      });
      const np = Math.round(Q.landFines * str * wk * gain);
      for (let i = 0; i < np; i++) {
        const f = fingers[i % F],
          u = 0.2 + 0.8 * R() ** 0.9,
          k = K.lk + 0.5 * R();
        const a = f.a + gs() * (0.2 - 0.1 * u) * 0.6,
          e = clamp(f.e + gs() * (0.16 - 0.06 * u) - 0.15 * (1 - u), 0.06, 0.8),
          v = k * reach * f.s * u * (0.6 + 0.4 * wk);
        if (head(a) > 0.25) continue;
        puff(
          at(a, pad.halfWidth * Q.finesStart * (0.7 + 0.5 * R()), 0.25),
          vel(a, e, v),
          s.t + (1 - u) * 0.18 + R() * 0.04,
          (0.7 - 0.25 * u) * (0.7 + 0.6 * R()) * grow,
          {
            k,
            life: (0.7 + 0.45 * rel) * Q.finesLife,
            wt: Q.finesAlpha * K.la * (1.0 - 0.3 * u) * (0.6 + 0.4 * str),
            tone: 0.6 * u + 0.3 * f.tn,
            sink: 0.8,
            w: [Math.cos(f.a) * 2, 0, Math.sin(f.a) * 2],
          },
        );
      }
      const ng = Math.round(Q.landGrit * str * wk * gain * ek);
      for (let i = 0; i < ng; i++) {
        const f = fingers[i % F],
          u = 0.45 + 0.55 * R() ** 1.2,
          a = a0 + (f.a - a0) * 1.2 + gs() * (0.16 - 0.08 * u) * Q.tightness,
          r = (0.035 + 0.06 * R() ** 2.5) * grow * Q.gritSize;
        grit(
          at(a, pad.halfWidth, 0.1),
          vel(
            a,
            clamp(f.ge + (u - 0.6) * 0.15 + gs() * 0.08 * Q.tightness, 0.6, 1.2),
            Math.min(Q.gritCap, vmax * Q.gritSpeed * f.s * u) * VK,
          ),
          s.t + (1 - u) * 0.15,
          r,
          {
            rest: Q.gritRest,
            max: Q.gritFlight * VK,
            k: clamp(0.012 / r, 0.2, 0.6) * Q.gritDrag,
            wt: 1.0,
            tone: Q.gritTone * (0.7 * f.tn + 0.35 * u + gs() * 0.25),
          },
        );
      }
    });
    if (!push) {
      const ns = Math.round(160 * str * gain),
        jets = Array.from({ length: 8 }, (_, j) => [out + (j / 7 - 0.5) * 3.4 + gs() * 0.2, 0.5 + 0.8 * R()]);
      for (let i = 0; i < ns; i++) {
        const [a0, k] = jets[i % 8],
          a = a0 + gs() * 0.12,
          u = 0.3 + 0.7 * R();
        if (head(a) > 0.1) continue;
        puff(
          at(a, 1 + R(), 0.35 + 0.3 * R()),
          vel(a, 0.08 + 0.15 * R(), (rel > 0.7 ? 24 : 14) * k * u * str),
          s.t + R() * 0.3,
          0.8 + 0.6 * R(),
          {
            k: 2.0,
            life: (0.8 + 0.6 * rel) * Q.finesLife,
            wt: 0.14 * str * (0.3 + k),
            tone: 0.25 + 0.45 * u,
            sink: 0.1,
          },
        );
      }
    }
    if (!push) continue;
    const nd = Math.round(220 * str * gain);
    for (let i = 0; i < nd && !full(); i++) {
      const dt = 0.02 + 0.35 * R() ** 1.5,
        t = s.t + dt;
      if (t > I.duration) break;
      const q = pad.track.at(t);
      if (!q || q[1] - gnd(q[0], q[2]) > 2) continue;
      const qs = Math.min(1, 5 / (Math.hypot(q[3], q[4], q[5]) || 1)) * (0.3 + 0.3 * R());
      const f = gs() * pad.halfLength,
        l = gs() * pad.halfWidth * 0.8,
        x = q[0] + q[12] * f - q[13] * l,
        z = q[2] + q[13] * f + q[12] * l,
        p = [x, Math.max(q[1], gnd(x, z)) + 0.1, z];
      if (i % 12 === 0) puff(p, [q[3] * qs, q[4] * qs, q[5] * qs], t, 0.45, { life: 0.7, wt: 0.22 });
      else grit(p, [q[3] * qs + gs() * 0.5, q[4] * qs, q[5] * qs + gs() * 0.5], t, undefined, { max: 0.7 });
    }
  }
  for (const s of I.strikes) {
    if (s.kind !== 'release' || s.gentle) continue;
    const pad = I.pads[s.pad];
    for (let t = s.t + 0.08; t < Math.min(I.duration, s.t + 2.5); t += 0.05) {
      const q = [...pad.track.at(t)],
        y = gnd(q[0], q[2]),
        hs = Math.hypot(q[3], q[5]);
      if (q[1] - y > 0.3 || hs < 1.2 || cover(q[0], q[2]) < 0.03) continue;
      const lim = Math.min(1, 6 / hs);
      puff([q[0], y + 0.4, q[2]], [q[3] * lim * 0.6, 1, q[5] * lim * 0.6], t, 0.6, { wt: 0.2 });
      for (let i = 0; i < 8 * gain; i++) {
        const l = gs() * pad.halfWidth,
          x = q[0] - q[13] * l,
          z = q[2] + q[12] * l,
          k = (0.3 + 0.5 * R()) * lim;
        grit([x, gnd(x, z) + 0.06, z], [q[3] * k + gs(), 1 + 2 * R(), q[5] * k + gs()], t + R() * 0.05, undefined, {
          max: 0.7,
        });
      }
    }
  }
  const tj = tail?.joints || I.tail?.joints,
    trad = I.tail?.radii;
  if (tj && trad && I.TO > I.TD) {
    const low = [],
      N = Math.min(15, trad.length);
    for (let t = Math.max(0.1, I.TD); t < Math.min(I.duration, I.TO + 0.6) && !full(); t += 0.1) {
      const A = [...tj.at(t - 0.1)],
        B = [...tj.at(t)];
      for (let g = 5; g < N; g++) {
        const i = g * 3,
          clr = B[i + 1] - gnd(B[i], B[i + 2]) - trad[g],
          vx = (B[i] - A[i]) * 10,
          vy = (B[i + 1] - A[i + 1]) * 10,
          vz = (B[i + 2] - A[i + 2]) * 10;
        const down = clr < 0.2,
          slap = down && low[g] === false && vy < -1;
        low[g] = down;
        if (!down || cover(B[i], B[i + 2]) < 0.05 || Math.hypot(vx, vz) > 12) continue;
        const ax = B[i] - B[i - 3],
          az = B[i + 2] - B[i - 1],
          al = Math.hypot(ax, az) || 1,
          nx = -az / al,
          nz = ax / al,
          lat = vx * nx + vz * nz;
        const v0 = slap ? Math.min(5, -vy * 1.5 + 1) : Math.abs(lat) > 1.5 ? Math.min(4, Math.abs(lat)) : 0;
        if (!v0) continue;
        for (let m = 0; m < (slap ? 10 : 2) * gain; m++) {
          const side = slap ? (m & 1 ? 1 : -1) : Math.sign(lat),
            u = R(),
            x = B[i] - ax * u + nx * side * (trad[g] + 0.2),
            z = B[i + 2] - az * u + nz * side * (trad[g] + 0.2),
            v = v0 * (0.5 + R()) * 1.6;
          puff(
            [x, gnd(x, z) + 0.4, z],
            [nx * side * v + vx * 0.3, 0.6 + v * 0.4, nz * side * v + vz * 0.3],
            t + R() * 0.1,
            0.7,
            { life: 1.2, wt: 0.18, tone: 0.55, sink: 0.2 },
          );
        }
      }
    }
  }
  const air = [0, 0, 0, 0];
  for (const W of I.strikes.length ? wind.washes : []) {
    if (
      !W.hit ||
      W.hitSpeed < 8 ||
      Math.hypot(W.hit[0] - c[0], W.hit[2] - c[2]) > 15 ||
      W.t + W.delay > I.duration ||
      W.t < I.TD - 1.2 ||
      W.t > (I.TO ?? 1e9) + 2
    )
      continue;
    const jets = Array.from({ length: 12 }, (_, j) => [((j + R()) / 12) * 6.2832, 0.5 + 0.7 * R()]);
    for (let i = 0; i < 160 * gain && !full(); i++) {
      const [a0, sw] = jets[i % 12],
        a = a0 + gs() * 0.08,
        d = 4 + 5 * R(),
        x = c[0] + Math.cos(a) * d,
        z = c[2] + Math.sin(a) * d;
      if (cover(x, z) < 0.04) continue;
      const V = phases.contact;
      if (V && W.t < I.TD + 3 && Math.cos(a - Math.atan2(V.p[2] - c[2], V.p[0] - c[0])) > 0.5) continue;
      const y = gnd(x, z),
        t = Math.max(first, W.t + W.delay) + (d / Math.max(6, W.hitSpeed)) * 0.6 + R() * 0.5;
      wind.wash(x, y + 0.5, z, Math.max(t, W.t + W.delay + 0.4), air);
      const u = Math.hypot(air[0], air[2]);
      const sp = clamp(u, 8, 16) * 0.55 * sw,
        dx = Math.cos(a),
        dz = Math.sin(a);
      puff([x, y + 0.5, z], [dx * sp, 0.8 + 1.2 * R(), dz * sp], t, 0.7 + 0.6 * R(), {
        k: 1.6,
        life: 1.4 * Q.finesLife,
        wt: 0.16,
        tone: sw - 0.4,
        sink: 0,
        w: [dx * 2.5, 0.1, dz * 2.5],
      });
    }
  }
  return {
    stretch: FS,
    grit: grain,
    puff,
    fly,
    trail(p, v, t0, r, T, wt, tone, k = 0.05) {
      if (count < cap && t0 > 0) put(p, v, t0, r, k, T, 0, wt, tone, ZERO, -2);
    },
    pour(x, z, ox, oz, t0, n, width = 1.6, dur = 0.6) {
      const jets = [gs(), gs(), gs()];
      for (let i = 0; i < n * gain && !full(); i++) {
        const j = i % 3,
          l = (jets[j] + gs() * 0.6) * width,
          d = R() * 0.9,
          px = x - oz * l + ox * d,
          pz = z + ox * l + oz * d,
          u = R(),
          v = 1.5 + 2.5 * R(),
          t = t0 + 0.1 + j * 0.15 + u * u * dur;
        const p = [px, Math.max(gnd(px, pz), gnd(x, z) - 0.5) + 0.25, pz];
        if (i % 5 === 0)
          puff(p, [ox * v * 0.8 + gs() * 1.2, 0.5, oz * v * 0.8 + gs() * 1.2], t, 0.6 + 0.6 * R(), {
            k: 1.2,
            life: 1.1,
            wt: 0.15,
            tone: 0.5,
            sink: 1.5 + 2.5 * R(),
            w: [ox, 0, oz],
          });
        else
          grit(p, [ox * v - oz * gs() * 1.0, 0.8 * R(), oz * v + ox * gs() * 1.0], t, 0.03 + 0.05 * R() ** 2, {
            max: 1.0,
            wt: 0.7,
          });
      }
    },
    done() {
      const idx = Array.from({ length: count }, (_, i) => i).sort(
        (a, b) => data[a * SPRAY_F + 3] - data[b * SPRAY_F + 3],
      );
      const out = new Float32Array(Math.max(1, count) * SPRAY_F),
        blocks = [],
        B = 512;
      for (let i = 0; i < count; i += B) {
        const blk = idx.slice(i, i + B).sort((a, b) => data[a * SPRAY_F + 19] - data[b * SPRAY_F + 19]);
        blk.forEach((j, q) => (idx[i + q] = j));
      }
      idx.forEach((j, i) => {
        for (let q = 0; q < SPRAY_F; q++) out[i * SPRAY_F + q] = data[j * SPRAY_F + q];
      });
      for (let i = 0; i < count; i += B) {
        let end = 0,
          beg = 1e9;
        const m = Math.min(B, count - i);
        for (let q = i; q < i + m; q++) {
          const k = q * SPRAY_F;
          beg = Math.min(beg, out[k + 3]);
          end = Math.max(end, out[k + 3] + out[k + 9] + out[k + 10] + (out[k + 19] > 0 ? out[k + 18] : 0));
        }
        blocks.push({ i, n: m, t0: beg, t1: end });
      }
      let peak = B;
      blocks.forEach((k, j) => {
        let lo = j;
        for (let q = 0; q < j; q++)
          if (blocks[q].t1 >= k.t0) {
            lo = q;
            break;
          }
        peak = Math.max(peak, k.i + k.n - blocks[lo].i);
      });
      return { data: out, count, blocks, center: c, peak };
    },
  };
}
const HOP = 0.35,
  HOP_UP = 0.22,
  ZERO = [0, 0, 0];

export const SPRAY_WGSL = /* wgsl */ `
struct ps_G { p: vec4f, v: vec4f, f: vec4f /**/, w: vec4f /**/, s: vec4f };
@in ro ps_g: array<ps_G>;
fn ps_fly(p: vec3f, v: vec3f, w: vec3f, k: f32, t: f32) -> vec3f { let vt = w - vec3f(0, ${(G / SS).toFixed(4)} / k, 0); return p + vt * t + (v - vt) * ((1.0 - exp(-k * t)) / k); }
fn ps_vel(v: vec3f, w: vec3f, k: f32, t: f32) -> vec3f { let vt = w - vec3f(0, ${(G / SS).toFixed(4)} / k, 0); return vt + (v - vt) * exp(-k * t); }
fn ps_at(g: ps_G, t: f32) -> vec3f {
  let a = max(t - g.p.w, 0.0);
  if (a <= g.f.y) { return ps_fly(g.p.xyz, g.v.xyz, g.w.yzw, g.f.x, a); }
  let q = ps_fly(g.p.xyz, g.v.xyz, g.w.yzw, g.f.x, g.f.y); let u = ps_vel(g.v.xyz, g.w.yzw, g.f.x, g.f.y);
  return ps_fly(q, vec3f(u.x * ${HOP}, abs(u.y) * ${HOP_UP}, u.z * ${HOP}), vec3f(0), g.f.x, min(a - g.f.y, g.f.z));
}
`;

const TUNE = {
  occ: 2.5,
  lr: 10,
  le: GRIT_TUNE.finesElev,
  lk: 2.5,
  la: 0.6,
  pv: 12,
  pr: 11.5,
  pn: GRIT_TUNE.pushFines,
  pw: 0.18,
  pe: GRIT_TUNE.pushFinesElev,
  ps: 0.25,
  pl: 1.15,
  pa: 0.62,
  pt: 0.17,
  pg: GRIT_TUNE.pushGrit,
  pm: 0.35,
  gr: 1.35,
  fk: 0.6,
};
