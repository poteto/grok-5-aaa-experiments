//
import { mad, mul, norm, sub, dot, cross, len, clamp, D2R } from '../util.js';

const xfP = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
];
const xfD = (m, p) => [
  m[0] * p[0] + m[4] * p[1] + m[8] * p[2],
  m[1] * p[0] + m[5] * p[1] + m[9] * p[2],
  m[2] * p[0] + m[6] * p[1] + m[10] * p[2],
];
const v3 = (a) => (a && a.length >= 3 ? [+a[0], +a[1], +a[2]] : null);
const JOINTS = [
  'head',
  'chest',
  'pelvis',
  'handL',
  'handR',
  'footL',
  'footR',
  'shoulderL',
  'shoulderR',
  'hipL',
  'hipR',
  'elbowL',
  'elbowR',
  'kneeL',
  'kneeR',
];

const toLocal = (R, p) => {
  const q = sub(p, R.o);
  return [dot(q, R.x), dot(q, R.y), dot(q, R.z)];
};
const toWorld = (R, p) => mad(mad(mad(R.o, R.x, p[0]), R.y, p[1]), R.z, p[2]);
const inRoom = (R, q, pad = 0) =>
  q[0] > R.min[0] - pad &&
  q[0] < R.max[0] + pad &&
  q[1] > R.min[1] - pad &&
  q[1] < 0.02 &&
  q[2] > R.min[2] - pad &&
  q[2] < R.max[2] + pad;

function models(ctx) {
  const out = [];
  for (const it of ctx.items || [])
    for (const m of [].concat(it.model || [])) if (m && m.parts && m.mesh?.positions) out.push({ it, m });
  if (!out.length)
    for (const s of ctx.built?.ship?.statics || [])
      if (s.model?.parts) out.push({ it: { id: s.id, rest: s.matrix }, m: s.model });
  return out;
}
//
const shipFin = (p) =>
  typeof p.name === 'string' && p.name.startsWith('ss-') && p.user && p.extra && p.user[0] >>> 24 === 23;

/*                                                                           */
function fixtures(list, R) {
  const cells = [];
  for (const { it, m } of list) {
    if (it.moving) continue;
    const P = m.mesh.positions,
      N = m.mesh.normals,
      I = m.mesh.indices;
    for (const p of m.parts) {
      if (!shipFin(p) || (p.user[0] & 15) !== 7) continue;
      const u = p.user[1] >>> 0,
        col = [(u & 255) / 255, ((u >> 8) & 255) / 255, ((u >> 16) & 255) / 255],
        k = p.extra[1] || 1;
      const W = (j) => {
        let w = [P[j * 3], P[j * 3 + 1], P[j * 3 + 2]];
        if (it.rest) w = xfP(it.rest, w);
        if (it.xf) w = xfP(it.xf, w);
        return toLocal(R, w);
      };
      if (p.bounds?.min) {
        const c0 = mul(mad(p.bounds.min, p.bounds.max), 0.5);
        let w = c0;
        if (it.rest) w = xfP(it.rest, w);
        if (it.xf) w = xfP(it.xf, w);
        if (len(sub(w, R.o)) > 6) continue;
      }
      const mine = [];
      const touch = (A, B) => [0, 1, 2].every((a) => A.lo[a] < B.hi[a] + 0.08 && A.hi[a] > B.lo[a] - 0.08);
      const join = (A, B) => {
        for (let a = 0; a < 3; a++) {
          A.lo[a] = Math.min(A.lo[a], B.lo[a]);
          A.hi[a] = Math.max(A.hi[a], B.hi[a]);
          A.n[a] += B.n[a];
        }
      };
      for (let i = p.start; i + 2 < p.start + p.count; i += 3) {
        const v = [W(I[i]), W(I[i + 1]), W(I[i + 2])];
        if (!inRoom(R, v[0], 0.1)) continue;
        const j = I[i];
        let n = N ? [N[j * 3], N[j * 3 + 1], N[j * 3 + 2]] : [0, 0, 0];
        if (it.rest) n = xfD(it.rest, n);
        if (it.xf) n = xfD(it.xf, n);
        const area = len(cross(sub(v[1], v[0]), sub(v[2], v[0])));
        let c = {
          lo: [0, 1, 2].map((a) => Math.min(v[0][a], v[1][a], v[2][a])),
          hi: [0, 1, 2].map((a) => Math.max(v[0][a], v[1][a], v[2][a])),
          n: mul([dot(n, R.x), dot(n, R.y), dot(n, R.z)], area),
          col,
          k,
        };
        for (let m2 = mine.length - 1; m2 >= 0; m2--)
          if (touch(mine[m2], c)) {
            join(mine[m2], c);
            c = mine[m2];
            mine.splice(m2, 1);
          }
        mine.push(c);
      }
      cells.push(...mine);
    }
  }
  return cells
    .map((c) => {
      const s = sub(c.hi, c.lo),
        mid = mul(mad(c.lo, c.hi), 0.5),
        ax = s.indexOf(Math.max(...s));
      const L = s[ax],
        e = [0, 0, 0];
      e[ax] = Math.max(0, L / 2 - 0.03);
      //
      let d = len(c.n) > 1e-3 ? norm(c.n) : null;
      const ctr = mul(mad(R.min, R.max), 0.5);
      if (!d || dot(d, sub(ctr, mid)) < 0) d = norm(sub(ctr, mid));
      return {
        a: toWorld(R, sub(mid, e)),
        b: toWorld(R, mad(mid, e)),
        dir: norm(sub(toWorld(R, d), R.o)),
        col: c.col,
        k: c.k * L,
        len: L,
      };
    })
    .filter((f) => f.len > 0.3)
    .sort((a, b) => b.k - a.k);
}

