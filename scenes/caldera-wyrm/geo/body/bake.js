import { SHARED } from './shared.js';

export const RES = 2560,
  MIPS = 6;
export const HLO = -0.08,
  HHI = 0.24,
  SMAX = 3.0;
const f = (v) => (+v).toFixed(5);
const v3 = (a) => `vec3f(${a.map(f).join(',')})`;

export const ENC = /* wgsl */ `
fn gb_dec(x: f32) -> f32 { return ${f(HLO)} + x * ${f(HHI - HLO)}; }
fn gb_enc(h: f32) -> f32 { return sat((h - ${f(HLO)}) / ${f(HHI - HLO)}); }`;

const NOISE = /* wgsl */ `
fn vh(i: vec3i) -> f32 {
  let q = vec3u(i + 4096);
  return f32(pcg((q.x * 1597334677u) ^ (q.y * 3812015801u) ^ (q.z * 2798796415u)) >> 8u) / 16777216.0;
}
fn vn(p: vec3f) -> f32 { let i = vec3i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(vh(i), vh(i + vec3i(1,0,0)), u.x), mix(vh(i + vec3i(0,1,0)), vh(i + vec3i(1,1,0)), u.x), u.y),
             mix(mix(vh(i + vec3i(0,0,1)), vh(i + vec3i(1,0,1)), u.x), mix(vh(i + vec3i(0,1,1)), vh(i + vec3i(1,1,1)), u.x), u.y), u.z); }
fn fbm3(p: vec3f) -> f32 { return vn(p) * 0.55 + vn(p.yzx * 2.07 + 3.1) * 0.3 + vn(p.zxy * 4.3 + 7.7) * 0.15; }
`;

export const GAIN = { fold: 0.06, row: 0.09, scute: 0.025, plate: 0.42, scale: 0.2, belly: 0.07, lap: 1 };

export const ALONE = { lap: 0, row: 0.08, plate: 0.35 };

