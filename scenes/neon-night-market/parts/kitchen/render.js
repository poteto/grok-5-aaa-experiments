import { make as lodfoodMake } from '../lodfood/index.js';
import * as __sh from '../../core/speed-host.js';
import { make as foodfxMake, widen as foodfxWiden, wanted as foodfxWanted } from '../foodfx/index.js';

import { buf, shader, viewProj, basis, m4 } from '../../core/gpu.js';
import { makeAlt } from './alt/index.js';
import { noiseTexture } from '../../core/noise.js';
import { packLights, exposureAt } from '../../core/look.js';
import { makeProbe } from '../../core/probe.js';
import { norm, cross, sub, add, mul, dot } from '../../core/mesh.js';
import { NL, NSH, SHADOW, SURF, AO, ACC, FALL, surfLive, aoLive } from './wgsl.js';
import { makeLivePost, velMesh } from './live-post.js';
import { mergeFire, splitFood, cluster } from './live-cost.js';
import { wokTex, wearTex, detTex } from './tex.js';
import { STEEL_KNOBS, steelTex, steelWear, steelExtra } from './surf-steel.js';
import { FOOD_KNOBS, NAT_KNOBS } from './surf-food.js';
import { fixedOf } from './drive.js';

const HDR = 'rgba16float',
  VSZ = 0.56;
const knobs = (a, b) => Array.from({ length: 8 }, (_, i) => a?.[i] ?? b[i] ?? 0);
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

function lookM(p, f, fov, n, far) {
  const up = Math.abs(f[1]) > 0.95 ? [0, 0, 1] : [0, 1, 0],
    r = norm(cross(f, up)),
    u = cross(r, f),
    t = 1 / Math.tan(fov / 2);
  const V = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, p), -dot(u, p), dot(f, p), 1];
  return m4([t, 0, 0, 0, 0, t, 0, 0, 0, 0, far / (n - far), -1, 0, 0, (n * far) / (n - far), 0], V);
}
const halton = (i, b) => {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};

function tex2(d, data, S) {
  const t = d.createTexture({ size: [S, S], format: 'rgba8unorm', usage: 6 });
  d.queue.writeTexture({ texture: t }, data, { bytesPerRow: S * 4 }, [S, S]);
  return t.createView();
}

