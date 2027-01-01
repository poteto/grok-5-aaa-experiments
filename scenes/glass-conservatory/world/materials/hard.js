import { L, FONT_PTS } from '../layout.js';
import { SURFMAP } from '../surfmap.js';
import { WETFLOOR_WGSL, WETFLOOR_POST } from './wetfloor.js';
import { fx, HIT, SPRAY, LIB } from './lib.js';
export const hard = (body, gloss = 0.3) =>
  LIB +
  /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let wp = si.wp; let uv = proj(wp, si.n);
  let wear = si.extra.x; let moss = si.extra.y; var wet = si.extra.z; let rnd = si.extra.w;
  let A = D((wp.xz + vec2f(wp.y * 0.7, -wp.y * 0.6)) * 0.23 + rnd * 3.7); let B = D(uv * 1.1 + rnd * 5.3);
  let C = D(uv * 4.3 + 0.37);
  var alb = si.col.rgb; var rough = 0.8; var ao = 1.0; var por = 0.6; var n = si.n; var spec = 0.5;
  ${body}
  // moss creeps out of damp hollows and settles on upward faces
  let mk = smoothstep(0.45, 0.7, moss * 0.6 + (A.r - 0.5) * 0.9 + (B.r - 0.5) * 0.5 + si.n.y * 0.12 - 0.12) * smoothstep(0.0, 0.15, moss);
  alb = mix(alb, mossCol(B.b, C.g), mk); rough = mix(rough, 0.9, mk); ao *= 1.0 - mk * (0.3 - 0.3 * C.g);
  wet = clamp(wet + (A.r - 0.5) * 0.5 * smoothstep(0.0, 0.3, wet), 0.0, 1.0) * (1.0 - s.metalness);
  alb = mix(alb, wetAlbedo(alb, por), wet * 0.85);
  rough = min(rough, mix(rough, max(0.23, ${gloss} + 0.25 * B.r), smoothstep(0.4, 1.0, wet) * (1.0 - mk * 0.6) * smoothstep(${fx(L.water)}, ${fx(L.water + 0.03)}, wp.y)));
  s.albedo = alb; s.roughness = rough; s.ao = ao * (0.5 + 0.5 * si.col.a); s.specular = spec; s.n = n;
  return s;
}`;

export const S = {
  iron: hard(/* wgsl */ `
  alb *= 0.85 + 0.3 * A.r;
  rough = 0.42 + 0.2 * B.r + 0.1 * C.g; spec = 0.4;
  let chipN = B.r * 0.55 + C.g * 0.25 + A.r * 0.3 + wear * 0.28;
  let chip = smoothstep(0.74, 0.76, chipN);
  let rust = smoothstep(0.66, 0.78, chipN) * (0.4 + 0.6 * A.g);
  let streak = DL(vec2f(uv.x * 3.0, uv.y * 0.25)).r;
  alb = mix(alb, vec3f(0.075, 0.036, 0.016), clamp(rust * 0.8 + smoothstep(0.6, 0.8, streak) * wear * 0.6, 0.0, 1.0));
  alb = mix(alb, vec3f(0.09, 0.04, 0.018) * (0.6 + 0.8 * C.g), chip);
  rough = mix(rough, 0.85, max(chip, rust * 0.6)); por = 0.1;
  n = relief(n, wp, uv, (C.rg - 0.5) * 0.03);`),
  brick: hard(/* wgsl */ `
  var q = vec2f(uv.x / 0.2275, uv.y / 0.075);
  let row = floor(q.y); q.x += 0.5 * row + hash11(row) * 0.06;
  let fl = step(0.7, abs(si.n.y));
  let id = floor(q); let f = fract(q) ;
  let e = min(min(f.x, 1.0 - f.x) * 0.2275, min(f.y, 1.0 - f.y) * 0.075) + (C.g - 0.5) * 0.004 + (B.r - 0.5) * 0.005;
  let fw = max(length(fwidth(uv)) * 0.7, 0.0015);
  let mortar = (1.0 - smoothstep(0.004 - fw, 0.006 + fw, e)) * clamp(0.012 / fw, 0.2, 1.0) * (1.0 - fl);
  let r1 = hash12(id + 3.1); let r2 = hash12(id * 1.7 + 9.2);
  let T = DL(uv * 0.9 + r1 * 7.0); let T2 = DL((uv + vec2f(0.003, 0.003)) * 0.9 + r1 * 7.0);
  var bc = alb * (0.65 + 0.7 * r1);
  bc = mix(bc, bc * vec3f(0.55, 0.6, 0.75), step(0.86, r2));
  bc = mix(bc, vec3f(luma(bc)) * 1.15, step(r2, 0.2) * 0.5);
  bc *= (0.7 + 0.6 * T.r) * (0.8 + 0.4 * C.g) * (0.75 + 0.5 * A.r);

  let wash = smoothstep(0.52, 0.7, DL(uv * 0.07).r + (uv.y - 3.0) * 0.05 + (B.r - 0.5) * 0.3) * (1.0 - fl);
  bc = mix(bc, vec3f(0.30, 0.28, 0.23) * (0.7 + 0.5 * T.r), wash * 0.55);
  let streak = DL(vec2f(uv.x * 0.9, uv.y * 0.08)).r;
  bc *= 1.0 - 0.35 * smoothstep(0.5, 0.8, streak);
  alb = mix(bc, vec3f(0.15, 0.14, 0.12) * (0.7 + 0.5 * C.g), mortar * 0.85);
  ao = 1.0 - 0.45 * mortar; rough = 0.88; por = 0.9;
  let bev = (1.0 - smoothstep(0.004, 0.016, e)) * (1.0 - fl) * clamp(0.012 / fw, 0.0, 1.0);
  let ex = (min(f.x, 1.0 - f.x) * 0.2275 < min(f.y, 1.0 - f.y) * 0.075);
  let dirE = select(vec2f(0.0, sign(f.y - 0.5)), vec2f(sign(f.x - 0.5), 0.0), ex);
  n = relief(n, wp, uv, dirE * bev * 0.7 + vec2f(T2.r - T.r, T2.g - T.g) * 5.0 + (vec2f(r1, r2) - 0.5) * 0.12);`),
  wood: hard(/* wgsl */ `
  let g1 = D(vec2f(si.uv.x * 2.5, si.uv.y * 0.12) + rnd * 4.0); let g2 = D(vec2f(si.uv.x * 9.0, si.uv.y * 0.5) + rnd);
  let grain = g1.r * 0.6 + g2.r * 0.4;
  alb *= 0.6 + 0.8 * grain;
  alb = mix(alb, vec3f(luma(alb)) * 1.2, 0.25 + wear * 0.4);
  rough = 0.75 - wear * 0.2; n = relief(n, wp, si.uv, vec2f((g2.r - 0.5) * 0.25, 0.0));`),
  clay: hard(/* wgsl */ `
  alb *= 0.8 + 0.4 * B.r + (C.g - 0.5) * 0.2;
  let lime = smoothstep(0.55, 0.75, A.r * 0.6 + B.r * 0.5 + wear * 0.2);
  alb = mix(alb, vec3f(0.36, 0.32, 0.27), lime * 0.5); rough = 0.85; por = 1.0;
  n = relief(n, wp, si.uv, vec2f(0.0, sin(si.uv.y * 900.0) * 0.02));`),
  metal: hard(/* wgsl */ `
  s.metalness = 0.9; alb *= 0.75 + 0.5 * B.r; rough = 0.3 + 0.3 * A.r + wear * 0.2;
  alb = mix(alb, alb * 0.5, smoothstep(0.55, 0.75, C.g * 0.5 + A.r * 0.6));`),
  matte: hard(`alb *= 0.9 + 0.2 * B.r; rough = 0.8 - wear * 0.3;`),
  glossy: hard(`alb *= 0.92 + 0.16 * B.r; rough = 0.28 + wear * 0.3 + (C.g - 0.5) * 0.1; por = 0.1;`),
};

export const TLIB = /* wgsl */ `
fn nz4(p: vec2f) -> vec4f { return saturate((tnoise4(p) - 0.5) * 1.7 + 0.5); }
struct MapO { n: vec3f, h: f32, c: f32, col: vec3f, r: f32 };
fn finish(n: vec3f, g: vec3f, hc: vec2f, cr: vec4f) -> MapO { var o: MapO; o.n = norm_safe(n - g); o.h = hc.x; o.c = hc.y; o.col = cr.rgb * 2.0; o.r = cr.a - 0.5; return o; }
fn tN(p: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(matTex1, anisoSamp, p, dx, dy); }
fn tC(p: vec2f, dx: vec2f, dy: vec2f) -> vec4f { return textureSampleGrad(matTex0, anisoSamp, p, dx, dy); }

