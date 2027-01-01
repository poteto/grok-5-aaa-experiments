//
//
import * as __onpath from '../../core/eng/onpath.js';
import { PAL, v3, f4 } from './ledge/kit.js';
import { unwrapDiet, decodeSheet, SHEET_FILE, FILE, UVR, UV0, SMAX, PLINTHS, plinthFrame } from './chasm-land-map.js';
import { GN } from './chasm-land-grain.js';
import { NW } from './chasm-land-wrap.js';
import { LAND } from '../../world/geo/chasm-land.js';
import { dressTowers } from './chasm-land-dress.js';
import { CRAG_TUNE, cragWGSL } from './flint-gorge-shade.js';
import { CRAG, TALUS } from './flint-gorge-frame.js';
import { FLOOR, markCut } from './flint-gorge-cut.js';
import { seatGorge } from './flint-gorge-seat.js';

export const TUNE = {
  gain: 1.1,
  relief: 1.15,
  grain: 0.7,
  gscale: 9,
  gtone: 0.6,
  chip: 0.5,
  tone: 0.9,
  stain: 0.45,
  wet: 0.55,
  moss: 1.0,
  soil: 1.0,
  amb: 1.75,
  occ: 1.0,
  shade: 1.5,
  shadow: 0.95,
  warm: 0.95,
  cage: 0.85,
  bias: 1.4,
  con: 1.3,
  dbg: 0,
  ...CRAG_TUNE,
};

export async function landData(ctx, form, opt) {
  if (!form.chasm) return;
  const [land, sheet] = await Promise.all([
    ctx.loadAsset(FILE).then((b) => b && unwrapDiet(b)),
    +ctx.param('p4gorge', 1) ? ctx.loadAsset(SHEET_FILE, true).then((b) => b && unwrapDiet(b)) : null,
  ]);
  opt.land = land;
  if (sheet) {
    opt.sheet = sheet;
    markCut(decodeSheet(sheet).floor, form);
  }
}

const IMP = [LAND.cross[0], LAND.fall.z1, LAND.fall.half * 0.6];
//
const banks = (site) =>
  PLINTHS.map(([s0, s1, hb, g, top, dir]) => {
    const F = plinthFrame(site, s0, s1, dir);
    return `  r = max(r, clBank1(p, vec2f(${f4(F.c[0])}, ${f4(F.c[2])}), vec2f(${f4(F.ux)}, ${f4(F.uz)}), vec2f(${f4(F.vx)}, ${f4(F.vz)}), vec4f(${f4(F.ha)}, ${f4(hb)}, ${f4(g)}, ${f4(top)})));`;
  }).join('\n');
