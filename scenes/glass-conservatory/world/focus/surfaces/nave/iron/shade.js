import { GRID as G } from './grid.js';
import { TAG } from './members.js';
const f = (v) => (+v).toFixed(4);
const v4 = (a) => `vec4f(${a.map(f).join(', ')})`;

const ANCHOR = (c) => (c < 3 ? 0.6 : c < 6 ? 0.9 : 0.3);

const table = (c) =>
  c.length
    ? c
    : [
        {
          x: 0,
          z: 0,
          g: 0,
          r: 0.08,
          marks: [
            [0, -10, 0, 1],
            [0, -10, 0, 1],
            [0, -10, 0, 1],
            [0, -10, 0, 1],
          ],
        },
      ];

export const help = (T, cols) => /* wgsl */ `
const srfNaveIronMarks = ${T.marks};
const srfNaveIronCoat = ${T.coat};
const srfNaveIronScuff = ${T.scuff};
const srfNaveIronRun = ${T.run};
const srfNaveIronCause = ${T.cause};

fn srfNaveIronSlice(j: f32, xz: vec2f) -> vec2f {
  let row = floor(j / ${f(G.per)}); let col = j - row * ${f(G.per)};
  return (vec2f(col * ${f(G.nx)}, row * ${f(G.nz)}) + xz + 0.5) / 1024.0;
}

fn srfNaveIronVol(p: vec3f) -> vec4f {
  let g = clamp((p - vec3f(${f(G.x0)}, ${f(G.y0)}, ${f(G.z0)})) / ${f(G.cell)} - 0.5, vec3f(0.0), vec3f(${f(G.nx - 1.001)}, ${f(G.ny - 1.001)}, ${f(G.nz - 1.001)}));
  let j = floor(g.y); let t = g.y - j; let a = srfNaveIronSlice(j, g.xz); let b = srfNaveIronSlice(j + 1.0, g.xz);
  let m = mix(srfLod(a, srfNaveIronCause + 1, 0.0).rgb, srfLod(b, srfNaveIronCause + 1, 0.0).rgb, t);
  let c = mix(srfLod(a, srfNaveIronCause, 0.0).z, srfLod(b, srfNaveIronCause, 0.0).z, t);
  return vec4f(m, c);
}

fn srfNaveIronCut(v: f32, e: f32, w: f32, far: f32) -> f32 {
  let t = 1.0 - sqrt(max(e, 0.0));
  return mix(smoothstep(t - w, t + w, v) * smoothstep(0.0, 0.002, e), saturate(e), far);
}
fn srfNaveIronS(p: vec2f, l: i32, dx: vec2f, dy: vec2f) -> vec4f {
  return textureSampleGrad(srfTex, anisoSamp, p, l, dx, dy);
}
fn srfNaveIronKnob(i: i32) -> f32 { return max(1.0 + srfNaveIronD(i), 0.0); }

fn srfNaveIronEnv(wp: vec3f, r: vec3f, soft: f32) -> f32 {
  let wing = wp.z < -9.25;
  let lo = select(vec3f(-5.5, 0.0, -9.0), vec3f(-5.5, 0.0, -27.9), wing);
  let hi = select(vec3f(5.5, 10.0, 9.0), vec3f(0.5, 4.6, -9.5), wing);
  let rr = select(r, vec3f(1e-3), abs(r) < vec3f(1e-3));
  let t3 = max((hi - wp) / rr, (lo - wp) / rr);
  let t = max(min(min(t3.x, t3.y), t3.z), 0.0);
  let h = wp + r * t;
  var g = smoothstep(1.2 - soft * 2.0, 3.4 + soft * 2.0, h.y);
  let west = 1.0 - smoothstep(0.0, 1.0 + soft * 3.0, h.x - lo.x);
  g *= 1.0 - 0.75 * west * (1.0 - smoothstep(hi.y - 3.5, hi.y - 0.5, h.y));
  let endw = 1.0 - smoothstep(0.0, 1.0 + soft * 3.0, h.z - lo.z);
  g *= 1.0 - 0.6 * endw * (1.0 - smoothstep(3.6, 5.2, h.y));
  let u = select(h.z, h.x, t3.z <= min(t3.x, t3.y));
  let bay = abs(fract(u / 3.0 + 0.5) - 0.5) * 3.0;
  let rib = mix(0.55, 1.0, smoothstep(0.0, 0.5 + soft * 1.5, bay));
  return 0.3 + 1.5 * g * rib;
}

const srfNaveIronNC = ${Math.max(cols.length, 1)};
fn srfNaveIronCol(i: i32) -> vec4f { switch i { ${table(cols)
  .map((c, i) => `case ${i}: { return ${v4([c.x, c.z, c.g, c.r])}; }`)
  .join(' ')} default: { return vec4f(0.0, 0.0, 0.0, 0.08); } } }
fn srfNaveIronMk(i: i32) -> vec4f { switch i { ${table(cols)
  .flatMap((c) => c.marks)
  .map(([a, y, cell, k], i) => `case ${i}: { return ${v4([a, y - ANCHOR(cell) * 0.48 * k, cell, k])}; }`)
  .join(' ')} default: { return vec4f(0.0, -10.0, 0.0, 1.0); } } }
`;

