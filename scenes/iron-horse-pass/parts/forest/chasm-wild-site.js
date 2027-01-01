//
//
import { CHASM } from '../../world/geo/chasm.js';
import * as V from '../../world/geo/vast.js';
import { eastW, seamDist, seamX } from '../../world/geo/forge-seam.js';
import * as FILM from '../../shots.js';
import * as STAGE from '../../vista/stage.js';
import { clamp, sat, mix, ss, Field, skirt } from './snoise.js';
import { camera } from './vista.js';

export { CHASM, eastW, seamDist };

//
const maybe = async (f) => {
  try {
    return await import(new URL(f, import.meta.url).href);
  } catch {
    return null;
  }
};
const LANDM = await maybe('../../world/geo/chasm-land.js'),
  SIDEM = await maybe('../water/chasm-water-side.js'),
  CLEARM = await maybe('./chasm-clear.js');

//
const PLANNED = [
  [16.1, [-60.9, -0.1, 98], [-62.3, -2.2, 8.5], 28.4, 16],
  [17.25, [-60.1, -0.9, 98.7], [-58.1, -2.7, 6.6], 28.4, 16],
  [18.4, [-59.1, -1.9, 99.4], [-54.3, -3.2, 4.5], 28.4, 16],
  [18.6, [40.2, -59.8, 190.8], [4.4, -39.3, -9.8], 45.7, 18.5],
  [20.4, [30.9, -54.7, 206.4], [5.9, -42.2, -9.7], 45.7, 18.5],
  [22.2, [21.2, -50.2, 220], [7.4, -44.9, -9.6], 45.7, 18.5],
  [22.4, [27.4, -6, 23.4], [-10.1, 3.4, 2.9], 21.2, 22.3],
  [23.5, [33.4, -5.2, 21], [-2.1, 3.5, 1.5], 21.2, 22.3],
  [24.6, [39.4, -4.4, 18.5], [5.9, 3.6, 0.1], 21.2, 22.3],
  [24.8, [-33.6, 28.5, 145.6], [52.4, -14.2, -11], 51.5, 24.7],
  [25.75, [-32.8, 34.1, 166.2], [53.5, -14, -11.2], 51.5, 24.7],
  [26.7, [-30.3, 39.5, 186.3], [54.7, -13.6, -11.4], 51.5, 24.7],
  [26.9, [67.5, 27.3, 134.5], [21.3, -7.2, -1.1], 52.6, 26.8],
  [28.5, [84.8, 48.1, 211.9], [26.2, 7.5, -5.4], 52.6, 26.8],
  [30.1, [96.9, 71.2, 290.4], [37.7, 28.1, -11.8], 52.6, 26.8],
  [31.7, [104.3, 95.7, 366.4], [49.1, 48.7, -17.6], 52.6, 26.8],
  [33.3, [107.4, 113.6, 418.6], [50.9, 61.1, -20.5], 52.6, 26.8],
  [34.9, [108, 119.8, 436.6], [51.6, 65.9, -21.6], 52.6, 26.8],
];

const cache = new WeakMap();
export function wildSite(ctx, parts) {
  const T = ctx.terrain;
  if (!T?.heightAt || !CHASM.on || !(+(ctx.param?.('chasmwild', 1) ?? 1) > 0)) return null;
  const key = ctx.engine || ctx.works || T;
  let S = cache.get(key);
  if (!S) {
    const t0 = performance.now();
    S = make(ctx);
    S.ms = performance.now() - t0;
    cache.set(key, S);
  }
  S.survey(ctx.works, parts);
  return S;
}

