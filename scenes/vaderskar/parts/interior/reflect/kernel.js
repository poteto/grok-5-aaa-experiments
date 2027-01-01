import { UNIFORM, proxy } from './trace.js';

export const GRID = [400, 225];
export const ROWS = 144;
export const WGRID = [192, 108];
export const CH = 2;
export const COMMON = /* wgsl */ `
fn rfSky(y: f32) -> f32 {
  return mix(R.sky.z, max(R.sky.x + R.sky.y * min(max(y, 0.0), 0.5), 0.0), smoothstep(-0.03, 0.05, y));
}
fn rfFwd(v: vec3f) -> vec2f { let l = length(v.xz); return select(vec2f(0.0, 1.0), v.xz / max(l, 1e-4), l > 1e-3); }
`;

const HEAD = UNIFORM + `@group(0) @binding(0) var<uniform> R: RFU;\n` + proxy(0, 1) + COMMON;

const CELL = /* wgsl */ `
fn rfCell(px: vec2f, grid: vec2f) -> vec3f {
  let ndc = (px + 0.5) / grid * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  var rd = normalize(R.fwd.xyz + R.right.xyz * (ndc.x * R.fwd.w) + R.up.xyz * (ndc.y * R.right.w));
  if (rd.y > -0.02) { rd = normalize(vec3f(rd.x, -0.02, rd.z)); }
  let p = R.eye.xyz + rd * (-R.eye.y / rd.y);
  return clamp(p, vec3f(-3.6, 0.0, -4.4), vec3f(3.6, 0.2, 4.4));
}
`;

