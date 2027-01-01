import { toHalf } from '../../util.js';

const MEM = 12;
export const MAP_LAYER = 10,
  MAP_HEAD = 8;
const COMMON = /*wgsl*/ `
struct TU { tm: vec4f, dom: vec4f, k: vec4f, k2: vec4f, dim: vec4f };

@group(0) @binding(0) var<uniform> tu: TU;
fn tH(v0: vec3u) -> vec3f {
  var v = v0 * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> vec3u(16u);
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return vec3f(v >> vec3u(8u)) / 16777216.0;
}
`;

const SPLAT =
  COMMON +
  /*wgsl*/ `
struct Grp { a: vec4f, b: vec4f, c: vec4f };
@group(0) @binding(1) var<storage, read> G: array<Grp>;
@group(0) @binding(2) var<storage, read> PK: array<vec4f>;
struct O { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) m: vec4f };
fn key(p: u32, t: f32, c: u32) -> vec4f {
  let nk = u32(tu.tm.z); let x = clamp(t / tu.tm.w, 0.0, f32(nk - 1u) - 0.001); let j = u32(x); let f = x - f32(j); let b = (p * nk + j) * 2u + c;
  return mix(PK[b], PK[b + 2u], f);
}


fn boils(q: vec2f, cell: f32, sd: u32) -> vec2f {
  let L = tu.tm.y * 3.0; let n = max(round(L / cell), 1.0); let cs = L / n;
  let g = q / cs; let b = floor(g); var o = vec2f(0.0);
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = b + vec2f(f32(i), f32(j));
    let cy = c.y - floor(c.y / n) * n;
    let h = tH(vec3u(u32(c.x + 4096.0), u32(cy), sd));
    let d = g - (c + 0.15 + 0.7 * h.xy);
    let r = 0.2 + 0.55 * h.z * h.z;
    let l = length(d) + 1e-3;

    let push = r * (1.0 - smoothstep(0.0, 1.6 * r, l)) * smoothstep(0.0, 0.15 * r, l);
    o += d / l * push;
  } }
  return o * cs;
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> O {
  var o: O; o.pos = vec4f(2.0, 2.0, 0.0, 1.0);
  let g = G[ii / ${MEM}u];
  let r = tH(vec3u(ii, 17u, 3u)); let r2 = tH(vec3u(ii, 91u, 5u));

  let hold = g.a.z * tu.k2.z * (0.1 + 1.6 * r.z);
  let P = tu.tm.y;
  var age = tu.tm.x - g.a.y - hold; age -= floor(age / P) * P;

  let life = g.b.x * (0.55 + 0.8 * r2.y) * (0.85 + 0.3 * r2.x) * tu.k2.x;
  let end = min(min(g.b.w, life * 1.6), P - 0.1);
  if (age >= end) { return o; }
  let p = u32(g.a.x);
  let K = key(p, age, 0u); let Kf = key(p, age, 1u); let K1 = key(p, age + 0.3, 0u); let K0 = key(p, max(age - 0.3, 0.0), 0u);
  let F = mat2x2f(K.zw, Kf.xy);
  let cd = normalize(K1.xy - K0.xy + vec2f(0.0, 1e-3)); let ac = vec2f(cd.y, -cd.x);
  let born = smoothstep(0.0, 0.7, age);
  let fade = 1.0 - smoothstep(end * 0.6, end, age);
  let m0 = g.a.w * (0.7 + 0.6 * r2.y) * born * fade;
  let held = step(1.5, g.b.z);
  let slow = m0 * exp(-pow(age / life, mix(2.0, 1.0, saturate(g.b.z)))) * mix(1.0 + 0.6 * smoothstep(2.0, 8.0, age), 1.0, saturate(g.b.z));
  let fresh = m0 * exp(-age / (1.6 * tu.k2.y)) * (1.0 - held);
  let R = g.b.y * (0.65 + 0.7 * r2.z) * tu.k.y;
  let an = r.x * 6.2832; let rr = sqrt(r.y) * g.c.x;
  let thinK = smoothstep(4.0, 12.0, age) * (1.0 - 0.5 * held);
  let off0 = (ac * cos(an) * mix(0.9, 0.6, thinK) + cd * sin(an) * mix(1.3, 1.6, thinK)) * rr + ac * g.c.y;

  let fo = F * off0;
  var ctr = K.xy + mix(off0, fo, 0.3) * (1.0 + 0.2 * saturate(age / 8.0) * (1.0 - held));
  let carried = vec2f(ctr.x, (Kf.z - tu.tm.x) * 3.0 + (ctr.y - K.y));
  let open_ = tu.k.w * smoothstep(0.3, 5.0, age) * (1.0 - 0.7 * held);
  ctr += (boils(carried, 6.0, 29u) * 0.6 + boils(carried + vec2f(3.1, 0.0), 2.6, 31u) * 0.7) * open_;

  let wph = r2.x * 6.2832 + age * (0.9 + 0.8 * r.z);
  let churnK = (1.0 - 0.6 * saturate(age / 10.0)) * (1.0 - 0.5 * held) * tu.k.w;
  ctr += (ac * cos(wph) + cd * sin(wph * 0.8)) * R * 0.55 * churnK * smoothstep(0.0, 1.0, age);
  let cn = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let det = max(abs(F[0].x * F[1].y - F[0].y * F[1].x), 0.3);
  let pulse = 1.0 + 0.25 * sin(wph * 1.3 + r.y * 6.0) * churnK;
  var off = mix(cn, F * cn, 0.3) * R * pulse * mix(1.0, 0.6, thinK);
  let el = (0.5 + 0.9 * smoothstep(1.0, 8.0, age)) * tu.k.z * (1.0 - 0.6 * held);
  off += cd * dot(off, cd) * el;
  let w = (ctr + off - tu.dom.xy) * tu.dom.zw;
  o.pos = vec4f(w.x * 2.0 - 1.0, 1.0 - w.y * 2.0, 0.0, 1.0);
  o.uv = cn;

  let k = inverseSqrt(det * (1.0 + 0.5 * el));
  o.m = vec4f(slow * k, fresh * k, slow * k * min(age, 24.0) * 0.1, 0.0);
  return o;
}
@fragment fn fs(i: O) -> @location(0) vec4f {
  let r2 = dot(i.uv, i.uv); if (r2 > 1.0) { discard; }
  let k = (1.0 - r2) * (1.0 - r2);
  return i.m * k;
}`;
const PACK =
  COMMON +
  /*wgsl*/ `
@group(0) @binding(1) var tM: texture_2d<f32>;
@group(0) @binding(2) var sm: sampler;
@vertex fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f { return vec4f(f32((vi << 1u) & 2u) * 2.0 - 1.0, f32(vi & 2u) * 2.0 - 1.0, 0.0, 1.0); }
fn at(c: vec2f) -> vec4f { return textureSampleLevel(tM, sm, c / tu.dim.xy, 0.0); }
@fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let s = floor(fc.y / tu.dim.w);
  if (s > 1.0) { return vec4f(0.0); }
  let c = vec2f(fc.x - 1.0 + s * (tu.dim.z - 2.0), fc.y - s * tu.dim.w - 1.0);
  let m = tu.dom.z * tu.dim.x;
  let T = at(c);
  var B = vec4f(0.0);
  for (var i = 0; i < 4; i++) { let d = vec2f(f32(i & 1), f32(i >> 1u)) * 2.0 - 1.0; B += at(c + d * 0.6 * m); }
  B *= 0.25;
  var W = vec4f(0.0);
  for (var i = 0; i < 8; i++) { let a = f32(i) * 2.39996; let rr = (0.7 + 0.25 * f32(i)) * tu.k2.w * m; W += at(c + vec2f(cos(a), sin(a) * 1.4) * rr); }
  W *= 0.125;
  let M = mix(T, B, 0.35);
  let A = M + W * 0.3;
  let age = (A.z + 0.02) / (A.x + 0.05);
  let e = min(min(c.x, tu.dim.x - c.x), min(c.y, tu.dim.y - c.y)) / m;
  let edge = smoothstep(0.0, 3.0, e) * tu.k.x;
  return vec4f(M.x * edge, mix(T.y, B.y, 0.25) * edge, age, W.x * edge);
}`;
export function schedule(src, Tr, P) {
  const stride = 8 + Tr.nk * 6;
  let seed = 12345;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const lanes = new Map(),
    gr = [];
  for (let i = 0; i < Tr.n; i++) {
    const [life, mass, rad, kind, end, rate, id] = src.subarray(i * stride, i * stride + 7);
    if (end < 1) continue;
    const q = { i, life, mass, rad, kind, end, rate };
    if (kind) {
      const n = Math.floor(rate * P * (kind > 1 ? 0.35 : 0.5) + rnd());
      for (let j = 0; j < n; j++)
        gr.push(
          i,
          ((j + rnd()) / n) * P,
          0.15 + 0.6 * rnd(),
          mass * 0.7 * (0.4 + 1.2 * rnd()),
          life * (0.6 + 0.5 * rnd()) * (kind > 1 ? 1 : 0.8),
          rad * 0.9,
          kind,
          end,
          rad * (kind > 1 ? 1.0 : 1.0),
          0,
          rnd(),
          0,
        );
    } else {
      if (!lanes.has(id)) lanes.set(id, []);
      lanes.get(id).push(q);
    }
  }
  for (const L of lanes.values()) {
    const rate = L.reduce((a, q) => a + q.rate, 0),
      n = Math.round(rate * P);
    const h = [5, 8, 12, 17].map((f) => [f, rnd() * 6.283, 0.5 + rnd()]);
    const env = (t) => h.reduce((a, [f, ph, w]) => a + w * Math.sin(((f * t) / P) * 6.2832 + ph), 0) / 2.5;
    const wander = (t) =>
      Math.sin((t / P) * 6.2832 * 4 + h[0][1]) * 0.8 + Math.sin((t / P) * 6.2832 * 9 + h[1][1]) * 0.4;
    for (let t = rnd() * 0.5; t < P - 0.3;) {
      const e = env(t),
        len = 0.2 + 0.7 * rnd() * rnd(),
        big = rnd() * rnd(),
        k = 0.6 + 1.3 * big + 0.3 * e;
      const m = Math.max(2, Math.round(rate * (0.4 + 1.3 * big))),
        side = wander(t) * 1.1 + (rnd() - 0.5) * 1.6,
        lifeK = 0.75 + 0.6 * rnd();
      for (let j = 0; j < m; j++) {
        const q = L[Math.floor(rnd() * L.length)],
          u = rnd();
        gr.push(
          q.i,
          (t + u * len) % P,
          0.2 + 0.6 * rnd(),
          q.mass * (0.7 + 0.6 * rnd()) * Math.max(0.3, k),
          q.life * lifeK * (0.85 + 0.3 * rnd()),
          q.rad * (0.8 + 0.4 * k),
          0,
          q.end,
          q.rad * (0.8 + 0.6 * k),
          side,
          rnd(),
          0,
        );
      }
      t += len + (0.45 + 1.5 * rnd() * rnd()) * (1 - 0.4 * Math.max(-1, Math.min(1, e)));
    }
  }
  return new Float32Array(gr);
}

