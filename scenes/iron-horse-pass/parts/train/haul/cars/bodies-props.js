//
import * as B from './bodies-kit.js';
const {
  S,
  K,
  MOVE,
  moving,
  iron,
  bx,
  wbox,
  rod,
  lerp,
  lerp3,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  dot,
  len,
  shade,
  mixc,
  rng,
  PI,
  TAU,
  xfT,
  xfRX,
  xfRY,
  xfRZ,
  xfMul,
  xfS,
  xfPoint,
  setc,
  keep,
  vn,
  hash,
  sstep,
  clamp,
} = B;

export const carP = (g, p) => xfPoint(g.xf, p);
/*                                                    */
export function swing(g, piv, amp, phase, fn) {
  const P = carP(g, piv);
  moving(g, MOVE.SWING, (q) => (P[1] - q[1]) * amp, fn, phase);
}

/*                                                                                                      */
export function pennant(g, p, L, H, bands, o = {}) {
  const nu = g.lite ? [10, 6][g.lod] : [14, 8, 4][g.lod],
    taper = o.taper ?? 0.1,
    droop = o.droop ?? 0.08,
    ph = o.phase ?? 0.4,
    z0 = p[2];
  const P0 = carP(g, p);
  moving(
    g,
    MOVE.FLAG,
    (q) => ((P0[0] - q[0]) / L) * (o.amp ?? 1),
    () => {
      for (const [a, b, c] of bands) {
        S(g, K.CLOTH, c, 0.4);
        B.sheet(
          g,
          nu,
          g.lod || (g.lite && !o.rag && !o.notch) ? 1 : 2,
          (u, w) => {
            const v = lerp(a, b, w),
              k = 1 - taper * u,
              rag = o.rag ? hash(Math.round(v * 8), 3, 7) * o.rag * u ** 4 : 0;
            const notch = o.notch ? o.notch * (1 - Math.abs(v - 0.5) * 2) * u ** 3 : 0;
            return [
              p[0] - u * L + rag + notch,
              p[1] - H / 2 - (v - 0.5) * H * k - droop * u * u,
              z0 + Math.sin(u * 8 + ph * 6) * 0.05 * u * L,
            ];
          },
          [0, 0, 1],
          { su: L, sv: H * (b - a) },
        );
      }
    },
    ph,
  );
}
/*                                                                   */
export function rag(g, a, b, L, col, o = {}) {
  if (g.lod === 2 && !o.far) return;
  const A = carP(g, a),
    Bp = carP(g, b),
    n = o.n || [0, 0, 1],
    aft = o.aft ?? 0.5,
    ph = o.phase ?? 0.3,
    seed = Math.floor(ph * 100);
  const save = g.xf;
  g.xf = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  const sn = g.nxf;
  g.nxf = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const M = lerp3(A, Bp, 0.5),
    dir = norm([-aft, -1, o.out ?? 0]);
  S(g, K.CLOTH, col, 0.5);
  const W = len(sub(Bp, A));
  const P = (u, v) => {
    const e = lerp3(A, Bp, 0.5 + (u - 0.5) * (1 - 0.3 * v)),
      l = L * (0.88 + 0.2 * Math.sin(u * 5 + seed) + 0.1 * u);
    const fold = Math.sin(u * (W * 22) + seed + v * 2) * 0.03 * (0.5 + v) + Math.sin(v * 5 + seed) * 0.03 * v;
    return madd(madd(madd(e, dir, v * l), n, fold + 0.04 * v), [-1, 0, 0], 0.25 * L * v * v);
  };
  moving(
    g,
    o.mode ?? MOVE.FLUTTER,
    (q) => (len(sub(q, M)) / L) * (o.amp ?? 0.7) - 0.1,
    () => {
      const bands = o.col2
        ? [
            [0, 0.7, col],
            [0.7, 0.85, o.col2],
            [0.85, 1, col],
          ]
        : [[0, 1, col]];
      for (const [a0, a1, c] of bands) {
        S(g, K.CLOTH, c, 0.5);
        B.sheet(
          g,
          g.lod ? 4 : g.lite ? 7 : 10,
          Math.max(1, Math.round((g.lod ? (g.lite && g.lod === 1 ? 3 : 4) : g.lite ? 6 : 8) * (a1 - a0))),
          (u, v) => P(u, lerp(a0, a1, v)),
          n,
          { su: W, sv: L * (a1 - a0) },
        );
      }
    },
    ph,
  );
  g.xf = save;
  g.nxf = sn;
}

