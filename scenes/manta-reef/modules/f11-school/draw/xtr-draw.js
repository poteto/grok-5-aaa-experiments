import { buildAll, FORMS, FORM, TW, TH, STRIDE, LODS } from './xtr-forms.js';
import { adaptGroup } from '../../gi/adapt.js';
import { KNOBS, KNOB_NAMES, LIGHT_WGSL, DRAW_WGSL, SHADOW_WGSL } from './xtr-draw.wgsl.js';

const LEVEL = {
  trevally: -0.4,
  barracuda: -0.2,
  banner: -0.3,
  pyramid: -0.1,
  damsel: -0.2,
  sergeant: -0.15,
  snapper: 0.2,
  yellowback: 0.1,
  chromis: -0.1,
  anthias: 0.05,
  trigger: 0.1,
};
const FS = 20,
  NL = LODS.length,
  LOD_PX0 = [80, 26, 0];
export const LAYOUT = [
  {
    arrayStride: STRIDE * 4,
    attributes: [
      { shaderLocation: 0, offset: 0, format: 'float32x3' },
      { shaderLocation: 1, offset: 12, format: 'float32x3' },
      { shaderLocation: 2, offset: 24, format: 'float32x4' },
      { shaderLocation: 3, offset: 40, format: 'float32x4' },
    ],
  },
];

let BUILT = null,
  PREP = null;
