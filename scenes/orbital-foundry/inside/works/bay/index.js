import '../../join-share/files.js';
import { spent as __spent, bytesOf as __bytesOf } from '../../join-trim/spent.js';
import { finish as l2finish } from './l2-geo.js';

import { Geo, cross, add, sub, mul, madd, dot, norm, dist, lerp3, wall, T, M } from './geo.js';
import { MATS } from './mats.js';
import { toModel } from './model.js';
import { createShade } from './shade.js';
import * as LAY from './layout.js';
import { shell, HULL } from './shell.js';
import { fixtures, EXTRA_BERTHS, azOf } from './fixtures.js';
import { dress } from './dress.js';
import { tally } from './structure-kit.js';
const cache = {};
const opt = async (p) => {
  try {
    return await import(p);
  } catch {
    return null;
  }
};
const v3 = (p) => (p && p.length >= 3 && [p[0], p[1], p[2]].every(Number.isFinite) ? [p[0], p[1], p[2]] : null);
const qrot = (q, v) => {
  const [x, y, z, w] = q,
    t = [2 * (y * v[2] - z * v[1]), 2 * (z * v[0] - x * v[2]), 2 * (x * v[1] - y * v[0])];
  return [
    v[0] + w * t[0] + y * t[2] - z * t[1],
    v[1] + w * t[1] + z * t[0] - x * t[2],
    v[2] + w * t[2] + x * t[1] - y * t[0],
  ];
};

function feetOf(v, base) {
  if (v3(v)) return { ...base, at: v3(v) };
  if (!v || typeof v !== 'object') return null;
  if (!v.at && !v.pos && !v.position && (v.work2 || v.work)) v = v.work2 || v.work;
  const o = { ...base, ...v };
  o.at = v3(v.at) || v3(v.pos) || v3(v.position) || v3(v.center) || v3(v.origin) || base.at;
  const q = v.quat?.length === 4 ? v.quat : null;
  o.up = v3(v.up) || v3(v.normal) || v3(v.n) || (q && qrot(q, [0, 1, 0])) || base.up;
  const f = v3(v.face) || v3(v.fwd) || v3(v.forward) || v3(v.facing) || v3(v.dir) || (q && qrot(q, [0, 0, 1]));
  delete o.dir;
  delete o.face;
  if (f) o.face = f;
  return o;
}

