//
import { makePlantField } from './core/draw.js';
import { clamp, num, norm, isVec, window_, rng } from './util.js';

export function makeEnv(L, TL, terrain, shots = [], param = (k, d) => d) {
  const E = TL.EVENTS,
    F = TL.FRONT,
    sAt = TL.trainFrontS,
    tAt = TL.trainTimeAt;
  const at = (s, lat = 0, up = 0) => L.trackAt(s, lat, up);
  const T = L.TRESTLE || {},
    ta = num(T.sStart ?? T[0], -44),
    tb = num(T.sEnd ?? T[1], 26),
    drop = num(T.formationDrop, 0.6);
  const spans = (L.SPANS || [])
    .map((q) => ({ s0: q.s0 ?? q[0], s1: q.s1 ?? q[1], depth: q.depth ?? q[2] ?? 3 }))
    .filter((q) => q.s1 > q.s0)
    .sort((a, b) => a.s0 - b.s0);
  const surf = terrain?.surfaceAt
    ? (x, z) => terrain.surfaceAt(x, z)
    : terrain?.heightAt
      ? (x, z) => terrain.heightAt(x, z)
      : null;
  //
  const len = TL.CONSIST.reduce((a, c) => a + c.length, 0),
    lo = sAt(-TL.PREROLL) - len - 60,
    hi = sAt(TL.DURATION) + 160;
  const rows = [];
  for (let s = lo; s <= hi; s += 4) rows.push([s, ...at(s)]);
  const project = (x, z) => {
    let best = 1e18,
      k = 0;
    for (let i = 0; i < rows.length; i += 4) {
      const e = (rows[i][1] - x) ** 2 + (rows[i][3] - z) ** 2;
      if (e < best) {
        best = e;
        k = i;
      }
    }
    for (let i = Math.max(0, k - 4); i < Math.min(rows.length - 1, k + 5); i++) {
      const e = (rows[i][1] - x) ** 2 + (rows[i][3] - z) ** 2;
      if (e < best) {
        best = e;
        k = i;
      }
    }
    let a = rows[Math.min(k, rows.length - 2)],
      b = rows[Math.min(k, rows.length - 2) + 1];
    const proj = (a, b) => {
      const dx = b[1] - a[1],
        dz = b[3] - a[3],
        l2 = dx * dx + dz * dz || 1,
        u = ((x - a[1]) * dx + (z - a[3]) * dz) / l2;
      return {
        u,
        s: a[0] + u * 4,
        lat: ((z - a[3]) * dx - (x - a[1]) * dz) / Math.sqrt(l2),
        y: a[2] + (b[2] - a[2]) * u,
      };
    };
    let q = proj(a, b);
    if (q.u < 0 && k > 0) q = proj(rows[k - 1], rows[k]);
    return q;
  };
  const ground = (x, z) => {
    let h = surf ? surf(x, z) : NaN;
    if (!Number.isFinite(h) && terrain?.heightAt) h = terrain.heightAt(x, z);
    if (Number.isFinite(h)) return h;
    const q = project(x, z);
    return q.s > ta && q.s < tb ? q.y - 15 : q.y - drop;
  };
  const dropAt = (s, lat = 0) => {
    const p = at(s, lat, 0);
    return p[1] - ground(p[0], p[2]);
  };
  const list = (shots || [])
    .filter((q) => Number.isFinite(q.t0) && Number.isFinite(q.t1))
    .map((q, i) => {
      const o = { index: i, name: q.name || '', t0: q.t0, t1: q.t1, side: 1 };
      if (isVec(q.eye) && isVec(q.target)) {
        const e = project(q.eye[0], q.eye[2]);
        Object.assign(o, {
          eye: q.eye,
          target: q.target,
          fovY: q.fovY,
          eyeS: e.s,
          eyeLat: e.lat,
          side: e.lat < -1 ? -1 : 1,
        });
      }
      return o;
    });
  const sideAt = (t) => shotAt(t)?.side ?? 1;
  const shotAt = (t) => list.find((q) => t >= q.t0 && t < q.t1) || null;
  //
  const cutAfter = (t, fb) => list.find((q) => q.t1 > t + 0.5)?.t1 ?? fb;
  return {
    L,
    E,
    F,
    duration: TL.DURATION,
    preroll: TL.PREROLL,
    consist: TL.CONSIST,
    driver: TL.DRIVER_DIAMETER,
    weather: {
      ...TL.WEATHER,
      direction: TL.makeWind(L.WIND).direction,
      ...(param('physWind', 0) > 0 ? { speed: param('physWind', 0) } : {}),
    },
    windFromTable: TL.windFromTable,
    gustWgsl: TL.GUST_WGSL,
    windTable: TL.windTable,
    sAt,
    tAt,
    at,
    ground,
    dropAt,
    project,
    trestle: [ta, tb],
    drop,
    spans,
    rows,
    range: [lo, hi],
    shots: list,
    shotAt,
    sideAt,
    cutAfter,
    param,
    trainLength: len,
  };
}

