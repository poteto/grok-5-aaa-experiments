import { storageBuffer, uniformBuffer, shader } from '../../engine/gpu.js';
import { makeFrameSolver, frameCount, FS } from './deform_rig.js';
import { LAMBDA } from './deform_relax.js';
import { KC, KS } from './correctives.js';

const common = (nv, nc) => /* wgsl */ `
const NV = ${nv}u; const NC = ${nc}u; const PC = ${3 * nv}u; const PA = ${3 * nv + nc}u; const PB = ${3 * nv + 2 * nc}u;
fn rot(q: vec4f, v: vec3f) -> vec3f { let t = 2.0 * cross(q.xyz, v); return v + q.w * t + cross(q.xyz, t); }
fn safeN(v: vec3f) -> vec3f { let l = dot(v, v); return select(vec3f(0.0, 1.0, 0.0), v * inverseSqrt(max(l, 1e-20)), l > 1e-12); }
`;

const SKIN = /* wgsl */ `
struct Bind { i0: vec4u, w0: vec4f, w1: vec4f, c: vec4f, r: vec4f, e: vec4f };
@group(0) @binding(0) var<storage, read> rest: array<vec4f>;
@group(0) @binding(1) var<storage, read> bind: array<Bind>;
@group(0) @binding(2) var<storage, read> ex: array<vec4f>;
@group(0) @binding(3) var<storage, read> F: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> dst: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> scr: array<vec4f>;
@group(0) @binding(6) var<uniform> U: vec4f;

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= NV) { return; }
  let o = i * 5u; let a = rest[o]; let b = rest[o + 1u]; let c = rest[o + 2u];
  let B = bind[i];
  var idx = array<u32, 8>(B.i0.x & 0xffffu, B.i0.x >> 16u, B.i0.y & 0xffffu, B.i0.y >> 16u, B.i0.z & 0xffffu, B.i0.z >> 16u, B.i0.w & 0xffffu, B.i0.w >> 16u);
  var wt = array<f32, 8>(B.w0.x, B.w0.y, B.w0.z, B.w0.w, B.w1.x, B.w1.y, B.w1.z, B.w1.w);
  let k = F[u32(B.r.w) * 2u + 1u].w;
  let blink = select(U.z, U.y, a.z > 0.0);
  let p = a.xyz + ex[i * 2u + 1u].xyz * blink + B.r.xyz * k + B.e.xyz * F[u32(B.e.w) * 2u + 1u].w;
  let q0 = F[idx[0] * 2u];
  var L = vec3f(0.0); var C = vec3f(0.0); var q = vec4f(0.0);
  for (var j = 0u; j < 8u; j++) {
    let w = wt[j];
    if (w > 0.0) {
      let fq = F[idx[j] * 2u]; let ft = F[idx[j] * 2u + 1u].xyz;
      L += w * (rot(fq, p) + ft);
      C += w * (rot(fq, B.c.xyz) + ft);
      q += select(w, -w, dot(fq, q0) < 0.0) * fq;
    }
  }
  q = normalize(q);
  let x = mix(L, C + rot(q, p - B.c.xyz), B.c.w);
  dst[o] = vec4f(x, a.w);
  dst[o + 1u] = vec4f(safeN(rot(q, b.xyz)), b.w);
  dst[o + 2u] = vec4f(safeN(rot(q, c.xyz)), c.w);
  dst[o + 3u] = rest[o + 3u]; dst[o + 4u] = rest[o + 4u];
  scr[i] = vec4f(x, 0.0); scr[NV + i] = q; scr[2u * NV + i] = vec4f(x, 0.0);
}`;

const TOPO = /* wgsl */ `
@group(0) @binding(0) var<storage, read> topo: array<u32>;
@group(0) @binding(1) var<storage, read_write> scr: array<vec4f>;
`;
const GATHER =
  TOPO +
  /* wgsl */ `
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let c = g.x; if (c >= NC) { return; }
  let a = topo[c * 5u]; let b = topo[c * 5u + 1u];
  var s = vec3f(0.0);
  for (var e = a; e < b; e++) { s += scr[topo[e]].xyz; }
  s = s * (1.0 / f32(max(b - a, 1u)));
  scr[PC + c] = vec4f(s, 0.0); scr[PA + c] = vec4f(s, 0.0);
}`;

