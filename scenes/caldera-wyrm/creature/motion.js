import { BONES, BI } from './rig.js';
import { add, sub, len, mix3, qrot, qinv, clamp } from './m.js';
import { NX, pre } from './skel.js';
import { applySecondary, PADS, NSOFT } from './secondary.js';

export function createMotion(A, duration, hooks = () => ({}), channels = 35) {
  const X = new Float32Array(NX),
    ch = new Float32Array(channels),
    soft = new Float32Array(NSOFT);
  const q = (b) => [X[b * 8], X[b * 8 + 1], X[b * 8 + 2], X[b * 8 + 3]],
    tr = (b) => [X[b * 8 + 4], X[b * 8 + 5], X[b * 8 + 6]];
  const at = (b, p) => add(add(qrot(q(b), pre(X, b, p)), tr(b)), A.origin);
  const th = BONES[BI.thighR].head,
    sh = BONES[BI.humerusR].head,
    hb = BONES[BI.head];
  const hipB = [0, th[1], th[2]],
    chestB = [0, sh[1], sh[2]];
  const headB = [0, hb.head[1], hb.head[2] + (hb.tail[2] - hb.head[2]) * (1.3 / 2.9)];
  let padB = PADS.map((b, j) => (j < 2 ? mix3(BONES[b].head, BONES[b].tail, 0.35) : BONES[b].head.slice())),
    ground = null;
  const events = [];
  const ev = (kind, a, b, key) => {
    a = clamp(a, 0, duration);
    b = clamp(b, 0, duration);
    if (b - a > (kind === 'flight' ? 0.5 : 0.1))
      events.push(key === undefined ? { kind, start: a, end: b } : { kind, start: a, end: b, key });
  };
  if (A.lands) {
    A.sample(A.restT, X);
    const cs = A.contacts(A.restT).slice(0, 4);
    padB = PADS.map((b, j) => (cs[j]?.planted ? qrot(qinv(q(b)), sub(sub(cs[j].position, A.origin), tr(b))) : padB[j]));
    ground = cs.reduce((s, c) => s + c.position[1], 0) / cs.length;
    const hind = A.events.filter((e) => /^hind/.test(e.id || ''));
    const on = Math.min(...hind.filter((e) => e.kind === 'contact').map((e) => e.t)),
      off = Math.max(...hind.filter((e) => e.kind === 'release').map((e) => e.t));
    const mid = (on + off) / 2,
      l0 = on - 2.6,
      l1 = Math.min(on + 2.6, mid),
      o0 = Math.max(off - 2.0, mid),
      o1 = off + 2.6;
    ev('flight', 0, l0);
    ev('landing', l0, l1, on);
    ev('launch', o0, o1, off);
    ev('flight', o1, duration);
  } else ev('flight', 0, duration);
  const H = (n) => [BI[n], BONES[BI[n]].head],
    E = (n) => [BI[n], BONES[BI[n]].tail],
    M = (n) => [BI[n], mix3(BONES[BI[n]].head, BONES[BI[n]].tail, 0.5)];
  const table = [
    ['hip', BI.pelvis, hipB],
    ['chest', BI.chest, chestB],
    ['head', BI.head, headB],
    ['tailBase', ...H('tail1')],
    ['tailMid', ...H('tail8')],
    ['tailTip', ...E('tail14')],
    ['neckMid', ...M('neck4')],
    ['spineMid', ...M('spine')],
  ];
  for (const [s, x, j] of [
    ['R', '', 1],
    ['L', '2', 0],
  ])
    table.push(
      ['wingMid' + x, ...H('wrist' + s), 2 + j],
      ['wingTip' + x, ...E('f1c' + s)],
      ['foot' + x, PADS[j], padB[j], j],
      ['knee' + x, ...H('shin' + s)],
      ['frontFoot' + x, PADS[2 + j], padB[2 + j], 2 + j],
    );
  return {
    size: { torso: len(sub(hipB, chestB)), span: 2 * Math.abs(BONES[BI.f1cR].tail[0]), mass: A.mass },
    events,
    ground,
    meta: { nearSide: 'right' },
    forces: A.forces,
    pose(t) {
      A.sample(t, X, ch);
      applySecondary(A, hooks(), t, X, ch, soft);
      const o = {};
      for (const [n, b, p, pad] of table) {
        const w = at(b, p);
        o[n] = pad === undefined ? w : add(w, [soft[64 + pad * 4], soft[65 + pad * 4], soft[66 + pad * 4]]);
      }
      return o;
    },
  };
}
