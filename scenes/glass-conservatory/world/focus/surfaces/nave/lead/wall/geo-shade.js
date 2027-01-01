import { BW, BH, PANELS, TW, TH, TX3, Q, MAP } from './geo-plan.js';
const f = (v) => (+v).toFixed(5);
const P = 'srfNaveBrickGeo';
const END = PANELS.find((p) => p.kind === 1);

export const vertex = (K) => /* wgsl */ `
fn materialVertex(v: VIn, inst: Instance, wp: vec3f, n: vec3f) -> vec3f {
  let code = i32(v.wind.z + 0.5); let pi = code % 8; let mode = code / 8;
  let sheet = pi == ${END.i};
  let N = select(vec3f(1.0, 0.0, 0.0), vec3f(0.0, 0.0, 1.0), sheet);
  let k = clamp(${K.k}, 0.0, 2.0) * max(1.0 + ${K.d(0)}, 0.0);
  vN = N;
  if (mode == 3) { vN = vec3f(0.0, 0.0, sign(n.z)); }
  vVary = vec4f(select(n.z, n.x, sheet), n.y, v.wind.y, v.wind.z);
  let pier = pi == 2 || pi == 3;
  let farV = 1.0 - smoothstep(-24.2, -22.0, wp.z);
  let kk = select(min(k, 1.0) * 1.15 + mix(1.3, 0.9, farV) * clamp(k - 1.0, 0.0, 0.8), 1.0, pier);
  let st = select(0.0, clamp(k - 1.0, -0.6, 0.8) * 1.0, pier);
  return wp + N * (v.wind.x * kk) + vec3f(0.0, 0.0, v.wind.w * st);
}`;

const panelFn =
  () => `fn ${P}P(i: i32) -> vec4f { switch i { ${PANELS.map((p) => `case ${p.i}: { return vec4f(${f(p.u0)}, ${p.r0}.0, ${p.tx}.0, ${p.ty}.0); }`).join(' ')} default: { return vec4f(0.0); } } }
fn ${P}Rows(i: i32) -> i32 { switch i { ${PANELS.map((p) => `case ${p.i}: { return ${p.rows}; }`).join(' ')} default: { return 1; } } }`;

