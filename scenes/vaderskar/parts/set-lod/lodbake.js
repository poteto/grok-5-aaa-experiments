import { f, v2, chartWGSL, detailWGSL, SLOPE_WGSL } from './lodwgsl.js';

const FULL = `@vertex fn fvs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0); }`;

export function makeBaker(device) {
  const cache = new Map();
  const mod = (code) => device.createShaderModule({ code });
  const compute = (code, entry = 'main') => {
    const k = entry + code;
    if (!cache.has(k))
      cache.set(
        k,
        device.createComputePipelineAsync({ layout: 'auto', compute: { module: mod(code), entryPoint: entry } }),
      );
    return cache.get(k);
  };
  const render = (code, formats) => {
    const k = 'r' + formats + code;
    if (!cache.has(k)) {
      const m = mod(FULL + code);
      cache.set(
        k,
        device.createRenderPipelineAsync({
          layout: 'auto',
          vertex: { module: m, entryPoint: 'fvs' },
          fragment: { module: m, entryPoint: 'main', targets: formats.map((format) => ({ format })) },
        }),
      );
    }
    return cache.get(k);
  };
  const group = (pipe, list) =>
    device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: list
        .map((r, binding) => r && { binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })
        .filter(Boolean),
    });
  const submit = (fn) => {
    const e = device.createCommandEncoder();
    fn(e);
    device.queue.submit([e.finish()]);
  };
  return {
    vkWarm(...codes) {
      for (const k of codes) compute(k).catch(() => {});
    },
    async run(code, list, x, y, z = 1, entry) {
      const p = await compute(code, entry),
        g = group(p, list);
      submit((e) => {
        const c = e.beginComputePass();
        c.setPipeline(p);
        c.setBindGroup(0, g);
        c.dispatchWorkgroups(Math.ceil(x / 8), Math.ceil(y / 8), z);
        c.end();
      });
    },
    async draw(code, list, targets) {
      const p = await render(
          code,
          targets.map((t) => t.format),
        ),
        g = group(p, list);
      submit((e) => {
        const r = e.beginRenderPass({
          colorAttachments: targets.map((t) => ({
            view: t.view,
            loadOp: 'clear',
            storeOp: 'store',
            clearValue: [0, 0, 0, 0],
          })),
        });
        r.setPipeline(p);
        r.setBindGroup(0, g);
        r.draw(3);
        r.end();
      });
    },
  };
}

const COMMON = `
fn lHorizon(dh: f32, r: f32) -> f32 { return max(dh, 0.0) / sqrt(dh * dh + r * r); }`;

export function tileBake(t, n, sun) {
  const rot = t.rot || 0,
    cs = t.size / n,
    sh = Math.hypot(sun[0], sun[2]) || 1;
  return `${COMMON}${SLOPE_WGSL}
@group(0) @binding(0) var<storage, read> D: array<vec2f>;
const N = ${n}; const CS = ${f(cs)};
const TR = ${v2([Math.cos(rot), Math.sin(rot)])}; const TF = ${v2([-Math.sin(rot), Math.cos(rot)])};
fn wr(i: vec2i) -> i32 { let q = ((i % N) + N) % N; return q.y * N + q.x; }
fn at(i: vec2i) -> f32 { return D[wr(i)].x; }
fn bil(p: vec2f) -> f32 {
  let i = vec2i(floor(p)); let t = fract(p);
  return mix(mix(at(i), at(i + vec2i(1, 0)), t.x), mix(at(i + vec2i(0, 1)), at(i + vec2i(1, 1)), t.x), t.y);
}
struct O { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn main(@builtin(position) fc: vec4f) -> O {
  let i = vec2i(fc.xy); let h = at(i);
  let g = vec2f(at(i + vec2i(1, 0)) - at(i - vec2i(1, 0)), at(i + vec2i(0, 1)) - at(i - vec2i(0, 1))) / (2.0 * CS);
  let reach = ${f(Math.min(0.06, t.size * 0.2))};
  var occ = 0.0;
  for (var a = 0; a < 8; a++) {
    let an = (f32(a) + 0.5) * 0.785398; let dir = vec2f(cos(an), sin(an)); var mx = 0.0; var r = CS;
    for (var k = 0; k < 10; k++) {
      if (r > reach) { break; }
      mx = max(mx, lHorizon(bil(vec2f(i) + dir * (r / CS)) - h, r)); r *= 1.5;
    }
    occ += mx * mx;
  }
  let sw = normalize(${v2([sun[0] + 1e-6, sun[2]])}); let sd = vec2f(dot(sw, TR), dot(sw, TF)); let rise = ${f(Math.max(sun[1], 0.05) / sh)};
  var vis = 1.0; var r = CS;
  for (var k = 0; k < 24; k++) {
    if (r > ${f(Math.min(0.1, t.size * 0.3))}) { break; }
    let dh = bil(vec2f(i) + sd * (r / CS)) - h - r * rise;
    vis = min(vis, clamp(0.5 - dh / (r * 0.1 + CS * 0.25), 0.0, 1.0)); r = r * 1.2 + CS * 0.25;
  }
  let ao = 1.0 - occ / 8.0; let tone = 1.0 + (D[wr(i)].y * 255.0 - 128.0) / 256.0;
  return O(vec4f(lEnc(TR * g.x + TF * g.y), ao, vis), vec4f(h, tone, ao, vis));
}`;
}

