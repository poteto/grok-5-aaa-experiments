const FN = /* wgsl */ `
fn pwt_s(p: vec2f) -> f32 { let z = ex_pwtrench_data(0); return mix(z.w, 1.0, 1.0 - smoothstep(z.z * 0.6, z.z, distance(p, z.xy))); }
fn pwt_out(p: vec2f) -> f32 { let z = ex_pwtrench_data(0); return smoothstep(z.z * 0.7, z.z, distance(p, z.xy)); }
// depth as the host's print shading should read it. f: weight, gain from far off
fn pwt_k(s: vec4f) -> f32 { return smoothstep(0.05, 0.55, s.g); }
fn pwt_d(s: vec4f, f: vec3f) -> f32 {
  let d = -s.r; if (d <= 0.0 || f.x <= 0.0) { return d; }
  let K = ex_pwtrench_data(1);
  let pocket = (K.z * min(d, 0.03) + K.w * max(d - 0.03, 0.0)) * f.y;
  return mix(d, mix(K.y * d * mix(1.0, ex_pwtrench_data(8).x, f.z), pocket, pwt_k(s)), f.x);
}
fn pwt_a(s: vec4f, f: vec3f) -> vec4f { return vec4f(-pwt_d(s, f), s.gba); }
// how far a point lies in or just behind a pocket, seen from far and low
fn pwt_far(uv: vec2f, st: vec2f, lod: f32) -> f32 {
  let t0 = ex_pwtrench_data(8).y; var m = 0.0;
  for (var i = 0; i < 6; i++) {
    let u = f32(i) / 5.0;
    let s = textureSampleLevel(fA, linearSmp, uv + st * (u * 1.5 - 0.5), lod);
    m = max(m, smoothstep(t0, t0 + 0.02, -s.r) * smoothstep(0.25, 0.5, s.g) * (1.0 - 0.25 * u * u));
  }
  return m;
}
// snow held up around each bearing leg. x height, yz gradient, w share of a hollow it fills
fn pwt_bed(p: vec2f, sp: f32) -> vec4f {
  let bb = ex_pwtrench_data(9);
  if (bb.z <= 0.0) { return vec4f(0.0); }
  let e0 = p - bb.xy; if (dot(e0, e0) > bb.z) { return vec4f(0.0); }
  var o = vec4f(0.0);
  let r0 = clamp(sp, 0.035, 0.05); let r1 = r0 + clamp(sp * 3.0, 0.14, 0.18) * bb.w;
  for (var j = 0; j < 4; j++) { let f = ex_pwtrench_data(10 + j); if (f.z <= 0.0) { continue; }
    let e = p - f.xy; let d2 = dot(e, e); if (d2 > r1 * r1 * 1.8) { continue; } let d = sqrt(d2) + 1e-5;
    let n = vnoise(p * 13.0 + 3.1) - 0.5;
    let u = saturate((d * (1.0 + 0.45 * n) - r0) / (r1 - r0)); let h = f.z * (1.0 + 0.35 * n);
    let s = 1.0 - u * u * (3.0 - 2.0 * u); let v = h * s * (0.6 + 0.4 * s);
    if (v > o.x) { o = vec4f(v, -e / d * (h * (0.6 + 0.8 * s) * 6.0 * u * (1.0 - u) / (r1 - r0)), f.w); } }
  return o;
}
fn pwt_b(d: f32, w: f32) -> f32 { return select(d, d * mix(1.0, ex_pwtrench_data(3).x, w), d > 0.0); }
fn pwt_v(v: f32, w: f32) -> f32 { return mix(v, 1.0, saturate(ex_pwtrench_data(3).w) * w); }
`;

