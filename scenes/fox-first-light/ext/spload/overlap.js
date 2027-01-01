import { opt, loading } from './wait.js';

const ONLY_COMPILE = /\/ext\/sp(flesh|load|ground)\//;

export async function overlap(ctx, K, st, exts) {
  const r = ctx.renderer,
    dev = r.device,
    W = ctx.world,
    k = exts.find((e) => e.name === 'spkernel');
  if (!K.overlap || !k?.create || ctx.options.spkernel === false || ctx.options.spkernel === 0) return;
  const C = await opt('../../engine/compile.js');
  if (!C?.deferHook || !loading(dev) || !('seen' in C.deferHook && 'settle' in C.deferHook)) {
    st.skip.push('overlap: no hook');
    return;
  }
  const work = [];
  C.deferHook.seen = (p) => {
    if (!p.compilesOnly && !ONLY_COMPILE.test(new Error().stack || '')) work.push(p);
  };
  const tells = () => !!globalThis.__spk && 'compiling' in globalThis.__spk;
  const CAST = W.cast?.story || tells() ? null : await opt('../cast/story.js');
  const TRIM = await opt('../../modules/performance/snowtrim.js');
  const draws = () => {
    const A = globalThis.__spk;
    if (!A || 'compiling' in A) return false;
    const S = W.cast?.story || CAST?.STORY,
      q = S?.pursuitSeq || S?.pursuit;
    return (
      !!(globalThis.__pursuit || (q && Number.isFinite(q.t0) && Number.isFinite(q.t1))) &&
      ctx.options.spkernel?.whole !== false
    );
  };
  const B = { on: false, ran: false };
  let gate = null,
    outer = null,
    shim = null,
    inner = null,
    home = null,
    early = null;
  const create = k.create;
  k.create = async function (...a) {
    k.create = create;
    let post, f, own;
    try {
      post = r.stages?.post;
      f = post?.prepare;
      own = post && Object.getOwnPropertyDescriptor(post, 'prepare');
      if (typeof f !== 'function' || (own && (!own.configurable || !('value' in own))) || Object.isFrozen(post))
        post = null;
      else
        post.prepare = shim = async function (...b) {
          if (gate) await gate;
          return f.apply(this, b);
        };
    } catch {
      post = null;
    }
    if (!post) return create.apply(this, a);
    try {
      return await create.apply(this, a);
    } finally {
      try {
        if (post.prepare === shim) post.prepare = f;
        else if (r.stages.post === post && typeof post.prepare === 'function') {
          outer = post.prepare;
          home = post;
          inner = f;
          let top = outer;
          const plain = (v) =>
            Object.defineProperty(post, 'prepare', { configurable: true, enumerable: true, writable: true, value: v });
          const door = async function (...b) {
            const e = early;
            early = null;
            if (!e) {
              if (top === outer) plain(outer);
              return outer.apply(this, b);
            }
            return e(
              () => outer.apply(this, b),
              () => plain(top === outer ? inner : top),
            );
          };
          Object.defineProperty(post, 'prepare', {
            configurable: true,
            enumerable: true,
            get: () => (top === outer ? door : top),
            set: (v) => {
              if (v !== shim) top = v === door ? outer : v;
              else if (top === outer && !gate) plain(f);
            },
          });
          B.undo = () => {
            try {
              plain(top);
            } catch {}
          };
        }
      } catch (e) {
        outer = null;
        st.skip.push('overlap: ' + (e?.message || e));
      }
    }
  };
  C.deferHook.settle = async (compiled) => {
    C.deferHook.settle = C.deferHook.seen = null;
    B.ran = true;
    const all = compiled();
    all.catch(() => {});
    let why = null,
      rep = null;
    try {
      const post = r.stages?.post;
      rep = W.spkernel;
      why =
        !outer ||
        post !== home ||
        typeof post.prepare !== 'function' ||
        !rep?.deferred ||
        typeof W.light?.state?.ready !== 'function' ||
        ctx.options.spkernel?.ahead === false
          ? 'spkernel does not step first'
          : draws()
            ? 'spkernel draws while sampling'
            : null;
    } catch (e) {
      why = String(e?.message || e);
      rep ||= true;
    }
    if (why) {
      if (rep && !st.skip.some((w) => w.startsWith('overlap'))) st.skip.push('overlap: ' + why);
      B.undo?.();
      await all;
      return;
    }
    await Promise.allSettled(work);
    const S = (st.overlap = {}),
      t0 = performance.now();
    all.then(
      () => {
        S.left = Math.round(performance.now() - t0);
      },
      () => {},
    );
    B.on = true;
    const hooked = Object.hasOwn(dev, 'createShaderModule');
    early = async (run, close) => {
      if (hooked && !Object.hasOwn(dev, 'createShaderModule')) {
        try {
          TRIM?.trimHook?.(dev);
        } catch {}
        const end = () => {
          try {
            TRIM?.endTrim?.();
          } catch {}
        };
        all.then(end, end);
      }
      let open;
      gate = new Promise((o) => (open = o));
      try {
        if (tells()) globalThis.__spk.compiling = all.catch(() => {});
      } catch {
        await all.catch(() => {});
      }
      let job;
      try {
        job = Promise.resolve(run());
      } catch (e) {
        job = Promise.reject(e);
      }
      job.catch(() => {});
      try {
        await all;
      } finally {
        B.on = false;
        try {
          close();
        } catch {}
        open();
      }
      return job;
    };
  };
  return B;
}
