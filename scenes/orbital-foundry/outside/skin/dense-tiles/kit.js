import { rng, r4, cellHash, clamp, mix, ss, n2 } from './util.js';
import { seatOf, variant, seatBody } from './seat.js';
import { FORM, describe, bodyLevel, jointLevel, knotLevel, taperZ } from './gen.js';
export const LEVELS = 4;

export const ERRORS = [0, 0.0021, 0.0036, 0.006];
const w3 = (w, a, b, c) => (w < 1 ? mix(a, b, w) : mix(b, c, w - 1));
export function makeKit(o = {}) {
  const F = { ...FORM, ...(o.form || {}) };
  const P = F.P,
    RC = P / Math.sqrt(3),
    hw = F.gap / 2;
  const shapes = [],
    byKey = new Map();
  const errors = o.errors || ERRORS;
  const add = (key, make, meta = {}) => {
    if (byKey.has(key)) return byKey.get(key);
    const src = make();
    if (!src) {
      byKey.set(key, null);
      return null;
    }
    const s = { id: shapes.length, key, cache: [], ...meta };
    s.level = (l) => (s.cache[l] ||= Object.assign(src(l), { error: errors[l] }));
    Object.defineProperty(s, 'levels', { get: () => [0, 1, 2, 3].map(s.level), enumerable: true });
    shapes.push(s);
    byKey.set(key, s);
    return s;
  };
  const body = (key, spec, meta) =>
    add(
      key,
      () => {
        const D = describe({ ...spec, form: F });
        return D && ((l) => bodyLevel(D, l));
      },
      { type: 'body', spec, ...meta },
    );
  const knots = [1, 0, 1, 0, 1, 0];
  const gv = F.seat ? 0.2 : 0.14;
  const gapsFor = (R) => [0, 1, 2, 3, 4, 5].map(() => hw * (1 - gv + 2 * gv * R()));
  const crowns = [0.9, -0.7, 0.4, -0.3, 1.3, -1.1, 0.15, 0.65];
  const NV = o.variants ?? (F.seat ? 8 : 8);
  const runOf = (i, mask) => {
    const S = variant(
      i,
      F,
      0,
      mask.map((q) => (F.Q.rich ? (q * F.Q.open) / 3 : (q * F.Q.open) / 2)),
    );
    return add(
      `run${i}.${mask.join('')}`,
      () => (l) => (l < 3 ? seatBody(S, F, l) : bodyLevel(describe({ form: F }), l)),
      { type: 'body', spec: S, cls: 'hex' },
    );
  };
  const plain = (i) =>
    F.seat
      ? (() => {
          const S = variant(i, F);
          return add('hex' + i, () => (l) => (l < 3 ? seatBody(S, F, l) : bodyLevel(describe({ form: F }), l)), {
            type: 'body',
            spec: S,
            cls: 'hex',
          });
        })()
      : body(
          'hex' + i,
          (() => {
            const R = rng(100 + i);
            return { seed: 100 + i, gap: gapsFor(R), crown: crowns[i % 8], knots };
          })(),
          { cls: 'hex' },
        );
  const nicked = (i) =>
    body(
      'nick' + i,
      (() => {
        const R = rng(200 + i),
          n = 1 + (i % 3),
          damage = [];
        for (let k = 0; k < n; k++)
          damage.push({
            edge: (i + k * 2 + (k > 1 ? 1 : 0)) % 6,
            t: 0.25 + 0.5 * R(),
            len: 0.014 + 0.008 * R(),
            bite: 0.006 + 0.003 * R(),
            depth: 0.003 + 0.0012 * R(),
            seed: 900 + i * 7 + k,
          });
        return { seed: 200 + i, gap: gapsFor(R), crown: crowns[(i + 3) % 8], knots, damage };
      })(),
      { cls: 'nick' },
    );
  const chipped = (corner, size, v) =>
    body(
      `chip${corner}.${size}.${v}`,
      (() => {
        const R = rng(300 + corner * 50 + size * 10 + v),
          seed = 700 + size * 5 + v + corner * 20,
          u = size / 2;
        const at =
          v & 1 ? { edge: corner, t: 0.35 + 0.3 * R() } : { angle: (corner * Math.PI) / 3 + (R() - 0.5) * 0.12 };
        let q;
        if (v === 3)
          q = { len: 0.045 + 0.03 * u, bite: 0.005 + 0.003 * u, depth: 0.003 + 0.002 * u, burn: true, out: 0.4 };
        else if (v === 2) q = { len: 0.05 + 0.03 * u, bite: 0.014 + 0.012 * u, depth: 0.008 + 0.008 * u, out: 0.1 };
        else {
          const len = 0.026 + 0.024 * u + 0.004 * R();
          q = { len: v ? len : len * 1.3, bite: len * (v ? 0.5 : 0.42), depth: 0.004 + 0.003 * u, out: v ? 0.15 : 0.1 };
        }
        const damage = [{ ...at, ...q, seed }];
        if (v !== 3 && size > 0)
          damage.push({
            edge: (corner + 2) % 6,
            t: 0.3 + 0.4 * R(),
            len: 0.018,
            bite: 0.008,
            depth: 0.0035,
            seed: 800 + size + v,
          });
        return { seed: 300 + size + v * 3, gap: gapsFor(R), crown: crowns[(size + v) % 8], knots, damage };
      })(),
      { cls: 'chip' },
    );
  const jspec = (cls, v) => {
    const R = rng(500 + cls * 40 + v);
    if (F.seat)
      return {
        seed: 500 + cls * 40 + v,
        form: F,
        recess: 0,
        tufts: 0,
        burn: cls >= 2 ? 1 : 0,
        depth:
          cls === 1
            ? (0.0026 + 0.0003 * v) * F.Q.deep
            : cls === 2
              ? (0.0045 + 0.0007 * v) * F.Q.deep
              : cls === 3
                ? (0.0075 + 0.0008 * v) * F.Q.deep
                : 0.0002 + 0.0002 * v,
      };
    return {
      seed: 500 + cls * 40 + v,
      form: F,
      recess: cls === 2 ? 1 : cls === 3 ? 2 : 0,
      tufts: cls === 1 ? 2 + (v & 1) : cls === 0 ? v % 2 : 1,
      depth: F.feltDepth * (0.45 + 0.3 * v + 0.25 * R()),
    };
  };
  const joint = (cls, v, ends) =>
    add(
      `j${cls}.${v}.${ends[0]}${ends[1]}`,
      () => {
        const spec = { ...jspec(cls, v), len: RC, width: F.gap, ends };
        return (l) => jointLevel(spec, l);
      },
      { type: 'joint', width: F.gap },
    );
  const knot = (v) => add('k' + v, () => (l) => knotLevel({ seed: 40 + v, form: F }, l), { type: 'knot' });
  return { F, shapes, errors, plain, runOf, nicked, chipped, joint, jspec, knot, body, custom: add, NV };
}
function isKnot(q, P) {
  const RC = P / Math.sqrt(3);
  return (
    (Math.abs(q[0] - RC) < 1e-3 && Math.abs(q[1]) < 1e-3) ||
    (Math.abs(q[0] + RC / 2) < 1e-3 && Math.abs(Math.abs(q[1]) - P / 2) < 1e-3)
  );
}
/* 
                                                                                                              
                                                             
 */