const FIELD = (B, K, shared) =>
  NOISE +
  '@in ro h_ch: array<vec4f>;\n' +
  shared +
  /* wgsl */ `
@in ro c_cor: array<f32>; @in ro c_bin: array<u32>; @in ro c_rect: array<vec4f>;
@in ro c_v: array<vec4f>; @in ro c_sc: array<vec4f>; @in ro c_cells: array<u32>; @in ro c_m: array<vec4f>;
const LO = ${v3(B.lo)}; const DIM = vec3i(${B.dim.join(',')});
struct O { @builtin(position) pos: vec4f, @location(0) bw: vec3f, @location(1) @interpolate(flat) id: vec4u };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> O {
  let t = vi / 3u; let k = vi % 3u; let info = c_bin[t];
  var o: O; let x = c_cor[vi * 3u]; let y = c_cor[vi * 3u + 1u];
  o.pos = vec4f(x / ${f(B.A.size)} * 2.0 - 1.0, 1.0 - y / ${f(B.A.size)} * 2.0, 0.9 - 0.2 * f32(info & 3u), 1.0);
  o.bw = vec3f(f32(k == 0u), f32(k == 1u), f32(k == 2u));
  o.id = vec4u(bitcast<u32>(c_cor[t * 9u + 2u]), bitcast<u32>(c_cor[t * 9u + 5u]), bitcast<u32>(c_cor[t * 9u + 8u]), info >> 2u);
  return o;
}
fn fetch(ids: vec3u, bw: vec3f, k: u32) -> vec4f {
  return c_v[ids.x * 10u + k] * bw.x + c_v[ids.y * 10u + k] * bw.y + c_v[ids.z * 10u + k] * bw.z;
}
fn mfetch(ids: vec3u, bw: vec3f, k: u32) -> vec4f {
  return c_m[ids.x * 2u + k] * bw.x + c_m[ids.y * 2u + k] * bw.y + c_m[ids.z * 2u + k] * bw.z;
}

fn scute(q: vec2f, d: f32, wall: f32) -> vec4f {
  let w = sat((1.0 - d) / wall);
  let fw = sat(q.x * 0.5 + 0.5);
  let ay = abs(q.y);
  let facet = sat(1.0 - ay);
  let keel = sat(1.0 - ay / 0.5);
  let rise = 0.45 + 0.55 * smoothstep(0.0, 0.8, fw);
  let h = w * (0.35 + 0.15 * fw + 0.2 * facet + 0.8 * keel * rise);
  let cov = sat((1.0 - d) / (wall * 0.6));

  let lip = (1.0 - sat((1.0 - d - wall) / 0.2)) * smoothstep(0.3, 0.9, fw);
  let tone = cov * (0.6 + 0.1 * fw + 0.4 * sat(1.0 - ay / 0.3) * rise + 0.25 * lip);
  let halo = (1.0 - cov) * (1.0 - smoothstep(1.0, 1.2, d)) * (0.5 + 0.5 * fw);
  return vec4f(h, cov, tone - 0.4 * halo, keel * rise);
}

fn tailFrame(B: vec4f) -> vec4f {
  let tz = max(B.x - 2.6, 0.0);
  let along = tz / 0.75 + tz * tz * 0.07;
  let y = (B.y * PI - 0.35) / 0.4;
  let row = floor(y);
  if (row < 0.0 || row > 3.0) { return vec4f(0, 0, 9, 0); }
  let x = along + 0.5 * (row % 2.0); let i = floor(x);
  let r = r4(vec2i(i32(i), i32(row)), 520u);
  let sz = (1.0 - 0.08 * row) * (0.94 + 0.1 * r.x);
  let qx = (x - i - 0.5) / (0.45 * sz);
  let qy = (y - row - 0.5) / (0.43 * sz * (1.0 - 0.35 * sat(qx)));
  let a = abs(vec2f(qx, qy));
  return vec4f(qx, qy, max(max(a.x, a.y), (a.x + a.y) * 0.66), smoothstep(2.6, 3.2, B.x) * (1.0 - smoothstep(11.0, 12.5, B.x)));
}

fn foldOf(p: vec3f, body: f32, fm: f32, armr: f32, Bp: vec4f) -> vec2f {
  let Fp = foldAt(p, body);

  let fi = floor(Fp.x + 0.5); let d = Fp.x - fi;
  let r = r4(vec2i(i32(fi), i32(body * 4.0)), 77u);
  let pick = step(0.5, r.x) * (0.8 + 0.4 * r.y);

  let limb = step(0.25, body);
  let low = mix(smoothstep(0.15, 0.4, Bp.y) * (1.0 - 0.8 * smoothstep(1.0, 3.0, p.z)) * (1.0 - smoothstep(0.7, 0.85, Bp.y)), 0.6, limb);
  let fk = smoothstep(0.03, 0.45, Fp.y) * sat(fm * 1.5) * pick * low * (1.0 - 0.4 * armr);
  let wid = 0.42 + 0.08 * r.z;

  let u = sat(-d / wid);
  let roll = smoothstep(0.0, 0.45, u) * (1.0 - smoothstep(0.45, 1.0, u));
  let back = 0.3 * smoothstep(0.0, 0.22, d) * (1.0 - smoothstep(0.22, 0.48, d));
  let cut = exp(-d * d / 0.006);
  let g = clamp(Bp.z * 1.1, 0.6, 1.2);
  return vec2f((roll + back - 0.15 * cut - 0.15) * fk * ${f(K.fold)} * g, (0.3 * roll - 0.2 * cut) * fk);
}

var<private> g_cov: f32;
fn relief(ids: vec3u, bw: vec3f) -> vec4f {
  let M0 = mfetch(ids, bw, 0u); let M1 = mfetch(ids, bw, 1u);
  let keep = M0.x;
  g_cov = 0.0;
  if (keep <= 0.002) { return vec4f(0); }
  let v0 = fetch(ids, bw, 0u); let v1 = fetch(ids, bw, 1u); let v4 = fetch(ids, bw, 4u);
  let p = v0.xyz; let n = normalize(v1.xyz);
  let girth = v4.y; let armr = v4.z; let belly = v4.w;
  let foldM = M0.y; let energy = M0.z; let room = M0.w;
  let t = 0.012;
  let body = select(select(0.0, 0.5, M1.w > 0.5), 1.0, M1.z > 0.5);
  let trunk = 1.0 - step(0.25, body);
  let seam = 1.0 - smoothstep(0.15, 0.5, abs(max(M1.z, M1.w) - 0.5));

  let cI = clamp(vec3i(floor((p - LO) / 0.12)), vec3i(0), DIM - 1);
  let ci = u32(cI.x + cI.y * DIM.x + cI.z * DIM.x * DIM.y); let base = u32(DIM.x * DIM.y * DIM.z + 1);
  let c0 = c_cells[ci]; let c1 = c_cells[ci + 1u];
  let jw = (vec3f(vn(p * 7.0), vn(p * 7.0 + 7.0), vn(p * 7.0 + 13.0)) - 0.5) * (0.2 / 7.0);
  var d1 = 9.0; var d2 = 9.0; var k1 = 0u; var q1 = vec2f(0); var ost = vec4f(0); var oamp = 0.0;
  var best = -1e9; var kb = 0u; var qb = vec2f(0); var rb = 9.0; var found = false;
  for (var it = 0u; it < 160u; it++) {
    if (c0 + it >= c1) { break; }
    let k = c_cells[base + c0 + it] * 5u;
    let A = c_sc[k]; let T = c_sc[k + 1u]; let N = c_sc[k + 2u];
    var d = p - A.xyz; let lim = max(A.w, T.w);
    if (dot(d, d) > lim * lim * 4.0 + 0.003 || dot(N.xyz, n) < -0.2) { continue; }
    let hz = abs(dot(d, N.xyz)); if (hz > 0.8 * lim + 0.04) { continue; }
    let E = c_sc[k + 3u];
    if (E.x > 2.5 && E.x < 3.5) {
      if (N.w <= 0.002) { continue; }
      let qq = vec2f(dot(d, T.xyz) / A.w, dot(d, cross(N.xyz, T.xyz)) / T.w);
      let wob = 1.0 + 0.06 * sin(qq.x * 3.3 + E.y * 40.0 + qq.y * 2.1) * cos(qq.y * 3.7 + E.y * 17.0);
      let q = vec2f(qq.x, qq.y * (1.0 + 0.3 * max(qq.x, 0.0))); let a = max(abs(q), vec2f(1e-4));
      let r = pow(pow(a.x, 2.3) + pow(a.y, 2.3), 1.0 / 2.3) * wob;
      if (r >= 1.0) { continue; }
      let R = 0.5 * (A.w + T.w);
      let s = scute(q, r, max(0.2, 0.015 / R));
      let amp = ${f(K.scute)} * clamp(R / 0.06, 0.5, 1.3);
      if (s.x * amp > ost.x * oamp) { ost = s; oamp = amp; }
      continue;
    }
    d += jw * (select(1.0, 0.3, E.x == 2.0) + select(0.0, 0.2, E.x == 5.0));
    let q = vec2f(dot(d, T.xyz) / A.w, dot(d, cross(N.xyz, T.xyz)) / T.w);
    let boxy = E.x == 2.0 || E.x == 5.0;
    let aq = max(abs(q), vec2f(1e-4)); var dd = length(q);
    if (boxy) { let a4 = aq * aq * aq * aq; dd = sqrt(sqrt(a4.x + a4.y)) * 0.95; }
    else if (E.x < 1.5) { dd = mix(dd, sqrt(sqrt(dot(aq * aq, aq * aq))), 0.55 * E.x); }
    dd = dd * (0.5 * (A.w + T.w)) + 0.5 * hz * hz / (lim + 0.05);
    if (dd < d1) { d2 = d1; d1 = dd; k1 = k; q1 = q; } else if (dd < d2) { d2 = dd; }
    let ord = q.x + 0.15 * E.y;
    if (${K.lap ? 'true' : 'false'} && (E.x < 2.5 || E.x > 4.5) && ord > best) {
      let r = lapShape(q, select(sat(E.x) * 0.6, 1.0, boxy));
      if (r < 1.0) { best = ord; kb = k; qb = q; rb = r; found = true; }
    }
  }
  var under_ = 0.0;
  if (found) {
    for (var it = 0u; it < 160u; it++) {
      if (c0 + it >= c1) { break; }
      let k = c_cells[base + c0 + it] * 5u; if (k == kb) { continue; }
      let A = c_sc[k]; let T = c_sc[k + 1u]; let N = c_sc[k + 2u];
      var d = p - A.xyz; let lim = max(A.w, T.w);
      if (dot(d, d) > lim * lim * 4.0 + 0.003 || dot(N.xyz, n) < -0.2) { continue; }
      let hz = abs(dot(d, N.xyz)); if (hz > 0.8 * lim + 0.04) { continue; }
      let E = c_sc[k + 3u];
      if (!(E.x < 2.5 || E.x > 4.5)) { continue; }
      d += jw * (select(1.0, 0.3, E.x == 2.0) + select(0.0, 0.2, E.x == 5.0));
      let q = vec2f(dot(d, T.xyz) / A.w, dot(d, cross(N.xyz, T.xyz)) / T.w);
      if (q.x + 0.15 * E.y <= best) { continue; }
      let boxy = E.x == 2.0 || E.x == 5.0;
      let r = lapShape(q, select(sat(E.x) * 0.6, 1.0, boxy));
      under_ = max(under_, (1.0 - smoothstep(1.0, 1.35, r)) * smoothstep(-0.2, 0.6, q.x));
    }
  }
  var plate = 0.0; var fine = 0.0; var tone = 0.0; var pc = p;
  if (d1 < 1.0) {
    let k = select(k1, kb, found); let q = select(q1, qb, found);
    let A = c_sc[k]; let T = c_sc[k + 1u]; let E = c_sc[k + 3u]; let G = c_sc[k + 4u];
    let R = max(0.5 * (A.w + T.w), 0.01);
    let vent = step(1.5, E.x) * step(E.x, 2.5);
    let sr = r4(vec2i(i32(k / 5u), 7), 11u); let sr2 = r4(vec2i(i32(k / 5u), 9), 12u);
    var sh = 0.0; var tn = 0.0;
    if (found) {

      let fw = sat((q.x + 0.5) / 1.8); let lip = 1.0 - rb;
      let bev = sat(lip / max(0.1, 0.016 / R));
      let kl = sat(G.w * 1.2 + 0.45 * step(0.3, sr2.z)) * (1.0 - vent);
      let keel = pow(sat(1.0 - abs(q.y) / 0.35), 1.6) * kl * smoothstep(0.1, 0.8, fw);
      sh = bev * ((0.1 + 0.9 * fw * (0.6 + 0.4 * fw)) * (1.0 - 0.2 * sat(q.y * q.y)) + 0.35 * keel + 0.06 * (sr2.w - 0.5) * q.y) * (1.0 - 0.5 * under_);
      let rimL = (1.0 - smoothstep(0.1, 0.32, lip)) * smoothstep(0.35, 0.8, fw) * (1.0 - under_);
      tn = 0.35 * (fw - 0.2) + 0.55 * rimL + 0.15 * keel - 0.45 * under_;
    } else {

      let e = min((min(d2, R * 1.3 + d1) - d1) / R, max(1.75 - d1 / R, 0.0) * 1.5);
      let fw = sat(q.x * 0.75 + 0.5); let y = clamp(q.y * 1.3, -1.0, 1.0);
      let shield = select(sat(E.x), 1.0, E.x > 1.5);
      let bev = sat((e - 0.03) / mix(0.35, 0.18, fw));
      let keel = sat(1.0 - abs(y) / 0.55) * sat(G.w) * (0.35 + 0.9 * fw);
      let pl = bev * ((0.35 + 0.65 * fw) * (1.0 - 0.15 * y * y) + 0.5 * keel);
      let qd = length(q);
      sh = mix(0.8 * sqrt(sat(1.0 - qd * qd / 1.25)) * smoothstep(0.0, 0.3, e), pl, shield);
      tn = 0.4 * (sh - 0.5);
    }
    sh *= 1.0 - 0.7 * step(2.5, G.z) - 0.3 * step(0.5, G.z) * step(G.z, 2.5);
    let big = smoothstep(0.03, 0.06, R);

    let lift = smoothstep(0.04, 0.075, R) * (1.0 - smoothstep(1.5, 3.0, A.z)) * (1.0 - vent);
    let en = 0.8 + 0.4 * smoothstep(0.3, 0.7, vn(A.xyz * 0.9 + 300.0));
    let vary = (0.85 + 0.3 * sr.x) * en * mix(0.9, 1.1, energy);
    plate = (sh - 0.25) * min(R, 0.12) * ${f(K.plate)} * big * vary * (1.0 + 0.5 * lift);
    fine = (sh - 0.45) * min(R, 0.06) * ${f(K.scale)} * (1.0 - 0.6 * big) * vary;
    tone = tn * mix(0.5, 1.0, big) * (1.0 + 0.3 * lift);

    pc = mix(p, A.xyz, 0.6);
  }
  plate = mix(plate, ost.x * oamp, ost.y); fine *= 1.0 - ost.y; tone = mix(tone, ost.z * 0.4, ost.y);

  var seg = 1.0 - seam;
  if (body > 0.75) { seg *= smoothstep(0.0, 0.3, abs(abs(p.x) - 3.85)); } else if (body > 0.25) { seg *= smoothstep(0.0, 0.3, abs(p.y + 2.4)); }
  let Bp = onBody(p, body);
  var broad = 0.0;
  let fm = foldMask(p, body, foldM, armr, belly, t) * M1.y;
  if (fm > 0.02) {
    let F0 = foldOf(p, body, fm, armr, Bp); let F1 = foldOf(pc, body, fm, armr, Bp);
    broad = F0.x * seg; tone += F1.y * seg;
  }

  let pv = plateMask(p, body, belly, t) * seg * mix(0.7, smoothstep(-3.0, -2.0, p.z), trunk);
  if (pv > 0.0) {
    var F = plateFrame(Bp, body, 0.01);
    if (trunk > 0.5 && p.z > 2.6) { F = tailFrame(Bp); }
    if (F.w > 0.0 && F.z < 1.6) {
      let on = smoothstep(0.2, 0.5, F.w) * pv;
      let d = F.z;
      let s = scute(F.xy, d, 0.16);
      let g = clamp(Bp.z * 1.2, 0.6, 1.3);
      g_cov = s.y * on;
      plate = mix(plate, s.x * ${f(K.row)} * g, g_cov);
      fine *= 1.0 - g_cov; broad *= 1.0 - 0.7 * g_cov;
      tone = mix(tone, 0.0, g_cov) + s.z * on;
    }
  }

  let under = max(smoothstep(0.15, 0.7, belly), smoothstep(0.5, 0.75, Bp.y)) * trunk * seg * (1.0 - 0.75 * smoothstep(2.0, 4.0, p.z));
  if (under > 0.01) {
    let gz = clamp(Bp.z, 0.3, 1.5); let zc = p.z;
    let arc = (1.0 - Bp.y) * gz * 3.0; let sx = select(-arc, arc, p.x > 0.0);

    let bow = arc * arc * (0.25 + 0.2 * sin(zc * 0.9 + 1.0));
    let lean = sx * 0.22 * sin(zc * 1.1 + 2.0);
    let x = zc - bow + lean + 0.08 * (vn(p * 1.5) - 0.5);

    let cell = 0.45; let ci0 = floor(x / cell);
    var hb = 0.0; var tb = 0.0;
    for (var j = -1; j <= 1; j++) {
      let id = ci0 + f32(j); let r = r4(vec2i(i32(id), 5), 611u); let r2 = r4(vec2i(i32(id), 6), 612u);
      let grp = smoothstep(0.3, 0.55, vn2(vec2f(id * 0.6, 3.0), 613u));
      if (r.x > 0.5 + 0.5 * grp) { continue; }
      let c = (id + 0.1 + 0.8 * r.y) * cell; let wd = 0.12 + 0.25 * r.z;
      let u = (x - c) / wd;
      if (abs(u) >= 1.0) { continue; }

      let prof = select(1.0 - smoothstep(0.0, 1.0, -u), 1.0 - smoothstep(0.0, 0.6, u), u > 0.0);
      let reach = (0.6 + 1.0 * gz) * (0.4 + 0.8 * r.w);
      let off = (r2.x - 0.5) * 0.8;
      let side = 1.0 - smoothstep(reach * 0.45, reach, abs(sx - off) + 0.2 * (vn(p * 2.5) - 0.5));
      let a = prof * side * (0.55 + 0.7 * r2.y);
      hb = max(hb, a); tb = max(tb, a);
    }
    broad += (hb - 0.2) * ${f(K.belly)} * (0.5 + 0.5 * gz) * under;
    tone += (0.6 * tb - 0.2) * under;
    plate *= 1.0 - 0.5 * under;
  }
  var o = vec3f(broad, plate, fine) * keep;

  o = vec3f(o.x * mix(0.6, 1.0, room), select(o.y, o.y * room, o.y > 0.0), o.z);
  g_cov *= keep;
  return vec4f(o, tone * keep);
}
struct G2 { @location(0) a: vec4f, @location(1) b: vec4f };
@fragment fn fs(i: O) -> G2 {
  let r = c_rect[i.id.w * 2u] * ${f(RES / B.A.size)};
  if (any(i.pos.xy < r.xy) || any(i.pos.xy > r.zw)) { discard; }
  let o = relief(i.id.xyz, i.bw);
  return G2(vec4f(o.xyz, f32(i.id.w) + 1.0), vec4f(clamp(o.w, -2.0, 2.0) * 0.25 + 0.5, g_cov, 0, 0));
}`;