export const sheen = () =>
  HEAD +
  CELL +
  /* wgsl */ `
@group(0) @binding(5) var rfOut: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(6) var rfVisT: texture_2d_array<f32>;

fn rfG(n: vec3f, nv: f32, l: vec3f, h: vec3f, al: vec2f, gv: f32) -> f32 {
  let nl = dot(n, l); if (nl <= 0.0) { return 0.0; }
  let nh = max(dot(n, h), 0.0); let a2 = al.x * al.y;
  let hx = (h.x - n.x * nh) / al.x; let hz = (h.z - n.z * nh) / al.y;
  let q = hx * hx + hz * hz + nh * nh;
  return nl * 0.5 / ((3.14159265 * a2 * q * q) * (nl * gv + nv * sqrt(nl * nl * (1.0 - a2) + a2)));
}
fn rfGV(nv: f32, al: vec2f) -> f32 { let a2 = al.x * al.y; return sqrt(nv * nv * (1.0 - a2) + a2); }

@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let px = vec2f(f32(id.x), f32(id.y) + R.wg.w);
  if (px.x >= R.wg.x || px.y >= R.wg.y) { return; }
  let eye = R.eye.xyz; let p = rfCell(px, R.wg.xy);
  let v = normalize(eye - p);
  let up = vec3f(0.0, 1.0, 0.0);
  let f2 = rfFwd(v); let fw = vec3f(f2.x, 0.0, f2.y); let sd = vec3f(-f2.y, 0.0, f2.x);
  let e = R.lobe.z;
  let A0 = vec2f(R.lobe.x, R.lobe.x * R.lobe.y); let A1 = A0 * R.lobe.w; let A2 = A0 / R.lobe.w;
  var N = array<vec3f, 5>(up, normalize(up + fw * e), normalize(up - fw * e), normalize(up + sd * e), normalize(up - sd * e));
  var NV: array<f32, 5>;
  for (var i = 0; i < 5; i++) { NV[i] = max(dot(N[i], v), 0.02); }
  var acc = array<f32, 7>(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0);
  var col = vec3f(0.0);
  let nx = i32(R.cfg.y); let ny = i32(R.cfg.z);
  let org = p + up * 0.03;
  let fuv = p.xz / vec2f(7.3, 8.92) + 0.5;
  for (var k = 0; k < 4; k++) {
    let c = R.win[k * 3]; let rt = R.win[k * 3 + 1]; let wn = R.win[k * 3 + 2].xyz;
    let toC = c.xyz - p; if (-dot(toC, wn) < 0.05) { continue; }
    let dist2 = max(dot(toC, toC), 0.1); let idist = inverseSqrt(dist2);
    let src = R.src[k].rgb; let sl = rfLum(src);
    var lo = vec4f(1.0); var hi = vec4f(1.0);
    if (k < 3) {
      lo = textureSampleLevel(rfVisT, rfSmp, fuv, k * 2, 0.0);
      hi = textureSampleLevel(rfVisT, rfSmp, fuv, k * 2 + 1, 0.0);
      if (dot(lo + hi, vec4f(1.0)) < 0.004) { continue; }
    } else {
      let tq = (4.46 - p.z) / max(toC.z, 1e-3); let q = p + toC * tq;
      if (abs(q.x) > 0.62 + c.w * tq + 0.3) { continue; }
      let l = toC * idist; let reach = tq / idist;
      let s = select(1.0, 0.0, rfTrace(org, l, 0.1, 6, 0.0).w < reach - 0.05);
      if (s < 0.003) { continue; }
      lo = vec4f(s); hi = lo;
    }
    let sp = c.w * 1.2 / f32(nx) * idist; let sp2 = vec2f(sp * sp * 0.5);
    let b0 = sqrt(A0 * A0 + sp2); let b1 = sqrt(A1 * A1 + sp2); let b2 = sqrt(A2 * A2 + sp2);
    var GV: array<f32, 5>;
    for (var i = 0; i < 5; i++) { GV[i] = rfGV(NV[i], b0); }
    let gv1 = rfGV(NV[0], b1); let gv2 = rfGV(NV[0], b2);
    let area = 4.0 * c.w * rt.w / f32(nx * ny);
    var sum = 0.0;
    for (var j = 0; j < nx * ny; j++) {
      let u = (vec2f(f32(j % nx), f32(j / nx)) + 0.5) / vec2f(f32(nx), f32(ny));
      let row = mix(lo, hi, saturate(u.y * 2.0 - 0.5));
      let cx = clamp(u.x * 4.0 - 0.5, 0.0, 3.0); let ci = min(i32(cx), 2);
      var vis = mix(row[ci], row[ci + 1], cx - f32(ci));
      if (vis < 0.002) { continue; }
      let g = u * 2.0 - 1.0;
      var l = toC + rt.xyz * (g.x * c.w) + vec3f(0.0, g.y * rt.w, 0.0);
      if (k == 3) {
        let tq = (4.46 - p.z) / max(l.z, 1e-3); let q = p + l * tq; let bw = 0.1 + 0.1 * length(l) * tq;
        vis *= (1.0 - smoothstep(0.62 - bw, 0.62 + bw, abs(q.x))) * (1.0 - smoothstep(1.82 - bw, 1.82 + bw, q.y));
      }
      let l2 = max(dot(l, l), 0.05); l *= inverseSqrt(l2);
      let cl = -dot(l, wn); if (l.y <= 0.0 || cl <= 0.0) { continue; }
      let h = normalize(l + v); let m = 1.0 - saturate(dot(v, h)); let m2 = m * m;
      let w = cl * area / l2 * rfSky(l.y) * vis * (0.04 + 0.96 * m2 * m2 * m);
      let lw = sl * w;
      let s0 = rfG(N[0], NV[0], l, h, b0, GV[0]);
      sum += s0 * w; acc[0] += s0 * lw;
      for (var i = 1; i < 5; i++) { acc[i] += rfG(N[i], NV[i], l, h, b0, GV[i]) * lw; }
      acc[5] += rfG(N[0], NV[0], l, h, b1, gv1) * lw;
      acc[6] += rfG(N[0], NV[0], l, h, b2, gv2) * lw;
    }
    col += min(sum, R.sky.x + R.sky.y) * src;
  }
  let eps = 3e-5 + 0.02 * acc[0];
  let l0 = log(acc[0] + eps);
  let lg = clamp(log(vec4f(acc[1], acc[2], acc[3], acc[4]) + eps) - l0, vec4f(-2.5), vec4f(2.5));
  let lr = clamp(log(vec2f(acc[5], acc[6]) + eps) - l0, vec2f(-2.0), vec2f(2.0));

  let o = vec2i(px);
  textureStore(rfOut, o, 0, vec4f(col * 64.0, lr.x));
  textureStore(rfOut, o, 1, lg);
  textureStore(rfOut, o, 2, vec4f(lr.y, 0.0, 0.0, 0.0));
}
`;

