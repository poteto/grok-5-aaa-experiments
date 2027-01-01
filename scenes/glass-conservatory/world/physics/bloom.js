import { nursery } from './cast.js';
import { cumLen, along } from './rig.js';
import {
  add,
  sub,
  scale,
  madd,
  dot,
  cross,
  len,
  norm,
  mix3,
  rotateAxis,
  anyPerp,
  makeRng,
  UP,
  TAU,
  GOLD,
  clamp,
  mix,
  ss,
  dist,
  noise,
  capsule,
} from '../gen/plants-flora.js';
import { bez, node, stem, spine, SHAPE, blade, flat, yaw as turn } from '../gen/plants-sites-geo.js';
import { SPECIES } from '../gen/plants-cat.js';
import * as Lay from '../layout.js';

const BUDGET = 58000;
const tris = (ps) => ps.reduce((s, p) => s + p.geometry.index.length / 3, 0);
const V3 = (A, i) => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]];
const hz = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const sorted = (A) => A.sort((a, b) => a - b);
const perp = (v, n) => {
  const q = madd(v, n, -dot(v, n));
  return len(q) < 1e-4 ? anyPerp(n) : norm(q);
};
const grow = async (S) => {
  const K = await nursery({ id: 'bloom' });
  K.grow({ age: 0.75, care: 0.75, stress: 0.1, q: 0.9, ...S });
  return K.done();
};

export async function bloom(built, site = {}, { seed = 1 } = {}) {
  const o = site.opts || {};
  if ((site.act || site.kind || 'perch') !== 'perch' || o.bloom === false) return built;
  const C = context(built, site, o, seed >>> 0),
    out = C && (await own(C));
  return out ? { ...built, rig: { plants: [out[0]] }, parts: out[1], keys: [] } : built;
}

