function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const h3 = (x, y, z, s) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(s, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function vn(x, y, z, s) {
  const i = Math.floor(x),
    j = Math.floor(y),
    k = Math.floor(z);
  let u = x - i,
    v = y - j,
    w = z - k;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  w = w * w * (3 - 2 * w);
  const L = (a, b, t) => a + (b - a) * t,
    g = (a, b, c) => h3(i + a, j + b, k + c, s);
  return (
    L(
      L(L(g(0, 0, 0), g(1, 0, 0), u), L(g(0, 1, 0), g(1, 1, 0), u), v),
      L(L(g(0, 0, 1), g(1, 0, 1), u), L(g(0, 1, 1), g(1, 1, 1), u), v),
      w,
    ) - 0.5
  );
}

function icosphere(n) {
  const t = (1 + Math.sqrt(5)) / 2;
  let V = [
    [-1, t, 0],
    [1, t, 0],
    [-1, -t, 0],
    [1, -t, 0],
    [0, -1, t],
    [0, 1, t],
    [0, -1, -t],
    [0, 1, -t],
    [t, 0, -1],
    [t, 0, 1],
    [-t, 0, -1],
    [-t, 0, 1],
  ].map(norm);
  let F = [
    [0, 11, 5],
    [0, 5, 1],
    [0, 1, 7],
    [0, 7, 10],
    [0, 10, 11],
    [1, 5, 9],
    [5, 11, 4],
    [11, 10, 2],
    [10, 7, 6],
    [7, 1, 8],
    [3, 9, 4],
    [3, 4, 2],
    [3, 2, 6],
    [3, 6, 8],
    [3, 8, 9],
    [4, 9, 5],
    [2, 4, 11],
    [6, 2, 10],
    [8, 6, 7],
    [9, 8, 1],
  ];
  for (let s = 0; s < n; s++) {
    const cache = new Map(),
      nf = [];
    const mid = (a, b) => {
      const k = a < b ? a * 65536 + b : b * 65536 + a;
      if (cache.has(k)) return cache.get(k);
      V.push(norm([(V[a][0] + V[b][0]) / 2, (V[a][1] + V[b][1]) / 2, (V[a][2] + V[b][2]) / 2]));
      cache.set(k, V.length - 1);
      return V.length - 1;
    };
    for (const [a, b, c] of F) {
      const ab = mid(a, b),
        bc = mid(b, c),
        ca = mid(c, a);
      nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    F = nf;
  }
  return { V, F };
}
function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function boulder(seed, sub, angular) {
  const r = rng(seed),
    { V, F } = icosphere(sub);
  const sc = [1, 0.55 + r() * 0.25, 0.65 + r() * 0.3],
    ex = 2.2 + angular * 2.5;
  const planes = [];
  const np = 3 + Math.floor(r() * 4 + angular * 4);
  for (let i = 0; i < np; i++) {
    const a = r() * 6.283,
      e = -0.2 + r() * 1.5;
    planes.push([
      Math.cos(a) * Math.cos(e),
      Math.sin(e),
      Math.sin(a) * Math.cos(e),
      0.95 - angular * (0.15 + r() * 0.3),
    ]);
  }
  const cracks = [];
  for (let i = 0; i < 1 + ((r() * 2) | 0); i++)
    cracks.push([...norm([r() - 0.5, r() * 0.6 - 0.3, r() - 0.5]), (r() - 0.5) * 0.6]);
  const P = V.map((d) => {
    let rad = 1 / Math.pow(Math.abs(d[0]) ** ex + Math.abs(d[1]) ** ex + Math.abs(d[2]) ** ex, 1 / ex);
    for (const p of planes) {
      const c = d[0] * p[0] + d[1] * p[1] + d[2] * p[2];
      if (c > 0.05) {
        const lim = p[3] / c;
        const k = 0.08;
        const hh = Math.max(k - Math.abs(rad - lim), 0) / k;
        rad = Math.min(rad, lim) - hh * hh * k * 0.25;
      }
    }
    rad *=
      1 + vn(d[0] * 1.5 + 9, d[1] * 1.5, d[2] * 1.5, seed) * 0.25 + vn(d[0] * 5, d[1] * 5, d[2] * 5, seed + 1) * 0.07;
    let cr = 0;
    for (const c of cracks) {
      const q = Math.abs(
        d[0] * c[0] + d[1] * c[1] + d[2] * c[2] - c[3] + vn(d[0] * 3, d[1] * 3, d[2] * 3, seed + 2) * 0.15,
      );
      cr = Math.max(cr, Math.max(0, 1 - q / 0.05));
    }
    rad -= cr * 0.05;
    let y = d[1] * rad * sc[1];
    if (y < -0.3 * sc[1]) y = -0.3 * sc[1] + (y + 0.3 * sc[1]) * 0.4;
    return [d[0] * rad * sc[0], y, d[2] * rad * sc[2], cr];
  });
  const N = P.map(() => [0, 0, 0]);
  for (const [a, b, c] of F) {
    const A = P[a],
      B = P[b],
      C = P[c];
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]],
      v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (const i of [a, b, c]) {
      N[i][0] += n[0];
      N[i][1] += n[1];
      N[i][2] += n[2];
    }
  }
  const [a, b, c] = F[0];
  const flip = N[a][0] * V[a][0] + N[a][1] * V[a][1] + N[a][2] * V[a][2] < 0;
  const out = { pos: [], nrm: [], col: [], idx: [] };
  P.forEach((p, i) => {
    const n = norm(N[i]).map((x) => (flip ? -x : x));
    const ao = Math.min(1, 0.35 + 0.9 * Math.max(0, p[1] / sc[1] + 0.45)) * (1 - 0.5 * p[3]);
    const g = 0.85 + vn(p[0] * 4, p[1] * 4, p[2] * 4, seed + 5) * 0.5;
    out.pos.push(p[0], p[1], p[2]);
    out.nrm.push(...n);
    out.col.push(g * ao, g * ao, g * ao, 0);
  });
  for (const f of F) out.idx.push(...(flip ? [f[0], f[2], f[1]] : f));
  return out;
}