export function describe(ctx, rec, S) {
  const L = ctx.layout?.L || ctx.layout?.default || ctx.layout || {};
  const F = rec.frame || ctx.frame || { point: (p) => p, dir: (d) => d };
  const h = rec.hull,
    ship = ctx.built?.ship || {};
  const list = models(ctx);
  const rooms = [];
  const frameAt = (o) => {
    const a = o.th * D2R,
      y = [0, Math.cos(a), Math.sin(a)],
      z = [0, -Math.sin(a), Math.cos(a)];
    return {
      o: v3(F.point([o.x, y[1] * h.at(o.x), y[2] * h.at(o.x)])),
      x: norm(F.dir([1, 0, 0])),
      y: norm(F.dir(y)),
      z: norm(F.dir(z)),
    };
  };
  const prof = ctx.mods?.ship?.profile || ctx.mods?.ship?.default?.profile;
  const opening = (id) => ({ ...(L[id] || {}), ...((prof?.OPENINGS || []).find((o) => o.id === id) || {}) });
  const H = opening('hatch'),
    B = opening('bay');
  if (H.x != null && H.th != null) {
    const A = ship.airlockSpace,
      dep = H.depth ?? 2.6;
    let fr = frameAt(H),
      min = [-1.5, -dep, -1.3],
      max = [1.4, -0.3, 1.3];
    if (A?.matrix?.length === 16 && A.room?.min && A.room?.max) {
      const m = A.matrix;
      fr = {
        o: v3(F.point(xfP(m, [0, 0, 0]))),
        x: norm(F.dir(xfD(m, [1, 0, 0]))),
        y: norm(F.dir(xfD(m, [0, 1, 0]))),
        z: norm(F.dir(xfD(m, [0, 0, 1]))),
      };
      min = v3(A.room.min);
      max = v3(A.room.max);
    }
    rooms.push({ id: 'hatch', ...fr, min, max, door: [(H.len ?? 1.5) / 2, (H.w ?? 1.2) / 2], wall: 0.5 });
  }
  if (B.x != null && B.th != null) {
    const hl = (B.len ?? 1.8) / 2,
      hw = (B.w ?? 1.4) / 2,
      dep = B.depth ?? 0.5;
    rooms.push({
      id: 'bay',
      ...frameAt(B),
      min: [-hl, -Math.max(dep, 0.6), -hw],
      max: [hl, 0, hw],
      door: [hl, hw],
      wall: 0.4,
      open: true,
    });
  }
  //
  const declared = [];
  for (const e of ctx.lamps || []) {
    const l = e.l;
    if (!l || l.parent || l.on || l.attach) continue;
    let p = v3(l.position || l.at || l.pos);
    if (!p) continue;
    if (e.xf) p = xfP(e.xf, p);
    const c = Array.isArray(l.color) || l.color?.length === 3 ? v3(l.color) : [1, 1, 1];
    declared.push({ id: l.id || '', p, col: c, k: l.intensity ?? 1, range: l.range ?? 4, r: l.radius ?? 0.2 });
  }
  const lamps = [];
  rooms.forEach((R, ri) => {
    const mine = declared.filter((l) => !l.used && inRoom(R, toLocal(R, l.p), 0.3));
    mine.forEach((l) => (l.used = true));
    const total = mine.reduce((s, l) => s + l.k, 0);
    let fx = [];
    try {
      fx = fixtures(list, R).slice(0, 4);
    } catch {
      fx = [];
    }
    if (fx.length && (mine.length || !declared.length)) {
      //
      const sum = fx.reduce((s, f) => s + f.k, 0),
        pw = mine.length ? total : 1;
      for (const f of fx)
        lamps.push({ a: f.a, b: f.b, dir: f.dir, col: f.col, k: (pw * f.k) / sum, room: ri, r: 0.12 });
    } else
      for (const l of mine)
        lamps.push({ a: l.p, b: l.p, dir: [0, 0, 0], col: l.col, k: l.k, room: ri, r: Math.max(l.r, 0.15) });
  });
  for (const l of declared)
    if (!l.used)
      lamps.push({
        a: l.p,
        b: l.p,
        dir: [0, 0, 0],
        col: l.col,
        k: l.k,
        room: -1,
        r: Math.max(l.r, 0.1),
        range: l.range,
      });
  let stripped = 0;
  if (S.keepBaked !== true && rooms.length)
    for (const { m } of list)
      for (const p of m.parts) {
        if (shipFin(p) && p.name.includes('#') && p.extra[3] > 0) {
          p.extra = [p.extra[0], p.extra[1], p.extra[2], 0];
          stripped++;
        }
      }
  const crew = ctx.crew;
  const bodies = (t) => {
    if (rec.crewAll) {
      try {
        return rec.crewAll(t).filter(Boolean);
      } catch {
        return [];
      }
    }
    const out = [];
    if (!crew?.ids?.length) return out;
    for (const k of crew.ids) {
      let j;
      try {
        j = crew.joints(t, k);
      } catch {
        j = null;
      }
      if (!j?.head || !(j.pelvis || j.chest)) continue;
      const o = { id: k };
      for (const n of JOINTS) if (j[n]) o[n] = v3(F.point(j[n]));
      o.pelvis ||= o.chest;
      o.chest ||= mul(mad(o.pelvis, o.head), 0.5);
      out.push(o);
    }
    return out;
  };
  //
  const bs = L.bag?.size?.length === 3 ? L.bag.size : [0.7, 0.5, 0.42];
  const cap = (p, ax, size, alb, world) => {
    const s = [...size].sort((a, b) => b - a),
      r = Math.sqrt(s[1] * s[2]) * 0.45,
      e = Math.max(0.01, s[0] / 2 - r);
    const W = (q) => (world ? q : v3(F.point(q)));
    return [W(mad(p, ax, -e)), W(mad(p, ax, e)), r, alb];
  };
  const longAx = (size, X, Y, Z) => norm([X, Y, Z][size.indexOf(Math.max(...size))]);
  const sol = ctx.built?.soft?.solution;
  const soft = sol?.bags && sol.frames ? Object.values(sol.bags).filter((b) => b?.rec?.F?.length) : [];
  //
  const loose = [];
  for (const { it, m } of list) {
    if (
      !it.moving ||
      !it.pose ||
      !m.bounds?.min ||
      /gear|glove|tether|line|hook|rope|cable/i.test(it.id) ||
      (soft.length && /^soft\./.test(it.id)) ||
      it.o?.parent != null
    )
      continue;
    if ((crew?.ids || []).some((k) => it.id === k || it.id.endsWith('.' + k) || it.id.includes('.' + k + '.')))
      continue;
    const size = sub(m.bounds.max, m.bounds.min),
      s = [...size].sort((a, b) => b - a);
    if (s[2] < 0.15 || s[0] > 1.6) continue;
    if (loose.some((o) => it.id.startsWith(o.it.id + '.'))) continue; //
    loose.push({ it, size, c: mul(mad(m.bounds.min, m.bounds.max), 0.5) });
  }
  const props = (t) => {
    const out = [];
    for (const b of soft) {
      const fr =
        b.rec.F[
          clamp(
            Math.round((t / Math.max(sol.dur || ctx.duration || 5, 1e-3)) * (b.rec.F.length - 1)),
            0,
            b.rec.F.length - 1,
          )
        ];
      if (!fr?.p) continue;
      const size = b.spec?.size?.length === 3 ? v3(b.spec.size) : b.spec?.h?.length === 3 ? mul(b.spec.h, 2) : bs;
      const c = b.spec?.cloth?.length === 3 ? v3(b.spec.cloth) : [0.6, 0.6, 0.58];
      out.push(cap(v3(fr.p), longAx(size, v3(fr.x), v3(fr.y), v3(fr.z)), size, c));
    }
    if (!out.length)
      for (const { it, size, c } of loose.slice(0, 3)) {
        let m = null;
        try {
          m = ctx.poseOf ? ctx.poseOf(it.id, t) : null;
        } catch {}
        if (m?.length === 16)
          out.push(
            cap(
              xfP(m, c),
              longAx(size, xfD(m, [1, 0, 0]), xfD(m, [0, 1, 0]), xfD(m, [0, 0, 1])),
              size,
              [0.65, 0.64, 0.62],
              true,
            ),
          );
      }
    const fn = typeof ctx.built?.soft?.bag === 'function' ? ctx.built.soft.bag : crew?.bag;
    if (!out.length && typeof fn === 'function') {
      let q = null;
      try {
        q = fn(t);
      } catch {}
      if (q) {
        const m = q.length === 16 ? q : q.matrix?.length === 16 ? q.matrix : null;
        const p = m ? xfP(m, [0, 0, 0]) : v3(q.length === 3 ? q : q.position || q.pos || q.at || q.center);
        const size = q.size?.length === 3 ? v3(q.size) : bs;
        if (p && p.every(Number.isFinite))
          out.push(
            cap(
              p,
              m ? longAx(size, xfD(m, [1, 0, 0]), xfD(m, [0, 1, 0]), xfD(m, [0, 0, 1])) : [1, 0, 0],
              size,
              [0.6, 0.59, 0.57],
            ),
          );
      }
    }
    return out;
  };
  //
  const edge = [];
  for (let i = 0; i < 64; i++) {
    const x = h.x0 + ((h.x1 - h.x0) * i) / 63;
    let a = h.tile;
    try {
      const xx = Math.min(x, h.x1 - 1e-3);
      if (h.tileAt) a = h.tileAt(xx);
      else if (prof?.tileSpan) a = prof.tileSpan(xx)[0];
      else if (x > h.x1 - 1.5) a = 0;
    } catch {}
    edge.push(a <= 0 ? 1.2 : Math.cos(a * D2R));
  }
  return { rooms, lamps, bodies, props, edge, stripped };
}

