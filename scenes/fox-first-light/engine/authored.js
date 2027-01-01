import { mul, invert, sub } from './math.js';
import { makeMotion, fillFox, filledFrom } from './rig.js';

const xp = (M, o, [x, y, z]) => [
  M[o] * x + M[o + 4] * y + M[o + 8] * z + M[o + 12],
  M[o + 1] * x + M[o + 5] * y + M[o + 9] * z + M[o + 13],
  M[o + 2] * x + M[o + 6] * y + M[o + 10] * z + M[o + 14],
];
const one = (M, b) => M.subarray(b * 16, b * 16 + 16);

const delta = (A, B, b) => mul(one(B, b), invert(one(A, b)));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const copy = (f, t) => Float32Array.from(f(t));
const LIMIT = 0.25;

function jointsOf(J) {
  if (!J?.length) return null;
  if (typeof J[0] === 'number') {
    const n = (J.length / 3) | 0;
    return {
      n,
      get: (i) => [J[3 * i], J[3 * i + 1], J[3 * i + 2]],
      put: (f) => {
        const o = J.slice();
        for (let i = 0; i < n; i++) {
          const p = f(i);
          o[3 * i] = p[0];
          o[3 * i + 1] = p[1];
          o[3 * i + 2] = p[2];
        }
        return o;
      },
    };
  }
  if (J[0]?.length >= 3)
    return {
      n: J.length,
      get: (i) => [J[i][0], J[i][1], J[i][2]],
      put: (f) =>
        Array.from(J, (q, i) => {
          const p = f(i);
          return Array.isArray(q) ? [...p, ...q.slice(3)] : Object.assign(q.slice(), p);
        }),
    };
  return null;
}

export function carryJoints(skel, joints, from, to, duration) {
  let map = null;
  return (t) => {
    const src = joints(t),
      J = jointsOf(src);
    if (!J) return src;
    const pts = Array.from({ length: J.n }, (_, i) => J.get(i));
    if (map?.length !== J.n) {
      const cand = skel.bones.flatMap((b, i) => [
        [i, b.head],
        [i, b.tail],
        [i, b.head.map((v, k) => (v + b.tail[k]) / 2)],
      ]);
      const S = [0.31, 0.77].map((u) => {
        const s = u * duration,
          M = from(s),
          K = jointsOf(joints(s));
        return [cand.map(([b, p]) => xp(M, b * 16, p)), Array.from({ length: J.n }, (_, i) => K.get(i))];
      });
      map = Int32Array.from({ length: J.n }, (_, i) => {
        let best = 0,
          bd = Infinity;
        cand.forEach(([b], c) => {
          const d = dist(S[0][1][i], S[0][0][c]) + dist(S[1][1][i], S[1][0][c]);
          if (d < bd) {
            bd = d;
            best = b;
          }
        });
        return best;
      });
    }
    const A = copy(from, t),
      B = copy(to, t),
      D = [];
    return J.put((i) => {
      const b = map[i];
      return xp((D[b] ||= delta(A, B, b)), 0, pts[i]);
    });
  };
}

const POSE = ['matrices', 'evaluate', 'controls', 'targets', 'channels'],
  FIELDS = ['contactEvents', 'breathEvents', 'impact'];

export function correctedMotion(W, ctx, skel, P, Q, o) {
  if (!Q || Q === P || Q.matrices === P.matrices) return makeMotion(skel, Q || P, o);
  if (typeof P.joints === 'function' && !Q.jointsCorrected) {
    const j = carryJoints(skel, P.joints, P.matrices, Q.matrices, o.duration);
    if (Object.isFrozen(Q)) Q = { ...Q };
    Q.joints = j;
  }
  let most = 0,
    at = o.duration / 2,
    top = -1;
  const tail = skel.bones.length * 16 - 4;
  for (let k = 0; k <= 40; k++) {
    const t = (o.duration * k) / 40,
      a = P.matrices(t).slice(),
      b = Q.matrices(t);
    let d = 0;
    for (let i = 12; i < a.length; i += 16) d = Math.max(d, Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]));
    if (d > top) {
      top = d;
      at = t;
    }
    most = Math.max(most, dist(P.evaluate(t).com, Q.evaluate(t).com));
  }
  const want = ctx.options.stableSeed ?? W.physics.provider?.stableSeed ?? true;
  if (!want || !(most < LIMIT)) return makeMotion(skel, Q, o);
  const A = makeMotion(skel, P, o),
    st = { on: false },
    R = { ...Q };
  for (const k of POSE) {
    const f = k === 'controls' ? Q.controls || Q.debug?.controls : Q[k];
    if (typeof f === 'function' && typeof A[k] === 'function') R[k] = (t, x) => (st.on ? A[k] : f)(t, x);
  }
  const M = makeMotion(skel, R, o);
  Object.defineProperty(M, 'authored', { value: A, configurable: true });
  W.physics.authored = makeScope(W, ctx, st, M, A, want, at);
  return M;
}