export const BODY = /* wgsl */ `
fn srfNaveIronColumn(si: SurfaceIn, f: BsF) -> Surface {
  var s = defaultSurface(si);
  let wp = si.wp; let n0 = si.n; let V = si.v;
  let wear = si.extra.x; let moss = si.extra.y; let rnd = si.extra.w;
  let kSheen = srfNaveIronKnob(0); let kForm = srfNaveIronKnob(1); let kGrime = srfNaveIronKnob(2);
  let kRust = srfNaveIronKnob(3); let kFine = srfNaveIronKnob(4); let kVar = srfNaveIronKnob(5);
  let id = floor((gVary.y + 2.0) / 4.0); let curv = clamp(gVary.y - id * 4.0, -1.0, 1.0); let ci = clamp(i32(id), 0, srfNaveIronNC - 1);
  let cav = saturate(gVary.w); let edge = saturate(curv);
  let rise = max(-gVary.z - 1.0, 0.0);

  let d1 = dpdx(wp); let d2 = dpdy(wp); let l1 = length(d1); let l2 = length(d2);
  let fp = max(min(l1, l2), max(l1, l2) * 0.35);
  let near = 1.0 - smoothstep(0.0015, 0.005, fp);
  let mid = 1.0 - smoothstep(0.006, 0.02, fp);
  let far = smoothstep(0.012, 0.04, fp);
  let dn1 = dpdx(n0); let dn2 = dpdy(n0);
  let kvar = min(0.25 * (dot(dn1, dn1) + dot(dn2, dn2)), 0.18);

  let C = srfNaveIronCol(ci); let gH = wp.y - C.z;
  let rel = wp.xz - C.xy; let ang = atan2(rel.y, rel.x); let rr = normalize(rel + vec2f(1e-5, 0.0));
  let Z = srfNaveIronVol(wp + n0 * 0.05);
  let damp = saturate(smoothstep(0.18, 0.52, Z.y) + moss * 0.4);

  let base = si.col.rgb; let lum = luma(base);
  let light = smoothstep(0.1, 0.22, lum);
  let upright = 1.0 - smoothstep(0.55, 0.85, abs(n0.y));

  var q = f.uv; var qx = f.dx; var qy = f.dy; var T = f.T; var B = f.B;
  if (abs(f.T.y) > abs(f.B.y) + 0.2) { q = q.yx; qx = qx.yx; qy = qy.yx; T = f.B; B = f.T; }
  if (B.y < -0.05) { q.y = -q.y; qx.y = -qx.y; qy.y = -qy.y; B = -B; }
  let off = vec2f(rnd * 7.3 + id * 0.37, rnd * 3.1 + id * 0.61);
  let S = 1.25; let cq = q * S + off; let cx = qx * S; let cy = qy * S;
  let sm = srfNaveIronS(cq + 0.37, srfNaveIronScuff + 1, cx, cy).rgb;
  var ch = vec4f(0.5, 0.5, 0.5, 0.62); var sh = vec4f(0.5, 0.5, 0.5, 0.62);
  if (mid > 0.0) { ch = srfNaveIronS(cq, srfNaveIronCoat, cx, cy); }
  if (near > 0.0) { sh = srfNaveIronS(cq + 0.37, srfNaveIronScuff, cx, cy); }
  let R1 = 0.625;
  let rm = srfNaveIronS(q * R1 + off, srfNaveIronRun + 1, qx * R1, qy * R1).rgb;
  let w = 0.006 + fp * 5.0;

  let mv = (fract(id * 0.618 + 0.3) - 0.5) * kVar;
  var alb = base * (1.0 + mv * 0.06) * (vec3f(1.0) + mv * vec3f(0.04, 0.0, -0.04));
  let load = sm.g - 0.5;
  alb *= 1.0 + load * mix(0.3, 0.16, light) * kFine;
  let thick = saturate(0.5 + 0.6 * cav - 0.5 * edge + (ch.z - 0.5) * 1.2);
  var rough = 0.34 + 0.06 * (1.0 - thick) + load * 0.18;
  let paint = alb;

  var topL = 0.0; var coreL = 0.0; var bleed = 0.0; var scr = 0.0; var haze = 0.0; var mg = vec2f(0.0);
  let lod0 = log2(max(fp * 1066.0, 0.5));
  let gain = min(kRust, 1.5);
  let proud = mix(1.0, 0.85, smoothstep(0.35, 0.85, cav));
  for (var i = 0; i < 4; i++) {
    let M = srfNaveIronMk(ci * 4 + i);
    let v = (wp.y - M.y) / (0.48 * M.w);
    if (v <= 0.0 || v >= 1.0) { continue; }
    var da = ang - M.x; da -= 6.2831853 * round(da / 6.2831853);
    let rad = select(select(C.w, C.w * 1.3, i == 2), 0.12, i == 3);
    let u = 0.5 + da * rad / (0.24 * M.w);
    if (u <= 0.0 || u >= 1.0) { continue; }
    let cell = vec2f(M.z - floor(M.z / 4.0) * 4.0, floor(M.z / 4.0));
    let auv = (cell + vec2f(u, v)) * vec2f(0.25, 0.5);
    let lod = clamp(lod0 - log2(M.w), 0.0, 4.0);
    let m = srfLod(auv, srfNaveIronMarks + 1, lod).rgb * (1.0 + 0.3 * lod);
    if (i == 3) { scr = max(scr, saturate(m.r * min(kFine, 1.5))); haze = saturate(m.b) * min(kGrime, 1.5); coreL = max(coreL, saturate(m.g * gain)); }
    else if (i == 2) { topL = max(topL, saturate(m.r * gain)); coreL = max(coreL, saturate(m.g * gain)); bleed = max(bleed, saturate(m.b * gain * (1.0 + 0.3 * cav))); }
    else { topL = max(topL, saturate(m.r * gain) * proud); coreL = max(coreL, saturate(m.g * gain) * proud); bleed = max(bleed, saturate(m.b * gain) * 0.8); }
    if (near > 0.0) { mg += (srfLod(auv, srfNaveIronMarks, lod).xy - 0.5) * 2.0 * near * min(gain, 1.0); }
  }
  let reachH = 1.0 - smoothstep(1.5, 2.6, gH);
  let low = 1.0 - smoothstep(0.05, 0.75, gH);
  let e = min((0.006 + (0.04 * wear + 0.01 * edge) * (0.35 + 0.65 * reachH) + 0.012 * low) * kRust * (1.0 - 0.8 * cav), 0.04);
  let S3 = 1.8;
  let c3 = srfNaveIronS(q * S3 + off.yx, srfNaveIronCoat + 1, qx * S3, qy * S3).rg;
  let w3 = 0.006 + fp * 8.0; let far3 = smoothstep(0.008, 0.025, fp);
  topL = max(topL, srfNaveIronCut(c3.r, e * 1.5, w3, far3));
  coreL = max(coreL, srfNaveIronCut(c3.g, e, w3, far3));
  scr = max(scr, srfNaveIronCut(sm.r, min((0.01 + 0.04 * reachH) * kFine, 0.08), w, 1.0 - mid) * mid * (1.0 - 0.7 * cav));

  let rv = saturate(0.5 + load * 3.0 + (ch.z - 0.5) * 3.0);
  let rustC = mix(mix(vec3f(0.1, 0.043, 0.018), vec3f(0.19, 0.082, 0.032), rv), mix(vec3f(0.065, 0.031, 0.016), vec3f(0.13, 0.06, 0.028), rv), light);
  let under = mix(vec3f(0.15, 0.13, 0.11), vec3f(0.14, 0.12, 0.1), light);
  let stainC = mix(mix(paint, rustC * 1.1, 0.9), paint * vec3f(0.78, 0.52, 0.32), light);
  alb = mix(alb, mix(alb * 1.3 + 0.008, alb * vec3f(0.86, 0.85, 0.82), light), haze);
  alb = mix(alb, stainC, bleed * mix(0.85, 0.92, light));
  alb = mix(alb, under, topL * 0.85);
  alb = mix(alb, rustC, coreL);
  rough = mix(rough, 0.6, topL); rough = mix(rough, 0.85, max(coreL, bleed * 0.4));

  scr *= 1.0 - coreL;
  alb = mix(alb, mix(alb * 2.2 + 0.05, alb * vec3f(0.62, 0.61, 0.58), light), scr * 0.85);
  rough += scr * 0.12;

  let depE = clamp((0.08 * cav + 0.15 * smoothstep(0.3, 0.9, n0.y) + 0.1 * exp(-rise / 0.1) + 0.35 * low) * (0.7 + 0.6 * damp) * kGrime, 0.0, 0.5);
  let dep = srfNaveIronCut(rm.g, depE, 0.06 + fp * 6.0, far * 0.6);
  let soil = srfNaveIronCut(rm.b, clamp(low * 0.2 * kGrime, 0.0, 0.3), 0.03 + fp * 6.0, far * 0.6);
  alb *= mix(vec3f(1.0), mix(vec3f(0.9), vec3f(0.8, 0.81, 0.78), light), saturate(low * 0.7 * kGrime));
  alb *= mix(vec3f(1.0), mix(vec3f(0.75), vec3f(0.68, 0.69, 0.66), light), dep * 0.6);
  let alg = saturate(smoothstep(0.4, 0.9, damp + (rm.g - 0.5) * 0.4 + moss * 0.5) * dep) * min(kGrime, 1.5) * low;
  alb = mix(alb, mix(vec3f(0.04, 0.05, 0.02), vec3f(0.1, 0.11, 0.07), light), alg * 0.4);
  alb = mix(alb, mix(vec3f(0.07, 0.062, 0.05), vec3f(0.14, 0.13, 0.11), light), soil * 0.5);
  let dirt = saturate(max(dep * 0.6, soil));
  rough = mix(rough, 0.7, dirt * 0.8);
  alb *= mix(vec3f(1.0), mix(vec3f(0.93, 0.93, 0.91), vec3f(0.96, 0.96, 0.94), light), saturate(kSheen));

  var g = (ch.xy - 0.5) * 2.0 * 0.25 * mid * kFine * (1.0 - 0.5 * coreL);
  g += (sh.xy - 0.5) * 2.0 * 0.4 * near * kFine * saturate(scr * 2.0);
  let tc = vec3f(-rr.y, 0.0, rr.x);
  let n = norm_safe(n0 - T * g.x - B * g.y - tc * mg.x * 0.5 - vec3f(0.0, 1.0, 0.0) * mg.y * 0.5);

  var ind = 0.0; var spk = 1.0;
  let gloss = saturate(1.0 - (rough - 0.3) * 2.4) * (1.0 - coreL);
  rough = mix(0.52, rough, saturate(kSheen));
  let a2r = rough * rough; rough = max(sqrt(sqrt(saturate(a2r * a2r + kvar))), 0.25);
  let occN = saturate(cav * 1.1 + 0.25 * saturate(-curv));
  let ao = si.col.a * (1.0 - 0.35 * occN * min(kForm, 1.6)) * (1.0 - 0.1 * coreL * mid);
  let shadow = saturate(occN * 0.3 * kForm + 0.1 * coreL * near);

  let R = reflect(-V, n);
  let nv = max(dot(n, V), 0.02);
  var sheen = vec3f(0.0); var gtcCoat = 0.0;
  if (F.probeMin.w > 0.5) {
    let ps = probeFetch(wp, n0);
    let c0 = max(luma(ps.c0.rgb), 1e-3);
    let L1 = vec3f(luma(ps.cx.rgb), luma(ps.cy.rgb), luma(ps.cz.rgb)) / c0;
    let dl = dot(L1, n);
    ind = clamp(dl * 0.8 * kForm, -0.25, 0.6) + 0.12 * kForm;
    let vis = clamp(ps.vis.x + dot(ps.vis.yzw, R) * 1.5, 0.0, 1.0);
    let env = srfNaveIronEnv(wp, R, rough);
    let sunAz = normalize(vec3f(F.sunDir.x, 0.25, F.sunDir.z));
    let key = pow(saturate(dot(R, sunAz) * 0.5 + 0.5), 6.0);
    let dom = pow(saturate(dot(R, normalize(L1 + vec3f(0.0, 0.05, 0.0)))), 3.0);
    let Vh = normalize(V.xz + vec2f(1e-4, 0.0)); let Sh = vec2f(-Vh.y, Vh.x);
    let sd = clamp(dot(L1.xz + F.sunDir.xz * 0.4, Sh) * 4.0, -1.0, 1.0);
    let nc = normalize(mix(n.xz, rr, 0.5) + vec2f(1e-4, 0.0));
    let band = (pow(saturate(dot(nc, normalize(Vh + Sh * (0.45 * sd + 0.1)))), 20.0) + 0.3 * pow(saturate(dot(nc, normalize(Vh - Sh * (0.9 * sd + 0.3)))), 40.0)) * upright;
    let rad = max(ps.c0.rgb + 1.3 * (ps.cx.rgb * R.x + ps.cy.rgb * R.y + ps.cz.rgb * R.z), vec3f(0.0)) * F.misc.y;
    let fr = 0.06 + 0.16 * pow(1.0 - nv, 3.0);
    let lobe = env * (0.5 + vis) * 0.3 + key * 0.8 + dom * 0.9 + band * mix(2.4, 4.5, light);
    let amt = gloss * (1.0 - 0.5 * occN) * kSheen * ao * (1.0 - 0.6 * low);
    sheen = mix(vec3f(luma(rad)), rad, 0.8) * fr * lobe * amt * mix(0.7, 1.6, light) * stormAmb();
    gtcCoat = amt / max(ao, 0.3) * 1.5;
    spk = mix(1.0, 0.8, saturate(kSheen));
  }
  s.albedo = max(alb, vec3f(0.0)); s.roughness = rough; s.specular = mix(0.43, 0.5, saturate(kSheen)) * (1.0 - 0.4 * coreL);
  s.ao = ao; s.n = n; s.emissive = sheen * 0.0; ind = 0.0; spk = 1.0;
  s.model = vec4f(gtcCoat, -8.0, clamp(-0.4 - 0.3 * dirt, -1.0, 0.5), 6.0);
  srfAdd(&s, shadow, ind, spk - 1.0);
  let dbg = srfNaveIronD(6);
  if (dbg > 0.5) {
    var c = Z.xyz;
    if (dbg > 2.5) { c = vec3f(edge, cav, 0.0); }
    if (dbg > 3.5) { c = vec3f(ind + 0.5, 0.0, 1.0); }
    if (dbg > 4.5) { c = vec3f(coreL + topL * 0.3, bleed + scr, dirt); }
    if (dbg > 5.5) { s.albedo = vec3f(0.0); s.emissive = sheen; s.aux = vec4f(1.0, -1.0, -1.0, 2.0); s.model = vec4f(0.0, 0.0, -1.0, 6.0); return s; }
    s.albedo = vec3f(0.0); s.emissive = c * 0.5 / F.misc.x; s.specular = 0.0; s.aux = vec4f(1.0, -1.0, -1.0, 2.0); s.model = vec4f(0.0, 0.0, -1.0, 6.0);
  }
  return s;
}

fn srfNaveIronSurf(si: SurfaceIn, f: BsF, K: f32) -> Surface {
  if (gVary.x > -10.0) { return srfNaveIronColumn(si, f); }
  var s = defaultSurface(si);
  let wp = si.wp; let n0 = si.n; let V = si.v;
  let wear = si.extra.x; let moss = si.extra.y; let wet0 = si.extra.z; let rnd = si.extra.w;
  let kSheen = srfNaveIronKnob(0); let kForm = srfNaveIronKnob(1); let kGrime = srfNaveIronKnob(2);
  let kRust = srfNaveIronKnob(3); let kFine = srfNaveIronKnob(4); let kVar = srfNaveIronKnob(5);

  var drop = -gVary.x - ${f(TAG)}; var rise = -gVary.z - ${f(TAG)};
  let curv = clamp(gVary.y, -1.0, 1.0);
  var code = floor((gVary.w + 0.5) / 2.0); var cav = saturate(gVary.w - code * 2.0);
  var thin = (code - floor(code / 4.0) * 4.0) / 3.0; var tone = floor(code / 4.0) / 15.0;
  drop = max(drop, 0.0); rise = max(rise, 0.0);
  let edge = saturate(curv); let hollow = max(saturate(-curv), cav);
  let span = drop + rise; let tall = smoothstep(0.08, 0.5, span);

  let d1 = dpdx(wp); let d2 = dpdy(wp); let l1 = length(d1); let l2 = length(d2);
  let fp = max(min(l1, l2), max(l1, l2) * 0.35);
  let near = 1.0 - smoothstep(0.0015, 0.005, fp);
  let mid = 1.0 - smoothstep(0.006, 0.02, fp);
  let far = smoothstep(0.012, 0.04, fp);
  let dn1 = dpdx(n0); let dn2 = dpdy(n0);
  let kvar = min(0.25 * (dot(dn1, dn1) + dot(dn2, dn2)), 0.18);

  let Z = srfNaveIronVol(wp + n0 * 0.05);
  let zRun = Z.x; let zDamp = Z.y; let zTouch = Z.z; let zCrowd = Z.w;

  let base = si.col.rgb; let lum = luma(base);
  let light = smoothstep(0.1, 0.22, lum);
  let accent = saturate((base.r - base.b) * 12.0 - 0.3) * (1.0 - smoothstep(0.16, 0.22, lum));
  let up = saturate(n0.y); let upright = 1.0 - smoothstep(0.55, 0.85, abs(n0.y));

  var q = f.uv; var qx = f.dx; var qy = f.dy; var T = f.T; var B = f.B;
  if (abs(f.T.y) > abs(f.B.y) + 0.2) { q = q.yx; qx = qx.yx; qy = qy.yx; T = f.B; B = f.T; }
  if (B.y < -0.05) { q.y = -q.y; qx.y = -qx.y; qy.y = -qy.y; B = -B; }
  let climb = smoothstep(0.3, 0.7, B.y);
  let off = vec2f(rnd * 7.3 + tone * 3.1, rnd * 3.1 + tone * 5.7);
  let S = 1.25;
  let cq = q * S + off; let cx = qx * S; let cy = qy * S;
  let cm = srfNaveIronS(cq, srfNaveIronCoat + 1, cx, cy).rgb;
  let sm = srfNaveIronS(cq + 0.37, srfNaveIronScuff + 1, cx, cy).rgb;
  var ch = vec4f(0.5, 0.5, 0.5, 0.62); var sh = vec4f(0.5, 0.5, 0.5, 0.62);
  if (mid > 0.0) { ch = srfNaveIronS(cq, srfNaveIronCoat, cx, cy); }
  if (near > 0.0) { sh = srfNaveIronS(cq + 0.37, srfNaveIronScuff, cx, cy); }

  let an = abs(n0);
  var wq = wp.xy; var wx = d1.xy; var wy = d2.xy;
  if (an.y > an.x && an.y > an.z) { wq = wp.xz; wx = d1.xz; wy = d2.xz; } else if (an.x > an.z) { wq = wp.zy; wx = d1.zy; wy = d2.zy; }
  let R1 = 0.625;
  let rm = srfNaveIronS(wq * R1, srfNaveIronRun + 1, wx * R1, wy * R1).rgb;
  let R2 = 0.23;
  let rb = srfNaveIronS(wq * R2 + vec2f(0.31, 0.57), srfNaveIronRun + 1, wx * R2, wy * R2).rgb;
  let clus = smoothstep(0.35, 0.8, rb.g);
  let clus2 = smoothstep(0.3, 0.8, rb.r);
  let S2 = 0.42; let mq = q * S2 + off.yx * 1.7;
  let mm = srfNaveIronS(mq, srfNaveIronCoat + 1, qx * S2, qy * S2).rgb;

  let w = 0.006 + fp * 5.0;
  let ws = 0.03 + fp * 6.0;

  let mv = (tone - 0.5) * kVar;
  let mv2 = (fract(tone * 5.37 + rnd * 3.3) - 0.5) * kVar;
  var alb = base * (1.0 + mv * 0.24) * (vec3f(1.0) + mv2 * vec3f(0.07, 0.0, -0.08));
  let load = sm.g - 0.5;
  alb *= 1.0 + load * mix(0.35, 0.22, light) * kFine;
  let thick = saturate(0.5 + 0.6 * hollow - 0.5 * edge + (ch.z - 0.5) * 1.5);
  alb *= mix(vec3f(1.0), mix(vec3f(1.04, 1.0, 0.95), vec3f(0.95, 0.97, 0.97), thick), kFine * 0.8 + 0.2);
  let expo = saturate(0.35 + 0.5 * up + 0.3 * smoothstep(3.0, 9.0, wp.y) - 0.5 * zCrowd + mv2);
  let chalk = expo * (0.5 + load * 2.0) * kVar;
  alb = mix(alb, min(mix(alb, vec3f(luma(alb)), 0.35) * 1.15 + 0.004, vec3f(0.9)), saturate(chalk) * mix(0.45, 0.25, light));
  var rough = 0.36 + 0.08 * (1.0 - thick) + load * 0.25 + mv2 * 0.1 + chalk * 0.06;
  let paint = alb;

  let lipN = exp(-drop / 0.08); let footN = exp(-rise / 0.08);
  let joint = max(lipN, footN) * (0.35 + 0.65 * tall);
  let water = smoothstep(0.2, 0.55, zRun);
  let damp = saturate(smoothstep(0.18, 0.52, zDamp) + wet0 * 0.5 + moss * 0.4);
  let touch = saturate(zTouch * 1.2);
  let low = 1.0 - smoothstep(0.0, 0.9, wp.y);

  let stress = 0.12 + 0.6 * touch * (0.5 + edge) + 0.5 * damp * (0.5 + 0.8 * joint + 0.3 * hollow) + 0.5 * water * (0.3 + joint) + 0.3 * wear + 0.25 * edge * (0.3 + touch);
  let gather = 0.3 + 1.8 * clus * clus + 0.6 * clus2;
  let e = clamp(stress * gather * 0.12 * kRust * (1.0 + mv * 0.8) * mix(1.0, 0.7, thin) * (1.0 - accent), 0.0, 0.3);
  let e2 = clamp((stress - 0.25) * (0.2 + 1.6 * clus2) * 0.08 * kRust, 0.0, 0.07) * (1.0 - accent);
  let w2 = 0.006 + fp * 2.0; let far2 = smoothstep(0.03, 0.08, fp);
  let topL = max(srfNaveIronCut(cm.r, e * 1.7, w, far), srfNaveIronCut(mm.r, e2 * 1.6, w2, far2));
  let coreL = max(srfNaveIronCut(cm.g, e, w, far), srfNaveIronCut(mm.g, e2, w2, far2));
  let craze = srfNaveIronCut(sm.b, clamp(stress * 0.012 * kFine * (0.3 + clus), 0.0, 0.02), w, 1.0 - near) * near;

  let bk = 2.6 * (0.6 + water + damp * 0.5);
  let bleed = max(srfNaveIronCut(cm.b, e * bk, ws, far), srfNaveIronCut(mm.b, e2 * bk * 1.3, ws, far2)) * climb;
  let rustC = mix(vec3f(0.08, 0.038, 0.018), vec3f(0.17, 0.075, 0.032), saturate(0.5 + load * 3.0 + (ch.z - 0.5) * 3.0));
  let under = mix(mix(vec3f(0.10, 0.105, 0.09), vec3f(0.12, 0.11, 0.09), fract(tone * 3.7)), mix(vec3f(0.17, 0.165, 0.15), vec3f(0.16, 0.10, 0.07), step(0.6, fract(tone * 3.7))), light);
  let stainC = mix(rustC * 0.75, paint * vec3f(0.8, 0.6, 0.42), light);
  alb = mix(alb, alb * mix(0.7, 0.72, light), craze * 0.6);
  alb = mix(alb, stainC, bleed * mix(0.55, 0.8, light));
  alb = mix(alb, under, topL * 0.85);
  alb = mix(alb, rustC * mix(0.6, 1.0, light), coreL);
  rough = mix(rough, 0.6, topL); rough = mix(rough, 0.85, max(coreL, bleed * 0.5)); rough += craze * 0.1;

  let scuffE = clamp((touch * 0.16 + 0.012 + wear * 0.03) * (0.5 + clus2) * kFine, 0.0, 0.25);
  let scr = srfNaveIronCut(sm.r, scuffE, w, 1.0 - mid) * (1.0 - coreL);
  alb = mix(alb, mix(alb * 1.9 + 0.02, alb * vec3f(0.74, 0.72, 0.68), light), scr * 0.7);
  rough += scr * 0.12;
  let rub = saturate(smoothstep(0.3, 0.8, edge) * touch * (0.4 + clus2) * kFine);
  alb = mix(alb, mix(alb * 1.5 + 0.012, alb * 1.06, light), rub * 0.6);
  rough -= rub * 0.12;

  let reachL = (0.3 + 1.2 * water) * (0.6 + 0.8 * clus2);
  let hang = exp(-drop / reachL) * tall;
  let runE = clamp((water * 0.5 + damp * 0.15) * (0.2 + 1.0 * hang) * kGrime, 0.0, 0.55) * upright;
  let runs = srfNaveIronCut(rm.r, runE, ws, far * 0.7);
  let washE = clamp(water * (0.35 + 0.65 * hang) * 0.6 * kGrime, 0.0, 0.6) * upright;
  let wash = srfNaveIronCut(rb.r, washE, 0.08, far * 0.5);
  let settle = 0.6 * smoothstep(0.2, 0.9, n0.y) + 0.7 * exp(-rise / 0.2) * upright * (0.4 + 0.6 * tall) + 0.45 * hollow + 0.3 * zCrowd;
  let depE = clamp((0.06 + 0.8 * damp + 0.35 * water) * (0.2 + settle) * 0.8 * kGrime * (1.0 - 0.6 * rub), 0.0, 0.75);
  let dep = srfNaveIronCut(rm.g, depE, 0.08 + fp * 6.0, far * 0.6);
  let depB = srfNaveIronCut(rb.g, depE, 0.12, 0.3);
  let soil = srfNaveIronCut(rm.b, clamp((low * 0.25 + touch * low * 0.2) * kGrime, 0.0, 0.4), ws, far * 0.6);

  let grimeC = mix(vec3f(0.7, 0.69, 0.66), vec3f(0.58, 0.58, 0.53), light);
  let film = saturate(dep * 0.5 + depB * 0.6);
  let zone = saturate((damp * 0.65 + water * 0.55) * kGrime);
  alb *= mix(vec3f(1.0), mix(vec3f(0.88), vec3f(0.74, 0.75, 0.70), light), zone);
  alb *= mix(vec3f(1.0), grimeC, saturate(runs * 0.7 + wash * 0.55));
  alb *= mix(vec3f(1.0), grimeC, film * 0.75);
  let alg = saturate(smoothstep(0.4, 0.9, damp + (rm.g - 0.5) * 0.4 + moss * 0.5) * (dep * 0.7 + runs * 0.5 + depB * 0.4)) * min(kGrime, 1.5);
  alb = mix(alb, mix(vec3f(0.04, 0.05, 0.02), vec3f(0.09, 0.105, 0.05), light) * (0.8 + 0.4 * rm.g), saturate(alg) * 0.55);
  alb = mix(alb, mix(vec3f(0.07, 0.062, 0.05), vec3f(0.13, 0.115, 0.09), light), soil * 0.5);
  let rusty = max(runs, wash * 0.6) * smoothstep(0.4, 0.9, water + damp * 0.4) * (0.3 + 0.7 * exp(-drop / 0.6)) * clus * min(kRust, 1.5);
  alb = mix(alb, stainC, saturate(rusty) * mix(0.5, 0.75, light));
  let dirt = saturate(max(film, max(runs * 0.6, soil)));
  rough = mix(rough, 0.72, dirt * 0.8);

  alb *= 1.0 + mix(0.05, 0.14, light) * min(kGrime, 1.5);

  let wetF = saturate(smoothstep(0.55, 1.0, water + wet0) * runs + wet0 * 0.6);
  alb = mix(alb, wetAlbedo(alb, 0.1 + 0.4 * coreL), wetF * 0.5);
  rough = mix(rough, 0.26, wetF * 0.7);

  var g = (ch.xy - 0.5) * 2.0 * 0.55 * mid * kFine * (1.0 - 0.5 * coreL);
  g += (sh.xy - 0.5) * 2.0 * 0.5 * near * kFine * saturate(scr * 2.0 + craze);
  if (near > 0.0 && e > 0.004) {
    let st = max(1.5 / 1024.0, fp * S);
    let lod = log2(max(fp * S * 1024.0, 1.0));
    let a1 = srfNaveIronCut(srfLod(cq + vec2f(st, 0.0), srfNaveIronCoat + 1, lod).r, e * 1.7, 0.01, 0.0);
    let a2 = srfNaveIronCut(srfLod(cq + vec2f(0.0, st), srfNaveIronCoat + 1, lod).r, e * 1.7, 0.01, 0.0);
    g += (vec2f(a1, a2) - topL) * 0.5 * near;
  }
  let n = norm_safe(n0 - T * g.x - B * g.y);

  var ind = 0.0; var spk = 1.0; var shadow = 0.0;
  let gloss = saturate(1.0 - (rough - 0.3) * 2.4) * (1.0 - coreL);
  rough = mix(0.52, rough, saturate(kSheen));
  let a2r = rough * rough; let aa = sqrt(sqrt(saturate(a2r * a2r + kvar + thin * far * 0.02)));
  rough = max(aa, 0.25);

  let occN = saturate(cav * 0.8 + 0.25 * saturate(-curv));
  let occ = (1.0 - 0.5 * occN * min(kForm, 1.6)) * (1.0 - 0.25 * zCrowd * min(kForm, 1.6));
  let ao = si.col.a * (1.0 - 0.5 * occN * min(kForm, 1.6)) * (1.0 - 0.12 * coreL * mid);
  shadow = saturate(0.1 * coreL * near);

  let R = reflect(-V, n);
  let nv = max(dot(n, V), 0.02);
  var sheen = vec3f(0.0);
  if (F.probeMin.w > 0.5) {
    let ps = probeFetch(wp, n0);
    let c0 = max(luma(ps.c0.rgb), 1e-3);
    let L1 = vec3f(luma(ps.cx.rgb), luma(ps.cy.rgb), luma(ps.cz.rgb)) / c0;
    let dl = dot(L1, n);
    let steady = 1.0 - 0.5 * thin * far;
    ind = clamp(dl * 1.3 * kForm * steady, -0.5, 0.7) + 0.12 * kForm;
    let soft = rough;
    let vis = clamp(ps.vis.x + dot(ps.vis.yzw, R) * 1.5, 0.0, 1.0);
    let env = srfNaveIronEnv(wp, R, soft);
    let sunAz = normalize(vec3f(F.sunDir.x, 0.25, F.sunDir.z));
    let key = pow(saturate(dot(R, sunAz) * 0.5 + 0.5), 6.0);
    let dom = pow(saturate(dot(R, normalize(L1 + vec3f(0.0, 0.05, 0.0)))), 3.0);
    let rad = max(ps.c0.rgb + 1.3 * (ps.cx.rgb * R.x + ps.cy.rgb * R.y + ps.cz.rgb * R.z), vec3f(0.0)) * F.misc.y;
    let fr = 0.06 + 0.16 * pow(1.0 - nv, 3.0);
    let lobe = (env * (0.5 + vis) * 0.35 + key * 1.8 + dom * 2.0);
    let body = 1.0 - 0.65 * thin * (0.4 + 0.6 * smoothstep(0.004, 0.015, fp));
    let amt = gloss * (1.0 - 0.8 * occN) * body * kSheen * ao;
    sheen = mix(vec3f(luma(rad)), rad, 0.8) * fr * lobe * amt * mix(0.9, 1.5, light) * stormAmb();
    spk = mix(1.0, 0.8, saturate(kSheen));
  }
  s.albedo = max(alb, vec3f(0.0)); s.roughness = rough; s.specular = mix(0.43, 0.5, saturate(kSheen)) * (1.0 - 0.4 * coreL);
  s.ao = ao; s.n = n; s.emissive = sheen * 0.0; ind = 0.0; spk = 1.0;
  s.model = vec4f(0.0, 0.0, clamp(mix(-0.4, 0.2, wetF) - 0.3 * dirt, -1.0, 0.5), 6.0);
  srfAdd(&s, shadow, ind, spk - 1.0);
  let dbg = srfNaveIronD(6);
  if (dbg > 0.5) {
    var c = Z.xyz;
    if (dbg > 1.5) { c = vec3f(exp(-drop * 4.0), exp(-rise * 4.0), tall); }
    if (dbg > 2.5) { c = vec3f(edge, cav, thin); }
    if (dbg > 3.5) { c = vec3f(tone, zCrowd, e * 5.0); }
    if (dbg > 4.5) { c = vec3f(ind + 0.5, luma(sheen) * F.misc.x, gloss); }
    if (dbg > 5.5) { s.albedo = vec3f(0.0); s.emissive = sheen; s.aux = vec4f(1.0, -1.0, -1.0, 2.0); s.model = vec4f(0.0, 0.0, -1.0, 6.0); return s; }
    s.albedo = vec3f(0.0); s.emissive = c * 0.5 / F.misc.x; s.specular = 0.0; s.aux = vec4f(1.0, -1.0, -1.0, 2.0); s.model = vec4f(0.0, 0.0, -1.0, 6.0);
  }
  return s;
}
`;