export function bucket(g, p, r = 0.15, h = 0.28, col = [0.55, 0.55, 0.53], kind = K.METAL) {
  g.at(...p, () => {
    S(g, kind, col, 0.6);
    if (g.lite && g.lod === 1)
      g.lathe(
        [
          [0, 0],
          [r * 0.75, 0, 1],
          [r, h, 1],
          [r * 0.8, h * 0.45, 1],
          [0, h * 0.4],
        ],
        14,
        { keepProf: true, n: 6 },
      );
    else if (g.lite)
      g.lathe(
        [
          [0, 0],
          [r * 0.75, 0, 1],
          [r, h, 1],
          [r * 0.72, 0.02, 1],
          [0, 0.02],
        ],
        14,
        { keepProf: true, n: 11 },
      );
    else
      g.lathe(
        [
          [0, 0],
          [r * 0.75, 0, 1],
          [r, h, 1],
          [r * 0.94, h, 1],
          [r * 0.7, 0.02, 1],
          [0, 0.02],
        ],
        14,
      );
    if (g.lod < 2) {
      iron(g);
      g.tube(
        [
          [-r, h - 0.02, 0],
          [-r * 0.7, h + r * 0.7, 0],
          [0, h + r, 0],
          [r * 0.7, h + r * 0.7, 0],
          [r, h - 0.02, 0],
        ],
        0.007,
        4,
        { caps: false },
      );
    }
  });
}
/*                                     */
export function hangBucket(g, piv, drop, col, kind, phase = 0.5, r = 0.15) {
  const h = r * 1.8;
  swing(g, piv, 1.6, phase, () => {
    iron(g);
    if (drop > 0.02) keep(g, () => rod(g, piv, [piv[0], piv[1] - drop, piv[2]], 0.01, 4));
    bucket(g, [piv[0], piv[1] - drop - h - r, piv[2]], r, h, col, kind);
  });
}
export function sack(g, p, s = [0.3, 0.16, 0.22], yaw = 0, col = [0.6, 0.5, 0.36], seed = 1) {
  S(g, K.SACK, col, 0.5);
  g.with(xfMul(xfT(p[0], p[1] + s[1] * 0.85, p[2]), xfRY(yaw)), () => {
    const nu = (g.lite ? [10, 6] : [12, 8, 5])[g.lod],
      nv = (g.lite ? [6, 4] : [8, 5, 3])[g.lod];
    g.grid(
      nu,
      nv,
      (u, v) => {
        const a = u * TAU,
          b = (v - 0.5) * PI,
          e = (x) => Math.sign(x) * Math.abs(x) ** 0.6,
          w = 1 + 0.06 * Math.sin(a * 3 + seed);
        return [
          e(Math.cos(b)) * e(Math.cos(a)) * s[0] * w,
          e(Math.sin(b)) * s[1] * (1 + 0.1 * Math.sin(a * 2 + seed)),
          e(Math.cos(b)) * e(Math.sin(a)) * s[2] * w,
        ];
      },
      { flip: true, uv: (u, v) => [u * 1.5, v * 0.6] },
    );
  });
}
export function coil(g, p, R = 0.25, turns = 4, r = 0.022, col = [0.6, 0.5, 0.36], kind = K.ROPE) {
  S(g, kind, col, 0.5);
  if (g.lod === 2) {
    g.at(...p, () => g.cyl(R, 0, r * 3, 8, { b: 0 }));
    return;
  }
  if (g.lite && g.lod === 1) {
    //
    g.at(p[0], p[1], p[2], () =>
      g.lathe(
        [
          [R + r, 0],
          [R + r * 0.6, r * 1.8],
          [R * 0.86, r * 2.2],
          [R * 0.8, r * 3.6],
          [R * 0.7, r * 4.8],
          [R * 0.65 - r, r * 4],
          [R * 0.65 - r, 0],
        ],
        14,
        { keepProf: true, n: 8, crease: 70 },
      ),
    );
    return;
  }
  const pts = [],
    n = turns * (g.lod ? 8 : g.lite ? 10 : 14);
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      a = t * turns * TAU,
      rr = R * (1 - 0.35 * t) + 0.01 * Math.sin(a * 2.3);
    pts.push([p[0] + Math.cos(a) * rr, p[1] + r + t * r * 3, p[2] + Math.sin(a) * rr]);
  }
  g.tube(pts, r, g.lite ? 4 : 5, g.lite ? { keepPath: true, n: 4 } : undefined);
}
/*                                                                       */
export function hangCoil(g, piv, n, R, col, kind = K.ROPE, r = 0.02, loops = 4, phase = 0.6) {
  if (g.lod === 2) return;
  const t = norm(cross([0, 1, 0], n));
  S(g, kind, col, 0.5);
  swing(g, piv, 1.0, phase, () =>
    keep(g, () => {
      for (let i = 0; i < (g.lod ? 2 : loops); i++) {
        const pts = [],
          k = g.lite ? (g.lod ? 8 : 12) : g.lod ? 10 : 16,
          rr = R * (0.9 + 0.1 * hash(i, 2, 5));
        for (let j = 0; j < k; j++) {
          const a = (j / k) * TAU,
            x = Math.sin(a) * rr * 0.7 * (0.6 + (0.4 * (1 - Math.cos(a))) / 2 + 0.2),
            y = -(1 - Math.cos(a)) * rr;
          pts.push(
            madd(
              madd([piv[0], piv[1] + y, piv[2]], t, x + (i - 1.5) * 0.02),
              n,
              0.03 + i * r * 1.8 + 0.02 * (1 - Math.cos(a)),
            ),
          );
        }
        g.tube(pts, r, 5, g.lite ? { closed: true, keepPath: true, n: g.lod ? 3 : 4 } : { closed: true });
      }
    }),
  );
}
/*                                                    */
export function tool(g, a, b, kind = 'shovel', up = [0, 0, 1]) {
  if (g.lod === 2) return;
  const d = norm(sub(b, a));
  S(g, K.WOOD, [0.62, 0.48, 0.32], 0.4);
  keep(g, () => rod(g, a, b, 0.018, 6, !(g.lite && g.lod)));
  iron(g, B.IRON, 0.6);
  g.with(B.xfAlongX(d, b, up), () => {
    if (kind === 'shovel') {
      g.box([0.12, 0, 0], [0.28, 0.015, 0.24], 0.004);
      g.box([-0.04, 0, 0], [0.12, 0.045, 0.045], 0.005);
    } else if (kind === 'pick') {
      g.tube(
        [
          [0, 0, -0.3],
          [0.06, 0, -0.12],
          [0.07, 0, 0],
          [0.06, 0, 0.12],
          [0, 0, 0.3],
        ],
        (t) => 0.008 + 0.025 * Math.sin(t * PI),
        5,
      );
    } else if (kind === 'axe') g.box([0, 0, 0.07], [0.12, 0.03, 0.2], 0.006);
    else if (kind === 'broom') {
      S(g, K.STRAW, [0.7, 0.58, 0.32], 0.4);
      g.with(xfRZ(-PI / 2), () =>
        g.lathe(
          [
            [0.03, -0.05],
            [0.06, 0.08],
            [0.16, 0.38, 1],
            [0, 0.38],
          ],
          8,
          { sx: 0.35 },
        ),
      );
    } else if (kind === 'sledge') g.box([0, 0, 0], [0.1, 0.1, 0.2], 0.012);
  });
}
/*                                      */
export function heavyChain(g, path, link = 0.11, r = 0.014) {
  if (g.lod === 2) return;
  if (g.lod === 1) {
    keep(g, () => g.tube(path, r * 1.7, 4, { caps: false, minSeg: 3, ptol: 0.02 }));
    return;
  }
  B.chain(g, path, link, r);
}

