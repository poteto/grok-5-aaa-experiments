//
import { mad, sub, mul, len, norm, cross } from '../util.js';
import { xf, crewAt, crewIds, bagAt, worn, thin, sceneCharBox, charKind, hullOf } from './fit.js';

const mid = (a, b, t = 0.5) => mad(a, sub(b, a), t);
const has = (p) => p && p.length >= 3;

/*                                               */
export function suitCaps(J) {
  const out = [],
    add = (a, b, r) => {
      if (has(a) && has(b)) out.push([a, b, r]);
    };
  const pel = J.pelvis || J.hips || J.chest,
    ch = J.chest || (J.head && pel ? mid(pel, J.head, 0.55) : pel),
    hd = J.head || ch;
  if (!has(pel)) return out;
  const up = len(sub(hd, pel)) > 0.05 ? norm(sub(hd, pel)) : [0, 1, 0];
  add(mad(pel, up, -0.02), mad(ch, up, 0.08), 0.2);
  add(mad(hd, up, -0.03), mad(hd, up, 0.04), 0.16);
  //
  const l = J.shoulderL || J.elbowL,
    r = J.shoulderR || J.elbowR;
  if (has(l) && has(r)) {
    const f = cross(sub(l, r), up);
    if (len(f) > 1e-3) {
      const z = norm(f),
        x = cross(up, z),
        o = mad(ch, z, -0.29);
      for (const s of [-0.11, 0.11]) {
        const c = mad(o, x, s);
        add(mad(c, up, -0.16), mad(c, up, 0.36), 0.15);
      }
    }
  }
  for (const s of ['L', 'R']) {
    const sh = J['shoulder' + s] || ch,
      ha = J['hand' + s],
      el = J['elbow' + s] || (ha && mid(sh, ha));
    if (ha) {
      add(sh, el, 0.08);
      add(el, ha, 0.07);
    }
    const hp = J['hip' + s] || pel,
      ft = J['foot' + s],
      kn = J['knee' + s] || (ft && mid(hp, ft));
    if (ft) {
      add(hp, kn, 0.11);
      add(kn, ft, 0.095);
    }
  }
  return out;
}

/*                                                                        */
function boxCaps(c, ax, e) {
  const [A, B, C] = [0, 1, 2].sort((i, j) => e[j] - e[i]);
  const P = (da, db) => mad(mad(c, ax[A], da), ax[B], db);
  let out;
  if (e[B] > e[C] * 1.3) {
    const r = Math.max(0.02, e[C] * 0.5),
      w = Math.max(0, e[B] / 2 - r),
      h = Math.max(0, e[A] / 2 - r);
    out = [
      [P(-h, -w), P(h, -w), r],
      [P(-h, w), P(h, w), r],
    ];
  } else {
    const r = Math.max(0.02, ((e[C] + e[B]) / 4) * 0.95),
      h = Math.max(0, e[A] / 2 - r * 0.8);
    out = [[P(-h, 0), P(h, 0), r]];
  }
  out.box = { c, ax, e };
  return out;
}
const ID = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
const ofModel = (b, M) => {
  const sc = Math.hypot(M[0], M[1], M[2]) || 1;
  return boxCaps(
    xf(M, mid(b.min, b.max)),
    [0, 4, 8].map((k) => norm([M[k], M[k + 1], M[k + 2]])),
    mul(sub(b.max, b.min), sc),
  );
};
const ofWorld = (b) => boxCaps(mid(b.min, b.max), ID, sub(b.max, b.min));
const SOFT = /bag|sack|pouch|ctb|cushion|pillow|duffel|stow/i,
  HARD = /shelf|tray|rack|plate|tool|driver|unit|battery/i;
//
const RIGID =
  /frame|upright|bracket|mount|post|rail|handle|buckle|latch|clip|bar\b|strut|cradle|holder|stand\b|box|case|crate|locker|bin\b|metal|rigid|hard/i;
const last = (s) => String(s).split(/[./]/).pop();
const rigid = (T) =>
  HARD.test(T.kind || '') ||
  RIGID.test(T.kind || '') ||
  RIGID.test(last(T.name)) ||
  (!T.soft && HARD.test(last(T.name)));

