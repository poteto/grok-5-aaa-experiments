import { pruneWgsl } from '../../engine/wgsl-prune.js';
import { COSTS } from './costs.js';

const PARTS = [];
const ALL = 'speedTrim';
export const trimOff = (E, k) => {
  const o = E.off;
  return !!o && o.size > 0 && (o.has(k) || o.has(ALL));
};
export const idOf = (m) => String(m?.modId || m?.constructor?.id || '');
export const findMod = (E, id) => E.modules.find((m) => idOf(m) === id);
const msg = (e) => String(e?.message || e).slice(0, 120);

const G = (globalThis.__trimShaders ||= { rules: [], src: new WeakMap(), made: new WeakMap(), E: null, on: false });

export function leanShader(E, S, rule) {
  rule.S = S;
  rule.E = E;
  S.done = [];
  S.failedPipes = [];
  G.rules = G.rules.filter((r) => r.E === E);
  G.rules.push(rule);
  G.E = E;
  S.rule = rule;
  if (trimOff(E, rule.key)) {
    rule.off = true;
    S.note = 'switched off';
  }
  return rule;
}
export function leanReady(S, what) {
  if (S.rule?.off) return;
  S.on = S.done.length > 0;
  S.note = S.on
    ? `${what}: ${[...new Set(S.done)].join(' ')}`
    : S.failedPipes.length
      ? 'kept the original shader'
      : 'shader not recognised';
}

function leanDesc(dev, d, kind) {
  const label = String(d?.label || '');
  for (const r of G.rules) {
    if (r.off || r.E.device !== dev || !r.labels.test(label)) continue;
    if (!d.layout || d.layout === 'auto' || d.multisample) return null;
    const st = kind === 'C' ? d.compute : d.fragment,
      m = st?.module,
      src = m && (G.src.get(m) ?? m.__src);
    if (typeof src !== 'string') return null;
    let mod = r.mods?.get(m);
    if (mod === undefined) {
      r.mods ||= new WeakMap();
      let code = null;
      try {
        code = r.edit(pruneWgsl(src).code, label, d);
      } catch {
        code = null;
      }
      mod = code && code !== src ? dev.createShaderModule({ code, label: m.label || label }) : null;
      r.mods.set(m, mod);
    }
    if (!mod) return null;
    const out =
      kind === 'C'
        ? { ...d, compute: { ...d.compute, module: mod } }
        : {
            ...d,
            vertex: d.vertex.module === m ? { ...d.vertex, module: mod } : d.vertex,
            fragment: { ...d.fragment, module: mod },
          };
    return { r, out, label };
  }
  return null;
}
function wrapMake(raw, kind) {
  return function (d, ...a) {
    let L = null;
    if (G.rules.length) {
      try {
        L = leanDesc(this, d, kind);
      } catch {
        L = null;
      }
    }
    if (!L) return raw.call(this, d, ...a);
    const dev = this,
      back = () => {
        L.r.S.failedPipes.push(L.label);
        return raw.call(dev, d, ...a);
      };
    let job;
    try {
      job = raw.call(dev, L.out, ...a);
    } catch {
      return back();
    }
    return job.then((p) => {
      L.r.S.done.push(L.label);
      const q = { r: L.r, dev, d, kind, raw, p: null };
      G.made.set(p, q);
      if (L.r.use) (L.r.S.twins ||= []).push(q);
      return p;
    }, back);
  };
}

