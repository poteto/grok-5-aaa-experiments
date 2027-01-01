import { bakeFar, FAR_N, FAR_K } from './bake.js';
import { bakeResponse, bakeLee, RESP_N, LEE_N } from './model.js';

export const rests = true;
export const knobs = {
  fwOn: 1,
  fwNear: 12,
  fwFull: 40,
  fwFar0: 30,
  fwFar1: 120,
  fwGust: 0.17,
  fwGSc: 1.7,
  fwGAir: 1.8,
  fwGPersp: 0.35,
  fwGAn: 6,
  fwGSoft: 1.5,
  fwEdge: 1.1,
  fwGEdgeA: 1.5,
  fwDrift: 0.2,
  fwLane: 0.5,
  fwGMid: 0.7,
  fwAirG: 1.7,
  fwGFar: 1.0,
  fwGTex: 0.4,
  fwBrk: 0.3,
  fwLee: 0.4,
  fwLeeB: 0.05,
  fwGrp: 0.06,
  fwGrpC: 0.5,
  fwGrpS: 7,
  fwCrest: 0.6,
  fwPx: 5.2,
  fwAn: 7,
  fwAnF: 14,
  fwSoft: 1.4,
  fwMin: 2.0,
  fwAirMin: 0.3,
  fwLong: 0.55,
  fwSpeed: 1.0,
  fwMid: 0.4,
  fwLat: 0.5,
  fwSharp: 0.4,
  fwKeep: 0.35,
  fwHold: 0.2,
  fwHoldC: 0.15,
  fwHzC: 0.6,
  fwHzE: 0.03,
  fwResF: 0.4,
  fwAirC: 0.73,
  fwBig: 0.5,
  fwBigPx: 0.7,
  fwGrain: 0.5,
  fwHz: 0.7,
  fwAmp: 0.2,
  fwAmpB: 0.1,
  fwMod: 0.15,
  fwHue: 1.0,
  fwHueC: 0.04,
  fwSat: 0.025,
  fwComp: 0.3,
  fwCC: 0.15,
};

