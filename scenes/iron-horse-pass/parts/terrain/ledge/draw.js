import * as __onpath from '../../../core/eng/onpath.js';
//
import { halfArray } from '../../../core/util.js';
import { JOINTS, v3, f4 } from './kit.js';

export const LOOK = {
  gain: 1.0,
  amb: 1.0,
  ao: 0.8,
  sky: 0.5,
  dir: 1.0,
  own: 0.0,
  dbg: 0,
  clay: 0,
  far: 420,
  cast: 1,
  deep: 0.8,
  fill: 0.0,
  gnd: 1.0,
  warm: 0.0,
};

//
export const commonWGSL = (G, K = LOOK) => /*wgsl*/ `
@group(1) @binding(0) var lgMap0: texture_2d<f32>;   // x top height, y shadow height, z water height, w metres from the river edge
@group(1) @binding(1) var lgMap1: texture_2d<f32>;   // sky, cover, distance to nearest footing / 8, hold
const LG_O = vec2f(${f4(G.site.x0 - G.site.cell / 2)}, ${f4(G.site.z0 - G.site.cell / 2)});
const LG_S = vec2f(${f4(G.site.nx * G.site.cell)}, ${f4(G.site.nz * G.site.cell)});
const LG_JA = ${v3(JOINTS[0].n)}; const LG_JB = ${v3(JOINTS[1].n)}; const LG_JC = ${v3(JOINTS[2].n)}; const LG_JD = ${v3(JOINTS[3].n)};
fn lgMapA(xz: vec2f) -> vec4f { return textureSampleLevel(lgMap0, sLin, (xz - LG_O) / LG_S, 0.0); }
fn lgMapB(xz: vec2f) -> vec4f { return textureSampleLevel(lgMap1, sLin, (xz - LG_O) / LG_S, 0.0); }
// tileable noise, about unit deviation; one unit of p spans the whole tile (4, 8, 16 cells in x, y, z; w is cellular)
fn lgNoise(p: vec3f) -> vec4f { return (noise3(p) - vec4f(0.514, 0.507, 0.496, 0.481)) * vec4f(3.47, 3.8, 3.6, 2.85); }
// metres per pixel at p
fn lgPx(p: vec3f) -> f32 { let M = frame.viewProj; let s = max(length(vec3f(M[0].y, M[1].y, M[2].y)), 0.1); return max(length(p - frame.camPos.xyz) * 2.0 * frame.res.w / s, 1e-4); }
fn lgShadow(p: vec3f, n: vec3f) -> f32 {
  var c = smUV(frame.sm0, p); var l = 0; var ts = frame.smInfo.x; var dr = frame.smDepth.x; var M = frame.sm0;
  if (max(abs(c.x - 0.5), abs(c.y - 0.5)) >= 0.49) {
    M = frame.sm1; c = smUV(M, p); l = 1; ts = frame.smInfo.y; dr = frame.smDepth.y;
    if (max(abs(c.x - 0.5), abs(c.y - 0.5)) >= 0.495) { return 1.0; }
  }
  c = smUV(M, p + n * ts * 1.5); let z = c.z - ts * 1.2 / dr; let tx = 1.0 / 4096.0;
  return 0.25 * (textureSampleCompareLevel(tSM, sCmp, c.xy + vec2f(tx, 0.5 * tx), l, z) + textureSampleCompareLevel(tSM, sCmp, c.xy - vec2f(tx, 0.5 * tx), l, z)
    + textureSampleCompareLevel(tSM, sCmp, c.xy + vec2f(-0.5 * tx, tx), l, z) + textureSampleCompareLevel(tSM, sCmp, c.xy - vec2f(-0.5 * tx, tx), l, z));
}
// Direct sun reaching p past land, objects, train and steam. gn geometric normal, own = baked visibility.
fn lgSun(p: vec3f, gn: vec3f, own: f32) -> f32 {
  let q = p + gn * 0.6 + vec3f(0.0, 0.4, 0.0);
  var v = mix(terrainVisN(q + gn * 1.5, gn), own, ${f4(K.own)});
  if (v <= 0.001) { return 0.0; }
  v *= lgShadow(p, gn);
  if (v <= 0.001) { return 0.0; }
  return v * dynShadow(p + gn * 0.1, gn) * steamShadow(q) * sunAtt(q);
}
// Sky and bounce light. n shading normal, bn broad normal, sky 0..1.
// Follows the light the land around receives, so the rock sits in the same exposure.
fn lgAmb(p: vec3f, n: vec3f, bn: vec3f, sky: f32) -> vec3f {
  let q = p + bn * 1.5 + vec3f(0.0, 1.0, 0.0);
  let F = field(q + bn * 2.5 + vec3f(0.0, 2.0, 0.0));
  let m = fieldM(F);
  let e = mix(m, fieldE(F, n), ${f4(K.dir)});
  let g = groundAmbient(p + bn * 1.0, n, bn);
  let c = mix(e, g, ${f4(K.gnd)});
  return c * mix(vec3f(1.0), vec3f(1.12, 1.0, 0.86), ${f4(K.warm)}) * mix(1.0, 0.45 + 0.8 * sky, ${f4(K.sky)}) * ${f4(K.amb)};
}
// Full lighting of one surface point.
fn lgLight(alb: vec3f, p: vec3f, n: vec3f, gn: vec3f, bn: vec3f, ao: f32, sky: f32, own: f32, vis: f32, wrap: f32) -> vec3f {
  let L = frame.sunDir.xyz; let nl = dot(n, L);
  let d = max((nl + wrap) / (1.0 + wrap), 0.0) * smoothstep(-0.15, 0.1, dot(gn, L) + wrap);
  var sun = 0.0; if (d > 0.0) { sun = lgSun(p, gn, own) * vis; }
  let above = p.y - lgMapA(p.xz).z;
  let deepK = (1.0 - smoothstep(250.0, 600.0, length(p.xz))) * (1.0 - smoothstep(20.0, 110.0, above));
  let amb = lgAmb(p, n, bn, sky) * ao * (1.0 + ${f4(K.deep)} * deepK) * trainOcc(p, gn);
  let fill = ${f4(K.fill)} * (1.0 - saturate(sun * d * 3.0)) * (0.55 + 0.45 * saturate(dot(n, normalize(vec3f(0.5, 0.8, 0.3)))));
  return alb * (frame.sunE.rgb * (d * sun + fill) + amb);
}
struct LgIn {
  p: vec3f, n: vec3f, bn: vec3f, v: vec3f,   // position, geometric normal, broad normal, toward the eye
  dx: vec3f, dy: vec3f, px: f32,             // screen derivatives of p, metres per pixel
  ao: f32, sky: f32, sun: f32,               // baked openness, sky visibility, sun visibility
  fresh: f32, dmg: f32, turf: f32, scree: f32,
  flow: f32, id: f32, tone: f32, wet: f32,   // id: random per block or face
  edge: f32,                                 // +1 on convex rims, -1 in creases
  above: f32, foot: f32,                     // metres above the river, metres to the nearest footing (max 8)
};
// vis multiplies direct sun; wrap softens it (vegetation).
struct LgOut { alb: vec3f, n: vec3f, ao: f32, vis: f32, rough: f32, wrap: f32 };
`;

