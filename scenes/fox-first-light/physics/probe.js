import { G, hashArrays, hashString, segSeg, clamp } from './util.js';
import { indexGround } from './timeline.js';
import { Lumps, Kinematic } from './world.js';

export const PROBE_VERSION = 1;
export const UNITS = {
  length: 'm',
  mass: 'kg',
  time: 's',
  velocity: 'm/s',
  accel: 'm/s2',
  force: 'N',
  momentum: 'kg m/s',
  angMom: 'kg m2/s',
  torque: 'N m',
  area: 'm2',
  pressure: 'Pa',
  slip: 'm/s',
  grip: 'ratio',
  bodyWeight: 'BW = m g',
  up: '+Y',
};

export const LIMITS = {
  penetration: 0.005,
  float: 0.01,
  slip: 0.01,
  force: 10,
  grip: 1.05,
  airborne: 0.15,
  residual: 0.1,
  helper: 0.1,
  missingSupport: 0.3,
  minFlight: 0.1,
  window: 0.05,
};

export const B = { W: 22, mass: 0, com: 1, vel: 4, L: 7, ext: 10, help: 13, acc: 16, tq: 19 };

export const C = {
  W: 16,
  pos: 0,
  nrm: 3,
  f: 6,
  area: 9,
  pressure: 10,
  sink: 11,
  gap: 12,
  slip: 13,
  grip: 14,
  limit: 15,
};
const KW = 4;
const F_INTENDED = 1,
  F_DERIVED = 2,
  F_NOSUP = 8,
  F_PARTIAL = 16;
const COLW = 8;

export function createProbeData({
  source = 'sim',
  t0 = 0,
  hz = 60,
  n = 0,
  duration = 0,
  gravity = G,
  switches = {},
  bodies = [],
  colliders = [],
  trim = 1,
}) {
  const strMap = new Map(),
    cv = [],
    ck = [],
    off = [0];
  const D = {
    version: PROBE_VERSION,
    source,
    t0,
    hz,
    n,
    duration,
    gravity,
    switches: { ...switches },
    trim,
    strings: [],
    bodies: bodies.map((b) => ({ ...b })),
    colliders: colliders.map((c) => ({ ...c })),
    body: new Float32Array(n * bodies.length * B.W),
    col: new Float32Array(n * colliders.length * COLW),
    colOn: new Uint8Array(n * colliders.length).fill(1),
    ground: { flat: 0 },
  };
  const str = (s) => {
    s = s == null ? '' : String(s);
    let i = strMap.get(s);
    if (i === undefined) {
      i = D.strings.length;
      D.strings.push(s);
      strMap.set(s, i);
    }
    return i;
  };
  return {
    D,
    bodyRow: (i, b) => (i * D.bodies.length + b) * B.W,
    colRow: (i, c) => (i * D.colliders.length + c) * COLW,
    contact(c, o = {}) {
      const f = c.force || [0, 0, 0],
        p = c.pos || [0, 0, 0],
        nr = c.normal || [0, 1, 0];
      const flags =
        (c.intended === false ? 0 : F_INTENDED) |
        (o.derived ? F_DERIVED : 0) |
        (o.partial ? F_PARTIAL : 0) |
        (o.noSupport ? F_NOSUP : 0) |
        (((o.body ?? -1) + 1) << 8);
      ck.push(str(c.collider), str(c.other || 'ground'), str(c.material || ''), flags);
      const area = c.area || 0,
        fn = f[0] * nr[0] + f[1] * nr[1] + f[2] * nr[2];
      cv.push(
        p[0],
        p[1],
        p[2],
        nr[0],
        nr[1],
        nr[2],
        f[0],
        f[1],
        f[2],
        area,
        c.pressure ?? (area > 0 ? fn / area : 0),
        c.sink || 0,
        c.gap || 0,
        c.slip || 0,
        c.grip || 0,
        c.limit || 0,
      );
    },
    endFrame() {
      off.push(ck.length / KW);
    },
    finish() {
      while (off.length <= n) off.push(ck.length / KW);
      D.cOff = Int32Array.from(off);
      D.cKey = Int32Array.from(ck);
      D.cVal = Float32Array.from(cv);
      return D;
    },
  };
}

export function sampleTerrain(height, x0, z0, x1, z1, cell = 0.05, maxN = 160) {
  cell = Math.max(cell, (x1 - x0) / (maxN - 1), (z1 - z0) / (maxN - 1));
  const nx = Math.max(2, Math.ceil((x1 - x0) / cell) + 1),
    nz = Math.max(2, Math.ceil((z1 - z0) / cell) + 1),
    h = new Float32Array(nx * nz);
  let flat = true;
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const v = height(x0 + i * cell, z0 + j * cell);
      h[j * nx + i] = v;
      if (v !== h[0] && Math.abs(v - h[0]) > 1e-6) flat = false;
    }
  return flat ? { flat: h[0] } : { x0, z0, cell, nx, nz, h };
}

