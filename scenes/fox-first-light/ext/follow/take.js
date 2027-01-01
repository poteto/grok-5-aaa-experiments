const fin = Number.isFinite;
const num = (...v) => v.find(fin);
const r3 = (v) => Math.round(v * 1000) / 1000;

export const LIVE = { on: false, M: null, route: null, at: null, impact: null, edit: null, info: {} };

function chan(T) {
  const C = T.ch.length,
    ix = (k) => T.ch.indexOf(k);
  return (t, k) => {
    const i = typeof k === 'number' ? k : ix(k);
    if (i < 0) return NaN;
    const f = Math.min(T.n - 1, Math.max(0, Math.round((t - T.t0) * T.hz)));
    return T.cv[f * C + i];
  };
}

export function momentsFrom(meta, D = 20) {
  const own = { ...(meta.moments && !Array.isArray(meta.moments) ? meta.moments : {}), ...(meta.beats?.moments || {}) };
  const cues = Array.isArray(meta.cues) ? meta.cues : [],
    cue = (...k) => cues.find((c) => k.includes(c.kind));
  const L = Array.isArray(meta.beats?.beats) ? meta.beats.beats : [],
    bt = (id) => L.find((b) => b.id === id);
  const evs = meta.contactEvents || [];
  const impact = num(meta.impact?.t, own.impact, own.land, evs.find((e) => e.kind === 'impact')?.t0, cue('air')?.t1);
  if (!fin(impact)) return null;
  const liftOff = num(own.liftOff, own.liftoff, own.launch, own.flight, cue('air')?.t0, impact - 0.5);
  const push = num(own.push, cue('launch')?.t0, bt('pounce')?.t0, liftOff - 0.22);
  const gather = num(own.gather, bt('crouch')?.t0, cue('crouch')?.t0, push - 0.5);
  const stop = num(own.stop, cue('listen')?.t0, cue('stalk')?.t1, bt('listen')?.t0, gather - 2);
  const apex = num(own.apex, (liftOff + impact) / 2);
  const clear = num(own.headClear, own.emerge, cue('buried')?.t1, evs.find((e) => e.kind === 'nose')?.t1, impact + 1.2);
  const sc = cue('shake'),
    sb = bt('shake');
  const s0 = num(own.shakeStart, sc?.t0, sb?.t0),
    s1 = num(own.shakeStop, own.shakeEnd, sc?.t1, sb?.t1, fin(s0) ? s0 + 0.8 : NaN);
  const hasShake = fin(s0) && s1 > s0;
  const leave = num(own.firstStepAway, own.leave, cue('trot')?.t0, bt('exit')?.t0, (hasShake ? s1 : clear + 1) + 0.7);
  return {
    own,
    stop,
    gather,
    push,
    liftOff,
    apex,
    impact,
    clear,
    s0: hasShake ? s0 : NaN,
    s1: hasShake ? s1 : NaN,
    hasShake,
    leave,
    D,
  };
}

export function beatList(M) {
  const out = [];
  let t = 0;
  const add = (id, t1, role) => {
    t1 = Math.min(M.D, t1);
    if (t1 - t < 0.05) return;
    out.push({ id, t0: r3(t), t1: r3(t1), role });
    t = t1;
  };
  add('stalk', M.stop, 'travel');
  add('listen', M.gather, 'tension');
  add('crouch', M.push, 'tension');
  add('pounce', M.impact, 'action');
  add('impact', Math.min(M.impact + 0.7, M.clear - 0.2 > M.impact + 0.3 ? M.clear - 0.2 : M.impact + 0.3), 'action');
  if (M.hasShake) {
    add('emerge', M.s0, 'aftermath');
    add('shake', M.s1, 'aftermath');
    add('handle', M.leave, 'aftermath');
  } else {
    add('emerge', Math.min(M.leave, M.clear + 0.8), 'aftermath');
    add('rest', M.leave, 'calm');
  }
  add('exit', M.D, 'closing');
  if (out.length) out[out.length - 1].t1 = M.D;
  return out;
}

function insertShake(L, M) {
  const i = L.findIndex((b) => b.t0 <= M.s0 && b.t1 >= M.s1);
  if (i < 0) return L;
  const b = L[i],
    mid = [];
  const a = M.s0 - b.t0 < 0.1 ? b.t0 : r3(M.s0),
    z = b.t1 - M.s1 < 0.1 ? b.t1 : r3(M.s1);
  if (a > b.t0) mid.push({ ...b, t1: a });
  mid.push({ id: 'shake', t0: a, t1: z, role: 'aftermath' });
  if (z < b.t1) mid.push({ ...b, id: a > b.t0 ? 'handle' : b.id, t0: z });
  return [...L.slice(0, i), ...mid, ...L.slice(i + 1)];
}

