import { CELL, NV4 } from './hide-data.js';
import { LOOK } from './hide-look.js';
import { withDetail } from './detail-bake.js';
import { FACE_WGSL } from './hide-face.js';

export const HMAX = 0.16;
export const DMAX = 1.5;
export const MMAX = 2.5;
const v3 = (a) => `vec3f(${a.map((v) => (+v).toFixed(5)).join(',')})`;
const f1 = (v) => (+v).toFixed(4);

const GBUF = (size) => /* wgsl */ `
@in ro c_cor: array<f32>; @in ro c_bin: array<u32>; @in ro c_rect: array<vec4f>;
struct O { @builtin(position) pos: vec4f, @location(0) bw: vec3f, @location(1) @interpolate(flat) id: vec2u };
@vertex fn vs(@builtin(vertex_index) vi: u32) -> O {
  let t = vi / 3u; let k = vi % 3u; let info = c_bin[t];
  var o: O; let x = c_cor[vi * 3u]; let y = c_cor[vi * 3u + 1u];
  o.pos = vec4f(x / ${size}.0 * 2.0 - 1.0, 1.0 - y / ${size}.0 * 2.0, 0.9 - 0.2 * f32(info & 3u), 1.0);
  o.bw = vec3f(f32(k == 0u), f32(k == 1u), f32(k == 2u));
  o.id = vec2u(t, info >> 2u);
  return o;
}
struct G { @location(0) b: vec4f };
@fragment fn fs(i: O) -> G {
  let r = c_rect[i.id.y * 2u]; let tx = c_rect[i.id.y * 2u + 1u].x;
  if (any(i.pos.xy < r.xy) || any(i.pos.xy > r.zw)) { discard; }
  return G(vec4f(i.bw, select(f32(i.id.x + 1u), tx, tx <= 0.0)));
}`;

const COMMONB = /* wgsl */ `
@in ro c_v: array<vec4f>;

@in ro c_tri: array<vec4f>;
fn c_ids(w: f32) -> vec4f { return c_tri[u32(w)]; }
fn c_tx(c: f32) -> f32 { return c_tri[u32(c_tri[0].x) + u32(c)].x; }
fn vh(i: vec3i) -> f32 {
  let q = vec3u(i + 4096);
  return f32(pcg((q.x * 1597334677u) ^ (q.y * 3812015801u) ^ (q.z * 2798796415u)) >> 8u) / 16777216.0;
}
fn vn(p: vec3f) -> f32 { let i = vec3i(floor(p)); let f = fract(p); let u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(vh(i), vh(i + vec3i(1,0,0)), u.x), mix(vh(i + vec3i(0,1,0)), vh(i + vec3i(1,1,0)), u.x), u.y),
             mix(mix(vh(i + vec3i(0,0,1)), vh(i + vec3i(1,0,1)), u.x), mix(vh(i + vec3i(0,1,1)), vh(i + vec3i(1,1,1)), u.x), u.y), u.z); }
fn fbm3(p: vec3f) -> f32 { return vn(p) * 0.55 + vn(p.yzx * 2.07 + 3.1) * 0.3 + vn(p.zxy * 4.3 + 7.7) * 0.15; }
fn enc(m: f32, t: f32, d: f32) -> vec3f { return sqrt(sat3(vec3f(m * ${f1(1 / MMAX)}, (t + 1.5) / 3.0, d))); }
fn fetch(ids: vec3u, bw: vec3f, k: u32) -> vec4f {
  return c_v[ids.x * ${NV4}u + k] * bw.x + c_v[ids.y * ${NV4}u + k] * bw.y + c_v[ids.z * ${NV4}u + k] * bw.z;
}
`;

