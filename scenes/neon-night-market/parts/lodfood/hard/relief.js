import { AW, AH_USED, GUT, WOK_C, CUP_C } from './layout.js';

const f = (x) => {
  const s = (+x).toFixed(5);
  return s;
};

export const HMAX = 3.0,
  SMAX = 2.0;

const LIB = /* wgsl */ `
const TAU = 6.2831853;
fn hu(x: u32) -> u32 {
  var h = x * 747796405u + 2891336453u; h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u; return (h >> 22u) ^ h;
}
fn h2(p: vec2i, s: u32) -> f32 {
  return f32(hu((u32(p.x + 65536) * 1597334677u) ^ hu(u32(p.y + 65536) + s * 3812015801u)) >> 8u) / 16777216.0;
}
fn h3(p: vec2i, s: u32) -> vec3f {
  let a = hu((u32(p.x + 65536) * 1597334677u) ^ hu(u32(p.y + 65536) + s * 3812015801u)); let b = hu(a); let c = hu(b);
  return vec3f(f32(a >> 8u), f32(b >> 8u), f32(c >> 8u)) / 16777216.0;
}
fn wr(i: i32, n: i32) -> i32 { if (n <= 0) { return i; } return ((i % n) + n) % n; }
//
fn vn(p: vec2f, per: vec2i, s: u32) -> f32 {
  let i = vec2i(floor(p)); let q = fract(p); let w = q * q * (3.0 - 2.0 * q);
  let a = vec2i(wr(i.x, per.x), wr(i.y, per.y)); let b = vec2i(wr(i.x + 1, per.x), wr(i.y + 1, per.y));
  return mix(mix(h2(a, s), h2(vec2i(b.x, a.y), s), w.x), mix(h2(vec2i(a.x, b.y), s), h2(b, s), w.x), w.y);
}
fn fb(p: vec2f, per: vec2i, s: u32) -> f32 {
  return vn(p, per, s) * 0.55 + vn(p * 2.0, per * 2, s + 1u) * 0.3 + vn(p * 4.0, per * 4, s + 2u) * 0.15;
}
fn sm(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
fn sq(x: f32) -> f32 { return x * x; }
fn sat(x: f32) -> f32 { return clamp(x, 0.0, 1.0); }
fn rot(p: vec2f, a: f32) -> vec2f {
  let c = cos(a); let s = sin(a); return vec2f(c * p.x + s * p.y, -s * p.x + c * p.y);
}

//
fn blow(d: vec2f, rad: f32, el: f32, ang: f32, dep: f32, tilt: f32) -> f32 {
  var q = rot(d, ang); q.x /= el; q /= rad; let r2 = dot(q, q);
  if (r2 > 2.2) { return 1e3; }
  //
  return dep * (r2 - 1.0 + tilt * q.y);
}
fn smin(a: f32, b: f32, k: f32) -> f32 { let h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }

//
fn peen(p: vec2f, cell: f32, per: vec2i, dep: f32, el: f32, ang: f32, s: u32) -> f32 {
  let g = p / cell; let i = vec2i(floor(g)); var h = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
      let c = i + vec2i(x, y); let cw = vec2i(wr(c.x, per.x), wr(c.y, per.y)); let r = h3(cw, s); let r2 = h3(cw, s + 7u);
      let o = (vec2f(c) + 0.15 + 0.7 * r.xy) * cell;
      let b = blow(p - o, cell * (0.62 + 0.3 * r.z), el * (0.85 + 0.3 * r2.x), ang + (r2.y - 0.5) * 0.9, dep * (0.55 + 0.9 * r2.z), (r.x - 0.5) * 0.5);
      h = smin(h, b, dep * 0.3);
    } }
  return h;
}
//
fn peenLoose(p: vec2f, pitch: f32, dep: f32, el: f32, twist: f32, s: u32) -> f32 {
  let r = length(p); let a = atan2(p.y, p.x); var h = 0.0;
  let ri = i32(floor(r / pitch));
  for (var j = -2; j <= 2; j++) {
    let ring = ri + j; if (ring < 0) { continue; }
    let rr = h3(vec2i(ring, 91), s);
    let rc = (f32(ring) + 0.5 + (rr.x - 0.5) * 0.3) * pitch;
    let n = max(1, i32(round(TAU * rc / (pitch * (1.0 + 0.5 * rr.y)))));
    let off = rr.z * TAU; let st = TAU / f32(n);
    let ci = i32(floor((a - off) / st));
    for (var k = -2; k <= 2; k++) {
      let c = ci + k; let cw = vec2i(wr(c, n), ring); let q = h3(cw, s); let q2 = h3(cw, s + 11u);
      if (q2.z < 0.06) { continue; }
      let ca = off + (f32(c) + 0.5 + (q.x - 0.5) * 0.9) * st; let cr = rc + (q.y - 0.5) * pitch * 0.8;
      let o = vec2f(cos(ca), sin(ca)) * cr;
      let rad = pitch * (0.68 + 0.5 * q.z * q.z + 0.1 * q.z);
      let b = blow(p - o, rad, min(el * (0.8 + 0.5 * q2.x), 1.7 * pitch / rad), ca + twist + (q2.y - 0.5) * 1.2, dep * (0.4 + 1.0 * q2.z * q2.z) * (0.8 + 0.4 * rr.x) * (0.7 + 0.6 * q.z), (q.x - 0.5) * 0.8);
      h = smin(h, b, dep * 0.25);
    }
  }
  return h;
}
//
fn cells(p: vec2f, per: vec2i, s: u32) -> vec3f {
  let i = vec2i(floor(p)); let q = fract(p); var d1 = 9.0; var d2 = 9.0; var id = 0.0; var o1 = vec2f(0);
  var c1 = vec2i(0);
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let c = vec2i(x, y); let r = h3(vec2i(wr(i.x + x, per.x), wr(i.y + y, per.y)), s);
      let o = vec2f(c) + 0.1 + 0.8 * r.xy - q; let d = dot(o, o); if (d < d1) { d1 = d; o1 = o; c1 = c; id = r.z; } } }
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let c = c1 + vec2i(x, y); let r = h3(vec2i(wr(i.x + c.x, per.x), wr(i.y + c.y, per.y)), s);
      let o = vec2f(c) + 0.1 + 0.8 * r.xy - q; let e = o - o1;
      if (dot(e, e) > 1e-5) { d2 = min(d2, dot(0.5 * (o1 + o), normalize(e))); }
    }
  }
  return vec3f(sqrt(d1), d2, id);
}
//
fn pits(p: vec2f, per: vec2i, dens: f32, s: u32) -> f32 {
  let i = vec2i(floor(p)); let q = fract(p); var o = 0.0;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let c = vec2i(x, y); let cw = vec2i(wr(i.x + x, per.x), wr(i.y + y, per.y)); let r = h3(cw, s);
      if (r.z > dens) { continue; }
      let k = r.z / dens; let rad = 0.18 + 0.3 * k * k; let d = length(vec2f(c) + r.xy - q) / rad;
      if (d < 1.0) { o = max(o, (1.0 - d * d) * (0.5 + 0.5 * k)); } } }
  return o;
}
fn wrapd(x: f32, w: f32) -> f32 { return x - w * round(x / w); }
`;