export const kernel = () =>
  HEAD +
  CELL +
  /* wgsl */ `
@group(0) @binding(5) var rfOut: texture_storage_2d_array<rgba16float, write>;

@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let px = vec2f(f32(id.x), f32(id.y) + R.grid.w);
  if (px.x >= R.grid.x || px.y >= R.grid.y) { return; }
  let eye = R.eye.xyz; let p = rfCell(px, R.grid.xy);
  let v = normalize(eye - p); let up = vec3f(0.0, 1.0, 0.0);
  let f2 = rfFwd(v); let sd = vec3f(-f2.y, 0.0, f2.x);
  let org = p + up * 0.03;
  let r = reflect(-v, up);
  var tv = cross(sd, r); tv = normalize(select(tv, -tv, tv.y < 0.0));
  let nc = i32(R.cfg.x); let cs = i32(R.cfg.w); let spread = rf_spread(); let kc = 0.02;
  var sumc = vec3f(0.0); var wsum = 0.0; var tsum = 0.0; var skyc = vec3f(0.0);
  for (var i = -nc; i <= nc; i++) {
    let x = f32(i) / f32(max(nc, 1));
    let w = exp(-1.5 * x * x);
    let o2 = vec2f(select(-0.3, 0.3, (i & 1) == 0) * abs(x), x) * spread;
    var d = r + sd * o2.x + tv * o2.y; d.y = max(d.y, 0.02); d = normalize(d);
    let h = rfTrace(org, d, kc, cs, rf_sky());
    sumc += h.rgb * w; skyc += rfSkyHit * w; tsum += h.w * w; wsum += w;
  }
  var rc = sumc / wsum * 64.0;
  let knee = rfLum(R.mean.rgb) * 64.0 * 3.0; let rl = rfLum(rc);
  if (rl > knee) { rc *= (knee + knee * log(1.0 + (rl - knee) / knee)) / rl; }
  textureStore(rfOut, vec2i(id.xy), 0, vec4f(rc, min(tsum / wsum, 12.0)));
  textureStore(rfOut, vec2i(id.xy), 1, vec4f(skyc / wsum * 64.0, 1.0));
}
`;

export const blur = (vertical) =>
  UNIFORM +
  /* wgsl */ `
@group(0) @binding(0) var<uniform> R: RFU;
@group(0) @binding(1) var src: texture_2d_array<f32>;
@group(0) @binding(2) var dst: texture_storage_2d_array<rgba16float, write>;
@group(0) @binding(3) var smp: sampler;
fn at(c: vec2f, l: i32) -> vec4f {
  return textureSampleLevel(src, smp, clamp(c, vec2f(0.5), vec2f(R.grid.x, R.grid.y - R.grid.w) - 0.5) / vec2f(textureDimensions(src)), l, 0.0);
}
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let px = vec2f(f32(id.x), f32(id.y) + R.grid.w);
  if (px.x >= R.grid.x || px.y >= R.grid.y) { return; }
  let c = px + 0.5;
  let a0 = textureLoad(src, vec2i(id.xy), 0, 0).a; let q = vec2f(id.xy) + 0.5;
  let dir = ${vertical ? 'vec2f(0.0, 1.0)' : 'vec2f(1.0, 0.0)'};
  let scale = R.grid.y / 180.0;
  let ndc = c / R.grid.xy * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  let rd = normalize(R.fwd.xyz + R.right.xyz * (ndc.x * R.fwd.w) + R.up.xyz * (ndc.y * R.right.w));
  let dist = min(R.eye.y / max(-rd.y, 0.02), 12.0);
  let grow = mix(1.0, clamp(a0 / (dist + a0) * 2.2, 0.3, 1.6), 0.5);
  let rad = max(${vertical ? 'rf_blurY()' : 'rf_blurX()'} * scale * grow, 0.7);
  let rad1 = max(${vertical ? 'rf_skyY()' : 'rf_skyX()'} * scale, 0.7);
  let rad2 = max(${vertical ? '22.0' : '12.0'} * scale, 0.7);
  var s0 = vec3f(0.0); var s1 = vec3f(0.0); var s2 = 0.0; var ws = 0.0;
  for (var i = -7; i <= 7; i++) {
    let x = f32(i) / 7.0; let w = exp(-3.0 * x * x);
    s0 += at(q + dir * x * rad, 0).rgb * w;
    s1 += at(q + dir * x * rad1, 1).rgb * w;
    s2 += ${vertical ? 'at(q + dir * x * rad2, 1).a' : 'dot(at(q + dir * x * rad2, 0).rgb, vec3f(0.2126, 0.7152, 0.0722))'} * w;
    ws += w;
  }
  textureStore(dst, vec2i(id.xy), 0, vec4f(s0 / ws, a0));
  textureStore(dst, vec2i(id.xy), 1, vec4f(s1 / ws, s2 / ws));
}
`;

