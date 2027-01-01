import * as W from '../pinned/layout.js';
import * as Shots from '../pinned/shots.js';
import * as F from './plants-field.js';
import { SPECIES, crownR, costOf } from './plants-cat.js';
import { makeRng, clamp, mix, ss, noise, sub, norm, len, add, scale, madd } from './plants-flora.js';

const v3 = (a) => (Array.isArray(a) && a.length >= 3 && a.every(Number.isFinite) ? a : null);
export function cameras() {
  const out = [];
  for (const s of Shots.SHOTS || []) {
    const a = v3(s.p0) || v3(s.from),
      b = v3(s.p1) || v3(s.to) || a,
      q = v3(s.q0) || v3(s.q) || v3(s.target) || v3(s.look);
    if (!a || !q || len(sub(q, a)) < 0.3) continue;
    const q1 = v3(s.q1) || q,
      k = s.mm ? 10.1 / s.mm : s.fov ? Math.tan(s.fov / 2) : 0.35;
    out.push({ a, b, q, q1, k, c: scale(add(a, b), 0.5), t: scale(add(q, q1), 0.5) });
  }
  return out;
}

export function ceiling(env, cfg = {}) {
  const cams = cameras(),
    cones = [];
  const cone = (o, t, hw, k = 0) => {
    const d = [t[0] - o[0], t[2] - o[2]],
      l = Math.hypot(...d);
    if (l < 1.2) return;
    cones.push({ o, t, n: [d[0] / l, d[1] / l], l, hw, k });
  };
  const P = W.POOL || { x: -0.55, z: -0.3, rx: 2, rz: 2.7 };
  const wide = cams.filter((c) => c.k > 0.27),
    viewers = wide.filter((c) => c.c[2] > -4).map((c) => c.c);
  for (const o of viewers) {
    const d = Math.hypot(P.x - o[0], P.z - o[2]);
    if (d < 11 && o[2] > W.L.z0 && !cfg.noPool) {
      for (const f of [-0.3, 0.15, 0.55]) {
        const t = [P.x - (f > 0.5 ? 0.6 : 0), env.water + 0.1, P.z + P.rz * f];
        if (env.pool(t[0], t[2]) < 0) cone(o, t, 1.0 * (cfg.open ?? 1), 1);
      }
    }
  }
  for (const c of cams)
    if (c.k > 0.27 && c.c[2] > -6)
      cone(c.c, [c.t[0], c.t[1] - 0.9, c.t[2]], (c.c[2] < -6 ? 0.45 : 0.8) * (cfg.open ?? 1));
  for (const s of W.SIGHTLINES || [])
    if (v3(s.from) && v3(s.to) && s.from[2] > -6)
      cone(s.from, [s.to[0], s.to[1] - (s.r || 0.6), s.to[2]], (s.r || 0.6) * 1.3);
  const ceil = (x, z) => {
    let top = 99;
    for (const C of cones) {
      const dx = x - C.o[0],
        dz = z - C.o[2],
        t = dx * C.n[0] + dz * C.n[1];
      if (t < 0 || t > C.l) continue;
      const u = t / C.l,
        side = Math.abs(dx * -C.n[1] + dz * C.n[0]),
        w = mix(0.35, C.hw, u) * (0.8 + 0.5 * noise(x * 0.9, z * 0.9, 12));
      const y = mix(C.o[1] - 0.75, C.t[1], u) + Math.max(0, side - w) * 1.6;
      if (y < top) top = y;
    }
    return top;
  };
  const near = (x, y, z) => {
    let best = 99;
    for (const c of cams)
      for (const [o, q] of [
        [c.a, c.q],
        [c.b, c.q1],
      ]) {
        const n = norm(sub(q, o)),
          d = sub([x, y, z], o),
          t = d[0] * n[0] + d[1] * n[1] + d[2] * n[2];
        if (t < -0.3) continue;
        const r = Math.hypot(d[0] - n[0] * t, d[1] - n[1] * t, d[2] - n[2] * t);
        if (r < t * c.k * 2.0 + 0.4) best = Math.min(best, (t * c.k) / 0.337);
      }
    return best;
  };
  return { ceil, near, cams };
}

export function crowns(env, trees, cfg = {}) {
  const L = W.L,
    r = makeRng(cfg.cseed || 808),
    cand = [],
    rad0 = cfg.lobe ?? 1.5;
  for (let i = 0; i < 500; i++) {
    const x = r.range(L.x0 + 1.0, L.x1 - 1.8),
      z = r.range(L.z0 + 1.1, L.z1 - 1.2),
      rad = rad0 * r.range(0.75, 1.25);
    const y = Math.min(env.roof(x, z) - rad * 0.9 - 0.2, r.range(cfg.cy0 ?? 4.9, cfg.cy1 ?? 6.3));
    if (y < 4.5) continue;
    const open = 1 - F.cover(x, z);
    if (F.spaceD(x, y, z) < rad * 0.9 || F.shaftD(x, y, z) < rad * 0.3) continue;
    cand.push({
      l: [x, y, z, rad],
      s: r() + (F.viewD(x, y, z, -1, 1.4) < 99 ? 0.6 : 0) - open * 0.8 + (W.shadeWant ? 1.2 * W.shadeWant(x, y, z) : 0),
    });
  }
  cand.sort((a, b) => b.s - a.s);
  const out = trees.map(() => []);
  for (const { l } of cand) {
    let bi = -1,
      bd = 1e9;
    trees.forEach((t, i) => {
      const d = Math.hypot(l[0] - t.x, l[2] - t.z);
      if (d < (t.species === 'fig' ? 8 : 7.5) && d < bd) {
        bd = d;
        bi = i;
      }
    });
    if (
      bi < 0 ||
      out[bi].length >= (trees[bi].species === 'fig' ? (cfg.nLobe ?? 12) : 7) ||
      out.flat().some((o) => Math.hypot(o[0] - l[0], o[2] - l[2]) < (o[3] + l[3]) * (cfg.pack ?? 0.75))
    )
      continue;
    out[bi].push(l);
  }
  return out;
}

