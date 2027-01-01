import { shade, MK, ROW } from './shade.js';
import { TILES, compileTiles, bakeTiles } from './tiles.js';
import { findPieces, MAXP } from './pieces.js';

const FIRST = 12;
const API = (globalThis.__fine ||= {});

function put(F) {
  if (!F || !F.M) return;
  const q = F.baking ? 1 : API.q,
    v = F.tagged ? Math.max(0, Math.min(1, 1 + q)) : 0;
  F.d.queue.writeTexture(
    { texture: F.M, origin: [0, 0, FIRST] },
    new Uint8Array([Math.round(v * 255), 0, 0, 255]),
    { bytesPerRow: 4 },
    [1, 1, 1],
  );
}
API.q = 1;
API.apply = (q) => {
  API.q = Math.max(-1, Math.min(1, +q || 0));
  put(API.cur);
  const P = globalThis.__fineProduce;
  if (P && P.apply) {
    try {
      P.apply(API.q);
    } catch (e) {}
  }
};
API.cut = () => {};

API.consumer = {
  name: 'fine-textures',
  kind: 'texture',
  weight: 1,
  min: 0,
  max: 0,
  onCut: false,
  rate: 0.5,
  cost: [
    [0, 0],
    [1, 0],
  ],
  cutCost: [
    [0, 0],
    [1, 0],
  ],
  cut: () => API.cut(),
  filmCost: [
    [0, 0],
    [1, 0],
  ],
  filmCostByShot: {
    default: [
      [0, 0],
      [1, 0],
    ],
  },
  apply: (q) => API.apply(q),
};

{
  const G = (globalThis.__geoQ ||= { list: [], q: {} });
  if (G.list && !G.list.some((c) => c.name === API.consumer.name)) G.list.push(API.consumer);
  const q0 = G.q && G.q['fine-textures'];
  if (q0 !== undefined) API.q = Math.max(-1, Math.min(1, +q0 || 0));
}

export function config(S) {
  const o = S && S.opts ? S.opts.fine : undefined;
  if (o === 0 || o === false || o === '0') return null;
  return o && typeof o === 'object' ? o : {};
}

export function arm(S) {
  const cfg = config(S);
  API.on = false;
  const L = globalThis.__lightHooks;
  if (L && L.splices) {
    delete L.splices.fine;
    if (L.splices.lodstall && L.splices.lodstall.inner) L.splices.lodstall = L.splices.lodstall.inner;
  }
  if (!cfg || cfg.mid === 0 || !L || !L.on) return null;
  const K = { ...MK };
  for (const n in MK) if (typeof cfg[n] === 'number') K[n] = cfg[n];
  const F = { cfg, K, spliced: 0, M: null, baking: !!(S.opts && S.opts.platesFast === 0) };
  if (cfg.q !== undefined) API.apply(+cfg.q);
  API.on = true;
  API.F = F;
  const hook = (c, label) => {
    if (label !== 's2-main' || !API.on) return c;
    try {
      const r = shade(c, FIRST, K, !!cfg.tune);
      F.spliced++;
      return r;
    } catch (e) {
      F.err = String(e.message);
      console.warn('fine: ' + e.message);
      return c;
    }
  };
  const ld = globalThis.__lodstall;
  if (ld && ld.on && ld.shared && ld.wantOwn) {
    const shared = ld.shared.inner || ld.shared;
    ld.shared = (x) => {
      shared(x);
      const inner = L.splices.lodstall;
      if (!inner || inner.inner) return;
      const both = (c, label) => hook(inner(c, label) || c, label);
      both.inner = inner;
      L.splices.lodstall = both;
    };
    ld.shared.inner = shared;
  } else L.splices.fine = hook;
  return F;
}

let spareT = null,
  kept = null;