export function groundGrids(env) {
  const box = (a, b, pad) => {
    let x0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      z1 = -1e9;
    for (const r of env.rows)
      if (r[0] >= a && r[0] <= b) {
        x0 = Math.min(x0, r[1]);
        x1 = Math.max(x1, r[1]);
        z0 = Math.min(z0, r[3]);
        z1 = Math.max(z1, r[3]);
      }
    return [x0 - pad, z0 - pad, x1 + pad, z1 + pad];
  };
  const mk = ([x0, z0, x1, z1], cell, cap) => {
    cell = Math.max(cell, (x1 - x0) / cap, (z1 - z0) / cap);
    const nx = Math.ceil((x1 - x0) / cell) + 1,
      nz = Math.ceil((z1 - z0) / cell) + 1,
      data = new Float32Array(nx * nz);
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) data[k * nx + i] = env.ground(x0 + i * cell, z0 + k * cell);
    return { origin: [x0, z0], cell, nx, nz, data };
  };
  return [mk(box(env.sAt(0) - 30, env.sAt(env.duration) + 10, 22), 1.25, 260), mk(box(-1e9, 1e9, 220), 12, 120)];
}

/*                                                                                          */
export const ALIAS = {
  cockRF: 'cockFrontR',
  cockRB: 'cockRearR',
  cockLF: 'cockFrontL',
  cockLB: 'cockRearL',
  sandR1: 'sandR',
  sandL1: 'sandL',
};
export function defaultAnchors() {
  const A = {
    stack: [-3.92, 4.62, 0],
    whistle: [-8.65, 4.61, 0.25],
    safety: [-8.47, 4.75, 0.15],
    headlamp: [-1.995, 4.28, 0],
    ashpan: [-12.0, 1.0, 0],
    firehole: [-13.4, 2.27, 0],
    compressor: [-10.6, 1.25, -1.3],
    generator: [-11.3, 4.25, 0.35],
  };
  for (const [n, z] of [
    ['R', 1],
    ['L', -1],
  ]) {
    A['cockFront' + n] = [-3.51, 0.242, z * 1.17];
    A['cockRear' + n] = [-4.33, 0.242, z * 1.17];
    A['sand' + n] = [-4.5, 0.25, z * 0.76];
    A['sand' + n + '2'] = [-8.0, 0.25, z * 0.76];
    A['injector' + n] = [-12.4, 1.1, z * 1.15];
  }
  for (const k in ALIAS) A[k] = [...A[ALIAS[k]]];
  return A;
}

