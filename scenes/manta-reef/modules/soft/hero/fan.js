import { add, sub, mad, cross, dist, norm, mix, clamp, sstep, rng, fbm, noise } from './geo.js';
import { Rig } from './rig.js';

export const FORMS = {
  lace: {
    open: 1.5,
    sx: 1.1,
    lobes: 3,
    deep: 0.22,
    join: 0.9,
    elong: 1.2,
    gap: 1.0,
    girth: 1.0,
    lean: 0.15,
    warp: 1.0,
    trunk: 8,
    fray: 0.7,
  },
  plume: {
    open: 1.05,
    sx: 1.2,
    lobes: 3,
    deep: 0.35,
    join: 0.45,
    elong: 1.6,
    gap: 1.1,
    girth: 1.3,
    lean: 0.2,
    warp: 1.2,
    trunk: 10,
    fray: 1.2,
  },
  swept: {
    open: 1.35,
    sx: 1.15,
    lobes: 3,
    deep: 0.3,
    join: 0.7,
    elong: 1.4,
    gap: 1.0,
    girth: 1.1,
    lean: 0.5,
    warp: 1.1,
    trunk: 8,
    fray: 0.9,
  },
  spread: {
    open: 1.7,
    sx: 1.2,
    lobes: 5,
    deep: 0.22,
    join: 0.9,
    elong: 1.1,
    gap: 1.0,
    girth: 1.05,
    lean: 0.2,
    warp: 1.2,
    trunk: 7,
    fray: 0.7,
  },
};
const RAS = 1.8,
  RN = 24;

