export const KEYS = [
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
const OLD = [0, 6.8, 9.2, 10.0, 10.25, 10.5, 10.75, 12.6, 14.2, 17.0, 20.0];
export const AUTHORED_BEATS = Object.freeze(Object.fromEntries(KEYS.map((k, i) => [k, OLD[i]])));

const ROLES = { gather: 'crouch', struggle: 'dig', reveal: 'emerge', handle: 'aftermath' };

const GROUPS = {
  establish: ['setting', 'opening intro open dawn'],
  stalk: ['travel', 'walk approach prowl creep enter arrive'],
  listen: ['tension', 'listening freeze pause alert locate'],
  crouch: ['tension', 'gather windup coil anticipate prepare load'],
  pounce: ['action', 'flight jump leap dive launch strike attack'],
  impact: ['action', 'land landing plunge crash buried'],
  dig: ['action', 'struggle tug'],
  emerge: ['aftermath', 'reveal rise recover recovery surface catch'],
  shake: ['aftermath', 'shakeoff shaking'],
  handle: ['aftermath', 'toss eat carry'],
  rest: ['calm', 'idle settle linger hold'],
  exit: ['closing', 'leave depart departure end outro trot retreat'],
};
const CANON = {};
for (const [k, [, names]] of Object.entries(GROUPS)) {
  CANON[k] = k;
  for (const n of names.split(' ')) CANON[n] = k;
}
export const canonBeat = (id) => CANON[String(id).toLowerCase()] || id;
const CUE_NAMES = [
  ['stop', 'stalkEnd'],
  ['launch', 'liftOff', 'liftoff'],
  ['headClear', 'emerge'],
  ['firstStepAway', 'leaveAt', 'restEnd'],
];

export function momentsOf(TL, extra = {}) {
  const B = TL.beats,
    C = TL.cues,
    L = TL.list,
    first = (...k) => TL.custom && L.find((b) => k.includes(canonBeat(b.id))),
    last = (...k) => TL.custom && L.findLast((b) => k.includes(canonBeat(b.id)));
  const cue = (...k) => {
    for (const n of k) if (Number.isFinite(C[n])) return C[n];
  };
  const imp = extra.impact ?? cue('impact') ?? B.impact,
    sh = L.find((b) => canonBeat(b.id) === 'shake');
  const m = {
    t0: 0,
    t1: TL.duration,
    stalkEnd: cue('stop', 'stalkEnd') ?? first('listen')?.t0 ?? B.stalkEnd,
    gather: cue('gather', 'crouch') ?? first('crouch')?.t0 ?? B.listenEnd,
    launch: cue('liftOff', 'liftoff', 'launch') ?? B.launch,
    apex: cue('apex') ?? B.apex,
    impact: imp,
    headClear: cue('headClear', 'emerge') ?? first('emerge')?.t0 ?? B.emerge,
    firstStepAway: cue('firstStepAway', 'leaveAt', 'exit') ?? last('exit')?.t0 ?? B.restEnd,
    shake: null,
  };
  for (const k in C) if (Number.isFinite(C[k]) && k !== 'shake') m[k] = C[k];
  if ('impact' in C) m.impact = extra.impact ?? m.impact;
  const w =
    C.shake ??
    (Number.isFinite(C.shakeStart)
      ? [C.shakeStart, C.shakeEnd ?? (sh && sh.t1 > C.shakeStart ? sh.t1 : C.shakeStart + 0.8)]
      : undefined);
  m.shake = Array.isArray(w)
    ? w
    : w?.t1 > w?.t0
      ? [w.t0, w.t1]
      : Number.isFinite(w)
        ? [w, w + 0.6]
        : w !== undefined
          ? null
          : extra.shake !== undefined
            ? extra.shake
            : sh
              ? [sh.t0, sh.t1]
              : null;
  return m;
}

export function shakeSpan(evaluate, duration, hz = 30) {
  let best = null,
    a = -1,
    b = -1;
  for (let i = 0; i <= duration * hz + 15; i++) {
    const t = i / hz;
    if (t <= duration && evaluate(t).shake > 0.05) {
      if (a < 0) a = i;
      b = i;
      continue;
    }
    if (a >= 0 && (i - b > 0.4 * hz || t > duration)) {
      if (!best || (b - a) / hz > best[1] - best[0]) best = [a / hz, b / hz];
      a = -1;
    }
  }
  return best;
}

export const shown = (L, E) =>
  E.t0 === 0 && L.at(-1).t1 <= E.t1
    ? L.map((b) => ({ ...b }))
    : L.filter((b) => b.t1 > E.t0 && b.t0 < E.t1).map((b) => ({
        ...b,
        t0: Math.max(b.t0, E.t0) - E.t0,
        t1: Math.min(b.t1, E.t1) - E.t0,
      }));

function warp(A, B) {
  return (t) => {
    if (t <= A[0]) return B[0] === A[0] ? t : B[0] + (t - A[0]);
    const n = A.length - 1;
    if (t > A[n]) return B[n] === A[n] ? t : B[n] + (t - A[n]);
    let i = 0;
    while (i < n - 1 && t > A[i + 1]) i++;
    if (A[i] === B[i] && A[i + 1] === B[i + 1]) return t;
    if (t === A[i + 1]) return B[i + 1];
    return B[i] + ((t - A[i]) / (A[i + 1] - A[i] || 1)) * (B[i + 1] - B[i]);
  };
}

export function makeTimeline({ duration, beats, list, cues = {} }) {
  const B = { ...beats };
  for (let i = 0; i < KEYS.length; i++) {
    if (Number.isFinite(B[KEYS[i]])) continue;
    if (i === 0) {
      B[KEYS[0]] = 0;
      continue;
    }
    if (i === KEYS.length - 1) {
      B.loopEnd = duration;
      continue;
    }
    let j = i;
    while (j < KEYS.length - 1 && !Number.isFinite(B[KEYS[j]])) j++;
    const a = B[KEYS[i - 1]],
      b = Number.isFinite(B[KEYS[j]]) ? B[KEYS[j]] : duration;
    for (let k = i; k < j; k++) B[KEYS[k]] = a + ((OLD[k] - OLD[i - 1]) / (OLD[j] - OLD[i - 1])) * (b - a);
  }
  const NOW = KEYS.map((k) => B[k]);
  for (let i = 1; i < NOW.length; i++)
    if (NOW[i] < NOW[i - 1]) throw new Error(`world/staging.js: BEATS.${KEYS[i]} comes before BEATS.${KEYS[i - 1]}`);
  const retimed = NOW.some((v, i) => v !== OLD[i]);
  const retime = retimed ? warp(OLD, NOW) : (t) => t,
    untime = retimed ? warp(NOW, OLD) : (t) => t;
  let custom = !!list,
    keep = null;
  let seq =
    list ||
    [
      ['stalk', B.stalkStart, B.stalkEnd],
      ['listen', B.stalkEnd, B.listenEnd],
      ['crouch', B.listenEnd, B.crouchEnd],
      ['pounce', B.crouchEnd, B.impact],
      ['impact', B.impact, retime(11.55)],
      ['emerge', retime(11.55), retime(13.0)],
      ['shake', retime(13.0), B.shakeEnd],
      ['rest', B.shakeEnd, B.restEnd],
      ['exit', B.restEnd, B.loopEnd],
    ]
      .filter(([, a, b]) => b > a)
      .map(([id, t0, t1]) => ({ id, t0, t1 }));
  if (list) seq = seq.map((b) => (ROLES[b.id] && !b.role ? { ...b, role: ROLES[b.id] } : { ...b }));
  cues = { ...cues };
  if (!retimed && !list) {
    seq[4].t1 = seq[5].t0 = B.impact + 0.8;
    seq[5].t1 = seq[6].t0 = B.emerge + 0.4;
  }
  const find = (id) => seq.find((b) => b.id === id);
  const at = (id, u = 0, offset = 0, fallback) => {
    const b = find(id);
    if (b) return b.t0 + (b.t1 - b.t0) * u + offset;
    const v = cues[id] ?? B[id];
    if (Number.isFinite(v)) return v + offset;
    const k = canonBeat(id),
      twin =
        seq.find((q) => canonBeat(q.id) === k) ||
        (k === 'rest' || k === 'shake' ? seq.find((q) => canonBeat(q.id) === 'handle') : null);
    if (twin) return twin.t0 + (twin.t1 - twin.t0) * u + offset;
    const alt = CUE_NAMES.find((g) => g.includes(id))
      ?.map((n) => cues[n] ?? B[n])
      .find(Number.isFinite);
    if (alt !== undefined) return alt + offset;
    if (fallback !== undefined) return fallback;
    throw new Error(`unknown beat or cue '${id}'`);
  };
  const publish = (m) => {
    if (!m) return;
    const L = Array.isArray(m) ? m : m.beats || m.list;
    let C = Array.isArray(m) ? null : m.moments || m.cues;
    if (Array.isArray(C))
      C = Object.fromEntries(C.filter((c) => Number.isFinite(c?.t)).map((c) => [c.id || c.name, c.t]));
    if (Array.isArray(m?.keep)) keep = m.keep;
    if (Array.isArray(L) && L.length) custom = true;
    if (Array.isArray(L) && L.length)
      seq.splice(0, seq.length, ...L.map((b) => (ROLES[b.id] && !b.role ? { ...b, role: ROLES[b.id] } : { ...b })));
    if (C) Object.assign(cues, C);
  };
  const beatAt = (t) => seq.find((b) => t >= b.t0 && t < b.t1) || seq[t < seq[0].t0 ? 0 : seq.length - 1];
  const TL = {
    duration,
    beats: B,
    list: seq,
    cues,
    publish,
    get custom() {
      return custom;
    },
    get keep() {
      return keep;
    },
    moments: (x) => momentsOf(TL, x),
    retimed,
    retime,
    untime,
    at,
    beatAt,
    find,
  };
  return TL;
}
