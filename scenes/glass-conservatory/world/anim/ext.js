import { GUSTS, calmAt } from './air.js';
import { currentsAt } from './currents.js';
import { MW, MH } from './table.js';
import { loadMotion } from './motion.js';
import { toHalf } from '../../engine/half.js';
import { TABLE_ON, tableDecl, tableBuffer, tableBinding } from '../../engine/spd/compile/table.js';
import { BREATH_ON } from '../draft/config.js';
import { DRAFT_WGSL, DRAFT_UNIFORMS, DRAFT_NU, TABLE_LEN } from '../draft/wgsl.js';
import * as draft from '../draft/index.js';

export const WGSL = BREATH_ON
  ? `${tableDecl('animTab', 38, MW, MH).replace(`[${MW * MH}>`.slice(1), `${TABLE_LEN}>`)}
struct AnimAir { front: vec4f, flow: vec4f, age: vec4f, gain: vec4f, eye: vec4f, cap: vec4f${DRAFT_UNIFORMS} };
@group(0) @binding(39) var<uniform> animAir: AnimAir;
${DRAFT_WGSL}`
  : `${tableDecl('animTab', 38, MW, MH)}
struct AnimAir { front: vec4f, flow: vec4f, age: vec4f, gain: vec4f, eye: vec4f, cap: vec4f };
@group(0) @binding(39) var<uniform> animAir: AnimAir;`;

export const AIR = { list: GUSTS, tune: [1.0, 1.0, 1, 1.25], mix: [1, 0.75, 1, 0.9], cap: [4.6, 3, 1.5, 1.5] };
const FLOW = new Float32Array(24);

const TEXS = new WeakMap(),
  BUFS = new WeakMap();
export async function loadAir(device) {
  const TEX = TEXS.get(device);
  if (!TEX) return;
  const T = await loadMotion(),
    H = new Uint16Array(T.length);
  for (let i = 0; i < T.length; i++) H[i] = toHalf(T[i]);
  if (TABLE_ON) return device.queue.writeBuffer(TEX, 0, H);
  device.queue.writeTexture({ texture: TEX }, H, { bytesPerRow: MW * 8 }, [MW, MH]);
}
export function bindings(device) {
  if (BREATH_ON) {
    const TEX = device.createBuffer({
      size: TABLE_LEN * 8,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
      label: 'animTab',
    });
    TEXS.set(device, TEX);
    loadAir(device).catch(() => 0);
    draft.attach(device, TEX);
    const U = device.createBuffer({
      size: 96 + DRAFT_NU * 16,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
      label: 'animAir',
    });
    BUFS.set(device, U);
    return [tableBinding(38, TEX), { binding: 39, layout: { buffer: { type: 'uniform' } }, resource: { buffer: U } }];
  }
  const TEX = TABLE_ON
    ? tableBuffer(device, MW, MH, 'animTab')
    : device.createTexture({
        size: [MW, MH],
        format: 'rgba16float',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
        label: 'animTab',
      });
  TEXS.set(device, TEX);
  loadAir(device).catch(() => 0);
  const U = device.createBuffer({
    size: 96,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    label: 'animAir',
  });
  BUFS.set(device, U);
  return [
    TABLE_ON ? tableBinding(38, TEX) : { binding: 38, layout: { texture: {} }, resource: TEX.createView() },
    { binding: 39, layout: { buffer: { type: 'uniform' } }, resource: { buffer: U } },
  ];
}

export function schedule(list) {
  const L = list.map((g) => ({ ...g, until: g.gone }));
  for (const c of list)
    if (c.cut != null)
      for (const g of L)
        if (
          g.cut == null &&
          g.start < c.cut &&
          g.until > c.cut &&
          Math.abs(g.origin[2] - c.where[2]) > 6 &&
          g.id !== 'main'
        ) {
          g.until = c.cut;
          g.snap = true;
        }
  L.sort((a, b) => !!b.id - !!a.id || b.peak - a.peak);
  const kept = [];
  for (const g of L) {
    const over = kept.filter((k) => k.start < g.until && k.until > g.start);
    let clash = null;
    for (let i = 0; i < over.length; i++)
      for (let j = i + 1; j < over.length; j++) {
        const a = Math.max(over[i].start, over[j].start, g.start),
          b = Math.min(over[i].until, over[j].until, g.until);
        if (a < b && (!clash || a < clash[0])) clash = [a, b];
      }
    if (clash) {
      if (clash[0] - g.start < 3) continue;
      g.until = clash[0];
    }
    kept.push(g);
  }
  return kept.sort((a, b) => a.start - b.start);
}
let src = null,
  sched = [];
export function liveGusts(t, list = AIR.list) {
  if (list !== src) {
    src = list;
    sched = schedule(list);
  }
  return sched.filter((g) => t >= g.start && t < g.until);
}
export const gustFade = (g, t) => Math.min(1, Math.max(0, ((g.until ?? g.gone) - t) / (g.snap ? 0.05 : 1.5)));
const Z = [0, -50, 0, -100];
export function write(put, r, cam, t) {
  const L = liveGusts(t);
  for (let k = 0; k < 2; k++) {
    const g = L[k];
    if (!g) {
      put(3 * k, Z);
      put(3 * k + 1, [1, 0, 0, 1]);
      put(3 * k + 2, [0, 1, 0, 1]);
      continue;
    }
    put(3 * k, [...g.origin, t - g.start]);
    put(3 * k + 1, [...g.dir, 1 / g.frontSpeed]);
    put(3 * k + 2, [g.peak, 1 / g.decay, g.cosHalf + 4 * g.shape, g.width]);
  }
  const sw = (g) => g?.sway ?? (g && (g.id === 'main' || g.id === 'gust') ? 1.9 : 1.15);
  put(7, [L[0] ? gustFade(L[0], t) : 0, L[1] ? gustFade(L[1], t) : 0, sw(L[0]), sw(L[1])]);
  put(6, [AIR.tune[0], AIR.tune[1] * calmAt(t), AIR.tune[2], AIR.tune[3]]);
  const U = BUFS.get(r.device);
  if (U) {
    currentsAt(t, FLOW, AIR.tune[3]);
    FLOW.set(AIR.mix, 12);
    FLOW.set(AIR.cap, 20);
    r.device.queue.writeBuffer(U, 0, FLOW);
    if (BREATH_ON) r.device.queue.writeBuffer(U, 96, draft.write(r, cam, t));
  }
}
