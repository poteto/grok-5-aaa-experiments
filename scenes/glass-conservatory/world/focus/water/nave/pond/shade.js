import { NAVE_SPILLS, NAVE_SPOUT, NAVE_FRAME } from '../flow.js';
const f = (v) => (+v).toFixed(4),
  v2 = (a) => `vec2f(${f(a[0])}, ${f(a[1])})`,
  v3 = (a) => `vec3f(${a.map(f).join(', ')})`;

export const POND = {
  amp: 0.75,
  reach: 0.75,
  gain: 1.2,
  contrast: 1.0,
  sheen: 1.0,
  mirror: 0.14,
  glint: 1.0,
  dark: 0.55,
  bend: 1.0,
  turn: 0.35,
  elev: 0.62,
  stretch: 1.6,
  glaze: 0.3,
  gust: 0.3,
};

export function skyCentre() {
  const s = NAVE_SPILLS[0],
    D = NAVE_FRAME.ef;
  return [s.to[0] + D[0] * 1.3, s.to[1] + 0.15, s.to[2] + D[1] * 1.3];
}

function code(K, basin) {
  const src = basin
    ? [
        {
          to: NAVE_SPOUT.to,
          from: NAVE_SPOUT.from,
          axis: [0.8, -0.6],
          land: 0.06,
          width: 0.07,
          flow: 0.6,
          time: NAVE_SPOUT.time,
          v0: NAVE_SPOUT.v0,
        },
      ]
    : NAVE_SPILLS;
  const pc = skyCentre(),
    s0 = src[0],
    c0 = s0.coreAt || s0.to;
  const mirrors = src
    .map(
      (s, i) =>
        `  mir = max(mir, wtrNaveMir(wp, Rm, ${v3(s.to)}, ${v3(s.from)}, ${v2(s.axis)}, vec2f(${f(s.land / 2 + 0.01)}, ${f(s.width / 2)}), ${f(s.shoulder ? 0.4 : 1)}, ${f(i * 1.7)}, t));`,
    )
    .join('\n');
  const S = basin ? 0.45 : 1;
  return (
    K.wgsl +
    /* wgsl */ `
var<private> wtrNaveW: vec2f; var<private> wtrNaveE: f32; var<private> wtrNaveVar: f32; var<private> wtrNavePx: f32 = 0.003;
fn wtrNaveKn(i: i32) -> f32 { return max(1.0 + srfNavePondD(i), 0.0); }
fn wtrNaveRot(v: vec2f, a: f32) -> vec2f { let c = cos(a); let s = sin(a); return vec2f(c * v.x - s * v.y, s * v.x + c * v.y); }
const wtrNaveSrc: vec2f = ${v2([c0[0], c0[2]])};
const wtrNaveOut: vec2f = ${v2(NAVE_FRAME.ef)};

fn wtrNaveVis(dir: vec2f, k: f32, fp: f32, vd: vec2f, el: f32) -> f32 {
  let cc = dot(dir, vd); return 1.0 - smoothstep(1.4, 3.6, fp * mix(1.0, el, cc * cc) * k * 0.6);
}

fn wtrNaveArcs(d: vec2f, t: f32, per: f32, lam: f32, seed: f32, fp: f32, vd: vec2f, el: f32, warp: f32, jit: f32) -> vec2f {
  let k0 = 6.2832 / lam; let c = 0.5 * sqrt(9.81 / k0); let r0 = length(d);
  let u = (t - r0 / c) / per + 100.0 + seed * 0.31; let j0 = floor(u); var o = vec2f(0.0);
  for (var n = -1; n <= 1; n++) {
    let j = j0 + f32(n); let h = hash33(vec3f(j, seed * 5.3, 1.7)); let h2 = hash33(vec3f(j, seed * 2.9, 7.3));
    let q = d - (h2.xy - 0.5) * jit; let lq = length(q) + 1e-4; let dir = q / lq; let age = (u - j - 0.1 - 0.8 * h.x) * per;
    let x = (lq - r0) + warp - age * c; let w = min(lam * (0.8 + 0.8 * h.y) + 0.04 * r0, per * c * 0.5); let e = x / w; if (abs(e) > 1.8) { continue; }
    let k = k0 * (0.75 + 0.6 * h2.z); let tau = max(r0 / c + age, 0.0); let a = h.z * 6.2832; let span = mix(0.85, 0.4, fract(h.x * 7.31));
    let side = max(smoothstep(span - 0.35, span + 0.25, dot(dir, vec2f(cos(a), sin(a)))), 0.2 * (1.0 - smoothstep(0.1, 0.3, r0)));
    let rag = 0.3 + 1.1 * smoothstep(0.35, 0.65, tnoise(dir * (0.5 + 0.4 * r0) + h2.yx * 4.0));
    o += dir * cos(k * x - k * c * tau + h.z * 6.283) * exp(-e * e * 1.5) * (0.25 + 1.5 * h.y * h.y) * side * rag * wtrNaveVis(dir, k, fp, vd, el) * smoothstep(0.0, 0.25, tau);
  }
  return o;
}

// A field of short-crested wave groups. Each cell of a loose lattice holds one group at a time; every group has its
fn wtrNaveGroups(p: vec2f, t: f32, cell: f32, lam: f32, spread: f32, seed: f32, fp: f32, vd: vec2f, el: f32) -> vec2f {
  let g = p / cell; let gi = floor(g); var o = vec2f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let id = gi + vec2f(f32(x), f32(y));
    let h0 = hash33(vec3f(id, seed));
    let life = 2.2 + 1.8 * h0.x;
    let ph = t / life + h0.y * 7.0; let cyc = floor(ph); let a = ph - cyc;
    let h = hash33(vec3f(id + cyc * 0.37, seed + cyc * 1.31)); let h2 = hash33(vec3f(id.yx - cyc * 0.71, seed + 9.1 + cyc));
    if (h2.z < 0.35) { continue; }
    let c0 = (id + 0.15 + 0.7 * h.xy) * cell;
    let out0 = normalize(c0 - wtrNaveSrc + vec2f(1e-3, 0.0));
    var turn = (h.z - 0.5) * 2.0 * spread;
    if (h2.z > 0.86) { turn += 2.2 * sign(turn + 1e-3); }
    let dir = wtrNaveRot(out0, turn);
    let l = lam * (0.7 + 0.7 * h2.x); let k = 6.2832 / l; let cg = 0.5 * sqrt(9.81 / k);
    let travel = min(cg * life, cell * 0.6);
    let q = p - (c0 + dir * (a - 0.5) * travel);
    let len = cell * (0.22 + 0.1 * h2.y); let wid = cell * (0.36 + 0.14 * h0.z);
    let ac = dot(q, vec2f(-dir.y, dir.x));
    let curv = (0.2 + 1.3 * fract(h.x * 5.3 + h2.y)) / cell * 0.5;
    let al = dot(q, dir) + ac * ac * curv;
    let e2 = al * al / (len * len) + ac * ac / (wid * wid);
    if (e2 > 3.5) { continue; }
    let env = exp(-e2 * 1.3) * sin(3.14159 * a) * (0.4 + 1.2 * fract(h2.x * 7.7 + h.y * 3.1));
    let nd = normalize(dir + vec2f(-dir.y, dir.x) * 2.0 * ac * curv);
    o += nd * cos(k * al - k * cg * a * life + h.y * 6.283) * env * wtrNaveVis(nd, k, fp, vd, el);
  } }
  return o;
}

fn wtrNaveSlope(p: vec2f, t: f32) -> vec2f {
  let vc = vec3f(p.x, ${f(s0.to[1])}, p.y) - F.camPos.xyz; let vl = max(length(vc), 0.1);
  let fp = vl / (F.proj[1][1] * F.viewport.y * 0.5); wtrNavePx = fp;
  let el = 1.0 / max(abs(vc.y) / vl, 0.1); let vd = normalize(vc.xz + vec2f(1e-4, 0.0));
  let n1 = tnoise4(p * 0.45 + 0.21) - 0.5; let n2 = tnoise4(p.yx * 1.3 + vec2f(t * 0.02, 0.6)) - 0.5;
  var o = vec2f(0.0); var en = 0.0; wtrNaveVar = 0.0;
  let S = ${f(S)};
  let d = p - wtrNaveSrc; let l = length(d) + 1e-4;
  let rc = ${f(1.15 * S * POND.reach)} * wtrNaveKn(1);
  if (l < rc * 2.8) {
    let A = ${f(POND.amp)} * wtrNaveKn(0);
    let fwd = dot(d / l, wtrNaveOut);
    let lobe = ${basin ? '1.0' : '(0.8 + 0.3 * fwd)'} * (0.75 + 0.5 * saturate(0.5 + n1.x * 2.5));
    let le = l / lobe;
    let die = 1.0 - smoothstep(rc * 0.8, rc * 1.8, le);
    let warp = (n1.y * 0.25 + n2.y * 0.06) * min(l * 1.5, 1.5) * S;
    let sp = inverseSqrt(1.0 + l / S);
    var w = vec2f(0.0);
    let near = exp(-le / (${f(0.7 * POND.reach)} * S * wtrNaveKn(1) + 1e-3));
    if (near > 0.03) {
      w += wtrNaveArcs(d, t, 0.9, 0.14 * (0.5 + 0.5 * S), 1.0, fp, vd, el, warp * 1.5, 0.8 * S) * near * 0.8;
      w += wtrNaveArcs(d, t, 0.7, 0.1 * (0.5 + 0.5 * S), 2.0, fp, vd, el, warp * 1.3 + n1.z * 0.15 * S, 0.8 * S) * near * 0.8;
      w += wtrNaveArcs(d, t, 0.5, 0.06 * (0.5 + 0.5 * S), 3.0, fp, vd, el, warp * 0.6, 0.4 * S) * near * near * 1.3;
    }
    let mid = exp(-le / (rc * 0.8 + 1e-3)) * smoothstep(0.03, 0.25 * S, l) * die;
    let pw = p + n1.zw * 0.25 * S + n2.xy * 0.05 * S;
    w += wtrNaveGroups(pw, t, 0.55 * S, 0.16 * (0.5 + 0.5 * S), 0.7, 3.0, fp, vd, el) * mid * 1.3;
    w += wtrNaveGroups(pw + 3.1, t + 11.0, 0.4 * S, 0.11 * (0.5 + 0.5 * S), 1.0, 7.0, fp, vd, el) * mid * exp(-le / (rc * 0.8 + 1e-3)) * 1.5;
    let cz = exp(-l * l / (0.12 * S * S));
    if (cz > 0.02) {
      let ph = t * 2.5; let ia = floor(ph); let ib = floor(ph + 0.5); let fa = ph - ia; let fb = fract(ph + 0.5); let dr = d / l * 0.3;
      let A1 = tnoise4((d - dr * (fa - 0.5) * 0.4) * 3.2 / S + vec2f(fract(ia * 0.618), fract(ia * 0.377)) * 3.0) - 0.5;
      let B1 = tnoise4((d - dr * (fb - 0.5) * 0.4).yx * 4.3 / S + vec2f(fract(ib * 0.291), fract(ib * 0.733)) * 3.0) - 0.5;
      let vis = 1.0 - smoothstep(0.004, 0.012, fp * el * 0.6);
      w += mix(A1.xy, B1.zw, abs(fa * 2.0 - 1.0)) * 4.0 * cz * vis;
      wtrNaveVar += cz * 0.01;
    }
    let g = 0.24 * A * smoothstep(0.0, 0.06, l) * ${basin ? '0.8' : '1.0'};
    o = w * g;
    en = g / ${f(POND.amp)} * max(near, mid) * 0.5 * sp;
  }
  wtrNaveW = o * inverseSqrt(1.0 + dot(o, o) * 25.0); wtrNaveE = en;
  wtrNaveVar += en * en * 0.1 * smoothstep(0.002, 0.008, fp);
  let a = tnoise4(p * 0.7 + vec2f(t * 0.02, t * 0.015)) - 0.5; let b = tnoise4(p.yx * 2.6 - vec2f(t * 0.04, -t * 0.05)) - 0.5;
  var s = (a.xy * 0.9 + b.zw * 0.1) * 0.006;
  let gw = gustPaw(p, t);
  if (gw > 0.0 && M.p[0].w < 0.5) {
    let wd = F.wind.xy; let u = dot(p, wd); let v = dot(p, vec2f(-wd.y, wd.x));
    let paw = smoothstep(0.45, 0.75, tnoise(vec2f(u * 0.5 - t * 0.9, v * 0.7)));
    let ww = (tnoise(p * 2.3 + t * 0.2) - 0.5) * 9.0;
    s += gw * (0.1 + 0.9 * paw) * ${f(POND.gust)} * (b.xy * 0.12 + wd * (sin(u * 55.0 - t * 24.0 + ww) * 0.05 + sin(u * 83.0 + v * 20.0 - t * 30.0 + ww * 1.7) * 0.03));
  }
  s += rainRings(p * 0.75, t, leakZone(p) * rainNow(), vl) * 1.4; if (M.p[0].w < 0.5) { s += runoffRings(p, t); }
  for (var i = 0; i < 4; i++) { let im = M.q[i]; if (im.w > 0.0) { s += ring(p - im.xy, im.z * 0.28, 60.0, 0.06 + im.z * 0.06) * im.w * 0.25 * exp(-im.z * 2.2); } }
  return s + wtrNaveW * 0.8;
}
const wtrNavePC = ${v3(pc)};
fn wtrNaveEnvAt(d: vec3f, l: i32, lod: f32) -> vec4f { return textureSampleLevel(wtrNaveSky, linSamp, wtrNaveHemi(d), l, lod); }
fn wtrNaveFar(o: vec3f, d: vec3f, l: i32, lod: f32) -> vec3f {
  let rel = o - wtrNavePC; var t = 5.0;
  for (var i = 0; i < 3; i++) { let z = wtrNaveEnvAt(normalize(rel + d * t), l, 3.0).a; let b = dot(rel, d); let c = dot(rel, rel) - z * z; t = max(-b + sqrt(max(b * b - c, 0.0)), 0.2); }
  return wtrNaveEnvAt(normalize(rel + d * t), l, lod).rgb * ambGain();
}
fn wtrNaveSSR(o: vec3f, d: vec3f, lod: f32) -> vec4f {
  var t = 0.06; var st = 0.08;
  for (var i = 0; i < 24; i++) {
    let q = toUV(o + d * t);
    if (q.z < 0.1 || any(q.xy < vec2f(0.0)) || any(q.xy > vec2f(1.0))) { break; }
    let dz = q.z - sDepth(q.xy);
    if (dz > 0.0 && dz < st * 1.5 + 0.15) {
      var a = t - st; var b = t;
      for (var k = 0; k < 4; k++) { let m = 0.5 * (a + b); let r = toUV(o + d * m); if (r.z > sDepth(r.xy)) { b = m; } else { a = m; } }
      let r = toUV(o + d * b); let e = min(r.xy, 1.0 - r.xy);
      return vec4f(min(textureSampleLevel(matTex0, linSamp, r.xy, lod).rgb, vec3f(60.0)), smoothstep(0.0, 0.1, min(e.x, e.y)) * smoothstep(24.0, 18.0, f32(i)));
    }
    t += st; st *= 1.2;
  }
  return vec4f(0.0);
}

fn wtrNaveMir(o: vec3f, d: vec3f, lo: vec3f, hi: vec3f, ax: vec2f, hw: vec2f, k: f32, sd: f32, t: f32) -> f32 {
  let nrm = vec2f(-ax.y, ax.x); let dn = dot(d.xz, nrm); if (abs(dn) < 0.05) { return 0.0; }
  let mid = mix(lo, hi, 0.3);
  let s = dot(mid.xz - o.xz, nrm) / dn; if (s < -0.05) { return 0.0; }
  let q = o + d * max(s, 0.0); let H = hi.y - lo.y; let h = (q.y - lo.y) / H; if (h < -0.05 || h > 1.0) { return 0.0; }
  let c = mix(lo.xz, hi.xz, 1.0 - sqrt(max(1.0 - h, 0.0)));
  let x = dot(q.xz - c, ax); let w = mix(hw.x, hw.y, h * h) + 0.02 + s * 0.03;
  let tau = sqrt(max(2.0 * (hi.y - q.y), 0.0) / 9.81);
  let n = tnoise4(vec2f(x * 6.0 + sd, (t - tau) * 3.0));
  return exp(-x * x / (w * w)) * (0.15 + 1.6 * smoothstep(0.4, 0.7, n.x * 0.6 + n.y * 0.4)) * k * (1.0 - smoothstep(0.15, 0.9, h));
}

fn wtrNaveWindow(R: vec3f, e0: f32, turn: f32, elev: f32, stretch: f32) -> vec3f {
  let hz = wtrNaveRot(normalize(R.xz + vec2f(1e-4)), turn);
  let e1 = asin(clamp(R.y, 0.0, 1.0));
  let x = (e0 - 0.29) * stretch;
  let e = elev + x / sqrt(1.0 + x * x / 0.2) + (e1 - e0);
  let ec = clamp(e, 0.08, 1.52);
  return vec3f(hz.x * cos(ec), sin(ec), hz.y * cos(ec));
}
fn wtrNaveShade(wp: vec3f, V: vec3f, sl: vec2f, under: vec3f, amb: vec3f, sun: vec3f, fc: vec2f, keep: f32) -> vec3f {
  let t = F.camPos.w;
  let n = normalize(vec3f(-sl.x, 1.0, -sl.y));
  let sig = sqrt(wtrNaveVar * 0.5 + 0.00002);
  let NoV = max(dot(n, V), 0.02);
  var Fr = 0.02 + 0.98 * pow(1.0 - NoV, 5.0 * exp(-2.69 * sig)) / (1.0 + 22.7 * pow(sig, 1.5));
  let far = smoothstep(0.002, 0.007, wtrNavePx);
  let vd = normalize(V.xz + vec2f(1e-4, 0.0));
  let tilt = dot(wtrNaveW, vd);
  let b = sl + wtrNaveW * ${f(POND.bend * 0.5)};
  var R = reflect(-V, normalize(vec3f(-b.x, 1.0, -b.y))); R.y = max(R.y, 0.02); R = normalize(R);
  let lod = clamp(log2(max(sig * 2.0 / 0.0025, 1.0)), 0.0, 5.0);
  let ok = textureDimensions(wtrNaveSky).x > 4u;
  let h = wtrNaveSSR(wp, R, clamp(lod - 2.0, 0.0, 3.0));
  let C = ${f(POND.contrast)} * wtrNaveKn(3);
  let G = ${f(POND.gain)} * wtrNaveKn(2);
  let Fm = min(Fr * G, 0.9);
  let K4 = wtrNaveKn(4);
  let head = ${basin ? '1.0' : '1.0 - smoothstep(3.2, 5.0, distance(wp.xz, wtrNaveSrc))'};
  var c = under * mix(0.85, ${f(POND.dark)}, head) * (1.0 - Fr * keep);
  let sky0 = mix(vec3f(luma(amb)), amb, 0.5) + skyRadiance(vec3f(0.0, 1.0, 0.0)) * 0.12;
  var strc = 1.0; var tint = vec3f(1.0);
  if (ok) {
    var refl = h.rgb; if (h.a < 0.98) { refl = mix(wtrNaveFar(wp, R, 0, lod), h.rgb, h.a); }
    let hz = normalize(R.xz + vec2f(1e-4));
    let mean = wtrNaveEnvAt(normalize(vec3f(hz.x, 1.0, hz.y)), 1, 6.0).rgb * ambGain();
    let m0 = max(luma(mean), 1e-3);
    let lr = max(luma(refl), 1e-4);
    let cr = mix(1.0, clamp(pow(lr / (m0 * 0.6), 0.6), 0.35, 3.0), saturate(C));
    let bw = (sl - wtrNaveW * 0.8) * 0.5 + wtrNaveW * ${f(POND.bend * 0.3)};
    var Rw = reflect(-V, normalize(vec3f(-bw.x, 1.0, -bw.y))); Rw.y = max(Rw.y, 0.02); Rw = normalize(Rw);
    let e0 = asin(clamp(V.y, 0.0, 1.0));
    let R2 = wtrNaveWindow(Rw, e0, ${f(POND.turn)}, ${f(POND.elev)}, ${f(POND.stretch)});
    let D2 = normalize((wp - wtrNavePC) * 0.3 + R2 * 10.0);
    let hi = wtrNaveEnvAt(D2, 1, lod * 0.4 + smoothstep(0.02, 0.08, wtrNaveE) * 0.6).rgb * ambGain();
    let loc = wtrNaveEnvAt(D2, 1, 4.0).rgb * ambGain();
    let zen = max(luma(wtrNaveEnvAt(vec3f(0.0, 1.0, 0.0), 1, 6.0).rgb * ambGain()), 1e-3);
    let lh = max(luma(hi), 1e-4); let ll = max(luma(loc), 1e-4);
    let rel = lh / zen; let rl = ll / zen;
    let open = smoothstep(0.6, 1.4, rel);
    let edgeK = clamp(pow(lh / ll, 1.1 * C), 0.3, 2.5);
    let hold = 1.0 / (1.0 + max(rl - 0.35, 0.0) * 5.0);
    let calm = 1.0 - 0.6 * smoothstep(0.01, 0.06, wtrNaveE);
    let hue = hi / lh;
    let leafc = mix(vec3f(1.0), hue, mix(0.75, 0.55, open));
    let ref0 = luma(sky0);
    let lvl = ref0 * (min(rel, 0.5) * 0.12 * edgeK + open * min(rel, 2.0) * 0.3 * hold * mix(1.0, clamp(edgeK, 0.4, 1.8), 0.8));
    let share = ${basin ? '0.3' : '1.0'} * ${f(POND.glaze)} * K4 * calm * head;
    let Fg = clamp(Fr * 4.0, 0.2, 1.2) * G / 1.2;
    c += refl * cr * Fm * mix(1.0, 0.7, saturate(share));
    c += leafc * lvl * Fg * share;
    strc = clamp(0.6 + 0.9 * open + 0.4 * (edgeK - 1.0), 0.5, 1.8);
    tint = mix(vec3f(1.0), hue, 0.4);
  } else { c += reflectScene(wp, R, 24) * Fm; }
  let gk = mix(0.5, 1.2, far) * mix(1.0, 0.55, smoothstep(0.25, 0.7, V.y));
  c *= 1.0 + clamp(tilt * 10.0, -0.4, 0.5) * gk;
  let x = max(tilt * 26.0, 0.0);
  let xn = max(tilt / (0.45 * wtrNaveE + 0.012), 0.0);
  let thinF = smoothstep(0.3, 1.0, x) * (0.6 + 0.4 * saturate(x - 0.3));
  let thinN = smoothstep(0.7, 1.4, xn) * smoothstep(0.004, 0.04, wtrNaveE) * 0.5;
  let resp = mix(thinN * 0.8, thinF, far);
  c += sky0 * tint * vec3f(0.97, 1.0, 1.05) * resp * strc * 0.5 * gk * ${f(POND.sheen)} * K4;
  var Rm = reflect(-V, normalize(vec3f(-b.x, 1.0, -b.y))); Rm.y = max(Rm.y, 0.01);
  var mir = 0.0;
${mirrors}
  let sky = mix(vec3f(luma(amb)), amb, 0.5);
  c += (sky * 0.9 + sun * 0.02) * mir * max(Fr, 0.12) * 2.2 * ${f(POND.mirror)} * wtrNaveKn(5);
  let L = F.sunDir.xyz; let hv = normalize(L + V);
  let rough = max(0.05, sig * 1.6);
  let glint = min(D_GGX(saturate(dot(n, hv)), rough) * 0.25 / NoV, 30.0) * max(dot(n, L), 0.0) * 0.06;
  var spark = 0.0;
  if (luma(sun) > 0.01) {
    let cs = max(0.012, wtrNavePx * 2.0); let cell = floor(wp.xz / cs); let tick = floor(t * 9.0 + hash12(cell) * 7.0);
    let r3 = hash33(vec3f(cell, tick));
    let fn_ = normalize(n + vec3f(r3.x - 0.5, 0.0, r3.y - 0.5) * (0.25 + wtrNaveE * 6.0));
    spark = smoothstep(0.985, 0.998, dot(fn_, hv)) * (0.3 + r3.z) * 1.5;
  }
  c += sun * (glint * 0.6 + spark) * ${f(POND.glint)} * wtrNaveKn(6);
  return c;
}
`
  );
}

