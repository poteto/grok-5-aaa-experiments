import { RINGS, ROFF, NVW, GRID, MIPS } from './views.js';
import { SUNMAX, SKYMAX } from './bakewgsl.js';
const f = (x) => (+x).toFixed(5);

export const KNOBS = {
  fCov: 1.0,
  fLod: -0.5,
  fSoft: 0.4,
  fVar: 1.0,
  fWarp: 1.0,
  fSway: 1.0,
  fLimb: 1.0,
  fGust: 1.0,
  fShimmer: 1.0,
  fFollow: 1.0,
  fDepth: 1.0,
  fGridPx: 40,
  fUnder: 0.25,
  fTopCov: 1.6,
  fR: 1.03,
  fG: 1.03,
  fB: 0.98,
  fGain: 1.17,
  fCR: 0.88,
  fCG: 0.96,
  fCB: 1.08,
  fLR: 1.0,
  fLG: 1.0,
  fLB: 1.0,
  fGround: 1.0,
  fYoung: 0.6,
  fTR: 0.92,
  fTB: 1.5,
  cOn: 0,
  cGain: 1.03,
  cCov: 1.0,
  cSoft: 0.15,
  cVar: 1.0,
  cCalm: 0,
  cHue: 1.0,
};
export const KKEYS = Object.keys(KNOBS);
const K = (k) => {
  const i = KKEYS.indexOf(k);
  if (i < 0) throw k;
  return `FX.k[${i >> 2}].${'xyzw'[i & 3]}`;
};
const sub = (s) => s.replace(/\$(\w+)/g, (_, k) => K(k));

export const FCOMMON = /* wgsl */ `
const FNV = ${NVW}u; const FNE = ${RINGS.length}u; const FG = ${GRID}u; const FGN = ${(GRID + 1) * (GRID + 1)}u;
var<private> FEL: array<f32, ${RINGS.length}> = array<f32, ${RINGS.length}>(${RINGS.map((r) => f(r[0])).join(',')});
var<private> FNA: array<u32, ${RINGS.length}> = array<u32, ${RINGS.length}>(${RINGS.map((r) => r[1] + 'u').join(',')});
var<private> FRO: array<u32, ${RINGS.length}> = array<u32, ${RINGS.length}>(${ROFF.map((r) => r + 'u').join(',')});
struct FV { rect: vec4f, ext: vec4f, z: vec4f, d: vec4f };
struct FM { c: vec4f, b: vec4f, g: vec4f, e: vec4f, m: vec4f };
@in ro fd: array<vec4f>;
fn fModel(i: u32) -> FM {
  let o = 1u + i * 3u; let q = u32(fd[0].z) + i * 2u; return FM(fd[o], fd[o + 1u], fd[o + 2u], fd[q], fd[q + 1u]);
}
fn fView(i: u32) -> FV { let o = u32(fd[0].x) + i * 4u; return FV(fd[o], fd[o + 1u], fd[o + 2u], fd[o + 3u]); }
fn fGrid(i: u32, x: u32, y: u32) -> f32 {
  let k = i * FGN + y * (FG + 1u) + x; return fd[u32(fd[0].y) + k / 4u][k % 4u];
}
fn fRing(el: f32) -> vec2f {
  var e = 0u; var t = 0.0;
  for (var j = 0u; j < FNE - 1u; j++) {
    if (el > FEL[j]) {
      e = j; t = saturate((el - FEL[j]) / (FEL[j + 1u] - FEL[j]));
    }
  }
  return vec2f(f32(e), t);
}
fn fAz(e: u32, lt: vec3f) -> vec2f {
  let n = FNA[e]; if (n == 1u) { return vec2f(0); }
  let az = fract(atan2(lt.z, lt.x) / 6.2831853 + 1.0) * f32(n);
  return vec2f(floor(az), fract(az));
}
fn fIdx(e: u32, a: f32) -> u32 { return FRO[e] + u32(a) % FNA[e]; }
fn fUV(W: FV, uv: vec2f, lod: f32, inv: vec2f) -> vec2f {
  let m = inv * 0.5 * exp2(ceil(max(lod, 0.0)));
  return W.rect.xy + clamp(uv * W.rect.zw, m, max(W.rect.zw - m, m));
}
`;

export const STAND = /* wgsl */ `
struct FStand { a: vec4f, b: vec4f, o0: vec4u, o1: vec4u };
@in ro fstand: array<vec4u>;   // [0] header; then per tree 4 vec4
fn fSt(i: u32) -> FStand {
  let o = 1u + i * 4u;
  return FStand(bitcast<vec4f>(fstand[o]), bitcast<vec4f>(fstand[o + 1u]), fstand[o + 2u], fstand[o + 3u]);
}
`;

