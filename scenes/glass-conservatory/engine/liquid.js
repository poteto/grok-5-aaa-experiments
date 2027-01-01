import { COMMON_WGSL } from './shaders/common.js';
import { buffer, shader, tex, FULLSCREEN_VS } from './gpu.js';

const HEAD =
  COMMON_WGSL +
  /* wgsl */ `
struct LU { c: vec4f, n: vec4f, k: vec4f, k2: vec4f };
@group(1) @binding(0) var<uniform> U: LU;
fn n1(x: f32, s: f32) -> f32 {
  let i = floor(x); let f = x - i;
  return mix(hash12(vec2f(i, s)), hash12(vec2f(i + 1.0, s)), f * f * (3.0 - 2.0 * f)) - 0.5;
}
fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u; let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w;
}
fn rnd(a: u32, b: u32) -> f32 { return f32(pcg(a * 9781u + b * 6271u) >> 8u) / 16777216.0; }
`;

const SPLAT =
  HEAD +
  /* wgsl */ `
@group(1) @binding(1) var<storage, read> E: array<vec4f>;
@group(1) @binding(2) var<storage, read> Dr: array<vec4f>;
@group(1) @binding(3) var depthT: texture_depth_2d;
@group(1) @binding(4) var<storage, read> Xp: array<vec4f>;   //
struct VO { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) ax: vec4f, @location(2) p: vec4f, @location(3) p2: vec4f };

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO;
  let t = F.camPos.w;
  var c: vec3f; var vel: vec3f; var r: f32; var w = 1.0; var air = 0.0; var turb = 0.0; var gl = 0.0; var blur = 1.0; var id = ii; var gth0 = 1.0;
  let ne = u32(U.n.x);
  if (ii < ne) {
    let A = E[ii * 4u]; let B = E[ii * 4u + 1u]; let C = E[ii * 4u + 2u]; let D = E[ii * 4u + 3u];
    let wide = C.w < 0.5 && C.z != 0.0; let pre = select(0.0, 0.08, wide); let per = A.w + pre;
    let ph = t / per + C.x; let cyc = floor(ph); let ta = (ph - cyc) * per - pre; let tau = max(ta, 0.0); let u = tau / A.w; let born = (cyc - C.x) * per + pre + 20.0;
    id = pcg(ii * 31u + u32(cyc + 64.0));
    let s = C.y;
    vel = B.xyz - vec3f(0.0, 9.81 * tau, 0.0);
    c = A.xyz + B.xyz * tau - vec3f(0.0, 4.905 * tau * tau, 0.0);
    r = B.w;
    if (C.w < 0.5 && C.z != 0.0) {
      //
      let sd3 = normalize(vec3f(-B.z, 0.0, B.x));
      //
      let sg = n1(born * 7.0, 41.0) + 0.6 * n1(born * 19.0, 42.0); let sw = n1(born * 9.0, 43.0) + 0.5 * n1(born * 23.0, 44.0);
      c += B.xyz * min(ta, 0.0);
      let hgt = 4.905 * tau * tau;
      let gth = smoothstep(0.0, 0.34, hgt + 0.04 * sg); gth0 = gth;
      //
      let phs = born * 34.0 + n1(born * 8.0, 47.0) * 6.0 + u * 5.0;
      let amp = (0.002 + 0.005 * smoothstep(0.2, 0.9, u)) * gth;
      let fw3 = normalize(vec3f(B.x, 0.0, B.z));
      c += sd3 * (C.z * gth + sw * 0.014 * u) + (sd3 * sin(phs) + fw3 * cos(phs)) * amp;
    }
    if (C.w < 0.5) {
      //
      let fl = n1(born * 5.0, s) + 0.6 * n1(born * 17.0, s + 3.0) + 0.4 * n1(born * 41.0, s + 5.0);
      let grow = u * u * D.y * select(1.0, 0.4 + 0.6 * gth0, wide);
      let j = vec3f(n1(born * 13.0, s + 7.0) + 0.5 * n1(born * 37.0, s + 9.0), 0.0, n1(born * 11.0, s + 11.0) + 0.5 * n1(born * 43.0, s + 13.0));
      let sp = vec3f(rnd(id, 1u), rnd(id, 2u), rnd(id, 3u)) - 0.5;
      c += (j * 1.0 + sp * 0.45) * grow;
      //
      let pinch = saturate(D.x * u * 1.2) * (0.5 + n1(born * 6.0, s + 21.0));
      let knot = fract(born * D.w + n1(born * 9.0, s + 17.0) * 2.5) - 0.5;
      let shift = knot / D.w * pinch * 0.6;
      c += vel * shift * smoothstep(0.4, 1.0, u);
      r *= max(0.35, 1.0 + fl * (0.2 + 1.1 * u)) * (1.0 - 0.3 * pinch);
      if (wide) { let nk = n1(born * 38.0 + n1(born * 7.0, 51.0) * 3.0, 52.0) + 0.5 * n1(born * 71.0, 53.0); r *= clamp(1.0 + nk * 1.3 * smoothstep(0.4, 1.0, u), 0.4, 1.6); }
      blur = mix(2.3, 1.25, smoothstep(0.25, 0.9, u));
      w = 0.8 + 0.5 * n1(born * 3.0, s + 1.0);
      if (wide) { w *= (1.0 + 0.35 * n1(born * 7.0, 41.0)) * smoothstep(-pre, 0.01, ta) * mix(0.8, 0.45, gth0); blur = mix(3.2, 1.5, smoothstep(0.3, 0.9, u)); }
      air = D.z * 0.6 * smoothstep(0.35, 1.0, u) * saturate(0.1 + fl * 2.0);
      turb = select(0.35, 0.2, wide) + 0.75 * smoothstep(0.05, 0.6, u);
      gl = step(0.98, rnd(id, 5u)) * smoothstep(0.05, 0.5, u);
    } else {
      //

      let an = rnd(id, 1u) * 6.2832; let pw = 0.5 + rnd(id, 2u); let out_ = (0.15 + 0.7 * rnd(id, 3u)) * B.x; let up = B.y * (0.35 + 0.8 * pw);
      let life = 2.0 * up / 9.81;
      let o0 = A.xyz + vec3f(cos(an * 3.0), 0.0, sin(an * 3.0)) * D.y * rnd(id, 6u);
      vel = vec3f(cos(an) * out_, up, sin(an) * out_) + vec3f(D.w, 0.0, C.z);
      c = o0 + vel * tau - vec3f(0.0, 4.905 * tau * tau, 0.0); vel.y -= 9.81 * tau;
      if (tau > life) { o.pos = vec4f(9.0, 9.0, 0.5, 1.0); return o; }
      r *= 0.5 + rnd(id, 4u);
      air = D.z * (1.0 - tau / life * 0.7); w = 0.9;
      gl = step(0.8, rnd(id, 5u));
    }
    gl *= 0.5 + 0.5 * sin(t * 90.0 + f32(id & 255u));
  } else if (ii >= ne + u32(U.n.y)) {
    let k = (ii - ne - u32(U.n.y)) * 3u; let A = Xp[k]; let B = Xp[k + 1u]; let C = Xp[k + 2u];
    c = A.xyz; r = A.w; vel = B.xyz; w = B.w; air = C.x; gl = C.y; blur = C.z; turb = C.w;
  } else {
    let k = (ii - ne) * 2u; let A = Dr[k]; let B = Dr[k + 1u];
    c = A.xyz; r = A.w * U.k2.x; vel = B.xyz; w = B.w * 1.25;
    gl = step(0.93, fract(A.w * 91731.7)) * (0.6 + 0.4 * sin(t * 70.0 + A.w * 9000.0));
    air = U.k2.y; blur = 1.9;
  }
  let vc = (F.view * vec4f(c, 1.0)).xyz; let z = -vc.z;
  if (z < 0.12 || r <= 0.0) { o.pos = vec4f(9.0, 9.0, 0.5, 1.0); return o; }
  let vv = (F.view * vec4f(vel, 0.0)).xyz;
  let minR = z / (F.proj[1][1] * F.viewport.y * 0.5) * 0.9;
  var R = r * 1.6;
  if (R < minR) { w *= max(pow(R / minR, select(2.0, 1.25, ii < ne || ii >= ne + u32(U.n.y))), 0.36); w = min(w, 1.2); R = minR; }
  let sp2 = length(vv.xy);
  let ax = select(vec2f(0.0, 1.0), vv.xy / max(sp2, 1e-4), sp2 > 1e-3); let sd = vec2f(ax.y, -ax.x);
  let ext = min(sp2 * U.k.x * blur, R * 10.0);
  w *= pow(R / (R + ext), 0.6);
  var corners = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  let q = corners[vi];
  let off = sd * q.x * R + ax * q.y * (R + ext);
  o.pos = F.proj * vec4f(vc + vec3f(off, 0.0), 1.0);
  o.q = q; o.ax = vec4f(sd, ax);
  let vis = ssvQuick(c) * dynShadow(c + F.sunDir.xyz * 0.03);
  o.p = vec4f(w, z - U.n.z, z, gl * (0.4 + 0.6 * (1.0 - exp(-w)))); o.p2 = vec4f(vis, air, (R + ext) / R, turb);
  return o;
}
struct SO { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fsS(i: VO) -> SO {
  let d2 = dot(i.q, i.q); if (d2 > 1.0) { discard; }
  let sz = F.proj[3][2] / max(textureLoad(depthT, vec2i(i.pos.xy), 0), 1e-7);
  let k = (1.0 - d2);
  let w = k * k * i.p.x * saturate((sz - i.p.z) / 0.012 + 0.6);
  let n = i.ax.xy * i.q.x + i.ax.zw * i.q.y / i.p2.z;
  let g = i.p.w * exp(-d2 * 5.0) * w;
  var o: SO;
  o.a = vec4f(n * w, i.p.y * w, w);
  o.b = vec4f(i.p2.x * w, g, i.p2.y * w, i.p2.w * w);
  return o;
}`;