const A_ = (shaderLocation, offset, format) => ({ shaderLocation, offset, format });
export const LAYOUT = [
  {
    arrayStride: 32,
    attributes: [
      A_(0, 0, 'float32x3'),
      A_(1, 12, 'snorm8x4'),
      A_(2, 16, 'snorm8x4'),
      A_(3, 20, 'unorm8x4'),
      A_(4, 24, 'unorm8x4'),
      A_(5, 28, 'unorm8x4'),
    ],
  },
];

export function makeMaps(ctx, G) {
  const dev = ctx.device,
    { site } = G,
    st = 2,
    w = (site.nx / st) | 0,
    h = (site.nz / st) | 0;
  const A = new Float32Array(w * h * 4),
    B = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * st * site.nx + i * st,
        o = (j * w + i) * 4;
      A[o] = G.top[k];
      A[o + 1] = Math.max(G.light.S[k], G.top[k] - 50);
      A[o + 2] = site.WY[k];
      A[o + 3] = Math.min(site.E[k], 500);
      B[o] = 255 * Math.min(1, G.light.sky(site.X(i * st), site.Z(j * st)) * 1.25);
      B[o + 1] = 255 * G.form.cov[k];
      B[o + 2] = 255;
      B[o + 3] = 255 * site.Hold[k];
    }
  const t0 = dev.createTexture({ size: [w, h], format: 'rgba16float', usage: 6 }),
    t1 = dev.createTexture({ size: [w, h], format: 'rgba8unorm', usage: 6 });
  dev.queue.writeTexture({ texture: t0 }, halfArray(A), { bytesPerRow: w * 8 }, [w, h]);
  const put = () => dev.queue.writeTexture({ texture: t1 }, B, { bytesPerRow: w * 4 }, [w, h]);
  put();
  return {
    w,
    h,
    st,
    B,
    put,
    bindings: [t0, t1].map((t) => ({ layout: { texture: {} }, resource: t.createView() })),
    dispose() {
      t0.destroy();
      t1.destroy();
    },
  };
}

