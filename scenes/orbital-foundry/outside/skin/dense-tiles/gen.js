//
//
import {
  rng,
  clamp,
  mix,
  ss,
  n1,
  j1,
  n2,
  j2,
  hash2,
  area,
  outN,
  centroid,
  clip,
  inset,
  inside,
  delaunay,
  Mesh,
} from './util.js';

export const MAT = { glaze: 0, wall: 1, felt: 2, chip: 3, lip: 4, bed: 5, flat: 6, flatCut: 7, knot: 8 };

export const FORM = {
  P: 0.25,
  thick: 0.035,
  gap: 0.0035, //
  round: 0.003, //
  roundDrop: 0.0026, //
  wave: 0.00025, //
  waveR: 0.2, //
  corner: 0.024, //
  knotCorner: 0.03, //
  cornerSoft: 0.35, //
  crown: 0.0005, //
  feltDepth: 0.0015, //
  seam: 0.0006, //
  recess: 0.0022, //
  tuft: 0.0007,
  knot: 0.0038,
  glazeT: 0.0008, //
  lip: 0.006, //
  lipRound: 0.0028,
  lipDrop: 0.0024,
  reveal: 0.0008, //
  bedH: 0.0012,
  ease: 0.012, //
  strength: 1,
};

//
const LV = [
  {
    seg: 0.04,
    arc: 3,
    prof: 3,
    core: 0.08,
    ramp: 6,
    chipSeg: 0.003,
    frac: 5,
    fseg: 0.024,
    fprof: 4,
    tufts: 1,
    kseg: 12,
    kring: 2,
  },
  {
    seg: 0.07,
    arc: 2,
    prof: 2,
    core: 0.12,
    ramp: 3,
    chipSeg: 0.006,
    frac: 3,
    fseg: 0.07,
    fprof: 4,
    tufts: 0,
    kseg: 9,
    kring: 2,
  },
  {
    seg: 1,
    arc: 1,
    prof: 1,
    core: 1,
    ramp: 1,
    chipSeg: 0.012,
    frac: 2,
    fseg: 0.07,
    fprof: 2,
    tufts: 0,
    kseg: 6,
    kring: 1,
  },
];

export function hexPoly(P = 0.25) {
  const R = P / Math.sqrt(3);
  return [0, 1, 2, 3, 4, 5].map((k) => [R * Math.cos((k * Math.PI) / 3), R * Math.sin((k * Math.PI) / 3)]);
}

/*                                                          */
export function taperZ(cut, d, ease) {
  if (!cut) return 0;
  const e = Math.min(ease, cut.tw * 0.3),
    W = cut.tw - e;
  //
  let t;
  if (e <= 1e-5) t = clamp(d / W);
  else if (d <= W - e) t = Math.max(0, d) / W;
  else if (d >= W + e) t = 1;
  else {
    const s = d - (W - e);
    t = (W - e + s - (s * s) / (4 * e)) / W;
  }
  return -cut.drop * (1 - t);
}
export function taperSlope(cut, d, ease) {
  if (!cut) return 0;
  const e = Math.min(ease, cut.tw * 0.3),
    W = cut.tw - e;
  if (d <= 0) return d < 0 ? 0 : cut.drop / W;
  return (cut.drop / W) * (e <= 1e-5 ? (d < W ? 1 : 0) : 1 - clamp((d - (W - e)) / (2 * e)));
}

/* 
                                                                                                
                                                                                                                  
                                                               
 */
export function describe(spec) {
  const F = { ...FORM, ...(spec.form || {}) },
    K = F.strength;
  const R = rng(spec.seed || 1);
  let poly = spec.poly || hexPoly(F.P),
    kind = spec.kind || poly.map(() => 0),
    gap = spec.gap || poly.map(() => F.gap / 2);
  //
  const keep = poly.map((A, k) => {
    const B = poly[(k + 1) % poly.length];
    return Math.hypot(B[0] - A[0], B[1] - A[1]) > 0.004;
  });
  poly = poly.filter((_, k) => keep[k]);
  kind = kind.filter((_, k) => keep[k]);
  gap = gap.filter((_, k) => keep[k]);
  if (poly.length < 3) return null;
  const N = poly.map((A, k) => outN(A, poly[(k + 1) % poly.length]));
  const G = gap.map((g, k) => (kind[k] === 2 ? 0 : g));
  const W = inset(poly, N, G);
  if (!W) return null;
  const C = centroid(W);
  let rin = 1e9;
  for (let k = 0; k < W.length; k++) rin = Math.min(rin, (W[k][0] - C[0]) * N[k][0] + (W[k][1] - C[1]) * N[k][1]);
  if (rin < 0.006) return null;
  const crown = (spec.crown ?? R() * 2 - 1) * F.crown * K;
  const co = [(R() - 0.5) * 0.05, (R() - 0.5) * 0.05];
  const D = {
    F,
    K,
    poly,
    kind,
    gap: G,
    N,
    W,
    C,
    rin,
    cut: spec.cut || null,
    seed: (spec.seed || 1) * 31 + 7,
    crown,
    co,
    knots: spec.knots || poly.map(() => 0),
    damage: [],
    rampShade: spec.rampShade ?? 0.3,
    full: !spec.cut && poly.length === 6 && Math.abs(area(poly) - (F.P * F.P * Math.sqrt(3)) / 2) < 1e-5,
  };
  //
  D.len = [0];
  for (let k = 0; k < W.length; k++)
    D.len.push(D.len[k] + Math.hypot(W[(k + 1) % W.length][0] - W[k][0], W[(k + 1) % W.length][1] - W[k][1]));
  D.per = D.len[W.length];
  for (const q of spec.damage || []) {
    let s;
    if (q.angle !== undefined) s = sAtAngle(D, q.angle);
    else {
      const k = q.edge % W.length;
      s = D.len[k] + q.t * (D.len[k + 1] - D.len[k]);
    }
    const bite = Math.min(q.bite, rin * 0.45),
      len = Math.min(q.len, D.per * 0.3);
    if (D.damage.some((o) => Math.abs(wrapS(D, s - o.s)) < (o.len + len) / 2 + 0.012)) continue;
    //
    const [px, py, nx0, ny0] = pointAt(D, s);
    const tw = q.burn ? 0 : (R() - 0.5) * 0.5,
      nx = nx0 * Math.cos(tw) - ny0 * Math.sin(tw),
      ny = nx0 * Math.sin(tw) + ny0 * Math.cos(tw);
    const out = bite * (q.out ?? 0.25);
    const depth = Math.min(
      q.depth * (q.burn ? 1 : 0.7 + 0.3 * Math.min(K, 2)),
      Math.max(0.001, F.thick + (D.cut ? taperZ(D.cut, D.cut.d - D.cut.nx * px - D.cut.ny * py, 0) : 0) - 0.003),
    );
    D.damage.push({
      s,
      len: len * 1.15,
      bite,
      depth,
      seed: q.seed ?? Math.floor(R() * 1e6),
      cx: px + nx * out,
      cy: py + ny * out,
      nx,
      ny,
      ra: len / 2,
      rb: bite + out,
      burn: !!q.burn,
    });
  }
  return D;
}
const wrapS = (D, s) => {
  const p = D.per;
  s = ((s % p) + p) % p;
  return s > p / 2 ? s - p : s;
};
function sAtAngle(D, a) {
  const dx = Math.cos(a),
    dy = Math.sin(a);
  for (let k = 0; k < D.W.length; k++) {
    const A = D.W[k],
      B = D.W[(k + 1) % D.W.length],
      ex = B[0] - A[0],
      ey = B[1] - A[1];
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = (A[0] * ey - A[1] * ex) / den,
      u = (A[0] * dy - A[1] * dx) / den;
    if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6) return D.len[k] + u * (D.len[k + 1] - D.len[k]);
  }
  return 0;
}

