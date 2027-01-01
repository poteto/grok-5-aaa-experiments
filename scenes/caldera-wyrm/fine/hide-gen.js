import { MAP, BIN, PROF } from './hide-prep.js';

export const HIDE_GEN = /* wgsl */ `
@in ro h_map: array<vec4u>; @in ro h_ch: array<vec4f>; @in ro h_bin: array<u32>; @in ro h_sc: array<vec4f>;
@in texA h_D; @in smp sLin;

fn vh(i: vec3i) -> f32 {
  let q = vec3u(i + 4096);
  return f32(pcg((q.x * 1597334677u) ^ (q.y * 3812015801u) ^ (q.z * 2798796415u)) >> 8u) / 16777216.0;
}
fn vn(p: vec3f) -> f32 { let i = vec3i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(vh(i), vh(i + vec3i(1,0,0)), u.x), mix(vh(i + vec3i(0,1,0)), vh(i + vec3i(1,1,0)), u.x), u.y),
             mix(mix(vh(i + vec3i(0,0,1)), vh(i + vec3i(1,0,1)), u.x), mix(vh(i + vec3i(0,1,1)), vh(i + vec3i(1,1,1)), u.x), u.y), u.z); }
fn cellAt(c: vec2i) -> vec4u { let k = clamp(c, vec2i(0), vec2i(${MAP - 1})); return h_map[k.y * ${MAP} + k.x]; }

struct Sc {
  e: f32, q: vec2f, R: vec2f, seed: f32, kind: f32, keel: f32, c: vec3f, c2: vec3f, T: vec3f, id: u32, on: f32, ost: f32, hgt: f32, dmg: f32,
  lip: f32, under: f32, lap: f32 };

fn lapShape(q: vec2f, sq: f32) -> f32 {
  let x = (q.x - 0.25) / 1.25;
  let y = q.y / (1.15 - 0.35 * sat(x) * (1.0 - sq));
  let a = max(abs(vec2f(x, y)), vec2f(1e-4));
  let r = length(a); let a4 = a * a * a * a;
  return mix(r, sqrt(sqrt(a4.x + a4.y)), 0.25 + 0.6 * sq);
}

fn findScale(p: vec3f, n: vec3f, at: vec2f, lapOn: bool) -> Sc {
  var o: Sc;
  let b = vec2u(clamp(at / ${4096 / BIN}.0, vec2f(0), vec2f(${BIN - 1})));
  let bi = b.y * ${BIN}u + b.x; let c0 = h_bin[bi]; let c1 = h_bin[bi + 1u];
  let jf = 7.0; let jw = (vec3f(vn(p * jf), vn(p * jf + 7.0), vn(p * jf + 13.0)) - 0.5) * (0.2 / jf);
  var d1 = 9.0; var d2 = 9.0; var k1 = 0u; var k2 = 0u; var q1 = vec2f(0); var ho = 0.0; var ko = 0u; var qo = vec2f(0);
  var eo = 0.0;

  var best = -1e9; var kb = 0u; var qb = vec2f(0); var rb = 9.0; var found = false;
  o.under = 9.0; o.lip = 1.0;
  var R0 = 1.0;

  for (var pass_ = 0; pass_ < 2; pass_++) {
    if (pass_ == 1) {
      if (!found || d1 >= 1.0 || (ho > 0.0 && eo > 0.06)) { break; }
      o.lap = 1.0; o.lip = 1.0 - rb; R0 = 0.5 * (h_sc[kb].w + h_sc[kb + 1u].w);
    }
    for (var it = 0u; it < 128u; it++) {
      if (c0 + it >= c1) { break; }
      let k = h_bin[${BIN * BIN + 1}u + c0 + it] * 5u;
      if (pass_ == 1 && k == kb) { continue; }
      let A = h_sc[k]; let T = h_sc[k + 1u];
      var d = p - A.xyz; let lim = max(A.w, T.w);
      if (dot(d, d) > lim * lim * 4.0 + 0.003) { continue; }
      let N = h_sc[k + 2u];
      if (dot(N.xyz, n) < -0.2) { continue; }
      let hz = abs(dot(d, N.xyz)); if (hz > 0.8 * lim + 0.04) { continue; }
      let E = h_sc[k + 3u];
      if (E.x > 2.5 && E.x < 3.5) {
        if (pass_ == 1) { continue; }
        let qq = vec2f(dot(d, T.xyz) / A.w, dot(d, cross(N.xyz, T.xyz)) / T.w);
        let wob = 1.0 + 0.06 * sin(qq.x * 3.3 + E.y * 40.0 + qq.y * 2.1) * cos(qq.y * 3.7 + E.y * 17.0);
        let q = vec2f(qq.x, qq.y * (1.0 + 0.3 * max(qq.x, 0.0))); let a = max(abs(q), vec2f(1e-4));
        let r = pow(pow(a.x, 2.3) + pow(a.y, 2.3), 1.0 / 2.3) * wob;
        if (r >= 1.0 || N.w <= 0.002) { continue; }
        let hh = sat((1.0 - r) / 0.55) * N.w + 1e-4;
        if (hh > ho) { ho = hh; ko = k; qo = qq; eo = 1.0 - r; }
        continue;
      }
      d += jw * (select(1.0, 0.3, E.x == 2.0) + select(0.0, 0.2, E.x == 5.0));
      let q = vec2f(dot(d, T.xyz) / A.w, dot(d, cross(N.xyz, T.xyz)) / T.w);
      let boxy = E.x == 2.0 || E.x == 5.0;
      let ord = q.x + 0.15 * E.y;
      let laps = lapOn && (E.x < 2.5 || E.x > 4.5);
      if (pass_ == 1) {
        if (laps && ord > best) {
          o.under = min(o.under, max(lapShape(q, select(sat(E.x) * 0.6, 1.0, boxy)) - 1.0, 0.0) * 0.5 * (A.w + T.w) / R0);
        }
        continue;
      }
      let aq = max(abs(q), vec2f(1e-4)); var dd = length(q);
      if (boxy) { let a4 = aq * aq * aq * aq; dd = sqrt(sqrt(a4.x + a4.y)) * 0.95; }
      else if (E.x < 1.5) { dd = mix(dd, sqrt(sqrt(dot(aq * aq, aq * aq))), 0.55 * E.x); }
      dd = dd * (0.5 * (A.w + T.w)) + 0.5 * hz * hz / (lim + 0.05);
      if (dd < d1) { d2 = d1; k2 = k1; d1 = dd; k1 = k; q1 = q; } else if (dd < d2) { d2 = dd; k2 = k; }
      if (laps && ord > best) {
        let r = lapShape(q, select(sat(E.x) * 0.6, 1.0, boxy));
        if (r < 1.0) { best = ord; kb = k; qb = q; rb = r; found = true; }
      }
    }
  }
  var k = k1; var q = q1;
  if (d1 < 1.0) {
    let R = 0.5 * (h_sc[k].w + h_sc[k + 1u].w);
    o.e = min((min(d2, R * 1.3 + d1) - d1) / R, max(1.75 - d1 / R, 0.0) * 1.5);
    o.c2 = select(h_sc[k].xyz * 2.0 - p, h_sc[k2].xyz, d2 < 9.0);
  }
  if (o.lap > 0.5) { k = kb; q = qb; if (k != k1) { o.c2 = h_sc[k1].xyz; } }
  if (ho > 0.0 && eo > 0.06) { k = ko; q = qo; o.ost = 1.0; o.lap = 0.0; o.e = eo * 1.8; o.c2 = h_sc[k].xyz; }
  else if (d1 >= 1.0) { return o; }
  let A = h_sc[k]; let E = h_sc[k + 3u]; let T = h_sc[k + 1u]; let G = h_sc[k + 4u];
  o.q = q; o.R = vec2f(A.w, T.w); o.seed = E.y; o.kind = E.x; o.keel = G.w; o.dmg = G.z; o.c = A.xyz; o.T = T.xyz;
  o.id = k / 5u; o.on = 1.0; o.hgt = h_sc[k + 2u].w;
  return o;
}

fn bodyFrame(p: vec3f, part: f32) -> vec2f {
  let ax = abs(p.x);
  if (part > 0.75) { return vec2f(ax + 0.2 * p.z, p.z + p.y); }
  if (part > 0.25) { return vec2f(-p.y + 0.25 * p.z, p.z + ax); }
  return vec2f(p.z + 0.3 * p.y, p.y + 0.6 * ax);
}
fn trunkAt(z: f32) -> vec3f {
  let base = arrayLength(&h_ch) - ${PROF}u;
  let f = clamp((z + 11.0) / 27.0 * ${PROF}.0 - 0.5, 0.0, ${PROF - 1}.01);
  let i = u32(f); return mix(h_ch[base + i].xyz, h_ch[base + min(i + 1u, ${PROF - 1}u)].xyz, fract(f));
}

fn segAt(p: vec3f, a: vec3f, b: vec3f, top: vec3f, o: f32, g: f32) -> vec4f {
  let ab = b - a; let L = length(ab); let ax = ab / L; let u = dot(p - a, ax);
  let r = p - a - ax * u; let t = normalize(top - ax * dot(top, ax)); let sd = cross(ax, t);
  let an = atan2(dot(r, sd), dot(r, t));
  return vec4f(o + u, abs(an) / PI, g, an * g);
}
fn onBody(p: vec3f, part: f32) -> vec4f {
  let m = vec3f(abs(p.x), p.y, p.z);
  if (part > 0.75) {
    let a = vec3f(1.3, 0.85, -1.9); let b = vec3f(3.85, 0.9, -0.85); let c = vec3f(7.2, 0.85, -3.35);
    if (m.x < 3.85) { return segAt(m, a, b, vec3f(0, 1, -0.2), 0.0, 0.6); }
    return segAt(m, b, c, vec3f(0, 1, -0.2), 2.76, 0.55);
  }
  if (part > 0.25) {
    let a = vec3f(1.3, -0.2, 1.9); let b = vec3f(1.7, -2.4, 1.5); let c = vec3f(1.8, -4.0, 2.2);
    if (m.y > -2.4) { return segAt(m, a, b, vec3f(1, 0, -0.5), 0.0, 0.75); }
    return segAt(m, b, c, vec3f(0.8, 0, -0.8), 2.27, 0.55);
  }
  let P = trunkAt(p.z);
  let an = atan2(abs(p.x) / P.z, (p.y - P.x) / P.y);
  let g = 0.5 * (P.y + P.z);
  return vec4f(p.z, an / PI, g, an * g);
}

fn foldAt(p: vec3f, part: f32) -> vec2f {
  let sd = select(0.0, 31.0, p.x < 0.0); let F = bodyFrame(p, part);
  let pitch = 0.75;
  let w = F.x / pitch + 0.45 * sin(F.x * 1.7 + sd) + 1.3 * vn(vec3f(F.y * 0.5, F.x * 0.5, sd + 3.0)) + 0.8 * vn2(vec2f(F.x * 0.8, sd), 312u) + 0.15 * vn(vec3f(F.y * 1.6, F.x, sd + 8.0));
  let i = floor(w + 0.5);
  let grp = smoothstep(0.25, 0.55, vn2(vec2f(F.x * 0.45, F.y * 0.4 + sd), 314u));
  let on = smoothstep(0.42, 0.65, vn2(vec2f(F.y * 0.8, i * 5.3 + sd), 311u)) * (0.5 + 0.5 * r1(vec2i(i32(i), 3), 313u)) * (0.4 + 0.6 * grp);
  return vec2f(w, on);
}

fn markAt(B: vec4f, part: f32, side: f32, band: f32, jit: f32, soft: f32) -> vec2f {
  let limb = step(0.25, part);

  let tz = max(B.x - 3.0, 0.0);
  let pitch = mix(2.3 / (1.0 + 0.07 * tz), 1.5, limb);
  let along = mix((B.x + 8.0) / 2.3 + tz * tz * 0.0152, B.x / 1.5, limb);
  let sc = max(pitch / 2.2, 0.6);
  let q = vec2f(along * 2.2, B.w / sc);
  let warp = (fb2(q * vec2f(0.45, 0.55) + side, 401u, 2) - 0.5) * 2.0;
  let ph = along + 0.4 * (vn2(vec2f(along * 0.6, 3.0 + part * 7.0), 402u) - 0.5) - B.y * mix(0.4, 0.25, limb) + warp * 0.22;
  var d = -9.0; var str = 1.0;
  for (var k = -1; k <= 1; k++) {
    let i = floor(ph) + f32(k);
    let r = r4(vec2i(i32(i), i32(part * 4.0)), 403u); let r2 = r4(vec2i(i32(i), i32(part * 4.0) + 1), 405u);
    let c = i + 0.5 + (r.x - 0.5) * 0.4;
    let reach = mix(0.72 + 0.22 * r.y, 0.9, limb);
    let down = sat(B.y / reach);

    let wid = (0.25 + 0.14 * r.z) * (1.0 - 0.45 * down * down);
    let fork = step(0.6, r2.x) * smoothstep(0.5, 1.0, down) * 0.13;
    let x = abs(ph - c - (r2.y - 0.5) * 0.4 * down);
    var di = (wid - abs(x - fork)) * pitch;
    di = min(di, (reach - B.y) * B.z * 2.5);
    if (di > d) { d = di; str = 0.85 + 0.15 * r.w; }
  }
  let low = smoothstep(0.5, 0.9, B.y);

  let brk = fb2(q * 1.4 + side * 3.0, 404u, 2) - 0.5;
  d += ((band - 0.5) * 0.2 + brk * (0.35 + 0.8 * low)) * sc + jit * sc;
  let e = 0.025 + soft;

  let fade = 1.0 - 0.6 * smoothstep(0.45, 0.95, B.y);
  let dark = smoothstep(-e, e, d) * str * fade;
  let pale = smoothstep(-0.6 * sc - e, -0.1 * sc, d) * (1.0 - smoothstep(-e, e, d)) * fade * (1.0 - 0.5 * low);
  return vec2f(dark, pale);
}

fn headMark(p: vec3f, jit: f32, soft: f32) -> f32 {
  let m = vec3f(abs(p.x), p.y, p.z);
  let P = trunkAt(p.z);
  let v = sat((P.x + P.y - p.y) / (2.0 * P.y));
  let side = select(0.0, 11.0, p.x < 0.0);
  let q = vec2f(p.z, p.y - m.x * 0.6);
  let warp = (fb2(q * 1.4 + side, 431u, 2) - 0.5) * 1.6;

  let ph = (p.z + 11.5) / 1.15 - v * 0.6 + warp * 0.35;
  var d = -9.0;
  for (var k = -1; k <= 1; k++) {
    let i = floor(ph) + f32(k); let r = r4(vec2i(i32(i), 21), 432u);
    let reach = 0.55 + 0.4 * r.z; let down = sat(v / reach);
    var di = ((0.22 + 0.16 * r.x) * (1.0 - 0.5 * down * down) - abs(ph - i - 0.5 + (r.y - 0.5) * 0.35 - (r.w - 0.5) * 0.4 * down)) * 1.15;
    d = max(d, min(di, (reach - v) * 1.5));
  }
  d += (fb2(q * 3.5 + side, 433u, 2) - 0.5) * 0.2 + jit * 0.6;
  let e = 0.02 + soft;
  let dark = smoothstep(-e, e, d); let pale = smoothstep(-0.35 - e, -0.05, d) * (1.0 - dark);

  let eye = smoothstep(0.25, 0.5, length((m - vec3f(0.56, 1.22, -8.35)) * vec3f(0.7, 1.3, 1.0)));
  let lip = smoothstep(0.08, 0.28, abs(p.y - (0.62 - 0.1 * sat((-8.1 - p.z) / 2.6))));
  let lipK = mix(1.0, lip, smoothstep(-7.9, -8.3, p.z));
  let nose = smoothstep(-10.1, -9.4, p.z);
  let k = eye * lipK * nose * (1.0 - 0.5 * smoothstep(0.45, 1.0, v));
  return (0.45 * pale - 0.5 * dark + 0.06) * k;
}

fn platesAt(B: vec4f, part: f32, t: f32) -> vec4f {
  let limb = step(0.25, part);
  let tz = max(B.x - 3.0, 0.0);
  let len = mix(0.5 / (1.0 + 0.1 * tz), 0.42, limb);
  let along = mix((B.x + 8.0) / 0.5 + tz * tz * 0.1, B.x / 0.42, limb);
  //
  let wid = len * 0.72;
  let ang = select(B.y, B.w / B.z / PI, limb > 0.5) * PI;
  let arc = ang * mix(clamp(B.z, 0.5, 1.3), B.z, limb);
  let y = (arc - mix(0.28 * clamp(B.z, 0.5, 1.3), -0.5 * wid, limb)) / wid;
  let row = floor(y); let fy = y - row - 0.5;
  let rr_ = select(row, abs(row), limb > 0.5);
  let rows = mix(3.0, 2.0, limb);
  let rowsN = select(rows, 4.0, limb < 0.5 && B.x < 3.0);
  if (rr_ < 0.0 || rr_ >= rowsN) { return vec4f(0); }
  let x = along + row * 0.5; let i = floor(x); let fx = x - i - 0.5;
  let r = r4(vec2i(i32(i), i32(row) + i32(part * 8.0)), 420u);
  let keep = smoothstep(0.2, 0.4, vn2(vec2f(B.x * 0.6, row * 0.7 + part * 9.0), 421u) + 0.3 - 0.12 * rr_);
  let sz = (1.05 - 0.12 * rr_) * (0.9 + 0.12 * r.y);
  //
  let qx = (fx + (r.z - 0.5) * 0.08) / (0.48 * sz);
  let qy = (fy + (r.w - 0.5) * 0.08) / (0.38 * sz * (1.0 - 0.6 * sat(qx)));
  let aq = max(abs(vec2f(qx, qy)), vec2f(1e-4));
  let d = mix(length(aq), aq.x * 0.75 + aq.y * 0.75, 0.45) + 0.12 * (vn2(vec2f(qx, qy) * 2.5 + r.xy * 20.0, 422u) - 0.5);
  let aa = max(t / (wid * 0.4), 0.06);
  let cov = (1.0 - smoothstep(1.0 - aa, 1.0 + aa, d)) * keep;
  let keel = 1.0 - sat(abs(qy) * 1.5);
  //
  var ring = 0.0; let rgv = vis(0.03, t);
  if (rgv > 0.0 && cov > 0.0) {
    let rq = vec2f(qx, qy) + r.zw * 30.0;
    let wob = vn2(rq * 2.2, 423u) - 0.5; let gapm = smoothstep(0.4, 0.7, vn2(rq * 3.1 + 9.0, 424u));
    let ph = fract(d * 2.6 + wob * 0.9 + r.x);
    ring = (smoothstep(0.0, 0.25, ph) - smoothstep(0.25, 0.8, ph) - 0.4) * gapm * smoothstep(0.35, 0.7, d) * smoothstep(-0.5, 0.4, qx) * rgv * (1.0 - keel) * 2.0;
  }
  let hgt = cov * (0.35 + 0.25 * qx + 0.55 * keel * keel + 0.05 * ring) * smoothstep(1.05, 0.8, d);
  let halo = (1.0 - smoothstep(0.9, 1.25 + aa, d)) * keep * (1.0 - cov) * (0.3 + 0.7 * sat(qx + 0.3));
  return vec4f(hgt, cov, r.x, halo);
}

fn detail(pm: vec2f, texel: f32, part: u32) -> Detail {
  var o = detailInit();
  let at = g_q / 8.0; let uv = at / 4096.0;
  let mc = at * ${MAP / 4096}; let c0 = vec2i(floor(mc));
  let M = cellAt(c0); let cid = M.y & 0xffffu;
  if (cid == 0u) { return o; }
  let id = (cid - 1u) * 4u; let U = h_ch[id]; let V = h_ch[id + 1u]; let W = h_ch[id + 2u];
  let fb = mc - 0.5; let b0 = vec2i(floor(fb)); let fr = fb - floor(fb); var dep = 0.0; var ws = 0.0; var a1 = vec4f(0);
  var a2 = vec4f(0); var nn = vec3f(0);
  for (var j = 0; j < 4; j++) { let oo = vec2i(j & 1, j >> 1); let m = cellAt(b0 + oo);
    if ((m.y & 0xffffu) == cid) {
      let w = select(1.0 - fr.x, fr.x, oo.x == 1) * select(1.0 - fr.y, fr.y, oo.y == 1) + 1e-3;
      dep += bitcast<f32>(m.x) * w; a1 += unpack4x8unorm(m.z) * w; a2 += unpack4x8unorm(m.w) * w; ws += w;
      nn += octDec(vec2f(f32((m.y >> 16u) & 255u), f32((m.y >> 24u) & 255u)) / 127.5 - 1.0) * w; } }
  dep /= ws; a1 /= ws; a2 /= ws; let n = normalize(nn);
  let p = U.xyz * (at.x * U.w + V.w) + V.xyz * (at.y * U.w + W.w) + W.xyz * dep;
  let t = texel / ${(1 / (135.39 * 8)).toExponential(8)} * U.w / 8.0;
  let body = unpack4x8unorm(M.w).w;
  let band = a1.x; let wear = a1.y; let armr = a1.z; let belly = a1.w; let head = a2.x;
  let foldM = sat(a2.y + 0.5 * a2.z);
  let keep = (1.0 - smoothstep(0.0, 0.7, head)) * smoothstep(-7.9, -6.9, p.z + 20.0 * step(2.5, abs(p.x)));
  g_cavk = 0.15;
  let S = findScale(p, n, at, t < 0.03 && keep > 0.0);
  let sr = r4(vec2i(i32(S.id), 7), 11u); let sr2 = r4(vec2i(i32(S.id), 9), 12u);
  let R = max(0.5 * (S.R.x + S.R.y), 0.008);
  let sv = smoothstep(2.5, 7.0, R * 2.0 / t) * S.on;

  let perS = smoothstep(1.5, 3.0, R * 2.0 / t) * S.on;
  var clus = vec4f(0.5); var pc = mix(p, S.c, perS);
  let cv = (1.0 - perS) * vis(0.2, t);
  if (cv > 0.0) {
    let an = abs(n); var q2 = p.zy; if (an.y > an.x && an.y > an.z) { q2 = p.xz; } else if (an.z > an.x) { q2 = p.xy; }
    let off = dots(q2 / 0.22, 411u, 0.9) * 0.22 * cv; clus = mix(vec4f(0.5), r4(g_cc, 412u), cv);
    if (an.y > an.x && an.y > an.z) { pc -= vec3f(off.x, 0, off.y); } else if (an.z > an.x) { pc -= vec3f(off, 0); } else { pc -= vec3f(0, off.y, off.x); }
  }
  let jit = (sr.x - 0.5) * 0.18 * perS + (clus.x - 0.5) * 0.2;
  let farv = select(smoothstep(0.004, 0.022, t), 0.5, g_form);
  var hm = 0.0;
  if (keep < 1.0 && abs(p.x) < 2.5) { hm = headMark(pc, jit, t * 0.8) * (1.0 - keep) * mix(0.6, 1.1, farv); }
  if (keep <= 0.0) { o.color = vec3f(1.0 + hm); return o; }

  let lodA = max(log2(t / U.w), 0.0);
  let D0 = textureSampleLevel(h_D, sLin, uv, 0, max(lodA - 1.0, 0.0));
  let D1 = textureSampleLevel(h_D, sLin, uv, 1, max(lodA - 1.0, 0.0));
  let scar = D0.r; let mud = sat(D0.b * 1.9); let scuff = D0.a; let gloss = D1.g * 2.0 - 1.0;

  let trunk = 1.0 - step(0.25, body);

  let tailF = smoothstep(1.0, 3.0, p.z) * (1.0 - smoothstep(9.0, 13.0, p.z)) * trunk;
  let flankF = smoothstep(-4.0, -2.5, p.z) * (1.0 - smoothstep(1.0, 2.5, p.z)) * trunk * smoothstep(1.2, 0.2, p.y);
  let neckF = smoothstep(-2.0, -3.5, p.z) * trunk;
  let fm = sat(max(max(foldM * 1.4, mix(0.4, 0.4, farv)), max(max(0.2 * tailF, 0.75 * flankF), neckF))) * (1.0 - 0.35 * armr) * (1.0 - 0.85 * belly);
  let mk = (1.0 - 0.6 * scar) * (1.0 - 0.5 * belly);

  var h = 0.0; var tone = 1.0; var sheen = 0.0; var prof = 0.0;
  if (fm > 0.03) {
    let Fp = foldAt(p, body); let dp = abs(Fp.x - floor(Fp.x + 0.5));
    let fk = Fp.y * fm * vis(0.25, t);
    prof = (sqrt(smoothstep(0.0, 0.5, dp)) - 0.7) * fk;
    let vw = max(0.1, t * 1.3 / 0.6);
    let val = exp(-dp * dp / (vw * vw)) * sqrt(0.1 / vw) * fk;
    h += prof * mix(0.05, 0.1, farv) - val * 0.02 * farv;
    tone *= 1.0 + mix(0.28, 0.65, farv) * prof - 0.3 * val * farv + 0.04 * fk * farv;
    sheen += prof * 0.6;
  }

  let side = select(0.0, 17.0, p.x < 0.0);
  var Bc = vec4f(0); var Bp = vec4f(0);
  for (var i = 0; i < 2; i++) {
    let B_ = onBody(select(pc, p, i == 1), body); if (i == 0) { Bc = B_; } else { Bp = B_; }
  }
  let C = markAt(Bc, body, side, band, jit, t * 0.8);
  let dark = C.x; let pale = C.y;
  let ck = mk * mix(0.6, 1.1, farv);
  tone *= 1.0 + ck * (0.46 * pale - 0.5 * dark + mix(0.1, 0.055, smoothstep(0.02, 0.035, t)));
  sheen += ck * (0.25 * dark - 0.1 * pale);

  let pv = vis(0.2, t) * (1.0 - belly) * (1.0 - 0.6 * scar) * select(1.0, smoothstep(7.4, 6.8, abs(p.x)), body > 0.75) * select(1.0, smoothstep(-3.9, -3.4, p.y) * smoothstep(-0.2, -0.8, p.y), body > 0.25 && body < 0.75);
  var plate = 0.0;
  if (pv > 0.0) {
    let Pl = platesAt(Bp, body, t);
    plate = Pl.y * pv;
    let pk = pv * mix(0.75, 1.15, farv);
    h += Pl.x * mix(0.03, 0.09, farv) * pk;
    tone *= 1.0 + pk * (Pl.y * (0.25 + 0.8 * (Pl.x - 0.5) + 0.2 * (Pl.z - 0.5)) - 0.5 * Pl.w);
    sheen += plate * 0.4 - Pl.w * pv * 0.4;
  }

  if (S.on == 0.0) {

    let gs = 0.03; let gv = vis(gs, t) * (1.0 - plate);
    if (gv > 0.0) {
      let an = abs(n); var q2 = p.zy;
      if (an.y > an.x && an.y > an.z) { q2 = p.xz; } else if (an.z > an.x) { q2 = p.xy; }
      let c = cells(q2 / gs, 91u, 0.8); let d = sqrt(sat(c.x * 3.0));
      h += (d - 0.65) * 0.004 * gv; tone *= 1.0 + (d - 0.65) * 0.4 * gv; sheen += (d - 0.6) * 0.5 * gv;
    }
    o.height = h * keep; o.color = vec3f(mix(1.0, tone, keep) + hm); g_aux = clamp(sheen, -1.0, 1.0) * keep;
    return o;
  }
  let zWear = smoothstep(0.45, 0.7, vn(S.c * 1.1 + 17.0) + 0.3 * wear + 0.15 * armr);
  tone *= 1.0 + 0.12 * mk * (sr.z - 0.5) * sv * (1.0 - 0.6 * farv);
  sheen += mk * ((sr.w - 0.5) * 0.25 * sv + 0.15 * zWear - 0.08);
  if (sv <= 0.0) {
    o.height = h * keep; o.color = vec3f(mix(1.0, tone, keep) + hm); g_aux = clamp(sheen, -1.0, 1.0) * keep; return o; }

    let ventral = step(1.5, S.kind) * step(S.kind, 2.5);

  var part_ = 0.0;
  if (fm > 0.05 && S.ost == 0.0) {
    let F1 = foldAt(S.c, body); let F2 = foldAt(S.c2, body);
    let i1 = floor(F1.x + 0.5);
    part_ = select(0.0, 1.0, (F1.x - i1) * (F2.x - i1) < 0.0) * max(F1.y, F2.y) * fm;
  }

  let energy = 0.65 + 0.6 * smoothstep(0.3, 0.7, vn(S.c * 0.9 + 300.0));
  let amp = clamp(R * 0.11, 0.0025, 0.011) * (0.75 + 0.5 * sr.x) * energy;
  let k = sv * mix(1.0, 0.4, farv) * (1.0 - 0.6 * scar) * (1.0 - 0.6 * mud) * (1.0 - 0.4 * step(0.5, S.dmg)) * (1.0 - 0.85 * plate);
  let aa = max(t / R, 0.03);

  var sh = 0.0; var tn = 0.0; var sn = 0.0;
  if (S.lap > 0.5) {

    let fw = sat((S.q.x + 0.6) / 2.0);
    var lip = S.lip;
    if (sr2.x > 0.94 - 0.06 * zWear) {
      let an = atan2(S.q.y, S.q.x) - (sr2.y - 0.5) * 1.2; lip -= sat(1.0 - abs(an) / 0.3) * 0.15;
    }
    let edgeW = max(0.07, aa * 1.2);
    let bev = smoothstep(0.0, edgeW, lip);
    let kl = sat(S.keel * 1.2 + 0.45 * step(0.3, sr2.z)) * (1.0 - ventral);
    let keel = pow(sat(1.0 - abs(S.q.y) / max(0.35, aa * 2.0)), 1.6) * kl * smoothstep(0.1, 0.8, fw);
    let across = 1.0 - 0.25 * sat(S.q.y * S.q.y);
    sh = bev * ((0.25 + 0.75 * fw) * across + 0.4 * keel + 0.1 * (sr2.w - 0.5) * S.q.y);

    let uw = 0.3 + 0.25 * part_;
    let under = 1.0 - smoothstep(0.0, max(uw, aa * 2.0), S.under);
    sh -= 0.25 * under;

    var gl = 0.0; var fine_ = 0.0;
    let rsp = clamp(R * 0.2, 0.012, 0.026); let rv = vis(rsp * 1.3, t);
    if (rv > 0.0) {
      let m2 = S.q * S.R; let o2 = sr.xy * 50.0;
      let und = vn2(m2 / (R * 0.55) + o2, 461u) - 0.5;
      let brk = vn2(m2 / (R * 0.3) + o2.yx, 462u);
      let ph = fract(lip * R / rsp + und * 1.4 + sr.z);
      let arc = smoothstep(0.0, 0.3, ph) - smoothstep(0.3, 0.85, ph) - 0.42;
      gl = arc * smoothstep(0.35, 0.62, brk) * smoothstep(0.04, 0.12, lip) * (1.0 - smoothstep(0.25, 0.55, lip)) * smoothstep(0.3, 0.75, fw) * rv * (0.6 + 1.2 * sr2.y);
      sh += 0.09 * gl + 0.16 * und * rv * bev;
      let ssp = clamp(R * 0.14, 0.007, 0.014); let fv = vis(ssp, t);
      if (fv > 0.0) {
        let fan = (m2.y / (0.75 + 0.4 * fw) + und * R * 0.25) / ssp;
        let fi = floor(fan); let seg = m2.x / (ssp * 3.5) + r1(vec2i(i32(fi), i32(S.id)), 452u) * 7.0;
        let fr_ = r4(vec2i(i32(fi) * 31 + i32(floor(seg)), i32(S.id)), 453u);
        let along_ = sin(fract(seg) * PI);
        let st = (0.5 - abs(fract(fan) - 0.5 - 0.3 * (fr_.z - 0.5)) * 2.0) * along_ * along_ * step(0.45, fr_.x) * (0.5 + fr_.y);
        fine_ = st * smoothstep(0.2, 0.7, fw) * fv * (0.3 + 0.9 * sr2.w) * bev;

        let pit = dots(m2 / 0.009 + o2, 465u, 0.8);
        let pv_ = (1.0 - smoothstep(0.1, 0.35, length(pit))) * step(0.72, g_id.x) * vis(0.006, t);
        sh += (0.07 * fine_ - 0.12 * pv_) * bev; fine_ -= 1.5 * pv_ * bev;
      }
      gl += 0.5 * und * rv;
    }

    let worn = smoothstep(0.55, 0.95, fw + 0.2 * (sr.w - 0.5)) * zWear * (1.0 - under);
    let rimL = (1.0 - smoothstep(0.05, 0.3, lip)) * smoothstep(0.3, 0.8, fw);
    tn = (0.26 * (fw - 0.45) + 0.2 * rimL + 0.14 * keel - 0.5 * under - 0.12 * (1.0 - bev) + 0.06) * energy + 0.12 * gl + 0.1 * fine_ + 0.1 * worn;
    tn -= 0.2 * part_ * under;
    sn = mix(0.1 + 0.35 * fw + 0.1 * keel, -0.5, under);
  } else {

    let em = S.e * 0.5;
    let onS = smoothstep(0.05 - aa, 0.05 + aa, em);
    let inner = sat(em / 0.5);
    let fw = sat(S.q.x * 0.5 + 0.5);
    let keel = pow(sat(1.0 - abs(S.q.y) / 0.5), 1.5) * S.ost;
    sh = smoothstep(0.0, 0.2, em) * (0.5 + 0.3 * inner + 0.2 * fw) + 0.35 * keel * onS;
    tn = mix(-0.25, 0.1 + 0.1 * keel + 0.08 * (fw - 0.5), onS) * energy;
    sn = mix(-0.5, 0.3, onS);
    let gv2 = vis(0.012, t) * onS;
    if (gv2 > 0.0) {
      let m2 = S.q * S.R + sr.xy * 9.0;
      let und = vn2(m2 / 0.03, 463u) - 0.5; let ph = fract(em * R / 0.02 + und * 1.5 + sr.z);
      let g2 = ((smoothstep(0.0, 0.3, ph) - smoothstep(0.3, 0.85, ph) - 0.42) * smoothstep(0.45, 0.7, vn2(m2 / 0.018, 464u)) * (1.0 - smoothstep(0.15, 0.4, em)) * 1.2 + und) * gv2;
      sh += 0.09 * g2; tn += 0.12 * g2; }
  }
  h += (sh - 0.55) * amp * k - part_ * 0.006 * sv * sat(-tn * 3.0);
  tone *= 1.0 + k * tn;
  sheen = mix(sheen, sn + sheen * 0.6 + 0.15 * gloss - 0.3 * scuff, k);

  o.height = h * keep; o.color = vec3f(mix(1.0, tone, keep) + hm); g_aux = clamp(sheen, -1.0, 1.0) * keep;
  return o;
}`;
