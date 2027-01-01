import { opt } from './wait.js';

export const canAside = (o) =>
  typeof Worker !== 'undefined' && !o.noWorkers && (globalThis.navigator?.hardwareConcurrency || 4) >= 4;

export async function between(mods, name = 'spload') {
  const [FH, RG] = await Promise.all([opt('../../modules/force/hooks.js'), opt('../../modules/registry.js')]);
  if (!Array.isArray(FH?.PARTS) || !Array.isArray(RG?.MODULES) || Object.isFrozen(FH.PARTS)) return false;
  const i = FH.PARTS.findIndex((p) => p.name === name);
  if (i >= 0) FH.PARTS.splice(i, 1);
  const has = (n) => RG.MODULES.some((m) => m[0] === n);
  const L = mods.filter((m) => has(m.after || m.before));
  if (L.length !== mods.length) return false;
  FH.PARTS.push({
    name,
    modules: L.map((m) => ({
      ...m,
      create: async (c) => {
        try {
          await m.create(c);
        } catch (e) {
          console.warn('[spload] ' + m.name + ': ' + (e?.stack || e));
        }
        return null;
      },
    })),
  });
  return true;
}

export async function ahead(ctx, K, st, undo, exts) {
  const O = ctx.options,
    S = (st.ahead = {});
  if (!K.solve || !canAside(O)) return;
  const solve = await earlySolve(ctx, st, S, exts, K, undo);
  if (
    solve &&
    !(await between([
      { name: 'sploadSolve', before: 'physics', create: solve.arm },
      { name: 'sploadSolved', before: 'snow', create: solve.wait },
    ]))
  )
    st.skip.push('solve: no place between modules');
}

const beside = (exts) => exts.filter((e) => typeof e.besideSolve === 'function');

const stockArgs = (W, T, PH, fox, O, seed, DURATION, trackLayers) => {
  const pre = (fox.contactEvents || [])
    .filter((e) => e.kind === 'paw' && e.t1 < -0.4)
    .map((e) => ({ ...e, extra: T.sink }));
  const lp = Object.assign({}, ...trackLayers(O).map((l) => l.params || {}));
  return {
    body: fox.rest,
    matrices: fox.boneMatrices,
    height: PH.ground(T).height,
    t0: -0.5,
    t1: DURATION,
    seed,
    impact: fox.impact,
    preEvents: pre,
    params: PH.adjust('simParams', {
      legPlan: 0.78,
      reach: 0.6,
      infill: 0.3,
      hingeDeep: 0.5,
      collar: 0.03,
      lumps: 16,
      closeOut: 0.45,
      ...lp,
      ...O.snowParams,
    }),
  };
};

function close(src, a) {
  let d = 0;
  for (let i = a; i < src.length; i++) {
    const c = src[i];
    if (c === '{' || c === '(' || c === '[') d++;
    else if ((c === '}' || c === ')' || c === ']') && !--d) return i + 1;
  }
  return -1;
}