/*                                */
function face(D, x, y, lv) {
  const { F, cut, C } = D;
  let z = 0,
    gx = 0,
    gy = 0;
  if (cut) {
    const d = cut.d - cut.nx * x - cut.ny * y,
      e = F.ease;
    z += taperZ(cut, d, e);
    const s = taperSlope(cut, d, e) * D.rampShade;
    gx -= cut.nx * s;
    gy -= cut.ny * s;
  }
  if (lv < 2 && D.crown) {
    const R = F.P * 0.56,
      ox = (x - C[0] - D.co[0]) / R,
      oy = (y - C[1] - D.co[1]) / R,
      r2 = ox * ox + oy * oy;
    if (r2 < 1) {
      const w = 1 - r2;
      z += D.crown * w * w;
      const g = (-4 * D.crown * w) / R;
      gx += g * ox;
      gy += g * oy;
    }
  }
  return [z, gx, gy];
}

function pointAt(D, s) {
  const n = D.W.length;
  s = ((s % D.per) + D.per) % D.per;
  for (let k = 0; k < n; k++)
    if (s <= D.len[k + 1] || k === n - 1) {
      const A = D.W[k],
        B = D.W[(k + 1) % n],
        L = D.len[k + 1] - D.len[k],
        t = (s - D.len[k]) / L;
      let nx = D.N[k][0],
        ny = D.N[k][1];
      const j = t * L < 0.004 ? (k + n - 1) % n : (1 - t) * L < 0.004 ? (k + 1) % n : -1;
      if (j >= 0) {
        nx += D.N[j][0];
        ny += D.N[j][1];
        const l = Math.hypot(nx, ny);
        nx /= l;
        ny /= l;
      }
      return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, nx, ny];
    }
}
/*                                                       */
function inDamage(q, x, y, lv) {
  const ox = x - q.cx,
    oy = y - q.cy,
    a = (-ox * q.ny + oy * q.nx) / q.ra,
    b = (ox * q.nx + oy * q.ny) / q.rb;
  let r = Math.hypot(a, b);
  if (lv < 2 && r < 1.6) {
    const an = Math.atan2(b, a);
    if (q.burn) r /= 1 + 0.08 * n1(an * 1.5 + 9, q.seed);
    else {
      //
      const f = Math.max(4, q.ra / 0.004);
      r /=
        1 +
        0.2 * j1(an * 1.8 + 9, q.seed) +
        0.08 * j1(an * 4 + 20, q.seed + 2) +
        (lv === 0 ? 0.07 * j1(an * f + 60, q.seed + 1) : 0);
    }
  }
  return r;
}
/*                                                                                            */
function biteAt(D, s, x, y, dx, dy, lv) {
  for (const q of D.damage) {
    const o = wrapS(D, s - q.s) / (q.len / 2);
    if (Math.abs(o) >= 1.5) continue;
    if (inDamage(q, x, y, lv) >= 1) continue;
    const max = q.bite * 1.8,
      st = max / 24;
    let t = 0;
    while (t < max && inDamage(q, x + dx * t, y + dy * t, lv) < 1) t += st;
    let lo = Math.max(0, t - st),
      hi = t;
    for (let i = 0; i < 5; i++) {
      const m = (lo + hi) / 2;
      if (inDamage(q, x + dx * m, y + dy * m, lv) < 1) lo = m;
      else hi = m;
    }
    const b = Math.min(lo, max);
    return { b, w: ss(0.0003, q.burn ? 0.0025 : 0.0012, b), q, o };
  }
  return null;
}

/*                                   */
function loop(D, lv) {
  const L = LV[lv],
    { W, N, F, K, kind } = D,
    n = W.length,
    S = [];
  const elen = (k) => D.len[k + 1] - D.len[k];
  //
  const fil = W.map((p, k) => {
    const a = (k + n - 1) % n,
      turn = Math.acos(clamp(N[a][0] * N[k][0] + N[a][1] * N[k][1], -1, 1));
    if (turn < 0.15) return { t: 0, r: 0, turn };
    let r = mix(F.corner, F.knotCorner, D.knots[k] || 0);
    if (kind[a] === 2 || kind[k] === 2) r = 0.0025;
    r *= 0.75 + 0.25 * Math.min(K, 2);
    const th = Math.tan(turn / 2);
    const t = Math.min(r * th, elen(a) * 0.3, elen(k) * 0.3);
    return { t, r: t / th, turn };
  });
  for (let k = 0; k < n; k++) {
    const a = (k + n - 1) % n,
      p = W[k],
      q = W[(k + 1) % n],
      f0 = fil[k],
      f1 = fil[(k + 1) % n];
    const tx = -N[k][1],
      ty = N[k][0],
      len = elen(k);
    const lipA = kind[a] === 2 ? 1 : 0,
      lipB = kind[k] === 2 ? 1 : 0;
    //
    if (f0.t > 1e-5) {
      const m = L.arc + 1,
        cx = p[0] + tx * f0.t - N[k][0] * f0.r,
        cy = p[1] + ty * f0.t - N[k][1] * f0.r;
      const a0 = Math.atan2(N[a][1], N[a][0]);
      for (let i = 0; i <= m; i++) {
        const u = i / m,
          an = a0 + f0.turn * u,
          nx = Math.cos(an),
          ny = Math.sin(an);
        S.push({
          x: cx + nx * f0.r,
          y: cy + ny * f0.r,
          nx,
          ny,
          s: D.len[k] + mix(-f0.t, f0.t, u),
          c: Math.sin(u * Math.PI) * 0.6 + 0.4,
          lip: mix(lipA, lipB, u),
          e: u < 0.5 ? a : k,
          r: f0.r,
        });
      }
    } else {
      let nx = N[a][0] + N[k][0],
        ny = N[a][1] + N[k][1];
      const l = Math.hypot(nx, ny) || 1;
      nx /= l;
      ny /= l;
      S.push({
        x: p[0],
        y: p[1],
        nx,
        ny,
        s: D.len[k],
        c: 1,
        lip: Math.max(lipA, lipB) * (lipA && lipB ? 1 : 0.5),
        e: k,
        r: 0,
        mitre: 1 / Math.max(0.5, nx * N[k][0] + ny * N[k][1]),
      });
    }
    //
    const t0 = f0.t,
      t1 = len - f1.t,
      run = t1 - t0;
    const ts = [];
    const segs = lv === 2 ? 1 : Math.max(1, Math.round(run / L.seg));
    for (let i = 1; i < segs; i++) ts.push(t0 + (run * i) / segs);
    if (D.cut) {
      //
      const d0 = D.cut.d - D.cut.nx * p[0] - D.cut.ny * p[1],
        d1 = D.cut.d - D.cut.nx * q[0] - D.cut.ny * q[1];
      if (Math.abs(d1 - d0) > 1e-4)
        for (const dd of rampLines(D, lv)) {
          const t = ((dd - d0) / (d1 - d0)) * len;
          if (t > t0 + 0.002 && t < t1 - 0.002) ts.push(t);
        }
    }
    for (const dm of D.damage) {
      const m = Math.max(2, Math.ceil((dm.len * 1.3) / L.chipSeg));
      for (let i = -1; i <= m + 1; i++) {
        const t = wrapS(D, dm.s - dm.len * 0.65 + (dm.len * 1.3 * i) / m - D.len[k]);
        if (t > t0 + 0.0008 && t < t1 - 0.0008) ts.push(t);
      }
    }
    ts.sort((u, v) => u - v);
    let last = t0;
    const minGap = lv === 0 ? 0.0012 : 0.003;
    for (const t of ts) {
      if (t - last < minGap || t1 - t < minGap) continue;
      last = t;
      const dc = Math.min(t - t0, t1 - t);
      S.push({
        x: p[0] + tx * t,
        y: p[1] + ty * t,
        nx: N[k][0],
        ny: N[k][1],
        s: D.len[k] + t,
        c: 0.4 * (1 - ss(0, 0.012, dc)),
        lip: lipB,
        e: k,
        r: 1,
      });
    }
  }
  return S;
}
function rampLines(D, lv) {
  //
  const e = Math.min(D.F.ease, D.cut.tw * 0.3),
    W = D.cut.tw - e;
  if (D.F.seat) return lv >= 2 ? [W - e, W + e] : [W * 0.5, W - e, W - e * 0.4, W + e * 0.4, W + e];
  if (lv >= 2) return [W - e * 0.6, W + e * 0.6];
  if (lv === 1) return [W * 0.5, W - e * 0.6, W + e * 0.6];
  return [W * 0.4, W - e, W - e * 0.33, W + e * 0.33, W + e];
}

