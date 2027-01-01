export const KINDS = {
  0: ['egg', 130, 66],
  2: ['stalk', 24, 48],
  3: ['chilli', 44, 90],
  4: ['cane', 60, 30],
  5: ['steel', 128, 64],
  8: ['strip', 170, 11],
  9: ['leaf', 62, 152],
  10: ['meat', 64, 64],
  11: ['greens', 64, 64],
  12: ['noodle', 32, 64],
  15: ['cured', 64, 64],
  16: ['bulb', 64, 128],
};

const LIB = /* wgsl */ `
struct Detail { color: vec3f, rough: f32, height: f32, cavity: f32, metal: f32, variance: f32 };

var<private> gPer: vec2f;   //
var<private> gTx: f32;      //
var<private> gSeed: u32;
var<private> gVar: f32;
var<private> gRelief: f32;  //
var<private> gMid: f32; var<private> gKind: u32;    //
fn hsh(x: u32) -> u32 { var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; return (h >> 22u) ^ h; }
fn hc(c: vec2i, s: u32) -> u32 { return hsh((u32(c.x) * 1597334677u) ^ hsh(u32(c.y) * 3812015801u + s * 2654435761u + gSeed * 97u)); }
fn r1(h: u32) -> f32 { return f32(h & 0xffffffu) / 16777216.0; }
fn r4(h: u32) -> vec4f { let a = hsh(h ^ 0x68bc21ebu); let b = hsh(a ^ 0x02e5be93u); return vec4f(f32(a & 0xffffu), f32(a >> 16u), f32(b & 0xffffu), f32(b >> 16u)) / 65535.0; }
fn wrapc(c: vec2i, n: vec2i) -> vec2i { return ((c % n) + n) % n; }
fn cnt(sz: vec2f) -> vec2i { return max(vec2i(round(gPer / sz)), vec2i(1)); }

//
fn vn(q: vec2f, sz: vec2f, s: u32) -> f32 {
  let n = cnt(sz); let x = q / gPer * vec2f(n); let i = vec2i(floor(x)); let f = fract(x); let w = f * f * (3.0 - 2.0 * f);
  let a = r1(hc(wrapc(i, n), s)); let b = r1(hc(wrapc(i + vec2i(1, 0), n), s));
  let c = r1(hc(wrapc(i + vec2i(0, 1), n), s)); let d = r1(hc(wrapc(i + vec2i(1, 1), n), s));
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
}
fn fbm(q: vec2f, sz: vec2f, s: u32) -> f32 { return vn(q, sz, s) * 0.55 + vn(q, sz * 0.5, s + 1u) * 0.3 + vn(q, sz * 0.25, s + 2u) * 0.15; }

//
fn keep(w: f32) -> f32 { return smoothstep(0.7, 2.2, w / gTx); }

//
var<private> gZ: vec4f; var<private> gZs: u32; var<private> gZa: vec2f;
fn zone(sz: vec2f, lo: f32, hi: f32, s: u32, p0: f32, p1: f32) { gZ = vec4f(sz, lo, hi); gZs = s; gZa = vec2f(p0, p1); }
fn nozone() { gZa = vec2f(1.0, 1.0); gZs = 0u; }
fn dens(c: vec2f) -> f32 { if (gZs == 0u) { return 1.0; } return mix(gZa.x, gZa.y, smoothstep(gZ.z, gZ.w, fbm(c, gZ.xy, gZs))); }
//
//
var<private> gSm: f32; var<private> gK: f32; //
fn net(q: vec2f, sz: vec2f, s: u32, jit: f32) -> vec4f {
  let n = cnt(sz); let cs = gPer / vec2f(n); let x = q / cs; let i = vec2i(floor(x)); let f = fract(x);
  var best = 1e9; var mr = vec2f(0.0); var mc = vec2i(0); var id = 0u;
  for (var b = -1; b <= 1; b++) { for (var a = -1; a <= 1; a++) {
    let o = vec2i(a, b); let h = hc(wrapc(i + o, n), s); let r = r4(h);
    let d = vec2f(o) + 0.5 + (r.xy - 0.5) * jit - f; let l = dot(d, d);
    if (l < best) { best = l; mr = d; mc = o; id = h; } } }
  var e = 1e9; var eid = 0u; var acc = 0.0; let kk = gK * min(cs.x, cs.y);
  for (var b = -1; b <= 1; b++) { for (var a = -1; a <= 1; a++) {
    if (a == 0 && b == 0) { continue; }
    let o = mc + vec2i(a, b); let h = hc(wrapc(i + o, n), s); let r = r4(h);
    let d = vec2f(o) + 0.5 + (r.xy - 0.5) * jit - f; let g = normalize(d - mr);
    let ed = dot(0.5 * (mr + d), g) / length(g / cs);
    acc += exp(-max(ed, 0.0) / kk);
    if (ed < e) { e = ed; eid = hsh(min(id, h) ^ (max(id, h) * 31u)); } } }
  gSm = max(-kk * log(acc), 0.0);
  return vec4f(max(e, 0.0), sqrt(best) * min(cs.x, cs.y), r1(id), r1(eid));
}
//
//
fn strands(t: f32, along: f32, per: f32, perA: f32, pitch: f32, run: f32, s: u32) -> vec4f {
  let n = max(i32(round(per / pitch)), 1); let cw = per / f32(n);
  let x = t / cw; let i = i32(floor(x));
  //
  var best = vec4f(0.0);
  let m = max(i32(round(perA / run)), 1); let rl = perA / f32(m);
  for (var k = -1; k <= 1; k++) {
    let c = i + k; let cwr = ((c % n) + n) % n; let r = r4(hc(vec2i(cwr, 7), s));
    let y = along / rl + r.x * 5.0; let j = i32(floor(y)); let fy = fract(y);
    let r2 = r4(hc(vec2i(cwr, ((j % m) + m) % m), s + 1u));
    let env = sin(fy * 3.14159); let pres = smoothstep(0.0, 0.6, env) * step(0.25, r2.w);
    let ctr = f32(c) + 0.5 + (r.y - 0.5) * 0.6 + (r2.x - 0.5) * 0.5;
    let hw = (0.25 + 0.45 * r2.y) * (0.35 + 0.65 * pres);
    let d = abs(x - ctr) / hw;
    let pr = max(1.0 - d * d, 0.0) * pres;
    if (pr > best.x) { best = vec4f(pr, (1.0 - d) * hw * cw, r2.z, pres); }
  }
  return best;
}

//
fn soft(d: f32, hw: f32) -> f32 { let e = max(hw, gTx * 0.8); return (1.0 - smoothstep(e * 0.35, e * 1.45 + gTx * 0.5, d)) * min(1.0, hw / e); }

//
fn dots(q: vec2f, sz: vec2f, rad: vec2f, prob: f32, s: u32) -> vec2f {
  let n = cnt(sz); let cs = gPer / vec2f(n); let x = q / cs; let i = vec2i(floor(x)); let f = fract(x);
  var o = vec2f(0.0);
  for (var b = -1; b <= 1; b++) { for (var a = -1; a <= 1; a++) {
    let c = vec2i(a, b); let r = r4(hc(wrapc(i + c, n), s));
    if (r.w > prob) { continue; }
    let cc = vec2f(c) + 0.2 + 0.6 * r.xy;
    let R = mix(rad.x, rad.y, r.z * r.z);
    let l = length((f - cc) * cs);
    let Re = max(R, gTx * 0.8);
    if (l > Re * 1.5 + gTx) { continue; }
    if (r.w > prob * dens((vec2f(i) + cc) * cs)) { continue; }
    let m = (1.0 - smoothstep(Re * 0.55, Re * 1.3 + gTx * 0.3, l)) * min(1.0, (R * R) / (Re * Re));
    if (m > o.x) { o = vec2f(m, r1(hc(wrapc(i + c, n), s + 50u))); } } }
  return o;
}

//
fn egg(q: vec2f) -> Detail {
  var D = Detail(vec3f(1.0), 0.0, 0.0, 1.0, 0.0, 0.0);
  let t = q.y / gPer.y;
  //
  let crown = mix(0.8, 1.0, smoothstep(0.25, 0.7, t)) * smoothstep(0.06, 0.16, t) * (1.0 - smoothstep(0.86, 0.95, t));
  zone(vec2f(26.0, 22.0), 0.45, 0.68, 10u, 0.15, 1.0);
  let s1 = dots(q, vec2f(5.4, 5.5), vec2f(0.3, 0.52), 0.75, 61u);
  let s2 = dots(q + 1.7, vec2f(2.8, 2.8), vec2f(0.18, 0.28), 0.35, 62u);
  nozone();
  let sp = max(s1.x * mix(0.6, 1.0, s1.y), s2.x * mix(0.4, 0.75, s2.y)) * crown;
  D.color = mix(vec3f(1.0), vec3f(0.52, 0.36, 0.29), sp * 0.9);
  D.metal = sp;
  return D;
}

//
fn stalk(q: vec2f) -> Detail {
  var D = Detail(vec3f(1.0), 0.0, 0.0, 1.0, 0.0, 0.0);
  let x = q.x + (vn(q, vec2f(12.0, 24.0), 400u) - 0.5) * 1.0;
  let B = strands(x, q.y, gPer.x, gPer.y, 1.8, 48.0, 401u);
  let B2 = strands(x + 0.7, q.y + 3.0, gPer.x, gPer.y, 4.5, 48.0, 406u);
  let F = strands(x, q.y, gPer.x, gPer.y, 0.8, 16.0, 403u);
  let kf = keep(0.8);
  D.height = B.x * (0.04 + 0.05 * B.z) + B2.x * 0.4 * gMid + F.x * 0.015 * kf;
  var col = vec3f(1.0) * (1.0 + gMid * (0.3 * B2.x - 0.12)) * (1.0 + 0.1 * B.x * (B.z - 0.5));
  col = mix(col, vec3f(0.9, 0.96, 0.86), B.x * step(0.6, B.z) * 0.6);
  col *= 1.0 + (F.z - 0.5) * 0.06 * F.x * kf;
  D.color = col; D.rough = (B.z - 0.5) * 0.04 * B.x;
  D.cavity = 1.0 - 0.06 * (1.0 - B2.x);
  return D;
}

//
fn chilli(q: vec2f) -> Detail {
  var D = Detail(vec3f(1.0), 0.0, 0.0, 1.0, 0.0, 0.0);
  let M = gMid;
  let t = clamp(q.y / gPer.y, 0.0, 1.0);
  let sway = (vn(q, vec2f(14.0, 48.0), 510u) - 0.5) * 3.0;
  let x = q.x + sway;
  //
  let nl = 3.0; let lw = gPer.x / nl;
  let lx = x / lw + 0.08 * sin(t * 4.0 + 1.3 + f32(gSeed)) + f32(gSeed) * 0.37;
  let li = i32(floor(lx)); let lf = fract(lx);
  let lr = r4(hc(vec2i(((li % 3) + 3) % 3, 1), 520u));
  let lobe = pow(sin(lf * 3.14159), 0.7);
  let body = smoothstep(0.03, 0.15, t) * (1.0 - smoothstep(0.85, 1.0, t));
  var h = lobe * (2.0 + 0.8 * lr.x) * (0.4 + 0.6 * body) * M;
  let furrow = (1.0 - smoothstep(0.05, 0.32, min(lf, 1.0 - lf))) * body;
  var cav = 1.0 - 0.4 * furrow * M;
  var c = 1.0 + 0.12 * (lobe - 0.6) * M * body;
  c *= 1.0 - 0.15 * furrow * min(M, 1.2);
  var rel = h * 0.25;
  //
  var crease = 0.0;
  let n = 6; let cw = gPer.x / f32(n); let i = i32(floor(x / cw));
  for (var e = 0; e < 2; e++) {
    let y = select(q.y, gPer.y - q.y, e == 1);
    for (var k = -1; k <= 1; k++) {
      let cc = i + k; let cwr = ((cc % n) + n) % n;
      let r = r4(hc(vec2i(cwr, 3 + e), 525u)); let r2 = r4(hc(vec2i(cwr, 3 + e), 526u));
      if (r.w > 0.55) { continue; }
      let y0 = mix(4.0, 12.0, r.y); let L = mix(22.0, 42.0, r.z) * gPer.y / 96.0;
      let s = (y - y0) / L; if (s <= 0.0 || s >= 1.0) { continue; }
      let env = smoothstep(0.0, 0.2, s) * pow(1.0 - s, 0.7);
      let cx = (f32(cc) + 0.3 + 0.4 * r.x) * cw + (r2.x - 0.5) * 2.5 * s;
      let d = x - cx;
      let wd = mix(1.8, 2.6, r2.z) * (0.5 + 0.5 * env);
      let prof = exp(-(d * d) / (wd * wd));
      h -= mix(0.9, 1.4, r2.w) * env * prof * M;
      rel -= mix(0.9, 1.4, r2.w) * env * prof * M * 0.75;
      crease = max(crease, prof * env);
      cav -= 0.3 * prof * env * M;
    }
  }
  c *= 1.0 - 0.3 * crease * min(M, 1.2);
  //
  let wr2 = strands(x + 2.3, q.y, gPer.x, gPer.y, 3.6, 32.0, 560u);
  let wrk = wr2.x * smoothstep(0.45, 0.75, wr2.z) * body;
  rel -= wrk * 0.35 * M; c *= 1.0 - 0.14 * wrk * min(M, 1.2);
  var col = vec3f(c);
  //
  let W = strands(x, q.y, gPer.x, gPer.y, 6.0, 96.0, 550u);
  let W2 = strands(x + 1.1, q.y, gPer.x, gPer.y, 1.3, 40.0, 553u);
  let wax = W.x * smoothstep(0.5, 0.8, W.z) * lobe;
  let wax2 = W2.x * smoothstep(0.55, 0.85, W2.z);
  col = mix(col, col * vec3f(1.15, 1.3, 1.08), wax * 0.6 * min(M, 1.2));
  col = mix(col, col * vec3f(1.08, 1.2, 1.08), wax2 * 0.7);
  h += W.x * 0.06 + W2.x * 0.03;
  gRelief = rel + (W.x * 0.25 + W2.x * 0.08) * body;
  D.color = max(col, vec3f(0.05)); D.rough = -0.02 * wax + 0.03 * crease;
  D.height = h; D.cavity = cav; D.metal = wax;
  return D;
}

//
fn cane(q: vec2f) -> Detail {
  var D = Detail(vec3f(1.0), 0.0, 0.0, 1.0, 0.0, 0.0);
  let p = q + vec2f(0.0, (vn(q, vec2f(30.0, 12.0), 600u) - 0.5) * 0.8);
  let A = strands(p.y, p.x, gPer.y, gPer.x, 1.3, 30.0, 601u);
  let A2 = strands(p.y + 0.4, p.x + 7.0, gPer.y, gPer.x, 3.5, 60.0, 606u);
  let F = strands(p.y, p.x, gPer.y, gPer.x, 0.55, 12.0, 603u); let kf = keep(0.55);
  let gr = soft(abs(A.y), 0.1) * A.w * step(0.001, A.x);
  let gr2 = soft(abs(A2.y), 0.16) * A2.w * step(0.001, A2.x);
  let h = A.x * 0.07 * (0.6 + 0.8 * A.z) + A2.x * 0.14 + F.x * 0.02 * kf - gr * 0.03;
  var c = (1.0 + (A.z - 0.5) * 0.22 * A.x + (A2.z - 0.5) * 0.26 * A2.x) * (0.94 + 0.12 * A2.x) * (1.0 + (F.z - 0.5) * 0.14 * F.x * kf);
  c *= 1.0 - 0.16 * gr - 0.16 * gr2;
  //
  let col = vec3f(c, c * mix(1.0, c, 0.15), c * mix(1.0, c, 0.3));
  D.color = col; D.rough = (A2.z - 0.5) * 0.06 * A2.x + 0.04 * gr; D.height = h; D.cavity = 1.0 - 0.15 * gr - 0.15 * gr2;
  return D;
}

//
fn strip(q: vec2f, v: u32) -> Detail {
  var D = cane(q);
  let M = gMid;
  let s = clamp(q.y / gPer.y, 0.0, 1.0) * 2.0 - 1.0;
  let prof = sqrt(max(1.0 - s * s, 0.0));
  let gapE = smoothstep(0.45, 0.95, abs(s));
  var c = 1.0 + 0.1 * (prof - 0.75) * M;
  c *= 1.0 - 0.2 * gapE * min(M, 1.2);
  var h = prof * gPer.y * 0.07 * M;
  var cav = 1.0 - 0.5 * gapE * min(M, 1.3);
  if (v == 0u) {
    //
    let n = max(round(gPer.x / 18.0), 1.0); let ph = q.x / gPer.x * n + f32(gSeed) * 0.31;
    let und = cos(ph * 6.28319);
    let dip = smoothstep(0.2, 1.0, -und);
    c *= 1.0 - 0.15 * dip * min(M, 1.2);
    h += und * 0.8 * M; cav *= 1.0 - 0.4 * dip * min(M, 1.3);
  }
  if (v < 2u) {
    //
    let nx = fract(q.x / gPer.x * 2.0 + f32(gSeed) * 0.23) - 0.5; let nd = nx * gPer.x * 0.5;
    let collar = 1.0 - smoothstep(0.4, 1.6, abs(nd));
    let after = (1.0 - smoothstep(0.0, 5.0, nd)) * step(0.0, nd);
    c *= 1.0 - (0.15 * collar + 0.06 * after) * min(M, 1.3) * select(1.0, 0.0, v == 1u);
    h += collar * 0.4 * M;
  }
  if (v == 1u) {
    //
    let b = fract((s * 0.5 + 0.5) * 3.0); let bp = sin(b * 3.14159);
    let bi = floor((s * 0.5 + 0.5) * 3.0); let bt = r1(hc(vec2i(i32(bi), 9), 640u)) - 0.5;
    c *= (1.0 + (0.15 * (bp - 0.6) + 0.2 * bt) * M) * (1.0 - 0.2 * (1.0 - smoothstep(0.0, 0.4, bp)) * min(M, 1.2));
    h += bp * 0.25 * M; cav *= 1.0 - 0.25 * (1.0 - bp) * min(M, 1.3);
  }
  c = max(c, 0.1);
  D.color *= vec3f(c, c * mix(1.0, c, 0.1), c * mix(1.0, c, 0.2));
  D.height += h; D.cavity *= cav;
  return D;
}

//
fn steel(q: vec2f) -> Detail {
  var D = Detail(vec3f(1.0), 0.0, 0.0, 1.0, 0.0, 0.0);
  let p = q + vec2f(0.0, (vn(q, vec2f(64.0, 32.0), 700u) - 0.5) * 0.8);
  let P1 = strands(p.y, p.x, gPer.y, gPer.x, 8.0, 128.0, 701u);
  let P2 = strands(p.y + 2.0, p.x, gPer.y, gPer.x, 2.7, 64.0, 703u);
  let G1 = vn(p, vec2f(32.0, 1.0), 705u) - 0.5;
  let c = 1.0 + (P1.z - 0.5) * 0.5 * gMid * P1.x + (P2.z - 0.5) * 0.25 * P2.x + G1 * 0.2;
  D.color = vec3f(c); D.rough = (P1.z - 0.5) * 0.06 * P1.x + G1 * 0.03; D.height = G1 * 0.015 + P2.x * 0.02;
  return D;
}

//
//
var<private> gF: vec4f;

fn leafHalf(t: f32) -> f32 {
  let base = mix(0.035, 0.125, sqrt(smoothstep(0.0, 0.12, t))) * mix(1.0, 0.55, smoothstep(0.16, 0.45, t));
  let rib = 0.055 * pow(clamp(1.0 - (t - 0.36) / 0.6, 0.0, 1.0), 2.0) + 0.003;
  let r = mix(base, rib, smoothstep(0.3, 0.55, t));
  let s = clamp((t - 0.3) / 0.7, 0.0, 1.0);
  var b = 0.0;
  if (s > 0.0) { if (s < 0.6) { b = 0.285 * (0.5 - 0.5 * cos(3.14159 * pow(s / 0.6, 0.8))); } else { let k = (s - 0.6) / 0.4; b = 0.285 * pow(max(1.0 - k * k, 0.0), 0.42); } }
  b += r * (1.0 - smoothstep(0.4, 0.75, t));
  return min(0.295, max(max(r, b), 0.004)) / 0.6;
}
fn ribHalf(t: f32) -> f32 {
  let base = mix(0.035, 0.125, sqrt(smoothstep(0.0, 0.12, t))) * mix(1.0, 0.55, smoothstep(0.16, 0.45, t));
  let rib = 0.055 * pow(clamp(1.0 - (t - 0.36) / 0.6, 0.0, 1.0), 2.0) + 0.003;
  return mix(base, rib, smoothstep(0.3, 0.55, t)) / 0.6;
}
//
fn veinSeg(acc: vec4f, p: vec2f, a: vec2f, b: vec2f, wa: f32, wb: f32, la: f32, lb: f32) -> vec4f {
  let ab = b - a; let s = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
  let d = length(p - a - ab * s);
  if (d > wa + 5.0) { return acc; }
  let w = mix(wa, wb, s); let life = mix(la, lb, s);
  let we = max(w, gTx * 0.6);
  let cov = (1.0 - smoothstep(we * 0.2, we * 1.6 + gTx * 0.6, d)) * life * min(1.0, w / we);
  let nr = (1.0 - smoothstep(w * 0.5, w + 2.0 + 2.5 * min(w, 1.2), d)) * life;
  let fld = (w * 0.85 - d) - (1.0 - life) * 2.0;
  let core = (1.0 - smoothstep(0.0, we, d)) * life;
  return vec4f(max(acc.x, cov), max(acc.y, nr), max(acc.z, fld), max(acc.w, core));
}
fn heading(an: f32) -> vec2f { return vec2f(cos(an), sin(an)); }
//
fn branch(acc0: vec4f, p: vec2f, o: vec2f, an0: f32, len: f32, w0: f32, turn: f32, h: u32) -> vec4f {
  var acc = acc0;
  if (length(p - o) > len + 6.0) { return acc; }
  var a = o; var an = an0; let n = 6; let st = len / f32(n);
  var wa = w0; var la = 1.0;
  for (var i = 0; i < n; i++) {
    let r = r4(hc(vec2i(i, i32(h & 0xffffu)), 1110u));
    an = clamp(an + turn + (r.x - 0.5) * 0.25, 0.0, 1.45);
    let b = a + heading(an) * st;
    let s = f32(i + 1) / f32(n);
    let wb = w0 * mix(1.0, 0.15, s); let lb = 1.0 - smoothstep(0.45, 1.0, s) * 0.9;
    acc = veinSeg(acc, p, a, b, wa, wb, la, lb);
    if (i == 2 && w0 > 0.45 && r.y > 0.35) {
      //
      let sd = select(-1.0, 1.0, r.z > 0.5);
      var c = b; var cn = an + sd * 0.6; var cw = wb * 0.75;
      for (var j = 0; j < 3; j++) {
        cn = clamp(cn + 0.12 + (r.w - 0.5) * 0.3, -0.2, 1.45);
        let e = c + heading(cn) * st * 0.8; let sj = f32(j + 1) / 3.0;
        acc = veinSeg(acc, p, c, e, cw, wb * 0.75 * (1.0 - 0.8 * sj), lb * (1.0 - f32(j) / 3.0), lb * (1.0 - sj));
        c = e; cw = wb * 0.75 * (1.0 - 0.8 * sj);
      }
    }
    a = b; wa = wb; la = lb;
  }
  return acc;
}
//
fn veins(p: vec2f, side: i32) -> vec4f {
  var acc = vec4f(0.0, 0.0, -4.0, 0.0);
  let r0 = r4(hc(vec2i(99, side), 1100u));
  var y0 = gPer.y * (0.4 + 0.06 * r0.x);
  for (var k = 0; k < 6; k++) {
    let r = r4(hc(vec2i(k, side), 1101u)); let r2 = r4(hc(vec2i(k, side), 1102u));
    let t = y0 / gPer.y;
    if (t > 0.9) { break; }
    let y = y0;
    y0 += mix(10.0, 23.0, r.x) * mix(1.15, 0.75, smoothstep(0.5, 0.9, t));
    if (p.y < y - 10.0 || p.y > y + 75.0) { continue; }
    let reach = leafHalf(min(t + 0.08, 0.93)) * gPer.x;
    let len = max(reach * mix(1.05, 1.45, r.y), 12.0);
    let w0 = mix(1.9, 0.9, smoothstep(0.45, 0.88, t)) * mix(0.8, 1.2, r2.z);
    //
    let open = mix(0.25, 0.85, r.z) + 0.25 * smoothstep(0.65, 0.9, t);
    var an = open + 0.55;
    let turn = mix(0.05, 0.14, r.w);
    let n = 10; let st = len / f32(n);
    let f1 = 3 + i32(r2.x * 3.0); let f2 = f1 + 2 + i32(r2.y * 2.0);
    let sd1 = select(-1.0, 1.0, r2.w > 0.65);
    var a = vec2f(0.3, y - 2.0); var wa = w0 * 1.9; var la = 1.0; var shrink = 1.0;
    for (var i = 0; i < n; i++) {
      let q = r4(hc(vec2i(k * 16 + i, side), 1104u));
      if (i < 2) { an = mix(an, open, 0.6); } else { an += turn + (q.x - 0.5) * 0.16; }
      an = clamp(an, 0.0, 1.45);
      let b = a + heading(an) * st;
      let s = f32(i + 1) / f32(n);
      let wb = w0 * shrink * mix(1.0, 0.12, s) * (1.0 + 0.5 * (1.0 - smoothstep(0.0, 0.3, s)));
      let lb = 1.0 - smoothstep(0.55, 1.0, s) * 0.9;
      acc = veinSeg(acc, p, a, b, wa, wb, la, lb);
      if ((i == f1 && q.w > 0.15) || (i == f2 && q.w > 0.55)) {
        //
        let sd = select(-sd1, sd1, i == f1);
        let split = mix(0.5, 0.8, q.y);
        let bl = len * (1.0 - s) * mix(0.8, 1.15, q.z) + 3.0;
        acc = branch(acc, p, b, an + sd * split * 0.75, bl, wb * 0.8, select(0.12, 0.04, sd > 0.0), hc(vec2i(k * 16 + i, side), 1105u));
        an -= sd * split * 0.3; shrink *= 0.85;
      }
      a = b; wa = wb; la = lb;
    }
  }
  return acc;
}
fn leaf(q: vec2f) -> Detail {
  var D = Detail(vec3f(1.0), 0.0, 0.0, 1.0, 0.0, 0.0);
  let uv = q / gPer; let t = uv.y;
  let sx = (uv.x - 0.5) * gPer.x; let a = abs(sx);
  let hw = leafHalf(t) * gPer.x;
  let edge = clamp(a / max(hw, 1.0), 0.0, 1.2);
  let bl = smoothstep(0.2, 0.45, gF.w) * smoothstep(0.33, 0.42, t);
  let M = gMid; let M1 = min(M, 1.5);

  //
  let rw = max(ribHalf(t) * gPer.x, 1.5);
  let span = mix(max(ribHalf(min(t, 0.2)) * gPer.x, 8.0), max(rw * 1.3, 6.0), smoothstep(0.2, 0.6, t));
  let fan = sx / span;
  let nb = 2.2;
  let bx = fan * nb + 0.5 + 0.6 * (vn(vec2f(sx, q.y), vec2f(14.0, 70.0), 1000u) - 0.5);
  let bi = floor(bx); let bf = fract(bx);
  let br = r4(hc(vec2i(i32(bi) + 64, 5), 1001u));
  let run = (0.45 + 0.55 * smoothstep(0.2, 0.7, vn(vec2f(bi * 7.0 + 50.0, q.y), vec2f(3.0, 50.0), 1002u))) * (0.5 + 0.6 * br.z);
  let swell = sin(bf * 3.14159);
  let groove = 1.0 - smoothstep(0.02, 0.36, min(bf, 1.0 - bf));
  let fine = strands(sx + 40.0, q.y, 512.0, 512.0, 1.3, 40.0, 1003u);
  let sk = smoothstep(0.04, 0.14, t) * mix(1.0, 0.5, smoothstep(0.45, 0.8, t)) * run * M1;
  var sCol = vec3f(1.0) * (1.0 + 0.06 * swell * sk);
  sCol *= mix(vec3f(1.0), vec3f(0.8, 0.88, 0.75), clamp(groove * sk * 0.8, 0.0, 1.0));
  sCol *= 1.0 + (fine.z - 0.5) * 0.06 * fine.x;
  let sH = swell * 0.4 * sk + fine.x * 0.025;
  let sCav = 1.0 - 0.12 * groove * sk;
  let sRo = 0.0;

  //
  let rib = smoothstep(0.2, 0.85, gF.y);
  let w = vec2f(fbm(q, vec2f(14.0), 1010u), fbm(q, vec2f(14.0), 1015u)) - 0.5;
  let sid = select(0, 1, sx > 0.0);
  var VN = vec4f(0.0, 0.0, -4.0, 0.0);
  if (bl > 0.0 && t > 0.33) { VN = veins(vec2f(a, q.y) + w * 1.5 * smoothstep(2.0, 10.0, a), sid); }
  let inside = (1.0 - smoothstep(0.85, 1.05, edge)) * (1.0 - rib) * smoothstep(0.34, 0.44, t);
  let vein = VN.x * inside;
  let seam = VN.y * inside * (1.0 - VN.x);
  let vfar = mix(1.0, 0.6, smoothstep(0.35, 1.0, edge)) * min(M, 1.2);
  //
  var bCol = vec3f(1.0 - 0.18 * seam * vfar);
  bCol = mix(bCol, vec3f(1.9, 1.85, 1.35) * (0.9 + 0.2 * VN.w), clamp(vein * vfar, 0.0, 1.0));
  let bH = (-0.25 * vein - 0.2 * seam) * vfar;

  D.color = mix(sCol, bCol, bl);
  D.height = mix(sH, bH, bl);
  D.cavity = mix(sCav, 1.0 - 0.1 * seam, bl);
  D.rough = mix(sRo, 0.0, bl);
  D.metal = bl; //
  return D;
}

//
//
fn fibres(x: f32, y: f32, pitch: f32, run: f32, s: u32) -> vec3f {
  let n = max(i32(round(gPer.x / pitch)), 1); let cw = gPer.x / f32(n);
  let m = max(i32(round(gPer.y / run)), 1); let rl = gPer.y / f32(m);
  let t = x / cw; let i = i32(floor(t));
  var o = vec3f(0.0, 0.0, 0.5);
  for (var k = -1; k <= 1; k++) {
    let c = i + k; let cwr = ((c % n) + n) % n; let r = r4(hc(vec2i(cwr, 11), s));
    let yy = y / rl + r.x * 3.0; let j = i32(floor(yy)); let fy = fract(yy); let w = fy * fy * (3.0 - 2.0 * fy);
    let a = r4(hc(vec2i(cwr, ((j % m) + m) % m), s + 1u)); let b = r4(hc(vec2i(cwr, (((j + 1) % m) + m) % m), s + 1u));
    let e = mix(a, b, w);
    let ctr = f32(c) + 0.5 + (r.y - 0.5) * 0.5 + (e.x - 0.5) * 0.5;
    let hw = 0.45 + 0.4 * e.y;
    let d = (t - ctr) / hw;
    let pr = (0.5 + 0.5 * cos(clamp(d, -1.0, 1.0) * 3.14159)) * smoothstep(0.1, 0.7, e.w);
    if (pr > o.x) { o = vec3f(pr, clamp(d, -1.0, 1.0) * pr, mix(0.5, e.z, pr)); }
  }
  return o;
}
//
fn puffs(q: vec2f, sz: vec2f, s: u32) -> vec4f {
  let n = cnt(sz); let cs = gPer / vec2f(n); let x = q / cs; let i = vec2i(floor(x)); let f = fract(x);
  var h = 0.0; var o = vec2f(0.0); var id = 0.0;
  for (var b = -1; b <= 1; b++) { for (var a = -1; a <= 1; a++) {
    let c = vec2i(a, b); let r = r4(hc(wrapc(i + c, n), s));
    let d = f - (vec2f(c) + 0.2 + 0.6 * r.xy);
    let R = 0.45 + 0.3 * r.z;
    let w = exp(-dot(d, d) / (R * R) * 1.6) * (0.5 + 0.5 * r.w);
    h += w; o += d / R * w; id += r.w * w; } }
  return vec4f(h, o / max(h, 0.3), id / max(h, 0.05));
}

//
fn meat(q: vec2f) -> Detail {
  var D = Detail(vec3f(1.0), 0.0, 0.0, 1.0, 0.0, 0.0);
  let M = min(gMid, 1.5);
  let w = vec2f(vn(q, vec2f(30.0), 1300u), vn(q, vec2f(30.0), 1301u)) - 0.5;
  let p = q + w * 8.0;
  let A = fibres(p.x, p.y, 9.0, 30.0, 1302u);
  let B = fibres(p.x + 2.0, p.y, 3.0, 14.0, 1304u);
  let F = fibres(p.x, p.y + 4.0, 1.2, 8.0, 1306u);
  gK = 0.25; let N = net(p + w * 6.0, vec2f(14.0, 34.0), 1308u, 1.0);
  let fat = soft(N.x, 0.25 + 0.7 * N.w * N.w) * smoothstep(0.5, 0.8, N.w) * smoothstep(0.4, 0.65, vn(q, vec2f(16.0), 1309u));
  var c = 1.0 + M * (0.22 * (A.x - 0.45) + (A.z - 0.5) * 0.35);
  c *= 1.0 + (B.z - 0.5) * 0.2 + (F.z - 0.5) * 0.12;
  var col = vec3f(c, c * mix(1.0, c, 0.4), c * mix(1.0, c, 0.4));
  col = mix(col, vec3f(1.2, 1.6, 1.55), fat * 0.5 * min(M, 1.2));
  D.color = col; D.height = A.x * 0.5 * M + B.x * 0.08 + F.x * 0.02;
  D.cavity = 1.0 - 0.1 * (1.0 - A.x) * min(M, 1.2); D.rough = 0.04 * fat - 0.03 * A.x;
  return D;
}

//
fn greens(q: vec2f) -> Detail {
  var D = Detail(vec3f(1.0), 0.0, 0.0, 1.0, 0.0, 0.0);
  let M = min(gMid, 1.5);
  let cell = gPer * 0.5; let ci = floor(q / cell); let l = q / cell - ci;
  let sx = (l.x - 0.5) * cell.x; let a = abs(sx); let y = (1.0 - l.y) * cell.y;
  let side = ci.x * 2.0 + ci.y + select(0.0, 7.0, sx > 0.0);
  let w = vec2f(vn(q, vec2f(20.0), 1400u), vn(q, vec2f(20.0), 1401u)) - 0.5;
  //
  let V = vec2f(a * 0.8 + y * 0.6, y * 0.8 - a * 0.6 - 0.006 * a * a) + w * 5.0 + side * 31.0;
  let P = puffs(V, vec2f(16.0, 12.0), 1402u);
  let P2 = puffs(V + 3.0, vec2f(6.0, 5.0), 1403u);
  gK = 0.25; let N = net(V, vec2f(9.0, 7.0), 1404u, 0.95);
  let vn1 = soft(N.x, 0.22 + 0.15 * N.w) * smoothstep(0.35, 0.7, N.w);
  let rib = 1.0 - smoothstep(2.0, 7.0, a);
  let k = (1.0 - rib) * mix(0.7, 1.3, vn(q, vec2f(40.0), 1405u));
  let c = 1.0 + M * k * (0.25 * (P.x - 0.6) + 0.3 * (P.w - 0.5));
  var col = vec3f(c * mix(1.0, c, 0.2), c, c);
  col = mix(col, vec3f(1.25, 1.22, 1.1), vn1 * 0.35 * (1.0 - rib));
  //
  let F = fibres(q.x, q.y, 1.5, 30.0, 1406u);
  col *= 1.0 + (F.z - 0.5) * 0.15 * rib;
  D.color = col; D.height = (P.x * 1.0 + P2.x * 0.2) * M * k;
  D.cavity = 1.0 - 0.15 * (1.0 - min(P.x, 1.0)) * k * min(M, 1.2); D.rough = -0.03 * P.x * k;
  return D;
}

//
fn noodle(q: vec2f) -> Detail {
  var D = Detail(vec3f(1.0), 0.0, 0.0, 1.0, 0.0, 0.0);
  let M = min(gMid, 1.5);
  let x = q.x + (vn(q, vec2f(16.0, 40.0), 1500u) - 0.5) * 2.0;
  let A = fibres(x, q.y, 3.5, 40.0, 1501u);
  let B = fibres(x + 1.3, q.y + 5.0, 1.4, 20.0, 1503u);
  let sauce = smoothstep(0.4, 0.75, vn(q, vec2f(10.0, 30.0), 1505u));
  let c = 1.0 + M * (0.18 * (A.x - 0.45) + (A.z - 0.5) * 0.35) + (B.z - 0.5) * 0.1;
  var col = vec3f(c, c * mix(1.0, c, 0.25), c * mix(1.0, c, 0.5));
  col *= mix(vec3f(1.0), vec3f(0.85, 0.75, 0.68), sauce * 0.6 * min(M, 1.2));
  D.color = col; D.height = A.x * 0.25 * M + B.x * 0.03; D.cavity = 1.0 - 0.12 * (1.0 - A.x) * min(M, 1.2);
  D.rough = -0.05 * sauce + 0.03 * (1.0 - A.x);
  return D;
}

//
fn cured(q: vec2f) -> Detail {
  var D = Detail(vec3f(1.0), 0.0, 0.0, 1.0, 0.0, 0.0);
  let M = min(gMid, 1.5);
  let P = puffs(q, vec2f(12.0, 12.0), 1800u);
  let c = 1.0 + M * (0.1 * (P.x - 0.6) + (P.w - 0.5) * 0.25);
  D.color = vec3f(c, c * mix(1.0, c, 0.3), c * mix(1.0, c, 0.3));
  D.height = P.x * 0.3 * M; D.cavity = 1.0 - 0.06 * (1.0 - min(P.x, 1.0));
  return D;
}

//
fn bulb(q: vec2f) -> Detail {
  var D = Detail(vec3f(1.0), 0.0, 0.0, 1.0, 0.0, 0.0);
  let M = min(gMid, 1.5);
  let x = q.x + (vn(q, vec2f(20.0, 60.0), 1900u) - 0.5) * 2.0;
  let A = fibres(x, q.y, 7.0, 90.0, 1901u);
  let B = fibres(x + 1.0, q.y, 2.4, 60.0, 1903u);
  let F = fibres(x, q.y + 7.0, 1.0, 30.0, 1905u);
  let c = 1.0 + M * (0.16 * (A.x - 0.45) + (A.z - 0.5) * 0.35) + (B.z - 0.5) * 0.2 + (F.z - 0.5) * 0.1;
  D.color = vec3f(c, c * mix(1.0, c, 0.2), c * mix(1.0, c, 0.3));
  D.height = A.x * 0.35 * M + B.x * 0.06 + F.x * 0.02;
  D.rough = (B.z - 0.5) * 0.06; D.cavity = 1.0 - 0.08 * (1.0 - A.x);
  return D;
}

`;

