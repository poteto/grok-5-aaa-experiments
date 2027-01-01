import { rng, un8, sn8, nrm, perp } from '../geo.js';

const TAU = Math.PI * 2;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const ramp = (y, y0, w) => {
  const e = (y - y0) / w;
  return e > 20 ? y - y0 : w * Math.log1p(Math.exp(e));
};
const K = 1.0,
  TOP = 4.4;

const eligible = (c) => c && c.type === 'birch' && c.d >= 0.07 && ['birch', 'clump', 'dark', 'hero'].includes(c.cls);

function views(S, api) {
  return S.cams.map((c, i) => {
    const a = api.seen(i, 0, 0),
      b = api.seen(i, 1, 0),
      L = Math.hypot(a[0] - c.p[0], a[1] - c.p[2]);
    const ux = (a[0] - c.p[0]) / L,
      uz = (a[1] - c.p[2]) / L,
      k = Math.hypot(b[0] - a[0], b[1] - a[1]) / L;
    return {
      i,
      x: c.p[0],
      z: c.p[2],
      L,
      ux,
      uz,
      k,
      hold: c.hold || 0,
      right: Math.atan2(ux, -uz),
      vis: (d) => c.p[1] + d * k * 0.56 * 1.05,
      proj(x, z) {
        const dx = x - this.x,
          dz = z - this.z,
          d = dx * ux + dz * uz;
        return { d, b: d - L, u: d > 1 ? (-dx * uz + dz * ux) / (d * k) : 99 };
      },
      at(u, d) {
        const s = u * k * d;
        return [this.x + ux * d - uz * s, this.z + uz * d + ux * s];
      },
    };
  });
}

const PLAN = [
  [1, 0.8, 6.0, 'stool', -1, 1, 0.12, 0],
  [1, 0.58, 8.8, 'sweep', 1, 1.15, -0.75, 0.5, { k: 0.85 }],
  [1, -0.12, 10.8, 'post', -1, 1.4, -0.25, 0],
  [1, -0.18, 8.7, 'cross', 1, 1.2, -0.7, 0],
  [1, 0.2, 16.2, 'bow', 1, 0.75, -0.2, 0],
  [0, -0.95, 4.0, 'sweep', 1, 1.15, 0, 0, { k: 0.8 }],
  [0, 0.7, 12.6, 'kink', -1, 0.8, 0, 0],
  [2, 0.14, 5.2, 'lean', 1, 0.85, 0.3, 0.8, { k: 0.8 }],
  [2, 0.96, 4.9, 'fork', -1, 1.25, 0, 0],
  [2, 0.77, 16.4, 'cross', -1, 1.15, -0.3, -3],
  [2, 1.11, 8.8, 'bow', -1, 0.9, 0, 0],
];

