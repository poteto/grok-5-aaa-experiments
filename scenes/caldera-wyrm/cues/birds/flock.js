import { rng } from '../../engine/math.js';
import { simulateFlocks } from './murmur.js';
import { worldSoon, worldTake } from '../../fast/world/pool.js';

export const FLOCK = {
  span: 1.0,
  hz: 3.6,
  alb: [0.045, 0.043, 0.046],
  pale: [0.36, 0.36, 0.37],
  sheen: 0.02,
  bank: 0.4,
  gain: 1.0,
  paleShots: [],
  sim: {},
};

export function prepareFlock(E, opt = {}, film = E.film) {
  if (!film?.path || !film.camera || !film.shots?.length) return;
  const O = { ...FLOCK, ...opt },
    dur = E.duration || 30;
  const sampled = sampleFilm(E.W, film, dur, O.sun);
  worldSoon('cuesFlocks', 'cuesFlocks', [sampled, O.sim], { prio: 1, local: () => simulateFlocks(sampled, O.sim) });
}

export function sampleFilm(W, film, dur, sun) {
  const path = film.rendered?.path || film.layout?.rendered?.path || film.path;
  const samples = [];
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (let i = 0; i <= Math.round(dur * 10); i++) {
    const t = Math.min(i / 10, dur - 0.001),
      q = path(t),
      c = film.camera(t);
    samples.push({
      t: i / 10,
      p: [...q.position],
      v: [...(q.velocity || [0, 0, 0])],
      f: [...q.forward],
      g: q.grounded || 0,
      e: [...c.position],
      c: [...c.target],
      fov: c.fovY,
    });
    x0 = Math.min(x0, q.position[0]);
    x1 = Math.max(x1, q.position[0]);
    z0 = Math.min(z0, q.position[2]);
    z1 = Math.max(z1, q.position[2]);
  }
  const step = 10;
  x0 = Math.floor(x0 - 150);
  z0 = Math.floor(z0 - 150);
  const nx = Math.ceil((x1 + 150 - x0) / step) + 1,
    nz = Math.ceil((z1 + 150 - z0) / step) + 1,
    h = [];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) h.push(W.height(x0 + i * step, z0 + j * step));
  return {
    shots: film.shots.map((s) => ({ name: s.name, start: s.start, end: s.end })),
    touchdown: film.touchdown ?? 12.5,
    liftoff: film.liftoff ?? 21.3,
    perch: (W.perch || film.perch)?.position || W.vent,
    sun: sun || [-0.935, 0.292, -0.199],
    samples,
    ground: { x0, z0, step, nx, nz, h },
  };
}

const f = (x) => (+x).toFixed(4),
  v3 = (a) => `vec3f(${a.map(f).join(',')})`;

function birdMesh() {
  const V = [],
    tri = (a, b, c, part) => {
      for (const p of [a, b, c]) V.push(p[0], p[1], p[2], part);
    };
  const quad = (a, b, c, d, part) => {
    tri(a, b, c, part);
    tri(a, c, d, part);
  };
  const ring = [
    [0.22, 0.0],
    [0.17, 0.022],
    [0.11, 0.032],
    [0.03, 0.042],
    [-0.07, 0.034],
    [-0.13, 0.018],
  ];
  const pt = (i, k) => {
    const a = (k / 5) * Math.PI * 2,
      [z, r] = ring[i];
    return [Math.cos(a) * r, Math.sin(a) * r, z];
  };
  for (let i = 0; i < ring.length - 1; i++)
    for (let k = 0; k < 5; k++) quad(pt(i, k), pt(i, k + 1), pt(i + 1, k + 1), pt(i + 1, k), 0);
  tri([0.02, 0, -0.1], [-0.02, 0, -0.1], [0.055, 0, -0.22], 0);
  tri([-0.02, 0, -0.1], [-0.055, 0, -0.22], [0.055, 0, -0.22], 0);
  tri([0.055, 0, -0.22], [-0.055, 0, -0.22], [0, 0, -0.25], 0);
  const st = [
    [0.03, 0.08, -0.07],
    [0.13, 0.11, -0.08],
    [0.23, 0.13, -0.06],
    [0.33, 0.1, -0.06],
    [0.42, 0.05, -0.07],
    [0.5, -0.03, -0.08],
  ];
  for (const s of [1, -1])
    for (let i = 0; i < st.length - 1; i++) {
      const [x0, l0, t0] = st[i],
        [x1, l1, t1] = st[i + 1];
      quad([s * x0, 0.01, l0], [s * x1, 0.01, l1], [s * x1, 0.0, t1], [s * x0, 0.0, t0], 1);
    }
  return Float32Array.from(V);
}

