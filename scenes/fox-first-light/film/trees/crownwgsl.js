import { LOD_WGSL } from '../lod/wgsl.js';

export const patchHead = (code) =>
  code.replace(
    'lx: vec4f, ly: vec4f };',
    'lx: vec4f, ly: vec4f, cx: vec4f, cy: vec4f, cz: vec4f, cw: vec4f, cv: vec4f };',
  );

const FN = /* wgsl */ `
${LOD_WGSL}
// x: how much of this twig shows, y: how much more survivors carry
fn ntKeep(g: Strand, keep: f32) -> vec2f {
  if (keep >= 0.999) { return vec2f(1.0, 1.0); }
  let rank = (f32((g.c.y >> 16u) & 255u) + 0.5) / 256.0;
  let band = 0.2 * keep + 0.01;
  return vec2f(saturate((keep - rank) / band + 0.5), 1.0 / max(keep, 0.05));
}
fn ntClay(P: vec3f, n: vec3f, ao: f32, lv: f32) -> vec3f { return lodShade(U.lx.x, lv, P, n, ao, vec3f(0.0)); }
// Tall openings through the crowns: x is 1 where twigs stay, 0 in an opening.
fn ntOpen(p: vec3f, w: vec3f, seed: f32, cl: f32) -> f32 {
  let a = vnoise3(p * vec3f(0.7, 0.25, 0.7) + seed * 53.0 + 11.0);
  // drawn out along the depth of the wood, so an opening carries through the ranks behind
  let b = vnoise3(w * vec3f(0.42, 0.13, 0.07) + 5.0);
  let v = (a - 0.5) * 1.2 + (b - 0.5) * 1.9 + (cl - 0.5) * 0.3 + 0.5;
  return smoothstep(0.36, 0.46, v);
}
// Where a point falls in the opening frame at 1.3 s, in 1080p pixels.
fn ntOpenPx(p: vec3f) -> vec2f {
  let d = p - vec3f(-2.96190, 2.62249, 13.01389);
  let z = max(dot(d, vec3f(-0.27974, 0.07020, -0.95751)), 0.1);
  return vec2f(960.0 + dot(d, vec3f(0.95987, 0.0, -0.28043)) / z * 1754.25, 540.0 - dot(d, vec3f(0.01969, 0.99753, 0.06738)) / z * 1754.25);
}
fn ntStray(p: vec3f) -> bool { let s = ntOpenPx(p); return s.x > 1420.0 && s.x < 1530.0 && s.y > -90.0 && s.y < 70.0; }
fn ntLow(v: f32) -> u32 { return bitcast<u32>(v) & 1023u; }
fn ntH(s: u32) -> vec4f { return unpack4x8unorm(hashU(s)); }
fn ntCov(d: f32, r: f32, f: f32) -> f32 { return max(min(d + 0.5 * f, r) - max(d - 0.5 * f, -r), 0.0) / f; }
// One grown segment and the fine twigs forking from it. x across and y along in px. Returns coverage, response.
// kind: 0 hanging, 1 rising; +2 on the last segment of a shoot.
fn ntFork(x: f32, y: f32, ln: f32, W: f32, S: f32, nf: f32, f: f32, seed: u32, kind: u32) -> vec2f {
  let rise = (kind & 1u) == 1u; let tip = (kind & 2u) == 2u;
  let eff = 1.0 + 0.68 * (nf - 1.0);
  let r0 = 0.5 * W / eff;
  let t = saturate(y / ln);
  var T = 1.0; var acc = 0.0; var lit = 0.0;
  {
    let h = ntH(seed);
    var r = r0 * select(1.0, (1.25 - 0.85 * t) * 1.2, tip);
    var resp = 1.0;
    // a pair of catkins at some tips
    if (tip && h.x > 0.8 && ln > 30.0 && t > 0.88) { r = max(r, r0 * 1.6); resp = 1.3; }
    let e = select(step(y, ln + min(0.7 * r0, 1.0)), saturate((ln - y) / f + 0.5), tip);
    let cov = min(ntCov(x, r, f) * e, 0.97);
    T *= 1.0 - cov; acc += cov; lit += cov * resp;
  }
  let n = u32(ceil(nf - 1.0));
  for (var i = 0u; i < n; i++) {
    let g = ntH(seed * 31u + i * 7919u + 17u);
    let wgt = saturate(nf - 1.0 - f32(i));
    let y0 = ln * (0.02 + 0.55 * (f32(i) + g.x) / f32(max(n, 1u)));
    let L = min(ln * 1.3 - y0, ln * (0.6 + 0.5 * g.y));
    let u = (y - y0) / L;
    if (u < 0.0 || u > 1.0 + f / L) { continue; }
    let uc = min(u, 1.0);
    let q = fract(g.x * 7.31 + g.z * 3.17 + g.w * 1.7);
    let side = select(-1.0, 1.0, ((i + (seed & 1u)) & 1u) == 0u);
    let off = side * S * (0.4 + 0.6 * g.z) * min(1.0, L / (0.8 * ln));
    // two straight runs meeting at a kink
    let ku = select(0.18 + 0.25 * q, 0.3 + 0.35 * q, rise);
    let kx = select(0.6 + 0.3 * g.w, 0.25 + 0.35 * g.w, rise);
    let a1 = uc < ku;
    var pr = select(kx + (1.0 - kx) * (uc - ku) / (1.0 - ku), kx * uc / ku, a1);
    var dp = select((1.0 - kx) / (1.0 - ku), kx / ku, a1);
    if (!rise) { pr = mix(pr, 1.0 - (1.0 - uc) * (1.0 - uc), 0.55); dp = mix(dp, 2.0 * (1.0 - uc), 0.55); }
    let sl = off * dp / L;
    let r = r0 * (0.75 + 0.4 * g.w) * (1.3 - 0.8 * uc) * wgt;
    let cov = min(ntCov((x - off * pr) * inverseSqrt(1.0 + sl * sl), r, f) * saturate((1.0 - u) * L / f + 0.5), 0.97);
    let z = fract(q * 13.7 + g.y * 3.1);
    let resp = select(0.7 + 0.45 * z, 1.3 + 1.0 * (z - 0.72), z > 0.72) * (0.88 + 0.3 * uc);
    T *= 1.0 - cov; acc += cov; lit += cov * resp;
  }
  return vec2f(1.0 - T, lit / max(acc, 1e-5));
}
`;