const STATE = { com: 'spine2', root: null, head: 'head', nose: 'head', mouth: 'jaw' };

function authoredFox(fox, M, A, live, at) {
  const given = filledFrom.get(fox),
    out = {};
  if (fox.authored) return fox.authored;
  const skel = M.skel,
    I = skel.index,
    D = M.duration;
  const same = (f, g) => {
    const a = copy(f, at),
      b = copy(g, at);
    return a.length === b.length && a.every((v, i) => v === b[i]);
  };
  let own = null;
  if (given && !given.part.boneMatrices) own = fillFox(A, { ...given.part, rest: fox.rest });
  const pick = (k, exact, other) => {
    if (typeof fox[k] !== 'function') return;
    const f = fox[k].bind(fox),
      body = (...a) => live(() => f(...a));
    out[k] = own && !given.part[k] ? own[k] : exact(body) ? other.exact : other.undo(body);
  };
  const bones = (fox.bones || []).map((n) => I[n] ?? I.spine2 ?? 0);
  pick('boneMatrices', (f) => same(f, M.matrices), {
    exact: A.matrices,
    undo: (f) => (t, o) => {
      const C = f(t, o) || o,
        L = copy(M.matrices, t),
        N = A.matrices(t),
        r = o || new Float32Array(C.length);
      if (r !== C) r.set(C);
      for (let b = 0; b < bones.length; b++) r.set(mul(delta(L, N, bones[b]), one(C, b)), b * 16);
      return r;
    },
  });
  pick(
    'evaluate',
    (f) => {
      const a = f(at),
        b = M.evaluate(at);
      return ['com', 'head', 'nose'].every((k) => a[k] === b[k] || (a[k] && dist(a[k], b[k]) === 0));
    },
    {
      exact: A.evaluate,
      undo: (f) => (t) => {
        const e = { ...f(t) },
          L = copy(M.matrices, t),
          N = A.matrices(t),
          d = sub(A.evaluate(t).com, M.evaluate(t).com);
        for (const k in STATE)
          if (e[k])
            e[k] = STATE[k] ? xp(delta(L, N, I[STATE[k]] ?? 0), 0, e[k]) : [e[k][0] + d[0], e[k][1], e[k][2] + d[2]];
        return e;
      },
    },
  );
  pick(
    'joints',
    (f) => {
      const a = f(at),
        b = M.joints(at);
      return a.length === b.length && Array.from(a).every((v, i) => Math.abs(v - b[i]) < 1e-5);
    },
    { exact: A.joints, undo: (f) => carryJoints(skel, f, M.matrices, A.matrices, D) },
  );
  if ('motion' in fox) out.motion = A;
  for (const k of FIELDS) if (fox[k] === M[k] && A[k] !== M[k]) out[k] = A[k];
  if (fox.prey && fox.prey === M.prey) out.prey = A.prey;
  return out;
}

const BUILT_IN = { snowair: 'spray', splats: 'scenery' },
  SLOT = { geometry: 'scenery', effects: 'spray' };
