import { build, gpu, levelOf, defaultSeq, order } from './solver.js';
import { describe } from './wgsl.js';
import { isHost, FINAL, watchFinal, wrap, tapBuffers, record } from './tap.js';
import { optional } from './spkeep.js';
import { WIRE, readBack, handles } from './wire.js';

let on = true;
const S = { inst: [], held: [], solvers: [], stats: {}, why: [], served: 0, total: 0, state: 'wait' };
const log = (...a) => console.log('[spflesh]', ...a);
const msg = (e) =>
  String(e?.message || e)
    .split('\n')[0]
    .replace(/^anchor: /, 'unsupported: ')
    .slice(0, 120);
const note = (m) => {
  if (!S.why.includes(m)) {
    S.why.push(m);
    log('off:', m);
  }
};
S.health = () => {
  const why = S.why.slice(),
    n = S.inst.filter((x) => x.A && !x.e.why).length;
  if (S.drift) why.push('host ran other passes on ' + S.drift + ' frames');
  if (S.state !== 'built' || !n)
    return { state: 'off', served: S.served, total: S.total, why: why.length ? why : ['solver not built'] };
  return { state: why.length ? 'partial' : 'on', served: S.served, total: S.total, why };
};

function defer(p) {
  p.catch(() => {});
  p.compilesOnly = true;
  try {
    if (S.C?.deferLoad && Object.hasOwn(S.dev, 'createRenderPipeline')) S.C.deferLoad(p);
  } catch {}
}

function hold(d, later) {
  const h = { pipe: null, p: null };
  h.get = () => (h.pipe ||= GPUDevice.prototype.createComputePipeline.call(S.dev, d));
  h.warm = () =>
    (h.p ||= later(d).then(
      (p) => {
        h.pipe ||= p;
      },
      () => {},
    ));
  S.held.push(h);
  return { label: d.label || '', __spflesh: h };
}
const warmHost = () => {
  if (S.held.length) defer(Promise.all(S.held.map((h) => h.warm())));
};

const same = (a, b) => {
  if (!a || !b || a.byteLength !== b.byteLength) return false;
  const x = new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2),
    y = new Uint32Array(b.buffer, b.byteOffset, b.byteLength >> 2);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
};
const copy = (a) => new Uint32Array(new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2));

function solverFor(G, seq) {
  const key = JSON.stringify(seq);
  const hit = S.solvers.find(
    (s) => s.key === key && s.G && same(s.G.nodes, G.nodes) && same(s.G.edges, G.edges) && same(s.G.map, G.map),
  );
  if (hit) return hit;
  const e = { key, G: { nodes: copy(G.nodes), edges: copy(G.edges), map: copy(G.map) }, sol: null, why: null };
  S.solvers.push(e);
  try {
    const B = build({ ...e.G, m: S.D.M, NB: G.NB }, S.src, S.K, seq, S.D);
    WIRE.mine = true;
    let s;
    try {
      s = e.sol = gpu(S.dev, B);
    } finally {
      WIRE.mine = false;
    }
    S.stats = {
      nodes: S.D.M,
      baked: B.baked,
      ms: Math.round(B.ms),
      pipes: s.descs.length,
      passes: B.plans[2].length,
      host: B.host,
    };
    s.done = Promise.all(
      s.descs.map((d) =>
        S.dev.createComputePipelineAsync(d).then((p) => {
          s.P[d.compute.entryPoint] = p;
        }),
      ),
    ).then(
      () => {
        s.ready = true;
      },
      (err) => {
        e.why = 'compile failed: ' + msg(err);
        note(e.why);
        warmHost();
      },
    );
    defer(s.done);
  } catch (err) {
    e.why = msg(err);
    e.sol = null;
  }
  return e;
}

function early() {
  const G = S.R?.flesh?.G;
  if (!G?.nodes || !G.edges || !G.map || !G.O || G.m !== S.D.M) return true;
  const seq = defaultSeq(G);
  try {
    order(S.D, seq);
  } catch {
    return true;
  }
  const e = solverFor(G, seq);
  return !!e.sol;
}