const SURFACE = /* wgsl */ `
@group(2) @binding(0) var fwT: texture_2d_array<f32>;
@group(2) @binding(1) var fwRespT: texture_2d<f32>;
@group(2) @binding(2) var fwLeeT: texture_2d<f32>;
const FWK = ${FAR_K}.0;
var<private> fwG: f32 = 0.0;
var<private> fwWt: f32 = 0.0;
var<private> fwAirW: f32 = 0.0;
var<private> fwLeeW: f32 = 0.0;
fn fwRot(v: vec2f, c: vec2f) -> vec2f { return vec2f(c.x * v.x - c.y * v.y, c.y * v.x + c.x * v.y); }
fn fwN(q: vec2f, gx: vec2f, gy: vec2f, s: f32, o: f32) -> vec4f {
  let an = o * 0.51;
  let rc = vec2f(cos(an), sin(an));
  return textureSampleGrad(fwT, rep, fwRot(q, rc) / s + fract(vec2f(o * 0.37, o * 0.61)), 1, fwRot(gx, rc) / s, fwRot(gy, rc) / s);
}
fn fwResp(z: f32, mu: f32) -> f32 {
  let uv = vec2f(clamp(z / 6.0 + 0.5, 0.0, 1.0), sqrt(saturate(mu / 0.6)));
  return textureSampleLevel(fwRespT, clp, (uv * ${RESP_N - 1}.0 + 0.5) / ${RESP_N}.0, 0.0).x;
}
fn fwPatches(q: vec2f, gx: vec2f, gy: vec2f, size: f32, t: f32) -> f32 {
  let lv = log2(max(size, 8.0) / 8.0) * 0.5;
  let l0 = floor(lv); let fr = lv - l0;
  var acc = 0.0; var ws = 0.0;
  for (var k = 0; k < 3; k++) {
    let o = l0 + f32(k);
    let w = select(select(fr, 1.0, k == 1), 1.0 - fr, k == 0);
    if (w < 0.02) { continue; }
    let s = 32.0 * exp2(o * 2.0);
    let sp = U.wind.z * $fwDrift * clamp(s / 400.0, 0.5, 2.0);
    let n = fwN(q - vec2f(sp * t, 0.0), gx, gy, s, o + 3.0);
    acc += w * (n.x + $fwLane * n.y); ws += w * w;
  }
  return acc * inverseSqrt(ws * (1.0 + $fwLane * $fwLane));
}
fn fwCrests(q: vec2f, gx: vec2f, gy: vec2f, vh: vec2f, lam: f32, o: f32, t: f32) -> f32 {
  let an = 0.6 * sin(o * 2.4 + 0.7);
  let rc = vec2f(cos(an), sin(an));
  let v = fwRot(vh, rc); let qr = fwRot(q, rc); let ax = fwRot(gx, rc); let ay = fwRot(gy, rc);
  let off = fract(vec2f(0.37, 0.61) * o);
  let lw = mix($fwLong, 1.0, smoothstep(2.0, 4.0, o));
  var live = 0.0;
  if (lw < 0.99) {
    let k = U.b0.x * U.sea.z / lam;
    let s = textureSampleGrad(waveT, rep, qr * k + off, ax * k, ay * k);
    let sd0 = max(sqrt(U.b0.y * 0.5), 0.01);
    let keep = clamp(sqrt(max(U.b0.y - max(s.w - dot(s.yz, s.yz), 0.0), 1e-6) / U.b0.y), $fwKeep, 1.0);
    live = (dot(s.yz, v) + $fwLat * dot(s.yz, vec2f(-v.y, v.x))) / (sd0 * keep);
  }
  let tile = lam * FWK * 1.3;
  let om = sqrt(9.81 * WTAU / (lam * 1.3)) * $fwSpeed;
  let cg = 0.5 * om * lam * 1.3 / WTAU;
  let c = textureSampleGrad(fwT, rep, qr / tile - vec2f(fract(cg * t / tile), 0.0) + off, 0, ax / tile, ay / tile);
  let ph = fract(om * 0.5 * t / WTAU + o * 0.31) * WTAU;
  let ph2 = fract(om * 0.56 * t / WTAU + o * 0.77) * WTAU;
  let a = c.x * cos(ph) + c.y * sin(ph);
  let b = c.z * cos(ph2) + c.w * sin(ph2);
  let wa = 0.25 + abs(v.x); let wb = 0.25 + abs(dot(v, vec2f(0.315, 0.949)));
  let lng = (a * wa + b * wb) * inverseSqrt(wa * wa + wb * wb);
  return mix(live, lng, lw) * inverseSqrt(lw * lw + (1.0 - lw) * (1.0 - lw));
}
`;

const VIEW = /* wgsl */ `
fwAirW = smoothstep(12.0, 35.0, U.misc.w);
fwWt = $fwOn * mix(smoothstep($fwNear, $fwFull, dist), 1.0, fwAirW) * (1.0 - topW0(V.y));
if (fwWt > 0.003) {
  let vh = windF(Vh);
  let span = dist * frame.pixelAngle * frame.resolution.y;
  let persp = mix(1.0, pow(max(major / minor / 3.0, 1.0), $fwGPersp), fwAirW);
  let g = fwPatches(windF(i.rest), vec2f(-vh.y, vh.x) * minor, vh * min(major, minor * $fwGAn) * $fwGSoft, span * $fwGSc * mix(1.0, $fwGAir, fwAirW) * persp * 0.25, t);
  fwG = tanh(g * mix($fwEdge, $fwGEdgeA, fwAirW)) * 1.4;
  let luv = (i.rest - U.fld.xy) * U.fld.z;
  let lin = 1.0 - smoothstep(0.45, 0.5, max(abs(luv.x - 0.5), abs(luv.y - 0.5)));
  fwLeeW = textureSampleLevel(fwLeeT, clp, luv, 0.0).x * lin;
  let ka = $fwAmp * fwWt * (1.0 - fwAirW);
  let m = exp(ka * (fwG + $fwAmpB));
  A.a *= vec2f(m, m * m);
  gHold = $fwHold * fwWt * (1.0 - fwAirW) * (1.0 - smoothstep(0.04, 0.1, V.y));
}
`;