export function fieldBake(c, s, rect, sun, base, o) {
  const W = s.w,
    H = s.h,
    sh = Math.hypot(sun[0], sun[2]) || 1;
  return `${chartWGSL(c)}${SLOPE_WGSL}${COMMON}${base.code}
@group(0) @binding(0) var<storage, read> D: array<f32>;
@group(0) @binding(1) var<storage, read> OC: array<f32>;
@group(0) @binding(2) var<storage, read> lB: array<vec4u>;
const W = ${W}; const H = ${H};
fn ix(i: vec2i) -> i32 { let q = clamp(i, vec2i(0), vec2i(W - 1, H - 1)); return q.y * W + q.x; }
fn at(i: vec2i) -> f32 { return D[ix(i)]; }
fn ao_(i: vec2i) -> f32 { let k = ix(i); return D[k] + OC[k]; }
fn bil(p: vec2f) -> f32 {
  let i = vec2i(floor(p)); let t = fract(p);
  return mix(mix(ao_(i), ao_(i + vec2i(1, 0)), t.x), mix(ao_(i + vec2i(0, 1)), ao_(i + vec2i(1, 1)), t.x), t.y);
}
@fragment fn main(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let i = vec2i(fc.xy);
  let g0 = ${v2(rect)} + vec2f(i) * ${v2([(rect[2] - rect[0]) / (W - 1), (rect[3] - rect[1]) / (H - 1)])};
  let cs = lCell(g0);
  let h = at(i);
  var g = vec2f(at(i + vec2i(1, 0)) - at(i - vec2i(1, 0)), at(i + vec2i(0, 1)) - at(i - vec2i(0, 1))) / (2.0 * cs);
  let gl = length(g);
  if (gl > 0.5) {
    let R = 2;
    let a00 = at(i + vec2i(-R, -R)); let a10 = at(i + vec2i(0, -R)); let a20 = at(i + vec2i(R, -R));
    let a01 = at(i + vec2i(-R, 0)); let a21 = at(i + vec2i(R, 0));
    let a02 = at(i + vec2i(-R, R)); let a12 = at(i + vec2i(0, R)); let a22 = at(i + vec2i(R, R));
    let gw = vec2f((a20 + 2.0 * a21 + a22) - (a00 + 2.0 * a01 + a02), (a02 + 2.0 * a12 + a22) - (a00 + 2.0 * a10 + a20)) / (16.0 * cs);
    g = mix(g, gw, smoothstep(0.5, 1.5, gl));
  }
  let c0 = max(min(cs.x, cs.y), 0.0015);
  let ho = h;
  var occ = 0.0;
  let reach = ${f(o.aoReach)};
  for (var a = 0; a < 8; a++) {
    let an = (f32(a) + 0.5) * 0.785398; let dir = vec2f(cos(an), sin(an)) / cs; var mx = 0.0; var r = c0 * 1.25;
    for (var k = 0; k < 12; k++) {
      if (r > reach) { break; }
      let fall = 1.0 - smoothstep(reach * 0.5, reach, r);
      mx = max(mx, lHorizon((bil(vec2f(i) + dir * r) - ho) * fall, r)); r *= ${f(Math.max(1.25, Math.pow(o.aoReach / Math.max(o.c0, 0.0015), 1 / 11)))};
    }
    occ += mx * mx;
  }
  let sw = normalize(${v2([sun[0] + 1e-6, sun[2]])}); let sd = vec2f(dot(sw, LR), dot(sw, LF));
  let bn = lBaseN(g0);
  let rise0 = ${f(Math.max(sun[1], 0.05) / sh)};
  let rise = clamp(rise0 + dot(bn.xz, sw) / max(bn.y, 0.3), 0.12, 3.0);
  var vis = 1.0; var r = c0;
  let sreach = ${f(o.sunReach)};
  for (var k = 0; k < 32; k++) {
    if (r > sreach || r * rise > ${f(o.amp * 2 + 0.02)}) { break; }
    let dh = bil(vec2f(i) + sd * r / cs) - ho - r * rise;
    vis = min(vis, clamp(0.5 - dh / (r * 0.07 + c0 * 0.35), 0.0, 1.0));
    r = r * 1.13 + c0 * 0.35;
  }
  return vec4f(lEnc(LR * g.x + LF * g.y), 1.0 - occ / 8.0, vis);
}`;
}