function resize(S, h, species = S.species) {
  const sp = SPECIES[species];
  h = clamp(h, sp.h[0], sp.h[1]);
  const q0 = S.q ?? 0.5;
  const k = S.cap ? clamp(S.cap / costOf(S.species, S.h, q0), 0.6, 2.5) : 1;
  return {
    ...S,
    species,
    h,
    r: species === S.species ? S.r * Math.pow(h / S.h, 0.7) : crownR(species, h),
    cap: costOf(species, h, q0) * k,
    old: undefined,
  };
}

export function dress(plants, env, cfg = {}) {
  const { ceil, near } = ceiling(env, cfg),
    r = makeRng(1717),
    out = [],
    P = W.POOL || { x: -0.55, z: -0.3 };
  let list = plants
    .filter((p) => SPECIES[p.species])
    .map((p) => ({ ...p, y: p.y ?? env.ground(p.x, p.z), r: p.r ?? crownR(p.species, p.h) }));
  if (cfg.oneFig2 !== false) {
    const f2 = list.filter((p) => p.species === 'ficus2').sort((a, b) => b.x - a.x);
    list = list.filter((p) => f2.indexOf(p) < 1);
  }
  const trees = list.filter((p) => SPECIES[p.species].cls === 0);
  if (cfg.crowns !== false && trees.length) {
    const C = crowns(env, trees, cfg);
    trees.forEach((t, i) => {
      if (!C[i].length) return;
      t.crown = C[i];
      const cx = C[i].reduce((a, l) => a + l[0], 0) / C[i].length,
        cz = C[i].reduce((a, l) => a + l[2], 0) / C[i].length;
      const ex = cfg.spread ?? 0.5;
      t.off = [mix(t.off?.[0] || 0, cx - t.x, ex), mix(t.off?.[1] || 0, cz - t.z, ex)];
      t.r = mix(t.r, Math.max(t.r, ...C[i].map((l) => Math.hypot(l[0] - cx, l[2] - cz) + l[3])), ex);
      if (t.species === 'ficus2') {
        t.q = Math.max(t.q ?? 0.5, 0.6);
        t.cap = Math.max(t.cap || 0, cfg.fig2 ?? 140000);
      }
    });
  }
  for (let S of list) {
    let sp = SPECIES[S.species];
    if (sp.cls === 0) {
      out.push(S);
      continue;
    }
    if (S.species === 'lily') {
      if (cfg.lilies !== false) continue;
    }
    if (S.species === 'marginal') {
      const n = near(S.x, S.y + 0.3, S.z);
      if (Math.hypot(S.x - (W.FONT?.pier[0] ?? -2), S.z - (W.FONT?.pier[1] ?? -4)) < 2.3 || n < 2.2) continue;
      const top = ceil(S.x, S.z) - S.y + 0.3;
      if (top < S.h) {
        if (top < 0.25) continue;
        S = resize(S, top);
      }
      out.push(S);
      continue;
    }
    if (cfg.care?.[S.species] != null) S.care = Math.max(S.care ?? 0, cfg.care[S.species]);
    if (
      sp.group === 'flower' &&
      (cfg.sites || []).some((s) => Math.hypot(s.center[0] - S.x, s.center[2] - S.z) < 1.8 && s.own !== false)
    )
      continue;
    if (sp.cls >= 4 || sp.group === 'cover') {
      out.push(S);
      continue;
    }
    const n = near(S.x, S.y + S.h * 0.6, S.z),
      top = ceil(S.x, S.z) - S.y + 0.1 * (noise(S.x, S.z, 3) - 0.3);
    const coarse =
      sp.group === 'aroid' ||
      sp.group === 'broad' ||
      S.species === 'fanpalm' ||
      S.species === 'nest' ||
      S.species === 'begonia';
    if (coarse && n < (cfg.fine ?? 3.0) && !(S.hero && n > 1.8)) {
      S = resize(S, Math.min(S.h, 0.9), 'fern');
      sp = SPECIES.fern;
    }
    if (S.h > top) {
      if (sp.cls === 1 && S.species !== 'shrub') {
        if (top > S.h * 0.75 && top > sp.h[0]) S = resize(S, top);
        else S = resize(S, clamp(top, 0.3, 0.8), 'fern');
      } else if (top < 0.22) continue;
      else S = resize(S, top, top < sp.h[0] ? (top < 0.3 ? 'maiden' : 'fern') : S.species);
      if (S.h > top + 0.25) continue;
      S.hero = false;
    }
    out.push({ ...S, near: n });
  }
  if (cfg.fill !== false) fill(out, env, cfg, ceil, near, r);
  for (const s of cfg.sites || [])
    if ((s.kind === 'contact' || s.kind === 'drip') && s.eye) {
      const d = norm([s.center[0] - s.eye[0], 0, s.center[2] - s.eye[2]]);
      for (let k = 0, n = 0; k < 120 && n < 12; k++) {
        const t = r.range(1.7, 3.4),
          u = r.range(-1, 1) * t * 0.7,
          x = s.center[0] + d[0] * t - d[2] * u,
          z = s.center[2] + d[2] * t + d[0] * u;
        if (!env.plantable(x, z, 0.05)) continue;
        const sp = t > 2.3 && n % 2 === 0 ? (n % 4 ? 'areca' : 'kentia') : n % 3 ? 'fern' : 'maiden',
          h = sp === 'areca' || sp === 'kentia' ? r.range(1.8, 2.6) : sp === 'fern' ? 1.1 : 0.65,
          y = env.ground(x, z);
        if (env.free(x, y + h * 0.7, z) < 0.1) continue;
        n++;
        out.push({
          species: sp,
          x,
          y,
          z,
          h,
          r: crownR(sp, h),
          seed: 7000 + k * 31 + n,
          q: 0.6,
          I: 0.35,
          cap: costOf(sp, h, 0.6),
          back: 1,
        });
      }
    }
  if (cfg.lilies !== false) {
    [
      [-0.2, 1.0, 1.0],
      [-1.5, 1.3, 0.85],
      [0.6, 0.4, 0.6],
      [-0.2, 2.0, 0.6],
    ].forEach(([x, z, rr0], i) => {
      const rr = rr0 * (cfg.lilyK || 1);
      if (env.pool(x, z) > -0.2) return;
      out.push({
        species: 'lily',
        x,
        y: env.water,
        z,
        h: 0.22,
        r: rr,
        seed: 5100 + i * 91,
        q: 0.8,
        cap: 16000 * rr * rr + 4000,
        I: 0.8,
        moist: 1,
        age: 0.8,
        care: 0.4,
      });
    });
  }
  return out;
}

