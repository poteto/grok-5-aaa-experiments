import { COLORS_WGSL } from './lod-contract.js';
export const HDRW = 48;

const HELP = /* wgsl */ `
${COLORS_WGSL}
fn ldH(k: u32) -> u32 { return VB[arrayLength(&VB) - ${HDRW}u + k]; }
fn ldHf(k: u32) -> f32 { return bitcast<f32>(ldH(k)); }
struct LdS {
  tilt: vec3f, cav: f32, sh: f32, alb: f32, ro: f32, w: f32, coat: f32, keep: f32, matte: f32, lit: f32, wall: f32, mat4: vec4f, fp: f32, soot: f32, sc: f32, fx: f32
};
fn ldTex(o: u32) -> array<vec4f, 2> {
  let a = unpack4x8unorm(VB[o]); let b = unpack4x8unorm(VB[o + 1u]);
  return array<vec4f, 2>(vec4f(a.xy * 2.0 - 1.0, a.zw), b);
}
fn ldBil(o: u32, W: u32, H: u32, p: vec2f) -> array<vec4f, 2> {
  let c = clamp(p - 0.5, vec2f(0), vec2f(f32(W - 1u), f32(H - 1u)) - 0.001); let i = vec2u(c); let f = c - vec2f(i);
  let k = o + (i.y * W + i.x) * 2u;
  let a = ldTex(k); let b = ldTex(k + 2u); let d = ldTex(k + W * 2u); let e = ldTex(k + W * 2u + 2u);
  return array<vec4f, 2>(mix(mix(a[0], b[0], f.x), mix(d[0], e[0], f.x), f.y), mix(mix(a[1], b[1], f.x), mix(d[1], e[1], f.x), f.y));
}
fn ldMap(w: vec3f, fp: f32) -> array<vec4f, 2> {
  var o = ldH(4u); var W = ldH(5u); var H = ldH(6u); let nm = ldH(7u); let tx = ldHf(10u);
  var p = vec2f((w.z - ldHf(9u)) / tx, (w.x - ldHf(8u)) / ldHf(16u));
  let l = clamp(log2(max(fp / tx, 1.0)), 0.0, f32(nm - 1u)); let l0 = u32(l);
  for (var m = 0u; m < 6u; m++) { if (m >= l0) { break; } o += W * H * 2u; W = W / 2u; H = H / 2u; p *= 0.5; }
  let a = ldBil(o, W, H, p); let f = l - f32(l0);
  if (f < 0.05 || l0 + 1u >= nm) { return a; }
  let b = ldBil(o + W * H * 2u, W / 2u, H / 2u, p * 0.5);
  return array<vec4f, 2>(mix(a[0], b[0], f), mix(a[1], b[1], f));
}
//
fn ldRing(w: vec3f, row: f32, fp: f32) -> array<vec4f, 2> {
  var o = ldH(20u); var W = ldH(21u); var H = ldH(22u); let nm = ldH(23u); let tx = ldHf(26u);
  let d = w.xz - vec2f(ldHf(24u), ldHf(25u));
  var p = vec2f((atan2(d.y, d.x) / 6.2831853 + 0.5) * f32(W), row * f32(H));
  let l = clamp(log2(max(fp / tx, 1.0)), 0.0, f32(nm - 1u)); let l0 = u32(l);
  for (var m = 0u; m < 6u; m++) { if (m >= l0) { break; } o += W * H * 2u; W = W / 2u; H = H / 2u; p *= 0.5; }
  return ldBil(o, W, H, p);
}
`;