const RESOLVE =
  ENC +
  /* wgsl */ `
@in tex src; @in tex src2; @in ro c_rect: array<vec4f>;
@out tex oS: rgba8unorm; @out tex oH: rgba8unorm;
var<private> ID: f32; var<private> H0: vec3f;
fn at(px: vec2i) -> vec3f {
  let s = textureLoad(src, clamp(px, vec2i(0), vec2i(${RES - 1})), 0); return select(H0, s.xyz, s.w == ID);
}
fn tot(h: vec3f) -> f32 { return h.y + h.z; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let px = vec2i(g.xy); let s = textureLoad(src, px, 0);
  if (s.w < 0.5) { textureStore(oS, px, vec4f(0)); textureStore(oH, px, vec4f(0)); return; }
  ID = s.w; H0 = s.xyz;
  let X = textureLoad(src2, px, 0);
  let tx = c_rect[u32(s.w - 0.5) * 2u + 1u].x * ${f(4096 / RES)};
  let h = tot(H0);
  let gx = (at(px + vec2i(1, 0)) - at(px - vec2i(1, 0))) / (2.0 * tx);
  let gy = (at(px + vec2i(0, 1)) - at(px - vec2i(0, 1))) / (2.0 * tx);

  var c1 = 0.0;
  let r1 = clamp(0.025 / tx, 1.5, 5.0);
  for (var j = 0; j < 8; j++) {
    let a = f32(j) * 0.785398; c1 += tot(at(px + vec2i(round(vec2f(cos(a), sin(a)) * r1)))) - h;
  }
  let cav = clamp(-(c1 / (8.0 * r1 * tx)) * 1.6, -1.0, 0.5);
  let tone = clamp((X.x - 0.5) * 4.0 + 0.35 * cav * (1.0 - X.y), -1.0, 1.0);
  let sb = clamp(-vec2f(gx.x, gy.x) / ${f(SMAX)}, vec2f(-1), vec2f(1));
  let sf = clamp(-vec2f(gx.y + gx.z, gy.y + gy.z) / ${f(SMAX)}, vec2f(-1), vec2f(1));
  textureStore(oS, px, vec4f(sb, sf) * 0.5 + 0.5);

  textureStore(oH, px, vec4f(gb_enc(H0.x), gb_enc(H0.y), tone * 0.5 + 0.5, 0.04 + 0.46 * sat(X.y)));
}`;