/*                                   */
export function bodyLevel(D, lv) {
  if (lv >= 3) return flatLevel(D);
  const L = LV[lv],
    { F, K } = D,
    M = new Mesh();
  const S = loop(D, lv),
    n = S.length;
  const dmg = D.damage.length > 0,
    hasLip = D.kind.includes(2);
  const scale = clamp(D.rin / 0.03, 0.35, 1);
  const ks = 0.45 + 0.55 * clamp(K, 0, 2.5);
  const floor = -F.thick - 0.004;
  const lotR = 0.85 + 0.3 * hash2(D.seed, 3, 9);
  //
  let maxIn = 0;
  for (const p of S) {
    const w1 = lv < 2 ? n1(p.s / 0.045, D.seed) * 0.7 + n1(p.s / 0.017, D.seed + 1) * 0.3 : 0;
    const w2 = lv < 2 ? n1(p.s / 0.03, D.seed + 2) : 0;
    const soft = 1 + F.cornerSoft * p.c * Math.min(K, 1.5) * (lv < 2 ? 1 : 0);
    const vary = (1 + F.waveR * w1 * K) * lotR;
    const kk = mix(ks, 0.8 + 0.2 * ks, p.lip);
    p.rw = mix(F.round, F.lipRound, p.lip) * soft * vary * scale * kk;
    p.rd = mix(F.roundDrop, F.lipDrop, p.lip) * (1 + 0.5 * (soft - 1)) * (1 + 0.6 * (vary - 1)) * scale * kk;
    p.m = p.mitre || 1;
    p.ox = p.x;
    p.oy = p.y;
    const off = F.wave * w2 * K * (1 - p.lip * 0.7);
    p.x += p.nx * off;
    p.y += p.ny * off;
    if (dmg) {
      let dx = D.C[0] - p.x,
        dy = D.C[1] - p.y,
        l = Math.hypot(dx, dy) || 1;
      dx /= l;
      dy /= l;
      //
      for (const q of D.damage) {
        const o = Math.abs(wrapS(D, p.s - q.s)) / (q.len / 2);
        if (o > 2.2) continue;
        const w = (1 - ss(1.2, 2.2, o)) * 0.85;
        dx = mix(dx, -q.nx, w);
        dy = mix(dy, -q.ny, w);
      }
      const m = Math.hypot(dx, dy) || 1;
      p.dx = dx / m;
      p.dy = dy / m;
      p.dl = l;
    } else if (lv < 2) {
      //
      const dx = D.C[0] - p.ox,
        dy = D.C[1] - p.oy,
        l = Math.hypot(dx, dy) || 1,
        cs = Math.max(0.4, -(dx * p.nx + dy * p.ny) / l);
      p.dx = dx / l / cs;
      p.dy = dy / l / cs;
      p.dl = l * cs;
    } else {
      p.dx = -p.nx * p.m;
      p.dy = -p.ny * p.m;
      p.dl = 1;
    }
    p.d = dmg ? biteAt(D, p.s, p.x, p.y, p.dx, p.dy, lv) : null;
    p.b = p.d ? p.d.b : 0;
    p.w = p.d ? p.d.w : 0;
    p.in = p.d ? Math.max(p.rw, p.b + p.rw * (1 - p.w)) : p.rw;
    maxIn = Math.max(maxIn, p.in);
  }
  //
  const banded = dmg || lv < 2;
  let core;
  if (banded) {
    let k = 1;
    for (const p of S) {
      const dx = D.C[0] - p.ox,
        dy = D.C[1] - p.oy,
        l = Math.hypot(dx, dy) || 1;
      const cs = Math.max(0.35, (dx * p.dx + dy * p.dy) / l);
      const need = dmg ? (p.in + 0.002) / cs : ((p.in + F.wave * K + 0.0012) / p.dl) * l;
      k = Math.min(k, 1 - need / l);
    }
    k = Math.max(k, 0.25);
    core = S.map((p) => [D.C[0] + (p.ox - D.C[0]) * k, D.C[1] + (p.oy - D.C[1]) * k]);
    for (const p of S) {
      const lim = p.dl * (1 - k) * 0.9;
      if (p.in > lim) {
        p.in = lim;
        p.b = Math.min(p.b, lim);
      }
    }
    if (dmg) {
      //
      let last = -1e9;
      const a0 = Math.atan2(S[0].oy - D.C[1], S[0].ox - D.C[0]);
      for (const p of S) {
        const ang = () => {
          let a = Math.atan2(p.y + p.dy * p.in - D.C[1], p.x + p.dx * p.in - D.C[0]) - a0;
          while (a < -0.5) a += 2 * Math.PI;
          while (a > 2 * Math.PI + 0.5) a -= 2 * Math.PI;
          return a;
        };
        let a = ang();
        if (a <= last + 1e-4) {
          const l = p.dl;
          p.dx = (D.C[0] - p.x) / l;
          p.dy = (D.C[1] - p.y) / l;
          a = ang();
        }
        last = Math.max(last, a);
      }
    }
  } else core = S.map((p) => [p.x + p.dx * p.in, p.y + p.dy * p.in]);
  const gv = (x, y, ao = 1) => {
    const [z, gx, gy] = face(D, x, y, lv);
    return M.vert(x, y, z, -gx, -gy, 1, x, y, 0, ao);
  };
  const coreIds = core.map((c) => gv(c[0], c[1]));
  fillCore(M, D, core, coreIds, lv, gv);
  let edgeIds = coreIds;
  if (banded) {
    const E = S.map((p) => [p.x + p.dx * p.in, p.y + p.dy * p.in]);
    edgeIds = E.map((q) => gv(q[0], q[1]));
    let wide = 0;
    for (let i = 0; i < n; i++) wide = Math.max(wide, Math.hypot(E[i][0] - core[i][0], E[i][1] - core[i][1]));
    const rows = D.cut && lv < 2 ? clamp(Math.ceil(wide / (lv ? 0.03 : 0.015)), 1, 4) : 1;
    let prev = coreIds;
    for (let r = 1; r <= rows; r++) {
      const cur =
        r === rows ? edgeIds : E.map((q, i) => gv(mix(core[i][0], q[0], r / rows), mix(core[i][1], q[1], r / rows)));
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        M.quad(MAT.glaze, prev[i], cur[i], cur[j], prev[j]);
      }
      prev = cur;
    }
  }
  const P2 = (p, o) => [p.x - p.dx * o, p.y - p.dy * o]; //
  const R1 = L.prof,
    R2 = dmg ? L.frac : 0,
    R3 = hasLip ? (lv === 0 ? 3 : lv === 1 ? 2 : 1) : 1;
  const wallD = F.seat ? 0.022 : Math.min(F.thick, F.feltDepth * 1.8 + F.recess * 1.3 * Math.min(K, 1.8) + 0.009);
  for (let i = 0; i < n; i++) {
    const p = S[i],
      col = [];
    const e0 = P2(p, -p.in),
      [z0, gx, gy] = face(D, e0[0], e0[1], lv);
    const zw = face(D, p.x, p.y, lv)[0];
    const burn = p.d?.q.burn,
      w = burn ? 0 : p.w;
    const rimT = F.glazeT * (0.7 + 0.3 * K);
    let zEnd = 0,
      oEnd = 0;
    for (let r = 1; r <= R1; r++) {
      const t = r / R1,
        an = ((t * Math.PI) / 2) * 0.92;
      const ca = Math.cos(an),
        sa = Math.sin(an);
      let o = -p.in * (1 - sa),
        dz = -p.rd * (1 - ca);
      let nh = sa / Math.max(p.in, 1e-4),
        nv = ca / Math.max(p.rd, 1e-4);
      if (burn) {
        //
        const dd = p.d.q.depth * (0.5 + 0.5 * clamp(p.b / p.d.q.bite));
        o = mix(o, -p.in * (1 - t), p.w);
        dz = mix(dz, -dd * (1 - (1 - t) * (1 - t)) - p.rd * 0.3 * t * t, p.w);
        nh = mix(nh, (2 * dd * (1 - t)) / Math.max(p.in, 1e-4) + 0.4 * t, p.w);
        nv = mix(nv, 1, p.w);
      }
      const nl = Math.hypot(nh, nv);
      nh /= nl;
      nv /= nl;
      if (w > 0) {
        o = mix(o, -p.in + 0.00012 * t, w);
        dz = mix(dz, -rimT * t, w);
        nh = mix(nh, 1, w);
        nv = mix(nv, 0.1, w);
      }
      const q = P2(p, o),
        z = mix(z0, zw, t * (1 - w)) + dz,
        k0 = 1 - t;
      col.push({
        x: q[0],
        y: q[1],
        z,
        nx: p.nx * nh - gx * k0,
        ny: p.ny * nh - gy * k0,
        nz: nv,
        o,
        ao: mix(1, 0.92, t),
      });
      zEnd = z;
      oEnd = o;
    }
    let zLow = zEnd,
      oLow = oEnd;
    if (dmg) {
      const q = p.d?.q;
      for (let r = 0; r <= R2; r++) {
        const t = r / R2;
        let o = oEnd,
          z = zEnd - 0.0003 * t,
          ao = 0.9;
        if (w > 0) {
          const depth = q.depth * (0.4 + 0.6 * Math.sqrt(clamp(p.b / q.bite)));
          const reach = -0.0003,
            run = Math.max(0, reach - oEnd);
          //
          const wallR = Math.min(run * 0.8, depth * 0.75),
            wallT = R2 >= 3 ? 0.4 : 0.5,
            under = Math.min(0.0008, depth * 0.2);
          let oc, zc;
          if (t <= wallT) {
            const u = t / wallT;
            oc = oEnd - under * Math.sin(Math.PI * u) + wallR * u * u;
            zc = zEnd - depth * 0.8 * u;
          } else {
            const u = (t - wallT) / (1 - wallT);
            oc = oEnd + mix(wallR, run, u);
            zc = zEnd - depth * (0.8 + 0.15 * u + 0.2 * u * u * u);
          }
          if (r > 0 && lv < 2) {
            const pt0 = P2(p, oc);
            const g = j2(pt0[0] / 0.008, pt0[1] / 0.008, q.seed + 5),
              g2 = lv === 0 ? j2(pt0[0] / 0.0032, pt0[1] / 0.0032, q.seed + 6) : 0;
            const amp = Math.min(0.0026, depth * 0.45) * Math.min(1, t * 2.5) * (0.6 + 0.4 * K);
            zc = Math.min(zEnd - 0.0004, zc + (g * 0.9 + g2 * 0.6) * amp);
            oc += g2 * amp * 0.6;
          }
          //
          ao = mix(0.9, 0.5 + 0.5 * t, w);
          o = mix(o, oc, w);
          z = mix(z, zc, w);
        }
        const pt = P2(p, o);
        col.push({ x: pt[0], y: pt[1], z, nx: p.nx, ny: p.ny, nz: 0.6, o, ao, fr: t });
        zLow = z;
        oLow = o;
      }
    }
    const lipness = ss(0, 1, p.lip);
    const bottomJ = Math.min(zLow - 0.001, zw - wallD);
    const bottom = mix(bottomJ, floor, lipness);
    const bedTop = -F.thick + F.bedH;
    for (let r = 0; r <= R3; r++) {
      let o = oLow,
        z,
        ao,
        bed = 0;
      if (R3 === 1) {
        z = r ? bottom : zLow;
        ao = r ? 0.5 : 0.85;
      } else {
        const zj = mix(zLow, bottomJ, r / R3);
        const bt = Math.min(bedTop, zLow - 0.001),
          rv = F.reveal * Math.min(K, 1.5);
        const [zl, ol, al, bd] = (
          R3 === 3
            ? [
                [zLow, oLow, 1, 0],
                [bt + 0.0004, oLow - 0.0002, 0.85, 0],
                [bt - 0.0003, oLow - 0.0002 - rv, 0.5, 1],
                [floor, oLow - 0.0002 - rv, 0.5, 1],
              ]
            : [
                [zLow, oLow, 1, 0],
                [bt, oLow - 0.0003, 0.8, 0],
                [floor, oLow - 0.0003 - rv, 0.5, 1],
              ]
        )[r];
        bed = bd;
        z = mix(zj, zl, lipness);
        o = mix(oLow, ol, lipness);
        ao = mix(mix(0.85, 0.5, r / R3), al, lipness);
      }
      const pt = P2(p, o);
      col.push({ x: pt[0], y: pt[1], z, nx: p.nx, ny: p.ny, nz: mix(0.35, 0.05, p.lip), o, ao, low: r, bed });
    }
    p.col = col;
    p.z0 = z0;
    p.zw = zw;
    p.cw = w;
  }
  const g = D.gap;
  const occJ = (p, c) => {
    const half = g[p.e] || F.gap / 2,
      rise = Math.max(0, p.zw - c.z - p.rd * 0.4);
    return [
      p.nx,
      p.ny,
      Math.max(0.0003, 2 * half - c.o),
      rise,
      Math.max(0.0003, c.o + p.in * 0.6),
      Math.max(0, p.z0 - c.z - p.rd * 0.3),
    ];
  };
  const idR = S.map((p) =>
    p.col
      .slice(0, R1)
      .map((c) =>
        M.vert(
          c.x,
          c.y,
          c.z,
          c.nx,
          c.ny,
          c.nz,
          c.x + p.nx * (p.z0 - c.z) * 0.25,
          c.y + p.ny * (p.z0 - c.z) * 0.25,
          0,
          c.ao,
        ),
      ),
  );
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    let a = edgeIds[i],
      b = edgeIds[j];
    for (let r = 0; r < R1; r++) {
      M.quad(MAT.glaze, a, idR[i][r], idR[j][r], b);
      a = idR[i][r];
      b = idR[j][r];
    }
  }
  let base = R1;
  if (dmg) {
    //
    for (const p of S)
      if (p.cw > 0.5 && !p.lip) {
        const c = p.col[R1 + R2];
        p.skirt = { ...c, z: c.z - 0.008, nx: p.nx, ny: p.ny, nz: 0.3, ao: 1, fr: 1.2 };
      }
    const idF = S.map((p) =>
      [...p.col.slice(R1, R1 + R2 + 1), ...(p.skirt ? [p.skirt] : [])].map((c) => {
        const dx = dmg ? -p.dx : p.nx,
          dy = dmg ? -p.dy : p.ny;
        return M.vert(
          c.x,
          c.y,
          c.z,
          c.nx,
          c.ny,
          c.nz,
          c.x + p.nx * (p.z0 - c.z),
          c.y + p.ny * (p.z0 - c.z),
          c.fr,
          c.ao,
          [dx, dy, 1, 0, Math.max(0.0002, c.o + p.in), Math.max(0, p.z0 - c.z)],
        );
      }),
    );
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        m = S[i].cw + S[j].cw > 0.6 ? MAT.chip : MAT.wall;
      if (!S[i].cw && !S[j].cw) {
        M.quad(m, idF[i][0], idF[i][R2], idF[j][R2], idF[j][0]);
        continue;
      }
      for (let r = 0; r < R2; r++) M.quad(m, idF[i][r], idF[i][r + 1], idF[j][r + 1], idF[j][r]);
      if (S[i].skirt && S[j].skirt) M.quad(MAT.chip, idF[i][R2], idF[i][R2 + 1], idF[j][R2 + 1], idF[j][R2]);
    }
    M.smooth(MAT.chip);
    M.smooth(MAT.wall);
    base = R1 + R2 + 1;
  }
  const idL = S.map((p) =>
    p.col.slice(base).map((c) => {
      const dep = Math.max(0, p.zw - c.z),
        wd = Math.max(0, p.col[base].z - c.z);
      return M.vert(
        c.x,
        c.y,
        c.z,
        c.nx,
        c.ny,
        c.nz,
        c.x + p.nx * dep,
        c.y + p.ny * dep,
        p.lip > 0.5 ? dep : wd,
        c.ao,
        p.lip > 0.5 ? null : occJ(p, c),
      );
    }),
  );
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n,
      lip = S[i].lip + S[j].lip > 1;
    if (S[i].skirt && S[j].skirt) continue;
    if (!lip && R3 > 1 && !S[i].lip && !S[j].lip) {
      M.quad(MAT.wall, idL[i][0], idL[i][R3], idL[j][R3], idL[j][0]);
      continue;
    }
    if (S[i].skirt && S[j].skirt) continue;
    for (let r = 0; r < R3; r++) {
      const bed = lip && S[i].col[base + r + 1].bed && S[j].col[base + r + 1].bed;
      M.quad(lip ? (bed ? MAT.bed : MAT.lip) : MAT.wall, idL[i][r], idL[i][r + 1], idL[j][r + 1], idL[j][r]);
    }
  }
  if (hasLip && lv < 2) {
    M.smooth(MAT.lip);
    M.smooth(MAT.bed);
  }
  return M.done(0, { level: lv });
}