function wrackClump(seed) {
  const r = rng(seed),
    out = { pos: [], nrm: [], col: [], idx: [] };
  const branch = (p, d, len, w, depth, s0, tone, roll) => {
    const n = 3;
    let prev = -1;
    for (let i = 0; i <= n; i++) {
      let side = norm([-d[2], 0, d[0]]);
      const rl = roll + i * 0.25;
      side = norm([side[0] * Math.cos(rl), Math.sin(rl) * 0.7, side[2] * Math.cos(rl)]);
      const ww = w * (depth === 0 && i === n ? 0.6 : 1) * (i === 1 ? 1.3 : 1);
      const s = Math.min(1, s0 + (i / n) * 0.33),
        k = tone * (0.55 + 0.8 * s);
      const base = out.pos.length / 3;
      for (const sg of [-1, 1]) {
        out.pos.push(p[0] + side[0] * ww * sg, p[1] + side[1] * ww * sg, p[2] + side[2] * ww * sg);
        out.nrm.push(side[0] * 0.3 * sg, 1, side[2] * 0.3 * sg);
        out.col.push(k, k, k * 0.9, s);
      }
      if (prev >= 0) out.idx.push(prev, prev + 1, base + 1, prev, base + 1, base);
      prev = base;
      if (i < n) {
        d = norm([d[0] + (r() - 0.5) * 0.35 + 0.15, d[1] * 0.8 - 0.05 + (r() - 0.5) * 0.25, d[2] + (r() - 0.5) * 0.35]);
        p = [p[0] + (d[0] * len) / n, Math.max(0.02, p[1] + (d[1] * len) / n), p[2] + (d[2] * len) / n];
      }
    }
    if (depth > 0)
      for (const sg of [-1, 1]) {
        const a = sg * (0.25 + r() * 0.35),
          c = Math.cos(a),
          s = Math.sin(a);
        branch(
          p,
          norm([d[0] * c - d[2] * s, d[1] + (r() - 0.5) * 0.3, d[0] * s + d[2] * c]),
          len * 0.9,
          w * 0.92,
          depth - 1,
          s0 + 0.33,
          tone,
          roll + (r() - 0.5),
        );
      }
  };
  const nb = 12;
  for (let i = 0; i < nb; i++) {
    const a = (i / nb) * 6.283 + r() * 0.5;
    branch(
      [Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08],
      norm([Math.cos(a) * 0.8 + 0.5, 0.5 + r() * 0.5, Math.sin(a) * 0.8]),
      0.13 + r() * 0.07,
      0.035,
      2,
      0,
      0.7 + r() * 0.6,
      (r() - 0.5) * 1.2,
    );
  }
  return out;
}

