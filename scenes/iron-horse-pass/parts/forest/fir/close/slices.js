//
//
//
import { TW, TH, NSL, NMIP, GX, GY, Y0, Y1, SUNA, packSlices, tiles } from './dense.js';
import { EW, pack4, clamp, sat, hsh } from './kit.js';
import { bakeTop, TS } from './top.js';
import { VALLEY_S2 } from '../../valleylook.js';
import { SPRAYS } from '../../../../core/x/leaf/trees.js';
import { ASC_FN, ASC_VS, ASC_COV, ASC_COL } from '../../ascent/grade.js';

export const LAYERS = 2;

//
//
export function sliceModel(K, O, farW = 1, farC = 1) {
  const { B, NC, ext } = K,
    N = TW * TH;
  let M = B;
  if (B.length < N * (NSL + 2) * NC) {
    M = new Float32Array(N * (NSL + 2) * NC);
    M.set(B);
  }
  const S1 = N * NC,
    S2 = 2 * S1,
    S3 = 3 * S1;
  for (let i = 0; i < S1; i += NC) {
    const a2 = B[S2 + i],
      a1 = B[S1 + i] * (1 - a2),
      a0 = B[i] * (1 - a2 - a1),
      c = a2 + a1 + a0;
    if (c <= 0) continue;
    const q = S3 + i,
      ic = 1 / c;
    M[q] = Math.min(1, c * farC);
    for (let k = 1; k < 7; k++) M[q + k] = (B[S2 + i + k] * a2 + B[S1 + i + k] * a1 + B[i + k] * a0) * ic;
  }
  const tops = K.src ? bakeTop(K.src.d, K.src.n, K.src.V, O, ext, K.fk, M, NC, TW, TH, NSL + 1, K.hard) : [];
  if (K.far) K.far(M, NSL * N * NC);
  const K4 = { B: M, NC, ext };
  const { mips, mean } = packSlices(K4, NSL + 2);
  const T = tiles(K, NSL);
  const reachAt = (y) => {
    const yy = clamp(y, O.base, O.top - 0.01);
    return Math.max(0.025, (O.reach(yy, 0) + O.reach(yy, Math.PI) + O.reach(yy, 1.57)) / 3);
  };
  //
  //
  const far = [],
    FR = 6;
  for (let j = 0; j < FR; j++)
    for (let i = 0; i < 2; i++) {
      let any = false;
      for (let y = ((j * TH) / FR) | 0; y < ((((j + 1) * TH) / FR) | 0) && !any; y += 2)
        for (let x = (i * TW) / 2; x < ((i + 1) * TW) / 2; x += 2)
          if (M[(NSL * N + y * TW + x) * NC] > 0) {
            any = true;
            break;
          }
      if (any)
        far.push({
          sl: NSL,
          i: (i * GX) / 2,
          j: (j * GY) / FR,
          w: GX / 2,
          h: GY / FR,
          cov: 1,
          sun: mean[1],
          sky: mean[3],
          z: [0, 0, 0, 0],
        });
    }
  const near = T.sort((a, b) => b.sl - a.sl);
  //
  const top = [];
  for (const t of tops)
    for (let q = 0; q < 4; q++) top.push({ sl: NSL + 1, t, q, cov: 1, sun: mean[1], sky: mean[3], z: [0, 0, 0, 0] });
  const all = [...far, ...top, ...near],
    buf = new ArrayBuffer(all.length * EW * 4),
    f = new Float32Array(buf),
    u = new Uint32Array(buf);
  const zq = (z) => sat(0.5 + (0.5 * z) / ext);
  all.forEach((t, j) => {
    if (t.t) {
      const o = j * EW,
        r = 1,
        te = t.t.e,
        a = t.q & 1 ? 0 : -r,
        b = t.q >> 1 ? 0 : -r,
        u0 = ((t.t.L & 1) * TS) / TW,
        v0 = ((t.t.L >> 1) * TS) / TH,
        U = (v) => 0.5 + 0.5 * v;
      f[o] = a * te;
      f[o + 1] = b * te;
      f[o + 2] = (a + r) * te;
      f[o + 3] = (b + r) * te;
      f[o + 4] = te;
      f[o + 5] = reachAt(t.t.y);
      f[o + 6] = t.t.y;
      f[o + 7] = O.cx(t.t.y);
      u[o + 9] = t.sl;
      f[o + 13] = u0 + (U(a) * TS) / TW;
      f[o + 14] = v0 + (U(b) * TS) / TH;
      f[o + 15] = u0 + (U(a + r) * TS) / TW;
      f[o + 11] = v0 + (U(b + r) * TS) / TH;
      u[o + 10] = pack4(1, t.sun, t.sky, 0);
      u[o + 12] = pack4(mean[1], mean[2], mean[3], 0);
      return;
    }
    const o = j * EW,
      tw = t.w || 1,
      th = t.h || 1,
      x0 = -ext + (2 * ext * t.i) / GX,
      x1 = -ext + (2 * ext * (t.i + tw)) / GX,
      yt = Y1 - ((Y1 - Y0) * t.j) / GY,
      yb = Y1 - ((Y1 - Y0) * (t.j + th)) / GY;
    const fw = t.sl === NSL ? farW : 1;
    f[o] = x0 * fw;
    f[o + 1] = yt;
    f[o + 2] = x1 * fw;
    f[o + 3] = yb;
    f[o + 4] = ext;
    f[o + 5] = reachAt(yt);
    f[o + 6] = reachAt(yb);
    f[o + 7] = O.cx((yt + yb) / 2);
    u[o + 8] = pack4(...t.z.map(zq));
    u[o + 9] = t.sl;
    f[o + 13] = t.i / GX;
    f[o + 14] = t.j / GY;
    f[o + 15] = (t.i + tw) / GX;
    f[o + 11] = (t.j + th) / GY;
    u[o + 10] = pack4(t.cov, t.sun, t.sky, 0);
    u[o + 12] = pack4(mean[1], mean[2], mean[3], 0);
  });
  return { buf, n: all.length, nFar: far.length, nTop: top.length, A: O.A, base: O.base, mips, ext };
}

