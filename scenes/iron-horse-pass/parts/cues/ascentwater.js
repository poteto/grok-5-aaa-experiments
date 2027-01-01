//
//
import { FALL } from '../../world/geo/ascent.js';
import { calm } from '../../world/geo/ascent-calm.js';
import { trace } from './fallpath.js';
import { group, sbuf, COMMON } from './gpu.js';
import { MASS_DECL } from '../../core/x/leaf/mass.js';

/*                                               */
//
const SHOW_FALL = false;
export function ascentFalls(S, falls) {
  if (!SHOW_FALL) return falls;
  try {
    const F = trace(S, FALL.lip, FALL.dir, FALL.drop, { width: FALL.halfWidth, feed: 160, out: 240 });
    F.name = FALL.name;
    F.weight = 1;
    F.ascent = true;
    falls.push(F);
  } catch (e) {
    console.warn('ascent fall:', e);
  }
  return falls;
}
export const stockFalls = (falls) => falls.filter((F) => !F.ascent);

//
//
const ASSET = 'cues-ascent-torrent.bin';
//
export const LOOK = [
  calm(1.05, 1.0),
  calm(1.05, 1.0),
  1.0,
  calm(1.1, 1.0),
  calm(0.85, 0.7),
  1.0,
  calm(1.1, 1.0),
  calm(1.0, 0.85),
];

const HEAD = (m) => /*wgsl*/ `
${COMMON}
@group(1) @binding(0) var<storage, read> TB: array<vec4u>;
fn tF(i: u32) -> vec4f { return bitcast<vec4f>(TB[i]); }
fn tN(p: vec3f) -> vec4f { return (noise3(p) - vec4f(0.514, 0.507, 0.496, 0.481)) * vec4f(3.47, 3.8, 3.6, 2.85); }
// sampled clear of the banks, so the thread keeps the sun the valley floor gets
fn tSun(p: vec3f) -> f32 { return sunVisVolume(p + vec3f(0.0, 2.2, 0.0)); }
fn tAmb(p: vec3f) -> vec3f { let a = ambientAvg(p + vec3f(0.0, 4.0, 0.0)); return mix(a, vec3f(lum(a)), 0.35) + vec3f(0.02, 0.025, 0.03); }
// light leaving white water
fn tWhite(amb: vec3f, sun: f32, k: vec4f) -> vec3f {
  let c = amb * 1.25 * k.y + cqWhite(0.65) * 0.27 * k.z * sun;
  return c / (1.0 + lum(c) / 2.2) * 1.25;
}
`;

