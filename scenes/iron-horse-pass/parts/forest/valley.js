//
//
//
//
//
import * as S from '../../world/geo/site.js';
import { clamp, sat, mix, ss, ih, vn, rng, Field, skirt } from './snoise.js';
import { crownOut, SPECIES, group, stature as standStature } from './grow.js';
import { camera, keyAt, plumeClear } from './vista.js';
import { canopyMaps } from './canopylight.js';
import { param, dressed, coverReader, overlayCover, HANDOVER } from '../terrain/dress/cover.js';
import * as D from '../terrain/dress/plan.js';
import { packedOf, strideOf, packFar, GOLD } from './valleylook.js';

export const VALLEY = {
  height: 22.5, //
  near: 400, //
  lens: 0.75, //
  nearMax: 4400, //
  spacing: 5.0, //
  far0: 7.2,
  far1: 13, //
  widen: 1.25, //
  hull: 0.7, //
  density: 1,
  larch: 1,
  ledge: 1,
  crest: 1, //
  even: 1, //
  meadow: 1, //
  open: 0.55, //
  offscreen: 0.25, //
  grove: 1.4, //
  vary: 0.3, //
  backdrop: 1, //
  fill: 0.4, //
  close: 1, //
};

//
//
const HELD = new WeakMap(),
  GROWN = new WeakMap(),
  keyOf = (ctx) => ctx.terrain.grids[0].vcover;

//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//
//

//
async function liveShots(L, fallback) {
  let m = null;
  try {
    m = await import('../../vista/stage.js');
  } catch {}
  const F = m?.FILM_SHOTS,
    cam = m?.filmCamera;
  if (Array.isArray(F) && F.length && typeof cam === 'function') {
    const out = [];
    out.api = m;
    F.forEach((S, i) => {
      if (!Number.isFinite(S.t0) || !Number.isFinite(S.t1)) return;
      const keys = [],
        n = Math.max(4, Math.ceil((S.t1 - S.t0) / 0.5));
      for (let k = 0; k <= n; k++) {
        const t = S.t0 + 0.02 + ((S.t1 - S.t0 - 0.04) * k) / n;
        try {
          const c = cam(t);
          if (c?.position && c.target)
            keys.push({ t, p: Array.from(c.position), q: Array.from(c.target), fov: c.fovY || S.fov || 40 });
        } catch {}
      }
      if (keys.length) out.push({ i, t0: S.t0, t1: S.t1, keys });
    });
    if (out.length) return out;
  }
  if (fallback?.length) return fallback;
  return (await import('./site.js')).sampleShots(L);
}

export async function valleyQueries(ctx, E, opts = {}) {
  if (E && !E.shots && !E.line && !E.T) {
    opts = E;
    E = null;
  }
  if (!dressed(ctx) || !param(ctx, 'dressforest', 1)) return null;
  let held = HELD.get(keyOf(ctx));
  if (!held) {
    let line = E?.line;
    if (!line) {
      const F = await import('./site.js'),
        L = ctx.layout,
        { s0, s1 } = F.trackRows(L),
        rows = [];
      let a0 = s0,
        a1 = s1;
      for (const p of S.PORTALS || []) {
        if (!Number.isFinite(p.s) || p.kind === 'open' || p.kind === 'snowshed') continue;
        const dir = typeof p.dir === 'number' ? Math.sign(p.dir) : Math.sign(p.s);
        if (dir > 0) a1 = Math.min(a1, p.s);
        else a0 = Math.max(a0, p.s);
      }
      for (let s = a0; s < a1 + 5; s += 5) {
        const q = Math.min(s, a1);
        rows.push([q, ...L.trackPos(q)]);
      }
      line = F.makeLine(rows);
    }
    held = { Q: null, claimed: false };
    held.Q = grow(ctx, { E: { shots: E?.shots, line }, trees: [], api: {} }, true);
    HELD.set(keyOf(ctx), held);
  }
  if (opts.claim !== false) held.claimed = true;
  const Q = await held.Q;
  Q.claim = () => {
    held.claimed = true;
    return Q;
  };
  Q.release = () => {
    held.claimed = false;
    return Q;
  };
  return Q;
}

export async function dressForest(ctx, last) {
  if (!last || !dressed(ctx) || !param(ctx, 'dressforest', 1)) return;
  const held = HELD.get(keyOf(ctx));
  //
  if (last.rules) {
    const Q = (held && (await held.Q)) || GROWN.get(keyOf(ctx)) || (await valleyQueries(ctx, last.E, { claim: false }));
    Object.assign(last.rules, {
      room: Q.roomAt,
      blocked: Q.blocked,
      back: Q.darkAt,
      height: Q.params.height,
      rulers: Q.rulers
        .filter((t) => t.kind === 'ruler')
        .map(({ x, y, z, height, species }) => ({ x, y, z, height, species })),
    });
    return;
  }
  if (held?.claimed) {
    (await held.Q).adopt(last);
    return;
  }
  const Q = await grow(ctx, last, false);
  Q.claim = Q.release = () => Q;
  Q.adopt = (o) => o?.api || {};
  GROWN.set(keyOf(ctx), Q);
  last.api.valley = Q;
}

