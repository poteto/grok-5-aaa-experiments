import { K, BREATH_ON, knob } from './config.js';
import * as field from './field.js';
import { DRAFT, bakeField, readFlow, readGrid, bendAt } from './field.js';
import { BASE, LIMB_BASE, DRAFT_NU } from './wgsl.js';
import { rig } from './rig.js';
import { solveFlow } from './solve.js';
import { PUSHES } from './stage.js';
import { keepCrisp } from './crisp.js';
import follow from './follow/index.js';
import * as CAM from '../camera.js';
import * as W from '../layout.js';
import { later as fastLater, canWork } from '../../fast/cpu/job.js';

export { K, BREATH_ON, DRAFT };
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const U = new Float32Array(DRAFT_NU * 4);
let FLOW = null,
  LOAD = null;
const BUFS = new Map();

let LIMBS = null;
export function attach(device, buf) {
  BUFS.set(device, buf);
  device.lost?.then(() => BUFS.delete(device));
  if (DRAFT.ready) upload(device);
  upLimbs(device);
}
function put(off, data, only) {
  for (const [d, b] of BUFS) if (!only || d === only) d.queue.writeBuffer(b, off, data);
}
function upLimbs(only) {
  if (BUFS.size && LIMBS?.length) put(LIMB_BASE * 8, LIMBS, only);
}

let HALF = null;
function upload(only) {
  if (!BUFS.size || !DRAFT.data) return;
  if (HALF) {
    put(BASE * 8, HALF, only);
    HALF = null;
    return;
  }
  const A = DRAFT.data,
    H = new Uint16Array(A.length),
    U32 = new Uint32Array(A.buffer, A.byteOffset, A.length);
  for (let i = 0; i < A.length; i++) {
    const x = U32[i];
    if ((x & 0x7fffffff) === 0) continue;
    const e = ((x >>> 23) & 0xff) - 112;
    if (e > 0) H[i] = ((x >>> 16) & 0x8000) | (e << 10) | ((x >>> 13) & 0x3ff);
  }
  put(BASE * 8, H, only);
}

async function fetchBytes(name) {
  try {
    const h = await fetch(new URL(`../../assets/draft/${name}.json`, import.meta.url));
    if (!h.ok) return null;
    const H = await h.json();
    const b = await fetch(new URL(`../../assets/draft/${H.file || name + '.bin'}`, import.meta.url));
    if (!b.ok) return null;
    return { H, buf: await b.arrayBuffer() };
  } catch (e) {
    return null;
  }
}
async function fetchFlow(name, got) {
  try {
    const r = got || (await fetchBytes(name));
    if (!r) return null;
    const H = r.H;
    let buf = r.buf;
    const u8 = new Uint8Array(buf, 0, 2);
    if (u8[0] === 0x1f && u8[1] === 0x8b)
      buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    return H.grid ? readGrid(H, buf) : readFlow(H, buf);
  } catch (e) {
    return null;
  }
}

const OPTS = (() => {
  const u = sm(1, 2, K.breath);
  if (u <= 0) return {};
  const mix = (a, b) => a + (b - a) * u;
  return {
    smooth: 1 + Math.round(5 * u),
    vmax: mix(2.6, 1.6),
    keep: mix(1, 1.15),
    ease: mix(0.25, 0.4),
    quiet: mix(0.3, 0.4),
    fam: [
      { f: mix(0.8, 0.62), back: mix(0.55, 0.5) },
      { f: mix(0.62, 0.52) },
      { f: mix(0.58, 0.48) },
      { f: mix(1.15, 0.85) },
    ],
  };
})();
export function load() {
  return (LOAD ||= (async () => {
    const t0 = performance.now();
    const got = knob('solve', 0) === 0 && canWork() ? await fetchBytes('flow') : null;
    const R = got
      ? await fastLater(
          './draft-worker.js',
          { H: got.H, buf: got.buf, opts: OPTS },
          async () => {
            const t1 = performance.now();
            const f = await fetchFlow('flow', { H: structuredClone(got.H), buf: got.buf.slice(0) });
            if (!f) return null;
            const flowMs = performance.now() - t1;
            bakeField(f, OPTS);
            return { F: f, data: DRAFT.data, stats: DRAFT.stats, half: null, flowMs };
          },
          500,
        )
      : null;
    if (R) {
      FLOW = R.F;
      DRAFT.data = R.data;
      DRAFT.ready = true;
      DRAFT.stats = R.stats;
      DRAFT.pushes = FLOW.pushes || [];
      HALF = R.half;
      upload();
      HALF = null;
      DRAFT.stats.flowMs = Math.round(R.flowMs);
      DRAFT.stats.totalMs = Math.round(performance.now() - t0);
      return DRAFT;
    }
    FLOW = (knob('solve', 0) === 0 && (await fetchFlow('flow', got))) || solveFlow({ pushes: PUSHES });
    const t1 = performance.now();
    bakeField(FLOW, OPTS);
    upload();
    DRAFT.stats.flowMs = Math.round(t1 - t0);
    DRAFT.stats.totalMs = Math.round(performance.now() - t0);
    return DRAFT;
  })());
}

