//
import { RANGE_LAYOUT, rangeBindEntries, rangeWGSL, upload } from './gpu.js';
import { alpsStart, alpsBuild } from '../alps/index.js';
import { SUMMIT_NAME, unpackSummit } from './summitdata.js';

const f = (v) => (+v).toFixed(4);
const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function startSummit(ctx) {
  return alpsStart(ctx, startPeak);
}
export function buildSummit(ctx, land, s) {
  return s?.alps ? alpsBuild(ctx, land, s, buildPeak) : buildPeak(ctx, land, s);
}
function startPeak(ctx) {
  if (ctx.baking || !(ctx.param?.('summit', 1) ?? 1)) return null;
  return Promise.resolve(ctx.loadAsset?.(SUMMIT_NAME, true))
    .then(unpackSummit)
    .catch((e) => {
      console.warn('summit: ' + e);
      return null;
    });
}

function box(a, n, r) {
  const t = new Float32Array(n * n),
    o = new Float32Array(n * n),
    w = 1 / (2 * r + 1),
    c = (i) => (i < 0 ? 0 : i >= n ? n - 1 : i);
  for (let j = 0; j < n; j++) {
    const R = j * n;
    let s = 0;
    for (let d = -r; d <= r; d++) s += a[R + c(d)];
    for (let i = 0; i < n; i++) {
      t[R + i] = s * w;
      s += a[R + c(i + r + 1)] - a[R + c(i - r)];
    }
  }
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let d = -r; d <= r; d++) s += t[c(d) * n + i];
    for (let j = 0; j < n; j++) {
      o[j * n + i] = s * w;
      s += t[c(j + r + 1) * n + i] - t[c(j - r) * n + i];
    }
  }
  return o;
}

const LOOK = {
  gain: 1.0,
  rock: 1.15,
  snow: 0.1,
  crag: 0.8,
  fine: 1.1,
  strata: 1.0,
  model: 1.2,
  shade: 1.4,
  lift: 1.25,
  floor: 0.0,
  ao: 1.0,
  brk: 0.8,
  step: 2,
  wrap: 0.12,
  ledge: 0.9,
  calm: 0.38,
  bias: 6.0,
  sharp: 0.5,
  micro: 0.5,
  fill: 0.7,
  air: 0.06,
  veg: 0.0,
};

