import { seamWGSL } from './api.js';
import { CREST_READ } from './crest.js';

export const tap = __pierCaught;

export function seamSurface(code, binding, early = true) {
  const disp = /fn seaDisp\((\w+): vec2f, (\w+): f32\) -> vec4f \{/;
  const fsHead = /@fragment fn fs\((\w+): (\w+)\) -> (\w+) \{/;
  const ret = /var o: SceneOut;/;
  if (!disp.test(code) || !fsHead.test(code) || !ret.test(code) || !/fn sA\(/.test(code)) return null;
  const vin = fsHead.exec(code)[1],
    vty = fsHead.exec(code)[2];
  let s = code.replace(disp, 'fn seamSeaDisp0($1: vec2f, $2: f32) -> vec4f {');
  let flag = 'false';
  let patch = false;
  const vh =
    /(@vertex fn vs\(@location\(0\) (\w+): vec2f, @builtin\(instance_index\) (\w+): u32\) -> \w+ \{)([\s\S]*?)(?:let|var) (\w+) = seaDisp\((\w+), (\w+)\);/;
  const m = vh.exec(s);
  const vs0 = /@vertex fn vs\(@location\(0\) (\w+): vec2f, @builtin\(instance_index\) (\w+): u32\) -> (\w+) \{/.exec(s);
  const vo = new RegExp(`struct ${vty} \\{`);
  const used = [...s.matchAll(/@location\((\d+)\)/g)].map((x) => +x[1]);
  const loc = Math.max(0, ...used) + 1;
  if (m && vs0 && vo.test(s) && loc < 16) {
    const [, , g, ii, body, d, p, sp] = m;
    const start = m.index,
      end = s.indexOf('\n}', start);
    const rest = s.slice(start + m[0].length, end);
    const rets = [...rest.matchAll(/return (\w+);/g)];
    const fnBody = body
      .replace(new RegExp(`\\b${ii}\\b`, 'g'), 'seamIi')
      .replace(new RegExp(`let ${sp} =`), `var ${sp} =`);
    if (
      rets.length === 1 &&
      fnBody.includes(`var ${sp} =`) &&
      fnBody.includes(`var ${p} =`) &&
      /let (\w+) = view\.rings\[seamIi\];/.test(fnBody)
    ) {
      const o = rets[0][1];
      const fine = `
fn seamVs(${g}: vec2f, seamIi: u32, seamFine: bool) -> ${vty} {${fnBody}
  if (seamFine) { ${p} = ${g}; ${sp} = seamCoarse(${p}); }
  var ${d}: vec4f;
  if (seamFine) { ${d} = seamFineDisp(${p}, ${sp}); } else { ${d} = seaDisp(${p}, ${sp}); }
${rest.replace(`return ${o};`, `${o}.seamF = select(0.0, 1.0, seamFine); return ${o};`)}
}
@vertex fn vs(@location(0) ${g}: vec2f, @builtin(instance_index) ${ii}: u32) -> ${vty} { return seamVs(${g}, ${ii}, false); }
@vertex fn vsSeam(@location(0) ${g}: vec2f) -> ${vty} { return seamVs(${g}, 0u, true); }`;
      s = (s.slice(0, start) + fine + s.slice(end + 2)).replace(
        vo,
        (x) => `${x}\n  @location(${loc}) @interpolate(flat) seamF: f32,`,
      );
      patch = true;
      flag = `${vin}.seamF > 0.5`;
    }
  }
  const hasA = /var alpha = 0\.0;/.test(s);
  s = s.replace(
    ret,
    `if (seamHostCut(${vin}.w.xz, ${vin}.pos.xy, ${vin}.rest, ${flag})) { discard; }\n  ${hasA ? 'seamA = saturate(alpha);' : ''}\n  var o: SceneOut;`,
  );
  let back = '';
  if (patch) {
    s = s.replace(fsHead, 'fn seamFs($1: $2) -> $3 {');
    s = s.replace(/textureLoad\(sceneDepthCopy, vec2i\((\w+)\.pos\.xy\), 0\)/g, 'seamSceneZ($1.pos)');
    const cut = early ? `if (seamHostCut(${vin}.w.xz, ${vin}.pos.xy, ${vin}.rest, ${flag})) { discard; } ` : '';
    back = `
fn seamSceneZ(pos: vec4f) -> f32 {
  let z = textureLoad(sceneDepthCopy, vec2i(select(pos.xy, pos.xy * seamT(4).x, seamBack)), 0);
  if (seamBack && z > 0.0 && abs(linearDepth(z) - linearDepth(pos.z)) < 0.5) { return 0.0; }
  return z;
}
@fragment fn fs(${vin}: ${vty}) -> SceneOut { ${cut}return seamFs(${vin}); }
@fragment fn fsSeamBack(${vin}: ${vty}) -> @location(0) vec4f { seamBack = true; ${cut}let c = seamFs(${vin}).color.rgb; return vec4f(c, 0.6 + 0.4 * seamA); }`;
  }
  s = s.replace('let shore = shoreAt(p);', 'let shore = seamShoreOf(p, shoreAt(p));');
  s = s.replace(
    'G = guideAt(p, view.cam.w, shoreAt(p).x);',
    'G = guideAt(p + seamSlide(p), view.cam.w, shoreAt(p).x);',
  );
  const unf = 'let unfold = clamp(B.w, -8.0, 8.0) * B.xy * 1.2;';
  if (s.includes(unf)) s = s.replace(unf, `let unfold = seamUnfold(${vin}.w.xz, B.w, B.xy);`);
  const chs = '  let chopS = fine + mid;';
  if (s.includes(chs) && /var mid = /.test(s) && /var fine = /.test(s))
    s = s.replace(
      chs,
      `  seamHv = seamRough(${vin}.w.xz);
  if (seamHv.w > 0.0) { mid = mid * (1.0 + 0.6 * seamHv.w) + seamHv.yz * 0.6; fine *= 1.0 + 0.4 * seamHv.w; }\n` + chs,
    );
  const ret0 = '  var o: SceneOut;';
  if (s.includes('var col = water;') && /let cdir = /.test(s))
    s = s.replace(
      ret0,
      `  if (seamHv.w > 0.0) {
    let k9 = seamH(15).z * saturate(seamHv.w * 1.4);
    let lit9 = dot(-seamHv.yz, normalize(cdir + Vh * 0.8)) * 3.2 + seamHv.x * 0.5 + dot(-chopS, cdir) * 1.2;
    col *= mix(1.0, clamp(exp2(lit9), 0.45, 1.8), k9);
  }\n` + ret0,
    );
  const fa = '  // ---- foam structure';
  let foam = false;
  if (
    s.includes(fa) &&
    /var Fm\b/.test(s) &&
    /var thick\b/.test(s) &&
    /var evKeep\b/.test(s) &&
    /(let|var) spread\b/.test(s)
  ) {
    const web = /fn driftWeb\(/.test(s) && /let fx_ = /.test(s) && /let fy_ = /.test(s) && /let Lh = /.test(s);
    const wb = '  // ---- water body';
    const own =
      web && s.includes(wb) && /var fcore = 0\.0;/.test(s) && /var fh = 0\.0;/.test(s) && /var fmot = 0\.0;/.test(s);
    s = s.replace(
      fa,
      () =>
        `  seamSf = seamHostFoamIn(${vin}.w.xz, spread);
  seamCl = seamClear(${vin}.w.xz);
  //
  if (seamCl > 0.0) { seamHf = saturate(max(Fm, thick)) * seamCl; Fm *= 1.0 - seamCl; thick *= 1.0 - seamCl; evKeep *= 1.0 - 0.8 * seamCl; }
  if (seamSf > 0.0) { let pre9 = ${own ? '1.0 - seamH(15).w * seamH(14).x' : '1.0'}; Fm = max(Fm, seamSf * 1.2 * pre9); thick = max(thick, saturate((seamSf - 0.25) * 1.3) * pre9); evKeep = max(evKeep, saturate(seamSf * 2.0) * pre9); }
` + fa,
    );
    foam = true;
    s = s.replace(
      /(let fxMix = [^;\n]*);/,
      (m, x) => `${x} * (1.0 - saturate(max(seamHostFoamIn(${vin}.w.xz, 0.0) * 3.0, seamClear(${vin}.w.xz) * 1.5)));`,
    );
    if (own) {
      const air = /let air = saturate\(/.test(s),
        fl = '  // ---- foam light';
      s = s.replace(
        wb,
        () =>
          `  seamCl = seamClear(${vin}.w.xz);
  if (seamH(15).w > 0.0 && seamH(14).x > 0.0) {
    seamSf = seamHostFoamIn(${vin}.w.xz, 0.0);
    alpha *= 1.0 - 0.6 * seamCl;
    let amt9 = max(seamSf, seamHf * 0.4);
    if (amt9 > 0.03) {
      seamWb = seamWeb(${vin}.w.xz, fx_, fy_, Lh);
      //
      //
      let cov9 = clamp(amt9 * 0.85 + 0.1 * seamFr * seamSf + seamHv.x * 0.06 * amt9, 0.02, 0.8);
      let th9 = -0.17 * log(cov9 / (1.0 - cov9));
      let w9 = 0.08 + 0.16 * saturate(length(fx_) + length(fy_) - 0.25);
      let gate9 = smoothstep(0.03, 0.2, amt9);
      let own9 = smoothstep(th9 - w9, th9 + w9 * 1.6, seamWb.x) * gate9;
      //
      let lace9 = smoothstep(0.12, 0.32, seamWb.w + (cov9 - 0.3) * 0.4) * smoothstep(0.05, 0.35, amt9) * 0.6;
      let k9 = seamH(14).x * seamH(15).w;
      let body9 = own9 * (0.55 + 0.43 * saturate(0.55 + seamWb.w * 2.0 + seamWb.y + (seamWb.x - th9) * 1.5));
      alpha = mix(alpha, max(max(body9, lace9), alpha), k9);
      fcore = max(fcore, own9 * (0.55 + 0.45 * seamFr) * k9);
      fh = mix(fh, seamWb.y, max(own9, lace9) * k9);
      thick = max(thick, own9 * k9 * 0.7);
      seamOwn = max(own9, lace9) * k9;
    }
  }
` + wb,
      );
      if (air) s = s.replace('let air = saturate(', 'let air = (1.0 - 0.7 * seamCl) * saturate(');
      if (s.includes(fl) && /var water = /.test(s))
        s = s.replace(
          fl,
          () =>
            `  if (seamCl > 0.0) { water *= mix(vec3f(1.0), vec3f(0.66, 0.78, 0.76), saturate(seamCl * seamH(15).y)); }\n` +
            fl,
        );
      const fc = 'col = mix(water, foamKnee(fc * frame.ev3.z, dist), alpha);';
      if (s.includes(fc))
        s = s.replace(
          fc,
          'fc *= mix(1.0, (1.0 + seamH(14).y * (0.5 + 0.5 * seamFr)) * clamp(1.0 + seamWb.z * 0.8, 0.65, 1.3), seamOwn);\n    ' +
            fc,
        );
    }
  }
  const wb2 = '  // ---- water body',
    fl2 = '  // ---- foam light';
  const crest =
    s.includes(wb2) &&
    s.includes(fl2) &&
    /var alpha = 0\.0;/.test(s) &&
    /var fcore = 0\.0;/.test(s) &&
    /var fh = 0\.0;/.test(s) &&
    /var thick\b/.test(s) &&
    /var water = /.test(s) &&
    /let fx_ = /.test(s) &&
    /let fy_ = /.test(s) &&
    /var webT/.test(s) &&
    /let amb = /.test(s);
  if (crest) {
    s = s.replace(
      wb2,
      () =>
        `  if (seamT(1).w > 0.0) {
    let C9 = seamCrAt(${vin}.w.xz);
    seamCt = seamCrTerms(C9);
    if (seamCt.x + seamCt.y + seamCt.w > 0.01) {
      let h2 = seamT(2); let d9 = seamT(0).zw;
      let R9 = mat2x2f(d9.x, -d9.y, d9.y, d9.x);
      let gx9 = R9 * fx_; let gy9 = R9 * fy_;
      let q9 = vec2f(C9.u + h2.x * 3.0, C9.z);
      let A9 = textureSampleGrad(webT, rep, q9 / vec2f(46.0, 60.0) + 0.21, gx9 / 46.0, gy9 / 60.0) - 0.5;
      let B9 = textureSampleGrad(webT, rep, (q9 + A9.ga * 5.0 + vec2f(h2.x * 2.0, 0.0)) / vec2f(17.0, 22.0) + 0.63, gx9 / 17.0, gy9 / 22.0) - 0.5;
      let v9 = (A9.g * 1.1 + A9.a * 0.5 + A9.r * 0.6 + B9.g * 0.7 + B9.r * 0.9) * 1.3;
      seamCv = v9;
      alpha *= 1.0 - 0.75 * saturate(seamCt.y * h2.z);
      let amt9 = saturate(seamCt.x * h2.w);
      let cov9 = min(amt9 * 0.9, 0.74);
      let th9 = -0.2 * log(max(cov9, 0.02) / (1.0 - cov9));
      let w9 = 0.07 + 0.15 * saturate(length(fx_) + length(fy_) - 0.25);
      let own9 = smoothstep(th9 - w9, th9 + w9 * 1.5, v9) * smoothstep(0.03, 0.25, amt9);
      let tr9 = smoothstep(0.3, 0.55, v9 + 0.4 * seamCt.w - 0.2) * seamCt.w * 0.3 * h2.w;
      let a9 = max(own9 * (0.75 + 0.25 * saturate(v9 * 2.0 + 0.5)), tr9);
      if (a9 > alpha) { fh = A9.b * 0.8 + B9.b * 0.9; }
      alpha = max(alpha, a9);
      fcore = max(fcore, own9 * 0.7);
      thick = max(thick, own9 * 0.85);
      ${/var rel = 1\.0;/.test(s) ? 'rel = mix(rel, clamp(1.0 + (A9.b + B9.b) * 1.4, 0.6, 1.35), own9);' : ''}
    }
  }
` + wb2,
    );
    s = s.replace(
      fl2,
      () =>
        `  if (seamCt.y + seamCt.z + seamCt.w > 0.01) {
    let g9 = saturate(seamT(2).z);
    let deep9 = seamCt.y * (1.0 - 0.7 * seamCt.z) * g9;
    water *= mix(vec3f(1.0), vec3f(0.5, 0.6, 0.62), deep9);
    water += vec3f(0.07, 0.13, 0.12) * amb * seamCt.z * g9 * clamp(1.0 + seamCv, 0.5, 1.5);
  }
` + fl2,
    );
  }
  const webFn =
    foam && s.includes('seamWb = seamWeb')
      ? /* wgsl */ `
//
fn seamFlow(q: vec2f, gx: vec2f, gy: vec2f, m: vec2f, o: f32, v: vec2f, ph: f32) -> vec4f {
  let a = fract(ph + o); let b = fract(a + 0.5); let w = abs(1.0 - 2.0 * a);
  let s0 = textureSampleGrad(webT, rep, (q - v * (a - 0.5)) / m + o, gx / m, gy / m) - 0.5;
  let s1 = textureSampleGrad(webT, rep, (q - v * (b - 0.5)) / m + o + vec2f(0.37, 0.71), gx / m, gy / m) - 0.5;
  return mix(s0, s1, w) * inverseSqrt(w * w + (1.0 - w) * (1.0 - w));
}
//
//
fn seamWeb(xz: vec2f, gx: vec2f, gy: vec2f, L: vec2f) -> vec4f {
  let t = seamH(4).x; let E = seamExt(xz); seamFr = E.w;
  let T = 2.5; let ph = t / T + 0.35 * sin(xz.x * 0.11 + xz.y * 0.07);
  //
  let d = seamH(12).zw; let R = mat2x2f(d.x, -d.y, d.y, d.x);
  let q = R * (xz + vec2f(sin(xz.y * 0.4 + t * 0.9), cos(xz.x * 0.37 - t * 0.8)) * 0.5);
  let ux = R * gx; let uy = R * gy; let v = R * (E.xy * T);
  let A = seamFlow(q, ux, uy, vec2f(90.0, 40.0), 0.37, v, ph);
  let qb = q + A.ga * 4.0;
  let B = seamFlow(qb, ux, uy, vec2f(40.0, 20.0), 0.71, v, ph);
  let C = textureSampleGrad(webT, rep, (q + B.ga + vec2f(2.5, 0.0) * t) / vec2f(12.0, 8.0) + 0.13, ux / 10.0, uy / 10.0) - 0.5;
  let B2 = textureSampleGrad(webT, rep, (qb + R * L * 0.8 - v * (fract(ph + 0.71) - 0.5)) / vec2f(40.0, 20.0) + 0.71, ux / 26.0, uy / 13.0) - 0.5;
  let pat = (A.g * 1.0 + A.a * 0.4 + A.r * 0.5 + B.g * 0.5 + B.r * 0.8 + C.r * 0.35) * 1.0;
  return vec4f(pat, A.b * 0.8 + B.b * 0.9 + C.b * 0.5, ((B.b - B2.b) * 3.0 + A.b * 0.8) * 1.3, A.r * 0.7 + B.r * 0.9 + C.r * 0.4);
}`
      : '';
  return {
    patch,
    foam,
    own: !!webFn,
    back: !!back,
    crest,
    code:
      s +
      seamWGSL(2, binding) +
      CREST_READ +
      back +
      webFn +
      /* wgsl */ `
var<private> seamCt: vec4f = vec4f(0.0);
var<private> seamCv: f32 = 0.0;
var<private> seamHv: vec4f = vec4f(0.0);
var<private> seamWb: vec4f = vec4f(0.0);
var<private> seamFr: f32 = 0.0;
var<private> seamBack: bool = false;
var<private> seamA: f32 = 0.0;
var<private> seamSf: f32 = 0.0;
var<private> seamCl: f32 = 0.0;
var<private> seamOwn: f32 = 0.0;
var<private> seamHf: f32 = 0.0;
//
fn seamCoarse(p: vec2f) -> f32 {
  let r = abs(p - view.cam.xz); let m = max(max(r.x, r.y), 1.0);
  return clamp(exp2(ceil(log2(m / 28.0))) * 0.5, 0.5, 64.0) * 1.6;
}
fn seamTuck(q: vec2f, sp: f32) -> f32 {
  let k = seamH(3);
  if (k.w < 0.5 || k.w > 1.5) { return 0.0; }
  let w = max(k.y - k.x, 0.1);
  let c = saturate((seamCoreD(q) + 0.5 * sp) / (w + 0.5 * sp));
  return (k.z + seamH(6).z * sp) * smoothstep(0.4, 1.0, c);
}
fn seamCalm(q: vec2f) -> f32 {
  let k2 = seamH(6); let k = seamH(3);
  //
  if (k.w > 2.5) {
    let c = smoothstep(k.x - 4.0, mix(k.x, k.y, 0.7), seamSd(q)) * seamH(1).w * k2.y * (1.0 - seamH(13).z);
    //
    if (c > 0.0) { return c * smoothstep(0.0, 0.6, seamCellF(q).y); }
    return c;
  }
  return smoothstep(-k2.x, k.x, seamSd(q)) * seamH(1).w * k2.y;
}
fn seaDisp(p: vec2f, sp: f32) -> vec4f {
  let d = seamSeaDisp0(p, sp);
  if (seamSd(p) < -seamH(6).x - 8.0) { return d; }
  let a = sA(p);
  var o = mix(d.xyz, a.xyz, seamCalm(p + a.xz));
  o.y -= seamTuck(p + o.xz, sp);
  return vec4f(o, d.w);
}
fn seamFineDisp(p: vec2f, sp: f32) -> vec4f {
  let k = seamH(7); //
  let a = sA(p);
  let calm = seamCalm(p + a.xz);
  var d0 = a;
  if (calm < 0.999) { d0 = seamSeaDisp0(p, sp); }
  var o = mix(d0.xyz, a.xyz, calm);
  let q = p + o.xz;
  let c = seamCell(q, 0);
  //
  o.y += (c.x - a.y) * smoothstep(0.0, 0.3, c.w) * k.w * select(1.0, seamCellF(q).y, calm < 0.999);
  o.y -= seamTuck(q, k.z);
  //
  let e = seamBox(p) + k.x;
  o.y -= (0.25 + 0.35 * sp) * (1.0 - smoothstep(0.0, k.y, e));
  return vec4f(o, d0.w);
}
fn seamShoreOf(p: vec2f, s: vec4f) -> vec4f {
  let g = seamT(4).w * seamH(1).w;
  if (g <= 0.0) { return s; }
  let k = g * smoothstep(-40.0, -16.0, seamBox(p));
  if (k <= 0.0) { return s; }
  let d = seamCell(p, 3).z;
  let e = 3.0;
  let gr = vec2f(seamCell(p + vec2f(e, 0.0), 3).z - seamCell(p - vec2f(e, 0.0), 3).z, seamCell(p + vec2f(0.0, e), 3).z - seamCell(p - vec2f(0.0, e), 3).z);
  let n = select(s.yz, gr / max(length(gr), 1e-3), length(gr) > 0.5);
  return vec4f(mix(s.x, d, k), mix(s.yz, n, k), s.w);
}
fn seamBox(p: vec2f) -> f32 { let r = seamH(0); let e = max(r.xy - p, p - r.zw); return -max(e.x, e.y); }
fn seamHostCut(xz: vec2f, px: vec2f, rest: vec2f, fine: bool) -> bool {
  let k = seamH(3); let pk = seamH(7);
  if (!fine && pk.x > 0.0 && seamBox(rest) > pk.y - pk.x) { return true; }
  if (k.w < 0.5) { return false; }
  if (k.w > 2.5) {
    let d = seamCoreD(xz);
    if (seamBack) {
      if (d < -seamH(6).w - select(0.5, 2.0, seamT(4).x > 1.001)) { return true; }
      //
      return seamT(4).y > 0.5 && seamCellF(xz).z > 0.5;
    }
    return d > -seamH(6).w;
  }
  let c = seamCoverOf(xz);
  if (k.w > 1.5) { return c >= 1.0 || (c > 0.0 && seamNoise(px) < c); }
  return c >= 1.0;
}
fn seamUnfold(xz: vec2f, h: f32, s: vec2f) -> vec2f {
  let o = clamp(h, -8.0, 8.0) * s * 1.2;
  let k = seamH(9).w;
  if (k <= 0.0 || seamBox(xz) < -34.0) { return o; }
  let c = seamCell(xz, 0); let g = seamCell(xz, 1);
  let add = g.xy - g.zw;
  let m = clamp(c.y, -8.0, 8.0) * (s - add) * 1.2;
  return mix(o, m, k * smoothstep(-34.0, -20.0, seamBox(xz)));
}
//
fn seamRough(xz: vec2f) -> vec4f {
  if (seamH(14).w <= 0.0 || seamBox(xz) < -30.0) { return vec4f(0.0); }
  let e = seamCell(xz, 3);
  let g = seamChurn(xz, e.z, e.y, seamExt(xz).z) * seamH(1).w;
  if (g <= 0.0) { return vec4f(0.0); }
  return vec4f(seamHeave(xz, seamH(4).x) * g, g);
}
//
fn seamClear(xz: vec2f) -> f32 {
  let g = seamH(15).x;
  if (g <= 0.0 || seamBox(xz) < -40.0) { return 0.0; }
  let e = seamCell(xz, 3);
  //
  let rag = seamRag(xz * 0.6) * 8.0;
  return g * smoothstep(-16.0, 10.0, seamSd(xz) + rag) * smoothstep(-1.0, 4.0, e.z) * seamH(1).w;
}
fn seamHostFoamIn(xz: vec2f, spread: f32) -> f32 {
  let g = seamH(5).w;
  if (g <= 0.0 || seamBox(xz) < -32.0) { return 0.0; }
  let f = seamCell(xz, 2).x;
  return saturate(f * g + spread * 0.5 * smoothstep(0.0, 0.4, f));
}
`,
  };
}

import { caught as __pierCaught } from '../hooks.js';