export function splice(code) {
  if (code.includes('fn ldH(') || !code.includes('@fragment fn fs(')) return code;
  let c = code;
  const rep = (a, b) => {
    if (!c.includes(a)) throw new Error('anchor ' + a);
    c = c.replace(a, () => b);
  };
  const opt = (a, b) => {
    if (c.includes(a)) c = c.replace(a, () => b);
  };
  rep(
    '@location(10) ex: vec2f,',
    '@location(10) ex: vec2f, @location(12) ldA: vec4f, @location(13) ldB: vec4f, @location(14) ldC: vec4f,',
  );
  const mi = 'r.mi = vec4f(f32(cw >> 24u), bitcast<f32>(VB[o + 9u]), q.z, bitcast<f32>(VB[o + 13u]));';
  const hasOp = c.includes('r.opv = i;');
  rep(
    hasOp ? mi + ' r.opv = i;' : mi,
    `${mi}${hasOp ? ' r.opv = i;' : ''}
  r.ldA = vec4f(0, 0, 0, 1); r.ldB = vec4f(1, 0.5, 0.5, 0); r.ldC = vec4f(0, 1, 0, 0); r.mi.w = 0.0;
  { let v0 = ldH(0u); if (i >= v0 && i < v0 + ldH(1u)) { let x = ldH(2u) + (i - v0) * 4u; r.ldA = unpack4x8snorm(VB[x]); r.ldB = unpack4x8unorm(VB[x + 1u]); r.ldC = unpack4x8unorm(VB[x + 2u]); let lw = VB[x + 3u]; r.mi.w = f32(1u + ((lw >> 24u) & 31u));
    ${hasOp ? 'r.opv = lw & 0xffffffu;' : ''} } }
`,
  );
  rep('@fragment fn fs(', HELP + '@fragment fn fs(');
  const after = c.includes('var s = surfAll(si);')
    ? 'var s = surfAll(si);'
    : c.includes('var s = surfEval(si);')
      ? 'var s = surfEval(si);'
      : null;
  if (!after) throw new Error('anchor surf');
  rep(
    after,
    `${after}
  var ld: LdS; ld.tilt = vec3f(0); ld.cav = 1.0; ld.sh = 1.0; ld.alb = 1.0; ld.ro = 0.0; ld.w = 0.0; ld.coat = 0.0;
  ld.keep = 1.0; ld.matte = 0.0; ld.lit = 1.0; ld.wall = 0.0; ld.mat4 = vec4f(0); ld.fp = 0.0; ld.soot = 0.0;
  ld.sc = 0.0; ld.fx = 1.0;
  let ldMode = ldH(3u); let ldI = u32(i.mi.w + 0.5); let ldF = max(ldI, 1u) - 1u;
  if (ldI != 0u && u.k3.z < 0.5) {
    ld.w = i.ldB.w;
    if ((ldF & 16u) != 0u) {
      let ldL0 = length(dpx); let ldL1 = length(dpy); var lf = max(min(ldL0, ldL1), max(ldL0, ldL1) * 0.35) * 0.8;
      var M: array<vec4f, 2>; if (ldH(27u) != 0u) { lf *= ldHf(45u); }
      ld.fp = lf;
      if ((ldF & 8u) != 0u) {
        M = ldRing(i.w, i.ldC.z, lf); let rd = normalize(i.w.xz - vec2f(ldHf(24u), ldHf(25u)) + 1e-6);
        let lt = vec3f(-rd.y, 0.0, rd.x); let lb = normalize(cross(n0, lt) + 1e-6);
        ld.tilt = (lt * M[0].x + lb * M[0].y) * 1.6 * ldHf(11u);
}
      else { M = ldMap(i.w, lf); ld.tilt = vec3f(M[0].x, 0.0, M[0].y) * 1.6 * ldHf(11u); }
      ld.cav = M[0].z; if (ldH(27u) != 0u && (ldF & 8u) == 0u) { ld.sc = M[0].z; ld.cav = 1.0; }
      ld.lit = M[0].w * 4.0; ld.sh = min(ld.lit, 1.0);
      if (ldH(27u) != 0u) { ld.mat4 = M[1]; } else {
        ld.wall = M[1].x; ld.ro = M[1].y - 0.5; ld.matte = M[1].z; ld.keep = M[1].w;
      }
      }
    else {
      ld.tilt = i.ldA.xyz * 1.6; ld.cav = i.ldA.w; ld.sh = i.ldB.x; ld.alb = i.ldB.y * 2.0; ld.ro = i.ldB.z - 0.5;
      ld.coat = i.ldC.x; ld.keep = i.ldC.y; ld.fx = mix(1.0, i.ldC.z * 2.5, ld.w);
    }
    let w = ld.w;
    ld.tilt *= w * ldHf(14u); ld.cav = mix(1.0, ld.cav, sat(w * ldHf(13u)));
    ld.sh = mix(1.0, ld.sh, sat(w * ldHf(12u)));
    ld.alb = mix(1.0, ld.alb, w); ld.ro *= w; ld.coat *= w; ld.keep = mix(1.0, ld.keep, w);
    if (ld.wall > 0.0) { //
      let wl = ld.wall * w;
      let grain = 0.7 + 0.6 * fract(sin(dot(floor(i.w * 900.0), vec3f(12.9898, 78.233, 37.719))) * 43758.5453);
      s.alb = mix(s.alb, vec3f(0.016, 0.013, 0.011) * grain, wl); s.f0 = mix(s.f0, vec3f(0.02), wl);
      s.metal *= 1.0 - wl; s.coat *= 1.0 - wl; s.rough = mix(s.rough, 0.85, wl); ld.keep *= 1.0 - wl;
}
    if (ldH(27u) != 0u && (ldF & 16u) != 0u) {
      //
      let aa = mix(ldHf(38u), 0.5, smoothstep(0.0007, 0.0025, ld.fp));
      let ring = (ldF & 8u) != 0u;
      let kc = select(smoothstep(0.5 - aa, 0.5 + aa, ld.mat4.x) * ldHf(46u), ld.mat4.x, ring) * w;
      //
      let ks = ld.sc * w * (1.0 - kc);
      let kb = ld.mat4.y * w * (1.0 - kc); let kg = ld.mat4.z * w; let tn = ld.mat4.w;
      let l0 = dot(s.alb + s.f0 * s.metal, vec3f(0.3, 0.6, 0.1));
      ld.keep = mix(mix(1.0, ldHf(37u), ld.mat4.y), 0.1, kc / max(w, 1e-3)); ld.keep = mix(1.0, ld.keep, w);
      if (kb > 0.0) {
        //
        let heat = mix(vec3f(1.0, 0.78, 0.6), vec3f(0.92, 0.97, 1.05), smoothstep(0.25, 0.7, tn));
        let st = heat * ldHf(29u) * (0.35 + 1.3 * tn) * clamp(0.8 + l0 * 8.0, 0.8, 1.4) * mix(vec3f(1.0), vec3f(0.42, 0.33, 0.27), ld.sc);
        s.f0 = mix(s.f0, st, kb); s.alb = mix(s.alb, st * ldHf(36u), kb); s.metal = mix(s.metal, 1.0, kb);
        s.rough = mix(s.rough, ldHf(35u) * (1.3 - 0.6 * tn) + 0.25 * ld.sc, kb); s.coat *= 1.0 - kb;
        s.sheen *= 1.0 - kb;
}
      ld.soot = ks;
      let kk = kc + ks * 0.6;
      if (kk > 0.0) { s.alb = mix(s.alb, vec3f(0.04), kk); s.f0 = mix(s.f0, vec3f(0.03), kk); s.metal *= 1.0 - kk;
        s.rough = mix(s.rough, 0.85, kk); s.coat *= 1.0 - kk; s.sheen *= 1.0 - kk; s.aniso *= 1.0 - kk;
        s.trans *= 1.0 - kk; s.emit *= 1.0 - kk;
}
      ld.mat4 = vec4f(kc, kb, kg, tn);
      if (kg > 0.0) { s.coat = max(s.coat, kg * ldHf(34u)); s.coatRough = mix(s.coatRough, 0.18, kg); }
    }
    ld.matte *= w; ld.lit = mix(1.0, ld.lit, sat(w * ldHf(12u)));
    s.alb *= ld.alb; s.f0 *= ld.alb; s.rough = clamp(s.rough + ld.ro, 0.04, 1.0);
    s.coat = sat(s.coat + ld.coat) * (1.0 - ld.matte); s.cav *= ld.cav;
    if (ld.matte > 0.0) {
      s.f0 *= 1.0 - 0.6 * ld.matte * (1.0 - s.metal); s.rough = mix(s.rough, max(s.rough, 0.8), ld.matte);
    }
    if (mat >= 66u) { s.nts = normalize(mix(n0, s.nts, ld.keep) + 1e-5); } else { s.nts = normalize(vec3f(s.nts.xy * ld.keep, s.nts.z)); }
    if ((ldF & 16u) == 0u) { i.vis.x *= ld.sh; i.vis.y *= mix(1.0, ld.sh, 0.5); }
  }
`,
  );
  rep(
    'let nv = max(dot(n, v), 1e-3);',
    `var ldN0 = n; if (ld.w > 0.0) { n = normalize(n + select(ld.tilt, -ld.tilt, flipped)); }
  let nv = max(dot(n, v), select(1e-3, max(1e-3, min(dot(ldN0, v), 0.6) * ldHf(19u)), ld.w > 0.0));`,
  );
  rep(
    'if (flipped && s.trans <= 0.0) { dif *= 0.6; }',
    `if (ld.w > 0.0 && (ldF & 16u) == 0u) { dif *= mix(1.0, ld.sh, 0.35 + 0.5 * dw);
    //
    let lk = ldHf(18u); if (lk > 0.0) { let hz = dl - n0 * dot(dl, n0); let hl = length(hz);
      let lean = normalize(n0 * 0.8 + hz / max(hl, 0.15) + vec3f(0.3, 0.2, 0.25) * (1.0 - sat(hl * 3.0)));
      ld.lit = clamp(1.0 + lk * (dot(n, lean) - dot(ldN0, lean)), 0.45, 1.7) * mix(1.0, ld.sh, 0.3);
}
}
  if (flipped && s.trans <= 0.0) { dif *= 0.6; }
`,
  );
  opt('acc.s += t5.s * u.k8.w * cav; }', 'acc.s += t5.s * u.k8.w * cav * ld.sh; }');
  opt('acc.s += t3.s * 0.7 * cav; }', 'acc.s += t3.s * 0.7 * cav * ld.sh; }');
  opt('acc.d += t6.d; acc.s += t6.s * X.z;', 'acc.d += t6.d * mix(1.0, ld.sh, 0.7); acc.s += t6.s * X.z * ld.sh;');
  opt('acc.s += opFR;', 'acc.s += opFR * mix(1.0, ld.sh * ld.cav, 0.6);');
  opt(
    'var col = (acc.d + min(acc.s, vec3f(40.0))) * u.k0.x + s.emit * u.k0.w;',
    `if (ld.w > 0.0) {
    if (ldH(27u) != 0u && (ldF & 16u) != 0u) {
      let kc = ld.mat4.x; let kb = ld.mat4.y; let kg = ld.mat4.z; let tn = ld.mat4.w;
      //
      let own = max(lum(s.alb), 0.004);
      let E = min(acc.d / own, vec3f(200.0));
      let En = mix(E, vec3f(lum(E)), ldHf(32u));
      let tone = exp2((tn - 0.5) * ldHf(40u));
      let cd = En * ldHf(28u) * tone * ld.lit * (1.0 - 0.4 * kg);
      let nk = kb * ldHf(42u);
      let d0 = mix(acc.d, vec3f(lum(acc.d)), nk) * ld.lit;
      let soot = mix(E, vec3f(lum(E)), 0.25) * vec3f(1.0, 0.82, 0.68) * ldHf(28u) * 1.8 * ld.lit;
      acc.d = mix(mix(d0, soot, ld.soot * 0.85), cd, kc);
      let s0 = mix(acc.s, vec3f(lum(acc.s)), nk) * mix(1.0, min(ld.lit, 1.6), 0.6);
      acc.s = s0 * mix(1.0, mix(ldHf(33u), ldHf(44u), kg), kc) * (1.0 - 0.6 * ld.soot);
      let gk = kg + kb * ldHf(41u);
      if (gk > 0.01) {
        //
        let ng = normalize(ldN0 + ld.tilt * ldHf(39u));
        let far = normalize(vec3f(-v.x, 0.0, -v.z) + 1e-4); let sd = vec3f(-far.z, 0.0, far.x);
        let key = normalize(vec3f(-1.5, 1.9, -4.5) - i.w); let hk = normalize(key + v);
        let hb = normalize(mix(ldN0, hk, 0.35) + far * 0.12);
        let dist2 = smoothstep(0.0006, 0.0025, ld.fp); let sh2 = ldHf(31u) * mix(1.0, 0.6, dist2);
        var gl = 0.0;
        for (var q = 0; q < 4; q++) { let fq = f32(q);
          let o = far * (0.05 + 0.13 * fract(fq * 0.618 + 0.2)) + sd * (fq - 1.5) * 0.17;
          let hq = normalize(hb + o);
          let c = sat(dot(ng, hq));
          gl += pow(c, sh2) * (1.0 - 0.18 * fq); }
        let wide = pow(sat(dot(ng, normalize(hb + far * 0.1))), 18.0) * ldHf(43u);
        let vis = mix(0.4, 1.0, sat(ld.lit)) * ld.cav;
        let Eg = mix(E, vec3f(lum(E)), 0.35);
        var gcol = Eg * (gl * ldHf(30u) * mix(1.0, ldHf(47u), dist2) + wide) * vis; gcol = gcol / (1.0 + lum(gcol) / 1.5);
        acc.s += min(gcol, vec3f(8.0)) * gk; }
    } else { acc.d *= ld.lit * mix(1.0, ld.cav, select(ldHf(17u), 0.0, (ldF & 16u) != 0u)); acc.s *= mix(1.0, min(ld.lit, 1.3), 0.5); if ((ldF & 16u) == 0u) { acc.d *= ld.fx; acc.s *= mix(1.0, ld.fx, 0.8); } } }
  var col = (acc.d + min(acc.s, vec3f(40.0))) * u.k0.x + s.emit * u.k0.w;`,
  );
  rep(
    'col = mix(col, hc, hz);\n  return vec4f(col, 1.0);',
    `col = mix(col, hc, hz);
  if (ldMode != 0u && u.k3.z < 0.5) {
    let lk = normalize(vec3f(0.75, 0.5, 0.45)); let lk2 = normalize(v + vec3f(-0.6, 0.5, 0.3));
    let g = (0.1 + 0.9 * max(dot(n, lk), 0.0) * ld.sh + 0.25 * max(dot(n, lk2), 0.0)) * ld.cav * mix(0.6, 1.0, i.q.x);
    if ((ldMode & 2u) != 0u) { col = vec3f(g) * ldHf(15u); }
    if ((ldMode & 1u) != 0u) {
      let lc = select(vec3f(0.35), lodColor(ldF & 7u), ldI != 0u); col = lc * (0.25 + g) * ldHf(15u);
    }
    if ((ldMode & 4u) != 0u) {
      let fn0 = normalize(cross(dpx, dpy)); let fnn = select(fn0, -fn0, dot(fn0, v) < 0.0);
      col = vec3f(0.1 + 0.9 * max(dot(fnn, lk), 0.0) + 0.3 * max(dot(fnn, lk2), 0.0)) * ldHf(15u);
    }
  }
  return vec4f(col, 1.0);
`,
  );
  return c;
}
