//
import { sub, add, mul, len, dot, norm, clamp, m4p, m4d } from './api.js';

//
export function planLaunches({ plan, film, W, takes = [], events = [], over = {}, parts = () => [], rider }) {
  const out = [];
  if (over === false) return out;
  const kids = new Map();
  for (const n of W.nodes)
    if (n.kind === 'mass' && n.parent) (kids.get(n.parent) || kids.set(n.parent, []).get(n.parent)).push(n);
  const first = (shot, id) => {
    const w = shot.effects?.[id];
    return Array.isArray(w) ? (Array.isArray(w[0]) ? w[0] : w)[0] : null;
  };
  const melted = (id) => {
    const K = kids.get(W.byId.get(id));
    return !!K && K.every((n) => n.src.role === 'melt');
  };
  for (const e of plan.events || []) {
    if (e.kind !== 'melt' || !e.from || !e.to || over[e.id] === false) continue;
    const shot = film.shots.find((s) => s.id === e.shot);
    if (!shot) continue;
    const take = takes.find((t) => t.event === e.id || t.hero?.event === e.id);
    if (take && ([].concat(take.melt || []).length || take.surfaces?.length || take.ownMelt)) continue;
    const ids = e.replaces || [],
      own = (e.bodies || []).map((b) => b.id),
      stage = e.stage?.group;
    const inside = (g) => {
      for (let q = stage != null && W.byId.get(g); q; q = q.parent) if (q.id === stage) return true;
      return false;
    };
    const d = sub(e.to, e.from),
      L = len(d) || 1,
      dir = mul(d, 1 / L),
      radius = e.radius || 1;
    const tc = e.tContact ?? shot.duration * 0.4;
    const groups = ids.filter(melted);
    const starts = groups.map((id) => first(shot, id)).filter((a) => a != null);
    const lead =
      own.map((id) => first(shot, id)).find((a) => a != null) ?? (starts.length ? Math.min(...starts) : null);
    //
    let speed = e.speed;
    const core = own.find(melted),
      K = (shot.tracks?.[core] || []).filter((k) => k.position && k.t < tc);
    if (!speed && K.length > 3) {
      const v = K.slice(1)
        .map((k, i) => len(sub(k.position, K[i].position)) / Math.max(1e-6, k.t - K[i].t))
        .filter((x) => x > 0.1)
        .sort((p, q) => p - q);
      if (v.length) speed = v[v.length >> 1];
    }
    speed ||= L / (lead != null && tc - lead > 0.2 ? tc - lead : clamp(L / 20, 0.3, 6));
    const feed =
      e.feed ||
      (starts.length > 3
        ? clamp(Math.max(...starts.filter((a) => a < tc + L / speed)) - lead, 0.2, 6)
        : 1.5 * (L / speed));
    //
    const loose = (kids.get(W.byId.get(stage)) || [])
      .filter((n) => {
        if (n.src.role !== 'melt' || n.id == null || n.src.shots) return false;
        const r = sub(m4p(n.rest, n.lc || [0, 0, 0]), e.from),
          u = dot(r, dir);
        return u > -4 * radius && u < L + 4 * radius && len(add(r, mul(dir, -u))) < 2 * radius;
      })
      .map((n) => n.id);
    const lights = (plan.lights || [])
      .filter(
        (l) =>
          l.group != null && (inside(l.group) || ids.includes(l.group)) && (l.kind === 'melt' || l.kind === 'fill'),
      )
      .map((l) => l.id ?? 'plan' + plan.lights.indexOf(l));
    const sparks = (plan.sparks || [])
      .filter((s) => s.id != null && s.group != null && inside(s.group))
      .map((s) => s.id);
    let impact = shot.start + tc,
      follow = own.filter((id) => !melted(id) && W.byId.has(id)).pop();
    if (take) {
      const hit =
        events.find((v) => v.take === take.id && /contact|impact|strike/i.test(v.name || '')) ||
        events.find((v) => v.take === take.id && v.phase === 'contact');
      if (hit) impact = hit.t;
      else if (take.hero?.phases?.contact != null) impact = take.hero.phases.contact;
      follow =
        parts(take).find((id) => /receiver|mould|mold|recv/i.test(id)) ??
        (follow && ![].concat(take.replaces || []).includes(follow) ? follow : undefined);
    }
    if (follow && rider) follow = rider(follow, e) || follow;
    const emitter = {
      type: 'melt',
      kind: 'launch',
      id: e.id,
      event: e.id,
      shots: [e.shot],
      a: e.from.slice(),
      b: e.to.slice(),
      radius,
      normal: e.normal || norm(mul(dir, -1)),
      impact,
      t0: impact - L / speed,
      speed,
      feed,
      kelvin: 1900,
      tContact: impact - shot.start,
      ...(follow ? { follow } : {}),
      ...(take ? { take: take.id } : {}),
      source: 'plan',
    };
    const x = over[e.id] || {};
    Object.assign(emitter, x);
    if (x.impact != null && x.t0 == null) emitter.t0 = emitter.impact - L / emitter.speed;
    out.push({ hide: [...groups, ...loose, ...lights, ...sparks, ...(x.hide || [])], emitter });
    delete emitter.hide;
  }
  return out;
}

//
export function jointRiders({ plan, W, instances, replacedBy }) {
  const riders = [];
  for (const e of plan.events || [])
    for (const id of e.replaces || []) {
      const g = W.byId.get(id),
        kid = (plan.masses || []).find((m) => m.group === id);
      const k0 = plan.shots?.find((s) => s.id === e.shot)?.tracks?.[id]?.[0]?.position;
      if (!g || !kid || !k0 || kid.role === 'melt') continue;
      const hosts = replacedBy(id) || replacedBy(kid.id);
      if (!hosts) continue;
      let best = null,
        bd = 12;
      for (const I of instances) {
        if (!I.fit || !hosts.has(I.id) || (I.shots && !I.shots.includes(e.shot))) continue;
        //
        let on = I.node;
        while (on && on !== g && on.id !== id) on = on.parent;
        if (on) continue;
        for (const j of I.model.joints)
          if (j.type === 'slider' && j.pivot && j.limits) {
            const d = len(sub(m4p(I.rest, j.pivot), [g.rest[12], g.rest[13], g.rest[14]]));
            if (d < bd) {
              bd = d;
              best = { I, j };
            }
          }
      }
      if (!best) continue;
      const { I, j } = best,
        ax = m4d(I.rest, j.axis),
        k = 1 / (dot(ax, ax) || 1);
      const o = g.parent ? m4p(g.parent.rest, k0) : k0;
      //
      const z = j.limits[1] <= 1e-6 && j.limits[0] < 0 ? j.limits[0] : 0;
      riders.push({
        I,
        joint: j.name,
        node: g,
        shot: e.shot,
        event: e.id,
        value: (m) => clamp(z + dot([m[12] - o[0], m[13] - o[1], m[14] - o[2]], ax) * k, j.limits[0], j.limits[1]),
      });
    }
  return riders;
}
