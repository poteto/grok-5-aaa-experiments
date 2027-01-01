import { BREAK, WAVE_V4 } from './field.js';
import { FOCUS_CAP_WGSL } from '../focus/group.js';
import { HEAD } from './surface.js';
import { PARCEL_LIGHT } from './light.js';
import { SHORE_LOOKUP } from './shore.js';
import { FIELD_TRANSPORT } from './transport.js';

export const EGRID = 128,
  ERINGS = 5,
  ECHILD = 16,
  ECAP = 260000;

export const emitCode = (fog) =>
  /* wgsl */ `
@group(2) @binding(0) var<uniform> view: View;
@group(2) @binding(1) var rep: sampler;
@group(2) @binding(2) var clp: sampler;
@group(2) @binding(3) var A_: texture_2d_array<f32>;
@group(2) @binding(4) var B_: texture_2d_array<f32>;
@group(2) @binding(5) var dispT: texture_2d_array<f32>;
@group(2) @binding(6) var shoreT: texture_2d<f32>;
@group(2) @binding(7) var foamT: texture_2d<f32>;
struct Parcel { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
@group(2) @binding(8) var<storage, read_write> outP: array<Parcel>;
@group(2) @binding(9) var<storage, read_write> args: array<atomic<u32>, 4>;
@group(2) @binding(11) var<uniform> WV: array<vec4f, ${WAVE_V4}>;
` +
  fog +
  HEAD +
  SHORE_LOOKUP +
  BREAK +
  FOCUS_CAP_WGSL +
  PARCEL_LIGHT +
  FIELD_TRANSPORT +
  /* wgsl */ `
fn spacingOf(r: u32) -> f32 { return 1.1 * pow(2.0, f32(r)); }

fn breakSpawn(p: vec2f, t: f32) -> vec2f {
  let sh = shoreAt(p);
  if (sh.x < 3.0) { return vec2f(0.0); }
  let gate = siteGate(p, view.cam.w) * view.t1.w + view.t1.z + shoreBoost(sh, surfPocket(p, view.cam.w)) - 0.25 * mixAt(p, sh.x).z;
  var z = 0.0; var h = 0.0;
  let pb = p + bend(p);
  let mx = mixAt(p, sh.x);
  for (var i = 0; i < NW; i++) {
    let hw = WV[i + 3 * NW].x; if (hw <= 0.0) { continue; }
    let a = WV[i]; let b = WV[i + NW]; let c = WV[i + 2 * NW];
    let env = (0.72 + 0.36 * cos(c.z * dot(c.xy, p) - c.w * t + b.w)) * select(mx.y, mx.x, i < 16);
    let A = b.x * env * cos(a.z * dot(a.xy, pb) - a.w * t + b.z);
    z += A * hw; h += A;
  }
  return vec2f(smoothstep(BRK0 + 0.2, BRK0 + 0.8, z * mixN(mx, V1) + gate), h * HSD * heightK(mx) * mixN(mx, V0));
}
fn to_c(e: vec2f) -> vec2f { return e - view.cam.xz; }
fn ground(q: vec2f) -> vec3f { let d = cA(q).xyz; return vec3f(q.x + d.x, d.y, q.y + d.z); }

@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let G = ${EGRID}u; let per = G * G;
  let r = g.x / per; if (r >= ${ERINGS}u) { return; }
  let idx = g.x % per;
  let s = spacingOf(r);
  let ctr = floor(view.cam.xz / (2.0 * s)) * (2.0 * s);
  let cell = round(ctr / s) + vec2f(f32(idx % G), f32(idx / G)) - f32(G / 2u);
  let h = pHash(cell, 100u + r);
  let e = (cell + h.xy) * s;
  let rr_ = length(to_c(e));
  let Rout = s * f32(G / 2u) * 0.95;
  var ringW = 1.0 - smoothstep(Rout * 0.75, Rout, rr_);
  if (r > 0u) { ringW *= smoothstep(Rout * 0.375, Rout * 0.5, rr_); }
  if (r == ${ERINGS}u - 1u) { ringW = smoothstep(Rout * 0.375, Rout * 0.5, rr_); }
  if (ringW <= 0.0) { return; }
  let hsel = fract(h.x * 91.7 + h.y * 17.3);
  if (hsel > ringW * 1.5) { return; }
  let to = e - view.cam.xz;
  let fh = normalize(frame.camFwd.xz + vec2f(1e-4, 0));
  if (abs(frame.camFwd.y) < 0.8 && dot(to, fh) < -30.0 - s * 3.0) { return; }
  let fcap = fgCap(e, view.cam.w, view.rings[15]);
  let awayR = smoothstep(4.0, 20.0, shoreAt(e).x) * max(1.0 - 0.7 * cC(e).w, fcap);
  if (awayR <= 0.0) { return; }
  if (cD(e).y < 0.02 && cD(e + WIND * 6.0).y < 0.02) { return; }

  let t = view.cam.w;
  let isMist = h.z > 0.6;
  let ncyc = select(16.0 + floor(fract(h.z * 13.0) * 8.0), 12.0 + floor(fract(h.z * 13.0) * 4.0), isMist);
  let P_ = 24.0 / ncyc;
  let tt = t + fract(h.x * 7.31 + h.y * 3.17) * P_;
  let cyc = floor(tt / P_);
  let age = tt - cyc * P_;
  let n = u32(cyc) % u32(ncyc);
  let ts = t - age;
  var br = breakSpawn(e, select(ts, ts + 24.0, ts < 0.0));
  var fk = 0.0;
  if (fcap > 0.05) { fk = fgCap(e, ts, view.rings[15]); if (fk > br.x) { br = vec2f(fk, cA(e).y); } }
  if (br.x < 0.1) { return; }
  let h2 = pHash(cell, 300u + n + r * 50u);
  let dE = cA(e).xyz;
  let now = seaDisp(e, s).xyz;
  let o0 = vec3f(e.x + now.x, now.y, e.y + now.z);
  let dist = length(o0 - view.cam.xyz);
  let fade = (1.0 - smoothstep(450.0, 1000.0, dist)) * smoothstep(35.0, 90.0, dist);
  if (fade <= 0.0) { return; }
  let W3 = vec3f(WIND.x, 0.0, WIND.y); let X3 = vec3f(ACROSS.x, 0.0, ACROSS.y);
  let Bn = cB(e);
  let nrm = normalize(vec3f(-Bn.x, 1.0, -Bn.y));
  let wv_ = select(smoothstep(-0.6, 0.6, cA(e).y - waveCeil(e, cA(e).y, frame.keyDir.xyz, 2.0) + 0.6), 1.0, tOff(1u));
  let shd = seaKey(o0 + vec3f(0, 1, 0)) * wv_;
  let V = normalize(view.cam.xyz - o0);
  let strength = saturate(br.x * 1.2) * awayR * fade * saturate((ringW * 1.5 - hsel) / 0.5) * saturate(ringW * 4.0) * mix(view.t1.y * 0.75, 0.5, fk);
  let sc = s / 1.1;
  let fine_ = now.y - dE.y;
  let cT0 = aeroLight(o0 + vec3f(0, 1, 0), normalize(vec3f(frame.keyDir.x * 0.5, 1.5, frame.keyDir.z * 0.5)), V, 1.0, 1.1, shd);
  let colThick = foamKnee(cT0 * 1.3 * view.t1.x, dist);
  let colShade = foamKnee(aeroLight(o0, normalize(nrm - vec3f(frame.keyDir.x, 0.3, frame.keyDir.z)), V, 1.0, 1.0, shd) * 1.25 * view.t1.x, dist);
  let colThin = foamKnee(aeroLight(o0 + vec3f(0, 1, 0), nrm, V, 0.5, 1.15, shd) * 1.3 * view.t1.x, dist);
  let fg = sceneFog(o0 + vec3f(0, 1, 0));
  for (var c = 0u; c < ${ECHILD}u; c++) {
    let k = pHash(cell + f32(c) * 1973.0, 500u + n + r * 50u);
    let k2 = pHash(cell + f32(c) * 3119.0, 900u + n + r * 50u);
    var pos: vec3f; var ax: vec3f; var rad: f32; var op: f32; var thick: f32; var col: vec3f;
    if (!isMist) {
      let L = P_ * 0.85;
      let ag = age - k.x * 0.2 * P_;
      if (ag < 0.0 || ag > L) { continue; }
      let u = ag / L;
      let sp = 6.6 * (0.7 + 0.6 * h2.x) * (0.6 + 0.7 * k.y);
      let tau = 0.55;
      let ex = exp(-ag / tau);
      let q = e + WIND * (sp * tau * (1.0 - ex) + (k2.z - 0.5) * s) + ACROSS * (k.z - 0.5) * s * (1.3 + 0.8 * ag);
      let gq = ground(q) + vec3f(0, fine_, 0);
      let vy = (0.5 + 2.6 * k2.x * k2.x * k2.x + 1.0 * h2.y) * sqrt(sqrt(sc)) * 0.8;
      let hop = max(vy * ag - 4.9 * ag * ag, 0.0);
      rad = s * (0.11 + 0.2 * k2.y * k2.y) * (0.8 + 0.6 * u);
      pos = gq + vec3f(0, hop + rad * (1.0 * k2.z - 0.2), 0);
      let vel = W3 * sp * ex + vec3f(0, select(0.0, vy - 9.8 * ag, hop > 0.0) - 1.0, 0);
      ax = vel * 0.03 * sqrt(sc) + (W3 - vec3f(0, 0.4, 0)) * rad * 0.6;
      thick = mix(0.95, 0.6, saturate(hop / 0.8));
      op = 0.45 * strength * smoothstep(0.0, 0.1, u) * (1.0 - smoothstep(0.4, 1.0, u));
      col = mix(colShade, colThick, saturate(0.45 + hop + 0.5 * (k2.z - 0.3)));
    } else {
      let f = (f32(c) + k.x) / ${ECHILD}.0;
      let L = 0.6 + 0.6 * h2.x;
      let ag = age - f * 0.4;
      if (ag < 0.0 || ag > L) { continue; }
      let u = ag / L;
      let tau = 0.35 + 0.6 * h2.z + 0.1 * k.z;
      let U = 14.0 + 9.0 * h2.y;
      let ex = 1.0 - exp(-ag / tau);
      let trav = U * (ag - tau * ex) + 4.0 * tau * ex;
      let rise = (0.6 + 2.6 * h2.x * h2.x + 1.6 * br.x) * (0.75 + 0.4 * k2.y);
      let up = rise * (1.0 - exp(-ag / 0.35)) - 1.2 * ag * ag;
      let wob = ag * 3.0 + h2.x * 40.0;
      let q = e + WIND * trav + ACROSS * (sin(wob) * 0.5 * ag + (k2.x - 0.5) * (0.3 + 1.6 * ag) * sqrt(sc));
      let gq = ground(q);
      let y0 = min(br.y + stokes(br.y).x, dE.y + 1.0) + fine_;
      pos = vec3f(gq.x, max(y0 + 0.2 + up + (k2.z - 0.5) * ag, gq.y + fine_ + 0.1), gq.z);
      let vel = W3 * (U * ex + 2.0) + vec3f(0, rise / 0.35 * exp(-ag / 0.35) - 2.4 * ag, 0) + X3 * cos(wob) * 1.0;
      rad = (0.08 + 0.24 * ag) * sqrt(sc) * 1.0 * (0.7 + 0.6 * k.z);
      ax = vel * (0.04 + 0.04 * k2.y);
      thick = 0.2;
      op = 0.26 * strength * (1.0 - smoothstep(0.25, 1.0, u)) * smoothstep(0.0, 0.06, ag);
      col = colThin * (0.9 + 0.3 * k2.z);
    }
    let cc = frame.viewProjNJ * vec4f(pos, 1.0);
    let m = (length(ax) + rad * 3.0) * 3.0;
    if (cc.w < 1.0 || abs(cc.x) > cc.w + m || abs(cc.y) > cc.w + m * 1.5 || op < 0.004) { continue; }
    col = col * fg.a + fg.rgb;
    let id = atomicAdd(&args[1], 1u);
    if (id >= ${ECAP}u) { return; }
    outP[id] = Parcel(vec4f(pos, rad), vec4f(ax, op), vec4f(col, thick), vec4f(k.xy, k.z, 0.0));
  }
}
`;