const COLOR = /* wgsl */ `
{
  let fwW = fwWt * (1.0 - nearW * 0.85) * (1.0 - 0.7 * rg);
  if (fwW > 0.003) {
    let q = windF(i.rest);
    let vh = windF(Vh);
    let gxw = vec2f(-vh.y, vh.x) * minor;
    let expo = mix(0.5, 1.0, smoothstep(0.1, 0.8, f.z));
    let gz = fwG;
    let farW = smoothstep($fwFar0, $fwFar1, dist);
    let distant = smoothstep(300.0, 900.0, dist) * fwAirW;
    let hzF = mix(1.0, $fwHz, (1.0 - smoothstep(0.01, 0.04, V.y)) * fwAirW);
    let kg = $fwGust * fwW * mix(mix($fwGMid, 1.0, farW), $fwAirG * mix(1.0, $fwGFar, distant), fwAirW) * hzF;

    let maj = min(major, minor * $fwAn);
    let gy2 = vh * min(major, minor * $fwAnF) * $fwSoft;
    let pxr = 1080.0 / frame.resolution.y;
    let lv = max(log2(max(maj / pxr * $fwPx * mix(1.0, $fwBigPx, distant) / $fwMin, 1e-3)), $fwAirMin * fwAirW);
    let l0 = floor(lv); let fr = lv - l0;
    let lam0 = $fwMin * exp2(l0);
    let resolved = smoothstep(0.2, 0.8, nsWt) * mix(1.0, $fwResF, farW);
    let hzC = mix(1.0, $fwHzC, (1.0 - smoothstep(0.008, $fwHzE, V.y)) * (1.0 - fwAirW));
    let leeC = 1.0 - 0.6 * fwLeeW * saturate($fwLee * 4.0);
    let kc = $fwCrest * fwW * expo * leeC * mix(1.0, $fwMid, resolved) * mix(1.0, $fwAirC, fwAirW) * mix(1.0, $fwBig, distant) * hzF * hzC;
    var zc = 0.0; var zsum = 0.0;
    for (var k = 0; k < 2; k++) {
      let o = l0 + f32(k);
      let w = select(fr, 1.0 - fr, k == 0);
      if (w > 0.03) { zc += w * fwCrests(q, gxw, gy2, vh, $fwMin * exp2(o), o, t); zsum += w * w; }
    }
    zc *= inverseSqrt(max(zsum, 0.05));

    let gs = lam0 * $fwGrpS * 4.0;
    let c0 = min(0.5 * sqrt(9.81 * lam0 / WTAU), 2.5) * $fwSpeed;
    let c1 = min(0.5 * sqrt(9.81 * lam0 * 2.0 / WTAU), 2.5) * $fwSpeed;
    let e0 = fwN(q - vec2f(c0 * t, 0.0), gxw, gy2, gs, l0 + 11.0);
    let e1 = fwN(q - vec2f(c1 * t, 0.0), gxw, gy2, gs * 2.0, l0 + 12.0);
    let en = mix(e0, e1, fr) * inverseSqrt(fr * fr + (1.0 - fr) * (1.0 - fr));
    let ez = clamp(en.z, -2.5, 2.5);
    let gw = $fwGrain * distant;
    zc = clamp(mix(zc, (en.w + 0.6 * en.y) * 1.1, gw) * inverseSqrt(gw * gw + (1.0 - gw) * (1.0 - gw)), -3.0, 3.0);

    let amp = exp($fwGrpC * ez + $fwGTex * gz - ($fwGrpC * $fwGrpC + $fwGTex * $fwGTex));
    let zs = fwResp(mix(zc, tanh(zc * 1.8) * 1.3, $fwSharp), mu);

    let ke = $fwGrp * fwW * expo;
    let lr = kg * (gz - $fwBrk * zc) + ke * ez - $fwLee * fwW * (fwLeeW - $fwLeeB);
    let s0r = clamp(sigG, 0.06, 0.25);
    let R0 = lutA(mu, s0r); let R1 = lutA(mu, s0r * exp(lr));
    let lp = mix(log(max(R1.x, 1e-5) / max(R0.x, 1e-5)), -1.1 * lr, 0.5 * smoothstep(0.15, 0.4, mu));
    let de = clamp(R1.y * R1.z - R0.y * R0.z, -0.1, 0.1);

    let lb = clamp(log(max(ratio, 0.1)) + 0.15, -1.2, 1.0);
    let km = $fwMod * fwW * clamp(gz * 0.7 + ez * 0.5, -1.5, 1.0);
    var l = lp + kc * zs * amp + km * lb;
    l -= $fwComp * 1.2 * (kg * kg + ke * ke) + $fwCC * kc * kc;
    l -= $fwHoldC * gHold;
    var tint = exp(vec3f(-0.8, -0.05, 0.6) * ($fwHue * de + (-$fwHueC * clamp(zs, -2.0, 2.0) + $fwSat) * fwW));
    tint /= lum(tint);
    col *= exp(l) * tint;
  }
}
`;

