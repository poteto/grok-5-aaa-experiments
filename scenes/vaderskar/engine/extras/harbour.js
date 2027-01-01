export const HARBOUR_DEFAULTS = {
  rip: 0.72,
  calm: 0.4,
  calmD: 8,
  sp0: 0.002,
  sp1: 0.022,
  spD: 15,
  taps: 10,
  sub: 1.2,
  lat: 0.35,
  pull: 0.95,
  pad: 0.2,
  landF: 2.8,
  land: 1.3,
  sat: 0.8,
  cap: 1.05,
  foot: 0.8,
  aniso: 8,
  far: 0.9,
  occ: 0.5,
  occD: 1.6,
};
export const HARBOUR_KEYS = ['level', ...Object.keys(HARBOUR_DEFAULTS)];
export const HARBOUR_VEC4 = Math.ceil(HARBOUR_KEYS.length / 4);

const swap = (c, a, b) => {
  if (c.split(a).length !== 2) throw new Error('harbour water: anchor ' + a.slice(0, 50));
  return c.replace(a, () => b);
};
const resub = (c, re, b) => {
  if (!re.test(c)) throw new Error('harbour water: anchor ' + re.source.slice(0, 40));
  return c.replace(re, b);
};

const FNS = /* wgsl */ `
fn xReflDist(p: vec2f, d: vec2f, q0: f32) -> f32 {
  var prev = 0.0; var r = max(q0 * 0.9, 0.15);
  for (var i = 0; i < 18; i++) {
    let q = srMap(p + d * r, 1).y;
    if (q < 0.2) {
      var a = prev; var b = r;
      for (var j = 0; j < 3; j++) { let m = 0.5 * (a + b); if (srMap(p + d * m, 1).y < 0.2) { b = m; } else { a = m; } }
      return b;
    }
    prev = r;
    r += max(q * 0.9, 0.2 + r * 0.06);
    if (r > 150.0) { break; }
  }
  return 300.0;
}
fn xRay(V: vec3f, Vh: vec2f, lat: vec2f, al: f32) -> vec3f {
  let s = Vh * al + lat;
  var R = reflect(-V, normalize(vec3f(-s.x, 1.0, -s.y)));
  R.y = max(abs(R.y) * 0.6 + 0.004, R.y) * %pull;
  return normalize(R);
}
`;

const REFL = /* wgsl */ `
if (G.a.z > 0.5 && $refl > 0.0) {
  var refl = xSky; var lw = 0.0;
  let D1 = xD;
  D0 = D1;
  let D = D1 * $srRD + %pad;
  let xNear = 1.0 - smoothstep(0.0, %calmD, D1);
  let bend = mix(%rip, %calm, xNear);
  let spread = 1.5 * sg + mix(%sp0, %sp1, smoothstep(0.0, %spD, D1)) * mix(0.7, 1.3, rp.z);
  let n = i32(mix(min(3.0, %taps), %taps, smoothstep(0.0, 1.0, %level)) + 0.5);
  let par = D / (D + dist);
  let lodR = clamp(log2(max(spread * 3.0 / f32(n) * par / (frame.pixelAngle / srU.misc.x), 1.0)) - 0.5, 0.0, 4.0);
  let jit = frameNoise(fc.xy);
  let rc = srU.rip.xy; let rs = srU.rip.z * $srRipS;
  let rk = $srRip * mix(1.0, $fxRip, fxI) * mix($srCalm * mix(1.0, $fxCalm, fxI), 1.0, rp.z);
  let r0 = srRot(rest, rc) * rs; let rv = srRot(Vh, rc); let gain = rk * bend; let a0 = al * bend;
  let mid = dot(textureSampleLevel(srRipT, rep, r0, 1.0).yz, rv);
  let lat = side * (ac * %lat);
  let inv = 1.0 / f32(n); let reachS = rv * (rs * clamp(major, minor, minor * 12.0) * %sub);
  var acc = vec4f(0.0); var ws = 0.0;
  for (var k = 0; k < n; k++) {
    let u = (f32(k) + jit) * inv;
    let z = (u - 0.5) * 3.2;
    let w = exp(-0.5 * z * z);
    let o = (fract(f32(k) * 0.618034 + jit) - 0.5);
    let ds = dot(textureSampleLevel(srRipT, rep, r0 + reachS * o, 1.0).yz, rv) - mid;
    let Rk = xRay(V, Vh, lat, clamp(a0 + ds * gain, -0.5, alMax));
    let Rk2 = normalize(vec3f(Rk.x, max(Rk.y + z * spread, 0.003), Rk.z));
    acc += srMirror(srP, Rk2, D, lodR) * w; ws += w;
  }
  acc *= $refl / ws;
  var sat = %sat;
  if (acc.a > 0.01 && $srFarR > 0.0) {
    let un = acc.rgb / acc.a;
    let warm = smoothstep(0.25, 0.9, (un.r - max(un.g, un.b)) / max(lum(un), 1e-4));
    if (warm > 0.0 && mu > $srFarMu) {
      let hd = srHouseDist(rest, Rh);
      let far = smoothstep($srFarA, $srFarB, hd) * smoothstep($srFarMu, $srFarMu + 0.07, mu) * warm * $srFarR * %far;
      sat *= 1.0 - 0.8 * far;
      acc *= 1.0 - 0.75 * far;
    }
  }
  let yl2 = lum(acc.rgb);
  var lc2 = max(mix(vec3f(yl2), acc.rgb, sat), vec3f(0.0)) * %land;
  lc2 = lc2 / (1.0 + yl2 * %land / %cap);
  refl = refl * (1.0 - acc.a) + lc2; lw = acc.a;
  xRefl = refl; xLw = lw;
}
`;