export function finisher(env, cfg = {}) {
  const cams = cameras(),
    g = cfg.tone ?? 1,
    red = cfg.red ?? 0.92,
    trk = cfg.tr ?? 1,
    per = cfg.tones || {},
    mute = cfg.mute ?? 0.6,
    ao = cfg.ao ?? 0.15;
  const C = cams.map((c) => ({ c: c.c, n: norm(sub(c.t, c.c)), l: len(sub(c.t, c.c)), k: c.k }));
  return (name, group) => {
    const t = per[name] || per[group] || [1, 1, 1, 1],
      isCover = name === 'litter';
    return (d, v0, v1, world = true, S = null) => {
      let pr = 1,
        pg = 1,
        pb = 1;
      if (S && cfg.drift) {
        const u =
          clamp(
            ((S.I ?? 0.6) - 0.55) * 1.6 -
              ((S.moist ?? 0.6) - 0.65) * 0.8 +
              ((((S.seed * 2654435761) >>> 8) % 1000) / 1000 - 0.5) * 0.9,
            -1,
            1,
          ) * cfg.drift;
        pr = 1 + 0.3 * u;
        pg = 1 + 0.12 * u;
        pb = 1 - 0.18 * u;
      }
      let fk = 1;
      if (cfg.flutter && name !== 'lily' && name !== 'litter') {
        let mx = 0;
        for (let i = v0; i < v1; i += 2) mx = Math.max(mx, d[i * 20 + 14]);
        if (mx > 0.03 && mx < cfg.flutter) fk = Math.min(4, cfg.flutter / mx);
      }
      for (let i = v0; i < v1; i++) {
        if (fk > 1) d[i * 20 + 14] *= fk;
        const o = i * 20,
          e = d[o + 16];
        if (e >= 4 && e < 5) {
          if (name === 'lily' && cfg.petal) {
            const R = d[o + 8],
              G = d[o + 9],
              B = d[o + 10];
            if (B > G && B > R * 0.9) {
              d[o + 8] = 0.33;
              d[o + 9] = 0.14 + 0.6 * G * 0.8;
              d[o + 10] = d[o + 9] * 1.15;
            } else if (G < R * 0.45) d[o + 9] = mix(G, R * 0.5, 0.6);
          }
          continue;
        }
        const mode = Math.floor(e + 0.005),
          dead = e - mode > 0.94;
        let R = d[o + 8],
          G = d[o + 9],
          B = d[o + 10];
        if (isCover || dead) {
          const k = cfg.litter ?? 0.6;
          d[o + 8] = R * k;
          d[o + 9] = G * k;
          d[o + 10] = B * k;
          d[o + 19] *= 0.5;
          continue;
        }
        if (R > G * 0.85) {
          const w = mute * ss(0.85, 1.2, R / G);
          R = mix(R, G * 0.8, w);
          B = mix(B, G * 0.35, w);
        }
        if (G > 0.12) {
          const k = (0.12 + (G - 0.12) * 0.3) / G;
          R *= k;
          G *= k;
          B *= k;
        }
        if (cfg.desat) {
          const l = 0.25 * R + 0.6 * G + 0.15 * B;
          R = mix(R, l, cfg.desat);
          G = mix(G, l, cfg.desat);
          B = mix(B, l, cfg.desat);
        }
        if (cfg.vary) {
          const z = d[o + 18] - Math.floor(d[o + 18]),
            j = (z - 0.5) * cfg.vary;
          R *= 1 + j;
          B *= 1 - j * 0.8;
          G *= 1 + j * 0.2;
        }
        let k = g,
          tr = trk * (t[3] ?? 1);
        if (world && cfg.fore)
          for (const c of C) {
            if (c.l < 5) continue;
            const dx = d[o] - c.c[0],
              dy = d[o + 1] - c.c[1],
              dz = d[o + 2] - c.c[2],
              s = dx * c.n[0] + dy * c.n[1] + dz * c.n[2];
            if (s > 0 && s < 5) {
              const w = (1 - ss(2.5, 5, s)) * ss(0.2, -0.4, dy / s) * cfg.fore;
              k *= 1 - 0.35 * w;
              tr *= 1 - 0.4 * w;
            }
          }
        if (world && cfg.depth) k *= 1 - cfg.depth * noise(d[o] * 0.45 + d[o + 1] * 0.3, d[o + 2] * 0.45, 61);
        d[o + 8] = R * k * red * t[0] * pr;
        d[o + 9] = G * k * t[1] * pg;
        d[o + 10] = B * k * t[2] * pb;
        d[o + 11] = clamp(d[o + 11] * (1 - ao), 0, 1);
        if (cfg.age) d[o + 17] *= cfg.age;
        d[o + 19] = clamp(d[o + 19] * tr, 0, 1);
      }
    };
  };
}