//
export function bindWith(ctx, G, extra = []) {
  const all = [
    ...G.maps.bindings.map((b, i) => ({ ...b, binding: i })),
    ...extra.map((b, i) => ({ ...b, binding: 4 + i })),
  ];
  const layout = ctx.device.createBindGroupLayout({
    entries: all.map((b) => ({ binding: b.binding, visibility: 3, ...b.layout })),
  });
  return {
    bindGroupLayout: layout,
    bindGroup: ctx.device.createBindGroup({
      layout,
      entries: all.map((b) => ({ binding: b.binding, resource: b.resource })),
    }),
  };
}

function chunks(V, I, size, off) {
  const n = I.length / 3,
    map = new Map(),
    key = new Uint32Array(n),
    cnt = [];
  for (let t = 0; t < n; t++) {
    const o = I[t * 3] * 8,
      c = (Math.floor(V[o] / size) + 512) * 1024 + Math.floor(V[o + 2] / size) + 512;
    let id = map.get(c);
    if (id === undefined) {
      id = cnt.length;
      map.set(c, id);
      cnt.push(0);
    }
    key[t] = id;
    cnt[id]++;
  }
  const at = [];
  let acc = 0;
  for (const c of cnt) {
    at.push(acc);
    acc += c;
  }
  const out = new Uint32Array(I.length),
    C = cnt.map((c, i) => ({ i0: off + at[i] * 3, ni: c * 3, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }));
  for (let t = 0; t < n; t++) {
    const id = key[t],
      w = at[id]++ * 3,
      c = C[id];
    for (let e = 0; e < 3; e++) {
      const v = (out[w + e] = I[t * 3 + e]);
      for (let a = 0; a < 3; a++) {
        const x = V[v * 8 + a];
        if (x < c.lo[a]) c.lo[a] = x;
        if (x > c.hi[a]) c.hi[a] = x;
      }
    }
  }
  for (const c of C) {
    c.c = c.lo.map((v, a) => (v + c.hi[a]) / 2);
    c.r = Math.hypot(c.hi[0] - c.c[0], c.hi[1] - c.c[1], c.hi[2] - c.c[2]) + 0.5;
    c.key = Math.floor(c.c[0] / size) + ',' + Math.floor(c.c[2] / size);
  }
  return { out, C };
}

