import {
  rng,
  clamp,
  lerp,
  smoothstep,
  norm,
  cross,
  dot,
  add,
  sub,
  scale,
  madd,
  len,
  qFromBasis,
  qMul,
  qAxis,
  qNorm,
} from '../../engine/math.js';
import { GENERATORS } from './gen/index.js';
import { shapeBurst } from './gen/cores.js';
import { fxEvents } from '../snow/events.js';
import { coatLoad } from '../snow/coatload.js';
import { balanceCoat } from './balance.js';
import { sharedLinks } from '../../ext/sharedsnow/links.js';

export const CLUMP_F = 32,
  EMIT_F = 12,
  EMIT_LIFE = 1.05;
const G = 9.81,
  NEVER = 1e4,
  HZ = 60;

function plaw(R, r0, r1, a = 2.2) {
  const k = 1 - Math.pow(r1 / r0, -a);
  return r0 * Math.pow(1 - R() * k, -1 / a);
}
function ball(p, v, k, t, o = [0, 0, 0]) {
  const e = (1 - Math.exp(-k * t)) / k,
    tv = -G / k;
  o[0] = p[0] + v[0] * e;
  o[1] = p[1] + tv * t + (v[1] - tv) * e;
  o[2] = p[2] + v[2] * e;
  return o;
}
function bvel(v, k, t) {
  const e = Math.exp(-k * t),
    tv = -G / k;
  return [v[0] * e, tv + (v[1] - tv) * e, v[2] * e];
}

function knotsOf(R, n) {
  return Array.from({ length: n }, (_, i) => ({
    q: (i + R() * 0.9) / n,
    a: R.gauss() * 0.07,
    e: R.gauss() * 0.07,
    s: R.range(0.85, 1.12),
    t: R.range(0.2, 0.4),
  }));
}
const rnd3 = (R) => norm([R.gauss(), R.gauss(), R.gauss()]);
const jit = (R, v, s) => [v[0] + R.gauss() * s, v[1] + R.gauss() * s, v[2] + R.gauss() * s];