//
export function sliceRows(b) {
  const S = NSL + 2;
  b.mips = b.mips.map((d, m) => {
    const w = TW >> m,
      h = TH >> m,
      n = w * h,
      src = new Uint32Array(d.buffer, d.byteOffset, d.length >> 2),
      out = new Uint32Array(src.length);
    for (let k = 0; k < S; k++)
      for (let c = 0; c < 2; c++)
        for (let y = 0, s = (k * 2 + c) * n, o = (c * h * S + k) * w; y < h; y++, s += w, o += w * S)
          out.set(src.subarray(s, s + w), o);
    return new Uint8Array(out.buffer);
  });
  return b;
}
export function sliceAtlas(list, tex, q) {
  const S = NSL + 2;
  list.forEach((b, i) =>
    b.mips.forEach((d, m) => {
      const w = (TW >> m) * S,
        h = TH >> m;
      q.writeTexture({ texture: tex, mipLevel: m, origin: [0, 0, i * 2] }, d, { bytesPerRow: w * 4, rowsPerImage: h }, [
        w,
        h,
        2,
      ]);
    }),
  );
}
export const sliceSize = (n) => ({ w: TW * (NSL + 2), h: TH, layers: n * 2, mips: NMIP });
const UVF = `fn slUV(uv: vec2f, s: f32, lod: f32) -> vec2f { let e = 0.5 * exp2(ceil(lod)) / ${TW}.0; return vec2f((clamp(uv.x, e, 1.0 - e) + s) / ${NSL + 2}.0, uv.y); }`;

export const SLICE_K = {
  gain: 1,
  amb: 1,
  con: 1,
  floor: 0.25,
  flank: 0.5,
  ao: 1,
  hue: 1,
  sat: 1,
  wood: 1,
  woodK: 1,
  cov: 1,
  crisp: 0.6,
  bias: -0.5,
  trans: 1,
  depth: 1,
  sharp: 0.5,
  jit: 0.1,
  warm: 0,
  iso: 0,
  dbg: 0,
  knee: 2.2,
  gold: 0,
  low: 0.5,
  occ: 0.5,
  core: 0.3,
  fsh: 0.3,
  fgain: 1,
  fsat: 1,
  fgold: 0,
  fcov: 1,
  hold: 1,
  bl: 0,
  tv: 0.4,
  topw: 1,
  topc: 1.1,
  topg: 0.8,
  cr: 1,
  cg: 1,
  cb: 1,
  isl: 0,
  cast: 1,
};