export function startBuild() {
  return (BUILT ||= build());
}
function build() {
  return new Promise((res) => {
    try {
      const w = new Worker(new URL('./xtr-forms.worker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => {
        w.terminate();
        res(e.data);
      };
      w.onerror = (e) => {
        e.preventDefault?.();
        w.terminate();
        res(buildAll());
      };
    } catch {
      res(buildAll());
    }
  });
}

export function prepareDraw(ctx) {
  if (!PREP || PREP.device !== ctx.device) PREP = { device: ctx.device, p: pipelines(ctx) };
  return PREP.p;
}
function pipelines({ engine, device }) {
  const VF = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT,
    C = GPUShaderStage.COMPUTE;
  const ro = (binding, visibility) => ({ binding, visibility, buffer: { type: 'read-only-storage' } });
  const un = (binding, visibility) => ({ binding, visibility, buffer: { type: 'uniform' } });
  const tex = (binding) => ({ binding, visibility: GPUShaderStage.FRAGMENT, texture: { viewDimension: '2d-array' } });
  const cbgl = device.createBindGroupLayout({
    entries: [ro(0, C), ro(1, C), { binding: 2, visibility: C, buffer: { type: 'storage' } }, un(3, C), un(4, C)],
  });
  const dbgl = device.createBindGroupLayout({ entries: [ro(0, VF), ro(1, VF), ro(2, VF), un(3, VF), tex(4), tex(5)] });
  const sbgl = device.createBindGroupLayout({ entries: [ro(0, VF), ro(1, VF), un(3, VF)] });
  const lit = adaptGroup(engine.sharedWGSL(), { 'fish.xtrlight': LIGHT_WGSL, 'fish.xtr': DRAW_WGSL });
  return {
    cbgl,
    dbgl,
    sbgl,
    comp: device.createComputePipeline({
      label: 'fish.xtrlight',
      layout: device.createPipelineLayout({ bindGroupLayouts: [engine.frameBGL, engine.lightBGL, cbgl] }),
      compute: {
        module: device.createShaderModule({
          label: 'fish.xtrlight',
          code: engine.sharedWGSL() + '\n' + lit['fish.xtrlight'],
        }),
        entryPoint: 'cs',
      },
    }),
    draw: engine.createPipeline({
      label: 'fish.xtr',
      wgsl: lit['fish.xtr'],
      buffers: LAYOUT,
      bindGroupLayouts: [dbgl],
      cullMode: 'none',
    }),
    fin: engine.createPipeline({
      label: 'fish.xtrfin',
      wgsl: lit['fish.xtr'],
      fragment: 'fsFin',
      buffers: LAYOUT,
      bindGroupLayouts: [dbgl],
      cullMode: 'none',
      transparent: true,
    }),
    shadow: engine.createShadowPipeline({
      label: 'fish.xtrshadow',
      wgsl: SHADOW_WGSL,
      buffers: LAYOUT,
      bindGroupLayouts: [sbgl],
    }),
  };
}

function mips(device, data, layers, srgbish) {
  const levels = 7;
  const t = device.createTexture({
    size: [TW, TH, layers],
    format: 'rgba8unorm',
    mipLevelCount: levels,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  let src = data,
    w = TW,
    h = TH;
  for (let l = 0; l < levels; l++) {
    device.queue.writeTexture({ texture: t, mipLevel: l }, src, { bytesPerRow: w * 4, rowsPerImage: h }, [
      w,
      h,
      layers,
    ]);
    if (l === levels - 1) break;
    const w2 = w >> 1,
      h2 = h >> 1,
      dst = new Uint8Array(w2 * h2 * 4 * layers);
    for (let z = 0; z < layers; z++)
      for (let y = 0; y < h2; y++)
        for (let x = 0; x < w2; x++) {
          const i = ((z * h + y * 2) * w + x * 2) * 4,
            o = ((z * h2 + y) * w2 + x) * 4,
            r = w * 4;
          for (let c = 0; c < 4; c++) {
            const a = src[i + c],
              b = src[i + 4 + c],
              d = src[i + r + c],
              e = src[i + r + 4 + c];
            dst[o + c] = srgbish && c < 3 ? Math.sqrt((a * a + b * b + d * d + e * e) / 4) : (a + b + d + e) / 4;
          }
        }
    src = dst;
    w = w2;
    h = h2;
  }
  return t.createView({ dimension: '2d-array' });
}

function rnd(i, k) {
  let h = (Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(k + 7, 0x85ebca6b)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

export function assignForms(schools, opt = {}) {
  const N = schools.count,
    out = new Int16Array(N).fill(-1),
    st = new Float32Array(N * 16);
  schools.evaluate(0, st);
  const take = opt.take || [];
  const groupOf = new Array(N);
  for (const g of schools.groups || []) for (let i = g.start; i < g.start + g.count; i++) groupOf[i] = g;
  for (let i = 0; i < N; i++) {
    const sp = schools.species[i],
      g = groupOf[i];
    if (schools.xtrform && schools.xtrform[i] >= 0) {
      out[i] = schools.xtrform[i];
      continue;
    }
    if (!take.includes(sp)) continue;
    const raw = st[i * 16 + 14];
    if (raw > 3.5) continue;
    const v = raw - 2 * Math.floor((raw + 0.5) / 2),
      q = rnd(i, 31);
    let f;
    if (sp === 0) {
      if (g && g.id === 'a') f = q < 0.8 ? FORM.fusilier : FORM.scissor;
      else if (g && g.id === 'e') f = q < 0.7 ? FORM.scissor : q < 0.92 ? FORM.fusilier : FORM.yellowback;
      else f = v > 0.8 ? FORM.yellowback : q < 0.75 ? FORM.fusilier : FORM.scissor;
    } else if (sp === 4) f = FORM.trevally;
    else if (sp === 7) f = FORM.snapper;
    else if (sp === 1 || sp === 2) f = FORM.anthias;
    else if (sp === 3) f = FORM.chromis;
    else f = v < 0.5 ? FORM.damsel : FORM.sergeant;
    out[i] = f;
  }
  if (opt.all) for (let i = 0; i < N; i++) out[i] = i % FORMS.length;
  return out;
}

export async function createDraw(ctx, prep, built, schools, stride) {
  const { engine, device } = ctx,
    opt = (ctx.options && ctx.options.xtrdraw) || {};
  const G = await built,
    N = schools.count,
    LOD_PX = opt.lod || LOD_PX0,
    minPx = opt.minPx || 1.0;
  const form = assignForms(schools, opt);
  const mine = [];
  for (let i = 0; i < N; i++) if (form[i] >= 0) mine.push(i);
  const M = Math.max(1, mine.length);
  const buf = (size, usage) =>
    device.createBuffer({ size: Math.max(16, size), usage: usage | GPUBufferUsage.COPY_DST });
  const up = (arr, usage) => {
    const b = buf(arr.byteLength, usage);
    device.queue.writeBuffer(b, 0, arr);
    return b;
  };
  const vb = up(G.V, GPUBufferUsage.VERTEX),
    ib = up(G.I, GPUBufferUsage.INDEX);
  const info = new Float32Array(FORMS.length * 16);
  G.info.forEach((f, i) => {
    let sv = 0,
      al = 0,
      n = 0;
    for (let u = 0.3; u < 0.8; u += 0.1)
      for (let h = -0.6; h <= 0.61; h += 0.2) {
        const c = FORMS[i].skin(u, h);
        sv += c[3];
        al += 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
        n++;
      }
    const pl = FORMS[i].plan,
      rower = ['disc', 'banner', 'surgeon', 'damsel', 'chromis'].includes(pl);
    info.set(
      [
        ...f.pect,
        ...f.pf,
        f.bl,
        f.D,
        sv / n,
        al / n,
        f.yr,
        pl === 'trigger' ? 1 : 0,
        pl === 'trigger' ? 0.4 : rower ? 0.8 : 1,
        LEVEL[FORMS[i].name] || 0,
      ],
      i * 16,
    );
  });
  const infoB = up(info, GPUBufferUsage.STORAGE);
  const cap = M * 2;
  const data = new Float32Array(cap * FS),
    dataB = buf(data.byteLength, GPUBufferUsage.STORAGE);
  const lightB = buf(M * 96, GPUBufferUsage.STORAGE);
  const kn = new Float32Array(Math.ceil(KNOB_NAMES.length / 4) * 4),
    knB = buf(kn.byteLength, GPUBufferUsage.UNIFORM);
  const knobs = { ...KNOBS, ...(opt.knobs || {}) };
  const setKnobs = (o = {}) => {
    Object.assign(knobs, o);
    KNOB_NAMES.forEach((k, i) => {
      kn[i] = knobs[k];
    });
    device.queue.writeBuffer(knB, 0, kn);
  };
  setKnobs();
  const cnt = new Uint32Array(4),
    cntB = buf(16, GPUBufferUsage.UNIFORM);
  const tA = mips(device, G.A, FORMS.length, true),
    tB = mips(device, G.B, FORMS.length, false);
  const bg = (layout, list) =>
    device.createBindGroup({
      layout,
      entries: list.map(([binding, r]) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
    });
  const cbg = bg(prep.cbgl, [
    [0, dataB],
    [1, infoB],
    [2, lightB],
    [3, knB],
    [4, cntB],
  ]);
  const dbg = bg(prep.dbgl, [
    [0, dataB],
    [1, infoB],
    [2, lightB],
    [3, knB],
    [4, tA],
    [5, tB],
  ]);
  const sbg = bg(prep.sbgl, [
    [0, dataB],
    [1, infoB],
    [3, knB],
  ]);
  const NP = G.ranges.length,
    NB = NP * NL;
  const planOf = Int8Array.from(mine, (i) => G.info[form[i]].plan);
  const trA = Float32Array.from(mine, (i) => rnd(i, 41)),
    trB = Float32Array.from(mine, (i) => rnd(i, 42)),
    seed = Float32Array.from(mine, (i) => rnd(i, 43));
  const lk = Float32Array.from(mine, (i) => (schools.xtrform && schools.xtrform[i] >= 0 ? 1 : (opt.augk ?? 0.6)));
  const bucket = new Int16Array(M),
    shad = new Uint8Array(M),
    pxs = new Float32Array(M),
    occl = new Float32Array(M);
  const count = new Uint32Array(NB * 2),
    first = new Uint32Array(NB * 2),
    fillc = new Uint32Array(NB * 2);
  let nVis = 0;
  const L = engine.sunDirWater ? engine.sunDirWater() : [0.25, 0.93, -0.25];
  const shx = L[0] / L[1],
    shz = L[2] / L[1];
  const CELL = 0.6,
    GX = 96,
    GY = 32,
    GZ = 96,
    grid = new Float32Array(GX * GY * GZ),
    touched = [];
  const gx0 = (-GX * CELL) / 2,
    gy0 = -20,
    gz0 = (-GZ * CELL) / 2 - 4;
  const cellOf = (x, y, z) => {
    const yy = y - gy0,
      i = Math.floor((x - shx * yy - gx0) / CELL),
      j = Math.floor(yy / CELL),
      k = Math.floor((z - shz * yy - gz0) / CELL);
    return i < 0 || j < 0 || k < 0 || i >= GX || j >= GY || k >= GZ ? -1 : (k * GX + i) * GY + j;
  };
  const cols = new Int32Array(M);
  function occlusion(D) {
    for (const c of touched) grid.fill(0, c, c + GY);
    touched.length = 0;
    for (let m = 0; m < mine.length; m++) {
      const o = mine[m] * stride;
      cols[m] = -1;
      if (bucket[m] < 0 && !near[m]) continue;
      const c = cellOf(D[o], D[o + 1], D[o + 2]);
      cols[m] = c;
      if (c < 0) continue;
      const c0 = c - (c % GY);
      if (grid[c0 + GY - 1] === 0) {
        grid[c0 + GY - 1] = 1e-9;
        touched.push(c0);
      }
      grid[c] += (0.12 * D[o + 3] * D[o + 3]) / (CELL * CELL);
    }
    for (const c of touched) {
      let acc = 0;
      for (let j = GY - 2; j >= 0; j--) {
        const v = grid[c + j];
        grid[c + j] = acc + 0.5 * v;
        acc += v;
      }
    }
    for (let m = 0; m < mine.length; m++) {
      const c = cols[m];
      if (c < 0) {
        occl[m] = 0;
        continue;
      }
      let s = grid[c] * 2,
        w = 2;
      for (const d of [GY, -GY, GY * GX, -GY * GX]) {
        const q = c + d;
        if (q >= 0 && q < grid.length) {
          s += grid[q];
          w++;
        }
      }
      occl[m] = 1 - Math.exp(-(s / w) * (opt.occK || 2.2));
    }
  }
  const near = new Uint8Array(M);
  function write(q, m, D) {
    const o = mine[m] * stride,
      d = q * FS,
      f = form[mine[m]];
    for (let k = 0; k < 12; k++) data[d + k] = D[o + k];
    data[d + 12] = f;
    data[d + 13] = seed[m];
    data[d + 14] = pxs[m];
    const cruise = f <= FORM.barracuda || (opt.cruise && opt.cruise.includes(f));
    data[d + 15] = cruise ? 0.15 : Math.max(D[o + 12], 0.5);
    if (D[o + 13] > 5) data[d + 15] += 4 * Math.round((D[o + 13] - 10 + 0.5) * 100);
    if (!cruise) data[d + 11] = D[o + 20] * 2;
    data[d + 16] = D[o + 21] * lk[m];
    data[d + 17] = opt.shade ? D[o + 22] : occl[m];
    data[d + 18] = trA[m];
    data[d + 19] = trB[m];
  }
  const api = {
    form,
    knobs,
    setKnobs,
    enabled: true,
    takes: (i) => api.enabled && form[i] >= 0,
    update(D, inFrustum, inShadow, cp, focal) {
      count.fill(0);
      nVis = 0;
      if (!api.enabled) return;
      if (api.debug) D = api.debug(D, mine, form, stride, cp, engine.camera);
      const sm = engine.shadowMats;
      for (let m = 0; m < mine.length; m++) {
        const o = mine[m] * stride,
          x = D[o],
          y = D[o + 1],
          z = D[o + 2],
          s = D[o + 3];
        bucket[m] = -1;
        shad[m] = 0;
        near[m] = 0;
        if (s < 0.01) continue;
        const ex = x - cp[0],
          ey = y - cp[1],
          ez = z - cp[2],
          d = Math.max(Math.sqrt(ex * ex + ey * ey + ez * ez), 0.05),
          px = (s * focal) / d;
        pxs[m] = px;
        const pl = planOf[m] * NL;
        if (px > minPx && inFrustum(x, y, z, s * 0.75)) {
          let l = 0;
          if (schools.level) l = Math.min(NL - 1, schools.level[mine[m]]);
          else while (l < NL - 1 && px < LOD_PX[l]) l++;
          bucket[m] = pl + l;
          count[pl + l]++;
          nVis++;
        } else if (inFrustum(x, y, z, 3)) near[m] = 1;
        if (sm && !opt.noShadow && s > 0.24 && d < 12 && inShadow(sm[0].mat, x, y, z, s + 0.5)) {
          shad[m] = 1;
          count[NB + pl + NL - 1]++;
        }
      }
      if (!opt.shade) occlusion(D);
      let acc = 0;
      for (let b = 0; b < NB * 2; b++) {
        first[b] = acc;
        fillc[b] = acc;
        acc += count[b];
      }
      for (let m = 0; m < mine.length; m++) {
        if (bucket[m] >= 0) write(fillc[bucket[m]]++, m, D);
        if (shad[m]) write(fillc[NB + planOf[m] * NL + NL - 1]++, m, D);
      }
      if (acc) device.queue.writeBuffer(dataB, 0, data, 0, acc * FS);
      cnt[0] = nVis;
      device.queue.writeBuffer(cntB, 0, cnt);
    },
    afterShadow(enc) {
      if (!nVis) return;
      const p = enc.beginComputePass({ label: 'fish.xtrlight' });
      p.setPipeline(prep.comp);
      p.setBindGroup(0, engine.frameBG);
      p.setBindGroup(1, engine.lightBG);
      p.setBindGroup(2, cbg);
      p.dispatchWorkgroups(Math.ceil(nVis / 64));
      p.end();
    },
    drawOpaque(pass) {
      if (!nVis) return;
      pass.setPipeline(prep.draw);
      pass.setBindGroup(2, dbg);
      pass.setVertexBuffer(0, vb);
      pass.setIndexBuffer(ib, 'uint32');
      for (let b = 0; b < NB; b++)
        if (count[b]) {
          const l = b % NL,
            r = G.ranges[(b / NL) | 0][l];
          pass.drawIndexed(l < NL - 1 ? r[2] : r[1], count[b], r[0], 0, first[b]);
        }
    },
    drawTransparent(pass) {
      if (!nVis) return;
      pass.setPipeline(prep.fin);
      pass.setBindGroup(2, dbg);
      pass.setVertexBuffer(0, vb);
      pass.setIndexBuffer(ib, 'uint32');
      for (let b = 0; b < NB; b++) {
        const l = b % NL;
        if (count[b] && l < NL - 1) {
          const r = G.ranges[(b / NL) | 0][l];
          pass.drawIndexed(r[1] - r[2], count[b], r[0] + r[2], 0, first[b]);
        }
      }
    },
    drawShadow(pass, c) {
      if (c !== 0 || !api.enabled) return;
      pass.setPipeline(prep.shadow);
      pass.setBindGroup(1, sbg);
      pass.setVertexBuffer(0, vb);
      pass.setIndexBuffer(ib, 'uint32');
      for (let b = 0; b < NB; b++)
        if (count[NB + b]) {
          const r = G.ranges[(b / NL) | 0][b % NL];
          pass.drawIndexed(r[1], count[NB + b], r[0], 0, first[NB + b]);
        }
    },
    stats: () => {
      const lv = [0, 0, 0];
      for (let b = 0; b < NB; b++) lv[b % NL] += count[b];
      return { visible: nVis, owned: mine.length, levels: lv };
    },
  };
  if (!opt.own) ctx.shared.xtrdraw = api;
  return api;
}
