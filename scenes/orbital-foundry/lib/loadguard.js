//
//
//
//
//
//
//
//
//
import { CONFIG } from './config.js';

const STAGES = ['scene', 'meshes', 'sky', 'lighting'];
const PORTION = 200 * 1048576;
const none = () => {};
const text = (e) => String(e?.message ?? e);
const why = (i) => [i?.reason, i?.message].filter(Boolean).join(': ') || 'unknown';
const tick = (ms) => new Promise((r) => setTimeout(r, ms));

const settings = () => {
  const G = globalThis.__cfg || {};
  return { ...CONFIG.perfConfig, ...G.config?.perfConfig, ...G.perfConfig };
};
export function guardOn() {
  const v = settings().loadGuard;
  return v !== false && v !== 'off' && v !== 0;
}

function failure(kind, stage, msg, cause) {
  const head = { lost: 'GPU lost', gpu: 'GPU error', error: 'Load failed' }[kind];
  const e = new Error(
    `${head} ${stage === 'running' ? 'after loading' : `during load stage "${stage}"`}: ${msg}`,
    cause === undefined ? undefined : { cause },
  );
  return Object.assign(e, { stage, gpuLost: kind === 'lost', loadGuard: kind });
}

const OFF = { open: none, enter: none, done: none, dispose: none, sent: none };

/* 
                                                                                                             
                                                                    
                                                                                                                  
 */
function holdBack(d, U, dead) {
  const Q = d.queue,
    list = [];
  let sent = 0,
    total = 0;
  const put = (c, k) => {
    Q.writeBuffer(c.b, c.o, c.data.buffer, c.data.byteOffset + c.o, k);
    c.o += k;
  };
  const rest = async () => {
    const t = performance.now();
    await Q.onSubmittedWorkDone();
    U.waitMs += Math.round(performance.now() - t);
    sent = 0;
  };
  const h = {
    put(b, data) {
      list.push({ b, data, o: 0 });
      total += data.byteLength;
      U.MB = Math.round(total / 1048576);
      return b;
    },
    now() {
      if (!list.length) return;
      U.early++;
      for (const c of list) put(c, c.data.byteLength - c.o);
      list.length = 0;
    },
    done: tick(0).then(async () => {
      await rest(); //
      while (list.length && !dead()) {
        const c = list[0],
          n = c.data.byteLength - c.o;
        //
        if (sent && (sent >= PORTION || (c.o === 0 && sent + n > PORTION))) {
          await rest();
          continue;
        }
        if (!sent) U.portions++;
        const k = Math.min(n, PORTION - sent);
        put(c, k);
        sent += k;
        if (c.o >= c.data.byteLength) list.shift();
      }
      if (sent && !dead()) await rest();
    }),
  };
  h.done.catch(none);
  return h;
}

let cur = null; //