const SHIM = /* wgsl */ `
struct SrU { map: vec4f, rip: vec4f, misc: vec4f, surf: vec4f };
struct GU { a: vec4f, b: vec4f, c: vec4f, k: array<vec4f, KNOBV> };
@group(1) @binding(0) var<uniform> srU: SrU;
@group(1) @binding(1) var srMapT: texture_2d_array<f32>;
@group(1) @binding(2) var srBedC: texture_2d_array<f32>;
@group(1) @binding(3) var srBedN: texture_2d_array<f32>;
@group(1) @binding(4) var srLutT: texture_2d_array<f32>;
@group(1) @binding(5) var srRipT: texture_2d<f32>;
@group(1) @binding(6) var<uniform> G: GU;
@group(1) @binding(7) var rep: sampler;
@group(1) @binding(8) var clp: sampler;
const WPI = 3.14159265;
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
fn fres(c0: f32) -> f32 { let c = clamp(c0, 1e-3, 1.0); return 0.0204 + 0.9796 * exp(-5.15 * c) * (1.0 - c); }
fn srAshore(p: vec2f, m: vec4f, d: vec3f, pad: f32) -> bool {
  let th = G.b.w;
  if (th <= 0.0 || m.y < th) { return false; }
  let back = d.xz / max(-d.y, 0.03) * (th - 0.1);
  let e = normalize(d.xz + vec2f(1e-5, 0.0)) * pad;
  return terrainHeight(p) > th && terrainHeight(p - back - e) > th && terrainHeight(p + e) > th && terrainHeight(p - back * 0.5) > th;
}
fn srMap(p: vec2f, l: i32) -> vec4f { return textureSampleLevel(srMapT, clp, (p - srU.map.xy) * srU.map.z, l, 0.0); }
fn srRot(v: vec2f, c: vec2f) -> vec2f { return vec2f(c.x * v.x + c.y * v.y, -c.y * v.x + c.x * v.y); }
`;

const BEDPASS = /* wgsl */ `
@vertex fn vs(@builtin(vertex_index) k: u32) -> @builtin(position) vec4f {
  return vec4f(vec2f(f32((k << 1u) & 2u), f32(k & 2u)) * 2.0 - 1.0, 0.0, 1.0);
}
struct BO { @location(0) c: vec4f, @builtin(frag_depth) z: f32 };
@fragment fn fs(@builtin(position) fc: vec4f) -> BO {
  var o: BO; o.c = vec4f(0.0, 0.0, 0.0, -1.0); o.z = 0.0;
  let uv = fc.xy / G.b.xy;
  let d = viewRay(uv); let C = frame.camPos;
  if (d.y > -0.03) { return o; }
  let dist = C.y / -d.y;
  if (dist > $srFar + 4.0) { return o; }
  let P = vec3f(C.x + d.x * dist, 0.0, C.z + d.z * dist);
  let m = srMap(P.xz, 0);
  let w = max(m.w, (1.0 - smoothstep(3.0, 14.0, m.x)) * $srOpen);
  if (w <= 0.0 || m.y > 2.0) { return o; }
  if (srAshore(P.xz, m, d, 0.15 + dist * 0.004 / max(-d.y, 0.05))) { return o; }
  let H0 = max(-terrainHeight(P.xz), 0.0);
  let sh = sunShadowFast(P + vec3f(0.0, 0.3, 0.0));
  let foot = dist * frame.pixelAngle * frame.resolution.y / G.b.y;
  let B = srBody(P, -d, H0, foot * 0.75, sh, G.a.x);
  let rf = refract(d, vec3f(0.0, 1.0, 0.0), 0.746);
  let path = dist + (B.G + 0.15) / max(-rf.y, 0.6);
  let cc = toClip(C + d * path);
  o.c = vec4f(B.col, B.G); o.z = cc.z / cc.w;
  return o;
}`;

