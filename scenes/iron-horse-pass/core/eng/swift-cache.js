import { cullM, pairPlanes } from './open-spread-cull.js';
import { EASE as OPEN_EASE, weight as openWeight } from './open-speed-cache.js';
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
import { COMMON_WGSL } from '../common.js';
import { shotFor } from './onpath.js';

const NEAR = 0.25;
const STOP = { stop: true };
const KNOWN = ['terrain', 'forest', 'works', 'cover'];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const nrm = (a) => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const fovR = (c) => (Math.min(150, Math.max(1, c.fovY)) * Math.PI) / 180;
function mul(a, b) {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
function inv(m) {
  const a = [];
  for (let r = 0; r < 4; r++) {
    a.push([m[r], m[4 + r], m[8 + r], m[12 + r], 0, 0, 0, 0]);
    a[r][4 + r] = 1;
  }
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    const d = a[c][c] || 1e-30;
    for (let k = 0; k < 8; k++) a[c][k] /= d;
    for (let r = 0; r < 4; r++)
      if (r !== c) {
        const f = a[r][c];
        if (f) for (let k = 0; k < 8; k++) a[r][k] -= f * a[c][k];
      }
  }
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r][4 + c];
  return o;
}
function proj(f, asp, jx = 0, jy = 0) {
  return [f / asp, 0, 0, 0, 0, f, 0, 0, -jx, -jy, 0, -1, 0, 0, NEAR, 0];
}
function viewM(cam, o) {
  const e = sub(cam.position, o),
    z = nrm(sub(cam.position, cam.target));
  let x = cross([0, 1, 0], z);
  if (len(x) < 1e-5) x = cross([0, 0, 1], z);
  x = nrm(x);
  const y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1];
}
function planes(m) {
  const r = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const R = [r(0), r(1), r(2), r(3)];
  const c = (a, b, s) => {
    const p = a.map((v, i) => v + s * b[i]);
    const l = Math.hypot(p[0], p[1], p[2]) || 1;
    return p.map((v) => v / l);
  };
  return [c(R[3], R[0], 1), c(R[3], R[0], -1), c(R[3], R[1], 1), c(R[3], R[1], -1), c(R[3], R[2], -1)];
}
const xf = (m, v) => [0, 1, 2, 3].map((r) => m[r] * v[0] + m[4 + r] * v[1] + m[8 + r] * v[2] + m[12 + r] * v[3]);

const VS = `@vertex fn vsF(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u)); return vec4f(p * 2.0 - 1.0, 0.0, 1.0); }`;

const WU = `
struct An { toA: mat4x4f, fromA: mat4x4f, p: vec4f }; // p.x weight, p.y on, p.z parallax px, p.w 0 direct, 1 splatted, 2 same pixels
struct WU { a: array<An, 2>, toPrev: mat4x4f, res: vec4f, ares: vec4f, opt: vec4f, opt2: vec4f, opt3: vec4f, opt4: vec4f };
@group(1) @binding(0) var<uniform> wu: WU;
`;

const SPLAT =
  WU.replace('@group(1)', '@group(0)') +
  `
@group(0) @binding(1) var sD: texture_depth_2d;
@group(0) @binding(2) var<storage, read_write> zb: array<atomic<u32>>;
@group(0) @binding(3) var<uniform> which: vec4u;
fn put(p: vec2i, v: u32, o: u32) {
  if (p.x < 0 || p.y < 0 || p.x >= i32(wu.res.x) || p.y >= i32(wu.res.y)) { return; }
  atomicMax(&zb[o + u32(p.y) * u32(wu.res.x) + u32(p.x)], v);
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= u32(wu.ares.x) || g.y >= u32(wu.ares.y)) { return; }
  let d = textureLoad(sD, vec2i(g.xy), 0);
  if (d <= 0.0) { return; }
  let i = which.x;
  let uv = (vec2f(g.xy) + 0.5) * wu.ares.zw;
  let h = wu.a[i].fromA * vec4f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0, d, 1.0);
  if (h.w <= 1e-5) { return; }
  let n = h.xyz / h.w;
  if (n.z <= 0.0 || n.z >= 1.0) { return; }
  let p = vec2f(n.x * 0.5 + 0.5, 0.5 - n.y * 0.5) * wu.res.xy;
  let v = bitcast<u32>(n.z); let o = i * u32(wu.res.x * wu.res.y);
  // footprint grows when the surface comes nearer
  let mag = (1.0 / h.w) * wu.opt3.x;
  if (mag > 1.6) {
    let q = vec2i(floor(p));
    for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { put(q + vec2i(x, y), v, o); } }
  } else if (mag > 1.08) {
    let q = vec2i(floor(p - 0.5));
    put(q, v, o); put(q + vec2i(1, 0), v, o); put(q + vec2i(0, 1), v, o); put(q + vec2i(1, 1), v, o);
  } else { put(vec2i(floor(p)), v, o); }
}
`;

