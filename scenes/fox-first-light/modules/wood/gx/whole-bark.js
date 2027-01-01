function rep(src, a, b) {
  if (!src.SOLID.includes(a)) {
    console.warn('whole: missing', a);
    return;
  }
  src.SOLID = src.SOLID.replace(a, () => b);
}

export function bark(src) {
  rep(
    src,
    'let ch = select(i.c.z, bkH * bkK.z, bkOn);',
    `let wfK = select(0.0, saturate(U.x[2].x), i.d.w < -0.5);
    let ch = select(i.c.z, mix(bkH, select(bkH, 0.26, i.d.w < -1.5), wfK) * bkK.z, bkOn);`,
  );
  rep(
    src,
    'let side = 1.0 - sideK * (1.0 - fl);\n        let reach',
    `if (wfK > 0.0 && i.d.w < -1.5) { sideK = mix(sideK, 0.6, wfK); upK = mix(upK, 0.5, wfK); soft = mix(soft, 0.9, wfK); dens = mix(dens, 0.7, wfK); }
        sideK = mix(sideK, max(sideK, 0.6), wfK); upK = mix(upK, 0.6, wfK); soft = mix(soft, 1.0, wfK); dens = mix(dens, min(dens, 0.55), wfK);
        let side = 1.0 - sideK * (1.0 - fl);
        let reach`,
  );
  rep(
    src,
    'let reach = max(ch * 1.25 * (0.35 + 0.8 * side), 0.05);',
    `let wfTongue = nz(vec2f(cos(i.uv.x * TAU), sin(i.uv.x * TAU)) * 0.22 + sd * 7.0).r - 0.5;
        let reach = max(ch * 1.25 * (0.35 + 0.8 * side) * (1.0 + wfK * wfTongue * 2.2), 0.05);`,
  );
  rep(
    src,
    'alb = mix(weath, crustC, m * 0.93);',
    `let wfC = mix(crustC, mix(vec3f(0.10, 0.09, 0.082), vec3f(0.30, 0.275, 0.25), rel), wfK);
        alb = mix(weath, wfC, m * 0.93);`,
  );
  rep(src, 'ao *= mix(1.0, rN.w, m * 0.4 * upK);', 'ao *= mix(1.0, rN.w, m * 0.4 * upK * (1.0 - 0.6 * wfK));');
  rep(
    src,
    'c = ltAir(c, i.wp, U.x[3].y);',
    `if (i.d.w < -0.5 && U.x[2].x > 0.0 && !isLog) {
    c += alb * (skyIrradiance(vec3f(0.0, 1.0, 0.0)) * 0.8) * U.a.z * (1.0 - smoothstep(0.0, 0.9, hgt)) * 0.7 * U.x[2].x;
  }
  c = ltAir(c, i.wp, U.x[3].y);`,
  );
}