export function fit(plants, o) {
  const est = (p) =>
    (p.cap ?? costOf(p.species, p.h, p.q ?? 0.5)) * (o.k?.[p.species] ?? o.k?.[SPECIES[p.species].group] ?? 1);
  const fixed = (p) => p.hero || SPECIES[p.species].cls === 0 || p.species === 'fig';
  let a = 0,
    b = 0;
  for (const p of plants) fixed(p) ? (a += est(p)) : (b += est(p));
  const k = clamp((o.target - a) / Math.max(1, b), 0.3, o.max ?? 1.2);
  return plants.map((p) => {
    if (fixed(p)) {
      const c0 = (p.cap ?? costOf(p.species, p.h, p.q ?? 0.5)) * (o.heroK?.[p.species] ?? 1);
      return { ...p, cap: o.caps?.[p.species] ?? c0 };
    }
    const q0 = p.q ?? 0.5,
      near = p.near != null && p.near < 2.5,
      f = near ? Math.max(k, 0.9) : k,
      q = clamp(q0 * Math.sqrt(f)),
      cost = (p.cap ?? costOf(p.species, p.h, q0)) * f;
    return { ...p, q, cap: cost };
  });
}

export function grade(plants, env, o = {}) {
  const L = plants.map((p) => ({ ...p }));
  let a = 0,
    b = 0;
  const W8 = [];
  for (const p of L) {
    const sp = SPECIES[p.species];
    if (sp.cls === 0 || p.hero) {
      p.cap = o.caps?.[p.species] ?? p.cap ?? costOf(p.species, p.h, p.q ?? 0.9);
      a += p.cap;
      W8.push(-1);
      continue;
    }
    const y = (p.y ?? 0) + p.h * 0.6,
      v = F.viewD(p.x, y, p.z, -1, 1.25),
      s = F.spaceD(p.x, y, p.z);
    let q = Math.max(
      o.far ?? 0.15,
      (o.peak ?? 0.75) * (1 - ss(0.5, o.reach ?? 7, v)),
      (o.off ?? 0.35) * (1 - ss(0.5, 5, s)),
    );
    p.near = Math.min(v, s + 1.5);
    if (sp.group === 'flower' || p.species === 'lily') q = Math.max(q, 0.55);
    const fl = o.min?.[p.species] ?? o.min?.[sp.group];
    if (fl) q = Math.max(q, fl);
    if (sp.group === 'climb') q = Math.max(q, 0.35);
    q = clamp(q * (o.qk?.[p.species] ?? o.qk?.[sp.group] ?? 1), 0.1, 0.85);
    p.q = q;
    p.cap = costOf(p.species, p.h, q) * (o.k?.[p.species] ?? o.k?.[sp.group] ?? 1);
    b += p.cap;
    W8.push(q);
  }
  const k = clamp((o.target - a) / Math.max(1, b), 0.4, o.max ?? 1.3);
  L.forEach((p, i) => {
    if (W8[i] < 0) return;
    const f = mix(k, Math.max(k, 1), ss(0.5, 0.8, p.q)),
      g = k < 1 ? f * (0.9 + 0.1 * ss(0.5, 0.8, p.q)) : k;
    p.cap *= g;
  });
  return L;
}

