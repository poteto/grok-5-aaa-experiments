import { COMMON_WGSL } from '../../../engine/common.js';
import { shader, uniformBuffer } from '../../../engine/gpu.js';

export const LS = { NC: 48, WN: 256, WSIZE: 56, NN: 128, NSIZE: 8, GN: 96, GH: [0.25, 0.8, 1.8, 3.6] };
const f = (v) => (+v).toFixed(5);

export const LS_READ = /* wgsl */ `
// x sun leaving the snow in units of the sun's irradiance, y height of the snow, z visibility, w 1 inside
fn lsTap(t: texture_2d<f32>, s: sampler, p: vec2f, near: vec4f, wide: vec4f) -> vec4f {
  let dim = vec2f(${f(LS.WN + LS.NN)}, ${f(LS.WN)});
  let a = (p - near.xy) / near.z;
  if (all(a > vec2f(0.01)) && all(a < vec2f(0.99))) { return textureSampleLevel(t, s, (a * ${f(LS.NN)} + vec2f(${f(LS.WN)}, 0.0)) / dim, 0.0); }
  let b = clamp((p - wide.xy) / wide.z, vec2f(0.5 / ${f(LS.WN)}), vec2f(1.0 - 0.5 / ${f(LS.WN)}));
  return textureSampleLevel(t, s, b * ${f(LS.WN)} / dim, 0.0);
}
`;

const has = (n) => new RegExp(`fn\\s+${n}\\s*\\(`).test(COMMON_WGSL);
export const farLand = has('flLandF') && has('flOn');
function lookup() {
  if (has('flSunVisW')) return 'flSunVisW(p, rad)';
  if (has('flSunVisCheap')) return 'flSunVisCheap(p)';
  return 'sunShadowCheap(p)';
}

export function createLiveSun(r) {
  const dev = r.device,
    C = GPUShaderStage.COMPUTE;
  const code =
    COMMON_WGSL +
    /* wgsl */ `
@group(1) @binding(0) var<uniform> LW: array<vec4f, ${5 + LS.NC}>;   // near, wide, height field, deformation field, params, capsules of the body
@group(1) @binding(1) var lsH: texture_2d<f32>;
@group(1) @binding(2) var lsA: texture_2d<f32>;
@group(1) @binding(3) var lsB: texture_2d<f32>;
@group(1) @binding(4) var lsOut: texture_storage_2d<rgba16float, write>;
fn lsBase(p: vec2f) -> f32 {
  let q = (p - LW[2].xy) * LW[2].z + 0.5;
  ${has('flLandF') && has('flOn') ? '// beyond the near heights, for free cameras, the land of the light\n  if (LW[4].y > 0.0 && flOn() > 0.0 && any(abs(q - 0.5) > vec2f(0.49))) { return flLandF(p).x; }' : ''}
  return textureSampleLevel(lsH, linearSmp, q, 0.0).r;
}
fn lsVis(p: vec3f, rad: f32) -> f32 { return saturate(${lookup()}); }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g0: vec3u) {
  let g = vec3u(g0.x + select(0u, ${LS.WN}u, LW[4].w > 0.5), g0.y, 0u);
  let nearW = g.x >= ${LS.WN}u;
  if (nearW && g.y >= ${LS.NN}u) {
    // sun reaching each capsule of the body, looked up just clear of it on the sunward side
    let i = g.x - ${LS.WN}u;
    if (g.y == ${LS.NN}u && i < ${LS.NC}u) {
      let c = LW[5u + i]; var v = 0.0;
      if (c.w > 0.0) { for (var k = 0; k < 3; k++) { v += lsVis(c.xyz + frame.sunDir.xyz * (c.w + 0.6) + vec3f(0.0, (f32(k) - 1.0) * c.w * 0.6, 0.0), 0.05) / 3.0; } }
      textureStore(lsOut, g.xy, vec4f(v, 0.0, v, 1.0));
    }
    return;
  }
  let W = select(LW[1], LW[0], nearW);
  let c = vec2f(f32(g.x - select(0u, ${LS.WN}u, nearW)), f32(g.y));
  let xz = W.xy + (c + 0.5) * W.w;
  let e = max(W.w, 0.08);
  var h = lsBase(xz);
  var gr = vec2f(lsBase(xz + vec2f(e, 0.0)) - lsBase(xz - vec2f(e, 0.0)), lsBase(xz + vec2f(0.0, e)) - lsBase(xz - vec2f(0.0, e))) / (2.0 * e);
  var own = 1.0;
  let q = (xz - LW[3].xy) * LW[3].zw;
  if (nearW && all(q > vec2f(0.0)) && all(q < vec2f(1.0))) {
    h += textureSampleLevel(lsA, linearSmp, q, 2.5).r;
    let b = textureSampleLevel(lsB, linearSmp, q, 2.5); gr += b.xy; own = b.z;
  }
  let n = normalize(vec3f(-gr.x, 1.0, -gr.y));
  let L = frame.sunDir.xyz;
  // the response the ground is shaded with
  let cs = dot(n, L);
  var inc = 0.6 * max(cs, 0.0) + 0.4 * max((cs + 0.3) / 1.3, 0.0) * smoothstep(-0.03, 0.08, cs);
  let cap = LW[4].x * 1.15; if (inc > cap) { inc = cap * exp2(1.8 * tanh(log2(inc / cap) / 1.8)); }
  inc *= 1.06;
  var v = 0.0;
  if (inc > 0.0) {
    let o = W.w * 0.3;
    for (var i = 0; i < 2; i++) {
      let s = f32(i) * 2.0 - 1.0;
      v += 0.5 * lsVis(vec3f(xz.x + o * s, h + 0.04 + W.w * 0.15, xz.y - o * s * 0.6), W.w * 0.25);
    }
  }
  textureStore(lsOut, g.xy, vec4f(v * inc * own, h, v, 1.0));
}`;
  const lay = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: C, buffer: {} },
      ...[1, 2, 3].map((binding) => ({ binding, visibility: C, texture: {} })),
      { binding: 4, visibility: C, storageTexture: { format: 'rgba16float' } },
    ],
  });
  const pipe = dev.createComputePipeline({
    label: 'traceLiveSun',
    layout: dev.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, lay] }),
    compute: { module: shader(dev, code, 'traceLiveSun'), entryPoint: 'main' },
  });
  const tex = dev.createTexture({
    label: 'tLiveSun',
    size: [LS.WN + LS.NN, LS.WN],
    format: 'rgba16float',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_SRC,
  });
  const view = tex.createView(),
    U = new Float32Array(20 + LS.NC * 4),
    ub = uniformBuffer(dev, U.byteLength, 'traceLiveU');
  let bg = null;
  const win = (x, z, size, n) => {
    const cell = size / n,
      s = cell * 8;
    return [Math.round(x / s) * s - size / 2, Math.round(z / s) * s - size / 2, size, cell];
  };
  return {
    tex,
    view,
    bytes: (LS.WN + LS.NN) * LS.WN * 8,
    near: [0, 0, 1, 1],
    wide: [0, 0, 1, 1],
    bind(h, a, b, nh, df, fi) {
      U.set([...nh, ...df, fi, 0, 0, 0], 8);
      bg = dev.createBindGroup({
        layout: lay,
        entries: [{ buffer: ub }, h, a, b, view].map((resource, binding) => ({ binding, resource })),
      });
    },
    place(x, z, wx, wz, far = 0) {
      U[17] = far;
      this.near = win(x, z, LS.NSIZE, LS.NN);
      this.wide = win(wx, wz, LS.WSIZE, LS.WN);
    },
    cap(i, x, y, z, r) {
      const o = 20 + i * 4;
      U[o] = x;
      U[o + 1] = y;
      U[o + 2] = z;
      U[o + 3] = r;
    },
    encode(enc) {
      U.set([...this.near, ...this.wide], 0);
      U[19] = this.hold ? 1 : 0;
      this.spFar = U[17];
      dev.queue.writeBuffer(ub, 0, U);
      const cp = enc.beginComputePass({ label: 'traceLiveSun' });
      if (cp.__spq) {
        cp.end();
        return true;
      }
      cp.setPipeline(pipe);
      cp.setBindGroup(0, r.frameBG);
      cp.setBindGroup(1, bg);
      if (this.hold) cp.dispatchWorkgroups(LS.NN / 8, LS.NN / 8 + 1);
      else cp.dispatchWorkgroups((LS.WN + LS.NN) / 8, LS.WN / 8);
      cp.end();
      return false;
    },
  };
}

