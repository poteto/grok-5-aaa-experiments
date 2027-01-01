import { Bed, SPECIES, rng, noise, clamp, mix, ss, norm, TAU } from './grow.js';
import { chapel2, shoreClumps } from './place2.js';
import { LOD, PICK, Recorder } from './lod.js';

export const V2 = { chapel: true, shore: true };
const on = (k) => globalThis.__herbsV2?.[k] ?? V2[k];

function tools(ctx, S, field) {
  const env = S.herbEnv || {};
  const G = env.ground || ctx.get('grass')?.ground;
  const ground = field ? field.height : (x, z) => S.ground(x, z);
  const C = {};
  const cover = (x, z) => (G?.coverAt ? G.coverAt(x, z, C) : ctx.terrain.cover(x, z, C)) || C;
  const sward = (x, z, d = 0.35) => {
    const s = env.swardAt?.(x, z);
    return s && s.h > 0 ? mix(d, clamp(s.h * 1.6 + 0.1, 0.15, 0.7), 0.6) : d;
  };
  const groups = [];
  const others = S.zones.filter((q) => !q.herbsOwn && (q.grass !== undefined || q.grassCap !== undefined));
  const bare = (x, z) => {
    for (const q of others) {
      if (q.grass === undefined || x < q.box[0] || z < q.box[1] || x > q.box[2] || z > q.box[3]) continue;
      const w = q.w(x, z);
      if (w > 0 && 1 + (q.grass - 1) * w < 0.6) return true;
    }
    return false;
  };
  const blocked = (x, z) => {
    for (const q of others) {
      if (x < q.box[0] || z < q.box[1] || x > q.box[2] || z > q.box[3]) continue;
      const w = q.w(x, z);
      if (w <= 0) continue;
      if (q.grass !== undefined && 1 + (q.grass - 1) * w < 0.6) return true;
      if (q.grassCap !== undefined && q.grassCap + (1 - w) * 1.2 < 0.1) return true;
    }
    return false;
  };
  const shrubs = [];
  try {
    for (const g of ctx.get('set-shrubs')?.stats?.().groups || []) {
      const w = g[g.length - 1];
      if (Array.isArray(w) && w.length >= 2 && /^chapel/.test(g[0])) {
        const [x, z] = S.shots.chapel.xzAt(w[0], w[1]);
        shrubs.push([x, z, /Low/.test(g[0]) ? 1.3 : 0.8]);
      }
    }
  } catch (e) {}
  const free = (x, z) =>
    !blocked(x, z) &&
    !blocked(x + 0.35, z) &&
    !blocked(x - 0.35, z) &&
    !blocked(x, z + 0.35) &&
    !blocked(x, z - 0.35) &&
    !shrubs.some((s) => Math.hypot(s[0] - x, s[1] - z) < s[2]);
  const veiled = (x, z, o) => {
    const [u, , d] = o.project([x, ground(x, z), z]);
    return shrubs.some((s) => {
      const [su, , sd] = o.project([s[0], ground(s[0], s[1]), s[1]]);
      return sd < d - 0.5 && d - sd < 8 && Math.abs(su - u) < (s[2] * 1.1) / sd;
    });
  };
  const kit = (name, seed, lod) => {
    const o = S.shots[name],
      B = new Bed(seed, lod),
      R = B.R,
      cam = o.cam.position;
    const grp = { name, B, shot: o };
    groups.push(grp);
    const K = {
      o,
      B,
      R,
      grp,
      at: (u, d) => o.xzAt(u, d),
      off: ([x, z], r, f) => [x + o.right[0] * r + o.fwd[0] * f, z + o.right[1] * r + o.fwd[1] * f],
      face: ([x, z]) => norm([cam[0] - x, 0, cam[2] - z]),
      put(sp, [x, z], H, opt = {}) {
        if (!opt.force && !free(x, z)) return false;
        if (K.limit && !K.limit(x, z, H)) return false;
        if (K.fit) H = K.fit(x, z, H);
        const y = ground(x, z),
          sw = opt.sward ?? sward(x, z);
        if (K.rec && PICK[sp]) K.rec.start(sp, [x, y - 0.02, z], H);
        SPECIES[sp](B, [x, y - 0.02, z], H, { sward: sw, face: K.face([x, z]), ...opt });
        if (K.rec) K.rec.stop();
        return true;
      },
      drift(sp, c, spine, n, H, opt = {}) {
        const w = opt.w ?? 0.4,
          knots = opt.knots || [[0.3, 1, 0.25]];
        let got = 0;
        for (let i = 0; i < n * 6 && got < n; i++) {
          const t = R();
          let v = opt.base ?? 0.25;
          for (const [kt, kv, kw] of knots) v = Math.max(v, kv * Math.exp(-(((t - kt) / kw) ** 2)));
          if (R() > v) continue;
          const f = t * (spine.length - 1),
            j = Math.min(spine.length - 2, Math.floor(f)),
            u = f - j;
          const a = spine[j],
            b = spine[j + 1],
            dx = b[0] - a[0],
            dy = b[1] - a[1],
            l = Math.hypot(dx, dy) || 1;
          const off = R.g(w * (0.5 + 0.7 * v)) * (R() < 0.1 ? 2 : 1);
          const q = K.off(
            c,
            mix(a[0], b[0], u) - (dy / l) * off + R.g(0.05),
            mix(a[1], b[1], u) + (dx / l) * off + R.g(0.05),
          );
          const sw = opt.sward ?? sward(q[0], q[1]);
          let h = mix(H[0], H[1], clamp(v * R.r(opt.hv ?? 0.55, 1.15)));
          if (opt.clear !== undefined) h = Math.max(h, Math.min(sw + opt.clear * R.r(0.6, 1.4), H[1] * 1.25));
          const ex = typeof opt.o === 'function' ? opt.o(v, R) : opt.o || {};
          let sp2 = {};
          if (opt.splay) {
            const core = K.off(c, opt.core?.[0] ?? 0, opt.core?.[1] ?? 0),
              dx = q[0] - core[0],
              dz = q[1] - core[1],
              dl = Math.hypot(dx, dz);
            sp2 = { az: Math.atan2(dz, dx) + R.g(0.6), lean: (0.05 + opt.splay * clamp(dl / 1.2)) * R.r(0.5, 1.4) };
          }
          if (K.put(sp, q, h, { sward: sw, ...sp2, ...ex })) got++;
        }
        return got;
      },
    };
    return K;
  };
  return { kit, groups, ground, cover, sward, G, free, blocked, bare, veiled, shrubs };
}

