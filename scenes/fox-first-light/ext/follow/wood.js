const clamp = (x, a, b) => (x < a ? a : x > b ? b : x),
  mix = (a, b, t) => a + (b - a) * t;
const nrm = (x, y, z) => {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
};

export const WOOD = { info: {}, on: false };

function view(t, shot, p, tg, tw, com) {
  const f = nrm(tg[0] - p[0], tg[1] - p[1], tg[2] - p[2]),
    rt = nrm(-f[2], 0, f[0]);
  const up = [rt[1] * f[2] - rt[2] * f[1], rt[2] * f[0] - rt[0] * f[2], rt[0] * f[1] - rt[1] * f[0]],
    hl = Math.hypot(f[0], f[2]);
  return {
    t,
    shot,
    p,
    f,
    rt,
    up,
    th: (tw * 9) / 16,
    tw,
    fx: f[0] / hl,
    fz: f[2] / hl,
    L: Math.hypot(tg[0] - p[0], tg[2] - p[2]),
    com,
    min: [com[0] - 0.6, com[1] - 0.3, com[2] - 0.6],
    max: [com[0] + 0.6, com[1] + 0.3, com[2] + 0.6],
  };
}

function scoutViews(shots, at) {
  const out = [],
    hi = Math.max(
      0,
      shots.findIndex((s) => s.role === 'hunt'),
    );
  const span = [
    [0, 4.2],
    [4.5, 11.7],
    [12, 15],
  ];
  shots.forEach((s, i) => {
    const k = i < hi ? 0 : i === hi ? 1 : 2,
      n = 10,
      w = (s.q.w || 3) * (1 + (s.q.creep || 0));
    const c0 = s.c0 || s.c,
      c1 = s.c1 || s.c,
      mid = s.pivot;
    for (let j = 0; j <= n; j++) {
      const u = j / n,
        t = mix(s.a, s.b, u),
        q = at(t),
        held = s.role === 'hunt';
      const c = [mix(c0[0], c1[0], u), mix(c0[1], c1[1], u)];
      const ahead = at(t + 0.2),
        lead = (s.q.lead ?? 0.1) * w,
        fa = (s.face * Math.PI) / 180;
      ahead[0] += Math.cos(fa) * lead;
      ahead[1] += Math.sin(fa) * lead;
      const a = held ? [mix(mid[0], q[0], 0.5), mix(mid[1], q[1], 0.5)] : [ahead[0], ahead[1]];
      const g = q[3] - 0.24,
        L = Math.hypot(a[0] - c[0], a[1] - c[1]);
      const v = view(
        mix(span[k][0], span[k][1], u),
        k,
        [c[0], g + (s.q.h ?? 0.5), c[1]],
        [a[0], g + 0.35, a[1]],
        w / 2 / L,
        [q[0], q[3], q[1]],
      );
      v.i = i;
      v.held = held;
      v.pinned = !!s.pinned;
      v.u = u;
      v.face = s.face;
      out.push(v);
    }
  });
  return out;
}

const proj = (v, x, z) => {
  const dx = x - v.p[0],
    dz = z - v.p[2],
    d = dx * v.fx + dz * v.fz;
  return [(-dx * v.fz + dz * v.fx) / (Math.max(d, 0.1) * v.tw), d];
};
const place = (v, u, beyond) => {
  const d = v.L + beyond,
    s = u * v.tw * d;
  return [v.p[0] + v.fx * d - v.fz * s, v.p[2] + v.fz * d + v.fx * s];
};