export function leanTwins(S) {
  for (const q of S.twins || [])
    if (!q.p)
      q.raw.call(q.dev, q.d).then(
        (p) => {
          q.p ||= p;
        },
        () => {},
      );
}
function install() {
  const D = globalThis.GPUDevice?.prototype,
    U = globalThis.__speedLoadUnder;
  if (!D || G.on) return;
  G.on = true;
  const csm = D.createShaderModule;
  D.createShaderModule = function (d, ...a) {
    const m = csm.call(this, d, ...a);
    if (
      G.rules.length &&
      typeof d?.code === 'string' &&
      G.rules.some((r) => (r.mods_ || r.labels).test(String(d.label || '')))
    )
      G.src.set(m, d.code);
    return m;
  };
  for (const [K, kind, P] of [
    ['createRenderPipelineAsync', 'R', GPURenderPassEncoder.prototype],
    ['createComputePipelineAsync', 'C', GPUComputePassEncoder.prototype],
  ]) {
    const f = D[K],
      w = wrapMake(f, kind);
    if (U?.raw?.[K]) {
      U.raw[K] = wrapMake(U.raw[K], kind);
      D[K] = function (d, ...a) {
        return U.show ? f.call(this, d, ...a) : w.call(this, d, ...a);
      };
    } else D[K] = w;
    const set = P.setPipeline;
    P.setPipeline = function (p) {
      const q = G.made.get(p);
      if (q && (trimOff(q.r.E, q.r.key) || (q.r.use && !q.r.use(q.r.E)))) {
        if (!q.p) {
          try {
            q.p = q.kind === 'C' ? q.dev.createComputePipeline(q.d) : q.dev.createRenderPipeline(q.d);
          } catch {
            q.p = p;
          }
        }
        return set.call(this, q.p);
      }
      return set.call(this, p);
    };
  }
}
try {
  install();
} catch {}

const DERIV =
  /\b(dpdx\w*|dpdy\w*|fwidth\w*|textureSample|textureSampleBias|textureSampleCompare|textureGatherCompare|subgroup\w*|quad(?:Swap\w*|Broadcast))\s*\(/;
function close(s, i) {
  let d = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === '{') d++;
    else if (s[k] === '}' && --d === 0) return k;
  }
  return -1;
}
export function earlyReturn(src, entry = 'fs') {
  const code = src.replace(/\/\/[^\n]*/g, '');
  const m = new RegExp(
    `@fragment\\s+fn\\s+${entry}\\s*\\(([^)]*(?:\\([^)]*\\)[^)]*)*)\\)\\s*->\\s*([^{]+?)\\s*\\{`,
  ).exec(code);
  if (!m) return null;
  const open = m.index + m[0].length - 1,
    end = close(code, open);
  if (end < 0) return null;
  const body = code.slice(open + 1, end),
    rest = code.slice(0, m.index) + code.slice(end + 1);
  if (!/\bdiscard\s*;/.test(body) || /\bdiscard\b/.test(rest) || DERIV.test(code)) return null;
  const args = m[1]
    .split(',')
    .map((a) => a.trim())
    .filter(Boolean)
    .map((a) => a.match(/(\w+)\s*:\s*([^:]+)$/));
  if (args.some((a) => !a)) return null;
  const ret = m[2].trim(),
    type = ret.replace(/@location\(\s*\d+\s*\)/, '').trim();
  if (!/^\w+$/.test(type)) return null;
  const sig = args.map((a) => `${a[1]}: ${a[2].trim()}`).join(', ');
  return (
    code.slice(0, m.index) +
    `var<private> tr_gone: bool;\nfn tr_none() -> ${type} { tr_gone = true; var z: ${type}; return z; }\nfn tr_body(${sig}) -> ${type} {${body.replace(/\bdiscard\s*;/g, 'return tr_none();')}}\n@fragment fn ${entry}(${m[1]}) -> ${ret} { let tr_o = tr_body(${args.map((a) => a[1]).join(', ')}); if (tr_gone) { discard; } return tr_o; }` +
    code.slice(end + 1)
  );
}