const lumpBody = (it, k) => ({
  name: it.c.name || 'lump' + k,
  collider: it.c,
  momentum(out) {
    const { s, c, ext } = it;
    out.mass = it.m;
    out.com[0] = s.x;
    out.com[1] = s.y + c.ra;
    out.com[2] = s.z;
    out.vel[0] = s.vx;
    out.vel[1] = s.vy;
    out.vel[2] = s.vz;
    out.external[0] = ext[0] + c.load[0] + s.ftx;
    out.external[1] = ext[1] + c.load[1] + s.fn;
    out.external[2] = ext[2] + c.load[2] + s.ftz;
    return out;
  },
});
const scratch = () => ({
  mass: 0,
  com: [0, 0, 0],
  vel: [0, 0, 0],
  angMom: [0, 0, 0],
  external: [0, 0, 0],
  helper: [0, 0, 0],
});
const add3 = (a, o, v) => {
  if (v) {
    a[o] += v[0];
    a[o + 1] += v[1];
    a[o + 2] += v[2];
  }
};

function muOf(world, name) {
  const m = world.materials?.table?.[name];
  return m && m.mu !== undefined ? m.mu : (world.ground?.base?.mu ?? 0.6);
}

function gripOf(world, c) {
  if (c.grip || c.limit !== undefined) return c.grip || 0;
  const f = c.force,
    n = c.normal || [0, 1, 0];
  if (!f) return 0;
  const fn = f[0] * n[0] + f[1] * n[1] + f[2] * n[2];
  const ft = Math.hypot(f[0] - fn * n[0], f[1] - fn * n[1], f[2] - fn * n[2]);
  if (ft < 1e-6) return 0;
  const m = world.materials?.table?.[c.material],
    lim = muOf(world, c.material) * Math.max(0, fn) + (m?.cohesion || 0) * (c.area || 0);
  return lim > 1e-9 ? Math.min(ft / lim, 100) : 0;
}

