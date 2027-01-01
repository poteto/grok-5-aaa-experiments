import { buildSea as buildSpectrum, DEFAULT_SEA2 as DEFAULT_SEA, createSea } from './sea.js';
import { EXTS } from './ext/list.js';
import { cpipe } from './fft.js';
const createWaves = (device, spec, ang, nv, n) => createSea(device, spec, nv, n);
import { bakeField } from './field.js';
import { bakeLUT, LUT_N, SIG_MAX } from './lut.js';
import { NOISE, MIP1, NOISE_N } from './noise.js';
import { RING, buildRings, placeRings, reliefMask, selectBlocks } from './rings.js';
import { createSight } from './sight.js';
import { leanSea } from './lean.js';
import { KNOBS, KNOB_NAMES, KNOB_VEC4, surfaceCode, usedKnobs, WET, WET_PLANE } from './shader.js';

export const slot = 'water';
export const liveSun = true;
const BASE_PARAMS = {
  chop: { value: 1, min: 0.3, max: 2, label: 'Wave strength' },
  brightness: { value: 1, min: 0.4, max: 2, label: 'Reflection brightness' },
  saturation: { value: 1, min: 0.4, max: 1.6, label: 'Reflection saturation' },
  tint: [1, 1, 1],
  contrast: { value: 1, min: 0.3, max: 2, label: 'Wave contrast' },
  relief: { value: 1, min: 0, max: 2, label: 'Wave relief' },
  clarity: { value: 1, min: 0.3, max: 3, label: 'Water clarity' },
  reflections: { value: 1, min: 0, max: 1, label: 'Shore reflections' },
  glitter: { value: 1, min: 0, max: 3, label: 'Sun glitter' },
  gusts: { value: 1, min: 0, max: 3, label: 'Gust patches' },
};
export const params = Object.assign(BASE_PARAMS, ...EXTS.map((e) => e.params || {}));

const SEA = Object.assign(
  { chopK: 1, leanK: 1, crestK: 1, windTurn: 0, timeScale: 1, ride: 0.15, env: 0.1, field: 1024, fast: 1 },
  ...EXTS.map((e) => e.options || {}),
);

const F32 = new Float32Array(1),
  U32 = new Uint32Array(F32.buffer);
function half(a) {
  const o = new Uint16Array(a.length);
  for (let i = 0; i < a.length; i++) {
    F32[0] = a[i];
    const x = U32[0],
      s = (x >>> 16) & 0x8000,
      e = ((x >>> 23) & 0xff) - 112;
    let m = x & 0x7fffff;
    if (e <= 0) {
      if (e < -10) {
        o[i] = s;
        continue;
      }
      m = (m | 0x800000) >> (1 - e);
      o[i] = s | ((m + 0x1000) >> 13);
    } else o[i] = e >= 31 ? s | 0x7bff : s + ((e << 10) + ((m + 0x1000) >> 13));
  }
  return o;
}

function unhalf(h) {
  const e = (h >> 10) & 31,
    m = h & 1023,
    v = e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24;
  return h & 0x8000 ? -v : v;
}

async function measure(device, tex, size) {
  const mip = Math.max(0, Math.log2(size) - 8),
    n = size >> mip;
  const row = Math.max(256, n * 8),
    b = device.createBuffer({ size: row * n, usage: 1 | 8 });
  const e = device.createCommandEncoder();
  e.copyTextureToBuffer({ texture: tex, mipLevel: mip }, { buffer: b, bytesPerRow: row }, [n, n]);
  device.queue.submit([e.finish()]);
  await b.mapAsync(1);
  const d = new Uint16Array(b.getMappedRange());
  let h = 0,
    h2 = 0,
    m = 0;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = (j * row) / 2 + i * 4,
        v = unhalf(d[k]);
      h += v;
      h2 += v * v;
      m += unhalf(d[k + 3]);
    }
  b.destroy();
  const c = n * n;
  return { sd: Math.sqrt(Math.max(h2 / c - (h / c) ** 2, 1e-12)), mss: m / c };
}

