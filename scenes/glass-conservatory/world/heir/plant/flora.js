import { rng, clamp, mix, ss, noise } from './util.js';
import { sunDir, camera } from './world.js';

export const FLORA = {
  walk: {
    on: false,
    t: 12.9,
    seed: 17,
    groups: [
      [0.55, 0.2, 0.9],
      [0.0, -0.1, 1.15],
      [-0.6, 0.25, 1.2],
    ],
    drop: 0.07,
    size: [0.85, 1.1],
    pull: 0.28,
    reach: 0.11,
    jitter: 0.05,
    edge: 0.09,
    leaf: 1.15,
    shade: 0.58,
    shaded: 0.3,
    band: 0.3,
    calm: 0.75,
    side: 0.78,
    lit: 1.15,
    dome: 0.5,
    dose: 0.8,
    spread: 0.3,
    rich: -0.15,
    gain: 1.22,
  },
  perch: {
    on: true,
    t: 8,
    seed: 9,
    dome: 0.6,
    side: 0.62,
    lit: 1.35,
    deep: 0.12,
    inner: 0.8,
    throat: 0.8,
    through: 0.6,
    floret: 0.97,
    tilt: 0.35,
    dose: 0.75,
    calm: 0.7,
    spread: 0.2,
    rich: 0,
    gain: 1.18,
  },
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const at3 = (A, v) => [A[v * 3], A[v * 3 + 1], A[v * 3 + 2]];
const put3 = (A, v, p) => {
  A[v * 3] = p[0];
  A[v * 3 + 1] = p[1];
  A[v * 3 + 2] = p[2];
};

function turn(a, b) {
  const c = cross(a, b),
    s = len(c),
    d = dot(a, b);
  if (s < 1e-5) return (v) => v;
  const k = c.map((x) => x / s);
  return (v) => {
    const q = cross(k, v),
      e = dot(k, v) * (1 - d);
    return [v[0] * d + q[0] * s + k[0] * e, v[1] * d + q[1] * s + k[1] * e, v[2] * d + q[2] * s + k[2] * e];
  };
}

function parse(part, J) {
  const g = part.geometry,
    spans = part.hrBloomSpans,
    { D, lib } = J,
    S = D.S,
    P = g.position,
    E = g.extra,
    I = g.index;
  if (!spans?.length || !g.position || !E) return null;
  const groups = D.H.groups.filter((q) => q.bin === part.hrBloom);
  const kinds = new Map();
  const kindOf = (id) => {
    let k = kinds.get(id);
    if (k) return k;
    const o = lib.lib[id];
    let pet = 0,
      leaf = 0,
      r = 0,
      top = 0;
    for (let i = 0; i < o.n; i++) {
      const a = o.v0 + i,
        e = lib.X[lib.E[a] * 4];
      if (e === 1) {
        pet++;
        r = Math.max(r, Math.hypot(lib.P[a * 3], lib.P[a * 3 + 2]));
      }
      if (e === 0) leaf++;
      top = Math.max(top, lib.P[a * 3 + 1]);
    }
    kinds.set(id, (k = { floret: !leaf, pet, r, top }));
    return k;
  };
  const plants = [];
  for (const [i0, i1, root, , ph] of spans) {
    const G = groups.find((q) => q.phase === ph);
    if (!G || i1 <= i0) return null;
    let v = Infinity;
    for (let t = i0; t < i1; t++) if (I[t] < v) v = I[t];
    let ni = 0;
    const organs = [],
      stems = [];
    for (let r = G.r0; r < G.r0 + G.nr; r++) {
      const id = S.rec[r * 12],
        o = lib.lib[id],
        k = kindOf(id);
      organs.push({ v0: v, n: o.n, o, k, p: at3(P, v) });
      v += o.n;
      ni += o.ni;
    }
    for (let s = G.s0; s < G.s0 + G.ns; s++) {
      const h = S.stem[s * 8],
        seg = S.stem[s * 8 + 1];
      const ring = (i) => {
        const c = [0, 0, 0];
        for (let j = 0; j < seg; j++) {
          const q = (v + i * seg + j) * 3;
          c[0] += P[q] / seg;
          c[1] += P[q + 1] / seg;
          c[2] += P[q + 2] / seg;
        }
        return c;
      };
      stems.push({ v0: v, n: h * seg, h, seg, r0: S.stem[s * 8 + 4] * 5e-5, a: ring(0), b: ring(h - 1) });
      v += h * seg;
      ni += (h - 1) * seg * 6;
    }
    if (ni !== i1 - i0) return null;
    for (const f of organs) {
      if (!f.k.floret) continue;
      const c = [0, 0, 0],
        m = [0, 0, 0];
      let nf = 0,
        nm = 0;
      for (let i = 0; i < f.n; i++) {
        const a = f.o.v0 + i,
          y = lib.P[a * 3 + 1],
          q = (f.v0 + i) * 3;
        if (y < 0.0015) {
          for (let j = 0; j < 3; j++) c[j] += P[q + j];
          nf++;
        }
        if (y > f.k.top * 0.6) {
          for (let j = 0; j < 3; j++) m[j] += P[q + j];
          nm++;
        }
      }
      if (!nf || !nm) continue;
      f.p = c.map((x) => x / nf);
      f.m = m.map((x) => x / nm);
      f.d = norm(sub(f.m, f.p));
    }
    const heads = [];
    for (const s of stems) {
      if (s.h !== 2) continue;
      if (s.r0 > 0.0015) heads.push({ base: s.a, hub: s.b, d: norm(sub(s.b, s.a)), stalk: s, stems: [], fl: [] });
      else if (heads.length) heads[heads.length - 1].stems.push(s);
    }
    const fl = organs.filter((f) => f.k.floret && f.m);
    if (heads.length) {
      const far = (e, h) => len(sub(e.p, add(h.hub, h.d, 0.02)));
      for (const e of fl) {
        e.h = -1;
        for (let j = 0; j < heads.length && e.h < 0; j++)
          for (const s of heads[j].stems)
            if (len(sub(s.b, e.p)) < 0.004) {
              e.h = j;
              e.st = s;
              break;
            }
      }
      let lo = 0;
      for (let i = 0; i < fl.length; i++) {
        const e = fl[i];
        if (e.h < 0) {
          let hi = heads.length - 1;
          for (let j = i + 1; j < fl.length; j++)
            if (fl[j].h >= 0) {
              hi = Math.max(lo, fl[j].h);
              break;
            }
          e.h = lo;
          for (let j = lo + 1; j <= hi; j++) if (far(e, heads[j]) < far(e, heads[e.h])) e.h = j;
        }
        lo = Math.max(lo, e.h);
        if (far(e, heads[e.h]) < 0.12) heads[e.h].fl.push(e);
      }
    }
    const live = heads.filter((h) => h.fl.length > 2);
    for (const h of live) {
      const c = [0, 0, 0],
        d = [0, 0, 0];
      for (const f of h.fl)
        for (let j = 0; j < 3; j++) {
          c[j] += f.m[j] / h.fl.length;
          d[j] += f.d[j];
        }
      h.d = norm(add(norm(d), h.d, 0.5));
      let w = 0;
      for (const f of h.fl) {
        const q = sub(f.m, c);
        w = Math.max(w, len(add(q, h.d, -dot(q, h.d))));
      }
      h.c = c;
      h.R = Math.max(0.02, w);
      h.o = add(c, h.d, -0.55 * h.R);
      for (const f of h.fl) {
        const q = sub(f.m, h.o);
        f.rad = len(q);
        f.out = norm(q);
      }
      h.rm = h.fl.reduce((s, f) => s + f.rad, 0) / h.fl.length;
      h.pl = plants.length;
    }
    plants.push({ root, organs, stems, heads: live, v0: organs[0]?.v0 ?? stems[0].v0, v1: v });
  }
  return plants;
}

function glaze(K, S = 0.9) {
  const q = Math.max(K, 1e-4) / S,
    b = Math.sqrt(q * (q + 2)),
    a = 1 + q,
    e = Math.exp(-Math.min(b * S, 20)),
    e2 = e * e;
  return (1 - e2) / (a + b - (a - b) * e2);
}
const SHAPE = [0.03, 1, 0.6];
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

function dose(d0, k, hold = 0.7) {
  const a = SHAPE.map((s) => glaze(d0 * s + 0.01)),
    b = SHAPE.map((s) => glaze(d0 * k * s + 0.01)),
    m = (lum(a) / lum(b)) ** hold;
  return a.map((v, i) => (b[i] / v) * m);
}

function paint(g, lib, f, o) {
  const C = g.color,
    N = g.normal,
    E = g.extra;
  for (let i = 0; i < f.n; i++) {
    const v = f.v0 + i,
      q = v * 4,
      a = f.o.v0 + i;
    const petal = E[q] === 1;
    const c0 = C[q],
      c1 = C[q + 1],
      c2 = C[q + 2];
    if (!petal && c0 < c1 * 1.3) {
      const k = mix(1, o.light, 0.7);
      C[q] *= k;
      C[q + 1] *= k;
      C[q + 2] *= k;
      continue;
    }
    const u = petal && f.k.r > 0 ? clamp(Math.hypot(lib.P[a * 3], lib.P[a * 3 + 2]) / f.k.r) : 0.6;
    let L = o.light * mix(o.throat ?? 1, 1, ss(0.1, 0.7, u));
    const deep = clamp(1 - L, 0, 0.7) * (o.rich ?? 0);
    let r = c0 * o.tint[0] * L * (1 + deep * 0.6),
      gg = c1 * o.tint[1] * L * (1 - deep * 0.5),
      b = c2 * o.tint[2] * L * (1 - deep * 0.35);
    if (o.through) {
      const t = o.through * ss(0.35, 1, u);
      r *= 1 + t;
      gg *= 1 + t * 0.8;
      b *= 1 + t * 0.5;
    }
    const top = Math.max(r, gg, b),
      cap = top > 0.22 ? 0.22 / top : 1;
    C[q] = r * cap;
    C[q + 1] = gg * cap;
    C[q + 2] = b * cap;
    C[q + 3] = clamp(C[q + 3] * (o.ao ?? 1), 0.15, 1);
    if (petal && o.dome) {
      const n = at3(N, v);
      if (dot(n, o.n) > -0.2) put3(N, v, norm(mix3(n, o.n, o.dome)));
    }
  }
}

function moveAll(g, part, f, R) {
  const P = g.position,
    N = g.normal;
  for (let v = part.v0; v < part.v0 + part.n; v++) {
    put3(P, v, f(at3(P, v)));
    if (R) put3(N, v, R(at3(N, v)));
  }
}

function view(t) {
  const c = camera(t),
    f = norm(sub(c.at, c.eye)),
    r = norm(cross(f, [0, 1, 0])),
    u = cross(r, f);
  return {
    eye: c.eye,
    f,
    r,
    u,
    sc: (p) => {
      const d = sub(p, c.eye),
        z = dot(d, f);
      return [dot(d, r) / z, dot(d, u) / z, z];
    },
  };
}

function walk(g, lib, plants, O, d0) {
  const r = rng(O.seed),
    V = view(O.t),
    sun = norm(sunDir()),
    H = plants.flatMap((p) => p.heads);
  if (H.length < 8) return null;
  const P = g.position,
    C = g.color;
  for (const h of H) h.s = V.sc(h.c);
  const q = (j, f) => {
    const a = H.map((h) => h.s[j]).sort((x, y) => x - y);
    return a[Math.floor(f * (a.length - 1))];
  };
  const mid = [0, 1].map((j) => q(j, 0.5)),
    ext = [0, 1].map((j) => Math.max(1e-3, (q(j, 0.95) - q(j, 0.05)) / 2));
  const sunSide = dot(sun, V.r) > 0 ? 1 : -1;
  const ab = (s) => [(sunSide * (s[0] - mid[0])) / ext[0], (s[1] - mid[1]) / ext[1]];
  const asp = ext[0] / ext[1];
  const K = O.groups.map(([a, b, w]) => ({ a, b, w }));
  const dist = (p, k) => Math.hypot((p[0] - k.a) * asp, (p[1] - k.b) * 1.1) / k.w;
  const near = (p) => {
    let i = 0,
      da = 1e9,
      db = 1e9;
    K.forEach((k, j) => {
      const d = dist(p, k);
      if (d < da) {
        db = da;
        da = d;
        i = j;
      } else if (d < db) db = d;
    });
    return [i, da, db];
  };
  for (const h of H) h.ab = ab(h.s);
  for (let it = 0; it < 4; it++) {
    const acc = K.map(() => [0, 0, 0]);
    for (const h of H) {
      const [i] = near(h.ab);
      acc[i][0] += h.ab[0];
      acc[i][1] += h.ab[1];
      acc[i][2]++;
    }
    acc.forEach((c, i) => {
      if (c[2]) {
        K[i].a = mix(K[i].a, c[0] / c[2], 0.6);
        K[i].b = mix(K[i].b, c[1] / c[2], 0.6);
      }
    });
  }
  const field = (a, b) => {
    const n = noise(a * 2.2 + 3.1, b * 1.6 + 7.7, O.seed) - 0.5;
    const band = Math.exp(-(((a - O.band - b * 0.45 + n * 0.25) / 0.16) ** 2));
    return band + 0.8 * ss(-0.55, -1.05, a + n * 0.4) + 0.5 * ss(-0.4, -1.2, b) + 0.4 * n;
  };
  const fs = H.map((h) => field(...h.ab)).sort((x, y) => x - y),
    cut = fs[Math.floor(fs.length * (1 - O.shaded))];
  const shadeAt = (p) => ss(cut - 0.08, cut + 0.12, field(p[0], p[1]));
  for (const h of H) {
    const [i, da, db] = near(h.ab);
    h.g = i;
    h.seam = db - da;
    h.rim = Math.hypot(h.ab[0], h.ab[1] * 0.9);
    h.rank = h.seam + (r() - 0.5) * 0.25;
  }
  const order = H.slice().sort((x, y) => x.rank - y.rank),
    nd = Math.round(H.length * O.drop);
  order.forEach((h, i) => {
    h.gone = i < nd;
    h.tuck = i >= nd && i < nd * 2 ? 1 : 0;
  });
  const tone = K.map(() => (r() - 0.5) * O.spread);
  const right = [V.r[0], 0, V.r[2]];
  for (const h of H) {
    const k = K[h.g],
      z = h.s[2];
    let da = (k.a - h.ab[0]) * ext[0] * z * O.pull,
      db = (k.b - h.ab[1]) * ext[1] * z * O.pull * 0.7;
    h.out = 0;
    if (h.rim > 0.85 && r() < 0.55) {
      h.out = 1;
      const e = O.edge * mix(0.5, 1.2, r()),
        l = Math.hypot(h.ab[0] * asp, h.ab[1]) || 1;
      da = ((h.ab[0] * asp) / l) * e;
      db = (h.ab[1] > -0.2 ? 0.6 : -0.2) * e * mix(0.4, 1, r());
    }
    db += (r() - 0.3) * O.jitter;
    da = clamp(da, -O.reach, O.reach);
    db = clamp(db, -O.reach * 0.25, O.reach * 0.6);
    h.sh = [right[0] * da * sunSide, db, right[2] * da * sunSide];
    h.outDir = [right[0] * Math.sign(da) * sunSide, 0, right[2] * Math.sign(da) * sunSide];
  }
  const key = norm(add(add(sun, V.r, 0.4 * sunSide), V.f, 0.1));
  for (const pl of plants) {
    const hs = pl.heads;
    const warp = (p) => {
      if (!hs.length) return p;
      let w = 0,
        x = 0,
        y = 0,
        z = 0,
        top = 0;
      for (const h of hs) {
        const dx = p[0] - h.base[0],
          dy = (p[1] - h.base[1]) * 0.6,
          dz = p[2] - h.base[2],
          d = dx * dx + dy * dy + dz * dz + 1e-4,
          e = 1 / (d * d);
        w += e;
        x += h.sh[0] * e;
        y += h.sh[1] * e;
        z += h.sh[2] * e;
        top += (h.base[1] - pl.root[1]) * e;
      }
      const f = clamp((p[1] - pl.root[1]) / Math.max(0.2, top / w)),
        m = (f * f) / w;
      return [p[0] + x * m, p[1] + y * m, p[2] + z * m];
    };
    for (const lf of pl.organs) {
      if (lf.k.floret) continue;
      const p = at3(P, lf.v0),
        s = ab(V.sc(p)),
        up = p[1] - pl.root[1];
      const [, da, db] = near(s),
        gap = up > 0.3 ? ss(0.7, 0.1, db - da) : 0,
        k = mix(1, O.leaf, gap);
      const to = warp(p);
      const L = mix(1, mix(1, O.shade, 0.6), shadeAt(s));
      for (let v = lf.v0; v < lf.v0 + lf.n; v++) {
        const i = v * 3;
        P[i] = to[0] + (P[i] - p[0]) * k;
        P[i + 1] = to[1] + (P[i + 1] - p[1]) * k;
        P[i + 2] = to[2] + (P[i + 2] - p[2]) * k;
        C[v * 4] *= L;
        C[v * 4 + 1] *= L;
        C[v * 4 + 2] *= L;
      }
    }
    const own = new Set();
    for (const h of hs) {
      own.add(h.stalk);
      for (const s of h.stems) own.add(s);
    }
    for (const st of pl.stems)
      if (!own.has(st))
        for (let i = 0; i < st.h; i++) {
          const v0 = st.v0 + i * st.seg,
            c = [0, 0, 0];
          for (let j = 0; j < st.seg; j++) for (let m = 0; m < 3; m++) c[m] += P[(v0 + j) * 3 + m] / st.seg;
          const d = sub(warp(c), c);
          for (let j = 0; j < st.seg; j++) for (let m = 0; m < 3; m++) P[(v0 + j) * 3 + m] += d[m];
        }
    const pt = (r() - 0.5) * O.spread * 0.5;
    for (const h of hs) {
      const sh = sub(warp(h.base), h.base),
        parts = [...h.fl, ...h.stems, h.stalk];
      if (h.gone) {
        for (const e of parts) {
          const b = at3(P, e.v0);
          moveAll(g, e, () => b);
        }
        continue;
      }
      const k = (h.tuck ? O.size[0] : mix(O.size[1] * 0.95, O.size[1] * 1.06, r())) * (h.out ? 0.95 : 1);
      let to = add(h.d, [(r() - 0.5) * 0.4, 0.05, (r() - 0.5) * 0.4]);
      if (h.out) to = add(to, h.outDir, 0.5);
      const R = turn(h.d, norm(to)),
        piv = add(h.base, sh);
      const X = (p) => add(piv, R(sub(p, h.base)), k);
      for (const e of [...h.fl, ...h.stems]) moveAll(g, e, X, R);
      const st = h.stalk;
      for (let i = 0; i < st.h; i++) {
        const w = i / (st.h - 1);
        moveAll(g, { v0: st.v0 + i * st.seg, n: st.seg }, (p) => mix3(add(p, sh), X(p), w));
      }
      const sd = shadeAt(ab(V.sc(add(h.c, sh)))),
        L0 = mix(1, O.shade, sd) * O.gain * mix(0.94, 1.05, r());
      const tint = dose(d0, O.dose * (1 + tone[h.g] + pt + (r() - 0.5) * O.spread) * mix(1, O.calm, sd), 1);
      for (const f of h.fl) {
        const n = R(f.out),
          l = ss(-0.5, 0.7, dot(n, key));
        paint(g, lib, f, {
          tint,
          light: L0 * mix(mix(O.side, 0.85, sd), O.lit, l),
          ao: mix(0.8, 1.1, l * (1 - sd * 0.6)),
          dome: O.dome,
          n,
          throat: 0.95,
          rich: O.rich,
        });
      }
    }
  }
  return { heads: H.length, dropped: nd };
}

function perch(g, lib, plants, O, d0) {
  const r = rng(O.seed),
    V = view(O.t),
    sun = norm(sunDir());
  let n = 0;
  for (const pl of plants)
    for (const h of pl.heads) {
      n++;
      const k0 = O.dose * (1 + (r() - 0.5) * O.spread),
        L0 = O.gain * mix(0.96, 1.04, r());
      const eye = norm(sub(V.eye, h.c));
      const across = dot(sun, V.r) >= 0 ? 1 : -1,
        key = norm(add(add(sun, V.r, 0.5 * across), eye, -0.1));
      let mu = 0,
        mw = 0;
      for (const f of h.fl) {
        const w = 0.2 + Math.max(0, dot(f.out, eye));
        mu += dot(f.out, key) * w;
        mw += w;
      }
      mu /= mw;
      const X = norm(cross(h.d, [0.3, 0.1, 1])),
        Z = cross(h.d, X),
        la = r() * 6.283;
      for (const f of h.fl) {
        const az = Math.atan2(dot(f.out, Z), dot(f.out, X)),
          lobe = Math.cos(az * 4 + la);
        const push = (r() - 0.5) * 2 * O.deep * 0.7 + lobe * O.deep * 0.4,
          rel = clamp((f.rad / h.rm - 1) / 0.12 + push / O.deep, -1, 1);
        const sh = f.out.map((x) => x * push * h.R),
          k = O.floret * mix(0.95, 1.05, r());
        const R = turn(f.d, norm(add(f.d, [(r() - 0.5) * O.tilt, (r() - 0.5) * O.tilt, (r() - 0.5) * O.tilt])));
        moveAll(g, f, (p) => add(add(f.m, R(sub(p, f.m)), k), sh), R);
        if (f.st) {
          const st = f.st,
            end = add(add(f.m, R(sub(f.p, f.m)), k), sh),
            dv = sub(end, f.p);
          for (let i = 0; i < st.h; i++) {
            const w = i / (st.h - 1);
            moveAll(g, { v0: st.v0 + i * st.seg, n: st.seg }, (p) => add(p, dv, w));
          }
        }
        const nd = dot(f.out, key) - mu,
          l = ss(-0.55, 0.5, nd);
        const rim = 1 - Math.abs(dot(f.out, eye)),
          back = ss(0.4, 0.9, rim) * ss(-0.5, 0.3, nd);
        const light = L0 * mix(O.side, O.lit, l) * mix(O.inner, 1.06, ss(-1, 0.8, rel));
        paint(g, lib, f, {
          tint: dose(d0, k0 * mix(O.calm, 1, l), 1),
          light,
          ao: mix(0.75, 1.2, l * 0.6 + 0.4 * (rel * 0.5 + 0.5)),
          dome: O.dome,
          n: f.out,
          throat: O.throat,
          through: O.through * back,
          rich: O.rich,
        });
      }
    }
  return { heads: n };
}

export async function shapeFlora(parts, E) {
  const t = E?.options?.tune || {},
    on = (k) => !(t[k] != null && +t[k] === 0);
  if (!on('hrflora') || !E?.hrBloomJob || E.genOpts?.draft) return parts;
  const t0 = performance.now(),
    st = (E.hrFlora = {});
  try {
    const J = await E.hrBloomJob;
    for (const [name, fn, d0] of [
      ['walk', walk, 1.55],
      ['perch', perch, 2.7],
    ]) {
      const k = 'hrflora_' + name;
      if (t[k] == null ? !FLORA[name].on : !on(k)) continue;
      const part = parts.find((p) => p?.hrBloom === name && p.geometry);
      if (!part || part.hrFlora) continue;
      const plants = parse(part, J);
      if (!plants) {
        st[name] = 'skipped';
        continue;
      }
      const g = part.geometry;
      part.geometry = { ...g, position: g.position.slice(), normal: g.normal.slice(), color: g.color.slice() };
      part.hrFlora = 1;
      st[name] = fn(part.geometry, J.lib, plants, FLORA[name], d0);
    }
  } catch (e) {
    st.error = String(e.stack || e);
    if (t.hstrict) throw e;
    console.warn('flora: ' + e);
  }
  st.ms = Math.round(performance.now() - t0);
  return parts;
}
