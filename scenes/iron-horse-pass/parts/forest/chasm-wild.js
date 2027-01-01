import { seenY as __wtY } from './forge-walltidy.js';
//
//
//
//
//
//
import { wildSite, eastW, seamDist } from './chasm-wild-site.js';
import { clamp, sat, mix, ss, ih, vn, fbm, gauss } from './snoise.js';
import { crownOut } from './grow.js';
import { LIBRARY } from './trees/grove/library.js';
import { chasmCompose } from './chasm-wild-compose.js';

const SPI = { larch: 0, fir: 1, spruce: 2, pine: 3 };
const hash1 = (i) => {
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296;
};

//
export function family(x, z, size, seed, o = {}) {
  const wx = (x + 0.45 * size * vn(x / size, z / size, seed)) / size,
    wz = (z + 0.45 * size * vn(x / size + 7, z / size, seed + 1)) / size;
  const ci = Math.floor(wx),
    cj = Math.floor(wz);
  let b1 = 9,
    b2 = 9,
    bi = 0,
    bj = 0;
  for (let j = cj - 1; j <= cj + 1; j++)
    for (let i = ci - 1; i <= ci + 1; i++) {
      const ex = i + 0.15 + 0.7 * ih(i, j, seed + 2) - wx,
        ez = j + 0.15 + 0.7 * ih(i, j, seed + 3) - wz,
        d = ex * ex + ez * ez;
      if (d < b1) {
        b2 = b1;
        b1 = d;
        bi = i;
        bj = j;
      } else if (d < b2) b2 = d;
    }
  o.a = ih(bi, bj, seed + 4);
  o.b = ih(bi, bj, seed + 5);
  o.c = ih(bi, bj, seed + 6);
  o.core = sat((Math.sqrt(b2) - Math.sqrt(b1)) * 1.8);
  o.id = 700000 + (bi + 500) * 1000 + bj + 500;
  return o;
}
//
export function standAt(x, z) {
  const w = 14 * vn(x / 45, z / 45, 911);
  return ss(-0.42, -0.12, fbm((x + w) / 38, (z - w) / 46, 2, 912) + 0.22 * vn(x / 11, z / 11, 913));
}

//
const keyOf = (x, z, k = 0) => (ih(Math.round(x * 16), Math.round(z * 16), 9131 + k) * 4294967296) | 0;
//
const LOOKS = {
  mid: [1.11, 0.23, 0.995],
  stand: [1.07, 0.23, 1.005],
  open: [1.21, 0.25, 0.997],
  old: [1.16, 0.24, 0.972],
  edge: [1.22, 0.25, 0.97],
  young: [1.21, 0.23, 0.984],
  under: [1.15, 0.16, 0.984],
  sap: [1.24, 0.19, 0.96],
};
const LOOKL = {
  mid: [1.1, 0.19, 1.015],
  stand: [1.12, 0.19, 1.019],
  open: [1.17, 0.21, 1.005],
  old: [1.15, 0.21, 1.01],
  edge: [1.26, 0.24, 1.024],
  young: [1.21, 0.18, 0.984],
  sap: [1.24, 0.2, 0.996],
};
//
const CUT = { ledge: 0.3, frame: [0.3, 0.545], up: 4.6, upCol: 9, pay: 7.8, trim: 0.5 };
//
const HOLD = {
  wide: [
    [1.14, 1.01, 1.13],
    [1.24, 0.94, 1.18],
  ],
  tone: [
    [1.016, 1.02, 1.007],
    [0.982, 1.01, 0.965],
  ],
};

export function chasmTrees(ctx, trees, E, api) {
  const keep = trees.slice();
  try {
    return grow(ctx, trees, E, api);
  } catch (e) {
    console.warn('chasm-wild trees:', e?.stack || e);
    trees.length = 0;
    for (const t of keep) trees.push(t);
    ctx.chasmForest = { error: String(e) };
  }
}