export const hooks = { surface: SURFACE, view: VIEW, color: COLOR };

export async function init(ctx, env) {
  const { device } = ctx;
  const n = FAR_N,
    mips = Math.log2(n) + 1,
    data = bakeFar(env.seed);
  const tex = device.createTexture({ size: [n, n, 2], format: 'rgba16float', mipLevelCount: mips, usage: 6 });
  let cur = data,
    w = n;
  for (let m = 0; m < mips; m++) {
    device.queue.writeTexture({ texture: tex, mipLevel: m }, env.half(cur), { bytesPerRow: w * 8, rowsPerImage: w }, [
      w,
      w,
      2,
    ]);
    if (w === 1) break;
    const h = w >> 1,
      nx = new Float32Array(h * h * 8);
    for (let L = 0; L < 2; L++)
      for (let j = 0; j < h; j++)
        for (let i = 0; i < h; i++)
          for (let c = 0; c < 4; c++) {
            const a = ((L * w + 2 * j) * w + 2 * i) * 4 + c,
              b = a + w * 4;
            nx[((L * h + j) * h + i) * 4 + c] = 0.25 * (cur[a] + cur[a + 4] + cur[b] + cur[b + 4]);
          }
    cur = nx;
    w = h;
  }
  const table = (d, w) => {
    const t = device.createTexture({ size: [w, w], format: 'rgba16float', usage: 6 });
    device.queue.writeTexture({ texture: t }, env.half(d), { bytesPerRow: w * 8 }, [w, w]);
    return t;
  };
  const resp = table(bakeResponse(), RESP_N),
    lee = table(bakeLee(env.fld, ctx.wind.dir), LEE_N);
  const layout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 2, texture: { viewDimension: '2d-array' } },
      { binding: 1, visibility: 2, texture: {} },
      { binding: 2, visibility: 2, texture: {} },
    ],
  });
  const bindGroup = device.createBindGroup({
    layout,
    entries: [
      { binding: 0, resource: tex.createView({ dimension: '2d-array' }) },
      { binding: 1, resource: resp.createView() },
      { binding: 2, resource: lee.createView() },
    ],
  });
  return {
    layout,
    bindGroup,
    apply(K, base, P) {
      K.fwGust = base.fwGust * (P.gusts ?? 1);
      K.fwCrest = base.fwCrest * (P.contrast ?? 1);
    },
    dispose() {
      tex.destroy();
      resp.destroy();
      lee.destroy();
    },
  };
}
