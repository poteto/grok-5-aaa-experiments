import * as GEN from './midscale.js';
import { spread, gains, lay } from './midscale-apply.js';
import * as JET from './midscale-jetty.js';

export const STRENGTH = 1;
const FIELDS = ['mul', 'add', 'sx', 'sy', 'ao', 'sh', 'ex', 'Z', 'ID', 'col'];
const u8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const now = () => (globalThis.performance ? performance.now() : Date.now());

function options(env) {
  const o = {
    strength: STRENGTH,
    keep: false,
    jetties: true,
    ...(env.options && env.options.midscale),
    ...(globalThis.exteriorDetailOptions || {}),
  };
  try {
    const q = globalThis.location && new URLSearchParams(globalThis.location.search);
    if (q && q.has('exteriors')) {
      const v = parseFloat(q.get('exteriors'));
      if (isFinite(v)) o.strength = v;
    }
    if (q && q.has('exteriorsKeep')) o.keep = true;
  } catch {}
  o.strength = Math.min(3, Math.max(0, +o.strength || 0));
  return o;
}

function bake(F, s, mul, add, ex) {
  const o = { room: F.room, lift: F.lift * s, seen: F.seen, trim: F.trim, s };
  const E = gains(F.G, s);
  lay(mul, F.mul, E, F.ID, 2, o);
  lay(add, F.add, E, F.ID, 1, o);
  if (F.R && ex) for (let k = 0; k < ex.length; k++) ex[k] = Math.min(1, Math.max(0, F.ex[k] + F.R[k] * s));
}

function prepare(env, o, view) {
  const list = env.panels.filter((P) => P.heroMap && P.heroMap.ID && P.heroMap.mul && P.heroMap.add);
  const faces = [];
  for (const P of list) {
    const M = P.heroMap,
      name = (P.obj && P.obj.name) || '';
    const f = GEN.field(M, P, name, GEN.LOOK, view);
    if (!f) continue;
    for (let i = 0; i < f.G.length; i += 97) if (!Number.isFinite(f.G[i])) throw new Error('bad gain on ' + name);
    spread(f.G, M.ID, M.w, M.h);
    const room = M.mean && Math.max(...M.mean) > 0.5 ? 1.6 : 1;
    const F = {
      P,
      M,
      name,
      type: f.type,
      G: f.G,
      R: f.R,
      seen: f.seen,
      lift: f.lift || 0,
      trim: f.trim || null,
      room,
      mul: M.mul,
      add: M.add,
      ex: M.ex,
      ID: M.ID,
      C: M.C,
      mean: M.mean,
    };
    F.out = { mul: new Float32Array(M.mul.length), add: new Float32Array(M.add.length), ex: f.R ? M.ex.slice() : M.ex };
    bake(F, o.strength, F.out.mul, F.out.add, F.out.ex);
    faces.push(F);
  }
  return faces;
}

const release = (env, r) => {
  for (const P of env.panels) {
    const M = P.heroMap;
    if (M) for (const k of FIELDS) if (ArrayBuffer.isView(M[k])) M[k] = null;
  }
  for (const c of ['a', 'b']) if (r && r[c] && Array.isArray(r[c].data)) r[c].data = null;
};