//
export function sliceDraw(K, COMMON) {
  const f = (v) => (+v).toFixed(4);
  return K.kn(
    COMMON +
      /*wgsl*/ `
@group(1) @binding(0) var<storage, read> trees: array<S2T>;
@group(1) @binding(1) var<storage, read> elems: array<S2E>;
@group(1) @binding(2) var<storage, read> vis: array<vec4f>;
@group(1) @binding(3) var<storage, read> sf: array<S2F>;
@group(1) @binding(4) var<storage, read> fcD: array<vec4f>;
@group(1) @binding(5) var fcTex: texture_2d_array<f32>;
@group(1) @binding(6) var fcSmp: sampler;
fn fcX(ti: u32) -> vec4f { return fcD[${K.nk}u + ti * 3u]; }
fn fcY(ti: u32) -> vec4f { return fcD[${K.nk}u + ti * 3u + 1u]; }
fn fcZ(ti: u32) -> vec4f { return fcD[${K.nk}u + ti * 3u + 2u]; }
${K.seam}
${SPRAYS}
${ASC_FN}
fn isL() -> bool { return $isl > 0.5; }
${UVF}
fn s2sh(F: S2F, u: f32, s: f32) -> f32 {
  var b = array<vec3f, 4>(F.sh0.xyz, vec3f(F.sh0.w, F.sh1.xy), vec3f(F.sh1.zw, F.sh2.x), F.sh2.yzw);
  let x = clamp(u, 0.0, 0.999) * 3.0; let i = u32(x);
  let r = mix(b[i], b[i + 1u], x - f32(i)); let q = clamp(s, -1.0, 1.0);
  return mix(r.y, select(r.x, r.z, q > 0.0), abs(q));
}
struct VO { @builtin(position) pos: vec4f, @location(0) uv: vec4f, @location(1) d: vec4f, @location(2) a: vec4f, @location(3) w: vec4f, @location(4) @interpolate(flat) k: vec4f, @location(5) @interpolate(flat) m: vec4f, @location(6) mv: vec2f, @location(7) @interpolate(flat) xf: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let I = vis[ii]; let ti = bitcast<u32>(I.x); let md = u32(I.z) / 4096u; let e = u32(I.z) % 4096u + vi / 6u; let cn = vi % 6u;
  var O: VO; O.pos = vec4f(2.0, 2.0, 2.0, 0.5);
  if (f32(e) >= I.y) { return O; }
  let Z = fcZ(ti); let X = fcX(ti);
  if ($iso > 0.5 && fract(Z.z * 7.13) > 0.15) { return O; }
  let T = trees[ti]; let E = elems[u32(T.r.w) + e]; let F = sf[ti];
  let cx = (50u >> cn) & 1u; let cy = (44u >> cn) & 1u;
  let zq = unpack4x8unorm(E.l.x); let ext = E.a.x;
  let zr = select(zq.xy, zq.zw, cy == 1u); let zc = (select(zr.x, zr.y, cx == 1u) * 2.0 - 1.0) * ext;
  let mx = select(E.c.x, E.c.z, cx == 1u); var my = select(E.c.y, E.c.w, cy == 1u);
  var rr = select(E.a.y, E.a.z, cy == 1u);
  let isTop = E.l.y == ${NSL + 1}u; let mz = E.c.y + (E.c.w - E.c.y) * f32(cy);
  if (isTop) { my = E.a.z; rr = E.a.y; }
  let Y = fcY(ti); let st = select(vec4f(0.0), vec4f(X.x, Y.z, Y.w, Z.x), md == 1u); let hk = 1.0 + select(st.x, Z.y, md == 2u);
  let H = T.p.w * hk; let ws = length(T.r.xy) * hk * (1.0 + st.y);
  let mid = T.p.xyz + vec3f(0.0, H * 0.5, 0.0);
  let toE = frame.camPos.xyz - mid; let dist = max(length(toE), 0.5); let V = toE / dist;
  var eh = normalize(toE.xz + vec2f(1e-4, 0.0));
  // near the bearing the crown was set for, the slices hold still in the world; further round they turn with the eye
  // share of the view from above
  let tw = smoothstep(0.5, 0.85, V.y) * $topw * step(0.0, -I.w);
  if (select(tw > 0.999, tw < 0.001, isTop)) { return O; }
  O.xf = vec2f(select(tw, -tw, isTop), abs(I.w) - 1.0);
  let hd = Y.xy; let cd = dot(eh, hd);
  if (dot(hd, hd) > 0.5) { eh = normalize(mix(eh, hd, $hold * smoothstep(0.82, 0.95, cd)) + vec2f(1e-5, 0.0)); }
  var rt = vec2f(eh.y, -eh.x);
  let L = frame.sunDir.xyz; let lh = normalize(L.xz + vec2f(1e-4));
  // level layers keep the bake's sun bearing on the sun
  if (isTop) { rt = -lh; eh = vec2f(-rt.y, rt.x); }
  // the bake holds the sun on its left; mirror when it stands on the right
  let flip = select(1.0, -1.0, dot(lh, rt) > 0.0);
  let sx = (mx - (mx - E.a.w) * st.z * smoothstep(0.2, 1.0, my)) * flip;
  var y = my * H; let yq = max(my, 0.0);
  let tl = smoothstep(0.2, 0.9, abs(V.y)) * V.y;
  var o2 = rt * sx * ws + eh * zc * ws * $depth * (1.0 - abs(tl)) + T.ln.xy * y * (0.6 + 0.4 * yq) - eh * (y - H * 0.5) * tl * 0.9;
  var zd = zc;
  if (isTop) { zd = mz; o2 = rt * mx * ws + eh * mz * ws + T.ln.xy * y * (0.6 + 0.4 * yq); y += (0.6 - length(vec2f(mx, mz)) / max(rr, 0.03)) * rr * ws * 0.6; }
  let P = T.p.xyz + vec3f(o2.x, y, o2.y);
  O.pos = frame.viewProj * vec4f(P, 1.0); O.mv = motion(P, P);
  let gi = select(bitcast<f32>(E.d.y), bitcast<f32>(E.d.w), cx == 1u); let gj = select(bitcast<f32>(E.d.z), bitcast<f32>(E.l.w), cy == 1u);
  let sl = E.l.y;
  let pxPerM = frame.res.y * 0.5 * length(vec3f(frame.viewProj[0][1], frame.viewProj[1][1], frame.viewProj[2][1])) / dist;
  let hpx = H * pxPerM;
  var lod = clamp(log2(${TH}.0 / max(hpx * ${f(Y1 - Y0)}, 1.0)) + $bias, 0.0, ${NMIP - 1}.0);
  if (isTop) { lod = clamp(log2(${TS}.0 / max(2.0 * ext * ws * pxPerM, 1.0)) + $bias, 0.0, 3.0); }
  // blend of the two baked sun bearings
  let sb = atan2(dot(lh, eh), -abs(dot(lh, rt))); let sa = select(sb, sb + 6.2832, sb < 0.0);
  let blend = select(saturate((sa - ${f(SUNA[0])}) / ${f(SUNA[1] - SUNA[0])}), 0.5, isTop);

  // light at this corner, after the stock sprays
  let fx = clamp((mx - E.a.w) / rr, -1.2, 1.2) * flip; let fz = clamp(zd / rr, -1.0, 1.0);
  let fw2 = rt * fx + eh * fz;
  let rel = rt * fx * rr * ws + eh * zd * ws;
  let pp = vec2f(-lh.y, lh.x);
  let b0 = min(T.ln.w, 0.6) * 0.8;
  let u = saturate((my - b0) / (0.95 - b0));
  let sh = s2sh(F, u, dot(rel, pp) / max(T.r.z * mix(1.0, 0.4, u) * 0.85, 0.3)) * F.amb.w;
  let sun = frame.sunE.rgb * sh;
  let am = F.amb.rgb * mix(F.lo.rgb, vec3f(1.0), u);
  let N = normalize(vec3f(fw2.x, 0.6, fw2.y));
  let amE = am * clamp(1.0 + dot(F.dir.xyz, N), 0.4, 2.2);
  let cs = dot(V, -L);
  let larch = isL();
  let acr = lh - eh * dot(lh, eh) * 0.6;
  let fdir = normalize(acr + lh * 0.15 + vec2f(1e-4));
  let fl = dot(fw2, fdir) + (u - 0.5) * 0.3;
  let flank = 0.6; let tone = 0.5; let ao = 0.55;
  var alb = T.col.rgb;
  if (!larch) { alb *= 0.5 + 0.6 * ao; alb = mix(alb, vec3f(lum(alb)), 0.06); }
  let stand = 0.3 + 0.7 * saturate((1.0 - F.lo.w) * 2.0);
  let low = mix(mix(0.95, ${f(K.low)}, stand), 1.05, smoothstep(0.05, 0.85, u));
  let refl = select((0.26 + 0.14 * saturate(0.5 - 0.6 * cs) + 0.08 * saturate(cs + 0.3)) * ${f(K.g1)}, (0.36 + 0.22 * saturate(0.5 - 0.6 * cs)) * ${f(K.g0)}, larch);
  let fw = 0.05 + 0.6 * pow(saturate(cs * 0.5 + 0.5), 5.0) + 0.5 * pow(saturate(cs), 10.0);
  let alb2 = alb * alb / max(lum(alb), 1e-3);
  let ms = select(alb * 0.1, mix(alb2, alb, 0.8) * vec3f(1.0, 1.0, 1.3) * 0.8 * ${f(K.ms)}, larch);
  var D = sun * (alb * refl * 0.85 * 0.6 * 1.1 + alb2 * fw * 0.66 * 0.6 * select(0.12, 0.7, larch) * $trans + ms * 0.7 * 0.9);
  if (larch) { let kk = (0.9 * lum(frame.sunE.rgb) * ${f(K.cap)}); D = D / (1.0 + lum(D) / kk) * 1.3; }
  var amb: vec3f;
  if (larch) { amb = mix(amE, vec3f(lum(am)) * alb * vec3f(0.98, 1.03, 1.3) / max(lum(alb), 1e-3), 0.75) * alb * (0.5 + 1.5 * ao) * ${f(K.a0)}; }
  else { amb = amE * alb * (0.25 + 2.2 * ao); amb = mix(amb, vec3f(lum(amE)) * alb * (0.25 + 2.2 * ao), 0.6) * ${f(K.a1)}; }
  var xd = seamSun(D * low, larch, T.nb2.y, lum(frame.sunE.rgb)); var xa = seamSky(larch, T.nb2.y) * amb * mix(0.6, 1.15, flank) * mix(F.lo.w, 1.0, smoothstep(0.2, 0.95, u)) * mix(0.7, 1.1, u);
  var col = vec3f(0.0);
  ${VALLEY_S2}
  xa += col;
  if (larch && x_leaf_on()) {
    let st = x_leaf_stand(T);
    let o = x_leaf_bcrown(xd, xa * (0.85 + 0.3 * st.z), T.col.rgb, P, fw2 / 0.9, V, u, 0.0, 0.0, x_leaf_seed(T), sh, x_leaf_big(T.p.xyz, H), 1.0, 1.06);
    xd = o.d; xa = o.a;
  }
  let cu = saturate((my - T.ln.w) / max(T.ln.z - T.ln.w, 0.2));
  // crowns standing behind others and the lower crown sit in shade
  let big = smoothstep(70.0, 150.0, hpx);
  let j = (1.0 + $jit * X.w * mix(0.5, 1.0, big)) * mix($fgain, 1.0, big) * (1.0 - $bl * (smoothstep(0.0, 0.7, cs) - 0.3)) * (1.0 - $occ * X.z * (1.0 - 0.6 * cu) * big) * mix(1.0, mix(1.0 - $low * 0.6, 1.0 + $low * 0.25, smoothstep(0.0, 0.8, cu)), 0.4 + 0.6 * big);
  let bark = select(vec3f(0.055, 0.05, 0.046), vec3f(0.075, 0.055, 0.042), larch) * $wood;
  let wc = bark * (sun * (0.2 + 0.35 * saturate(dot(V, L) * 0.5 + 0.5)) * 0.6 + mix(amE, vec3f(lum(amE)), 0.5) * 0.8 * mix(F.lo.w, 1.0, 0.4));
  O.uv = vec4f(gi, gj, fl, u);
  O.d = vec4f(xd * $gain * j * select(1.0, $topg, isTop), saturate(dot(V, -L) * 0.5 + 0.5));
  O.a = vec4f(xa * $amb * j * select(1.0, $topg, isTop), sh);
  O.w = vec4f(wc, select(fx, 1.0, isTop));
  O.k = vec4f(Z.w * 8.0 + f32(sl), lod, blend, Z.z);
  let mn = unpack4x8unorm(E.d.x);
  O.m = vec4f(mix(mn.x, mn.y, blend), mn.z, X.y, big);
  ${ASC_VS}
  return O;
}
@fragment fn fs(i: VO) -> GOut {
  let kk = u32(i.k.x + 0.5); let lay = i32(kk / 8u); let sl = f32(kk % 8u); let lod = i.k.y; let uv = slUV(i.uv.xy, sl, lod);
  let A = textureSampleLevel(fcTex, fcSmp, uv, lay, lod);
  let n = fract(ign(i.pos.xy) + i.k.w * 7.31 + i.k.x * 0.37);
  let cr = $crisp * (1.0 - 0.6 * saturate(lod / 3.0));
  var a = mix(A.r, smoothstep(0.25, 0.6, A.r), cr) * mix($fcov, $cov, i.m.w);
  ${ASC_COV}
  if (i.xf.x != 0.0) { let w = abs(i.xf.x); let m = fract(ign(i.pos.yx + 17.0) + i.k.w * 3.7); if (i.xf.x < 0.0) { if (m >= min(1.0, w * 1.6)) { discard; } a *= $topc; } else if (m < max(0.0, w * 1.6 - 0.6)) { discard; } }
  // crossfade between levels for free cameras
  if (i.xf.y > 0.0) { let m = fract(ign(i.pos.xy + 41.0) + i.k.w * 5.3); if (select((m >= i.xf.y), (m < i.xf.y - 2.0), (i.xf.y > 1.5))) { discard; } }
  if (a <= n) { discard; }
  let B = textureSampleLevel(fcTex, fcSmp, uv, lay + 1, lod);
  var s = mix(A.g, A.b, i.k.z); var ao = A.a;
  // local contrast between limbs
  if ($sharp > 0.0) { let l2 = select(min(lod + 3.0, ${NMIP - 1}.0), min(lod + 2.0, 4.0), i.xf.x < 0.0); let C = textureSampleLevel(fcTex, fcSmp, slUV(i.uv.xy, sl, l2), lay, l2); s = saturate(s + (s - mix(C.g, C.b, i.k.z)) * $sharp); ao = saturate(ao + (ao - C.a) * $sharp * 0.7); }
  let tn = ((B.r - 0.5) * 2.0 + i.m.z * $tv) * $hue; let wood = saturate(B.g * 1.33) * mix(0.35, 1.0, i.m.w); let dead = smoothstep(0.8, 1.0, B.g);
  let dep = B.b * 2.0 - 1.0;
  let fl = i.uv.z + (s - i.m.x) * 0.8;
  let flank = smoothstep(-0.45, 0.55, fl);
  let fm = mix(1.0, mix($fsh, 2.0 - $fsh - 0.3, flank), $flank);
  // the heart of the crown stays dark
  let heart = 1.0 - $core * i.m.w * (1.0 - smoothstep(0.1, 0.8, abs(i.w.w) + 0.3 * max(dep, 0.0)));
  let sm = max(i.m.x, 0.1);
  // direct light about its mean over the crown, so contrast leaves brightness alone
  let dk = max(0.0, 1.0 + (s / sm - 1.0) * $con * (0.6 + 0.4 * i.m.w) * select(1.0, 1.5, i.xf.x < 0.0));
  var dmul = ($floor + (1.0 - $floor) * dk) * fm;
  if (dmul > 1.0) { let x = (dmul - 1.0) / max($knee - 1.0, 0.05); dmul = 1.0 + ($knee - 1.0) * x / (1.0 + x) * 1.3; }
  let ak = max(0.1, 1.0 + (ao - i.m.y) * 1.6 * $ao) * mix(1.0, mix(0.65, 1.2, flank), $flank);
  var d = i.d.rgb * dmul * heart; var am = i.a.rgb * ak * heart;
  if (isL()) {
    // exposed shoots turn amber first, sheltered ones keep yellow; light in shade runs deeper
    let tc = vec3f(1.0 + 0.1 * tn, 1.0 - 0.08 * tn, 1.0 - 0.2 * tn);
    let deep = mix(vec3f(1.06, 0.94, 0.8), vec3f(1.0), saturate(s * 1.5));
    d *= tc * deep; am *= tc;
  } else {
    let tc = vec3f(1.0 + 0.18 * tn, 1.0 + 0.1 * tn, 1.0 - 0.05 * tn);
    d *= tc; am *= mix(vec3f(1.0), tc, 0.6);
  }
  var col = d + am;
  let gd = mix($fgold, $gold, i.m.w);
  col *= vec3f(1.0 + 0.1 * $warm - 0.08 * gd, 1.0 - 0.05 * $warm + 0.08 * gd, 1.0 - 0.1 * $warm) * vec3f($cr, $cg, $cb);
  col = max(vec3f(0.0), mix(vec3f(lum(col)), col, mix($fsat, $sat, i.m.w)));
  ${ASC_COL}
  let wc = i.w.rgb * (0.5 + 1.0 * s) * (0.6 + 0.8 * ao) * (0.8 + 0.4 * B.r) * mix(1.0, 2.2, dead);
  col = mix(col, wc, wood * $woodK);
  if ($dbg > 1.5 || $fcmask > 0.5) { col = vec3f(4.0, 0.0, 4.0); } else if ($dbg > 0.5) { col = vec3f(s, ao, wood) * 0.5; }
  return GOut(vec4f(finite3(col), 1.0), i.mv);
}
struct SO { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) k: f32 };
@vertex fn vsShadow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SO {
  let T = trees[ii]; let E = elems[u32(T.r.w)]; let ext = E.a.x;
  let c = vec2f(f32((50u >> vi) & 1u), f32((44u >> vi) & 1u));
  let eh = normalize(frame.sunDir.xz + vec2f(1e-4)); let rt = vec2f(-eh.y, eh.x);
  let y = mix(${f2(Y1)}, ${f2(Y0)}, c.y) * T.p.w; let off = rt * (c.x * 2.0 - 1.0) * ext * length(T.r.xy) + T.ln.xy * y;
  return SO(shadowClip(T.p.xyz + vec3f(off.x, y, off.y)), c, fcD[${K.nk}u + ii * 3u + 2u].w );
}
@fragment fn fsShadow(i: SO) {
  let a = textureSampleLevel(fcTex, fcSmp, slUV(i.uv, ${NSL}.0, 1.5), i32(i.k + 0.5), 1.5).r;
  if (a * $cast < 0.2 + 0.8 * hash13(vec3f(floor(i.pos.xy), 1.0))) { discard; }
}
`,
  );
}

