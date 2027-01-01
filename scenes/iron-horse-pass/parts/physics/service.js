//
import { createPhysics, MASK, STRIDE, clothIndices } from './core/physics.js';
import { fieldAt, fieldCell, FIELD_WGSL, PARTICLE, LAYOUT } from './core/draw.js';
import { PHYSICS_WGSL, WIND_VEC4S } from './core/physics.wgsl.js';
import { makeEnv, groundGrids, describe, schedule } from './describe.js';
import { contribute, sanitize } from './merge.js';
import { fallbackCore } from './fallback.js';
import { lazyTables } from './lazy.js';
import * as STAGING from './staging.js';
import { clamp, num, norm, curve, apply, rotate, clone, isVec } from './util.js';

export const TABLES = ['bodies', 'vehicles', 'contacts', 'deck', 'plants', 'particles', 'steam', 'cloth'];

function trackError(env, core, t1 = env.duration) {
  let e = 0,
    at = 0;
  for (const r of env.F) {
    if (r[0] > t1) break;
    const d = core.trainAt(r[0]).s - r[1];
    if (Math.abs(d) > Math.abs(e)) {
      e = d;
      at = r[0];
    }
  }
  return { e, at };
}

/*                                                                                              */
async function calibrate(env, desc, opts) {
  const T = desc.train,
    st = T.staging;
  if (!st || T.manualTraction || st.fixed) return;
  //
  const Dur = Math.min(env.duration, T.trackFrom + 3);
  const m = T.vehicles.reduce((a, v) => a + v.mass, 0),
    full = Math.max(...env.F.map((r) => r[3] || 0)) * 1e3;
  const span = Math.max(1, env.E.driver_slip[0] - (env.E.throttle_opens ?? 0)),
    cost = (4 * m) / (span * span) / full; //
  let last = null,
    best = null,
    g = st.gain ?? 1;
  for (let i = 0; i < 5; i++) {
    st.gain = g;
    schedule(env, T);
    const c = await createPhysics(
      { duration: Dur, seed: desc.seed, track: desc.track, wind: desc.wind, train: { ...T, preroll: 5 } },
      opts,
    );
    let lo = 0,
      hi = 0;
    for (let t = 0; t <= Dur; t += 0.25) {
      const e = c.trainAt(t).s - env.sAt(t);
      lo = Math.min(lo, e);
      hi = Math.max(hi, e);
    }
    const e = (lo + hi) / 2,
      worst = Math.max(-lo, hi);
    if (!best || worst < best.w) best = { g, w: worst };
    if (worst < 0.25 || Math.abs(e) < 0.04) break;
    let k = cost;
    if (last && Math.abs(g - last.g) > 1e-4 && (e - last.e) / (g - last.g) > 0.5) k = (g - last.g) / (e - last.e);
    last = { g, e };
    g = clamp(g - clamp(k * e, -0.4, 0.4), 0.5, 2.5);
  }
  st.gain = best.g;
  schedule(env, T);
}