export function bakeWGSL(Lo, F, info) {
  const { T, tiles } = Lo;
  const un = (c) => 1 + WOK_C * (c[0] ** 2 + c[2] ** 2);
  const riv = F.rivets.map(
    (r) => `vec3f(${f(r.c[0] * 1000 * un(r.c))}, ${f(r.c[2] * 1000 * un(r.c))}, ${r.inside ? '1.0' : '0.0'})`,
  );
  const sad = F.rivets
    .filter((r) => !r.inside)
    .map((r) => {
      const rr = Math.hypot(r.c[0], r.c[2]) - 0.004,
        t = (F.W.R - 0.004 - rr) / 0.045,
        a = Math.atan2(r.c[2], r.c[0]) + Math.PI / 2;
      return `vec2f(${f(a / (0.42 * (1 - 0.5 * t)) + 0.5)}, ${f(t)})`;
    });
  while (sad.length < 2) sad.push('vec2f(9.0, 9.0)');
  while (riv.length < 4) riv.push('vec3f(9999.0, 9999.0, 0.0)');
  const cases = tiles
    .map(
      (t) =>
        `case ${t.id}: { return g_${t.name.replace(/\d$/, '')}(q, vec2f(${f(t.mm[0])}, ${f(t.mm[1])})${/^rivet/.test(t.name) ? ', ' + t.name.slice(5) + 'u' : ''}); }`,
    )
    .join('\n');
  const rects = tiles.map((t) => `vec4f(${t.rect.map(f).join(',')})`).join(',');
  const mms = tiles.map((t) => `vec4f(${f(t.mm[0])},${f(t.mm[1])},${f(t.wrap[0])},${f(t.wrap[1])})`).join(',');
  return (
    LIB +
    /* wgsl */ `
var<private> RC: array<vec4f, ${tiles.length}> = array<vec4f, ${tiles.length}>(${rects});
var<private> MM: array<vec4f, ${tiles.length}> = array<vec4f, ${tiles.length}>(${mms});
var<private> SAD: array<vec2f, 2> = array<vec2f, 2>(${sad.slice(0, 2).join(',')});
var<private> RIV: array<vec3f, 4> = array<vec3f, 4>(${riv.join(',')});
@group(0) @binding(0) var<storage, read> INFO: array<f32>; //
fn knock(u: f32) -> f32 { let x = fract(u) * 256.0; let i = u32(x) & 255u; return mix(INFO[i], INFO[(i + 1u) & 255u], fract(x)); }
fn wmap(p: vec2f, o: u32) -> f32 { let x = clamp((p / 210.0 * 0.5 + 0.5) * 128.0 - 0.5, vec2f(0), vec2f(126.99)); let i = vec2u(x); let w = fract(x); let k = 256u + o + i.y * 128u + i.x;
  return mix(mix(INFO[k], INFO[k + 1u], w.x), mix(INFO[k + 128u], INFO[k + 129u], w.x), w.y); }
const NP = vec2i(0);
//
fn plan(p: vec2f, c: f32) -> vec2f { let s = length(p) * 0.001; var r = s; for (var i = 0; i < 4; i++) { r -= (r * (1.0 + c * r * r) - s) / (1.0 + 3.0 * c * r * r); } return p * (r / max(s, 1e-6)); }

//
fn sheet(p: vec2f, r: f32) -> vec2f {
  let w = p + (vec2f(vn(p / 70.0, NP, 5u), vn(p / 70.0, NP, 6u)) - 0.5) * 20.0 + (vec2f(vn(p / 25.0, NP, 15u), vn(p / 25.0, NP, 16u)) - 0.5) * 4.0;
  //
  let big = peenLoose(w, 40.0, 0.7, 1.2, 1.5708, 21u) + 0.4;
  let tw = 1.3 + 1.0 * (vn(p / 90.0, NP, 17u) - 0.5);
  let mixz = sm(0.35, 0.65, vn(p / 75.0, NP, 18u));
  let f1 = peenLoose(w + 3.0, 20.0, 0.95, 1.35, tw, 31u) + 0.55;
  let f2 = peenLoose(w - 5.0, 14.0, 0.65, 1.3, tw + 0.5, 37u) + 0.38;
  let fine = mix(f1 + f2 * 0.3, f2 + f1 * 0.4, mixz);
  //
  let a = atan2(p.y, p.x);
  let sweep = vn(vec2f(a / TAU * 7.0, r * 4.0), vec2i(7, 0), 8u) * 0.6 + vn(p / 60.0, NP, 19u) * 0.4;
  //
  let facing = sm(0.3, 0.9, p.x / max(length(p), 1.0)) * sm(0.5, 0.7, r);
  let vary = 0.2 + 1.0 * sm(0.3, 0.5, sweep + 0.12 * facing);
  let zone = (0.55 + 0.45 * sm(0.25, 0.6, r)) * sm(1.01, 0.93, r);
  return vec2f((big * (0.5 + 0.5 * vary) + fine * vary) * zone, fine * vary * zone);
}
//
fn lumps(g: vec2f, P: vec2i, s: u32) -> f32 {
  let i = vec2i(floor(g)); let q = fract(g); var o = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) { let c = vec2i(x, y); let r = h3(vec2i(wr(i.x + x, P.x), wr(i.y + y, P.y)), s);
    let rad = 0.45 + 0.45 * fract(r.z * 7.31); let d = length(vec2f(c) + r.xy - q) / rad;
    let l = sat(1.0 - d * d) * (0.35 + 0.65 * r.z); o = -smin(-o, -l, 0.25); } }
  return o;
}
fn cake(p: vec2f, sz: f32, per: i32, s: u32) -> vec2f {
  let P = vec2i(per); let g = p / sz;
  let w = g + (vec2f(vn(g * 1.0, P, s), vn(g * 1.0 + 7.3, P, s + 1u)) - 0.5) * 0.9;
  let a = lumps(w, P, s + 2u); let b = lumps(w * 2.0, P * 2, s + 3u);
  let h = a * 0.8 + b * 0.35;
  return vec2f(h, sm(0.35, 0.05, h));
}
fn seat(p: vec2f, inside: f32) -> vec3f {
  var o = vec3f(0);
  for (var i = 0; i < 4; i++) { let R = RIV[i]; if (R.z != inside) { continue; }
    let d = length(p - R.xy) + (vn(p / 4.0, NP, 9u) - 0.5) * 2.0;
    //
    o.x += -0.35 * sm(10.0, 4.0, d);
    o.y = max(o.y, sm(8.5, 5.5, d) * 0.8);
    o.z = max(o.z, sm(13.0, 6.0, d) * 0.8); }
  return o;
}
fn g_wokIn(q: vec2f, S: vec2f) -> vec3f {
  let p = q - S * 0.5; let pp = plan(p, ${f(WOK_C)}); let r = length(pp) / 210.0; if (r > 1.08) { return vec3f(0); }
  let st = seat(p, 1.0);
  let worn = wmap(pp, 16384u);
  let sh = sheet(p, r) * (1.0 - 0.2 * worn) * (1.0 - st.z);
  var h = sh.x;
  var wear = sm(0.08, 0.36, sh.y) * (0.55 + 0.45 * worn); var grime = sm(0.05, 0.4, -sh.y) * 0.8;
  //
  let cm = wmap(pp, 0u); let cn = fb(p / 18.0, NP, 41u);
  let crust = sm(0.45, 1.0, cm * 0.9 + (cn - 0.5) * 0.9 + sm(0.94, 1.0, r) * 0.15);
  if (crust > 0.0) {
    let ck = cake(p, 9.0, 0, 44u);
    h = h + (ck.x * 0.7 - 0.1) * crust * sm(1.01, 0.95, r);
    grime = max(grime, crust * (0.4 + 0.6 * ck.y)); wear = mix(wear, sm(0.5, 0.9, ck.x) * 0.5, crust);
  }
  return vec3f(h + st.x, wear, max(grime, st.y));
}
fn g_wokOut(q: vec2f, S: vec2f) -> vec3f {
  let p = q - S * 0.5; let pp = plan(p, ${f(WOK_C)}); let r = length(pp) / 210.0; if (r > 1.08) { return vec3f(0); }
  let st = seat(p, 0.0);
  let sh = sheet(p, r) * (1.0 - st.z);
  var h = -sh.x;
  var wear = sm(0.05, 0.4, -sh.y) * 0.8; var grime = sm(0.08, 0.36, sh.y) * 0.7;
  let a = atan2(p.y, p.x);
  //
  let run = vn(vec2f(a / TAU * 70.0, r * 3.0), vec2i(70, 0), 51u);
  let cr = sm(0.62, 0.98, r + (fb(p / 40.0, NP, 52u) - 0.5) * 0.6 + (run - 0.5) * 0.25) * (1.0 - st.z);
  let ride = exp(-sq((r - 0.72) / 0.05));
  let k = cr * (1.0 - 0.8 * ride);
  if (k > 0.0) { let ck = cake(p, 9.0, 0, 53u); let ck2 = lumps(p / 20.0, NP, 57u); let knob = sat(ck.x * 0.8 + ck2 * 0.5);
    h += (ck.x * 0.6 + ck2 * 0.6 - 0.2) * k * sm(1.01, 0.95, r);
    wear = mix(wear, sm(0.4, 0.9, knob) * 0.8, k); grime = mix(grime, (1.0 - knob) * 0.8, k); }
  //
  let sc = vn(vec2f(a / TAU * 24.0, r * 110.0), vec2i(24, 0), 55u);
  h -= ride * 0.2 * sm(0.55, 0.8, sc);
  return vec3f(h + st.x, max(ride * sm(0.5, 0.8, sc) * 0.8, wear), max(st.y, grime));
}
//
fn nicks(x: f32, y: f32, W: f32, n: i32, top: f32, span: f32, dep: f32, s: u32, boost: f32) -> vec2f {
  let cw = W / f32(n); let ci = i32(floor(x / cw)); var o = vec2f(0);
  for (var k = -1; k <= 1; k++) { let c = ci + k; let r = h3(vec2i(wr(c, n), 0), s); let r2 = h3(vec2i(wr(c, n), 1), s);
    if (r.z > (0.45 + boost) * (0.3 + 1.4 * h2(vec2i(wr(c / 4, max(n / 4, 1)), 7), s))) { continue; }
    let cx = (f32(c) + r.x) * cw; var d = vec2f(x - cx, y - top - (r.y - 0.5) * span * 0.5); d = rot(d, (r2.x - 0.5) * 1.3);
    let w = 1.8 + 6.0 * r2.y * r2.y; let l = span * (0.6 + 0.6 * r2.z);
    let e = abs(d.y) / l; if (e > 1.0) { continue; }
    let ww = w * (1.0 - e * e) + 0.01; let g = sat(1.0 - abs(d.x) / ww);
    let dd = dep * (0.4 + 0.8 * r2.y) * sm(0.0, 1.0, g) * (1.0 - e * e * 0.6);
    if (g > 0.0) { o.x = min(o.x, -dd); }
    let burr = exp(-sq((abs(d.x) - ww - 0.8) / 0.9)) * (1.0 - e);
    o.y = max(o.y, max(sat(g * 2.0), burr * 0.5));
    if (g <= 0.0 && o.x >= 0.0) { o.x = max(o.x, 0.25 * dep * burr); } }
  return o;
}
fn g_rim(q: vec2f, S: vec2f) -> vec3f {
  let u = q.x / S.x; let kn = knock(u); let top = S.y * 0.43;
  let a = (u - 0.5) * TAU; let fromH = abs(atan2(sin(a + 1.5708), cos(a + 1.5708)));
  let free = sm(0.15, 0.4, fromH);
  //
  var h = peen(vec2f(q.x, q.y), S.x / 70.0, vec2i(70, 0), 0.4, 1.5, 0.0, 61u) + 0.22;
  //
  let fl = sm(0.3, 0.8, kn + (vn(vec2f(u * 40.0, 0.5), vec2i(40, 0), 62u) - 0.5) * 0.6);
  let dy = (q.y - top) / 3.4;
  h += fl * (-0.5 * exp(-dy * dy) + 0.3 * exp(-sq((abs(dy) - 1.3) / 0.5)));
  let n1 = nicks(q.x, q.y, S.x, 48, top, 7.0, 1.8, 63u, kn * 0.4 - 0.05);
  let n2 = nicks(q.x, q.y, S.x, 110, top + 1.0, 4.0, 0.7, 64u, kn * 0.3 - 0.25);
  h = h + min(n1.x, n2.x) + max(max(n1.x, n2.x), 0.0);
  //
  let c = cells(vec2f(q.x / (S.x / 120.0), q.y / 9.0), vec2i(120, 0), 65u);
  let bead = sm(0.8, 0.1, c.x) * (0.4 + 0.6 * c.z) * (1.0 - fl) * sm(0.4, 0.65, vn(vec2f(u * 30.0, 3.0), vec2i(30, 0), 66u));
  h += bead * 0.6;
  let edge = sm(0.0, 0.12, q.y / S.y) * sm(1.0, 0.88, q.y / S.y);
  return vec3f(h * free * mix(0.4, 1.0, edge), max(max(n1.y, n2.y * 0.6), fl * 0.3 * exp(-dy * dy)) * free, bead * 0.6 + (1.0 - fl) * 0.3 * sat(-h));
}
fn g_neck(q: vec2f, S: vec2f) -> vec3f {
  //
  let n = 7; let cw = S.x / f32(n);
  var h = peen(vec2f(q.x, q.y * 0.6), cw, vec2i(n, 0), 1.0, 1.0, 0.0, 71u) + 0.6;
  h += (peen(q, S.x / 12.0, vec2i(12, 0), 0.25, 1.2, 0.3, 72u) + 0.14);
  let y = q.y - 16.0 - 2.0 * sin(q.x / S.x * TAU * 2.0);
  let rip = 0.5 + 0.5 * sin((q.x / S.x) * TAU * 22.0 + y * 0.6 + 2.0 * vn(vec2f(q.x / S.x * 10.0, 1.0), vec2i(10, 0), 74u));
  let bead = exp(-sq(y / 3.2));
  h = mix(h, 1.2 * bead * (0.85 + 0.2 * rip), sm(6.0, 2.5, abs(y)));
  let seam = abs(wrapd(q.x - S.x * 0.75, S.x));
  h -= 0.3 * sm(1.8, 0.2, seam) * sm(20.0, 26.0, q.y);
  let p = pits(q / (S.x / 22.0), vec2i(22, 0), 0.2, 73u); h -= p * 0.4;
  h *= sm(S.y, S.y - 12.0, q.y);
  return vec3f(h, sat(h * 1.6) * 0.7, max(sm(8.0, 3.0, abs(y)) * (1.0 - bead), sm(24.0, 10.0, q.y) * 0.8 + p * 0.5));
}
fn g_saddle(q: vec2f, S: vec2f) -> vec3f {
  //
  let t = q.y / S.y; let wid = 0.42 * (206.0 - 45.0 * t) * (1.0 - 0.5 * t);
  let x = (q.x / S.x - 0.5) * wid; let y = t * 62.0;
  let e = min(wid * 0.5 - abs(x), min(y, 62.0 - y));
  let m = vec2f(x, y);
  var h = peen(m, 12.0, NP, 0.7, 1.3, 0.2, 81u) + 0.4;
  let bev = sm(4.5, 0.5, e);
  h = h * (1.0 - bev) - 1.4 * bev * bev + 0.3 * exp(-sq((e - 5.5) / 1.5));
  var g = 0.0;
  for (var i = 0; i < 2; i++) { let tt = SAD[i].y; let c = vec2f((SAD[i].x - 0.5) * 0.42 * (206.0 - 45.0 * tt) * (1.0 - 0.5 * tt), tt * 62.0);
    let d = length(m - c); h -= 0.5 * sm(10.0, 4.0, d); g = max(g, sm(10.0, 5.5, d)); }
  return vec3f(h, max(exp(-sq((e - 4.5) / 1.8)) * 0.8, sat(h * 2.0) * 0.5), max(g, bev * 0.5));
}
fn g_rivet(q: vec2f, S: vec2f, k: u32) -> vec3f {
  //
  let p = q - S * 0.5; let r = length(p); let a = atan2(p.y, p.x);
  let off = (h3(vec2i(i32(k), 0), 91u).xy - 0.5) * 2.0;
  let rc = length(p - off);
  //
  var h = -1.1 * (1.0 - sm(0.0, 6.5, rc));
  for (var i = 0; i < 4; i++) { let fq = h3(vec2i(i, i32(k)), 92u); let fc = fq.x * TAU + f32(i) * 1.9;
    let fd = rot(p - vec2f(cos(fc), sin(fc)) * (2.0 + 3.5 * fq.y), fc + fq.z) / vec2f(3.0, 3.8);
    h -= (0.15 + 0.25 * fq.z) * sat(1.0 - dot(fd, fd)); }
  let wob = 0.3 * sin(a * 3.0 + f32(k) * 2.0) + 0.15 * sin(a * 5.0 + f32(k));
  h += (0.4 + wob * 0.6) * sm(5.5, 8.5, r);
  let ring = sm(6.6, 8.4, r);
  return vec3f(h, sm(5.0, 1.5, rc) * 0.7, ring * 0.6);
}
fn g_ferrule(q: vec2f, S: vec2f) -> vec3f {
  //
  var h = 0.0;
  //
  h += 0.5 * exp(-sq((q.y - 5.5) / 1.6)) + 0.5 * exp(-sq((q.y - 12.0) / 1.6)) - 0.35 * exp(-sq((q.y - 8.75) / 1.4));
  h += 0.35 * exp(-sq((q.y - 26.0) / 1.6));
  //
  let dn = peen(q, S.x / 9.0, vec2i(9, 0), 0.35, 1.3, 0.0, 95u) + 0.2;
  h += dn * sm(13.0, 16.0, q.y);
  //
  let pd = length(vec2f(wrapd(q.x - S.x * ${f(info.pinU)}, S.x), q.y - 19.0));
  let pin = sqrt(sat(1.0 - pd * pd / 10.0)); h = mix(h, 1.0 * pin, sm(3.8, 3.0, pd)); h -= 0.3 * exp(-sq((pd - 3.7) / 0.7));
  h *= sm(0.0, 3.0, q.y);
  return vec3f(h, sat(h * 1.8), sm(0.1, 0.4, -h) * 0.6 + sm(27.0, 34.0, q.y) * 0.6);
}
fn g_loop(q: vec2f, S: vec2f) -> vec3f {
  var h = peen(vec2f(q.x * 0.75, q.y), S.y / 4.0, vec2i(0, 4), 0.7, 1.0, 0.0, 101u) + 0.4;
  let e = min(q.x, S.x - q.x);
  let y = e - 13.0; let rip = 0.5 + 0.5 * sin(q.y / S.y * TAU * 9.0 + y * 0.6);
  let bead = exp(-sq(y / 3.0)); h = mix(h, 1.2 * bead * (0.85 + 0.2 * rip), sm(5.0, 2.0, abs(y)));
  let c = cells(vec2f(q.x / 4.5, q.y / (S.y / 8.0)), vec2i(0, 8), 102u);
  let cr = sm(45.0, 15.0, e) * (1.0 - bead); h += cr * 0.6 * sqrt(sat(1.0 - c.x * 1.4)) * c.z;
  return vec3f(h, sat(h * 1.5) * sm(20.0, 50.0, e), cr * 0.6);
}

//
fn wood(q: vec2f, S: vec2f, s: u32, gripEnd: f32, face: f32) -> vec3f {
  let th = (q.x / S.x - 0.5) * TAU; let R = S.x / TAU;
  let c = vec2f(cos(th), sin(th)) * R;
  let sd = f32(s) * 1.7;
  //
  let fa = (face - 0.5) * TAU;
  let pith = -vec2f(cos(fa + 0.3), sin(fa + 0.3)) * 26.0; let drift = vec2f(cos(fa + 0.5), sin(fa + 0.5)) * 0.13;
  let rel = c - pith - drift * (q.y - S.y * 0.5);
  let wob = (fb(vec2f(q.x / S.x * 6.0, q.y / 60.0), vec2i(6, 0), s) - 0.5) * 6.0 + (vn(vec2f(q.x / S.x * 24.0, q.y / 20.0), vec2i(24, 0), s + 5u) - 0.5) * 0.4;
  //
  let kx = S.x * fract(face + 0.45); let ky = S.y * 0.3; let kd = vec2f(wrapd(q.x - kx, S.x), (q.y - ky) * 0.5); let kr = length(kd);
  var ring = (length(rel) + wob + 4.0 * exp(-kr * kr / 50.0)) / 5.5; ring += 0.45 * sin(ring * 0.9 + sd) + 0.2 * sin(ring * 2.3);
  let ph = fract(ring); let ri = i32(floor(ring)); let rv = h2(vec2i(ri, 0), s);
  //
  let late = sm(0.25, 0.7, ph) * sm(1.0, 0.8, ph);
  let grip = sm(25.0, 60.0, q.y) * sm(gripEnd, gripEnd - 30.0, q.y);
  var h = (late - 0.45) * (0.4 + 0.3 * rv) * (1.0 - 0.2 * grip);
  //
  let pore = vn(vec2f(q.x / S.x * 120.0, q.y / 6.0), vec2i(120, 0), s + 9u);
  let fib = vn(vec2f(q.x / S.x * 50.0, q.y / 30.0), vec2i(50, 0), s + 10u);
  let pr = sm(0.68, 0.9, pore) * (1.0 - late * 0.8);
  h -= 0.12 * pr; h += (fib - 0.5) * 0.12;
  let knot = sm(3.6, 2.4, kr); h = mix(h, 0.15 - 0.4 * sm(1.8, 0.4, kr), knot);
  var tone = late * (0.6 + 0.4 * rv); var dark = max(max((1.0 - sm(0.0, 0.45, ph)) * (0.35 + 0.25 * rv), knot * 0.75), pr * 0.3);
  //
  var split = 0.0;
  for (var i = 0; i < 3; i++) { let r = h3(vec2i(i, 5), s); let r2 = h3(vec2i(i, 6), s);
    let fromButt = i == 1; let L = select(select(34.0 + 14.0 * r.y, 46.0, i == 0), 50.0 + 30.0 * r.y, fromButt);
    let y = select(gripEnd + 6.0 - q.y, q.y, fromButt); if (y > L || y < -10.0) { continue; }
    let t = sat(y / L);
    let x0 = S.x * fract(face + select(select(0.45, 0.1, i == 1), -0.06, i == 0) + r.x * 0.03);
    let path = x0 + y * 0.05 + (vn(vec2f(y / 22.0, f32(i) * 7.0), NP, s + 20u) - 0.5) * 3.5 + (vn(vec2f(y / 6.0, f32(i) * 3.0), NP, s + 21u) - 0.5) * 0.6;
    let w = (1.0 + 0.4 * r.z) * pow(1.0 - t, 0.9) * (0.7 + 0.6 * vn(vec2f(y / 9.0, f32(i)), NP, s + 22u)) + 0.05;
    let sd2 = wrapd(q.x - path, S.x); let d = abs(sd2);
    let g = sat(1.0 - d / (w + 0.3));
    let fade = 1.0 - t * t;
    split = max(split, sm(0.0, 0.8, g) * fade);
    h -= (1.2 + 0.5 * r2.x) * g * fade;
    //
    h -= 0.35 * exp(-sq(d / (w + 2.5))) * fade;
    dark = max(dark, 0.3 * exp(-sq(d / (w + 2.0))) * fade); }
  //
  for (var i = 0; i < 5; i++) { let r = h3(vec2i(i, 9), s); let o = vec2f(r.x * S.x, 15.0 + r.y * (gripEnd - 70.0));
    var d = vec2f(wrapd(q.x - o.x, S.x), q.y - o.y); if (dot(d, d) > 100.0) { continue; } d = rot(d, (r.z - 0.5) * 2.0);
    let g = sat(1.0 - length(d / vec2f(6.0, 3.0 + r.z * 2.0))); h -= 0.5 * sm(0.0, 1.0, g) * (1.0 + r.z); dark = max(dark, g * 0.25); }
  //
  let ch = vn(vec2f(q.x / S.x * 10.0, 0.3), vec2i(10, 0), s + 30u); let chip = sm(0.6, 0.72, ch) * sm(8.0 + 16.0 * ch, 8.0 + 10.0 * ch, q.y);
  h -= chip * 1.2; tone = max(tone, chip);
  //
  let charz = sm(gripEnd - 12.0, gripEnd + 6.0, q.y + (fb(vec2f(q.x / S.x * 8.0, q.y / 12.0), vec2i(8, 0), s + 31u) - 0.5) * 22.0);
  if (charz > 0.0) { let wq = vec2f(q.x / (S.x / 14.0), q.y / 16.0) + (vn(vec2f(q.x / (S.x / 32.0), q.y / 4.0), vec2i(32, 0), s + 33u) - 0.5) * 0.5;
    let cc = cells(wq, vec2i(14, 0), s + 32u); let ck = sm(0.1, 0.0, cc.y) * step(0.55, cc.z);
    h -= charz * 0.45 * ck; dark = max(dark, charz * (0.3 + 0.6 * ck)); tone *= 1.0 - charz; }
  return vec3f(h, tone * (1.0 - split), max(sat(dark), split));
}
fn g_wood(q: vec2f, S: vec2f) -> vec3f { return wood(q, S, 3u, S.y - 20.0, ${f(info.face0)}); }
fn g_lwood(q: vec2f, S: vec2f) -> vec3f { return wood(q, S, 8u, S.y - 15.0, ${f(info.face1)}); }

//
fn cupSheet(p: vec2f) -> f32 {
  let r = length(plan(p, ${f(CUP_C)})) / 56.0;
  var h = peenLoose(p + vec2f(2.0, -3.0), 14.0, 0.4, 1.4, 1.5708 + 0.3, 111u) + 0.23;
  //
  for (var i = 0; i < 9; i++) { let k = h3(vec2i(i, 0), 112u); let k2 = h3(vec2i(i, 1), 112u);
    let a = (f32(i) + k.x * 0.8) / 9.0 * TAU; let c = vec2f(cos(a), sin(a)) * (12.0 + 44.0 * k.y); let rad = 6.0 + 6.0 * k.z;
    var d = rot(p - c, a + 1.5708 + (k2.x - 0.5)) / vec2f(rad * (1.2 + 0.7 * k2.y), rad); d.y += 0.2 * d.x * d.x;
    let e = length(d);
    let sg = select(1.0, -0.8, k2.z > 0.7);
    h += sg * (0.6 + 0.5 * k2.y) * sat(1.0 - e * e) * (0.85 + 0.3 * clamp(d.y, -1.0, 1.0)); }
  return h * sm(1.0, 0.88, r);
}
fn g_cupIn(q: vec2f, S: vec2f) -> vec3f {
  let p0 = q - S * 0.5; let p = plan(p0, ${f(CUP_C)}); let r = length(p) / 56.0; var h = cupSheet(p0);
  var wear = sat(h * 2.0) * 0.6; var grime = sat(-h * 1.5) * 0.5;
  //
  let sc = vn(vec2f(p0.x / 2.5 + p0.y * 0.02, p0.y / 22.0), NP, 113u); let sc2 = sm(0.72, 0.95, sc) * sm(0.4, 0.7, vn(p / 15.0, NP, 114u)) * sm(0.8, 0.5, r);
  h -= 0.06 * sc2; wear = max(wear, sc2 * 0.6);
  //
  let fr = p.y / max(length(p), 1.0);
  let cr = sm(0.8, 1.0, r - fr * 0.1 + (fb(p / 8.0, NP, 115u) - 0.5) * 0.35) * sm(0.4, -0.6, fr);
  let ck = cake(p0, 8.0, 0, 116u); h += cr * (ck.x * 0.35 - 0.05); grime = max(grime, cr * 0.8); wear *= 1.0 - cr;
  return vec3f(h * sm(1.01, 0.95, r), wear, grime);
}
fn g_cupOut(q: vec2f, S: vec2f) -> vec3f {
  let p0 = q - S * 0.5; let p = plan(p0, ${f(CUP_C)}); let r = length(p) / 56.0; var h = -cupSheet(p0);
  let fr = p.y / max(length(p), 1.0);
  //
  let band = sm(0.68, 0.9, r) * sm(-0.3, 0.5, fr);
  let a = atan2(p.y, p.x); let fq = vn(vec2f(a * 5.0, r * 3.0), NP, 117u);
  h = mix(h, -0.15 - 0.35 * fq, band * 0.75);
  let sc = sm(0.6, 0.85, vn(vec2f(p.x / 14.0, p.y / 1.2 + p.x * 0.1), NP, 118u)); h -= 0.08 * sc * band;
  //
  let nd = (p - vec2f(0.0, -55.0)) / vec2f(15.0, 9.0); let ne = length(nd);
  let rip = 0.5 + 0.5 * sin(atan2(nd.y, nd.x) * 20.0 + ne * 4.0);
  let bead = exp(-sq((ne - 1.0) / 0.22)); h = mix(h, 0.9 * (0.85 + 0.2 * rip), bead);
  let ck = cake(p0, 8.0, 0, 119u); let cr = sm(0.7, 1.0, r + (fb(p / 10.0, NP, 120u) - 0.5) * 0.4) * (1.0 - band) * (1.0 - bead);
  h += cr * 0.6 * ck.x;
  return vec3f(h * sm(1.03, 0.96, r), max(band * (0.5 + 0.5 * sc), sat(h * 2.0) * 0.5 * (1.0 - cr)), max(cr * 0.6, exp(-sq((ne - 1.35) / 0.2)) * 0.8));
}
fn g_lip(q: vec2f, S: vec2f) -> vec3f {
  let a = (q.x / S.x - 0.5) * TAU;
  let e = abs(atan2(sin(a + 1.5708), cos(a + 1.5708))); let free = sm(0.35, 0.85, e);
  let work = sm(0.2, 0.9, cos(a - 1.35));
  let top = S.y * ${f(info.lipTop)};
  let y = wrapd(q.y - top, S.y);
  var h = (vn(vec2f(q.x / S.x * 14.0, 0.5), vec2i(14, 0), 121u) - 0.5) * 0.3;
  //
  let thin = work * (0.5 + 0.5 * vn(vec2f(q.x / S.x * 9.0, 2.5), vec2i(9, 0), 124u));
  h -= thin * 0.3 * exp(-sq(y / 2.6));
  //
  var K = array<vec4f, 6>(vec4f(0.35, 7.0, 0.45, 0.15), vec4f(0.62, 3.5, 0.25, -0.3), vec4f(1.45, 11.0, 0.5, 0.05),
    vec4f(2.3, 4.5, 0.35, 0.35), vec4f(3.5, 8.0, 0.3, -0.1), vec4f(-0.55, 5.0, 0.3, 0.25));
  var wear = thin * 0.5;
  for (var i = 0; i < 6; i++) { let k = K[i]; let cx = (k.x / TAU + 0.5) * S.x;
    let dx = wrapd(q.x - cx, S.x); if (abs(dx) > k.y * 2.5) { continue; }
    let dy = wrapd(y - dx * k.z * k.w * 0.6, S.y);
    //
    let l = k.y * select(0.75, 1.3, dx > 0.0);
    let g = exp(-sq(dx / l)) * exp(-sq(dy / (2.2 + k.y * 0.12)));
    h -= k.z * g; wear = max(wear, g * 0.6); }
  return vec3f(h * free, wear * free, 0.0);
}
fn g_shaft(q: vec2f, S: vec2f) -> vec3f {
  //
  let per = vec2i(0, 5);
  var h = peen(vec2f(q.x * 0.6, q.y), S.y / 5.0, per, 0.55, 1.0, 0.0, 131u) + 0.3;
  let t = q.x / S.x;
  //
  h += (vn(vec2f(q.x / 30.0, q.y / S.y * 40.0), vec2i(0, 40), 132u) - 0.5) * 0.12;
  var wear = sat(h * 2.0) * 0.4;
  //
  for (var i = 0; i < 10; i++) { let k = h3(vec2i(i, 0), 133u); let k2 = h3(vec2i(i, 1), 133u);
    let o = vec2f(S.x * (0.25 + 0.6 * k.x), k.y * S.y); var d = vec2f(q.x - o.x, wrapd(q.y - o.y, S.y)); if (abs(d.x) > 12.0) { continue; }
    d = rot(d, (k.z - 0.5) * 1.0); let g = sat(1.0 - length(d / vec2f(2.0 + 2.0 * k2.x, 5.0 + 6.0 * k2.y)));
    h -= (0.35 + 0.5 * k2.z) * g; wear = max(wear, sat(g * 2.0)); }
  //
  let nk = sm(0.78, 0.9, t); h = mix(h, peen(vec2f(q.x, q.y), S.y / 6.0, vec2i(0, 6), 0.6, 1.2, 0.0, 134u) + 0.3, nk);
  let e = S.x - q.x - 5.0; let rip = 0.5 + 0.5 * sin(q.y / S.y * TAU * 12.0 + e * 0.6); let bead = exp(-sq(e / 3.0));
  h = mix(h, 0.9 * (0.85 + 0.2 * rip), bead);
  return vec3f(h * sm(0.0, 0.08, t), wear * (1.0 - bead), sm(14.0, 6.0, e) * (1.0 - bead) * 0.7 + nk * 0.2);
}
fn g_collar(q: vec2f, S: vec2f) -> vec3f {
  var h = 0.4 * exp(-sq((q.y - 4.5) / 1.4)) - 0.3 * exp(-sq((q.y - 7.5) / 1.2)) + 0.4 * exp(-sq((q.y - 10.5) / 1.4));
  h += (peen(q, S.x / 10.0, vec2i(10, 0), 0.25, 1.2, 0.0, 141u) + 0.13) * sm(12.0, 16.0, q.y);
  h *= sm(0.0, 2.5, q.y) * sm(26.0, 18.0, q.y);
  return vec3f(h, sat(h * 1.8), sm(0.05, 0.3, -h) * 0.7);
}
//
fn g_cast(q: vec2f, S: vec2f) -> vec3f {
  let u = q / S.x;
  let m = fb(u * 4.0, vec2i(4), 151u); let m2 = fb(u * 10.0, vec2i(10), 152u);
  //
  let cl = sm(0.35, 0.65, m2);
  var h = -1.3 * pits(u * 20.0, vec2i(20), 0.2 + 0.5 * cl, 153u) - 0.5 * pits(u * 44.0, vec2i(44), 0.4, 154u);
  h += (vn(u * 80.0, vec2i(80), 155u) - 0.5) * 0.2 + (fb(u * 12.0, vec2i(12), 156u) - 0.5) * 1.0;
  h -= 1.6 * pits(u * 8.0, vec2i(8), 0.35, 157u);
  var grime = sat(-h * 0.8);
  //
  let edgeN = (fb(u * 16.0, vec2i(16), 158u) - 0.5) * 0.2;
  let sv = m + (m2 - 0.5) * 0.35 + edgeN;
  let sc = sm(0.5, 0.62, sv); let sc2 = sm(0.6, 0.72, sv);
  let ck = cake(q, S.x / 12.0, 12, 160u);
  h = mix(h, 0.3 + ck.x * 1.2 + sc2 * 0.4, sc);
  grime = mix(grime, 0.2 + 0.7 * max(ck.y, 1.0 - ck.x), sc);
  let lipm = sm(0.5, 0.56, sv) * sm(0.64, 0.57, sv) * 0.6;
  let wear = max(max(lipm * 0.8, sc * sm(0.5, 0.8, ck.x) * 0.6), (1.0 - sc) * sat(h * 2.0) * 0.5);
  return vec3f(h - 0.3, wear, grime);
}
fn g_forge(q: vec2f, S: vec2f) -> vec3f {
  let u = q / S.x; var h = -0.8 * pits(u * 16.0, vec2i(16), 0.5, 171u) + (fb(u * 8.0, vec2i(8), 172u) - 0.5) * 0.8;
  h += 0.6 * lumps(u * 10.0, vec2i(10), 173u);
  return vec3f(h, sat(h * 2.0) * 0.5, sat(-h));
}
fn gen(t: i32, q: vec2f) -> vec3f { switch t { ${cases} default: { return vec3f(0); } } }

`
  );
}

