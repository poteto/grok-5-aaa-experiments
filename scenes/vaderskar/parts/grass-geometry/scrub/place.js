import { planMap, coverTiles } from './cover.js';

export function hash(i, j, s = 0) {
  let h = Math.imul(i | 0, 0x27d4eb2d) ^ Math.imul(j | 0, 0x165667b1) ^ Math.imul(s | 0, 0x9e3779b9);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function vnoise(x, z, s = 0) {
  const i = Math.floor(x),
    j = Math.floor(z);
  let u = x - i,
    v = z - j;
  u = u * u * (3 - 2 * u);
  v = v * v * (3 - 2 * v);
  const a = hash(i, j, s),
    b = hash(i + 1, j, s),
    c = hash(i, j + 1, s),
    d = hash(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x, z, s = 0) =>
  vnoise(x, z, s) * 0.55 +
  vnoise(x * 2.1 + 7, z * 2.1 + 3, s + 1) * 0.3 +
  vnoise(x * 4.3 + 1, z * 4.3 + 9, s + 2) * 0.15;
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

function footprints(G, L) {
  const cell = 16,
    map = new Map();
  const add = (o, R) => {
    for (let j = Math.floor((o.z - R) / cell); j <= Math.floor((o.z + R) / cell); j++)
      for (let i = Math.floor((o.x - R) / cell); i <= Math.floor((o.x + R) / cell); i++) {
        const k = i * 4096 + j;
        (map.get(k) || map.set(k, []).get(k)).push(o);
      }
  };
  for (const f of G.feet || [])
    add(
      { x: f.x, z: f.z, c: Math.cos(f.rotY || 0), s: Math.sin(f.rotY || 0), hw: f.w / 2, hd: f.d / 2 },
      Math.hypot(f.w, f.d) / 2 + 4,
    );
  for (const b of L.buildings || []) if (b.kind === 'lighthouse') add({ x: b.x, z: b.z, r: 60 }, 64);
  return (x, z) => {
    const l = map.get(Math.floor(x / cell) * 4096 + Math.floor(z / cell));
    if (!l) return 99;
    let m = 99;
    for (const o of l) {
      const dx = x - o.x,
        dz = z - o.z;
      let d;
      if (o.r !== undefined) d = Math.hypot(dx, dz) - o.r;
      else {
        const a = Math.abs(o.c * dx - o.s * dz) - o.hw,
          b = Math.abs(o.s * dx + o.c * dz) - o.hd;
        d = Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0);
      }
      if (d < m) m = d;
    }
    return m;
  };
}

function trackDepth(G, x, z, verge) {
  if (!G.narrowPaths || !G.trackAt) return -99;
  const t = G.trackAt(x, z);
  if (!t) return -99;
  const tr = t.track || {};
  const w = verge
    ? Math.max(tr.tread || 0, (tr.verge || 0) * (tr.faint ? 0.6 : 1))
    : Math.max(tr.tread || 0, tr.mown ? tr.verge || 0 : 0);
  return w / 2 - t.d;
}

const FAM = {
  juniper: ['jcol', 'jspire', 'jcone', 'jtwin', 'jgroup', 'jragged', 'jwide', 'jyoung', 'jwind', 'jmat'],
  broadleaf: ['leafy', 'leafy2', 'leafy3', 'rasp'],
  rose: ['rose', 'rose2'],
};

export function plant(env, plan, M, opt) {
  const G = env.ground,
    L = env.layout,
    seed = env.seed | 0 || 1;
  const idx = Object.fromEntries(M.models.map((m, i) => [m.name, i]));
  const foot = footprints(G, L),
    c = {},
    p = {};
  const shrubs = [],
    herbs = [];
  let cover = [],
    map = null;
  const slopeAt = (x, z, e) => [
    (G.heightAt(x + e, z) - G.heightAt(x - e, z)) / (2 * e),
    (G.heightAt(x, z + e) - G.heightAt(x, z - e)) / (2 * e),
  ];
  if (opt.shrubs)
    for (const q of plan.shrubs) {
      const { x, z } = q;
      const sd = (q.seed | 0) + seed * 7919,
        rnd = (k) => hash(sd, Math.round(x * 10), k);
      const y = G.heightAt(x, z);
      let r = q.r || 1,
        h = q.h || 1.5;
      if (trackDepth(G, x, z, true) > -r * 0.5) continue;
      if (foot(x, z) < 0.2) continue;
      if (G.underCrown && G.underCrown(x, z, r)) continue;
      const cap = Math.min(G.clearAt ? G.clearAt(x, z) : 99, G.capAt ? G.capAt(x, z) : 99);
      const lim = q.hand ? Math.max(cap, Math.min(1.2, G.capAt ? G.capAt(x, z) : 99)) : cap + 0.1;
      if (h > lim) {
        if (lim < 0.4) continue;
        r *= Math.max(0.7, lim / h);
        h = lim;
      }
      const list = FAM[q.kind] || FAM.juniper;
      let mi = 0,
        best = 1e9;
      for (const n of list) {
        const i = idx[n];
        if (i === undefined) continue;
        const m = M.models[i];
        const e =
          Math.abs(Math.log(h / r / (m.h / m.r))) * 1.6 +
          Math.abs(Math.log(Math.sqrt((r * h) / (m.r * m.h)))) * 0.5 +
          rnd(70 + i) * 0.7 +
          (m.bias || 0);
        if (e < best) {
          best = e;
          mi = i;
        }
      }
      const m = M.models[mi];
      const rf = Math.max(r * 1.08, 0.55 + r * 0.5);
      let s = clamp(rf / m.r, 0.45, 2.6),
        sy = clamp(h / m.h, s * 0.6, s * 1.6);
      if (m.h * sy > lim) sy = lim / m.h;
      const rr = m.r * s;
      const [sx, sz] = slopeAt(x, z, Math.max(0.6, rr * 0.7)),
        sl = Math.hypot(sx, sz);
      const tone = (q.tone ?? 0.5) - 0.5,
        nb = fbm(x / 25, z / 25, 31) - 0.5;
      const v = 1 + tone * 0.4 + nb * 0.2,
        hue = (rnd(7) - 0.5) * 0.7 + nb * 0.8 + tone * 0.4;
      const tint =
        m.kind === 0
          ? [v * (1 + hue * 0.22), v * (1 + hue * 0.04), v * (1 - hue * 0.25)]
          : [v * (1 + hue * 0.2), v, v * (1 - hue * 0.2)];
      const rot = m.name === 'jwind' ? opt.windRot + (rnd(8) - 0.5) * 1.2 : rnd(8) * 6.2832;
      const drape = m.h / m.r < 1.3 ? 0.7 : m.h / m.r < 2.2 ? 0.45 : 0.2,
        k = Math.min(1, 0.8 / Math.max(sl, 1e-3));
      shrubs.push({
        x,
        y: y - 0.08 - Math.min(sl, 1) * rr * 0.2,
        z,
        s,
        sy,
        rot,
        m: mi,
        tint,
        ph: rnd(9),
        sx: sx * drape * k,
        sz: sz * drape * k,
        sway: m.kind === 0 ? 0.035 : 0.05,
        r: rr,
        h: m.h * sy,
      });
    }
  if (opt.cover) {
    const near = G.nearAt || (() => 0),
      res = [1, 99];
    const clear = (x, z, spill) => {
      G.coverAt(x, z, c);
      let k = (1 - clamp(((c.path || 0) - 0.25) / 0.35, 0, 1)) * (1 - (c.built || 0));
      if (k > 0 && foot(x, z) < 0.1) k = 0;
      if (spill && k > 0) {
        if (near(x, z) > 0.5 || G.heightAt(x, z) < 0.3) k = 0;
        else if (G.flooded) k *= G.flooded.keep(x, z);
      }
      if (k > 0 && G.narrowPaths) k *= ss(0, 0.4, -trackDepth(G, x, z, false));
      res[0] = k * opt.coverDensity;
      res[1] = G.capAt ? G.capAt(x, z) : 99;
      return res;
    };
    map = planMap(plan, clear, G);
    cover = coverTiles(map, G, [4, 8]);
    const g = plan.grids[0],
      A = g.data,
      S = 0.7;
    let eye = null,
      lens = 30;
    for (const v of Object.values(L.views || {}))
      if (v && v.position && !v.ortho && v.fovY < lens) {
        lens = v.fovY;
        eye = v.position;
      }
    const frame = (x, z) => {
      if (!eye) return [x * 0.25, z];
      const dx = x - eye[0],
        dz = z - eye[2];
      return [Math.hypot(dx, dz) * 0.08, Math.atan2(dz, dx) * 220];
    };
    const drift = (x, z, sc, sd) => {
      const [u, v] = frame(x, z);
      return vnoise(u / sc, v / sc, sd) * 0.7 + vnoise((u / sc) * 2.2, (v / sc) * 2.2, sd + 1) * 0.3;
    };
    const group = (x, z) => {
      const [u, v] = frame(x, z),
        C = 3.2,
        i0 = Math.floor(u / C),
        j0 = Math.floor(v / C);
      let best = 0;
      for (let j = j0 - 1; j <= j0 + 1; j++)
        for (let i = i0 - 1; i <= i0 + 1; i++) {
          if (hash(i, j, 71) < 0.1) continue;
          const cu = (i + 0.3 + 0.4 * hash(i, j, 72)) * C,
            cv = (j + 0.3 + 0.4 * hash(i, j, 73)) * C,
            R = 0.7 + 1.0 * hash(i, j, 74) ** 1.3;
          const d = Math.hypot(u - cu, v - cv) / R + (vnoise(x / 1.3, z / 1.3, 79) - 0.5) * 0.5;
          best = Math.max(best, 1 - ss(0.5, 1.1, d));
        }
      return best;
    };
    const per = 8;
    for (let bj = 0; bj < g.h; bj += per)
      for (let bi = 0; bi < g.w; bi += per) {
        let any = false;
        for (let j = bj; j < bj + per && !any; j += 2)
          for (let i = bi; i < bi + per; i += 2)
            if (A[(j * g.w + i) * 4 + 1] > 12) {
              any = true;
              break;
            }
        if (!any) continue;
        const bx = g.x0 + bi * g.cell,
          bz = g.z0 + bj * g.cell,
          B = per * g.cell;
        for (let j = Math.ceil(bz / S); j < Math.ceil((bz + B) / S); j++)
          for (let i = Math.ceil(bx / S); i < Math.ceil((bx + B) / S); i++) {
            const rnd = (k) => hash(i, j, 310 + k + seed * 7);
            const x = (i + rnd(20)) * S,
              z = (j + rnd(21)) * S;
            const hv = plan.at(x, z, p).herbs;
            if (hv < 0.05) continue;
            const grp = group(x, z);
            const rise = ss(0.3, 0.7, drift(x, z, 4.5, 83));
            if (rnd(0) > hv * opt.herbDensity * S * S * (1.0 + 1.2 * grp)) continue;
            if (near(x, z) > 0.5 || foot(x, z) < 0.6 || trackDepth(G, x, z, false) > -0.8) continue;
            const y = G.heightAt(x, z);
            if (!(y > 0.3)) continue;
            const [sx, sz] = slopeAt(x, z, 0.6);
            const fl = grp * ss(0.15, 0.5, hv) - rnd(3) * 0.45;
            const mi = idx[fl > 0.45 ? 'herb' : fl > 0.12 ? (idx.herb3 !== undefined ? 'herb3' : 'herb') : 'herb2'],
              m = M.models[mi];
            const s = 0.85 + 0.35 * rnd(4);
            let hh = (0.95 + 0.35 * hv) * (0.85 + 0.3 * rnd(5)) * (0.9 + 0.2 * rise + 0.25 * grp);
            hh = Math.min(hh, G.capAt ? G.capAt(x, z) : 99, Math.max(G.clearAt ? G.clearAt(x, z) : 99, 1.0));
            if (hh < 0.4) continue;
            const v = 0.85 + 0.2 * rnd(2) + 0.12 * (rise - 0.5) - 0.25 * (1 - ss(0.15, 0.5, hv)),
              hue = (vnoise(x / 5, z / 5, 85) - 0.5) * 0.3;
            herbs.push({
              x,
              y: y - 0.1,
              z,
              s,
              sy: hh / m.h,
              rot: rnd(6) * 6.283,
              m: mi,
              tint: [v * (1 + hue), v, v * (1 - hue)],
              ph: rnd(7),
              sx: sx * 0.5,
              sz: sz * 0.5,
              sway: 0.07,
              r: m.r * s,
              h: hh,
            });
          }
      }
  }
  return { shrubs, cover, herbs, map };
}