/* 
                                                                                                                            
                                           
 */
export function run(g, map, w, R, o = {}) {
  const n = o.n || (g.lod ? 5 : 10),
    base = g.nv,
    ph = R() * 50;
  let x = 0;
  if (g.lite && n > 2) {
    //
    const m = Math.min(
      n,
      o.L ? Math.max(2, Math.ceil(o.L / (g.lod ? 0.22 : 0.13))) : Math.ceil(n * (g.lod ? 0.6 : 0.65)),
    );
    let j = 0;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      x += (vn(t * 4, ph, 3) - 0.5) * w * 0.5 + (o.drift || 0) / n;
      if (i !== Math.round((j * n) / m)) continue;
      j++;
      let ww = w * (1 - 0.8 * t ** 0.8) * (0.65 + 0.7 * vn(t * 7, ph + 5, 4)) * (t < 0.15 ? 1 + (0.15 - t) * 5 : 1);
      if (i === n) ww = w * 0.05;
      if (o.col) setc(g, o.col(t));
      for (let s = -0.5; s < 1; s++) {
        const [p, nn] = map(x + s * ww, t);
        g.v(p, nn, t * 2, s * ww);
      }
    }
    for (let i = 0; i < m; i++) {
      const k = base + i * 2;
      g.quad(k, k + 1, k + 3, k + 2);
    }
    return;
  }
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    x += (vn(t * 4, ph, 3) - 0.5) * w * 0.5 + (o.drift || 0) / n;
    let ww = w * (1 - 0.8 * t ** 0.8) * (0.65 + 0.7 * vn(t * 7, ph + 5, 4)) * (t < 0.15 ? 1 + (0.15 - t) * 5 : 1);
    if (i === n) ww = w * 0.05;
    if (o.col) setc(g, o.col(t));
    for (const s of [-0.5, 0.5]) {
      const [p, nn] = map(x + s * ww, t);
      g.v(p, nn, t * 2, s * ww);
    }
  }
  for (let i = 0; i < n; i++) {
    const k = base + i * 2;
    g.quad(k, k + 1, k + 3, k + 2);
  }
}