function makeScope(W, ctx, st, M, A, want, at) {
  const quiet = (k) => want === true || want[k] !== false;
  const swaps = FIELDS.filter((k) => M[k] !== A[k]).map((k) => [M, k, A[k]]);
  if (M.prey?.at && A.prey?.at && M.prey !== A.prey) {
    const f = M.prey.at,
      g = A.prey.at;
    M.prey = { ...M.prey, at: (t) => (st.on ? g : f)(t) };
  }
  let saved = [];
  const enter = () => {
    if (st.on) return false;
    saved = swaps.map(([o, k, v]) => {
      const old = o[k];
      o[k] = v;
      return [o, k, old];
    });
    st.on = true;
    return true;
  };
  const leave = () => {
    for (const [o, k, v] of saved) o[k] = v;
    saved = [];
    st.on = false;
  };
  const run = (fn) => {
    const mine = enter();
    try {
      return fn();
    } finally {
      if (mine) leave();
    }
  };
  const live = (fn) => {
    if (!st.on) return fn();
    st.on = false;
    try {
      return fn();
    } finally {
      st.on = true;
    }
  };
  let snow = null,
    ahead = null,
    open = null;
  const scope = {
    motion: A,
    fox: null,
    camera: quiet('camera')
      ? new Proxy(W, {
          get: (o, k) =>
            o.physics?.authored !== scope ? o[k] : k === 'fox' && scope.fox ? scope.fox : k === 'motion' ? A : o[k],
        })
      : null,
    stats: { modules: [] },
    run,
    bindBody() {
      const fox = W.fox;
      if (!fox) return;
      const F = authoredFox(fox, M, A, live, at);
      scope.fox = { ...fox, ...F };
      if (fox.prey && fox.prey === M.prey) scope.fox.prey = A.prey;
      if (!Object.isFrozen(fox)) for (const k in F) if (k !== 'prey') swaps.push([fox, k, F[k]]);
      const settle = W.forest?.settle;
      if (quiet('scenery') && settle) W.forest.settle = () => run(settle);
    },
    kind: (name, [lead, on] = []) => {
      const k = on === false ? null : BUILT_IN[name] || (lead && SLOT[lead]) || (on ? 'scenery' : null);
      return k && quiet(k) ? k : null;
    },
    async create(kind, name, make) {
      scope.stats.modules.push(name);
      if (kind === 'spray' && snow) {
        open?.();
        await snow;
      }
      const mine = enter();
      try {
        return await make();
      } finally {
        if (mine) leave();
      }
    },
    outside(fn) {
      if (!st.on) return fn();
      leave();
      try {
        return fn();
      } finally {
        enter();
      }
    },
    ahead(sim, args, stock, again) {
      if (!scope.fox) return null;
      const ref = {
          ...args,
          matrices: scope.fox.boneMatrices,
          impact: scope.fox.impact ?? args.impact,
          params: stock || args.params,
        },
        r = quiet('spray') ? ref : null;
      if (again && ahead) return ahead.again(args, r, again);
      return (ahead = solveAhead(sim, args, ctx.options, r, again));
    },
    solveSnow(simulate, args, stock, layer) {
      const done = (c, a) => (layer ? layer(c, a) || c : c);
      const A = ahead;
      ahead = null;
      if (scope.fox && quiet('spray')) {
        const ref = {
          ...args,
          matrices: scope.fox.boneMatrices,
          impact: scope.fox.impact ?? args.impact,
          params: stock || args.params,
        };
        const pre = A?.ref(simulate, ref, scope.stats),
          gate = pre && new Promise((r) => (open = r));
        snow = (pre ? Promise.all([pre, gate]).then((v) => v[0]) : solveAside(simulate, ref, ctx.options, scope.stats))
          .then(([c, stride]) => {
            c = run(() => done(c, ref));
            const S = W.snow,
              T = W.terrain;
            if (!S) return;
            const ej = [];
            for (let i = 0; i < c.count; i++) {
              const q = c.clumps.subarray(i * stride);
              if (q[11] > 2 || q[1] - q[0] < 0.05) continue;
              ej.push(q[0], q[2], q[3], q[4], q[6], q[7], q[8], q[5], q[12], q[11]);
            }
            for (const [k, v] of Object.entries({
              ejecta: Float32Array.from(ej),
              count: ej.length / 10,
              offset: c.offset,
              sample: c.sample,
              cache: c,
            }))
              if (k in S) swaps.push([S, k, v]);
            if (T.surfaceHeight) swaps.push([T, 'surfaceHeight', (x, z, t) => T.height(x, z) + c.offset(x, z, t)]);
          })
          .catch((e) => {
            console.warn('[physics] reference snow skipped:', e);
            scope.stats.snow = 'skipped';
          });
      }
      return done(A?.own(simulate, args) || simulate(args), args);
    },
  };
  return scope;
}

