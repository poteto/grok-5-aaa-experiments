//
import { clamp, num, isVec, clone } from './util.js';
import { schedule, releases, dustSheds, trussSpans, ALIAS } from './describe.js';

const LISTS = ['jets', 'solids', 'cloth', 'shed', 'litter', 'bursts', 'plants'];
const PK = ['tree', 'shrub', 'grass', 'branch'];
const same = (a, b) => a && b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const anchorPos = (A, j) => {
  const a = A[j.anchor],
    o = j.offset || [0, 0, 0];
  return isVec(a) && isVec(o) ? [a[0] + o[0], a[1] + o[1], a[2] + o[2]] : null;
};

function plantList(p) {
  if (Array.isArray(p)) return p;
  if (!p?.data) return [];
  const out = [];
  for (let i = 0; i + 7 < p.data.length; i += 8) {
    const d = (k) => p.data[i + k];
    out.push({
      kind: PK[d(5) | 0] || 'tree',
      position: [d(0), d(1), d(2)],
      height: d(3),
      radius: d(4),
      shed: d(6),
      exposure: d(7),
      ...(p.shedKind ? { shedKind: p.shedKind } : {}),
      ...(p.shedByTrain ? { shedByTrain: true } : {}),
    });
  }
  return out;
}

const TUNING = [
  'nu',
  'nv',
  'pins',
  'pinGrid',
  'freeCorner',
  'density',
  'bendLength',
  'flutter',
  'flow',
  'slack',
  'drag',
  'damping',
  'preroll',
  'friction',
  'substeps',
  'backGap',
  'push',
  'pushDir',
  'windScale',
  'flutterRate',
  'thickness',
  'tetherSlack',
  'gather',
  'squeeze',
  'pushLag',
  'pressDir',
  'ripple',
  'rippleHz',
  'rippleLength',
  'shear',
  'carry',
  'skin',
  'sweep',
  'sweepShape',
  'sweepGain',
];
/*                                                                                       */
function keepTuning(list, staged) {
  const c = list.find((c) => c?.name === 'canvas') || (list.length === 1 ? list[0] : null);
  if (!c || typeof c !== 'object' || c.ownTuning) return;
  c.name = 'canvas';
  for (const k of TUNING) if (staged[k] !== undefined) c[k] = clone(staged[k]);
}

/*                                                                                                */
export async function contribute(desc, fn, name, warn) {
  let work = clone(desc);
  for (const j of work.jets || []) if (j.anchor) j._at = j.position && [...j.position];
  const before = clone(desc.anchors || {});
  const staged =
    name === 'staging' ? null : clone(desc.cloth?.find?.((c) => c?.name === 'canvas' && c.pinGrid) || null);
  try {
    const r = await fn(work);
    if (r && typeof r === 'object')
      for (const k in r)
        if (r[k] !== undefined) work[k] = r[k];
        else if (r != null && r !== true && r !== false && typeof r !== 'object')
          throw new Error('returned ' + typeof r);
    work = clone(work); //
    if (!work.train || !Array.isArray(work.train.vehicles) || !work.train.vehicles.length)
      throw new Error('train.vehicles missing');
    if (!isVec(work.anchors?.stack)) work.anchors = { ...before, ...(work.anchors || {}) };
    work.anchors = { ...before, ...work.anchors };
    for (const k in work.anchors) if (Array.isArray(before[k]) && !isVec(work.anchors[k])) work.anchors[k] = before[k];
    for (const [a, b] of Object.entries(ALIAS)) {
      if (!same(before[a], work.anchors[a])) work.anchors[b] = [...work.anchors[a]];
      else if (!same(before[b], work.anchors[b])) work.anchors[a] = [...work.anchors[b]];
    }
    //
    for (const j of Array.isArray(work.jets) ? work.jets : []) {
      if (!j?.anchor || !j._at) continue;
      const t = j._at;
      delete j._at;
      if (!same(t, j.position)) {
        if (!j.offset && isVec(j.position) && same(before[j.anchor], work.anchors[j.anchor])) {
          work.anchors[j.anchor] = [...j.position];
          for (const k in ALIAS) if (ALIAS[k] === j.anchor) work.anchors[k] = [...j.position];
        }
        continue;
      }
      const p = anchorPos(work.anchors, j);
      if (p) j.position = p;
    }
    if (staged && Array.isArray(work.cloth)) keepTuning(work.cloth, staged);
    //
    if (isVec(work.anchors.flap) && work.anchors.flapCarrier == null) {
      const c = (Array.isArray(work.cloth) ? work.cloth : []).find((c) => c?.name === 'canvas');
      if (c?.carrier > 0) work.anchors.flapCarrier = c.carrier;
    }
    //
    if (!Array.isArray(work.plants)) work.plants = plantList(work.plants);
    return work;
  } catch (e) {
    warn(`contribution ${name} dropped: ${e?.message || e}`);
    return desc;
  }
}