export const FUNI = `struct FXU { k: array<vec4f, ${Math.ceil(KKEYS.length / 4)}>, a: vec4f, b: vec4f };\n@in uniform FX: FXU;\n`;

export const FSPLIT =
  FCOMMON +
  STAND +
  FUNI +
  sub(/* wgsl */ `
@in rw vis: array<Vis>;
@in rw args: array<u32>;
@in rw fargs: array<atomic<u32>>;
@in rw flist: array<vec4u>;
@in rw flight: array<vec4f>;
fn fGustAt(xz: vec2f, t: f32) -> f32 {
  let g = windGust(xz, t);
  let d = U.wind.xy; let s = vec2f(-d.y, d.x);
  let q = vec2f(dot(xz, d) - t * 8.0, dot(xz, s));
  let n = noiseTex(q / vec2f(70.0, 160.0), 0.0).r;
  let n2 = noiseTex(q / vec2f(31.0, 55.0) + vec2f(0.37, t * 0.01), 0.0).g;
  return saturate(smoothstep(0.75, 1.25, g) * 0.45 + smoothstep(0.42, 0.62, n * 0.65 + n2 * 0.35) * 0.8);
}
fn fGustSoft(xz: vec2f, t: f32) -> f32 {
  let g = gustSoft(xz, t);
  let d = U.wind.xy; let s = vec2f(-d.y, d.x);
  let q = vec2f(dot(xz, d) - t * 6.0, dot(xz, s));
  let n = noiseTex(q / vec2f(110.0, 240.0), 5.0).r;
  let n2 = noiseTex(q / vec2f(150.0, 260.0) + vec2f(0.37, t * 0.005), 5.0).g;
  return saturate(smoothstep(0.7, 1.3, g) * 0.45 + smoothstep(0.38, 0.66, n * 0.65 + n2 * 0.35) * 0.8);
}
fn fGustCalm(xz: vec2f, t: f32) -> f32 {
  var g = 0.0;
  for (var k = -3; k <= 3; k++) { g += fGustSoft(xz, t + f32(k) * 0.25) * (4.0 - abs(f32(k))); }
  return g / 16.0;
}
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x; if (i >= args[1]) { return; }
  let V = vis[i]; if (V.k.x >= 1.0) { return; }
  let mi = u32(V.b.w); let F = fModel(mi);
  let ctr = world(V, toW(V, F.c.xyz));
  let lt = toL(V, normalize(U.leye.xyz - ctr));
  let r = fRing(asin(clamp(lt.y, -1.0, 1.0)));
  var e = u32(r.x); var v0 = 0u; var v1 = 0u; var w = 0.0;
  let jit = (fract(V.c.w * 7.77) - 0.5) * 0.3;
  if (held()) {
    e = min(e + select(0u, 1u, r.y + jit > 0.5), FNE - 1u);
    let a = fAz(e, lt); v0 = fIdx(e, a.x + step(0.5, a.y + jit)); v1 = v0;
  } else {
    let ef = smoothstep(0.38, 0.62, r.y);
    if (ef >= 1.0) { e = min(e + 1u, FNE - 1u); }
    let a = fAz(e, lt); let af = smoothstep(0.38, 0.62, a.y);
    if (ef > 0.0 && ef < 1.0) {
      let e1 = min(e + 1u, FNE - 1u); let a1 = fAz(e1, lt);
      v0 = fIdx(e, a.x + step(0.5, a.y)); v1 = fIdx(e1, a1.x + step(0.5, a1.y)); w = ef;
    } else if (af >= 1.0) { v0 = fIdx(e, a.x + 1.0); v1 = v0; }
    else { v0 = fIdx(e, a.x); v1 = fIdx(e, a.x + 1.0); w = af; }
  }
  let cap = u32(FX.a.z);
  let px = select(V.k.z / U.geo.w, 0.0, U.cap.z > 0.5);
  let tier = select(select(2u, 1u, px > $fGridPx), 0u, px > $fGridPx * 3.0);
  let rec = vec4u(i, mi * FNV + v0, 0u, bitcast<u32>(w));
  let rec2 = vec4u(i, mi * FNV + v1, 1u, bitcast<u32>(w));
  let sl = tier * 5u + 1u; let base = tier * cap;
  flist[base + atomicAdd(&fargs[sl], 1u)] = rec;
  if (w > 0.0) { flist[base + atomicAdd(&fargs[sl], 1u)] = rec2; }

  let M = models[mi]; let S = specs[M.e.x]; let St = fSt(u32(V.k.w));
  var tn = tintOf(V, S);
  let vr = $fVar * U.look3.z * select(1.0, $cVar, $cOn > 0.5);
  let hv = fract(V.c.w * 31.7) - 0.5; let hv2 = fract(V.c.w * 71.3) - 0.5;
  let reachV = 1.0 + 0.4 * smoothstep(120.0, 450.0, distance(U.eye.xyz, ctr));
  tn *= 1.0 + vr * reachV * (St.a.z * 0.10 + hv * 0.16);
  let hue = vr * (St.a.w * 0.6 + hv2) * select(1.0, $cHue, $cOn > 0.5);
  tn *= vec3f(1.0 + 0.10 * hue, 1.0, 1.0 - 0.12 * hue);
  tn *= F.g.rgb * vec3f($fR, $fG, $fB) * $fGain * select(1.0, $cGain, $cOn > 0.5);
  tn *= select(vec3f($fLR, $fLG, $fLB), vec3f($fCR, $fCG, $fCB), S.T.w > 0.5);
  tn *= mix(vec3f(1.0), vec3f($fTR, 1.0, $fTB), smoothstep(0.5, 1.0, normalize(U.eye.xyz - ctr).y));
  let cw = world(V, toW(V, vec3f(M.x.x, F.b.y, M.x.y)));
  let tv = normalize(U.eye.xyz - ctr);
  let air = airLight(cw);
  let windK = smoothstep(10.0, 40.0, V.k.z / U.geo.w) * select(1.0, 0.0, U.cap.z > 0.5 || U.wind.z <= 0.0);
  var g = vec2f(0); var sw = array<vec4f, 2>(vec4f(0), vec4f(0));
  if (windK > 0.0) {
    let sd = u32(V.c.w * 65536.0);
    let hz = clamp(S.wind.x, 0.3, 0.8) * (0.85 + 0.3 * fract(V.c.w * 7.13));
    for (var k = 0u; k < 2u; k++) {
      let t = select(U.eye.w, U.fwd.w, k == 1u);
      var lh = S.wind.y;
      if ($cCalm > 0.0) { g[k] = fGustCalm(V.a.xz, t) * $fGust; lh = min(lh, 0.8); } else { g[k] = fGustAt(V.a.xz, t) * $fGust; }
      sw[k] = vec4f(swing(t, hz, sd), swing(t, hz * 0.83, sd + 101u), swing(t, lh, sd + 211u), swing(t, lh * 1.03, sd + 307u));
    }
  }
  let o = i * 8u;
  flight[o] = vec4f(tn, g.x);
  let nA = normalize(vec3f(tv.x, 0.0, tv.z) * 0.6 + vec3f(0, 1, 0) + vec3f(1e-4, 0, 0));
  let hy = F.b.z * V.a.w;
  let smap = 0.5 * (otherShadow(V, M, cw) + otherShadow(V, M, cw + vec3f(0, hy * 0.6, 0)));
  let CV = vk_cvFetch(cw + vec3f(0, hy * 0.8, 0) + tv * F.b.w * V.a.w);
  let CM = vk_cvFetch(cw);
  var sky = vk_cvLight(CV, cw + vec3f(0, hy * 0.8, 0) + tv * F.b.w * V.a.w, nA);
  sky = mix(vec3f(luma(sky)), sky, 0.75);
  let stand = vk_cvStand(CV, CM);
  flight[o + 1u] = vec4f(sky * 1.71 * 0.900 * stand.x, smap);
  flight[o + 7u] = vec4f(mix(0.945, 0.567, smoothstep(0.5, 1.3, tv.y)) * 1.400 * stand.y, CM.ms * mix(0.3, 1.0, smap), hy, CV.sky);
  flight[o + 2u] = vec4f(air.inscatter, g.y);
  flight[o + 3u] = vec4f(air.transmittance, windK);
  flight[o + 4u] = vec4f(cw, F.b.w * V.a.w * V.b.z);
  flight[o + 5u] = sw[0];
  flight[o + 6u] = sw[1];
}`);

