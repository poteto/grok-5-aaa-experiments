import { G, clamp, mul, madd, len, norm, rng, dot, sub, fin } from '../solver/common.js';
import { rigidWorld, track } from '../solver/rigid.js';
import { cachedGround, collide } from '../solver/collide.js';
import { makeShape, adoptShape } from './shapes.js';
import { addEjecta, crumble, viewAt } from './ejecta.js';
import { makeSpray } from './spray.js';
import { addCascade, shedTrails } from './cascade.js';

export const KINDS = { stone: 0, cinder: 1, grit: 2, bomb: 3, clinker: 4, spatter: 5, rockfall: 6 };
const DENS = { stone: 2300, cinder: 1100, grit: 1200, bomb: 1500, clinker: 1500, spatter: 1800, rockfall: 2500 };

export function makeLibrary() {
  const L = [],
    by = {};
  const addK = (k, kind, n, lod) => {
    by[k] = [];
    for (let i = 0; i < n; i++) {
      by[k].push(L.length);
      L.push(makeShape(kind, i + 11 * L.length + 1, lod));
    }
  };
  addK('stone', 'stone', 5, [2, 1]);
  addK('cinder', 'cinder', 3, [1, 1]);
  addK('grit', 'cinder', 2, [0, 0]);
  addK('bomb', 'bomb', 3, [1, 1]);
  addK('clinker', 'clinker', 3, [1, 1]);
  by.spatter = by.bomb;
  by.rockfall = by.stone;
  return { L, by };
}

export const DEBRIS_SCALE = { scale: 1.8, size: 0.8, more: 0.3 };
const FS = Math.sqrt(DEBRIS_SCALE.scale);
function slowWorld(o) {
  const out = (t) => (t === null || t < -1e8 ? t : t * FS),
    hit = o.onImpact;
  const w = rigidWorld({
    ...o,
    onImpact: hit && ((e) => hit({ ...e, t: e.t * FS, body: { ...e.body, t0: out(e.body.t0) } })),
  });
  const add = w.addBody,
    bake = w.bake;
  w.slow = true;
  w.later = [];
  w.addBody = (d) => add(d.t0 > -1e8 ? { ...d, t0: d.t0 / FS } : d);
  w.bake = ({ start, end, hz }) => {
    for (const f of w.later) f();
    w.later.length = 0;
    const tr = bake({ start: start / FS, end: end / FS, hz: hz * FS });
    for (const b of w.bodies) b.t0 = out(b.t0);
    return track(
      start,
      hz,
      tr.list.map((B) => ({
        ...B,
        t0: out(B.t0),
        gone: out(B.gone),
        landed: out(B.landed),
        spans: B.spans.map((s) => ({ ...s, t0: s.t0 * FS })),
      })),
    );
  };
  return w;
}
const randQ = (R) => {
  const u = R(),
    a = R() * 6.2832,
    b = R() * 6.2832,
    s = Math.sqrt(1 - u),
    t = Math.sqrt(u);
  return [s * Math.sin(a), s * Math.cos(a), t * Math.sin(b), t * Math.cos(b)];
};
const yawQ = (R) => {
  const a = R() * 6.2832,
    q = [(R() - 0.5) * 0.3, Math.sin(a / 2), (R() - 0.5) * 0.3, Math.cos(a / 2)],
    l = Math.hypot(...q);
  return q.map((v) => v / l);
};
const disc = (R, r) => {
  const a = R() * 6.2832,
    d = r * Math.sqrt(R());
  return [Math.cos(a) * d, Math.sin(a) * d];
};
const jit = (R, s) => [(R() - 0.5) * 2 * s, (R() - 0.5) * 2 * s, (R() - 0.5) * 2 * s];
const downhill = (g, x, z, e = 1.5) => {
  const dx = g(x - e, z) - g(x + e, z),
    dz = g(x, z - e) - g(x, z + e),
    l = Math.hypot(dx, dz) || 1;
  return [dx / l, dz / l, l / (2 * e)];
};

function extBody(e, d, R) {
  return {
    name: e.name || 'extra',
    position: [...d.position],
    velocity: d.velocity ? [...d.velocity] : [0, 0, 0],
    spin: d.spin ? [...d.spin] : [0, 0, 0],
    radius: clamp(d.radius || 0.3, 0.02, 20),
    ...(d.density > 0 && { density: d.density }),
    t0: d.t0 ?? -1e9,
    temperature: d.temperature || 0,
    liquid: d.liquid || 0,
    quat: randQ(R),
    cool: 6 + 20 * (d.radius || 0.3),
  };
}

export const tempAt = (it, t) => {
  const u = it.b.user;
  if (!(u.temp > 0)) return 0;
  const age = Math.max(0, t - it.t0),
    drop = 100 * Math.pow(age * (10 / u.cool), 0.35);
  const T = 320 + (u.temp - 320) * Math.exp(-drop / (u.temp - 320));
  return it.held ? Math.min(T, u.temp - 150 * (1 - clamp(t - it.t0 + 0.5))) : T;
};