export function harbourCode(code, nv4, names = []) {
  const knob = (m, n) => {
    const i = names.indexOf(n);
    if (i < 0) throw new Error('harbour water: no knob ' + n);
    return `G.k[${i >> 2}].${'xyzw'[i & 3]}`;
  };
  const K = (s) =>
    s.replace(/\$([A-Za-z0-9]+)/g, knob).replace(/%([A-Za-z0-9]+)/g, (m, n) => {
      const i = HARBOUR_KEYS.indexOf(n);
      if (i < 0) throw new Error(n);
      return `G.x[${i >> 2}].${'xyzw'[i & 3]}`;
    });
  let c = swap(code, `k: array<vec4f, ${nv4}> }`, `k: array<vec4f, ${nv4}>, x: array<vec4f, ${HARBOUR_VEC4}> }`);
  c = swap(c, '@vertex fn vs(', K(FNS) + '@vertex fn vs(');
  c = swap(
    c,
    'let fgx = side * minor * ',
    K('let xFoot = mix(1.0, %foot, %level);\n  let fgx = xFoot * side * minor * '),
  );
  c = resub(c, /let fgy = Vh \* min\(major, minor \* (G\.k\[\d+\]\.[xyzw])\) \* /, (m, a) =>
    K(`let fgy = xFoot * Vh * min(major, minor * mix(${a}, max(${a}, %aniso), %level)) * `),
  );
  const A = '  var D0 = 0.0;\n',
    B = '  refl *= 1.0 - 0.5 * down;',
    i = c.indexOf(A),
    j = c.indexOf(B);
  if (i < 0 || j < i) throw new Error('harbour water: reflection block not found');
  c =
    c.slice(0, i) +
    A +
    K(
      '  let xSky = refl; var xRefl = refl; var xLw = 0.0;\n  let xD = xReflDist(rest, Rh, m1.y);\n  if (%level < 0.999) {\n',
    ) +
    c.slice(i + A.length, j) +
    '  }\n' +
    K(REFL) +
    K('  refl = mix(refl, xRefl, %level); lw = mix(lw, xLw, %level);\n') +
    c.slice(j);
  c = resub(c, /let Fb = mix\(Fs, max\(Fs, min\(Fm \* (G\.k\[\d+\]\.[xyzw])/, (m, a) =>
    K(`let Fb = mix(Fs, max(Fs, min(Fm * mix(${a}, %landF, %level)`),
  );
  c = swap(
    c,
    '  var c = refl * Fb + bc * (1.0 - Fb);',
    K(`  //
  let xo = 1.0 - %occ * %level * (1.0 - smoothstep(0.0, %occD, m1.x));
  var c = refl * Fb * mix(xo, 1.0, lw) + bc * xo * (1.0 - Fb);`),
  );
  return c;
}

export async function createHarbourExtra(E, H) {
  const dev = E.device,
    code = harbourCode(H.code, H.nv4, H.names);
  dev.pushErrorScope('validation');
  const mod = dev.createShaderModule({ code, label: 'extras.harbour' });
  const made = dev.createRenderPipelineAsync({
    label: 'extras.harbour',
    layout: dev.createPipelineLayout({ bindGroupLayouts: [E.sharedLayout, H.bgl] }),
    vertex: { module: mod, entryPoint: 'vs' },
    fragment: { module: mod, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
  });
  made.catch(() => {});
  await dev.popErrorScope();
  const pipe = await made.catch(async (e) => {
    const m = (await mod.getCompilationInfo()).messages.filter((x) => x.type === 'error');
    throw new Error(
      m.length
        ? m
            .slice(0, 3)
            .map((x) => x.lineNum + ' ' + x.message)
            .join('; ')
        : e.message,
    );
  });
  const n0 = H.U.length,
    U = new Float32Array(n0 + HARBOUR_VEC4 * 4),
    ub = dev.createBuffer({ size: U.byteLength, usage: 64 | 8 });
  const bg = H.bind(ub),
    cfg = { ...HARBOUR_DEFAULTS };
  const fill = () =>
    HARBOUR_KEYS.forEach((k, i) => {
      if (i) U[n0 + i] = cfg[k];
    });
  fill();
  return {
    cfg,
    set(o) {
      Object.assign(cfg, o);
      fill();
    },
    draw(enc, f, view, q) {
      U.set(H.U, 0);
      U[n0] = q;
      dev.queue.writeBuffer(ub, 0, U);
      const { sw, sh } = H.state;
      const p = enc.beginRenderPass({
        label: 'extras.harbour',
        colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
      });
      p.setViewport(0, 0, sw, sh, 0, 1);
      p.setScissorRect(0, 0, sw, sh);
      p.setBindGroup(0, f.shared('scene'));
      p.setBindGroup(1, bg);
      p.setPipeline(pipe);
      p.draw(3);
      p.end();
    },
    dispose() {
      ub.destroy();
    },
  };
}
