import { createAnim, NCH } from './anim.js';
import { attach as __attach } from './scale-course.js';
import { COURSE as __COURSE } from '../film/scale-plan.js';
import { buildHandSpars } from './hide-hand.js';
import { buildMembrane } from './membrane.js';
import { createRenderer, fallbackTissue } from './render.js';
import { NB, NX, pre } from './skel.js';
import { physicsHooks, applySecondary, measureContacts, measureTail, NSOFT } from './secondary.js';
import { BONES, BI } from './rig.js';
import { createMotion } from './motion.js';
import { qrot, sub, len, clamp } from './m.js';
import * as skin from './skin.js';
import { hornPrep, hornWgsl, setHornState } from './horn-detail.js';
import * as tissue from './tissue.js';
import { createFlesh, NFLESH } from './flesh.js';
import { bodyFollow, widenFlesh } from './body-follow.js';
import { createGather } from './wing-gather.js';
import { fetchWingClear, wingClear } from './wing-clear.js';
import { takeCreature, endCreature } from '../fast/creature/start.js';

import { loadAsset as __loadAsset } from '../engine/util.js';
async function load(name) {
  return __loadAsset(new URL('./assets/' + name, import.meta.url));
}

export function adaptFlight(film, duration, ground, beats, wp) {
  if (!film) return null;
  const X = Object.assign({}, film, film.flight || {});
  if (typeof film.path !== 'function') return null;
  const P = (t) => film.path(clamp(t, -2, duration + 2));
  let eMin = 1e9,
    eMax = -1e9,
    bMax = 0,
    TD = X.touchdown,
    TO = X.liftoff,
    fd = -1,
    fo = -1,
    prev = 0;
  const looks = [];
  for (let t = 0; t <= duration; t += 0.05) {
    const s = P(t);
    if (Number.isFinite(s.effort)) {
      eMin = Math.min(eMin, s.effort);
      eMax = Math.max(eMax, s.effort);
    }
    if (Number.isFinite(s.bank)) bMax = Math.max(bMax, Math.abs(s.bank));
    const g = s.grounded || 0;
    if (fd < 0 && g > 0.05 && prev <= 0.05) fd = t;
    if (fd >= 0 && fo < 0 && prev >= 0.95 && g < 0.95) fo = t;
    prev = g;
    if (s.lookAt) {
      const l = looks[looks.length - 1];
      if (l && t - l.end < 0.1 && len(sub(l.target, s.lookAt)) < 30) {
        l.end = t;
      } else looks.push({ start: t, end: t + 0.05, target: Array.from(s.lookAt) });
    }
  }
  if (fd >= 0 && fo >= 0) {
    let t = fo;
    while (t < duration + 2 && (P(t).grounded || 0) > 0.05) t += 0.05;
    fo = Math.min(t, fo + 0.8);
  }
  const perch = X.perch || film.perch;
  let pc =
    perch && perch.position
      ? { position: Array.from(perch.position), heading: perch.heading || perch.forward, contacts: perch.contacts }
      : null;
  if (!Number.isFinite(TD) && fd >= 0) TD = fd;
  if (!Number.isFinite(TO) && fo >= 0) TO = fo;
  if (Number.isFinite(TD) && fo < 0 && !Number.isFinite(TO)) TO = duration + 6;
  if (Number.isFinite(TD) && !pc) {
    const s = P(Math.min(duration, TD + 1)).position;
    pc = { position: [s[0], ground(s[0], s[2]), s[2]] };
  }
  if (pc && wp?.contacts && Math.hypot(wp.position[0] - pc.position[0], wp.position[2] - pc.position[2]) < 15)
    pc = { position: Array.from(wp.position), heading: pc.heading || wp.heading || wp.forward, contacts: wp.contacts };
  if (!pc && wp?.contacts && Number.isFinite(TD))
    pc = { position: Array.from(wp.position), heading: wp.heading || wp.forward, contacts: wp.contacts };
  if (pc && !pc.heading && Number.isFinite(TD)) {
    const s = P(clamp((TD + Math.min(TO, duration)) / 2, 0, duration));
    if (s.forward) pc.heading = Array.from(s.forward);
  }
  return {
    exact: typeof film.flight?.position === 'function' || typeof film.center === 'function',
    position:
      typeof film.flight?.position === 'function'
        ? (t) => Array.from(film.flight.position(t))
        : (t) => {
            const s = P(t);
            if (s.center) return Array.from(s.center);
            const g = clamp(s.grounded || 0);
            return [s.position[0], s.position[1] + 4.4 * g, s.position[2]];
          },
    strokes: X.strokes,
    dive: X.dive,
    touchdown: TD,
    liftoff: TO,
    perch: pc,
    look: X.look || looks.filter((l) => l.end - l.start > 0.3),
    beats: X.beats || beats || [],
    effort: typeof X.effort === 'function' ? X.effort : eMax - eMin > 0.2 ? (t) => P(t).effort : undefined,
    bank: typeof X.bank === 'function' ? X.bank : bMax > 0.05 ? (t) => P(t).bank : undefined,
  };
}

