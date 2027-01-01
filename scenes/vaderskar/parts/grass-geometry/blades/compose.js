import { clamp, sat, ss, mix, fbm, ih } from './noise.js';
import { TYPES, TY } from './swardfmt.js';

const q8 = (v) => (sat(v) * 255 + 0.5) | 0;
const TAU = 6.283185307;

const SD = [0, 0];
function spineDist(P, x, z) {
  let best = -1e9,
    rad = 1;
  for (let i = 0; i < P.length; i++) {
    const a = P[i],
      b = P[Math.min(i + 1, P.length - 1)],
      ex = b[0] - a[0],
      ez = b[1] - a[1];
    const t = sat(((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1));
    const r = a[2] + (b[2] - a[2]) * t,
      qx = x - a[0] - ex * t,
      qz = z - a[1] - ez * t,
      room = r - best + 1e-6;
    if (Math.abs(qx) > room || Math.abs(qz) > room) continue;
    const e = r - Math.hypot(qx, qz);
    if (e > best) {
      best = e;
      rad = r;
    }
  }
  SD[0] = best;
  SD[1] = rad;
  return SD;
}

export const CLUMP_G = 1.05;

export const TUNE = { clump: 1.2, lean: 1.2, vary: 1, sweep: 1 };
export function makeClumps(seed, waz) {
  const cache = new Map();
  const get = (i, j) => {
    const key = (i + 4096) * 8192 + j + 4096;
    let c = cache.get(key);
    if (c) return c;
    const h = (n) => ih(i, j, seed + n * 13);
    const big = h(3),
      r = 0.5 + 0.6 * big * big + 0.15 * h(4);
    const habit = h(5),
      up = habit < 0.3 ? 0.75 + 0.25 * h(6) : habit < 0.75 ? 0.1 * h(6) : 0.3 + 0.2 * h(6);
    const splay = habit >= 0.75 ? 0.35 : 0.12;
    const own = h(7) * TAU,
      bias = 0.15;
    const az = Math.atan2(Math.sin(own) + Math.sin(waz) * bias, Math.cos(own) + Math.cos(waz) * bias);
    const rot = h(8) * TAU;
    c = {
      x: (i + 0.05 + 0.9 * h(1)) * CLUMP_G,
      z: (j + 0.05 + 0.9 * h(2)) * CLUMP_G,
      r,
      el: 1 + 0.7 * h(9),
      ca: Math.cos(rot),
      sa: Math.sin(rot),
      h: (0.8 + 0.45 * h(10)) * (up > 0.6 ? 1.08 : 1),
      up,
      splay,
      az,
      lean: up > 0.6 ? 0.1 * h(11) : habit < 0.75 ? 0.3 + 0.45 * h(11) : 0.2 * h(11),
      dry: (h(12) - 0.5) * 2,
      tone: (h(13) - 0.5) * 2,
      stiff: 0.6 + 0.8 * h(14),
      id: h(15),
      on: h(16) < 0.95,
    };
    c.lx = Math.cos(az) * c.lean;
    c.lz = Math.sin(az) * c.lean;
    cache.set(key, c);
    return c;
  };
  const near = [];
  let ni = NaN,
    nj = NaN;
  const at = (x0, z0, o = {}) => {
    const x = x0 + 0.4 * fbm(x0 / 1.6, z0 / 1.6, 1, seed + 1),
      z = z0 + 0.4 * fbm(x0 / 1.6 + 9, z0 / 1.6, 1, seed + 2);
    const i0 = Math.floor(x / CLUMP_G),
      j0 = Math.floor(z / CLUMP_G);
    let top = 0,
      sum = 0,
      ws = 0,
      lx = 0,
      lz = 0,
      up = 0,
      dry = 0,
      tone = 0,
      stiff = 0,
      best = 0,
      bc = null;
    if (i0 !== ni || j0 !== nj) {
      ni = i0;
      nj = j0;
      near.length = 0;
      for (let j = j0 - 2; j <= j0 + 2; j++)
        for (let i = i0 - 2; i <= i0 + 2; i++) {
          const c = get(i, j);
          if (c.on) near.push(c);
        }
    }
    for (let q = 0; q < near.length; q++) {
      const c = near[q];
      const dx = x - c.x,
        dz = z - c.z;
      if (Math.abs(dx) > 2.2 || Math.abs(dz) > 2.2) continue;
      const a = (dx * c.ca + dz * c.sa) / (c.r * c.el);
      if (a * a >= 1) continue;
      const b = (-dx * c.sa + dz * c.ca) / c.r,
        d2 = a * a + b * b;
      if (d2 >= 1) continue;
      const m = 1 - d2,
        v = c.h * m * (1.6 - 0.6 * m);
      sum += v * v * v;
      const w = v * v * v + 1e-4;
      ws += w;
      lx += (c.lx + (dx / c.r) * c.splay) * w;
      lz += (c.lz + (dz / c.r) * c.splay) * w;
      up += c.up * w;
      dry += c.dry * w;
      tone += c.tone * w;
      stiff += c.stiff * w;
      if (v > best) {
        best = v;
        bc = c;
      }
    }
    top = Math.cbrt(sum);
    const k = ss(0, 0.5, top),
      iw = ws > 0 ? 1 / ws : 0;
    o.h = top;
    o.lx = lx * iw * k;
    o.lz = lz * iw * k;
    o.up = mix(0.35, up * iw, k);
    o.dry = dry * iw * k;
    o.tone = tone * iw * k;
    o.stiff = mix(1, stiff * iw, k);
    o.c = bc;
    return o;
  };
  return { get, at };
}

function makeSight(sh, G, S, cover, slabs) {
  if (!cover) return null;
  const o = sh.o,
    cam = sh.cam,
    C = sh.C.sight || {};
  if (C.off) return null;
  const reach = C.reach ?? 26,
    back = C.back ?? 6,
    allow = C.allow ?? 0.1;
  const fl = Math.hypot(o.f[0], o.f[2]),
    fx = o.f[0] / fl,
    fz = o.f[2] / fl;
  const half = Math.atan(o.t * 1.78) + 0.25,
    NA = 220,
    DR = reach > 30 ? 0.3 : 0.2,
    D0 = 2,
    NR = Math.ceil((reach + 1 - D0) / DR);
  const lim = new Float32Array(NA * NR).fill(9),
    cv = {};
  const extra = (S.zones || []).filter((q) => q.grass !== undefined && q.grass < 0.5);
  let any = false;
  const B = new Uint8Array(NA * NR),
    Y = new Float32Array(NA * NR),
    T = new Float32Array(NA * NR);
  const dirOf = (a) => {
    const an = ((a / (NA - 1)) * 2 - 1) * half,
      ca = Math.cos(an),
      sa = Math.sin(an);
    return [fx * ca - fz * sa, fz * ca + fx * sa];
  };
  for (let a = 0; a < NA; a++) {
    const [dx, dz] = dirOf(a);
    for (let r = 0; r < NR; r++) {
      const d = D0 + r * DR,
        x = cam[0] + dx * d,
        z = cam[2] + dz * d,
        k = a * NR + r;
      Y[k] = T[k] = G.heightAt(x, z);
      if (Y[k] < 0.3) continue;
      let b = 0;
      for (const q of extra)
        if (x > q.box[0] && z > q.box[1] && x < q.box[2] && z < q.box[3] && q.w(x, z) > 0.5) {
          b = 1;
          break;
        }
      if (b) {
        const p = slabs && slabs.at(x, z);
        if (p) {
          T[k] = Math.max(Y[k], p.y);
          if (p.path) b = 2;
        }
      } else if (C.terrain && cover(x, z) < 0.5) {
        G.coverAt(x, z, cv);
        if (cv.built < 0.3) b = cv.path > 0.25 ? 2 : cv.rock > 0.3 ? 1 : 0;
      }
      if (b) {
        B[k] = b;
        any = true;
      }
    }
  }
  if (!any) return null;
  const nb = Math.round(back / DR);
  const fade = new Float64Array(nb + 1);
  for (let s = 1; s <= nb; s++) fade[s] = 1.2 * ss(back * 0.6, back, s * DR);
  const SP = new Int32Array(NR * (nb + 1)),
    DB = new Float64Array(NR * (nb + 1));
  for (let r = 0; r < NR; r++) {
    const d = D0 + r * DR;
    for (let s = 1; s <= nb; s++) {
      const db = d + s * DR;
      DB[r * (nb + 1) + s] = db;
      SP[r * (nb + 1) + s] = Math.max(1, Math.round(0.25 / ((db * 2 * half) / NA)));
    }
  }
  for (let a = 0; a < NA; a++) {
    const [dx, dz] = dirOf(a);
    for (let r = 0; r < NR; r++) {
      const k = a * NR + r,
        d = D0 + r * DR,
        tb = r * (nb + 1);
      let best = 9;
      for (let s = 1; s <= nb && r + s < NR; s++) {
        let q = k + s;
        if (!B[q]) {
          const sp = SP[tb + s];
          if (a >= sp && B[q - sp * NR]) q -= sp * NR;
          else if (a + sp < NA && B[q + sp * NR]) q += sp * NR;
          else continue;
        }
        const db = DB[tb + s];
        const al = (B[q] === 2 ? allow * 0.5 : allow) * (0.6 + db * 0.04);
        const v = cam[1] + ((T[q] + al - cam[1]) * d) / db - Y[k];
        const rel = v + fade[s];
        if (rel < best) best = rel;
        s += 1;
      }
      if (best < 9) {
        const x = cam[0] + dx * d,
          z = cam[2] + dz * d;
        const n = fbm(x / 0.9, z / 0.9, 2, 611) * 0.07 + fbm(x / 0.35, z / 0.35, 1, 612) * 0.04;
        lim[k] = Math.max(0.06, best + n + 0.02);
      }
    }
  }
  const g = (q) => Math.min(lim[q], 2);
  return (x, z) => {
    const ex = x - cam[0],
      ez = z - cam[2],
      d = Math.hypot(ex, ez),
      r = (d - D0) / DR;
    if (r < 0 || r >= NR - 1) return 9;
    const an = Math.atan2(-ex * fz + ez * fx, ex * fx + ez * fz),
      a = ((an / half) * 0.5 + 0.5) * (NA - 1);
    if (a < 0 || a >= NA - 1) return 9;
    const i = a | 0,
      j = r | 0,
      u = a - i,
      v = r - j,
      k = i * NR + j;
    const m = mix(mix(g(k), g(k + 1), v), mix(g(k + NR), g(k + NR + 1), v), u);
    return m > 1.9 ? 9 : m;
  };
}

export function makeComposition(S, table, G, wind, cover, slabs) {
  if (!S || !S.shots || !table) return null;
  const waz = Math.atan2(wind[1], wind[0]);
  const shots = [];
  const caps = (S.zones || []).filter((q) => q.grassCap !== undefined);
  const inBox = (q, x, z) => x > q.box[0] && z > q.box[1] && x < q.box[2] && z < q.box[3];
  const allCaps = caps.map((q, i) => i),
    local = new Map();
  const capAt = (x, z, ids = allCaps) => {
    let m = 99,
      rag = 0;
    for (let n = 0; n < ids.length; n++) {
      const i = ids[n],
        q = caps[i];
      if (!inBox(q, x, z)) continue;
      const w = q.w(x, z);
      if (w <= 0) continue;
      if (q.fromGround) {
        if (!rag) rag = 1 + 0.4 * fbm(x / 0.8, z / 0.8, 2, 620);
        const c = groundCap[i] * rag;
        m = Math.min(m, c + (1 - w) * 0.6);
      } else m = Math.min(m, q.grassCap + (1 - w) * 1.2);
    }
    return m;
  };
  let lanes = caps.filter((q) => q.fromGround && q.pts);
  if (G.chapel && lanes.length) {
    const st = G.chapel.toWorld(0, G.chapel.steps.z1),
      far = (q) => Math.min(...q.pts.map((p) => Math.hypot(p[0] - st[0], p[1] - st[1])));
    lanes = lanes.filter((q) => far(q) < 4).sort((a, b) => b.grassCap - a.grassCap);
  } else lanes = [];
  const groundCap = caps.map((q) =>
    q.grassCap < 0.1
      ? 0.1
      : lanes.includes(q)
        ? Math.max(q.grassCap, 0.19)
        : slabs
          ? Math.max(q.grassCap * 1.4, 0.26)
          : q.grassCap,
  );
  for (const [name, C] of Object.entries(table)) {
    const o = S.shots[name];
    if (!o) continue;
    const cam = o.cam.position;
    const at = (u, v) => {
      const r = o.ray(u, v),
        max = C.reach;
      for (let s = 0.5; s < max; s += Math.max(0.05, s * 0.01)) {
        const x = cam[0] + r[0] * s,
          z = cam[2] + r[2] * s;
        if (cam[1] + r[1] * s <= G.heightAt(x, z)) return [x, z];
      }
      return o.xzAt(u, max);
    };
    const sweeps = C.sweeps.map((s, i) => {
      const P = s.spine.map(([u, d, r]) => [...at(u, d), r]);
      const m = (s.soft ?? 1) * 2 + (s.rag ?? 1) * 2 + (s.brk ?? 0) * 2 + 0.5;
      const box = [
        Math.min(...P.map((p) => p[0] - p[2])) - m,
        Math.min(...P.map((p) => p[1] - p[2])) - m,
        Math.max(...P.map((p) => p[0] + p[2])) + m,
        Math.max(...P.map((p) => p[1] + p[2])) + m,
      ];
      return { ...s, P, box, seed: 300 + i * 7 + shots.length * 100 };
    });
    const keep = [];
    const addKeep = (a, kind, f) => {
      const dx = cam[0] - a.x,
        dz = cam[2] - a.z,
        l = Math.hypot(dx, dz) || 1;
      keep.push({ x: a.x, z: a.z, r: a.r || 1.5, kind, f, tx: dx / l, tz: dz / l });
    };
    for (const [k, [kind, f]] of Object.entries(C.keep || {})) {
      const a = S.anchors[k];
      if (a) addKeep(a, kind, f);
    }
    let steps = null,
      path = null;
    const Y = G.chapel;
    if (C.yard && Y) steps = Y.toWorld(0, Y.steps.z1);
    if (C.path && S.anchors[C.path] && steps) {
      const a = S.anchors[C.path],
        pr = C.pathR ?? 1.8;
      path = [
        [a.x, a.z, pr],
        [(a.x + steps[0]) / 2, (a.z + steps[1]) / 2, pr],
        [steps[0], steps[1], pr * 1.2],
      ];
      const L_ = lanes.find((q) => o.near(q.pts[0][0], q.pts[0][1], 40) > 0.5);
      if (L_) path = L_.pts.map((p) => [p[0], p[1], pr]);
    }
    const sh = {
      name,
      C,
      o,
      cam,
      sweeps,
      keep,
      steps,
      path,
      clumps: makeClumps(700 + shots.length * 1000, waz),
      lodged: (C.lodged || []).map(([u, d, r, turn]) => ({ p: at(u, d), r, az: waz + turn })),
      heroes: (C.heroes || []).map(([u, d, r, n, h, kind, ripe]) => ({ p: at(u, d), r, n, h, kind, ripe })),
    };
    sh.sight = makeSight(sh, G, S, cover, slabs);
    const R = C.reach + 8,
      touches = (q) =>
        q.box[2] >= cam[0] - R && q.box[0] <= cam[0] + R && q.box[3] >= cam[2] - R && q.box[1] <= cam[2] + R;
    local.set(sh, {
      capIds: allCaps.filter((i) => touches(caps[i])),
      dryZ: (S.zones || []).filter((q) => q.dry !== undefined && touches(q)),
    });
    shots.push(sh);
  }
  if (!shots.length) return null;
  const wx_ = Math.cos(waz),
    wz_ = Math.sin(waz),
    K_ = {};
  function sample(x, z, dBuilt = 50, dRock = 50, out = {}, dPath = 50) {
    let sh = null,
      w = 0;
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i],
        v = s.o.near(x, z, s.C.reach);
      if (v > w) {
        w = v;
        sh = s;
      }
    }
    out.w = w;
    out.shot = sh;
    if (!sh) return out;
    const C = sh.C,
      B = C.base,
      here = local.get(sh);
    const n1 = fbm(x / 7, z / 7, 2, 201),
      n2 = fbm(x / 2.2, z / 2.2, 2, 202),
      n3 = fbm(x / 0.8, z / 0.8, 1, 203);
    let src = B,
      a = TY[B.type],
      b = TY[B.alt || B.type],
      m = B.mix ?? 0.15;
    let h = B.h,
      dry = B.dry + 0.04 * n1,
      tone = B.tone,
      heads = B.heads ?? 0,
      lean = B.lean ?? 0.15,
      calm = B.calm ?? 0,
      top = B.top ?? 0.7,
      rough = B.rough ?? 0.5,
      vary = B.vary ?? 0.06;
    for (const s of sh.sweeps) {
      if (x < s.box[0] || z < s.box[1] || x > s.box[2] || z > s.box[3]) continue;
      spineDist(s.P, x, z);
      let e = SD[0];
      const r = SD[1];
      const rag = s.rag ?? 1,
        soft = s.soft ?? 0.8;
      if (e < -soft - rag * 2 - (s.brk ?? 0) * 2) continue;
      e += rag * (fbm(x / (2.5 + rag * 2), z / (2.5 + rag * 2), 3, s.seed) + 0.35 * n3);
      if (s.brk) e += s.brk * (fbm(x / 1.6, z / 2.4, 2, s.seed + 50) + 0.5 * fbm(x / 0.7, z / 0.9, 1, s.seed + 51));
      const k = ss(-soft, soft, e);
      const T = TY[s.type];
      if (k <= 0) {
        if (s.brk && T !== a && e > -soft - 1.5) {
          const o2 = 0.15 * ss(-1.5 - soft, -soft, e);
          if (o2 > m * 0.5) {
            b = T;
            m = Math.max(m, o2);
          }
        }
        continue;
      }
      if (k >= 0.5) {
        const inner = (1 - k) * 0.9 + (s.brk ? 0.25 * ss(1.5, 0, e) : 0);
        if (inner > (s.mix ?? 0.1) && a !== T) {
          b = a;
          m = inner;
        } else {
          b = TY[s.alt || s.type];
          m = s.mix ?? 0.1;
        }
        a = T;
        src = s;
      } else if (T !== a) {
        b = T;
        m = Math.max(m * (1 - k * 2), k * 0.9 + (s.brk ? 0.15 * ss(-1.5 - soft, -soft, e) : 0));
      }
      const sw = 1 + (s.swell ?? 0) * (ss(0, Math.max(0.8, r), e) - 0.3);
      const sd = B.dry + (s.dry - B.dry) * TUNE.sweep,
        stn = B.tone + ((s.tone ?? 1) - B.tone) * TUNE.sweep;
      h = mix(h, s.h * sw, k);
      dry = mix(dry, sd, k);
      tone = mix(tone, stn, k);
      heads = mix(heads, s.heads ?? 0, k);
      lean = mix(lean, s.lean ?? 0.15, k);
      calm = mix(calm, s.calm ?? 0, k);
      top = mix(top, s.top ?? 0.7, k);
      rough = mix(rough, s.rough ?? 0.5, k);
      vary = mix(vary, s.vary ?? 0.06, k);
    }
    for (let i = 0; i < sh.heroes.length; i++) {
      const H = sh.heroes[i],
        dx = x - H.p[0],
        dz = z - H.p[1],
        R_ = H.r * 1.6;
      if (Math.abs(dx) > R_ * 1.5 || Math.abs(dz) > R_ * 1.5) continue;
      const k = ss(1.3, 0.3, Math.hypot(dx, dz) / R_ + 0.3 * n3);
      if (k > 0) h = mix(h, Math.max(h, Math.min(0.36, H.h * 0.32)), k);
    }
    if (C.wall) {
      const k = ss(C.wall[1], C.wall[0], dBuilt + 1.5 * n1);
      h = mix(h, Math.min(h, C.wall[2]), k);
      heads *= 1 - k;
    }
    let yard = 0;
    if (C.yard && sh.steps) {
      const Yd = C.yard,
        ds = Math.hypot(x - sh.steps[0], z - sh.steps[1]) + 2.0 * n1 + 0.8 * n2 + 0.3 * n3;
      yard = Math.max(ss(Yd.r1, Yd.r0, ds), ss(Yd.wall + 3, Yd.wall, dBuilt + 1.5 * n1) * (Yd.walls ?? 0.85));
      if (sh.path) {
        const e = spineDist(sh.path, x, z)[0];
        yard = Math.max(yard, ss(-1.2, 0.6, e + 0.7 * n2 + 0.3 * n3));
      }
      if (yard > 0) {
        const T = TY[Yd.type];
        if (yard > 0.55) {
          b = yard > 0.85 ? TY[Yd.alt] : a;
          m = yard > 0.85 ? Yd.mix : (1 - yard) * 0.9;
          a = T;
        } else if (yard > 0.1) {
          b = TY[Yd.edge || 'lush'];
          m = Math.max(m, yard * 1.2);
        }
        const weed = fbm(x / 1.3, z / 1.3, 2, 221) + 0.5 * n3;
        if (yard > 0.55) {
          b = TY[Yd.alt];
          m = sat(Yd.mix + weed * (Yd.patch ?? 0.6));
        }
        h = mix(h, Yd.h * Math.max(0.6, 1 + 0.3 * n2 + 0.6 * weed), Math.pow(yard, 0.8));
        dry = mix(dry, Yd.dry + 0.04 * n1 + 0.03 * n2, yard);
        tone = mix(tone, Yd.tone * (1 + 0.08 * n1), yard);
        heads *= 1 - sat(yard * 1.6);
        calm = mix(calm, 0.4, yard);
        rough = mix(rough, Yd.rough ?? 0.35, yard);
      }
    }
    for (const K of sh.keep) {
      const dx = x - K.x,
        dz = z - K.z;
      if (Math.abs(dx) > 12 || Math.abs(dz) > 12) continue;
      const al = dx * K.tx + dz * K.tz,
        ac = Math.abs(-dx * K.tz + dz * K.tx);
      const reach = K.kind === 'rock' ? 2.0 : K.kind === 'flowers' ? 1.8 : 2.6;
      const d = Math.hypot(ac, al > 0 ? al / reach : al * 1.3) / K.r + 0.15 * n2;
      const k = ss(1.4, 0.75, d);
      if (k <= 0) continue;
      h = mix(h, Math.min(h, h * K.f + (K.kind === 'rock' ? 0.02 : 0)), k);
      heads *= 1 - k * (K.kind === 'rock' ? 1 : 0.85);
      if (K.kind === 'rock') {
        dry += 0.06 * k;
      }
    }
    const dist = Math.hypot(x - sh.cam[0], z - sh.cam[2]);
    const sw2 = fbm(x / 4 + 0.3 * n2, z / 3, 2, 205),
      sw3 = fbm(x / 3.2, z / 4.1, 2, 206),
      q = (1 - 0.5 * calm) * TUNE.vary;
    let mean = h * (1 + (0.16 * sw2 + 0.06 * n1) * (1 - 0.4 * calm));
    if (C.openings) {
      const op =
        ss(0.38, 0.7, fbm(x / 3.2 + 0.25 * n2, z / 2.6, 2, 230)) * C.openings * (1 - calm) * (1 - 0.6 * sat(heads));
      mean *= 1 - 0.4 * op;
      heads *= 1 - op;
    }
    const ck = rough * ss(45, 22, dist);
    let lx = 0,
      lz = 0,
      up = 0.35,
      stiff = 1,
      rel = 1;
    h = mean;
    dry += vary * 1.2 * sw3 * q;
    tone *= 1 + 0.08 * (0.6 * sw2 - 0.6 * sw3) * q;
    if (ck > 0.01) {
      const c = sh.clumps.at(x, z, K_);
      rel = clamp(1 + ck * TUNE.clump * (c.h - 0.92) * 0.8, 0.6, 1.5);
      h = mean * rel;
      const vk = Math.min(1, ck * 1.6) * TUNE.vary;
      dry += vary * 0.6 * c.dry * vk;
      tone *= 1 + 0.06 * c.tone * vk;
      const lk = Math.min(1.3, ck * 1.8) * TUNE.lean;
      lx = c.lx * lk;
      lz = c.lz * lk;
      up = mix(0.35, c.up, Math.min(1, lk));
      stiff = mix(1, c.stiff, Math.min(1, lk));
    }
    const az = waz + 0.7 * fbm(x / 9, z / 9, 2, 211);
    lx += Math.cos(az) * lean * (1 - 0.7 * up);
    lz += Math.sin(az) * lean * (1 - 0.7 * up);
    let lodge = 0;
    for (const L of sh.lodged) {
      const dx = x - L.p[0],
        dz = z - L.p[1];
      if (Math.abs(dx) > L.r * 2.5 || Math.abs(dz) > L.r * 2.5) continue;
      const c = Math.cos(L.az),
        s = Math.sin(L.az),
        u = (dx * c + dz * s) / (L.r * 1.3),
        v = (-dx * s + dz * c) / (L.r * 0.9);
      const k = ss(1.2, 0.5, Math.hypot(u, v) + 0.4 * n2 + 0.3 * n3);
      if (k > lodge) {
        lodge = k;
        const la = L.az + 0.5 * v;
        lx = mix(lx, Math.cos(la) * 0.8, k);
        lz = mix(lz, Math.sin(la) * 0.8, k);
        up *= 1 - k;
      }
    }
    lodge *= 1 - yard;
    const edge = Math.min(dRock, dPath) + 0.35 * n2 + 0.25 * n3;
    const rim = ss(1.3, 0.1, edge);
    h *= 1 - 0.5 * rim;
    heads *= 1 - 0.9 * ss(1.8, 0.4, edge);
    for (const Z of here.dryZ) {
      if (x < Z.box[0] || z < Z.box[1] || x > Z.box[2] || z > Z.box[3]) continue;
      const k = Z.w(x, z);
      if (k > 0) dry = mix(dry, Z.dry, k);
    }
    let cap = 9;
    if (caps.length) {
      cap = capAt(x, z, here.capIds);
      if (cap < 50) {
        if (h > cap * 0.85) h = Math.max(0.05, cap * 0.85);
        heads *= ss(0.3, 0.6, cap);
      } else cap = 9;
    }
    let sight = 9;
    if (sh.sight) {
      sight = sh.sight(x, z);
      if (sight < 9) {
        const lim = Math.max(0.07, sight * 0.85);
        if (h > lim) h = lim;
        cap = Math.min(cap, Math.max(0.1, sight * 1.15));
        heads *= ss(0.35, 0.7, sight);
      }
    }
    const ll = Math.hypot(lx, lz);
    if (ll > 1) {
      lx /= ll;
      lz /= ll;
    }
    out.a = a;
    out.b = b;
    out.m = sat(m);
    out.h = h;
    out.mean = Math.min(mean, Math.max(h, mean * (1 - 0.5 * rim)));
    out.dry = sat(dry);
    out.tone = tone;
    out.heads = sat(heads);
    out.calm = calm;
    out.fx = lx;
    out.fz = lz;
    out.up = up;
    out.stiff = stiff;
    out.rel = rel;
    out.lodge = lodge;
    out.cap = cap;
    out.sight = sight;
    out.top = top;
    out.kinds = src.kinds || B.kinds;
    out.yard = yard;
    out.name = src.name || 'base';
    out.ripe = src.ripe ?? B.ripe;
    out.clump = ck;
    return out;
  }
  return { shots, sample, S, capAt, wind: [wx_, wz_] };
}

