import { COMMON_WGSL } from '../../../../engine/shaders/common.js';
import { buffer, shader, tex } from '../../../../engine/gpu.js';
import { ubuf, OVER } from '../../../../engine/fx/util.js';
import { OCT } from '../../../../engine/fx/probes.js';
import { unbin } from '../../../../fast/assets/bin.js';

export const CHURN_TUNE = { spray: 1, drop: 1.3, glint: 1, bubbles: 1, size: 1.3, heave: 1, alpha: 1, react: 0.7 };

let cache;
export const loadChurn = () =>
  (cache ||= fetch(new URL('../../../../assets/focus/water/sim/churn.bin', import.meta.url))
    .then((r) => {
      if (!r.ok) throw new Error('churn: missing data');
      return r.arrayBuffer();
    })
    .then(decode));

async function decode(buf) {
  const raw = unbin(
    await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer(),
  );
  const [loop, N, NS, K, NF, FN, FE, dm] = new Float32Array(raw, 0, 8),
    W = 4 + K * 3;
  const C = new Int16Array(raw, 32, N * W),
    S = new Int16Array(raw, 32 + N * W * 2, NS * 8);
  const T = new Float32Array(Math.max(1, N) * 24);
  let life = 0;
  for (let i = 0; i < N; i++) {
    const b = i * 24;
    T[b] = (C[i] / 32000) * loop;
    T[b + 1] = C[N + i] / 1e4;
    T[b + 2] = C[2 * N + i] / 1e6;
    T[b + 3] = C[3 * N + i];
    life = Math.max(life, T[b + 1]);
    const p = [0, 0, 0];
    for (let k = 0; k < K * 3; k++) {
      p[k % 3] += C[(4 + k) * N + i];
      T[b + 4 + k] = p[k % 3] / 8000;
    }
  }
  const E = new Float32Array(Math.max(1, NS) * 8);
  let el = 0;
  for (let i = 0; i < NS; i++) {
    const a = i * 8;
    E.set(
      [
        S[a + 1] / 8000,
        S[a + 2] / 8000,
        S[a + 3] / 8000,
        (S[a] / 32000) * loop,
        S[a + 4] / 4000,
        S[a + 5] / 4000,
        S[a + 6] / 4000,
        S[a + 7] / 1e6,
      ],
      a,
    );
    el = Math.max(el, (2 * E[a + 5]) / 9.81 + 0.02);
  }
  const Q = new Uint8Array(raw, 32 + (N * W + NS * 8) * 2),
    n = NF * FN * FN,
    fld = new Uint8Array(n * 4);
  for (let c = 0; c < 3; c++)
    for (let row = 0; row < NF * FN; row++) {
      let v = 0;
      for (let x = 0; x < FN; x++) {
        const i = row * FN + x;
        v = (v + Q[c * n + i]) & 255;
        fld[i * 4 + c] = v;
      }
    }
  return { loop, N, NS, T, E, life, el, NF, FN, FE, dm, fld };
}
function liveRange(A, n, stride, o, t, life, loop) {
  const lo = (x) => {
    let a = 0,
      b = n;
    while (a < b) {
      const m = (a + b) >> 1;
      if (A[m * stride + o] < x) a = m + 1;
      else b = m;
    }
    return a;
  };
  if (!n) return [0, 0];
  if (life >= loop) return [0, n];
  const e = lo(t + 1e-4),
    s0 = t - life;
  if (s0 >= 0) {
    const s = lo(s0);
    return [s, e - s];
  }
  const s = lo(s0 + loop);
  return [s % n, n - s + e];
}