const seg = (a, b, r0, r1, flat = 1) => {
  const ax = b[0] - a[0],
    ay = b[1] - a[1],
    az = b[2] - a[2],
    l2 = ax * ax + ay * ay + az * az || 1e-6;
  return (x, y, z) => {
    const t = clamp(((x - a[0]) * ax + (y - a[1]) * ay + (z - a[2]) * az) / l2);
    return Math.hypot(x - a[0] - ax * t, (y - a[1] - ay * t) * flat, z - a[2] - az * t) - mix(r0, r1, t);
  };
};

export function siteClear(s) {
  const c = s.center,
    out = [],
    R = s.radius || 0.8;
  if (s.kind === 'hang') {
    const top = s.at ? s.at[1] : c[1] + 0.7;
    return [(x, y, z) => Math.max(Math.abs(x - c[0]) - 0.65, Math.abs(z - c[2]) - 0.55, top - 1.7 - y, y - top - 0.2)];
  }
  if (s.kind === 'float' || s.kind === 'fall') {
    const f = s.from || c;
    out.push(seg([c[0], c[1] - 0.6, c[2]], [c[0], f[1] + 0.2, c[2]], 0.8, 0.6));
    if (s.anchor) out.push(seg(s.anchor, f, 0.45, 0.45));
  } else {
    const wide = s.kind === 'contact' ? 1.0 : s.kind === 'perch' ? 0.45 : 0.75;
    out.push(seg([c[0], c[1] - 0.5, c[2]], [c[0], c[1] + 0.3, c[2]], wide, wide));
    if (s.from) out.push(seg(s.from, c, 0.35, wide * 0.7));
    if (s.to) out.push(seg(s.to, c, 0.3, wide * 0.6));
    if (s.eye) {
      const d = norm([c[0] - s.eye[0], 0, c[2] - s.eye[2]]);
      out.push(seg(c, madd([c[0], c[1] + 0.1, c[2]], d, 0.7), wide * 0.8, wide * 0.8));
    }
  }
  if (s.eye) out.push(seg(s.eye, c, 0.3, clamp((s.frameWidth || R * 2) * 0.4, 0.3, 0.8), 1.3));
  return [
    (x, y, z) => {
      if (Math.abs(x - c[0]) > 6 || Math.abs(z - c[2]) > 6) return 99;
      let d = 99;
      for (let i = 0; i < out.length; i++) {
        const e = out[i](x, y, z);
        if (e < d) d = e;
      }
      return d;
    },
  ];
}

