import { FIBER_FUNCS, FIBER_SHADE, FIBER_LOOK } from './shading.js';

import { storageBuffer, uniformBuffer, shader } from '../../engine/gpu.js';
import { SHADOW_PASS_WGSL } from '../../engine/common.js';
import { DEPTH_STATE } from '../../engine/renderer.js';
import { cross, norm, rng, clamp } from '../../engine/math.js';
import { lensInfo, cocAt } from '../forest/lens.js';
import { group, pack, un8 } from './util.js';

const CL = 64;

export function bakeSunDepth(D, n, L, texel = 0.015) {
  const X = norm(cross([0, 1, 0], L)),
    Y = cross(L, X);
  let cap = n * 3,
    m = 0;
  let K = new Int32Array(cap),
    Z = new Float32Array(cap),
    A = new Float32Array(cap),
    O = new Int32Array(cap);
  for (let i = 0; i < n; i++) {
    const o = i * 16,
      ax = D[o],
      ay = D[o + 1],
      az = D[o + 2],
      bx = D[o + 4] - ax,
      by = D[o + 5] - ay,
      bz = D[o + 6] - az;
    const len = Math.sqrt(bx * bx + by * by + bz * bz),
      w = D[o + 3] + D[o + 7];
    const lc = len > 1e-5 ? (bx * L[0] + by * L[1] + bz * L[2]) / len : 0;
    const area =
      (w * len * Math.sqrt(Math.max(0, 1 - lc * lc)) + (len < w ? 0.785 * w * w : 0)) *
      D[o + 15] *
      (D[o + 12] === 1 ? 1 : 0.7);
    const k = Math.min(4, Math.max(1, Math.ceil(len / (texel * 2))));
    if (m + k > cap) {
      cap *= 2;
      const g = (T, a) => {
        const b = new T(cap);
        b.set(a);
        return b;
      };
      K = g(Int32Array, K);
      Z = g(Float32Array, Z);
      A = g(Float32Array, A);
      O = g(Int32Array, O);
    }
    for (let j = 0; j < k; j++, m++) {
      const t = (j + 0.5) / k,
        x = ax + bx * t,
        y = ay + by * t,
        z = az + bz * t;
      const u = Math.floor((x * X[0] + y * X[1] + z * X[2]) / texel) + 8192,
        v = Math.floor((x * Y[0] + y * Y[1] + z * Y[2]) / texel) + 8192;
      K[m] = u * 16384 + v;
      Z[m] = x * L[0] + y * L[1] + z * L[2];
      A[m] = area / k / (texel * texel);
      O[m] = i;
    }
  }
  const HB = 1 << 20,
    head = new Int32Array(HB).fill(-1),
    next = new Int32Array(m);
  const hsh = (k) => Math.imul(k, 0x9e3779b1) >>> 12;
  for (let i = 0; i < m; i++) {
    const h = hsh(K[i]);
    next[i] = head[h];
    head[h] = i;
  }
  const tau = new Float32Array(n),
    cnt = new Uint8Array(n);
  for (let h = 0; h < HB; h++)
    for (let i = head[h]; i >= 0; i = next[i]) {
      let s = 0,
        guard = 0;
      const k = K[i],
        z = Z[i] + 0.015;
      for (let j = head[h]; j >= 0 && guard < 600; j = next[j], guard++)
        if (K[j] === k && Z[j] > z && Z[j] < z + 1.5) {
          s += A[j];
          if (s > 4) break;
        }
      tau[O[i]] += s;
      cnt[O[i]]++;
    }
  for (let i = 0; i < n; i++) tau[i] /= Math.max(1, cnt[i]);
  return tau;
}

