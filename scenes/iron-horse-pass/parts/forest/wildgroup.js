//
//
import { clamp, sat, mix, ss, ih, vn, rng } from './snoise.js';

const key = (i, j) => (i + 4096) * 8192 + j + 4096,
  NONE = [];
function grid(c) {
  const G = new Map();
  return {
    put: (o, x, z) => {
      const k = key(Math.floor(x / c), Math.floor(z / c));
      let l = G.get(k);
      if (!l) G.set(k, (l = []));
      l.push(o);
    },
    each: (x, z, r, f) => {
      const i0 = Math.floor((x - r) / c),
        i1 = Math.floor((x + r) / c),
        j0 = Math.floor((z - r) / c),
        j1 = Math.floor((z + r) / c);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const o of G.get(key(i, j)) || NONE) f(o);
    },
  };
}

export function regroup(C) {
  const { O, live, gH, fits, room, setH, gone, stats, capH, ok, hold, clump, open } = C;
  const K = O.group;
  if (K <= 0) return null;
  const rnd = rng(1212),
    S = O.groupSize;
  const mem = live.filter((o) => !hold(o));
  const order = mem
    .map((o) => [ih(o.t.id, 1, 600), o])
    .sort((a, b) => a[0] - b[0])
    .map((a) => a[1]);
  const seeds = [],
    SG = grid(S);
  for (const o of order) {
    const t = o.t,
      r = S * (0.55 + 0.6 * ih(t.id, 2, 600));
    let hit = false;
    SG.each(t.x, t.z, S * 1.2, (s) => {
      if (!hit && Math.hypot(s.x - t.x, s.z - t.z) < 0.5 * (r + s.r)) hit = true;
    });
    if (hit) continue;
    const a = rnd() * 3.1416,
      s = { x: t.x, z: t.z, r, ca: Math.cos(a), sa: Math.sin(a), e: 0.75 + 0.6 * rnd(), m: [], id: seeds.length };
    seeds.push(s);
    SG.put(s, s.x, s.z);
  }
  for (const o of mem) {
    const t = o.t,
      x = t.x + 4 * vn(t.x / 13, t.z / 13, 601),
      z = t.z + 4 * vn(t.x / 13 + 5, t.z / 13, 602);
    let best = null,
      bd = 1e9;
    SG.each(x, z, S * 1.3, (s) => {
      const dx = x - s.x,
        dz = z - s.z,
        u = (dx * s.ca + dz * s.sa) * s.e,
        v = (dz * s.ca - dx * s.sa) / s.e,
        d = Math.hypot(u, v) / s.r;
      if (d < bd) {
        bd = d;
        best = s;
      }
    });
    if (best) best.m.push(o);
  }
  const groups = [];
  const split = (s, m) => {
    if (m.length <= O.groupMax) {
      groups.push({ m, id: groups.length });
      return;
    }
    let cx = 0,
      cz = 0;
    for (const o of m) {
      cx += o.t.x;
      cz += o.t.z;
    }
    cx /= m.length;
    cz /= m.length;
    let xx = 0,
      xz = 0,
      zz = 0;
    for (const o of m) {
      const a = o.t.x - cx,
        b = o.t.z - cz;
      xx += a * a;
      xz += a * b;
      zz += b * b;
    }
    const an = 0.5 * Math.atan2(2 * xz, xx - zz) + (rnd() - 0.5) * 0.8,
      ca = Math.cos(an),
      sa = Math.sin(an);
    const q = m.slice().sort((p, r) => p.t.x * ca + p.t.z * sa - (r.t.x * ca + r.t.z * sa)),
      h = Math.round(q.length * (0.35 + 0.3 * rnd()));
    split(s, q.slice(0, h));
    split(s, q.slice(h));
  };
  const strays = [];
  for (const s of seeds) {
    if (s.m.length >= 3) split(s, s.m);
    else if (s.m.length) strays.push(s.m);
  }
  const GG = grid(S);
  const centre = (g) => {
    g.x = g.z = 0;
    for (const o of g.m) {
      g.x += o.t.x;
      g.z += o.t.z;
    }
    g.x /= g.m.length;
    g.z /= g.m.length;
  };
  for (const g of groups) {
    centre(g);
    GG.put(g, g.x, g.z);
  }
  for (const m of strays) {
    const t = m[0].t;
    let best = null,
      bd = S;
    GG.each(t.x, t.z, S, (g) => {
      const d = Math.hypot(g.x - t.x, g.z - t.z);
      if (d < bd && g.m.length + m.length <= O.groupMax + 1) {
        bd = d;
        best = g;
      }
    });
    if (best) {
      best.m.push(...m);
      centre(best);
    } else {
      const g = { m, id: groups.length };
      centre(g);
      groups.push(g);
    }
  }
  const holes = [];
  let moved = 0,
    cut = 0;
  const W = O.vary;
  for (const g of groups) {
    let nb = 0,
      y = 0;
    GG.each(g.x, g.z, S * 1.6, (h) => {
      if (h !== g && Math.hypot(h.x - g.x, h.z - g.z) < S * 1.6) nb++;
    });
    for (const o of g.m) y += o.t.y;
    g.nb = nb;
    g.y = y / g.m.length;
    g.V = g.m[0].fl > 0.5 ? O.gorgeVar : 0;
    g.id0 = g.m[0].t.id;
  }
  //
  const cand = [];
  for (const g of groups) {
    if (g.m.length < 5 || g.nb < 4) continue;
    const e = ih(g.id0, 7, 600);
    if (e > 3 * O.holes * K) continue;
    const q = open(g);
    if (q > 0) cand.push([q + (0.5 * e) / (3 * O.holes), g]);
  }
  cand.sort((a, b) => b[0] - a[0]);
  const nH = Math.round(O.holes * K * groups.length);
  for (const [, g] of cand) {
    if (holes.length >= nH) break;
    if (holes.some((h) => Math.hypot(h.x - g.x, h.z - g.z) < 3.2 * S)) continue;
    const cam = g.m[0].v.cam,
      dx = cam ? g.x - cam.p[0] : 0,
      dz = cam ? g.z - cam.p[2] : 1,
      l = Math.hypot(dx, dz) || 1;
    Object.assign(g, {
      hole: true,
      ux: dx / l,
      uz: dz / l,
      ra: S * (0.75 + 0.3 * ih(g.id0, 23, 600)),
      rb: S * (0.45 + 0.15 * ih(g.id0, 24, 600)),
    });
    holes.push(g);
  }
  //
  const hd = (h, x, z) => {
    const dx = x - h.x,
      dz = z - h.z;
    return Math.hypot((dx * h.ux + dz * h.uz) / h.ra, (dz * h.ux - dx * h.uz) / h.rb) + 0.25 * vn(x / 9, z / 9, 6203);
  };
  for (const h of holes)
    GG.each(h.x, h.z, S * 2.4, (g) => {
      for (const o of g.m) {
        const d = hd(h, o.t.x, o.t.z),
          t = o.t;
        if (d < 1 && !o.cut) {
          const r = ih(t.id, 19, 600);
          o.cut = true;
          if (r < 0.12 && d > 0.5) {
            setH(t, 4.5 + 25 * r);
            o.low = o.reg = true;
            o.layer = 2;
            o.g = null;
          } else {
            gone.add(t);
            cut++;
          }
        } else if (d < 1.7 && !o.cut) {
          const dx = h.x - t.x,
            dz = h.z - t.z,
            l = Math.hypot(dx, dz) || 1;
          o.rim = 1;
          o.rx = dx / l;
          o.rz = dz / l;
          o.rd = d;
        }
      }
    });
  for (const g of groups) {
    g.m = g.m.filter((o) => !o.cut);
    if (!g.m.length) continue;
    if (holes.length) centre(g);
    const id = g.id0,
      a = ih(id, 3, 600),
      b = ih(id, 4, 600),
      c = ih(id, 5, 600),
      d = ih(id, 6, 600),
      V = g.V;
    const tops = g.m
      .filter((o) => !o.low && !o.young && !o.reg)
      .map((o) => o.t.height)
      .sort((p, q) => p - q);
    const hm = tops.length ? tops[Math.floor(tops.length * 0.6)] : 0;
    let R = 1;
    for (const o of g.m) R = Math.max(R, Math.hypot(o.t.x - g.x, o.t.z - g.z));
    const P = clump(g.x, g.z, 60, 6300),
      pa = sat(1.4 * (0.4 * P.a + 0.6 * a - 0.5) + 0.5),
      pd = sat(1.5 * (0.5 * P.b + 0.5 * d - 0.5) + 0.5);
    g.age = pa < 0.3 ? 0 : pa < 0.68 ? 1 : 2;
    g.hk = mix(1, [1.36, 1.16, 0.76][g.age] + 0.16 * (b - 0.5), W);
    g.build = c < 0.3 ? 0 : c < 0.65 ? 1 : 2; //
    g.wk = mix(1, [0.78, 1.02, 1.3][g.build] + (g.age === 2 ? 0.08 : 0), W);
    g.tk = 0.8 * (pd - 0.5) + [-0.08, 0, 0.08][g.age];
    g.fk = V > 0 ? mix(1, 0.3 + 2.0 * pd, V) : 1;
    g.hue = ih(id, 8, 600);
    g.b = b;
    g.c = c;
    g.d = pd;
    g.cls = ih(id, 9, 600);
    const pull =
      g.m.length < 3 ? 0 : O.seam * K * (1 + 0.3 * V) * (0.7 + 0.6 * ih(id, 10, 600)) * (g.nb >= 3 ? 1 : 0.5);
    for (const o of g.m) {
      const t = o.t,
        u = ih(t.id, 11, 600),
        u2 = ih(t.id, 25, 600),
        dx = t.x - g.x,
        dz = t.z - g.z,
        l = Math.hypot(dx, dz),
        rr = l / R;
      o.g = g;
      o.rr = rr;
      if (pull > 0) {
        const f = pull * (0.6 + 0.6 * rr) * (o.low || o.young || o.reg ? 0.6 : 1),
          x = t.x - dx * f,
          z = t.z - dz * f,
          y0 = gH(t.x, t.z),
          y = gH(x, z);
        if (Math.abs(y - y0) < 8 && fits(x, y, z, t.height) && ok(x, y, z, t.height)) {
          t.x = x;
          t.z = z;
          t.y += y - y0;
          moved++;
        }
      }
      let h = t.height;
      if (o.low || o.young || o.reg) h *= mix(1, (0.8 + 0.45 * u) * (0.6 + 0.4 * g.hk), K);
      else {
        //
        const own = u2 < 0.16 ? 0.62 + 0.8 * u2 : 0.86 + 0.3 * u;
        h = mix(
          h,
          mix(h, hm, 0.7) * g.hk * (1.15 - 0.38 * rr * rr) * mix(1, own, W) * (o.rim ? 0.88 + 0.18 * (o.rd - 1) : 1),
          K,
        );
      }
      h = capH(Math.max(4, h), 25.5);
      if (h > t.height) h = o.shy ? t.height : Math.max(t.height, Math.min(h, room(t.x, gH(t.x, t.z), t.z)));
      setH(t, h);
      o.ox = o.rim ? o.rx : dx / (l || 1);
      o.oz = o.rim ? o.rz : dz / (l || 1);
    }
  }
  const sizes = groups
    .filter((g) => g.m.length)
    .map((g) => g.m.length)
    .sort((p, q) => p - q);
  stats.groups = [sizes.length, sizes[sizes.length >> 1] || 0, holes.length, cut, moved];
  return groups;
}