const TOUCH = /* wgsl */ `
  if (inside && reach > 0.0) {
    let tK = ex_pwtrench_data(2); let tw = tK.x * pwt_out(p) * efade;
    if (tw > 0.0 && a.r < -0.004) {
      let td = -textureSampleLevel(fA, linearSmp, uv, max(lod0, 1.0)).r;
      let tin = smoothstep(0.02, 0.07, td) * tw;
      if (tin > 0.0) {
        let tg = textureSampleLevel(fB, linearSmp, uv, max(lod0, 1.6));
        let tkd = normalize(l.xz + vec2f(1e-5));
        // walls turned to the bright sky take a little more light
        let tf = clamp(-dot(tg.xy, tkd) * 0.25, -0.3, 0.3) * tK.z;
        let topen = skyOpen * alb * frame.params2.y;
        let tlw = vec3f(0.2126, 0.7152, 0.0722);
        let tly = max(l.y, 0.06);
        let tfs = dot(E * ((0.6 * tly + 0.4 * (tly + 0.3) / 1.3) / PI) * alb * frame.params2.x, tlw);
        let tlo = max(dot(topen, tlw), 1e-4);
        // bounced sun fills the hollow in sunlit surroundings
        let tfill = (topen / tlo) * tfs * 0.12 * tK.y * outer * (0.6 + 0.4 * tg.w);
        amb = mix(amb, amb * (1.0 + tf) + tfill * max(0.4, 1.0 + tf), tin);
      }
    }
  }
  {
    let pb = pwt_bed(p, 0.01);
    if (pb.x > 0.0) { let pkd = normalize(vec3f(l.x, 1.1, l.z)); amb *= clamp(1.0 - dot(pb.yz, pkd.xz) * 0.4, 0.9, 1.1); sunL *= clamp(1.0 - dot(pb.yz, l.xz) * 1.2, 0.8, 1.2); }
  }
  `;