function layout(L, S, C, api) {
  const k = S.formK ?? K;
  if (!k) return;
  const V = views(S, api).sort((a, b) => b.hold - a.hold);
  const trees = L.items.filter((it) => !it.far && !it.log && eligible(C[it.a]));
  let n = 0;
  const safe = (it, x, z, pad = 0.3) =>
    api.routeD(x, z) > 3.5 &&
    !api.inWedge(x, z, 0.6) &&
    !api.interfere(x, z, it.r).front &&
    api.shadesFox(x, z, it.h, it.r + pad) <= api.shadesFox(it.x, it.z, it.h, it.r) &&
    !trees.some((o) => o !== it && Math.hypot(o.x - x, o.z - z) < 0.9);
  const shift = (v, it, du, dd = 0) => {
    const p = v.proj(it.x, it.z);
    const [x, z] = v.at(p.u + du / ((p.d + dd) * v.k), p.d + dd);
    if (safe(it, x, z)) {
      it.x = x;
      it.z = z;
      return true;
    }
    return false;
  };
  const cast = (v, it, role, dir, o = {}) => {
    const p = v.proj(it.x, it.z);
    const w = v.right + (dir > 0 ? 0 : Math.PI);
    it.form = {
      role,
      ax: w + it.rot,
      right: v.right + it.rot,
      vis: clamp(v.vis(p.d), 1.2, 2.8),
      sc: it.s,
      g: it.girth,
      k,
      seed: 77 + n++ * 13,
      ...o,
    };
    it.tx = 0;
    it.tz = 0;
  };
  const multi = (it) => C[it.a].stems > 1;
  const byI = Object.fromEntries(V.map((v) => [v.i, v]));
  let hit = 0;
  const plan = [];
  for (const e of PLAN) {
    const v = byI[e[0]];
    if (!v) continue;
    const [x, z] = v.at(e[1], v.L + e[2]);
    let best = null,
      bd = 0.6;
    for (const it of trees) {
      const d = Math.hypot(it.x - x, it.z - z);
      if (d < bd) {
        bd = d;
        best = it;
      }
    }
    if (best) {
      hit++;
      plan.push([v, best, e]);
    }
  }
  const authored = hit >= PLAN.length - 3;
  if (authored)
    for (const [v, it, e] of plan) {
      if (e[6] || e[7]) shift(v, it, e[6] || 0, e[7] || 0);
      cast(v, it, e[3], e[4], { girth: e[5], ...(e[8] || {}) });
    }
  V.forEach((v, vi) => {
    const list = trees
      .map((it) => ({ it, ...v.proj(it.x, it.z) }))
      .filter((t) => t.b > 1 && t.b < 17 && Math.abs(t.u) < (authored ? 1.15 : 1.0));
    for (const t of list)
      t.w = (t.it.r / t.d) * (Math.abs(t.u) < 0.95 ? 1 : 0.6) * (C[t.it.a].cls === 'dark' ? 0.7 : 1);
    list.sort((a, b) => b.w - a.w);
    const have = (r) => list.some((t) => t.it.form?.role === r && Math.abs(t.u) < 0.9);
    const open = (f) => list.filter((t) => !t.it.form && f(t));
    const gap = (a, b) => (b.u - a.u) * a.d * v.k;
    const inward = (t) => (Math.abs(t.u) > 0.55 ? -Math.sign(t.u) : vi % 2 ? -1 : 1);
    const flip = vi === 1 ? -1 : 1;
    if (!authored) {
      if (!have('stool')) {
        const t = open((t) => multi(t.it) && t.b < 13)[0];
        if (t) {
          const dir = inward(t);
          if (Math.abs(t.u) > 0.5 && dir * t.u < 0 && v.k < 0.1) shift(v, t.it, -dir * 0.12);
          cast(v, t.it, 'stool', dir);
        }
      }
      if (!have('sweep')) {
        const t = open((t) => !multi(t.it) && t.it.r > 0.075)[0];
        if (t) {
          let dir = inward(t);
          const o = list.find((o) => o !== t && o.d < t.d && Math.abs(gap(t, o)) < 0.7 && o.it.r > 0.07);
          if (o && !t.it.fixed) {
            const s = Math.sign(gap(o, t)) || 1;
            shift(v, t.it, s * (0.95 - Math.abs(gap(t, o))));
            dir = s;
          } else if (Math.abs(t.u) < 0.4) dir = flip;
          cast(v, t.it, 'sweep', dir, { girth: t.it.r > 0.14 ? 0.82 : 1.25 });
        }
      }
      if (!have('cross')) {
        const cands = open((t) => !multi(t.it) && !t.it.fixed && t.it.r < 0.11 && t.b > 5)
          .map((t) => {
            const o = list
              .filter((o) => o !== t && Math.abs(gap(t, o)) < 1.6 && o.d < t.d + 6 && o.it.form?.role !== 'cross')
              .sort((a, b) => Math.abs(gap(t, a)) - Math.abs(gap(t, b)))[0];
            return { t, o, s: ((o ? 1 : 0.3) * (Math.abs(t.u) < 0.9 ? 1 : 0.4)) / (1 + t.b * 0.05) };
          })
          .sort((a, b) => b.s - a.s);
        const c = cands[0];
        if (c) {
          const { t, o } = c;
          let dir;
          if (o) {
            dir = Math.sign(gap(t, o)) || 1;
            if (Math.abs(t.u) > 0.6) dir = -Math.sign(t.u);
            const want = 0.2 * v.vis(t.d) + 0.15,
              now = gap(t, o) * dir;
            shift(v, t.it, dir * (now - want));
          } else dir = inward(t);
          cast(v, t.it, 'cross', dir, { girth: t.it.r < 0.07 ? 1.2 : 0.95 });
          if (o && !o.it.form && !multi(o.it)) cast(v, o.it, 'post', -dir, { girth: o.it.r > 0.12 ? 0.85 : 1.3 });
        }
      }
      const rest = open((t) => !multi(t.it) && t.it.r > 0.06);
      const role = ['kink', 'bow', 'fork'][vi % 3];
      if (rest[0]) {
        const t = rest[0];
        let dir = inward(t);
        const o = list.find((o) => o !== t && o.d < t.d && Math.abs(gap(t, o)) < 0.6 && o.it.r > 0.07);
        if (o && !t.it.fixed) {
          const s = Math.sign(gap(o, t)) || 1;
          shift(v, t.it, s * 0.7);
          dir = s;
        }
        cast(v, t.it, role, dir, { girth: role === 'kink' ? 1.3 : role === 'bow' ? 0.85 : 1.15 });
      }
    }
    open(() => true)
      .slice(0, 3)
      .forEach((t, j) =>
        cast(v, t.it, multi(t.it) ? 'stool' : ['bow', 'kink', 'post'][(j + vi) % 3], (j + vi) % 2 ? 1 : -1, {
          k: k * 0.6,
          girth: [0.9, 1.15, 1][j],
        }),
      );
  });
  for (const it of trees) if (it.form?.girth) it.r *= it.form.girth;
}