export function patchPond(m, K, basin) {
  let s = m?.wgsl;
  if (!s) return false;
  const re = /let sl = ([^;]*);/,
    rc = /var c = under \*[^;]*;/,
    rr = /var refl = reflectScene\(si\.wp, R, 28\);[\s\S]*?24\)\);/;
  if (!re.test(s) || !rc.test(s) || !rr.test(s) || !s.includes('slope(p, t)')) return false;
  const inner = s.match(re)[1];
  const mine = inner.replace(/^wtrRings\(p, t, (.*)\)$/, '$1').replace('slope(p, t)', 'wtrNaveSlope(p, t)');
  s = s.replace(
    re,
    () => `var sl: vec2f; let wtrOn = srfNavePondK() > 0.001; if (wtrOn) { sl = ${mine}; } else { sl = ${inner}; }`,
  );
  s = s.replace(rr, (a) => `var refl = vec3f(0.0); if (!wtrOn) { ${a.replace('var refl =', 'refl =')} }`);
  const keep = s.includes('let iun =') ? '(0.55 + 0.45 * iun.a)' : '1.0';
  s = s.replace(
    rc,
    (a) => a + ` if (wtrOn) { c = wtrNaveShade(si.wp, si.v, sl, under, amb, sun, si.fragCoord, ${keep}); }`,
  );
  s = s.replace('fn materialSurface(', () => code(K, basin) + 'fn materialSurface(');
  m.wgsl = s;
  m.noMerge = true;
  return true;
}
