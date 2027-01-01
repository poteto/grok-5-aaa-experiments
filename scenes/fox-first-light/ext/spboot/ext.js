import { isFastloadOn } from './fastload-plan.js';

import { G } from './base.js';
import { optional } from './spkeep.js';
import { foldSide } from './fold.js';
import { joiner } from './join.js';
import { lean } from './lean.js';
import { W as Watch } from './watch.js';

const KNOBS = { gather: 1, fold: 1, spare: 1, share: 1, ahead: 1, warm: 1, join: 1, beside: 2, lean: 1, adapt: 1 };
let S = null;
const now = () => performance.now();
const noop = () => {};
const quiet = (p) => Promise.resolve(p).catch(noop);
const msg = (e) =>
  String(e?.message || e)
    .split('\n')[0]
    .slice(0, 120);

function report(ctx) {
  const s = { on: true, did: [], why: [] };
  Object.defineProperty(s, 'health', {
    configurable: true,
    value: () => {
      const served = s.did.length,
        why = s.why.slice();
      if (!s.on && !served) return { state: 'off', served: 0, total: 0, why: why.length ? why : ['switched off'] };
      if (!served && !why.length)
        return {
          state: 'off',
          served: 0,
          total: 0,
          why: ['nothing to overlap: ' + (s.idle || 'compiles were done first')],
        };
      const note = [s.did.join(', '), s.foldWaits ? 'fold kept its turn (' + s.foldWaits + ')' : '']
        .filter(Boolean)
        .join('; ');
      return {
        state: !served ? 'off' : why.length ? 'partial' : 'on',
        served,
        total: served + why.length,
        why,
        ...(note ? { note } : {}),
      };
    },
  });
  ctx.world.spboot = s;
  return s;
}

function warmer(dev) {
  const views = new Map(),
    texs = [];
  let live = true;
  const view = (format, n, i) => {
    const k = format + n + ':' + i;
    let v = views.get(k);
    if (!v) {
      const t = dev.createTexture({
        size: [4, 4],
        format,
        sampleCount: n,
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
        label: 'warm',
      });
      texs.push(t);
      views.set(k, (v = t.createView()));
    }
    return v;
  };
  return {
    add(p, d) {
      const z = d?.depthStencil,
        T = d?.fragment?.targets;
      if (
        !live ||
        !p ||
        !d?.vertex ||
        (z ? !/^depth(16unorm|24plus|32float)$/.test(z.format) : !T || ![...T].some(Boolean))
      )
        return;
      try {
        const n = d.multisample?.count || 1;
        const desc = {
          colorAttachments: [...(T || [])].map((t, i) =>
            t ? { view: view(t.format, n, i), loadOp: 'clear', storeOp: 'discard' } : null,
          ),
        };
        if (z)
          desc.depthStencilAttachment = {
            view: view(z.format, n, 'd'),
            depthClearValue: 0,
            depthLoadOp: 'clear',
            depthStoreOp: 'discard',
          };
        const e = dev.createCommandEncoder(),
          q = e.beginRenderPass(desc);
        q.setPipeline(p);
        q.end();
        dev.queue.submit([e.finish()]);
      } catch {}
    },
    end() {
      live = false;
      for (const t of texs) t.destroy();
      texs.length = 0;
      views.clear();
    },
  };
}