function prebuild(L, S, C, F, Gr) {
  for (const it of L.items)
    if (it.form) {
      const c = C[it.a];
      C.push({ ...c, cls: 'formv', src: c.src ?? it.a, form: it.form });
      it.a = C.length - 1;
    }
}

function line(role, R, H, k) {
  const marks = [];
  let u;
  switch (role) {
    case 'sweep': {
      const s0 = 0.48 * k * R.range(0.95, 1.05),
        L = H * 0.95,
        s1 = 0.03 * k;
      u = (y) => {
        const t = Math.min(y / L, 1);
        return s0 * L * (t - (t * t) / 2) + s1 * y;
      };
      break;
    }
    case 'lean': {
      const s0 = 0.2 * k;
      u = (y) => s0 * y * (1 - 0.08 * Math.min(y, 4)) + 0.08 * k * (1 - Math.exp(-y / 0.5));
      break;
    }
    case 'cross': {
      const s0 = 0.33 * k * R.range(0.95, 1.05);
      u = (y) => s0 * y + 0.03 * k * Math.sin(Math.min(y / H, 1.5) * 2);
      break;
    }
    case 'splay': {
      const s0 = 0.5 * k,
        L = H * 0.75,
        s1 = 0.07 * k;
      u = (y) => s0 * L * (1 - Math.exp(-y / L)) + s1 * y;
      break;
    }
    case 'kink': {
      const y0 = H * R.range(0.35, 0.5),
        ds = 0.24 * k;
      u = (y) => -0.04 * k * y + ds * ramp(y, y0, 0.13) - ds * 0.7 * ramp(y, y0 + 1.8, 0.5);
      marks.push([y0, -1, 0.16]);
      break;
    }
    case 'bow': {
      const A = 0.16 * k,
        L = H * 1.7;
      u = (y) => A * Math.sin(Math.PI * Math.min(y / L, 1)) + 0.05 * k * y;
      break;
    }
    case 'fork':
      u = (y) => 0.03 * k * y;
      break;
    default: {
      const s0 = 0.05 * k;
      u = (y) => s0 * y + 0.025 * k * Math.sin(Math.min(y / 3, 1) * 3.14);
    }
  }
  return { u, marks };
}

function sampler(l) {
  const P = l.p.slice(0, l.n * 3),
    Rr = l.r.slice(0, l.n),
    n = l.n;
  return (y) => {
    let lo = 0,
      hi = n - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (P[m * 3 + 1] < y) lo = m;
      else hi = m;
    }
    const i = lo;
    const y0 = P[i * 3 + 1],
      t = clamp((y - y0) / Math.max(1e-4, P[i * 3 + 4] - y0), 0, 1);
    return [lerp(P[i * 3], P[i * 3 + 3], t), lerp(P[i * 3 + 2], P[i * 3 + 5], t), lerp(Rr[i], Rr[i + 1], t)];
  };
}