export function buildFan(site, opt = {}) {
  const r = rng(opt.seed ?? 5),
    H = site.H || 0.9;
  const names = Object.keys(FORMS),
    FM = { ...FORMS[opt.form || names[(opt.seed ?? 5) % names.length]], ...(opt.fm || {}) };
  const Y = site.Y || [0, 1, 0],
    Z = site.Z || [0, 0, 1],
    X = site.X || cross(Y, Z);
  const W = (p) => [0, 1, 2].map((a) => X[a] * p[0] + Y[a] * p[1] + Z[a] * p[2]);
  const so = r() * 50,
    lean = FM.lean * r.r(0.6, 1.2) * (r() < 0.5 ? -1 : 1),
    cup = r.r(0.1, 0.25),
    tw = r.r(-0.15, 0.15);
  const O = [0, 0.1];
  const mid = lean * 0.45,
    lobes = [];
  for (let i = 0, n = FM.lobes + r.i(-1, 1); i < n; i++) {
    const w = (FM.open * 2) / n;
    lobes.push([
      mid + mix(-FM.open * 0.85, FM.open * 0.85, (i + r.r(0.25, 0.75)) / n),
      r.r(0.72, 1.02),
      w * r.r(0.7, 1.25),
    ]);
  }
  lobes[r.i(0, lobes.length - 1)][1] = 1.0;
  const RS = 0.9 / Math.max(1, FM.sx);
  const room = (a) => {
    if (!opt.room) return 9;
    const f = clamp((a + RAS) / (2 * RAS)) * RN,
      i = Math.min(RN - 1, Math.floor(f));
    return mix(opt.room[i], opt.room[i + 1], f - i) / (H * mix(1, FM.sx, Math.abs(Math.sin(a))));
  };
  const reach = (a) => {
    const side = Math.abs(a - mid);
    const env =
      (1 - 0.3 * sstep(0.3, FM.open, side)) *
      (1 + 0.35 * lean * Math.sin(a)) *
      (1 - 0.6 * sstep(FM.open - 0.35, FM.open + 0.35, side));
    let v = 1 - FM.deep;
    for (const [c, h, w] of lobes) {
      const u = (a - c) / (w * 1.15);
      if (Math.abs(u) < 1) v = Math.max(v, 1 - FM.deep + (h * 1.1 - (1 - FM.deep)) * Math.sqrt(1 - u * u));
    }
    v = RS * env * v * (1 + 0.045 * noise(a * 6 + so, 3, 1) + 0.025 * noise(a * 15 + so, 5, 1));
    return Math.min(v, room(a));
  };
  const zw = (x, y) => {
    const d = Math.hypot(x - O[0], y - O[1]);
    return (
      FM.warp *
        (0.16 * fbm(x * 1.8 + so, y * 1.8, 4) + 0.03 * Math.sin(Math.atan2(x, y) * 9 + so)) *
        sstep(0.05, 0.8, d) +
      cup * x * x +
      tw * x * y
    );
  };
  const skew = lean * 0.3;
  const P3 = (x, y) => W([(x * FM.sx + skew * Math.max(y, 0) * Math.max(y, 0)) * H, y * H, zw(x, y) * H]);
  const mesh = opt.mesh ?? 1;
  const sp = ((opt.cell ?? 0.0105) * FM.gap * mesh * Math.pow(1.2 / H, 0.45)) / 1.2,
    nodes = [],
    grid = new Map(),
    key = (i, j) => (i + 600) * 2000 + j + 600;
  const cellOf = (v) => Math.floor(v / sp);
  const near = (x, y, n, f) => {
    const i = cellOf(x),
      j = cellOf(y);
    for (let a = -n; a <= n; a++)
      for (let b = -n; b <= n; b++) {
        const l = grid.get(key(i + a, j + b));
        if (l) for (const q of l) f(q);
      }
  };
  const mk = (x, y, par) => {
    const n = { x, y, par, kids: [], i: nodes.length, d: par ? par.d + Math.hypot(x - par.x, y - par.y) : 0, w: 1 };
    nodes.push(n);
    if (par) par.kids.push(n);
    const k = key(cellOf(x), cellOf(y));
    (grid.get(k) || grid.set(k, []).get(k)).push(n);
    return n;
  };
  let root = mk(0, -0.03, null),
    cur = root;
  const links = [];
  for (let i = 0; i < FM.trunk; i++) cur = mk(0.008 * Math.sin(i * 0.25 + so), cur.y + 0.011, cur);
  O[0] = cur.x;
  let vids = 1;
  const todo = [];
  const vein = (n, aim, L, depth) => {
    const vid = vids++,
      nvid = depth ? n.vid : vid;
    let x = n.x,
      y = n.y,
      a = aim * (depth ? 1 : 0.45),
      ph = r() * 6;
    const vs = (sp * 1.2) / Math.max(1, mesh * 0.7),
      steps = Math.floor(L / vs);
    for (let i = 0; i < steps; i++) {
      const goal =
        mix(aim, Math.atan2(x - O[0], y - O[1]), 0.5 * sstep(5, 20, i)) +
        0.3 * Math.sin(i * 0.2 + ph) +
        0.6 * noise(x * 6 + so, y * 6, ph);
      a += (goal - a) * 0.16;
      x += Math.sin(a) * vs;
      y += Math.cos(a) * vs;
      if (Math.hypot(x - O[0], y - O[1]) > reach(Math.atan2(x - O[0], y - O[1])) * 0.97) return;
      if (i > 3) {
        let hit = false;
        near(x, y, 4, (q) => {
          if (q.main && q.vid !== vid && q.vid !== nvid && Math.hypot(q.x - x, q.y - y) < sp * (depth ? 3.5 : 2.5))
            hit = true;
        });
        if (hit) return;
      }
      n = mk(x, y, n);
      n.main = depth + 1;
      n.vid = vid;
      if (!depth && i > 8 && !(i % 9) && r() < 0.8) todo.push([n, a + ((i / 9) % 2 ? -1 : 1) * r.r(0.4, 0.6)]);
    }
  };
  for (const [down, a] of [
    [0, 0.08],
    [2, 0.65],
    [1, -0.62],
    [6, 1.2],
    [5, -1.25],
  ])
    vein(nodes[Math.max(1, cur.i - down)], mid + (a * FM.open) / 1.5 + r.r(-0.2, 0.2), 1.1, 0);
  todo.sort((p, q) => p[0].d - q[0].d);
  for (const [n0, a] of todo) vein(n0, a, 0.4, 1);
  const cand = [];
  for (let i = 0; i < 9 / (sp * sp); i++) {
    const x = r.r(-1.1, 1.1),
      y = r.r(-0.15, 1.2),
      dx = x - O[0],
      dy = y - O[1],
      a = Math.atan2(dx, dy),
      d = Math.hypot(dx, dy);
    if (Math.abs(a - mid) > FM.open + 0.2 || d < 0.03 || d > reach(a) * (1 + FM.fray * r.r(-0.06, 0.04))) continue;
    if (d < 0.07 + 0.03 * noise(a * 3 + so, 1, 1)) continue;
    cand.push([d, x, y]);
  }
  cand.sort((p, q) => p[0] - q[0]);
  const flow = (x, y) => Math.atan2(x - O[0], y - O[1]) + 0.45 * fbm(x * 4 + so, y * 4, 1);
  const DIR = 1.2 * FM.elong,
    FORK = 1.1 + 0.3 * (FM.elong - 1),
    JOIN = mesh > 1 ? Math.max(FM.join, opt.join ?? 0) : FM.join;
  for (const [dd, x, y] of cand) {
    const vary = 1 + 0.4 * fbm(x * 5 + so, y * 5, 3);
    let ok = true,
      best = null,
      bc = 1e9,
      second = null,
      sc2 = 1e9;
    const fa = flow(x, y),
      fx = Math.sin(fa),
      fy = Math.cos(fa);
    near(x, y, 4, (q) => {
      const dx = x - q.x,
        dy = y - q.y,
        d = Math.hypot(dx, dy) || 1e-6;
      const al = dx * fx + dy * fy,
        ac = Math.abs(dx * fy - dy * fx);
      if (Math.hypot(ac / 1.1, al / (1.2 * FM.elong)) < sp * vary * (q.main ? 0.9 : 1)) ok = false;
      if (al <= 0.1 * d || q.kids.length > 2) return;
      const c =
        d * (1 + DIR * (1 - al / d)) * (q.kids.length ? FORK : 0.9) * (q.main ? 0.55 : 1) +
        0.12 * Math.max(0, q.d - Math.hypot(q.x, q.y + 0.03));
      if (c < bc) {
        sc2 = bc;
        second = best;
        bc = c;
        best = q;
      } else if (c < sc2) {
        sc2 = c;
        second = q;
      }
    });
    if (ok && !best)
      near(x, y, 6, (q) => {
        const c = Math.hypot(x - q.x, y - q.y);
        if (q.kids.length < 4 && c < bc) {
          bc = c;
          best = q;
        }
      });
    if (!ok || !best) continue;
    const n = mk(x, y, best);
    if (
      second &&
      second.par !== best &&
      best.par !== second &&
      r() < JOIN &&
      dd < reach(Math.atan2(x - O[0], y - O[1])) * 0.97 &&
      Math.hypot(second.x - x, second.y - y) < sp * 2.6
    )
      links.push([n, second]);
  }
  const nm = nodes.filter((n) => n.main);
  for (const m of nm) {
    if (m.i % 2) continue;
    let ax = m.x - m.par.x,
      ay = m.y - m.par.y;
    const al = Math.hypot(ax, ay) || 1;
    ax /= al;
    ay /= al;
    const side = [null, null],
      sd = [sp * 3.2, sp * 3.2];
    near(m.x, m.y, 4, (q) => {
      if (q.main || q.par === m || !q.par) return;
      const dx = q.x - m.x,
        dy = q.y - m.y,
        f = dx * ax + dy * ay,
        s = dx * ay - dy * ax,
        k = s > 0 ? 0 : 1;
      if (f < -0.5 * Math.abs(s)) return;
      const d = Math.hypot(dx, dy) + Math.max(0, f) * 0.5;
      if (d < sd[k]) {
        sd[k] = d;
        side[k] = q;
      }
    });
    for (const q of side)
      if (q && !q.tied && r() < JOIN) {
        q.tied = 1;
        links.push([q, m]);
      }
  }
  for (let i = nodes.length - 1; i > 0; i--) nodes[i].par.w += nodes[i].w;
  for (let pass = 0; pass < (mesh > 1 ? 8 : 5); pass++)
    for (const n of nodes)
      if (n.par && n.kids.length) {
        const k = n.kids.reduce((a, b) => (b.w > a.w ? b : a));
        n.x = 0.5 * n.x + 0.25 * (n.par.x + k.x);
        n.y = 0.5 * n.y + 0.25 * (n.par.y + k.y);
      }
  let dmax = 0;
  for (const n of nodes) {
    n.p = P3(n.x, n.y);
    dmax = Math.max(dmax, n.d);
  }
  const cm = sp * H,
    tw0 = cm * (opt.g0 ?? 0.19) * FM.girth;
  const rib = opt.rib ?? 1,
    wn = mesh * mesh;
  const radOf = (n) =>
    tw0 +
    (cm / mesh) *
      (n.main === 1 || (n.i <= cur.i && !opt.into) ? 0.03 * rib : 0.017 * (1 + (rib - 1) * 0.6)) *
      Math.pow(n.w * wn, 0.43) *
      sstep(1, 6, n.w);
  const rig = opt.into ? null : new Rig(site.origin);
  if (opt.into) {
    for (const n of nodes) n.b = opt.into.bind(add(n.p, opt.into.at));
  }
  let host = null;
  if (!opt.into) {
    const NRIB = 9,
      G = rig.group({
        material: { preset: 'fan', cauchy: opt.cauchy ?? 0.2, damping: 0.6, widthRatio: 0.3, childLoad: 0 },
        segments: 6,
        variation: 0,
      });
    const trunk = rig.strand(G, [[0, 0, 0], W([0, 0.06 * H, 0]), P3(cur.x, cur.y)], {
      normal: Z,
      material: { cauchy: (opt.cauchy ?? 0.2) * 0.5 },
      width: 0.25 * H,
    });
    const ribs = [];
    for (let i = 0; i < NRIB; i++) {
      const a = mix(-1.4, 1.4, i / (NRIB - 1)),
        Lr = clamp(Math.max(reach(a), reach(a + 0.12), reach(a - 0.12)), 0.4, 1.1);
      const pts = [0, 1, 2, 3, 4, 5, 6].map((k) => {
        const d = (k / 6) * Lr * 0.95 + 0.001;
        return k ? P3(O[0] + Math.sin(a) * d, Math.max(cur.y, O[1] + Math.cos(a) * d)) : P3(cur.x, cur.y);
      });
      ribs.push({ a, s: rig.strand(G, pts, { parent: trunk, normal: Z, width: ((1.5 * H) / NRIB) * 0.6 }) });
    }
    const FA = (NRIB - 1) * 3,
      FD = 16,
      lat = [];
    const sm = [
      ribs.map((q, i) =>
        Array.from({ length: FD + 1 }, (_, j) => {
          const g = rig.blend(ribs[Math.max(0, i - 1)].s.b(j / FD), ribs[Math.min(NRIB - 1, i + 1)].s.b(j / FD), 0.5);
          return [rig.blend(q.s.b(j / FD), [g, g, 0], 0.6), g, 0];
        }),
      ),
    ];
    for (let i = 0; i <= FA; i++) {
      const f = (i / FA) * (NRIB - 1),
        a = Math.min(NRIB - 2, Math.floor(f)),
        row = [];
      for (let j = 0; j <= FD; j++) row.push(rig.blend(sm[0][a][j], sm[0][a + 1][j], f - a));
      lat.push(row);
    }
    const bindAt = (n) => {
      if (n.i <= cur.i) return trunk.b(n.d / cur.d);
      const a = Math.atan2(n.x - O[0], n.y - O[1]),
        f = clamp((a + 1.4) / 2.8) * (NRIB - 1),
        i = Math.min(NRIB - 2, Math.floor(f));
      const u = clamp(dist(trunk.P[6], n.p) / mix(ribs[i].s.L, ribs[i + 1].s.L, f - i)) * FD,
        j = Math.min(FD - 1, Math.floor(u)),
        row = lat[Math.round((f / (NRIB - 1)) * FA)];
      return [row[j], row[j + 1], u - j];
    };
    for (const n of nodes) n.b = bindAt(n);
    host = (p) => {
      const x = (p[0] * X[0] + p[1] * X[1] + p[2] * X[2]) / (H * FM.sx),
        y = (p[0] * Y[0] + p[1] * Y[1] + p[2] * Y[2]) / H;
      return bindAt({ i: 1e9, x, y, p });
    };
  }
  const chains = [[root]];
  for (let c = 0; c < chains.length; c++) {
    const ch = chains[c];
    for (;;) {
      const n = ch[ch.length - 1];
      if (!n.kids.length) break;
      const ks = n.kids.slice().sort((a, b) => b.w - a.w);
      ch.push(ks[0]);
      for (let k = 1; k < ks.length; k++) chains.push([n, ks[k]]);
    }
  }
  const aoOf = (n) => mix(0.65, 1, sstep(0, 0.6, n.d));
  for (const [a, b] of links) a.j = b.j = 1;
  const nrmAt = (n) => {
    if (!n.nr) {
      const e = 0.01,
        u = sub(P3(n.x + e, n.y), P3(n.x - e, n.y)),
        v = sub(P3(n.x, n.y + e), P3(n.x, n.y - e));
      n.nr = norm(cross(u, v));
    }
    return n.nr;
  };
  for (const n of nodes) {
    n.tone = clamp(0.5 + 0.9 * fbm(n.x * 8 + so, n.y * 8, 7) + 0.2 * noise(n.x * 20, n.y * 20 + so, 2));
    n.r =
      radOf(n) *
      (n.kids.length || n.j ? (n.j || n.kids.length > 1 ? 1.12 : 1) : 0.75) *
      (n.i < 6 ? 1 + (6 - n.i) * 0.08 : 1);
  }
  const form = opt.into ? opt.into.form : new Strands(nodes.length + links.length * 3 + chains.length);
  if (opt.into) {
    for (const n of nodes) {
      nrmAt(n);
      n.p = add(n.p, opt.into.at);
      n.d += opt.into.d;
    }
    dmax = opt.into.dmax;
  }
  for (const ch of chains) {
    let L = ch.map((n, i) => ({ p: n.p, r: i === 0 && n !== root ? ch[1].r * 1.15 : n.r, n }));
    const v = r.r(-0.06, 0.06);
    if (mesh > 1.2 && L.length > 2) {
      const S2 = [L[0]];
      for (let i = 0; i < L.length - 1; i++) {
        const a = L[Math.max(0, i - 1)].p,
          b = L[i].p,
          c = L[i + 1].p,
          d = L[Math.min(L.length - 1, i + 2)].p;
        S2.push({
          p: [0, 1, 2].map((k) => 0.5625 * (b[k] + c[k]) - 0.0625 * (a[k] + d[k])),
          r: (L[i].r + L[i + 1].r) / 2,
          n: L[i + 1].n,
        });
        S2.push(L[i + 1]);
      }
      L = S2;
    }
    for (const n of ch.slice(1)) n.tone = clamp(n.tone + v);
    const end = ch[ch.length - 1];
    if (!end.j && !end.kids.length && L.length > 1) {
      const t = norm(sub(L[L.length - 1].p, L[L.length - 2].p));
      L.push({ p: mad(end.p, t, end.r * 1.5), r: end.r * 0.25, n: end });
    }
    form.add(L, nrmAt, (n) => n.d / dmax, aoOf);
  }
  for (const [a, b] of links)
    form.add(
      [
        { p: a.p, r: tw0 * 1.05, n: a },
        { p: b.p, r: tw0 * 1.05, n: b },
      ],
      nrmAt,
      (n) => n.d / dmax,
      aoOf,
    );
  if (opt.into) return form;
  let blades = opt.into ? 0 : (opt.blades ?? (H > 0.8 && r() < 0.75 ? 1 : 0));
  const flip = r() < 0.5 ? 1 : -1,
    flip2 = r() < 0.5 ? 1 : -1;
  while (blades-- > 0) {
    const sd0 = blades ? 1 : -1,
      any = nodes.filter((n) => n.main === 1 && n.d > 0.2 && n.d < 0.42 && Math.abs(n.x - O[0]) > 0.05),
      half = any.filter((n) => (n.x - O[0]) * sd0 * flip > 0),
      pool = half.length ? half : any;
    if (!pool.length) break;
    const at = pool[r.i(0, pool.length - 1)],
      sg = sd0 * flip2,
      sx = Math.sign(at.x - O[0]);
    const Y2 = norm(mad(mad(Y, Z, sg * r.r(0.25, 0.4)), X, sx * 0.35)),
      X2 = norm(cross(Y2, mad(Z, X, -sx * sg * r.r(0.35, 0.75)))),
      Z2 = cross(X2, Y2);
    buildFan(
      { origin: site.origin, X: X2, Y: Y2, Z: Z2, H: H * r.r(0.45, 0.62) },
      {
        seed: (opt.seed ?? 5) + 101 + blades,
        form: opt.form,
        fm: { trunk: 2, girth: FM.girth * 0.95, ...(opt.fm || {}) },
        cell: opt.cell,
        g0: opt.g0,
        mesh: opt.mesh,
        rib: opt.rib,
        join: opt.join,
        into: { form, at: at.p, bind: host, d: at.d * 1.2, dmax },
      },
    );
  }
  const pal = opt.pal || [
    [0.2, 0.13, 0.09],
    [0.32, 0.2, 0.13],
    [0.38, 0.26, 0.18],
    [0.6, 0.4, 0.3],
  ];
  return {
    kind: 'fan',
    cell: sp * H,
    rig,
    strands: form.pack(),
    center: W([0, 0.5 * H, 0]),
    radius: H * 1.25,
    pal,
    info: { nodes: nodes.length, links: links.length },
  };
}