export const crownShader = () =>
  FCOMMON +
  STAND +
  FUNI +
  sub(/* wgsl */ `
@in ro flist: array<vec4u>; @in ro flight: array<vec4f>;
@in uniform FL: vec4u;
@in tex fa; @in tex fb; @in tex fc;
struct FOut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) p: vec3f,
  @location(2) @interpolate(flat) id: vec4u,
  @location(3) @interpolate(flat) k: vec4f,
  @location(4) @interpolate(flat) tn: vec4f,
  @location(5) @interpolate(flat) ax: vec4f,
  @location(6) mv: vec3f,
  @location(7) @interpolate(flat) amb: vec4f,
  @location(8) @interpolate(flat) air: vec4f,
  @location(9) @interpolate(flat) airT: vec4f,
  @location(10) sh: vec4f,
  @location(11) @interpolate(flat) zc: vec4f,
  @location(12) rel: vec3f,
  @location(13) @interpolate(flat) cc: vec4f,
  @location(14) cv: vec4f,                       // indirect light, beam through the canopy
};
fn fMove(V: Vis, M: Model, S: Spec, l: vec3f, ph: f32, reach: f32, sw: vec4f, g: f32, wk: f32) -> vec3f {
  let H = M.b.x * V.a.w; let y = saturate(l.y / M.b.x);
  let amp = U.wind.z * mix(0.8, 1.1, saturate(V.d.w)) * wk;
  let flex = 1.3 - S.bl.w * 0.6;
  let d = U.wind.xy; let sd = vec2f(-d.y, d.x);
  let along = 0.15 + 1.5 * g + (0.45 + 0.6 * g) * sw.x * 0.8;
  let side = (0.4 + 0.6 * g) * sw.y * 0.5;
  let h0 = (d * along + sd * side) * (bendK(y) * H * 0.03 * flex * amp * $fSway);
  let m = smoothstep(0.2, 0.8, ph);
  let s1 = mix(sw.z, sw.w, m) * 1.3; let s2 = mix(sw.w, -sw.z, m) * 0.5;
  let ang = ph * 9.0 + V.c.w * 6.0; let ax = normalize(d + vec2f(cos(ang), sin(ang)) * 1.1);
  let h = ax * s1 + vec2f(-ax.y, ax.x) * s2 + d * g * 1.3;
  let la = (0.07 + S.sw.x * 2.6) * reach * (0.5 + 0.9 * g) * min(amp, 2.0) * $fLimb * clamp(H / 8.0, 0.6, 1.4);
  return vec3f(h0.x, 0.0, h0.y) + vec3f(h.x, S.sw.y * s2 * 1.6, h.y) * la;
}
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> FOut {
  var o: FOut; o.pos = vec4f(2, 2, 0, 1);
  let R = flist[FL.x + ii]; let CG = FL.y; let second = R.z == 1u;
  let w = bitcast<f32>(R.w);
  let V = vis[R.x]; let mi = u32(V.b.w); let M = models[mi]; let S = specs[M.e.x]; let F = fModel(mi);
  let vid = R.y; let W = fView(vid);
  let ti = u32(V.k.w); let St = fSt(ti);
  let gx = vi % (CG + 1u); let gy = vi / (CG + 1u);
  let uv = vec2f(f32(gx), f32(gy)) / f32(CG);
  let gd = fGrid(vid, gx * FG / CG, gy * FG / CG);

  let ctr = world(V, toW(V, F.c.xyz));
  let toE = U.eye.xyz - ctr; let dist = max(length(toE), 0.5); let tv = toE / dist;
  var bd = normalize(toW(V, W.d.xyz));
  let top = W.d.y > 0.999;
  var fw = bd; var rt: vec3f;
  if (top) { rt = normalize(toW(V, vec3f(1, 0, 0))); }
  else {
    let el = asin(clamp(tv.y, -1.0, 1.0)); let bel = asin(bd.y);
    let e2 = mix(bel, clamp(el, bel - 0.35, bel + 0.35), $fFollow);
    let hz = normalize(mix(normalize(bd.xz), normalize(tv.xz + vec2f(1e-5, 0)), $fFollow));
    fw = vec3f(hz.x * cos(e2), sin(e2), hz.y * cos(e2)); rt = impRight(fw);
  }
  let up = cross(fw, rt);
  let q = vec2f(W.ext.x + (uv.x * 2.0 - 1.0) * W.ext.z, W.ext.y + (1.0 - uv.y * 2.0) * W.ext.w);
  let z = mix(W.z.x, gd, $fDepth);
  let ofs = rt * q.x + up * q.y + fw * z;
  var lc = toW(V, F.c.xyz);
  var lo = vec3f(ofs.x * V.b.z, ofs.y, ofs.z * V.b.z);
  var l = lc + lo;
  let wk = $fWarp * select(select(1.0, 0.4, St.o1.w == 2u), 0.0, St.o1.w == 1u);
  let cc = toW(V, vec3f(M.x.x, F.b.y, M.x.y));
  var rel = (l - cc) / vec3f(F.b.w * V.b.z, F.b.z, F.b.w * V.b.z);
  if (wk > 0.0) {
    let s1 = fract(V.c.w * 13.71) * 6.2832; let s2 = fract(V.c.w * 91.3) - 0.5; let s3 = fract(V.c.w * 57.1) - 0.5;
    let dirw = vec2f(cos(s1), sin(s1));
    let inC = smoothstep(F.b.y - F.b.z * 1.3, F.b.y - F.b.z * 0.6, l.y);
    let rr = l.xz - cc.xz; let al = dot(rr, dirw);
    let stretch = 1.0 + wk * inC * (0.16 * sign(al) * (0.4 + abs(s2)));
    let shoulder = 1.0 + wk * inC * s3 * 0.35 * clamp(rel.y, -1.0, 1.0);
    var r2 = rr + dirw * al * (stretch - 1.0); r2 *= shoulder;
    r2 += dirw * wk * inC * 0.06 * F.b.w * (rel.y + 1.0) * s2 * 2.0;
    l = vec3f(cc.x + r2.x, l.y, cc.z + r2.y);
  }
  let p0 = world(V, l);
  let reach = saturate(length(rel.xz) * 0.9 + 0.25 * rel.y) * smoothstep(-1.3, -0.5, rel.y);
  let phs = 0.5 + 0.5 * sin(dot(toL(V, l), vec3f(1.3, 1.7, 1.1)) + V.c.w * 10.0);
  let fo = R.x * 8u; let L0 = flight[fo]; let L2 = flight[fo + 2u]; let L3 = flight[fo + 3u];
  let windK = L3.w; let gust = L0.w;
  var m0 = vec3f(0); var m1 = vec3f(0);
  if (windK > 0.0) {
    for (var k = 0u; k < 2u; k++) {
      let mv = fMove(V, M, S, l, phs, reach, flight[fo + 5u + k], select(gust, L2.w, k == 1u), windK);
      if (k == 0u) { m0 = mv; } else { m1 = mv; }
    }
  }
  let p = p0 + m0;
  let upper = max(V.a.y + mix(M.b.z, M.b.x, 0.7) * V.a.w - p.y, 0.0);
  o.pos = treeClip(p, upper * 0.5);
  o.p = p0; o.mv = m1 - m0; o.uv = uv; o.rel = rel;
  o.id = vec4u(R.x, vid, ti, M.e.x);
  let tpm = W.z.z / V.a.w;
  let lod = log2(max(tpm * dist / U.right.w, 1e-3));
  let steep = smoothstep(0.5, 1.3, tv.y);
  o.k = vec4f(lod, select(0.0, -1.0, second), w, steep);
  o.tn = vec4f(L0.rgb, gust * windK * min(U.wind.z, 1.5));
  o.ax = vec4f(fw * V.a.w, f32(turnOf(V.c.x)));
  o.zc = vec4f(W.z.x, W.z.y, z, F.b.x);
  o.cc = flight[fo + 4u];
  let L1 = flight[fo + 1u]; let L7 = flight[fo + 7u];
  o.amb = vec4f(0.0, 0.0, 0.0, L7.x);
  o.air = L2; o.airT = L3;
  let ext = vec3f(o.cc.w, L7.z, o.cc.w);
  let rc = rel / max(length(rel), 1.0) * 0.75;
  let qc = o.cc.xyz + rc * ext;
  let Ld = frame.sunDir; let dn = Ld / max(ext, vec3f(0.3));
  let bq = dot(rc, dn); let aq = dot(dn, dn);
  let ex = (-bq + sqrt(max(bq * bq - aq * (dot(rc, rc) - 1.0), 0.0))) / aq;
  let beam = min(vk_cvFetch(qc + Ld * (max(ex, 0.0) + 0.8)).sun, L1.w);
  let Cq = vk_cvNear(qc);
  let open = clamp(Cq.sky / max(L7.w, 0.2), 0.5, 1.3);
  o.cv = vec4f(L1.rgb * mix(1.0, open, 0.8), beam);
  o.sh = vec4f(flight[fo + 5u].z * windK, mix(L7.y, Cq.ms * mix(0.3, 1.0, L1.w), 0.6), phs, 0.0);
  return o;
}
fn fSunOf(b: vec4f, k: u32) -> f32 { return b[k] * ${f(SUNMAX)}; }

@fragment fn fs(i: FOut) -> SurfaceOut {
  let V = vis[i.id.x];
  let dz = dither(i.pos.xy + 17.0, 0.3);
  if (V.k.x > 0.0 && dz < V.k.x) { discard; }
  if (i.k.z > 0.0) { let d2 = dither(i.pos.xy + 41.0, V.c.w * 3.1); if ((i.k.y < 0.0) != (d2 < i.k.z)) { discard; } }
  let W = fView(i.id.y);
  let inv = FX.a.xy;
  let lod = clamp(i.k.x + $fLod, 0.0, ${f(MIPS - 1)});
  let uv = fUV(W, i.uv, lod, inv);
  let A = textureSampleLevel(fa, sLinear, uv, lod);
  if (A.a < 0.02) { discard; }
  let steep = i.k.w;
  let crisp = $cOn > 0.5;
  let full = U.look2.z * U.look2.z * $fCov * mix(1.0, $fTopCov, steep) * select(1.0, $cCov, crisp);
  let a0 = 1.0 - pow(1.0 - min(A.a, 0.999), full);
  let nz = dither(i.pos.xy, V.c.w);
  let spread = select(mix(0.3, 1.0, saturate($fSoft + i.k.x * 0.25)), mix(0.2, 0.8, saturate($cSoft + i.k.x * 0.2)), crisp);
  if (a0 <= max(0.5 + (nz - 0.5) * spread, 0.03)) { discard; }
  let ia = 1.0 / A.a;
  let B = textureSampleLevel(fb, sLinear, uv, lod) * ia;
  let lodc = clamp(lod - 1.0, 0.0, ${f(MIPS - 2)});
  let C0 = textureSampleLevel(fc, sLinear, fUV(W, i.uv, lodc, inv * 2.0), lodc);
  let C = vec4f(select(vec2f(0.5, 0.0), C0.xy / max(C0.z, 0.004), C0.z > 0.004), 0.0, 1.0);
  let a = A.rgb * ia;
  let k = u32(i.ax.w); let S = specs[i.id.w]; let F = fModel(u32(V.b.w));
  let needle = S.T.w > 0.5;
  let lod2 = clamp(max(i.k.x + 2.5, log2(W.z.z * 0.5)), 1.0, ${f(MIPS - 1)}); let uv2 = fUV(W, i.uv, lod2, inv);
  let A2 = textureSampleLevel(fa, sLinear, uv2, lod2); let B2 = textureSampleLevel(fb, sLinear, uv2, lod2);
  let ia2 = 1.0 / max(A2.a, 0.02);
  let sun0 = fSunOf(B, k); let sky0 = a.x * ${f(SKYMAX)};
  let sunM = fSunOf(B2, k) * ia2; let skyM = A2.r * ia2 * ${f(SKYMAX)};
  let wood = saturate(a.z); let leaf = 1.0 - wood;

  let z = i.zc.x + (C.x * 2.0 - 1.0) * i.zc.y;
  let p = i.p + i.ax.xyz * (z - i.zc.z);
  let L = frame.sunDir; let v = normalize(U.eye.xyz - p);

  let airv = saturate(smoothstep(0.04, 0.16, v.y)) * (1.0 - steep);
  let leafy = F.g.w;
  let mean = max(mix(F.e[k], F.m.y, max(steep, 0.4 * airv)), 0.03);
  let nref = mix(mean, mix(0.16, 0.3, steep), 0.6 * leafy);
  let rng = distance(U.eye.xyz, p);
  let far = 0.4 * smoothstep(60.0, 260.0, rng) * (1.0 - steep) * (1.0 - 0.7 * airv);
  let cpx = 2.0 * i.cc.w / max(distance(U.leye.xyz, i.cc.xyz), 1.0) * U.leye.w / U.geo.w;
  let lk = saturate(0.65 * (1.0 - smoothstep(25.0, 130.0, cpx)) * (1.0 - steep) * (1.0 - 0.4 * airv) * leafy);
  let con = mix(0.95, 1.2, steep) * U.look2.w * (1.0 - 0.5 * far) * (1.0 + 0.5 * airv) * 1.1 * 1.15;
  let shp = max(0.85 * (1.0 - 0.3 * far) * (1.0 - 0.5 * steep) - 0.3 * airv, 0.0);
  var sN = pow(max(sunM / nref, 1e-3), con);
  sN = sN / (1.0 + 0.45 * max(sN - 1.0, 0.0));
  let fine = mix(clamp(sun0 / max(sunM, 0.01), 0.02, 3.0), 0.35 + 0.72 * clamp(sun0 / max(sunM, 0.01), 0.0, 3.0), 0.9 * airv);
  let fz = pow(fine, 1.0 + shp);
  let C3 = textureSampleLevel(fc, sLinear, uv2, min(lod2 - 1.0, ${f(MIPS - 2)})); let C2 = C3.x / max(C3.z, 0.01);
  let rl = mix(1.0, clamp(1.0 + (C.x - C2) * i.zc.y * 1.2, 0.55, 1.35), 0.7 * leafy * (1.0 - far));
  let rr = i.rel - v * (0.45 * dot(i.rel, v));
  let rn = normalize(vec3f(rr.x, rr.y * 1.3 + 0.3, rr.z));
  let body = smoothstep(-0.5, 0.65, dot(rn, L) + 0.25 * clamp(i.rel.y, -1.0, 1.0));
  let lump = saturate(lk + airv);
  let fk = saturate(mix(0.8, 1.0, lump) - 0.15 * steep) * leafy;
  let lo = mix(0.3, 0.15, lump); let hi = mix(1.5, 1.9, lump);
  let rim = smoothstep(0.6, 1.3, length(i.rel * vec3f(1.0, 0.8, 1.0))) * (1.0 - 0.7 * smoothstep(0.1, 0.9, i.rel.y));
  let gap = 1.0 - 0.45 * saturate(lk + 0.5 * airv) * rim;
  var sunF = sN * fz * 0.16 * rl * max(mix(1.0, lo * 0.70 + hi * body * (0.4 + 0.6 * body) * 1.300, fk), 0.0) * gap;
  sunF /= 1.0 + 3.0 * max(sunF / fz - 0.2, 0.0) * (1.0 - steep) * (1.0 - airv) * leafy * mix(1.0, 0.3, lk);
  sunF = mix(sun0, sunF * (1.0 - 0.12 * airv), leafy);
  let kT = max(i.zc.w, 0.05); let mu = dot(v, L);
  let ph = gph(mu) + 0.6 * kT * gph(-mu);
  let hot = 1.0 + mix(0.5, 0.3, airv) * smoothstep(0.5, 0.9, mu);
  sunF *= mix(1.0, clamp(ph / (0.37 + 0.05 * kT), 0.6, 1.6) * hot, 0.8 * (1.0 - steep) * leafy);
  let osh = saturate(pow(max(i.cv.w * 1.12, 1e-3), (1.2 + 1.6 * saturate(sky0 * 1.2)) * 1.30));
  let cr = mix(vec3f(1.0, 1.0, 0.0), vk_cvCrown(i.rel, v, body, A2.a, sky0), leafy);

  let tone = a.y;
  var alb = leafAlb(S, mix(0.5, tone, $fYoung));
  alb = mix(alb, S.Rb.rgb * (alb / max(S.R.rgb, vec3f(1e-3))), saturate(C.y) * leaf * $fUnder);
  alb = mix(alb, S.twig.rgb, S.Y.w) * i.tn.rgb;
  var T = S.T.rgb * i.tn.rgb * U.look.z;
  T = mix(T, alb * (luma(T) / max(luma(alb), 1e-3)), 0.5);
  let gr = gph(mu) + 0.1; let gt = (gph(-mu) + 0.1) * kT;
  let refl = mix(alb, T / kT, gt / (gr + gt) * 0.7);
  let E0 = frame.sunColor * i.amb.w;
  let shim = 1.0 + $fShimmer * i.tn.w * (0.12 + 0.3 * S.wind.w) * saturate(0.5 + 0.6 * sin(i.sh.x * 2.5 + i.sh.z * 20.0 + C.x * 25.0)) * leaf;
  var d = E0 * vec3f(0.97, 1.0, 1.1) * refl * sunF * osh * shim * cr.x;
  d += E0 * vk_cvThru(T / kT) * (cr.z * 0.3 * clamp(fz, 0.3, 1.6) * mix(osh, 1.0, 0.3 * saturate(i.cv.w * 2.0)));
  let hv = normalize(L + v); let fr = 0.04 + 0.96 * vk_p5(1.0 - max(dot(hv, v), 0.0));
  d += E0 * fr * 0.24 * sunF * osh;

  let sref = mix(max(F.m.x, 0.05), 0.4, 0.6 * leafy);
  let aN = pow(max(skyM / sref, 1e-3), 0.9 * (1.0 - 0.5 * far) * 1.2) * pow(clamp(sky0 / max(skyM, 0.02), 0.05, 3.0), 1.0 + shp) * rl;
  let ao = 0.4 * aN * mix(1.0, mix(0.5, 0.25, lump) + mix(0.8, 1.2, lump) * smoothstep(-0.8, 0.85, i.rel.y), leafy) * mix(0.7, 1.1, osh) * gap;
  let wsum = alb + T * 0.5;
  var ind = (alb * 0.9 + T * 0.3) * i.cv.rgb * cr.y * vk_cvAmb(vk_cvDeep(ao * 1.4, 0.50) / 1.4, wsum) * mix(1.0, shim, 0.5) + i.cv.rgb * 0.012 * ao * ao;
  let wn = wsum * (0.12 / max(luma((S.R.rgb + S.T.rgb * 0.5) * F.g.rgb), 0.02));
  ind += vk_cvMS(wn, (0.2 + i.sh.y) * (0.3 + 0.7 * saturate(aN * 0.7)) * (0.35 + 0.65 * saturate(sN * 0.6)) * (0.4 + 0.8 * body) * gap * 1.200);

  if (wood > 0.01) {
    let tw = saturate(C.y * 2.0); let dead = max(saturate(C.y * 2.0 - 1.0), models[u32(V.b.w)].g.y);
    var bark = mix(barkAlb(S, tone, 0.0), S.twig.rgb * 0.7, tw);
    bark = mix(bark, mix(vec3f(luma(bark)), alb, 0.5), 0.35 * tw * leafy);
    bark = mix(bark, vec3f(0.2, 0.19, 0.175), dead) * U.tint.w * mix(1.0, 0.8, tw);
    d = mix(d, E0 * bark * sunF * osh, wood); ind = mix(ind, bark * i.cv.rgb * ao, wood);
  }
  var col = max(mix(vec3f(luma(d + ind)), d + ind, 0.93), vec3f(0));
  let c = col * i.airT.rgb + i.air.rgb;
  return makeOutputLit(c, 1.0, p, p + i.mv, 0.0, vkLuma(d * i.airT.rgb) / max(vkLuma(c), 1e-5));
}
`);

