import { fromLayout } from './env.js';

const safe = (f, d) => {
  try {
    const v = f();
    return v ?? d;
  } catch (e) {
    return d;
  }
};

function normLog(l) {
  if (!l) return null;
  if (l.L != null && Number.isFinite(l.x)) return { r: 0.15, ang: 0, ...l };
  const a = l.a || l.from || l.p0 || l.start,
    b = l.b || l.to || l.p1 || l.end;
  if (a && b && a.length > 1) {
    const i = a.length > 2 ? 2 : 1;
    return {
      x: (a[0] + b[0]) / 2,
      z: (a[i] + b[i]) / 2,
      L: Math.hypot(b[0] - a[0], b[i] - a[i]),
      ang: Math.atan2(b[i] - a[i], b[0] - a[0]),
      r: l.r || 0.15,
    };
  }
  return Number.isFinite(l.x)
    ? { x: l.x, z: l.z, L: l.len || l.length || l.size || 4, ang: l.ang ?? l.rot ?? 0, r: l.r || 0.15 }
    : null;
}

function bodyReader(F, w) {
  const fox = w.physics?.authored?.camera?.fox || w.fox;
  for (const hero of [fox?.hero, w.fox?.hero, fox, w.fox]) {
    if (!hero || typeof hero !== 'object' || !Array.isArray(hero.bones) || typeof hero.joints !== 'function') continue;
    let names = hero.bones.map((b) => b.name || b);
    const j0 = safe(() => hero.joints(F.leap.launch));
    if (!j0) continue;
    if (j0.length !== names.length * 3) names = names.filter((n) => !/^(lid|eye|earTip)/.test(n));
    if (j0.length !== names.length * 3 || names.length < 8) continue;
    const rad = names.map((n) =>
      /^(pelvis|spine|chest)/.test(n)
        ? 0.12
        : /^neck/.test(n)
          ? 0.08
          : n === 'head'
            ? 0.08
            : n === 'jaw'
              ? 0.04
              : /^(ear|eye|lid)/.test(n)
                ? 0.02
                : /^tail/.test(n)
                  ? 0.075
                  : /scap|hum|fem/.test(n)
                    ? 0.06
                    : 0.03,
    );
    const head = names.map((n) =>
      /^(head|jaw|ear|eye|lid)/.test(n)
        ? 1
        : /(^|_)(rad|tib|mc|mt|toe|paw|leg|foot|shin|hock)/i.test(n)
          ? 2
          : /fem|hum|thigh/i.test(n)
            ? 3
            : 0,
    );
    const read = (t) => {
      const j = hero.joints(t),
        out = new Float32Array(names.length * 4),
        c = F.foxAt(t);
      for (let k = 0; k < names.length; k++) {
        out[k * 4] = j[k * 3];
        out[k * 4 + 1] = j[k * 3 + 1];
        out[k * 4 + 2] = j[k * 3 + 2];
        out[k * 4 + 3] = rad[k];
        if (!(Math.hypot(j[k * 3] - c[0], j[k * 3 + 1] - c[1], j[k * 3 + 2] - c[2]) < 1.3)) return null;
      }
      out.head = head;
      return out;
    };
    if (safe(() => read(F.leap.gather ?? F.leap.launch - 0.5))) return (t) => safe(() => read(t), null);
  }
  return null;
}