async function grow(ctx, last, only) {
  const __v = only ? null : last.__bg;
  const t0 = performance.now();
  const K = { ...VALLEY };
  for (const k in K) K[k] = param(ctx, 'df_' + k, K[k]);
  const { E, trees, api } = last,
    L = ctx.layout,
    T = ctx.terrain,
    H = T.baseHeightAt || T.heightAt;
  const C0 = coverReader(T.grids, true),
    V = D.V,
    X = V.CROSSING || {};
  const mine = (x, z) => C0.w(x, z) > 0.35 + 0.3 * vn(x / 40, z / 40, 901);
  //
  let w = 0,
    maxId = 0;
  for (const t of trees) {
    if (t.id > maxId) maxId = t.id;
    if (t.hero || !mine(t.x, t.z)) trees[w++] = t;
  }
  const dropped = trees.length - w;
  trees.length = w;
  //
  const glued = typeof gone !== 'undefined',
    packed = only ? null : packedOf(E),
    other = glued ? null : packed;
  //
  const own = !packed && !only && !E.wildLater;
  if (!only) GOLD.on = own;
  if (other) {
    K.spacing /= Math.sqrt(K.grove);
    K.density *= K.grove;
    K.nearMax = Math.round(K.nearMax * 1.6 * K.grove);
    K.near *= 1.25;
  }
  const sift = (a) => {
    if (!Array.isArray(a)) return;
    let n = 0;
    for (const o of a) if (!mine(o.x, o.z)) a[n++] = o;
    a.length = n;
  };
  sift(api.stumps);
  sift(api.burntLogs);
  sift(api.ledges);
  sift(api.canopyUnder);
  sift(api.coverTrees);
  //
  const shots = await liveShots(L, E.shots);
  const cams = shots.map((sh) => ({
    sh,
    c: camera(keyAt(sh, 0.5)),
    all: [0.02, 0.35, 0.65, 0.98].map((u) => camera(keyAt(sh, u))),
  }));
  const front = L.trainFrontS || ((t) => -130 + 7 * t);
  //
  const wide = cams.filter((v) => E.line(v.c.p[0], v.c.p[2]).d > 60 || v.c.t >= 16);
  const deck = L.trackAt(D.CROSS.river, 0, 0)[1];
  //
  for (const v of wide) {
    const e = L.trackAt(front(v.c.t) - 8, 0, 0);
    v.close = Math.hypot(e[0] - v.c.p[0], e[2] - v.c.p[2]) < 150;
  }
  const closeCams = wide.filter((v) => v.close).flatMap((v) => v.all);
  //
  const closeRock = (x, y, z) => {
    if (y > deck - 4) return false;
    for (const c of closeCams) {
      if ((x - c.p[0]) ** 2 + (z - c.p[2]) ** 2 > 110 * 110) continue;
      const q = c.proj(x, y, z);
      if (q && Math.abs(q.x) < 1.1 && q.y < 0.3 && q.y > -1.6) return true;
    }
    return false;
  };
  const eyes = (wide.length ? wide : cams).flatMap((v) => [v.all[0], v.all[2], v.all[3]]);
  const allEyes = cams.flatMap((v) => [v.all[0], v.all[3]]);
  if (!eyes.length) {
    const e = camera({ p: [0, 60, 300], q: [0, 0, -300], fov: 45, t: 30 });
    eyes.push(e);
    allEyes.push(e);
  }
  const REF = 0.42; //
  for (const c of eyes) c.zoom = Math.pow(clamp(c.th / REF, 0.3, 1.5), K.lens);
  const inView = (c, x, y, z, m) => {
    const q = c.proj(x, y, z);
    return q && Math.abs(q.x) < m && Math.abs(q.y) < m + 0.1 ? q : null;
  };
  //
  //
  let evened = 0;
  if (K.even > 0 && wide.length && !packed) {
    const early = cams.filter((v) => !wide.includes(v)).flatMap((v) => [v.all[0], v.all[3]]);
    const far = (t) => {
      let m = 1e9;
      for (const c of early) m = Math.min(m, Math.hypot(t.x - c.p[0], t.z - c.p[2]));
      return m;
    };
    const old = trees.filter(
      (t) =>
        !t.hero &&
        !t.framing &&
        !t.scrub &&
        !t.specimen &&
        SPECIES.includes(t.species) &&
        t.height > 6 &&
        far(t) > 220 &&
        E.line(t.x, t.z).d > 60,
    );
    const hs = old.map((t) => t.height).sort((a, b) => a - b),
      med = hs[hs.length >> 1] || 20;
    const gain = clamp((K.height * 0.92) / med, 1, 1.6);
    for (const t of old) {
      const k = mix(1, gain, K.even * ss(220, 380, far(t)) * (1 - ss(150, 450, t.y)));
      if (k < 1.02) continue;
      const h = Math.min(Math.max(t.height, 34), t.height * k),
        r = h / t.height;
      t.height = h;
      t.radius = (t.radius || h * 0.15) * r;
      if (t.h0) t.h0 *= r;
      evened++;
    }
  }
  //
  const ceil = new Field(768, 1536, 1e5);
  const lower = (x, z, y, r) => {
    const e = Math.ceil(r / ceil.c),
      k0 = ceil.idx(x, z),
      ci = k0 % ceil.n,
      cj = (k0 / ceil.n) | 0;
    for (let j = Math.max(0, cj - e); j <= Math.min(ceil.n - 1, cj + e); j++)
      for (let i = Math.max(0, ci - e); i <= Math.min(ceil.n - 1, ci + e); i++) {
        const k = j * ceil.n + i;
        if (y < ceil.d[k]) ceil.d[k] = y;
      }
  };
  const ray = (a, b, r, stop = 0) => {
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]),
      n = Math.ceil(l / 3);
    for (let i = 1; i < n; i++) {
      const u = i / n;
      if ((1 - u) * l < stop) break;
      lower(mix(a[0], b[0], u), mix(a[2], b[2], u), mix(a[1], b[1], u) - 1.5, r + 0.01 * u * l);
    }
  };
  const { s0, s1 } = D.CROSS;
  //
  const W = ctx.works || {};
  const towers = [
    ...(Array.isArray(W.towers) && W.towers.length ? W.towers : (V.SEATS || []).filter((q) => /tower/.test(q.kind))),
    ...(W.viaduct?.towers || []),
  ]
    .filter((t) => Number.isFinite(t.s0 + t.s1))
    .map((t) => {
      const s = (t.s0 + t.s1) / 2,
        p = L.trackAt(s, 0, 0),
        g = H(p[0], p[2]);
      return { s, s0: t.s0, s1: t.s1, x: p[0], y: g, z: p[2], top: p[1], half: 2 + (p[1] - g) / 9 };
    });
  const gaps = (W.viaduct?.spans || []).filter((q) => Number.isFinite(q.s0 + q.s1));
  const defs = shots.api?.FILM_SHOTS || shots.api?.SHOTS || [];
  const ham = V.CUES?.hamlet;
  for (const v of cams) {
    const def = defs[v.sh.i] || {},
      isWide = wide.includes(v);
    for (let i = 0; i <= 8; i++) {
      const k = keyAt(v.sh, i / 8),
        f = front(k.t);
      for (const back of isWide ? [4, 30, 60, 90] : [4, 20]) ray(k.p, L.trackAt(f - back, 0, 1.5), 4, 6);
      lower(k.p[0], k.p[2], k.p[1] - 6, 10);
    }
    if (!isWide) continue;
    for (const c of [v.all[0], v.all[3]]) {
      //
      const below = c.p[1] < deck - 5 || v.close;
      if (v.close) {
        for (const q of def.clear || []) ray(c.p, L.trackAt(...q), 5, 10);
        for (let a = -1.05; a <= 1.05; a += 0.07)
          for (let b = -1.0; b <= 0.1; b += 0.1) {
            const az = c.colAz(a),
              sl = Math.tan(c.pitch + Math.atan((b * c.th) / Math.hypot(1, a * c.tw))),
              ux = Math.cos(az),
              uz = Math.sin(az);
            for (let d = 12; d < 110; d += 2) {
              const x = c.p[0] + ux * d,
                z = c.p[2] + uz * d,
                y = c.p[1] + sl * d,
                g = H(x, z);
              if (g < y) continue;
              if (g < deck - 3 && Math.hypot(H(x + 2, z) - H(x - 2, z), H(x, z + 2) - H(x, z - 2)) / 4 > 0.7) {
                ray(c.p, [x, g + 2, z], 3, 4);
                lower(x, z, g, 2);
              }
              break;
            }
          }
      }
      for (let s = s0; s <= s1; s += 8) {
        const top = L.trackAt(s, 0, 1);
        if (!inView(c, ...top, 1.1)) continue;
        ray(c.p, top, 4, 8);
        //
        const g = H(top[0], top[2]),
          bay = ss(-0.35, 0.35, vn(s / 45, v.sh.i * 7.1, 611));
        if (below) continue;
        const share = clamp(K.open * mix(0.6, 1.2, bay), 0, 0.85);
        ray(c.p, [top[0], mix(top[1], g, share), top[2]], 4, 14);
      }
      //
      if (!below)
        towers.forEach((t, i) => {
          const lift = i < 2 ? 8 : [10, 18, 12, 22][i % 4];
          for (const s of [t.s0, t.s, t.s1]) {
            const p = L.trackAt(s, 0, 0),
              q = [p[0], Math.min(p[1] - 4, H(p[0], p[2]) + lift), p[2]];
            if (inView(c, ...q, 1.05)) ray(c.p, q, 4, 12);
          }
        });
      if (!below) for (const q of def.clear || []) ray(c.p, L.trackAt(...q), 5, 10);
      if (def.river)
        for (let z = def.river[0]; z <= def.river[1]; z += 15) ray(c.p, [D.riverX(z), D.riverY(z) + 2, z], 3, 12);
      if (X.rapids && !below)
        for (let z = Math.max(X.rapids[0], -260); z <= Math.min(X.rapids[1], 160); z += 12)
          for (const o of [-0.7, 0, 0.7]) {
            const q = [D.riverX(z) + o * D.riverHalf(z), D.riverY(z) + 2, z];
            if (inView(c, ...q, 1.05)) ray(c.p, q, 5, 8);
          } //
      //
      if (!below && D.HERO)
        for (let t = D.HERO.a0 - 10; t <= D.HERO.a1; t += 7) {
          const p = D.HERO.point(t),
            x = p.x + p.nx * 0.4 * p.run,
            z = p.z + p.nz * 0.4 * p.run,
            fl = H(p.x + p.nx * p.run, p.z + p.nz * p.run);
          const q = [x, mix(p.top, fl, 0.68 + 0.14 * vn(t / 45, 3.3, 77)), z];
          if (inView(c, ...q, 1.05)) ray(c.p, q, 5, 8);
        }
      //
      if (!v.close)
        for (const f of D.FALLS)
          if (Number.isFinite(f.lip[1]))
            for (const u of [0.1, 0.5, 0.85, 0.97]) {
              const q = [
                mix(f.lip[0], f.foot[0], u) + f.d[0] * 10,
                mix(f.lip[1], f.foot[1], u),
                mix(f.lip[2], f.foot[2], u) + f.d[1] * 10,
              ];
              if (inView(c, ...q, 1.05)) ray(c.p, q, f.half, 30);
            }
      if (ham && !v.close)
        for (const o of [-0.5, 0, 0.5]) {
          const x = ham.x + c.r[0] * o * ham.r,
            z = ham.z + c.r[2] * o * ham.r,
            q = [x, H(x, z) + 6, z];
          if (inView(c, ...q, 1.05)) ray(c.p, q, ham.r * 0.3, ham.r * 0.5);
        }
      //
      for (let d = 8; d < 70; d += 4)
        for (let a = -1.1; a <= 1.1; a += 0.1) {
          const az = c.colAz(a),
            x = c.p[0] + Math.cos(az) * d,
            z = c.p[2] + Math.sin(az) * d;
          lower(x, z, c.yAt(x, z, -0.75), 2);
        }
    }
  }
  skirt(ceil, 1.3);
  //
  //
  const grove = new Field(256, 1536),
    bare0 = new Field(256, 1536);
  const dab = (F, x, z, r) => {
    const e = Math.ceil(r / F.c),
      k0 = F.idx(x, z),
      ci = k0 % F.n,
      cj = (k0 / F.n) | 0;
    for (let j = Math.max(0, cj - e); j <= Math.min(F.n - 1, cj + e); j++)
      for (let i = Math.max(0, ci - e); i <= Math.min(F.n - 1, ci + e); i++) {
        const k = j * F.n + i,
          v = ss(r, r * 0.6, Math.hypot(i - ci, j - cj) * F.c);
        if (v > F.d[k]) F.d[k] = v;
      }
  };
  if (K.backdrop > 0)
    for (const v of wide)
      if (!v.close)
        for (let i = 0; i <= 6; i++) {
          const k = keyAt(v.sh, i / 6),
            f = front(k.t);
          if (k.p[1] < deck - 5) continue;
          for (const b of [-2, 6, 14, 22])
            for (const up of [-1, 2, 4]) {
              const p = L.trackAt(f - b, 0, up),
                d = [p[0] - k.p[0], p[1] - k.p[1], p[2] - k.p[2]],
                l = Math.hypot(...d);
              if (l < 1) continue;
              for (let a = 0; a < 3; a++) d[a] /= l;
              let hit = 0;
              for (let t = 60; t < 1600; t += 6 + t * 0.01) {
                const x = p[0] + d[0] * t,
                  z = p[2] + d[2] * t;
                if (Math.abs(x) > 1450 || Math.abs(z) > 1450) break;
                if (H(x, z) > p[1] + d[1] * t) {
                  hit = t;
                  break;
                }
              }
              if (!hit) continue;
              const x = p[0] + d[0] * hit,
                z = p[2] + d[2] * hit,
                y = H(x, z),
                hl = Math.hypot(d[0], d[2]) || 1,
                ux = d[0] / hl,
                uz = d[2] / hl;
              const r = clamp((l + hit) * 0.05, 30, 60);
              if (y - D.floorY(z) > 30) {
                dab(grove, x, z, r * 0.65);
                //
                for (let t = 15; t < 170; t += 15) {
                  const qx = x - ux * t,
                    qz = z - uz * t,
                    gap = y - (d[1] / hl) * t - H(qx, qz);
                  if (gap < 18 && t < 80) dab(grove, qx, qz, r * 0.55);
                  else if (t > 50 && gap < 30) dab(bare0, qx, qz, r * 0.4);
                }
              } else dab(bare0, x, z, r * 0.5);
            }
        }
  //
  const band = new Field(384, 2304);
  if (K.backdrop > 0 && K.close > 0)
    for (const v of wide)
      if (v.close)
        for (let i = 0; i <= 10; i++) {
          const k = keyAt(v.sh, i / 10),
            f = front(k.t);
          for (const b of [-6, 0, 6, 12])
            for (const up of [1, 3, 5]) {
              const p = L.trackAt(f - b, 0, up),
                d = [p[0] - k.p[0], p[1] - k.p[1], p[2] - k.p[2]],
                l = Math.hypot(...d);
              if (l < 1) continue;
              for (let a = 0; a < 3; a++) d[a] /= l;
              let hit = 0,
                prev = 0;
              for (let t = 250; t < 2300; t += 8 + t * 0.012) {
                const x = p[0] + d[0] * t,
                  z = p[2] + d[2] * t,
                  gap = p[1] + d[1] * t - H(x, z);
                if (gap < 0) {
                  hit = t;
                  break;
                }
                //
                if (gap < 20 && t - prev > 20) {
                  dab(band, x, z, 22);
                  prev = t;
                }
              }
              if (hit) dab(band, p[0] + d[0] * (hit + 8), p[2] + d[2] * (hit + 8), 32);
            }
        }
  const bandAt = (x, z) => (band.inside(x, z) ? sat(K.backdrop * K.close) * band.at(x, z) : 0);
  const bK = (x, z) => {
    const g = bandAt(x, z);
    return g > 0.02 ? ss(0.25, 0.55, g + rag(x, z) * 0.6) : 0;
  };
  //
  const groveAt = (x, z) => {
    if (!grove.inside(x, z)) return 0;
    const g = grove.at(x, z);
    return g > 0 ? K.backdrop * g * ss(18, 40, H(x, z) - D.floorY(z)) : 0;
  };
  const openAt = (x, z) => (bare0.inside(x, z) ? K.backdrop * bare0.at(x, z) * (1 - grove.at(x, z)) : 0);
  const rag = (x, z) => 0.5 * vn(x / 40, z / 40, 717);
  const gK = (x, z) => {
    const g = groveAt(x, z);
    return g > 0.02 ? ss(0.3, 0.6, g + rag(x, z) * 0.6) : 0;
  };
  //
  const dark = (x, z) =>
    Math.abs(x) > 900 || Math.abs(z) > 900 ? 0 : Math.max(D.gorgeAt(x, z), D.hillAt(x, z), D.foreAt(x, z));
  const gL = (x, z) => {
      const g = gK(x, z);
      return g > 0 ? g * (1 - dark(x, z)) : 0;
    },
    bL = (x, z) => {
      const b = bK(x, z);
      return b > 0 ? b * (1 - dark(x, z)) : 0;
    };
  const oK = (x, z) => {
    const g = openAt(x, z);
    return g > 0.02 ? ss(0.25, 0.6, g + rag(x, z) * 0.6) : 0;
  };
  const overlay = (C0) => ({
    w: C0.w,
    at: (x, z) => {
      const c = C0.at(x, z),
        g = gK(x, z),
        o = oK(x, z);
      if (g > 0) {
        c.forest = Math.max(c.forest, g);
        c.larch = Math.max(c.larch, gL(x, z));
        c.meadow *= 1 - g;
        c.ava *= 1 - g;
        c.rock *= 1 - g;
        c.scree *= 1 - g;
        c.stature = Math.max(c.stature, mix(c.stature, 1.0, g));
      }
      if (o > 0) {
        c.forest *= 1 - 0.95 * o;
        c.meadow = Math.max(c.meadow, o);
        c.ledge *= 1 - o;
      }
      const b = bL(x, z);
      if (b > 0) c.larch = Math.max(c.larch, b);
      return c;
    },
    forest: (x, z) => {
      let f = C0.forest(x, z);
      const g = gK(x, z);
      if (g > 0) f = Math.max(f, g);
      const o = oK(x, z);
      return o > 0 ? f * (1 - 0.95 * o) : f;
    },
    one: (n, x, z) =>
      n === 'larch'
        ? Math.max(C0.one(n, x, z), gL(x, z), bL(x, z))
        : n === 'meadow'
          ? Math.max(C0.one(n, x, z) * (1 - gK(x, z)), oK(x, z))
          : n === 'ava' || n === 'rock' || n === 'scree'
            ? C0.one(n, x, z) * (1 - gK(x, z))
            : n === 'stature'
              ? Math.max(C0.one(n, x, z), 0.8 * gK(x, z))
              : C0.one(n, x, z),
  });
  const C = overlay(C0);
  //
  if (closeCams.length) {
    let n = 0;
    for (const t of trees) if (t.hero || !closeRock(t.x, t.y, t.z)) trees[n++] = t;
    trees.length = n;
  }
  if (K.backdrop > 0) overlayCover(T.grids, overlay);
  const room = (x, y, z) => (ceil.inside(x, z) ? ceil.d[ceil.idx(x, z)] - y : 1e5);
  //
  const hut = V.CUES?.hut && L.trackAt ? L.trackAt(V.CUES.hut.s, V.CUES.hut.lat, 0) : null;
  const portal = (S.PORTALS || []).find((p) => p.kind === 'tunnel' && p.dir > 0)?.s ?? X.portal ?? 1e9;
  const blocked = (x, y, z, h) => {
    if (Math.abs(x) > 900 || Math.abs(z) > 900) return false;
    const p = E.line(x, z),
      d = p.d,
      s = p.s,
      ry = p.y;
    if (s > s0 - 8 && s < s1 + 8) {
      //
      const half = 3 + 0.11 * Math.max(0, ry - y);
      if (d < half + 1.5) return true;
      if (d < half + 6 + h * 0.12 && y + h > ry - 8) return true;
    } else if (!(s >= portal - 1 && y > ry + 14)) {
      if (d < 9 + (y + h > ry ? h * 0.12 : 0)) return true;
      if (plumeClear(L, s, d, y + h - ry, h * 0.15)) return true;
    } else if (d < 8 && s < portal + 8) return true;
    if (hut && Math.hypot(x - hut[0], z - hut[2]) < 14) return true;
    if (d < 200 && (ctx.works?.footprintAt?.(x, z) || 0) > 0.2) return true;
    return false;
  };
  //
  let id = maxId + 1000;
  const out = [],
    stats = {
      dropped,
      near: 0,
      far: 0,
      ledge: 0,
      scrub: 0,
      young: 0,
      crest: 0,
      ruler: 0,
      cleared: 0,
      clump: 0,
      evened,
    };
  const earlyCams = cams.filter((v) => !wide.includes(v)).flatMap((v) => v.all);
  const earlySees = (x, y, z, h) =>
    earlyCams.some((c) => {
      if (Math.hypot(x - c.p[0], z - c.p[2]) < 25) return true;
      const q = c.proj(x, y + h * 0.6, z);
      return q && q.w < 400 && Math.abs(q.x) < 1.15 && Math.abs(q.y) < 1.3;
    });
  //
  const back = (x, z) => {
    if (Math.abs(x) > 1200 || Math.abs(z) > 1200) return 0;
    const s = D.alongS(x, z),
      l = D.alongL(x, z);
    return (
      ss(s0 - 150, s0 - 50, s) *
      (1 - ss(s1 - 50, s1 + 10, s + 0.5 * l)) *
      (1 - ss(60, 120, Math.abs(l))) *
      (1 - D.foreAt(x, z)) *
      (1 - D.gorgeAt(x, z)) *
      (1 - sat(2 * groveAt(x, z)))
    );
  };
  const species = (c, x, z, q) => {
    const fam = 0.9 * sat(0.5 + 1.4 * vn(x / 30, z / 30, 321)) + 0.1 * q;
    if (fam < c.larch * K.larch * (1 - back(x, z))) return 0;
    const r = (q * 7.31 + ih((x / 30) | 0, (z / 30) | 0, 77) * 0.5) % 1;
    return c.stature < 0.62 && r < 0.35 ? 3 : r < 0.45 + 0.4 * (c.moist - 0.5) ? 2 : 1;
  };
  const hueOf = (sp, x, y, z, q) =>
    sp ? q : clamp(0.45 + clamp(y / 150, -1, 3) * 0.03 + 0.1 * vn(x / 60, z / 60, 55) + 0.3 * (q - 0.5), 0.08, 0.95);
  //
  const capH = (h) => (h < 26.5 ? h : 26.5 + 5 * (1 - Math.exp((26.5 - h) / 5)));
  const sizeOf = (c, x, z, q, q2) =>
    capH(
      K.height *
        c.stature *
        mix(1, standStature(x, z), 0.6) *
        (0.64 + 0.6 * Math.pow(q, 0.95) + (q2 > 0.95 ? 0.08 : 0)),
    );
  //
  //
  const FAM = { core: 0, age: 1, wide: 1, tone: 1, vary: 0, kind: 0, warm: 0 };
  const varyAt = (x, z) => {
    if (Math.abs(x) > 900 || Math.abs(z) > 900) return 0;
    return (
      K.vary *
      Math.max(D.hillAt(x, z), D.foreAt(x, z), D.gorgeAt(x, z), 0.6 * (1 - ss(250, 450, Math.hypot(x - 60, z)))) *
      (1 - gK(x, z))
    );
  };
  const familyAt = (x, z) => {
    const G = 22,
      ci = Math.floor(x / G),
      cj = Math.floor(z / G);
    let d1 = 1e9,
      d2 = 1e9,
      bi = 0,
      bj = 0;
    for (let j = cj - 1; j <= cj + 1; j++)
      for (let i = ci - 1; i <= ci + 1; i++) {
        const px = (i + 0.15 + 0.7 * ih(i, j, 401)) * G,
          pz = (j + 0.15 + 0.7 * ih(i, j, 402)) * G,
          d = (px - x) ** 2 + (pz - z) ** 2;
        if (d < d1) {
          d2 = d1;
          d1 = d;
          bi = i;
          bj = j;
        } else if (d < d2) d2 = d;
      }
    const a = ih(bi, bj, 403),
      b = ih(bi, bj, 404),
      c = ih(bi, bj, 405);
    FAM.core = ss(0, 9, Math.sqrt(d2) - Math.sqrt(d1));
    FAM.age = 0.85 + 0.3 * a;
    FAM.wide = 0.9 + 0.15 * b;
    FAM.tone = 0.8 + 0.45 * c + (a < 0.25 ? 0.15 : 0);
    FAM.kind = ih(bi, bj, 406);
    FAM.warm = (ih(bi, bj, 407) - 0.5) * 2 + (a < 0.25 ? 0.6 : 0);
    FAM.vary = varyAt(x, z);
    return FAM;
  };
  const shadeAt = (x, z) => Math.max(D.gorgeAt(x, z), 0.5 * groveAt(x, z));
  const lightAt = (x, z) => sat(Math.max(groveAt(x, z), openAt(x, z), bandAt(x, z)));
  //
  const seen = (x, y, z) => {
    let best = 1e9,
      cam = null;
    for (const c of eyes) {
      const d = Math.hypot(x - c.p[0], y - c.p[1], z - c.p[2]) * c.zoom;
      if (d < best && inView(c, x, y + 8, z, 1.2)) {
        best = d;
        cam = c;
      }
    }
    return cam ? { d: best, cam } : null;
  };
  const anyDist = (x, z) => {
    let b = 1e18;
    for (const c of allEyes) {
      const d = (x - c.p[0]) ** 2 + (z - c.p[2]) ** 2;
      if (d < b) b = d;
    }
    return Math.sqrt(b);
  };
  const anySees = (x, y, z) => allEyes.some((c) => inView(c, x, y, z, 1.5));
  const addNear = (x, y, z, h, sp, c, cam, R, o = {}) => {
    const q = R(),
      q2 = R(),
      q3 = R();
    const crowd = o.crowd ?? clamp(0.5 + 0.5 * c.forest * (0.5 + 0.5 * group(x, z)) + 0.15 * (q - 0.5), 0.2, 0.95);
    const edge = o.edge ?? sat(1.2 - 1.3 * c.forest);
    let form = 'normal';
    if (h > 7 && !o.fixed) {
      if (q2 < 0.05) form = 'sparse';
      else if (q2 < 0.08) form = 'deadtop';
      else if (!o.hill && q2 < 0.08 + 0.3 * ss(0.75, 0.6, c.stature)) form = 'flagged';
    }
    const v = 0.88 + 0.2 * q3,
      yaw = q * 6.2832;
    const t = {
      x,
      y: y - 0.25 - (o.sink || 0),
      z,
      id: ++id,
      species: SPECIES[sp],
      age: clamp(0.25 + h / 40 + 0.2 * (q3 - 0.5), 0.1, 1),
      height: h,
      yaw,
      tint: [v, v, v],
      hue: hueOf(sp, x, y, z, R()),
      vigor: 0.8,
      crowd,
      form,
      hero: false,
      radius: crownOut(sp, h, crowd * 0.8),
      openYaw: o.yaw ?? yaw,
      edge,
      s2: 1,
      s2face: cam.az,
      second: true,
      lean: o.lean ?? 0.01 + 0.05 * q2 * q2 + 0.03 * edge,
      leanYaw: o.yaw ?? R() * 6.2832,
      s2w: o.w || 0,
      dress: 1,
    };
    if (o.fixed && !packed && !only) t.seat = true;
    if (o.kind) t.kind = o.kind;
    const slim = packed ? packed.slim?.[sp] || 0.92 : 1;
    if (packed || only) {
      t.tone = 0.9 + 0.2 * sat(0.5 + vn(x / 45, z / 45, 733) + 0.3 * (q3 - 0.5));
      t.wide = slim * (0.88 + 0.26 * q2);
      if (o.kind === 'ruler') t.cls = 'old';
    }
    if (!o.fixed && !o.scrub && !o.kind) {
      const F = familyAt(x, z),
        v = F.vary;
      if (v > 0) {
        t.wide = slim * mix(1, F.wide * (0.94 + 0.12 * q2), v);
        t.tone = mix(1, F.tone * (0.92 + 0.16 * q3), v);
        t.warm = F.warm * v;
      }
      //
      if (!packed && !only) {
        t.wide = (t.wide || 1) * (0.95 - 0.06 * (t.s2w || 0));
      }
    }
    if (!sp && own && gK(x, z) > 0.5) t.lift = 1;
    if (!packed && !only && !o.scrub && K.fill > 0) {
      const f = shadeAt(x, z);
      if (f > 0.02) t.fill = f * K.fill * (sp ? 1 : 0.6);
    }
    if (o.scrub) {
      t.specimen = 'B1';
      t.scrub = true;
      stats.scrub++;
    } else if (h > 10 && q3 < 0.012 && !o.fixed && !o.kind) {
      t.species = 'snag';
      t.form = 'snag';
      t.vigor = 0;
      delete t.specimen;
      delete t.cls;
      t.wide = 1;
    }
    out.push(t);
    stats.near++;
    return t;
  };
  const TINT = [1, 1, 1];
  //
  const addFar = (x, y, z, h, sp, sp0, R, w = 0) => {
    const q = R(),
      r0 = crownOut(sp, h, 0.45) * 1.3;
    let r = r0 * clamp((sp0 * 0.65) / r0, 1, K.widen) * (0.92 + 0.16 * q);
    const t = {
      x,
      y: y - 0.5 - sp0 * 0.06,
      z,
      id: ++id,
      species: SPECIES[sp],
      age: 0.7,
      height: h,
      yaw: q * 6.2832,
      tint: TINT,
      hue: hueOf(sp, x, y, z, R()),
      vigor: 0.8,
      crowd: 0.6,
      form: 'normal',
      hero: false,
      radius: r,
      skip: true,
      s2f: w,
      dress: 1,
    };
    if (Math.abs(x) < 900 && Math.abs(z) < 900) {
      const F = familyAt(x, z);
      if (F.vary > 0 && packed) t.tone = mix(1, F.tone, F.vary);
      if (!packed) t.radius *= mix(0.9, 1, ss(500, 900, Math.max(Math.abs(x), Math.abs(z))));
      const f = shadeAt(x, z) * K.fill;
      if (f > 0.1 && !packed) {
        t.fill = Math.min(1.9, f * (sp ? 1 : 0.6));
        t.s2f = 0;
      }
    }
    if (own && !sp) {
      const b = Math.max(bK(x, z), 0.67 * gK(x, z));
      if (b > 0.3) t.lift = b;
    }
    if (!packed && K.hull !== 1) t.h0 = h * K.hull;
    out.push(t);
    stats.far++;
  };
  //
  const TILE = 64,
    R1 = HANDOVER[1];
  const nearList = [],
    FILL = 6.1;
  const zA = Math.max(-R1, V.AXIS[0][0] - 200),
    zB = Math.min(R1, V.AXIS.at(-1)[0] + 400);
  const drop = T.alpsDrop;
  if (__v?.hit) __v.place(out);
  else {
    if (!only)
      for (let tz = Math.floor(zA / TILE); tz * TILE < zB; tz++)
        for (let tx = Math.floor(-R1 / TILE); tx * TILE < R1; tx++) {
          const cx = (tx + 0.5) * TILE,
            cz = (tz + 0.5) * TILE,
            rc = Math.hypot(cx, cz);
          if (rc > R1 + TILE) continue;
          let any = 0;
          for (let a = -1; a <= 1; a++)
            for (let b = -1; b <= 1; b++) any = Math.max(any, C.w(cx + a * 30, cz + b * 30));
          if (any < 0.05) continue;
          const R = rng(tx * 7919 + tz * 104729 + 17),
            cy = H(cx, cz);
          let sv = seen(cx, cy, cz);
          if (!sv || sv.d < K.near * 3)
            for (const [a, b] of [
              [30, 30],
              [-30, -30],
              [30, -30],
              [-30, 30],
            ]) {
              const o = seen(cx + a, cy, cz + b);
              if (o && (!sv || o.d < sv.d)) sv = o;
            }
          const d = sv ? sv.d : anyDist(cx, cz);
          const vis = sv || anySees(cx, cy, cz);
          const isNear = !!sv && d < K.near + 150;
          const hand = ss(HANDOVER[0], HANDOVER[1], rc);
          const farSp =
            (mix(K.far0, K.far1, ss(600, 3000, d)) * (cz < -450 && cz > -1300 ? 0.95 : 1)) / Math.sqrt(K.density);
          let sp = isNear ? K.spacing : farSp;
          if (!vis) sp /= Math.sqrt(K.offscreen);
          sp *= 1 + 0.6 * hand;
          const hillT = rc < 1000 ? D.hillAt(cx, cz) : 0;
          if (drop && rc > 1200 && drop({ x: cx, y: cy, z: cz, height: 20, h: 20, skip: true })) continue;
          const n = Math.max(1, Math.round(TILE / sp)),
            st = TILE / n;
          for (let j = 0; j < n; j++)
            for (let i = 0; i < n; i++) {
              let x = tx * TILE + (i + R()) * st,
                z = tz * TILE + (j + R()) * st;
              const q = R(),
                q2 = R(),
                q3 = R(),
                q4 = R(),
                q5 = R();
              if (isNear) {
                x += (R() - 0.5) * st * 0.8;
                z += (R() - 0.5) * st * 0.8;
              }
              if (hand > 0 && q5 < hand * 0.85) continue;
              const c = C.at(x, z);
              if (c.w <= 0.35 + 0.3 * vn(x / 40, z / 40, 901)) continue;
              //
              const broad = ss(600, 1300, d);
              const g =
                broad > 0
                  ? mix(
                      group(x, z),
                      ss(-0.5, 0.4, vn(x / 90, z / 90, 314) * 0.8 + vn(x / 35, z / 35, 315) * 0.4),
                      broad,
                    )
                  : group(x, z);
              const f = c.forest;
              //
              let p = ss(0.15, 0.6, f + 0.35 * (g - 0.5)) * mix(0.88 + 0.1 * broad, 1, g),
                age = 1;
              if (rc < 900 && f > 0.05) {
                const F = familyAt(x, z);
                if (F.vary > 0) age = mix(1, F.age, F.vary);
              }
              let young = false,
                scrub = false,
                ledge = false,
                crest = false;
              if (q > p) {
                //
                if (c.ledge > 0.3 && q < (isNear ? 0.6 : 0.35) * c.ledge * K.ledge * (0.3 + g) * (1 - 0.8 * broad))
                  ledge = true;
                else if (
                  c.cav < -0.25 &&
                  c.stature > 0.65 &&
                  c.rock < 0.9 &&
                  c.ava < 0.2 &&
                  c.gravel < 0.2 &&
                  c.meadow < 0.5 &&
                  q < 0.08 * (1 - 0.7 * broad)
                )
                  crest = true; //
                else if (isNear && f > 0.05 && q < p + 0.03) young = true;
                else if (
                  isNear &&
                  (c.ava > 0.3 || c.meadow > 0.3 || (c.gravel > 0.2 && c.gravel < 0.7)) &&
                  q < (c.ava > 0.3 ? 0.25 : 0.1) * (0.2 + 1.6 * g * g)
                ) {
                  if (q2 < 0.85 || g < 0.5) scrub = true;
                  else young = true;
                } else if (isNear || c.meadow < 0.5 || q > 0.012) continue; //
              }
              if (D.riverK(z) > 0.1 && D.waterEdge(x, z) < (isNear ? 3 : 6)) continue;
              if (D.FALLS.length && D.fallAt(x, z)[0] > 0.4) continue;
              const y = H(x, z);
              let h = capH(sizeOf(c, x, z, mix(q2, sat(0.5 + vn(x / 50, z / 50, 323)), 0.5 * broad), q3) * age);
              if (young) h = 8 + 6 * q2;
              if (scrub) h = 1.0 + 1.2 * q3;
              if (ledge) h = 10 + 10 * q2 + 2;
              else if (crest) h *= 0.95;
              else if (!young && !scrub) h = capH(h * mix(0.92, 1.08, g));
              const e = isNear ? 2 : 6,
                gx = (H(x + e, z) - H(x - e, z)) / (2 * e),
                gz = (H(x, z + e) - H(x, z - e)) / (2 * e),
                sl = Math.hypot(gx, gz);
              if (sl > (hillT > 0.3 ? 3.5 : ledge ? 4 : 1.8) && !(sl < 3.5 && gK(x, z) > 0.5)) continue;
              //
              let rm = room(x, y, z) - 1 + (isNear ? 5 * vn(x / 22, z / 22, 613) : 0);
              //
              if (
                isNear &&
                rc < 400 &&
                sl > 0.9 &&
                !closeRock(x, y, z) &&
                !scrub &&
                D.faceAt(x, z) > 0.5 &&
                E.line(x, z).d > 22 &&
                y < -12
              ) {
                h = Math.min(h, 6 + 9 * q2);
                rm = Math.max(rm, h);
              }
              //
              if (rm < h) {
                if (rm >= 0.85 * h) h = rm;
                else if (!young && !scrub && rm >= 15 && q5 < 0.4)
                  h = rm * (0.85 + 0.15 * q3); //
                else {
                  stats.cleared++;
                  //
                  if (isNear && rc < 700 && rm > 2.5 && q5 < 0.5 * (0.6 + g)) {
                    if (rm > 8 && q3 < 0.7) {
                      young = true;
                      scrub = false;
                      h = rm * (0.8 + 0.2 * q2);
                    } else {
                      scrub = true;
                      young = false;
                      h = 1.5 + 1.5 * q2;
                    }
                    ledge = false;
                  } else continue;
                }
              }
              if (blocked(x, y, z, h)) continue;
              //
              if (isNear && eyes.some((e) => Math.hypot(x - e.p[0], z - e.p[2]) < 35 && y + h > e.p[1] - 20)) continue;
              //
              let s = species(c, x, z, broad > 0 ? mix(q4, sat(0.5 + 1.4 * vn(x / 80, z / 80, 322)), 0.9 * broad) : q4);
              if (!s && q5 > 0.85 && gK(x, z) > 0.5) s = 1;
              if (isNear) {
                const gk = gK(x, z),
                  band = ss(K.near - 150, K.near + 150, d + 90 * vn(x / 50, z / 50, 71)) * (1 - gk);
                if (R() >= band) {
                  nearList.push({
                    x,
                    y,
                    z,
                    h,
                    s,
                    c: { forest: c.forest, stature: c.stature },
                    cam: sv.cam,
                    d,
                    w: ss(K.near - 350, K.near + 100, d),
                    young,
                    scrub,
                    ledge,
                    sink: Math.min(hillT > 0.3 ? 2.5 : 1.5, sl * 0.6),
                    yaw: ledge || sl > 0.8 ? Math.atan2(-gz, -gx) : undefined,
                    hill: hillT > 0.3,
                    key: d + 160 * q4 - 160 * hillT - 400 * gk + (young ? 60 : scrub ? 150 : 0),
                  });
                  continue;
                }
                if (scrub || young) continue;
                //
                const fs = rc < 480 ? FILL : farSp;
                if (R() > (st * st) / (fs * fs)) continue;
                addFar(x, y, z, h, s, fs, R, 1);
                continue;
              }
              if (ledge) stats.ledge++;
              addFar(x, y, z, h, s, st, R, vis ? ss(K.near + 900, K.near + 200, d) : 0);
            }
        }
    //
    if (K.crest > 0) {
      const R = rng(8080);
      for (const r of D.RIDGES)
        for (let i = 0; i < r.crest.length - 1; i++) {
          const a = r.crest[i],
            b = r.crest[i + 1],
            l = Math.hypot(b[0] - a[0], b[2] - a[2]),
            ux = (b[0] - a[0]) / l,
            uz = (b[2] - a[2]) / l;
          for (let u = R() * 20; u < l; u += (14 + 40 * R() * R()) / K.crest) {
            let x = a[0] + ux * u,
              z = a[2] + uz * u,
              y = H(x, z);
            //
            const x0 = x,
              z0 = z;
            for (let o = -90; o <= 90; o += 6) {
              const px = x0 - uz * o,
                pz = z0 + ux * o,
                py = H(px, pz);
              if (py > y) {
                y = py;
                x = px;
                z = pz;
              }
            }
            const c = C.at(x, z),
              t = y - D.treeline(x, z);
            if (c.w < 0.5 || oK(x, z) > 0.5 || y - D.floorY(z) < 15 || t > 160 + 80 * R() || D.waterEdge(x, z) < 8)
              continue;
            const n = R() < 0.3 ? 2 + ((R() * 3) | 0) : 1,
              s = R() < c.larch * K.larch ? 0 : R() < 0.5 ? 1 : 2;
            for (let k = 0; k < n; k++) {
              const o = k ? (R() - 0.5) * 24 : 0,
                w = k ? (R() - 0.5) * 10 : 0,
                px = x + ux * o - uz * w,
                pz = z + uz * o + ux * w,
                py = H(px, pz);
              const h = (20 + 10 * R()) * mix(1, 0.7, ss(-100, 200, t)) * (k ? 0.8 : 1);
              if (room(px, py, pz) < h) continue;
              const sv = seen(px, py, pz);
              if (only) {
                addNear(px, py, pz, h, s, { forest: 0.3, stature: 1 }, sv?.cam || eyes[0], R, {
                  kind: 'crest',
                  crowd: 0.25,
                  edge: 0.7,
                  sink: 1,
                });
                stats.crest++;
                continue;
              }
              if (sv && sv.d < K.near)
                nearList.push({
                  x: px,
                  y: py,
                  z: pz,
                  h,
                  s,
                  c: { forest: 0.3, stature: 1 },
                  cam: sv.cam,
                  d: sv.d,
                  w: 0.5,
                  sink: 1,
                  key: 0,
                  ledge: false,
                });
              else addFar(px, py - 1, pz, h, s, 0, R, sv ? ss(K.near + 900, K.near + 200, sv.d) : 0);
              stats.crest++;
            }
          }
        }
    }
    //
    {
      const R = rng(2525),
        placed = [],
        views = (wide.some((v) => !v.close) ? wide.filter((v) => !v.close) : wide.length ? wide : [{ c: eyes[0] }]).map(
          (v) => v.c,
        );
      const seenBy = (x, y, z, h) => views.filter((c) => inView(c, x, y + h * 0.6, z, 0.95));
      //
      const hides = (c, x, y, z, h) => {
        const a = c.proj(x, y + h * 0.5, z);
        if (!a) return 0;
        let worst = 0;
        for (const t of towers) {
          const b = c.proj(t.x, y + h * 0.5, t.z);
          if (!b || b.w < a.w - 4) continue;
          const gap = Math.abs(a.x - b.x) * c.tw * b.w,
            r = h * 0.13 + (t.s1 - t.s0) / 2 + 2;
          worst = Math.max(worst, sat(1 - gap / r));
        }
        return worst;
      };
      const put = (t, sp) => {
        placed.push(t);
        addNear(t.x, t.y, t.z, t.h, sp, { forest: 0.6, stature: 1 }, t.cam, R, {
          fixed: true,
          crowd: 0.2,
          edge: 0.5,
          sink: 0.4,
          lean: 0.01,
          kind: 'ruler',
        });
        stats.ruler++;
        //
        for (let k = 0; k < 6; k++) {
          const a = R() * 6.28,
            x = t.x + 5 * Math.cos(a),
            z = t.z + 5 * Math.sin(a),
            y = H(x, z),
            h = t.h * (0.55 + 0.2 * R());
          if (
            Math.abs(y - t.y) > 4 ||
            D.waterEdge(x, z) < 3 ||
            (W.footprintAt?.(x, z) || 0) > 0.1 ||
            E.line(x, z).d < 10 ||
            views.some((c) => hides(c, x, y, z, h) > 0.6)
          )
            continue;
          addNear(x, y, z, h, sp, { forest: 0.6, stature: 1 }, t.cam, R, {
            crowd: 0.25,
            edge: 0.6,
            sink: 0.4,
            kind: 'companion',
            fixed: true,
          });
          break;
        }
      };
      let cand = [];
      const tryAt = (s, l, kind) => {
        const p = L.trackAt(s, l, 0),
          x = p[0],
          z = p[2],
          y = H(x, z),
          h = 25 + 5 * R();
        if (C.w(x, z) < 0.4 || D.waterEdge(x, z) < 4 || y + h > p[1] - 12) return;
        const e = 3,
          sl = Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e);
        if (sl > 1.3) return;
        if ((W.footprintAt?.(x, z) || 0) > 0.1) return;
        const v = seenBy(x, y, z, h);
        if (!v.length) return;
        let hid = 0;
        for (const c of v) hid = Math.max(hid, hides(c, x, y, z, h));
        if (hid > 0.7) return;
        //
        let sc = 0;
        const o = L.trackAt(s, 0, 0);
        for (const c of v) {
          const q = c.proj(x, y, z),
            hd = hides(c, x, y, z, h),
            zoom = 0.42 / c.th;
          const front = Math.hypot(c.p[0] - x, c.p[2] - z) < Math.hypot(c.p[0] - o[0], c.p[2] - o[2]);
          sc +=
            zoom *
            ((q && q.y > -0.85 && Math.abs(q.x) < 0.9 ? 1 : -1) +
              (front ? 0.8 : 0) +
              (hd > 0.05 && hd < 0.45 ? 0.8 : hd >= 0.45 ? -1.5 : 0) +
              (room(x, y, z) < 12 ? 0.6 : 0));
        }
        cand.push({ x, y, z, h, cam: v.at(-1), sc: sc + kind - sl * 0.5 + 0.5 * R() });
      };
      for (const g of gaps)
        for (const u of [0.2, 0.35, 0.5, 0.65, 0.8])
          for (const l of [-16, -10, 6, 10, 14, 20]) tryAt(mix(g.s0, g.s1, u), l, 0.5);
      for (const t of towers)
        for (const ds of [-14, -8, 8, 14])
          for (const side of [-1, 1])
            for (const o of [4, 8, 14]) tryAt((ds < 0 ? t.s0 : t.s1) + ds, side * (t.half + o), 0.3);
      cand.sort((a, b) => b.sc - a.sc);
      for (const t of cand) {
        if (placed.length >= 6) break;
        if (placed.some((o) => Math.hypot(o.x - t.x, o.z - t.z) < 24)) continue;
        put(t, R() < 0.5 ? 1 : 2);
      }
      for (let i = nearList.length - 1; i >= 0; i--) {
        const t = nearList[i];
        if (!t.scrub && Math.abs(t.x) < 600 && Math.abs(t.z) < 600 && room(t.x, t.y, t.z) < t.h - 5)
          nearList.splice(i, 1);
      }
      //
      cand = [];
      for (let s = s0 - 30; s <= D.CROSS.river; s += 4)
        for (const side of [-1, 1])
          for (let l = 16; l <= 70; l += 6) {
            const p = L.trackAt(s + (R() - 0.5) * 4, side * (l + (R() - 0.5) * 5), 0),
              x = p[0],
              z = p[2],
              y = H(x, z),
              h = 25 + 5 * R();
            if (D.waterEdge(x, z) < 5) continue;
            if (X.works && y + h > p[1] - 6 && l < 60) continue; //
            const e = 3,
              sl = Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e);
            if (sl > 1.1) continue;
            if (room(x, y, z) < h + 1 || blocked(x, y, z, h)) continue;
            let up = 0,
              dn = 0;
            for (let a = 0; a < 6.28; a += 0.785) {
              const o = H(x + 22 * Math.cos(a), z + 22 * Math.sin(a)) - y;
              up = Math.max(up, o);
              dn = Math.max(dn, -o);
            }
            const relief = Math.max(up, dn);
            if (relief < 15) continue;
            const v = seenBy(x, y, z, h);
            if (!v.length || v.some((c) => hides(c, x, y, z, h) > 0.5)) continue;
            if (C.w(x, z) < 0.4 && earlySees(x, y, z, h)) continue;
            cand.push({ x, y, z, h, cam: v[0], rim: dn > up, sc: v.length + relief / 25 - l / 60 + R() });
          }
      cand.sort((a, b) => b.sc - a.sc);
      let rims = 0,
        feet = 0;
      for (const t of cand) {
        if ((t.rim ? rims : feet) >= 3 || placed.some((o) => Math.hypot(o.x - t.x, o.z - t.z) < 22)) continue;
        t.rim ? rims++ : feet++;
        put(t, R() < 0.5 ? 1 : 2);
      }
    }
    //
    if (K.ledge > 0) {
      const R = rng(3131),
        view = wide.at(-1)?.c || eyes[0],
        ledge0 = stats.ledge;
      for (let i = 0; i < 120 && stats.ledge < (only ? 120 : 1e9) + ledge0; i++) {
        let x0,
          z0,
          out0 = Math.atan2(D.TRACK_DIR[1], D.TRACK_DIR[0]);
        if (D.HERO && i < 40) {
          const p = D.HERO.point(mix(D.HERO.a0, D.HERO.a1, R())),
            d = 4 + 0.6 * p.run * R();
          x0 = p.x + p.nx * d;
          z0 = p.z + p.nz * d;
          out0 = Math.atan2(p.nz, p.nx);
        } else {
          const p = L.trackAt(s0 - 60 + 90 * R(), (R() < 0.7 ? 1 : -1) * (16 + 200 * R()), 0);
          x0 = p[0];
          z0 = p[2];
        }
        const y0 = H(x0, z0);
        if (y0 > -8 || y0 < -92 || D.faceAt(x0, z0) < 0.5 || C.w(x0, z0) < 0.3) continue;
        if (vn(x0 / 20 + y0 / 25, z0 / 30, 515) < 0.05) continue;
        const sp = R() < 0.05 ? 0 : R() < 0.5 ? 1 : 2,
          n = 2 + ((R() * 5) | 0);
        for (let k = 0; k < n; k++) {
          const x = x0 + (R() - 0.5) * 5,
            z = z0 + (R() - 0.5) * 12,
            y = H(x, z),
            h = 5 + 10 * R() * R() + (k ? 0 : 4);
          if (Math.abs(y - y0) > 14 || (W.footprintAt?.(x, z) || 0) > 0.2) continue;
          if (eyes.some((e) => Math.hypot(x - e.p[0], z - e.p[2]) < 30 && y + h > e.p[1] - 15)) continue;
          if (towers.some((t) => Math.hypot(t.x - x, t.z - z) < 18) || closeRock(x, y, z)) continue;
          addNear(x, y, z, h, sp, { forest: 0.4, stature: 1 }, view, R, {
            crowd: 0.3,
            edge: 0.8,
            lean: 0.1,
            yaw: out0,
            sink: 1.2,
            fixed: true,
            kind: 'ledge',
          });
          stats.ledge++;
        }
      }
    }
    //
    if (nearList.length > K.nearMax) {
      nearList.sort((a, b) => a.key - b.key);
      const R = rng(99);
      for (const t of nearList.splice(K.nearMax)) {
        const fs = Math.hypot(t.x, t.z) < 480 ? FILL : K.far0;
        if (!t.scrub && !t.young && R() < (K.spacing / fs) ** 2) addFar(t.x, t.y, t.z, t.h, t.s, fs, R, 1);
      }
    }
    const R = rng(4242);
    for (const t of nearList) {
      if (t.ledge) stats.ledge++;
      if (t.young) stats.young++;
      addNear(t.x, t.y, t.z, t.h, t.s, t.c, t.cam, R, {
        hill: t.hill,
        w: t.w,
        scrub: t.scrub,
        sink: t.sink,
        yaw: t.yaw,
        ...(t.ledge ? { crowd: 0.25, edge: 0.8, lean: 0.08 } : {}),
      });
      //
      if ((t.ledge || (t.young && R() < 0.3)) && R() < 0.7)
        for (let k = 0; k < 2; k++) {
          const a = R() * 6.2832,
            r = 2 + 3 * R(),
            x = t.x + Math.cos(a) * r,
            z = t.z + Math.sin(a) * r,
            y = H(x, z),
            h = t.h * (0.6 + 0.35 * R());
          if (Math.abs(y - t.y) > 6 || room(x, y, z) < h || blocked(x, y, z, h) || D.waterEdge(x, z) < 3) continue;
          addNear(x, y, z, h, t.s, t.c, t.cam, R, { w: t.w, sink: t.sink, yaw: t.yaw, crowd: 0.3, edge: 0.7 });
        }
    }
  }
  //
  const groundAt = (x, z) => H(x, z);
  const roomQ = (x, y, z) => {
    const r = room(x, y, z);
    return r > 1e4 ? 1e5 : r - 1 + 4 * vn(x / 22, z / 22, 613);
  };
  const wet = (x, z) => D.riverK(z) > 0.1 && D.waterEdge(x, z) < 3;
  const fallQ = (x, z) => D.FALLS.length > 0 && D.fallAt(x, z)[0] > 0.4;
  const camp = (x, z) =>
    !!ham && Math.abs(x - ham.x) < ham.r && Math.hypot(x - ham.x, (z - ham.z) * 0.75) < ham.r * 0.8;
  const byEye = (x, y, z, h) => {
    for (const e of eyes) if ((x - e.p[0]) ** 2 + (z - e.p[2]) ** 2 < 1225 && y + h > e.p[1] - 20) return true;
    return false;
  };
  const blockQ = (x, y, z, h = 20) =>
    wet(x, z) ||
    fallQ(x, z) ||
    camp(x, z) ||
    (closeCams.length > 0 &&
      closeRock(x, y, z) &&
      Math.hypot(H(x + 2, z) - H(x - 2, z), H(x, z + 2) - H(x, z - 2)) > 2.8) ||
    blocked(x, y, z, h) ||
    byEye(x, y, z, h);
  const fitQ = (x, y, z, h = 20) => roomQ(x, y, z) >= 0.85 * h && !blockQ(x, y, z, h);
  const handQ = (x, z) => ss(HANDOVER[0], HANDOVER[1], Math.hypot(x, z));
  const densQ = (x, z) => {
    const f = C.forest(x, z),
      hd = 1 - handQ(x, z);
    if (f <= 0.01 || hd <= 0 || wet(x, z) || fallQ(x, z)) return 0;
    const g = group(x, z);
    return hd * Math.max(gK(x, z), ss(0.15, 0.6, f + 0.35 * (g - 0.5)) * mix(0.88, 1, g));
  };
  const ageQ = (x, z) => {
    const F = familyAt(x, z);
    return F.vary > 0 ? mix(1, F.age, F.vary) : 1;
  };
  const larchQ = (x, z) => sat(C.one('larch', x, z) * K.larch * (1 - back(x, z)));
  const statQ = (x, z) => C.one('stature', x, z) * 1.25;
  const composed = out.filter((t) => t.kind && !t.scrub);
  const list = composed.map((t) => ({
    x: t.x,
    y: groundAt(t.x, t.z),
    z: t.z,
    height: t.height,
    species: t.species,
    sp: SPECIES.indexOf(t.species),
    kind: t.kind,
  }));
  const isRuler = (t) => t.kind === 'ruler' || t.kind === 'companion';
  const Q = {
    owns: mine,
    weightAt: C.w,
    coverAt: (x, z, o) => (o ? Object.assign(o, C.at(x, z)) : C.at(x, z)),
    densityAt: densQ,
    clearingAt: (x, z) => {
      const c = C.at(x, z);
      return sat(Math.max(c.meadow * (1 - c.forest), c.ava, c.gravel, fallQ(x, z) ? 1 : 0));
    },
    larchAt: larchQ,
    darkAt: back,
    familyAt,
    shadeAt,
    backdropAt: lightAt,
    speciesAt: (x, z, u = 0.5) => species(C.at(x, z), x, z, u),
    heightAt: (x, z) => K.height * statQ(x, z) * mix(1, standStature(x, z), 0.6) * 0.97,
    drawHeight: (x, z, u, v = 0.5) => capH(sizeOf({ stature: statQ(x, z) }, x, z, u, v) * ageQ(x, z)),
    groundAt,
    roomAt: roomQ,
    ceilingAt: (x, z) => (ceil.inside(x, z) ? Math.min(1e5, ceil.d[ceil.idx(x, z)]) : 1e5),
    blocked: blockQ,
    fits: fitQ,
    adapt: (H0 = {}) => ({
      ...H0,
      foot: (x, z) => (mine(x, z) ? densQ(x, z) : H0.foot ? H0.foot(x, z) : 1),
      fits: (x, y, z, h, r) => (mine(x, z) ? fitQ(x, y, z, h) : H0.fits ? H0.fits(x, y, z, h, r) : true),
      clear: (x, y, z, h, r) => (mine(x, z) ? !blockQ(x, y, z, h) : ((H0.clear || H0.fits)?.(x, y, z, h, r) ?? true)),
    }),
    maxSlope: (x, z) => (D.hillAt(x, z) > 0.3 || gK(x, z) > 0.5 ? 3.5 : 1.8),
    rulers: list.filter(isRuler),
    accents: list.filter((t) => !isRuler(t)),
    composed: list,
    trees: composed,
    treeline: D.treeline,
    handover: HANDOVER.slice(),
    handoverAt: handQ,
    params: K,
  };
  //
  const publish = (api, list, E) => {
    const can = new Field(512, 512),
      lit = new Field(256, 512);
    const splat = (F, x, z, r, v) => {
      const rr = Math.ceil(r / F.c),
        k0 = F.idx(x, z),
        ci = k0 % F.n,
        cj = (k0 / F.n) | 0;
      for (let j = Math.max(0, cj - rr); j <= Math.min(F.n - 1, cj + rr); j++)
        for (let i = Math.max(0, ci - rr); i <= Math.min(F.n - 1, ci + rr); i++) {
          const q = (((i - ci) ** 2 + (j - cj) ** 2) * F.c * F.c) / (r * r);
          if (q < 1) F.d[j * F.n + i] += v * (1 - q);
        }
    };
    const mark = (x, z, h, l) => {
      if (!(h > 4) || !can.inside(x, z)) return;
      const r = 0.5 + h * 0.15;
      splat(can, x, z, r * 1.5 + 1, l ? 0.55 : 0.9);
      if (l) splat(lit, x, z, r * 1.8 + 2, 0.6);
    };
    const F = only ? packedOf(E)?.far : null;
    for (const t of list)
      if (!t.scrub && !(F && t.skip) && can.inside(t.x, t.z) && (t.dress || mine(t.x, t.z)))
        mark(t.x, t.z, t.height, t.species === 'larch');
    if (F) {
      const FS = strideOf(F);
      if (FS >= 5)
        for (let o = 0; o < F.n * FS; o += FS)
          if (can.inside(F.d[o], F.d[o + 2]) && mine(F.d[o], F.d[o + 2]))
            mark(F.d[o], F.d[o + 2], F.d[o + 3], F.d[o + 4] < 0.5);
    }
    const blend = (name, fn) => {
      const old = api[name] || (() => 0);
      api[name] = (x, z) => {
        const k = ss(0.2, 0.6, C.w(x, z));
        return k <= 0 ? old(x, z) : k >= 1 ? fn(x, z) : mix(old(x, z), fn(x, z), k);
      };
    };
    blend('burnAt', () => 0);
    blend('clearedAt', () => 0);
    blend('canopyAt', (x, z) => (can.inside(x * 1.02, z * 1.02) ? 1 - Math.exp(-1.3 * can.at(x, z)) : C.forest(x, z)));
    blend('litterAt', (x, z) => (lit.inside(x, z) ? sat(lit.at(x, z)) : 0));
    blend('avalancheAt', (x, z) => C.one('ava', x, z));
    blend('moistAt', (x, z) => C.one('moist', x, z));
    blend('gladeAt', (x, z) => C.one('meadow', x, z));
    const oldRoom = api.roomAt || (() => 1e5);
    api.roomAt = (x, z) => (C.w(x, z) > 0.4 ? room(x, H(x, z), z) : oldRoom(x, z));
    if (api.canopyMaps) {
      const maps = canopyMaps(E, list, api.canopyUnder || [], (k, d) => param(ctx, k, d));
      api.canopyMaps = maps;
      api.canopyLightAt = (x, z) => maps.at(x, z);
    }
    api.farEnd = HANDOVER.slice();
  };
  if (only) {
    Q.adopt = ({ E = {}, trees = [], api = {} } = {}) => {
      for (const a of [api.stumps, api.burntLogs, api.ledges, api.canopyUnder, api.coverTrees]) sift(a);
      if (Array.isArray(api.coverTrees))
        for (const t of trees)
          if (!t.skip && !t.scrub && !t.hero && mine(t.x, t.z))
            api.coverTrees.push({ x: t.x, y: t.y, z: t.z, height: t.height, species: t.species, hero: false });
      publish(api, trees, E);
      api.valley = Q;
      return api;
    };
    return Q;
  }
  if (!__v?.hit) {
    for (const t of out) trees.push(t);
    if (other && packFar(other, trees.slice(0, trees.length - out.length), out, mine, groundAt, drop)) {
      //
      let n = trees.length - out.length;
      for (const t of out) if (!t.scrub && !(t.skip && (Math.abs(t.x) > 700 || Math.abs(t.z) > 700))) trees[n++] = t;
      trees.length = n;
    }
    if (Array.isArray(api.coverTrees))
      for (const t of out)
        if (!t.skip && !t.scrub)
          api.coverTrees.push({ x: t.x, y: t.y, z: t.z, height: t.height, species: t.species, hero: false });
  }
  if (__v) __v.publish(publish, api, trees, E, out);
  else publish(api, trees, E);
  if (!__v?.hit) {
    stats.ms = Math.round(performance.now() - t0);
    const far = trees.reduce((a, t) => a + (t.skip ? 1 : 0), 0);
    api.stats = { ...api.stats, total: trees.length, near: trees.length - far, far, valley: stats };
  }
  return Q;
}

export const __bgClaimed = (ctx) => {
  try {
    return !!HELD.get(keyOf(ctx))?.claimed;
  } catch {
    return false;
  }
};