export async function buildTracers(H, D) {
  const dev = H.dev,
    M = D.meta,
    Tr = M.trace,
    G = M.fields,
    own = [],
    field = H.shared.plungeField;
  if (!field || field.depthOrArrayLayers <= MAP_LAYER) return null;
  const keep = (o) => (own.push(o), o);
  const src = D.trace,
    stride = 8 + Tr.nk * 6,
    F = D.fields,
    gn = G.nx * G.nz;
  const tauAt = (z) => F[10 * gn + G.nx * Math.max(0, Math.min(G.nz - 1, Math.floor((z - G.z0) / G.cell)))];
  const P = M.loop * Math.max(1, Math.round(24 / M.loop));
  const PK = new Float32Array(Tr.n * Tr.nk * 8);
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (let i = 0; i < Tr.n; i++) {
    const life = src[i * stride],
      end = Math.min(src[i * stride + 4], life * 2.4, P);
    for (let k = 0; k < Tr.nk; k++) {
      const s = i * stride + 8 + k * 6,
        o = (i * Tr.nk + k) * 8;
      for (let c = 0; c < 6; c++) PK[o + c] = src[s + c];
      PK[o + 6] = tauAt(src[s + 1]);
      if (k * Tr.dt > end + Tr.dt) continue;
      x0 = Math.min(x0, src[s]);
      x1 = Math.max(x1, src[s]);
      z0 = Math.min(z0, src[s + 1]);
      z1 = Math.max(z1, src[s + 1]);
    }
  }
  const gr = schedule(src, Tr, P),
    ng = gr.length / 12;
  if (!ng || x1 < x0) return null;
  x0 -= 6;
  x1 += 6;
  z0 -= 5;
  z1 += 8;
  const NX = field.width,
    NZ = field.height,
    SH = Math.floor(NZ / 2),
    MW = 2 * (NX - 2),
    MH = SH - 2;
  const cell = Math.max(0.2, (x1 - x0) / MW, (z1 - z0) / MH);
  x0 -= (MW * cell - (x1 - x0)) / 2;
  const W = MW * cell,
    Hh = MH * cell;
  const O = M.origin,
    [fx, fz] = M.dir,
    wx = O[0] + fz * x0 + fx * z0,
    wz = O[2] - fx * x0 + fz * z0;
  const hx = Math.floor(wx / 64),
    hz = Math.floor(wz / 64);
  const head = (on) =>
    toHalf(new Float32Array([hx, wx - hx * 64, hz, wz - hz * 64, fx, fz, on, 0, 1 / W, 1 / Hh, 0, 0]));
  const setHead = (on) =>
    dev.queue.writeTexture({ texture: field, origin: [MAP_HEAD, 0, 9] }, head(on), { bytesPerRow: 24 }, [3, 1]);
  const gb = keep(H.ctx.buffer(gr, 128)),
    kb = keep(H.ctx.buffer(PK, 128));
  const tM = keep(dev.createTexture({ size: [MW, MH], format: 'rgba16float', usage: 20 }));
  const tP = keep(dev.createTexture({ size: [NX, SH * 2], format: 'rgba16float', usage: 17 }));
  const ub = keep(dev.createBuffer({ size: 80, usage: 72 })),
    u = new Float32Array(20);
  u.set([0, P, Tr.nk, Tr.dt, x0, z0, 1 / W, 1 / Hh, 1, 1, 1, 1, 1, 1, 1, 1, MW, MH, NX, SH]);
  const smp = dev.createSampler({ minFilter: 'linear', magFilter: 'linear' });
  const lay = (e) => dev.createBindGroupLayout({ entries: e.map((x, binding) => ({ binding, visibility: 3, ...x })) });
  const grp = (layout, r) =>
    dev.createBindGroup({ layout, entries: r.map((resource, binding) => ({ binding, resource })) });
  const L1 = lay([
    { buffer: {} },
    { buffer: { type: 'read-only-storage' } },
    { buffer: { type: 'read-only-storage' } },
  ]);
  const L2 = lay([{ buffer: {} }, { texture: {} }, { sampler: {} }]);
  const pipe = async (code, l, L, t, topology) => {
    const module = await H.ctx.shader(code, 'plunge-' + l);
    return dev.createRenderPipelineAsync({
      label: 'plunge-' + l,
      layout: dev.createPipelineLayout({ bindGroupLayouts: [L] }),
      vertex: { module, entryPoint: 'vs' },
      primitive: { topology },
      fragment: { module, entryPoint: 'fs', targets: [t] },
    });
  };
  const ADD = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
  const [p1, p2] = await Promise.all([
    pipe(SPLAT, 'trace', L1, { format: 'rgba16float', blend: ADD }, 'triangle-strip'),
    pipe(PACK, 'pack', L2, { format: 'rgba16float' }, 'triangle-list'),
  ]);
  const mv = tM.createView();
  const g1 = grp(L1, [{ buffer: ub }, { buffer: gb }, { buffer: kb }]),
    g2 = grp(L2, [{ buffer: ub }, mv, smp]);
  const a1 = [{ view: mv, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    a2 = [{ view: tP.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }];
  const v = new Float32Array(9),
    w = new Float32Array(9);
  let drawn = false;
  const api = {
    lo: [x0, -4, z0],
    hi: [x0 + W, 4, z0 + Hh],
    groups: ng,
    cell,
    rehead: () => setHead(1),
    draw(enc, time, k) {
      const t = ((time % P) + P) % P;
      v[0] = t;
      v[1] = 0.45;
      v[2] = k.fsize2;
      v[3] = k.fstretch;
      v[4] = k.fboil;
      v[5] = k.flife;
      v[6] = k.ffresh;
      v[7] = k.fhold;
      v[8] = k.fwide;
      let same = drawn;
      for (let i = 0; i < 9; i++)
        if (v[i] !== w[i]) {
          same = false;
          w[i] = v[i];
        }
      if (same) return;
      if (!drawn) setHead(1);
      drawn = true;
      u[0] = t;
      u.set(v.subarray(1), 8);
      dev.queue.writeBuffer(ub, 0, u);
      let p = enc.beginRenderPass({ colorAttachments: a1 });
      p.setPipeline(p1);
      p.setBindGroup(0, g1);
      p.draw(4, ng * MEM);
      p.end();
      p = enc.beginRenderPass({ colorAttachments: a2 });
      p.setPipeline(p2);
      p.setBindGroup(0, g2);
      p.draw(3);
      p.end();
      enc.copyTextureToTexture({ texture: tP }, { texture: field, origin: [0, 0, MAP_LAYER] }, [NX, SH * 2]);
    },
    dispose() {
      setHead(0);
      own.forEach((o) => o.destroy());
    },
  };
  setHead(1);
  return api;
}