function fill(out, env, cfg, ceil, near, r) {
  const L = W.L,
    shop = W.CORRIDOR?.shopZ ?? L.wz0,
    made = [];
  let sd = 90000;
  const tall = out.filter((p) => SPECIES[p.species].cls <= 1),
    low = out.filter((p) => SPECIES[p.species].cls <= 3 && p.species !== 'litter');
  const gap = (list, x, z) => {
    let d = 9;
    for (const p of list) d = Math.min(d, Math.hypot(p.x - x, p.z - z));
    return d;
  };
  const put = (species, x, z, h, o = {}) => {
    const y = env.ground(x, z),
      n = near(x, y + h * 0.6, z),
      l = env.lean(x, z),
      q = o.q ?? clamp(Math.max(env.detail(x, y + h * 0.6, z), 0.3), 0.3, 0.8);
    const S = {
      species,
      x,
      y,
      z,
      h,
      r: crownR(species, h),
      seed: (sd += 37),
      q,
      cap: costOf(species, h, q),
      I: o.I ?? clamp(env.sky(x, z) * 0.9),
      L: norm([l[0] * 0.6, 1, l[2] * 0.6]),
      moist: env.moist(x, z),
      age: r.range(0.5, 0.95),
      stress: 0.15,
      care: o.care ?? cfg.care?.[species] ?? 0.3,
      near: n,
      ...o,
    };
    out.push(S);
    (SPECIES[species].cls <= 1 ? tall : low).push(S);
    return S;
  };
  const wing = SPECIES.treefern;
  let nT = tall.filter((p) => p.species === 'treefern' && p.z < L.wz1 && p.z > shop).length,
    z = L.wz1 - 3.0;
  for (let k = 0; z > shop + 0.8 && nT < (cfg.wingT ?? 6); k++, z -= r.range(0.7, 1.5)) {
    const pts = env.pathPts.reduce((a, p) => (Math.abs(p[1] - z) < Math.abs(a[1] - z) ? p : a)),
      side = k % 3 === 1 ? 1 : -1;
    const x =
      side < 0 ? mix(L.wx0 + 0.7, pts[0] - 1.3, r.range(0.2, 0.9)) : mix(pts[0] + 1.2, L.wx1 - 0.6, r.range(0, 0.7));
    if (!env.plantable(x, z, 0.1) || gap(tall, x, z) < 1.3) continue;
    const h = Math.min(r.range(2.4, 3.6), env.roof(x, z) - 0.9);
    if (h < 1.8) continue;
    put('treefern', x, z, h, { off: [(pts[0] - x) * 0.35, r.range(-0.3, 0.3)], q: 0.5, opt: 1 | 32 });
    nT++;
  }
  const cand = [];
  for (let i = 0; i < 900; i++) {
    const x = r.range(L.x0 + 0.5, L.x1 - 0.6),
      zz = r.range(L.z0 + 0.5, L.z1 - 0.6);
    cand.push([x, zz]);
  }
  let nM = 0;
  const mids = () => tall.filter((p) => p.h > 1.6);
  for (const [x, zz] of cand) {
    if (nM >= (cfg.mid ?? 16)) break;
    if (!env.plantable(x, zz, 0.3)) continue;
    const pd = env.path(x, zz);
    if (pd < 1.1) continue;
    const y = env.ground(x, zz),
      h = 1.8 + r() ** 1.3 * 1.6,
      sp =
        env.moist(x, zz) > 0.65
          ? r() < 0.5
            ? 'treefern'
            : 'monstera'
          : env.sky(x, zz) > 0.7
            ? r.pick(['areca', 'shrub', 'lyrata', 'shrub'])
            : r.pick(['shrub', 'monstera', 'shrub']);
    const H = clamp(h, SPECIES[sp].h[0], SPECIES[sp].h[1]);
    if (ceil(x, zz) - y < H) continue;
    if (near(x, y + 1.2, zz) < 3.2) continue;
    if (F.sightD(x, y + H * 0.7, zz) < 0.7 || env.free(x, y + H * 0.7, zz) < 0.6) continue;
    if (gap(mids(), x, zz) < 1.3 || gap(tall, x, zz) < 0.8 || noise(x * 0.5, zz * 0.5, 88) < 0.42) continue;
    put(sp, x, zz, H);
    nM++;
  }
  const G = new Map(),
    key = (x, zz) => (Math.floor(x / 0.4) + 100) * 1000 + Math.floor(zz / 0.4) + 500;
  for (const p of low.concat(tall)) if (p.h < 1.3) G.set(key(p.x, p.z), 1);
  let nL = 0;
  const maxL = cfg.low ?? 220;
  for (let zz = shop; zz < L.z1; zz += 0.33)
    for (let x = L.x0 + 0.3; x < L.x1 - 0.3; x += 0.33) {
      if (nL >= maxL) break;
      const px = x + r.range(-0.15, 0.15),
        pz = zz + r.range(-0.15, 0.15);
      let hit = 0;
      for (let i = -1; i <= 1 && !hit; i++)
        for (let j = -1; j <= 1; j++)
          if (G.has(key(px + i * 0.4, pz + j * 0.4)) && (i === 0 || j === 0)) {
            hit = 1;
            break;
          }
      if (hit || !env.plantable(px, pz, 0.08) || noise(px * 0.8, pz * 0.8, 5) < 0.3) continue;
      G.set(key(px, pz), 1);
      nL++;
      const top = ceil(px, pz) - env.ground(px, pz),
        m = env.moist(px, pz),
        h = Math.min(top, r.range(0.35, 1.0) * (0.6 + 0.8 * noise(px * 0.7, pz * 0.7, 19)));
      if (h < 0.3 || r() < 0.3) put('cover', px, pz, r.range(0.14, 0.26), { r: 0.42, q: 0.3 });
      else {
        const sp =
          h > 0.75 && m < 0.75 ? 'shrub' : m > 0.6 ? (r() < 0.65 ? 'fern' : 'maiden') : r() < 0.5 ? 'fern' : 'calathea';
        put(sp, px, pz, clamp(h, SPECIES[sp].h[0], SPECIES[sp].h[1]), { q: 0.3 });
      }
    }
}