function watch() {
  const entry = new WeakMap();
  S.entry = entry;
  let mod = null;
  const mine = (d) => mod && d?.compute?.module === mod;
  S.undo = [
    wrap(S.dev, 'createShaderModule', (mk) => (d) => {
      S.seen = null;
      const m = mk(d);
      if (!mod && isHost(d?.code)) {
        mod = m;
        S.src = FINAL.get(m) || S.seen || d.code;
        try {
          S.D = describe(S.src);
          S.tap = tapBuffers(S.dev);
          S.hold = early();
        } catch (e) {
          S.D = null;
          S.hold = false;
          note(msg(e));
        }
      }
      return m;
    }),
    wrap(S.dev, 'createComputePipelineAsync', (mk) => (d) => {
      if (!mine(d)) return mk(d);
      const k = d.compute.entryPoint;
      if (S.hold && !d.compute.constants && d.layout && d.layout !== 'auto') {
        const p = hold(d, mk);
        entry.set(p, k);
        WIRE.note?.(p, d);
        return Promise.resolve(p);
      }
      return mk(d).then((p) => {
        if (p) entry.set(p, k);
        return p;
      });
    }),
    wrap(S.dev, 'createComputePipeline', (mk) => (d) => {
      const p = mk(d);
      if (mine(d) && p) {
        entry.set(p, d.compute.entryPoint);
        WIRE.note?.(p, d);
      }
      return p;
    }),
  ];
  if (!watch.patched) {
    watch.patched = 1;
    const P = GPUComputePassEncoder.prototype,
      set = P.setPipeline;
    P.setPipeline = function (p) {
      return set.call(this, p && p.__spflesh ? p.__spflesh.get() : p);
    };
  }
}
const attachTo = (sol, a, b) => {
  WIRE.mine = true;
  try {
    return sol.attach(a, b);
  } finally {
    WIRE.mine = false;
  }
};
const entryOf = (p) =>
  (p && S.entry.get(p)) ||
  (p &&
    S.D &&
    ((n) => (S.D.P.fns.has(n) ? n : null))(
      String(p.label || '')
        .split('.')
        .pop(),
    )) ||
  null;

function holders() {
  const X = globalThis.__foxInst?.instances || {},
    out = [],
    seen = new Set();
  const all = [...Object.values(X), S.R?.hero, S.R?.rival, ...S.hinted.keys()];
  for (const I of all) {
    if (!I || seen.has(I)) continue;
    seen.add(I);
    const L = I.live;
    if (!L || typeof L !== 'object') continue;
    const H =
      typeof L.G?.encode === 'function'
        ? L.G
        : typeof L.encode === 'function'
          ? L
          : Object.values(L).find((v) => v && typeof v === 'object' && typeof v.encode === 'function');
    if (H && !out.some((o) => o.H === H)) out.push({ I, H, id: I.id || 'fox' + out.length });
  }
  return out;
}

function attach(x) {
  const { I, H } = x,
    enc0 = H.encode,
    R = record(H, enc0, entryOf);
  if (R.why) throw new Error(R.why);
  const L = S.tap?.groups.get(R.group),
    D = S.tap?.data;
  let G = null,
    skin = L?.[0],
    bone = L?.[1];
  const hint = x.G || S.G0;
  if (L && D.get(L[2]) && D.get(L[3]) && D.get(L[5]))
    G = { nodes: D.get(L[2]), edges: D.get(L[3]), map: D.get(L[5]), NB: hint?.NB || S.G0?.NB };
  else if (hint?.nodes) {
    const G0 = S.G0 || hint;
    G = hint.m !== G0.m || hint.n !== G0.n || hint.map.length !== G0.map.length ? G0 : hint;
    skin ||= I.bufs?.heroSkin;
    bone ||= I.bufs?.heroBones;
  }
  if (!G) throw new Error('graph not seen');
  if (!skin || !bone) throw new Error('buffers not seen');
  const e = solverFor(G, R.seq);
  if (!e.sol) throw new Error(e.why);
  const sol = e.sol,
    A = attachTo(sol, skin, bone);
  Object.assign(x, { enc0, A, sol, e });
  H.encode = function (enc, ...r) {
    const q = +S.K.quality;
    if (!on || !(q > 0)) return enc0.call(H, enc, ...r);
    S.total++;
    if (!sol.ready) return enc0.call(H, enc, ...r);
    A.encode(enc, q === 1 ? 2 : levelOf(q));
    S.served++;
  };
}