export function consist(env) {
  const R = env.driver / 2,
    [Ld, ...cars] = env.consist,
    adh = 100e3,
    eng = 120e3,
    dr = [5.2, 6.95, 8.7, 10.45],
    other = (eng - adh) / 2;
  const F = env.F,
    full = Math.max(...F.map((r) => r[3] || 0)) * 1e3 || 200e3,
    pw = Math.max(...F.map((r) => (r[3] || 0) * 1e3 * r[2]), 1e6);
  return [
    {
      kind: 'loco',
      look: 'loco',
      length: 14.6,
      height: Ld.height,
      width: 3.1,
      mass: eng,
      supports: [dr[0], dr[3]],
      axles: [
        { station: 2.4, radius: 0.42, share: other },
        ...dr.map((station) => ({ station, radius: R, driven: true, share: adh / 4 })),
        { station: 13.2, radius: 0.55, share: other },
      ],
      steam: {
        maxEffort: Math.max(260e3, full * 1.08),
        power: Math.max(1.6e6, pw * 1.1),
        crank: 0.381,
        rod: 3.3,
        cylStation: 3.92,
        mainStation: dr[2],
        recipMass: 600,
        spacing: 1.07,
      },
    },
    {
      kind: 'tender',
      look: 'tender',
      length: Ld.length - 14.6,
      height: 3.5,
      width: 3,
      supports: [2.0, Ld.length - 14.6 - 2.0],
      mass: Math.max(20e3, Ld.mass_t * 1000 - eng),
    },
    ...cars.map((c) => ({
      kind: c.kind === 'canvas' ? 'flat' : c.kind === 'box' ? 'boxcar' : c.kind,
      look: c.kind,
      load: c.load,
      length: c.length,
      height: c.height,
      width: 3,
      mass: c.mass_t * 1000,
      coupling: { slack: 0.015 },
      ...(c.kind === 'caboose'
        ? { supports: [2.3, c.length - 2.3], anchors: { cabooseStove: [-7.65, 4.5, 0.6] } }
        : {}),
    })),
  ];
}

export function trestle(env) {
  const [ta, tb] = env.trestle,
    ss = [],
    sp = [];
  let cur = ta;
  const run = (a, c) => {
    if (c - a < 0.8) return;
    const n = Math.max(1, Math.round((c - a) / 4.27));
    for (let i = 0; i < n; i++) {
      ss.push(a + ((c - a) * i) / n);
      sp.push({});
    }
  };
  for (const q of env.spans) {
    run(cur, q.s0);
    ss.push(q.s0);
    sp.push({ kind: 'truss', depth: q.depth, deflection: (q.s1 - q.s0) / 1867 });
    cur = q.s1;
  }
  run(cur, tb);
  ss.push(Math.max(tb, cur));
  const bents = ss.map((s, i) => {
    const end = i === 0 || i === ss.length - 1,
      bed = env.spans.some((q) => q.s1 === s),
      pier = sp[i]?.kind === 'truss',
      d = env.dropAt(s);
    return end || bed ? { s, height: 0 } : { s, height: Math.max(2, d - (pier ? 2.5 : 0)), stiffness: pier ? 2 : 1 };
  });
  return { bents, spans: sp, porosity: 0.45 };
}

const CHORD_TOP = 0.9,
  CHORD_HALF = 2;

export function trussSpans(tr) {
  const b = [...(tr.bents || [])].sort((p, q) => p.s - q.s);
  return b
    .slice(1)
    .map((q, i) => ({ s0: b[i].s, s1: q.s, ...(tr.spans?.[i] || {}) }))
    .filter((q) => q.kind === 'truss')
    .map((q) => ({ ...q, depth: q.depth ?? (q.s1 - q.s0) / 8 }));
}

function solids(env, tr) {
  const out = [],
    { at } = env;
  for (const q of trussSpans(tr)) {
    const n = Math.max(2, Math.round((q.s1 - q.s0) / 3.5)),
      d = (q.s1 - q.s0) / n;
    for (let i = 0; i < n; i++)
      for (const z of [-CHORD_HALF, CHORD_HALF]) {
        const x = q.s0 + i * d;
        out.push(
          { a: at(x, z, -CHORD_TOP - q.depth), b: at(x + d, z, -CHORD_TOP - q.depth), radius: 0.4 },
          { a: at(x, z, -CHORD_TOP - q.depth), b: at(x + d, z, -CHORD_TOP), radius: 0.25 },
        );
      }
  }
  for (const b of tr.bents)
    if (b.height > 3 && env.tAt(b.s) < (env.E.second_cock_clearing?.[1] ?? 0) + 3)
      out.push(
        { a: at(b.s, -1.8, -1), b: at(b.s, 1.8, -1), radius: 0.2 },
        ...[1, -1].map((z) => ({
          a: at(b.s, z * 1.37, -1.1),
          b: at(b.s, z * (1.37 + b.height / 4), -b.height),
          radius: 0.18,
        })),
      );
  return out;
}