export function applyComposition(X, comp, G) {
  const n = X.n,
    N = n * n,
    cell = X.size / n,
    st = X.st;
  const S3 = (st.S3 = new Uint8Array(N * 4)),
    S4 = (st.S4 = new Uint8Array(N * 4));
  const word = (a, b, c, d) => new Uint32Array(new Uint8Array([a, b, c, d]).buffer)[0];
  new Uint32Array(S3.buffer).fill(word(128, 128, 0, 0));
  new Uint32Array(S4.buffer).fill(word(255, 90, 128, 0));
  if (!comp) return;
  const W = (st.W = new Float32Array(N)),
    o_ = {};
  const Y = G.chapel,
    missed = new Uint8Array(N),
    shots = comp.shots;
  const inView = (x, z) => {
    for (let q = 0; q < shots.length; q++) {
      const s = shots[q],
        R = s.C.reach + 8;
      if (Math.abs(x - s.cam[0]) > R || Math.abs(z - s.cam[2]) > R) continue;
      if (s.o.near(x, z, s.C.reach) > 0) return true;
    }
    return false;
  };
  for (const sh of comp.shots) {
    const R = sh.C.reach + 8;
    const i0 = clamp(Math.floor((sh.cam[0] - R - X.minX) / cell), 0, n - 1),
      i1 = clamp(Math.ceil((sh.cam[0] + R - X.minX) / cell), 0, n - 1);
    const j0 = clamp(Math.floor((sh.cam[2] - R - X.minZ) / cell), 0, n - 1),
      j1 = clamp(Math.ceil((sh.cam[2] + R - X.minZ) / cell), 0, n - 1);
    const row = (j) => {
      for (let i = i0; i <= i1; i++) {
        const k = j * n + i,
          o = k * 4;
        if (!X.E[o + 3] || W[k] || missed[k]) continue;
        const x = X.minX + (i + 0.5) * cell,
          z = X.minZ + (j + 0.5) * cell;
        if (!inView(x, z)) {
          missed[k] = 1;
          continue;
        }
        const c = comp.sample(x, z, X.dBuilt[k], X.dRock[k], o_, X.dPath ? X.dPath[k] : 50);
        if (c.w <= 0) continue;
        W[k] = c.w;
        const a0 = st.S0[o],
          h0 = st.H[k],
          d0 = st.S1[o + 1] / 255,
          t0 = st.S1[o + 2] / 127.5;
        let a = c.a,
          b = c.b,
          m = c.m,
          h = mix(h0, c.h, c.w),
          dens = 1,
          cap = c.cap;
        if (c.w < 0.5) {
          b = a;
          a = a0;
          m = c.w;
        }
        if (Y && G.capAt) {
          const hc = G.capAt(x, z),
            bed = Y.weedAt ? Y.weedAt(x, z) : 0;
          if (hc < 50 && sh.C.yard) {
            const lim = Math.max(hc, 0.1) * (c.yard > 0.3 ? 1 + 0.5 * ss(0.1, 0.3, hc) : 1.8);
            if (h > lim) h = lim;
            cap = Math.min(cap, Math.max(lim * 1.3, 0.12));
          }
          if (bed > 0) {
            if (bed > 0.2) {
              a = b = TY.lawn;
              m = 0;
              cap = 0.07;
            }
            h = mix(h, 0.06, sat(bed * 2));
            dens = mix(1, 0.5, bed);
          }
        }
        const hs = clamp(h / TYPES[a].h, 0.3, 3.9);
        st.H[k] = TYPES[a].h * hs;
        st.S0[o] = a;
        st.S0[o + 1] = b;
        st.S0[o + 2] = q8(m);
        st.S0[o + 3] = q8(mix(st.S0[o + 3] / 255, dens, c.w));
        st.S1[o] = q8(hs / 4);
        st.S1[o + 1] = q8(mix(d0, c.dry, c.w));
        st.S1[o + 2] = q8(mix(t0, c.tone, c.w) / 2);
        if (c.w >= 0.5) st.S1[o + 3] = q8(Math.min(cap, 1.2) / 1.2);
        st.S2[o] = q8(mix(st.S2[o] / 255, 0.5, c.w));
        st.S2[o + 1] = q8(mix(st.S2[o + 1] / 255, c.calm, c.w));
        st.S2[o + 2] = q8((st.S2[o + 2] / 255) * (1 - c.w));
        st.S2[o + 3] = q8((st.S2[o + 3] / 255) * (1 - c.w));
        S3[o] = q8(0.5 + 0.5 * c.fx);
        S3[o + 1] = q8(0.5 + 0.5 * c.fz);
        S3[o + 2] = q8(c.lodge * c.w);
        S3[o + 3] = q8(c.w);
        S4[o + 1] = q8(c.up);
        S4[o + 2] = q8(c.stiff / 2);
        S4[o + 3] = q8(st.H[k]);
      }
    };
    for (let j = j0; j <= j1; j++) row(j);
  }
}