export const FCAST =
  FCOMMON +
  /* wgsl */ `
struct CU { m: mat4x4f, k: vec4f, t: vec4f };
@in uniform cu: CU;
@in ro models: array<Model>;
@in ro tufts: array<Tuft>;
@in ro protos: array<TProto>;
@in ro trees: array<Tree>;
@in ro clist: array<u32>;
@in tex ta; @in tex fa;
struct SO {
  @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) t: vec2u, @location(2) @interpolate(flat) lod: f32
};
fn tw(T: Tree, l: vec3f) -> vec3f {
  let w = vec3f((T.b.x * l.x - T.b.y * l.z) * T.b.z, l.y, (T.b.y * l.x + T.b.x * l.z) * T.b.z);
  return T.a.xyz + (w + vec3f(T.d.x, 0, T.d.y) * max(w.y, 0.0)) * T.a.w;
}
fn tl(T: Tree, w: vec3f) -> vec3f { return vec3f(T.b.x * w.x + T.b.y * w.z, w.y, -T.b.y * w.x + T.b.x * w.z); }
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SO {
  var o: SO; o.pos = vec4f(2, 2, 0, 1);
  let T = trees[clist[ii]]; let mi = u32(T.b.w); let M = models[mi]; let c = corner(vi);
  let L = frame.sunDir; let rt = impRight(L); let up = cross(L, rt);
  if (cu.k.z > 0.5) {
    let r = fRing(asin(clamp(L.y, -1.0, 1.0))); let e = min(u32(r.x) + select(0u, 1u, r.y > 0.5), FNE - 2u);
    let a = fAz(e, tl(T, L)); let vid = mi * FNV + fIdx(e, a.x + step(0.5, a.y));
    let W = fView(vid); let F = fModel(mi);
    let ctr = tw(T, F.c.xyz);
    let q = vec2f(W.ext.x + c.x * W.ext.z, W.ext.y + c.y * W.ext.w);
    let off = rt * q.x + up * q.y;
    let p = ctr + vec3f(off.x * T.b.z, off.y, off.z * T.b.z) * T.a.w;
    o.pos = toClip(p); o.uv = vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5); o.t = vec2u(vid, 1u);
    o.lod = clamp(log2(max(frame.texelSize * W.z.z / T.a.w, 1.0)) + 0.5, 1.0, ${f(MIPS - 1)});
    return o;
  }
  let stride = u32(cu.k.y); let q = vi / 6u; let nt = (M.a.y + stride - 1u) / stride;
  if (q < nt) {
    let pi = q * stride;
    let F = tufts[M.a.x + pi]; let P = protos[F.k.w];
    let rad = P.a.x * F.c.w * T.a.w * sqrt(f32(stride)) * cu.k.w;
    let k = pickView(qrot(qinv(F.q), tl(T, L)));
    o.pos = toClip(tw(T, F.c.xyz) + (rt * c.x + up * c.y) * rad);
    o.t = vec2u(F.k.w * NV + k, 0u); o.uv = vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5);
  } else {
    let si = q - nt; if (si >= M.a.w) { return o; }
    let F = tufts[M.a.z + si]; if (F.c.w < 0.025) { return o; }
    let a = tw(T, F.c.xyz); let b = tw(T, F.q.xyz);
    var sd = cross(b - a, L); if (dot(sd, sd) < 1e-8) { sd = rt; } sd = normalize(sd);
    let e = c.x * 0.5 + 0.5;
    o.pos = toClip(mix(a, b, e) + sd * c.y * max(mix(F.c.w, F.q.w, e) * T.a.w, frame.texelSize * 0.7));
    o.t = vec2u(0u, 2u);
  }
  return o;
}
@fragment fn fs(i: SO) {
  if (i.t.y == 2u) { return; }
  let h = vkHash2(vec2i(i.pos.xy) + vec2i(i32(i.t.x) * 7, i32(i.t.x) * 13));
  if (i.t.y == 0u) {
    let a = textureSampleLevel(ta, sLinear, atlasUV(i.t.x, u32(cu.t.x), u32(cu.t.y), TS, i.uv, 1.0), 1.0).a;
    if (a <= h) { discard; }
    return;
  }
  let W = fView(i.t.x);
  let a = textureSampleLevel(fa, sLinear, fUV(W, i.uv, i.lod, cu.t.zw), i.lod).a;
  if (a * cu.k.w * cu.k.w < 0.22 + (h - 0.5) * 0.12) { discard; }
}`;