const SEG = /* wgsl */ `
// seg: [a.xyz, ra] [b.xyz, rb] [albedo+ao, mat+sway+opacity, tauSun, cluster mean albedo+ao] per 12 words
struct Seg { a: vec4f, b: vec4f, c: vec4u };
fn sway(p: vec3f, w: f32, t: f32) -> vec3f {
  let wd = normalize(frame.wind.xy + vec2f(1e-5)); let wx = vec2f(-wd.y, wd.x);
  let gp = dot(p.xz, wd) * 0.35 - t * 1.3;
  let g = 0.5 + 0.5 * sin(gp) * sin(gp * 0.41 + 1.3);
  let ph = p.x * 5.1 + p.z * 4.3;
  let a = (g * 0.9 + 0.45 * sin(t * 6.3 + ph) * (0.4 + g)) ;
  let b = 0.3 * sin(t * 4.7 + ph * 1.3);
  let d = (wd * a + wx * b) * w * frame.wind.z * 1.6;
  return vec3f(d.x, -abs(a) * w * 0.15 * frame.wind.z, d.y);
}`;

const EMITF =
  SEG +
  /* wgsl */ `
struct FU { a: vec4f, b: vec4f };
@group(2) @binding(0) var<uniform> fu: FU;
@group(2) @binding(1) var<storage, read> segs: array<Seg>;
@group(2) @binding(2) var<storage, read> work: array<vec4u>;  // first, count total, drawn(f32), spread

${FIBER_FUNCS}@compute @workgroup_size(64) fn emitF(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_index) li: u32, @builtin(num_workgroups) nw: vec3u) {
  let wi = wg.x + wg.y * nw.x;
  if (wi >= u32(fu.a.x)) { return; }
  let W = work[wi]; let drawn = bitcast<f32>(W.z);
  if (li >= W.y) { return; }
  let band = max(drawn * 0.3, 1.0) * select(1.0, 0.0, drawn >= f32(W.y));
  let fade = select(1.0, saturate((drawn - f32(li)) / max(band, 1e-3)), band > 0.0);
  if (fade <= 0.0) { return; }
  let g = segs[W.x + li];
  // the per-segment gain that keeps the cluster's total extinction
  let gain = bitcast<f32>(W.w);
  // merged fibers drift toward the mean appearance of their cluster
  let merge = 0.75 * (1.0 - 1.0 / gain);
  let mean4 = unpack4x8unorm(g.c.w);
  let ca = mix(unpack4x8unorm(g.c.x), mean4, merge); let alb = ca.rgb * ca.rgb; let ao = mix(ca.a, 1.0, 0.25);
  let cm = unpack4x8unorm(g.c.y); let mat = u32(round(cm.x * 8.0)); let sa = cm.y * 0.1; let sb = cm.z * 0.1; let op = cm.w;
  let ex = vec2f(bitcast<f32>(g.c.z), 1.0);
  let t = frame.camPos.w; let tp = frame.misc.z;
  let A = g.a.xyz + sway(g.a.xyz, sa, t); let B = g.b.xyz + sway(g.b.xyz, sb, t);
  let M = 0.5 * (A + B);
  let d = B - A; let len = length(d); let V = sN(frame.camPos.xyz - M); let L = frame.sunDir.xyz;
  let blob = len < (g.a.w + g.b.w) * 0.75;
  let T = select(d / max(len, 1e-6), vec3f(0, 1, 0), blob);
  var N = V - T * dot(V, T); N = select(V, sN(N), dot(N, N) > 1e-4 && !blob);
  let sh = cShadow(M);
${FIBER_SHADE}  // survivors carry the extinction of the fibers they replace
  let full = -log(1.0 - min(op, 0.92));
  let wid = mix(1.0, gain, fu.b.w);
  let ra = g.a.w * wid; let rb = g.b.w * wid;
  // a merged fiber stands for scattered blades: spread it as an exponential medium with the same total area
  s.tau = min(full * gain / wid, 6.0) * fade;
  s.ra = ra; s.rb = rb;
  s.a = A; s.b = B; s.col = c; s.gainB = 1.0;
  s.vel = velOf(M, 0.5 * (g.a.xyz + g.b.xyz) + sway(0.5 * (g.a.xyz + g.b.xyz), 0.5 * (sa + sb), tp));
  s.amb = saturate(sLum(am) / max(sLum(c), 1e-5)) * fu.b.x; s.slab = fu.b.y;
  emit(s);
}`;