export function defaultLedges(env, tr) {
  const out = [],
    ts = trussSpans(tr),
    first = ts[0]?.s0 ?? env.trestle[1];
  tr.bents
    .filter((b) => b.s < first && b.height > 3)
    .forEach((b, i) => {
      out.push({ s: b.s, lat: i % 3 === 2 ? -1.5 : 1.7, drop: 1.1, where: 'bent' });
      if (b.s + 2 < first) out.push({ s: b.s + 2, lat: 1.8, drop: 0.8, where: 'bent' });
    });
  for (const q of ts)
    for (let i = 1; i < 8; i++)
      out.push({
        s: q.s0 + ((q.s1 - q.s0) * i) / 8,
        lat: CHORD_HALF + 0.3,
        drop: CHORD_TOP + q.depth + 0.2,
        where: 'chord',
      });
  return out;
}

/*                                                                                   */
export function releases(env, desc) {
  const { E, tAt } = env,
    R = rng(17),
    P = desc.staging?.dust || {},
    ledges = (desc.ledges || defaultLedges(env, desc.trestle || {})).filter((l) => Number.isFinite(l.s));
  const out = [],
    on = E.front_on_truss ?? tAt(env.spans[0]?.s0 ?? 0),
    bentEnd = env.cutAfter((E.front_on_trestle ?? tAt(env.trestle[0])) + 1.5, on - 0.3);
  const ts = trussSpans(desc.trestle || {});
  const bent = ledges.filter((l) => l.where !== 'chord').sort((a, b) => a.s - b.s),
    chord = ledges.filter((l) => l.where === 'chord').sort((a, b) => a.s - b.s);
  const thin = (a, n) => (a.length <= n ? a : Array.from({ length: n }, (_, i) => a[Math.floor((i * a.length) / n)]));
  const clr = E.second_cock_clearing?.[0] ?? bentEnd - 5;
  //
  const gap = num(P.bentGap, 0.9),
    over = num(P.bentOverrun, 0.5),
    bt = (l, i) => Math.max(tAt(l.s + 4), clr + (P.bentDelay ?? 1.7)) + 0.12 * (i % 3);
  thin(P.bentGap != null ? bent.filter((l) => bt(l, 0) <= bentEnd - gap) : bent, 10).forEach((l, i) => {
    const t = bt(l, i),
      life = P.bentLife ?? 2.2;
    if (t > bentEnd - gap) return;
    out.push({
      name: 'bent' + i,
      where: 'bent',
      s: l.s,
      lat: l.lat,
      drop: l.drop,
      t,
      length: P.bentLength ?? 0.7,
      life: Math.max(0.8, Math.min(life, bentEnd + over - t)),
      strength: num(l.strength, 0.7 + 0.3 * R()),
    });
  });
  const c0 = Math.max(bentEnd, on - 0.3),
    c1 = env.cutAfter(c0 + 1, E.front_off_truss ?? c0 + 4);
  const use = thin(
    chord.filter((l) => {
      const q = ts.find((q) => l.s >= q.s0 - 1 && l.s <= q.s1 + 1);
      return !q || desc.ledges || (l.s - q.s0) / (q.s1 - q.s0) < (P.chordReach ?? 0.62);
    }),
    6,
  );
  use.forEach((l, i) => {
    //
    const u = Math.max(0, Math.min(tAt(l.s) - c0, 0.4 * i) - 0.4);
    for (let k = 0; k < 2; k++) {
      const tt = c0 + u + 0.15 * R() + k * 1.7;
      if (tt < c1 - 0.5)
        out.push({
          name: `chord${i}.${k}`,
          where: 'chord',
          s: l.s,
          lat: l.lat,
          drop: l.drop,
          t: tt,
          length: 0.9,
          life: P.chordLife ?? 3,
          strength: (k ? 0.6 : 0.85) + 0.15 * R(),
        });
    }
  });
  for (const r of out) r.position = env.at(r.s, num(r.lat, 1.8), -num(r.drop, 1));
  return out;
}