const fixCurve = (c) => {
  if (typeof c === 'number') return Number.isFinite(c) ? c : 0;
  if (!Array.isArray(c)) return undefined;
  const k = c
    .filter((q) => isVec(q, 2))
    .map((q) => [q[0], q[1]])
    .sort((a, b) => a[0] - b[0]);
  return k.length ? k : undefined;
};
const solidOk = (s, nv) =>
  s &&
  ((isVec(s.a) && isVec(s.b) && Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1], s.a[2] - s.b[2]) > 1e-3) ||
    (isVec(s.center) && isVec(s.half))) &&
  !(s.carrier >= nv);

export function sanitize(env, base, desc, warn) {
  const d = desc;
  d.duration = env.duration;
  for (const k of LISTS) {
    if (k === 'plants') continue;
    if (!Array.isArray(d[k])) {
      if (d[k] != null) warn(`${k} is not a list; ignored`);
      d[k] = [];
    }
    d[k] = d[k].filter((o) => o && typeof o === 'object');
  }
  if (!d.ground?.grids?.length) d.ground = base.ground;
  if (!d.track?.points || d.track.points.length < 6) d.track = base.track;
  //
  d.seed = base.seed;
  d.wind = {
    ...base.wind,
    ...(d.wind?.shelter ? { shelter: d.wind.shelter } : {}),
    ...(d.wind?.plants ? { plants: d.wind.plants } : {}),
  };
  //
  const T = d.train,
    B = base.train;
  for (const k of ['s0', 'speed', 'preroll']) if (T[k] == null) T[k] = B[k];
  T.preroll = clamp(num(T.preroll, 30), 1, 60);
  T.vehicles = T.vehicles.slice(0, 60).map((v, i) => {
    v = { ...(v || {}) };
    const b = B.vehicles[i];
    if (!(v.length > 2 && v.length < 60)) {
      v.length = b?.length ?? 13;
      warn(`vehicle ${i}: bad length`);
    }
    v.look ??= b?.look ?? v.kind;
    v.kind ??= b?.kind ?? 'boxcar';
    v.height = clamp(num(v.height, b?.height ?? 4), 1, 8);
    v.width = clamp(num(v.width, 3), 1, 6);
    if (!(v.mass > 500)) v.mass = b?.mass ?? 40000;
    if (v.supports && !(isVec(v.supports, 2) && v.supports[1] - v.supports[0] > 0.5)) {
      delete v.supports;
      warn(`vehicle ${i}: bad supports`);
    }
    if (v.axles) {
      v.axles = (Array.isArray(v.axles) ? v.axles : [])
        .filter((a) => a && Number.isFinite(a.station))
        .map((a) => ({
          ...a,
          radius: num(a.radius, 0.42),
          ...(a.share != null && !(a.share > 0) ? { share: 1 } : {}),
          ...(a.support != null ? { support: clamp(a.support | 0, 0, 1) } : {}),
        }));
      if (!v.axles.length) delete v.axles;
    }
    if (i === 0) {
      v.kind = 'loco';
      v.steam = { ...B.vehicles[0].steam, ...(v.steam || {}) };
      if (v.axles && !v.axles.some((a) => a.driven)) {
        v.axles = clone(B.vehicles[0].axles);
        warn('locomotive had no driven axles');
      }
    }
    return v;
  });
  //
  const v0 = T.vehicles[0],
    full = Math.max(...env.F.map((r) => r[3] || 0)) * 1e3;
  if (v0.axles && full > 0) {
    const sh = (a) => num(a.share, a.driven ? 1 : 0.55),
      tot = v0.axles.reduce((s, a) => s + sh(a), 0),
      frac = v0.axles.filter((a) => a.driven).reduce((s, a) => s + sh(a), 0) / tot;
    const need = (1.18 * full) / 9.81 / Math.max(0.2, frac);
    if (T.adhesion * v0.mass < need) T.adhesion = clamp(need / v0.mass, 0.3, 0.6);
  }
  v0.steam.maxEffort = Math.max(num(v0.steam.maxEffort, 0), 1.08 * full);
  v0.steam.power = Math.max(num(v0.steam.power, 0), B.vehicles[0].steam.power);
  const nv = T.vehicles.length;
  //
  if (d.trestle) {
    const tr = d.trestle;
    let b = (Array.isArray(tr.bents) ? tr.bents : [])
      .map((q, i) => ({ q, sp: tr.spans?.[i] || {} }))
      .filter((x) => Number.isFinite(x.q?.s))
      .sort((x, y) => x.q.s - y.q.s);
    const k = [];
    for (const x of b) {
      if (k.length && x.q.s - k.at(-1).q.s < 0.6) {
        if (x.sp.kind === 'truss') k[k.length - 1] = x;
        continue;
      }
      k.push(x);
    }
    if (k.length >= 2) {
      tr.bents = k.map((x) => ({
        ...x.q,
        height: clamp(num(x.q.height, 0), 0, 120),
        stiffness: Math.max(0.05, num(x.q.stiffness, 1)),
      }));
      tr.spans = k.slice(0, -1).map((x) => x.sp);
      //
      if (!trussSpans(tr).length && env.spans.length) {
        k.slice(0, -1).forEach((x, i) => {
          const l = k[i + 1].q.s - x.q.s;
          if (l > 12) tr.spans[i] = { kind: 'truss', depth: env.spans[0].depth, deflection: l / 1867 };
        });
        warn('trestle spans did not match bents; truss inferred');
      }
      tr.spans.forEach((sp, i) => {
        if (sp.kind === 'truss' && !(sp.deflection > 0)) sp.deflection = (tr.bents[i + 1].s - tr.bents[i].s) / 1867;
      });
    } else {
      d.trestle = { ...clone(base.trestle), ...tr, bents: clone(base.trestle.bents), spans: clone(base.trestle.spans) };
      warn('trestle had too few bents; default used');
    }
  }
  d.solids = d.solids.filter((s) => solidOk(s, nv)).slice(0, 600);
  const used = new Set();
  d.jets = d.jets
    .filter((j) => j.position == null || isVec(j.position))
    .slice(0, 24)
    .map((j, i) => {
      j.carrier = Number.isInteger(j.carrier) ? Math.min(j.carrier, nv - 1) : (j.carrier ?? 0) < 0 ? -1 : 0;
      j.kind = j.kind === 'stack' ? 'stack' : 'cock';
      j.direction = isVec(j.direction) && Math.hypot(...j.direction) > 1e-6 ? j.direction : [0, 1, 0];
      j.position ??= [-3, 0.3, 1.07];
      j.open = fixCurve(j.open) ?? 1;
      j.steam = clamp(num(j.steam, 20), 0, 120);
      delete j._at;
      let n = j.name || `${j.kind}${i}`;
      while (used.has(n)) n += '_';
      used.add(n);
      j.name = n;
      return j;
    });
  let verts = 0;
  d.cloth = d.cloth
    .filter(
      (c) =>
        isVec(c.origin) &&
        isVec(c.u) &&
        isVec(c.v) &&
        Math.hypot(...c.u) > 0.05 &&
        Math.hypot(...c.v) > 0.05 &&
        !(c.carrier >= nv),
    )
    .map((c, i) => {
      c.name ??= 'cloth' + i;
      c.nu = clamp(Math.round(num(c.nu, 12)), 2, 40);
      c.nv = clamp(Math.round(num(c.nv, 10)), 2, 40);
      c.substeps = clamp(num(c.substeps, 8), 2, 12);
      c.preroll = clamp(num(c.preroll, 4), 0, 8);
      c.pinGrid = [c.nu, c.nv];
      if (c.colliders)
        c.colliders = (Array.isArray(c.colliders) ? c.colliders : []).filter((s) => solidOk(s, nv)).slice(0, 64);
      for (const k of ['push', 'ripple']) if (c[k] != null) c[k] = fixCurve(c[k]) ?? 0;
      return c;
    })
    .filter((c) => (verts += c.nu * c.nv) <= 3000);
  //
  d.plants = plantList(d.plants)
    .slice(0, d.maxPlants ?? 4000)
    .map((p) =>
      p && isVec(p.position)
        ? { ...p, height: clamp(num(p.height, 10), 0.1, 80), shed: clamp(num(p.shed, 0), 0, 20) }
        : { kind: 'grass', position: [0, -5000, 0], height: 0.5, exposure: 0 },
    );
  //
  let rel = d.trestle && !d.staging?.dust?.off ? releases(env, d) : [];
  if (rel.length && env.finish) {
    try {
      const w = clone(rel),
        r = env.finish(w, d, env),
        list = Array.isArray(r) ? r : w;
      rel = list
        .filter((q) => q && Number.isFinite(q.t))
        .map((q) => {
          const o = { length: q.dur ?? 0.8, life: 2.5, strength: num(q.amount, 1), where: 'bent', ...q };
          if (!isVec(o.position) || o.moved) o.position = env.at(o.s, num(o.lat, 1.8), -num(o.drop, 1));
          delete o.moved;
          return o;
        })
        .filter((q) => isVec(q.position));
    } catch (e) {
      warn('staging finish dropped: ' + e.message);
    }
  }
  d.releases = Array.isArray(d.extraReleases)
    ? [...rel, ...d.extraReleases.filter((r) => isVec(r?.position) && Number.isFinite(r.t))]
    : rel;
  d.releases = d.releases.map((r, i) => ({
    name: 'release' + i,
    where: 'bent',
    length: r.dur ?? 0.8,
    life: 2.5,
    strength: num(r.amount, 1),
    kind: 'dust',
    extent: r.where === 'chord' ? [1.0, 0.15, 0.5] : [0.35, 0.1, 0.35],
    ...r,
    pos: r.position,
  }));
  for (const r of d.releases) {
    r.dur = r.length;
    r.amount = r.strength;
    if (r.span > 0) r.span = clamp(r.span, 0.1, 20);
    else delete r.span;
  }
  d.shed = [...d.shed.filter((x) => !x.auto), ...dustSheds(env, d, rel)];
  d.shed = d.shed
    .filter((s) => isVec(s.position))
    .slice(0, 400)
    .map((s) => {
      if (!Number.isFinite(s.s)) s.s = env.project(s.position[0], s.position[2]).s;
      s.count = clamp(num(s.count, 20), 0, 2000);
      return s;
    });
  d.bursts = d.bursts.filter((s) => isVec(s.position)).slice(0, 400);
  let cnt = 0;
  for (const s of [...d.litter, ...d.shed, ...d.bursts]) {
    s.count = clamp(num(s.count, 20), 0, Math.max(0, 6000 - cnt));
    cnt += s.count;
  }
  d.maxParticles = clamp(num(d.maxParticles, 8000), 0, 12000);
  return d;
}