export function latticeBake(c, s, rect, L, det, DN) {
  const kx = (s.w - 1) / (rect[2] - rect[0]),
    ky = (s.h - 1) / (rect[3] - rect[1]);
  const tx = Math.min(4, Math.max(1, Math.round(kx / L.fx))),
    ty = Math.min(4, Math.max(1, Math.round(ky / L.fy)));
  return `${chartWGSL(c)}${detailWGSL(det, DN)}
@group(0) @binding(0) var<storage, read> D: array<f32>;
@group(0) @binding(1) var<storage, read> M: array<u32>;
@group(0) @binding(2) var<storage, read_write> P: array<f32>;
@group(0) @binding(3) var DT: texture_2d_array<f32>;
@group(0) @binding(4) var SM: sampler;
const W = ${s.w}; const H = ${s.h};
fn ix(i: vec2i) -> i32 { let q = clamp(i, vec2i(0), vec2i(W - 1, H - 1)); return q.y * W + q.x; }
fn bil(p: vec2f) -> f32 {
  let i = vec2i(floor(p)); let t = fract(p);
  return mix(mix(D[ix(i)], D[ix(i + vec2i(1, 0))], t.x), mix(D[ix(i + vec2i(0, 1))], D[ix(i + vec2i(1, 1))], t.x), t.y);
}
fn bilM(p: vec2f) -> vec4f {
  let i = vec2i(floor(p)); let t = fract(p);
  return mix(mix(unpack4x8unorm(M[ix(i)]), unpack4x8unorm(M[ix(i + vec2i(1, 0))]), t.x), mix(unpack4x8unorm(M[ix(i + vec2i(0, 1))]), unpack4x8unorm(M[ix(i + vec2i(1, 1))]), t.x), t.y);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x > ${L.lw}u || id.y > ${L.lh}u) { return; }
  let st = ${v2([1 / L.fx, 1 / L.fy])};
  let g = ${v2(L.org)} + vec2f(id.xy) * st;
  let q = (g - ${v2(rect)}) * ${v2([kx, ky])};
  var h = 0.0;
  if (all(q >= vec2f(-0.01)) && all(q <= ${v2([s.w - 0.99, s.h - 0.99])})) {
    for (var b = 0; b < ${ty}; b++) { for (var a = 0; a < ${tx}; a++) {
      let o = (vec2f(f32(a), f32(b)) + 0.5) / vec2f(${tx}.0, ${ty}.0) - 0.5;
      h += bil(q + o * st * ${v2([kx, ky])});
    } }
    h /= ${tx * ty}.0;
    let cs = lCell(g) * st; let sp = max(cs.x, cs.y);
    let wts = bilM(q).gba; let p = lWorld(g);
    let edge = min(min(q.x, q.y), min(${f(s.w - 1)} - q.x, ${f(s.h - 1)} - q.y));
    let ef = smoothstep(0.0, ${f(L.edge)}, edge);
    for (var i = 0; i < 3; i++) {
      let w = wts[i] * ef;
      if (i < LND && w > 0.002) {
        let lod = log2(sp / lDTex(i));
        h += textureSampleLevel(DT, SM, lDUV(p, i), i, max(lod, 0.0)).x * w * (1.0 - smoothstep(${f(Math.log2(DN) - 4)}, ${f(Math.log2(DN) - 2)}, lod));
      }
    }
  }
  P[id.y * ${L.lw + 1}u + id.x] = h;
}`;
}

