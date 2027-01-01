const swap = (s, a, b) => {
  if (!s.includes(a)) throw new Error('anchor missing: ' + a.slice(0, 40));
  return s.replace(a, b);
};

export const opaqueOnly = (code) => code.replace('if (alpha < M.alb.a) { discard; }', '');

export function patch(code, sample) {
  try {
    let s = code;
    const traced = s.includes('fn rfFloor(');
    const fl = traced ? 'select(1.0, 0.65, fsKind(i.fid - 1u) < 0.5)' : '1.0';
    s = swap(
      s,
      '@location(12) sl: vec3f };',
      '@location(12) sl: vec3f, @location(13) fq: vec2f, @location(14) @interpolate(flat) fid: u32 };',
    );
    s = swap(s, '@location(5) lm: vec2f) -> VO {', '@location(5) lm: vec2f, @location(6) fid: u32) -> VO {');
    s = swap(
      s,
      'o.col = col; o.t = t;',
      'o.col = col; o.t = t; o.fid = fid; if (fid > 0u) { o.fq = fsCoord(fid - 1u, uv); }',
    );
    s = swap(s, '@fragment fn fs(', sample + '\n@fragment fn fs(');
    s = swap(
      s,
      'let dpx = dpdx(i.uv.xy); let dpy = dpdy(i.uv.xy);',
      `let dpx = dpdx(i.uv.xy); let dpy = dpdy(i.uv.xy);
  let fdx = dpdx(i.fq); let fdy = dpdy(i.fq);
  var fd = fsNone();
  if (i.fid > 0u && FU.a.z > 0.0) { fd = fsSample(i.fq, fdx, fdy, fsFar(i.fid - 1u)); }`,
    );
    s = swap(
      s,
      'else { c = textureSampleGrad(tC, sClamp, i.uv.xy, dpx, dpy); nm = textureSampleGrad(tN, sClamp, i.uv.xy, dpx, dpy); d = textureSampleGrad(tD, sClamp, i.uv.xy, dpx, dpy); }',
      `else { c = textureSampleGrad(tC, sClamp, i.uv.xy, dpx, dpy);
      let fw = fd.w * FU.a.z * (1.0 - fsKept(i.fid - 1u));
      if (fw > 0.0) {
        let g = max(length(fdx), length(fdy)) * FS_T0; let k = clamp(FU.c.z / max(g, 1e-6), 1.0, 64.0);
        let kk = mix(1.0, k, fw);
        nm = textureSampleGrad(tN, sClamp, i.uv.xy, dpx * kk, dpy * kk);
        d = textureSampleGrad(tD, sClamp, i.uv.xy, dpx * kk, dpy * kk);
        nm = vec4f(mix(nm.xy, vec2f(0.5), fw * FU.c.w), nm.zw);
      } else { nm = textureSampleGrad(tN, sClamp, i.uv.xy, dpx, dpy); d = textureSampleGrad(tD, sClamp, i.uv.xy, dpx, dpy); } }`,
    );
    s = swap(
      s,
      'alb *= c.rgb; rough *= d.x;',
      `if (fd.w > 0.0) { let fk = FU.a.z * FU.c.x * ${fl}; c = vec4f(c.rgb * (1.0 - fd.w * fk) + fd.col * fk, c.a); }
    alb *= c.rgb; rough *= d.x;`,
    );
    s = swap(
      s,
      'n = normalize(T * tn.x + Bt * tn.y + gn * tn.z);',
      `n = normalize(T * tn.x + Bt * tn.y + gn * tn.z);
    if (i.fid > 0u) {
      let fk = FU.a.z * ${fl};
      rough = clamp(rough + fd.rough * fk * FU.c.y, 0.05, 1.0);
      n = normalize(n + (T * fd.n.x - Bt * fd.n.y) * fk * FU.b.w);
      if (FU.a.w > 0.5) { alb *= fsTint(fd.lv); }
    }`,
    );
    s = swap(
      s,
      'if (i.fid > 0u && FU.a.z > 0.0) { fd = fsSample(i.fq, fdx, fdy, fsFar(i.fid - 1u)); }',
      `var fsh = vec2f(1.0);
  if (i.fid > 0u && FU.a.z > 0.0) {
    fd = fsSample(i.fq, fdx, fdy, fsFar(i.fid - 1u));
    let fkind = fsKind(i.fid - 1u); let fsk = fsK(1) * fd.w * FU.a.z * select(1.0, fsK(4)${traced ? ' * 0.6' : ''}, fkind < 0.5);
    if (fsk > 0.0) {
      let fax = fsAxis(i.fid - 1u, 3u); let fay = fsAxis(i.fid - 1u, 4u);
      var fld = vec3f(0.0, 0.35, 0.0);
      for (var k = 0; k < 3; k++) {
        let w = U.win[k * 3].xyz - i.p; let wl = length(w);
        fld += w / wl * max(dot(gn, w / wl) + 0.3, 0.0) / (1.0 + wl * wl * 0.1);
      }
      let fsn = max(dot(gn, U.sun.xyz), 0.0) * U.sun.w;
      fld = normalize(fld) + U.sun.xyz * fsn * 1.5;
      var ft = vec2f(dot(fld, fax), dot(fld, fay)); ft = ft / max(length(ft), 1e-3);
      let fg = select(select(vec2f(3.0, 1.13), vec2f(2.6, 1.14), fkind < 2.5), select(vec2f(1.8, 1.19), vec2f(1.5, 1.26), fkind < 0.5), fkind < 1.5);
      let fr = fsRelief(i.fq, fdx, fdy, ft, fg.x);
      let flift = 1.0 + (fg.y - 1.0) * clamp(0.6 + 0.13 * (fsLod(fdx, fdy, FU.a.y) + FU.a.x), 0.6, 1.15);
      fsh = mix(vec2f(1.0), vec2f(flift * (0.6 + 0.4 * fr.x) * (0.65 + 0.35 * fr.y), 1.05 * (0.4 + 0.6 * fr.x) * (0.8 + 0.2 * fr.y)), fsk);
    }
  }`,
    );
    s = swap(
      s,
      'var col = direct + ind + M.p3.rgb;',
      'ind *= fsh.x; direct *= fsh.y;\nvar col = direct + ind + M.p3.rgb;',
    );
    return s;
  } catch (e) {
    console.warn('[interior] pages: ' + e.message);
    return null;
  }
}