const SOLID = (m) =>
  HEAD(m) +
  MASS_DECL +
  /*wgsl*/ `
const TNC = ${m.NC}u; const TNR = ${m.NR}u; const TDS = ${m.DS.toFixed(3)};
const TROW = ${m.ROW}u; const TCELL = ${m.CELL}u; const TSTONE = ${m.STONE}u; const TTMPL = ${m.TMPL}u;
const TCOL = array<f32, ${m.NC}>(${m.col.map((v) => v.toFixed(4)).join(',')});
fn tCv(r: u32, c: u32) -> f32 { return f32(TB[TCELL + r * TNC + c].y >> 24u) / 255.0; }
fn tMix(a: vec4u, b: vec4u, t: f32) -> vec4u {
  let n = mix(unpack4x8snorm(a.y).xy, unpack4x8snorm(b.y).xy, t); let u = mix(unpack4x8unorm(a.y).zw, unpack4x8unorm(b.y).zw, t);
  return vec4u(bitcast<u32>(mix(bitcast<f32>(a.x), bitcast<f32>(b.x), t)), (pack4x8snorm(vec4f(n, 0.0, 0.0)) & 0xffffu) | (pack4x8unorm(vec4f(0.0, 0.0, u)) & 0xffff0000u),
    pack4x8unorm(mix(unpack4x8unorm(a.z), unpack4x8unorm(b.z), t)), pack4x8unorm(mix(unpack4x8unorm(a.w), unpack4x8unorm(b.w), t)));
}
struct VO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec4f, @location(2) q: vec4f, @location(3) a: vec4f, @location(4) b: vec4f, @location(5) l: vec4f, @location(6) d: vec4f, @location(7) @interpolate(flat) k: u32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO; var w: vec3f; var n: vec3f; var lp: vec3f;
  if (ii < 4u) {
    // surface; ii picks the stride of the grid
    let st = 1u << ii; let nc = (TNC - 1u + st - 1u) / st;
    let cell = vi / 6u; let cn = vec2u(cqCorner(vi) * 0.5 + 0.5);
    let r = min((cell / nc + cn.y) * st, TNR - 1u); let c = min((cell % nc + cn.x) * st, TNC - 1u);
    var R0 = tF(TROW + r * 4u); var R1 = tF(TROW + r * 4u + 1u); var R2 = tF(TROW + r * 4u + 2u);
    var C = TB[TCELL + r * TNC + c]; var tc = TCOL[c]; var s = f32(r) * TDS;
    // The sheet ends where cover falls through one half. Corners beyond that line move onto it, so no fragment
    // has to be discarded.
    let cv = f32(C.y >> 24u) / 255.0;
    if (cv < 0.5) {
      let ro = min((cell / nc + 1u - cn.y) * st, TNR - 1u); let co = min((cell % nc + 1u - cn.x) * st, TNC - 1u);
      let ka = tCv(r, co); let kb = tCv(ro, c); let kd = tCv(ro, co);
      if (max(ka, max(kb, kd)) < 0.5) { o.pos = vec4f(2.0, 2.0, 2.0, 1.0); return o; }
      var rt = r; var ct = co; var kt = ka;
      if (ka < 0.5) { rt = ro; ct = c; kt = kb; if (kb < 0.5) { ct = co; kt = kd; } }
      let t = (0.5 - cv) / max(kt - cv, 1e-3);
      C = tMix(C, TB[TCELL + rt * TNC + ct], t); tc = mix(tc, TCOL[ct], t);
      if (rt != r) { let j = TROW + rt * 4u; R0 = mix(R0, tF(j), t); R1 = mix(R1, tF(j + 1u), t); R2 = mix(R2, tF(j + 2u), t); s = mix(s, f32(rt) * TDS, t); }
    }
    let c0 = unpack4x8snorm(C.y); let c1 = unpack4x8unorm(C.y); let c2 = unpack4x8unorm(C.z); let c3 = unpack4x8unorm(C.w);
    let off = tc * R1.y; let xz = R0.xy + R0.zw * (R1.x + off);
    let dep = c1.z * 3.0 - 1.5;
    n = normalize(vec3f(c0.x, sqrt(max(1.0 - dot(c0.xy, c0.xy), 0.04)), c0.y));
    w = vec3f(xz.x, bitcast<f32>(C.x) + R2.z, xz.y);
    // white water heaves in place
    let ch = c2.x * 1.25;
    let heave = sin(frame.camPos.w * 5.0 + s * 1.7 + off * 1.3) * 0.6 + sin(frame.camPos.w * 3.3 - s * 0.9 + off * 2.1) * 0.4;
    w.y += heave * 0.12 * ch * saturate(dep * 3.0);
    o.n = vec4f(n, dep);
    o.q = vec4f(off - (c3.x * 4.0 - 2.0), s, R1.z, c1.w);
    o.a = vec4f(c2.xyz * 1.25, c2.w);
    o.b = vec4f(c3.y, c3.z, c3.w * 2.0 - 1.0, abs(off) / R2.x);
    o.d = vec4f(R0.zw, R1.w, R2.y);
    o.k = 0u; lp = w;
  } else {
    let j = TSTONE + (ii - 4u) * 3u; let A = tF(j); let B = tF(j + 1u); let C = tF(j + 2u);
    let V = TB[TTMPL + vi + u32(B.w) * select(${m.lods[0][1]}u, ${m.lods[1][1]}u, vi >= ${m.lods[1][0]}u)];
    let p = vec3f(unpack2x16snorm(V.x), unpack2x16snorm(V.y).x) * 2.0; let nn = unpack4x8snorm(V.z).xyz;
    let sc = vec3f(B.x, B.y, 1.0 / B.x); let cs = vec2f(cos(B.z), sin(B.z));
    let q = p * sc * A.w; let m = nn / sc;
    w = A.xyz + vec3f(q.x * cs.x - q.z * cs.y, q.y, q.x * cs.y + q.z * cs.x);
    n = normalize(vec3f(m.x * cs.x - m.z * cs.y, m.y, m.x * cs.y + m.z * cs.x));
    o.n = vec4f(n, w.y - C.x);
    o.q = vec4f(p * A.w + C.z * 17.0, A.w);
    o.a = C; o.b = vec4f(p, 0.0); o.d = vec4f(0.0);
    o.k = 1u; lp = A.xyz + vec3f(0.0, A.w * B.y, 0.0);
  }
  var cl = frame.viewProj * vec4f(w, 1.0);
  // hold the sheet over coarse far ground
  let dv = frame.camPos.xyz - w; let dist = length(dv);
  let pq = frame.viewProj * vec4f(w + dv / dist * min(0.1 + dist * 0.004, dist * 0.3), 1.0);
  cl.z = pq.z / max(pq.w, 1e-3) * cl.w;
  o.pos = cl; o.w = w;
  o.l = vec4f(tAmb(lp), tSun(lp));
  return o;
}
@fragment fn fs(i: VO) -> GOut {
  let K0 = tF(0u); let K1 = tF(1u);
  let dv = frame.camPos.xyz - i.w; let dist = length(dv); let v = dv / dist; let px = cqPx(dist);
  let L = frame.sunDir.xyz; let now = frame.camPos.w;
  let se = cqWhite(0.8);
  var n = normalize(i.n.xyz); var col: vec3f; var pp = i.w;
  if (i.k == 1u) {
    // ---- boulder
    let g = tN(i.q.xyz / 6.0); let g2 = tN(i.q.xyz / 1.7 + 0.3) * cqLod(0.2, px);
    n = normalize(n + vec3f(g.r, g.g, g.b) * 0.3 + g2.rgb * 0.2);
    var alb = mix(vec3f(0.15, 0.15, 0.15), vec3f(0.3, 0.28, 0.25), i.a.z * i.a.z) * (1.0 + 0.28 * g.r + 0.2 * g2.g + 0.15 * g.a);
    let h = i.n.w; let wet = (1.0 - smoothstep(0.0, 0.25 + 0.6 * i.a.y, h + 0.12 * g.g)) * saturate(i.a.y * 4.0);
    let moss = saturate(i.a.w * 1.6 - 0.3 + 0.35 * g.g) * smoothstep(0.3, 0.8, n.y) * (1.0 - wet);
    alb = mix(alb, vec3f(0.1, 0.1, 0.04), moss * 0.8) * mix(1.0, 0.68, wet);
    let ao = mix(0.7, 1.0, smoothstep(0.0, 0.7 * i.q.w, h));
    let nl = max(dot(n, L), 0.0);
    col = alb * K1.z * (i.l.rgb * (0.9 + 0.7 * n.y) * ao * 1.6 + se * nl * i.l.w * 0.8);
    let R = reflect(-v, n); let fr = 0.04 + 0.4 * pow(1.0 - saturate(dot(n, v)), 5.0);
    col += wet * fr * i.l.rgb * 1.2 * saturate(R.y + 0.5) + wet * se * i.l.w * 0.4 * pow(saturate(dot(R, L)), 24.0);
  } else {
    let x = i.q.x; let s = i.q.y; let tau = i.q.z; let dep = i.n.w;
    let near = cqLod(0.4, px); let mid = cqLod(1.2, px);
    // gravel of the bed and banks
    let gv = tN(vec3f(i.w.xz / 5.0, 0.21)); let gb = tN(vec3f(i.w.xz / 30.0, 0.63));
    let cob = mix(gb.a * 0.6, gv.a, near);
    let grav = vec3f(0.21, 0.2, 0.185) * clamp(1.0 + 0.2 * gb.r + 0.4 * cob + 0.15 * gv.r * mid, 0.4, 1.6);
    let occ = 1.0 - 0.4 * i.b.x;
    let sun = i.l.w * (1.0 - 0.75 * i.a.w);
    let amb = i.l.rgb;
    let wet = 1.0 - smoothstep(0.02, 0.3, -dep + 0.08 * gv.r);
    let outer = 1.0 - smoothstep(0.45, 0.95, i.q.w + 0.1 * gv.g);
    let bank = mix(grav * mix(1.0, 0.6, wet), vec3f(0.12, 0.115, 0.06), outer * 0.7);
    let ground = bank * K1.z * (amb * 1.35 * occ + se * (max(dot(n, L), 0.0) + 0.06) * sun * 0.8);
    let wat = smoothstep(-0.04, 0.14, dep + 0.08 * gv.r * mid + 0.06 * cob);
    col = ground;
    if (wat > 0.0) {
      let acr = vec3f(i.d.x, 0.0, i.d.y); let fwd = vec3f(i.d.y, 0.0, -i.d.x);
      let ch = i.a.x; let tr = i.a.y; let cld = i.a.z; let fall = i.b.y;
      // carried with the current: streaks drawn out along the flow
      let f = (tau - now) * 3.0;
      let n1 = tN(vec3f(x / 6.5, f / 24.0, 0.37));
      let n2 = tN(vec3f(x / 2.8 + n1.r * 0.08, f / 8.0, 0.71 + now * 0.03)) * mix(0.35, 1.0, near);
      // churn that stays in place and boils
      let n3 = tN(vec3f(x / 10.0 + n1.g * 0.04, s / 8.0 - now * 0.06, now * 0.1));
      let n4 = tN(vec3f(x / 3.3 + n3.r * 0.05, (s * 0.5 + f * 0.5) / 3.7, now * 0.15 + 0.5)) * mix(0.3, 1.0, near);
      let rough = 0.4 + ch + 0.5 * i.d.w;
      let bump = vec2f(n2.r + 0.7 * n3.g, n2.g + 0.7 * n3.b + 0.4 * n1.g) * (0.08 + 0.12 * rough) * mix(0.6, 1.0, mid);
      let nw = normalize(n + acr * bump.x + fwd * bump.y);
      // clear water between rapids: the bed shows through shallows, pools run deep green, the surface reads by
      // its reflection and white is kept for lips and churn
      let steep = max(fall, smoothstep(0.93, 0.7, n.y));
      let reach = saturate(0.5 + 0.45 * gb.g + 0.25 * gb.b);
      let WK = xmWater();
      let rapid = saturate(max(smoothstep(0.55 + WK.x, 0.95 + WK.x, ch), smoothstep(0.5, 1.0, steep) * 0.6));
      let clr = (1.0 - rapid) * xmClear();
      let path = min(max(dep, 0.0) * mix(1.8, 1.3 + 1.2 * reach, clr) + mix(0.2, 0.12, clr), 2.5);
      let Tr = exp(-mix(vec3f(1.4, 0.7, 0.65), vec3f(1.5, 0.62, 0.75), clr) * path);
      let lit = amb * 1.3 * occ + se * 0.3 * sun;
      let deepc = mix(vec3f(0.07, 0.15, 0.17), mix(vec3f(0.022, 0.062, 0.05), vec3f(0.03, 0.07, 0.085), reach), clr);
      let bed = mix(grav * 0.55, grav * vec3f(0.85, 0.76, 0.6) * (0.8 + 0.4 * reach), clr);
      var body = bed * lit * Tr + deepc * lit * (1.0 - Tr.g);
      let milk = mix(saturate(cld * 0.75 + tr * 0.4 + 0.12 * n1.r), saturate(smoothstep(0.35, 1.0, cld) * 0.4 + smoothstep(0.4, 1.0, tr) * 0.25), clr);
      body = mix(body, vec3f(0.3, 0.42, 0.46) * lit, milk);
      body *= K0.w * mix(1.0, WK.z, clr);
      // reflection, rough
      let nr = normalize(mix(nw, normalize(n + (nw - n) * 0.55 + fwd * n1.b * 0.05), clr));
      let nv = saturate(dot(nr, v));
      let fr0 = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
      let fr = min(fr0 * mix(mix(0.5, 0.3, saturate(rough - 0.4)), 1.0 * WK.y, clr) * K1.y + 0.04 * clr, 0.85);
      let R = reflect(-v, nr);
      let skyR = skyRad(normalize(vec3f(R.x, max(R.y, 0.12), R.z)));
      // low rays meet the dark banks, higher ones the sky
      let bankR = mix(amb * 1.1, amb * mix(vec3f(0.35, 0.42, 0.36), vec3f(0.75, 0.62, 0.42), reach), clr);
      let sky = mix(bankR, skyR, mix(smoothstep(0.05, 0.4, R.y) * 0.7, smoothstep(0.12, 0.5, R.y + 0.12 * n1.g + 0.1 * (reach - 0.5)) * 0.85, clr));
      var wc = mix(body, sky, fr) + se * sun * mix(0.5, 0.9, clr) * pow(saturate(dot(R, L)), 100.0);
      // foam
      let far = smoothstep(0.05, 0.2, px) * K1.w;
      let streak = n1.r * 0.6 + n1.g * 0.4 + n2.g * 0.4 + n1.a * 0.3 + n2.a * 0.25;
      let boil = n3.r * 0.55 + n3.a * 0.4 + n4.a * 0.35 + n4.r * 0.3;
      let soft = 0.22 + 1.2 * px;
      // on steep water the sheet parts into ropes
      let rope = (n1.r * 0.7 + n2.r * 0.5 + n1.a * 0.4) * steep;
      let mass = smoothstep(-soft, soft, (min(ch, 0.92 - 0.17 * steep) * K0.x - 0.5 - 0.25 * clr - WK.x * xmClear()) * 2.0 + boil * 0.85 + streak * (0.6 + 0.5 * fall) + rope * 1.1 - 0.2 * steep);
      let line = smoothstep(-soft, soft * 1.5, (min(tr, 0.9) * K0.x - 0.52 - 0.3 * clr) * 2.2 + streak * 1.0 + n4.g * 0.3);
      var foam = max(mass, line * mix(0.85, 0.6, clr));
      let farF = mix(saturate(0.12 + 1.1 * max(ch, tr) * K0.x + 0.2 * streak + 0.15 * boil), saturate(1.5 * (max(ch, 0.5 * tr) * K0.x - 0.45 - WK.x) + 0.15 * streak) * WK.w, xmClear());
      foam = max(foam, farF * far * 0.9);
      foam *= 1.0 - 0.4 * smoothstep(0.8, 1.1, i.b.w);
      // relief of the froth: lit crests, cool hollows
      let fn_ = normalize(n + acr * (n3.g * 0.3 + n4.r * 0.25) + fwd * (n3.b * 0.35 + n4.g * 0.25));
      let heap = saturate(0.55 + 0.3 * boil + 0.22 * streak + 0.3 * rope + 0.7 * i.b.z + 0.6 * (fn_.y - 0.85) - 0.5 * fall * (1.0 - mass * 0.5));
      let fsun = sun * (0.6 + 1.8 * max(dot(fn_, L), 0.0));
      let white = tWhite(amb * occ, fsun, K0) * mix(mix(vec3f(0.58, 0.68, 0.82), vec3f(0.5, 0.6, 0.76), xmClear()), vec3f(1.15), heap) * mix(0.9, 1.0, mass);
      wc = mix(wc, white, foam);
      col = mix(ground, wc, wat);
      let dt = clamp(now - framePrevTime(), 0.0, 0.05);
      pp = i.w - fwd * i.d.z * dt * (1.0 - 0.7 * mass) * wat;
    }
  }
  return makeOut(col, i.w, pp);
}
`;