function stressOf(a, n) {
  const F = [-a[0], -G - a[1], -a[2]],
    fn = dot(F, n),
    ft = len(madd(F, n, -fn));
  const stat0 = Math.max(0, -G * n[1]) + 0.8 * G * Math.sqrt(Math.max(0, 1 - n[1] * n[1]));
  return { stat0, dyn: Math.max(0, Math.max(0, fn) + 0.8 * ft - stat0) };
}
function basis(n, f) {
  let x = madd(f, n, -dot(f, n));
  if (len(x) < 1e-3) x = cross(n, Math.abs(n.y) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  x = norm(x);
  return qFromBasis(x, n, cross(x, n));
}

export function bakeSnow(world, seed, duration, P) {
  const PH = world.physics.for('effects'),
    fox = PH.fox(world.fox),
    T = PH.ground(world.terrain || { height: () => 0 }),
    snow = PH.snow(world.snow);
  const R = rng(seed * 7919 + 11);
  const H = (x, z) => T.height(x, z);
  const hasOff = snow && typeof snow.offset === 'function',
    hasSurf = !hasOff && typeof T.surfaceHeight === 'function';
  const cache = new Map();
  const offAt = (x, z, ti) => {
    const ix = Math.round(x * 50),
      iz = Math.round(z * 50),
      key = ((ix + 4096) * 8192 + iz + 4096) * 256 + ti;
    let o = cache.get(key);
    if (o === undefined) {
      const cx = ix / 50,
        cz = iz / 50,
        t = ti * 0.5;
      o = hasOff ? +snow.offset(cx, cz, t) || 0 : T.surfaceHeight(cx, cz, t) - H(cx, cz);
      cache.set(key, o);
    }
    return o;
  };
  const S = hasOff || hasSurf ? (x, z, t) => H(x, z) + offAt(x, z, clamp(Math.round(t * 2), 0, 255)) : H;
  const rest = fox.rest,
    D = rest.data,
    NV = rest.vertexCount,
    SI = rest.skinIndex,
    SW = rest.skinWeight,
    I = rest.indices;
  const nb = fox.boneCount || fox.boneMatrices(0).length / 16;
  const NT = Math.ceil(duration * HZ) + 1,
    MS = nb * 16,
    M = new Float32Array(NT * MS);
  for (let i = 0; i < NT; i++) M.set(fox.boneMatrices(Math.min(duration, i / HZ)).subarray(0, MS), i * MS);
  const skinP = (v, i, o, w = 0) => {
    const x = D[v * 20],
      y = D[v * 20 + 1],
      z = D[v * 20 + 2];
    let a = 0,
      b = 0,
      c = 0;
    for (let k = 0; k < 4; k++) {
      const s = SW[v * 4 + k];
      if (s <= 0) continue;
      const q = i * MS + SI[v * 4 + k] * 16;
      a += s * (M[q] * x + M[q + 4] * y + M[q + 8] * z + M[q + 12]);
      b += s * (M[q + 1] * x + M[q + 5] * y + M[q + 9] * z + M[q + 13]);
      c += s * (M[q + 2] * x + M[q + 6] * y + M[q + 10] * z + M[q + 14]);
    }
    o[w] = a;
    o[w + 1] = b;
    o[w + 2] = c;
    return o;
  };
  const skinD = (v, i, d) => {
    let a = 0,
      b = 0,
      c = 0;
    for (let k = 0; k < 4; k++) {
      const s = SW[v * 4 + k];
      if (s <= 0) continue;
      const q = i * MS + SI[v * 4 + k] * 16;
      a += s * (M[q] * d[0] + M[q + 4] * d[1] + M[q + 8] * d[2]);
      b += s * (M[q + 1] * d[0] + M[q + 5] * d[1] + M[q + 9] * d[2]);
      c += s * (M[q + 2] * d[0] + M[q + 6] * d[1] + M[q + 10] * d[2]);
    }
    return norm([a, b, c]);
  };
  const g3 = (v, o) => [D[v * 20 + o], D[v * 20 + o + 1], D[v * 20 + o + 2]];
  const reg = (v) => Math.round(D[v * 20 + 15]);
  let ymax = 0,
    ymin = 1e9;
  for (let v = 0; v < NV; v++) {
    ymax = Math.max(ymax, D[v * 20 + 1]);
    ymin = Math.min(ymin, D[v * 20 + 1]);
  }
  const sc = clamp((ymax - ymin) / 0.65, 0.4, 2.5);
  const area = new Float32Array(NV);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 20,
      b = I[t + 1] * 20,
      c = I[t + 2] * 20;
    const ux = D[b] - D[a],
      uy = D[b + 1] - D[a + 1],
      uz = D[b + 2] - D[a + 2],
      vx = D[c] - D[a],
      vy = D[c + 1] - D[a + 1],
      vz = D[c + 2] - D[a + 2];
    const A = (0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)) / 3;
    area[I[t]] += A;
    area[I[t + 1]] += A;
    area[I[t + 2]] += A;
  }
  const isFace = (g) => g === 1 || g === 6;
  const cells = new Map(),
    probes = [];
  const eyes = [];
  for (let v = 0; v < NV; v += 3) if (reg(v) === 8) eyes.push(g3(v, 0));
  let noseC = [0, 0, 0],
    nn = 0;
  for (let v = 0; v < NV; v++)
    if (reg(v) === 7) {
      noseC = add(noseC, g3(v, 0));
      nn++;
    }
  if (nn) noseC = scale(noseC, 1 / nn);
  let noseR = 0;
  if (nn) for (let v = 0; v < NV; v += 4) if (reg(v) === 7) noseR = Math.max(noseR, len(sub(g3(v, 0), noseC)));
  const room = (v) => {
    const p = g3(v, 0);
    let d = nn ? len(sub(p, noseC)) - noseR : 1;
    for (const e of eyes) if (Math.abs(e[0] - p[0]) < d + 0.01) d = Math.min(d, len(sub(e, p)) - 0.006 * sc);
    return d;
  };
  let imp = fox.impact;
  if (!imp || !isFinite(imp.t)) {
    const e = (fox.contactEvents || []).find((e) => e.kind === 'impact');
    imp = e && {
      t: e.t0,
      position: [e.x, e.y ?? 0, e.z],
      velocity: [e.dir?.[0] ?? 1, -2.5, e.dir?.[1] ?? 0],
      strength: e.strength ?? 1,
      radius: e.radius,
    };
  }
  for (let v = 0; v < NV; v++) {
    const g = reg(v);
    if (g === 7 || g === 8 || g === 9 || g === 10) continue;
    const cs = (isFace(g) ? 0.017 : g === 0 || g === 5 ? 0.04 : g === 4 ? 0.07 : 0.03) * sc;
    const key =
      g +
      ':' +
      Math.floor(D[v * 20] / cs) +
      ':' +
      Math.floor(D[v * 20 + 1] / cs) +
      ':' +
      Math.floor(D[v * 20 + 2] / cs);
    let pr = cells.get(key);
    if (!pr) {
      pr = { g, vs: [], area: 0 };
      cells.set(key, pr);
      probes.push(pr);
    }
    pr.vs.push(v);
    pr.area += area[v];
  }
  const clumps = [],
    emits = [],
    dust = [],
    later = [];
  const stat = {
    probes: probes.length,
    kicks: 0,
    impact: 0,
    emerge: 0,
    coat: 0,
    released: 0,
    flung: 0,
    sites: 0,
    strokes: 0,
    dug: 0,
    breaks: 0,
    solver: 0,
  };
  let tagging = 0;
  const emit = (t, p, v, o = {}) => {
    const e = [
      p[0],
      p[1],
      p[2],
      t,
      v[0],
      v[1],
      v[2],
      o.spread ?? 0.15,
      o.size ?? 0.01,
      o.tail ?? 0.35,
      o.amount ?? 1,
      o.powder ?? 0,
      o.floor ?? S(p[0], p[2], t + 0.3),
      o.mode ?? (o.quick ? 1 : 0),
    ];
    if (tagging) e.coat = true;
    emits.push(e);
  };
  const offCoat = (...a) => {
    tagging = 1;
    emit(...a);
    tagging = 0;
  };
  const tmp = [0, 0, 0];
  function landTime(p, v, k, t0) {
    let a = 0,
      b = -1;
    const dt = 1 / 30;
    let ground = S(p[0], p[2], t0 + 0.4);
    for (let i = 1; i <= 60; i++) {
      const t = i * dt;
      ball(p, v, k, t, tmp);
      if (tmp[1] < ground + 0.06) {
        ground = S(tmp[0], tmp[2], t0 + t);
        if (tmp[1] <= ground && (i > 1 || v[1] < 0)) {
          b = t;
          break;
        }
      }
      a = t;
    }
    if (b < 0) return 2;
    for (let i = 0; i < 7; i++) {
      const m = (a + b) / 2;
      ball(p, v, k, m, tmp);
      if (tmp[1] <= ground) b = m;
      else a = m;
    }
    return b;
  }
  function fly(t0, p, v, r, o = {}) {
    const comp = o.comp ?? 0.4,
      gen = o.gen ?? 0;
    const k = o.k ?? clamp((0.012 / (r + 0.004)) * (1.15 - 0.4 * comp), 0.25, 3.2);
    const tl = landTime(p, v, k, t0);
    const c = {
      t0,
      p,
      v,
      k,
      r,
      comp,
      tl: t0 + tl,
      end: NEVER,
      att: t0,
      vi: o.vi ?? -1,
      off: o.off || [0, 0, 0],
      fwd: o.fwd || rnd3(R),
      q: o.q || qNorm([R.gauss(), R.gauss(), R.gauss(), R.gauss()]),
      ax: o.ax || rnd3(R),
      rate: o.rate ?? R.range(4, 16) * clamp(0.008 / r, 0.6, 1.6),
      sp: o.sp || [R.range(1.0, 1.4), R.range(0.75, 1.0), R.range(0.8, 1.15)],
      seed: o.seed ?? R(),
      flat: 0.3,
      persist: o.persist ?? 1,
      child: o.child ?? ((gen > 0 && !o.root) || o.vi != null),
    };
    clumps.push(c);
    if (o.att != null) c.att = o.att;
    const speed = len(v);
    const frag = (1 - comp * 0.7) * P.breakup;
    if (r > 0.007 && tl > 0.12 && R() < 0.7 * frag && gen === 0) {
      const tb = tl * R.range(0.1, 0.6);
      emit(t0 + tb, ball(p, v, k, tb), bvel(v, k, tb), { spread: 0.12, size: r, tail: 0.25, amount: 0.6 });
    }
    if (gen < 1 && r > 0.008 && tl > 0.18 && R() < frag * clamp(0.25 + speed * 0.22, 0, 0.75)) {
      const tb = tl * R.range(0.2, 0.65),
        pb = ball(p, v, k, tb),
        vb = bvel(v, k, tb);
      c.end = t0 + tb;
      stat.breaks++;
      const n = 2 + (R() < 0.5 ? 1 : 0),
        q = qMul(qAxis(c.ax, c.rate * tb), c.q);
      for (let i = 0; i < n; i++) {
        const d = rnd3(R);
        fly(
          c.end,
          madd(pb, d, r * 0.35),
          madd(vb, d, R.range(0.15, 0.5)),
          r * (i ? R.range(0.4, 0.6) : R.range(0.68, 0.8)),
          {
            comp: comp + 0.15,
            gen: gen + 1 + (i ? 0 : 0),
            q: i ? undefined : q,
            ax: c.ax,
            rate: i ? undefined : c.rate,
            sp: i ? undefined : c.sp,
            seed: i ? undefined : c.seed,
            persist: c.persist,
          },
        );
      }
      emit(c.end, pb, vb, { spread: 0.3, size: r, tail: 0.4, amount: 1, powder: r * 60 });
      return c;
    }
    const pl = ball(p, v, k, tl),
      vl = bvel(v, k, tl),
      vs = len(vl);
    pl[1] = S(pl[0], pl[2], c.tl);
    if (gen < 2 && r > 0.006 && R() < frag * clamp((vs - 0.6) * 0.55, 0, 0.95)) {
      c.end = c.tl + 0.02;
      stat.breaks++;
      const n = 2 + Math.floor(R() * 3),
        q = qMul(qAxis(c.ax, c.rate * tl), c.q);
      const ang0 = R() * 6.283;
      for (let i = 0; i < n; i++) {
        const a = ang0 + i * 2.4 + R() * 0.8,
          out = R.range(0.15, 0.45) * vs * 0.6;
        const vc = i
          ? [vl[0] * 0.3 + Math.cos(a) * out, R.range(0.25, 0.7), vl[2] * 0.3 + Math.sin(a) * out]
          : [vl[0] * 0.12, -0.3, vl[2] * 0.12];
        const pc = i
          ? [pl[0] + Math.cos(a) * r * 0.6, pl[1] + r * 0.5, pl[2] + Math.sin(a) * r * 0.6]
          : [pl[0], pl[1] + 0.001, pl[2]];
        const ch = fly(c.end, pc, vc, r * (i ? R.range(0.3, 0.55) : R.range(0.62, 0.78)), {
          comp: comp + 0.3,
          gen: 2,
          q: i ? undefined : q,
          ax: c.ax,
          rate: i ? undefined : c.rate,
          sp: i ? undefined : c.sp,
          seed: i ? undefined : c.seed,
          persist: c.persist,
        });
        ch.flat = 0.6;
      }
      if (R() < 0.5)
        emit(c.tl, [pl[0], pl[1] + 0.005, pl[2]], [vl[0] * 0.3, 0.5 + vs * 0.2, vl[2] * 0.3], {
          spread: 0.35,
          size: r,
          tail: 0.5,
          amount: 0.7,
          powder: r * 25,
          floor: pl[1],
        });
      return c;
    }
    if (c.persist < 1 && R() > c.persist) {
      c.end = c.tl + R.range(0.08, 0.3);
      c.fade = 1;
    }
    return c;
  }
  const tmpA = [0, 0, 0];
  const coatH = (g, L) =>
    Math.min(L, 0.06 * sc) *
    (g === 4
      ? 0.3
      : g === 3
        ? 0.13
        : g === 2
          ? 0.15
          : isFace(g)
            ? lerp(0.14, 0.2, smoothstep(0.01 * sc, 0.03 * sc, L))
            : 0.17) *
    P.seat;
  for (const pr of probes) {
    const m = [0, 0, 0];
    for (const v of pr.vs) for (let k = 0; k < 3; k++) m[k] += D[v * 20 + k] / pr.vs.length;
    let best = pr.vs[0],
      bd = 1e9;
    for (const v of pr.vs) {
      const d = (D[v * 20] - m[0]) ** 2 + (D[v * 20 + 1] - m[1]) ** 2 + (D[v * 20 + 2] - m[2]) ** 2;
      if (d < bd) {
        bd = d;
        best = v;
      }
    }
    pr.v = best;
    pr.coat = coatH(pr.g, D[best * 20 + 3]);
    let under = false;
    for (let i = 0; i < NT; i += 6) {
      skinP(best, i, tmpA);
      if (H(tmpA[0], tmpA[2]) - tmpA[1] > -0.03 - pr.coat) {
        under = true;
        break;
      }
    }
    if (!under) continue;
    const X = (pr.X = new Float32Array(NT * 3));
    for (let i = 0; i < NT; i++) skinP(best, i, X, i * 3);
  }
  const act = probes.filter((p) => p.X);
  const at = (X, i) => [X[i * 3], X[i * 3 + 1], X[i * 3 + 2]];
  const velAt = (X, i) => {
    const a = Math.max(0, i - 1) * 3,
      b = Math.min(NT - 1, i + 1) * 3,
      s = (HZ * 3) / Math.max(3, b - a);
    return [(X[b] - X[a]) * s, (X[b + 1] - X[a + 1]) * s, (X[b + 2] - X[a + 2]) * s];
  };
  const accAt = (X, i) => {
    const w = 2;
    if (i < w || i >= NT - w) return [0, 0, 0];
    const a = (i - w) * 3,
      b = i * 3,
      c = (i + w) * 3,
      s = (HZ * HZ) / (w * w);
    return [
      (X[c] - 2 * X[b] + X[a]) * s,
      (X[c + 1] - 2 * X[b + 1] + X[a + 1]) * s,
      (X[c + 2] - 2 * X[b + 2] + X[a + 2]) * s,
    ];
  };
  stat.active = act.length;
  const src = [];
  const have = [0, 0, 0];
  const ext =
    snow && snow.ejecta ? Math.min(snow.count ?? snow.ejecta.length / 10, Math.floor(snow.ejecta.length / 10)) : 0;
  const drawsClumps = !!(snow && snow.drawsClumps);
  const keepOwn = !!(P.ownJets && imp);
  if (((ext || drawsClumps) && !keepOwn) || !P.spray) have.fill(1);
  const tImp = imp ? imp.t : 1e9;
  let dig = null;
  if (imp && P.spray) {
    const iv = imp.velocity || [1, -2.5, 0],
      f = norm([iv[0], 0, iv[2]]),
      b = [-f[0], 0, -f[2]];
    const com = (t) => {
      const e = fox.evaluate(clamp(t, 0, duration)) || {};
      return [...(e.com || e.root || [0, 0, 0])];
    };
    let a = -1,
      z = -1;
    const sum = [0, 0, 0];
    for (let t = tImp + 0.4; t < Math.min(duration - 0.1, tImp + 3.2); t += 0.05) {
      const dv = sub(com(t + 0.1), com(t - 0.1));
      if (dot(dv, b) / 0.2 > 0.18 * sc) {
        if (a < 0) a = t;
        z = t;
        sum[0] += dv[0];
        sum[2] += dv[2];
      } else if (a >= 0 && t - z > 0.4) break;
    }
    const hc = (fox.beats || world.fox?.beats || world.motion?.beats)?.moments?.headClear;
    if (a >= 0 && hc > tImp && z > hc + 0.5) z = Math.max(a + 0.3, hc + 0.35);
    if (a >= 0 && z - a > 0.25)
      dig = {
        a,
        z,
        b: norm(add(norm(sum), b)),
        i0: clamp(Math.floor((a - 0.05) * HZ), 2, NT - 3),
        i1: clamp(Math.ceil((z + 0.1) * HZ), 2, NT - 3),
      };
  }
  const inDig = (t) => !!dig && P.dig !== 0 && t > dig.a - 0.15 && t < dig.z + 0.1;
  if (dig && P.dig === 0) dig = null;
  if (!have[0]) {
    const feet = [];
    const low = act.filter((p) => p.g === 3).sort((a, b) => D[a.v * 20 + 1] - D[b.v * 20 + 1]);
    for (const p of low) {
      const q = g3(p.v, 0);
      if (q[1] > ymin + 0.05 * sc) break;
      if (feet.length < 4 && !feet.some((f) => Math.hypot(f.q[0] - q[0], f.q[2] - q[2]) < 0.07 * sc))
        feet.push({ q, p });
    }
    stat.feet = feet.length;
    for (const { p } of feet) {
      const X = p.X;
      let was = false,
        lastKick = -9,
        swept = 0,
        plant = 0;
      for (let i = 3; i < NT - 3; i++) {
        const t = i / HZ,
          x = at(X, i),
          gy = H(x[0], x[2]),
          dep = gy - x[1],
          v = velAt(X, i),
          sp = len(v);
        const near = (t > tImp - 0.05 && t < tImp + 0.4) || inDig(t);
        if (sp < 0.3 && dep > 0.012) {
          plant = was ? Math.max(plant, Math.min(dep, 0.1)) : Math.min(dep, 0.1);
          was = true;
        }
        const deep = clamp(0.5 + plant / 0.06, 0.5, 1.5);
        const inside = was && dep > Math.max(plant * 0.4, plant - 0.05);
        if (was && !inside && v[1] > 0.05 && t - lastKick > 0.15 && !near) {
          lastKick = t;
          stat.kicks++;
          let pk = v;
          for (let j = -6; j <= 3; j++) {
            const w = velAt(X, clamp(i + j, 1, NT - 2));
            if (len(w) > len(pk)) pk = w;
          }
          const body = fox.evaluate(t).velocity || [0, 0, 0];
          const takeoff =
            Math.max(body[1], velAt(X, Math.min(NT - 2, i + 6))[1] * 0.5) > 0.8 && t > tImp - 1.5 && t < tImp;
          const e = clamp((len(pk) - 0.4) / 2.2, 0.15, 1.3);
          const n = Math.floor((takeoff ? 5 : 0.3 + 1.2 * e * e) * deep + R());
          const h = norm([pk[0], 0, pk[2]]);
          for (let j = 0; j < n; j++) {
            const r = plaw(R, 0.002, takeoff ? 0.016 : 0.007 + 0.006 * e);
            const back = takeoff ? R.range(0.8, 1.9) : 0;
            const dir = norm([body[0], 0, body[2]]);
            const vel = takeoff
              ? jit(R, [-dir[0] * back, R.range(0.9, 1.9), -dir[2] * back], 0.3)
              : jit(
                  R,
                  [
                    pk[0] * R.range(0.25, 0.6),
                    Math.max(0.4, pk[1]) * R.range(0.45, 0.9) + 0.2,
                    pk[2] * R.range(0.25, 0.6),
                  ],
                  0.18 + 0.1 * e,
                );
            const lead = j / n;
            const st = takeoff ? [x[0], gy + 0.005, x[2]] : madd([x[0], gy + 0.006, x[2]], [h[0], 0, h[2]], 0.01);
            src.push({
              t: t + lead * (takeoff ? 0.1 : 0.07) + R() * 0.01,
              p: jit(R, st, 0.015),
              v: vel,
              r,
              comp: R.range(0.3, 0.8),
              kind: 0,
            });
          }
          const ge = takeoff ? 12 : 2 + Math.round(3 * e);
          for (let j = 0; j < ge; j++) {
            const dir = norm([body[0], 0, body[2]]);
            const vel = takeoff
              ? jit(R, [-dir[0] * 1.3, 1.4, -dir[2] * 1.3], 0.35)
              : jit(R, [pk[0] * 0.5, Math.max(0.5, pk[1]) * 0.9, pk[2] * 0.5], 0.2);
            emit(t - 0.02 + R() * 0.08, jit(R, [x[0], gy + 0.01, x[2]], 0.012), vel, {
              spread: 0.12,
              size: 0.01,
              tail: 0.6,
              amount: takeoff ? 0.9 : 0.35,
              powder: j % 2 ? 0 : takeoff ? 0.9 : 0.25 * e,
            });
          }
          for (let j = 1; j <= 3; j++) {
            const ii = Math.min(NT - 2, i + j * 3),
              y = at(X, ii);
            if (y[1] > H(y[0], y[2]))
              emit(ii / HZ, y, scale(velAt(X, ii), 0.8), {
                spread: 0.1,
                size: 0.012,
                tail: 0.3,
                amount: 0.15 + 0.15 * e,
              });
          }
        }
        if (dep > -0.004 && !near) {
          const hs = Math.hypot(v[0], v[2]);
          swept += Math.max(0, hs - 0.7) / HZ;
          if (swept > 0.08) {
            swept = 0;
            const f = [x[0] + (v[0] / hs) * 0.025, gy + 0.005, x[2] + (v[2] / hs) * 0.025],
              vel = [v[0] * 0.5, 0.5 + hs * 0.35, v[2] * 0.5];
            emit(t, f, vel, { spread: 0.1, size: 0.01, tail: 0.5, amount: 0.4, powder: 0 });
            if (R() < 0.06)
              src.push({ t, p: jit(R, f, 0.01), v: jit(R, vel, 0.15), r: plaw(R, 0.0025, 0.009), comp: 0.5, kind: 0 });
          }
        }
        if (!inside) was = false;
      }
    }
    if (dig) {
      const Q = rng(seed * 6007 + 3),
        cands = [];
      for (const { p } of feet) {
        const X = p.X;
        let best = null;
        const flush = () => {
          if (best && best.s > 0.7) cands.push(best);
          best = null;
        };
        for (let i = dig.i0; i <= dig.i1; i++) {
          const x = at(X, i),
            v = velAt(X, i),
            s = v[0] * dig.b[0] + v[2] * dig.b[2],
            dep = H(x[0], x[2]) - x[1];
          if (s > 0.5 && dep > -0.01) {
            if (!best || s > best.s)
              best = {
                s,
                i,
                X,
                v,
                x,
                dep,
                w: Math.min(s, 2.2) * wt(i / HZ) * (1 - 0.4 * smoothstep(dig.z - 0.3, dig.z - 0.1, i / HZ)),
              };
          } else flush();
        }
        flush();
      }
      function wt(t) {
        return 0.3 + 0.7 * smoothstep(dig.a - 0.05, dig.a + 0.3, t) * (1 - 0.4 * smoothstep(dig.z - 0.3, dig.z, t));
      }
      cands.sort((a, b) => b.w - a.w);
      const chosen = [];
      for (const c of cands)
        if (chosen.length < 9 && c.w > 0.75 && !chosen.some((o) => Math.abs(o.i - c.i) < 6)) chosen.push(c);
      chosen.sort((a, b) => a.i - b.i);
      const wsum = chosen.reduce((s, c) => s + c.w, 0) || 1,
        budget = 360 * (P.dig ?? 1),
        lumps = 80 * (P.dig ?? 1) * (P.digLumps ?? 1);
      for (const c of chosen) {
        const t = c.i / HZ,
          e = fox.evaluate(t) || {},
          com = e.com || c.x,
          share = c.w / wsum;
        const lat = [-dig.b[2], 0, dig.b[0]],
          side = dot(sub(c.x, com), lat) / sc;
        const hidden = smoothstep(0.06, 0.18, c.dep);
        const pd = norm([c.v[0], 0, c.v[2]]);
        const fore = smoothstep(-0.15, 0.1, -dot(sub(c.x, com), dig.b) / sc);
        let d = norm(add(dig.b, scale(pd, 0.6)));
        d = norm(
          madd(d, lat, (side < 0 ? -1 : 1) * lerp(0.35, 0.85, fore) * clamp(Math.abs(side) / 0.05 + 0.5, 0.5, 1)),
        );
        const az = Math.atan2(d[2], d[0]);
        const speed = clamp(2.3 + 0.4 * c.s, 2.7, 3.2);
        const out = side < 0 ? -1 : 1;
        let root = madd(madd(c.x, d, 0.04), lat, out * 0.02);
        const back = Math.max(0, 0.16 * sc - dot(sub(root, com), dig.b));
        root = madd(
          madd(root, dig.b, back * hidden),
          lat,
          out * clamp((0.11 + 0.03 * hidden) * sc - Math.abs(dot(sub(root, com), lat)), 0, 0.15) * fore,
        );
        const surf = S(root[0], root[2], t),
          gy = H(root[0], root[2]);
        let rim = Math.min(surf, gy);
        for (const k of [0.1, 0.2, 0.3]) rim = Math.max(rim, S(root[0] + d[0] * k, root[2] + d[2] * k, t));
        root[1] = Math.max(surf, c.x[1], rim - 0.05) + 0.015;
        const climb = clamp((rim - root[1]) / 0.15, 0, 0.5);
        const dirV = (a, el, s) => {
          el = clamp(el, 0.17, 0.87);
          return [Math.cos(a) * Math.cos(el) * s, Math.sin(el) * s, Math.sin(a) * Math.cos(el) * s];
        };
        const el0 = Q.range(0.45, 0.68) + climb - 0.1 * fore,
          dur = Q.range(0.06, 0.1),
          t0 = t - 0.03;
        const floor = Math.min(surf, root[1] - 0.03);
        const n = Math.round(Math.min(budget * share, budget * 0.2)),
          nf = 3;
        const fans = [0, 1, 2].map((j) => ({
          a: (j - 1) * Q.range(0.15, 0.28),
          e: (j - 1) * 0.12 + Q.gauss() * 0.06,
          s: Q.range(0.85, 1.05),
          d: Q() * 0.025,
        }));
        const knots = knotsOf(Q, 7);
        for (let j = 0; j < n; j++) {
          const F = fans[j % nf],
            K = knots[j % 7],
            loose = j % 5 === 0,
            q = loose ? Q() : clamp(K.q + Q.gauss() * 0.04, 0, 1);
          const v = dirV(
            az + F.a + K.a + Q.gauss() * (loose ? 0.2 : 0.05),
            el0 + F.e + K.e + 0.18 * (q - 0.3) + Q.gauss() * (loose ? 0.14 : 0.05),
            Math.min(3.2, speed * F.s * K.s * (1.08 - 0.25 * q)),
          );
          const st = [root[0] + Q.gauss() * 0.012, root[1] + Q() * 0.01, root[2] + Q.gauss() * 0.012];
          emit(t0 + F.d + q * dur, st, v, {
            spread: loose ? 0.32 : 0.18,
            size: loose ? 0.022 : 0.014,
            tail: loose ? 0.45 : K.t + 0.08,
            amount: loose ? 0.7 : 0.9,
            powder: j % 3 ? 0 : 1.9 * (1 - 0.7 * q) * (1 - 0.35 * fore),
            mode: 3,
            floor,
          });
        }
        stat.dug += n;
        stat.strokes++;
        for (let j = 0, m = Math.floor(Math.min(lumps * share, lumps * 0.2) + Q()); j < m; j++) {
          const v = dirV(az + (j & 1 ? 1 : -1) * Q.range(0.05, 0.4), el0 + Q.gauss() * 0.2, speed * Q.range(0.6, 1.05));
          later.push([
            t0 - 0.02 + Q() * dur,
            [root[0] + Q.gauss() * 0.015, root[1] + 0.01, root[2] + Q.gauss() * 0.015],
            v,
            plaw(Q, 0.005, 0.017, 1.6) * Math.sqrt(sc),
            { comp: Q.range(0.3, 0.7), gen: 2, root: 1, persist: 0 },
          ]);
        }
      }
    }
  }
  if (imp && !have[1]) {
    const iv = imp.velocity || [1, -2.5, 0],
      isp = len(iv) || 3,
      hs = Math.hypot(iv[0], iv[2]);
    const head = Math.atan2(iv[2], iv[0]),
      obl = clamp(hs / isp, 0, 1),
      str = clamp(imp.strength ?? 1, 0.3, 1.5) * (keepOwn && ext ? (P.ownAmount ?? 1) : 1);
    const cr = [];
    const i0 = Math.max(1, Math.floor((tImp - 0.1) * HZ)),
      i1 = Math.min(NT - 2, Math.ceil((tImp + 0.6) * HZ));
    for (const pr of act)
      for (let i = i0; i < i1; i++) {
        const X = pr.X,
          a = i * 3,
          d0 = H(X[a], X[a + 2]) - X[a + 1],
          d1 = H(X[a + 3], X[a + 5]) - X[a + 4];
        if (d0 <= 0 && d1 > 0) {
          cr.push({ t: i / HZ, x: X[a + 3], z: X[a + 5], s: -velAt(X, i)[1], g: pr.g });
          break;
        }
      }
    stat.crossings = cr.length;
    const fast = cr.filter((c) => c.s > 0.6).sort((a, b) => a.t - b.t);
    const tc = fast.length ? fast[0].t : tImp;
    const early = fast.filter((c) => c.t < tc + 0.22);
    let cx = imp.position[0],
      cz = imp.position[2],
      rim = imp.radius || 0.12;
    if (early.length > 4) {
      cx = early.reduce((s, c) => s + c.x, 0) / early.length;
      cz = early.reduce((s, c) => s + c.z, 0) / early.length;
      const ds = early.map((c) => Math.hypot(c.x - cx, c.z - cz)).sort((a, b) => a - b);
      rim = clamp(ds[Math.floor(ds.length * 0.9)], 0.07, 0.2);
    }
    const ks = clamp(isp / 3, 0.8, 1.2);
    const jet = (rel, e, s, rr, dl) => {
      const a = head + rel,
        px = cx + Math.cos(a) * rr,
        pz = cz + Math.sin(a) * rr;
      return {
        t: tc + dl,
        p: [px, Math.max(H(px, pz), S(px, pz, tc)) + 0.01, pz],
        v: [
          Math.cos(a) * Math.cos(e) * s + iv[0] * 0.15,
          Math.sin(e) * s,
          Math.sin(a) * Math.cos(e) * s + iv[2] * 0.15,
        ],
      };
    };
    const nF = 16;
    let nS = 0;
    for (let j = 0; j < nF; j++) {
      const u = ((j + R()) / nF) * 2 - 1,
        rel = Math.sign(u) * Math.pow(Math.abs(u), 1.1) * 2.6,
        dn = Math.cos(rel);
      const env = 1 - 0.5 * obl * (0.5 - 0.5 * dn),
        w = R.range(0.5, 1.4) * env;
      const e0 = 1.05 - 0.2 * obl * Math.max(dn, 0) + R.gauss() * 0.13,
        s0 = R.range(2.8, 3.8) * ks * env,
        d0 = Math.abs(u) * 0.05 + R() * 0.06,
        dur = R.range(0.06, 0.13);
      const knots = knotsOf(R, 5);
      for (let i = 0, n = Math.round(27 * str * w); i < n; i++, nS++) {
        const K = knots[i % 5],
          loose = i % 4 === 0,
          q = loose ? R() : clamp(K.q + R.gauss() * 0.05, 0, 1),
          dl = d0 + q * dur;
        const J = jet(
          loose ? rel + R.gauss() * 0.25 : rel + K.a * 1.6 + R.gauss() * 0.08,
          e0 + K.e + R.gauss() * 0.1,
          s0 * K.s * (1 - 0.35 * q) * R.range(0.85, 1.12),
          rim * (1.0 + dl * 2.5 + R() * 0.2),
          Math.max(0, dl),
        );
        emit(J.t, J.p, J.v, {
          spread: loose ? 0.32 : 0.15,
          size: loose ? 0.022 : 0.012,
          tail: loose ? 0.55 : K.t + 0.08,
          amount: loose ? 0.7 : 1,
          powder: i % 2 || loose ? 0 : 2.4 * (1 - 0.5 * q) * (0.3 + 0.7 * smoothstep(-0.8, 0.3, dn)),
        });
      }
    }
    stat.impact = nS;
    const big = P.fallbackClumps && !drawsClumps;
    for (let i = 0, n = Math.round((big ? 40 : 12) * str); i < n; i++) {
      const rel = R.gauss() * 1.1,
        r = big ? plaw(R, 0.005, 0.02, 2) : R.range(0.003, Math.max(0.0032, P.midMax));
      src.push({
        ...jet(rel, R.range(0.8, 1.1), R.range(1.5, 2.6) * ks, rim * 0.8, R() * 0.08),
        r,
        comp: R.range(0.2, 0.6),
        kind: 1,
      });
    }
  }
  if (ext && P.spray) {
    const E = snow.ejecta;
    const cdf = new Float64Array(ext),
      kt = [0, 0, 0];
    let total = 0;
    const rads = [];
    const ok = (i) =>
      isFinite(
        E[i * 10] +
          E[i * 10 + 1] +
          E[i * 10 + 2] +
          E[i * 10 + 3] +
          E[i * 10 + 4] +
          E[i * 10 + 5] +
          E[i * 10 + 6] +
          E[i * 10 + 7],
      );
    const kindW = [0.15, 0.3, 0.55],
      kc = [0, 0, 0];
    const kindOf = (o) => {
      const k = clamp(Math.round(E[o + 9]) || 0, 0, 2);
      return k === 0 && inDig(E[o]) ? 2 : k;
    };
    for (let i = 0; i < ext; i++) {
      const o = i * 10;
      if (ok(i)) {
        const r = clamp(E[o + 7], 5e-4, 0.06),
          kind = kindOf(o),
          sp = Math.hypot(E[o + 4], E[o + 5], E[o + 6]);
        cdf[i] =
          (kind === 2 && dig ? lerp(0.25, 1, smoothstep(dig.a, dig.a + 0.25, E[o])) : 1) *
          r *
          (1.3 - 0.6 * clamp(E[o + 8] || 0, 0, 1)) *
          (0.1 + Math.min(sp, 4) ** 2);
        kt[kind] += cdf[i];
        kc[kind]++;
        if (i % Math.max(1, ext >> 10) === 0) rads.push(Math.max(1e-4, E[o + 7]));
      }
    }
    if (!rads.length) rads.push(0.01);
    for (let i = 0; i < ext; i++) {
      const kind = kindOf(i * 10);
      total += kt[kind] > 0 ? (cdf[i] / kt[kind]) * kindW[kind] * Math.min(1, kc[kind] / 40) : 0;
      cdf[i] = total;
    }
    rads.sort((a, b) => a - b);
    const uniformR = rads[Math.floor(rads.length * 0.9)] / rads[Math.floor(rads.length * 0.1)] < 1.8;
    const pick = (u) => {
      const x = u * total;
      let a = 0,
        b = ext - 1;
      while (a < b) {
        const m = (a + b) >> 1;
        if (cdf[m] <= x) a = m + 1;
        else b = m;
      }
      return a * 10;
    };
    const read = (o) => ({
      t: E[o],
      p: [E[o + 1], E[o + 2], E[o + 3]],
      v: [E[o + 4], E[o + 5], E[o + 6]],
      r: clamp(E[o + 7], 5e-4, 0.06),
      comp: clamp(E[o + 8] || 0, 0, 1),
      kind: kindOf(o),
    });
    const lift = (e) => {
      const g = S(e.p[0], e.p[2], e.t);
      if (e.p[1] < g + 0.004) e.p[1] = g + 0.004;
    };
    const scaleK = clamp(ext / 400, 0.35, 1) * (keepOwn ? 0.35 : 1);
    const nFine = total > 0 ? Math.round(1600 * scaleK * P.sprayAmount) : 0,
      nMid = total > 0 ? Math.round((drawsClumps || !P.fallbackClumps ? 40 : 500) * scaleK * P.sprayAmount) : 0;
    const speedOf = (o) => Math.hypot(E[o + 4], E[o + 5], E[o + 6]);
    const nJets = Math.max(1, Math.round(nFine / 4));
    for (let q = 0; q < nJets && nFine; q++) {
      let o = pick((q + 0.5 * R()) / nJets);
      const o2 = pick((q + 0.5 + 0.5 * R()) / nJets);
      if (speedOf(o2) > speedOf(o)) o = o2;
      const e = read(o);
      if (!isFinite(e.t)) continue;
      lift(e);
      const sp = len(e.v),
        fl = Math.min(S(e.p[0], e.p[2], e.t + 0.4), e.p[1]);
      const gain =
          e.kind === 2
            ? Math.min(1.3, Math.max(1, 3 / Math.max(sp, 0.1)))
            : Math.min(e.kind === 1 ? R.range(1.05, 1.35) : R.range(1.0, 1.25), Math.max(1, 3.0 / Math.max(sp, 0.1))),
        dusty = (1 - 0.5 * e.comp) * (0.2 + 0.8 * smoothstep(0.5, 2.0, sp));
      const members = 4;
      for (let k = 0; k < members; k++)
        emit(
          e.t + k * 0.012 + R() * 0.01,
          jit(R, e.p, Math.min(e.r, 0.015) * 0.5),
          scale(jit(R, e.v, 0.04 + 0.04 * sp), gain * (1.1 - 0.1 * k)),
          {
            spread: 0.06 + 0.05 * sp,
            size: clamp(e.r * 0.8, 0.007, 0.014),
            tail: 0.45,
            amount: keepOwn && e.kind === 0 ? 0.4 : e.kind === 2 && keepOwn ? 0.7 : 1,
            powder: k === 0 ? [0.3, 1.0, keepOwn ? 0.35 : 1.0][e.kind] * dusty : 0,
            floor: fl,
            mode: e.kind === 2 ? 3 : 0,
          },
        );
      const per = Math.floor(nMid / nJets + R()),
        top = drawsClumps || !uniformR || !P.fallbackClumps ? P.midMax : e.kind === 1 ? 0.028 : 0.014;
      for (let k = 0; k < per; k++)
        src.push({
          t: e.t + R() * 0.05,
          p: jit(R, e.p, Math.min(e.r, 0.02) * 0.6),
          v: scale(jit(R, e.v, 0.05 + 0.07 * sp), gain * R.range(0.65, 1.05)),
          r: plaw(R, 0.002, top, top > P.midMax ? 2.0 : 1.8),
          comp: e.comp,
          kind: e.kind,
        });
    }
    if (!drawsClumps && !uniformR && P.fallbackClumps) {
      let big = 0;
      for (let i = 0; i < ext; i++) if (E[i * 10 + 7] > P.midMax) big++;
      const keep = Math.min(1, 90 / Math.max(1, big));
      for (let i = 0; i < ext; i++)
        if (E[i * 10 + 7] > P.midMax && ok(i) && R() < keep) {
          const e = read(i * 10);
          e.r = Math.min(e.r, 0.035);
          lift(e);
          src.push(e);
        }
    }
    stat.solver = ext;
    stat.solverKinds = kc.join('/');
  }
  const peaks = [];
  for (let n = 0; n < act.length; n += 5) {
    const pr = act[n];
    if (pr.g === 3) continue;
    let pk = 0;
    for (let i = Math.max(3, Math.floor((tImp + 0.4) * HZ)); i < Math.min(NT - 3, (tImp + 6) * HZ); i += 1) {
      const a = accAt(pr.X, i),
        m = len(a);
      if (m > pk && m < 400) pk = m;
    }
    peaks.push(pk);
  }
  peaks.sort((a, b) => a - b);
  const aRef = clamp(peaks.length ? peaks[Math.floor(peaks.length * 0.7)] : 70, 35, 120);
  const doses = [],
    agit = new Float64Array(NT);
  for (let n = 0; n < act.length; n += 5) {
    const pr = act[n];
    if (pr.g === 3 || pr.g === 4) continue;
    let dd = 0;
    const nq = norm(g3(pr.v, 4));
    for (let i = Math.max(3, Math.floor((tImp + 0.4) * HZ)); i < Math.min(NT - 3, (tImp + 6) * HZ); i++) {
      const a = accAt(pr.X, i);
      if (len(a) < 400) {
        const d = Math.max(0, stressOf(a, skinD(pr.v, i, nq)).dyn - aRef * 0.35) / HZ;
        dd += d;
        agit[i] += d;
      }
    }
    doses.push(dd);
  }
  doses.sort((a, b) => a - b);
  const dose = Math.max(2, doses.length ? doses[Math.floor(doses.length * 0.6)] : 8);
  stat.dose = +dose.toFixed(1);
  for (let i = 1; i < NT; i++) agit[i] = agit[i - 1] + Math.sqrt(agit[i]);
  const agitT = agit[NT - 1] / Math.max(1, doses.length);
  const shakeFrame = (u) => {
    const x = u * agit[NT - 1];
    let a = 0,
      b = NT - 1;
    while (a < b) {
      const m = (a + b) >> 1;
      if (agit[m] < x) a = m + 1;
      else b = m;
    }
    return a;
  };
  const Q2 = rng(seed * 3571 + 9);
  const lastF = () => (agitT > 0.5 ? shakeFrame(Q2.range(0.3, 0.55)) : 0);
  stat.aRef = +aRef.toFixed(1);
  const sites = [],
    axisAt = new Map();
  if (P.coatOn && imp) {
    const deep = new Map(),
      cand = [];
    const i0 = clamp(Math.floor(tImp * HZ), 0, NT - 1),
      i1 = clamp(Math.floor((tImp + 1.6) * HZ), 0, NT - 1);
    let ec = [0, 0, 0];
    for (const e of eyes) ec = add(ec, scale(e, 1 / eyes.length));
    const known = nn && eyes.length,
      fwd = known ? norm([noseC[0] - ec[0], 0, noseC[2] - ec[2]]) : [1, 0, 0];
    for (const pr of act) {
      const g = pr.g;
      if (!(g === 0 || g === 1 || g === 5 || g === 6)) continue;
      let d = 0;
      for (let i = i0; i < i1; i += 5) {
        const a = i * 3;
        d = Math.max(d, H(pr.X[a], pr.X[a + 2]) - pr.X[a + 1]);
      }
      if (d < 0.025) continue;
      deep.set(pr, d);
      const p = g3(pr.v, 0),
        n = norm(g3(pr.v, 4)),
        gap = room(pr.v);
      if (gap < 0.01 * sc) continue;
      const face = isFace(g),
        zone = g === 6 ? 0 : face ? 1 : 2;
      let w;
      if (face) w = smoothstep(-0.1, 0.7, n[1]) + 0.05;
      else {
        const ahead = known ? dot(sub(p, ec), fwd) / sc : -0.15,
          side = 1 - Math.abs(n[1]);
        w =
          (g === 5 ? 0.8 : 0.4) *
            (0.4 + 0.6 * side + 0.5 * Math.max(0, dot(n, fwd))) *
            (1 - smoothstep(0.3, 0.6, n[1])) *
            smoothstep(-0.7, -0.3, n[1]) *
            smoothstep(-0.4, -0.22, ahead) +
          0.02;
      }
      if (zone === 1 && known) w *= 1 - 0.7 * smoothstep(0.03, 0.1, -dot(sub(p, ec), fwd) / sc);
      const lat = dot(n, cross(fwd, [0, 1, 0]));
      cand.push({
        pr,
        p,
        zone,
        side: Math.abs(lat) < 0.35 && face ? 0 : lat > 0 ? 1 : -1,
        w: smoothstep(0.02, 0.1, d) * w * R.range(0.5, 1.3),
      });
    }
    cand.sort((a, b) => b.w - a.w);
    const quota = [3, 4, 6].map((q) => Math.round(q * P.coat)),
      got = [0, 0, 0],
      bal = [0, 0, 0];
    for (const c of cand) {
      if (got[c.zone] >= quota[c.zone] || (c.side && bal[c.zone] === c.side)) continue;
      const sep = [0.025, 0.04, 0.06][c.zone] * sc;
      if (sites.some((o) => len(sub(o.p, c.p)) < sep)) continue;
      bal[c.zone] += c.side;
      got[c.zone]++;
      sites.push(c);
      c.pr.site = c;
      const k = got[c.zone] <= 2 ? 1 : 0.7;
      c.r = [R.range(0.0075, 0.009), R.range(0.01, 0.013), R.range(0.006, 0.008)][c.zone] * k * sc * 1.25;
    }
    for (const [pr, d] of deep) {
      const p = g3(pr.v, 0);
      let best = 0;
      for (const c of sites) best = Math.max(best, 1 - len(sub(c.p, p)) / ((c.zone === 2 ? 0.07 : 0.035) * sc));
      pr.dust = best;
      pr.deep = d;
    }
  }
  stat.sites = sites.length;
  let deepArea = 0;
  for (const pr of act) if (pr.deep) deepArea += pr.area * (isFace(pr.g) ? 2.5 : 0.6);
  const spillK = deepArea > 0 ? (90 * P.coat) / deepArea : 0;
  for (const pr of act) {
    if (!pr.deep && (have[2] || pr.g === 3)) continue;
    const g = pr.g,
      v = pr.v,
      X = pr.X,
      n0 = norm(g3(v, 4));
    const face = isFace(g),
      leg = g === 3;
    const site = pr.site,
      groupHold = R.range(0.75, 1.25);
    const spill =
      P.coatOn && pr.deep ? Math.floor(Math.min(3, pr.area * (face ? 2.5 : 0.6) * spillK * (0.5 + pr.dust)) + R()) : 0;
    let load = 0,
      maxDep = 0,
      wasUnder = false,
      tOut = -1,
      pen = 0;
    let live = [];
    let lastN = n0,
      tShed = -9;
    for (let i = 2; i < NT - 2; i++) {
      const t = i / HZ,
        x = X[i * 3],
        y = X[i * 3 + 1],
        z = X[i * 3 + 2];
      if (!wasUnder && !live.length && i & 3 && maxDep === 0 && y - H(x, z) > 0.12) continue;
      if ((i & 3) === 0 || i === 2) lastN = skinD(v, i, n0);
      const gy = H(x, z),
        dep = gy - (y + lastN[1] * pr.coat * 0.5);
      const dive = t > tImp - 0.1 && t < tImp + 3;
      let contact = dep > 0;
      if (dep > 0 && (hasOff || hasSurf) && !leg && wasUnder && load > 0.3) {
        const sy = S(x, z, t);
        if (sy < gy - 0.03 && y > sy + 0.01 && t > tImp + 0.5) contact = false;
      } else if (dep > 0 && !leg && !wasUnder && t - tShed < 4 && (hasOff || hasSurf)) {
        if (y > S(x, z, t) - 0.01 && S(x, z, t) < gy - 0.03) contact = false;
      }
      if (contact) {
        if (!wasUnder) {
          pen = 0;
          maxDep = 0;
        }
        wasUnder = true;
        maxDep = Math.max(maxDep, dep);
        const vel = velAt(X, i),
          press = Math.max(0, dot(vel, lastN));
        pen = Math.max(pen, press);
        load = Math.min(1, load + (((0.6 + 2.5 * press) * smoothstep(0, 0.03, dep)) / HZ) * 3);
        continue;
      }
      if (wasUnder && dep > -0.005 && dep <= 0) continue;
      const vel = velAt(X, i);
      if (wasUnder) {
        wasUnder = false;
        tOut = t;
        const again = !leg && t - tShed < 4;
        const strength = load * smoothstep(0.004, leg ? 0.06 : 0.05, maxDep) * (leg ? (dive ? 0.8 : 0.5) : 1);
        if (!again && !leg && maxDep > 0.03) tShed = t;
        if (!leg && !again && !have[2] && strength > 0.3 && maxDep > 0.03) {
          const up = smoothstep(-0.6, 0.8, lastN[1]);
          const cnt = (pr.area / (sc * sc)) * (250 + 1500 * up) * strength;
          for (let j = 0, m = Math.floor(cnt + R()); j < m; j++) {
            const ii = Math.min(NT - 2, i + Math.floor(Math.pow(R(), 1.5) * (10 + 25 * up))),
              q = madd(at(X, ii), lastN, pr.coat + 0.004);
            const r = plaw(R, 0.0022, 0.006 + 0.01 * up);
            stat.emerge++;
            if (R() < 0.08)
              src.push({
                t: ii / HZ + R() / HZ,
                p: jit(R, q, 0.008),
                v: jit(R, madd(scale(velAt(X, ii), 0.9), lastN, 0.25), 0.12),
                r: Math.max(r, 0.0035),
                comp: R.range(0.3, 0.8),
                kind: 2,
              });
            if (R() < 0.6)
              (((tagging = 0.3), emit)(ii / HZ, q, madd(scale(velAt(X, ii), 0.8), lastN, 0.2), {
                spread: 0.1,
                size: 0.01,
                tail: 0.4,
                amount: 0.45,
                powder: 0,
              }),
                (tagging = 0));
          }
        }
        if (P.coatOn && pr.deep && dive && !again && !pr.done && (strength > 0.15 || site)) {
          pr.done = true;
          const att = Math.max(0, t - 0.15);
          const mk = (w, r, o) => ({
            w,
            r,
            hgt: coatH(g, D[w * 20 + 3]),
            att,
            hold: aRef * 0.3 * Math.exp(R.gauss() * 0.15),
            dmg: 0,
            creep: 0,
            cap: dose * groupHold * (0.08 + 1.0 * R()),
            n: norm(g3(w, 4)),
            f: g3(w, 8),
            sp: [R.range(1.0, 1.35), R.range(1.0, 1.25), R.range(0.9, 1.1)],
            ...o,
          });
          const pickV = () => pr.vs[Math.floor(R() * pr.vs.length)];
          const chest = !face;
          if (site) {
            const gap = room(v) - 0.003 * sc,
              c = mk(v, Math.min(site.r, gap / 1.2), {});
            c.hgt = c.hgt * (chest ? 1.3 : 1.1) + c.r * 0.25;
            c.cap = dose * groupHold * R.range(0.25, chest ? 0.6 : 0.9);
            c.core = true;
            c.bead = chest ? 1 : 0;
            c.last = lastF();
            live.push(c);
            stat.coat++;
            for (let j = 0; j < (chest ? 6 : 2); j++) {
              const w = pickV();
              if (room(w) < 0.008 * sc) continue;
              live.push(
                mk(w, c.r * (chest ? R.range(0.45, 0.85) : R.range(0.3, 0.5)), {
                  last: c.last,
                  bead: c.bead,
                  cap: c.cap * R.range(0.4, 1.1),
                  ...(chest ? { hgt: coatH(g, D[w * 20 + 3]) * 1.3 } : {}),
                }),
              );
            }
          }
          for (let j = 0; j < spill; j++) {
            const loose = R() < 0.12;
            if (loose) live.push(mk(v, 0, { spill: true, cap: R.range(1, 6), creep: 8 }));
            else if (agitT > 0.5)
              live.push(mk(v, 0, { spill: true, due: shakeFrame(0.04 + 0.65 * Math.pow(R(), 1.25)) }));
          }
          const nd = Math.floor(
            (site ? 3 : pr.dust * (chest ? 1.5 : 0.6) + (face ? 0 : 0.12) * smoothstep(0.05, 0.2, pr.deep)) * P.coat +
              R(),
          );
          for (let j = 0; j < nd; j++) {
            const w = pickV();
            if (room(w) < 0.006 * sc || D[w * 20 + 3] <= 0) continue;
            const last = lastF();
            live.push(
              mk(w, (chest ? R.range(0.04, 0.065) : R.range(0.018, 0.028)) * sc, {
                dustS: R.range(0.45, 0.75) * (chest ? 0.45 : 1) * (site ? 1 : 0.4 + 0.6 * pr.dust),
                last,
                cap: dose * groupHold * (0.1 + 1.1 * R()),
                hgt: coatH(g, D[w * 20 + 3]) * (chest ? 1.5 : 1.2),
              }),
            );
          }
        }
        load *= leg ? 0 : 0.6;
      }
      if (!live.length) continue;
      if (t - tOut < 0.05) continue;
      const a = accAt(X, i);
      if (len(a) > 400) continue;
      const { stat0, dyn } = stressOf(a, lastN);
      for (let j = live.length - 1; j >= 0; j--) {
        const c = live[j];
        if (c.due) {
          if (i < c.due) continue;
          if (i > c.due + 3) {
            live.splice(j, 1);
            continue;
          }
        } else {
          c.dmg += (Math.max(0, dyn - c.hold) + c.creep * (0.4 + stat0 / G)) / HZ;
          if (c.dmg < c.cap && !(c.last && i >= c.last)) continue;
        }
        live.splice(j, 1);
        if (c.dustS) {
          dustDone(c, t);
          continue;
        }
        let vr = vel;
        const thrown = !!c.due || dyn > c.hold || !!(c.last && i >= c.last);
        if (thrown) {
          for (let q = 1; q <= 5; q++) {
            const w = velAt(X, Math.max(1, i - q));
            if (len(w) > len(vr)) vr = w;
          }
          const sp0 = len(vr);
          let vt = madd(vr, lastN, -Math.min(0, dot(vr, lastN)));
          vt = scale(vt, Math.min(1, 1.2 / Math.max(len(vt), 0.1)));
          const rad = flingDir(t, at(X, i), lastN);
          const dir = norm(
            add(add(scale(rad, 1.0), scale(vt, 0.7)), [R.gauss() * 0.5, 0.15 + R.gauss() * 0.2, R.gauss() * 0.5]),
          );
          dir[1] = clamp(dir[1], 0.15, 0.5) + R() * 0.1;
          vr = scale(norm(dir), clamp(1.1 + 0.4 * sp0, 1.3, 2.0) * R.range(0.75, 1.2));
        }
        const q0 = madd(at(X, i), lastN, pr.coat + 0.01);
        if (!c.spill) release(c, i, madd(vr, lastN, thrown ? 0 : 0.2));
        if (thrown && (c.core || c.spill)) {
          stat.flung++;
          const mm = c.core ? 3 : c.spill ? 2 : 1;
          tagging = 1;
          for (let m = 0; m < mm; m++) {
            const q = m / mm,
              ii = Math.min(NT - 2, i + Math.floor(m / 2));
            emit(
              t + m * 0.01,
              madd(at(X, ii), lastN, pr.coat + 0.01),
              scale(jit(R, vr, 0.16), 1.05 - 0.45 * (q * 0.6 + R() * 0.5)),
              {
                spread: 0.15,
                size: 0.009,
                tail: 0.4,
                amount: 0.8,
                powder: m === 0 ? (c.core ? (face ? 1.2 : 0.5) : R() < 0.4 ? 0.8 : 0) : 0,
                quick: true,
              },
            );
          }
          for (let m = 0; m < (c.core ? 2 : Q2() < 0.7 ? 1 : 0); m++) {
            const va = scale(jit(Q2, vr, 0.25), Q2.range(1.0, 1.3));
            va[1] = Math.min(va[1], 1.0);
            emit(t + m * 0.03, q0, va, {
              spread: 0.06,
              size: (Q2() < 0.5 ? -1 : 1) * Q2.range(0.5, 1),
              tail: 0.7,
              amount: 0.6,
              mode: 2,
            });
          }
          tagging = 0;
        } else if (!thrown && !c.bead && (!c.spill || R() < 0.6))
          offCoat(t, q0, jit(R, madd(vel, lastN, 0.15), 0.06), { spread: 0.1, size: 0.008, tail: 0.5, amount: 0.4 });
      }
    }
    for (const c of live)
      if (c.dustS) dustDone(c, NEVER, 0.55);
      else if (!c.spill) release(c, -1);
  }
  if (P.coatOn && imp && nn && eyes.length && sites.length) {
    const Q3 = rng(seed * 4421 + 1),
      ec = scale(
        eyes.reduce((s, e) => add(s, e), [0, 0, 0]),
        1 / eyes.length,
      );
    const fwd = norm([noseC[0] - ec[0], 0, noseC[2] - ec[2]]),
      lat = cross(fwd, [0, 1, 0]);
    const i0 = Math.floor((tImp + 0.2) * HZ),
      i1 = Math.min(NT - 1, Math.floor((tImp + 1.2) * HZ));
    const groups = [[], [], []];
    for (const pr of act) {
      const g = pr.g;
      if (!(isFace(g) || g === 3) || D[pr.v * 20 + 3] <= 0) continue;
      const p = g3(pr.v, 0),
        n = norm(g3(pr.v, 4)),
        ahead = dot(sub(p, ec), fwd) / sc,
        sd = dot(n, lat);
      const grp =
        g === 6
          ? n[1] > 0.1 && room(pr.v) > 0.012 * sc
            ? 0
            : -1
          : g === 1
            ? ahead > -0.08 &&
              ahead < 0.01 &&
              p[1] < ec[1] - 0.008 * sc &&
              Math.abs(sd) > 0.5 &&
              room(pr.v) > 0.014 * sc
              ? 1
              : -1
            : ahead > -0.4 && p[1] > ymin + 0.14 * sc && p[1] < ymin + 0.26 * sc && Math.abs(sd) > 0.5
              ? 2
              : -1;
      if (grp < 0) continue;
      let d = 0;
      for (let i = i0; i < i1; i += 6) {
        const a = i * 3;
        d = Math.max(d, H(pr.X[a], pr.X[a + 2]) - pr.X[a + 1]);
      }
      if (d > 0.04) groups[grp].push({ pr, p, sd: dot(sub(p, ec), lat) < 0 ? -1 : 1, w: Q3() });
    }
    const att = dig ? dig.a - 0.1 : tImp + 0.7;
    stat.linger = 0;
    groups.forEach((G, gi) => {
      G.sort((a, b) => b.w - a.w);
      const pick = gi === 0 ? G.slice(0, 1) : [1, -1].map((s) => G.find((c) => c.sd === s)).filter(Boolean);
      for (const c of pick) {
        const r0 = [0.0042, 0.005, 0.0042][gi] * sc,
          spread = [0.013, 0.016, 0.04][gi] * sc;
        const near = [];
        for (const o of G)
          if (len(sub(o.p, c.p)) < spread * 1.5)
            for (const w of o.pr.vs)
              if (len(sub(g3(w, 0), c.p)) < spread && D[w * 20 + 3] > 0 && room(w) > r0 * 2) near.push(w);
        if (!near.length) continue;
        for (let j = 0; j < [4, 5, 4][gi]; j++) {
          const w = near[Math.floor(Q3() * near.length)],
            r = r0 * (j === 0 ? 1 : Q3.range(0.45, 0.85)),
            f = g3(w, 8);
          clumps.push({
            t0: NEVER,
            p: [0, 0, 0],
            v: [0, 0, 0],
            k: 1,
            r,
            comp: 0.4,
            tl: NEVER,
            end: NEVER,
            att,
            vi: w,
            off: [0, coatH(c.pr.g, D[w * 20 + 3]) * 1.1, 0],
            fwd: len(f) > 0.1 ? norm(f) : [1, 0, 0],
            q: [0, 0, 0, 1],
            ax: [0, 1, 0],
            rate: 0,
            sp: [Q3.range(0.9, 1.2), Q3.range(0.9, 1.1), Q3.range(0.9, 1.1)],
            seed: Q3(),
            flat: 0,
            bead: 1,
          });
          stat.linger++;
        }
      }
    });
  }
  function flingDir(t, p, n) {
    const key = Math.round(t * 20);
    let ax = axisAt.get(key);
    if (!ax) {
      const e = fox.evaluate(key / 20) || {},
        a = e.com || e.root || p,
        b = e.head || p;
      ax = { a: [...a], d: sub(b, a) };
      axisAt.set(key, ax);
    }
    const l2 = dot(ax.d, ax.d),
      o = madd(ax.a, ax.d, l2 > 1e-6 ? clamp(dot(sub(p, ax.a), ax.d) / l2, 0, 1) : 0),
      r = sub(p, o);
    return norm(add(len(r) > 1e-3 ? norm(r) : n, scale(n, 0.6)));
  }
  function dustDone(c, end, k = 1) {
    dust.push(c.w, c.att, end, c.hgt + 0.001 * sc, c.r, c.r * R.range(0.35, 0.5), c.dustS * k, R());
  }
  function crumbOff(c) {
    return [R.gauss() * 0.0015 * sc, c.hgt, R.gauss() * 0.0012 * sc];
  }
  function release(c, i, vel) {
    const off = crumbOff(c),
      seed = R(),
      fwd = len(c.f) > 0.1 ? norm(c.f) : [1, 0, 0];
    if (i < 0) {
      clumps.push({
        t0: NEVER,
        p: [0, 0, 0],
        v: [0, 0, 0],
        k: 1,
        r: c.r,
        comp: 0.4,
        tl: NEVER,
        end: NEVER,
        att: c.att,
        vi: c.w,
        off,
        fwd,
        q: [0, 0, 0, 1],
        ax: [0, 1, 0],
        rate: 0,
        sp: c.sp,
        seed,
        flat: 0,
        bead: c.bead,
      });
      return;
    }
    stat.released++;
    const n = skinD(c.w, i, c.n),
      f = skinD(c.w, i, fwd),
      fx = norm(madd(f, n, -dot(f, n))),
      fz = cross(fx, n),
      p = madd(madd(madd(skinP(c.w, i, [0, 0, 0]), fx, off[0]), n, off[1]), fz, off[2]);
    const sp = len(vel),
      v = jit(R, madd(vel, n, 0.15), 0.05 + 0.08 * sp);
    fly(i / HZ, p, v, c.r, {
      vi: c.w,
      att: c.att,
      off,
      fwd,
      q: basis(n, f),
      sp: c.sp,
      seed,
      comp: 0.4,
      gen: 2,
      persist: 0.01,
      rate: 3 + 6 * sp,
    }).bead = c.bead;
  }
  for (const s of src) {
    const r = !P.fallbackClumps || drawsClumps ? Math.min(s.r, P.midMax) : s.r;
    fly(s.t, s.p, s.v, r, {
      comp: s.comp,
      gen: r <= 0.006 ? 2 : 0,
      root: 1,
      persist: r > 0.008 ? 0.8 : s.kind === 1 ? 0.2 : 0.03,
    });
  }
  for (const l of later) fly(...l);
  let coat = null;
  if (P.coatOn && P.balance !== false && (world.fxCoat || world.fxCoatLoad)) {
    try {
      coat = coatLoad(world);
    } catch (err) {
      console.warn('snow coat load failed', err?.stack || err);
    }
  }
  for (const name of [].concat(P.gens || [])) {
    const g = GENERATORS[name];
    if (!g) continue;
    const keep = (arr, pred) => {
      let w = 0;
      for (const x of arr) if (pred(x)) arr[w++] = x;
      arr.length = w;
    };
    const had = new Set(emits),
      hadC = new Set(clumps),
      ret = P.retain?.[name];
    try {
      g({
        world,
        fox,
        seed,
        duration,
        P,
        rng,
        events: fxEvents(world, duration),
        coat,
        H,
        S,
        HZ,
        NT,
        sc,
        imp,
        tImp,
        dig,
        inDig,
        act,
        probes,
        at,
        velAt,
        accAt,
        skinP: (v, i) => skinP(v, Math.max(0, Math.min(NT - 1, i | 0)), [0, 0, 0]),
        skinD: (v, i, d) => skinD(v, Math.max(0, Math.min(NT - 1, i | 0)), d),
        g3,
        reg,
        room,
        eyes,
        noseC,
        ymin,
        aRef,
        agit,
        agitT,
        shakeFrame,
        flingDir: (...a) => flingDir(...a),
        coatH,
        D,
        NV,
        area,
        NEVER,
        emit,
        fly: (...a) => fly(...a),
        emits,
        clumps,
        dust,
        stat,
        keep,
      });
    } catch (err) {
      console.warn('snowair gen ' + name + ' failed', err?.stack || err);
    }
    if (ret && (ret[0] > 0 || ret[1] > 0)) {
      const now = new Set(emits),
        nowC = new Set(clumps);
      let acc = 0;
      for (const e of had)
        if (!now.has(e)) {
          e[10] *= ret[0];
          e[11] *= ret[1];
          emits.push(e);
        }
      for (const c of hadC)
        if (!nowC.has(c)) {
          acc += ret[2] ?? ret[0];
          if (acc >= 1) {
            acc -= 1;
            clumps.push(c);
          }
        }
    }
    const [tg, tp] = P.trim?.[name] || [1, 1],
      evs = world.fxEvents,
      loose = evs?.source === 'physics';
    for (const e of emits)
      if (!had.has(e)) {
        if (name.startsWith('shed')) e.coat = 1;
        const k = loose && !name.startsWith('shed') ? evs.ground(e[0], e[2]).loose : 1;
        e[10] = Math.min(1, e[10] * tg * k);
        e[11] *= tp * k;
      }
  }
  if (coat) {
    balanceCoat(coat, { P, seed, emits, emit, HZ, NT, D, S, stat, skinP, skinD });
    world.fxCoatLive?.refresh?.();
    if (!world.fxCoatLive?.active)
      for (let i = 0; i < dust.length; i += 8) {
        const o = dust[i] * 20,
          p = coat.near(D[o], D[o + 1], D[o + 2]);
        if (p < 0 || coat.peak[p] < 0.1) continue;
        const end = coat.dropTime(p, dust[i + 1], 0.25 + 0.5 * ((dust[i + 7] * 7.31) % 1));
        if (end > dust[i + 1] + 0.1) dust[i + 2] = end;
        else if (end < 0) dust[i + 2] = NEVER;
      }
  }
  globalThis.__follow?.cap?.({ world, fox, imp, tImp, emits, clumps, stat, events: world.fxEvents });
  try {
    shapeBurst({ world, imp, tImp, emits, stat, P, rng, seed, H });
  } catch (err) {
    console.warn('snowair cores failed', err?.stack || err);
  }
  if (world.fxCoatLive?.active && (P.keepDecals ?? 0) < 1) {
    dust.length = 0;
    const keepC = P.keepCrumbs ?? 0.5;
    let w = 0;
    for (const c of clumps) {
      if (c.vi >= 0 && c.att < c.t0) {
        if (!(c.seed < keepC)) {
          if (c.t0 >= NEVER) continue;
          c.att = c.t0;
          c.vi = -1;
          c.r *= 0.6;
        } else if (!c.bead || c.seed > keepC * 0.6) {
          if (c.t0 >= NEVER) continue;
          c.att = c.t0;
          c.vi = -1;
          c.r *= 0.6;
        } else c.r *= 0.7;
      }
      clumps[w++] = c;
    }
    clumps.length = w;
    stat.inFur = true;
  }
  sharedLinks.sharedSnow?.solid?.(clumps);
  const C = new Float32Array(Math.max(1, clumps.length) * CLUMP_F);
  clumps.forEach((c, i) => {
    const o = i * CLUMP_F,
      m = Math.cbrt(c.sp[0] * c.sp[1] * c.sp[2]);
    C.set(
      [
        ...c.p,
        c.t0,
        ...c.v,
        c.k,
        c.r,
        c.tl,
        c.end,
        c.vi,
        ...c.off,
        c.att,
        ...c.q,
        ...c.ax,
        c.rate,
        ...c.fwd,
        c.seed,
        c.sp[0] / m,
        c.sp[1] / m,
        c.sp[2] / m,
        Math.floor(c.comp * 100) +
          (c.child ? 200 : 0) +
          (c.fade ? 400 : 0) +
          (c.flat > 0.55 ? 800 : 0) +
          (c.bead ? 1600 : 0),
      ],
      o,
    );
  });
  emits.sort((a, b) => a[3] - b[3]);
  {
    const acc = new Map();
    for (const e of emits) {
      const b = Math.floor(e[3] * 4);
      acc.set(b, (acc.get(b) || 0) + 1);
    }
    const live = (b) => {
      let s = 0;
      for (let k = -4; k <= 4; k++) s += acc.get(b + k) || 0;
      return s;
    };
    let w = 0;
    for (const e of emits) {
      const f = Math.min(1, 1500 / live(Math.floor(e[3] * 4)));
      if (f >= 1 || R() < f) {
        e[11] /= Math.max(f, 0.4);
        emits[w++] = e;
      }
    }
    emits.length = w;
  }
  const E = new Float32Array(Math.max(1, emits.length) * EMIT_F),
    ET = new Float32Array(emits.length);
  emits.forEach((e, i) => {
    ET[i] = e[3];
    const am = Math.round(clamp(e[10], 0, 1) * 255),
      pw = Math.round(clamp(e[11], 0, 8) * 100);
    E.set(
      [e[0], e[1], e[2], e[3], e[4], e[5], e[6], e[7], e[8], e[9], am + pw * 256 + (e[13] || 0) * 1048576, e[12]],
      i * EMIT_F,
    );
  });
  stat.clumps = clumps.length;
  stat.emitters = emits.length;
  stat.cache = cache.size;
  stat.dust = dust.length / 8;
  const main = imp ? [tImp - 0.6, tImp + 4.5] : null;
  return {
    main,
    dust: Float32Array.from(dust.length ? dust : [0, 1e4, 0, 0, 0, 0, 0, 0]),
    C,
    nC: clumps.length,
    E,
    ET,
    nE: emits.length,
    stat,
    src,
  };
}