/*                                                                                                                                      */
export function occluders(rec, scene, i, shot) {
  const ids = crewIds(rec);
  const bare = (s) => String(s).replace(shot.id + '/', '');
  const skip = (s) => {
    const n = bare(s);
    return thin(n) || /glove|hand/i.test(n) || worn(n, ids) || /^ship/.test(n);
  };
  const sized = (e) => {
    const q = e.slice().sort((a, b) => b - a);
    return q[1] >= 0.12 && q[0] <= 3;
  };
  const HZ = 10,
    nS = Math.max(2, Math.ceil(shot.duration * HZ) + 1);
  let fr = null;
  const frames = () =>
    (fr ||= Array.from({ length: nS }, (_, k) =>
      scene.frameAt(shot.start + Math.min(k / HZ, shot.duration - 1e-3), i),
    ));
  const tracks = [],
    hosted = new Set(),
    chars = scene?.characters || [];
  const add = (name, kind, soft, T, body = false, inst = 0) => {
    if (T.some(Boolean)) tracks.push({ name, kind, soft, T, body, inst });
  };
  //
  for (const d of scene?.deformers || []) {
    if (d.shots && !d.shots.includes(shot.id)) continue;
    if (d.host) hosted.add(d.host);
    if (d.character && chars.length) continue;
    const n = String(d.host || d.id);
    if (skip(n) || d.kind === 'tube' || d.kind === 'strap' || tracks.length >= 6) continue;
    const I = d.host && scene.get?.(d.host);
    let b0 = null;
    try {
      b0 = scene.boundsAt(d.id, frames()[nS >> 1]) || scene.boundsAt(d.id, frames()[0]);
    } catch {}
    if (!b0?.min || !sized(sub(b0.max, b0.min))) continue;
    const mb = I?.model?.bounds;
    add(
      bare(n),
      '',
      true,
      frames().map((f) => {
        try {
          if (I && mb && !d.character && scene.visibleAt(I.id, f)) {
            const M = scene.poseAt(I.id, f);
            if (M && sized(sub(mb.max, mb.min))) return ofModel(mb, M);
          }
          const b = scene.boundsAt(d.id, f);
          return b?.min ? ofWorld(b) : null;
        } catch {
          return null;
        }
      }),
      false,
      Number.isInteger(I?.index) ? I.index + 1 : 0,
    );
  }
  for (const I of scene?.instances || []) {
    if (tracks.length >= 8) break;
    if (
      !I.moving ||
      I.still ||
      I.castShadow === false ||
      !I.model?.bounds ||
      (I.shots && !I.shots.includes(shot.id)) ||
      hosted.has(I.id) ||
      skip(I.id)
    )
      continue;
    if (chars.length && (I.spec?.character || I.charHost)) continue;
    if (!sized(sub(I.model.bounds.max, I.model.bounds.min))) continue;
    add(
      bare(I.id),
      '',
      false,
      frames().map((f) => {
        try {
          return scene.visibleAt(I.id, f) ? ofModel(I.model.bounds, scene.poseAt(I.id, f)) : null;
        } catch {
          return null;
        }
      }),
      false,
      Number.isInteger(I.index) ? I.index + 1 : 0,
    );
  }
  for (const c of chars) {
    try {
      if (!c.in(i) || skip(String(c.id)) || tracks.length >= 8) continue;
      const B = sceneCharBox(rec, c),
        kind = charKind(rec, c);
      if (B) {
        if (!sized(sub(B.max, B.min)) || /shelf|tray|rack|plate/i.test(kind + ' ' + c.id)) continue;
        add(
          bare(c.id),
          kind,
          true,
          frames().map((f) => {
            const M = c.matrixAt(i, f.local);
            return M ? ofModel(B, M) : null;
          }),
          false,
          c.inst || 0,
        );
      } else
        add(
          bare(c.id),
          kind,
          true,
          frames().map((f) => {
            try {
              const k = c.capsulesAt(i, f.local, 12);
              return k?.length ? k.map((q) => [q.a, q.b, q.r]) : null;
            } catch {
              return null;
            }
          }),
          !ids.length,
        );
    } catch {}
  }
  const useBag = !tracks.length && !!bagAt(rec, shot.duration / 2);
  //
  const H = hullOf(rec.hull),
    goods = [];
  try {
    const S = [];
    for (let k = 0; k <= 10; k++) {
      const t = (shot.duration * k) / 10;
      S.push({ t, k: Math.min(nS - 1, Math.round(t * HZ)), J: crewAt(rec, t), b: bagAt(rec, t) });
    }
    const squeezed = S.some((s) => s.b && (s.b.squash > 0.02 || SOFT.test(s.b.kind)));
    const hands = (J) => [J.handL, J.handR].filter(has);
    const touch = (box, p) => {
      const q = sub(p, box.c);
      let d2 = 0;
      for (let a = 0; a < 3; a++) {
        const o = Math.max(0, Math.abs(q[0] * box.ax[a][0] + q[1] * box.ax[a][1] + q[2] * box.ax[a][2]) - box.e[a] / 2);
        d2 += o * o;
      }
      return Math.sqrt(d2);
    };
    let matched = false;
    for (const T of tracks) {
      if (T.body || !T.T.find(Boolean)?.box) continue;
      let near = 0,
        isBag = 0,
        inside = 0,
        n = 0;
      for (const s of S) {
        const box = T.T[s.k]?.box;
        if (!box) continue;
        n++;
        if (H.off(box.c) < -0.1) inside++;
        if (s.J.some((J) => hands(J).some((p) => touch(box, p) < 0.15))) near++;
        if (s.b && len(sub(s.b.p, box.c)) < 0.3) isBag++;
      }
      if (!n) continue;
      const label = T.kind + ' ' + T.name;
      //
      const partOf = !T.soft && tracks.some((o) => o !== T && o.soft && T.name.startsWith(o.name + '.'));
      if (rigid(T) || partOf) continue;
      const named = SOFT.test(label);
      const main = isBag > n / 2;
      if (main) matched = true;
      const soft = named || (main && squeezed) || (T.soft && !HARD.test(label) && near > 0 && inside > n / 2);
      if (soft && (near > 0 || main || inside > n / 2)) goods.push({ T, rank: (main ? 100 : 0) + near });
    }
    if (!matched && S.some((s) => s.b && (squeezed || (!HARD.test(s.b.kind) && H.off(s.b.p) < -0.1))))
      goods.push({ bag: true, rank: 200 });
    goods.sort((a, b) => b.rank - a.rank);
    goods.length = Math.min(goods.length, 2);
    for (const g of goods) if (g.T) g.T.good = true;
  } catch {
    goods.length = 0;
  }
  const at = (T, t) => {
    const x = Math.min(Math.max(t * HZ, 0), nS - 1),
      k = Math.min(Math.floor(x), nS - 2),
      u = x - k,
      A = T[k],
      B = T[k + 1];
    if (!A) return null;
    if (!B || B.length !== A.length) return A;
    const o = A.map((c, j) => [mid(c[0], B[j][0], u), mid(c[1], B[j][1], u), c[2] + (B[j][2] - c[2]) * u]);
    if (A.box && B.box)
      o.box = {
        c: mid(A.box.c, B.box.c, u),
        ax: A.box.ax.map((a, j) => norm(mid(a, B.box.ax[j], u))),
        e: mid(A.box.e, B.box.e, u),
      };
    return o;
  };
  const fn = (t) => {
    const out = [];
    for (const J of crewAt(rec, t)) {
      const caps = suitCaps(J);
      if (caps.length) out.push({ caps, body: true, inside: !!J.inside });
    }
    for (const T of tracks) {
      const caps = at(T.T, t);
      if (caps) out.push({ caps, soft: T.soft, body: T.body, good: !!T.good });
    }
    if (useBag) {
      const b = bagAt(rec, t);
      if (b) out.push({ caps: boxCaps(b.p, b.ax || ID, b.s), good: goods.some((g) => g.bag) });
    }
    for (const o of out) {
      let c = [0, 0, 0];
      for (const [a, b] of o.caps) c = mad(c, mid(a, b), 1 / o.caps.length);
      o.c = c;
      o.r = 0;
      for (const [a, b, r] of o.caps) o.r = Math.max(o.r, Math.max(len(sub(a, c)), len(sub(b, c))) + r);
    }
    return out;
  };
  fn.props = tracks.length + (useBag ? 1 : 0);
  fn.goods = (t) =>
    goods
      .map((g) => {
        if (g.T) return at(g.T.T, t)?.box;
        const b = bagAt(rec, t);
        return b && { c: b.p, ax: b.ax || ID, e: b.s };
      })
      .filter(Boolean);
  //
  const crewInst = [];
  if (goods.length) {
    //
    for (const T of tracks)
      if (!T.good && T.inst && (!T.soft || rigid(T)) && goods.some((g) => g.T)) crewInst.push(T.inst);
    const mine = (id) => worn(bare(id), ids);
    for (const c of chars)
      try {
        if (c.in(i) && c.inst && mine(c.id) && !crewInst.includes(c.inst)) crewInst.push(c.inst);
      } catch {}
    for (const I of scene?.instances || [])
      if (
        I.moving &&
        Number.isInteger(I.index) &&
        (!I.shots || I.shots.includes(shot.id)) &&
        mine(I.id) &&
        !crewInst.includes(I.index + 1)
      )
        crewInst.push(I.index + 1);
  }
  fn.crewInst = crewInst;
  fn.goodNames = goods.map((g) => (g.T ? g.T.name : 'bag'));
  return fn;
}