let SIM = null;
export function knowSolver(sim) {
  if (sim?.simulate) SIM = sim;
}

export function solveAhead(sim, args, opts, ref, again) {
  if (typeof Worker === 'undefined' || opts.noWorkers || args.params?.link || ref?.params?.link) return null;
  const plainArgs = (a) =>
    !a ||
    (Object.keys(a).every((k) => SOLVER_ARGS.has(k) || a[k] === undefined) &&
      !hasFn([a.params, a.impact, a.preEvents], 0) &&
      !(a.body?.p && hasFn(a.body, 0)));
  if (!plainArgs(args) || !plainArgs(ref) || typeof sim.makeCache !== 'function' || !sim.DEFAULTS) return null;
  knowSolver(sim);
  const start = (a) => {
    const J = { got: null, K: null, done: null, stop: null };
    try {
      const job = record(sim, a);
      J.K = kept(sim, job);
      J.done = aside(job, J).then((c) => {
        try {
          if (c) J.got = [sim.makeCache(c), sim.CLUMP_FLOATS];
        } catch {}
      });
    } catch {}
    J.holds = (s, b) => {
      try {
        return !!J.K && s === sim.simulate && plainArgs(b) && holds(sim, J.K, b);
      } catch {
        return false;
      }
    };
    return J;
  };
  let O = null,
    R = null;
  const used = [],
    redone = [];
  if (again) {
    if (ref) {
      R = start(ref);
      redone.push('ref');
    }
    if (again.own) {
      O = start(args);
      redone.push('own');
    }
  } else {
    O = start(args);
    R = ref && start(ref);
  }
  const grid = () =>
    O?.K ? { x0: O.K.x0, z0: O.K.z0, cell: O.K.cs, tnx: (O.K.gw - 1) / 8, tnz: (O.K.gh - 1) / 8 } : null;
  return {
    get done() {
      return Promise.resolve(O?.done);
    },
    used,
    redone,
    grid,
    get pending() {
      return !!O?.stop;
    },
    again(a, r, o) {
      if (!plainArgs(a) || !plainArgs(r)) return this;
      if (r && R && !R.holds(sim.simulate, r)) {
        R.stop?.();
        R = start(r);
        redone.push('ref');
      }
      if (O && !O.holds(sim.simulate, a)) {
        O.stop?.();
        O = null;
        if (o.own) {
          O = start(a);
          redone.push('own');
        }
      }
      return this;
    },
    own: (s, a) => (O?.got && O.holds(s, a) ? (used.push('own'), O.got[0]) : null),
    ref: (s, a, stats) =>
      R && R.holds(s, a)
        ? R.done.then(() => {
            if (!R.got) return solveAside(s, a, opts, stats);
            used.push('ref');
            stats.snow = 'worker';
            return R.got;
          })
        : null,
  };
}
const SOLVER_ARGS = new Set(['body', 'matrices', 'height', 't0', 't1', 'seed', 'impact', 'preEvents', 'params']);
const hasFn = (v, d) =>
  typeof v === 'function' ||
  (v !== null &&
    typeof v === 'object' &&
    d < 6 &&
    !ArrayBuffer.isView(v) &&
    Object.values(v).some((x) => hasFn(x, d + 1)));
const textOf = (sim, a) =>
  JSON.stringify(
    [a.t0 ?? -0.5, a.t1 ?? 20, a.seed ?? 1, a.impact ?? null, a.preEvents || [], a.params || {}, sim.DEFAULTS],
    (k, v) =>
      ArrayBuffer.isView(v)
        ? Array.from(v)
        : v instanceof Map
          ? [...v]
          : v instanceof Set
            ? [...v]
            : typeof v === 'number' && !Number.isFinite(v)
              ? String(v)
              : v,
  );
