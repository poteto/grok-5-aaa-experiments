import { unpackAB } from '../engine/zstd.js';

import { GEO_WGSL } from './geology.js';
import { OFF } from './off.js';

const on = (t) => (OFF.includes(t) ? 0 : 1);
export const STK_LOOK = {
  stkShade: on('stkshade'),
  stkRelief: on('stkrelief'),
  stkBake: on('stkbake'),
  stkWet: on('stkwet'),
  stkGrow: 0.7 * on('stkgrow'),
  stkGain: 0.7,
  stkKey: 0.6,
  stkSheen: 1.4,
  stkStain: 1.0,
  stkBounce: 1.0,
  stkClay: 0,
  stkDbg: 0,
};
const KEYS = Object.keys(STK_LOOK);
export const stkUniforms = (L) => {
  const u = new Float32Array(16);
  KEYS.forEach((k, i) => {
    u[i] = L[k] ?? STK_LOOK[k];
  });
  return u;
};

async function asset(name) {
  let buf = await (await fetch(new URL('../../assets/stonefx/' + name, import.meta.url))).arrayBuffer();
  const h8 = new Uint8Array(buf, 0, 2);
  buf = await unpackAB(buf);
  return buf;
}
export async function stkTexture(ctx) {
  const d = ctx.device,
    px = new Uint8Array(await asset('relief.bin'));
  const t = d.createTexture({
    label: 'stkRelief',
    size: [256, 256, 2],
    format: 'rgba8unorm',
    mipLevelCount: 9,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  });
  d.queue.writeTexture({ texture: t }, px, { bytesPerRow: 1024, rowsPerImage: 256 }, [256, 256, 2]);
  const enc = d.createCommandEncoder();
  ctx.engine.mipGen.generate(enc, t, 2);
  d.queue.submit([enc.finish()]);
  return t.createView({ dimension: '2d-array' });
}

const KEEP_HOST = [23];
export async function swapStacks(D) {
  if (!on('stkgeo')) return D;
  const buf = await asset('stacks.bin');
  const u = new Uint8Array(buf),
    hl = new DataView(buf).getUint32(0, true);
  const H = JSON.parse(new TextDecoder().decode(u.subarray(4, 4 + hl)));
  let p = 4 + hl;
  const addV = H.reduce((s, h) => s + h.nv, 0),
    addT = H.reduce((s, h) => s + h.nt, 0),
    addC = H.reduce((s, h) => s + Math.ceil(h.nt / 128), 0);
  const vb = new ArrayBuffer((D.NV + addV) * 24),
    F = new Float32Array(vb),
    B = new Uint8Array(vb);
  B.set(D.vb);
  const I = new Uint32Array((D.NT + addT) * 3);
  I.set(D.I);
  const CL = new Float32Array((D.NC + addC) * 12),
    CU = new Uint32Array(CL.buffer);
  CU.set(D.CU);
  let v0 = D.NV,
    t0 = D.NT,
    c0 = D.NC;
  const zones = [];
  for (const h of H) {
    const n = h.nv,
      pl = (k) => u.subarray(p + k * n, p + (k + 1) * n);
    for (let k = 0; k < 3; k++) {
      const a = pl(k * 2),
        b = pl(k * 2 + 1);
      let q = 0;
      for (let i = 0; i < n; i++) {
        q = (q + (a[i] | (b[i] << 8))) & 0xffff;
        F[(v0 + i) * 6 + k] = h.lo[k] + q * h.step;
      }
    }
    for (let k = 0; k < 12; k++) {
      const a = pl(6 + k);
      for (let i = 0; i < n; i++) B[(v0 + i) * 24 + 12 + k] = a[i];
    }
    p += 18 * n;
    let hw = 0;
    for (let i = 0; i < h.nt * 3; i++) {
      let r = 0,
        s = 0,
        b;
      do {
        b = u[p++];
        r |= (b & 127) << s;
        s += 7;
      } while (b & 128);
      const v = hw - r;
      if (v === hw) hw++;
      I[t0 * 3 + i] = v + v0;
    }
    if (KEEP_HOST.includes(h.id)) continue;
    const nc = Math.ceil(h.nt / 128);
    let R = 0;
    for (let i = 0; i < n; i++)
      if (F[(v0 + i) * 6 + 1] > 0) R = Math.max(R, Math.hypot(F[(v0 + i) * 6] - h.c[0], F[(v0 + i) * 6 + 2] - h.c[1]));
    zones.push([h.c[0], h.c[1], R]);
    for (let c = 0; c < nc; c++) {
      const s0 = (t0 + c * 128) * 3,
        cnt = Math.min(128, h.nt - c * 128) * 3,
        lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (let i = s0; i < s0 + cnt; i++)
        for (let k = 0; k < 3; k++) {
          const x = F[I[i] * 6 + k];
          if (x < lo[k]) lo[k] = x;
          if (x > hi[k]) hi[k] = x;
        }
      const d = (c0 + c) * 12;
      CL.set(
        [
          (lo[0] + hi[0]) / 2,
          (lo[1] + hi[1]) / 2,
          (lo[2] + hi[2]) / 2,
          Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2 + 0.1,
          0,
          1,
          0,
          2,
        ],
        d,
      );
      CU[d + 8] = s0;
      CU[d + 9] = cnt;
      CU[d + 10] = 1;
    }
    Object.assign(D.heads[h.id], { v0, t0, c0, nv: n, nt: h.nt, nc });
    v0 += n;
    t0 += h.nt;
    c0 += nc;
  }
  const keep = [];
  const A = D.coastInst;
  for (let i = 0; i < A.length; i += 12)
    if (!(A[i + 1] > 1.0 && zones.some((z) => Math.hypot(A[i] - z[0], A[i + 2] - z[1]) < z[2])))
      for (let k = 0; k < 12; k++) keep.push(A[i + k]);
  return Object.assign(D, { vb: B, F, I, CL, CU, NV: v0, NT: t0, NC: c0, coastInst: Float32Array.from(keep) });
}

