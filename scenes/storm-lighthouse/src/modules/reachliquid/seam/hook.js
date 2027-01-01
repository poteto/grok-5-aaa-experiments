import { seamWGSL } from './api.js';

import { caught as tap } from '../hooks.js';
export { tap };

export function seamSurface(code, binding) {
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
  var ${d} = seaDisp(${p}, ${sp});
  if (seamFine) { ${d} = seamFineDisp(${p}, ${sp}, ${d}); }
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
    back = `
fn seamSceneZ(pos: vec4f) -> f32 {
  let z = textureLoad(sceneDepthCopy, vec2i(pos.xy), 0);
  if (seamBack && z > 0.0 && abs(linearDepth(z) - linearDepth(pos.z)) < 0.5) { return 0.0; }
  return z;
}
@fragment fn fs(${vin}: ${vty}) -> SceneOut { return seamFs(${vin}); }
@fragment fn fsSeamBack(${vin}: ${vty}) -> @location(0) vec4f { seamBack = true; let c = seamFs(${vin}).color.rgb; return vec4f(c, 0.6 + 0.4 * seamA); }`;
  }
  s = s.replace(
    'G = guideAt(p, view.cam.w, shoreAt(p).x);',
    'G = guideAt(p + seamSlide(p), view.cam.w, shoreAt(p).x);',
  );
  s = s
    .replace(/\b(fxStrike|fxSea)\(p, /g, '$1(p + seamSlide(p), ')
    .replace(/G = (focusAt|guideAt)\(p, view\.cam\.w, cs/g, 'G = $1(p + seamSlide(p), view.cam.w, cs');
  const unf = 'let unfold = clamp(B.w, -8.0, 8.0) * B.xy * 1.2;';
  if (s.includes(unf)) s = s.replace(unf, `let unfold = seamUnfold(${vin}.w.xz, B.w, B.xy);`);
  else
    s = s.replace(
      'let unfold = clamp(B.w, -8.0, 8.0) * B.xy * 1.2 ',
      `let unfold = seamUnfold(${vin}.w.xz, B.w, B.xy) `,
    );
  const chs = '  let chopS = fine + mid;';
  if (s.includes(chs) && /var mid = /.test(s) && /var fine = /.test(s))
    s = s.replace(
      chs,
      `  seamHv = seamRough(${vin}.w.xz);
  if (seamHv.w > 0.0) { mid = mid * (1.0 + 0.5 * seamHv.w) + seamHv.yz * 0.5; fine *= 1.0 + 0.5 * seamHv.w; }\n` + chs,
    );
  const ret0 = '  var o: SceneOut;';
  if (s.includes('var col = water;') && /let cdir = /.test(s))
    s = s.replace(
      ret0,
      `  if (seamHv.w > 0.0) {
    let k9 = seamH(15).z * saturate(seamHv.w * 1.4);
    let lit9 = dot(-seamHv.yz, normalize(cdir + Vh * 0.8)) * 2.6 + seamHv.x * 0.45;
    col *= mix(1.0, clamp(exp2(lit9), 0.5, 1.7), k9);
  }\n` + ret0,
    );
  const fa = '  // ---- foam structure';
  let foam = false;
  if (
    s.includes(fa) &&
    /var Fm\b/.test(s) &&
    /var thick\b/.test(s) &&
    /var evKeep\b/.test(s) &&
    /(?:let|var) spread\b/.test(s)
  ) {
    const web = /fn driftWeb\(/.test(s) && /let qx = /.test(s) && /let qy = /.test(s) && /let Lh = /.test(s);
    s = s.replace(
      fa,
      () =>
        `  seamSf = seamHostFoamIn(${vin}.w.xz, spread);
  ${web ? `if (seamSf > 0.0 && seamH(15).w > 0.0) { seamWb = seamWeb(${vin}.w.xz, fx_, fy_, Lh); }` : ''}
  if (seamSf > 0.0) { Fm = max(Fm, seamSf * 1.2); thick = max(thick, saturate((seamSf - 0.25) * 1.3)); evKeep = max(evKeep, saturate(seamSf * 2.0)); }
` + fa,
    );
    foam = true;
    s = s.replace(
      /(let fxMix = )([^;\n]*);/,
      (m, a, b) => `seamSf = seamHostFoamIn(${vin}.w.xz, 0.0);\n  ${a}(${b}) * (1.0 - saturate(seamSf * 2.0));`,
    );
    const wb = '  // ---- water body';
    if (web && s.includes(wb) && /var fcore = 0\.0;/.test(s) && /var fh = 0\.0;/.test(s) && /var fmot = 0\.0;/.test(s))
      s = s.replace(
        wb,
        () =>
          `  if (seamSf > 0.0) {
    //
    let amt9 = seamSf * 1.05 - 0.6 + 0.2 * seamFr + seamWb.x * (1.45 - 0.4 * seamFr) + seamHv.x * 0.3;
    let k9 = smoothstep(0.0, 0.3, seamSf) * seamH(14).x * seamH(15).w;
    let mat9 = smoothstep(-0.05, 0.3, amt9);
    let veil9 = smoothstep(-0.45, 0.15, amt9 + seamWb.w * 1.0) * 0.4;
    let own9 = max(mat9 * 0.97, veil9);
    //
    alpha = mix(alpha, max(own9, alpha * 0.45), k9);
    fcore = mix(fcore, mat9, k9);
    fh = mix(fh, seamWb.y, k9);
    thick = max(thick, mat9 * k9 * 0.8);
  }
` + wb,
      );
    const fc = 'col = mix(water, foamKnee(fc * frame.ev3.z, dist), alpha);';
    if (s.includes(fc))
      s = s.replace(
        fc,
        'fc *= (1.0 + seamH(14).y * saturate(seamSf * 1.5) * (0.4 + 0.6 * fcore)) * clamp(1.0 + seamWb.z * saturate(seamSf * 2.0) * seamH(14).x * seamH(15).w, 0.55, 1.5);\n    ' +
          fc,
      );
  }
  const webFn =
    foam && s.includes('seamWb = seamWeb')
      ? /* wgsl */ `
fn seamFlow(q: vec2f, gx: vec2f, gy: vec2f, m: f32, o: f32, v: vec2f, ph: f32) -> vec4f {
  let a = fract(ph + o); let b = fract(a + 0.5); let w = abs(1.0 - 2.0 * a);
  let s0 = textureSampleGrad(webT, rep, (q - v * (a - 0.5)) / m + o, gx / m, gy / m) - 0.5;
  let s1 = textureSampleGrad(webT, rep, (q - v * (b - 0.5)) / m + o + vec2f(0.37, 0.71), gx / m, gy / m) - 0.5;
  return mix(s0, s1, w) * inverseSqrt(w * w + (1.0 - w) * (1.0 - w));
}
fn seamWeb(xz: vec2f, gx: vec2f, gy: vec2f, L: vec2f) -> vec4f {
  let t = seamH(4).x; let E = seamExt(xz); seamFr = E.w;
  let T = 3.0; let v = E.xy * T;
  let ph = t / T + 0.35 * sin(xz.x * 0.11 + xz.y * 0.07);
  let q = xz + vec2f(sin(xz.y * 0.4 + t * 0.9), cos(xz.x * 0.37 - t * 0.8)) * 0.6;
  let A = seamFlow(q, gx, gy, 44.0, 0.37, v, ph);
  let qb = q + A.ga * 2.5;
  let B = seamFlow(qb, gx, gy, 16.0, 0.71, v, ph);
  let C = seamFlow(q + B.ga * 1.0, gx * 1.2, gy * 1.2, 6.5, 0.13, v, ph);
  let A2 = seamFlow(q + L * 1.0, gx * 1.5, gy * 1.5, 44.0, 0.37, v, ph);
  let B2 = seamFlow(qb + L * 0.4, gx * 1.5, gy * 1.5, 16.0, 0.71, v, ph);
  let pat = A.g * 1.1 + A.a * 0.6 + B.g * 0.8 + B.r * 0.7 + C.r * 0.5;
  return vec4f(pat, A.b * 0.8 + B.b * 0.9 + C.b * 0.5, ((A.b - A2.b) * 2.2 + (B.b - B2.b) * 2.2) * 1.6, B.r + C.r);
}`
      : '';
  s = s.replace('G = focusAt(p, view.cam.w,', 'G = focusAt(p + seamSlide(p), view.cam.w,');
  return {
    patch,
    foam,
    back: !!back,
    code:
      s +
      seamWGSL(2, binding) +
      back +
      webFn +
      /* wgsl */ `
var<private> seamHv: vec4f = vec4f(0.0);
var<private> seamWb: vec4f = vec4f(0.0);
var<private> seamFr: f32 = 0.0;
var<private> seamBack: bool = false;
var<private> seamA: f32 = 0.0;
var<private> seamSf: f32 = 0.0;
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
  if (k.w > 2.5) { return smoothstep(k.x - 4.0, mix(k.x, k.y, 0.7), seamSd(q)) * seamH(1).w * k2.y * (1.0 - seamH(13).z); }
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
fn seamFineDisp(p: vec2f, sp: f32, d0: vec4f) -> vec4f {
  let k = seamH(7); //
  let a = sA(p);
  var o = mix(seamSeaDisp0(p, sp).xyz, a.xyz, seamCalm(p + a.xz));
  let q = p + o.xz;
  let c = seamCell(q, 0);
  //
  o.y += (c.x - a.y) * smoothstep(0.0, 0.3, c.w) * k.w;
  o.y -= seamTuck(q, k.z);
  //
  let e = seamBox(p) + k.x;
  o.y -= (0.25 + 0.35 * sp) * (1.0 - smoothstep(0.0, k.y, e));
  return vec4f(o, d0.w);
}
fn seamBox(p: vec2f) -> f32 { let r = seamH(0); let e = max(r.xy - p, p - r.zw); return -max(e.x, e.y); }
fn seamHostCut(xz: vec2f, px: vec2f, rest: vec2f, fine: bool) -> bool {
  let k = seamH(3); let pk = seamH(7);
  if (!fine && pk.x > 0.0 && seamBox(rest) > pk.y - pk.x) { return true; }
  if (k.w < 0.5) { return false; }
  if (k.w > 2.5) {
    let d = seamCoreD(xz);
    if (seamBack) { return d < -seamH(6).w - 0.5; }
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
fn seamHostFoamIn(xz: vec2f, spread: f32) -> f32 {
  let g = seamH(5).w;
  if (g <= 0.0 || seamBox(xz) < -32.0) { return 0.0; }
  let f = seamCell(xz, 2).x;
  return saturate(f * g + spread * 0.5 * smoothstep(0.0, 0.4, f));
}
`,
  };
}
