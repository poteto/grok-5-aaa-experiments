import { FIELD } from '../../modules/force/pw/field.js';
import { ROUTE } from '../../film/core/ground.js';
import { sun as SUN } from '../../film/core/layout.js';
import { buildStage, family, SHOTS, worldMap } from './stage.js';
import { look } from './util.js';
import { pack } from './pack.js';
import { ext as LIGHT } from '../light/ext.js';
import { K, O, KEYS, ROWS, code, WN, STORE, OFF, ML } from './shade.js';

const st = { S: null, D: null, api: null, W: null, shots: SHOTS, held: false };

function push(cam, t) {
  const o = st.api.params.o,
    row = [0, 0, 0, 0],
    W = st.W;
  for (let j = 0; j < (ROWS - 3) * 4; j++) {
    row[j & 3] = j < KEYS.length ? +o[KEYS[j]] || 0 : 0;
    if ((j & 3) === 3) st.api.data(3 + (j >> 2), row);
  }
  let id = cam?.shotId;
  if (id === undefined && W?.film?.shotAt && t !== undefined) {
    try {
      id = W.film.shotAt(t)?.id;
    } catch (e) {}
  }
  const fam = id !== undefined ? family(id) : cam && cam.position[2] < 6 && cam.position[1] < 1.2 ? 1 : 0;
  const s = st.shots[id] || [1, 1, 1, 0];
  st.api.data(0, [W?.light?.state?.metering ? 0 : 1, fam, s[0] ?? 1, s[1] ?? 1]);
  st.api.data(1, [s[2] ?? 1, s[3] ?? 0, s[4] ?? 1, s[5] ?? 1]);
  st.api.data(2, [s[6] ?? 1, s[7] ?? 1, s[8] ?? 1, s[9] ?? 1]);
}

function holdShadows() {
  if (!LIGHT?.create || LIGHT.__pwsoft) return;
  const make = LIGHT.create;
  LIGHT.__pwsoft = true;
  LIGHT.create = async function (ctx, api) {
    const T = ctx.world.terrain;
    if (!st.D || !T?.height) return make.call(this, ctx, api);
    const h = T.height,
      { D, n, ts, h0 } = st.D;
    T.height = (x, z) =>
      h(x, z) - (Math.max(Math.abs(x), Math.abs(z)) < h0 ? look(D, n, (x + h0) / ts - 0.5, (z + h0) / ts - 0.5) : 0);
    try {
      return await make.call(this, ctx, api);
    } finally {
      T.height = h;
    }
  };
}

function holdHorizon(dev, A, D, n, share) {
  const q = dev?.queue;
  if (!q || !dev.createTexture) return;
  const write = q.writeTexture,
    make = dev.createTexture,
    submit = q.submit;
  let tex = null,
    armed = false;
  const done = () => {
    delete q.writeTexture;
    delete dev.createTexture;
    delete q.submit;
  };
  const put = (data) => write.call(q, { texture: tex }, data, { bytesPerRow: n * 4 }, [n, n]);
  q.writeTexture = function (dst, data, ...rest) {
    if (!tex && data === A) tex = dst.texture;
    return write.call(this, dst, data, ...rest);
  };
  dev.createTexture = function (desc) {
    if (tex && !armed && desc?.label === 'snowHorizon') {
      const B = new Float32Array(A.length);
      for (let i = 0; i < A.length; i++) B[i] = A[i] - D[i] * (1 - share);
      put(B);
      armed = true;
    }
    return make.call(this, desc);
  };
  q.submit = function (...args) {
    const r = submit.apply(this, args);
    if (armed) {
      put(A);
      st.held = true;
      done();
    }
    return r;
  };
  st.unhook = () => {
    if (armed && !st.held) put(A);
    done();
  };
}

function catchCover(dev) {
  if (!dev?.createBuffer || st.tap) return;
  const own = Object.prototype.hasOwnProperty.call(dev, 'createBuffer'),
    make = dev.createBuffer;
  const tap = function (d) {
    const buf = make.call(dev, d);
    if (d?.label === 'coverInst' && d.mappedAtCreation) {
      const get = buf.getMappedRange.bind(buf),
        un = buf.unmap.bind(buf);
      let r = null;
      buf.getMappedRange = (...a) => (r = get(...a));
      buf.unmap = () => {
        try {
          if (r) st.cover = { buf, F: new Float32Array(r.slice(0)) };
        } catch (e) {}
        delete buf.getMappedRange;
        delete buf.unmap;
        return un();
      };
      st.tap?.();
    }
    return buf;
  };
  dev.createBuffer = tap;
  st.tap = () => {
    if (dev.createBuffer === tap) {
      if (own) dev.createBuffer = make;
      else delete dev.createBuffer;
    }
    st.tap = null;
  };
}
function raiseCover(dev, W, S, share) {
  const { buf, F } = st.cover,
    N = W.cover?.gen?.stats?.instances;
  if (!N || F.length !== N * 16) return 0;
  const U = new Uint32Array(F.buffer);
  let n = 0;
  for (let i = 0; i < N; i++) {
    const q = i * 16,
      x = F[q],
      z = F[q + 2];
    if (x < S.x0 || z < S.z0 || x > S.x0 + S.size || z > S.z0 + S.size) continue;
    let d = S.delta(x, z);
    if (d < 0.005) continue;
    const h = (((U[q + 14] >> 16) & 255) / 255) * 4;
    const r = h ? 0.12 : 0.2;
    d = Math.min(d, 0.5 * (d + Math.min(S.delta(x + r, z), S.delta(x - r, z), S.delta(x, z + r), S.delta(x, z - r))));
    F[q + 1] += d * (h ? share * (1 - 0.4 * Math.min(1, h / 1.2)) : 1);
    n++;
  }
  if (n) dev.queue.writeBuffer(buf, 0, F);
  return n;
}