function fillCore(M, D, core, ids, lv, gv) {
  const n = core.length,
    L = LV[lv];
  const pts = core.slice(),
    all = ids.slice();
  const N = core.map((A, k) => outN(A, core[(k + 1) % n]));
  //
  let maxIn = 0;
  for (const c of core) maxIn = Math.max(maxIn, inside(D.W, D.N, c[0], c[1]));
  const ok = (x, y, m) => inside(D.W, D.N, x, y) > maxIn + m;
  const add = (x, y) => {
    pts.push([x, y]);
    all.push(gv(x, y));
  };
  if (D.cut) {
    const { nx, ny, d } = D.cut,
      tx = -ny,
      ty = nx;
    let t0 = 1e9,
      t1 = -1e9;
    for (const c of core) {
      const t = c[0] * tx + c[1] * ty;
      t0 = Math.min(t0, t);
      t1 = Math.max(t1, t);
    }
    const st = lv === 0 ? 0.03 : lv === 1 ? 0.06 : 0.08;
    for (const dd of rampLines(D, lv)) {
      const m = Math.max(1, Math.round((t1 - t0) / st));
      for (let i = 0; i <= m; i++) {
        const t = mix(t0, t1, (i + 0.5) / (m + 1)),
          o = d - dd;
        const x = nx * o + tx * t,
          y = ny * o + ty * t;
        if (ok(x, y, 0.004)) add(x, y);
      }
    }
  }
  if (lv < 2) {
    const st = L.core;
    for (let i = -4; i <= 4; i++)
      for (let j = -4; j <= 4; j++) {
        const x = D.C[0] + (i + 0.5 * (j & 1)) * st,
          y = D.C[1] + j * st * 0.866;
        if (!ok(x, y, st * 0.35)) continue;
        if (D.cut && D.cut.d - D.cut.nx * x - D.cut.ny * y < D.cut.tw + D.F.ease + st * 0.4) continue;
        add(x, y);
      }
  }
  if (pts.length === n && lv === 2 && !D.cut) {
    //
    for (let k = 1; k < n - 1; k++) M.tri(MAT.glaze, ids[0], ids[k], ids[k + 1]);
    return;
  }
  if (pts.length === n) add(D.C[0], D.C[1]);
  const T = delaunay(pts);
  for (let k = 0; k < T.length; k += 3) M.tri(MAT.glaze, all[T[k]], all[T[k + 1]], all[T[k + 2]]);
}