const CODE = /* wgsl */ `
struct VI { @location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec4f, @location(3) i0: vec4f, @location(4) i1: vec4f, @location(5) i2: vec4f };
struct VO { @builtin(position) clip: vec4f, @location(0) w: vec3f, @location(1) n: vec3f, @location(2) c: vec4f, @location(3) @interpolate(flat) kind: f32, @location(4) e: vec3f };
//
fn entry(L: f32, h: f32, d: f32) -> f32 {
  var lo = max(L - d * 1.13, 0.0); var hi = L * h / (h + d);
  for (var k = 0; k < 10; k++) {
    let r = 0.5 * (lo + hi); let q = L - r;
    let si = r / sqrt(r * r + h * h); let st = q / sqrt(q * q + d * d);
    if (si > 1.34 * st) { hi = r; } else { lo = r; }
  }
  return 0.5 * (lo + hi);
}
@vertex fn vs(v: VI) -> VO {
  //
  let lp = vec3f(v.p.x, v.p.y * v.i1.z, v.p.z) * v.i0.w;
  var w = v.i0.xyz + vec3f(v.i1.x * lp.x + v.i1.y * lp.z, lp.y, -v.i1.y * lp.x + v.i1.x * lp.z);
  let n = normalize(vec3f(v.i1.x * v.n.x + v.i1.y * v.n.z, v.n.y / v.i1.z, -v.i1.y * v.n.x + v.i1.x * v.n.z));
  let sw = v.c.a * v.c.a * 0.12 * G.a.y * v.i0.w;
  let ph = G.a.x * 2.2 + v.i2.w + w.x * 0.8;
  w += vec3f(sin(ph) * sw + sin(ph * 1.7 + w.z * 3.0) * sw * 0.3, sin(ph * 1.3) * sw * 0.2, cos(ph * 0.8 + 1.0) * sw * 0.7);
  w.y = min(w.y, -0.03);
  let C = frame.camPos; let rel = w.xz - C.xz; let L = max(length(rel), 1e-3); let h = max(C.y, 0.05); let d = -w.y;
  let r = entry(L, h, d);
  let E = vec3f(C.x + rel.x / L * r, 0.0, C.z + rel.y / L * r);
  let dir = E - C; let le = length(dir);
  let under = length(vec2f(L - r, d));
  var o: VO; o.clip = toClip(C + dir / le * (le + under)); o.w = w; o.n = n; o.c = vec4f(v.c.rgb * v.i2.rgb, v.c.a); o.kind = v.i1.w;
  o.e = vec3f(E.x, E.z, d / max(under, 1e-3));
  return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  var n = normalize(i.n);
  let L = frame.sunDir; let Lw = -refract(-L, vec3f(0.0, 1.0, 0.0), 0.746);
  let d = -i.w.y;
  let e = i.w.xz + Lw.xz / max(Lw.y, 0.3) * d;
  let sh = sunShadowFast(vec3f(e.x, 0.15, e.y));
  var alb = i.c.rgb;
  let g = noiseTex(i.w.xz * 1.7 + i.w.y, 0.0); let g2 = noiseTex(i.w.xz * 0.23 + i.w.y * 0.3, 0.0);
  var ndl: f32;
  if (i.kind < 0.5) {
    alb *= (0.65 + 0.7 * g.a) * (0.7 + 0.6 * g2.g);
    //
    alb = mix(alb, vec3f(0.11, 0.09, 0.045) * (0.6 + g.r), smoothstep(0.2, 0.9, n.y) * smoothstep(0.3, 0.6, g2.r) * 0.75);
    n = normalize(n + (vec3f(g.r, g.g, g2.g) - 0.5) * 0.8);
    ndl = max(dot(n, Lw), 0.0) / max(Lw.y, 0.3);
  } else {
    ndl = (0.35 + 0.65 * abs(dot(n, Lw))) / max(Lw.y, 0.3) * 0.8;
  }
  let P = vec3f(i.e.x, 0.0, i.e.y);
  let V = normalize(frame.camPos - P);
  let H0 = max(-srMap(P.xz, 0).y, 0.0);
  let H = max(d + srChan(P.xz, H0), 0.0);
  let He = H * $srKd * ($kdK / 1.7); let muv = max(i.e.z, 0.6);
  let Es = frame.sunColor * max(L.y, 0.0) * (1.0 - fres(L.y)) * sh;
  let Ek = srSkyIn(P);
  let dfr = exp(-d * 0.3);
  let below = alb * $srGeoK * (srLut1(He, muv, 2).rgb * Es * mix(0.8, ndl, dfr) + srLut1(He, muv, 3).rgb * Ek * (0.55 + 0.45 * n.y))
    + alb * (srLut1(He, muv, 4).rgb * Es + srLut1(He, muv, 5).rgb * Ek) * $srVeil;
  if ($srDbg == 1.0) { return vec4f(alb * (Es * ndl + Ek), d); }
  return vec4f(srFinish(below, H, muv, srAzim(V), Es, Ek), d);
}`;

