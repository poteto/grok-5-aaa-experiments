export const SPIRE = {
  k: 1,
  from: 1300,
  size: 1.45,
  dens: 1.2,
  wide: 0.85,
  form: 1.5,
  tone: 0.6,
  gap: 1.1,
  slope: 0,
  spread: 1.1,
  soft: 0.65,
  clump: 1,
};

const W = /* wgsl */ `
fn rpkU(x: u32) -> u32 { var v = x * 747796405u + 2891336453u; v = ((v >> ((v >> 28u) + 4u)) ^ v) * 277803737u; return (v >> 22u) ^ v; }

// Values ride in the card's own varyings, so no extra ones are needed:
// k.x = -1 - instance (marks a redrawn stand), k.y fade, k.z mean self visibility, k.w openness
// uv: offset from the stand's foot, reach of the stand     vw.xyz: mean albedo
// A seed of 2 or more marks a body whose fields carry packed canopy data (valley-3); such bodies are never lone.
fn rpkSeed(I: Inst) -> f32 { if (I.c.x >= 1.5) { return f32((u32(I.c.x) - 2u) & 255u) / 255.0; } return I.c.x; }
fn rpkV(vi: u32, ii: u32, lit: bool) -> IO {
  var o = impV(vi, ii, lit);
  let D = ex_rpeaks_data(0); let D2 = ex_rpeaks_data(2);
  if (D.x <= 0.0) { return o; }
  let Dr = draws[ii]; let I = insts[Dr.i]; let A = archs[u32(I.c.w)];
  let lone = I.c.x < 1.5 && I.e.w > 0.5;
  if (lone || A.e.z < 0.5 || A.e.w < 6.0) { return o; }
  let P = I.a.xyz; let g = I.b.zw;
  let sd = rpkSeed(I);
  let jit = fract(sd * 7.31 + 0.37);
  if (length(P.xz) + (sd - 0.5) * 300.0 < D.y) { return o; }
  if (D2.x > 0.0 && length(g) + (jit - 0.5) * 0.2 < D2.x) { return o; }
  if (jit > D.x) { return o; }
  let toC = frame.camPos.xyz - P; let dist = length(toC); let V = toC / dist;
  if (abs(V.y) > 0.8) { return o; }
  let R = (A.e.w - 1.2) * I.a.w * I.c.z * D2.y;
  let H = 12.75 * I.a.w * D.z;
  let hv = normalize(toC.xz); let rt = vec2f(hv.y, -hv.x);
  let q = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u)) * 2.0 - 1.0;
  // the card leans with the slope across the view, so it covers little empty ground
  let rise = abs(dot(g, hv) - V.y / max(length(V.xz), 0.1)) * R * 1.2 + 2.0;
  let lx = q.x * (R * 1.15 + H * 0.3);
  let off = vec3f(rt.x * lx, dot(g, rt) * lx + mix(-rise - 1.5, rise + H * 1.55, q.y * 0.5 + 0.5), rt.y * lx);
  let Wp = P + off;
  let Vw = normalize(frame.camPos.xyz - Wp);
  o.pos = frame.viewProj * vec4f(Wp + Vw * min(R * 1.1 + 4.0, dist * 0.5), 1.0);
  if (vi >= 4u) { o.pos = vec4f(0.0, 0.0, -2.0, 1.0); }
  o.uv = vec4f(off, R);
  o.k = vec4f(-1.0 - f32(Dr.i), saturate(Dr.fade), 0.5, 0.6);
  if (!lit) { o.vel = staticVelocity(Wp); return o; }
  // mean albedo, self shadow and openness of the baked stand, so tone stays the stand's own
  let lv = iinv(I, V);
  var az = atan2(lv.z, lv.x) / 6.2831853 * NA; az = floor(az - floor(az / NA) * NA);
  let ly = i32(A.e.y);
  var sa = vec4f(0.0); var sb = vec4f(0.0);
  for (var k = 0; k < 8; k++) {
    let c = vec2f(0.2 + 0.2 * f32(k % 4), 0.5 + 0.25 * f32(k / 4));
    let uv = (vec2f(az, 0.0) + c) / vec2f(NA, NE);
    sa += textureSampleLevel(impA, linearSmp, uv, ly, 4.0); sb += textureSampleLevel(impB, linearSmp, uv, ly, 4.0);
  }
  let inv = 1.0 / max(sa.a, 1e-3);
  let mb = min(sb * inv, vec4f(1.0));
  o.k.z = select(0.5, dot(mb.xyz, o.vw.xyz), sa.a > 0.02);
  o.k.w = select(0.6, mb.a, sa.a > 0.02);
  o.vw = vec4f(select(vec3f(0.035, 0.045, 0.048), sa.rgb * inv, sa.a > 0.02), 0.0);
  return o;
}

struct RpkHit { a: f32, lit: f32, occ: f32, tone: f32, up: f32, fl: f32 };
fn rpkF(h: u32) -> vec4f { return vec4f(f32(h & 255u), f32((h >> 8u) & 255u), f32((h >> 16u) & 255u), f32(h >> 24u)) / 255.0; }
// Knots and glades fixed in the world, crossing from stand to stand.
fn rpkField(q: vec2f) -> f32 {
  let w = sin(q.yx * vec2f(0.071, 0.089) + vec2f(0.0, 2.0));
  let a = sin(vec2f(q.x * 0.11, q.y * 0.13 - q.x * 0.05) + w * 1.6);
  return 0.5 + (a.x + a.y) * 0.17 + w.x * w.y * 0.12;
}
// Spires of one stand along the ray through this fragment. Trees stand one to a cell of a jittered lattice
// fixed to the stand; the ray walks its rows from front to back and stops once covered.
fn rpkTrace(i: IO) -> RpkHit {
  var h: RpkHit; h.a = 0.0; h.lit = 0.0; h.occ = 0.0; h.tone = 0.5; h.up = 0.5; h.fl = 0.45;
  let D0 = ex_rpeaks_data(0); let D1 = ex_rpeaks_data(1); let D2 = ex_rpeaks_data(2);
  let idx = u32(-i.k.x - 0.5); let I = insts[idx];
  let off = i.uv.xyz; let R = i.uv.w; let g = I.b.zw; let H = 12.75 * I.a.w * D0.z; let P = I.a.xyz;
  let seed = idx * 7u + 1u;
  let cam = frame.camPos.xyz - P;
  let rd = off - cam;
  let hl = max(length(rd.xz), 1e-3); let fw = rd.xz / hl; let rt = vec2f(-fw.y, fw.x);
  let climb = rd.y / hl;
  let fp = length(cam) * U.a.x;
  let aa = max(fp * 0.6 * D2.z, 0.08);
  let iaa = 0.5 / aa;
  let RR = R * 1.15;
  let lat0 = dot(off.xz, rt);
  let hc2 = RR * RR - lat0 * lat0;
  let sc = H / (12.75 * D0.z);
  let S = 5.3 * sc / sqrt(max(D0.w, 0.2));
  let cmax = clamp(0.7 * S - 0.5 * aa, 0.3 * S, max(H * 0.36 * D1.x, 0.3 * S));
  if (hc2 < -cmax * cmax - 2.0 * RR * cmax) { return h; }
  let hc = sqrt(max(hc2, 0.0)) + cmax;
  let t0 = -dot(off.xz, fw);
  let h0 = off.y + t0 * climb - dot(g, off.xz + fw * t0) + 1.0;
  let dh = climb - dot(g, fw);
  let HM = H * 1.55;
  var ta = -hc; var tb = hc;
  if (abs(dh) > 1e-3) {
    let u0 = (-aa - h0) / dh; let u1 = (HM + aa - h0) / dh;
    ta = max(ta, min(u0, u1) - cmax); tb = min(tb, max(u0, u1) + cmax);
  } else if (h0 < -aa || h0 > HM + aa) { return h; }
  if (ta >= tb) { return h; }
  let kh = normalize(frame.sunDir.xz + vec2f(1e-4, 0.0));
  let ks = dot(kh, rt); let kf = -dot(kh, fw);
  let fine = 1.0 - smoothstep(0.5, 1.4, fp);
  let s0 = rpkF(rpkU(seed * 7919u + 13u));
  // lattice frame: rows across the line out from the stage, turned a little per stand
  let rad = normalize(P.xz + vec2f(1e-3, 0.0));
  let tw = (s0.x - 0.5) * 0.6;
  var LA = normalize(rad + vec2f(-rad.y, rad.x) * tw);
  var LB = vec2f(-LA.y, LA.x);
  var fa = dot(fw, LA); var fb = dot(fw, LB);
  let sw = abs(fb) > abs(fa);
  if (sw) { let tmp = LA; LA = LB; LB = tmp; let tf = fa; fa = fb; fb = tf; }
  let o0 = (off.xz + fw * t0) / S + s0.yz * 8.0;
  let A0 = dot(o0, LA); let B0 = dot(o0, LB);
  let slopeB = fb / fa;
  let dirA = select(-1.0, 1.0, fa > 0.0);
  let aS = A0 + fa * ta / S; let aE = A0 + fa * tb / S;
  let row0 = floor(aS); let nrow = min(i32(abs(floor(aE) - row0)) + 1, 14);
  let wide = abs(slopeB) > 0.4;
  let ncand = select(2, 3, wide);
  let gl = max(R * length(g), 1e-3);
  let cutF = 0.36 * D1.w;
  var tr = 1.0; var wsum = 0.0; var acc = vec3f(0.0); var acc2 = vec2f(0.0);
  for (var r = 0; r < 14; r++) {
    if (r >= nrow || tr < 0.06) { break; }
    let row = row0 + dirA * f32(r);
    let rh = (bitcast<u32>(i32(row)) * select(1597334677u, 2798796415u, sw)) ^ (seed * 3812015801u);
    let bm = B0 + slopeB * (row + 0.5 - A0);
    let c0 = select(floor(bm - 0.5), floor(bm) - 1.0, wide);
    for (var c = 0; c < 3; c++) {
      if (c >= ncand) { break; }
      let col = c0 + f32(c);
      let q = rpkF(rpkU(rh ^ (bitcast<u32>(i32(col)) * select(2798796415u, 1597334677u, sw))));
      let jq = select(q.xy, q.yx, sw) * 0.5 + 0.25;
      let ca = row + jq.x; let cb = col + jq.y;
      let root = (LA * (ca - A0) + LB * (cb - B0)) * S + off.xz + fw * t0;
      let rel = root - off.xz;
      let lat = dot(rel, rt);
      if (abs(lat) > cmax + aa) { continue; }
      let rr2 = dot(root, root) / (R * R);
      let dn = root / R;
      let lobe = 0.9 + dot(dn, s0.zw - 0.5) * 0.5 + (dn.x * dn.x - dn.y * dn.y) * (s0.y - 0.5) * 0.5;
      if (rr2 > min(lobe * lobe, 1.32)) { continue; }
      let th = min(H * (0.62 + 0.8 * q.z) * (1.12 - 0.35 * rr2), HM);
      let t = dot(rel, fw);
      let y = off.y + t * climb - dot(g, root) + 1.0;
      if (y < -aa || y > th + aa) { continue; }
      let q2 = fract(q.wzx * 7.31 + q.yxw * 3.17);
      let nz = 0.5 + (rpkField(P.xz + root) - 0.5) * D2.w;
      if (nz + (q2.y - 0.5) * 0.4 < cutF) { continue; }
      let cr = min(th * (0.16 + 0.07 * q2.x) * D1.x, cmax);
      let u = saturate(y / th);
      let tier = fract(u * (5.0 + 3.0 * q2.z) + q.x);
      let w = cr * (1.0 - u) * (1.0 + fine * (0.15 - 0.35 * tier)) + 0.1;
      let al = abs(lat);
      let cov = saturate((min(w, al + aa) - max(-w, al - aa)) * iaa);
      let a = cov * saturate((y + aa) * iaa) * saturate((th - y + aa) * iaa) * 0.95;
      if (a <= 0.002) { continue; }
      let sx = clamp(-lat / max(w, aa), -1.0, 1.0);
      let upS = dot(root, g) / gl;
      let l = 0.55 * sx * ks + 0.15 * kf + 0.45 * (u - 0.5) + 0.3 * dot(root, kh) / R + 0.15 * upS;
      let oc = 0.5 * (u - 0.45) + 0.25 * (q2.z - 0.5) + 0.1 * upS;
      let wt = a * tr;
      acc += vec3f(l, oc, q2.z) * wt; acc2 += vec2f(u, saturate(0.45 + 0.65 * sx * ks + 0.3 * kf)) * wt; wsum += wt;
      tr *= 1.0 - a;
    }
  }
  h.a = select(1.0 - tr, 1.0, tr < 0.06);
  if (wsum > 0.0) { let m = acc / wsum; h.lit = m.x; h.occ = m.y; h.tone = m.z; h.up = acc2.x / wsum; h.fl = acc2.y / wsum; }
  return h;
}
`;