const SUBS = 3;
const CODE =
  /* wgsl */ `
struct CU { o: vec4f, ax: vec4f, k0: vec4f, k1: vec4f, r: vec4u, k2: vec4f };
@group(1) @binding(0) var<uniform> U: CU;
@group(1) @binding(1) var<storage, read> TR: array<f32>;
@group(1) @binding(2) var<storage, read> EV: array<vec4f>;
@group(1) @binding(3) var probeC: texture_2d_array<f32>;
@group(1) @binding(4) var bg: texture_2d<f32>;
` +
  OCT +
  /* wgsl */ `
fn envAt(d: vec3f, lod: f32) -> vec3f { return textureSampleLevel(probeC, linSamp, octEnc(d), 0, lod).rgb * ambGain(); }
fn hs(i: u32) -> f32 {
  var s = i * 747796405u + 2891336453u; s = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return f32(((s >> 22u) ^ s) >> 8u) / 16777216.0;
}
fn key(b: u32, i: u32) -> vec3f { let o = b + 4u + i * 3u; return vec3f(TR[o], TR[o + 1u], TR[o + 2u]); }
fn toW(p: vec3f) -> vec3f { return vec3f(U.ax.x * p.x - U.ax.y * p.z, p.y, U.ax.y * p.x + U.ax.x * p.z); }
fn quad(vi: u32) -> vec2f {
  var c = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  return c[vi];
}
fn farAt(z: f32) -> f32 { return smoothstep(0.0012, 0.0045, z / (F.proj[1][1] * 540.0)); }
struct VO {
  @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) c: vec4f, @location(2) s: vec4f, @location(3) h: vec4f, @location(4) g: vec4f
};
struct FO { @location(0) c: vec4f, @location(1) m: vec4f };

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO; o.pos = vec4f(9.0, 9.0, 0.5, 1.0);
  let q = quad(vi); o.q = q;
  let nb = U.r.y * ${SUBS}u;
  let V = normalize(F.camPos.xyz - U.o.xyz);
  if (ii >= nb) {
    let id = (U.r.z + ii - nb) % u32(U.k2.x); let A = EV[id * 2u]; let B = EV[id * 2u + 1u];
    let age = fract((U.o.w - A.w) / U.ax.z + 1.0) * U.ax.z;
    let y = A.y + B.y * age - 4.905 * age * age;
    if (y < 0.0 || hs(id * 5u) > U.k0.x) { return o; }
    let v = vec3f(B.x, B.y - 9.81 * age, B.z);
    let P = U.o.xyz + toW(vec3f(A.x + v.x * age, y, A.z + v.z * age));
    let vc = (F.view * vec4f(P, 1.0)).xyz; let z = -vc.z; if (z < 0.1) { return o; }
    let px = z / (F.proj[1][1] * F.viewport.y * 0.5); let far = farAt(z);
    let r = B.w * U.k0.y; let R = max(r, px * 0.75);
    let sg = (F.view * vec4f(toW(v) * 0.004, 0.0)).xy; let L = min(length(sg), R * 5.0);
    let ax = select(vec2f(0.0, 1.0), sg / max(length(sg), 1e-6), L > 1e-6);
    o.pos = F.proj * vec4f(vec3f(vc.xy + ax * q.y * (L + R) + vec2f(ax.y, -ax.x) * q.x * R, vc.z + 0.01), 1.0);
    let g = hs(id * 3u); let g2 = hs(id * 3u + 1u);
    let an = g * 6.2832 + age * (8.0 + 10.0 * g2);
    let look = envAt(normalize(vec3f(-V.x + cos(an) * 0.9, 0.2 + 1.2 * g2 + 0.3 * sin(age * 30.0 + g * 9.0), -V.z + sin(an) * 0.9)), 2.0);
    let sky = envAt(normalize(vec3f(V.x * 0.4, 1.0, V.z * 0.4)), 4.0);
    let vary = 0.5 + 2.5 * pow(hs(id * 7u + 3u), 2.0);
    let up = probeAmbient(U.o.xyz, vec3f(0.0, 1.0, 0.0)).rgb;
    let fl = up * vec3f(0.47, 0.5, 0.49);
    let env = mix(look, sky, 0.3); let rel = clamp(luma(env) / (luma(sky) + 1e-3), 0.4, 2.0);
    var col = mix(fl, env / (luma(env) + 1e-3) * luma(fl), 0.35) * vary * rel * U.k0.z;
    let cov = min(1.0, pow(r / R, mix(0.8, 0.5, far))) / (1.0 + 0.25 * L / R);
    o.c = vec4f(col, cov * smoothstep(0.0, 0.015, y) * U.k1.w);
    o.s = vec4f(0.0, saturate(r / px / 2.5) * (1.0 - saturate(L / R * 0.5)), g, 0.0);
    o.h = vec4f(fl * 1.5, 0.0);
    o.g = vec4f(ax, L / R, 0.0);
    return o;
  }
  let j = (U.r.x + ii / ${SUBS}u) % U.r.w; let m = ii % ${SUBS}u; let b = j * 24u;
  let age = fract((U.o.w - TR[b]) / U.ax.z + 1.0) * U.ax.z; let life = TR[b + 1u];
  if (age >= life || hs(j * 11u) > U.k0.w) { return o; }
  let id = j * 4u + m; let r1 = hs(id * 3u); let r2 = hs(id * 3u + 1u); let r3 = hs(id * 3u + 2u);
  let own = select(life, life * (0.5 + 0.5 * r3), m > 0u); if (age >= own) { return o; }
  let u = age / life; let f = u * 5.0; let k = min(u32(f), 4u);
  var p = mix(key(b, k), key(b, k + 1u), f - f32(k));
  var r = clamp(0.0018 + (TR[b + 2u] - 0.001) * 0.7, 0.0018, 0.0065) * U.k1.x;
  if (m > 0u) {
    let an = r1 * 6.2832; let rc = r * (0.45 + 0.35 * r2); let d = (r + rc) * 0.95;
    p += vec3f(cos(an) * d, 0.0, sin(an) * d); r = rc;
  }
  let rl = length(p.xz);
  let fade = smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(own - 0.04, own, age)) * (1.0 - smoothstep(0.08, 0.14, rl));
  if (fade <= 0.01) { return o; }
  let boil = exp(-rl * rl / 0.004) * sin(3.14159 * min(age / 0.3, 1.0));
  let lift = (max(p.y, 0.0) * 1.5 + 0.012 * boil * (0.4 + hs(j))) * U.k1.y;
  let W = U.o.xyz + toW(vec3f(p.x, 0.002 + lift + r * 0.3, p.z));
  let z = -(F.view * vec4f(W, 1.0)).z; if (z < 0.1) { return o; }
  let px = z / (F.proj[1][1] * F.viewport.y * 0.5); let far = farAt(z);
  let R = max(r, px * 0.8);
  let camR = vec3f(F.view[0].x, F.view[1].x, F.view[2].x); let camU = vec3f(F.view[0].y, F.view[1].y, F.view[2].y);
  o.pos = F.viewProj * vec4f(W + camR * q.x * R + camU * q.y * R * 0.85 + V * 0.015, 1.0);
  let amb = probeAmbient(U.o.xyz, vec3f(0.0, 1.0, 0.0)).rgb;
  let l = amb * vec3f(0.47, 0.5, 0.49); let li = l / (1.0 + luma(l) * 0.08);
  o.c = vec4f(li * (0.8 + 0.4 * r3), min(1.0, pow(r / R, mix(1.3, 0.9, far))) * fade * U.k1.w);
  o.s = vec4f(1.0, saturate(r / px / 3.0), r2, 0.0);
  o.h = vec4f(li * 1.6, 0.0);
  o.g = vec4f(0.0, 1.0, 0.0, 0.0);
  return o;
}

@fragment fn fs(i: VO) -> FO {
  let d2 = dot(i.q, i.q); if (d2 > 1.0) { discard; } let d = sqrt(d2);
  let edge = 1.0 - smoothstep(0.65, 1.0, d);
  let hq = i.q - vec2f(-0.3, 0.35); let hl = exp(-dot(hq, hq) * 16.0);
  let ring = smoothstep(0.4, 0.9, d);
  var o: FO; var a: f32;
  if (i.s.x < 0.5) {
    let uv = i.pos.xy * F.viewport.zw;
    let back = textureSampleLevel(bg, linSamp, uv - vec2f(i.q.x, -i.q.y) * 0.02, 2.0).rgb;
    let crisp = i.s.y;
    let soft = (1.0 - d2 * d2) * 0.75;
    let body = mix(soft, (0.3 + 0.6 * ring) * edge, crisp);
    a = saturate(i.c.a * body);
    let col = mix(i.c.rgb, mix(back * 0.8, i.c.rgb, 0.5 + 0.4 * ring), crisp);
    let g = hl * i.c.a * crisp * 0.8;
    o.c = vec4f(col * a + i.h.rgb * g, a * mix(0.6, 0.8, crisp));
  } else {
    let crisp = i.s.y;
    let shell = (0.3 + ring * (0.45 + 0.5 * saturate(i.q.y * 0.7 + 0.4))) * edge;
    a = saturate(i.c.a * mix((1.0 - d2) * 0.5, shell, crisp));
    let g = hl * i.c.a * crisp * 0.7;
    o.c = vec4f(i.c.rgb * a + i.h.rgb * g, a * 0.7);
  }
  o.m = vec4f(saturate(a * 1.8) * U.k2.y);
  return o;
}`;