export function patchStrand(code) {
  let c = code;
  const rep = (a, b) => {
    if (!c.includes(a)) throw new Error('crownwgsl: ' + a);
    c = c.replace(a, () => b);
  };
  rep('let tpl = g.c.y & 255u;', 'let tpl0 = g.c.y & 255u; let nt = tpl0 >= 250u; let tpl = select(tpl0, 0u, nt);');
  rep(
    'var kw = vec2f(1.0); if ((u32(D.x + 0.5) & 1u) == 1u) { kw = keepW(g, D.keep); }',
    'var kw = vec2f(1.0); if (nt) { kw = ntKeep(g, D.keep); } else if ((u32(D.x + 0.5) & 1u) == 1u) { kw = keepW(g, D.keep); }',
  );
  rep(
    'let wB = select(sw, min(1.0, sw * 1.3), tpl > 0u);',
    'let wB = select(select(sw, min(1.0, sw * 1.3), tpl > 0u), f32(g.c.w & 255u) / 127.0, nt);',
  );
  rep(
    '    if (tpl == 0u) {\n      wid = 2.0 * r / pxW * mix(1.0, U.m.w, 0.5);\n      let wd = max(wid, 1.25);\n      let hold0',
    `    var npick = 1.0;
    if (nt) {
      // in the opening shot, leave out the lone tuft that hung into open sky at the top edge
      if (U.k.w > 0.5 && U.k.y > 2.0 && distance(U.k.xz, vec2f(-2.9, 13.0)) < 3.0 && (ntStray(a0) || ntStray(b0) || ntStray(0.5 * (a0 + b0)))) { o.pos = vec4f(0, 0, -2, 1); return o; }
      // the former spray this shoot grew from decides, as it did, whether the place is filled
      let oid = ntLow(g.a.x) | (ntLow(g.a.y) << 10u) | (ntLow(g.a.z) << 20u);
      let og = strands[oid];
      let oex = unpack4x8snorm(og.c.w); let osh = unpack4x8unorm(og.c.z).w;
      let ornd = fnH(hashU(oid * 2654435761u + u32(I.c.x * 16777216.0)) ^ 0x9e3779b9u);
      let gp = (og.a.xyz + og.b.xyz) * 0.5 * vec3f(0.42, 0.3, 0.42) + I.c.x * 37.0;
      grp = saturate((vnoise3(gp) - 0.5) * 2.6 + 0.5 + (oex.y - 0.5) * 0.5);
      inG = smoothstep(0.25, 0.6, grp);
      let dx_ = u32(D.x + 0.5); let lvl = (dx_ >> 13u) & 7u;
      let gk2 = saturate(U.v.w * fk) * select(1.0, 0.55, lvl >= 4u) * mix(0.5, 1.0, smoothstep(0.1, 0.4, oex.z)) * saturate(U.cw.x);
      let keepB = mix(U.t.x, 1.0, smoothstep(0.3, 0.85, osh)) * mix(1.0, mix(0.05, 1.0, inG), gk2);
      if (ornd.z > keepB) { o.pos = vec4f(0, 0, -2, 1); return o; }
      let om = (og.a.xyz + og.b.xyz) * 0.5;
      let op2 = ntOpen(om, ipos(I, om), I.c.x, oex.y);
      if (fract(ornd.x * 5.31 + ornd.w * 1.7) < U.cw.w * (1.0 - op2) * select(0.95, 0.7, tpl0 >= 252u)) { o.pos = vec4f(0, 0, -2, 1); return o; }
      clump = mix(0.5, grp, gk2);
      npick = mix(0.85, 1.15, ornd.y);
      // survivors carry the area of the twigs left out
      let oc = dx_ >> 16u;
      let grow = mix(1.0, mix(0.85, 1.15, inG), gk2);
      let held = select(1.0, f32(oc) / 200.0, oc > 0u) * U.cw.y * grow * grow * min(mix(1.0, 1.0 / keepB, 0.5), 1.6) * mix(1.0, mix(0.8, 1.5, inG), gk2) * 0.85;
      let rr = mix(abs(g.a.w), g.b.w, q.x) * I.a.w;
      let fw = U.cy.z;
      let ln = max(len0 * max(sl, 0.2) / pxW, 1.0);
      let car = tpl0 >= 252u;
      let wk = pow(kw.y, U.cy.w) * U.cx.z * held * (1.0 - I.e.w) / pxW;
      let wm0 = (abs(g.a.w) + g.b.w) * I.a.w * wk;
      // carriers stay single dark branchlets; shoots fork into a few fine hanging twigs
      let nf = select(clamp(1.0 + (wm0 / U.cz.x - 1.0) / 0.68, 1.0, clamp(ln / 6.0, 1.0, 4.0)), 1.0, car);
      let cap = U.cv.w * (1.0 + 0.68 * (nf - 1.0)) * select(1.0, 1.5, car);
      let lim = min(1.0, cap / max(wm0, 1e-4));
      let wm = wm0 * lim;
      wid = 2.0 * rr * wk * lim;
      let Sp = select(0.0, max(ln * U.cz.y * select(0.17, 0.36, tpl0 == 251u), wm * 2.0), nf > 1.0);
      let r1 = wm / (1.0 + 0.68 * (nf - 1.0));
      let hq = Sp + r1 + fw;
      let tip = g.a.w < 0.0;
      let ext = select(min(0.35 * r1, 1.0), select(min(0.35 * r1, 1.0), 0.3 * ln, nf > 1.0), q.x > 0.5);
      X = P + S * q.y * hq * pxW + T * (q.x * 2.0 - 1.0) * ext * pxW;
      o.uv = vec4f(q.y * hq, select(-ext, ln + ext, q.x > 0.5), ln, fade);
      o.fx = vec4f(wid, Sp, nf, fw);
      o.k = vec4f(f32(sid & 65535u), f32(((tpl0 - 250u) & 1u) + select(0u, 2u, tip)), 0.0, -12.0);
    } else if (tpl == 0u) {
      wid = 2.0 * r / pxW * mix(1.0, U.m.w, 0.5);
      let wd = max(wid, 1.25);
      let hold0`,
  );
  rep(
    'let hold = hold0 * mix(1.0, select(mix(1.0, U.q.x, saturate(lw * 1.5)), 1.25, whip), fk);',
    'let hold = hold0 * mix(1.0, select(mix(1.0, U.q.x, saturate(lw * 1.5)), 1.25, whip), fk) * select(1.0, mix(1.0, U.cv.y, saturate(lw * 2.0 + 0.3)), U.cx.x > 0.5 && !whip);',
  );
  rep(
    'if (rnd.z > keepB) { o.pos = vec4f(0, 0, -2, 1); return o; }',
    `if (rnd.z > keepB) { o.pos = vec4f(0, 0, -2, 1); return o; }
      if (U.cx.x > 0.5) {
        let om = (g.a.xyz + g.b.xyz) * 0.5;
        let op2 = ntOpen(om, ipos(I, om), I.c.x, ex.y);
        let far = smoothstep(0.09, 0.04, pxW);
        if (fract(rnd.x * 5.31 + rnd.w * 1.7) < (U.cw.w * (1.0 - op2) * 0.95 + U.cv.z) * far) { o.pos = vec4f(0, 0, -2, 1); return o; }
      }`,
  );
  (rep(
    'if (!hang && rnd.w < U.w.y * mature * (1.0 - 0.6 * smoothstep(0.7, 1.0, hr))) {',
    'if (!hang && rnd.w < (U.w.y + 0.3 * U.cw.w) * mature * (1.0 - 0.6 * smoothstep(0.7, 1.0, hr))) {',
  ),
    rep(
      'let base = ((select(4u, 0u, hang) + lvl - 1u) * 8u + (sid & 7u)) * FN_STRIDE;',
      'let airy = U.cx.x > 0.5 && fract(rnd.x * 3.7 + rnd.y) < U.cz.w;\n      let base = ((select(4u, 0u, hang) + lvl - 1u) * 8u + (sid & 7u) + select(0u, 64u, airy)) * FN_STRIDE;',
    ));
  rep(
    'let body = saturate(U.w.x * o.k.z * mix(0.6, 1.3, gl));\n      o.k.y = min(ar * (1.0 - body) * 0.6 / (2.0 * hd.x), max(0.0045, 0.75 * o.uv.z));',
    'let airy2 = o.k.x > 14783.0;\n      let body = saturate(U.w.x * o.k.z * mix(0.6, 1.3, gl)) * select(1.0, 0.15, airy2);\n      o.k.y = min(ar * select(1.0, U.cv.x, airy2) * (1.0 - body) * 0.6 / (2.0 * hd.x), max(0.0045, 0.75 * o.uv.z) * select(1.0, 0.8, airy2));',
  );
  rep(
    '    if (whip) {\n      let pick = mix(1.0, select(0.45, 1.0, fract(ex.y * 7.3 + I.c.x) > 0.55), fk * saturate(U.q.w));',
    `    if (nt) {
      let st = U.cx.y * U.cy.x * mix(0.7, 1.0, saturate(D.keep * 1.5));
      let core = mix(1.0, mix(0.55, 1.2, smoothstep(0.3, 0.9, sh)), U.cw.z);
      let resp = max(1.0 + (gain - 1.0) * st, 0.15) * mix(0.7, 1.3, clump) * npick * core;
      let tl = dot(T, L); let cyl = sqrt(max(1.0 - tl * tl, 0.04));
      // warm light carried down into the lower crown
      let low = U.cz.z * (1.0 - smoothstep(0.25, 0.75, hr)) * sizeK * mix(0.5, 1.0, tStandVis(I, max(h, I.e.x * 0.7)));
      let top = (U.cw.y - 1.0) * 0.25 * smoothstep(0.35, 0.8, hr) * sizeK * mix(0.4, 1.0, sv);
      let cd2 = cd + sunC * vec3f(1.08, 0.95, 0.8) * (low + max(top, 0.0)) * U.s.x;
      o.d = am * 0.92 * U.s.z * mix(0.85, 1.1, clump) * tr * U.cy.y * mix(1.0, 0.85 + 0.15 * gain, saturate(st)) * mix(1.0, core, 0.6);
      o.sn = vec4f(cd2 * 0.75 * resp * (0.5 + 0.62 * cyl) * mix(vec3f(1.0), vec3f(1.04, 0.98, 0.88), fk) * tr * U.cx.w * mix(1.0, U.cw.y, smoothstep(0.3, 0.7, hr)), saturate(st * 0.85));
    } else if (whip) {
      let pick = mix(1.0, select(0.45, 1.0, fract(ex.y * 7.3 + I.c.x) > 0.55), fk * saturate(U.q.w));`,
  );
  rep(
    '      o.sn = vec4f(cd * 0.75 * pick * mix(vec3f(1.0), vec3f(1.04, 0.98, 0.88), fk) * tr, U.q.w * fk);\n    }\n    return o;',
    `      o.sn = vec4f(cd * 0.75 * pick * select(1.0, U.cx.w * mix(1.0, U.cw.y, smoothstep(0.3, 0.7, hr)) * mix(0.8, 1.25, rnd.y), airy2) * mix(vec3f(1.0), vec3f(1.04, 0.98, 0.88), fk) * tr, select(U.q.w, max(U.q.w, 1.0), airy2) * fk);
    }
    if (U.lx.x > 0.5) {
      let nn = V - T * dot(V, T); let nc = normalize(select(V, normalize(nn + 1e-5), dot(nn, nn) > 1e-5) + S * q.y * 1.2);
      let lv = select(select(6.0, 5.0, tpl == 0u), clamp(floor(-log2(max(D.keep, 0.05)) * 1.5), 0.0, 4.0), nt);
      let ao2 = mix(0.5, 1.0, saturate(sh * 0.6 + hr * 0.4)) * select(1.0, clamp(0.55 + 0.4 * gain, 0.5, 1.2), nt);
      o.d = ntClay(P, select(nc, normalize(n + V), tpl > 0u || nt), ao2, lv); o.sn = vec4f(0.0); o.air = vec3f(0.0);
    }
    return o;`,
  );
  rep(
    '  if (i.k.w < -9.5) {\n',
    `  if (i.k.w < -11.5) {
    let fb = ntFork(i.uv.x, i.uv.y, i.uv.z, i.fx.x, i.fx.y, i.fx.z, i.fx.w, u32(i.k.x + 0.5), u32(i.k.y + 0.5));
    let a4 = fb.x * i.uv.w;
    if (a4 < 0.006) { discard; }
    return vec4f((i.d + i.sn.rgb * mix(1.0, fb.y, i.sn.w) + i.air) * a4, a4);
  }
  if (i.k.w < -9.5) {
`,
  );
  return FN + c;
}
