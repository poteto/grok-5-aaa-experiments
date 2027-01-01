import * as G from './geo.js';
import { noise, fbm, hash, clamp, smooth } from './core.js';
import { refine, HARD_MAP, MODE, ON } from './payload-surf.js';
import { chamfers } from './payload-detail.js';
export * from './geo.js';
export { G };
const { Geo, VS, T, M, frameY, X, Y, Z, TAU } = G;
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
const MEAN = [
  [0.64, 0.61, 0.55],
  [0.22, 0.22, 0.23],
  [0.53, 0.27, 0.06],
  [0.04, 0.04, 0.04],
  [0.67, 0.64, 0.56],
  [0.89, 0.53, 0.16],
  [0.77, 0.77, 0.79],
  [0.45, 0.47, 0.51],
  [0.85, 0.58, 0.24],
  [0.83, 0.84, 0.84],
  [0.24, 0.25, 0.27],
  [0.6, 0.55, 0.49],
  [0.03, 0.02, 0.02],
  [0.06, 0.06, 0.06],
  [0.74, 0.73, 0.71],
  [0.04, 0.04, 0.07],
];

const F = (kind, color, rough, eng, fx, more = {}) => ({
  kind,
  color,
  rough,
  metal: kind === 'metal' || kind === 'foil' ? 1 : 0,
  ...more,
  _e: eng,
  _fx: fx,
});
export const HARD = {
  hGold: F('foil', [0.95, 0.56, 0.15], 0.28, 'mli-gold', false, { bump: 0.6, shader: 'sfFoil', params: [1, 0.12] }),
  hGold2: F('foil', [0.9, 0.46, 0.11], 0.3, 'mli-gold', false, { bump: 0.6, shader: 'sfFoil', params: [1.15, 0.12] }),
  hGold3: F('foil', [0.95, 0.64, 0.24], 0.27, 'mli-gold', false, { bump: 0.6, shader: 'sfFoil', params: [0.9, 0.1] }),
  hSilver: F('foil', [0.86, 0.87, 0.89], 0.26, 'mli-silver', false, {
    bump: 0.6,
    shader: 'sfFoil',
    params: [0.9, 0.08],
  }),
  hTape: F('foil', [0.72, 0.36, 0.08], 0.22, 'anodised-gold', false, {
    bump: 0.2,
    shader: 'sfFoil',
    params: [0.35, 0.1],
  }),
  hTapeS: F('metal', [0.8, 0.8, 0.82], 0.25, 'brushed', 'foil'),
  hKapton: F('shell', [0.45, 0.27, 0.06], 0.6, 'anodised-gold', false, { coat: 0, f0: 0.02 }),
  hGrip: F('shell', [0.62, 0.42, 0.08], 0.45, 'paint-safety', 'plain', { wear: 0.25, coat: 0.15 }),
  hDish: F('shell', [0.27, 0.27, 0.27], 0.7, 'paint-grey', 'plain', { coat: 0, wear: 0.05 }),
  hSpring: F('metal', [0.75, 0.42, 0.12], 0.35, 'anodised-gold', 'machined'),
  hFrame: F('shell', [0.5, 0.51, 0.52], 0.42, 'paint-white', 'plain', { wear: 0.2, coat: 0.1 }),
  hAlu: F('metal', [0.8, 0.81, 0.83], 0.32, 'brushed', 'machined'),
  hAluD: F('metal', [0.55, 0.56, 0.58], 0.4, 'anodised', 'machined'),
  hTi: F('metal', [0.52, 0.5, 0.47], 0.35, 'anodised', 'machined'),
  hGun: F('metal', [0.2, 0.21, 0.23], 0.4, 'steel', 'machined'),
  hBlackM: F('metal', [0.07, 0.07, 0.075], 0.45, 'paint-black', 'plain'),
  hBrass: F('metal', [0.85, 0.62, 0.28], 0.3, 'anodised-gold', 'machined'),
  hCopper: F('metal', [0.85, 0.48, 0.32], 0.35, 'anodised-gold', 'machined'),
  hWhite: F('shell', [0.74, 0.74, 0.72], 0.45, 'paint-white', 'plain', { wear: 0.1 }),
  hRad: F('shell', [0.45, 0.46, 0.48], 0.4, 'radiator', 'plain', { coat: 0.2 }),
  hGrey: F('shell', [0.3, 0.31, 0.32], 0.5, 'paint-grey', 'plain', { wear: 0.2 }),
  hGreyL: F('shell', [0.48, 0.49, 0.5], 0.5, 'paint-white', 'plain', { wear: 0.2 }),
  hDark: F('shell', [0.06, 0.062, 0.066], 0.55, 'paint-black', 'plain'),
  hBlack: F('rubber', [0.02, 0.02, 0.022], 0.8, 'paint-black', 'plain'),
  hCarbon: F('shell', [0.03, 0.032, 0.04], 0.7, 'carbon', false, { coat: 0, f0: 0.02 }),
  hCell: F('solar', [0.012, 0.03, 0.15], 0.6, 'solar', false, { coat: 0, shader: 'sfCell', params: [0.004] }),
  hCell2: F('solar', [0.018, 0.04, 0.19], 0.6, 'solar', false, { coat: 0, shader: 'sfCell', params: [0.004] }),
  hCell3: F('solar', [0.025, 0.03, 0.15], 0.6, 'solar', false, { coat: 0, shader: 'sfCell', params: [0.004] }),
  hBus: F('shell', [0.3, 0.32, 0.36], 0.6, 'paint-grey', false, { coat: 0, f0: 0.02 }),
  hYellow: F('shell', [0.78, 0.52, 0.04], 0.42, 'paint-safety', 'plain', { wear: 0.25, coat: 0.2 }),
  hOrange: F('shell', [0.75, 0.22, 0.03], 0.45, 'paint-safety', 'plain', { wear: 0.2 }),
  hRed: F('shell', [0.55, 0.04, 0.03], 0.45, 'paint-white', 'plain'),
  hBlue: F('shell', [0.05, 0.14, 0.4], 0.45, 'paint-white', 'plain'),
  hGreen: F('shell', [0.06, 0.35, 0.12], 0.45, 'paint-white', 'plain'),
  hCable: F('rubber', [0.04, 0.04, 0.045], 0.55, 'paint-black', 'plain'),
  hCableW: F('fabric', [0.62, 0.6, 0.55], 0.7, 'mli-cloth', 'plain'),
  hCableO: F('rubber', [0.6, 0.25, 0.05], 0.5, 'paint-safety', 'plain'),
  hRubber: F('rubber', [0.05, 0.05, 0.055], 0.7, 'paint-black', 'plain'),
  hLens: F('visor', [0.1, 0.16, 0.3], 0.05, 'paint-black', false, { metal: 1, coat: 1, coatRough: 0.03 }),
  hMirror: F('metal', [0.75, 0.8, 0.88], 0.08, 'brushed', 'plain'),
  hLampG: F('lamp', [0.2, 1, 0.4], 0.3, 'paint-white', false, { emit: [0.3, 3, 0.8] }),
  hLampA: F('lamp', [1, 0.5, 0.1], 0.3, 'paint-white', false, { emit: [4, 1.8, 0.2] }),
  hLampW: F('lamp', [1, 1, 1], 0.3, 'paint-white', false, { emit: [4, 3.8, 3.5] }),
  hThread: F('metal', [0.52, 0.5, 0.47], 0.38, 'anodised', 'machined', {
    shader: 'plSurf',
    params: [0.3, 0.0025, 0, MODE.thread],
  }),
  hKnurl: F('metal', [0.55, 0.56, 0.58], 0.4, 'anodised', 'machined', {
    shader: 'plSurf',
    params: [0.3, 0.0025, 0, MODE.knurl],
  }),
  hKnurlB: F('metal', [0.85, 0.62, 0.28], 0.32, 'anodised-gold', 'machined', {
    shader: 'plSurf',
    params: [0.3, 0.002, 0, MODE.knurl],
  }),
  hRace: F('metal', [0.72, 0.72, 0.73], 0.25, 'brushed', 'machined', {
    shader: 'plSurf',
    params: [0.2, 0, 0, MODE.metal],
  }),
};
refine(HARD, HARD_MAP);