//
const SPRAY = (m) =>
  HEAD(m) +
  /*wgsl*/ `
const TSPRAY = ${m.SPRAY}u;
struct VO { @builtin(position) pos: vec4f, @location(0) q: vec4f, @location(1) c: vec4f, @location(2) fg: vec4f, @location(3) e: vec4f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  let j = TSPRAY + ii * 4u; let A = tF(j); let B = tF(j + 1u); let C = tF(j + 2u); let D = tF(j + 3u);
  let K0 = tF(0u); let K1 = tF(1u);
  let cn = cqCorner(vi); let kind = C.x; let life = B.w;
  let ph = frame.camPos.w / life + C.z * 7.0; let a = fract(ph); let t = a * life;
  let r = cqR3(ii * 131u + u32(ph + 64.0) * 7919u) - 0.5;
  let src = A.xyz + vec3f(r.x * 0.8, D.y, r.z * 0.8);
  var vel = B.xyz * (1.0 + r * 0.5);
  var c: vec3f; var rad: f32; var al: f32; var str = 1.0;
  if (kind < 0.5) {
    // drops with drag
    let k = 1.0; let vt = vec3f(0.0, -9.81 / k, 0.0); let e = exp(-k * t);
    c = src + vt * t + (vel - vt) * (1.0 - e) / k; vel = vt + (vel - vt) * e;
    rad = A.w * (0.5 + 0.8 * a); al = C.y * smoothstep(0.0, 0.12, a) * (1.0 - smoothstep(0.4, 1.0, a)); str = 0.9;
    al *= smoothstep(C.w - 0.3, C.w + 0.3, c.y - D.y);
  } else if (kind < 1.5) {
    // mist stays low over the plunge and thins before it leaves the water
    c = src + vel * t * 0.4 + frame.wind.xyz * t * 0.12;
    rad = A.w * (0.5 + 0.6 * a); al = C.y * 0.35 * smoothstep(0.0, 0.25, a) * (1.0 - smoothstep(0.4, 1.0, a));
  } else {
    c = src + vel * t + vec3f(0.0, 0.25 * sin(a * 3.1416), 0.0);
    rad = A.w * (0.6 + 0.4 * a); al = C.y * 0.6 * smoothstep(0.0, 0.2, a) * (1.0 - smoothstep(0.5, 1.0, a));
  }
  let dv = c - frame.camPos.xyz; let dist = length(dv); let v = dv / dist;
  let rt = normalize(cross(v, vec3f(0.0, 1.0, 0.0))); let up = cross(rt, v);
  let px = cqPx(dist); let R = max(rad, px * 1.5);
  // bursts come and go along each lip
  let surge = 0.65 + 0.35 * sin(frame.camPos.w * 1.9 + D.x * 0.7);
  al *= K1.x * surge * mix(0.6, 1.0, smoothstep(15.0, 70.0, dist)) * (rad / R) * (1.0 - smoothstep(260.0, 380.0, dist));
  let w = c + rt * cn.x * R + up * cn.y * R * str;
  let sun = tSun(src + vec3f(0.0, 0.5, 0.0));
  let fwdl = clamp(cqSun(dot(v, frame.sunDir.xyz)), 0.8, 1.8);
  var o: VO;
  var cl = frame.viewProj * vec4f(w, 1.0);
  let pq = frame.viewProj * vec4f(w - v * min(R + 0.3, dist * 0.3), 1.0);
  cl.z = pq.z / max(pq.w, 1e-3) * cl.w;
  o.pos = select(cl, vec4f(2.0, 2.0, 2.0, 1.0), al < 0.004);
  o.q = vec4f(cn, C.z * 9.0 + r.y, a);
  o.c = vec4f(tWhite(tAmb(src), sun * fwdl, K0) * 1.05, al);
  o.e = vec4f(dist, R, kind, dot(rt, frame.sunDir.xyz));
  o.fg = cqFog(c);
  return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let q = i.q.xy; let r = length(q); let a = i.q.w;
  let n = tN(vec3f(q * vec2f(0.22, 0.14) + i.q.z, i.q.z + a * 0.3));
  let mist = step(0.5, i.e.z) * step(i.e.z, 1.5);
  let d = 0.75 - r + (n.r * 0.3 + n.a * 0.3 + n.g * 0.18) * (1.0 - 0.5 * mist) - 0.3 * a;
  var al = smoothstep(0.0, mix(0.5, 0.9, mist), d) * (1.0 - smoothstep(0.7, 1.0, r)) * i.c.a;
  al *= saturate((sceneDist(i.pos.xy * frame.res.zw) - i.e.x + i.e.y * 0.5) / max(i.e.y, 0.3));
  al = saturate(al);
  let lit = saturate(0.6 + 0.4 * q.y + 0.3 * q.x * i.e.w + 0.15 * n.r);
  let col = i.c.rgb * mix(vec3f(0.72, 0.8, 0.92), vec3f(1.08), lit);
  return vec4f((col * i.fg.a + i.fg.rgb) * al, al);
}
`;