const sameVal = (x, y) => {
  if (x === y || (x !== x && y !== y)) return true;
  if (typeof x !== 'object' || typeof y !== 'object' || !x || !y) return false;
  if (ArrayBuffer.isView(x)) {
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i] && x[i] === x[i]) return false;
    return true;
  }
  const K = Object.keys(x);
  return K.length === Object.keys(y).length && K.every((k) => sameVal(x[k], y[k]));
};
function kept(sim, J) {
  const step = Math.max(1, Math.floor(J.times.length / 48)),
    at = [];
  for (let i = 0; i < J.times.length; i += step) at.push(i);
  at.push(J.times.length - 1);
  const body = {};
  for (const k in J.args.body) {
    const v = J.args.body[k];
    body[k] = ArrayBuffer.isView(v) ? v.slice() : v && typeof v === 'object' ? structuredClone(v) : v;
  }
  return {
    text: textOf(sim, J.args),
    body,
    at: at.map((i) => [J.times[i], J.mats.slice(i * J.size, (i + 1) * J.size)]),
    grid: J.grid.slice(),
    x0: J.x0,
    z0: J.z0,
    cs: J.cs,
    gw: J.gw,
    gh: J.gh,
    pre: J.pre,
  };
}

function holds(sim, K, a) {
  if (textOf(sim, a) !== K.text) return false;
  const S = a.body.p ? a.body : sim.bodySamples(a.body, a.seed ?? 1);
  for (const k of new Set([...Object.keys(S), ...Object.keys(K.body)])) if (!sameVal(S[k], K.body[k])) return false;
  for (const [t, m] of K.at) {
    const q = a.matrices(t);
    if (q.length !== m.length) return false;
    for (let i = 0; i < m.length; i++) if (Math.fround(q[i]) !== m[i]) return false;
  }
  const { x0, z0, cs, gw, gh, grid } = K;
  for (let j = 0; j < gh; j++) {
    const z = z0 + (j * 4 + 0.5) * cs;
    for (let i = 0; i < gw; i++)
      if (Math.fround(a.height(x0 + (i * 4 + 0.5) * cs, z)) !== grid[j * gw + i]) return false;
  }
  return (a.preEvents || []).every((e, i) => a.height(e.x, e.z) === K.pre[i]);
}

const spares = [];
const solverWorker = () => new Worker(new URL('./authored_snow.js', import.meta.url), { type: 'module' });
const takeWorker = () => {
  const i = spares.findIndex((s) => s.ok);
  return i >= 0 ? spares.splice(i, 1)[0].w : solverWorker();
};

export function warmSolvers(url, n = 1) {
  while (spares.length < n) {
    const s = { w: null, ok: false };
    s.ready = new Promise((res) => {
      const fail = (e) => {
        e?.preventDefault?.();
        s.w?.terminate();
        const i = spares.indexOf(s);
        if (i >= 0) spares.splice(i, 1);
        res(false);
      };
      try {
        s.w = new Worker(url, { type: 'module' });
        spares.push(s);
        s.w.onmessage = (e) => {
          if (e.data !== 'spload!') return fail();
          s.ok = true;
          s.w.onmessage = s.w.onerror = null;
          res(true);
        };
        s.w.onerror = fail;
        s.w.postMessage('spload?');
      } catch {
        fail();
      }
    });
    if (!spares.includes(s)) break;
  }
}

export async function solversReady(n = 1, ms = 250) {
  const need = n - spares.filter((s) => s.ok).length;
  if (need <= 0) return;
  const L = spares
    .filter((s) => !s.ok)
    .slice(0, need)
    .map((s) => s.ready);
  if (!L.length) return;
  let t;
  await Promise.race([Promise.all(L), new Promise((r) => (t = setTimeout(r, ms)))]);
  clearTimeout(t);
}
export function dropSolvers() {
  while (spares.length) spares.pop().w.terminate();
}
const aside = (job, J) =>
  new Promise((res) => {
    let w;
    const end = (v) => {
      w?.terminate();
      w = null;
      if (J) J.stop = null;
      res(v);
    };
    try {
      w = takeWorker();
      if (J) J.stop = () => end(null);
      w.onmessage = (e) => end(e.data || null);
      w.onerror = (e) => {
        e.preventDefault?.();
        end(null);
      };
      w.onmessageerror = () => end(null);
      w.postMessage(job, [job.mats.buffer, job.probes.buffer, job.grid.buffer]);
    } catch (e) {
      end(null);
    }
  });

