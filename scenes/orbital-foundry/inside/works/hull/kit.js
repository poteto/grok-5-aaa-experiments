import * as G from '../../models/yard-geo.js';
import { GATE, KIND } from './surf.js';
import { H } from './spec.js';
export { G };
export const {
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  dot,
  len,
  dist,
  lerp,
  lerp3,
  clamp,
  T,
  M,
  RX,
  RY,
  RZ,
  basis,
  frameX,
  frameY,
  frameZ,
} = G;
export const PI = Math.PI;
export const hash = (a, b = 0) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
export function rng(seed = 1) {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const FIN = [
  'paint-white',
  'paint-grey',
  'paint-safety',
  'paint-black',
  'mli-cloth',
  'mli-gold',
  'mli-silver',
  'anodised',
  'anodised-gold',
  'brushed',
  'steel',
  'furnace-alloy',
  'slag',
  'carbon',
  'radiator',
  'solar',
];
const b8 = (v, n = 255) => Math.round(clamp(v, 0, 1) * n);
const g3 = (c) => (typeof c === 'number' ? [c, c, c] : c);
export const MATS = {};
/*                                                                                   */
function mat(name, kind, c, r, m, o = {}) {
  c = g3(c);
  const fin =
    o.fin ||
    (m > 0.5
      ? c[1] > 0.45
        ? 'brushed'
        : 'steel'
      : c[1] > 0.4
        ? 'paint-white'
        : c[1] > 0.12
          ? 'paint-grey'
          : 'carbon');
  MATS[name] = {
    kind,
    c,
    r,
    m,
    fin,
    fx: o.fx ?? (m > 0.5 ? 'machined' : 'plain'),
    e: o.e || [0, 0, 0],
    emit: o.emit,
    role: o.role,
    many: o.many,
    star: o.star,
  };
}

const MEAN = {
  'paint-white': 0.72,
  'paint-grey': 0.31,
  'paint-black': 0.05,
  carbon: 0.05,
  brushed: 0.66,
  steel: 0.31,
  'furnace-alloy': 0.42,
};
const STEEL = [0.66, 0.655, 0.65];

export const SHARED_STEEL = false;
const FR = { axis: [0, 1, 0], origin: [0, H.base, 0], radius: H.R, length: H.tip - H.base, belly: [0, 0, -1] };
const st = (kind, o = {}) => (SHARED_STEEL ? { family: 'steel', kind, ...FR, ...o } : undefined);
const tl = (kind, size, o = {}) => ({
  family: 'tiles',
  kind,
  ...FR,
  size,
  color: [0.016, 0.016, 0.017],
  rough: 0.45,
  glaze: 1.8,
  wear: 0.3,
  gap: 0.006,
  ...o,
});
mat('skin', KIND.SKIN, STEEL, 0.19, 1, {
  fx: { family: 'tank', reflect: 1 },
  star: st('hull', {
    ring: H.ring,
    wave: 0.45,
    vary: 0.6,
    rough: 0.18,
    color: [0.6, 0.6, 0.6],
    soot: { amount: 0.35, from: 0, to: 2.5 },
  }),
});
mat('flap', KIND.FLAP, [0.5, 0.498, 0.495], 0.31, 1, {
  fx: { family: 'tank', reflect: 1 },
  star: st('flap', { rough: 0.25, wave: 0.5, color: [0.45, 0.45, 0.45] }),
});
mat('flapF', KIND.FLAP, [0.5, 0.498, 0.495], 0.31, 1, {
  fx: { family: 'tank', reflect: 1 },
  e: [1, 0, 0],
  star: st('flap', { rough: 0.25, wave: 0.5, color: [0.45, 0.45, 0.45] }),
});
mat('hinge', KIND.PLAIN, [0.03, 0.03, 0.032], 0.7, 0, { fx: false });
mat('door', KIND.DOOR, STEEL, 0.2, 1, {
  fx: { family: 'tank', reflect: 1 },
  star: st('hull', { ring: H.ring, wave: 0.3, rough: 0.18, color: [0.6, 0.6, 0.6], seed: 3 }),
});
mat('doubler', KIND.DOOR, [0.62, 0.615, 0.61], 0.23, 1, {
  fx: { family: 'tank', reflect: 1 },
  e: [1, 0, 0],
  star: st('hull', { ring: H.ring, wave: 0.3, rough: 0.18, color: [0.6, 0.6, 0.6], seed: 3 }),
});
mat('race', KIND.RACE, STEEL, 0.3, 1, { fx: { family: 'tank', reflect: 1 }, star: st('fitting') });
mat('steel', KIND.METAL, [0.62, 0.62, 0.62], 0.3, 1, { many: 1, star: st('fitting', { color: [0.62, 0.62, 0.62] }) });
mat('dull', KIND.METAL, [0.5, 0.5, 0.5], 0.42, 1, { many: 1, star: st('fitting', { color: [0.5, 0.5, 0.5] }) });
mat('bright', KIND.METAL, [0.75, 0.75, 0.76], 0.2, 1, { many: 1, star: st('fitting', { color: [0.75, 0.75, 0.76] }) });
mat('gun', KIND.METAL, [0.3, 0.3, 0.31], 0.4, 1, { many: 1, star: st('fitting', { color: [0.3, 0.3, 0.31] }) });
mat('hot', KIND.METAL, [0.5, 0.47, 0.44], 0.38, 1, { many: 1, e: [0.35, 0, 0] });
mat('copper', KIND.METAL, [0.7, 0.42, 0.28], 0.38, 1, { many: 1 });
mat('tileW', KIND.PLAIN, [0.018, 0.018, 0.019], 0.8, 0, { fx: false });
mat('tileF', KIND.HEX, [0.014, 0.014, 0.015], 0.45, 0, {
  fx: false,
  e: [0.25, 0, 0],
  star: tl('flap', 0.25, { uv: true }),
});
mat('tileS', KIND.HEX, [0.014, 0.014, 0.015], 0.55, 0, {
  fx: false,
  e: [0.15, 0, 0],
  star: tl('flap', 0.15, { uv: true, gap: 0.003, seat: 0.5, vary: 0.5, glaze: 1.0, rough: 0.55 }),
});
mat('tileH', KIND.HEX, [0.014, 0.014, 0.015], 0.45, 0, { fx: false, e: [0.25, 0, 1], star: tl('hull', 0.25) });
mat('liner', KIND.METAL, [0.3, 0.3, 0.3], 0.45, 1, { fx: false });
mat('frame', KIND.METAL, [0.5, 0.5, 0.5], 0.38, 1, { many: 1, star: st('fitting', { color: [0.5, 0.5, 0.5] }) });
mat('radome', KIND.PLAIN, [0.035, 0.035, 0.037], 0.6, 0, { fx: false });
mat('black', KIND.PLAIN, [0.03, 0.03, 0.032], 0.6, 0, { fx: false });
mat('seal', KIND.PLAIN, [0.02, 0.02, 0.022], 0.7, 0, { fx: false });
mat('felt', KIND.PLAIN, [0.5, 0.49, 0.46], 0.95, 0, { fx: false });
mat('void', KIND.PLAIN, [0.006, 0.006, 0.006], 0.9, 0, { fx: false });
mat('inner', KIND.METAL, [0.32, 0.32, 0.32], 0.5, 0.8, { fx: false });
mat('soot', KIND.PLAIN, [0.05, 0.048, 0.046], 0.8, 0, { fx: false });
mat('bell', KIND.BELL, [0.16, 0.155, 0.15], 0.5, 0.8, { fx: 'machine', fin: 'furnace-alloy' });
mat('bellV', KIND.BELL, [0.2, 0.19, 0.18], 0.45, 0.85, { fx: 'machine', fin: 'furnace-alloy', e: [0, 1, 0] });
mat('raptor', KIND.METAL, [0.36, 0.35, 0.34], 0.4, 1, { many: 1 });
mat('dome', KIND.METAL, [0.2, 0.2, 0.2], 0.5, 0.9, { fx: false, e: [0.12, 0, 0] });
mat('bellIn', KIND.BELL, [0.08, 0.075, 0.07], 0.6, 0.6, { fx: false, e: [1, 0, 0] });
mat('white', KIND.PLAIN, [0.7, 0.7, 0.68], 0.5, 0, { fx: false });
mat('red', KIND.PLAIN, [0.4, 0.04, 0.03], 0.5, 0, { fx: false });
mat('yellow', KIND.PLAIN, [0.55, 0.36, 0.04], 0.5, 0, { fx: false });
mat('glass', KIND.GLASS, [0.004, 0.005, 0.006], 0.05, 0, { fx: false, e: [0.3, H.win.w / 2, H.win.h / 2] });
MATS.lamp = { lamp: [6, 5.6, 5] };
MATS.lampA = { lamp: [5, 2.6, 0.5] };
export class Kit {
  constructor(name, lod = 0) {
    this.name = name;
    this.lod = lod;
    this.hi = !lod;
    this.xf = G.sharedXf();
    this.root = new G.Geo(4).joinXf(this.xf);
    this.b = new Map();
    this.r = rng(7);
  }
  g(m) {
    let g = this.b.get(m);
    if (!g) {
      if (!MATS[m]) throw new Error('hull: no finish ' + m);
      g = new G.Geo(1024).joinXf(this.xf);
      this.b.set(m, g);
    }
    g.rand = this.r() * 0.999;
    return g;
  }
  at(m, fn) {
    this.root.with(m, fn);
    return this;
  }
  on(p, dir, fn, hint) {
    this.root.with(frameY(dir, p, hint || (Math.abs(norm(dir)[1]) < 0.9 ? G.Y : G.X)), fn);
    return this;
  }
  n(k) {
    return this.hi ? k : Math.max(6, Math.round(k / 4) * 2);
  }
  box(m, sx, sy, sz, c, ch) {
    const g = this.g(m);
    if (ch !== 0 && this.hi) G.cbox(g, sx, sy, sz, ch ?? Math.min(0.02, Math.min(sx, sy, sz) * 0.15), c);
    else G.box(g, sx, sy, sz, c);
  }
  cyl(m, r, y0, y1, seg = 16, o = {}) {
    G.cyl(this.g(m), r, y0, y1, this.n(seg), { ch: this.hi ? (o.ch ?? 0) : 0, r1: o.r1 ?? r });
  }
  lathe(m, prof, seg = 24, o) {
    G.lathe(this.g(m), prof, this.n(seg), { crease: 0.6, ...o });
  }
  solid(m, prof, seg = 24, o) {
    G.lathe(this.g(m), [...prof, prof[0]], this.n(seg), { crease: 0.5, ...o });
  }
  ring(m, r0, r1, y0, y1, seg = 24) {
    this.solid(
      m,
      [
        [r0, y0],
        [r1, y0],
        [r1, y1],
        [r0, y1],
      ],
      seg,
    );
  }
  rod(m, a, b, r, s = 8) {
    if (dist(a, b) > 1e-5) G.tube(this.g(m), [a, b], r, this.n(s), { caps: true });
  }
  cone(m, a, b, r0, r1, s = 12) {
    G.tube(this.g(m), [a, b], (t) => lerp(r0, r1, t), this.n(s), { caps: true });
  }
  pipe(m, pts, r, bend = r * 3, s = 10) {
    G.tube(this.g(m), G.filletPath(pts, bend, this.hi ? 5 : 2), r, this.n(s), { caps: true });
  }
  hose(m, pts, r, s = 8) {
    G.tube(this.g(m), pts, r, this.n(s), { caps: true });
  }
  beam(m, a, b, w, h = w, up = G.Y) {
    G.beam(this.g(m), a, b, w, h, this.hi ? Math.min(w, h) * 0.12 : 0, up, true);
  }
  ball(m, c, r, s = 12, sy = 1) {
    G.sphere(this.g(m), r, this.n(s), Math.max(4, this.n(s) >> 1), c, sy);
  }
  torus(m, R, r, y = 0, seg = 32, s = 8) {
    this.g(m).with(T(0, y, 0), (q) => G.torus(q, R, r, this.n(seg), this.n(s)));
  }
  quad(m, a, b, c, d, hint) {
    G.quadN(this.g(m), a, b, c, d, hint);
  }
  poly(m, pts, n) {
    G.poly(this.g(m), pts, n);
  }
  extrude(m, prof, a, b, up = G.Y, o = {}) {
    G.extrude(this.g(m), prof, a, b, { up, caps: true, smoothAng: 0.4, ...o });
  }
  patch(m, nu, nv, fn, o) {
    return G.patch(this.g(m), nu, nv, fn, o);
  }
  /*                                                                                                             */
  grid(m, P, uv, out, o = {}) {
    const g = this.g(m),
      nv = P.length - 1,
      nu = P[0].length - 1,
      base = g.nv;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const a = P[j][Math.max(0, i - 1)],
          b = P[j][Math.min(nu, i + 1)],
          c = P[Math.max(0, j - 1)][i],
          d = P[Math.min(nv, j + 1)][i];
        let n = norm(cross(sub(b, a), sub(d, c)));
        const h = typeof out === 'function' ? out(P[j][i], i, j) : out;
        if (h && dot(n, h) < 0) n = mul(n, -1);
        const q = uv ? uv(i, j) : [i, j],
          p = P[j][i];
        g.vert(p[0], p[1], p[2], n[0], n[1], n[2], q[0], q[1], 1, 0, 0, 1, -1, o.ao ? o.ao(i, j) : -1);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i;
        g.quad(a, a + 1, a + nu + 2, a + nu + 1);
      }
  }
  build(meta = {}) {
    const L = [...this.b].filter(([, g]) => g.ni);
    let nv = 0,
      ni = 0;
    for (const [, g] of L) {
      nv += g.nv;
      ni += g.ni;
    }
    const Me = {
      positions: new Float32Array(nv * 3),
      normals: new Float32Array(nv * 3),
      uvs: new Float32Array(nv * 2),
      edges: new Float32Array(nv),
      ao: new Float32Array(nv),
      partIds: new Uint32Array(nv),
      indices: new Uint32Array(ni),
    };
    const parts = [],
      mn = [1e9, 1e9, 1e9],
      mx = [-1e9, -1e9, -1e9];
    let vo = 0,
      io = 0;
    L.forEach(([k, g], id) => {
      const V = g.v,
        f = MATS[k],
        a = [1e9, 1e9, 1e9],
        b = [-1e9, -1e9, -1e9];
      for (let i = 0; i < g.nv; i++) {
        const s = i * 16,
          d = vo + i;
        for (let c = 0; c < 3; c++) {
          const q = V[s + c];
          Me.positions[d * 3 + c] = q;
          Me.normals[d * 3 + c] = V[s + 3 + c];
          if (q < a[c]) a[c] = q;
          if (q > b[c]) b[c] = q;
        }
        Me.uvs[d * 2] = V[s + 6];
        Me.uvs[d * 2 + 1] = V[s + 7];
        Me.ao[d] = V[s + 12];
        Me.edges[d] = V[s + 14];
        Me.partIds[d] = id;
      }
      for (let c = 0; c < 3; c++) {
        mn[c] = Math.min(mn[c], a[c]);
        mx[c] = Math.max(mx[c], b[c]);
      }
      for (let i = 0; i < g.ni; i++) Me.indices[io + i] = g.i[i] + vo;
      const p = {
        id,
        name: (f.many ? 'fg-ss-' : 'ss-') + k,
        group: 'root',
        finish: 'paint-grey',
        finishId: 1,
        emit: [0, 0, 0],
        role: null,
        tint: [1, 1, 1],
        age: 0.2,
        contact: 0,
        seed: hash(id + 3.3),
        flags: 2,
        extent: [0, 0],
        start: io,
        count: g.ni,
        bounds: { min: a, max: b },
        mass: 1,
        skin: false,
      };
      if (f.lamp) Object.assign(p, { role: 'lamp', emit: f.lamp, fxSurface: false });
      else
        Object.assign(p, {
          finish: f.fin,
          finishId: FIN.indexOf(f.fin),
          tint: f.c.map((v) => clamp(v / (MEAN[f.fin] || 0.3), 0.2, 2)),
          color: [...f.c, 1],
          fxSurface: f.star || f.fx,
          user: [
            ((GATE << 24) |
              f.kind |
              (b8(f.m, 63) << 4) |
              ((f.star?.family === 'steel' ? 1 : 0) << 10) |
              (0x2a5 << 12)) >>>
              0,
            (b8(f.c[0]) | (b8(f.c[1]) << 8) | (b8(f.c[2]) << 16) | (b8(f.r) << 24)) >>> 0,
          ],
          extra: [f.e[0], f.e[1], f.e[2], 0],
        });
      parts.push(p);
      vo += g.nv;
      io += g.ni;
    });
    return {
      name: this.name,
      lod: this.lod,
      bounds: { min: mn, max: mx },
      triangles: ni / 3,
      mass: 1,
      mesh: Me,
      parts,
      joints: [],
      sockets: [],
      zones: [],
      lights: [],
      bodies: [],
      views: [],
      meta: {
        skin: false,
        starshipHull: Object.fromEntries(
          L.map(([k], i) => [parts[i].name, MATS[k].star ? MATS[k].fx : null]).filter((q) => q[1] !== null),
        ),
        ...meta,
      },
    };
  }
}

