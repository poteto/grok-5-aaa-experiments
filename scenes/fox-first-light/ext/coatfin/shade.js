import { GN, GC, G0, GR } from './mark.js';

export const ROWS = 22;

const f4 = (v) => v.toFixed(4);
const HEAD = (o) => /* wgsl */ `
fn cfP(i: i32) -> vec4f { return ${o.data}(i); }
var<private> cfK: f32 = 0.0;
var<private> cfA: vec4f = vec4f(1.0, 1.0, 1.0, 0.0);   // gain rgb at the inner point, white share
var<private> cfB: vec4f = vec4f(1.0, 1.0, 1.0, 0.0);   // gain rgb at the outer point, share of the softened edge
var<private> cfC: vec4f = vec4f(1.0, 0.0, 1.0, 0.0);   // direct gain, softened whiteness, hold kept, fur cleared
var<private> cfE: vec2f = vec2f(0.0, 1.0);             // russet share, saturation
var<private> cfM: vec4f = vec4f(0.0);                  // colour taken across the edge, share
var<private> cfF: vec4f = vec4f(1.0, 1.0, 0.0, 0.0);   // coat snow kept, coat snow level, frost on this hair, soft snow on this hair
var<private> cfT: f32 = 1.0;
var<private> cfW: f32 = 1.0;                           // extra width of a snowy hair
var<private> cfSd: vec4f = vec4f(0.0);                 // light on snow over the skin: direct, share
var<private> cfSa: vec3f = vec3f(0.0);
${o.dbg ? 'var<private> cfD: vec3f = vec3f(0.0); var<private> cfD2: vec3f = vec3f(0.0); var<private> cfS: f32 = 0.0;' : ''}
fn cfOn() -> f32 { return select(0.0, cfP(0).x * cfP(0).y, u.light.w < 0.5); }
fn cfL(c: vec3f) -> f32 { return dot(c, LW); }
fn cfHue(c: vec3f) -> vec3f { return c / max(cfL(c), 1e-5); }
fn cfWhite(c: vec3f) -> f32 { let mx = max(max(c.r, c.g), max(c.b, 1e-4)); return (1.0 - smoothstep(0.3, 0.7, (mx - min(min(c.r, c.g), c.b)) / mx)) * smoothstep(0.12, 0.25, cfL(c)); }
fn cfG(x: f32) -> f32 { return exp(-x * x); }
fn cfN3(p: vec3f, k: f32) -> f32 { return clamp((vnoise3(p) - 0.5) * k, -1.3, 1.3); }

fn cfG1(i: i32) -> f32 { let j = i / 3; let v = u32(cfP(${ROWS} + j / 4)[j & 3]); return (f32((v >> (8u * u32(i - 3 * j))) & 255u) - 128.0) * ${f4((GR / 127) * 1000)} * 0.001; }
// Distance in metres from the boundary of the white markings, positive inside.
fn cfDist(p: vec3f) -> f32 {
  let q = clamp((vec3f(p.xy, abs(p.z)) - vec3f(${G0.map(f4).join(', ')})) / ${GC}, vec3f(0.0), vec3f(${GN[0] - 1.01}, ${GN[1] - 1.01}, ${GN[2] - 1.01}));
  let f = floor(q); let w = q - f; let c = vec3i(f); let i = c.x + ${GN[0]} * (c.y + ${GN[1]} * c.z); let j = i + ${GN[0] * GN[1]};
  let a = mix(mix(cfG1(i), cfG1(i + 1), w.x), mix(cfG1(i + ${GN[0]}), cfG1(i + ${GN[0] + 1}), w.x), w.y);
  let b = mix(mix(cfG1(j), cfG1(j + 1), w.x), mix(cfG1(j + ${GN[0]}), cfG1(j + ${GN[0] + 1}), w.x), w.y);
  return mix(a, b, w.z);
}

// Across the boundary of the bib, locks of white and russet cross over a wider stretch.
// Returns the whiteness this hair shows and the share of softening.
fn cfEdge(r: vec3f, C: vec3f, rnd: f32, strand: f32) -> vec2f {
  let ow = cfWhite(C);
  cfM = vec4f(0.0);
  let E3 = cfP(3); let l = cfL(C);
  if (E3.y <= 0.0 || r.x < 0.13 || r.y < 0.18 || r.y > 0.40 || l < 0.09) { return vec2f(ow, 0.0); }
  let face = max(smoothstep(0.27, 0.35, r.x), 0.7 * smoothstep(0.30, 0.34, r.y));
  let wid = max(E3.z, 0.002) * mix(1.0, cfP(18).w, face);
  let d = cfDist(r) + cfP(11).z * (1.0 - face);
  if (abs(d) > wid * 1.5) { return vec2f(ow, 0.0); }
  var keep = 1.0 - smoothstep(0.372, 0.392, r.y);
  let e0 = u.eyes[0].center;
  if (e0.w > 0.0) { keep *= smoothstep(1.6, 3.0, distance(vec3f(r.xy, abs(r.z)), vec3f(e0.xy, abs(e0.z))) / e0.w); }
  let amt = saturate(E3.y * cfK) * (1.0 - smoothstep(wid * 0.9, wid * 1.5, abs(d))) * keep * smoothstep(0.09, 0.14, l) * smoothstep(0.13, 0.16, r.x) * smoothstep(0.18, 0.2, r.y);
  if (amt <= 0.0) { return vec2f(ow, 0.0); }
  // streaks run down the chest and back along the cheek
  let q = mix(r * vec3f(75.0, 26.0, 85.0), r * vec3f(32.0, 95.0, 95.0), face);
  let st = (cfN3(q + 13.0, 3.4) + 0.6 * (rnd - 0.5)) * strand;
  let t0 = smoothstep(-wid, wid, d + st * wid * cfP(9).y);
  let tw = mix(t0, smoothstep(-0.3, 0.3, st * 0.5 + (t0 - 0.5) * 2.2), cfP(14).z * strand);
  let cw = vec3f(0.68, 0.61, 0.51); let cr = mix(vec3f(0.34, 0.18, 0.09), vec3f(0.40, 0.195, 0.085), face);
  let rel = clamp(l / max(cfL(mix(cr, cw, ow)), 1e-3), 0.8, 1.25);
  let tg = mix(sqrt(cr), sqrt(cw), tw);
  let stay = (1.0 - saturate(abs(tw - ow) * 3.0)) * 0.7;
  cfM = vec4f(mix(tg * tg * rel, C, stay), amt);
  return vec2f(mix(ow, tw, amt), amt);
}

// Dark markings that frame the eye and the nose, in stops taken off.
fn cfFace(r: vec3f, bk: f32) -> vec2f {
  let F = cfP(4); let X = cfP(10);
  let e = u.eyes[select(0u, 1u, (r.z < 0.0) != (u.eyes[0].center.z < 0.0))];
  if (e.center.w <= 0.0) { return vec2f(0.0); }
  let d = r - e.center.xyz;
  var up = cross(e.axis.xyz, e.tang.xyz); if (dot(up, e.up.xyz) < 0.0) { up = -up; }
  let a = dot(d, e.axis.xyz); let x = dot(d, e.tang.xyz); let y = dot(d, up);
  let hh = atan2(x, a) / max(e.axis.w, 0.05);
  let hv = atan2(y, sqrt(a * a + x * x)) / max(select(e.lid.x, e.tang.w, y > 0.0), 0.04);
  let lr = length(vec2f(hh, hv));
  let near = 1.0 - smoothstep(3.0, 4.5, length(d) / e.center.w);
  let ring = (1.0 - smoothstep(1.1, 1.1 + X.x, lr)) * near;
  // tear line from the inner corner down and forward
  let q = vec2f(d.x - 0.008, d.y + 0.004);
  let al = q.x * 0.8 - q.y * 0.6; let ac = q.x * 0.6 + q.y * 0.8;
  let tear = smoothstep(-0.004, 0.006, al) * (1.0 - smoothstep(0.012, 0.034, al)) * cfG(ac / 0.005) * smoothstep(0.006, 0.014, abs(r.z));
  // lip line and the fur right around the nose; seen from behind, the tip of the muzzle carries the nose
  let n = r - u.nose.xyz;
  let lipY = -0.010 - 0.24 * (n.x + 0.008);
  let lip = cfG((n.y - lipY) / (0.004 + 0.0015 * bk)) * smoothstep(-0.085, -0.055, n.x) * (1.0 - smoothstep(-0.012, 0.0, n.x)) * smoothstep(0.004, 0.012, abs(r.z));
  let nd = length(n * vec3f(1.0, 1.15, 0.9)) / max(u.nose.w, 0.005);
  let nose = 1.0 - smoothstep(0.45, 0.45 + X.y * (1.0 + 0.6 * bk), nd);
  return vec2f(F.x * ring + F.y * tear + F.z * (1.0 + 1.2 * bk) * lip + F.w * (1.0 + 1.3 * bk) * nose, max((1.0 - smoothstep(0.9, 1.6, lr)) * near, 1.0 - smoothstep(0.35, 0.7, nd)));
}

// r rest point, N world normal, Nr rest normal, V to the eye, C albedo, wh whiteness, edge share of the softened edge,
// tx group tone -1..1, rel lock relief, ao, len, strand 1 on fur, R rest to world
fn cfSetup(r: vec3f, N: vec3f, Nr: vec3f, V: vec3f, R: mat3x3f, C: vec3f, wh: f32, edge: f32, tx: f32, rel: f32, ao: f32, len: f32, rnd: f32, strand: f32) {
  let W1 = cfP(1); let W2 = cfP(2); let W3 = cfP(3); let F5 = cfP(5); let B6 = cfP(6); let B7 = cfP(7); let B8 = cfP(8); let X9 = cfP(9); let X10 = cfP(10); let X11 = cfP(11); let X12 = cfP(12); let X13 = cfP(13); let X14 = cfP(14); let D16 = cfP(16); let D17 = cfP(17); let X18 = cfP(18);
  let tn = D16.y;
  let lh = hflat(u.light.xyz); let vh = hflat(V);
  var side = lh - vh * dot(lh, vh); side = side / max(length(side), 0.35);
  let head = smoothstep(0.2, 0.3, r.x) * smoothstep(0.24, 0.3, r.y);
  let fm = clamp(gForm, -1.0, 1.0);
  let l0 = cfL(C);
  let w = wh * (1.0 - gTail);
  let bk = D16.x * X14.x;
  var e0 = 0.0; var e1 = 0.0; var tint = vec3f(1.0); var sat = 1.0;
  ${o.dbg ? 'cfD2 = vec3f(0.0);' : ''}

  // ---- russet coat: modelling from the bright sky toward the sun, drawn round so the near flank turns
  let rus = (1.0 - w) * smoothstep(0.04, 0.1, l0) * D17.z;
  if (rus > 0.0) {
    let key = normalize(side * 0.75 + vh * 0.45 + vec3f(0.0, 0.75, 0.0));
    let m = clamp((dot(N, key) - X12.z) * 1.4 + 0.3 * fm, -1.0, 1.0);
    let body = (1.0 - head) * (1.0 - 0.5 * gTail);
    var ev = B6.z + D17.y + X10.z * tn + B6.x * m * mix(1.0, 0.6 + F5.w, head) * mix(1.0, 0.7, gTail);
    // darker grizzled saddle, lighter shoulders
    let f = (r.x - u.m8.x) / max(u.m8.y - u.m8.x, 0.05); let dn = u.m8.z - r.y;
    var mott = 0.0; var zone = 0.0; var tg = tx;
    if (body > 0.0) {
      mott = cfN3(r * vec3f(9.0, 14.0, 12.0) + 71.0, 4.0);
      let dz = dn + 0.04 * mott;
      zone = max(smoothstep(0.09, -0.03, dz) * (1.0 - smoothstep(0.6, 1.1, f)), 0.8 * (1.0 - smoothstep(0.0, 0.55, f)) * smoothstep(0.16, 0.02, dz)) * (1.0 - gTail);
      let sh = smoothstep(0.5, 0.9, f) * (1.0 - smoothstep(1.0, 1.3, f)) * (1.0 - zone) * smoothstep(0.2, 0.08, dn);
      ev += (-B8.z * zone + B8.w * sh + B7.y * mott) * body;
      // coarser groups drawn out along the lie of the hair, back and down
      let q = select(vec3f((r.x + r.y) * 28.0, (r.y - r.x) * 75.0, r.z * 70.0), r * vec3f(30.0, 80.0, 80.0), gTail > 0.5);
      tg = mix(tx, cfN3(q + 5.0, 3.6), max(X9.w, gTail));
    }
    // groups of guard hairs: pale bands and deeper gaps, strongest on the saddle
    let g = tg * B7.x * mix(0.55, 1.0, max(zone, gTail)) * body;
    let rl = rel * B6.y * body;
    e0 += rus * (ev + 0.5 * g + 0.4 * rl);
    e1 += rus * (ev + g + rl);
    sat = mix(1.0, max(0.3, B6.w * (1.0 - 0.3 * saturate(g * 2.0) - X13.z * zone + 0.1 * saturate(-g * 2.0) - 0.06 * mott * saturate(B7.y * 4.0) + 0.05 * saturate(-m))), rus);
    tint = mix(vec3f(1.0), cfHue(mix(vec3f(1.0), vec3f(1.0, 1.05, 0.88), B8.y)), rus);
    ${o.dbg ? 'cfD2.z = saturate(m * 0.5 + 0.5);' : ''}
  }

  // ---- white fur on cheek, throat and chest
  let ww = w * D17.w;
  if (ww > 0.0) {
    let key = normalize(side * 0.6 + vh * 0.35 + vec3f(0.0, 0.9, 0.0));
    let face = smoothstep(0.26, 0.33, r.x);
    let az = abs(r.z);
    // one smooth barrel for the chest and one for the skull, so joins between parts do not show
    let cn = normalize(vec3f((r.x - 0.17) / 0.07 + 0.3, (r.y - 0.36) / 0.12, r.z / 0.06));
    let hn = normalize(vec3f((r.x - 0.30) / 0.12, (r.y - 0.375) / 0.05, r.z / 0.05));
    let Ns = normalize(mix(N, normalize(R * normalize(mix(cn, hn, smoothstep(0.25, 0.31, r.x))) + N * 1e-3), 0.6));
    let m = clamp((dot(Ns, key) - X12.y) * 1.4 + 0.25 * fm, -1.0, 1.0);
    // under the jaw: a hollow between the two jaw bones, lighter along each bone
    let n = r - u.nose.xyz;
    let lipY = -0.010 - 0.24 * (n.x + 0.008);
    let hw = clamp(0.012 - (n.x + 0.008) * 0.42, 0.012, 0.06);
    let ju = az / hw;
    let under = (1.0 - smoothstep(-0.014, 0.002, n.y - lipY)) * smoothstep(0.26, 0.30, r.x);
    let hollow = cfG(ju / 0.5) * under * (1.0 - smoothstep(-0.04, -0.012, n.x));
    let ridge = cfG((ju - 0.8) / 0.3) * under;
    // the crease where jaw meets throat
    let crease = cfG((r.x - 0.275) / 0.024) * cfG((r.y - 0.312) / 0.024) * (1.0 - smoothstep(0.03, 0.065, az));
    // the ruff at the back of the cheek
    let ruff = (1.0 - smoothstep(0.25, 0.32, r.x)) * smoothstep(0.03, 0.06, az) * smoothstep(0.28, 0.32, r.y);
    let low = (1.0 - smoothstep(0.21, 0.29, r.y)) * (1.0 - face);
    let flank = smoothstep(0.02, 0.065, az) * (1.0 - face);
    var ev = W1.z + X9.x * face + X10.w * tn + W2.x * m * (1.0 - 0.5 * saturate(bk)) + 0.5 * clamp(ao - 0.82, -0.4, 0.15);
    // seen from the front these only hint; seen from behind they carry the shape of the head
    let fk = mix(0.7, 1.0 + bk, saturate(bk));
    let sh = X12.x * (hollow - 0.3 * ridge * 0.6) * fk + W2.w * crease * mix(0.7, 1.0 + 0.6 * bk, saturate(bk)) + X12.w * (low + 0.3 * flank) + X14.y * ruff * fk;
    ev -= select(sh, 1.6 * sh / (1.6 + sh), sh > 0.0);
    var t2 = 0.0;
    if (strand > 0.0) {
      // soft groups of locks drawn back along the cheek and down the chest, with faint partings between them
      let X20 = cfP(20);
      let q = mix(mix(r * vec3f(95.0, 34.0, 95.0), r * vec3f(42.0, 115.0, 115.0), face), mix(r * vec3f(60.0, 40.0, 60.0), r * vec3f(45.0, 70.0, 70.0), face), X20.x);
      let tw = cfN3(q + 23.0, 3.4);
      let pt = smoothstep(0.56, mix(0.74, 0.9, X20.x), vnoise3(q * vec3f(1.5) + 57.0));
      t2 = (0.75 * tw + 0.35 * tx + 0.8 * X20.y * rel + X18.y * (rnd - 0.5)) * W2.y - X18.x * (pt - 0.18);
    }
    let dep = W2.z * strand * mix(0.4, 1.0, smoothstep(0.006, 0.02, len));
    e0 += ww * (ev + 0.6 * t2 - dep);
    e1 += ww * (ev + t2 + 0.2 * dep);
    let rec = saturate(0.25 - (ev + t2));
    var cool = cfHue(max(mix(vec3f(1.0), vec3f(0.93, 1.0, 1.1), W3.x * (0.5 + 0.8 * rec)), vec3f(0.5)));
    cool *= cfHue(mix(vec3f(1.0), vec3f(1.1, 0.99, 0.84), saturate(ruff * X14.y * 2.0 * (1.0 + bk))));
    tint = mix(tint, cool, ww);
    ${o.dbg ? 'cfD2.z = mix(cfD2.z, saturate(m * 0.5 + 0.5), w);' : ''}
  }
  // buff and a little shade where white meets russet
  if (edge > 0.0) {
    let mid = 4.0 * wh * (1.0 - wh) * edge;
    tint *= mix(vec3f(1.0), cfHue(vec3f(1.12, 0.98, 0.82)), saturate(mid * W3.w));
    e0 -= mid * X11.w; e1 -= mid * X11.w;
  }
  var clear = 0.0;
  if (r.x > 0.3 && r.y > 0.29) {
    let fc = cfFace(r, bk);
    e0 -= fc.x; e1 -= fc.x; clear = fc.y * F5.z;
    ${o.dbg ? 'cfD2.x = fc.x;' : ''}
  }
  let k = cfK;
  cfA = vec4f(mix(vec3f(1.0), tint * exp2(clamp(e0, -3.0, 1.5)), k), ww * k);
  cfB = vec4f(mix(vec3f(1.0), tint * exp2(clamp(e1, -3.0, 1.5)), k), edge);
  cfC = vec4f(mix(1.0, W1.w, ww * k), wh, mix(1.0, 1.0 - B8.x, k * D17.z), clear * k);
  cfE = vec2f(rus * k, mix(1.0, sat, k));
  ${o.dbg ? 'cfD = vec3f(wh, edge, saturate(tx * 0.5 + 0.5)); cfD2.y = saturate(rel * 0.5 + 0.5);' : ''}
}

// Fine frost caught hair by hair: the host's own coat snow, which ext/coat otherwise replaces.
fn cfFrostOn(r: vec3f, rnd: f32) -> bool {
  let m = cfP(15).x;
  if (m < 0.5 || cfP(0).x < 0.5 || u.light.w > 0.5) { return false; }
  return m > 1.5 || rnd < smoothstep(0.06, 0.16, r.x) * smoothstep(0.16, 0.22, r.y);
}
fn cfEyeClear(r: vec3f) -> f32 {
  let e0 = u.eyes[0].center;
  if (e0.w <= 0.0) { return 1.0; }
  return smoothstep(1.5, 2.8, distance(vec3f(r.xy, abs(r.z)), vec3f(e0.xy, abs(e0.z))) / e0.w);
}
fn cfFaceK(r: vec3f) -> f32 { return smoothstep(0.29, 0.34, r.x) * smoothstep(0.33, 0.36, r.y); }
// Where soft snow cakes after the dive: x on the muzzle, chin and cheeks, y on the chest.
fn cfCakeZone(r: vec3f, Nr: vec3f) -> vec2f {
  let S = cfP(19); let n = r - u.nose.xyz;
  var muz = smoothstep(-0.14 - 0.08 * cfP(20).w, -0.07, n.x - 0.45 * min(n.y, 0.0) - 0.3 * max(n.y - 0.04, 0.0)) * smoothstep(0.26, 0.30, r.x) * smoothstep(0.29, 0.32, r.y);
  muz *= smoothstep(0.4, 0.8, length(n * vec3f(1.0, 1.15, 0.9)) / max(u.nose.w, 0.005));
  let e0 = u.eyes[0].center;
  if (e0.w > 0.0) { muz *= smoothstep(1.4, 2.3, distance(vec3f(r.xy, abs(r.z)), vec3f(e0.xy, abs(e0.z))) / e0.w); }
  let chest = smoothstep(0.12, 0.19, r.x) * (1.0 - smoothstep(0.27, 0.31, r.x)) * smoothstep(0.17, 0.22, r.y) * (1.0 - smoothstep(0.30, 0.35, r.y)) * smoothstep(-0.2, 0.45, Nr.x - 0.3 * Nr.y + 0.15);
  return vec2f(muz, S.y * chest);
}
// Soft clumps of powder worked in among the hairs, with feathered edges and no single bright grains.
fn cfCake(r: vec3f, Nr: vec3f, fl: f32, rnd: f32) -> vec2f {
  let S = cfP(19);
  if (S.x <= 0.0 || r.x < 0.12) { return vec2f(0.0); }
  let z2 = cfCakeZone(r, Nr); let z = max(z2.x, z2.y);
  if (z <= 0.0) { return vec2f(0.0); }
  let face = smoothstep(0.26, 0.32, r.x);
  let q = r * mix(vec3f(55.0, 45.0, 55.0), vec3f(70.0, 95.0, 95.0), face) / max(cfP(21).w, 0.3);
  let n = 0.55 * ${o.fn}(q + vec3f(34.0)) + 0.3 * ${o.fn}(q * 2.1 + 9.0) + 0.15 * ${o.fn}(q * 4.3 + 17.0);
  let amt = z * S.x * (0.85 + 0.15 * fl);
  let th = 0.70 - 0.3 * min(amt, 1.4);
  let c = smoothstep(th - 0.04, th + 0.2, n + 0.14 * (rnd - 0.5)) * saturate(amt * 1.8);
  return vec2f(c * S.w, z);
}
fn cfFrost(r: vec3f, load: f32, rnd: f32, Nr: vec3f) -> f32 {
  let fl = saturate(load * cfP(15).y);
  var f = 0.0;
  if (fl > 0.01) {
    let n = 0.4 * ${o.fn}(r * 120.0) + 0.35 * ${o.fn}(r * 260.0 + 7.0) + 0.25 * ${o.fn}(r * 520.0 + 3.0);
    let v = 0.6 * n + 0.4 * rnd;
    let thr = 0.77 - 0.38 * fl;
    f = 0.85 * smoothstep(thr, thr + 0.14, v) * (0.7 + 0.3 * fl) * mix(1.0, cfP(18).z, cfFaceK(r));
  }
  let ck = cfCake(r, Nr, fl, rnd);
  if (ck.y > 0.0) {
    cfF.w = ck.x;
    f *= mix(1.0, cfP(20).z, saturate(ck.y * 2.0));
  }
  return f;
}
fn cfSnowSet(r: vec3f) {
  let k = cfOn(); let S = cfP(15);
  if (cfF.z > 0.5) { cfF.x = 1.0; cfF.y = S.z; return; }
  cfF.x = select(1.0, mix(1.0, S.w * cfEyeClear(r), cfFaceK(r) * k), S.w < 1.0);
  cfF.y = mix(1.0, cfP(16).w, k);
}

fn cfPre(d: vec3f, a: vec3f) -> vec3f { ${o.dbg ? 'cfS = cfL(d) / max(cfL(d + a), 1e-5);' : ''} return mix(d * mix(1.0, cfC.x, 1.0 - gSnow), cfSd.rgb, cfSd.w); }
fn cfCap(l: f32, c: f32) -> f32 { let x = max(l - c, 0.0); return min(l, c) + x / (1.0 + 1.5 * x / c); }

fn cfPost(c: vec3f) -> vec3f {
  if (gCoat <= 0.0) { return c; }
  var cs = c * cfF.y;
  if (cfF.w > 0.0) {
    // soft snow stays a little under full white and keeps some of the fur's modelling
    let ls = max(cfL(cs), 1e-5); let top = cfP(0).w * 2.8;
    let md = mix(1.0, clamp(cfL(mix(cfA.rgb, cfB.rgb, cfT)), 0.6, 1.2), 0.7 * cfA.w);
    cs *= mix(1.0, cfP(19).z * md * cfCap(ls, top) / ls, saturate(cfF.w * 4.0));
  }
  if (cfK <= 0.0) { return mix(c, cs, gSnow); }
  let X11 = cfP(11); let X13 = cfP(13);
  var o = max(c, vec3f(0.0));
  let l = max(cfL(o), 1e-5);
  var g = mix(cfA.rgb, cfB.rgb, cfT);
  let piv = cfP(0).w * cfP(1).x * exp2(cfP(17).x);
  let knee = cfP(16).z;
  if (cfA.w > 0.0) {
    // white fur above the pivot is drawn down into a narrower range; its modelling and texture go on after
    let x = clamp(l / piv, 0.05, 12.0);
    let l2 = piv * pow(x, select(cfP(14).w, cfP(1).y, x > 1.0));
    o = mix(o, vec3f(l), cfA.w * X13.w) * mix(1.0, l2 / l, cfA.w);
  }
  var sat = cfE.y;
  if (cfE.x > 0.0) {
    // fur that is already bright takes less of any lift
    let gl = max(cfL(g), 1e-4);
    let up = max(gl - 1.0, 0.0);
    let keep = mix(1.0, X13.x, smoothstep(0.6, 1.3, l / knee) * cfE.x);
    g *= (gl - up * (1.0 - keep)) / gl;
    sat += X13.y * up * keep * cfE.x;
  }
  o *= g;
  let lo = max(cfL(o), 1e-5);
  o = max(mix(vec3f(lo), o, sat), vec3f(0.0));
  let cap = mix(mix(lo, cfCap(lo, knee * X11.y), cfE.x), cfCap(lo, piv * X11.x), cfA.w);
  o *= cap / lo;
  ${o.dbg}
  return mix(o, cs, gSnow);
}
`;