export function recordProbe(world, opts = {}) {
  let ploughed = new Set(),
    T = null,
    bodies = [],
    cols = [],
    owner = new Map(),
    acc = null,
    scr = [],
    steps = 0,
    cmap = new Map(),
    cur = -1,
    hooked = false,
    done = false;
  let bbox = [Infinity, Infinity, -Infinity, -Infinity];
  const sub = opts.substeps !== false,
    gs = {};
  const collect = (w) => {
    for (let b = 0; b < bodies.length; b++) {
      const r = bodies[b].momentum(scr[b]) || scr[b],
        o = b * 9;
      add3(acc, o, r.external);
      add3(acc, o + 3, r.helper);
      add3(acc, o + 6, r.torque);
    }
    steps++;
    for (const c of w.contacts()) {
      if (!c) continue;
      const key = c.collider + '\n' + (c.other || 'ground'),
        f = c.force || [0, 0, 0];
      const g = c.grip || c.limit !== undefined || !ploughed.has(c.collider) ? gripOf(w, c) : 0;
      let e = cmap.get(key);
      if (!e) {
        e = {
          c: { ...c, force: [0, 0, 0] },
          n: 0,
          last: 0,
          gap: c.gap || 0,
          slip: 0,
          grip: 0,
          pos: [0, 0, 0],
          nrm: [0, 1, 0],
        };
        cmap.set(key, e);
      } else if (e.last === steps) {
        add3(e.c.force, 0, f);
        if ((c.gap || 0) < e.gap) e.gap = c.gap;
        e.grip = Math.max(e.grip, g);
        continue;
      }
      e.n++;
      e.last = steps;
      add3(e.c.force, 0, f);
      e.slip += c.slip || 0;
      e.grip = Math.max(e.grip, g);
      if ((c.gap || 0) < e.gap) e.gap = c.gap;
      const p = c.pos || [0, 0, 0],
        nr = c.normal || [0, 1, 0];
      for (let k = 0; k < 3; k++) {
        e.pos[k] = p[k];
        e.nrm[k] = nr[k];
      }
      e.c.area = c.area;
      e.c.sink = c.sink;
      e.c.limit = c.limit;
      e.c.material = c.material;
      e.c.intended = c.intended;
      e.c.body = c.body;
      e.pressure = c.pressure;
    }
  };
  const prev = Object.prototype.hasOwnProperty.call(world, 'step') ? world.step : null,
    inner = world.step;
  const hook = function () {
    const r = inner.call(world);
    if (T && !done) collect(world);
    return r;
  };
  const unhook = () => {
    if (hooked && world.step === hook) {
      if (prev) world.step = prev;
      else delete world.step;
    }
    hooked = false;
    done = true;
  };
  const init = (w, clip) => {
    bodies =
      opts.bodies ||
      (w.bodies && w.bodies.length
        ? w.bodies
        : w.systems
            .filter((s) => s instanceof Lumps || (s.name === 'lumps' && s.items))
            .flatMap((s) => s.items.map(lumpBody)));
    scr = bodies.map(scratch);
    acc = new Float64Array(bodies.length * 9);
    const names = new Map(bodies.map((b, i) => [b.name || 'body' + i, i]));
    bodies.forEach((b, i) => {
      if (b.collider) owner.set(b.collider.name ?? b.collider, i);
      for (const c of b.colliders || []) owner.set(c.name ?? c, i);
    });
    for (const c of w.colliders) {
      if (owner.has(c.name)) continue;
      let i = bodies.indexOf(c.owner);
      if (i < 0 && c.owner?.name !== undefined && names.has(c.owner.name)) i = names.get(c.owner.name);
      if (i < 0 && c.body !== undefined && names.has(c.body)) i = names.get(c.body);
      if (i < 0 && bodies.length === 1 && !c.static && !bodies[0].colliders && !bodies[0].collider) i = 0;
      if (i >= 0) owner.set(c.name, i);
    }
    ploughed = new Set(w.colliders.filter((c) => c.owner instanceof Kinematic).map((c) => c.name));
    cols = opts.colliders === false ? [] : w.colliders.slice();
    const meta = bodies.map((b, i) => {
      const r = b.momentum(scr[i]) || scr[i];
      return { name: b.name || 'body' + i, torque: !!r.torque };
    });
    T = createProbeData({
      source: 'sim',
      t0: clip.t0,
      hz: clip.hz,
      n: clip.n,
      duration: clip.duration,
      gravity: w.gravity ?? G,
      switches: w.switches || {},
      bodies: meta,
      colliders: cols.map((c) => ({
        name: c.name,
        kind: c.kind,
        coat: c.coat || 0,
        static: !!c.static,
        body: owner.get(c.name) ?? -1,
      })),
    });
    T.names = names;
    T.v = new Float64Array(bodies.length * 3);
    clip.extra ||= {};
    clip.extra.probe = T.D;
    if (sub) {
      w.step = hook;
      hooked = true;
    }
  };
  const observe = (w, clip, i) => {
    if (!T || (i === 0 && cur >= 0)) {
      if (T) {
        unhook();
        done = false;
      }
      cur = -1;
      bbox = [Infinity, Infinity, -Infinity, -Infinity];
      steps = 0;
      cmap.clear();
      init(w, clip);
    }
    const D = T.D,
      live = steps > 0;
    if (!live) collect(w);
    while (cur < i - 1) {
      T.endFrame();
      cur++;
    }
    cur = i;
    const inv = 1 / steps;
    for (let b = 0; b < bodies.length; b++) {
      const r = bodies[b].momentum(scr[b]) || scr[b],
        o = T.bodyRow(i, b),
        d = D.body,
        q = b * 9;
      d[o] = r.mass || 0;
      for (let k = 0; k < 3; k++) {
        const v = r.vel ? r.vel[k] : 0;
        d[o + 1 + k] = r.com ? r.com[k] : 0;
        d[o + 4 + k] = v;
        d[o + 7 + k] = r.angMom ? r.angMom[k] : 0;
        d[o + 10 + k] = acc[q + k] * inv;
        d[o + 13 + k] = acc[q + 3 + k] * inv;
        d[o + 19 + k] = acc[q + 6 + k] * inv;
        d[o + 16 + k] = i > 0 ? (v - T.v[b * 3 + k]) * clip.hz : 0;
        T.v[b * 3 + k] = v;
        if (i === 1) {
          const p = T.bodyRow(0, b);
          for (const x of [10, 13, 16, 19]) d[p + x + k] = d[o + x + k];
        }
      }
    }
    const touching = new Set(),
      touched = new Set();
    for (const e of cmap.values()) {
      const c = e.c,
        partial = e.last !== steps;
      for (let k = 0; k < 3; k++) c.force[k] *= inv;
      c.pos = e.pos;
      c.normal = e.nrm;
      c.slip = e.slip * inv;
      c.grip = e.grip;
      c.gap = e.gap;
      c.pressure = e.n === steps && steps === 1 ? e.pressure : undefined;
      let b = c.body !== undefined ? (T.names.get(c.body) ?? -1) : (owner.get(c.collider) ?? -1);
      if (b < 0 && bodies.length === 1 && !w.collider?.(c.collider) && !bodies[0].colliders && !bodies[0].collider)
        b = 0;
      if ((c.other || 'ground') === 'ground') touching.add(c.collider);
      else touched.add(c.collider + '\n' + c.other);
      const floating = (c.gap || 0) > LIMITS.float && Math.hypot(c.force[0], c.force[1], c.force[2]) === 0;
      T.contact(c, { body: b, partial, noSupport: floating });
    }
    w.colliders.forEach((c) => {
      const lo = c.a[1] - c.ra < c.b[1] - c.rb,
        p = lo ? c.a : c.b,
        r = lo ? c.ra : c.rb,
        v = lo ? c.va : c.vb;
      bbox[0] = Math.min(bbox[0], c.a[0], c.b[0]);
      bbox[1] = Math.min(bbox[1], c.a[2], c.b[2]);
      bbox[2] = Math.max(bbox[2], c.a[0], c.b[0]);
      bbox[3] = Math.max(bbox[3], c.a[2], c.b[2]);
      if (c.static || !c.enabled || touching.has(c.name) || !w.ground) return;
      const want = opts.intended ? !!opts.intended(c, w.t) : false;
      if (!want && opts.derived === false) return;
      const S = w.ground.sample(p[0], p[2], gs),
        clear = p[1] - r - S.top;
      const rigid = w.switches?.['ground.yield'] === false || !(S.mat.strength < 1e6);
      const legal = rigid ? 0 : Math.max(0, 0.93 * S.mat.layer - S.zp + S.loose),
        pen = Math.max(0, -clear - legal);
      if (!want && pen <= 1e-4) return;
      T.contact(
        {
          collider: c.name,
          other: 'ground',
          material: S.mat.name,
          pos: [p[0], p[1] - r, p[2]],
          normal: [0, 1, 0],
          force: [0, 0, 0],
          area: Math.PI * r * r,
          sink: Math.max(0, Math.min(S.zp, S.h0 - (p[1] - r))),
          gap: clear > 0 ? clear : -pen,
          slip: want ? Math.hypot(v[0], v[2]) : 0,
          intended: want,
        },
        { body: owner.get(c.name) ?? -1, derived: true, noSupport: clear > LIMITS.float },
      );
    });
    if (opts.pairs) {
      const st = [0, 0],
        L = w.colliders;
      for (let x = 0; x < L.length; x++)
        for (let y = x + 1; y < L.length; y++) {
          const A = L[x],
            Bc = L[y];
          if (!A.enabled || !Bc.enabled || (A.static && Bc.static)) continue;
          if (
            typeof opts.pairs === 'function'
              ? !opts.pairs(A, Bc)
              : A.owner === Bc.owner && A.owner && !(A.owner instanceof Lumps)
          )
            continue;
          if (touched.has(A.name + '\n' + Bc.name) || touched.has(Bc.name + '\n' + A.name)) continue;
          segSeg(...A.a, ...A.b, ...Bc.a, ...Bc.b, st);
          const pa = [0, 1, 2].map((k) => A.a[k] + (A.b[k] - A.a[k]) * st[0]),
            pb = [0, 1, 2].map((k) => Bc.a[k] + (Bc.b[k] - Bc.a[k]) * st[1]);
          const ra = A.ra + (A.rb - A.ra) * st[0],
            rb = Bc.ra + (Bc.rb - Bc.ra) * st[1],
            d = pa.map((v, k) => v - pb[k]),
            l = Math.hypot(...d),
            pen = ra + rb - l;
          if (pen <= 1e-4) continue;
          const n = l > 1e-9 ? d.map((v) => v / l) : [0, 1, 0];
          T.contact(
            {
              collider: A.name,
              other: Bc.name,
              material: Bc.material,
              pos: pb.map((v, k) => v + n[k] * (rb - pen / 2)),
              normal: n,
              gap: -pen,
              intended: false,
            },
            { body: owner.get(A.name) ?? -1, derived: true, noSupport: true },
          );
        }
    }
    for (let c = 0; c < cols.length; c++) {
      const C0 = cols[c],
        o = T.colRow(i, c),
        d = D.col;
      for (let k = 0; k < 3; k++) {
        d[o + k] = C0.a[k];
        d[o + 3 + k] = C0.b[k];
      }
      d[o + 6] = C0.ra;
      d[o + 7] = C0.rb;
      D.colOn[i * cols.length + c] = C0.enabled ? 1 : 0;
    }
    T.endFrame();
    acc.fill(0);
    steps = 0;
    cmap.clear();
    if (i === clip.n - 1) {
      finish(w);
    }
  };
  const finish = (w = world) => {
    if (!T) return null;
    unhook();
    const D = T.finish(),
      g = w.ground;
    if (g && g.o && g.o.height) {
      let [x0, z0, x1, z1] = opts.groundBounds || g.o.bounds || [bbox[0] - 1, bbox[1] - 1, bbox[2] + 1, bbox[3] + 1];
      if (!isFinite(x0)) [x0, z0, x1, z1] = [-5, -5, 5, 5];
      D.ground = sampleTerrain(g.height, x0, z0, x1, z1, opts.groundCell || 0.05);
    }
    return D;
  };
  observe.finish = finish;
  return observe;
}

