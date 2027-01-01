import { clamp, mix, sstep, add, sub, mul, madd, dot, cross, len, norm, rng, fbm } from '../engine/math.js';
import { f } from '../engine/util.js';

export const LIFE = { trees: 1, near: 1, far: 1, birds: 1, bend: 1, span: 1.35, tone: 0.9 };
export const lifeObjects = [{ id: 41, name: 'ravens', kind: 'animated' }];
const HZ = 15,
  CAP = 160,
  ST = 16,
  ASPECT = 16 / 9;

const BIRD = /* wgsl */ `
struct lf_B { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
@in ro lf_bv: array<vec4f>;
@in ro lf_bi: array<lf_B>;
struct lf_BO {
  @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) cur: vec4f,
  @location(3) old: vec4f, @location(4) @interpolate(flat) k: vec2f, @location(5) u: f32 };

fn lf_wing(p: vec3f, ph: f32, amp: f32) -> vec3f {
  let sx = sign(p.x); let x = abs(p.x); let root = 0.05; let wr = 0.24;
  if (x <= root) { return p; }
  let a1 = 0.12 + amp * 0.75 * sin(ph); let a2 = a1 + amp * 0.6 * sin(ph - 1.1) - 0.12;
  let fold = 1.0 - amp * 0.3 * sat(cos(ph));
  let l1 = min(x, wr) - root; let l2 = max(x - wr, 0.0) * fold;
  let q = vec2f(root + l1 * cos(a1) + l2 * cos(a2), l1 * sin(a1) + l2 * sin(a2));
  return vec3f(sx * q.x, p.y + q.y, p.z - l2 * (1.0 - fold) * 0.8);
}
fn lf_place(p: vec3f, fw: vec3f, bank: f32) -> vec3f {
  let r0 = normalize(cross(fw, vec3f(0, 1, 0))); let u0 = cross(r0, fw);
  let r = r0 * cos(bank) + u0 * sin(bank); let u = u0 * cos(bank) - r0 * sin(bank);
  return r * p.x + u * p.y + fw * p.z;
}
@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> lf_BO {
  let I = lf_bi[k]; let A = lf_bv[i]; var o: lf_BO;
  let q = lf_wing(A.xyz, I.c.w, I.d.w);
  o.p = I.a.xyz + lf_place(q, I.b.xyz, I.b.w) * I.a.w;
  o.pos = toClip(o.p); o.cur = o.pos;
  let q2 = lf_wing(A.xyz, I.c.w - I.d.z, I.d.w);
  o.old = F.pvp * vec4f(I.c.xyz + lf_place(q2, I.b.xyz, I.b.w) * I.a.w - F.eye.xyz, 1.0);
  let e = lf_wing(A.xyz + vec3f(0.02 * sign(A.x), 0, 0), I.c.w, I.d.w) - q;
  var nl = vec3f(0, 1, 0);
  if (abs(A.x) > 0.06) { nl = normalize(cross(vec3f(0, 0, 1), e * sign(A.x))); } else { nl = normalize(vec3f(A.x * 8.0, A.y * 8.0 + 0.05, 0.0)); }
  o.n = lf_place(nl, I.b.xyz, I.b.w); o.k = I.d.xy; o.u = abs(A.x);
  return o;
}
@fragment fn fs(i: lf_BO) -> SurfaceOut {
  var n = normalize(i.n); let v = normalize(F.eye.xyz - i.p); if (dot(n, v) < 0.0) { n = -n; }
  let L = lightProbe(i.p);
  let alb = mix(vec3f(0.05, 0.05, 0.053), vec3f(0.11, 0.10, 0.092), i.k.x * i.k.x) * (0.8 + 0.5 * i.u);
  let nl = dot(n, SUN); let sun = mix(L.sun, vec3f(luma(L.sun)), 0.35) * L.sunVis;
  let c = alb * (sun * (sat(nl * 0.8 + 0.2) * 0.8 + sat(-nl) * 0.25) + L.sky * (0.8 + 0.4 * n.y) + min(L.bounce, vec3f(0.15)) * 0.5);
  return surfaceOut(c, 1.0, clipMotion(i.cur, i.old), 41.0, n, alb, L.sunVis);
}`;