let CC;
const CAMCLOSE = () => (CC ||= cameras().filter((c) => c.k < 0.22 && len(sub(c.t, c.c)) < 5));
export function condition(plants, env, o = {}) {
  const out = [],
    grid = new Map(),
    K = (i, j) => (i + 200) * 1000 + j + 500;
  const casters = [];
  for (const p of plants) {
    const sp = SPECIES[p.species];
    if (sp.cls > 2) continue;
    const y = p.y ?? env.ground(p.x, p.z),
      r = Math.min(p.r ?? crownR(p.species, p.h), 3),
      c = {
        p,
        x: p.x + (p.off?.[0] || 0),
        z: p.z + (p.off?.[1] || 0),
        y,
        top: y + p.h,
        r,
        k: sp.cls === 0 ? 0.35 : sp.cls === 1 ? 0.3 : 0.15,
      };
    if (p.crown) {
      for (const l of p.crown) casters.push({ p, x: l[0], z: l[2], y: l[1], top: l[1], r: l[3], k: 0.25, lobe: 1 });
      continue;
    }
    casters.push(c);
  }
  for (const c of casters) {
    const n = Math.ceil(c.r / 1.5),
      i0 = Math.floor(c.x / 1.5),
      j0 = Math.floor(c.z / 1.5);
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++) {
        const k = K(i0 + i, j0 + j);
        let a = grid.get(k);
        if (!a) grid.set(k, (a = []));
        a.push(c);
      }
  }
  const swap = o.swap || {},
    seen = {};
  const back = cameras().some((c) => c.c[2] < -20);
  if (back) {
    const shop = W.CORRIDOR?.shopZ ?? -20,
      rr = makeRng(515);
    plants = plants.map((p) =>
      p.z < shop + 4 && (p.species === 'shrub' || p.species === 'areca')
        ? p.z < shop
          ? { ...resize(p, Math.min(p.h, 0.95), 'fern'), form: undefined }
          : p
        : p,
    );
    plants = plants.map((p) =>
      p.species === 'treefern' && p.z < shop + 4 && env.path(p.x, p.z) < 1.4
        ? { ...p, off: [(p.off?.[0] || 0) * 0.3, 0] }
        : p,
    );
    const add = (species, x, z, h, o = {}) => {
      if (!env.plantable(x, z, 0.05)) return;
      plants.push({
        species,
        x,
        y: env.ground(x, z),
        z,
        h,
        r: crownR(species, h) * 1.1,
        seed: 77000 + plants.length * 7,
        q: 0.6,
        I: 0.5,
        age: 0.8,
        care: 0.8,
        stress: 0.1,
        cap: costOf(species, h, 0.6),
        ...o,
      });
    };
    add('treefern', -0.5, shop + 0.9, 2.9, {
      hero: true,
      cap: 50000,
      q: 0.7,
      r: 1.9,
      off: [-0.3, 0.3],
      taxon: 'cyathea',
    });
    for (let i = 0, n = 0; i < 200 && n < 16; i++) {
      const w = i % 3 === 0,
        x = w ? rr.range(-5, -3.7) : rr.range(-1.6, 0.1),
        z = w ? rr.range(-22.2, -20) : rr.range(shop - 0.1, shop + 1.6);
      const b0 = plants.length;
      add(n % 4 === 3 ? 'maiden' : 'fern', x, z, n % 4 === 3 ? 0.6 : rr.range(0.7, 1.15));
      n += plants.length - b0;
    }
  }
  const thin = new Set();
  if (o.thinT) {
    const kept = [];
    for (const p of plants
      .filter((p) => p.species === 'treefern')
      .sort((a, b) => (b.hero ? 99 : b.h) - (a.hero ? 99 : a.h))) {
      if (
        !p.hero &&
        (p.h < (o.thinH ?? 0) || kept.some((k) => Math.hypot(k.x - p.x, k.z - p.z) < o.thinT * (k.z > -9 ? 0.5 : 1)))
      )
        thin.add(p);
      else kept.push(p);
    }
  }
  for (let p of plants) {
    const sp0 = SPECIES[p.species];
    if (!sp0) continue;
    if (thin.has(p)) p = { ...resize(p, 1.0, 'fern'), taxon: undefined, opt: 0, off: [0, 0] };
    else p = { ...p };
    p.y ??= env.ground(p.x, p.z);
    const v = F.viewD(p.x, p.y + p.h * 0.6, p.z, -1, 1.2),
      pd = env.path(p.x, p.z);
    if (p.species === 'litter' && (F.rockAt(p.x, p.z) > 0.03 || env.pool(p.x, p.z) < 1.2 || o.noLitter)) continue;
    if (p.species === 'cover' && F.rockAt(p.x, p.z) > 0.08) continue;
    if (
      !p.hero &&
      (p.species === 'kentia' || p.species === 'treefern') &&
      p.h > 1.8 &&
      CAMCLOSE().some((c) => {
        const n = sub(c.t, c.c),
          l = Math.hypot(n[0], n[2]),
          dx = p.x - c.c[0],
          dz = p.z - c.c[2],
          t = (dx * n[0] + dz * n[2]) / l,
          u = Math.abs(dx * n[2] - dz * n[0]) / l;
        return t > 0 && t < l + 3.5 && u < t * c.k * 1.8 + 0.2;
      })
    )
      continue;
    if (sp0.group === 'flower' && v < (o.flowerNear ?? 0)) continue;
    let to = swap[p.species];
    if (o.nearSwap?.[p.species] && v < (o.nearAt ?? 5))
      to = o.nearSwap[p.species][(p.seed >>> 2) % o.nearSwap[p.species].length];
    if (to && !p.hero) {
      const t = SPECIES[to],
        h = clamp(p.h, t.h[0], t.h[1] * 1.1),
        q = p.q ?? 0.5;
      p = { ...p, species: to, h, r: crownR(to, h), cap: costOf(to, h, q) };
      delete p.form;
      delete p.taxon;
    }
    const sp = SPECIES[p.species];
    if (o.max?.[p.species] && !p.hero && (seen[p.species] = (seen[p.species] || 0) + 1) > o.max[p.species]) continue;
    if (sp.cls >= 1 && sp.cls <= 3) {
      let sh = 1,
        crowd = 0;
      const hy = p.y + p.h * 0.7;
      for (const c of grid.get(K(Math.floor(p.x / 1.5), Math.floor(p.z / 1.5))) || []) {
        if (c.x === p.x && c.z === p.z) continue;
        const d = Math.hypot(c.x - p.x, c.z - p.z);
        if (d > c.r) continue;
        const w = 1 - d / c.r;
        if (c.top > hy + 0.4) sh *= 1 - c.k * (0.4 + w);
        else if (!c.lobe && d < (c.r + (p.r || 0.4)) * 0.6) crowd += 0.12;
      }
      const I = clamp(
          env.sky(p.x, p.z) * Math.max(0.45, sh) * 1.25 + (W.inShaft(p.x, hy, p.z, 0.3) ? 0.15 : 0),
          0.15,
          1,
        ),
        reach = clamp(1 - ss(0.4, 2.6, pd) + 0.25 * (noise(p.x * 0.5, p.z * 0.5, 71) - 0.5) - (p.z < -9.5 ? 0.25 : 0)),
        mixk = o.mixk ?? 0.5;
      p.moist = env.moist(p.x, p.z);
      p.I = mix(p.I ?? I, I, mixk);
      p.care = mix(p.care ?? reach, reach, mixk * 0.6);
      p.stress = clamp(mix(p.stress ?? 0.15, 0.1 + crowd * 0.6 + Math.abs(I - sp.niche.I) * 0.4, mixk), 0, 0.6);
    }
    const c0 = o.care?.[p.species] ?? o.care?.[sp.group];
    if (c0 != null) p.care = Math.max(p.care ?? 0, c0);
    if (o.stressMax != null) p.stress = Math.min(p.stress ?? 0, o.stressMax);
    if (o.rk?.[p.species] && p.z < -9) p.r *= o.rk[p.species];
    if (o.set?.[p.species]) Object.assign(p, o.set[p.species]);
    out.push(p);
  }
  return out;
}

