export const LOOK0 = {
  bump: 0.7,
  calm: 0.45,
  tex: 0.8,
  shd: 0.6,
  par: 0.3,
  occ: 1,
  cav: 0.35,
  fine: 1,
  vsun: 0,
  sun: 1.12,
  gain: 1,
  bias: 1,
  amb: 1.05,
  skin: 0,
  clay: 0,
  soft: 1,
  grain: 1,
  form: 0,
  edge: 0,
  wrap: 0,
};
const ORDER = [
  'bump',
  'calm',
  'tex',
  'shd',
  'par',
  'occ',
  'cav',
  'fine',
  'vsun',
  'sun',
  'gain',
  'bias',
  'amb',
  'skin',
  'clay',
  'soft',
  'grain',
  'form',
  'edge',
  'wrap',
];
const U = (k) => {
  const i = ORDER.indexOf(k);
  return `lr_u.k[${i >> 2}].${'xyzw'[i & 3]}`;
};

export function lookRig(E, d, o = {}) {
  const g = E.g,
    L = { ...LOOK0, ...o },
    B = d.H.bake;
  const ubo = g.ubo(64 + 80 + 32),
    u = new Float32Array(44);
  const map = g.upload(256, 256, d.map, 'rgba8unorm', { label: 'lod-rock/map' });
  const sun = E.lightConfig.sun,
    sl = Math.hypot(...sun),
    S = sun.map((v) => v / sl);
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    nz = (a) => {
      const l = Math.hypot(...a);
      return a.map((v) => v / l);
    },
    dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const R = nz(cr(S, [0, 1, 0])),
    Up = cr(R, S);
  const P = d.sample,
    nv = (P.length / 3) | 0;
  const xs = new Float32Array(nv),
    ys = new Float32Array(nv),
    zs = new Float32Array(nv);
  const r0 = R[0],
    r1 = R[1],
    r2 = R[2],
    u0 = Up[0],
    u1 = Up[1],
    u2 = Up[2],
    s0 = S[0],
    s1 = S[1],
    s2 = S[2];
  for (let v = 0, o = 0; v < nv; v++, o += 3) {
    const px = P[o],
      py = P[o + 1],
      pz = P[o + 2];
    xs[v] = px * r0 + py * r1 + pz * r2;
    ys[v] = px * u0 + py * u1 + pz * u2;
    zs[v] = px * s0 + py * s1 + pz * s2;
  }
  xs.sort();
  ys.sort();
  zs.sort();
  const pc = (a, q) => (a.length ? a[Math.floor(q * (a.length - 1))] : 0);
  const x0 = pc(xs, 0.005) - 1.5,
    x1 = pc(xs, 0.995) + 1.5,
    y0 = pc(ys, 0.005) - 1,
    y1 = pc(ys, 0.995) + 1.5,
    z0 = pc(zs, 0.002) - 4,
    z1 = pc(zs, 0.998) + 30;
  const SW = o.sw || 4096,
    SH = o.sh || 2048,
    O = [320, 90, 250];
  const cx = (x0 + x1) / 2 + dt(O, R),
    cy = (y0 + y1) / 2 + dt(O, Up),
    hx = (x1 - x0) / 2,
    hy = (y1 - y0) / 2,
    dep = z1 - z0,
    zn = z0 + dt(O, S);
  const rows = [
    [...R.map((v) => v / hx), -cx / hx],
    [...Up.map((v) => v / hy), -cy / hy],
    [...S.map((v) => v / dep), -zn / dep],
    [0, 0, 0, 1],
  ];
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) u[c * 4 + r] = rows[r][c];
  const texel = Math.max((2 * hx) / SW, (2 * hy) / SH);
  u.set([texel, 1 / dep, B.occ, B.sun, 1 / SW, 1 / SH, 0, 0], 36);
  const sh = g.tex(SW, SH, 'depth32float', { label: 'lod-rock/shadow' });
  const write = () => {
    ORDER.forEach((k, i) => (u[16 + i] = +L[k]));
    E.device.queue.writeBuffer(ubo, 0, u);
  };
  write();
  Object.assign(g.named, { lr_u: ubo, lr_map: map, lr_sh: sh });
  return {
    L,
    ubo,
    map,
    sh,
    SW,
    SH,
    texel,
    bytes: SW * SH * 4 + 256 * 256 * 4,
    set(v) {
      Object.assign(L, v);
      write();
      E.shadeCache?.reset?.();
    },
    dispose() {
      ubo.destroy();
      map.destroy();
      sh.destroy();
    },
  };
}