async function moved(L, cfg) {
  const F = { skip: new Set() };
  const mo = (await opt('../crew/motion/index.js')) || {};
  let X = cfg.fixtures || mo.FIXTURES;
  if (typeof X === 'function')
    try {
      X = await X('work2');
    } catch {
      X = null;
    }
  if (X) {
    const take = (k, v, base) => {
      if (v && typeof v === 'object' && !Array.isArray(v)) F[k] = { ...base, ...v };
    };
    for (const k of ['rail', 'pad', 'hold', 'umbilical']) take(k, X[k], L[k]);
    const ft = feetOf(X.feet, L.feet);
    if (ft) F.feet = ft;
    for (const [k, base] of [
      ['hold', L.hold],
      ['pad', L.pad],
    ]) {
      let v = X[k];
      if (!v) continue;
      if (v3(v)) v = { at: v3(v) };
      else if (!v.at && !v.pos && !v.position && (v.work2 || v.work)) v = v.work2 || v.work;
      const o = { ...base, ...v };
      o.at = v3(v.at) || v3(v.pos) || v3(v.position) || v3(v.center) || base.at;
      if (k === 'hold') {
        const a = v3(v.a),
          b = v3(v.b);
        if (a && b) {
          o.at = lerp3(a, b, 0.5);
          o.dir = norm(sub(b, a));
          o.len = dist(a, b);
        }
        o.dir = v3(o.dir) || v3(v.axis) || base.dir;
        o.len = Number.isFinite(o.len) ? o.len : base.len;
      } else o.normal = v3(v.normal) || v3(v.n) || v3(v.up) || base.normal;
      F[k] = o;
    }
    take('berthHold', X.berth?.hold || X['berth.hold'] || X.berthHold || X.grab, L.berth.hold);
    if (v3(X.tetherB)) F.tetherB = v3(X.tetherB);
    const own = X.drawn || X.owned || X.skip || mo.OWN_FIXTURES;
    let list = Array.isArray(own) ? own : [];
    if (!Array.isArray(own) && typeof mo.fixtures === 'function')
      try {
        const fx = await mo.fixtures({
          lod: 0,
          shot: 'work2',
          duration: 5,
          fixtures: X,
          energy: 1,
          layout: L,
          ctx: {},
          perform: (t) => mo.perform?.('work2', t, { energy: 1 }),
        });
        const ids = [
          ...Object.keys(fx?.models || {}),
          ...(fx?.instances || []).map((i) => String(i.id ?? i.model)),
          ...(fx?.meshes || []).map((m) => m.name || ''),
        ];
        if (ids.length || fx?.model) {
          const keys = Object.keys(F).filter((k) => !['skip', 'umbilical', 'tetherB'].includes(k));
          const named = keys.filter((k) =>
            ids.some((i) =>
              (k === 'berthHold' ? /berth|grab/i : new RegExp(k === 'feet' ? 'feet|foot' : k, 'i')).test(i),
            ),
          );
          list = named.length ? named : keys;
        }
      } catch {}
    for (const k of list) F.skip.add(/berth|grab/.test(k) ? 'berthHold' : k);
  }
  try {
    const K = await opt('../crew/skel.js');
    if (K?.solve && mo.perform) {
      const energy = globalThis.__cfg?.crew?.energy ?? 1;
      const stance = (pose, at, up, reach = 0.3) => {
        if (!pose) return null;
        const S = K.solve(pose),
          l = S.at('soleL'),
          r = S.at('soleR'),
          c = lerp3(l, r, 0.5);
        if (dist(c, at) > reach) return null;
        const fwd = K.qrot(S.joint.footL.quat, [0, 0, 1]);
        const su = norm(add(K.qrot(S.joint.footL.quat, [0, 1, 0]), K.qrot(S.joint.footR.quat, [0, 1, 0])));
        return {
          l,
          r,
          c,
          fwd,
          fl: fwd,
          fr: K.qrot(S.joint.footR.quat, [0, 0, 1]),
          su,
          up,
          at,
          half: Math.min(0.2, Math.max(0.1, dist(l, r) / 2)),
        };
      };
      const place = (s, up, at) => ({
        ...s,
        at: madd(madd(s.c, up, -dot(sub(s.c, at), up)), norm(madd(s.fwd, up, -dot(s.fwd, up))), -0.05),
      });
      const FT = F.feet || L.feet,
        PD = F.pad || L.pad;
      const seen = [];
      for (let t = 0.5; t < 5; t += 0.5) {
        const s = stance(mo.perform('work2', t, { energy })?.b, FT.at, norm(FT.up || [0, 1, 0]), 1.2);
        if (s) seen.push(s);
      }
      let pick = null,
        most = 0;
      for (const s of seen) {
        const n = seen.filter((o) => dist(o.c, s.c) < 0.03).length;
        if (n > most) {
          most = n;
          pick = s;
        }
      }
      if (pick && !cfg.fixtures) {
        const up = norm(FT.up || [0, 1, 0]),
          off = dot(sub(pick.c, FT.at), up);
        if (dist(pick.c, FT.at) < 0.3 && Math.abs(off) < 0.06 && dot(up, pick.su) > 0.97)
          F.stance = place(pick, up, FT.at);
        else if (most < 3 || dist(pick.l, pick.r) >= 0.6) {
          for (const [k, sg] of [
            ['l', 1],
            ['r', -1],
          ]) {
            const q = seen[Math.floor(seen.length / 2)];
            if (seen.filter((o) => dist(o[k], q[k]) < 0.03).length < seen.length * 0.6 || dist(q[k], FT.at) > 0.4)
              continue;
            const fw = norm(madd(q['f' + k], up, -dot(q['f' + k], up))),
              side = cross(up, fw),
              half = 0.14;
            const c = madd(q[k], side, -sg * half);
            F.stance = { ...place({ ...q, c, fwd: fw }, up, FT.at), half };
            break;
          }
        } else if (most >= 3 && dist(pick.l, pick.r) < 0.6) {
          const u2 = dot(up, pick.su) > 0.97 ? up : pick.su;
          F.feet = { ...FT, at: pick.c, up: u2 };
          F.stance = place(pick, u2, pick.c);
        }
      }
      let best = null;
      for (let t = 0.4; t < 3; t += 0.1) {
        const s = stance(mo.perform('work', t, { energy })?.a, PD.at, norm(PD.normal));
        if (s && (!best || dist(s.c, PD.at) < dist(best.c, PD.at))) best = s;
      }
      if (best) F.padToe = best.fwd;
      const HD = F.hold || L.hold;
      F.limbs = [];
      const bones = [
        ['pelvis', 'chest'],
        ['chest', 'head'],
        ['thighL', 'shinL'],
        ['shinL', 'footL'],
        ['footL', 'toeL'],
        ['thighR', 'shinR'],
        ['shinR', 'footR'],
        ['footR', 'toeR'],
        ['armL', 'foreL'],
        ['foreL', 'handL'],
        ['armR', 'foreR'],
        ['foreR', 'handR'],
      ];
      for (let t = 3.5; t <= 10; t += 0.25) {
        const p = t < 5 ? mo.perform('work', t, { energy }) : mo.perform('work2', t - 5, { energy });
        for (const c of p?.contacts || []) if (c.on === 'hold' && v3(c.at) && !F.grip) F.grip = v3(c.at);
        for (const w of ['a', 'b'])
          if (p?.[w] && HD) {
            const J = K.solve(p[w]).joint;
            if (!J.pelvis || dist(J.pelvis.pos, HD.at) > 2.5) continue;
            for (const [u, v] of bones)
              if (J[u] && J[v]) for (const k of [0, 0.5, 1]) F.limbs.push(lerp3(J[u].pos, J[v].pos, k));
          }
      }
    }
  } catch (e) {
    console.warn('bay: motion not sampled', e?.message);
  }
  return F;
}