const blank = (a) => {
  for (let i = 0; i < a.length; i++) if (a[i]) return false;
  return true;
};
async function graphOf(L) {
  const want = [L[2], L[3], L[5]];
  let got = want.map((b) => WIRE.data.get(b) || S.tap?.data.get(b) || null);
  const miss = want.filter((b, i) => !got[i]);
  if (miss.length) {
    const back = await readBack(S.dev, miss);
    let k = 0;
    got = got.map((g) => g || back[k++]);
  }
  if (blank(got[0]) || blank(got[2])) throw new Error('graph not seen');
  let map = got[2];
  while (map.length > 2 && !map[map.length - 1] && !map[map.length - 2]) map = map.subarray(0, map.length - 2);
  return { nodes: got[0], edges: got[1], map };
}
const fits = (L) =>
  !!L &&
  L[2].size >= S.D.M * S.D.NR * 16 &&
  L[2].size < S.D.M * S.D.NR * 16 + 4096 &&
  L[4].size >= S.D.M * S.D.W * 16 &&
  L[4].size < S.D.M * S.D.W * 16 + 4096;
const WAIT = 'waiting for the solver to run';
const known = (L) => WIRE.byBufs.find((x) => x.L.every((b, i) => b === L[i]));

function guessSeq(G) {
  const D = S.D,
    names = ['init', 'relaxA', 'relaxB', 'solve', 'spreadA', 'spreadB', 'apply', 'measure', 'blurA', 'blurB', 'write'];
  if (!names.every((n) => D.P.fns.get(n)?.gid) || [...D.P.fns.values()].filter((f) => f.gid).length !== names.length)
    return null;
  const seq = defaultSeq({ m: D.M, map: G.map, O: { relax: 20, spread: 20, blur: 6 } });
  return seq.map(([k]) => [k, Math.ceil((k === 'write' ? G.map.length / 2 : D.M) / D.P.fns.get(k).wg)]);
}

function serve(X, seq, guess) {
  const e = solverFor(X.G, seq);
  if (!e.sol) throw new Error(e.why);
  Object.assign(X, { e, sol: e.sol, A: attachTo(e.sol, X.L[0], X.L[1]), seq, guess: !!guess });
  S.state = 'built';
  S.stats.wired = 1;
  S.why = S.why.filter((w) => w !== WAIT);
}
async function adopt(g, seq, q, guess = false) {
  const L = WIRE.groups.get(g);
  if (!L) throw new Error('buffers not seen');
  let X = known(L);
  if (X) {
    WIRE.runs.set(g, X);
    return X;
  }
  X = { id: 'fox' + S.inst.length, L, q, A: null, e: { why: null }, wired: true };
  WIRE.byBufs.push(X);
  WIRE.runs.set(g, X);
  S.inst.push(X);
  try {
    X.G = await graphOf(L);
    if (!seq) {
      seq = guessSeq(X.G);
      if (!seq) {
        X.idle = true;
        return X;
      }
    }
    serve(X, seq, guess);
  } catch (err) {
    X.A = null;
    X.e = { why: msg(err) };
    if (!guess) note(X.id + ': ' + X.e.why);
    else X.idle = !!X.G;
  }
  return X;
}