export function setup(LIVE, mods, opt = {}) {
  const { W, P, X, scout, edit, baseH } = mods;
  Object.assign(WOOD, {
    LIVE,
    W,
    P,
    X,
    scout,
    edit,
    baseH,
    opt,
    old: { PATH: W.PATH.map((p) => p.slice()), VIEWS: W.VIEWS.slice(), IMPACT: W.IMPACT.slice() },
  });
  const e0 = LIVE.edit?.t0 ?? 0,
    e1 = LIVE.edit?.t1 ?? 20;
  let stray = 0;
  for (let t = e0; t <= e1; t += 0.25) {
    const p = LIVE.at(t);
    stray = Math.max(stray, W.polyDist(p[0], p[1], WOOD.old.PATH));
  }
  WOOD.info.stray = +stray.toFixed(2);
  WOOD.moved = stray > (opt.stray ?? 0.8);
  WOOD.scouted = !!(scout && edit?.ACTIVE);
  if (!WOOD.moved && !WOOD.scouted) return false;
  WOOD.on = true;
  if (WOOD.moved) {
    const R = LIVE.route,
      a = R[0],
      b = R[Math.min(R.length - 1, 3)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    W.PATH.splice(
      0,
      W.PATH.length,
      [a[0] - ((b[0] - a[0]) / l) * 1.5, a[1] - ((b[1] - a[1]) / l) * 1.5],
      ...R.map((p) => p.slice()),
    );
    W.IMPACT[0] = LIVE.impact[0];
    W.IMPACT[1] = LIVE.impact[1];
    const S = [];
    for (let k = 0; k <= 14; k++) {
      const p = LIVE.at(mix(e0, e1, k / 14));
      S.push([p[0], p[1]]);
    }
    W.STATE.lane = S;
    WOOD.lane = S;
    if (P?.MOUNDS) {
      const keep = P.MOUNDS.filter((m) => W.pathDist(m[0], m[1]) > 2.5);
      P.MOUNDS.splice(0, P.MOUNDS.length, ...keep);
    }
  }
  if (P)
    WOOD.plan0 = {
      HERO: { ...P.HERO },
      HERO2: { ...P.HERO2 },
      LOGS: P.LOGS.map((l) => ({ ...l })),
      SNAGS: P.SNAGS.map((s) => ({ ...s })),
    };
  WOOD.extra = [];
  X.EXT.push({ name: 'followPre', order: 99, layout: (L, S, C, api) => guard(() => pre(L, S, C, api)) });
  X.EXT.push({
    name: 'follow',
    order: 1100,
    layout: (L, S, C, api) => guard(() => post(L, S, C, api)),
    plantsLate: (g, env) => {
      guard(() => late(g, env));
      return g;
    },
  });
  X.EXT.sort((a, b) => (a.order || 0) - (b.order || 0));
  return true;
}
const guard = (f) => {
  try {
    f();
  } catch (e) {
    console.warn('[follow] wood', e?.stack || e);
  }
};

function views(L, C, api) {
  const { scout, edit } = WOOD;
  if (WOOD.V) return WOOD.V;
  if (!WOOD.scouted || !scout.early()) return null;
  const E = scout.early(),
    cuts = edit.editCuts({ stop: E.stop, exit: E.exit }, E.fox);
  const shots = scout.scout(scout.describe(cuts, E.route), scout.fromLayout(L, C), !!edit.CAM.clearWood);
  return (WOOD.V = scoutViews(shots, WOOD.LIVE.at));
}

function shades(x, z) {
  const [ux, uz] = WOOD.W.SUN_XZ;
  let n = 0;
  for (const [fx, fz] of WOOD.lane || []) {
    const dx = x - fx,
      dz = z - fz,
      a = dx * ux + dz * uz,
      c = Math.abs(-dx * uz + dz * ux);
    if (a > 0 && a < 60 && c < 0.9 + a * 0.02) n++;
  }
  return n;
}

function pre(L, S, C, api) {
  const { W, P } = WOOD;
  if (!WOOD.done) {
    WOOD.done = true;
    let V = null;
    const storm = WOOD.X.EXT.find((e) => e.name === 'storm');
    if (WOOD.scouted && storm && WOOD.scout.early()) {
      const L2 = { items: L.items.map((t) => ({ ...t })), logs: (L.logs || []).slice() },
        n0 = L.items.length;
      const api2 = {
        ...api,
        make: (...a) => {
          const it = api.make(...a);
          L.items.length = n0;
          L2.items.push(it);
          return it;
        },
      };
      try {
        storm.layout(L2, S, C, api2);
        V = views(L2, C, api);
      } catch (e) {
        L.items.length = n0;
        V = views(L, C, api);
      }
    }
    if (V) {
      const off = V.some((v) => !v.pinned);
      WOOD.V = off ? V : null;
      if (off) {
        W.VIEWS.splice(0, W.VIEWS.length, ...V);
        if (!WOOD.lane) {
          const e0 = WOOD.LIVE.edit?.t0 ?? 0,
            e1 = WOOD.LIVE.edit?.t1 ?? 20;
          WOOD.lane = [];
          for (let k = 0; k <= 14; k++) WOOD.lane.push(WOOD.LIVE.at(mix(e0, e1, k / 14)).slice(0, 2));
        }
      }
    }
    if (P && (WOOD.V || WOOD.moved)) clear(WOOD.V);
  }
  if (P)
    for (const c of C) {
      const m = c.type === 'wild' && c.world && /^log(\d+)$/.exec(c.name || '');
      if (!m) continue;
      const l = P.LOGS[+m[1]];
      if (l) {
        c.world.x = (l.a[0] + l.b[0]) / 2;
        c.world.z = (l.a[1] + l.b[1]) / 2;
      }
    }
}

const far = [60, -60];
const inFront = (V, x, z, r = 0.5) =>
  (V || []).some((v) => {
    const [u, d] = proj(v, x, z);
    return d > -1 && d < v.L + 2.5 && Math.abs(u) < 1.2 + r / (Math.max(d, 1) * v.tw);
  });
const badAt = (V, x, z, r) => WOOD.W.pathDist(x, z) < 2.5 + r || inFront(V, x, z, r);

function clear(V) {
  const { W, P } = WOOD,
    info = WOOD.info;
  P.LOGS.forEach((l, i) => {
    for (let k = 0; k <= 6; k++) {
      const x = mix(l.a[0], l.b[0], k / 6),
        z = mix(l.a[1], l.b[1], k / 6);
      if (W.pathDist(x, z) < 1.8 || inFront(V, x, z, 0.2)) {
        const dx = far[0] - l.a[0],
          dz = far[1] - l.a[1];
        l.a = [l.a[0] + dx, l.a[1] + dz];
        l.b = [l.b[0] + dx, l.b[1] + dz];
        (info.cleared ||= []).push('log' + i);
        break;
      }
    }
  });
  P.SNAGS.forEach((s, i) => {
    if (badAt(V, s.x, s.z, 0)) {
      s.x = far[0] + i;
      s.z = far[1];
      (info.cleared ||= []).push('snag' + i);
    }
  });
}

function seat(V) {
  const { W, P } = WOOD,
    info = WOOD.info;
  info.heroes = [];
  const groups = [];
  for (const v of V) (groups[v.i] ||= []).push(v);
  const G = groups.filter(Boolean);
  const seenBy = (g, x, z) =>
    g.filter((v) => {
      const [u, d] = proj(v, x, z);
      return Math.abs(u) < 0.85 && d > v.L + 3 && d < v.L + 22;
    }).length / g.length;
  const bad = (x, z, r) => badAt(V, x, z, r);
  const heroes = [P.HERO, P.HERO2];
  const used = (h) => !bad(h.x, h.z, 0) && G.some((g) => seenBy(g, h.x, h.z) >= 0.45);
  const spare = heroes.filter((h) => !used(h)).reverse();
  const standing = heroes.filter((h) => used(h));
  const find = (g, want, beyond) => {
    let best = null;
    const mid = g[g.length >> 1];
    const a = g[0].com,
      b = g[g.length - 1].com,
      dir = (b[0] - a[0]) * -mid.fz + (b[2] - a[2]) * mid.fx >= 0 ? 1 : -1;
    for (const s of [dir, -dir])
      for (const u of want)
        for (const d of beyond) {
          const [x, z] = place(mid, u * s, d);
          if (bad(x, z, 0.8)) continue;
          if (standing.some((h) => Math.hypot(h.x - x, h.z - z) < 3)) continue;
          if (P.taken(x, z, 0.6) && !spare.some((h) => Math.hypot(h.x - x, h.z - z) < 1.5)) continue;
          let cost =
            (s === dir ? 0 : 2.5) + Math.abs(u - want[0]) + Math.abs(d - beyond[0]) * 0.15 + (1 - seenBy(g, x, z)) * 4;
          cost += Math.min(4, shades(x, z)) * 0.3;
          for (const o of G)
            for (const v of o) {
              const [q, dd] = proj(v, x, z),
                [f] = proj(v, v.com[0], v.com[2]);
              if (dd < v.L) continue;
              if (v.held && o !== g && Math.abs(q) < 1.15) cost += Math.abs(q) < 0.6 ? 0.5 : 0.1;
              if (Math.abs(q - f) < 0.3 && dd < v.L + 14) cost += v.held ? 0.8 : 0.1;
            }
          if (!best || cost < best.cost) best = { x, z, cost };
        }
    return best;
  };
  for (const g of G.slice().sort((p, q) => q[0].held - p[0].held)) {
    if (g[0].pinned || standing.some((h) => seenBy(g, h.x, h.z) >= 0.45)) continue;
    const spot = find(g, [0.35, 0.2, 0.5, 0.05, 0.65], [9, 10.5, 8, 12]);
    if (!spot) continue;
    const v = g[g.length >> 1],
      turn = Math.atan2(v.fx, -v.fz);
    let h = spare.shift();
    if (h) {
      const from = [h.x, h.z];
      h.x = spot.x;
      h.z = spot.z;
      h.rot = (h.rot || 0) - turn;
      info.heroes.push({
        hero: h === P.HERO ? 'hero' : 'hero2',
        shot: g[0].i,
        from,
        to: [+h.x.toFixed(2), +h.z.toFixed(2)],
      });
    } else {
      h = { x: spot.x, z: spot.z, rot: 0.25 - turn, s: 0.92 };
      WOOD.extra.push(h);
      info.heroes.push({ hero: 'hero2 copy', shot: g[0].i, to: [+h.x.toFixed(2), +h.z.toFixed(2)] });
    }
    standing.push(h);
  }
  for (const h of spare)
    if (bad(h.x, h.z, 0)) {
      h.x = far[0];
      h.z = far[1] - 5;
    }
}

function post(L, S, C, api) {
  const { W, P, scout } = WOOD;
  let V = WOOD.V;
  const ch = WOOD.scouted && scout.chosen();
  if (V && ch?.shots) {
    V = WOOD.V2 = scoutViews(ch.shots, WOOD.LIVE.at);
    W.VIEWS.splice(0, W.VIEWS.length, ...V);
  }
  if (P && V) {
    if (!WOOD.seated) {
      WOOD.seated = true;
      seat(V);
    }
    const id = (n) => C.findIndex((c) => c.type === 'wild' && c.name === n);
    const put = (...a) => {
      const it = W.put(api, ...a);
      if (!L.items.includes(it)) L.items.push(it);
      return it;
    };
    for (const [n, h, fam, lay, seed] of [
      ['hero', P.HERO, 1, 3, 0.3],
      ['hero2', P.HERO2, 0, 4, 0.6],
    ]) {
      const a = id(n);
      if (a < 0 || (h.x === WOOD.plan0[n.toUpperCase()].x && h.z === WOOD.plan0[n.toUpperCase()].z)) continue;
      W.remove(L, C, (t, c) => t.a === a || (!t.far && !t.mass && !t.wild && Math.hypot(t.x - h.x, t.z - h.z) < 1.6));
      put(a, h.x, h.z, {
        tint: fam * 0.25 + 0.12,
        mark: 4 + lay * 2 + 1.0,
        crust: 4 + 12 + 0.42,
        dark: 0.5,
        seed,
        s: h.s ?? 1,
        rot: h.rot || 0,
      });
    }
    const h2 = id('hero2');
    for (const h of WOOD.extra) {
      W.remove(L, C, (t, c) => !t.far && !t.mass && !t.wild && Math.hypot(t.x - h.x, t.z - h.z) < 1.6);
      if (h2 >= 0)
        put(h2, h.x, h.z, {
          tint: 0.12,
          mark: 4 + 4 * 2 + 1.0,
          crust: 4 + 12 + 0.4,
          dark: 0.5,
          seed: 0.8,
          s: h.s,
          rot: h.rot,
        });
    }
    for (const m of WOOD.info.heroes || []) {
      const g = V.filter((v) => v.i === m.shot),
        [x, z] = m.to;
      W.remove(
        L,
        C,
        (t, c) =>
          !t.far &&
          !t.mass &&
          !t.wild &&
          !t.log &&
          g.some(
            (v, k) => k % 3 === 0 && W.segDist(t.x, t.z, [v.p[0], v.p[2]], [x, z]) < 0.9 && proj(v, t.x, t.z)[1] > v.L,
          ),
      );
    }
  }
  let n = 0;
  const free = (V || []).filter((v) => !v.pinned);
  W.remove(L, C, (t, c) => {
    if (t.far || t.mass || t.wild || !c) return false;
    const pts = [];
    if (t.log) {
      const len = (c.L || c.heap?.L || 2) * (t.s || 1),
        ca = Math.cos(t.rot),
        sa = -Math.sin(t.rot);
      for (const s of [-0.5, -0.25, 0, 0.25, 0.5]) pts.push([t.x + ca * len * s, t.z + sa * len * s]);
    } else pts.push([t.x, t.z]);
    for (const [x, z] of pts) {
      if (WOOD.moved && W.pathDist(x, z) < (t.log ? 1.2 : 1.3 + (t.r || 0.1))) {
        n++;
        return true;
      }
      if (t.log || (t.h || 9) < 3)
        for (const v of free) {
          const [u, d] = proj(v, x, z);
          if (d > -1 && d < v.L - (t.log ? 1.0 : 1.5) && Math.abs(u) < 1.15 + 0.4 / (Math.max(d, 1) * v.tw)) {
            n++;
            return true;
          }
        }
    }
    return false;
  });
  WOOD.info.dropped = n;
  if (!WOOD.logged) {
    WOOD.logged = true;
    console.log('[follow] wood', JSON.stringify(WOOD.info));
  }
}

function late(g, env) {
  const C = env.world?.coverage;
  if (!WOOD.V || !C?.shots?.length || !env.fore) return;
  const s = C.shots[C.shots.length - 1],
    V = [];
  for (let k = 0; k <= 8; k++) {
    const c = s.cam(mix(s.a, s.b, k / 8));
    V.push(view(0, 2, c.position, c.target, (Math.tan((c.fovY * Math.PI) / 360) * 16) / 9, c.target));
  }
  for (const set of env.fore) {
    const w = set.F.wood,
      D = w.data;
    for (let i = 0; i < w.count; i++) {
      const o = i * 16;
      if (
        V.some((v) => {
          const [u, d] = proj(v, D[o], D[o + 2]);
          return d > 0 && d < v.L + 1.5 && Math.abs(u) < 1.3;
        })
      ) {
        D[o + 3] = 0;
        D[o + 7] = 0;
        D[o + 15] = 0;
      }
    }
  }
}
