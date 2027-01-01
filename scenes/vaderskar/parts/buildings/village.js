import { World } from './core/world.js';
import { skipSlots, hookState, call as xCall } from './core/hooks.js';
import { Geo, VF, MAT, hashStr, makeRng, clamp, T, RY, chain } from './core/geo.js';
import { plan, build as house } from './gen/house.js';
import { gens } from './gen/index.js';
import * as fb from './gen/fallback.js';
import { LOOKS, FLAGS, CAL, NO_DRESS, ROOF_GAIN, WALKS, STORED, roofTone, wallPaint } from './gen/looks.js';
import { JETTY_LOOKS, BOAT_LOOKS } from './gen/jetty-looks.js';

const toLocal = (b, x, z) => {
  const c = Math.cos(b.rotY || 0),
    s = Math.sin(b.rotY || 0),
    dx = x - b.x,
    dz = z - b.z;
  return [c * dx - s * dz, s * dx + c * dz];
};
const toWorld = (b, x, z) => {
  const c = Math.cos(b.rotY || 0),
    s = Math.sin(b.rotY || 0);
  return [b.x + c * x + s * z, b.z - s * x + c * z];
};
const rectDist = (b, x, z, shrink = 0) => {
  const [u, v] = toLocal(b, x, z);
  return Math.hypot(Math.max(Math.abs(u) - b.w / 2 + shrink, 0), Math.max(Math.abs(v) - b.d / 2 + shrink, 0));
};
const segDist = (j, x, z) => {
  const ex = j.x1 - j.x0,
    ez = j.z1 - j.z0,
    t = clamp(((x - j.x0) * ex + (z - j.z0) * ez) / (ex * ex + ez * ez || 1));
  return Math.hypot(x - j.x0 - ex * t, z - j.z0 - ez * t) - j.w / 2;
};

let warnFn = (m) => console.warn(m);
function safe(name, fn, alt) {
  if (!fn || fn === alt) return alt;
  return (g, spec, ctx) => {
    try {
      return fn(g, spec, ctx);
    } catch (e) {
      warnFn(`${name} failed, using stand-in: ${(e && e.stack) || e}`);
      g.nv = 0;
      g.ni = 0;
      g.panels = [];
      g.cloths = [];
      g.anchors = [];
      g.solids = [];
      g.stack = [];
      g.m = new Geo(1).m;
      g._nm();
      g.panel = 0;
      g.mode = 0;
      g.aux = 0;
      g.ao = 1;
      g.ext = 0;
      return alt(g, spec, ctx);
    }
  };
}

function joinWing(b, p, par, pp) {
  if (p.turn || pp.turn) return;
  const rel = Math.abs(Math.sin((b.rotY || 0) - (par.rotY || 0)));
  const toP = (x, z) => toLocal(par, ...toWorld(b, x, z));
  const hl = pp.L / 2,
    hd = pp.D / 2,
    dy = (par.y || 0) - (b.y || 0);
  const inP = (x, z, m = 0) => {
    const [u, v] = toP(x, z);
    return Math.abs(u) < hl + m && Math.abs(v) < hd + m;
  };
  const roofAt = (x, z) => {
    const [u, v] = toP(x, z);
    if (Math.abs(u) > hl + 0.3 || Math.abs(v) > hd + 0.3) return -1e9;
    return dy + pp.eave + pp.rise * (1 - Math.abs(v) / hd);
  };
  if (rel < 0.5) return;
  for (const e of [0, 1]) {
    const sg = e ? 1 : -1,
      xe = (sg * p.L) / 2;
    const reach = (z) => {
      for (let s = -1.5; s <= 1.6; s += 0.05) if (inP(xe + sg * s, z)) return s;
      return null;
    };
    const zs = [-0.45, -0.25, 0, 0.25, 0.45].map((f) => f * p.D),
      rs = zs.map(reach);
    const hit = rs.filter((v) => v !== null);
    if (hit.length < 3) continue;
    const wall = Math.max(0, Math.max(...hit) + 0.05);
    let ext = wall;
    const top = p.eave + p.rise;
    const v0 = toP(xe + sg * wall, 0)[1];
    for (let s = wall; s < wall + 6; s += 0.05) {
      const x = xe + sg * s,
        [u, v] = toP(x, 0);
      if (v * v0 < 0 || Math.abs(u) > hl) break;
      ext = s;
      if (roofAt(x, 0) > top + 0.08) {
        ext = s + 0.15;
        break;
      }
    }
    p['join' + e] = { wall, roof: Math.max(ext, wall) };
  }
}

