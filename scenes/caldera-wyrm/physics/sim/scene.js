import { RHO_AIR, clamp, sstep, mul, len, norm, fbm, fin } from '../solver/common.js';
import { collide, cachedGround, heightfield } from '../solver/collide.js';
import { windField } from '../solver/wind.js';
import { creatureInput, findTimes, perchFrame } from './creature-input.js';
import { makeSurface } from './classes.js';
import { simulateDebris, makeLibrary } from './debris.js';
import { simulateGround, makePadPress } from './ground.js';
import { shapeRims } from './rims.js';
import { simulateBody } from './body.js';
import { simulateWings } from './wing.js';
import { strikeEnergy } from './ejecta.js';
import { worldJob } from '../../fast/world/pool.js';

export const BED_N = 384;
const IMPACT = 1.6;

const RELIEF = 1.7;

export function setup({ W, film, duration = 30 }) {
  const ground = (x, z) => (W.ground ? W.ground(x, z) : W.height(x, z));
  const surf = makeSurface(W, ground);
  const query = collide({ ground, normal: W.groundNormal ? (x, z) => [...W.groundNormal(x, z)] : null });
  const [TD, TO] = findTimes(film, null, duration);
  const perch = perchFrame(film, W, TD == null ? null : (TD + Math.min(TO, duration)) / 2);
  const bed = chooseBed(W, perch);
  return { W, film, duration, ground, surf, query, perch, bed };
}

function chooseBed(W, perch) {
  const B = W.perchBed;
  if (
    B &&
    B.n > 8 &&
    B.size > 1 &&
    B.center &&
    B.depth?.length >= B.n * B.n &&
    Math.hypot(B.center[0] - perch.position[0], B.center[1] - perch.position[2]) < B.size
  )
    return { center: [B.center[0], B.center[1]], size: B.size, own: true, src: B };
  return {
    center: [perch.position[0] - perch.forward[0] * 4, perch.position[2] - perch.forward[2] * 4],
    size: 36,
    own: false,
  };
}

function buildBed(S, I, raises) {
  const { center, size, own, src } = S.bed,
    n = BED_N,
    height = new Float32Array(n * n),
    depth = new Float32Array(n * n),
    lift = new Float32Array(n * n);
  const P = I.perch,
    padsAt = I.strikes.filter((s) => s.kind === 'contact').map((s) => s.position);
  const srcD = own ? heightfield({ center, size, n: src.n, height: src.depth }) : null,
    srcH =
      own && src.height?.length >= src.n * src.n ? heightfield({ center, size, n: src.n, height: src.height }) : null;
  const cell = size / n;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = center[0] + (i + 0.5) * cell - size / 2,
        z = center[1] + (j + 0.5) * cell - size / 2,
        k = j * n + i;
      if (own) depth[k] = clamp(srcD.at(x, z) || 0, 0, 1);
      height[k] = srcH && depth[k] > 0.01 ? srcH.at(x, z) : S.ground(x, z);
    }
  if (!own && I.TD != null) {
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const x = center[0] + (i + 0.5) * cell - size / 2,
          z = center[1] + (j + 0.5) * cell - size / 2,
          k = j * n + i,
          e = Math.round((6 * n) / 256);
        const i0 = Math.max(0, i - e),
          i1 = Math.min(n - 1, i + e),
          j0 = Math.max(0, j - e),
          j1 = Math.min(n - 1, j + e);
        const sl = Math.hypot(
          (height[j * n + i1] - height[j * n + i0]) / ((i1 - i0) * cell),
          (height[j1 * n + i] - height[j0 * n + i]) / ((j1 - j0) * cell),
        );
        const dx = x - P.position[0],
          dz = z - P.position[2],
          f = dx * P.forward[0] + dz * P.forward[2] + 3,
          r = dx * P.right[0] + dz * P.right[2];
        let d = Math.hypot(f / 13, r / 10) + 0.35 * fbm(x * 0.13 + 3, z * 0.13, 3);
        for (const p of padsAt)
          d = Math.min(d, 0.55 + Math.hypot(x - p[0], z - p[2]) / 9 + 0.12 * fbm(x * 0.5, z * 0.5));
        const edge = sstep(0, (14 * n) / 256, Math.min(i, j, n - 1 - i, n - 1 - j));
        const c =
          sstep(1.0, 0.62, d) *
          (1 - sstep(0.4, 0.75, sl)) *
          (1 - sstep(3.5, 6, Math.abs(height[k] - P.position[1]))) *
          edge;
        depth[k] = c * (0.28 + 0.08 * fbm(x * 0.35 + 9, z * 0.35));
      }
  }
  if (raises)
    for (let k = 0; k < n * n; k++) {
      lift[k] = depth[k] * (own ? 0.8 : 1);
      height[k] += lift[k];
      depth[k] = lift[k];
    }
  const H = heightfield({ center, size, n, height }),
    D = heightfield({ center, size, n, height: depth }),
    Lf = heightfield({ center, size, n, height: lift });
  return {
    center,
    size,
    n,
    height,
    depth,
    lift,
    raised: !!raises,
    cover: (x, z) => (D.inside(x, z) ? D.at(x, z) : 0),
    top: (x, z) =>
      H.inside(x, z) ? (raises ? S.ground(x, z) + Lf.at(x, z) : own ? H.at(x, z) : S.ground(x, z)) : S.ground(x, z),
    inside: H.inside,
  };
}