function learn(R) {
  if (WIRE.seen) {
    WIRE.seen.push(R);
    return;
  }
  const L = WIRE.groups.get(R.g);
  if (!L || R.q !== S.mod) return;
  const X = R.X || known(L);
  if (X && (X.busy || X.again || (!X.guess && !X.idle))) return;
  if (!X && S.inst.length >= 4) return;
  if (R.why) {
    if (X) X.again = true;
    else {
      const Y = { id: 'fox' + S.inst.length, L, q: R.q, A: null, e: { why: R.why }, again: true, wired: true };
      WIRE.byBufs.push(Y);
      S.inst.push(Y);
    }
    note(R.why);
    return;
  }
  if (X) X.busy = X.again = true;
  const job = X
    ? new Promise((f) => setTimeout(f, 0)).then(() => {
        try {
          serve(X, R.seq, false);
          X.idle = false;
          log(JSON.stringify(S.stats));
        } catch (err) {
          X.A = null;
          X.e = { why: msg(err) };
          note(X.id + ': ' + X.e.why);
        }
        X.G = null;
        X.busy = false;
      })
    : adopt(R.g, R.seq, R.q).then((Y) => {
        Y.again = true;
        Y.G = null;
        if (Y.A) log(JSON.stringify(S.stats));
      });
  S.late = job
    .catch((err) => note(msg(err)))
    .then(() => {
      for (const e of S.solvers) e.G = null;
    });
}

async function moments(ctx) {
  const LAY = await optional('../../world/layout.js'),
    W = ctx.world;
  const good = (c) => c && c.t1 > c.t0;
  const c = [LAY?.CUT, W.film?.cut, W.cut, { t0: 0, t1: LAY?.DURATION || W.film?.duration || W.duration }].find(good);
  if (!c) return [ctx.renderer.cur?.time || 0];
  return [0.5, 0.8, 0.2, 0.65, 0.95, 0.35].map((u) => c.t0 + (c.t1 - c.t0) * u);
}

async function probe(ctx) {
  const r = ctx.renderer,
    W = ctx.world,
    dev = S.dev;
  if (typeof r.setupFrame !== 'function' || !Array.isArray(r.modules)) return [];
  const out = (WIRE.seen = []),
    f0 = r.frameIndex;
  try {
    for (const t of await moments(ctx)) {
      let p = [0, 0, 0];
      try {
        const q = W.fox?.hero?.state?.(t)?.com;
        if (q && Number.isFinite(q[0])) p = [...q];
      } catch {}
      const cam = { position: [p[0] + 2.5, p[1] + 0.8, p[2] + 2.5], target: p, fovY: 0.6 };
      try {
        W.physics?.sync?.(t);
      } catch {}
      const f = r.setupFrame(cam, t, 1 / 60, 0);
      f.renderer = r;
      f.historyValid = false;
      for (const m of r.modules)
        try {
          m.update?.(f);
        } catch {}
      const enc = dev.createCommandEncoder();
      for (const m of r.modules)
        try {
          m.encodePre?.(enc, f);
        } catch {}
      dev.queue.submit([enc.finish()]);
      if (out.length) break;
    }
  } catch (e) {
    log('probe:', msg(e));
  } finally {
    WIRE.seen = null;
    try {
      r.resetHistory?.();
    } catch {}
    r.frameIndex = f0;
  }
  return out;
}

