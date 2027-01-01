const mag = (v) => (Array.isArray(v) || ArrayBuffer.isView(v) ? Math.hypot(v[0], v[1], v[2]) : +v || 0);
const legOf = (c) =>
  String(c?.leg ?? c?.collider ?? '')
    .split(/[.:_/]/)
    .pop();
const clampS = (v, a, b) => Math.min(b, Math.max(a, v));

function reader(phys, duration) {
  if (!phys || phys.enabled === false) return () => [];
  const f =
    typeof phys.events === 'function'
      ? (a, b, t) => phys.events(a, b, t)
      : typeof phys.eventsBetween === 'function'
        ? (a, b, t) => phys.eventsBetween(a, b, t)
        : Array.isArray(phys.events)
          ? () => phys.events
          : phys.clip?.eventsBetween
            ? (a, b, t) => phys.clip.eventsBetween(a, b, t)
            : () => phys.clip?.events || [];
  return (type) => {
    try {
      return (f(-10, duration + 1, type) || []).filter(
        (e) => e && e.type === type && isFinite(e.t) && !(e.pos && !isFinite(e.pos[0])),
      );
    } catch {
      return [];
    }
  };
}

export function findShakes(fox, duration, hint) {
  const out = [];
  if (!fox?.evaluate) return out;
  let s = -1,
    last = -9;
  const run = (t, on, min) => {
    if (on) {
      if (s < 0) s = t;
      last = t;
    } else if (s >= 0 && t - last > 0.25) {
      if (last - s >= min) out.push([s, last]);
      s = -1;
    }
  };
  for (let t = 0; t <= duration; t += 1 / 30) run(t, fox.evaluate(t).shake > 0.05, 0.12);
  run(1e9, false, 0.12);
  if (out.length) return out;
  if (hint && isFinite(hint.t0) && hint.t1 > hint.t0) return [[hint.t0, hint.t1]];
  const hz = 60,
    n = Math.floor(duration * hz),
    q = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const e = fox.evaluate(i / hz),
      f = e.fwd || [1, 0, 0],
      h = e.nose || e.head,
      c = e.com || e.root;
    if (!h || !c) return out;
    q[i] = (h[0] - c[0]) * -f[2] + (h[2] - c[2]) * f[0];
  }
  let flips = [],
    sign = 0;
  for (let i = 4; i < n - 4; i++) {
    const a = (q[i + 2] - 2 * q[i] + q[i - 2]) * 900,
      t = i / hz;
    if (Math.abs(a) > 20 && Math.sign(a) !== sign) {
      if (sign) flips.push(t);
      sign = Math.sign(a);
    }
    flips = flips.filter((x) => t - x < 0.5);
    if (flips.length >= 3) {
      if (s < 0) s = flips[0] - 0.05;
      run(t, true, 0.15);
    } else run(t, false, 0.15);
  }
  run(1e9, false, 0.15);
  const ti = fox.impact?.t ?? -99;
  for (const [n, v] of Object.entries(fox.beats?.moments || {}))
    if (/shake/i.test(n) && isFinite(v)) return [[+v, +v + 0.4]];
  return out.filter(([a, b]) => b - a < 1.8 && !(b > ti - 1.3 && a < ti + 0.4));
}

const hintOf = (w) => {
  try {
    const s = w.timeline?.moments?.()?.shake;
    return Array.isArray(s) ? { t0: s[0], t1: s[1] } : null;
  } catch {
    return null;
  }
};