let SHOTS = null;
function shots() {
  if (SHOTS) return SHOTS;
  const sites = (W.SITES || []).filter(
    (q) => q.t0 != null && ['perch', 'drip', 'float', 'contact', 'event', 'hang'].includes(q.kind),
  );
  return (SHOTS = (CAM.SHOTS || []).map((s) => {
    const c = CAM.cameraAt((s.t0 + s.t1) / 2),
      site = sites.find((q) => q.t0 < s.t1 - 0.5 && q.t1 > s.t0 + 0.5);
    return {
      name: s.name,
      t0: s.t0,
      t1: s.t1,
      eye: [...c.position, 2 * Math.tan((c.fovY || 0.6) / 2)],
      close: !!site,
      site,
    };
  }));
}
export const shotAt = (t) => {
  const S = shots();
  return S.find((q) => t >= q.t0 && t < q.t1) || S[S.length - 1];
};
export const PER_SHOT = { clearing: 1.4, perch: 0.6, doorway: 1.6, corridor: 0.95, drop: 0.6 };

export const BALANCE = {
  clearing: [1.3, 1.2, 1.25],
  doorway: [1.6, 1.25, 1.25],
  corridor: [1.1, 1.2, 1.1],
  perch: [1, 1, 0.85],
  drop: [1, 1, 0.8],
};

export const EXTRA = { clearing: 1.25, doorway: 1.25, corridor: 0.7 };

export const TONE = { clearing: 0.93, doorway: 0.96, corridor: 1.03 };

const ONE = [1, 1, 1];

function hushAt(i, t) {
  const sh = (W.SHELTERS || [])[i];
  if (!sh) return 0;
  const s = (W.SITES || []).find(
    (q) =>
      q.t0 != null && q.center && Math.hypot(q.center[0] - sh[0], q.center[2] - sh[1]) < 0.5 && q.kind !== 'flight',
  );
  if (!s) return 1;
  return t >= s.t0 - 0.01 && t < s.t1 + 0.01 ? 1 : K.hush;
}

export function write(r, cam, t) {
  DRAFT.gain = K.breath;
  const S = shotAt(t);
  let eye = S ? S.eye : [0, 1.5, 0, 0.8];
  if (
    cam?.position &&
    S &&
    (cam.free || Math.hypot(cam.position[0] - eye[0], cam.position[1] - eye[1], cam.position[2] - eye[2]) > 2.5)
  )
    eye = [...cam.position, 2 * Math.tan((cam.fovY || 0.6) / 2)];
  const close = S?.close && eye === S.eye;
  const own = S && eye === S.eye,
    [bm, bs, bc] = (own && BALANCE[S.name]) || ONE;
  const k = (own ? (PER_SHOT[S.name] ?? 1) : 1) * (close ? K.close : 1);
  const more = close ? 0.5 : (own && EXTRA[S.name]) || 1;
  const on = DRAFT.on && DRAFT.ready ? (K.breath > 1 ? 1 + (K.breath - 1) * more : K.breath) : 0;
  const strong = Math.max(1, on),
    lift = Math.sqrt(strong);
  const tone = Math.max(0, K.tone * ((own && TONE[S.name]) || 1));
  U.set([on, K.amp * bm, K.flutter, K.idle], 0);
  U.set(eye, 4);
  U.set([K.cap * bc * Math.pow(strong, 1.1) * (close ? 0.8 : 1), k, hushAt(0, t), hushAt(1, t)], 8);
  U.set([K.far, K.trail, K.vary, K.flex], 12);
  U.set([strong - 1, K.tilt, K.spray * bs, K.carry * bs], 16);
  U.set(
    [K.sprayFlutter, K.motes * tone, (K.shade * Math.max(0, K.shadow)) / lift, K.turn * Math.pow(strong, 0.75)],
    20,
  );
  U.set([K.limb * bm, K.low + (1 - K.low) * Math.min(1, (strong - 1) * 0.6), K.twist, K.gate / lift], 24);
  if (r.followUni) {
    U.set(r.followUni, 28);
    U[28] *= tone;
  }
  U[31] = 1 - tone;
  return U;
}