export function damageField(B, cells, wear, amount = 1, forced = []) {
  const C = [];
  if (amount > 0 && B.edge && !B.full) {
    const span = 5,
      n = Math.max(1, Math.floor(B.u1 / span));
    for (const sg of [-1, 1]) {
      const Q = Array.from({ length: n }, (_, i) => ({ i, h: r4(cellHash(i, sg + 5, B.seed + 4242)) })).sort(
        (a, b) => a.h[0] - b.h[0],
      );
      const count = Math.round(n * w3(wear, 0, 0.25, 0.7) * amount);
      for (const [r, { i, h }] of Q.slice(0, count).entries()) {
        const u = (i + 0.2 + 0.6 * h[1]) * span,
          v = sg * (B.edge(u) - 0.3 - h[2] * 1.0);
        C.push({ u, v, r: 0.3 + 0.1 * h[3], p: 0.22, burn: r % 2 === 1 });
      }
    }
  }
  for (const c of cells) if (c.chip) C.push({ u: c.u, v: c.v, r: 0.6, p: 0 });
  const hit = (c) => {
    for (const q of forced)
      if (Math.abs(c.x - q[0]) < 0.11 && Math.abs(c.th - q[1]) < 1.6)
        return { k: q[2] ?? 1, size: q[3] ?? 2, v: q[4] ?? 0 };
    if (c.chip) {
      const h = r4(cellHash(c.i, c.j, B.seed + 78)),
        size = c.chip.size < 0.01 ? 0 : c.chip.size < 0.015 ? 1 : 2;
      return { k: c.chip.corner % 6, size, v: size > 0 && h[0] < 0.5 ? 2 : h[1] < 0.3 ? 1 : 0 };
    }
    for (const q of C)
      if (q.p) {
        const d = Math.hypot(c.u - q.u, c.v - q.v) / q.r;
        if (d > 1) continue;
        const h = r4(cellHash(c.i, c.j, B.seed + 77));
        if (h[0] < q.p * (1 - 0.6 * d * d))
          return {
            k: Math.floor(h[1] * 6) % 6,
            size: h[2] < 0.45 ? 0 : h[2] < 0.85 || wear < 1.5 ? 1 : 2,
            v: q.burn && h[3] < 0.8 ? 3 : h[3] < 0.6 ? 0 : 1,
          };
      }
    return null;
  };
  const near = (c) => {
    let m = 0;
    for (const q of C) m = Math.max(m, 1 - Math.hypot(c.u - q.u, c.v - q.v) / (q.r * 2));
    return m;
  };
  return { hit, near, clusters: C };
}
/* 
                                                                     
                                                                                                                        
 */