function make(ctx) {
  const T = ctx.terrain,
    L = ctx.layout,
    C = CHASM,
    X = V.CROSS || {};
  const riverX = V.riverX,
    riverY = V.riverY,
    riverHalf = V.riverHalf;
  const top = T.rockTopAt || (() => null);
  const H = (x, z) => {
    const r = top(x, z);
    return r != null && Number.isFinite(r) ? r : T.heightAt(x, z);
  };
  const water = (x, z) => {
    const w = T.waterAt?.(x, z);
    return w == null ? null : typeof w === 'number' ? w : w.y;
  };
  const [ox, oy, oz] = L.trackPos(C.riverS);
  //
  const s0 = -160,
    s1 = Math.min(L.TRACK_S_MAX ?? 300, 320),
    rows = [];
  for (let s = s0; s <= s1; s += 2) {
    const p = L.trackPos(s),
      d = L.trackTangent(s),
      l = Math.hypot(d[0], d[2]) || 1;
    rows.push([s, p[0], p[1], p[2], d[0] / l, d[2] / l]);
  }
  const at = (s, lat, up = 0) => Array.from(L.trackAt(clamp(s, L.TRACK_S_MIN ?? -600, L.TRACK_S_MAX ?? 300), lat, up));
  const N = 256,
    HALF = 384,
    F = new Field(N, HALF, 0, Math.round(ox + 60), Math.round(oz + 60));
  const near = new Int16Array(64 * 64).fill(-1),
    nc = (2 * HALF) / 64,
    RX = Float64Array.from(rows, (r) => r[1]),
    RZ = Float64Array.from(rows, (r) => r[3]),
    NRW = rows.length;
  const tr = { s: 0, lat: 0, d: 0, y: 0, ux: 1, uz: 0 };
  const track = (x, z) => {
    const i = clamp(((x - F.x0) / nc) | 0, 0, 63),
      j = clamp(((z - F.z0) / nc) | 0, 0, 63);
    let c = near[j * 64 + i],
      b = 1e18;
    if (c < 0) {
      const cx = F.x0 + (i + 0.5) * nc,
        cz = F.z0 + (j + 0.5) * nc;
      c = 0;
      for (let r = 0; r < NRW; r += 3) {
        const ex = RX[r] - cx,
          ez = RZ[r] - cz,
          d = ex * ex + ez * ez;
        if (d < b) {
          b = d;
          c = r;
        }
      }
      near[j * 64 + i] = c;
      b = 1e18;
    }
    let ri = c;
    for (let q = Math.max(0, c - 10), e = Math.min(NRW - 1, c + 10); q <= e; q++) {
      const ex = RX[q] - x,
        ez = RZ[q] - z,
        d = ex * ex + ez * ez;
      if (d < b) {
        b = d;
        ri = q;
      }
    }
    const r = rows[ri];
    const ex = x - r[1],
      ez = z - r[3],
      al = ex * r[4] + ez * r[5];
    tr.s = r[0] + al;
    tr.lat = -ex * r[5] + ez * r[4];
    tr.d = Math.abs(tr.lat);
    tr.y = r[2];
    tr.ux = r[4];
    tr.uz = r[5];
    return tr;
  };
  //
  const G = F.d,
    WD = new Float32Array(N * N).fill(1e4),
    WY = new Float32Array(N * N).fill(-1e4);
  for (let j = 0; j < N; j++) {
    const z = F.z0 + (j + 0.5) * F.c,
      rx = riverX(z),
      rh = riverHalf(z) + 30;
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        x = F.x0 + (i + 0.5) * F.c;
      G[k] = H(x, z);
      if (Math.abs(x - rx) < rh) {
        const w = water(x, z);
        if (w != null && w > G[k] - 0.3) {
          WD[k] = 0;
          WY[k] = w;
        }
      }
    }
  }
  const c1 = F.c,
    c2 = F.c * 1.414;
  for (const dir of [1, -1]) {
    const o1 = -dir,
      o2 = -dir * N;
    for (let jj = 1; jj < N - 1; jj++)
      for (let ii = 1; ii < N - 1; ii++) {
        const k = dir > 0 ? jj * N + ii : (N - 1 - jj) * N + N - 1 - ii;
        let v = WD[k],
          q = -1;
        if (WD[k + o1] + c1 < v) {
          v = WD[k + o1] + c1;
          q = k + o1;
        }
        if (WD[k + o2] + c1 < v) {
          v = WD[k + o2] + c1;
          q = k + o2;
        }
        if (WD[k + o2 + o1] + c2 < v) {
          v = WD[k + o2 + o1] + c2;
          q = k + o2 + o1;
        }
        if (WD[k + o2 - o1] + c2 < v) {
          v = WD[k + o2 - o1] + c2;
          q = k + o2 - o1;
        }
        if (q >= 0) {
          WD[k] = v;
          WY[k] = WY[q];
        }
      }
  }
  const gAt = (x, z) => (F.inside(x, z) ? F.at(x, z) : H(x, z));
  const shore = (x, z) => (F.inside(x, z) ? WD[F.idx(x, z)] : Math.max(0, Math.abs(x - riverX(z)) - riverHalf(z)));
  const level = (x, z) => {
    const w = F.inside(x, z) ? WY[F.idx(x, z)] : -1e4;
    return w > -9e3 ? w : riverY(z);
  };
  const grad = (x, z, e = 2) => [(H(x + e, z) - H(x - e, z)) / (2 * e), (H(x, z + e) - H(x, z - e)) / (2 * e)];
  const slope = (x, z, e = 2) => Math.hypot(H(x + e, z) - H(x - e, z), H(x, z + e) - H(x, z - e)) / (2 * e);
  //
  const falls = (T.falls?.length ? T.falls : X.FALLS || []).map((f, i) => ({ ...f, plan: C.falls[i] || C.falls[0] }));
  const spray = (x, y, z) => {
    let m = 0;
    for (const f of falls) {
      const k = clamp(f.drop / 30, 0.5, 1),
        d = impact(f, x, y, z) / k;
      m = Math.max(m, ss(16, 30, d) * (1 - ss(60, 95, d)));
    }
    return m;
  };
  //
  function impact(f, x, y, z) {
    const dx = Math.max(0, Math.abs(x - f.foot[0]) - f.halfWidth * 0.6),
      dz = z - f.foot[2],
      dy = Math.max(0, y - f.foot[1] - f.drop);
    return Math.hypot(dx, dz < 0 ? dz * 1.6 : dz * 0.8, dy * 1.2);
  }
  //
  const scour = (x, y, z) => {
    let m = 0;
    for (const f of falls) m = Math.max(m, 1 - ss(14, 26, impact(f, x, y, z) / clamp(f.drop / 30, 0.5, 1)));
    return m;
  };
  //
  const cams = [],
    early = [];
  const mkc = (t, p, q, fov, shot) => {
    const c = camera({ t, p: Array.from(p), q: Array.from(q), fov });
    c.shot = shot;
    c.front = L.trainFrontS(t);
    return c;
  };
  const live = [];
  try {
    for (const S of FILM.FILM_SHOTS || []) {
      const late = S.t0 >= 15.9,
        n = !late ? 3 : S.t1 - S.t0 > 6 ? 5 : 3;
      for (let k = 0; k < n; k++) {
        const t = mix(S.t0 + 0.15, S.t1 - 0.15, k / (n - 1)),
          c = FILM.filmCamera(t);
        if (c?.position) {
          const m = mkc(t, c.position, c.target, c.fovY || S.fov || 40, S.t0);
          m.open = !!(S.team === 'chasm' && S.open);
          (late ? live : early).push(m);
        }
      }
    }
  } catch {}
  //
  const recut = live.some((c) => c.t > 19 && c.t < 27 && c.p[1] < oy - 10);
  const planned = () =>
    PLANNED.map(([t, p, q, f, s]) => {
      const m = mkc(t, p, q, f, s);
      m.open = Math.hypot(p[0] - ox, p[2] - oz) > 60 && t > 18.5;
      return m;
    });
  const isLow = (c) => c.p[1] < oy - 25 && c.p[2] > oz + 60 && Math.hypot(c.p[0] - ox, c.p[2] - oz) < 320;
  if (recut) {
    cams.push(...live);
    //
    if (!live.some(isLow))
      for (const m of planned())
        if (isLow(m)) {
          m.shot = -1;
          cams.push(m);
        }
  } else cams.push(...planned());
  for (const c of cams) {
    const d = Math.hypot(c.p[0] - ox, c.p[2] - oz),
      n = cams.filter((o) => o.shot === c.shot).length;
    c.low = isLow(c);
    c.wide = d > 140 || c.low || c.open || (d > 85 && c.p[2] > oz + 60 && c.t > 22);
    c.w = (c.wide ? (c.p[1] < oy ? 1.6 : 1.4) : 0.6) / n;
  }
  const wide = cams.filter((c) => c.wide),
    lows = wide.filter((c) => c.low).length ? wide.filter((c) => c.low) : wide.filter((c) => c.p[1] < oy),
    hero = lows[1] || lows[0] || wide[0] || cams[0];
  const finale = wide.filter((c) => c.p[1] >= oy);
  const hidden = (p, x, y, z, slack = 1.5) => {
    const px0 = p[0],
      py0 = p[1] + slack,
      pz0 = p[2],
      dx = x - px0,
      dy = y - p[1],
      dz = z - pz0,
      l = Math.sqrt(dx * dx + dz * dz),
      il = 1 / l;
    const fx0 = F.x0,
      fz0 = F.z0,
      fw = 2 * HALF,
      inv = F.inv;
    for (let s = 6; s < l - 6; s += 4 + s * 0.04) {
      const u = s * il,
        a = px0 + dx * u - fx0,
        b = pz0 + dz * u - fz0;
      const g = a >= 0 && b >= 0 && a < fw && b < fw ? G[((b * inv) | 0) * N + ((a * inv) | 0)] : H(a + fx0, b + fz0);
      if (g > py0 + dy * u) return true;
    }
    return false;
  };
  const look = cams.filter((c, i) => i % 2 === 0 || c === hero);
  //
  const seen = (x, y, z, list = look) => {
    let v = 0;
    for (const c of list) {
      const q = c.proj(x, y, z);
      if (!q || Math.abs(q.x) > 1 || Math.abs(q.y) > 1) continue;
      const k = c.w * (1 - 0.7 * ss(0.65, 1, Math.abs(q.x))) * (1 - 0.5 * ss(0.75, 1, Math.abs(q.y)));
      if (k > 0 && !hidden(c.p, x, y, z)) v += k;
    }
    return v;
  };
  const px = (c, x, y, z, h, m = 1.05) => {
    const q = c.proj(x, y + h * 0.5, z);
    return q && Math.abs(q.x) < m && Math.abs(q.y) < m + 0.15 ? (h * 540) / c.th / q.w : 0;
  };
  const earlyPx = (x, y, z, h) => {
    let b = 0;
    for (const c of early) {
      const s = px(c, x, y, z, h);
      if (s > b && !hidden(c.p, x, y + h * 0.8, z, 3)) b = s;
    }
    return b;
  };
  const latePx = (x, y, z, h) => {
    let b = 0;
    for (const c of look) b = Math.max(b, px(c, x, y, z, h, 1.15));
    return b;
  };
  //
  //
  const earlyEyes = [];
  for (const M of [FILM, STAGE])
    try {
      for (const S of M.FILM_SHOTS || []) {
        if (S.t0 >= 15.9) continue;
        const t1 = Math.min(S.t1, 16),
          n = clamp(Math.ceil((t1 - S.t0) / 0.5), 3, 10);
        for (let k = 0; k <= n; k++) {
          const t = mix(S.t0 + 0.02, t1 - 0.02, k / n),
            c = M.filmCamera(t);
          if (!c?.position) continue;
          const m = camera({ t, p: Array.from(c.position), q: Array.from(c.target), fov: c.fovY || S.fov || 40 });
          if (
            !earlyEyes.some(
              (e) =>
                Math.hypot(e.p[0] - m.p[0], e.p[1] - m.p[1], e.p[2] - m.p[2]) < 2.5 &&
                e.f[0] * m.f[0] + e.f[1] * m.f[1] + e.f[2] * m.f[2] > 0.999,
            )
          )
            earlyEyes.push(m);
        }
      }
    } catch {}
  const EN = 128,
    EC = (2 * HALF) / EN,
    ET = new Float32Array(EN * EN).fill(1e4);
  {
    const NB = 240,
      span = 1.08,
      D = 4,
      NR = 180,
      hor = new Float32Array(NB * NR),
      I0 = new Int16Array(EN),
      EG = new Float32Array(EN * EN);
    for (let j = 0; j < EN; j++) {
      const z = F.z0 + (j + 0.5) * EC,
        sx = seamX(z) - 10;
      let i0 = 0;
      while (i0 < EN && F.x0 + (i0 + 0.5) * EC < sx) i0++;
      I0[j] = i0;
      for (let i = i0; i < EN; i++) EG[j * EN + i] = gAt(F.x0 + (i + 0.5) * EC, z);
    }
    const fx0 = F.x0,
      fz0 = F.z0,
      fw = 2 * HALF,
      inv = F.inv,
      TAU = 6.283185;
    for (const c of earlyEyes) {
      const half = Math.min(1.5, Math.atan(c.tw * span) + 0.03),
        a0 = c.az - half,
        da = (2 * half) / NB,
        cx0 = c.p[0],
        cy0 = c.p[1],
        cz0 = c.p[2];
      const hl = Math.hypot(c.f[0], c.f[2]) || 1e-6,
        fwx = c.f[0] / hl,
        fwz = c.f[2] / hl,
        tLo = Math.tan(c.pitch + Math.atan(-1.04 * c.th)),
        tHi = Math.tan(c.pitch + Math.atan(1.1 * c.th));
      const mx = Math.cos(c.az),
        mz = Math.sin(c.az),
        cmin = Math.cos(half) - 0.01;
      for (let b = 0; b < NB; b++) {
        const a = a0 + (b + 0.5) * da,
          cx = Math.cos(a) * D,
          cz = Math.sin(a) * D,
          o = b * NR;
        let m = -1e9;
        for (let r = 0; r < NR; r++) {
          hor[o + r] = m;
          if (r < 2) continue;
          const u = cx0 + cx * (r + 0.5) - fx0,
            v = cz0 + cz * (r + 0.5) - fz0;
          if (u >= 0 && v >= 0 && u < fw && v < fw) {
            const s = (G[((v * inv) | 0) * N + ((u * inv) | 0)] - 0.5 - cy0) / ((r + 0.5) * D);
            if (s > m) m = s;
          }
        }
      }
      for (let j = 0; j < EN; j++) {
        const dz = fz0 + (j + 0.5) * EC - cz0;
        for (let i = I0[j]; i < EN; i++) {
          const dx = fx0 + (i + 0.5) * EC - cx0,
            d2 = dx * dx + dz * dz;
          if (d2 > 196 && dx * mx + dz * mz < cmin * Math.sqrt(d2)) continue;
          const d = Math.sqrt(d2),
            k = j * EN + i,
            g = EG[k];
          let y;
          if (d < 14) y = g - 5;
          else {
            let rel = (Math.atan2(dz, dx) - a0) % TAU;
            if (rel < 0) rel += TAU;
            if (rel > 2 * half) continue;
            const b = clamp((rel / da) | 0, 0, NB - 1),
              r = Math.min(NR - 1, ((d - 2) / D) | 0),
              s = hor[b * NR + r],
              w = dx * fwx + dz * fwz;
            y = Math.max(g - 1, cy0 + s * d, cy0 + w * tLo);
            if (y > cy0 + w * tHi) continue;
          }
          if (y < ET[k]) ET[k] = y;
        }
      }
    }
  }
  const earlyTop = (x, z) => {
    if (!F.inside(x, z)) return -1e4;
    const i = clamp(((x - F.x0) / EC) | 0, 0, EN - 1),
      j = clamp(((z - F.z0) / EC) | 0, 0, EN - 1);
    return ET[j * EN + i];
  };
  //
  const seenEarly = (x, y, z, h) => y + h > earlyTop(x, z);
  //
  const env = { s0: C.s0 - 10, n: Math.ceil((C.s1 - C.s0 + 20) / 2), y0: oy - 130, m: 70, d: null };
  env.d = new Float32Array(env.n * env.m);
  const put = (s, y, w) => {
    const i = Math.floor((s - env.s0) / 2),
      j = clamp(Math.floor((y - env.y0) / 2), 0, env.m - 1);
    for (let a = Math.max(0, i - 1); a <= Math.min(env.n - 1, i + 1); a++) {
      const k = a * env.m + j;
      if (w > env.d[k]) env.d[k] = w;
    }
  };
  const mark = (x, y, z, r) => {
    const q = track(x, z);
    if (q.d < 30) put(q.s, y, q.d + r);
  };
  let envDone = false;
  const survey = (W, parts) => {
    if (envDone) return;
    envDone = true;
    if (parts)
      for (let i = 0; i < parts.length; i += 2) {
        const p = parts[i];
        if (!p.hero || p.track || !p.c || p.L < 1.5) continue;
        const q = track(p.c[0], p.c[2]);
        if (q.d < 24) {
          const e = (Math.abs(p.ax[0] * -q.uz + p.ax[2] * q.ux) * p.L) / 2;
          put(q.s, p.c[1], Math.min(22, q.d + e));
        }
      }
    for (let s = C.s0; s <= C.s1; s += 2) put(s, L.trackPos(s)[1] - 2, 3);
    for (let s = C.span[0]; s <= C.span[1]; s += 2) put(s, L.trackPos(s)[1] - C.span[2] - 1, 3.5);
    for (const tw of [C.towerW, C.towerE])
      for (let s = tw[0]; s <= tw[1]; s += 2) {
        const ry = L.trackPos(s)[1];
        for (let u = tw[2]; u <= 0; u += 2) put(s, ry + u, 3 + ((tw[3] - 3) * 0.9 * u) / tw[2]);
      }
    for (const b of W?.bents || [])
      if (b.height > 0) {
        const ry = L.trackPos(b.s)[1];
        for (let u = 0; u <= b.height; u += 2) put(b.s, ry - u, 2.5 + u * 0.17);
      }
    for (const m of [...(W?.members || []), ...(W?.solids || [])]) {
      if (!m.a || !m.b) continue;
      const l = Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1], m.b[2] - m.a[2]),
        n = Math.min(60, Math.max(1, Math.ceil(l / 1.5)));
      for (let i = 0; i <= n; i++) {
        const u = i / n;
        mark(mix(m.a[0], m.b[0], u), mix(m.a[1], m.b[1], u), mix(m.a[2], m.b[2], u), (m.size || m.radius || 0.3) * 0.5);
      }
    }
    for (const f of W?.footings || []) {
      if (!Number.isFinite(f.s0) || !Number.isFinite(f.l1) || !Number.isFinite(f.top)) continue;
      const ry = L.trackPos((f.s0 + f.s1) / 2)[1],
        y = Math.abs(f.top - ry) < 200 && f.top <= ry + 3 ? f.top : ry + f.top,
        w = Math.min(30, Math.max(Math.abs(f.l0), Math.abs(f.l1)));
      for (let s = f.s0; s <= f.s1 + 1; s += 2) put(s, y, w);
    }
    //
    for (let i = 0; i < env.n; i++) {
      let w = 0;
      for (let j = env.m - 1; j >= 0; j--) {
        const k = i * env.m + j;
        w = Math.max(w, env.d[k]);
        env.d[k] = w;
      }
    }
  };
  //
  const bridgeHalf = (s, y) => {
    const i = Math.floor((s - env.s0) / 2);
    return i < 0 || i >= env.n ? 0 : env.d[i * env.m + clamp(Math.floor((y - env.y0) / 2), 0, env.m - 1)];
  };
  //
  //
  let faces = null;
  const FB = 240,
    FX = 1.2;
  const footLine = () => {
    const out = [];
    for (let s = C.s0; s <= C.s1; s += 2) {
      const p = at(s, 0),
        g = gAt(p[0], p[2]);
      let foot = Math.min(g, p[1] - 2);
      //
      if (s > C.span[0] && s < C.span[1]) {
        const u = (s - (C.span[0] + C.span[1]) / 2) / ((C.span[1] - C.span[0]) / 2);
        foot = Math.max(foot, p[1] + mix(-Math.max(C.span[2], 11), C.spring - 8, u * u));
      }
      const bh = clamp(bridgeHalf(s, foot + 2), 3, 16),
        q = at(s, bh);
      out.push([q[0], Math.max(Math.min(foot, gAt(q[0], q[2]) + 1), foot - 6), q[2], p[1], s]);
    }
    return out;
  };
  //
  const guards = [
    [-32, 170, 30],
    [-30, 260, 55],
  ].map(([b, d, y]) => {
    const c0 = at(C.riverS + 30, 0),
      a = (b * Math.PI) / 180,
      p = [c0[0] + Math.sin(a) * d, oy + y, c0[2] + Math.cos(a) * d];
    const m = mkc(30, p, [c0[0], oy - 10, c0[2]], 47, -2);
    m.guard = true;
    m.wide = true;
    m.w = 0.3;
    return m;
  });
  const makeFaces = () => {
    const line = footLine();
    faces = [];
    for (const c of [...wide, ...guards]) {
      //
      const cols = Array.from({ length: FB }, () => []);
      let prev = null,
        any = false;
      for (const f of line) {
        const a = c.proj(f[0], f[1], f[2]),
          b = c.proj(f[0], f[3], f[2]);
        if (a && b && prev) {
          const [pa, pb] = prev,
            i0 = Math.floor(((Math.min(a.x, pa.x) + FX) / (2 * FX)) * FB),
            i1 = Math.floor(((Math.max(a.x, pa.x) + FX) / (2 * FX)) * FB);
          const lo = Math.min(a.y, pa.y),
            hi = Math.max(b.y, pb.y),
            w = Math.min(a.w, pa.w);
          for (let i = Math.max(0, i0); i <= Math.min(FB - 1, i1); i++) {
            const L = cols[i],
              n = L.length;
            any = true;
            if (n && Math.abs(L[n - 1] - w) < 8) {
              L[n - 3] = Math.min(L[n - 3], lo);
              L[n - 2] = Math.max(L[n - 2], hi);
              L[n - 1] = Math.min(L[n - 1], w);
            } else L.push(lo, hi, w);
          }
        }
        prev = a && b ? [a, b] : null;
      }
      if (any) faces.push({ c, cols });
    }
  };
  //
  const yFor = (c, x, z, v) => {
    const dx = x - c.p[0],
      dz = z - c.p[2],
      w0 = dx * c.f[0] + dz * c.f[2],
      u0 = dx * c.u[0] + dz * c.u[2],
      k = v * c.th;
    return c.p[1] + (k * w0 - u0) / (c.u[1] - k * c.f[1]);
  };
  //
  const faceTop = (x, z, r = 0, give = 0, only) => {
    if (!faces) makeFaces();
    let top = 1e4;
    for (const f of faces) {
      const c = f.c;
      if (only && !only(c)) continue;
      const w = (x - c.p[0]) * c.f[0] + (z - c.p[2]) * c.f[2];
      if (w < 5) continue;
      const sx = ((x - c.p[0]) * c.r[0] + (z - c.p[2]) * c.r[2]) / w / c.tw,
        sr = r / w / c.tw;
      const i0 = Math.max(0, Math.floor(((sx - sr + FX) / (2 * FX)) * FB)),
        i1 = Math.min(FB - 1, Math.floor(((sx + sr + FX) / (2 * FX)) * FB));
      let v = 9;
      for (let i = i0; i <= i1; i++) {
        const L = f.cols[i];
        for (let k = 0; k < L.length; k += 3) if (w < L[k + 2] + 4) v = Math.min(v, L[k] + give * (L[k + 1] - L[k]));
      }
      if (v < 9) top = Math.min(top, yFor(c, x, z, v));
    }
    return top;
  };
  //
  const faceCover = (x, z, y0, y1, r = 0, only) => {
    if (!faces) makeFaces();
    let sum = 0;
    for (const f of faces) {
      const c = f.c;
      if (only && !only(c)) continue;
      const a = c.proj(x, y0, z),
        b = c.proj(x, y1, z);
      if (!a || !b || Math.abs(a.x) > 1.05) continue;
      const sr = r / a.w / c.tw,
        i0 = Math.max(0, Math.floor(((a.x - sr + FX) / (2 * FX)) * FB)),
        i1 = Math.min(FB - 1, Math.floor(((a.x + sr + FX) / (2 * FX)) * FB));
      let m = 0;
      for (let i = i0; i <= i1; i++) {
        const L = f.cols[i];
        for (let k = 0; k < L.length; k += 3)
          if (a.w < L[k + 2] + 4)
            m = Math.max(
              m,
              Math.max(0, Math.min(b.y, L[k + 1]) - Math.max(a.y, L[k])) / Math.max(0.02, L[k + 1] - L[k]),
            );
      }
      sum += m * c.w;
    }
    return sum;
  };
  //
  const ceil = new Field(N, HALF, 1e4, F.x0 + HALF, F.z0 + HALF);
  const lower = (x, z, y, r) => {
    const i0 = Math.max(0, Math.floor((x - r - F.x0) / c1)),
      i1 = Math.min(N - 1, Math.floor((x + r - F.x0) / c1)),
      j0 = Math.max(0, Math.floor((z - r - F.z0) / c1)),
      j1 = Math.min(N - 1, Math.floor((z + r - F.z0) / c1));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const k = j * N + i;
        if (y < ceil.d[k]) ceil.d[k] = y;
      }
  };
  const ray = (p, q, r = 2.5, stop = 3) => {
    const dx = q[0] - p[0],
      dy = q[1] - p[1],
      dz = q[2] - p[2],
      l = Math.hypot(dx, dz);
    if (l < 5) return;
    for (let s = 0; s < l - stop; s += 3) {
      const u = s / l,
        y = p[1] + dy * u,
        x = p[0] + dx * u,
        z = p[2] + dz * u;
      if (F.inside(x, z) && y - G[F.idx(x, z)] < 45) lower(x, z, y, r * (0.5 + 0.5 * Math.min(1, u * 3)));
    }
  };
  const inF = (c, q, m = 1.05) => {
    const v = c.proj(q[0], q[1], q[2]);
    return v && Math.abs(v.x) < m && Math.abs(v.y) < m;
  };
  const [A0, A1, AD] = C.span,
    goals = [];
  for (const f of X.FALLS || [])
    for (const u of [0.1, 0.5, 0.95])
      for (const o of [-0.8, 0, 0.8])
        goals.push([f.lip[0] + o * f.halfWidth, f.lip[1] + (f.foot[1] - f.lip[1]) * u, f.foot[2], 5]);
  for (let z = -30; z <= 180; z += 15)
    for (const o of [-1.1, -0.5, 0, 0.5, 1.1]) goals.push([riverX(z) + o * riverHalf(z), riverY(z) + 1.5, z, 7]);
  for (const s of [-30, -20, -10, 10, 26, 42, 60, 75, 90, 105, 120, 135, 150, 165, 180, 195]) {
    const p = at(s, 8, 0),
      g = T.heightAt(p[0], p[2]);
    goals.push([p[0], g + 6, p[2], 5, 0.92], [p[0], (g + p[1]) / 2, p[2], 4, 0.9]);
  }
  for (const c of cams) {
    //
    for (let b = -6; b <= 100; b += 6) {
      const q = at(c.front - b, 0, 0);
      if (inF(c, q)) ray(c.p, q, 3);
    }
    //
    for (let s = A0 + 2; s <= A1 - 2; s += 5)
      for (const u of [-Math.max(AD, 12) - 1, mix(-AD, C.spring, 0.7)]) {
        const q = at(s, 0, u);
        if (inF(c, q)) ray(c.p, q, 3);
      }
    //
    for (const tw of [C.towerW, C.towerE]) {
      const q = at((tw[0] + tw[1]) / 2, tw[3] * 0.5, tw[2] * 0.6);
      if (inF(c, q)) ray(c.p, q, 4);
    }
    if (c.wide)
      for (let s = C.s0 + 10; s < C.s1; s += 12) {
        const p = at(s, 0, 0),
          dep = p[1] - gAt(p[0], p[2]);
        const q = at(s, 4, -Math.min(10, dep * 0.25));
        if (inF(c, q)) ray(c.p, q, 3.5, 8);
      }
    //
    for (const f of falls)
      for (const a of [-0.85, -0.45, 0, 0.45, 0.85])
        for (const u of [0.1, 0.6]) {
          const q = [
            mix(f.foot[0], f.lip[0], u) + a * f.halfWidth,
            mix(f.foot[1], f.lip[1], u) + 1,
            mix(f.foot[2], f.lip[2], u),
          ];
          if (inF(c, q) && !hidden(c.p, q[0], q[1] + 3, q[2], 4)) ray(c.p, q, 3.5, 2);
        }
    //
    if (c.wide)
      for (let z = oz + 10; z < Math.min(c.p[2] - 30, oz + 260); z += 12)
        for (const a of [-0.5, 0.5]) {
          const q = [riverX(z) + a * riverHalf(z), riverY(z) + 1, z];
          if (inF(c, q)) ray(c.p, q, 3);
        }
    else
      for (let z = oz - 20; z > oz - 200; z -= 15) {
        const q = [riverX(z), riverY(z) + 1, z];
        if (inF(c, q)) ray(c.p, q, 3);
      }
    //
    if (c.open)
      for (let gi = 0; gi < goals.length; gi += 2) {
        const g = goals[gi];
        if (!inF(c, g)) continue;
        const l = Math.hypot(g[0] - c.p[0], g[2] - c.p[2]);
        ray(c.p, [g[0], g[1] - 1.5, g[2]], g[3] + 1.5, l * (1 - (g[4] || 0.93)));
      }
    //
    lower(c.p[0], c.p[2], c.p[1] - 14, 16);
    if (c.wide)
      for (let d = 10; d < 70; d += 8) {
        const x = c.p[0] + c.f[0] * d,
          z = c.p[2] + c.f[2] * d;
        for (const a of [-0.8, -0.4, 0, 0.4, 0.8]) {
          const xx = x + c.r[0] * a * d * c.tw,
            zz = z + c.r[2] * a * d * c.tw;
          lower(xx, zz, c.yAt(xx, zz, -1.0 + 0.5 * ss(0.4, 0.9, Math.abs(a))), 6);
        }
      }
  }
  //
  const lines = [];
  try {
    const eyes = [];
    for (const S of FILM.FILM_SHOTS || [])
      if (S.team === 'chasm' && S.open)
        for (const u of [0.05, 0.5, 0.95]) {
          const t = S.t0 + (S.t1 - S.t0) * u,
            k = FILM.filmCamera(t);
          eyes.push(camera({ p: Array.from(k.position), q: Array.from(k.target), fov: k.fovY, t }));
        }
    for (const c of eyes) for (const g of goals) if (inF(c, g)) lines.push([c.p, g]);
    if (!live.some(isLow)) for (const c of lows) for (const g of goals) if (inF(c, g)) lines.push([c.p, g]);
  } catch {}
  //
  const LB = 16,
    LW = 24,
    LH = 33,
    LPAD = 12,
    bins = Array.from({ length: LW * LH }, () => []),
    LN = new Float64Array(lines.length * 9);
  lines.forEach(([a, g], n) => {
    const dx = g[0] - a[0],
      dz = g[2] - a[2],
      l2 = dx * dx + dz * dz,
      um = g[4] || 0.93,
      w = g[3] + 0.3 + LPAD;
    LN.set([a[0], a[1], a[2], dx, g[1] - a[1], dz, 1 / l2, um, g[3] + 0.3], n * 9);
    const bx = a[0] + dx * um,
      bz = a[2] + dz * um,
      ci = (v) => clamp(Math.floor((v + 90) / LB), 0, LW - 1),
      cj = (v) => clamp(Math.floor((v + 60) / LB), 0, LH - 1),
      lim = (w + LB * 0.71) ** 2;
    for (let j = cj(Math.min(a[2], bz) - w); j <= cj(Math.max(a[2], bz) + w); j++)
      for (let i = ci(Math.min(a[0], bx) - w); i <= ci(Math.max(a[0], bx) + w); i++) {
        const x = -90 + (i + 0.5) * LB - a[0],
          z = -60 + (j + 0.5) * LB - a[2],
          u = clamp((x * dx + z * dz) / l2, 0, um),
          ex = dx * u - x,
          ez = dz * u - z;
        if (ex * ex + ez * ez < lim) bins[j * LW + i].push(n * 9);
      }
  });
  const lineRoom = (x, y, z, r) => {
    let h = 1e4;
    if (!(z > -60 && z < 460 && x > -90 && x < 280 && eastW(x, z) > 0.5)) return h;
    const L = r <= LPAD ? bins[(((z + 60) / LB) | 0) * LW + (((x + 90) / LB) | 0)] : null,
      n = L ? L.length : lines.length;
    for (let i = 0; i < n; i++) {
      const o = L ? L[i] : i * 9,
        qx = x - LN[o],
        qz = z - LN[o + 2],
        dx = LN[o + 3],
        dz = LN[o + 5],
        u = (qx * dx + qz * dz) * LN[o + 6];
      if (u < 0 || u > LN[o + 7]) continue;
      const ex = dx * u - qx,
        ez = dz * u - qz,
        w = LN[o + 8] + r;
      if (ex * ex + ez * ez > w * w) continue;
      const yy = LN[o + 1] + LN[o + 4] * u;
      if (y < yy + 6 && yy - 1.5 - y < h) h = yy - 1.5 - y;
    }
    return h;
  };
  //
  const f1 = falls[falls.length - 1],
    fz = f1 ? f1.foot[2] : oz + 80;
  let fz1 = fz + 98,
    fe0 = -16,
    fe1 = 35;
  for (const c of lows)
    if (c.low) {
      fz1 = Math.max(fz1, c.p[2] + 15);
      fe0 = Math.min(fe0, c.p[0] - ox - 18);
      fe1 = Math.max(fe1, c.p[0] - ox + 18);
    }
  const fore = (x, z) => {
    if (z < fz - 16 || z > fz1) return 0;
    const d = x - ox;
    return ss(fe0 - 6, fe0, d) * (1 - ss(fe1, fe1 + 6, d));
  };
  //
  const clear = { s0: C.towerE[0] - 4, s1: C.towerE[1] + 33 };
  const inClear = (x, z) => {
    const q = track(x, z);
    return q.lat > 0 && q.s > clear.s0 && q.s < clear.s1;
  };
  for (let j = 0; j < N; j++) {
    const z = F.z0 + (j + 0.5) * c1;
    if (z > fz - 16 && z < fz1)
      for (let i = 0; i < N; i++) {
        const k = j * N + i;
        if (fore(F.x0 + (i + 0.5) * c1, z) > 0.5) ceil.d[k] = Math.min(ceil.d[k], G[k] - 1);
      }
  }
  const room = (x, y, z) => (F.inside(x, z) ? ceil.d[F.idx(x, z)] - y : 1e4);
  //
  const valid = (r) =>
    Array.isArray(r) &&
    r.length > 3 &&
    r.every((p) => p && p.length >= 4 && Number.isFinite(p[0]) && Number.isFinite(p[2]));
  let ravine =
    [T.ravine, T.RAVINE, T.ledge?.ravine, T.ledge?.form?.ravine, C.ravine, X.RAVINE, LANDM?.RAVINE, SIDEM?.RAVINE].find(
      valid,
    ) || null;
  if (!ravine && C.span2 && (T.ledge?.form?.chasm || ctx.ravine)) {
    let rs = (C.span2[0] + C.span2[1]) / 2,
      lo = 1e9;
    for (const [s, u] of C.profile || [])
      if (s > C.span2[0] && s < C.span2[1] && u < lo) {
        lo = u;
        rs = s;
      }
    const pt = (s, l, w) => [...at(s, l), w],
      m2 = pt(rs - 4, 70, 9),
      mz = fz + 48,
      mx = riverX(mz) + 16;
    ravine = [
      pt(rs + 60, -120, 4),
      pt(rs + 44, -95, 5),
      pt(rs + 22, -70, 6),
      pt(rs + 8, -42, 6),
      pt(rs, -18, 6.5),
      pt(rs, 0, 6.5),
      pt(rs, 15, 7),
      pt(rs - 1, 32, 8),
      m2,
      [mix(m2[0], mx, 0.35), 0, mix(m2[2], mz, 0.5), 10],
      [mix(m2[0], mx, 0.7), 0, mix(m2[2], mz, 0.8), 12],
      [mx, 0, mz, 16],
    ];
  }
  //
  const lineD = (R, k) => {
    const n = R.length - 1,
      A = new Float64Array(n * 7);
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (let i = 0; i < n; i++) {
      const a = R[i],
        c = R[i + 1],
        dx = c[0] - a[0],
        dz = c[2] - a[2];
      A.set([a[0], a[2], dx, dz, 1 / (dx * dx + dz * dz || 1), k * a[3], k * (c[3] - a[3])], i * 7);
      x0 = Math.min(x0, a[0], c[0]);
      x1 = Math.max(x1, a[0], c[0]);
      z0 = Math.min(z0, a[2], c[2]);
      z1 = Math.max(z1, a[2], c[2]);
    }
    return (x, z) => {
      const out = Math.max(x0 - x, x - x1, z0 - z, z - z1);
      if (out > 100) return out - 20;
      let b = 1e4,
        b2 = 1e8;
      for (let o = 0; o < A.length; o += 7) {
        const qx = x - A[o],
          qz = z - A[o + 1],
          dx = A[o + 2],
          dz = A[o + 3];
        let u = (qx * dx + qz * dz) * A[o + 4];
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        const ex = qx - dx * u,
          ez = qz - dz * u,
          d2 = ex * ex + ez * ez;
        if (k) {
          const d = Math.sqrt(d2) - A[o + 5] - A[o + 6] * u;
          if (d < b) b = d;
        } else if (d2 < b2) b2 = d2;
      }
      return k ? b : Math.sqrt(b2);
    };
  };
  const ravineD = ravine ? lineD(ravine, 1) : () => 1e4;
  //
  let creek = null;
  if (SIDEM?.buildSide && ravine)
    try {
      const c = Object.assign(
        ravine.map((p) => [p[0], p[1], p[2], p[3]]),
        { live: true },
      );
      const r = SIDEM.buildSide(
        T,
        c,
        (x, z) => (Math.abs(x - riverX(z)) < riverHalf(z) ? riverY(z) : null),
        () => 0,
      );
      if (valid(r?.path)) creek = r.path;
    } catch {}
  //
  const rD0 = ravine && lineD(ravine, 0),
    cD0 = creek && lineD(creek, 0);
  const creekD = (x, z) => {
    if (!ravine) return 1e4;
    const d = rD0(x, z);
    return creek && d < 60 ? Math.min(d, cD0(x, z)) : d;
  };
  const flow = creek || ravine;
  const LG = T.ledge,
    land = (name, x, z) => {
      try {
        return LG?.form?.[name] && LG.onRock?.(x, z) ? LG.at(name, x, z) : null;
      } catch {
        return null;
      }
    };
  //
  const keep = [],
    views = new Field(N, HALF, 1e4, F.x0 + HALF, F.z0 + HALF),
    kb = [1e9, 1e9, -1e9, -1e9];
  const reserve = (x, z, r, topY, view = 0, hard = true) => {
    keep.push({ x, z, r, top: topY, hard });
    kb[0] = Math.min(kb[0], x - r);
    kb[1] = Math.min(kb[1], z - r);
    kb[2] = Math.max(kb[2], x + r);
    kb[3] = Math.max(kb[3], z + r);
    if (view)
      for (const c of wide)
        if (c.p[2] > z + 30 && inF(c, [x, topY, z], 1.1))
          for (const a of [-0.7, 0, 0.7]) {
            const q = [x + c.r[0] * a * r, topY - view, z + c.r[2] * a * r],
              w = Math.max(2.5, r * 0.6);
            ray(c.p, q, w, r * 0.5);
            const dx = q[0] - c.p[0],
              dz = q[2] - c.p[2],
              l = Math.hypot(dx, dz);
            for (let s = Math.max(0, l - 90); s < l - r * 0.5; s += 3) {
              const u = s / l,
                y = c.p[1] + (q[1] - c.p[1]) * u;
              for (const e of [-w, 0, w]) {
                const xx = c.p[0] + dx * u + c.r[0] * e,
                  zz = c.p[2] + dz * u + c.r[2] * e;
                if (F.inside(xx, zz)) {
                  const k = F.idx(xx, zz);
                  if (y < views.d[k]) views.d[k] = y;
                }
              }
            }
          }
  };
  //
  const wedges = [];
  const open = (x, z, r, y, reach = 70) => {
    for (const c of finale.length ? finale : wide) {
      const dx = c.p[0] - x,
        dz = c.p[2] - z,
        l = Math.hypot(dx, dz);
      wedges.push([x, z, dx / l, dz / l, r, y, (c.p[1] - y) / l, reach]);
    }
  };
  const wedgeRoom = (x, y, z) => {
    let h = 1e4;
    for (const w of wedges) {
      const ex = x - w[0],
        ez = z - w[1],
        a = ex * w[2] + ez * w[3];
      if (a < -4 || a > w[7]) continue;
      const e = Math.abs(ex * w[3] - ez * w[2]) - w[4];
      if (e < 4) h = Math.min(h, w[5] + Math.max(0, a) * w[6] - y + Math.max(0, e) * 5);
    }
    return h;
  };
  //
  const footRoom = (x, y, z, r = 3.5) =>
    Math.min(lineRoom(x, y, z, r), wedgeRoom(x, y, z), F.inside(x, z) ? views.d[F.idx(x, z)] - y : 1e4);
  const kept = (x, z, m = 0, hard) => {
    if (x < kb[0] - m || z < kb[1] - m || x > kb[2] + m || z > kb[3] + m) return null;
    for (let i = 0; i < keep.length; i++) {
      const k = keep[i],
        r = k.r + m,
        ex = k.x - x;
      if (ex > r || ex < -r || (hard && !k.hard)) continue;
      const ez = k.z - z;
      if (ex * ex + ez * ez < r * r) return k;
    }
    return null;
  };
  //
  const lanes = [],
    gb = [1e9, 1e9, -1e9, -1e9];
  const glade = (x, z, r, y, lane, reach = 90) => {
    const add = (w) => {
      lanes.push(w);
      const e = w[4] + 10,
        ex = x + w[2] * w[7],
        ez = z + w[3] * w[7];
      gb[0] = Math.min(gb[0], x - e, ex - e);
      gb[1] = Math.min(gb[1], z - e, ez - e);
      gb[2] = Math.max(gb[2], x + e, ex + e);
      gb[3] = Math.max(gb[3], z + e, ez + e);
    };
    add([x, z, 0, 0, r, y, 0, 0]);
    for (const c of finale.length ? finale : wide) {
      const dx = c.p[0] - x,
        dz = c.p[2] - z,
        l = Math.hypot(dx, dz);
      if (l > 20) add([x, z, dx / l, dz / l, lane, y, (c.p[1] - y) / l, reach]);
    }
  };
  const gladeRoom = (x, y, z, cr = 0) => {
    let h = 1e4;
    if (x < gb[0] || z < gb[1] || x > gb[2] || z > gb[3]) return h;
    for (const w of lanes) {
      const ex = x - w[0],
        ez = z - w[1];
      if (!w[7]) {
        if (ex * ex + ez * ez < (w[4] + cr) ** 2) return -1;
        continue;
      }
      const a = ex * w[2] + ez * w[3];
      if (a < -3 || a > w[7]) continue;
      const e = Math.abs(ex * w[3] - ez * w[2]) - w[4] - cr;
      if (e < 3) h = Math.min(h, w[5] + Math.max(0, a) * w[6] - y + Math.max(0, e) * 4);
    }
    return h;
  };
  //
  //
  let fall = null;
  const fb = [1e9, 1e9, -1e9, -1e9];
  const makeFall = () => {
    fall = [];
    if (!flow) return;
    const eyes0 = finale.length ? finale : wide,
      last = eyes0.length ? eyes0[eyes0.length - 1].shot : null,
      A = eyes0.filter((c) => c.shot === last),
      eyes = [];
    A.forEach((c, i) => {
      const b = A[i - 1];
      if (b)
        eyes.push(
          camera({
            t: (b.t + c.t) / 2,
            p: b.p.map((v, k) => (v + c.p[k]) / 2),
            q: b.q.map((v, k) => (v + c.q[k]) / 2),
            fov: b.fov,
          }),
        );
      eyes.push(c);
    });
    const pts = [];
    for (let i = 0; i + 1 < flow.length; i++) {
      const a = flow[i],
        b = flow[i + 1],
        n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 4));
      for (let k = 0; k < n; k++) {
        const u = k / n,
          x = mix(a[0], b[0], u),
          z = mix(a[2], b[2], u);
        if (track(x, z).lat > 40) {
          pts.push([x, (creek ? mix(a[1], b[1], u) : gAt(x, z)) + 1, z, clamp(a[3] + 2.5, 6, 9)]);
          fb[0] = Math.min(fb[0], x - 80);
          fb[1] = Math.min(fb[1], z - 80);
          fb[2] = Math.max(fb[2], x + 80);
          fb[3] = Math.max(fb[3], z + 80);
        }
      }
    }
    for (const c of eyes.slice(Math.floor(eyes.length * 0.3))) {
      const L = [];
      let x0 = 9,
        x1 = -9,
        y1 = -9;
      for (const [x, y, z, r] of pts) {
        const q = c.proj(x, y, z);
        if (!q || Math.abs(q.x) > 1 || Math.abs(q.y) > 1.1 || hidden(c.p, x, y + 3, z, 3)) continue;
        const sr = r / q.w / c.tw;
        L.push(q.x, q.y, q.w, sr);
        x0 = Math.min(x0, q.x - sr);
        x1 = Math.max(x1, q.x + sr);
        y1 = Math.max(y1, q.y);
      }
      if (L.length) fall.push({ c, L, x0, x1, y1 });
    }
  };
  const overFall = (x, y, z, h, r) => {
    if (!fall) makeFall();
    let best = 0;
    if (x < fb[0] || z < fb[1] || x > fb[2] || z > fb[3]) return best;
    for (const { c, L, x0, x1, y1 } of fall) {
      const a = c.proj(x, y + h * 0.3, z);
      if (!a) continue;
      const sr = r / a.w / c.tw;
      if (a.x + sr < x0 || a.x - sr > x1 || a.y > y1) continue;
      const b = c.proj(x, y + h, z);
      for (let i = 0; i < L.length; i += 4) {
        if (L[i + 2] < a.w + 2 || L[i + 1] < a.y || L[i + 1] > b.y) continue;
        //
        const u = (L[i + 1] - a.y) / (b.y - a.y);
        const o = (L[i + 3] + sr * (1 - 0.7 * u) - Math.abs(L[i] - a.x)) * c.tw * a.w;
        if (o > best) best = o;
      }
    }
    return best;
  };
  let sealed = false;
  const seal = () => {
    if (!sealed) {
      sealed = true;
      skirt(ceil, 2.2);
    }
  };
  const sun = L.SUN_DIR || [-0.65, 0.24, 0.72],
    sl = Math.hypot(sun[0], sun[2]) || 1,
    sx = sun[0] / sl,
    sz = sun[2] / sl,
    rise = sun[1] / sl;
  const sunMemo = new Map();
  const lit = (x, y, z) => {
    //
    const i = Math.floor(x / 8),
      j = Math.floor(z / 8),
      k = (i + 2048) * 4096 + j + 2048;
    let v = sunMemo.get(k);
    if (v !== undefined) return v;
    x = i * 8 + 4;
    z = j * 8 + 4;
    y = gAt(x, z) + 14;
    v = 1;
    for (let s = 8; s < 450; s += 6 + s * 0.2) {
      const o = gAt(x + sx * s, z + sz * s) - (y + rise * s);
      if (o > 0) {
        v = Math.min(v, sat(1 - o / 6));
        if (v <= 0) break;
      }
    }
    sunMemo.set(k, v);
    return v;
  };
  return {
    films: [FILM, STAGE],
    seamX,
    glade,
    gladeRoom,
    overFall,
    C,
    T,
    L,
    H,
    water,
    riverX,
    riverY,
    riverHalf,
    at,
    track,
    gAt,
    shore,
    level,
    grad,
    slope,
    falls,
    spray,
    scour,
    cams,
    wide,
    lows,
    hero,
    finale,
    fore,
    footRoom,
    open,
    wedgeRoom,
    clear,
    inClear,
    ravine,
    ravineD,
    creek,
    creekD,
    flow,
    land,
    look,
    early,
    recut,
    hidden,
    seen,
    px,
    earlyPx,
    latePx,
    survey,
    bridgeHalf,
    room,
    earlyTop,
    seenEarly,
    faceTop,
    faceCover,
    guards,
    lineRoom,
    clearAll: (list) => {
      if (CLEARM?.chasmClear)
        try {
          CLEARM.chasmClear(ctx, list);
        } catch {}
      return list;
    },
    ceil,
    lower,
    ray,
    seal,
    reserve,
    kept,
    keep,
    lit,
    sun: [sx, sz],
    F,
    o: [ox, oy, oz],
    blocks: (X.CROSSING || V.CROSSING)?.blocks || [],
    works: {},
  };
}
