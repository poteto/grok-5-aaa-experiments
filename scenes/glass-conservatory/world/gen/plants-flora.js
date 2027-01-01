import * as K from './kit.js';
const { Mesh, X, add, sub, scale, madd, dot, cross, len, norm, mix3, rotateAxis, anyPerp, makeRng, packInst } = K;
export { Mesh, X, add, sub, scale, madd, dot, cross, len, norm, mix3, rotateAxis, anyPerp, makeRng, packInst };
export const { grid, tube, lathe, sweep } = K;

export const UP = [0, 1, 0],
  TAU = Math.PI * 2,
  GOLD = 2.39996323;
export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const dirAE = (az, el) => [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
export function hash(x, y, s = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise(x, y, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(y);
  let u = x - i,
    v = y - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  return mix(mix(hash(i, j, s), hash(i + 1, j, s), u), mix(hash(i, j + 1, s), hash(i + 1, j + 1, s), u), v);
}
export function noise3(x, y, z, s = 0) {
  const k = Math.floor(z);
  let w = z - k;
  w = w * w * (3 - 2 * w);
  return mix(noise(x, y, s + k * 131), noise(x, y, s + (k + 1) * 131), w);
}
export function fbm(x, y, s = 0, o = 4) {
  let a = 0.5,
    t = 0,
    n = 0;
  for (let k = 0; k < o; k++) {
    t += a * noise(x, y, s + k);
    n += a;
    a *= 0.5;
    x = x * 2.03 + 7.1;
    y = y * 2.03 + 3.7;
  }
  return t / n;
}

export const prof = (a, b) => {
  const pk = a / (a + b),
    n = pk ** a * (1 - pk) ** b;
  return (t) => {
    t = clamp(t, 0.0005, 0.9995);
    return (t ** a * (1 - t) ** b) / n;
  };
};

export function leafMat(m, col, mode, dmg = 0, age = 0.4, rnd = 0.5, tr = 0.6, ao = 1) {
  m.col = col;
  m.ao = clamp(ao);
  m.ex = [mode + clamp(dmg, 0, 0.98) * 0.99, clamp(age), rnd, clamp(tr)];
}

export function barkMat(m, col, style, rnd = 0.5, moss = 0, wet = 0.1, ao = 0.95) {
  m.col = col;
  m.ao = ao;
  m.ex = [style, moss, wet, rnd];
}

export const veinPhase = (v, r, rnd) => v * 9 - 2.2 * r - 0.8 * r * r + rnd * 5;

export function spline(pts) {
  const n = pts.length;
  if (n < 2) return () => pts[0].slice();
  return (t) => {
    const f = clamp(t) * (n - 1);
    let i = Math.min(n - 2, f | 0);
    const u = f - i,
      a = pts[Math.max(0, i - 1)],
      b = pts[i],
      c = pts[i + 1],
      d = pts[Math.min(n - 1, i + 2)];
    return [0, 1, 2].map(
      (j) =>
        0.5 *
        (2 * b[j] +
          (c[j] - a[j]) * u +
          (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u +
          (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u),
    );
  };
}
export const resample = (pts, n) => {
  const f = spline(pts),
    o = [];
  for (let i = 0; i <= n; i++) o.push(f(i / n));
  return o;
};
export const plen = (pts) => {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i], pts[i - 1]);
  return l;
};

export function frames(pts, up = UP, roll = 0, twist = 0) {
  const n = pts.length - 1,
    F = [];
  let N0 = null;
  for (let i = 0; i <= n; i++) {
    const T = norm(sub(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]));
    let S = cross(N0 || up, T);
    if (len(S) < 0.03) S = N0 ? cross(N0, T) : anyPerp(T);
    if (len(S) < 1e-4) S = anyPerp(T);
    S = norm(S);
    let N = cross(T, S);
    N0 = N;
    const a = roll + (twist * i) / n;
    if (a) {
      S = rotateAxis(S, T, a);
      N = rotateAxis(N, T, a);
    }
    F.push({ p: pts[i], T, S, N });
  }
  return F;
}

export function place(p, fwd, up = UP, s = 1, roll = 0) {
  const z = norm(fwd);
  let x = cross(up, z);
  x = len(x) < 1e-3 ? anyPerp(z) : norm(x);
  if (roll) x = rotateAxis(x, z, roll);
  const y = cross(z, x);
  const k = typeof s === 'number' ? [s, s, s] : s;
  return X.basis(scale(x, k[0]), scale(y, k[1]), scale(z, k[2]), p);
}

export function withGrad(e) {
  e.grad = (x, y, z, f = e.free, h = 0.08) => {
    const g = [f(x + h, y, z) - f(x - h, y, z), f(x, y + h, z) - f(x, y - h, z), f(x, y, z + h) - f(x, y, z - h)];
    return len(g) < 1e-6 ? [0, 1, 0] : norm(g);
  };
  return e;
}
export function openEnv(o = {}) {
  const R = o.radius ?? 1e3,
    top = o.top ?? 1e3;
  const hosts = o.hosts || [];
  const hd = (x, y, z) => {
    let d = 99;
    for (const h of hosts) d = Math.min(d, h(x, y, z));
    return d;
  };
  const solid = (x, y, z) => Math.min(o.wall === undefined ? 99 : x - o.wall, hd(x, y, z));
  return withGrad({
    kind: 'open',
    ground: o.ground || (() => 0),
    free: (x, y, z) => Math.min(R - Math.hypot(x, z), top - y, solid(x, y, z)),
    solid,
    roof: () => Math.min(top, 50),
    moist: () => 0.6,
    light: () => 0.7,
    water: o.water ?? -100,
    pool: o.pool || (() => 99),
    path: () => 99,
    sun: norm([0.6, 0.7, -0.3]),
    ...o.env,
  });
}
export const capsule = (a, b, r0, r1 = r0) => {
  const ab = sub(b, a),
    l2 = dot(ab, ab);
  return (x, y, z) => {
    const t = clamp(((x - a[0]) * ab[0] + (y - a[1]) * ab[1] + (z - a[2]) * ab[2]) / l2);
    return Math.hypot(x - a[0] - ab[0] * t, y - a[1] - ab[1] * t, z - a[2] - ab[2] * t) - mix(r0, r1, t);
  };
};

export class Flora {
  constructor(prefix, env, o = {}) {
    this.prefix = prefix;
    this.env = env;
    this.ch = new Map();
    this.protos = new Map();
    this.extra = [];
    this.stats = {};
    this.anchors = [];
    this.hosts = [];
    this.sites = o.sites || env.sites || [];
    this.chunk = o.chunk || ((x, y, z) => `${Math.floor(x / 6)}_${Math.floor(z / 6)}`);
    this.rigAll = !!o.rigAll;
    this.n = 0;
    this.blades = o.blades || null;
    this.post = o.post;
    this.lean = !!o.lean;
  }
  bin(key, mat) {
    const k = key + '|' + mat;
    let c = this.ch.get(k);
    if (!c) this.ch.set(k, (c = { key, mat, m: new Mesh(1 << 13), ranges: [], rig: null }));
    return c;
  }
  grow(CAT, S) {
    const def = CAT[S.species];
    if (!def) throw new Error('unknown species ' + S.species);
    const B = new Builder(this, complete(S, def, this.env), def);
    const t = performanceNow();
    try {
      def.build(B, B.S);
      if (this.guard) B.check();
    } catch (e) {
      if (this.guard) B.discard();
      throw e;
    }
    B.finish();
    const st = this.stats[S.species] || (this.stats[S.species] = { n: 0, tris: 0, ms: 0 });
    st.n++;
    st.tris += B.used;
    st.ms += performanceNow() - t;
    return B;
  }
  done() {
    const out = [];
    for (const c of this.ch.values()) {
      if (!c.m.ni) continue;
      const geometry = c.m.build(),
        p = { name: `${this.prefix}-${c.key}-${c.mat}`, mat: c.mat, geometry, doubleSided: c.mat !== 'bark' };
      if (c.rig) {
        p.rig = c.rig;
        geometry.skin = skin(c);
        p.noLod = true;
      }
      out.push(p);
    }
    for (const [k, e] of this.protos)
      if (e.list.length)
        out.push({
          name: `${this.prefix}-i-${k}`,
          mat: e.mat,
          geometry: e.mesh.g,
          instances: packInst(e.list),
          doubleSided: e.mat !== 'bark',
          ...e.o,
        });
    const all = [...out, ...this.extra];
    if (all.length) {
      if (this.anchors.length) all[0].anchors = this.anchors;
      if (this.hosts.length) all[0].hosts = this.hosts;
    }
    return all;
  }
}
const performanceNow = () => (typeof performance !== 'undefined' ? performance.now() : 0);
export function complete(S, def, env) {
  const r = makeRng((S.seed ?? 1) * 31 + 7);
  const h = S.h ?? mix(def.h?.[0] ?? 0.5, def.h?.[1] ?? 1, 0.6);
  return {
    seed: 1,
    q: 0.7,
    I: 0.6,
    L: [0, 1, 0],
    moist: env.moist(S.x, S.z),
    age: r.range(0.3, 0.9),
    stress: 0.15,
    care: 0.3,
    hero: false,
    off: [0, 0],
    n: [0, 1, 0],
    ...S,
    h,
    y: S.y ?? env.ground(S.x, S.z),
    r: S.r ?? (def.r ? def.r(h) : h * 0.5),
  };
}
function skin(c) {
  const m = c.m,
    sk = new Float32Array(m.n * 2);
  for (const [a, b, id] of c.ranges) {
    const P = c.rig.flat[id].pts,
      acc = [0];
    for (let i = 1; i < P.length; i++) acc.push(acc[i - 1] + dist(P[i], P[i - 1]));
    const L = acc[acc.length - 1] || 1;
    for (let v = a; v < b && v < m.n; v++) {
      const o = v * 20,
        x = m.d[o],
        y = m.d[o + 1],
        z = m.d[o + 2];
      let best = 1e9,
        al = 0;
      for (let i = 1; i < P.length; i++) {
        const A = P[i - 1],
          Bq = P[i],
          ex = Bq[0] - A[0],
          ey = Bq[1] - A[1],
          ez = Bq[2] - A[2],
          l2 = ex * ex + ey * ey + ez * ez || 1e-9;
        const t = clamp(((x - A[0]) * ex + (y - A[1]) * ey + (z - A[2]) * ez) / l2),
          d = (x - A[0] - ex * t) ** 2 + (y - A[1] - ey * t) ** 2 + (z - A[2] - ez * t) ** 2;
        if (d < best) {
          best = d;
          al = (acc[i - 1] + (acc[i] - acc[i - 1]) * t) / L;
        }
      }
      sk[v * 2] = id;
      sk[v * 2 + 1] = al;
    }
  }
  return sk;
}

export class Builder {
  constructor(F, S, def) {
    this.F = F;
    this.a0 = F.anchors.length;
    this.S = S;
    this.def = def;
    this.env = F.env;
    this.p = [S.x, S.y, S.z];
    this.rng = makeRng((S.seed * 2654435761) >>> 0 || 1);
    this.q = S.q;
    this.cap = S.cap ?? Infinity;
    this.phase = this.rng();
    this.stiff = clamp((def.stiff ?? 0.5) + (this.rng() - 0.5) * 0.16);
    this.var = 0;
    this.used = 0;
    this.nodes = [];
    this.cur = -1;
    this.site = F.rigAll
      ? 'all'
      : (F.sites.find((s) => dist(s.center, [S.x, S.y + S.h * 0.5, S.z]) < s.radius + Math.min(S.r, 1))?.id ?? null);
    this.key = this.site ? `rig-${this.site}-${F.n}` : F.chunk(S.x, S.y, S.z);
    F.n++;
    this.bins = {};
    this.marks = {};
    const v = this.rng.range(0.88, 1.12) * mix(0.92, 1.08, S.I),
      hue = this.rng.range(-1, 1);
    this.tint = [v * (1 + 0.12 * hue + 0.1 * S.I), v, v * (1 - 0.15 * hue)];
  }
  bin(mat) {
    let c = this.bins[mat];
    if (!c) {
      c = this.bins[mat] = this.F.bin(this.key, mat);
      this.marks[mat] = [c.m.n, c.m.ni, c.m.n];
      if (this.site && !c.rig)
        c.rig = {
          site: this.site,
          plants: [{ id: this.key, species: this.S.species, kind: this.def.kind || 'broad', nodes: this.nodes }],
          flat: this.nodes,
        };
    }
    return c;
  }
  mesh(mat) {
    return this.bin(mat).m;
  }
  get leaf() {
    return this.mesh('leaf');
  }
  get bark() {
    return this.mesh('bark');
  }
  get tris() {
    let t = this.used;
    for (const k in this.bins) t += (this.bins[k].m.ni - this.marks[k][1]) / 3;
    return t;
  }
  w(m, sway, flutter = 0) {
    m.wind = [clamp(sway), this.phase, clamp(flutter, 0, 1) * 0.6, clamp(this.stiff + this.var)];
  }
  organ() {
    this.rng();
  }
  c(col, age = 0.4, amt = 0.12) {
    const r = this.rng,
      v = 1 + (r() - 0.5) * 2 * amt,
      o = Math.max(0, age - 0.55),
      y = Math.max(0, 0.3 - age),
      h = (r() - 0.5) * amt;
    return [
      col[0] * this.tint[0] * v * (1 + 0.7 * o + 1.0 * y + h),
      col[1] * this.tint[1] * v * (1 + 0.1 * o + 0.7 * y),
      col[2] * this.tint[2] * v * (1 - 0.3 * o),
    ];
  }
  node(parent, kind, pts, o = {}) {
    if (!pts || pts.length < 2) pts = [this.p.slice(), add(this.p, [0, Math.max(0.05, this.S.h), 0])];
    if (this.F.lean && !this.site) return 0;
    const P = pts.length > 10 ? resample(pts, 9) : pts,
      nd = { parent, kind, pts: P.map((p) => [p[0], p[1], p[2]]) };
    for (const k in o) {
      const v = o[k];
      if (typeof v === 'function' || v === undefined) continue;
      nd[k] = ArrayBuffer.isView(v) ? Array.from(v) : v;
    }
    if (Array.isArray(nd.w) && nd.w.length !== P.length && nd.w.length > 1) {
      const w = nd.w;
      nd.w = P.map((_, i) => {
        const f = (i / (P.length - 1)) * (w.length - 1),
          j = Math.min(w.length - 2, f | 0);
        return mix(w[j], w[j + 1], f - j);
      });
    }
    this.nodes.push(nd);
    this.bind(this.nodes.length - 1);
    return this.cur;
  }
  flush() {
    for (const k in this.bins) {
      const c = this.bins[k],
        mk = this.marks[k];
      if (this.site && c.m.n > mk[2]) {
        if (this.cur < 0) {
          this.cur = 0;
          this.nodes.push({
            parent: -1,
            kind: 'stem',
            pts: [this.p.slice(), add(this.p, [0, Math.max(0.05, this.S.h), 0])],
          });
        }
        c.ranges.push([mk[2], c.m.n, this.cur]);
      }
      mk[2] = c.m.n;
    }
  }
  bind(id) {
    if (this.site) this.flush();
    this.cur = id;
    return id;
  }
  mark(m) {
    return [m.n, m.ni];
  }
  undo(m, k) {
    m.n = k[0];
    m.ni = k[1];
    for (const b in this.bins)
      if (this.bins[b].m === m) {
        const c = this.bins[b];
        this.marks[b][2] = Math.min(this.marks[b][2], m.n);
        c.ranges = c.ranges.filter((r) => r[0] < m.n);
        for (const r of c.ranges) r[1] = Math.min(r[1], m.n);
      }
  }
  inst(key, make, xf, o = {}) {
    let e = this.F.protos.get(key);
    if (!e) {
      const m = new Mesh(1024);
      make(m);
      this.F.protos.set(key, (e = { mesh: { m, g: null, src: m }, mat: o.mat || 'leaf', list: [], o: o.part || {} }));
    }
    if (this.site) {
      this.mesh(e.mat).add(e.mesh.src, xf, (d, i) => {
        d[i + 13] = this.phase;
      });
      return;
    }
    e.mesh.g ||= e.mesh.src.build();
    e.list.push({ xf, p: [this.phase, o.tint ?? this.rng(), o.wet ?? 0, 0] });
    this.used += e.mesh.src.tris;
  }
  anchor(kind, pos, up = UP, r = 0.04, sway = 0.3) {
    if (this.F.anchors.length < 4000)
      this.F.anchors.push({
        wind: [clamp(sway), this.phase, 0, clamp(this.stiff + this.var)],
        kind,
        species: this.S.species,
        pos: pos.slice(),
        up: up.slice(),
        r,
        phase: this.phase,
        sway,
        stiff: this.stiff,
        node: this.site ? this.cur : -1,
        rig: this.site ? `${this.F.prefix}-${this.key}` : null,
      });
  }
  host(pts, r, kind = 'limb') {
    this.F.hosts.push({ pts, r, kind, owner: this.S.species });
  }
  extBlade(name, o) {
    return this.F.blades ? !!this.F.blades(this, name, o) : false;
  }
  check() {
    for (const k in this.bins) {
      const m = this.bins[k].m,
        d = m.d;
      for (let i = this.marks[k][0] * 20, e = m.n * 20; i < e; i++)
        if (!Number.isFinite(d[i])) throw new Error('non-finite channel ' + (i % 20));
      m.xf = null;
      m.flip = false;
    }
  }
  discard() {
    for (const k in this.bins) {
      const m = this.bins[k].m;
      this.undo(m, this.marks[k]);
      m.xf = null;
      m.flip = false;
    }
    this.bins = {};
  }
  finish() {
    if (this.site) this.flush();
    if (this.F.motion) this.F.motion.plant(this);
    if (this.F.post) for (const k in this.bins) this.F.post(this.bins[k].m, this.marks[k][0], k, this);
    for (const k in this.bins) this.used += (this.bins[k].m.ni - this.marks[k][1]) / 3;
  }
}