export function subject(t, film) {
  if (film.__creature) return film.__creature(t);
  const q = film.path(t);
  return {
    position: q.center || [q.position[0], q.position[1] + 4.3 * (q.grounded || 0), q.position[2]],
    radius: 17 - 5 * (q.grounded || 0),
  };
}

export { DRAGON_PARAMS as params } from '../lod/dragon/index.js';
export async function init(E) {
  const W = E.W || {},
    duration = E.duration || 30;
  const gfn = W.ground || W.height;
  const ground = gfn
    ? (x, z) => {
        const h = gfn.call(W, x, z);
        return Number.isFinite(h) ? h : 0;
      }
    : () => 0;
  const gn = W.groundNormal;
  const workerP = takeCreature();
  const clearP = fetchWingClear();
  const beats = E.film?.beats || E.film?.meta?.beats;
  const flight = adaptFlight(E.film, duration, ground, beats, W.perch);
  let preWork = await workerP;
  let body, tis, spars, KS, tailR;
  if (preWork) {
    ({ body, tis, spars, KS, tailR } = preWork);
    spars.claws = (i) => spars.attr1[i * 4] > 0.9;
    setHornState(preWork.hornState.layer0, preWork.hornState.ready);
  } else {
    [body, tis] = await Promise.all([
      Promise.resolve(skin.buildBody(load)),
      tissue.buildTissue ? tissue.buildTissue(load) : null,
    ]);
    tailR = measureTail(body);
  }
  const tAnim0 = performance.now();
  const A = createAnim({ tailR, flight, duration, ground, groundNormal: gn ? (x, z) => gn.call(W, x, z) : null });
  const tAnimMs = performance.now() - tAnim0;
  const __H = __attach(__COURSE, E.film, A, ground, BONES, BI, E.physics);
  const __A = __H
    ? {
        sample: (t, X, ch) => __H.pose(t, A.sample(t, X, ch), ch),
        state: (t) => __H.state(t, A.state(t)),
        subject: (t) => __H.subject(t, A.subject(t)),
        pose: (t) => __H.rawPose(t, A.pose(t)),
        occluders: (t) => __H.occluders(t, A.occluders(t)),
      }
    : A;
  if (E.film) E.film.__creature = __A.subject;
  const tMem0 = performance.now();
  const mem = buildMembrane(body, !!tis, tis, preWork?.memPre);
  if (!preWork) spars = buildHandSpars(body);
  if (skin.isClaw) body.claws = (i) => skin.isClaw(body, i);
  measureContacts(A, [body, spars]);
  const tMemMs = performance.now() - tMem0;
  if (!preWork) KS = hornPrep(widenFlesh(skin.buildSkin(body, spars)));
  const tGath0 = performance.now();
  const gather = createGather(A, mem, KS, spars, preWork?.gatherCache);
  const tGathMs = performance.now() - tGath0;
  const tRen0 = performance.now();
  const R = createRenderer(
    E,
    KS,
    spars,
    gather ? gather.mem : mem,
    tis || fallbackTissue(),
    hornWgsl(skin.SKIN_WGSL),
    A.origin,
    preWork?.render,
  );
  if (gather) gather.attach(E, R);
  if (E.caster) E.caster(R.caster);
  const tRenMs = performance.now() - tRen0;
  preWork = body = tis = spars = KS = null;
  const X = new Float32Array(NX),
    Xp0 = new Float32Array(NX),
    Xq = new Float32Array(NX),
    ch = new Float32Array(NCH),
    chp0 = new Float32Array(NCH);
  const cur = new Float32Array(mem.count * 8),
    old = new Float32Array(mem.count * 8);
  const slot = [
    { t: NaN, X, ch, m: cur, s: new Float32Array(NSOFT), f: new Float32Array(NFLESH) },
    { t: NaN, X: Xp0, ch: chp0, m: old, s: new Float32Array(NSOFT), f: new Float32Array(NFLESH) },
  ];
  const tFl0 = performance.now();
  const FL = createFlesh(A, duration, NCH);
  bodyFollow(A).wrapMembrane(mem);
  const tFlMs = performance.now() - tFl0;
  (globalThis.__x ||= {}).creatureMain = {
    animMs: Math.round(tAnimMs),
    memMs: Math.round(tMemMs),
    gatherMs: Math.round(tGathMs),
    renderMs: Math.round(tRenMs),
    fleshMs: Math.round(tFlMs),
  };
  const WC = wingClear(await clearP, mem);
  (globalThis.__x ||= {}).wingClear = !!WC;
  const evaluate = (q, t) => {
    A.sample(t, q.X, q.ch);
    applySecondary(A, H, t, q.X, q.ch, q.s);
    FL(t, q.f);
    WC?.pose(t, q.X);
    mem.solve(
      q.X,
      q.ch,
      q.m,
      A.gridG,
      A.lands && t > A.TD - 5 && t < A.TO + 6 ? 0 : null,
      gather ? gather.hides(q.ch) : 0,
    );
    WC?.sheet(t, q.X, q.m);
    q.t = t;
  };
  const bx = (Xf, n, tail) => {
    const bi = BI[n],
      j = bi * 8,
      r = qrot([Xf[j], Xf[j + 1], Xf[j + 2], Xf[j + 3]], pre(Xf, bi, tail ? BONES[bi].tail : BONES[bi].head));
    return [r[0] + Xf[j + 4] + A.origin[0], r[1] + Xf[j + 5] + A.origin[1], r[2] + Xf[j + 6] + A.origin[2]];
  };
  const bounds = { center: __A.subject(0).position, radius: 22 };
  const feetB = [
    ['toesL', 'hindL'],
    ['toesR', 'hindR'],
    ['wristL', 'foreL'],
    ['wristR', 'foreR'],
  ];
  let H = {};
  const chq = new Float32Array(NCH),
    mq = new Float32Array(mem.count * 8);
  return {
    wingClear: WC,
    kept: __H
      ? {
          state(t) {
            const s = A.state(t);
            A.sample(t, Xq);
            s.face = s.head;
            s.wash = s.downwash;
            s.head = s.face.position;
            s.headDir = s.face.forward;
            s.downwash = s.wash.strength;
            s.chest = bx(Xq, 'chest', true);
            s.tail = bx(Xq, 'tail14', true);
            s.wingL = s.wingtips[0];
            s.wingR = s.wingtips[1];
            s.feet = feetB.map(([b, id]) => {
              const c = s.contacts.find((c) => c.id === id);
              return { id, position: c ? c.position : bx(Xq, b), contact: c ? c.load : 0 };
            });
            return s;
          },
        }
      : null,
    carry: __H,
    bounds,
    mass: A.mass,
    pose: __A.pose,
    motion: createMotion(A, duration, () => H, NCH),
    contacts: A.contacts,
    contactShapes: A.contactShapes,
    skeleton: BONES.map((b) => ({ name: b.name, parent: b.parent, head: b.head, tail: b.tail, radius: b.r })),
    membrane: {
      count: mem.count,
      index: mem.index,
      sample(t) {
        __A.sample(t, Xq, chq);
        mem.solve(Xq, chq, mq, A.gridG, A.lands && t > A.TD - 5 && t < A.TO + 6 ? 0 : null);
        const o = new Float32Array(mem.count * 3);
        for (let i = 0; i < mem.count; i++) for (let k = 0; k < 3; k++) o[i * 3 + k] = mq[i * 8 + k] + A.origin[k];
        return o;
      },
    },
    events: A.events,
    occluders: __A.occluders,
    subject: __A.subject,
    touchdown: A.lands ? A.TD : null,
    liftoff: A.lands ? A.TO : null,
    state(t) {
      const s = __A.state(t);
      __A.sample(t, Xq);
      s.face = s.head;
      s.wash = s.downwash;
      s.head = s.face.position;
      s.headDir = s.face.forward;
      s.downwash = s.wash.strength;
      s.chest = bx(Xq, 'chest', true);
      s.tail = bx(Xq, 'tail14', true);
      s.wingL = s.wingtips[0];
      s.wingR = s.wingtips[1];
      s.feet = feetB.map(([b, id]) => {
        const c = s.contacts.find((c) => c.id === id);
        return { id, position: c ? c.position : bx(Xq, b), contact: c ? c.load : 0 };
      });
      return s;
    },
    async ready() {
      const pendingReady = R.ready();
      try {
        H = physicsHooks(E);
        if (H.membraneLoad) A.setMembraneLoad(H.membraneLoad);
        if (Object.values(H).some(Boolean)) for (const t of [0, duration / 2, duration]) evaluate(slot[0], t);
      } catch (err) {
        H = {};
        E.ctx?.warn?.('creature: ignoring physics results: ' + err);
      }
      slot[0].t = slot[1].t = NaN;
      await pendingReady;
    },
    update(f) {
      const t = f.t;
      const tp = f.continuous && Number.isFinite(f.prevT) && Math.abs(f.prevT - t) < 0.25 ? f.prevT : t;
      const s = __A.subject(t);
      bounds.center = s.position;
      bounds.radius = 22;
      if (slot[0].t === tp && tp !== t) slot.reverse();
      const [c, p] = slot;
      if (c.t !== t) evaluate(c, t);
      if (tp === t) {
        R.upload(c.X, c.X, c.ch, c.ch, c.m, c.m, c.s, c.s, c.f, c.f);
        return;
      }
      if (p.t !== tp) evaluate(p, tp);
      R.upload(c.X, p.X, c.ch, p.ch, c.m, p.m, c.s, p.s, c.f, p.f);
    },
    stats: () => R.stats,
    look: R.look,
    dispose: () => {
      endCreature();
      R.dispose();
    },
  };
}
