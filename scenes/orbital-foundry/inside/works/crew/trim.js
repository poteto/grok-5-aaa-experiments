import { Locator } from './surf.js';
import { Geo, spline } from './geo.js';
import { LEN, SIDES } from './rig.js';
import { TORSO, ARM, LEG, HEM, BAND, torsoRaw as torsoAt, limbAt, limbR, collarY } from './body.js';
import { beginSeams, addSeam, RAD, UV_STEP, CUFF } from './folds.js';
import { add, sub, mul, mad, dot, cross, len, norm, mix, perp, clamp, lerp, smooth, TAU } from './util.js';
export function trim(B, lod, o = {}) {
  const has = new Set(o.gear || []);
  const { S, g, first, frames, cloth } = B;
  const record = beginSeams(lod);
  const N = S.normals();
  const F = { v: [], t: [], b: [], o: [] };
  const locs = {
    body: new Locator(S.P, S.T, 0.03, (t) => S.G[t] !== ARM),
    L: new Locator(S.P, S.T, 0.03, (t) => S.G[t] === ARM && S.P[S.T[t * 3] * 3] > 0),
    R: new Locator(S.P, S.T, 0.03, (t) => S.G[t] === ARM && S.P[S.T[t * 3] * 3] < 0),
  };
  const hit = (loc, p) => {
    const h = loc.find(p);
    if (!h) return null;
    const t = [S.T[h.t], S.T[h.t + 1], S.T[h.t + 2]],
      n = [0, 0, 0];
    for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) n[c] += N[t[k] * 3 + c] * h.b[k];
    return { t, tri: h.t / 3, b: h.b, p: h.p, n: norm(n) };
  };
  const put = (h, off, u, v, ao = 1, e = 0, f = 0) => {
    let p = mad(h.p, h.n, off);
    if (e || f) {
      const tx = norm(perp(sub(S.p(h.t[1]), S.p(h.t[0])), h.n)),
        bx = cross(h.n, tx);
      p = mad(mad(p, tx, e), bx, f);
    }
    const k = h.b[0] > h.b[1] ? (h.b[0] > h.b[2] ? 0 : 2) : h.b[1] > h.b[2] ? 1 : 2;
    const id = g.v(p, u, v, { ao, m: 0.2, w: g.W[first[h.t[k]]] });
    F.v.push(id);
    F.t.push(first[h.t[0]], first[h.t[1]], first[h.t[2]]);
    F.b.push(...h.b);
    F.o.push(off, e, f);
    return id;
  };
  const quad = (mat, a, b, c, d, n) => {
    const fn = cross(sub(g.p(c), g.p(a)), sub(g.p(d), g.p(b)));
    if (dot(fn, n) >= 0) g.quad(mat, a, b, c, d);
    else g.quad(mat, a, d, c, b);
  };
  const Q = lod ? 2 : 1;
  const resample = (pts, step, closed) => {
    const P = closed ? [...pts, pts[0]] : pts,
      L = [0];
    for (let i = 1; i < P.length; i++) L.push(L[i - 1] + len(sub(P[i], P[i - 1])));
    const tot = L[L.length - 1],
      m = Math.max(2, Math.ceil(tot / (step * Q))),
      out = [];
    let j = 0;
    for (let i = 0; i <= m; i++) {
      const s = (tot * i) / m;
      while (j < P.length - 2 && L[j + 1] < s) j++;
      out.push(mix(P[j], P[j + 1], clamp((s - L[j]) / (L[j + 1] - L[j] || 1))));
    }
    return out;
  };
  /* 
                                                                                                              
   */
  const strip = (mat, loc, pts, sec, o = {}) => {
    const R = resample(pts, o.step || 0.02, o.closed);
    let H = R.map((p) => hit(loc, p));
    if (H.some((h) => !h)) return;
    for (let it = 0; it < 2; it++)
      H = H.map((h, i) =>
        i === 0 || i === H.length - 1 ? h : hit(loc, mix(h.p, mix(H[i - 1].p, H[i + 1].p, 0.5), 0.5)),
      );
    const m = H.length,
      rows = [];
    let s = 0;
    const wide = o.wide ?? Math.abs(sec[0][0]) > 0.006;
    for (let i = 0; i < m; i++) {
      const h = H[i];
      let a = H[Math.max(0, i - 1)].p,
        b = H[Math.min(m - 1, i + 1)].p;
      if (o.closed && (i === 0 || i === m - 1)) {
        a = H[m - 2].p;
        b = H[1].p;
      }
      if (i) s += len(sub(h.p, H[i - 1].p));
      const T = norm(sub(b, a)),
        X = norm(cross(T, h.n));
      const t = i / (m - 1),
        taper = o.taper ? smooth(0, o.taper, Math.min(t, 1 - t)) * 0.7 + 0.3 : 1;
      const row = sec.map(([x, y, ao], k) => {
        const lift = (o.lift || 0) + y * (o.taper ? taper : 1);
        if (wide) {
          const q = hit(loc, mad(h.p, X, x * taper)) || h;
          return put(q, lift, x + 0.1, s, ao ?? 1);
        }
        const tx = norm(perp(sub(S.p(h.t[1]), S.p(h.t[0])), h.n)),
          bx = cross(h.n, tx);
        return put(h, lift, x + 0.1, s, ao ?? 1, dot(X, tx) * x * taper, dot(X, bx) * x * taper);
      });
      rows.push(row);
    }
    for (let i = 0; i < m - 1; i++)
      for (let k = 0; k < sec.length - 1; k++) {
        const mt = typeof mat === 'function' ? mat(k, i) : mat;
        quad(mt, rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k], H[i].n);
      }
    return H;
  };
  const pipe = (loc, pts, o = {}) => {
    const w = (o.w || 0.0032) * (lod ? 1.8 : 1),
      h = (o.h || 0.0022) + 0.0012;
    return strip(
      o.mat || 'seam',
      loc,
      pts,
      lod
        ? [
            [-w, 0.0015],
            [w, 0.0015],
          ]
        : [
            [-w, 0.0006],
            [0, h],
            [w, 0.0006],
          ],
      o,
    );
  };
  /* 
                                                                                              
                                                                                    
   */
  const layer = (loc, pts, sec, o = {}) => {
    const R = resample(pts, o.step || 0.014, o.closed);
    let H = R.map((p) => hit(loc, p));
    if (H.some((h) => !h)) return null;
    for (let it = 0; it < 2; it++)
      H = H.map((h, i) =>
        i === 0 || i === H.length - 1 ? h : hit(loc, mix(h.p, mix(H[i - 1].p, H[i + 1].p, 0.5), 0.5)),
      );
    const m = H.length,
      C = H.map((h) => cloth(h.tri, h.p)),
      X = [];
    for (let i = 0; i < m; i++) {
      let a = H[Math.max(0, i - 1)].p,
        b = H[Math.min(m - 1, i + 1)].p;
      if (o.closed && (i === 0 || i === m - 1)) {
        a = H[m - 2].p;
        b = H[1].p;
      }
      X.push(norm(cross(norm(sub(b, a)), H[i].n)));
    }
    const side = {},
      runs = [];
    for (let i = 0; i < m; i++) {
      const r = C[i][0];
      if (!runs.length || runs[runs.length - 1].r !== r) runs.push({ r, pts: [] });
      runs[runs.length - 1].pts.push([C[i][1], C[i][2]]);
      if (side[r] == null && i > 0 && i < m - 1 && C[i - 1][0] === r && C[i + 1][0] === r) {
        const q = hit(loc, mad(H[i].p, X[i], 0.01)),
          c = q && cloth(q.tri, q.p);
        if (c && c[0] === r) {
          const wr = (t) => Math.atan2(Math.sin(t), Math.cos(t));
          const ds = Math.abs(C[i + 1][1] - C[i - 1][1]),
            dt = Math.abs(wr(C[i + 1][2] - C[i - 1][2])) * RAD[r];
          side[r] = (dt > ds ? c[1] - C[i][1] : wr(c[2] - C[i][2])) >= 0 ? 1 : -1;
        }
      }
    }
    let sg = o.flip ? -1 : 1;
    if (o.lap) {
      const main = runs.reduce((a, b) => (b.pts.length > a.pts.length ? b : a)).r;
      if (side[main] != null && side[main] !== o.lap) {
        sg = -1;
        for (const r in side) side[r] = -side[r];
      }
    }
    if (record && o.seam !== false)
      for (const run of runs)
        if (run.pts.length > 3)
          addSeam(run.r, run.pts, {
            lap: o.lap ?? side[run.r] ?? 1,
            full: !!o.closed,
            cut: o.cut ?? !(o.only != null && run.r !== o.only),
          });
    if (lod || !sec) return H;
    let prev = null,
      ref = null;
    for (let i = 0; i < m; i++) {
      const h = H[i],
        r = C[i][0],
        t = i / (m - 1),
        tp = o.closed ? 1 : 0.25 + 0.75 * smooth(0, 0.05, Math.min(t, 1 - t));
      if (!ref || ref[0] !== r) {
        ref = [r, C[i][2]];
        prev = null;
      }
      const row = sec.map(([x, y, ao]) => {
        const q = hit(loc, mad(h.p, X[i], x * sg)) || h,
          c = cloth(q.tri, q.p);
        let s = c[1],
          th = c[2];
        if (c[0] !== r) {
          s = C[i][1];
          th = C[i][2];
        }
        th = ref[1] + Math.atan2(Math.sin(th - ref[1]), Math.cos(th - ref[1]));
        return put(q, y * tp, th * RAD[r], s + UV_STEP * (r + 1), ao ?? 1);
      });
      ref[1] = ref[1] + Math.atan2(Math.sin(C[i][2] - ref[1]), Math.cos(C[i][2] - ref[1]));
      if (prev) for (let k = 0; k < sec.length - 1; k++) quad(C[i][3], prev[k], prev[k + 1], row[k + 1], row[k], h.n);
      prev = row;
    }
    return H;
  };
  const fell = (loc, pts, o = {}) => {
    const w = o.w || 0.011,
      h = o.h || 0.0018;
    if (lod) {
      layer(loc, pts, null, o);
      return pipe(loc, pts, { ...o, mat: 'stitch', w: 0.002 });
    }
    return layer(
      loc,
      pts,
      [
        [0, -0.0006, 0.6],
        [0.0012, h * 0.85, 0.9],
        [0.003, h],
        [w * 0.7, h * 0.8],
        [w, 0.0002],
      ],
      o,
    );
  };
  const cuff = (loc, at, a0, a1, h = 0.0028) => {
    const mid = (a0 + a1) / 2,
      hw = (a1 - a0) / 2;
    layer(
      loc,
      ring((t) => at(a0, t), 40),
      null,
      { closed: true, step: 0.02, lap: 1 },
    );
    if (lod) return;
    const h0 = hit(loc, at(mid, 0)),
      h1 = hit(loc, at(mid, 0.1)),
      h2 = hit(loc, at(a1, 0));
    if (!h0 || !h1 || !h2) return;
    const flip = dot(cross(sub(h1.p, h0.p), h0.n), sub(h2.p, h0.p)) < 0;
    layer(
      loc,
      ring((t) => at(mid, t), 48),
      [
        [-hw, -0.0008, 0.6],
        [-hw + 0.0015, h * 0.9, 0.9],
        [-hw + 0.004, h],
        [0, h * 1.1],
        [hw - 0.004, h],
        [hw - 0.0015, h * 0.9, 0.9],
        [hw, -0.0008, 0.6],
      ],
      { closed: true, step: 0.012, seam: false, flip },
    );
  };
  const band = (mat, loc, pts, w, h, o = {}) =>
    strip(
      mat,
      loc,
      pts,
      lod
        ? [
            [-w, h],
            [w, h],
          ]
        : [
            [-w, -0.001, 0.7],
            [-w * 0.94, h],
            [0, h * 1.08],
            [w * 0.94, h],
            [w, -0.001, 0.7],
          ],
      { wide: true, ...o },
    );
  const zip = (loc, pts, o = {}) => {
    if (lod) return pipe(loc, pts, { mat: 'zip', w: 0.004 });
    return strip(
      (k) => (k === 2 ? 'suitZip' : 'suitZipTape'),
      loc,
      pts,
      [
        [-0.011, -0.0005, 0.8],
        [-0.009, 0.0022],
        [-0.004, 0.0026],
        [0.004, 0.0026],
        [0.009, 0.0022],
        [0.011, -0.0005, 0.8],
      ],
      { wide: true, step: 0.015, ...o },
    );
  };
  /*                                                                                                              */
  const fit = (loc, p, up, build, lift = 0) => {
    const h = hit(loc, p);
    if (!h) return;
    const Y = h.n,
      Z = norm(perp(up, Y)),
      X = cross(Y, Z);
    const tx = norm(perp(sub(S.p(h.t[1]), S.p(h.t[0])), Y)),
      bx = cross(Y, tx);
    const G = new Geo();
    build(G);
    const base = g.n;
    for (let i = 0; i < G.n; i++) {
      const q = G.p(i),
        w = add(add(mul(X, q[0]), mul(Y, q[1] + lift)), mul(Z, q[2]));
      put(h, dot(w, Y), G.U[i * 2], G.U[i * 2 + 1], G.A[i], dot(w, tx) || 1e-7, dot(w, bx));
    }
    for (let i = 0; i < G.n; i++) g.weld[base + i] = base + G.weld[i];
    for (const [m, I] of G.F)
      for (let i = 0; i < I.length; i += 3) g.tri(m, base + I[i], base + I[i + 1], base + I[i + 2]);
  };
  const pull = (G) => {
    G.rbox('suitMetal', [0, 0.004, 0], [0.006, 0.004, 0.009], { nu: 8, nv: 4 });
    G.rbox('accent', [0, 0.005, -0.022], [0.005, 0.002, 0.014], { nu: 8, nv: 4 });
  };
  const front = (x, y) => [x, y, torsoFront(x, y, 1)],
    back = (x, y) => [x, y, torsoFront(x, y, -1)];
  const curve = (pts, n = 24) => spline(pts, n);
  const ring = (fn, n = 48, a0 = 0, a1 = TAU) =>
    Array.from({ length: n + (a1 - a0 < TAU - 1e-6 ? 1 : 0) }, (_, i) => fn(a0 + ((a1 - a0) * i) / n));
  const along = (fn, a0, a1, n = 16) => Array.from({ length: n + 1 }, (_, i) => fn(lerp(a0, a1, i / n)));
  const body = locs.body;
  band(
    'suitDark',
    body,
    [
      [-0.118, 1.475],
      [-0.062, 1.392],
      [0.062, 1.392],
      [0.118, 1.475],
    ].map(([x, y]) => front(x, y)),
    0.007,
    0.0025,
    { step: 0.012, taper: 0.08 },
  );
  for (const [s, sg] of SIDES) {
    const X = (x) => x * sg;
    const fs = curve(
      [
        front(X(0.165), 1.5),
        front(X(0.14), 1.44),
        front(X(0.118), 1.36),
        front(X(0.112), 1.22),
        front(X(0.115), 1.1),
        front(X(0.118), HEM + 0.004),
      ],
      30,
    );
    const bs = curve(
      [back(X(0.165), 1.5), back(X(0.13), 1.4), back(X(0.1), 1.25), back(X(0.105), 1.1), back(X(0.11), HEM + 0.004)],
      30,
    );
    for (const [c, l] of [
      [fs, -sg],
      [bs, sg],
    ]) {
      if (!lod) pipe(body, c, { step: 0.012, mat: 'cord', w: 0.0026, h: 0.002 });
      fell(body, c, { lap: l });
    }
    pipe(body, curve([front(X(0.165), 1.5), [X(0.17), 1.53, -0.012], back(X(0.165), 1.5)], 12), {
      mat: 'cord',
      w: 0.0026,
    });
  }
  {
    const c = curve([back(-0.14, 1.43), back(0, 1.4), back(0.14, 1.43)], 20);
    if (!lod) pipe(body, c, { mat: 'cord', w: 0.0026, h: 0.002 });
    fell(body, c, { lap: -1 });
  }
  layer(
    body,
    ring((t) => torsoAt(t, HEM + BAND + 0.002), 64),
    null,
    { closed: true, step: 0.03, lap: -1 },
  );
  if (!lod)
    pipe(
      body,
      ring((t) => torsoAt(t, HEM + 0.004), 64),
      { closed: true, w: 0.0035, h: 0.0018, mat: 'cord', step: 0.02 },
    );
  else
    pipe(
      body,
      ring((t) => torsoAt(t, HEM + BAND + 0.002), 64),
      { closed: true, w: 0.0022, mat: 'piping', step: 0.03 },
    );
  const by = 1.012;
  if (!has.has('belt')) {
    band(
      'strapLight',
      body,
      ring((t) => torsoAt(t, by), 64),
      0.012,
      0.004,
      { closed: true, step: 0.025 },
    );
    if (!lod) {
      for (const sg of [1, -1]) {
        fit(
          body,
          torsoAt(sg * 1.15, by),
          [0, 1, 0],
          (G) => {
            G.rbox('strap', [0, 0.004, 0], [0.014, 0.004, 0.022], { nu: 8, nv: 4 });
            G.tube(
              'metal',
              [
                [-0.016, 0.01, 0.0],
                [-0.018, 0.012, -0.02],
                [0, 0.013, -0.034],
                [0.018, 0.012, -0.02],
                [0.016, 0.01, 0.0],
              ],
              0.0035,
              6,
            );
          },
          0.003,
        );
        for (const t of [0.45, 2.3])
          fit(
            body,
            torsoAt(sg * t, by),
            [0, 1, 0],
            (G) => G.rbox('strap', [0, 0.003, 0], [0.007, 0.004, 0.018], { nu: 8, nv: 4 }),
            0.002,
          );
      }
    }
  }
  if (!lod) {
    const zp = along((u) => torsoAt(lerp(1.9, 4.3, u), lerp(1.2, 1.08, u)), 0, 1, 24);
    zip(body, zp);
    fit(body, zp[2], sub(zp[0], zp[4]), pull);
  }
  for (const [s, sg] of SIDES) {
    const FA = frames['arm' + s],
      FL = frames['leg' + s],
      A = locs[s];
    const arm = (a, t) => limbAt(FA, 'arm', a, t),
      leg = (a, t) => limbAt(FL, 'leg', a, t);
    pipe(
      A,
      ring((t) => arm(0.012, t), 40),
      { closed: true, step: 0.018, mat: 'cord', w: 0.0028 },
    );
    if (!has.has('band'))
      band(
        'strapLight',
        A,
        ring((t) => arm(0.156, t), 40),
        0.007,
        0.003,
        { closed: true, step: 0.018 },
      );
    fell(
      A,
      along((a) => arm(a, 1.75 + 0.2 * smooth(0.2, 0.5, a)), 0.17, CUFF.arm[0] + 0.004),
      { w: 0.009, lap: -1 },
    );
    cuff(A, arm, CUFF.arm[0], CUFF.arm[1]);
    const fz = along((u) => arm(lerp(0.365, 0.445, u), lerp(0.25, 0.45, u)), 0, 1, 10);
    zip(A, fz);
    if (!lod) fit(A, fz[9], sub(fz[10], fz[8]), pull);
    const k0 = LEN.thigh;
    fell(
      body,
      curve(
        [
          front(sg * 0.118, HEM - 0.006),
          front(sg * 0.125, 0.925),
          leg(0.12, 0.42),
          leg(0.24, 0.62),
          leg(k0 - 0.05, 0.78),
          leg(CUFF.leg[0] + 0.004, 0.8),
        ],
        30,
      ),
      { lap: -1, only: sg > 0 ? 3 : 4 },
    );
    fell(
      body,
      curve(
        [
          back(sg * 0.11, HEM - 0.006),
          back(sg * 0.115, 0.92),
          leg(0.14, Math.PI - 0.2),
          leg(k0 - 0.1, Math.PI - 0.5),
          leg(CUFF.leg[0] + 0.004, Math.PI - 0.7),
        ],
        30,
      ),
      { lap: 1, only: sg > 0 ? 3 : 4 },
    );
    cuff(body, leg, CUFF.leg[0], CUFF.leg[1], 0.0032);
  }
  return F;
}
function torsoFront(x, y, side) {
  let lo = 0,
    hi = Math.PI / 2;
  const ax = Math.abs(x);
  for (let i = 0; i < 18; i++) {
    const m = (lo + hi) / 2,
      p = torsoAt(side > 0 ? m : Math.PI - m, y);
    if (p[0] < ax) lo = m;
    else hi = m;
  }
  const m = (lo + hi) / 2;
  return torsoAt(side > 0 ? m : Math.PI - m, y)[2];
}