const v3 = (d, o) => [d[o], d[o + 1], d[o + 2]];
const len3 = (d, o) => Math.hypot(d[o], d[o + 1], d[o + 2]);
const r6 = (x) => (typeof x === 'number' && isFinite(x) ? +x.toPrecision(6) : x);

function fitAccel(get, i0, i1, dt) {
  const n = i1 - i0 + 1,
    m = (n - 1) / 2;
  let s2 = 0,
    s4 = 0,
    sy = 0,
    sy2 = 0;
  for (let i = 0; i < n; i++) {
    const u = (i - m) * dt,
      y = get(i0 + i);
    s2 += u * u;
    s4 += u ** 4;
    sy += y;
    sy2 += u * u * y;
  }
  const den = n * s4 - s2 * s2;
  return den > 0 ? (2 * (n * sy2 - s2 * sy)) / den : 0;
}

export function makeProbe(clip, opts = {}) {
  const D = clip?.extra?.probe || (Array.isArray(clip?.probe) ? null : clip?.probe) || clip;
  if (!D || !D.cOff) throw new Error('makeProbe: no probe data. Pass { observe: recordProbe(world) } to bake().');
  const { n, hz, t0: T0, gravity: g } = D,
    dt = 1 / hz,
    nb = D.bodies.length,
    nc = D.colliders.length,
    BD = D.body,
    CV = D.cVal,
    CK = D.cKey,
    off = D.cOff;
  const lim = { ...LIMITS, ...(D.limits || {}), ...(opts.limits || {}) };
  const T1 = T0 + D.duration,
    time = (i) => T0 + i * dt;
  const row = (i, b) => (i * nb + b) * B.W;
  const H = clip?.ground?.keys ? clip.ground : null;
  const events = clip?.events || D.events || [];
  const S = D.strings;
  const bodyOf = (q) => (CK[q * KW + 3] >> 8) - 1;
  const supports = (q) => !(CK[q * KW + 3] & F_NOSUP);
  const terrain = (x, z) => {
    if (opts.height) return opts.height(x, z);
    const G0 = D.ground || { flat: 0 };
    if (!G0.h) return G0.flat || 0;
    const u = clamp((x - G0.x0) / G0.cell, 0, G0.nx - 1.000001),
      v = clamp((z - G0.z0) / G0.cell, 0, G0.nz - 1.000001),
      i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      c = v - j,
      k = j * G0.nx + i,
      h = G0.h;
    return (h[k] * (1 - a) + h[k + 1] * a) * (1 - c) + (h[k + G0.nx] * (1 - a) + h[k + G0.nx + 1] * a) * c;
  };
  const groundAt = (x, z, t = T1) => {
    const h0 = terrain(x, z);
    let sink = 0,
      loose = 0;
    if (opts.surface) {
      const h = opts.surface(x, z, t);
      return { height: h, h0, sink: Math.max(0, h0 - h), loose: Math.max(0, h - h0) };
    }
    if (H) {
      indexGround(H);
      const i = Math.floor((x - H.x0) / H.cell),
        j = Math.floor((z - H.z0) / H.cell);
      if (i >= 0 && j >= 0 && i < H.nx && j < H.nz) {
        const k = j * H.nx + i;
        for (let q = H.start[k]; q < H.start[k + 1] && H.kt[q] <= t + 1e-5; q++) {
          sink = H.kz[q];
          loose = H.kl[q];
        }
      }
    }
    return { height: h0 - sink + loose, h0, sink, loose };
  };
  const at = (t) => {
    const f = clamp((t - T0) * hz, 0, Math.max(0, n - 1)),
      r = Math.round(f),
      ff = Math.abs(f - r) < 1e-6 ? r : f;
    const i = Math.min(Math.floor(ff), Math.max(0, n - 2)),
      u = n > 1 ? ff - i : 0;
    return { i, j: Math.min(i + 1, n - 1), u, k: D.source === 'audit' ? Math.round(ff) : Math.ceil(ff) };
  };
  const mix = (d, o, p, u) => [0, 1, 2].map((k) => d[o + k] + (d[p + k] - d[o + k]) * u);
  const resid = (o) => {
    const m = BD[o];
    return [0, 1, 2].map((k) => m * BD[o + 16 + k] - (BD[o + 10 + k] + BD[o + 13 + k] + (k === 1 ? -m * g : 0)));
  };
  const support = new Uint8Array(n * Math.max(1, nb));
  if (nb)
    for (let i = 0; i < n; i++)
      for (let q = off[i]; q < off[i + 1]; q++) {
        const b = bodyOf(q);
        if (b >= 0 && supports(q)) support[i * nb + b]++;
      }
  const mapped = new Uint8Array(nb);
  for (let x = 0; x < n * nb; x++) if (support[x]) mapped[x % nb] = 1;
  if (D.source === 'sim')
    for (let b = 0; b < nb; b++)
      if (!mapped[b])
        for (let i = 0; i < n; i++) {
          const o = row(i, b);
          if (len3(BD, o + 10) > 0.05 * BD[o] * g) support[i * nb + b] = 1;
        }
  const body = (F, b) => {
    const a = row(F.i, b),
      c = row(F.j, b),
      o = row(F.k, b),
      m = BD[o],
      vel = mix(BD, a + 4, c + 4, F.u),
      meta = D.bodies[b];
    const out = {
      name: meta.name,
      mass: m,
      com: mix(BD, a + 1, c + 1, F.u),
      vel,
      momentum: vel.map((v) => v * m),
      angMom: mix(BD, a + 7, c + 7, F.u),
      externalForce: v3(BD, o + 10),
      helperForce: v3(BD, o + 13),
      accel: v3(BD, o + 16),
      residual: resid(o),
      requiredForce: [m * BD[o + 16], m * (BD[o + 17] + g), m * BD[o + 18]],
      supports: support[F.k * nb + b],
    };
    if (meta.torque) out.torque = v3(BD, o + 19);
    return out;
  };
  const contactAt = (q) => {
    const o = q * C.W,
      fl = CK[q * KW + 3],
      b = (fl >> 8) - 1;
    const c = {
      collider: S[CK[q * KW]],
      other: S[CK[q * KW + 1]],
      material: S[CK[q * KW + 2]],
      pos: v3(CV, o),
      normal: v3(CV, o + 3),
      force: v3(CV, o + 6),
      area: CV[o + 9],
      pressure: CV[o + 10],
      sink: CV[o + 11],
      gap: CV[o + 12],
      slip: CV[o + 13],
      grip: CV[o + 14],
      limit: CV[o + 15],
      intended: !!(fl & F_INTENDED),
    };
    if (b >= 0) c.body = D.bodies[b].name;
    if (fl & F_DERIVED) c.derived = true;
    if (fl & F_PARTIAL) c.partial = true;
    return c;
  };
  const same = (q, r) => CK[q * KW] === CK[r * KW] && CK[q * KW + 1] === CK[r * KW + 1];
  const contactsF = (F) => {
    const out = [];
    for (let q = off[F.k]; q < off[F.k + 1]; q++) {
      const c = contactAt(q),
        other = F.k === F.i ? F.j : F.i;
      if (F.u > 0 && F.u < 1)
        for (let r = off[other]; r < off[other + 1]; r++)
          if (same(q, r)) {
            const [a, bb] = F.k === F.i ? [q, r] : [r, q];
            c.pos = mix(CV, a * C.W, bb * C.W, F.u);
            break;
          }
      out.push(c);
    }
    return out;
  };
  const collidersF = (F) => {
    const out = [];
    for (let c = 0; c < nc; c++) {
      if (!D.colOn[F.k * nc + c]) continue;
      const a = (F.i * nc + c) * COLW,
        b = (F.j * nc + c) * COLW,
        d = D.col,
        m = D.colliders[c];
      out.push({
        name: m.name,
        kind: m.kind,
        a: mix(d, a, b, F.u),
        b: mix(d, a + 3, b + 3, F.u),
        ra: d[a + 6] + (d[b + 6] - d[a + 6]) * F.u,
        rb: d[a + 7] + (d[b + 7] - d[a + 7]) * F.u,
        coat: m.coat,
        static: m.static,
      });
    }
    return out;
  };
  const idx = (a = T0, z = T1) => [
    clamp(Math.ceil((a - T0) * hz - 1e-6), n > 1 ? 1 : 0, n),
    clamp(Math.floor((z - T0) * hz + 1e-6), -1, n - 1),
  ];
  const segStances = (i0, i1) => {
    const open = new Map(),
      list = [];
    for (let i = i0; i <= i1; i++)
      for (let q = off[i]; q < off[i + 1]; q++) {
        const fl = CK[q * KW + 3];
        if (!(fl & F_INTENDED)) continue;
        const key = CK[q * KW] * 65536 + CK[q * KW + 1],
          o = q * C.W;
        let s = open.get(key);
        if (!s || s.i1 < i - 1) {
          s = {
            collider: S[CK[q * KW]],
            other: S[CK[q * KW + 1]],
            i0: i,
            i1: i,
            slip: 0,
            peak: 0,
            from: v3(CV, o),
            to: v3(CV, o),
          };
          open.set(key, s);
          list.push(s);
        }
        s.i1 = i;
        s.slip += CV[o + C.slip] * dt;
        s.peak = Math.max(s.peak, len3(CV, o + 6));
        s.to = v3(CV, o);
        s.b = bodyOf(q);
      }
    return list;
  };
  function summary(a = T0, z = T1) {
    a = Math.max(a ?? T0, T0);
    z = Math.min(z ?? T1, T1);
    const [i0, i1] = idx(a, z),
      V = [],
      open = new Map();
    const flag = (kind, who, i, value, limit, extra) => {
      if (!(value > limit)) return;
      const key = kind + '\n' + who;
      let v = open.get(key);
      if (!v || v.i1 < i - 1) {
        v = { kind, i0: i, i1: i, collider: who, value, limit, ...extra };
        open.set(key, v);
        V.push(v);
      }
      v.i1 = i;
      if (value > v.value) v.value = value;
    };
    let penMax = 0,
      penSum = 0,
      nC = 0,
      flT = 0,
      flMax = 0,
      flSum = 0,
      flN = 0,
      gripMax = 0,
      cPeak = 0,
      pressMax = 0;
    const W0 = nb ? BD[row(0, 0)] * g : (D.mass || 0) * g;
    for (let i = i0; i <= i1; i++) {
      let anyFloat = false;
      for (let q = off[i]; q < off[i + 1]; q++) {
        const o = q * C.W,
          fl = CK[q * KW + 3],
          gap = CV[o + C.gap],
          pen = Math.max(0, -gap),
          who = S[CK[q * KW]],
          b = bodyOf(q);
        const Wt = b >= 0 ? BD[row(i, b)] * g : W0;
        nC++;
        penSum += pen;
        penMax = Math.max(penMax, pen);
        flag('penetration', who, i, pen, lim.penetration);
        if (fl & F_INTENDED && gap > 0) {
          flMax = Math.max(flMax, gap);
          if (gap > lim.float) {
            anyFloat = true;
            flSum += gap;
            flN++;
            flag('float', who, i, gap, lim.float);
          }
        }
        const gr = CV[o + C.grip];
        gripMax = Math.max(gripMax, gr);
        if (D.source === 'audit' && b >= 0) flag('grip', D.bodies[b].name, i, gr, lim.grip, { body: D.bodies[b].name });
        else flag('grip', who, i, gr, lim.grip);
        if (Wt > 0) cPeak = Math.max(cPeak, len3(CV, o + 6) / Wt);
        pressMax = Math.max(pressMax, CV[o + C.pressure]);
      }
      if (anyFloat) flT += dt;
    }
    const stances = segStances(i0, i1);
    for (const s of stances)
      if (s.slip > lim.slip)
        V.push({ kind: 'slip', i0: s.i0, i1: s.i1, collider: s.collider, value: s.slip, limit: lim.slip });
    let fPeak = 0,
      fSum = 0,
      rSum = 0,
      rSq = 0,
      rMax = 0,
      rN = 0,
      hI = 0,
      aI = 0,
      airT = 0,
      airErr = 0;
    const flights = [],
      perBody = [];
    for (let b = 0; b < nb; b++) {
      const who = D.bodies[b].name,
        ex = { body: who };
      let bf = 0,
        bp = 0,
        br = 0,
        brm = 0,
        cnt = 0,
        bh = 0,
        ba = 0,
        hi0 = -1,
        hi1 = -1;
      const Wn = Math.max(1, Math.round(lim.window * hz)),
        hist = [];
      let hsum = 0;
      const demand = new Float64Array(Math.max(0, i1 - i0 + 1)),
        unsup = new Float64Array(demand.length);
      for (let i = i0; i <= i1; i++) {
        const o = row(i, b),
          m = BD[o],
          Wt = m * g;
        const rs = resid(o);
        if (!isFinite(rs[0] + rs[1] + rs[2] + Wt)) {
          flag('nonfinite', who, i, 1, 0, ex);
          continue;
        }
        if (!(Wt > 0)) continue;
        const r = Math.hypot(...rs) / Wt;
        const F = Math.hypot(m * BD[o + 16], m * (BD[o + 17] + g), m * BD[o + 18]) / Wt;
        demand[i - i0] = F;
        unsup[i - i0] = Math.hypot(rs[0] + BD[o + 13], rs[1] + BD[o + 14], rs[2] + BD[o + 15]) / Wt;
        const h = len3(BD, o + 13),
          e = len3(BD, o + 10);
        bh += h;
        ba += h + e;
        if (h / Wt > 0.01) {
          if (hi0 < 0) hi0 = i;
          hi1 = i;
        }
        bf += F;
        bp = Math.max(bp, F);
        br += r;
        rSq += r * r;
        brm = Math.max(brm, r);
        cnt++;
        flag('force', who, i, F, lim.force, ex);
        hist.push(r * r);
        hsum += r * r;
        if (hist.length > Wn) hsum -= hist.shift();
        if (hist.length === Wn || i === i1) {
          const rms = Math.sqrt(Math.max(0, hsum) / hist.length);
          if (rms > lim.residual) {
            flag('residual', who, i, rms, lim.residual, ex);
            const v = open.get('residual\n' + who);
            v.i0 = Math.max(i0, Math.min(v.i0, i - hist.length + 1));
          }
        }
      }
      if (cnt) {
        fPeak = Math.max(fPeak, bp);
        fSum += bf;
        rSum += br;
        rMax = Math.max(rMax, brm);
        rN += cnt;
        hI += bh;
        aI += ba;
      }
      if (ba > 0 && bh / ba > lim.helper)
        V.push({
          kind: 'helper',
          i0: hi0 < 0 ? i0 : hi0,
          i1: hi1 < 0 ? i0 : hi1,
          collider: who,
          value: bh / ba,
          limit: lim.helper,
          ...ex,
        });
      perBody.push({
        name: who,
        mass: r6(BD[row(Math.min(i0, n - 1), b)]),
        forcePeak: r6(bp),
        forceMean: r6(cnt ? bf / cnt : 0),
        residualMean: r6(cnt ? br / cnt : 0),
        residualMax: r6(brm),
        helperShare: r6(ba > 0 ? bh / ba : 0),
      });
      for (let i = i0; i <= i1;) {
        if (support[i * nb + b] || !(BD[row(i, b)] > 0)) {
          i++;
          continue;
        }
        let j = i;
        while (j < i1 && !support[(j + 1) * nb + b]) j++;
        const dur = (j - i + 1) * dt;
        if (dur >= lim.minFlight - 1e-9) {
          const tr = D.trim ?? 1;
          let s0 = i + tr,
            s1 = j - tr;
          if (s1 - s0 < 2) {
            s0 = i;
            s1 = j;
          }
          if (s1 - s0 >= 2) {
            const A = [0, 1, 2].map((k) =>
              D.source === 'audit'
                ? fitAccel((r) => BD[row(r, b) + 1 + k], s0, s1, dt)
                : (BD[row(s1, b) + 4 + k] - BD[row(s0, b) + 4 + k]) / ((s1 - s0) * dt),
            );
            const err = Math.hypot(A[0], A[1] + g, A[2]) / g;
            let mean = 0,
              un = 0;
            for (let r = s0; r <= s1; r++) {
              mean += demand[r - i0];
              un += unsup[r - i0];
            }
            mean /= s1 - s0 + 1;
            un /= s1 - s0 + 1;
            const fd = (s1 - s0 + 1) * dt;
            airT += fd;
            airErr += err * fd;
            flights.push({
              body: who,
              t0: time(i),
              t1: time(j),
              duration: r6(dur),
              gFit: r6(-A[1]),
              accelError: r6(err),
              meanFrameError: r6(mean),
            });
            if (err > lim.airborne)
              V.push({ kind: 'airborne', i0: i, i1: j, collider: who, value: err, limit: lim.airborne, ...ex });
            if (un > lim.missingSupport)
              V.push({
                kind: 'missingSupport',
                i0: i,
                i1: j,
                collider: who,
                value: un,
                limit: lim.missingSupport,
                ...ex,
              });
          }
        }
        i = j + 1;
      }
    }
    V.sort((p, q) => p.i0 - q.i0 || (p.kind < q.kind ? -1 : p.kind > q.kind ? 1 : 0));
    const violations = V.map(({ i0: s, i1: e, value, ...r }) => ({
      kind: r.kind,
      t0: time(s),
      t1: time(e),
      collider: r.collider,
      value: r6(value),
      limit: r.limit,
      ...(r.body ? { body: r.body } : {}),
    }));
    const of = (k) => violations.filter((v) => v.kind === k);
    const miss = V.filter((v) => v.kind === 'missingSupport');
    const span = Math.max(0, i1 - i0 + 1) * dt;
    return {
      version: PROBE_VERSION,
      source: D.source,
      t0: a,
      t1: z,
      ok: violations.length === 0,
      metrics: {
        penetrationMax: r6(penMax),
        penetrationMean: r6(nC ? penSum / nC : 0),
        floatTime: r6(flT),
        floatGapMax: r6(flMax),
        floatGapMean: r6(flN ? flSum / flN : 0),
        slipMax: r6(Math.max(0, ...stances.map((s) => s.slip))),
        slipTotal: r6(stances.reduce((s, x) => s + x.slip, 0)),
        stanceCount: stances.length,
        forcePeak: r6(fPeak),
        forceMean: r6(rN ? fSum / rN : 0),
        contactForcePeak: r6(cPeak),
        pressureMax: r6(pressMax),
        gripMax: r6(gripMax),
        gripViolations: of('grip').length,
        airborneTime: r6(airT),
        airborneError: r6(airT > 0 ? airErr / airT : 0),
        airborneErrorMax: r6(Math.max(0, ...flights.map((f) => f.accelError))),
        residualMean: r6(rN ? rSum / rN : 0),
        residualRms: r6(rN ? Math.sqrt(rSq / rN) : 0),
        residualMax: r6(rMax),
        helperShare: r6(aI > 0 ? hI / aI : 0),
        missingSupports: miss.length,
        missingSupportTime: r6(miss.reduce((s, v) => s + (v.i1 - v.i0 + 1) * dt, 0)),
        violationCount: violations.length,
        duration: r6(span),
      },
      limits: { ...lim },
      violations,
      bodies: perBody,
      stances: stances.map((s) => ({
        collider: s.collider,
        t0: time(s.i0),
        t1: time(s.i1),
        slip: r6(s.slip),
        peakForce: r6(s.peak),
      })),
      flights,
    };
  }
  let hashed = null;
  const hash = () => {
    if (hashed !== null) return hashed;
    const a = hashArrays([D.body, D.col, D.cOff, D.cKey, D.cVal, D.ground?.h]);
    hashed = (a ^ hashString(JSON.stringify([D.source, T0, hz, n, D.strings, D.bodies.map((b) => b.name)]))) >>> 0;
    return hashed;
  };
  const withCol = opts.colliders !== false && nc > 0;
  return {
    version: PROBE_VERSION,
    source: D.source,
    units: 'SI',
    unitNames: { ...UNITS },
    t0: T0,
    duration: D.duration,
    hz,
    gravity: g,
    switches: { ...D.switches },
    limits: { ...lim },
    bodies: D.bodies.map((b) => b.name),
    ...(D.info ? { info: { ...D.info } } : {}),
    sample(t, o = {}) {
      const F = at(t),
        s = { t, bodies: D.bodies.map((_, b) => body(F, b)), contacts: contactsF(F) };
      if (o.colliders ?? withCol) s.colliders = collidersF(F);
      return s;
    },
    contacts: (t) => contactsF(at(t)),
    ground: (x, z, t = T1) => groundAt(x, z, t).height,
    groundAt,
    events: (a = T0, z = Infinity, type) =>
      events
        .filter((e) => e.t >= a && (e.t < z || (z >= T1 && e.t === z)) && (!type || e.type === type))
        .map((e) => ({ ...e })),
    slipAt(t) {
      const k = at(t).k;
      return segStances(n > 1 ? 1 : 0, k)
        .filter((s) => s.i1 === k)
        .map((s) => ({ collider: s.collider, t0: time(s.i0), slip: s.slip, from: s.from, to: s.to }));
    },
    summary,
    hash,
  };
}