export async function load(env, inner) {
  const t0 = now(),
    o = options(env);
  let faces = [],
    cams = null;
  if (o.strength > 0 || o.keep) {
    try {
      const view = GEN.context(env);
      cams = view.cams;
      faces = prepare(env, o, view);
    } catch (e) {
      faces = [];
      o.jetties = false;
      env.warn && env.warn('exterior detail off: ' + ((e && e.message) || e));
    }
  }
  for (const F of faces) {
    const M = F.M;
    M.mul = F.out.mul;
    M.add = F.out.add;
    M.ex = F.out.ex;
    if (F.room !== 1) {
      M.C = { ...M.C, gain: (M.C.gain ?? 1) * F.room };
      M.mean = M.mean.map((v) => v / F.room);
    }
  }
  let J = [],
    world = env.world || null;
  const tint = (U, j, c) => {
    for (let i = 0; i < j.n; i++)
      if (j.cls[i]) {
        const p = (j.at + i) * 40;
        U[p + 24] = c[i * 4];
        U[p + 25] = c[i * 4 + 1];
        U[p + 26] = c[i * 4 + 2];
      }
  };
  if (world && o.jetties && (o.strength > 0 || o.keep)) {
    try {
      const L = JET.jetties(world, JET.JETTY, cams),
        U = new Uint8Array(world.vb);
      for (const j of L) j.cur = JET.paint(j, o.strength);
      for (const j of L) tint(U, j, j.cur);
      J = L;
    } catch (e) {
      J = [];
      env.warn && env.warn('jetty detail off: ' + ((e && e.message) || e));
    }
  }
  const ms = now() - t0;
  let r;
  try {
    r = await inner(env);
  } catch (e) {
    if (!faces.length && !J.length) throw e;
    if (J.length) {
      const U = new Uint8Array(world.vb);
      for (const j of J) tint(U, j, j.src);
    }
    for (const F of faces) {
      Object.assign(F.M, { mul: F.mul, add: F.add, ex: F.ex, C: F.C, mean: F.mean });
      delete F.M.far;
    }
    env.warn && env.warn('exterior detail off: ' + ((e && e.message) || e));
    return inner(env);
  }
  world = null;
  if (!r || r.attach || r.dispose || r.setSun || !r.a || !Array.isArray(r.a.data)) return r;
  if (!o.keep) for (const j of J) j.G = j.src = j.wt = null;
  const info = {
    state: faces.length || J.length ? 'on' : 'off',
    strength: o.strength,
    faces: faces.length,
    jetties: J.length,
    ms: Math.round(ms),
    q: 0.5,
    masked: false,
  };
  let kept = null;
  if (o.keep && faces.length) kept = { A: r.a.data.map((d) => d.slice()), w: r.a.width, h: r.a.height, mips: r.a.mips };
  const recs = new Set(faces.map((F) => F.M.rec && F.M.rec[6]));
  const kinds = new Map(faces.map((F) => [F.M.rec && F.M.rec[6], F.type]));
  for (const F of faces) {
    F.out = null;
    F.ax = F.M.ax;
    F.ay = F.M.ay;
    F.w = F.M.w;
    F.h = F.M.h;
    F.P = null;
    F.M = null;
  }
  if (!kept) faces = [];
  let live = null;
  r.dispose = () => {
    if (live) live.drop();
    live = null;
    kept = null;
    faces = [];
    J = [];
  };
  r.attach = (ctx, api) => {
    release(env, r);
    try {
      live = attach(ctx, api, env, {
        o,
        info,
        recs,
        kinds,
        J,
        get kept() {
          return kept;
        },
        get faces() {
          return faces;
        },
      });
    } catch (e) {
      info.error = String((e && e.message) || e);
      env.warn && env.warn('exterior detail controls off: ' + info.error);
    }
    J = [];
    return {};
  };
  return r;
}