const tmp = [0, 0, 0, 0];
export function stir(c, t) {
  if (!DRAFT.on || !DRAFT.ready || !K.shadow) return 0;
  if (shotAt(t)?.close) return 0;
  const sun = W.SUN_DIR || [0.7, 0.7, 0];
  let m = 0;
  for (const dt of [-0.6, 0, 0.6])
    for (const [x, y, z] of [
      [0, 0.5, 0],
      [2.5, 0.5, 0],
      [-2.5, 0.5, 0],
      [0, 0.5, 2.5],
      [0, 0.5, -2.5],
      [sun[0] * 3, sun[1] * 3, sun[2] * 3],
      [sun[0] * 5, sun[1] * 5, 2],
      [sun[0] * 5, sun[1] * 5, -2],
    ])
      m = Math.max(m, bendAt(c[0] + x, c[1] + y, c[2] + z, t + dt, 0, tmp)[3]);
  return sm(0.03, 0.2, m);
}

const F1 = () => (K.follow ? follow : {});
const guard = async (name, fn, dflt) => {
  try {
    return await fn();
  } catch (e) {
    console.warn(`draft ${name} skipped: ` + (e.stack || e));
    return dflt;
  }
};

export const hooks = {
  async env(e, r) {
    load();
    e.draftLast = (parts, ctx) => hooks.last(parts, ctx);
    e.liveShadowGain = (c, t) => stir(c, t);
    await guard('env', () => F1().env?.(e, r));
  },
  async materials(M, e) {
    await guard('materials', () => F1().materials?.(M, e));
  },
  async last(parts, ctx) {
    globalThis.fastNeed?.(new URL('../../assets/draft/flowz.bin', import.meta.url));
    await load();
    if (K.limbs)
      await guard('limbs', async () => {
        const t0 = performance.now();
        const R = rig(parts, ctx);
        LIMBS = R.table.slice();
        upLimbs();
        DRAFT.limbs = { ...R.stats, ms: Math.round(performance.now() - t0) };
      });
    if (F1().last) parts = (await guard('last', () => F1().last(parts, ctx))) || parts;
    return parts;
  },
  object(p, o, e) {
    return F1().object ? F1().object(p, o, e) : o;
  },
  async build(c) {
    const e = c.engine;
    await load();
    e.loadLog?.push('draft ' + JSON.stringify({ ...DRAFT.stats, limbs: DRAFT.limbs }));
    e.draft = {
      K,
      DRAFT,
      field,
      PER_SHOT,
      BALANCE,
      EXTRA,
      TONE,
      shots: shots(),
      limbs: LIMBS,
      rebake(o = {}) {
        if (o.pushes || o.solve) FLOW = solveFlow({ pushes: o.pushes || PUSHES, ...(o.solve || {}) });
        if (o.flow) FLOW = o.flow;
        bakeField(FLOW, { ...OPTS, ...(o.opts || {}) });
        upload();
        return DRAFT.stats;
      },
      set(o) {
        Object.assign(K, o);
        return K;
      },
    };
    const b = F1().build ? await guard('build', () => F1().build(c)) : null;
    return b || { objects: [] };
  },
  async afterLoad(e, r) {
    if (K.crisp > 0) await guard('crisp', () => keepCrisp(r, K.crisp));
    await guard('afterLoad', () => F1().afterLoad?.(e, r));
  },
};
