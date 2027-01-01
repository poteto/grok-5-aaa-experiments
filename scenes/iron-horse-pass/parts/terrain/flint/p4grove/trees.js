//
//
//
import { clamp, sat, mix, ss, ih, vn, fbm, gauss } from '../../../forest/snoise.js';
import { crownOut } from '../../../forest/grow.js';
import { LIBRARY } from '../../../forest/trees/grove/library.js';
import { family } from '../../../forest/chasm-wild.js';
import { packLook, lookOf } from '../../../forest/chasm-wild-look.js';
import { site, param, PLAN } from './site.js';
import { mixGrow } from '../../scarp4/mix-frame-trees.js';

export function groveTrees(ctx, trees, E, api) {
  if (!Array.isArray(trees) || !ctx.terrain || !(param(ctx, 'on', 1) > 0)) return 0;
  const keep = trees.slice();
  try {
    return grow(ctx, trees, E, api) || 0;
  } catch (e) {
    console.warn('p4grove trees:', e?.stack || e);
    trees.length = 0;
    for (const t of keep) trees.push(t);
    ctx.p4grove = { error: String(e) };
    return 0;
  }
}

const SPI = { larch: 0, fir: 1, spruce: 2, pine: 3 };
const hash1 = (i) => {
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296;
};
const LIB = {};
for (const m of LIBRARY.slice(0, 200)) (LIB[m.sp + '/' + m.cls] ||= []).push(m.name);
//
const HABIT = {
  fir: {
    wood: [
      'mid/full',
      'mid/column',
      'mid/steps',
      'stand/stout',
      'mid/stout',
      'stand/crowded',
      'open/taper',
      'mid/skirt',
    ],
    edge: ['open/broad', 'open/taper', 'open/steps', 'edge/rim', 'mid/full'],
    ledge: ['edge/ledge', 'edge/rim', 'open/steps', 'open/taper'],
  },
  spruce: {
    wood: ['mid/full', 'mid/comb', 'mid/spire', 'stand/stout', 'stand/crowded', 'mid/skirt', 'open/taper', 'mid/droop'],
    edge: ['open/broad', 'open/droop', 'open/taper', 'edge/rim', 'mid/full'],
    ledge: ['edge/rim', 'open/taper', 'open/droop', 'mid/comb'],
  },
  larch: {
    wood: ['mid/full', 'mid/grove', 'stand/wide', 'mid/slim', 'open/spire'],
    edge: ['open/meadow', 'open/spire', 'mid/full', 'edge/rim'],
    ledge: ['edge/rim', 'open/swept', 'mid/grove'],
  },
};

