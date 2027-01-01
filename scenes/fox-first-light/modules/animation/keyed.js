import * as FH from '../force/hooks.js';

import { add, sub, dot, cross, norm, qFromTo, qMul, qRot } from '../../engine/math.js';
import { makeMotion, writeBone } from '../../engine/rig.js';
import { BEATS as B } from '../../world/layout.js';
import { loadTake } from '../creature/keyed/body.js';
import { playTake, mToQ, xp, xd } from '../creature/keyed/track.js';
import { BONES, BI, MARKS } from '../creature/keyed/canon.js';
import { REF } from '../creature/contact.js';

const LEGS = ['FL', 'FR', 'HL', 'HR'];
export async function build({ skel, H, duration, pose, legacy }) {
  if (pose) return legacy();
  const T = (globalThis.__keyedTake = await loadTake()),
    P = playTake(T),
    meta = T.meta;
  const c01 = (t, k) => Math.min(1, Math.max(0, P.chan(t, k)));
  const cache = new Map(),
    own = (t) => {
      let m = cache.get(t);
      if (!m) {
        if (cache.size > 48) cache.clear();
        cache.set(t, (m = P.matrices(t)));
      }
      return m;
    };
  const inv = Object.fromEntries(Object.entries(REF).map(([a, b]) => [b, BI[a]]));
  inv.lidL = BI.head;
  inv.lidR = BI.head;
  const NB = skel.bones.length;
  const ds = [];
  for (const e of meta.contactEvents)
    if (e.kind === 'paw' && (e.t1 < 8.973 || e.t0 > 14.039) && e.t1 - e.t0 > 0.1) {
      const b = BI[e.leg + '_toe'],
        q = xp(P.matrices((e.t0 + e.t1) / 2), b, [BONES[b].head[0], 0, BONES[b].head[2]]);
      ds.push(H(q[0], q[2]) + 0.04 - q[1]);
    }
  ds.sort((a, b) => a - b);
  const sink = ds.length ? Math.min(0.05, Math.max(-0.02, 0.068 - ds[ds.length >> 1])) : 0;
  const map = skel.bones.map((r) => {
    const i = inv[r.name],
      b = BONES[i];
    if (/^(head|jaw|eye|lid)/.test(r.name)) {
      const h = BONES[BI.head],
        h0 = skel.bones[skel.index.head];
      return {
        i: /^eye/.test(r.name) || r.name === 'jaw' ? i : BI.head,
        al: qFromTo(sub(h0.tail, h0.head), sub(h.tail, h.head)),
        a: h.head,
        r: h0.head,
      };
    }
    return {
      i,
      al: qFromTo(sub(r.tail, r.head), sub(b.tail, b.head)),
      a: /toe/.test(r.name)
        ? [b.head[0], r.head[1] - sink, b.head[2]]
        : /^meta/.test(r.name)
          ? [b.head[0], b.head[1] - sink * 0.5, b.head[2]]
          : b.head,
      r: r.head,
    };
  });
  const matrices = (t, out = new Float32Array(16 * NB)) => {
    const m = own(t),
      Q = [];
    for (let k = 0; k < NB; k++) {
      const { i, al, a, r } = map[k];
      const q = (Q[i] ||= mToQ(m, 16 * i));
      writeBone(out, k, qMul(q, al), xp(m, i, a), r);
    }
    return out;
  };
  const com = (t) => [P.chan(t, 'com.x'), P.chan(t, 'com.y'), P.chan(t, 'com.z')];
  const events = meta.contactEvents,
    breaths = meta.breathEvents || [];
  const flow = (t) => {
    let f = 0;
    for (const e of breaths) {
      const u = (t - e.t) / e.duration;
      if (u > 0 && u < 1) f = Math.max(f, e.strength * Math.sin(Math.PI * u) ** 1.5);
    }
    return f;
  };
  const MO = meta.beats.moments;
  const phase = (t) =>
    t < B.stalkEnd
      ? 'stalk'
      : t < B.listenEnd
        ? 'listen'
        : t < B.crouchEnd
          ? 'crouch'
          : t < MO.liftOff
            ? 'launch'
            : t < MO.impact
              ? 'flight'
              : t < MO.headClear
                ? 'dive'
                : t < MO.shakeStop
                  ? 'shake'
                  : t < B.restEnd
                    ? 'rest'
                    : 'trot';
  const MASS = 5.5,
    W = MASS * 9.81;
  const loads = (t, l) => {
    const w = LEGS.map((g) => c01(t, 'w:' + g));
    const s = w.reduce((a, b) => a + b, 0);
    return s > 0.01 ? ((W * w[l]) / Math.max(1, s)) * (l < 2 ? 1.05 : 0.95) : 0;
  };
  const noseEv = events.find((e) => e.kind === 'nose'),
    paws = events.filter((e) => e.kind === 'paw');
  let last = null;
  function evaluate(t) {
    if (last && last.t === t) return last.e;
    const m = own(t),
      c = com(t),
      a = com(t - 0.02),
      b = com(t + 0.02),
      h = P.chan(t, 'heading'),
      contacts = [];
    for (const e of paws) {
      if (e.t0 > t) break;
      if (t < e.t1)
        contacts.push({
          kind: 'paw',
          leg: e.leg,
          x: e.x,
          y: H(e.x, e.z),
          z: e.z,
          radius: 0.03,
          depth: 0.03,
          strength: 0.4,
          force: loads(t, LEGS.indexOf(e.leg)),
        });
    }
    if (noseEv && t >= noseEv.t0 && t < noseEv.t1)
      contacts.push({
        kind: 'nose',
        x: noseEv.x,
        y: noseEv.y,
        z: noseEv.z,
        radius: 0.07,
        depth: noseEv.depth,
        strength: 1,
      });
    const e = {
      root: [c[0], H(c[0], c[2]), c[2]],
      com: c,
      velocity: c.map((_, k) => (b[k] - a[k]) / 0.04),
      head: xp(m, BI.head, MARKS.head),
      nose: xp(m, BI.head, MARKS.nose),
      mouth: xp(m, BI.head, MARKS.mouth),
      headFwd: norm(xd(m, BI.head, sub(MARKS.nose, BONES[BI.head].head))),
      breath: flow(t),
      contacts,
      fwd: [Math.cos(h), 0, Math.sin(h)],
      phase: phase(t),
      snowOnHead: c01(t, 'snow'),
      shake: c01(t, 'shake'),
    };
    last = { t, e };
    return e;
  }
  const channels = (t) => ({
    blinkL: c01(t, 'blinkL'),
    blinkR: c01(t, 'blinkR'),
    pupil: P.chan(t, 'pupil'),
    breath: c01(t, 'inhale'),
  });
  const grip = meta.grip || [-0.012, -0.004, 0],
    gp = add(MARKS.mouth, grip),
    gd = norm(meta.gripDir || [0.75, -0.1, 0.65]);
  const t0 = meta.preyT ?? 11.35;
  const prey = {
    size: { len: 0.14, r: 0.034, tail: 0.07, mass: 0.08 },
    at: (t) => {
      if (t < t0) return null;
      const m = own(t);
      return { p: xp(m, BI.head, gp), d: norm(xd(m, BI.head, gd)), v: Math.min(1, (t - t0) / 0.08), held: true };
    },
  };
  const out = {
    matrices,
    evaluate,
    channels,
    prey,
    loads,
    mass: MASS,
    keep: meta.keep || [{ t0: 9.86, t1: 14.8, fade: 0.4 }],
    cues: meta.cues || [],
    beats: meta.beats,
    contactEvents: events,
    breathEvents: breaths,
    impact: meta.impact,
  };
  const inner = makeMotion(skel, out, { H, duration, source: 'custom' });
  out.targets = (t) => {
    const G = inner.targets(t);
    LEGS.forEach((l, i) => {
      const g = G.legs[l];
      g.loadN = loads(t, i);
      g.load = g.loadN / W;
      g.clearance = g.sole[1] - H(g.sole[0], g.sole[2]);
    });
    G.prey = prey.at(t);
    return G;
  };
  return FH.afold('perf', out, { T, P, H, skel, duration, BONES, BI, MARKS, xp, xd, own });
}