import { D2R, rad, slope, P, N, S3 } from './spec.js';
/*                                                                           */
export function onHull(a, y, o = 0) {
  const z = N(a, y),
    x = [Math.cos(a), 0, -Math.sin(a)],
    yy = cross(z, x);
  return basis(x, yy, z, S3(a, y, o));
}
/*                                                            */
export function conform(a, y, x, v, o = 0) {
  const yy = y + v / Math.hypot(1, slope(y));
  return S3(a + x / rad(yy), yy, o);
}
export function conformN(a, y, x, v) {
  const yy = y + v / Math.hypot(1, slope(y));
  return N(a + x / rad(yy), yy);
}
/*                                                                           */
export function slab(k, m, a0, a1, y0, y1, r0, r1, o = {}) {
  if (a1 < a0) [a0, a1] = [a1, a0];
  const nu = Math.max(1, Math.ceil(Math.abs(a1 - a0) / ((o.da || 3) * D2R)));
  const face = (r, s) =>
    k.patch(m, nu, 1, (u, v) => {
      const a = lerp(a0, a1, u),
        y = lerp(y0, y1, v);
      return [...P(a, r, y), Math.sin(a) * s, 0, Math.cos(a) * s, a * r, y];
    });
  face(r1, 1);
  if (!o.open) face(r0, -1);
  for (const [y, s] of [
    [y0, -1],
    [y1, 1],
  ])
    k.patch(m, nu, 1, (u, v) => {
      const a = lerp(a0, a1, u),
        r = lerp(r0, r1, v);
      return [...P(a, r, y), 0, s, 0, a * r1, r];
    });
  for (const [a, s] of [
    [a0, -1],
    [a1, 1],
  ])
    k.quad(m, P(a, r0, y0), P(a, r1, y0), P(a, r1, y1), P(a, r0, y1), [Math.cos(a) * s, 0, -Math.sin(a) * s]);
}
export function rrect(w, h, r, n = 5, mid = 0) {
  const o = [];
  for (let c = 0; c < 4; c++) {
    const cx = (c === 0 || c === 3 ? 1 : -1) * (w / 2 - r),
      cy = (c < 2 ? 1 : -1) * (h / 2 - r);
    for (let i = 0; i <= n; i++) {
      const t = ((c + i / n) * Math.PI) / 2;
      o.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]);
    }
    if (mid) {
      const c2 = (c + 1) % 4,
        nx = (c2 === 0 || c2 === 3 ? 1 : -1) * (w / 2 - r),
        ny = (c2 < 2 ? 1 : -1) * (h / 2 - r),
        t = ((c + 1) * Math.PI) / 2;
      const A = o[o.length - 1],
        B = [nx + Math.cos(t) * r, ny + Math.sin(t) * r];
      for (let i = 1; i <= mid; i++) o.push([lerp(A[0], B[0], i / (mid + 1)), lerp(A[1], B[1], i / (mid + 1))]);
    }
  }
  return o;
}
/*                                   */
export function decal(k, m, a, y, L, o, rings = 2) {
  const g = k.g(m),
    base = g.nv,
    cnt = L.length;
  const put = (x, v) => g.vert(...conform(a, y, x, v, o), ...conformN(a, y, x, v), x, v, 1, 0, 0);
  put(0, 0);
  for (let r = 1; r <= rings; r++) for (const [x, v] of L) put((x * r) / rings, (v * r) / rings);
  for (let i = 0; i < cnt; i++) {
    const j = (i + 1) % cnt;
    g.tri(base, base + 1 + i, base + 1 + j);
    for (let r = 1; r < rings; r++) {
      const b = base + 1 + (r - 1) * cnt;
      g.quad(b + i, b + j, b + cnt + j, b + cnt + i);
    }
  }
}
/*                                                                     */
export function rim(k, m, a, y, list, hint) {
  const rows = list.map(([L, o]) => [...L, L[0]].map(([x, v]) => conform(a, y, x, v, o)));
  k.grid(m, rows, (i, j) => [i * 0.08, j * 0.04], hint || N(a, y));
}
