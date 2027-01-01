export const MAXC = 8;

const COLL = {
  pelvis: 'hips',
  spine1: 'hips',
  tail1: 'hips',
  spine2: 'chest',
  spine3: 'chest',
  chest: 'chest',
  neck1: 'neck',
  neck2: 'neck',
  neck3: 'neck',
  head: 'head',
};
for (const s of 'LR') {
  Object.assign(COLL, {
    [`F${s}_scap`]: 'chest',
    [`F${s}_hum`]: 'upF' + s,
    [`F${s}_rad`]: 'loF' + s,
    [`F${s}_mc`]: 'loF' + s,
    [`F${s}_toe`]: 'loF' + s,
    [`H${s}_fem`]: 'upH' + s,
    [`H${s}_tib`]: 'loH' + s,
    [`H${s}_mt`]: 'loH' + s,
    [`H${s}_toe`]: 'loH' + s,
  });
}
for (let k = 1; k < 8; k++) COLL['tail' + (k + 1)] = 'tail.' + k;

export const REF = {
  pelvis: 'pelvis',
  spine1: 'spine1',
  spine2: 'spine2',
  spine3: 'spine3',
  chest: 'chest',
  neck1: 'neck1',
  neck2: 'neck2',
  neck3: 'neck3',
  head: 'head',
  jaw: 'jaw',
};
for (const s of 'RL') {
  Object.assign(REF, {
    ['eye' + s]: 'eye' + s,
    [`ear${s}1`]: 'ear' + s,
    [`ear${s}2`]: 'earTip' + s,
    [`F${s}_scap`]: 'scapula' + s,
    [`F${s}_hum`]: 'humerus' + s,
    [`F${s}_rad`]: 'radius' + s,
    [`F${s}_mc`]: 'metacarpus' + s,
    [`F${s}_toe`]: 'ftoe' + s,
    [`H${s}_fem`]: 'femur' + s,
    [`H${s}_tib`]: 'tibia' + s,
    [`H${s}_mt`]: 'metatarsus' + s,
    [`H${s}_toe`]: 'htoe' + s,
  });
}
for (let i = 0; i < 8; i++) REF['tail' + (i + 1)] = 'tail' + i;
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function makeContact(world, B, ground, user, TF = [], mats, parts) {
  const C = {
    read: null,
    regions: null,
    amount: 1,
    auto: true,
    ground: null,
    groundAmount: 0.85,
    lift: 0,
    contacts: [],
    at: null,
    ...(user || {}),
  };
  const NB = B.length,
    names = B.map((b) => b.name),
    maps = new WeakMap(),
    buf = { c: null };
  const ev = (world.fox.contactEvents || []).filter((e) => e.kind === 'nose' || e.kind === 'impact');
  const buried = (t) => {
    let k = 0;
    for (const e of ev)
      if ((e.depth ?? 0.3) > 0.1) k = Math.max(k, ss(e.t0 - 0.08, e.t0, t) * (1 - ss(e.t1 - 0.05, e.t1 + 0.25, t)));
    return k;
  };
  const partK = names.map((n) => (/_mc|_mt|_toe|_rad|_tib/.test(n) ? 0.15 : /^(head|jaw|ear|eye)/.test(n) ? 0.3 : 1));
  const T = TF.length,
    tv = new Float32Array(4 * Math.max(T, 1));
  C.tufts = TF.map((q) => ({ ...q, bone: names[q.bone] }));
  let mem = null,
    tried = false,
    physOn = true;
  const bake = () => {
    tried = true;
    const ph = world.physics;
    if (typeof ph?.bakeCoatContact !== 'function' || !T) return;
    if (typeof parts === 'string' ? /(^|,)-?coat\b/.test(parts) : parts?.coat === false) return;
    try {
      const t0 = performance.now();
      const f = {
        n: T,
        root: new Float32Array(3 * T),
        tip: new Float32Array(3 * T),
        normal: new Float32Array(3 * T),
        loft: new Float32Array(T),
        bone: new Uint16Array(T),
        gain: new Float32Array(T),
        shaft: new Float32Array(T),
      };
      TF.forEach((q, i) => {
        const nm = names[q.bone],
          p = q.root;
        f.root.set(q.root, 3 * i);
        f.tip.set(q.tip, 3 * i);
        f.normal.set(q.normal, 3 * i);
        f.loft[i] = q.loft;
        f.bone[i] = q.bone;
        f.gain[i] = /^(ear|eye)/.test(nm)
          ? 0
          : nm === 'jaw'
            ? 0.4
            : nm === 'head'
              ? 0.65
              : 0.75 + 0.25 * Math.sin(p[0] * 60 + Math.sin(p[1] * 45) * 2) * Math.sin(p[2] * 55 + p[1] * 40);
        f.shaft[i] = /_rad|_mc|_tib|_mt|_toe/.test(nm) ? 0.7 : 0;
      });
      const off = (x, z, t) => world.snow?.offset?.(x, z, t) || 0,
        tI = world.fox.impact?.t;
      const surface = (x, z, t, dx = 0, dz = 0) =>
        ground(x, z) +
        Math.max(
          off(x, z, t),
          off(x, z, tI != null && buried(t) > 0 ? tI - 0.05 : t - 0.35),
          0.5 * (off(x + dx, z + dz, t) + off(x, z, t)),
        );
      const r = ph.bakeCoatContact(f, mats, { surface, hz: 12, keep: 0.75, spread: 0.045, share: 0.7 });
      const use = (m) => {
        if (typeof m?.read !== 'function') return;
        const o = m.read(0, new Float32Array(4 * T)) || tv;
        for (let i = 0; i < o.length; i++) if (!Number.isFinite(o[i])) throw new Error('non-finite tuft contact');
        mem = m;
        C.source = 'bakeCoatContact';
        C.bakeStats = { ...(m.stats || {}), tufts: T, ms: Math.round(performance.now() - t0) };
        const sw = world.probeFeatures?.['physics.coat'];
        if (sw)
          world.probeFeatures['physics.coat'] = (on) => {
            physOn = !!on;
            sw(on);
          };
      };
      if (r?.then) r.then(use).catch((e) => console.warn('[hero] coat contact bake failed', e));
      else use(r);
    } catch (e) {
      mem = null;
      console.warn('[hero] coat contact bake failed', e);
    }
  };
  const take = (o) => {
    if (o && o !== tv) tv.set(o.subarray ? o.subarray(0, 4 * T) : o.slice(0, 4 * T));
  };
  function fillTufts(t, S) {
    tv.fill(0);
    let own = false;
    try {
      if (S.read) {
        take(S.read(t, tv));
        own = true;
      } else if (S.auto && S.ground == null) {
        if (!tried) bake();
        if (mem) {
          if (physOn) take(mem.read(t, tv));
          own = true;
        }
      }
    } catch (e) {
      tv.fill(0);
      mem = null;
      C.read = null;
      C.source = 'ground';
      console.warn('[hero] tuft contact failed', e);
      own = false;
    }
    const R = typeof S.regions === 'function' ? S.regions(t) : S.regions;
    if (R)
      for (let i = 0; i < T; i++) {
        const q = R[names[TF[i].bone]];
        if (!q) continue;
        const o = 4 * i;
        if (q.shear) for (let k = 0; k < 3; k++) tv[o + k] = q.shear[k];
        if (q.compression != null) tv[o + 3] = q.compression;
      }
    return own || !!R;
  }
  function physics(t, out) {
    const ph = world.physics;
    if (!ph || ph.mode === 'fallback') return false;
    const V = typeof ph.get === 'function' ? ph.get() : ph,
      clip = V?.clip || ph.clip || (ph.channels ? ph : null);
    const ch = clip?.channels?.['soft.coat'];
    if (ph.isOn && !ph.isOn('soft.coat')) return false;
    if (ch && clip.sample) {
      let map = maps.get(ch);
      if (!map) {
        const items = (ch.meta || clip.channels['soft.sectors']?.meta)?.items || [],
          of = {};
        items.forEach((m, i) => (of[m.collider ?? m.name ?? m] = i));
        if (typeof ph.colliders === 'function')
          for (const q of ph.colliders(t)) if (of[q.name] != null) for (const b of q.bones || []) of[b] ??= of[q.name];
        map = names.map((n) => of[n] ?? of[COLL[n]] ?? of[REF[n]] ?? -1);
        maps.set(ch, map);
      }
      if (buf.c?.length !== ch.width) buf.c = new Float32Array(ch.width);
      const D = clip.sample('soft.coat', t, buf.c);
      for (let b = 0; b < NB; b++) {
        const i = map[b];
        if (i < 0) continue;
        const o = 12 * i,
          l = Math.hypot(D[o], D[o + 1], D[o + 2]);
        if (l > 1e-6) out.set([D[o] / l, D[o + 1] / l, D[o + 2] / l, D[o + 3]], 12 * b + 4);
        for (let k = 0; k < 3; k++) out[12 * b + 9 + k] = D[o + 4 + k] * 0.4;
      }
      return true;
    }
    if (typeof ph.coat === 'function' && ph.provider?.api?.coat && !ph.bakeCoatContact && ph.colliders) {
      let any = false;
      for (const q of ph.colliders(t)) {
        const k = ph.coat(q.name, t)?.compression;
        if (k == null) continue;
        any = true;
        names.forEach((n, b) => {
          if (COLL[n] === q.name || q.bones?.includes(n) || q.bones?.includes(REF[n]))
            out.set([0, 1, 0, k * partK[b]], 12 * b + 4);
        });
      }
      return any;
    }
    return false;
  }
  function fill(t, inert, uf, at, enable = true) {
    for (let b = 0; b < NB; b++) {
      inert.fill(0, 12 * b + 4, 12 * b + 12);
      inert[12 * b + 3] = partK[b];
    }
    if (!enable) {
      tv.fill(0);
      return [0, 0, 0, 0];
    }
    const S = C.at ? { ...C, ...C.at(t) } : C,
      list = [...(S.contacts || [])];
    let auto = 0,
      explicit = S.ground != null;
    const own = fillTufts(t, S),
      g = Math.min(1, S.amount ?? 1) * (own && !S.read && mem ? 0.85 : 1);
    if (own) for (let i = 0; i < 4 * T; i++) tv[i] = Number.isFinite(tv[i]) ? tv[i] * g : 0;
    if (own && !S.read && mem && physOn) auto = 0.6 * (S.groundAmount ?? 0.85) * (1 - buried(t));
    if (S.auto && !explicit && !own) {
      auto = (S.groundAmount ?? 0.85) * (1 - buried(t));
      let ok = false;
      try {
        ok = physics(t, inert);
      } catch (e) {
        ok = false;
      }
      if (ok) auto = 0;
      else if (world.physics) {
        const pr = world.physics.get?.()?.probe || (world.physics.provider && world.physics) || world.physics;
        if (typeof pr.contacts === 'function')
          for (const c of pr.contacts(t) || []) {
            if (!c.pos || !c.normal || !(c.pressure > 0)) continue;
            list.push({
              point: c.pos,
              normal: c.normal,
              reach: Math.max(0.08, 2 * Math.sqrt((c.area || 0.002) / Math.PI)),
              amount: ss(20, 600, c.pressure),
            });
          }
        if (list.length) auto = 0;
      }
      for (let b = 0; b < NB; b++) inert[12 * b + 7] *= 1 - buried(t);
    }
    let n = 0;
    for (const c of list) {
      if (n >= MAXC) break;
      const o = at + 12 * n,
        k = c.amount ?? 1;
      if (c.center) uf.set([c.center[0], c.center[1], c.center[2], c.radius, 0, 0, 0, k, 1, 0, 0, 0], o);
      else {
        const l = Math.hypot(...c.normal) || 1,
          [x, y, z] = [...c.normal].map((v) => v / l),
          p = c.point;
        uf.set(
          [
            x,
            y,
            z,
            p ? x * p[0] + y * p[1] + z * p[2] : c.d || 0,
            ...(p || [0, 0, 0]),
            k,
            0,
            p ? c.reach || 0 : 0,
            0,
            0,
          ],
          o,
        );
      }
      n++;
    }
    return [S.amount ?? 1, n, auto, explicit ? S.ground : (S.lift ?? 0), explicit ? 1 : 0];
  }
  function groundAt(b, x, z, t) {
    const ph = world.physics;
    const sf = typeof ph?.surface === 'function' ? ph.surface(x, z, t) : ph?.ground?.surface?.(x, z, t);
    if (Number.isFinite(sf)) return sf;
    const pr = ph && (ph.get?.()?.probe || ph);
    let g = typeof pr?.ground === 'function' ? pr.ground(x, z, t) : undefined;
    if (g && typeof g === 'object') g = g.height ?? g.y;
    return Number.isFinite(g) ? g : ground(x, z);
  }
  return {
    C,
    fill,
    groundAt,
    values: tv,
    prepare: () => {
      if (!tried && C.auto) bake();
    },
  };
}
