const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  len = (a) => Math.hypot(a[0], a[1], a[2]),
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  ss = (a, b, x) => {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  };
const xp = (M, b, p) => {
  const o = 16 * b;
  return [
    M[o] * p[0] + M[o + 4] * p[1] + M[o + 8] * p[2] + M[o + 12],
    M[o + 1] * p[0] + M[o + 5] * p[1] + M[o + 9] * p[2] + M[o + 13],
    M[o + 2] * p[0] + M[o + 6] * p[1] + M[o + 10] * p[2] + M[o + 14],
  ];
};

export const DEFAULTS = { gain: 1, grow: 1.0, thin: 0.9, swell: 0.14, maxS: 0.3, maxR: 0.2, jiggle: 0 };

export function boneScale(T, P, B, opt = {}) {
  const o = { ...DEFAULTS, ...(T.meta?.boneScale || {}), ...opt },
    I = Object.fromEntries(B.map((b, i) => [b.name, i])),
    has = (k) => T.ch.includes(k);
  const L = [];
  const add = (nm, child, grp, drop = 0, k = 1) => {
    const b = I[nm],
      c = I[child];
    if (b === undefined || c === undefined) return;
    const h = B[b].head,
      d = sub(B[c].head, h),
      l = len(d);
    if (l < 1e-4) return;
    L.push({ nm, b, c, grp, k, l, h, ax: d.map((v) => v / l), piv: [h[0], h[1] - drop, h[2]] });
  };
  add('pelvis', 'spine1', 'spine', 0.03, 0.8);
  add('spine1', 'spine2', 'spine', 0.03);
  add('spine2', 'spine3', 'spine', 0.035);
  add('spine3', 'chest', 'spine', 0.035);
  add('chest', 'neck1', 'spine', 0.03, 1);
  add('neck1', 'neck2', 'neck', 0.02);
  add('neck2', 'neck3', 'neck', 0.015);
  add('neck3', 'head', 'neck', 0.01, 0.8);
  for (let i = 1; i < 8; i++) add('tail' + i, 'tail' + (i + 1), 'tail');
  for (const g of ['FR', 'FL']) {
    add(g + '_hum', g + '_rad', g, 0, 0.7);
    add(g + '_rad', g + '_mc', g, 0, 0.6);
    add(g + '_mc', g + '_toe', g, 0, 0.5);
  }
  for (const g of ['HR', 'HL']) {
    add(g + '_fem', g + '_tib', g, 0, 0.8);
    add(g + '_tib', g + '_mt', g, 0, 0.6);
    add(g + '_mt', g + '_toe', g, 0, 0.5);
  }
  {
    const b = I.tail8;
    if (b !== undefined) {
      const h = B[b].head,
        d = sub(B[b].tail, h),
        l = len(d);
      L.push({
        nm: 'tail8',
        b,
        c: -1,
        grp: 'tail',
        k: 1,
        l,
        h,
        ax: d.map((v) => v / l),
        piv: h,
        follow: L.findIndex((e) => e.nm === 'tail7'),
      });
    }
  }
  for (const g of ['FR', 'FL']) {
    const b = I[g + '_scap'];
    if (b !== undefined)
      L.push({
        nm: g + '_scap',
        b,
        c: -1,
        grp: 'spine',
        k: 1,
        l: 1,
        h: B[I.chest].head,
        ax: [1, 0, 0],
        piv: [B[I.chest].head[0], B[I.chest].head[1] - 0.03, 0],
        follow: L.findIndex((e) => e.nm === 'chest'),
        radialOnly: true,
      });
  }
  const hz = 60,
    n = Math.max(2, Math.round(((T.n - 1) / T.hz) * hz) + 1),
    N = L.length,
    S = new Float32Array(n * N),
    R = new Float32Array(n * N);
  const J = L.map((e, j) => j).filter((j) => L[j].c >= 0 && (L[j].grp === 'spine' || L[j].nm === 'neck1')),
    W = J.map(() => new Float32Array(3 * n));
  const chans = L.map((e) => {
    const keys = [e.nm, e.grp, ...(/^[FH][LR]$/.test(e.grp) ? ['legs'] : [])];
    return { s: keys.map((k) => 'pf:s.' + k).filter(has), g: keys.map((k) => 'pf:g.' + k).filter(has) };
  });
  const legs = ['HR', 'HL', 'FR', 'FL'].map((g) => {
    const f = g[0] === 'F',
      a = I[g + (f ? '_hum' : '_fem')],
      t = I[g + '_toe'];
    return { g, a, t, f, r: len(sub(B[t].head, B[a].head)), ext: new Float32Array(n), w: new Float32Array(n) };
  });
  const pf = new Float32Array(n),
    shk = new Float32Array(n),
    M = new Float32Array(16 * B.length);
  let rigged = 0;
  const mo = { ...(T.meta?.beats?.moments || {}), ...(T.meta?.moments || {}) };
  for (let i = 0; i < n; i++) {
    const t = T.t0 + i / hz;
    P.matrices(t, M);
    pf[i] = has('pf:stretch') ? clamp(P.chan(t, 'pf:stretch'), -1.5, 1.5) : 0;
    shk[i] = Math.max(
      clamp(P.chan(t, 'shake'), 0, 1),
      mo.shakeStart !== undefined && mo.shakeStop !== undefined
        ? ss(mo.shakeStart - 0.1, mo.shakeStart, t) * ss(mo.shakeStop + 0.2, mo.shakeStop, t)
        : 0,
    );
    L.forEach((e, j) => {
      let s =
        e.c >= 0
          ? len(sub(xp(M, e.c, B[e.c].head), xp(M, e.b, e.h))) / e.l - 1
          : e.follow >= 0
            ? S[i * N + e.follow]
            : 0;
      if (Math.abs(s) < 0.004) s = 0;
      S[i * N + j] = s;
      if (e.grp === 'spine') rigged = Math.max(rigged, Math.abs(s));
    });
    J.forEach((j, q) => {
      const e = L[j],
        c = xp(M, e.b, [e.h[0] + 0.03, e.h[1] - 0.08, 0]);
      W[q].set(c, 3 * i);
    });
    for (const g of legs) {
      g.ext[i] = len(sub(xp(M, g.t, B[g.t].head), xp(M, g.a, B[g.a].head))) / g.r;
      g.w[i] = clamp(P.chan(t, 'w:' + g.g), 0, 1);
    }
  }
  const sm = (a, sec) => {
    const r = Math.max(1, Math.round(sec * hz));
    let x = Float32Array.from(a);
    for (let p = 0; p < 2; p++) {
      const y = new Float32Array(n);
      let acc = 0;
      const g = (i) => x[clamp(i, 0, n - 1)];
      for (let i = -r; i <= r; i++) acc += g(i);
      for (let i = 0; i < n; i++) {
        y[i] = acc / (2 * r + 1);
        acc += g(i + r + 1) - g(i - r);
      }
      x = y;
    }
    return x;
  };
  const swell = {},
    sw = ['pf:swell', 'pf:thigh', 'pf:thighs', 'pf:load'].find(has),
    ef = ['effort', 'strain', 'pf:effort'].find(has);
  for (const g of legs) {
    const sorted = Array.from(g.ext).sort((a, b) => a - b),
      ref = clamp(sorted[Math.floor(n * 0.7)], 0.85, 1.05);
    const raw = Float32Array.from(g.ext, (e, i) => (sw && !g.f ? clamp(P.chan(T.t0 + i / hz, sw), 0, 1.5) : 0));
    swell[g.g] = sm(raw, 0.05);
  }
  const usePf = false;
  const col = new Float32Array(n),
    cols = L.map((e, j) => {
      for (let i = 0; i < n; i++) col[i] = S[i * N + j];
      return sm(col, 0.015);
    });
  const chain = L.map((e, j) => j).filter((j) => (L[j].grp === 'spine' || L[j].grp === 'neck') && L[j].c >= 0);
  const H = new Float32Array(n * N * 2);
  if (o.jiggle > 0 && J.length) {
    const acc = J.map(() => [new Float32Array(n), new Float32Array(n)]);
    const vel = J.map((j, q) =>
      [0, 1, 2].map((k) =>
        sm(
          Float32Array.from({ length: n }, (_, i) => {
            const a = Math.max(0, i - 1),
              b = Math.min(n - 1, i + 1);
            return clamp(((W[q][3 * b + k] - W[q][3 * a + k]) * hz) / Math.max(1, b - a), -12, 12);
          }),
          0.02,
        ),
      ),
    );
    const aw = vel.map((v) =>
      v.map((a) =>
        Float32Array.from(a, (_, i) => {
          const p = Math.max(0, i - 2),
            q = Math.min(n - 1, i + 2);
          return ((a[q] - a[p]) * hz) / Math.max(1, q - p);
        }),
      ),
    );
    for (let i = 0; i < n; i++) {
      P.matrices(T.t0 + i / hz, M);
      J.forEach((j, q) => {
        const m = 16 * L[j].b,
          a = [aw[q][0][i], aw[q][1][i] + 9.81, aw[q][2][i]];
        acc[q][0][i] = clamp(M[m] * a[0] + M[m + 1] * a[1] + M[m + 2] * a[2], -60, 60);
        acc[q][1][i] = clamp(M[m + 8] * a[0] + M[m + 9] * a[1] + M[m + 10] * a[2], -60, 60);
      });
    }
    for (let d = 0; d < 2; d++) {
      const F = acc.map((a) => {
          const lo = sm(a[d], 0.3);
          return a[d].map((v, i) => v - lo[i]);
        }),
        x = new Float64Array(J.length),
        v = new Float64Array(J.length),
        dt = 1 / hz / 6;
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < 6; k++) {
          for (let q = 0; q < J.length; q++) {
            const w = 2 * Math.PI * (3.6 + 0.15 * q),
              K_ = w * w,
              kc = 0.5 * K_;
            let f = -K_ * x[q] - F[q][i],
              kk = K_;
            if (q > 0) {
              f += kc * (x[q - 1] - x[q]);
              kk += kc;
            }
            if (q < J.length - 1) {
              f += kc * (x[q + 1] - x[q]);
              kk += kc;
            }
            v[q] = (v[q] + dt * f) / (1 + dt * 2 * 0.4 * w + dt * dt * kk);
          }
          for (let q = 0; q < J.length; q++) x[q] += dt * v[q];
        }
        for (let q = 0; q < J.length; q++) {
          const e = L[J[q]],
            g = (e.nm === 'pelvis' || e.nm === 'neck1' ? 0.5 : 1) * (1 - 0.8 * shk[i]);
          H[2 * (i * N + J[q]) + d] = 0.32 * Math.tanh((x[q] / 0.02) * o.jiggle) * g;
        }
      }
    }
    L.forEach((e, j) => {
      if (e.radialOnly && e.follow >= 0)
        for (let i = 0; i < n; i++)
          for (let d = 0; d < 2; d++) H[2 * (i * N + j) + d] = 0.6 * H[2 * (i * N + e.follow) + d];
    });
  }
  let any = o.jiggle > 0;
  for (let i = 0; i < n; i++) {
    const t = T.t0 + i / hz,
      p = pf[i] >= 0 ? 0.2 * pf[i] : 0.15 * pf[i],
      gg = has('pf:girth') ? P.chan(t, 'pf:girth') : 0;
    const avg = {};
    for (let q = 0; q < chain.length; q++) {
      const j = chain[q],
        a = cols[chain[Math.max(0, q - 1)]][i],
        c = cols[chain[Math.min(chain.length - 1, q + 1)]][i];
      avg[j] = 0.5 * cols[j][i] + 0.25 * (a + c);
    }
    L.forEach((e, j) => {
      let s = clamp(cols[j][i], -o.maxS, o.maxS),
        x = 0,
        gx = 0;
      for (const k of chans[j].s) x += P.chan(t, k);
      for (const k of chans[j].g) gx += P.chan(t, k);
      let d = avg[j] ?? (e.follow >= 0 ? (avg[e.follow] ?? cols[e.follow][i]) : s);
      d = clamp(d + x, -o.maxS, o.maxS);
      if (usePf) d += e.grp === 'spine' ? p : e.grp === 'neck' ? 0.6 * p : 0;
      let r = 1 / Math.sqrt(1 + d) - 1;
      r *= (r > 0 ? o.grow : o.thin) * e.k * (1 - 0.5 * shk[i]);
      if (e.grp === 'spine') r += gg;
      if (/_fem$/.test(e.nm)) r += o.swell * swell[e.grp][i];
      else if (/_hum$/.test(e.nm)) r += 0.5 * o.swell * swell[e.grp][i];
      else if (/_tib$/.test(e.nm)) r += 0.4 * o.swell * swell[e.grp][i];
      r = clamp((r + gx) * o.gain, -o.maxR, o.maxR);
      const ax = e.radialOnly ? 0 : clamp((s + x) * o.gain, -o.maxS, o.maxS);
      S[i * N + j] = ax;
      R[i * N + j] = r;
      if (Math.abs(ax) > 0.01 || Math.abs(r) > 0.01) any = true;
    });
  }
  return {
    any,
    rigged,
    list: L,
    at(t) {
      const f = clamp((t - T.t0) * hz, 0, n - 1.0001),
        i = Math.floor(f),
        u = f - i;
      return L.map((e, j) => [
        S[i * N + j] + (S[(i + 1) * N + j] - S[i * N + j]) * u,
        R[i * N + j] + (R[(i + 1) * N + j] - R[i * N + j]) * u,
      ]);
    },
    apply(t, M) {
      if (!any) return M;
      const f = clamp((t - T.t0) * hz, 0, n - 1.0001),
        i = Math.floor(f),
        u = f - i;
      for (let j = 0; j < N; j++) {
        const q = i * N + j,
          s = S[q] + (S[q + N] - S[q]) * u,
          r = R[q] + (R[q + N] - R[q]) * u,
          hx = H[2 * q] + (H[2 * (q + N)] - H[2 * q]) * u,
          hz_ = H[2 * q + 1] + (H[2 * (q + N) + 1] - H[2 * q + 1]) * u;
        if (Math.abs(s) + Math.abs(r) + Math.abs(hx) + Math.abs(hz_) < 1e-4) continue;
        const e = L[j],
          a = e.ax,
          A = new Array(9),
          sa = 1 + s,
          sr = 1 + r;
        for (let c = 0; c < 3; c++)
          for (let w = 0; w < 3; w++) A[3 * c + w] = (c === w ? sr : 0) + (sa - sr) * a[c] * a[w];
        if (e.grp === 'spine') {
          const q_ = 1 + 0.35 * r;
          A[8] *= q_;
          A[4] /= q_;
        }
        const ph = dot(sub(e.piv, e.h), a),
          pv = [0, 1, 2].map((k) => e.piv[k] - ph * a[k]);
        const off = [0, 1, 2].map((w) => pv[w] - (A[w] * pv[0] + A[3 + w] * pv[1] + A[6 + w] * pv[2]));
        if (hx || hz_) {
          A[3] -= hx;
          A[5] -= hz_;
          off[0] += hx * e.h[1];
          off[2] += hz_ * e.h[1];
        }
        const m = 16 * e.b,
          O = M.slice(m, m + 16);
        for (let w = 0; w < 3; w++) {
          for (let c = 0; c < 3; c++)
            M[m + 4 * c + w] = O[w] * A[3 * c] + O[4 + w] * A[3 * c + 1] + O[8 + w] * A[3 * c + 2];
          M[m + 12 + w] = O[12 + w] + O[w] * off[0] + O[4 + w] * off[1] + O[8 + w] * off[2];
        }
      }
      return M;
    },
  };
}