export const SW = 8;
const s8 = (v) => Math.round(clamp(v, -1, 1) * 127) & 255,
  u8 = (v) => Math.round(clamp(v) * 255);
class Strands {
  constructor(cap) {
    this.F = new Float32Array(cap * SW);
    this.U = new Uint32Array(this.F.buffer);
    this.I = [];
    this.n = 0;
  }
  add(L, nrmAt, ageOf, aoOf) {
    const N = L.length;
    if ((this.n + N) * SW > this.F.length) {
      const F = new Float32Array(this.F.length * 2);
      F.set(this.F);
      this.F = F;
      this.U = new Uint32Array(F.buffer);
    }
    for (let i = 0; i < N; i++) {
      const q = L[i],
        n = q.n,
        t = norm(sub(L[Math.min(N - 1, i + 1)].p, L[Math.max(0, i - 1)].p)),
        m = nrmAt(n),
        o = this.n * SW,
        F = this.F,
        U = this.U,
        b = n.b;
      F[o] = q.p[0];
      F[o + 1] = q.p[1];
      F[o + 2] = q.p[2];
      F[o + 3] = q.r;
      U[o + 4] = (b[0] | (b[1] << 16)) >>> 0;
      U[o + 5] = (s8(t[0]) | (s8(t[1]) << 8) | (s8(t[2]) << 16) | (s8(b[2]) << 24)) >>> 0;
      U[o + 6] = (s8(m[0]) | (s8(m[1]) << 8) | (s8(m[2]) << 16) | (s8(aoOf(n)) << 24)) >>> 0;
      U[o + 7] = (u8(ageOf(n)) | (u8(n.tone) << 8)) >>> 0;
      if (i) {
        const k = this.n * 2;
        this.I.push(k - 2, k - 1, k, k - 1, k + 1, k);
      }
      this.n++;
    }
  }
  pack() {
    return { n: this.n, F: this.F.slice(0, this.n * SW), I: Uint32Array.from(this.I) };
  }
}