export function compileGeo(ctx, bedCode, surfCode) {
  const { device } = ctx;
  const names = [...new Set([...(bedCode + BEDPASS + CODE + surfCode).matchAll(/\$([A-Za-z0-9]+)/g)].map((m) => m[1]))];
  const nv4 = Math.ceil(names.length / 4);
  const subk = (c) =>
    c.replace(/\$([A-Za-z0-9]+)/g, (m, n) => {
      const i = names.indexOf(n);
      return `G.k[${i >> 2}].${'xyzw'[i & 3]}`;
    });
  const head =
    'diagnostic(off, derivative_uniformity);\n' + ctx.wgsl.shared + '\n' + SHIM.replace('KNOBV', nv4) + subk(bedCode);
  const tx = (binding, dim = '2d-array') => ({ binding, visibility: 3, texture: { viewDimension: dim } });
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 3, buffer: {} },
      tx(1),
      tx(2),
      tx(3),
      tx(4),
      tx(5, '2d'),
      { binding: 6, visibility: 3, buffer: {} },
      { binding: 7, visibility: 3, sampler: {} },
      { binding: 8, visibility: 3, sampler: {} },
    ],
  });
  const layout = device.createPipelineLayout({ bindGroupLayouts: [ctx.sharedLayout, bgl] });
  const build = (code, label, desc) => {
    const mod = device.createShaderModule({ code: head + subk(code), label });
    return device.createRenderPipelineAsync({ label, layout, ...desc(mod) }).catch(async (e) => {
      const er = (await mod.getCompilationInfo()).messages.filter((m) => m.type === 'error');
      throw new Error(
        label +
          ': ' +
          (er.length
            ? er
                .slice(0, 4)
                .map((m) => m.lineNum + ' ' + m.message)
                .join('; ')
            : e.message),
      );
    });
  };
  const bgl2 = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 3, buffer: {} },
      tx(1),
      tx(2),
      tx(3),
      tx(4),
      tx(5, '2d'),
      { binding: 6, visibility: 3, buffer: {} },
      { binding: 7, visibility: 3, sampler: {} },
      { binding: 8, visibility: 3, sampler: {} },
      tx(9),
      tx(10, '2d'),
      tx(11, '2d'),
      tx(12, '2d'),
      tx(13, '2d'),
      tx(14, '2d'),
    ],
  });
  const layout2 = device.createPipelineLayout({ bindGroupLayouts: [ctx.sharedLayout, bgl2] });
  const ready = Promise.all([
    build(BEDPASS, 'w.srBed', (m) => ({
      vertex: { module: m, entryPoint: 'vs' },
      fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always' },
    })),
    build(CODE, 'w.srGeo', (m) => ({
      vertex: {
        module: m,
        entryPoint: 'vs',
        buffers: [
          {
            arrayStride: 40,
            attributes: [
              { shaderLocation: 0, offset: 0, format: 'float32x3' },
              { shaderLocation: 1, offset: 12, format: 'float32x3' },
              { shaderLocation: 2, offset: 24, format: 'float32x4' },
            ],
          },
          {
            arrayStride: 48,
            stepMode: 'instance',
            attributes: [0, 1, 2].map((k) => ({ shaderLocation: 3 + k, offset: k * 16, format: 'float32x4' })),
          },
        ],
      },
      fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
      primitive: { cullMode: 'none' },
      depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'greater' },
    })),
    build(surfCode, 'w.srSurf', (m) => ({
      layout: layout2,
      vertex: { module: m, entryPoint: 'vs' },
      fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] },
    })),
  ]);
  ready.catch(() => {});
  return { bgl, bgl2, names, nv4, ready, surf: head + subk(surfCode) };
}