export async function makeKitchenPass(host, K) {
  const { d } = host,
    { drive, food, fire } = K,
    B = drive.burner;
  let O = K.O;
  const use = (cam) =>
    (O = cam.look
      ? {
          ...K.O,
          ...cam.look,
          ...K.over,
          ...K.user,
          fireLook: { ...K.O.fireLook, ...cam.look.fireLook, ...K.over?.fireLook, ...K.user.fireLook },
        }
      : K.O);
  const G = K.geo;
  const SM = O.shRes || 2048,
    VN = O.voxN || 80,
    maxSh = Math.min(NSH, O.maxShadows ?? NSH),
    cheap = !!O.cheapShade,
    fastVox = !!O.fastVox;
  const aoHalf = O.aoHalf && cheap ? 1 : 0,
    aoTaps = O.aoTaps || 10;
  const split = cheap && O.splitShade ? splitFood(G, K.nCast) : null;
  if (split) G.idx.set(split.idx, 0);
  const vb = buf(d, G.v),
    ib = buf(d, G.idx, GPUBufferUsage.INDEX);
  const FR = new Float32Array(K.nFrames * 12);
  FR.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
  const ALT = makeAlt(host, K),
    fb = ALT ? ALT.frames(FR) : buf(d, FR);
  const UO = 16 + 8 + 16 * NSH + 12 + 8 + 8 + 4 + 80,
    U = new Float32Array(UO + NL * 16),
    ub = buf(d, U, GPUBufferUsage.UNIFORM);
  const needAcc = !cheap;
  const [mFall, mSh, mSu, mAO, mAcc, mFood] = await Promise.all(
    [
      [FALL, 'k-fall'],
      [SHADOW, 'k-shadow'],
      [
        ((c) => (ALT ? ALT.code(c, split ? 'hard' : '') : c))(
          cheap ? surfLive({ ...O.shade, aoHalf, part: split ? 'hard' : '' }) : SURF,
        ),
        'k-surf',
      ],
      [aoHalf || aoTaps !== 10 ? aoLive(aoTaps, aoHalf) : AO, 'k-ao'],
      [ACC, 'k-acc'],
      [
        split ? ((c) => (ALT ? ALT.code(c, 'food') : c))(surfLive({ ...O.shade, aoHalf, part: 'food' })) : null,
        'k-surf-food',
      ],
    ].map(([c, n]) => (c ? shader(d, c, n) : null)),
  );
  const V_ = GPUShaderStage.VERTEX,
    F_ = GPUShaderStage.FRAGMENT,
    VF_ = V_ | F_;
  const GI = host.S && host.S.gi;
  let giL = null;
  if (GI) {
    GI.device(d);
    GI.adopt(d, 12);
  }
  const lay = (vis, L) =>
    GI && vis === 2 && L.length >= 12
      ? (giL = d.createBindGroupLayout({ entries: GI.layout('kitchen', d, L) }))
      : d.createBindGroupLayout({ entries: L.map((e, i) => ({ binding: i, visibility: vis, ...e })) });
  const grp = (layout, res) =>
    giL && layout === giL
      ? d.createBindGroup({ layout, entries: GI.group('kitchen', res) })
      : d.createBindGroup({
          layout,
          entries: res.map((r, i) => ({ binding: i, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
        });
  const UN = { buffer: { type: 'uniform' } },
    RO = { buffer: { type: 'read-only-storage' } },
    T2 = { texture: {} },
    T3 = { texture: { viewDimension: '3d' } },
    SA = { sampler: {} };
  const L0 = lay(VF_, [UN, RO, RO]),
    L1 = lay(F_, [
      T3,
      SA,
      SA,
      { texture: { sampleType: 'depth', viewDimension: '2d-array' } },
      { sampler: { type: 'comparison' } },
      { texture: { viewDimension: 'cube' } },
      T3,
      T2,
      T2,
      T2,
      T2,
      T2,
    ]);
  const LS = lay(V_, [UN]),
    LA = lay(F_, [UN, { texture: { sampleType: 'depth' } }]),
    LF = lay(F_, [T2, UN, T2, SA]);
  const pl = (...b) => d.createPipelineLayout({ bindGroupLayouts: b });
  const mk = (layout, m, vs, fs, targets, ds) =>
    d.createRenderPipelineAsync({
      layout,
      vertex: { module: m, entryPoint: vs },
      ...(fs ? { fragment: { module: m, entryPoint: fs, targets } } : {}),
      ...(ds ? { depthStencil: { format: 'depth32float', ...ds } } : {}),
    });
  const sum = { color: { srcFactor: 'one', dstFactor: 'one' }, alpha: { srcFactor: 'one', dstFactor: 'one' } };
  const foodDesc = () => ({
    layout: pl(L0, L1),
    vertex: { module: mFood, entryPoint: 'vs' },
    fragment: { module: mFood, entryPoint: 'fs', targets: [{ format: HDR }] },
    depthStencil: { format: 'depth32float', depthWriteEnabled: false, depthCompare: 'greater-equal' },
  });
  const foodLater = !!mFood && foodfxWanted(host, K, { split, ALT }) && !host.S?.opts?.light?.dev;
  let [pFall, pSh, pPre, pSu, pAO, pAcc, pFin, pFood] = await Promise.all([
    mk(pl(LA), mFall, 'vq', 'fs', [
      {
        format: HDR,
        blend: { color: { srcFactor: 'zero', dstFactor: 'src' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } },
      },
    ]),
    mk(pl(L0, LS), mSh, 'vs', null, null, {
      depthWriteEnabled: true,
      depthCompare: 'less',
      depthBias: 2,
      depthBiasSlopeScale: 1.5,
    }),
    mk(pl(L0), mSu, 'vpre', null, null, { depthWriteEnabled: true, depthCompare: 'greater' }),
    mk(pl(L0, L1), mSu, 'vs', 'fs', [{ format: HDR }], { depthWriteEnabled: false, depthCompare: 'greater-equal' }),
    mk(pl(LA), mAO, 'vq', 'fs', [{ format: 'r8unorm' }]),
    needAcc ? mk(pl(LF), mAcc, 'vq', 'facc', [{ format: HDR, blend: sum }]) : null,
    mk(pl(LF), mAcc, 'vq', 'ffin', [{ format: host.fmt }]),
    mFood && !foodLater ? d.createRenderPipelineAsync(foodDesc()) : null,
  ]);
  const rep = d.createSampler({
    magFilter: 'linear',
    minFilter: 'linear',
    addressModeU: 'repeat',
    addressModeV: 'repeat',
    addressModeW: 'repeat',
  });
  const lin = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
  const cmp = d.createSampler({ magFilter: 'linear', minFilter: 'linear', compare: 'less-equal' });
  const shT = d.createTexture({ size: [SM, SM, NSH], format: 'depth32float', usage: 20 });
  const shV = [...Array(NSH)].map((_, i) => shT.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 }));
  const shB = shV.map(() => buf(d, new Float32Array(16), GPUBufferUsage.UNIFORM));
  const gSh = shB.map((b) => grp(LS, [b]));
  let cast = null;
  if (K.castGeo && K.castGeo.ni && K.nHard) {
    const C = K.castGeo,
      hard = cluster(G.v, 20, G.idx, 0, K.nHard, 0, K.vHard, O.castCell || 0.006, (o) => G.v[o + 3]);
    if (hard.length)
      cast = {
        ib: buf(d, hard, GPUBufferUsage.INDEX),
        n: hard.length,
        fib: buf(d, C.idx, GPUBufferUsage.INDEX),
        fn: C.ni,
        g: grp(L0, [ub, buf(d, C.v), fb]),
      };
  }
  const voxT = d.createTexture({ size: [VN, VN, VN], dimension: '3d', format: 'r8unorm', usage: 6 });
  const probe = await makeProbe(d, host, 256);
  const envV = probe
    ? probe.view
    : d.createTexture({ size: [1, 1, 6], format: HDR, usage: 4 }).createView({ dimension: 'cube' });
  const g0 = grp(L0, [ub, vb, fb]);
  const own = (q) => (q ? tex2(d, q.data, q.size) : null),
    xT = own(steelExtra(food)) || tex2(d, new Uint8Array(4), 1);
  const fixed = [
    noiseTexture(d).createView(),
    rep,
    lin,
    shT.createView({ dimension: '2d-array' }),
    cmp,
    envV,
    voxT.createView(),
    own(steelWear(food)) || tex2(d, wearTex(food.wear, 512), 512),
    own(steelTex(food)) || tex2(d, wokTex(1024), 1024),
    tex2(d, detTex(1024), 1024),
  ];
  const fallB = buf(d, new Float32Array(8), GPUBufferUsage.UNIFORM),
    aoB = buf(d, new Float32Array(8), GPUBufferUsage.UNIFORM),
    accB = buf(d, new Float32Array(16), GPUBufferUsage.UNIFORM),
    finB = buf(d, new Float32Array(16), GPUBufferUsage.UNIFORM);
  const dummy = d.createTexture({ size: [1, 1], format: HDR, usage: 4 }).createView();
  let fgpu = K.fireMod && K.fireMod.makeFireGPU ? await K.fireMod.makeFireGPU(d, fire, O.fireOpts || {}) : null;
  K.fgpu = fgpu;
  const fbase = fgpu && fgpu.look ? { ...fgpu.look } : null;
  let fkey = '';
  const ladleClear = (t) => {
    const k = O.ladleClear ?? 0.6;
    if (!(k > 0) || !drive.ladle) return null;
    const L = drive.ladle(t),
      M = drive.wok(t),
      c = drive.cup || [0, -0.012, 0.36],
      X = (p) => [0, 4, 8].map((o) => L[o] * p[0] + L[o + 1] * p[1] + L[o + 2] * p[2] + L[o + 3]);
    const a = X([0, 0, 0.09]),
      b = X([c[0], c[1], c[2]]),
      q = [b[0] - M[3], b[1] - M[7], b[2] - M[11]],
      h = M[1] * q[0] + M[5] * q[1] + M[9] * q[2];
    const x = Math.min(1, Math.max(0, (h - 0.12) / 0.15));
    return x > 0 ? [...a, k * x * x * (3 - 2 * x), ...b, 0] : null;
  };
  const fireLook = () => {
    if (!fbase || !fgpu.setLook) return;
    let L = O.fireLook || {};
    const wk = O.wall ?? (K.wallOff && K.wallOff() ? 0 : 1);
    if (wk !== 1) L = { ...L, wall: (L.wall ?? fbase.wall ?? 0) * wk, wallAdd: (L.wallAdd ?? fbase.wallAdd ?? 0) * wk };
    const k = JSON.stringify(L);
    if (k === fkey) return;
    fkey = k;
    fgpu.setLook({ ...fbase, ...L });
  };
  const voxF = new Float32Array(VN * VN * VN),
    vox8 = new Uint8Array(VN * VN * VN);
  let voxO = [0, 0, 0],
    vsz = VSZ,
    lastT = NaN;
  const weight = new Float32Array(food.N);
  for (const b of food.bodies) {
    const seg = b.len / Math.max(1, b.n / b.rails - 1);
    weight.fill(Math.min(4, (seg * 2 * b.rad) / 0.00003) * (VN / 80) ** 3, b.i0, b.i0 + b.n);
  }
  let vz0 = 0,
    vz1 = VN;
  const pinned = fixedOf(drive),
    fn0 = { frames: food.frames, centre: food.centre, kept: food.kept, P: food.P };
  let was = null;
  const keyOf = (t) => {
    if (
      !pinned ||
      !fn0.kept ||
      drive.wok !== pinned.wok ||
      drive.ladle !== pinned.ladle ||
      food.frames !== fn0.frames ||
      food.centre !== fn0.centre ||
      food.P !== fn0.P ||
      !(t === t)
    )
      return null;
    const kept = fn0.kept();
    if (!kept) return null;
    const fx = K.foodfx && K.foodfx.live() ? K.foodfx : null,
      place = fx ? (fx.steady && fx.steady()) || null : null;
    if (fx && !place) return null;
    return { kept, place, fit: O.voxFit ?? 1, c: food.centre(t), Q: null };
  };
  const same = (a, b) =>
    !!a &&
    !!b &&
    a.kept === b.kept &&
    a.place === b.place &&
    a.fit === b.fit &&
    a.c[0] === b.c[0] &&
    a.c[1] === b.c[1] &&
    a.c[2] === b.c[2];
  function update(t) {
    if (t === lastT) return;
    lastT = t;
    const key = keyOf(t);
    if (same(key, was)) {
      const L = was.kept.loose;
      if (!L.length) return;
      was.kept.again(food.part(t), FR, K.f0);
      if (was.place) was.place.again(FR, was.Q, L);
      for (const j of L) d.queue.writeBuffer(fb, (K.f0 + j) * 48, FR, (K.f0 + j) * 12, 12);
      return;
    }
    was = key;
    FR.set(drive.wok(t), 12);
    FR.set(drive.ladle(t), 24);
    const Q = food.frames(t, FR, K.f0);
    if (K.foodfx && K.foodfx.live()) K.foodfx.place(t, FR, Q);
    if (key) key.Q = Q.slice();
    d.queue.writeBuffer(fb, 0, FR, 0, K.d0 * 12);
    let c = food.centre(t);
    vsz = VSZ;
    if (O.voxFit ?? 1) {
      let x0 = 1e9,
        y0 = 1e9,
        z0 = 1e9,
        x1 = -1e9,
        y1 = -1e9,
        z1 = -1e9,
        nOut = 0,
        nAll = 0;
      for (let i = 0, e = food.N * 3; i < e; i += 15) {
        const x = Q[i],
          y = Q[i + 1],
          z = Q[i + 2],
          far = Math.max(Math.abs(x - c[0]), Math.abs(y - c[1]), Math.abs(z - c[2]));
        if (far > 0.6) continue;
        nAll++;
        if (far > 0.27) nOut++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
      const k = Math.min(1, Math.max(0, (nOut / Math.max(1, nAll) - 0.01) / 0.02));
      if (k > 0) {
        const m = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
        c = c.map((v, i) => v + (m[i] - v) * k);
        const need = Math.min(
          0.9,
          Math.max(VSZ, 2 * Math.max(c[0] - x0, x1 - c[0], c[1] - y0, y1 - c[1], c[2] - z0, z1 - c[2]) + 0.04),
        );
        vsz = VSZ + (need - VSZ) * k;
      }
    }
    const cell = vsz / VN,
      gain = 32 * (VSZ / vsz) ** 3;
    voxO = c.map((x) => Math.floor((x - vsz / 2) / cell) * cell);
    if (fastVox) {
      const S2 = VN * VN,
        ox = voxO[0],
        oy = voxO[1],
        oz = voxO[2],
        ic = 1 / cell,
        lim = VN - 1;
      let z0 = VN,
        z1 = 0;
      voxF.fill(0, vz0 * S2, vz1 * S2);
      for (let i = 0, q = 0; i < food.N; i++, q += 3) {
        const x = (Q[q] - ox) * ic - 0.5,
          y = (Q[q + 1] - oy) * ic - 0.5,
          z = (Q[q + 2] - oz) * ic - 0.5;
        const ix = Math.floor(x),
          iy = Math.floor(y),
          iz = Math.floor(z);
        if (ix < 0 || iy < 0 || iz < 0 || ix >= lim || iy >= lim || iz >= lim) continue;
        if (iz < z0) z0 = iz;
        if (iz + 2 > z1) z1 = iz + 2;
        const fx = x - ix,
          fy = y - iy,
          fz = z - iz,
          w = weight[i],
          o = ix + VN * iy + S2 * iz,
          o2 = o + S2,
          a = w * (1 - fz),
          b = w * fz;
        voxF[o] += a * (1 - fx) * (1 - fy);
        voxF[o + 1] += a * fx * (1 - fy);
        voxF[o + VN] += a * (1 - fx) * fy;
        voxF[o + VN + 1] += a * fx * fy;
        voxF[o2] += b * (1 - fx) * (1 - fy);
        voxF[o2 + 1] += b * fx * (1 - fy);
        voxF[o2 + VN] += b * (1 - fx) * fy;
        voxF[o2 + VN + 1] += b * fx * fy;
      }
      if (z1 < z0) {
        z0 = 0;
        z1 = 0;
      }
      const u0 = vz1 > vz0 ? (z1 > z0 ? Math.min(z0, vz0) : vz0) : z0,
        u1 = Math.max(z1, vz1 > vz0 ? vz1 : 0);
      for (let i = u0 * S2, e = u1 * S2; i < e; i++) {
        const v = voxF[i] * gain;
        vox8[i] = v > 255 ? 255 : v;
      }
      if (u1 > u0)
        d.queue.writeTexture(
          { texture: voxT, origin: [0, 0, u0] },
          vox8,
          { offset: u0 * S2, bytesPerRow: VN, rowsPerImage: VN },
          [VN, VN, u1 - u0],
        );
      vz0 = z0;
      vz1 = z1;
      return;
    }
    voxF.fill(0);
    for (let i = 0; i < food.N; i++) {
      const x = (Q[i * 3] - voxO[0]) / cell - 0.5,
        y = (Q[i * 3 + 1] - voxO[1]) / cell - 0.5,
        z = (Q[i * 3 + 2] - voxO[2]) / cell - 0.5;
      const ix = Math.floor(x),
        iy = Math.floor(y),
        iz = Math.floor(z);
      if (ix < 0 || iy < 0 || iz < 0 || ix >= VN - 1 || iy >= VN - 1 || iz >= VN - 1) continue;
      const fx = x - ix,
        fy = y - iy,
        fz = z - iz,
        w = weight[i],
        o = ix + VN * (iy + VN * iz);
      voxF[o] += w * (1 - fx) * (1 - fy) * (1 - fz);
      voxF[o + 1] += w * fx * (1 - fy) * (1 - fz);
      voxF[o + VN] += w * (1 - fx) * fy * (1 - fz);
      voxF[o + VN + 1] += w * fx * fy * (1 - fz);
      const o2 = o + VN * VN;
      voxF[o2] += w * (1 - fx) * (1 - fy) * fz;
      voxF[o2 + 1] += w * fx * (1 - fy) * fz;
      voxF[o2 + VN] += w * (1 - fx) * fy * fz;
      voxF[o2 + VN + 1] += w * fx * fy * fz;
    }
    for (let i = 0; i < voxF.length; i++) vox8[i] = Math.min(255, voxF[i] * gain);
    d.queue.writeTexture({ texture: voxT }, vox8, { bytesPerRow: VN, rowsPerImage: VN }, [VN, VN, VN]);
  }
  const C0 = [B.x, B.top + 0.05, B.z],
    fw = drive.fwd,
    sd = [-fw[2], 0, fw[0]];
  const dirOf = (v) => norm([fw[0] * v[0] + sd[0] * v[2], v[1], fw[2] * v[0] + sd[2] * v[2]]);
  const rigLight = (dir, E, col, r, cone, soft) => {
    const dist = 1.6,
      dd = dirOf(dir),
      l = lum(col);
    return {
      p: add(C0, mul(dd, dist)),
      r,
      I: col.map((c) => (c / l) * E * (dist * dist + r * r)),
      d: mul(dd, -1),
      co: Math.cos(cone),
      ci: Math.cos(cone * 0.45),
      reach: 0,
      soft,
    };
  };
  const LP = packLights(
      host.L.map((l) => ({ ...l, anim: null })),
      0,
      host.look,
    ),
    scene = [];
  host.L.forEach((l, i) => {
    if (l.role === 'fire' || l.role === 'key' || l.kitchen) return;
    const o = i * 20,
      p = [LP[o], LP[o + 1], LP[o + 2]],
      dv = sub(C0, p),
      d2 = dot(dv, dv),
      dd = [LP[o + 8], LP[o + 9], LP[o + 10]],
      ty = LP[o + 7];
    let k = 1 / (d2 + LP[o + 3] ** 2);
    const cs = dot(dv, dd) / Math.sqrt(d2);
    if (ty === 1) k *= Math.max(cs, 0);
    else if (ty === 2) {
      const x = Math.min(1, Math.max(0, (cs - LP[o + 11]) / (LP[o + 19] - LP[o + 11] || 1e-4)));
      k *= x * x * (3 - 2 * x);
    }
    const rc = ty === 1 ? 0 : LP[o + 15];
    if (rc > 0) {
      const x = d2 / (rc * rc);
      k /= 1 + x * x;
    }
    const I = [LP[o + 4], LP[o + 5], LP[o + 6]].map((x) => x * (l.setK ?? 1));
    if (lum(I) * k > 0.02)
      scene.push({
        w: lum(I) * k,
        p,
        r: Math.max(0.1, LP[o + 3]),
        I,
        d: dd,
        co: ty === 2 ? LP[o + 11] : ty === 1 ? 0 : -2,
        ci: ty === 2 ? LP[o + 19] : 1,
        reach: rc,
        soft: 3,
      });
  });
  scene.sort((a, b) => b.w - a.w);
  const outside = (q, base, name) => {
    if (!q) return null;
    if (q === 0) return null;
    const p = q.pos || base.p,
      dv = sub(C0, p),
      d2 = dot(dv, dv),
      r = q.r ?? base.r,
      col = q.color || [1, 1, 1],
      l = lum(col) || 1;
    const E = q.E === undefined ? null : typeof q.E === 'number' ? col.map((c) => (c / l) * q.E) : q.E;
    const cone = q.cone ?? 0;
    return {
      name,
      p,
      r,
      I: q.I || (E ? E.map((x) => x * (d2 + r * r)) : base.I),
      d: q.dir ? norm(q.dir) : norm(dv),
      co: cone ? Math.cos(cone) : -2,
      ci: cone ? Math.cos(cone * 0.45) : -1,
      reach: q.reach ?? 0,
      soft: q.soft ?? base.soft,
      shadow: q.shadow,
    };
  };
  function lights(t) {
    const out = [];
    let ns = 0;
    const jit = (L, k) => {
      if (state.samples <= 1) return L;
      const a = halton(state.sample + 1 + k * 7, 2) * 6.283,
        r = Math.sqrt(halton(state.sample + 1 + k * 7, 3)) * L.r;
      const f = norm(sub(C0, L.p)),
        x = norm(cross(f, [0.01, 1, 0.02])),
        y = cross(f, x);
      return { ...L, p: add(L.p, add(mul(x, Math.cos(a) * r), mul(y, Math.sin(a) * r))), soft: 1.5 };
    };
    const push = (L, sh) => {
      if (out.length >= NL || lum(L.I) <= 0) return;
      if (sh && ns < maxSh) {
        L = jit(L, ns);
        L.sh = ns++;
      }
      out.push(L);
    };
    const RG = typeof O.rig === 'function' ? O.rig(t) : O.rig;
    const own = (name, L, sh) => {
      if (RG && RG[name] !== undefined) {
        const q = outside(RG[name], L, name);
        if (q) push(q, q.shadow ?? sh);
        return;
      }
      L.name = name;
      push(L, sh);
    };
    own('key', rigLight(O.keyDir, O.key, O.keyCol, O.keyR, O.keyCone, 5), true);
    own('rim', rigLight(O.rimDir, O.rim, O.rimCol, O.rimR, O.rimCone, 3), true);
    own('fill', rigLight(O.fillDir, O.fill, O.fillCol, 0.4, 0.8, 6), false);
    if (RG && RG.more)
      RG.more.forEach((q, i) =>
        push(outside(q, { p: C0, r: 0.2, I: [0, 0, 0], soft: 5 }, q.name || 'more' + i), !!q.shadow),
      );
    const M = drive.wok(t),
      pw = Math.min(1, fire.power(t));
    const FL = (fire.lights(t) || [])
      .map((f, i) => {
        const under =
          i === 0 &&
          K.fireMod &&
          pw < 0.15 &&
          Math.hypot(f.pos[0] - B.x, f.pos[2] - B.z) < 0.08 &&
          f.pos[1] < B.top + 0.06;
        if (!under)
          return f.pos[1] < B.top + (O.fireMin ?? 0.22) && O.fireMin !== 0
            ? { ...f, pos: [f.pos[0], B.top + (O.fireMin ?? 0.22), f.pos[2]], I: f.I.map((x) => x * 0.6) }
            : f;
        return {
          ...f,
          pos: [B.x, Math.min(B.top - 0.05, M[7] - 0.06), B.z],
          I: f.I.map((x) => x * (O.under ?? 0.6)),
          under: 1,
        };
      })
      .filter((f) => lum(f.I) > 0.005)
      .sort((a, b) => (a.under ? 1 : 0) - (b.under ? 1 : 0) || lum(b.I) - lum(a.I));
    (O.fireLights ? mergeFire(FL.slice(0, 7), O.fireLights) : FL.slice(0, 7)).forEach((f, i) => {
      const dist = Math.hypot(...sub(f.pos, C0));
      push(
        {
          p: f.pos,
          r: Math.max(f.under ? 0.12 : O.fireR, f.r || 0.1),
          I: f.I.map((x) => x * O.fire),
          d: [0, -1, 0],
          co: -2,
          ci: -1,
          reach: f.under ? 0.45 : (O.fireReach ?? 0),
          fire: f.under ? 2 : 1,
          soft: 6,
        },
        i === 0 && !f.under && dist > 0.18 && O.fireShadow !== 0,
      );
    });
    if (O.spill && K.fireMod && pw > 0.02) {
      const c = fire.centroid(t),
        fl = 0.9 + 0.1 * Math.sin(t * 31) * Math.sin(t * 13.7);
      push(
        {
          p: [c[0], Math.max(c[1], B.top + 0.1) + (O.spillUp ?? 0.3), c[2]],
          r: 0.3,
          I: (O.spillCol || [1, 0.48, 0.16]).map((x) => x * O.spill * pw * fl),
          d: [0, -1, 0],
          co: -2,
          ci: -1,
          reach: O.spillReach ?? 1.6,
          fire: 3,
          soft: 6,
        },
        false,
      );
    }
    const nsc = O.sceneLights ?? 3;
    if (nsc < 3 && nsc > 0 && scene.length > nsc) {
      const top = scene.slice(0, 3),
        all = top.reduce((a, s) => a + s.w, 0),
        kept = top.slice(0, nsc).reduce((a, s) => a + s.w, 0),
        g = all / (kept || 1);
      for (const s of top.slice(0, nsc)) push({ ...s, name: 'scene', I: s.I.map((x) => x * O.sceneK * g) }, false);
    } else for (const s of scene.slice(0, nsc)) push({ ...s, name: 'scene', I: s.I.map((x) => x * O.sceneK) }, false);
    if (K.rig) {
      const R =
        K.rig(t, out, {
          centre: C0,
          make: (q) => outside(q, { p: add(C0, [0, 1.6, 0]), r: 0.15, I: [0, 0, 0], soft: 5 }, q.name),
        }) || out;
      let n = 0;
      return R.filter((l) => l && lum(l.I) > 0)
        .slice(0, NL)
        .map((l) => {
          const m = { r: 0.15, d: [0, -1, 0], co: -2, ci: -1, reach: 0, soft: 5, ...l };
          const want = m.shadow ?? m.sh !== undefined;
          delete m.sh;
          if (want && n < maxSh) m.sh = n++;
          return m;
        });
    }
    return out;
  }
  const state = { sample: 0, samples: 1, key: null, live: false };
  K.lights = (t) =>
    lights(t).map((l) => ({
      name: l.name,
      fire: l.fire || 0,
      pos: l.p,
      r: l.r,
      I: l.I,
      dir: l.d,
      cone: l.co > -1 ? Math.acos(l.co) : 0,
      inner: l.co > -1 ? Math.acos(l.ci) : 0,
      reach: l.reach || 0,
      shadow: l.sh !== undefined,
    }));
  let W = 0,
    H = 0,
    RT = null,
    T = null;
  const foreign = () => !!((host.ext && host.ext.accum) || host.S.opts?.accum);
  let livePost = null;
  if (split && ALT && ALT.ok) foodfxWiden(host, K);
  if (O.livePost !== 0 && food.motion)
    try {
      livePost = await makeLivePost(host, K, {
        fb,
        FR,
        LF,
        lin,
        mesh: K.velGeo ? velMesh(G, 0, K.nHard ?? K.nCast, 0.012, K.velGeo) : velMesh(G, 0, K.nCast),
      });
    } catch (e) {
      console.error('kitchen live finish:', e);
    }
  const liveOn = (F, cam) =>
    !!livePost &&
    state.samples === 1 &&
    !(cam.samples > 1) &&
    !(F && F.solo) &&
    !O.stockFinish &&
    O.livePost !== 0 &&
    !foreign() &&
    !!(RT && RT.tex);
  function drawVolume(e, t, cam, F) {
    if (O.bgFall !== undefined && O.bgFall < 1) {
      const fd = Math.hypot(...sub(C0, cam.position));
      const pw = Math.min(1, fire.power(t)) * (O.bgFire ?? 0.6),
        tn = (O.bgTint || [0.9, 0.97, 1.1]).map((v, i) => v * (1 + pw * [1.6, 0.8, 0.3][i]));
      d.queue.writeBuffer(
        fallB,
        0,
        new Float32Array([fd + (O.bgFrom ?? 0.6), O.bgRange ?? 2.5, O.bgFall, 0, ...tn, 0]),
      );
      const p = e.beginRenderPass({ colorAttachments: [{ view: RT.comp, loadOp: 'load', storeOp: 'store' }] });
      p.setPipeline(pFall);
      p.setBindGroup(0, T.gFall);
      p.draw(3);
      p.end();
    }
    if (!fgpu || O.noFire) return;
    fireLook();
    const b = basis(cam),
      th = Math.tan(cam.fovY / 2),
      sf = cam.shift || [0, 0],
      fw = b.f;
    const sk = typeof O.smokeKey === 'function' ? O.smokeKey(t) : O.smokeKey,
      sa = typeof O.smokeAmb === 'function' ? O.smokeAmb(t) : O.smokeAmb;
    let key = sk && sk.pos ? sk : state.key ? { pos: state.key.p, I: state.key.I.map((x) => x * (sk ?? 1)) } : null,
      ambient = sa || O.amb;
    if (K.smokeLight) {
      const q = K.smokeLight(t, { ambient, key }) || {};
      ambient = q.ambient || ambient;
      if (q.key !== undefined) key = q.key;
    }
    fgpu.draw(e, {
      t,
      w: W,
      h: H,
      vp: viewProj(cam, W / H),
      eye: [...cam.position],
      f: fw,
      r: b.r,
      u: b.u,
      tanHalf: Math.tan(cam.fovY / 2),
      aspect: W / H,
      color: RT.comp,
      depth: RT.dep,
      sample: state.sample,
      samples: state.samples,
      ambient,
      key,
      gain: O.fireGain,
      ladle: ladleClear(t),
    });
  }
  const FFX = await foodfxMake(host, K, { G, L0, L1, g0, ub, vb, fb, ib, FR, U, split, aoHalf, ALT });
  const LFX = await lodfoodMake(host, K, { G, L0, L1, g0, ub, vb, fb, ib, FR, U, split, aoHalf, ALT }, FFX);
  if (foodLater && !(FFX && FFX.live())) pFood = await d.createRenderPipelineAsync(foodDesc());
  if (GI)
    GI.kitchenCtx = {
      d,
      G,
      K,
      L0,
      L1,
      g0,
      ub,
      vb,
      fb,
      ib,
      FR,
      U,
      UO,
      split,
      ALT,
      FFX,
      LFX,
      fgpu,
      pPre,
      pAO,
      lights,
      update,
      voxT,
      shT,
      envV,
      state,
      T: () => T,
      rt: () => RT,
      size: () => [W, H],
      O: () => O,
      pre: null,
    };
  let __svK = null,
    __svEarly = false;
  const pass = {
    name: 'kitchen',
    state,
    __svAhead(e, t, cam, F) {
      __svK = null;
      if (!RT || !T || RT !== F.RT || state.samples > 1 || state.capturing) return false;
      __svEarly = true;
      try {
        pass.opaque(e, t, cam, F);
      } finally {
        __svEarly = false;
      }
      return !!__svK;
    },
    shLens: livePost && livePost.shLens,
    O: K.O,
    info: { nv: G.nv, tris: G.ni / 3, castTris: cast ? (cast.n + cast.fn) / 3 : K.nCast / 3 },
    resize(w, h, rt) {
      W = w;
      H = h;
      RT = rt;
      if (T) T.own.forEach((t) => t.destroy());
      const ao = d.createTexture({
          size: aoHalf ? [Math.ceil(w / 2), Math.ceil(h / 2)] : [w, h],
          format: 'r8unorm',
          usage: 20,
        }),
        acc = needAcc ? d.createTexture({ size: [w, h], format: HDR, usage: 20 }) : null;
      T = { own: acc ? [ao, acc] : [ao], ao: ao.createView(), acc: acc && acc.createView() };
      T.g1 = grp(L1, [...fixed, T.ao, xT]);
      T.gA = grp(LA, [aoB, rt.dep]);
      T.gFall = grp(LA, [fallB, rt.dep]);
      T.gAcc = grp(LF, [rt.comp, accB, dummy, lin]);
      T.gFin = grp(LF, [rt.dof, finB, rt.up[0], lin]);
      if (livePost) livePost.resize(w, h, rt);
      if (fgpu && fgpu.resize) fgpu.resize(w, h);
    },
    opaque(e, t, cam, F) {
      if (__svK) {
        const r = __svK;
        __svK = null;
        if (r.F === F) {
          r.run();
          return;
        }
      }
      use(cam);
      if (F && state.samples === 1 && F.samples > 1) state.sample = F.sample;
      if (probe) probe.capture(e, [B.x, B.top + 0.3, B.z], host.FU);
      update(t);
      const L = lights(t),
        M = drive.wok(t);
      state.key = L[0];
      U.fill(0);
      U.set(viewProj(cam, W / H), 0);
      U.set([...cam.position, t, W, H, state.sample, L.length], 16);
      const fc = food.centre(t),
        sc = [C0[0] * 0.6 + fc[0] * 0.4, C0[1] + 0.08, C0[2] * 0.6 + fc[2] * 0.4];
      L.forEach((l, i) => {
        U.set(
          [...l.p, l.r, ...l.I, l.sh === undefined ? 0 : l.sh + 1, ...l.d, l.co, l.ci, l.reach, l.fire || 0, l.soft],
          UO + i * 16,
        );
        if (l.sh !== undefined) {
          const dv = sub(sc, l.p),
            dist = Math.hypot(...dv),
            R = l.fire ? 0.7 : (O.shR ?? 0.75),
            fov = Math.min(2.6, 2 * Math.atan(R / dist));
          const S = lookM(l.p, norm(dv), fov, Math.max(0.03, dist - 1.2), dist + 2);
          U.set(S, 24 + l.sh * 16);
          d.queue.writeBuffer(shB[l.sh], 0, S);
        }
      });
      let o = 24 + 16 * NSH;
      for (let c = 0; c < 3; c++)
        U.set([M[c], M[4 + c], M[8 + c], -(M[c] * M[3] + M[4 + c] * M[7] + M[8 + c] * M[11])], o + c * 4);
      o += 12;
      U.set(
        [
          ...voxO,
          1 / vsz,
          O.voxD / 32,
          Math.min(1, fire.power(t)) * (O.spill ? 1 : 0),
          Math.min(1, fire.power(t)) * (O.duck ?? 0),
          O.ladleSheen ?? 0.6,
          ...((O.rig && O.rig.amb) || K.amb || O.amb),
          O.env,
          ...((O.rig && O.rig.amb2) || K.amb2 || O.amb2),
          O.trim,
          B.x,
          B.top,
          B.z,
          O.glow * (0.7 + 0.5 * Math.min(1, fire.power(t))),
          O.sauce,
          O.char,
          O.coatRough,
          O.envAmb,
          O.coat,
          O.oil,
          O.wokBump,
          O.cards,
          O.ssao,
          O.voxAO,
          O.voxSh,
          O.trans,
          O.debug,
          O.aoDirect,
          O.fireCap,
          state.samples > 1 ? O.saa / Math.sqrt(state.samples) : O.saa,
          ...O.tint,
          O.fsat,
          O.wrap,
          O.vary,
          O.fbump,
          O.spec,
          O.wokK,
          O.metalK,
          O.rangeK,
          O.fireSpec,
          ...O.envTint,
          O.widen,
          O.patchy,
          O.darken,
          O.lobe2,
          O.bleed,
          O.vsat,
          O.grime ?? 0,
          O.crisp ?? 0.6,
          O.pool ?? 0,
          O.residue ?? 1,
          O.sheen ?? 1,
          O.brown ?? 1,
          O.glint ?? 0,
          O.spillIn ?? 0.3,
          O.bubbles ?? 1,
          O.fbounce ?? 0,
          O.spillK ?? 1,
          O.bed ?? 1,
          O.wetFilm ?? 1,
          O.wetSky ?? 1,
          O.wetK ?? 1,
          O.foodSky ?? 0,
          O.wetReach ?? 0,
          O.patina ?? 0,
          O.gloss ?? 0,
          ...knobs(O.steelK, STEEL_KNOBS),
          ...knobs(O.foodK, FOOD_KNOBS),
          ...knobs(O.natK, NAT_KNOBS),
        ],
        o,
      );
      d.queue.writeBuffer(ub, 0, U);
      if (ALT) ALT.frame(t, cam, L, O);
      if (LFX) LFX.select(e, t, cam, W, H, L, O);
      d.queue.writeBuffer(
        aoB,
        0,
        new Float32Array([Math.tan(cam.fovY / 2), W / H, W, H, O.aoR, O.aoK, state.sample, 0]),
      );
      for (const l of L)
        if (l.sh !== undefined) {
          const p = e.beginRenderPass({
            colorAttachments: [],
            depthStencilAttachment: {
              view: shV[l.sh],
              depthClearValue: 1,
              depthLoadOp: 'clear',
              depthStoreOp: 'store',
            },
          });
          p.setPipeline(pSh);
          p.setBindGroup(0, g0);
          p.setBindGroup(1, gSh[l.sh]);
          if (cast) {
            p.setIndexBuffer(cast.ib, 'uint32');
            p.drawIndexed(cast.n);
            p.setBindGroup(0, cast.g);
            p.setIndexBuffer(cast.fib, 'uint32');
            p.drawIndexed(cast.fn);
          } else {
            p.setIndexBuffer(ib, 'uint32');
            p.drawIndexed(K.nCast);
          }
          if (LFX) LFX.shadow(p, l.sh);
          p.end();
        }
      const n = K.nCast;
      let p = e.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view: RT.dep, depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      p.setPipeline(pPre);
      p.setBindGroup(0, g0);
      p.setIndexBuffer(ib, 'uint32');
      if (FFX && FFX.live()) {
        if (LFX && LFX.hard()) {
          LFX.pre(p);
          p.setPipeline(pPre);
          p.setBindGroup(0, g0);
          p.setIndexBuffer(ib, 'uint32');
        } else p.drawIndexed(split.split);
        FFX.pre(p, t, cam, L, O);
      } else {
        p.drawIndexed(n);
      }
      p.end();
      if (GI) GI.each('kitchenPre', e, t, cam, F, GI.kitchenCtx);
      const __svRest = () => {
        p = e.beginRenderPass({
          colorAttachments: [
            { view: T.ao, loadOp: GI && GI.noAO ? 'load' : 'clear', storeOp: 'store', clearValue: [1, 1, 1, 1] },
          ],
        });
        if (!(GI && GI.noAO)) {
          p.setPipeline(pAO);
          p.setBindGroup(0, T.gA);
          p.draw(3);
        }
        p.end();
        p = e.beginRenderPass({
          colorAttachments: [{ view: RT.col, loadOp: 'load', storeOp: 'store' }],
          depthStencilAttachment: { view: RT.dep, depthReadOnly: true },
        });
        p.setPipeline(pSu);
        p.setBindGroup(0, g0);
        p.setBindGroup(1, T.g1);
        p.setIndexBuffer(ib, 'uint32');
        if (split) {
          if (LFX && LFX.hard()) {
            LFX.draw(p, T.g1);
            p.setPipeline(pSu);
            p.setBindGroup(0, g0);
            p.setBindGroup(1, T.g1);
            p.setIndexBuffer(ib, 'uint32');
          } else p.drawIndexed(split.split);
          if (FFX && FFX.live()) FFX.draw(p, t, cam, L, O, T.g1);
          else {
            p.setPipeline((pFood ||= d.createRenderPipeline(foodDesc())));
            p.drawIndexed(K.nCast - split.split, 1, split.split);
          }
        } else p.drawIndexed(n);
        p.end();
      };
      if (__svEarly) __svK = { F, run: __svRest };
      else __svRest();
    },
    volume(e, t, cam, F) {
      use(cam);
      state.live = liveOn(F, cam);
      drawVolume(e, t, cam, F);
      if (state.live) livePost.prep(e, t, cam, O, F);
    },
    velocity(e, t, cam, F) {
      if (state.live && O.liveBlur !== 0) livePost.velocity(e, t, cam, F, O);
    },
    final(e, t, cam, F) {
      if (!state.finishing) {
        if (state.live && state.samples === 1 && !state.capturing) {
          use(cam);
          livePost.final(e, t, cam, F, O);
        }
        state.live = false;
        return;
      }
      const p = e.beginRenderPass({
        colorAttachments: [{ view: F.color, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
      });
      p.setPipeline(pFin);
      p.setBindGroup(0, T.gFin);
      p.draw(3);
      p.end();
    },
    async capture(t, cam, api) {
      // streamed data this frame needs
      if (food.ready) await food.ready;
      for (const f of [fire, fgpu]) {
        if (!f) continue;
        try {
          if (typeof f.readyAt === 'function') await f.readyAt(t);
          else if (f.ready) await (typeof f.ready === 'function' ? f.ready(t) : f.ready);
        } catch (e) {
          console.warn('kitchen fire not ready:', e);
        }
      }
      use(cam);
      if (foreign()) return api.next(t, cam);
      // the live level captures exactly what live drawing shows
      if (O.oneSample) return api.next(t, cam);
      const n = Math.max(1, Math.round(cam.samples ?? O.samples));
      if (n <= 1 && livePost && O.livePost !== 0 && !O.stockFinish) return api.next(t, cam);
      if (n <= 1 && !O.ownFinish) return api.next(t, cam);
      if (!T.acc) {
        const acc = d.createTexture({ size: [W, H], format: HDR, usage: 20 });
        T.own.push(acc);
        T.acc = acc.createView();
      }
      const lens = cam.lens || {},
        ap = lens.aperture ?? O.aperture,
        sh = lens.shutter ?? O.shutter,
        fd = cam.focusDistance || Math.hypot(...sub(cam.target, cam.position));
      const b = basis(cam),
        th = Math.tan(cam.fovY / 2),
        asp = W / H,
        path = cam.path;
      // gaps between aperture samples are closed by a small residual blur sized to their spacing
      const gap = n > 1 ? ((ap / (host.look.aperture || 0.0028)) * (O.fillGap ?? 1.1)) / Math.sqrt(n) : 0;
      d.queue.writeBuffer(
        accB,
        0,
        new Float32Array([
          1 / n,
          gap,
          (O.over ?? 0) * Math.min(1, fire.power(t) * 2),
          O.overAt ?? 0.5,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
          0,
        ]),
      );
      state.samples = n;
      state.shutter = sh;
      try {
        for (let i = 0; i < n; i++) {
          state.sample = i;
          const ts = Math.max(0, t + (n > 1 ? ((i + halton(i + 1, 5)) / n - 0.5) * sh : 0));
          const c = path ? path(ts) : cam,
            bb = path ? basis(c) : b,
            f2 = c.focusDistance || fd;
          // lens sample on a disc, decorrelated from time
          const k = (i * 7 + 3) % n,
            rr = n > 1 ? Math.sqrt((k + 0.5) / n) * ap : 0,
            an = k * 2.39996,
            lx = Math.cos(an) * rr,
            ly = Math.sin(an) * rr * (lens.squeeze || 1);
          const off = add(mul(bb.r, lx), mul(bb.u, ly));
          const jx = n > 1 ? ((halton(i + 1, 2) - 0.5) * 2) / W : 0,
            jy = n > 1 ? ((halton(i + 1, 3) - 0.5) * 2) / H : 0;
          api.draw(ts, {
            ...c,
            sample: i,
            samples: n,
            position: add(c.position, off),
            target: add(c.target, off),
            shift: [jx + lx / f2 / (th * asp), jy + ly / f2 / th],
          });
          const e = d.createCommandEncoder(),
            p = e.beginRenderPass({
              colorAttachments: [
                { view: T.acc, loadOp: i ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] },
              ],
            });
          p.setPipeline(pAcc);
          p.setBindGroup(0, T.gAcc);
          p.draw(3);
          p.end();
          d.queue.submit([e.finish()]);
          if (i % 8 === 7) await api.sync();
        }
      } finally {
        state.samples = 1;
        state.sample = 0;
        if (host.ext) {
          host.ext.sample = 0;
          host.ext.samples = 1;
        }
      }
      const lk = host.look;
      d.queue.writeBuffer(
        finB,
        0,
        new Float32Array([
          O.hot ?? 0.7,
          exposureAt(lk, t) * O.exposure * (lens.exposure ?? 1),
          lk.bloom * O.bloom,
          lens.vignette ?? lk.vignette,
          lk.sat * O.sat,
          O.grain,
          Math.round(t * 1000) % 100000,
          lens.fringe ?? O.fringe,
          ...O.wb,
          O.contrast,
          (O.glare ?? 0) * Math.min(1, fire.power(t) * 2),
          O.clip ?? 0,
          0,
          0,
        ]),
      );
      state.finishing = O.stockFinish ? false : true;
      let out;
      state.capturing = true;
      try {
        out = api.finish(T.acc, { t, cam, dof: gap > 0 });
      } finally {
        state.finishing = false;
        state.capturing = false;
        state.live = false;
      }
      return api.read(out);
    },
  };
  Object.defineProperty(pass, 'still', { value: (t) => !state.live || O.liveBlur === 0 || livePost.still(t) });
  return pass;
}