function grow(c, F, next, Gr) {
  const f = c.form;
  if (!f) return;
  const T = next();
  if (!T.stems?.length) return T;
  const k = f.k,
    sc = f.sc,
    lat = 1 / (f.sc * f.g),
    H = f.vis / sc;
  const stems = [],
    extra = [],
    ns = T.stems.length;
  const olds = T.stems.map(sampler),
    feet = olds.map((o) => o(0));
  const cx = feet.reduce((a, b) => a + b[0], 0) / ns,
    cz = feet.reduce((a, b) => a + b[1], 0) / ns;
  const ax = f.ax,
    ca = Math.cos(ax),
    sa = Math.sin(ax);
  const order = feet
    .map((b, i) => i)
    .sort(
      (i, j) => (feet[i][0] - cx) * ca + (feet[i][1] - cz) * sa - ((feet[j][0] - cx) * ca + (feet[j][1] - cz) * sa),
    );
  T.stems.forEach((l, si) => {
    const R = rng(f.seed * 7 + si * 101 + 1),
      old = olds[si],
      b = feet[si],
      r0 = l.r0,
      top = l.p[l.n * 3 - 2];
    let role = f.role,
      sgn = 1,
      gm = f.girth || 1,
      fx = 0,
      fz = 0,
      depth = 0;
    if (ns > 1) {
      const j = order.indexOf(si);
      const pull = 0.55;
      fx = (cx - b[0]) * pull;
      fz = (cz - b[1]) * pull;
      if (j === 0) {
        role = 'post';
        sgn = -1;
        gm *= 1.18;
      } else if (j === ns - 1) {
        role = 'splay';
        gm *= 0.78;
      } else {
        role = 'kink';
        gm *= 0.9;
        depth = 0.1;
      }
    } else if (role === 'stool') role = 'sweep';
    const G = line(role, R, H, k);
    let fork = null;
    if (role === 'fork') fork = { y: H * 0.3, ax, sep: 0.6, rr: 0.68, L: 1.4 };
    const cap = Math.min(Math.max(TOP, H + 1.5), top),
      hold = Math.min(cap, H + 0.6);
    const drift = R.range(-0.03, 0.03) + depth;
    const want = (y) => {
      const o = old(y),
        du = G.u(y * sc) * sgn * lat,
        dv = drift * y;
      let x = ca * du - sa * dv + fx,
        z = sa * du + ca * dv + fz;
      if (fork) {
        const e = 0.1 * ramp(y, fork.y, 0.15);
        x -= ca * e;
        z -= sa * e;
      }
      return [x - (o[0] - b[0]) * 0.9, z - (o[1] - b[1]) * 0.9];
    };
    const dH = want(hold);
    const delta = (y) => {
      if (y <= hold) return want(Math.max(0, y));
      const e = 1 - 0.85 * sstep(hold, hold + 6, y);
      return [dH[0] * e, dH[1] * e];
    };
    const tp = (role === 'cross' ? 0.02 : R.range(0.02, 0.06)) * k;
    const st1 = H * R.range(0.4, 0.9),
      sa1 = R.range(0.03, 0.06) * k,
      ph = R() * TAU,
      ph2 = R() * TAU;
    const girth = (y) => {
      const yy = Math.max(0, y),
        fade = 1 - sstep(TOP - 0.5, TOP + 4, yy);
      let m =
        tp * (1 - Math.min(yy, TOP)) -
        sa1 * sstep(st1 - 0.15, st1 + 0.15, yy) +
        sa1 * 0.5 +
        0.02 * Math.sin(yy * 2.3 + ph) +
        0.01 * Math.sin(yy * 5.1 + ph2);
      if (fork)
        m += 0.12 * Math.exp(-(((yy - fork.y) / (r0 * 3)) ** 2)) - 0.15 * sstep(fork.y - r0, fork.y + r0 * 4, yy);
      return (1 + (gm - 1) * (0.4 + 0.6 * fade)) * (1 + m * fade);
    };
    const P = l.p,
      pts = [];
    let last = -1;
    for (let y = -0.4; y < Math.min(cap, top - 0.1); y += y < -0.1 ? 0.25 : y < 2.8 ? 0.07 : 0.16) {
      const o = old(y);
      let i = 0;
      while (i < l.n - 2 && P[i * 3 + 4] < y) i++;
      const t = clamp((y - P[i * 3 + 1]) / (P[i * 3 + 4] - P[i * 3 + 1]), 0, 1);
      pts.push([o[0], y, o[1], o[2], lerp(l.w[i], l.w[i + 1], t), lerp(l.ao[i], l.ao[i + 1], t)]);
      last = y;
    }
    for (let i = 0; i < l.n; i++)
      if (P[i * 3 + 1] > last + 0.05 || i === l.n - 1)
        pts.push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2], l.r[i], l.w[i], l.ao[i]]);
    const d0 = delta(0),
      d1 = delta(0.2);
    const m = Gr.limb(pts.length, 0, l.kind),
      ao = new Float32Array(pts.length);
    pts.forEach((q, i) => {
      let d = delta(q[1]),
        x = q[0],
        z = q[2];
      if (q[1] < 0) {
        x = b[0] + (d1[0] - d0[0]) * q[1] * 5;
        z = b[1] + (d1[1] - d0[1]) * q[1] * 5;
        d = d0;
      }
      Gr.push(m, x + d[0], q[1], z + d[1], q[3] * girth(q[1]), q[4]);
      ao[i] = q[5];
    });
    const [A0] = perp(nrm(P[3] - P[0], P[4] - P[1], P[5] - P[2]));
    Object.assign(l, { p: m.p, r: m.r, s: m.s, w: m.w, n: m.n, L: m.L, ao });
    const rr = r0 * gm,
      age = clamp((rr - 0.03) / 0.1, 0, 1),
      ga = sgn > 0 ? ax : ax + Math.PI;
    const lobes = [],
      nl = R.int(3, 5);
    let la = ga + Math.PI + R.range(-0.3, 0.3);
    for (let i = 0; i < nl; i++) {
      lobes.push([la, i ? R.range(0.4, 0.9) : 1.3, R.range(0.4, 0.6), R.range(0.8, 1.4)]);
      la += TAU / nl + R.range(-0.4, 0.4);
    }
    const sw = G.marks.map(([y, s, rise]) => [
      ga + (s > 0 ? 0 : Math.PI),
      y / sc,
      0.8,
      Math.max(0.12, rr * 1.8),
      rise,
      0.6,
    ]);
    let side = R() < 0.5 ? 0 : Math.PI,
      sy = H * R.range(0.25, 0.55);
    for (let i = 0; i < 2; i++) {
      sw.push([
        f.right + side + R.range(-0.5, 0.5),
        sy,
        R.range(0.55, 0.8),
        Math.max(0.08, rr * R.range(1.0, 1.5)),
        R.range(0.1, 0.16),
        i ? 0 : 0.8,
      ]);
      sy += H * R.range(0.35, 0.6);
      side += Math.PI;
    }
    if (fork) sw.push([fork.ax, fork.y - rr * 0.5, 0.8, rr * 3.5, 0.3, 0]);
    l.form = {
      a0: Math.atan2(A0[2], A0[0]),
      oval: R.range(0.05, 0.09),
      oa: f.right + (gm > 1 ? 0 : 1.57) + R.range(-0.4, 0.4),
      tw: R.range(-0.35, 0.35),
      tri: R.range(0.02, 0.04),
      ta: R() * TAU,
      flare: (ns > 1 ? 0.1 : role === 'cross' ? 0.1 : R.range(0.16, 0.24)) * (0.6 + 0.5 * age),
      fh: 0.22 + rr * 1.5,
      lobes,
      sw,
    };
    stems.push({ l, old, delta });
    if (fork) {
      const a = Gr.stemAt(l, fork.y),
        len = Math.min(top - fork.y, 9) * 0.8,
        n = 70,
        q = Gr.limb(n + 1, 0, l.kind),
        fr = a.r * fork.rr;
      let off = 0,
        y = fork.y - a.r * 2.5;
      const st = (len + a.r * 2.5) / n;
      for (let i = 0; i <= n; i++) {
        const e = y - fork.y,
          ee = Math.max(0, e);
        if (i) off += st * (fork.sep * Math.exp(-ee / fork.L) + 0.07) * sstep(-a.r * 2.5, a.r, e);
        const pa = Gr.stemAt(l, y).p,
          t = i / n;
        Gr.push(
          q,
          pa[0] + ca * off,
          y,
          pa[2] + sa * off,
          fr * (0.7 + 0.3 * sstep(-a.r * 2.5, 0, e)) * Math.pow(1 - t, 0.8) + 0.003,
          0.2 * t * t,
        );
        y += st;
      }
      q.stem = true;
      q.r0 = fr;
      q.seed = R();
      q.keep = -1;
      q.ao = new Float32Array(q.n).fill(0.9);
      q.form = {
        a0: 0,
        oval: 0.06,
        oa: fork.ax,
        tw: 0.2,
        tri: 0.02,
        ta: 1,
        flare: 0,
        fh: 0.3,
        lobes: [],
        sw: [[fork.ax + Math.PI, fork.y + a.r * 1.5, 0.8, a.r * 3, 0.25, 0.7]],
        leader: 1,
      };
      extra.push(q);
    }
  });
  let cur = null,
    d = [0, 0],
    root = 9;
  for (const l of T.limbs) {
    if (l.stem) {
      cur = stems.find((s) => s.l === l);
      root = 9;
      continue;
    }
    if (!cur) continue;
    if (l.lvl <= root) {
      d = cur.delta(l.p[1]);
      root = l.lvl;
    } else if (l.lvl === 1 || (l.fine && root > 1)) {
      const o = cur.old(l.p[1]);
      if (Math.hypot(o[0] - l.p[0], o[1] - l.p[2]) < cur.l.r0 * 2 + 0.1) {
        d = cur.delta(l.p[1]);
        root = l.lvl;
      }
    }
    for (let i = 0; i < l.n; i++) {
      l.p[i * 3] += d[0];
      l.p[i * 3 + 2] += d[1];
    }
  }
  for (const q of extra) T.limbs.push(q);
  T.formed = 1;
  return T;
}

