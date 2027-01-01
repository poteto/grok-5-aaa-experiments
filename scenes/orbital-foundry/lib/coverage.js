//
//
//

const list = (x) => (x == null ? [] : [].concat(x));
const coverOf = (s) =>
  list(s.coverage || s.cover)
    .map((c) => c && { of: c.of ?? c.event, contact: c.contact ?? c.tContact })
    .filter((c) => c && c.of != null && Number.isFinite(c.contact));

/*                                                                    */
export function coverageOf(plan) {
  const out = new Map();
  for (const s of plan.shots || [])
    for (const c of coverOf(s)) (out.get(c.of) || out.set(c.of, []).get(c.of)).push({ shot: s.id, contact: c.contact });
  return out;
}

/*                                                                                                      */
export function coverPlan(plan) {
  const C = coverageOf(plan);
  if (!C.size) return plan;
  const more = new Map();
  for (const e of plan.events || []) {
    const add = (C.get(e.id) || []).map((c) => c.shot).filter((id) => id !== e.shot);
    if (!add.length) continue;
    const G = new Map((plan.groups || []).map((g) => [g.id, g]));
    for (const id of [...(e.bodies || []).map((b) => b.id), e.stage?.group])
      for (let g = G.get(id), n = 0; g && n < 64; g = G.get(g.parent), n++) more.set(g.id, { home: e.shot, add });
  }
  return {
    ...plan,
    groups: (plan.groups || []).map((g) => {
      const m = more.get(g.id);
      return m && g.shots?.includes(m.home) ? { ...g, shots: [...new Set([...g.shots, ...m.add])] } : g;
    }),
  };
}

/*                                     */
export function coverAssembly(asm, plan) {
  const C = coverageOf(plan);
  if (!C.size || !asm.sites) return asm;
  const ext = (l, e) =>
    l && l.length && l.includes(e.shot) && C.has(e.id) ? [...new Set([...l, ...C.get(e.id).map((c) => c.shot)])] : l;
  const ev = new Map((plan.events || []).map((e) => [e.id, e]));
  const sites = asm.sites.map((s) => {
    const e = ev.get(s.event ?? s.id);
    if (!e || !C.has(e.id)) return s;
    return {
      ...s,
      ...(s.shots ? { shots: ext(s.shots, e) } : {}),
      ...(s.fitShots ? { fitShots: ext(s.fitShots, e) } : {}),
    };
  });
  const hosts = new Map();
  for (const s of asm.sites) {
    const e = ev.get(s.event ?? s.id);
    if (e && C.has(e.id) && s.instance) hosts.set(s.instance, e);
  }
  const instances = (asm.instances || []).map((i) => {
    const e = hosts.get(i.id);
    return e &&
      i.shots &&
      plan.shots.some((s) => !i.shots.includes(s.id) && C.get(e.id).some((c) => c.shot === s.id)) &&
      !asm.instances.some((v) => v.variantOf === (i.variantOf ?? i.id) && v !== i)
      ? { ...i, shots: ext(i.shots, e) }
      : i;
  });
  return { ...asm, sites, instances };
}

const contactOf = (t) =>
  t.stage?.contact ??
  t.contact ??
  t.stage?.hero?.phases?.contact ??
  t.heroLocal?.phases?.contact ??
  (t.beats || []).find((b) => /contact|impact|seat/i.test(b.phase || b.name || ''))?.t;

/* 
                                                                                 
                                                                                                        
 */