const BAKE = (lo, dim, eye) =>
  COMMONB +
  FACE_WGSL +
  /* wgsl */ `
@in ro c_sc: array<vec4f>; @in ro c_cells: array<u32>;
@in tex c_g1;
@out tex c_oa: rgba8unorm; @out tex c_oh: rgba16float;
@in uniform c_bu: vec4f;
const LO = ${v3(lo)}; const DIM = vec3i(${dim.join(',')});
fn crease1(q: vec3f) -> f32 {
  let v = vn(q * vec3f(3.2, 0.9, 0.9)) + 0.35 * (vn(q * vec3f(7.0, 2.5, 2.5) + 3.0) - 0.5);
  return smoothstep(0.0, 0.25, abs(v - 0.5)) - 0.7;
}

fn fork(u: f32, v: f32, w: f32) -> f32 {
  let drift = (vn(vec3f(v * 0.8, u * 0.5, w)) - 0.5) * 3.4 + (vn(vec3f(v * 2.2, u * 1.1, w + 5.0)) - 0.5) * 1.1;

  let a = u * 4.5 + drift + 1.6 * vn(vec3f(u * 2.2, w, 3.0));
  let ia = floor(a + 0.5); let da = abs(a - ia) * (0.7 + 0.7 * vh(vec3i(i32(ia), i32(w), 5)));
  let ea = smoothstep(0.45, 0.72, vn(vec3f(v * 2.0, ia * 3.7, w + 1.0)));

  let b = a * 1.35 + v * 2.4 + (vn(vec3f(v * 1.3, u * 1.2, w + 9.0)) - 0.5) * 3.0;
  let ib = floor(b + 0.5); let db = abs(b - ib);
  let eb = smoothstep(0.5, 0.72, vn(vec3f(v * 2.0, ib * 5.3, w + 2.0)));
  let ca = ea * (0.55 * exp(-da * da * 60.0) + 0.6 * (1.0 - sqrt(sat(da * 2.2))));
  let cb = 0.75 * eb * (0.6 * exp(-db * db * 70.0) + 0.4 * (1.0 - sqrt(sat(db * 3.0))));
  return -max(ca, cb) / 1.15;
}
fn crease(p: vec3f, fl: vec3f, f: f32) -> f32 {
  var w = fl * fl; w = w * w; w /= (w.x + w.y + w.z); let q = p * f; var r = 0.0;
  if (w.z > 0.05) { r += w.z * crease1(q.zyx); } if (w.y > 0.05) { r += w.y * crease1(q.yxz + 11.0); }
  if (w.x > 0.05) { r += w.x * crease1(q.xyz + 23.0); }
  return r;
}

fn cell3(q: vec3f) -> vec2f {
  let i = vec3i(floor(q)); let f = fract(q); var a = 9.0; var b = 9.0; var id = 0.0;
  for (var k = 0; k < 27; k++) {
    let o = vec3i(k % 3 - 1, (k / 3) % 3 - 1, k / 9 - 1);
    let h0 = vh(i + o); let c = vec3f(o) + 0.15 + 0.7 * fract(h0 * vec3f(1.0, 57.31, 113.77)) - f;
    let d = dot(c, c);
    if (d < a) { b = a; a = d; id = fract(h0 * 311.7); } else if (d < b) { b = d; }
  }
  return vec2f(sqrt(b) - sqrt(a), id);
}

fn osteo(sd: f32, q0: vec2f, kl: f32) -> f32 {
  let wob = 1.0 + 0.06 * sin(q0.x * 3.3 + sd * 40.0 + q0.y * 2.1) * cos(q0.y * 3.7 + sd * 17.0);
  let q = vec2f(q0.x, q0.y * (1.0 + 0.3 * max(q0.x, 0.0))); let a = max(abs(q), vec2f(1e-4));
  let r = pow(pow(a.x, 2.3) + pow(a.y, 2.3), 1.0 / 2.3) * wob;
  let t = sat((1.0 - r) / 0.55); let bev = mix(t, t * t * (3.0 - 2.0 * t), 0.5);
  let fw = sat(q.x * 0.5 + 0.5); let av = sat(abs(q.y) / 0.6);
  let keel = (1.0 - av) * (1.0 - 0.3 * av) * (0.4 + 0.9 * fw) * kl;
  return (0.5 + 0.45 * fw + 0.75 * keel + 0.2 * (fract(sd * 13.0) - 0.5) * q.y + 0.05 * sin(r * 16.0 + sd * 9.0)) * bev;
}

@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let px = vec2i(vec2u(gid.x, gid.y + u32(c_bu.x)));
  let g1 = textureLoad(c_g1, px, 0);
  if (g1.w <= 0.0) { textureStore(c_oa, px, vec4f(0)); textureStore(c_oh, px, vec4f(0)); return; }
  let g0 = c_ids(g1.w); let ids = vec3u(g0.xyz + 0.5); let bw = g1.xyz; let tx = c_tx(g0.w);
  let v0 = fetch(ids, bw, 0u); let v1 = fetch(ids, bw, 1u); let v2 = fetch(ids, bw, 2u); let v3_ = fetch(ids, bw, 3u);
  let v4 = fetch(ids, bw, 4u); let v5 = fetch(ids, bw, 5u);
  let p = v0.xyz; let n = normalize(v1.xyz); let soft = v0.w; let mouth = smoothstep(0.3, 0.75, v1.w);
  let pitch = v3_.w;
  let wear = v4.x; let scarN = 0.0; let head = v5.y; let girth = v4.y; let armr = v4.z; let belly = v4.w;

  let v6 = fetch(ids, bw, 6u);

  let fl = normalize(v3_.xyz + vec3f(0, 0, 1e-4));
  let slack = sat(soft * 1.1 + 0.3 * v5.z); let gul = v2.w;
  let foldW = sat(0.3 + 0.7 * v6.z + 0.5 * slack + 0.6 * gul) * (1.0 - 0.4 * v4.w) * (1.0 - 0.5 * armr) * (1.0 - 0.8 * head * (1.0 - gul));
  let fq = select(1.0, 2.0, head > 0.5);
  let wp = p + (vec3f(vn(p * 1.7), vn(p * 1.7 + 9.0), vn(p * 1.7 + 19.0)) - 0.5) * 0.3;
  let e0 = smoothstep(0.25, 0.6, vn(p * 0.9 + 31.0) + 0.15 * gul);
  let e1 = smoothstep(0.3, 0.65, vn(p * 1.5 + 17.0) + 0.2 * gul);
  let r0 = crease(wp, fl, 0.8) * e0;
  let r1c = crease(wp + 50.0, fl, 2.0) * e1;
  let r2c = crease(wp + 90.0, fl, 5.0);
  let amp = mix(1.0, 0.8, v6.w) * mix(1.0, 0.5 + 0.2 * gul, head);

  let fu = v6.y * 7.5 + 2.2 * vn(p * 0.6 + 3.0) + 2.5 * vn(vec3f(v6.y * 1.7, 5.0, 2.0)) + 0.5 * vn(p * 2.2);
  let fenv = (1.0 - smoothstep(0.05, 0.4, head)) * 0.4 * smoothstep(0.5, 0.75, vn(vec3f(p.x * 1.3, p.y * 1.3, p.z * 2.6) + 71.0) + 0.1 * gul) * smoothstep(0.2, 0.7, v5.w) * foldW;
  let tfold = (sqrt(abs(sin(fu)) + 0.04) - 0.72) * 1.3 * fenv;
  let fu2 = v6.y * 26.0 + 5.0 * vn(vec3f(v6.y * 3.0, 1.0, 9.0)) + 3.0 * vn(p * 2.0 + 8.0) + 1.2 * vn(p * 5.0);
  let tfold2 = (smoothstep(0.1, 0.9, abs(sin(fu2))) - 0.6) * smoothstep(0.2, 0.7, v5.w) * sat(slack + 0.5 * gul) * smoothstep(0.5, 0.72, vn(p * 2.2 + 44.0)) * (1.0 - head);
  let mid = fetch(ids, bw, 8u).w; let X = fetch(ids, bw, 9u);
  var deep = 0.0;

  let neckF = smoothstep(-7.8, -7.0, p.z) * smoothstep(-2.6, -3.6, p.z) * smoothstep(0.7, 0.0, v6.x) * (1.0 - v6.w);
  let foldM = max(max(X.x, neckF * 0.9), 0.6 * v5.z * (1.0 - head)) * (1.0 - 0.7 * armr);
  if (foldM > 0.03) {
    let ar = v6.w; let side = select(3.0, 17.0, p.x < 0.0);

    deep = fork((p.z + 0.5 * p.y + 0.5 * ar * abs(p.x)) * 0.8, p.y + 0.6 * abs(p.x), side) * sat(foldM) * (1.0 - 0.3 * gul)
      * smoothstep(0.75, 0.4, abs(dot(n, normalize(vec3f(0.5 * ar * sign(p.x), 0.6, 1.0)))));
  }
  var h = (tfold * 0.025 + tfold2 * 0.0 + (r0 * 0.012 + r1c * 0.006) * foldW * (1.0 - smoothstep(0.05, 0.5, head + X.y + gul * 0.5)) + r2c * 0.003 * sat(slack) * (1.0 - head)) * amp * (1.0 - 0.6 * sat(X.z)) * (1.0 - 0.5 * sat(foldM));

  var orb = 0.0;
  let ep = vec3f(abs(p.x), p.y, p.z) - ${v3(eye.slice(0, 3))}; let er = ${f1(eye[3])}; let ed = length(ep) / er;
  if (ed < 4.5 && head > 0.3) {
    let ea = vec2f(ep.z * 0.75, ep.y) / er; let rr = length(ea) + 0.5 * (vn(p / er * 0.8) - 0.5);
    let ph = rr * 1.5; let dd_ = abs(ph - round(ph));
    orb = -exp(-dd_ * dd_ * 25.0) * smoothstep(1.1, 1.6, rr) * smoothstep(3.6, 2.4, rr) * smoothstep(4.5, 3.5, ed) * smoothstep(0.3, 0.5, vn(vec3f(ep.yz / er * 0.9, round(ph) * 3.0))) * (1.0 - X.w);
  }
  h += (deep + 0.3 * sat(foldM)) * 0.03 + orb * 0.008;

  var rug = 0.0;
  if (head > 0.05) {
    let rq = (p + (vec3f(vn(p * 3.0), vn(p * 3.0 + 4.0), vn(p * 3.0 + 8.0)) - 0.5) * 0.25) * 4.0;
    let rg = 1.0 - abs(vn(rq) * 2.0 - 1.0);
    rug = (0.6 * (rg * rg - 0.4) + (vn(rq * 1.9 + 3.0) - 0.5)) * head * (1.0 - sat(X.z * 1.3)) * (1.0 - 0.8 * X.w) * smoothstep(2.2, 3.2, ed) * smoothstep(0.0, 0.5, v5.x + 0.3);
    h += rug * 0.034;
  }
  h += (fbm3(p * 2.0 + 40.0) - 0.5) * 0.018 * (0.4 + slack) * amp * (1.0 - 0.8 * sat(X.z));
  h += (vn(p * 45.0) - 0.5) * 0.003 * (1.0 - smoothstep(0.006, 0.01, tx));

  let cI = clamp(vec3i(floor((p - LO) / ${CELL})), vec3i(0), DIM - 1);
  let ci = u32(cI.x + cI.y * DIM.x + cI.z * DIM.x * DIM.y); let base = u32(DIM.x * DIM.y * DIM.z + 1);
  let c0 = c_cells[ci]; let c1 = c_cells[ci + 1u];
  let scar = smoothstep(0.4, 0.9, scarN + (vn(p * 12.0) - 0.5) * 0.25 * step(0.02, scarN));
  var ho = 0.0; var ko = 0u; var po_ = 0.0; var qo = vec2f(0);
  var d1 = 9.0; var d2 = 9.0; var k1 = 0u; var k2 = 0u; var q1 = vec2f(0);
  let jf = select(7.0, 12.0, head > 0.5);
  let jw = (vec3f(vn(p * jf), vn(p * jf + 7.0), vn(p * jf + 13.0)) - 0.5) * (select(0.2, 0.12, head > 0.5) / jf);
  for (var it = 0u; it < 200u; it++) {
    if (c0 + it >= c1) { break; }
    let k = c_cells[base + c0 + it] * 5u;
    let A = c_sc[k]; let T = c_sc[k + 1u]; let N = c_sc[k + 2u];
    var d = p - A.xyz; let lim = max(A.w, T.w);
    if (dot(d, d) > lim * lim * 4.0 + 0.003 || dot(N.xyz, n) < -0.2) { continue; }
    let E = c_sc[k + 3u];
    let hz = abs(dot(d, N.xyz)); if (hz > 0.8 * lim + 0.04) { continue; }
    if (E.x > 2.5 && E.x < 3.5) {
      let qq = vec2f(dot(d, T.xyz) / A.w, dot(d, cross(N.xyz, T.xyz)) / T.w);
      let pr = osteo(E.y, qq, c_sc[k + 4u].w); let hh = pr * N.w;
      if (hh > ho) { ho = hh; ko = k; po_ = pr; qo = qq; } continue;
    }
    d += jw * (select(1.0, 0.3, E.x == 2.0) + select(0.0, 0.2, E.x == 5.0));
    let q = vec2f(dot(d, T.xyz) / A.w, dot(d, cross(N.xyz, T.xyz)) / T.w);
    let aq = max(abs(q), vec2f(1e-4));
    var dd = length(q);
    if (E.x == 2.0 || E.x == 5.0) { let a4 = aq * aq * aq * aq; dd = sqrt(sqrt(a4.x + a4.y)) * 0.95; }
    else if (E.x < 1.5) { dd = mix(dd, sqrt(sqrt(dot(aq * aq, aq * aq))), 0.55 * E.x); }
    dd = dd * (0.5 * (A.w + T.w)) + select(0.5, 0.8, head > 0.3) * hz * hz / (lim + 0.05);
    if (dd < d1) { d2 = d1; k2 = k1; d1 = dd; k1 = k; q1 = q; } else if (dd < d2) { d2 = dd; k2 = k; }
  }
  var net = 0.6; var hs = 0.0; var cover = 0.0; var tone = 0.0; var rough = 0.85; var ost = 0.0; var crown = 0.0;
  var ramp = 0.0;
  var sf = v2.b; var sc = v2.g; var jit = 0.0;
  if (d1 < 1.0) {
    let E = c_sc[k1 + 3u]; let N = c_sc[k1 + 2u]; let G = c_sc[k1 + 4u]; let R = 0.5 * (c_sc[k1].w + c_sc[k1 + 1u].w);
    var e = (min(d2, R * 1.3 + d1) - d1) / R;
    e = min(e, max(1.75 - d1 / R, 0.0) * 1.5);
    tone = E.z;

    sf = mix(v2.b, G.x, 0.85); sc = mix(v2.g, G.y, select(0.6, 0.3, E.x == 5.0)); jit = E.z;
    let x = clamp(q1.x, -1.0, 1.0) * 1.5; let fw = sat(x * 0.5 + 0.5); let y = clamp(q1.y * 1.3, -1.0, 1.0);
    let tl = fract(E.y * 17.31) - 0.5;
    var pr: f32; var cr: f32;
    if (E.x > 4.5) {
      let bev = smoothstep(0.03, 0.4, e); net = smoothstep(0.02, 0.45, e); let av = sat(abs(y) / 0.55);
      let keel = (1.0 - av) * (1.0 - av * 0.4) * (0.3 + 1.0 * fw) * G.w;
      pr = bev * (0.62 + 0.5 * fw + 0.75 * keel + 0.35 * tl * y + 0.06 * sin(e * 14.0)) * (0.85 + 0.3 * E.y);
      cr = smoothstep(0.15, 0.6, e); ramp = (fw - 0.5) * 1.2 + 0.5 * keel;
    } else if (E.x > 3.5) {

      let sut = 0.45 + 0.55 * smoothstep(0.3, 0.68, vn(p * 3.0 + 3.0) * 0.65 + vn(p * 9.0) * 0.35);
      let bev = mix(0.3 + 0.7 * smoothstep(0.0, 0.8, e), smoothstep(0.02, 0.55, e), sut);
      let pit = smoothstep(0.75, 0.92, vn(vec3f(q1 * 4.0, E.y * 90.0)));
      pr = bev * (0.55 + 0.45 * smoothstep(0.1, 1.3, e)) * (0.7 + 0.6 * E.y) + bev * (0.35 * (fract(E.y * 7.7) - 0.5) * x + 0.35 * tl * y) - 0.2 * pit * bev;
      pr += (vn(vec3f(q1 * 2.2, E.y * 50.0)) - 0.5) * 0.25 * bev; cr = smoothstep(0.2, 0.7, e) * (1.0 - 0.5 * pit);
      ramp = -0.8 * pit; net = mix(0.45 - 0.2 * sut, 1.0, smoothstep(0.0, 0.7, e));
    } else if (E.x > 1.5) {
      let bev = smoothstep(0.03, 0.45, e);
      pr = bev * (0.6 + 0.6 * fw + 0.15 * tl * y) * (0.9 + 0.2 * vn(p * 1.7 + 5.0)); cr = bev * 0.7;
      net = mix(0.3, 1.0, smoothstep(0.05, 0.6, e)); ramp = (fw - 0.5) * 1.0;
    } else {
      let qd = length(q1);

      let bd = clamp(1.0 - qd * qd / 1.25, 0.0, 1.0);
      let bead = 1.1 * sqrt(bd) * (0.5 + 0.5 * bd) * smoothstep(0.0, 0.35, e);
      let bev = smoothstep(0.03, 0.45, e);
      net = mix(smoothstep(0.05, 0.7, bd) * smoothstep(0.0, 0.4, e), smoothstep(0.05, 0.6, e), E.x);
      let av = sat(abs(y) / 0.75); let keel = (1.0 - av) * (0.35 + 0.9 * fw) * G.w;

      let bev2 = smoothstep(0.02, mix(0.5, 0.3, fw), e);
      let plate = bev2 * ((0.4 + 0.8 * fw * fw * (1.5 - 0.5 * fw)) * (1.0 - 0.2 * y * y) + 0.5 * keel + 0.3 * tl * y + 0.2 * (fract(E.y * 5.3) - 0.5) * x);
      pr = mix(bead, plate, E.x); cr = smoothstep(0.35, 0.85, mix(bd, e * 0.7 + 0.35 * fw, E.x));
      ramp = (fw - 0.5) * 1.6 * E.x;
      net = mix(net, mix(0.1 + 0.3 * (1.0 - fw), 1.0, smoothstep(0.05, 0.6, e)), E.x);
    }
    hs = max(pr, 0.0) * N.w; cover = sat(pr); crown = cr;
    rough = mix(0.85, E.w, cr);
  }
  if (ho > 0.0) {
    let E = c_sc[ko + 3u]; let G = c_sc[ko + 4u]; let w = smoothstep(0.05, 0.45, po_); hs = mix(hs, ho + 0.004, w);
    tone = mix(tone, E.z, w); jit = mix(jit, E.z * 0.6, w); sf = mix(sf, G.x, w); sc = mix(sc, G.y, w * 0.7);
    rough = mix(rough, E.w, w); ost = w; crown = mix(crown, smoothstep(0.6, 1.4, po_), w); cover = max(cover, po_);
    net = mix(net, 0.55 + 0.45 * smoothstep(0.5, 1.2, po_), w * 0.9); ramp = mix(ramp, sat(qo.x * 0.5 + 0.5) - 0.5, w);
    }
  // contrast of the scale pattern wanders in broad patches, and is lower on the underside
  let en = smoothstep(0.38, 0.64, fbm3(p * 0.55 + 300.0));
  let energy = mix(mix(0.85, 1.15, en) * mix(1.0, 1.05, armr), 1.0, head);
  let hm_ = max(smoothstep(0.1, 0.5, head), sat(X.y * 1.3));
  var faceTone = 1.0; var faceNet = 1.0;
  if (hm_ > 0.0) {
    let wq = 0.9 * vec3f(vn(p * 2.0), vn(p * 2.0 + 5.0), vn(p * 2.0 + 9.0));
    let fe = fcEye(p); let ld = fcLid(fe); let near = fcS(0.75, 0.55, length(fe));
    let dy = p.y - fcLip(p.z); let along = fcS(-7.95, -8.25, p.z);
    let jw = sat(X.w); let brk = (vn(p * 5.0 + 7.0) - 0.5);
    let nd = length(vec3f(abs(p.x), p.yz) - vec3f(0.378, 1.10, -10.0));

    var cc = cell3(p * vec3f(17.0, 17.0, 14.0) + wq); var rim = 0.3 + 0.7 * smoothstep(0.02, 0.6, cc.x);
    var hh = 0.010 * (0.4 * rim + 0.7 * sqrt(sat(cc.x * 1.4))) * (0.7 + 0.6 * cc.y);
    var tn = (cc.y - 0.5) * 1.0; var rg = 0.46; var nk = 1.0; var ft = 1.0;

    let roof = smoothstep(0.3, 0.7, head) * (1.0 - jw) * smoothstep(0.30, 0.42, dy - 0.06 * fcS(-8.8, -9.8, p.z) + 0.2 * brk + 0.1 * n.y) * (1.0 - fcS(0.26, 0.16, ld) * near) * fcS(0.12, 0.22, nd);

    let chk = smoothstep(0.3, 0.7, head) * (1.0 - jw) * fcS(1.0, 0.7, length((vec2f(p.z, p.y) - vec2f(-7.98, 1.02)) / vec2f(0.26, 0.24)) + brk);
    let big = max(roof, chk * 0.9);
    if (big > 0.01) {
      let cb = cell3(p * vec3f(8.5, 9.0, 6.5) + wq * 0.9 + 31.0);
      let rb = smoothstep(0.0, 0.4, cb.x) * (0.75 + 0.25 * vn(p * 6.0));
      let hb = mix(0.018 * rb * (0.6 + 0.8 * cb.y) + 0.15 * hh, 0.024 * sqrt(sat(cb.x * 1.5)) * (0.6 + 0.8 * cb.y), chk);
      hh = mix(hh, hb, big); rim = mix(rim, 0.35 + 0.65 * rb, big); tn = mix(tn, (cb.y - 0.5) * 2.2, big);
      rg = mix(rg, 0.42, big); ft = mix(ft, 0.88 + 0.15 * chk, big);
    }

    let throat = jw * fcS(-0.22, -0.34, dy + 0.1 * brk);
    let fine = max(max(throat, fcS(0.24, 0.14, nd)), fcS(0.26, 0.16, ld + 0.08 * brk) * near);
    if (fine > 0.01) {
      let cf = cell3(p * 25.0 + wq + 11.0); let rf = smoothstep(0.0, 0.5, cf.x);
      hh = mix(hh, 0.006 * rf, fine); rim = mix(rim, 0.3 + 0.7 * rf, fine); tn = mix(tn, (cf.y - 0.5) * 0.8, fine);
      rg = mix(rg, 0.62, fine); nk = mix(nk, 0.8, fine);
    }

    let lipH = select(0.075, 0.1, dy > 0.0) * (0.75 + 0.5 * vn(vec3f(p.z * 4.0, sign(dy), 2.0)));
    let lipw = along * (1.0 - smoothstep(lipH - 0.03, lipH + 0.02, abs(dy) + 0.03 * brk)) * smoothstep(0.3, 0.7, head);
    if (lipw > 0.01) {
      let cl_ = cell3(vec3f(abs(p.x) * 8.0, dy * 7.0 + sign(dy) * 5.0, p.z * 11.0) + wq * 0.4 + 71.0);
      let rl = smoothstep(0.0, 0.5, cl_.x);
      hh = mix(hh, 0.008 * rl * (0.7 + 0.6 * cl_.y), lipw); rim = mix(rim, 0.6 + 0.4 * rl, lipw);
      tn = mix(tn, (cl_.y - 0.5) * 0.8, lipw); rg = mix(rg, 0.55, lipw); ft = mix(ft, 1.04, lipw);
      nk = mix(nk, 0.7, lipw);
    }

    let lidw = fcS(0.17, 0.11, ld + 0.04 * brk) * near;
    if (lidw > 0.01) {
      let ang = atan2(fe.y * 1.6, fe.x) * 4.0; let cl2 = cell3(vec3f(ang, ld / 0.04, 3.0));
      let bd = smoothstep(0.0, 0.5, cl2.x);
      let sm = fcS(0.035, 0.012, ld);
      hh = mix(hh, 0.005 * bd * (1.0 - sm), lidw); rim = mix(rim, mix(0.5 + 0.5 * bd, 1.0, sm), lidw);
      tn = mix(tn, (cl2.y - 0.5) * 0.6, lidw); rg = mix(rg, mix(0.6, 0.45, sm), lidw);
    }
    hs = mix(hs, hh, hm_); net = mix(net, sat(rim), hm_);
    tone = mix(tone, tn, hm_); jit = mix(jit, tone, hm_);
    crown = mix(crown, smoothstep(0.2, 0.7, rim), hm_); cover = mix(cover, sat(rim) + 0.1, hm_); ramp *= 1.0 - hm_;
    rough = mix(rough, mix(0.8, rg + 0.08 * (fract(tn * 3.7) - 0.5), sat(rim)), hm_); sf = mix(sf, v2.b, hm_);
    sc = mix(sc, v2.g, hm_);
    faceTone = mix(1.0, ft, hm_); faceNet = mix(1.0, nk, hm_);
    h *= 1.0 - 0.8 * lidw;
  }

  if (p.y < -4.25 && p.z < 1.9 && abs(p.x) < 3.5) {
    let q = vec2f(abs(p.x), p.z); var best = 9.0; var u = 0.0; var v = 0.0; var ti = 0.0;
    for (var j = 0; j < 3; j++) {
      var a = vec2f(1.66, 1.78); var c = vec2f(1.16, 0.94);
      if (j == 1) { a = vec2f(1.89, 1.70); c = vec2f(1.96, 0.46); }
      if (j == 2) { a = vec2f(2.12, 1.78); c = vec2f(2.76, 0.72); }
      let d = normalize(c - a); let t = dot(q - a, d); let s = dot(q - a, vec2f(-d.y, d.x));
      if (abs(s) < best && t > 0.0) { best = abs(s); u = t; v = s; ti = f32(j); }
    }
    let tw = smoothstep(0.1, 0.3, u) * smoothstep(0.18, 0.1, best) * smoothstep(0.35, 0.75, n.y) * step(best, 1.0);
    let ph = u / 0.09 + 15.0 * v * v + 0.8 * vn(p * 6.0); let fr = fract(ph);
    let id = vh(vec3i(i32(floor(ph)), i32(ti), 9));
    let sc_ = smoothstep(0.0, 0.25, fr) * smoothstep(1.0, 0.85, fr);
    hs = mix(hs, 0.01 * sc_ * (0.6 + 0.6 * fr) + 0.3 * hs, tw * 0.7); net = mix(net, 0.5 + 0.5 * sc_, tw * 0.7);
    tone = mix(tone, (id - 0.5) * 1.2, tw * 0.7); cover = mix(cover, sc_, tw * 0.7); crown = mix(crown, sc_, tw * 0.7);
  }

  if (belly > 0.02) {
    let gz = clamp(girth, 0.2, 1.1);

    let zc = p.z; let pitchB = 0.26;
    let along = (zc + 0.06 * max(zc - 4.0, 0.0) * max(zc - 4.0, 0.0) + 0.5 * max(-zc - 3.0, 0.0) * 0.6) / pitchB;
    let ax = abs(p.x); let bow = ax * ax * 0.9 / (gz + 0.3);
    let ph = along - bow + 0.9 * vn(vec3f(zc * 1.2, 3.0, 1.0)) + 0.25 * vn(p * 1.5) + 0.06 * vn(p * 6.0);
    let row = floor(ph); let fr = ph - row; let rid = vh(vec3i(i32(row), 11, 3));

    let cw = (0.6 + 0.8 * gz) * mix(0.5, 1.0, smoothstep(0.3, 0.9, belly)) * (0.8 + 0.4 * rid);
    let cu = p.x / cw + 0.5 * (rid - 0.5) + select(0.0, 0.5, rid > 0.6);
    let colI = floor(cu); let cf = cu - colI; let cid = vh(vec3i(i32(row), i32(colI), 17));
    let eu = min(fr, 1.0 - fr) * pitchB; let ev = min(cf, 1.0 - cf) * cw;
    let edge = min(eu * mix(0.8, 1.6, step(0.5, fr)), ev * 3.0 + 0.04);
    let bv = smoothstep(0.0, 0.06, edge);
    let hb = bv * (0.35 + 0.65 * fr) * (0.8 + 0.4 * cid) * (0.012 + 0.012 * gz) + 0.5 * hs + (vn(vec3f(p.x * 3.0, p.y * 3.0, p.z * 30.0)) - 0.5) * 0.002;
    let w = smoothstep(0.2, 0.8, belly + (cid - 0.5) * 0.5) * 0.75;
    hs = mix(hs, hb, w); net = mix(net, (0.3 + 0.7 * bv) * mix(0.6, 1.0, net), w);
    tone = mix(tone, (cid - 0.5) * 1.3, w); jit = mix(jit, tone, w);
    cover = mix(cover, bv, w); crown = mix(crown, bv * (0.4 + 0.6 * fr), w); ramp = mix(ramp, (fr - 0.5) * 0.8, w);
    rough = mix(rough, mix(0.8, 0.42 + 0.1 * cid, bv), w); sc = mix(sc, v2.g + (cid - 0.5) * 0.15, w);
    sf = mix(sf, v2.b, w);
  }
  crown *= mix(0.8, 1.0, en);
  h += hs * energy * (1.0 - 0.7 * scar) * (1.0 - 0.2 * sat(-mid)) * (1.0 + 0.3 * deep) * (1.0 - 0.3 * sat(X.z) * head) + 0.002 * scar;
  let ptone = tone;
  var col = v2.r * max(0.3, 1.0 + ptone * energy * mix(0.15, 0.2, head) * ${f1(Math.max(0.4, LOOK.pattern))}) * (1.0 + 0.12 * ramp);

  let PAT = ${f1(LOOK.pattern)};
  let mq = (p + (vec3f(vn(p * 2.5), vn(p * 2.5 + 5.0), vn(p * 2.5 + 8.0)) - 0.5) * 0.3 / fq) * vec3f(1.3, 1.2, 1.3) * mix(1.0, 2.6, head);
  let mo = fbm3(mq + 60.0); let mo2 = fbm3(p * 4.5 + 12.0);
  let dark = smoothstep(0.5 - 0.02 * head, 0.62 - 0.02 * head, mo + jit * (0.08 + 0.08 * head) - 0.06 * X.w);
  let light = smoothstep(0.62, 0.7, mo2 + jit * 0.07) * smoothstep(-0.6, 0.3, v6.x);
  col *= mix(1.0, mix(1.04, 0.84, dark), sat(PAT) * (1.0 - 0.6 * belly));
  col *= 1.0 + 0.15 * light * PAT * (1.0 - 0.5 * head);

  let netK = min(0.68, mix(mix(mix(0.56, 0.48, smoothstep(-2.0, -3.5, p.y)), 0.38, head), 0.5, sat(v4.w * 1.5)) * (0.8 + 0.4 * mo2) * energy);
  col *= mix(1.0, mix(1.0 - netK, 1.0, net) / (1.0 - netK * 0.45), (1.0 - scar) * (1.0 - mouth) * faceNet) * faceTone;
  col *= (1.0 + 0.4 * deep) * (1.0 + 0.2 * orb) * (1.0 + 0.25 * rug);

  col *= 1.0 + 0.35 * sat(crown * (0.8 * ost + 0.7 * wear) * smoothstep(0.3, 0.7, vn(p * 9.0) + 0.15));
  col *= 1.0 + clamp(tfold + 0.6 * (r0 + r1c) * foldW + 0.6 * tfold2, -0.6, 0.4) * 0.08;
  rough += 0.12 * (fbm3(p * 0.9 + 90.0) - 0.5) + 0.06 * soft;
  col = mix(col, col * 1.2 + 0.1, scar * 0.5);
  rough = mix(rough, 0.6, scar * 0.7);
  rough = mix(rough, 0.22, mouth);

  let cs = sc + (jit * 0.14 + (mo - 0.5) * 0.3 + (mo2 - 0.5) * 0.2) * min(PAT, 1.3);

  let sv = sf + (jit * 0.12 + (mo2 - 0.5) * 0.35 + (mo - 0.5) * 0.2) * smoothstep(0.1, 0.35, sf);
  let sad = smoothstep(0.4, 0.62, sv) * (0.75 + 0.25 * smoothstep(0.5, 1.0, sv)) * (0.85 + 0.3 * mo);
  textureStore(c_oa, px, vec4f(enc(col, cs, sad), clamp(rough, 0.1, 1.0)));
  textureStore(c_oh, px, vec4f((h + 0.06) * (1.0 - mouth), sat(cover), mouth, 1.0));
}`;