//
const KSHARE = /fn\s+x_cin_sun\s*\(/.test(COMMON_WGSL)
  ? 'let k0 = wu.opt2.x * st; let kc = k0 * x_cin_sun(p); let k = kc / max(kc + 1.0 - k0, 1e-4);'
  : 'let k = wu.opt2.x * st;';
const WARP =
  VS +
  WU +
  `
@group(1) @binding(1) var c0: texture_2d<f32>;
@group(1) @binding(2) var d0: texture_depth_2d;
@group(1) @binding(3) var c1: texture_2d<f32>;
@group(1) @binding(4) var d1: texture_depth_2d;
@group(1) @binding(5) var<storage, read> zb: array<u32>;

fn zat(i: i32, p: vec2i) -> f32 { let q = clamp(p, vec2i(0), vec2i(wu.res.xy) - 1); return bitcast<f32>(zb[u32(i) * u32(wu.res.x * wu.res.y) + u32(q.y) * u32(wu.res.x) + u32(q.x)]); }
fn cl(ip: vec2i) -> vec2i { return clamp(ip, vec2i(0), vec2i(wu.ares.xy) - 1); }
fn dep(i: i32, ip: vec2i) -> f32 { if (i == 0) { return textureLoad(d0, cl(ip), 0); } return textureLoad(d1, cl(ip), 0); }
fn colN(i: i32, ip: vec2i) -> vec4f { if (i == 0) { return textureLoad(c0, cl(ip), 0); } return textureLoad(c1, cl(ip), 0); }
fn col(i: i32, uv: vec2f) -> vec4f { if (i == 0) { return textureSampleLevel(c0, sLin, uv, 0.0); } return textureSampleLevel(c1, sLin, uv, 0.0); }
fn toUV(h: vec4f) -> vec2f { let n = h.xy / max(h.w, 1e-6); return vec2f(n.x * 0.5 + 0.5, 0.5 - n.y * 0.5); }
fn inb(uv: vec2f) -> bool { return all(uv >= vec2f(0.0)) && all(uv <= vec2f(1.0)); }
fn curD(b: vec4f, k: vec4f, da: f32) -> f32 { if (da <= 0.0) { return 0.0; } return clamp((da * b.w - b.z) / (k.z - da * k.w), 0.0, 1.0); }

// splatted depth with pinholes closed
fn zfill(i: i32, p: vec2i) -> f32 {
  let z = zat(i, p);
  let l = zat(i, p + vec2i(-1, 0)); let r = zat(i, p + vec2i(1, 0)); let u = zat(i, p + vec2i(0, -1)); let d = zat(i, p + vec2i(0, 1));
  let hx = min(l, r); let hy = min(u, d); let m = max(hx, hy);
  if (m > z * 1.15) { return m; }
  return z;
}

struct Hit { c: vec4f, d: f32, w: f32 };

fn fetch(i: i32, uv: vec2f, da: f32) -> vec4f {
  let p = uv * wu.ares.xy - 0.5; let q = vec2i(floor(p)); let f = p - floor(p);
  let z0 = dep(i, q); let z1 = dep(i, q + vec2i(1, 0)); let z2 = dep(i, q + vec2i(0, 1)); let z3 = dep(i, q + vec2i(1, 1));
  let zz = vec4f(z0, z1, z2, z3);
  let rel = abs(zz - da) / max(da, 1e-7);
  let tol = wu.opt.y;
  if (all(rel < vec4f(tol)) && all(zz > vec4f(0.0))) {
    if (wu.opt.x < 0.5) { return col(i, uv); }
    // Catmull-Rom, five taps, clamped to the core
    let tc = floor(p) + 0.5;
    let w0 = f * (-0.5 + f * (1.0 - 0.5 * f)); let w1 = 1.0 + f * f * (-2.5 + 1.5 * f); let w2 = f * (0.5 + f * (2.0 - 1.5 * f)); let w3 = f * f * (-0.5 + 0.5 * f);
    let w12 = w1 + w2; let a0 = (tc - 1.0) * wu.ares.zw; let a3 = (tc + 2.0) * wu.ares.zw; let a12 = (tc + w2 / w12) * wu.ares.zw;
    let ka = w12.x * w0.y; let kb = w0.x * w12.y; let kc = w12.x * w12.y; let kd = w3.x * w12.y; let ke = w12.x * w3.y;
    let r = (col(i, vec2f(a12.x, a0.y)) * ka + col(i, vec2f(a0.x, a12.y)) * kb + col(i, a12) * kc + col(i, vec2f(a3.x, a12.y)) * kd + col(i, vec2f(a12.x, a3.y)) * ke) / (ka + kb + kc + kd + ke);
    let A = colN(i, q); let B = colN(i, q + vec2i(1, 0)); let C = colN(i, q + vec2i(0, 1)); let E = colN(i, q + vec2i(1, 1));
    let lo = min(min(A, B), min(C, E)); let hi = max(max(A, B), max(C, E));
    return clamp(r, lo, hi);
  }
  var w = vec4f((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y) + 0.02;
  w *= select(vec4f(0.0), 1.0 / (1.0 + rel * rel / (tol * tol)), zz > vec4f(0.0));
  let s = w.x + w.y + w.z + w.w;
  if (s < 1e-6) { return colN(i, vec2i(floor(p + 0.5))); }
  return (colN(i, q) * w.x + colN(i, q + vec2i(1, 0)) * w.y + colN(i, q + vec2i(0, 1)) * w.z + colN(i, q + vec2i(1, 1)) * w.w) / s;
}

// w: 1 good, 0.5 guessed fill, 0 outside. d = 0 sky
fn look(i: i32, n: vec2f, ip: vec2i) -> Hit {
  if (wu.a[i].p.w > 1.5) {
    let q = ip + vec2i(wu.opt3.yz); let da = dep(i, q);
    if (da <= 0.0) { return Hit(vec4f(0.0), 0.0, 1.0); }
    return Hit(colN(i, q), da, 1.0);
  }
  let M = wu.a[i].toA; let b = M * vec4f(n, 0.0, 1.0); let k = M[2];
  var d: f32;
  if (wu.a[i].p.w < 0.5) {
    // negligible parallax: direct lookup
    let uv0 = toUV(b);
    if (!inb(uv0)) { return Hit(vec4f(0.0), 0.0, 0.0); }
    let da0 = dep(i, vec2i(uv0 * wu.ares.xy));
    d = curD(b, k, da0);
    let h = b + k * d; let uv = toUV(h);
    var da = dep(i, vec2i(uv * wu.ares.xy));
    if (da <= 0.0) { if (da0 <= 0.0) { return Hit(vec4f(0.0), 0.0, 1.0); } da = da0; }
    return Hit(fetch(i, uv, da), curD(b, k, da), 1.0);
  }
  d = zfill(i, ip);
  if (d > 0.0) {
    let h = b + k * d; let uv = toUV(h);
    return Hit(fetch(i, uv, h.z / h.w), d, 1.0);
  }
  // nothing landed here: sky, outside, or a disocclusion
  let uvF = toUV(b);
  if (!inb(uvF)) { return Hit(vec4f(0.0), 0.0, 0.0); }
  let daF = dep(i, vec2i(uvF * wu.ares.xy));
  if (daF <= 0.0) { return Hit(vec4f(0.0), 0.0, 1.0); }
  // guess: walk outward from the far end and take the farthest surface met nearby
  var best = daF; var buv = uvF;
  let dF = curD(b, k, daF);
  for (var s = 1; s <= 4; s++) {
    let dd = dF * (1.0 + 0.5 * f32(s)) ;
    let uv = toUV(b + k * dd); let da = dep(i, vec2i(uv * wu.ares.xy));
    if (da > 0.0 && da < best) { best = da; buv = uv; }
    if (da <= 0.0) { return Hit(vec4f(0.0), 0.0, 0.5); }
  }
  let g = curD(b, k, best);
  let uvg = toUV(b + k * g); let dag = dep(i, vec2i(uvg * wu.ares.xy));
  if (dag > 0.0 && dag <= best * 1.05) { buv = uvg; best = dag; }
  return Hit(fetch(i, buv, best), curD(b, k, best), 0.5);
}


struct WO { @location(0) c: vec4f, @location(1) v: vec2f, @builtin(frag_depth) d: f32 };
@fragment fn fs(@builtin(position) fc: vec4f) -> WO {
  let suv = fc.xy * wu.res.zw; let n = vec2f(suv.x * 2.0 - 1.0, 1.0 - suv.y * 2.0); let ip = vec2i(fc.xy);
  var H: Hit;
  if (wu.a[1].p.y < 0.5) { H = look(0, n, ip); }
  else if (wu.opt.z < 1.5) {
    // one lookup, chosen per pixel and frame; the resolve integrates the choice. The other anchor fills gaps.
    let pick = select(0, 1, ign(fc.xy + 17.0) < wu.a[1].p.x);
    H = look(pick, n, ip);
    if (H.w < 0.75) { let G = look(1 - pick, n, ip); if (G.w > H.w) { H = G; } }
  } else {
    let A = look(0, n, ip); let B = look(1, n, ip);
    if (A.w > B.w) { H = A; } else if (B.w > A.w) { H = B; }
    else if (A.d > 0.0 && B.d > 0.0 && abs(A.d - B.d) / max(A.d, B.d) < wu.opt.w) { H = Hit(mix(A.c, B.c, wu.a[1].p.x), select(A.d, B.d, wu.a[1].p.x > 0.5), 1.0); }
    else { H = A; if (wu.a[1].p.x > 0.5) { H = B; } }
  }
  if (H.d <= 0.0) {
    if (H.w <= 0.0) {
      // outside both: stretch the border
      let M = wu.a[0].toA; let uv = clamp(toUV(M * vec4f(n, 0.0, 1.0)), vec2f(0.001), vec2f(0.999));
      let q = vec2i(uv * wu.ares.xy); let da = dep(0, q);
      if (da <= 0.0) { discard; }
      H = Hit(colN(0, q), da, 0.0);
    } else { discard; }
  }
  var c = H.c.rgb; let d = H.d;
  let q = frame.invViewProj * vec4f(n, d, 1.0); let p = q.xyz / q.w;
  if (wu.opt2.y > 0.5 && frame.smInfo.w > 0.5) {
    let up = vec3f(0.0, 1.0, 0.0);
    let dv = dynShadow(p, up) * steamShadow(p);
    let occ = trainOcc(p, up);
    if (dv < 0.999 || occ < 0.999) {
      let st = mix(wu.opt4.y, 1.0, terrainVisN(p, up) * objShadow1(p + frame.sunDir.xyz * wu.opt4.x + up * 0.3));
      ${KSHARE}
      // share of direct light per channel, from the colours of sun and sky
      let sc = frame.sunE.rgb / max(lum(frame.sunE.rgb), 1e-4);
      let am = max(ambientAvg(p + up), vec3f(1e-3)); let ac = am / max(lum(am), 1e-4);
      let tint = mix(vec3f(1.0), clamp(sc / ac, vec3f(0.4), vec3f(2.5)), wu.opt4.z);
      let sh = (k * tint) / max(k * tint + (1.0 - k), vec3f(1e-4));
      c *= sh * dv + (1.0 - sh) * occ;
    }
  }
  if (wu.opt2.z > 0.5) { c = vec3f(H.w, 1.0 - H.w, wu.a[1].p.x) * 0.5; }
  let a = frame.viewProjNJ * vec4f(p, 1.0); let bq = wu.toPrev * vec4f(n, d, 1.0);
  let v = (a.xy / a.w - bq.xy / max(bq.w, 1e-4)) * vec2f(0.5, -0.5);
  return WO(vec4f(c, 1.0), v, d);
}
`;

//
function recorder() {
  const cmds = [];
  let st = null,
    grp = -1;
  const R = {
    cmds,
    ok: true,
    begin(i, pipe, bg) {
      grp = i;
      st = { pipe, bg: [null, [bg]], vb: [], ib: null, sc: null, vp: null };
    },
    setPipeline(p) {
      st = { ...st, pipe: p };
    },
    setBindGroup(i, g, ...r) {
      const bg = st.bg.slice();
      if (r[0] && typeof r[0] === 'object') r[0] = Array.from(r[0]);
      bg[i] = [g, ...r];
      st = { ...st, bg };
    },
    setVertexBuffer(i, ...r) {
      const vb = st.vb.slice();
      vb[i] = r;
      st = { ...st, vb };
    },
    setIndexBuffer(...r) {
      st = { ...st, ib: r };
    },
    setScissorRect(...r) {
      st = { ...st, sc: r };
    },
    setViewport(...r) {
      st = { ...st, vp: r };
    },
    setBlendConstant() {
      R.ok = false;
    },
    setStencilReference() {
      R.ok = false;
    },
    pushDebugGroup() {},
    popDebugGroup() {},
    insertDebugMarker() {},
    draw(n, m = 1, f = 0, fi = 0) {
      if (n && m) cmds.push({ k: 0, st, grp, n, m, f, fi });
    },
    drawIndexed(n, m = 1, f = 0, bv = 0, fi = 0) {
      if (n && m) cmds.push({ k: 1, st, grp, n, m, f, bv, fi });
    },
    drawIndirect(b, o) {
      cmds.push({ k: 2, st, grp, b, o });
    },
    drawIndexedIndirect(b, o) {
      cmds.push({ k: 3, st, grp, b, o });
    },
    executeBundles() {
      R.ok = false;
    },
  };
  return R;
}
function replay(p, list) {
  let cur = null;
  for (const c of list) {
    const s = c.st;
    if (s !== cur) {
      if (!cur || cur.pipe !== s.pipe) p.setPipeline(s.pipe);
      for (let i = 0; i < s.bg.length; i++)
        if (s.bg[i] && (!cur || cur.bg[i] !== s.bg[i])) p.setBindGroup(i, ...s.bg[i]);
      for (let i = 0; i < s.vb.length; i++)
        if (s.vb[i] && (!cur || cur.vb[i] !== s.vb[i])) p.setVertexBuffer(i, ...s.vb[i]);
      if (s.ib && (!cur || cur.ib !== s.ib)) p.setIndexBuffer(...s.ib);
      if (s.sc && (!cur || cur.sc !== s.sc)) p.setScissorRect(...s.sc);
      if (s.vp && (!cur || cur.vp !== s.vp)) p.setViewport(...s.vp);
      cur = s;
    }
    if (c.k === 0) p.draw(c.n, c.m, c.f, c.fi);
    else if (c.k === 1) p.drawIndexed(c.n, c.m, c.f, c.bv, c.fi);
    else if (c.k === 2) p.drawIndirect(c.b, c.o);
    else p.drawIndexedIndirect(c.b, c.o);
  }
}

//
//
const WATCH = new WeakMap(),
  BOUND = new WeakMap(),
  TEX = new WeakMap(),
  RW = new WeakMap();
const resOf = (r) =>
  !r ? null : r.buffer || (r instanceof GPUBuffer || r instanceof GPUTexture ? r : TEX.get(r)) || null;
let SINK = null,
  hooked = 0;
const wrapOn = (o, k, f) => {
  const g = o[k];
  if (g)
    o[k] = function (...a) {
      return f(g, this, a);
    };
};
const before = (o, k, f) =>
  wrapOn(o, k, (g, o2, a) => {
    if (SINK) f(a);
    return g.apply(o2, a);
  });
const hit = (r) => {
  if (r && SINK) SINK(r);
};
function watchGPU(dev) {
  if (WATCH.has(dev)) return WATCH.get(dev);
  if (!hooked) {
    hooked = 1;
    wrapOn(GPUTexture.prototype, 'createView', (g, t, a) => {
      const v = g.apply(t, a);
      TEX.set(v, t);
      return v;
    });
    const E = GPUCommandEncoder.prototype;
    before(E, 'copyBufferToBuffer', (a) => hit(a[1] instanceof GPUBuffer ? a[1] : a[2]));
    before(E, 'clearBuffer', (a) => hit(a[0]));
    before(E, 'copyBufferToTexture', (a) => hit(a[1]?.texture));
    before(E, 'copyTextureToTexture', (a) => hit(a[1]?.texture));
    before(E, 'beginRenderPass', (a) => {
      const d = a[0] || {};
      for (const c of d.colorAttachments || [])
        if (c) {
          hit(resOf(c.view));
          hit(resOf(c.resolveTarget));
        }
      const z = d.depthStencilAttachment;
      if (z && !z.depthReadOnly) hit(resOf(z.view));
    });
    before(GPUComputePassEncoder.prototype, 'setBindGroup', (a) => {
      const l = BOUND.get(a[1]);
      if (l) for (const r of l.out) hit(r);
    });
    for (const C of [GPUBuffer, GPUTexture])
      wrapOn(C.prototype, 'destroy', (g, o, a) => {
        hit(o);
        return g.apply(o, a);
      });
  }
  wrapOn(dev, 'createBindGroupLayout', (g, o, a) => {
    const l = g.apply(o, a);
    try {
      RW.set(
        l,
        new Set(
          Array.from(a[0].entries)
            .filter(
              (e) => e.buffer?.type === 'storage' || (e.storageTexture && e.storageTexture.access !== 'read-only'),
            )
            .map((e) => e.binding),
        ),
      );
    } catch {}
    return l;
  });
  wrapOn(dev, 'createBindGroup', (g, o, a) => {
    const b = g.apply(o, a);
    try {
      const w = RW.get(a[0].layout),
        all = [];
      all.out = [];
      for (const e of a[0].entries) {
        const r = resOf(e.resource);
        if (!r) continue;
        all.push(r);
        if (w ? w.has(e.binding) : r.usage & (r instanceof GPUBuffer ? 128 : 8)) all.out.push(r);
      }
      BOUND.set(b, all);
    } catch {}
    return b;
  });
  const W = {
    arm() {
      if (W.on) return;
      W.on = 1;
      const q = dev.queue;
      before(q, 'writeBuffer', (a) => hit(a[0]));
      before(q, 'writeTexture', (a) => hit(a[0]?.texture));
      before(q, 'copyExternalImageToTexture', (a) => hit(a[1]?.texture));
    },
  };
  WATCH.set(dev, W);
  return W;
}
//
function reads(cmds, into = new Set()) {
  let cur = null;
  for (const c of cmds) {
    if (c.b) into.add(c.b);
    const s = c.st;
    if (s === cur) continue;
    cur = s;
    for (const b of s.bg) if (b) for (const r of BOUND.get(b[0]) || []) into.add(r);
    for (const v of s.vb) if (v) into.add(v[0]);
    if (s.ib) into.add(s.ib[0]);
  }
  return into;
}

const DEFAULTS = {
  on: 1,
  age: 0.3,
  ageMax: 0.6,
  ageAt: 40,
  agePow: 0.6,
  minI: 0.12,
  par: 90,
  rot: 0.035,
  pct: 0.85,
  guard: 1.04,
  cull: 1.02,
  filt: 1,
  tol: 0.08,
  mode: 1,
  btol: 0.1,
  shade: 1,
  k: 0.78,
  push: 1,
  floor: 0.2,
  tint: 0.7,
  dbg: 0,
  flat: 0.75,
  slices: 12,
  split: 1,
  hard: 1.7,
  bw: 1,
  fade: 1,
  cen: 1,
  settle: 32,
  fast: 16,
  calm: 0.15,
  wake: 4.5,
  timber: 0.02,
  solid: 1,
  first: 6,
  miss: 0.4,
  missU: 0.4,
  wait: 0.25,
  lead2: 0.6,
  reach: 80,
  reachK: 0.6,
  reachN: 40,
}; /*cachefix-001*/
//
//
//
const EASE = OPEN_EASE;
const keyOf = (k) => (k === 'on' ? 'swift.cache' : 'swift.c.' + k);

//
async function compile(eng) {
  const dev = eng.device;
  const mod = async (code, label) => {
    const m = dev.createShaderModule({ code, label });
    const i = await m.getCompilationInfo();
    const e = i.messages.filter((x) => x.type === 'error');
    if (e.length) throw new Error(label + ': ' + e.map((x) => x.lineNum + ' ' + x.message).join('\n'));
    return m;
  };
  const F = GPUShaderStage.FRAGMENT,
    CS = GPUShaderStage.COMPUTE;
  const T = (binding, sampleType = 'float', visibility = F) => ({ binding, visibility, texture: { sampleType } });
  const spL = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: CS, buffer: {} },
      T(1, 'depth', CS),
      { binding: 2, visibility: CS, buffer: { type: 'storage' } },
      { binding: 3, visibility: CS, buffer: {} },
    ],
  });
  const wL = dev.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: F, buffer: {} },
      T(1),
      T(2, 'depth'),
      T(3),
      T(4, 'depth'),
      { binding: 5, visibility: F, buffer: { type: 'read-only-storage' } },
    ],
  });
  const [sm, wm] = await Promise.all([mod(SPLAT, 'swift-splat'), mod(COMMON_WGSL + WARP, 'swift-warp')]);
  const [spP, warpP] = await Promise.all([
    dev.createComputePipelineAsync({
      label: 'swift-splat',
      layout: dev.createPipelineLayout({ bindGroupLayouts: [spL] }),
      compute: { module: sm, entryPoint: 'main' },
    }),
    dev.createRenderPipelineAsync({
      label: 'swift-warp',
      layout: dev.createPipelineLayout({ bindGroupLayouts: [eng.bgl, wL] }),
      vertex: { module: wm, entryPoint: 'vsF' },
      fragment: { module: wm, entryPoint: 'fs', targets: [{ format: 'rgba16float' }, { format: 'rg16float' }] },
      depthStencil: { format: 'depth32float', depthCompare: 'always', depthWriteEnabled: true },
    }),
  ]);
  eng.warmPipe?.(warpP);
  return { spL, wL, spP, warpP };
}