export async function buildFlock(E, opt = {}, film = E.film) {
  const O = { ...FLOCK, ...opt },
    { g } = E,
    dur = E.duration || 30,
    t0 = performance.now();
  const sim = await worldTake('cuesFlocks', () => simulateFlocks(sampleFilm(E.W, film, dur, O.sun), O.sim)),
    R = rng(17);
  const total = sim.flocks.reduce((a, q) => a + q.n, 0);
  if (!total) return { stats: { birds: 0 }, async ready() {}, dispose() {} };
  let frames = 0;
  for (const q of sim.flocks) {
    q.nf = Math.floor(q.pos.length / (q.n * 3));
    frames += q.nf * q.n;
  }
  const B = new Float32Array(total * 12),
    T = new Float32Array(frames * 4);
  let bi = 0,
    ti = 0;
  const ranges = [];
  for (const q of sim.flocks) {
    const end = q.end >= dur - 1e-3 ? dur + 1 : q.end;
    ranges.push({ a: q.start, z: end, i: bi, n: q.n });
    for (let i = 0; i < q.n; i++, bi++) {
      B.set(
        [
          ti,
          q.nf,
          q.start,
          end,
          q.span * O.span * (0.82 + 0.36 * R()),
          O.hz * (0.8 + 0.4 * R()),
          R() * 6.283,
          O.paleShots.includes(q.shot) || q.pale ? 1 : 0,
          0.5 + 1.0 * R(),
          0.7 + 0.9 * R(),
          0,
          0,
        ],
        bi * 12,
      );
      for (let k = 0; k < q.nf; k++, ti++) {
        const s = (k * q.n + i) * 3;
        T[ti * 4] = q.pos[s];
        T[ti * 4 + 1] = q.pos[s + 1];
        T[ti * 4 + 2] = q.pos[s + 2];
        T[ti * 4 + 3] = q.alarm ? q.alarm[k * q.n + i] : 0.6;
      }
    }
  }
  const M = birdMesh(),
    nv = M.length / 4,
    bb = g.sbo(B.byteLength, B),
    tb = g.sbo(T.byteLength, T),
    mb = g.sbo(M.byteLength, M);
  const code = /* wgsl */ `
@in ro fl_b: array<vec4f>; @in ro fl_t: array<vec4f>; @in ro fl_m: array<vec4f>;
fn fl_k(A: vec4f, k: i32) -> vec4f { return fl_t[u32(A.x) + u32(clamp(k, 0, i32(A.y) - 1))]; }

fn fl_at(A: vec4f, t: f32) -> vec4f {
  let x = clamp((t - A.z) * ${f(sim.rate)}, 0.0, A.y - 1.0); let k = i32(floor(x)); let u = x - floor(x);
  let a = fl_k(A, k - 1); let b = fl_k(A, k); let c = fl_k(A, k + 1); let d = fl_k(A, k + 2);
  return b + 0.5 * u * (c - a + u * (2.0 * a - 5.0 * b + 4.0 * c - d + u * (3.0 * (b - c) + d - a)));
}
fn fl_wing(l: vec3f, ph: f32, amp: f32) -> vec3f {
  let sx = sign(l.x); let x = abs(l.x); let el = 0.25;
  let a1 = (0.1 + 0.6 * sin(ph)) * amp + 0.12 * (1.0 - amp);
  let a2 = a1 + (0.45 * sin(ph - 0.9) - 0.1) * amp - 0.12 * (1.0 - amp);
  let up = saturate(cos(ph)) * amp;
  let r1 = min(x, el); let r2 = max(x - el, 0.0) * (1.0 - 0.25 * up);
  let q = vec2f(cos(a1), sin(a1)) * r1 + vec2f(cos(a2), sin(a2)) * r2;
  return vec3f(sx * q.x, l.y + q.y, l.z - r2 * 0.3 * up);
}
struct FlV {
  @builtin(position) c: vec4f, @location(0) n: vec3f, @location(1) cc: vec4f, @location(2) oc: vec4f,
  @location(3) @interpolate(flat) lit: vec4f, @location(4) @interpolate(flat) sky: vec4f,
  @location(5) @interpolate(flat) alb: vec4f, @location(6) tip: f32 };
struct FlF { p: vec3f, r: vec3f, u: vec3f, f: vec3f, amp: f32 };
fn fl_frame(A: vec4f, K: vec4f, J: vec4f, t: f32) -> FlF {
  let tc = clamp(t, A.z + 0.2, A.z + (A.y - 1.0) / ${f(sim.rate)} - 0.2);
  let c = fl_at(A, t); let m = fl_at(A, tc).xyz; let p0 = fl_at(A, tc - 0.2).xyz; let p1 = fl_at(A, tc + 0.2).xyz;
  let vel = p1 - p0; let acc = (p1 + p0 - 2.0 * m) / 0.04;
  let fw = normalize(vel * vec3f(1, 0.7, 1) + vec3f(1e-4, 0, 0));
  var rt = normalize(cross(vec3f(0, 1, 0), fw)); var up = cross(fw, rt);

  let toE = normalize(F.eye.xyz - c.xyz);
  let lean = -sign(dot(rt, toE)) * ${f(O.bank)} * J.x * smoothstep(0.2, 0.8, abs(dot(rt, toE)));
  let roll = clamp(-atan(dot(acc, rt) / 9.81) * 0.8 + lean, -1.1, 1.1);
  let r2 = rt * cos(roll) + up * sin(roll); up = up * cos(roll) - rt * sin(roll); rt = r2;
  let burst = 0.2 + 0.8 * smoothstep(-0.4, 0.3, sin(t * 2.3 + K.z * 3.0));
  return FlF(c.xyz, rt, up, fw, mix(burst, 0.55 + 0.45 * smoothstep(-0.6, 0.2, sin(t * 3.1 + K.z * 7.0)), saturate(c.w)));
}
fn fl_pose(Q: FlF, K: vec4f, m: vec4f, t: f32) -> vec3f {
  let ph = t * K.y * 6.2832 + K.z * 5.0; var l = m.xyz; if (m.w > 0.5) { l = fl_wing(l, ph, Q.amp); }
  l.y -= 0.02 * sin(ph) * Q.amp;
  return Q.p + (Q.r * l.x + Q.u * l.y + Q.f * l.z) * K.x;
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> FlV {
  var o: FlV; let b = ii * 3u; let A = fl_b[b]; let K = fl_b[b + 1u]; let J = fl_b[b + 2u]; let t = F.eye.w;
  o.c = vec4f(2, 2, 2, 1);
  if (t < A.z || t >= A.w) { return o; }
  let Q = fl_frame(A, K, J, t); let dist = distance(Q.p, F.eye.xyz);
  if (K.x / (dist * F.prm.y) < 3.0 || dist < 15.0) { return o; }
  let m = fl_m[vi]; let tp = t - clamp(F.extra.w, 0.0, 0.05);
  var Q0 = Q; Q0.p = fl_at(A, tp).xyz;
  o.c = toClip(fl_pose(Q, K, m, t)); o.cc = o.c;
  o.oc = select(vec4f(0), F.pvp * vec4f(fl_pose(Q0, K, m, tp) - F.eye.xyz, 1.0), F.right.w > 0.5);
  var n = vec3f(m.x * 20.0, m.y * 20.0 + 0.3, 0);
  if (m.w > 0.5) {
    let ph = t * K.y * 6.2832 + K.z * 5.0;
    let d = fl_wing(vec3f(m.x + sign(m.x) * 0.05, m.y, m.z), ph, Q.amp) - fl_wing(m.xyz, ph, Q.amp);
    n = normalize(vec3f(-d.y * sign(m.x), abs(d.x) + 1e-4, 0.15));
  }
  o.n = normalize(Q.r * n.x + Q.u * n.y + Q.f * n.z);
  let L = lightProbe(Q.p);
  o.lit = vec4f(L.sun * L.sunVis, L.sunVis); o.sky = vec4f(L.sky, 0);
  o.alb = vec4f(mix(${v3(O.alb)}, ${v3(O.pale)}, K.w) * ${f(O.gain)} * J.y, 0); o.sky.w = smoothstep(60.0, 260.0, dist);
  o.tip = K.w * select(0.0, abs(m.x), m.w > 0.5);
  return o;
}
@fragment fn fs(i: FlV, @builtin(front_facing) ff: bool) -> SurfaceOut {
  var n = normalize(i.n); if (!ff) { n = -n; }
  let al = mix(i.alb.rgb, vec3f(0.04), smoothstep(0.36, 0.44, i.tip));
  let c = al * (i.lit.rgb * (0.1 + 0.9 * saturate(dot(n, SUN))) + i.sky.rgb * (0.7 + 0.6 * n.y)) + (i.sky.rgb * (0.6 + 0.6 * n.y) + i.lit.rgb * 0.5 * pow(saturate(dot(n, SUN)), 3.0)) * ${f(O.sheen)};
  let ch = mix(c, i.sky.rgb * 0.5, 0.04 + 0.25 * i.sky.w);
  return surfaceOut(ch, 1.0, clipMotion(i.cc, i.oc), 220.0, n, al, i.lit.w);
}`;
  return {
    stats: { birds: total, flocks: sim.flocks.length, simMs: Math.round(performance.now() - t0) },
    async ready() {
      const P = await E.surface('world/flock', E.wgsl('light') + code, { cull: 'none' }),
        bg = P.bind({ fl_b: bb, fl_t: tb, fl_m: mb });
      E.draw({
        stage: 'opaque',
        name: 'world/flock',
        order: -1,
        draw(rp, fr) {
          rp.setPipeline(P.pipe);
          rp.setBindGroup(0, bg);
          for (const r of ranges) if (fr.t >= r.a && fr.t < r.z) rp.draw(nv, r.n, 0, r.i);
        },
      });
    },
    dispose() {
      bb.destroy();
      tb.destroy();
      mb.destroy();
    },
  };
}
