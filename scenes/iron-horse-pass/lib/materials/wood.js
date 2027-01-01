//
import { STRAIGHT, RAIL_GAUGE } from '../../layout.js';

const fx = (x) => (+x).toFixed(5);

//
//
//
const HOST = `var<private> matTHost: vec4f; var<private> matTHost2: vec4f; var<private> matTMove: vec4f; var<private> matTOpen: f32 = 1.0; // scales ambient openness under a host
// Call before shading a piece that moves through the world. grp (0..1) lets the boards of one body share broad weathering; 0 = none.
fn matWoodMoving(grp: f32) { matTMove = vec4f(1.0, select(vec3f(0.0), fract(vec3f(0.754, 0.569, 0.371) * (grp * 97.0 + 1.0)) * 40.0 + 1.0, grp > 0.0)); }
// Site weathering of a fixed member, e.g. from a simulated atlas. flags: 1 round member, 2 tie (track centre at q.x = tieAt).
fn matWoodSite(dose: f32, grime: f32, rot: f32, moss: f32, creo: f32, tieAt: f32, flags: f32) { matTHost = vec4f(1.0, dose, grime, tieAt); matTHost2 = vec4f(rot, moss, creo, flags); }
`;
const shared =
  HOST +
  /*wgsl*/ `
// signed detail about -1..1; size = feature size in metres. x..z three octaves of the volume, filtered by footprint
fn matTNz(q: vec3f, size: vec3f, px: f32) -> vec3f {
  let s = min(size.x, min(size.y, size.z));
  let k = saturate(vec3f(s, s * 0.5, s * 0.25) / px * 0.6 - 0.4);
  let a = noise3(q / (size * 4.0));
  return clamp((a.xyz - 0.5) * vec3f(3.6, 3.2, 2.8), vec3f(-1.0), vec3f(1.0)) * k;
}
fn matTN1(q: vec3f, size: f32, px: f32) -> f32 { let a = matTNz(q, vec3f(size), px); return a.x * 0.65 + a.y * 0.45 + a.z * 0.3; }
fn matTV1(x: f32, s: f32) -> f32 { let i = floor(x); let f = x - i; return mix(matH2(vec2f(i, s)), matH2(vec2f(i + 1.0, s)), f * f * (3.0 - 2.0 * f)); }
fn matTSeed(seed: f32) -> u32 { return matU(u32(round(saturate(seed) * 1023.0)) * 2654435761u + 977u); }
fn matTR(h: u32, k: u32) -> vec3f { let v = matU(h + k * 0x9E3779B9u); return vec3f(f32(v & 1023u), f32((v >> 10u) & 1023u), f32((v >> 20u) & 1023u)) / 1023.0; }
// coverage of a thin crack of full width w; keeps some presence beyond true coverage so checks read from afar
fn matTCrack(d: f32, w: f32, px: f32, keep: f32) -> f32 {
  if (w <= 1e-5) { return 0.0; }
  let ww = max(w, px); return saturate((ww * 0.5 - abs(d)) / px + 0.5) * min(1.0, w * keep / ww);
}
// without a frame: grain runs vertically on steep faces and along the long horizontal run on tops
fn matTFrame(m0: MatIn, vert: bool) -> MatIn {
  var m = m0;
  if (m.framed < 0.5) {
    var a = vec3f(1, 0, 0); var b = vec3f(0, 1, 0);
    if (vert && abs(m.n.y) < 0.7) { a = vec3f(0, 1, 0); b = vec3f(1, 0, 0); }
    let c = cross(a, b);
    m.ax = a; m.ay = b; m.q = vec3f(dot(m.p, a), dot(m.p, b), dot(m.p, c)); m.qn = vec3f(dot(m.n, a), dot(m.n, b), dot(m.n, c));
  }
  return m;
}
fn matTProf(f: f32) -> f32 { return smoothstep(0.45, 0.78, f) * (1.0 - smoothstep(0.86, 1.0, f)); }
// latewood (mean 0.3) and its slope, filtered by rings per pixel
fn matTRing(t: f32, fw: f32) -> vec2f {
  let aa = saturate(1.6 - fw * 2.6); if (aa <= 0.0) { return vec2f(0.3, 0.0); }
  let f = fract(t);
  let e = clamp(fw * 0.5, 0.03, 0.2);
  return vec2f(mix(0.3, matTProf(f), aa), (matTProf(fract(t + e)) - matTProf(fract(t - e))) / (2.0 * e) * aa);
}
// ring count at radius r: yearly width varies, young wood grows faster (monotonic in r)
fn matTYears(r: f32, rw: f32, sd: f32) -> f32 {
  let t = r / rw - 5.0 * (1.0 - exp(-r / 0.05));
  return t + 2.2 * matTV1(t / 7.0, sd) + 0.7 * matTV1(t / 2.3, sd + 5.0) + 3.0 * matTV1(t / 17.0, sd + 9.0);
}
// eccentric, lobed growth
fn matTShape(rd: vec2f, r: f32, k: vec3f) -> f32 {
  let d1 = normalize(k.xy - 0.5 + vec2f(0.01, 0.02));
  let c1 = dot(rd, d1); let s1 = dot(rd, vec2f(-d1.y, d1.x));
  let c2 = c1 * c1 - s1 * s1; let c3 = c1 * (4.0 * c1 * c1 - 3.0);
  return r * (1.0 + 0.14 * c1 + 0.05 * c2 * (k.z - 0.3) * 2.0 + 0.025 * c3 * (fract(k.x * 7.0) - 0.4) * 2.0);
}
// circular saw arcs across an end: (tone, slope)
fn matTSaw(p: vec2f, k: vec3f, px: f32) -> vec3f {
  let a = k.x * 6.2831853; let dir = vec2f(cos(a), sin(a));
  let o = p - dir * (0.45 + 0.3 * k.y); let l = length(o);
  let sp = 0.012 + 0.012 * k.z;
  let kk = saturate(sp / px * 0.5 - 0.6);
  if (kk <= 0.0) { return vec3f(0); }
  let ph = l / sp + 0.8 * matTV1(l / sp * 0.4, 71.0) ;
  let amp = (0.3 + matTV1(ph / 3.0, 17.0)) * kk;
  let w = sin(ph * 6.2831853);
  return vec3f(w * amp, o / l * cos(ph * 6.2831853) * amp);
}
fn matTSun() -> vec3f { return normalize(vec3f(frame.sunDir.x, 0.0, frame.sunDir.z) + vec3f(1e-4, 0, 0)); }
// nearness of a static member to the running line on the straight over the crossing
fn matTTrack(p: vec3f) -> f32 {
  let d = vec2f(${fx(STRAIGHT.dir[0])}, ${fx(STRAIGHT.dir[1])});
  let s = dot(p.xz, d); let lat = abs(dot(p.xz, vec2f(-d.y, d.x))); let below = s * ${fx(STRAIGHT.grade)} - p.y;
  let inS = smoothstep(${fx(STRAIGHT.s0)} - 20.0, ${fx(STRAIGHT.s0)}, s) * (1.0 - smoothstep(${fx(STRAIGHT.s1)}, ${fx(STRAIGHT.s1)} + 20.0, s));
  return inS * (1.0 - smoothstep(1.8, 4.0, lat)) * smoothstep(-0.6, 0.1, below) * (1.0 - smoothstep(0.8, 7.0, below));
}
// finish shared by the three groups
fn matTFinish(s0: Surf, m: MatIn, nz: f32, porous: f32) -> Surf {
  var s = s0; s.albedo = max(s.albedo, vec3f(0.008)); s.f0 = vec3f(0.03);
  if (m.wet > 0.0) { s = matWet(s, m.wet, porous); }
  if (m.soot > 0.0) { s = matSoot(s, saturate(m.soot * (0.75 + 0.4 * m.n.y + 0.5 * nz)) * 0.85); }
  if (m.oil > 0.0) { s = matOil(s, m.oil); }
  return s;
}
`;