function grow(ctx, trees, E, api) {
  const S = wildSite(ctx);
  if (!S) return;
  const t0 = performance.now(),
    P = (k, d) => +(ctx.param?.(k, d) ?? d),
    T = ctx.terrain,
    C = S.C,
    H = S.H,
    Q = api?.valley;
  let rs = 1;
  const R = () => {
    rs = (rs + 0x6d2b79f5) | 0;
    let t = Math.imul(rs ^ (rs >>> 15), rs | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const seed = (x, z, k) => {
    rs = keyOf(x, z, k);
  };
  S.seal();
  const st = {
    kept: 0,
    reseated: 0,
    cut: 0,
    lowered: 0,
    thinned: 0,
    gold: 0,
    added: 0,
    ledge: 0,
    rulers: 0,
    young: 0,
    frame: 0,
    paid: 0,
    cleared: 0,
    trimmed: 0,
    upstream: 0,
    regrown: 0,
  };
  const raised = new Map();
  const [ox, oy, oz] = S.o,
    F = S.F,
    budget = P('cw.trees', 1500),
    goldK = P('cw.gold', 0.5);
  const inZone = (x, z) => F.inside(x, z) && seamDist(x, z) > 6;
  const zone = (x, z) => {
    const e = Math.min(x - F.x0, z - F.z0, F.x0 + 2 * F.half - x, F.z0 + 2 * F.half - z);
    return eastW(x, z) * ss(5, 60, e);
  };
  const mouth = (ctx.works?.portals || []).find((p) => p.dir > 0 && Number.isFinite(p.mouth))?.mouth ?? C.s1 + 35;
  const own = S.works.footAt || (() => 0),
    prev = ctx.works?.footprintAt || (() => 0),
    footAt = (x, z) => Math.max(own(x, z), prev(x, z));
  //
  const hush = (x, y, z) => S.earlyTop(x, z) - y - 1;
  //
  const behind = (x, z) => S.track(x, z).lat < 0 || z < oz - 150;
  const EN = 64,
    EC = (2 * F.half) / EN,
    late = new Float32Array(EN * EN).fill(-1);
  const lateAt = (x, z) => {
    const i = clamp(((x - F.x0) / EC) | 0, 0, EN - 1),
      j = clamp(((z - F.z0) / EC) | 0, 0, EN - 1),
      k = j * EN + i;
    if (late[k] < 0) {
      const cx = F.x0 + (i + 0.5) * EC,
        cz = F.z0 + (j + 0.5) * EC,
        g = S.gAt(cx, cz);
      let b = 0;
      for (const c of S.wide) {
        const s = S.px(c, cx, g, cz, 22, 1.12);
        if (s > b && !S.hidden(c.p, cx, g + 16, cz, 4)) b = s;
      }
      late[k] = b;
    }
    return late[k];
  };
  //
  const LIB = {};
  for (const m of LIBRARY) (LIB[m.sp + '/' + m.cls] ||= []).push(m.name);
  const modelOf = (sp, cls, id) => {
    const l = LIB[sp + '/' + cls];
    return l ? Math.min(l.length - 1, (hash1(id * 13 + 5) * l.length) | 0) : -1;
  };
  const live0 = trees.filter((t) => !t.skip);
  const donor = (sp, cls) => {
    const L = sp === 'larch',
      [w, v, tn] = (L ? LOOKL : LOOKS)[cls] || (L ? LOOKL : LOOKS).mid,
      l = LIB[sp + '/' + cls];
    return {
      wide: clamp(w + v * gauss(R), 0.7, 1.8),
      tone: clamp(tn + (L ? 0.11 : 0.145) * gauss(R), 0.6, 1.4),
      hue: clamp((L ? 0.455 : 0.5) + (L ? 0.11 : 0.21) * gauss(R), 0.05, 0.95),
      m: l ? (R() * l.length) | 0 : -1,
    };
  };
  const FULL = {
    'larch/open': ['meadow', 'swept'],
    'larch/mid': ['full', 'grove', 'slim'],
    'fir/open': ['broad', 'steps', 'swept', 'taper'],
    'spruce/open': ['broad', 'droop', 'swept', 'taper'],
  };
  //
  const idFor = (sp, cls, d, x, z) => {
    const k = sp + '/' + cls,
      l = LIB[k],
      w = FULL[k];
    let nid = 4000000 + 32 * (keyOf(x, z, 7) & 0x3ffff);
    if (!l) return nid;
    let want = d.m;
    if (w) {
      const m = l.indexOf(w[(R() * w.length) | 0]);
      if (m >= 0) want = m;
    }
    if (want < 0) return nid;
    for (let i = 0; i < 31 && modelOf(sp, cls, nid) !== want; i++) nid++;
    return nid;
  };
  const clsFor = (sp, h, open) => {
    const r = R();
    if (h < 5.5) return sp !== 'larch' && h > 3.5 && r < 0.5 ? 'under' : 'sap';
    if (h < 11) return sp !== 'larch' && r < 0.35 ? 'under' : 'young';
    if (open > 0.6) return r < 0.55 ? 'open' : r < 0.75 ? 'edge' : r < 0.9 ? 'mid' : 'old';
    return h > 24 && r < 0.25 ? 'old' : r < 0.65 ? 'mid' : r < 0.75 ? 'stand' : r < 0.87 ? 'edge' : 'open';
  };
  //
  const grp = (t) =>
    t.skip || !t.dress || t.species === 'snag' || t.species === 'log' || SPI[t.species] === undefined
      ? -1
      : t.species === 'larch'
        ? 0
        : 1;
  const wOk = (t) => t.cls !== 'under' && t.cls !== 'ruler' && !t.ruler;
  const hold = (key, ok, mine) => {
    for (const t of mine) {
      const g = grp(t);
      if (g < 0 || !ok(t)) continue;
      const [m, k, want] = HOLD[key][g];
      t[key] = clamp(want + (t[key] - m) * k, 0.55, 1.95);
    }
  };
  //
  const fam = {},
    gold = {};
  const share = (x, y, z) =>
    clamp(
      (0.08 + 0.1 * ss(-95, -20, y - oy) + 0.08 * S.lit(x, y + 12, z)) * goldK * (1 - 0.5 * S.spray(x, y, z)),
      0,
      0.5,
    );
  const isGold = (x, y, z, u) => {
    const w = share(x, y, z),
      b = family(x, z, 26, 931, gold).b;
    return u < mix(w, b < w ? 1 : 0, 0.72);
  };
  const conifer = (c) => (c * 0.6 + R() * 0.4 < 0.55 ? 'fir' : 'spruce');
  //
  const limit = (x, y, z, t, r = 3) => {
    let m = Math.min(S.room(x, y, z), S.wedgeRoom(x, y, z), S.lineRoom(x, y, z, r * 1.6));
    if (t.s > C.s0 - 40 && t.s < mouth + 5) {
      const bh = S.bridgeHalf(t.s, y);
      if (t.d < Math.max(6, bh + 2)) return -1;
      if (t.s < C.s0 + 2 && t.lat > 0 && (t.lat < 45 || y > t.y - 30)) m = Math.min(m, 2.5);
      if (t.s > mouth - 12 && t.d < 14) return -1;
    }
    //
    if (t.lat > 0) m = Math.min(m, S.faceTop(x, z, r, 0.02) - y);
    return m;
  };
  const fit = (h, r, u) => (h > r ? r * (0.7 + 0.3 * u * u) : h);
  const resize = (t, h) => {
    const k = h / t.height;
    t.radius = (t.radius || 2) * Math.pow(k, 0.72);
    t.height = h;
    if (t.h0) t.h0 *= k;
  };
  //
  const ON = Math.ceil(F.half / 2) + 4,
    occ = new Uint8Array(ON * ON),
    oi = (x) => clamp(Math.floor((x - F.x0) / 4) + 2, 1, ON - 2),
    oj = (z) => clamp(Math.floor((z - F.z0) / 4) + 2, 1, ON - 2);
  const mark = (x, z) => {
    const k = oj(z) * ON + oi(x);
    if (occ[k] < 255) occ[k]++;
  };
  const crowd = (x, z, n = 1) => {
    const k = oj(z) * ON + oi(x);
    if (!n) return occ[k];
    let c = 0;
    for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) c += occ[k + a * ON + b];
    return c;
  };
  //
  const last = S.finale.length ? S.finale[S.finale.length - 1].shot : null,
    close = S.finale.filter((c) => c.shot === last),
    frameK = P('cw.frame', 1);
  const CN = 64,
    corner = new Float32Array(CN * CN).fill(-1);
  //
  const reachOf = close.map((c) => {
    let l = 0.3,
      r = 0.3;
    //
    for (let z = oz; z < oz + 260; z += 20)
      for (let x = S.seamX(z) + 8; x < F.x0 + 2 * F.half; x += 20) {
        const q = c.proj(x, S.riverY(z) + 22 + 0.3 * Math.max(0, Math.abs(x - S.riverX(z)) - 20), z);
        if (q && q.y < -0.5 && q.y > -1.1) {
          l = Math.max(l, -q.x);
          r = Math.max(r, q.x);
        }
      }
    return [clamp(l, 0.4, 1), clamp(r, 0.4, 1)];
  });
  const frameAt = (x, z) => {
    if (!close.length || !(frameK > 0)) return 0;
    const i = clamp(((x - F.x0) / EC) | 0, 0, CN - 1),
      j = clamp(((z - F.z0) / EC) | 0, 0, CN - 1),
      k = j * CN + i;
    if (corner[k] < 0) {
      const cx = F.x0 + (i + 0.5) * EC,
        cz = F.z0 + (j + 0.5) * EC,
        g = S.gAt(cx, cz);
      let b = 0;
      for (let n = 0; n < close.length; n++) {
        const c = close[n],
          q = c.proj(cx, g + 22, cz);
        if (!q || Math.abs(q.x) > 1.12 || q.y < -1.12) continue;
        //
        const w =
          ss(0.35, 0.75, Math.abs(q.x) / reachOf[n][q.x < 0 ? 0 : 1]) *
          ss(-0.4, -0.8, q.y) *
          (0.6 + (0.4 * n) / Math.max(1, close.length - 1));
        if (w > b) b = w;
      }
      corner[k] = sat(b * frameK);
    }
    return corner[k];
  };
  //
  const W8 = Q?.weightAt,
    held = Array.isArray(api?.coverTrees) && W8,
    edits = new Map();
  const touched = new Map(),
    touch = (t) => {
      const i = Math.floor(t.x / 24),
        j = Math.floor(t.z / 24);
      touched.set((i + 512) * 1024 + j + 512, [i * 24 + 12.125, j * 24 + 12.125, t.y]);
    };
  const out = [],
    mine = [];
  const stature = (f, core) => (f.a < 0.18 ? 0.62 : 0.85 + 0.4 * f.a) * (0.72 + 0.4 * core);
  //
  let curT = null,
    was0 = null,
    n0 = 0;
  const spare = [];
  const settle = () => {
    if (!curT) return;
    const gone = out.length === n0;
    if (gone) {
      touch(curT);
    }
    if (
      held &&
      (gone ||
        curT.y !== was0.y ||
        curT.height !== was0.height ||
        curT.radius !== was0.radius ||
        curT.species !== was0.species)
    ) {
      was0.gone = gone;
      edits.set(curT, was0);
    }
    curT = null;
  };
  for (const t of trees) {
    settle();
    const { x, z } = t;
    if (t.skip || !inZone(x, z) || t.hero || t.framing || t.sheds || t.scrub || t.species === 'log') {
      out.push(t);
      continue;
    }
    curT = t;
    n0 = out.length;
    was0 = { x, y: t.y, z, height: t.height, radius: t.radius, species: t.species, hero: !!t.hero };
    const g = H(x, z),
      id = t.id | 0,
      u1 = ih(id, 1, 951),
      u2 = ih(id, 2, 951),
      u3 = ih(id, 3, 951);
    seed(x, z, 1);
    const inWorks = own(x, z) > 0.3 || !!S.kept(x, z, 0, true);
    //
    if (!t.dress || t.ruler) {
      if (own(x, z) > 0.5 && t.dress) st.cut++;
      else {
        out.push(t);
        mark(x, z);
      }
      continue;
    }
    if (hush(x, t.y, z) < t.height * 1.15) {
      //
      if (own(x, z) > 0.5) {
        st.cut++;
        continue;
      }
      st.kept++;
      out.push(t);
      mark(x, z);
      continue;
    }
    if (S.fore(x, z) > 0.5 || inWorks) {
      st.cut++;
      continue;
    }
    const w = S.water(x, z);
    if (w != null && w > g + 0.2) {
      st.cut++;
      continue;
    }
    if (Math.abs(t.y - g) > 1.5 && !(T.alpsDrop && T.alpsDrop(t))) {
      t.y = g - 0.5;
      st.reseated++;
    }
    const tr = { ...S.track(x, z) },
      back = behind(x, z);
    const wr = S.wedgeRoom(x, g, z);
    if (wr < 7 && wr < t.height) {
      st.cut++;
      continue;
    }
    if (back) {
      if (wr < t.height) {
        resize(t, fit(t.height, wr, u2));
        t.seat = true;
        st.lowered++;
      }
      out.push(t);
      mark(x, z);
      continue;
    }
    const lim = limit(x, g, z, tr, clamp(t.height * 0.12, 1.5, 3.5));
    if (lim < 0 && tr.s > C.s0 - 5 && tr.s < C.s1 + 5 && tr.d < S.bridgeHalf(tr.s, g) + 0.5) {
      st.cut++;
      continue;
    }
    let h = t.height,
      h1 = t.height;
    const zk = zone(x, z),
      live = SPI[t.species] !== undefined;
    const fk = live ? frameAt(x, z) : 0;
    if (zk > 0 && live && lateAt(x, z) > 15) {
      const f = family(x, z, 22, 921, fam),
        o0 = standAt(x, z),
        o = Math.max(o0, fk),
        soft = S.kept(x, z, 2) ? 0.25 : 1;
      const keepK = mix(1, (0.4 + 0.6 * o) * (0.75 + 0.25 * Math.max(fk, ss(0, 0.35, f.core))) * soft, zk);
      if (fk > 0 && u1 <= keepK && u1 > mix(1, (0.4 + 0.6 * o0) * (0.75 + 0.25 * ss(0, 0.35, f.core)) * soft, zk))
        h1 = u2 < 0.3 ? Math.min(h, 3 + 6 * u3 * u3) : 0;
      if (u1 > keepK) {
        if (u2 < 0.3) {
          h = Math.min(h, 3 + 6 * u3 * u3);
          t.cls = clsFor(t.species, h, 1);
          t.layer = 'regen';
          t.crowding = 0.3;
          delete t.edgeDir;
        } else {
          st.thinned++;
          continue;
        }
      } else if (t.cls !== 'under' || u2 < 0.4) {
        h = mix(h, clamp(Math.max(h, 20) * stature(f, f.core) * (0.85 + 0.3 * u2), 8, 30), zk);
        if (fk > 0) h = Math.max(h, mix(h, 24 + 11 * u3 * u3 + 5 * f.a, fk));
        h = Math.max(t.height, Math.min(h, hush(x, t.y, z) / 1.15));
        if (zk > 0.5) {
          t.cls = clsFor(t.species, h, 1 - o * 0.8);
          t.clump = f.id;
          t.crowding = 0.4 + 0.6 * o;
          t.edgeAmt = 1 - f.core;
          delete t.edgeDir;
        }
      }
      if (zk > 0.5) {
        const sp = t.species === 'larch' || (h > 11 && isGold(x, g, z, ih(id, 4, 951) * 1.6)) ? 'larch' : t.species;
        if (sp !== t.species) {
          t.radius = ((t.radius || 2) * crownOut(SPI[sp], h, 0.4)) / crownOut(SPI[t.species], h, 0.4);
          if (sp === 'larch') st.gold++;
          delete t.specimen;
          t.species = sp;
          if (!LIB[sp + '/' + t.cls]) t.cls = clsFor(sp, h, 0.5);
          const d = donor(sp, t.cls);
          t.id = idFor(sp, t.cls, d, x, z);
          t.hue = d.hue ?? 0.45;
          t.wide = d.wide;
          t.tone = d.tone;
          mine.push(t);
        }
      }
    } else if (zk > 0.5 && live && S.kept(x, z, 2) && u1 < 0.7) {
      st.thinned++;
      continue;
    } else if (fk > 0.2 && t.cls !== 'under')
      h = Math.max(h, Math.min(hush(x, t.y, z) / 1.15, mix(h, 25 + 12 * u3 * u3, fk)));
    if (h > lim && (lim >= 0 || tr.lat > 0)) {
      const nh = fit(h, lim, u2);
      if (nh < 3.5) {
        st.cut++;
        continue;
      }
      h = nh;
      st.lowered++;
      t.seat = true;
      if (h < 11 || t.cls === 'old') t.cls = clsFor(t.species, h, 0.6);
    }
    if (h1 < h - 1) raised.set(t, [h1, was0]);
    if (h !== t.height) resize(t, h);
    if (live && zk > 0.3) spare.push([t, was0]);
    mark(x, z);
    out.push(t);
  }
  settle();
  //
  const add = [];
  const cam = S.hero;
  const plant = (x, z, h, o = {}) => {
    const was = rs;
    seed(x, z, 2);
    const t = sow(x, z, h, o);
    rs = was;
    return t;
  };
  const fits = (x, z) => !!plant(x, z, 12, { dry: true });
  const sow = (x, z, h, o) => {
    //
    if (!inZone(x, z) || add.length >= budget * 1.6 + (o.back ? 300 : 0)) return null;
    const y = H(x, z),
      tr = { ...S.track(x, z) };
    const w = S.water(x, z);
    if ((w != null && w > y - 0.3) || S.shore(x, z) < 3) return null;
    if (
      S.kept(x, z, o.ruler ? 0.5 : o.frame ? 5 : 2, !o.frame) ||
      footAt(x, z) > 0.2 ||
      S.scour(x, y, z) > 0.5 ||
      S.fore(x, z) > 0.3
    )
      return null;
    const quiet = hush(x, y, z) / 1.15;
    let capped = false;
    if (o.ruler) {
      if (h > quiet) return null;
    } else if (o.back) {
      //
      const lim = Math.min(S.lineRoom(x, y, z, 6), S.wedgeRoom(x, y, z));
      if (lim < o.min) return null;
      capped = h > lim;
      h = fit(h, lim, R());
    } else {
      if (behind(x, z)) return null;
      const lim = Math.min(limit(x, y, z, tr, clamp(h * 0.12, 1.5, o.frame ? 5 : 3.5)), quiet);
      if (lim < (o.min || 4)) return null;
      capped = h > lim;
      h = fit(h, lim, R());
      if (h < 3) return null;
    }
    if (T.alpsDrop && T.alpsDrop({ x, y, z, height: h })) return null;
    if (o.dry) return true;
    const f = family(x, z, 22, 921, fam);
    const sp = o.sp || (isGold(x, y, z, R()) ? 'larch' : conifer(f.c));
    const open = o.open ?? 0.5,
      cls = o.cls || clsFor(sp, h, open),
      q = R(),
      q2 = R(),
      q3 = R(),
      v = 0.9 + 0.18 * q3,
      d = donor(sp, cls);
    const shade = 1 - S.lit(x, y + h * 0.7, z);
    const t = {
      x,
      y: y - (o.sink ?? 0.5),
      z,
      id: idFor(sp, cls, d, x, z),
      species: sp,
      age: clamp(0.25 + h / 40 + 0.2 * (q3 - 0.5), 0.1, 1),
      height: h,
      yaw: q * 6.2832,
      tint: [v, v, v],
      hue: d.hue ?? q2,
      vigor: 0.8,
      crowd: 0.6,
      form: 'normal',
      hero: false,
      radius: crownOut(SPI[sp] ?? 1, h, 0.4),
      openYaw: q * 6.2832,
      edge: 1 - f.core,
      s2: 1,
      s2face: cam ? cam.az : -1.6,
      second: true,
      lean: o.lean ?? 0.01 + 0.06 * q2 * q2,
      leanYaw: o.leanYaw ?? q3 * 6.2832,
      s2w: 0.3 + 0.3 * shade,
      dress: 1,
      wild: 1,
      wide: d.wide,
      tone: d.tone,
      warm: R() * 1.4 - 0.7,
      cls,
      clump: o.clump ?? f.id,
      crowding: 1 - open * 0.7,
      edgeAmt: open,
      layer: h < 9 ? 'regen' : 'canopy',
      fill: 0.15 + 0.4 * shade,
      cw: 1,
    };
    if (capped || o.ruler || o.frame) t.seat = true;
    if (o.dir) {
      t.edgeDir = o.dir;
      t.edgeAmt = 0.9;
    }
    mark(x, z);
    add.push(t);
    mine.push(t);
    st.added++;
    return t;
  };
  const rocky = (x, z) => (T.rockClaim?.(x, z) || 0) > 0.5 || (Q?.coverAt?.(x, z)?.rock || 0) > 0.6;
  const flint = (x, z) => T.flintTopAt?.(x, z) != null;
  //
  const clumpAt = (x, z, h, n, rad, o = {}) => {
    seed(x, z, 3);
    const sp0 = o.sp || (isGold(x, H(x, z), z, R()) || R() < (o.gold || 0) ? 'larch' : conifer(R())),
      id = 600000 + (keyOf(x, z, 4) & 0xffff);
    const a = plant(x, z, h, { ...o, sp: sp0, clump: id });
    if (!a) return 0;
    let c = 1;
    for (let i = 1; i < n; i++) {
      seed(x, z, 10 + i);
      const an = R() * 6.283,
        d = rad * (0.4 + 0.8 * R()),
        xx = x + Math.cos(an) * d,
        zz = z + Math.sin(an) * d;
      if (o.ok && !o.ok(xx, zz)) continue;
      if (crowd(xx, zz, 0) > 1) continue;
      if (plant(xx, zz, h * (0.35 + 0.55 * R()), { ...o, sp: R() < 0.8 ? sp0 : conifer(R()), clump: id, open: 0.8 }))
        c++;
    }
    return c;
  };
  //
  {
    const sp2 = C.span2 || [C.s1, C.s1],
      runs = [
        [C.towerE[1] + 8, sp2[0] - 6],
        [sp2[1] + 6, C.s1 - 25],
      ];
    //
    const want = P('cw.rulers', 4),
      wins = [];
    for (const [a, b] of runs) {
      const n = Math.max(1, Math.round((b - a) / 30));
      for (let i = 0; i < n; i++) wins.push([mix(a, b, i / n), mix(a, b, (i + 1) / n)]);
    }
    wins.slice(0, want).forEach(([a, b], wi) => {
      const spots = [];
      for (let s = a; s <= b; s += 3) {
        const p0 = S.at(s, 0),
          g0 = H(p0[0], p0[2]),
          dep = p0[1] - g0;
        if (dep < 20) continue;
        const bh = Math.max(S.bridgeHalf(s, g0 + 4), 5);
        for (const o of [3, 5, 8]) {
          const p = S.at(s, bh + o),
            x = p[0],
            z = p[2],
            y = H(x, z);
          if (
            S.slope(x, z, 2) > 1.8 ||
            S.ravineD(x, z) < 2 ||
            S.kept(x, z, 3, true) ||
            footAt(x, z) > 0.1 ||
            Math.abs(y - g0) > 10
          )
            continue;
          const h = Math.min(clamp(dep * 0.62, 20, 30), S.footRoom(x, y, z, 3.6), hush(x, y, z) / 1.15, p0[1] - 8 - y);
          if (h < 16) continue;
          spots.push([h + 6 * S.seen(x, y + h * 0.6, z, S.wide) + 4 * ih(Math.round(s), o, 955) - o * 0.5, x, z, h]);
        }
      }
      spots.sort((u, v) => v[0] - u[0]);
      for (const [, x, z, h] of spots) {
        const t = plant(x, z, h, {
          sp: wi % 2 ? 'spruce' : 'fir',
          cls: 'open',
          open: 1,
          ruler: true,
          sink: 0.8,
          clump: 670000 + wi,
          lean: 0.01,
        });
        if (!t) continue;
        t.radius = Math.min(t.radius, 3.4);
        t.fill = 0.5;
        t.wide = Math.min(t.wide, 1.05);
        t.cw = 2;
        st.rulers++;
        break;
      }
    });
  }
  //
  const ledgeOk = (x, z) => S.slope(x, z, 1.2) < 1.25;
  //
  const tiles = new Map(),
    tk = (i, j) => (i + 512) * 1024 + j + 512;
  for (let z = oz - 90; z < oz + 220; z += 3)
    for (let x = ox - 110; x < ox + 220; x += 3) {
      seed(x, z, 20);
      const xx = x + R() * 3,
        zz = z + R() * 3;
      if (!inZone(xx, zz)) continue;
      const big = S.slope(xx, zz, 7);
      if (big < 0.75) continue;
      const sm = S.slope(xx, zz, 1.2);
      if (sm > 1.15) continue;
      const g = S.gAt(xx, zz);
      if (g - S.level(xx, zz) < 2.5 || hush(xx, g, zz) < 8) continue;
      const sc = big - sm + 0.8 * vn(xx / 14, zz / 14, 961) + 0.5 * R() - (flint(xx, zz) ? 0.6 : 0);
      if (sc < CUT.ledge) continue;
      const i = Math.floor(xx / 12),
        j = Math.floor(zz / 12),
        k = tk(i, j);
      (tiles.get(k) || tiles.set(k, []).get(k)).push([sc, xx, zz, i, j]);
    }
  const best = new Map();
  for (const [k, l] of tiles) {
    l.sort((a, b) => b[0] - a[0]);
    //
    const c = l.find(([, x, z]) => crowd(x, z) <= 1 && lateAt(x, z) >= 20 && fits(x, z));
    if (c) best.set(k, c);
  }
  for (const [sc, x, z, i, j] of best.values()) {
    let top = true;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const o = (a || b) && best.get(tk(i + a, j + b));
        if (o && o[0] > sc && (o[1] - x) ** 2 + (o[2] - z) ** 2 < 150) top = false;
      }
    if (!top) continue;
    seed(x, z, 21);
    const [gx, gz] = S.grad(x, z, 4),
      gl = Math.hypot(gx, gz) || 1,
      dir = [-gx / gl, -gz / gl];
    const h = 9 + 13 * R() ** 1.3 + (R() < 0.2 ? 6 : 0);
    st.ledge += clumpAt(x, z, h, 2 + ((R() * 5) | 0), 4.5, {
      open: 1,
      gold: 0.08,
      sink: 0.9,
      lean: 0.06 + 0.06 * R(),
      leanYaw: Math.atan2(dir[1], dir[0]),
      dir,
      ok: ledgeOk,
    });
  }
  //
  if (close.length && frameK > 0) {
    const most = P('cw.frameN', 340),
      fs = 5,
      spots = [],
      lean = 0.5 * (1 - most / 340);
    for (let z = oz - 40; z < Math.min(F.z0 + 2 * F.half - 10, oz + 300); z += fs)
      for (let x = S.seamX(z) + 6; x < F.x0 + 2 * F.half - 10; x += fs) {
        seed(x, z, 30);
        const xx = x + R() * fs,
          zz = z + R() * fs,
          u = R(),
          fk = frameAt(xx, zz);
        if (fk < 0.2) continue;
        const sc = fk * (0.5 + 0.5 * u) + 0.35 * vn(xx / 18, zz / 18, 981) - 0.06 * crowd(xx, zz);
        if (sc >= CUT.frame[xx < S.riverX(zz) ? 0 : 1] + lean) spots.push([sc, xx, zz, fk]);
      }
    spots.sort((a, b) => b[0] - a[0]);
    for (const [, xx, zz, fk] of spots) {
      if (!inZone(xx, zz)) continue;
      seed(xx, zz, 31);
      if (crowd(xx, zz) > 5 || crowd(xx, zz, 0) > 0) continue;
      const y = S.gAt(xx, zz);
      if (hush(xx, y, zz) < 14 || S.shore(xx, zz) < 5 || (S.creek && S.creekD(xx, zz) < 14)) continue;
      const sl = S.slope(xx, zz, 2.5);
      if (sl > 1.9 || (sl > 1.2 && S.slope(xx, zz, 1.2) > 1.5)) continue;
      if ((Q?.coverAt?.(xx, zz)?.gravel || 0) > 0.6) continue;
      const f = family(xx, zz, 22, 921, fam),
        sp = conifer(f.c),
        h = (25 + 14 * (0.4 * f.a + 0.6 * R())) * (0.8 + 0.25 * fk) * (sl > 1.2 ? 0.75 : 1),
        q = R();
      const t = plant(xx, zz, h, {
        sp,
        frame: true,
        min: 12,
        open: 0.7,
        sink: 0.6 + sl,
        cls: q < 0.5 ? 'open' : q < 0.7 ? 'old' : q < 0.9 ? 'mid' : 'edge',
      });
      if (!t) continue;
      t.wide *= 1.2;
      st.frame++;
      //
      for (let i = 0; i < 2; i++)
        if ((seed(xx, zz, 32 + i), R()) < 0.4) {
          const a = R() * 6.283,
            d = 3.5 + 3 * R(),
            x2 = xx + Math.cos(a) * d,
            z2 = zz + Math.sin(a) * d;
          if (
            crowd(x2, z2, 0) < 1 &&
            S.slope(x2, z2, 2) < 1.5 &&
            plant(x2, z2, t.height * (0.4 + 0.4 * R()), {
              sp,
              frame: true,
              min: 7,
              open: 0.8,
              sink: 0.8,
              clump: t.clump,
            })
          )
            st.frame++;
        }
    }
  }
  //
  const step = 4.2;
  for (let z = oz - 120; z < F.z0 + 2 * F.half - 10; z += step)
    for (
      let x = Math.max(F.x0 + 10, F.x0 + 10 + step * Math.floor((S.seamX(z) - F.x0 - 20) / step));
      x < F.x0 + 2 * F.half - 10;
      x += step
    ) {
      seed(x, z, 40);
      const xx = x + R() * step,
        zz = z + R() * step,
        u = R(),
        u2 = R();
      if (!inZone(xx, zz) || crowd(xx, zz, 0) > 0) continue;
      const zk = zone(xx, zz);
      if (u2 > zk) continue;
      const y = S.gAt(xx, zz);
      if (hush(xx, y, zz) < 5) continue;
      const px = lateAt(xx, zz);
      if (px < 18) continue;
      const o = standAt(xx, zz),
        f = family(xx, zz, 22, 921, fam),
        n = crowd(xx, zz);
      const sh = S.shore(xx, zz),
        wet = S.spray(xx, y, zz);
      const bank = ss(3, 14, sh),
        soft = S.kept(xx, zz, 3) ? 0.2 : 1;
      const k = o * (0.5 + 0.5 * ss(0, 0.4, f.core)) * bank * soft * (1 - 0.6 * wet);
      if (u < k * 0.9 && n < 3) {
        const sl = S.slope(xx, zz, 2.5);
        if (sl > 1.35) continue;
        if (rocky(xx, zz) && u2 > 0.35 * zk) continue;
        if ((Q?.coverAt?.(xx, zz)?.gravel || 0) > 0.5) continue;
        plant(xx, zz, clamp(22 * stature(f, f.core) * (0.82 + 0.36 * R()) * mix(0.7, 1, bank), 8, 30), {
          open: 1 - k * 0.8,
        });
      } else if (
        n < 2 &&
        u > 1 - 0.16 * bank * (1 - o * 0.7) * ss(-0.2, 0.4, vn(xx / 9, zz / 9, 971)) * 2.2 &&
        px > 40
      ) {
        if (S.slope(xx, zz, 2) > 1.2) continue;
        if (plant(xx, zz, 4 + 7 * R() ** 1.6, { open: 1 })) st.young++;
      }
    }
  //
  //
  try {
    const f = S.falls.reduce((a, b) => (!a || b.drop > a.drop ? b : a), null),
      most = P('cw.upstream', 60);
    const eyes = [];
    if (f)
      for (const c of S.lows) {
        if (!c.low || c.p[2] < f.lip[2]) continue;
        const a = c.proj(f.lip[0] - f.halfWidth * 1.7, f.lip[1], f.lip[2]),
          b = c.proj(f.lip[0] + f.halfWidth * 1.7, f.lip[1], f.lip[2]);
        if (a && b) eyes.push({ c, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y: a.y });
      }
    const spots = [],
      us = 4.5,
      NC = 14,
      per = new Uint16Array(NC),
      mid = eyes[eyes.length >> 1];
    if (eyes.length && most > 0)
      for (let z = f.lip[2] - 45; z > Math.max(F.z0 + 8, f.lip[2] - 300); z -= us) {
        const cx = S.riverX(z),
          hw = S.riverHalf(z) * Math.hypot(1, (S.riverX(z + 10) - S.riverX(z - 10)) / 20),
          ry = S.riverY(z);
        for (let d = -72; d < 72; d += us) {
          seed(d, z, 50);
          const xx = cx + (d < 0 ? -hw : hw) + d + R() * us,
            zz = z - R() * us,
            u = R(),
            u2 = R();
          if (!inZone(xx, zz)) continue;
          const far = f.lip[2] - zz,
            e = Math.min(Math.abs(xx - cx) - hw, S.shore(xx, zz));
          if (e < 6 + 6 * (1 - ss(20, 80, far))) continue;
          const y = S.gAt(xx, zz);
          if (y < ry + 0.5 || y > ry + 50) continue;
          const g = family(xx, zz, 34, 991, fam);
          if (g.b < 0.45 || g.core < 0.25) continue;
          //
          const h = Math.min(
            oy - 16 - y,
            (13 + 10 * g.a + 9 * g.core + 9 * u * u + 8 * ss(80, 260, far)) *
              mix(0.7, 1, ss(7, 26, e)) *
              (u2 < 0.3 ? 0.7 : 1),
          );
          if (h < 10) continue;
          let k = 0;
          for (const v of eyes) {
            const q = v.c.proj(xx, y + h * 0.8, zz);
            if (q && q.x > v.x0 && q.x < v.x1 && q.y > v.y) k++;
          }
          if (!k) continue;
          const q = mid.c.proj(xx, y + h * 0.8, zz);
          if (!q) continue;
          const col = clamp(Math.floor(((q.x - mid.x0) / (mid.x1 - mid.x0)) * NC), 0, NC - 1);
          //
          const shown = clamp(h - hush(xx, y, zz), 0, 40);
          spots.push([
            (1.5 * k) / eyes.length + u2 * 2 + g.core * 2 + g.b * 1.5 + far / 600 - shown / 40 - e / 45,
            xx,
            zz,
            h,
            g.c,
            col,
            g.id,
          ]);
        }
      }
    spots.sort((a, b) => b[0] - a[0]);
    //
    const mineUp = new Set(),
      cap = Math.ceil((CUT.upCol * most) / 60);
    for (const [sc, xx, zz, h, fc, col, id] of spots) {
      if (sc < CUT.up) break;
      const cell = Math.floor(xx / 5) * 4096 + Math.floor(zz / 5);
      if (per[col] >= cap || mineUp.has(cell)) continue;
      const sl = S.slope(xx, zz, 2.5);
      if (sl > 1.6 || S.track(xx, zz).d < 14) continue;
      const y = S.gAt(xx, zz);
      if (S.hidden(mid.c.p, xx, y + h * 0.85, zz, 2)) continue;
      const q = ih(Math.round(xx * 16), Math.round(zz * 16), 5521);
      const t = plant(xx, zz, h, {
        sp: fc < 0.5 !== q > 0.8 ? 'fir' : 'spruce',
        back: true,
        min: 9,
        open: 0.4,
        sink: 0.8 + sl,
        clump: id,
        cls: q < 0.45 ? 'mid' : q < 0.7 ? 'old' : q < 0.9 ? 'open' : 'stand',
      });
      if (!t) continue;
      mineUp.add(cell);
      t.cw = 3;
      st.upstream++;
      per[col]++;
    }
  } catch (e) {
    console.warn('chasm-wild upstream:', e?.stack || e);
  }
  //
  {
    const spots = [];
    seed(0, 0, 60);
    const R0 = C.ruin || { lat: 36, s0: 100, s1: 175 };
    for (let i = 0; i < 260; i++) spots.push(S.at(mix(R0.s0 - 10, R0.s1 + 20, R()), mix(R0.lat - 6, R0.lat + 30, R())));
    for (let i = 0; i < 220; i++) spots.push(S.at(C.s1 + mix(0, 30, R()), mix(18, 85, R())));
    for (const [xx, , zz] of spots) {
      seed(xx, zz, 61);
      const u = R(),
        u2 = R();
      if (!inZone(xx, zz) || crowd(xx, zz, 0) > 0 || crowd(xx, zz) > 4 || S.creekD(xx, zz) < 9) continue;
      if (u > 0.75 || S.slope(xx, zz, 2) > 1.5) continue;
      const f = family(xx, zz, 22, 921, fam);
      if (
        plant(xx, zz, u2 < 0.3 ? 5 + 6 * R() : clamp(20 * stature(f, f.core) * (0.8 + 0.4 * R()), 10, 28), {
          open: 0.6,
          sink: 0.7,
        })
      )
        st.regrown++;
    }
  }
  //
  const payAt = CUT.pay + (P('cw.net', -100) + 100) / 100;
  if (st.frame) {
    const top = new Float32Array(ON * ON);
    for (const L of [out, add])
      for (const t of L)
        if (!t.skip && t.height > 8 && F.inside(t.x, t.z)) {
          const k = oj(t.z) * ON + oi(t.x);
          if (t.height > top[k]) top[k] = t.height;
        }
    const cand2 = [];
    for (const [t, w] of spare) {
      const k = oj(t.z) * ON + oi(t.x);
      let m = 0,
        over = 0,
        n = 0;
      for (let a = -2; a <= 2; a++)
        for (let b = -2; b <= 2; b++) {
          const q = k + a * ON + b,
            v = top[q] || 0;
          if (v > m) m = v;
          if (v > t.height * 1.25) over++;
          n += occ[q] || 0;
        }
      if (over < 3 || n < 8) continue;
      cand2.push([over * 0.5 + n * 0.15 + (m - t.height) * 0.3 - t.height * 0.25, t, w]);
    }
    cand2.sort((a, b) => b[0] - a[0]);
    const gone = new Set();
    for (const [sc, t, w] of cand2) {
      if (sc < payAt) break;
      if (crowd(t.x, t.z, 2) < 7) continue;
      occ[oj(t.z) * ON + oi(t.x)]--;
      gone.add(t);
      touch(t);
      if (held) {
        w.gone = true;
        edits.set(t, w);
      }
    }
    st.paid = gone.size;
    if (gone.size) {
      let j = 0;
      for (const t of out) if (!gone.has(t)) out[j++] = t;
      out.length = j;
      j = 0;
      for (const t of mine) if (!gone.has(t)) mine[j++] = t;
      mine.length = j;
    }
  }
  //
  //
  let trim = null;
  const over = [];
  {
    const gone = new Set(),
      back = (t, w) => {
        if (held) {
          w.gone = true;
          edits.set(t, w);
        }
      };
    const clearT = (t, w) => {
      gone.add(t);
      touch(t);
      if (w) back(t, w);
    };
    const lowerT = (t, h, w) => {
      seed(t.x, t.z, 70);
      resize(t, h);
      t.seat = true;
      if (h < 11 || t.cls === 'old') t.cls = clsFor(t.species, h, 0.6);
      if (w && held && !edits.has(t)) {
        w.gone = false;
        edits.set(t, w);
      }
    };
    const cr = (t) => Math.max(t.radius || 3, t.height * 0.16);
    const probe = (t, up) => {
      if (t.height < 10) return;
      const o = S.overFall(t.x, t.y, t.z, t.height, cr(t));
      if (o > 0) over.push([o, t, up]);
    };
    for (const t of out) {
      if (t.skip || !t.dress || t.hero || t.framing || t.sheds || t.scrub || t.species === 'log' || !inZone(t.x, t.z))
        continue;
      const gr = S.gladeRoom(t.x, t.y, t.z, clamp((t.radius || 2) * 0.9, 1.5, 5)),
        up = raised.get(t);
      if (gr < t.height) {
        const w = edits.get(t) || {
          x: t.x,
          y: t.y,
          z: t.z,
          height: t.height,
          radius: t.radius,
          species: t.species,
          hero: !!t.hero,
        };
        st.cleared++;
        if (gr < 6 || t.ruler) clearT(t, w);
        else lowerT(t, gr * 0.85, w);
        continue;
      }
      if (up) probe(t, up);
    }
    for (const t of add) {
      if (S.gladeRoom(t.x, t.y, t.z, 3) < t.height) {
        st.cleared++;
        clearT(t);
      } else if (t.cw !== 2 && t.cw !== 3) probe(t);
    }
    //
    if (over.length)
      trim = (stay) => {
        const drop = new Set();
        for (const [o, t, up] of over) {
          if (!stay.has(t) || o < CUT.trim) continue;
          st.trimmed++;
          const h2 = up ? up[0] * 0.7 : 0;
          if (h2 < 5) {
            drop.add(t);
            touch(t);
            if (up) back(t, up[1]);
          } else lowerT(t, h2, up[1]);
        }
        if (drop.size) {
          let j = 0;
          for (const t of trees) if (!drop.has(t)) trees[j++] = t;
          trees.length = j;
        }
      };
    if (gone.size)
      for (const L of [out, add, mine]) {
        let j = 0;
        for (const t of L) if (!gone.has(t)) L[j++] = t;
        L.length = j;
      }
  }
  for (const t of add) out.push(t);
  trees.length = 0;
  for (const t of out) trees.push(t);
  hold('wide', wOk, mine);
  hold('tone', () => true, mine);
  if (trim && !held) trim(new Set(S.clearAll(over.map((q) => q[1]))));
  //
  //
  if (held) {
    for (const t of add) touch(t);
    //
    const test = [];
    for (const e of edits.values()) if (W8(e.x, e.z) > 0.65) test.push(e);
    for (const q of over) test.push(q[1]);
    const stay = new Set(test.length ? S.clearAll(test) : []),
      list = api.coverTrees,
      order = live0;
    if (trim) trim(stay);
    queueMicrotask(() => {
      const keep = [],
        now = [];
      for (const t of list) (W8(t.x, t.z) <= 0.65 ? keep : now).push(t);
      let i = 0;
      for (const t of order) {
        if (t.scrub) continue;
        const c = now[i],
          e = edits.get(t),
          hit = c && !(e && e.gone) && c.x === t.x && c.z === t.z && c.y === __wtY(t);
        if (hit) i++;
        if (e) {
          if (e.late || stay.has(e))
            keep.push({ x: e.x, y: e.y, z: e.z, height: e.height, species: e.species, hero: e.hero });
        } else if (hit) keep.push(c);
      }
      list.length = 0;
      for (const t of keep) list.push(t);
      //
      for (const [x, z, y] of touched.values())
        list.push({ x, y, z, height: 0, species: 'log', hero: false, skip: true });
    });
  }
  //
  if (+P('cw.compose', 1) > 0) {
    st.precut = trees.length;
    S.clearAll(trees);
    st.precut -= trees.length;
    st.compose = chasmCompose(ctx, trees, {
      Q,
      touch: held ? touch : () => {},
      edit: (t, o, gone) => {
        if (!held) return;
        touch(t);
        const e = edits.get(t);
        if (e) {
          if (gone) e.gone = true;
        } else
          edits.set(t, {
            x: o.x,
            y: o.y,
            z: o.z,
            height: o.height,
            radius: o.radius,
            species: o.species,
            hero: !!o.hero,
            gone,
            late: true,
          });
      },
    });
  }
  st.ms = Math.round(performance.now() - t0);
  ctx.chasmForest = st;
  return st;
}