function takeModule() {
  const q = WIRE.mods.find((x) => x.dev === S.dev);
  if (!q) return false;
  S.mod = q;
  if (!S.src) {
    S.src = q.code;
    try {
      S.D = describe(S.src);
    } catch (e) {
      S.D = null;
      note(msg(e));
    }
  }
  return true;
}
async function wireUp(ctx, last) {
  if (!takeModule()) return false;
  if (!S.D) {
    S.state = 'off';
    warmHost();
    return true;
  }
  S.why = S.why.filter((w) => w !== 'no deformation solver in this scene');
  const level = () => {
    const q = +S.K.quality;
    return !on || !(q > 0) ? -1 : q === 1 ? 2 : levelOf(q);
  };
  WIRE.ctl = {
    level,
    total: () => {
      S.total++;
    },
    served: () => {
      S.served++;
    },
    miss: (X) => {
      if (!X.guess) S.drift = (S.drift || 0) + 1;
    },
  };
  WIRE.learn = learn;
  WIRE.armed = true;
  const runs = [];
  const entry = (p) => {
    const e = WIRE.entryOf(p) || (S.entry?.get(p) && { k: S.entry.get(p), q: S.mod });
    return e && e.q === S.mod ? e.k : null;
  };
  const roots = [globalThis.__foxInst, ...S.hinted.keys(), ctx.renderer.modules, ctx.world];
  for (const H of handles(roots)) {
    const R = record(H, H.encode, entry);
    if (!R.why && WIRE.groups.has(R.group)) runs.push({ g: R.group, seq: R.seq, q: S.mod });
  }
  if (!runs.length && !last) return null;
  WIRE.seen = null;
  if (!runs.length) runs.push(...(S.early || []), ...(S.early?.length ? [] : await probe(ctx)));
  for (const R of runs) {
    if (R.q !== S.mod) continue;
    try {
      if (R.why) throw new Error(R.why);
      const X = await adopt(R.g, R.seq, R.q);
      X.G = null;
      X.again = true;
    } catch (e) {
      note(msg(e));
    }
  }
  if (!runs.length) {
    for (const g of WIRE.list) if (fits(WIRE.groups.get(g)) && S.inst.length < 4) await adopt(g, null, S.mod, true);
    if (!S.inst.some((x) => x.A)) S.why.push(WAIT);
  }
  S.state = S.inst.some((x) => x.A) ? 'built' : 'off';
  if (S.state === 'built') {
    S.stats.wired = 1;
    log(JSON.stringify(S.stats));
  }
  return true;
}
function settle() {
  WIRE.drop();
  WIRE.list = [];
  for (const e of S.solvers) {
    e.G = null;
    if (e.sol) for (const k of ['nodes', 'edges', 'map', 'tab', 'uni']) e.sol.B[k] = null;
  }
}
async function waitBuilt() {
  if (!S.C?.deferLoad || !Object.hasOwn(S.dev, 'createRenderPipeline')) {
    let t;
    await Promise.race([
      Promise.all(S.inst.map((x) => x.sol?.done)),
      new Promise((r) => {
        t = setTimeout(r, 10000);
      }),
    ]);
    clearTimeout(t);
  }
}

function later(ctx) {
  const post = ctx.renderer.stages?.post;
  const go = async () => {
    try {
      if (WIRE.mods.some((x) => x.dev === S.dev)) {
        await wireUp(ctx, true);
        await waitBuilt();
      } else {
        WIRE.watch = false;
        WIRE.onMod = () => {
          if (!S.mod && WIRE.mods.some((x) => x.dev === S.dev)) {
            WIRE.watch = true;
            WIRE.onMod = null;
            wireUp(ctx, false).catch(() => {});
          }
        };
      }
    } catch (e) {
      note(msg(e));
      S.state = 'off';
    } finally {
      settle();
      S.hinted = new Map();
    }
  };
  if (!post || typeof post !== 'object') return go();
  const prepare = post.prepare;
  if (takeModule() && S.D) {
    S.early = [];
    WIRE.ctl = { level: () => -1, total() {}, served() {}, miss() {} };
    WIRE.learn = (R) => {
      if (S.early.length < 8) S.early.push(R);
    };
    WIRE.seen = S.early;
    WIRE.armed = true;
  }
  post.prepare = async function (...a) {
    post.prepare = prepare;
    let v;
    try {
      v = prepare ? await prepare.apply(this, a) : undefined;
    } finally {
      WIRE.seen = null;
    }
    await go();
    return v;
  };
}

