import { uniformBuffer, generateMips } from '../../engine/gpu.js';

export const RELIEF = {
  relief: 1,
  reliefCut: 1,
  reliefRock: 1,
  reliefEdge: 1,
  reliefDark: 0.9,
  reliefLift: 0.3,
  reliefFill: 1.55,
  reliefBreak: 1.3,
  reliefSharp: 0.8,
  reliefCrisp: 0.3,
  reliefCrest: 0.35,
  reliefSun: 0.1,
  reliefTone: 0.72,
  reliefCool: 1.4,
  reliefForm: 0.7,
  reliefClear: 0.15,
  reliefDeep: 0.1,
  reliefRockAdd: 0.02,
  reliefCatch: 0.6,
  reliefFray: 1.3,
  reliefSpur: 1,
  reliefFacet: 1,
  reliefLedge: 1,
  reliefGrow: 0,
  reliefGlint: 0.5,
  reliefRib: 1,
};

const CHART = { w: 2560, h: 576, a0: -1.0821041, v0: 0.0940852, ang: 0.000545415, c: 0.05 };

let pending = null;
async function load() {
  const res = await fetch(new URL('./relief.bin', import.meta.url));
  if (!res.ok) throw new Error('missing relief.bin');
  const B = new Uint8Array(await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const w = CHART.w,
    h = CHART.h,
    n = w * h;
  let at = 0;
  return [0, 1].map(() => {
    const o = new Uint8Array(n * 4);
    for (let c = 0; c < 4; c++, at += n) {
      const P = B.subarray(at, at + n);
      for (let i = 1; i < w; i++) P[i] = (P[i] + P[i - 1]) & 255;
      for (let j = 1; j < h; j++) {
        const r = j * w;
        P[r] = (P[r] + P[r - w]) & 255;
        for (let i = 1; i < w; i++) {
          const k = r + i,
            a = P[k - 1],
            u = P[k - w],
            g = a + u - P[k - w - 1],
            lo = a < u ? a : u,
            hi = a < u ? u : a;
          P[k] = (P[k] + (g < lo ? lo : g > hi ? hi : g)) & 255;
        }
      }
      for (let k = 0; k < n; k++) o[k * 4 + c] = P[k];
    }
    return o;
  });
}
export const fetchRelief = () =>
  (pending ||= load().catch((e) => {
    console.warn('[brange] relief data: ' + e);
    return null;
  }));

const HEAD = /* wgsl */ `
@group(2) @binding(4) var<uniform> XU: array<vec4f, 10>;
@group(2) @binding(5) var xC: texture_2d<f32>;   // distance inside the flank outline, distance inside rock ribs, crest light, lit flank or snow ledge
@group(2) @binding(6) var xG: texture_2d<f32>;   // two unused channels, distance across the crest, reach
`;

const SPLICES = [
  [
    'let g = rdec(A.xy); let gb = rdec(Ab.xy);',
    `let g = rdec(A.xy); let gb = rdec(Ab.xy);
  var xg = vec4f(0.0, 0.5, 0.0, 0.0); var xc = vec4f(0.0);
  let xr = max(length(wp.xz), 1.0);
  let xuv = (vec2f(atan2(wp.x, -wp.z), wp.y / xr + XU[5].x * log(xr / 1000.0)) - XU[4].xy) * XU[4].zw;
  let xlod = max(log2(fp / xr * XU[5].y) - 0.3, 0.0);
  if (XU[0].x > 0.0 && all(xuv > vec2f(0.0)) && all(xuv < vec2f(1.0))) { xg = textureSampleLevel(xG, linearSmp, xuv, xlod); }
  let xk = saturate(XU[0].x);
  if (xk > 0.0 && xg.w > 0.0) { xc = textureSampleLevel(xC, linearSmp, xuv, xlod); }`,
  ],
  [
    'let rk = smoothstep(0.5 - ew, 0.5 + ew, B.x + RU[3].z + brk * 0.14);',
    `let rk0 = smoothstep(0.5 - ew, 0.5 + ew, B.x + RU[3].z + brk * 0.14 + XU[7].w * xk * smoothstep(0.0, 0.3, cvx + 0.1));
  var xsh = 0.0; var xrk = 0.0; var xcat = 0.0; var xfac = 0.0; var xled = 0.0; var xrim = 0.0;
  let xO = (xc.x - 0.5) * 200.0; let xC0 = (xg.z - 0.5) * 320.0;
  if (xc.x > 0.02) {
    let xp = vec2f(xuv.x, -xuv.y) / XU[4].zw * 4500.0;
    let xq = vec2f(xp.x - xp.y * 0.45, xp.y);
    let xr1 = rdet(vec2f(xq.x * 1.4, xq.y * 0.7) + 77.0, 4, 1500.0, fp * 3.0);
    let xr2 = rdet(vec2f(xq.x + 300.0, xq.y), 0, 1100.0, fp * 3.0);
    let xrib = (xr1.z - 0.5) * XU[9].w;
    let xown = clamp(cvx * 1.5 + (B.x - 0.3) * 1.0, -0.4, 0.4);
    let xchip = xr2.w - 0.5;
    let xaa = max(fp, 1.0) * 0.6 * XU[0].w;
    let xdc = xC0 + (xchip * 14.0 + xrib * 8.0) * XU[1].w;
    let xdo = xO + XU[9].y + (xrib * 45.0 + xchip * 16.0 + xown * 30.0) * XU[8].x;
    xsh = smoothstep(-xaa, xaa, min(xdc, xdo)) * xk;
    xrim = 1.0 - saturate(xdc / 45.0);
    let xrd = (xc.y - 0.5) * 60.0 + (xrib * 14.0 + xchip * 10.0 + xown * 14.0) + (XU[0].z - 1.0) * 25.0;
    let xld = select(-20.0, (xc.w - 0.5) * 40.0, xC0 > 8.0) + (XU[9].x - 1.0) * 8.0 + xchip * 6.0;
    xled = smoothstep(-xaa, xaa, xld) * step(0.01, XU[9].x);
    let xin = smoothstep(-xaa, xaa, xrd) * (1.0 - xled) * step(0.01, XU[0].z);
    // ribs that reach the outline carry on a little as spurs
    let xout = smoothstep(-xaa, xaa, min(xrd - 4.0, min(xdc, xdo) + 22.0 * XU[8].z)) * step(0.01, XU[8].z) * step(0.01, XU[0].z);
    xrk = max(xin * xsh, xout * (1.0 - xsh) * xk);
    let xturn = (xr1.x - 0.5) * 2.0 + (xr2.x - 0.5) * 1.5;
    xfac = smoothstep(-0.05, 0.05, xturn);
    let xcore = saturate(xdo / 50.0);
    xcat = smoothstep(0.0, 0.05, xturn + 0.4 * (1.0 - xcore) - 1.05 + (XU[8].y - 0.6) * 0.6) * xsh;
  }
  let xlt = xc.w * 1.25 * xk * (1.0 - xsh) * (1.0 - step(4.0, xC0) * step(0.02, xc.x)); let xt = xlt; let xce = xc.z * xk * (1.0 - xsh);
  let rk = max(rk0 * (1.0 - xsh * 0.85), xrk);`,
  ],
  [
    'let mass = smoothstep(RU[5].x - 0.2, RU[5].x + 0.25, mix(B.w * 2.0 - 1.0, face, 0.5) + (d - db) * 0.9)',
    `let gm = rdec(textureSampleLevel(rA, linearSmp, i.uv, lod + 1.8).xy); let dm = dot(rN(gm), K);
  let xcr = XU[5].w * xk;
  let xm0 = mix(B.w * 2.0 - 1.0, face, 0.5) + (d - db) * 0.9 + (dm - db) * XU[5].z * xk;
  let mass = smoothstep(RU[5].x - 0.2 * (1.0 - xcr), RU[5].x + 0.25 * (1.0 - xcr), xm0 + xlt * 0.3) * (1.0 - xsh * saturate(XU[0].y) * (1.0 - XU[9].z * xcat))`,
  ],
  [
    '* mix(0.75, 1.25, high) * RU[3].x;',
    '* mix(0.75, 1.25, high) * RU[3].x * (1.0 + XU[1].y * xlt * 0.5 + XU[6].x * xce) * (1.0 + XU[6].y * xk) * (1.0 - xsh * (1.0 - xcat) * saturate(XU[0].y));',
  ],
  [
    'let x = max(mix(d, db, 0.25) + (d - db) * 1.0 + 0.2, 0.0);',
    'let x = max(mix(d, db, 0.25) + (d - db) * (1.0 + XU[7].x * xk + 0.6 * saturate(abs(xt) * 2.0)) + 0.2 + xt * 0.35, 0.0);',
  ],
  [
    'let rs = mix(vec3f(flLum(rs0)), rs0, 0.6) * 0.75;',
    'let rs = mix(vec3f(flLum(rs0)), rs0, 0.6) * 0.75 * mix(1.0, 0.8, xrk) * mix(1.0, XU[6].z, xk);',
  ],
  [
    'amb *= mix(vec3f(1.0), vec3f(0.88, 0.98, 1.18), away * 0.8);',
    'amb *= mix(vec3f(1.0), vec3f(0.88, 0.98, 1.18), away * 0.8) * (1.0 - XU[7].z * xk * away * (0.5 + hol)) * mix(vec3f(1.0), vec3f(0.9, 1.0, 1.2), xsh * XU[6].w);',
  ],
  [
    'var s = sunC * lit * mix(0.8, 1.0, ao);',
    'var s = sunC * lit * mix(0.8, 1.0, ao); s *= mix(vec3f(1.0), vec3f(1.06, 0.98, 0.93), xk);',
  ],
  [
    'let T2 = mix(T, 1.0, clr);',
    'let T2 = mix(T, 1.0, saturate(clr + XU[7].y * xk * smoothstep(150.0, 700.0, wp.y)));',
  ],
  [
    'seen = max(want, seen * 0.25);',
    `seen = max(want, seen * 0.25);
  if (xsh > 0.0) {
    let xe = seen * T + air.L; let xl = max(flLum(xe), 1e-4); let xa0 = max(flLum(air.L), 1e-4);
    let xhue = mix(xe / xl, vec3f(0.78, 0.97, 1.38), saturate(0.6 * XU[6].w)) * mix(vec3f(1.0), vec3f(0.88, 0.98, 1.12), xrim * saturate(XU[6].w));
    let xsn = XU[1].z * mix(1.0 - 0.06 * XU[8].w, 1.0 + 0.06 * XU[8].w, xfac) * (1.0 + 0.1 * xled) * clamp(1.0 + 0.8 * (d - db) + 0.6 * (dm - db), 0.85, 1.2);
    let xrv = XU[1].x * mix(1.0 - 0.1 * XU[8].w, 1.0 + 0.35 * XU[8].w, xfac);
    let xown0 = smoothstep(-0.45, -0.1, B.w * 2.0 - 1.0 - RU[5].x);
    let xt2 = mix(xe, xhue * mix(xl, xa0 * 1.2, 0.8) * mix(xsn, xrv, rk) * (1.0 - 0.1 * xrim), xsh * (1.0 - 0.8 * xcat) * mix(0.15, 1.0, xown0)); seen = max((xt2 - air.L) / T, vec3f(0.0)); }`,
  ],
];

const TRACED = [
  'if (fgw > 0.0) { fgI = fgA + fgC; }',
  'if (fgw > 0.0) { fgI = (fgA + fgC) * (1.0 - XU[7].z * xk * away * (0.5 + hol)) * mix(vec3f(1.0), vec3f(0.9, 1.0, 1.2), xsh * XU[6].w); }',
];

function splice(code) {
  let o = code;
  for (const [a, b] of SPLICES) {
    if (!o.includes(a)) {
      console.warn('[brange] relief skipped, shader changed at ' + a);
      return null;
    }
    o = o.replace(a, () => b);
  }
  if (o.includes(TRACED[0])) o = o.replace(TRACED[0], () => TRACED[1]);
  return HEAD + o;
}

function hook(dev, name, wrap) {
  const own = Object.hasOwn(dev, name),
    f = dev[name];
  dev[name] = wrap(f);
  return () => {
    if (own) dev[name] = f;
    else delete dev[name];
  };
}

export async function relief(dev, P, O, code, n) {
  for (const k in RELIEF) if (P[k] === undefined) P[k] = RELIEF[k];
  const off = { arm() {}, disarm() {}, write() {}, on: false };
  if (n !== 1024 || (typeof O === 'object' && O && O.relief === 0)) return off;
  const data = await fetchRelief();
  pending = null;
  if (!data) return off;
  const c = splice(code);
  if (!c) return off;
  const tx = data.map((d, q) => {
    const { w, h } = CHART;
    const t = dev.createTexture({
      size: [w, h],
      format: 'rgba8unorm',
      mipLevelCount: Math.floor(Math.log2(Math.max(w, h))) + 1,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      label: 'brangeRelief' + q,
    });
    dev.queue.writeTexture({ texture: t }, d, { bytesPerRow: w * 4 }, [w, h]);
    generateMips(dev, t);
    return t;
  });
  const ub = uniformBuffer(dev, 160, 'brangeReliefU'),
    U = new Float32Array(40);
  const C = CHART;
  const write = () => {
    U.set([
      P.relief,
      P.reliefCut,
      P.reliefRock,
      P.reliefEdge,
      P.reliefDark,
      P.reliefLift,
      P.reliefFill,
      P.reliefBreak,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      C.a0,
      C.v0,
      1 / (C.ang * C.w),
      1 / (C.ang * C.h),
      C.c,
      1 / C.ang,
      P.reliefSharp,
      P.reliefCrisp,
      P.reliefCrest,
      P.reliefSun,
      P.reliefTone,
      P.reliefCool,
      P.reliefForm,
      P.reliefClear,
      P.reliefDeep,
      P.reliefRockAdd,
      P.reliefFray,
      P.reliefCatch,
      P.reliefSpur,
      P.reliefFacet,
      P.reliefLedge,
      P.reliefGrow,
      P.reliefGlint,
      P.reliefRib,
    ]);
    dev.queue.writeBuffer(ub, 0, U);
  };
  write();
  const lay = [
    { binding: 4, visibility: 2, buffer: {} },
    { binding: 5, visibility: 2, texture: {} },
    { binding: 6, visibility: 2, texture: {} },
  ];
  const res = [{ buffer: ub }, tx[0].createView(), tx[1].createView()].map((resource, i) => ({
    binding: 4 + i,
    resource,
  }));
  let undo = [],
    made = null;
  const X = {
    on: true,
    write,
    arm() {
      undo = [
        hook(
          dev,
          'createBindGroupLayout',
          (f) =>
            function (d) {
              made = f.call(this, { ...d, entries: [...d.entries, ...lay] });
              return made;
            },
        ),
        hook(
          dev,
          'createBindGroup',
          (f) =>
            function (d) {
              return f.call(this, made && d.layout === made ? { ...d, entries: [...d.entries, ...res] } : d);
            },
        ),
        hook(
          dev,
          'createShaderModule',
          (f) =>
            function (d) {
              if (d?.label !== 'brange') return f.call(this, d);
              const o = splice(d.code);
              if (!o) X.on = false;
              return f.call(this, o ? { ...d, code: o } : d);
            },
        ),
      ];
    },
    disarm() {
      undo.reverse().forEach((u) => u());
      undo = [];
    },
  };
  return X;
}