import { splice as groveSplice } from '../rvalley/wood-crowns.js';
export function spireShader(code) {
  return groveSplice(spireShader0(code));
}
function spireShader0(code) {
  if (
    !code.includes('fn vpos(') ||
    !code.includes('fn impV(') ||
    !code.includes('fn ex_rpeaks_data(') ||
    code.includes('fn rpkV(')
  )
    return code;
  const E = [
    [
      '@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> IO { return impV(vi, ii, true); }',
      W +
        '@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> IO { return rpkV(vi, ii, true); }',
    ],
    [
      '@vertex fn vsD(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> IO { return impV(vi, ii, false); }',
      '@vertex fn vsD(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> IO { return rpkV(vi, ii, false); }',
    ],
    [
      'var ta = textureSampleLevel(impA, linearSmp, uv, ly, lv); let ta0 = ta.a;',
      'var ta = vec4f(0.0); var ta0 = 1.0;\n  var rph: RpkHit; let rpon = i.k.x < -0.5;\n  if (rpon) { rph = rpkTrace(i); if (rph.a < 0.01) { discard; } shade = 1.0; ta = vec4f(i.vw.xyz * ex_rpeaks_data(1).z * (0.85 + 0.3 * rph.tone), 1.0); } else { ta = textureSampleLevel(impA, linearSmp, uv, ly, lv); ta0 = ta.a; }',
    ],
    ['if (i.k.w > 0.02) { ta = mix(', 'if (i.k.w > 0.02 && !rpon) { ta = mix('],
    [
      'let tb0 = textureSampleLevel(impB, linearSmp, uv, ly, lv);',
      'var tb0 = vec4f(0.0); if (!rpon) { tb0 = textureSampleLevel(impB, linearSmp, uv, ly, lv); }',
    ],
    [
      'let tb = min(tb0 / max(ta0, 1e-3), vec4f(1.0));',
      'var tb = min(tb0 / max(ta0, 1e-3), vec4f(1.0));\n  if (rpon) { let fm = ex_rpeaks_data(1).y; let sv = clamp(i.k.z + rph.lit * 0.8 * fm, 0.0, 1.0); tb = vec4f(vec3f(sv) / max(i.vw.x + i.vw.y + i.vw.z, 1e-3), clamp(i.k.w + rph.occ * 0.8 * fm, 0.05, 1.0)); }',
    ],
    [
      'return vec4f(col * a, a);',
      'if (rpon) { let ra = saturate(rph.a) * i.k.y; return vec4f(col * ra, ra); }\n  return vec4f(col * a, a);',
    ],
    [
      '@fragment fn fsD(i: IO) -> @location(0) vec2f {',
      '@fragment fn fsD(i: IO) -> @location(0) vec2f {\n  if (i.k.x < -0.5) { if (rpkTrace(i).a < 0.4) { discard; } return i.vel; }',
    ],
  ];
  const miss = E.find(([a]) => !code.includes(a));
  if (miss) {
    console.warn('[rpeaks] spire anchor missing: ' + miss[0]);
    return code;
  }
  for (const [a, b] of E) code = code.replace(a, () => b);
  const h1 = 'let hgt = saturate(i.vc.y / (i.vg.x * 1.2));',
    c1 = /let C = (vcCanopy\([^;]*\));/;
  if (
    code.includes(h1) &&
    c1.test(code) &&
    code.includes('struct VcOut { sun: f32, sky: f32, snow: f32, a: f32, tone: f32, up: f32 }')
  ) {
    code = code.replace(h1, () => 'let hgt = select(saturate(i.vc.y / (i.vg.x * 1.2)), rph.up, rpon);');
    code = code.replace(
      c1,
      (
        m,
        call,
      ) => `var C: VcOut; if (rpon) { let op = smoothstep(mix(-0.1, 0.3, i.vm.w), mix(0.7, 0.95, i.vm.w), rph.up); let fm2 = ex_rpeaks_data(1).y / 1.5;
      C = VcOut(max((0.06 + rph.fl * rph.fl * 1.2) * mix(0.25, 1.0, op) + (rph.lit - 0.45 * (rph.up - 0.5) - 0.55 * (rph.fl - 0.45)) * 0.3 * fm2, 0.0), clamp(mix(0.6, 1.2, rph.up) + (rph.tone - 0.5) * 0.25 * fm2, 0.3, 1.5), (0.5 + rph.tone) * mix(0.4, 1.4, smoothstep(0.2, 0.9, rph.up)), 1.0, rph.tone, rph.up); } else { C = ${call}; }`,
    );
  }
  return code;
}