/*                                                                              */
export function capsules(J) {
  const half = (a, b) => mul(mad(a, b), 0.5),
    out = [
      [J.pelvis, J.chest, 0.19, 0],
      [mad(J.chest, sub(J.head, J.chest), 0.55), J.head, 0.15, 0],
    ];
  const l = J.shoulderL || J.elbowL,
    r = J.shoulderR || J.elbowR,
    sp = sub(J.head, J.pelvis);
  if (l && r && len(sp) > 0.05) {
    const up = norm(sp),
      f = cross(sub(l, r), up);
    if (len(f) > 1e-3) {
      const z = norm(f),
        x = cross(up, z),
        o = mad(J.chest, z, -0.3);
      for (const k of [-0.12, 0.12]) {
        const c = mad(o, x, k);
        out.push([mad(c, up, -0.18), mad(c, up, 0.36), 0.15, 1]);
      }
    }
  }
  const limb = (a, k, b, r) => {
    if (!b) return;
    k ||= half(a, b);
    out.push([a, k, r, 0], [k, b, r * 0.85, 0]);
  };
  limb(J.shoulderL || J.chest, J.elbowL, J.handL, 0.07);
  limb(J.shoulderR || J.chest, J.elbowR, J.handR, 0.07);
  limb(J.hipL || J.pelvis, J.kneeL, J.footL, 0.1);
  limb(J.hipR || J.pelvis, J.kneeR, J.footR, 0.1);
  return out;
}

