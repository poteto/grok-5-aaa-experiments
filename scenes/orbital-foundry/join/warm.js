// Keeps the idle host ready, so that crossing between the exterior and the interior does not stall.
//
// On Apple GPUs, memory that no command has used for about a second stops being resident. With both hosts
// loaded the first frame of a host that sat idle then waits 0.1-2 s on the GPU.
// An empty submit does not prevent it, and neither do small copies out of the host's buffers and textures.
// Re-issuing the frame's own passes does, even when every dispatch and draw is an indirect one of size zero.
// Letting a host's memory go is costly too: about 1.2 s after a host stops being used, playback stalls for
// 50-170 ms. So the host just left stays resident as well while the film plays.
//
// This records which pipelines, bind groups and targets the frames around each crossing use, and replays that
// list on the idle host about twice a second with zero-sized work and load/store attachments. The replay
// writes nothing and does not call into the host.
//
// `--opt 'warm={"off":true}'` turns it off.
import { keeper, newStats, thenable, EVERY } from './warm-core.js';

const QUIET = 100; // ms after a crossing left free of replays
const early = new WeakMap(); // exterior ctl -> warmer started by hold()
export const page = { ctx: null }; // the lifecycle context, set by hook-warm.js
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Optional. Call once the exterior is mounted and before waiting for the interior, with the same ctx as
 *  warmer(). Records the exterior while its memory is still resident and keeps it so until ready(). */
export function hold(ctx) {
  if (!ctx?.ext?.ctl) return null;
  if (early.has(ctx.ext.ctl)) return early.get(ctx.ext.ctl);
  const w = warmer(ctx);
  early.set(ctx.ext.ctl, w);
  w.hold();
  return w;
}

/** The keeper inside a worker, reached through the worker host's bridge or a BroadcastChannel. */
function remote(S, now, A) {
  let post,
    close = () => {},
    sent = -1e9,
    idle = false,
    learned = null;
  const hear = (m) => {
    if (!m) return;
    if (m.k === 'stats') S.worker = m.s;
    if (m.k === 'learned') learned?.();
  };
  if (A && typeof A.send === 'function' && typeof A.on === 'function') {
    post = (m) => {
      try {
        A.send('warm', m);
      } catch {}
    };
    const un = A.on('warm', hear);
    if (typeof un === 'function') close = un;
  } else if (typeof BroadcastChannel === 'function') {
    const ch = new BroadcastChannel('join-warm');
    post = (m) => {
      try {
        ch.postMessage(m);
      } catch {}
    };
    ch.onmessage = (e) => hear(e.data);
    close = () => ch.close();
  } else return null;
  post({ k: 'hello' });
  return {
    remote: true,
    idle(t, left) {
      const n = now();
      if (idle && n - sent < 250) return;
      idle = true;
      sent = n;
      post({ k: 'idle', t, left });
    },
    shown() {
      idle = false;
      post({ k: 'shown' });
    },
    learn: (t) =>
      new Promise((r) => {
        learned = r;
        post({ k: 'learn', t });
      }),
    dispose() {
      post({ k: 'stop' });
      try {
        close();
      } catch {}
    },
  };
}