export function blooms(plants, env, o = {}) {
  const { ceil } = ceiling(env, {}),
    r = makeRng(o.seed || 606),
    L = W.L,
    have = plants.filter((p) => SPECIES[p.species].group === 'flower' && p.y < env.ground(p.x, p.z) + 0.3),
    C = [];
  const tall = plants.filter((p) => SPECIES[p.species].cls <= 1);
  for (let i = 0; i < 1500; i++) {
    const wing = i % 6 === 0,
      x = wing ? r.range(L.wx0 + 0.4, L.wx1 - 0.4) : r.range(L.x0 + 0.4, L.x1 - 0.4),
      z = wing ? r.range(-20, -11) : r.range(L.z0 + 0.4, L.z1 - 0.5);
    if (!env.plantable(x, z, 0.15)) continue;
    const pd = Math.min(env.path(x, z), env.pool(x, z) - 0.2);
    if (pd < 0.45 || pd > 1.5) continue;
    const y = env.ground(x, z),
      v = F.viewD(x, y + 0.5, z, -1, 1.0);
    if (v < 2.6 || env.free(x, y + 0.5, z) < 0.25 || ceil(x, z) - y < 0.55) continue;
    if (
      (o.sites || []).some((s) => Math.hypot(s.center[0] - x, s.center[2] - z) < 2.2) ||
      tall.some((t) => t.species !== 'shrub' && Math.hypot(t.x - x, t.z - z) < 0.5)
    )
      continue;
    C.push({
      x,
      y,
      z,
      wing,
      s: env.sky(x, z) + (W.inShaft(x, y + 0.7, z, 0.5) ? 0.4 : 0) + (v < 14 ? 0.5 : 0) + r() * 0.4,
    });
  }
  C.sort((a, b) => b.s - a.s);
  const add = [],
    cen = have.map((p) => [p.x, p.z]);
  let n = 0,
    nw = 0;
  for (const c of C) {
    if (n >= (o.n ?? 5)) break;
    if (c.wing && nw) continue;
    if (cen.some((q) => Math.hypot(q[0] - c.x, q[1] - c.z) < 2.4)) continue;
    const top = ceil(c.x, c.z) - c.y,
      sunny = env.sky(c.x, c.z) > 0.6 && top > 0.9;
    let sp = c.wing
      ? 'impatiens'
      : o.mix
        ? o.mix[n % o.mix.length]
        : sunny
          ? n % 2
            ? 'clivia'
            : 'lantana'
          : top > 0.8
            ? 'clivia'
            : 'impatiens';
    if (sp === 'lantana' && top < 0.7) sp = 'impatiens';
    const S = SPECIES[sp],
      k = sp === 'impatiens' ? 3 : 2;
    for (let j = 0; j < k; j++) {
      const a = r() * 6.28,
        d = j ? r.range(0.3, 0.45) : 0,
        x = c.x + Math.cos(a) * d,
        z = c.z + Math.sin(a) * d;
      if (!env.plantable(x, z, 0.1)) continue;
      const h = clamp(
          Math.min(ceil(x, z) - c.y + 0.1, mix(S.h[0], S.h[1], r.range(0.4, 0.8)) * (j ? 0.85 : 1)),
          S.h[0],
          S.h[1],
        ),
        l = env.lean(x, z);
      add.push({
        species: sp,
        x,
        y: env.ground(x, z),
        z,
        h,
        r: crownR(sp, h),
        seed: 31000 + n * 311 + j * 17 + (o.form || 0),
        q: 0.65,
        cap: costOf(sp, h, 0.65),
        I: clamp(env.sky(x, z) + 0.1),
        L: norm([l[0] * 0.5, 1, l[2] * 0.5]),
        moist: env.moist(x, z),
        age: 0.75,
        stress: 0.08,
        care: 0.75,
      });
    }
    cen.push([c.x, c.z]);
    n++;
    nw += c.wing;
  }
  return [
    ...plants.filter((p) => {
      const g = SPECIES[p.species];
      return (
        g.cls < 2 || (g.cls > 2 && p.species !== 'maiden') || !add.some((a) => Math.hypot(a.x - p.x, a.z - p.z) < 0.35)
      );
    }),
    ...add,
  ];
}