//
/*                                                                                                       */
export function boulder(g, c, r, R, lib, pal, o = {}) {
  const lod = g.lod,
    parts = lod === 2 ? 1 : (o.parts ?? 3);
  const yaw = R() * TAU,
    M0 = xfMul(xfT(...c), xfMul(xfRY(yaw), xfMul(xfRX((R() - 0.5) * 0.9), xfRZ((R() - 0.5) * 0.9))));
  const strata = norm([R() - 0.5, 1, R() - 0.5]),
    vein = norm([R() - 0.5, R() - 0.5, R() - 0.5]),
    vo = (R() - 0.5) * 0.5,
    sd = R() * 100;
  for (let k = 0; k < parts; k++) {
    const T = lib[Math.floor(R() * lib.length)],
      s = k ? r * (0.45 + R() * 0.3) : r;
    const off = k ? [(R() - 0.5) * 1.5 * r, (R() - 0.6) * 0.8 * r, (R() - 0.5) * 1.5 * r] : [0, 0, 0];
    const sc = o.sc || [1.15, 0.85, 1];
    const M = xfMul(
      M0,
      xfMul(xfT(...off), xfMul(k ? xfMul(xfRY(R() * 3), xfRX(R())) : xfS(1), xfS(s * sc[0], s * sc[1], s * sc[2]))),
    );
    const sub1 = lod === 0 ? (k ? 1 : 2) : 0;
    S(g, K.STONE, pal.a, 0.3);
    for (const { f, n } of T) {
      const W = f.map((p) => {
        const w = xfPoint(M, p);
        if (o.ymax && w[1] > o.ymax - 0.15) w[1] = o.ymax - 0.15 + 0.15 * Math.tanh((w[1] - o.ymax + 0.15) / 0.15);
        return w;
      });
      let nn = [0, 0, 0];
      for (let i = 0; i < W.length; i++) {
        const a = W[i],
          b = W[(i + 1) % W.length];
        nn[0] += (a[1] - b[1]) * (a[2] + b[2]);
        nn[1] += (a[2] - b[2]) * (a[0] + b[0]);
        nn[2] += (a[0] - b[0]) * (a[1] + b[1]);
      }
      nn = norm(nn);
      const ctr = mul(W.reduce(add, [0, 0, 0]), 1 / W.length),
        mc = xfPoint(M, [0, 0, 0]);
      if (dot(nn, sub(ctr, mc)) < 0) nn = mul(nn, -1);
      if (nn[1] < -0.6) continue;
      const tone = 0.85 + R() * 0.3,
        fresh = R();
      let fc = fresh < 0.3 ? pal.b : pal.a;
      if (pal.c && R() < (pal.ck ?? 0.2)) fc = mixc(fc, pal.c, 0.75);
      const glint = pal.g && R() < (pal.gk ?? 0.08);
      if (glint) S(g, K.METAL, pal.g, 0.3);
      const colAt = (p) => {
        const q = mul(sub(p, c), 1 / r),
          h = clamp(((p[1] - c[1]) / r) * 0.7 + 0.6, 0, 1);
        let cc = glint ? pal.g : fc;
        if (!glint && sub1) {
          const st = Math.sin(dot(q, strata) * 9 + vn(q[0] * 3 + sd, q[2] * 3, 1) * 3);
          cc = mixc(cc, pal.b, sstep(0.3, 0.9, st) * 0.5);
          if (pal.c)
            cc = mixc(
              cc,
              pal.c,
              sstep(0.22, 0.05, Math.abs(dot(q, vein) - vo + (vn(q[0] * 4, q[1] * 4 + sd, 2) - 0.5) * 0.4)) * 0.9,
            );
        }
        setc(g, shade(cc, tone * (0.6 + 0.45 * h)), 0.4 + 0.6 * h);
      };
      const ax = Math.abs(nn[1]) > 0.6 ? 2 : 1,
        uo = sd;
      const V = (p, m) => {
        colAt(p);
        return g.v(p, m, p[0] * 1.0 + uo + (ax === 1 ? p[2] : 0), p[ax]);
      };
      if (!sub1) {
        const b = g.nv;
        for (const p of W) V(p, nn);
        for (let i = 1; i < W.length - 1; i++) g.tri(b, b + i, b + i + 1);
      } else {
        //
        const cc = madd(ctr, nn, (R() - 0.6) * 0.12 * s);
        const ring = [];
        for (let i = 0; i < W.length; i++) {
          const a = W[i],
            b = W[(i + 1) % W.length];
          ring.push(a);
          if (sub1 > 1) ring.push(lerp3(a, b, 0.5));
        }
        const mid = ring.map((p) => madd(lerp3(p, cc, 0.5), nn, (R() - 0.5) * 0.1 * s));
        if (g.lite) {
          //
          let area = 0;
          for (let i = 1; i < W.length - 1; i++) area += len(cross(sub(W[i], W[0]), sub(W[i + 1], W[0]))) / 2;
          const ic = V(cc, nn);
          if (area < s * s * (k ? 0.9 : 0.45)) {
            const b0 = g.nv;
            for (let i = 0; i < W.length; i++) {
              const d = norm(sub(W[i], cc));
              V(W[i], madd(nn, d, 0.25));
            }
            for (let i = 0; i < W.length; i++) g.tri(ic, b0 + i, b0 + ((i + 1) % W.length));
          } else {
            const st = sub1 > 1 ? 2 : 1,
              b0 = g.nv;
            for (let i = 0; i < ring.length; i += st) {
              const d = norm(sub(ring[i], cc));
              V(ring[i], madd(nn, d, 0.3));
              const e = norm(sub(mid[i], cc));
              V(mid[i], madd(nn, e, 0.15 + clamp((dot(sub(mid[i], lerp3(ring[i], cc, 0.5)), nn) / s) * 6, -0.3, 0.3)));
            }
            for (let i = 0; i < W.length; i++) {
              const a = b0 + i * 2,
                b = b0 + ((i + 1) % W.length) * 2;
              g.quad(a, b, b + 1, a + 1);
              g.tri(a + 1, b + 1, ic);
            }
          }
          if (glint) S(g, K.STONE, pal.a, 0.3);
          continue;
        }
        const tri = (a, b, d) => {
          let m = norm(cross(sub(b, a), sub(d, a)));
          if (dot(m, nn) < 0) m = mul(m, -1);
          m = norm(add(m, mul(nn, 0.6)));
          const i0 = V(a, m);
          V(b, m);
          V(d, m);
          g.tri(i0, i0 + 1, i0 + 2);
        };
        for (let i = 0; i < ring.length; i++) {
          const j = (i + 1) % ring.length;
          tri(ring[i], ring[j], mid[j]);
          tri(ring[i], mid[j], mid[i]);
          tri(mid[i], mid[j], cc);
        }
      }
      if (glint) S(g, K.STONE, pal.a, 0.3);
    }
  }
}