export function shadeCode(src, log) {
  if (src.includes('fn pwt_s(')) return src;
  let code = src;
  const rep = (a, b, must = true) => {
    if (!code.includes(a)) {
      if (must) log.push(a.slice(0, 50));
      return false;
    }
    code = code.replace(a, () => b);
    return true;
  };
  if (!['fn displaced(', 'var d = defH(p, lod);'].every((s) => code.includes(s))) {
    log.push('displaced');
    return src;
  }
  rep('fn displaced(', FN + 'fn displaced(');
  const BED =
    ' if (!gCaster) { let pb = pwt_bed(p, spacing); if (pb.x > 0.0) { d += pb.x * (1.0 - 0.5 * (1.0 - pb.w) * smoothstep(0.03, 0.08, -d)); } }';
  if (code.includes('var d = defH(p, lod); d = cs_h(p, lod, d);'))
    rep(
      'var d = defH(p, lod); d = cs_h(p, lod, d);',
      'var d = defH(p, lod); d *= pwt_s(p); d = cs_h(p, lod, d);' + BED,
    );
  else rep('var d = defH(p, lod);', 'var d = defH(p, lod); d *= pwt_s(p);' + BED);
  const lip = /let s = lipShift\(w\)( \* \(1\.0 - 0\.6 \* saturate\(cs_k\(w\.xz\)\)\))?;/.exec(code);
  if (lip) rep(lip[0], lip[0].slice(0, -1) + ' * mix(1.0, ex_pwtrench_data(2).w, pwt_out(w.xz));');
  const G =
    'let pwtW = saturate(ex_pwtrench_data(1).x) * pwt_out(p); let pwtF = smoothstep(7.0, 11.0, dist) * pwtW; let pwtG = vec3f(pwtW, mix(1.0, ex_pwtrench_data(5).x, pwtF), pwtF);';
  const KG =
    '(ex_pwtrench_data(6).z * saturate(ex_pwtrench_data(1).x) * pwt_out(p) * (1.0 - smoothstep(0.01, 0.04, -a.r)))';
  rep('let bare0 = dist01 >= 1.0 &&', `let bare0 = dist01 >= 1.0 && ${KG} <= 0.0 &&`, false);
  rep(
    'let keep = (1.0 - dist01) * det * TP.tune.x;',
    `let keep = (1.0 - dist01 * (1.0 - ${KG})) * det * TP.tune.x;`,
    false,
  );
  const T0 = 'if (inside && reach > 0.0 && trkK > 0.0) {',
    T1 = 'let dep = -a.r; let depW = -a3.r;';
  if (code.includes(T0) && code.includes(T1)) {
    rep(T0, T0 + ' ' + G);
    rep(
      'let a1 = textureSampleLevel(fA, linearSmp, uv, max(lod0, 1.0));',
      'let a1 = pwt_a(textureSampleLevel(fA, linearSmp, uv, max(lod0, 1.0)), pwtG);',
    );
    rep(
      'let a2 = textureSampleLevel(fA, linearSmp, uv, max(lod0, 2.3));',
      'let a2 = pwt_a(textureSampleLevel(fA, linearSmp, uv, max(lod0, 2.3)), pwtG);',
    );
    rep(T1, 'let dep = pwt_d(a, pwtG); let depW = pwt_b(-a3.r, pwtW);');
    code = code.replace(
      /let (h[123]|s[012]) = -textureSampleLevel\(fA, linearSmp, ([^;]*?)\)\.r;/g,
      'let $1 = pwt_d(textureSampleLevel(fA, linearSmp, $2), pwtG);',
    );
    rep('let relT = clamp(1.0 + (a.r - a2.r)', 'let relT = clamp(1.0 + (-dep - a2.r)');
    rep(
      'let V0 = clamp(mix(b1.w, b2.w, 0.35 + 0.4 * st2), 0.04, 1.0);',
      'let V0 = pwt_v(clamp(mix(b1.w, b2.w, 0.35 + 0.4 * st2), 0.04, 1.0), pwtW);',
    );
    rep(
      'aheadV = min(textureSampleLevel(fB, linearSmp, q1, 1.5).w, textureSampleLevel(fB, linearSmp, q2, 2.0).w);',
      'aheadV = pwt_v(min(textureSampleLevel(fB, linearSmp, q1, 1.5).w, textureSampleLevel(fB, linearSmp, q2, 2.0).w), pwtW);',
    );
    rep(
      'let wIn = saturate(max(mask, smoothstep(0.0, 0.012, depH) * 0.8 * ex_tracks_halo())) * efade;',
      'let wIn = saturate(max(mask * mix(1.0, mix(ex_pwtrench_data(6).w, 1.0, max(smoothstep(0.01, 0.035, -a.r), lipK)), pwtW), smoothstep(0.0, 0.012, depH) * 0.8 * ex_tracks_halo() * mix(1.0, ex_pwtrench_data(4).x, pwtW))) * efade;',
    );
    rep(
      'let mask = saturate(max(max(a.a, a1.a * 1.2), lipK * 0.9));',
      'let mask = saturate(max(max(a.a, a1.a * 1.2 * mix(1.0, ex_pwtrench_data(4).x, pwtW)), lipK * 0.9));',
    );
    rep(
      'let g0 = mix(mix(b.xy, b1.xy, 0.6 - 0.2 * saturate(cr)), b2.xy * 1.2, saturate(st2 * (0.7 - 0.15 * saturate(cr) + 0.15 * cm + 0.2 * wk)));',
      'let g0 = mix(mix(b.xy, b1.xy, 0.6 - 0.2 * saturate(cr)), b2.xy * 1.2, saturate(st2 * (0.7 - 0.15 * saturate(cr) + 0.15 * cm + 0.2 * wk))) * mix(1.0, ex_pwtrench_data(3).y, pwtW);',
    );
  }
  const F0 = 'if (ft_k() > 0.0 && inside && reach > 0.0) {';
  if (code.includes(F0)) {
    rep(F0, F0 + ' ' + G + ' let pwtP = p + vec2f(0.8, -0.6) * max(-a.r, 0.0) * ex_pwtrench_data(4).y * pwtW;');
    rep(
      'let dW = -textureSampleLevel(fA, linearSmp, uv, 4.0).r;',
      'let dW = pwt_b(-textureSampleLevel(fA, linearSmp, uv, 4.0).r, pwtW);',
    );
    let n = 0;
    code = code.replace(/let (d[012]) = -textureSampleLevel\(fA, linearSmp, ([^;]*?)\)\.r;/g, (m, v, s) => {
      n++;
      return `let ${v} = pwt_d(textureSampleLevel(fA, linearSmp, ${s}), pwtG);`;
    });
    if (n !== 3) log.push('ft d');
    rep(
      'let d3 = -textureSampleLevel(fA, linearSmp, uw, max(lod0, 2.8)).r;',
      'let d3 = pwt_b(-textureSampleLevel(fA, linearSmp, uw, max(lod0, 2.8)).r, pwtW);',
    );
    rep(
      'let gb = textureSampleLevel(fB, linearSmp, uv, max(lod0, 2.2)).xy;',
      'let gb = textureSampleLevel(fB, linearSmp, uv, max(lod0, 2.2)).xy * mix(1.0, ex_pwtrench_data(3).y, pwtW);',
    );
    rep(
      '* rg * TP.deform.zw;',
      '* rg * TP.deform.zw * mix(1.0, ex_pwtrench_data(5).w, pwtW * smoothstep(0.01, 0.04, -a.r));',
    );
    rep(
      'let dd = max(d0, max(d1 * 0.9, d2 * 0.65)) * max(0.4, 1.0 + 0.35 * nz + 0.25 * cz * rg) * (1.0 + 0.6 * far + 0.3 * nr);',
      `let pwtC = ex_pwtrench_data(7); let pwtGrit = pwtC.x * pwtW * (1.0 - smoothstep(0.008, 0.016, pxw));
      var pwtN = 0.0; var pwtR = 0.0;
      if (pwtGrit > 0.0) {
        // a second, coarser layer of the host's broken snow laid over the wall, in uneven patches
        let nG = nrm(gb0 + gb); var w4 = abs(nG); w4 = w4 * w4; w4 = w4 * w4; w4 /= (w4.x + w4.y + w4.z);
        var g4 = vec3f(0.0); var c4 = 0.0; let T4 = 0.62;
        if (w4.y > 0.05) { let t = ft_rub(wp.zx, dwx.zx, dwy.zx, T4, 0.61); g4 += vec3f(t.y, 0.0, t.x) * w4.y; c4 += t.z * w4.y; }
        if (w4.x > 0.05) { let t = ft_rub(wp.yz, dwx.yz, dwy.yz, T4, 0.17); g4 += vec3f(0.0, t.x, t.y) * w4.x; c4 += t.z * w4.x; }
        if (w4.z > 0.05) { let t = ft_rub(wp.yx, dwx.yx, dwy.yx, T4, 0.39); g4 += vec3f(t.y, t.x, 0.0) * w4.z; c4 += t.z * w4.z; }
        g4 -= nG * dot(g4, nG);
        let pk4 = pwtGrit * mix(0.6, 1.3, smoothstep(0.3, 0.7, vnoise3(wp * 11.0 + 2.3)));
        pwtN = clamp(c4 * 0.8, -1.0, 1.0) * pk4;
        pwtR = clamp(-dot(g4, normalize(vec3f(l.x, 1.0, l.z))) * 1.2 + c4 * 0.3, -0.45, 0.5) * pk4; }
      let dd = max(d0, max(d1 * 0.9, d2 * 0.65)) * max(0.4, 1.0 + 0.35 * nz + 0.25 * cz * rg + 0.35 * pwtN) * (1.0 + 0.6 * far + 0.3 * nr);`,
    );
    rep(
      'let cov = smoothstep(0.011 - 0.005 * far, 0.028 - 0.008 * far - 0.004 * nr, dd);',
      `var pwtM = 0.0;
      if (pwtF > 0.0 && pwtC.w > 0.0) { let reachF = clamp(fpx / vy * 6.0, 0.03, 0.16) * ex_pwtrench_data(5).y * low;
        pwtM = saturate(pwt_far(uw, vh * TP.deform.zw * reachF, max(lod0, 1.0)) * (1.1 + 0.5 * nz) * pwtC.w) * pwtF; }
      let pwtE = mix(1.0, pwtC.z, pwtW * pwt_k(textureSampleLevel(fA, linearSmp, uw, max(lod0, 1.5))));
      let cov = max(smoothstep((0.011 - 0.005 * far) * pwtE, (0.028 - 0.008 * far - 0.004 * nr) * pwtE, dd), pwtM);`,
    );
    rep(
      'let core = smoothstep(0.014, 0.05 - 0.01 * nr, dd);',
      'let core = max(smoothstep(0.014 * mix(1.0, pwtE, 0.5), mix(0.05, ex_pwtrench_data(6).x, pwtW * (1.0 - pwtF)) - 0.01 * nr, dd), pwtM);',
    );
    rep(
      'let rel = clamp(-dot(g3, kd3) * 1.0 + cz * 0.25, -0.4, 0.45) * cr;',
      'let rel = clamp(clamp(-dot(g3, kd3) * 1.0 + cz * 0.25, -0.4, 0.45) * cr * mix(1.0, ex_pwtrench_data(8).z, pwtW) + pwtR, -0.55, 0.6);',
    );
    rep(
      'let ck = max(ft_churn(), 0.0) * fk * (1.0 - cov);',
      'let ck = max(ft_churn(), 0.0) * fk * (1.0 - cov) * mix(1.0, pwtC.y, pwtW);',
    );
    rep(
      'band *= mix(1.0, saturate(0.75 + 0.9 * cz + 0.6 * nz), saturate(cr));',
      'band *= mix(1.0, saturate(0.75 + 0.9 * cz + 0.6 * nz), saturate(cr)) * mix(1.0, saturate(0.5 + 1.2 * pwtN), saturate(pwtGrit));',
    );
    rep(
      'mix(ft_dark() * 1.35, ft_dark(), core)',
      'mix(ft_dark() * mix(1.35, ex_pwtrench_data(6).y, pwtW), ft_dark(), core) * mix(1.0, ex_pwtrench_data(3).z, pwtW * (1.0 - pwtF * ex_pwtrench_data(5).z)) * (1.0 - ex_pwtrench_data(8).w * pwtM)',
    );
    rep(
      'let rk = saturate(band * ft_rim()) * fk * (0.75 + 0.5 * nz);',
      'let rk = saturate(band * ft_rim()) * fk * (0.75 + 0.5 * nz) * mix(1.0, ex_pwtrench_data(4).z, pwtW);',
    );
    rep('* ft_carry() * low;', '* ft_carry() * low * mix(1.0, ex_pwtrench_data(4).w, pwtW);');
    const i0 = code.indexOf(F0),
      i1 = code.indexOf('let fbb = ex_footing_data(', i0);
    if (i1 > i0)
      code = code.slice(0, i0) + code.slice(i0, i1).replace(/vnoise\(p \*/g, 'vnoise(pwtP *') + code.slice(i1);
  }
  if (
    !['let skyOpen', 'let alb', 'var amb', 'let outer', 'var reach', 'var sunL = direct;'].every((s) =>
      code.includes(s),
    )
  ) {
    log.push('light');
    return code;
  }
  const at = 'if (frame.fm[0].w > 0.0) {\n    // soft light from the key';
  const ct = '  {\n    let fbb = ex_footing_data(';
  if (code.includes(ct)) rep(ct, TOUCH + ct);
  else if (code.includes(at)) rep(at, TOUCH + '  ' + at);
  else rep('let col = sunL + amb;', TOUCH + '  let col = sunL + amb;');
  return code;
}

export function filtCode(src, I) {
  const A = '  var h = mix(min(m.r, hi2 + 0.004), acc.r, 0.8);\n  let wp = G.xy + vec2f(c) * G.z;';
  const Z = 'textureStore(dst, c, vec4f(h, acc.g, acc.b, dmask));';
  if (!src.includes(A) || !src.includes(Z)) return src;
  const f = (v) => (+v).toFixed(3);
  return src
    .replace(
      A,
      () =>
        A +
        `
  let pwtF = smoothstep(0.5, 0.7, distance(wp, vec2f(${f(I[0])}, ${f(I[1])})));
  let pwtH = mix(m.r, acc.r, 0.45);
  let pwtD = clamp(max(max(acc.g * 1.5, acc.b * 1.5), smoothstep(0.0015, 0.012, abs(pwtH))), 0.0, 1.0);
  if (pwtF >= 1.0) { textureStore(dst, c, vec4f(pwtH, acc.g, acc.b, pwtD)); return; }`,
    )
    .replace(Z, 'textureStore(dst, c, vec4f(mix(h, pwtH, pwtF), acc.g, acc.b, mix(dmask, pwtD, pwtF)));');
}
