const FNS = /* wgsl */ `
// cellular plates stretched along the stem: x distance to the nearest split, y plate id, z distance to centre
fn stCell(p: vec2f, wrapN: f32) -> vec3f {
  let ip = floor(p); let fp = fract(p);
  var d1 = 9.0; var d2 = 9.0; var id = 0.0;
  for (var j = -1; j <= 1; j++) {
    for (var i = -1; i <= 1; i++) {
      let g = vec2f(f32(i), f32(j)); var c = ip + g;
      c.x = c.x - wrapN * floor(c.x / wrapN);
      let h = hash22(c + 17.0);
      let r = g + 0.15 + 0.7 * h - fp;
      let d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; id = h.x; } else if (d < d2) { d2 = d; }
    }
  }
  return vec3f(sqrt(d2) - sqrt(d1), fract(id * 7.13), sqrt(d1));
}
`;

const BARK = /* wgsl */ `
    if (stOn) {
      let K9 = U.x[9];
      let circM = circ;
      let nA = nz(vec2f(i.uv.x * 2.0 + sd * 3.0, i.uv.y * 0.7 + sd)).rg;
      let nB = nz(vec2f(i.uv.x * max(1.0, round(circM * 3.0)) + sd, i.uv.y * 3.0)).rg;
      let nC = nz(vec2f(i.uv.x * max(1.0, round(circM * 9.0)) + sd * 2.0, i.uv.y * 9.0)).rg;
      let fine = 1.0 - smoothstep(0.004, 0.02, px);
      if (!stDead) {
        // veteran crust: long lens-shaped furrows between grey ridges, over the woodland's own foot
        let cov = saturate(i.m0.z * K9.x);
        let cav = i.m0.w;
        let nW = max(6.0, round(circM / 0.045));
        let warp = (nz(vec2f(i.uv.x * 3.0, i.uv.y * 1.1) + sd).rg - 0.5);
        let cp = vec2f(i.uv.x * nW + warp.x * 2.2, i.uv.y / 0.2 + warp.y * 1.5 + sd * 10.0);
        let c1 = stCell(cp, nW);
        let c2 = stCell(vec2f(i.uv.x * nW * 2.0 + warp.y * 2.5, i.uv.y / 0.07 + warp.x * 2.0), nW * 2.0);
        let furrow = 1.0 - smoothstep(0.0, 0.22 + 0.2 * cov, c1.x + (nC.x - 0.5) * 0.2);
        let crack = (1.0 - smoothstep(0.0, 0.15, c2.x)) * fine;
        // furrows open first; plates darken later
        let edge = cov * 1.1 - 0.72 + (Bk.g - 0.5) * 0.9 + (nA.x - 0.5) * 0.6 + (c1.y - 0.5) * 0.25 + furrow * 0.45 * cov + cav * 0.35;
        let m = smoothstep(-0.08, 0.1, edge) * smoothstep(0.03, 0.2, cov);
        let ridge = saturate(0.45 + 0.35 * (c1.y - 0.5) + (nB.y - 0.5) * 1.0 + (Bk.b - 0.4) * 0.8 + (nC.y - 0.5) * 0.5 * fine - crack * 0.3);
        var crust = mix(vec3f(0.11, 0.102, 0.095), vec3f(0.30, 0.285, 0.265), ridge);
        crust = mix(crust, vec3f(0.055, 0.05, 0.047), saturate(furrow * 0.75 + cav * 0.5));
        let halo = smoothstep(-0.35, 0.0, edge) * smoothstep(0.03, 0.3, cov);
        alb = mix(alb * mix(vec3f(1.0), vec3f(0.80, 0.78, 0.75), halo), crust, m * 0.92);
        let lich2 = smoothstep(0.62, 0.7, nA.y + (nC.x - 0.5) * 0.4) * m * (1.0 - furrow);
        alb = mix(alb, vec3f(0.27, 0.28, 0.24), lich2 * 0.4);
        tn = mix(tn, (nC - 0.5) * 1.2 + (nB - 0.5) * 0.9, m);
        ao *= mix(1.0, 1.0 - 0.4 * saturate(furrow + cav), m);
        rough = mix(rough, 0.95, m);
        snow = smoothstep(0.7, 0.92, ng.y + (nB.x - 0.5) * 0.6) * K9.w * 0.7;
      } else {
        // fallen and standing dead birch: weathered paper bark, torn windows of rotted wood, moss
        let loss = i.m0.z; let mossA = i.m0.w;
        let grain = nz(vec2f(i.uv.x * max(2.0, round(circM * 14.0)) + sd, i.uv.y * 0.9)).rg;
        let grain2 = nz(vec2f(i.uv.x * max(2.0, round(circM * 30.0)), i.uv.y * 2.5 + sd)).r;
        var paper = alb * mix(vec3f(0.95, 0.92, 0.87), vec3f(0.86, 0.85, 0.83), fract(sd * 5.3)) * K9.y;
        paper *= 0.82 + 0.3 * nA.y;
        // extra fine lenticels
        let lt = nz(vec2f(i.uv.x * max(1.0, round(circM * 2.5)) + sd, i.uv.y * 22.0)).r;
        paper *= 1.0 - 0.55 * smoothstep(0.66, 0.72, lt) * fine;
        let tear = loss * 1.3 - 0.85 + (nA.x - 0.5) * 1.3 + (Bk.g - 0.5) * 0.8 + (Bk.a - 0.3) * 0.5 + (nB.x - 0.5) * 0.5 + (grain.x - 0.5) * 0.3;
        let gone = smoothstep(-0.02, 0.03, tear);
        let rimT = smoothstep(-0.12, 0.0, tear) * (1.0 - gone);
        let chk = stCell(vec2f(i.uv.x * max(3.0, round(circM / 0.05)), i.uv.y / 0.16), max(3.0, round(circM / 0.05)));
        let chkE = (1.0 - smoothstep(0.0, 0.12, chk.x)) * smoothstep(0.4, 0.8, loss);
        var wood = mix(vec3f(0.10, 0.075, 0.058), vec3f(0.30, 0.25, 0.20), saturate((grain.x - 0.3) * 2.0 + (grain2 - 0.5) * 0.8 + (chk.y - 0.5) * 0.3));
        wood *= 1.0 - 0.6 * chkE;
        wood *= mix(0.55, 1.0, smoothstep(0.0, 0.15, tear));
        alb = mix(paper * mix(vec3f(1.0), vec3f(0.62, 0.52, 0.44), rimT), wood, gone);
        tn = mix(tn, (vec2f(grain.x, grain2) - 0.5) * 1.4, gone);
        ao *= 1.0 - 0.35 * chkE * gone;
        // moss cushions
        let mv = mossA * K9.z * 1.2 - 0.7 + (nA.y - 0.5) * 1.0 + (nB.y - 0.5) * 0.6 + (nC.x - 0.5) * 0.4 + gone * 0.15;
        let moss = smoothstep(0.0, 0.12, mv) * smoothstep(0.02, 0.15, mossA);
        let mc = mix(vec3f(0.075, 0.08, 0.05), vec3f(0.15, 0.15, 0.09), saturate((nC.y - 0.3) * 2.2)) * (0.7 + 0.6 * nB.x);
        alb = mix(alb, mc, moss);
        tn = mix(tn, (nC - 0.5) * 2.0, moss);
        rough = 0.9;
        snow = smoothstep(0.9, 1.05, ng.y + (nB.x - 0.5) * 0.5 + (nA.x - 0.5) * 0.6) * K9.w;
        // light dusting on the nearest trunk, carried per vertex above the 0.75 dead-wood flag
        let dust = saturate((i.m1.w - 0.76) / 0.24);
        if (dust > 0.001) {
          let dn = nz(vec2f(i.uv.y * 2.2, i.uv.x * 3.0) + sd * 7.0).rg;
          let dm = smoothstep(0.2, 0.55, dust + (dn.x - 0.5) * 0.8 + (nC.y - 0.5) * 0.4 + (Bk.g - 0.5) * 0.2);
          snow = max(snow, dm * smoothstep(0.0, 0.2, dust) * (0.68 + 0.25 * dn.y));
        }
      }
    }
`;