const shade = (K, X, LK, site) => {
  const k = (n) => f4(K[n]);
  return /*wgsl*/ `
@group(1) @binding(10) var clA: texture_2d<f32>;
@group(1) @binding(11) var clB: texture_2d<f32>;
@group(1) @binding(12) var clS: sampler;
@group(1) @binding(13) var clG: texture_2d<f32>;
fn clBank1(p: vec3f, c: vec2f, u: vec2f, v: vec2f, e: vec4f) -> f32 {
  let o = p.xz - c; let a = dot(o, u); let b = dot(o, v);
  let d = length(max(vec2f(abs(a), abs(b)) - e.xy + 3.0, vec2f(0.0))) - 3.0;
  return (1.0 - smoothstep(3.0, 9.0, d)) * smoothstep(e.z - 9.0, e.z - 2.0, p.y) * (1.0 - smoothstep(e.w + 3.0, e.w + 6.0, p.y)) * smoothstep(-12.0, -2.0, b) * smoothstep(-e.x - 8.0, -e.x + 2.0, a);
}
fn clBank(p: vec3f) -> f32 {
  var r = 0.0;
${banks(site)}
  return r;
}
const CL_INV = vec2f(${(1 / (X.W * X.px)).toFixed(7)}, ${(1 / (X.H * X.px)).toFixed(7)});
fn clDec(e: vec2f) -> vec2f { let s = (e * 255.0 - 128.0) / 127.0; return s * abs(s) * ${f4(SMAX)}; }
fn clH(q: vec2f, l: f32) -> f32 { return (textureSampleLevel(clB, clS, q, l).w - 0.5) * 16.0; }

// lgLight with the receiver pushed off the coarse shadow mesh
fn clLight(alb: vec3f, p: vec3f, n: vec3f, gn: vec3f, bn: vec3f, ao: f32, sky: f32, vis: f32, wrap: f32) -> vec3f {
  let L = frame.sunDir.xyz; let nl = dot(n, L);
  let d = max((nl + wrap) / (1.0 + wrap), 0.0) * smoothstep(-0.2, 0.1, dot(gn, L) + wrap) * smoothstep(-0.25, 0.05, dot(bn, L));
  var sun = 0.0;
  if (d > 0.0 && vis > 0.0) {
    let q = p + bn * 1.0 + vec3f(0.0, 0.5, 0.0);
    sun = terrainVisN(q + bn * 2.0, bn);
    if (sun > 0.001) { sun *= lgShadow(p + bn * ${k('bias')} + L * ${k('bias')}, bn); }
    if (sun > 0.001) { sun *= dynShadow(p + bn * 0.1, bn) * steamShadow(q) * sunAtt(q) * vis; }
  }
  let above = p.y - lgMapA(p.xz).z;
  let deepK = (1.0 - smoothstep(250.0, 600.0, length(p.xz))) * (1.0 - smoothstep(20.0, 110.0, above));
  let amb = lgAmb(p, n, bn, sky) * ao * (1.0 + ${f4(LK.deep)} * deepK) * trainOcc(p, gn);
  return alb * (frame.sunE.rgb * (d * sun) + amb);
}

fn clShade(i: LgIn, uv: vec2f, gx: vec2f, gy: vec2f, tin: vec3f, amp: f32) -> LgOut {
  var o: LgOut;
  let p = i.p; let gn = i.n; let cn = i.bn; let fp = i.px; let L = frame.sunDir.xyz;
  // frame of the unfolded strip on the surface
  let T = normalize(tin - cn * dot(tin, cn) + vec3f(1e-5, 0.0, 0.0)); let B = cross(cn, T);
  let q = uv * CL_INV;
  let a = textureSampleGrad(clA, clS, q, gx * CL_INV, gy * CL_INV);
  let b = textureSampleGrad(clB, clS, q, gx * CL_INV, gy * CL_INV);
  let sl = clamp(clDec(a.xy), vec2f(-2.6), vec2f(2.6));
  let occ = a.z;
  // crowns of the masses a little paler, creases darker
  let rel = clamp((b.w - textureSampleLevel(clB, clS, q, 4.0).w) * 16.0, -2.0, 2.0);
  let tone = (a.w - 0.5) * 2.0 + rel * 0.07;
  let streak = b.x; let moss = b.y; let soil = b.z;
  let di = length(vec2f(max(abs(p.x - ${f4(IMP[0])}) - ${f4(IMP[2])}, 0.0), (p.z - ${f4(IMP[1])}) * 0.8));
  let lush = smoothstep(12.0, 30.0, di) * mix(1.0, 0.7, smoothstep(70.0, 140.0, di));

  // fine grain of the granite at two sizes, with a little of the shared chipped rock between them
  let gs = 1.0 / ${k('gscale')};
  let M = mat2x2f(0.8, 0.6, -0.6, 0.8) * (gs * 0.45);
  let gm = textureSampleGrad(clG, clS, M * uv + vec2f(0.37, 0.11), (M * gx) * 0.8, (M * gy) * 0.8);
  let ga = textureSampleGrad(clG, clS, uv * gs, gx * gs * 0.8, gy * gs * 0.8);
  let cs = 0.032;
  let cq = vec2f(uv.x * 0.94 - uv.y * 0.34, uv.x * 0.34 + uv.y * 0.94) * cs;
  let gc = textureSampleGrad(lmT, lmS, cq, 1, gx * cs * 0.85, gy * cs * 0.85);
  let gb = textureSampleGrad(lmU, lmS, cq, 1, gx * cs, gy * cs);
  let sm = (gm.xy - 0.5) * 3.0; let sc0 = clamp((gc.xy - 0.5) * 3.2, vec2f(-1.3), vec2f(1.3));
  let far = smoothstep(0.08, 0.3, fp);
  let brk = saturate(0.35 + (0.75 - occ) * 2.5 + soil * 0.5);
  let gk = ${k('grain')} * (1.0 + 0.6 * far);
  var gsl = ((ga.xy - 0.5) * 3.0 * 0.7 + vec2f(0.8 * sm.x + 0.6 * sm.y, -0.6 * sm.x + 0.8 * sm.y) * 0.8 + sc0 * ${k('chip')} * (0.6 + 0.8 * brk)) * gk;
  var tv = ((ga.z - 0.5) * 1.0 + (gm.z - 0.5) * 1.3 + (gc.z - 0.5) * 1.0) * (1.0 + 0.5 * far);
  var cav = mix(mix(ga.w, gm.w, 0.55), gc.w, 0.4);

  let rk = ${k('relief')} * (0.85 + 0.3 * amp);
  let g = (T * sl.x + B * sl.y) * rk;
  let nr = normalize(cn - g);
  let n0 = normalize(mix(gn - g * 0.8, nr, ${k('cage')}));

  let nz = lgNoise(p / 23.0); let nb = lgNoise(p / 90.0 + 0.37); let nf = lgNoise(p / 5.0 + 0.61);
  let tw = 0.06 + fp * 0.35;
  let bank = clBank(p);
  let nearF = (1.0 - smoothstep(0.5, 3.0, i.foot + nz.z * 0.8)) * (1.0 - saturate(bank * 3.0));
  let above = i.above;
  // soil and scree settle where the rock leans back and in its hollows, and bank up against the masonry
  let up = smoothstep(0.55, 0.85, n0.y + 0.1 * nz.x);
  let bk = saturate(bank * (0.7 + 0.5 * nz.y + 0.3 * nf.x)) * smoothstep(0.25, 0.6, gn.y + 0.2 * nz.x);
  let sk = saturate(max(max(soil * smoothstep(-0.1, 0.35, cn.y + 0.25 * nz.y + 0.15), up * 0.45), bk * 0.6) * ${k('soil')}) * smoothstep(0.5, 3.0, above);
  let grit = nf.x * 0.12 + nf.y * 0.08 + tv * 0.5 + (gb.z - 0.5) * 0.3;
  let skm = lmC(0.5 + grit, sk, tw);
  if (skm > 0.0) {
    let sq = uv * 0.06;
    let sc = textureSampleGrad(lmT, lmS, sq, 2, gx * 0.06, gy * 0.06);
    gsl = mix(gsl, (sc.xy - 0.5) * 2.2 + gsl * 0.3, skm * 0.7); tv = mix(tv, (sc.z - 0.5) * 1.5 + tv * 0.3, skm * 0.7); cav = mix(cav, sc.w, skm * 0.7);
  }
  tv *= ${k('gtone')};
  var g2 = T * gsl.x + B * gsl.y;
  g2 -= n0 * dot(g2, n0);
  let n = normalize(n0 - g2);

  // shadow the relief casts on itself
  var vis = 1.0;
  let lc = dot(L, cn);
  if (lc > 0.0) {
    let ld = vec2f(dot(L, T), dot(L, B)); let hk = 1.15 + 0.3 * amp;
    let lod = clamp(log2(fp / ${f4(X.px * 2)}), 0.0, 4.0);
    let h0 = clH(q, lod + 0.5); var s = 0.7;
    for (var m = 0; m < 5; m++) {
      let dh = (clH(q + ld * s * CL_INV, lod + f32(m) * 0.45) - h0) * hk - max(lc, 0.15) * s;
      vis = min(vis, saturate(0.9 - dh / (0.3 + 0.15 * s)));
      s *= 1.95;
    }
  }

  var c = ${v3(PAL.mid)} * max(0.35, 1.0 + tone * ${k('tone')} + tv + nb.y * 0.06);
  c *= mix(vec3f(0.97, 1.0, 1.04), vec3f(1.07, 1.0, 0.92), saturate(0.5 + nb.x * 0.6 + tone * 0.5));
  c *= mix(vec3f(1.0), ${v3(PAL.iron)}, saturate(0.6 * smoothstep(0.2, 1.2, nb.z + 0.4 * nz.w)) * 0.6);
  // lichen in soft drifts
  c = mix(c, ${v3(PAL.lichenG)} * (1.0 + tv), 0.3 * smoothstep(0.6, 1.6, nz.w + nf.z * 0.6 + tv * 2.0));
  let st = saturate(smoothstep(0.2, 0.75, streak + nf.x * 0.08 + (gb.y - 0.2) * 0.25) * 0.95 + gb.y * 0.08);
  c *= mix(vec3f(1.0), vec3f(1.0) - ${k('stain')} * vec3f(1.0, 1.04, 1.08), st);

  let low = 0.85 * (1.0 - smoothstep(0.3, 4.0 + streak * 4.0 + nz.y * 1.5, above + nf.y * 1.0)) * (1.0 - smoothstep(6.0, 16.0, lgMapA(p.xz).w));
  var wet = max(saturate(i.wet * (0.8 + 0.6 * streak) + 0.15 * nz.x * i.wet), low);
  // water-worn rock beside the fall: exposed faces scoured pale, hollows stay dark
  let scour = saturate(i.wet * 1.4) * smoothstep(0.72, 0.95, occ) * (1.0 - streak * 0.7) * smoothstep(3.0, 10.0, above) * saturate(0.6 + tone);
  wet *= 1.0 - 0.6 * scour;
  c *= 1.0 + 0.2 * scour;
  c = mix(c, mix(${v3(PAL.soil)} * 1.4, ${v3(PAL.scree)} * 1.05, saturate(0.7 + nz.z * 0.4 + tv * 2.0)) * (1.0 + tv), skm * 0.7);
  c *= mix(1.0, ${k('wet')}, wet) * clamp(1.0 + ((occ - 0.7) * mix(0.8, 1.0, saturate(i.wet + low)) + (cav - 0.75) * 0.6) * ${k('con')}, 0.5, 1.25);

  // growth takes hold in the settled soil, dull olive and straw
  let mk = saturate(max(max(moss * (0.6 + 0.6 * lush), up * (0.2 + 0.3 * lush + 0.35 * nz.y)), bk * (0.35 + 0.35 * nz.z)) + i.turf * 0.6) * (1.0 - nearF) * (1.0 - 0.7 * wet) * smoothstep(1.0, 4.0, above) * ${k('moss')};
  let turf = lmC(0.5 + nf.z * 0.16 + nf.w * 0.1 + nz.y * 0.1 + tv * 0.6 + (gb.z - 0.5) * 0.45 + (0.75 - gm.w) * 0.3, mk, tw);
  let mc = mix(${v3(PAL.turfDry)} * 0.85, vec3f(0.058, 0.062, 0.038), saturate(0.3 + lush * 0.4 + 0.3 * nz.z)) * clamp(1.0 + tv * 1.8 + nf.y * 0.2 + nz.w * 0.12 + (cav - 0.75) * 0.8, 0.4, 1.7);
  c = mix(c, mc, turf);

  let nl = dot(n0, L);
  var lit = smoothstep(0.0, 0.4, nl) * vis;
  if (lit > 0.0) { let qq = p + cn * 1.0 + vec3f(0.0, 0.5, 0.0); lit *= terrainVisN(qq + cn * 2.0, cn); if (lit > 0.0) { lit *= objShadow1(p + cn * 1.2 + L * 1.2); } }
  let dist = smoothstep(120.0, 280.0, length(p - frame.camPos.xyz));
  let tint = mix(mix(vec3f(1.22, 1.08, 0.86), vec3f(1.27, 1.06, 0.82), dist), mix(vec3f(1.0), vec3f(0.98, 1.0, 1.03), dist), lit);
  o.alb = c * 0.8 * ${k('gain')} * mix(vec3f(1.0), tint, ${k('warm')} * (1.0 - turf * 0.7));
  o.n = normalize(mix(n, n0, turf * 0.3));
  let resp = clamp(1.0 + dot(n - cn, vec3f(L.x * 0.9, 1.4, L.z * 0.9)) * ${k('shade')}, 0.42, 1.85);
  let oc = clamp(0.77 + (occ - 0.6) * 1.5 * ${k('con')}, 0.28, 1.25) * clamp(cav * 1.3, 0.6, 1.2);
  o.ao = mix(1.0, oc * sqrt(oc), ${k('occ')}) * resp * ${k('amb')}
    * (1.0 + clamp(dot(n, normalize(vec3f(L.x, 1.2, L.z))) - 0.4, -0.5, 0.6) * 0.4 * (1.0 - lit));
  o.vis = mix(1.0, vis, ${k('shadow')});
  o.rough = mix(0.9, 0.5, wet);
  o.wrap = mix(0.1 * (1.0 - smoothstep(0.1, 0.6, nl)), 0.25, turf);
  ${['', 'o.alb = vec3f(0.5, fract(uv.x / 10.0), fract(uv.y / 10.0)) * 0.25;', 'o.alb = vec3f(occ) * 0.25;', 'o.alb = vec3f(vis) * 0.25;', 'o.alb = vec3f(skm, turf, wet) * 0.25;'][K.dbg]}
  return o;
}`;
};