export function filmEnv(F, w, O = {}, { seed = 1, wind = [0.8, 0.6], sun: sunIn } = {}) {
  const L = F.layout,
    height = F.height,
    cut = F.cut,
    LP = F.leap;
  const leap = [LP.gather ?? LP.launch - 0.4, LP.impact + 0.3],
    leapTop = Math.max(1.5, (LP.top || 1) + 0.25, F.meta?.leapTop ?? 0);
  const track = [],
    route = [];
  for (let t = cut.t0; t <= cut.t1 + 1e-6; t += t > LP.launch - 0.6 && t < leap[1] + 0.4 ? 0.1 : 0.25) {
    const c = F.foxAt(t),
      g = height(c[0], c[2]);
    track.push([t, c[0], c[1], c[2], Math.max(0.6, c[1] - g + 0.4)]);
    const l = route[route.length - 1];
    if (!l || Math.hypot(l[0] - c[0], l[1] - c[2]) > 0.4) route.push([c[0], c[2]]);
  }
  if (route.length < 2) route.push([route[0][0] + 0.1, route[0][1]]);
  const impact = [LP.to[0], LP.to[2], height(LP.to[0], LP.to[2])];
  const planned = []
    .concat(L.route || F.meta?.route || (LP.coil ? F.route : null) || [])
    .map((p) =>
      Array.isArray(p) ? (p.length > 2 ? [p[0], p[2]] : [p[0], p[1]]) : p && Number.isFinite(p.x) ? [p.x, p.z] : null,
    )
    .filter((p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]));
  const arc = [];
  for (let t = Math.min(LP.push ?? LP.launch, LP.launch) - 0.1; t <= LP.impact + 0.1; t += 0.03) {
    const c = F.foxAt(t);
    arc.push([c[0], c[1], c[2]]);
  }
  {
    const want = F.meta?.leapLength ?? L.leapLength ?? (planned.length && LP.coil == null ? 1.5 : 0);
    const a0 = arc[0],
      a1 = arc[arc.length - 1];
    let dx = a1[0] - a0[0],
      dz = a1[2] - a0[2];
    const l = Math.hypot(dx, dz);
    if (l < want) {
      if (l > 0.1) {
        dx /= l;
        dz /= l;
      } else {
        dx = LP.dir?.[0] ?? 1;
        dz = LP.dir?.[2] ?? 0;
      }
      const pk = Math.max(...arc.map((p) => p[1] - height(p[0], p[2])), 0.8);
      for (let i = 0; i <= 16; i++) {
        const u = i / 16,
          x = a1[0] - dx * want * (1 - u),
          z = a1[2] - dz * want * (1 - u);
        arc.push([x, height(x, z) + 0.25 + (pk - 0.25) * Math.sin(Math.PI * u), z]);
      }
    }
  }
  const views = [];
  let hunt = null;
  const moves = {};
  for (const s of F.shots) {
    const a = Math.max(s.t0, cut.t0),
      b = Math.min(s.t1, cut.t1);
    if (b - a < 0.05) continue;
    const n = Math.max(2, Math.min(6, Math.ceil((b - a) / 1.4)));
    const spans = [];
    for (let i = 0; i < n; i++) spans.push([a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n]);
    const holds = !s.establish && LP.impact > a - 0.3 && LP.launch < b + 0.3;
    if (s.src?.clear !== false) {
      const mv = (moves[s.id] = []);
      for (let t = a + 0.02; t < b; t += 0.25) {
        const c = s.at(t);
        mv.push({ id: s.id, position: [...c.position], target: [...c.target], fovY: c.fovY, t, fox: [...F.foxAt(t)] });
      }
    }
    spans.forEach(([u0, u1], k) => {
      const c = s.at((u0 + u1) / 2);
      const watch =
        s.src?.clear === false
          ? []
          : track.filter((q) => q[0] >= u0 - 0.3 && q[0] <= u1 + 0.3).map((q) => [q[1], q[2], q[3], 0.7, q[4]]);
      views.push({
        id: s.id,
        position: [...c.position],
        target: [...c.target],
        fovY: c.fovY,
        t0: u0,
        t1: u1,
        k,
        watch,
        establish: !!s.establish,
        holds,
        width: s.width,
      });
    });
    if (holds && s.src?.clear !== false) {
      const cl = (t) => Math.min(b - 0.02, Math.max(a + 0.02, t)),
        cam = (t) => {
          const c = s.at(cl(t));
          return {
            id: s.id,
            position: [...c.position],
            target: [...c.target],
            fovY: c.fovY,
            t: cl(t),
            fox: [...F.foxAt(cl(t))],
          };
        };
      const move = [];
      for (let t = a; t <= b; t += 0.2) move.push(cam(t));
      const body = bodyReader(F, w),
        pose = [];
      for (
        let t = a;
        t <= b;
        t += t > LP.launch - 0.5 && t < LP.launch + 0.15 ? 0.05 : t > LP.launch - 0.5 && t < LP.impact + 1.2 ? 0.1 : 0.3
      ) {
        const m = cam(t);
        m.body = body ? body(m.t) : null;
        pose.push(m);
      }
      const pre = LP.push ?? LP.launch;
      (hunt ||= []).push({
        id: s.id,
        width: s.width,
        launch: pre,
        lift: LP.launch,
        impact: LP.impact,
        cleared: LP.clear ?? LP.impact + 1,
        pose,
        live: !!body,
        before: cam(Math.max(a + 0.3, Math.min(pre - 0.6, (Math.max(a, LP.gather ?? pre - 1) + pre) / 2 - 0.3))),
        after: cam(Math.min(b - 0.3, LP.impact + 1.0)),
        move,
      });
    }
    if (holds && s.src?.clear !== false)
      for (const t of [LP.launch, LP.apex, LP.impact]) {
        const tt = Math.min(b - 0.01, Math.max(a + 0.01, t)),
          c = s.at(tt);
        const watch = arc.map((q) => [q[0], q[1], q[2], 0.8, leapTop, 1]);
        views.push({
          id: s.id,
          position: [...c.position],
          target: [...c.target],
          fovY: c.fovY,
          t0: tt,
          t1: tt,
          k: 9,
          watch,
          holds,
          width: s.width,
        });
      }
  }
  const trees = (F.trees?.length ? F.trees : w.forest?.trees?.length ? w.forest.trees : w.lightInput?.trees || [])
    .filter((t) => t && Number.isFinite(t.x) && Math.hypot(t.x - impact[0], t.z - impact[1]) < 100)
    .map((t) => ({
      x: t.x,
      z: t.z,
      r: t.r || 0.15,
      h: t.h,
      conifer: (t.dense ?? 0) > 0.7 || /spruce|pine|fir|conifer/.test(t.kind || ''),
    }));
  const S = F.slots || {};
  const pickList = (...c) => {
    for (const q of c) {
      const v = safe(() => (typeof q === 'function' ? q() : q));
      if (Array.isArray(v) && v.length) return v;
    }
    return null;
  };
  const logsRaw = pickList(F.logs, w.logs, S.hero?.logs, S.trees?.logs, w.hero?.logs, w.forest?.logs);
  const logs = logsRaw ? logsRaw.map(normLog).filter(Boolean) : undefined;
  const rocksRaw = pickList(F.rocks, w.rocks, S.rock?.rocks, w.rock?.rocks, F.occluders) || [];
  const rocks = [];
  for (const q of rocksRaw) {
    if (!q || !Number.isFinite(q.x)) continue;
    const r = q.r || q.radius || 0;
    if (r <= 0.25 || r >= 8 || Math.hypot(q.x - impact[0], q.z - impact[1]) > 80) continue;
    const part = r <= 0.8 && (q.h ?? 9) < 1.2;
    rocks.push({
      x: q.x,
      z: q.z,
      r,
      low: part && (q.h ?? 9) <= 0.35,
      quiet: part && rocks.some((o) => o.part && !o.quiet && Math.hypot(o.x - q.x, o.z - q.z) < 2.5),
      part,
    });
  }
  const cache = new Map();
  const room = (x, z, y, rad, h) => {
    if (Math.abs(x - impact[0]) > 70 || Math.abs(z - impact[1]) > 70) return 99;
    const big = h > 0.8,
      i = Math.round(x * 2),
      j = Math.round(z * 2),
      key = ((i + 4096) * 8192 + j + 4096) * 2 + (big ? 1 : 0);
    let v = cache.get(key);
    if (v === undefined) {
      v = F.clearHeight(i / 2, j / 2, big ? 0.4 : 0.15, {
        pad: 0.2,
        routePad: 0.5,
        camPad: 1.0,
        route: LP.coil || !planned.length ? undefined : false,
      });
      if (big) {
        const s = F.clearHeight(i / 2, j / 2, 0.3, { sun: true, view: false, route: false, camPad: 0 });
        if (s < 99) v = Math.min(v, Math.max(1.4, s + 0.4));
      }
      v = Math.min(v, 99);
      cache.set(key, v);
    }
    return v;
  };
  const sun = [...(sunIn || F.sunDir)];
  const near = (x, z) => Math.abs(x - impact[0]) < 50 && Math.abs(z - impact[1]) < 50;
  const cover = (x, z) => {
    if (near(x, z) && F.cover) {
      const m = F.cover(x, z);
      if (m) return m;
    }
    const m = F.mask(x, z);
    m.dead = 0.15 * (m.birch + m.spruce);
    return m;
  };
  const env = fromLayout(
    {
      ...L,
      meta: F.meta,
      heroes: F.heroes,
      ...(Array.isArray(F.vistas) && F.vistas.length ? { vistas: F.vistas } : {}),
      ...(Array.isArray(F.clumps) && F.clumps.length ? { clumps: F.clumps } : {}),
    },
    {
      height,
      cover,
      rock: (x, z) => F.mask(x, z).rock,
      track,
      route,
      impact,
      leap,
      views,
      trees,
      logs,
      rocks,
      room,
      sun,
      seed: seed || 1,
      windAz: Math.atan2(wind[1], wind[0]),
      ...(O.env || {}),
    },
  );
  env.sunVis = (x, y, z) => F.sunVisible(x, y, z);
  if (F.seenPx) env.seenPx = (x, y, z, r) => F.seenPx(x, y, z, r);
  env.coverRaw = F.cover;
  env.forePlan = Array.isArray(L.huntFore?.groups)
    ? L.huntFore.groups.filter((g) => g && Number.isFinite(g.x) && Number.isFinite(g.z))
    : null;
  env.hunt = hunt || [];
  env.moves = moves;
  env.quiet = [];
  for (const s of F.shots) {
    const mv = moves[s.id];
    if (!mv || s.establish) continue;
    const held = (hunt || []).find((h) => h.id === s.id);
    if (held) {
      const t0 = LP.impact + 0.6,
        t1 = Math.max(t0 + 0.8, Math.min(s.t1, LP.leave ?? s.t1));
      held.rest = held.move.filter((m) => m.t >= t0 && m.t <= t1);
      if (!held.rest.length) held.rest = [held.after];
      for (const m of held.rest) env.quiet.push({ ...m, kind: 'rest' });
    } else if (s.t0 > LP.impact - 0.3) for (const m of mv) env.quiet.push({ ...m, kind: 'exit' });
  }
  env.layout = L;
  env.meta = F.meta || L.meta || {};
  env.shotSrc = (F.shots || []).map((s) => ({ id: s.id, src: s.src }));
  env.planned = planned;
  if (LP.coil && Array.isArray(F.route) && F.route.length > 1) env.route = F.route.map((p) => [p[0], p[1]]);
  env.arc = arc;
  env.keepOut = (Array.isArray(L.eventSites) ? L.eventSites : [])
    .filter((e) => e && Number.isFinite(e.x) && Number.isFinite(e.z))
    .map((e) => ({
      x: e.x,
      z: e.z,
      r: e.r || 0.8,
      calm: e.kind === 'calm' && !/bare|lane/i.test((e.id || '') + ' ' + (e.note || '')),
      bare: /bare|lane/i.test(String(e.id || '')) || (e.kind === 'calm' && /\blane\b/i.test(e.note || '')),
      shot: e.shot,
    }));
  for (const e of Array.isArray(L.eventSites) ? L.eventSites : [])
    if (e && Array.isArray(e.tip) && Number.isFinite(e.x))
      env.keepOut.push({ x: (e.x + e.tip[0]) / 2, z: (e.z + e.tip[e.tip.length - 1]) / 2, r: 0.7 });
  for (const h of F.heroes || [])
    if (/^event/.test(h.kind || '') && Number.isFinite(h.x)) env.keepOut.push({ x: h.x, z: h.z, r: 1 });
  if (F.has?.('events'))
    for (const [x, z] of [
      [-4.0, -0.1],
      [-3.2, -2.1],
    ])
      if (F.routeDist?.(x, z) < 1.5) env.keepOut.push({ x, z, r: 1.0 });
  return { env, sun, impact };
}