//
/* 
                                                                                                                 
                                                                      
 */
export function sheetRoof(g, x0, x1, R, o) {
  const lod = g.lod,
    L = x0 - x1,
    np = Math.max(1, Math.round(L / (o.pitch ?? 0.62))),
    pw = L / np,
    Q = rng(o.seed || 7);
  const holes = lod < 2 ? o.holes || [] : [];
  const inHole = (x, z) => holes.some((h) => x > h[0] && x < h[1] && z > h[2] && z < h[3]);
  const capH = o.cap ?? 0.04,
    capW = o.capW ?? 0.035;
  const lt = !!g.lite,
    nz = lt ? (o.nz || [6, 4])[lod] : [10, 6, 2][lod],
    nx = lt ? [2, 1][lod] : [3, 1, 1][lod];
  const col = o.col,
    vary = o.vary ?? 0.18;
  for (let i = 0; i < np; i++) {
    const xa = x1 + i * pw,
      xb = xa + pw;
    for (const s of [1, -1]) {
      const r = Q(),
        t = 1 + (Q() - 0.5) * 2 * vary,
        w = Q();
      let c = shade(col, t),
        kind = K.ROOF,
        wear = 0.5 + w * 0.4;
      if (r < (o.patch ?? 0.08)) {
        c = mixc(col, o.patchCol || [0.42, 0.4, 0.38], 0.65);
        kind = K.PAINT;
        wear = 0.7;
      } else if (r < (o.patch ?? 0.08) + (o.rust ?? 0.06)) {
        c = [0.5, 0.33, 0.25];
        kind = K.RUST;
        wear = 0.9;
      } else if (r > 0.9) {
        c = mixc(col, [0.16, 0.15, 0.14], 0.5);
      }
      if (lod === 2) kind = K.ROOF;
      S(g, kind, c, wear);
      let xs = [];
      for (let k = 0; k <= nx; k++) xs.push(lerp(xa, xb, k / nx));
      let zs = [];
      for (let k = 0; k <= nz; k++) zs.push(lerp(0, R.W, k / nz) * s);
      for (const h of holes) {
        for (const x of [h[0], h[1]]) if (x > xa && x < xb) xs.push(x);
        if (lt && (h[1] <= xa || h[0] >= xb)) continue;
        for (const z of [h[2], h[3]]) if (z * s > 0 && z * s < R.W) zs.push(z);
      }
      xs.sort((a, b) => a - b);
      zs.sort((a, b) => a - b);
      const base = g.nv,
        m = xs.length;
      for (const z of zs)
        for (const x of xs) {
          const f = (x - xa) / pw,
            sag = lod === 0 ? -0.012 * Math.sin(f * PI) + (vn(x * 3, z * 3, 4) - 0.5) * 0.012 : 0;
          const dy = (R.y(z + 0.02) - R.y(z - 0.02)) / 0.04,
            dx = lod === 0 ? -0.08 * Math.cos(f * PI) : 0;
          let cc = shade(c, 0.86 + 0.28 * B.fbm(x * 0.9, z * 1.6, 3));
          if (o.tint) cc = o.tint(x, z, cc);
          setc(g, cc, cc[3] ?? 1);
          //
          g.v([x, R.y(z) + sag, z], [-dx, 1, -dy], 0.1 + f * 0.55, z);
        }
      for (let j = 0; j < zs.length - 1; j++)
        for (let k = 0; k < m - 1; k++) {
          if (inHole((xs[k] + xs[k + 1]) / 2, (zs[j] + zs[j + 1]) / 2)) continue;
          const b = base + j * m + k;
          g.quad(b, b + 1, b + m + 1, b + m);
        }
    }
  }
  //
  const ncap = lod === 2 ? 3 : 1;
  for (let i = 1; i < np; i += ncap) {
    const x = x1 + i * pw,
      h = capH * (lod === 2 ? 1.2 : 1),
      w = capW * (lod === 2 ? 1.6 : 1);
    let c = shade(o.capCol || col, 0.9 + Q() * 0.25);
    if (o.tint) c = o.tint(x, 0.7, c);
    S(g, K.PAINT, c, 0.7);
    const prof =
      lod === 0 && lt
        ? [
            [-w * 1.5, -0.01, -1],
            [-w * 0.55, h, -0.4],
            [w * 0.55, h, 0.4],
            [w * 1.5, -0.01, 1],
          ]
        : lod === 0
          ? [
              [-w * 1.6, -0.01, -1],
              [-w, h * 0.6, -0.8],
              [-w * 0.4, h, -0.2],
              [w * 0.4, h, 0.2],
              [w, h * 0.6, 0.8],
              [w * 1.6, -0.01, 1],
            ]
          : [
              [-w * 1.3, 0, -1],
              [0, h, 0],
              [w * 1.3, 0, 1],
            ];
    const n = lt ? nz * 2 : [12, 8, 4][lod];
    let zs = [];
    for (let k = 0; k <= n; k++) zs.push(lerp(-R.W, R.W, k / n));
    for (const hh of holes) if (x > hh[0] - w && x < hh[1] + w) zs.push(hh[2], hh[3]);
    zs.sort((a, b) => a - b);
    const base = g.nv,
      m = prof.length;
    for (const z of zs)
      for (const [dx, dy, k] of prof)
        g.v([x + dx, R.y(z) + dy, z], [k, 1 - Math.abs(k) * 0.6, 0], z, dx, k && Math.abs(k) < 0.9 ? 0.7 : 0);
    for (let j = 0; j < zs.length - 1; j++) {
      const zm = (zs[j] + zs[j + 1]) / 2;
      if (holes.some((hh) => x > hh[0] - w && x < hh[1] + w && zm > hh[2] && zm < hh[3])) continue;
      for (let k = 0; k < m - 1; k++) {
        const b = base + j * m + k;
        g.quad(b, b + 1, b + m + 1, b + m);
      }
    }
    if (lod === 0 && o.cleats !== false)
      for (const z of [-1.2, -0.7, 0.7, 1.2])
        if (Math.abs(z) < R.W && !inHole(x, z))
          bx(
            g,
            x - w * 1.8,
            R.y(z) - 0.01,
            z - 0.03,
            x + w * 1.8,
            R.y(z) + h + 0.008,
            z + 0.03,
            0,
            lt ? { skip: '-y' } : undefined,
          );
  }
  //
  if (lod < 2)
    for (let i = 0; i < (o.repairs ?? 6); i++) {
      const x = lerp(x1 + 0.4, x0 - 1.2, Q()),
        s = Q() < 0.5 ? 1 : -1,
        za = 0.35 + Q() * 0.5 * (R.W / 1.5),
        zb = Math.min(R.W - 0.04, za + 0.35 + Q() * 0.4),
        l = 0.4 + Q() * 0.7;
      if (
        holes.some(
          (h) =>
            (x + l > h[0] - 0.15 && x < h[1] + 0.15 && s * zb > h[2] - 0.15 && s * za < h[3] + 0.15) ||
            (s < 0 && x + l > h[0] - 0.15 && x < h[1] + 0.15 && -za > h[2] - 0.15 && -zb < h[3] + 0.15),
        )
      )
        continue;
      const k = i % 3;
      S(
        g,
        k === 0 ? K.RUST : k === 1 ? K.PAINT : K.RUBBER,
        k === 0
          ? [0.5, 0.34, 0.26]
          : k === 1
            ? shade(o.patchCol || [0.4, 0.39, 0.37], 0.8 + Q() * 0.3)
            : [0.12, 0.11, 0.1],
        0.8,
      );
      roofPatch(g, R, x, x + l, s * za, s * zb, 0.012 + i * 0.001, lt ? { nz: lod ? 2 : 3 } : undefined);
      if (lod === 0) {
        iron(g);
        const nq = lt ? 3 : 4;
        for (let q = 0; q <= nq; q++)
          for (const z of [za + 0.04, zb - 0.04])
            B.rivet(g, [x + 0.04 + (q * (l - 0.08)) / nq, R.y(z) + 0.012 + i * 0.001, s * z], [0, 1, 0], 0.014);
      }
    }
  //
  const th = o.th ?? 0.06;
  S(g, K.PWOOD, shade(o.fascia || col, 0.7), 0.5, 0.6);
  if (holes.length) {
    for (const s of [1, -1]) {
      const a = s * R.W,
        b = s * (R.W - 0.15);
      B.qh(g, [x1, R.y(a) - th, a], [x0, R.y(a) - th, a], [x0, R.y(b) - th, b], [x1, R.y(b) - th, b], [0, -1, 0]);
    }
  } else
    B.stripX(
      g,
      R.sec.map((p) => [p[0], p[1] - th]),
      x1,
      x0,
      { flip: true, crease: 30 },
    );
  S(g, K.PWOOD, o.fascia || col, 0.65);
  for (const s of [-1, 1]) {
    const ze = s * R.W;
    bx(g, x1, R.eave - th - (o.drop ?? 0.04), ze - 0.015, x0, R.eave + 0.01, ze + 0.015, 0.006, { grain: 0 });
  }
  for (const [x, d] of [
    [x0, 1],
    [x1, -1],
  ])
    for (let j = 0; j < R.sec.length - 1; j++) {
      const a = R.sec[j],
        b = R.sec[j + 1];
      B.qh(
        g,
        [x, a[1], a[0]],
        [x, b[1], b[0]],
        [x, b[1] - th - 0.02, b[0]],
        [x, a[1] - th - 0.02, a[0]],
        [d, 0, 0],
        (p) => [p[2], p[1]],
      );
    }
}
/*                        */
export function roofPatch(g, R, xa, xb, za, zb, h = 0.01, o = {}) {
  const nx = o.nx || 1,
    nz = o.nz || 4,
    base = g.nv;
  for (let j = 0; j <= nz; j++)
    for (let i = 0; i <= nx; i++) {
      const x = lerp(xa, xb, i / nx),
        z = lerp(za, zb, j / nz);
      if (o.col) {
        const c = o.col(x, z, i / nx, j / nz);
        setc(g, c, c[3] ?? 1);
      }
      g.v([x, R.y(z) + h, z], [0, 1, -(R.y(z + 0.02) - R.y(z - 0.02)) / 0.04], x, z);
    }
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = base + j * (nx + 1) + i;
      g.quad(k, k + 1, k + nx + 2, k + nx + 1);
    }
}
/*                                                              */
export function wrun(g, u, v, L, w, d, c0, c1, Q, o = {}) {
  run(
    g,
    (s, t) => [
      [u + s, v - t * L, d],
      [0, 0, 1],
    ],
    w,
    Q,
    { col: (t) => mixc(c0, c1, t ** (o.k ?? 1.2)), L, ...o },
  );
}
/*                                                 */
export function rrun(g, R, x, z, L, w, c0, c1, Q, o = {}) {
  const s = Math.sign(z) || 1,
    z1 = Math.min(R.W - 0.01, Math.abs(z) + L);
  run(
    g,
    (d, t) => {
      const zz = s * lerp(Math.abs(z), z1, t);
      return [
        [x + d, R.y(zz) + (o.h ?? 0.014), zz],
        [0, 1, s * 0.2],
      ];
    },
    w,
    Q,
    { col: (t) => mixc(c0, c1, t), L, ...o },
  );
}

