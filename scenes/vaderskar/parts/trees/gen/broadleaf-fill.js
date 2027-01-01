import {
  clamp,
  sat,
  mix,
  ss,
  vnoise3,
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  perp,
  ortho,
  lerp3,
  qrot,
  quatFrom,
} from './util.js';
import { UP, TAU, GOLD } from './broadleaf-leaf.js';

export function makeVolume(bodies) {
  const NU = 24,
    NA = 32;
  for (const B of bodies) {
    B.T = new Float32Array((NU + 1) * NA);
    B.C = new Float32Array((NU + 1) * 2);
    B.cdf = new Float32Array(NU + 1);
    const hgt = B.y1 - B.y0;
    let acc = 0;
    B.Rmax = 0;
    for (let j = 0; j <= NU; j++) {
      const u = j / NU,
        c = B.at(B.y0 + u * hgt);
      B.C[j * 2] = c[0];
      B.C[j * 2 + 1] = c[1];
      for (let i = 0; i < NA; i++) {
        const r = Math.max(0.02, B.rad((i / NA) * TAU, u));
        B.T[j * NA + i] = r;
        B.Rmax = Math.max(B.Rmax, r);
      }
    }
    B.mean = new Float32Array(NU + 1);
    for (let j = 0; j <= NU; j++) {
      let s = 0;
      for (let i = 0; i < NA; i++) s += B.T[j * NA + i];
      B.mean[j] = s / NA;
    }
    for (let j = 0; j < NU; j++) {
      const r = (B.mean[j] + B.mean[j + 1]) / 2,
        dr = B.mean[j + 1] - B.mean[j];
      acc += r * Math.hypot(hgt / NU, dr);
      B.cdf[j + 1] = acc;
    }
    B.area = acc * TAU;
    B.cap = Math.PI * B.mean[0] * B.mean[0];
  }
  const radAt = (B, a, u) => {
    let fa = (a / TAU) * NA;
    fa = ((fa % NA) + NA) % NA;
    const i = fa | 0,
      i1 = (i + 1) % NA,
      ta = fa - i;
    const fu = sat(u) * NU,
      j = Math.min(NU - 1, fu | 0),
      tu = fu - j,
      T = B.T;
    return mix(mix(T[j * NA + i], T[j * NA + i1], ta), mix(T[(j + 1) * NA + i], T[(j + 1) * NA + i1], ta), tu);
  };
  const cAt = (B, u) => {
    const fu = sat(u) * NU,
      j = Math.min(NU - 1, fu | 0),
      tu = fu - j;
    return [mix(B.C[j * 2], B.C[j * 2 + 2], tu), mix(B.C[j * 2 + 1], B.C[j * 2 + 3], tu)];
  };
  const depthB = (B, p) => {
    const hgt = B.y1 - B.y0,
      u = (p[1] - B.y0) / hgt;
    const c = cAt(B, u),
      dx = p[0] - c[0],
      dz = p[2] - c[1],
      r = Math.hypot(dx, dz),
      a = Math.atan2(dz, dx);
    const uu = sat(u),
      rs = radAt(B, a, uu),
      e = 0.06;
    const sl =
      (radAt(B, a, Math.min(1, uu + e)) - radAt(B, a, Math.max(0, uu - e))) /
      ((Math.min(1, uu + e) - Math.max(0, uu - e)) * hgt);
    let d = (rs - r) / Math.sqrt(1 + sl * sl);
    if (u > 1) d = Math.min(d, 0) - (u - 1) * hgt;
    else d = Math.min(d, (1 - u) * hgt + 0.05);
    d = Math.min(d, p[1] - B.y0 + (B.under || 0));
    return d;
  };
  const depth = (p) => {
    let d = -1e9;
    for (const B of bodies) d = Math.max(d, depthB(B, p));
    return d;
  };
  const surf = (B, a, u) => {
    const hgt = B.y1 - B.y0,
      c = cAt(B, u),
      r = radAt(B, a, u),
      e = 0.05;
    const u0 = Math.max(0, u - e),
      u1 = Math.min(1, u + e),
      sl = (radAt(B, a, u1) - radAt(B, a, u0)) / ((u1 - u0) * hgt);
    const ca = Math.cos(a),
      sa = Math.sin(a);
    return { p: [c[0] + ca * r, B.y0 + u * hgt, c[1] + sa * r], n: norm([ca, -sl, sa]), r, a, u, B };
  };
  const pickU = (B, x) => {
    const t = x * B.cdf[NU];
    let j = 0;
    while (j < NU - 1 && B.cdf[j + 1] < t) j++;
    return (j + (t - B.cdf[j]) / (B.cdf[j + 1] - B.cdf[j] || 1)) / NU;
  };
  let total = 0;
  for (const B of bodies) total += B.area;
  const pickB = (x) => {
    let t = x * total;
    for (const B of bodies) {
      t -= B.area;
      if (t <= 0) return B;
    }
    return bodies[bodies.length - 1];
  };
  const mn = [1e9, 1e9, 1e9],
    mx = [-1e9, -1e9, -1e9];
  for (const B of bodies)
    for (let j = 0; j <= NU; j++) {
      mn[0] = Math.min(mn[0], B.C[j * 2] - B.Rmax);
      mx[0] = Math.max(mx[0], B.C[j * 2] + B.Rmax);
      mn[2] = Math.min(mn[2], B.C[j * 2 + 1] - B.Rmax);
      mx[2] = Math.max(mx[2], B.C[j * 2 + 1] + B.Rmax);
      mn[1] = Math.min(mn[1], B.y0);
      mx[1] = Math.max(mx[1], B.y1);
    }
  return { bodies, depth, depthB, surf, pickU, pickB, total, mn, mx, radAt, cAt };
}