fn triS(wp: vec3f, n: vec3f, sc: f32, k: f32, o: vec2f) -> MapO {
  var w = pow(abs(n) + 1e-4, vec3f(6.0)); w /= (w.x + w.y + w.z); w = max(w - 0.04, vec3f(0.0)); w /= (w.x + w.y + w.z);
  let p = wp * sc; let dx = dpdx(p); let dy = dpdy(p);
  var g = vec3f(0.0); var hc = vec2f(0.0); var cr = vec4f(0.0);
  if (w.x > 0.0) { let q = p.zy + o; let a = tN(q, dx.zy, dy.zy); g += vec3f(0.0, a.y - 0.5, a.x - 0.5) * w.x; hc += a.zw * w.x; cr += tC(q, dx.zy, dy.zy) * w.x; }
  if (w.y > 0.0) { let q = p.xz + o + 0.31; let a = tN(q, dx.xz, dy.xz); g += vec3f(a.x - 0.5, 0.0, a.y - 0.5) * w.y; hc += a.zw * w.y; cr += tC(q, dx.xz, dy.xz) * w.y; }
  if (w.z > 0.0) { let q = p.xy + o + 0.67; let a = tN(q, dx.xy, dy.xy); g += vec3f(a.xy - 0.5, 0.0) * w.z; hc += a.zw * w.z; cr += tC(q, dx.xy, dy.xy) * w.z; }
  g = (g - n * dot(g, n)) * 2.0 * k;
  return finish(n, g, hc, cr);
}
fn cushion(p: vec2f) -> f32 { return vnoise(p) * 0.55 + vnoise(p * 2.7 + 5.0) * 0.3 + vnoise(p * 7.1 + 9.0) * 0.15; }
`;
export const tex_ = (body, gloss = 0.3, per = 'si.extra.w', post = '') =>
  TLIB +
  (post ? WETFLOOR_WGSL : '') +
  /* wgsl */ `
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let wp = si.wp; let an = abs(si.n); let up = an.y > an.x && an.y > an.z;
  let uv = select(select(wp.xy, wp.zy, an.x > an.z), wp.xz, up);
  let wear = si.extra.x; let moss = si.extra.y; var wet = si.extra.z; let rnd = ${per};
  let A = nz4((wp.xz + vec2f(wp.y * 0.7, -wp.y * 0.6)) * 0.23 + rnd * 3.7); let B = nz4(uv * 1.3 + rnd * 5.3);
  let fpx = length(fwidth(wp)); let fine = 1.0 - smoothstep(0.004, 0.015, fpx);
  var alb = si.col.rgb; var rough = 0.8; var ao = 1.0; var por = 0.6; var spec = 0.5; var hold = 0.0;
  ${body}
  var n = Q.n; rough += Q.r;
  // moss creeps out of damp hollows and settles on upward faces
  let m0 = moss * 0.6 + (A.r - 0.5) * 0.9 + (B.r - 0.5) * 0.5 + si.n.y * 0.12 - 0.12 + hold - (Q.h - 0.5) * 0.25;
  var mk = 0.0;
  if (moss > 0.0 && m0 > 0.3) {
    let cu = mix(0.5, cushion(uv * 45.0), 0.3 + 0.7 * fine); let fr = mix(0.5, vnoise(uv * 420.0), fine);
    let tuft = mix(0.5, vnoise(uv * 160.0 + 3.1), fine);
    let film = smoothstep(0.33, 0.6, m0) * smoothstep(0.0, 0.15, moss);
    alb = mix(alb, alb * vec3f(0.55, 0.65, 0.4), film * 0.6);
    mk = smoothstep(0.46, 0.7, m0 + (cu - 0.5) * 0.5 + (tuft - 0.5) * 0.3 + (fr - 0.5) * 0.2 + (0.6 - Q.c) * 0.3) * smoothstep(0.0, 0.25, moss);
    let mc = mix(vec3f(0.02, 0.026, 0.009), vec3f(0.058, 0.066, 0.022), clamp(cu * 0.9 + (B.g - 0.5) * 0.6 + (tuft - 0.5) * 0.6 + (fr - 0.5) * 0.6, 0.0, 1.0));
    alb = mix(alb, mc, mk); rough = mix(rough, 0.92, mk); spec = mix(spec, 0.3, mk); ao = mix(ao, 0.65 + 0.5 * cu, mk);
    let mt = select(select(vec3f(1, 0, 0), vec3f(0, 0, 1), an.x > an.z), vec3f(1, 0, 0), up); let mb = select(vec3f(0, 1, 0), vec3f(0, 0, 1), up);
    n = norm_safe(mix(n, norm_safe(si.n + (mt * (tuft - 0.5) + mb * (fr - 0.5)) * 1.0), mk * 0.6));
  }
  wet = clamp(wet + (A.r - 0.5) * 0.5 * smoothstep(0.0, 0.3, wet), 0.0, 1.0);
  alb = mix(alb, wetAlbedo(alb, por), wet * 0.85);
  let wk = saturate(wet + (0.5 - Q.h) * 0.3 * step(0.05, wet));
  rough = min(rough, mix(rough, max(0.23, ${gloss} + 0.25 * B.r), smoothstep(0.4, 1.0, wk) * (1.0 - mk * 0.6) * smoothstep(${fx(L.water)}, ${fx(L.water + 0.03)}, wp.y)));
  ${post}
  s.albedo = max(alb, vec3f(0.0)); s.roughness = rough; s.ao = saturate(ao) * (0.5 + 0.5 * si.col.a); s.specular = spec; s.n = n;
  return s;
}`;

const G = (k, m = 1) => (m / SURFMAP[k][1]).toFixed(3),
  TS = (k) => (1 / SURFMAP[k][0]).toFixed(3);
Object.assign(S, {
  stone: tex_(
    /* wgsl */ `
  let Q = triS(wp, si.n, ${TS('stone')}, mix(${G('stone', 1.3)}, ${G('stone', 0.9)}, smoothstep(0.1, 0.3, wp.y)) * (1.0 - wear * 0.5), vec2f(rnd * 3.1, rnd * 1.7));
  alb *= (0.85 + 0.3 * A.r) * Q.col * (0.85 + 0.25 * Q.c) * 0.72;
  alb = mix(alb, vec3f(luma(alb)), 0.35);
  let vert = 1.0 - an.y;
  let drip = nz4(vec2f(uv.x * 3.0, uv.y * 0.3)).r;
  alb *= 1.0 - 0.25 * smoothstep(0.5, 0.8, drip) * vert;
  alb = mix(alb, alb * vec3f(1.1, 1.0, 0.86), smoothstep(0.35, 0.65, B.r * 0.6 + A.r * 0.5 - 0.05));

  alb *= 1.0 - 0.3 * smoothstep(0.5, 0.75, drip + (0.6 - Q.c) * 0.5 - 0.05) * vert * smoothstep(2.6, 0.2, wp.y);
  let fd0 = length(wp.xz - vec2f(${fx(FONT_PTS.bowl[0])}, ${fx(FONT_PTS.bowl[2])}));
  if (fd0 < 1.6) {
    let belowSpout = 1.78 - wp.y; let dsp = length(wp.xz - vec2f(${fx(FONT_PTS.at(0.5, 0)[0])}, ${fx(FONT_PTS.at(0.5, 0)[2])}));
    let seep = smoothstep(0.0, 0.08, belowSpout) * (1.0 - smoothstep(0.1, 0.32 + belowSpout * 0.25, dsp + (drip - 0.5) * 0.3)) * step(0.0, belowSpout);
    wet = max(wet, seep * (0.55 + 0.4 * drip));
    let calc = smoothstep(0.62, 0.8, nz4(vec2f(uv.x * 5.0, uv.y * 0.4) + 0.5).g + (Q.c - 0.6) * 0.4) * (1.0 - smoothstep(0.6, 1.6, fd0)) * (1.0 - smoothstep(1.75, 1.9, wp.y)) * vert * (1.0 - wet);
    alb = mix(alb, vec3f(0.3, 0.29, 0.25), calc * 0.35);
  }
  alb = mix(alb, alb * 1.2 + 0.015, wear * 0.5 * smoothstep(0.55, 0.7, Q.c));
  ao = 0.65 + 0.35 * smoothstep(0.3, 0.65, Q.c);
  rough = 0.8 - wear * 0.3; por = 0.6;
  { let soak = (1.0 - smoothstep(0.5, 1.4, length(wp.xz - ${HIT}) + (A.r - 0.5) * 0.5 + (drip - 0.5) * 0.2)) * (1.0 - smoothstep(0.15, 0.3, wp.y));
    alb *= 1.0 - 0.35 * soak * (0.7 + 0.3 * drip); rough = mix(rough, 0.6, soak); }
  ${SPRAY(0.8)}
  alb = mix(alb, vec3f(0.028, 0.032, 0.016), (1.0 - smoothstep(-0.02, 0.2, abs(wp.y - ${fx(L.water + 0.01)} + (B.r - 0.5) * 0.1 + (Q.h - 0.5) * 0.06 + (drip - 0.5) * 0.1))) * mix(0.45, 0.7, smoothstep(0.35, 0.7, B.g)));
  let alg = smoothstep(0.45, 1.0, wet) * smoothstep(0.35, 0.65, B.r + (0.58 - Q.c));
  alb = mix(alb, vec3f(0.03, 0.036, 0.016), alg * 0.5);`,
    0.2,
  ),
  rock: tex_(
    /* wgsl */ `
  let Q = triS(wp, si.n, ${TS('rock')}, ${G('rock', 0.9)}, vec2f(rnd * 7.1, rnd * 3.9));
  alb *= (0.8 + 0.4 * A.r) * Q.col * (0.75 + 0.42 * Q.c) * 0.85;
  alb = mix(alb, vec3f(0.16, 0.16, 0.13) * Q.col, smoothstep(0.64, 0.72, B.r + (Q.h - 0.5) * 0.3 + A.g * 0.08) * 0.3 * saturate(si.n.y + 0.5));
  ao = 0.6 + 0.4 * smoothstep(0.3, 0.65, Q.c); rough = 0.85; por = 0.8; spec = 0.45; hold = (0.6 - Q.c) * 0.3;
  ${SPRAY(0.75)}
  alb = mix(alb, vec3f(0.026, 0.032, 0.013), (1.0 - smoothstep(0.0, 0.12, abs(wp.y - ${fx(L.water + 0.02)} + (B.r - 0.5) * 0.1 + (Q.h - 0.5) * 0.05))) * 0.6);`,
    0.22,
  ),
  pave: tex_(
    /* wgsl */ `
  let ang = rnd * 6.283; let Rm = mat2x2f(cos(ang), sin(ang), -sin(ang), cos(ang));
  let rp = Rm * uv * ${TS('pave')} + rnd * 5.1; let rx = dpdx(rp); let ry = dpdy(rp);
  let a0 = tN(rp, rx, ry); let c0 = tC(rp, rx, ry);
  let polish = smoothstep(0.2, 0.9, wear + (a0.z - 0.5) * 0.5);
  let sg = transpose(Rm) * ((a0.xy - 0.5) * 2.0) * ${G('pave', 1.7)} * mix(1.0, 0.5, polish);
  let g3 = select(select(vec3f(sg, 0.0), vec3f(0.0, sg.y, sg.x), an.x > an.z), vec3f(sg.x, 0.0, sg.y), up);

  let bq = rp * 0.43 + 0.37; let bx = rx * 0.43; let by = ry * 0.43; let a1 = tN(bq, bx, by); let c1 = tC(bq, bx, by);
  let sg1 = transpose(Rm) * ((a1.xy - 0.5) * 2.0) * ${G('pave', 2.0)};
  let g4 = select(vec3f(0.0), vec3f(sg1.x, 0.0, sg1.y), up);
  let Q = finish(si.n, g3 + g4 * (1.0 - 0.5 * polish), vec2f(a0.z * 0.5 + a1.z * 0.5, 0.6 + (a0.w + a1.w - 1.2) * 1.2), vec4f(0.5 + (c0.rgb - 0.5) * 1.5 + (c1.rgb - 0.5) * 1.6, c0.a));

  let st1 = tnoise4(rp * vec2f(0.35, 0.8) + 0.2).r - 0.5; let st2 = tnoise4(rp.yx * 1.3).g - 0.5;
  alb *= 1.0 + st1 * 0.7 + st2 * 0.35;
  alb = mix(alb, alb * vec3f(1.1, 1.0, 0.85), saturate(st1 * 3.0 + 0.2));
  alb *= (0.82 + 0.36 * rnd) * (0.85 + 0.3 * A.r) * Q.col;
  alb = mix(alb, alb * vec3f(0.95, 1.0, 1.08), fract(rnd * 7.3));
  alb = mix(alb * vec3f(0.8, 0.78, 0.74), alb * 1.08, polish);
  alb *= 0.78 + 0.36 * Q.c; hold = (0.6 - Q.c) * 0.4;
  ao = 0.75 + 0.25 * smoothstep(0.3, 0.62, Q.c);
  rough = mix(0.85, 0.5, polish); por = 0.5;`,
    0.3,
    'si.extra.w',
    WETFLOOR_POST,
  ),
  soil: tex_(
    /* wgsl */ `
  let Q = triS(wp, si.n, ${TS('soil')}, ${G('soil', 0.9)}, vec2f(0.0));
  alb *= (0.75 + 0.5 * A.r) * mix(vec3f(luma(Q.col)), Q.col, 0.7) * (0.7 + 0.5 * Q.c);
  ao = 0.6 + 0.4 * smoothstep(0.3, 0.65, Q.c); rough = 0.92; por = 1.0; spec = 0.3; hold = (0.6 - Q.c) * 0.3;
  wet *= 0.7;`,
    0.3,
    '0.5',
  ),
});
