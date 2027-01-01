import * as FH from '../l2/feat-hard.js';
const F = (v) => (+v).toFixed(6),
  HW = FH.HULL.w,
  HH = FH.HULL.h,
  TEXEL = 14e-5,
  SLOPE = 1.25,
  NI = 3,
  GUT = 0.012,
  HC = [HW + 2 * GUT, HH / 2 + 2 * GUT],
  HCOLS = 12,
  AW = HCOLS * HC[0],
  DP = [1.8, 1.8 / 0.866],
  DY = 3 * HC[1],
  PS = 0.44,
  ASP = [1.1, 1.4, 1.9],
  PC = [0.86, 0.46],
  PCOLS = 4,
  NSET = 2,
  PY = DY + DP[1] + 2 * GUT,
  GY = PY + Math.ceil((NSET * 18) / PCOLS) * PC[1],
  GS = [AW / 4, 0.64],
  AH = GY + 3 * GS[1];
function noise() {
  const d = new Uint8Array(262144);
  let s = 12345;
  const r = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296,
    layer = (oct) => {
      const o = new Float32Array(65536);
      for (const [n, a] of oct) {
        const L = Float32Array.from({ length: n * n }, r);
        for (let y = 0; y < 256; y++) {
          const fy = (y / 256) * n,
            iy = fy | 0;
          let ty = fy - iy;
          ty = ty * ty * (3 - 2 * ty);
          const y0 = iy * n,
            y1 = ((iy + 1) % n) * n;
          for (let x = 0; x < 256; x++) {
            const fx = (x / 256) * n,
              ix = fx | 0;
            let tx = fx - ix;
            tx = tx * tx * (3 - 2 * tx);
            const x1 = (ix + 1) % n,
              p = L[y0 + ix] + (L[y0 + x1] - L[y0 + ix]) * tx,
              q = L[y1 + ix] + (L[y1 + x1] - L[y1 + ix]) * tx;
            o[y * 256 + x] += (p + (q - p) * ty) * a;
          }
        }
      }
      let m = 0,
        v = 0;
      for (const x of o) m += x;
      m /= o.length;
      for (const x of o) v += (x - m) ** 2;
      return ((v = Math.sqrt(v / o.length)), o.map((x) => 0.5 + ((x - m) / v) * 0.18));
    },
    ch = [
      layer([
        [4, 1],
        [8, 0.6],
        [16, 0.35],
        [32, 0.2],
      ]),
      layer([
        [8, 1],
        [16, 0.6],
        [32, 0.4],
        [64, 0.25],
      ]),
      layer([
        [32, 1],
        [64, 0.7],
        [128, 0.5],
      ]),
      Float32Array.from({ length: 256 * 256 }, r),
    ];
  for (let i = 0; i < 256 * 256; i++)
    for (let c = 0; c < 4; c++) d[i * 4 + c] = Math.max(0, Math.min(255, ch[c][i] * 255));
  return d;
}
const GEN =
    FH.WGSL +
    `
var<private> T: f32;
var<private> one: i32 = 1;
var<private> needG: bool = true;
const Z = 128.0 / 255.0;
fn hs(c: vec2i, s: u32) -> vec4f {
  var x = (bitcast<u32>(c.x) * 1597334677u) ^ (bitcast<u32>(c.y) * 3812015801u) ^ (s * 2654435761u);
  x = (x ^ (x >> 16u)) * 0x7feb352du; x = (x ^ (x >> 15u)) * 0x846ca68bu; x ^= x >> 16u;
  let y = (x ^ 0x9e3779b9u) * 0x85ebca6bu; let z = y ^ (y >> 13u);
  return vec4f(f32(x & 65535u), f32(x >> 16u), f32(z & 65535u), f32(z >> 16u)) / 65535.0;
}
fn nz(p: vec2f) -> vec4f { return (tx_map(0u, p) - 0.5) * 5.5; }
fn fg(p: vec2f, s: f32) -> vec2f {
  let a = nz(vec2f(p.x * 0.8 - p.y * 0.6, p.x * 0.6 + p.y * 0.8) * s); let b = nz(vec2f(p.x * 0.28 + p.y * 0.96, p.y * 0.28 - p.x * 0.96) * s * 0.731 + 0.37);
  return vec2f(a.z + b.y, a.y - b.z) * 0.75;
}
fn fd(s: f32) -> f32 { return smoothstep(1.0, 2.5, s / T); }
fn st(d: f32) -> f32 { return saturate(0.5 - d / T); }
fn ln(d: f32, w: f32) -> f32 { let e = T * 0.5; return saturate((min(d + e, w) - max(d - e, -w)) / T); }

struct G { h: f32, g: vec2f, c: f32, w: f32 };

fn grain(p: vec2f) -> vec2f {
  let a = nz(p * vec2f(0.35, 9.0)).x;
  let b = nz(p * vec2f(1.3, 40.0) + 0.37).y * fd(0.004);
  let c = nz(p * vec2f(4.0, 160.0) + 0.71).z * fd(0.0012) + nz(p * vec2f(9.0, 420.0) + 0.13).y * fd(0.0005);
  let lane = p.y / 0.011; let li = i32(floor(lane));
  let tr = (hs(vec2i(li, i32(floor(p.x / 0.7 + hs(vec2i(li, 3), 5u).x))), 6u).x - 0.5) * fd(0.011);
  return vec2f(a * 0.5 + b * 0.45 + c * 0.5 + tr * 0.8, (b * 0.5 + c) * 0.03);
}
fn cut(ph: f32) -> vec2f { let x = fract(ph) * 2.0 - 1.0; return vec2f(x * x * 1.5 - 0.5, 3.0 * x); }
fn mill(p: vec2f, W: f32) -> vec3f {
  let row = floor(p.y / W); let y = p.y - (row + 0.5) * W; let r = hs(vec2i(i32(row), 1), 40u);
  let arc = sqrt(W * W * 0.5625 - y * y); let dir = select(1.0, -1.0, (i32(row) & 1) == 1);
  let q = p.x * dir + arc + r.x;
  let stp = ln(W * 0.5 - abs(y), 0.0006);
  var c = ((r.y - 0.5) * 0.07 + (y / W) * dir * 0.05) * fd(W) - stp * 0.06; var g = 0.0; var pf = 0.0009;
  for (var i = 0; i < 2 + one; i++) {
    let k = fd(pf); let h = hs(vec2i(i32(floor(q / pf)), i32(row)), 41u + u32(i)); let cf = cut(q / pf);
    c += ((h.y - 0.5) * 0.07 + cf.x * 0.03) * k; g += cf.y * 0.017 * (0.4 + h.x) * k; pf *= 4.2;
  }
  return vec3f(c, vec2f(dir, -y / arc) * g + vec2f(0.0, sign(y) * stp * 0.12));
}
fn scuff(p: vec2f, cell: f32, dens: f32, s: u32) -> vec2f {
  let cs = vec2f(cell * 1.3, cell * 0.55); var o = vec2f(0.0);
  let cl = saturate(0.5 + nz(p / (cell * 14.0) + f32(s) * 0.137).x * 0.6);
  for (var m = 0; m < 7 + one; m++) {
    let lay = m >> 2; let x = p / cs + f32(lay) * vec2f(0.5, 0.37); let c = vec2i(floor(x - 0.5)) + vec2i(m & 1, (m >> 1) & 1);
    let sd = s + u32(lay) * 50u; let r = hs(c, sd);
    if (r.x > dens * (0.15 + 1.5 * cl * cl)) { continue; }
    let r2 = hs(c, sd + 7u);
    let q0 = (x - (vec2f(c) + 0.5 + (r.yz - 0.5) * 0.14)) * cs;
    let an = (r.w - 0.5) * 0.4; let d = vec2f(cos(an), sin(an));
    let q = vec2f(dot(q0, d), dot(q0, vec2f(-d.y, d.x)));
    let L = cs.x * (0.22 + 0.2 * r2.x); let W = cs.y * (0.12 + 0.2 * r2.y);
    let t = q.x / L; let v = q.y - (r2.z - 0.5) * 0.4 * W * t * t;
    if (abs(t) > 1.0 || abs(v) > W) { continue; }
    let env = sqrt((1.0 - t * t) * (1.0 - v * v / (W * W)));
    o.y = max(o.y, env * (0.4 + 0.6 * r2.w));
    let lane = max(W / 3.0, 0.005); let li = floor(v / lane); let l = hs(c + vec2i(i32(li) * 131, 17), sd + 3u);
    if (l.z < 0.45) { continue; }
    let t0 = (l.x - 0.5) * 1.0; let tt = (t - t0) / ((0.3 + 0.7 * l.y) * (1.0 - abs(t0)));
    if (abs(tt) < 1.0) {
      let ww = lane * (0.08 + 0.22 * l.w) * (1.0 - tt * tt);
      o.x = max(o.x, ln(v - (li + 0.5 + 0.2 * (l.z - 0.5)) * lane, ww) * (0.5 + 0.5 * fract(l.y * 7.3)));
    }
  }
  return o;
}
fn flakes(p: vec2f, cell: f32, s: u32) -> f32 {
  let x = p / cell; let i = vec2i(floor(x - 0.5)); var o = -1.0;
  for (var m = 0; m < 3 + one; m++) {
    let c = i + vec2i(m & 1, m >> 1); let r = hs(c, s); let r2 = hs(c, s + 5u);
    let q = (x - (vec2f(c) + 0.25 + 0.5 * r.yz)) / vec2f(1.0 + 0.8 * r2.x, 1.0);
    let R = 0.12 + 0.36 * r.x * r.x;
    let th = atan2(q.y, q.x) / 1.0472 + r2.z * 6.0; let k = floor(th);
    let rr = R * (0.65 + 0.45 * hs(c + vec2i(i32(k) * 7, 3), s + 9u).x);
    o = max(o, rr - length(q) * cos((fract(th) - 0.5) * 1.0472) - (1.0 - r2.y) * 0.4);
  }
  return o;
}
fn bolt(b: vec2f, R: f32, r: f32, ph: bool) -> vec3f {
  let l = length(b) / R;
  if (l > 2.2) { return vec3f(0.0, 1.0, 0.0); }
  let cs = vec2f(cos(r * 6.283), sin(r * 6.283)); let q = abs(vec2f(dot(b, cs), dot(b, vec2f(-cs.y, cs.x)))) / R;
  let head = st((l - 1.0) * R); let ring = st((l - 1.55) * R);
  let rec = st(select(max(q.x * 0.866 + q.y * 0.5, q.y) - 0.42, max(min(q.x, q.y) - 0.11, l - 0.62), ph) * R);
  let h = sqrt(max(1.0 - l * l, 0.0)) * R * 0.45 + R * 0.08 * ring - rec * R * 0.35;
  let c = mix(1.0, 0.45, ring) * (1.0 - ln((l - 1.05) * R, R * 0.1) * 0.6);
  return vec3f(h, mix(c, 1.0 - rec * 0.75, head), head);
}
fn weld(d: f32, a: f32, w: f32, s: f32) -> vec3f {
  let n = nz(vec2f(a * 3.0 + s, s)).x;
  let ww = w * (1.0 + n * 0.06); let x = d / ww;
  let inside = st((abs(x) - 1.0) * ww);
  let pitch = w * 0.55; let ph = (a + x * x * w * 0.7) / pitch + n * 0.3;
  let k = fd(pitch); let rp = fract(ph);
  let crown = sqrt(max(1.0 - x * x, 0.0));
  let h = crown * w * 0.28 + (rp - 0.5) * w * 0.05 * k * crown;
  let toe = ln((abs(x) - 1.08) * ww, w * 0.12);
  let band = 1.0 - smoothstep(w * 3.2, w * 4.2, abs(d) + n * w * 0.3);
  let gr = nz(vec2f(a * 30.0, d * 8.0)).y * 0.04;
  var c = 1.0 + band * (0.07 + gr);
  c *= 1.0 - (1.0 - smoothstep(w * 1.1, w * 2.2, abs(d))) * 0.10;
  c = mix(c, 0.80 + (rp - 0.5) * 0.25 * k + n * 0.04, inside) * (1.0 - toe * 0.35);
  return vec3f(h, c, band);
}

fn gHull(p: vec2f, v: i32, n: i32, k: i32) -> G {
  var o: G;
  let id = vec2i(v * 7 + n, k);
  let l = vec2f(p.x, p.y - select(-fh_HP, fh_HP, k == 1));
  let f = fh_hullField(l, v);
  let e = fh_HH * 0.5 - 0.070 - abs(p.y);
  let uv = p + vec2f(f32(v) * 1.37 + f32(n) * 0.71, f32(k) * 2.3);
  let fl = hs(id, 103u);
  let vert = n == 1;
  let gr = grain(select(uv, uv.yx, vert));
  let inside = st(f);
  var g = select(vec2f(0.0, gr.y), vec2f(gr.y, 0.0), vert);
  var tc = gr.x * 0.08;
  if (f < 0.004) {
    let mode = (v + n) % 3;
    var m = mill(select(l, l.yx, mode == 1) + fl.yz, 0.04);
    if (mode == 1) { m = m.xzy; }
    if (mode == 0) { m = vec3f(((hs(vec2i(i32(floor(-f / 0.016)), v), 104u).x - 0.5) * 0.10 + cut(-f / 0.016).x * 0.06) * fd(0.016), 0.0, 0.0); }
    tc = mix(tc, m.x * 1.5, inside); g = mix(g, m.yz, inside);
  }
  let w = max(0.010, T * 2.0);
  o.h = -0.012 * (1.0 - smoothstep(-w, 0.001, f));
  var c = mix(1.22, 0.78, inside) * (1.0 + tc * 1.4);
  let foot = ln(f + w + 0.003, 0.005);
  let occ = (1.0 - smoothstep(0.0, 0.05, -f)) * inside;
  c *= (1.0 - foot * 0.35) * (1.0 - occ * 0.15);
  c *= 1.0 + ln(f - 0.003, 0.004) * 0.25;
  if (f < 0.0) {
    c *= 1.0 - inside * 0.42 * smoothstep(-0.01, 0.01, fh_hullField(l + vec2f(0.0, 0.04), v));
  }
  let mid = v == 3;
  if (mid || (abs(p.x) < 0.115 && abs(p.y) < 0.04)) {
    let wd = weld(select(abs(p.y) - 0.021, p.x, mid), select(uv.x, uv.y, mid), select(0.005, 0.012, mid), f32(n));
    let on = select(1.0 - smoothstep(0.028, 0.036, abs(p.y)), 1.0, mid);
    o.h += wd.x * on; c *= mix(1.0, (1.0 + (wd.y - 1.0) * select(1.3, 2.0, mid)) * select(1.0, 0.85, mid), on);
    if (mid) {
      let pl = length(vec2f(abs(p.x) - 0.06, (fract(p.y / 0.06) - 0.5) * 0.06)); let pw = step(abs(p.y), 0.36);
      c *= 1.0 - (st(pl - 0.007) * 0.35 + ln(pl - 0.009, 0.002) * 0.3) * pw; o.h -= st(pl - 0.007) * 0.001 * pw;
      g *= 1.0 - wd.z;
    }
  }
  o.h -= 0.004 * (1.0 - smoothstep(0.003, 0.010, abs(e)));
  c *= 1.0 - ln(e, 0.0035) * 0.75;
  let sc = scuff(select(uv, uv.yx, n == 2), 0.16, select(0.15, 0.9, n == 2), 110u);
  c *= 1.0 + sc.x * 0.4 - sc.y * 0.18;
  var bo = p - vec2f(select(1.0, -1.0, p.x < 0.0) * (fh_HX + 0.015), clamp(fh_rnd(p.y / 0.09), -3.0, 3.0) * 0.09); let be = vec2f(p.x - clamp(floor(p.x / 0.045 + 0.5), -1.0, 1.0) * 0.045, p.y - sign(p.y) * (fh_HP + fh_HF + 0.015));
  if (dot(be, be) < dot(bo, bo)) { bo = be; }
  let bt = bolt(bo, 0.0065 * (1.0 + 0.4 * smoothstep(0.001, 0.004, T)), hs(vec2i(floor((p - bo) * 50.0)) + id * 31, 111u).x, n == 1);
  o.h += bt.x; c = mix(c * bt.y, 1.5 * bt.y, bt.z); g *= 1.0 - bt.z;
  needG = (f > -w - 0.01 && f < 0.01) || length(bo) < 0.02 || abs(e) < 0.02 || (v == 3 && abs(p.x) < 0.075) || abs(p.y) < 0.035;
  o.g = g; o.c = c; o.w = saturate(0.8 + o.h / 0.02);
  return o;
}

fn gPlate(p: vec2f, cs: vec2f, v: i32, pset: i32, id: i32) -> G {
  var o: G; let metal = pset == 1;
  let f = fh_plateField(p, cs, 1.0, v);
  let r = hs(vec2i(id, 0), 201u);
  let ins = cs * 0.5 - 0.025; let stp = 2.0 * ins / max(floor(2.0 * ins / 0.1 + 0.5), vec2f(1.0));
  let sg = select(vec2f(1.0), vec2f(-1.0), p < vec2f(0.0));
  let cc = clamp(floor((p + ins) / stp + 0.5) * stp - ins, -ins, ins);
  let b1 = p - vec2f(sg.x * ins.x, cc.y); let b2 = p - vec2f(cc.x, sg.y * ins.y);
  let b = select(b2, b1, dot(b1, b1) < dot(b2, b2));
  let ed = cs * 0.5 - abs(p); let e = min(ed.x, ed.y);
  let w = max(0.010, T * 2.0);
  o.h = -0.010 * (1.0 - smoothstep(-w, 0.001, f)) - 0.003 * (1.0 - smoothstep(0.0035, 0.0095, e));
  let inside = st(f);
  let q = p + r.xy * 9.0;
  var c = mix(1.18, 0.84, inside);
  if (metal) {
    let gr = grain(q); let m = mill(q, 0.04);
    c *= 1.0 + mix(gr.x * 0.09, m.x * 1.5, inside);
    o.g = mix(vec2f(0.0, gr.y), m.yz, inside);
  } else {
    let k = fd(0.003); let n1 = nz(q * 6.0); let n2 = nz(q * 6.0 + 0.5);
    o.g = vec2f(n1.y, n2.y) * 0.025 * k;
    c *= 1.0 + nz(q * 1.5).x * 0.025 + n1.z * 0.015 * k;
  }
  let foot = ln(f + w + 0.003, 0.005);
  let occ = (1.0 - smoothstep(0.0, 0.04, -f)) * inside;
  c *= (1.0 - foot * 0.4) * (1.0 - occ * 0.2);
  c *= 1.0 + ln(f - 0.003, 0.004) * 0.2;
  c *= 1.0 - ln(e, 0.005) * 0.8;
  let sc = scuff(q, 0.16, 0.5, 203u + u32(id));
  let rub = (1.0 - smoothstep(0.0, 0.006, abs(f - 0.002))) * smoothstep(0.3, 1.2, nz(q * 3.0).y);
  c *= 1.0 + select(-sc.x * 0.18 - sc.y * 0.06, sc.x * 0.25 - sc.y * 0.08, metal) + rub * 0.13;
  let bt = bolt(b, 0.0075 * (1.0 + 0.25 * smoothstep(0.001, 0.004, T)), hs(vec2i(floor((p - b) * 100.0)) + id * 977, 204u).x, r.w >= 0.5);
  o.h += bt.x; c = mix(c * bt.y, bt.y, bt.z); o.g *= 1.0 - bt.z;
  needG = (f > -w - 0.01 && f < 0.01) || length(b) < 0.02 || e < 0.02;
  o.c = c; o.w = saturate(0.8 + o.h / 0.02);
  return o;
}

fn gDeck(p: vec2f) -> G {
  var o: G;
  let bs = (fract(vec3f(p.x, p.x * 0.5 + p.y * 0.866, p.x * 0.5 - p.y * 0.866) / 0.9 + 0.5) - 0.5) * 0.9; let ba = abs(bs);
  let bd = min(ba.x, min(ba.y, ba.z));
  let gd = fh_grate(p); let f = min(gd, bd - 0.075);
  let fl = st(bd - 0.075); let bar = st(f);
  o.h = -0.008 * smoothstep(-0.009, 0.001, f);
  let sc = scuff(vec2f(p.y, p.x), 0.25, 0.6, 302u);
  let g3 = p / 0.1; let t3 = fract(vec3f(g3.y * 1.1547005, g3.x + g3.y * 0.5773503, g3.x - g3.y * 0.5773503));
  let a3 = min(t3, 1.0 - t3);
  var al = p.x; if (a3.y < a3.x && a3.y < a3.z) { al = dot(p, vec2f(-0.5, 0.866)); } else if (a3.z < a3.x) { al = dot(p, vec2f(0.5, 0.866)); }
  let ks = fd(0.012); let sr = cut(al / 0.012);
  var c = 1.0 + sr.x * 0.12 * ks * (1.0 - fl) + fg(p, 16.0).x * 0.05 * fd(0.0015);
  o.h += sr.x * 0.0008 * ks * (1.0 - fl) * bar;
  c *= 1.0 + ((1.0 - smoothstep(-0.012, -0.004, gd)) - 0.4) * (1.0 - fl) * 0.45;
  c *= 1.0 + sc.x * 0.6 + sc.y * 0.2;
  var fc = c * 0.92 * (1.0 - ln(bd - 0.05, 0.004) * 0.7) * (1.0 + ln(bd - 0.072, 0.003) * 0.3);
  var along = p.y; if (ba.y <= bd) { along = dot(p, vec2f(0.866, -0.5)); } else if (ba.z <= bd) { along = dot(p, vec2f(0.866, 0.5)); }
  let bb = vec2f((fract(along / 0.15) - 0.5) * 0.15, bd - 0.062);
  let second = max(min(ba.x, ba.y), min(max(ba.x, ba.y), ba.z));
  if (second > 0.11) { let bt = bolt(bb, 0.008, hs(vec2i(i32(floor(along / 0.15)), 0), 303u).x, false); o.h += bt.x; fc = mix(fc * bt.y, 1.9 * bt.y, bt.z); }
  fc *= 1.0 + grain(vec2f(along, bd)).x * 0.06;
  o.c = mix(c, fc, fl);
  o.w = saturate(mix(0.8 - 0.75 * smoothstep(-0.002, 0.010, f), 0.05 + 0.75 * bar, smoothstep(0.0015, 0.003, T)) + max(o.h, 0.0) * 20.0);
  return o;
}

fn lines(p: vec2f, s: u32) -> vec2f {
  var o = vec2f(0.0); var w = 0.0005; var a = 0.10;
  for (var i = 0; i < 2 + one; i++) {
    let k = fd(w * 1.6);
    if (k > 0.0) {
      let y = p.y / w; let li = i32(floor(y)); let fy = smoothstep(0.0, 1.0, fract(y));
      let r0 = hs(vec2i(li, i), s); let r1 = hs(vec2i(li + 1, i), s);
          let v = mix(r0.x, r1.x, fy) - 0.5;
      o += vec2f(v * a * 1.3, (r1.x - r0.x) * 0.08) * k;
    }
    w *= 2.6; a *= 0.6;
  }
  return o;
}
fn gFin(p: vec2f, k: i32) -> G {
  var o: G; o.c = 1.0; needG = false;
  let q = p + f32(k) * 3.7;
  let n1 = fg(q, 12.0); let kf = fd(0.0012);
  var gr = vec2f(0.0); var sc = vec2f(0.0); var m = vec3f(0.0);
  if (k == 0 || k == 4 || (k > 6 && k < 10)) { gr = grain(q); }
  if (k < 6 || k > 9) { sc = scuff(select(q, p.yx, k == 10), select(select(0.18, 0.25, k == 3), 0.08, k == 4 || k == 10), select(select(0.45, 0.3, k == 3 || k == 11), 0.85, k == 4 || k == 10), 400u + u32(k)); }
  if (k == 1 || k > 9) { m = mill(select(q, p.yx, k == 10), select(0.045, 0.06, k == 11)); }
  o.g = vec2f(0.0, gr.y); o.c = 1.0 + gr.x * 0.08;
  switch k {
    case 0: {
      let l = lines(q, 401u);
      o.c = (1.0 + gr.x * 0.14 + l.x * 1.4) * (1.0 + sc.x * 0.25 - sc.y * 0.08); o.g = vec2f(0.0, gr.y * 1.3 + l.y * 0.5);
      o.w = saturate(sc.y * 0.5 + sc.x * 0.5);
    }
    case 1, 2: {
      if (k == 2) { let l = lines(q * vec2f(1.0, 0.7), 421u); m = vec3f(l.x * 1.6 + nz(q * vec2f(1.0, 60.0)).y * 0.05, 0.0, l.y * 0.6); }
      o.c = 1.0 + m.x * 1.4 + sc.x * 0.2 - sc.y * 0.06; o.g = m.yz; o.w = saturate(sc.y * 0.5 + sc.x * 0.5);
    }
    case 11: {
      let l = lines(q, 511u);
      o.c = 1.0 + l.x * 0.8 + m.x * 0.45 + n1.x * 0.012 * kf + sc.x * 0.12;
      o.g = vec2f(0.0, l.y * 0.25); o.w = saturate(sc.y * 0.3 + sc.x * 0.5);
    }
    case 3, 4: {
      let rail = k == 4; let kk = fd(0.003); let n2 = nz(q * 5.0);
      o.g += select(n2.yz * 0.03 * kk + n1 * 0.02 * kf, n1 * 0.02 * kf, rail);
      o.c = select(1.0 + nz(q * 1.5).x * 0.03 + n2.z * 0.015 * kk - (sc.x * 0.2 + sc.y * 0.04), 1.0 + gr.x * 0.042 - sc.x * 0.3 - sc.y * 0.15, rail);
      let qe = q * vec2f(select(0.7, 0.45, rail), 1.0) * select(1.0, 1.8, rail);
      let fk = max(flakes(qe, 0.022, 433u) - select(0.0, 0.05, rail), flakes(qe, 0.009, 434u) - 0.1);
      o.w = saturate(0.55 + (fk + nz(q * 3.0).x * 0.08 + n1.x * 0.03 * kf) * 1.2) * 0.8;
    }
    case 5: {
      let k3 = fd(0.004); let n4 = nz(q * 9.0);
      o.g = n1 * 0.06 * kf + n4.yz * 0.03 * k3;
      o.c = 1.0 + nz(q * vec2f(0.6, 6.0)).x * 0.035 + n1.x * 0.04 * kf + n4.z * 0.02 * k3;
      o.w = saturate(sc.x * 0.7 + sc.y * 0.4);
    }
    case 7: {
      var t = p / 0.02; let row = floor(t.y); t.x += 0.5 * (row - 2.0 * floor(row / 2.0)); let f = (fract(t) - 0.5) * 0.02;
      let d = length(f) - 0.0062;
      o.g += normalize(f + 1e-6) * (1.0 - smoothstep(0.0, max(0.002, T), abs(d - 0.0005))) * fd(0.004) * 0.7; o.w = st(d);
    }
    case 8: {
      let f = fract(p.y / 0.014); let kk = fd(0.014);
      o.g = vec2f(0.0, ((f - 0.3) * 1.5 + select(0.0, -1.0, f < 0.06)) * kk);
      o.c *= mix(1.0, 0.86 + 0.5 * f, kk);
      o.w = mix(0.36, smoothstep(0.55, 0.7, f) * (1.0 - smoothstep(0.97, 1.0, f)), kk);
    }
    case 9: {
      let d = (fract(p / vec2f(0.0254, 0.1)) - 0.5) * vec2f(0.0254, 0.1);
      let s = min(length(d) - 0.0097, abs(d.y) - 0.0045);
      needG = abs(s) < 0.004; o.h = -0.004 * (1.0 - smoothstep(-0.001, 0.0015, s)); o.w = st(s);
    }
    default: {
      let bz = 1.0 - smoothstep(0.08, 0.26, abs(abs(p.x / 0.62 - 0.5) - 0.23));
      o.c = 1.0 + m.x * 1.4 - sc.y * 0.12 * bz; o.g = m.zy * 1.3;
      o.w = saturate(sc.x * (0.4 + 0.6 * bz) + smoothstep(0.1, 0.2, flakes(p, 0.02, 504u) + sc.y * 0.3 - 0.25) * bz);
    }
  }
  return o;
}

fn gen(a: vec2f) -> G {
  if (a.y < ${F(DY)}) {
    let C = vec2f(${F(HC[0])}, ${F(HC[1])}); let c = floor(a / C); let id = i32(c.y) * ${HCOLS} + i32(c.x);
    let k = id & 1; let n = (id >> 1) % ${NI}; let v = (id >> 1) / ${NI};
    let l = a - c * C - ${F(GUT)};
    return gHull(vec2f(l.x - fh_HW * 0.5, l.y + select(-fh_HH * 0.5, 0.0, k == 1)), v, n, k);
  }
  if (a.y < ${F(PY)}) { return gDeck(a - vec2f(${F(GUT)}, ${F(DY + GUT)})); }
  if (a.y < ${F(GY)}) {
    let C = vec2f(${F(PC[0])}, ${F(PC[1])}); let t = (a - vec2f(0.0, ${F(PY)})) / C; let c = floor(t);
    let id = min(i32(c.y) * ${PCOLS} + i32(c.x), ${NSET * 18 - 1});
    let asp = (id % 18) / 6;
    var A = array<f32, 3>(${ASP.map(F).join(', ')});
    return gPlate((t - c - 0.5) * C, vec2f(${F(PS)} * A[asp], ${F(PS)}), id % 6, id / 18, id);
  }
  let C = vec2f(${F(GS[0])}, ${F(GS[1])}); let t = (a - vec2f(0.0, ${F(GY)})) / C; let c = min(floor(t), vec2f(3.0, 2.0));
  return gFin((t - c) * C, i32(c.y) * 4 + i32(c.x));
}

fn detail(uv: vec2f, texel: f32) -> vec4f {
  T = max(texel, 0.00005);
  let e = max(T, 0.0003); needG = true;
  var o: G; var hx = 0.0; var hy = 0.0; var n = 2 + one;
  for (var i = 0; i < n; i++) {
    let r = gen(uv + select(select(vec2f(0.0), vec2f(e, 0.0), i == 1), vec2f(0.0, e), i == 2));
    if (i == 0) { o = r; hx = r.h; hy = r.h; if (!needG) { n = 0; } } else if (i == 1) { hx = r.h; } else { hy = r.h; }
  }
  let g = clamp((vec2f(hx, hy) - o.h) / e + o.g, vec2f(-${F(SLOPE)}), vec2f(${F(SLOPE)}));
  return vec4f(g / ${F(2 * SLOPE)} + Z, o.c * 0.5, o.w);
}
`,
  SPEC = {
    rect: [0, 0, AW, AH],
    texel: TEXEL,
    pack: 'raw',
    resident: !1,
    far: 0,
    need: 560,
    detail: GEN,
    relief: { depth: 0.01, channel: 'w', range: [-0.009, 0.006], zero: 0.006, steps: 0.75, maxPx: 16 },
    fallback: { raw: [0.5, 0.5, 0.5, 0.5] },
    maps: { n: { data: noise, width: 256, height: 256, format: 'rgba8', tile: 1 } },
  };
export { AH, ASP, AW, DP, DY, GEN, GS, GUT, GY, HC, HCOLS, NI, NSET, PC, PCOLS, PS, PY, SLOPE, SPEC, TEXEL };