const memo = new WeakMap();
export function fxEvents(world, duration) {
  const who = world.fox?.evaluate;
  if (who && memo.has(who)) return (world.fxEvents = memo.get(who));
  const phys = world.physics || null,
    PH = phys?.for?.('effects');
  const fox = (PH ? PH.fox(world.fox) : world.fox) || {};
  const grab = reader(phys, duration),
    solved = !!phys && phys.mode !== 'fallback' && phys.enabled !== false;
  const contacts = (fox.contactEvents || []).filter((e) => e.kind === 'paw').map((e) => ({ ...e }));
  const down = solved ? grab('touchdown') : [],
    up = solved ? grab('liftoff') : [];
  const measured = [];
  const take = (leg, t, pos, force, sink, t1, mat, work, st) => {
    let best = null,
      bd = 0.2;
    for (const c of contacts) {
      if (c.matched) continue;
      const dd = Math.hypot(c.x - pos[0], c.z - pos[2]) + Math.abs(c.t0 - t) * 0.3;
      if (dd < bd && (c.leg === leg || dd < 0.06)) {
        bd = dd;
        best = c;
      }
    }
    if (!best) {
      if (!/^[FH][LR]$/.test(leg) || t1 == null) return;
      best = {
        kind: 'paw',
        leg,
        t0: t,
        t1,
        x: pos[0],
        y: pos[1],
        z: pos[2],
        radius: 0.028,
        depth: sink || 0.035,
        dir: [1, 0],
        strength: 0.45,
      };
      contacts.push(best);
    }
    best.matched = true;
    if (force > 0) {
      best.force = force;
      measured.push(best);
    }
    if (sink > 0 && (force > 0 || Array.isArray(phys.stances))) {
      best.sink = sink;
      best.at = [pos[0], pos[2]];
      best.held = true;
    }
    if (mat) best.material = mat;
    if (st) {
      best.prior = st.prior || 0;
      if (st.stepHeight > 0) best.stepHeight = st.stepHeight;
    }
    if (work > 0.05) best.work = work;
  };
  if (solved && Array.isArray(phys.stances) && phys.stances.length)
    for (const s of phys.stances)
      take(legOf(s), s.t0, [s.x, s.y, s.z], mag(s.load), s.depth, s.t1, s.material, s.work, s);
  else
    for (const d of down) {
      if (!d.pos) continue;
      const leg = legOf(d),
        l = up.find((u) => legOf(u) === leg && u.t >= d.t);
      take(
        leg,
        d.t,
        d.pos,
        Math.max(mag(d.force), mag(d.load), mag(l?.force)),
        d.sink ?? d.depth ?? l?.sink ?? l?.depth,
        l?.t,
        d.material,
        d.work,
      );
    }
  const med = measured.map((c) => c.force).sort((a, b) => a - b)[measured.length >> 1];
  const works = contacts
      .filter((c) => c.work)
      .map((c) => c.work)
      .sort((a, b) => a - b),
    wMed = works[works.length >> 1];
  for (const c of measured) {
    c.effort = clampS(
      Math.sqrt(c.work && wMed ? Math.sqrt(((c.force / med) * c.work) / wMed) : c.force / med),
      0.75,
      1.35,
    );
    c.strength = clampS((c.strength ?? 0.45) * c.effort, 0.2, 1.2);
  }
  const linked = contacts.some((c) => c.held);
  const keep = solved && Array.isArray(phys.windows?.keep) ? phys.windows.keep : [];
  contacts.forEach((c) => delete c.matched);
  contacts.sort((a, b) => a.t0 - b.t0);
  const kin = (v) => 2.75 * (v[0] ** 2 + v[1] ** 2 + v[2] ** 2);
  let impacts = (solved ? grab('impact').filter((e) => e.pos || e.position) : [])
    .map((e) => {
      const velocity = [...(e.vel || e.velocity || [0, -2.5, 0])],
        energy = e.energy ?? kin(velocity);
      return {
        t: e.t,
        position: [...(e.pos || e.position)],
        velocity,
        energy,
        radius: e.radius || 0.12,
        strength: clampS(Math.sqrt(energy / 22), 0.4, 1.5),
      };
    })
    .filter((e) => e.energy > 6)
    .sort((a, b) => b.energy - a.energy);
  if (fox.impact && isFinite(fox.impact.t)) {
    const I = fox.impact,
      m = impacts.find((e) => Math.abs(e.t - I.t) < 0.4);
    impacts = [
      { ...I, energy: m?.energy ?? kin(I.velocity || [1, -2.5, 0]), strength: I.strength ?? 1 },
      ...impacts.filter((e) => Math.abs(e.t - I.t) > 1.5).slice(0, 2),
    ];
  }
  impacts = impacts.slice(0, 3).sort((a, b) => a.t - b.t);
  const ex = grab('exhale');
  const exhales = (fox.breathEvents || []).map((b) => ({ ...b }));
  if (!exhales.length)
    for (const e of ex)
      exhales.push({ t: e.t, duration: e.duration || 0.6, strength: clampS((e.volume || 45e-6) / 90e-6, 0.3, 1.2) });
  const air = phys?.air?.velocity ? (x, y, z, t) => [...phys.air.velocity(x, y, z, t, [0, 0, 0])] : null;
  const ground0 = (x, z) => {
    if (!solved) return { material: 'snow.fresh', loose: 1, crust: 0 };
    let g = null;
    try {
      g = phys.ground?.inspect?.(x, z) || phys.groundAt?.(x, z) || null;
    } catch {}
    const mat = String(
      g?.material ?? (typeof phys.ground?.material === 'function' ? phys.ground.material(x, z) : 'snow.fresh'),
    );
    if (g?.crust) return { material: mat, loose: 0.4, crust: 1 };
    const loose =
      g?.density > 20
        ? clampS(Math.pow(100 / g.density, 0.6), 0.6, 1.25)
        : g?.firmness != null
          ? clampS(1.25 - 0.6 * g.firmness, 0.5, 1.2)
          : /firm|crust|settled/.test(mat)
            ? 0.7
            : /deep|loose/.test(mat)
              ? 1.15
              : 1;
    return { material: mat, loose, crust: /crust/.test(mat) ? 1 : 0 };
  };
  const gs = solved ? contacts.filter((c, i) => !(i % 3)).map((c) => ground0(c.x, c.z)) : [],
    gl = gs.map((g) => g.loose).sort((a, b) => a - b),
    ref = gl[gl.length >> 1] || 1;
  const shell = gs.filter((g) => g.crust).length > gs.length / 2;
  const ground = (x, z) => {
    const g = ground0(x, z);
    if (shell) g.crust = 0;
    if (!g.crust) g.loose = clampS(g.loose / ref, 0.6, 1.25);
    return g;
  };
  const res = (world.fxEvents = {
    fox: world.fox,
    source: solved ? 'physics' : 'motion',
    contacts,
    impacts,
    exhales,
    air,
    ground,
    duration,
    linked,
    keep,
    tail: solved && typeof phys.tail === 'function' ? (t) => phys.tail(t, new Float32Array(27)) || null : null,
    eject: solved ? grab('eject').filter((e) => e.source !== 'external') : [],
    shed: solved ? grab('shed') : [],
    breaks: solved ? grab('break') : [],
    shakes: findShakes(fox, duration, (solved && phys.windows?.shake) || hintOf(world)),
  });
  if (who) memo.set(who, res);
  return res;
}
