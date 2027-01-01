import { isFastloadOn } from '../spboot/fastload-plan.js';

import { H, API } from './hook.js';
import { optional, recording, offerKept } from './spkeep.js';

const saveOn = (o) =>
  !(o?.spsave === false || o?.spsave === 0 || (o?.tune?.['spsave.on'] !== undefined && !(+o.tune['spsave.on'] > 0)));
import { keeper, b64, pack, setKey } from './keep.js';
import { hold, release as drop, rowsIn } from './rows.js';
import { bindings } from './shape.js';

let F = null,
  live = true,
  cfg = null,
  rep = null,
  claimed = false,
  K = null;

const NUM = { pre: 1, kept: 0 };

const SUB = ['park', 'store', 'more', 'defer', 'twins', 'check', 'standby', 'prove', 'rows'];
const conf = (ctx) => {
  const o = ctx.options.spkernel;
  if (o === false || o === 0) return null;
  const c = { defer: true, wait: true, ...(o && typeof o === 'object' ? o : {}) };
  for (const k of SUB) {
    const v = ctx.options.tune?.['spkernel.' + k] ?? c[k];
    if (v !== undefined) c[k] = !!+v;
  }
  const numDef = isFastloadOn(ctx) ? { ...NUM, kept: 2 } : NUM;
  for (const k in NUM) {
    const v = ctx.options.tune?.['spkernel.' + k] ?? c[k];
    c[k] = v === undefined ? numDef[k] : +v || 0;
  }
  if (!saveOn(ctx.options)) c.rows = false;
  if (recording(ctx.options)) c.record = 1;
  return c;
};

async function claimTwins(ctx) {
  const api = ctx.world.room || globalThis.__roomApi,
    ro = ctx.options.room || {};
  if (!api?.idle?.add || !api.on || ro.idle === false) return false;
  const [T, core] = await Promise.all([optional('../room/twin.js'), import('../core.js')]);
  if (!T?.knownRules || !core.EXTS) return false;
  const has = (n) => core.EXTS.find((e) => e.name === n);
  if (has('rival')?.room?.idle !== undefined) return false;
  const rules = (await T.knownRules({ ctx, has: (n) => (n === 'rival' ? has(n) : null) }, (p) => optional(p))).filter(
    (q) => q.by === 'rival',
  );
  if (!rules.length || !rules.every((q) => Array.isArray(q.pipes))) return false;
  if (typeof ro.idle === 'object' && (ro.idle.rival === false || rules.some((q) => ro.idle[q.name] === false)))
    return false;
  for (const q of rules) {
    const pipes = q.pipes.filter((p) => p !== 'heroStrand');
    api.idle.add({ ...q, pipes: pipes.length ? pipes : ['spkNone'] });
  }
  return true;
}

optional('../room/ext.js').then(
  (M) => {
    const room = M?.ext;
    if (!room?.early || room.__spk) return;
    const f = room.early;
    room.__spk = 1;
    room.early = async function (ctx, api) {
      const c = conf(ctx);
      claimed = false;
      if (c && c.twins !== false)
        try {
          claimed = await claimTwins(ctx);
        } catch (e) {
          console.warn('[spkernel] room twins kept:', e?.message || e);
        }
      return f.call(this, ctx, api);
    };
  },
  () => {},
);

