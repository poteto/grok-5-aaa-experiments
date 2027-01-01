export const PARAMS = {
  cavity: 1,
  dark: 0.54,
  sun: 0.14,
  carry: 0.9,
  form: 1.5,
  rim: 0.8,
  wide: 0.65,
  near: 1,
  calm: 0.2,
  grain: 0,
  slope: 0.15,
  crumb: 0.9,
  rag: 0.8,
  blue: 0.8,
  churn: 0.5,
  lift: 1,
  sink: 0.03,
  reach: 1.0,
  seat: 0.6,
  touch: 1.2,
};
export const NSW = 16;
export const KEYS = Object.keys(PARAMS),
  L0 = 2 + Math.ceil(KEYS.length / 4),
  S0 = L0 + 6,
  ROWS = S0 + NSW;
const decl = KEYS.map(
  (k, i) => `fn ft_${k}() -> f32 { return ex_footing_data(${2 + (i >> 2)}).${'xyzw'[i & 3]}; }`,
).join('\n');

const RISE = /* wgsl */ `fn ft_rise(p: vec2f) -> f32 {
  let hd = ex_footing_data(0);
  if (hd.x <= 0.0 || hd.y <= 0.0) { return 0.0; }
  let bb = ex_footing_data(${L0 + 5});
  if (p.x < bb.x || p.y < bb.y || p.x > bb.z || p.y > bb.w) { return 0.0; }
  var h = 0.0; let n = min(i32(hd.y), ${NSW});
  for (var j = 0; j < ${NSW}; j++) { if (j >= n) { break; } let s = ex_footing_data(${S0} + j); let r = saturate(distance(p, s.xy) / s.z); let q = 1.0 - r * r; h = max(h, s.w * q * q); }
  return h * max(ft_lift(), 0.0) * hd.x;
}
`;
export const riseCode = () => `\n${decl}\n${RISE}`;

const FN = /* wgsl */ `
${decl}
${RISE}
const FTLW = vec3f(0.2126, 0.7152, 0.0722);
var<private> ft_in: f32 = 0.0;
fn ft_k() -> f32 { return ex_footing_data(0).x; }
fn ft_cell(i: i32) -> f32 { return ex_footing_store(2 + (i >> 2u))[i & 3]; }
// nearness to the walked route
fn ft_route(p: vec2f) -> f32 {
  if (ft_k() <= 0.0) { return 0.0; }
  let h = ex_footing_store(0); let h2 = ex_footing_store(1);
  if (h2.y <= 0.0) { return 0.0; }
  let q = (p - h.xy) * h.z;
  if (q.x < 0.0 || q.y < 0.0 || q.x >= h.w - 1.0 || q.y >= h2.x - 1.0) { return 0.0; }
  let c = floor(q); let f = q - c; let nx = i32(h.w); let i = i32(c.y) * nx + i32(c.x);
  return ft_k() * mix(mix(ft_cell(i), ft_cell(i + 1), f.x), mix(ft_cell(i + nx), ft_cell(i + nx + 1), f.x), f.y);
}
// small swells of the ground give way to its broad slope
fn ft_ease(p: vec2f, g: vec2f, m: f32, pxw: f32) -> vec2f {
  let k = saturate(ft_slope()) * m; if (k <= 0.0 || pxw > 0.3) { return g; }
  return mix(g, baseGrad(p, 0.6), k);
}
// prints only: the plunge crater keeps the host's shading
fn ft_out(p: vec2f) -> f32 { let z = ex_footing_data(1); if (z.z <= 0.0) { return 1.0; } return smoothstep(z.z * 0.72, z.z * 1.0, distance(p, z.xy)); }
// Snow held up around each bearing leg. x height, yz gradient.
fn ft_bed(p: vec2f, sp: f32) -> vec3f {
  let bb = ex_footing_data(${L0 + 4});
  if (bb.z <= 0.0 || ft_k() <= 0.0) { return vec3f(0.0); }
  let e0 = p - bb.xy; if (dot(e0, e0) > bb.z) { return vec3f(0.0); }
  var o = vec3f(0.0);
  let H = ft_sink();
  if (H > 0.0) {
    let r0 = min(max(0.035, sp), 0.05); let r1 = r0 + min(max(0.1, sp * 3.0), 0.14) * ft_reach();
    for (var j = 0; j < 4; j++) { let f = ex_footing_data(${L0} + j); if (f.w <= 0.0) { continue; }
      let e = p - f.xy; let d2 = dot(e, e); if (d2 > r1 * r1 * 1.8) { continue; } let d = sqrt(d2) + 1e-5;
      let n = vnoise(p * 14.0 + 1.7) - 0.5;
      let u = saturate((d * (1.0 + 0.45 * n) - r0) / (r1 - r0)); let h = H * f.w * (1.0 + 0.4 * n);
      let v = h * (1.0 - u * u * (3.0 - 2.0 * u));
      if (v > o.x) { o = vec3f(v, -e / d * (h * 6.0 * u * (1.0 - u) / (r1 - r0))); } }
  }
  return o * ft_k();
}
// Broken snow: xy slope, z height of the crumbs, about -1..1.
fn ft_rub(q: vec2f, gx: vec2f, gy: vec2f, T: f32, o: f32) -> vec3f {
  let la = length(gx); let lb = length(gy); let lim = max(max(la, lb), 1e-6) * 0.5;
  let ax = gx * max(1.0, lim / max(la, 1e-7)); let ay = gy * max(1.0, lim / max(lb, 1e-7));
  let t = textureSampleGrad(tRub, repSmp, q / T + o, ax / T * 1.3, ay / T * 1.3).xyz;
  return vec3f(t.xy * 0.75 / (1.0 + 0.4 * length(t.xy)), clamp(t.z * 5.0, -1.5, 1.5));
}
`;