if (ON)
  for (const k of ['hGold', 'hGold2', 'hGold3', 'hTape', 'hCell', 'hCell2', 'hCell3']) HARD[k].part = { flags: 10 };
const EDGE = new Set(
  Object.keys(HARD).filter(
    (k) => HARD[k].shader === 'plSurf' && [MODE.metal, MODE.paint, MODE.grip].includes(HARD[k].params[3]),
  ),
);
export const HARD_MATS = Object.fromEntries(Object.entries(HARD).map(([k, { _e, _fx, ...m }]) => [k, m]));
function engine(k) {
  const m = HARD[k],
    id = FIN.indexOf(m._e),
    c = m.color;
  const tint =
    m._e === 'solar'
      ? [1, 1.1, 1.6].map((v) => v * (k === 'hCell2' ? 1.3 : k === 'hCell3' ? 1.15 : 1))
      : c.map((v, i) => +clamp(v / MEAN[id][i], 0.02, 6).toFixed(3));
  return {
    finish: m._e,
    finishId: id,
    tint,
    emit: m.emit || [0, 0, 0],
    role: m.kind === 'lamp' ? 'lamp' : m.kind === 'visor' ? 'glass' : null,
    age: 0.12,
    contact: 0.05,
    fxSurface: m._fx,
  };
}
const ax = (a) => (a === 'x' ? X : a === 'y' ? Y : a === 'z' ? Z : a);
const fr = (a, c) => {
  const d = ax(a);
  return frameY(d, c, Math.abs(d[0]) > 0.9 ? Y : X);
};
export class Kit {
  constructor(name, lod = 0) {
    this.name = name;
    this.lod = lod;
    this.xf = G.sharedXf();
    this.L = new Map();
    this.root = this.g('hAlu');
  }
  g(m) {
    if (!HARD[m]) throw new Error('no finish ' + m);
    let g = this.L.get(m);
    if (!g) {
      g = new Geo(256).joinXf(this.xf);
      this.L.set(m, g);
    }
    if (ON && EDGE.has(m)) {
      this.np = (this.np || 0) + 1;
      g.uvOff = [hash(this.np * 1.37) * 2, hash(this.np * 2.91 + 7) * 2];
    }
    return g;
  }
  get hi() {
    return !this.lod;
  }
  n(k) {
    return this.lod ? Math.max(6, Math.round(k * 0.4)) : k;
  }
  at(m, fn) {
    this.root.push(m);
    fn(this);
    this.root.pop();
    return this;
  }
  to(x, y, z, fn) {
    return this.at(T(x, y, z), fn);
  }
  /*                            */
  on(c, d, fn, hint) {
    d = ax(d);
    return this.at(frameY(d, c, hint || (Math.abs(d[0]) > 0.9 ? Y : X)), fn);
  }
  b(m, sx, sy, sz, x = 0, y = 0, z = 0, ch) {
    const mn = Math.min(sx, sy, sz);
    if (this.lod && Math.max(sx, sy, sz) < 0.05) return;
    const c = ch ?? Math.min(0.006, mn * 0.2);
    if (c > 0.0008 && !this.lod) G.cbox(this.g(m), sx, sy, sz, c, [x, y, z]);
    else G.box(this.g(m), sx, sy, sz, [x, y, z]);
  }
  c(m, a, r, l, x = 0, y = 0, z = 0, seg = 20, o = {}) {
    if (this.lod && r < 0.012) return;
    const g = this.g(m);
    g.with(fr(a, [x, y, z]), () =>
      G.cyl(g, r, -l / 2, l / 2, this.n(seg), {
        ch: o.ch ?? (this.lod || r < 0.008 ? 0 : Math.min(0.004, r * 0.15, l * 0.2)),
        r1: o.r1 ?? r,
        caps: o.caps ?? true,
      }),
    );
  }
  lathe(m, a, prof, x = 0, y = 0, z = 0, seg = 32, o = {}) {
    const g = this.g(m);
    g.with(fr(a, [x, y, z]), () => G.lathe(g, prof, this.n(seg), { crease: 0.6, ...o }));
  }
  ring(m, a, ri, ro, l, x = 0, y = 0, z = 0, seg = 40) {
    const h = l / 2,
      c = Math.min(0.003, (ro - ri) * 0.25, h * 0.4);
    this.lathe(
      m,
      a,
      [
        [ri, -h],
        [ro - c, -h],
        [ro, -h + c],
        [ro, h - c],
        [ro - c, h],
        [ri, h],
        [ri, -h],
      ],
      x,
      y,
      z,
      seg,
    );
  }
  torus(m, a, R, r, x = 0, y = 0, z = 0, seg = 40, sides = 8) {
    const g = this.g(m);
    g.with(fr(a, [x, y, z]), () => G.torus(g, R, r, this.n(seg), this.lod ? 5 : sides));
  }
  ball(m, r, x, y, z, seg = 16) {
    G.sphere(this.g(m), r, this.n(seg), this.lod ? 5 : seg >> 1, [x, y, z]);
  }
  rod(m, a, b, r, seg = 10) {
    if (this.lod && r < 0.008) return;
    G.rod(this.g(m), a, b, r, this.n(seg), true);
  }
  tube(m, pts, r, seg = 10, bend = 0) {
    if (this.lod && r < 0.008) return;
    G.tube(this.g(m), bend ? G.filletPath(pts, bend, this.lod ? 2 : 5) : pts, r, this.n(seg), { caps: true });
  }
  beam(m, a, b, w, h = w, up = Y, ch) {
    G.extrude(this.g(m), G.profRect(w, h, this.lod ? 0 : (ch ?? Math.min(0.005, Math.min(w, h) * 0.18))), a, b, {
      up,
      smoothAng: 0.1,
    });
  }
  ext(m, prof, a, b, up = Y, o = {}) {
    G.extrude(this.g(m), prof, a, b, { up, smoothAng: 0.3, ...o });
  }
  pxy(m, prof, z0, z1) {
    this.ext(m, prof, [0, 0, z0], [0, 0, z1], Y);
  }
  pzy(m, prof, x0, x1) {
    this.ext(
      m,
      prof.map(([z, y]) => [-z, y]),
      [x0, 0, 0],
      [x1, 0, 0],
      Y,
    );
  }
  pxz(m, prof, y0, y1) {
    this.ext(
      m,
      prof.map(([x, z]) => [-x, z]),
      [0, y0, 0],
      [0, y1, 0],
      Z,
    );
  }
  bolt(m, a, x, y, z, r = 0.005) {
    if (this.lod) return;
    const g = this.g(m);
    g.with(fr(a, [x, y, z]), () => this.head(g, r));
  }
  /*                                     */
  head(g, r) {
    if (!ON) {
      G.cyl(g, r, -r * 0.3, r * 0.7, 6);
      return;
    }
    if (r < 0.0035) {
      G.cyl(g, r, -r * 0.3, r * 0.7, 6);
      return;
    }
    G.lathe(
      g,
      [
        [r * 1.35, -r * 0.3],
        [r * 1.35, r * 0.12],
        [r, r * 0.12],
        [r, r * 0.85],
        [r * 0.5, r * 0.85],
      ],
      6,
      { crease: 0.5 },
    );
    G.lathe(
      this.g('hBlack'),
      [
        [r * 0.5, r * 0.78],
        [0, r * 0.78],
      ],
      6,
    );
  }
  bolts(m, a, R, n, r, x, y, z, a0 = 0) {
    if (this.lod) return;
    const g = this.g(m);
    g.with(fr(a, [x, y, z]), () => {
      for (let i = 0; i < n; i++) {
        const t = a0 + (i / n) * TAU;
        g.with(T(Math.cos(t) * R, 0, Math.sin(t) * R), () => this.head(g, r));
      }
    });
  }
  quad(m, a, b, c, d, n) {
    G.quadN(this.g(m), a, b, c, d, n);
  }
  /*                                                                                  */
  sheet(m, w, d, nu, nv, h, ao) {
    if (this.lod) {
      nu = Math.max(1, nu >> 3);
      nv = Math.max(1, nv >> 3);
    }
    const e = 0.004;
    G.patch(this.g(m), nu, nv, (u, v) => {
      const x = (u - 0.5) * w,
        z = (v - 0.5) * d,
        y = h(x, z);
      const dx = (h(x + e, z) - h(x - e, z)) / (2 * e),
        dz = (h(x, z + e) - h(x, z - e)) / (2 * e),
        n = G.norm([-dx, 1, -dz]);
      return [x, y, z, n[0], n[1], n[2], x, z, 1, 0, 0, 1, 0, ao ? ao(x, z, y) : 1];
    });
  }
  /*                                                                                                              */
  surf(m, nu, nv, f, { flip = false, wrap = false } = {}) {
    const g = this.g(m),
      W = nu + 1,
      Q = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) Q.push(f(i / nu, j / nv));
    const at = (i, j) => {
      if (wrap) i = (i + nu) % nu;
      else i = Math.max(0, Math.min(nu, i));
      return Q[Math.max(0, Math.min(nv, j)) * W + i];
    };
    const base = g.nv;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const q = Q[j * W + i],
          a = at(i - 1, j),
          b = at(i + 1, j),
          c = at(i, j - 1),
          d = at(i, j + 1);
        const du = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
          dv = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
        let n = G.norm(G.cross(du, dv));
        if (flip) n = G.neg(n);
        g.vert(q[0], q[1], q[2], n[0], n[1], n[2], q[3] ?? 0, q[4] ?? 0, 1, 0, 0, 1, 0, q[5] ?? 1);
        if (q[6] != null) (g.ed ||= new Map()).set(g.nv - 1, q[6]);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * W + i;
        g.quad(a, a + 1, a + W + 1, a + W);
      }
  }
  /*                                                           */
  blanket(m, w, d, { puff = 0.008, crinkle = 0.004, seed = 1, res = 0.016, tape = 'hTape', edge = true } = {}) {
    const s = seed * 7.31;
    const h = (x, z) => {
      const ex = Math.min(w / 2 - Math.abs(x), d / 2 - Math.abs(z)),
        k = smooth(0, 0.06, ex);
      const r1 = 1 - Math.abs(2 * noise(x * 14 + s, z * 9, s) - 1),
        r2 = 1 - Math.abs(2 * noise(x * 8 - z * 6 + s, z * 17 + x * 5, s + 3) - 1);
      return 0.002 + k * (puff * (0.6 + 0.8 * fbm(x * 5 + s, z * 5, s)));
    };
    this.sheet(
      m,
      w,
      d,
      Math.max(2, Math.round(w / res)),
      Math.max(2, Math.round(d / res)),
      h,
      (x, z) => 0.75 + 0.25 * smooth(0, 0.04, Math.min(w / 2 - Math.abs(x), d / 2 - Math.abs(z))),
    );
    if (edge && this.hi) {
      const t = 0.018;
      for (const sg of [-1, 1]) {
        this.b(tape, w, 0.006, t, 0, 0.002, sg * (d / 2 - t / 2), 0.001);
        this.b(tape, t, 0.006, d, sg * (w / 2 - t / 2), 0.0025, 0, 0.001);
      }
    }
    return h;
  }
  build(fam = 'machine') {
    const L = [...this.L].filter(([, g]) => g.ni);
    let nv = 0,
      ni = 0;
    for (const [, g] of L) {
      nv += g.nv;
      ni += g.ni;
    }
    const Mh = {
      positions: new Float32Array(nv * 3),
      normals: new Float32Array(nv * 3),
      uvs: new Float32Array(nv * 2),
      edges: new Float32Array(nv).fill(100),
      ao: new Float32Array(nv),
      partIds: new Uint32Array(nv),
      indices: new Uint32Array(ni),
    };
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9];
    let vo = 0,
      io = 0;
    const parts = L.map(([k, g], id) => {
      const a = [1e9, 1e9, 1e9],
        b = [-1e9, -1e9, -1e9];
      for (let i = 0; i < g.nv; i++) {
        const s = i * VS,
          v = vo + i;
        for (let c = 0; c < 3; c++) {
          const p = g.v[s + c];
          Mh.positions[v * 3 + c] = p;
          Mh.normals[v * 3 + c] = g.v[s + 3 + c];
          if (p < a[c]) a[c] = p;
          if (p > b[c]) b[c] = p;
        }
        Mh.uvs[v * 2] = g.v[s + 6];
        Mh.uvs[v * 2 + 1] = g.v[s + 7];
        Mh.ao[v] = g.v[s + 12];
        Mh.partIds[v] = id;
      }
      if (g.ed) for (const [i, e] of g.ed) Mh.edges[vo + i] = e;
      else if (ON && EDGE.has(k)) chamfers(g, Mh.edges, vo);
      for (let i = 0; i < g.ni; i++) Mh.indices[io + i] = g.i[i] + vo;
      for (let c = 0; c < 3; c++) {
        lo[c] = Math.min(lo[c], a[c]);
        hi[c] = Math.max(hi[c], b[c]);
      }
      const p = {
        id,
        name: k,
        mat: k,
        group: 'root',
        seed: (id * 0.618 + 0.2) % 1,
        flags: 8,
        extent: [0, 0],
        keep: true,
        ...engine(k),
        start: io,
        count: g.ni,
        bounds: { min: a, max: b },
      };
      vo += g.nv;
      io += g.ni;
      return p;
    });
    return {
      name: this.name,
      lod: 0,
      mesh: Mh,
      parts,
      bounds: { min: lo, max: hi },
      triangles: ni / 3,
      joints: [],
      sockets: [],
      zones: [],
      lights: [],
      bodies: [],
      views: [],
      meta: { fxSurface: fam },
      mass: 10,
    };
  }
}
const cache = new Map();
export const model = (name, lod, fn, fam) => {
  const k = name + lod;
  if (!cache.has(k)) {
    const K = new Kit(name, lod);
    fn(K);
    cache.set(k, K.build(fam));
  }
  return cache.get(k);
};
/*foil-hook*/
