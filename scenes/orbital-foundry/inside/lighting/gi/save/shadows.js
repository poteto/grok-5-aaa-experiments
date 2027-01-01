import { cascade, NC, shadowCode as code0, createShadows as full } from '../../shadows.js';
import { CFG } from './shadow-plan.js';
export const SAVE_SHADOWS = { on: true };
import { GI_STRENGTH as GI_S } from '../in-a/strength.js';
const G = globalThis;
const c = G.__cfg || {};
const off = !(c.giSaveShadows ?? c.giSave ?? SAVE_SHADOWS.on) || +(c.giStrength ?? GI_S) === 0;
const S = ((G.__giSave ||= {}).shadows = {
  on: !off,
  mode: CFG.rec ? 'record' : 'live',
  layers: 0,
  was: 0,
  savedMB: 0,
});
const r3 = (v) => Array.from(v, (x) => +(+x).toFixed(3));
export const keyOf = (s, N, depthR, moving) =>
  JSON.stringify([
    N,
    Math.round(depthR),
    !!moving,
    s.lit !== false,
    r3(s.dir),
    s.windows.slice(0, NC).map((w) => [...r3(w.center), +w.half.toFixed(3)]),
    s.moving ? [...r3(s.moving.center), +s.moving.half.toFixed(3)] : 0,
  ]);
const DARK = CFG.rec || (CFG.dark && !off);
/*                                    */
export function shadowCode(N, b) {
  const c = code0(N, b);
  if (!DARK) return c;
  return c
    .replace(
      'let m = ltSh.m[k]; let texel = ltSh.texel[k]; let layer = i32(ltSh.layer[k]);',
      'let m = ltSh.m[k]; let texel = ltSh.texel[k]; let layer = i32(ltSh.layer[k]); if (layer < 0) { return 0.0; }',
    )
    .replace(
      'let q = (ltSh.m[k] * vec4f(wp + n * 2.0 * ltSh.texel[k], 1.0)).xyz; return',
      'if (ltSh.layer[k] < 0.0) { return 0.0; } let q = (ltSh.m[k] * vec4f(wp + n * 2.0 * ltSh.texel[k], 1.0)).xyz; return',
    );
}
function outside(d, k) {
  d.fill(0, k * 16, k * 16 + 16);
  d[k * 16 + 12] = 5;
  d[k * 16 + 13] = 5;
  d[k * 16 + 14] = 5;
  d[k * 16 + 15] = 1;
}
/*                                                                             */
export function shape(d0, plan) {
  const d = d0.slice();
  for (let k = 0; k < NC; k++) {
    if (plan[k] === 'off') outside(d, k);
    else if (plan[k] === 'dark') d[68 + k] = -1;
  }
  if (plan[NC] === 'off') {
    d[67] = 0;
    outside(d, NC);
  }
  return d;
}
export async function createShadows(device, ctx, sets, o = {}) {
  const { N = 2048, depthR = 20000, moving = true } = o;
  const KEEP = ['keep', 'keep', 'keep', 'keep'];
  const keys = sets.map((s) => keyOf(s, N, depthR, moving));
  let plans = sets.map(() => KEEP);
  if (!CFG.rec) {
    const got = keys.map((k) => CFG.sets?.[k]);
    if (off || !got.some(Boolean)) {
      S.mode = off ? 'off' : 'miss';
      S.was = S.layers = sets.length * NC + 1;
      return full(device, ctx, sets, o);
    }
    plans = got.map((p) => p || KEEP);
    S.mode = 'cut';
  }
  const Cs = sets.map((s) => {
    const C = s.windows.slice(0, NC).map((w) => cascade(s.dir, w.center, w.half, N, depthR));
    while (C.length < NC) C.unshift(C[0]);
    return C;
  });
  const Ms = sets.map((s, i) =>
    moving && s.lit !== false && plans[i][NC] !== 'off'
      ? cascade(s.dir, s.moving.center, s.moving.half, N, depthR)
      : null,
  );
  let n = 0;
  const slot = [],
    flat = {};
  const take = () => n++;
  sets.forEach((s, i) => {
    const C = Cs[i],
      L = [];
    for (let k = 0; k < NC; k++) {
      const src = C.indexOf(C[k]);
      if (plans[i][k] !== 'keep') {
        L[k] = -1;
        continue;
      }
      if (s.lit === false) {
        L[k] = flat.open ??= take();
        continue;
      }
      let j = -1;
      for (let q = 0; q < k; q++)
        if (C.indexOf(C[q]) === src && L[q] >= 0) {
          j = L[q];
          break;
        }
      L[k] = j >= 0 ? j : take();
    }
    slot.push(L);
  });
  const mvL = Ms.some(Boolean) ? take() : -1;
  const layers = Math.max(1, n);
  S.was = sets.length * NC + 1;
  S.layers = layers;
  S.savedMB = Math.round(((S.was - layers) * N * N * 4) / 1048576);
  const tex = device.createTexture({
    size: [N, N, layers],
    format: 'depth32float',
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
  });
  const view = tex.createView({ dimension: '2d-array' }),
    smp = device.createSampler({ magFilter: 'linear', minFilter: 'linear', compare: 'less-equal' });
  const lv = (i) => tex.createView({ dimension: '2d', baseArrayLayer: i, arrayLayerCount: 1 });
  const args = (c, v, which) => ({
    view: v,
    viewProj: c.vp,
    origin: c.eye,
    which,
    compare: 'less',
    texel: c.texel,
    clear: true,
    size: N,
    ...(which === 'static' ? { cut: 5 } : {}),
    half: c.half,
    depth: c.depthR,
    basis: c.basis,
  });
  if (flat.open !== undefined) {
    const e = device.createCommandEncoder();
    e.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: { view: lv(flat.open), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' },
    }).end();
    device.queue.submit([e.finish()]);
  }
  const out = [],
    done = new Set();
  for (const [i, s] of sets.entries()) {
    const C = Cs[i],
      d = new Float32Array(16 * 4 + 8);
    for (let k = 0; k < NC; k++) {
      const L = slot[i][k];
      if (L >= 0 && !done.has(L) && s.lit !== false) {
        done.add(L);
        const a = { ...args(C[k], lv(L), 'static'), shotIndex: s.shot };
        await ctx.bakeCasters(a);
      }
      d.set(C[k].sm, k * 16);
      d[64 + k] = C[k].texel;
      d[68 + k] = Math.max(L, 0);
    }
    const M = Ms[i];
    if (M) {
      d.set(M.sm, 48);
      d[67] = M.texel;
      d[71] = mvL;
    }
    const buf = device.createBuffer({ size: d.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(buf, 0, shape(d, plans[i]));
    out.push({ buf, M, d, M0: M, key: keys[i], slot: slot[i], shot: s.shot });
  }
  const mv = mvL >= 0 ? lv(mvL) : null;
  if (CFG.rec)
    G.__shadowRec = {
      map: G.__shadowMap,
      device,
      tex,
      N,
      depthR,
      out,
      sets,
      set(i, plan) {
        const o = out[i];
        device.queue.writeBuffer(o.buf, 0, shape(o.d, plan));
        o.M = plan[NC] === 'off' ? null : o.M0;
      },
    };
  return {
    view,
    smp,
    sets: out,
    tex,
    prepare(enc, i, frame) {
      const M = out[i].M;
      if (M) ctx.renderCasters(enc, args(M, mv, 'moving'));
    },
    dispose() {
      tex.destroy();
      out.forEach((o) => o.buf.destroy());
    },
  };
}