/* 
                                                                           
                                                        
 */
export function bleed(zones, top, seed = 1) {
  return (u, v) => {
    let m = 0;
    for (const [c, hw, D, k] of zones) {
      const q = Math.abs(u - c) / hw;
      if (q > 1.3) continue;
      const body = sstep(1.25, 0.4, q),
        fingers = vn(u * 5.5, c * 3, seed) * 0.65 + vn(u * 13, c, seed + 1) * 0.35;
      const d = D * (0.35 + 1.1 * fingers) * (0.4 + 0.6 * body),
        t = (top - v) / d;
      if (t < -0.2) continue;
      m = Math.max(m, k * body * sstep(1.05, 0.35, t));
    }
    return m;
  };
}

/* 
                                                                                                           
                                                                                       
 */
export function spillFan(g, map, Q, o = {}) {
  const w0 = o.w0 ?? 0.5,
    w1 = o.w1 ?? 0.8,
    body = o.body ?? 0.8,
    tail = o.tail ?? 1.6,
    drift = o.drift ?? -0.1,
    lod = g.lod;
  const nc = [48, 28, 10][lod],
    nr = [8, 5, 3][lod],
    sd = Q() * 50;
  const edge = [];
  for (let i = 0; i <= nc; i++) {
    const s = (i / nc) * 2 - 1;
    edge.push(
      body *
        (1 - 0.4 * s * s) *
        (o.jag
          ? 0.72 + 0.4 * vn(s * 4 + sd, 1, 3) + 0.14 * (vn(s * 11 + sd, 2, 8) - 0.5)
          : 0.75 + 0.45 * vn(s * 5 + sd, 1, 3)) +
        (lod < 2 ? 0.12 * (vn(s * 17 + sd, 4, 5) - 0.5) : 0),
    );
  }
  const X_ = (s, d) => s * lerp(w0, w1, Math.sqrt(Math.min(1, d / (body * 0.8)))) + drift * d;
  const V = (x, d) => {
    const [p, n] = map(x, d);
    return g.v(p, n, d, x);
  };
  const base = g.nv,
    lt = !!g.lite;
  if (lt) {
    const mc = lod ? 20 : 32,
      mr = lod ? 4 : 6;
    for (let i = 0; i <= mc; i++) {
      const fi = (i / mc) * nc,
        i0 = Math.min(nc - 1, Math.floor(fi)),
        E_ = lerp(edge[i0], edge[i0 + 1], fi - i0);
      for (let j = 0; j <= mr; j++) {
        const s = (i / mc) * 2 - 1,
          d = (E_ * j) / mr;
        V(X_(s * (1 + 0.06 * Math.sin(d * 9 + sd) + (o.jag ? 0.25 * (vn(d * 3, s > 0 ? 3 : 9, 6) - 0.5) : 0)), d), d);
      }
    }
    for (let i = 0; i < mc; i++)
      for (let j = 0; j < mr; j++) {
        const k = base + i * (mr + 1) + j;
        g.quad(k, k + 1, k + mr + 2, k + mr + 1);
      }
  } else {
    for (let i = 0; i <= nc; i++)
      for (let j = 0; j <= nr; j++) {
        const s = (i / nc) * 2 - 1,
          d = (edge[i] * j) / nr;
        V(X_(s * (1 + 0.06 * Math.sin(d * 9 + sd) + (o.jag ? 0.25 * (vn(d * 3, s > 0 ? 3 : 9, 6) - 0.5) : 0)), d), d);
      }
    for (let i = 0; i < nc; i++)
      for (let j = 0; j < nr; j++) {
        const k = base + i * (nr + 1) + j;
        g.quad(k, k + 1, k + nr + 2, k + nr + 1);
      }
  }
  const nf = [o.n ?? 22, Math.round((o.n ?? 22) * 0.6), 5][lod];
  const streak = (x, d0, L, w, lift) => {
    const n = Math.max(2, Math.round(L / [0.1, 0.18, 0.5][lod])),
      b = g.nv,
      ph = Q() * 20;
    let xx = x;
    const m = lt ? Math.min(n, Math.max(lift ? 1 : 2, Math.round(L / (lod ? 0.3 : 0.16)))) : n;
    let j = 0;
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        d = d0 + t * L;
      xx += (drift / n) * L + (vn(t * 5, ph, 2) - 0.5) * 0.02;
      if (i !== Math.round((j * n) / m)) continue;
      j++;
      const ww = w * (1 - 0.7 * t) * (0.7 + 0.6 * vn(t * 9, ph, 7)) * (i === n ? 0.3 : 1) * (i === 0 && lift ? 0.5 : 1);
      V(xx - ww / 2, d);
      V(xx + ww / 2, d);
    }
    for (let i = 0; i < m; i++) {
      const k = b + i * 2;
      g.quad(k, k + 1, k + 3, k + 2);
    }
    return xx;
  };
  for (let f = 0; f < nf; f++) {
    const s = (Q() + Q() - 1) * 0.95,
      i = Math.round(((s + 1) / 2) * nc),
      d0 = edge[i] - 0.05,
      x = X_(s, d0);
    const w = ((lod === 2 ? 0.14 : lod ? 0.06 : 0.04) + Q() ** 2 * 0.14) * (o.fat ?? 1),
      L = tail * (0.2 + 0.8 * Q() ** 1.3) * (1 - 0.4 * Math.abs(s));
    const xe = streak(x, d0, L, w);
    //
    if (lod < 2 && Q() < 0.6) {
      let d = d0 + L + 0.05 + Q() * 0.1,
        xx = xe;
      for (let k = 0; k < 2; k++) {
        const l = 0.08 + Q() * 0.25;
        if (d + l > body + tail) break;
        xx = streak(xx, d, l, w * 0.5, true);
        d += l + 0.06 + Q() * 0.15;
      }
    }
  }
}