export async function makeTorrent(ctx, S, K) {
  let A = null;
  try {
    const b = await ctx.loadAsset(ASSET, true);
    if (b) A = ctx.unpack(__fsv(b));
  } catch (e) {
    console.warn('ascent torrent:', e);
  }
  if (!A?.gpu) return null;
  const m = A.meta,
    G = new Uint32Array(A.gpu),
    F = new Float32Array(G.buffer);
  //
  const lift = new Float32Array(m.NR);
  for (let r = 0; r < m.NR; r += 4) {
    const o = (m.ROW + r * 4) * 4,
      x = F[o] + F[o + 2] * F[o + 4],
      z = F[o + 1] + F[o + 3] * F[o + 4],
      d = S.H(x, z) - F[o + 12];
    lift[r] = Math.abs(d) > 0.25 && Math.abs(d) < 8 ? d : 0;
  }
  const sm = new Float32Array(m.NR);
  let moved = false;
  for (let r = 0; r < m.NR; r++) {
    let s = 0,
      c = 0;
    for (let q = -16; q <= 16; q += 4) {
      const j = ((r + q) >> 2) << 2;
      if (j >= 0 && j < m.NR) {
        s += lift[j];
        c++;
      }
    }
    sm[r] = s / c;
    if (sm[r]) {
      moved = true;
      F[(m.ROW + r * 4) * 4 + 10] = sm[r];
    }
  }
  if (moved)
    for (const ch of m.chunks) {
      const l = sm[(ch[0] + ch[1]) >> 1];
      for (let j = ch[6]; j < ch[7]; j++) {
        const o = (m.STONE + j * 3) * 4;
        F[o + 1] += l;
        F[o + 8] += l;
      }
      for (let j = ch[8]; j < ch[9]; j++) F[(m.SPRAY + j * 4) * 4 + 13] = l;
    }
  const look = Float32Array.from(LOOK),
    U = new Float32Array(16),
    sb = sbuf(ctx, G);
  const write = () => {
    U.set(look);
    U[4] = look[4] * K.spray;
    ctx.device.queue.writeBuffer(sb, 0, U);
  };
  write();
  const g = group(ctx, [{ s: sb }]);
  const on = () => K.on > 0 && K.falls > 0;
  let runs = [],
    stones = [],
    spray = [];
  const d1 = ctx.addDrawable({
    label: 'cues.torrent',
    code: SOLID(m),
    ...g,
    draw: (p) => {
      if (!on()) return;
      for (const [a, b, l] of runs) {
        const st = 1 << l,
          nc = Math.ceil((m.NC - 1) / st);
        p.draw((Math.ceil(b / st) - a / st) * nc * 6, 1, (a / st) * nc * 6, l);
      }
      for (const [a, b, l] of stones) p.draw(m.lods[l][1], b - a, m.lods[l][0], 4 + a);
    },
  });
  const d2 = ctx.addDrawable({
    label: 'cues.torrent.spray',
    layer: 'transparent',
    code: SPRAY(m),
    ...g,
    draw: (p) => {
      if (!on()) return;
      for (const [a, b] of spray) p.draw(6, b - a, 0, a);
    },
  });
  const push = (L, a, b, l) => {
    if (b <= a) return;
    const q = L[L.length - 1];
    if (q && q[1] === a && q[2] === l) q[1] = b;
    else L.push([a, b, l]);
  };
  const update = (t, fr) => {
    const V = fr?.views?.[0];
    if (!V) return;
    const pl = V.planes,
      c = V.camPos,
      ps = V.pxScale || 1400;
    runs = [];
    stones = [];
    spray = [];
    for (const ch of m.chunks) {
      if (pl && !pl.every((p) => p[0] * ch[2] + p[1] * ch[3] + p[2] * ch[4] + p[3] > -ch[5])) continue;
      const d = Math.max(1, Math.hypot(ch[2] - c[0], ch[3] - c[1], ch[4] - c[2]) - ch[5] * 0.5),
        ppm = ps / d;
      push(runs, ch[0], ch[1], ppm > 9 ? 0 : 1);
      if (ppm > 1.5) push(stones, ch[6], ch[7], ppm > 20 ? 0 : 1);
      if (d < 380) push(spray, ch[8], ch[9], 0);
    }
    d1.hidden = !on() || !runs.length;
    d2.hidden = !on() || !spray.length || !(K.spray > 0);
  };
  return {
    write,
    update,
    look,
    dispose() {
      sb.destroy();
    },
  };
}
function __fsv(buf) {
  const u = new Uint8Array(buf),
    L = u.length,
    v = new DataView(buf),
    M = 0x31565346;
  if (L < 24 || v.getUint32(0, true) !== M || v.getUint32(L - 4, true) !== M) return buf;
  const g = (i) => v.getUint32(i, true),
    len = g(L - 12),
    n = g(L - 8),
    out = buf.slice(0, len),
    o = new Uint8Array(out);
  new DataView(out).setUint32(0, g(L - 16), true);
  for (let r = 0, t = L - 16 - n * 20; r < n; r++, t += 20) {
    const at = g(t),
      c = g(t + 8),
      w = g(t + 12),
      m = g(t + 16),
      N = g(t + 4) / c,
      W = w * c;
    for (let k = 0; k < c; k++) {
      let s = at + k * N,
        d = at + k;
      for (let y = 0; y < N; y += w) {
        if (m === 3) for (let x = 0; x < w; x++, d += c) o[d] = u[s++];
        else if (m === 0) {
          if (y) for (let x = 0; x < w; x++, d += c) o[d] = o[d - W] + u[s++];
          else for (let x = 0; x < w; x++, d += c) o[d] = u[s++];
        } else if (m === 1 || !y) {
          let a = 0;
          for (let x = 0; x < w; x++, d += c) o[d] = a = (a + u[s++]) & 255;
        } else {
          let q = o[d - W],
            a = (o[d] = (q + u[s++]) & 255);
          d += c;
          for (let x = 1; x < w; x++, d += c) {
            const b = o[d - W],
              lo = a < b ? a : b,
              hi = a < b ? b : a;
            let p = a + b - q;
            p = p < lo ? lo : p > hi ? hi : p;
            o[d] = a = (p + u[s++]) & 255;
            q = b;
          }
        }
      }
    }
  }
  return out;
}