export const DRAW = /* wgsl */ `
// #include common
// #include sceneinputs
struct Parcel { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
@group(2) @binding(0) var<storage, read> P: array<Parcel>;
@group(2) @binding(1) var grainT: texture_2d<f32>;
@group(2) @binding(2) var rep: sampler;
struct O { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) c: vec4f, @location(2) @interpolate(flat) d: vec4f, @location(3) @interpolate(flat) e: vec2f, @location(4) up: f32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> O {
  var q = P[min(ii, ${ECAP - 1}u)];
  if (ii >= ${ECAP}u) { q.a = vec4f(0, -1e6, 0, 0); q.b = vec4f(0); }
  let cn = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let c = q.a.xyz;
  let cv = (frame.view * vec4f(c, 1.0)).xyz;
  let av = (frame.view * vec4f(q.b.xyz, 0.0)).xyz;
  let zz = max(-cv.z, 0.5);
  let a2 = av.xy + cv.xy * (av.z / zz);
  var rad = q.a.w;
  let pix = 2.0 * frame.camRight.w * frame.resolution.w * zz;
  let r2 = sqrt(rad * rad + pix * pix);
  let keep = (rad * rad + rad * length(a2)) / (r2 * r2 + r2 * length(a2));
  let la = length(a2);
  let dir = select(vec2f(1, 0), a2 / max(la, 1e-5), la > 1e-4);
  let maj = sqrt(r2 * r2 + la * la);
  let off = dir * cn.x * maj * 2.2 + vec2f(-dir.y, dir.x) * cn.y * r2 * 2.2;
  var o: O;
  o.pos = frame.proj * vec4f(cv.xy + off, cv.z, 1.0);
  o.uv = cn * 2.2; o.up = off.y / max(r2 * 1.6, 1e-4);
  o.c = vec4f(q.c.rgb, q.b.w * keep);
  o.d = q.d; o.e = vec2f(q.c.w, r2);
  return o;
}
struct Acc { @location(0) c: vec4f, @location(1) w: vec4f };
@fragment fn fs(i: O) -> Acc {
  let gg = exp(-0.5 * dot(i.uv, i.uv));
  let n = textureSampleLevel(grainT, rep, i.uv * vec2f(0.07, 0.12) + i.d.xy, 1.0);
  let th = i.e.x;
  let fib = textureSampleLevel(grainT, rep, i.uv * vec2f(0.012, 0.11) + i.d.zx, 1.0);
  let er = mix(saturate((fib.r * 0.6 + fib.a * 0.4 - 0.2) * 2.2 + (gg - 0.6)), saturate((gg * 1.2 + (n.b - 0.5) * 1.6 + (n.g - 0.5) * 0.6 - 0.55) * 2.0), th);
  var a = saturate(gg * er * i.c.a * mix(1.0, 1.4, th));
  let sd = textureLoad(sceneDepthCopy, vec2i(i.pos.xy), 0);
  if (sd > 0.0) { a *= saturate((linearDepth(sd) - linearDepth(i.pos.z)) / max(i.e.y * 1.2, 0.2)); }
  let tau = -log(1.0 - min(a, 0.97));
  let wgt = tau * (0.3 + 1.7 * th) * clamp(sqrt(60.0 / linearDepth(i.pos.z)), 0.25, 2.0);
  let shade = mix(1.0, 0.85 + 0.25 * saturate(i.up * 0.5 + 0.5 + (n.b - 0.5)), th);
  return Acc(vec4f(i.c.rgb * shade * wgt, wgt), vec4f(tau, 0, 0, 0));
}
`;

export const RESOLVE = /* wgsl */ `
@group(0) @binding(0) var accC: texture_2d<f32>;
@group(0) @binding(1) var accW: texture_2d<f32>;
@fragment fn fs(i: FsOut) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy);
  let c = textureLoad(accC, px, 0); let w = textureLoad(accW, px, 0).x;
  if (w <= 1e-4 || c.a <= 0.0) { discard; }
  let a = 1.0 - exp(-w);
  return vec4f(c.rgb / c.a * a, a);
}
`;