async function bake(env, inputs, opts, warn, H) {
  const grids = groundGrids(env),
    base = describe(env, grids);
  let keep = await contribute(base, (d) => H.stage(d, env), 'staging', warn);
  env.finish = H.finish;
  try {
    schedule(env, keep.train);
    keep = sanitize(env, base, keep, warn);
  } catch (e) {
    warn('staging dropped: ' + e.message);
    env.finish = null;
    H = { stage: noop };
    keep = sanitize(env, base, clone(base), warn);
  }
  const applyAll = async (list) => {
    let d = list.length ? keep : clone(keep);
    for (const [i, f] of list) {
      d = await contribute(d, f, f.label || i, warn);
    }
    if (list.length && H.adjust) d = await contribute(d, (x) => H.adjust(x, env), 'staging adjust', warn);
    if (list.length) return sanitize(env, base, d, warn);
    if (!H.adjust) return d;
    return sanitize(env, base, clone(await contribute(d, (x) => H.adjust(x, env), 'staging adjust', warn)), warn);
  };
  const run = async (d) => {
    //
    if (Array.isArray(d.train.traction) && JSON.stringify(d.train.traction) !== JSON.stringify(keep.train.traction))
      d.train.manualTraction = true;
    else {
      schedule(env, d.train);
      await calibrate(env, d, opts);
    }
    return d;
  };
  let list = inputs.map((f, i) => [i, f]),
    desc = await run(await applyAll(list)),
    core;
  try {
    core = await createPhysics(desc, opts);
  } catch (e) {
    if (!list.length) throw e;
    warn('build failed, isolating contributions: ' + e.message);
    //
    const good = [];
    for (const it of list) {
      try {
        const d = await run(await applyAll([...good, it]));
        await createPhysics(
          {
            ...d,
            duration: 1,
            shed: [],
            litter: [],
            bursts: [],
            plants: [],
            jets: d.jets.map((j) => ({ ...j, steam: 0 })),
            cloth: d.cloth.map((c) => ({ ...c, nu: 4, nv: 4, preroll: 0 })),
            train: { ...d.train, preroll: 1 },
          },
          { ...opts, worker: false },
        );
        good.push(it);
      } catch (e2) {
        warn(`contribution ${it[1].label || it[0]} dropped: ${e2.message}`);
      }
    }
    list = good;
    desc = await run(await applyAll(list));
    try {
      core = await createPhysics(desc, opts);
    } catch (e3) {
      warn('all contributions dropped: ' + e3.message);
      list = [];
      desc = await run(clone(keep));
      core = await createPhysics(desc, opts);
    }
  }
  return { core, desc, grids };
}
const noop = () => {};

function readEvents(core) {
  const E = core.events,
    K = core.meta.eventKinds || [],
    out = [];
  for (let i = 0; i < E.length; i += 8)
    out.push({
      t: E[i],
      kind: K[E[i + 1]],
      position: [E[i + 2], E[i + 3], E[i + 4]],
      strength: E[i + 5],
      size: E[i + 6],
    });
  return out;
}

const windApi = (env, core, desc) =>
  Object.assign(env.windFromTable(Float32Array.from(core.windTable), desc.wind.turbulence, env.ground), {
    wgsl: PHYSICS_WGSL,
  });

