//
import { CRAG_HOR, CRAG_SLOPE } from './crag.js';
import { SH, SV, SX, SZ, CRAG_FRAMES } from './frame2.js';

const FRAG = 2; //
export const RANGE_LAYOUT = [
  { binding: 0, visibility: FRAG, texture: { sampleType: 'float', viewDimension: '2d-array' } },
  { binding: 1, visibility: FRAG, texture: { sampleType: 'float', viewDimension: '2d-array' } },
  { binding: 2, visibility: FRAG, sampler: { type: 'filtering' } },
  { binding: 3, visibility: FRAG, sampler: { type: 'filtering' } },
];

function halve(src, n) {
  const m = n >> 1,
    out = new Uint8Array(m * m * 4),
    row = n * 4;
  for (let j = 0, o = 0; j < m; j++)
    for (let i = 0; i < m; i++, o += 4) {
      const k = j * 2 * row + i * 8;
      out[o] = (src[k] + src[k + 4] + src[k + row] + src[k + row + 4] + 2) >> 2;
      out[o + 1] = (src[k + 1] + src[k + 5] + src[k + row + 1] + src[k + row + 5] + 2) >> 2;
      out[o + 2] = (src[k + 2] + src[k + 6] + src[k + row + 2] + src[k + row + 6] + 2) >> 2;
      out[o + 3] = (src[k + 3] + src[k + 7] + src[k + row + 3] + src[k + row + 7] + 2) >> 2;
    }
  return out;
}

export function upload(device, label, n, layers, mips, keep) {
  const tex = device.createTexture({
    label,
    size: [n, n, layers.length],
    format: 'rgba8unorm',
    mipLevelCount: mips,
    usage: 4 | 2,
  });
  if (keep) keep(tex);
  writeLayers(device, tex, n, layers, mips, 0);
  return tex.createView({ dimension: '2d-array' });
}
export function writeLayers(device, tex, n, layers, mips, first) {
  layers.forEach((px, l0) => {
    const l = l0 + first;
    let a = px,
      s = n;
    for (let m = 0; m < mips; m++) {
      device.queue.writeTexture({ texture: tex, mipLevel: m, origin: [0, 0, l] }, a, { bytesPerRow: s * 4 }, [s, s, 1]);
      if (m < mips - 1) {
        a = halve(a, s);
        s >>= 1;
      }
    }
  });
}

