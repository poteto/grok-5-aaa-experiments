import { makeMotion, LEGS } from '../../engine/rig.js';
import { rigColliders } from '../../engine/physics.js';
import { makeProbe } from '../../physics/probe.js';
import { makeAirSampler } from '../../physics/air.js';
import { probeSink } from '../../physics/locomotion.js';
import { solveTake, suggestGait, GENTLE_TAKE } from '../../physics/take.js';
import { clamp } from '../../physics/util.js';
import { makeWindows } from './windows.js';
import { siteMaterials, makeSite, FITTED } from './site.js';
import { T0, HZ, sampleTake, stagedDepth, readStances, followTail, legSpecs } from './retake.js';
import { makeWorld, simulate } from './sim.js';
import { coatContact, bakeCoat, limbShare, patchPose, patchDraw, LOOK } from './coat.js';
import { measureAgreement } from './agree.js';
import { suppliedPlants, suppliedCapsules, gatherPlants, solveBrush } from './brush.js';

export const PARTS = ['tail', 'coat', 'plants', 'air'];
const G = 9.81;

function parts(o) {
  const on = Object.fromEntries(PARTS.map((k) => [k, true]));
  if (typeof o === 'string') for (const k of o.split(',')) on[k.replace(/^-/, '').trim()] = false;
  else if (o) Object.assign(on, o);
  return on;
}
const since = (t) => Math.round(performance.now() - t);

function tailMotion(P, M, env, tr) {
  const follow = followTail(
    { skel: M.skel, matrices: P.matrices },
    M.skel.names.map((n, i) => (/^tail\d+$/.test(n) ? i : -1)).filter((i) => i >= 0),
    tr.at,
  );
  const Q = {
    ...P,
    ...(tr.own && { authored: M }),
    matrices: (t, out) => (tr.raw ? P.matrices(t, out) : follow(t, out)),
  };
  if (P.targets)
    Q.targets = (t) => {
      if (tr.raw) return P.targets(t);
      const A = P.targets(t),
        S = M.skel,
        X = follow(t, tr.X),
        tb = S.names.filter((n) => /^tail/.test(n)),
        at = (n, p) => M.carry(n, p, t, X),
        B = (n) => S.bones[S.index[n]];
      return A.tail?.length === tb.length + 1
        ? { ...A, tail: [...tb.map((n) => at(n, B(n).head)), at(tb.at(-1), B(tb.at(-1)).tail)] }
        : A;
    };
  return Q;
}