export default {
  name: 'wood',
  flatStubs: HOST,
  tiles: {
    //
    //
    fibre: {
      size: [4.0, 1.0],
      depth: 0.003,
      slope: 1.0,
      gen: /*wgsl*/ `
fn matGen(uv: vec2f) -> MatTexel {
  let w = mgF(uv, vec2f(2, 3), 4, 0.5, 3.0);
  let ph = 6.2831853 * uv.x;
  // knots in a sparse staggered grid; grain bends around them
  var knot = 0.0; var push = 0.0;
  let kg = vec2f(5.0, 4.0); let kp = uv * kg; let ki = floor(kp);
  for (var j = -1; j <= 1; j++) {
    let cc = ki + vec2f(f32(j), 0); let kh = matH2v(mgW(cc, kg, 77.0));
    if (kh.z < 0.55) {
      let kc = (cc + vec2f(0.2 + 0.6 * kh.x, 0.25 + 0.5 * kh.y)) / kg;
      let kr = 0.008 + 0.016 * fract(kh.x * 9.1) * fract(kh.x * 9.1);
      let d = (uv - kc) * mgSize; let el = 1.1 + 0.8 * fract(kh.y * 5.3);
      let e = length(d / vec2f(el, 1.0)) / kr;
      knot = max(knot, (1.0 - smoothstep(0.85, 1.05, e)) * (0.7 + 0.2 * sin(e * 12.0)) + (1.0 - smoothstep(1.0, 1.3, e)) * step(1.0, e) * 0.5);
      push += sign(d.y) * exp(-pow(d.x / (kr * 6.0), 2.0) - pow(d.y / (kr * 2.5), 2.0)) * kr * 1.2 * smoothstep(0.0, kr, abs(d.y));
    }
  }
  let which = floor(uv.y * 2.0);
  let y = (uv.y * 2.0 - which - 0.5) * 0.5 + 0.012 * sin(ph + w) - push;
  let depth = 0.12 + 0.025 * sin(ph) + 0.008 * sin(ph * 3.0 + 1.0);
  let rr = select(length(vec2f(y, depth)), 0.6 + y * 0.9 + 0.01 * sin(ph), which > 0.5) + w * 0.006;
  let t = rr / 0.005 + 1.6 * sin(rr * 60.0) + 0.8 * sin(rr * 143.0) + 0.6 * mgG(vec2f(rr * 2.0, 0.3), vec2f(40, 2), 5.0);
  let rid = matH1(t + 7.0); let f = fract(t);
  let late = smoothstep(0.45 + 0.25 * rid, 0.85, f) * (1.0 - smoothstep(0.92, 1.0, f)) * (0.4 + 0.8 * rid);
  let p = uv + vec2f(0.0, w * 0.012 - push * 0.7);
  let mot = mgF(p, vec2f(4, 4), 5, 0.5, 31.0);
  let streak = mgF(p, vec2f(4, 28), 5, 0.5, 61.0);
  let coarse = mgF(uv + vec2f(0.0, w * 0.02), vec2f(2, 12), 3, 0.55, 91.0);
  let f1 = mgF(p, vec2f(10, 180), 2, 0.5, 11.0) + 0.5 * mgG(p, vec2f(24, 320), 21.0);
  var ck = 0.0;
  for (var i = 0; i < 2; i++) {
    let lanes = select(36.0, 60.0, i == 1); let segs = select(3.0, 8.0, i == 1);
    let ly = (p.y + f1 * 0.001) * lanes; let lane = floor(ly);
    let o = matH2(mgW(vec2f(1, lane), vec2f(4, lanes), 5.0 + f32(i)));
    let lx = p.x * segs + o * 3.0; let cell = mgW(vec2f(floor(lx), lane), vec2f(segs, lanes), 7.0 + f32(i));
    let h = matH2v(cell); let tt = fract(lx) - 0.03 - h.x * 0.3; let len = 0.25 + h.y * 0.42;
    let prof = pow(max(sin(saturate(tt / len) * 3.14159), 0.0), 0.6) * step(0.2, h.z);
    let d = abs(fract(ly) - 0.3 - 0.4 * fract(h.z * 7.7)) / lanes;
    let wid = (0.0012 + 0.003 * fract(h.x * 5.3)) * prof * select(1.0, 0.5, i == 1);
    ck = max(ck, (1.0 - smoothstep(wid * 0.3, wid + 0.001, d)) * step(1e-4, wid));
  }
  let h = 0.5 + 0.17 * late + 0.25 * f1 + 0.35 * streak - 0.45 * ck + 0.08 * knot;
  let mottle = mot * 0.8 + streak * 1.6;
  let c = max(0.3, (1.0 + mottle * 0.8 + f1 * 0.45) * (1.08 - 0.32 * late * (0.75 + mot)));
  return MatTexel(vec3f(0.96 + clamp(coarse * 2.6 + streak * 1.2, -0.95, 1.5), c * 0.95, 1.0 - 0.8 * saturate(knot)), saturate(h), ck);
}`,
    },
    //
    bark: {
      size: [2.4, 0.8],
      depth: 0.014,
      slope: 2.0,
      gen: /*wgsl*/ `
fn matGen(uv: vec2f) -> MatTexel {
  let w = vec2f(mgF(uv, vec2f(4, 3), 4, 0.5, 1.0), mgF(uv, vec2f(6, 4), 4, 0.5, 9.0));
  let p = uv + w * vec2f(0.03, 0.035);
  let a = mgC(p, vec2f(7, 24), 0.9, 2.0);
  let b = mgC(p + w.yx * 0.01, vec2f(28, 44), 1.0, 4.0);
  // long sinuous furrows
  let r = abs(mgG(p, vec2f(3, 16), 50.0) + 0.25 * mgG(p, vec2f(12, 48), 51.0));
  let fur = 1.0 - smoothstep(0.02, 0.16, r);
  let e1 = 1.0 - smoothstep(0.0, 0.1, a.y - a.x + mgG(p, vec2f(24, 24), 60.0) * 0.08);
  let e2 = 1.0 - smoothstep(0.0, 0.12, b.y - b.x);
  let fine = mgF(uv, vec2f(32, 64), 4, 0.6, 70.0);
  let cav = max(fur, e1 * 0.55);
  let plate = smoothstep(0.0, 0.5, a.y - a.x);
  let h = saturate(0.3 + plate * 0.3 + (a.z - 0.5) * 0.25 + (b.z - 0.5) * 0.2 + fine * 0.25 - cav * 0.45 - e2 * 0.12 + 0.12);
  var c = vec3f(1.12) * (0.8 + 0.4 * a.w) * (0.9 + 0.2 * b.w) * (1.0 + fine * 0.5);
  // freshly exposed inner scales are redder, old outer faces greyer
  c *= mix(vec3f(1.18, 0.93, 0.80), vec3f(0.95, 1.02, 1.08), saturate(h * 1.4 - 0.2));
  c *= 1.0 - 0.6 * cav; c *= 1.0 - 0.25 * e2;
  return MatTexel(c * vec3f(1.0, 1.085, 1.12), h, saturate(cav + e2 * 0.3));
}`,
    },
    char: {
      size: [0.8, 0.8],
      depth: 0.006,
      slope: 1.5,
      gen: /*wgsl*/ `
fn matGen(uv: vec2f) -> MatTexel {
  let w = vec2f(mgF(uv, vec2f(6, 6), 3, 0.5, 5.0), mgF(uv, vec2f(6, 6), 3, 0.5, 15.0));
  let p = uv + w * 0.02;
  // alligator char: rows along the grain cut by close transverse cracks
  let rows = 14.0; let y = p.y * rows; let row = floor(y); let rh = matH2(mgW(vec2f(3, row), vec2f(4, rows), 8.0));
  let cols = 20.0 + 4.0 * floor(rh * 4.0); let x = p.x * cols + rh * 9.0 + 0.25 * sin(fract(p.x * 6.0 + rh) * 6.2831853);
  let id = matH2v(mgW(vec2f(floor(x), row), vec2f(cols, rows), 3.0));
  let d = min(min(fract(x), 1.0 - fract(x)) / cols * 1.2, min(fract(y), 1.0 - fract(y)) / rows) * 0.8;
  var ck = 1.0 - smoothstep(0.0008, 0.004, d);
  let dome = smoothstep(0.0, 0.02, d);
  // second-order cracks, reseeded per block so that they stop at its edges
  let kids = 2.0 + floor(id.x * 2.0);
  let cu = select(fract(y), fract(x), id.y > 0.5) * kids + 0.3 * id.z;
  let ck2 = (1.0 - smoothstep(0.0, 0.07, abs(fract(cu) - 0.5))) * step(0.3, id.z) * 0.8;
  ck = max(ck, ck2 * 0.7);
  let fine = mgF(uv, vec2f(24, 64), 4, 0.6, 20.0);
  let h = saturate(0.25 + dome * 0.45 + (id.x - 0.5) * 0.2 + fine * 0.2 + 0.12 - ck2 * 0.15);
  let ash = smoothstep(0.1, 0.4, mgF(uv, vec2f(4, 4), 4, 0.5, 30.0) + id.y * 0.25);
  let c = (1.02 + (id.z - 0.5) * 0.4 + fine * 0.5 + ash * 1.3) * (1.0 - 0.6 * ck);
  return MatTexel(vec3f(c * 0.87), h, ck);
}`,
    },
  },
  entries: {
    '*': 'matWoodS',
    timber: 'matWoodTimber',
    timberNew: 'matWoodTimber',
    creosote: 'matWoodTimber',
    deck: 'matWoodTimber',
    woodPaint: 'matWoodPaint',
    woodPaintRed: 'matWoodPaint',
    roof: 'matWoodPaint',
    log: 'matWoodLog',
    bark: 'matWoodLog',
    char: 'matWoodLog',
    deadwood: 'matWoodLog',
  },
  wgsl: ({ tex, ref, lean = tex && !ref }) =>
    shared +
    /*wgsl*/ `
// offset along a face per metre of depth below it
fn matTPar(m: MatIn, F: MatFace, d: vec3f) -> vec2f { let dq = matQ(m, d); return -vec2f(dot(dq, F.u), dot(dq, F.v)) / max(abs(dot(dq, m.qn)), 0.25); }
// fibre detail on a face: x tone multiplier-1, yz slope, w fine checks
var<private> matTFx: vec2f;   // coarse strand and knot of the last fibre sample
fn matTFibre(m: MatIn, uv: vec2f, off: vec2f) -> vec4f {
${
  tex
    ? `  let t = matS(MAT_T_wood_fibre, uv + off, m); matTFx = vec2f(t.col.r - 1.0, (1.0 - t.col.b) * 1.25);
  return vec4f(t.col.g - 1.0, t.g, t.aux);`
    : `  let k = saturate(0.012 / m.px * 0.5 - 0.3);
  if (k <= 0.0) { return vec4f(0, 0, 0, 0.04); }
  let a = matN2d((uv + off) * vec2f(5.0, 110.0));
  let b = noise3(vec3f((uv + off) / vec2f(0.5, 0.025), 0.37));
  let kf = saturate(0.003 / m.px - 0.6);
  let ck = (1.0 - smoothstep(0.0, 0.025, abs(b.x - 0.5))) * smoothstep(0.5, 0.6, b.y);
  return vec4f((a.x - 0.5) * 0.5 * k + (b.y - 0.5) * 0.6 * kf, 0.0, a.z * 0.18 * k, mix(0.04, ck, k));`
}
}

// ================================================================== sawn members
// ================================================================== sawn members
// Shared by the live, procedural and reference paths. Side faces take figure, strands, knots and fine checks
// from one tile sample where tiles exist; one deep check per face stays analytic so it reads at 30-70 m.
fn matWoodTimber(id: u32, m0: MatIn) -> Surf {
  let m = matTFrame(m0, true);
  let px = m.px; let framed = m.framed > 0.5; let host = matTHost.x > 0.5;
  let site = !host && matTMove.x < 0.5;
  let isNew = id == MAT_timberNew; let isCre = id == MAT_creosote; let isDeck = id == MAT_deck;
  let rnd = (u32(matTHost2.w) & 1u) != 0u; let isTie = (u32(matTHost2.w) & 2u) != 0u || (isCre && abs(m.q.x - m.ext.w) < 3.0);
  var F = matFace(m);
  let isEnd = framed && F.end > 0.5;
  if (rnd && !isEnd) { let d0 = m.q.yz / max(length(m.q.yz), 1e-4); F = MatFace(vec2f(m.q.x, atan2(d0.y, d0.x) * max(m.ext.x, 0.02)), vec3f(1, 0, 0), vec3f(0, -d0.y, d0.x), 0.0); }
  let H = matTSeed(m.seed);
  let R0 = matTR(H, 1u); let R1 = matTR(H, 2u); let R2 = matTR(H, 3u);
  let fs = dot(F.v, vec3f(0, 1, 2)) * 2.0 + step(0.0, dot(m.qn, cross(F.u, F.v)));
  let sid = f32(H & 4095u) + fs * 4099.0;
  let FR = matH2v(vec2f(sid, 17.0));
  let hw = select(select(m.ext.x, m.ext.y, abs(m.qn.y) > abs(m.qn.z)), 0.0, isEnd || rnd || !framed);
  let up = m.n.y;
  // colours below are authored in final albedo and scaled by any override
  let dflt = select(select(select(MATC_timber, MATC_timberNew, isNew), MATC_creosote, isCre), MATC_deck, isDeck);
  let K = select(vec3f(1.0), m.col / dflt, m.col.g + m.col.r > 0.0) * m.tint;
  let age = saturate(m.age + (R1.x - 0.5) * 0.2);
  let qo = m.q + select(R0 * 31.0, matTMove.yzw + (R0 - 0.5) * 0.15, matTMove.y > 0.0);

  var foff = FR.xy * 5.0;
  if (hw > 0.0 && hw < 0.24) { foff.y = select(0.25, 0.75, FR.y > 0.5) + (FR.z - 0.5) * max(0.46 - hw * 2.0, 0.0); }
  let big = matTNz(qo, vec3f(3.0, 0.3, 0.3), px);
  var fib = vec4f(0.0); var strand = 0.0; var knot = 0.0; var gsolid = vec3f(0.0);
  var chk = 0.0; var halo = 0.0; var shade = 1.0; var cg = 0.0;
  let far = smoothstep(0.015, 0.09, px);
  let ckAmt = select(saturate(0.35 + age), 0.15, isNew) * (1.0 + 0.3 * saturate(up));

  ${ref ? `let pv = matTPar(m, F, normalize(frame.camPos.xyz - m.p)); let pl = matTPar(m, F, frame.sunDir.xyz);` : ''}
  if (!isEnd) {
    ${
      tex && ref
        ? `// grain relief parallax and self shadow from the tile height
    let fov = F.uv + foff; let I = vec2f(0.25, 1.0); let D = matDeriv(m, I);
    var po = vec2f(0.0);
    if (px < 0.006) {
      let dep = 0.004; po = pv * dep * (0.5 - matTap(MAT_T_wood_fibre, fov * I, D, 1.0).h);
      let h0 = matTap(MAT_T_wood_fibre, (fov + po) * I, D, 1.0).h;
      po = pv * dep * (0.5 - mix(h0, 0.5, 0.3));
      let h1 = matTap(MAT_T_wood_fibre, (fov + po - pl * dep * 0.25) * I, D, 1.0).h;
      shade = mix(1.0, 0.55, saturate((h1 - h0 - 0.25) * 3.0));
    }
    fib = matTFibre(m, F.uv + po, foff);`
        : 'fib = matTFibre(m, F.uv, foff);'
    }
    ${
      tex
        ? 'strand = matTFx.x * mix(0.6, 1.5, smoothstep(0.006, 0.035, px)); knot = matTFx.y;'
        : `{
      let mid = matTNz(qo + 7.1, vec3f(1.8, 0.08, 0.08), px);
      strand = (mid.x * 0.75 + mid.y * 0.55 + mid.z * 0.35) * 1.15;
      if (px < 0.015) {
        let rr = length(vec2f(F.uv.y - (round(F.uv.y / 0.5)) * 0.5 - (R1.y - 0.5) * 0.2, 0.12 + F.uv.x * 0.008 * (R1.z - 0.5) + big.x * 0.012));
        let rw = mix(0.004, 0.008, R0.x); let t = matTYears(rr, rw, f32(H & 1023u)); let rg = matTRing(t, px / rw * 0.8);
        fib.x -= (rg.x - 0.3) * 0.35 * (0.5 + matH1(t)); fib.z += rg.y * 0.08;
        let kc = vec2f(0.9, 0.4); let ku = F.uv / kc + vec2f(FR.x, 0.5); let kh = matH2v(floor(ku) + vec2f(sid, 3.0));
        if (kh.z < 0.45) { let kd = (fract(ku) - (vec2f(0.25) + kh.xy * 0.5)) * kc; knot = saturate((0.010 + 0.016 * fract(kh.x * 13.1) - length(kd * vec2f(0.75, 1.0))) / px + 0.5); }
      }
    }`
    }
    chk = fib.w * saturate(ckAmt - 0.1) * 0.8;
    if (px < 0.1) {
      let lane = select(0.2, max(hw * 2.0, 0.2), hw > 0.0 && hw < 0.25);
      let c0 = select(0.0, clamp(dot(vec3f(0, (R1.yz - 0.5) * 0.15), F.v), -0.06, 0.06), framed);
      for (var i = 0; i < ${ref ? 3 : tex ? 1 : 2}; i++) {
        ${!tex && !ref ? 'if (i > 0 && px > 0.02) { break; }' : ''}
        let fi = f32(i); let L2 = lane * select(1.0, 0.5, i > 0);
        let v = (F.uv.y - c0 + fi * lane * 0.37) / L2 + 0.5; let li = floor(v);
        let lh = matU(u32(i32(li) + 65536) * 7919u + u32(sid) + u32(i) * 977u);
        let u = m.q.x / select(3.2, 1.3, i > 0) + f32(lh & 255u) * 0.02;
        let ch = matTR(lh, u32(i32(floor(u)) + 65536));
        if (ch.z < select(0.85, 0.45, i > 0) * ckAmt) {
          let a0 = ch.x * 0.25; let tt = (fract(u) - a0) / (0.35 + 0.6 * ch.y - a0 * 0.5);
          let prof = sqrt(saturate(min(tt, 1.0 - tt) * 5.0));
          let d = (fract(v) - 0.5 - (fract(ch.x * 17.3 + ch.y) - 0.5) * 0.35) * L2 - big.z * 0.015 - big.x * 0.01 - strand * 0.003${ref ? ' - fib.x * 0.006' : ''};
          let wmax = select((0.007 + 0.013 * fract(ch.y * 11.7)) * select(1.0, 0.8, isCre), 0.002 + 0.003 * fract(ch.y * 11.7), i > 0) * (0.6 + 0.6 * age);
          let w = wmax * prof * max(0.4, 1.0 + 0.4 * strand);
          let fade = 1.0 - smoothstep(L2 * 0.25, L2 * 0.5, px);
          var cv = matTCrack(d, w, px, 3.0) * fade;
          ${
            ref
              ? `if (w > px * 1.2 && i == 0 && abs(d) < w * 0.5) {
            // ray into a V groove: depth grows toward the centre line
            let dep = min(w * 2.5, 0.05); let vr = clamp(pv.y, -3.0, 3.0);
            var z = 0.0;
            for (var k = 1; k <= 8; k++) { let zz = dep * f32(k) / 8.0; if (abs(d + vr * zz) > w * 0.5 * (1.0 - zz / dep)) { break; } z = zz; }
            let zf = z / dep;
            let lr = clamp(pl.y, -4.0, 4.0); let hid = abs(d + vr * z - lr * z) > w * 0.5;
            cv *= mix(0.45, 1.0, saturate(zf * 1.6));
            if (hid) { shade = min(shade, 0.25); }
            cg -= sign(d + vr * z) * 1.2 * (1.0 - zf);
          }`
              : ''
          }
          chk = max(chk, cv);
          halo = max(halo, saturate(1.0 - abs(d) / (0.012 + px * 0.8 + wmax * 3.0)) * prof * fade * select(0.8, 0.25, i > 0));
        }
      }
    }
  } else {
    fib.x = big.y * 0.12 + big.z * 0.08;
    if (px < ${ref ? '0.02' : '0.012'}) {
      // end grain: eccentric lobed rings of uneven width, radial checks, saw arcs, wicking grime
      let sec = select(vec2f(0.15), m.ext.xy, m.ext.x > 0.0); let mn = min(sec.x, sec.y);
      let boxed = rnd || ((R2.x < 0.85) && mn > 0.08 && !isDeck);
      var pith = (R1.yz - 0.5) * sec * 1.1 + sign(R2.yz - 0.5) * sec * 0.15;
      if (rnd) { pith *= 0.4; } else if (!boxed) { pith = (R1.yz - 0.5) * sec * 3.0 + sec * vec2f(1.1, 0.3) * sign(R2.z - 0.499); }
      let rel = m.q.yz - pith; let r = max(length(rel), 1e-4); let rd = rel / r;
      let en = matTNz(qo + 2.3, vec3f(0.12), px); let en2 = matTNz(qo + 8.3, vec3f(0.03), px);
      let rr = matTShape(rd, r, R2) + en.x * 0.009 + en.y * 0.003 + en2.x * 0.0008;
      let rw = mix(0.004, 0.008, R0.x); let t = matTYears(rr, rw, f32(H & 1023u)); let rg = matTRing(t, px / rw * 1.3);
      let band = (matTV1(rr * 40.0, f32(H & 1023u)) - 0.5);
      let ang = atan2(rel.y, rel.x) / 6.2831853 * 7.0 + R2.y * 3.0;
      let ch = matH2v(vec2f((floor(ang) + 70.0) % 7.0, sid));
      let d = (fract(ang) - 0.25 - 0.5 * ch.x) / 7.0 * 6.2831853 * r + en.y * 0.006 + en2.y * 0.0015;
      let l0 = select(0.02, 0.15, !boxed); let l1 = l0 + 0.06 + ch.y * select(0.12, 0.3, ch.z > 0.7);
      chk = matTCrack(d, (0.0015 + 0.005 * ch.z) * smoothstep(l0, l1, r) * step(0.45, ch.z) * ckAmt, px, 1.5);
      let sawm = matTSaw(m.q.yz, FR, px) * select(0.8, 1.3, isNew);
      let lv = (rg.x - 0.3) * (0.4 + 1.2 * fract(matH1(t) + R0.z));
      let rimK = select(0.3, smoothstep(0.4, 1.0, max(abs(m.q.y) / sec.x, abs(m.q.z) / sec.y)), m.ext.x > 0.0);
      let dn = matQ(m, vec3f(0, -1, 0));
      let eg = smoothstep(0.0, 0.7, en.x * 0.6 + en.y * 0.4 + rimK * 0.45 + dot(m.q.yz, dn.yz) * 1.5 + (R0.z - 0.5) * 0.4) * select(1.0, 0.3, isNew);
      fib.x = -lv * select(0.4, 0.6, isNew) + band * 0.3 + en.z * 0.1 + en2.x * 0.08 + sawm.x * 0.08 - eg * 0.3;
      gsolid = vec3f(0.0, rd * rg.y / rw * 0.0002 + sawm.yz * 0.12);
    }
  }

  let occ = 1.0 - m.ao;
  var W: f32; var drift = 0.0;
  let ex = 1.0 - exp(-3.5 * age);
  if (host) { drift = clamp((noise3(m.p / 24.0).x - 0.5) * 1.5, -0.5, 0.5); W = ex * (0.42 + 0.75 * matTHost.y) + m.vary + drift * 0.8; }
  else {
    var dose = 0.32 + saturate(dot(m.n, matTSun()) * 0.8) * 0.3 + saturate(up) * 0.25 - smoothstep(-0.1, -0.8, up) * 0.6 - saturate(occ * 2.0) * 0.4;
    if (site) { drift = clamp((noise3(m.p / 24.0).x - 0.5) * 1.5, -0.5, 0.5); }
    W = ex * (0.42 + 0.75 * dose) + m.vary * 0.38 + drift * 0.8;
  }
  let sil = smoothstep(0.1, 0.75, W + (R1.z - 0.5) * 0.3 + strand * 0.2 + fib.x * 0.6 + big.x * 0.15);
  let grain = max(0.4, 1.0 + strand * 0.22 + fib.x + big.y * 0.1) * (1.0 + drift * 0.45);
  var c: vec3f; var rough = 0.88; var relief = 0.5 + sil * 1.2; var oil = 0.0;
  if (isNew) {
    c = vec3f(0.305, 0.222, 0.145) * mix(0.9, 1.1, R0.y) * mix(vec3f(1.04, 0.99, 0.96), vec3f(0.97, 1.0, 1.04), R1.y) * (1.0 + strand * 0.08 + fib.x * 0.6);
    c = mix(c, matSat(c, 0.45) * 0.75, saturate((m.age - 0.2) * 0.5 + m.vary * 0.3 + strand * 0.1) * 0.6);
    relief = 0.4; rough = 0.75;
  } else {
    if (isCre) { c = matTCre(age, sil, R0, grain) ; relief = 1.3; rough = mix(0.74, 0.9, age); }
    else {
      let aged = mix(vec3f(0.112, 0.097, 0.084), vec3f(0.088, 0.078, 0.070), R2.x) * (0.8 + 0.4 * R2.y);
      let silver = mix(vec3f(0.212, 0.212, 0.214), vec3f(0.148, 0.146, 0.144), fract(R0.z * 5.3 + R2.z)) * (0.74 + 0.6 * R0.y * R0.y + 0.06 * R1.y);
      c = mix(aged, silver, sil) * grain * vec3f(1.18, 1.14, 1.09);
      c *= 1.0 - 0.33 * mix(smoothstep(0.1, 0.75, -big.z * 0.4 - strand * 0.7 - fib.x * 1.5 + 0.1), 0.25, far) * sil;
      c = mix(c, c * vec3f(1.5, 1.3, 1.1), saturate(0.4 - age) * 2.0); // younger wood keeps some warmth
      if (host && matTHost2.z > 0.0) { c = mix(c, matTCre(age, sil, R0, grain), matTHost2.z); }
      rough = mix(0.8, 0.93, sil);
    }
  }
  c *= K * mix(vec3f(1.0), vec3f(0.55, 0.53, 0.52), knot);

  // arris chips and foot traffic
  var wear = m.wear; var edge = m.edge * 0.6;
  if (hw > 0.0) { edge = max(edge, 1.0 - smoothstep(0.0, 0.03 + 0.02 * big.z, hw - abs(F.uv.y))); }
  let chip = saturate((strand + big.y * 0.6 - 0.25) * 2.0) * edge * select(0.6, 0.15, isTie);
  if (isDeck && !isEnd) {
    let pw = select(0.3, hw * 0.75, hw > 0.0);
    // ext.z < 0 (opt-in): no worn strip along the axis
    let strip = select(0.0, 1.0 - smoothstep(pw * 0.3, pw, abs(F.uv.y) + strand * pw * 0.25), framed && m.ext.z >= 0.0) * smoothstep(0.6, 0.9, up);
    wear = max(m.wear * 0.3, strip * (0.35 + m.wear * 0.5));
    if (m.ext.w > 0.0) { let pu = F.uv.y / m.ext.w; c *= (0.85 + 0.3 * matH2(vec2f(floor(pu), sid))) * (1.0 - 0.7 * matLine(m, (fract(pu + 0.5) - 0.5) * m.ext.w, 0.008)); }
  } else { wear *= 0.4; }
  wear = saturate(wear * (0.8 + 0.8 * strand + fib.x));
  let wk = saturate(wear + chip);
  if (!isNew && wk > 0.0) { c = mix(c, max(c * 1.15, vec3f(0.15, 0.128, 0.108) * K * (1.0 + strand * 0.15 + fib.x * 0.8)), wk * 0.6); }
  rough = mix(rough, 0.75, wear); relief *= 1.0 - 0.5 * wear;

  // water running down the face
  var run = strand * 0.7 + big.x * 0.5;
  let g2 = -vec2f(matW(m, F.u).y, matW(m, F.v).y); let gl = length(g2);
  let gd = select(vec2f(1, 0), g2 / max(gl, 1e-3), gl > 0.3); let gp = vec2f(-gd.y, gd.x);
  let cross_g = 1.0 - smoothstep(0.8, 0.95, abs(gd.x));
  if (${ref ? 'true' : 'abs(gd.x) < 0.95'} && (m.rust > 0.02 || select(gl > 0.3, matTHost.z > 0.05, host))) {
    let runN = matTNz(vec3f(dot(F.uv, gd), dot(F.uv, gp), FR.z * 20.0), vec3f(1.0, 0.07, 0.07), px); run = mix(run, runN.x * 0.6 + runN.y * 0.5, cross_g);
  }
  if (host) { c = mix(c, c * vec3f(0.5, 0.48, 0.46), 0.8 * smoothstep(0.12, 0.85, matTHost.z * (1.05 + run * 0.6 + strand * 0.3 + fib.x) + fib.x * 0.2)); }
  var iron = select(0.0, m.rust * max(0.15, 1.0 + run * 0.6 + fib.x * 1.2 + strand * 0.3), m.rust > 0.01);
  if (!isEnd && !isNew) {
    c *= 1.0 - select(mix(0.28, 0.15, cross_g), 0.0, host) * smoothstep(0.1, 0.8, run + big.x * 0.3) * saturate(gl * 2.0) * (0.4 + R2.x);
    // invented fastener runs only where the caller has given no structure-driven staining
    if (!host && px < ${ref ? '0.045' : '0.02'}) {
      let cs = vec2f(2.4, 0.5); let cuv = (F.uv + vec2f(0, 0.25)) / cs; let sh = matH2v(floor(cuv) + vec2f(sid, 91.0));
      if (sh.z < 0.12) {
        let dv = F.uv - ((floor(cuv) + 0.5 - vec2f(0, 0.5)) * cs - gd * cs * 0.3 + gp * (sh.x - 0.5) * 0.15 * select(1.0, 0.4, framed));
        let al = dot(dv, gd); let hr = max(0.05, px); let fc = abs(fract(cuv) - 0.5); let cf = 1.0 - smoothstep(0.35, 0.5, max(fc.x, fc.y));
        let st = (1.0 - smoothstep(0.0, 0.025 + max(al, 0.0) * 0.06 + px * 0.5, abs(dot(dv, gp)))) * smoothstep(-0.02, 0.03, al) * (1.0 - smoothstep(0.0, 0.4 + 0.9 * sh.y * abs(gd.x), al)) * select(0.3, 1.0, gl > 0.3);
        iron = max(iron, (st * 0.8 + 0.8 * (1.0 - smoothstep(hr * 0.3, hr * 1.5, length(dv)))) * max(0.2, 1.0 + run * 0.6) * cf);
      }
    }
  }
  if (iron > 0.0) { // blue-black tannin halo around a brown core
    c = mix(c, c * vec3f(0.42, 0.40, 0.42), smoothstep(0.03, 0.5, iron) * 0.75);
    c = mix(c, vec3f(0.105, 0.066, 0.045) * (1.0 + fib.x + strand * 0.2), smoothstep(0.5, 1.1, iron) * 0.6 * select(0.7, 1.0, host));
  }
  // rail seats and drips on ties
  var aoK = 1.0;
  if (isTie && framed && !isEnd) {
    let lat = abs(m.q.x - select(m.ext.w, matTHost.w, host)); let top = 0.4 + 0.6 * smoothstep(-0.2, 0.9, up);
    let seat = abs(lat - ${fx(RAIL_GAUGE / 2 + 0.035)});
    c = mix(c, vec3f(0.105, 0.058, 0.036) * (1.0 + fib.x), (1.0 - smoothstep(0.05, 0.3 + 0.1 * R0.x, seat + strand * 0.06)) * top * 0.6);
    oil = (1.0 - smoothstep(0.1, 0.55, lat + strand * 0.12)) * top * saturate(0.6 + strand * 0.5);
    c *= 1.0 - 0.5 * oil; rough = max(0.75, rough - 0.1 * oil);
    aoK = 1.0 - 0.45 * (1.0 - smoothstep(0.06, 0.14, seat));
  }
  if (isEnd) { c *= 0.85; rough = 0.9; }
  else if (m.ext.z > 0.0 && framed && !host) { c *= 1.0 - 0.25 * (1.0 - smoothstep(0.0, 0.45 + 0.3 * strand, m.ext.z - abs(m.q.x))); }
  // soot, cinder and dirt in joints
  var so = m.soot * (0.85 + 0.5 * saturate(up)) * max(0.2, 1.0 + strand * 0.6 + run * 0.4 + fib.x) * select(1.0, 0.35, isNew);
  if (site && !isNew && !select(m.ext.w < 0.0, m.ext.w < -900.0, isCre)) { so = max(so, matTTrack(m.p) * (0.2 + 0.5 * smoothstep(0.3, 0.9, up)) * max(0.0, 0.8 + big.x * 0.6 + strand * 0.4) * (1.0 - wear * 0.6)); }
  so = saturate(so) * select(0.78, 0.5, isTie);
  c = mix(c, vec3f(0.032, 0.03, 0.029) * (1.0 + fib.x), so);
  if (host) {
    if (matTHost2.x > 0.0) { c = mix(c, vec3f(0.07, 0.05, 0.036) * (1.0 + fib.x * 1.5 + strand * 0.3), smoothstep(0.45, 0.8, matTHost2.x + strand * 0.3 + fib.x)); }
    if (matTHost2.y > 0.05) { let moss = smoothstep(0.45, 0.62, matTHost2.y + strand * 0.3 + big.z * 0.2 + fib.x * 0.6); c = mix(c, mix(vec3f(0.055, 0.065, 0.03), vec3f(0.1, 0.1, 0.045), saturate(0.5 + fib.x * 2.0)), moss * 0.8); relief *= 1.0 - 0.5 * moss; }
    c *= mix(0.55, 1.0, m.ao); shade *= mix(0.6, 1.0, m.ao); aoK *= mix(0.2, 1.0, m.ao) * matTOpen;
  } else { c *= 1.0 - 0.35 * saturate(occ); shade *= 1.0 - 0.5 * saturate(occ - 0.1); aoK *= m.ao; }
  c *= (1.0 - 0.25 * halo) * (1.0 - 0.85 * chk);
  var s = surf(max(c, vec3f(0.01)), clamp(rough + fib.x * 0.1 + 0.08 * so, 0.74, 1.0), 0.0, m.n);
  s.f0 = vec3f(0.022); s.tang = m.ax; s.sky = m.sky; s.shade = shade;
  s.ao = aoK * (1.0 - 0.5 * chk) * (1.0 - 0.1 * halo);
  s.n = matBump(m, select((F.u * fib.y + F.v * (fib.z + cg)) * relief, gsolid, isEnd));
  if (m.wet > 0.0) { s.albedo = matWetCol(s.albedo, m.wet); s.rough = mix(s.rough, 0.74, m.wet); ${ref ? 's = matWet(s, m.wet * 0.6, 0.0);' : ''} }
  if (m.oil > 0.0) { s = matOil(s, m.oil); }
  return s;
}
fn matTCre(age: f32, sil: f32, R: vec3f, grain: f32) -> vec3f {
  let fade = smoothstep(0.05, 0.95, age) * (0.55 + 0.45 * sil);
  return mix(vec3f(0.042, 0.035, 0.030), mix(vec3f(0.098, 0.088, 0.080), vec3f(0.13, 0.128, 0.126), R.z) * (0.75 + 0.5 * R.y), fade) * grain * 1.08;
}

// ================================================================== painted siding and tarred roof
fn matWoodPaint(id: u32, m0: MatIn) -> Surf {
  let m = matTFrame(m0, true);
  var s = matBase(id, m);
  let F = matFace(m); let px = m.px; let q = m.q;
  let isRoof = id == MAT_roof;
  let H = matTSeed(m.seed); let R0 = matTR(H, 5u);
  let sid = f32(H & 4095u);
  let base = matCol(id, m);
  let age = clamp(m.age + m.vary * 0.4, 0.0, 1.2);
  let qo = q + R0 * 40.0;
  let big = matTNz(qo, vec3f(1.6), px);
  let mid = matTNz(qo + 3.3, vec3f(0.7, 0.05, 0.05), px);
  let strand = mid.x * 0.7 + mid.y * 0.5 + mid.z * 0.35;

  // planks
  let drawn = m.ext.x >= 0.0 && F.end < 0.5;
  let pw = select(select(0.135, 0.2, isRoof), m.ext.x, m.ext.x > 0.0);
  var pid = vec3f(0.5); var joint = 0.0; var near = 0.0; var gv = 0.0; var pv = F.uv.y;
  let kl = saturate(pw / px / 3.0 - 0.6);
  if (drawn) {
    let u = F.uv.y / pw + 0.5; let fi = floor(u); let f = fract(u) - 0.5;
    pid = mix(vec3f(0.5), matH2v(vec2f(fi, sid)), kl);
    let de = (0.5 - abs(f)) * pw;
    joint = matTCrack(de, 0.008, px, 1.3);
    joint = mix(0.01 / pw, joint, kl);
    near = (1.0 - smoothstep(0.0, 0.035, de)) * kl;
    gv = -sign(f) * (1.0 - smoothstep(0.0, max(0.012, px), de)) * 0.5 * kl + (pid.z - 0.5) * 0.08;
    pv += pid.x * 7.0;
  } else { pid = mix(vec3f(0.5), matTR(H, 8u) * 0.7, 0.8); pid.z *= 0.8; }
  near = max(near, m.edge * select(0.5, 0.8, !drawn));
  // ext.w 0..1 (opt-in): sounder paint film for sills and trim, which should not wick water like the ends of siding
  let hold = saturate(m.ext.w);
  let fib = matTFibre(m, vec2f(F.uv.x, pv), R0.xy * 4.0);

  let sunSide = saturate(dot(m.n, matTSun()) * 0.8 + 0.3);
  let vert = 1.0 - smoothstep(0.6, 0.9, abs(m.n.y));
  // flow coordinates: down the face
  let dn = matQ(m, vec3f(0, -1, 0));
  var g2 = vec2f(dot(dn, F.u), dot(dn, F.v)); let gl = length(g2); g2 = select(vec2f(1, 0), g2 / max(gl, 1e-3), gl > 0.2);
  let fl = vec2f(dot(F.uv, g2), dot(F.uv, vec2f(-g2.y, g2.x)));
  let rn = matTNz(vec3f(fl, R0.z * 20.0), vec3f(1.8, 0.14, 0.14), px);
  let run = rn.x * 0.75 + rn.y * 0.5 + rn.z * 0.3;
  let hasLow = m.ext.y > 0.0; let hasTop = m.ext.z > 0.0;

  var c: vec3f; var rough = s.rough; var relief = 0.25; var fuzz = 0.0;
  if (isRoof) {
    // tar-soaked roofing: patched, blistered, sun-greyed, heavy soot
    let pa = matTN1(qo + 9.0, 0.25, px);
    c = base * (1.0 + big.x * 0.25 + pa * 0.25 + (pid.x - 0.5) * 0.15 + fib.x * 0.4) * 1.04;
    let blis = smoothstep(0.3, 0.6, pa + big.y * 0.5) * saturate(age * 1.3);
    c = mix(c, vec3f(0.11, 0.105, 0.10) * (1.0 + pa * 0.3), blis * 0.45);
    c = mix(c, vec3f(0.03, 0.029, 0.028), smoothstep(-0.1, 0.7, big.z * 0.8 + run * 0.5 + 0.1) * 0.55 * age);
    rough = 0.85 - 0.15 * saturate(pa); relief = 0.5; fuzz = 0.2;
    c *= 1.0 - 0.45 * joint;
  } else {
    // repaint variation per board: occasional newer board
    let fresh = step(0.94, pid.y);
    var pc = base * (0.9 + 0.2 * pid.x) * mix(0.94, 1.06, R0.x) * (1.0 + fib.x * 0.35 + strand * 0.06 + big.y * 0.08);
    // chalking: sun bleaches the binder, lighter and duller, stronger on some boards
    let chalk = saturate((age - 0.1) * (0.55 + 0.5 * sunSide) * (0.7 + 0.6 * pid.y) + big.x * 0.4 + strand * 0.15) * (1.0 - 0.8 * fresh);
    let chalkC = matSat(pc, 0.72) * 1.18 + vec3f(0.006, 0.005, 0.004);
    c = mix(pc, chalkC, chalk * 0.6) * select(vec3f(1.08, 0.88, 0.82), vec3f(1.1, 0.82, 0.8), id == MAT_woodPaintRed);
    rough = mix(0.62, 0.9, chalk);
    // peeling gathers on a few boards, at board ends low on the body and along arrises
    let lowK = select(0.0, 1.0 - smoothstep(0.0, 0.7, m.ext.y + big.y * 0.15), hasLow) * (1.0 - 0.7 * hold);
    let topK = select(0.0, 1.0 - smoothstep(0.0, 0.25, m.ext.z), hasTop);
    let bad = smoothstep(0.72, 0.95, pid.z) * 0.75;
    let seg = noise3(vec3f(F.uv.x / 3.0 + pid.x * 9.0, pv / 0.4, 0.71)).x;
    let segk = (seg - 0.5) * 3.0 * kl * (1.0 - 0.5 * hold);
    let free = select(smoothstep(0.45, 1.0, big.x + big.z * 0.5) * 0.45, lowK * 0.7 + topK * 0.3, hasLow);
    var flk = 0.0;
    if (px < 0.02) { flk = matTN1(vec3f(F.uv.x * 0.35, pv, 3.0 + pid.y * 9.0), 0.035, px * 0.7); }
    let pf = bad * (0.55 + 0.6 * segk) + free + near * 0.4 + m.wear * 0.9 + flk * 0.55 + strand * 0.22 + fib.x * 0.7 + big.x * 0.12 - fresh;
    let th = 1.32 - age * 0.85 + hold * 0.3;
    let soft = 0.03 + px * 5.0;
    var peel = smoothstep(th - soft, th + soft, pf) * saturate(age * 4.0 + m.wear);
    peel = mix(peel, saturate(age * 0.25 - 0.07), saturate(px / 0.1 - 0.3));
    let lip = saturate(1.0 - abs(pf - th) / 0.06) * matLod(m, 0.01);
    let wood = mix(pc, vec3f(0.14, 0.125, 0.11), 0.85) * (1.0 + strand * 0.25 + fib.x * 1.1) * (0.85 + 0.3 * pid.y);
    c = mix(c, wood, peel) * (1.0 - 0.3 * lip);
    rough = mix(rough, 0.9, peel); relief = mix(0.3, 1.0, peel);
    c *= 1.0 - 0.55 * joint;
    // grime from above
    var fromTop = 0.55 + big.z * 0.4;
    if (hasTop) { fromTop = exp(-m.ext.z / (0.7 + 1.0 * (run * 0.6 + 0.6))) * 1.8 + 0.2; }
    let grime = saturate(smoothstep(-0.1, 0.9, run + 0.1) * fromTop) * vert * (0.4 + age);
    c = mix(c, vec3f(0.04, 0.036, 0.033), grime * 0.6);
    // road dust and brake dust low on the side
    let nzl = matTN1(qo + 1.7, 0.4, px);
    var dl = select(smoothstep(0.0, 0.9, big.y + 0.1) * 0.25, 1.0 - smoothstep(0.0, 1.1 + nzl * 0.4, m.ext.y), hasLow);
    dl = saturate(dl * (0.7 + nzl * 0.5 + strand * 0.2)) * vert + saturate(m.n.y) * 0.25;
    c = mix(c, vec3f(0.15, 0.125, 0.10), dl * 0.4 * (0.5 + age * 0.8));
    fuzz = dl * 0.4 + chalk * 0.12;
  }
  c = mix(c, matRustC(0.45), saturate(m.rust * (0.7 + run)) * 0.6);
  s.albedo = c; s.rough = rough; s.fuzz = fuzz; s.ao = m.ao * (1.0 - 0.6 * joint);
  s.n = matFaceN(m, F, fib.yz * relief * 0.8 + vec2f(0, gv));
  return matTFinish(s, m, run + big.x * 0.5, 0.5);
}

// ================================================================== logs, bark, char, deadwood
fn matTBark(m: MatIn, uv: vec2f, sc: f32, isChar: bool) -> MatS {
${
  tex
    ? `  if (isChar) { return matS(MAT_T_wood_char, uv * sc, m); }
  return matS(MAT_T_wood_bark, uv * sc, m);`
    : `  if (isChar) {
    let k = saturate(0.03 / m.px * 0.5 - 0.4);
    if (k <= 0.0) { return MatS(vec3f(1), 0.5, vec2f(0), 0.3, 0.1); }
    let cl = matCell(uv / 0.04 + matTNz(vec3f(uv, 1.0), vec3f(0.1), m.px).xy * 0.3, 0.6);
    let ck = 1.0 - smoothstep(0.0, 0.15 + m.px / 0.04, cl.y - cl.x);
    return MatS(vec3f(mix(1.0, (1.2 + 0.5 * (cl.z - 0.5)) * (1.0 - 0.6 * ck), k)), 1.0 - ck, vec2f(0), mix(0.3, ck, k), 0.1);
  }
  let k = saturate(0.08 / m.px * 0.5 - 0.4);
  if (k <= 0.0) { return MatS(vec3f(1), 0.5, vec2f(0), 0.3, 0.2); }
  let u1 = vec2f(0.4, 0.06);
  let wp = matTNz(vec3f(uv, 2.0), vec3f(0.8, 0.5, 0.5), m.px).xy;
  let cl = matCell(uv / u1 + wp * 0.35, 0.85);
  let fwv = m.px / 0.07;
  let ck = 1.0 - smoothstep(0.02, 0.18 + m.px / 0.06, cl.y - cl.x);
  let a = matN2d(uv / vec2f(0.12, 0.04) + wp);
  let col = (1.25 + 0.4 * (cl.z - 0.5) + (a.x - 0.5) * 0.6) * (1.0 - 0.55 * ck);
  let hue = mix(vec3f(0.97, 1.01, 1.05), vec3f(1.12, 0.95, 0.86), saturate(ck * 2.0));
  return MatS(mix(vec3f(1), col * hue, k), mix(0.5, 1.0 - ck, k), (a.yz * vec2f(0.05, 0.3)) * k, mix(0.3, ck, k), 0.2);`
}
}

fn matWoodLog(id: u32, m0: MatIn) -> Surf {
  let m = matTFrame(m0, true);
  var s = matBase(id, m);
  let px = m.px; let q = m.q; let framed = m.framed > 0.5;
  let H = matTSeed(m.seed); let R0 = matTR(H, 11u); let R1 = matTR(H, 12u);
  let sid = f32(H & 4095u);
  let base = matCol(id, m);
  let F = matFace(m);
  let isEnd = framed && abs(m.qn.x) > 0.7;
  let isLog = id == MAT_log; let isChar = id == MAT_char; let isDead = id == MAT_deadwood;
  // noise without regard to rotation about the axis: long in x only
  let qo = q + R0 * 37.0;
  let big = matTNz(qo, vec3f(1.5, 0.4, 0.4), px);
  var c = base; var rough = s.rough; var ao = 1.0; var g3 = vec3f(0.0);

  if (isEnd) {
    let rel = q.yz - (R1.xy - 0.5) * select(0.07, m.ext.x * 0.35, m.ext.x > 0.0); let r = max(length(rel), 1e-4); let rd = rel / r;
    let ang = atan2(rel.y, rel.x);
    var R = m.ext.x;
    if (R <= 0.0) { R = 0.22; }
    let known = m.ext.x > 0.0;
    let en = matTNz(q * 1.0 + R0 * 9.0, vec3f(0.08), px);
    let en2 = matTNz(q + R1 * 9.0, vec3f(0.22), px);
    let rr = matTShape(rd, r, vec3f(R1.z, R0.xy)) + en.x * 0.004 + en2.x * 0.012;
    let rw = mix(0.004, 0.007, R1.z);
    var late = 0.0; var rg = vec2f(0.3, 0.0);
    if (px / rw < 0.5) { let t = matTYears(rr, rw, sid); rg = matTRing(t, px / rw * 1.3); late = (rg.x - 0.3) * (0.4 + 1.2 * matH1(t)); }
    let band = (matTV1(rr * 45.0, sid) - 0.5) * matLod(m, 0.04);
    // sapwood band just inside the bark
    let heartR = select(0.13 + 0.05 * R1.x, R * (0.65 + 0.12 * R1.x), known);
    let sap = smoothstep(heartR - 0.01, heartR + 0.012, rr + en.y * 0.006);
    let sawm = matTSaw(q.yz, R0.zyx, px); let saw = sawm.x;
    let ca = ang / 6.2831853 * 5.0 + R1.y * 5.0; let ch = matH2v(vec2f((floor(ca) + 50.0) % 5.0, sid));
    let cd = (fract(ca) - 0.3 - 0.4 * ch.x) / 5.0 * 6.2831853 * r;
    let cl = 0.04 + ch.y * 0.15;
    var chk = matTCrack(cd + en.y * 0.006, 0.004 * smoothstep(0.0, 0.03, r) * (1.0 - smoothstep(cl * 0.4, cl, r)) * step(0.4, ch.z), px, 1.5) ;
    let gain = (1.0 + band * 0.3 + en.x * 0.06 + en2.y * 0.08 + saw * 0.06);
    if (isLog) {
      let heart = vec3f(0.40, 0.27, 0.17); let sapC = vec3f(0.52, 0.41, 0.28);
      c = mix(heart, sapC, sap) * gain * m.tint * mix(0.9, 1.08, R0.x);
      c *= pow(vec3f(max(1.0 - late * 0.6, 0.3)), vec3f(0.8, 1.1, 1.4));
      c = mix(c, matSat(c, 0.4) * 0.7, saturate(m.age - 0.6 + m.vary * 0.5));
      if (known) { c = mix(c, base * 0.7, smoothstep(R - 0.02, R - 0.012, r + en.x * 0.003)); }
      c = mix(c, c * vec3f(0.6, 0.56, 0.52), smoothstep(0.1, 0.8, en2.z * 0.7 + en.y * 0.4 + select(0.0, r / R - 0.6, known) + (R1.x - 0.5) * 0.5));
      chk *= 0.8; rough = 0.8;
    } else {
      c = base * select(0.8, 0.85, isDead) * gain * (1.0 - late * 0.4) * mix(1.0, 1.12, sap * select(1.0, 0.0, isChar));
      rough = 0.88;
    }
    c *= (1.0 - 0.8 * chk) * (0.7 + 0.3 * smoothstep(0.003, 0.008, r));
    g3 = vec3f(0, sawm.yz * 0.1 + rd * rg.y / rw * 0.0001);
  } else {
    // cylindrical unwrap with a whole number of repeats around
    var uv = F.uv; var tv = F.v; var sc = 1.0;
    let r = length(q.yz);
    if (framed && r > 0.02) {
      let rd = q.yz / r; let ang = atan2(rd.y, rd.x) / 6.2831853;
      let per = 0.8; let circ = 6.2831853 * select(r, m.ext.x, m.ext.x > 0.0); let nrep = max(1.0, round(circ / per));
      sc = nrep * per / circ;
      uv = vec2f(q.x, ang * circ); tv = vec3f(0, -rd.y, rd.x);
    }
    uv += R0.xy * 3.0;
    let st = matTNz(qo + 5.0, vec3f(1.0, 0.06, 0.06), px); let strand = st.x * 0.7 + st.y * 0.5 + st.z * 0.3;
    if (isDead) {
      let fibu = matTFibre(m, uv * sc, R0.xy * 3.0);
      let twist = matTNz(qo + vec3f(0, sin(q.x * 0.5) * 0.1, 0), vec3f(2.0, 0.12, 0.12), px);
      let crack = mix((1.0 - smoothstep(0.0, 0.08 + px * 4.0, abs(twist.x + twist.y * 0.15))) * smoothstep(-0.2, 0.4, big.y + 0.2), 0.06, smoothstep(0.01, 0.05, px));
      c = base * mix(0.85, 1.12, R0.x) * (1.0 + strand * 0.22 + fibu.x * 0.8 + big.x * 0.1) * 1.05;
      c *= 1.0 - 0.7 * crack;
      ao = 1.0 - 0.5 * crack;
      g3 = (tv * (fibu.z + strand * 0.1));
    } else {
      let B = matTBark(m, uv, sc, isChar);
      let cav = B.aux;
      c = base * B.col * mix(0.85, 1.15, R0.x) * (1.0 + big.x * 0.15) * mix(vec3f(1.05, 0.99, 0.95), vec3f(0.96, 1.0, 1.04), R1.x);
      var bm = 1.0;
      if (isChar) { rough = 0.75 + 0.2 * cav; }
      else {
        // grey weathering and a little lichen on old standing bark
        let wth = saturate((m.age - 0.2) * select(1.2, 0.6, isLog) + big.y * 0.3);
        c = mix(c, matSat(c, 0.55), wth * 0.6);
        if (!isLog) {
          let li = smoothstep(0.75, 0.95, matTN1(qo, 0.12, px) + big.z * 0.5 + (m.age - 0.6)) * (1.0 - cav);
          c = mix(c, MATP_lichen * m.tint, li * 0.6);
        }
        // chain and skid scuffs tear the bark off along the length
        let scn = matTNz(qo + 11.0, vec3f(3.0, 0.2, 0.2), px);
        var fld = scn.x * 0.9 + scn.y * 0.35 + strand * 0.3 + (0.3 - cav) * 0.3;
        var amt = select(0.0, 0.28, isLog) + m.wear + m.vary * 0.3;
        // girth scuffs where chains bite
        if (isLog) { let gu = q.x / 3.5 + R1.y; let gdist = abs(fract(gu) - 0.5) * 3.5; fld += (1.0 - smoothstep(0.03, 0.12 + big.x * 0.05, gdist)) * 0.5 * step(0.4, R1.z); }
        let th = 1.2 - amt;
        let sf = 0.04 + px * 5.0;
        let scuff = smoothstep(th - sf, th + sf, fld);
        let rim = smoothstep(th - 0.15, th, fld) * (1.0 - scuff);
        let innerC = vec3f(0.30, 0.17, 0.10);
        let bare = mix(vec3f(0.36, 0.26, 0.17), vec3f(0.24, 0.20, 0.16), saturate(m.age - 0.3)) * (1.0 + strand * 0.2) * m.tint;
        c = mix(c, innerC * 0.7 * m.tint, rim * 0.6);
        c = mix(c, bare, scuff * 0.9);
        bm = 1.0 - 0.8 * scuff; rough = mix(0.92, 0.75, scuff);
      }
      ao = 1.0 - 0.4 * cav * bm;
      g3 = (vec3f(B.g.x, 0, 0) + tv * B.g.y) * bm;
    }
  }
  s.albedo = c; s.rough = rough; s.ao = m.ao * ao; s.n = matBump(m, g3);
  s.albedo = mix(s.albedo, matRustC(0.4), saturate(m.rust * (0.6 + big.x)) * 0.5);
  return matTFinish(s, m, big.x, 0.9);
}

fn matWoodS(id: u32, m: MatIn) -> Surf {
  if (id >= MAT_log) { return matWoodLog(id, m); }
  if (id >= MAT_woodPaint) { return matWoodPaint(id, m); }
  return matWoodTimber(id, m);
}
`,
};