async function soft(L, lod, ctx) {
  const out = {};
  const so = await opt('../crew/soft/index.js');
  if (!so) return out;
  if (so.SOCKETS && typeof so.SOCKETS === 'object') out.sockets = so.SOCKETS;
  try {
    const src = await (await fetch(new URL('../crew/soft/lines.js', import.meta.url))).text();
    out.tetherFixed = /tetherB\s*\|\|\s*add\(L\.feet\.at/.test(src);
  } catch {}
  const o = { lod, shot: 'work', duration: 5, ctx, fixtures: {} };
  try {
    const s = typeof so.sat === 'function' ? await so.sat(o) : null;
    const list = s?.models ? Object.values(s.models) : s?.model ? [s.model] : [];
    if (
      list.length === 1 &&
      list[0]?.mesh?.positions &&
      list[0].parts?.every((p) => p.finish) &&
      (s.instances?.length ?? 1) === 1
    ) {
      out.sat = list[0];
      const cm = await opt('../crew/mats.js'),
        cd = await opt('../crew/draw.js');
      if (
        so.MATS &&
        cm?.addMats &&
        cm.addShaders &&
        cm.install &&
        cd?.engineModel &&
        list[0].parts.some((p) => p.mat) &&
        !globalThis.__cfg?.bay?.plainSat
      )
        try {
          cm.addShaders(so.SHADERS);
          cm.addMats(so.MATS);
          cm.install(ctx.shot);
          const m = cd.engineModel(list[0], 'bay-sat');
          out.sat = {
            ...m,
            parts: m.parts.map((p, i) => {
              const c = so.MATS[list[0].parts[i].mat]?.color;
              return c?.length >= 3 ? { ...p, bounce: Array.from(c).slice(0, 3) } : p;
            }),
          };
          out.satFx = true;
        } catch {}
    }
  } catch {}
  try {
    const d = typeof so.deployer === 'function' ? await so.deployer({ ...o, lod: 1 }) : null;
    const ms = d?.models ? Object.values(d.models) : d?.model ? [d.model] : [];
    let lo = 9;
    for (const m of ms)
      if (m?.bounds?.min && m.bounds.max[1] > 1.5 && m.bounds.min[1] > 0.5) lo = Math.min(lo, m.bounds.min[1]);
    const gap = lo - L.deployer.rails.y;
    if (gap > 0.02 && gap < 0.15) out.lift = Math.min(gap, 1.4 - L.deployer.rails.y);
  } catch {}
  return out;
}

const CAMS = {
  work: [
    { position: [-0.29, 4.81, -2.66], target: [2.54, 5.9, -0.41], up: [0, 1, 0], fov: 40 },
    { position: [-0.76, 4.51, -2.33], target: [2.33, 5.74, -0.26], up: [0, 1, 0], fov: 40 },
    { position: [-1.23, 4.22, -2], target: [1.76, 4.98, 0.57], up: [0, 1, 0], fov: 40 },
    { position: [-1.7, 3.93, -1.67], target: [1.04, 4.08, 1.48], up: [0, 1, 0], fov: 40 },
    { position: [-2.17, 3.64, -1.34], target: [0.35, 3.3, 2.23], up: [0, 1, 0], fov: 40 },
  ],
  work2: [
    { position: [-2.6, 3, 6], target: [-0.76, 2.44, 2.51], up: [0, 1, 0], fov: 34 },
    { position: [-2.57, 2.98, 5.94], target: [-0.76, 2.43, 2.51], up: [0, 1, 0], fov: 34.3 },
    { position: [-2.55, 2.98, 5.9], target: [-0.77, 2.42, 2.51], up: [0, 1, 0], fov: 34.6 },
    { position: [-2.52, 2.96, 5.84], target: [-0.78, 2.4, 2.51], up: [0, 1, 0], fov: 34.9 },
    { position: [-2.5, 2.95, 5.8], target: [-0.78, 2.4, 2.51], up: [0, 1, 0], fov: 35.1 },
  ],
};
const SUN = [-0.32, -0.35, 0.88];
const one = (k, d = {}) => {
  const position = v3(k?.position || k?.pos || k?.eye),
    target = v3(k?.target || k?.look || k?.at);
  if (!position || !target) return null;
  const fov = k.fov || k.fovY || d.fov || d.fovY || 52;
  return { position, target, up: v3(k.up) || v3(d.up) || [0, 1, 0], fov: fov < 3 ? (fov * 180) / Math.PI : fov };
};

const camOf = (k, path) => {
  let K = path?.length
    ? path
    : Array.isArray(k)
      ? k
      : k?.keys ||
        k?.move?.keys ||
        (k?.from
          ? [k.from, { ...k.from, ...k.to }]
          : k?.move?.from
            ? [k.move.from, { ...k.move.from, ...k.move.to }]
            : []);
  K = Array.from(K || [])
    .map((q) => one(q, k || {}))
    .filter(Boolean);
  if (!K.length) {
    const c = one(k);
    if (!c) return null;
    K = [c];
  }
  const n = Math.min(5, K.length),
    keys = Array.from({ length: n }, (_, i) => K[n > 1 ? Math.round((i * (K.length - 1)) / (n - 1)) : 0]);
  return { ...K[Math.floor(K.length / 2)], keys };
};

async function cams(ctx, cfg) {
  const given = cfg.cams || ctx.cams || {},
    paths = cfg.cams ? {} : ctx.camPaths || {};
  const out = { work: camOf(given.work, paths.work), work2: camOf(given.work2, paths.work2) };
  let src = out.work ? 'ctx' : 'rig';
  if (!out.work || !out.work2) {
    const lk = await opt('../stage/look.js'),
      tr = await opt('../stage/track.js');
    for (const id of ['work', 'work2']) {
      if (out[id]) continue;
      const V = lk?.STAGE?.[id];
      if (typeof V?.rig === 'function' && tr?.track)
        try {
          const dur = V.duration || V.dur || 5,
            T0 = await tr.track(id, dur, null),
            R0 = T0 && V.rig(T0, V, { id, dur, parts: [] });
          out[id] = camOf(R0?.move);
        } catch {}
      if (!out[id]) {
        out[id] = camOf(CAMS[id]);
        src = 'fixed';
      }
    }
  }
  return { cam: out.work, cam2: out.work2, avoid: out.work2.keys, camSrc: src, sun: norm(v3(ctx.sun) || SUN) };
}
export async function build(ctx) {
  const cfg = globalThis.__cfg?.bay || {};
  const L = ctx.layout?.L?.version >= LAY.L.version ? ctx.layout.L : LAY.L;
  const lod = ctx.shot === 'wide' ? 1 : 0,
    key = String(lod);
  if (!cache[key]) {
    const F = await moved(L, cfg),
      SO = await soft(L, lod, ctx);
    F.softSat = !!SO.sat;
    F.railLift = SO.lift || 0;
    F.sockets = {
      ...(SO.sockets || {}),
      ...(SO.sockets && F.umbilical
        ? Object.fromEntries(['a', 'b'].filter((k) => F.umbilical[k] && SO.sockets[k]).map((k) => [k, F.umbilical[k]]))
        : {}),
    };
    if (SO.tetherFixed && !F.tetherB) F.tetherB = add(L.feet.at, [-0.25, 0.15, -0.3]);
    Object.assign(F, await cams(ctx, cfg));
    F.cfg = cfg;
    const t0 = performance.now(),
      g = new Geo(MATS, lod, 7),
      lights = [];
    const B = L.berth.at;
    shell(
      g,
      L,
      [[azOf(B), 10, B[1] - 0.7, B[1] + 0.7], ...EXTRA_BERTHS.map(([a, , y]) => [a, 8, y - 0.6, y + 0.6])],
      F.avoid,
      { leaf: !!cfg.leaf, views: [...(F.cam?.keys || []), ...(F.cam2?.keys || [])] },
    );
    const v0 = g.nv;
    fixtures(g, L, F, lights);
    dress(g, L, F, lights);
    for (let i = v0; i < g.nv; i++) {
      const o = i * 16,
        x = g.f[o],
        y = g.f[o + 1],
        z = g.f[o + 2],
        r = Math.hypot(x, z);
      if (r <= 4.37 || (y > L.door.y0 && y < L.door.y1 && Math.abs(azOf([x, y, z]) - L.door.az) < L.door.half - 2))
        continue;
      g.f[o] = (x * 4.37) / r;
      g.f[o + 2] = (z * 4.37) / r;
    }
    const D = l2finish(g, g.data()),
      id = 'bay-main' + key;
    D.f = new Float32Array(D.u.buffer, D.u.byteOffset, D.u.length);
    __spent('bay', () => {
      if (D.keepSpent) return 0;
      const n = __bytesOf(D.u, D.idx);
      D.f = D.u = D.idx = null;
      return n;
    });
    const fr = {
      family: 'steel',
      axis: [0, 1, 0],
      origin: [0, 0, 0],
      radius: 4.38,
      length: 9,
      belly: [0, 0, -1],
      ring: 1.83,
    };
    const tags = cfg.steel
      ? {
          hull: { ...fr, kind: 'inner', ...(cfg.steel.inner || {}) },
          ...(cfg.steel.fit ? { steel: { ...fr, kind: 'fitting', ...cfg.steel.fit } } : {}),
        }
      : {};
    const models = { [id]: toModel(id, D, tags) },
      instances = [{ id, model: id, lod: 0 }];
    if (SO.sat) {
      const sid = 'bay-sat' + key;
      models[sid] = { ...SO.sat, name: sid, mesh: { ...SO.sat.mesh }, parts: SO.sat.parts.map((p) => ({ ...p })) };
      EXTRA_BERTHS.forEach(([a, r, y], i) =>
        instances.push({
          id: `${sid}-${i}`,
          model: sid,
          matrix: Float32Array.from(M(wall(a, r, y), T(0, 0, -0.05))),
          lod: 0,
        }),
      );
    }
    cache[key] = { D, id, lights, models, instances };
    console.log(
      `bay: ${D.idx.length / 3} tris, ${D.nv} verts in ${(performance.now() - t0).toFixed(0)} ms${SO.sat ? ', soft sat' : ''}${F.railLift ? ', lift ' + F.railLift.toFixed(2) : ''}${F.stance ? ', stance' : ''}, cams ${F.camSrc}${lod ? '' : ', detail ' + JSON.stringify(tally)}`,
    );
  }
  const C = cache[key];
  return {
    models: C.models,
    instances: C.instances,
    lights: lod ? [] : C.lights,
    fx(q) {
      if (!cfg.noshade)
        ctx.addShotFx('shade', (d, c) =>
          createShade(d, c, ctx.frame, C.D, [C.id], { hull: HULL, ...(cfg.shade || {}) }),
        );
    },
  };
}