export function place(kit, B, cells, o = {}) {
  const F = kit.F,
    P = B.P,
    RC = P / Math.sqrt(3),
    wear = o.wear ?? 1;
  const TW = o.taper ?? 0.07,
    base = B.thick * (1 - (o.edgeLow ?? 0.4)),
    gk = F.gap / (o.gap ?? F.gap);
  const drop = o.lip === null ? base : Math.max(base, B.thick - (o.lip ?? F.lip));
  const list = [],
    taken = new Map(),
    key = (i, j) => i * 4096 + j;
  const runs = new Map(),
    jk = (m) => Math.round(m[0] * 40) + ',' + Math.round(m[1] * 40),
    vk = (q) => Math.round(q[0] * 50) + ',' + Math.round(q[1] * 50);
  if (F.seat && F.Q.rich && o.hot?.run && F.Q.open > 0) {
    const E2 = new Map(),
      V2 = new Map();
    for (const c of cells) {
      if (!c.full || !c.edges || o.hot.run(c, c.u, c.v, 0.5) <= 0) continue;
      for (const E of c.edges) {
        if (E.open || !E.nb) continue;
        const k = jk(E.mid);
        if (E2.has(k)) continue;
        const w = o.hot.run(c, E.mid[0], E.mid[1], 0.24);
        if (w <= 0) continue;
        const r = r4(cellHash(Math.round(E.mid[0] * 40), Math.round(E.mid[1] * 40), B.seed + 3301));
        const e = {
          k,
          a: vk(E.a),
          b: vk(E.b),
          t: [key(c.i, c.j), key(E.nb[0], E.nb[1])],
          r,
          w: 0.6 * w + 0.4 * o.hot.run(c, E.mid[0], E.mid[1], 0.06),
        };
        E2.set(k, e);
        for (const v of [e.a, e.b]) {
          if (!V2.has(v)) V2.set(v, []);
          V2.get(v).push(e);
        }
      }
    }
    const used = new Set(),
      per = new Map(),
      free = (e) => !used.has(e.a) && !used.has(e.b) && e.t.every((t) => (per.get(t) || 0) < 2);
    const seeds = [...E2.values()]
      .filter((e) => e.w > 0.7 && e.r[0] < 0.18)
      .sort((x, y) => y.w + y.r[0] - (x.w + x.r[0]));
    for (const s0 of seeds) {
      if (!free(s0)) continue;
      const want = 2 + Math.floor(s0.r[1] * 2.5),
        path = [s0],
        cnt = new Map(s0.t.map((t) => [t, 1]));
      let v = s0.r[2] < 0.5 ? s0.a : s0.b,
        cur = s0;
      while (path.length < want) {
        const nx = (V2.get(v) || []).filter(
          (e) =>
            e !== cur &&
            !path.includes(e) &&
            !used.has(e.a === v ? e.b : e.a) &&
            e.t.every((t) => (cnt.get(t) || 0) < 2 && (per.get(t) || 0) + (cnt.get(t) || 0) < 2),
        );
        if (!nx.length) break;
        nx.sort((x, y) => y.w + 1.2 * y.r[3] - (x.w + 1.2 * x.r[3]));
        cur = nx[0];
        path.push(cur);
        v = cur.a === v ? cur.b : cur.a;
        for (const t of cur.t) cnt.set(t, (cnt.get(t) || 0) + 1);
      }
      if (path.length < 2) continue;
      const peak = s0.r[3] < 0.35 ? 2 : 3,
        at = Math.floor(s0.r[2] * path.length);
      path.forEach((e, i) => {
        const d = Math.abs(i - at),
          lv = Math.max(
            1,
            Math.min(
              peak,
              peak -
                (d > 1 ? 1 : 0) -
                (e.r[1] < 0.3 ? 1 : 0) -
                ((i === 0 || i === path.length - 1) && path.length > 2 ? 1 : 0),
            ),
          );
        runs.set(e.k, lv);
        used.add(e.a);
        used.add(e.b);
        for (const t of e.t) per.set(t, (per.get(t) || 0) + 1);
      });
    }
  }
  const openOf = (m) => runs.get(jk(m)) || 0;
  const stats = { tiles: 0, edge: 0, chips: 0, nicks: 0, joints: 0, knots: 0, custom: 0 };
  const dmg = damageField(B, cells, wear, o.chips ?? 1, o.forceChip || []);
  const nickK = o.nicks ?? 1;
  const K = clamp(F.strength ?? 1, 0, 2.5);
  const stepK = (o.steps ?? 1) * (0.3 + 0.7 * K);
  const stepOf = (c) => {
    if (!(stepK > 0) || !c.full) return 0;
    const F0 = o.stepAt;
    if (F0) {
      const dd = Math.hypot((c.i - F0.i) * 0.87, c.j - F0.j),
        h = r4(cellHash(c.i, c.j, B.seed + 607));
      if (c === F0 || (dd < 1.6 && h[0] < 0.4)) return (0.002 + 0.001 * h[2]) * stepK;
    }
    const bi = Math.floor(c.i / 7),
      bj = Math.floor(c.j / 5),
      z = r4(cellHash(bi, bj, B.seed + 606));
    if (z[0] > 0.7) return 0;
    const ci = bi * 7 + 2 + Math.floor(z[1] * 3),
      cj = bj * 5 + 1.5 + Math.floor(z[2] * 2);
    const dd = Math.hypot((c.i - ci) * 0.87, c.j - cj);
    if (dd > 1.6) return 0;
    const h = r4(cellHash(c.i, c.j, B.seed + 607));
    if (h[0] > (dd < 0.8 ? 1 : 0.3)) return 0;
    return (0.002 + 0.001 * h[2]) * stepK;
  };
  const sure = new Set();
  if (wear > 0.5 && nickK > 0) {
    const n = Math.max(1, Math.round((wear > 1.5 ? 2 : 1) * Math.min(nickK, 3)));
    for (const c of cells) {
      if (!c.full) continue;
      const bi = Math.floor(c.i / 6),
        bj = Math.floor(c.j / 5);
      const mine = cellHash(c.i, c.j, B.seed + 808);
      let rank = 0;
      for (let i = 0; i < 6 && rank < n; i++)
        for (let j = 0; j < 5; j++) if (cellHash(bi * 6 + i, bj * 5 + j, B.seed + 808) < mine) rank++;
      if (rank < n) sure.add(c);
    }
  }
  for (const c of o.nickAt || []) sure.add(c);
  for (const c of cells) {
    const h = r4(cellHash(c.i, c.j, B.seed + 1911)),
      h2 = r4(cellHash(c.i, c.j, B.seed + 1912));
    let st = stepOf(c);
    if (st) stats.stepped = (stats.stepped || 0) + 1;
    const T = {
      c,
      st,
      dz: (c.seat || 0) + st,
      gu: c.geoLean?.[0] || 0,
      gv: c.geoLean?.[1] || 0,
      su: -(c.shift?.[0] || 0),
      sv: -(c.shift?.[1] || 0),
    };
    if (F.seat) {
      const q = seatOf(c.i, c.j, B.seed, F.Q),
        k = c.cut ? 0.5 : 1;
      T.gu = q.gu * k;
      T.gv = q.gv * k;
      T.dz = q.dz * k;
      T.su = T.sv = 0;
      if (st) stats.stepped--;
      st = 0;
      T.st = 0;
      stats.seated = (stats.seated || 0) + 1;
      if (q.odd) stats.odd = (stats.odd || 0) + 1;
    }
    const chip = F.seat && !o.forceChip?.length ? null : dmg.hit(c);
    let shape = null,
      rot = 0;
    if (c.full && !c.edges.some((e) => e.open)) {
      rot = (Math.floor(h[0] * 3) % 3) * 2;
      if (chip) {
        rot = chip.k - (chip.k & 1);
        shape = kit.chipped(chip.k & 1, chip.size, chip.v ?? 0);
        stats.chips++;
      } else {
        const cl = ss(0.2, 0.6, n2(c.u / 1.1, c.v / 1.1, B.seed + 71));
        const p = (w3(wear, 0.003, 0.008, 0.05) * (0.25 + 4 * cl) + dmg.near(c) * w3(wear, 0.05, 0.2, 0.4)) * nickK;
        if (h[2] < p || sure.has(c)) {
          shape = kit.nicked(
            sure.has(c) && wear < 1.5 ? (h[3] < 0.6 ? 0 : 1) + (h[1] < 0.5 ? 3 : 0) : Math.floor(h[3] * 6) % 6,
          );
          stats.nicks++;
        } else if (
          F.seat &&
          o.hot?.run &&
          F.Q.open > 0 &&
          (F.Q.rich ? runs.size > 0 : o.hot.run(c, c.u, c.v, 0.2) > 0)
        ) {
          const mask = [0, 0, 0, 0, 0, 0];
          for (const E of c.edges) {
            const q = F.Q.rich ? 0 : o.hot.run(c, E.mid[0], E.mid[1], 0);
            const k = (((Math.round(Math.atan2(E.n[1], E.n[0]) / (Math.PI / 3) - 0.5) - rot) % 6) + 6) % 6;
            mask[k] = F.Q.rich ? openOf(E.mid) : q > 0.6 ? 2 : q > 0.2 ? 1 : 0;
          }
          if (mask.some((q) => q)) {
            shape = kit.runOf(Math.floor(h[3] * 2) % 2, mask);
            stats.opened = (stats.opened || 0) + 1;
          } else shape = kit.plain(Math.floor(h[3] * kit.NV) % kit.NV);
        } else shape = kit.plain(Math.floor(h[3] * kit.NV) % kit.NV);
      }
      T.full = true;
      T.gap = (k) => shape.spec.gap[(k - rot + 6) % 6];
    } else {
      const poly = c.poly.map((q) => [q[0] - c.u, q[1] - c.v]),
        kind = c.edges.map((e) => (e.open ? 2 : 0));
      const cut = c.cut
        ? { nx: c.cut.nu, ny: c.cut.nv, d: c.cut.d - c.cut.nu * c.u - c.cut.nv * c.v, tw: TW, drop, base }
        : null;
      const v = Math.floor(h[3] * 3) % 3;
      const R = rng(1000 + v * 17 + poly.length);
      const gap = poly.map(() => (F.gap / 2) * (0.9 + 0.2 * R()));
      const damage = [],
        lipK = kind.indexOf(2);
      const pn = w3(wear, 0.005, 0.03, 0.12) * nickK;
      if (lipK >= 0 && h2[0] < pn)
        damage.push({
          edge: lipK,
          t: 0.3 + 0.4 * R(),
          len: 0.02 + 0.012 * R(),
          bite: 0.008 + 0.004 * R(),
          depth: 0.0025,
          seed: 77 + v,
          out: 0.3,
        });
      if (chip && !c.chip) {
        let e = 0;
        c.edges.forEach((E, i) => {
          if (!E.open && (c.edges[e].open || E.len > c.edges[e].len)) e = i;
        });
        damage.push({ edge: e, t: 0.5, len: 0.035, bite: 0.014, depth: 0.004, seed: 78 + chip.k, burn: chip.v === 3 });
      }
      const k =
        'c' +
        poly.map((q, i) => `${Math.round(q[0] * 2000)},${Math.round(q[1] * 2000)},${kind[i]}`).join(';') +
        (cut ? `|${Math.round(cut.nx * 500)},${Math.round(cut.ny * 500)},${Math.round(cut.d * 2000)}` : '') +
        '|' +
        v +
        damage.map((d) => 'd' + d.seed).join('');
      shape = kit.body(
        k,
        {
          poly,
          kind,
          gap,
          cut,
          seed: 1000 + v,
          crown: [0.5, -0.4, 0.2][v],
          knots: poly.map((q) => (isKnot(q, P) ? 0.6 : 0)),
          damage,
          rampShade: F.seat ? 1 : (o.rampShade ?? 0.3) * Math.min(1, (base / drop) * 1.15),
        },
        { cls: 'edge' },
      );
      if (!shape) continue;
      stats.custom++;
      if (cut) stats.edge++;
      if (damage.length) stats[damage.length && chip ? 'chips' : 'nicks']++;
      T.cut = cut;
      T.su = T.sv = 0;
      T.gap = (k2) => gap[k2];
    }
    T.shape = shape;
    stats.tiles++;
    taken.set(key(c.i, c.j), T);
    const la = h2[1] * 6.283,
      lm = st ? 0.012 * stepK * (c.patch !== undefined ? mix(0.5, 1, c.patch) : 1) : 0;
    list.push(
      (T.inst = {
        type: 'body',
        step: st,
        lean: F.seat ? [-T.gu, -T.gv] : st ? [Math.cos(la) * lm, Math.sin(la) * lm] : null,
        shape: shape.id,
        x: c.u + T.su,
        y: c.v + T.sv,
        z: T.dz,
        rot: (rot * Math.PI) / 3,
        sy: 1,
        shear: [T.gu, T.gv],
        cell: c,
        cut: T.cut || null,
        data: [c.tone || 0, c.rough || 0, c.sheen || 0, c.felt || 0],
      }),
    );
    if (F.seat) {
      T.inst.seat = true;
      T.low = shape.spec?.seated ? shape.spec.d : 0;
    }
  }
  const zOf = (T, u, v) =>
    T.cut ? taperZ(T.cut, T.cut.d - T.cut.nx * (u - T.c.u) - T.cut.ny * (v - T.c.v), F.ease) : 0;
  const seat = (T, u, v) => (T ? T.dz + T.gu * (u - T.c.u) + T.gv * (v - T.c.v) - (T.low || 0) : 0);
  const done = new Set(),
    burntAt = new Set();
  const recP = w3(wear, 0.05, 0.12, 0.3) * (o.recess ?? 1);
  for (const T of taken.values()) {
    const c = T.c;
    c.edges.forEach((E, k) => {
      if (E.open || E.len < 0.008) return;
      const A = E.a,
        C = E.b,
        e = E.n,
        mu = (A[0] + C[0]) / 2,
        mv = (A[1] + C[1]) / 2;
      const jk = Math.round(mu * 500) + ',' + Math.round(mv * 500);
      if (done.has(jk)) return;
      done.add(jk);
      const O = E.nb ? taken.get(key(E.nb[0], E.nb[1])) : null;
      const g1 = T.gap(k) - (e[0] * T.su + e[1] * T.sv);
      let g2 = E.gap * gk;
      if (O) g2 = (O.full && E.side >= 0 ? O.gap((E.side + 3) % 6) : F.gap / 2) + (e[0] * O.su + e[1] * O.sv);
      const width = clamp(g1 + g2, 0.002, F.seat ? 0.018 : 0.012),
        shift = (g2 - g1) / 2;
      const er = E.rnd,
        er2 = r4(cellHash(Math.round(E.mid[0] * 40), Math.round(E.mid[1] * 40), B.seed + 977));
      const flip = e[0] < -1e-3 || (Math.abs(e[0]) < 1e-3 && e[1] < 0);
      const [S0, S1] = flip ? [C, A] : [A, C];
      const Z = T.cut ? T : O?.cut ? O : T;
      const endOf = (q) => {
        if (Z.cut && Z.cut.d - Z.cut.nx * (q[0] - Z.c.u) - Z.cut.ny * (q[1] - Z.c.v) < 1e-3) return 2;
        return isKnot([q[0] - c.u, q[1] - c.v], P) ? 1 : 0;
      };
      const ends = [endOf(S0), endOf(S1)];
      const patch = n2(mu / 0.7, mv / 0.7, B.seed + 55);
      const pr = recP * (0.4 + 1.8 * ss(-0.1, 0.5, patch));
      let cls = er2[0] < pr ? (wear > 1.3 && er2[1] < 0.4 ? 3 : 2) : er2[0] > 0.7 ? 1 : 0;
      if (F.seat) {
        const hot = o.hot ? o.hot(c, mu, mv) : ss(0.35, 0.6, patch);
        const hv = F.Q.rich ? Math.min(0.55, hot * 0.45 + (er2[0] - 0.5) * 0.4) : hot + (er2[0] - 0.5) * 0.3;
        cls = hv > 0.85 ? 3 : hv > 0.6 ? 2 : hv > 0.4 ? 1 : 0;
        if (o.hot?.run && F.Q.open > 0 && F.Q.rich) {
          const q = openOf(E.mid);
          if (q) cls = q === 3 && er2[1] > 0.5 ? 3 : 2;
        } else if (o.hot?.run && F.Q.open > 0) {
          const q = o.hot.run(c, mu, mv, 0);
          if (q > 0.6) cls = 2;
          else if (q > 0.2) cls = Math.max(cls, 2);
        }
        if (cls > 1) {
          stats.burnt = (stats.burnt || 0) + 1;
          for (const q of [A, C]) burntAt.add(Math.round(q[0] * 100) + ',' + Math.round(q[1] * 100));
        }
        const dd = Math.abs(seat(T, mu, mv) - seat(O, mu, mv));
        if (O) {
          stats.stepSum = +((stats.stepSum || 0) + dd * 1000).toFixed(2);
          stats.stepN = (stats.stepN || 0) + 1;
          stats.stepMax = Math.max(stats.stepMax || 0, +(dd * 1000).toFixed(2));
        }
      }
      let v = Math.min(3, Math.floor(er[1] * 4));
      const drift = F.seat ? n2(mu / 0.6, mv / 0.6, B.seed + 57) : 0;
      if (F.seat && cls === 0) v = clamp(Math.floor((0.5 + 0.6 * drift + 0.7 * (er[1] - 0.5)) * 4), 0, 3);
      const ang = Math.atan2(S1[1] - S0[1], S1[0] - S0[0]);
      const s1 = seat(T, mu, mv),
        s2 = seat(O, mu, mv);
      const left = flip ? s2 : s1,
        right = flip ? s1 : s2;
      const za = zOf(Z, S0[0], S0[1]),
        zb = zOf(Z, S1[0], S1[1]),
        zm = zOf(Z, mu, mv);
      const lo = Math.min(T.st, O?.st || 0),
        zf = F.seat ? (s1 + s2) / 2 : lo < 0 ? lo : lo * 0.5;
      const inst = {
        type: 'joint',
        x: mu + e[0] * shift,
        y: mv + e[1] * shift,
        z: zf,
        rot: ang,
        sy: 1,
        shear: [0, 0],
        cell: c,
        width,
        left: left - zf,
        right: right - zf,
        bright: o.matched
          ? clamp(0.5 + (er2[2] - 0.5) * 0.6)
          : clamp(E.felt * (0.45 + 0.9 * er2[2]) * (0.75 + 0.5 * ss(-0.5, 0.5, n2(mu / 1.3, mv / 1.3, B.seed + 56)))),
        seed: er[3],
        data: [E.felt, left, right, width],
      };
      if (F.seat) {
        inst.seat = true;
        inst.burn = cls >= 2;
        const zm0 = (O ? Math.min(s1, s2) * 0.7 + (s1 + s2) * 0.15 : s1) - zf,
          at = () => zm0;
        const off = (X, q) => ((q[1] - c.v) ** 2 + (q[1] - (O ? O.c.v : 2 * mv - c.v)) ** 2) / 2;
        inst.ends = {
          l: [at(flip ? O : T, S0), at(flip ? O : T, S1)],
          r: [at(flip ? T : O, S0), at(flip ? T : O, S1)],
          len: E.len,
          kl: [off(flip ? O : T, S0), off(flip ? O : T, S1)],
          kr: [off(flip ? T : O, S0), off(flip ? T : O, S1)],
        };
        inst.bright = clamp(0.5 + 0.9 * (er2[2] - 0.5) - 0.6 * drift);
      }
      if (Math.abs(E.len - RC) < 1e-3 && za === 0 && zb === 0 && ends[0] !== 2 && ends[1] !== 2) {
        const sw = ends[0] > ends[1];
        inst.shape = kit.joint(cls, v, sw ? [ends[1], ends[0]] : ends).id;
        inst.sy = width / F.gap;
        if (sw) {
          inst.rot += Math.PI;
          inst.left = right - zf;
          inst.right = left - zf;
          if (inst.ends) {
            const Z = inst.ends,
              rv = (a) => a.slice().reverse();
            inst.ends = { l: rv(Z.r), r: rv(Z.l), kl: rv(Z.kr), kr: rv(Z.kl), len: E.len };
          }
        }
      } else {
        const dx = Math.cos(ang),
          dy = Math.sin(ang),
          len = E.len,
          breaks = [];
        const zAt = (x) => zOf(Z, mu + dx * x, mv + dy * x);
        if (Z.cut) {
          const d0 = Z.cut.d - Z.cut.nx * (mu - Z.c.u) - Z.cut.ny * (mv - Z.c.v),
            g = -(Z.cut.nx * dx + Z.cut.ny * dy);
          if (Math.abs(g) > 1e-3)
            for (const dd of [TW * 0.4, TW - 2 * F.ease, TW - F.ease, TW]) {
              const x = (dd - d0) / g;
              if (Math.abs(x) < len / 2) breaks.push(x);
            }
        }
        const kk = `J${Math.round(len * 1000)}.${Math.round(width * 4000)}.${cls}.${v}.${ends.join('')}.${Math.round(za * 2000)},${Math.round(zm * 2000)},${Math.round(zb * 2000)}`;
        inst.shape = kit.custom(
          kk,
          () => {
            const sp = { ...kit.jspec(cls, v), len, width, ends, zAt, breaks };
            sp.tufts = Math.min(sp.tufts, 1);
            return (l) => jointLevel(sp, l);
          },
          { type: 'joint', width },
        ).id;
      }
      list.push(inst);
      stats.joints++;
    });
    if (T.full && c.knot && F.knot > 0) {
      const h = r4(cellHash(c.i, c.j, B.seed + 313));
      if (F.seat) {
        if (burntAt.has(Math.round(c.knot[0] * 100) + ',' + Math.round(c.knot[1] * 100))) continue;
        const z = Math.min(
          seat(T, c.knot[0], c.knot[1]),
          ...[taken.get(key(c.i + 1, c.j)), taken.get(key(c.i + 1, c.j + (c.i & 1 ? 1 : -1)))]
            .filter(Boolean)
            .map((X) => seat(X, c.knot[0], c.knot[1])),
        );
        list.push({
          type: 'knot',
          seat: true,
          shape: kit.knot(Math.floor(h[0] * 4) % 4).id,
          x: c.knot[0],
          y: c.knot[1],
          z: z + 0.0004,
          rot: ((Math.floor(h[1] * 3) % 3) * 2 * Math.PI) / 3,
          sy: 1,
          shear: [0, 0],
          cell: c,
          width: 0.012,
          left: 0,
          right: 0,
          bright: 0.5 + 0.5 * h[2],
          seed: h[3],
          data: [h[2], 0, 0, 0],
        });
        stats.knots++;
        continue;
      }
      list.push({
        type: 'knot',
        shape: kit.knot(Math.floor(h[0] * 4) % 4).id,
        x: c.knot[0],
        y: c.knot[1],
        z: Math.min(
          0,
          T.st,
          taken.get(key(c.i + 1, c.j))?.st || 0,
          taken.get(key(c.i + 1, c.j + (c.i & 1 ? 1 : -1)))?.st || 0,
        ),
        rot: ((Math.floor(h[1] * 3) % 3) * 2 * Math.PI) / 3,
        sy: 1,
        shear: [0, 0],
        cell: c,
        width: 0.012,
        left: 0,
        right: 0,
        bright: 0.25 + 0.6 * h[2],
        seed: h[3],
        data: [h[2], 0, 0, 0],
      });
      stats.knots++;
    }
  }
  return { list, taken, stats, has: (c) => taken.has(key(c.i, c.j)) };
}