const SHADE =
  HEAD +
  FULLSCREEN_VS +
  /* wgsl */ `
@group(1) @binding(1) var A_: texture_2d<f32>;
@group(1) @binding(2) var B_: texture_2d<f32>;
@group(1) @binding(3) var bg: texture_2d<f32>;
@group(1) @binding(4) var dep: texture_2d<f32>;
fn tauAt(p: vec2i) -> f32 { return textureLoad(A_, clamp(p, vec2i(0), vec2i(F.viewport.xy) - 1), 0).a; }
fn hgL(c: f32, g: f32) -> f32 { return (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * c, 1.5)); }
//
fn runNoise(p: vec2f) -> vec4f {
  let w = p.y * 1.6; let i = floor(w); let f = w - i; let k = u32(i + 4096.0);
  let a = tnoise4(p + vec2f(rnd(k, 71u), rnd(k, 72u))); let b = tnoise4(p + vec2f(rnd(k + 1u, 71u), rnd(k + 1u, 72u)));
  let m = smoothstep(0.3, 1.0, f);
  return 0.5 + (mix(a, b, m) - 0.5) * inverseSqrt(m * m + (1.0 - m) * (1.0 - m));
}
struct CO { @location(0) c: vec4f, @builtin(frag_depth) d: f32 };
@fragment fn fs(i: FSOut) -> CO {
  let p = vec2i(i.pos.xy); let a = textureLoad(A_, p, 0);
  let tau = a.a; if (tau < 0.03) { discard; }
  let b = textureLoad(B_, p, 0) / tau;
  let z = a.z / tau + U.n.z;
  let px = 2.0 * z / (F.proj[1][1] * F.viewport.y);
  let st = i32(clamp(0.0025 / px, 1.0, 4.0));
  let g = vec2f(tauAt(p + vec2i(st, 0)) - tauAt(p - vec2i(st, 0)), tauAt(p - vec2i(0, st)) - tauAt(p + vec2i(0, st))) / (0.6 + tau);
  var n2 = clamp(vec2f(a.x / tau * mix(2.4, 1.2, saturate(b.w * 2.0)), a.y / tau * 1.3) - g * vec2f(0.9, 0.5), vec2f(-0.95), vec2f(0.95));
  let Rt = vec3f(F.view[0].x, F.view[1].x, F.view[2].x); let Up = vec3f(F.view[0].y, F.view[1].y, F.view[2].y); let Bk = vec3f(F.view[0].z, F.view[1].z, F.view[2].z);
  let ndc = i.uv * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  let vp = vec3f(ndc / vec2f(F.proj[0][0], F.proj[1][1]) * z, -z);
  let wp = F.camPos.xyz + Rt * vp.x + Up * vp.y + Bk * vp.z;
  //
  var uns = 0.5;
  let tb = saturate(b.w);
  if (tb > 0.02) {
    let fallT = sqrt(2.0 * max(select(U.n.w, U.c.y, wp.y < U.c.y) - wp.y, 0.0) / 9.81);
    let born = F.camPos.w - fallT;
    let lat = dot(wp - U.c.xyz, Rt);
    let N1 = runNoise(vec2f(lat * 2.2, born * 2.6)) - 0.5; let N2 = runNoise(vec2f(lat * 5.5 + 0.3, born * 6.5)) - 0.5;
    uns = saturate(0.5 + N1.x * 1.4 + N2.w * 0.9);
    n2 = clamp(n2 + (N1.xy * vec2f(1.5, 1.1) + N2.zw * vec2f(1.3, 1.1)) * tb, vec2f(-0.97), vec2f(0.97));
  }
  let nv = normalize(vec3f(n2, sqrt(max(1.0 - dot(n2, n2), 0.08))));
  let n = normalize(Rt * nv.x + Up * nv.y + Bk * nv.z);
  let V = normalize(F.camPos.xyz - wp); let L = F.sunDir.xyz;
  let th = U.k.z;
  let body = smoothstep(th * 0.6, th * 1.5, tau);
  let thin = (1.0 - exp(-tau * 1.6)) * 0.75;
  let cover = max(body, thin);
  let NoV = saturate(dot(n, V));
  let Fr = 0.03 + 0.97 * pow(1.0 - NoV, 4.0);
  //
  let dd = textureLoad(dep, p, 0); let behind = clamp(dd.r + dd.g - z, 0.0, 1.5);
  let k = clamp(0.03 + behind * 0.12, 0.03, 0.14) / z * F.proj[1][1] * 0.5;
  let ruv = i.uv - vec2f(nv.x * F.viewport.y / F.viewport.x, -nv.y) * k;
  let back = textureSampleLevel(bg, linSamp, ruv, 0.5 + behind * 2.0).rgb;
  let R = reflect(-V, n);
  let tr = cacheTrace(wp + R * 0.1, R, 0.25, 1.3, 14);
  let amb = probeAmbientMean(wp).rgb;
  let env = tr.rgb * 1.3 + tr.a * skyRadiance(normalize(vec3f(R.x, abs(R.y) + 0.15, R.z))) * 0.55 * smoothstep(-0.3, 0.3, R.y) + amb * 0.1;
  let sun = F.sunColor.rgb * F.skyHorizon.rgb * b.x;
  let c = dot(-V, L);
  //
  let T = tau * (0.7 + b.z * 5.0); let A = 1.0 - exp(-T); let xx = pow(T, 1.2); let Rf = xx / (xx + 12.0);
  let phs = 0.9 * hgL(max(c, 0.0), 0.7) + 0.1 * hgL(c, -0.4);
  let trans = (A - Rf) * mix(phs, 0.5 / PI, T / (T + 6.0));
  let scat = sun * mix(trans, Rf / PI, saturate(0.5 - c)) / max(A, 0.05) * U.k.y + amb * 0.4;
  let foam = saturate(b.z * smoothstep(0.3, 3.0, tau) * mix(1.0, 0.2 + 2.2 * smoothstep(0.4, 0.8, uns), saturate(tb * 2.0)));
  var col = mix(back * vec3f(0.92, 0.97, 0.95), env, saturate(Fr * 1.5 + 0.06));
  //
  col *= mix(0.6, 1.0, smoothstep(0.05, 0.55, NoV)); col += env * 0.25 * smoothstep(0.6, 0.95, uns) * tb;
  let far = smoothstep(3.5, 9.0, z);
  col = mix(col, scat / (1.0 + luma(scat) * 0.1), max(mix(0.3, 0.03 + 0.5 * foam, body), far * 0.26 * (0.3 + smoothstep(0.35, 0.8, uns)) * (0.4 + 0.6 * saturate(tb * 1.3))));
  //
  let roof = mix(vec3f(luma(amb)), amb, 0.4) * 2.2 + skyRadiance(vec3f(0.0, 1.0, 0.0)) * 0.22;
  let calm = (1.0 - smoothstep(0.2, 0.55, tb)) * step(0.02, b.w);
  let rimm = smoothstep(0.25, 0.7, abs(g.x) * 3.0) * smoothstep(0.3, 1.0, body);
  col += roof * 0.12 * rimm * calm;
  col += roof * 0.2 * smoothstep(0.78, 1.0, uns) * tb * (1.0 - 0.6 * smoothstep(2.0, 6.0, tau)) * body * (0.5 + far);
  let h = normalize(L + V);
  let spec = min(D_GGX(saturate(dot(n, h)), 0.07) * 0.12, 2.0) * step(0.0, dot(n, L));
  col += sun * (spec * 0.2 * body + min(b.y, 1.2) * U.k.w * 0.7);
  let al = cover * mix(0.55, 0.88, body);
  var o: CO; o.c = vec4f(min(col, vec3f(400.0)) * al, al);
  o.d = select(0.0, F.proj[3][2] / z, body > 0.6);
  return o;
}`;