function flatLevel(D) {
  const M = new Mesh(),
    cut = D.cut && D.cut.base ? { ...D.cut, drop: D.cut.base } : D.cut;
  const pieces = cut
    ? [
        [clip(D.poly, cut.nx, cut.ny, cut.d - cut.tw), 0],
        [clip(D.poly, -cut.nx, -cut.ny, -(cut.d - cut.tw)), 1],
      ]
    : [[D.poly, 0]];
  for (const [pp, on] of pieces) {
    if (pp.length < 3 || area(pp) < 1e-7) continue;
    const ids = pp.map((q) => {
      const d = cut ? cut.d - cut.nx * q[0] - cut.ny * q[1] : 0,
        z = cut ? taperZ(cut, d, 0) : 0,
        s = on ? (cut.drop / cut.tw) * D.rampShade : 0;
      return M.vert(q[0], q[1], z, on ? cut.nx * s : 0, on ? cut.ny * s : 0, 1, q[0], q[1], 0, 1);
    });
    for (let k = 1; k < ids.length - 1; k++) M.tri(cut ? MAT.flatCut : MAT.flat, ids[0], ids[k], ids[k + 1]);
  }
  for (let k = 0; k < D.poly.length; k++)
    if (D.kind[k] === 2) {
      const A = D.poly[k],
        B = D.poly[(k + 1) % D.poly.length],
        e = D.N[k],
        h = (q) => (cut ? taperZ(cut, cut.d - cut.nx * q[0] - cut.ny * q[1], 0) : 0),
        lo = -D.F.thick - 0.004;
      const v = (q, z, ao) => M.vert(q[0], q[1], z, e[0], e[1], 0, q[0] + e[0] * -z, q[1] + e[1] * -z, -z, ao);
      M.quad(MAT.lip, v(A, h(A), 1), v(B, h(B), 1), v(B, lo, 0.55), v(A, lo, 0.55));
    }
  return M.done(0, { level: 3 });
}