function birdMesh() {
  const V = [];
  const tri = (a, b, c) => {
    for (const p of [a, b, c]) V.push(p[0], p[1], p[2], 0);
  };
  const quad = (a, b, c, d) => {
    tri(a, b, c);
    tri(a, c, d);
  };
  const ring = [
    [0.24, 0.004],
    [0.19, 0.028],
    [0.14, 0.03],
    [0.06, 0.045],
    [-0.04, 0.04],
    [-0.12, 0.02],
  ];
  const at = (r, j) => {
    const a = (j / 6) * 6.2832;
    return [Math.cos(a) * r[1], Math.sin(a) * r[1] * 0.9, r[0]];
  };
  for (let i = 0; i < ring.length - 1; i++)
    for (let j = 0; j < 6; j++) quad(at(ring[i], j), at(ring[i], j + 1), at(ring[i + 1], j + 1), at(ring[i + 1], j));
  for (let j = -2; j < 2; j++) {
    const t = (k) => [k * 0.035, 0, -0.27 + Math.abs(k) * 0.025];
    tri([0, 0, -0.09], t(j), t(j + 1));
  }
  for (const s of [-1, 1]) {
    const st = [
      [0.03, 0.07, -0.08],
      [0.14, 0.085, -0.09],
      [0.24, 0.09, -0.08],
      [0.33, 0.07, -0.07],
      [0.4, 0.04, -0.06],
    ];
    const P = (q, z) => [s * q[0], 0.01, z];
    for (let i = 0; i < st.length - 1; i++)
      quad(P(st[i], st[i][1]), P(st[i + 1], st[i + 1][1]), P(st[i + 1], st[i + 1][2]), P(st[i], st[i][2]));
    for (let j = 0; j < 4; j++) {
      const z0 = 0.04 - j * 0.026,
        L = 0.5 - j * 0.025;
      tri([s * 0.4, 0.01, z0], [s * L, 0.01, z0 - 0.02 - j * 0.012], [s * 0.4, 0.01, z0 - 0.026]);
    }
  }
  return Float32Array.from(V);
}

function view(c) {
  const fw = norm(sub(c.target, c.position)),
    r = norm(cross(fw, [0, 1, 0])),
    u = cross(r, fw),
    ty = Math.tan((c.fovY * Math.PI) / 360);
  return { e: c.position, fw, r, u, ty, tx: ty * ASPECT };
}
const proj = (V, p) => {
  const d = sub(p, V.e),
    z = dot(d, V.fw);
  return [dot(d, V.r) / (z * V.tx), dot(d, V.u) / (z * V.ty), z];
};
const unproj = (V, x, y, z) => madd(madd(madd(V.e, V.fw, z), V.r, x * z * V.tx), V.u, y * z * V.ty);

const TREE_KINDS = [
  'pine',
  'pine',
  'pine',
  'pine',
  'pine',
  'snag',
  'snag',
  'snag',
  'shrub',
  'shrub',
  'pine',
  'pine',
  'pine',
];