export const lib = (L) => /* wgsl */ `
const ${P}B = vec2f(${f(BW)}, ${f(BH)});
${panelFn()}
var<private> ${P}M: f32;
var<private> ${P}M0: f32;
var<private> ${P}G: f32;
var<private> ${P}Own: f32;
var<private> ${P}Dx: vec2f;
var<private> ${P}Dy: vec2f;
var<private> ${P}Ind: f32;
var<private> ${P}Sun: f32;
var<private> ${P}Tint: vec3f;
var<private> ${P}Mix: f32;
var<private> ${P}Tone: vec4f;
var<private> ${P}Var: f32;
var<private> ${P}Bev: f32;
var<private> ${P}NoPit: bool;
fn ${P}T(i: i32) -> f32 { return max(1.0 + srfNaveBrickWallD(i), 0.0) * select(1.0, 0.5, i == 4); }
fn ${P}K() -> f32 { return clamp(srfNaveBrickWallK(), 0.0, 2.0) * ${P}T(0); }
struct ${P}C {
  h: f32, t: vec2f, bed: f32, jw: f32, chip: f32, cs: f32, l: vec2f, wear: f32, act: f32, ok: f32, wt: f32, gap: f32, lost: f32, zone: f32
};
fn ${P}Tc(pi: i32, q: vec2f) -> vec4f {
  let Pn = ${P}P(pi);
  let row = floor(q.y / ${f(BH)}); let x = q.x / ${f(BW)} + 0.5 * row; let col = floor(x);
  let ci = col - floor(Pn.x / ${f(BW)} + 0.5 * row); let ri = row - Pn.y;
  let ok = ci >= 0.0 && ci < ${TW}.0 && ri >= 0.0 && ri < f32(${P}Rows(pi));
  return vec4f(Pn.z + clamp(ci, 0.0, ${TW - 1}.0), Pn.w + clamp(ri, 0.0, ${TH - 1}.0), select(0.0, 1.0, ok), 0.0);
}
fn ${P}Loc(q: vec2f) -> vec2f {
  let y = q.y / ${f(BH)}; let row = floor(y); return vec2f(fract(q.x / ${f(BW)} + 0.5 * row), y - row) * ${P}B;
}
fn ${P}Cell(pi: i32, q: vec2f) -> ${P}C {
  var o: ${P}C; let c = ${P}Tc(pi, q); let tc = vec2i(c.xy);
  o.l = ${P}Loc(q); o.ok = c.z;
  let a = textureLoad(srfTex, tc, ${L + 1}, 0).rgb; let b = textureLoad(srfTex, tc + vec2i(${TW}, 0), ${L + 1}, 0).rgb;
  o.h = (a.x * 2.0 - 1.0) * ${f(Q.h)}; o.t = (a.yz * 2.0 - 1.0) * ${f(Q.t)};
  o.bed = (b.x * 2.0 - 1.0) * ${f(Q.h)}; o.jw = b.y * ${f(Q.jw)};
  let cb = floor(b.z * 255.0 + 0.5); o.chip = floor(cb / 64.0); o.cs = (cb - o.chip * 64.0) / 63.0 * 0.05;
  o.wear = textureLoad(srfTex, tc, ${L}, 0).z;
  o.act = textureLoad(srfTex, tc + vec2i(${TW}, 0), ${L}, 0).z;
  let t3 = tc + vec2i(0, ${TX3}); let x = textureLoad(srfTex, t3, ${L + 1}, 0).rgb;
  o.wt = x.x; o.gap = x.y * ${f(Q.gap)}; o.lost = x.z; o.zone = textureLoad(srfTex, t3, ${L}, 0).z;
  return o;
}
fn ${P}E(o: ${P}C) -> vec2f { return vec2f(min(o.l.x, ${P}B.x - o.gap - o.l.x), min(o.l.y, ${P}B.y - o.l.y)) - o.jw; }

fn ${P}In(o: ${P}C) -> f32 {
  let e = ${P}E(o); var d = min(e.x, e.y);
  if (o.cs > 0.0) {
    let cx = select(o.l.x, ${P}B.x - o.l.x, o.chip == 1.0 || o.chip == 2.0) - o.jw;
    let cy = select(o.l.y, ${P}B.y - o.l.y, o.chip >= 2.0) - o.jw;
    d = min(d, (cx / 1.5 + cy / 0.8 - o.cs) * 0.7);
  }
  return d;
}
fn ${P}Face(o: ${P}C) -> f32 { return max(o.h + dot(o.t, o.l - ${P}B * 0.5), o.bed + 0.002); }
fn ${P}Nb(pi: i32, q: vec2f) -> vec2f {
  let tc = vec2i(${P}Tc(pi, q).xy);
  return vec2f((textureLoad(srfTex, tc, ${L + 1}, 0).x * 2.0 - 1.0) * ${f(Q.h)}, textureLoad(srfTex, tc + vec2i(0, ${TX3}), ${L + 1}, 0).x);
}
fn ${P}Pit(uv: vec2f, l: i32, l2: vec2f, nl: f32, h: f32, depth: f32, lod: f32) -> f32 {
  if (nl <= 0.0) { return 0.0; }
  var o = 0.0; let run = l2 * depth / max(nl, 0.2);
  if (${P}NoPit) { return 0.0; }
  for (var i = 0; i < 2; i++) {
    let t = 0.12 + 0.3 * f32(i); let hs = srfLod(uv + run * t, l, lod).z; o = max(o, saturate((hs - h - t) * 8.0));
  }
  return o;
}

fn ${P}X(pi: i32, q: vec2f) -> vec4f {
  let c = ${P}Tc(pi, q); if (c.z < 0.5) { return vec4f(0.0); }
  let tc = vec2i(c.xy) + vec2i(${TW}, ${TX3}); let x = textureLoad(srfTex, tc, ${L + 1}, 0).rgb;
  return vec4f((x.x * 2.0 - 1.0) * ${f(Q.h)}, (x.y * 2.0 - 1.0) * ${f(Q.t)}, x.z, textureLoad(srfTex, tc, ${L}, 0).z);
}

fn ${P}H(pi: i32, q: vec2f, h0: f32) -> f32 {
  let c = ${P}Tc(pi, q); if (c.z < 0.5) { return h0; }
  let tc = vec2i(c.xy); let l = ${P}Loc(q);
  let a = (textureLoad(srfTex, tc, ${L + 1}, 0).rgb * 2.0 - 1.0) * vec3f(${f(Q.h)}, ${f(Q.t)}, ${f(Q.t)});
  let b = textureLoad(srfTex, tc + vec2i(${TW}, 0), ${L + 1}, 0).rg;
  let bed = (b.x * 2.0 - 1.0) * ${f(Q.h)}; let e = min(l, ${P}B - l) - b.y * ${f(Q.jw)};
  return select(bed, max(a.x + dot(a.yz, l - ${P}B * 0.5), bed + 0.002), min(e.x, e.y) > 0.0);
}

fn ${P}Occ(pi: i32, q: vec2f, h0: f32, l: vec3f, reach: f32, soft: f32, n: i32) -> f32 {
  let run = l.xy / max(l.z, 0.2); var occ = 0.0;
  for (var i = 0; i < n; i++) {
    let t = (f32(i) + 0.5) / f32(n); let rise = reach * t * (0.3 + 0.7 * t);
    let hs = ${P}H(pi, q + run * rise, h0);
    let w = soft + rise * 0.08;
    occ = max(occ, saturate((hs - h0 - rise) / w * 0.5 + 0.5));
  }
  return occ;
}
fn ${P}Map(q: vec2f) -> vec4f {
  let m = clamp((q - vec2f(${f(END.u0)}, ${f(END.v0)})) / vec2f(${f(END.u1 - END.u0)}, ${f(END.v1 - END.v0)}), vec2f(0.01), vec2f(0.99));
  let uv = (vec2f(${MAP.x}.0, ${MAP.y}.0) + m * ${MAP.n}.0) / 1024.0;
  let a = textureSampleLevel(srfTex, repSamp, uv, ${L + 1}, 0.0).rgb * 2.0 - 1.0;
  let b = textureSampleLevel(srfTex, repSamp, uv, ${L}, 0.0).z * 2.0 - 1.0;
  return vec4f(a.xy * ${f(Q.s)}, b * ${f(Q.w)}, a.z * ${f(Q.w)});
}
`;