const DRAW = (S, P, clay) =>
  rangeWGSL(1300, 1900, true) +
  /* wgsl */ `
@group(1) @binding(4) var smMaps: texture_2d_array<f32>;
@group(1) @binding(5) var smSamp: sampler;
const SM_O = vec2f(${f(S.x0)}, ${f(S.z0)}); const SM_C = ${f(S.cell)}; const SM_N = ${f(S.n)};
const SM_K = vec2f(${f(S.ox)}, ${f(S.oz)});
struct SVO { @builtin(position) pos: vec4f, @location(0) w: vec3f };
@vertex fn vs(@location(0) p: vec3f) -> SVO { return SVO(frame.viewProj * vec4f(p, 1.0), p); }

fn smHash(x: f32) -> f32 { var h = fract(x * 0.1031); h *= h + 33.33; h *= h + h; return fract(h); }
fn smHash2(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn smNoise(p: vec2f) -> f32 { let i = floor(p); let a = fract(p); let u = a * a * (3.0 - 2.0 * a);
  return mix(mix(smHash2(i), smHash2(i + vec2f(1, 0)), u.x), mix(smHash2(i + vec2f(0, 1)), smHash2(i + vec2f(1, 1)), u.x), u.y); }
fn smN(t: vec2f) -> vec3f { let a = t * 2.0 - 1.00392; return normalize(vec3f(a.x, sqrt(max(1.0 - dot(a, a), 0.02)), a.y)); }

// same response as the far land, so the peak sits in the same light
fn smLight(p: vec3f, alb: vec3f, N: vec3f, N0: vec3f, sun: f32, ao: f32, model: f32, lift: f32, skyX: f32, wr: f32) -> vec3f {
  let Ls = frame.sunDir.xyz; let nl = dot(N, Ls) + wr; let n0 = dot(N0, Ls) + wr;
  let amb = groundAmbient(p, N, N0) * ao;
  let dh = lift * mix(1.15 * pow(max((nl + 0.2) / 1.2, 0.0), 0.65), 1.1 * max(nl + 0.05, 0.0), smoothstep(0.4, 0.8, n0)) * smoothstep(-0.25, 0.1, n0) * max(1.0 + 0.35 * model, 0.3);
  let sky = clamp(0.85 + 0.9 * (N.y - N0.y) + 0.6 * dot(N - N0, Ls) + 0.45 * model + skyX, 0.25, 2.0);
  return alb * (frame.sunE.rgb * select(vec3f(1.0), vec3f(0.97, 1.0, 1.04), wr > 0.0) * dh * sun + amb * 0.7 * sky);
}

@fragment fn fs(i: SVO) -> GOut {
  let p = i.w; let dx = dpdx(p); let dy = dpdy(p); let fw = max(length(dx), length(dy));
  let sc = 1.0 / (SM_C * SM_N); let uv = ((p.xz - SM_O) / SM_C + 0.5) / SM_N;
  let ga = dx.xz * sc; let gb = dy.xz * sc;
  let A = textureSampleGrad(smMaps, smSamp, uv, 0, ga, gb);
  let B = textureSampleGrad(smMaps, smSamp, uv, 1, ga, gb);
  let Cm = textureSampleGrad(smMaps, smSamp, uv, 2, ga, gb);
  let w = smoothstep(0.1, 0.6, Cm.z);
  let Nf = smN(A.xy);
  let Nb = smN(textureSampleLevel(smMaps, smSamp, uv, 0, 2.0).xy);
  let Nc = smN(textureSampleLevel(smMaps, smSamp, uv, 0, 4.0).xy);
  let pen = clamp(fw * 0.6, 1.5, 6.0);
  let vis = smoothstep(-pen, pen, (A.z - 0.5) * 48.0 + ${f(P.bias)});
  let Ls = frame.sunDir.xyz;
  ${
    clay
      ? `let ce = dot(frame.sunE.rgb, vec3f(0.33));
  return makeOut(vec3f(0.14 * ce) * (1.4 * max(dot(Nf, Ls) + 0.05, 0.0) * vis + 0.35 * A.w * (0.6 + 0.4 * Nf.y)), p, p);`
      : `
  let q = rgPos(p); let qx = rgPos(dx); let qy = rgPos(dy);
  var col = vec3f(0.0);
  if (w > 0.0) {
    let pot = (B.x - 0.5) * 6.0 + ${f(P.snow)}; let scr = B.y; let tone = B.z; let fl = B.w; let zone = Cm.w;
    let c1 = (0.5 - Cm.x) / 0.3; let c2 = (0.5 - Cm.y) / 0.3;
    let rock = 1.0 - scr;
    // local frame of the bake: u across the view, v toward the site
    let u = SM_K.y - p.z; let v = p.x - SM_K.x;
    let s = p.y - 0.26 * u + 0.12 * v;
    let along = u * 0.8 + v * 0.6;
    let filt = 1.0 - smoothstep(5.0, 14.0, fw);
    let n1 = smNoise(vec2f(u, v) / 90.0); let n2 = smNoise(vec2f(u, v) / 400.0);
    // fine beds on the shared dip, of uneven thickness and broken along strike
    let n3 = smNoise(vec2f(along, s) / 18.0);
    let sw = s + 5.0 * n1 + 16.0 * n2 + 3.0 * n3;
    let sb = sw / 30.0 + 3.0 * smNoise(vec2f(sw / 160.0, 3.7)) + 1.2 * smNoise(vec2f(sw / 60.0, 9.1));
    let bi = floor(sb); let bt = fract(sb); let br = smHash(bi + 17.0); let br2 = smHash(bi + 71.0);
    let run = smoothstep(0.4, 0.55, smNoise(vec2f(along / (90.0 + 200.0 * br2) + bi * 3.1, bi * 1.7)));
    let grp = smoothstep(0.3, 0.6, smNoise(vec2f(sw / 220.0, along / 700.0)));
    let bex = smoothstep(0.35, 0.6, br) * run * mix(0.45, 1.0, grp) * ${f(P.strata)} * rock * mix(0.6, 1.0, filt);
    let lw = (0.08 + 0.25 * br2) * (0.5 + run) * (0.6 + 0.8 * n3);
    let ledge = bex * smoothstep(1.0 - lw - 0.06, 1.0 - lw, bt) * (1.0 - smoothstep(0.94, 1.0, bt));
    let riser = bex * (1.0 - smoothstep(1.0 - lw - 0.1, 1.0 - lw, bt));
    // joints crossing the beds, offset from bed to bed
    let jx = along / (35.0 + 50.0 * br2) + br * 9.0 + 0.25 * bt + 0.3 * n3; let ji = floor(jx); let jr = smHash2(vec2f(ji, bi));
    let jt = (jr - 0.5) * bex;
    // crag detail from the shared relief, strongest in broken zones
    let lit = smoothstep(-0.2, 0.2, dot(Nc, Ls)); let zk = mix(${f(P.calm)}, 1.0, zone) * mix(0.9, 1.1, lit);
    let F = rgCragFrame(rgDir(Nc), rgDir(Nb), 0.1 * (n1 - 0.5));
    var F2 = F; F2.V *= 1.3; F2.T *= 1.1;
    let D1 = rgCrag(F2, q, qx * 0.6, qy * 0.6, 1.0 / 800.0, vec2f(0.1, 0.3), ${f(P.crag)} * zk);
    let D2 = rgCrag(F2, q, qx * 0.6, qy * 0.6, 1.0 / 300.0, vec2f(0.61, 0.17), ${f(P.fine)} * mix(0.7, 1.05, zone));
    let D3 = rgCrag(F, q, qx * 0.6, qy * 0.6, 1.0 / 130.0, vec2f(0.37, 0.71), ${f(P.micro)} * mix(0.6, 1.0, lit) * mix(0.5, 1.1, zone));
    let G = rgDir(D1.g + D2.g + D3.g); let rel = D1.h * 0.6 + D2.h * 0.5 + D3.h * 0.3; let tv = D1.aux * 0.3 + D2.aux * 0.3 + D3.aux * 0.2;
    let csh = 1.0 - (1.0 - D1.sh) * (1.0 - D2.sh);
    let hz = normalize(vec3f(Nf.x, 0.0, Nf.z) + vec3f(1e-4, 0.0, 0.0)); let tg = vec3f(-hz.z, 0.0, hz.x);
    let Ns = normalize(Nf + (Nf - Nb) * ${f(P.sharp)});
    let Nr = normalize(Ns - (G - Ns * dot(G, Ns)) * (rock + 0.4 * scr) + vec3f(0.0, 0.8 * ledge, 0.0) + hz * 0.3 * riser + tg * 0.6 * jt);
    let steepK = 1.0 - smoothstep(0.55, 0.85, Nf.y);
    let sp = clamp(pot, -2.5, 1.5) - (max(D1.h, -0.8) * 0.8 + D2.h * 0.45 + D3.h * 0.2 + 0.2 * tv) * mix(0.4, 0.65, steepK) * ${f(P.brk)} + 0.25 * c1 + ${f(P.ledge)} * 1.3 * ledge * smoothstep(-1.5, -0.7, pot) * (0.5 + 0.8 * n3 + 0.3 * D2.h) - 0.6 * riser;
    let swd = 0.025 + 0.08 * (1.0 - filt);
    let snow = smoothstep(-swd, swd, sp) * smoothstep(-2.2, -1.6, pot);
    // rock tone: beds, broad weathering and darker low ground
    let hiA = smoothstep(800.0, 1350.0, p.y + 150.0 * (n2 - 0.5));
    let fm = smHash(floor(sw / 170.0) + 5.0);
    let tn = saturate((tone - 0.5) * 1.5 + 0.5 + 0.5 * (n2 - 0.5) + 0.3 * (fm - 0.5));
    var cRock = mix(vec3f(0.09, 0.088, 0.086), vec3f(0.17, 0.165, 0.159), tn) * ${f(P.rock)};
    cRock *= mix(vec3f(0.97, 1.0, 1.04), vec3f(1.04, 1.0, 0.96), fm);
    cRock *= max(1.15 + 0.4 * tv + 0.35 * rel + 0.25 * (br - 0.5) * ${f(P.strata)} + 0.2 * jt + 0.15 * saturate(-c2) - 0.3 * saturate(c1) - 0.25 * fl, 0.4) * mix(0.8, 1.0, hiA);
    let cScree = vec3f(0.16, 0.156, 0.152) * ${f(P.rock)} * max(0.95 + 0.25 * D2.h + 0.2 * D3.h + 0.2 * (tone - 0.5) - 0.25 * fl, 0.5) * mix(0.85, 1.0, hiA);
    // turf and scrub on gentler low ground and ledges
    let vg = (1.0 - smoothstep(900.0, 1300.0, p.y + 120.0 * (n2 - 0.5))) * 1.6 - 0.45 + 1.8 * (Nb.y - 0.58) + 0.5 * (n1 - 0.5) + 0.5 * (n2 - 0.5) + 0.3 * c2 - 0.3 * rel - 0.5 * scr + 0.3 * ledge;
    let veg = smoothstep(-0.05, 0.1, vg) * ${f(P.veg)} * (1.0 - smoothstep(1200.0, 1350.0, p.y));
    let cVeg = mix(vec3f(0.10, 0.092, 0.062), vec3f(0.055, 0.065, 0.04), n1) * max(1.0 + 0.3 * D2.h + 0.2 * D3.h, 0.5);
    let alb = mix(mix(mix(cRock, cScree, scr), cVeg, veg), vec3f(0.82, 0.83, 0.86), snow);
    let N = normalize(mix(Nr, normalize(mix(Ns, Nr, 0.3)), snow));
    let model = clamp((-0.6 * c1 - 0.6 * c2 - 0.4 * rel * rock) * ${f(P.model)}, -1.3, 1.1);
    let sun = mix(${f(P.floor)}, 1.0, vis) * sunAtt(p) * (1.0 - 0.45 * csh * rock * mix(0.5, 1.0, zone) * (1.0 - snow));
    let ao = mix(1.0, clamp(0.6 + 0.9 * A.w, 0.55, 1.2), ${f(P.ao)}) * mix(0.95, 1.1, snow);
    // in shade, model the relief against the broad form so buttresses stay readable
    let dark = 1.0 - vis * smoothstep(-0.25, 0.1, dot(Nb, Ls));
    let fd = normalize(vec3f(0.55, 0.6, 0.58));
    let skyX = ${f(P.shade)} * (0.6 * (Nb.y - 0.55) + 0.6 * dot(Nb, Ls)) + dark * ${f(P.fill)} * (2.5 * dot(Nb - Nc, fd) + 1.0 * dot(N - Nb, fd) - 0.3 * c1 - 0.5 * c2 + 0.5 * ledge - 0.15 * riser);
    col = smLight(p, alb, N, Nb, sun, ao, model, ${f(P.lift)}, skyX, ${f(P.wrap)}) * ${f(P.gain)};
    // faint bounce on the flanks of shaded buttresses
    col += alb * frame.sunE.rgb * vec3f(0.75, 0.9, 1.15) * dark * ${f(P.fill)} * 0.10 * max(dot(mix(Nb, N, 0.4), fd) - 0.4, 0.0) * ao;
    // a little extra air
    let dv = p - frame.camPos.xyz; let dist = length(dv); let vd = dv / dist;
    let airL = mdAir(frame.camPos.xyz, vd, dist, frame.sunE.rgb, dot(vd, Ls), 1.0, 0.0).S;
    let airK = ${f(P.air)} * (0.8 + 0.5 * exp(-max(p.y - 800.0, 0.0) / 600.0)) * smoothstep(1500.0, 5000.0, dist);
    col = mix(col, airL * vec3f(0.95, 1.0, 1.08), airK);
  }
  if (w < 1.0) {
    let M = rgFetch(q.xz, qx.xz, qy.xz, 0, -8192.0, 1.0 / 16.0, 0.5);
    let fuv = ((q.xz + 8192.0) / 16.0 + 0.5) / 1024.0;
    let X = textureSampleLevel(rgMaps, rgClamp, fuv, 8, 1.0);
    let bn = -(M.g0.xy * 2.0 - 1.0);
    let M0 = rgDir(normalize(vec3f(bn.x, sqrt(max(1.0 - dot(bn, bn), 0.02)), bn.y)));
    let r = rangeBaked(q, rgDir(M0), fw, qx, qy, M, X);
    let own = smoothstep(-8.0, 8.0, (M.g0.z - 0.5) * 120.0 + 4.8);
    let hk = r.rock > 0.0;
    let c0 = smLight(p, r.albedo, rgDir(r.normal), M0, own * select(r.sunVis, 1.0, hk) * sunAtt(p), select(r.ao * mix(1.0, r.farAO, 0.6), M.g0.w, hk), r.model, 1.0, 0.0, 0.0);
    col = mix(c0, col, w);
  }
  return makeOut(col, p, p);`
  }
}`;

