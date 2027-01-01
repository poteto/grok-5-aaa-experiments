import { MAT, Geo } from '../../../station/geo.js';
import { WORLD, LOOP, wrapSim } from '../../../core/world.js';

const ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const TURFY = new Set(['turf', 'foliage', 'grass']);
const TAKEN = new WeakMap();
export const ENV = {
  dir: WORLD.wind.dir,
  speed: WORLD.wind.speed,
  loop: WORLD.loop ?? LOOP,
  looping: WORLD.looping !== false,
};
export const clock = (t) => (ENV.looping ? wrapSim(t) : Math.min(ENV.loop * 0.99999, Math.max(0, t)));
const xf = (T, x, y, z, o) => {
  o[0] = T[0] * x + T[1] * y + T[2] * z + T[3];
  o[1] = T[4] * x + T[5] * y + T[6] * z + T[7];
  o[2] = T[8] * x + T[9] * y + T[10] * z + T[11];
  return o;
};

export function readTurf(ctx) {
  const S = ctx.services.station,
    core = ctx.services.physics;
  if (!S || !S.world) return null;
  const W = S.world,
    opt = (ctx.options || {}).soft || {};
  const tris = [],
    discs = [];
  for (const m of W.meshes || []) {
    const g = m.geo;
    if (!g || !g.nv || !g.b) continue;
    const all = m.soft === 'foliage',
      m0 = g.b[24];
    if (m.inst) {
      if (!(all || m0 === MAT.GRASS || m0 === MAT.TURF)) continue;
      const [lo, hi] = g.bounds(),
        r = Math.max(0.3, Math.min(1.5, 0.5 * Math.max(hi[0] - lo[0], hi[2] - lo[2])));
      for (let o = 0; o < m.inst.length; o += 16) {
        const a = m.inst,
          sc = Math.hypot(a[o], a[o + 4], a[o + 8]);
        discs.push(a[o + 3], a[o + 7], a[o + 11], r * sc);
      }
      continue;
    }
    const { f, b, idx, ni } = g;
    for (let t = 0; t < ni; t += 3) {
      const i = idx[t],
        k = b[i * 32 + 24] & 31;
      if (k !== MAT.TURF && k !== MAT.GRASS && !all) continue;
      for (let q = 0; q < 3; q++) {
        const o = idx[t + q] * 8;
        tris.push(f[o], f[o + 1], f[o + 2]);
      }
    }
  }
  for (const a of anchorsOf(W, core, opt))
    if (TURFY.has(a.type)) discs.push(a.pos[0], a.pos[1], a.pos[2], a.width ?? a.radius ?? 5);
  const H = S.top || S.ground,
    G = S.ground || S.top;
  const kind = W.info?.surfaceKind,
    cells = [];
  if (!tris.length && !discs.length && typeof kind === 'function' && G) {
    const e = WORLD.ext || 128,
      st = Math.max(1, e / 128);
    for (let x = -e + st / 2; x < e; x += st)
      for (let z = -e + st / 2; z < e; z += st) if (kind(x, z) === 2 || kind(x, z) === 'turf') cells.push(x, z);
  }
  return {
    tris: new Float32Array(tris),
    discs,
    top: H ? (x, z) => H.at(x, z) : () => -1e9,
    region: cells.length
      ? {
          cells,
          step: Math.max(1, (WORLD.ext || 128) / 128),
          at: (x, z) => {
            const k = kind(x, z);
            return k === 2 || k === 'turf' ? G.at(x, z) : null;
          },
        }
      : null,
  };
}