const f2 = (v) => (+v).toFixed(4);

//
export function slicePrepare(ctx, trees, sites) {
  const idx = trees.map((t, i) => i).sort((a, b) => sites[b].px - sites[a].px),
    done = [];
  let mean = 0;
  for (const i of idx) {
    const t = trees[i],
      s = sites[i];
    let push = 0,
      wsum = 0;
    for (const j of done) {
      const o = trees[j],
        d = Math.hypot(o.x - t.x, o.z - t.z);
      if (d > 14) continue;
      const w = 1 - d / 14;
      push += sites[j].sv * w;
      wsum += w;
    }
    const rnd = hsh(s.id + 91) * 2 - 1;
    s.sv = wsum > 0.15 ? clamp((-push / wsum) * 1.6 + rnd * 0.5, -1, 1) : rnd;
    if (Math.abs(s.sv) < 0.35) s.sv = (s.sv < 0 ? -1 : 1) * (0.35 + 0.3 * hsh(s.id + 92));
    done.push(i);
    mean += (s.occ || 0) / trees.length;
  }
  for (const s of sites) s.so = (s.occ || 0) - mean;
}
export function slicePlace(t, s, R, w) {
  R.w *= w;
  R.X = [s.crowd, hsh(s.id + 93) * 2 - 1, s.so || 0, s.sv || 0];
  R.Y = s.px > 0 ? [Math.cos(s.face), Math.sin(s.face), 0, 0] : [0, 0, 0, 0];
}