function context(built, site, o, seed) {
  const all = built?.rig?.plants?.flatMap((p) => p.nodes) || [],
    want = o.gripAt || site.center;
  let n = all
    .filter((n) => n.role === 'perch')
    .sort((a, b) => (want ? dist(a.pts.at(-1), want) - dist(b.pts.at(-1), want) : 0))[0];
  if (!n && (built || !want)) return null;
  n ||= { kind: 'bloom', pts: [madd(want, UP, -0.033), want], r: [0.003, 0.002], mass: 0.003 };
  const gi = all.indexOf(n),
    G = along(n.pts, cumLen(n.pts), n.grip ?? 1),
    rs = [];
  for (const p of built?.parts || [])
    for (let v = 0; v < p.skin.length / 2; v += 2) if (p.skin[v * 2] === gi) rs.push(hz(V3(p.geometry.position, v), G));
  const R = rs.length > 8 ? clamp(sorted(rs)[(rs.length * 0.95) | 0], 0.03, 0.08) : 0.052;
  const view = o.view || site.view,
    y = site.yaw || 0,
    eye = view?.eye || site.eye || add(G, [-2.4 * Math.sin(y), 0.17, 2.4 * Math.cos(y)]);
  const look = flat(sub(view?.at || G, eye)),
    right = cross(look, UP);
  const W = clamp(
    o.frameWidth || site.frameWidth || (view?.fov ? 3.55 * dist(eye, G) * Math.tan(view.fov / 2) : 0.86),
    0.6,
    3,
  );
  const g0 = site.at ? site.at[1] : G[1] - (o.height ?? 0.72),
    H = G[1] - g0;
  if (H < 0.25) return null;
  const inside = (x, y, z) => Lay.inside?.(x, y, z) ?? true,
    plant = (x, z, pad) => Lay.plantable?.(x, z, pad) ?? true;
  const house = Lay.groundH && Math.abs(Lay.groundH(G[0], G[2]) - g0) < 0.15 && inside(...G) && plant(G[0], G[2], -0.2);
  const up = norm(n.up || madd(UP, look, -0.25)),
    k = clamp((o.visits?.[0]?.size || 0.144) / 0.144, 0.7, 1.4) * 0.1;
  const rest = madd(G, up, 0.02),
    lo = madd(rest, up, 0.05),
    caps = [],
    ends = [],
    cap = (a, b, r0, r1) => caps.push(capsule(a, b, r0 * k, r1 * k));
  const see = (p) => cap(p, madd(eye, norm(sub(p, eye)), 0.4), 0.8, 2);
  cap(madd(rest, up, 0.045), madd(rest, up, 0.18), 0.95, 1.2);
  see(lo);
  for (const v of o.visits?.length ? o.visits : [{}])
    for (const [key, s, off, u, lift] of [
      ['from', -1, 0.12, 0.4, 0.16],
      ['to', 1, -0.18, 0.22, 0.28],
    ]) {
      const e =
          v[key] ||
          (site[key]
            ? madd(site[key], norm(sub(site[key], G)), 0.25)
            : madd(madd(madd(rest, right, 0.42 * s), look, -off), UP, 0.12)),
        d = dist(e, rest);
      if (d < 0.05) continue;
      ends.push(e);
      const m = mix3(rest, e, u);
      m[1] = Math.max(m[1] + 0.06, rest[1] + lift * Math.min(1.2, d + 0.2) + Math.max(0, e[1] - rest[1]) * 0.6);
      cap(lo, m, 1, 1.9);
      cap(m, e, 2, 1.4);
      cap(lo, e, 1, 1.4);
      see(mix3(m, e, 0.1));
      see(mix3(m, e, 0.45));
    }
  if (W > 1.2 && !o.visits?.[0]?.from && !site.from) {
    const e = madd(madd(rest, right, 0.55 * W), UP, 0.2 * W);
    ends.push(e, e);
    cap(lo, e, 1, 2);
    see(mix3(rest, e, 0.3));
  }
  const free = (x, y, z) => {
    let m = house && !inside(x, y, z) ? -1 : 9;
    for (const c of caps) m = Math.min(m, c(x, y, z));
    return m;
  };
  const freeC = (x, y, z) => {
    const h = Math.hypot(x - G[0], z - G[2]);
    return Math.min(free(x, y, z), h - 0.07, Math.max(G[1] - 0.1 - y, h - 0.5));
  };
  return {
    n,
    G,
    R,
    up,
    look,
    right,
    W,
    H,
    free,
    freeC,
    seed,
    away: flat(ends.reduce((a, e) => add(a, flat(sub(G, e))), scale(right, -0.3))),
    ground: (x, z) => (house ? Lay.groundH(x, z) : g0),
    soil: (x, z) => !house || plant(x, z),
    rng: makeRng((Math.imul(seed + 5, 0x2c1b3c6d) ^ 0x5bd1e995) >>> 0),
    sid: (seed % 9973) * 13 + 1103,
    at: (x, d, y = G[1]) => madd(madd([G[0], y, G[2]], right, x), look, d),
  };
}

function prune(ps, free, nodes, spare) {
  return ps.map((part) => {
    const g = part.geometry,
      P = g.position,
      I = g.index,
      nv = P.length / 3,
      id = (v) => part.skin[v * 2],
      hit = new Uint8Array(nv),
      par = new Int32Array(nv),
      one = new Map();
    const whole = (v) => id(v) >= 0 && nodes[id(v)].kind !== 'stem',
      find = (i) => {
        while (par[i] !== i) i = par[i] = par[par[i]];
        return i;
      };
    let any = 0;
    for (let v = 0; v < nv; v++) {
      par[v] = v;
      if (id(v) !== spare && free(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]) < 0) hit[v] = any = 1;
      if (whole(v)) {
        if (one.has(id(v))) par[v] = one.get(id(v));
        else one.set(id(v), v);
      }
    }
    if (!any) return part;
    for (let t = 0; t < I.length; t += 3) for (const j of [1, 2]) par[find(I[t + j])] = find(I[t]);
    const box = new Map();
    for (let v = 0; v < nv; v++) if (hit[v]) box.set(find(v), [...V3(P, v), ...V3(P, v)]);
    for (let v = 0; v < nv; v++) {
      const b = box.get(find(v));
      if (b)
        for (let c = 0; c < 3; c++) {
          b[c] = Math.min(b[c], P[v * 3 + c]);
          b[c + 3] = Math.max(b[c + 3], P[v * 3 + c]);
        }
    }
    const J = [];
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t],
        b = box.get(find(a));
      if (!b || (!whole(a) && dist(b, b.slice(3)) > 0.25 && !(hit[a] || hit[I[t + 1]] || hit[I[t + 2]])))
        J.push(a, I[t + 1], I[t + 2]);
    }
    return { ...part, geometry: { ...g, index: Uint32Array.from(J) } };
  });
}