export function tuneLook(code, o = {}) {
  const rep = (a, b) => {
    if (!code.includes(a)) {
      console.warn('lod-rock: look anchor missing: ' + a);
      return;
    }
    code = code.replace(a, () => b);
  };
  rep(
    'fn meshSurface(i: MeshFrag) -> SurfaceOut {',
    `struct lr_U { m: mat4x4f, k: array<vec4f, 5>, s: vec4f, t: vec4f };
@in uniform lr_u: lr_U; @in tex lr_map; @in texD lr_sh;
fn lr_sun(p: vec3f, n: vec3f, fp: f32, coarse: f32) -> f32 {
  let tx = lr_u.s.x; let nl = sat(dot(n, SUN)); let b = ${U('bias')} * (tx * (1.2 + 2.0 * (1.0 - nl)) + fp * 0.4);
  let c = (lr_u.m * vec4f(p + n * b + SUN * b, 1)).xyz; let e = max(abs(c.x), abs(c.y));
  if (e > 1.0) { return coarse; }
  let uv = c.xy * vec2f(0.5, -0.5) + 0.5; let r = lr_u.t.xy * max(0.8, fp / tx * 0.6) * ${U('soft')};
  let s = 0.25 * (textureSampleCompareLevel(lr_sh, b_cmp, uv + vec2f(r.x, r.y * 0.4), c.z) + textureSampleCompareLevel(lr_sh, b_cmp, uv + vec2f(-r.x, -r.y * 0.4), c.z)
        + textureSampleCompareLevel(lr_sh, b_cmp, uv + vec2f(-r.x * 0.4, r.y), c.z) + textureSampleCompareLevel(lr_sh, b_cmp, uv + vec2f(r.x * 0.4, -r.y), c.z));
  return min(coarse, mix(1.0, s, ${U('fine')} * (1.0 - smoothstep(0.94, 1.0, e))));
}
fn meshSurface(i: MeshFrag) -> SurfaceOut {`,
  );
  rep(
    'var lift = 0.0;',
    `var lift = 0.0;
  var lrW = 0.0; var lrC = 0.0; var lrS = 1.0; var lrO = 1.0; let lrD = !loose && rub > 3.0;
  if (lrD) { rub -= 4.0; let M = textureSampleLevel(lr_map, sLin, (i.p.xz - vec2f(274.0, 212.0)) / 64.0, 0.0);
    lrW = M.x; lrC = M.z; lrS = ox; ox = M.y; lrO = ao; ao = M.w; }`,
  );
  rep(
    'let sun = b_sun(i.p + n0 * lift, n0, i.fp);',
    `let sun = b_sun(i.p + n0 * lift, n0, i.fp);\n  var lrSun = sun;
  if (lrW > 0.0) { lrSun = mix(sun, lr_sun(i.p, n0, i.fp, sun), lrW); }` + '',
  );
  code = code.replace(/(var m = b_finish\(s, T, col, occ, [^;]*), sun\);/, '$1, lrSun);');
  rep(
    '* 0.6;\n    let isM',
    `* 0.6 * mix(1.0, ${U('par')}, lrW);\n    sc_k = mix(1.0, ${U('grain')}, step(0.5, lrW));\n    let isM`,
  );
  rep('var col = b_colour(', 'sc_k = 1.0;\n  var col = b_colour(');
  rep(
    'let isM = 1.0 - smoothstep(0.15, 0.4, rub);',
    `let isM = max(1.0 - smoothstep(0.15, 0.4, rub), step(0.5, lrC * ${U('skin')} + mD.x * 0.3 * lrC));`,
  );
  rep(
    'let occ = mix(',
    `if (lrW > 0.0) { let kb = mix(1.0, mix(${U('bump')}, ${U('calm')}, lrC), lrW); let kt = mix(1.0, ${U('tex')} * mix(1.0, 0.7, lrC), lrW);
    T.g *= kb; T.h *= kt; T.t = mix(1.0, T.t, kt); T.sh = mix(1.0, T.sh, mix(1.0, ${U('shd')}, lrW)); col *= mix(1.0, ${U('gain')}, lrW); }
  var occ = mix(`,
  );
  rep(
    'var m = b_finish(s, T, col, occ,',
    `var lrR = 1.0;
  if (lrD) { lrR = clamp(lrO / max(occ, 0.3), 0.2, 1.6); let k = pow(lrR, ${U('occ')}); occ = select(lrO, occ * k * ${U('amb')}, lrW > 0.0); occ = mix(lrO, occ, lrW); }
  var m = b_finish(s, T, col, occ,`,
  );
  rep(
    'return shadeSurface(s, m, vec4f(0));',
    `if (lrW > 0.0) { let fm = (lrS - 0.5) * 2.0 * ${U('form')};
    m.sunOcc *= mix(1.0, ${U('sun')} * clamp(1.0 + (lrR - 1.0) * ${U('cav')} * 1.5, 0.4, 1.25) * clamp(1.0 + fm, 0.3, 1.8), lrW);
    m.occ *= mix(1.0, clamp(1.0 + fm * 0.6, 0.5, 1.5), lrW); m.albedo *= 1.0 + ${U('edge')} * clamp(lrR - 1.0, -0.5, 0.3) * lrW;
    m.wrap = ${U('wrap')} * lrW;
    }
  if (${U('clay')} > 0.5) {
    var lr_m = defaultMaterial(i.n); lr_m.albedo = vec3f(0.16); lr_m.occ = select(1.0, occ, ${U('clay')} > 1.5);
    lr_m.sunOcc = lrSun; lr_m.rough = 0.9; lr_m.spec = 0.02; s.n = i.n; return shadeSurface(s, lr_m, vec4f(0));
  }
  return shadeSurface(s, m, vec4f(0));`,
  );
  return code;
}