export async function init(ctx) {
  const { device, layout: L } = ctx;
  const seed = (ctx.seed ?? 1) | 0;
  const wd = ctx.wind.dir,
    windAng = Math.atan2(wd[1], wd[0]);
  const U0 = Math.min(9, Math.max(3, ctx.wind.speed || 5.5));
  const base = { ...KNOBS, ...DEFAULT_SEA, ...SEA, U: U0, ...(ctx.options?.water || {}) };
  if (base.fxOn <= 0 && ctx.options?.water?.tame === undefined) base.tame = 0;
  for (const e of EXTS)
    if (e.place)
      for (const [k, v] of Object.entries(e.place(L))) if (ctx.options?.water?.[k] === undefined) base[k] = v;
  if (!ctx.isStandin('terrain') && ctx.options?.water?.wet === undefined) base.wet = KNOBS.wet * 0.5;
  // fixed places taken from the layout
  const v3 = L.views?.v3;
  if (v3 && ctx.options?.water?.rgOn === undefined) {
    const dx = v3.target[0] - v3.position[0],
      dz = v3.target[2] - v3.position[2],
      l = Math.hypot(dx, dz) || 1;
    Object.assign(base, { rgOn: 1, rgX: v3.position[0], rgZ: v3.position[2], rgDX: dx / l, rgDZ: dz / l });
  }
  const lh = (L.buildings || []).find((b) => b.kind === 'lighthouse');
  if (lh) Object.assign(base, { lhOn: 1, lhX: lh.x, lhZ: lh.z });
  const K = { ...base };
  const seaKeys = Object.keys(DEFAULT_SEA).concat(['windTurn']);
  const mkSpec = () => buildSpectrum(K, windAng + K.windTurn, seed);
  let spec = mkSpec();
  const owned = [];
  const tex = (d) => {
    const t = device.createTexture(d);
    owned.push(t);
    return t;
  };
  const up = (data, w, h, layers = 1) => {
    const t = tex({ size: [w, h, layers], format: 'rgba16float', usage: 6 });
    device.queue.writeTexture({ texture: t }, half(data), { bytesPerRow: w * 8, rowsPerImage: h }, [w, h, layers]);
    return t;
  };
  const T = ctx.terrain;
  const fld = bakeField({ ...L, height: (x, z) => T.height(x, z), cover: (x, z) => T.cover(x, z) }, wd, 512);
  const fldT = up(fld.data, fld.N, fld.N);
  const S = fld.S,
    hz = new Float32Array(S * S * 16);
  for (let k = 0; k < S * S; k++)
    for (let q = 0; q < 8; q++) {
      hz[((q >> 2) * S * S + k) * 4 + (q & 3)] = fld.hz[k * 8 + q];
      hz[((2 + (q >> 2)) * S * S + k) * 4 + (q & 3)] = fld.hd[k * 8 + q];
    }
  const hzT = up(hz, S, S, 4);
  const lutD = bakeLUT(),
    lutT = up(lutD, LUT_N, LUT_N, 2);
  const lutAt = (mu, sig) => {
    const x = Math.sqrt(mu) * (LUT_N - 1),
      y = Math.min(1, sig / SIG_MAX) ** (2 / 3) * (LUT_N - 1),
      i = Math.min(LUT_N - 2, x | 0),
      j = Math.min(LUT_N - 2, y | 0),
      u = x - i,
      v = y - j,
      g = (a, b) => lutD[(b * LUT_N + a) * 4];
    return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
  };
  const nm = 10,
    nzT = tex({ size: [NOISE_N, NOISE_N], format: 'rgba16float', mipLevelCount: nm, usage: 12 });
  {
    const v = (m) => nzT.createView({ baseMipLevel: m, mipLevelCount: 1 });
    const A = cpipe(device, NOISE, 'w.noise'),
      B = cpipe(device, MIP1, 'w.mip');
    const e = device.createCommandEncoder(),
      p = e.beginComputePass();
    p.setPipeline(A.pipe);
    p.setBindGroup(0, A.group([v(0)]));
    p.dispatchWorkgroups(NOISE_N / 8, NOISE_N / 8);
    p.setPipeline(B.pipe);
    for (let m = 1; m < nm; m++) {
      const s = Math.ceil((NOISE_N >> m) / 8);
      p.setBindGroup(0, B.group([v(m - 1), v(m)]));
      p.dispatchWorkgroups(s, s);
    }
    p.end();
    device.queue.submit([e.finish()]);
  }
  const wsrc = EXTS.find((e) => e.createWaves);
  const waves = wsrc
    ? await wsrc.createWaves(ctx, {
        spec,
        windAng: windAng + K.windTurn,
        noiseView: nzT.createView(),
        K,
        seed,
        fld,
        createWaves,
        cpipe,
      })
    : createWaves(device, spec, windAng + K.windTurn, nzT.createView(), K.field);
  if (waves.spec) spec = waves.spec;
  const wopt = () => ({ chopK: K.chopK, leanK: K.leanK, crestK: K.crestK, mod: K.ride, env: K.env });
  let meas = null;
  const calibrate = async () => {
    const e = device.createCommandEncoder();
    waves.update(e, 37, wopt());
    device.queue.submit([e.finish()]);
    const [c, fn] = await Promise.all([
      measure(device, waves.comp, waves.CN),
      measure(device, waves.fine, waves.FN || 256),
    ]);
    meas = { c, f: fn };
  };
  // measured once for the shipped sea, so loading waits on no readback
  const known = {
    seed: 1,
    U: 5.5,
    wind: [0.8, -0.6],
    c: { sd: 0.024368, mss: 0.034105 },
    f: { sd: 0.0014, mss: 0.006033 },
  };
  if (base.tame === 0 && ctx.options?.water?.tame === undefined) known.c = { sd: 0.026271, mss: 0.037436 };
  if (waves.meas) meas = waves.meas;
  else if (
    !wsrc &&
    !ctx.options?.waterDev &&
    seed === known.seed &&
    Math.abs(U0 - known.U) < 1e-3 &&
    Math.hypot(wd[0] - known.wind[0], wd[1] - known.wind[1]) < 1e-2 &&
    !seaKeys
      .concat(['chopK', 'leanK', 'crestK', 'ride', 'env', 'field'])
      .some((k) => k !== 'U' && ctx.options?.water?.[k] !== undefined)
  )
    meas = { c: known.c, f: known.f };
  else await calibrate();
  const mesh = buildRings();
  const buf = (d, usage) => {
    const b = device.createBuffer({ size: d.byteLength, usage: usage | 8 });
    device.queue.writeBuffer(b, 0, d);
    owned.push(b);
    return b;
  };
  const vb = buf(mesh.verts, 32),
    ib = buf(mesh.indices, 16);
  const HEAD = 36,
    KO = HEAD + RING.levels * 4;
  const U = new Float32Array(KO + KNOB_VEC4 * 4);
  const ub = buf(U, 64);
  const lin = { magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' };
  const rep = device.createSampler({ ...lin, addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 8 });
  const clp = device.createSampler(lin);
  const tx = (binding, texture = {}) => ({ binding, visibility: 3, texture });
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 3, buffer: {} },
      { binding: 1, visibility: 3, sampler: {} },
      { binding: 2, visibility: 3, sampler: {} },
      tx(3),
      tx(4),
      tx(5),
      tx(6, { viewDimension: '2d-array' }),
      tx(7),
      tx(8, { viewDimension: '2d-array' }),
    ],
  });
  const bg = device.createBindGroup({
    layout: bgl,
    entries: [
      [0, { buffer: ub }],
      [1, rep],
      [2, clp],
      [3, waves.compView],
      [4, waves.fineView],
      [5, fldT.createView()],
      [6, hzT.createView({ dimension: '2d-array' })],
      [7, nzT.createView()],
      [8, lutT.createView({ dimension: '2d-array' })],
    ].map(([binding, resource]) => ({ binding, resource })),
  });
  const rspec = Object.assign({ scale: 0.5, mips: 5 }, ...EXTS.map((e) => e.reflection || {}));
  const refl = ctx.options?.water?.mirror === false ? null : ctx.requestReflection(rspec);
  const layouts = [bgl],
    groups = [bg],
    exts = [];
  // each extension owns a fixed bind group: far @group(2), shore @group(3)
  for (const e of EXTS) {
    const x =
      (e.init &&
        (await e.init(ctx, {
          K,
          fld,
          fldT,
          hzT,
          nzT,
          lutT,
          waves,
          spec,
          refl,
          windAng,
          seed,
          group: layouts.length,
          half,
          cpipe,
          rep,
          clp,
        }))) ||
      {};
    const l = x.layout || device.createBindGroupLayout({ entries: [] });
    layouts.push(l);
    groups.push(x.bindGroup || device.createBindGroup({ layout: l, entries: [] }));
    exts.push(x);
  }
  const fast = !!base.fast;
  let pick = [],
    lvl0 = 0,
    nList = 0;
  const list = new Uint32Array(RING.levels * 128 * 3);
  const wet = ctx.addDraw({
    label: 'wet',
    code: WET,
    pass: 'water',
    order: -10,
    layouts,
    bindGroups: groups,
    depthWrite: false,
    depthCompare: WET_PLANE ? 'less-equal' : 'always',
    reflect: false,
    shadow: false,
    draw: (p) => p.draw(WET_PLANE ? 6 : 3),
  });
  const fillSpec = () => {
    const [b0, , b2] = spec.bands;
    U.set([meas.c.sd * 4, spec.tp, spec.len, meas.c.sd], 12);
    U.set([1 / b0.size, meas.c.mss, waves.CN, meas.c.sd], 24);
    U.set([Math.cos(b2.turn), Math.sin(b2.turn), 1 / b2.size, meas.f.mss, meas.f.sd, 0, 0, 0], 28);
  };
  U.set([wd[0], wd[1], U0, 0], 8);
  U.set([fld.x0, fld.z0, 1 / fld.ext, fld.ext], 16);
  fillSpec();
  const derive = (K, P) => {
    const g = (k) => P[k] ?? 1,
      tint = P.tint || [1, 1, 1];
    Object.assign(K, base);
    for (const k of ['a0', 'a2']) K[k] = base[k] * g('chop');
    K.gain = base.gain * g('brightness');
    K.sat = base.sat * g('saturation');
    K.tintR = base.tintR * tint[0];
    K.tintG = base.tintG * tint[1];
    K.tintB = base.tintB * tint[2];
    K.detail = base.detail * g('contrast');
    K.relief = base.relief * g('relief');
    K.kdK = base.kdK / Math.max(g('clarity'), 0.05);
    K.refl = base.refl * g('reflections');
    K.glint = base.glint * g('glitter');
    K.gust = base.gust * g('gusts');
    for (const x of exts) x.apply?.(K, base, P);
  };
  let moves = null,
    movesKey = '',
    retune = null;
  // Coarse mesh blocks and resting waves assume the relief and passes known here; other extensions opt in with `rests`.
  const restOk = EXTS.every((e) => e.rests || (!e.init && !e.hooks?.vertex && !e.createWaves));
  const apply = () => {
    derive(K, ctx.params);
    KNOB_NAMES.forEach((n, i) => {
      U[KO + i] = K[n];
    });
    wet.enabled = K.wet > 0;
    if (fast && restOk) {
      const key = K.lhOn > 0 ? K.lhX + ',' + K.lhZ : '';
      if (!moves || key !== movesKey) {
        movesKey = key;
        moves = reliefMask(fld, 16, K.lhOn > 0 ? [[K.lhX, K.lhZ, 18]] : []);
      }
    }
    return retune?.();
  };
  apply();
  const defaults = { ...base };
  // Knobs that no live control reaches are compiled into the surface shader. Values set through options stay
  // uniforms, and tuning a compiled knob later swaps in a build that reads every knob from uniforms.
  const fixed = {};
  if (fast) {
    const live = new Set(['rgOn', 'rgX', 'rgZ', 'rgDX', 'rgDZ', 'lhOn', 'lhX', 'lhZ', 'wet']);
    for (const s of [0.37, 1.61]) {
      const P = {},
        probe = {};
      for (const k in params) P[k] = Array.isArray(params[k]) ? params[k].map(() => s) : s;
      derive(probe, P);
      for (const n of KNOB_NAMES) if (probe[n] !== base[n]) live.add(n);
    }
    for (const n of usedKnobs())
      if (!live.has(n) && base[n] === KNOBS[n] && Number.isFinite(base[n])) fixed[n] = base[n];
  }
  const fixedNames = Object.keys(fixed),
    region = !fast || K.rgOn > 0;
  const desc = {
    pass: 'water',
    layouts,
    reflect: false,
    shadow: false,
    cull: 'none',
    buffers: [{ arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] }],
  };
  const plain = () => ctx.pipeline({ ...desc, label: 'sea-plain', code: surfaceCode() });
  let loose = null,
    looseReady = false;
  const code = fast ? leanSea(surfaceCode({ fixed, region, early: true })) : surfaceCode();
  const sea = ctx.addDraw({
    ...desc,
    label: 'sea',
    code,
    bindGroups: groups,
    draw(p) {
      p.setVertexBuffer(0, vb);
      p.setIndexBuffer(ib, 'uint32');
      for (let k = 0; k < nList; k += 3) p.drawIndexed(list[k + 1], 1, list[k], 0, list[k + 2]);
    },
  });
  if (fast)
    retune = () => {
      if (!loose && ((!region && K.rgOn > 0) || fixedNames.some((n) => K[n] !== fixed[n]))) {
        loose = Promise.all([sea.ready, plain()]).then(([, r]) => {
          sea.pipeline = r.pipeline;
          sea.variant = r.variant;
          sea.debugPipe = undefined;
          looseReady = true;
        });
      }
      return loose && !looseReady ? loose : undefined;
    };
  const rise = Math.max(K.srLift || 0, K.skLift || 0, (K.srRun || 0) * 2.5, meas.c.sd * 4 * 0.45 * K.lap);
  const sight = fast && restOk ? createSight(fld, T, rise) : null;
  let primed = false;
  const api = {
    onParam: () => {
      apply();
    },
    tune(o) {
      let dirty = false,
        recal = false;
      for (const k in o) {
        if (['chopK', 'leanK', 'crestK', 'ride', 'env'].includes(k) && base[k] !== o[k]) recal = true;
        if (seaKeys.includes(k) && JSON.stringify(base[k]) !== JSON.stringify(o[k])) dirty = true;
        base[k] = o[k];
      }
      const wait = apply();
      if (dirty) {
        if (wsrc) waves.setSpec?.(K);
        else {
          spec = mkSpec();
          waves.setSpec(spec);
        }
      }
      for (const x of exts) x.tune?.(K);
      if (dirty || recal) {
        const r = calibrate().then(fillSpec);
        return wait ? Promise.all([r, wait]).then(() => {}) : r;
      }
      if (wait) return wait;
    },
    prepare: () => (loose && !looseReady ? loose : undefined),
    defaults,
    extras: { shore: exts.find((x) => x.lent)?.lent || null },
    update(f, enc) {
      const t = f.t * K.timeScale + 100;
      // Where land hides all water, wave generation and the shore passes rest. The draws and the reflection pass
      // stay as they are: the host and other parts behave differently without them.
      const seen = !sight || sight.seen(f);
      if (seen || !primed) {
        waves.update(enc, t, wopt());
        primed = true;
      }
      const c = f.camPos,
        fw = f.camFwd;
      // the planar reflection only matters from low viewpoints
      const eye = (f.lodEye || c)[1];
      const useM = !!refl && K.refl > 0 && eye < 250;
      if (refl) refl.enabled = useM;
      wet.enabled = K.wet > 0 && eye < 400;
      const fl = Math.hypot(fw[0], fw[2]) || 1,
        hgt = Math.max(c[1], 0.5);
      lvl0 = Math.max(0, Math.min(6, Math.floor(Math.log2(Math.max(eye, 0.5) / 6))));
      const ahead = Math.min(hgt * 1.5, 20) * Math.min(1, fl * 1.2);
      const cx = c[0] + (fw[0] / fl) * ahead,
        cz = c[2] + (fw[2] / fl) * ahead;
      const mss = meas.c.mss * K.a0 ** 2 + meas.f.mss * K.a2 ** 2 + 2 * K.sigMin ** 2;
      U.set(
        [
          c[0],
          c[1],
          c[2],
          t,
          useM ? 1 : 0,
          Math.min(Math.max(f.dt || 0, 0), 0.1),
          lutAt(0.08, Math.sqrt(mss / 2)),
          eye,
        ],
        0,
      );
      U.set([cx, cz, RING.spacing * 2 ** lvl0, mss], 20);
      pick = placeRings(cx, cz, lvl0, U, HEAD);
      nList = selectBlocks(mesh, pick, U, HEAD, fast ? f.main?.planes : null, c, moves, list);
      device.queue.writeBuffer(ub, 0, U);
      for (const x of exts) x.update?.(f, enc, t, seen);
    },
    stats: () => ({
      hs: +(meas.c.sd * 4).toFixed(3),
      tp: +spec.tp.toFixed(2),
      wavelength: +spec.len.toFixed(2),
      mss: +(meas.c.mss + meas.f.mss).toFixed(4),
    }),
    dispose() {
      for (const x of exts) x.dispose?.();
      waves.dispose();
      owned.forEach((o) => o.destroy());
    },
  };
  if (ctx.options?.waterDev) globalThis.__water = api;
  return api;
}
