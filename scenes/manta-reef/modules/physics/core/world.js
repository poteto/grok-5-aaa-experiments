import { StaticWorld, makeShape, shapeDist, frame } from './collide.js';
import { Flow } from './flow.js';
import { createStrands, STRAND_MATERIALS } from './strands.js';
import { createSoft } from './soft.js';
import { createLoose } from './loose.js';
import { Cache } from './cache.js';
import { createCrowd } from './crowd.js';
import { SparseCache } from './sparse.js';
import { simulateSwimmers } from './swimmers.js';
import { bakeSchool, packSchools, unpackSchools, moverBody } from './schools.js';
import { coupleMover } from './couple.js';
import { packParts, unpackParts, packSwim, unpackSwim } from './bundle.js';

export { STRAND_MATERIALS };
const now = () => (globalThis.performance ? performance.now() : Date.now());
const tick0 = () => new Promise((r) => setTimeout(r, 0));

export function makeRng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function createWorld(opt = {}) {
  const duration = opt.duration ?? 16,
    mode = opt.mode ?? 'bake';
  const rate = Math.round(1 / (opt.dt ?? 1 / 30)),
    dt = 1 / rate;
  const bounds = opt.bounds ?? { min: [-15, -12, -15], max: [15, -4, 15] };
  const stat = new StaticWorld(bounds);
  const core = { bounds, duration, loop: !!opt.loop, surfaceY: opt.surfaceY ?? 0 };
  const flow = new Flow(core, stat, opt.water || {});
  flow.emitters = [];
  const movers = [],
    parts = [];
  const env = {
    dt,
    seed: opt.seed ?? 1,
    duration,
    bounds,
    waterDensity: 1025,
    waterVisc: 1.0e-6,
    rng: makeRng((opt.seed ?? 1) * 7919 + 13),
    stat,
    strandFlowEvery: opt.strandFlowEvery ?? (rate >= 50 ? 3 : 2),
    flow: (x, y, z, o) => flow.velocity(x, y, z, o),
    baseFlow: (x, y, z, o) => flow.base(x, y, z, o),
    disturb: (x, y, z, o) => flow.disturb(x, y, z, o),
    sdf: (x, y, z) => stat.dist(x, y, z),
    sdfNormal: (x, y, z, o) => stat.normal(x, y, z, o),
    ground: (x, z) => stat.ground(x, z),
    sandAt: (x, z) => stat.sandAt(x, z),
    movers: parts,
    emitters: [],
    moverContact: (m, x, y, z, o) => shapeDist(m, x, y, z, o),
    time: 0,
  };
  const strands = createStrands(env),
    soft = createSoft(env),
    loose = createLoose(env);
  env.softAnchor = soft.anchorFn;
  const crowd = createCrowd(env, flow, opt.crowd);
  const systems = [
    ['soft', soft],
    ['strands', strands],
    ['loose', loose],
  ];
  const ms = { flow: 0, movers: 0, strands: 0, soft: 0, loose: 0, output: 0 };
  let timed = 0,
    steps = 0,
    step0 = 0,
    enabled = true,
    cache = null,
    cps = null,
    cpEvery = 0,
    rest = null,
    lastT = NaN,
    flowDirty = true;
  const warmSteps = Math.round((opt.warmup ?? (mode === 'live' ? 0 : 5)) * rate);
  const total = Math.round(duration * rate);
  function tabulate(m) {
    const hz = opt.trackHz ?? 30,
      t0 = -warmSteps * dt - 8,
      n = Math.ceil((duration - t0 + 1) * hz) + 1,
      np = m.parts.length;
    const tab = new Float64Array(n * np * 9);
    for (let i = 0; i < n; i++) {
      const v = m.track(t0 + i / hz);
      for (let p = 0; p < np; p++) {
        const a = p * 9,
          o = (i * np + p) * 9,
          F = frame([v[a + 3], v[a + 4], v[a + 5]], [v[a + 6], v[a + 7], v[a + 8]]);
        tab[o] = v[a];
        tab[o + 1] = v[a + 1];
        tab[o + 2] = v[a + 2];
        tab.set(F.f, o + 3);
        tab.set(F.u, o + 6);
      }
    }
    m.hist = (p, t, P) => {
      let x = (t - t0) * hz;
      x = x < 0 ? 0 : x > n - 1.000001 ? n - 1.000001 : x;
      const i = Math.floor(x),
        u = x - i,
        o = (i * np + p) * 9,
        q = o + np * 9;
      for (let k = 0; k < 9; k++) P[k] = tab[o + k] + (tab[q + k] - tab[o + k]) * u;
    };
  }
  const swim = [],
    sw = new Float64Array(12);
  let swimSim = null,
    bun = null;
  function runSwimmers() {
    const t0 = -warmSteps * dt - 6,
      t1 = duration,
      explicit = movers.filter((m) => m.hist && m.swimmer === undefined);
    const adopt = (ab) => {
      swimSim = unpackSwim(ab);
      swimSim.sample = (i, t, o) => lerpSwim(swimSim, t0 - 4, i, t, o);
    };
    if (bun?.swim) return adopt(bun.swim);
    const em = flow.emitters;
    flow.emitters = [];
    flow.live = [];
    flow.buildSources(explicit, t0, t1);
    flow.emitters = em;
    const A = new Float64Array(9),
      B = new Float64Array(9);
    const rad = (m) => {
      let r = 0;
      m.hist(0, 0, A);
      m.shapes.forEach((q, i) => {
        m.hist(i, 0, B);
        r = Math.max(r, 0.7 * Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) + Math.max(q.hr, q.hu, q.hf) * 0.8);
      });
      return r;
    };
    const sim = simulateSwimmers(swim, {
      t0: -warmSteps * dt - 10,
      t1,
      hz: 30,
      seed: env.seed,
      surfaceY: core.surfaceY,
      loop: core.loop,
      flowAll: (t) => flow.at(t),
      flow: (x, y, z, t, o) => {
        if (flow.t !== t) flow.setClock(t);
        return flow.base(x, y, z, o);
      },
      disturb: (x, y, z, t, o) => flow.disturb(x, y, z, o),
      sdf: env.sdf,
      sdfNormal: env.sdfNormal,
      others: explicit.map((m) => ({ id: m.id, r: m.avoidR ?? (m.avoidR = rad(m)) })).filter((m) => m.r > 0.25),
      moverAt: (id, t) => {
        const m = movers[id];
        if (!m?.hist || m.swimmer !== undefined) return null;
        m.hist(0, t, A);
        m.hist(0, t - 0.05, B);
        return {
          c: [A[0], A[1], A[2]],
          v: [0, 1, 2].map((k) => (A[k] - B[k]) * 20),
          r: m.avoidR ?? (m.avoidR = rad(m)),
        };
      },
    });
    adopt(packSwim(sim.data, swim.length));
  }
  const schools = [];
  let schoolPack = null;
  function runSchools() {
    const stored = bun?.school ? unpackSchools(bun.school) : null;
    const bodies = new Map();
    const bodyOf = (m) => {
      if (!bodies.has(m.id))
        bodies.set(m.id, typeof m.body === 'function' ? m.body : moverBody(m.hist, m.shapes, duration));
      return bodies.get(m.id);
    };
    const tracked = movers.filter((m) => m.hist && m.swimmer === undefined);
    const hasFloor = !!(stat.hf || stat.shapes.length || stat.fields.length),
      topY = Math.min(core.surfaceY, Math.max(bounds.max[1], bounds.min[1]));
    const floor = (x, z) => {
      const g = stat.ground(x, z);
      if (!stat.shapes.length && !stat.fields.length) return g;
      let y = topY;
      for (let k = 0; k < 40 && y > g; k++) {
        const d = stat.dist(x, y, z);
        if (d < 0.03) return y;
        y -= Math.max(d, 0.1);
      }
      return Math.max(y, g);
    };
    schools.forEach(({ spec, h }, i) => {
      let r = stored?.[i];
      if (!r) {
        const ids = Array.isArray(spec.avoid) ? spec.avoid : null;
        const list = (ids ? tracked.filter((m) => ids.includes(m.id)) : tracked)
          .map((m) => [m, bodyOf(m)])
          .filter(([m, b]) => ids || (b.radii ? Math.max(...b.radii) : 1) > 0.4)
          .map(([, b]) => b);
        const { avoid, body, ...opts } = spec;
        r = bakeSchool(
          {
            duration,
            loop: core.loop,
            seed: `${env.seed}:${i}`,
            ...opts,
            ...(typeof avoid === 'number' ? { avoid } : {}),
          },
          {
            body: body || (list.length ? (t) => list.map((b) => b(t)) : null),
            floor: hasFloor ? floor : undefined,
            ceiling: core.surfaceY,
            flow: (x, y, z, t, o) => {
              if (flow.t !== t) flow.setClock(t);
              flow.base(x, y, z, o);
              return o;
            },
          },
        );
      }
      h._r = r;
    });
    schoolPack = bun?.school || packSchools(schools.map((s) => s.h._r));
    const again = unpackSchools(schoolPack);
    schools.forEach(({ h }, i) => {
      const r = again[i];
      Object.assign(h, { lengths: r.lengths, seeds: r.seeds, school: r, count: r.count });
      delete h._r;
    });
    out.schools = new Float32Array(schools.reduce((a, s) => a + s.h.count * 12, 0));
    flowDirty = true;
  }
  const P = new Float64Array(9),
    Q = new Float64Array(9);
  function pose(s, A, v) {
    s.cx = s.c[0] = A[0];
    s.cy = s.c[1] = A[1];
    s.cz = s.c[2] = A[2];
    let fl = Math.hypot(A[3], A[4], A[5]) || 1;
    s.fx = s.f[0] = A[3] / fl;
    s.fy = s.f[1] = A[4] / fl;
    s.fz = s.f[2] = A[5] / fl;
    let rx = s.fy * A[8] - s.fz * A[7],
      ry = s.fz * A[6] - s.fx * A[8],
      rz = s.fx * A[7] - s.fy * A[6];
    const rl = Math.hypot(rx, ry, rz) || 1;
    s.rx = s.r[0] = rx / rl;
    s.ry = s.r[1] = ry / rl;
    s.rz = s.r[2] = rz / rl;
    s.ux = s.u[0] = s.ry * s.fz - s.rz * s.fy;
    s.uy = s.u[1] = s.rz * s.fx - s.rx * s.fz;
    s.uz = s.u[2] = s.rx * s.fy - s.ry * s.fx;
    if (v) {
      s.v[0] = v[0];
      s.v[1] = v[1];
      s.v[2] = v[2];
    }
    s.speed = Math.hypot(s.v[0], s.v[1], s.v[2]);
  }
  const V = [0, 0, 0];
  function placeMovers(t) {
    for (const m of movers) {
      if (!m.hist) continue;
      m.shapes.forEach((s, p) => {
        m.hist(p, t, P);
        m.hist(p, t - dt, Q);
        for (let k = 0; k < 3; k++) V[k] = (P[k] - Q[k]) / dt;
        pose(s, P, V);
      });
    }
    env.emitters.length = 0;
    for (const e of flow.emitters) {
      const v = e.live || (e.track && e.track(t));
      if (!v) continue;
      if (Math.hypot(v[3], v[4], v[5]) > 1e-3) {
        const k = e.strength ?? 1;
        env.emitters.push({ p: [v[0], v[1], v[2]], v: [v[3] * k, v[4] * k, v[5] * k], radius: v[6] || 0.05 });
      }
    }
  }
  function advance() {
    steps++;
    const t = steps * dt;
    env.time = t;
    let a = now(),
      b;
    placeMovers(t);
    b = now();
    ms.movers += b - a;
    a = b;
    flow.at(t);
    b = now();
    ms.flow += b - a;
    a = b;
    for (const [k, s] of systems) {
      s.step(t, dt);
      b = now();
      ms[k] += b - a;
      a = b;
    }
    timed++;
  }
  const out = {};
  function writeAll(o = out) {
    const a = now();
    for (const [, s] of systems) s.write(o);
    ms.output += now() - a;
  }
  const save = () => systems.map(([, s]) => s.save());
  const restore = (sn) => systems.forEach(([, s], i) => s.load(sn[i]));
  const clone = () => Object.fromEntries(Object.entries(out).map(([k, v]) => [k, new Float32Array(v.length)]));
  let prevOut, nextOut, chans;
  function init(t) {
    steps = t;
    env.time = t * dt;
    placeMovers(env.time);
    flow.at(env.time);
    for (const [, s] of systems) s.finalize(out);
    chans = systems.flatMap(([, s]) => s.channels()).filter((c) => c.name !== 'mesh');
  }
  const api = {
    out,
    dt,
    duration,
    env,
    flowField: flow,
    statics: stat,
    get time() {
      return lastT;
    },
    addHeightfield(h) {
      stat.addHeightfield(h);
    },
    addCollider(c) {
      stat.shapes.push(makeShape(c));
      return stat.shapes.length - 1;
    },
    addField(f) {
      stat.addField(f);
    },
    distance(p) {
      return stat.dist(p[0], p[1], p[2]);
    },
    setWater(c) {
      flow.set(c);
    },
    addMover(d) {
      const m = { ...d, parts: d.parts || [d.part], id: movers.length };
      m.shapes = m.parts.map((p, i) => {
        const s = makeShape(p);
        Object.assign(s, {
          id: parts.length,
          mover: m.id,
          part: i,
          c: [0, 0, 0],
          f: [0, 0, 1],
          u: [0, 1, 0],
          r: [1, 0, 0],
          v: [0, 0, 0],
          speed: 0,
          half: [s.hr, s.hu, s.hf],
          solid: s.bound,
          user: p,
        });
        if (p.contact === false) {
          s.contact = false;
        }
        parts.push(s);
        return s;
      });
      movers.push(m);
      return m.id;
    },
    addSwimmers(list) {
      const first = swim.length,
        ids = [];
      for (const s of list) {
        const i = swim.length;
        swim.push(s);
        const L = s.length ?? 0.15,
          tr = new Array(9).fill(0);
        ids.push(
          api.addMover({
            swimmer: i,
            wake: s.wake ?? (L >= 0.12 ? 1 : 0.6),
            parts: [
              {
                shape: 'capsule',
                radius: s.radius ?? 0.12 * L,
                length: L,
                flow: s.flow ?? (L >= 0.15 ? 'wake' : 'body'),
                contact: s.contact ?? true,
              },
            ],
            track: (t) => {
              swimSim.sample(i, t, sw);
              for (let k = 0; k < 9; k++) tr[k] = sw[k];
              return tr;
            },
          }),
        );
      }
      return { first, count: list.length, movers: ids };
    },
    swimmerTrack(i) {
      const o = new Array(12).fill(0);
      const f = (t) => {
        swimSim.sample(i, t, o);
        return o;
      };
      return f;
    },
    addSchool(spec = {}) {
      const first = schools.reduce((a, s) => a + s.h.count, 0),
        count = Math.max(0, Math.floor(spec.count ?? 60));
      const h = {
        index: schools.length,
        first,
        count,
        lengths: null,
        seeds: null,
        school: null,
        sample: (i, t, o) => h.school.sample(i, t, o),
      };
      schools.push({ spec: { ...spec, count }, h });
      return h;
    },
    moverOffset(id, t, o = [0, 0, 0]) {
      const m = movers[id];
      if (m.offset) return m.offset(t, o);
      o[0] = o[1] = o[2] = 0;
      return o;
    },
    addEmitter(e) {
      flow.emitters.push({ ...e });
      return flow.emitters.length - 1;
    },
    setEmitter(i, v) {
      flow.emitters[i].live = v;
    },
    setMoverPose(i, arr) {
      movers[i].next = Float64Array.from(arr);
    },
    addStrands: (g) => strands.addStrands(g),
    addCrowd: (g) => crowd.addCrowd(g),
    crowd,
    strandDrag: (h, i) => strands.info(h, i).dragF,
    strandInfo: (h, i) => {
      const s = strands.info(h, i);
      return {
        length: s.L,
        stiffness: s.EI,
        massPerLength: s.mu,
        naturalHz: s.fn,
        radius: s.R,
        dragCoeff: s.cd,
        drag: s.dragF,
      };
    },
    addSoftBody: (b) => {
      const h = soft.addSoftBody(b);
      if (b.smooth !== undefined) soft.setSmooth(h, b.smooth);
      return h;
    },
    bindMesh: (b, p) => soft.bindMesh(b, p),
    addSkin: (s) => soft.addSkin(s),
    addBodies: (l) => loose.addBodies(l),
    addSediment: (s) => loose.addSediment(s || {}),
    addDrift: (d) => loose.addDrift(d),
    systems: { strands, soft, loose },
    async finalize({ onProgress } = {}) {
      const T0 = now();
      const keep = parts.filter((s) => s.contact !== false);
      parts.length = 0;
      keep.forEach((s, i) => {
        s.id = i;
        parts.push(s);
      });
      bun = opt.baked ? unpackParts(opt.baked) : null;
      for (const m of movers) {
        if (m.swimmer !== undefined) continue;
        if (m.track) tabulate(m);
        else if (m.next)
          m.shapes.forEach((s, p) => {
            pose(s, m.next.subarray(p * 9));
          });
      }
      flow.ambient(movers.filter((m) => m.swimmer === undefined));
      for (const m of movers)
        if (m.couple && m.hist) {
          const raw = m.hist,
            cenv = {
              sdf: env.sdf,
              sdfNormal: env.sdfNormal,
              baseAt: (x, y, z, t, o) => {
                flow.setClock(t);
                return flow.base(x, y, z, o);
              },
            };
          const O = [0, 0, 0];
          m.offset = coupleMover(raw, m.shapes, m.couple === true ? {} : m.couple, cenv, -warmSteps * dt - 6, duration);
          m.hist = (p, t, A) => {
            raw(p, t, A);
            m.offset(t, O);
            A[0] += O[0];
            A[1] += O[1];
            A[2] += O[2];
          };
        }
      if (schools.length) {
        const tq = now();
        runSchools();
        api.build.schoolMs = now() - tq;
      }
      if (swim.length) {
        const ts = now();
        runSwimmers();
        api.build.swimMs = now() - ts;
        for (const m of movers) if (m.swimmer !== undefined) tabulate(m);
        out.swimmers = new Float32Array(swim.length * 12);
      }
      flow.buildSources(movers, -warmSteps * dt - 6, duration);
      const t1 = now();
      api.build.flowMs = t1 - T0;
      init(-warmSteps);
      rest = clone();
      for (const [, s] of systems) s.writeRest(rest);
      let yieldAt = now();
      const breathe = async () => {
        if (opt.yield !== false && now() - yieldAt > 50) {
          onProgress?.((steps + warmSteps) / (warmSteps + total));
          await tick0();
          yieldAt = now();
        }
      };
      if (opt.baked) {
        cache = bun.cache;
      } else if (mode === 'bake') {
        while (steps < 0) {
          advance();
          await breathe();
        }
        const every = Math.max(1, Math.round(rate / (opt.recordHz ?? 15)));
        const sp = opt.sparse ?? false;
        if (sp) {
          const G = strands.spans();
          cache = new SparseCache(chans, out, rate / every, {
            ...(sp === true ? {} : sp),
            groups: chans.some((c) => c.name === 'strands') && G.length > 1 ? { strands: G, strandNormals: G } : {},
          });
        } else cache = new Cache(chans, out, 0, rate / every);
        writeAll();
        cache.record(out);
        for (let i = 1; i <= Math.ceil(total / every) * every; i++) {
          advance();
          if (i % every === 0) {
            writeAll();
            cache.record(out);
            await breathe();
          }
        }
        cache.pack();
      } else if (mode === 'replay') {
        while (steps < 0) {
          advance();
          await breathe();
        }
        cpEvery = Math.max(1, Math.round((opt.checkpoint ?? 0.5) * rate));
        cps = [];
        for (let i = 0; i <= total + 1; i++) {
          if (i % cpEvery === 0) cps.push(save());
          advance();
          await breathe();
        }
        restore(cps[0]);
        steps = 0;
        placeMovers(0);
        flow.at(0);
        prevOut = clone();
        nextOut = clone();
        seekState(0);
      }
      api.build.simMs = now() - t1;
      if (crowd.handles.length || bun?.crowd) {
        const tc = now();
        crowd.finalize({ movers, duration, rate: opt.crowdHz, baked: bun?.crowd });
        out.crowd = crowd.out;
        rest.crowd = crowd.writeRest(new Float32Array(out.crowd.length));
        api.build.crowdMs = now() - tc;
      }
      api.build.totalMs = now() - T0;
      lastT = NaN;
      api.sample(0);
      return api;
    },
    build: {},
    step(n = 1) {
      for (let i = 0; i < n; i++) {
        for (const m of movers)
          if (m.next && !m.hist)
            m.shapes.forEach((s, p) => {
              const A = m.next.subarray(p * 9);
              for (let k = 0; k < 3; k++) V[k] = (A[k] - s.c[k]) / dt;
              pose(s, A, V);
            });
        advance();
      }
      lastT = steps * dt;
      flowDirty = false;
      writeAll();
      writeSwim(lastT);
      return out;
    },
    sample(t) {
      if (mode !== 'live') t = t < 0 ? 0 : t > duration ? duration : t;
      else t = steps * dt;
      if (!enabled) {
        for (const k in out) out[k].set(rest[k]);
        writeSwim(t);
        lastT = t;
        flowDirty = true;
        return out;
      }
      writeSwim(t);
      if (mode === 'live') {
        writeAll();
        lastT = t;
        flowDirty = false;
        return out;
      }
      if (t === lastT && !api._dirty) return out;
      api._dirty = false;
      lastT = t;
      if (cache) {
        const a = now();
        cache.read(t, out);
        soft.reskin(out);
        api.build.readMs = now() - a;
        flowDirty = true;
        return out;
      }
      const x = t * rate,
        i = Math.min(total, Math.floor(x + 1e-9)),
        u = Math.max(0, x - i);
      seekState(i);
      flowDirty = false;
      for (const c of chans) {
        const A = prevOut[c.name],
          B = nextOut[c.name],
          O = out[c.name];
        if (c.mode === 'lerp' || c.mode === 'quat') for (let k = 0; k < O.length; k++) O[k] = A[k] + (B[k] - A[k]) * u;
        else O.set(u < 0.5 ? A : B);
      }
      soft.reskin(out);
      return out;
    },
    flow(p, o = [0, 0, 0]) {
      ensureFlow();
      flow.velocity(p[0], p[1], p[2], o);
      return o;
    },
    flowGrid(min, max, dims, dst = new Float32Array(dims[0] * dims[1] * dims[2] * 4), onlyDisturb = false) {
      ensureFlow();
      let q = 0;
      const o = [0, 0, 0];
      for (let k = 0; k < dims[2]; k++)
        for (let j = 0; j < dims[1]; j++)
          for (let i = 0; i < dims[0]; i++) {
            const x = min[0] + ((max[0] - min[0]) * (i + 0.5)) / dims[0],
              y = min[1] + ((max[1] - min[1]) * (j + 0.5)) / dims[1],
              z = min[2] + ((max[2] - min[2]) * (k + 0.5)) / dims[2];
            if (onlyDisturb) {
              o[0] = o[1] = o[2] = 0;
              flow.disturb(x, y, z, o);
            } else flow.velocity(x, y, z, o);
            dst[q++] = o[0];
            dst[q++] = o[1];
            dst[q++] = o[2];
            dst[q++] = Math.hypot(o[0], o[1], o[2]);
          }
      return dst;
    },
    surgeOffset: (t) => flow.excursion(t),
    setEnabled(e) {
      enabled = !!e;
      api._dirty = true;
      if (!Number.isNaN(lastT)) api.sample(lastT);
    },
    serialize() {
      if (!cache) throw new Error('serialize needs mode "bake"');
      return packParts({
        cache: cache.serialize(),
        swim: swimSim ? swimSim.packed : null,
        crowd: out.crowd ? toAB(crowd.serialize()) : null,
        school: schoolPack,
      });
    },
    stats() {
      const n = Math.max(1, timed),
        per = {};
      for (const k in ms) per[k] = ms[k] / n;
      per.total = per.flow + per.movers + per.strands + per.soft + per.loose;
      const counts = { movers: parts.length, strands: strands.count, flowElements: flow.nE };
      for (const k in out) counts[k + 'Floats'] = out[k].length;
      return {
        ms: per,
        readMs: api.build.readMs,
        build: api.build,
        crowd: out.crowd ? crowd.stats() : undefined,
        bytes:
          (swimSim ? swimSim.data.byteLength : 0) +
          (out.crowd ? crowd.bytes : 0) +
          (cache?.sparse ? cache.bytes : cache ? cache.ch.reduce((a, c) => a + c.data.byteLength, 0) : 0),
        counts,
        rmsDivergence: flow.rmsDiv,
      };
    },
  };
  function writeSwim(t) {
    for (const { h } of schools)
      if (h.school)
        for (let i = 0; i < h.count; i++)
          h.school.sample(i, t, out.schools.subarray(12 * (h.first + i), 12 * (h.first + i + 1)));
    if (out.crowd && enabled) crowd.sample(t, out);
    if (swimSim) for (let i = 0; i < swim.length; i++) swimSim.sample(i, t, out.swimmers.subarray(12 * i, 12 * i + 12));
  }
  function ensureFlow() {
    if (flowDirty) {
      flow.at(Number.isNaN(lastT) ? 0 : lastT);
      flowDirty = false;
    }
  }
  let held = -1;
  function seekState(i) {
    if (held === i) return;
    if (held >= 0 && i === held + 1) {
      [prevOut, nextOut] = [nextOut, prevOut];
      advance();
      writeAll(nextOut);
      held = i;
      return;
    }
    if (held < 0 || i < held || i - held > cpEvery) {
      const c = Math.floor(i / cpEvery);
      restore(cps[c]);
      steps = c * cpEvery;
      env.time = steps * dt;
      placeMovers(env.time);
      flow.at(env.time);
    }
    while (steps < i) advance();
    writeAll(prevOut);
    advance();
    writeAll(nextOut);
    held = i;
  }
  return api;
}

function lerpSwim(S, t0, i, t, o) {
  const n = S.n;
  const x = Math.min(Math.max((t - t0) * 10, 0), S.frames - 1.000001);
  const f = Math.floor(x),
    u = x - f,
    a = (f * n + i) * 12,
    b = a + n * 12;
  for (let k = 0; k < 12; k++) o[k] = S.data[a + k] + (S.data[b + k] - S.data[a + k]) * u;
  for (let k = 3; k < 9; k += 3) {
    const l = Math.hypot(o[k], o[k + 1], o[k + 2]) || 1;
    o[k] /= l;
    o[k + 1] /= l;
    o[k + 2] /= l;
  }
  return o;
}
const toAB = (b) => (b instanceof ArrayBuffer ? b : b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