export function compose(ctx, S) {
  const T = tools(ctx, S);
  const { kit, groups, G, ground, bare, free, veiled } = T;
  const wind = ctx.wind?.dir || [0.8, -0.6],
    waz = Math.atan2(wind[1], wind[0]);
  let done = false;
  if (on('chapel')) {
    const n0 = groups.length;
    try {
      chapel2(ctx, S, T);
      done = true;
    } catch (e) {
      groups.length = n0;
      ctx.warn?.('herbs v2: ' + e.message);
    }
  }
  if (!done) {
    const K = kit('chapel', 11, 0.9),
      o = K.o,
      R = K.R,
      Y0 = G?.chapel;
    K.B.dry = 0.3;
    const rust = [0.22, 0.085, 0.04];
    let door = null;
    if (Y0) {
      const q = [-1, 1].map((k) => {
        const [x, z] = Y0.toWorld(k * 0.9, Y0.porch.front);
        return o.project([x, ground(x, z), z])[0];
      });
      door = [Math.min(...q) - 0.025, Math.max(...q) + 0.03];
    }
    const clear = (x, z) => {
      const u = o.project([x, ground(x, z), z])[0];
      return u < 0.985 && (!door || u < door[0] || u > door[1]);
    };
    K.limit = clear;
    const edge = [],
      [cx0, , cz0] = o.cam.position;
    const spot = (x, z, u, d) => ({ x, z, a: Math.atan2(z - cz0, x - cx0), u, d });
    for (let u = 0.06; u < 0.98; u += 0.02) {
      let last = -1,
        run = 0;
      for (let d = 5; d < 16; d += 0.1) {
        const [x, z] = o.xzAt(u, d);
        if (bare(x, z)) {
          run += 0.1;
          last = d;
        } else if (last > 0 && d - last > 1.2) break;
      }
      if (last < 0 || run < 0.8 || last > 15.5) continue;
      for (let d = last + 0.5; d < last + 2; d += 0.15) {
        const [x, z] = o.xzAt(u, d);
        if (free(x, z) && clear(x, z) && !veiled(x, z, o)) {
          edge.push(spot(x, z, u, d));
          break;
        }
      }
    }
    const used = [];
    const apart = (e, gap) => used.every((q) => Math.hypot(q.x - e.x, q.z - e.z) > gap);
    const pickEdge = (u, gap = 2.5, back = 0, tol = 0.08) => {
      let b = null,
        bd = tol;
      for (const e of edge) {
        const d = Math.abs(e.u - u);
        if (d < bd && apart(e, gap)) {
          bd = d;
          b = e;
        }
      }
      if (!b) return null;
      if (back) {
        const [x, z] = o.xzAt(b.u, b.d + back);
        if (free(x, z)) b = spot(x, z, b.u, b.d + back);
      }
      used.push(b);
      return b;
    };
    const near = (u, d, gap = 2.5) => {
      let b = null,
        bd = 1e9;
      for (let du = -0.1; du <= 0.1; du += 0.02)
        for (let dd = -3; dd <= 3; dd += 0.5) {
          const k = Math.abs(du) * 30 + Math.abs(dd);
          if (k >= bd) continue;
          const [x, z] = o.xzAt(u + du, d + dd);
          if (!free(x, z) || !clear(x, z) || veiled(x, z, o) || !free(x + 0.3, z + 0.3) || !free(x - 0.3, z - 0.3))
            continue;
          const e = spot(x, z, u + du, d + dd);
          if (apart(e, gap)) {
            bd = k;
            b = e;
          }
        }
      if (b) used.push(b);
      return b;
    };
    const knot = (sp, e, n, H, spread, opt = {}, tail = 0) => {
      if (!e) return;
      const ca = Math.cos(e.a),
        sa = Math.sin(e.a),
        cx = e.x + ca * spread * 0.6,
        cz = e.z + sa * spread * 0.6;
      for (let i = 0, got = 0; i < n * 6 && got < n; i++) {
        const t = R() < 0.75 ? 0 : R(),
          r = spread * (1 - 0.5 * t);
        const [gx, gz] = R.disc(r * 1.3),
          dx = gx + ca * t * spread * 2.2 - sa * t * tail,
          dz = gz + sa * t * spread * 2.2 + ca * t * tail;
        const f = clamp(1 - Math.hypot(dx, dz) / (spread * 2.2));
        if (
          K.put(sp, [cx + dx, cz + dz], mix(H[0], H[1], clamp(f * 0.8 + R() * 0.4)), {
            sward: 0.2,
            az: Math.atan2(dz, dx) + R.g(0.7),
            lean: R.r(0.03, 0.12) + 0.16 * (1 - f),
            ...opt,
          })
        )
          got++;
      }
    };
    const sor = { col: rust, k: 1.3 },
      sor2 = { col: rust, k: 1.8 };
    const e1 = pickEdge(0.91, 2.5, 1.2, 0.1) || near(0.91, 11),
      e2 = near(0.27, 18);
    knot('sorrel', e1, 12, [0.42, 0.8], 0.22, sor, 0.3);
    knot('sorrel', e2, 10, [0.55, 0.95], 0.3, sor2, -0.6);
    const beside = (e, r, f) => {
      if (!e) return null;
      const [x, z] = K.off([e.x, e.z], r, f);
      return spot(x, z, e.u, e.d);
    };
    knot('goldenrod', beside(e1, -0.4, 0.5), 4, [0.5, 0.72], 0.14, { k: 1.4 });
    knot('goldenrod', beside(e2, -0.75, -0.3), 5, [0.6, 0.85], 0.2, { k: 1.9 });
    for (const u of [0.86, 0.28]) {
      const e = pickEdge(u, 0.5, 0, 0.1);
      if (e)
        K.put('stonecrop', [e.x, e.z], 0.08, {
          cr: 0.2,
          ground,
          stretch: 1.8,
          ang: e.a + Math.PI / 2,
          n: 80,
          bloom: 0.7,
        });
    }
    const F = kit('chapel', 12, 0.6);
    F.B.dry = 0.3;
    F.drift(
      'sorrel',
      F.at(0.36, 25),
      [
        [-0.8, 0],
        [0.8, 0.6],
      ],
      8,
      [0.6, 0.9],
      { w: 0.4, o: { col: rust, k: 1.8 } },
    );
    const Y = G?.chapel;
    if (Y) {
      const Wd = kit('chapel', 13, 0.6),
        R2 = Wd.R,
        hw = Y.halfW,
        hd = Y.halfD,
        pw = Y.porch.halfW,
        pz = Y.porch.front;
      Wd.grp.light = { kSky: 0.25, kSun: 0.5 };
      const eyes = [Wd.o.from, Wd.o.cam, Wd.o.to].filter(Boolean).map((w) => Y.toLocal(w.position[0], w.position[2]));
      const inWall = (x, z) =>
        (Math.abs(x) < hw - 0.2 && Math.abs(z) < hd - 0.2) || (Math.abs(x) < pw - 0.2 && z > hd - 0.3 && z < pz - 0.2);
      const hidden = (x, z) =>
        eyes.every(([ex, ez]) => {
          const L = Math.hypot(ex - x, ez - z),
            n = Math.ceil(Math.min(L, 14) / 0.3);
          for (let i = 1; i <= n; i++) {
            const t = (i * 0.3) / L;
            if (inWall(mix(x, ex, t), mix(z, ez, t))) return true;
          }
          return false;
        });
      const leaf = [0.1, 0.175, 0.04];
      const box = (x, z, x0, x1, z0, z1) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));
      const wall = (x, z) => Math.min(box(x, z, -hw, hw, -hd, hd), box(x, z, -pw, pw, hd, pz));
      const steps = (x, z) => box(x, z, -0.9, 0.9, pz, pz + 1.4);
      const patches = [];
      for (const sx of [-1, 1]) {
        const set =
          sx < 0
            ? [
                [pw + 0.6, hd + 0.6, 0.9, 0.8, 0.44],
                [pw + 1.7, hd + 1.5, 0.65, 0.5, 0.38],
                [pw + 2.6, hd + 2.9, 0.8, 0.55, 0.36],
                [pw + 3.5, hd + 2.4, 0.45, 0.4, 0.3],
                [pw + 0.3, hd + 2.4, 0.4, 0.45, 0.32],
                [pw + 0.6, pz + 0.2, 0.6, 0.45, 0.32],
                [pw + 1.4, pz + 0.6, 0.4, 0.3, 0.26],
                [hw + 0.7, hd + 0.1, 0.5, 0.6, 0.34],
                [hw + 0.5, hd - 2.0, 0.55, 0.8, 0.34],
                [hw + 0.5, -0.4, 0.5, 0.5, 0.3],
                [hw + 0.5, -2.8, 0.55, 0.7, 0.32],
              ]
            : [
                [pw + 0.7, hd + 0.7, 0.9, 0.8, 0.42],
                [hw + 0.3, hd + 1.2, 0.7, 0.6, 0.38],
                [pw + 0.6, pz - 0.8, 0.6, 0.7, 0.4],
                [pw + 1.2, pz + 0.7, 0.6, 0.45, 0.34],
                [hw + 0.5, hd - 1.2, 0.55, 0.9, 0.34],
                [hw + 0.5, 0.5, 0.5, 0.8, 0.32],
                [hw + 0.5, -2.4, 0.5, 0.8, 0.32],
              ];
        for (const [mx, mz, rx, rz, mh] of set)
          patches.push([
            sx * (mx + R2.g(0.1)),
            mz + R2.g(0.15),
            rx * R2.r(0.9, 1.15),
            rz * R2.r(0.9, 1.15),
            mh * R2.r(0.9, 1.1),
            R2.g(0.5),
          ]);
      }
      const st = 0.17;
      for (let lx = -hw - 2.2; lx < hw + 1.8; lx += st)
        for (let lz = -hd; lz < pz + 1.8; lz += st) {
          const x = lx + R2.g(0.06),
            z = lz + R2.g(0.06),
            d = wall(x, z);
          if (d < 0.1 || steps(x, z) < 0.3 || (Math.abs(x) < pw - 0.2 && z > pz)) continue;
          const nz = noise(x * 1.6 + 3, z * 1.6, 21) * 0.65 + noise(x * 4, z * 4, 22) * 0.35;
          let f = 0,
            mh = 0.3;
          for (const [mx, mz, rx, rz, ph, rot] of patches) {
            const dx = x - mx,
              dz = z - mz;
            if (Math.abs(dx) > 2.2 || Math.abs(dz) > 2.2) continue;
            const c = Math.cos(rot),
              s = Math.sin(rot),
              q = 1 - Math.hypot((dx * c - dz * s) / rx, (dx * s + dz * c) / rz) + (nz - 0.5) * 0.9;
            if (q > f) {
              f = q;
              mh = ph;
            }
          }
          if (f <= 0.08 || R2() > 0.3 + f * 2.5) continue;
          const p = Y.toWorld(x, z);
          if (bare(p[0], p[1]) || !Wd.o.sees([p[0], ground(p[0], p[1]), p[1]], 0.5) || hidden(x, z)) continue;
          const k = Math.sqrt(clamp(f * 1.4));
          const h = (0.2 + (mh - 0.2) * k + 0.05 * Math.exp(-d * 2)) * (0.8 + 0.45 * nz) * R2.r(0.9, 1.1);
          Wd.put('elderTuft', p, h, {
            force: true,
            sward: 0.08,
            n: Math.round(mix(4, 7, k)),
            cr: 0.14,
            L: 0.14,
            leaf,
            fine: true,
          });
        }
    }
  }
  {
    const K = kit('meadow', 21, 1),
      A = S.anchors.meadowFlowers,
      c = K.off([A.x, A.z], 0.15, -0.2);
    K.B.dry = 0.2;
    const ceil = (x, z, H) => {
      const y = ground(x, z),
        [u, v] = K.o.project([x, y + H + 0.08, z]);
      if (u < 0.46 || u > 0.8 || v > 0.53) return H;
      const v0 = K.o.project([x, y, z])[1],
        v1 = K.o.project([x, y + 1, z])[1];
      return Math.max(0.3, (v0 - 0.53) / (v0 - v1) - 0.08);
    };
    K.fit = ceil;
    if (LOD && ctx.options?.herbsLod !== false) K.rec = new Recorder(K.B);
    const spine = [
      [0.8, -0.9],
      [0.3, -0.2],
      [-0.1, 0.5],
      [-0.3, 1.4],
      [-0.8, 2.3],
      [-1.1, 3.3],
    ];
    const lean = (R, k = 1) => ({ az: waz + R.g(1.3), lean: R.r(0.05, 0.38) * k, arc: R() < 0.5 ? R.r(0.5, 1.5) : 0 });
    K.drift('chervil', c, spine, 19, [0.75, 1.3], {
      w: 0.36,
      hv: 0.35,
      knots: [
        [0.25, 1, 0.14],
        [0.55, 0.6, 0.08],
      ],
      base: 0.08,
      o: (v, R) => ({
        ...lean(R, 0.85),
        nb: v > 0.6 ? R.i(4, 6) : R.i(2, 3),
        nl: 2,
        ur: R.r(0.06, 0.08),
        dome: R.r(0.2, 0.45),
      }),
    });
    K.put('chervil', K.off(c, 0.3, 0.0), 1.38, { nb: 6, ur: 0.078, lean: 0.12, nl: 2, st: 'open' });
    K.put('chervil', K.off(c, 0.0, 0.45), 1.22, { nb: 5, ur: 0.074, lean: 0.18, az: waz, nl: 2, st: 'open' });
    for (const [r, f, h] of [
      [-1.0, 0.2, 0.85],
      [-1.6, 1.2, 0.95],
      [0.6, 1.6, 1.0],
      [-0.3, -1.0, 0.75],
    ])
      K.put('chervil', K.off(c, r, f), h, { ...lean(K.R, 1.2), nb: 2, nl: 2, ur: 0.058 });
    K.drift(
      'daisy',
      c,
      [
        [-0.9, -0.6],
        [-0.3, -0.1],
        [0.2, 0.9],
        [-0.2, 2.0],
      ],
      13,
      [0.6, 0.95],
      { w: 0.4, hv: 0.3, knots: [[0.3, 1, 0.2]], base: 0.2, o: (v, R) => lean(R, 0.9) },
    );
    K.drift(
      'clover',
      c,
      [
        [-0.6, -0.8],
        [0.2, -0.6],
      ],
      3,
      [0.55, 0.7],
      { w: 0.3 },
    );
    K.drift(
      'vetch',
      c,
      [
        [0.0, 0.3],
        [0.6, 0.0],
      ],
      3,
      [0.7, 0.9],
      { w: 0.25 },
    );
    K.drift('culm', c, spine, 28, [0.8, 1.35], {
      w: 0.6,
      base: 0.5,
      knots: [[0.3, 1, 0.3]],
      o: (v, R) => ({ ...lean(R), ripe: R.r(0.3, 0.9) }),
    });
    K.drift('tuft', c, spine, 14, [0.4, 0.65], {
      w: 0.45,
      base: 0.6,
      o: { n: 30, dry: 0.3, culms: 2, sward: 0.35, spread: 0.1, col: [0.09, 0.13, 0.035] },
    });
    K.put('deadstalk', K.off(c, 0.7, 0.8), 1.3, { lean: 0.2 });
    K.put('deadstalk', K.off(c, -0.8, 1.8), 1.1, { lean: 0.25 });
    if (K.rec) {
      const merit = (q) => {
        const [u, , d] = K.o.project([q.p[0], q.p[1] + q.H, q.p[2]]);
        const c0 = q.clusters[0],
          dull =
            q.sp === 'chervil' ? c0?.info.st !== 'open' : (c0?.items.find((i) => i.k === 'leaf')?.col[0] ?? 1) < 0.55;
        return u > 0.98 || q.root < 0 ? 1e9 : d - 2.5 * q.H + (dull ? 3 : 0);
      };
      K.rec.plants = Object.keys(PICK).flatMap((sp) =>
        K.rec.plants
          .filter((q) => q.sp === sp && merit(q) < 1e9)
          .sort((a, b) => merit(a) - merit(b))
          .slice(0, PICK[sp]),
      );
      K.grp.rec = K.rec;
    }
    const F = kit('meadow', 22, 0.6);
    F.B.dry = 0.25;
    F.fit = ceil;
    F.drift(
      'chervil',
      F.at(0.86, 12.5),
      [
        [0.6, -0.8],
        [0, 0],
        [-0.8, 1.2],
      ],
      7,
      [0.8, 1.1],
      { w: 0.4, o: { nb: 3 } },
    );
    F.drift(
      'daisy',
      F.at(0.58, 11.5),
      [
        [0.8, -0.6],
        [0, 0],
        [-0.8, 0.8],
      ],
      12,
      [0.65, 0.85],
      { w: 0.4, knots: [[0.5, 1, 0.3]] },
    );
    F.drift(
      'yarrow',
      F.at(0.42, 16),
      [
        [-1.2, 0],
        [1.2, 0.5],
      ],
      9,
      [0.65, 0.85],
      { w: 0.4 },
    );
  }
  return groups;
}