export function rangeBindEntries(device, data) {
  const F = data.far,
    M = data.mid,
    D = data.detail,
    sz = D.size * D.size * 4;
  const maps = upload(device, 'rgMaps', F.nx, [F.m0, F.m1, F.g0, F.g1, M.m0, M.m1, M.g0, M.g1, F.g2], 6);
  const det = upload(
    device,
    'rgDetail',
    D.size,
    Array.from({ length: D.layers }, (_, l) => D.px.subarray(l * sz, (l + 1) * sz)),
    Math.log2(D.size) + 1,
  );
  const f = { magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 1 };
  return [
    { binding: 0, resource: maps },
    { binding: 1, resource: det },
    {
      binding: 2,
      resource: device.createSampler({ ...f, addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' }),
    },
    {
      binding: 3,
      resource: device.createSampler({ ...f, maxAnisotropy: 4, addressModeU: 'repeat', addressModeV: 'repeat' }),
    },
  ];
}

const topsel = CRAG_FRAMES.map(([T, V]) => {
  const a = T[0] * SX + T[2] * SZ,
    b = V[0] * SX + V[2] * SZ + V[1] * 0.3,
    l = Math.hypot(a, b);
  return (a * SX + b * SZ) / l;
});
const ti = topsel.indexOf(Math.max(...topsel));
export const RLOOK = { rock: 1.0, detail: 0.8, canopy: 1.0, larch: 0.55, snow: 0.0 };
export const rangeWGSL = (c0, c1, baked = false) => /* wgsl */ `
const TOPSEL = vec4f(${[0, 1, 2, 3].map((i) => (i === ti ? '1.0' : '0.0')).join(',')});
const CAN0 = ${c0.toFixed(1)}; const CAN1 = ${c1.toFixed(1)};
fn rgPos(w: vec3f) -> vec3f { return w * vec3f(${(-1 / SH).toFixed(5)}, ${(1 / SV).toFixed(5)}, ${(1 / SH).toFixed(5)}); }
fn rgDir(d: vec3f) -> vec3f { return vec3f(-d.x, d.y, d.z); }
fn rgCam() -> vec3f { return rgPos(frame.camPos.xyz); }
@group(1) @binding(0) var rgMaps: texture_2d_array<f32>;
@group(1) @binding(1) var rgDet: texture_2d_array<f32>;
@group(1) @binding(2) var rgClamp: sampler;
@group(1) @binding(3) var rgRep: sampler;

struct RangeSurf { albedo: vec3f, normal: vec3f, rough: f32, ao: f32, sunVis: f32, farAO: f32, wrap: f32, snow: f32, rock: f32, scree: f32, grass: f32, high: f32, model: f32 };

struct rgMapSet { m0: vec4f, m1: vec4f, g0: vec4f, g1: vec4f };

fn rgFetch(xz: vec2f, gx: vec2f, gy: vec2f, base: i32, o: f32, sc0: f32, bias: f32) -> rgMapSet {
  let sc = sc0;
  let uv = ((xz - o) * sc + 0.5) / 1024.0;
  let a = gx * sc / 1024.0 * bias; let b = gy * sc / 1024.0 * bias;
  var r: rgMapSet;
  r.m0 = textureSampleGrad(rgMaps, rgClamp, uv, base, a, b);
  r.m1 = textureSampleGrad(rgMaps, rgClamp, uv, base + 1, a, b);
  r.g0 = textureSampleGrad(rgMaps, rgClamp, uv, base + 2, a, b);
  r.g1 = textureSampleGrad(rgMaps, rgClamp, uv, base + 3, a, b);
  return r;
}

struct rgD { g: vec3f, h: f32, aux: f32, sh: f32 };

// Detail projected on the dominant axis planes, blended only near the switch.
fn rgTri(p: vec3f, n: vec3f, dx: vec3f, dy: vec3f, sc: f32, l: i32) -> rgD {
  var w = abs(n); w = w * w; w = w * w;
  w = max(w - 0.25 * max(w.x, max(w.y, w.z)), vec3f(0.0));
  w /= w.x + w.y + w.z;
  var r: rgD; r.g = vec3f(0.0); r.h = 0.0; r.aux = 0.0; r.sh = 0.0;
  let q = p * sc; let ex = dx * sc; let ey = dy * sc;
  if (w.y > 0.0) { let t = textureSampleGrad(rgDet, rgRep, q.xz, l, ex.xz, ey.xz) - 0.5; r.g += w.y * vec3f(t.x, 0.0, t.y); r.h += w.y * t.z; r.aux += w.y * t.w; }
  if (w.x > 0.0) { let t = textureSampleGrad(rgDet, rgRep, q.zy + 0.31, l, ex.zy, ey.zy) - 0.5; r.g += w.x * vec3f(0.0, t.y, t.x); r.h += w.x * t.z; r.aux += w.x * t.w; }
  if (w.z > 0.0) { let t = textureSampleGrad(rgDet, rgRep, q.xy + 0.67, l, ex.xy, ey.xy) - 0.5; r.g += w.z * vec3f(t.x, t.y, 0.0); r.h += w.z * t.z; r.aux += w.z * t.w; }
  let k = inverseSqrt(dot(w, w));
  r.g *= 2.0 * k; r.h *= k; r.aux *= k;
  return r;
}

// Craggy relief on one of four sheared side planes (see crag.js). The switch between planes is hard
// and follows an irregular line, so each scale costs one tap plus one for the baked sun horizon.
struct rgFrame { T: vec3f, V: vec3f, sel: vec4f, rise: f32 };
fn rgCragFrame(nc: vec3f, n: vec3f, jit: f32) -> rgFrame {
  var f: rgFrame;
  if (abs(nc.x) + jit > abs(nc.z)) {
    f.T = vec3f(0.0, 0.0, 1.0);
    if (nc.x > 0.0) { f.V = vec3f(-0.6, 0.8, 0.0); f.sel = vec4f(0.0, 0.0, 1.0, 0.0); } else { f.V = vec3f(0.6, 0.8, 0.0); f.sel = vec4f(0.0, 0.0, 0.0, 1.0); }
  } else {
    f.T = vec3f(1.0, 0.0, 0.0);
    if (nc.z > 0.0) { f.V = vec3f(0.0, 0.8, -0.6); f.sel = vec4f(1.0, 0.0, 0.0, 0.0); } else { f.V = vec3f(0.0, 0.8, 0.6); f.sel = vec4f(0.0, 1.0, 0.0, 0.0); }
  }
  let L = rgDir(frame.sunDir.xyz); let nl = dot(n, L);
  let rs = max(nl, 0.0) / sqrt(max(1.0 - nl * nl, 0.05));
  // compressed so that crevices keep some shadow on faces lit head-on
  f.rise = 0.22 + 1.4 * rs / (1.0 + 0.7 * rs);
  return f;
}
// sh = fraction of sunlight blocked by the relief.
fn rgCrag(f: rgFrame, p: vec3f, dx: vec3f, dy: vec3f, sc: f32, off: vec2f, k: f32) -> rgD {
  let uv = vec2f(dot(p, f.T), dot(p, f.V)) * sc + off;
  let a = vec2f(dot(dx, f.T), dot(dx, f.V)) * sc; let b = vec2f(dot(dy, f.T), dot(dy, f.V)) * sc;
  let t = textureSampleGrad(rgDet, rgRep, uv, 0, a, b) - 0.5;
  let hz = dot(textureSampleGrad(rgDet, rgRep, uv, 2, a, b), f.sel) * ${CRAG_HOR.toFixed(2)};
  var r: rgD;
  r.g = (f.T * t.x + f.V * t.y) * ${(2 * CRAG_SLOPE).toFixed(2)} * k;
  r.h = t.z * 5.0; r.aux = t.w * 5.0;
  r.sh = smoothstep(-0.1, 0.15, hz * k * 1.3 - f.rise);
  return r;
}

// Frame for the lower slopes: the side planes on steep ground, a top plane elsewhere.
// Seen from above, the sun lies along nearly the same texture direction as in frame 1, so that horizon serves.
fn rgLowFrame(nc: vec3f, n: vec3f, jit: f32) -> rgFrame {
  var f = rgCragFrame(nc, n, jit);
  if (nc.y + jit > 0.8) { f.T = vec3f(1.0, 0.0, 0.0); f.V = vec3f(0.0, 0.0, 1.0); f.sel = TOPSEL; }
  // squeezing v undoes the downhill stretch of the shards
  f.V *= 1.7;
  return f;
}

// Eroded country: cover follows the simulated history; relief comes first from the landform.
fn rangeBaked(p: vec3f, n: vec3f, fw: f32, dx: vec3f, dy: vec3f, M: rgMapSet, X: vec4f) -> RangeSurf {
  let fuv = ((p.xz + 8192.0) / 16.0 + 0.5) / 1024.0;
  let bn = -(M.g0.xy * 2.0 - 1.0);
  let Nb = vec3f(bn.x, sqrt(max(1.0 - dot(bn, bn), 0.02)), bn.y);
  let N0 = normalize(mix(n, Nb, smoothstep(1500.0, 1630.0, max(abs(p.x), abs(p.z)))));
  let pot = (M.g1.x - 0.5) * 6.0 + ${RLOOK.snow.toFixed(2)};
  let tone = M.g1.y; let cav = (M.g1.z - 0.5) * 2.5; let larch = M.g1.w;
  let flow = M.m1.y; let lush = M.m1.z; let cavB = (X.w - 0.5) * 2.5;
  let foot = max(fw, 1e-3); let filt = smoothstep(6.0, 40.0, foot);
  let V = normalize(rgCam() - p);
  let ouv = p.xz + p.y * vec2f(0.3, -0.25); let odx = dx.xz + dx.y * vec2f(0.3, -0.25); let ody = dy.xz + dy.y * vec2f(0.3, -0.25);
  let S = textureSampleGrad(rgDet, rgRep, ouv / 300.0, 3, odx / 300.0, ody / 300.0);
  let srel = (S.z - 0.5) * 2.5; let saux = (S.w - 0.5) * 2.5;
  let hi = smoothstep(500.0, 1200.0, p.y);
  let cb = -(textureSampleLevel(rgMaps, rgClamp, fuv, 2, 2.5).xy * 2.0 - 1.0);
  let Nc = vec3f(cb.x, sqrt(max(1.0 - dot(cb, cb), 0.02)), cb.y);
  var F = rgCragFrame(Nc, N0, 0.08 * srel);
  if (Nc.y + 0.06 * srel > 0.85) { F.T = vec3f(1.0, 0.0, 0.0); F.V = vec3f(0.0, 0.0, 1.0); F.sel = TOPSEL; } else { F.V *= 1.3; F.T *= 1.1; }
  let dk = ${RLOOK.detail.toFixed(2)} * mix(0.6, 1.2, X.y) * mix(1.35, 1.0, hi);
  let A = rgCrag(F, p, dx * 0.6, dy * 0.6, 1.0 / 900.0, vec2f(0.1, 0.3), 1.3 * dk);
  let B = rgCrag(F, p, dx * 0.6, dy * 0.6, 1.0 / 330.0, vec2f(0.61, 0.17), 1.1 * dk);
  let G = A.g + B.g; let rel = A.h * 0.6 + B.h * 0.5; let tv = A.aux * 0.35 + B.aux * 0.3;
  let csh = 1.0 - (1.0 - A.sh) * (1.0 - B.sh);
  let bare0 = saturate(M.m0.x + M.m0.y);
  let edgeK = saturate(4.0 * bare0 * (1.0 - bare0) * 1.3);
  let bw = mix(0.1, 0.45, filt);
  let bare = smoothstep(0.5 - bw, 0.5 + bw, bare0 + (rel * 0.4 + srel * 0.2) * edgeK);
  let rs0 = M.m0.x / max(bare0, 1e-3); let rk = 4.0 * rs0 * (1.0 - rs0);
  let rs = mix(rs0, smoothstep(0.3, 0.7, rs0 + rel * 0.5 * rk), rk);
  let rock = bare * rs; let scree = bare - rock; let grass = 1.0 - bare;
  let Nr = normalize(N0 - (G - N0 * dot(G, N0)));
  let steepK = 1.0 - smoothstep(0.55, 0.85, N0.y);
  let sp = clamp(pot, -2.5, 1.8) - (A.h * 0.9 + B.h * 0.15 + 0.2 * tv) * mix(0.25, 0.45, steepK) + (Nr.y - N0.y) * 0.3;
  let sw = 0.05 + 0.2 * filt;
  let snow = smoothstep(-sw, sw, sp) * smoothstep(-2.2, -1.6, pot);
  // crisp grey rock, a touch warm against the blue of the air; beds vary along one shared dip
  let bed = sin((p.y * 0.85 - p.x * 0.15 + p.z * 0.0875) / 70.0 + srel);
  var cRock = mix(vec3f(0.10, 0.096, 0.09), vec3f(0.17, 0.162, 0.152), tone) * ${RLOOK.rock.toFixed(2)};
  cRock *= max(1.15 + 0.45 * tv + 0.3 * rel + 0.08 * bed + 0.2 * saturate(-cav) - 0.35 * saturate(cav) - 0.2 * flow, 0.4);
  cRock *= mix(0.7 * max(1.0 + 0.25 * rel + 0.12 * bed, 0.5), 1.0, hi);
  let cScree = vec3f(0.165, 0.158, 0.15) * max(1.0 + 0.15 * B.h + 0.2 * tv + 0.1 * srel, 0.5) * mix(0.85, 1.0, hi);
  var cGrass = mix(vec3f(0.12, 0.105, 0.07), vec3f(0.07, 0.08, 0.045), smoothstep(0.25, 0.75, lush + 0.2 * saux));
  cGrass = mix(cGrass, vec3f(0.10, 0.065, 0.045), 0.5 * smoothstep(0.05, 0.2, X.z - 0.5 + 0.08 * saux));
  cGrass *= max(1.0 + 0.2 * srel + 0.15 * B.h, 0.5);
  var alb = cRock * rock + cScree * scree + cGrass * grass;
  var g = G * (rock + 0.35 * scree + 0.3 * grass);
  var ao = 1.0 - 0.5 * rock * saturate(-rel * 0.9);
  var vis = 1.0 - csh * (0.9 * rock + 0.3 * scree + 0.2 * grass);
  var wrap = 0.0;
  let dens = M.m0.w * smoothstep(CAN0 - 300.0, CAN0 + 150.0, length(p.xz) * 1.25);
  if (dens > 0.01) {
    let sc = 1.0 / 220.0;
    let C = textureSampleGrad(rgDet, rgRep, ouv * sc, 1, odx * sc, ody * sc);
    let cov = 1.0 - exp(-dens * 3.6 / max(dot(V, N0), 0.3));
    let res = 1.0 - smoothstep(3.0, 14.0, foot);
    let C3 = textureSampleGrad(rgDet, rgRep, ouv / 520.0 + 0.4, 1, odx / 520.0, ody / 520.0);
    let stand = 0.5 * (C.z + C3.z);
    let crown = mix(1.0, smoothstep(0.0, 0.4, C.z + (dens - 0.45) * 0.8), res * 0.6);
    let k = saturate(cov * crown * 1.2) * (1.0 - bare);
    let share = smoothstep(0.4, 0.6, larch + (C3.w - 0.5) * 0.6 + 0.2 * saux) * ${RLOOK.larch.toFixed(2)};
    let cc = mix(vec3f(0.028, 0.042, 0.02), vec3f(0.12, 0.088, 0.032), share) * mix(0.6 + 0.8 * C3.z, 0.3 + 1.7 * stand, res) * max(1.0 + 0.25 * srel + 0.2 * (X.z - 0.5) * 2.0, 0.5) * ${RLOOK.canopy.toFixed(2)};
    alb = mix(alb, cc, k);
    let cs = C.xy * 2.0 - 1.0;
    let cs3 = C3.xy * 2.0 - 1.0;
    g = mix(g, vec3f(cs.x + cs3.x, 0.0, cs.y + cs3.y) * 1.0 + G * 0.7, k);
    ao = mix(ao, 0.45 + 0.8 * stand, k); vis = mix(vis, mix(1.0, 0.5 + 0.8 * C.z, res), k); wrap = 0.2 * k;
  }
  // middle slopes: bring out spurs and draws against the broad form
  let midK = 1.0 - hi;
  let wb = -(textureSampleLevel(rgMaps, rgClamp, fuv, 2, 4.0).xy * 2.0 - 1.0);
  let Nw = normalize(vec3f(wb.x, sqrt(max(1.0 - dot(wb, wb), 0.02)), wb.y));
  g -= (N0 - Nw) * 1.2 * midK;
  alb *= max(1.0 - 0.35 * clamp(cav + cavB, -1.0, 1.0) * midK, 0.5);
  var o: RangeSurf;
  o.albedo = mix(alb, vec3f(0.84, 0.84, 0.85), snow);
  g = mix(g, G * 0.25, snow);
  o.normal = normalize(N0 - (g - N0 * dot(g, N0)));
  o.rough = mix(1.0, 0.7, snow); o.ao = mix(ao, 1.0, snow * 0.7); o.wrap = mix(wrap, 0.05, snow);
  o.sunVis = mix(vis, 1.0 - 0.4 * csh, snow);
  o.farAO = mix(M.g0.w * mix(1.0, 0.8, hi * rock) * (1.0 - 0.3 * saturate(cav)), 1.15, snow * 0.8);
  o.high = max(hi, 0.85); o.model = clamp(-0.8 * cav - 0.5 * cavB - 0.4 * rel * (0.5 + 0.5 * rock), -1.3, 1.2);
  o.snow = snow; o.rock = rock; o.scree = scree; o.grass = grass;
  return o;
}

fn rangeSurface(p: vec3f, n: vec3f, fw: f32, dx: vec3f, dy: vec3f) -> RangeSurf {
  let e = min(min(p.x + 2048.0, p.z + 2048.0), min(2044.0 - p.x, 2044.0 - p.z));
  let wm = smoothstep(40.0, 320.0, e);
  var M: rgMapSet;
  var clr = 0.0;
  if (wm < 1.0) { M = rgFetch(p.xz, dx.xz, dy.xz, 0, -8192.0, 1.0 / 16.0, 0.5); clr = (M.g0.z - 0.5) * 120.0; }
  if (wm > 0.0) {
    let B = rgFetch(p.xz, dx.xz, dy.xz, 4, -2048.0, 0.25, 0.7);
    let c2 = (B.g0.z - 0.5) * 40.0;
    if (wm >= 1.0) { M = B; clr = c2; }
    else { M.m0 = mix(M.m0, B.m0, wm); M.m1 = mix(M.m1, B.m1, wm); M.g0 = mix(M.g0, B.g0, wm); M.g1 = mix(M.g1, B.g1, wm); clr = mix(clr, c2, wm); }
  }
  let fuv = ((p.xz + 8192.0) / 16.0 + 0.5) / 1024.0;
  let X = textureSampleLevel(rgMaps, rgClamp, fuv, 8, 1.0);
  ${baked ? 'if (length(p.xz) * 1.25 > 1250.0 + 150.0 * (M.m1.z - 0.5)) { return rangeBaked(p, n, fw, dx, dy, M, X); }' : ''}
  let warm = X.x; let brkK = X.y; let vary = X.z - 0.5; let cavB = (X.w - 0.5) * 2.5;
  // Outside the reach the host reshapes, shade with the baked full-resolution normal so a coarse mesh keeps its relief.
  let bn = -(M.g0.xy * 2.0 - 1.0);
  let Nb = vec3f(bn.x, sqrt(max(1.0 - dot(bn, bn), 0.02)), bn.y);
  let away = smoothstep(1500.0, 1630.0, max(abs(p.x), abs(p.z)));
  let N0 = normalize(mix(n, Nb, away));
  let pot = (M.g1.x - 0.5) * 6.0;
  let tone = M.g1.y; let cav = (M.g1.z - 0.5) * 2.5; let larch = M.g1.w;
  let flow = M.m1.y; let lush = M.m1.z; let wet = M.m1.w;
  let foot = max(fw, 1e-3);
  let V = normalize(rgCam() - p);

  let ouv = p.xz + p.y * vec2f(0.3, -0.25);
  let odx = dx.xz + dx.y * vec2f(0.3, -0.25); let ody = dy.xz + dy.y * vec2f(0.3, -0.25);
  let S = textureSampleGrad(rgDet, rgRep, ouv / 260.0, 3, odx / 260.0, ody / 260.0);
  let srel = (S.z - 0.5) * 2.5; let saux = (S.w - 0.5) * 2.5;
  let sg = vec3f(S.x * 2.0 - 1.0, 0.0, S.y * 2.0 - 1.0);

  let bare0 = M.m0.x + M.m0.y;
  let dc = length(p.xz);
  let dens = M.m0.w * smoothstep(CAN0, CAN1, dc * 1.250);
  let hi = smoothstep(300.0, 1100.0, p.y);
  var G = vec3f(0.0); var rel = 0.0; var tv = 0.0; var groove = 0.0; var msh = 0.0; var fine = 0.0; var csh = 0.0;
  // weight of the lower-slope treatment; the high peaks keep theirs
  let low = 1.0 - smoothstep(750.0, 1050.0, p.y);
  var lA = 0.0; var lB = 0.0; var lT = 0.0; var nz1 = vec2f(0.0); var nz2 = vec4f(0.0);
  if (bare0 > 0.02 || pot > -2.2 || low > 0.0) {
    // broad orientation picks the projection so it does not flicker across small relief
    let cb = -(textureSampleLevel(rgMaps, rgClamp, fuv, 2, 2.5).xy * 2.0 - 1.0);
    let Nc = vec3f(cb.x, sqrt(max(1.0 - dot(cb, cb), 0.02)), cb.y);
    // every high face carries craggy relief; lower slopes carry a finer, squarer copy
    var steep = smoothstep(0.97, 0.88, Nc.y) * smoothstep(450.0, 850.0, p.y);
    // on the lower slopes each pixel takes one relief set, switching along an irregular line
    let useLow = low > 0.0 && steep + 0.3 * srel < 0.5;
    if (low > 0.0) { steep = select(1.0, 0.0, useLow); }
    let calm = smoothstep(0.1, 0.8, brkK);
    if (steep > 0.0) {
      // Outside the westward sector the frame facing the site is preferred and stands steeper, so that
      // oblique and near-vertical faces seen from the line do not smear.
      let toSite = normalize(vec3f(-p.x, 0.0, -p.z) + vec3f(0.0, 0.0, 1e-4));
      // away from the northern range (see outerWeight in relief.js) the shards lose their downhill stretch
      let outer = smoothstep(-0.1, -0.45, -p.z / max(length(p.xz), 1.0)) > 0.5 + 0.3 * srel;
      let facing = !outer && p.x / max(dc, 1.0) + 0.08 * srel < 0.6;
      var F = rgCragFrame(select(Nc, mix(Nc, toSite * 0.8 + vec3f(0.0, 0.6, 0.0), 0.55), facing), N0, 0.08 * srel);
      let fk = select(0.0, 1.0, facing);
      if (outer) { F.V *= 1.6; F.T *= 0.9; }
      var Fb = F; var ga = vec3f(0.0);
      if (facing) {
        let Vu = normalize(normalize(vec3f(F.V.x, 0.0, F.V.z)) * 0.5 + vec3f(0.0, 1.0, 0.0));
        F.V = Vu; F.T *= 1.15; Fb.V = Vu * 1.4; ga = Vu * 0.3;
      } else { F.T *= 1.35; F.V *= 0.7; Fb = F; }
      let A = rgCrag(F, p, dx * 0.6, dy * 0.6, mix(1.0 / 1500.0, 1.0 / 2400.0, fk), vec2f(0.0), mix(mix(1.0, 1.5, calm), mix(1.3, 1.8, calm), fk));
      let B = rgCrag(Fb, p, dx * 0.6, dy * 0.6, mix(1.0 / 610.0, 1.0 / 760.0, fk), vec2f(0.21, 0.63), mix(mix(0.9, 1.3, calm), 1.1, fk));
      G = (A.g + B.g) * steep * select(1.0, 0.75, outer);
      G -= ga * (dot(G, ga) / 0.09);
      groove = A.h * steep * mix(1.0, 0.7, fk); fine = B.h * steep;
      rel = (A.h * 0.6 * mix(0.6, 1.0, calm) + B.h * 0.5) * steep;
      tv = (A.aux * 0.35 + B.aux * 0.25) * steep;
      csh = (1.0 - (1.0 - A.sh) * (1.0 - B.sh)) * steep;
      lA = A.h; lB = B.h; lT = tv; nz1 = vec2f(saux, srel) * 1.5; nz2 = vec4f(0.8 * B.h, -0.8 * A.aux, 0.0, 0.0);
    }
    if (useLow) {
      let F = rgLowFrame(normalize(mix(Nc, N0, 0.5)), N0, 0.06 * srel);
      let A = rgCrag(F, p, dx * 0.8, dy * 0.8, 1.0 / 420.0, vec2f(0.43, 0.17), 0.95);
      let B = rgCrag(F, p, dx * 0.8, dy * 0.8, 1.0 / 160.0, vec2f(0.71, 0.29), 0.9);
      lA = A.h; lB = B.h; lT = A.aux * 0.35 + B.aux * 0.3;
      let Gl = A.g + B.g;
      let uv = vec2f(dot(p, F.T), dot(p, F.V)); let a = vec2f(dot(dx, F.T), dot(dx, F.V)); let b = vec2f(dot(dy, F.T), dot(dy, F.V));
      nz1 = vec2f(saux, srel) * 1.5;
      nz2 = textureSampleGrad(rgDet, rgRep, (uv.yx + 30.0) / 140.0, 3, a.yx / 140.0, b.yx / 140.0);
      nz2 = vec4f((nz2.z - 0.5) * 5.0, (nz2.w - 0.5) * 5.0, (nz2.x - 0.5) * 0.6, 0.5);
      G = Gl - F.V * (dot(Gl, F.V) * 0.14); rel = lA * 0.6 + lB * 0.5; tv = lT; csh = 1.0 - (1.0 - A.sh) * (1.0 - B.sh);
      // snow keeps the relief it had
      if (pot > -2.2) {
        let C = rgTri(p, N0, dx, dy, 1.0 / 340.0, 4);
        groove = C.h * 2.5; fine = C.h * 2.0;
      }
    }
    if (steep < 1.0 && low <= 0.0) {
      let C = rgTri(p, N0, dx, dy, 1.0 / 340.0, 4);
      let w = 1.0 - steep;
      G += C.g * w * 1.1; rel += C.h * 4.0 * w; groove += C.h * 2.5 * w; fine += C.h * 2.0 * w; tv += C.aux * 1.5 * w;
      msh -= C.h * 1.5 * w;
    }
  }

  // cover: rock breaks through on ribs, soil collects in hollows
  let grav = M.m0.z;
  let filt = smoothstep(6.0, 40.0, foot);
  let edgeK = saturate(4.0 * bare0 * (1.0 - bare0) * 1.3);
  let bw = mix(0.12, 0.5, filt);
  var bare = smoothstep(0.5 - bw, 0.5 + bw, bare0 + (rel * 0.45 + srel * 0.2) * edgeK);
  var rs = M.m0.x / max(bare0, 1e-3);
  let rk = 4.0 * rs * (1.0 - rs);
  rs = mix(rs, smoothstep(0.3, 0.7, rs + rel * 0.5 * rk), rk);
  var stony = 0.0;
  if (low > 0.0) {
    // a broad rockiness field, cut by the relief so that rock and turf interlock
    let sl = sqrt(max(1.0 - N0.y * N0.y, 0.0)) / max(N0.y, 0.2);
    let open = smoothstep(10.0, 110.0, p.y) * (1.0 - 0.8 * saturate(M.m0.w * 1.5)) * smoothstep(150.0, 400.0, dc);
    let slopeK = smoothstep(0.35, 0.9, sl);
    let rky = mix(-0.7, 0.6, bare0) + open * (0.5 * slopeK + 0.25 * saturate(-cav) - 0.15 * saturate(cav)) * (1.0 - bare0)
            - (0.35 * (1.0 - slopeK) + 0.3 * saturate(cav)) * bare0 * (1.0 - smoothstep(600.0, 1000.0, p.y));
    let cut = 0.35 * lA + 0.25 * lB + 0.4 * nz1.x + 0.25 * nz2.x + 0.6 * lT;
    let lw = mix(0.08, 0.6, filt);
    let gate = mix(smoothstep(0.0, 0.3, bare0), 1.0, open);
    let bl = smoothstep(-lw, lw, rky + cut) * gate;
    stony = smoothstep(-0.9, 0.0, rky + 0.5 * cut) * gate * low;
    bare = mix(bare, bl, low);
    rs = mix(rs, mix(0.85, rs, smoothstep(0.1, 0.5, bare0)), low);
  }
  let rock = bare * rs; let scree = bare * (1.0 - rs);
  let grass = max(1.0 - bare - grav, 0.0);

  let Gt = G - N0 * dot(G, N0);
  let Nr = normalize(N0 - Gt);
  // snow fills grooves and ledges first; on steep ground only thin streaks remain
  let steepK = 1.0 - smoothstep(0.55, 0.85, N0.y);
  // the deepest cover is capped so that crests of the relief still break through inside a field
  let pc = clamp(pot, -2.5, 1.6) - 0.35 * saturate(-cav * 1.5) * hi;
  // outside the cover only the deepest grooves take snow, which avoids loose flecks
  let gr = select(groove, 0.4 * groove, groove < 0.0 && pot < 0.0);
  let brk = (gr + 0.3 * tv) * mix(0.25, 0.55, steepK) + fine * mix(0.08, 0.22, steepK) - (Nr.y - N0.y) * 0.2;
  let sp = pc - brk;
  let sw = 0.03 + 0.2 * filt;
  let snow = smoothstep(-sw, sw, sp) * smoothstep(-2.2, -1.6, pot);

  // keep albedo near neutral (R/B 1.0-1.14); warmth comes from the sun
  var cRock = mix(vec3f(0.093, 0.093, 0.093), vec3f(0.165, 0.163, 0.162), tone);
  cRock *= mix(vec3f(1.0), vec3f(1.05, 1.0, 0.95), warm);
  cRock *= max(1.28 + 0.5 * tv + 0.3 * rel + 0.12 * saturate(-cav) - 0.3 * saturate(cav) * (0.4 + flow), 0.45);
  // low outcrops weather toward the soil around them
  cRock = mix(vec3f(0.105, 0.104, 0.103) * max(1.0 + 0.35 * tv + 0.18 * rel, 0.4), cRock, hi);
  cRock = mix(cRock, vec3f(0.119) * max(1.0 + 0.5 * tv + 0.3 * rel + 0.1 * nz1.y - 0.2 * saturate(cav), 0.45), low * (1.0 - 0.6 * hi));
  var cScree = mix(vec3f(0.14, 0.136, 0.13), mix(vec3f(0.115), vec3f(0.157), tone) * mix(vec3f(1.0), vec3f(1.05, 1.0, 0.95), warm), hi) * (1.0 + 0.12 * srel + 0.06 * rel);

  cScree = mix(cScree, vec3f(0.15, 0.146, 0.142) * max(1.0 + 0.3 * lB + 0.3 * lT + 0.12 * nz2.y, 0.5), low);

  // alpine meadow: straw on dry sunny ground, olive in hollows, russet dwarf shrubs, grey-green high turf
  let lu = lush + 0.3 * flow + 0.15 * saux;
  var cGrass = mix(vec3f(0.16, 0.142, 0.1), vec3f(0.085, 0.095, 0.055), smoothstep(0.2, 0.8, lu));
  let alp = smoothstep(120.0, 450.0, p.y);
  let shrub = smoothstep(0.02, 0.14, vary + 0.08 * saux + 0.06 * srel) * alp * (1.0 - smoothstep(650.0, 950.0, p.y));
  cGrass = mix(cGrass, vec3f(0.115, 0.075, 0.055), 0.65 * shrub);
  let heath = smoothstep(0.05, 0.18, -vary + 0.08 * srel - 0.05 * cavB) * alp;
  cGrass = mix(cGrass, vec3f(0.07, 0.068, 0.04), 0.6 * heath);
  cGrass = mix(cGrass, vec3f(0.13, 0.118, 0.085), 0.6 * smoothstep(650.0, 1100.0, p.y));
  cGrass = mix(cGrass * (1.0 + 0.16 * srel), vec3f(0.105, 0.092, 0.068), 0.45 * M.m0.w * (1.0 - smoothstep(400.0, 900.0, dc)));
  cGrass = mix(cGrass, cRock * 1.1, 0.25 * saturate(bare0 * 2.0));
  if (low > 0.0) {
    // muted turf: dull straw, grey olive, dark dwarf shrubs, mottled at several scales
    let l2 = lu + 0.14 * nz1.y + 0.1 * nz2.x + 0.06 * lA;
    var c = mix(vec3f(0.132, 0.12, 0.096), vec3f(0.08, 0.088, 0.06), smoothstep(0.25, 0.75, l2));
    c = mix(c, vec3f(0.115, 0.08, 0.058), 0.5 * shrub);
    c = mix(c, vec3f(0.07, 0.07, 0.052), 0.5 * heath);
    c = mix(c, vec3f(0.125, 0.118, 0.098), 0.6 * smoothstep(650.0, 1100.0, p.y));
    let tuft = smoothstep(0.2, 1.1, nz2.y + 0.6 * nz1.x + 0.3 * lB);
    c = mix(c, vec3f(0.055, 0.058, 0.04), 0.55 * tuft);
    c *= max(1.0 + 0.2 * nz2.x + 0.15 * nz1.x + 0.22 * lB + 0.1 * lA + 0.4 * lT - 0.3 * nz2.z, 0.5);
    // stony ground around outcrops and on steep turf
    let stones = saturate(stony * (0.55 + 0.5 * lB + 0.3 * nz2.x - 0.6 * nz2.z));
    c = mix(c, vec3f(0.14, 0.136, 0.13) * max(1.0 + 0.25 * lB, 0.5), 0.75 * stones);
    c = mix(c, vec3f(0.105, 0.088, 0.064) * max(1.0 + 0.15 * lB, 0.5), 0.45 * M.m0.w * (1.0 - smoothstep(400.0, 900.0, dc)));
    cGrass = mix(cGrass, c, low);
  }

  cGrass *= mix(vec3f(1.14, 1.12, 1.08), vec3f(1.0), hi);
  // high crests catch light, gullies stay dark
  cRock *= mix(1.0, 1.0 + 0.22 * saturate(-cav) - 0.3 * saturate(cav) - 0.15 * saturate(cavB), hi);
  var alb = ((cRock * rock + cScree * scree) * mix(1.2, 1.0, hi) + vec3f(0.22, 0.22, 0.22) * grav + cGrass * grass) * (1.0 - 0.3 * wet);
  var ao = 1.0 - 0.5 * rock * saturate(-rel * 0.9);
  ao -= low * (0.3 * scree + 0.2 * grass) * saturate(-rel * 0.9);
  var wrap = 0.0;
  let calmL = mix(1.0, clamp(0.8 + 0.25 * nz1.y, 0.45, 1.1), low * (1.0 - hi));
  var g = G * (rock * calmL + mix(mix(0.3, 0.6, hi), 0.7, low) * scree + low * grass * (0.25 + 0.3 * stony)) + sg * (0.5 * (grass + scree + grav) * smoothstep(0.1, 0.6, foot));

  // distant canopy where the forest module thins out
  if (dens > 0.01) {
    let sc = 1.0 / 260.0;
    let C = textureSampleGrad(rgDet, rgRep, ouv * sc, 1, odx * sc, ody * sc);
    // visible ground fraction through a Poisson stand (after Bruneton & Neyret 2012)
    let cov = 1.0 - exp(-dens * 3.2 / max(dot(V, N0), 0.3));
    let res = 1.0 - smoothstep(1.5, 7.0, foot);
    let crown = mix(1.0, smoothstep(0.0, 0.4, C.z + (dens - 0.45) * 0.8), res * 0.6);
    let k = saturate(cov * crown * 1.2) * (1.0 - bare);
    let share = smoothstep(0.3, 0.7, larch + (C.w - 0.5) * 0.4 + 0.06 * saux);
    let cc = mix(vec3f(0.030, 0.040, 0.022), vec3f(0.135, 0.098, 0.034), share) * mix(0.92, 0.7 + 0.5 * C.z, res);
    alb = mix(alb, cc, k);
    let cs = C.xy * 2.0 - 1.0;
    g = mix(g, vec3f(cs.x, 0.0, cs.y) * 0.6, k);
    ao = mix(ao, 0.8, k);
    wrap = 0.25 * k;
  }

  alb = mix(alb, mix(vec3f(0.68, 0.70, 0.74), vec3f(0.78, 0.80, 0.84), smoothstep(0.0, 0.4, sp)), snow);
  g = mix(g, G * 0.3, snow);

  var o: RangeSurf;
  o.albedo = alb;
  o.normal = normalize(N0 - (g - N0 * dot(g, N0)));
  o.rough = mix(1.0, 0.7, snow); o.ao = mix(ao, 1.0, snow * 0.7); o.wrap = mix(wrap, 0.05, snow);
  let nl = saturate(dot(N0, rgDir(frame.sunDir.xyz)));
  let micro = saturate(1.0 - 1.4 * (msh - 0.15 - 0.7 * nl));
  o.sunVis = mix(1.0, micro, 0.85 * rock * (1.0 - snow)) * (1.0 - csh * mix(0.95 * rock * calmL + 0.6 * scree + low * grass * (0.15 + 0.3 * stony), 0.5, snow));
  o.farAO = mix(M.g0.w, M.g0.w * 0.75, hi * rock * (1.0 - snow)) * (1.0 - 0.3 * hi * saturate(cav));
  // relief read through cavity and the tilt of each facet, kept independent of the light so it survives haze
  o.high = hi; o.model = clamp(-0.45 * cav - 0.2 * cavB - 0.35 * rel * rock, -1.2, 1.0);
  o.snow = snow; o.rock = rock; o.scree = scree + grav; o.grass = grass;
  return o;
}
`;
