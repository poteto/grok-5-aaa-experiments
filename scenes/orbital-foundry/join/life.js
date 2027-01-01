// Runs the optional lifecycle hooks of load.js, share.js, pace.js and hook-*.js.
const thenable = (r) => !!r && typeof r.then === 'function';

/** Hooks that belong to loading the interior behind playback. They run only with the worker host. */
export const background = (name, m) => m?.background ?? /^(pace|hook-(split|worker|pace|sched)\w*)$/.test(name);

export function lifecycle(all) {
  let mods = all;
  const errors = [],
    off = new Set();
  const bad = (name, hook, e) => {
    const m = `${name}.${hook}: ${String(e?.message || e).slice(0, 200)}`;
    if (errors.length < 20) errors.push(m);
    console.warn('join: hook ' + m);
  };
  const having = (k) => mods.filter(([, m]) => typeof m?.[k] === 'function');
  const L = {
    errors,
    bad,
    names: () => mods.map(([n]) => n),
    /** Switches off every hook `drop` picks. */
    drop(drop, ctx) {
      const gone = mods.filter(([n, m]) => drop(n, m));
      mods = mods.filter((x) => !gone.includes(x));
      if (ctx)
        for (const [n, m] of gone)
          try {
            m.dispose?.(ctx);
          } catch (e) {
            bad(n, 'dispose', e);
          }
    },
    has: (k) => having(k).length > 0,
    find: (k) => having(k).pop()?.[1][k],
    async plan(cfg, opts) {
      const plan = {},
        gates = [],
        got = [];
      for (const [name, m] of mods) {
        let p = null;
        try {
          p = await m.plan?.(cfg, { ...opts });
        } catch (e) {
          bad(name, 'plan', e);
        }
        got.push([name, m, p]);
      }
      const mode = cfg.load,
        fixed = mode === 'overlap' || mode === 'together';
      // A hook that knows these schedules names them in `export const modes` or returns `mode` in its plan.
      const owns = ([, m, p]) =>
        [].concat(m.modes || [], p?.mode || []).includes(mode) ||
        (mode === 'overlap' && (m.overlap === true || p?.overlap === true));
      let tail = null;
      if (fixed) {
        for (const x of got) {
          if (x[0] === 'load' && !owns(x)) {
            x[2] = null;
            continue;
          }
          if (owns(x) || !background(x[0], x[1])) continue;
          // Hooks written for the two-phase load would hold the mount back, and pacing has no place before the first frame.
          if (
            typeof x[1].gate === 'function' ||
            typeof x[2]?.gate === 'function' ||
            (mode === 'together' && x[0] === 'pace')
          )
            L.drop((n) => n === x[0]);
          x[2] = null;
        }
        Object.assign(
          plan,
          mode === 'together'
            ? { start: 'with', delayMs: 0 }
            : { start: 'stage', stage: 'meshes', delayMs: 9000, waitMs: 1500 },
        );
        if (cfg.opt?.[mode] && typeof cfg.opt[mode] === 'object') tail = cfg.opt[mode];
      }
      for (const [name, m, p] of got) {
        if (!mods.some(([n]) => n === name)) continue;
        // A module whose plan comes back empty has opted out.
        const out = typeof m.plan === 'function' && (!p || !Object.keys(p).length);
        const g =
          typeof p?.gate === 'function'
            ? p.gate
            : typeof m.gate === 'function' && !out && p?.gate !== false
              ? m.gate
              : null;
        if (g) {
          gates.push([name, g]);
          if (p?.waitMs === undefined) plan.waitMs = 0;
        }
        if (p) for (const k in p) if (k !== 'gate' && p[k] !== undefined) plan[k] = p[k];
      }
      if (tail) Object.assign(plan, tail);
      if (mode === 'together') {
        plan.waitMs = Infinity;
        if (plan.start === 'after') plan.start = 'with';
      }
      if (mode === 'overlap' && !Number.isFinite(+plan.waitMs)) plan.waitMs = 1500;
      return { plan, gates };
    },
    async gate([name, g], ctx) {
      if (!mods.some(([n]) => n === name)) return;
      try {
        await g(ctx);
      } catch (e) {
        bad(name, 'gate', e);
      }
    },
    async run(k, ctx) {
      for (const [name, m] of having(k))
        try {
          await m[k](ctx);
        } catch (e) {
          bad(name, k, e);
        }
    },
    fire(k, ctx) {
      for (const [name, m] of having(k))
        try {
          const r = m[k](ctx);
          if (thenable(r)) r.then(null, (e) => bad(name, k, e));
        } catch (e) {
          bad(name, k, e);
        }
    },
    get framed() {
      return having('frame').length > 0;
    },
    frame(t, info) {
      for (const [name, m] of having('frame')) {
        if (off.has(name)) continue;
        try {
          m.frame(t, info);
        } catch (e) {
          off.add(name);
          bad(name, 'frame', e);
        }
      }
    },
    stats(ctx) {
      const out = {};
      for (const [name, m] of having('stats'))
        try {
          out[name] = m.stats(ctx);
        } catch (e) {
          out[name] = { error: String(e?.message || e) };
        }
      return out;
    },
  };
  return L;
}