export function dustSheds(env, desc, rel) {
  const P = desc.staging?.dust || {},
    n = P.scale ?? 1;
  if (!(n > 0)) return [];
  const ts = trussSpans(desc.trestle || {});
  return rel.map((r) => {
    const ch = r.where === 'chord',
      q = ch && ts.find((q) => r.s >= q.s0 && r.s <= q.s1),
      //
      s = q ? clamp(env.sAt(r.t) - 3, q.s0 + 0.3, r.s) : r.s;
    return {
      name: r.name,
      auto: true,
      kind: 'dust',
      s,
      position: r.position,
      extent: ch ? [1.0, 0.15, 0.5] : [0.35, 0.1, 0.35],
      pulses: 1,
      pulseLength: r.length / 2,
      onFirstLoad: true,
      threshold: 0.05,
      t0: r.t,
      t1: r.t + (ch ? 1.6 : 1),
      count: Math.round((ch ? 16 : 12) * r.strength * n),
      radius: (ch ? P.chordRadius : P.bentRadius) ?? (ch ? 0.6 : 0.45),
      amount: P.amount ?? 1.8,
      life: Math.max(0.8, r.life * 0.85),
      throw: P.throw ?? 1,
    };
  });
}

export function describe(env, grids) {
  const { E, F, at, sAt } = env,
    V = consist(env),
    A = defaultAnchors(),
    full = Math.max(...F.map((r) => r[3] || 0)) * 1e3;
  const pts = [];
  for (let s = env.range[0]; s <= env.range[1]; s += 2) pts.push(...at(s));
  const train = {
    s0: F[0][1],
    speed: F.map((r) => [r[0], r[2]]),
    slew: 5,
    preroll: env.preroll,
    adhesion: 0.3,
    hideIrregularity: true,
    slipstream: { gappiness: 0.8, nose: 1.3 },
    vehicles: V,
  };
  const sl = E.driver_slip;
  if (sl && full > 0) {
    const grip = E.grip_returns ?? sl[1] + 0.4,
      back = E.full_pull_restored ?? grip + 0.8,
      san = E.sand_on ?? sl[0] + 0.6;
    Object.assign(train, {
      staging: { slipHold: 0.35, race: 0.55, drop: 0.5, gain: 0.945, mu: 0.13, kinetic: 0.7, ease: 0.25, bite: 0 },
      adhesionPatches: [{ t0: sl[0], t1: grip + 0.6, mu: 0.12 }],
      sand: [
        [san, 0],
        [san + 0.15, 1],
        [back + 4, 1],
        [back + 4.5, 0],
      ],
    });
    schedule(env, train);
  }
  const jets = [];
  if (E.drain_cocks_open)
    for (const [n, z] of [
      ['R', 1],
      ['L', -1],
    ])
      for (const [f, fd] of [
        ['front', 1],
        ['rear', -1],
      ]) {
        const anchor = `cock${f === 'front' ? 'Front' : 'Rear'}${n}`;
        jets.push({
          name: `cock.${f}${n}`,
          kind: 'cock',
          anchor,
          carrier: 0,
          position: [...A[anchor]],
          direction: [fd > 0 ? 0.6 : 0.3, -0.22, z * 0.75],
          speed: 180,
          diameter: 0.04,
          open: window_(E.drain_cocks_open),
          pulse: (fd > 0 ? 0 : Math.PI) + (z > 0 ? 0 : Math.PI / 2),
          steam: fd > 0 ? 20 : 10,
          reach: 4,
          drift: 0.45,
          life: 2,
          linger: 3,
        });
      }
  if (E.second_cock_clearing)
    for (const [n, z] of [
      ['R', 1],
      ['L', -1],
    ])
      jets.push({
        name: 'deck.' + n,
        kind: 'cock',
        anchor: 'cockFront' + n,
        carrier: 0,
        position: [...A['cockFront' + n]],
        direction: [0.244, -0.5, z * 0.85],
        speed: 140,
        diameter: 0.032,
        open: window_(E.second_cock_clearing),
        pulse: z > 0 ? 0 : Math.PI,
        steam: 30,
        life: 3,
      });
  jets.push({
    name: 'stack',
    kind: 'stack',
    anchor: 'stack',
    carrier: 0,
    position: [...A.stack],
    direction: [0, 1, 0],
    steam: 24,
    life: 6,
    speed: 30,
    puffiness: 0.6,
  });
  const tr = trestle(env);
  //
  const g0 = sAt(0) - 24,
    g1 = Math.min(env.trestle[0] - 1, sAt(env.duration));
  const frame = (s) => {
    const p = at(s),
      r = at(s, 1);
    return { position: p, right: [r[0] - p[0], 0, r[2] - p[2]] };
  };
  const field = makePlantField(frame, {
    s0: g0,
    s1: Math.max(g0 + 10, g1),
    ds: 2,
    offsets: [2.1, 2.8, 3.8, 5.2, 7.5],
    height: 0.7,
    groundAt: (x, y, z) => env.ground(x, z),
  });
  env.field = field;
  env.anchors = A;
  const ci = Math.max(
    2,
    V.findIndex((v) => v.look === 'canvas'),
  );
  const w = env.weather;
  const desc = {
    sandDir: [-0.768, -0.64, 0],
    duration: env.duration,
    seed: w.seed,
    anchors: clone2(A),
    staging: { dust: {} },
    ground: { grids },
    wind: {
      direction: w.direction,
      speed: w.speed,
      turbulence: w.turbulence,
      roughness: w.roughness,
      refHeight: w.refHeight,
    },
    track: { points: new Float32Array(pts), s0: env.range[0], cantSpeed: 6 },
    train,
    trestle: tr,
    solids: solids(env, tr),
    jets,
    plants: field.plants.map((p, i) => ({ ...p, verge: i })),
    shed: [],
    bursts: [],
    litter: [{ kind: 'straw', s0: g0 + 10, s1: g1, inner: 2, outer: 3.6, side: 1, count: 120, threshold: 1.6 }],
    cloth: [
      {
        name: 'canvas',
        carrier: ci,
        origin: [-(V[ci].length - 4.3), 3.1, 1.42],
        u: [-2.4, 0, 0],
        v: [0, -1.6, 0],
        nu: 15,
        nv: 13,
        freeCorner: 0.6,
        density: 0.6,
        bendLength: 0.03,
        back: [0, 0, 1],
        flutter: 0.2,
      },
    ],
    maxParticles: 8000,
  };
  return desc;
}
const clone2 = (o) => JSON.parse(JSON.stringify(o));