const PRINTS = /* wgsl */ `ft_in = 0.0;
  if (ft_k() > 0.0 && inside && reach > 0.0) {
    let fpx = dist * 2.0 / 1080.0 / abs(frame.proj[1][1]);
    let far = smoothstep(0.0025, 0.006, fpx);
    let fk = ft_k() * ft_out(p) * efade * mix(1.0, saturate(ft_wide()), far);
    let dW = -textureSampleLevel(fA, linearSmp, uv, 4.0).r;
    if (fk > 0.0 && (abs(dW) > 0.0004 || abs(a.r) > 0.002 || a.a > 0.02)) {
      let vh = normalize(v.xz + vec2f(1e-5));
      let vy = max(dot(v, nGeo), 0.04);
      let low = 1.0 - smoothstep(0.25, 0.65, vy);
      let nr = saturate(ft_near()) * (1.0 - far) * (1.0 - smoothstep(0.2, 0.45, vy));
      let cr = max(ft_crumb(), 0.0) * (1.0 - 0.5 * far); let rg = max(ft_rag(), 0.0);
      let gb = textureSampleLevel(fB, linearSmp, uv, max(lod0, 2.2)).xy;
      // crumbs laid over the wall they sit on
      var g3 = vec3f(0.0); var cz = 0.0;
      if (cr > 0.0 || rg > 0.0) {
        let nW = nrm(gb0 + gb); var w3 = abs(nW); w3 = w3 * w3; w3 *= w3; w3 /= (w3.x + w3.y + w3.z);
        let T = 0.36;
        if (w3.y > 0.05) { let t = ft_rub(wp.xz, dwx.xz, dwy.xz, T, 0.23); g3 += vec3f(t.x, 0.0, t.y) * w3.y; cz += t.z * w3.y; }
        if (w3.x > 0.05) { let t = ft_rub(wp.zy, dwx.zy, dwy.zy, T, 0.51); g3 += vec3f(0.0, t.y, t.x) * w3.x; cz += t.z * w3.x; }
        if (w3.z > 0.05) { let t = ft_rub(wp.xy, dwx.xy, dwy.xy, T, 0.77); g3 += vec3f(t.x, t.y, 0.0) * w3.z; cz += t.z * w3.z; }
        g3 -= nW * dot(g3, nW);
      }
      // an uneven outline
      let wq = vec2f(vnoise(p * 31.0 + 5.3), vnoise(p * 31.0 + 19.1)) - 0.5;
      let wf = vec2f(vnoise(p * 75.0 + 1.3), vnoise(p * 75.0 + 8.1)) - 0.5;
      let wl = vec2f(vnoise(p * 14.0 + 7.7), vnoise(p * 14.0 + 31.3)) - 0.5;
      let uw = uv + (wl * 0.012 + wq * 0.012 + wf * 0.006 * (1.0 - far)) * rg * TP.deform.zw;
      // seen from low the near wall hides the floor, so its shade is read a little way toward the camera
      let run = clamp(fpx / vy * 5.0, 0.02, 0.06) * ft_carry() * low;
      let st4 = vh * TP.deform.zw * run;
      let l0 = max(lod0, 1.3 - 0.5 * saturate(rg));
      let d0 = -textureSampleLevel(fA, linearSmp, uw, l0).r;
      let d1 = -textureSampleLevel(fA, linearSmp, uw + st4 * 0.5, l0 + 0.4).r;
      let d2 = -textureSampleLevel(fA, linearSmp, uw + st4, l0 + 0.8).r;
      let d3 = -textureSampleLevel(fA, linearSmp, uw, max(lod0, 2.8)).r;
      let nz = vnoise(p * 18.0 + 3.1) - 0.5;
      let dd = max(d0, max(d1 * 0.9, d2 * 0.65)) * max(0.4, 1.0 + 0.35 * nz + 0.25 * cz * rg) * (1.0 + 0.6 * far + 0.3 * nr);
      let cov = smoothstep(0.011 - 0.005 * far, 0.028 - 0.008 * far - 0.004 * nr, dd);
      let core = smoothstep(0.014, 0.05 - 0.01 * nr, dd);
      let k = saturate(cov * (ft_cavity() + 0.3 * nr)) * fk;
      let open = skyOpen * alb * frame.params2.y; let lo = max(dot(open, FTLW), 1e-4);
      let ly = max(l.y, 0.06);
      let flatS = E * ((0.6 * ly + 0.4 * (ly + 0.3) / 1.3) / PI) * alb * frame.params2.x;
      let kd3 = normalize(vec3f(l.x, 1.0, l.z));
      // light on each crumb: its face toward the bright sky, and how far it stands out
      let rel = clamp(-dot(g3, kd3) * 1.0 + cz * 0.25, -0.4, 0.45) * cr;
      if (k > 0.0) {
        // walls turned to the bright side of the sky are lighter; every wall is darker than open snow
        let kd = normalize(l.xz + vec2f(1e-5));
        let fm = clamp(-dot(gb, kd) * 0.3 * ft_form(), -0.3, 0.3);
        let own = clamp(dot(amb, FTLW) / lo / 0.8, 0.75, 1.35);
        let patchy = vnoise(p * 9.0 + 11.3) - 0.5;
        let bl = max(ft_blue(), 0.0) * clamp(1.0 - 0.8 * rel + 1.4 * patchy * saturate(cr), 0.1, 1.8);
        let tint = mix(vec3f(1.0), mix(vec3f(0.95, 1.0, 1.06), vec3f(0.86, 0.98, 1.14), core), bl);
        let vary = 1.0 + (0.3 * (vnoise(p * 6.0 + 2.7) - 0.5) - 0.2 * patchy) * saturate(cr);
        let tgt = open * tint * mix(ft_dark() * 1.35, ft_dark(), core) * (1.0 + fm) * mix(1.0, own, 0.6) * max(0.35, 1.0 + rel) * vary * (1.0 - 0.15 * nr);
        // a little light bounced in from sunlit surroundings
        let bnc = dot(flatS, FTLW) * 0.1 * outer * (open / lo);
        amb = mix(amb, tgt + bnc * max(0.3, 1.0 + rel), k);
        // crumbs near the mouth catch a little sun on their upper faces
        let catchS = saturate(rel * 1.6 - 0.15) * (1.0 - 0.8 * core) * outer;
        sunL = mix(sunL, min(sunL, flatS) * mix(0.5 - 0.15 * nr, ft_sun(), core) * max(0.3, 1.0 + rel) + flatS * 0.35 * catchS, k);
        ft_in = k;
      }
      // the rim: a defined band of light just outside the mouth, broken into crumbs
      // trodden snow around prints and paws: each lump shows its lit and shaded side
      let ck = max(ft_churn(), 0.0) * fk * (1.0 - cov);
      if (ck > 0.0) {
        let a1 = textureSampleLevel(fA, linearSmp, uv, max(lod0, 0.8));
        let g1 = textureSampleLevel(fB, linearSmp, uv, max(lod0, 1.2)).xy;
        let m = saturate(max(a1.a * 1.5, smoothstep(0.001, 0.006, abs(a1.r)))) * ck;
        let lh1 = normalize(l.xz + vec2f(1e-5));
        let lump = clamp((a1.r + d3) * 45.0, -1.0, 1.0);
        let side = clamp(-dot(g1, lh1) * 2.2, -1.0, 1.0);
        amb *= max(0.5, 1.0 + m * (0.22 * side + 0.12 * lump + 0.45 * rel));
        sunL *= max(0.3, 1.0 + m * (0.4 * side + 0.15 * lump + 0.6 * rel));
      }
      var band = max(smoothstep(0.0015, 0.006, max(d3, dW * 2.0)), smoothstep(0.003, 0.012, -d0) * saturate(ft_churn())) * (1.0 - cov);
      band *= mix(1.0, saturate(0.75 + 0.9 * cz + 0.6 * nz), saturate(cr));
      let rk = saturate(band * ft_rim()) * fk * (0.75 + 0.5 * nz);
      if (rk > 0.0) {
        let lh = normalize(l.xz + vec2f(1e-5));
        let face = saturate(0.6 - dot(gb, lh) * 2.0);
        sunL = mix(sunL, max(sunL * 1.2, flatS * (1.0 + 0.5 * face) * outer) * max(0.4, 1.0 + 0.8 * rel), rk * 0.8);
        amb *= (1.0 + 0.15 * rk) * max(0.6, 1.0 + 0.5 * rel * rk);
      }
    }
  }
  `;