const tag = (C, up) => ({
  r: [0.003, 0.002],
  mass: C.n.mass ?? 0.003,
  up,
  role: 'perch',
  exact: true,
  segs: 1,
  fwd: C.n.fwd,
});

const ROW = [
  [-0.2, 0.22, 'lantana', 0.2],
  [0.2, 0.3, 'fern', 0.28],
  [0, 0.45, 'fern', 0.22],
  [-0.36, 0.3, 'fern', 0.28],
  [0.08, 0.1, 'maiden', 0.36],
  [0.4, 0.4, 'lantana', 0.22],
  [-0.28, -0.05, 'maiden', 0.4],
];

async function company(C, left, crown, hero) {
  const parts = [],
    sg = dot(C.away, C.right) > 0 ? -1 : 1,
    Wd = clamp(C.W, 1.2, 2.4),
    n = clamp(Math.round(left / 7000), 1, C.W > 1.3 ? 6 : 4);
  let made = 0;
  const rows = crown ? [[0, 0, 'lantana', Math.min(0.14, C.H * 0.2)], ...ROW.slice(1)] : ROW;
  for (let i = 0; i < rows.length && made < n; i++) {
    let [x, d, sp, drop] = rows[i];
    if (sp === hero) sp = 'fern';
    const first = crown && !i,
      [lo, hi] = SPECIES[sp].h;
    let p;
    for (let j = 0; j < 14 && !p; j++) {
      const q = add(first ? crown : C.at(x * Wd * sg, d), [
        Math.cos(j * 2.4) * j * 0.035,
        0,
        Math.sin(j * 2.4) * j * 0.035,
      ]);
      if (C.soil(q[0], q[2])) p = q;
    }
    const h = p && (C.G[1] - drop - C.rng() * 0.06 - C.ground(p[0], p[2])) * (sp === 'maiden' ? 0.9 : 1);
    if (!p || h < lo * (first ? 0.6 : 0.8)) continue;
    const b = await grow({
      species: sp,
      x: p[0],
      y: C.ground(p[0], p[2]),
      z: p[2],
      h: Math.min(h, hi),
      seed: C.sid + 977 + i * 17,
      cap: Math.min(first ? 13000 : 9000, left * (first ? 0.4 : 0.9 / (n - made))),
      ...(sp === 'fern' ? { taxon: i % 2 ? 'athyrium' : 'davallia' } : {}),
    });
    made++;
    if (tris(b.parts) > left || !b.parts[0]) continue;
    left -= tris(b.parts);
    for (const q of prune(b.parts, C.freeC, b.rig.plants[0].nodes))
      parts.push({ ...q, skin: new Float32Array(q.skin.length).fill(-1) });
  }
  return [...new Set(parts.map((p) => p.mat))].flatMap((m) => join(parts, m));
}

const LIMB = [
    [0.26, 0.16, 0.09],
    [0.25, 0.11, 0.1],
    [0.24, 0.09, 0.12],
    [0.2, 0.08, 0.11],
  ],
  EYE = [
    [0.27, 0.16, 0.035],
    [0.26, 0.11, 0.03],
    [0.23, 0.09, 0.035],
    [0.18, 0.08, 0.045],
  ];
const WORN = [0.15, 0.09, 0.07],
  GREEN = [0.058, 0.08, 0.03],
  WOOD = [0.085, 0.07, 0.05],
  LEAF = [0.047, 0.076, 0.019];
const grade = (A, t) => {
  t = clamp(t) * 2.999;
  return mix3(A[t | 0], A[(t | 0) + 1], t % 1);
};

