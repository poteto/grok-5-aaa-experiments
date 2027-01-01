import { KNOBS, KNOB_NAMES, NP, KMAX, HEAD_VEC4, storeWGSL, gatherWGSL, stillWGSL, finishWGSL } from './shader.js';

export const OWN_JITTER = true;
export const RESOLVE_OPAQUE = true;
export const DEFAULT_SCALE = 1;
export const internalSize = (outW, outH, scale = 1) => [Math.round(outW * scale), Math.round(outH * scale)];

export const QUALITY = {
  low: {
    K: 5,
    deep: 2,
    decay: [0.9, 0.86],
    set: { kern: 4.2, kernLeaf: 3.5, stab: 0.35, stabLeaf: 0.35, youngN: 3.5, youngW: 0.7 },
  },
  medium: { K: 8, deep: 4, decay: [0.9, 0.86], set: {} },
  high: {
    K: 12,
    deep: 6,
    decay: [0.93, 0.87],
    set: { kern: 5.0, kernLeaf: 4.6, stab: 0.2, stabLeaf: 0.28, sharp: 0.16, sharpLeaf: 0.2 },
  },
};

export const RESOLVE_PARAMS = {
  'resolve.quality': { value: 'high', options: ['low', 'medium', 'high'], label: 'Resolve quality' },
  'resolve.sharpness': { value: 1, min: 0, max: 2, label: 'Sharpness in motion' },
  'resolve.stability': { value: 1, min: 0, max: 2.5, label: 'Temporal stability' },
  'resolve.history': { value: 1, min: 0.3, max: 2, label: 'History length' },
  'resolve.sway': { value: 1, min: 0, max: 3, label: 'Shorten history on swaying foliage' },
  'resolve.water': { value: 1, min: 0, max: 3, label: 'History length on water' },
};