const PAWS = /* wgsl */ `{
    let fbb = ex_footing_data(${L0 + 4}); let fe = p - fbb.xy;
    if (ft_k() > 0.0 && fbb.z > 0.0 && dot(fe, fe) < fbb.z) {
      let fc = ft_bed(p, 0.01);
      if (fc.x > 0.0) { let kd = normalize(vec3f(l.x, 1.1, l.z)); amb *= clamp(1.0 - dot(fc.yz, kd.xz) * 0.5, 0.85, 1.15); sunL *= clamp(1.0 - dot(fc.yz, l.xz) * 1.5, 0.7, 1.3); }
      let fvh = normalize(v.xz + vec2f(1e-5)); let fnz = (vnoise(p * 26.0 + 2.0) - 0.5) + 0.5 * (vnoise(p * 70.0) - 0.5);
      let fpx2 = dist * 2.0 / 1080.0 / abs(frame.proj[1][1]);
      let fw = max(0.055, fpx2 * 12.0); let fl = clamp(fpx2 / max(v.y, 0.04) * 4.0, 0.1, 0.28);
      var fs2 = 0.0; var fo = 0.0;
      for (var j = 0; j < 4; j++) { let f = ex_footing_data(${L0} + j); let e = p - f.xy; let r2 = dot(e, e); if (f.z <= 0.0 || r2 > 0.12) { continue; }
        fo = max(fo, f.z * exp(-r2 / 0.0025));
        // the hollow a leg stands in, drawn out along the sight line so it reads from low
        let al = dot(e, fvh); let ac = dot(e, vec2f(-fvh.y, fvh.x)); let q2 = (ac * ac) / (fw * fw) + (al * al) / (fl * fl * select(1.0, 0.3, al > 0.0));
        fs2 = max(fs2, f.z * (1.0 - smoothstep(0.25, 1.3, q2 * (1.0 + 0.9 * fnz)))); }
      fo = saturate(fo * 0.22 * ft_touch() * ft_k()); amb *= 1.0 - fo; sunL *= 1.0 - fo;
      fs2 = saturate(fs2 * ft_seat() * ft_k()); amb *= 1.0 - fs2 * vec3f(0.34, 0.28, 0.2); sunL *= 1.0 - 0.7 * fs2;
    }
  }
  `;

