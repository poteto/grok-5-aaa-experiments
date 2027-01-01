import { routeGrid, STORE } from './route.js';
import { PARAMS, KEYS, ROWS, L0, S0, shadeCode, riseCode } from './shade.js';
import { readBody, legCross } from './body.js';
import { buildFooting } from './ground.js';
import { clamp, ss } from './util.js';

const st = { on: false, log: [] };

async function findTracks() {
  try {
    const core = await import('../core.js');
    return core.EXTS?.find((e) => e.name === 'tracks') || null;
  } catch {
    return null;
  }
}

function reshape(cache, ctx) {
  const { W, fox, height, t1, seed, makeCache } = ctx;
  const A = st.A0?.steps
    ? st.A0
    : readBody(W, height, t1, -0.5, { edit: st.edit || { t0: 0, t1 }, impact: fox?.impact });
  st.A = A;
  if (!A.steps.length || st.o.ground === false) return;
  let stances = [];
  try {
    stances = W.physics?.stances || [];
  } catch {}
  const B = [st.o.ground || {}, ...(st.o.alt || []).map((a) => ({ ...st.o.ground, ...a }))].map((p) =>
    buildFooting(A, cache, { seed, makeCache, stances, params: p }),
  );
  const n0 = cache.data.length / 1024,
    NT = cache.tnx * cache.tnz;
  let total = cache.data.length;
  for (const b of B) total += b.cache.data.length - cache.data.length;
  const data = B.length === 1 ? B[0].cache.data : new Uint32Array(total);
  if (B.length > 1) data.set(cache.data);
  const G = {
    x0: cache.x0,
    z0: cache.z0,
    cell: cache.cell,
    nx: cache.nx,
    nz: cache.nz,
    tnx: cache.tnx,
    tnz: cache.tnz,
  };
  let at = n0;
  const touched = new Set();
  const sets = B.map((b) => {
    const off = at - n0;
    for (const t of b.touched) touched.add(t);
    if (B.length === 1) return b.cache;
    data.set(b.cache.data.subarray(cache.data.length), at * 1024);
    at += (b.cache.data.length - cache.data.length) / 1024;
    return makeCache({
      ...G,
      tileOff: b.cache.tileOff,
      keyT: b.cache.keyT,
      keyI: Uint32Array.from(b.cache.keyI, (i) => (i >= n0 ? i + off : i)),
      data,
    });
  });
  const host = makeCache({ ...G, tileOff: cache.tileOff, keyT: cache.keyT, keyI: cache.keyI, data });
  sets.push(host);
  let { tileOff, keyT, keyI } = sets[0];
  if (B.length > 1) {
    const off = new Uint32Array(NT + 1),
      T = [],
      I = [];
    for (let ti = 0; ti < NT; ti++) {
      off[ti] = T.length;
      const s = sets.find((s) => s.tileOff[ti + 1] > s.tileOff[ti]);
      if (s)
        for (let k = s.tileOff[ti]; k < s.tileOff[ti + 1]; k++) {
          T.push(s.keyT[k]);
          I.push(s.keyI[k]);
        }
    }
    off[NT] = T.length;
    tileOff = off;
    keyT = Float32Array.from(T.length ? T : [0]);
    keyI = Uint32Array.from(I.length ? I : [0]);
  }
  const prev = cache.seek,
    prevO = cache.offset,
    prevS = cache.sample,
    prevC = cache.cellAt,
    chained = !!cache.chained,
    z = n0;
  Object.assign(cache, { tileOff, keyT, keyI, data, chained: true });
  Object.assign(st, { sets, B, cur: 0 });
  cache.seek = (ti, t) =>
    touched.has(ti) ? sets[st.cur].seek(ti, t) || [z, z, 0] : chained ? prev(ti, t) : host.seek(ti, t);
  cache.offset = chained ? prevO : host.offset;
  cache.sample = chained ? prevS : host.sample;
  cache.cellAt = chained ? prevC : host.cellAt;
  cache.stats = { ...cache.stats, footing: B[0].stats };
}