export const ext = {
  name: 'spflesh',
  order: 2600,
  async early(ctx, api) {
    ctx.world.spflesh = S;
    Object.assign(S, {
      inst: [],
      held: [],
      solvers: [],
      stats: {},
      why: [],
      served: 0,
      total: 0,
      state: 'wait',
      src: null,
      D: null,
      G0: null,
      hinted: new Map(),
      tap: null,
      hold: false,
      undo: null,
      mod: null,
      early: null,
      drift: 0,
    });
    Object.assign(WIRE, {
      watch: true,
      armed: false,
      runs: new WeakMap(),
      byBufs: [],
      learn: null,
      seen: null,
      ctl: null,
      onMod: null,
    });
    try {
      S.K = Object.assign(
        api.params,
        { quality: 1 },
        typeof ctx.options.spflesh === 'object' ? ctx.options.spflesh : {},
      );
      if (ctx.options.spflesh === false) {
        S.why.push('switched off');
        S.state = 'off';
        WIRE.watch = false;
        WIRE.drop();
        WIRE.list = [];
        return;
      }
      const [R, C] = await Promise.all([optional('../rival/main.js'), optional('../../engine/compile.js')]);
      S.R = R?.state || null;
      S.C = C;
      S.dev = ctx.renderer.device;
      watchFinal();
      watch();
      const H = (globalThis.__foxHooks ||= []);
      if (!H.some((h) => h.name === 'spflesh'))
        H.push({
          name: 'spflesh',
          attach(I) {
            S.hinted.set(I, null);
            const G0 = S.R?.flesh?.G;
            if (G0) {
              S.G0 = G0;
              S.hinted.set(I, I.graph || G0);
            }
          },
        });
    } catch (e) {
      note('setup: ' + msg(e));
      S.state = 'off';
    }
  },
  shader(code) {
    if (S.undo && !S.src && isHost(code)) S.seen = code;
    return code;
  },
  async create(ctx) {
    ctx.world.spflesh = S;
    try {
      S.tap?.stop();
      if (S.undo) {
        S.undo.forEach((f) => f());
        S.undo = null;
      }
    } catch {}
    if (S.state === 'off') return null;
    try {
      if (!S.src && !WIRE.mods.some((x) => x.dev === S.dev)) {
        S.why.push(ctx.options.rival === false ? 'no rival' : 'no deformation solver in this scene');
        S.state = 'off';
        await later(ctx);
        return null;
      }
      if (S.src && !S.D) {
        S.state = 'off';
        warmHost();
        WIRE.watch = false;
        settle();
        return null;
      }
      const L = S.src ? holders() : [];
      if (!L.length) {
        if (S.held.length) for (const h of S.held) h.warm();
        const w = await wireUp(ctx, false);
        if (w === null) {
          S.state = 'wait';
          S.keepTap = true;
          await later(ctx);
          return null;
        }
        if (!w) {
          note('solver not reached');
          S.state = 'off';
          warmHost();
        }
        await waitBuilt();
        settle();
        return null;
      }
      for (const x of L) {
        x.G = S.hinted.get(x.I);
        try {
          attach(x);
        } catch (e) {
          note(x.id + ': ' + msg(e));
          warmHost();
        }
        x.G = null;
        S.inst.push(x);
      }
      S.state = S.inst.some((x) => x.A) ? 'built' : 'off';
      WIRE.watch = false;
      settle();
      if (S.state === 'built') log(JSON.stringify(S.stats));
      if (!S.C?.deferLoad || !Object.hasOwn(S.dev, 'createRenderPipeline')) {
        let t;
        await Promise.race([
          Promise.all(S.inst.map((x) => x.sol?.done)),
          new Promise((r) => {
            t = setTimeout(r, 10000);
          }),
        ]);
        clearTimeout(t);
      }
    } catch (e) {
      note(msg(e));
      S.state = 'off';
      warmHost();
    } finally {
      S.tap?.clear();
      S.tap = null;
      S.G0 = null;
      if (!S.keepTap) S.hinted = new Map();
      S.keepTap = false;
      for (const e of S.solvers) {
        e.G = null;
        if (e.sol) for (const k of ['nodes', 'edges', 'map', 'tab', 'uni']) e.sol.B[k] = null;
      }
    }
    return null;
  },
  off(v) {
    on = !!v;
  },
};