export function shadeCode(src, log = []) {
  let code = src;
  const rep = (a, b) => {
    if (!code.includes(a)) {
      log.push(a.slice(0, 50));
      return false;
    }
    code = code.replace(a, () => b);
    return true;
  };
  const need = [
    'fn shade(i: VOut) -> GOut {',
    'let col = sunL + amb;',
    'var sunL = direct;',
    'let skyOpen = ',
    'let outer = ',
    'let nGeo = ',
    'var reach = ',
    'fn displaced(',
    'var d = defH(p, lod);',
    'tRub',
  ];
  const miss = need.find((s) => !code.includes(s));
  if (miss) {
    log.push(miss);
    return src;
  }
  rep('fn displaced(', FN + 'fn displaced(');
  if (code.includes('gCaster'))
    rep(
      'var d = defH(p, lod);',
      'var d = defH(p, lod); if (!gCaster) { d += ft_rise(p); let fb = ft_bed(p, spacing).x; if (fb > 0.0) { d += fb * (1.0 - 0.4 * smoothstep(0.01, 0.05, -d)); } }',
    );
  const g = /let gb0 = ([^;]*);/.exec(code);
  if (g) {
    code = code.replace(g[0], () => `let ftM = ft_route(p); let gb0 = ft_ease(p, ${g[1]}, ftM, pxw);`);
    const calm = '(1.0 - saturate(ft_calm()) * ftM)',
      grain = '(1.0 - saturate(ft_grain()) * ftM)';
    if (
      rep(
        'let gLm = (st.xy * lk + stb.xy * lb + grip) * keep;',
        `let gLm = (st.xy * lk + stb.xy * lb + grip) * keep * ${calm};`,
      )
    ) {
      code = code.replace('let gDet = gLm + f1.xy * keep', () => `let gDet = gLm + ${grain} * f1.xy * keep`);
      code = code.replace('let gDetSoft = gLm + f1.xy', () => `let gDetSoft = gLm + ${grain} * f1.xy`);
      code = code.replace(
        'let lvis = mix(1.0, st.w, sat(lk * keep) * 0.6) * mix(1.0, stb.w, sat(lb * keep) * 0.5);',
        () =>
          `let lvis = mix(1.0, mix(1.0, st.w, sat(lk * keep) * 0.6) * mix(1.0, stb.w, sat(lb * keep) * 0.5), ${calm});`,
      );
      code = code.replace(
        'let oc = 1.0 - 0.25 * max(-(st.z * lk + stb.z * lb), 0.0) * keep;',
        () => `let oc = 1.0 - 0.25 * max(-(st.z * lk + stb.z * lb), 0.0) * keep * ${calm};`,
      );
    }
  } else log.push('gb0');
  const at = 'if (frame.fm[0].w > 0.0) {\n    // soft light from the key';
  if (code.includes(at)) rep(at, PRINTS + PAWS + at);
  else rep('let col = sunL + amb;', PRINTS + PAWS + 'let col = sunL + amb;');
  const m = /setAmbientFraction\(([^;]*), col\);/.exec(code);
  if (m) code = code.replace(m[0], () => `setAmbientFraction(mix(${m[1]}, amb * 0.8, saturate(ft_in)), col);`);
  return code;
}