//
async function buildPeak(ctx, land, pending) {
  if (!pending || !land.range?.baked) return land;
  const S = await pending;
  if (!S) return land;
  const t0 = performance.now(),
    d = ctx.device,
    { n, h, cell, x0, z0 } = S,
    N = n * n;
  const P = { ...LOOK };
  for (const k in P) P[k] = +(ctx.param?.('sm_' + k, P[k]) ?? P[k]);
  const [snow, scr, tone, fl, vis, sky, wt, zone] = S.planes;
  const g = land.grids[2],
    G = g.n,
    gc = (2 * g.half) / G,
    gx = (i) => -g.half + (i + 0.5) * gc;
  const size = (n - 1) * cell;
  const hAt = (x, z) => {
    const a = Math.min(n - 1.001, Math.max(0, (x - x0) / cell)),
      b = Math.min(n - 1.001, Math.max(0, (z - z0) / cell)),
      i = a | 0,
      j = b | 0,
      k = j * n + i,
      u = a - i,
      v = b - j;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + n] * (1 - u) + h[k + n + 1] * u) * v;
  };
  //
  const gAt = (x, z) => {
    const a = (x + g.half) / gc - 0.5,
      b = (z + g.half) / gc - 0.5,
      i = a | 0,
      j = b | 0,
      k = j * G + i,
      u = a - i,
      v = b - j,
      H = g.heights;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + G] * (1 - u) + H[k + G + 1] * u) * v;
  };
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (wt[k] < 128) {
        const e = Math.min(i, j, n - 1 - i, n - 1 - j) * cell;
        h[k] += (gAt(x0 + i * cell, z0 + j * cell) - h[k]) * (1 - ss(0, 0.5, wt[k] / 255)) - 6 * (1 - ss(0, 40, e));
      }
    }
  const b1 = box(h, n, 3),
    b2 = box(box(h, n, 14), n, 14);
  const A = new Uint8Array(N * 4),
    B = new Uint8Array(N * 4),
    Cm = new Uint8Array(N * 4);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        o = k * 4,
        a = i ? k - 1 : k,
        b = i < n - 1 ? k + 1 : k,
        c = j ? k - n : k,
        e = j < n - 1 ? k + n : k;
      const sx = (h[a] - h[b]) / ((b - a) * cell),
        sz = (h[c] - h[e]) / (((e - c) / n) * cell),
        l = 1 / Math.sqrt(sx * sx + 1 + sz * sz);
      A[o] = u8(0.5 + 0.5 * sx * l);
      A[o + 1] = u8(0.5 + 0.5 * sz * l);
      A[o + 2] = vis[k];
      A[o + 3] = sky[k];
      B[o] = snow[k];
      B[o + 1] = scr[k];
      B[o + 2] = tone[k];
      B[o + 3] = fl[k];
      Cm[o] = u8(0.5 - 0.3 * Math.max(-1.5, Math.min(1.5, (b1[k] - h[k]) / 4)));
      Cm[o + 1] = u8(0.5 - 0.3 * Math.max(-1.5, Math.min(1.5, (b2[k] - h[k]) / 40)));
      Cm[o + 2] = wt[k];
      Cm[o + 3] = zone[k];
    }
  //
  const T = 64,
    V = [],
    I = [],
    tiles = [];
  const stepAt = (i0, j0) => {
    if (i0 < 0 || j0 < 0 || i0 >= n - 1 || j0 >= n - 1) return 0;
    const wi = Math.min(T, n - 1 - i0),
      wj = Math.min(T, n - 1 - j0);
    for (let j = 0; j <= wj; j += 4) for (let i = 0; i <= wi; i += 4) if (wt[(j0 + j) * n + i0 + i]) return P.step;
    return 5;
  };
  for (let j0 = 0; j0 < n - 1; j0 += T)
    for (let i0 = 0; i0 < n - 1; i0 += T) {
      const wi = Math.min(T, n - 1 - i0),
        wj = Math.min(T, n - 1 - j0);
      let mw = 0,
        lo = 1e9,
        hi = -1e9;
      for (let j = 0; j <= wj; j += 4)
        for (let i = 0; i <= wi; i += 4) {
          const k = (j0 + j) * n + i0 + i;
          mw = Math.max(mw, wt[k]);
          lo = Math.min(lo, h[k]);
          hi = Math.max(hi, h[k]);
        }
      const st = mw === 0 ? 5 : P.step,
        mi = Math.ceil(wi / st) + 1,
        mj = Math.ceil(wj / st) + 1,
        base = V.length / 3,
        s = I.length;
      for (let j = 0; j < mj; j++)
        for (let i = 0; i < mi; i++) {
          const x = i0 + Math.min(wi, i * st),
            y = j0 + Math.min(wj, j * st);
          V.push(x0 + x * cell, h[y * n + x], z0 + y * cell);
        }
      for (let j = 0; j < mj - 1; j++)
        for (let i = 0; i < mi - 1; i++) {
          const k = base + j * mi + i;
          I.push(k, k + mi + 1, k + 1, k, k + mi, k + mi + 1);
        }
      const ring = [];
      for (let i = 0; i < mi - 1; i++) ring.push(i);
      for (let j = 0; j < mj - 1; j++) ring.push(j * mi + mi - 1);
      for (let i = mi - 1; i > 0; i--) ring.push((mj - 1) * mi + i);
      for (let j = mj - 1; j > 0; j--) ring.push(j * mi);
      const rb = V.length / 3;
      for (const r of ring) {
        const k = (base + r) * 3;
        V.push(V[k], V[k + 1] - 40, V[k + 2]);
      }
      const seam = [
        stepAt(i0, j0 - T) !== st,
        stepAt(i0 + T, j0) !== st,
        stepAt(i0, j0 + T) !== st,
        stepAt(i0 - T, j0) !== st,
      ];
      for (let r = 0; r < ring.length; r++) {
        if (!seam[r < mi - 1 ? 0 : r < mi + mj - 2 ? 1 : r < 2 * mi + mj - 3 ? 2 : 3]) continue;
        const r2 = (r + 1) % ring.length,
          a = base + ring[r],
          b = base + ring[r2];
        I.push(a, b, rb + r2, a, rb + r2, rb + r);
      }
      tiles.push({
        x0: x0 + i0 * cell,
        x1: x0 + (i0 + wi) * cell,
        z0: z0 + j0 * cell,
        z1: z0 + (j0 + wj) * cell,
        lo: lo - 80,
        hi: hi + 80,
        s,
        c: I.length - s,
      });
    }
  const vb = ctx.buffer(new Float32Array(V), 32),
    ib = ctx.buffer(new Uint32Array(I), 16);
  const layout = d.createBindGroupLayout({
    entries: [
      ...RANGE_LAYOUT,
      { binding: 4, visibility: 2, texture: { sampleType: 'float', viewDimension: '2d-array' } },
      { binding: 5, visibility: 2, sampler: { type: 'filtering' } },
    ],
  });
  const entries = [
    ...rangeBindEntries(d, land.range),
    { binding: 4, resource: upload(d, 'smMaps', n, [A, B, Cm], 6) },
    {
      binding: 5,
      resource: d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 8 }),
    },
  ];
  let lastEye = [NaN, 0, 0];
  const smD = ctx.addDrawable({
    label: 'summit',
    code: DRAW(S, P, !!ctx.param?.('smclay', 0)),
    bindGroupLayout: layout,
    bindGroup: d.createBindGroup({ layout, entries }),
    cullMode: 'back',
    order: 1.9,
    vertexBuffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }],
    draw(p, view) {
      p.setVertexBuffer(0, vb);
      p.setIndexBuffer(ib, 'uint32');
      const pl = view.planes;
      const [ex, ey, ez] = view.camPos;
      if (!(Math.abs(ex - lastEye[0]) + Math.abs(ez - lastEye[2]) < 8)) {
        lastEye = [ex, ey, ez];
        for (const c of tiles) c.dist = Math.hypot((c.x0 + c.x1) / 2 - ex, (c.z0 + c.z1) / 2 - ez);
        tiles.sort((a, b) => a.dist - b.dist);
      }
      for (const c of tiles) {
        let on = true;
        if (pl)
          for (const q of pl)
            if (
              q[0] * (q[0] > 0 ? c.x1 : c.x0) +
                q[1] * (q[1] > 0 ? c.hi : c.lo) +
                q[2] * (q[2] > 0 ? c.z1 : c.z0) +
                q[3] <
              0
            ) {
              on = false;
              break;
            }
        if (on) p.drawIndexed(c.c, 1, c.s);
      }
    },
  });
  const interleave = { x0, z0, x1: x0 + size, z1: z0 + size, d: smD };
  ctx.terrain.summitStats = { ms: Math.round(performance.now() - t0), tris: I.length / 3 };
  const H = g.heights.slice();
  for (let j = 0; j < G; j++) {
    const z = gx(j);
    if (z < z0 + 30 || z > z0 + size - 30) continue;
    for (let i = 0; i < G; i++) {
      const x = gx(i);
      if (x < x0 + 30 || x > x0 + size - 30) continue;
      let m = 1e9;
      for (let b = -5; b <= 5; b++) for (let a = -5; a <= 5; a++) m = Math.min(m, hAt(x + a * 4, z + b * 4));
      H[j * G + i] = Math.min(H[j * G + i], m - 20);
    }
  }
  const grids = land.grids.slice();
  grids[2] = { ...g, heights: H, baseH: null };
  return { ...land, grids, interleave };
}