export function cameraMove(v) {
  const A = v.viewProjNJ,
    B = v.prevViewProjNJ,
    c = v.camPos,
    f = v.camFwd,
    r = v.camRight,
    u = v.camUp;
  const D = Math.min(2000, Math.max(20, v.lens?.[0] || 100));
  let worst = 0;
  for (const [x, y, z] of PTS) {
    const sx = x * r[3] * u[3],
      sy = y * r[3],
      k = z < 0 ? D : z;
    const p0 = c[0] + (f[0] + r[0] * sx + u[0] * sy) * k,
      p1 = c[1] + (f[1] + r[1] * sx + u[1] * sy) * k,
      p2 = c[2] + (f[2] + r[2] * sx + u[2] * sy) * k;
    const wa = A[3] * p0 + A[7] * p1 + A[11] * p2 + A[15],
      wb = B[3] * p0 + B[7] * p1 + B[11] * p2 + B[15];
    if (!(wb > 0) || !(wa > 0)) return Infinity;
    const dx = (A[0] * p0 + A[4] * p1 + A[8] * p2 + A[12]) / wa - (B[0] * p0 + B[4] * p1 + B[8] * p2 + B[12]) / wb;
    const dy = (A[1] * p0 + A[5] * p1 + A[9] * p2 + A[13]) / wa - (B[1] * p0 + B[5] * p1 + B[9] * p2 + B[13]) / wb;
    worst = Math.max(worst, Math.hypot(dx * u[3], dy) * 540);
  }
  return worst;
}
const PTS = [
  [0, 0, -1],
  [0.6, 0.6, -1],
  [-0.6, -0.6, -1],
  [0.6, -0.6, -1],
  [-0.6, 0.6, -1],
  [0, -0.8, 40],
];

export function steadiness(E, { maxMove = 4, maxStep = 0.04, settle = 4 } = {}) {
  const S = { n: 0, hold: 0, last: -9, t: 0, shot: null, sig: null, steady: false, avg: 1 / 60 };
  S.step = (fr, sig) => {
    const V = fr.frame.views,
      dt = fr.t - S.t;
    const next = fr.historyValid && fr.index === S.last + 1 && fr.shot === S.shot && fr.dt > 0 && dt > 0;
    if (next) S.avg += (Math.min(fr.dt, 0.1) - S.avg) * 0.1;
    else if (fr.dt > 0) S.avg = Math.min(fr.dt, 0.1);
    let calm = next && S.avg <= maxStep && fr.dt <= 0.06 && dt <= 0.09;
    if (calm && (V.flashPos[3] > 0 || V.flashDir[3] > 0 || E.tlState?.flash > 0)) calm = false;
    if (calm && maxMove < Infinity && !(cameraMove(V) * Math.min(1, 1 / 60 / fr.dt) <= maxMove)) calm = false;
    if (sig) {
      const o = S.sig;
      if (!o || o.length !== sig.length) {
        calm = false;
        S.sig = sig.slice();
      } else
        for (let i = 0; i < sig.length; i++)
          if (o[i] !== sig[i]) {
            calm = false;
            o[i] = sig[i];
          }
    }
    S.last = fr.index;
    S.t = fr.t;
    S.shot = fr.shot;
    if (!calm) {
      S.hold = settle;
      S.n = 0;
    } else if (S.hold > 0) S.hold--;
    S.steady = calm && S.hold === 0;
    if (S.steady) S.n++;
    return S.steady;
  };
  return S;
}

const SHOTS = ['crag', 'pier', 'cove'],
  SPAN = [7, 4.4, 7];
const clampQ = (q) => (q > 1 ? 1 : q < -1 ? -1 : +q || 0);
const MAPS = {
  shipped: { at: (q) => 2 - 2 * q, q: (l) => (2 - l) / 2, max: 1 },
  original: { at: (q) => -4 * Math.min(0, q), q: (l) => -l / 4, max: 0 },
};
const r3 = (v) => +v.toFixed(3) || 0;
const avg = (v) => v.reduce((a, x, i) => a + x * SPAN[i], 0) / 18.4;
function costs(saved, M) {
  const z = saved[Math.round(M.at(0))],
    c = (f) => saved.map((v, l) => [M.q(l), r3(f(z) - f(v))]).reverse();
  const cost = { default: c(avg) };
  SHOTS.forEach((k, i) => {
    cost[k] = c((v) => v[i]);
  });
  cost.opening = cost.crag;
  return cost;
}
function budget(E) {
  if (E.trimBudget) return E.trimBudget;
  const start = E.options?.trimQ !== undefined ? clampQ(E.options.trimQ) : 0;
  const B = (E.trimBudget = {
    q: start,
    consumers: [],
    apply(q) {
      B.q = clampQ(q);
      for (let i = 0; i < B.consumers.length; i++) B.consumers[i].apply(B.q);
    },
    find: (name) => B.consumers.find((c) => c.name === name || c.saving === name) || null,
    register(b, { names = SHOTS, keep = [], zero = 'shipped', max } = {}) {
      const M = MAPS[zero] || MAPS.shipped,
        held = (c) => keep.includes(c.name) || keep.includes(c.saving);
      B.apply(0);
      return B.consumers
        .filter((c) => !held(c))
        .map((c) => {
          const k = costs(c.saved, M),
            cost = { default: k.default };
          SHOTS.forEach((s, i) => {
            cost[names[i] ?? s] = k[s];
          });
          if (names === SHOTS) cost.opening = k.crag;
          c.apply(M.at(0) / -2 + 1);
          return b.add({
            name: c.name,
            kind: c.kind,
            cost,
            weight: c.weight,
            min: -1,
            max: max ?? M.max,
            onCut: c.onCut,
            apply: (q) => c.apply(1 - M.at(clampQ(q)) / 2),
          });
        });
    },
  });
  return B;
}