export async function create(ctx, ph) {
  const W = ctx.world,
    I = ph.inputs,
    O = ctx.options || {},
    seed = I.seed,
    top = I.height;
  const on = parts(O.physicsParts),
    feat = { ...on };
  const fb = {
    body: ph.body,
    air: ph.air,
    contacts: ph.contacts,
    events: ph.events,
    colliders: ph.colliders,
    coat: ph.coat,
  };
  const st = { on, feat, top, look: LOOK, stats: {} },
    tr = { raw: false, own: !ph.solveSnow };
  const self = { api: { version: 2, enabled: true }, hooks: {} };
  const off = (x, z, t) => (W.snow?.offset ? W.snow.offset(x, z, t) : 0);
  const surface = (x, z, t) => top(x, z) + off(x, z, t);
  const S0 = {},
    matName = (g, x, z) => {
      g.matAt(x, z, S0);
      return S0.mat.name;
    };
  const guard =
    (what, f) =>
    (v, ...a) => {
      try {
        return f(v, ...a);
      } catch (e) {
        if (O.physicsStrict) throw e;
        console.warn(`physics ${what} skipped:`, e);
        return v;
      }
    };
  const index = (t) => clamp(Math.round((t - T0) * HZ), 0, (st.take ? st.take.n : st.takeN) - 1);
  const lay = (depth) => {
    st.site = makeSite({ top, given: I.ground || {} });
    st.zones = st.site.zones;
    st.materials = siteMaterials(depth);
    const w = makeWorld(st.site, st.materials, seed);
    st.ground = w.ground;
    st.fur = w.materials.get('fur');
  };
  lay(FITTED);
  Object.assign(self.api, {
    ground: {
      material: (x, z) => matName(st.ground, x, z),
      inspect(x, z) {
        st.ground.matAt(x, z, S0);
        const { mat: m, gain } = S0,
          g = st.ground;
        return {
          material: m.name,
          firmness: gain,
          crust: m.crust > 0,
          density: m.density,
          sinkFor: (load = 27, area = 0.0025) => probeSink(g, x, z, load, area),
        };
      },
      sinkFor: (x, z, load = 27, area = 0.0025) => probeSink(st.ground, x, z, load, area),
    },
    adaptTake: (take) =>
      solveTake({
        ...GENTLE_TAKE,
        ground: st.ground,
        ...(st.skel && { legs: legSpecs(st.skel) }),
        ...(st.win && { keep: st.win.keep, ...(st.depth != null && { authoredSink: st.depth }) }),
        ...take,
      }),
    suggestGait: (o) =>
      suggestGait({
        ground: st.ground,
        ...(st.skel && { legs: legSpecs(st.skel) }),
        ...(st.depth != null && { nominalSink: st.depth }),
        ...o,
      }),
    bakeCoatContact: (tufts, matrices, o = {}) =>
      bakeCoat(tufts.shaft ? tufts : { ...tufts, shaft: limbShare(tufts) }, {
        matrices,
        top,
        off,
        win: st.win || makeWindows(W.timeline),
        ground: st.ground,
        fur: st.fur,
        ...o,
      }),
    stats: st.stats,
  });
  const bakeAny = self.api.bakeCoatContact;
  self.api.bakeCoatContact = (tufts, matrices, { attach, names, ...o } = {}) => {
    const mem = bakeAny(tufts, matrices, o);
    if (attach && st.clip) adopt(mem, tufts, names);
    return mem;
  };
  self.motion = async (P, env) => {
    const start = performance.now(),
      S = (st.skel = env.skel),
      src = env.rebuildLegacy ? 'legacy' : 'custom';
    const M = makeMotion(S, P, { H: env.H, duration: env.duration, source: src });
    const win = (st.win = makeWindows(W.timeline, { ...P, impact: M.impact, contactEvents: M.contactEvents }));
    const mass = (st.mass = P.mass || fb.body.mass);
    const take = (st.take = sampleTake(M, env.duration, (t) => rigColliders(M, t)));
    const bounds = M.bounds(1);
    st.depth = stagedDepth(take, top, win);
    lay(st.depth == null ? FITTED : clamp(st.depth, 0.03, 0.15));
    st.air = { wind: fb.air.mean.slice(), gusts: I.wind?.gusts || [], bounds };
    const R = (st.R = st.depth != null ? readStances(take, S, st.ground, win, st.depth, mass) : null);
    const geoCaps = suppliedCapsules(I, bounds);
    const args = {
      take,
      R,
      S,
      win,
      mass,
      air: st.air,
      statics: [...I.statics(bounds), ...geoCaps],
      tail: on.tail && !O.fox?.pose,
    };
    const run = (full) =>
      simulate({
        ...args,
        full,
        w: makeWorld(st.site, st.materials, seed, { switches: O.physicsSwitches, ground: { bounds } }),
      });
    const sim = run(false),
      clip = (st.clip = sim.clip);
    st.pb = { run };
    if (sim.chain) {
      const held = Array.isArray(P.keep) ? (t) => win.free(t) : () => 1,
        ch = clip.channels['tail.nodes'];
      if (Array.isArray(P.keep)) {
        for (let i = 0; i < Math.min(take.n, clip.n); i++) {
          const w = held(T0 + i / HZ);
          if (w < 1)
            for (let q = i * ch.width; q < (i + 1) * ch.width; q++)
              ch.data[q] = take.tail[q] + (ch.data[q] - take.tail[q]) * w;
        }
      }
      tr.at = (t, out) => {
        clip.sample('tail.nodes', t, out);
        return held(t);
      };
      tr.X = new Float32Array(S.bones.length * 16);
      const K = take.spec.length;
      take.spec.forEach((c, k) => {
        const m = /^tail(\d+)$/.exec(c.name);
        if (!m || c.kind !== 'tail') return;
        const a = +m[1],
          b = Math.min(take.tb.length, a + 2);
        for (let i = 0; i < Math.min(take.n, clip.n); i++) {
          const o = ch.width * i;
          for (let q = 0; q < 6; q++) {
            const j = (i * K + k) * 6 + q;
            take.cap[j] = ch.data[o + 3 * (q < 3 ? a : b) + (q % 3)];
          }
        }
      });
    }
    serve(M);
    Object.assign(st.stats, {
      solveMs: since(start),
      bakeMs: Math.round(clip.meta.bakeMs),
      source: src,
      stagedDepth: st.depth,
      ground: st.site.supplied ? 'supplied' : 'default',
      capsules: geoCaps.length,
      windows: {
        keep: win.keep,
        impact: win.impact,
        clear: win.clear,
        leave: win.leave,
        shake: win.shake,
        travel: win.travel,
      },
      take: R?.stats,
    });
    console.log('physics solve', JSON.stringify(st.stats));
    return sim.chain ? tailMotion(P, M, env, tr) : P;
  };
  const probe = () => {
    if (st.probe) return st.probe;
    st.probe = makeProbe(st.pb.run(true).clip, { height: top, surface });
    st.pb = null;
    self.probe = st.probe;
    return st.probe;
  };
  function serve(M) {
    const { clip, R, win, mass } = st,
      air = (st.sampler = makeAirSampler(clip.extra.air, top));
    const Lb = new Float32Array(40),
      Pb = new Float32Array(13);
    const solved = (st.stances = (R?.stances || [])
      .filter((s) => !win.held(s.t0) && !win.held(s.t1) && s.depth > 0.003)
      .map(({ i0, i1, li, ...s }) => s));
    const effort = R?.effort;
    st.R = null;
    const near = (leg, t, key) => solved.find((s) => s.leg === leg && Math.abs(s[key] - t) < 0.12);
    let list = null,
      listSrc = null;
    const extra = (st.extra = clip.events.filter((e) => !['touchdown', 'liftoff', 'break', 'impact'].includes(e.type)));
    const events = () => {
      const f = W.fox || W.motion;
      if (list && f === listSrc) return list;
      listSrc = f;
      list = fb
        .events()
        .map((e) => {
          const s =
            (e.type === 'touchdown' || e.type === 'liftoff') &&
            near(e.collider, e.t, e.type === 'touchdown' ? 't0' : 't1');
          if (!s) return e;
          return {
            ...e,
            leg: e.collider,
            depth: s.depth,
            load: s.load,
            material: s.material,
            work: s.work,
            force: e.type === 'touchdown' ? s.load : 0,
          };
        })
        .concat(extra)
        .sort((a, b) => a.t - b.t);
      return list;
    };
    st.dirty = () => {
      list = null;
    };
    const api = {
      version: 2,
      clip,
      ...(tr.own && { authoredMotion: M }),
      channel: (name, t, out) => clip.sample(name, t, out),
      windows: win,
      stances: solved,
      probe,
      ...(on.air && { air: { velocity: air.velocity, ambient: air.ambient, wgsl: air.wgsl } }),
      body: {
        mass,
        sample(t) {
          const e = (W.fox || W.motion).evaluate(t),
            i = index(t);
          clip.sample('fox.pose', t, Pb);
          return {
            com: e.com,
            vel: e.velocity,
            momentum: e.velocity.map((v) => v * mass),
            offset: [0, 0, 0],
            dPitch: 0,
            dRoll: 0,
            heading: Pb[3],
            effort: effort ? effort[i] : 0,
            lurch: 0,
          };
        },
      },
      contacts(t) {
        clip.sample('fox.legs', t, Lb);
        const out = [],
          wt = mass * G;
        LEGS.forEach((l, j) => {
          const q = j * 10;
          if (Lb[q + 6] < 0.5) return;
          const F = [Lb[q + 3], Lb[q + 4], Lb[q + 5]];
          out.push({
            collider: l,
            part: 'paw',
            pos: [Lb[q], Lb[q + 1], Lb[q + 2]],
            normal: [0, 1, 0],
            area: l[0] === 'F' ? 0.0025 : 0.0023,
            depth: Math.max(0, top(Lb[q], Lb[q + 2]) - Lb[q + 1]),
            load: clamp(F[1] / (0.6 * wt), 0, 1),
            force: F[1],
            forceVec: F,
            slip: Lb[q + 8],
            grip: Lb[q + 9],
          });
        });
        for (const c of fb.contacts(t)) if (c.part !== 'paw') out.push(c);
        return out;
      },
      events: (a = -Infinity, b = Infinity, type) =>
        events().filter((e) => e.t >= a && e.t < b && (!type || e.type === type)),
      feet(t) {
        clip.sample('fox.legs', t, Lb);
        return LEGS.map((leg, j) => {
          const q = j * 10;
          return {
            leg,
            sole: [Lb[q], Lb[q + 1], Lb[q + 2]],
            force: [Lb[q + 3], Lb[q + 4], Lb[q + 5]],
            planted: Lb[q + 6] > 0.5,
            sink: Lb[q + 7],
            slip: Lb[q + 8],
          };
        });
      },
      ...(clip.channels['tail.nodes'] && { tail: (t, out) => clip.sample('tail.nodes', t, out) }),
      coat: (name, t) => coatOf(name, t) || fb.coat(name, t),
      coatContact: (t, out) => (st.coatMem ? st.coatMem.read(t, out || new Float32Array(st.coatMem.n * 4)) : null),
      plants: { stems: [], nodes: () => null, deform: (g) => bend(g, null, true)?.deform || null },
    };
    api.loose = {
      debris: (t, buf) => {
        const E = W.snow?.ejecta;
        if (!E) return null;
        const o = buf || [];
        o.length = 0;
        for (let i = 0; i < E.length; i += 10) {
          const a = t - E[i];
          if (a >= 0 && a < 0.8) for (let k = 0; k < 10; k++) o.push(E[i + k]);
        }
        return o;
      },
    };
    self.api = { ...self.api, ...api };
    ph.install(self, ph.mode);
  }
  function bend(g, grow, whole = false) {
    if (!on.plants || !st.take) return null;
    const t0 = performance.now(),
      supplied = suppliedPlants(I, top),
      G = I.geometry || {};
    const got = gatherPlants({
      g,
      supplied,
      grow,
      growSites: !(G.grow === false || G.drawn || G.growSites === false),
      take: st.take,
      H: top,
      events: W.motion.contactEvents,
      seed,
      whole,
    });
    if (!got.brush) {
      st.stats.plants = { supplied: supplied.length, plants: 0, ms: since(t0) };
      return got;
    }
    const sol = solveBrush(got.brush, {
      site: st.site,
      materials: st.materials,
      seed,
      take: st.take,
      duration: st.win.duration,
      isOn: () => feat.plants,
    });
    if (sol) {
      ph.plants = self.api.plants = {
        stems: sol.layout,
        inputs: I.stems.slice(),
        nodes: (t, out) => sol.clip.sample('plants.nodes', t, out),
        deform: (q) => bend(q, null, true)?.deform || null,
      };
      st.clip.extra.plants = sol.layout;
      st.extra.push(...sol.clip.events);
      st.dirty();
      (W.probeFeatures ||= {})['physics.plants'] = (v) => {
        feat.plants = v;
      };
      st.stats.plants = {
        supplied: supplied.length,
        plants: got.brush.plants.length,
        records: got.brush.count,
        stems: sol.layout.stem.length / 5,
        lodged: sol.down,
        ms: since(t0),
      };
    }
    console.log('physics plants', JSON.stringify(st.stats.plants));
    return { ...got, sol, deform: sol?.deform };
  }
  function adopt(mem, tufts, names) {
    st.coatMem = mem;
    st.coatBuf = new Float32Array(mem.n * 4);
    st.coatBones = {};
    st.coatAt = undefined;
    st.coatT = { n: tufts.n, normal: tufts.normal, loft: tufts.loft };
    const by = new Map();
    for (let i = 0; i < tufts.n; i++) {
      const n = (names || st.names || [])[tufts.bone[i]];
      if (n === undefined || tufts.gain?.[i] === 0) continue;
      (by.get(n) || by.set(n, []).get(n)).push(i);
    }
    for (const c of fb.colliders(0)) st.coatBones[c.name] = (c.bones || []).flatMap((n) => by.get(n) || []);
  }
  function coatOf(name, t) {
    const mem = st.coatMem;
    if (!mem || !st.coatBones) return null;
    const L = st.coatBones[name];
    if (!L?.length) return null;
    if (st.coatAt !== t) {
      mem.read(t, st.coatBuf);
      st.coatAt = t;
    }
    const C = st.coatBuf,
      N = st.coatT.normal,
      sec = [0, 0, 0, 0],
      cnt = [0, 0, 0, 0],
      sway = [0, 0, 0];
    let sum = 0;
    for (const i of L) {
      const q = Math.abs(N[3 * i + 1]) > Math.abs(N[3 * i + 2]) ? (N[3 * i + 1] > 0 ? 0 : 2) : N[3 * i + 2] > 0 ? 1 : 3;
      sec[q] += C[4 * i + 3];
      cnt[q]++;
      sum += C[4 * i + 3];
      for (let k = 0; k < 3; k++) sway[k] += C[4 * i + k] * st.coatT.loft[i];
    }
    const sectors = sec.map((v, q) => v / (cnt[q] || 1));
    return {
      compression: Math.max(...sectors),
      mean: sum / L.length,
      sectors,
      sway: sway.map((v) => v / L.length),
      snow: 0,
    };
  }
  const bonesNow = () => {
    const f = W.fox;
    return (f.rig?.names || f.bones || f.rig?.bones || (W.body === 'legacy' || !W.body ? st.skel.names : [])).map(
      (b) => (typeof b === 'string' ? b : b.name),
    );
  };
  self.afterBody = () => {
    if (!st.clip) return;
    st.names = bonesNow();
    if (tr.own && tr.at && W.forest?.settle && O.physicsScenery !== 'live') {
      const t0 = performance.now();
      tr.raw = true;
      try {
        W.forest.settle();
      } finally {
        tr.raw = false;
      }
      st.stats.sceneryMs = since(t0);
    }
  };
  self.afterSnow = async () => {
    if (!st.clip) return null;
    const cache = W.snow?.cache;
    if (cache && st.stances.length) {
      const { rows, worst, ...a } = measureAgreement(
        cache,
        st.stances.filter((s) => s.t0 >= 0 && s.t1 < st.win.duration - 0.2),
      );
      st.stats.agreement = a;
      console.log('physics agreement', JSON.stringify(a));
    }
    if (on.coat) {
      let motion,
        bp,
        coat,
        buf,
        base = 0;
      self.hooks.coat = {
        sway: (m, probes) => {
          motion = m;
          bp = probes;
          return m;
        },
        exposure: guard('coat', (v, locks) => {
          if (!motion || !Array.isArray(locks) || !W.fox.boneMatrices) return v;
          coat = coatContact(st, W).attach(W.fox, locks, (k) => bp.dom[k.v]);
          base = motion.table.length / 4;
          const all = new Float32Array(motion.table.length + coat.block.length);
          all.set(motion.table);
          motion.table = all;
          motion = null;
          return v;
        }),
        lagBuffer: (b) => {
          buf = b;
          return b;
        },
        poseShader: (src) => {
          if (!coat || !buf) return src;
          const out = patchPose(src, base);
          if (out === src) {
            coat = null;
            return src;
          }
          coat.bake();
          st.stats.coat = st.coatStats;
          adopt(st.coatMem, st.coatT);
          st.upload = (t) => ctx.device.queue.writeBuffer(buf, base * 16, coat.block, 0, coat.fill(t));
          return out;
        },
        drawShader: (src) => (coat && st.upload ? patchDraw(src) : src),
      };
    }
    if (on.plants)
      self.hooks.plants = {
        undergrowth: guard('plants', (g, c = ctx) => {
          const core = W.splats,
            V = st.veg;
          if (!V || !core?.add || !g?.data) return g;
          const r = bend(g, V.grow || null);
          st.bent = true;
          if (!r?.sol || !r.sol.brush.count) return r?.rest || g;
          const b = r.sol.brush;
          if (!V.deforms) {
            st.stats.plants.drawn = 'static';
            return g;
          }
          core.add(
            V.createField(c, core, 'contact', b.data, b.count, { ...(O.veg || {}), deform: r.sol.deform, margin: 0.4 }),
          );
          return r.rest;
        }),
      };
    if (on.plants && O.splatUndergrowth) {
      try {
        const [V, F] = await Promise.all([import('../splats/veggen.js'), import('../splats/field.js')]);
        st.veg = { grow: V.growPlants, createField: F.createField, deforms: /deform/.test(String(F.createField)) };
      } catch {
        st.veg = null;
      }
      if (!st.veg?.deforms && !I.stems?.length) st.veg = null;
    }
    if (on.plants && !st.veg && I.stems?.length) {
      bend(null, null);
      st.bent = true;
    }
    if (on.air)
      self.hooks.effects = {
        breeze: (_, t) => {
          const c = W.motion.evaluate(t).com;
          return st.sampler.ambient(c[0], top(c[0], c[2]) + (O.physicsBreezeHeight ?? 2), c[2], t);
        },
      };
    W.probeFeatures = Object.assign(
      W.probeFeatures || {},
      on.coat
        ? {
            'physics.coat': (v) => {
              feat.coat = v;
            },
          }
        : {},
    );
    return {
      name: 'physicsLate',
      order: -100,
      shadowCascades: [],
      params: LOOK,
      stats: st.stats,
      update(f) {
        if (st.take) {
          if (on.plants && !st.bent && I.stems?.length) guard('plants', () => bend(null, null))();
          st.bent = true;
          st.takeN = st.take.n;
          st.take = null;
          st.veg = null;
        }
        st.upload?.(f.time);
      },
    };
  };
  return self;
}