function head(B, top, up, R, life, fine, r) {
  const m = B.leaf,
    A = anyPerp(up),
    O = madd(top, up, -R * 0.8),
    n = fine ? 28 : 16,
    ph = r() * TAU;
  const tube = (P, rad, c0, c1, seg = fine ? 6 : 3, petal = 1) => {
    const v0 = m.n;
    stem(B, m, P, { r: rad, seg, c0, c1, tr: 0.22 });
    if (petal) for (let v = v0; v < m.n; v++) m.d[v * 20 + 16] = 4;
  };
  const knob = (p, e, w, c0, c1) =>
    tube(
      [0, 0.45, 0.55, 0.75, 0.92, 1].map((t) => mix3(p, e, t)),
      (t) => w * (t < 0.5 ? 0.4 : Math.max(0.1, Math.sin(((t - 0.42) / 0.64) * 3.14))),
      c0,
      c1,
    );
  tube(
    [-0.3, 0, 0.25, 0.5, 0.65].map((t) => madd(O, up, R * t)),
    (t) => R * (0.07 + 0.2 * Math.sin(t * 3)),
    GREEN,
    [0.06, 0.055, 0.03],
    6,
    0,
  );
  for (let i = 0; i < n; i++) {
    const u = Math.sqrt(i / n),
      a = i * GOLD + ph + r.range(-0.25, 0.25),
      rad = rotateAxis(A, up, a),
      hub = madd(O, up, R * (0.4 - 0.3 * u));
    const wob = 1 + 0.1 * Math.sin(2 * a + ph) * u + r.range(-0.06, 0.06),
      spent = u > 0.7 && i % (life > 1.3 ? 2 : 7) === 3;
    if (u > 0.55 && !spent && Math.sin(a + ph) > 0.96) continue;
    const p = i
      ? madd(madd(O, rad, R * 0.9 * Math.sin(u * 1.3) * wob), up, R * (0.78 - (0.55 * u * u + 0.12 * spent) / wob))
      : top;
    const age = u * 0.85 + (life - 1) * 0.7 + r.range(-0.12, 0.12),
      foot = mix3(hub, p, 0.15);
    const limb = scale(spent ? WORN : grade(LIMB, age), r.range(0.86, 1.06)),
      eye = spent ? scale(WORN, 0.7) : grade(EYE, age),
      fs = R * r.range(0.25, 0.3) * mix(0.95, 1.12, u) * (fine ? 1 : 1.2);
    if (i && !spent && ((u < 0.5 && i % 3 === 1) || r() < 0.75 - life)) {
      knob(foot, p, fs * 0.45, [0.1, 0.09, 0.05], EYE[0]);
      continue;
    }
    const d = i ? norm(madd(madd(madd(up, rad, u * 1.6), r.onSphere(), 0.33), UP, spent ? -1.5 : 0)) : up,
      neck = madd(p, d, -fs * 0.25);
    tube(
      [foot, madd(mix3(foot, neck, 0.6), d, -fs * 0.4), neck],
      [fs * 0.1, fs * 0.18],
      [0.05, 0.05, 0.025],
      mix3([0.12, 0.09, 0.055], limb, 0.4),
      fine ? 4 : 3,
    );
    const X = rotateAxis(perp(rad, d), d, r.range(-0.7, 0.7)),
      Y = cross(d, X),
      per = fine ? 8 : 4,
      K = per * 4;
    const open = spent ? 0.65 : i && u < 0.5 && i % 4 === 2 ? 0.75 : 1,
      L = [1.18, 1, 0.9, 1].map((s) => [s * r.range(0.86, 1.14), r.range(-0.2, 0.2) * !!i]);
    const T = fine ? [0, 0.3, 0.5, 0.75, 1] : [0, 0.4, 1],
      b = m.n,
      i0 = m.ni;
    m.ex = [4, 0.4, r() * 0.99, spent ? 0.15 : 0.32];
    for (const t of T)
      for (let k = 0; k < K; k++) {
        const [ls, lift] = L[(k / per) | 0],
          s = ((k % per) / per) * 2 - 1,
          an = ((k - per / 2) / K) * TAU,
          rr = fs * mix(0.18, ls * mix(0.5, 1.05, Math.sqrt(1 - s ** 4)) * (spent ? 0.7 : 1), t) * open;
        const z =
          fs * (0.25 * ss(0, 0.35, t) + (1 - open) * t + (lift + 0.1 * s * s * !!i - 0.2 * ss(0.5, 1, age)) * t * t);
        m.col = scale(
          mix3(scale(eye, 0.55), mix3(eye, limb, ss(0.32, 0.62 - 0.15 * age, t)), ss(0, 0.25, t)),
          mix(0.75, 1.25, ss(0, 0.9, 0.4 * u + 0.6 * t)),
        );
        m.v(...madd(madd(madd(neck, X, rr * Math.cos(an)), Y, rr * Math.sin(an)), d, z), 0, 1, 0, 0.5 + 0.45 * s, t);
      }
    for (let j = 1; j < T.length; j++)
      for (let k = 0; k < K; k++) {
        const c = b + (j - 1) * K + k,
          e = c - k + ((k + 1) % K);
        m.quad(c, c + K, e + K, e);
      }
    m.smooth(b, i0);
  }
}

