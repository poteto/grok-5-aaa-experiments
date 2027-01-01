import { pack, gpuMesh } from '../core/pack.js';
import { buildMat, LOOK } from './build.js';
import { carry, unpack } from './carry.js';
import { loadField, liveField, tileSet, narrow, sees } from '../core/tiles.js';

export const HOOKS = {
  '/vlod/content/act/mat/index.js': [
    [
      'return { node, mat, gpu, J, B, L, F, dispose, tool };',
      'globalThis.__fgMat = { F, L, top, base: base.get, baseG: base, topG: H, T, tool, mat, node, gpu, O, sun: d }; return { node, mat, gpu, J, B, L, F, dispose, tool };',
    ],
  ],
};

const MACRO = ['s4', 's6', 's7'];
const max0 = (d) => Math.max(d, 1e-4);

export async function install(ctrl, api) {
  const D = globalThis.__fgMat,
    vl = api.vlod,
    r = ctrl.renderer;
  const A = vl.assets.find((a) => a.id === 'act/mat');
  const host = r._actDense && D && r._actDense.byNode.get(D.node);
  if (!D || !A || !host) return null;
  const { GpuMesh } = await api.imp('engine/mesh.js');
  const C = D.F.C,
    dims = [704, 576, -C.w / 2, -C.d / 2, C.w / 704];
  const load = () => loadField(new URL('./felt.bin', import.meta.url), ...dims).catch(() => null);
  let stored = await load();
  let q = 1,
    set = null,
    dead = false,
    on = false,
    bytes = 0,
    ms = 0,
    live = false,
    look = { ...LOOK },
    worker = null,
    reachK = 1;
  const put = (B) => {
    const gpu = gpuMesh(r, GpuMesh, B.pk, 'finegeo.mat', D.node.mesh.bounds);
    set = tileSet(r, vl.inner.D, gpu, B.I, B.tiles);
    set.keep = B.keep;
    B.pk.data = null;
    stored = null;
    bytes = gpu.bytes + B.tiles.reduce((s, t) => s + Math.max(...t.lv.map((l) => l[1] + (l[2] || 0))), 0) * 4;
    set.full = B.tiles.reduce((s, t) => s + (t.lv[0][1] + t.lv[0][2]) / 3, 0);
    r.state.reset();
  };
  const source = () => {
    const H = stored ? null : liveField(ctrl, 1, ...dims);
    live = !!H;
    return H || stored;
  };
  const make = () => {
    const t0 = performance.now(),
      B = buildMat(unpack(carry(D)), source(), look);
    put({ pk: pack(B.mesh), I: narrow(B.mesh.indices, B.tiles), tiles: B.tiles, keep: B.keep });
    ms = performance.now() - t0;
  };
  const makeAside = () =>
    new Promise((ok) => {
      const end = (v) => {
        if (worker) worker.terminate();
        worker = null;
        ok(v);
      };
      try {
        const H = source();
        worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
        worker.onmessage = (e) => end(e.data);
        worker.onerror = (e) => {
          if (e.preventDefault) e.preventDefault();
          end({ error: e.message || 'worker failed' });
        };
        worker.postMessage({ P: carry(D), H: H && { g: H.g, w: H.w, h: H.h, x0: H.x0, z0: H.z0, tx: H.tx }, look });
      } catch (e) {
        end({ error: e.message });
      }
    }).then((B) => {
      if (dead || set) return;
      if (B.error) make();
      else {
        put(B);
        ms = B.ms;
      }
    });
  const apply0 = A.desc.apply,
    draw0 = host.draw,
    outer = r._drawItem;
  A.desc.apply = function (c, a) {
    const got = apply0.call(this, c, a);
    on = false;
    if (api.S && api.S.share) api.S.share();
    if (dead || q <= 0.001 || !host.on || !host.c || c.fixed != null) return got;
    if (MACRO.includes(host.c.shot)) return got;
    try {
      if (!set) return got;
      const v = c.view,
        E = v.eye,
        tau = 3 * Math.pow((0.7 * reachK) / 3, q),
        reach = 0.12 * Math.pow(0.5 / 0.12, q);
      let near = 1e9;
      for (const t of set.tiles)
        if (sees(v.planes, t.c, t.r))
          near = Math.min(
            near,
            Math.max(Math.hypot(t.c[0] - E[0], t.c[1] - E[1], t.c[2] - E[2]) - t.r * 0.5, 1) / v.ppu,
          );
      if (near > reach) return got;
      const fp = (t) => Math.max(Math.hypot(t.c[0] - E[0], t.c[1] - E[1], t.c[2] - E[2]) - t.r * 0.5, 1) / v.ppu;
      const n = set.select(
        (t) => {
          if (!sees(v.planes, t.c, t.r)) return -1;
          if (c.full || api.force) return 0;
          const al = fp(t) * tau;
          return t.err[0] > al ? 0 : t.err[1] > al ? 1 : 2;
        },
        (t, l) => {
          const d = max0((fp(t) * tau) / 0.7),
            kept = (0.11 / d) ** 2,
            own = (0.03125 / d) ** 2;
          const share = kept < 1 ? kept * set.keep : set.keep + (1 - set.keep) * Math.min(1, own);
          let lo = 0,
            hi = t.keys.length;
          while (lo < hi) {
            const m = (lo + hi) >> 1;
            if (t.keys[m] < share) lo = m + 1;
            else hi = m;
          }
          return lo ? t.ends[lo - 1] : 0;
        },
      );
      on = n > 0;
      if (on) {
        a.drawn = n;
        return n;
      }
    } catch (e) {
      dead = true;
      console.warn('[finegeo] mat: ' + e.message);
    }
    return got;
  };
  const mine = function (it, pass, lis) {
    if (
      on &&
      it.node === D.node &&
      host.on &&
      host.c &&
      A.on &&
      !A.resting &&
      (pass === 'main' || pass === 'prepass')
    ) {
      const c = host.c,
        mat =
          pass === 'main' && c.look === 'final'
            ? D.mat
            : c.look === 'final' || pass !== 'main'
              ? it.material
              : c.look === 'clay'
                ? c.clay
                : c.levelMat(0);
      const map = r._actDense.byNode;
      map.delete(D.node);
      try {
        return vl.inner.D.draw(outer, this, it, set.m, mat, pass, lis);
      } finally {
        map.set(D.node, host);
      }
    }
    return outer.call(this, it, pass, lis);
  };
  r._drawItem = mine;
  return {
    name: 'mat',
    weight: 1.5,
    cost: [
      [0, 0],
      [0.5, 0.2],
      [1, 0.5],
    ],
    async ready() {
      if (!set && !dead)
        try {
          await makeAside();
        } catch (e) {
          dead = true;
          console.warn('[finegeo] mat: ' + e.message);
        }
    },
    apply(v) {
      q = v;
    },
    share(here) {
      reachK = (here && api.S.matTau && api.S.matTau[here]) || 1;
    },
    gpu: () => set && set.m.base,
    async rebuild(o) {
      Object.assign(look, o);
      stored = await load();
      if (dead) return;
      if (set) set.free();
      set = null;
      make();
    },
    stats: () => ({
      tris: on && set ? set.tris : 0,
      fine: set ? set.full : 0,
      baseTris: 148650,
      gpuMB: bytes / 1e6,
      clusters: set ? set.tiles.length : 0,
      ms: Math.round(ms),
      live,
    }),
    dispose() {
      if (worker) worker.terminate();
      A.desc.apply = apply0;
      on = false;
      if (r._drawItem === mine) r._drawItem = outer;
      void draw0;
      if (set) set.free();
      set = null;
      dead = true;
      if (globalThis.__fgMat === D) globalThis.__fgMat = null;
    },
  };
}