export function detailCode(kinds = Object.keys(KINDS).map(Number)) {
  const size = kinds
    .map((k) => `case ${k}u: { return vec2f(${KINDS[k][1].toFixed(1)}, ${KINDS[k][2].toFixed(1)}); }`)
    .join(' ');
  const call = kinds.map((k) => `case ${k}u: { D = ${KINDS[k][0]}(q${k === 8 ? ', gKind' : ''}); }`).join(' ');
  return (
    LIB +
    `
fn extent(kind: u32) -> vec2f { switch kind { ${size} default: { return vec2f(64.0); } } }
//
fn detailIn(p: vec2f, texel: f32, part: u32) -> Detail {
  let kind = part >> 4u; gSeed = part & 15u; gTx = max(texel * 1000.0, 1e-3); gVar = 0.0; gRelief = 0.0; gK = 0.16;
  nozone(); if (gMid <= 0.0) { gMid = 1.0; }
  let q = p * 1000.0;
  var D = Detail(vec3f(1.0), 0.0, 0.0, 1.0, 0.0, 0.0);
  switch kind { ${call} default: {} }
  D.height *= 0.001; D.variance = gVar; D.cavity = clamp(D.cavity, 0.0, 1.0);
  return D;
}
fn detail(p: vec2f, texel: f32, part: u32) -> Detail { gPer = extent(part >> 4u); return detailIn(p, texel, part); }
`
  );
}
export const DETAIL = detailCode();