function wrap(env, core, desc, warnings, opts) {
  const V = desc.train.vehicles,
    A = { ...(desc.anchors || {}) },
    pre = desc.train.preroll,
    D = env.duration;
  V.forEach((v, i) => {
    if (i && v.anchors)
      for (const k in v.anchors) if (isVec(v.anchors[k])) A[k] = Object.assign([...v.anchors[k]], { carrier: i });
  });
  for (const k of Object.keys(A))
    if (k.endsWith('Carrier') && Number.isInteger(A[k])) {
      const n = k.slice(0, -7);
      if (isVec(A[n]) && A[k] < V.length) A[n] = Object.assign([...A[n]], { carrier: A[k] });
      delete A[k];
    }
  const carrierOf = (a) => a?.carrier ?? 0;
  if (A.cabooseStove) A.cabooseStack = A.cabooseStove;
  const fl = desc.cloth?.find((c) => c.carrier === 2);
  if (fl && !A.flap)
    A.flap = Object.assign(
      fl.origin.map((x, i) => x + 0.5 * fl.u[i] + 0.5 * fl.v[i]),
      { carrier: 2 },
    );
  let ct = NaN,
    cs = null;
  const state = (t) => {
    t = clamp(t, -pre, D);
    if (t !== ct) {
      cs = core.trainAt(t);
      ct = t;
    }
    return { ...cs };
  };
  const pose = (i, t) => core.bodyAt(i, clamp(t, -pre, D));
  const evs = readEvents(core),
    slips = [];
  for (const e of evs) {
    if (e.kind === 'slip') slips.push({ t0: e.t, t1: D, strength: e.strength, position: e.position });
    else if (e.kind === 'grip' && slips.length && slips.at(-1).t1 === D) {
      slips.at(-1).t1 = e.t;
      slips.at(-1).bite = e.strength;
    }
  }
  for (const s of slips) {
    let m = 0;
    for (let t = s.t0; t <= s.t1; t += 1 / 60) {
      const v = core.trainAt(t).slip;
      if (v > m) {
        m = v;
        s.peakAt = t;
      }
    }
    s.peak = m;
  }
  const anchorAt = (name, t) => (isVec(A[name]) ? apply(pose(carrierOf(A[name]), t), A[name]) : null);
  //
  let exhaust = null;
  const gain = desc.staging?.exhaust;
  const beats = () => {
    if (exhaust) return exhaust;
    exhaust = [];
    const hz = 30,
      n = Math.ceil((D + pre) * hz);
    let a = core.trainAt(-pre),
      ta = -pre;
    for (let i = 1; i <= n; i++) {
      const t = -pre + i / hz,
        b = core.trainAt(t);
      for (let k = Math.floor(a.beats) + 1; k <= Math.floor(b.beats) && k < a.beats + 4; k++) {
        const tb = ta + ((t - ta) * (k - a.beats)) / Math.max(1e-9, b.beats - a.beats),
          q = core.trainAt(tb),
          pos = anchorAt('stack', tb);
        exhaust.push({
          i: exhaust.length,
          t: tb,
          index: exhaust.length,
          pos,
          beat: k,
          phase: ((k % 4) + 4) % 4,
          strength: clamp(q.effort * curve(gain, tb, 1), 0, 2),
          effort: q.effort,
          rate: q.beatRate,
          slip: q.slip,
          speed: q.speed,
          s: q.s,
          position: pos,
          velocity: rotate(pose(0, tb).quaternion, [q.speed, 0, 0]),
        });
      }
      a = b;
      ta = t;
    }
    return exhaust;
  };
  //
  const top = -Math.abs(desc.trestle?.deckDepth ?? 0.14),
    half = desc.trestle?.deckHalfWidth ?? 1.6,
    por = desc.trestle?.porosity ?? 0.4,
    B = desc.trestle?.bents || [{ s: 1e9 }],
    tA = B[0].s,
    tB = B.at(-1).s;
  const ranges = core.meta.steam?.jets || [];
  const jets = (desc.jets || []).map((j, i) => {
    const stack = j.kind === 'stack',
      dirL = norm(j.direction),
      K = Array.isArray(j.open) ? j.open.filter((k) => k[1] > 0) : null,
      r = ranges[i] || { first: 0, end: 0 },
      car = j.carrier ?? 0;
    return {
      index: i,
      name: j.name,
      kind: j.kind,
      role: stack ? 'stack' : /^deck/.test(j.name) || dirL[1] < -0.55 ? 'deck' : 'ground',
      carrier: car,
      anchor: j.anchor,
      spec: j,
      local: { position: j.position, direction: dirL },
      first: r.first,
      end: r.end,
      t0: K?.length ? K[0][0] : K ? Infinity : -pre,
      t1: K?.length ? K.at(-1)[0] : K ? -Infinity : D,
      open: (t) => (t < -2 ? 0 : clamp(curve(j.open, t, 1))),
      at(t) {
        const P = car >= 0 ? pose(car, t) : { position: [0, 0, 0], quaternion: [0, 0, 0, 1] },
          o = apply(P, j.position),
          d = norm(rotate(P.quaternion, dirL)),
          open = this.open(t);
        let k = open;
        const q = state(t);
        if (car >= 0) {
          if (j.followEffort !== false)
            k *= stack
              ? 0.15 + 0.85 * Math.sqrt(Math.max(0, q.effort))
              : 0.35 + 0.65 * Math.sqrt(Math.max(0, q.effort));
          if (stack) k *= 0.55 + 0.9 * Math.exp(-(q.beats - Math.floor(q.beats)) * 4);
          else if (j.pulse != null) k *= 0.25 + 0.75 * Math.max(0, Math.sin(q.crank + j.pulse));
        }
        const vel = car >= 0 ? rotate(P.quaternion, [q.speed, 0, 0]) : [0, 0, 0],
          out = {
            pos: o,
            dir: d,
            vel,
            position: o,
            direction: d,
            velocity: vel,
            open,
            strength: k,
            rate: (j.steam ?? 0) * Math.min(1, k),
            speed: (j.speed ?? (stack ? 60 : 130)) * k,
            hit: null,
          };
        if (k > 0.01 && d[1] < -0.02 && !stack) {
          const L = car >= 0 ? core.locate(...o) : null;
          for (let x = 0.1; x < 12; x += 0.15) {
            const p = [o[0] + d[0] * x, o[1] + d[1] * x, o[2] + d[2] * x];
            if (L) {
              const s = L.s + x * dirL[0],
                l = Math.abs(L.lateral + x * dirL[2]);
              if (s >= tA && s <= tB && l <= half && p[1] - core.trackAt(s).position[1] < top) {
                out.hit = {
                  position: p,
                  distance: x,
                  normal: [0, 1, 0],
                  surface: 'deck',
                  pass: l > 0.45 && l < 1.15 ? 0.08 * por : por,
                };
                break;
              }
            }
            const g = env.ground(p[0], p[2]);
            if (p[1] < g) {
              const e = 0.5,
                h = (a, b) => env.ground(p[0] + a, p[2] + b);
              out.hit = {
                position: [p[0], g, p[2]],
                distance: x,
                normal: norm([h(-e, 0) - h(e, 0), 2 * e, h(0, -e) - h(0, e)]),
                surface: 'ground',
                pass: 0,
              };
              break;
            }
          }
        }
        if (out.hit) out.hit.pos = out.hit.position;
        return out;
      },
    };
  });
  const jetOf = new Int16Array((ranges.at(-1)?.end ?? 0) + 1).fill(-1);
  for (const j of jets) for (let k = j.first; k < j.end; k++) jetOf[k] = j.index;
  //
  let prevP = null,
    pt = NaN,
    prevEval = null,
    prevLive = null;
  const copy = { count: { particles: 0, steam: 0 } };
  const mask = opts.mask ?? MASK.all,
    raw = core.isFallback ? core.evaluate.bind(core) : lazyTables(core, core.evaluate.bind(core));
  core.evaluate = raw;
  const ph = {
    core,
    desc,
    MASK,
    STRIDE,
    LAYOUT,
    PARTICLE,
    warnings,
    t: NaN,
    duration: D,
    preroll: pre,
    fallback: !!core.isFallback,
    stats: {},
    evaluate(t) {
      if (t !== ph.t) {
        core.evaluate(t, mask);
        ph.t = t;
      }
      return core.out;
    },
    count: core.count,
    /*                                                                                    */
    preparePrev() {
      return (prevP ??=
        core.snapshot && !core.isFallback
          ? createPhysics(null, { wasm: opts.wasm, snapshot: core.snapshot() })
              .then((c) => {
                const ev = lazyTables(c, c.evaluate.bind(c));
                prevLive = { ...Object.getOwnPropertyDescriptors(c.out) };
                prevLive = Object.defineProperties({ count: c.count }, prevLive);
                prevEval = ev;
                pt = NaN;
                return c;
              })
              .catch(() => null)
          : Promise.resolve(null));
    },
    evaluatePrev(t) {
      if (t === pt) return prevLive || copy;
      if (prevEval) {
        prevEval(t, mask);
        pt = t;
        return prevLive;
      }
      {
        const c = isFinite(ph.t) ? ph.t : 0;
        core.evaluate(t, mask);
        for (const k of TABLES) {
          const a = core.out[k];
          if (copy[k]?.length !== a.length) copy[k] = new Float32Array(a.length);
          copy[k].set(a);
        }
        copy.count = { ...core.count };
        core.evaluate(c, mask);
      }
      pt = t;
      return copy;
    },
    events: evs,
    slips,
    get exhaust() {
      return beats();
    },
    /*                                 */
    exhaustBetween(a, b) {
      const X = beats();
      let lo = 0,
        hi = X.length;
      while (lo < hi) {
        const m = (lo + hi) >> 1;
        if (X[m].t < a) lo = m + 1;
        else hi = m;
      }
      let e = lo;
      while (e < X.length && X[e].t < b) e++;
      return X.slice(lo, e);
    },
    state,
    wind: windApi(env, core, desc),
    air: (x, y, z, t) => core.air(x, y, z, t),
    ground: env.ground,
    deckAt: (s, t) => core.deckAt(s, t),
    jets,
    jet: (name) => jets.find((j) => j.name === name) || null,
    /*                                                                */
    steamJet: (table, i) => jetOf[table[i * 12 + 11] | 0] ?? -1,
    releases: desc.releases || [],
    cloth: (core.meta.cloth || []).map((c, i) => ({
      ...c,
      index: i,
      name: desc.cloth?.[i]?.name ?? 'cloth' + i,
      count: c.nu * c.nv,
      indices: clothIndices(c),
      spec: desc.cloth?.[i],
    })),
    timing: env.E,
    verge: null,
    util: { apply, rotate, curve },
  };
  core.evaluate = (t, m = MASK.all) => {
    ph.t = m === mask ? t : m & mask ? NaN : ph.t;
    return raw(t, m);
  }; //
  ph.particleKind = (table, i) => Math.floor(table[i * 12 + 11] / 100000);
  const f = env.field,
    first = f ? desc.plants.findIndex((p) => p.verge === 0) : -1;
  if (first >= 0 && f.plants.every((_, i) => desc.plants[first + i]?.verge === i)) {
    f.first = first;
    const { plants, ...info } = f,
      tmp = new Float32Array(8);
    ph.verge = {
      ...info,
      count: plants.length,
      s1: f.s0 + f.ds * (f.ns - 1),
      wgsl: FIELD_WGSL,
      cell: (s, lat) => fieldCell(f, s, lat),
      at(s, lat, t, out = new Float32Array(8)) {
        return fieldAt(f, (t == null ? core.out : ph.evaluate(t)).plants, s, lat, out);
      },
      atWorld(x, z, t, out) {
        const q = env.project(x, z);
        if (q.s < f.s0 || q.s > this.s1) return (out || tmp).fill(0);
        return this.at(q.s, q.lat, t, out);
      },
    };
    const pack = new Float32Array([
      f.s0,
      f.ds,
      f.ns,
      f.offsets.length,
      f.first,
      f.height,
      f.fade,
      f.offsets.length,
      ...f.offsets,
    ]);
    ph.verge.info = pack;
  }
  const off = [];
  V.reduce((o, v, i) => {
    if (i) o += num(v.coupling?.gap, 0);
    off.push(o);
    return o + v.length;
  }, 0);
  const vehicles = V.map((v, i) => ({ ...v, offset: off[i], meta: core.meta.vehicles[i] }));
  const sandNames = Object.keys(A).filter((k) => /^sand/.test(k) && k !== 'sandR1' && k !== 'sandL1');
  const train = {
    vehicles,
    anchors: A,
    preroll: pre,
    physics: ph,
    length: off.at(-1) + V.at(-1).length,
    state,
    frontS: (t) => state(t).s,
    beat: (t) => {
      const q = state(t).beats;
      return q - Math.floor(q);
    },
    pose,
    anchorAt,
    stackAt: (t) => anchorAt('stack', t),
    emitters(t) {
      const q = state(t),
        out = [];
      for (const j of jets) {
        if (j.carrier < 0) continue;
        const e = j.at(t);
        out.push({
          name: j.name,
          kind: j.kind,
          role: j.role,
          vehicle: j.carrier,
          pos: e.position,
          dir: e.direction,
          vel: e.velocity,
          strength: j.kind === 'stack' ? q.effort : e.strength,
          open: e.open,
          speed: e.speed,
          hit: e.hit,
        });
      }
      if (!jets.some((j) => j.kind === 'stack'))
        out.unshift({
          name: 'stack',
          kind: 'stack',
          role: 'stack',
          vehicle: 0,
          pos: anchorAt('stack', t),
          dir: [0, 1, 0],
          vel: rotate(pose(0, t).quaternion, [q.speed, 0, 0]),
          strength: q.effort,
          open: 1,
          speed: 30,
          hit: null,
        });
      for (const n of sandNames) {
        const c = carrierOf(A[n]),
          P = pose(c, t),
          p = apply(P, A[n]),
          src = (Array.isArray(A.sanders) ? A.sanders : []).find(
            (o) => isVec(o?.dir) && isVec(o.pos) && Math.abs(o.pos[0] - A[n][0]) < 0.2,
          ),
          dl = norm(src?.dir || desc.sandDir || [0, -1, 0]),
          fall = A[n][1] / Math.max(0.2, -dl[1]),
          g = apply(P, [A[n][0] + dl[0] * fall, 0, A[n][2] + dl[2] * fall]);
        out.push({
          name: n,
          kind: 'sand',
          role: 'sand',
          vehicle: c,
          pos: p,
          dir: rotate(P.quaternion, dl),
          vel: rotate(P.quaternion, [q.speed, 0, 0]),
          strength: q.sand || 0,
          open: q.sand || 0,
          speed: 0,
          hit: { pos: g, position: g, distance: fall, normal: [0, 1, 0], surface: 'rail', pass: 0 },
        });
      }
      return out;
    },
    bodies: (t) => {
      const s = state(t).s;
      return V.map((v, i) => {
        const c = s - off[i] - v.length / 2;
        return { pos: env.L.trackPos(c), fwd: env.L.trackTangent(c), halfLen: v.length / 2 };
      });
    },
  };
  const E0 = trackError(env, core);
  ph.stats = {
    maxError: E0.e,
    errorAt: E0.at,
    bakeMs: core.meta.bakeMs,
    memoryBytes: core.meta.memoryBytes,
    gain: desc.train.staging?.gain,
  };
  return { physics: ph, train };
}