//
function standIns(ctx, hAt) {
  const C = 16,
    cells = new Map();
  const add = (x, y, z) => {
    if (!Number.isFinite(x + y + z)) return;
    const k = (Math.floor(x / C) + 4096) * 8192 + Math.floor(z / C) + 4096;
    let l = cells.get(k);
    if (!l) cells.set(k, (l = []));
    l.push(x, y, z);
  };
  const L = ctx?.layout,
    W = ctx?.works;
  try {
    const D = W?.deck,
      T = L?.TRESTLE,
      s0 = D?.s0 ?? T?.sStart,
      s1 = D?.s1 ?? T?.sEnd;
    if (L?.trackAt && hAt && s1 > s0) {
      const tr = W?.truss;
      for (let s = s0; s <= s1; s += 2) {
        const top = L.trackAt(s, 0, 0),
          g = hAt(top[0], top[2]);
        let bot = g;
        if (tr && s > tr.s0 && s < tr.s1) bot = Math.max(g, top[1] + (tr.bottom || -7));
        const hgt = Math.max(1, top[1] - bot),
          n = Math.min(12, Math.ceil(hgt / 3));
        for (let i = 0; i <= n; i++) {
          const dn = (hgt * i) / n,
            hw = 1.8 + dn * 0.12;
          for (const l of [-hw, 0, hw]) {
            const p = L.trackAt(s, l, -dn);
            add(p[0], p[1], p[2]);
          }
        }
      }
    }
  } catch {}
  return (e, R, fn) => {
    const x0 = Math.floor((e[0] - R) / C),
      x1 = Math.floor((e[0] + R) / C),
      z0 = Math.floor((e[2] - R) / C),
      z1 = Math.floor((e[2] + R) / C);
    for (let i = x0; i <= x1; i++)
      for (let j = z0; j <= z1; j++) {
        const l = cells.get((i + 4096) * 8192 + j + 4096);
        if (l) for (let k = 0; k < l.length; k += 3) fn(l[k], l[k + 1], l[k + 2]);
      }
  };
}