export async function createGeo(ctx, map, seed, opts) {
  const { device } = ctx,
    r = rng(seed * 31 + 7);
  const at = (x, z, l, c) => {
    const i = Math.min(map.N - 1, Math.max(0, ((x - map.x0) / map.cell) | 0)),
      j = Math.min(map.N - 1, Math.max(0, ((z - map.z0) / map.cell) | 0));
    return map.data[(l * map.N * map.N + j * map.N + i) * 4 + c];
  };
  const regions = [];
  for (const s of ctx.shots || []) {
    const cams = [s.from, s.mid, s.to].filter(Boolean);
    if (!cams.length || s.mid.position[1] > 14) continue;
    for (const c of cams) {
      const [x, , z] = c.position;
      let fx = c.target[0] - x,
        fz = c.target[2] - z;
      const l = Math.hypot(fx, fz) || 1;
      fx /= l;
      fz /= l;
      if (at(x + fx * 25, z + fz * 25, 0, 3) < 0.3 && at(x + fx * 12, z + fz * 12, 0, 3) < 0.3) continue;
      regions.push({ x, z, fx, fz, half: Math.tan(((c.fovY || 40) * Math.PI) / 360) * 1.9 + 0.25 });
    }
  }
  const seen = (x, z) =>
    regions.some((g) => {
      const dx = x - g.x,
        dz = z - g.z,
        a = dx * g.fx + dz * g.fz;
      return a > 3 && a < 75 && Math.abs(dx * g.fz - dz * g.fx) < a * g.half + 3;
    });
  const kinds = [
    boulder(11, 2, 0.3),
    boulder(23, 2, 0.7),
    boulder(37, 2, 0.5),
    boulder(41, 2, 0.15),
    wrackClump(5),
    wrackClump(9),
  ];
  const inst = kinds.map(() => []);
  const pal = [
    [0.2, 0.17, 0.14],
    [0.23, 0.175, 0.14],
    [0.16, 0.15, 0.14],
    [0.26, 0.225, 0.18],
    [0.13, 0.12, 0.11],
    [0.2, 0.155, 0.12],
  ];
  if (regions.length) {
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    for (const g of regions)
      for (const a of [0, 75])
        for (const s of [-1, 1]) {
          const x = g.x + g.fx * a + g.fz * s * (a * g.half + 3),
            z = g.z + g.fz * a - g.fx * s * (a * g.half + 3);
          x0 = Math.min(x0, x);
          x1 = Math.max(x1, x);
          z0 = Math.min(z0, z);
          z1 = Math.max(z1, z);
        }
    const area = (x1 - x0) * (z1 - z0),
      tries = Math.min(160000, area * 6);
    for (let t = 0; t < tries; t++) {
      const x = x0 + r() * (x1 - x0),
        z = z0 + r() * (z1 - z0);
      const hc = at(x, z, 0, 1);
      if (hc > -0.05 || hc < -3.2) continue;
      if (!seen(x, z)) continue;
      const db = at(x, z, 1, 0);
      if (db < 1.2) continue;
      const y = map.height(x, z),
        H = -y;
      if (H < 0.12 || H > 3) continue;
      const cl = vn(x / 7, 0.5, z / 7, 3) + vn(x / 2.5, 1.5, z / 2.5, 4) * 0.4;
      const cw = vn(x / 6, 3.5, z / 6, 8) + vn(x / 2, 2.5, z / 2, 9) * 0.4;
      const u = r();
      if (u < 0.5) {
        if (cl < -0.08 + (r() - 0.5) * 0.2) continue;
        let s = 0.14 + 0.5 * r() ** 2.5;
        if (r() < 0.05) s = 0.55 + r() * 0.5;
        const ys = 0.7 + r() * 0.4,
          a = r() * 6.283,
          k = (r() * 4) | 0;
        const top = y + s * ys * 0.55;
        if (top > -0.1 && s > 0.4 && db > 3 && H < 1.0 && H > 0.2) continue;
        if (top > -0.06) s *= Math.max(0.3, (H - 0.06) / (s * ys * 0.55));
        const c = pal[(r() * 6) | 0],
          g = 0.7 + r() * 0.45;
        inst[k].push(x, y - s * 0.02, z, s, Math.cos(a), Math.sin(a), ys, 0, c[0] * g, c[1] * g, c[2] * g, 0);
      } else {
        if (cw < 0.08 || H < 0.3) continue;
        const s = Math.min(0.8 + r() * 0.8, (H - 0.08) / 0.3),
          a = (r() - 0.5) * 1.5,
          g = 0.75 + r() * 0.6;
        inst[4 + ((r() * 2) | 0)].push(
          x,
          y,
          z,
          s,
          Math.cos(a),
          Math.sin(a),
          1,
          1,
          0.075 * g,
          0.058 * g,
          0.02 * g,
          r() * 6.283,
        );
      }
    }
  }
  const owned = [];
  const own = (o) => (owned.push(o), o);
  const MW = 1920,
    MH = 1440;
  const target = own(device.createTexture({ size: [MW, MH], format: 'rgba16float', usage: 16 | 4 }));
  const depth = own(device.createTexture({ size: [MW, MH], format: 'depth32float', usage: 16 }));
  const tv = target.createView(),
    dv = depth.createView();
  const { ub: sub, views, extra, rep, clp, pipes, K, waveInv, fld, mirror } = opts;
  const { bgl, bgl2, names, nv4 } = pipes;
  const mkU = () => {
    const U = new Float32Array(12 + nv4 * 4);
    U.set(fld, 8);
    U[6] = waveInv;
    return { U, b: own(device.createBuffer({ size: U.byteLength, usage: 64 | 8 })) };
  };
  const u0 = mkU(),
    u1 = mkU(),
    u2 = mkU();
  const bg = device.createBindGroup({
    layout: bgl,
    entries: [{ buffer: sub }, ...views, { buffer: u0.b }, rep, clp].map((resource, binding) => ({
      binding,
      resource,
    })),
  });
  const surfT = () => own(device.createTexture({ size: [MW, MH], format: 'rgba16float', usage: 16 | 4 })).createView();
  const sv = surfT(),
    av = surfT();
  const bg2 = (u) =>
    device.createBindGroup({
      layout: bgl2,
      entries: [{ buffer: sub }, ...views, { buffer: u.b }, rep, clp, extra[0], tv, ...extra.slice(1)].map(
        (resource, binding) => ({ binding, resource }),
      ),
    });
  const g1 = bg2(u1),
    g2 = bg2(u2);
  const [bpipe, pipe, spipe] = await pipes.ready;
  const buf = (d, usage) => {
    const b = own(device.createBuffer({ size: Math.max(16, d.byteLength), usage: usage | 8 }));
    device.queue.writeBuffer(b, 0, d);
    return b;
  };
  let count = 0;
  const draws = kinds
    .map((m, k) => {
      const n = inst[k].length / 12;
      count += n;
      if (!n) return null;
      const nv = m.pos.length / 3,
        V = new Float32Array(nv * 10);
      for (let i = 0; i < nv; i++) {
        for (let c = 0; c < 3; c++) {
          V[i * 10 + c] = m.pos[i * 3 + c];
          V[i * 10 + 3 + c] = m.nrm[i * 3 + c];
        }
        for (let c = 0; c < 4; c++) V[i * 10 + 6 + c] = m.col[i * 4 + c];
      }
      return {
        vb: buf(V, 32),
        ib: buf(Uint32Array.from(m.idx), 16),
        ni: m.idx.length,
        inst: buf(Float32Array.from(inst[k]), 32),
        n,
      };
    })
    .filter(Boolean);
  const state = { ashore: 0, t: 0, eye: 0, w: 1, h: 1, sw: 1, sh: 1, on: false, air: false };
  const size = (f, on, air) => {
    state.on = on;
    state.air = air;
    state.eye = (f.lodEye || f.camPos)[1];
    const fit = (r) => {
      const sc = Math.min(r, MW / f.width, MH / f.height);
      return [Math.max(8, Math.round(f.width * sc)), Math.max(8, Math.round(f.height * sc))];
    };
    [state.w, state.h] = fit(K.srRes);
    [state.sw, state.sh] = fit(on ? K.srSRes : K.srARes);
    return [state.w / MW, state.h / MH, state.sw / MW, state.sh / MH];
  };
  const fill = (u, a1, a3, w, h) => {
    const U = u.U;
    U[0] = state.t;
    U[1] = a1;
    U[2] = mirror && K.refl > 0 ? 1 : 0;
    U[3] = a3;
    U[4] = w;
    U[5] = h;
    U[7] = state.ashore;
    for (let i = 0; i < names.length; i++) U[12 + i] = K[names[i]];
    device.queue.writeBuffer(u.b, 0, U);
  };
  const flat = (enc, f, view, g) => {
    const p = enc.beginRenderPass({
      colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }],
    });
    p.setViewport(0, 0, state.sw, state.sh, 0, 1);
    p.setScissorRect(0, 0, state.sw, state.sh);
    p.setBindGroup(0, f.shared('scene'));
    p.setBindGroup(1, g);
    p.setPipeline(spipe);
    p.draw(3);
    p.end();
  };
  const lent = { code: pipes.surf, nv4, names, bgl: bgl2, U: u1.U, state, bind: (b) => bg2({ b }), draw: null };
  const hook = ctx.addPass({
    stage: 'afterCull',
    label: 'shore-water',
    run(enc, f) {
      if (state.on) {
        fill(u0, 1, 0, state.w, state.h);
        const p = enc.beginRenderPass({
          colorAttachments: [{ view: tv, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, -1] }],
          depthStencilAttachment: { view: dv, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'discard' },
        });
        p.setViewport(0, 0, state.w, state.h, 0, 1);
        p.setScissorRect(0, 0, state.w, state.h);
        p.setBindGroup(0, f.shared('lit'));
        p.setBindGroup(1, bg);
        p.setPipeline(bpipe);
        p.draw(3);
        if (
          K.srGeoK > 0 &&
          draws.length &&
          regions.some((g) => Math.hypot(g.x - f.camPos[0], g.z - f.camPos[2]) < 120)
        ) {
          p.setPipeline(pipe);
          for (const d of draws) {
            p.setVertexBuffer(0, d.vb);
            p.setVertexBuffer(1, d.inst);
            p.setIndexBuffer(d.ib, 'uint32');
            p.drawIndexed(d.ni, d.n);
          }
        }
        p.end();
        fill(u1, state.eye, 0, state.sw, state.sh);
        if (lent.draw) lent.draw(enc, f, sv, () => flat(enc, f, sv, g1));
        else flat(enc, f, sv, g1);
      }
      if (state.air) {
        fill(u2, state.eye, 1, state.sw, state.sh);
        flat(enc, f, av, g2);
      }
    },
  });
  return {
    view: sv,
    airView: av,
    state,
    size,
    count,
    lent,
    dispose() {
      hook.enabled = false;
      owned.forEach((o) => o.destroy());
    },
  };
}