/*                                                                                                                      */
export function schedule(env, train) {
  const st = train.staging;
  if (!st || train.manualTraction) return;
  const { E, F } = env,
    [a, b] = E.driver_slip,
    grip = E.grip_returns ?? b + 0.4,
    back = E.full_pull_restored ?? grip + 0.8;
  const full = Math.max(...F.map((r) => r[3] || 0)) * 1e3,
    k = st.gain ?? 1,
    hold = clamp(st.slipHold ?? 0.4, 0.01, 0.95),
    top = 1.02 * full;
  const surge = st.surge ?? 0,
    o = E.throttle_opens ?? 0;
  const T = F.filter((r) => r[0] < a).map((r) => {
    const f = (r[3] || 0) * 1e3;
    return [
      r[0],
      r[0] < o ? f * k : Math.min(top * 1.04, f * k + surge * full * Math.exp(-(((r[0] - o - 0.3) / 0.5) ** 2))),
    ];
  });
  //
  const D = b - a,
    race = st.race ?? 0.5,
    low = (st.ease ?? 0.25) * full,
    cut = grip - (st.drop ?? 0.45),
    r0 = Math.min(cut - 0.1, a + hold * D + 0.2);
  const steps =
    Array.isArray(st.raceSteps) && st.raceSteps.length
      ? st.raceSteps
      : [
          [0, 1],
          [1, 1],
        ];
  T.push(
    [a + hold * D, top],
    ...steps.map(([u, m]) => [r0 + (cut - r0) * u, m * race * full]),
    [cut + 0.1, low],
    [grip, low],
    [back + (st.bite ?? 0), top],
  );
  if (st.kick) T.splice(T.length - 1, 1, [grip + 0.25, st.kick * full], [back + (st.bite ?? 0), top]);
  train.traction = T;
  train.trackFrom = back + (st.bite ?? 0);
  train.kineticAdhesion = st.kinetic ?? 0.7;
  train.adhesionPatches = [{ t0: a, t1: grip + num(st.patchEnd, 0.15), mu: st.mu ?? 0.13 }];
  const sm = train.vehicles?.[0]?.steam;
  if (sm && st.inertia > 0) sm.inertia = st.inertia;
}