const RESOLVE =
  COMMONB +
  /* wgsl */ `
@in ro c_ax: array<vec4f>;
@in tex c_g1; @in tex c_ia; @in tex c_ih;
@out tex c_oa: rgba8unorm; @out tex c_on: rgba8unorm; @in uniform c_bu: vec4f;
var<private> CID: f32; var<private> DIMS: vec2i; var<private> H0: f32;
fn hat(px: vec2i) -> f32 {
  let q = clamp(px, vec2i(0), DIMS); let w = textureLoad(c_g1, q, 0).w; if (w <= 0.0 || c_ids(w).w != CID) { return H0; }
  return textureLoad(c_ih, q, 0).x;
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let px = vec2i(vec2u(gid.x, gid.y + u32(c_bu.x))); let po = vec2i(gid.xy); DIMS = vec2i(textureDimensions(c_ia)) - 1;
  let g1 = textureLoad(c_g1, px, 0);
  if (g1.w <= 0.0) { textureStore(c_oa, po, vec4f(0)); textureStore(c_on, px, vec4f(0)); return; }
  let g0 = c_ids(g1.w); CID = g0.w; let ids = vec3u(g0.xyz + 0.5); let tx = c_tx(g0.w);
  let Hs = textureLoad(c_ih, px, 0); H0 = Hs.x; let I = textureLoad(c_ia, px, 0);

  let nn = normalize(fetch(ids, g1.xyz, 1u).xyz); let cu = c_ax[u32(CID) * 2u].xyz;
  let cv = c_ax[u32(CID) * 2u + 1u].xyz;
  let ct_ = max(abs(dot(nn, cross(cu, cv))), 0.3);
  let fu = length(vec2f(1.0, dot(nn, cu) / ct_)); let fv = length(vec2f(1.0, dot(nn, cv) / ct_));
  let gx = (hat(px + vec2i(1, 0)) - hat(px - vec2i(1, 0))) / (2.0 * tx * fu);
  let gy = (hat(px + vec2i(0, 1)) - hat(px - vec2i(0, 1))) / (2.0 * tx * fv);

  let md = fetch(ids, g1.xyz, 8u); let ex = fetch(ids, g1.xyz, 7u).xyz * ${f1(LOOK.formBake)} + md.xyz;
  var sl = -vec2f(gx, gy) + vec2f(dot(ex, cu), dot(ex, cv)); let l = length(sl);
  if (l > 1.0) { sl *= (1.0 + (${DMAX} - 1.0) * (1.0 - exp(-(l - 1.0) * 2.0))) / l; }
  let v0 = fetch(ids, g1.xyz, 0u); let v1 = fetch(ids, g1.xyz, 1u); let v3_ = fetch(ids, g1.xyz, 3u);
  let v4 = fetch(ids, g1.xyz, 4u); let v5 = fetch(ids, g1.xyz, 5u);
  let p = v0.xyz; let n = normalize(v1.xyz);
  let r1 = clamp(i32(round(v3_.w * 0.25 / tx)), 1, 10); let r2 = clamp(r1 * 4, 4, 24);
  var c1 = 0.0; var c2 = 0.0;
  for (var j = 0; j < 8; j++) { let an = f32(j) * 0.785398; let dir = vec2f(cos(an), sin(an));
    c1 += hat(px + vec2i(round(dir * f32(r1)))) - H0;
    c2 += hat(px + vec2i(round(vec2f(cos(an + 0.4), sin(an + 0.4)) * f32(r2)))) - H0; }
  c1 /= 8.0 * f32(r1) * tx; c2 /= 8.0 * f32(r2) * tx; c2 *= smoothstep(0.3, 0.6, ct_);
  let mouth = Hs.z;
  let cav = sat(0.4 * sat(-md.w * 1.2) + max(c1, 0.0) * 1.6 + max(c2, 0.0) * 6.0 + (1.0 - smoothstep(0.0, 0.4, Hs.y)) * 0.2) * (1.0 - mouth) * mix(1.0, 0.9, v5.y) * mix(1.0, 0.85, v4.w);
  let crest = sat(-c1 * 3.0 - c2 * 6.0);
  let dec = I.rgb * I.rgb; var col = dec.x * ${f1(MMAX)}; var rough = I.a; let ct = dec.y * 3.0 - 1.5;

  let gm = fbm3(p * 1.6 + 130.0);
  let grime = sat(cav * (0.7 + 0.6 * gm)) * (1.0 - mouth);
  col *= 1.08 - 0.32 * grime;
  col *= 1.0 + 0.12 * crest * (0.4 + 0.6 * v5.x);

  let am = smoothstep(0.35, 0.7, fbm3(p * 0.8 + 200.0) * 0.75 + vn(p * 7.0) * 0.25);
  let upf = smoothstep(0.35, 0.95, n.y);
  let ash = sat((upf * am * 0.06 + cav * am * 0.12 * (0.4 + 0.6 * upf)) * ${f1(LOOK.ash)}) * (1.0 - mouth);
  col = mix(col, mix(0.85, 1.25, smoothstep(0.0, 0.7, ct)), ash);
  rough = mix(rough, 0.9, sat(cav * 0.4 + ash * 1.5));
  textureStore(c_oa, po, vec4f(sqrt(sat(col / ${f1(MMAX)})), I.g, I.b, 1.0 - 0.6 * cav));
  textureStore(c_on, px, vec4f(sl / ${DMAX} * 0.5 + 0.5, clamp(rough, 0.1, 1.0), sat(H0 / ${f1(HMAX)})));
}`;