const FILL = /* wgsl */ `
@in tex iS; @in tex iH; @out tex oS: rgba8unorm; @out tex oH: rgba8unorm; @in uniform u: vec4f;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let px = vec2i(g.xy); var s = textureLoad(iS, px, 0); var h = textureLoad(iH, px, 0);
  if (h.w <= 0.0) {
    var a = vec4f(0); var b = vec4f(0); var w = 0.0;
    for (var j = 0; j < 8; j++) {
      let an = f32(j) * 0.785398; let q = clamp(px + vec2i(round(vec2f(cos(an), sin(an)) * u.x)), vec2i(0), vec2i(${RES - 1}));
      let m = textureLoad(iH, q, 0); if (m.w > 0.0) { a += textureLoad(iS, q, 0); b += m; w += 1.0; } }
    if (w > 0.0) { s = a / w; h = b / w; } else if (u.y > 0.0) { s = vec4f(0.5); h = vec4f(u.zz, 0.5, 0.04); }
  }
  textureStore(oS, px, s); textureStore(oH, px, h);
}`;
const MIP = /* wgsl */ `
@in tex iS; @in tex iH; @out tex oS: rgba8unorm; @out tex oH: rgba8unorm;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {
  let px = vec2i(g.xy); var s = vec4f(0); var h = vec4f(0);
  for (var j = 0; j < 4; j++) {
    let q = px * 2 + vec2i(j & 1, j >> 1); s += textureLoad(iS, q, 0); h += textureLoad(iH, q, 0);
  }
  textureStore(oS, px, s * 0.25); textureStore(oH, px, h * 0.25);
}`;