export function coverMode(E, S) {
  const w = E.world || {};
  if (w.appliesDeform === true || (w.appliesDeform !== false && /physicsDeform\s*\(/.test(w.wgsl || '')))
    return 'world';
  if (w.appliesDeform !== false && S.bed.own && typeof w.setDeformation === 'function') return 'callback';
  return 'drawn';
}

export async function run(S, E, input = {}, opts = {}) {
  const { W, film, duration } = S,
    timing = {},
    warnings = [],
    cfg = input.cfg || {},
    seed = opts.seed ?? 1;
  const timed = (name, f, fb) => {
    const t = performance.now();
    try {
      return f();
    } catch (e) {
      if (opts.strict) throw e;
      warnings.push(`${name}: ${e.message}`);
      return fb();
    } finally {
      timing[name] = Math.round(performance.now() - t);
    }
  };
  const near = (x, z) => Math.abs(x - S.perch.position[0]) < 160 && Math.abs(z - S.perch.position[2]) < 160;
  const fine = cachedGround(S.ground, 0.35, 32),
    coarse = cachedGround(S.ground, 4, 16);
  const g0 = (x, z) => (near(x, z) ? fine(x, z) : coarse(x, z));
  const gn = (g) => (x, z) => norm([g(x - 0.5, z) - g(x + 0.5, z), 1, g(x, z - 0.5) - g(x, z + 0.5)]);
  const mk = (C) => creatureInput({ C, film, W, ground: g0, groundNormal: gn(g0), duration });
  const I = timed(
    'input',
    () => mk(E.creature || {}),
    () => mk({}),
  );
  timed(
    'energy',
    () => strikeEnergy(I),
    () => null,
  );
  const lib = timed('shapes', makeLibrary, () => ({ L: [], by: {} }));
  if (!S.bed.own && I.TD != null) {
    const c = I.strikes.filter((s) => s.kind === 'contact');
    if (c.length) {
      const m = [0, 0, 0];
      c.forEach((s) => s.position.forEach((v, i) => (m[i] += v / c.length)));
      if (Math.hypot(m[0] - S.perch.position[0], m[2] - S.perch.position[2]) > 6) {
        I.perch.position = m;
        S.bed = chooseBed(W, I.perch);
        S.perch.position = m;
      }
    }
  }
  const mode = coverMode(E, S);
  const raised = mode === 'drawn' && cfg.bed !== false;
  const bed =
    I.TD != null
      ? timed(
          'bed',
          () => buildBed(S, I, raised),
          () => null,
        )
      : null;
  const g = bed ? (x, z) => (bed.inside(x, z) ? bed.top(x, z) : g0(x, z)) : g0;
  if (bed && raised)
    for (const s of I.strikes) s.position = [s.position[0], g(s.position[0], s.position[2]), s.position[2]];
  const gFast = bed ? cachedGround(g, 0.3, 32) : g0;
  const solid = collide({ ground: (x, z) => (near(x, z) ? gFast(x, z) : coarse(x, z)) });
  const kin = [];
  for (const c of [...(W.colliders || []).slice(0, 400), ...(input.colliders || [])]) {
    if (c.kind === 'kinematic') {
      if (typeof c.sample === 'function') kin.push(c);
      continue;
    }
    try {
      solid.add(c);
      S.query.add(c);
    } catch (e) {
      warnings.push('collider: ' + e.message);
    }
  }
  const cls = S.surf,
    cinder = (l) => cls.make('cinder', l);
  const surface = (x, z) => {
    if (bed) {
      const c = bed.cover(x, z);
      if (c > 0.03) {
        if (S.bed.own) {
          const s = cls.at(x, z);
          return s.kind === 'rock' ? cinder(c) : { ...s, loose: c };
        }
        return cinder(c);
      }
    }
    return cls.at(x, z);
  };
  const wind = windField({
    dir: W.wind || [0.8, 0.6],
    speed: 5,
    ground: g0,
    vents: W.vent
      ? [{ position: [...W.vent], direction: [0, 1, 0], speed: 25, radius: (W.ventRadius || 25) * 1.2, length: 500 }]
      : [],
  });
  for (const s of I.strokes) if (s.t > -4 && s.t < duration + 1) wind.addWash(s);
  wind.limit();
  for (const f of input.forces || []) wind.addSource(f);
  const body = timed(
    'body',
    () =>
      simulateBody(I, {
        ground: g,
        groundNormal: gn(g),
        wind: (p, t) => wind.free(p[0], p[1], p[2], t, [0, 0, 0]),
        airDensity: RHO_AIR,
      }),
    () => ({}),
  );
  const noWings = () => simulateWings({}, { perch: I.perch }, { ground: g, groundNormal: gn(g) });
  const wing =
    cfg.wings !== false
      ? timed(
          'wings',
          () => simulateWings(E.creature || {}, I, { ground: g, groundNormal: gn(g), strict: opts.strict }),
          noWings,
        )
      : noWings();
  const tmp = [0, 0, 0, 0];
  const reliefVal = cfg.relief ?? RELIEF,
    impactVal = cfg.impact ?? IMPACT;
  let deformP = null;
  if (bed && cfg.deform !== false) {
    if (typeof MessageChannel !== 'undefined')
      await new Promise((r) => {
        const mc = new MessageChannel();
        mc.port1.onmessage = () => r();
        mc.port2.postMessage(0);
      });
    const tG0 = performance.now();
    const tbl = (t) => (t ? { d: t.d, n: t.n, hz: t.hz, t0: t.t0, stride: t.stride } : null);
    const I_plain = {
      full: I.full,
      duration: I.duration,
      hz: I.hz,
      n: I.n,
      t0: I.t0,
      mass: I.mass,
      TD: I.TD,
      TO: I.TO,
      perch: I.perch,
      pads: I.pads.map((p) => ({
        id: p.id,
        kind: p.kind,
        halfLength: p.halfLength,
        halfWidth: p.halfWidth,
        height: p.height,
        claws: p.claws,
        side: p.side,
        track: tbl(p.track),
      })),
      strikes: I.strikes,
      tail: I.tail ? { radii: I.tail.radii, joints: tbl(I.tail.joints) } : null,
    };
    const tailPlain = body.tailTrack
      ? { radii: body.tailTrack.radii, joints: tbl(body.tailTrack.joints), press: tbl(body.tailTrack.press) }
      : null;
    const bedPlain = { center: bed.center, size: bed.size, n: bed.n, height: bed.height, depth: bed.depth };
    const runLocal = () => {
      const d = timed(
        'ground',
        () =>
          packDeform(
            bed,
            reliefVal,
            simulateGround(I, {
              center: bed.center,
              size: bed.size,
              n: bed.n,
              height: bed.height,
              depth: bed.depth,
              tail: body.tailTrack || null,
              friction: 0.72,
              maxKeys: 24,
              seed,
              relief: reliefVal,
              impact: impactVal,
              wings: wing.scrapes,
              wash: (x, y, z, t, out) => {
                wind.wash(x, y, z, t, tmp);
                out[0] = tmp[0];
                out[1] = tmp[1];
                out[2] = tmp[2];
                return out;
              },
            }),
          ),
        () => null,
      );
      if (d && impactVal > 1.05)
        timed(
          'rims',
          () => shapeRims(I, bed, d, seed),
          () => null,
        );
      return d;
    };
    deformP = worldJob(
      'physGroundRims',
      [I_plain, bedPlain, tailPlain, wing.scrapes || null, wind.washes, seed, reliefVal, impactVal],
      { prio: 0, local: () => null },
    )
      .then((res) => {
        if (!res) return runLocal();
        const padPress = res.padRec ? makePadPress(res.padRec) : () => ({});
        const d = packDeform(bed, 1, { times: res.times, keys: res.keys, padPress, events: res.events });
        if (res.halfKeys) d.halfKeys = res.halfKeys;
        if (res.halfBed) d.halfBed = res.halfBed;
        timing.ground = Math.round(res.groundMs ?? performance.now() - tG0);
        timing.rims = Math.round(res.rimsMs ?? 0);
        return d;
      })
      .catch(() => runLocal());
  }
  const extra = [];
  let budget = 1000;
  for (const e of input.bodies || []) {
    const b = (e.bodies || []).filter((d) => d && fin(d.position)).slice(0, budget);
    budget -= b.length;
    if (b.length) extra.push({ ...e, bodies: b });
  }
  const debris = timed(
    'debris',
    () =>
      simulateDebris({
        W,
        E,
        I,
        film,
        world: solid,
        surface,
        wind,
        bed,
        cfg,
        extra,
        lib,
        seed,
        tail: body.tailTrack,
        kinematic: kin,
        impact: impactVal,
      }),
    () => ({ events: [], groups: [], timing: {}, lib }),
  );
  Object.assign(
    timing,
    Object.fromEntries(Object.entries(debris.timing).map(([k, v]) => ['debris.' + k, Math.round(v)])),
  );
  const deform = deformP ? await deformP : null;
  if (deform) wing.setGround((x, z, t) => g(x, z) + deform.dh(x, z, t, -1e9));
  const events = [...(input.events || []), ...debris.events],
    ge = deform?.events || [];
  for (const s of I.strikes) {
    const calm = s.gentle ? (s.kind === 'release' ? 0 : 0.12) : 1;
    if (!calm) continue;
    const push = s.kind === 'release',
      sf = surface(s.position[0], s.position[2]),
      pad = I.pads[s.pad],
      sp = len(s.velocity),
      hd = norm([s.impulse[0], 0, s.impulse[2]], I.perch.forward);
    const m = ge.find(
      (e) => e.pad === s.pad && e.kind === (push ? 'pushoff' : 'footfall') && Math.abs(e.t - s.t) < 0.8,
    );
    events.push({
      gentle: !!s.gentle,
      t: s.t,
      kind: push ? 'pushoff' : 'footfall',
      position: s.position,
      normal: s.normal,
      velocity: push ? m?.velocity || mul(norm([hd[0], 0.45, hd[2]]), sp) : s.velocity,
      mass: s.mass,
      energy: calm * Math.max(0.5 * s.mass * sp * sp, m?.energy || 0),
      impulse: s.impulse,
      radius: Math.max(pad.halfLength, pad.halfWidth) * 1.3,
      surface: sf.kind,
      source: 'creature/' + s.id,
      displaced:
        calm *
        (m?.displaced ??
          (sf.loose > 0 ? Math.min(sf.loose, 0.15) * 3 * pad.halfLength * pad.halfWidth * 0.6 * sf.density : 0)),
    });
  }
  for (const e of ge)
    if (e.kind === 'drag')
      events.push({
        mass: 300,
        ...e,
        normal: e.normal || [0, 1, 0],
        velocity: e.velocity || [0, 0, 0],
        energy: e.energy ?? 1000,
        radius: e.radius || 0.8,
        impulse: e.impulse || [0, 0, 0],
        surface: surface(e.position[0], e.position[2]).kind,
        source: e.source || (e.pad >= 0 ? 'creature/' + I.pads[e.pad].id : 'creature/tail'),
      });
  for (const w of wind.washes)
    if (w.hit && w.hitSpeed > 4) {
      const t = w.t + w.delay,
        M = RHO_AIR * Math.PI * w.radius ** 2 * 0.6 * w.hitSpeed * w.duration;
      events.push({
        t,
        kind: 'wash',
        duration: w.duration * 2,
        position: w.hit,
        normal: gn(g0)(w.hit[0], w.hit[2]),
        velocity: mul(w.direction, w.hitSpeed),
        mass: M,
        energy: 0.5 * M * w.hitSpeed ** 2,
        impulse: mul(w.direction, M * w.hitSpeed),
        radius: w.radius,
        surface: surface(w.hit[0], w.hit[2]).kind,
        source: 'creature/wings',
      });
    }
  events.sort((a, b) => a.t - b.t);
  const creature = { wingContact: wing.wingContact, wingClear: wing.wingClear, wingOffsets: wing.wingOffsets };
  if (deform?.padPress) creature.padPress = deform.padPress;
  if (deform?.padPress && bed.raised) {
    const raw = deform.padPress;
    creature.padPress = (t) => {
      const o = raw(t);
      for (const P of I.pads) {
        const q = o[P.id];
        if (!q || !(q.sink > 0)) continue;
        const c = P.track.at(t);
        q.sink -= Math.min(0.2, bed.cover(c[0], c[2])) * Math.min(1, q.sink / 0.08);
      }
      return o;
    };
  }
  if (!I.hasTail && E.creature?.pose) for (const k of ['tailOffset', 'tailJoints', 'tailPress']) delete body[k];
  for (const k of [
    'tailOffset',
    'tailJoints',
    'tailPress',
    'flesh',
    'fleshRegions',
    'membraneLoad',
    'membraneFlutter',
    'membraneDetail',
  ])
    if (typeof body[k] === 'function') creature[k] = body[k];
  if (deform)
    for (const q of debris.groups)
      for (const it of q.items) {
        it.ride = !it.b.user.far && it.b.radius < 1;
        if (it.b.user.thrown) {
          it.bury = 0;
          continue;
        }
        it.bury = it.ride && !it.b.user.adopted ? (it.b.user.seed < 0.6 ? it.b.radius * 1.8 : it.b.radius * 0.5) : 0;
      }
  return {
    I,
    g,
    relief: cfg.relief ?? RELIEF,
    bed,
    mode,
    deform,
    wind,
    debris,
    events,
    creature,
    surface,
    timing,
    warnings,
  };
}

export function poseOf(R, it, t, o) {
  if (!it.tr.get(it.i, t, o)) return false;
  if (it.ride) o[1] += R.deform.dh(o[0], o[2], t, o[1] - it.b.radius, it.bury);
  return true;
}

function packDeform(bed, gain, r) {
  const n = bed.n,
    cell = bed.size / n,
    K = Math.min(24, r.times.length, r.keys.length),
    times = Float32Array.from(r.times).slice(0, K),
    keys = r.keys.slice(0, K);
  if (gain !== 1)
    for (const k of keys)
      for (let i = 0; i < k.length; i += 4) {
        k[i + 1] = Math.min(1, k[i + 1] * gain);
        k[i + 2] = Math.min(1, k[i + 2] * gain);
        k[i + 3] = Math.min(1, k[i + 3] * (2 * gain - 1));
      }
  const seg = (t) => {
    if (K < 1 || t <= times[0]) return null;
    let i = 0;
    while (i < K - 1 && t >= times[i + 1]) i++;
    const j = Math.min(i + 1, K - 1);
    return [keys[i], keys[j], j > i ? (t - times[i]) / (times[j] - times[i]) : 0];
  };
  const o4 = [0, 0, 0, 0];
  let lt = NaN,
    ls = null,
    st = 4;
  const slim = () => {
    if (st === 1) return;
    for (let k = 0; k < K; k++) {
      const a = keys[k],
        o = new Float32Array(a.length >> 2);
      for (let i = 0; i < o.length; i++) o[i] = a[i * 4];
      keys[k] = o;
    }
    st = 1;
    lt = NaN;
    ls = null;
  };
  return {
    times,
    keys,
    padPress: r.padPress,
    events: r.events,
    seg,
    slim,
    dh(x, z, t, y, bury = 0) {
      if (t !== lt) {
        lt = t;
        ls = seg(t);
      }
      if (!ls) return 0;
      const i = Math.floor((x - bed.center[0]) / cell + n / 2),
        j = Math.floor((z - bed.center[1]) / cell + n / 2);
      if (i < 0 || j < 0 || i >= n || j >= n) return 0;
      const c = j * n + i,
        q = c * st,
        a = ls[0][q],
        d = a + (ls[1][q] - a) * ls[2];
      return d === 0
        ? 0
        : (d - (bury && d < 0 ? bury * sstep(0.05, 0.12, -d) : 0)) * clamp(1 - (y - bed.height[c]) / 0.6);
    },
    at(x, z, t) {
      const s = seg(t),
        a0 = (x - bed.center[0]) / cell + n / 2 - 0.5,
        b0 = (z - bed.center[1]) / cell + n / 2 - 0.5;
      o4.fill(0);
      if (s && a0 > -0.5 && b0 > -0.5 && a0 < n - 0.5 && b0 < n - 0.5) {
        const a = clamp(a0, 0, n - 1.001),
          b = clamp(b0, 0, n - 1.001),
          i = a | 0,
          j = b | 0,
          u = a - i,
          v = b - j,
          q = (j * n + i) * st,
          w = st * n;
        const f = (d, c) =>
          (d[q + c] * (1 - u) + d[q + st + c] * u) * (1 - v) + (d[q + w + c] * (1 - u) + d[q + w + st + c] * u) * v;
        for (let c = 0; c < st; c++) {
          const p = f(s[0], c);
          o4[c] = s[2] > 0 ? p + (f(s[1], c) - p) * s[2] : p;
        }
      }
      return { dh: o4[0], compaction: o4[1], disturbance: o4[2], scour: o4[3] };
    },
  };
}