export function warmer(ctx) {
  const was = ctx.ext && early.get(ctx.ext.ctl);
  if (was) {
    early.delete(ctx.ext.ctl);
    was.adopt(ctx);
    return was;
  }
  const { cfg, timeline: TL } = ctx;
  const O = {
    ...(cfg.opt?.warm && typeof cfg.opt.warm === 'object' ? cfg.opt.warm : {}),
    ...(globalThis.__warmOpt || {}),
  };
  if (cfg.opt?.warm === false || cfg.opt?.warm === 'off')
    return { hold() {}, async ready() {}, frame() {}, dispose() {} };
  const now = ctx.now || (() => performance.now());
  const at = cfg.at,
    from = cfg.from,
    len = cfg.len;
  const extD = cfg.extDuration ?? TL.extDuration ?? TL.duration - len;
  const end = at + len,
    total = extD + len,
    tail = at < extD - 1e-9;
  const back = tail ? at : 0; // exterior time after the interior
  const S = (globalThis.__warm = newStats());
  const hosts = {};
  let dead = false,
    active = null,
    since = -1e9,
    timer = 0;
  const note = (e) => {
    if (S.errors.length < 6) S.errors.push(String(e?.message || e).slice(0, 200));
  };
  const state = (h) => {
    if (!h || !h.ctl) return null;
    let s = hosts[h.name];
    if (s && s.ctl === h.ctl) {
      s.h = h;
      return s;
    }
    if (s) s.dispose();
    const inner = h.name === 'int';
    if (inner && ((h.H && !h.H.el) || (!h.H && !h.device))) {
      const L = page.ctx,
        A = [h.A, L?.shared?.worker, L?.host].find(
          (x) => x && typeof x.send === 'function' && typeof x.on === 'function',
        );
      s = remote(S, now, A) || { remote: true, idle() {}, shown() {}, learn() {}, dispose() {} };
      s.ctl = h.ctl;
      s.h = h;
      return (hosts.int = s);
    }
    if (!h.device) return null;
    const ref = { h };
    s = keeper({
      name: h.name,
      ctl: h.ctl,
      device: h.device,
      A: h.A,
      H: h.H,
      win: h.win,
      realm: h.realm,
      draw: (t) => ctx.hidden(ref.h, t),
      cuts: inner ? cfg.intCuts : cfg.extCuts,
      lo: inner ? from : 0,
      hi: inner ? from + len : extD,
      stats: S,
      now,
      only: O.keep === false,
    });
    Object.defineProperty(s, 'h', {
      get: () => ref.h,
      set: (v) => {
        ref.h = v;
      },
    });
    // Frames others draw are recorded for free: the interior's, and the exterior's around the crossing.
    const near = new Set([s.shot(back), ...(at > 0 ? [s.shot(at - 1e-3)] : [])]);
    s.observe(inner ? (t) => t >= from - 1e-6 && t < from + len : (t) => near.has(s.shot(t)));
    return (hosts[h.name] = s);
  };
  const prep = (s) => (t) => {
    try {
      Promise.resolve(ctx.prepare?.(s.h, t)).catch(() => {});
    } catch {}
  };
  /** The crossing ahead of joined time t: seconds left, host entered, its time. */
  const ahead = (t) => {
    if (t < at) return [at - t, 'int', from];
    if (t < end || !tail) return [end - t, 'ext', back];
    return [total - t + at, 'int', from];
  };
  /** Records the exterior's frames on both sides of the interior, entering the later shot as playback does. */
  // Later exterior shots go cold too while the interior holds its memory, and each cut into one then stalls.
  const later = O.ahead === false ? [] : (cfg.extCuts || []).map(Number).filter((c) => c > back + 1e-6 && c < extD);
  const learnExt = (X) => {
    if (!X.off) for (const c of later) X.learn(c, 2);
    if (tail && at > 0) {
      const pre = X.shot(at - 1e-3);
      X.learn(Math.max(pre, at - 0.5), 2);
      X.learn(back, 3);
      X.draw(0, true);
    } else X.learn(0, 3);
  };
  const api = {
    adopt(c) {
      ctx = c;
    },
    hold() {
      const a = now();
      try {
        const X = state(ctx.ext);
        if (!X) return;
        learnExt(X);
        if (!X.off && O.keepLoading !== false)
          timer = setInterval(() => {
            if (now() - a > 60000) {
              clearInterval(timer);
              return;
            }
            if (!X.busy)
              try {
                X.touch();
                X.track();
              } catch (e) {
                note(e);
                clearInterval(timer);
              }
          }, EVERY);
      } catch (e) {
        note(e);
      }
      S.holdMs = Math.round(now() - a);
    },
    async ready() {
      const a = now();
      clearInterval(timer);
      timer = 0;
      try {
        const X = state(ctx.ext),
          I = state(ctx.int);
        if (!X || dead) return;
        const jobs = [];
        if (I?.remote) jobs.push(I.learn(from));
        else if (I) {
          const r = I.learn(from, 2);
          if (thenable(r)) await r;
        }
        // Not recorded early: the interior was ready first, or the controller has no early call.
        // The exterior has just loaded in the first case, so recording now is cheap.
        if (!X.rec(X.shot(back)) && (ctx.prerender || !I)) learnExt(X);
        X.touch();
        if (I && !I.remote) I.touch();
        if (jobs.length) await Promise.race([Promise.all(jobs), sleep(500)]);
      } catch (e) {
        note(e);
      }
      S.readyMs = Math.round(now() - a);
    },
    frame(t, name) {
      if (dead || O.off || globalThis.__warmOpt?.off) return;
      try {
        step(t, name);
      } catch (e) {
        note(e);
        api.dispose();
      }
    },
    dispose() {
      dead = true;
      clearInterval(timer);
      for (const k in hosts) {
        try {
          hosts[k].dispose();
        } catch {}
        delete hosts[k];
      }
    },
  };
  function step(t, name) {
    const n = now();
    const late = !hosts.int && ctx.int;
    const A = state(name === 'int' ? ctx.int : ctx.ext),
      s = state(name === 'int' ? ctx.ext : ctx.int);
    // An interior that arrives during playback is learned one frame at a time.
    if (late && hosts.int?.remote && name !== 'int') hosts.int.learn(from);
    if (late && hosts.int && !hosts.int.remote && name !== 'int') {
      const I = hosts.int;
      I.todo = I.plan(from, 2);
      I.rest(0);
      prep(I)(from);
    }
    const [left, who, lt] = ahead(t);
    if (name !== active) {
      since = active === null ? -1e9 : n;
      active = name;
      if (A?.remote) A.shown();
      else if (A) {
        A.todo = [];
        A.rest(0);
      }
      if (s && !s.remote) s.rest(QUIET);
    }
    if (A && !A.remote) A.used = n;
    if (n - since < QUIET) return;
    // Before the interior, the exterior shot that follows it is idle too.
    if (A && !A.remote && !A.off && name === 'ext' && tail && t < at && A.cycle([A.shot(back)])) return;
    // After the interior, keep every other exterior shot resident, the opening included for the loop.
    // While inside, the idle exterior's own cycle below already covers all of them.
    if (later.length && A && !A.remote && !A.off && name === 'ext' && tail && t >= end) {
      const cur = A.shot(t - len);
      if (A.cycle([...A.recs.keys()].filter((k) => k !== cur))) return;
    }
    if (!s || who !== s.h.name) return;
    if (s.remote) {
      s.idle(lt, left);
      return;
    }
    s.idle(lt, left, n - since, prep(s));
  }
  return api;
}