//

/* 
                                                                                                                  
                                                                                                                             
 */
export function jointLevel(spec, lv) {
  if (lv >= 3) return new Mesh().done(0, { level: 3 });
  const F = { ...FORM, ...(spec.form || {}) },
    K = F.strength,
    L = LV[lv],
    M = new Mesh();
  const len = spec.len,
    hw = spec.width / 2,
    seed = (spec.seed || 1) * 13 + 5,
    R = rng(seed);
  const ends = spec.ends || [0, 0],
    zAt = spec.zAt || (() => 0);
  const amp = Math.min(K, 2);
  if (F.seat) return seatJoint(spec, lv, F, M, seed, R);
  const depth = (spec.depth ?? F.feltDepth) * (0.7 + 0.3 * amp);
  //
  const runs = [];
  const nr = spec.recess ?? (R() < 0.3 ? 1 : 0);
  //
  for (let i = 0; i < nr; i++) {
    const l = Math.min(len * 0.35, 0.015 + R() * 0.025);
    runs.push({
      c: (R() - 0.5) * (len - l) * 0.7,
      l,
      d: F.recess * (0.7 + 0.6 * R()) * amp,
      side: R() < 0.7 ? (R() < 0.5 ? -1 : 1) : 0,
    });
  }
  const tufts = [];
  const nt = spec.tufts ?? Math.floor(R() * 3.2 * Math.min(1.5, len / 0.14));
  for (let i = 0; i < nt; i++)
    tufts.push({
      c: (R() - 0.5) * len * 0.85,
      l: 0.006 + R() * 0.008,
      h: F.tuft * (0.5 + 0.8 * R()) * amp,
      side: R() < 0.5 ? -1 : 1,
    });
  const bias = (R() - 0.5) * 0.0005 * amp,
    ph = R() * 50,
    open = ends[0] === 2 || ends[1] === 2;
  const layer = (x, side) => {
    let z = -depth + side * bias;
    if (lv < 2) {
      z += n1(x / 0.05 + ph, seed) * 0.0004 * amp + n1(x / 0.035 + ph, seed + 3 + side) * 0.0003 * amp;
      if (lv === 0) z += n1(x / 0.014 + ph, seed + 7 + side) * 0.0003 * amp;
    } else z += n1(x / 0.05 + ph, seed) * 0.0004 * amp;
    for (const r of runs)
      z -= r.d * (!r.side || r.side === side ? 1 : 0.3) * (1 - ss(r.l / 2 - 0.006, r.l / 2 + 0.006, Math.abs(x - r.c)));
    if (lv < 2)
      for (const t of tufts)
        if (t.side === side) {
          const u = (x - t.c) / t.l;
          if (Math.abs(u) < 1) z += t.h * (1 - u * u);
        }
    //
    for (let e = 0; e < 2; e++) {
      const de = e ? len / 2 - x : x + len / 2;
      if (ends[e] === 1) z += depth * 0.45 * (1 - ss(0, 0.014, de));
      else if (ends[e] === 2) z -= 0.0025 * (1 - ss(0.004, 0.018, de));
      else z -= 0.0003 * (1 - ss(0, 0.008, de));
    }
    return Math.min(z, -0.0003);
  };
  //
  //
  const back = -Math.min(0.004, len * 0.2);
  const ext0 = ends[0] === 2 ? back : hw * 0.6,
    ext1 = ends[1] === 2 ? back : hw * 0.6;
  //
  const kc = 0.75 + 0.25 * Math.min(K, 2);
  const flare = (x) => {
    let f = 0;
    for (let e = 0; e < 2; e++) {
      if (ends[e] === 2) continue;
      const r = (ends[e] ? F.knotCorner : F.corner) * kc,
        T = r * 0.577 + hw * 0.577,
        de = Math.max(0, e ? len / 2 - x : x + len / 2);
      if (de < T) {
        const s = T - de;
        f = Math.max(f, r - Math.sqrt(Math.max(0, r * r - s * s)));
      }
    }
    return Math.min(f, Math.max(0.009, F.knotCorner * 0.3));
  };
  const x0 = -len / 2 - ext0,
    x1 = len / 2 + ext1;
  const segs = Math.max(lv === 2 ? 1 : 2, Math.round(len / L.fseg));
  let xs = [];
  for (let i = 0; i <= segs; i++) xs.push(mix(x0, x1, i / segs));
  if (lv < 2) {
    for (const t of tufts.slice(0, 2)) if (lv === 0) xs.push(t.c - t.l, t.c, t.c + t.l);
    if (ends[0] === 2) xs.push(x0 + 0.01);
    if (ends[1] === 2) xs.push(x1 - 0.01);
    for (const r of runs)
      xs.push(r.c - r.l / 2 - 0.004, r.c - r.l / 2 + 0.005, r.c + r.l / 2 - 0.005, r.c + r.l / 2 + 0.004);
  }
  for (let e = 0; e < 2; e++)
    if (ends[e] !== 2)
      for (const q of lv === 0 ? [0.006, 0.016] : lv === 1 ? [0.012] : [0.016])
        if (q < len * 0.4) xs.push(e ? len / 2 - q : q - len / 2);
  if (spec.breaks) for (const b of spec.breaks) xs.push(b);
  xs = xs.filter((x) => x >= x0 && x <= x1).sort((a, b) => a - b);
  const nearRun = (x) =>
    (lv < 2 && runs.some((r) => Math.abs(x - r.c) < r.l / 2 + 0.006)) || Math.abs(x) > len / 2 - 0.02;
  xs = xs.filter(
    (x, i, A) =>
      i === 0 || i === A.length - 1 || (x - A[i - 1] > (nearRun(x) ? 0.004 : L.fseg * 0.3) && x1 - x > L.fseg * 0.3),
  );
  //
  const sm = F.seam * amp;
  //
  const tuck = open ? 1.25 : 1.5;
  const prof =
    L.fprof === 6
      ? [
          [-tuck, 0.0012, -1],
          [-0.85, 0.0002, -1],
          [-0.3, 0, -1],
          [0, sm, 0],
          [0.3, 0, 1],
          [0.85, 0.0002, 1],
          [tuck, 0.0012, 1],
        ]
      : L.fprof === 4
        ? [
            [-tuck, 0.001, -1],
            [-0.5, 0, -1],
            [0, sm * 0.7, 0],
            [0.5, 0, 1],
            [tuck, 0.001, 1],
          ]
        : [
            [-tuck, 0.0005, -1],
            [0, 0, 0],
            [tuck, 0.0005, 1],
          ];
  let prev = null;
  for (const x of xs) {
    const along = lv < 2 ? 0.92 + 0.08 * n1(x / 0.08 + ph, seed + 21) : 0.92;
    const za = layer(x, -1),
      zb = layer(x, 1),
      z0 = zAt(clamp(x, -len / 2, len / 2));
    const wander = lv < 2 ? n1(x / 0.03 + ph, seed + 11) * 0.15 * amp : 0;
    const fl = flare(x);
    const row = prof.map(([a, dr, side]) => {
      const aa = Math.abs(a) < 1 ? a + wander * (1 - Math.abs(a)) : a;
      const y = aa * hw + Math.sign(a) * fl * Math.min(1, Math.abs(a)),
        crest = side < 0 ? za : side > 0 ? zb : Math.min(za, zb);
      const z = crest - dr * (lv === 0 && side === 0 ? 0.7 + 0.6 * (n1(x / 0.015, seed + 12) * 0.5 + 0.5) : 1);
      const dep = -z;
      //
      const sky = hw / Math.hypot(hw, Math.max(0, -crest));
      let sunk = 0;
      if (lv < 2)
        for (const r of runs)
          sunk = Math.max(
            sunk,
            (!r.side || !side || r.side === side ? 1 : 0.3) *
              (1 - ss(r.l / 2 - 0.006, r.l / 2 + 0.006, Math.abs(x - r.c))),
          );
      const ao = clamp(0.4 + 0.6 * sky, 0.4, 1) * along * (1 - 0.3 * sunk * Math.min(1, amp));
      const rim = F.roundDrop * 0.55;
      return M.vert(x, y, z0 + z, 0, 0, 1, x, aa * hw, dep, ao, [
        0,
        1,
        Math.max(0.0002, hw + fl - y + F.round * 0.3),
        Math.max(0, dep - rim),
        Math.max(0.0002, hw + fl + y + F.round * 0.3),
        Math.max(0, dep - rim),
      ]);
    });
    if (prev) for (let k = 0; k < row.length - 1; k++) M.quad(MAT.felt, prev[k], row[k], row[k + 1], prev[k + 1]);
    prev = row;
  }
  if (lv < 2) M.smooth(MAT.felt);
  return M.done(0, { level: lv });
}
//
//
function seatJoint(spec, lv, F, M, seed, R) {
  const len = spec.len,
    hw = spec.width / 2,
    ends = spec.ends || [0, 0],
    zAt = spec.zAt || (() => 0);
  const depth = spec.depth,
    burn = spec.burn || 0,
    ph = R() * 50,
    bias = (R() - 0.5) * 0.0003;
  const back = -Math.min(0.004, len * 0.2);
  const x0 = -len / 2 - (ends[0] === 2 ? back : hw * 0.6),
    x1 = len / 2 + (ends[1] === 2 ? back : hw * 0.6);
  const flare = (x) => {
    let f = 0;
    for (let e = 0; e < 2; e++) {
      if (ends[e] === 2) continue;
      const r = ends[e] ? F.knotCorner : F.corner,
        T = r * 0.577 + hw * 0.577,
        de = Math.max(0, e ? len / 2 - x : x + len / 2);
      if (de < T) {
        const s = T - de;
        f = Math.max(f, r - Math.sqrt(Math.max(0, r * r - s * s)));
      }
    }
    return Math.min(f, 0.008);
  };
  const segs = burn ? (lv === 0 ? Math.max(2, Math.round(len / 0.02)) : lv === 1 ? 2 : 1) : 1;
  let xs = [];
  for (let i = 0; i <= segs; i++) xs.push(mix(x0, x1, i / segs));
  for (let e = 0; e < 2; e++)
    if (ends[e] !== 2)
      for (const q of lv === 0 ? [0.005, 0.012] : [0.01]) if (q < len * 0.4) xs.push(e ? len / 2 - q : q - len / 2);
  if (spec.breaks) for (const b of spec.breaks) xs.push(b);
  xs = xs
    .filter((x) => x >= x0 && x <= x1)
    .sort((a, b) => a - b)
    .filter((x, i, A) => i === 0 || i === A.length - 1 || (x - A[i - 1] > 0.004 && x1 - x > 0.004));
  //
  const tuck = 1 + (burn ? 0.005 : 0.003) / hw;
  const prof =
    burn && lv < 2
      ? [
          [-tuck, 0.0004],
          [-0.9, 0],
          [-0.12, 0],
          [0.12, 0],
          [0.9, 0],
          [tuck, 0.0004],
        ]
      : lv < 2
        ? [
            [-tuck, 0.0004],
            [-0.9, 0],
            [0.9, 0],
            [tuck, 0.0004],
          ]
        : [
            [-tuck, 0.0001],
            [tuck, 0.0001],
          ];
  let prev = null;
  for (const x of xs) {
    const z0 = zAt(clamp(x, -len / 2, len / 2)),
      fl = flare(x);
    const row = prof.map(([a, dr]) => {
      const side = a < 0 ? -1 : 1;
      let z = -depth;
      //
      if (burn) z += side * bias + n1(x / 0.04 + ph, seed + side) * 0.0015;
      for (let e = 0; e < 2; e++) if (ends[e] === 2) z -= 0.002 * (1 - ss(0.004, 0.018, e ? len / 2 - x : x + len / 2));
      z = Math.min(z, -0.0001) - dr;
      const y = a * hw + side * fl * Math.min(1, Math.abs(a));
      const w = Math.abs(a) > 1 ? side * (hw + 0.001) : y;
      return M.vert(x, y, z0 + z, 0, 0, 1, x, w, -z, 1, [0, 1, hw, -z, hw, -z]);
    });
    if (prev) for (let k = 0; k < row.length - 1; k++) M.quad(MAT.felt, prev[k], row[k], row[k + 1], prev[k + 1]);
    prev = row;
  }
  return M.done(0, { level: lv });
}
/*                                                                                       */
export function knotLevel(spec, lv) {
  if (lv >= 3) return new Mesh().done(0, { level: 3 });
  const F = { ...FORM, ...(spec.form || {}) },
    K = F.strength,
    L = LV[lv],
    M = new Mesh();
  const seed = (spec.seed || 1) * 17 + 3,
    R = rng(seed),
    kr = (spec.r ?? F.knot) * (0.85 + 0.3 * R());
  const top = F.seat ? -0.0002 : -F.feltDepth * (0.15 + 0.3 * R()),
    foot = F.seat ? -0.0022 : -F.feltDepth - 0.0015;
  const lobe = [0, 1, 2].map(() => 0.8 + 0.45 * R()),
    tw = (R() - 0.5) * 0.5;
  const spread = F.seat ? 1 : 1 + (F.knotCorner - 0.009) * 40;
  const rad = (an) => {
    const k = ((Math.round(an / 2.0944) % 3) + 3) % 3;
    const c = Math.cos(3 * an);
    return kr * spread * (1.3 + 1.0 * Math.pow(Math.max(0, c * 0.5 + 0.5), 2.2) * lobe[k]);
  };
  const occ = (x, y, z) => {
    const l = Math.hypot(x, y) || 1;
    return [x / l, y / l, 0.006, Math.max(0, -z - 0.001), 0.006, Math.max(0, -z - 0.001)];
  };
  const ctr = M.vert(0, 0, top, 0, 0, 1, 0, 0, -top, 1, [1, 0, 0.006, 0.0005, 0.006, 0.0005]);
  let prev = null;
  for (let r = 1; r <= L.kring; r++) {
    const t = r / L.kring,
      row = [];
    for (let i = 0; i < L.kseg; i++) {
      const an = (i / L.kseg) * Math.PI * 2,
        rr = rad(an) * t * (lv === 2 ? 1.1 : 1);
      const x = Math.cos(an) * rr,
        y = Math.sin(an) * rr;
      let z = mix(top, foot, Math.pow(t, 2.2));
      if (lv < 2) {
        //
        const fold = Math.cos(3 * (an + tw * t));
        z += (0.0005 * fold + 0.0004 * n2(x / 0.003, y / 0.003, seed)) * Math.sin(Math.PI * t) * Math.min(K, 1.8);
      }
      const ao = mix(1, 0.6, t);
      row.push(M.vert(x, y, z, (x / (rr || 1)) * t * 0.6, (y / (rr || 1)) * t * 0.6, 1, x, y, -z, ao, occ(x, y, z)));
    }
    for (let i = 0; i < L.kseg; i++) {
      const j = (i + 1) % L.kseg;
      if (prev) M.quad(MAT.knot, prev[i], row[i], row[j], prev[j]);
      else M.tri(MAT.knot, ctr, row[i], row[j]);
    }
    prev = row;
  }
  if (lv < 2) M.smooth(MAT.knot);
  return M.done(0, { level: lv });
}