export class Liquid {
  constructor(r, streams, maxDrops, rng) {
    this.r = r;
    const d = (this.d = r.device);
    const E = [];
    const G = () => rng() + rng() + rng() - 1.5;
    for (const S of streams) {
      const hl = Math.hypot(S.v0[0], S.v0[2]) || 1,
        dx = S.v0[0] / hl,
        dz = S.v0[2] / hl,
        sx = -dz,
        sz = dx,
        T = S.time;
      const w = S.width,
        wide = w > 0.06,
        lanes = wide ? 44 : 7,
        per = Math.round(T * (wide ? 300 : 300));
      const ropes = wide ? [-0.4, 0.03, 0.34].map((v) => v + (rng() - 0.5) * 0.12) : [0],
        rseed = ropes.map(() => Math.floor(rng() * 500)),
        rfr = ropes.map(() => 22 + 16 * rng()),
        rk = ropes.map(() => 0.99 + 0.02 * rng());
      for (let l = 0; l < lanes; l++) {
        let x = ((l + rng()) / lanes) * 2 - 1;
        const rim = wide && l < 2;
        if (rim) x = l ? 0.92 : -0.92;
        const o = x * w * 0.5,
          depth = wide ? (rng() - 0.5) * 0.018 : (rng() - 0.5) * w * 0.7;
        const core = 1 - 0.45 * Math.abs(x);
        let g = 0;
        ropes.forEach((v, i) => {
          if (Math.abs(v - x) < Math.abs(ropes[g] - x)) g = i;
        });
        const stray = rng() < 0.12;
        const conv = wide
          ? ((x * 0.34 + ropes[g] * 0.25) * w * 0.5 - o + (stray ? (rng() - 0.5) * 0.01 : 0)) / T
          : (-o * 0.3) / T;
        const k = rk[g] + (rng() - 0.5) * (wide ? (stray ? 0.08 : 0.04) : stray ? 0.14 : 0.09),
          rad = wide ? (rim ? 0.005 : 0.0042 * core * (0.65 + 0.7 * rng())) : w * (0.11 + 0.05 * rng());
        const own = stray || !wide || l % 3 === 0,
          seed = own ? Math.floor(rng() * 500) : rseed[g],
          pinch = rim ? 0.5 : Math.min(1, (S.spread + 0.25) * (0.8 + 0.5 * rng()) + Math.abs(x) * 0.3);
        const wob = (wide ? 0.03 : 0.016) * (stray ? 2.2 : 0.7 + 0.6 * rng()),
          fr = own ? 15 + 35 * rng() : rfr[g] + (l % 4) * 3;
        for (let i = 0; i < per; i++)
          E.push(
            S.from[0] + sx * o + dx * depth,
            S.from[1],
            S.from[2] + sz * o + dz * depth,
            T,
            S.v0[0] * k + (wide ? 0 : sx * conv),
            S.v0[1],
            S.v0[2] * k + (wide ? 0 : sz * conv),
            rad * (0.9 + 0.2 * rng()),
            (i + rng() * 0.8) / per,
            seed,
            wide ? conv * T || 1e-4 : 0,
            0,
            pinch * (wide ? 1.3 : 1),
            wob,
            wide ? 0.6 : 0.5,
            fr,
          );
      }
      if (S.splash !== false) {
        const N = wide ? 260 : 90,
          Tt = 0.32,
          hit = [S.from[0] + S.v0[0] * T, S.from[1] + S.v0[1] * T - 4.905 * T * T, S.from[2] + S.v0[2] * T];
        for (let i = 0; i < N; i++) {
          const o = G() * w * 0.3,
            low = i % 3 === 0;
          E.push(
            hit[0] + sx * o,
            hit[1] + 0.003,
            hit[2] + sz * o,
            Tt,
            low ? 0.6 : 0.9,
            (wide ? 1.3 : 0.95) * (low ? 0.55 : 1),
            0,
            low ? 0.006 : 0.0028,
            rng(),
            0,
            dz * 0.25,
            1,
            0,
            0.05,
            low ? 0.6 : 0.25,
            dx * 0.25,
          );
          if (S.splashKeep !== undefined && (i * 0.618034) % 1 >= S.splashKeep) E.length -= 16;
        }
      }
    }
    this.ne = E.length / 16;
    this.eb = buffer(d, new Float32Array(E.length ? E : new Array(16).fill(0)), GPUBufferUsage.STORAGE);
    this.nd = 0;
    this.db = d.createBuffer({
      size: Math.max(1, maxDrops) * 32,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.c = streams.length ? streams[Math.min(1, streams.length - 1)].from.slice() : [0, 0, 0];
    this.top = streams.length ? streams[0].from[1] : 0;
    this.u = new Float32Array(16);
    this.ub = d.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const t = r.opts.tune || {};
    this.k = [t.lex ?? 0.003, t.lgain ?? 0.6, t.lth ?? 0.4, t.lgl ?? 1.0, t.ldr ?? 1.2, t.lair ?? 0.04, 0, 0];
    const add = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
    const over = {
      color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
      alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    };
    const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
      FR = GPUShaderStage.FRAGMENT;
    const mk = (ents) => d.createBindGroupLayout({ entries: ents.map((e, binding) => ({ binding, ...e })) });
    this.l1 = mk([
      { visibility: VF, buffer: {} },
      { visibility: VF, buffer: { type: 'read-only-storage' } },
      { visibility: VF, buffer: { type: 'read-only-storage' } },
      { visibility: FR, texture: { sampleType: 'depth' } },
      { visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
    ]);
    this.nx = 0;
    this.xb = d.createBuffer({ size: 48, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    this.l2 = mk([{ visibility: FR, buffer: {} }, ...[0, 1, 2, 3].map(() => ({ visibility: FR, texture: {} }))]);
    const L = (l) => d.createPipelineLayout({ bindGroupLayouts: [r.frameLayout, l] });
    const m1 = shader(d, SPLAT, 'liquidSplat'),
      m2 = shader(d, SHADE, 'liquidShade');
    r.post.ready = Promise.all([
      r.post.ready,
      d
        .createRenderPipelineAsync({
          label: 'liquidSplat',
          layout: L(this.l1),
          vertex: { module: m1, entryPoint: 'vs' },
          fragment: {
            module: m1,
            entryPoint: 'fsS',
            targets: [
              { format: 'rgba16float', blend: add },
              { format: 'rgba16float', blend: add },
            ],
          },
        })
        .then((p) => (this.p1 = p)),
      d
        .createRenderPipelineAsync({
          label: 'liquidShade',
          layout: L(this.l2),
          vertex: { module: m2, entryPoint: 'vsFull' },
          fragment: { module: m2, entryPoint: 'fs', targets: [{ format: 'rgba16float', blend: over }] },
          depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
        })
        .then((p) => (this.p2 = p)),
    ]);
  }
  setExtra(max) {
    this.xb.destroy();
    this.xb = this.d.createBuffer({
      size: Math.max(1, max) * 48,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    this.src = null;
  }
  setExtraData(X, n) {
    this.nx = n;
    if (n) this.d.queue.writeBuffer(this.xb, 0, X, 0, n * 12);
  }
  setDrops(D, n) {
    this.nd = n;
    if (n) this.d.queue.writeBuffer(this.db, 0, D, 0, n * 8);
  }
  draw(enc) {
    const r = this.r,
      d = this.d;
    if (!this.p1 || !this.p2) return;
    if (this.src !== r.depthMS) {
      this.a?.destroy();
      this.b?.destroy();
      this.src = r.depthMS;
      const U = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
      this.a = tex(d, r.w, r.h, 'rgba16float', U);
      this.b = tex(d, r.w, r.h, 'rgba16float', U);
      this.av = this.a.createView();
      this.bv = this.b.createView();
      const bg = (layout, res) =>
        d.createBindGroup({ layout, entries: res.map((resource, binding) => ({ binding, resource })) });
      this.g1 = bg(this.l1, [
        { buffer: this.ub },
        { buffer: this.eb },
        { buffer: this.db },
        r.dview,
        { buffer: this.xb },
      ]);
      this.g2 = bg(this.l2, [{ buffer: this.ub }, this.av, this.bv, r.sceneCopy.colorView, r.sceneCopy.depthView]);
    }
    const V = r.view,
      c = this.c,
      zr = -(V[2] * c[0] + V[6] * c[1] + V[10] * c[2] + V[14]);
    this.u.set([c[0], c[1], c[2], 0, this.ne, this.nd, zr, this.top, ...this.k]);
    d.queue.writeBuffer(this.ub, 0, this.u);
    let p = enc.beginRenderPass({
      colorAttachments: [this.av, this.bv].map((view) => ({
        view,
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: [0, 0, 0, 0],
      })),
    });
    p.setPipeline(this.p1);
    p.setBindGroup(0, r.frameBG);
    p.setBindGroup(1, this.g1);
    p.draw(6, this.ne + this.nd + this.nx);
    p.end();
    r.sceneCopy.run(enc);
    p = enc.beginRenderPass({
      colorAttachments: [{ view: r.post.lit.v, loadOp: 'load', storeOp: 'store' }],
      depthStencilAttachment: { view: r.dview, depthLoadOp: 'load', depthStoreOp: 'store' },
    });
    p.setPipeline(this.p2);
    p.setBindGroup(0, r.frameBG);
    p.setBindGroup(1, this.g2);
    p.draw(3);
    p.end();
  }
}