export function patch(src) {
  let s = src.SOLID;
  const rep = (a, b) => {
    if (!s.includes(a)) {
      console.warn('[storm] missing ' + a.slice(0, 50));
      return false;
    }
    s = s.replace(a, () => b);
    return true;
  };
  rep('@fragment fn fs(', FNS + '@fragment fn fs(');
  rep(
    'let isLog = i.m1.w > 0.5;',
    'let stOn = kind == 0u && i.m1.z > 0.5; let stDead = stOn && i.m1.w > 0.5; let isLog = i.m1.w > 0.5 && !stOn;',
  );
  rep('let white = i.m0.z;', 'let white = select(i.m0.z, 1.0, stOn); let stK = select(i.m0.w, 0.0, stOn);');
  s = s
    .split('(i.m0.w * 0.9 +')
    .join('(stK * 0.9 +')
    .split('smoothstep(0.15, 0.4, i.m0.w)')
    .join('smoothstep(0.15, 0.4, stK)')
    .split('i.m0.w * 0.95 +')
    .join('stK * 0.95 +')
    .split('smoothstep(0.2, 0.45, i.m0.w)')
    .join('smoothstep(0.2, 0.45, stK)')
    .split('smoothstep(0.1, 0.6, i.m0.w)')
    .join('smoothstep(0.1, 0.6, stK)');
  rep('n = pert(n, tn);', BARK + '    n = pert(n, tn);');
  if (
    !rep(
      'let kk = U.x[3].x; let lw0 = ltWood(i.wp, sh);',
      'let kk = U.x[3].x; var lw0 = ltWood(i.wp, sh); if (stOn) { lw0 = max(lw0, U.x[10].x * mix(0.55, 1.0, ltWin(i.wp)) * mix(0.6, 1.0, sh)); }',
    )
  ) {
  }
  rep(
    'let nearK = 1.0 - frame.fm[11].y * smoothstep(0.05, 0.2, rad / max(distance(frame.camPos.xyz, i.wp) * 0.08, 0.3));',
    'let nearK = 1.0 - frame.fm[11].y * select(1.0, 0.3, stOn) * smoothstep(0.05, 0.2, rad / max(distance(frame.camPos.xyz, i.wp) * 0.08, 0.3));',
  );
  const bounce = `if (stOn) { c += alb * skyIrradiance(vec3f(0.0, 1.0, 0.0)) * (0.5 - 0.5 * n.y) * ao * U.x[10].y; c *= U.x[10].z; }\n  `;
  if (s.includes('c = ltAir(c, i.wp, U.x[3].y);'))
    rep('c = ltAir(c, i.wp, U.x[3].y);', bounce + 'c = ltAir(c, i.wp, U.x[3].y);');
  else rep('if (snow > 0.01) {', bounce + 'if (snow > 0.01) {');
  rep(
    'select(vec3f(0.0), vec3f(0.9, 0.93, 0.97) * wAmb(n) * 0.45, isLog)',
    'select(select(vec3f(0.0), vec3f(0.9, 0.93, 0.97) * wAmb(n) * 0.35, stDead && i.m1.w > 0.76), vec3f(0.9, 0.93, 0.97) * wAmb(n) * 0.45, isLog)',
  );
  src.SOLID = s;
}