const PINNY = new Set(['rope', 'cloth', 'cover', 'pin', 'anchor', 'fixing', 'attach']);
function anchorsOf(W, core, opt) {
  const em = (W.emitters || []).filter((a) => a && (TURFY.has(a.type) || PINNY.has(a.type)));
  const src =
    W.info?.anchors && !Array.isArray(W.info.anchors)
      ? Object.entries(W.info.anchors).map(([id, a]) => (Array.isArray(a) ? { id, pos: a } : { id, ...a }))
      : W.info?.anchors;
  const out = [];
  for (const a of [src, em, core?.anchors, opt.anchors].flatMap((q) => (Array.isArray(q) ? q : []))) {
    if (!a || !a.pos || a.pos.length < 3) continue;
    out.push(a);
    if (a.to && a.to.length >= 3 && !TURFY.has(a.type)) out.push({ ...a, pos: a.to, to: null });
  }
  return out;
}

export function usableField(f) {
  return f &&
    f.m &&
    f.m.length >= 32 &&
    f.m.length % 8 === 0 &&
    Number.isFinite(f.dx) &&
    f.speed > 0 &&
    (f.modes === undefined || f.modes * 8 === f.m.length)
    ? f
    : null;
}

export function readWind(ctx) {
  const core = ctx.services.physics || {},
    f = usableField(core.windField);
  const spatial = !f && typeof core.wind === 'function' ? (x, y, z, t, o) => core.wind(x, y, z, t, o) : null;
  return { ...ENV, field: f, spatial };
}

export function takeSoftMeshes(world, options) {
  if (
    !world?.meshes ||
    options?.soft === false ||
    options?.soft?.bodies === false ||
    String(options?.skip || '')
      .split(',')
      .includes('physics.soft')
  )
    return;
  const keep = [],
    taken = [];
  for (const m of world.meshes) {
    const g = m.geo,
      cnt = m.inst ? m.inst.length / 16 : 1;
    if (!g?.nv || (m.soft !== 'rope' && m.soft !== 'cloth') || taken.length + cnt > 12 || g.nv > 30000) {
      keep.push(m);
      continue;
    }
    for (let q = 0; q < cnt; q++) {
      const T = m.inst ? m.inst.subarray(q * 16, q * 16 + 12) : ID,
        out = new Geo(g.nv),
        p = [0, 0, 0];
      out.nv = g.nv;
      new Uint8Array(out.buf).set(new Uint8Array(g.buf, 0, g.nv * 32));
      for (let t = 0; t < g.ni; t += 3) out.tri(g.idx[t], g.idx[t + 1], g.idx[t + 2]);
      if (m.inst)
        for (let i = 0; i < g.nv; i++) {
          out.f.set(xf(T, g.f[i * 8], g.f[i * 8 + 1], g.f[i * 8 + 2], p), i * 8);
          const b = i * 32 + 12,
            a = g.s[b] / 127,
            c = g.s[b + 1] / 127,
            d = g.s[b + 2] / 127;
          const n = [0, 4, 8].map((r) => T[r] * a + T[r + 1] * c + T[r + 2] * d),
            l = Math.hypot(...n) || 1;
          for (let j = 0; j < 3; j++) out.s[b + j] = Math.round((n[j] / l) * 127);
        }
      const sway = new Float32Array(g.nv);
      for (let i = 0; i < g.nv; i++) sway[i] = Math.max(0, g.s[i * 32 + 15] / 127);
      taken.push({ kind: m.soft, name: m.name || m.soft, geo: out, sway, params: m.softParams || {} });
    }
  }
  if (taken.length) {
    world.meshes = keep;
    TAKEN.set(world, taken);
  }
}
export function readBodies(ctx) {
  const W = ctx.services.station?.world,
    list = W && TAKEN.get(W);
  if (!list) return null;
  const core = ctx.services.physics || {},
    opt = (ctx.options || {}).soft || {};
  return {
    list,
    loop: ENV.loop,
    looping: ENV.looping,
    clock,
    anchors: anchorsOf(W, core, opt).filter((a) => !TURFY.has(a.type)),
    addBody: typeof core.addBody === 'function' ? (d) => core.addBody(d) : null,
    depth: (x, y, z, r) => (core.contact ? core.contact(x, y, z, r).depth : -1),
  };
}