export function simulateDebris({
  W,
  E = {},
  I,
  film,
  world,
  surface,
  wind,
  bed,
  cfg = {},
  extra = [],
  lib = makeLibrary(),
  seed = 1,
  tail,
  kinematic = [],
  impact = 1,
}) {
  let R = rng(seed * 7 + 5);
  const duration = I.duration,
    events = [],
    groups = [],
    timing = {};
  let spray = null;
  const pick = (k) => {
    const a = lib.by[k] || lib.by.stone;
    return a[Math.floor(R() * a.length)];
  };
  const air = [0, 0, 0, 0],
    P = I.perch,
    [px, py, pz] = P.position;
  const loc = (f, r) => [px + P.forward[0] * f + P.right[0] * r, pz + P.forward[2] * f + P.right[2] * r];
  const R2 = rng(seed * 31 + 17);
  const body = (w, kind, d) => {
    const sh = d.shape ?? pick(kind),
      cut =
        w.slow && d.t0 > -1e8 && !d.crumb
          ? DEBRIS_SCALE.size * (0.7 + 0.6 * R2() ** 2.5)
          : w.slow && !(d.t0 > -1e8)
            ? 0.6
            : 1;
    const mk = (q, s) =>
      w.addBody({
        hull: lib.L[s].hull,
        density: DENS[kind],
        ...q,
        ...(cut < 1 && { radius: q.radius * cut, drag: (q.drag ?? 1) * cut }),
        shape: 'rock',
      });
    const lite = cut < 1 && d.radius * cut < 0.16 && kind !== 'grit',
      b = mk(d, sh);
    b.user = {
      kind,
      adopted: !!d.adopted,
      shape: sh,
      temp: d.temperature || 0,
      cool: d.cool || 10,
      seed: R(),
      name: d.name,
      drawn: d.drawn !== false,
      far: !!d.far,
    };
    if (lite) b.user.shape = lib.by.grit[sh % 2];
    if (cut < 1 && d.t0 > -1e8 && R2() < DEBRIS_SCALE.more)
      w.later.push(() => {
        const a = lib.by.grit,
          s2 = a[Math.floor(R2() * a.length)],
          v = d.velocity || [0, 0, 0],
          sp = len(v),
          j = jit(R2, 0.12 * sp + 0.3),
          k = 0.85 + 0.25 * R2(),
          o = jit(R2, 0.25);
        const c = mk(
          {
            ...d,
            position: [d.position[0] + o[0], d.position[1] + Math.abs(o[1]) * 0.3, d.position[2] + o[2]],
            velocity: [v[0] * k + j[0], Math.max(0.2, v[1] * k + j[1]), v[2] * k + j[2]],
            spin: jit(R2, 12),
            radius: d.radius * (0.7 + 0.4 * R2()),
            t0: d.t0 + R2() * 0.08,
            quat: randQ(R2),
          },
          s2,
        );
        c.user = { ...b.user, shape: s2, seed: R2(), crumbles: false, reports: 1 };
      });
    return b;
  };
  const ext = (w, e, far) => {
    for (const d of e.bodies)
      body(w, KINDS[e.kind] !== undefined ? e.kind : 'stone', { ...extBody(e, d, R), drawn: e.draw !== false, far });
  };
  const collector = (minE, limit) => {
    const list = [];
    return {
      onImpact(e) {
        const u = e.body.user;
        if (
          u.kind === 'grit' ||
          ((u.thrown || u.edge) && (e.position[1] < I.perch.position[1] - 12 || e.t - (u.cause ?? e.body.t0) > 3)) ||
          e.energy < minE ||
          e.t < 0 ||
          e.t > duration
        )
          return;
        if (u.thrown || u.edge) {
          if (u.reports > 0) return;
          u.reports = 1;
          e = {
            ...e,
            energy: Math.min(e.energy, 15000),
            impulse: e.energy > 15000 ? e.impulse * Math.sqrt(15000 / e.energy) : e.impulse,
          };
        }
        list.push({
          t: e.t,
          kind: u.kind === 'cinder' ? 'stone' : u.kind,
          position: e.position,
          normal: e.normal,
          velocity: mul(e.normal, -e.speed),
          impulse: mul(e.normal, -e.impulse),
          mass: e.body.mass,
          energy: e.energy,
          radius: clamp(e.body.radius * 2.5 + Math.cbrt(e.energy) * 0.03, 0.3, 12),
          ...(e.body.user.temp > 0 && {
            temperature: Math.round(tempAt({ b: e.body, t0: e.body.user.since ?? Math.max(0, e.body.t0) }, e.t)),
          }),
          surface: e.surface,
          source: u.name,
        });
      },
      done() {
        list.sort((a, b) => b.energy - a.energy);
        events.push(...list.slice(0, limit));
      },
    };
  };
  const collect = (w, tr) => {
    const m = new Map();
    w.bodies.forEach((b, i) => {
      if (!m.has(b.user.name)) m.set(b.user.name, []);
      m.get(b.user.name).push({
        b,
        tr,
        i,
        t0: b.user.since ?? (b.t0 < -1e8 ? 0 : b.t0),
        held: b.user.since !== undefined,
      });
    });
    for (const [name, items] of m) {
      const old = groups.find((g) => g.name === name);
      if (old) {
        old.items.push(...items);
        continue;
      }
      groups.push({
        name,
        kind: name === 'eruption' ? 'bomb' : items[0].b.user.kind,
        items,
        drawn: items[0].b.user.drawn,
      });
    }
  };
  const extraNear = (e) =>
    I.TD != null && bed && e.bodies.every((d) => Math.hypot(d.position[0] - px, d.position[2] - pz) < 60);
  let tm = performance.now();
  if (I.TD != null && bed) {
    const col = collector(20, 150),
      strikes = I.strikes.filter((s) => !s.gentle),
      gnd = (x, z) => world.base(x, z);
    const landing = I.strikes.filter((s) => s.kind === 'contact');
    const nearPad = (x, z, m) =>
      landing.some((s) => Math.hypot(s.position[0] - x, s.position[2] - z) < I.pads[s.pad].halfLength + m);
    const w = rigidWorld({ world, surface, wind: windNear, onImpact: col.onImpact, dt: 1 / 60, start: 0 });
    const gw = slowWorld({ world, surface, wind: windNear, dt: 1 / 60, start: 0, interactions: false });
    const gwBank = slowWorld({ world, surface, dt: 1 / 60, start: 0, interactions: false });
    const strong = impact > 1.05,
      heavy = slowWorld({ world, surface, onImpact: col.onImpact, dt: 1 / 60, start: 0, interactions: false });
    const GN = 16,
      GS = 64,
      grid = new Float32Array(GN * GN * 3),
      gH = new Float32Array(GN * GN);
    let wActive = false;
    const hasWash = wind.washes.filter((q) => q.hit && Math.hypot(q.hit[0] - px, q.hit[2] - pz) < 45);
    for (let j = 0; j < GN; j++)
      for (let i = 0; i < GN; i++)
        gH[j * GN + i] = gnd(px + ((i + 0.5) / GN - 0.5) * GS, pz + ((j + 0.5) / GN - 0.5) * GS);
    function windNear(x, y, z, t, o) {
      o[0] = wind.dir[0] * 2.5;
      o[1] = 0;
      o[2] = wind.dir[1] * 2.5;
      if (!wActive) return o;
      const i = Math.floor(((x - px) / GS + 0.5) * GN),
        j = Math.floor(((z - pz) / GS + 0.5) * GN);
      if (i < 0 || j < 0 || i >= GN || j >= GN) return o;
      const c = j * GN + i,
        k = c * 3,
        h = y - gH[c],
        f = clamp(1 - (h - 3) / 8),
        hs = Math.sqrt(grid[k] ** 2 + grid[k + 2] ** 2);
      o[0] += grid[k] * f;
      o[2] += grid[k + 2] * f;
      o[1] += (Math.max(0, grid[k + 1]) + 0.2 * hs * clamp(1 - h / 1.5)) * f;
      return o;
    }
    const sm = E.world?.stoneMeshes || W.stoneMeshes || [],
      adopt = new Map();
    let nWorld = 0;
    const wStones = [];
    if (cfg.stones !== false)
      for (const s of (W.looseStones || []).slice(0, 100)) {
        if (!s?.position) continue;
        if (!fin(s.position)) continue;
        let m =
          s.mesh && typeof s.mesh === 'object'
            ? s.mesh
            : Array.isArray(sm)
              ? typeof s.mesh === 'string'
                ? sm.find((q) => q?.name === s.mesh)
                : sm[s.mesh ?? 0]
              : sm[s.mesh ?? 0];
        let sh;
        const r = s.radius || 0.3;
        const key = m;
        if (Array.isArray(m)) m = { lods: m };
        if (
          key &&
          (adopt.has(key) || adopt.size < 16) &&
          (m.positions?.length >= 9 || m.lods?.[0]?.positions?.length >= 9)
        ) {
          if (!adopt.has(key)) {
            adopt.set(key, lib.L.length);
            lib.L.push(adoptShape(m));
          }
          sh = adopt.get(key);
        }
        const kind = /scoria|cinder|clinker/.test(s.cls || '') ? 'cinder' : 'stone',
          p = s.position;
        const wb = body(w, kind, {
          name: 'stones',
          adopted: true,
          shape: sh,
          position: [p[0], gnd(p[0], p[2]) + r * 0.8, p[2]],
          radius: r,
          quat: s.quat?.length === 4 ? [...s.quat] : yawQ(R),
          density: kind === 'stone' ? 1900 : 1000,
        });
        nWorld++;
        wStones.push(wb);
      }
    const place = (kind, x, z, r) => {
      if (surface(x, z).absorb) return null;
      return body(w, kind, {
        name: kind === 'stone' ? 'stones' : 'cinders',
        position: [x, gnd(x, z) + r * 0.8, z],
        radius: r,
        quat: yawQ(R),
        density: kind === 'stone' ? 1900 : 900,
        drag: 1.4,
        embed: 0.12 + 0.3 * R(),
      });
    };
    const shaken = [];
    if (cfg.cinders !== false) {
      const gauss = () => (R() + R() + R() - 1.5) * 1.15;
      const lodging = [];
      for (let c = 0; c < 80 && lodging.length < 13; c++) {
        const [f, r] = disc(R, 11.5),
          [cx, cz] = loc(f - 3, r);
        if (bed.cover(cx, cz) < 0.02 && R() < 0.7) continue;
        if (nearPad(cx, cz, 1.6) || lodging.some((q) => Math.hypot(q[0] - cx, q[1] - cz) < 3.2)) continue;
        lodging.push([cx, cz]);
        let dn = downhill(gnd, cx, cz, 2);
        if (dn[2] < 0.08) {
          const a = R() * 6.283;
          dn = [Math.cos(a), Math.sin(a), 0];
        }
        const weight = R(),
          big = 0.15 + 0.3 * weight ** 1.5;
        if (!(nWorld && R() < 0.6)) place('stone', cx, cz, big);
        if (R() < 0.35) place('stone', cx - dn[1] * big * 1.8, cz + dn[0] * big * 1.8, big * (0.5 + 0.3 * R()));
        const n = 6 + Math.floor(weight * 18 + R() * 6),
          len_ = 0.5 + 1.6 * weight;
        for (let i = 0; i < n; i++) {
          const u = gauss() * len_ - 0.3 * len_,
            v = gauss() * (0.35 + 0.5 * weight),
            x = cx + dn[0] * u - dn[1] * v,
            z = cz + dn[1] * u + dn[0] * v;
          if (Math.abs(gnd(x, z) - gnd(cx, cz)) > 1.5) continue;
          const mid = R() < 0.05;
          place(mid ? 'stone' : 'cinder', x, z, mid ? 0.1 + 0.12 * R() : 0.045 + 0.12 * R() ** 2.2);
        }
      }
      for (let c = 0; c < 50; c++) {
        const [f, r] = disc(R, 14),
          [x, z] = loc(f - 3, r);
        if (bed.cover(x, z) > 0.03 && !nearPad(x, z, 0.5))
          place(c % 12 ? 'cinder' : 'stone', x, z, c % 12 ? 0.05 + 0.08 * R() : 0.12 + 0.15 * R());
      }
      for (const s of landing) {
        const pad = I.pads[s.pad];
        if (bed.cover(s.position[0], s.position[2]) < 0.04) continue;
        const base = Math.atan2(P.forward[2], P.forward[0]),
          arcs = [base + (R() - 0.5) * 0.8, base + 1.4 + (R() - 0.5) * 0.8, base - 1.4 + (R() - 0.5) * 0.8];
        for (let i = 0; i < 20; i++) {
          const a = i % 5 === 4 ? R() * 6.283 : arcs[i % 3] + gauss() * 0.35,
            ca = Math.cos(a),
            sa = Math.sin(a),
            on = Math.abs(Math.cos(a - base));
          const edge_ = 1 / Math.hypot(on / (pad.halfLength * 1.1), Math.sin(a - base) / (pad.halfWidth * 1.05)),
            r0 = edge_ * (0.65 + 0.3 * R()),
            go = edge_ - r0 + 0.35 + 1.1 * R() ** 2;
          const x = s.position[0] + ca * r0,
            z = s.position[2] + sa * r0,
            bigp = i < 1 && R() < 0.5,
            r = bigp ? 0.09 + 0.06 * R() : 0.04 + 0.065 * R() ** 2;
          const v = Math.sqrt(2 * 0.75 * G * go) * (bigp ? 1.3 : 1);
          body(bigp ? w : gwBank, bigp ? 'stone' : 'cinder', {
            name: bigp ? 'stones' : 'cinders',
            simple: !bigp,
            noKin: true,
            position: [x, gnd(x, z) + r * 0.7, z],
            velocity: [ca * v, bigp ? 1.2 : 0.7 + 0.8 * R(), sa * v],
            spin: jit(R, 6),
            radius: r,
            t0: s.t + 0.02 + R() * 0.15,
            quat: randQ(R),
            density: bigp ? 1900 : 1100,
          });
        }
        for (let i = 0; i < 16; i++) {
          const a = i % 4 ? arcs[(i + 1) % 3] + gauss() * 0.6 : R() * 6.283,
            d = pad.halfLength * (1.3 + 2.0 * R() ** 1.3),
            big = R() < 0.06;
          place(
            big ? 'stone' : 'cinder',
            s.position[0] + Math.cos(a) * d,
            s.position[2] + Math.sin(a) * d,
            big ? 0.1 + 0.1 * R() : 0.045 + 0.08 * R() ** 2,
          );
        }
      }
      for (const s of strikes) {
        if (s.kind !== 'release' || bed.cover(s.position[0], s.position[2]) < 0.04) continue;
        const pad = I.pads[s.pad],
          hd = Math.atan2(-P.forward[2], -P.forward[0]),
          rays = [-0.4, 0, 0.4].map((o) => hd + o + (R() - 0.5) * 0.3);
        for (let i = 0; i < 27; i++) {
          const a = rays[i % 3] + gauss() * 0.12,
            ca = Math.cos(a),
            sa = Math.sin(a),
            v = 2 + 4.5 * R() ** 1.5,
            r = 0.04 + 0.08 * R() ** 2,
            x = s.position[0] + ca * pad.halfWidth * 0.8,
            z = s.position[2] + sa * pad.halfWidth * 0.8;
          body(gwBank, 'cinder', {
            name: 'cinders',
            simple: true,
            noKin: true,
            position: [x, gnd(x, z) + 0.1, z],
            velocity: [ca * v, 1 + 1.8 * R(), sa * v],
            spin: jit(R, 12),
            radius: r,
            t0: Math.max(0.01, s.t - (strong ? 0 : 0.25) + R() * 0.25),
            quat: randQ(R),
            density: 1100,
          });
        }
      }
      const lips = [];
      for (let k = 0; k < 48; k++) {
        const a = (k / 48) * 6.283;
        for (let d = 5; d < 26; d += 0.5) {
          const x = px + Math.cos(a) * d,
            z = pz + Math.sin(a) * d,
            y = gnd(x, z);
          if (y - py < -6 || y - py > 6) break;
          if (y - gnd(x + Math.cos(a) * 4, z + Math.sin(a) * 4) > 2.0) {
            lips.push({ x, z, a, d });
            break;
          }
        }
      }
      lips.sort((a, b) => a.d - b.d);
      const chosen = [];
      for (const l of lips)
        if (chosen.length < (strong ? 0 : 6) && chosen.every((c) => Math.hypot(c.x - l.x, c.z - l.z) > 5))
          chosen.push(l);
      for (const B of wStones) {
        const l = lips.find((q) => Math.hypot(q.x - B.p[0], q.z - B.p[2]) < 3);
        if (!l || !strikes.length || B.id % 3 === 0) continue;
        const cand = strikes.filter((q) => (q.kind === 'release') === B.id % 4 < 2),
          set = cand.length ? cand : strikes;
        const s = set.reduce((a, b) =>
            Math.hypot(a.position[0] - l.x, a.position[2] - l.z) < Math.hypot(b.position[0] - l.x, b.position[2] - l.z)
              ? a
              : b,
          ),
          gap = Math.hypot(l.x - B.p[0], l.z - B.p[2]),
          v = 1.5 + 0.7 * gap;
        shaken.push({ B, t: s.t + 0.1 + R() * 0.5, v: [Math.cos(l.a) * v, 1.2, Math.sin(l.a) * v] });
      }
      chosen.forEach((l, ci) => {
        const trig = strikes.filter((s) => (s.kind === 'release') === (ci % 2 === 1));
        if (!trig.length) return;
        const s = trig.reduce((a, b) =>
          Math.hypot(a.position[0] - l.x, a.position[2] - l.z) < Math.hypot(b.position[0] - l.x, b.position[2] - l.z)
            ? a
            : b,
        );
        const n = 5 + Math.floor(R() * 7),
          tt = s.t + 0.1 + l.d / 150 + R() * 0.4;
        let mass = 0,
          dn = [0, 0];
        for (let i = 0; i < n; i++) {
          const [a, b] = disc(R, 1.8),
            x = l.x + a + Math.cos(l.a) * 1.2,
            z = l.z + b + Math.sin(l.a) * 1.2;
          const B = place(i < 2 ? 'stone' : 'cinder', x, z, i < 2 ? 0.2 + 0.25 * R() : 0.07 + 0.12 * R());
          if (!B) continue;
          dn = downhill(gnd, x, z, 2.5);
          const v = 0.8 + 1.2 * R();
          mass += B.mass;
          shaken.push({ B, t: tt + R() * 0.8, v: [dn[0] * v, 0.5, dn[1] * v] });
        }
        if (mass > 0)
          events.push({
            t: tt,
            kind: 'slide',
            duration: 2.5,
            position: [l.x, gnd(l.x, l.z), l.z],
            normal: [0, 1, 0],
            velocity: [dn[0] * 2, -1, dn[1] * 2],
            impulse: [0, 0, 0],
            mass,
            energy: mass * G * 3,
            radius: 2.5,
            surface: surface(l.x, l.z).kind,
            source: 'stones',
          });
      });
    }
    const freed = [];
    const ts = performance.now(),
      v3 = strong && cfg.spray !== false;
    const SG =
      v3 && cfg.grit !== false
        ? makeSpray({
            I,
            gnd,
            cover: bed.cover,
            wind,
            tail,
            seed,
            gain: cfg.sprayGain ?? 1,
            grow: E.creature?.grow || 1,
            viewAt: (t) => viewAt(film, t, gnd),
          })
        : null;
    timing.spray = performance.now() - ts;
    if (strong && (cfg.cinders !== false || cfg.grit !== false))
      addEjecta({
        I,
        film,
        bed,
        gnd,
        heavy,
        light: gw,
        surface,
        events,
        shaken: freed,
        seed,
        gain: impact,
        tail,
        spray: SG,
        edgesToo: cfg.cinders !== false,
        jetsToo: cfg.grit !== false,
        body: (wd, kind, d) =>
          body(
            wd,
            kind,
            d.shape === undefined && kind === 'cinder' && d.radius > 0.2
              ? { ...d, shape: lib.by.clinker[Math.floor(R() * lib.by.clinker.length)] }
              : d,
          ),
      });
    const GK = Math.min(2.5, Math.max(1, E.creature?.grow || 1));
    if (SG && cfg.cinders !== false)
      addCascade({
        I,
        film,
        gnd,
        heavy,
        light: gw,
        surface,
        events,
        seed,
        grow: GK,
        spray: SG,
        body: (wd, kind, d) =>
          body(wd, kind, {
            ...d,
            crumb: true,
            shape:
              d.radius < 0.16
                ? lib.by.grit[Math.floor(R2() * 2)]
                : lib.by[kind][Math.floor(R2() * lib.by[kind].length)],
          }),
      });
    if (freed.length) {
      const keep = heavy.bodies.filter((b) => !b.alive).map((b) => [b, [...b.v], [...b.w]]);
      heavy.settle(1.2);
      for (const [b, v, w] of keep) {
        b.awake = true;
        b.v.set(v);
        b.w.set(w);
      }
      freed.forEach((c) => (c.B.frozen = true));
      freed.sort((a, b) => a.t - b.t);
    }
    let fi = 0;
    const cr = crumble(heavy, gnd, seed);
    heavy.onStep = (t) => {
      cr.step(t);
      cr.before();
      while (fi < freed.length && t * FS >= freed[fi].t) {
        const c = freed[fi++];
        c.B.frozen = false;
        heavy.wake(c.B, ...c.v, ...jit(R, c.w));
      }
    };
    w.settle(2.5);
    shaken.forEach((c) => (c.B.frozen = true));
    for (const e of extra) if (extraNear(e)) ext(w, e, false);
    if (cfg.grit !== false)
      for (const s of strikes) {
        const cov = bed.cover(s.position[0], s.position[2]);
        if (cov < 0.02) continue;
        const push = s.kind === 'release',
          pad = I.pads[s.pad],
          hd = norm([s.impulse[0], 0, s.impulse[2]], push ? mul(P.forward, -1) : P.forward);
        const sp = clamp(len(s.impulse) / s.mass, 3, 9),
          base = Math.atan2(hd[2], hd[0]),
          n = Math.round((push ? 90 : 55) * clamp(s.strength, 0.4, 1) * clamp(cov / 0.1, 0.3, 1));
        const jets = [0, 1, 2].map((k) => base + (push ? (k - 1) * 0.45 + (R() - 0.5) * 0.3 : (R() - 0.5) * 4));
        for (let i = 0; i < n; i++) {
          const a = (push || R() < 0.65 ? jets[i % 3] : R() * 6.283) + (R() + R() - 1) * 0.45,
            ca = Math.cos(a),
            sa = Math.sin(a),
            rr = pad.halfWidth * (0.7 + 0.5 * R());
          const x = s.position[0] + ca * rr,
            z = s.position[2] + sa * rr,
            v = sp * (push ? 0.5 + 1.2 * R() ** 1.6 : 0.45 + 1.0 * R() ** 1.6),
            el = (push ? 0.3 : 0.6) + 0.5 * R(),
            r = 0.035 + 0.065 * R() ** 2.5;
          body(gw, 'grit', {
            name: 'grit',
            simple: true,
            noKin: true,
            position: [x, gnd(x, z) + 0.1, z],
            velocity: [ca * v * Math.cos(el), v * Math.sin(el) + 0.6, sa * v * Math.cos(el)],
            spin: jit(R, 20),
            radius: r,
            t0: Math.max(0.01, s.t + (push && !strong ? -0.15 : 0) + R() * (push ? 0.2 : 0.07)),
            quat: randQ(R),
            drag: 0.8,
          });
        }
      }
    const fillWind = (t) => {
      wActive = hasWash.some((q) => t > q.t - 0.6 && t < q.t + q.delay + 3);
      if (wActive)
        for (let j = 0; j < GN; j++)
          for (let i = 0; i < GN; i++) {
            const c = j * GN + i;
            wind.wash(px + ((i + 0.5) / GN - 0.5) * GS, gH[c] + 0.5, pz + ((j + 0.5) / GN - 0.5) * GS, t, air);
            grid[c * 3] = air[0];
            grid[c * 3 + 1] = air[1];
            grid[c * 3 + 2] = air[2];
          }
    };
    const pending = strikes.slice(),
      tmp = [0, 0, 0];
    let tick = 0;
    shaken.sort((a, b) => a.t - b.t);
    w.onStep = (t, dt) => {
      while (pending.length && t >= pending[0].t - (pending[0].kind === 'release' && !strong ? 0.1 : 0)) {
        const s = pending.shift(),
          pad = I.pads[s.pad],
          push = s.kind === 'release',
          sp = clamp(len(s.impulse) / s.mass, 2.5, 9),
          hd = norm([s.impulse[0], 0, s.impulse[2]], P.forward);
        for (const b of w.bodies) {
          if (!b.alive || b.frozen || (b.t0 > -1e8 && b.noKin)) continue;
          const dx = b.p[0] - s.position[0],
            dz = b.p[2] - s.position[2],
            d = Math.hypot(dx, dz) + 0.01;
          if (d > 8 || Math.abs(b.p[1] - s.position[1]) > 4) continue;
          const ox = dx / d,
            oz = dz / d,
            gap = Math.max(0, d - pad.halfWidth),
            along = ox * hd[0] + oz * hd[2];
          const pk =
            sp *
            0.95 *
            (strong ? (push ? 1.05 : 1.15) : 1) *
            Math.exp(-gap / (strong ? (push ? 2 : 2.4) : 1.7)) *
            clamp(Math.pow(0.15 / b.eq, 0.5), 0.3, 1.4) *
            (0.6 + 0.8 * R());
          if (pk < 0.7) continue;
          if (!push)
            w.wake(
              b,
              ox * pk + hd[0] * pk * 0.4,
              pk * (v3 ? 0.5 : 0.9),
              oz * pk + hd[2] * pk * 0.4,
              ...jit(R, (pk / b.eq) * 0.4),
            );
          else {
            const k = pk * clamp(0.4 + along, 0.2, 1.3) * 1.3;
            if (k > 0.4)
              w.wake(b, (hd[0] + ox * 0.4) * k, k * 0.6, (hd[2] + oz * 0.4) * k, ...jit(R, (k / b.eq) * 0.4));
          }
        }
      }
      while (shaken.length && t >= shaken[0].t) {
        const c = shaken.shift();
        c.B.frozen = false;
        w.wake(c.B, ...c.v, ...jit(R, 3));
      }
      if (tick++ % 4 === 0) {
        fillWind(t);
        if (wActive)
          for (const b of w.bodies) {
            if (b.awake || b.dead || !b.alive || b.frozen || b.eq > 0.1) continue;
            windNear(b.p[0], b.p[1], b.p[2], t, tmp);
            if (b.drag * (tmp[0] ** 2 + tmp[2] ** 2) > (0.55 + 0.4 * b.user.seed) * G)
              w.wake(b, tmp[0] * 0.04, 0.5 + R() * 0.6, tmp[2] * 0.04);
          }
      }
    };
    w.addKinematic(
      (t) => {
        const caps = I.capsules(t).slice();
        if (tail) {
          const tj = tail.joints.at(t);
          for (let k = 0; k < 6; k++) {
            const i = (2 + k * 2) * 3;
            caps[k] = {
              a: [tj[i], tj[i + 1], tj[i + 2]],
              b: [tj[i + 6], tj[i + 7], tj[i + 8]],
              ra: I.tail.radii[2 + k * 2],
              rb: Math.max(0.1, I.tail.radii[4 + k * 2]),
            };
          }
        }
        for (const p of I.pads) {
          const o = p.track.at(t),
            l = p.halfLength * 0.4;
          caps.push({
            a: [o[0] - o[12] * l, o[1] + 0.25, o[2] - o[13] * l],
            b: [o[0] + o[12] * l, o[1] + 0.25, o[2] + o[13] * l],
            ra: p.halfWidth * 0.8,
            rb: p.halfWidth * 0.8,
          });
        }
        return I.hasLimbs ? caps : caps.slice(0, 6).concat(caps.slice(6 + I.pads.length));
      },
      { start: I.TD - (strong ? 0 : 0.25), end: I.TO + 1.0, hz: 20 },
    );
    for (const k of kinematic) w.addKinematic(k.sample, { start: k.start ?? 0, end: k.end ?? duration, hz: 20 });
    const first = Math.min(
      I.TD - 0.5,
      kinematic.length ? 0 : 1e9,
      ...hasWash.map((q) => q.t - 0.6),
      ...w.bodies.filter((b) => b.t0 > -1e8).map((b) => b.t0),
    );
    timing.settle = performance.now() - tm;
    tm = performance.now();
    if (w.bodies.length) collect(w, w.bake({ start: Math.max(0, first), end: duration, hz: 30 }));
    timing.near = performance.now() - tm;
    tm = performance.now();
    if (heavy.bodies.length) {
      const htr = heavy.bake({
        start: Math.max(0, Math.min(I.TD, ...strikes.map((s) => s.t)) - 0.1),
        end: duration,
        hz: 30,
      });
      collect(heavy, htr);
      for (const B of htr.list)
        if (B.t0 > -1e8 && B.landed === null && B.spans.length) B.gone = Math.min(B.gone, B.t0 + 4);
      if (SG)
        shedTrails({
          bodies: heavy.bodies,
          tr: htr,
          freed,
          spray: SG,
          gnd,
          floor: py - 26,
          stretch: FS,
          seed,
          grow: GK,
        });
    }
    for (const q of cr.out) {
      if (cfg.grit === false) break;
      body(gw, 'grit', {
        name: 'grit',
        simple: true,
        noKin: true,
        position: q.p,
        velocity: q.v,
        spin: jit(R, 15),
        radius: q.r,
        t0: q.t * FS,
        quat: randQ(R),
        density: 900,
        crumb: true,
      }).user.thrown = true;
    }
    if (gw.bodies.length) {
      let k = 0;
      gw.onStep = (t) => {
        if (k++ % 4 === 0) {
          fillWind(t * FS);
          if (strong)
            for (const b of gw.bodies)
              if (b.awake && b.user.thrown && b.p[1] < py - 26) {
                b.dead = true;
                b.awake = false;
              }
        }
      };
      collect(
        gw,
        gw.bake({
          start: Math.max(0, gw.bodies.reduce((m, b) => Math.min(m, b.t0), 1e9) - 0.05),
          end: duration,
          hz: 30,
        }),
      );
    }
    if (gwBank.bodies.length)
      collect(gwBank, gwBank.bake({ start: Math.max(0, I.TD - 0.05), end: Math.min(duration, I.TO + 3 * FS), hz: 30 }));
    if (SG) {
      const tq = performance.now();
      spray = SG.done();
      timing.spray += performance.now() - tq;
    }
    col.done();
    timing.grit = performance.now() - tm;
  }
  tm = performance.now();
  R = rng(seed * 13 + 1);
  const far = cachedGround((x, z) => world.base(x, z), 2, 16),
    cw = collide({ ground: far });
  const col = collector(20000, 200);
  const amb = [wind.dir[0] * wind.speed, 0, wind.dir[1] * wind.speed];
  const fw = rigidWorld({
    world: cw,
    surface,
    wind: (x, y, z, t, o) => {
      o[0] = amb[0];
      o[1] = 0;
      o[2] = amb[2];
    },
    onImpact: col.onImpact,
    dt: 1 / 30,
    start: -10,
    interactions: false,
  });
  const V = W.vent,
    held = [];
  const hold = (b, t, v) => {
    fw.sleep(b);
    b.frozen = true;
    b.user.since = t;
    held.push({ b, t, v });
  };
  if (cfg.eruption !== false && V) {
    const vr = clamp(W.ventRadius || 25, 8, 50),
      inten = (t) => {
        const f = E.fx?.fountain;
        const v = typeof f === 'function' ? f.call(E.fx, clamp(t, 0, duration)) : 1;
        return Number.isFinite(v) ? clamp(v, 0.4, 1.8) : 1;
      };
    let t = -10;
    while (t < duration && fw.bodies.length < 260) {
      const strength = (0.5 + R()) * inten(t),
        n = Math.round(3 + 10 * R() ** 2 * strength),
        lean = R() * 6.283,
        leanK = R() * 0.35;
      for (let i = 0; i < n; i++) {
        const r = 0.35 + 0.9 * R() ** 2.6,
          [ox, oz] = disc(R, vr * 0.5),
          a = R() * 6.283;
        const soft = R() < 0.25,
          apex = (25 + 85 * R()) * clamp(strength, 0.7, 1.3),
          vy = Math.sqrt(2 * G * apex) * (1 - 0.12 * r),
          th = 0.06 + 0.36 * R() ** 0.8;
        const hx = Math.cos(a) * Math.tan(th) + Math.cos(lean) * leanK,
          hz = Math.sin(a) * Math.tan(th) + Math.sin(lean) * leanK;
        const x = V[0] + ox,
          z = V[2] + oz;
        body(fw, soft ? 'spatter' : 'bomb', {
          name: 'eruption',
          far: true,
          simple: true,
          position: [x, Math.max(V[1], far(x, z)) + 2, z],
          velocity: [hx * vy * (1.0 + 0.6 * R()), vy, hz * vy],
          spin: jit(R, 4),
          radius: r,
          t0: t + R() * 0.6,
          quat: randQ(R),
          temperature: 1300 + 80 * R(),
          cool: (soft ? 14 : 4) + 6 * r,
          liquid: soft ? 0.9 : 0.1,
          restitution: 0.25,
          drag: 1.0,
        });
      }
      t += 0.5 + 3.2 * -Math.log(1 - R() * 0.95) * 0.6;
    }
  }
  const cams = [];
  if (film?.camera)
    for (let t = 0.5; t < duration; t += 1) {
      try {
        const c = film.camera(t);
        if (c?.position && c.target)
          cams.push({
            t,
            p: [...c.position],
            d: norm(sub(c.target, c.position)),
            cos: Math.cos(Math.min(1.2, (((c.fovY || 40) * Math.PI) / 180) * 0.9)),
            mpp: (2 * Math.tan(((c.fovY || 40) * Math.PI) / 360)) / 1080,
          });
      } catch {}
    }
  const seen = (p, r, t0 = 0, t1 = duration) => {
    let best = 0;
    for (const c of cams) {
      if (c.t < t0 - 1 || c.t > t1 + 1) continue;
      const d = sub(p, c.p),
        l = len(d);
      if (l < 15 || dot(d, c.d) / l < c.cos) continue;
      best = Math.max(best, r / (l * c.mpp));
    }
    return best;
  };
  const S = (k, x, z) => (W.sample ? W.sample(k, x, z) || 0 : 0);
  if (cfg.clinker !== false && W.flow?.length > 4) {
    const sites = [],
      F = W.flow,
      lines = [F, ...(Array.isArray(W.flowBranches) ? W.flowBranches.filter((b) => b?.length > 3) : [])];
    for (const L of lines)
      for (let i = 2; i < L.length - 2; i += Math.max(1, Math.floor(L.length / 60))) {
        const a = L[i],
          b = L[i + 1],
          dl = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1,
          nx = -(b[2] - a[2]) / dl,
          nz = (b[0] - a[0]) / dl;
        for (const sg of [-1, 1])
          for (let d = 2; d < Math.max(20, a[3] || 20) * 1.2; d += 3) {
            const x = a[0] + nx * sg * d,
              z = a[2] + nz * sg * d;
            if (S('lava', x, z) > 0.3) continue;
            const x2 = x + nx * sg * 2,
              z2 = z + nz * sg * 2,
              y = far(x2, z2),
              drop = Math.max(y, far(x - nx * sg * 6, z - nz * sg * 6)) - far(x2 + nx * sg * 10, z2 + nz * sg * 10);
            if (drop > 1.5)
              sites.push({
                p: [x2, y, z2],
                n: [nx * sg, nz * sg],
                merit: Math.min(seen([x2, y, z2], 1), 20) + 0.8 * Math.min(drop, 12) + R() * 2,
              });
            break;
          }
      }
    sites.sort((a, b) => b.merit - a.merit);
    const use = [];
    for (const s of sites) if (use.length < 12 && use.every((u) => len(sub(u.p, s.p)) > 20)) use.push(s);
    for (const s of use) {
      const bursts = 1 + Math.floor(R() * 2.5);
      for (let k = 0; k < bursts; k++) {
        const tb = -2 + R() * (duration - 2),
          n = 2 + Math.floor(R() ** 2 * 8),
          cam = cams.find((c) => seen(s.p, 1, c.t, c.t) > 3);
        const tt = cam && R() < 0.8 ? clamp(cam.t - 1 + R(), 0, duration) : tb;
        for (let i = 0; i < n; i++) {
          const r = 0.3 + 0.8 * R() ** 2,
            o = (R() - 0.5) * 8,
            x = s.p[0] - s.n[1] * o,
            z = s.p[2] + s.n[0] * o,
            v = 1.5 + R() * 2.5,
            t1 = Math.max(0.2, tt) + R() * 1.5;
          const b = body(fw, 'clinker', {
            name: 'clinker',
            far: true,
            absorbable: false,
            position: [x, far(x, z) + r * 0.5, z],
            radius: r,
            quat: randQ(R),
            temperature: 1150 + 150 * R(),
            cool: 4 + 6 * r,
            restitution: 0.2,
          });
          hold(b, t1, [s.n[0] * v, 0.5, s.n[1] * v]);
        }
      }
    }
  }
  if (cfg.rockfall !== false) {
    const cand = [];
    for (let k = 0; k < 500; k++) {
      const c = cams[Math.floor(R() * cams.length)];
      let x, z;
      if (c) {
        const d = 120 + R() * 500,
          a = (R() - 0.5) * 0.5,
          cs = Math.cos(a),
          sn = Math.sin(a),
          hz = norm([c.d[0] * cs - c.d[2] * sn, 0, c.d[0] * sn + c.d[2] * cs], [1, 0, 0]);
        x = c.p[0] + hz[0] * d;
        z = c.p[2] + hz[2] * d;
      } else {
        [x, z] = disc(R, 400);
        x += px;
        z += pz;
      }
      const dn = downhill(far, x, z, 8);
      if (dn[2] < 0.75 || (W.layers?.lavaDist && S('lavaDist', x, z) < 30)) continue;
      const y = far(x, z);
      if (y - far(x + dn[0] * 50, z + dn[1] * 50) < 25 || Math.hypot(x - px, z - pz) < 60) continue;
      const mid = [x + dn[0] * 30, y - 20, z + dn[1] * 30],
        cam = cams.find((c) => c.t > 3 && seen(mid, 1.5, c.t, c.t + 0.1) > 4);
      if (!cam && cams.length) continue;
      if (cam) {
        let ok = true;
        for (let u = 0.1; u < 0.95; u += 0.1) {
          const q = madd(cam.p, sub(mid, cam.p), u);
          if (world.base(q[0], q[2]) > q[1]) {
            ok = false;
            break;
          }
        }
        if (!ok) continue;
      }
      cand.push({
        x,
        z,
        y,
        dn,
        t: cam ? cam.t - 2 : 10,
        s:
          (cam ? Math.min(12, seen(mid, 1.5, cam.t, cam.t + 0.1)) : 1) +
          S('fracture', x, z) * 3 +
          S('debris', x + dn[0] * 50, z + dn[1] * 50) * 3,
      });
      if (cand.length > 25) break;
    }
    cand.sort((a, b) => b.s - a.s);
    const use = [];
    for (const c of cand) if (use.length < 2 && use.every((u) => Math.abs(u.t - c.t) > 8)) use.push(c);
    for (const c of use) {
      let mass = 0;
      for (let i = 0; i < 22; i++) {
        const r = i < 2 ? 1.0 + 0.8 * R() : 0.3 + 0.7 * R() ** 2,
          [ox, oz] = disc(R, 6),
          x = c.x + ox,
          z = c.z + oz;
        const b = body(fw, 'rockfall', {
          name: 'rockfall',
          far: true,
          position: [x, far(x, z) + r * 0.5, z],
          radius: r,
          quat: randQ(R),
        });
        hold(b, Math.max(0.2, c.t) + i * 0.06 + R() * 1.2, [c.dn[0] * 2.5, 0.5, c.dn[1] * 2.5]);
        mass += b.mass;
      }
      if (c.t >= 0)
        events.push({
          t: c.t,
          kind: 'slide',
          duration: 6,
          position: [c.x, c.y, c.z],
          normal: [0, 1, 0],
          velocity: [c.dn[0] * 5, -4, c.dn[1] * 5],
          impulse: [0, 0, 0],
          mass,
          energy: mass * G * 20,
          radius: 10,
          displaced: mass * 0.05,
          surface: surface(c.x, c.z).kind,
          source: 'rockfall',
        });
    }
  }
  for (const e of extra) if (!extraNear(e)) ext(fw, e, true);
  if (fw.bodies.length) {
    held.sort((a, b) => a.t - b.t);
    let hi = 0;
    fw.onStep = (t) => {
      while (hi < held.length && t >= held[hi].t) {
        const h = held[hi++];
        h.b.frozen = false;
        fw.wake(h.b, ...h.v, ...jit(R, 1.5));
      }
    };
    collect(fw, fw.bake({ start: -10, end: duration, hz: 15 }));
    col.done();
  }
  timing.far = performance.now() - tm;
  return { events, groups, timing, lib, spray };
}