export function buildVillage(layout, o = {}) {
  const world = new World(layout, o);
  warnFn = o.warn || ((m) => console.warn('buildings: ' + m));
  skipSlots(o.skip, o.surf || {});
  hookState.warn = warnFn;
  const B = (layout.buildings || []).map((b) => {
      const m = LOOKS[b.id] && LOOKS[b.id].move;
      if (!m) return b;
      const [x, z] = toWorld(b, m[0], m[1]);
      return { ...b, x, z };
    }),
    PR = layout.props || [];
  const J0 = layout.jetties || [],
    J = [...J0];
  for (const { near, look, ...j } of WALKS)
    if (B.some((b) => b.id === near && Math.hypot(b.x - j.x1, b.z - j.z1) < 12) && !J.some((q) => q.id === j.id)) {
      const len = Math.hypot(j.x1 - j.x0, j.z1 - j.z0),
        ux = (j.x1 - j.x0) / len,
        uz = (j.z1 - j.z0) / len;
      const hiAt = (t) =>
        Math.max(
          ...[-0.5, 0, 0.5].map((s) => layout.height(j.x0 + ux * t - uz * s * j.w, j.z0 + uz * t + ux * s * j.w)),
        );
      let t = 0;
      while (t < len * 0.5 && hiAt(t) > j.y - 0.1) t += 0.2;
      J.push({ ...j, x0: j.x0 + ux * t, z0: j.z0 + uz * t });
      if (look && !JETTY_LOOKS[j.id]) JETTY_LOOKS[j.id] = look;
    }
  for (const id in STORED) if (!BOAT_LOOKS[id]) BOAT_LOOKS[id] = STORED[id];
  const only = o.only ? new Set(o.only) : null;
  const want = (id) => !only || only.has(id);
  const cams = [];
  if (layout.flight && layout.duration)
    for (let t = 0; t <= layout.duration; t += 0.5) {
      const c = layout.flight(t);
      if (c) cams.push([c.position, 1]);
    }
  for (const [k, v] of Object.entries(layout.views || {}))
    if (v && v.position && k !== 'v5')
      cams.push([v.position, Math.tan((25 * Math.PI) / 180) / Math.tan(((v.fovY || 50) * Math.PI) / 360)]);
  const nearest = (b) => {
    let m = 1e9;
    for (const [p, s] of cams) m = Math.min(m, Math.hypot(p[0] - b.x, p[1] - (b.y || 0), p[2] - b.z) / s);
    return cams.length ? m : 0;
  };
  const seaDir = (b) => {
    let best = null,
      lo = 1e9;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2,
        dx = Math.cos(a),
        dz = Math.sin(a);
      let h = 0;
      for (const r of [6, 10, 16]) h += layout.height(b.x + dx * r, b.z + dz * r);
      if (h < lo) {
        lo = h;
        best = [dx, dz];
      }
    }
    const c = Math.cos(b.rotY || 0),
      s = Math.sin(b.rotY || 0);
    return [c * best[0] - s * best[1], s * best[0] + c * best[1]];
  };
  const plans = new Map(),
    done = [];
  const houses = B.filter((b) => b.kind !== 'chapel' && b.kind !== 'lighthouse');
  const isWing = (b) => !!b.group && b.group !== b.id && houses.some((q) => q.id === b.group);
  for (const b of [...houses.filter((b) => !isWing(b)), ...houses.filter(isWing)]) {
    const near = done.filter((q) => Math.hypot(q.b.x - b.x, q.b.z - b.z) < 25).map((q) => q.p);
    const wing = isWing(b);
    const p = plan(b, hashStr(b.id) % 100000, {
      near,
      wing,
      parent: wing ? plans.get(b.group) : null,
      look: LOOKS[b.id],
      tone: roofTone(b.id),
    });
    if (wing)
      joinWing(
        b,
        p,
        houses.find((q) => q.id === b.group),
        plans.get(b.group),
      );
    p.wallGain = wing
      ? plans.get(b.group).wallGain
      : wallPaint(b.id, p).map((v, i) => v / Math.max(p.wallCol[i], 1e-3));
    p.roofGain = ROOF_GAIN[b.id] || CAL.roofGain;
    p.dist = nearest(b);
    p.spec = b;
    xCall('plan', p, b, { wing, parent: wing ? plans.get(b.group) : null, layout });
    plans.set(b.id, p);
    done.push({ b, p });
  }
  for (const b of B) {
    if (!want(b.id)) continue;
    const place = { x: b.x, y: b.y, z: b.z, rotY: b.rotY || 0 };
    if (b.kind === 'chapel') {
      world.add(b.id, safe('chapel', gens.chapel, fb.chapel), b, place, { hero: true, openings: true });
      continue;
    }
    if (b.kind === 'lighthouse') {
      world.add(b.id, safe('lighthouse', gens.lighthouse, fb.lighthouse), b, place, { hero: true });
      continue;
    }
    const p = plans.get(b.id);
    const mates = b.group ? houses.filter((q) => q !== b && q.group === b.group) : [];
    const others = B.filter((q) => q !== b && Math.hypot(q.x - b.x, q.z - b.z) < 30);
    const ctx = {
      sea: seaDir(b),
      joined: mates.length
        ? (x, z) => {
            const [wx, wz] = toWorld(b, x, z);
            return mates.some((q) => rectDist(q, wx, wz, 0.3) <= 0);
          }
        : null,
      free: (x, z) => {
        const [wx, wz] = toWorld(b, x, z);
        if (others.some((q) => rectDist(q, wx, wz) < 1.0)) return false;
        if (J.some((j) => segDist(j, wx, wz) < 0.5)) return false;
        if (PR.some((q) => Math.hypot(q.x - wx, q.z - wz) < (q.w || 1) / 2 + 0.5)) return false;
        if (b.kind !== 'boathouse') {
          const h = layout.height(wx, wz);
          if (h < 0.4 || Math.abs(h - (b.y ?? h)) > 1.8) return false;
          const c = layout.cover ? layout.cover(wx, wz) : null;
          if (c && c.path > 0.5) return false;
        }
        return true;
      },
    };
    const dist = nearest(b);
    const far = !o.allDetail && dist > (o.detailRange ?? p.detailRange ?? 70);
    const ob = world.add(b.id, house, { ...b, plan: p }, place, {
      ctx,
      lods: far ? [1, 1, 2] : [0, 1, 2],
      ...CAL,
      wallGain: p.wallGain,
      roofGain: p.roofGain,
      house: true,
      oneSided: true,
      ...(p.obj || {}),
    });
    const store = ob.geos[0].anchors
      .filter((a) => a.kind === 'store')
      .map((a, i) => ({ ...a, id: `${b.id}-${i}`, i, yaw: Math.atan2(a.n[0], a.n[2]) }));
    const dim = (g, v0, o) => {
      const k = o.ao ?? 0.8,
        t = o.tone ?? 1;
      for (let i = v0; i < g.nv; i++) {
        const q = i * VF;
        g.v[q + 17] *= k;
        if (t !== 1) {
          g.v[q + 6] *= t;
          g.v[q + 7] *= t;
          g.v[q + 8] *= t;
        }
      }
    };
    const item = (a) => ({ id: a.id, kind: a.prop, deck: true, ...(gens.props.INFO[a.prop] || {}), ...a.o });
    const loose = store.filter((a) => !/^boat/.test(a.prop));
    if (loose.length && gens.prop)
      world.add(
        'store-' + b.id,
        safe(
          'store',
          (g, spec, c) => {
            for (const a of loose) {
              const v0 = g.nv;
              g.in(chain(T(...a.p), RY(a.yaw)), () =>
                gens.prop(g, item(a), { ...c, seed: c.seed + a.i * 17, ground: () => 0 }),
              );
              dim(g, v0, a.o);
            }
            return { maxDist: 160, lodDist: [40, 90] };
          },
          () => ({}),
        ),
        { id: 'store-' + b.id, kind: 'cluster' },
        place,
        { noVolume: true, under: b.id },
      );
    if (gens.prop)
      for (const a of store)
        if (/^boat/.test(a.prop)) {
          world.add(
            a.id,
            safe(
              'store',
              (g, spec, c) => {
                const r = g.in(chain(T(...a.p), RY(a.yaw)), () => gens.prop(g, spec, c));
                dim(g, 0, a.o);
                return r;
              },
              () => ({}),
            ),
            item(a),
            place,
            { ctx: { ground: () => 0 }, noVolume: true, under: b.id },
          );
        }
  }
  for (const j of J) {
    if (!want(j.id)) continue;
    const len = Math.hypot(j.x1 - j.x0, j.z1 - j.z0),
      mx = (j.x0 + j.x1) / 2,
      mz = (j.z0 + j.z1) / 2,
      rot = Math.atan2(-(j.z1 - j.z0), j.x1 - j.x0);
    const fr = { x: mx, z: mz, rotY: rot };
    const others = J.filter((q) => q !== j).map((q) => {
      const a = toLocal(fr, q.x0, q.z0),
        c = toLocal(fr, q.x1, q.z1);
      return { id: q.id, x0: a[0], z0: a[1], x1: c[0], z1: c[1], w: q.w, y: q.y };
    });
    world.add(
      j.id || 'jetty',
      safe('jetty', gens.jetty, fb.jetty),
      { ...j, len },
      { x: mx, y: 0, z: mz, rotY: rot },
      { ctx: { others } },
    );
  }
  for (const q of PR) {
    if (!want(q.id)) continue;
    const place = { x: q.x, y: q.y, z: q.z, rotY: q.rotY || 0 };
    if (/flag/.test(q.kind))
      world.add(q.id, safe('flag', gens.flag, fb.flag), { ...q, flag: q.flag || FLAGS[q.id] || 'pennant' }, place, {
        noVolume: true,
        noFine: true,
      });
    else if (/sign/.test(q.kind)) world.add(q.id, safe('sign', gens.sign, fb.sign), q, place, { noVolume: true });
    else {
      const known = gens.props && (!gens.props.resolve || gens.props.resolve(q.kind));
      const afloat = gens.props?.AFLOAT?.has?.(q.kind) || /afloat/.test(q.kind);
      if (afloat) place.y = 0;
      const small = (q.w || 1) < 3 && (q.h || 1) < 1.5;
      world.add(
        q.id || q.kind,
        known ? safe('prop ' + q.kind, gens.prop, fb.prop) : fb.prop,
        q,
        place,
        small ? { noVolume: true } : {},
      );
    }
  }
  const layoutD = Object.assign(Object.create(null), layout, { buildings: B, jetties: J });
  if (gens.dress && !only && o.dress !== false) {
    const add = world.add.bind(world);
    world.add = (name, build, spec, place, opt) => {
      if (NO_DRESS.has(name)) return null;
      const host = [...plans.keys()].find((id) => name.startsWith(`dress-${id}-`)),
        k = host ? plans.get(host).weather || 0 : 0;
      if (!k) return add(name, build, spec, place, opt);
      if (spec.items) spec = { ...spec, items: spec.items.filter((it) => !NO_DRESS.has(it.kind)) };
      return add(
        name,
        (g, sp, ctx) => {
          const r = build(g, sp, ctx),
            V = g.v;
          for (let i = 0; i < g.nv; i++) {
            const q = i * VF,
              m = V[q + 11];
            if (m === MAT.dark || m === MAT.leaf || m === MAT.glass) continue;
            const l = 0.25 * V[q + 6] + 0.6 * V[q + 7] + 0.15 * V[q + 8],
              t = 0.35 * k,
              d = 1 - (m === MAT.rope || m === MAT.wood || m === MAT.deck ? 0.5 : 0.38) * k * clamp(l * 2.2);
            for (let c = 0; c < 3; c++) V[q + 6 + c] = (V[q + 6 + c] + (l - V[q + 6 + c]) * t) * d;
            V[q + 16] = Math.max(V[q + 16], 0.5 + 0.4 * k);
          }
          return r;
        },
        spec,
        place,
        opt,
      );
    };
    try {
      gens.dress(world, layoutD, { rectDist, segDist, toWorld, toLocal, safe });
    } catch (e) {
      warnFn('dress failed: ' + ((e && e.stack) || e));
    }
    delete world.add;
  }
  world.plans = plans;
  for (const b of world.objs) {
    if (/^(jetty6|jetty7|boat14|boat-afloat15|dress-boathouse-red-.*)$/.test(b.name)) b.info.lodDist = [80, 170];
  }
  if (!only && o.dress !== false)
    xCall('village', world, layoutD, { rectDist, segDist, toWorld, toLocal, safe, plans });
  world.objs = world.objs.filter((b) => b.name !== 'boat13');
  return world;
}