export async function buildService({
  layout,
  timeline,
  terrain,
  shots,
  inputs = [],
  param,
  wasm,
  worker = true,
  fallback = false,
  staging,
  hooks = {},
  mask,
}) {
  const H = staging
    ? { stage: staging, ...hooks }
    : { stage: STAGING.stage, adjust: STAGING.adjust, finish: STAGING.finish, ...hooks };
  const t0 = performance.now(),
    warnings = [],
    warn = (m) => {
      warnings.push(m);
      console.warn('physics: ' + m);
    };
  let env;
  try {
    env = makeEnv(layout, timeline, terrain, shots, param);
  } catch (e) {
    warn('environment: ' + e.message);
    env = makeEnv(layout, timeline, null, shots, param);
  }
  let opts = { wasm, worker, mask },
    r = null;
  if (!fallback) {
    try {
      opts.wasm =
        wasm instanceof WebAssembly.Module
          ? wasm
          : await WebAssembly.compile(
              wasm || (await (await fetch(new URL('./core/physics.wasm', import.meta.url))).arrayBuffer()),
            );
    } catch (e) {
      warn('core unavailable: ' + e.message);
      fallback = true;
    }
  }
  if (!fallback) {
    try {
      r = await bake(env, inputs, opts, warn, H);
    } catch (e) {
      warn('reduced build after: ' + e.message);
      env.finish = null;
      try {
        const base = describe(env, groundGrids(env)),
          d = sanitize(
            env,
            base,
            { ...clone(base), jets: [], cloth: [], litter: [], solids: [], staging: { dust: { off: true } } },
            warn,
          );
        d.plants = [];
        r = { core: await createPhysics(d, opts), desc: d };
      } catch (e2) {
        warn('kinematic fallback after: ' + e2.message);
      }
    }
  }
  if (!r) {
    const base = describe(env, groundGrids(env));
    let d = await contribute(base, (x) => H.stage(x, env), 'staging', warn);
    env.finish = H.finish;
    //
    try {
      let e = d;
      for (const [i, f] of inputs.entries()) e = await contribute(e, f, f.label || i, warn);
      if (inputs.length && Array.isArray(e.cloth)) {
        const x = await contribute(
          { ...d, cloth: [e.cloth[0] ?? d.cloth[0]].filter(Boolean) },
          (y) => H.adjust?.(y, env),
          'staging adjust',
          warn,
        );
        d = { ...d, cloth: x.cloth };
      }
    } catch (e) {
      warn('fallback cloth: ' + e.message);
    }
    try {
      schedule(env, d.train);
      d = sanitize(env, base, d, warn);
      r = { core: fallbackCore(env, d), desc: d };
    } catch (e) {
      warn('staging dropped in fallback: ' + e.message);
      env.finish = null;
      d = sanitize(env, base, clone(base), warn);
      r = { core: fallbackCore(env, d), desc: d };
    }
  }
  const s = wrap(env, r.core, r.desc, warnings, opts);
  s.physics.stats.loadMs = performance.now() - t0;
  s.physics.env = env;
  return s;
}