const FILL = /* wgsl */ `
@in tex c_ia; @in tex c_in;
@out tex c_oa: rgba8unorm; @out tex c_on: rgba8unorm;
@in uniform c_bu: vec4f;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let px = vec2i(gid.xy); let D = vec2i(textureDimensions(c_ia)) - 1;
  var a = textureLoad(c_ia, px, 0); var n = textureLoad(c_in, px, 0);
  if (n.z <= 0.0) {
    var sa = vec4f(0); var sn = vec4f(0); var w = 0.0;
    for (var j = 0; j < 8; j++) {
      let an = f32(j) * 0.785398; let q = clamp(px + vec2i(round(vec2f(cos(an), sin(an)) * c_bu.x)), vec2i(0), D);
      let m = textureLoad(c_in, q, 0); if (m.z > 0.0) { sa += textureLoad(c_ia, q, 0); sn += m; w += 1.0; } }
    if (w > 0.0) { a = sa / w; n = sn / w; } else if (c_bu.y > 0.0) {
      a = vec4f(sqrt(vec3f(0.4, 0.5, 0.0)), 0.9); n = vec4f(0.5, 0.5, 0.6, 0.3);
    }
  }
  textureStore(c_oa, px, a); textureStore(c_on, px, n);
}`;
const MIP = /* wgsl */ `
@in tex c_ia; @in tex c_in;
@out tex c_oa: rgba8unorm; @out tex c_on: rgba8unorm;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) gid: vec3u) {
  let px = vec2i(gid.xy); let D = vec2i(textureDimensions(c_ia)) - 1; var a = vec4f(0); var n = vec4f(0); var m2 = 0.0;
  var a2 = 0.0;
  for (var j = 0; j < 4; j++) {
    let q = min(px * 2 + vec2i(j & 1, j >> 1), D); let s = textureLoad(c_ia, q, 0); a += vec4f(s.rgb * s.rgb, s.a) * 0.25;
    let t = textureLoad(c_in, q, 0); n += t * 0.25; let d = (t.xy - 0.5) * ${2 * DMAX}; m2 += dot(d, d) * 0.25;
    let r2 = t.z * t.z; a2 += r2 * r2 * 0.25;
  }

  let v = (n.xy - 0.5) * ${2 * DMAX}; if (n.z > 0.3) { n.z = sqrt(sqrt(min(1.0, a2 + 0.12 * max(m2 - dot(v, v), 0.0)))); }
  textureStore(c_oa, px, vec4f(sqrt(a.rgb), a.a)); textureStore(c_on, px, n);
}`;