const SHF =
  SEG +
  /* wgsl */ `
@group(2) @binding(0) var<storage, read> segs: array<Seg>;
@group(2) @binding(1) var<storage, read> work: array<vec4u>;
@vertex fn vsS(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let q = vi / 6u; let c = vi % 6u;
  let W = work[q / ${CL}u]; let li = q % ${CL}u;
  if (li >= W.y || f32(li) >= bitcast<f32>(W.z)) { return vec4f(0, 0, -1, 1); }
  let g = segs[W.x + li];
  let end = c == 2u || c >= 4u; let side = select(-1.0, 1.0, c == 1u || c == 3u || c == 4u);
  let cm = unpack4x8unorm(g.c.y);
  let d = g.b.xyz - g.a.xyz;
  var sd = cross(d, frame.sunDir.xyz);
  if (dot(sd, sd) < 1e-12) { sd = cross(frame.sunDir.xyz, vec3f(0, 1, 0)); }
  sd = normalize(sd);
  // sub-texel casters: widen to a texel and keep a fixed share of them
  var r = select(g.a.w, g.b.w, end) * bitcast<f32>(W.w) * cm.w;
  let rm = 0.5 * (g.a.w + g.b.w) * bitcast<f32>(W.w) * cm.w;
  let tex = shadowPass.cascade.y * 0.6;
  if (rm < tex) { if (hashUf(W.x + li * 7919u) * tex > rm) { return vec4f(0, 0, -1, 1); } r = tex; }
  var p = select(g.a.xyz + sway(g.a.xyz, cm.y * 0.1, frame.camPos.w), g.b.xyz + sway(g.b.xyz, cm.z * 0.1, frame.camPos.w), end);
  if (dot(d, d) < r * r) { p += normalize(cross(sd, frame.sunDir.xyz)) * select(-r, r, end); }
  return shadowPass.viewProj * vec4f(p + sd * side * r, 1.0);
}`;

function morton(x) {
  x &= 1023;
  x = (x | (x << 16)) & 0x030000ff;
  x = (x | (x << 8)) & 0x0300f00f;
  x = (x | (x << 4)) & 0x030c30c3;
  return (x | (x << 2)) & 0x09249249;
}