//
function liveHooks(eng) {
  const m = new Map(),
    is = (o) => typeof o.liveUpdate === 'function';
  for (const p of eng.parts) {
    const h = [p, ...eng.drawables.filter((d) => d.owner === p.name)].filter(is);
    if (h.length) m.set(p, h);
  }
  return m;
}
//
function plainHooks(eng) {
  for (const [p, h] of liveHooks(eng)) {
    const u = p.update;
    p.update = (t, fr) => {
      for (const o of h) o.liveUpdate(t, fr);
      return u?.call(p, t, fr);
    };
  }
}

export async function install(eng, cfg = {}, pre = null) {
  const dev = eng.device,
    O = { ...DEFAULTS, ...cfg };
  if (!cfg.dev)
    for (const k in DEFAULTS)
      eng.params.watch(keyOf(k), DEFAULTS[k], (v) => {
        O[k] = v;
      });
  const { spL, wL, spP, warpP } = await (pre || compile(eng));
  const ubuf = (n, init) => {
    const b = dev.createBuffer({ size: n * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    if (init) dev.queue.writeBuffer(b, 0, init);
    return b;
  };
  const NW = 112,
    wU = ubuf(NW),
    W = new Float32Array(NW);
  const which = [0, 1].map((i) => ubuf(4, new Uint32Array([i, 0, 0, 0])));
  const R0 = eng.render,
    H0 = eng.hook,
    D0 = eng.drawPass;
  const X = eng.ext,
    FU0 = X.frameUniform;
  //
  const pi = eng.parts.findIndex((p) => p.name === 'physics');
  const STATIC = new Set(cfg.owners || (pi > 0 ? eng.parts.slice(0, pi).map((p) => p.name) : KNOWN));
  for (const d of eng.drawables)
    if (d.cacheLive !== true && (d.castsDynamicShadow || d.animate || d.depthWrite === false)) STATIC.delete(d.owner);
  for (const p of eng.parts) if (p.cacheLive === true) STATIC.delete(p.name);
  watchGPU(dev).arm();
  //
  //
  const own = new Map(),
    perFrame = liveHooks(eng);
  const isLive = (d) => d.layer !== 'opaque' || d.cacheLive === true;
  for (const p of eng.parts)
    if (STATIC.has(p.name)) {
      const all = eng.drawables.filter((d) => d.owner === p.name),
        live = all.filter(isLive);
      own.set(p.name, {
        p,
        live,
        ask: typeof p.liveUpdate === 'function' ? [] : live.filter((d) => typeof d.liveUpdate !== 'function'),
        keep: [p, ...all].some((o) => o.keepUpdating === true),
        wrote: new Set(),
        prep: new Set(),
        reads: new Set(),
        odd: false,
      });
    }
  let liveSet = ''; //
  const isStatic = (d) => STATIC.has(d.owner) && d.owner !== liveSet && !isLive(d);
  const staticPart = (p) => STATIC.has(p.name) && p.name !== liveSet;
  const labels = new Set(
    eng.drawables
      .filter(isStatic)
      .map((d) => d.label)
      .filter(Boolean),
  );
  //
  //
  const eager = new Set(),
    eagerPrep = new Set();
  for (const [k, o] of own)
    if (o.keep || o.ask.some((d) => d.layer === 'opaque')) {
      eager.add(k);
      eagerPrep.add(k);
    }
  const each = (p, t, fr) => {
    if (perFrame.size) {
      const h = perFrame.get(p);
      if (h) for (const o of h) o.liveUpdate(t, fr);
    }
  };
  const S = {
    O,
    built: 0,
    sync: 0,
    live: 0,
    cached: 0,
    slices: 0,
    log: null,
    owners: [...STATIC],
    flushed: 0,
    eager,
    shown: null,
    perSlice: [],
  };
  let G = null;
  //
  const hAt = eng.ctx?.terrain?.heightAt;
  const near = standIns(eng.ctx, hAt);
  function sceneInv(cam) {
    const foc = Math.max(0.5, len(sub(cam.target, cam.position)));
    if (!hAt) return { inv: 1 / foc, near: 2 / foc };
    const V = viewM(cam, [0, 0, 0]),
      th = Math.tan(fovR(cam) / 2),
      asp = eng.w / eng.h,
      e = cam.position,
      out = [];
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 10; x++) {
        const sx = (((x + 0.5) / 10) * 2 - 1) * th * asp,
          sy = (((y + 0.5) / 8) * 2 - 1) * th;
        const dir = [V[0] * sx + V[1] * sy - V[2], V[4] * sx + V[5] * sy - V[6], V[8] * sx + V[9] * sy - V[10]];
        let z = 0.5,
          hit = 0;
        for (let k = 0; k < 120 && z < 8000; k++) {
          const g = e[1] + dir[1] * z - hAt(e[0] + dir[0] * z, e[2] + dir[2] * z);
          if (g < 0) {
            hit = z;
            break;
          }
          z += Math.max(0.3, g * 0.7, z * 0.05);
        }
        if (hit) out.push(1 / hit);
      }
    let r;
    if (out.length < 4) r = { inv: 0.7 / foc, near: 1.5 / foc };
    else {
      out.sort((a, b) => a - b);
      //
      const g = out[Math.min(out.length - 1, Math.floor(out.length * O.pct))];
      r = {
        inv: Math.sqrt(g * Math.min(4 * g, Math.max(g / 4, 1 / foc))),
        near: Math.max(out[out.length - 1], 1 / foc),
      };
    }
    if (O.solid > 0 && O.reach > 30) {
      //
      const R = Math.min(O.reach, 30 * Math.max(1, 0.45 / th));
      if (R > 31) {
        const hits = [];
        near(e, R, (x, y, z) => {
          const a = x - e[0],
            b = y - e[1],
            c = z - e[2],
            d = -(V[2] * a + V[6] * b + V[10] * c);
          if (d < 0.5 || d > R) return;
          const u = (V[0] * a + V[4] * b + V[8] * c) / (d * th * asp),
            v = (V[1] * a + V[5] * b + V[9] * c) / (d * th);
          if (u <= -1 || u >= 1 || v <= -1 || v >= 1) return;
          hits.push(O.solid / d);
        });
        if (hits.length >= 6) {
          hits.sort((a, b) => a - b);
          const q = hits[Math.floor(hits.length * 0.8)],
            fill = Math.min(1, hits.length / O.reachN) * Math.min(1, Math.max(0, (R - O.solid / q) / (R / 3)));
          if (fill > 0) {
            r.near = Math.max(r.near, hits[hits.length - 1]);
            r.inv = Math.max(r.inv, r.inv + (q * O.reachK - r.inv) * fill);
          }
        }
      }
    }
    if (O.solid > 0) {
      const hits = [];
      near(e, 30, (x, y, z) => {
        const a = x - e[0],
          b = y - e[1],
          c = z - e[2],
          d = -(V[2] * a + V[6] * b + V[10] * c);
        if (d < 0.5 || d > 30) return;
        const u = (V[0] * a + V[4] * b + V[8] * c) / (d * th * asp),
          v = (V[1] * a + V[5] * b + V[9] * c) / (d * th);
        if (u <= -1 || u >= 1 || v <= -1 || v >= 1) return;
        hits.push(O.solid / d);
      });
      if (hits.length >= 6) {
        hits.sort((a, b) => a - b);
        //
        const q = hits[Math.floor(hits.length * 0.8)],
          fill = Math.min(1, hits.length / 60) * Math.min(1, Math.max(0, (30 - O.solid / q) / 10));
        if (fill <= 0) return r;
        r.near = Math.max(r.near, hits[hits.length - 1]);
        r.inv = Math.max(r.inv, r.inv + (q - r.inv) * fill);
        r.close = q * fill;
      }
    }
    return r;
  }
  //
  //
  const LAY = eng.ctx?.layout,
    WK = eng.ctx?.cover?.wake;
  const wakeOwner = STATIC.has('cover') && LAY?.trackAt && LAY.trackProject && eng.train?.frontS ? 'cover' : '';
  const stems = [];
  if (wakeOwner && Array.isArray(WK?.placed))
    for (const q of WK.placed) {
      const [, s, l, h] = q || [];
      if (!(h > 0) || !Number.isFinite(s + l)) continue;
      const p = Array.from(LAY.trackAt(s, l, 0));
      if (hAt) p[1] = hAt(p[0], p[2]) + h * 0.5;
      stems.push([s, p, Math.min(1.5, h)]);
    }
  //
  function wakeDist(t, cam) {
    const s = eng.train.frontS(t),
      s1 = s + 12,
      s0 = s - (eng.trainLen || 110) - 40,
      e = cam.position;
    const V = viewM(cam, [0, 0, 0]),
      th = Math.tan(fovR(cam) / 2),
      asp = eng.w / eng.h;
    let best = 1e9;
    const see = (p, h) => {
      const a = p[0] - e[0],
        b = p[1] - e[1],
        c = p[2] - e[2],
        d = -(V[2] * a + V[6] * b + V[10] * c);
      if (d < -0.5) return;
      const dd = Math.max(d, 0.5);
      if (
        Math.abs(V[0] * a + V[4] * b + V[8] * c) > dd * th * asp + 1 ||
        Math.abs(V[1] * a + V[5] * b + V[9] * c) > dd * th + 1
      )
        return;
      best = Math.min(best, (Math.hypot(a, b, c) * th) / 0.5 / h);
    };
    for (const [q, p, h] of stems) if (q > s0 && q < s1) see(p, h);
    const sc = LAY.trackProject(e[0], e[2])[0];
    for (let k = -3; k <= 3; k++) {
      const q = Math.min(s1, Math.max(s0, sc + k * 3));
      for (const l of [-3.5, 3.5]) {
        const p = LAY.trackAt(q, l, 0);
        if (!hAt || p[1] - hAt(p[0], p[2]) < 4) see(p, 0.4);
      }
    }
    return best;
  }
  const timber = STATIC.has('works') ? 'works' : '';
  const wantLive = (t, cam, was) =>
    wakeOwner && O.wake > 0 && wakeDist(t, cam) < O.wake * (was ? 1.5 : 1)
      ? wakeOwner
      : timber && O.timber > 0 && (was === timber || sceneInv(cam).close > O.timber)
        ? timber
        : '';
  //
  function alloc() {
    free();
    //
    const mx = Math.round((eng.iw * (O.guard - 1)) / 2),
      my = Math.round((eng.ih * (O.guard - 1)) / 2),
      aw = eng.iw + 2 * mx,
      ah = eng.ih + 2 * my;
    const U = GPUTextureUsage,
      all = [];
    const mk = (format, w = aw, h = ah) => {
      const t = dev.createTexture({
        size: [w, h],
        format,
        usage: U.RENDER_ATTACHMENT | U.TEXTURE_BINDING | U.COPY_SRC | U.COPY_DST,
      });
      all.push(t);
      return { t, v: t.createView() };
    };
    G = {
      aw,
      ah,
      mx,
      my,
      gx: aw / eng.iw,
      gy: ah / eng.ih,
      all,
      iw: eng.iw,
      ih: eng.ih,
      v: mk('rg16float'),
      slots: [],
      bgs: new Map(),
    };
    G.zb = dev.createBuffer({ size: eng.iw * eng.ih * 8, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    all.push(G.zb);
    for (let i = 0; i < 4; i++) {
      const s = { i, c: mk('rgba16float'), d: mk('depth32float'), busy: false };
      s.sp = [0, 1].map((j) =>
        dev.createBindGroup({
          layout: spL,
          entries: [{ buffer: wU }, s.d.v, { buffer: G.zb }, { buffer: which[j] }].map((resource, binding) => ({
            binding,
            resource,
          })),
        }),
      );
      G.slots.push(s);
    }
    S.G = G;
    clear();
  }
  function free() {
    if (G) {
      for (const t of G.all) t.destroy();
      G = null;
    }
    clear();
  }
  function bgFor(s0, s1) {
    const k = s0.i * 8 + s1.i;
    let bg = G.bgs.get(k);
    if (!bg) {
      bg = dev.createBindGroup({
        layout: wL,
        entries: [{ buffer: wU }, s0.c.v, s0.d.v, s1.c.v, s1.d.v, { buffer: G.zb }].map((resource, binding) => ({
          binding,
          resource,
        })),
      });
      G.bgs.set(k, bg);
    }
    return bg;
  }
  //
  const focal = (cam) => 540 / Math.tan(fovR(cam) / 2); //
  const pose = (cam) => ({ ...cam, position: Array.from(cam.position), target: Array.from(cam.target) });
  function anchor(t, cam, info) {
    const c = pose(cam),
      f = nrm(sub(c.target, c.position));
    const a = { t, cam: c, f, px: focal(c), ...(info || sceneInv(c)), slot: null, j: null };
    a.seed = (((Math.round(t * 60) * 7) % 64) + 64) % 64;
    return a;
  }
  //
  const aProj = (a, j = a.j) => {
    const f = 1 / Math.tan(fovR(a.cam) / 2);
    return [
      f / (eng.w / eng.h) / G.gx,
      0,
      0,
      0,
      0,
      f / G.gy,
      0,
      0,
      j ? (-j[0] * 2) / G.aw : 0,
      j ? (-j[1] * 2) / G.ah : 0,
      0,
      -1,
      0,
      0,
      NEAR,
      0,
    ];
  };
  //
  function geo(a, cam, f) {
    const mv = sub(cam.position, a.cam.position),
      fw = dot(mv, a.f),
      lat = len(
        sub(
          mv,
          a.f.map((v) => v * fw),
        ),
      );
    const par = (lat + 0.6 * Math.abs(fw)) * a.inv * a.px;
    const ang = Math.acos(Math.min(1, dot(a.f, f))) / (fovR(a.cam) / 2) + Math.abs(Math.log(cam.fovY / a.cam.fovY));
    return Math.max(par / O.par, ang / O.rot);
  }
  //
  function over(a, cam) {
    const V = viewM(cam, cam.position),
      th = Math.tan(fovR(cam) / 2),
      asp = eng.w / eng.h;
    const M = mul(aProj(a, null), viewM(a.cam, a.cam.position));
    let m = 0;
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      const sx = x * th * asp,
        sy = y * th;
      const h = xf(M, [V[0] * sx + V[1] * sy - V[2], V[4] * sx + V[5] * sy - V[6], V[8] * sx + V[9] * sy - V[10], 0]);
      if (h[3] <= 1e-4) return 9;
      m = Math.max(m, Math.abs(h[0] / h[3]) - 1, Math.abs(h[1] / h[3]) - 1);
    }
    return m;
  }
  //
  let cap = null,
    cur = null,
    pend = null;
  const lt = eng.light && eng.light.u && eng.light.ub ? eng.light : null;
  function pass(e, slot, first) {
    const op = first ? 'clear' : 'load';
    const p = e.beginRenderPass({
      label: 'swift-build',
      colorAttachments: [slot.c.v, G.v.v].map((v) => ({
        view: v,
        loadOp: op,
        storeOp: 'store',
        clearValue: [0, 0, 0, 0],
      })),
      depthStencilAttachment: { view: slot.d.v, depthClearValue: 0, depthLoadOp: op, depthStoreOp: 'store' },
    });
    p.setBindGroup(0, eng.mainView.bg);
    return p;
  }
  //
  function begin(a) {
    const saved = new Map(Object.entries(eng)),
      skip = eng.skip,
      seen = eng.vol.seen,
      pe = eng.prof.enabled,
      U0 = eng.U.slice(),
      L0 = lt && lt.u.slice();
    eng.prof.enabled = false;
    eng.skip = new Set(skip);
    eng.skip.add('dynshadow');
    const V = viewM(a.cam, [0, 0, 0]),
      asp = eng.w / eng.h,
      M = mul(aProj(a), V);
    const Mc = mul(proj(1 / Math.tan(fovR(a.cam) / 2) / Math.min(G.gy, O.cull), asp), V),
      Mw = cullM(Mc, a.cam, a.t);
    const job = { a, at: 0, done: false, shown: trk ? trk.t : a.t };
    a.slot = G.slots.find((s) => !s.busy);
    a.slot.busy = true;
    try {
      SINK = null;
      cap = {
        vp: new Float32Array(M),
        nj: new Float32Array(mul(aProj(a, null), V)),
        cvp: new Float32Array(Mc),
        inv: new Float32Array(inv(M)),
        planes: pairPlanes(planes(Mw), Mc, planes),
        mw: Mw,
        seed: a.seed,
      };
      eng.reset = true;
      const dp = eng.drawPass;
      eng.drawPass = capture;
      S.shown = job.shown;
      try {
        R0.call(eng, a.t, a.cam);
      } catch (x) {
        if (x !== STOP) throw x;
      } finally {
        eng.drawPass = dp;
        S.shown = null;
      }
      if (!cap.e) throw new Error('no opaque pass');
      const { e, list, view, U } = cap;
      job.U = U;
      job.L = lt && lt.u.slice();
      job.list = list;
      job.view = view;
      const rec = recorder();
      list.forEach((d, i) => {
        learn(d.owner);
        rec.begin(i, d.pipe, d.bindGroup || eng.emptyBG);
        try {
          d.draw(rec, view);
        } catch (x) {
          rec.ok = false;
        }
      });
      SINK = null;
      job.cmds = rec.ok ? rec.cmds : null;
      if (learning)
        for (const o of own.values()) {
          if (!o.ask.length) continue;
          const r2 = recorder();
          o.ask.forEach((d, i) => {
            for (const r of BOUND.get(d.bindGroup) || []) o.reads.add(r);
            r2.begin(i, d.pipe, d.bindGroup);
            try {
              d.draw(r2, view);
            } catch (x) {
              r2.ok = false;
            }
          });
          if (!r2.ok) o.odd = true;
          reads(r2.cmds, o.reads);
        }
      dev.queue.submit([e.finish()]);
    } finally {
      SINK = null;
      cap = null;
      eng.skip = skip;
      eng.vol.seen = seen;
      eng.prof.enabled = pe;
      //
      for (const k of Object.keys(eng)) if (!saved.has(k)) delete eng[k];
      for (const [k, v] of saved) if (eng[k] !== v) eng[k] = v;
      eng.U.set(U0);
      if (lt) lt.u.set(L0);
    }
    S.built++;
    return job;
  }
  let learning = false;
  const learn = (k, w = 'wrote') => {
    if (learning) {
      const o = own.get(k);
      SINK = o ? (r) => o[w].add(r) : null;
    }
  };
  function restore(job) {
    dev.queue.writeBuffer(eng.ub, 0, job.U);
    if (lt) dev.queue.writeBuffer(lt.ub, 0, job.L);
    for (const f of S.perSlice) f(job.a.t, job.shown);
  }
  //
  //
  function plan(job, n) {
    let cmds = job.cmds;
    job.now = null;
    if (!cmds || n <= 1) {
      job.parts = [cmds];
      return;
    }
    if (eager.size) {
      const e = (c) => eager.has(job.list[c.grp].owner);
      job.now = cmds.filter(e);
      cmds = cmds.filter((c) => !e(c));
    }
    const per = new Map(),
      sum = new Map();
    for (const c of cmds) per.set(c.grp, (per.get(c.grp) || 0) + 1);
    for (const c of cmds) {
      const k = per.get(c.grp);
      //
      c.w = c.k < 2 ? ((Math.max(c.n, 24) * c.m) / 1e6) * (c.n <= 6 ? 2 : 1) + 0.002 : (0.25 + 0.06 * Math.sqrt(k)) / k;
      if (job.list[c.grp].label === 'ledge') c.w *= 4; //
      c.w *= openWeight(job.list[c.grp].label);
      sum.set(c.grp, (sum.get(c.grp) || 0) + c.w);
    }
    let total = 0;
    for (const c of cmds) {
      const cc = job.list[c.grp].cacheCost;
      if (cc > 0) c.w *= cc / sum.get(c.grp);
      total += c.w;
    }
    const parts = Array.from({ length: n }, () => []);
    //
    const lead = n > 3 ? (ease ? ease.lead : 0.4) : 1,
      unit = total / (n - 1 + lead) || 1,
      lim = unit * 0.25;
    let acc = (1 - lead) * unit;
    const put = (c, w) => {
      parts[Math.min(n - 1, Math.floor((acc + w / 2) / unit))].push(c);
      acc += w;
    };
    for (const c of cmds) {
      if (c.k < 2 && c.w > lim) {
        const want = Math.ceil(c.w / lim),
          top = job.list[c.grp].topology;
        if (c.m >= 2) {
          const P = Math.min(c.m, want);
          for (let i = 0; i < P; i++) {
            const s0 = Math.floor((c.m * i) / P),
              s1 = Math.floor((c.m * (i + 1)) / P);
            put({ ...c, m: s1 - s0, fi: c.fi + s0 }, c.w / P);
          }
          continue;
        }
        if ((!top || top === 'triangle-list') && c.n >= 3000 && c.n % 3 === 0) {
          const T = c.n / 3,
            P = Math.min(want, 16);
          for (let i = 0; i < P; i++) {
            const s0 = 3 * Math.floor((T * i) / P),
              s1 = 3 * Math.floor((T * (i + 1)) / P);
            put({ ...c, n: s1 - s0, f: c.f + s0 }, c.w / P);
          }
          continue;
        }
      }
      put(c, c.w);
    }
    job.parts = parts;
  }
  function work(job, upto) {
    upto = Math.min(job.parts.length, upto);
    if (upto <= job.at && !job.now) return;
    SINK = null;
    restore(job);
    const e = dev.createCommandEncoder(),
      p = pass(e, job.a.slot, !job.cleared);
    job.cleared = true;
    if (job.now) {
      replay(p, job.now);
      job.now = null;
    }
    if (!job.cmds) eng.draw(p, job.list, job.view);
    else for (let i = job.at; i < upto; i++) replay(p, job.parts[i]);
    p.end();
    dev.queue.submit([e.finish()]);
    job.at = upto;
    S.slices++;
    if (job.at >= job.parts.length) job.done = true;
    else guard(job);
  }
  //
  //
  const mine = new Set([eng.ub, lt?.ub, eng.dynTex, ...(BOUND.get(eng.mainView.bg) || [])]);
  function guard(job) {
    if (!job.reads) {
      //
      const J = new Set((eng.joined || []).flat()),
        all = job.parts.flat(),
        G = new Set();
      for (const c of all) {
        const d = job.list[c.grp],
          g = c.st.bg[1]?.[0];
        if (g && g !== d.bindGroup && J.has(d.label)) G.add(g);
      }
      const own = (c) => {
        const g = c.st.bg[1]?.[0],
          d = job.list[c.grp];
        return G.has(g) && g !== d.bindGroup
          ? { ...c, st: { ...c.st, bg: c.st.bg.map((b, i) => (i === 1 ? (d.bindGroup ? [d.bindGroup] : null) : b)) } }
          : c;
      };
      job.reads = reads(G.size ? all.map(own) : all);
      for (const r of mine) job.reads.delete(r);
    }
    SINK = (r) => {
      if (!job.reads.has(r)) return;
      SINK = null;
      S.flushed++;
      S.flushedBy = r.label || r.size || r.format;
      work(job, 99);
      dev.queue.writeBuffer(eng.ub, 0, eng.U);
      if (lt) dev.queue.writeBuffer(lt.ub, 0, lt.u);
      for (const f of S.perSlice) f(eng.fr.t, eng.fr.t);
    };
  }
  function buildNow(a) {
    const j = begin(a);
    plan(j, 1);
    work(j, 99);
    S.sync++;
    return a;
  }
  const drop = (a) => {
    if (a && a.slot) {
      a.slot.busy = false;
      a.slot = null;
    }
  };
  //
  let A = null,
    B = null,
    Q = null,
    job = null,
    f0 = 0,
    f1 = 0,
    trk = null,
    fj = null;
  function dropAll() {
    SINK = null;
    A = B = Q = job = null;
    if (G) for (const s of G.slots) s.busy = false;
  }
  function clear() {
    dropAll();
    trk = null;
  }
  function predict(cam, h) {
    const c = pose(cam);
    if (!trk.v || h <= 0) return c;
    const d = len(sub(c.target, c.position)),
      f = nrm(sub(c.target, c.position));
    const p = c.position.map((v, i) => v + trk.v[i] * h),
      g = nrm(f.map((v, i) => v + trk.w[i] * h));
    c.position = p;
    c.target = p.map((v, i) => v + g[i] * d);
    c.fovY = Math.min(150, Math.max(1, c.fovY + trk.z * h));
    return c;
  }
  let ease = null,
    easeOn = true;
  if (!cfg.dev)
    eng.params.watch('swift.ease', 1, (v) => {
      easeOn = v > 0;
    });
  const easeAt = (t, cam) => {
    if (!easeOn) return null;
    const e = EASE.find((e) => t >= e.t0 - 1e-6 && t < e.t1);
    if (!e) return null;
    return shotFor({ t, cam, width: eng.w, height: eng.h }, null, 1e9, eng) >= 0 ? e : null;
  };
  const rateOf = (ref, cam) => {
    const h = 0.1,
      q = predict(cam, h),
      r = { ...ref, cam, f: nrm(sub(cam.target, cam.position)) };
    return geo(r, q, nrm(sub(q.target, q.position))) / h;
  };
  function interval(ref, cam) {
    const rate = rateOf(ref, cam);
    //
    const age = Math.min(O.ageMax, Math.max(O.age, O.age * Math.pow(1 / (ref.inv * O.ageAt), O.agePow)));
    const i = Math.min(age, Math.max(O.minI, 1 / Math.max(rate, 1e-6)));
    return ease ? Math.max(i, Math.min(ease.cap, i * ease.gap)) : i;
  }
  const info = (a) => ({ inv: a.inv, near: a.near, close: a.close });
  //
  //
  function miss(a, cam, now) {
    const h = a.k - now;
    if (h <= 0) return 0;
    const q = predict(cam, h);
    return geo(a, q, nrm(sub(q.target, q.position)));
  }
  //
  function goLive(ref, now) {
    trk.again = now - trk.calmAt < 1 ? Math.min(3, trk.again + 1) : 0;
    trk.ref = { ...info(ref), px: ref.px };
    dropAll();
    trk.fast = now;
  }
  //
  function cut(t, cam, f) {
    if (!trk || asked) return true;
    if (t < trk.t - 1e-4 || t - trk.t > 0.25) return true;
    return len(sub(cam.position, trk.cam.position)) > 8 || dot(f, trk.f) < 0.9;
  }
  //
  function fresh(t, cam, now) {
    dropAll();
    liveSet = wantLive(t, cam, liveSet);
    const a = anchor(t, cam);
    if (fj) {
      a.j = fj;
      a.seed = eng.fr.sample % 4096;
    }
    A = buildNow(a);
    A.k = now;
    A.fresh = true;
    return { a: A, b: null, u: 0, exact: !!a.j };
  }
  //
  //
  function schedule(t, cam) {
    const f = nrm(sub(cam.target, cam.position));
    ease = easeAt(t, cam);
    if (cut(t, cam, f)) {
      clear();
      liveSet = '';
      trk = {
        t,
        k: t,
        cam: pose(cam),
        f,
        v: null,
        w: null,
        z: 0,
        dt: 1 / 60,
        n: 0,
        rest: 0,
        hold: 0,
        fast: -1,
        ref: null,
        chk: 0,
        lostAt: -9,
        again: 0,
        calmAt: -9,
      };
      return fresh(t, cam, t);
    }
    const moved =
      len(sub(cam.position, trk.cam.position)) > 1e-5 || dot(f, trk.f) < 0.99999999 || cam.fovY !== trk.cam.fovY;
    let dt = t - trk.t;
    const held = !(dt > 1e-5);
    if (held && !moved) {
      //
      if (trk.rest < O.settle) {
        trk.rest++;
        if (A) dropAll();
        trk.fast = -1;
        return null;
      }
      if (!A) return fresh(t, cam, trk.k);
      return B ? { a: A, b: B, u: Math.min(1, Math.max(0, (trk.k - f0) / (f1 - f0))) } : { a: A, b: null, u: 0 };
    }
    trk.rest = 0;
    if (held) dt = 1 / 60;
    const v = sub(cam.position, trk.cam.position).map((x) => x / dt),
      w = sub(f, trk.f).map((x) => x / dt),
      z = (cam.fovY - trk.cam.fovY) / dt;
    const ref = A || trk.ref || (trk.ref = { ...sceneInv(cam), px: focal(cam) });
    //
    const inst = moved ? geo({ ...ref, cam: trk.cam, f: trk.f }, cam, f) / dt : 0;
    let k = trk.v ? 1 - Math.exp(-dt / 0.05) : 1;
    if (trk.v && moved && O.miss > 0 && trk.go < 2)
      k = 1; //
    else if (trk.v && moved) {
      //
      const dv = len(sub(v, trk.v)) / Math.max(len(v), len(trk.v), 1e-6),
        dw = len(sub(w, trk.w)) / Math.max(len(w), len(trk.w), 1e-6);
      if (inst > 2 && ((len(v) * ref.inv * ref.px > 20 && dv > 0.6) || (len(w) > 0.05 && dw > 0.6)))
        k = Math.max(k, 0.7);
    }
    if (!moved && trk.hold >= 2) k = 1;
    trk.go = !moved || inst < 0.1 ? 0 : (trk.go || 0) + 1;
    trk.v = trk.v ? trk.v.map((x, i) => x + (v[i] - x) * k) : v;
    trk.w = trk.w ? trk.w.map((x, i) => x + (w[i] - x) * k) : w;
    trk.z += (z - trk.z) * k;
    trk.t = t;
    trk.k += dt;
    trk.cam = pose(cam);
    trk.f = f;
    trk.dt = dt;
    trk.hold = moved ? 0 : trk.hold + 1;
    const now = trk.k,
      step = trk.dt;
    //
    if (O.fast > 0) {
      const rate = Math.max(rateOf(ref, cam), inst * 0.7);
      //
      const lim = ref.close > 0 ? O.fast * 0.4 : O.fast;
      if (rate > lim) {
        if (trk.fast < 0) goLive(ref, now);
        trk.fast = now;
        trk.ref = { ...info(ref), px: ref.px };
      }
      if (trk.fast >= 0) {
        if (rate > lim * 0.7) trk.fast = now;
        if (now - trk.fast < O.calm * (1 + 2 * trk.again)) {
          if ((trk.chk++ & 7) === 7) trk.ref = { ...sceneInv(cam), px: focal(cam) };
          return null;
        }
        trk.fast = -1;
        trk.calmAt = now;
      }
    }
    if (!A) return fresh(t, cam, now);
    //
    if (
      (wakeOwner || timber) &&
      !liveSet &&
      (O.wake > 0 || O.timber > 0) &&
      (++trk.chk & 7) === 0 &&
      ((timber && O.timber > 0 && A.close > O.timber) || (wakeOwner && O.wake > 0)) &&
      wantLive(t, cam, '')
    )
      return fresh(t, cam, now);
    if (job && now >= job.due - step * 0.5) {
      work(job, 99);
      Q = job.a;
      job = null;
    }
    if (B && now >= f1 - 1e-6) {
      drop(A);
      A = B;
      B = null;
    }
    if (!B && Q && now >= Q.due - step * 0.5) {
      B = Q;
      Q = null;
      f0 = now - dt;
      f1 = f0 + Math.max(2 * step, B.fade);
    }
    //
    const lost = (a) => geo(a, cam, f) > O.hard * (ease ? ease.gap : 1) || over(a, cam) > 0.03;
    if (lost(A) && (!B || lost(B))) {
      let n = null;
      if (Q && !lost(Q)) {
        n = Q;
        Q = null;
      } else if (job && !lost(job.a)) {
        work(job, 99);
        n = job.a;
        job = null;
      }
      if (n) {
        drop(A);
        drop(B);
        drop(Q);
        if (job) drop(job.a);
        B = Q = job = null;
        A = n;
      } else if (O.fast > 0 && now - trk.lostAt < 0.5) {
        //
        goLive(A, now);
        return null;
      } else {
        trk.lostAt = now;
        return fresh(t, cam, now);
      }
    }
    //
    let again = false;
    if (O.miss > 0 && trk.v && now - (trk.replan ?? -9) > 0.1) {
      //
      const nx = job ? job.a : Q,
        lim = (a) => (!a.early ? Infinity : O.miss * (a.again ? 1.5 * a.again : 1));
      if (B && (now - f0) / (f1 - f0) < O.missU && miss(B, cam, now) > lim(B)) {
        SINK = null;
        drop(B);
        drop(nx);
        B = job = Q = null;
        again = true;
      } else if (nx && nx.k - now > 4 * step && miss(nx, cam, now) > lim(nx)) {
        SINK = null;
        drop(nx);
        job = Q = null;
        again = true;
      }
      if (again) {
        trk.replan = now;
        trk.tries = (now - (trk.tried ?? -9) < 1 ? trk.tries : 0) + 1;
        trk.tried = now;
        S.replanned = (S.replanned || 0) + 1;
      }
    }
    //
    const rests =
      O.wait > 0 &&
      A.fresh &&
      !B &&
      !job &&
      !Q &&
      !again &&
      now - A.k < O.wait &&
      (trk.go === 0 || (trk.waited && trk.go < 2));
    if (rests) trk.waited = true;
    if (!job && !Q && !rests) {
      const last = B || A,
        span = Math.max(interval(last, cam), 4 * step);
      const quick = last.fresh || again;
      const bw = ease
        ? quick
          ? Math.min(span * ease.quick, ease.first * step)
          : Math.min(span * 0.95, ease.slices * step)
        : quick
          ? Math.min(span * 0.3, O.first * step)
          : Math.min(span * O.bw, Math.max(2, O.slices) * step * 1.5);
      const need = quick ? bw : Math.min(bw, span * 0.8, (ease ? ease.need : 12) * step);
      //
      let kb = last.k + span,
        due = kb - span * O.cen;
      if (B) due = Math.max(due, f1);
      if (again) {
        due = Math.max(now + need, B ? f1 : 0);
        kb = due + span * O.cen * O.lead2;
      }
      if (due < now + need) {
        due = now + need;
        kb = Math.max(kb, due + span * O.cen * (quick ? 0.7 : 1));
      }
      if (now >= due - bw - step * 0.5) {
        const frames = Math.max(1, Math.round((due - now) / step));
        const n = O.split ? Math.max(1, Math.min(ease ? ease.slices : O.slices, frames)) : 1;
        const h = kb - now,
          a = anchor(held ? t : t + h, predict(cam, h), info(last));
        if ((++trk.n & 3) === 0 || last.close) Object.assign(a, { close: 0 }, sceneInv(a.cam));
        if (quick) a.early = true;
        if (again) a.again = trk.tries;
        a.k = kb;
        a.fade = Math.max(2 * step, Math.min(span * O.fade, kb - due + span * (1 - O.cen)));
        a.due = due;
        job = begin(a);
        job.due = due;
        job.t0 = now;
        plan(job, n);
        if (job.now?.length) work(job, 0);
        else job.now = null;
        if (!job.done) guard(job);
      }
    }
    if (job) {
      const left = Math.max(1, Math.round((job.due - now) / step)),
        rem = job.parts.length - job.at;
      if (!job.done && (rem >= left || Math.round((now - job.t0) / step) % Math.max(1, Math.floor(left / rem)) === 0))
        work(job, job.at + Math.ceil(rem / left - 1e-6));
      if (job.done) {
        Q = job.a;
        job = null;
      }
    }
    if (S.log) S.log.push([+t.toFixed(3), +A.t.toFixed(3), B ? +B.t.toFixed(3) : 0, +geo(A, cam, f).toFixed(2)]);
    return B ? { a: A, b: B, u: Math.min(1, Math.max(0, (now - f0) / (f1 - f0))) } : { a: A, b: null, u: 0 };
  }
  //
  const hook = (eng.hook = function (p, name, a, b) {
    if (cap) {
      if (name === 'update') {
        if (p.name === 'physics') return H0.call(eng, p, name, a, b);
        if (!staticPart(p)) return;
        b.viewProj = cap.cvp;
        b.cullVP = cap.mw;
        b.views[0].planes = cap.planes;
        b.views[0].viewProj = cap.cvp;
        learn(p.name);
        each(p, a, b);
        const r = H0.call(eng, p, name, a, b);
        SINK = null;
        return r;
      }
      if (name === 'prepare' && staticPart(p)) {
        learn(p.name, 'prep');
        const r = H0.call(eng, p, name, a, b);
        SINK = null;
        return r;
      }
      return;
    }
    if (pend && name === 'update') {
      const { t, cam } = pend;
      pend = null;
      try {
        start(t, cam);
      } catch (x) {
        fail(x);
      }
    }
    //
    if (cur && staticPart(p) && (name === 'prepare' || name === 'update')) {
      if (name === 'prepare') {
        if (eagerPrep.has(p.name)) H0.call(eng, p, name, a, b);
        return;
      }
      if (eager.has(p.name)) H0.call(eng, p, name, a, b);
      each(p, a, b);
      return;
    }
    if (name === 'update') each(p, a, b);
    return H0.call(eng, p, name, a, b);
  });
  function fail(x) {
    SINK = null;
    console.warn('swift cache off:', (x && x.stack) || x);
    S.err = String((x && x.stack) || x);
    O.on = 0;
    cur = null;
    cap = null;
    clear();
  }
  function start(t, cam) {
    if (!G || G.iw !== eng.iw || G.ih !== eng.ih) alloc();
    const r = schedule(t, cam);
    if (!r) {
      S.live++;
      S.cur = null;
      return;
    }
    let { a, b, u } = r;
    if (b && u > 0.5) {
      [a, b] = [b, a];
      u = 1 - u;
    }
    if (b && u <= 0.002) b = null;
    cur = { a, b, u, exact: !!r.exact, bg: bgFor(a.slot, (b || a).slot) };
    S.cached++;
    S.cur = cur;
    S.W = W;
  }
  function capture(e, name, lst, view) {
    if (name !== 'opaque') return;
    cap.e = e;
    cap.list = lst.filter(isStatic);
    cap.view = view;
    throw STOP;
  }
  const drawPass = (eng.drawPass = function (e, name, lst, view, setup, desc) {
    if (cur && name === 'opaque') {
      if (cur.splat[0] || cur.splat[1]) {
        e.clearBuffer(G.zb, 0, eng.iw * eng.ih * (cur.splat[1] ? 8 : 4));
        const cp = e.beginComputePass({ label: 'swift-splat' });
        cp.setPipeline(spP);
        if (cur.splat[0]) {
          cp.setBindGroup(0, cur.a.slot.sp[0]);
          cp.dispatchWorkgroups(Math.ceil(G.aw / 8), Math.ceil(G.ah / 8));
        }
        if (cur.splat[1]) {
          cp.setBindGroup(0, cur.b.slot.sp[1]);
          cp.dispatchWorkgroups(Math.ceil(G.aw / 8), Math.ceil(G.ah / 8));
        }
        cp.end();
      }
      const ds = desc(false);
      ds.label = 'opaque';
      ds.timestampWrites = eng.prof.tw('opaque');
      const p = e.beginRenderPass(ds);
      setup(p);
      p.setPipeline(warpP);
      p.setBindGroup(1, cur.bg);
      p.draw(3);
      eng.draw(
        p,
        lst.filter((d) => !isStatic(d)),
        view,
      );
      p.end();
      return;
    }
    return D0.call(eng, e, name, lst, view, setup, desc);
  });
  X.frameUniform = (U, fr) => {
    if (cap) {
      U.set(cap.vp, 0);
      U.set(cap.nj, 16);
      U.set(cap.nj, 32);
      U.set(cap.inv, 48);
      U.set([G.aw, G.ah, 1 / G.aw, 1 / G.ah], 76);
      U[71] = cap.seed;
      FU0?.call(X, U, fr);
      cap.U = U.slice();
      return;
    }
    FU0?.call(X, U, fr);
    if (!cur) return;
    const cam = fr.cam,
      o = Array.from(cam.position),
      asp = eng.w / eng.h,
      f = 1 / Math.tan(fovR(cam) / 2);
    const V = viewM(cam, o);
    const fwd = nrm(sub(cam.target, o)),
      pt = [o[0] + fwd[0] * 10, o[1] + fwd[1] * 10, o[2] + fwd[2] * 10, 1];
    const cj = xf(U.subarray(0, 16), pt),
      cn = xf(U.subarray(32, 48), pt);
    const jx = cj[0] / cj[3] - cn[0] / cn[3],
      jy = cj[1] / cj[3] - cn[1] / cn[3];
    const C = mul(proj(f, asp, jx, jy), V),
      I = inv(C);
    const put = (i, a, w) => {
      const AM = mul(aProj(a), viewM(a.cam, o)),
        toA = mul(AM, I);
      W.set(toA, i * 36);
      W.set(mul(C, inv(AM)), i * 36 + 16);
      const dn = NEAR * Math.min(2, a.near * 2);
      let par = 0;
      for (const [x, y] of [
        [0, 0],
        [0.8, 0.8],
        [-0.8, -0.8],
        [0.8, -0.8],
      ]) {
        const p = xf(toA, [x, y, 0, 1]),
          q = xf(toA, [x, y, dn, 1]);
        par = Math.max(par, Math.hypot((p[0] / p[3] - q[0] / q[3]) * eng.iw, (p[1] / p[3] - q[1] / q[3]) * eng.ih) / 2);
      }
      cur.splat[i] = !cur.exact && par > O.flat;
      W.set([w, 1, par, cur.exact ? 2 : cur.splat[i] ? 1 : 0], i * 36 + 32);
    };
    const { a, b, u } = cur;
    cur.splat = [false, false];
    put(0, a, b ? 1 - u : 1);
    if (b) put(1, b, u);
    else W[36 + 33] = 0;
    const Tm = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, o[0], o[1], o[2], 1];
    W.set(mul(mul(Float64Array.from(U.subarray(16, 32)), Tm), I), 72);
    W.set(
      [
        eng.iw,
        eng.ih,
        1 / eng.iw,
        1 / eng.ih,
        G.aw,
        G.ah,
        1 / G.aw,
        1 / G.ah,
        O.filt,
        O.tol,
        O.mode,
        O.btol,
        O.k,
        O.shade,
        O.dbg,
        0,
        1,
        G.mx,
        G.my,
        0,
        O.push,
        O.floor,
        O.tint,
        0,
      ],
      88,
    );
    dev.queue.writeBuffer(wU, 0, W);
  };
  //
  const RS = eng.resolve,
    J0 = RS?.jitter;
  if (J0)
    RS.jitter = function (...a) {
      const j = J0.apply(RS, a);
      if (!cap) fj = j;
      return j;
    };
  let skipKey = '';
  const usable = () => {
    if (!O.on || eng.accumulate || eng.mode === 1 || eng.baking || !eng.T || eng.prof.serial) return false;
    //
    if (eng.seenWiden || Object.hasOwn(eng, 'opaqueList') || eng.hook !== hook || eng.skip.has('taa')) return false;
    if (eng.skip.size) {
      let key = '';
      for (const k of eng.skip) {
        if (STATIC.has(k)) return false;
        if (labels.has(k)) key += k + ',';
      }
      if (key !== skipKey) {
        skipKey = key;
        clear();
      }
    } else if (skipKey) {
      skipKey = '';
      clear();
    }
    return true;
  };
  //
  let outer = null;
  const front = function (e, name, lst, view, setup, desc) {
    return cur && name === 'opaque'
      ? drawPass(e, name, lst, view, setup, desc)
      : outer.call(eng, e, name, lst, view, setup, desc);
  };
  let asked = false;
  eng.render = function (t, cam) {
    cur = null;
    pend = null;
    fj = null;
    if (eng.scale !== eng.internalScale?.() && eng.internalScale) eng.resize(eng.w, eng.h, true);
    asked = !!eng.reset;
    if (usable()) pend = { t, cam };
    else {
      S.live++;
      if (trk) clear();
    }
    const o = eng.drawPass !== drawPass ? eng.drawPass : null;
    if (o) {
      outer = o;
      eng.drawPass = front;
    }
    try {
      return R0.call(eng, t, cam);
    } finally {
      cur = null;
      pend = null;
      if (o) {
        eng.drawPass = o;
        outer = null;
      }
    }
  };
  //
  alloc();
  if (LAY?.trackAt && eng.train?.frontS) {
    const s0 = eng.train.frontS(0),
      cam = { position: LAY.trackAt(s0, 30, 8), target: LAY.trackAt(s0 + 20, 0, 2), fovY: 40 };
    for (let i = 0; i < 3; i++) {
      const a = anchor(0, cam);
      begin(a);
      S.built--;
      drop(a);
    }
    //
    const ask = [...own.values()].filter((o) => o.ask.length && (o.p.update || o.p.prepare) && !eager.has(o.p.name));
    if (ask.length) {
      learning = true;
      try {
        for (const [t, ds, l] of [
          [9, 10, -25],
          [18, 20, 30],
        ]) {
          const s1 = eng.train.frontS(t),
            a = anchor(t, { position: LAY.trackAt(s1 + ds, l, 6), target: LAY.trackAt(s1, 0, 2), fovY: 45 });
          begin(a);
          S.built--;
          drop(a);
        }
      } finally {
        learning = false;
      }
      for (const o of ask) {
        const rd = [...o.reads],
          pr = o.odd || rd.some((r) => o.prep.has(r));
        if (pr || rd.some((r) => o.wrote.has(r))) eager.add(o.p.name);
        if (pr) eagerPrep.add(o.p.name);
      }
    }
  }
  clear();
  S.reset = () => {
    clear();
    eng.reset = true;
  };
  S.uninstall = () => {
    free();
    for (const [k, f] of [
      ['render', R0],
      ['hook', H0],
      ['drawPass', D0],
    ]) {
      if (eng.constructor.prototype[k] === f) delete eng[k];
      else eng[k] = f;
    }
    X.frameUniform = FU0;
    if (J0) RS.jitter = J0;
  };
  S.state = () => ({ A, B, Q, job, f0, f1, trk, liveSet });
  S.anchor = anchor;
  S.geo = geo;
  S.sceneInv = sceneInv;
  S.wakeDist = wakeDist;
  eng.swift = S;
  return S;
}

export default {
  name: 'swiftcache',
  bindings(dev, lt, eng) {
    if (!eng.baking && eng.params.read('swift.cache', 1) > 0)
      try {
        watchGPU(dev);
      } catch {}
    return [];
  },
  init(eng) {
    if (eng.baking) return null;
    if (
      eng.accumulate ||
      eng.mode === 1 ||
      eng.quality === 'ref' ||
      eng.isolate ||
      !(eng.params.read('swift.cache', 1) > 0)
    )
      return {
        ready() {
          plainHooks(eng);
        },
      };
    const pre = compile(eng);
    pre.catch(() => {});
    let S = null;
    return {
      async ready() {
        try {
          S = await install(eng, {}, pre);
        } catch (e) {
          console.warn('swift cache unavailable:', (e && e.message) || e);
          plainHooks(eng);
        }
      },
      dispose() {
        S?.uninstall();
      },
    };
  },
};
