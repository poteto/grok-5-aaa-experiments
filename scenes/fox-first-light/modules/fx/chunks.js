import { shader, storageBuffer, indexBuffer } from '../../engine/gpu.js';
import { OPAQUE_TARGETS, DEPTH_STATE } from '../../engine/renderer.js';
import { rng, norm, clamp } from '../../engine/math.js';
import { makeNoise } from '../../engine/noise.js';
import { FX_COMMON } from './common.js';

const VARIANTS = 10,
  FLOATS = 24;

function icosphere(level) {
  const g = (1 + Math.sqrt(5)) / 2;
  const V = [
    [-1, g, 0],
    [1, g, 0],
    [-1, -g, 0],
    [1, -g, 0],
    [0, -1, g],
    [0, 1, g],
    [0, -1, -g],
    [0, 1, -g],
    [g, 0, -1],
    [g, 0, 1],
    [-g, 0, -1],
    [-g, 0, 1],
  ].map(norm);
  let F = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  for (let l = 0; l < level; l++) {
    const mid = new Map(),
      nf = [];
    const m = (a, b) => {
      const k = a < b ? a * 4096 + b : b * 4096 + a;
      if (!mid.has(k)) {
        mid.set(k, V.length);
        V.push(norm(V[a].map((c, i) => c + V[b][i])));
      }
      return mid.get(k);
    };
    for (const [a, b, c] of F) {
      const ab = m(a, b),
        bc = m(b, c),
        ca = m(c, a);
      nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    F = nf;
  }
  return { V, F };
}

function buildMeshes(seed, lumps, level) {
  const R = rng(seed),
    N = makeNoise(seed + 5);
  const { V, F } = icosphere(level);
  const nv = V.length * lumps;
  const data = new Float32Array(VARIANTS * nv * 8);
  const dir = () => norm([R.gauss(), R.gauss(), R.gauss()]);
  for (let k = 0; k < VARIANTS; k++) {
    const L = [];
    for (let i = 0; i < lumps; i++) {
      const loose = k % 2 === 1;
      const d = dir(),
        off = i ? (loose ? R.range(0.45, 0.7) : R.range(0.5, 0.7)) : 0;
      L.push({
        c: d.map((x) => x * off),
        r: i ? (loose ? R.range(0.35, 0.55) : R.range(0.25, 0.4)) : 0.8,
        s: [R.range(0.85, 1.25), R.range(0.7, 1.0), R.range(0.8, 1.1)],
        o: R() * 50,
        cuts: [...Array(i ? 4 : 7)].map(() => ({ n: dir(), d: R.range(0.45, 0.78) })),
      });
    }
    const cut = { n: dir(), d: R.range(0.4, 0.6) };
    const P = [],
      C = [];
    for (const l of L)
      for (const v of V) {
        let r = 1.1 + 0.25 * N.fbm3(v[0] * 1.1 + l.o, v[1] * 1.1, v[2] * 1.1, 2);
        for (const c of l.cuts) {
          const dd = v[0] * c.n[0] + v[1] * c.n[1] + v[2] * c.n[2];
          if (dd > 0.1) r = Math.min(r, c.d / dd);
        }
        const cr = N.simplex3(v[0] * 3.2 + l.o, v[1] * 3.2 + 9, v[2] * 3.2);
        r *= 1 + 0.16 * cr;
        let p = v.map((x, i) => l.c[i] + x * r * l.r * l.s[i]);
        const dd = p[0] * cut.n[0] + p[1] * cut.n[1] + p[2] * cut.n[2] - cut.d - 0.05 * cr;
        if (dd > 0) p = p.map((x, i) => x - cut.n[i] * dd * 0.85);
        let occ = 0;
        for (const o of L)
          if (o !== l) {
            const q = Math.hypot(p[0] - o.c[0], p[1] - o.c[1], p[2] - o.c[2]) / o.r;
            occ = Math.max(occ, clamp(1.6 - q, 0, 1));
          }
        P.push(p);
        C.push(clamp(1 - 0.4 * occ + 0.12 * cr, 0.55, 1));
      }
    const ctr = [0, 1, 2].map((i) => P.reduce((s, p) => s + p[i], 0) / P.length);
    const mean = P.reduce((s, p) => s + Math.hypot(p[0] - ctr[0], p[1] - ctr[1], p[2] - ctr[2]), 0) / P.length;
    const Q = P.map((p) => p.map((x, i) => (x - ctr[i]) / mean));
    const Nn = Q.map(() => [0, 0, 0]);
    for (let i = 0; i < lumps; i++)
      for (const f of F) {
        const [a, b, c] = f.map((j) => j + i * V.length);
        const u = Q[b].map((x, j) => x - Q[a][j]),
          w = Q[c].map((x, j) => x - Q[a][j]);
        const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
        for (const j of [a, b, c]) for (let e = 0; e < 3; e++) Nn[j][e] += n[e];
      }
    Q.forEach((q, j) => data.set([...q, C[j], ...norm(Nn[j]), 0], (k * nv + j) * 8));
  }
  const idx = [];
  for (let i = 0; i < lumps; i++) for (const f of F) idx.push(...f.map((j) => j + i * V.length));
  return { data, nv, idx: new Uint32Array(idx) };
}

const WGSL =
  FX_COMMON +
  /* wgsl */ `
struct CV { p: vec4f, n: vec4f };
// p0.xyz start, w t0 | v0.xyz, w drag | a: radius, variant, land time, life | ax.xyz spin axis, w spin rate | sc.xyz scale, w seed | ex: sink time, rest lift, soft shading
struct CI { p0: vec4f, v0: vec4f, a: vec4f, ax: vec4f, sc: vec4f, ex: vec4f };
@group(2) @binding(0) var<storage, read> cverts: array<CV>;
@group(2) @binding(1) var<storage, read> cinst: array<CI>;
@group(2) @binding(2) var<uniform> CU: vec4f;   // wind xyz, time

fn cPos(I: CI, t: f32) -> vec3f {
  let k = I.v0.w;
  let tv = vec3f(CU.x, CU.y - 9.81 / k, CU.z);
  return I.p0.xyz + tv * t + (I.v0.xyz - tv) * (1.0 - exp(-k * t)) / k;
}
fn rotA(v: vec3f, a: vec3f, ang: f32) -> vec3f { let c = cos(ang); let s = sin(ang); return v * c + cross(a, v) * s + a * dot(a, v) * (1.0 - c); }
struct VO {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) n: vec3f,
  @location(2) lp: vec4f,                       // local position, cavity
  @location(3) @interpolate(flat) c: vec4f,     // centre, radius
  @location(4) @interpolate(flat) m: vec4f,     // velocity, sun visibility, detail
  @location(5) @interpolate(flat) q: vec4f,     // rotation axis, angle
  @location(6) @interpolate(flat) soft: f32,    // 1 for the softer clumps thrown up at impact
};
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO;
  let I = cinst[ii];
  let t = CU.w - I.p0.w;
  o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  if (t < 0.0 || t > I.a.w) { return o; }
  let tl = I.a.z;
  let tf = min(t, tl);
  var p = cPos(I, tf);
  let rest = max(t - tl, 0.0);
  // emerge from the snow, then settle into it after landing
  let grow = smoothstep(0.0, 0.03, t) * (1.0 - smoothstep(I.a.w * 0.85, I.a.w, t));
  let sink = smoothstep(0.0, I.ex.x, rest);
  p.y += I.a.x * (I.ex.y - 1.6 * sink);
  let rad = I.a.x * grow;
  let V = cverts[u32(I.a.y) * CNV + vi];
  let ang = I.sc.w * 6.283 + tf * I.ax.w;
  let wp = p + rotA(V.p.xyz * I.sc.xyz, I.ax.xyz, ang) * rad;
  o.pos = frame.viewProj * vec4f(wp, 1.0);
  o.wp = wp;
  o.n = rotA(normalize(V.n.xyz / I.sc.xyz), I.ax.xyz, ang);
  o.lp = vec4f(V.p.xyz + I.sc.w * 37.0, V.p.w);
  o.c = vec4f(p, rad);
  let tp = max(tf - frame.misc.y, 0.0);
  let pp = select(wp, wp + (cPos(I, tp) - cPos(I, tf)) * 0.4, rest <= 0.0);
  let vel = velocityOf(frame.viewProjNJ * vec4f(wp, 1.0), frame.prevViewProjNJ * vec4f(pp, 1.0));
  let px = rad * frame.proj[1][1] * frame.resolution.y * 0.5 / max(o.pos.w, 0.05);
  o.m = vec4f(vel, fxShadowSoft(p + vec3f(0.0, rad, 0.0), max(rad, 0.01)), smoothstep(3.0, 10.0, px));
  o.q = vec4f(I.ax.xyz, ang);
  o.soft = I.ex.z;
  return o;
}
fn crumb(p: vec3f) -> f32 { return vnoise3(p * 3.5) * 0.6 + vnoise3(p * 8.0 + 5.0) * 0.4; }
@fragment fn fs(i: VO) -> GOut {
  let L = frame.sunDir.xyz;
  let E = frame.sunColor.rgb;
  let v = normalize(frame.camPos.xyz - i.wp);
  // blend in the facet normal so fracture faces keep some crispness
  let fn0 = normalize(cross(dpdx(i.wp), dpdy(i.wp)));
  let ns = normalize(i.n);
  let facet = select(-fn0, fn0, dot(fn0, ns) > 0.0);
  var n = normalize(mix(ns, facet, mix(0.35, 0.1, i.soft)));
  let n0 = ns;
  var cav = i.lp.w;
  let edge = 1.0 - abs(dot(n0, v));
  let q = i.lp.xyz;
  let h = crumb(q);
  // a ragged, porous rim instead of a clean hard outline
  if (i.m.w > 0.3 && edge + (h - 0.5) * mix(1.1, 1.3, i.soft) > mix(0.84, 0.74, i.soft)) { discard; }
  if (i.m.w > 0.0) {
    // granular relief
    let e = 0.06;
    let g = vec3f(crumb(q + vec3f(e, 0, 0)), crumb(q + vec3f(0, e, 0)), crumb(q + vec3f(0, 0, e))) - h;
    let gw = rotA(g / e, i.q.xyz, i.q.w);
    n = normalize(n - (gw - n * dot(gw, n)) * mix(0.18, 0.1, i.soft) * i.m.w);
    cav *= mix(1.0, mix(0.78 + 0.44 * h, 0.86 + 0.28 * h, i.soft), i.m.w);
  }
  let alb = vec3f(0.95, 0.96, 0.98);
  let sh = i.m.z;
  let up = n.y * 0.5 + 0.5;
  let rad = max(i.c.w, 1e-4);
  let rel = (i.wp - i.c.xyz) / rad;
  // direct light, wrapped a little because light spreads inside snow; eased like the terrain's powder
  let nl = dot(n, L);
  let wrap = mix(0.4, 0.7, i.soft);
  let w = clamp((nl + wrap) / (1.0 + wrap), 0.0, 1.0);
  let nlE = w / (1.0 + w * 3.2);
  // light carried through the chunk: strongest on the sunward side and through thin edges
  let small = 1.0 - smoothstep(0.003, 0.015, rad);
  let side = clamp(dot(rel, L) * 0.5 + 0.5, 0.0, 1.0);
  let fwd = smoothstep(0.0, 0.95, dot(-v, L));
  let trans = (0.018 + 0.025 * small + 0.055 * side * side) * (0.5 + 1.1 * fwd) + 0.06 * edge * edge * fwd;
  let sunT = mix(E, vec3f(fxLuma(E)), 0.25);
  let direct = sunT * alb * (0.3 + 0.7 * sh) * (nlE / PI + trans * (0.5 + 1.1 * up)) * mix(0.7, 1.0, cav);
  // sky from above, bounce from the snow below; form shading keeps the underside cooler and darker
  let sky = skyIrradiance(n);
  let bounce = E * max(L.y, 0.0) / PI * 0.85 * (1.0 - up) * (0.5 + 0.5 * sh);
  let form = mix(mix(vec3f(0.6, 0.65, 0.82), vec3f(1.6, 1.55, 1.48), smoothstep(0.25, 0.85, up)),
    mix(vec3f(0.8, 0.85, 1.0), vec3f(1.5, 1.48, 1.45), smoothstep(0.2, 0.9, up)), i.soft);
  let amb = alb * (sky * 1.3 + bounce) * form * cav;
  setAmbientFraction(amb * 0.5, direct + amb);
  return gOut(direct + amb, i.m.xy, n, 0.8, 1.0);
}
`;

function batch(r, list, M, ubo, layout, label) {
  const device = r.device;
  const d = new Float32Array(Math.max(1, list.length) * FLOATS);
  list.forEach((P, i) => {
    const ax = norm(P.spin);
    d.set(
      [
        ...P.p0,
        P.t0,
        ...P.v0,
        P.k,
        P.size,
        Math.floor(P.seed * VARIANTS) % VARIANTS,
        P.tl,
        P.life,
        ...ax,
        P.rate,
        ...P.scale,
        P.glint,
        P.sink,
        P.lift,
        P.soft ? 1 : 0,
        0,
      ],
      i * FLOATS,
    );
  });
  const mod = shader(device, r.commonWGSL + `const CNV: u32 = ${M.nv}u;\n` + WGSL, label);
  const pipe = device.createRenderPipeline({
    label,
    layout: r.pipelineLayout([layout]),
    vertex: { module: mod, entryPoint: 'vs' },
    fragment: { module: mod, entryPoint: 'fs', targets: OPAQUE_TARGETS },
    depthStencil: DEPTH_STATE,
    primitive: { cullMode: 'back', frontFace: 'ccw' },
  });
  const ib = indexBuffer(device, M.idx, label);
  const bg = device.createBindGroup({
    layout,
    entries: [storageBuffer(device, M.data, label), storageBuffer(device, d, label), ubo].map((buffer, binding) => ({
      binding,
      resource: { buffer },
    })),
  });
  let a = -1,
    b = -1;
  return {
    setFrame(t) {
      a = b = -1;
      for (let i = 0; i < list.length; i++) {
        const P = list[i];
        if (P.t0 > t) break;
        if (t <= P.t0 + P.life) {
          if (a < 0) a = i;
          b = i;
        }
      }
    },
    draw(pass) {
      if (a < 0) return;
      pass.setPipeline(pipe);
      pass.setBindGroup(1, r.emptyBG);
      pass.setBindGroup(2, bg);
      pass.setIndexBuffer(ib, 'uint32');
      pass.drawIndexed(M.idx.length, b - a + 1, 0, 0, a);
    },
  };
}

export function createChunks(r, chunks, seed) {
  if (!chunks.length) return { setFrame() {}, draw() {} };
  const device = r.device;
  const ubo = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 1, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
      { binding: 2, visibility: GPUShaderStage.VERTEX, buffer: { type: 'uniform' } },
    ],
  });
  const B = [
    batch(
      r,
      chunks.filter((c) => c.size >= 0.005),
      buildMeshes(seed * 7 + 1, 4, 2),
      ubo,
      layout,
      'fxChunks',
    ),
    batch(
      r,
      chunks.filter((c) => c.size < 0.005),
      buildMeshes(seed * 7 + 2, 2, 1),
      ubo,
      layout,
      'fxCrumbs',
    ),
  ];
  return {
    setFrame(t, wind) {
      device.queue.writeBuffer(ubo, 0, new Float32Array([wind[0], wind[1], wind[2], t]));
      for (const b of B) b.setFrame(t);
    },
    draw(pass) {
      for (const b of B) b.draw(pass);
    },
  };
}