export function createField(ctx, core, name, D, n, opt = {}) {
  const r = ctx.renderer,
    dev = r.device;
  const P = { ...FIBER_LOOK, slab: 0.06, bias: 0.8, pxArea: 3, wid: 0.5, ...opt };
  const tau = bakeSunDepth(D, n, r.sun.dir);
  const keys = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 16;
    keys[i] =
      morton(Math.floor((D[o] + 40) * 12)) * 4 +
      morton(Math.floor((D[o + 2] + 40) * 12)) * 2 +
      morton(Math.floor((D[o + 1] + 10) * 12));
  }
  const order = Uint32Array.from({ length: n }, (_, i) => i).sort((a, b) => keys[a] - keys[b]);
  const R = rng(99),
    nc = Math.ceil(n / CL);
  const chainKey = new Float32Array(n),
    link = (i) =>
      i > 0 &&
      i < n &&
      D[i * 16 + 14] === D[i * 16 - 2] &&
      Math.abs(D[i * 16] - D[i * 16 - 12]) + Math.abs(D[i * 16 + 1] - D[i * 16 - 11]) < 1e-5;
  for (let i = 0; i < n;) {
    let j = i + 1;
    while (link(j) && j - i < 3) j++;
    let a = 0;
    for (let q = i; q < j; q++) a += D[q * 16 + 3] + D[q * 16 + 7];
    const k = Math.log(R() + 1e-9) / Math.cbrt(a / (j - i) + 1e-5);
    for (let q = i; q < j; q++) chainKey[q] = k;
    i = j;
  }
  const { f, u } = pack(n * 12),
    slot = opt.deform ? new Uint32Array(n) : null;
  const clusters = [];
  const segArea = (i) => {
    const o = i * 16,
      l = Math.hypot(D[o + 4] - D[o], D[o + 5] - D[o + 1], D[o + 6] - D[o + 2]),
      w = D[o + 3] + D[o + 7];
    return (w * l + (l < w ? 0.785 * w * w : 0)) * D[o + 15] + 1e-9;
  };
  for (let c = 0; c < nc; c++) {
    const ids = [...order.subarray(c * CL, Math.min(n, c * CL + CL))].map((i) => {
      const a = segArea(i);
      return { i, a, k: chainKey[i] };
    });
    ids.sort((p, q) => q.k - p.k);
    const mean = [0, 0, 0, 0];
    let ma = 0;
    for (const { i, a } of ids) {
      for (let k = 0; k < 3; k++) mean[k] += D[i * 16 + 8 + k] * a;
      mean[3] += D[i * 16 + 11] * a;
      ma += a;
    }
    const mp = un8(Math.sqrt(mean[0] / ma), Math.sqrt(mean[1] / ma), Math.sqrt(mean[2] / ma), mean[3] / ma);
    const lo = [1e9, 1e9, 1e9],
      hi = [-1e9, -1e9, -1e9],
      cum = new Float32Array(ids.length + 1);
    ids.forEach(({ i, a }, j) => {
      const o = i * 16,
        w = (c * CL + j) * 12;
      cum[j + 1] = cum[j] + a;
      if (slot) slot[i] = w;
      for (let k = 0; k < 8; k++) f[w + k] = D[o + k];
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], D[o + k], D[o + 4 + k]);
        hi[k] = Math.max(hi[k], D[o + k], D[o + 4 + k]);
      }
      u[w + 8] = un8(Math.sqrt(D[o + 8]), Math.sqrt(D[o + 9]), Math.sqrt(D[o + 10]), D[o + 11]);
      let sb = D[o + 13];
      if (
        i + 1 < n &&
        D[o + 30] === D[o + 14] &&
        Math.abs(D[o + 16] - D[o + 4]) + Math.abs(D[o + 17] - D[o + 5]) < 1e-5
      )
        sb = D[o + 29];
      else if (i > 0 && D[o - 2] === D[o + 14]) sb = D[o + 13] + Math.max(0, D[o + 13] - D[o - 3]);
      u[w + 9] = un8(D[o + 12] / 8, D[o + 13] * 10, sb * 10, D[o + 15]);
      f[w + 10] = tau[i];
      u[w + 11] = mp;
    });
    const ctr = lo.map((l, k) => (l + hi[k]) / 2),
      rad = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 0.03 + (opt.margin || 0);
    clusters.push({ first: c * CL, n: ids.length, c: ctr, r: rad, cum, A: cum[ids.length] });
  }
  const sb = storageBuffer(dev, f, name);
  const ubo = uniformBuffer(dev, 32);
  const mk = () => ({
    ...pack(Math.max(nc, 1) * 4),
    buf: dev.createBuffer({ size: Math.max(nc, 1) * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }),
    n: 0,
  });
  const W = mk(),
    SW = [mk(), mk()];
  if (D.flex) D.flex(dev, sb, f, clusters);
  const gE = group(dev, 'urr', [ubo, sb, W.buf]);
  const kE = core.emitter(gE, EMITF, 'emitF');
  const gS = group(dev, 'rr', null, GPUShaderStage.VERTEX),
    sbg = SW.map((s) => gS.bind([sb, s.buf]));
  const pS = dev.createRenderPipeline({
    layout: r.pipelineLayout([gS.layout], true),
    vertex: { module: shader(dev, r.commonWGSL + SHADOW_PASS_WGSL + SHF, name + 'Sh'), entryPoint: 'vsS' },
    depthStencil: DEPTH_STATE,
  });
  const push = (Wk, C, drawn) => {
    const o = Wk.n++ * 4;
    let gain = 1;
    if (drawn < C.n) {
      const band = Math.max(drawn * 0.3, 1),
        full = Math.max(0, Math.ceil(drawn - band));
      let a = C.cum[full];
      for (let j = full; j < drawn && j < C.n; j++) a += (C.cum[j + 1] - C.cum[j]) * Math.min(1, (drawn - j) / band);
      gain = Math.min(24, C.A / Math.max(a, 1e-12));
    }
    Wk.u[o] = C.first;
    Wk.u[o + 1] = C.n;
    Wk.f[o + 2] = drawn;
    Wk.f[o + 3] = gain;
  };
  return {
    name,
    params: P,
    stats: { segments: n, clusters: nc },
    update(fr) {
      if (slot) {
        const Q = opt.deform(fr.time);
        if (Q) {
          for (let i = 0; i < n; i++) {
            const w = slot[i],
              o = i * 16;
            f[w] = Q[o];
            f[w + 1] = Q[o + 1];
            f[w + 2] = Q[o + 2];
            f[w + 4] = Q[o + 4];
            f[w + 5] = Q[o + 5];
            f[w + 6] = Q[o + 6];
          }
          dev.queue.writeBuffer(sb, 0, f);
        }
      }
      const M = fr.viewProjNJ,
        cam = fr.cam.position,
        ppm = detailHeight(r, 'grass') / (2 * Math.tan(fr.cam.fovY / 2)),
        lens = lensInfo(fr, r, ctx.world);
      const sx = Math.hypot(M[0], M[4], M[8]),
        sy = Math.hypot(M[1], M[5], M[9]);
      W.n = 0;
      this.stats.drawn = 0;
      for (const C of clusters) {
        const [x, y, z] = C.c,
          w = M[3] * x + M[7] * y + M[11] * z + M[15];
        if (w < -C.r) continue;
        const cx = M[0] * x + M[4] * y + M[8] * z + M[12],
          cy = M[1] * x + M[5] * y + M[9] * z + M[13];
        if (Math.abs(cx) > w + C.r * sx * 1.3 || Math.abs(cy) > w + C.r * sy * 1.3) continue;
        const dist = Math.max(0.2, Math.hypot(x - cam[0], y - cam[1], z - cam[2]));
        const foot = (dist / ppm) * (1 + 0.18 * cocAt(lens, Math.max(w, 0.2))) * core.params.lod;
        const drawn = P.noLod ? C.n : clamp(C.A / (foot * foot) / P.pxArea, 2, C.n + 0.5);
        const d2 = drawn > C.n * 0.97 ? C.n : drawn;
        push(W, C, d2);
        this.stats.drawn += d2;
      }
      if (W.n) dev.queue.writeBuffer(W.buf, 0, W.u, 0, W.n * 4);
      for (let k = 0; k < 2; k++) {
        const S = SW[k],
          m = r.cascades.mats[k],
          ax = Math.hypot(m[0], m[4], m[8]),
          ay = Math.hypot(m[1], m[5], m[9]),
          tx = r.cascades.texels[k];
        S.n = 0;
        for (const C of clusters) {
          const [x, y, z] = C.c;
          if (
            Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12]) > 1 + C.r * ax ||
            Math.abs(m[1] * x + m[5] * y + m[9] * z + m[13]) > 1 + C.r * ay
          )
            continue;
          push(S, C, clamp(C.A / (tx * tx) / 3, 2, C.n * 0.6));
        }
        if (S.n) dev.queue.writeBuffer(S.buf, 0, S.u, 0, S.n * 4);
      }
      dev.queue.writeBuffer(ubo, 0, new Float32Array([W.n, P.amb, P.trans, P.self, P.aoShare, P.slab, P.bias, P.wid]));
    },
    drawShadow(pass, c) {
      if (c < 2 && SW[c].n) {
        pass.setPipeline(pS);
        pass.setBindGroup(2, sbg[c]);
        pass.draw(SW[c].n * CL * 6);
      }
    },
    emit(cp) {
      if (!W.n) return;
      cp.setPipeline(kE);
      cp.setBindGroup(2, gE.bg);
      const x = Math.min(W.n, 4096);
      cp.dispatchWorkgroups(x, Math.ceil(W.n / x));
    },
  };
}

import { detailHeight } from '../performance/detail.js';