export function lightComposition(X, comp, sun) {
  const st = X.st;
  if (!comp || !st.W) return;
  const n = X.n,
    cell = X.size / n,
    W = st.W,
    S4 = st.S4;
  const hl = Math.hypot(sun[0], sun[2]) || 1,
    dx = sun[0] / hl,
    dz = sun[2] / hl,
    rise = sun[1] / hl;
  const T = new Float32Array(n * n);
  let i0 = n,
    i1 = 0,
    j0 = n,
    j1 = 0;
  for (let k = 0; k < n * n; k++) {
    T[k] = st.H[k] * (1 - (0.4 * st.S3[k * 4 + 2]) / 255) * sat(X.cov[k] * 1.5);
    if (W[k]) {
      const i = k % n,
        j = (k / n) | 0;
      if (i < i0) i0 = i;
      if (i > i1) i1 = i;
      if (j < j0) j0 = j;
      if (j > j1) j1 = j;
    }
  }
  const stp = Math.max(0.2, cell * 0.8) / cell,
    steps = Math.ceil(2.0 / (stp * cell));
  const dirs = Array.from({ length: 8 }, (_, i) => [Math.cos(i * 0.785 + 0.3), Math.sin(i * 0.785 + 0.3)]);
  const rr = [0.35, 0.7, 1.3].map((r) => Math.max(r, cell)),
    rf = Math.max(1, 0.5 / cell),
    rm = Math.max(1, Math.round(1.2 / cell));
  const taps = [];
  for (let s = 1; s <= steps; s++) taps.push([dx * s * stp, dz * s * stp]);
  for (const [ux, uz] of dirs) {
    for (const r of rr) taps.push([(ux * r) / cell, (uz * r) / cell]);
    taps.push([ux * rm, uz * rm]);
  }
  taps.push([-dx * rf, -dz * rf], [dx * rf, dz * rf]);
  const nt = taps.length,
    w = Math.max(0, i1 - i0 + 1),
    hgt = Math.max(0, j1 - j0 + 1);
  const CX = new Int32Array(nt * w),
    CY = new Int32Array(nt * hgt);
  for (let t = 0; t < nt; t++) {
    const back = t === nt - 2;
    for (let i = 0; i < w; i++)
      CX[t * w + i] = clamp(Math.round(back ? i0 + i - dx * rf : i0 + i + taps[t][0]), 0, n - 1);
    for (let j = 0; j < hgt; j++)
      CY[j * nt + t] = clamp(Math.round(back ? j0 + j - dz * rf : j0 + j + taps[t][1]), 0, n - 1) * n;
  }
  const drop = new Float64Array(steps);
  for (let s = 1; s <= steps; s++) drop[s - 1] = s * stp * cell * rise;
  for (let j = j0; j <= j1; j++)
    for (let i = i0; i <= i1; i++) {
      const k = j * n + i;
      if (!W[k]) continue;
      const o = k * 4,
        h = T[k],
        ci = i - i0,
        cj = (j - j0) * nt;
      let c = 0;
      for (let s = 0; s < steps; s++) {
        const v = T[CY[cj + s] + CX[s * w + ci]] * 1.05 - drop[s];
        if (v > c) c = v;
      }
      let occ = 0,
        mean = h,
        cnt = 1;
      for (let d = 0, t0 = steps; d < 8; d++, t0 += 4) {
        let t = 0;
        for (let q = 0; q < 3; q++) {
          const s = (T[CY[cj + t0 + q] + CX[(t0 + q) * w + ci]] * 1.05 - h * 0.75) / rr[q];
          if (s > t) t = s;
        }
        occ += t / Math.sqrt(1 + t * t);
        mean += T[CY[cj + t0 + 3] + CX[(t0 + 3) * w + ci]];
        cnt++;
      }
      occ /= 8;
      mean /= cnt;
      const g =
        (T[CY[cj + nt - 2] + CX[(nt - 2) * w + ci]] - T[CY[cj + nt - 1] + CX[(nt - 1) * w + ci]]) / (2 * rf * cell);
      X.D[o] = q8(mix(X.D[o] / 255, c, W[k]));
      X.D[o + 1] = q8(mix(X.D[o + 1] / 255, 0.5 + 0.5 * clamp(g * 3.5, -1, 1), W[k]));
      S4[o] = q8(mix(1, clamp(1.1 - occ * 1.6, 0.45, 1), W[k]));
      S4[o + 3] = q8(Math.max(mean, 0.02));
    }
}