export function makeLife(E, film) {
  const { g, device, W } = E;
  const set = TREE_KINDS.map((kind) => ({ kind })),
    meshes = [],
    slots = [];
  const owned = [];
  const st = { trees: 0, near: 0, birds: 0, drawn: 0 };
  let update = () => {};
  const api = { st, update: (fr) => update(fr), dispose: () => owned.forEach((b) => b.destroy()), ready };
  async function ready() {
    const C = E.creature;
    if (!C?.state || !film?.camera) return;
    const K = C.grow || 1,
      dur = E.duration || 30,
      TD = C.touchdown ?? film.touchdown ?? 12.5,
      TO = C.liftoff ?? film.liftoff ?? 21.3;
    const R = rng(9173 + (E.seed || 1));
    const H = (x, z) => W.height(x, z);
    const shots = film.shots.map((s, i) => ({ ...s, i })).filter((s) => s.i > 0);
    const body = [];
    for (let t = 0; t <= dur; t += 0.2) {
      const s = C.state(t);
      body.push({
        t,
        p: s.position,
        pts: [
          s.position,
          s.head,
          s.tail,
          s.chest,
          ...(s.wingtips || []),
          ...(s.feet || []).map((q) => q.position),
        ].filter(Boolean),
        s,
      });
    }
    const bodyAt = (t) => body[clamp(Math.round(t / 0.2), 0, body.length - 1)];
    const views = shots.map((s) => {
      const L = [];
      const n = Math.max(4, Math.round((s.end - s.start) * 3));
      for (let j = 0; j <= n; j++) {
        const t = mix(s.start + 0.02, s.end - 0.02, j / n),
          V = view(film.camera(t)),
          B = bodyAt(t);
        const q = B.pts.map((p) => proj(V, p));
        V.t = t;
        V.B = B;
        V.q = q;
        V.c = q[0];
        V.fly = t < TD - 2 || t > TO + 3;
        V.box = [
          Math.min(...q.map((a) => a[0])),
          Math.min(...q.map((a) => a[1])),
          Math.max(...q.map((a) => a[0])),
          Math.max(...q.map((a) => a[1])),
        ];
        L.push(V);
      }
      return { s, L };
    });
    const clear = (a, b, stop = 6) => {
      const d = sub(b, a),
        l = len(d);
      let t = 4;
      while (t < l - stop) {
        const p = madd(a, d, t / l),
          h = p[1] - H(p[0], p[2]);
        if (h < 0) return false;
        t += Math.max(3, Math.min(60, h * 0.6));
      }
      return true;
    };
    const slope = (x, z, e) => Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e);
    const perch = bodyAt((TD + TO) / 2).p,
      P0 = [perch[0], H(perch[0], perch[2]), perch[2]];
    const trees = [];
    const kindOf = (m) => (set[m].kind === 'snag' ? 1 : set[m].kind === 'shrub' ? 2 : 0);
    const idx = (fn) => set.map((T, i) => i).filter((i) => fn(set[i], i));
    const pines = idx((T, i) => T.kind === 'pine' && i < 5),
      snags = idx((T) => T.kind === 'snag'),
      shrubs = idx((T) => T.kind === 'shrub'),
      firs = idx((T, i) => T.kind === 'pine' && i >= 10);
    const pick = (a) => a[Math.floor(R() * a.length) % a.length];
    const put = (x, z, h, m, o = {}) => {
      const nr = o.near;
      const y = Math.min(H(x, z), H(x + 0.8, z), H(x - 0.8, z), H(x, z + 0.8), H(x, z - 0.8));
      const t = {
        x,
        y: y - 0.1,
        z,
        h,
        m,
        rot: R() * 6.283,
        wide: nr ? 0.8 + 0.55 * R() : 0.85 + 0.3 * R(),
        sd: R(),
        kind: kindOf(m),
        dry: 0,
        ...o,
      };
      trees.push(t);
      return t;
    };
    const nearBody = body.filter((b) => b.t > TD - 3 && b.t < TO + 3);
    const hits = (x, y, z, h, pad) => {
      for (const b of nearBody) {
        if (Math.hypot(b.p[0] - x, b.p[2] - z) > 40 * K) continue;
        for (let j = 0; j < b.pts.length; j++) {
          const p = b.pts[j];
          const r = pad + (j === 0 || j === 3 ? 4 : 2) * K + 0.18 * h;
          if (p[1] < y + h + 1.5 * K && Math.hypot(p[0] - x, p[2] - z) < r) return true;
        }
      }
      return false;
    };
    const ground = views.filter((v) => v.s.end > TD - 1.5 && v.s.start < TO + 1);
    const sieve = (x, y, z, h) => {
      let sc = 0;
      for (const { s, L } of ground)
        for (let j = 0; j < L.length; j += 2) {
          const V = L[j],
            a = proj(V, [x, y, z]),
            b = proj(V, [x, y + h, z]);
          if (a[2] < 10 || Math.abs(a[0]) > 1.15 || b[1] < -1 || a[1] > 1) continue;
          const w = (0.2 * h) / (a[2] * V.tx),
            [x0, y0, x1, y1] = V.box;
          const over = a[0] + w > x0 - 0.04 && a[0] - w < x1 + 0.04 && b[1] > y0 - 0.05 && a[1] < y1;
          if (a[2] < V.c[2] - 14 * K) {
            sc -= 6;
            continue;
          }
          if (over) {
            sc -= a[2] < V.c[2] + 6 * K ? 4 : b[1] > y0 + 0.25 ? 1.2 : 0.3;
            continue;
          }
          if (Math.abs(a[0]) < 0.92) sc += (a[1] > -0.85 ? 1.5 : 0.2) * (a[2] < V.c[2] + 50 ? 1 : 0.5);
        }
      return sc;
    };
    if (LIFE.trees && LIFE.near) {
      const cand = [];
      for (let i = 0; i < 3000; i++) {
        const a = R() * 6.283,
          r = 7 * K + 48 * Math.sqrt(R()),
          x = P0[0] + Math.cos(a) * r,
          z = P0[2] + Math.sin(a) * r,
          y = H(x, z);
        if (y < P0[1] - 18 || y > P0[1] + 12) continue;
        const sl = slope(x, z, 2.5);
        if (sl > 0.85) continue;
        const h = (7 + 3.5 * R()) * (0.7 + 0.3 * K) + Math.max(0, P0[1] - y - 5) * 0.4;
        if (hits(x, y, z, h, 0.5 * K)) continue;
        const sc = sieve(x, y, z, h) - sl * 6 - Math.max(0, r - 22 * K) * 0.3 - Math.max(0, P0[1] - y - 6) * 0.4;
        if (sc > 0) cand.push({ x, y, z, h, sc });
      }
      cand.sort((a, b) => b.sc - a.sc);
      const groves = [];
      for (const c of cand) {
        if (groves.length >= 6) break;
        if (groves.some((q) => Math.hypot(q.x - c.x, q.z - c.z) < 13)) continue;
        const V = ground[0]?.L[Math.floor(ground[0].L.length / 2)];
        if (V && !clear(V.e, [c.x, c.y + c.h * 0.7, c.z], 3) && groves.length < 2) continue;
        groves.push(c);
      }
      groves.forEach((c, gi) => {
        put(c.x, c.z, c.h * 1.1, gi === 3 ? pick(snags) : pick(pines), { near: 1, dry: 0.1 * R() });
        const n = 9 + Math.floor(R() * 3);
        for (let j = 0, tries = 0; j < n && tries < 200; tries++) {
          const a = R() * 6.283,
            r = 3 + 10 * R(),
            x = c.x + Math.cos(a) * r,
            z = c.z + Math.sin(a) * r,
            y = H(x, z);
          const shrub = j >= n - 3 || R() < 0.15,
            h = shrub ? 0.9 + 1.3 * R() : c.h * (0.6 + 0.45 * R() * (1 - r / 24)) + Math.max(0, c.y - y) * 0.6;
          if (
            slope(x, z, 2) > 1.0 ||
            hits(x, y, z, h, 0.3 * K) ||
            trees.some((t) => Math.hypot(t.x - x, t.z - z) < 0.22 * (t.h + h) + 0.8)
          )
            continue;
          if (sieve(x, y, z, h) < (shrub ? -4 : Math.min(-2, c.sc - 8))) continue;
          put(x, z, h, shrub ? pick(shrubs) : R() < 0.2 ? pick(snags) : pick([...pines, ...firs]), {
            near: 1,
            dry: shrub ? 0.2 + 0.3 * R() : 0.15 * R(),
          });
          j++;
        }
      });
    }
    st.near = trees.length;
    if (LIFE.trees && LIFE.far) {
      const seen = views.map((v) => [v.L[0], v.L[v.L.length >> 1], v.L[v.L.length - 1]]).flat();
      const cell = 7,
        x0 = -700,
        x1 = 1300,
        z0 = -1100,
        z1 = 900,
        cand = [];
      const vx = W.vent[0],
        vz = W.vent[2],
        p0x = P0[0],
        p0z = P0[2];
      for (let z = z0; z < z1; z += cell)
        for (let x = x0; x < x1; x += cell) {
          const px = x + R() * cell,
            pz = z + R() * cell;
          const dv2 = (px - vx) * (px - vx) + (pz - vz) * (pz - vz);
          if (dv2 < 67600) continue;
          if ((px - p0x) * (px - p0x) + (pz - p0z) * (pz - p0z) < 4900) continue;
          const ld = W.sample('lavaDist', px, pz);
          if (ld < 75) continue;
          const y = H(px, pz);
          if (y > 420) continue;
          const cl = fbm(px / 170 + 3.1, pz / 170 - 1.7, 3) + 0.5 * fbm(px / 45, pz / 45, 2);
          if (cl < -0.06) continue;
          if (
            W.sample('lavaTemp', px, pz) > 0.05 ||
            W.sample('lava', px, pz) > 0 ||
            W.sample('lavaDist', px + 25, pz) < 10 ||
            W.sample('lavaDist', px - 25, pz) < 10 ||
            W.sample('lavaDist', px, pz + 25) < 10 ||
            W.sample('lavaDist', px, pz - 25) < 10
          )
            continue;
          const sl = slope(px, pz, 8);
          if (sl > 0.62) continue;
          if (W.sample('cavity', px, pz) > 0.5) continue;
          let vis = 1e9;
          const ty_ = y + 12;
          for (let vi = 0; vi < seen.length; vi++) {
            const V = seen[vi],
              dx = px - V.e[0],
              dy = ty_ - V.e[1],
              dz = pz - V.e[2];
            const q2 = dx * V.fw[0] + dy * V.fw[1] + dz * V.fw[2];
            if (q2 <= 0) continue;
            const q0 = (dx * V.r[0] + dy * V.r[1] + dz * V.r[2]) / (q2 * V.tx);
            const q1 = (dx * V.u[0] + dy * V.u[1] + dz * V.u[2]) / (q2 * V.ty);
            if (q2 < Math.max(110, V.c[2] * 1.1) && Math.abs(q0) < 1.3 && Math.abs(q1) < 1.6 && V.c[2] > 0 && V.fly) {
              vis = -1;
              break;
            }
            if (q2 > 60 && q2 < 1500 && Math.abs(q0) < 1.25 && Math.abs(q1) < 1.3 && q2 < vis) vis = q2;
          }
          if (vis > 1500 || vis < 0) continue;
          const dv = Math.sqrt(dv2);
          const dens =
            sstep(-0.06, 0.15, cl) *
            sstep(75, 170, ld) *
            sstep(260, 420, dv) *
            sstep(0.62, 0.4, sl) *
            sstep(420, 300, y);
          if (R() > dens * 0.85 * LIFE.far) continue;
          cand.push({ x: px, y, z: pz, dens, ld, dv, vis });
        }
      const max = 5500;
      if (cand.length > max) {
        cand.forEach((c) => (c.k = R() + c.vis / 1500));
        cand.sort((a, b) => a.k - b.k);
        cand.length = max;
      }
      const key = (x, z) => Math.floor(x / 20) * 4096 + Math.floor(z / 20),
        cnt = new Map();
      for (const c of cand) cnt.set(key(c.x, c.z), (cnt.get(key(c.x, c.z)) || 0) + 1);
      const crowd = (c) => {
        let n = 0;
        for (let a = -20; a <= 20; a += 20)
          for (let b = -20; b <= 20; b += 20) n += cnt.get(key(c.x + a, c.z + b)) || 0;
        return n;
      };
      for (const c of cand) {
        if (crowd(c) < 5) continue;
        if (body.some((b, i) => i % 3 === 0 && Math.hypot(b.p[0] - c.x, b.p[2] - c.z) < 25 * K && b.p[1] - c.y < 30))
          continue;
        const burnt = Math.max(sstep(220, 100, c.ld), sstep(450, 300, c.dv));
        const h = (11 + 14 * R() * (0.5 + 0.5 * c.dens)) * (0.8 + 0.4 * R());
        const m = R() < 0.12 + 0.7 * burnt ? pick(snags) : R() < 0.75 ? pick(firs) : pick(pines);
        put(c.x, c.z, h, m, { dry: clamp(burnt * (0.5 + R()) + (R() < 0.06 ? 0.7 : 0)) });
      }
    }
    trees.length = 0;
    st.near = 0;
    st.trees = trees.length;
    const gusts = [];
    for (const w of E.physics?.washes || [])
      if (w.hit && w.hitSpeed > 3)
        gusts.push({
          t: w.t + Math.min(0.3, (w.delay || 0) * 0.4),
          p: w.hit,
          u: w.hitSpeed,
          d: Math.max(0.6, w.duration || 0.6),
        });
    if (!gusts.length)
      for (const e of C.events || [])
        if (e.kind === 'stroke' && e.clearance < 30)
          gusts.push({ t: e.t + 0.3, p: e.position, u: (e.speed || 15) * 0.8, d: 0.6 });
    const NK = Math.ceil(dur * HZ) + 2,
      nearT = trees.filter((t) => t.near);
    for (const t of nearT) {
      t.sw = new Float32Array(NK * 2);
      const fn = clamp(2.55 * Math.pow(Math.max(t.h, 1), -0.59), 0.5, 2.2),
        w0 = 2 * Math.PI * fn,
        z = 0.15,
        dt = 1 / 60;
      const give = (t.kind === 1 ? 0.35 : t.kind === 2 ? 1.3 : 1) * LIFE.bend;
      let x = 0,
        y = 0,
        vx = 0,
        vy = 0;
      const ph = t.sd * 50;
      for (let i = 0; i < NK * 4; i++) {
        const tm = i * dt;
        let fx = 0,
          fz = 0;
        for (const q of gusts) {
          const dx = t.x - q.p[0],
            dz = t.z - q.p[2],
            r = Math.hypot(dx, dz) + 1e-3,
            R0 = 14 * K;
          const a = tm - q.t - Math.max(0, r - R0) / (q.u * K * 1.3);
          if (a < 0 || a > 4) continue;
          const env = sstep(0, 0.2, a) * Math.exp(-Math.max(0, a - q.d) / 0.9);
          const u = q.u * env * (r < R0 ? 1 : Math.pow(R0 / r, 0.8)) * sstep(70 * K, 40 * K, r);
          const F = (u * u) / 400;
          fx += (dx / r) * F;
          fz += (dz / r) * F;
        }
        const fl = Math.hypot(fx, fz),
          lim = fl > 1e-6 ? (0.17 * Math.tanh(fl * 3.0)) / fl : 0;
        const amb = 0.006 * (1 + Math.sin(tm * 0.9 + ph) + 0.5 * Math.sin(tm * 2.3 + ph * 2));
        const tx = (fx * lim + amb * (W.wind?.[0] ?? 0.8)) * give,
          tz = (fz * lim + amb * (W.wind?.[1] ?? 0.6)) * give;
        vx += (w0 * w0 * (tx - x) - 2 * z * w0 * vx) * dt;
        vy += (w0 * w0 * (tz - y) - 2 * z * w0 * vy) * dt;
        x += vx * dt;
        y += vy * dt;
        if (i % 4 === 0) {
          t.sw[(i / 4) * 2] = x;
          t.sw[(i / 4) * 2 + 1] = y;
        }
      }
    }
    const flocks = LIFE.birds
      ? planFlocks({ views, bodyAt, H, clear, R, K, TD, TO, vent: W.vent, wind: W.wind || [0.8, 0.6] })
      : [];
    flocks.splice(0, flocks.length, ...flocks.filter((q) => ['touchdown'].includes(q.name)));
    const nb = flocks.reduce((s, q) => s + q.n, 0);
    st.birds = nb;
    api.flocks = flocks;
    api.trees = trees;
    const bm = birdMesh(),
      bmax = Math.max(1, ...flocks.map((q) => q.n)),
      binst = new Float32Array(bmax * 16),
      bvb = g.sbo(bm.byteLength, bm),
      bbuf = g.sbo(binst.byteLength);
    owned.push(bvb, bbuf);
    const L = E.wgsl('light');
    const pb = await E.surface('birds', L + BIRD);
    const bb = pb.bind({ lf_bv: bvb, lf_bi: bbuf });
    let nbd = 0;
    E.draw({
      stage: 'opaque',
      name: 'trees',
      order: 3,
      draw(rp) {
        if (nbd) {
          rp.setPipeline(pb.pipe);
          rp.setBindGroup(0, bb);
          rp.draw(bm.length / 4, nbd);
        }
      },
    });
    update = (fr) => {
      const cam = fr.cam,
        e = cam.eye,
        mpp = (2 * cam.ty) / 1080,
        t = fr.t,
        tp = fr.continuous && Math.abs(fr.prevT - t) < 0.25 ? fr.prevT : t;
      nbd = 0;
      const F = flocks.find((q) => t >= q.t0 && t < q.t1);
      if (F) {
        for (let i = 0; i < F.n; i++) F.fill(i, t, tp, binst, i * 16, e, mpp);
        nbd = F.n;
        device.queue.writeBuffer(bbuf, 0, binst, 0, nbd * 16);
      }
    };
  }
  return api;
}