export function edit(src) {
  const A = 'let wp = si.wp; let uv = proj(wp, si.n);';
  if (!src.includes(A)) return null;
  const rep = (a, b) => {
    if (src.includes(a)) src = src.replace(a, () => b);
  };
  rep(A, 'let wp = si.wp; let uv = si.uv;');
  rep(
    'let wear = si.extra.x; let moss = si.extra.y; var wet = si.extra.z; let rnd = si.extra.w;',
    'let wear = 0.0; let moss = si.extra.y; var wet = si.extra.z; let rnd = select(0.37, 0.362, si.wp.z < -27.7);',
  );
  rep(
    'let fw = max(length(fwidth(uv)) * 0.7, 0.0015);',
    `let fw = max(length(abs(${P}Dx) + abs(${P}Dy)) * 0.7, 0.0015);`,
  );
  rep('let dx = dpdx(uv) * k; let dy = dpdy(uv) * k;', `let dx = ${P}Dx * k; let dy = ${P}Dy * k;`);
  rep('let nbDx = dpdx(uv); let nbDy = dpdy(uv);', `let nbDx = ${P}Dx; let nbDy = ${P}Dy;`);
  rep(
    'let nm = textureSampleGrad(matTex1, anisoSamp, t, dx, dy);',
    `let nm = textureSampleGrad(matTex1, anisoSamp, t + (mix(vec2f(0.05, 0.14), vec2f(0.95, 0.86), fr) - fr) * vec2f(0.2275, 0.075) * k * ${P}Own, dx, dy);`,
  );
  const m = src.match(/let mortar = ([^;]*);/);
  if (m)
    src = src.replace(
      m[0],
      () =>
        `let mortar0 = ${m[1]}; let mortar = select(mortar0, mix(mortar0, ${P}M * clamp(0.012 / fw, 0.45, 0.95), ${P}Mix), ${P}M >= 0.0); ${P}M0 = mortar;`,
    );
  rep(
    '(nm.xy - 0.5) * (2.1 + 2.4 * mid) * (1.0 - fl) + dirE * bev * 0.45 + grit * (0.1 + 0.25 * mid) * keep + (vec2f(r1, r2) - 0.5) * 0.14 * (1.0 - fl)',
    `((nm.xy - 0.5) * (2.1 + 2.4 * mid) * (1.0 - fl) + dirE * bev * 0.45 * (1.0 - ${P}Own) * ${P}Bev + grit * (0.1 + 0.25 * mid) * keep) * ${P}G + (vec2f(r1, r2) - 0.5) * 0.14 * (1.0 - fl) * (1.0 - 0.5 * ${P}Own)`,
  );
  rep(
    'n = bsBumpW(n, si.n, g2);',
    `n = bsBumpW(n, si.n, (g2 - (vec2f(r3, r4) - 0.5) * 0.25 * face * kR * (1.0 - gr) * 0.5 * ${P}Own) * ${P}G);`,
  );
  rep(
    'let G1 = DL(uv * 0.9 + r1 * 7.0); let broad = G1.r;',
    `let G1 = DL(uv * 0.9 + r1 * 7.0); let broad = G1.r; ${P}Tone = vec4f(r1, r2, tone, broad);`,
  );
  rep('var bc = alb * (0.65 + 0.7 * r1);', `var bc = alb * max(1.0 + (r1 - 0.5) * (0.7 + 0.35 * ${P}Var), 0.3);`);
  rep(
    'bc = mix(bc, bc * vec3f(0.55, 0.6, 0.75), step(0.86, r2));',
    `bc = mix(bc, bc * vec3f(0.55, 0.6, 0.75), step(0.86 - 0.03 * ${P}Var, r2));`,
  );
  rep(
    'bc2 *= 1.0 + (Dm.r - 0.5) * 0.8 + (H.z - 0.5) * 0.5;',
    `bc2 *= max(1.0 + ((Dm.r - 0.5) * 0.8 + (H.z - 0.5) * 0.5) * (1.0 + 0.4 * ${P}Var), 0.3);`,
  );
  rep('let por = r4;', `let por = mix(r4, 0.5, 0.7 * ${P}Own * mortar);`);
  rep('sh = max(sh, mortar * 0.35);', `sh = max(sh * (1.0 - ${P}Own), mortar * 0.35 * (1.0 - ${P}Own));`);
  rep('srfNaveStoneSh(buv, 56, l2, nl, H.z, 0.015, lod)', `${P}Pit(buv, 56, l2, nl, H.z, 0.015, lod)`);
  return src;
}