const smooth = (from, to) =>
  TOPO +
  /* wgsl */ `
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let c = g.x; if (c >= NC) { return; }
  let a = topo[c * 5u + 2u]; let b = topo[c * 5u + 3u];
  var p = scr[${from} + c].xyz;
  if (b > a) {
    var s = vec3f(0.0);
    for (var e = a; e < b; e++) { s += scr[${from} + topo[e]].xyz; }
    p += ${LAMBDA.toFixed(3)} * (s / f32(b - a) - p);
  }
  scr[${to} + c] = vec4f(p, 0.0);
}`;

const correct = (lim) =>
  TOPO +
  /* wgsl */ `
@group(0) @binding(2) var<storage, read> info: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let c = g.x; if (c >= NC) { return; }
  let d = scr[PA + c].xyz + rot(scr[NV + topo[c * 5u + 4u]], info[c].xyz) - scr[PC + c].xyz;
  let r = dot(d, d) / ${(lim * lim).toExponential(6)};
  scr[PC + c] = vec4f(d * inverseSqrt(1.0 + r), 0.0);
}`;

const RELAX_IO = /* wgsl */ `
@group(0) @binding(0) var<storage, read> topo: array<u32>;
@group(0) @binding(1) var<storage, read> info: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> scr: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> dst: array<vec4f>;
`;
const apply = (na) =>
  RELAX_IO +
  /* wgsl */ `
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= ${na}u) { return; }
  let b = NC * 5u + i * 7u; let v = topo[b];
  let wt = info[NC + i * 2u] * info[NC + i * 2u + 1u].w;
  let d = wt.x * scr[PC + topo[b + 3u]].xyz + wt.y * scr[PC + topo[b + 4u]].xyz + wt.z * scr[PC + topo[b + 5u]].xyz + wt.w * scr[PC + topo[b + 6u]].xyz;
  let x = scr[v].xyz + d;
  scr[2u * NV + v] = vec4f(x, 0.0);
  dst[v * 5u] = vec4f(x, dst[v * 5u].w);
}`;

const CORR = /* wgsl */ `
@group(0) @binding(0) var<storage, read> corr: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> scr: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> dst: array<vec4f>;
@group(0) @binding(3) var<storage, read> cw: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= NV) { return; }
  let o = i * ${KS}u;
  if (corr[o].w == 0.0 && corr[o + ${KC}u].x == 0.0) { return; }
  var cd = vec3f(0.0);
  for (var j = 0u; j < ${KC}u; j++) { let q = corr[o + j]; let d = u32(q.w); cd += q.xyz * cw[d / 4u][d % 4u]; }
  let m = corr[o + ${KC}u]; cd += cw[__DYN + u32(m.w)].xyz * m.x;
  let x = scr[2u * NV + i].xyz + rot(scr[NV + i], cd);
  scr[2u * NV + i] = vec4f(x, 0.0);
  dst[i * 5u] = vec4f(x, dst[i * 5u].w);
}`;

const normals = (na) =>
  RELAX_IO +
  /* wgsl */ `
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let i = g.x; if (i >= ${na}u) { return; }
  let gi = info[NC + i * 2u + 1u]; let m = gi.w;
  if (dot(gi.xyz, gi.xyz) < 0.5) { return; }
  let o = NC * 5u + i * 7u; let v = topo[o]; let p = scr[2u * NV + v].xyz;
  var s = vec3f(0.0);
  let e = topo[o + 2u];
  for (var t = topo[o + 1u]; t < e; t += 2u) { s += cross(scr[2u * NV + topo[t]].xyz - p, scr[2u * NV + topo[t + 1u]].xyz - p); }
  let l = length(s); if (l < 1e-12) { return; }
  let a = rot(scr[NV + v], gi.xyz); let b = s / l;
  let c = dot(a, b); if (c < -0.5) { return; }
  let r = normalize(vec4f(cross(a, b) * m, 1.0 + c + (1.0 - m) * (1.0 - c)));
  let n = dst[v * 5u + 1u]; let t = dst[v * 5u + 2u];
  dst[v * 5u + 1u] = vec4f(safeN(rot(r, n.xyz)), n.w);
  dst[v * 5u + 2u] = vec4f(safeN(rot(r, t.xyz)), t.w);
}`;