function chunks(V, I, size, off) {
  const n = I.length / 3,
    map = new Map(),
    key = new Uint32Array(n),
    cnt = [];
  for (let t = 0; t < n; t++) {
    const o = I[t * 3] * 8,
      c = (Math.floor(V[o] / size) + 512) * 1024 + Math.floor(V[o + 2] / size) + 512;
    let id = map.get(c);
    if (id === undefined) {
      id = cnt.length;
      map.set(c, id);
      cnt.push(0);
    }
    key[t] = id;
    cnt[id]++;
  }
  const at = [];
  let acc = 0;
  for (const c of cnt) {
    at.push(acc);
    acc += c;
  }
  const out = new Uint32Array(I.length),
    C = cnt.map((c, i) => ({ i0: off + at[i] * 3, ni: c * 3, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }));
  for (let t = 0; t < n; t++) {
    const id = key[t],
      w = at[id]++ * 3,
      c = C[id];
    for (let e = 0; e < 3; e++) {
      const v = (out[w + e] = I[t * 3 + e]);
      for (let a = 0; a < 3; a++) {
        const x = V[v * 8 + a];
        if (x < c.lo[a]) c.lo[a] = x;
        if (x > c.hi[a]) c.hi[a] = x;
      }
    }
  }
  for (const c of C) {
    c.c = c.lo.map((v, a) => (v + c.hi[a]) / 2);
    c.r = Math.hypot(c.hi[0] - c.c[0], c.hi[1] - c.c[1], c.hi[2] - c.c[2]) + 0.5;
  }
  return { out, C };
}