export function knob(E, S, { name, saving, kind = 'shading', weight = 1, onCut = false, steps, set = null }) {
  const B = budget(E),
    M = MAPS.shipped,
    [saved = steps.map(() => [0, 0, 0]), db = []] = COSTS[name] || [];
  const c = {
    name,
    saving,
    kind,
    cost: costs(saved, M),
    saved,
    weight,
    min: -1,
    max: M.max,
    onCut,
    q: B.q,
    level: 2,
    steps: steps.map((label, i) => ({
      step: i,
      q: M.q(i),
      label,
      saved: Object.fromEntries(SHOTS.map((k, j) => [k, saved[i][j]])),
      db: db[i] ?? null,
    })),
    apply(q) {
      c.q = clampQ(q);
      c.level = S.level = M.at(c.q);
      if (set) set(S.level);
    },
    setStep(i) {
      c.apply(M.q(i));
    },
    setOn(on) {
      if (on) E.off.delete(saving);
      else E.off.add(saving);
    },
  };
  c.apply(B.q);
  B.consumers.push(c);
  return c;
}

export const between = (T, l) => {
  const i = Math.min(T.length - 2, Math.floor(l));
  return T[i] + (T[i + 1] - T[i]) * (l - i);
};

export const duty = (n, share) =>
  share >= 1 || (share > 0 && Math.floor(n * share + 1.000001) > Math.floor((n - 1) * share + 1.000001));

function run(E, stage) {
  const T = (E.speedTrim ||= {});
  for (const [k, p] of PARTS) {
    const s = (T[k] ||= { on: false, note: 'not attached' });
    if (!p[stage] || s.failed) continue;
    try {
      p[stage](E, s);
    } catch (e) {
      s.failed = true;
      s.on = false;
      if (s.rule) s.rule.off = true;
      s.note = 'skipped: ' + msg(e);
      console.warn('[speedTrim] ' + k + ' ' + s.note);
    }
  }
}
export function trimEarly(E) {
  globalThis.speedChecks = {
    ...globalThis.speedChecks,
    trim: (eng, e) => {
      const s = eng.speedTrim?.[e.saving];
      if (!s) return { active: false, note: 'not attached' };
      if (trimOff(eng, e.saving)) return { active: false, note: 'switched off' };
      if (s.on && s.level === 0) return { active: false, note: 'held at the original look' };
      return { active: !!s.on, note: typeof s.note === 'function' ? s.note() : s.note };
    },
  };
  run(E, 'early');
}
export function trimReady(E) {
  budget(E);
  run(E, 'ready');
}

import * as p_seafilter from './seafilter.js';
PARTS.push(['speedSeaFilter', p_seafilter]);

import * as p_runoff from './runoff.js';
PARTS.push(['speedRunoffExit', p_runoff]);

import * as p_fog from './fog.js';
PARTS.push(['speedFogRate', p_fog]);

import * as p_weather from './weather.js';
PARTS.push(['speedWeatherRate', p_weather]);

import * as p_surgerate from './surgerate.js';
PARTS.push(['speedSurgeRate', p_surgerate]);

import * as p_farfield from './farfield.js';
PARTS.push(['speedFarField', p_farfield]);