export function spare() {
  const t = spareT;
  spareT = null;
  return t && Promise.resolve(t);
}
export function keep(t) {
  if (API.cur) kept = t;
  return t;
}
export async function guard(make) {
  const F = API.cur;
  if (!F) return make();
  try {
    const r = await make();
    kept = null;
    F.pending = null;
    return r;
  } catch (e) {
    if (!F.spliced) throw e;
    console.warn('fine: off (' + String(e && e.message).slice(0, 200) + ')');
    API.err = String(e && e.message);
    API.on = false;
    API.cur = null;
    let T = null;
    try {
      T = await F.pending;
    } catch (e2) {}
    if (F.M && API.dispose) API.dispose();
    for (const k of ['stats', 'set', 'ready', 'tune', 'dispose']) delete API[k];
    if (kept) {
      kept.destroy();
      kept = null;
    }
    spareT = T && F.grown ? null : T;
    return make();
  }
}

export function begin(F, d, texP) {
  const t0 = performance.now();
  let C = null;
  try {
    C = compileTiles(d);
  } catch (e) {}
  return (F.pending = texP.then(async (T) => {
    try {
      return await grow(F, d, T, C, t0);
    } catch (e) {
      console.warn('fine: off (' + e.message + ')');
      API.on = false;
      F.M = null;
      return T;
    }
  }));
}
async function grow(F, d, T, C, t0) {
  const M0 = T.M;
  if (M0.depthOrArrayLayers !== FIRST || M0.width !== 1024) {
    API.on = false;
    return T;
  }
  const M = d.createTexture({
    label: 'surfM',
    size: [1024, 1024, FIRST + 1 + TILES.length],
    format: 'rgba8unorm',
    mipLevelCount: M0.mipLevelCount,
    usage: 1 | 2 | 4 | 8 | 16,
  });
  const e = d.createCommandEncoder();
  for (let m = 0; m < M0.mipLevelCount; m++)
    e.copyTextureToTexture({ texture: M0, mipLevel: m }, { texture: M, mipLevel: m }, [1024 >> m, 1024 >> m, FIRST]);
  d.queue.submit([e.finish()]);
  try {
    await bakeTiles(d, M, FIRST + 1, C || compileTiles(d));
  } catch (err) {
    M.destroy();
    throw err;
  }
  F.M = M;
  F.d = d;
  F.grown = true;
  F.loadMs = performance.now() - t0;
  const tune = (o) => {
    Object.assign(F.K, o || {});
    const b = new Uint8Array(4 * Object.keys(MK).length);
    Object.keys(MK).forEach((n, i) => {
      b[i * 4] = Math.round(Math.max(0, Math.min(1, F.K[n] / 3)) * 255);
    });
    d.queue.writeTexture({ texture: M, origin: [1, 0, FIRST] }, b, { bytesPerRow: b.length }, [b.length / 4, 1, 1]);
    return { ...F.K };
  };
  if (F.cfg.tune) tune();
  put(F);
  Object.assign(API, {
    stats: () => ({
      loadMs: Math.round(F.loadMs),
      spliced: F.spliced,
      pieces: F.pieces || null,
      pieceMs: F.pieceMs,
      q: API.q,
      tilesMB: +(((TILES.length + 1) * 1024 * 1024 * 16) / 3 / 1e6).toFixed(1),
    }),
    set: () => {},
    ready: () => Promise.resolve(null),
    tune,
    dispose: () => {
      if (!F.M) return;
      F.M.destroy();
      F.M = null;
      API.on = false;
      API.cur = null;
    },
  });
  M0.destroy();
  return { ...T, M };
}

export function tag(F, D) {
  if (!F || !F.M) return;
  try {
    const t0 = performance.now(),
      P = findPieces(D),
      per = 1024,
      rows = Math.ceil(P.rec.length / per);
    if (ROW + rows > 1024 || P.n > MAXP) return;
    const b = new Float32Array(rows * per);
    b.set(P.rec);
    F.d.queue.writeTexture(
      { texture: F.M, origin: [0, ROW, FIRST] },
      new Uint8Array(b.buffer),
      { bytesPerRow: per * 4 },
      [per, rows, 1],
    );
    F.pieces = P.stats;
    F.pieceMs = Math.round(performance.now() - t0);
    F.tagged = true;
    put(F);
  } catch (e) {
    console.warn('fine: ' + e.message);
  }
}
