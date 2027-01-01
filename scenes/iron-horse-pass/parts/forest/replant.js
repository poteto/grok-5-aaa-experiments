//
import { mix, ss, vn, fbm, rng } from './snoise.js';
import * as P from './trees/placement.js';
import { blendSeam } from './trees/seam2.js';
import { handBackClose } from './trees/close2.js';

function hsh(i) {
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
  return ((i ^ (i >>> 16)) >>> 0) / 4294967296;
}

export function replant(trees, H, ctx) {
  const views = H.views.slice(-2);
  if (!views.length) return;
  const cams = views.flatMap((v) => (v.cams || [v.c]).map((c) => ({ ...c, late: v.t0 >= 25 })));
  const seen = (t) => {
    for (const c of cams) {
      for (let k = 0; k < 2; k++) {
        const q = c.proj(t.x, t.y + t.height * (k ? 1 : 0.3), t.z);
        if (!q) continue;
        const m = t.height / (q.w * c.th);
        if (Math.abs(q.x) < 1.12 + m * 0.4 && Math.abs(q.y) < 1.15 + m * 0.6) return c;
      }
    }
    return null;
  };
  const mine = [],
    set = new Set();
  for (const t of trees) {
    if (t.skip || t.species === 'log' || t.form === 'charred' || !(t.height > 0)) continue;
    const c = seen(t);
    if (!c) continue;
    t.s2face = c.az;
    mine.push(t);
    set.add(t);
  }
  if (!mine.length) return;
  const Q = (k, d) => {
    const v = +(ctx.param?.(k, -1) ?? -1);
    return v < 0 ? d : v;
  };
  if (Q('f2place', 1)) {
    const stats = {};
    const late = views[views.length - 1];
    P.placeForest(trees, {
      ...H,
      layout: ctx.layout,
      stats,
      tag: true,
      scrubAs: 'sapling',
      air: Q('pair', undefined),
      seed: Q('pseed', undefined),
      groupSize: Q('pgroup', undefined),
      stature: Q('pstature', KD.stature),
      open: Q('popen', KD.open),
      larch: Q('plarch', KD.larch),
      density: Q('pdens', KD.density),
      scrub: Q('pscrub', KD.scrub),
      darkKeep: Q('pdark', KD.darkKeep),
      odd: Q('podd', KD.odd),
      cluster: Q('pcluster', KD.cluster),
      grade: Q('pgrade', KD.grade),
      hostScale: Q('phost', KD.hostScale),
    });
    replant.stats = stats;
    for (const t of trees) {
      if (t.skip || t.species === 'log' || t.form === 'charred' || !(t.height > 0)) continue;
      const c = seen(t);
      if (!c && !t.second) continue;
      t.s2 = 1;
      t.s2face = (c || cams[cams.length - 1]).az;
      if (t.scrub || t.species === 'scrub') {
        if (t.species === 'scrub') t.species = 'fir';
        if (hsh(t.id | 0) < 0.7) t.specimen = 'B1';
      }
      if (t.form === 'snag') t.species = 'snag';
    }
    replant.seam = blendSeam(trees, H, late.c, Q);
    replant.seam.back = handBackClose(trees, H.views, Q('f2close', 260));
    return;
  }
  const keep = (t) => !!(t.hero || t.framing || t.seat);
  const res = new Set(
    fallback(mine, { keep, H, cam: views[views.length - 1].c, st: Q('f2grp', 1), sep: Q('f2sep', 0.85) }),
  );
  let w = 0;
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    if (set.has(t)) {
      if (!res.has(t)) continue;
      t.s2 = 1;
    }
    trees[w++] = t;
  }
  trees.length = w;
}
const KD = {};