async function solveAside(simulate, ref, opts, stats) {
  const sim = SIM && SIM.simulate === simulate ? SIM : await import('../modules/snow/sim.js');
  const here = () => {
    stats.snow = 'inline';
    return [simulate(ref), sim.CLUMP_FLOATS];
  };
  if (simulate !== sim.simulate || typeof Worker === 'undefined' || opts.noWorkers) return here();
  let job;
  try {
    job = record(sim, ref);
  } catch (e) {
    return here();
  }
  const c = await new Promise((res) => {
    let w;
    const end = (v) => {
      w?.terminate();
      res(v);
    };
    try {
      w = takeWorker();
      w.onmessage = (e) => end(e.data || null);
      w.onerror = (e) => {
        e.preventDefault?.();
        end(null);
      };
      w.postMessage(job, [job.mats.buffer, job.probes.buffer, job.grid.buffer]);
    } catch (e) {
      end(null);
    }
  });
  if (!c) return here();
  stats.snow = 'worker';
  return [sim.makeCache(c), sim.CLUMP_FLOATS];
}

function record(
  sim,
  { body, matrices, height, t0 = -0.5, t1 = 20, seed = 1, impact = null, preEvents = [], params = {} },
) {
  const P = { ...sim.DEFAULTS, ...params },
    TILE = sim.TILE,
    S = body.p ? body : sim.bodySamples(body, seed),
    cs = P.cell,
    inv = 1 / cs,
    dt = 1 / P.hz;
  const size = matrices(t0).length,
    times = [],
    probes = [];
  for (let t = t0; t <= t1; t += 0.2) times.push(t);
  const nProbe = times.length,
    nSteps = Math.ceil((t1 - t0) / dt);
  for (let s = 0; s <= nSteps; s++) times.push(t0 + s * dt);
  const mats = new Float32Array(times.length * size);
  times.forEach((t, i) => mats.set(matrices(t), i * size));
  const groups = new Map();
  for (let i = 0; i < S.n; i++) {
    let g = groups.get(S.b[i]);
    if (!g) groups.set(S.b[i], (g = []));
    g.push(i);
  }
  const G = [...groups].map(([b, l]) => {
    const c = [0, 0, 0];
    for (const i of l) for (let k = 0; k < 3; k++) c[k] += S.p[i * 3 + k] / l.length;
    let r = 0;
    for (const i of l) r = Math.max(r, Math.hypot(S.p[i * 3] - c[0], S.p[i * 3 + 1] - c[1], S.p[i * 3 + 2] - c[2]));
    return { b, c, r };
  });
  let bx0 = 1e9,
    bz0 = 1e9,
    bx1 = -1e9,
    bz1 = -1e9;
  const grow = (x, z, m) => {
    bx0 = Math.min(bx0, x - m);
    bx1 = Math.max(bx1, x + m);
    bz0 = Math.min(bz0, z - m);
    bz1 = Math.max(bz1, z + m);
  };
  for (let i = 0; i < nProbe; i++)
    for (const g of G) {
      const [X, Y, Z] = xp(mats, i * size + g.b * 16, g.c),
        h = height(X, Z);
      probes.push(h);
      if (Y - g.r < h) grow(X, Z, 0.35);
    }
  for (const e of preEvents) grow(e.x, e.z, 0.2);
  if (impact) grow(impact.position[0], impact.position[2], 1.0);
  if (bx0 > bx1) {
    bx0 = bz0 = 0;
    bx1 = bz1 = 0.5;
  }
  const x0 = Math.floor(bx0 * inv) * cs,
    z0 = Math.floor(bz0 * inv) * cs;
  const gw = Math.ceil((bx1 - x0) / (cs * TILE)) * 8 + 1,
    gh = Math.ceil((bz1 - z0) / (cs * TILE)) * 8 + 1;
  if (gw * gh > 4e6) throw new Error('grid too large');
  const grid = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) grid[j * gw + i] = height(x0 + (i * 4 + 0.5) * cs, z0 + (j * 4 + 0.5) * cs);
  const pre = preEvents.map((e) => height(e.x, e.z));
  return {
    args: { body: S, t0, t1, seed, impact, preEvents, params },
    times,
    size,
    mats,
    probes: Float64Array.from(probes),
    x0,
    z0,
    cs,
    gw,
    gh,
    grid,
    pre,
  };
}