export const cfLog = { hit: [], miss: [], skip: [] };

function braces(code, i) {
  const a = code.indexOf('{', i);
  if (a < 0) return null;
  let d = 1,
    j = a + 1;
  while (j < code.length && d) {
    const c = code[j++];
    if (c === '{') d++;
    else if (c === '}') d--;
  }
  return d ? null : [a, j];
}

export function cfCode(code, label, opt = {}) {
  if ((label !== 'heroStrand' && label !== 'heroBody') || code.includes('fn cfP(')) return code;
  const data = opt.data || 'ex_coatfin_data';
  if (!opt.data && !code.includes('fn ex_coatfin_data(')) return code;
  const strand = label === 'heroStrand';
  const src = code;
  let ok = true;
  const note = (L, t) => {
    if (t && !L.includes(t)) L.push(t);
  };
  const has = (a) => (typeof a === 'string' ? code.includes(a) : a.test(code));
  const need = (a, b, tag) => {
    if (has(a)) {
      code = code.replace(a, typeof b === 'string' ? () => b : b);
      return true;
    }
    note(cfLog.miss, tag);
    ok = false;
    return false;
  };
  const may = (a, b, tag) => {
    if (has(a)) {
      code = code.replace(a, typeof b === 'string' ? () => b : b);
      return true;
    }
    note(cfLog.skip, tag);
    return false;
  };
  const names = [
    'fn shadeFur(',
    'fn hflat(',
    'fn vnoise3(',
    'var<private> gTail',
    'var<private> gSnow',
    'var<private> gCoat',
    'var<private> gForm',
    'eyes: array<Eye, 2>',
    'nose: vec4f',
    'm8: vec4f',
    'struct Lit',
  ];
  if (strand)
    names.push(
      'fn hashUf(',
      'fn rpt(',
      'let anr ',
      'let Nr ',
      'let V ',
      'let wl ',
      'let kind ',
      'let bone ',
      'let Rt ',
      'let mid ',
      'var qc',
    );
  else names.push('let Nr ', 'let V ', 'let ao ', 'let R = mat3x3f');
  for (const n of names)
    if (!code.includes(n)) {
      note(cfLog.miss, label + ':' + n);
      return src;
    }
  const lit = /fn lit\((\w+): vec3f, (\w+): vec3f\) -> Lit \{/.exec(code);
  if (!lit || !/struct Lit \{ c: vec3f/.test(code)) {
    note(cfLog.miss, label + ':lit');
    return src;
  }
  const dbg = opt.dbg
    ? 'if (cfP(0).z > 0.5) { let m = cfP(0).z; if (m < 1.5) { return cfD; } if (m < 2.5) { return vec3f(cfA.w, cfL(c), cfS); } if (m < 3.5) { return mix(cfA.rgb, cfB.rgb, cfT) * 0.5; } if (m < 4.5) { return vec3f(cfD2.xy, cfC.w); } return vec3f(cfD2.z, cfA.w, cfE.x); }'
    : '';
  code = code.replace(
    lit[0],
    () =>
      `fn lit(d: vec3f, a: vec3f) -> Lit { var o = cfLit0(cfPre(d, a), mix(a, cfSa, cfSd.w)); o.c = cfPost(o.c); return o; }\nfn cfLit0(${lit[1]}: vec3f, ${lit[2]}: vec3f) -> Lit {`,
  );
  if (code.includes('fn flcPost(')) {
    may(
      'let red = smoothstep(0.12, 0.4, ch) * smoothstep(0.0, 0.15, (c.r - c.b) / max(mx, 1e-5));',
      'let red = mix(smoothstep(0.12, 0.4, ch) * smoothstep(0.0, 0.15, (c.r - c.b) / max(mx, 1e-5)), 1.0 - cfC.y, cfB.w * cfP(9).z);',
      'red',
    );
    may(
      'let pale = max(flcPale, 1.0 - red);',
      'let pale = mix(max(flcPale, 1.0 - red), cfC.y, cfB.w * cfP(9).z);',
      'pale',
    );
    may('pow(max(x, 1.0), 1.0 - H.z)', 'pow(max(x, 1.0), 1.0 - H.z * cfC.z)', 'hold');
    may(
      'let tip = flcZ.z * band * min(g, 1.5);',
      'let tip = flcZ.z * band * min(g, 1.5) * mix(1.0, cfP(7).w, cfK);',
      'speck',
    );
  }
  if (
    !may(
      'let wh = mix(fc.y, fuS.x, fuS.y); let sharp = mix(smoothstep(0.3, 0.7, wh), wh, saturate(fuS.y * 1.5));',
      'let wh = mix(mix(fc.y, fuS.x, fuS.y), cfC.y, cfB.w); let sharp = mix(smoothstep(0.3, 0.7, wh), wh, saturate(max(fuS.y, cfB.w) * 1.5));',
      null,
    )
  )
    may(
      'let wh = fc.y; let sharp = smoothstep(0.3, 0.7, wh);',
      'let wh = mix(fc.y, cfC.y, cfB.w); let sharp = mix(smoothstep(0.3, 0.7, wh), wh, saturate(cfB.w * 1.5));',
      'sharp',
    );
  const i = code.indexOf('fn shadeFur(');
  code = code.slice(0, i) + HEAD({ data, dbg, fn: code.includes('fn fxn(') ? 'fxn' : 'vnoise3' }) + code.slice(i);
  if (strand) {
    const fu = code.includes('var<private> fuB') && code.includes('var<private> fuOn');
    const lk = code.includes('var<private> lkR') && code.includes('var<private> lkC');
    if (fu) {
      may('let calm = saturate(f0.y * k)', 'let calm = (1.0 - cfP(7).z * cfOn()) * saturate(f0.y * k)', 'calm');
      may(
        'ag = pow(clamp(b / a, 0.4, 2.5), f4.w *',
        'ag = pow(clamp(b / a, 0.4, 2.5), (1.0 - cfP(7).z * cfOn()) * f4.w *',
        'even',
      );
      may(
        'if (Mm >= 4u && lod > 0.0 && hr.w < dens * gd) {',
        'if (Mm >= 4u && lod > 0.0 && hr.w < dens * gd * mix(1.0, cfP(7).w, cfOn())) {',
        'tips',
      );
      may(
        'gain /= 1.0 + 0.3 * dens * tg * lod',
        'gain /= 1.0 + 0.3 * dens * tg * lod * mix(1.0, cfP(7).w, cfOn())',
        'tipc',
      );
    }
    const host = 'let fxB = arrayLength(&inert) - 1025u;';
    const hi = code.indexOf(host);
    const gate = hi < 0 ? null : /if \(inert\[fxB\]\.x > 0\.5[^)]*\) \{/.exec(code.slice(hi, hi + 600));
    const span = gate && braces(code, hi + gate.index);
    const frost = `snowK = 0.0;
    if (!whisk && K >= 5u) {
      let cfJ = u32(unpack2x16float(pts[h1.w + 3u].y).y) + 1024u * u32(unpack2x16float(pts[h1.w + 4u].y).y);
      snowK = cfFrost(anr, inert[fxB + 1u + min(cfJ, 4095u) / 4u][cfJ & 3u], sd2, Nr); if (((h2.w >> 8u) & 255u) != 0u) { cfF.w = 0.0; }
    }`;
    let late = '';
    if (hi >= 0 && code.includes('var<private> ctOn')) {
      const head = gate ? code.slice(hi, hi + gate.index) : '';
      const own = /let ctOwn = ([^;]*);/.exec(head),
        use = /let ctUse = ([^;]*);/.exec(head);
      const usesElse = (code.match(/\bctUse\b/g) || []).length > 3;
      const can =
        code.includes('var snowK') &&
        code.includes('let sd2 ') &&
        code.includes('let whisk ') &&
        code.includes('let K ');
      const pick = 'cfF.z = select(0.0, 1.0, inert[fxB].x > 0.5 && cfFrostOn(anr, hashUf(s * 61u + 3u)));';
      if (can && span && (own || (use && !usesElse))) {
        let pre = head;
        if (own) pre = pre.replace(own[0], () => `let ctOwn = (${own[1]}) && cfF.z < 0.5;`);
        else pre = pre.replace(use[0], () => `let ctUse = (${use[1]}) && cfF.z < 0.5;`);
        pre = pre.replace(host, () => `${host} ${pick}`);
        code =
          code.slice(0, hi) +
          pre +
          code.slice(hi + gate.index, span[1]) +
          `\n  if (cfF.z > 0.5) { ${frost} }` +
          code.slice(span[1]);
      } else if (can) late = `${pick} if (cfF.z > 0.5) { ctOn = false; ${frost} }`;
      else note(cfLog.skip, 'frost');
    }
    let rel = '0.0';
    if (code.includes('var fgRel = vec3f(0.0);') && code.includes('let rl = e2.y * 1.5;')) {
      may('var fgRel = vec3f(0.0);', 'var fgRel = vec3f(0.0); var cfRel = 0.0;');
      may('let rl = e2.y * 1.5;', 'let rl = e2.y * 1.5; cfRel = clamp(rl, -1.5, 1.5) * 0.6;');
      rel = 'cfRel';
    }
    const tx = lk
      ? 'select(0.0, lkC.x, lkR == 1u || lkR == 2u || lkR == 4u)'
      : 'clamp((vnoise3(anr * vec3f(60.0, 110.0, 110.0)) - 0.5) * 3.0, -1.0, 1.0)';
    const setup = `
  ${late}
  cfSnowSet(anr);
  cfK = select(0.0, cfOn(), kind == 0u);
  if (cfF.w > 0.0) {
    cfF.w *= mix(1.0, cfP(21).x, cfWhite(mid.c.rgb));
    cfW = 1.0 + cfP(21).y * cfF.w * (1.0 - smoothstep(0.008, 0.02, wl.y));
  }
  if (cfK > 0.0) {
    let cfQ = rpt(h1.w + min(3u, K - 1u));
    let cfR = anr + cfQ.o;
    let cfH = hashUf(s * 53u + 7u);
    var cfCol = cfQ.c.rgb; ${fu ? 'if (fuOn) { cfCol = mix(cfCol, fuB.rgb, fuB.w); }' : ''}
    var cfEd = vec2f(cfWhite(cfCol), 0.0);
    if (K >= 5u && bone < 26u && !(bone >= 10u && bone < 16u)) {
      let e = cfEdge(cfR, cfQ.c.rgb, hashUf(s * 41u + 9u), 1.0);
      if (e.y > 0.0) { cfEd = vec2f(mix(cfEd.x, e.x, saturate(e.y * 4.0)), e.y); cfCol = mix(cfCol, cfM.rgb, cfM.w); }
    }
    let cfRl = ${rel} + (2.0 * cfQ.d.w - 1.0) * 0.5 + clamp((cfQ.d.x - 0.75) * 2.0, -0.8, 0.5) * 0.5;
    cfSetup(cfR, ${code.includes('fn fgFill(') ? 'fgFill(N)' : 'N'}, Nr, V, R, cfCol, cfEd.x, cfEd.y, ${tx}, cfRl, cfQ.c.a, wl.y, cfH, 1.0);
  }
  `;
    const qi = code.indexOf('var qc'),
      li = code.lastIndexOf('for (var i = 0u; i < Mm; i++)', qi);
    if (li < 0 || qi < 0) {
      note(cfLog.miss, 'loop');
      return src;
    }
    code = code.slice(0, li) + setup + code.slice(li);
    need('setZoneC(qc);', 'qc = mix(qc, cfM.rgb, cfM.w * (0.8 + 0.2 * t)); setZoneC(qc);', 'alb');
    const call = /let l = shadeFur\(/.exec(code);
    if (!call) {
      note(cfLog.miss, 'call');
      return src;
    }
    let at = call.index;
    const dc = code.lastIndexOf('var dcVs = vs[i];', at);
    if (dc > 0 && at - dc < 400) at = dc;
    code =
      code.slice(0, at) +
      'cfT = saturate((t - 0.2) * 1.4); gSnow = max(gSnow * cfF.x, cfF.w * (0.7 + 0.3 * smoothstep(0.0, 0.6, t))); ' +
      code.slice(at);
    may(/let wpx = ([^;]*);/, (m, a) => `let wpx = (${a}) * (1.0 - cfC.w) * cfW;`, 'cov');
  } else {
    const skin = [
      'fC: vec4f',
      'fn ambAt(',
      'fn knee(',
      'let tau = coatTau',
      'let vis = ',
      'let E = u.lightCol.rgb',
      'let nl = dot(N, L)',
      'var<private> openSun',
      'var<private> earMode',
    ].every((s) => code.includes(s))
      ? `
    if (id == 0u && earMode == 0u && i.r.x > 0.27 && cfP(19).x > 0.0 && cfFrostOn(i.r, 0.0)) {
      let ck = cfCake(i.r, Nr, 0.5, 0.5).x * cfP(21).z * smoothstep(0.28, 0.34, i.r.x) * mix(1.0, cfP(21).x, cfWhite(i.c.rgb));
      if (ck > 0.0) {
        let S = vec3f(0.82, 0.84, 0.88); let amb = ambAt(N); let ambS = mix(amb, vec3f(dot(amb, LW)) * vec3f(1.03, 1.0, 0.97), 0.6);
        cfF.w = ck; gSnow = ck;
        cfSa = S * ambS * (1.35 * u.fC.z * (0.6 + 0.4 * saturate(ao + 0.3)));
        cfSd = vec4f(knee(S * E / PI * (0.6 * saturate((nl + 0.4) / 1.4) * exp(-0.4 * tau) * max(vis.y, 0.15 * openSun)), 1.0), ck);
      }
    }`
      : '';
    need(
      /(setZone\(i\.r, [^;]*; gCoat = 1\.0;)/,
      (m) =>
        m +
        skin +
        ` cfK = select(cfOn(), 0.0, id != 0u); if (cfK > 0.0) { let cfEd = cfEdge(i.r, i.c.rgb, 0.5, 0.0); C = mix(C, cfM.rgb, cfM.w); cfSetup(i.r, N, Nr, V, R, mix(i.c.rgb, cfM.rgb, cfM.w), cfEd.x, cfEd.y, 0.0, 0.0, ao, 0.02, 0.5, 0.0); cfT = 0.6; }`,
      'body',
    );
    may(
      /(let l = lit\()lc \* \(1\.0 - F\) \+ E \* \(min\(ggx1\(N, V, u\.light\.xyz, ro, 0\.025\), 14\.0\)/,
      (m, a) =>
        `${a}lc * (1.0 - F) * mix(1.0, cfP(5).y, cfOn()) + E * (min(ggx1(N, V, u.light.xyz, ro, 0.025), 14.0 * mix(1.0, 0.4, cfOn()))`,
      'eye',
    );
    may(
      'let l = lit(o * sqrt(u.n1.z), a * u.n1.z);',
      'let cfN = mix(1.0, cfP(5).x, cfOn()); let l = lit(o * sqrt(u.n1.z) * cfN * cfN, a * u.n1.z * cfN);',
      'nose',
    );
  }
  if (!ok) return src;
  cfLog.hit.push(label);
  return code;
}