function bole(M, l, lod, F) {
  const f = l.form,
    P = l.p,
    sides = [f.leader ? 14 : 22, 10, 6][lod];
  const step = [f.leader ? 2 : 1, 3, 7][lod],
    idx = [];
  for (let i = 0; i < l.n; i++) {
    const y = P[i * 3 + 1];
    if (i === 0 || i === l.n - 1 || (y < TOP ? i % step === 0 : i % [1, 2, 4][lod] === 0)) idx.push(i);
  }
  const ev = lod === 0 && l.ev ? l.ev : null;
  const m1 = un8(l.seed ?? 0.5, Math.min(1, l.r0 / 0.5), 0, 0);
  const W = sides + 1,
    N = idx.length,
    pos = new Float32Array(N * W * 3),
    v0 = M.v.n;
  const c0 = Math.cos(f.a0),
    s0 = Math.sin(f.a0);
  for (let q = 0; q < N; q++) {
    const i = idx[q],
      a = Math.max(0, i - 1),
      b = Math.min(l.n - 1, i + 1);
    const d = nrm(P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]);
    const dt = c0 * d[0] + s0 * d[2],
      A = nrm(c0 - d[0] * dt, -d[1] * dt, s0 - d[2] * dt);
    const B = [d[1] * A[2] - d[2] * A[1], d[2] * A[0] - d[0] * A[2], d[0] * A[1] - d[1] * A[0]];
    const r = l.r[i],
      y = P[i * 3 + 1],
      fade = 1 - sstep(TOP - 1, TOP + 2, y);
    const white = sstep(F.white * 0.6, F.white * 1.5, r);
    const E = ev ? ev.filter((e) => Math.abs(y - e[1]) < e[3] * 3.4 + 0.04) : [];
    const S = fade > 0 ? f.sw.filter((e) => Math.abs(y - e[1]) < e[3] * 3.5) : [];
    const yy = Math.max(y, -0.1);
    for (let k = 0; k <= sides; k++) {
      const u = ((k % sides) / sides) * TAU,
        c = Math.cos(u),
        s = Math.sin(u),
        th = f.a0 - u;
      let m = 1,
        dk = 0;
      if (fade > 0) {
        m += fade * (f.oval * Math.cos(2 * (th - f.oa - f.tw * y)) + f.tri * Math.cos(3 * (th - f.ta) + y * 0.9));
        if (f.flare && y < 2) {
          m += f.flare * 0.5 * Math.exp(-yy / f.fh);
          for (const [la, amp, w, h] of f.lobes) {
            let da = th - la;
            da -= TAU * Math.round(da / TAU);
            m += f.flare * amp * Math.exp(-((da / w) ** 2)) * Math.exp(-yy / (f.fh * h));
          }
        }
        for (const e of S) {
          let da = th - e[0];
          da -= TAU * Math.round(da / TAU);
          const qx = da / e[2],
            dy = y - e[1],
            qy = dy / (e[3] * (dy < 0 ? 1.5 : 0.9));
          m += e[4] * Math.exp(-(qx * qx + qy * qy));
          if (e[5]) dk = Math.max(dk, e[5] * Math.exp(-(qx * qx * 6 + (qy + 0.2) ** 2 * 5)));
        }
      }
      if (E.length) {
        let rise = 0;
        for (const e of E) {
          let da = th - e[0];
          da -= TAU * Math.round(da / TAU);
          const dy = y - e[1],
            dx = da * r,
            qy = dy / e[3],
            qx = dx / e[2],
            g2 = qx * qx + qy * qy;
          rise += e[4] * 1.2 * Math.exp(-g2 * 0.7) * (e[5] ? 1.25 - 0.6 * Math.exp(-g2 * 3) : 1);
          if (e[5]) {
            const by = (dy + Math.abs(dx) * 0.4) / (e[3] * 1.3),
              bx = dx / (e[2] * 2.0);
            dk = Math.max(dk, e[5] * Math.exp(-(bx * bx + by * by) * 0.8));
          }
        }
        m += 0.5 * clamp(rise, -0.08, 0.3);
      }
      const rr = r * m,
        nx = A[0] * c + B[0] * s,
        ny = A[1] * c + B[1] * s,
        nz = A[2] * c + B[2] * s,
        o = (q * W + k) * 3;
      pos[o] = P[i * 3] + nx * rr;
      pos[o + 1] = y + ny * rr;
      pos[o + 2] = P[i * 3 + 2] + nz * rr;
      M.vert(
        pos[o],
        pos[o + 1],
        pos[o + 2],
        nx,
        ny,
        nz,
        l.w[i],
        k / sides,
        l.s[i],
        un8(l.kind / 8, l.ao[i] * (1 - dk * 0.15), white, dk),
        m1,
      );
    }
    if (q)
      for (let k = 0; k < sides; k++) {
        const p0 = v0 + (q - 1) * W + k,
          p1 = p0 + W;
        M.quad(p0, p0 + 1, p1 + 1, p1);
      }
  }
  for (let q = 0; q < N; q++) {
    const i = idx[q],
      qa = Math.max(0, q - 1),
      qb = Math.min(N - 1, q + 1);
    for (let k = 0; k <= sides; k++) {
      const o = (q * W + k) * 3,
        a = (q * W + ((k + sides - 1) % sides)) * 3,
        b = (q * W + ((k + 1) % sides)) * 3,
        c = (qa * W + k) * 3,
        d = (qb * W + k) * 3;
      const ux = pos[b] - pos[a],
        uy = pos[b + 1] - pos[a + 1],
        uz = pos[b + 2] - pos[a + 2],
        wx = pos[d] - pos[c],
        wy = pos[d + 1] - pos[c + 1],
        wz = pos[d + 2] - pos[c + 2];
      let nx = uy * wz - uz * wy,
        ny = uz * wx - ux * wz,
        nz = ux * wy - uy * wx;
      const il = 1 / (Math.hypot(nx, ny, nz) || 1);
      nx *= il;
      ny *= il;
      nz *= il;
      if (nx * (pos[o] - P[i * 3]) + nz * (pos[o + 2] - P[i * 3 + 2]) < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      M.v.u[(v0 + q * W + k) * 8 + 3] = sn8(nx, ny, nz, l.w[i]);
    }
  }
}

function mesh(M, Fb, T, lod, F, next, Gr) {
  if (!T.formed) return;
  const all = T.limbs;
  for (const l of all) if (l.form) bole(M, l, lod, F);
  T.limbs = all.filter((l) => !l.form);
  try {
    next();
  } finally {
    T.limbs = all;
  }
  return true;
}

export const ext = { name: 'form', order: 10, layout, prebuild, grow, mesh };