function solverArgs(src) {
  const pre =
    /(?:const|let|var)\s+(\w+)\s*=\s*(\(?\s*fox\.contactEvents[\s\S]*?);\s*(?:const|let|var)\s+(\w+)\s*=\s*trackLayers\(\s*O\s*\)\s*[,;]\s*(?:(?:const|let|var)\s+)?(\w+)\s*=\s*Object\.assign\(/.exec(
      src,
    );
  const at = /solveSnow\(\s*simulate\s*,\s*\{/.exec(src);
  if (
    !pre ||
    !at ||
    !/\bPH\s*=\s*W\.physics\.for\(\s*['"]snow['"]\s*\)\s*[,;]\s*(?:(?:const|let|var)\s+)?fox\s*=\s*PH\.fox\(\s*W\.fox\s*\)/.test(
      src,
    )
  )
    return null;
  const p0 = pre.index + pre[0].length - 1,
    p1 = close(src, p0),
    a = at.index + at[0].length - 1,
    i = close(src, a);
  if (p1 < 0 || i < 0) return null;
  return new Function(
    'W',
    'T',
    'PH',
    'fox',
    'O',
    'seed',
    'DURATION',
    'trackLayers',
    `const ${pre[1]} = ${pre[2]}; const ${pre[3]} = trackLayers(O), ${pre[4]} = Object.assign${src.slice(p0, p1)}; return ${src.slice(a, i)};`,
  );
}

async function earlySolve(ctx, st, S, exts, K, undo) {
  const ph = ctx.world.physics;
  if (typeof ph?.solveAhead !== 'function') {
    st.skip.push('solve: no hook');
    return null;
  }
  const [N, sim, TR, L, RC, AU] = await Promise.all([
    opt('../../modules/snow/index.js'),
    opt('../../modules/snow/sim.js'),
    opt('../../modules/snow/tracks.js'),
    opt('../../world/layout.js'),
    opt('../room/clock.js'),
    opt('../../engine/authored.js'),
  ]);
  if (!N?.createLate || !sim?.simulate || !TR?.trackLayers || !(L?.DURATION > 0)) {
    st.skip.push('solve: unknown arguments');
    return null;
  }
  let make = null;
  try {
    make = solverArgs(String(N.createLate));
  } catch {}
  let job = null,
    tried = false,
    unarm = null,
    A = null;
  const again = !!K.again && typeof AU?.warmSolvers === 'function';
  const warm = (n) => {
    try {
      AU.warmSolvers(new URL('./solve.js', import.meta.url), n);
    } catch {}
  };
  if (again) {
    AU.knowSolver(sim);
    undo.push(() => AU.dropSolvers());
  }
  const guess = () => {
    const W = ctx.world,
      T = W.terrain,
      O = ctx.options;
    if (!W.fox?.rest || !W.fox.boneMatrices || !T?.hf || ph.for('snow').live) return null;
    const PH = ph.for('snow');
    const given = [W, T, PH, PH.fox(W.fox), O, ctx.seed || 1, L.DURATION, TR.trackLayers];
    let args = null;
    if (make)
      try {
        args = make(...given);
      } catch {}
    if (!args || typeof args !== 'object') args = stockArgs(...given);
    const room = W.room,
      ro = O.room && typeof O.room === 'object' ? O.room : {};
    if (
      room?.on &&
      room.clock &&
      ro.solve !== false &&
      O.tracks !== false &&
      exts.some((e) => e.name === 'tracks') &&
      args.impact &&
      RC?.liveClock
    ) {
      const C = RC.liveClock({ ...room.clock }, W, ro);
      if (C?.live && args.t1 > C.split + 2) args.t1 = C.split;
    }
    return args;
  };
  const outside = (f) => {
    const Q = ph.authored;
    if (Q) return Q.outside?.(f);
    return f();
  };
  const work = () => (K.beside ? beside(exts) : []),
    need = () => (ph.authored ? 1 : 0) + (work().length ? 1 : 0);
  const begin = () => {
    const t = performance.now(),
      args = guess();
    if (!args) return;
    A = ph.solveAhead(sim, args);
    if (!A) {
      st.skip.push('solve: inputs cannot go to a worker');
      return;
    }
    job = A.done.catch(() => {});
    S.solveRec = Math.round(performance.now() - t);
    S.solve = A.used;
  };
  const start = () => {
    if (tried) return;
    tried = true;
    try {
      outside(begin);
    } catch (e) {
      st.skip.push('solve: ' + (e?.message || e));
    }
  };
  const renew = async () => {
    const todo = work(),
      n = need();
    if (!n) return;
    warm(n);
    await AU.solversReady(n);
    const t = performance.now();
    outside(() => {
      const args = guess();
      if (!args) return;
      const B = ph.solveAhead(sim, args, { own: todo.length > 0 });
      if (!B) return;
      A = B;
      S.solve = A.used;
      job = A.done.catch(() => {});
      if (A.redone?.length) {
        S.again = A.redone;
        S.againRec = Math.round(performance.now() - t);
      }
    });
    if (!todo.length || !A?.pending) return;
    const grid = A.grid();
    if (!grid) return;
    const W = ctx.world,
      PH = ph.for('snow'),
      t1 = performance.now();
    const c = {
      W,
      fox: PH.fox(W.fox),
      height: PH.ground(W.terrain).height,
      t1: L.DURATION,
      seed: ctx.seed || 1,
      route: L.FOX_TRACK,
      O: ctx.options,
      makeCache: sim.makeCache,
      grid,
    };
    for (const e of todo) {
      try {
        if ((await e.besideSolve({ ...c })) !== false) (S.beside ||= []).push(e.name);
      } catch (err) {
        (st.note ||= []).push(`solve: ${e.name} beside: ${err?.message || err}`);
      }
    }
    if (S.beside) S.besideMs = Math.round(performance.now() - t1);
  };
  return {
    arm() {
      if (again) warm(need());
      const H = globalThis.__setHooks;
      if (typeof H?.hero !== 'function') return start();
      const f = H.hero,
        w = function (...a) {
          unarm?.();
          try {
            return f.apply(this, a);
          } finally {
            setTimeout(start, 0);
          }
        };
      unarm = () => {
        unarm = null;
        if (H.hero === w) H.hero = f;
      };
      try {
        H.hero = w;
      } catch {}
      if (H.hero !== w) {
        unarm = null;
        start();
      }
    },
    async wait() {
      unarm?.();
      if (!tried) st.skip.push('solve: the ground was never finished');
      const may = again && (job || !tried);
      tried = true;
      if (may)
        try {
          await renew();
        } catch (e) {
          st.skip.push('solve: ' + (e?.message || e));
        }
      if (!job) return;
      const t = performance.now();
      await job;
      job = null;
      S.solveWait = Math.round(performance.now() - t);
    },
  };
}