//

function heightField(Lm, box, N) {
  const [x0, y0, sx, sy] = box,
    H = new Float32Array(N * N).fill(-1),
    V = Lm.v,
    I = Lm.i;
  for (let k = 0; k < I.length; k += 3) {
    const a = I[k] * 10,
      b = I[k + 1] * 10,
      c = I[k + 2] * 10;
    const ax = ((V[a] - x0) / sx) * N,
      ay = ((V[a + 1] - y0) / sy) * N,
      bx = ((V[b] - x0) / sx) * N,
      by = ((V[b + 1] - y0) / sy) * N,
      cx = ((V[c] - x0) / sx) * N,
      cy = ((V[c + 1] - y0) / sy) * N;
    const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(den) < 1e-9) continue;
    const i0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
      i1 = Math.min(N - 1, Math.ceil(Math.max(ax, bx, cx)));
    const j0 = Math.max(0, Math.floor(Math.min(ay, by, cy))),
      j1 = Math.min(N - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = i + 0.5,
          py = j + 0.5,
          w0 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / den,
          w1 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / den,
          w2 = 1 - w0 - w1;
        if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
        const z = w0 * V[a + 2] + w1 * V[b + 2] + w2 * V[c + 2];
        if (z > H[j * N + i]) H[j * N + i] = z;
      }
  }
  return H;
}
/*                                                                                                      */
export function measure(levels, floorErr = [0, 0.0004, 0.0012, 0.004]) {
  const V = levels[0].v;
  if (!V.length) return levels;
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9;
  for (let k = 0; k < V.length; k += 10) {
    x0 = Math.min(x0, V[k]);
    x1 = Math.max(x1, V[k]);
    y0 = Math.min(y0, V[k + 1]);
    y1 = Math.max(y1, V[k + 1]);
  }
  const box = [x0, y0, x1 - x0 || 1e-3, y1 - y0 || 1e-3],
    N = 96,
    A = heightField(levels[0], box, N);
  let prev = 0;
  for (let l = 1; l < levels.length; l++) {
    let e = floorErr[l] ?? prev * 2;
    if (levels[l].i.length) {
      const B = heightField(levels[l], box, N),
        d = [];
      for (let k = 0; k < A.length; k++) if (A[k] > -1 && B[k] > -1) d.push(Math.abs(A[k] - B[k]));
      d.sort((p, q) => p - q);
      if (d.length) e = Math.max(e, d[Math.floor(d.length * 0.98)]);
    }
    levels[l].error = prev = Math.max(e, prev * 1.5);
  }
  levels[0].error = 0;
  return levels;
}

/*                                                          */
export function generate(spec, { levels = 4, errors = true } = {}) {
  let out;
  if (spec.type === 'joint') out = [0, 1, 2, 3].slice(0, levels).map((l) => jointLevel(spec, l));
  else if (spec.type === 'knot') out = [0, 1, 2, 3].slice(0, levels).map((l) => knotLevel(spec, l));
  else {
    const D = spec.W ? spec : describe(spec);
    if (!D) return null;
    out = [0, 1, 2, 3].slice(0, levels).map((l) => bodyLevel(D, l));
  }
  return errors ? measure(out) : out;
}