/*                                                                                                                                     */
export function sunPatches(R, sun, caps) {
  const d = [dot(sun, R.x), dot(sun, R.y), dot(sun, R.z)];
  if (d[1] < 0.03) return [];
  const top = Math.min(R.max[1], 0),
    G = 6,
    v = mul(d, -1);
  const lc = caps.map(([a, b, r, alb]) => [
    toLocal(R, a),
    toLocal(R, b),
    r,
    alb ? (alb[0] + alb[1] + alb[2]) / 3 : 0.7,
  ]);
  const f = ((2 * R.door[0] * (2 * R.door[1])) / (G * G)) * d[1];
  const gs = [0, 1, 2, 3].map(() => ({ P: [0, 0, 0], N: [0, 0, 0], e: 0, m: [] }));
  for (let i = 0; i < G; i++)
    for (let j = 0; j < G; j++) {
      const o = [(((i + 0.5) / G) * 2 - 1) * R.door[0], 0, (((j + 0.5) / G) * 2 - 1) * R.door[1]];
      let t = 1e9,
        nn = [0, 1, 0],
        w = R.wall;
      const q = mad(o, v, -top / d[1]);
      if (Math.abs(q[0]) > R.door[0] || Math.abs(q[2]) > R.door[1]) {
        //
        const tx = v[0] ? ((v[0] > 0 ? R.door[0] : -R.door[0]) - o[0]) / v[0] : 1e9,
          tz = v[2] ? ((v[2] > 0 ? R.door[1] : -R.door[1]) - o[2]) / v[2] : 1e9;
        t = Math.min(tx, tz);
        nn = tx < tz ? [-Math.sign(v[0]), 0, 0] : [0, 0, -Math.sign(v[2])];
      } else
        for (let a = 0; a < 3; a++) {
          if (Math.abs(v[a]) < 1e-6) continue;
          const ta = ((v[a] > 0 ? R.max[a] : R.min[a]) - o[a]) / v[a];
          if (ta < t) {
            t = ta;
            nn = [0, 0, 0];
            nn[a] = -Math.sign(v[a]);
          }
        }
      for (const [a, b, r, alb] of lc) {
        const ba = sub(b, a),
          oa = sub(o, a),
          bb = Math.max(dot(ba, ba), 1e-6),
          bd = dot(ba, v),
          bo = dot(ba, oa),
          dd = dot(v, oa);
        let s = Math.max((bd * bo - dd * bb) / Math.max(bb - bd * bd, 1e-6), 0);
        const c = mad(a, ba, clamp((bo + s * bd) / bb));
        s = dot(sub(c, o), v);
        const off = len(sub(mad(o, v, s), c));
        if (s > -r && off < r) {
          const th = Math.max(0, s - Math.sqrt(r * r - off * off));
          if (th < t) {
            t = th;
            nn = norm(mad(sub(mad(o, v, th), c), d, r * 0.5));
            w = alb;
          }
        }
      }
      const g = gs[(i < G / 2 ? 0 : 1) + (j < G / 2 ? 0 : 2)],
        p = mad(o, v, t);
      g.P = mad(g.P, p);
      g.N = mad(g.N, nn);
      g.e += f * w;
      g.m.push(p);
    }
  return gs.map((g) => {
    const c = mul(g.P, 1 / g.m.length),
      nn = len(g.N) > 1e-3 ? norm(g.N) : [0, 1, 0];
    const r = clamp(Math.sqrt(g.m.reduce((s, p) => s + len(sub(p, c)) ** 2, 0) / g.m.length), 0.25, 0.9);
    return { p: toWorld(R, mad(c, nn, 0.08)), n: norm(sub(toWorld(R, nn), R.o)), flux: g.e, r };
  });
}
export { toLocal, toWorld, inRoom };