function attach(ctx, api, env, S) {
  const { o, info, recs, kinds } = S;
  let { R, B, surf } = api;
  const dev = env.dev;
  if (!surf || !surf.buf || !surf.table) throw new Error('no surface table');
  const T = surf.table,
    base = surf.base * 4,
    np = T.length;
  const slots = [];
  for (let i = base; i + 8 <= Math.min(np, base + surf.panels * 8); i += 8) {
    const kind = T[i + 4];
    if (kind > 0 && kind !== 5 && recs.has(T[i + 6])) slots.push({ i: i + 5, g: T[i + 5], type: kinds.get(T[i + 6]) });
  }
  let vb = null,
    J = [];
  if (S.J.length && o.keep) {
    try {
      R.drawSolid(
        {
          setVertexBuffer: (_, b) => {
            vb = b;
          },
          setIndexBuffer() {},
          drawIndexed() {},
          setPipeline() {},
          setBindGroup() {},
        },
        [],
      );
    } catch {
      vb = null;
    }
    if (vb && B && B.vb && vb.size === Math.max(16, Math.ceil(B.vb.byteLength / 4) * 4)) {
      const U = new Uint8Array(B.vb);
      J = S.J.filter((j) => (j.at + j.n) * 40 <= U.length);
      for (const j of J) j.raw = U.slice(j.at * 40, (j.at + j.n) * 40);
    }
  }
  function write(j, c) {
    for (let i = 0; i < j.n; i++) {
      j.raw[i * 40 + 24] = c[i * 4];
      j.raw[i * 40 + 25] = c[i * 4 + 1];
      j.raw[i * 40 + 26] = c[i * 4 + 2];
    }
    dev.queue.writeBuffer(vb, j.at * 40, j.raw);
  }
  let engine = null,
    dead = false;
  const one = new Float32Array(1);
  const refresh = () => {
    if (engine && engine.reset) engine.reset();
  };
  const handle = {
    name: 'exteriors',
    kind: 'texture',
    min: -1,
    max: 1,
    cost: [
      [-1, 0],
      [0, 0],
      [0.5, 0],
      [1, 0],
    ],
    baked: true,
    apply(q) {
      info.q = q;
    },
    hold() {},
    pages: () => 0,
    tris: () => 0,
    get strength() {
      return info.strength;
    },
    get live() {
      return !!S.kept;
    },
    mask(on = true, only = null) {
      if (dead) return false;
      for (const s of slots) {
        one[0] = on && (!only || only === s.type) ? 0 : s.g;
        dev.queue.writeBuffer(surf.buf, s.i * 4, one);
      }
      for (const j of J) {
        if (on && (!only || only === 'jetty')) {
          const c = j.cur.slice();
          for (let i = 0; i < j.n; i++) if (j.cls[i]) c[i * 4] = c[i * 4 + 1] = c[i * 4 + 2] = 0;
          write(j, c);
        } else if (info.masked) write(j, j.cur);
      }
      info.masked = !!on;
      refresh();
      return true;
    },
    async setStrength(s) {
      const K = S.kept;
      if (dead || !K)
        throw new Error(
          'exterior detail: set globalThis.exteriorDetailOptions = { keep: true } before mounting to change strength live',
        );
      s = Math.min(3, Math.max(0, +s || 0));
      const [A, Bm] = K.A;
      for (const F of S.faces) {
        const mul = new Float32Array(F.mul.length),
          add = new Float32Array(F.add.length),
          ex = F.R ? F.ex.slice() : null;
        bake(F, s, mul, add, ex);
        for (let y = -4; y < F.h + 4; y++)
          for (let x = -4; x < F.w + 4; x++) {
            const k = Math.min(F.h - 1, Math.max(0, y)) * F.w + Math.min(F.w - 1, Math.max(0, x)),
              p = ((F.ay + y) * K.w + F.ax + x) * 4;
            for (let a = 0; a < 3; a++) {
              A[p + a] = u8(mul[k * 3 + a] * 0.5);
              Bm[p + a] = u8(Math.sqrt(Math.max(add[k * 3 + a], 0)));
            }
            if (ex) A[p + 3] = u8(ex[k]);
          }
      }
      const tex = surf.tex;
      if (/^bc/.test(tex.format)) {
        const tmp = env.array({ width: K.w, height: K.h, data: K.A, mips: K.mips });
        await dev.vkBC7(tmp, 1, tex);
      } else {
        K.A.forEach((d, l) =>
          dev.queue.writeTexture({ texture: tex, origin: [0, 0, l] }, d, { bytesPerRow: K.w * 4 }, [K.w, K.h, 1]),
        );
        env.mips(tex);
      }
      for (const j of J) {
        j.cur = JET.paint(j, s);
        write(j, j.cur);
      }
      info.strength = s;
      refresh();
      return s;
    },
    stats: () => ({ ...info }),
    bind(E, reset) {
      engine = { reset };
    },
  };
  ctx.share && ctx.share('buildings.exteriorDetail', handle);
  const Q = (globalThis.__vkQuality ||= { list: [] }),
    list = (Q.list ||= []);
  for (let i = list.length - 1; i >= 0; i--) if (list[i] && list[i].name === 'exterior-textures') list.splice(i, 1);
  const entry = {
    name: 'exterior-textures',
    kind: 'texture',
    weight: 1,
    min: -1,
    max: 1,
    cost: [
      [-1, 0],
      [0, 0],
      [1, 0],
    ],
    shots: ['shore', 'harbour', 'chapel'],
    apply: (q) => handle.apply(q),
    tris: () => 0,
    hold() {},
    pages: () => 0,
  };
  list.push(entry);
  R = B = api = null;
  if (!o.keep) S.J = [];
  return {
    drop() {
      dead = true;
      const L = globalThis.__vkQuality && globalThis.__vkQuality.list,
        at = Array.isArray(L) ? L.indexOf(entry) : -1;
      if (at >= 0) L.splice(at, 1);
      J = [];
      slots.length = 0;
      vb = null;
      engine = null;
      surf = env = null;
      info.state = 'disposed';
    },
  };
}