class SideViews {
  constructor(H, R) {
    this.cs = Math.max(0.35, Math.max(H, 2 * R) / 28);
    this.n = Math.ceil((2 * R) / this.cs) + 6;
    this.m = Math.ceil(H / this.cs) + 6;
    this.G = [new Float32Array(this.n * this.m), new Float32Array(this.n * this.m)];
  }
  splat(c, mod, gain) {
    const { cs, n, m } = this,
      s = c.scale;
    for (const t of mod.parts) {
      const o = qrot(c.q, t.c),
        x = c.p[0] + o[0] * s,
        y = c.p[1] + o[1] * s,
        z = c.p[2] + o[2] * s,
        a = (t.sil * s * s * gain) / (cs * cs);
      for (let v = 0; v < 2; v++) {
        const fx = (v ? z : x) / cs + n / 2,
          fy = y / cs + 1,
          i = Math.floor(fx),
          j = Math.floor(fy),
          u = fx - i,
          w = fy - j;
        if (i < 0 || j < 0 || i >= n - 1 || j >= m - 1) continue;
        const G = this.G[v],
          k = j * n + i;
        G[k] += a * (1 - u) * (1 - w);
        G[k + 1] += a * u * (1 - w);
        G[k + n] += a * (1 - u) * w;
        G[k + n + 1] += a * u * w;
      }
    }
  }
  open(p) {
    const { cs, n, m } = this;
    let o = 0;
    for (let v = 0; v < 2; v++) {
      const i = Math.round((v ? p[2] : p[0]) / cs + n / 2),
        j = Math.round(p[1] / cs + 1);
      if (i >= 0 && j >= 0 && i < n && j < m) o += Math.exp(-this.G[v][j * n + i]);
    }
    return o / 2;
  }
  cover() {
    const { n, m } = this;
    let s = 0,
      c = 0;
    for (const G of this.G) {
      let mean = 0,
        cnt = 0;
      for (let k = 0; k < G.length; k++)
        if (G[k] > 0) {
          mean += G[k];
          cnt++;
        }
      mean /= Math.max(1, cnt);
      for (let j = 1; j < m - 1; j++)
        for (let i = 1; i < n - 1; i++) {
          const k = j * n + i,
            S =
              (G[k - n - 1] +
                G[k - n] +
                G[k - n + 1] +
                G[k - 1] +
                G[k] +
                G[k + 1] +
                G[k + n - 1] +
                G[k + n] +
                G[k + n + 1]) /
              9;
          if (S > mean * 0.2) {
            s += 1 - Math.exp(-(G[k] * 0.6 + S * 0.4));
            c++;
          }
        }
    }
    return c ? s / c : 0;
  }
}

