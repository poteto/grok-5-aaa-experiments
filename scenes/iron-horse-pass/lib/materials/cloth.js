//
const MEANS = { canvas: { c: [0.35, 0.3, 0.22], t: [0.04, 0.025, 0.008] }, canvasFlap: { t: [0.035, 0.026, 0.008] } };
//
const ALT = true;
const v3 = (c) => `vec3f(${c.map((x) => x.toFixed(4)).join(', ')})`;
export default {
  name: 'cloth',
  means: MEANS,
  tiles: {
    //
    weave: {
      size: 0.16,
      depth: 0.0007,
      slope: 1.0,
      gen: /*wgsl*/ `
fn matGen(uv: vec2f) -> MatTexel {
  let n = 128.0; let p = uv * n; let i = floor(p); let f = p - i;
  let tx = matH2v(mgW(vec2f(i.x, 1), vec2f(n, 4), 3.0)); let ty = matH2v(mgW(vec2f(2, i.y), vec2f(4, n), 4.0));
  let slx = mgN(uv, vec2f(n, 6), 7.0); let sly = mgN(uv, vec2f(6, n), 8.0);
  let odd = (i.x + i.y) % 2.0;
  let along = sin(f * 3.14159265);
  let profx = sin(saturate((f.x - 0.5) / (0.85 + 0.2 * slx) + 0.5) * 3.14159265);
  let profy = sin(saturate((f.y - 0.5) / (0.85 + 0.2 * sly) + 0.5) * 3.14159265);
  let ph = sin((p.y + i.x) * 3.14159265); let ph2 = -sin((p.x + i.y) * 3.14159265);
  let hx = profx * (0.55 + 0.35 * ph) * (0.9 + 0.2 * slx);
  let hy = profy * (0.55 + 0.35 * ph2) * (0.9 + 0.2 * sly);
  let h = max(hx, hy);
  let fz = mgF(uv, vec2f(128, 256), 2, 0.5, 20.0);
  let yc = select((ty.x - 0.5) * 0.06 + (sly - 0.5) * 0.12, (tx.x - 0.5) * 0.08 + (slx - 0.5) * 0.16, hx > hy);
  let c = (0.77 + 0.4 * h) * (1.0 + yc + fz * 0.3);
  return MatTexel(vec3f(c * 1.0), saturate(h + fz * 0.1), saturate(1.0 - h * 2.0));
}`,
    },
    //
    crumple: {
      size: 3.2,
      depth: 0.05,
      slope: 0.8,
      gen: /*wgsl*/ `
// scattered short wrinkles: each a tapered, slightly bent ridge
fn wrinkles(uv: vec2f, n: f32, sd: f32, len: f32, wid: f32) -> f32 {
  var h = 0.0; let p = uv * n; let i = floor(p);
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let c = i + vec2f(f32(x), f32(y)); let k = matH2v(mgW(c, vec2f(n), sd)); let k2 = matH2v(mgW(c, vec2f(n), sd + 50.0));
    let d = (p - c - k.xy) / n * 3.2;
    // neighbouring wrinkles share a pull direction
    let a = matH2(mgW(floor(c / 3.0), vec2f(floor(n / 3.0)), sd + 90.0)) * 3.1416 + (k.z - 0.5) * 1.3; let dir = vec2f(cos(a), sin(a));
    let L = len * (0.4 + 0.7 * k2.x);
    let al = dot(d, dir) / L;
    if (abs(al) < 1.0 && k2.z > 0.4) {
      var ac = dot(d, vec2f(-dir.y, dir.x)) - (k2.y - 0.5) * 0.3 * L * al * al;
      let t = 1.0 - al * al; let w = wid * (0.6 + 0.8 * k.x) * (0.5 + 0.5 * t);
      let e = ac / w;
      let q2 = e * select(0.6, 1.0, e > 0.0);
      h += (exp(-q2 * q2) - 0.4 * exp(-(e + 2.2) * (e + 2.2) * 0.35)) * t * t * (0.3 + k2.z);
    }
  } }
  return h;
}
fn matGen(uv: vec2f) -> MatTexel {
  let w = vec2f(mgF(uv, vec2f(3, 3), 3, 0.5, 2.0), mgF(uv, vec2f(3, 3), 3, 0.5, 6.0));
  let p = uv + w * 0.05;
  let clus = smoothstep(-0.35, 0.35, mgF(uv, vec2f(4, 4), 2, 0.5, 23.0));
  let wr = (wrinkles(uv + w * 0.02, 9.0, 3.0, 0.3, 0.04) * 0.8 + wrinkles(uv, 18.0, 9.0, 0.13, 0.02) * 0.4) * (0.2 + clus);
  let soft = mgF(p, vec2f(6, 6), 4, 0.5, 13.0);
  let h = 0.5 + wr * 0.18 + soft * 0.2;
  // water marks: warped, ragged-edged, never contour-like
  let st = mgF(p, vec2f(5, 5), 6, 0.55, 41.0) * 1.9 + mgG(uv, vec2f(90, 90), 47.0) * 0.06;
  // rubbed and soiled mottle, drawn slightly along the panel so it follows how water runs off a draped side
  let dt = mgF(uv - w.yx * 0.07, vec2f(5, 10), 5, 0.6, 61.0) * 2.1 + mgG(uv, vec2f(40, 70), 66.0) * 0.08;
  // mostly isotropic fibre fleck at 1-8 cm, which cannot beat into a grid
  var fl = mgG(uv, vec2f(120, 120), 71.0) * 0.6 + mgG(p, vec2f(240, 240), 72.0) * 0.7 + mgG(uv, vec2f(420, 420), 73.0) * 0.7 + mgF(p, vec2f(36, 52), 3, 0.6, 74.0) * 1.3;
  // sparse dark flecks of worked-in cinder
  let spk = mgCO(uv, vec2f(96, 96), 1.0, 81.0); fl -= (1.0 - smoothstep(0.05, 0.22, spk.z)) * step(0.75, spk.w) * (0.4 + saturate(dt + 0.3)) * 1.4;
  return MatTexel(vec3f(1.0 + clamp(st, -0.95, 1.5), 1.0 + clamp(fl, -1.5, 1.5) * 0.3, 1.0 - saturate(wr) * 0.9), saturate(h), saturate(0.5 + dt * 0.5));
}`,
    },
  },
  //
  entries: { '*': 'matCAny' },
  carHook: 'matCCar(m0);',
  flatStubs:
    'fn matClothS(id: u32, m: MatIn) -> Surf { return matBase(id, m); } fn matClothRope(id: u32, m: MatIn) -> Surf { return matBase(id, m); }',
  wgsl: ({ tex, ref }) => /*wgsl*/ `
fn matCNz(q: vec3f, size: vec3f, px: f32) -> vec3f {
  let s = min(size.x, min(size.y, size.z));
  let k = saturate(vec3f(s, s * 0.5, s * 0.25) / px * 0.6 - 0.4);
  let a = noise3(q / (size * 4.0));
  return clamp((a.xyz - 0.5) * vec3f(3.6, 3.2, 2.8), vec3f(-1.0), vec3f(1.0)) * k;
}
fn matCSeed(m: MatIn) -> vec3f { return matH2v(vec2f(round(saturate(m.seed) * 1023.0), 307.0)); }
// canvas detail: st stain field, dt dirt field (both about -1..1), fl fibre fleck, fd wrinkle, g slope
struct MatCD { st: f32, dt: f32, fl: f32, fd: f32, g: vec2f };
fn matCDetail(m: MatIn, uv: vec2f, sack: bool) -> MatCD {
${
  tex
    ? `  let sc = select(1.0 / 3.2, 1.3 / 3.2, sack);
  let t = matTap(MAT_T_cloth_crumple, uv * sc, matDeriv(m, vec2f(sc)), 0.8);
  return MatCD(t.col.r - 1.0, t.aux * 2.0 - 1.0, (t.col.g - 1.0) * 3.33, (1.0 - t.col.b) * 1.11, t.g);`
    : `  let q = vec3f(uv, 0.37);
  let a = matCNz(q, vec3f(0.35), m.px); let b = matCNz(q + 7.0, vec3f(0.35), m.px);
  var fl = 0.0; if (m.px < 0.04) { let f = matCNz(q, vec3f(0.04), m.px); fl = f.x * 0.5 + f.y * 0.5; }
  return MatCD((a.x * 0.7 + a.y * 0.5 + a.z * 0.3) * 0.65, (b.x * 0.7 + b.y * 0.5 + b.z * 0.3) * 0.65, fl, 0.08, (b.xy) * 0.04);`
}
}
// yarns only show once a thread covers more than a pixel
fn matCWeave(m: MatIn, uv: vec2f, sc: f32) -> vec3f {
  let th = 0.00125 / sc; let k = saturate(th / m.px * 0.6 - 0.6);
  if (k <= 0.0) { return vec3f(0); }
${
  tex
    ? `  let t = matS(MAT_T_cloth_weave, uv * sc, m); return vec3f(t.col.g - 1.0, t.g) * k;`
    : `  let p = uv / th * 3.14159265; let w = sin(p.x) * sin(p.y);
  return vec3f(w * 0.12, cos(p.x) * 0.15, cos(p.y) * 0.15) * k;`
}
}

// 0: weathered canvas with modelled form. 1: plainer canvas with faint seams and light creases above the hem. m.ext.w > 0.5 selects the second too.
const matCLook: f32 = ${ALT ? '1.0' : '0.0'};
// rest position and frame of the car whose sheet is being shaded, handed over by matCarIn before the host flattens m.q
var<private> matCCarP: vec4f; var<private> matCCarX: vec3f; var<private> matCCarY: vec3f;
fn matCCar(m: MatIn) { matCCarP = vec4f(m.q, 1.0); matCCarX = m.ax; matCCarY = m.ay; }

// One straight tension crease leaving the origin along dir. Returns the cross slope. Firm crest, easy opposite flank.
fn matCCrease(d: vec2f, dir: vec2f, L: f32, W: f32, px: f32) -> vec2f {
  let t = saturate(dot(d, dir) / L);
  let nr = vec2f(-dir.y, dir.x);
  let w = max(W, px * 1.5) * (0.8 + 0.8 * t);
  let e = (dot(d, nr) - 0.1 * L * t * (1.0 - t)) / w;
  let env = saturate(t * 5.0) * (1.0 - smoothstep(0.25, 1.0, t)) ;
  // h = exp(-|e|^2 * k): steep side -e, easy side +e
  let k = mix(1.3, 0.45, smoothstep(-0.4, 0.4, e));
  let h = exp(-e * e * k);
  let g = -2.0 * e * k * h * env;
  return nr * g;
}
// Creases rising from scattered pull points along the hem. ch.x across, ch.y metres above the hem.
fn matCPull(q: vec2f, px: f32, sd: f32) -> vec2f {
  var o = vec2f(0.0); let pitch = 1.1; let c0 = floor(q.x / pitch);
  for (var i = -1; i <= 1; i++) {
    let c = c0 + f32(i); let K = matH2v(vec2f(c, 311.0 + floor(sd * 97.0)));
    let root = vec2f((c + 0.2 + 0.6 * K.x) * pitch, 0.05 + 0.25 * K.z);
    let sg = select(-1.0, 1.0, K.y > 0.5);
    let a = 0.75 + 0.45 * fract(K.y * 7.3);
    let dir = vec2f(cos(a), sin(a));
    var d = q - root; d.x *= sg;
    let r = matCCrease(d, dir, 0.9 + 0.6 * K.z, 0.04, px);
    o += vec2f(r.x * sg, r.y);
  }
  return o;
}

// Tarpaulins and the loose flap of the train arrive as flattened sheets, q = (v, 0, u).
fn matCTied(id: u32, m: MatIn) -> Surf {
  let px = m.px; let R = matCSeed(m); let isFlap = id == MAT_canvasFlap;
  let alt = max(matCLook, step(0.5, m.ext.w));
  let def = select(MATC_canvas, MATC_canvasFlap, isFlap); let base = m.col * m.tint;
  let dirt = clamp(m.age + m.vary * 0.4, 0.0, 1.2);
  let l = frame.sunDir.xyz; let v = normalize(frame.camPos.xyz - m.p);
  let U = m.q.z; let V = m.q.x;
  var q3 = vec3f(U, -V, 0.0);             // rest-space point for noise
  var ch = vec2f(U, -V);                  // true-scale chart, y up the drape
  var ac = cross(m.ay, m.ax);
  var sup = m.n;                          // normal of the load under the sheet
  var hang = select(saturate(1.0 - m.n.y * 1.2), 1.0, isFlap);
  var ch2 = vec2f(0.0); var mix2 = 0.0;
  var hd = 1.0; var val = 0.3; var chart = 1.0; var main_ = 0.0;
  if (!isFlap) {
    hd = m.ext.y; val = saturate((1.0 - m.ao) * 4.0);
    ch = vec2f(U - V * 0.7, hd - abs(V) * 0.5);
    ac = normalize(cross(vec3f(0, 1, 0), m.n) + vec3f(1e-4, 0, 0)); chart = 0.5;
    if (matCCarP.w > 0.5) {
      let P = matCCarP.xyz; let X = matCCarX; let Y = matCCarY; let Z = cross(X, Y);
      q3 = P;
      // On the crown u and v equal the car's x and z; beyond it the difference grows with the drop, whatever the load's size.
      let o = vec2f(U, V) - P.xz; let fall = length(o); let oh = o / max(fall, 1e-3);
      let strip = abs(hd - 0.6) < 0.0015 && (abs(val - 0.3) < 0.003 || abs(val - 0.2) < 0.003);
      let ok = select(1.0, 0.0, strip || fall > 4.5);
      main_ = ok;
      let endw = select(0.0, smoothstep(0.55, 0.85, abs(oh.x)) * saturate((fall - 0.1) * 3.0) , ok > 0.5);
      let zs = select(-1.0, 1.0, P.z >= 0.0);
      hang = select(hang, smoothstep(0.05, 0.6, fall), ok > 0.5);
      if (ok > 0.5) {
        let tilt = saturate(fall * 3.0 + abs(P.z) * 0.25 * (1.0 - saturate(fall * 3.0)));
        let hs = normalize(mix(vec2f(0.0, zs), oh, saturate(fall * 4.0)) + 1e-5);
        sup = normalize(Y * (1.0 - 0.75 * tilt) + (X * hs.x + Z * hs.y) * tilt * 1.6);
      } else { sup = select(m.n, Z * zs, strip); }
      // the +z side continues over the crown; ends take their own chart
      if (ok < 0.5) { ch = vec2f(P.x - 0.6 * P.z, P.y - 0.5 * abs(P.z) * f32(!strip)); ac = X; }
      else if (endw < 0.5) { ch = vec2f(P.x, -V); ac = X; }
      else { let xs = select(-1.0, 1.0, o.x >= 0.0); ch = vec2f(P.z + 7.3, -U * xs); ac = Z; }
      ch2 = select(vec2f(P.z + 7.3, -U * select(-1.0, 1.0, o.x >= 0.0)), vec2f(P.x, -V), endw >= 0.5);
      chart = abs(endw * 2.0 - 1.0); mix2 = 0.5 - 0.5 * chart;
    }
  } else { sup = normalize(vec3f(m.n.x, 0.0, m.n.z) + 1e-5); }

  // weathering fields about -1..1
  let bq = q3 + R * 29.0;
  let calm = mix(1.00, 0.50, alt);
  let big = clamp((noise3(bq * (1.0 / 4.8)).xyz - 0.5) * vec3f(3.6, 3.2, 2.8), vec3f(-1.0), vec3f(1.0));
  // grain drawn slightly along the drop in the first look
  let cs = mix(vec2f(1.0, 0.7), vec2f(1.0), alt); let cuv = (ch * cs + R.xy * 11.0) / 3.2;
${
  tex
    ? `  var A = matRawD(MAT_T_cloth_crumple, cuv, vec2f(px / 3.2), 0);
  if (mix2 > 0.0) { let M4 = vec4f(0.25, 0.25, 0.25, 0.5); A = M4 + (mix(A, matRawD(MAT_T_cloth_crumple, (ch2 * cs + R.xy * 11.0) / 3.2, vec2f(px / 3.2), 0), mix2) - M4) * inverseSqrt(mix2 * mix2 + (1.0 - mix2) * (1.0 - mix2)); }
  let st = A.r * 4.0 - 1.0; let dt = A.a * 2.0 - 1.0; let fl = (A.g * 4.0 - 1.0) * 3.33; let fd = saturate(1.0 - A.b * 4.0) * 1.11;`
    : `  let a_ = matCNz(bq, vec3f(0.35), px); let b_ = matCNz(bq + 7.0, vec3f(0.35), px);
  let st = (a_.x * 0.7 + a_.y * 0.5 + a_.z * 0.3) * 0.65; let dt = (b_.x * 0.7 + b_.y * 0.5 + b_.z * 0.3) * 0.65; let fd = 0.08;
  var fl = 0.0; if (px < 0.04) { let f_ = matCNz(bq, vec3f(0.04), px); fl = f_.x * 0.5 + f_.y * 0.5; }`
}
  let far = smoothstep(0.02, 0.1, px);
  // lapped seam: a faint, soft line down the drape
  var seam = 0.0;
  if (alt > 0.5 && main_ > 0.5) {
    let d = (fract(ch.x / m.ext.x + 0.21) - 0.5) * m.ext.x;
    seam = (matLine(m, d, 0.025) * 0.5 + matLine(m, d - 0.012, 0.008) * 0.5) * chart * 1.00;
  }
  let hem = 1.0 - saturate((m.ext.y - 0.045) / px + 0.5);
  // the full weathering of old duck, then drawn part of the way back to its mean
  let tone = dt * 0.08 + big.y * 0.06;
  var c = base * ((vec3f(0.97, 0.982, 1.0) + 0.06 * R.z) * 1.008) * (1.0 + fl * mix(0.11, 0.12, alt));
  c = mix(c, matSat(c, 0.7) * 1.12, saturate(dirt * (0.5 + big.x * 0.4)) * 0.6);
  let fld = st * 1.25 + big.x * 0.5 + fl * 0.04;
  let th = 0.8 - dirt * 0.4; let soft = 0.16 + px * 4.0;
  let stain = mix(smoothstep(th - soft * 1.4, th + soft * 1.8, fld), 0.25 * dirt, far);
  let gr = smoothstep(0.0, 0.9, -big.y * 0.5 + dt * 0.9 + (dirt - 0.6) + fd * 0.25);
  var wc = mix(vec3f(1.0), vec3f(0.78, 0.74, 0.68), stain * 0.7) * (1.0 + tone - 0.1 * fd);
  let wmean = mix(vec3f(1.0), vec3f(0.78, 0.74, 0.68), 0.7 * 0.3 * saturate(dirt - 0.4) * 1.6) * 0.99;
  var cc = mix(c * mix(wmean, wc, calm), vec3f(0.09, 0.08, 0.068), mix(saturate((dirt - 0.6) * 1.1), gr, calm) * 0.3 * (0.4 + dirt));
  if (!isFlap) { cc = mix(cc * 1.06, vec3f(0.08, 0.072, 0.064), saturate(0.085 + 0.12 * calm * (big.y * -0.6 + big.x * 0.4 + st * 0.3)) * dirt * 1.5); }
  c = cc;
  if (alt > 0.5 && main_ > 0.5) { let hi = saturate(hd / 2.0) - 0.55; c = matSat(c, 1.0 - 0.3 * hi) * (1.0 + 0.08 * hi); }
  // cinder settles as an even, thinner film over the crown
  c = mix(c, vec3f(0.026, 0.025, 0.024), saturate(m.soot * select(0.45, 0.6, isFlap)));
  c *= (1.0 - 0.1 * seam) * (1.0 - 0.06 * hem) * (0.99 * mix(1.0, 1.055, far));
  c *= select(select(vec3f(0.9879, 0.9879, 0.9875), vec3f(1.0021, 1.0058, 1.0124), alt > 0.5), select(vec3f(1.0571, 1.0527, 1.0480), vec3f(1.0621, 1.0576, 1.0539), alt > 0.5), isFlap)${tex ? '' : ' * select(1.03, 0.98, isFlap)'};
  var s = surf(max(c, vec3f(0.01)), 0.96, 0.0, m.n);
  s.tang = m.ax; s.sky = m.sky; s.f0 = vec3f(0.022);

  // form
  let gl = dot(m.n, l);
  var w = vec3f(0.0);
  if (alt > 0.5 && hd < 1.9 && main_ > 0.5) {
    let kp = saturate(2.2 - px * 50.0) * chart * hang;
    if (kp > 0.0) { let C = matCPull(vec2f(ch.x, hd), px, R.z) * kp;
      w = ac * C.x + vec3f(0.0, C.y, 0.0); w -= m.n * dot(w, m.n); }
  }
  let nb = normalize(m.n - w * 0.80);
  // The sun sits near the camera in shot 4, so the modelling of the folds is carried further, measured against the load beneath.
  let fk = mix(1.0, 1.00, alt);
  var form = (gl - dot(sup, l)) * select(0.32, 0.30, isFlap) * fk + (gl - 0.72) * 0.15 * fk;
  if (main_ > 0.5) {
    form += ((saturate(hd / 2.4) - 0.5) * 0.20 + (m.n.y - 0.35) * 0.30) * mix(1.0, 1.25, alt);
  }
  form += select(0.02, 0.0, isFlap);
  // each wrinkle: a lit and a shaded flank, strongest where the sun already models it
  let wl = normalize(l + vec3f(0.0, 0.6, 0.0));
  let dw = dot(nb - m.n, wl);
  let wr = clamp(dw * 0.90, -0.18, 0.12);
  form = clamp(form + wr, -0.55, 0.4);
  s.shade = 1.0 + form;
  // the host blends the normal back toward the mesh
  s.n = normalize(m.n + (nb - m.n) * select(1.5, 1.8, isFlap));
  s.ao = m.ao * clamp(1.0 - w.y * 1.0 + form, 0.5, 1.4);
  // sheen follows the mesh normal only, so relief cannot draw bright stripes
  let r0 = 1.0 - saturate(dot(m.n, v)); let r1 = max(1.0 - saturate(dot(nb, v)), 0.02);
  s.fuzz = 0.3 * min(1.5, (r0 * r0 * r0) / (r1 * r1 * r1 + 1e-3));
  s.trans = select(${v3(MEANS.canvas.t)}, ${v3(MEANS.canvasFlap.t)}, isFlap) * (base / def) * ((1.0 - 0.5 * max(seam, hem)) * (1.03 - 0.4 * stain - 0.3 * gr) * 0.95);
  return s;
}
fn matClothS(id: u32, m: MatIn) -> Surf {
  if (id != MAT_sacking && m.q.y == 0.0 && m.qn.y > 0.99 && m.ext.x > 0.0 && m.ext.y > 0.0 && m.col.r > 0.0) { return matCTied(id, m); }
  let F = matFace(m); let px = m.px; let ipx = 1.0 / px;
  let R = matCSeed(m);
  let isFlap = id == MAT_canvasFlap; let isSack = id == MAT_sacking;
  let def = select(select(MATC_canvas, MATC_canvasFlap, isFlap), MATC_sacking, isSack);
  let base = select(def, m.col, dot(m.col, m.col) > 0.0) * m.tint;
  let dirt = clamp(m.age + m.vary * 0.4, 0.0, 1.2);
  let big = clamp((noise3((m.q + R * 29.0) * (1.0 / 4.8)).xyz - 0.5) * vec3f(3.6, 3.2, 2.8), vec3f(-1.0), vec3f(1.0));

  // panels between lapped seams; seams run along u
  let uv = F.uv + R.xy * 11.0;
  var seam = 0.0; var lap = 0.0; var panel = 0.5; var hem = 0.0; var stitch = 0.0; var sg = 0.0;
  if (m.ext.x > 0.0 || (m.ext.x == 0.0 && !isFlap)) {
    let sp = select(select(0.9, 0.5, isSack), m.ext.x, m.ext.x > 0.0);
    let v = F.uv.y / sp + 0.21; let d = (v - floor(v + 0.5)) * sp;
    let hw = 0.0125;
    panel = mix(0.5, fract(sin(floor(v) * 12.9898 + R.x * 78.233) * 437.585), saturate(sp * ipx * 0.25 - 0.5));
    let ww = max(0.025, px);
    seam = saturate((ww * 0.5 - abs(d)) * ipx + 0.5) * (0.025 / ww);
    // the free edge of the lap casts a thin shadow on one side
    let lw = clamp(px, 0.004, 0.008); let lww = max(lw, px);
    lap = saturate((lww * 0.5 - abs(d - hw)) * ipx + 0.5) * (lw / lww);
    let ks = saturate(0.025 * ipx - 1.0);
    lap += (1.0 - saturate(abs(d) / 0.0625)) * ks * 0.25;
    sg = -sign(d) * saturate(1.0 - abs(abs(d) - hw) / 0.009) * 0.35 * ks;
    if (px < 0.003) { stitch = matLine(m, abs(d) - 0.0075, 0.0012) * (1.0 - smoothstep(0.25, 0.4, abs(fract(uv.x / 0.006) - 0.5))) * saturate(0.003 * ipx - 0.5); }
  }
  if (m.ext.y > 0.0) { hem = 1.0 - saturate((m.ext.y - 0.045) * ipx + 0.5); }
  var D = matCDetail(m, uv, isSack);
${
  tex && ref
    ? `  // a second, turned reading breaks any repeat on long sheets
  let D2 = matCDetail(m, vec2f(0.6 * uv.x - 0.8 * uv.y, 0.8 * uv.x + 0.6 * uv.y) * 0.71 + 3.3, isSack);
  D.st = 0.72 * (D.st + D2.st); D.dt = 0.72 * (D.dt + D2.dt);`
    : ''
}
  let st = D.st; let dt = D.dt; let fl = D.fl;
  let ck = saturate(0.75 + big.z * 0.8 + dt * 0.3) * select(1.0, 1.4, isSack);
  let fold = D.fd * ck;
  var g = D.g * 0.9 * ck + vec2f(0, sg);
  var tone = fl * select(0.085, 0.12, isSack) + dt * 0.08 + big.y * 0.06 + (panel - 0.5) * 0.08;
  let wth = select(0.00075, 0.0025, isSack);
  if (px < wth * 1.6) { let wv = matCWeave(m, uv, select(1.0, 0.3, isSack)); tone += wv.x * select(0.8, 1.8, isSack); g += wv.yz * 0.6; }

  let far = smoothstep(0.02, 0.1, px);
  var c = base * ((vec3f(0.97, 0.982, 1.0) + 0.06 * R.z) * 1.008) * (1.0 + tone);
  c = mix(c, matSat(c, 0.7) * 1.12, saturate(dirt * (0.5 + big.x * 0.5)) * 0.6);
  // old water marks: soft, soaked into the cloth, uneven
  let fld = st * 1.25 + big.x * 0.5 + fl * 0.04;
  let th = 0.8 - dirt * 0.4; let soft = 0.07 + px * 4.0;
  let stain = mix(smoothstep(th - soft, th + soft * 2.5, fld), 0.25 * dirt, far);
  let tide = saturate(1.0 - abs(fld - th) / (soft + 0.04)) * saturate(dt + 0.3);
  let gr = smoothstep(0.0, 0.9, -big.y * 0.5 + dt * 0.9 + (dirt - 0.6) + fold * 0.3 + seam * 0.2) * (1.0 - 0.15 * far);
  c *= mix(vec3f(1.0), vec3f(0.78, 0.74, 0.68), stain * 0.7) * ((1.0 - 0.1 * tide) * (1.0 - 0.08 * fold));
  c = mix(c, vec3f(0.09, 0.08, 0.068), gr * 0.3 * (0.4 + dirt));
  // soot film worked into freight canvas
  if (id == MAT_canvas) { c = mix(c * 1.06, vec3f(0.08, 0.072, 0.064), saturate(0.07 + 0.12 * (big.y * -0.6 + big.x * 0.4 + st * 0.3) + 0.08 * fold) * dirt * 1.5); }
  c *= (1.0 - 0.1 * seam) * (1.0 - 0.3 * saturate(lap)) * (1.0 - 0.08 * hem) * (1.0 + 0.15 * stitch);
  c *= select(vec3f(0.99), vec3f(1.0), isSack) * mix(1.0, 1.055, far)${tex ? '' : ' * 1.03'};
  var s = surf(max(c, vec3f(0.01)), select(0.95, 1.0, isSack), 0.0, m.n);
  s.tang = m.ax; s.sky = m.sky; s.f0 = vec3f(0.03);
  s.n = matFaceN(m, F, g);
  s.ao = m.ao * (mix(0.975, 1.0, far) - 0.15 * fold) * (1.0 - 0.1 * seam);
  s.fuzz = select(0.35, 0.6, isSack);
  if (!isSack) { s.trans = select(${v3(MEANS.canvas.t)}, ${v3(MEANS.canvasFlap.t)}, isFlap) * (base / def) * ((1.0 - 0.6 * max(seam, hem)) * (1.0 - 0.4 * stain - 0.3 * gr) * ${tex ? 'mix(1.03, 1.05, far)' : 'mix(1.11, 1.09, far)'}); }
  if (m.soot > 0.0) { s = matSoot(s, saturate(m.soot * (0.8 + dt * 0.9 + fold * 0.3)) * 0.75); }
  if (m.wear + m.edge + m.rust + m.wet + m.oil > 0.0) { s = matCExtra(s, m, base, st, dt, fld); }
  return s;
}
fn matCExtra(s0: Surf, m: MatIn, base: vec3f, st: f32, dt: f32, fld: f32) -> Surf {
  var s = s0;
  let rub = saturate(m.wear * (0.8 + dt) + m.edge * 0.3 * saturate(st + 0.3));
  s.albedo = mix(s.albedo, matSat(base, 0.7) * 1.2, rub * 0.6);
  s.albedo = mix(s.albedo, matRustC(0.5) * 1.2, saturate(m.rust * (0.6 + fld)) * 0.5);
  s.rough = max(s.rough - 0.1 * rub, 0.7); s.fuzz *= 1.0 - 0.4 * rub; s.trans *= 1.0 + 0.2 * rub;
  if (m.wet > 0.0) { let w = saturate(m.wet * (1.0 + dt * 0.6)); s.albedo = matWetCol(s.albedo, w); s.rough = mix(s.rough, 0.6, w); s.fuzz *= 1.0 - w; s.trans *= 1.0 + 0.3 * w; }
  if (m.oil > 0.0) { s = matOil(s, m.oil); }
  return s;
}

fn matClothRope(id: u32, m: MatIn) -> Surf {
  var s = matBase(id, m);
  let R = matCSeed(m); let px = m.px; let q = m.q;
  let base = matCol(id, m);
  let F = matFace(m);
  var strand = 0.6; var g3 = vec3f(0.0); var fib = 0.0;
  if (m.framed > 0.5) {
    var r = length(q.yz);
    let rr = select(max(r, 0.004), m.ext.x, m.ext.x > 0.0);
    let lay = rr * 7.0; let k = saturate(lay / 3.0 / px * 0.5 - 0.4);
    let rd = q.yz / max(r, 1e-5);
    let a = atan2(rd.y, rd.x) / 6.2831853;
    let ph = (a + q.x / lay) * 3.0; let f = fract(ph);
    let bump = sqrt(saturate(1.0 - (f * 2.0 - 1.0) * (f * 2.0 - 1.0)));
    strand = mix(0.7, bump, k);
    // slope across the strand
    let tv = vec3f(0, -rd.y, rd.x);
    let across = normalize(tv * (lay) + vec3f(6.2831853 * rr, 0, 0));
    g3 = across * (-(f * 2.0 - 1.0)) * 1.2 * k;
    let kf = saturate(lay / 12.0 / px - 0.8);
    fib = sin((a * 3.0 - q.x / lay * 2.0) * 6.2831853 * 6.0) * kf;
  } else {
    let lay = 0.03; let k = saturate(lay / px * 0.5 - 0.4);
    let f = fract((F.uv.x + F.uv.y) / lay);
    strand = mix(0.7, sin(f * 3.14159265), k); g3 = (F.u + F.v) * (0.5 - f) * k;
  }
  let nz = matCNz(q + R * 20.0, vec3f(0.4), px);
  var c = base * (0.45 + 0.8 * strand) * (1.0 + nz.x * 0.12 + fib * 0.1);
  c = mix(c, c * vec3f(0.6, 0.58, 0.55), saturate(m.age * 0.4 + nz.y * 0.5 + m.vary * 0.4) * 0.6);
  c = mix(c, c * 1.15, m.wear) * 0.99;
  s.albedo = c; s.n = matBump(m, g3); s.fuzz = 0.7; s.ao = m.ao * (0.6 + 0.4 * min(1.0, strand * 1.4)); s.f0 = vec3f(0.03);
  s.albedo = matWetCol(s.albedo, m.wet); s.fuzz *= 1.0 - saturate(m.wet);
  if (m.soot > 0.0) { s = matSoot(s, m.soot * 0.75); }
  if (m.oil > 0.0) { s = matOil(s, m.oil); }
  return s;
}// one entry keeps dispatch to a single branch
fn matCAny(id: u32, m: MatIn) -> Surf { if (id == MAT_rope) { return matClothRope(id, m); } return matClothS(id, m); }
`,
};