export const bakeMain = (Lo) => /* wgsl */ `
@group(0) @binding(1) var dst: texture_storage_2d<rgba16float, write>;
@group(0) @binding(2) var<uniform> JOB: vec4u;
@compute @workgroup_size(8, 8) fn bake(@builtin(global_invocation_id) g: vec3u) {
  let t = i32(JOB.x); let rr = RC[t]; if (f32(g.x) >= rr.z || f32(g.y) >= rr.w) { return; }
  let at = vec2u(rr.xy) + g.xy; let px = vec2f(at) + 0.5;
  let r = RC[t]; let m = MM[t]; let inner = r.zw - ${f(2 * GUT)};
  var uv = (px - r.xy - ${f(GUT)}) / inner;
  uv.x = select(clamp(uv.x, 0.0, 1.0), fract(uv.x), m.z > 0.5); uv.y = select(clamp(uv.y, 0.0, 1.0), fract(uv.y), m.w > 0.5);
  let o = gen(t, uv * m.xy);
  textureStore(dst, at, vec4f(clamp(o.x, -${f(HMAX)}, ${f(HMAX)}), sat(o.y), sat(o.z), f32(t + 1)));
}
`;

export function resolveWGSL(Lo) {
  const { tiles } = Lo;
  const rects = tiles.map((t) => `vec4f(${t.rect.map(f).join(',')})`).join(',');
  const mms = tiles.map((t) => `vec4f(${f(t.mm[0])},${f(t.mm[1])},${f(t.wrap[0])},${f(t.wrap[1])})`).join(',');
  return /* wgsl */ `
var<private> RC: array<vec4f, ${tiles.length}> = array<vec4f, ${tiles.length}>(${rects});
var<private> MM: array<vec4f, ${tiles.length}> = array<vec4f, ${tiles.length}>(${mms});
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(2) var dst2: texture_storage_2d<rgba8unorm, write>;
var<private> lo: vec2i; var<private> sz: vec2i; var<private> wp: vec2f;
fn H(p: vec2i) -> f32 { var q = p - lo;
  q.x = select(clamp(q.x, 0, sz.x - 1), ((q.x % sz.x) + sz.x) % sz.x, wp.x > 0.5); q.y = select(clamp(q.y, 0, sz.y - 1), ((q.y % sz.y) + sz.y) % sz.y, wp.y > 0.5);
  return textureLoad(src, q + lo, 0).x; }
fn L(p: vec2i) -> vec4f { var q = p - lo;
  q.x = select(clamp(q.x, 0, sz.x - 1), ((q.x % sz.x) + sz.x) % sz.x, wp.x > 0.5); q.y = select(clamp(q.y, 0, sz.y - 1), ((q.y % sz.y) + sz.y) % sz.y, wp.y > 0.5);
  return textureLoad(src, q + lo, 0); }
@compute @workgroup_size(8, 8) fn resolve(@builtin(global_invocation_id) g: vec3u) {
  if (g.x >= ${AW}u || g.y >= ${AH_USED}u) { return; }
  let p = vec2i(g.xy); let t = i32(textureLoad(src, p, 0).w) - 1;
  if (t < 0) { textureStore(dst, g.xy, vec4f(0.5, 0.5, 0.5, 0.0)); textureStore(dst2, g.xy, vec4f(0)); return; }
  let r = RC[t]; let m = MM[t]; lo = vec2i(r.xy) + ${GUT}; sz = vec2i(r.zw) - ${2 * GUT}; wp = m.zw;
  let tx = m.xy / vec2f(sz); //
  let c = L(p); let h = c.x;
  let gx = (H(p + vec2i(1, 0)) - H(p - vec2i(1, 0))) / (2.0 * tx.x); let gy = (H(p + vec2i(0, 1)) - H(p - vec2i(0, 1))) / (2.0 * tx.y);
  //
  var occ = 0.0; var open = 0.0;
  for (var k = 0; k < 8; k++) { let a = f32(k) * 0.785398 + 0.39; let d = vec2f(cos(a), sin(a)); var hz = 0.0; var dn = 0.0;
    for (var s = 1; s <= 4; s++) { let dist = f32(s * s) * 0.45 + 0.3; let o = vec2i(round(d * dist / tx)); let dh = H(p + o) - h; hz = max(hz, dh / dist); dn = max(dn, -dh / dist); }
    occ += hz / sqrt(1.0 + hz * hz); open += dn / sqrt(1.0 + dn * dn); }
  occ /= 8.0; open /= 8.0;
  let e = vec2f(gx, gy) / ${f(SMAX)}; let enc = sign(e) * sqrt(min(abs(e), vec2f(1)));
  textureStore(dst, g.xy, vec4f(enc * 0.5 + 0.5, h / ${f(HMAX * 2)} + 0.5, clamp(occ * 1.6, 0.0, 1.0)));
  textureStore(dst2, g.xy, vec4f(c.y, c.z, clamp(open * 1.6, 0.0, 1.0), 1.0));
}
`;
}
export const mipWGSL = /* wgsl */ `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var dst: texture_storage_2d<rgba8unorm, write>;
@compute @workgroup_size(8, 8) fn down(@builtin(global_invocation_id) g: vec3u) {
  let d = textureDimensions(dst); if (g.x >= d.x || g.y >= d.y) { return; } let p = vec2i(g.xy) * 2;
  textureStore(dst, g.xy, (textureLoad(src, p, 0) + textureLoad(src, p + vec2i(1, 0), 0) + textureLoad(src, p + vec2i(0, 1), 0) + textureLoad(src, p + vec2i(1, 1), 0)) * 0.25);
}
`;