function grow(ctx, trees, E, api) {
  const W = site(ctx, true);
  if (!W) return 0;
  const t0 = performance.now(),
    P = (k, d) => param(ctx, k, d),
    S = W.S,
    C = S.C,
    T = ctx.terrain,
    Q = api?.valley;
  const st = {
    owners: W.owners.join(','),
    moved: W.moved,
    zones: W.zMoved.join(','),
    faces: W.faces.map((f) => f.zn + ':' + f.prof.length).join(','),
    accents: 0,
    reseat: 0,
    cut: 0,
    opened: 0,
    lowered: 0,
    capped: 0,
    added: 0,
  };
  const count = (k) => {
    st[k] = (st[k] || 0) + 1;
  };
  let rs = 1;
  const R = () => {
    rs = (rs + 0x6d2b79f5) | 0;
    let t = Math.imul(rs ^ (rs >>> 15), rs | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const seed = (x, z, k) => {
    rs = (ih(Math.round(x * 8), Math.round(z * 8), 4500 + k) * 4294967296) | 0;
  };
  const budget = P('max', 5000),
    dens = P('dens', 1);
  const touched = new Map(),
    touch = (t) => {
      const i = Math.floor(t.x / 24),
        j = Math.floor(t.z / 24);
      touched.set((i + 512) * 1024 + j + 512, [i * 24 + 12.125, j * 24 + 12.125, t.y]);
    };
  //
  const occ = new Map(),
    ok = (i, j) => (i + 4096) * 8192 + j + 4096;
  const mark = (x, z, r) => {
    const k = ok(Math.floor(x / 6), Math.floor(z / 6));
    let l = occ.get(k);
    if (!l) occ.set(k, (l = []));
    l.push(x, z, r);
  };
  const crowded = (x, z, r) => {
    const i = Math.floor(x / 6),
      j = Math.floor(z / 6);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const l = occ.get(ok(i + a, j + b));
        if (l)
          for (let q = 0; q < l.length; q += 3)
            if ((l[q] - x) ** 2 + (l[q + 1] - z) ** 2 < (l[q + 2] + r) ** 2) return true;
      }
    return false;
  };
  //
  const MC = 12,
    mx = Math.ceil((W.nx * W.c) / MC),
    mz = Math.ceil((W.nz * W.c) / MC),
    mi = (x, z) => clamp(((z - W.z0) / MC) | 0, 0, mz - 1) * mx + clamp(((x - W.x0) / MC) | 0, 0, mx - 1);
  const F = {};
  for (const k of ['n', 'h', 'g', 'f', 'gain', 'calm', 'kn']) F[k] = new Float32Array(mx * mz);
  for (const t of trees) {
    if (W.idx(t.x, t.z) < 0 || !(t.height > 3) || SPI[t.species] === undefined) continue;
    const k = mi(t.x, t.z);
    F.n[k]++;
    F.h[k] += t.height;
    if (t.species === 'larch') F.g[k]++;
    if (t.skip) F.f[k]++;
    if (t.cwk > 0) {
      const l = lookOf(t.cwk);
      F.gain[k] += l.gain;
      F.calm[k] += l.calm;
      F.kn[k]++;
    }
  }
  const around = (x, z, r = 4) => {
    const i0 = ((x - W.x0) / MC) | 0,
      j0 = ((z - W.z0) / MC) | 0,
      o = { n: 0, h: 0, g: 0, f: 0, gain: 0, calm: 0, kn: 0 };
    for (let j = Math.max(0, j0 - r); j <= Math.min(mz - 1, j0 + r); j++)
      for (let i = Math.max(0, i0 - r); i <= Math.min(mx - 1, i0 + r); i++) for (const k in o) o[k] += F[k][j * mx + i];
    return o.n < 4
      ? { h: 18, g: 0.12, f: 0, gain: 0.97, calm: 0.25, n: o.n }
      : {
          n: o.n,
          h: o.h / o.n,
          g: o.g / o.n,
          f: o.f / o.n,
          gain: o.kn ? o.gain / o.kn : 0.97,
          calm: o.kn ? o.calm / o.kn : 0.25,
        };
  };
  const memo = new Map(),
    local = (x, z) => {
      const k = mi(x, z);
      let v = memo.get(k);
      if (!v) memo.set(k, (v = around(x, z)));
      return v;
    };
  //
  const limit = (x, y, z, r, o = {}) => {
    const t = S.track(x, z),
      s = t.s,
      d = t.d,
      lat = t.lat,
      ry = t.y;
    let m = Math.min(
      W.cap(x, z) - y - 0.5,
      S.wedgeRoom(x, y, z),
      S.gladeRoom(x, y, z, 2),
      S.lineRoom(x, y, z, r * 1.4),
    );
    if (s > C.s0 - 40 && s < W.mouth + 5) {
      if (d < Math.max(o.ledge ? 6 : 8, S.bridgeHalf(s, y) + 2 + r * 0.5)) return -1;
      if (s < C.s0 + 2 && lat > 0 && (lat < 45 || y > ry - 30)) return -1;
      if (s > W.mouth - 14 && d < 16) return -1;
    } else if (s <= C.s0 - 40 && d < 12) return -1;
    else if (s >= W.mouth && d < 10 && y < ry + 14) return -1;
    if (
      W.wet(x, y, z) ||
      S.shore(x, z) < 4 ||
      (o.floor || (o.skirt && W.D[W.idx(x, z)] > 15)
        ? S.creekD(x, z) < (o.floor ? 4 : -1e9)
        : W.ravD(x, z) < (o.ledge || o.skirt ? -1 : 3)) ||
      S.scour(x, y, z) > 0.4 ||
      S.fore(x, z) > 0.3
    )
      return -1;
    if (S.kept(x, z, 3) || W.footAt(x, z) > 0.2) return -1;
    if (lat > 0) m = Math.min(m, S.faceTop(x, z, r, o.ledge ? 0.15 : 0.05) - y);
    if (!o.ledge) m = Math.min(m, S.room(x, y, z) + (lat < 0 ? 8 : 0));
    if (lat < -20 && Q?.blocked?.(x, y, z, 12) && !o.ledge) return -1;
    if (T.alpsDrop?.({ x, y, z, height: 12 }) || (T.farClaim?.(x, z) || 0) > 0.2) return -1;
    if (!o.ledge) m = Math.min(m, W.openTop(x, z) - y + (o.skirt === 1 ? 6 : 0), W.roomAt(x, z));
    if (o.floor) m = Math.min(m, W.STREAM[W.idx(x, z)] - y + 6);
    //
    if (!o.forced) m = Math.min(m, (W.earlyTop(x, z) - y - 1) / 1.1);
    const pp = W.ppm(x, y + 8, z);
    if (pp > 0) m = Math.min(m, 480 / pp);
    return m;
  };
  //
  const out = [],
    resize = (t, h) => {
      const k = h / t.height;
      t.radius = (t.radius || 2) * Math.pow(k, 0.72);
      t.height = h;
      if (t.h0) t.h0 *= k;
      if (!t.skip) t.seat = true;
    };
  const edgeN = (x, z) => vn(x / 14, z / 14, 4511);
  for (const t of trees) {
    const k = W.idx(t.x, t.z);
    if (k < 0 || !(t.height > 0)) {
      out.push(t);
      continue;
    }
    //
    if (t.p4 || t.wall || t.accent) {
      W.accents.push([t.x, t.y, t.z]);
      if (t.p4 || t.x > 0) st.accents++;
      out.push(t);
      mark(t.x, t.z, 1.5);
      continue;
    }
    const { x, z } = t,
      u = ih(Math.round(x * 8), Math.round(z * 8), 4512),
      ch = W.chD[k] <= 4;
    let y = t.y,
      h = t.height,
      gone = false;
    if (ch) {
      const g = W.seat(x, z, 1.3),
        dy = g.y - 0.4 - y,
        zn = W.ZN[k];
      if (Math.abs(dy) > 0.8) {
        y = Math.min(g.y, g.lo + 0.5) - 0.5;
        st.reseat++;
      }
      //
      const west = x < 30 && z > -10,
        low = west && g.y < -75,
        east = zn === 2 && g.y < W.CEIL[k] - 8;
      const steep = low
        ? g.step > 14
        : W.SL[k] > (east ? 2.4 : west ? 1.6 : 1.2) + 0.25 * edgeN(x, z) ||
          g.sl > (east ? 3.2 : west ? 2.6 : 1.9) ||
          g.step > (east || west ? 10 : 7);
      if (
        steep ||
        W.wet(x, g.y, z) ||
        (!low && !east && W.scarAt(x, z) > 0.5 + 0.3 * u) ||
        (W.WOOD[k] >= 0 && W.WOOD[k] < 0.15 + 0.2 * u)
      )
        gone = true;
      else if (!low && (W.LOOSE[k] || zn === 3) && W.BARE[k] > 0.5 + 0.4 * u) gone = true;
      else if (zn && !west && !east && W.FACE[k] && W.SL[k] > 1.1 + 0.2 * edgeN(x, z)) gone = true;
      if (!gone && !low && Math.abs(W.D[k]) > 3) {
        const tr = S.track(x, z);
        if (tr.s > C.s0 - 10 && tr.s < W.mouth && tr.d < Math.max(6, S.bridgeHalf(tr.s, y) + 1)) gone = true;
        else if (tr.lat > 0) {
          const lim = Math.min(S.faceTop(x, z, 3, 0.1), S.lineRoom(x, y, z, 4) + y) - y;
          if (lim < h) {
            if (lim < Math.max(5, h * 0.5)) gone = true;
            else h = lim * (0.8 + 0.2 * u);
          }
        }
      }
      if (gone) st.cut++;
    }
    //
    if (!gone && !t.hero) {
      const lim = x < 30 && y < -75 ? 1e4 : Math.min(W.openTop(x, z) - y, W.roomAt(x, z));
      if (lim < h * 1.1 && (ch || !W.seenEarly(x, y, z, h))) {
        //
        const fam = family(x, z, 9, 4513),
          l2 = lim * (0.8 + 0.4 * fam.a);
        const soft = W.ZN[k] === 2 || (x > 100 && z < -90);
        if (x > 40 && x < 150 && z > 0 && W.built(1) && (W.ZN[k] !== 3 || W.floorAt(x, z) !== null)) {
          if (lim < h) {
            if (lim > 9) {
              h = lim * (0.8 + 0.2 * u);
              st.lowered++;
            } else {
              gone = true;
              st.opened++;
            }
          }
        } else if (l2 < h) {
          if (l2 > (soft ? 8 : Math.max(7, h * 0.62))) {
            h = l2 * (0.85 + 0.15 * u);
            st.lowered++;
          } else {
            gone = true;
            st.opened++;
          }
        }
      }
    }
    const cp = W.cap(x, z) - y;
    if (!gone && h * (t.seat || t.hero ? 1 : 1.2) > cp) {
      if (cp > Math.max(4, h * 0.5)) {
        h = Math.min(h, cp * (0.8 + 0.18 * u));
        st.capped++;
      } else {
        gone = true;
        st.capped++;
      }
    }
    if (gone) {
      touch(t);
      continue;
    }
    if (y !== t.y || h !== t.height) {
      touch(t);
      t.y = y;
      if (h !== t.height) resize(t, h);
    }
    out.push(t);
    mark(x, z, clamp(h * 0.09, 0.8, 2));
  }
  //
  const add = [],
    face = W.hero ? W.hero.az : -1.6;
  const sun = S.sun;
  //
  const broad = (x, z) => {
    const e = 24,
      gx = (W.lerp(W.GW, x + e, z) - W.lerp(W.GW, x - e, z)) / (2 * e),
      gz = (W.lerp(W.GW, x, z + e) - W.lerp(W.GW, x, z - e)) / (2 * e);
    return clamp(-(gx * sun[0] + gz * sun[1]) * 1.6, -1, 1);
  };
  const plant = (x, z, h, o = {}) => {
    if (add.length >= budget) return null;
    const k = W.idx(x, z);
    if (k < 0) return null;
    const r = clamp(h * 0.09, 0.8, 2) * (o.gap ?? 1);
    if (crowded(x, z, r)) return null;
    const g = W.seat(x, z, o.e ?? 1.2);
    if (g.sl > (o.sl ?? 1.1) || g.step > (o.step ?? 3.6)) return null;
    if (o.y !== undefined && Math.abs(g.y - o.y) > (o.dy ?? 3)) return null;
    if (!o.any && W.scarAt(x, z) > 0.4) return null;
    seed(x, z, 1);
    const lim = limit(x, g.y, z, clamp(h * 0.13, 1.5, 3.5), o),
      min = o.min ?? 6;
    if (lim < min) return null;
    if (h > lim) {
      if (lim < h * (o.give ?? 0.55)) return null;
      h = Math.max(min, lim * (0.78 + 0.22 * R()));
    }
    if (S.overFall(x, g.y, z, h, 3) > (o.floor ? 4 : 1)) return null;
    const L = local(x, z),
      f = family(x, z, 20, 4521),
      stand = family(x, z, 70, 4531);
    const gold = o.gold ?? clamp(L.g, 0.06, 0.3);
    const sp =
      o.sp ||
      (h > 7 && R() < (f.b < gold * 1.3 ? 0.6 : gold * 0.25)
        ? 'larch'
        : f.c * 0.6 + R() * 0.4 < 0.55
          ? 'fir'
          : 'spruce');
    const q = R(),
      q2 = R(),
      q3 = R(),
      v = 0.92 + 0.16 * q3,
      shade = 1 - S.lit(x, g.y + h * 0.7, z),
      open = o.open ?? 0.4,
      la = sp === 'larch';
    let id = 22000000 + 64 * ((R() * 0x1ffff) | 0),
      cls;
    if (h < 10.5) cls = h < 5.5 ? 'sap' : !la && R() < (o.ledge ? 0.2 : 0.45) ? 'under' : 'young';
    else {
      const l = HABIT[sp][o.habit || (open > 0.6 ? 'edge' : 'wood')];
      let nm;
      [cls, nm] = l[(R() * l.length) | 0].split('/');
      const M = LIB[sp + '/' + cls],
        want = M ? M.indexOf(nm) : -1;
      if (want >= 0)
        for (let i = 0; i < 63 && Math.min(M.length - 1, (hash1(id * 13 + 5) * M.length) | 0) !== want; i++) id++;
    }
    const dir = o.dir,
      old = stand.a - 0.5;
    const t = {
      x,
      y: Math.max(g.y - (o.sink ?? 1.8), Math.min(g.y, g.lo + 0.4)) - 0.4,
      z,
      id,
      species: sp,
      age: clamp(0.25 + h / 40 + 0.2 * (q3 - 0.5), 0.1, 1),
      height: h,
      yaw: q * 6.2832,
      tint: [v, v, v],
      hue: la ? 0.4 + 0.12 * f.b + 0.06 * q2 : 0.3 + 0.25 * f.c + 0.15 * q2,
      vigor: 0.8,
      crowd: 0.6,
      form: 'normal',
      hero: false,
      radius: crownOut(SPI[sp], h, 0.4),
      openYaw: dir ? Math.atan2(dir[1], dir[0]) : q * 6.2832,
      edge: open,
      s2: 1,
      s2face: face,
      second: true,
      lean: o.lean ?? 0.01 + 0.05 * q2 * q2,
      leanYaw: dir ? Math.atan2(dir[1], dir[0]) : q3 * 6.2832,
      s2w: 0.3 + 0.3 * shade,
      dress: 1,
      wild: 1,
      seat: true,
      wide: (la ? 1.14 : 1.2) + 0.3 * (R() - 0.5),
      tone: (la ? 1.0 : 0.97) + 0.22 * (R() - 0.5) - 0.06 * old,
      warm: R() - 0.5 - 0.4 * old,
      cls,
      clump: o.clump ?? f.id,
      crowding: 1 - open * 0.7,
      edgeAmt: open,
      layer: h < 9 ? 'regen' : 'canopy',
      fill: 0.12 + 0.35 * shade,
      p4: o.tag || 'wood',
    };
    if (dir) {
      t.edgeDir = dir;
      t.edgeAmt = 0.9;
    }
    if (L.f > 0.6 && !o.ledge && W.ppm(x, g.y, z) < 2.2) {
      t.skip = true;
      t.s2f = 1;
      t.h0 = h;
      t.y -= 0.5;
      delete t.seat;
    } else
      t.cwk = packLook(
        clamp(L.gain * (1 + 0.1 * broad(x, z) - 0.08 * old), 0.7, 1.3),
        0,
        L.calm,
        1.02 + 0.12 * (R() - 0.5),
        o.ledge ? 0.3 : 0,
        0,
        1,
      );
    mark(x, z, r);
    add.push(t);
    touch(t);
    st.added++;
    count(t.p4);
    return t;
  };
  //
  //
  const clump = (x, z, h, n, rad, o = {}) => {
    seed(x, z, 2);
    const Q2 = Array.from({ length: 240 }, R);
    let qi = 0;
    const q = () => Q2[qi++ % 240];
    const id = 3400000 + add.length,
      n0 = add.length;
    let a = null;
    const ax = o.dir ? -o.dir[1] : 1,
      az = o.dir ? o.dir[0] : 0,
      el = o.dir ? 1.5 : 1;
    for (let i = 0; i < n * 4 && add.length - n0 < n; i++) {
      if (!a && i > 6) break;
      const an = q() * 6.283,
        u = i ? 0.2 + 0.9 * q() : 0,
        pa = Math.cos(an) * rad * u * el,
        pb = (Math.sin(an) * rad * u) / el,
        v = q(),
        w = q();
      const t = plant(
        x + pa * ax - pb * az,
        z + pa * az + pb * ax,
        a ? Math.max(4.5, a.height * (1.0 - 0.45 * u + 0.25 * (v - 0.5))) : h,
        a
          ? {
              ...o,
              sp: w < 0.85 ? a.species : undefined,
              clump: id,
              min: Math.min(o.min ?? 6, 4.5),
              give: 0.4,
              y: a.y + 1,
              dy: o.dy ?? 5,
            }
          : { ...o, clump: id },
      );
      if (t) a ||= t;
    }
    if (a && add.length - n0 < (o.least || 1)) {
      st.added -= add.length - n0;
      st[o.tag] -= add.length - n0;
      add.length = n0;
      return null;
    }
    return a;
  };
  const spots = (list, most, apart, fn) => {
    list.sort((a, b) => b.s - a.s);
    const put = [];
    for (const s of list) {
      if (put.length >= most) break;
      if (put.some((p) => Math.hypot(p.x - s.x, p.z - s.z, (p.y - s.y) * 0.8) < apart)) continue;
      if (fn(s)) put.push(s);
    }
    return put;
  };
  const vis = (x, y, z) => {
    let v = 0;
    for (const m of W.views) {
      const q = m.proj(x, y + 4, z);
      if (q && Math.abs(q.x) < 1.05 && Math.abs(q.y) < 1.05 && !W.hidden(m.p, x, y + 6, z, 3))
        v += m === W.hero ? 2 : 1;
    }
    return v;
  };
  const dirAt = (k) => [W.DX[k], W.DZ[k]];
  const faceOf = (zn) => W.faces.find((f) => f.zn === zn);
  const head = faceOf(2),
    crest = head?.crest;
  //
  const summit = (x, y, z, n = 0) =>
    crest ? ss(crest[1] - 30, crest[1] - 16, y + 8 * n) * (1 - ss(40, 70, Math.hypot(x - crest[0], z - crest[2]))) : 0;
  W.summit = summit;
  const accented = (x, y, z, r = 20) =>
    W.accents.some((p) => Math.hypot(p[0] - x, p[2] - z) < r && !(Math.abs(p[1] - y) > 25));
  //
  const onFace = (x, y, z, k) => {
    const f = faceOf(W.ON[k] || W.ZN[k]),
      p = f?.look(x, z);
    if (!p) return null;
    const l = Math.hypot(x - f.m.p[0], z - f.m.p[2]);
    return l > p.l - 8 && l < p.l2 + 8 ? { f, p, up: (y - p.vis) / p.h } : null;
  };
  const gullies = W.scars.filter((s) => s.gully);
  //
  const perch = (x, y, z, r) => {
    let best = null,
      bs = 1e9;
    const e = clamp(r, 1.5, 4);
    for (let a = -e; a <= e; a += e / 2)
      for (let b = -e; b <= e; b += e / 2) {
        const g = W.seat(x + a, z + b, 0.7),
          dy = Number.isFinite(y) ? Math.abs(g.y - y) : 0;
        if (dy > 5) continue;
        const sc = g.sl * 2 + dy * 0.5 + Math.hypot(a, b) * 0.3;
        if (sc < bs) {
          bs = sc;
          best = { x: x + a, y: g.y, z: z + b, sl: g.sl };
        }
      }
    return best;
  };
  const cand = [];
  for (const l of W.ledges) {
    const p = perch(l.x, l.y, l.z, l.r);
    if (p && p.sl < 2.5) cand.push({ ...p, r: l.r, named: true });
  }
  for (let k = 0; k < W.N; k++) {
    if (!W.CH[k] || W.LOOSE[k] || W.G[k] - W.DN[k] < 10 || W.UP[k] - W.G[k] < 8 || W.fD[k] > 6) continue;
    const x = W.cx(k),
      z = W.cz(k),
      g = W.seat(x, z, 1.2);
    if (g.sl > 1.1 || (x < 30 && g.y < -75)) continue;
    const dx = W.DX[k],
      dz = W.DZ[k];
    if (g.y - W.gAt(x + dx * 10, z + dz * 10) < 9 || W.gAt(x - dx * 10, z - dz * 10) - g.y < 7) continue;
    let r = 1.5;
    while (
      r < 8 &&
      Math.abs(W.H(x - dz * r, z + dx * r) - g.y) < 1.8 &&
      Math.abs(W.H(x + dz * r, z - dx * r) - g.y) < 1.8
    )
      r += 1.5;
    if (r >= 3) cand.push({ x, y: g.y, z, r, sl: g.sl });
  }
  const perZone = {};
  W.groups = spots(
    cand.filter((l) => {
      const k = (l.k = W.idx(l.x, l.z));
      if (k < 0 || summit(l.x, l.y, l.z) > 0.3 || accented(l.x, l.y, l.z)) return false;
      const F = onFace(l.x, l.y, l.z, k);
      l.zn = F ? F.f.zn : W.ZN[k];
      let s = Math.min(l.r, 8) * 0.6 + (l.named ? 4 : 0) + 2 * ih(l.x | 0, l.z | 0, 4541) - l.sl * 2;
      if (gullies.some((g) => Math.hypot(g.x - l.x, g.z - l.z) < g.r + 10)) s += 3;
      if (F) {
        //
        if (F.p.core > (l.named && l.zn === 2 ? 0.8 : 0.5) && (l.zn !== 2 || F.p.cleft < 0.5)) return false;
        if (F.up < F.p.give - 0.05 && (l.zn === 2 || l.zn === 3)) return false;
        if (l.zn === 1 && F.p.cleft < 0.3 && F.p.end < 0.5) return false;
        s += 3 * F.p.cleft + 2 * F.p.end + 2;
      }
      l.v = vis(l.x, l.y, l.z);
      l.s = s + l.v * 1.5;
      return l.v > 0;
    }),
    P('ledges', 9),
    P('ledgeGap', 34),
    (l) => {
      if ((perZone[l.zn] || 0) >= [2, 1, 3, 3, 1][l.zn]) return false;
      const u = ih(l.x | 0, l.z | 0, 4542),
        h = clamp(11 + l.r + 5 * u, 11, 20);
      const a = clump(l.x, l.z, h, 6 + ((u * 4) | 0), clamp(l.r + 1.5, 4, 7), {
        tag: 'ledge',
        ledge: true,
        habit: 'ledge',
        dir: dirAt(l.k),
        open: 1,
        lean: 0.03 + 0.05 * u,
        sl: 2.6,
        step: 5.5,
        e: 0.8,
        sink: 2.5,
        y: l.y,
        dy: 6,
        min: 7,
        gap: 0.55,
        give: 0.5,
        gold: 0.15,
        least: 4,
      });
      if (a) {
        l.t = a;
        perZone[l.zn] = (perZone[l.zn] || 0) + 1;
      }
      return !!a;
    },
  );
  //
  const feet = [],
    rims = [];
  for (const f of W.faces) {
    for (const q of f.clumps) feet.push({ x: q.x - q.ux * 4, y: q.foot, z: q.z - q.uz * 4, q, s: 1 });
    if (f.zn === 2 || f.zn === 3)
      for (const q of f.prof)
        if (q.core < 0.4)
          rims.push({
            x: q.tx + q.ux * 4,
            y: q.top,
            z: q.tz + q.uz * 4,
            q,
            s: ih(q.i, f.zn, 4561) * 2 + q.cleft + q.end,
          });
  }
  W.feet = spots(
    feet,
    12,
    20,
    (s) =>
      !!clump(s.x, s.z, clamp(s.q.h * 0.5, 14, 30), 10, 7, {
        tag: 'foot',
        dir: [-s.q.ux, -s.q.uz],
        open: 0.8,
        sl: 2.2,
        step: 7,
        sink: 3,
        dy: 12,
        give: 0.4,
        min: 7,
        least: 4,
        gap: 0.8,
      }),
  );
  W.rims = spots(
    rims,
    P('rims', 4),
    40,
    (s) =>
      !summit(s.x, s.y, s.z) &&
      !accented(s.x, s.y, s.z) &&
      !!clump(s.x, s.z, 12 + 6 * ih(s.x | 0, s.z | 0, 4563), 7, 5, {
        tag: 'rim',
        dir: [-s.q.ux, -s.q.uz],
        open: 0.9,
        sl: 1.8,
        step: 5,
        dy: 6,
        min: 6,
        least: 4,
        gap: 0.7,
      }),
  );
  //
  const step = 3.4 / Math.sqrt(Math.max(0.2, dens));
  for (let z = W.z0 + 6; z < W.z1 - 6; z += step)
    for (let x = W.x0 + 6; x < W.x1 - 6; x += step) {
      const k0 = W.idx(x, z),
        apron = head && W.CEIL[k0] < 9e3 && x > 100 && z < -85;
      if (W.chD[k0] > 3 && !apron) continue;
      seed(x, z, 3);
      const xx = x + (R() - 0.5) * step,
        zz = z + (R() - 0.5) * step,
        k = W.idx(xx, zz);
      if (k < 0) continue;
      const u = R(),
        v = R(),
        y = W.G[k],
        n = fbm(xx / 22, zz / 22, 2, 4551),
        want = W.WOOD[k],
        zn = W.ON[k] || W.ZN[k],
        east = zn === 2 || zn === 3;
      const F = onFace(xx, y, zz, k);
      let skirt = 0,
        floor = false;
      if (want >= 0) {
        if (u > want) continue;
      } else {
        if ((W.LOOSE[k] && W.BARE[k] > 0.3 + 0.3 * u) || (zn === 3 && W.BARE[k] > 0.6 + 0.3 * u)) continue;
        if (summit(xx, y, zz, n) > 0.4) continue;
        //
        if (xx > 50 && W.floorAt(xx, zz) !== null) {
          //
          const fore = faceOf(1),
            fp = fore?.look(xx, zz);
          if (
            W.roomAt(xx, zz) < 7 ||
            W.SL[k] > 1.9 + 0.2 * n ||
            (F && F.up > 0.12 && fp?.zn === 1 && fp.x < 108) ||
            (fp && fp.core > 0.15 + 0.3 * n)
          )
            continue;
          floor = true;
        } else if (zn === 1 || zn === 4 || (xx > 40 && xx < 150 && zz > -60 && zz < 110 && y < -45)) continue;
        if (xx < 30 && zz > -10) continue;
        if (F && east) {
          //
          const lim = F.p.give * 0.85 + 0.12 * n + 0.1 * Math.max(0, F.p.cleft);
          if (F.up > lim) continue;
          skirt = 1;
          if (W.SL[k] > (zn === 2 ? 3.4 : 1.6) + 0.4 * n) continue;
        } else if (!floor) {
          //
          const side = zn === 2 && y < 15 + 12 * n && (xx < 125 || W.DZ[k] < 0.3);
          if (side) skirt = 0.8;
          const back = side ? 1.4 : W.DZ[k] < 0.1 ? 0.5 : apron ? 0.6 : 0.15;
          if (W.SL[k] > 1.1 + back + 0.3 * n) continue;
          //
          if (!side && y - W.DN[k] > 14 && W.UP[k] - y < 12 && W.fD[k] < 3 + 10 * sat(0.5 + n * 1.6)) continue;
          if (apron) skirt = 0.6;
        }
        if (local(xx, zz).n < 6 && !W.OWN[k] && !skirt && !floor) continue;
        if (zn === 2 && !skirt && W.DZ[k] < -0.2 && u > 0.6) continue;
      }
      const L = local(xx, zz),
        stand = family(xx, zz, 70, 4531),
        f = family(xx, zz, 16, 4552);
      const edge = 1 - ss(2, 14, W.fD[k]);
      let h =
        clamp(L.h, skirt ? 18 : 14, 26) *
        (0.85 + 0.35 * stand.a) *
        (0.8 + 0.4 * f.core + 0.3 * (v - 0.5)) *
        (1 - (skirt ? 0.1 : 0.25) * edge);
      if (skirt === 1) h *= 1.15;
      //
      if (skirt && skirt !== 0.8 && zn === 2) {
        const p = head?.look(xx, zz);
        if (p && y < p.vis) h = Math.max(h, Math.min(34, p.vis - y + 10 + 8 * v));
      }
      if (R() < 0.12) h *= 0.55;
      if (floor) {
        plant(xx, zz, clamp(h, 10, 22), {
          tag: 'floor',
          floor: true,
          sl: 2.4,
          step: 7,
          sink: 3,
          open: 0.5,
          gap: 0.75,
          min: 6,
          give: 0.35,
        });
        continue;
      }
      plant(xx, zz, Math.max(6, h), {
        tag: 'wood',
        sl: skirt ? 4 : 1.9,
        step: skirt ? 11 : 6,
        sink: skirt ? 4 : 3,
        open: 0.3 + 0.4 * edge,
        dir: edge > 0.5 ? dirAt(k) : undefined,
        gap: (skirt ? 0.75 : 0.95) + 0.25 * stand.b,
        min: 6,
        give: skirt ? 0.4 : 0.55,
        any: skirt > 0,
        skirt,
        forced: Math.abs(W.D[k]) > 3,
      });
    }
  mixGrow(ctx, { W, plant, st, out, add, resize });
  for (const t of add) out.push(t);
  trees.length = 0;
  for (const t of out) trees.push(t);
  W.trees = add;
  if (api && touched.size) {
    for (const key of ['stumps', 'burntLogs', 'ledges', 'canopyUnder']) {
      const A = api[key];
      if (Array.isArray(A)) {
        let n = 0;
        for (const o of A) {
          const k = o && Number.isFinite(o.x) ? W.idx(o.x, o.z) : -1;
          if (k < 0 || Math.abs(W.D[k]) < 2) A[n++] = o;
        }
        A.length = n;
      }
    }
    //
    const list = ctx.forest?.coverTrees || api.coverTrees;
    if (Array.isArray(list) && list !== trees)
      queueMicrotask(() => {
        for (const [x, z, y] of touched.values())
          list.push({ x, y, z, height: 0, species: 'log', hero: false, skip: true });
      });
  }
  st.site = W.ms;
  st.ms = Math.round(performance.now() - t0);
  ctx.p4grove = st;
  if (ctx.forest) ctx.forest.p4grove = st;
  console.log('p4grove: ' + JSON.stringify(st));
  return st;
}