export const ext = {
  name: 'spkernel',
  order: 3000,
  async early(ctx, api) {
    F = null;
    live = true;
    cfg = conf(ctx);
    Object.assign(api.params, { on: 1 });
    for (const k of SUB) api.params[k] = cfg && cfg[k] === false ? 0 : 1;
    for (const k in NUM) api.params[k] = cfg ? cfg[k] : NUM[k];
    K?.end();
    K = null;
    API.keep = null;
    H.met = H.final = null;
    H.prints = null;
    rep = { live: 0 };
    if (claimed) rep.twins = 'replaced';
    claimed = false;
    H.defer = null;
    H.lazy.length = 0;
    if (!API.settle) API.reset();
    if (!cfg) {
      H.off = true;
      API.done(false);
      if (ctx.world) {
        rep.off = 'switched off at load';
        Object.defineProperty(rep, 'health', {
          enumerable: true,
          configurable: true,
          writable: true,
          value: () => ({ state: 'off', served: 0, total: 0, why: ['switched off at load'] }),
        });
        ctx.world.spkernel = rep;
      }
      return;
    }
    H.off = false;
    H.wide = true;
    API.rows = () => 0;
    if (H.rows) {
      drop(H);
      H.rows.clear();
      if (cfg.rows !== false) {
        hold(H, bindings);
        API.rows = (src) => {
          try {
            return H.rows.size
              ? Object.values(
                  rowsIn(
                    src,
                    /@compute\b[^;{}]*?\bfn\s+(\w+)/.exec(src)?.[1] || 'main',
                    bindings(src).filter((b) => b.space === 'storage' && b.mode === 'read' && b.g > 0),
                  ),
                ).reduce((a, l) => a + l.length, 0)
              : 0;
          } catch {
            return 0;
          }
        };
      }
    }
    const dev = ctx.renderer.device;
    if (ctx.renderer.frameBuf && !H.mir.has(ctx.renderer.frameBuf)) H.mirror(ctx.renderer.frameBuf);
    if (cfg.defer && cfg.wait) H.defer = (k) => k.dev === dev && !H.lazy.length;
    H.standby = cfg.standby !== false;
    if (H.defer && H.standby && (cfg.pre || cfg.kept || cfg.record))
      try {
        const plain = ['park', 'store', 'more', 'check', 'prove'].every((k) => cfg[k] !== false) && !cfg.proveK;
        const tag = () =>
          API.users
            .map((u) => {
              try {
                return typeof u.tag === 'function' ? u.tag() : u.tag || (u.pre || u.edit ? u.name || '?' : '');
              } catch {
                return '?';
              }
            })
            .filter(Boolean)
            .sort()
            .join(',');
        const O = ctx.options,
          tuned = Object.keys(O.tune || {}).some((k) => !/^sp/.test(k));
        const set = import('../core.js').then(
          (c) => setKey(O, c.exTune?.() || {}),
          () => setKey(O, {}),
        );
        if ((plain && !tuned) || cfg.record)
          K = keeper(H, dev, {
            name: cfg.rows !== false ? 'known' : 'known0',
            pre: cfg.pre > 0,
            hold: cfg.kept > 0,
            make: !!cfg.record,
            tag,
            set,
          });
        else if (plain && tuned) rep.rec = { skip: 'other settings' };
        API.keep = K;
        if (K) {
          cfg.keeper = K;
          rep.rec = K.info;
          if (cfg.kept > 0 || cfg.record) H.prints = new WeakMap();
        }
      } catch (e) {
        K = null;
        H.met = H.final = null;
        console.warn('[spkernel] record:', e?.message || e);
      }
  },
  async create(ctx, api) {
    if (!cfg) return null;
    const r = ctx.renderer,
      post = r.stages.post;
    ctx.world.spkernel = rep;
    const R0 = rep;
    Object.defineProperty(rep, 'health', {
      enumerable: true,
      writable: true,
      configurable: true,
      value: () => {
        try {
          if (F && rep === R0) return F.health();
        } catch (e) {
          return { state: 'off', served: 0, total: 0, why: ['failed'] };
        }
        return { state: 'off', served: 0, total: 0, why: [String(R0.off || 'not built')] };
      },
    });
    H.defer = null;
    if (H.rows) drop(H);
    if (K?.wait) await K.wait;
    const release = () => {
      if (K) K.held = false;
      return Promise.all(H.lazy.map((L) => L.start()));
    };
    if (!post || typeof post !== 'object') rep.off = 'no post stage';
    else
      try {
        F = await (await import('./main.js')).setup(ctx, api.params, cfg, rep);
      } catch (e) {
        rep.off = 'failed';
        console.warn('[spkernel] off:', e?.stack || e);
      }
    if (!F) {
      K?.end();
      H.run = null;
      H.wide = false;
      H.spare?.clear();
      API.done(false);
      await release();
      return null;
    }
    const me = F;
    me.on = live;
    Object.defineProperties(rep, {
      coverage: { value: me.coverage },
      stats: { value: me.stats },
      dev: { value: me.dev },
    });
    if (H.lazy.length) rep.deferred = 1;
    const go = () => {
      const t = performance.now();
      const job = me
        .learn()
        .then(async (ok) => {
          if (!ok) {
            const lost = Object.entries(rep.fox || {})
              .filter(([, q]) => q.off)
              .map(([k, q]) => k + ' (' + q.off + ')');
            if (!rep.off && !rep.why && lost.length) rep.why = 'host kernel kept for ' + lost.join(', ');
            await release();
          } else if (cfg.standby !== false && H.lazy.length && K?.held) {
            rep.standby = { held: cfg.kept };
            if (cfg.kept < 2) {
              K.late = release();
            }
          } else if (cfg.standby !== false && H.lazy.length) {
            const w = performance.now();
            await release();
            rep.standby = {
              ms: H.lazy[0].ms,
              waitMs: Math.round(performance.now() - w),
              ready: H.lazy.every((L) => !!L.pipe) ? 1 : 0,
            };
          }
          H.wide = false;
          H.spare?.clear();
          K?.end();
          rep.ms = Math.round(performance.now() - t);
          console.log('[spkernel]', JSON.stringify(rep));
        })
        .catch((e) => {
          rep.off ||= 'failed';
          console.warn('[spkernel] off:', e?.stack || e);
          API.done(false);
          if (K?.held || K?.late) return release();
        });
      Object.defineProperty(rep, 'done', { value: job, configurable: true });
      return job;
    };
    const settle = async () => {
      H.prints = null;
      if (K?.made) {
        const M = K.made;
        if (M.blobs.code) {
          Object.defineProperty(rep, 'record', { value: () => b64(pack(M.head, M.blobs)), configurable: true });
          offerKept('known', async () => pack(M.head, M.blobs));
        }
      }
      if (K && !K.held && !K.late && rep.standby?.held && rep.standby.ready === undefined)
        rep.standby = {
          held: cfg.kept,
          ms: H.lazy[0].ms,
          ready: H.lazy.every((L) => !!L.pipe) ? 1 : 0,
          why: K.info.proof || 'not compared',
        };
      if (K && !K.held && !K.late) {
        K.rec = K.ahead = null;
      }
      if (!K || !(K.held || K.late)) return;
      let why = '';
      if (K.held)
        try {
          why = rep.off ? 'off' : rep.stale ? 'values moved' : !live ? 'switched off' : me.covered();
        } catch (e) {
          why = String(e?.message || e);
        }
      if (K.held && !why) {
        rep.standby = { held: 2, ready: 0 };
        K.idle = true;
        return;
      }
      K.rec = null;
      const w = performance.now();
      await (K.late || release());
      K.late = null;
      rep.standby = {
        held: cfg.kept,
        ms: H.lazy[0].ms,
        waitMs: Math.round(performance.now() - w),
        ready: H.lazy.every((L) => !!L.pipe) ? 1 : 0,
        ...(why ? { why } : {}),
      };
    };
    const prepare = post.prepare;
    post.prepare = async function (...a) {
      post.prepare = prepare;
      const st = ctx.world.light?.state;
      if (
        H.lazy.length &&
        cfg.ahead !== false &&
        (typeof st?.ready === 'function' || (!st && API.users.some((u) => u.build)))
      ) {
        try {
          (await optional('../../world/camera_cover.js'))?.armCoverage?.();
        } catch {}
        try {
          st.ready();
        } catch {}
        await go();
        const v = prepare ? await prepare.apply(this, a) : undefined;
        if (!rep.off)
          try {
            const c = me.settled();
            if (c) {
              rep.stale = 1;
              rep.why = 'moved while preparing: ' + c;
              await release();
            }
          } catch {}
        if (!rep.off && me.prove)
          try {
            await me.prove();
          } catch {}
        try {
          await settle();
        } catch {
          await release();
        }
        return v;
      }
      const v = prepare ? await prepare.apply(this, a) : undefined;
      const job = go();
      if (cfg.wait) {
        await job;
        if (!rep.off && me.prove)
          try {
            await me.prove();
          } catch {}
        try {
          await settle();
        } catch {
          await release();
        }
      }
      return v;
    };
    return null;
  },
  off(v) {
    live = !!v;
    if (F) F.on = live;
    if (!live && K?.idle)
      try {
        K.idle = false;
        K.drop();
      } catch {}
  },
};