async function ahead(dev, s) {
  const [Main, M, T] = await Promise.all([
    optional('../spstill/main.js'),
    optional('../spstill/code.js'),
    optional('../spstill/tap.js'),
  ]);
  if (
    !Main ||
    typeof Main.compile === 'function' ||
    !M ||
    typeof T?.makeComp !== 'function' ||
    typeof T?.makeModule !== 'function'
  )
    return;
  const src = String(Main.build || '');
  let n = 0;
  for (const k of Object.keys(M)) {
    const code = M[k];
    if (
      typeof code !== 'string' ||
      !/^[A-Z]+$/.test(k) ||
      !/@compute[^{]*\bfn\s+main\s*\(/.test(code) ||
      (code.match(/@compute/g) || []).length !== 1
    )
      continue;
    if (src.length > 2000 && !new RegExp('\\b' + k + '\\b').test(src)) continue;
    const label = 'spstill' + k[0] + k.slice(1).toLowerCase();
    try {
      dev.pushErrorScope('validation');
      let p;
      try {
        p = T.makeComp(dev, {
          label,
          layout: 'auto',
          compute: { module: T.makeModule(dev, code, label), entryPoint: 'main' },
        });
      } finally {
        dev.popErrorScope().catch(noop);
      }
      quiet(p);
      n++;
    } catch {}
  }
  if (n) {
    s.ahead = n;
    s.did.push('ahead');
  }
}

const plainProp = (o) => {
  const d = Object.getOwnPropertyDescriptor(o, 'prepare');
  return !Object.isFrozen(o) && (!d || ('value' in d && d.writable !== false));
};

async function setup(ctx, K, s) {
  const r = ctx.renderer,
    dev = r.device,
    W = ctx.world,
    O = ctx.options || {};
  const core = await optional('../core.js');
  const exts = Array.isArray(core?.EXTS) ? core.EXTS : [];
  const has = (n) => O[n] !== false && O[n] !== 0 && exts.some((e) => e?.name === n && typeof e.create === 'function');
  const A = globalThis.__spk;
  const did = (n) => {
    if (!s.did.includes(n)) s.did.push(n);
  };
  const t0 = now(),
    at = (n) => {
      (s.at ||= {})[n] = Math.round(now() - t0);
    };
  const me = { exts, install: noop, finish: async () => {} };
  if (K.ahead && has('spstill'))
    me.ahead = () => {
      if (!W.spstill?.off) quiet(ahead(dev, s));
    };
  if (K.join && G.ok && G.below)
    try {
      const J = joiner(dev, G.below(), /^sp(still|crust|cards|vlit)/);
      G.join = G.joined = J;
      G.joinDev = dev;
      me.finish = async () => {
        J.stop();
        G.join = null;
        if (J.stats.kernels) {
          s.join = J.stats;
          if (J.stats.joined) did('join');
        }
      };
    } catch (e) {
      s.why.push('join: ' + msg(e));
    }
  let Ln = null,
    Lw = null;
  if (K.lean && G.ok)
    try {
      Ln = await lean(ctx, K, s, O.warmPipelines !== false ? (p, d) => (Lw ||= warmer(dev)).add(p, d) : null);
    } catch (e) {
      s.why.push('lean: ' + msg(e));
    }
  if (!Ln) Watch.stop();
  if (Ln) me.built = Ln.built;
  const fin1 = me.finish;
  const fin0 = (me.finish = async () => {
    await fin1();
    if (Ln)
      try {
        if (await Ln.end()) did('lean');
      } catch (e) {
        s.why.push('lean: ' + msg(e));
      }
    Lw?.end();
  });
  if (!has('spkernel')) {
    s.idle = 'no strand kernel build';
    return me;
  }
  if (!A || typeof A.use !== 'function' || !Array.isArray(A.users) || !('compiling' in A)) {
    s.idle = 'unknown strand kernel hooks';
    return me;
  }
  if (globalThis.__pursuit || O.spkernel?.ahead === false || O.spkernel?.wait === false) {
    s.idle = 'the strand kernel does not build ahead';
    return me;
  }
  if (!G.ok) {
    if (G.why) s.idle = G.why;
    else s.why.push('no device hooks');
    return me;
  }
  G.dev = dev;
  G.staged = K.gather !== 2;
  G.watch = true;
  G.n = G.out = G.kb = G.sent = G.flushes = G.ms = 0;
  const Wm = K.warm && O.warmPipelines !== false ? warmer(dev) : null;
  let F = null;
  if (K.fold && has('spfold'))
    try {
      F = await foldSide(ctx, K, exts, Wm && ((p, d) => Wm.add(p, d)));
    } catch (e) {
      s.why.push('fold: ' + msg(e));
    }
  if (F && K.spare > 2 && has('spcrust')) {
    const T = await optional('../spcrust/tap.js');
    if (typeof T?.takeHeld !== 'function') {
      F.keep = false;
      s.kept = 'crust needs the originals';
    }
  }
  let under = null,
    shim = null,
    shimPost = null;
  const k = exts.find((e) => e.name === 'spkernel');
  const arm = () => {
    const create = k.create;
    k.create = async function (...a) {
      k.create = create;
      const post = r.stages?.post;
      if (!post || typeof post !== 'object' || !plainProp(post) || typeof post.prepare !== 'function')
        return create.apply(this, a);
      const inner = post.prepare;
      shim = async function (...b) {
        if (under)
          try {
            await under();
          } catch (e) {
            s.why.push(msg(e));
          }
        return inner.apply(post, b);
      };
      shimPost = post;
      post.prepare = shim;
      try {
        return await create.apply(this, a);
      } finally {
        if (post.prepare === shim) {
          post.prepare = inner;
          shim = null;
        }
      }
    };
  };
  const first = exts.find((e) => typeof e?.create === 'function');
  if (first && first !== k) {
    const c = first.create;
    first.create = function (...a) {
      first.create = c;
      arm();
      return c.apply(this, a);
    };
  } else arm();
  let unhold = noop;
  let leave = null,
    undoFold = noop,
    shareJob = null,
    shareX = null,
    shareWas;
  const gathered = () => {
    if (G.n > G.out) {
      did('gather');
      s.gather = {
        writes: G.n,
        sent: G.out,
        mb: +(G.kb / 1024).toFixed(1),
        sentMb: +(G.sent / 1024).toFixed(1),
        ms: Math.round(G.ms),
      };
    }
  };
  me.install = () => {
    const post = r.stages?.post,
      rep = W.spkernel;
    const ok =
      !!shim &&
      post === shimPost &&
      !!rep?.deferred &&
      !rep.off &&
      typeof W.light?.state?.ready === 'function' &&
      !W.cast?.story &&
      !globalThis.__pursuit;
    if (!ok) {
      s.idle = 'the strand kernel does not build ahead';
      G.watch = false;
      if (F) F.releaseAll();
      return;
    }
    if (F) F.load();
    let base = null,
      baseDone = true,
      sampled = false,
      foldDone = true,
      spared = null,
      spareDone = true;
    const spare = () => {
      if (!F || spared) return spared;
      spareDone = false;
      const L = F.spare.filter((q) => q.lazy && !q.lazy.job);
      if (K.spare > 0 && L.length) {
        s.spare = L.length;
        did('spare');
        at('spare');
      }
      spared = quiet(F.release()).then(() => {
        spareDone = true;
        if (s.spare) at('spareEnd');
      });
      return spared;
    };
    const most = K.share && has('spshare') && F ? Math.max(0, +K.beside | 0) : 0;
    const held = [];
    let freed = false,
      dog = 0,
      heldN = 0,
      spareHeld = false,
      asked = [];
    const free = () => {
      if (freed) return;
      freed = true;
      clearInterval(dog);
      if (F) F.hold = null;
      while (asked.length) asked.shift()();
      if (heldN) {
        s.beside = heldN;
        did('beside');
        at('beside');
      }
      while (held.length) held.shift()();
      if (spareHeld) spare();
    };
    unhold = free;
    const watch = () => {
      const t = now();
      dog ||= setInterval(() => {
        let n = 0;
        for (const q of G.asked) if (!q.done && q.dev === dev) n++;
        if (n < 2 || W.spkernel?.ready || W.spkernel?.off || now() - t > 20000) free();
      }, 40);
    };
    const mine = {
      name: 'spboot',
      ahead: true,
      build() {
        if (sampled) return;
        sampled = true;
        at('sampled');
        base = A.compiling || null;
        if (base) {
          baseDone = false;
          quiet(base).then(() => {
            baseDone = true;
            at('compiled');
          });
        }
        if (most > 0 && base && !freed) {
          const L = F.keep ? [] : F.spare.filter((q) => q.lazy && !q.lazy.job);
          if (K.spare > 0 && L.length) {
            spareHeld = true;
            heldN = L.length;
            s.spare = L.length;
            did('spare');
          }
          const sort = () => {
            const L = asked;
            asked = [];
            const n = freed ? 0 : Math.max(0, Math.min(L.length, most - heldN));
            L.forEach((go, i) => {
              if (i < L.length - n) go();
              else held.push(go);
            });
            if (n) {
              heldN += n;
              watch();
            }
          };
          F.hold = (go, d) => {
            if (freed || heldN >= most || !/^spf\./.test(d.label || '')) return go();
            if (!asked.length) queueMicrotask(sort);
            return new Promise((ok, no) =>
              asked.push(() => {
                try {
                  go().then(ok, no);
                } catch (x) {
                  no(x);
                }
              }),
            );
          };
          if (spareHeld) watch();
          setTimeout(() => {
            if (G.on) G.later(0);
            if (!spareHeld) spare();
          }, 0);
          return;
        }
        setTimeout(() => {
          if (G.on) G.later(0);
          spare();
        }, 0);
      },
    };
    leave = A.use(mine);
    {
      const i = A.users.indexOf(mine);
      if (i > 0) {
        A.users.splice(i, 1);
        A.users.unshift(mine);
      }
    }
    const u = F && A.users.find((x) => x?.name === 'spfold' && typeof x.build === 'function');
    if (u) {
      const b = u.build;
      const w = (u.build = function (...a) {
        if (F.job || !A.compiling || (baseDone && sampled && !K.always)) return b.apply(this, a);
        let why = '';
        try {
          why = F.blocked();
        } catch (e) {
          why = msg(e);
        }
        if (why) {
          s.foldWaits = why;
          return b.apply(this, a);
        }
        let began = false;
        try {
          at('fold');
          began = F.begin(this, b, a, A);
        } catch (e) {
          s.why.push('fold: ' + msg(e));
          console.warn('[spboot] fold:', e?.stack || e);
          return;
        }
        if (began) {
          did('fold');
          foldDone = false;
          F.job.then(() => {
            foldDone = true;
            at('foldEnd');
          });
          return;
        }
        if (F.job) return F.job;
        return b.apply(this, a);
      });
      undoFold = () => {
        if (u.build === w) u.build = b;
      };
    } else if (F && F.mine.length) s.foldWaits = 'fold has no hook beside the kernel';
    under = async () => {
      under = null;
      at('kernel');
      G.stop();
      free();
      await quiet(base);
      spare();
      const X = globalThis.__spshare;
      if (
        K.share &&
        sampled &&
        A.isReady &&
        !W.spkernel?.off &&
        has('spshare') &&
        X &&
        typeof X.load === 'function' &&
        !X.dead &&
        !X.ready &&
        (!foldDone || !spareDone || K.always)
      ) {
        at('share');
        did('share');
        shareX = X;
        shareWas = X.on;
        shareJob = quiet(X.load());
        await shareJob;
        at('shareEnd');
        try {
          X.on = false;
        } catch {}
      }
      if (F?.job) await F.job;
      if (Ln) await quiet(Ln.drained());
      at('host');
    };
    me.enter = () => {
      if (K.gather) G.start();
    };
  };
  me.finish = async () => {
    await fin0();
    under = null;
    try {
      G.stop();
      gathered();
    } catch {}
    try {
      leave?.();
    } catch {}
    undoFold();
    if (shareJob) {
      await shareJob;
      try {
        if (shareX && !shareX.on) shareX.on = shareWas ?? true;
      } catch {}
    }
    unhold();
    if (F) {
      if (F.job) await F.job;
      await quiet(F.job ? F.release() : F.releaseAll());
      if (F.job && F.keep && K.spare > 2) {
        let why = '';
        const t = now();
        if (!isFastloadOn(ctx, 'boot')) {
          try {
            why = F.covered(60);
          } catch (x) {
            why = msg(x);
          }
        }
        if (why) {
          s.kept = why;
          await quiet(F.releaseAll());
        } else {
          const n = F.after();
          if (n) {
            s.uncompiled = n;
            s.checkMs = Math.round(now() - t);
          }
        }
      }
      F.end();
    }
    at('end');
    G.watch = false;
    G.asked.length = 0;
    Wm?.end();
  };
  return me;
}

export const ext = {
  name: 'spboot',
  order: 2500,
  async early(ctx, api) {
    S = report(ctx);
    const o = ctx.options?.spboot;
    const K = Object.assign(
      api.params,
      KNOBS,
      isFastloadOn(ctx, 'boot') ? { spare: 3, beside: 0 } : {},
      o && typeof o === 'object' ? o : {},
    );
    for (const k in KNOBS) {
      const v = ctx.options?.tune?.['spboot.' + k];
      if (v !== undefined) K[k] = +v;
    }
    if (o === false || o === 0) {
      S.on = false;
      S.why.push('switched off at load');
      Watch.stop();
      return;
    }
    const s = S;
    try {
      const me = await setup(ctx, K, s);
      const tell = () => console.log('[spboot]', JSON.stringify(s));
      const close = () => {
        try {
          me.built?.();
        } catch {}
        try {
          me.ahead?.();
        } catch {}
        try {
          me.install();
        } catch (e) {
          s.why.push(msg(e));
          console.warn('[spboot]', e?.stack || e);
        }
        const post = ctx.renderer.stages?.post,
          top = post?.prepare;
        if (typeof top !== 'function') {
          quiet(me.finish()).then(tell);
          return;
        }
        const w = async function (...b) {
          if (post.prepare === w) post.prepare = top;
          try {
            me.enter?.();
          } catch {}
          try {
            return await top.apply(this, b);
          } finally {
            try {
              await me.finish();
            } catch (e) {
              s.why.push(msg(e));
            }
            tell();
          }
        };
        post.prepare = w;
      };
      const last = me.exts.filter((e) => typeof e?.create === 'function').pop();
      if (last && last !== ext) {
        const c = last.create;
        last.create = async function (...a) {
          last.create = c;
          try {
            return await c.apply(this, a);
          } finally {
            close();
          }
        };
      } else close();
    } catch (e) {
      s.why.push('gave up: ' + msg(e));
      console.warn('[spboot]', e?.stack || e);
      G.watch = false;
      Watch.stop();
    }
  },
  create(ctx) {
    if (S && !ctx.world.spboot) ctx.world.spboot = S;
    return null;
  },
  off(v) {
    if (S) S.on = !!v;
  },
};