export const STK_WGSL =
  GEO_WGSL +
  /* wgsl */ `
@group(2) @binding(6) var<uniform> stkU: array<vec4f, 4>;
@group(2) @binding(7) var stkT: texture_2d_array<f32>;
//

fn stkLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
//
fn stkTop(P: vec3f) -> f32 {
  var H = array<vec3f, 6>(vec3f(-115.5, -182.8, 44.0), vec3f(130.3, -35.4, 13.0), vec3f(163.7, -58.9, 25.0), vec3f(250.2, -141.0, 45.0), vec3f(-40.7, 483.7, 60.0), vec3f(-607.4, 328.3, 58.0));
  var b = H[0]; var bd = 1e9;
  for (var i = 0; i < 6; i++) { let d = distance(P.xz, H[i].xy); if (d < bd) { bd = d; b = H[i]; } }
  return b.z;
}
fn stkMac(P: vec3f, s: f32) -> vec4f { return textureSampleLevel(cragT, sampRepeat, (P.xz + P.y * vec2f(0.7, -0.4)) / s, 1, 2.5); }

fn stkIn(C0: CragIn, e: vec4f) -> CragIn {
  var C = C0; let P = C.P; let N = C.N;
  let rel = P.y / stkTop(P);
  let m = stkMac(P, 60.0);
  C.cav = C.cav * 0.8 * stkU[0].z; C.ao = mix(0.85, C.ao, stkU[0].z);
  C.fresh = C.fresh * 0.5;
  C.flow = max(C.flow * 0.7, 0.3 * smoothstep(0.2, 0.7, C0.cav) * (1.0 - e.z));
  //
  let high = smoothstep(0.62, 0.9, rel + (m.b - 0.5) * 0.7) * smoothstep(16.0, 26.0, P.y);
  let hold = smoothstep(0.35, 0.75, N.y + C0.cav * 0.3);
  C.turf = saturate(high * hold - C0.fresh * 0.8) * stkU[1].x * (1.0 - e.z);
  C.wash = e.z * 0.7 * stkU[0].w;
  return C;
}

struct StkR { n: vec3f, h: f32, c: f32 };
//
fn stkTap(P: vec3f, N: vec3f, dx: vec3f, dy: vec3f, s: f32, layer: i32, off: f32) -> StkR {
  var w = pow(abs(N), vec3f(5.0)); w = w / (w.x + w.y + w.z);
  var r: StkR; r.n = vec3f(0.0); r.h = 0.0; r.c = 0.0;
  let q = P / s; let gx = dx / s; let gy = dy / s;
  if (w.x > 0.03) { let t = textureSampleGrad(stkT, sampRepeat, q.zy + off, layer, gx.zy, gy.zy); r.n += vec3f(0.0, t.y - 0.5, t.x - 0.5) * w.x; r.h += t.z * w.x; r.c += t.w * w.x; }
  if (w.z > 0.03) { let t = textureSampleGrad(stkT, sampRepeat, q.xy + off + 0.31, layer, gx.xy, gy.xy); r.n += vec3f(t.x - 0.5, t.y - 0.5, 0.0) * w.z; r.h += t.z * w.z; r.c += t.w * w.z; }
  if (w.y > 0.03) { let t = textureSampleGrad(stkT, sampRepeat, q.xz + off + 0.67, layer, gx.xz, gy.xz); r.n += vec3f(t.x - 0.5, 0.0, t.y - 0.5) * w.y; r.h += t.z * w.y; r.c += t.w * w.y; }
  r.n *= 2.0;
  return r;
}
var<private> stkCav: f32;
var<private> stkH: f32;

fn stkSurf(o0: CragOut, C: CragIn, a: vec4f, e: vec4f) -> CragOut {
  var o = o0; let P = C.P; let N = C.N; let wear = e.z;
  let sc = max(1.0, C.fp / 0.2);
  let rk = stkU[0].y;
  //
  let A = stkTap(P, N, C.dx, C.dy, 46.0 * sc, 0, 0.0);
  let B = stkTap(P.zyx * vec3f(1.0, 1.0, -1.0), N.zyx * vec3f(1.0, 1.0, -1.0), C.dx.zyx * vec3f(1.0, 1.0, -1.0), C.dy.zyx * vec3f(1.0, 1.0, -1.0), 19.0 * sc, 0, 0.5);
  let bn = vec3f(-B.n.z, B.n.y, B.n.x);
  let zone = mix(0.55, 1.15, smoothstep(0.3, 0.7, stkMac(P + 5.0, 50.0).b));
  var bump = (A.n * 0.4 + bn * 0.55) * (1.0 - wear) * zone;
  var h = A.h * 0.6 + B.h * 0.4; var cv = (A.c - 0.5) * 0.9 + (B.c - 0.5) * 0.7;
  if (wear > 0.02) { let W = stkTap(P, N, C.dx, C.dy, 30.0 * sc, 1, 0.2); bump += W.n * 0.35 * wear; h = mix(h, W.h, wear); cv = mix(cv, (W.c - 0.5) * 0.6, wear); }
  bump *= rk * (1.0 - 0.6 * o.turf); cv *= rk;
  stkCav = cv; stkH = h;
  let hostB = o0.n - N;
  o.n = normalize(N + hostB * mix(0.8, 0.45, rk) * (1.0 - 0.5 * wear) + bump);
  o.nc = normalize(mix(N, o.n, 0.5));
  o.ao = saturate(mix(o0.ao, 1.0, 0.4 * rk) * (1.0 + cv * 0.8));
  o.h = mix(o0.h, h, 0.6 * rk);

  //
  let rock = 1.0 - o.turf;
  let l = stkLum(o0.alb);
  let m1 = stkMac(P, 37.0); let m2 = stkMac(P + 11.0, 13.0);
  var c = mix(vec3f(l), o0.alb, 0.5) * vec3f(0.97, 0.98, 1.02);
  c *= max(0.4, 1.0 + (h - 0.5) * 0.5 * rk + (m2.b - 0.5) * 0.6 + (m1.b - 0.5) * 0.5);
  //
  let rel = P.y / stkTop(P);
  let side = vec2f(P.x * 0.8 + P.z * 0.6, -P.y);
  let st = textureSampleLevel(cragT, sampRepeat, side / vec2f(30.0, 50.0), 3, 2.0);
  let stain = smoothstep(0.36, 0.62, m1.b * 0.6 + st.y * 0.5 + (a.z - 0.5) * 0.5 + a.w * 0.15) * (1.0 - wear * 0.7);
  c = mix(c, c * vec3f(1.4, 1.08, 0.82), stain * 0.8 * stkU[2].x);
  //
  let lich = smoothstep(0.6, 0.78, m2.z * 0.55 + B.h * 0.45 + (m1.b - 0.5) * 0.4 + 0.06) * smoothstep(0.55, 0.8, rel) * smoothstep(14.0, 22.0, P.y) * (1.0 - a.w);
  c = mix(c, vec3f(0.12, 0.095, 0.05), lich * 0.5 * stkU[1].x);
  //
  c *= mix(1.0, mix(0.85, 0.7, wear), stkU[0].w);
  o.alb = mix(mix(vec3f(l), o0.alb, 0.7) * vec3f(1.0, 1.02, 0.92), c, rock) * stkU[1].y;
  //
  let film = max(wear * 0.8, 0.2 + 0.4 * smoothstep(0.1, 0.7, N.y) + 0.3 * saturate(-cv * 3.0));
  o.film = max(o0.film, saturate(film) * stkU[0].w * rock);
  return o;
}

fn stkLight(c0: vec3f, o: CragOut, C: CragIn, V: vec3f, a: vec4f, e: vec4f) -> vec3f {
  let P = C.P; let N = C.N; let n = o.n; let wear = e.z;
  let L = stKey(frame.keyDir.xyz);
  let kv = mix(1.0, mix(e.y, e.x, stKeySel(frame.keyDir.xyz)), stkU[0].z);
  let sky = mix(0.85, a.x, stkU[0].z);
  let open = cNeutral(shIrradiance(vec3f(0.0, 1.0, 0.0)) * INV_PI * frame.keyColor.w);
  if (stkU[2].w > 0.5) { let m = i32(stkU[2].w); if (m == 1) { return vec3f(0.8, 0.0, 0.0); } if (m == 2) { return vec3f(kv, sky, wear) * 0.3; } return vec3f(o.turf, o.film, a.y) * 0.3; }
  if (stkU[2].z > 0.5) { return vec3f(0.08) * (stkLum(open) * 3.2 + 0.16 * frame.misc.x) * ((0.15 + 0.45 * (N.y * 0.5 + 0.5)) * mix(0.1, 1.0, sky) + 2.6 * saturate(dot(N, L)) * kv); }
  //
  let nl = saturate(dot(n, L));
  let lit = nl * kv;
  let bl = stkLum(open) * 4.0 + 0.1 * frame.misc.x;
  let kk = stkU[1].z * stkU[0].z;
  var c = c0 * mix(1.0, mix(0.6, 1.1, smoothstep(0.0, 0.6, lit)), saturate(kk));
  //
  let kc = mix(vec3f(stkLum(frame.keyColor.rgb)), frame.keyColor.rgb, 0.15);
  let K = kc / max(stkLum(kc), 1e-3) * (bl * 1.6 + 0.2 * frame.misc.x);
  var dk = o.alb * tune.x * K * lit * smoothstep(-0.05, 0.25, dot(N, L)) * o.ao * kk * mix(1.0, sunGate(P), 0.4);
  c += dk / (1.0 + stkLum(dk) / 0.25);
  c *= mix(1.0, clamp(1.0 + stkCav * 0.6, 0.7, 1.3), 0.7);
  //
  let foot = exp(-max(P.y, 0.0) / 7.0) * saturate(0.75 - 0.6 * n.y);
  c += o.alb * tune.x * bl * vec3f(0.9, 0.97, 1.05) * foot * 0.9 * stkU[2].y * mix(0.5, 1.0, sky);
  //
  let nc = o.nc; let nov = max(dot(nc, V), 0.03);
  let tilt = smoothstep(0.05, 0.6, mix(N.y, n.y, 0.5));
  let lobe = cLobe();
  let g = max(saturate(dot(nc, normalize(lobe + vec3f(0.0, 0.5, 0.0)))), saturate(dot(nc, L)) * kv);
  let fres = 0.25 + 1.2 * pow(1.0 - nov, 3.0);
  let brk = clamp(0.8 + stkCav * 2.0 + (stkH - 0.5), 0.3, 1.5);
  var s = bl * (g * g * g * 0.16 + 0.025) * fres * mix(0.15, 1.0, tilt) * o.film * brk * mix(0.3, 1.0, sky) * mix(0.6, 1.2, kv);
  s = s / (1.0 + s / 0.5);
  c += vec3f(0.92, 0.97, 1.04) * s * stkU[1].w * stkU[0].w;
  return c;
}
`;
