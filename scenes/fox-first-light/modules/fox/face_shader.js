import { buildSkeleton } from './skeleton.js';
import { EYE, toModelDir } from './head_geom.js';

const f = (x) => (Number.isInteger(x) ? x.toFixed(1) : x.toFixed(6));
const v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
const eyeC = buildSkeleton().marks.eye.R;

const K = {
  hfC: v3(eyeC),
  hfA: v3(toModelDir(EYE.A)),
  hfX: v3(toModelDir(EYE.X)),
  hfY: v3(toModelDir(EYE.Y)),
  hfG: v3(toModelDir(EYE.G)),
  hfGX: v3(toModelDir(EYE.GX)),
  hfGY: v3(toModelDir(EYE.GY)),
  hfFwd: v3(toModelDir([1, 0, 0])),
  hfUp: v3(toModelDir([0, 1, 0])),
};

const OAPEX = 1.055,
  ORC = (EYE.lr ** 2 + (OAPEX - EYE.lz) ** 2) / (2 * (OAPEX - EYE.lz)),
  OCZ = OAPEX - ORC;

export const FACE_WGSL = /* wgsl */ `
${Object.entries(K)
  .map(([k, v]) => `const ${k} = ${v};`)
  .join('\n')}
const hfR = ${f(EYE.R)};
const hfHalf = ${f(EYE.half)};
const hfTop = ${f(EYE.up)};
const hfBot = ${f(EYE.down)};
const hfShut = ${f(EYE.close)};
const hfRS = ${f(EYE.rs)};
const hfRC = ${f(ORC)};
const hfCZ = ${f(OCZ)};
const hfLZ = ${f(EYE.lz)};
const hfLR = ${f(EYE.lr)};
const hfIR = 0.66;   // drawn iris radius

fn hfRot(M: mat4x4f, d: vec3f) -> vec3f { return normalize((M * vec4f(d, 0.0)).xyz); }
fn hfLum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn hfFall(a: f32, b: f32, x: f32) -> f32 { return 1.0 - smoothstep(a, b, x); }
// meters covered by one pixel at this point
fn hfPixel(wp: vec3f) -> f32 { return 2.0 * viewDepth(wp) / (frame.proj[1][1] * frame.resolution.y); }

fn hfLidTop(x: f32) -> f32 { let t = clamp(x / hfHalf, -1.0, 1.0); let k = t + 0.18 * (1.0 - t * t); return hfTop * pow(max(0.0, 1.0 - k * k), ${f(EYE.topK)}); }
fn hfLidBot(x: f32) -> f32 { let t = clamp(x / hfHalf, -1.0, 1.0); let k = t - 0.15 * (1.0 - t * t); return -hfBot * pow(max(0.0, 1.0 - k * k), ${f(EYE.botK)}); }

// What a wet surface on the fox reflects: snow below, a dark band of forest with pale birch stems, open sky above.
fn hfEnv(R: vec3f, lod: f32) -> vec3f {
  let sky = skyRadianceLod(normalize(vec3f(R.x, max(R.y, 0.05), R.z) + vec3f(1e-4, 0.0, 0.0)), lod);
  let az = atan2(R.z, R.x + 1e-6);
  let blur = 0.03 + lod * 0.035;
  let line = 0.16 + 0.12 * vnoise(vec2f(az * 4.0, 1.7)) + 0.08 * vnoise(vec2f(az * 15.0, 4.1));
  let skyU = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  let ground = skyU * 0.62 + frame.sunColor.rgb * max(frame.sunDir.y, 0.0) * 0.10;
  let near = hfFall(1.0, 3.0, lod);
  let stems = smoothstep(0.55, 0.8, vnoise(vec2f(az * 22.0, 0.3))) * near;
  let side = skyIrradiance(vec3f(R.x, 0.0, R.z));
  let trees = side * mix(vec3f(0.16, 0.15, 0.14), vec3f(0.9, 0.88, 0.85), stems * 0.7);
  // thin twigs above the band thin the sky a little
  let twig = mix(1.0, 0.75 + 0.25 * vnoise(vec2f(az * 30.0, R.y * 9.0)), near * hfFall(line, line + 0.35, R.y));
  let c = mix(ground, trees, smoothstep(-0.10 - blur, 0.02 + blur, R.y));
  return mix(c, sky * twig, smoothstep(line - blur, line + blur, R.y));
}

// Clearance in meters inside the lid opening (negative outside) at lid coordinates q.
fn hfGap(q: vec2f, blink: f32) -> f32 {
  let x = clamp(q.x, -hfHalf, hfHalf);
  let t = x / hfHalf;
  let shut = hfShut * (1.0 - t * t);
  let top = mix(hfLidTop(x), shut, blink); let bot = mix(hfLidBot(x), shut, blink);
  let over = max(abs(q.x) - hfHalf, 0.0);
  return min(top - q.y, q.y - bot) - over;
}
// Share of light arriving along d (in lid space) at the point p (lid space) that passes the lids.
// The lids form a shell standing 'lift' meters off the globe; the ray is tested where it crosses that shell.
fn hfPass(p: vec3f, d: vec3f, lift: f32, soft: f32, blink: f32) -> f32 {
  let rc = hfR + lift;
  let b = dot(p, d);
  let c = dot(p, p) - rc * rc;
  let t = max(-b + sqrt(max(b * b - c, 0.0)), 0.0);
  let e = p + d * min(t, 0.03);
  return smoothstep(-soft, soft, hfGap(e.xy, blink)) * smoothstep(-0.2, 0.1, e.z / rc);
}

// Intersection of a refracted ray with the concave iris bowl.
fn hfIrisZ(r2: f32) -> f32 { return hfLZ - 0.10 + 0.09 * min(r2 / (hfLR * hfLR), 1.2); }

fn hfEye(s: Surf) -> Lit {
  var o: Lit; o.cls = 0.0; o.rough = 0.05;
  let right = s.rp.z > 0.0;
  let mir = vec3f(1.0, 1.0, select(-1.0, 1.0, right));
  let blink = select(D.ch.z, D.ch.y, right);
  var E = D.eyeL; if (right) { E = D.eyeR; }
  let A = hfRot(D.head, hfA * mir); let X = hfRot(D.head, hfX * mir); let Y = hfRot(D.head, hfY * mir);
  let G = hfRot(E, hfG * mir); let GX = hfRot(E, hfGX * mir); let GY = hfRot(E, hfGY * mir);
  let ctr = (D.head * vec4f(hfC * mir, 1.0)).xyz;
  let px = hfPixel(s.wp);
  let far = smoothstep(0.0003, 0.0016, px);       // 1 when the eye spans about 12 px
  let fine = hfFall(0.0001, 0.00035, px);

  // position in the lid opening
  let d = s.wp - ctr;
  let lp = vec3f(dot(d, X), dot(d, Y), dot(d, A));
  let q = lp.xy;
  let tt = clamp(q.x / hfHalf, -1.0, 1.0);
  let shut = hfShut * (1.0 - tt * tt);
  let top = mix(hfLidTop(q.x), shut, blink); let bot = mix(hfLidBot(q.x), shut, blink);
  let hgt = clamp((q.y - bot) / max(top - bot, 1e-4), 0.0, 1.0);

  // ---- analytic two-sphere surface in gaze space ----
  let D0 = normalize(s.loc);
  let b0 = hfCZ * D0.z;
  let tc = b0 + sqrt(max(hfRC * hfRC - hfCZ * hfCZ + b0 * b0, 0.0));
  let P = D0 * max(tc, hfRS);
  let onC = smoothstep(-0.03, 0.06, tc - hfRS);
  let Nc = normalize(mix(D0, normalize(P - vec3f(0.0, 0.0, hfCZ)), onC));
  let V = vec3f(dot(s.v, GX), dot(s.v, GY), dot(s.v, G));
  let Nr = normalize(Nc + V * max(0.05 - dot(Nc, V), 0.0));

  // ---- refraction onto the recessed bowl ----
  let T = refract(-V, Nr, 1.0 / 1.376);
  let tz = min(T.z, -0.2);
  var hit = P + T * max((hfIrisZ(0.1) - P.z) / tz, 0.0);
  for (var i = 0; i < 2; i++) { hit = P + T * max((hfIrisZ(dot(hit.xy, hit.xy)) - P.z) / tz, 0.0); }
  let ip = hit.xy / hfIR;
  let r = length(ip);
  let aa = clamp(px / (hfR * hfIR), 0.01, 0.45);
  let seed = select(3.7, 0.0, right);

  // elliptical vertical pupil, partly open at dawn; widened at distance so it stays readable
  let dil = clamp(D.ch.x, 0.0, 1.0);
  let pw = max(mix(0.10, 0.25, dil), min(aa * 0.6, 0.16 + 0.12 * far));
  let ph = mix(0.62, 0.70, dil);
  let pr = vec2f(ip.x / pw, ip.y / ph);
  let pe = length(pr);
  // approximate signed distance to the ellipse, filtered over one pixel
  let grad = max(length(vec2f(pr.x / pw, pr.y / ph)) / max(pe, 1e-3), 1.0 / ph);
  let pd = (pe - 1.0) / grad;
  let fw = aa * 0.6 + 0.015;
  let pupil = hfFall(-fw, fw, pd) * mix(1.0, 0.8, far);

  // fibers stretched between the pupil margin and the limbus, seamless around the circle
  let dn = ip / max(r, 1e-4);
  let rp = 1.0 / max(length(vec2f(dn.x / pw, dn.y / ph)), 1e-3);
  let u = clamp((r - rp) / max(1.0 - rp, 0.1), 0.0, 1.0);
  let wob = vnoise(dn * 3.0 + vec2f(u * 2.0 + seed, 1.0)) - 0.5;
  let f1 = 0.6 * vnoise(dn * 11.0 + vec2f(u * 0.9 + wob + seed, wob * 0.5)) + 0.4 * vnoise(dn * 19.0 + vec2f(u * 1.5 + wob * 1.5, seed + 5.0));
  var f2 = 0.5; var crypt = 0.0;
  if (fine > 0.01) {
    f2 = mix(0.5, vnoise(dn * 26.0 + vec2f(u * 4.0 + wob * 4.0, seed)), fine);
    crypt = smoothstep(0.62, 0.8, vnoise(dn * 7.0 + vec2f(u * 5.0 + 9.0, seed))) * smoothstep(0.25, 0.4, u) * hfFall(0.6, 0.8, u) * fine;
  }
  let fib = mix(0.6 * f1 + 0.4 * f2, 0.5, far);
  let collar = u - 0.38 - 0.12 * wob;
  // amber-hazel: warm amber around the pupil, a softer brown toward the rim
  var iris = mix(vec3f(0.34, 0.165, 0.050), vec3f(0.39, 0.200, 0.064), smoothstep(-0.12, 0.08, collar));
  iris = mix(iris, vec3f(0.27, 0.140, 0.052), smoothstep(0.4, 1.0, u));
  iris *= 0.75 + 0.5 * smoothstep(0.3, 0.7, fib);
  iris += vec3f(0.03, 0.02, 0.010) * hfFall(0.0, 0.06, abs(collar)) * (1.0 - far);
  iris *= 1.0 - 0.3 * crypt;
  iris *= mix(0.85, 1.0, smoothstep(0.0, 0.06 + aa * 0.3, pd));                // pupillary ruff
  let limb = smoothstep(mix(0.80, 0.9, far), mix(1.04, 1.3, far) + aa * 0.3, r);
  iris = mix(iris, vec3f(0.060, 0.036, 0.022), limb * 0.9);
  iris = mix(iris, vec3f(0.35, 0.180, 0.056) * mix(1.0, 0.45, smoothstep(0.85, 1.3, r)), far * 0.7);
  var alb = mix(iris, vec3f(0.003, 0.003, 0.004), pupil);
  // pigmented sclera; a trace of the third eyelid at the inner corner
  var scl = mix(vec3f(0.065, 0.040, 0.025), vec3f(0.090, 0.055, 0.036), smoothstep(1.0, 1.3, r));
  scl = mix(scl, vec3f(0.06, 0.03, 0.022), hfFall(-0.95, -0.7, tt));
  alb = mix(alb, scl, smoothstep(0.95, 1.08 + aa * 0.8, r) * (1.0 - 0.8 * far));

  // ---- light reaching the iris through the lid opening ----
  let hitW = (GX * hit.x + GY * hit.y + G * hit.z) * hfR;
  let inW = mix(hitW, d, smoothstep(0.85, 1.1, r));
  let hp = vec3f(dot(inW, X), dot(inW, Y), dot(inW, A) - 0.0015);
  let skyL = normalize(A + vec3f(0.0, 0.9, 0.0));
  let skyVis = hfPass(hp, vec3f(dot(skyL, X), dot(skyL, Y), dot(skyL, A)), 0.0030, 0.0035, blink);
  let edgeOcc = smoothstep(-0.0002, 0.0016, min(top - q.y, (q.y - bot) * 1.6));
  let lidShade = mix(1.0, mix(0.35, 0.5, far), smoothstep(0.4, 1.0, hgt));
  let occ = lidShade * mix(0.8, 1.0, skyVis) * mix(0.5, 1.0, edgeOcc) * mix(1.0, mix(0.65, 0.8, far), smoothstep(0.6, 1.0, abs(tt)));

  let ambRaw = skyIrradiance(A) + 0.1 * skyIrradiance(vec3f(0.0, 1.0, 0.0));
  let amb = mix(vec3f(hfLum(ambRaw)), ambRaw, 0.7);
  // the cornea gathers overhead light into a crescent on the lower iris
  let iup = vec2f(GX.y, GY.y) + vec2f(0.0, 0.2);
  let down = -dot(ip, normalize(iup));
  let cresc = smoothstep(-0.1, 0.7, down) * smoothstep(0.15, 0.55, r) * hfFall(0.7, 1.0, r);
  let skyCaus = 0.75 + 0.35 * smoothstep(-0.7, 0.8, down) + 0.5 * cresc;
  var cA = alb * amb * occ * skyCaus * mix(1.5, 1.85, far);

  // sun: focused onto the side of the bowl opposite the light
  let L = vec3f(dot(s.l, GX), dot(s.l, GY), dot(s.l, G));
  let lxy = L.xy / max(length(L.xy), 1e-3);
  let bowlN = normalize(vec3f(-ip * 0.6, 1.0));
  let dif = max(dot(bowlN, normalize(vec3f(L.xy, max(L.z, 0.3)))), 0.0);
  let caus = smoothstep(0.0, 0.8, dot(ip, -lxy)) * smoothstep(0.2, 0.6, r) * hfFall(0.75, 1.0, r) * clamp(length(L.xy) * 1.5, 0.0, 1.0);
  let sunVis = hfPass(hp, vec3f(dot(s.l, X), dot(s.l, Y), dot(s.l, A)), 0.0025, 0.0015, blink) * smoothstep(-0.1, 0.4, dot(A, s.l));
  var cD = alb / PI * s.sun * (0.45 + 0.55 * sunVis) * smoothstep(-0.1, 0.5, dot(A, s.l)) * (0.65 * dif + 0.8 * caus) * hfFall(0.7, 1.1, hgt) * occ * mix(0.40, 0.55, far);

  // ---- wet cornea ----
  var n = normalize(GX * Nc.x + GY * Nc.y + G * Nc.z);
  let men = hfFall(0.0, 0.0007 + px * 0.5, q.y - bot) * (1.0 - 0.7 * far);
  n = normalize(mix(n, normalize(n + Y * 0.9), men * 0.8));       // meniscus turns upward
  o.n = n;
  let nv = clamp(dot(n, s.v), 0.0, 1.0);
  let F = min(F_Schlick1(0.032, nv), 0.28);
  let R = reflect(-s.v, n);
  let rl = vec3f(dot(R, X), dot(R, Y), dot(R, A));
  // the upper lid and brow overhang; the lower lid barely does
  let rVis = hfPass(lp, rl, 0.003 + 0.004 * max(rl.y, 0.0), 0.003, blink);
  let reflOcc = mix(0.25, 1.0, rVis) * mix(1.0, 0.45, smoothstep(0.6, 1.0, hgt)) * mix(0.4, 1.0, edgeOcc);
  cA *= 1.0 - F;
  cA += hfEnv(R, 0.8 + 2.5 * far) * F * reflOcc * mix(0.6, 1.1, onC);
  let skyUp = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  cA += skyUp * 0.06 * men * hfFall(0.6, 0.95, abs(tt));

  // ---- one catchlight ----
  // The reflection of bright sky above the viewer on the dome, held inside the opening and at least a pixel wide.
  let gL = normalize(vec3f(0.0, 1.0, 0.0) + s.v * 0.6 + vec3f(s.l.x, 0.0, s.l.z) * 0.35);
  let H = normalize(s.v + gL);
  let dome = G * (hfCZ * hfR);
  var g = vec2f(dot(dome, X), dot(dome, Y)) + vec2f(dot(H, X), dot(H, Y)) * (hfRC * hfR);
  g.x = clamp(g.x * 0.4 - 0.0026, -0.0036, -0.0022);
  g.y = mix(clamp(g.y, 0.0003, 0.0014), 0.0004, far);
  g.y = mix(g.y, shut, blink);
  let gz = sqrt(max(hfR * hfR - dot(g, g), 0.0));
  let gc = ctr + X * g.x + Y * g.y + A * gz;
  var off = s.wp - gc; off -= s.v * dot(off, s.v);
  let rad = clamp(px * 0.8, 0.0006, 0.0015);
  let upv = normalize(vec3f(0.0, 1.0, 0.0) - s.v * s.v.y + vec3f(1e-4, 0.0, 0.0));
  let gy = dot(off, upv); let gx = length(off - upv * gy);
  let gd = length(vec2f(gx / mix(1.3, 1.0, far), gy / mix(0.8, 1.0, far))) / rad;
  let glint = hfFall(0.45, 1.15, gd) * hfFall(0.3, 0.7, blink) * smoothstep(0.0, 0.2, dot(A, s.v));
  let gcol = min(mix(vec3f(hfLum(skyUp)), skyUp, 0.4) * 2.6 + s.sun * 0.03, vec3f(hfLum(skyUp) * 3.0));
  cD += gcol * glint;

  o.amb = cA; o.dir = cD;
  return o;
}

fn hfNostril(p: vec2f) -> f32 {
  let ax = abs(p.x);
  let hole = length(vec2f((ax - 0.40) / 0.19, (p.y + 0.04 - 0.25 * (ax - 0.40)) / 0.23)) - 1.0;
  let t = clamp((ax - 0.45) / 0.6, 0.0, 1.0);
  let sy = -0.02 - 0.34 * t * t - 0.04 * t;
  let slit = abs(p.y - sy) / mix(0.14, 0.08, t) - 1.0 + max(0.45 - ax, 0.0) * 10.0;
  return min(hole, slit);
}

fn hfNose(s: Surf) -> Lit {
  var o: Lit; o.cls = 0.0;
  let px = hfPixel(s.wp);
  let far = smoothstep(0.0002, 0.0012, px);
  let front = smoothstep(0.0, 0.6, s.loc.z);
  let nd = hfNostril(s.loc.xy);
  let hole = hfFall(-0.4, 0.45 + far * 0.6, nd) * front;

  // cobblestone leather on a projection around the nose, skipped once cells are sub-pixel
  let det = hfFall(0.0002, 0.0006, px);
  var n = s.n; var groove = 0.0;
  if (det > 0.01) {
    let cp = vec2f(atan2(s.loc.x, s.loc.z + 0.6) * 9.0, s.loc.y * 8.0);
    let cell = floor(cp);
    var best = 9.0; var second = 9.0; var bo = vec2f(0.0);
    for (var i = -1; i <= 1; i++) { for (var j = -1; j <= 1; j++) {
      let c = cell + vec2f(f32(i), f32(j));
      let dv = cp - (c + 0.15 + 0.7 * hash22(c));
      let dd = dot(dv, dv);
      if (dd < best) { second = best; best = dd; bo = dv; } else if (dd < second) { second = dd; }
    } }
    groove = hfFall(0.0, 0.22, sqrt(second) - sqrt(best)) * det;
    let upv0 = hfRot(D.head, hfUp);
    let tu = normalize(cross(upv0, s.n) + vec3f(1e-4)); let tv = cross(s.n, tu);
    n = normalize(s.n + (tu * bo.x + tv * bo.y) * 0.4 * det * (1.0 - hole));
  }
  let mottle = mix(vnoise(vec2f(s.loc.x * 4.0 + s.loc.z * 3.0, s.loc.y * 4.0)), 0.5, far * 0.7);
  let alb = vec3f(0.050, 0.041, 0.038) * (0.75 + 0.5 * mottle) * (1.0 - 0.35 * groove) * (1.0 - 0.8 * hole);
  let wetN = vnoise3(s.rp * 320.0);
  let wet = (0.5 + 0.5 * wetN) * (1.0 - hole);
  let rough = mix(0.42 + 0.12 * groove, 0.5, far);
  let nv = max(dot(n, s.v), 0.0);
  let F = min(F_Schlick1(0.030, nv), 0.12);
  let R = reflect(-s.v, n);
  let up = hfRot(D.head, hfUp);
  let under = mix(0.45, 1.0, smoothstep(-0.8, 0.3, dot(s.n, up)));
  var cA = alb * skyIrradiance(n) * under + hfEnv(R, 3.5) * F * (0.3 + 0.3 * wet) * under * (1.0 - hole);
  var cD = (alb / PI * max(dot(n, s.l), 0.0) + min(specGGX(s.n, s.v, s.l, 0.55, vec3f(0.025)), vec3f(0.2)) * (0.25 + 0.3 * wet) * (1.0 - hole)) * s.sun;
  let skyL = normalize(vec3f(0.0, 1.0, 0.0) + s.v * 0.5);
  let H = normalize(s.v + skyL);
  let nh = max(dot(n, H), 0.0);
  // broad, faint damp sheen over the top of the leather
  let sheen = (mix(0.40, 0.55, far) * pow(nh, mix(30.0, 18.0, far)) + 0.10 * pow(nh, 7.0)) * smoothstep(-0.2, 0.4, s.loc.y) * (1.0 - hole) * (1.0 - 0.6 * groove) * mix(0.6 + 0.5 * wet, 1.0, far);
  let skyUp = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  cD += mix(vec3f(hfLum(skyUp)), skyUp, 0.6) * sheen;
  o.amb = cA; o.dir = cD; o.n = n; o.rough = rough;
  return o;
}

fn hfSkin(s: Surf, alb: vec3f, k: f32) -> Lit {
  var o: Lit;
  o.amb = alb * skyIrradiance(s.n) * k;
  o.dir = alb / PI * clamp((dot(s.n, s.l) + 0.2) / 1.2, 0.0, 1.0) * s.sun * k;
  o.n = s.n; o.rough = 0.9; o.cls = 2.0;
  return o;
}

// Skin under the short facial coat, toned to sit with the fur around it.
fn hfGrain(s: Surf) -> f32 {
  let fu = dot(s.rp, hfFwd); let fv = dot(s.rp, hfUp) + abs(s.rp.z) * 0.5;
  let det = hfFall(0.0002, 0.001, hfPixel(s.wp));
  return (vnoise(vec2f(fu * 300.0, fv * 1800.0)) * 0.6 + vnoise(vec2f(fu * 120.0, fv * 600.0)) * 0.4 - 0.5) * det;
}
fn hfCoatSkin(s: Surf, k: f32) -> Lit {
  let pale = smoothstep(0.35, 0.6, s.col.b);
  var o = hfSkin(s, s.col * (1.0 + 0.45 * hfGrain(s)) * k, 0.85);
  o.amb *= mix(vec3f(0.55, 0.50, 0.50), vec3f(0.85), pale);
  o.dir *= mix(0.8, 0.95, pale);
  return o;
}

// Lid: a thin pigmented margin, heaviest over the eye and at the inner corner, feathering into short hair.
fn hfLid(s: Surf) -> Lit {
  let dmm = s.loc.x;
  let px = hfPixel(s.wp);
  let far = smoothstep(0.0002, 0.0015, px);
  let grain = hfGrain(s);
  let upper = s.loc.y * 0.5 + 0.5;
  let inner = smoothstep(0.55, 1.0, -s.loc.z); let outer = smoothstep(0.6, 1.0, s.loc.z);
  let width = mix(0.35, 0.6, upper) + 0.4 * inner + 0.3 * outer + 0.3 * far;
  let m = mix(0.8, 0.65, far) * hfFall(width * 0.3, width + 0.8 + far, dmm + grain * 1.0);
  // smoky hairs beyond the margin
  let smoke = hfFall(width, width + 3.0, dmm + grain * 2.0) * (0.6 + 0.4 * inner);
  var o = hfCoatSkin(s, mix(1.0, 0.9, smoke));
  let rim = hfSkin(s, vec3f(0.060, 0.040, 0.030), 0.8);
  o.amb = mix(o.amb, rim.amb, m); o.dir = mix(o.dir, rim.dir, m);
  let wetM = hfFall(0.1, 0.6, dmm);
  let F = min(F_Schlick1(0.03, max(dot(s.n, s.v), 0.0)), 0.15);
  if (wetM > 0.0) { o.amb += hfEnv(reflect(-s.v, s.n), 3.0) * F * 0.5 * wetM; }
  o.rough = mix(0.9, 0.4, wetM);
  return o;
}

// A fine, continuous mouth line that only gently varies in strength, fading at the corner and with distance.
fn hfLip(s: Surf) -> Lit {
  let core = 1.0 - abs(s.loc.y);
  let tone = 0.65 + 0.35 * smoothstep(0.25, 0.75, vnoise3(s.rp * 160.0));
  let near = mix(1.0, 0.6, smoothstep(0.0012, 0.003, hfPixel(s.wp)));
  let m = smoothstep(0.2, 0.95, core) * smoothstep(0.1, 0.6, s.loc.x) * 0.42 * tone * near;
  return hfCoatSkin(s, 1.0 - 0.85 * m);
}

// Veins of the pinna: three trunks rising from the root inside the margins and along the middle,
// joined by slanted branches.
fn hfVeins(e: vec2f, side: f32, w: f32) -> f32 {
  let wob = (vnoise(e * vec2f(4.0, 6.0) + side) - 0.5) * 0.12;
  let x = e.x + wob; let y = e.y;
  let taper = mix(1.4, 0.5, y);
  let wd = 0.018 * taper + w;
  var v = 0.0;
  for (var i = -1; i <= 1; i++) {
    let cx = f32(i) * 0.62 + 0.05;
    v = max(v, hfFall(wd * 0.3, wd, abs(x - cx)));
  }
  let lane = floor((x + 0.57) / 0.62);
  let lx = fract((x + 0.57) / 0.62);
  let by = y * 7.0 + lane * 0.37 + abs(lx - 0.5) * 1.3 + wob * 4.0;
  let bd = abs(fract(by) - 0.5) / 7.0 * 2.5;
  let keep = step(0.35, hash12(vec2f(floor(by) + side, lane + step(0.5, lx) * 5.0)));
  v = max(v, hfFall(wd * 0.2, wd * 0.7, bd) * keep * hfFall(0.55, 0.7, abs(x)) * 0.7);
  return v;
}

fn hfEar(s: Surf) -> Lit {
  let inner = step(s.loc.z, -0.4);
  let dark = max(s.loc.z, 0.0);
  let cav = clamp(-s.loc.z - 1.0, 0.0, 1.0);
  let px = hfPixel(s.wp);
  let det = hfFall(0.0005, 0.002, px);
  let side = select(0.0, 11.0, s.rp.z < 0.0);
  let e = vec2f(s.loc.x, clamp(s.loc.y, 0.0, 1.0));
  let q = vec2f(e.x * (1.0 - 0.5 * e.y) + 0.05 * vnoise(e * 6.0) + side, e.y);
  let fine = vnoise(vec2f(q.x * 80.0, q.y * 22.0));
  let mid = vnoise(vec2f(q.x * 30.0 + 3.0, q.y * 10.0));
  let broad = vnoise(vec2f(q.x * 5.0, q.y * 3.0 + 7.0));
  let st = mix(0.5 * mid + 0.5 * broad, 0.4 * fine + 0.35 * mid + 0.25 * broad, det);
  let alb = s.col * (1.0 + (st - 0.5) * 0.7);
  var o = hfSkin(s, alb, 0.9);
  let skyU = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  let nv = max(dot(s.n, s.v), 0.0);
  // light inside the cup: fills the opening and dies away in the folds
  let cupA = alb * mix(vec3f(hfLum(skyU)), skyU, 0.6) * vec3f(1.0, 0.93, 0.86) * mix(0.95, 0.35, cav) * (0.8 + 0.3 * max(s.n.y, 0.0));
  o.amb = mix(o.amb, cupA, inner);
  o.dir *= mix(1.0, 0.7 - 0.4 * cav, inner);
  let nl = clamp((dot(s.n, s.l) + 0.25) / 1.25, 0.0, 1.0);
  let fuzz = pow(1.0 - nv, 2.5);
  let grainK = 0.6 + 0.8 * st;
  let streakV = vnoise(vec2f(q.x * 9.0, q.y * 2.2));
  let patchV = vnoise(vec2f(q.x * 3.0 + 5.0, q.y * 3.5));
  let low = hfFall(0.35, 0.95, e.y + (patchV - 0.5) * 0.3);
  let core = hfFall(0.3, 0.95, abs(e.x));
  let tone = clamp(0.55 * low + 0.3 * core + (streakV - 0.5) * 0.9 + (patchV - 0.5) * 0.5, 0.0, 1.0);
  // red-brown at the hand-over from the fur, through brown, to brown-black at the tip
  let grade = smoothstep(0.10, 0.75, s.loc.y + (streakV - 0.5) * 0.14 + (patchV - 0.5) * 0.08 + 0.08 * abs(e.x));
  let brownA = mix(vec3f(0.190, 0.088, 0.044), vec3f(0.064, 0.042, 0.030), smoothstep(0.0, 0.5, grade));
  let backA = mix(alb, brownA * (1.0 + (st - 0.5) * 0.8), max(tone * 0.75, 1.0 - grade));
  let irr = skyIrradiance(s.n);
  let dA = backA * irr * mix(1.15, 1.5, grade) + irr * vec3f(1.0, 0.92, 0.85) * (0.02 + 0.06 * fuzz) * grainK;
  let dD = (backA * mix(0.7, 0.4, grade) / PI * nl + vec3f(0.0016, 0.0014, 0.0012) * (0.6 + 2.0 * fuzz) * nl * grainK) * s.sun;
  o.amb = mix(o.amb, dA, dark); o.dir = mix(o.dir, dD, dark);

  // diffuse transmission through thin cartilage, exp(-T / ld), cut by veins and by the black back fur
  let back = clamp(-dot(s.n, s.l) * 1.2 + 0.1, 0.0, 1.0);
  let thin = smoothstep(0.1, 0.7, e.y);
  if (back > 0.0 && thin > 0.0) {
    let thick = mix(5.0, 2.2, thin) + 1.5 * cav - 0.4 * abs(e.x);       // mm
    var tr = exp(-thick / vec3f(4.8, 2.4, 1.4));
    let vw = px / 0.02;
    let vein = hfVeins(e, side, vw * 0.5) * (1.0 - smoothstep(0.03, 0.1, vw));
    tr *= mix(vec3f(1.0), vec3f(0.75, 0.4, 0.4), vein);
    let pigment = mix(0.2, 0.14, smoothstep(0.25, 0.6, e.y));
    let vis = sunShadowCheap(s.wp + s.l * 0.016);
    let fwd = 0.6 + 0.8 * pow(max(dot(-s.v, s.l), 0.0), 3.0);
    o.dir += frame.sunColor.rgb / PI * tr * vis * back * fwd * pigment * mix(0.35, 1.0, inner) * (0.7 + 0.6 * st);
  }
  return o;
}

fn hfWhisker(s: Surf) -> Lit {
  // loc: position along the hair, diameter in mm. The tubes are drawn wider than real whiskers and
  // dithered by coverage; temporal accumulation turns that into partial opacity. They fade out with distance.
  let px = hfPixel(s.wp);
  let cover = 0.35
    * hfFall(0.0008, 0.0018, px) * mix(1.0, 0.4, s.loc.x);
  if (ignT(s.px) >= cover) { discard; }
  let skyU = skyIrradiance(vec3f(0.0, 1.0, 0.0));
  var o = hfSkin(s, s.col, 1.0);
  o.amb = s.col * skyU;
  o.dir = s.col / PI * s.sun * 0.3;
  o.rough = 0.6;
  return o;
}

fn shadeFace(s: Surf) -> Lit {
  if (s.mat > 6.5) { return hfWhisker(s); }
  if (s.mat > 5.5) { return hfCoatSkin(s, 1.0); }
  if (s.mat > 4.5) { return hfEar(s); }
  if (s.mat < 1.5) { return hfEye(s); }
  if (s.mat < 2.5) { return hfNose(s); }
  if (s.mat < 3.5) { return hfLip(s); }
  return hfLid(s);
}`;