export function composeShore(ctx, S, field, seams) {
  seams ||= S.herbSeams;
  const { kit, groups, ground, cover } = tools(ctx, S, seams ? null : field);
  const K = kit('shore', 31, 0.8),
    A = S.anchors.shoreTufts,
    J = S.anchors.shoreJuniper,
    o = K.o,
    R = K.R;
  K.grp.light = { kSun: 0.9, kSky: 0.8 };
  const cell = 0.15,
    half = 5.5,
    n = Math.round((2 * half) / cell);
  const [f0, s0] = o.local(A.x, A.z);
  const W2 = (i, j) => o.xz(f0 + 1.2 + (j - n / 2) * cell, s0 + (i - n / 2) * cell);
  const Hh = new Float32Array(n * n),
    V = new Float32Array(n * n),
    ok = new Uint8Array(n * n),
    sm = [0, 0, 0, 0];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [x, z] = W2(i, j);
      Hh[j * n + i] = ground(x, z);
    }
  const P = o.cam.position;
  const visible = (x, y, z) => {
    for (let s = 0.6; s < 0.985; s += 0.012) {
      if (ground(mix(P[0], x, s), mix(P[2], z, s)) > mix(P[1], y + 0.15, s)) return false;
    }
    return true;
  };
  for (let j = 4; j < n - 4; j++)
    for (let i = 4; i < n - 4; i++) {
      const k = j * n + i,
        y = Hh[k],
        [x, z] = W2(i, j);
      if (y < 0.55) continue;
      const [u, v] = o.project([x, y, z]);
      if (u < 0.7 || u > 1.04 || v > 0.98 || v < 0.64) continue;
      if (J && Math.hypot(x - J.x, z - J.z) < 2.2) continue;
      let m = 0,
        g = -1;
      for (const [di, dj] of [
        [3, 0],
        [0, 3],
        [2, 2],
        [2, -2],
      ]) {
        const a = Hh[k + di + dj * n] - y,
          b = Hh[k - di - dj * n] - y;
        m += (a + b) / 8;
        g = Math.max(g, Math.min(a, b));
      }
      let val = clamp(g * 8, 0, 1) * 0.6 + clamp(m * 6, 0, 1) * 0.4;
      if (seams) {
        seams.at(x, z, sm);
        const gr = cover(x, z).grass || 0;
        val = Math.max(sm[2], sm[1] * 0.6, gr * 0.45) * 0.8 + 0.6 * val;
      }
      V[k] = val;
      ok[k] = 1;
    }
  const Bv = new Float32Array(n * n);
  for (let j = 4; j < n - 4; j++)
    for (let i = 4; i < n - 4; i++) {
      const k = j * n + i;
      if (!ok[k]) continue;
      let s = 0;
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) s += V[k + a + b * n];
      Bv[k] = 0.5 * V[k] + ((0.5 * s) / 25) * 1.6;
    }
  const taken = new Uint8Array(n * n);
  const grow = (maxCells, avoid) => {
    let seed = -1,
      bs = 0;
    for (let j = 4; j < n - 4; j++)
      for (let i = 4; i < n - 4; i++) {
        const k = j * n + i;
        if (!ok[k] || taken[k]) continue;
        const [x, z] = W2(i, j),
          u = o.project([x, Hh[k], z])[0];
        if (u > 0.93) continue;
        if (avoid && Math.hypot(x - avoid[0], z - avoid[1]) < 2.2) continue;
        const sc = Bv[k] - 0.12 * Math.hypot(x - A.x, z - A.z) - 2 * Math.max(0, u - 0.88);
        if (sc > bs && visible(x, Hh[k], z)) {
          bs = sc;
          seed = k;
        }
      }
    if (seed < 0) return null;
    const si = seed % n,
      sj = (seed / n) | 0,
      cells = [],
      front = new Set([seed]),
      dist = new Map([[seed, 0]]);
    while (front.size && cells.length < maxCells) {
      let bk = -1,
        bv = -1e9;
      for (const k of front) {
        const d = dist.get(k),
          v = Bv[k] * 1.5 - d * 0.012 + 0.1 * noise((k % n) * 0.3, ((k / n) | 0) * 0.3, 7);
        if (v > bv) {
          bv = v;
          bk = k;
        }
      }
      front.delete(bk);
      if (bv < 0.12 && cells.length > maxCells * 0.6) break;
      taken[bk] = 1;
      cells.push(bk);
      for (const q of [bk - 1, bk + 1, bk - n, bk + n, bk - n - 1, bk + n + 1, bk - n + 1, bk + n - 1]) {
        if (!ok[q] || taken[q] || front.has(q) || Math.abs(Hh[q] - Hh[bk]) > 0.25) continue;
        dist.set(q, dist.get(bk) + 1);
        front.add(q);
      }
    }
    return { cells, dist, c: W2(si, sj) };
  };
  const cols = [grow(230)].filter(Boolean);
  if (cols[0]) {
    const c2 = grow(50, cols[0].c);
    if (c2) cols.push(c2);
  }
  if (cols[0]) {
    let k = cols[0].cells.reduce((a, b) => (b < a ? b : a));
    const run = [],
      dist = new Map();
    for (let s = 0; s < 16; s++) {
      let bk = -1,
        bv = -1e9;
      for (let di = -2; di <= 2; di++) {
        const q = k - n + di;
        if (q < n * 5 || !ok[q]) continue;
        const v = Bv[q] - 0.5 * (Hh[q] - Hh[k]) - Math.abs(di) * 0.05;
        if (v > bv) {
          bv = v;
          bk = q;
        }
      }
      if (bk < 0) break;
      k = bk;
      for (let di = -(s < 8 ? 1 : 0); di <= (s < 8 ? 1 : 0); di++)
        if (!taken[k + di] && ok[k + di]) {
          taken[k + di] = 1;
          run.push(k + di);
          dist.set(k + di, s + 4);
        }
    }
    if (run.length > 6) cols.push({ cells: run, dist, c: W2(run[0] % n, (run[0] / n) | 0), run: true });
  }
  K.B.picked = cols.map((c) => ({ x: c.c[0], z: c.c[1], n: c.cells.length }));
  let v2 = on('shore'),
    clumps = [];
  if (v2) {
    const n0 = groups.length;
    try {
      const C = kit('shore', 51, 0.8);
      C.grp.light = { kSun: 0.9, kSky: 0.8 };
      clumps = shoreClumps(C, cols, W2, n, ground, Hh);
      K.B.clumps = clumps;
    } catch (e) {
      groups.length = n0;
      v2 = false;
      ctx.warn?.('herbs v2: ' + e.message);
    }
  }
  cols.forEach((col, ci) => {
    const inC = new Set(col.cells),
      maxD = Math.max(1, ...col.cells.map((k) => col.dist.get(k)));
    const inner = (k) => {
      let s = 0;
      for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if (inC.has(k + a + b * n)) s++;
      return s / 25;
    };
    const put = (sp, p, H, x) => K.put(sp, p, H, { force: true, ...x });
    const knots = [];
    const order = col.cells.map((k) => [k, inner(k) + R() * 0.5]).sort((a, b) => b[1] - a[1]);
    for (const [k] of order) {
      const p = W2(k % n, (k / n) | 0);
      if (knots.every((q) => Math.hypot(q.p[0] - p[0], q.p[1] - p[1]) > 0.9))
        knots.push({
          p,
          sp: ['chives', 'chives', 'thrift', 'chives', 'stonecrop', 'thrift'][(knots.length + ci * 2) % 6],
        });
      if (knots.length >= (ci ? 2 : 6)) break;
    }
    for (const k of col.cells) {
      const [x, z] = W2((k % n) + R.g(0.4), ((k / n) | 0) + R.g(0.4)),
        p = [x, z];
      const e = inner(k),
        t = col.dist.get(k) / maxD,
        vig = clamp(e * 1.1 * (1 - 0.45 * t) + 0.3 * (noise(x * 1.5, z * 1.5, 5) - 0.5));
      if (R() < 0.75) put('moss', p, 0.05, { cr: 0.13, ground, n: 26 });
      if (v2) {
        let near = 9;
        for (const m of clumps) near = Math.min(near, Math.hypot(m.x - x, m.z - z) - m.cr);
        if (near < 0.05) continue;
        const low = clamp(near / 0.8);
        if (R() < 0.3 + 0.6 * vig)
          put('tuft', p, mix(0.2, 0.58, vig) * mix(0.6, 1, low) * R.r(0.8, 1.2), {
            n: Math.round(mix(16, 50, vig)),
            dry: mix(0.45, 0.2, vig) + R.g(0.1),
            spread: 0.09,
            culms: R() < vig * 0.7 * low ? 3 : 0,
            w: 0.0055,
            sward: 0.15,
            col: [0.08, 0.135, 0.04],
          });
        if (e < 0.6 && R() < 0.1) put('stonecrop', p, 0.07, { cr: 0.14, ground, n: 50, bloom: 0.4 });
        continue;
      }
      if (R() < 0.3 + 0.6 * vig)
        put('tuft', p, mix(0.2, 0.62, vig) * R.r(0.8, 1.2), {
          n: Math.round(mix(16, 50, vig)),
          dry: mix(0.45, 0.2, vig) + R.g(0.1),
          spread: 0.09,
          culms: R() < vig * 0.8 ? 3 : 0,
          w: 0.0055,
          sward: 0.15,
          col: [0.08, 0.135, 0.04],
        });
      let kn = null,
        kd = 9;
      for (const q of knots) {
        const d = Math.hypot(q.p[0] - x, q.p[1] - z);
        if (d < kd) {
          kd = d;
          kn = q;
        }
      }
      if (kn && kd < 0.5 && R() < 0.6 * (1 - kd / 0.55) + 0.06) {
        const s = (ci ? 1.0 : 1.3) * mix(1.1, 0.75, kd / 0.55);
        if (kn.sp === 'chives') put('chives', p, 0.45 * s, { cr: 0.1, nh: Math.round(7 * s), n: 26, sward: 0.15 });
        else if (kn.sp === 'thrift') put('thrift', p, 0.27 * s, { cr: 0.15 * s, nh: Math.round(9 * s) });
        else put('stonecrop', p, 0.08, { cr: 0.16, ground, n: 70, bloom: 0.7 });
      } else if (e < 0.6 && R() < 0.08) put('stonecrop', p, 0.07, { cr: 0.14, ground, n: 50, bloom: 0.4 });
    }
  });
  return groups;
}
