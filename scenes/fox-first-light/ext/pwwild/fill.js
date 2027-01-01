export const FILL = { lift: 0.2, hue: 0.45, grain: 1.0, level: 1.3, clean: 0.8, core: 0.6 };

const FN = /* wgsl */ `
var<private> cb_k: f32 = 0.0;
fn pwh_rub(q: vec2f, gx: vec2f, gy: vec2f, T: f32, o: f32) -> vec3f {
  let t = textureSampleGrad(tRub, repSmp, q / T + o, gx / T * 1.2, gy / T * 1.2).xyz;
  return vec3f(t.xy * 0.75 / (1.0 + 0.4 * length(t.xy)), clamp(t.z * 5.0, -1.5, 1.5));
}
`;

const body = (fill) => /* wgsl */ `
  cb_k = 0.0;
  if (inside && reach > 0.0) {
    let hZ = ex_pwwild_data(0);
    let hw = hZ.w * (1.0 - smoothstep(hZ.z, hZ.z + 0.12, distance(p, hZ.xy))) * efade;
    if (hw > 0.0 && a.r < -0.005) {
      let hK = ex_pwwild_data(1); let hC = ex_pwwild_data(2);
      let LW = vec3f(0.2126, 0.7152, 0.0722);
      let dep = -textureSampleLevel(fA, linearSmp, uv, max(lod0, 1.0)).r;
      let depW = -textureSampleLevel(fA, linearSmp, uv, max(lod0, 3.0)).r;
      let w = hw * smoothstep(0.012, 0.06, max(dep, depW));
      if (w > 0.0) {
        let B2 = textureSampleLevel(fB, linearSmp, uv, max(lod0, 2.2));
        let nW = nrm(gb0 + B2.xy);
        var open = skyOpen * alb * frame.params2.y;
        ${fill ? 'if (frame.fm[0].w > 0.0) { let kh = normalize(frame.fm[0].xz); let F = frame.fm[10]; let fc = -dot(gb0, kh) * F.x + F.w; open *= fmFill(fc / (1.0 + abs(fc)), 1.0, 0.2, frame.fm[11].w); }' : ''}
        let lo = max(dot(open, LW), 1e-5);
        let la = max(dot(amb, LW), 1e-5);
        let ly = max(l.y, 0.06);
        let ls = max(dot(E * ((0.6 * ly + 0.4 * (ly + 0.3) / 1.3) / PI) * alb * frame.params2.x, LW), 1e-5);
        let shade = 1.0 - smoothstep(0.15, 0.8, dot(sunL, LW) / ls);
        let kd = normalize(vec3f(l.x, 1.0, l.z));
        // the deepest, most enclosed part stays darker
        let core = smoothstep(0.12, 0.18, depW) * (1.0 - smoothstep(0.3, 0.6, B2.w));
        // a gain that follows the broad form, so the host's own modelling survives it; it eases off where the inside is already bright
        let form = clamp(1.0 + (dot(nW, kd) - dot(nGeo, kd)) * 0.6, 0.8, 1.2);
        let room = 1.0 - smoothstep(0.7, 1.3, la / (lo * max(hK.w, 0.05)));
        let gain = 1.0 + hK.x * (1.0 - hC.w * core) * form * mix(0.4, 1.0, room);
        let k = w * shade;
        var c2 = amb * mix(1.0, gain, k);
        c2 = mix(c2, open / lo * dot(c2, LW), saturate(hK.y) * k);
        // granules on the walls in loose patches, fewer on the clean lip
        let rd = normalize(p - hZ.xy + vec2f(1e-5));
        let clean = hC.z * smoothstep(0.55, 0.9, dot(rd, hC.xy)) * (1.0 - smoothstep(0.08, 0.16, dep));
        let patchy = smoothstep(0.35, 0.7, vnoise3(wp * 8.0 + 3.1) * 0.7 + vnoise3(wp * 19.0 + 1.7) * 0.3);
        let gk = hK.z * w * (1.0 - clean) * mix(0.25, 1.2, patchy) * smoothstep(0.03, 0.08, dep);
        if (gk > 0.01) {
          var w3 = abs(nW); w3 = w3 * w3; w3 *= w3; w3 /= (w3.x + w3.y + w3.z);
          let T = 0.3; var g3 = vec3f(0.0); var cz = 0.0;
          if (w3.y > 0.05) { let t = pwh_rub(wp.xz, dwx.xz, dwy.xz, T, 0.61); g3 += vec3f(t.x, 0.0, t.y) * w3.y; cz += t.z * w3.y; }
          if (w3.x > 0.05) { let t = pwh_rub(wp.zy, dwx.zy, dwy.zy, T, 0.17); g3 += vec3f(0.0, t.y, t.x) * w3.x; cz += t.z * w3.x; }
          if (w3.z > 0.05) { let t = pwh_rub(wp.xy, dwx.xy, dwy.xy, T, 0.83); g3 += vec3f(t.x, t.y, 0.0) * w3.z; cz += t.z * w3.z; }
          g3 -= nW * dot(g3, nW);
          let rel = clamp((-dot(g3, kd) * 1.1 + cz * 0.22) * gk, -0.35, 0.4);
          c2 *= 1.0 + rel * 0.8;
          sunL *= 1.0 + rel;
        }
        amb = c2;
        cb_k = k * saturate(hK.x * 2.0);
      }
    }
  }
`;

export function fillCode(code, log) {
  if (code.includes('fn pwh_rub(')) return code;
  const at = ['let col = sunL + amb + rsIn;', 'let col = sunL + amb;'].find((s) => code.includes(s));
  const need = [
    'fn shade(i: VOut) -> GOut {',
    'let skyOpen',
    'let alb',
    'var amb',
    'var sunL',
    'var tRub',
    'fn vnoise3(',
    'var dwx',
    'fn nrm(',
  ];
  const miss = need.filter((s) => !code.includes(s));
  if (!at || miss.length || /var<private> cb_k/.test(code)) {
    log.push('fill ' + (miss.join(',') || 'anchor'));
    return code;
  }
  const fill = code.includes('amb *= fmFill(swell, 1.0, 0.2, frame.fm[11].w);');
  code = code.replace('fn shade(i: VOut) -> GOut {', () => FN + 'fn shade(i: VOut) -> GOut {');
  code = code.replace(at, () => body(fill) + '  ' + at);
  return code.replace(
    /setAmbientFraction\(([^;]*), col\);/,
    (m, s) => `setAmbientFraction(mix(${s}, max(${s}, amb * 0.8), cb_k), col);`,
  );
}