function inv64(m) {
  const a = [];
  for (let r = 0; r < 4; r++) {
    a.push([m[r], m[4 + r], m[8 + r], m[12 + r], 0, 0, 0, 0]);
    a[r][4 + r] = 1;
  }
  for (let c = 0; c < 4; c++) {
    let p = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    [a[c], a[p]] = [a[p], a[c]];
    const d = a[c][c] || 1e-30;
    for (let k = 0; k < 8; k++) a[c][k] /= d;
    for (let r = 0; r < 4; r++)
      if (r !== c) {
        const f = a[r][c];
        if (f) for (let k = 0; k < 8; k++) a[r][k] -= f * a[c][k];
      }
  }
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r][4 + c];
  return o;
}
function mul64(a, b) {
  const o = new Float64Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
const same = (a, b) => {
  if (a === b) return true;
  for (let i = 0; i < 16; i++) if (Math.abs(a[i] - b[i]) > 2e-6 * Math.max(1, Math.abs(a[i]))) return false;
  return true;
};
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
const PROBE = [
  [0, 0, 0.01],
  [0.7, 0.7, 0.003],
  [-0.7, -0.7, 0.003],
  [0.7, -0.7, 0.0005],
  [0, -0.5, 0.02],
];
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

export async function createResolve(device, env = {}) {
  const saved = (k, d) => {
    const v = typeof env.param === 'function' ? env.param(k, d) : d;
    return v ?? d;
  };
  const compile = async (code, label) => {
    if (env.shader) return env.shader(code, label);
    const m = device.createShaderModule({ code, label }),
      info = await m.getCompilationInfo();
    const e = info.messages.filter((x) => x.type === 'error');
    if (e.length)
      throw new Error(
        `${label}: ` +
          e
            .slice(0, 4)
            .map((x) => `line ${x.lineNum}: ${x.message} >> ${(code.split('\n')[x.lineNum - 1] || '').trim()}`)
            .join('\n'),
      );
    return m;
  };
  const FS = GPUShaderStage.FRAGMENT;
  const r11 = env.cfmt ? env.cfmt === 'rg11b10ufloat' : device.features.has('rg11b10ufloat-renderable');
  const cfmt = r11 ? 'rg11b10ufloat' : 'rgba16float',
    H16 = 'rgba16float';
  const SIG = {
    u: { buffer: {} },
    t: { texture: {} },
    a: { texture: { viewDimension: '2d-array' } },
    d: { texture: { sampleType: 'depth' } },
    s: { sampler: {} },
    n: { sampler: { type: 'non-filtering' } },
    i: { texture: { sampleType: 'uint', viewDimension: '2d-array' } },
  };
  const desc = (label, module, bgl, targets) => ({
    label,
    layout: device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
    vertex: { module, entryPoint: 'vs' },
    fragment: { module, entryPoint: 'fs', targets: targets.map((format) => ({ format })) },
  });
  const layoutOf = (label, sig) =>
    device.createBindGroupLayout({
      label,
      entries: [...sig].map((t, binding) => ({ binding, visibility: FS, ...SIG[t] })),
    });
  const wrap = (pipe, bgl) => ({
    pipe,
    bind: (...r) =>
      device.createBindGroup({ layout: bgl, entries: r.map((resource, binding) => ({ binding, resource })) }),
  });
  const q0 = QUALITY[saved('resolve.quality', 'high')] ? saved('resolve.quality', 'high') : 'high';
  const SPECS = {
    store: [() => storeWGSL(r11), 'uttdn', [cfmt, 'r32uint']],
    still: [() => stillWGSL(true), 'utt', [H16, 'r8unorm']],
    stillS: [() => stillWGSL(false), 'utt', [H16, 'r8unorm']],
    finish: [() => finishWGSL(), 'utt', [H16]],
  };
  const gatherName = (q, native) => {
    const n = 'gather.' + q + (native ? '' : '.scaled'),
      { K, deep } = QUALITY[q];
    SPECS[n] ||= [() => gatherWGSL(native, K, deep), 'uaitddtsn', [H16, 'r8unorm']];
    return n;
  };
  const pipes = {};
  const first = env.up === undefined ? (+env.look?.scale || 1) === 1 : !env.up;
  await Promise.all(
    ['store', gatherName(q0, first), first ? 'still' : 'stillS', 'finish'].map(async (n) => {
      const [code, sig, t] = SPECS[n],
        bgl = layoutOf(n, sig),
        label = 'resolve.' + n;
      pipes[n] = wrap(await device.createRenderPipelineAsync(desc(label, await compile(code(), label), bgl, t)), bgl);
    }),
  );
  const pipeOf = (n) =>
    (pipes[n] ||= (() => {
      const [code, sig, t] = SPECS[n],
        bgl = layoutOf(n, sig),
        label = 'resolve.' + n;
      return wrap(
        device.createRenderPipeline(desc(label, device.createShaderModule({ code: code(), label }), bgl, t)),
        bgl,
      );
    })());
  const sl = device.createSampler({ magFilter: 'linear', minFilter: 'linear' }),
    sn = device.createSampler();
  const O = (HEAD_VEC4 + NP) * 4,
    NU = O + KMAX * 20,
    U = new Float32Array(NU);
  const ub = device.createBuffer({
      label: 'resolve',
      size: NU * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    }),
    UB = { buffer: ub };
  const KEYS = KNOB_NAMES.map((n) => 'resolve.' + n);
  const live = (P, k) => {
    const v = P[k],
      d = RESOLVE_PARAMS[k].value;
    return v === undefined || v === d ? saved(k, d) : v;
  };
  const fixedK = KEYS.map((k) => saved(k, undefined));
  let G = null,
    args = null,
    quality = q0;
  const drop = () => {
    if (G) for (const t of G.all) t.destroy();
    G = null;
  };
  const pass = (enc, p, bg, att, timing) => {
    const rp = enc.beginRenderPass({ label: 'resolve', colorAttachments: att, timestampWrites: timing });
    rp.setPipeline(p.pipe);
    rp.setBindGroup(0, bg);
    rp.draw(3);
    rp.end();
  };
  const att = (...v) => v.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }));
  function build() {
    const { inW, inH, outW, outH, color, velocity, depth, out, T } = args,
      { K, deep } = QUALITY[quality],
      KM = Math.min(K, deep + 1);
    drop();
    const all = [],
      usage = GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING;
    const tex = (w, h, format, layers = 1) => {
      const t = device.createTexture({ label: 'resolve', size: [w, h, layers], format, usage });
      all.push(t);
      return t;
    };
    const rC = tex(inW, inH, cfmt, K),
      rM = tex(inW, inH, 'r32uint', KM),
      hv = [0, 1].map(() => tex(outW, outH, H16).createView()),
      av = tex(outW, outH, 'r8unorm').createView();
    const layer = (t, i) => t.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 });
    const native = inW === outW && inH === outH,
      ratio = inW / outW;
    G = {
      inW,
      inH,
      outW,
      outH,
      K,
      KM,
      all,
      ratio,
      ring: [],
      n: 0,
      lastK: -1,
      rk: Math.pow(ratio, ratio >= 1 ? -1.7 : -1),
      ...(() => {
        const rad = ratio >= 1 ? 1.0 : clamp(1 / ratio, 0.5, 1.1) * 0.9,
          sk = 1 / (rad * rad),
          box = ratio > 1 && ratio <= 2.01;
        return { sk, box: box ? 1 : 0, sn: (box ? 1 : (4 * sk) / Math.PI) / (ratio * ratio) };
      })(),
      cA: rC.createView({ dimension: '2d-array' }),
      mA: rM.createView({ dimension: '2d-array' }),
      hv,
      slots: new Map(),
      slot: (i, j) => {
        let a = G.slots.get(i * 16 + j);
        if (!a) G.slots.set(i * 16 + j, (a = att(layer(rC, i), layer(rM, j))));
        return a;
      },
      hAtt: hv.map((v) => att(v, av)),
      oAtt: out.map((v) => att(v)),
      scene: T?.sceneDepth?.view || null,
      gp: pipeOf(gatherName(quality, native)),
      sp: pipeOf(native ? 'still' : 'stillS'),
      fin: hv.map((v) => pipes.finish.bind(UB, v, av)),
      toN: Float64Array.from([2 / outW, 0, 0, 0, 0, -2 / outH, 0, 0, 0, 0, 1, 0, -1, 1, 0, 1]),
    };
    R.rebind(color, velocity, depth);
  }
  const R = {
    needsStorage: false,
    ownsSharpen: false,
    jitter(i, inW, inH, outW = inW, outH = inH, f) {
      if (f && !f.continuous) return [0, 0];
      const n = f && f.still ? 64 : 32,
        j = ((((Math.floor(+i) || 0) % n) + n) % n) + 1;
      return [halton(j, 2) - 0.5, halton(j, 3) - 0.5];
    },
    resize(a) {
      args = { ...a };
      build();
    },
    rebind(color, velocity, depth) {
      Object.assign(args, { color, velocity, depth });
      G.store = pipes.store.bind(UB, color, velocity, depth, sn);
      G.gath = [0, 1].map((k) => G.gp.bind(UB, G.cA, G.mA, velocity, depth, G.scene || depth, G.hv[1 - k], sl, sn));
      G.still = [0, 1].map((k) => G.sp.bind(UB, color, G.hv[1 - k]));
    },
    encode(enc, f) {
      if (!G) return;
      const P = f.params || {};
      const q = live(P, 'resolve.quality');
      if (q !== quality && QUALITY[q]) {
        quality = q;
        build();
      }
      const { inW, inH, outW, outH, K, KM } = G,
        k = f.k ? 1 : 0,
        Q = QUALITY[quality];
      const reset = !!f.reset || f.age === 0 || G.lastK !== 1 - k;
      G.lastK = k;
      const knob = (n) => {
        const v = +live(P, 'resolve.' + n);
        return Number.isFinite(v) ? v : 1;
      };
      const kS = clamp(knob('sharpness'), 0, 3),
        kT = clamp(knob('stability'), 0, 3),
        kH = clamp(knob('history'), 0.2, 4),
        kW = clamp(knob('sway'), 0, 5),
        kA = clamp(knob('water'), 0, 4);
      const cur = f.viewProj,
        hv = f.histViewProj || f.prevViewProj || cur;
      const vdt = f.velDt ?? 1 / 60,
        dt = Math.abs(f.histDt ?? vdt);
      const still = !reset && dt < 1e-6 && same(cur, hv);
      if (reset) G.ring = [];
      const rate = Math.pow(clamp(dt * 60, 0.5, 3), 0.5);
      const dec = [Q.decay[0] ** (rate / kH), Q.decay[1] ** (rate / kH)];
      if (!still) {
        const V = { ...KNOBS, ...Q.set };
        const ks = Math.pow(1.6, kS - 1);
        V.kern *= ks;
        V.kernLeaf *= ks;
        V.kernWater *= ks;
        V.kernNear *= ks;
        V.sharp *= kS * kS;
        V.sharpLeaf *= kS * kS;
        V.stab = Math.min(0.8, V.stab * kT);
        V.stabLeaf = Math.min(0.8, V.stabLeaf * kT);
        V.stabWater = Math.min(0.8, V.stabWater * kT);
        V.sway *= kW;
        V.nWater = kA <= 0 ? 1 : clamp(Math.round(V.nWater * Math.sqrt(kA)), 2, K);
        V.wNear **= rate / Math.max(kA, 0.05);
        V.wFar **= rate / Math.max(kA, 0.05);
        V.tree = Math.min(V.tree, Math.max(1, 0.97 / dec[1]));
        for (let i = 0; i < KEYS.length; i++) {
          const o = P[KEYS[i]] ?? fixedK[i];
          U[HEAD_VEC4 * 4 + i] = o === undefined ? V[KNOB_NAMES[i]] : +o;
        }
      }
      const jx = -(f.jitter?.[0] || 0),
        jy = f.jitter?.[1] || 0;
      G.frozen = still ? (G.frozen || 0) + 1 : 0;
      const store = G.frozen <= K;
      const slot = G.n % K,
        mslot = G.n % KM;
      if (store) {
        G.n++;
        G.ring.unshift({ id: slot + 16 * mslot, jx, jy, back: reset ? null : mul64(hv, inv64(cur)) });
        if (G.ring.length > K) G.ring.pop();
      }
      const r1 = G.ring[1] || G.ring[0];
      let calm = 0;
      if (!still && G.ring.length > 1) {
        const B = G.ring[0].back;
        let cs = 0;
        for (const [x, y, z] of PROBE) {
          const w = B[3] * x + B[7] * y + B[11] * z + B[15];
          cs = Math.max(
            cs,
            Math.hypot(
              ((B[0] * x + B[4] * y + B[8] * z + B[12]) / w - x) * outW,
              ((B[1] * x + B[5] * y + B[9] * z + B[13]) / w - y) * outH,
            ) * 0.5 || 0,
          );
        }
        calm = clamp(1.5 - cs * 2, 0, 1);
      }
      const mscale = vdt > 1e-7 ? Math.min(4, dt / vdt) : 0;
      const E = f.E,
        sea =
          G.scene &&
          (!E?.draws ||
            E.draws.some(
              (d) => d.pass === 'water' && d.enabled !== false && !E.disabled?.has(d.owner) && !E.skip?.has(d.owner),
            ));
      const near = cur[14] > 0 && cur[14] < 10 ? cur[14] : 0.1,
        foot = (2 * near) / (Math.max(Math.hypot(cur[1], cur[5], cur[9]), 1e-3) * 1080);
      U.set([
        inW,
        inH,
        1 / inW,
        1 / inH,
        outW,
        outH,
        1 / outW,
        1 / outH,
        jx,
        jy,
        reset ? 1 : 0,
        Math.max(1e-3, f.exposure || 1),
        G.ring.length,
        G.ratio,
        sea ? 1 : 0,
        G.rk,
        0.5 + r1.jx,
        0.5 + r1.jy,
        calm,
        still ? 1 : 0,
        mscale,
        f.raw ? 1 : 0,
        G.sk,
        G.sn,
        inW / outW,
        inH / outH,
        G.box,
        foot,
      ]);
      if (!still) {
        let M = G.toN;
        for (let i = 0; i < G.ring.length; i++) {
          const r = G.ring[i];
          if (i) M = mul64(G.ring[i - 1].back, M);
          U.set(
            mul64(
              [inW / 2, 0, 0, 0, 0, -inH / 2, 0, 0, 0, 0, 1, 0, inW / 2 - 0.5 - r.jx, inH / 2 - 0.5 - r.jy, 0, 1],
              M,
            ),
            O + i * 20,
          );
          const tp = 1 - 0.6 * Math.max(0, (i - (K - 4)) / 4);
          U.set([dec[0] ** i * tp, dec[1] ** i * tp, 1, r.id], O + i * 20 + 16);
        }
      }
      device.queue.writeBuffer(ub, 0, U);
      const tm = (f.timing && f.timing('')) || undefined;
      if (store) pass(enc, pipes.store, G.store, G.slot(slot, mslot));
      if (still) pass(enc, G.sp, G.still[k], G.hAtt[k], tm);
      else pass(enc, G.gp, G.gath[k], G.hAtt[k], tm);
      pass(enc, pipes.finish, G.fin[k], G.oAtt[k]);
    },
    dispose() {
      drop();
      ub.destroy();
    },
  };
  return R;
}