export function createDeformer(ctx, body, skel, gpu) {
  const dev = ctx.renderer.device,
    n = body.vertexCount,
    bd = body.deformBind,
    NI = bd.NI,
    R = bd.relax;
  const buf = new ArrayBuffer(n * 96),
    u32 = new Uint32Array(buf),
    f32 = new Float32Array(buf);
  for (let v = 0; v < n; v++) {
    const o = v * 24,
      s = v * NI,
      I = bd.index;
    for (let k = 0; k < 4; k++) u32[o + k] = I[s + 2 * k] | (I[s + 2 * k + 1] << 16);
    for (let k = 0; k < 8; k++) f32[o + 4 + k] = bd.weight[s + k];
    for (let k = 0; k < 4; k++) {
      f32[o + 12 + k] = bd.center[v * 4 + k];
      f32[o + 16 + k] = bd.vol[v * 4 + k];
      f32[o + 20 + k] = bd.fix[v * 4 + k];
    }
  }
  const bindBuf = storageBuffer(dev, f32, 'foxDeformBind');
  const all = new Float32Array(R.nc * 4 + R.info.length);
  all.set(R.cinfo.subarray(0, R.nc * 4));
  all.set(R.info, R.nc * 4);
  const topo = storageBuffer(dev, R.topo, 'foxRelaxTopo'),
    info = storageBuffer(dev, all, 'foxRelaxInfo');
  const W = dev.createBuffer({ size: (n + R.nc) * 48, usage: GPUBufferUsage.STORAGE, label: 'foxRelax' });
  const solver = makeFrameSolver(bd.rig),
    CR = body.corr;
  const mk = (code, label) =>
    dev.createComputePipeline({
      layout: 'auto',
      compute: { module: shader(dev, common(n, R.nc) + code, label), entryPoint: 'main' },
    });
  const bg = (p, list) =>
    dev.createBindGroup({
      layout: p.getBindGroupLayout(0),
      entries: list.map((buffer, binding) => ({ binding, resource: { buffer } })),
    });
  const gc = Math.ceil(R.nc / 64),
    ga = Math.ceil(R.na / 64);
  const stage = (code, label, list) => {
    const p = mk(code, label);
    return [p, bg(p, list), gc];
  };
  const pSkin = mk(SKIN, 'foxDeform'),
    pAp = mk(apply(R.na), 'foxRelaxApply'),
    pN = mk(normals(R.na), 'foxRelaxNormals');
  const corrBuf = storageBuffer(dev, CR.block, 'foxCorr'),
    pC = mk(CORR.replace('__DYN', CR.dynAt + 'u'), 'foxCorr');
  const ab = stage(smooth('PA', 'PB'), 'foxRelaxA', [topo, W]),
    ba = stage(smooth('PB', 'PA'), 'foxRelaxB', [topo, W]);
  const chain = [stage(GATHER, 'foxRelaxGather', [topo, W])];
  for (let i = 0; i < R.iters; i++) chain.push(i & 1 ? ba : ab);
  chain.push(stage(correct(R.limit), 'foxRelaxCorrect', [topo, W, info]));
  const sets = [gpu.buffer, gpu.prevBuffer].map((d) => {
    const cw = new Float32Array(CR.tail),
      cb = storageBuffer(dev, cw, 'foxCorrW'),
      cstep = [pC, bg(pC, [corrBuf, W, d, cb]), Math.ceil(n / 64)];
    const F = new Float32Array(frameCount(bd.rig) * FS),
      fb = storageBuffer(dev, F, 'foxDeformFrames'),
      u = uniformBuffer(dev, 16);
    const steps = [[pSkin, bg(pSkin, [gpu.rest, bindBuf, gpu.extra, fb, d, W, u]), Math.ceil(n / 64)]];
    if (R.na) steps.push(...chain, [pAp, bg(pAp, [topo, info, W, d]), ga], cstep, [pN, bg(pN, [topo, info, W, d]), ga]);
    return { cw, cb, F, fb, u, U: new Float32Array(4), steps };
  });
  const set = (s, M, c) => {
    CR.evaluate(c.t, M, s.cw);
    dev.queue.writeBuffer(s.cb, 0, s.cw);
    solver.solve(M, c.breath, s.F);
    dev.queue.writeBuffer(s.fb, 0, s.F);
    s.U[0] = c.breath;
    s.U[1] = c.blinkR;
    s.U[2] = c.blinkL;
    dev.queue.writeBuffer(s.u, 0, s.U);
  };
  return {
    update(cur, prev, ch, pch) {
      set(sets[0], cur, ch);
      set(sets[1], prev, pch);
    },
    encode(enc) {
      const p = enc.beginComputePass();
      for (const s of sets)
        for (const [pipe, g, k] of s.steps) {
          p.setPipeline(pipe);
          p.setBindGroup(0, g);
          p.dispatchWorkgroups(k);
        }
      p.end();
    },
  };
}