//
function groupForm(o, t, isL, r, K) {
  const g = o.g;
  if (!g) return;
  const low = o.low || o.young || o.reg,
    r2 = ih(t.id, 20, 600),
    r3 = ih(t.id, 21, 600);
  t.clump = g.id + 1;
  t.wide = clamp(mix(t.wide || 1, 1.08 * (low ? 1 : g.wk) * (0.84 + 0.32 * r2) * (1 + 0.1 * o.rr), K), 0.65, 1.7);
  if (isL) {
    t.hue = clamp(0.2 + 0.5 * g.hue + 0.12 * (r - 0.5), 0.15, 0.75);
    t.tone = clamp(0.8 + 0.4 * g.d + 0.12 * (r - 0.5), 0.7, 1.3);
    t.warm = (g.hue - 0.5) * 2;
  } else {
    t.tone = clamp(mix(t.tone || 1, 1 + g.tk * 0.6 + 0.1 * (r - 0.5) - 0.08 * o.rr, K), 0.6, 1.5);
    t.warm = (g.hue - 0.5) * 1.8;
    t.hue = sat(0.15 + 0.7 * g.hue + 0.1 * (r - 0.5));
    if (g.V > 0 && t.fill > 0) t.fill = clamp(t.fill * g.fk * (1.1 - 0.3 * o.rr), 0.05, 1.4);
  }
  t.crowding = 1;
  t.edgeAmt = o.rim ? 0.8 : sat(o.rr - 0.4);
  t.edgeDir = [o.ox, o.oz];
  t.lean = Math.max(t.lean || 0, 0.015 + 0.09 * r3 * r3 * (0.5 + o.rr));
  if (o.rr > 0.4) t.leanYaw = Math.atan2(o.oz, o.ox);
}