export const downBake = `
struct Q { so: u32, sw: u32, sh: u32, dof: u32, dw: u32, dh: u32, p0: u32, p1: u32 };
@group(0) @binding(0) var<uniform> q: Q;
@group(0) @binding(1) var<storage, read_write> P: array<f32>;
fn at(x: i32, y: i32) -> f32 {
  return P[q.so + u32(clamp(y, 0, i32(q.sh))) * (q.sw + 1u) + u32(clamp(x, 0, i32(q.sw)))];
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) {
  if (id.x > q.dw || id.y > q.dh) { return; }
  let x = i32(id.x) * 2; let y = i32(id.y) * 2;
  var s = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) { s += at(x + i, y + j) * f32((2 - abs(i)) * (2 - abs(j))); }
  }
  P[q.dof + id.y * (q.dw + 1u) + id.x] = s / 16.0;
}`;

export const packBake = `
@group(0) @binding(0) var<storage, read> P: array<f32>;
@group(0) @binding(1) var<storage, read_write> O: array<u32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u, @builtin(num_workgroups) nw: vec3u) {
  let i = id.y * nw.x * 8u + id.x; if (i >= arrayLength(&O)) { return; }
  let n = arrayLength(&P);
  O[i] = pack2x16float(vec2f(P[min(i * 2u, n - 1u)], P[min(i * 2u + 1u, n - 1u)]));
}`;

export function surfWGSL(L) {
  return `
fn lOff(k: u32) -> vec2u { var T = array<vec2u, ${L.lv.length}>(${L.lv.map((l) => `vec2u(${l.off}u, ${l.w + 1}u)`).join(', ')}); return T[k]; }
fn lTap(k: u32, p: vec2u) -> f32 { let t = lOff(k); let q = p >> vec2u(k); return lD(t.x + q.y * t.y + q.x); }
fn lSurf(k: u32, p: vec2u) -> f32 {
  let s = 1u << k; let a = p & vec2u(~(s - 1u)); let r = p - a;
  if ((r.x | r.y) == 0u) { return lTap(k, a); }
  let t = vec2f(r) / f32(s);
  if (r.y == 0u) { return mix(lTap(k, a), lTap(k, a + vec2u(s, 0u)), t.x); }
  if (r.x == 0u) { return mix(lTap(k, a), lTap(k, a + vec2u(0u, s)), t.y); }
  let b = lTap(k, a + vec2u(s, 0u)); let c = lTap(k, a + vec2u(0u, s));
  if (r.x + r.y <= s) { let o = lTap(k, a); return o + (b - o) * t.x + (c - o) * t.y; }
  let o = lTap(k, a + vec2u(s, s)); return o + (c - o) * (1.0 - t.x) + (b - o) * (1.0 - t.y);
}`;
}

export function errBake(L) {
  const K = L.K,
    step = Math.max(1, Math.floor(Math.sqrt((L.cx * L.cy) / 256)));
  return `
@group(0) @binding(0) var<storage, read> P: array<f32>;
@group(0) @binding(1) var<storage, read_write> E: array<vec2f>;
fn lD(i: u32) -> f32 { return P[i]; }
${surfWGSL(L)}
var<workgroup> acc: array<vec2f, 64>;
@compute @workgroup_size(8, 8) fn main(@builtin(workgroup_id) wg: vec3u, @builtin(local_invocation_id) li: vec3u, @builtin(local_invocation_index) lx: u32) {
  let k = wg.z + 1u; var s = 0.0; var m = 0.0; var n = 0.0;
  for (var y = li.y * ${step}u; y < ${L.cy}u; y += ${8 * step}u) { for (var x = li.x * ${step}u; x < ${L.cx}u; x += ${8 * step}u) {
    let j = (x * 7u + y * 13u + li.x) % ${step}u;
    let p = min(vec2u(wg.x * ${L.cx}u + x + j, wg.y * ${L.cy}u + y + (j * 5u + li.y) % ${step}u), vec2u(${L.lw}u, ${L.lh}u));
    let e = abs(lTap(0u, p) - lSurf(k, p)); s += e * e; m = max(m, e); n += 1.0;
  } }
  acc[lx] = vec2f(s / max(n, 1.0), m);
  workgroupBarrier();
  if (lx == 0u) {
    var t = vec2f(0.0); for (var i = 0u; i < 64u; i++) { t = vec2f(t.x + acc[i].x, max(t.y, acc[i].y)); }
    E[(wg.y * ${L.ncx}u + wg.x) * ${K}u + wg.z] = vec2f(sqrt(t.x / 64.0), t.y);
  }
}`;
}