export function eventClearing(F, w, pad = 1.0) {
  const list = safe(() => w.filmEvents?.list || F.slots?.events?.events || [], []);
  const Z = [];
  const xz = (p) =>
    Array.isArray(p) || ArrayBuffer.isView(p)
      ? p.length > 2
        ? [p[0], p[2]]
        : [p[0], p[1]]
      : p && Number.isFinite(p.x)
        ? [p.x, p.z]
        : null;
  for (const e of list) {
    const pts = [e.focus, e.stats?.root, e.stats?.pos, e.cfg?.pos, e.pos]
      .map(xz)
      .filter((p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (!pts.length && e.lo && e.hi) pts.push([(e.lo[0] + e.hi[0]) / 2, (e.lo[2] + e.hi[2]) / 2]);
    if (!pts.length) continue;
    const t = e.at ?? e.cfg?.t,
      cam = Number.isFinite(t) ? safe(() => F.cameraAt(t)?.position) : null;
    const top = e.focus?.[1] ?? F.height(pts[0][0], pts[0][1]) + 0.5;
    Z.push({ pts, cam, top, r: e.r || pad });
  }
  if (!Z.length) return null;
  const seg = (x, z, a, b) => {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - a[0] - dx * u, z - a[1] - dz * u);
  };
  return (x, y, z, r, h) => {
    for (const q of Z) {
      for (const p of q.pts) if (seg(x, z, q.pts[0], p) < q.r + r * 0.5) return true;
      if (q.cam && h > 0.3) {
        const c = [q.cam[0], q.cam[2]],
          p = q.pts[0],
          dx = p[0] - c[0],
          dz = p[1] - c[1],
          L2 = dx * dx + dz * dz || 1,
          u = ((x - c[0]) * dx + (z - c[1]) * dz) / L2;
        if (
          u > 0 &&
          u < 1 &&
          Math.hypot(x - c[0] - dx * u, z - c[1] - dz * u) < 0.5 + r * 0.5 &&
          y + h > q.cam[1] + (q.top - 0.3 - q.cam[1]) * u
        )
          return true;
      }
    }
    return false;
  };
}