function triTable({ corners, binfo, rect }) {
  const c = new Uint32Array(corners.buffer, corners.byteOffset, corners.length),
    n = binfo.length,
    nc = rect.length / 8,
    o = new Float32Array((1 + n + nc) * 4);
  o[0] = 1 + n;
  for (let t = 0; t < n; t++) {
    const q = 4 + t * 4;
    o[q] = c[t * 9 + 2];
    o[q + 1] = c[t * 9 + 5];
    o[q + 2] = c[t * 9 + 8];
    o[q + 3] = binfo[t] >>> 2;
  }
  for (let k = 0; k < nc; k++) o[(1 + n + k) * 4] = rect[k * 8 + 4];
  return o;
}

export const bakeHide = (E, B) => withDetail(E, B, bakeHide0);
async function bakeHide0(E, B) {
  const g = E.g,
    dev = E.device,
    S = B.A.size,
    MIPS = 6;
  const [pg, pb, pr, pf, pm] = await Promise.all([
    g.render('c_hideG', GBUF(S), { targets: ['rgba32float'] }),
    g.compute('c_hideB', BAKE(B.lo, B.dim, B.eye)),
    g.compute('c_hideR', RESOLVE),
    g.compute('c_hideF', FILL),
    g.compute('c_hideM', MIP),
  ]);
  const g1 = g.tex(S, S, 'rgba32float', { render: 1 }),
    dz = g.tex(S, S, 'depth32float');
  const tmp = [];
  const sb = (d) => {
    const b = g.sbo(d.byteLength, d);
    tmp.push(b);
    return b;
  };
  const ub = (x, y = 0) => {
    const b = g.ubo(16);
    dev.queue.writeBuffer(b, 0, new Float32Array([x, y, 0, 0]));
    tmp.push(b);
    return b;
  };
  const gin = { c_cor: sb(B.A.corners), c_bin: sb(B.A.binfo), c_rect: sb(B.A.rect) },
    bind = pg.bind(gin);
  g.run((e) => {
    const p = e.beginRenderPass({
      colorAttachments: [g1].map((t) => ({
        view: t.view,
        loadOp: 'clear',
        storeOp: 'store',
        clearValue: [0, 0, 0, 0],
      })),
      depthStencilAttachment: { view: dz.view, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' },
    });
    p.setPipeline(pg.pipe);
    p.setBindGroup(0, bind);
    p.draw(B.A.binfo.length * 3);
    p.end();
  });
  dz.destroy();
  for (const b of Object.values(gin)) b.destroy();
  const ta = g.tex(S, S, 'rgba8unorm'),
    th = g.tex(S, S, 'rgba16float');
  const vb = sb(B.V);
  const tri = sb(triTable(B.A));
  const map = { c_v: vb, c_tri: tri, c_sc: sb(B.scales), c_cells: sb(B.cells), c_g1: g1, c_oa: ta, c_oh: th };
  for (let y = 0; y < S; y += 512) {
    g.dispatch(pb, { ...map, c_bu: ub(y) }, Math.ceil(S / 8), 64);
    if (y % 1024 === 512) await dev.queue.onSubmittedWorkDone();
  }
  for (const t of [map.c_sc, map.c_cells, ...(g.spent?.() || [])]) t.destroy();
  const N = g.tex(S, S, 'rgba8unorm', { mips: MIPS }),
    R = Math.min(S, 256),
    strip = g.tex(S, R, 'rgba8unorm');
  const copy = (a, b, y, h) =>
    g.run((e) => e.copyTextureToTexture({ texture: a.t }, { texture: b.t, origin: [0, y] }, [S, h]));
  const rm = { c_v: vb, c_tri: tri, c_ax: sb(B.axes), c_g1: g1, c_ia: ta, c_ih: th, c_oa: strip, c_on: N };
  for (let y = 0; y < S; y += R) {
    g.dispatch(pr, { ...rm, c_bu: ub(y) }, Math.ceil(S / 8), Math.ceil(R / 8));
    copy(strip, ta, y, Math.min(R, S - y));
  }
  await dev.queue.onSubmittedWorkDone();
  for (const t of [g1, th, vb, tri, strip]) t.destroy();
  g.resolved?.();
  const A = g.tex(S, S, 'rgba8unorm', { mips: MIPS });
  copy(ta, A, 0, S);
  const [ra, rn] = g.spare?.() || [ta, g.tex(S, S, 'rgba8unorm')];
  if (ra !== ta) ta.destroy();
  const steps = [1, 2, 4, 8, 16, 48];
  steps.forEach((st, i) => {
    const [sa, sn, da, dn] =
      i % 2 === 0 ? [A.mip(0), N.mip(0), ra.view, rn.view] : [ra.view, rn.view, A.mip(0), N.mip(0)];
    g.dispatch(
      pf,
      { c_ia: sa, c_in: sn, c_oa: da, c_on: dn, c_bu: ub(st, i === steps.length - 1 ? 1 : 0) },
      Math.ceil(S / 8),
      Math.ceil(S / 8),
    );
  });
  for (let m = 1; m < MIPS; m++) {
    const w = S >> m;
    g.dispatch(
      pm,
      { c_ia: A.mip(m - 1), c_in: N.mip(m - 1), c_oa: A.mip(m), c_on: N.mip(m) },
      Math.ceil(w / 8),
      Math.ceil(w / 8),
    );
  }
  await dev.queue.onSubmittedWorkDone();
  ra.destroy();
  rn.destroy();
  for (const b of tmp) b.destroy();
  return { A, N };
}