export function withCoverage(create, loadTakes) {
  return async (ctx) => {
    const { plan, film } = ctx,
      C = coverageOf(plan),
      cfg = ctx.config || {};
    if (!C.size || cfg.takes === false || cfg.coverage === false) return create(ctx);
    const takes = cfg.physicsConfig?.takes || (await loadTakes());
    const order = film.shots.map((s) => s.id),
      at = (id) => order.indexOf(id);
    const rounds = []; //
    const plain = takes.filter((t) => !t.stage && !t.off && !C.has(t.event));
    const find = (t) => {
      const E = plan.events || [];
      return t.stage
        ? E.find((e) => e.kind === t.stage.kind && e.shot === t.shot) ||
            E.find((e) => e.kind === t.stage.kind) ||
            (!t.stage.kind && E.find((e) => e.id === t.event))
        : E.find((e) => e.id === t.event);
    };
    const evs = [...C.keys()].map((id) => (plan.events || []).find((e) => e.id === id)).filter(Boolean);
    for (const t of takes) if (!t.stage && C.has(t.event) && !evs.some((e) => e.id === t.event)) plain.push(t);
    const covered = new Set();
    for (const e of evs) {
      const mine = takes.filter((t) => (t.stage || !t.off) && find(t) === e && contactOf(t) != null);
      if (!mine.length) {
        for (const t of takes) if (!t.stage && t.event === e.id && !t.off) plain.push(t);
        continue;
      }
      covered.add(e.id);
      const cs = C.get(e.id)
        .filter((c) => at(c.shot) >= 0)
        .sort((a, b) => at(a.shot) - at(b.shot));
      cs.forEach((c, k) => {
        const R = (rounds[k] ||= { events: [], takes: [], drop: new Set() }),
          d = c.contact - (e.tContact ?? c.contact),
          s = film.shots[at(c.shot)];
        const sh = (v) => (v == null ? v : +(v + d).toFixed(4));
        R.events.push({
          ...e,
          shot: c.shot,
          tContact: c.contact,
          ...(e.tCause != null ? { tCause: sh(e.tCause) } : {}),
          ...(e.filmTime != null ? { filmTime: +(s.start + c.contact).toFixed(4) } : {}),
          ...(e.phases
            ? {
                phases: Object.fromEntries(
                  Object.entries(e.phases).map(([n, v]) => [n, typeof v === 'number' ? sh(v) : v]),
                ),
              }
            : {}),
        });
        for (const t of mine) {
          const { follow, ...stage } = t.stage || {};
          R.takes.push({
            ...t,
            id: k ? `${t.id}@${c.shot}` : t.id,
            event: e.id,
            shot: c.shot,
            shots: [c.shot],
            offset: c.contact - contactOf(t) / (t.rate || 1),
            ...(t.stage ? { stage } : {}),
            _cover: { of: t.id, at: at(c.shot), all: cs.map((q) => at(q.shot)) },
          });
        }
      });
      for (let k = cs.length; ; k++) {
        if (k > Math.max(...[...C.values()].map((v) => v.length))) break;
        (rounds[k] ||= { events: [], takes: [], drop: new Set() }).drop.add(e.id);
      }
    }
    if (!covered.size) return create(ctx);
    const others = takes.filter((t) => t.stage && !covered.has(find(t)?.id));
    const shift = (R, only) => ({
      ...plan,
      events: (plan.events || [])
        .filter((e) => !R.drop.has(e.id) && (!only || R.events.some((q) => q.id === e.id)))
        .map((e) => R.events.find((q) => q.id === e.id) || e),
    });
    const run = (R, only) =>
      create({
        ...ctx,
        plan: shift(R, only),
        config: {
          ...cfg,
          physicsConfig: { ...cfg.physicsConfig, takes: [...(only ? [] : [...others, ...plain]), ...R.takes] },
        },
      });
    const players = [];
    for (const [k, R] of rounds.entries()) {
      if (k && !R.takes.length) continue;
      const mv = await run(R, k > 0);
      if (!mv) continue;
      const info = new Map(R.takes.map((t) => [t.id, t._cover]));
      for (const t of mv.takes || [])
        if (info.has(t.id)) t.coverage = { of: info.get(t.id).of, shots: info.get(t.id).all.map((i) => order[i]) };
      players.push({ mv, k, info: [...info.values()] });
    }
    if (!players.length) return null;
    return join(players, film);
  };
}

function join(P, film) {
  if (P.length === 1 && !P[0].mv.takes.some((t) => t.coverage)) return P[0].mv;
  const idx = (f) =>
    typeof f === 'object' && f.shotIndex != null ? f.shotIndex : film.shotIndexAt(typeof f === 'number' ? f : f.t);
  const cat = (k) => P.flatMap((p) => p.mv[k] || []);
  const defOwner = new Map();
  for (const p of P) for (const d of p.mv.deformers || []) defOwner.set(d.id, p.mv);
  //
  const held = (p, i) => p.info.some((c) => i > c.at && !c.all.some((j) => j > c.at && j <= i));
  return {
    ...P[0].mv,
    instances: cat('instances'),
    models: Object.assign({}, ...P.map((p) => p.mv.models || {})),
    drives: [...new Set(cat('drives'))],
    planDrives: [...new Set(cat('planDrives'))],
    takes: cat('takes'),
    events: cat('events').sort((a, b) => a.t - b.t),
    burns: cat('burns'),
    deformers: cat('deformers'),
    ...(P.some((p) => p.mv.passes) ? { passes: cat('passes') } : {}),
    ...(P.some((p) => p.mv.emitters) ? { emitters: cat('emitters') } : {}),
    ...(P.some((p) => p.mv.keepOut) ? { keepOut: P.flatMap((p) => list(p.mv.keepOut)) } : {}),
    update(f, out) {
      const i = idx(f);
      for (const p of P) {
        if (!p.mv.update) continue;
        if (!p.k || p.info.some((c) => c.at === i)) p.mv.update(f, out);
        else if (held(p, i))
          p.mv.update(f, {
            set() {},
            setGroup() {},
            setMatrix() {},
            hide() {},
            setState() {},
            setJoints: (id, v) => out.setJoints(id, v),
          });
      }
    },
    effects: (f) => P.flatMap((p) => (!p.k || p.info.some((c) => c.at === idx(f)) ? p.mv.effects?.(f) || [] : [])),
    lights: (f) => P.flatMap((p) => (!p.k || p.info.some((c) => c.at === idx(f)) ? p.mv.lights?.(f) || [] : [])),
    deform: (id, ...a) => (defOwner.get(id) || P[0].mv).deform?.(id, ...a),
    channel(n, f) {
      const i = idx(f),
        own = P.find((p) => p.k && p.info.some((c) => c.at === i));
      const named = P.find((p) => (p.mv.takes || []).some((t) => String(n).startsWith(t.id + '/')));
      if (named) return named.mv.channel?.(n, f);
      if (own) {
        const v = own.mv.channel?.(n, f);
        if (v != null) return v;
      }
      return P[0].mv.channel?.(n, f);
    },
  };
}
