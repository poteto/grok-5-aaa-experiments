//
export function cutShots(plan, cut) {
  if (!cut || cut === 'full') return null;
  const want =
    cut === 'checkpoint' || cut === true
      ? plan.buildFirst?.length
        ? plan.buildFirst
        : plan.shots.filter((s) => s.buildFirst).map((s) => s.id)
      : typeof cut === 'string'
        ? cut.split(/[+;| ]+/)
        : cut;
  const keep = plan.shots.filter((s) => want.includes(s.id)).map((s) => s.id);
  return keep.length && keep.length < plan.shots.length ? keep : null;
}

export function cutPlan(plan, ids) {
  const from = {},
    to = {};
  let a = 0,
    b = 0;
  for (const s of plan.shots) {
    from[s.id] = a;
    a += s.duration;
    if (ids.includes(s.id)) {
      to[s.id] = b;
      b += s.duration;
    }
  }
  const gated = [...new Set(plan.shots.flatMap((s) => Object.keys(s.effects || {})))];
  const tracked = [...new Set(plan.shots.flatMap((s) => Object.keys(s.tracks || {})))];
  const only = (l) => l && l.filter((i) => ids.includes(i));
  const shots = plan.shots
    .filter((s) => ids.includes(s.id))
    .map((s) => ({
      ...s,
      start: to[s.id],
      clock: s.clock ?? from[s.id],
      ...(s.beats && typeof s.beats === 'object' && !Array.isArray(s.beats)
        ? {
            beats: Object.fromEntries(
              Object.entries(s.beats).map(([k, v]) => [
                k,
                typeof v === 'number' ? +(v - from[s.id] + to[s.id]).toFixed(4) : v,
              ]),
            ),
          }
        : {}),
    }));
  const hero = shots[shots.length - 1];
  //
  const dead = new Set(gated.filter((k) => !shots.some((s) => k in (s.effects || {}))));
  const par = new Map((plan.groups || []).map((g) => [g.id, g.parent]));
  const off = (id) => {
    for (let q = id, n = 0; q != null && n < 64; q = par.get(q), n++) if (dead.has(q)) return true;
    return false;
  };
  const live = (l) =>
    l.filter((x) => !dead.has(x.id) && !off(x.group) && !(x.shots && !x.shots.some((i) => ids.includes(i))));
  const L = Object.fromEntries(
    ['masses', 'lights', 'sparks', 'links'].filter((k) => plan[k]).map((k) => [k, live(plan[k])]),
  );
  return {
    ...plan,
    ...L,
    shots,
    duration: b,
    cuts: shots.slice(1).map((s) => s.start),
    thumbTime: hero.start + hero.duration * (hero.hero ?? 0.5),
    buildFirst: only(plan.buildFirst),
    events: (plan.events || [])
      .map((e) => keepCovered(e, shots, from))
      .filter((e) => e.shot == null || ids.includes(e.shot))
      .map((e) =>
        e.filmTime != null && e.shot in to
          ? { ...e, filmTime: +(e.filmTime - from[e.shot] + to[e.shot]).toFixed(4) }
          : e,
      ),
    cut: {
      shots: ids,
      gated,
      tracked,
      source: {
        events: plan.events || [],
        shots: plan.shots.map((s) => ({ id: s.id, start: from[s.id], duration: s.duration })),
        duration: a,
      },
    },
  };
}

//
function keepCovered(e, shots, from) {
  if (e.shot == null || shots.some((s) => s.id === e.shot)) return e;
  for (const s of shots) {
    const c = [].concat(s.coverage || []).find((c) => c?.of === e.id && Number.isFinite(c.contact));
    if (c)
      return {
        ...e,
        shot: s.id,
        tContact: c.contact,
        ...(e.filmTime != null ? { filmTime: from[s.id] + c.contact } : {}),
      };
  }
  return e;
}

const within = (list, ids) => (list == null ? list : [].concat(list).filter((i) => ids.includes(i)));
const trim = (list, ids) =>
  (list || []).flatMap((e) => {
    if (!e?.shots) return [e];
    const s = within(e.shots, ids);
    return s.length ? [{ ...e, shots: s }] : [];
  });

export function cutAssembly(asm, cut) {
  if (!cut) return asm;
  const ids = cut.shots;
  let instances = trim(asm.instances, ids).map((i) =>
    i.shots && i.shots.length === ids.length ? (({ shots, ...r }) => r)(i) : i,
  );
  //
  const have = new Set(instances.map((i) => i.id));
  instances = instances.map((i) =>
    i.variantOf != null && !have.has(i.variantOf)
      ? (({ variantOf, ...r }) => (have.add(variantOf), { ...r, id: variantOf, wasId: i.id }))(i)
      : i,
  );
  const ren = new Map(instances.filter((i) => i.wasId).map((i) => [i.wasId, i.id]));
  instances = instances.map((i) => (ren.has(i.group) ? { ...i, group: ren.get(i.group) } : i));
  const sites = asm.sites
    ?.filter((s) => {
      const l = s.shots?.length ? s.shots : s.fitShots;
      return !l?.length || l.some((i) => ids.includes(i));
    })
    .map((s) => ({
      ...s,
      ...(s.shots ? { shots: within(s.shots, ids) } : {}),
      ...(s.fitShots ? { fitShots: within(s.fitShots, ids) } : {}),
      ...(ren.has(s.instance) ? { instance: ren.get(s.instance) } : {}),
    }));
  return {
    ...asm,
    instances,
    ...(sites ? { sites } : {}),
    ...(asm.shifts ? { shifts: trim(asm.shifts, ids) } : {}),
    ...(asm.effects ? { effects: trim(asm.effects, ids) } : {}),
    ...(asm.lights ? { lights: trim(asm.lights, ids) } : {}),
  };
}

export function cutTakes(list, cut) {
  if (!cut) return list;
  const src = cut.source.shots,
    id = (k) => (Number.isInteger(k) ? src[k]?.id : k);
  return list.flatMap((t) => {
    const home = t.shot ?? [].concat(t.shots ?? [])[0];
    if (home == null || t.staged) return [t];
    const h = id(home),
      sh = t.shots != null ? within([].concat(t.shots).map(id), cut.shots) : null;
    if (!sh && !cut.shots.includes(h)) return [];
    if (sh && !sh.length) return [];
    const o = { ...t, ...(t.shot != null ? { shot: h } : {}), ...(sh ? { shots: sh } : {}) };
    if (h != null && !cut.shots.includes(h)) return [];
    const b = t.hero?.baked,
      s0 = src.find((s) => s.id === h)?.start ?? 0;
    let s1 = 0;
    for (const s of src) {
      if (s.id === h) break;
      if (cut.shots.includes(s.id)) s1 += s.duration;
    }
    if (b?.start != null) o.hero = { ...t.hero, baked: { ...b, start: b.start - s0 + s1 } };
    if (Array.isArray(t.seams))
      o.seams = t.seams.map((q) => (typeof q.ready === 'number' ? { ...q, ready: q.ready - s0 + s1 } : q));
    return [o];
  });
}