export const main = /* wgsl */ `
fn ${P}Band(x: f32, a: f32, b: f32, w: f32) -> f32 { return saturate((min(x + 0.5 * w, b) - max(x - 0.5 * w, a)) / w); }

fn ${P}End(si0: SurfaceIn, pi: i32, fp: f32, k: f32) -> Surface {
  var si = si0;
  let on = saturate(k); let up = clamp(k - 1.0, 0.0, 0.8) / 0.6;
  let mp = ${P}Map(si.uv); let q = si.uv - mp.zw * on; si.uv = q;
  var o = ${P}Cell(pi, q);
  let lost = step(0.8, o.lost);
  var zone = o.zone * o.ok; var wt = o.wt * o.ok;
  let ux = min(up, 1.0);
  if (up > 0.0) {
    let x = ${P}X(pi, q); zone = mix(zone, max(zone, x.w), ux); wt = mix(wt, max(wt, x.z), ux); o.h += x.x * ux;
    o.t.y += x.y * ux;
  }
  let live = max(smoothstep(0.05, 0.6, max(wt, zone * 0.8)), lost);
  ${P}Var = on * live * 0.8;
  ${P}G = 1.0 + 0.1 * live * on;
  ${P}Bev = 1.0 - 0.7 * live * on;
  var s = ${P}Prev(si);
  if (live <= 0.001 || on <= 0.0) { return s; }
  let w = max(fp * 0.9, 0.002);
  let l = o.l; let dU = ${P}B.y - l.y; let dD = l.y; let dR = ${P}B.x - l.x; let dL = l.x;
  var cu = ${P}Nb(pi, q + vec2f(0.0, ${P}B.y)); var cd = ${P}Nb(pi, q - vec2f(0.0, ${P}B.y));
  var cr = ${P}Nb(pi, q + vec2f(${P}B.x, 0.0)); var cl = ${P}Nb(pi, q - vec2f(${P}B.x, 0.0));
  if (up > 0.0) {
    let xu = ${P}X(pi, q + vec2f(0.0, ${P}B.y)); let xd = ${P}X(pi, q - vec2f(0.0, ${P}B.y));
    let xr = ${P}X(pi, q + vec2f(${P}B.x, 0.0)); let xl = ${P}X(pi, q - vec2f(${P}B.x, 0.0));
    cu = vec2f(cu.x + xu.x * ux, mix(cu.y, max(cu.y, xu.z), ux));
    cd = vec2f(cd.x + xd.x * ux, mix(cd.y, max(cd.y, xd.z), ux));
    cr = vec2f(cr.x + xr.x * ux, mix(cr.y, max(cr.y, xr.z), ux));
    cl = vec2f(cl.x + xl.x * ux, mix(cl.y, max(cl.y, xl.z), ux));
  }
  let kd = min(k, 1.0) + 0.5 * up;
  let sU = (cu.x - o.h) * kd; let sD = (cd.x - o.h) * kd; let sR = (cr.x - o.h) * kd; let sL = (cl.x - o.h) * kd;
  let nz = tnoise4(q * vec2f(1.6, 3.0));
  let irr = 0.55 + 0.9 * nz.r;
  let oU = max(max(wt, cu.y), saturate(abs(sU) / 0.02)); let oD = max(max(wt, cd.y), saturate(abs(sD) / 0.02));
  let oR = max(max(wt, cr.y) * 0.6, saturate(abs(sR) / 0.02));
  let oL = max(max(wt, cl.y) * 0.6, saturate(abs(sL) / 0.02));
  let jw = 0.009 * irr * (1.0 + 0.3 * up);
  let top = l.y > ${P}B.y * 0.5; let rgt = l.x > ${P}B.x * 0.5;
  let oY = select(oD, oU, top); let oX = select(oL, oR, rgt);
  let jy = mix(0.003, jw, oY); let jx = mix(0.003, jw, oX) + select(0.0, o.gap, rgt);
  let cy = ${P}Band(min(dU, dD), -jy, jy, w); let cx = ${P}Band(min(dR, dL), -jx, jx, w);
  let din = ${P}In(o);
  let chip = select(0.0, saturate(0.5 - din / w), o.cs > 0.0 && min(dU, dD) > jy && min(dR, dL) > jx);
  let cover = max(max(cy, cx), chip); let face = 1.0 - cover;

  let kT = ${P}T(1) * kd; let kC = ${P}T(3) * (1.0 + 0.6 * up); let kF = ${P}T(4) * (1.0 + 0.5 * up);
  let kS = ${P}T(2) * (1.0 + 0.7 * up);
  let key = normalize(vec3f(0.45, 0.7, 0.55));
  let sl = o.t * kT;
  let nf = normalize(vec3f(-sl - mp.xy * kT, 1.0));
  var st = 4.0 * kF * (dot(nf, key) - key.z) * mix(0.6, 1.0, face);
  st += (l.y / ${P}B.y - 0.5) * 0.0 * wt * face * kF;
  let lenU = clamp(sU * 1.6, 0.0, 0.05); let lenR = clamp(sR * 1.3, 0.0, 0.07);
  let shU = ${P}Band(dU, -0.1, lenU + 0.006, w * 1.3) * saturate(sU / 0.014) * (1.0 - 0.5 * saturate(dU / max(lenU, 0.01)));
  let shR = ${P}Band(dR, -0.1, lenR + 0.006, w * 1.3) * saturate(sR / 0.014) * (1.0 - 0.5 * saturate(dR / max(lenR, 0.01)));
  var occ = 1.2 * kS * max(shU, shR * 0.8);
  occ += 0.4 * kC * max(${P}Band(dD, -0.1, 0.014 + max(sD, 0.0), w) * saturate(sD / 0.014), ${P}Band(dL, -0.1, 0.014 + max(sL, 0.0), w) * saturate(sL / 0.014));
  let aw = max(0.012, fp);
  let eU = ${P}Band(dU, jy, jy + aw, w); let eD = ${P}Band(dD, jy, jy + aw, w); let eR = ${P}Band(dR, jx, jx + aw, w);
  let lipU = max(saturate(-sU / 0.015), 0.4 * oU * (1.0 - saturate(sU / 0.008)));
  st += 0.6 * kF * (eU * lipU + 0.5 * eR * saturate(-sR / 0.015)) * (1.0 - lost) * (0.6 + 0.8 * nz.g);
  occ += 0.6 * kC * eD * max(saturate(-sD / 0.015), 0.4 * oD);
  let jc = max(max(cy * oY, cx * max(oX, saturate(o.gap / 0.02))), chip * 0.8);
  let jd = 1.5 * jc * kC * (0.7 + 0.6 * nz.b);
  occ = max(occ, jd) + 0.3 * min(occ, jd);
  st -= occ;
  st += 0.85 * live * min(kC, 1.4 + 0.4 * up) * (0.6 + 0.4 * wt) * face;
  if (lost > 0.0) {
    let sill = ${P}Band(dD, -0.1, 0.018, w) * saturate(sD / 0.02) + 0.6 * ${P}Band(dL, -0.1, 0.022, w) * saturate(sL / 0.02);
    let hol = (2.4 + 0.8 * smoothstep(0.0, 0.06, l.y)) * (1.0 - 0.7 * saturate(sill)) * (0.85 + 0.3 * nz.g);
    st = -hol * min(kC, 1.2);
  }
  let tn = ${P}Tone; let dark = step(0.84, tn.y);
  st += ((tn.x - 0.5) * 0.6 - 0.4 * dark + 0.06 + (tn.w - 0.5) * 0.8 + (nz.a - 0.5) * 0.4) * face * (1.0 - lost);
  let sat = (s.albedo.r - s.albedo.b) / max(s.albedo.r, 1e-3);
  let pale = 1.0 - smoothstep(0.3, 0.5, sat);
  let hi = (0.9 + 0.4 * up) * (1.0 - 0.4 * pale) * (1.0 - 0.5 * dark);
  let lo = 1.9 + 0.9 * up + 2.0 * lost;
  let lim = select(lo, hi, st > 0.0);
  st = lim * st / sqrt(lim * lim + st * st) * live * on * clamp(${P}T(5), 1.0, 3.0);
  let wm = 0.07 * (0.5 * saturate(-st) + 1.5 * saturate(st * 1.5) * (0.6 + 0.6 * pale));
  ${P}Tint = vec3f(1.0 + wm * 0.6, 1.0 + wm * 0.1, 1.0 - wm * 1.6);
  ${P}Ind = exp2(st + srfNaveBrickWallD(6) * 0.5);
  s.n = normalize(s.n - vec3f(sl * face * 0.5 * live, 0.0));
  s.albedo = mix(s.albedo, s.albedo * vec3f(0.9, 0.8, 0.75), ${P}M0 * jc * live * on);
  if (lost > 0.0) { s.albedo = mix(s.albedo, mix(s.albedo, vec3f(0.07, 0.035, 0.025), 0.6), on); }
  return s;
}

fn materialSurface(si0: SurfaceIn) -> Surface {
  var si = si0;
  let code = i32(gVary.w + 0.5); let pi = code % 8; let mode = code / 8;
  let sheet = mode == 2; let side = mode == 1; let ret = mode == 3; let worn = mode == 4;
  let N = si.n;
  let T = select(vec3f(0.0, 0.0, 1.0), vec3f(1.0, 0.0, 0.0), sheet); let B = vec3f(0.0, 1.0, 0.0);
  let k = ${P}K(); let on = saturate(k);
  let up = clamp(k - 1.0, 0.0, 0.8) / 0.6;
  let farW = select(1.0 - smoothstep(-24.2, -22.0, si.wp.z), 0.0, sheet);
  let bold = select(mix(0.2, 0.3, farW) * on + up * mix(0.85, 0.6, farW), up, sheet);
  let k1 = min(k, 1.0) + 0.45 * bold;
  let w2 = vec2f(dot(si.wp, T), si.wp.y);
  let ux = dpdx(si.uv); let uy = dpdy(si.uv);
  ${P}Dx = select(dpdx(w2), ux, ret); ${P}Dy = select(dpdy(w2), uy, ret);
  ${P}Ind = 1.0; ${P}Sun = 1.0; ${P}M = -1.0; ${P}G = 1.0; ${P}Own = 0.0; ${P}M0 = 0.0; ${P}Mix = 1.0;
  ${P}Tint = vec3f(1.0); ${P}Tone = vec4f(0.5, 0.5, 1.0, 0.5); ${P}Var = on; ${P}Bev = 1.0; ${P}NoPit = false;
  if (ret) {
    ${P}Ind = 1.0; ${P}Sun = 0.5; ${P}Var = 0.0;
    if (pi == 3) { ${P}M = 0.0; ${P}Mix = 0.6; ${P}Own = 0.6; ${P}G = 0.5; }
    return ${P}Prev(si);
  }
  let la = length(${P}Dx); let lb = length(${P}Dy);
  let fp = max(min(la, lb), 0.001);
  let dist = length(F.camPos.xyz - si.wp);
  let far = select(max(smoothstep(6.5, 10.0, dist), (1.0 - smoothstep(-24.2, -22.0, si.wp.z)) * 0.8), 0.0, sheet);

  if (sheet) { return ${P}End(si, pi, fp, k * min(${P}T(5), 1.0)); }
  var q = si.uv; var broad = vec2f(0.0);
  let o = ${P}Cell(pi, q);
  let din = ${P}In(o);
  let jw = max(fp * 0.6, 0.0015);
  let cover = saturate(0.5 - din / (2.0 * jw));
  var wt = o.wt; var zone = o.zone;
  var xw = 0.0; var xt = 0.0; var xs = 0.0; var xp = 0.0;
  if (up > 0.0) {
    let ux = min(up, 1.0); let x = ${P}X(pi, q); let xu = ${P}X(pi, q + vec2f(0.0, ${P}B.y));
    zone = mix(zone, max(zone, x.w), ux); wt = mix(wt, max(wt, x.z), ux);
    xw = ux * max(wt, zone * 0.6); xt = x.y * ux; xs = (xu.x - x.x) * ux; xp = x.x * ux;
  }
  let lost = select(0.0, step(0.8, o.lost), sheet);
  let hero = step(0.2, o.lost) * (1.0 - lost);
  let live = select(mix(1.0, mix(0.5, 1.0, smoothstep(0.1, 0.7, wt)), far), mix(0.4, 1.0, smoothstep(0.1, 0.6, wt)), sheet);
  if (!sheet) {
    ${P}M = gVary.z; ${P}Own = mix(1.0, 0.5 + 0.5 * wt, far);
    ${P}Mix = mix(1.0, mix(0.5, 1.0, wt), far);
    ${P}G = 1.0 + mix(0.15, 0.1, far);
  }
  ${P}NoPit = side || far > 0.6;
  var s = ${P}Prev(si);
  let g0 = s.n - N; let bump = vec2f(dot(g0, T), dot(g0, B));

  let g = gVary.xy;
  let kT = ${P}T(1) * (min(k, 1.0) + bold * mix(0.4, 0.8, zone));
  let e = ${P}E(o);
  let sg = sign(o.l - ${P}B * 0.5);
  let mort = select(gVary.z, cover, sheet);
  let face = 1.0 - mort;
  let head = step(e.x, e.y);

  var skin = vec2f(0.0); var pit = 0.0;
  if (worn) {
    let sp = q * vec2f(5.0, 8.0) + vec2f(o.wear * 7.3, o.wt * 3.1);
    let n0 = tnoise4(sp); let n1 = tnoise(sp + vec2f(0.08, 0.0)); let n2 = tnoise(sp + vec2f(0.0, 0.08));
    skin = vec2f(n1 - n0.r, (n2 - n0.r) * 1.4) * 0.5 * mix(0.4, 1.2, o.wear) * on;
    pit = (n0.g - 0.5) * o.wear * 0.6;
  }

  var sl = vec2f(0.0); var h0 = si.extra.x; var gn: vec3f;
  broad = broad * kT;
  if (!side) {
    let gz = sqrt(max(1.0 - dot(g, g), 0.05));
    sl = select(-g / gz, o.t, sheet) * face * kT;
    if (worn) { sl = sl / (1.0 + 0.6 * max(length(sl) - 0.2, 0.0)) + skin; }
    if (up > 0.0) { sl.y += xt * face * 1.3; }
    let bw = select(mix(0.005, 0.007, far), 0.011, sheet) + fp * 0.7;
    let rim = (1.0 - smoothstep(vec2f(0.0), vec2f(bw), max(e, vec2f(0.0)))) * face;
    sl -= sg * rim * select(select(mix(vec2f(0.35, 0.5), vec2f(0.3, 0.3), far), vec2f(0.12, 0.18), worn), vec2f(0.5, 0.75) * live, sheet) * mix(0.35, 1.25, wt) * on;
    gn = normalize(vec3f(-sl - broad * 0.5, 1.0));
    if (sheet) { h0 = mix(o.bed, ${P}Face(o), face); }
  } else {
    gn = normalize(mix(vec3f(0.0, 0.0, 1.0), vec3f(g, sqrt(max(1.0 - dot(g, g), 0.0))), on * mix(0.8, mix(0.3, 0.55, wt), far)));
    sl = -gn.xy / max(gn.z, 0.3);
  }
  let bk = select(1.0, 0.3, side);
  s.n = normalize(T * (gn.x + bump.x * bk) + B * (gn.y + bump.y * bk) + N * max(gn.z, 0.2));

  var q0 = q; if (side) { q0 = q + normalize(g + vec2f(1e-4)) * 0.003; }
  let dep = min(k, 1.0) + mix(0.8, 0.5, far) * bold;
  let under = select(0.0, saturate(-g.y * 1.5), side);
  let endf = select(0.0, saturate(g.x * 1.5), side);

  let Lw = F.sunDir.xyz; let l = vec3f(dot(Lw, T), dot(Lw, B), dot(Lw, N));
  let kS = ${P}T(2);
  var sunG = 1.0;
  if (l.z > 0.05 && dep > 0.0 && !sheet) {
    let l2 = vec3f(l.xy * dep * mix(0.6, 1.35, wt) * mix(1.0, 1.5, far), l.z);
    var sh = 0.0;
    if (sunShadowCheap(si.wp + N * 0.15) > 0.01) {
      sh = ${P}Occ(pi, q0, h0 + 0.001, l2, 0.045, 0.0012 + fp * mix(0.6, 1.0, far) + 0.001 * far, select(4, 2, far > 0.5));
    }
    let band = (1.0 - smoothstep(0.0, 0.004 + 0.03 * wt * wt * (1.0 + 0.25 * bold) + fp * 0.8, ${P}B.y - o.l.y - o.jw)) * smoothstep(0.25, 0.55, wt);
    sh = max(sh, band * far);
    let deep = max(wt, hero * 0.8);
    let shK = mix(mix(0.62, 0.92, deep) * select(1.0, 0.8, pi == 2), mix(0.35, 0.84, deep), far);
    sh *= min(shK * (1.0 + mix(0.4, 0.2, far) * bold * mix(mix(0.6, 0.2, far), 1.0, max(zone, wt))), mix(0.97, 0.88, far)) * min(kS, 1.1);
    let open = saturate(o.gap / 0.012);
    sh = max(sh, mort * head * (mix(0.35, 0.65, wt) + 0.3 * open) * mix(1.0, 0.7, far) * on);
    sh = max(sh, endf * mix(mix(0.35, 0.5, wt), mix(0.22, 0.5, deep), far) * on);
    sh = max(sh, under * mix(mix(0.3, 0.15, far), mix(0.8, 0.65, far), deep) * on);
    var xl = 0.0;
    if (up > 0.0) {
      let dT = ${P}B.y - o.l.y - o.jw;
      let len = 0.006 + 0.022 * wt * wt + clamp(xs * 1.6, 0.0, 0.04);
      let b2 = (1.0 - smoothstep(len * 0.5, len + fp, dT)) * max(smoothstep(0.3, 0.7, wt), saturate(xs / 0.012));
      sh = max(sh, b2 * 0.9 * min(up, 1.0) * select(1.0, 0.0, pi == 2 || pi == 3));
      sh = max(sh, max(mort, under) * 0.9 * xw);
      sh = max(sh, endf * 0.6 * xw);
      xl = 0.55 * xw + 6.0 * max(xp, 0.0);
    }
    let gainT = mix(1.9, 1.9, far) + mix(1.0, 0.6, far) * bold;
    let ns = normalize(vec3f(-sl * gainT, 1.0));
    let nl1 = max(dot(gn, l), 0.25);
    let tg = clamp(max(dot(ns, l), 0.1) / nl1, 0.45, 1.8);
    let lift = mix(select(0.35, 0.25, pi == 2), mix(0.4, 1.05, wt), far) + mix(0.45, 0.3, far) * bold * mix(0.6, 1.0, zone) + xl;
    sunG = (1.0 - min(sh, 0.97)) * mix(1.0, tg, on * select(1.0, 0.0, side)) * (1.0 + lift * on) * (1.0 + 0.5 * pit);
  }

  let key = select(normalize(vec3f(0.12, 0.8, 0.6)), normalize(vec3f(0.45, 0.7, 0.55)), sheet);
  let kC = ${P}T(3) * (1.0 + bold * mix(0.4, 0.8, zone)); let kF = ${P}T(4) * (1.0 + 0.5 * bold);
  let rr = max(fp, 0.004);
  let kd = key.xy / key.z;
  let d1 = ${P}H(pi, q0 + kd * (0.008 + rr), h0) - h0 - (0.008 + rr);
  let d2 = ${P}H(pi, q0 + kd * 0.03, h0) - h0 - 0.03;
  let hid = max(saturate(d1 / 0.012 + 0.3), saturate(d2 / 0.03 + 0.4) * 0.8);
  let a1 = ${P}H(pi, q0 + vec2f(0.012 + rr, 0.0), h0) - h0;
  let a3 = ${P}H(pi, q0 - vec2f(0.0, 0.012 + rr), h0) - h0;
  let cav = (saturate(a1 / 0.015) * 2.0 + saturate(a3 / 0.015)) / 3.0;
  let nf = normalize(vec3f(-sl - broad, 1.0));
  let facing = select(mix(4.0, 3.6, far), 6.0, sheet) * kF;
  var stops = facing * (dot(nf, key) - key.z);
  var occ = -(hid - 0.12) * select(mix(1.0, 0.8, far), 1.3, sheet) * kF * on;
  occ -= (cav - 0.08) * select(mix(1.4, 1.0, far), 1.6, sheet) * kC * on;
  let jd = select(mix(mix(0.45, 1.2, wt), mix(0.4, 1.25, wt), far), mix(0.6, 1.8, wt), sheet);
  occ -= mort * jd * kC * on;
  occ -= under * mix(0.1, 0.5, wt) * kC * on;
  let grad = select(mix(mix(0.25, 0.55, wt), mix(0.1, 0.3, wt), far), mix(0.3, 0.8, wt), sheet);
  occ += (o.l.y / ${P}B.y - 0.5) * 0.0 * grad * face * on * kF * select(0.0, 1.0, !side);
  stops += occ * live;
  stops += 0.8 * pit;
  if (up > 0.0) {
    let dT = ${P}B.y - o.l.y - o.jw; let len = 0.008 + 0.02 * wt + clamp(xs * 1.6, 0.0, 0.04);
    let b2 = (1.0 - smoothstep(len * 0.4, len + fp, dT)) * max(smoothstep(0.3, 0.7, wt) * 0.7, saturate(xs / 0.012)) * min(up, 1.0);
    stops += (0.35 * xw - 1.1 * b2 - 0.6 * max(mort, under) * xw) * select(1.0, 0.3, pi == 2 || pi == 3);
  }
  let lim = 2.3 + 1.0 * bold ;
  stops = lim * stops / sqrt(lim * lim + stops * stops);
  let trim = srfNaveBrickWallD(6) * 0.5;
  let mean = select(mix(0.3, 0.3 * live, far), 0.55 * live, sheet) * (1.0 + 0.6 * bold);
  let tn = ${P}Tone; let dark = step(0.83, tn.y);
  let mot = tnoise4(q * vec2f(3.5, 5.0) + tn.xy * 5.0);
  let vary = ((tn.x - 0.5) * 0.55 - 0.35 * dark + 0.06 + (tn.w - 0.5) * 0.8 + (mot.r - 0.5) * 0.5 + clamp(tn.z - 1.0, -0.5, 0.5) * 0.8) * face * on * select(1.0, 0.0, sheet) * mix(0.75, 1.4, far);
  ${P}Ind = exp2(stops + mean * on + trim + vary * 0.6);
  ${P}Sun = sunG * exp2(trim + vary);

  s.ao = mix(s.ao, si.col.a, 0.5 * mix(0.8, 0.4, face) * on * live);
  s.albedo *= 1.0 + 0.12 * si.extra.w;
  let sp0 = select(-0.2, s.aux.z, s.aux.w == 2.0);
  s.aux = vec4f(select(0.0, s.aux.x, s.aux.w == 2.0) * face * select(1.0, 0.0, side), 0.0, sp0 - 0.3 * cav * live, 2.0);
  return s;
}`;

export const shade = (
  prev,
) => `${prev || `fn ${P}PrevShade(si: SurfaceIn, s: Surface) -> vec3f { return shade(si, s); }`}
fn xShade(si: SurfaceIn, s: Surface) -> vec3f {
  if (abs(si.n.x) > 0.5) { shadowRest = shadowRest + si.n * 0.004 + vec3f(0.0, -shadowRest.x * 0.8, 0.0); }
  var c = ${P}PrevShade(si, s);
  let d = max(c - gInd, vec3f(0.0)); let rest = min(c - gInd, vec3f(0.0));
  let gi = ${P}Ind * ${P}Tint;
  gInd *= gi;
  gAlb = vec4f(min(gAlb.rgb * sqrt(gi), vec3f(1.0)), gAlb.a);
  return gInd + d * ${P}Sun + rest;
}`;