async function own(C) {
  const { G, R, up, H, rng: r, look } = C,
    K = await nursery({ id: 'bloom' }),
    neck = C.n.pts[0].slice(),
    ok = (p, pad) => C.free(...p) > pad;
  const reach = flat(madd(C.away, look, 0.4)),
    lean = clamp(H * 0.32, 0.12, 0.3),
    spread = clamp(C.W * 0.2, 0.25, 0.42);
  const root = [1, 0.7, 0.4].map((s) => madd(G, reach, lean * s)).find((q) => C.soil(q[0], q[2])) || G.slice();
  root[1] = C.ground(root[0], root[2]) - 0.03;
  const Hc = neck[1] - root[1];
  let spare;
  const cane = (a, b, c, d) => {
    const n = clamp(Math.round(dist(a, d) / 0.06), 3, 9);
    return bez(a, b, c, d, n).map((p, i) => (i && i < n ? madd(p, r.onSphere(), 0.008) : p));
  };
  const build = (B) => {
    const m = B.leaf;
    B.tint = [1, 1, 1];
    const shoot = (parent, P, r0, r1, t0, fine) => {
      const n = P.length - 1,
        sd = r() * 99,
        rings = [];
      const id = node(B, parent, 'stem', P, { r: [r0, r1], segs: fine ? 7 : 1, fixed: !fine }, 10);
      P.forEach((p, i) => {
        if (i < n) {
          const e = 0.01 / dist(p, P[i + 1]);
          for (const t of fine ? [0, e, e * 2.5, 0.5, 1 - e * 2.5, 1 - e] : [0, e, 1 - e])
            rings.push(mix3(p, P[i + 1], t));
        }
      });
      rings.push(P[n]);
      const ring = fine ? 11 : 6,
        kn = () => +(i % (fine ? 6 : 3) == 0);
      let i = -2;
      stem(B, m, rings, {
        seg: ring - 1,
        cap: 1,
        rnd: r(),
        tr: 0.25,
        w1: 0.5,
        col: (t) => mix3(WOOD, GREEN, ss(0, 0.6, t0 + t)),
        r: (t) => mix(r0, r1, t ** 0.7) * (i++, 1 + 0.5 * kn()),
        bump: (t, a) => 1 + 0.12 * Math.cos(4 * a + t * 2),
        vcol: (c, t, x, y, z, k, l) =>
          scale(mix3(c, [0.1, 0.06, 0.04], kn() * 0.6 + (k % 5 == 1) * 0.3), 0.65 + 0.7 * noise(l * 70, k, sd)),
      });
      let a0 = r() * 6;
      for (let i = n - 1; i > 0; i--) {
        a0 += 1.57 + r.range(-0.35, 0.35);
        const g = n - 1 - i,
          p = P[i];
        for (const s of [0, 3.14]) {
          const an = a0 + s + r.range(-0.25, 0.25),
            dn = [Math.cos(an), 0, Math.sin(an)],
            lf = r.range(0.065, 0.09) * mix(0.75, 1.1, ss(0, 3, g)),
            age = r.range(0.2, 0.4) + g * 0.07;
          const e0 = r.range(0.1, 0.55),
            e1 = r.range(-0.7, -0.2),
            pet = madd(madd(p, dn, lf * 0.18), UP, 0.008),
            Q = spine(pet, dn, lf, 6, (q) => mix(e0, e1, q)),
            det = fine && g < 5;
          if (!ok(Q[6], 0.03) || !ok(Q[3], 0.03)) continue;
          if (det) node(B, id, 'leaf', [p, ...Q], { up: UP, w: [0.004, 0.02, 0.025, 0.015, 0.004], segs: 3 }, 5);
          stem(B, m, [p, pet], { r: [0.0018, 0.0013], seg: 3, c0: GREEN });
          blade(B, {
            P: Q,
            W: lf * 0.32,
            up: norm(madd(madd(UP, look, -0.25), r.onSphere(), 0.3)),
            shape: SHAPE.ovate,
            nv: det ? 18 : 6,
            nu: det ? 4 : 2,
            serr: 0.08,
            col: B.c(LEAF, age),
            age,
            dmg: age > 0.6 ? 0.2 : 0,
            rnd: r(),
            tr: 0.45,
            cup: r.range(0.15, 0.4),
            twist: r.range(-0.5, 0.5),
            quilt: 0.07,
            groove: 0.1,
            wave: 0.1,
            edge: -0.1,
            shear: 0,
            w0: 0.4,
          });
          B.bind(id);
        }
      }
      return id;
    };
    const P0 = cane(
        root,
        madd(madd(root, UP, Hc * 0.7), reach, 0.08),
        madd(madd(neck, up, -Hc * 0.3), reach, lean * 0.5),
        neck,
      ),
      lead = shoot(-1, P0, 0.0075, 0.0028, 0, 1);
    spare = B.node(lead, 'bloom', [neck, mix3(neck, G, 0.5), G.slice()], tag(C, up));
    head(B, G, up, R, 1, 1, r);
    const tips = [G];
    for (let i = 0; i < 80 && tips.length < 9; i++) {
      const base = P0[Math.max(1, Math.round((P0.length - 1) * r.range(0.4, 0.65)))],
        dir = turn(reach, r.range(-2.8, 2.8)),
        rr = R * r.range(0.58, 0.74);
      const q = madd(madd(madd(G, reach, lean * 0.6), dir, r.range(0.1, spread)), look, 0.08);
      q[1] = G[1] - 0.14 - 0.4 * hz(q, G) * r();
      if (tips.some((e) => dist(e, q) < 0.14) || !ok(q, 0.07) || !ok(mix3(base, q, 0.6), 0.05) || q[1] < base[1] + 0.06)
        continue;
      const u2 = norm(madd(madd(madd(UP, dir, 0.35), look, -0.25), r.onSphere(), 0.15)),
        end = madd(q, u2, -rr * 0.9),
        l = dist(base, end);
      const s = shoot(
        -1,
        cane(madd(root, dir, 0.01), madd(madd(root, UP, l * 0.3), dir, l * 0.5), madd(end, u2, -l * 0.45), end),
        0.0042,
        0.0022,
        0.35,
        0,
      );
      B.node(s, 'bloom', [end, mix3(end, q, 0.5), q], { r: [0.002, rr], segs: 1 });
      head(B, q, u2, rr, [0.5, 1.05, 1.6, 1.2, 1.5, 0.6, 1.15, 1][tips.length - 1], 0, r);
      tips.push(q);
    }
  };
  K.F.grow(
    { lantana: { ...SPECIES.lantana, kind: 'broad', stiff: 0.4, build } },
    { species: 'lantana', x: root[0], y: root[1], z: root[2], h: Hc, seed: C.sid, q: 1 },
  );
  const b = K.done(),
    pl = { ...b.rig.plants[0], id: 'rig-all-bloom-own' },
    parts = prune(b.parts, C.free, pl.nodes, spare);
  return [
    pl,
    parts.concat(await company(C, BUDGET - tris(parts), madd(madd(mix3(root, G, 0.6), look, 0.08), reach, 0.03))),
  ];
}
function join(ps, mat) {
  const A = ps.filter((p) => p.mat === mat);
  if (!A[0]) return [];
  const cat = (f, stride) => {
    const o = new (f(A[0]).constructor)(A.reduce((s, p) => s + f(p).length, 0));
    let i = 0,
      b = 0;
    for (const p of A) {
      const a = f(p);
      o.set(stride ? a.map((x) => x + b) : a, i);
      i += a.length;
      b += p.skin.length / 2;
    }
    return o;
  };
  return [
    {
      ...A[0],
      skin: cat((p) => p.skin),
      geometry: Object.fromEntries(
        Object.keys(A[0].geometry).map((k) => [k, cat((p) => p.geometry[k], k === 'index')]),
      ),
    },
  ];
}