/*                                   */
export async function guardMount(body, canvas, options) {
  if (!guardOn()) {
    cur = null;
    globalThis.__loadGuard = { on: false };
    return body(canvas, options, OFF);
  }
  let device = null,
    held = null,
    stopAhead = null,
    gpuErr = null,
    err = null,
    closed = false,
    reject,
    lostNow;
  const done = new Set();
  const S = (globalThis.__loadGuard = {
    on: true,
    stage: 'device',
    done: [],
    error: null,
    lost: null,
    disposed: false,
    ahead: { stopped: null, ignored: 0 },
    helper: H.state,
    uploads: {
      on: settings().loadGuardUploads === true,
      portionMB: PORTION / 1048576,
      MB: 0,
      portions: 0,
      waitMs: 0,
      early: 0,
    },
    whenLost: new Promise((r) => {
      lostNow = r;
    }),
  });
  //
  Object.defineProperties(S, {
    //
    aheadFailed: {
      value(e) {
        if (e?.reason === 'internal') stop('internal: ' + text(e));
        else S.ahead.ignored++;
      },
    },
    aheadStopped: { value: () => !!(S.ahead.stopped || S.error) },
    hold: {
      value: (d, bytes) =>
        S.uploads.on && d === device && !closed && !held && bytes > PORTION
          ? (held = holdBack(d, S.uploads, () => !!err || closed))
          : null,
    },
  });
  const halt = new Promise((_, r) => {
    reject = r;
  });
  halt.catch(none);
  const stop = (w) => {
    if (!stopAhead) return;
    const f = stopAhead;
    stopAhead = null;
    S.ahead.stopped = w;
    try {
      f();
    } catch {}
  };
  const fail = (e) => {
    if (err || closed) return err || e;
    err = e;
    S.error = { kind: e.loadGuard, stage: e.stage, message: e.message };
    stop(e.loadGuard);
    reject(e);
    return e;
  };
  const check = (stage) => {
    if (err) throw err;
    if (gpuErr !== null) throw fail(failure('gpu', stage, gpuErr));
  };
  const next = () => STAGES.find((k) => !done.has(k)) || 'ready';
  const g = {
    open(d, end) {
      device = d;
      stopAhead = end;
      S.stage = next();
      Promise.resolve(d.lost).then((i) => {
        if (S.disposed || (closed && S.stage !== 'running')) return;
        const e = failure('lost', S.stage, why(i));
        S.lost = { stage: S.stage, reason: i?.reason || 'unknown', message: i?.message || '' };
        //
        console.error('GPU device lost. ' + e.message);
        lostNow(e);
        if (S.stage === 'running') {
          S.error = { kind: 'lost', stage: 'running', message: e.message };
          try {
            options?.onGpuLost?.(e);
          } catch (x) {
            console.error(x);
          }
        } else fail(e);
      }, none);
      d.addEventListener?.('uncapturederror', (ev) => {
        if (closed) return;
        gpuErr ??= String(ev.error?.message ?? 'unknown');
        stop('gpu');
      });
    },
    /*                                          */
    enter(to) {
      check(S.stage);
      if (to === 'warmup') {
        S.done.push('ready');
        stopAhead = null;
      }
      S.stage = to;
    },
    done(k) {
      check(k);
      if (!STAGES.includes(k) || done.has(k)) return;
      done.add(k);
      S.done.push(k);
      S.stage = next();
    },
    dispose() {
      S.disposed = true;
      closed = true;
    },
    /*                                               */
    sent() {
      return held?.done;
    },
  };
  cur = g;
  const run = body(canvas, options, g);
  try {
    const ctl = await Promise.race([run, halt]);
    check(S.stage);
    S.done.push(S.stage);
    S.stage = 'running';
    closed = true;
    stopAhead = null;
    return ctl;
  } catch (e) {
    if (cur === g) cur = null;
    if (!err && device) {
      //
      await Promise.race([halt.catch(none), tick(50)]);
    }
    const out =
      err ||
      fail(
        gpuErr !== null && /^GPU error: /.test(text(e))
          ? failure('gpu', S.stage, text(e).slice(11), e)
          : failure('error', S.stage, text(e), e),
      );
    closed = true;
    Promise.resolve(run).then((c) => {
      try {
        c?.dispose?.();
      } catch {}
    }, none);
    return Promise.reject(out);
  }
}

/*                                                                                */
export const stageGuard = () => {
  const g = cur || OFF;
  cur = null;
  return g;
};

//
const H = { dev: null, state: { checks: 0, stopped: null, handedBack: 0 } };
const down = (w) => {
  if (!H.state.stopped) {
    H.state.stopped = w;
    console.info('load guard: helper device stopped (' + w + '); the rest is left to the real compile');
  }
};
export const helperDown = () => !!H.state.stopped && guardOn();

export function guardHelper(dev) {
  if (!guardOn()) return dev;
  H.dev = dev;
  Promise.resolve(dev.lost).then((i) => down('lost: ' + why(i)), none);
  dev.addEventListener?.('uncapturederror', (ev) => down('error: ' + (ev.error?.message ?? 'unknown')));
  return dev;
}

/*                                                                                      */
export async function guardCheck(check, code) {
  if (!guardOn()) return check(code);
  const back = () => {
    H.state.handedBack++;
    return null;
  };
  if (H.state.stopped) return back();
  let r;
  try {
    r = await check(code);
  } catch (e) {
    down('error: ' + text(e));
    return back();
  }
  if (r === null) {
    down('unavailable');
    return back();
  }
  H.state.checks++;
  //
  if (!H.state.stopped && H.dev && (r.length || H.blaming)) {
    try {
      H.dev.pushErrorScope('validation');
      const sm = H.dev.createShaderModule({
        code: '@compute @workgroup_size(1) fn main() { let x = loadGuardProbe; }',
      });
      const info = await sm.getCompilationInfo();
      await H.dev.popErrorScope();
      await tick(0);
      if (!info.messages.some((m) => m.type === 'error')) down('stopped answering');
    } catch (e) {
      down('error: ' + text(e));
    }
  }
  if (H.state.stopped) return back();
  H.blaming = H.blaming || r.length > 0;
  return r;
}