export function normalize(T, D = 20) {
  const meta = T?.meta;
  if (!meta) return null;
  let M = momentsFrom(meta, D);
  if (!M) return null;
  if (!M.hasShake && T.ch?.includes('shake')) {
    const c = chan(T);
    let a = -1,
      b = -1;
    for (let t = M.impact; t < Math.min(D, M.impact + 8); t += 1 / 30) {
      if (c(t, 'shake') > 0.05) {
        if (a < 0) a = t;
        b = t;
      } else if (a >= 0 && t - b > 0.3) break;
    }
    if (a >= 0 && b - a > 0.1) {
      meta.moments = { ...(meta.moments || {}), shakeStart: r3(a), shakeStop: r3(b) };
      M = momentsFrom(meta, D);
      LIVE.measured = true;
    }
  }
  const had = !!meta.beats?.moments;
  const mo = { ...M.own };
  const fill = (k, v) => {
    if (!fin(mo[k]) && fin(v)) mo[k] = r3(v);
  };
  fill('stop', M.stop);
  fill('gather', M.gather);
  fill('liftOff', M.liftOff);
  fill('flight', M.liftOff);
  fill('apex', M.apex);
  fill('impact', M.impact);
  fill('land', M.impact);
  fill('headClear', M.clear);
  fill('emerge', M.clear);
  fill('reveal', M.clear);
  fill('firstStepAway', M.leave);
  fill('leave', M.leave);
  if (M.hasShake) {
    fill('shakeStart', M.s0);
    fill('shakeStop', M.s1);
    fill('shakeEnd', M.s1);
  }
  if (!had || !Array.isArray(meta.beats.beats) || !meta.beats.beats.length) {
    const edit = meta.beats?.edit ||
      (Array.isArray(meta.edit) ? { t0: meta.edit[0], t1: meta.edit[1] } : meta.edit) || {
        t0: r3(Math.max(0, M.stop - 4.1)),
        t1: r3(Math.min(D, M.leave + 2.8)),
      };
    meta.beats = {
      outcome: meta.prey === false || meta.prey === null ? 'miss' : 'catch',
      edit,
      ...(meta.beats || {}),
      beats: beatList(M),
      moments: mo,
    };
    LIVE.info.derived = true;
  } else {
    meta.beats.moments = mo;
    if (M.hasShake && !meta.beats.beats.some((b) => /shak/i.test(b.id)))
      meta.beats.beats = insertShake(meta.beats.beats, M);
  }
  if (meta.preyT === undefined) meta.preyT = r3(num(mo.caught, M.impact + 0.6));
  if (!meta.keep) meta.keep = [{ t0: r3(Math.min(M.gather + 0.24, M.liftOff - 0.4)), t1: r3(M.leave), fade: 0.4 }];
  return M;
}

export function syncTimeline(TL, M, meta) {
  const B = TL.beats;
  const stale =
    Math.abs(B.impact - M.impact) > 0.05 || Math.abs(B.stalkEnd - M.stop) > 0.3 || Math.abs(B.restEnd - M.leave) > 0.3;
  if (!stale) return false;
  const A = {
    stalkStart: 0,
    stalkEnd: M.stop,
    listenEnd: M.gather,
    crouchEnd: M.push,
    launch: M.liftOff,
    apex: M.apex,
    impact: M.impact,
    emerge: M.clear,
    shakeEnd: M.hasShake ? Math.min(M.leave, M.s1 + 0.1) : Math.min(M.leave, M.clear + 1),
    restEnd: M.leave,
    loopEnd: TL.duration,
  };
  let prev = 0;
  for (const k in A) {
    A[k] = Math.max(prev, Math.min(TL.duration, A[k]));
    prev = A[k];
  }
  Object.assign(B, A);
  for (const k in TL.cues) delete TL.cues[k];
  TL.publish(meta.beats);
  if (meta.beats.edit && fin(meta.beats.edit.t0)) LIVE.edit = meta.beats.edit;
  LIVE.info.resynced = A;
  return true;
}

const OLD = [0, 6.8, 9.2, 10.0, 10.25, 10.5, 10.75, 12.6, 14.2, 17.0, 20.0];
const KEYS = [
  'stalkStart',
  'stalkEnd',
  'listenEnd',
  'crouchEnd',
  'launch',
  'apex',
  'impact',
  'emerge',
  'shakeEnd',
  'restEnd',
  'loopEnd',
];
export function retimeLive(B, t) {
  const N = KEYS.map((k) => B[k]);
  let i = 0;
  while (i < OLD.length - 2 && t > OLD[i + 1]) i++;
  return N[i] + ((t - OLD[i]) / (OLD[i + 1] - OLD[i])) * (N[i + 1] - N[i]);
}

export function readTake(T, TL, D = 20) {
  const M = normalize(T, D);
  if (!M) return null;
  syncTimeline(TL, M, T.meta);
  const c = chan(T),
    cx = T.ch.indexOf('com.x'),
    cy = T.ch.indexOf('com.y'),
    cz = T.ch.indexOf('com.z'),
    hd = T.ch.indexOf('heading');
  if (cx < 0 || cz < 0) return null;
  const at = (t) => [c(t, cx), c(t, cz), c(t, hd) || 0, c(t, cy)];
  const route = [];
  for (let t = Math.max(T.t0, -0.5); t <= D + 1e-6; t += 0.1) {
    const p = at(t),
      q = route[route.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.35) route.push([p[0], p[1]]);
  }
  const I = T.meta.impact;
  Object.assign(LIVE, {
    on: true,
    M,
    at,
    route,
    meta: T.meta,
    impact: I?.position ? [I.position[0], I.position[2]] : at(M.impact).slice(0, 2),
    edit: LIVE.edit || T.meta.beats.edit || null,
  });
  return LIVE;
}

export function leadRoute() {
  if (!LIVE.route || LIVE.route.length < 2) return null;
  const a = LIVE.route[0];
  let b = LIVE.route[1];
  for (const p of LIVE.route) {
    b = p;
    if (Math.hypot(p[0] - a[0], p[1] - a[1]) > 1) break;
  }
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [[a[0] - ((b[0] - a[0]) / l) * 3, a[1] - ((b[1] - a[1]) / l) * 3], ...LIVE.route];
}