function sightLines(F) {
  try {
    const out = [];
    for (const s of F?.shots || []) {
      const a = Math.max(s.t0, F.cut?.t0 ?? s.t0),
        b = Math.min(s.t1, F.cut?.t1 ?? s.t1);
      let last = null;
      for (let t = a + 0.02; t < b; t += 0.2) {
        const c = s.at(t).position,
          p = F.foxAt(t);
        if (!c || !p) continue;
        const e = [s.id, c[0], c[1], c[2], p[0], p[2]];
        if (last && Math.hypot(last[1] - e[1], last[3] - e[3]) + Math.hypot(last[4] - e[4], last[5] - e[5]) < 0.35)
          continue;
        out.push((last = e));
      }
    }
    return out.length > 8 && out.some((e) => family(e[0]) === 1) ? out : null;
  } catch (e) {
    return null;
  }
}

export const ext = {
  name: 'pwsoft',
  order: 20,
  knobs: { ...K },
  data: ROWS,
  store: STORE,
  early(ctx, api) {
    st.api = api;
    st.S = st.D = null;
    st.W = ctx.world;
    st.held = false;
    const o = ctx.options.pwsoft,
      cfg = o && typeof o === 'object' ? o : {};
    api.params.o = { ...O };
    for (const [k, v] of Object.entries(cfg.o || {})) if (k in O) api.params.o[k] = v;
    st.shots = { ...SHOTS, ...(cfg.shots || {}) };
    push();
    if (o === false || o === 0) return;
    const sun = ctx.renderer?.sun?.dir || SUN.dir;
    holdShadows();
    st.cover = null;
    st.cfg = cfg;
    if (cfg.raise !== 0) {
      try {
        catchCover(ctx.renderer?.device || api.renderer?.device);
      } catch (e) {}
    }
    FIELD.add({
      name: 'pwsoft',
      order: 0,
      ...code(),
      late(g, c) {
        const t0 = performance.now();
        const { n, ts, h0, A } = g;
        const Wc = (c || ctx).world,
          T = Wc.terrain;
        st.lift = (x, z) => (typeof T?.pwLift === 'function' ? +T.pwLift(x, z) || 0 : 0);
        const S = (st.S = buildStage(
          {
            ground: (x, z) => A[g.ix(z) * n + g.ix(x)],
            routeDist: g.routeDist,
            route: ROUTE,
            world: Wc,
            sun,
            lift: st.lift,
            raised: !!st.cover,
            sight: (st.sight = sightLines((c || ctx).film || Wc.film)),
          },
          cfg,
        ));
        const D = new Float32Array(n * n);
        const i0 = g.ix(S.x0),
          i1 = g.ix(S.x0 + S.size),
          j0 = g.ix(S.z0),
          j1 = g.ix(S.z0 + S.size);
        for (let j = j0; j <= j1; j++)
          for (let i = i0; i <= i1; i++) {
            const q = j * n + i,
              d = S.delta((i + 0.5) * ts - h0, (j + 0.5) * ts - h0);
            A[q] += d;
            D[q] = d;
          }
        st.D = { D, n, ts, h0 };
        const share = cfg.selfShade ?? 0;
        if (share < 1) {
          try {
            holdHorizon((c || ctx).renderer?.device || api.renderer?.device, A, D, n, share);
          } catch (e) {
            console.warn('[stage] horizon', e);
          }
        }
        S.maps.forEach((m, i) => {
          api.store(OFF[i], pack(m.A, m.n, ML));
          m.A = m.raw = m.H = null;
        });
        api.store(OFF[2], worldMap(S, WN));
        console.log('[stage] pwsoft', Math.round(performance.now() - t0), 'ms', JSON.stringify(S.stats));
      },
    });
  },
  create(ctx) {
    st.unhook?.();
    st.unhook = null;
    st.tap?.();
    let up = 0;
    if (st.S && st.cover) {
      try {
        up = raiseCover(ctx.renderer.device, ctx.world, st.S, st.cfg.raise ?? 0.8);
      } catch (e) {
        console.warn('[stage] cover', e);
      }
    }
    st.cover = null;
    if (st.D) console.log('[stage] horizon held', st.held, 'cover raised', up);
    ctx.world.pwsoft = st;
    st.W = ctx.world;
    const r = ctx.renderer,
      setup = r.setupFrame.bind(r);
    r.setupFrame = (cam, t, dt, j) => {
      push(cam, t);
      return setup(cam, t, dt, j);
    };
    return null;
  },
};