function sideArea(vol) {
  let A = 0;
  const NU = 16;
  for (const B of vol.bodies) {
    let a = 0;
    for (let j = 0; j < NU; j++) a += (2 * B.mean[Math.round(((j + 0.5) / NU) * 24)] * (B.y1 - B.y0)) / NU;
    A = vol.bodies.length > 1 ? Math.max(A, a) + (A ? a * 0.3 : 0) : a;
  }
  return A;
}

export function fillCrown(ctx, vol, o) {
  const { R, S, kit, P, H, Rc, crownBase, crownH, wk } = ctx;
  const nz = R() * 40;
  const cr0 = clamp((P.clumpR ?? 0.7) * clamp(H / 9, 0.6, 1.3), 0.3, 1.6);
  const clumps = [];
  const nC = Math.round(clamp(vol.total / (cr0 * cr0 * (P.clumpSp ?? 2.6)), 6, 160));
  let az = R() * TAU;
  for (let i = 0, tries = 0; clumps.length < nC && tries < nC * 8; tries++, i++) {
    const B = vol.pickB(R());
    az += GOLD + R.r(-0.5, 0.5);
    const u = mix(0.02, 0.97, vol.pickU(B, R()));
    const s = vol.surf(B, az, u);
    if (vol.bodies.length > 1 && vol.depth(mad(s.p, s.n, 0.15)) > 0) continue;
    const g = o.gap(s.p, az, u);
    if (g > 0.35 + R() * 0.3) continue;
    const r = Math.min(cr0 * R.r(0.7, 1.35), Math.max(0.25, s.r * (P.clumpMax ?? 0.9) + 0.1));
    const c = mad(s.p, s.n, -r * (P.clumpIn ?? 0.62) + R.g() * r * (P.clumpJit ?? 0.15));
    if (clumps.some((q) => len(sub(q.c, c)) < (q.r + r) * 0.55)) continue;
    clumps.push({ c, r, ry: r * (P.clumpFlat ?? 0.85), n: s.n, tone: R.g() * 0.08, vig: R.r(0.75, 1.25), B, u, a: az });
  }
  ctx.clumps = clumps;
  const Rm = Math.max(-vol.mn[0], vol.mx[0], -vol.mn[2], vol.mx[2]) + 0.5;
  const views = new SideViews(H + 0.3, Rm);
  const sideA = sideArea(vol) * (P.sideK ?? 1.15);
  const [cov0, om] = P.cover;
  let cv = ctx.V.fill ?? cov0 - ctx.cr * 0.03;
  if (Array.isArray(ctx.V.cover))
    cv = clamp(cv, ctx.V.cover[0] + 0.03, Math.max(ctx.V.cover[0] + 0.03, ctx.V.cover[1] - 0.03));
  cv = clamp(cv, 0.3, 0.97);
  const leafScale = ctx.V.leafScale ?? kit.leafScale ?? 1;
  const target = (ctx.V.leafArea ?? (-Math.log(1 - cv) * sideA) / (0.5 * om)) * leafScale;
  ctx.target = target;
  ctx.sideA = sideA;
  ctx.cover = cv;
  ctx.big = sat((target - (P.bigFrom ?? 60)) / (P.bigSpan ?? 80));
  const shellD = (P.shellD ?? 0.7) * clamp(Rc / 2.5, 0.6, 1.4);
  const share = P.clumpShare ?? 0.5;
  const minY = Math.max(P.minY ?? 0.3, crownBase - (P.below ?? 0.15));
  const sample = () => {
    let p,
      n,
      cl = null,
      dep,
      B;
    if (clumps.length && R() < share) {
      cl = clumps[Math.floor(R() * clumps.length)];
      let d = R.dir();
      if (dot(d, cl.n) < -0.3 && R() < 0.7) d = mad(d, cl.n, -2 * dot(d, cl.n));
      const k = mix(0.35, 0.92, Math.sqrt(R()));
      p = [cl.c[0] + d[0] * cl.r * k, cl.c[1] + d[1] * cl.ry * k, cl.c[2] + d[2] * cl.r * k];
      n = norm(mad(d, cl.n, 0.7));
      dep = (1 - k) * cl.r;
      B = cl.B;
    } else {
      B = vol.pickB(R());
      const s = vol.surf(B, R() * TAU, vol.pickU(B, R()));
      dep = Math.min(s.r * 0.9 + 0.2, 0.12 + (P.inset ?? 0.1) + -Math.log(1 - R() * 0.97) * shellD);
      p = mad(s.p, s.n, -dep);
      n = s.n;
      if (R() < (P.deep ?? 0.2)) {
        const c = vol.cAt(B, s.u);
        const f = R.r(0.3, 0.8);
        p = [mix(c[0], s.p[0], f), s.p[1] - dep * 0.5, mix(c[1], s.p[2], f)];
        dep = 1.5;
      }
    }
    return { p, n, cl, dep, B };
  };
  const mk = (sm, baseScale) => {
    const p = sm.p;
    if (p[1] < minY) return null;
    const w = ctx.where(p);
    const g = o.gap(p, w.a, w.u);
    if (g > 0.2 && R() < g * 1.1) return null;
    const dens = P.dens ? P.dens(sat(w.u), ctx, p) : 1;
    if (dens < 1 && R() > dens) return null;
    const out = w.r < 0.1 ? [Math.cos(w.a), 0, Math.sin(w.a)] : w.out;
    const d = norm(add(sm.n, [0, P.shootUp ?? 0.35, 0]));
    const c = {
      b: { order: sm.dep > 1 ? 1 : 2 },
      t: 0.8,
      p,
      d,
      n: sm.n,
      cl: sm.cl,
      B: sm.B,
      lobe: o.lobeAt(w.a, w.u),
      tip: R() < 0.4,
      k: 0,
      scale: 1,
      merit: 0,
      out,
      h: sat(w.u),
      shell: clamp(1 - sm.dep / Math.max(0.8, Rc), 0.2, 1.1),
      dep: sm.dep,
      w,
    };
    P.place(c, ctx);
    if (c.skip) return null;
    c.scale = clamp(c.scale * baseScale * R.r(0.9, 1.1), 0.62, 1.4);
    c.q = quatFrom(c.dir, c.up || UP, c.roll || 0);
    const m = kit.modules[c.mod];
    c.c = p;
    c.p = mad(p, qrot(c.q, m.center), -c.scale);
    c.area = m.area * c.scale * c.scale;
    return c;
  };
  let baseScale = ctx.V.modScale ?? mix(P.smallScale ?? 0.9, P.bigScale ?? 1.05, ss(3, 9, H));
  let pa = 0,
    pt = 0,
    pn = 0;
  for (let i = 0; i < 200 && pn < 80; i++) {
    const c = mk(sample(), 1);
    if (!c) continue;
    pa += c.area;
    pt += kit.modules[c.mod].tufts;
    pn++;
  }
  if (!pn) return [];
  const perTuft = pa / pt,
    perInst = pa / pn,
    maxTufts = P.maxTufts ?? 2250;
  const need = target / (perTuft * baseScale * baseScale);
  if (need > maxTufts * 0.85) baseScale *= Math.sqrt(need / (maxTufts * 0.85));
  const nInst = target / (perInst * baseScale * baseScale);
  baseScale = clamp(baseScale, 0.66, 1.36);
  ctx.baseScale = baseScale;
  const want = Math.min(2400, Math.ceil((target / (perInst * baseScale * baseScale)) * (P.over ?? 2.0)) + 30);
  const cands = [];
  const lumpF = 1 / (P.lump ?? 1.2),
    lumpW = P.lumpW ?? 0.35;
  const gen = (cnt) => {
    const out = [];
    for (let i = 0; i < cnt * 5 && out.length < cnt; i++) {
      const c = mk(sample(), baseScale);
      if (!c) continue;
      c.lump = vnoise3(c.c[0] * lumpF + nz, c.c[1] * lumpF * 1.3, c.c[2] * lumpF, 7);
      c.rank =
        R() * (P.randW ?? 1) +
        (c.lump - 0.5) * 2 * lumpW +
        (c.cl ? (c.cl.vig - 1) * 1.2 + 0.2 : 0) -
        c.dep * (P.depW ?? 0.2) +
        c.h * (P.lightW ?? 0.3) * 0.5 +
        c.merit;
      if (wk > 0) c.rank -= wk * 0.6 * sat(-c.out[0]);
      if (P.merit) c.rank += P.merit(c, ctx);
      out.push(c);
    }
    out.sort((a, b) => b.rank - a.rank);
    for (const c of out) cands.push(c);
  };
  gen(want);
  const gain = P.covGain ?? 1.25;
  const avg = perInst * baseScale * baseScale;
  const fc = clamp(Math.sqrt(avg) * 0.75, 0.18, 0.7),
    used = new Map();
  const fk = (p) =>
    ((Math.floor(p[0] / fc) + 256) * 512 + Math.floor(p[1] / fc) + 256) * 512 + Math.floor(p[2] / fc) + 256;
  const chosen = [];
  let area = 0,
    tufts = 0;
  const fixed = ctx.V.leafArea != null;
  const goal = fixed ? 2 : 1 - Math.pow(1 - cv, leafScale);
  const cap = fixed ? target : target * (P.capK ?? 2.2),
    floor = fixed ? target : target * 0.4;
  let done = false,
    since = 0,
    now = 0;
  const every = Math.max(6, Math.round(want / 60));
  const take = (c) => {
    const m = kit.modules[c.mod];
    views.splat(c, m, gain);
    chosen.push(c);
    area += c.area;
    tufts += m.tufts;
    c.taken = true;
    if (++since >= every) {
      since = 0;
      now = views.cover();
    }
    if (tufts >= maxTufts || chosen.length >= 1400 || area >= cap || (now >= goal && area >= floor)) done = true;
  };
  const run = (from, rounds) => {
    for (const allow of rounds) {
      for (let i = from; i < cands.length; i++) {
        if (done) return;
        const c = cands[i];
        if (c.taken) continue;
        const key = fk(c.c),
          u = used.get(key) || 0;
        if (u > 0 && u + c.area * 0.5 > avg * allow) continue;
        if (allow > 1 && allow < 1e8 && views.open(c.c) < (1 - goal) * 0.8) continue;
        used.set(key, u + c.area);
        take(c);
      }
    }
  };
  run(0, [0.5, 1.2, 2.5]);
  for (let k = 0; k < 3 && !done; k++) {
    const from = cands.length;
    gen(Math.ceil(want * 0.6));
    run(from, [1.5 + k, 4 + k * 3]);
  }
  if (!done) run(0, [1e9]);
  ctx.coverEst = views.cover();
  const hc = 0.6,
    hash = new Map();
  const hk = (x, y, z) => ((x + 256) * 512 + y + 256) * 512 + z + 256;
  const all = [];
  const addW = (b, t, p, d) => {
    const e = { b, t, p, d };
    const k = hk(Math.floor(p[0] / hc), Math.floor(p[1] / hc), Math.floor(p[2] / hc));
    let l = hash.get(k);
    if (!l) hash.set(k, (l = []));
    l.push(e);
    all.push(e);
  };
  const addB = (b, t0 = 0) => {
    const n = Math.max(1, Math.ceil((b.len * (1 - t0)) / 0.3));
    for (let i = 0; i <= n; i++) {
      const t = mix(t0, 1, i / n),
        A = S.at(b, t);
      addW(b, t, A.p, A.d);
    }
  };
  const stemMin = Math.max(0.2, crownBase - (P.under ?? 0.3) - 0.2);
  for (const b of S.B) {
    if (b.dead || b.noFol || b.root) continue;
    if (b.order === 0) addB(b, S.tAtY(b, stemMin));
    else addB(b, b.order === 1 ? 0.15 : 0.2);
  }
  const rise = P.shootRise ?? 0.5;
  const cost = (e, p, c) => {
    const dx = p[0] - e.p[0],
      dy = p[1] - e.p[1],
      dz = p[2] - e.p[2],
      l = Math.hypot(dx, dy, dz) + 1e-4;
    const al = (dx * c.out[0] + dz * c.out[2]) / l,
      up = dy / l;
    let k = l * (1.35 - 0.35 * al - 0.3 * (1 - Math.abs(up - rise)));
    if (e.b.order === 0) k = k * (P.stemCost ?? 1.5) + 0.15;
    if (c.B.st && e.b.st && e.b.st !== c.B.st) k += 0.8;
    return k;
  };
  const nearest = (p, c) => {
    const ix = Math.floor(p[0] / hc),
      iy = Math.floor(p[1] / hc),
      iz = Math.floor(p[2] / hc);
    let best = null,
      bc = 1e9;
    for (let r = 1; r <= 4; r++) {
      for (let x = ix - r; x <= ix + r; x++)
        for (let y = iy - r; y <= iy + r; y++)
          for (let z = iz - r; z <= iz + r; z++) {
            if (r > 1 && Math.max(Math.abs(x - ix), Math.abs(y - iy), Math.abs(z - iz)) < r) continue;
            const l = hash.get(hk(x, y, z));
            if (!l) continue;
            for (const e of l) {
              const k = cost(e, p, c);
              if (k < bc) {
                bc = k;
                best = e;
              }
            }
          }
      if (best && bc < r * hc) break;
    }
    if (!best)
      for (const e of all) {
        const k = cost(e, p, c);
        if (k < bc) {
          bc = k;
          best = e;
        }
      }
    return best;
  };
  const order = chosen.slice().sort((a, b) => a.w.r + a.c[1] * 0.3 - (b.w.r + b.c[1] * 0.3));
  const snap = P.snap ?? 0.3,
    maxB = P.maxB ?? 900;
  for (const c of order) {
    const e = nearest(c.p, c);
    const to = sub(c.p, e.p),
      l = len(to);
    if (l < snap || (l < 0.6 && (S.B.length > maxB || S.npts > 9000)) || S.B.length > 1400) {
      c.b = e.b;
      c.t = e.t;
      const m = kit.modules[c.mod],
        want = sub(c.c, e.p);
      if (len(want) > 0.08 && !c.keepDir) {
        c.dir = norm(lerp3(c.dir, norm(want), l < snap ? 0.5 : 0.85));
      }
      c.p = e.p;
      c.c = mad(e.p, qrot(quatFrom(c.dir, c.up || UP, c.roll || 0), m.center), c.scale);
      continue;
    }
    const d1 = mul(to, 1 / l);
    const d0 = norm(add(add(mul(e.d, e.b.order === 0 ? 0.5 : 0.6), d1), [0, P.shootLift ?? 0.25, 0]));
    const dEnd = norm(lerp3(d1, c.dir, 0.5));
    const n = clamp(Math.ceil(l / 0.3), 2, 7),
      pts = [];
    const h0 = mad(e.p, d0, l * 0.35),
      h1 = mad(c.p, dEnd, -l * 0.3);
    const bow = (P.shootBow ?? 0.06) * l;
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        s = 1 - t;
      const q = [0, 1, 2].map(
        (k) => s * s * s * e.p[k] + 3 * s * s * t * h0[k] + 3 * s * t * t * h1[k] + t * t * t * c.p[k],
      );
      q[1] += bow * Math.sin(Math.PI * t);
      pts.push(q);
    }
    const pb = e.b;
    const b = S.add(pts, pb.i, e.t, pb.order + 1, {
      lobe: c.lobe,
      st: pb.st || (pb.order === 0 ? pb : undefined),
      u: c.h,
      fill: true,
    });
    addB(b, 0.3);
    c.b = b;
    c.t = 1;
  }
  for (const c of chosen) {
    c.light = sat(1 - c.dep / 1.4) * 0.6 + c.h * 0.4;
    c.light = sat(c.light + c.n[1] * 0.15);
  }
  return chosen;
}

export function shingle(c, R, { lift = 0.6, poke = 0.35, sky = 0.6, side = 0.6, wind = 0 } = {}) {
  const n = c.n;
  let t = ortho([0, 1, 0], n);
  if (Math.abs(n[1]) > 0.95) t = ortho(c.out, n);
  const s = cross(n, t);
  const a = R.g() * side;
  const along = add(mul(t, Math.cos(a) * (lift < 0 ? -1 : 1)), mul(s, Math.sin(a)));
  c.dir = norm(add(mad(mad(mul(along, Math.abs(lift) + 0.3), n, poke), [0, 1, 0], lift * 0.4), [wind, 0, 0]));
  c.up = norm(mad(n, [0, 1, 0], sky));
}