export const SKY = { sky: [0.1, 0.5, 0, 0.4], lift: 30, width: 0.25, swing: 25 };

const KEY_HUE = [0.8242 / 0.65, 0.6397 / 0.65, 0.5695 / 0.65];

export function skyDesign(L, B = {}) {
  const num = (v, d, a, b) => (Number.isFinite(+v) && v !== null ? Math.min(Math.max(+v, a), b) : d);
  let w =
    Array.isArray(B.sky) && B.sky.length === 4 && B.sky.every((v) => Number.isFinite(+v) && +v >= 0)
      ? B.sky.map(Number)
      : SKY.sky;
  let sum = w.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) {
    w = SKY.sky;
    sum = 1;
  }
  const lift = num(B.lift, SKY.lift, 3, 85),
    width = num(B.width, SKY.width, 0.04, 2),
    swing = num(B.swing, SKY.swing, -180, 180);
  const el = (lift * Math.PI) / 180,
    az = Math.atan2(L[2], L[0]) + (swing * Math.PI) / 180;
  const K = [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
  const E = [0, 0, 0, 0],
    NY = 48,
    NA = 96;
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NA; i++) {
      const y = (j + 0.5) / NY,
        a = ((i + 0.5) / NA) * 2 * Math.PI,
        r = Math.sqrt(1 - y * y),
        q = (y * 2) / (NY * NA);
      const c = r * Math.cos(a) * K[0] + y * K[1] + r * Math.sin(a) * K[2];
      E[0] += q;
      E[1] += q * (0.25 + 1.5 * y);
      E[2] += q * (0.3 + 2 * Math.exp(-y / 0.2));
      E[3] += q * Math.exp((c - 1) / width);
    }
  const ks = w[3] / sum;
  return {
    w: w.map((v, k) => v / sum / Math.max(E[k], 1e-6)),
    K: [...K, width],
    share: ks,
    hue: KEY_HUE.map((h) => Math.min(ks * h, 0.95)),
  };
}

export async function findBold(world) {
  const L = world.light || {},
    g = L.gi || {};
  const pick = (o) =>
    o && typeof o === 'object' ? o.BOLD || o.bold || (Array.isArray(o.sky) && 'lift' in o ? o : null) : null;
  const here = pick(g) || pick(g.K) || pick(g.shared) || pick(L) || pick(world) || pick(globalThis);
  if (here) return here;
  for (const name of ['../gi.js', '../compose.js', '../remap.js', '../api.js']) {
    try {
      const url = new URL(name, import.meta.url),
        src = await (await fetch(url)).text();
      const m = /['"]([^'"]*boldplace[^'"]*)['"]/.exec(src);
      if (m) {
        const b = pick(await import(new URL(m[1], url).href));
        if (b) return b;
      }
      if (/\bBOLD\b/.test(src)) {
        const b = pick(await import(url.href));
        if (b) return b;
      }
    } catch {}
  }
  return null;
}