export class Churn {
  constructor(r, host, at, dir) {
    this.r = r;
    this.d = r.device;
    this.host = host;
    this.at = at;
    this.dir = dir;
    const t = r.opts.tune || {};
    this.tune = { ...CHURN_TUNE };
    for (const n in this.tune) if (t['wsc_' + n] !== undefined) this.tune[n] = +t['wsc_' + n];
    const d = this.d,
      st = { buffer: { type: 'read-only-storage' } };
    this.bl = d.createBindGroupLayout({
      entries: [{ buffer: {} }, st, st, { texture: { viewDimension: '2d-array' } }, { texture: {} }].map(
        (e, binding) => ({ binding, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, ...e }),
      ),
    });
    const m = shader(d, COMMON_WGSL + CODE, 'wtrChurn');
    const MAXB = {
      color: { srcFactor: 'one', dstFactor: 'one', operation: 'max' },
      alpha: { srcFactor: 'one', dstFactor: 'one', operation: 'max' },
    };
    this.ready = Promise.all([
      loadChurn(),
      d.createRenderPipelineAsync({
        label: 'wtrChurn',
        layout: d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, this.bl] }),
        vertex: { module: m, entryPoint: 'vs' },
        fragment: {
          module: m,
          entryPoint: 'fs',
          targets: [
            { format: 'rgba16float', blend: OVER },
            { format: 'r8unorm', blend: MAXB },
          ],
        },
        primitive: { topology: 'triangle-list' },
        depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'greater' },
      }),
    ])
      .then(([D, p]) => {
        this.D = D;
        this.pipe = p;
        this.U = new ArrayBuffer(96);
        this.uf = new Float32Array(this.U);
        this.uu = new Uint32Array(this.U);
        this.ub = ubuf(d, 96);
        this.tb = buffer(d, D.T, GPUBufferUsage.STORAGE);
        this.eb = buffer(d, D.E, GPUBufferUsage.STORAGE);
        this.ft = tex(d, D.FN, D.FN, 'rgba8unorm', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST, {
          depth: D.NF,
          dimension: '3d',
          label: 'wtrFlow',
        });
        d.queue.writeTexture({ texture: this.ft }, D.fld, { bytesPerRow: D.FN * 4, rowsPerImage: D.FN }, [
          D.FN,
          D.FN,
          D.NF,
        ]);
        if (r.ext?.some((e) => e.binding === 29)) r.setExt(29, this.ft.createView());
      })
      .catch((e) => console.error('error wtrChurn: ' + (e.message || e)));
    r.post.ready = Promise.all([r.post.ready, this.ready]);
  }
  draw(enc) {
    const r = this.r,
      h = this.host,
      D = this.D;
    if (!D || !h.probe || !h.mask || !h.sc || !h.drawn) return;
    const K = this.tune,
      t = ((r.frameData[139] % D.loop) + D.loop) % D.loop;
    const [s0, n0] = liveRange(D.T, D.N, 24, 0, t, D.life, D.loop),
      [s1, n1] = liveRange(D.E, D.NS, 8, 3, t, D.el, D.loop);
    if (!n0 && !n1) return;
    this.uf.set([
      ...this.at,
      t,
      this.dir[0],
      this.dir[1],
      D.loop,
      0,
      K.spray,
      K.drop,
      K.glint,
      K.bubbles,
      K.size,
      K.heave,
      0,
      K.alpha,
    ]);
    this.uu.set([s0, n0, s1, Math.max(1, D.N)], 16);
    this.uf.set([Math.max(1, D.NS), K.react, 0, 0], 20);
    this.d.queue.writeBuffer(this.ub, 0, this.U);
    if (this.src !== r.sceneCopy.colorView) {
      this.src = r.sceneCopy.colorView;
      this.bg = this.d.createBindGroup({
        layout: this.bl,
        entries: [{ buffer: this.ub }, { buffer: this.tb }, { buffer: this.eb }, h.probe.cv, r.sceneCopy.colorView].map(
          (resource, binding) => ({ binding, resource }),
        ),
      });
    }
    const p = enc.beginRenderPass({
      colorAttachments: [
        { view: r.post.lit.v, loadOp: 'load', storeOp: 'store' },
        { view: h.mask.v, loadOp: 'load', storeOp: 'store' },
      ],
      depthStencilAttachment: { view: r.dview, depthReadOnly: true },
    });
    p.setPipeline(this.pipe);
    p.setBindGroup(0, r.frameBG);
    p.setBindGroup(1, this.bg);
    p.draw(6, n0 * SUBS + n1);
    p.end();
  }
  dispose() {
    for (const b of [this.ub, this.tb, this.eb, this.ft]) b?.destroy();
    this.D = null;
  }
}