export const wildMat = {
  fns: /* wgsl */ `
fn stTri(p: vec3f, w: vec3f, k: vec3f) -> vec4f { return nz(p.zy * k.zy) * w.x + nz(p.xz * k.xz + 0.37) * w.y + nz(p.xy * k.xy + 0.71) * w.z; }
`,
  body: /* wgsl */ `
  if (mat == 8u) {
    // torn forest soil: dark humus, ochre-grey till, grit
    let c1 = wTri(q, w, 4.0); let c2 = wTri(q, w, 11.0); let c3 = wTri(q, w, 27.0);
    let till = vec3f(0.16, 0.125, 0.095); let humus = vec3f(0.07, 0.055, 0.045);
    var a = mix(till, humus, saturate(aux + (mid.r - 0.5) * 1.0));
    a *= (0.5 + 1.0 * c1.r) * (0.65 + 0.7 * mix(0.5, c2.g, fade));
    let grit = smoothstep(0.68, 0.74, c3.r) * fade;
    a = mix(a, vec3f(0.25, 0.23, 0.21), grit * 0.5 * (1.0 - aux * 0.6));
    let hair = smoothstep(0.025, 0.0, abs(stTri(q, w, vec3f(6.0, 2.0, 6.0)).g - 0.5)) * smoothstep(0.45, 0.6, c1.g);
    a = mix(a, vec3f(0.22, 0.18, 0.14), hair * 0.6 * fade);
    s.alb = a * U.x[10].w; s.rough = 0.95;
    s.n = wBump(wBump(ng, q, w, 4.0, 12.0), q, w, 12.0, 6.0 * fade);
    s.ao *= 0.6 + 0.6 * c1.g;
  } else if (mat == 9u) {
    // weathered roots, soil in the creases; aux pales toward snapped wood
    let c1 = wTri(q, w, 6.0); let c2 = wTri(q, w, 17.0);
    var a = mix(vec3f(0.15, 0.125, 0.105), vec3f(0.32, 0.28, 0.24), saturate((c1.r - 0.3) * 2.2));
    a = mix(a, vec3f(0.40, 0.34, 0.27), aux * 0.7);
    a = mix(a, vec3f(0.10, 0.08, 0.065), smoothstep(0.55, 0.7, mid.g) * 0.6);
    s.alb = a * (0.75 + 0.5 * c2.g) * U.x[10].w; s.rough = 0.9;
    s.n = wBump(ng, q, w, 8.0, 6.0 * fade);
  } else if (mat == 10u) {
    // splintered heartwood, grain running up; aux = rot
    let g = stTri(q, w, vec3f(16.0, 1.2, 16.0)); let g2 = stTri(q, w, vec3f(40.0, 3.0, 40.0));
    var a = mix(vec3f(0.30, 0.26, 0.215), vec3f(0.14, 0.11, 0.09), aux);
    a *= (0.55 + 0.9 * g.r) * (0.8 + 0.4 * g2.g);
    s.alb = a * U.x[10].w; s.rough = 0.9; s.n = wBump(ng, q * vec3f(4.0, 0.4, 4.0), w, 4.0, 6.0);
    s.ao *= 0.7 + 0.4 * g.g;
  } else if (mat == 11u) {
    // hoof fungus: banded grey-brown top, pale pore surface beneath (aux)
    let band = 0.5 + 0.5 * sin(p.y * 260.0 + mid.r * 8.0);
    let top = mix(vec3f(0.16, 0.15, 0.14), vec3f(0.30, 0.28, 0.25), band * 0.5 + fine.r * 0.5);
    s.alb = mix(top, vec3f(0.36, 0.32, 0.27), aux) * U.x[10].w; s.rough = 0.85;
  } else if (mat == 12u) {
    let c1 = wTri(q, w, 5.0);
    s.alb = mix(vec3f(0.025, 0.04, 0.03), vec3f(0.05, 0.07, 0.05), c1.r); s.rough = 0.8; s.trans = 0.1;
  } else if (mat == 13u) {
    // loose curls of paper bark: white outside, tan inside (aux)
    let c1 = stTri(q, w, vec3f(3.0, 20.0, 3.0));
    s.alb = mix(vec3f(0.58, 0.56, 0.52), vec3f(0.36, 0.24, 0.16), aux) * (0.75 + 0.4 * c1.r) * U.x[10].w; s.rough = 0.6; s.trans = 0.3;
  }`,
};

export const wildLight = /* wgsl */ `
    if (mat >= 8u && mat <= 13u) {
      // bounce from the snow and the same air as the trunks around
      c += s.alb * skyIrradiance(vec3f(0.0, 1.0, 0.0)) * (0.6 - 0.4 * n.y) * s.ao * U.x[10].y * (1.0 - s.snow);
      c *= U.x[10].z;
    }
`;