export const TGRID = [256, 144];
export const tops = () =>
  HEAD +
  /* wgsl */ `
@group(0) @binding(5) var rfOut: texture_storage_2d<rgba16float, write>;
@group(0) @binding(6) var rfTopT: texture_2d<f32>;
fn rfH(p: vec2f) -> f32 {
  let d = vec2f(textureDimensions(rfTopT));
  let c = vec2i(clamp((p / vec2f(7.3, 8.92) + 0.5) * d, vec2f(0.0), d - 1.0));
  return textureLoad(rfTopT, c, 0).r * 1.3;
}
@compute @workgroup_size(8, 8, 1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let g = R.tg.xy; let px = vec2f(id.xy);
  if (px.x >= g.x || px.y >= g.y) { return; }
  let ndc = (px + 0.5) / g * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0);
  let rd = normalize(R.fwd.xyz + R.right.xyz * (ndc.x * R.fwd.w) + R.up.xyz * (ndc.y * R.right.w));
  let eye = R.eye.xyz;
  var o = vec4f(0.0);
  if (rd.y < -0.01 && eye.y > 0.35) {
    var t = max((1.25 - eye.y) / rd.y, 0.05); let tEnd = min((0.35 - eye.y) / rd.y, 11.0);
    let dt = max((tEnd - t) / 64.0, 0.025);
    var prev = t;
    for (var i = 0; i < 64; i++) {
      if (t > tEnd) { break; }
      let p = eye + rd * t;
      let h = rfH(p.xz);
      if (h > 0.35 && p.y <= h) {
        let th = clamp((h - eye.y) / rd.y, prev - dt, t);
        let q = eye + rd * th;
        let org = vec3f(q.x, h + 0.05, q.z);
        let r = vec3f(rd.x, -rd.y, rd.z);
        var L = vec3f(0.0); var ws = 0.0; let n = i32(R.tg.z);
        for (var j = -n; j <= n; j++) {
          let x = f32(j) / f32(max(n, 1)); let w = exp(-1.5 * x * x);
          var d = r + vec3f(0.0, x * 0.05, 0.0); d.y = max(d.y, 0.03);
          let hit = rfTrace(org, normalize(d), 0.04, i32(R.mean.w), rf_sky() * rf_topSky());
          L += (hit.rgb + rfSkyHit) * w; ws += w;
        }
        L = L / ws * 64.0;
        let knee = rfLum(R.mean.rgb) * 64.0 * 5.0; let l = rfLum(L);
        if (l > knee) { L *= (knee + knee * log(1.0 + (l - knee) / knee)) / l; }
        let lm = rfLum(R.mean.rgb) * 64.0;
        L *= clamp(pow(max(rfLum(L), 1e-5) / lm, rf_topC()), 0.3, 3.0);
        o = vec4f(L, h);
        break;
      }
      prev = t; t += dt;
    }
  }
  textureStore(rfOut, vec2i(px), o);
}
`;