function planFlocks({ views, bodyAt, H, clear, R, K, TD, TO, vent, wind }) {
  const out = [],
    RATE = 20;
  const want = { touchdown: 20 };
  views.forEach(({ s, L }, vi) => {
    const n = Math.round((want[s.name] ?? 0) * LIFE.birds);
    if (n < 3) return;
    const dur = s.end - s.start,
      land = TD > s.start && TD < s.end,
      lift = TO > s.start && TO < s.end;
    const tA = land ? Math.max(s.start + 0.3, TD - 1.0) : lift ? TO - 0.6 : s.start - 1;
    const Vm = L[L.length >> 1],
      zD = Vm.c[2];
    let best = null;
    const V0 =
        L[
          Math.min(
            L.length - 1,
            Math.max(0, Math.round((land || lift ? (tA + 1.6 - s.start) / dur : 0.5) * (L.length - 1))),
          )
        ],
      tS = V0.t;
    for (let c = 0; c < 500; c++) {
      const x0 = (R() * 2 - 1) * 0.75,
        y0 = -0.1 + R() * 0.7,
        depth = zD * (0.8 + 0.35 * R());
      const A = unproj(V0, x0, y0, depth * (V0.c[2] / zD));
      const side = Math.sign(x0 - V0.c[0]) || 1,
        sp = (land || lift ? 6.5 : 10) + 3 * R();
      const dir = norm(
        add(
          add(mul(V0.r, (land || lift ? side : R() < 0.5 ? side : -side) * (0.3 + R())), mul(V0.fw, (R() - 0.4) * 1.8)),
          [0, 0.0 + 0.12 * R(), 0],
        ),
      );
      let sc = 0,
        ok = true;
      const rad = 4 + n * 0.3;
      for (const V of L) {
        const p = madd(A, dir, sp * (Math.max(V.t, tA) - Math.max(tS, tA)));
        if (p[1] < H(p[0], p[2]) + 8) {
          ok = false;
          break;
        }
        if (len(sub(p, V.B.p)) < 12 * K) {
          ok = false;
          break;
        }
        const q = proj(V, p),
          rr = rad / (q[2] * V.ty),
          rx = rr / ASPECT,
          [a, b, c2, d] = V.box;
        if (q[0] + rx > a - 0.06 && q[0] - rx < c2 + 0.06 && q[1] + rr > b - 0.08 && q[1] - rr < d + 0.08) sc -= 3;
        else if (Math.abs(q[0]) < 0.75 && Math.abs(q[1]) < 0.7) sc += 1.5;
        else if (Math.abs(q[0]) < 0.95 && Math.abs(q[1]) < 0.95) sc += 0.5;
        else sc -= 0.3;
        for (let h = 50; h < 900; h += 150) {
          const vq = proj(V, [vent[0] + wind[0] * h * 0.3, vent[1] + h, vent[2] + wind[1] * h * 0.3]);
          if (
            vq[2] > 0 &&
            Math.abs(vq[0] - q[0]) * vq[2] * V.tx < 90 + h * 0.35 &&
            Math.abs(vq[1] - q[1]) * vq[2] * V.ty < 100
          ) {
            sc -= 1.5;
            break;
          }
        }
      }
      if (!ok) continue;
      sc -= Math.abs(depth / zD - 1.0) * 4;
      sc += R();
      if ((!best || sc > best.sc) && clear(V0.e, A, 5)) best = { sc, A, dir, sp, rad };
    }
    if (!best) return;
    const start = madd(best.A, best.dir, -best.sp * (tS - Math.max(tA, s.start)));
    const N = Math.ceil(dur * RATE) + 2,
      pos = new Float32Array(N * n * 3),
      B = [];
    const groups = [0, 1, 2, 3].map((j) => [
      (R() - 0.5) * 1.8 + (j - 1.5) * 0.5,
      (R() - 0.5) * 0.7,
      (R() - 0.5) * 1.6,
      0.7 + 0.6 * R(),
    ]);
    for (let i = 0; i < n; i++) {
      const gq = groups[Math.min(3, Math.floor(4 * R() * R() * 1.3))],
        gs = () => (R() + R() + R() - 1.5) * gq[3];
      const o = [(gq[0] + gs()) * best.rad, (gq[1] + gs() * 0.5) * best.rad, (gq[2] + gs()) * best.rad];
      B.push({
        p: add(start, o),
        o,
        v: mul(best.dir, best.sp),
        jit: [(R() - 0.5) * 3, (R() - 0.3) * 2, (R() - 0.5) * 3],
        lag: R() * 0.7,
        sp: best.sp * (0.85 + 0.3 * R()),
        ph: R() * 6.28,
        hz: 3.2 + 1.2 * R(),
        size: LIFE.span * (0.75 + 0.25 * K) * (0.85 + 0.3 * R()),
        sd: R(),
        turn: (R() - 0.5) * 0.25,
      });
    }
    const dt = 1 / RATE;
    for (let k = 0; k < N; k++) {
      const t = s.start + k * dt,
        D = bodyAt(t).p;
      B.forEach((b, i) => {
        pos.set(b.p, (k * n + i) * 3);
        const go = sstep(tA + b.lag, tA + b.lag + 0.8, t),
          away = norm(sub(b.p, D));
        const ca = Math.cos(b.turn * (t - s.start) * 0.5),
          sa = Math.sin(b.turn * (t - s.start) * 0.5);
        let d = norm([
          best.dir[0] * ca - best.dir[2] * sa + away[0] * 0.15,
          best.dir[1] + 0.12 * (land || lift ? 1 - sstep(tA, tA + 2.5, t) : 0),
          best.dir[0] * sa + best.dir[2] * ca + away[2] * 0.15,
        ]);
        const wob = [
          Math.sin(t * 1.3 + b.ph) * 1.5,
          Math.sin(t * 1.7 + b.ph * 2) * 1.0,
          Math.cos(t * 1.1 + b.ph) * 1.5,
        ];
        const tv = add(add(mul(d, b.sp * (0.25 + 0.75 * go)), mul(b.jit, go)), wob);
        const gh = H(b.p[0], b.p[2]) + 6;
        if (b.p[1] < gh) tv[1] += (gh - b.p[1]) * 2;
        b.v = add(b.v, mul(sub(tv, b.v), 1 - Math.exp(-dt * 2.5)));
        b.p = madd(b.p, b.v, dt);
      });
    }
    const at = (i, t) => {
      const q = clamp((t - s.start) * RATE, 0, N - 1.001),
        k = q | 0,
        u = q - k,
        a = (k * n + i) * 3,
        b = a + n * 3;
      return [mix(pos[a], pos[b], u), mix(pos[a + 1], pos[b + 1], u), mix(pos[a + 2], pos[b + 2], u)];
    };
    out.push({
      name: s.name,
      t0: s.start,
      t1: s.end,
      n,
      at,
      fill(i, t, tp, A, o, e, mpp) {
        const b = B[i],
          p = at(i, t),
          pp = at(i, tp),
          t1 = clamp(t, s.start + 0.1, s.end - 0.1);
        const v1 = norm(sub(at(i, t1 + 0.1), at(i, t1 - 0.1))),
          v0 = norm(sub(at(i, t1 - 0.1), at(i, t1 - 0.3)));
        const bank = clamp(cross(v0, v1)[1] * 12 + (b.sd - 0.5) * 0.5, -0.8, 0.8);
        const cyc = (t * 0.45 + b.sd * 7) % 1,
          alarm = land || lift ? 1 - sstep(tA + 2, tA + 4, t) : 0.3;
        const amp = Math.max(alarm, sstep(0.0, 0.1, cyc) * (1 - sstep(0.6, 0.75, cyc))) * 0.9 + 0.1;
        const w = 2 * Math.PI * b.hz,
          d = len(sub(p, e));
        const size = Math.max(b.size, Math.min(b.size * 1.4, 12 * d * mpp));
        A.set(
          [
            p[0],
            p[1],
            p[2],
            size,
            v1[0],
            v1[1],
            v1[2],
            bank,
            pp[0],
            pp[1],
            pp[2],
            (b.ph + t * w) % 6.2832,
            b.sd,
            0,
            (t - tp) * w,
            amp,
          ],
          o,
        );
      },
    });
  });
  return out;
}