export function quiet(g, fn) {
  if (g.defer?.active || typeof g.d?.pushErrorScope !== 'function') return fn();
  g.d.pushErrorScope('validation');
  try {
    return fn();
  } finally {
    g.d.popErrorScope().catch(() => {});
  }
}
export function makeMaps(g) {
  return {
    S: g.tex(RES, RES, 'rgba8unorm', { mips: MIPS, label: 'gb_S' }),
    H: g.tex(RES, RES, 'rgba8unorm', { mips: MIPS, label: 'gb_H' }),
    bytes: RES * RES * 8 * 1.34,
  };
}
export async function bakeRelief(E, B, masks, scales, prof, K = GAIN, shared = null, into = null, after = null) {
  const g = E.g,
    dev = E.device;
  const field = (sh) =>
    quiet(g, () => g.render('geo/bodyField', FIELD(B, K, sh), { targets: ['rgba16float', 'rgba8unorm'] }));
  const kern = (n, c) => quiet(g, () => g.compute(n, c));
  const [pf, pr, pl, pm] = await Promise.all([
    shared ? field(shared).catch(() => field(SHARED)) : field(SHARED),
    kern('geo/bodyResolve', RESOLVE),
    kern('geo/bodyFill', FILL),
    kern('geo/bodyMip', MIP),
  ]);
  if (into) into.pipes = [pf, pr, pl, pm];
  if (after) await Promise.resolve(after).catch(() => {});
  const tmp = [];
  const sb = (d) => {
    const b = g.sbo(d.byteLength, d);
    tmp.push(b);
    return b;
  };
  const F = g.tex(RES, RES, 'rgba16float', { render: 1 }),
    F2 = g.tex(RES, RES, 'rgba8unorm', { render: 1 }),
    Z = g.tex(RES, RES, 'depth32float');
  const rect = sb(B.A.rect);
  const bind = pf.bind({
    c_cor: sb(B.A.corners),
    c_bin: sb(B.A.binfo),
    c_rect: rect,
    c_v: sb(B.V),
    c_sc: sb(scales),
    c_cells: sb(B.cells),
    c_m: sb(masks),
    h_ch: sb(prof),
  });
  g.run((e) => {
    const p = e.beginRenderPass({
      colorAttachments: [F, F2].map((t) => ({
        view: t.view,
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: [0, 0, 0, 0],
      })),
      depthStencilAttachment: { view: Z.view, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    });
    p.setPipeline(pf.pipe);
    p.setBindGroup(0, bind);
    p.draw(B.A.binfo.length * 3);
    p.end();
  });
  Z.destroy();
  for (const b of tmp) if (b !== rect) b.destroy();
  const out = into || makeMaps(g),
    { S, H } = out;
  const n = RES / 8;
  g.dispatch(pr, { src: F, src2: F2, c_rect: rect, oS: S, oH: H }, n, n);
  F.destroy();
  F2.destroy();
  const tS = g.tex(RES, RES, 'rgba8unorm'),
    tH = g.tex(RES, RES, 'rgba8unorm');
  [1, 2, 4, 8, 16, 32].forEach((st, i) => {
    const u = g.ubo(16);
    dev.queue.writeBuffer(u, 0, new Float32Array([st, i === 5 ? 1 : 0, -HLO / (HHI - HLO), 0]));
    tmp.push(u);
    const A = [S.mip(0), H.mip(0)],
      T = [tS.view, tH.view],
      [a, b] = i % 2 ? [T, A] : [A, T];
    g.dispatch(pl, { iS: a[0], iH: a[1], oS: b[0], oH: b[1], u }, n, n);
  });
  for (let m = 1; m < MIPS; m++) {
    const w = Math.ceil((RES >> m) / 8);
    g.dispatch(pm, { iS: S.mip(m - 1), iH: H.mip(m - 1), oS: S.mip(m), oH: H.mip(m) }, w, w);
  }
  for (const t of [tS, tH, ...tmp]) t.destroy();
  return out;
}