export const ext = {
  name: 'footing',
  order: 20,
  knobs: { k: 1 },
  data: ROWS,
  store: STORE,
  async early(ctx, api) {
    const o = ctx.options?.footing;
    Object.assign(st, {
      on: o !== false,
      o: o && typeof o === 'object' ? o : {},
      live: true,
      log: [],
      grid: null,
      zone: [0, 0, 0, 0],
      ready: false,
      t: null,
      sets: null,
      cur: 0,
      A: null,
      A0: null,
      B: null,
      stats: null,
      shown: -1,
    });
    Object.assign(api.params, PARAMS, st.o.shade || {}, { geo: 0 });
    api.data(0, [0, 0, 0, 0]);
    if (!st.on) return;
    try {
      const L = await import('../../world/layout.js');
      st.edit = ctx.options?.fullClock ? null : L.CUT || L.EDIT;
    } catch {}
    const tr = await findTracks();
    if (tr?.snow && !tr.__ft) {
      const f = tr.snow;
      tr.__ft = true;
      tr.snow = function (c, x) {
        const r = f.call(this, c, x);
        try {
          const w = { world: {} };
          tr.create(w, { params: {}, data() {} });
          st.A0 = w.world.tracks?.A || null;
        } catch {}
        return r;
      };
    }
  },
  snow(cache, ctx) {
    if (!st.on || !cache?.data || !cache.seek) return cache;
    try {
      st.grid = routeGrid(cache, st.o.route || {});
    } catch (e) {
      console.warn('footing route skipped', e?.message || e);
      st.grid = null;
    }
    const Z = cache.zone,
      I = ctx.fox?.impact?.position;
    st.zone = Z?.r > 0 ? [Z.x, Z.z, Z.r, 0] : I ? [I[0], I[2], 0.7, 0] : [0, 0, 0, 0];
    st.ready = true;
    try {
      reshape(cache, ctx);
    } catch (e) {
      console.warn('footing reshape skipped', e?.stack || e);
      st.sets = null;
    }
    st.stats = { ...(st.grid?.stats || {}), ...(st.sets ? st.B[0].stats : {}) };
    console.log('footing', JSON.stringify(st.stats));
    return cache;
  },
  shader(code, label) {
    if (st.sets && label === 'clods')
      return code.includes('fn clodAt(') ? code.replace('fn clodAt(', () => riseCode() + 'fn clodAt(') : code;
    if (!st.ready || label !== 'snowSurface') return code;
    return shadeCode(code, st.log);
  },
  create(ctx, api) {
    ctx.world.footing = { stats: st.stats, swells: st.B?.[0].swells };
    if (st.log.length) console.warn('footing splices missing', st.log.join(' | '));
    if (!st.ready) {
      api.params.k = 0;
      return;
    }
    if (st.grid) {
      api.store(0, st.grid.data);
      st.grid = null;
    }
    api.data(1, st.zone);
    this.update(null, api);
  },
  off(on, api) {
    st.live = on;
    this.update(null, api);
  },
  update(f, api) {
    if (!st.ready) return;
    const P = api.params,
      k = st.live ? clamp(+P.k || 0, 0, 1) : 0,
      g = Math.round(+P.geo || 0);
    let B = null;
    if (st.sets) {
      const last = st.sets.length - 1;
      st.cur = k <= 0 || g < 0 ? last : clamp(g, 0, last - 1);
      B = st.B[clamp(g, 0, last - 1)];
    }
    const sw = B && g >= 0 ? B.swells : [];
    if (st.shown !== st.cur) {
      st.shown = st.cur;
      const bb = [1e9, 1e9, -1e9, -1e9];
      sw.forEach((s, i) => {
        api.data(S0 + i, s);
        bb[0] = Math.min(bb[0], s[0] - s[2]);
        bb[1] = Math.min(bb[1], s[1] - s[2]);
        bb[2] = Math.max(bb[2], s[0] + s[2]);
        bb[3] = Math.max(bb[3], s[1] + s[2]);
      });
      api.data(L0 + 5, bb);
    }
    api.data(0, [k, sw.length, 0, 0]);
    for (let i = 0; i < KEYS.length; i += 4)
      api.data(
        2 + (i >> 2),
        [0, 1, 2, 3].map((j) => +P[KEYS[i + j]] || 0),
      );
    if (f) st.t = f.time;
    const A = st.A,
      t = st.t,
      Z = st.zone;
    if (!A?.feet || t == null || k <= 0) {
      api.data(L0 + 4, [0, 0, 0, 0]);
      return;
    }
    const out = (x, z) => (Z[2] > 0 ? ss(Z[2] * 0.8, Z[2] * 1.2, Math.hypot(x - Z[0], z - Z[1])) : 1);
    let cx = 0,
      cz = 0,
      R = 0,
      w = 0;
    const C = [];
    for (let j = 0; j < 4; j++) {
      const ft = A.feet[j];
      if (!ft) {
        api.data(L0 + j, [0, 0, 0, 0]);
        continue;
      }
      const s = A.footAt(ft, t),
        c = legCross(A, ft, t);
      let x = c[0],
        z = c[1],
        h = 0;
      if (B && B.K.sink > 0)
        for (const q of B.list) {
          if (q.s.f !== ft || !(q.sink > 0) || t <= q.on || t > q.off + B.K.fall) continue;
          const v =
            (q.sink / B.K.sink) *
            Math.min(1, (1 - Math.exp(-(t - q.on) / B.K.tau)) / 0.86) *
            (1 - ss(q.off, q.off + B.K.fall, t));
          if (v > h) {
            h = v;
            const m = ss(q.off - 0.06, q.off, t);
            x = c[0] + (q.x - c[0]) * m;
            z = c[1] + (q.z - c[1]) * m;
          }
        }
      const o = out(x, z),
        d = clamp((s[3] - 0.005) / 0.03, 0, 1) * o;
      C.push([x, z]);
      w = Math.max(w, d, Math.min(1, h) * o);
      api.data(L0 + j, [x, z, d, g < 0 ? 0 : Math.min(1, h)]);
    }
    for (const c of C) {
      cx += c[0] / C.length;
      cz += c[1] / C.length;
    }
    for (const c of C) R = Math.max(R, Math.hypot(c[0] - cx, c[1] - cz));
    R += 0.5;
    api.data(L0 + 4, [cx, cz, C.length ? R * R : 0, C.length ? w * out(cx, cz) : 0]);
  },
};