//
//
function fallback(list, env) {
  const H = env.H,
    cam = env.cam,
    st = env.st;
  const rnd = rng(4242);
  //
  const seeds = [];
  for (const t of list)
    if (t.height > 8 && hsh((t.id | 0) * 3 + 1) < 0.08) {
      const fx = t.x - cam.p[0],
        fz = t.z - cam.p[2],
        l = Math.hypot(fx, fz) || 1;
      seeds.push({ x: t.x, z: t.z, fx: fx / l, fz: fz / l, k: 0 });
    }
  const dist2 = (s, x, z) => {
    const dx = x - s.x,
      dz = z - s.z,
      al = (dx * s.fx + dz * s.fz) * 0.45,
      pe = dx * s.fz - dz * s.fx;
    return al * al + pe * pe;
  };
  const G = [];
  for (const s of seeds) {
    if (G.some((g) => dist2(g, s.x, s.z) < 24 * 24)) continue;
    const az = Math.atan2(s.x - cam.p[0], s.z - cam.p[2]) * 11;
    G.push({
      ...s,
      n: 0,
      L: 0,
      tall: Math.max(0, Math.min(1, 0.5 + 0.95 * vn(az, 3.3, 5) + 0.3 * sp(rnd()))),
      mixk: rnd(),
    });
    rnd();
  }
  const gc = new Map(),
    CK = (i, j) => (i + 500) * 1000 + j + 500;
  for (const g of G) {
    const k = CK(Math.floor(g.x / 60), Math.floor(g.z / 60));
    if (!gc.has(k)) gc.set(k, []);
    gc.get(k).push(g);
  }
  const info = new Map();
  for (const t of list) {
    const wx = t.x + vn(t.x / 20, t.z / 20, 3) * 6,
      wz = t.z + vn(t.x / 20, t.z / 20, 4) * 6;
    let a = null,
      da = 1e9,
      db = 1e9;
    const ci = Math.floor(wx / 60),
      cj = Math.floor(wz / 60);
    for (let i = -1; i <= 1; i++)
      for (let j = -2; j <= 2; j++)
        for (const g of gc.get(CK(ci + i, cj + j)) || []) {
          const d = dist2(g, wx, wz);
          if (d < da) {
            db = da;
            da = d;
            a = g;
          } else if (d < db) db = d;
        }
    if (!a) continue;
    const rim = Math.sqrt(db) - Math.sqrt(da);
    info.set(t, { g: a, rim });
    if (t.height > 5) {
      a.n++;
      if (t.species === 'larch') a.L++;
    }
  }
  //
  const NB = 48,
    front = new Float32Array(NB).fill(1e9),
    cols = Array.from({ length: NB }, () => []);
  const colOf = (t) => {
    const q = cam.proj(t.x, t.y, t.z);
    if (!q) return null;
    const b = Math.floor(((q.x + 1.2) / 2.4) * NB);
    return b >= 0 && b < NB ? [b, q] : null;
  };
  for (const t of list) {
    if (t.height < 6) continue;
    const c = colOf(t);
    if (c && c[1].w > 170) cols[c[0]].push(c[1].w);
  }
  for (let b = 0; b < NB; b++)
    if (cols[b].length > 6) {
      cols[b].sort((x, y) => x - y);
      front[b] = cols[b][(cols[b].length * 0.06) | 0];
    }
  const out = [],
    tong = [];
  for (const t of list) {
    const r = (k) => hsh((t.id | 0) * 11 + k),
      d = H.dark(t.x, t.z) || 0,
      I = info.get(t);
    if (env.keep(t) || !I || t.species === 'snag') {
      out.push(t);
      continue;
    }
    const g = I.g,
      share = g.L / Math.max(1, g.n);
    const amp = mix(1, 0.8, ss(0.2, 0.6, d)) * st;
    //
    const edge = ss(0, 10, I.rim);
    const isOpen = fbm(t.x / 45, t.z / 110, 2, 9) > 0.12 - 0.1 * (st - 1);
    let small = t.height < 5;
    let f = 1 + amp * ((g.tall - 0.48) * 0.9 + (edge - 0.7) * 0.35);
    f *= 0.9 + 0.3 * r(2);
    if (r(6) < 0.08) f *= 1.25;
    else if (r(6) > 0.88) f *= 0.7;
    let cut = isOpen && I.rim < 5 * amp && r(1) < 0.8;
    const c = colOf(t);
    if (c && c[1].w > 170 && Math.abs(c[1].x) < 0.75 && !small) {
      const sx = c[1].x + vn(t.x / 40, t.z / 40, 31) * 0.03;
      const roll = vn(sx * 9, 1.7, 33) * 1.3 + vn(sx * 23, 4.1, 34) * 0.5;
      f = mix(f, (1.12 + 0.5 * roll * amp) * (0.88 + 0.28 * r(2)), 0.6 * ss(0.75, 0.5, Math.abs(c[1].x)));
      if (roll < -0.55 && amp > 0.7 * st && r(13) < 0.6) f *= 0.5;
    }
    if (c && c[1].w > 170 && front[c[0]] < 1e8 && Math.abs(c[1].x) < 1.05) {
      const step = 14 * amp * Math.max(0, vn(g.x / 30 + g.z / 400, 0.5, 21) * 1.6 + 0.2);
      const into = c[1].w - front[c[0]] - step + 10 * sp(r(7));
      if (into < 0) {
        if (r(8) < 0.6) f = Math.min(f, 0.5 + 0.25 * r(9));
        else {
          continue;
        }
      } else f *= mix(0.85, 1, ss(0, 25, into));
      if (step < 5 && into > -5 && into < 40 && !small && t.height > 9 && r(12) < 0.3 && amp > 0.5) tong.push(t);
    }
    if (cut && !small) {
      if (r(10) < 0.2) {
        f = 0.45;
      } else continue;
    }
    //
    if (!small && d < 0.3) {
      if (share < 0.2 && g.mixk < 0.14 && r(11) < 0.85) t.species = 'larch';
      else if (share > 0.4 && r(11) < 0.15) t.species = 'larch';
      else if (share < 0.35 && t.species === 'larch' && r(11) < 0.3) t.species = 'spruce';
      if (t.species === 'larch' && (t.hue === undefined || t.hue < 0.2)) t.hue = 0.4;
    }
    if (!small) {
      let h = Math.max(3.5, t.height * f);
      h *= 1 + 0.1 * Math.max(-1, Math.min(1, (t.height - 13) / -10));
      if (h > 22) h = 22 + 7 * (1 - Math.exp(-(h - 22) / 9));
      if (h > t.height) h = Math.max(t.height, Math.min(h, H.room(t.x, t.y, t.z)));
      t.radius = ((t.radius || t.height * 0.16) * h) / t.height;
      t.height = h;
      if (!t.form || t.form === 'normal') {
        const q = r(3);
        if (q < 0.08) t.form = 'sparse';
        else if (q < 0.12) t.form = 'deadtop';
      }
      t.lean = r(4) < 0.2 ? 0.04 + 0.05 * r(5) : 0.03 * r(5);
      t.crowd = Math.max(0.2, Math.min(0.9, (t.crowd ?? 0.6) * mix(0.6, 1.1, edge)));
    }
    out.push(t);
  }
  //
  let nt = 0;
  for (const t of tong) {
    if (nt > 140) break;
    const dx = cam.p[0] - t.x,
      dz = cam.p[2] - t.z,
      l = Math.hypot(dx, dz),
      k = (8 + 22 * rnd()) / l;
    const x = t.x + dx * k + sp(rnd()) * 4,
      z = t.z + dz * k + sp(rnd()) * 4,
      y = H.ground(x, z);
    let h = t.height * (0.45 + 0.4 * rnd());
    if (
      !((H.foot(x, z) || 0) > 0.45) ||
      Math.abs(H.ground(x + 2, z) - y) > 1.6 ||
      Math.abs(H.ground(x, z + 2) - y) > 1.6
    )
      continue;
    h = Math.min(h, H.room(x, y, z));
    if (!(h > 5) || !H.fits(x, y, z, h, h * 0.12)) continue;
    out.push({
      ...t,
      id: H.id(),
      x,
      y: y - 0.2,
      z,
      height: h,
      radius: h * 0.15,
      crowd: 0.35,
      form: 'normal',
      age: 0.45,
      lean: 0.03,
    });
    nt++;
  }
  //
  out.sort((a, b) => env.keep(b) - env.keep(a) || b.height - a.height);
  const cells = new Map(),
    fin = [];
  for (const t of out) {
    if (t.height < 6 || t.species === 'snag') {
      fin.push(t);
      continue;
    }
    const ci = Math.floor(t.x / 8),
      cj = Math.floor(t.z / 8);
    let ok = true;
    const sep = env.sep * ((H.dark(t.x, t.z) || 0) > 0.5 ? 0.85 : 1);
    if (!env.keep(t))
      for (let i = -1; i <= 1 && ok; i++)
        for (let j = -1; j <= 1 && ok; j++)
          for (const o of cells.get(CK(ci + i, cj + j)) || [])
            if (
              Math.hypot(o.x - t.x, o.z - t.z) <
              sep *
                (o.species === 'larch' && t.species === 'larch' ? 0.17 : 0.13) *
                (o.height + t.height) *
                (t.height < o.height * 0.5 ? 0.7 : 1)
            ) {
              ok = false;
              break;
            }
    if (!ok) continue;
    const k = CK(ci, cj);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push(t);
    fin.push(t);
  }
  return fin;
}
const sp = (v) => v * 2 - 1;