export function drawRock(ctx, G, mat) {
  const K = G.look,
    W = G.mesh,
    V = new Float32Array(W.vb);
  const dbg = [
    '',
    'S.alb * 4.0',
    'vec3f(i.a.x)',
    'vec3f(i.a.y)',
    'vec3f(i.a.z)',
    'n * 0.5 + 0.5',
    'vec3f(i.b.x, i.b.y, i.b.z)',
    'vec3f(i.b.w, i.c.x, i.c.w)',
    'vec3f(i.c.y, i.c.z, 0.5)',
    'vec3f(max(i.e, 0.0), max(-i.e, 0.0), 0.0)',
    'vec3f(lgSun(p, n, i.a.z))',
  ][K.dbg];
  const code =
    G.common +
    mat.wgsl +
    /*wgsl*/ `
struct LgVI { @location(0) p: vec3f, @location(1) n: vec4f, @location(2) bn: vec4f, @location(3) a: vec4f, @location(4) b: vec4f, @location(5) c: vec4f };
struct LgVO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) n: vec4f, @location(2) bn: vec3f, @location(3) a: vec4f, @location(4) b: vec4f, @location(5) c: vec4f, @location(6) @interpolate(flat) id: f32 };
@vertex fn vsShadow(@location(0) p: vec3f) -> @builtin(position) vec4f { return shadowClip(p); }
@vertex fn vs(v: LgVI) -> LgVO { return LgVO(frame.viewProj * vec4f(v.p, 1.0), v.p, v.n, v.bn.xyz, v.a, v.b, v.c, v.c.y); }
@fragment fn fs(i: LgVO) -> GOut {
  let p = i.w; let n = normalize(i.n.xyz); let bn = normalize(i.bn + vec3f(0.0, 1e-3, 0.0));
  let dx = dpdx(p); let dy = dpdy(p);
  ${
    K.clay
      ? `let sh = lgSun(p, n, i.a.z); let amb = (0.55 + 0.45 * n.y) * mix(0.3, 1.0, i.a.y) * mix(0.2, 1.0, i.a.x);
  return makeOut(vec3f(0.5) * (max(dot(n, frame.sunDir.xyz), 0.0) * sh * 2.6 + amb * 0.6) * lum(frame.sunE.rgb) * 0.07, p, p);`
      : `
  let ma = lgMapA(p.xz); let mb = lgMapB(p.xz);
  var I: LgIn; I.p = p; I.n = n; I.bn = bn; I.v = normalize(frame.camPos.xyz - p); I.dx = dx; I.dy = dy; I.px = lgPx(p);
  I.ao = i.a.x; I.sky = i.a.y; I.sun = i.a.z; I.fresh = i.b.x; I.dmg = i.b.y; I.turf = i.b.z; I.scree = i.b.w;
  I.flow = i.c.x; I.id = i.id; I.tone = i.c.z; I.wet = i.c.w; I.edge = i.n.w; I.above = p.y - ma.z; I.foot = mb.z * 8.0;
  let S = lgShade(I);
  ${
    K.dbg
      ? `let e = i.n.w; return makeOut((${dbg.replace(/i\.e/g, 'e')}) * lum(frame.sunE.rgb) * 0.08, p, p);`
      : `
  let ao = mix(1.0, mix(0.25, 1.0, i.a.x), ${f4(K.ao)}) * S.ao;
  return makeOut(lgLight(S.alb * ${f4(K.gain)}, p, normalize(S.n), n, bn, ao, i.a.y, i.a.z, S.vis, S.wrap), p, p);`
  }`
  }
}`;
  const A = chunks(V, W.ib, 32, 0),
    B = W.ib2 ? chunks(V, W.ib2, 32, W.ib.length) : null;
  let IB = A.out;
  if (B) {
    IB = new Uint32Array(A.out.length + B.out.length);
    IB.set(A.out);
    IB.set(B.out, A.out.length);
  }
  const vb = ctx.buffer(new Uint8Array(W.vb), 32),
    ib = ctx.buffer(IB, 16);
  const bind = bindWith(ctx, G, mat.bindings || []);
  //
  __onpath.bind(ctx);
  const farAt = __onpath.holdPerShot(
    (p) => G.camDist(p) > K.far,
    (S) => {
      const V = __onpath.paths().find((P) => P.S === S)?.V || [];
      let b = null;
      for (const v of V) if (!b || G.camDist(v.p) < G.camDist(b)) b = v.p;
      return b;
    },
  );
  const d = G.add({
    label: 'ledge',
    code,
    vertexBuffers: LAYOUT,
    ...bind,
    castsStaticShadow: !!K.cast,
    cullMode: 'back',
    draw(p, view) {
      const e = view.camPos;
      let set = A.C;
      if (B && (view.kind !== 'main' || farAt(e))) set = B.C;
      p.setVertexBuffer(0, vb);
      p.setIndexBuffer(ib, 'uint32');
      for (const c of set) if (G.vis(view, c.c, c.r)) p.drawIndexed(c.ni, 1, c.i0);
    },
  });
  return {
    d,
    code,
    dispose() {
      vb.destroy();
      ib.destroy();
    },
  };
}
