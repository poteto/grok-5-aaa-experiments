//
import { STRAIGHT } from '../../layout.js';
const fx = (x) => (+x).toFixed(5);
//
const HOST = `var<private> matKHost: vec4f;
fn matStoneSite(damp: f32, seep: f32) { matKHost = vec4f(1.0, damp, seep, 0.0); }
`;
export default {
  name: 'stone',
  flatStubs: HOST,
  tiles: {
    //
    face: {
      size: 1.2,
      depth: 0.06,
      slope: 1.5,
      gen: /*wgsl*/ `
fn matKFacet(uv: vec2f, f: f32, sd: f32) -> vec2f {
  // lowest of tilted planes gives sharp-edged planar facets
  let p = uv * f; let i = floor(p); let t = p - i; var a = 9.0; var b = 9.0; var id = 0.0;
  for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec2f(f32(x), f32(y)); let h = matH2v(mgW(i + o, vec2f(f), sd));
    let d = t - (o + 0.5 + (h.xy - 0.5) * 0.8);
    let sl = (fract(h.zx * vec2f(7.13, 3.71)) - 0.5) * 1.4;
    let v = dot(d, sl) + length(d) * 1.1 + h.z * 0.4;
    if (v < a) { b = a; a = v; } else if (v < b) { b = v; } } }
  return vec2f(a, b - a);
}
fn matGen(uv: vec2f) -> MatTexel {
  let w = vec2f(mgF(uv, vec2f(4, 4), 3, 0.5, 1.0), mgF(uv, vec2f(4, 4), 3, 0.5, 8.0));
  let p = uv + w * 0.025;
  let A = matKFacet(p, 4.0, 2.0); let B = matKFacet(p + 0.3, 11.0, 4.0); let C = matKFacet(p + 0.6, 29.0, 6.0);
  let fine = mgF(uv, vec2f(32, 32), 5, 0.65, 20.0);
  let broad = mgF(uv, vec2f(3, 3), 4, 0.5, 30.0);
  let sp = mgC(uv, vec2f(160, 160), 1.0, 9.0);
  let pit = smoothstep(0.55, 0.8, mgN(uv, vec2f(90, 90), 12.0) * 0.6 + mgN(uv, vec2f(20, 20), 13.0) * 0.5);
  let h = 0.6 - (A.x - 0.45) * 0.45 - (B.x - 0.45) * 0.25 - (C.x - 0.45) * 0.12 + fine * 0.12 - pit * 0.06;
  let bed = sin((uv.y * 6.0 + uv.x * 1.0 + broad * 0.8) * 6.2831853) * 0.5;
  let speck = (sp.z - 0.5) * 0.18 - step(0.9, sp.w) * 0.25 + step(0.93, sp.z) * 0.2;
  let cav = saturate(0.5 - (h - 0.5) * 2.2 + pit * 0.3);
  let crk = (1.0 - smoothstep(0.0, 0.01, A.y)) * smoothstep(0.05, 0.25, broad);
  var c = vec3f(1.0 + fine * 0.4 + broad * 0.3 + bed * 0.05 + speck - (cav - 0.5) * 0.4 - crk * 0.25);
  c *= mix(vec3f(0.98, 1.0, 1.02), vec3f(1.04, 1.0, 0.95), saturate(broad * 2.0 + 0.3));
  return MatTexel(max(c, vec3f(0.2)) * 1.04, saturate(h - crk * 0.15), max(cav, crk * 0.8));
}`,
    },
  },
  entries: { '*': 'matStoneS' },
  wgsl: ({ tex, ref, lean = tex && !ref }) =>
    HOST +
    /*wgsl*/ `
// soot settling on masonry beside and below the line on the crossing straight (z = distance below rail)
fn matKTrack(p: vec3f) -> f32 {
  let d = vec2f(${fx(STRAIGHT.dir[0])}, ${fx(STRAIGHT.dir[1])});
  let s = dot(p.xz, d); let lat = abs(dot(p.xz, vec2f(-d.y, d.x))); let below = s * ${fx(STRAIGHT.grade)} - p.y;
  let inS = smoothstep(${fx(STRAIGHT.s0)} - 20.0, ${fx(STRAIGHT.s0)}, s) * (1.0 - smoothstep(${fx(STRAIGHT.s1)}, ${fx(STRAIGHT.s1)} + 20.0, s));
  return inS * (1.0 - smoothstep(3.0, 7.0, lat)) * smoothstep(-0.5, 0.5, below) * (1.0 - smoothstep(3.0, 16.0, below));
}

fn matKNz(q: vec3f, size: vec3f, px: f32) -> vec3f {
  let s = min(size.x, min(size.y, size.z));
  let k = saturate(vec3f(s, s * 0.5, s * 0.25) / px * 0.6 - 0.4);
  let a = noise3(q / (size * 4.0));
  return clamp((a.xyz - 0.5) * vec3f(3.6, 3.2, 2.8), vec3f(-1.0), vec3f(1.0)) * k;
}
fn matKNz1(q: vec3f, size: f32, px: f32) -> f32 { let a = matKNz(q, vec3f(size), px); return a.x * 0.65 + a.y * 0.45 + a.z * 0.3; }

// rock face detail. sc scales the pattern
fn matKFace(m: MatIn, uv: vec2f) -> MatS {
${
  tex
    ? ref
      ? `  return matSHex(MAT_T_stone_face, uv, m);`
      : `  return matS(MAT_T_stone_face, uv, m);`
    : `  let k = saturate(0.1 / m.px * 0.5 - 0.4);
  if (k <= 0.0) { return MatS(vec3f(1), 0.5, vec2f(0), 0.5, 0.1); }
  let a = matN2d(matRot(uv) * vec2f(6.0, 8.0));
  let kb = saturate(0.05 / m.px * 0.5 - 0.4); let kc = saturate(0.012 / m.px - 0.5);
  var fb = vec4f(0.5); if (kb > 0.0) { fb = noise3(vec3f(uv * vec2f(2.6, 3.4) + a.x * 0.05, 0.41)); }
  // sharpened ridges from the volume: slope from the level sets of two channels
  let r1 = (fb.x - 0.5) * 3.0; let r2 = (fb.y - 0.5) * 3.0;
  var sp = 0.0; if (kc > 0.0) { sp = (noise3(vec3f(uv * 13.0, 0.13)).x - 0.5) * 0.7 * kc; }
  let h = 0.5 + ((a.x - 0.5) * 0.5 + r1 * 0.15 * kb - (fb.w - 0.5) * 0.2 * kb) * k;
  let g = a.yz * 0.12 * k + vec2f(clamp(r1 * 2.0, -1.0, 1.0), clamp(r2 * 2.0, -1.0, 1.0)) * 0.07 * kb;
  return MatS(vec3f(1.0 + sp + (h - 0.5) * 0.4), h, g, saturate(0.5 - (h - 0.5) * 2.0), 0.1);`
}
}

struct matKBlk { lo: vec2f, hi: vec2f, r: vec3f };
// jittered partition of one axis: returns (start, end, index)
fn matKPart(x: f32, L: f32, jit: f32, sd: f32) -> vec3f {
  let i = floor(x / L);
  let b0 = (i + (matH2(vec2f(i, sd)) - 0.5) * jit) * L;
  if (x < b0) { let bm = (i - 1.0 + (matH2(vec2f(i - 1.0, sd)) - 0.5) * jit) * L; return vec3f(bm, b0, i - 1.0); }
  let b1 = (i + 1.0 + (matH2(vec2f(i + 1.0, sd)) - 0.5) * jit) * L;
  if (x >= b1) { let bp = (i + 2.0 + (matH2(vec2f(i + 2.0, sd)) - 0.5) * jit) * L; return vec3f(b1, bp, i + 1.0); }
  return vec3f(b0, b1, i);
}
// Coursed rubble. Levels of about two courses; inside each level a run mixes single full-height
// stones, pairs of half-height courses and the odd three-high stack, so beds break along the wall.
fn matKLayout(p: vec2f, H: f32, sd: f32) -> matKBlk {
  let lv = matKPart(p.y, H * 2.0, 0.45, sd + 1.0);
  let lh = lv.y - lv.x;
  let lr = matH2v(vec2f(lv.z, sd + 7.0));
  let bay = H * (2.6 + 1.8 * lr.x);
  let xo = lr.y * 20.0;
  let bx = matKPart(p.x + xo, bay, 0.6, lv.z * 3.0 + sd + 101.0);
  let br = matH2v(vec2f(bx.z, lv.z + sd * 7.0 + 55.0));
  var lo = vec2f(bx.x - xo, lv.x); var hi = vec2f(bx.y - xo, lv.y);
  var r = br;
  let mid = lv.x + lh * (0.44 + 0.12 * lr.z);
  if (br.z < 0.12 * clamp(H * 3.0 / (hi.x - lo.x), 0.4, 1.6)) {
    // riser: one tall stone, sometimes with a flat
    if (br.x < 0.25) { let cut = mix(lo.y, hi.y, 0.25); if (p.y < cut) { hi.y = cut; r = br.yzx; } else { lo.y = cut; } }
  } else {
    // two courses continuing through neighbouring bays; head joints differ per course
    let upper = p.y >= mid;
    if (upper) { lo.y = mid; } else { hi.y = mid; }
    let cid = lv.z * 2.0 + select(0.0, 1.0, upper);
    let segL = H * select(1.5, 2.3, fract(br.y * 3.1 + cid * 0.37) > 0.5);
    let nseg = max(1.0, round((hi.x - lo.x) / segL));
    let wdt = (hi.x - lo.x) / nseg;
    let u = (p.x - lo.x) / wdt;
    let cs = cid * 13.0 + bx.z * 71.0 + sd;
    let k0 = floor(u);
    var a = k0 + select(0.0, (matH2(vec2f(k0, cs)) - 0.5) * 0.6, k0 > 0.0);
    var b = k0 + 1.0 + select(0.0, (matH2(vec2f(k0 + 1.0, cs)) - 0.5) * 0.6, k0 + 1.0 < nseg);
    var k = k0;
    if (u < a) { b = a; k = k0 - 1.0; a = k + select(0.0, (matH2(vec2f(k, cs)) - 0.5) * 0.6, k > 0.0); }
    else if (u >= b) { a = b; k = k0 + 1.0; b = k + 1.0 + select(0.0, (matH2(vec2f(k + 1.0, cs)) - 0.5) * 0.6, k + 1.0 < nseg); }
    let x0 = lo.x; lo.x = x0 + a * wdt; hi.x = x0 + b * wdt;
    r = matH2v(vec2f(k + 17.0, cs));
    if (r.z > 0.9 && (hi.x - lo.x) > H * 1.2) {
      let cut = mix(lo.y, hi.y, 0.4 + 0.2 * r.x);
      if (p.y < cut) { hi.y = cut; r = fract(r.zxy * 3.7); } else { lo.y = cut; r = fract(r * 5.3); }
    }
  }
  return matKBlk(lo, hi, r);
}

fn matStoneS(id: u32, m: MatIn) -> Surf {
  var s = matBase(id, m);
  let px = m.px;
  let F = matFace(m);
  let isM = id == MAT_masonry; let isMo = id == MAT_mortar;
  let seedq = round(saturate(m.seed) * 1023.0);
  let SR = matH2v(vec2f(seedq, 211.0));
  let base = matCol(id, m);
  let up = m.n.y; let vert = 1.0 - smoothstep(0.55, 0.85, abs(up));
  let age = m.age;
  // single blocks weather with their neighbours, in world space
  let world = matKHost.x > 0.5 || (id == MAT_stone && m.ext.w >= 0.0);
  let q = select(m.q + SR * 50.0, m.p, world);
  let big = matKNz(q, vec3f(3.0), px);
  let mid = matKNz(q + 13.0, vec3f(0.5), px);
  let midN = mid.x * 0.65 + mid.y * 0.45 + mid.z * 0.3;

  var r = SR; var joint = 0.0; var e = 1.0; var fromBed = 0.3; var g = vec2f(0.0); var ao = 1.0;
  var tuv = F.uv + SR.xy * 7.0; var kc = 1.0;
  var chip = 0.0; var rel = vec2f(0.0); var flank = 0.0; var jsh = 1.0;
  let H = select(0.42, m.ext.z, m.ext.z > 0.0);
  if (isM) {
    let wob = vec2f(mid.x, big.x * 0.5) * 0.015 * H / 0.42 + mid.yz * 0.003;
    var p = F.uv + wob + vec2f(0.37, 0.11);
    var B = matKLayout(p, H, seedq);
${
  ref
    ? `    { // parallax: where the surface shows joint or bevel, follow the view ray down
      let dm = min(p - B.lo, B.hi - p); let e0 = min(dm.x, dm.y);
      let vq = matQ(m, normalize(frame.camPos.xyz - m.p));
      let sh = -vec2f(dot(vq, F.u), dot(vq, F.v)) / max(abs(dot(vq, m.qn)), 0.3) * 0.025;
      if (e0 < 0.03 && px < 0.03) {
        let dep = 1.0 - smoothstep(0.006, 0.03, e0);
        let p2 = p + sh * dep; let B2 = matKLayout(p2, H, seedq);
        let d2 = min(p2 - B2.lo, B2.hi - p2); let e2 = min(d2.x, d2.y);
        // hitting the side of the next stone shows its flank in shadow
        flank = smoothstep(0.006, 0.02, e2) * dep;
        p = p2; B = B2;
      }
      let lq = matQ(m, frame.sunDir.xyz);
      let ls2 = vec2f(dot(lq, F.u), dot(lq, F.v)) / max(abs(dot(lq, m.qn)), 0.2) * 0.025;
      let p3 = p + ls2; let B3 = matKLayout(p3, H, seedq); let d3 = min(p3 - B3.lo, B3.hi - p3);
      jsh = mix(0.25, 1.0, 1.0 - smoothstep(0.008, 0.03, min(d3.x, d3.y)));
    }`
    : ''
}
    kc = saturate(H / px / 4.0 - 0.5);
    r = mix(vec3f(0.5), B.r, kc);
    let d0 = p - B.lo; let d1 = B.hi - p;
    let dd = min(d0, d1); let sg = select(vec2f(-1.0), vec2f(1.0), d0 < d1); // direction into the block
    e = min(dd.x, dd.y);
    fromBed = d1.y;
    rel = (p - 0.5 * (B.lo + B.hi)) / max(0.5 * (B.hi - B.lo), vec2f(0.05));
    tuv = (p + B.r.xy * 9.0) * (0.8 + 0.5 * B.r.z);
    let fine = ${lean ? 'clamp(mid.z * 1.3, -1.0, 1.0)' : 'matKNz1(q + 3.0, 0.08, px)'};
    // chipped arrises eat into corners and edges
    let corner = length(max(vec2f(0.05) - dd, vec2f(0.0)));
    chip = saturate((midN + fine * 0.8 + big.y * 0.3) * 1.2 - 0.2) * (0.5 + m.wear + age * 0.6);
    let bite = chip * 0.018 + corner * corner * 5.0 * (0.2 + chip);
    let jw = 0.012 + 0.008 * (mid.y * 0.5 + 0.5);
    let ee = e - bite;
    joint = mix(0.06, matLine(m, max(ee, 0.0), jw), kc);
    e = ee;
    let reach = 0.04 + 0.05 * r.y;
    let bev = (1.0 - smoothstep(0.0, max(reach, px), ee)) * kc;
    let b2 = 1.0 - smoothstep(vec2f(0.0), vec2f(max(reach * 1.3, px)), dd);
    g = sg * b2 * (0.5 + chip * 0.5) * kc;
    g += -rel * abs(rel) * 0.35 * kc * (0.4 + r.x);
    ao = mix(0.88, mix(0.65, 1.0, smoothstep(0.0, 0.05, ee)) * (1.0 - 0.5 * joint), kc);
    chip *= (1.0 - smoothstep(0.0, 0.03, ee)) * kc;
  } else if (!isMo) {
    let fine = ${lean ? 'clamp(mid.z * 1.3, -1.0, 1.0)' : 'matKNz1(q + 3.0, 0.08, px)'};
    var ek = m.edge;
    if (m.ext.w > 0.0) { e = m.ext.w; ek = max(ek, 1.0 - smoothstep(0.0, 0.06, e)); }
    chip = saturate((midN + fine + 0.2)) * ek;
    chip = smoothstep(0.2, 0.5, chip + (m.wear) * 0.3);
    ao = select(1.0, mix(0.5, 1.0, smoothstep(0.0, 0.07, e - 0.01)), m.ext.w > 0.0);
  } else {
    joint = 1.0; ao = 0.9;
  }

  let T = matKFace(m, tuv);
  // finish: most blocks rock-faced (pitched), some tooled smooth with chisel furrows
  let tooled = saturate(step(0.88, fract(r.x * 7.31 + r.z * 3.3)) + m.vary) ;
  let tooledK = select(tooled, saturate(max(m.vary, 0.0)) + select(0.0, 1.0 - smoothstep(0.04, 0.06, e + mid.y * 0.01), m.ext.w > 0.0), !isM);
  let tk = saturate(select(tooled, tooledK, !isM) * (1.0 + min(m.vary, 0.0)));
  // drafted margin on pitched blocks
  let margin = select(0.0, (1.0 - smoothstep(0.03, 0.045, e)) * kc * step(0.8, r.y), isM);
  let flatK = max(tk, margin);
  var c = base * (0.72 + 0.6 * r.x * r.x + 0.08 * r.x) * mix(vec3f(0.97, 1.0, 1.04), vec3f(1.04, 1.0, 0.95), fract(r.y * 5.17 + r.x));
  c *= mix(T.col, mix(vec3f(1.0), T.col, 0.7), flatK) * (1.0 + big.x * 0.2 + big.z * 0.06 + midN * 0.07) * select(1.0, mix(0.78, 1.0, smoothstep(0.0, 0.07, e - 0.01)), m.ext.w > 0.0 && !isM);
  // broad value and hue drift over several metres
  let mac = matKNz(q + 77.0, vec3f(9.0, 5.0, 9.0), px);
  c *= (1.0 + mac.x * 0.22) * mix(vec3f(1.0), vec3f(1.05, 0.99, 0.93), saturate(mac.y + 0.2)) * (1.0 - 0.45 * flank);
  let ta = (r.z - 0.5) * 1.5 + 0.8; let td = vec2f(cos(ta), sin(ta));
  let tool = sin(dot(tuv, td) * 420.0 + midN * 2.0) * matLod(m, 0.03) * flatK;
  c *= (1.0 + tool * 0.03 + 0.15 * chip * (1.0 - joint)) * mix(mix(0.88, 1.1, T.h), 1.0, flatK);
  g += (T.g * mix(0.75 - 0.25 * min(m.vary, 0.0), 0.3, flatK) * (0.75 + 0.5 * r.y) + td * tool * 0.06);

  // mortar with sand grit, dirtier in the recess
  var mn = 0.0; ${lean ? 'mn = (T.col.g - 1.0) * 2.0;' : 'if (joint > 0.0) { mn = matKNz1(q + 21.0, 0.02, px); }'}
  let mc = select(MATC_mortar * m.tint * 0.6, base, isMo) * (1.0 + mn * 0.2 + midN * 0.12);
  if (!isMo) { g *= 1.0 - joint; }
  else { g *= 0.25; }
  c = select(mix(c, mc, joint), mc, isMo);
  let cav = max(joint * 0.6 * select(1.0, 0.6, isMo), (T.aux - 0.5) * 0.6 + (1.0 - m.ao));

  // runoff down the wall
  var fl = vec3f(F.uv, dot(m.q, abs(cross(F.u, F.v)))) + SR.yzx * 30.0;
  if (world) { fl = vec3f(dot(m.p.xz, vec2f(0.8, 0.6)), m.p.y, dot(m.p.xz, vec2f(-0.6, 0.8))); }
  ${lean ? 'let rn = matKNz(fl, vec3f(0.4, 5.0, 0.4), px); let rn2 = vec3f(rn.y, rn.z, rn.x) * 0.8;' : 'let rn = matKNz(fl, vec3f(0.3, 5.0, 0.3), px); let rn2 = matKNz(fl + 4.0, vec3f(0.12, 2.0, 0.12), px);'}
  let run = (rn.x * 0.7 + rn.y * 0.4 + rn2.x * 0.4 + rn2.y * 0.2) * ${lean ? '0.8' : '1.0'};
  var topK = 0.8 + big.y * 0.4;
  var wide = ${lean ? 'mac.y' : 'matKNz(fl + 9.0, vec3f(1.3, 8.0, 1.3), px).x'};
  if (m.ext.y > 0.0) { topK = 0.25 + 1.15 * exp(-m.ext.y / (2.0 + 2.5 * (wide + 1.0))); }
  let stain = smoothstep(0.15, 1.0, run * 1.2 + big.z * 0.2 + wide * 0.5) * topK * vert * (0.4 + age);
  c = mix(c, c * vec3f(0.42, 0.41, 0.39), saturate(stain) * 0.85 * (1.0 - m.wear * 0.5));
  // film of soot, dust and algae, uneven over the wall
  c *= mix(0.8, 1.1, smoothstep(-0.7, 0.7, big.y + mac.z * 0.6 + (T.h - 0.5)));
  if (matKHost.z > 0.0) { c = mix(c, c * vec3f(0.36, 0.37, 0.31), saturate(matKHost.z * (1.0 + run)) * 0.9); }

  // lime leached from the beds, hanging below them in places
  let limeCol = big.x * 0.6 + rn.z * 0.3 - big.y * 0.5 + rn.x * -0.3;
  let hang = select(0.5, exp(-fromBed / (0.08 + 0.25 * saturate(rn2.x + 0.4))), isM);
  let lime = smoothstep(0.25, 0.6, limeCol + rn2.y * 0.2) * saturate(hang * 1.5 + joint * 0.3) * vert * (0.3 + age);
  c = mix(c, vec3f(0.34, 0.335, 0.32) * (1.0 + midN * 0.1), saturate(lime) * 0.4);

  // lichen rosettes
  let ln = ${lean ? 'vec3f(T.col.g - 1.0, mid.z * 0.5 + (T.h - 0.5), mid.y) * vec3f(4.0, 2.0, 1.0)' : 'matKNz(q + 41.0, vec3f(0.09), px)'};
  let lf = ln.x * 0.7 + ln.y * 0.4 + ln.z * 0.3 + big.z * 0.45 + midN * 0.2 + saturate(up) * 0.15 - stain * 0.5 + (age - 0.6) * 0.6;
  let ls = 0.06 + px * 4.0;
  var lich = smoothstep(0.85 - ls, 0.85 + ls, lf) * (1.0 - joint * 0.7) * (1.0 - m.wear);
  lich = mix(lich, 0.06, saturate(px / 0.1 - 0.3));
  let lcol = mix(vec3f(0.29, 0.295, 0.26), vec3f(0.30, 0.23, 0.13), smoothstep(0.3, 0.5, big.y + SR.z * 0.3));
  c = mix(c, lcol * (1.0 + ln.y * 0.15), lich * 0.55);

  // moss and soil splash low on the wall, creeping up in joints
  var low = 0.12 + 0.15 * smoothstep(0.2, 0.8, big.x);
  if (m.ext.x > 0.0) { low = 1.0 - smoothstep(0.0, 1.0 + 0.5 * big.x, m.ext.x); }
  low = max(max(low, m.wet * 0.5), max(matKHost.y, matKHost.z * 0.8));
  let shadeK = 1.0 - 0.4 * saturate(dot(m.n, normalize(vec3f(frame.sunDir.x, 0.0, frame.sunDir.z) + vec3f(1e-4, 0, 0))));
  if (m.ext.x > 0.0) { c = mix(c, vec3f(0.085, 0.075, 0.064), low * 0.5); }
  let mf = low * 0.6 * shadeK + cav * 0.3 + midN * 0.35 + ln.x * 0.2 + saturate(up) * 0.1 + (age - 0.6) * 0.4 - m.wear * 0.6;
  let moss = smoothstep(0.58 - ls, 0.7 + ls, mf) * smoothstep(-0.6, -0.2, up);
  c = mix(c, MATC_moss * (0.9 + 0.4 * (ln.y + mid.z * 0.5)) * vec3f(1.05, 0.95, 1.0), moss * 0.7);
  g *= 1.0 - 0.5 * moss;

  if (m.rust > 0.0) { let rk = saturate(m.rust * (0.8 + run)); c = mix(mix(c, c * vec3f(0.5, 0.46, 0.42), rk * 0.6), vec3f(0.11, 0.07, 0.048) * T.col, rk * smoothstep(-0.3, 0.5, run) * 0.45); }
  c *= select(select(vec3f(0.90, 0.94, 1.0), vec3f(1.0, 1.04, 1.11), isM), vec3f(0.98, 0.98, 1.04), isMo);
  s.rough = clamp(s.rough - 0.04 * flatK, 0.8, 1.0);
  var trk = 0.0; if (m.ext.w >= 0.0) { trk = matKTrack(m.p); }
  c = mix(c, vec3f(0.045, 0.043, 0.041), saturate(trk * (0.2 + 0.4 * stain + 0.2 * saturate(up) + 0.25 * cav + 0.2 * wide)) * 0.6);
  s.albedo = max(c, vec3f(0.01));
  s.ao = m.ao * ao * mix(1.0, saturate(0.7 + T.h * 0.6), (1.0 - flatK) * (1.0 - joint));
  s.shade = mix(1.0, jsh, max(joint, flank)) * mix(1.0, clamp(0.75 + T.h * 0.6, 0.8, 1.0), (1.0 - flatK) * (1.0 - joint));
  s.n = matFaceN(m, F, g);
  s.f0 = vec3f(0.028);
  if (m.wet > 0.0 || matKHost.z > 0.0) { let wq = saturate(max(m.wet, matKHost.z * 0.5) * (0.8 + 0.4 * cav + 0.3 * midN)); s.albedo = matWetCol(s.albedo, wq * 0.8); ${ref ? 's = matWet(s, wq, 0.0);' : ''} }
  if (m.soot > 0.0) { s = matSoot(s, saturate(m.soot * (0.7 + 0.5 * cav + 0.4 * run + 0.3 * saturate(up))) * 0.8); }
  if (m.oil > 0.0) { s = matOil(s, m.oil); }
  return s;
}
`,
};