//
function hash1(i) {
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296;
}
const CW = { open: 1.12, mid: 1, stand: 0.96, edge: 1.05, old: 1.05 };

export function markDead(C) {
  const { O, live, olds, classes, setH, size, stats, mine, nextId, clump, shown, others, gone, meadow } = C;
  const lib = (classes.lib || []).slice(0, 200),
    by = {};
  for (const s of lib) (by[s.sp + '/' + s.cls] ||= []).push(s);
  const has = (sp, c) => !!by[sp + '/' + c];
  //
  const strips = (id) => {
    const v = hash1(id + 77) * 17.3 + 0.11;
    return v - Math.floor(v) < 0.06;
  };
  const ask = (t, sp, c, want) => {
    t.cls = c;
    const l = by[sp + '/' + c];
    if (!l || !t.dress) return;
    const w = l.map((s, i) => (want(s) ? i : -1)).filter((i) => i >= 0);
    if (!w.length) return;
    for (let k = 0; k < 60; k++) {
      const id = k ? nextId() : t.id | 0;
      if (w.includes(Math.min(l.length - 1, (hash1(id * 13 + 5) * l.length) | 0)) && !strips(id)) {
        t.id = id;
        return;
      }
    }
  };
  const KNOWN = new Set([
    'sap',
    'young',
    'open',
    'mid',
    'stand',
    'edge',
    'old',
    'veteran',
    'sparse',
    'hurt',
    'flag',
    'ruler',
    'under',
    'hero',
    'snag',
  ]);
  const find = (sp, re) => {
    for (const s of lib) if (s.sp === sp && !KNOWN.has(s.cls) && re.test(s.cls)) return s.cls;
    return null;
  };
  const highOf = {},
    deadOf = {},
    rank = {};
  const isHigh = (s) =>
    /high|bare|trunk|pole|pruned/i.test((s.cls || '') + ' ' + (s.name || '') + ' ' + (s.char || ''));
  const highCls = (sp) => highOf[sp] || ['stand', 'old', 'mid'].find((c) => (by[sp + '/' + c] || []).some(isHigh));
  const bw = (s) => (s.size || 1) * CW[s.cls];
  for (const sp of ['fir', 'spruce', 'larch']) {
    highOf[sp] = find(sp, /high|bare|trunk|tall|pole|clear|stem|pruned/i);
    deadOf[sp] = find(sp, /dead|stag|spike|dying/i);
    rank[sp] = lib
      .filter(
        (s) =>
          s.sp === sp &&
          CW[s.cls] &&
          !isHigh(s) &&
          !(s.showTrunk && s.cls !== 'old') &&
          !(s.strip && s.cls === 'stand'),
      )
      .sort((p, q) => bw(p) - bw(q));
  }
  for (const o of live) {
    const t = o.t,
      sp = t.species,
      g = o.g,
      r = ih(t.id, 12, 600),
      r2 = ih(t.id, 26, 600),
      r3 = ih(t.id, 27, 600),
      isL = sp === 'larch';
    groupForm(o, t, isL, r, Math.min(1, O.group));
    const L = rank[sp];
    if (!L?.length || t.cls === 'under' || t.hero) continue;
    if (!t.cls) {
      if (t.form === 'sparse' || t.form === 'deadtop' || t.form === 'broken') t.form = 'normal';
      else if (t.form !== 'normal' && t.form) continue;
    }
    const low = o.low || o.young || o.reg;
    if (low || t.height < 9) {
      const c =
        t.height < 6.5
          ? 'sap'
          : !isL && t.height <= 14 && r < 0.5 && has(sp, 'under')
            ? 'under'
            : r2 < 0.6 || t.height < 10
              ? 'young'
              : 'open';
      if (has(sp, c)) ask(t, sp, c, () => true);
      else if (has(sp, 'young')) t.cls = 'young';
      continue;
    }
    if (t.height < 14 && !isL && r < 0.45 && has(sp, r2 < 0.5 ? 'young' : 'under')) {
      t.cls = r2 < 0.5 ? 'young' : 'under';
      continue;
    }
    //
    let q = g ? [0.2, 0.52, 0.82][g.build] + 0.5 * (r2 - 0.5) + (o.rim ? 0.15 : 0) : r2;
    if (r3 < 0.2) q = r2;
    let m = L[clamp((q * L.length) | 0, 0, L.length - 1)];
    if (g && r3 > 0.7) {
      const c = o.rim || o.rr > 0.75 ? 'edge' : g.age === 0 ? 'old' : g.age === 2 ? 'open' : 'mid',
        l = L.filter((s) => s.cls === c);
      if (l.length) m = l[(r * l.length) | 0];
    }
    ask(t, sp, m.cls, (s) => s === m);
  }
  const NB = grid(12);
  for (const o of live) if (o.t.height > 9) NB.put(o.t, o.t.x, o.t.z);
  for (const t of others) if (t.height > 9 && t.species !== 'snag') NB.put(t, t.x, t.z);
  const around = (t) => {
    let n = 0,
      n2 = 0,
      sx = 0,
      sz = 0;
    NB.each(t.x, t.z, 18, (q) => {
      if (q === t) return;
      const dx = q.x - t.x,
        dz = q.z - t.z,
        d = Math.hypot(dx, dz);
      if (d > 18 || d < 0.01) return;
      n2++;
      sx += dx / d;
      sz += dz / d;
      if (d < 11) n++;
    });
    return { n, n2, lop: n2 ? Math.hypot(sx, sz) / n2 : 1 };
  };
  let lone = 0;
  for (const t of others)
    if (t.species === 'snag' && t.dress && !t.skip && !t.seat && !t.kind) {
      const a = around(t);
      if (a.n < 5 || a.n2 < 12 || meadow(t) > 0.4 || a.lop < 0.25 || ih(t.id, 22, 600) < 0.6) {
        gone.add(t);
        lone++;
      } else if (t.height > 24) setH(t, 20 + (t.height - 24) * 0.3);
    }
  let nh = 0;
  for (const o of live) {
    const t = o.t;
    if (o.low || o.young || o.reg || t.height < 12 || !o.g) continue;
    const r = ih(t.id, 13, 600);
    if (!((o.rim && r < 0.25 * O.bare) || (o.g.nb < 3 && o.rr > 0.6 && r < 0.08 * O.bare))) continue;
    const c = highCls(t.species);
    if (!c || around(t).n < 3) continue;
    t.form = 'normal';
    o.high = true;
    nh++;
    if (c === highOf[t.species]) t.cls = c;
    else ask(t, t.species, c, isHigh);
  }
  let ns = 0,
    nd = 0,
    big = 0;
  if (O.detail > 0) {
    const V = shown(),
      cand = [];
    const take = (o, old) => {
      const t = o.t,
        s = size(t);
      if (s <= 30) return;
      big++;
      if (s > 110) return;
      if (t.height < 11 || o.low || o.young || o.reg || t.species === 'pine') return;
      let vis = 0;
      for (const m of V) {
        const q = m.get(t);
        if (q && q.v > vis) vis = q.v;
      }
      if (vis < 0.25) return;
      const a = around(t);
      if (a.n < 4 || a.n2 < 10 || (!o.rim && a.lop < 0.3) || (!old && !(o.fl > 0.5) && meadow(t) > 0.4)) return;
      const k = clump(t.x, t.z, 45, 6100),
        pocket = k.a + (o.g ? 0.3 * ih(o.g.id, 14, 600) : 0);
      const sc =
        pocket +
        (o.rim ? 0.6 : 0) +
        1.5 * ss(0.15, 0.5, a.lop) +
        (o.g?.age === 0 ? 0.3 : 0) +
        0.3 * vis +
        0.3 * ih(t.id, 15, 600) -
        (t.species === 'larch' ? 0.3 : 0) -
        (old ? 0.2 : 0);
      cand.push({ o, sc, old, vis });
    };
    for (const o of live) take(o, false);
    for (const o of olds) if (o.w > 0.6) take(o, true);
    cand.sort((a, b) => b.sc - a.sc);
    const want = Math.round(O.detail * big);
    const CG = grid(12);
    for (const c of cand) CG.put(c, c.o.t.x, c.o.t.z);
    const picked = [];
    for (const c of cand) {
      if (picked.length >= want) break;
      if (c.used) continue;
      const t = c.o.t,
        m = [];
      CG.each(t.x, t.z, 12, (q) => {
        if (q !== c && !q.used && Math.hypot(q.o.t.x - t.x, q.o.t.z - t.z) < 12) m.push(q);
      });
      if (!m.length) continue;
      m.sort((p, q) => q.sc - p.sc);
      const k = 1 + ((ih(t.id, 18, 600) * 2) | 0);
      for (const q of [c, ...m.slice(0, k)]) {
        q.used = true;
        picked.push(q);
      }
      CG.each(t.x, t.z, 30, (q) => {
        if (Math.hypot(q.o.t.x - t.x, q.o.t.z - t.z) < 30) q.used = true;
      });
    }
    for (const { o, old } of picked) {
      const t = o.t,
        r = ih(t.id, 16, 600),
        r2 = ih(t.id, 17, 600),
        sp = t.species,
        was = { species: sp, form: t.form, height: t.height, radius: t.radius, cls: t.cls };
      if (r < 0.5) {
        t.species = 'snag';
        t.form = 'snag';
        t.vigor = 0;
        t.wide = 1;
        delete t.specimen;
        delete t.cls;
        if (has('snag', 'snag')) ask(t, 'snag', 'snag', (s) => s.name !== 'grey' || r2 < 0.3);
        setH(t, t.height * (0.7 + 0.25 * r2));
        t.lean = 0.04 + 0.16 * r;
        t.leanYaw = r2 * 6.28;
        if (old && mine && !mine(t)) {
          Object.assign(t, was);
          t.vigor = 0.8;
          if (!was.cls) delete t.cls;
          continue;
        }
        ns++;
      } else {
        t.form = 'deadtop';
        const c =
          deadOf[sp] ||
          (has(sp, 'hurt') || (sp !== 'larch' && has('fir', 'hurt')) ? 'hurt' : has(sp, 'sparse') ? 'sparse' : null);
        if (c) t.cls = c;
        else delete t.cls;
        if (sp !== 'larch') t.tone = clamp((t.tone || 1) * 1.08, 0.7, 1.3);
        nd++;
      }
    }
  }
  stats.dead = [ns, nd, big, nh, lone];
}