export async function drawLand(ctx, G, mat, D) {
  const X = G.mesh.tex;
  if (!X) return D.drawRock(ctx, G, mat);
  const SH = X.sheet;
  if (SH) await seatGorge(ctx, G, SH);
  //
  try {
    const m = await import('./ledge/dress.js');
    await m.preDress(ctx, G);
    if (G.dress)
      Object.assign(G.dress.K, {
        heaps: 0,
        size: 1.3,
        dens: 0.3,
        sl: 0.9,
        bed: 0.3,
        max: 1400,
        groups: 10,
        veg: 1.0,
        vsize: 0.5,
        vlod: 3,
        vgain: 0.85,
        round: 0,
        lod: 2.5,
        more: dressTowers,
      });
  } catch (e) {
    console.warn('chasm land dress', e);
  }
  const dev = ctx.device,
    K = { ...TUNE },
    LK = G.look;
  for (const k in K) K[k] = +ctx.param('cl_' + k, K[k]);
  const up = (L, w, h) => {
    const t = dev.createTexture({ size: [w, h], format: 'rgba8unorm', mipLevelCount: L.length, usage: 6 });
    L.forEach((a, l) =>
      dev.queue.writeTexture({ texture: t, mipLevel: l }, a, { bytesPerRow: (w >> l) * 4 }, [w >> l, h >> l]),
    );
    return t;
  };
  const tA = up(X.A, X.W, X.H),
    tB = up(X.B, X.W >> 1, X.H >> 1),
    tG = up(X.G, GN, GN);
  const tS = SH ? [up(SH.A, SH.W, SH.H), up(SH.B, SH.W >> 1, SH.H >> 1)] : [];
  G.mesh.tex = null;
  const smp = dev.createSampler({
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    magFilter: 'linear',
    minFilter: 'linear',
    mipmapFilter: 'linear',
    maxAnisotropy: 8,
  });
  const code =
    G.common +
    mat.wgsl +
    shade(K, X, LK, G.site) +
    cragWGSL(K, LK, SH) +
    /*wgsl*/ `
struct LgVI { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) bn: vec4f, @location(3) a: vec4f, @location(4) b: vec4f, @location(5) c: vec4f };
struct LgVO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec4f, @location(2) bn: vec3f, @location(3) a: vec4f, @location(4) b: vec4f, @location(5) c: vec4f, @location(6) @interpolate(flat) id: f32, @location(7) uv: vec2f, @location(8) @interpolate(flat) ch: i32 };
@vertex fn vsShadow(@location(0) p: vec3f) -> @builtin(position) vec4f { return shadowClip(p); }
@vertex fn vs(v: LgVI) -> LgVO {
  let c = round(v.c * 255.0);
  let uv = vec2f(c.x * 256.0 + c.y, c.z * 256.0 + c.w) / 65535.0 * ${f4(UVR)} - ${f4(UV0)};
  return LgVO(frame.viewProj * vec4f(v.p, 1.0), v.p, v.n, v.bn.xyz, v.a, v.b, v.c, v.c.y, uv, i32(round(v.bn.w * 12.7)) - 1);
}
@fragment fn fs(i: LgVO) -> GOut {
  let p = i.w; let n = normalize(i.n.xyz); let bn = normalize(i.bn + vec3f(0.0, 1e-3, 0.0));
  let dx = dpdx(p); let dy = dpdy(p); let gx = dpdx(i.uv); let gy = dpdy(i.uv);
  let ma = lgMapA(p.xz); let mb = lgMapB(p.xz);
  var I: LgIn; I.p = p; I.n = n; I.bn = bn; I.v = normalize(frame.camPos.xyz - p); I.dx = dx; I.dy = dy; I.px = lgPx(p);
  I.ao = i.a.x; I.sky = i.a.y; I.sun = i.a.z; I.fresh = i.b.x; I.dmg = i.b.y; I.turf = i.b.z; I.scree = i.b.w;
  I.flow = i.c.x; I.id = i.id; I.tone = i.c.z; I.wet = i.c.w; I.edge = i.n.w; I.above = p.y - ma.z; I.foot = mb.z * 8.0;
  let ao = mix(1.0, mix(0.25, 1.0, i.a.x), ${f4(LK.ao)});
  if (i.ch >= 0 && i.ch < ${NW}) {
    I.wet = max(i.n.w, 0.0);
    let lim = I.px * 4.0;
    let tin = (vec3f(i.a.z, i.b.y, i.b.w) * 255.0 - 128.0) / 127.0;
    let S = clShade(I, i.uv, gx * min(1.0, lim / max(length(gx), 1e-6)), gy * min(1.0, lim / max(length(gy), 1e-6)), tin, i.a.w);
    return makeOut(clLight(S.alb * ${f4(LK.gain)}, p, normalize(S.n), normalize(mix(bn, S.n, 0.5)), bn, ao * S.ao, i.a.y, S.vis, S.wrap), p, p);
  }
  if (i.ch == ${CRAG}) {
    I.wet = max(i.n.w, 0.0); I.dmg = i.a.w;
    let lim = I.px * 4.0;
    let tin = (vec3f(i.a.z, i.b.y, i.b.w) * 255.0 - 128.0) / 127.0;
    return makeOut(fgShade(I, i.uv, gx * min(1.0, lim / max(length(gx), 1e-6)), gy * min(1.0, lim / max(length(gy), 1e-6)), tin), p, p);
  }
  if (i.ch == ${FLOOR}) {
    // the lowered floor: scree under the wall, soil and turf further out
    let gz = lgNoise(p / 17.0); let gf = lgNoise(p / 4.0);
    let gr = textureSampleGrad(clG, clS, p.xz * 0.12, dx.xz * 0.12, dy.xz * 0.12);
    let gt = (gr.z - 0.5) * 2.0;
    I.wet = 0.0; I.edge = 0.0; I.dmg = 0.6; I.fresh = 0.0; I.flow = 0.0; I.id = 0.5; I.tone = 0.5; I.sun = 1.0; I.above = 20.0; I.foot = 8.0;
    I.scree = saturate(i.b.w + gz.x * 0.15) * smoothstep(0.45, 0.7, n.y);
    I.turf = (1.0 - smoothstep(0.3, 0.6, i.b.w)) * smoothstep(0.3, 0.6, n.y); I.tone = 0.3; I.dmg = 0.9;
    var F = lgShade(I);
    let gk = lmC(0.5 + gf.x * 0.15 + gf.y * 0.1 + gt * 0.6, saturate((1.0 - i.b.w) * 1.15 + gz.x * 0.25) * smoothstep(0.25, 0.6, n.y), 0.1 + I.px * 0.4);
    F.alb = mix(F.alb * (1.0 + gt * 0.8) * (1.0 + 0.18 * gz.y), mix(${v3(PAL.turfDry)} * 0.95, vec3f(0.058, 0.066, 0.036), saturate(0.6 + 0.3 * gz.z)) * 0.8 * clamp(1.0 + gf.y * 0.18 + gt * 1.2, 0.5, 1.5), gk);
    F.n = normalize(mix(F.n, n, 0.3 + 0.4 * gk) - vec3f(gr.x - 0.5, 0.0, gr.y - 0.5) * 1.5);
    return makeOut(fgFloor(F.alb * ${f4(K.fg)} * ${f4(LK.gain)}, p, normalize(F.n), n, bn, ao * F.ao, i.a.y, F.vis, F.wrap), p, p);
  }
  if (i.ch == ${TALUS}) { I.wet = 0.0; I.edge = 0.0; I.scree = 1.0; I.tone = 0.75; }
  else if (i.ch >= ${NW}) { I.wet = max(i.n.w, 0.0); I.dmg = 0.3; I.fresh = 0.0; I.flow = 0.0; I.id = 0.5; I.tone = 0.5; I.edge = 0.0; I.sun = 1.0; }
  else { I.fresh = 0.0; I.edge *= 0.3; I.dmg = 0.3; }
  var S = lgShade(I);
  if (i.ch == ${TALUS}) {
    S.alb *= ${f4(K.tg)} * vec3f(0.95, 0.95, 0.95);
    return makeOut(fgFloor(S.alb * ${f4(LK.gain)}, p, normalize(S.n), n, bn, ao * S.ao, i.a.y, S.vis, S.wrap), p, p);
  }
  if (i.ch >= ${NW}) {
    // benches carry soil and growth between the stones
    let gz = lgNoise(p / 17.0); let gf = lgNoise(p / 4.0);
    let gr = textureSampleGrad(clG, clS, p.xz * 0.12, dx.xz * 0.12, dy.xz * 0.12);
    let gt = (gr.z - 0.5) * 2.0;
    let bank = clBank(p);
    let gk = lmC(0.5 + gf.x * 0.15 + gf.y * 0.1 + gt * 0.6, saturate(max(0.35 + 0.35 * gz.x, bank * (0.4 + 0.3 * gz.y))) * smoothstep(0.5, 0.85, n.y) * (1.0 - smoothstep(0.3, 0.8, I.scree)) * smoothstep(1.0, 4.0, I.above) * max(smoothstep(0.5, 3.0, I.foot), saturate(bank * 3.0)) * (1.0 - I.wet) * ${f4(K.moss)}, 0.1 + I.px * 0.4);
    S.alb *= 1.0 + gt * 0.5;
    S.alb = mix(S.alb, mix(${v3(PAL.turfDry)} * 0.95, vec3f(0.058, 0.066, 0.036), saturate(0.55 + 0.3 * gz.z)) * 0.8 * clamp(1.0 + gf.y * 0.18 + gt * 1.2, 0.5, 1.5), gk);
    S.n = normalize(mix(S.n, n, 0.3 + 0.4 * gk) - vec3f(gr.x - 0.5, 0.0, gr.y - 0.5) * 1.5);
  } else {
    // fallen stones weather toward the tone of the wall they came from and keep their broken facets
    S.alb *= vec3f(0.9, 0.89, 0.88) * ${f4(K.rg)};
    S.n = normalize(mix(S.n, n, 0.6));
    S.vis = mix(S.vis, 1.0, 0.25);
  }
  if (i.ch < 0) { return makeOut(fgFloor(S.alb * ${f4(LK.gain)}, p, normalize(S.n), n, bn, ao * S.ao, i.a.y, S.vis, S.wrap), p, p); }
  return makeOut(lgLight(S.alb * ${f4(LK.gain)}, p, normalize(S.n), n, bn, ao * S.ao, i.a.y, i.a.z, S.vis, S.wrap), p, p);
}`;
  const W = G.mesh,
    V = new Float32Array(W.vb);
  const A = chunks(V, W.ib, 32, 0),
    B = W.ib2 ? chunks(V, W.ib2, 32, W.ib.length) : null;
  let IB = A.out;
  if (B) {
    IB = new Uint32Array(A.out.length + B.out.length);
    IB.set(A.out);
    IB.set(B.out, A.out.length);
  }
  const vb = ctx.buffer(new Uint8Array(W.vb), 32),
    ib = ctx.buffer(IB, 16);
  const bind = D.bindWith(ctx, G, [
    ...(mat.bindings || []),
    { layout: { texture: {} }, resource: tA.createView() },
    { layout: { texture: {} }, resource: tB.createView() },
    { layout: { sampler: {} }, resource: smp },
    { layout: { texture: {} }, resource: tG.createView() },
    ...tS.map((t) => ({ layout: { texture: {} }, resource: t.createView() })),
  ]);
  __onpath.bind(ctx);
  const farAt = __onpath.holdPerShot(
    (p) => G.camDist(p) > LK.far * 1.6,
    (S) => {
      const V = __onpath.paths().find((P) => P.S === S)?.V || [];
      let b = null;
      for (const v of V) if (!b || G.camDist(v.p) < G.camDist(b)) b = v.p;
      return b;
    },
  );
  const d = G.add({
    label: 'ledge',
    code,
    vertexBuffers: D.LAYOUT,
    ...bind,
    castsStaticShadow: !!LK.cast,
    cullMode: 'back',
    draw(p, view) {
      const e = view.camPos;
      let set = A.C;
      if (B && (view.kind !== 'main' || farAt(e))) set = B.C;
      p.setVertexBuffer(0, vb);
      p.setIndexBuffer(ib, 'uint32');
      for (const c of set) if (G.vis(view, c.c, c.r)) p.drawIndexed(c.ni, 1, c.i0);
    },
  });
  return {
    d,
    code,
    dispose() {
      vb.destroy();
      ib.destroy();
      tA.destroy();
      tB.destroy();
      tG.destroy();
      for (const t of tS) t.destroy();
    },
  };
}
function __fsv(buf) {
  const u = new Uint8Array(buf),
    L = u.length,
    v = new DataView(buf),
    M = 0x31565346;
  if (L < 24 || v.getUint32(0, true) !== M || v.getUint32(L - 4, true) !== M) return buf;
  const g = (i) => v.getUint32(i, true),
    len = g(L - 12),
    n = g(L - 8),
    out = buf.slice(0, len),
    o = new Uint8Array(out);
  new DataView(out).setUint32(0, g(L - 16), true);
  for (let r = 0, t = L - 16 - n * 20; r < n; r++, t += 20) {
    const at = g(t),
      c = g(t + 8),
      w = g(t + 12),
      m = g(t + 16),
      N = g(t + 4) / c,
      W = w * c;
    for (let k = 0; k < c; k++) {
      let s = at + k * N,
        d = at + k;
      for (let y = 0; y < N; y += w) {
        if (m === 3) for (let x = 0; x < w; x++, d += c) o[d] = u[s++];
        else if (m === 0) {
          if (y) for (let x = 0; x < w; x++, d += c) o[d] = o[d - W] + u[s++];
          else for (let x = 0; x < w; x++, d += c) o[d] = u[s++];
        } else if (m === 1 || !y) {
          let a = 0;
          for (let x = 0; x < w; x++, d += c) o[d] = a = (a + u[s++]) & 255;
        } else {
          let q = o[d - W],
            a = (o[d] = (q + u[s++]) & 255);
          d += c;
          for (let x = 1; x < w; x++, d += c) {
            const b = o[d - W],
              lo = a < b ? a : b,
              hi = a < b ? b : a;
            let p = a + b - q;
            p = p < lo ? lo : p > hi ? hi : p;
            o[d] = a = (p + u[s++]) & 255;
            q = b;
          }
        }
      }
    }
  }
  return out;
}
