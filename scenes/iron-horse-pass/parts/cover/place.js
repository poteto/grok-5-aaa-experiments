/*bk:*/ import * as __bk from '../../core/eng/brisk-forest-kept.js';
/*kb*/ //
import { clamp, sat, mix, ss, ih, vn, fbm, rng, gauss } from './noise.js';
import { K, KINDS } from './shapes.js';
import { patchAt, seenGround, dressGround } from './dress.js';
import { growFloor, layerOf } from './floorcover.js';

export const STRIDE = 12; //
const REF_T = Math.tan((20 * Math.PI) / 180);

export async function cameras(L) {
  let m = {};
  try {
    m = await import('../../shots.js');
  } catch {}
  const out = [];
  if (m.shotCamera) {
    const D = L.DURATION || 35,
      c = [0, ...(m.CUTS || []), D];
    const spans =
      Array.isArray(m.SHOTS) && m.SHOTS.every((s) => Number.isFinite(s.t0))
        ? m.SHOTS.map((s) => [s.t0, s.t1])
        : c.slice(1).map((t, i) => [c[i], t]);
    spans.forEach(([a, b], si) => {
      let prev = null;
      const first = out.length;
      for (let t = a + 0.05; t < b + 0.4; t += 0.5) {
        let cam;
        try {
          cam = m.shotCamera(Math.min(t, b - 0.05), null);
        } catch {
          break;
        }
        const p = Array.from(cam.position),
          q = cam.target;
        let f = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
        const l = Math.hypot(...f);
        f = f.map((v) => v / l);
        if (prev && Math.hypot(p[0] - prev.p[0], p[2] - prev.p[2]) < 2.5 && f[0] * prev.f[0] + f[2] * prev.f[2] > 0.995)
          continue;
        const rl = Math.hypot(f[0], f[2]) || 1,
          r = [-f[2] / rl, 0, f[0] / rl],
          u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
        prev = { p, f, r, u, th: Math.tan(((cam.fovY || 40) * Math.PI) / 360), si, t };
        out.push(prev);
      }
      if (prev && Math.hypot(prev.p[0] - out[first].p[0], prev.p[2] - out[first].p[2]) > 2)
        for (let i = first; i < out.length; i++) out[i].moving = true;
    });
  }
  const areas = (L.VIEW_AREAS || []).flatMap((a) => (a.regions || [a.region]).filter((g) => g?.center));
  return { cams: out, areas, api: m };
}

const key = (i, j) => (i + 4096) * 8192 + j + 4096;
const R8 = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [0.7, 0.7],
    [-0.7, 0.7],
    [0.7, -0.7],
    [-0.7, -0.7],
  ],
  MARGIN = [
    [1.5, 1.5],
    [3, 1.2],
    [4.5, 0.8],
  ]; //
//
//
function channelAt(T) {
  if (typeof T.waterAt !== 'function') return () => false;
  const B = T.baseHeightAt || T.heightAt,
    g = T.grids?.[0],
    grid = T.baseHeightAt && g?.water && g.n && g.half,
    memo = new Map(),
    blocks = new Map();
  //
  const wet = (x, z) => {
    let y = null;
    if (grid && Math.abs(x) < g.half - 1 && Math.abs(z) < g.half - 1)
      y = g.water[(((((z + g.half) * 0.5) / g.half) * g.n) | 0) * g.n + (((((x + g.half) * 0.5) / g.half) * g.n) | 0)];
    else {
      const w = T.waterAt(x, z);
      if (w) y = typeof w === 'number' ? w : w.y;
    }
    return y != null && y > B(x, z) ? y : null;
  };
  //
  const by = (i, j) => {
    const k = key(i, j);
    let v = blocks.get(k);
    if (v === undefined) {
      v = false;
      for (let a = -5; a <= 11 && !v; a += 2)
        for (let b = -5; b <= 11 && !v; b += 2) v = wet(i * 6 + a, j * 6 + b) != null;
      blocks.set(k, v);
    }
    return v;
  };
  return (x, z) => {
    const i = Math.floor(x),
      j = Math.floor(z),
      k = key(i, j);
    if (memo.has(k)) return memo.get(k);
    const cx = i + 0.5,
      cz = j + 0.5,
      lv = T.gorgeLevelAt?.(cx, cz),
      y = B(cx, cz);
    let on = (T.gorgeClear?.(cx, cz) || 0) > 0.5;
    if (!on && !(lv != null && y > lv + 4) && by(Math.floor(cx / 6), Math.floor(cz / 6))) {
      if (wet(cx, cz) != null) on = true;
      for (const [r, rise] of MARGIN)
        for (let a = 0; a < 8 && !on; a++) {
          const w = wet(cx + r * R8[a][0], cz + r * R8[a][1]);
          if (w != null && y - w < rise) on = true;
        }
    }
    memo.set(k, on);
    return on;
  };
}

/*bk:export%20function%20place*/ function __bk_place /*kb*/(ctx, S, C, budget) {
  const L = ctx.layout,
    T = ctx.terrain,
    F = ctx.forest || {},
    W = ctx.works;
  const { cams, areas } = C;
  const RB = S.ROADBED || {},
    toe = Number.isFinite(W?.track?.ballastHalf) ? W.track.ballastHalf : (RB.ballastHalf ?? 2.1),
    ditch = RB.ditch?.lat;
  const tA = L.TRESTLE?.sStart ?? -44,
    tB = L.TRESTLE?.sEnd ?? 26,
    slip = S.SLIP_ZONE;
  let sMin = L.TRACK_S_MIN ?? -400,
    sMax = L.TRACK_S_MAX ?? 400;
  for (const p of S.PORTALS || [])
    if (Number.isFinite(p.s) && p.kind !== 'open') {
      const d = typeof p.dir === 'number' ? Math.sign(p.dir) : Math.sign(p.s);
      if (d > 0) sMax = Math.min(sMax, p.s);
      else sMin = Math.max(sMin, p.s);
    }
  const H = (x, z) => T.heightAt(x, z),
    turf = !!(ctx.param?.('cvturf', T.paintsTurf ? 1 : 0) ?? T.paintsTurf);
  //
  const rows = [];
  for (let s = sMin; s <= sMax; s += 1) {
    const p = L.trackPos(s),
      d = L.trackTangent(s),
      l = Math.hypot(d[0], d[2]) || 1;
    rows.push([s, p[0], p[1], p[2], d[0] / l, d[2] / l]);
  }
  //
  let cx = 0,
    cz = 0;
  if (cams.length) {
    for (const c of cams) {
      cx += c.p[0] + c.f[0] * 50;
      cz += c.p[2] + c.f[2] * 50;
    }
    cx /= cams.length;
    cz /= cams.length;
  }
  cx = Math.round(cx / 4) * 4;
  cz = Math.round(cz / 4) * 4;
  const HALF = 256,
    X0 = cx - HALF,
    Z0 = cz - HALF; //
  //
  const M = 128,
    MC = 4,
    imp = new Float32Array(M * M).fill(1e9),
    near = new Int32Array(M * M);
  //
  for (let j = 0; j < M; j++)
    for (let i = 0; i < M; i++) {
      const x = X0 + (i + 0.5) * MC,
        z = Z0 + (j + 0.5) * MC;
      let b = 1e18,
        bi = 0;
      for (let r = 0; r < rows.length; r += 8) {
        const d = (rows[r][1] - x) ** 2 + (rows[r][3] - z) ** 2;
        if (d < b) {
          b = d;
          bi = r;
        }
      }
      near[j * M + i] = bi;
      const y = H(x, z);
      let best = 1e9;
      for (const c of cams) {
        const vx = x - c.p[0],
          vy = y - c.p[1],
          vz = z - c.p[2],
          w = vx * c.f[0] + vy * c.f[1] + vz * c.f[2];
        if (w < -3) continue;
        const ww = Math.max(w, 0.5);
        if (
          Math.abs(vx * c.r[0] + vz * c.r[2]) > ww * c.th * 1.78 + 4 ||
          Math.abs(vx * c.u[0] + vy * c.u[1] + vz * c.u[2]) > ww * c.th + 3
        )
          continue;
        best = Math.min(best, (Math.hypot(vx, vy, vz) * c.th) / REF_T);
      }
      for (const a of areas) best = Math.min(best, 45 + Math.hypot(x - a.center[0], z - a.center[2]));
      imp[j * M + i] = best;
    }
  const tr = { s: 0, lat: 0, d: 0, y: 0, dx: 1, dz: 0 };
  const track = (x, z) => {
    const i = clamp(((x - X0) / MC) | 0, 0, M - 1),
      j = clamp(((z - Z0) / MC) | 0, 0, M - 1),
      c = near[j * M + i];
    let b = 1e18,
      r = rows[c];
    for (let q = Math.max(0, c - 10); q <= Math.min(rows.length - 1, c + 10); q++) {
      const o = rows[q],
        d = (o[1] - x) ** 2 + (o[3] - z) ** 2;
      if (d < b) {
        b = d;
        r = o;
      }
    }
    const ex = x - r[1],
      ez = z - r[3],
      al = ex * r[4] + ez * r[5];
    tr.s = r[0] + clamp(al, -1, 1);
    tr.lat = -ex * r[5] + ez * r[4];
    tr.d = Math.abs(al) > 1.5 ? Math.sqrt(b) + 50 : Math.abs(tr.lat);
    tr.y = r[2];
    tr.dx = r[4];
    tr.dz = r[5];
    return tr;
  };
  //
  const sward = turf && T.coverAt ? new Float32Array(512 * 512).fill(0.5) : null;
  const E1 = 512,
    env = new Float32Array(E1 * E1 * 12),
    done = new Uint8Array(M * M);
  //
  const obs = new Map(),
    okey = (i, j) => i * 4096 + j;
  const block = (x, z, r) => {
    const i = Math.floor(x / 4),
      j = Math.floor(z / 4);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const k = okey(i + a, j + b);
        (obs.get(k) || obs.set(k, []).get(k)).push(x, z, r);
      }
  };
  const blocked = (x, z, m = 0) => {
    const o = obs.get(okey(Math.floor(x / 4), Math.floor(z / 4)));
    if (o)
      for (let i = 0; i < o.length; i += 3)
        if ((o[i] - x) ** 2 + (o[i + 1] - z) ** 2 < (o[i + 2] + m) ** 2) return true;
    return false;
  };
  const inside = (x, z) => Math.abs(x - cx) < HALF - 1 && Math.abs(z - cz) < HALF - 1;
  const bigTrees = [];
  for (const t of F.coverTrees || F.trees || []) {
    if (t.skip || !inside(t.x, t.z)) continue;
    if (t.species !== 'log') {
      block(t.x, t.z, 0.15 + t.height * 0.018);
      if (t.height > 8) bigTrees.push(t);
    }
  }
  for (const b of T.boulders || [])
    if (b.pos && inside(b.pos[0], b.pos[2])) block(b.pos[0], b.pos[2], (b.r || 1) * 0.9);
  const blds = (L.BUILDINGS || [])
    .filter((b) => b.base)
    .map((b) => [b.base[0], b.base[2], Math.hypot(...(b.size_xz || [6, 6])) / 2 + 2]);
  const siding = Array.isArray(L.SIDING)
    ? L.SIDING.filter((r) => r?.length >= 4 && Math.abs(r[1] - cx) < HALF + 20 && Math.abs(r[3] - cz) < HALF + 20)
    : [];
  const ledges = S.LEDGES || [];
  const fp = W?.footprintAt;
  const occ = (x, z, s, d) => {
    if (fp) {
      let o = fp(x, z) || 0;
      if (d < 12) for (const g of ledges) if (s > g.s0 - 1 && s < g.s1 + 1 && d < g.halfWidth + 0.5) o = 1;
      return o;
    }
    let o = 0;
    for (const b of blds) if (Math.hypot(x - b[0], z - b[1]) < b[2]) o = 1;
    if (siding.length && d < 25) {
      let b = 1e9;
      for (const r of siding) b = Math.min(b, (r[1] - x) ** 2 + (r[3] - z) ** 2);
      if (b < 36) o = Math.max(o, 1);
    }
    for (const g of ledges) if (s > g.s0 - 1 && s < g.s1 + 1 && d < g.halfWidth + 0.5) o = 1;
    return o;
  };
  //
  const fill = (c) => {
    done[c] = 1;
    const ci = c % M,
      cj = (c / M) | 0;
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4; i++) {
        const ei = ci * 4 + i,
          ej = cj * 4 + j,
          x = X0 + ei + 0.5,
          z = Z0 + ej + 0.5,
          o = (ej * E1 + ei) * 12;
        const gx = H(x + 0.5, z) - H(x - 0.5, z),
          gz = H(x, z + 0.5) - H(x, z - 0.5),
          sl = Math.hypot(gx, gz);
        const cv = T.coverAt?.(x, z) || {},
          rock = Math.max(T.rockAt?.(x, z) ?? 0, cv.rock ?? 0, cv.snow ?? 0);
        const w = T.waterAt?.(x, z);
        let surfUp = T.surfaceAt ? T.surfaceAt(x, z) - H(x, z) : 0;
        const t = track(x, z),
          oc = Math.max(occ(x, z, t.s, t.d), surfUp > 0.25 ? 1 : 0);
        const can = F.canopyAt?.(x, z) ?? 0,
          burn = F.burnAt?.(x, z) ?? 0;
        env[o] = w ? -1 : ss(1.7, 1.1, sl);
        env[o + 1] = can;
        env[o + 2] = burn;
        env[o + 3] = F.litterAt?.(x, z) ?? can * 0.5;
        env[o + 4] = Math.max(
          (F.moistAt?.(x, z) ?? 0.45) + (cv.lush !== undefined ? 0.25 * (cv.lush - 0.5) : 0),
          cv.wet || 0,
        );
        env[o + 5] = F.avalancheAt?.(x, z) ?? 0;
        env[o + 6] = rock;
        env[o + 7] = F.clearedAt?.(x, z) ?? ss(30, 15, t.d);
        if (sward && Number.isFinite(cv.sward)) sward[ej * E1 + ei] = cv.sward;
        env[o + 8] = oc;
        env[o + 9] = gx;
        env[o + 10] = gz;
        env[o + 11] = cv.wet || 0;
      }
  };
  const E = {
    dense: 0,
    can: 0,
    burn: 0,
    lit: 0,
    moist: 0,
    ava: 0,
    rock: 0,
    clear: 0,
    occ: 0,
    gx: 0,
    gz: 0,
    wet: 0,
    y: 0,
    sw: 0.5,
  };
  const patch = (x, z, e) => patchAt(x, z, e.gx, e.gz, e.moist, e.sw);
  const at = (x, z) => {
    const fx = x - X0,
      fz = z - Z0;
    if (fx < 1 || fz < 1 || fx > 2 * HALF - 1 || fz > 2 * HALF - 1) return null;
    const c = ((fz / MC) | 0) * M + ((fx / MC) | 0);
    if (!done[c]) fill(c);
    const o = ((fz | 0) * E1 + (fx | 0)) * 12;
    E.dense = env[o];
    E.can = env[o + 1];
    E.burn = env[o + 2];
    E.lit = env[o + 3];
    E.moist = env[o + 4];
    E.ava = env[o + 5];
    E.rock = env[o + 6];
    E.clear = env[o + 7];
    E.occ = env[o + 8];
    E.gx = env[o + 9];
    E.gz = env[o + 10];
    E.wet = env[o + 11];
    E.sw = sward ? sward[o / 12] : 0.5;
    E.y = H(x, z);
    return E;
  };
  //
  const limiters = cams.map((c) => {
    const e = L.trackAt((L.trainFrontS?.(c.t) ?? 0) - 8, 0, 0.1),
      dx = e[0] - c.p[0],
      dz = e[2] - c.p[2],
      l = Math.hypot(dx, dz) || 1;
    return {
      ...c,
      e,
      l,
      ux: dx / l,
      uz: dz / l,
      pitch: Math.asin(clamp(c.f[1], -1, 1)),
      hl: Math.hypot(c.f[0], c.f[2]) || 1,
    };
  });
  const limCache = new Float32Array(E1 * E1).fill(NaN);
  //
  const sightTop = new Float32Array(E1 * E1).fill(1e9);
  for (const o of Array.isArray(C.api?.sightCorridors) ? C.api.sightCorridors : []) {
    if (!o?.a || !o.e) continue;
    const a = o.a,
      b = o.e,
      len = Math.hypot(b[0] - a[0], b[2] - a[2]),
      n = Math.ceil(len);
    for (let i = 0; i <= n; i++) {
      const u = i / Math.max(1, n),
        x = mix(a[0], b[0], u) - X0,
        z = mix(a[2], b[2], u) - Z0,
        top = mix(a[1], b[1], u) - 1,
        w = Math.min(3, 1 + 0.05 * Math.min(u, 1 - u) * len);
      if (x < -4 || z < -4 || x > E1 + 3 || z > E1 + 3) continue;
      for (let jj = Math.max(0, Math.floor(z - w)); jj <= Math.min(E1 - 1, z + w); jj++)
        for (let ii = Math.max(0, Math.floor(x - w)); ii <= Math.min(E1 - 1, x + w); ii++) {
          const q = jj * E1 + ii;
          const v = top;
          if (v < sightTop[q]) sightTop[q] = v;
        }
    }
  }
  const limit = (x, y, z) => {
    const k = ((z - Z0) | 0) * E1 + ((x - X0) | 0);
    if (limCache[k] === limCache[k]) return limCache[k];
    let r = 9;
    for (const c of limiters) {
      const vx = x - c.p[0],
        vz = z - c.p[2],
        d = Math.hypot(vx, vz);
      if (d > 70) continue;
      if (d < 1.8) {
        r = Math.min(r, c.p[1] - y - 0.5);
        continue;
      }
      const f = (vx * c.f[0] + vz * c.f[2]) / d / c.hl;
      //
      if (f > 0.6 && d < 30)
        r = Math.min(
          r,
          Math.max(
            c.si === 0 || c.si === 3 ? 0.6 : 0.3,
            c.p[1] + Math.tan(c.pitch - Math.atan(c.th * mix(0.5, 0.25, ss(5, 30, d)))) * d - y,
          ),
        );
      const a = vx * c.ux + vz * c.uz;
      if (a > 0 && a < c.l && Math.abs(vz * c.ux - vx * c.uz) < 3 + a * 0.2 + (c.l < 15 ? 6 : 0))
        r = Math.min(
          r,
          Math.max(
            0.12,
            mix(c.p[1], c.e[1], a / c.l) +
              0.5 * ss(30, 50, c.l) * Math.min(1, (1.6 * a) / 30) * (1 - 0.6 * ss(0.7, 1, a / c.l)) -
              y,
          ),
        );
    }
    r = Math.min(r, Math.max(0.45, sightTop[k] - y));
    for (const g of areas) {
      const d = Math.hypot(x - g.center[0], z - g.center[2]),
        rr = g.radius + 1;
      if (d < rr) r = Math.min(r, g.center[1] - Math.sqrt(rr * rr - d * d) - y);
    }
    return (limCache[k] = r);
  };
  //
  const nearLens = (x, y, z) =>
    cams.some((c) => {
      if (c.si !== 0 && c.si !== 3) return false;
      const vx = x - c.p[0],
        vy = y - c.p[1],
        vz = z - c.p[2],
        w = vx * c.f[0] + vy * c.f[1] + vz * c.f[2];
      return (
        w > 0 &&
        (w * c.th) / REF_T < 40 &&
        Math.abs(vx * c.r[0] + vz * c.r[2]) < w * c.th * 2 &&
        (vx * c.u[0] + vy * c.u[1] + vz * c.u[2]) / (w * c.th) < -0.85
      );
    });
  //
  let n = 0,
    data = new Float32Array(STRIDE * 65536);
  const where = [];
  const emit = (kind, x, y, z, s, sy, yaw, R, a = R(), b = 0) => {
    if ((n + 1) * STRIDE > data.length) {
      const d2 = new Float32Array(data.length * 2);
      d2.set(data);
      data = d2;
    }
    const o = n * STRIDE,
      v = (R() * KINDS[kind].nv) | 0;
    data[o] = x;
    data[o + 1] = y;
    data[o + 2] = z;
    data[o + 3] = s;
    data[o + 4] = yaw;
    data[o + 5] = sy * s;
    data[o + 6] = R();
    data[o + 7] = kind * 4 + v;
    data[o + 8] = E.gx;
    data[o + 9] = E.gz;
    data[o + 10] = a;
    data[o + 11] = b;
    where.push(tr.s, tr.d < 60 ? tr.lat : 99);
    n++;
  };
  const slipW = (s) => (slip ? ss(slip.s0 - 3, slip.s0 + 2, s) * ss(slip.s1 + 3, slip.s1 - 2, s) : 0);
  const bridge = (s, dy) => s > tA - 1 && s < tB + 1 && Math.abs(dy) > 1.5;
  const okGround = (x, z, R) => {
    const e = at(x, z);
    if (!e || e.dense < 0) return null;
    track(x, z);
    const bank = Math.abs(e.y - tr.y) > 2.5;
    if (
      !bank &&
      !bridge(tr.s, e.y - tr.y) &&
      tr.d < toe + 0.05 + 0.35 * Math.max(0, vn(tr.s / 2.2, tr.lat > 0 ? 1 : 5, 3))
    )
      return null;
    if (e.occ > 0.5 || (e.occ > 0.05 && R() < e.occ * 1.6)) return null;
    if (blocked(x, z)) return null;
    return e;
  };
  //
  const Q = rng(99),
    logs = [];
  //
  for (const b of F.burntLogs || []) lay(K.bole, b.x, b.z, Math.min(9, b.len * 0.8), b.yaw, 1, Q, 0.4, 1);
  for (const st of F.stumps || []) {
    const q1 = Q(),
      q2 = Q(),
      q3 = Q(),
      yaw = Q() * 6.283;
    if (!inside(st.x, st.z)) continue;
    const c = (((st.z - Z0) / MC) | 0) * M + (((st.x - X0) / MC) | 0);
    if (imp[c] > 130) continue;
    const e = okGround(st.x, st.z, Q);
    if (!e || e.rock > 0.6 || e.dense < 0.4 || tr.d < 4.5) continue;
    const r = clamp(st.r, 0.1, 0.4) * 0.95,
      h = Math.min(st.tall * 0.8, 0.2 + r * 1.6, limit(st.x, e.y, st.z));
    if (h < 0.2 || (slipW(tr.s) > 0 && tr.d < 12)) continue;
    const y = e.y;
    emit(q1 < 0.3 ? K.stub : K.stump, st.x, y, st.z, r, h / r, yaw, Q, q2, sat(st.char * 1.2 + 0.1));
    block(st.x, st.z, r * 1.6);
    if (q3 < 0.35)
      lay(K.bole, st.x + Math.cos(yaw) * 4, st.z + Math.sin(yaw) * 4, 4 + 5 * q2, yaw + q1, sat(st.char), Q);
  }
  function lay(kind, x, z, len, yaw, ch, R, sag = 0.15, sc = 0.7, relax = 0) {
    len = Math.min(kind === K.bole ? 5.5 : 3.2, 0.5 + len * sc);
    if (!okGround(x, z, R) || E.dense < 0.5) return false;
    track(x, z);
    if (tr.d < toe + 2.5 || (slipW(tr.s) > 0 && tr.d < 12)) return false;
    const dx = (Math.cos(yaw) * len) / 2,
      dz = (-Math.sin(yaw) * len) / 2,
      y0 = H(x - dx, z - dz),
      y1 = H(x + dx, z + dz),
      ym = H(x, z);
    const ya = H(x - dx / 2, z - dz / 2) - mix(y0, y1, 0.25),
      yb = H(x + dx / 2, z + dz / 2) - mix(y0, y1, 0.75);
    if (
      Math.min(ya, yb, ym - (y0 + y1) / 2) < -0.05 - 0.015 * len ||
      Math.abs(ym - (y0 + y1) / 2) > sag ||
      Math.abs(y1 - y0) > len * (0.4 + relax) ||
      T.waterAt?.(x + dx, z + dz) ||
      T.waterAt?.(x - dx, z - dz)
    )
      return false;
    if (limit(x, ym, z) < len * (kind === K.bole ? 0.09 : 0.06) || blocked(x + dx, z + dz) || blocked(x - dx, z - dz))
      return false;
    if (occ(x + dx, z + dz, 0, 99) > 0.2 || occ(x - dx, z - dz, 0, 99) > 0.2) return false;
    track(x + dx, z + dz);
    if (tr.d < toe + 1) return false;
    track(x - dx, z - dz);
    if (tr.d < toe + 1) return false;
    track(x, z);
    const g = (y1 - y0) / len,
      ux = Math.cos(yaw),
      uz = -Math.sin(yaw),
      sv = [E.gx, E.gz];
    E.gx = ux * g;
    E.gz = uz * g;
    emit(kind, x, (y0 + y1) / 2 + (ym - (y0 + y1) / 2) * 0.6 + Math.min(0, ya, yb) * 0.6, z, len, 1, yaw, R, R(), ch);
    E.gx = sv[0];
    E.gz = sv[1];
    logs.push([x, z, dx, dz, len, kind === K.bole]);
    if (kind === K.bole) for (let u = -0.5; u <= 0.5; u += 0.5) block(x + dx * u, z + dz * u, 0.35 + len * 0.1);
    return true;
  }
  const seen = seenGround(cams, H, { M, MC, X0, Z0, REF_T });
  const FL = turf ? T.floor : null;
  if (FL) FL.addTrees(ctx.forest);
  const dressed = FL
    ? growFloor({
        floor: FL,
        sun: L.SUN_DIR || [0, 1, 0],
        H,
        seen,
        imp,
        M,
        MC,
        X0,
        Z0,
        emit,
        okGround,
        at,
        tr,
        toe,
        limit,
        slipW,
        bridge,
        block,
        lay,
        scale: Math.min(1.1, budget / 90000),
      })
    : dressGround({
        F,
        H,
        turf,
        gully: T.gullyAt ? (x, z) => T.gullyAt(x, z) || 0 : null,
        seen,
        imp,
        M,
        MC,
        X0,
        Z0,
        emit,
        okGround,
        at,
        tr,
        toe,
        limit,
        slipW,
        bridge,
        block,
        lay,
        scale: Math.min(1.1, budget / 90000),
      });
  //
  const cells = [];
  let demand = 0;
  const densAt = (d) => (d > 120 ? 0 : (1 - 0.85 * ss(8, 60, d)) * ss(120, 80, d));
  for (let c = 0; c < M * M; c++)
    if (imp[c] < 120) {
      cells.push(c);
      demand += densAt(imp[c]);
    }
  const perM2 = Math.min(12, budget / Math.max(1, demand * 16));
  //
  const burnOf = (e, x, z, p2) =>
    e.burn < 0.05 ? 0 : sat(e.burn * 1.3 + vn(x / 7, z / 7, 107) * 0.7 + p2 * 0.4 - 0.4) * ss(0.05, 0.3, e.burn);
  let short = 0;
  const lift = 0.01;
  for (const c of cells) {
    const ci = c % M,
      cj = (c / M) | 0,
      D = imp[c],
      R = rng(ci * 7919 + cj * 104729 + 13),
      kk = densAt(D),
      boost = Math.min(2.2, (1 / Math.sqrt(Math.max(kk, 0.1))) * 0.8 + 0.2);
    const dressedHere = seen[c] < 240,
      cnt = Math.floor(perM2 * 16 * kk * (FL ? 0.25 : dressedHere ? 1.2 / Math.max(1, budget / 90000) : 2.0) + R());
    for (let i = 0; i < cnt; i++) {
      const x = X0 + ci * MC + R() * MC,
        z = Z0 + cj * MC + R() * MC,
        r1 = R(),
        r2 = R(),
        r3 = R(),
        r4 = R(),
        r5 = R();
      const e = okGround(x, z, R);
      if (!e || e.dense < 0.15) continue;
      const onBed = !bridge(tr.s, e.y - tr.y) && Math.abs(e.y - tr.y) < 3,
        d = onBed ? tr.d : 99;
      const p1 = fbm(x / 9, z / 9, 2, 101),
        p2 = vn(x / 2.5, z / 2.5, 102),
        p3 = fbm(x / 16, z / 16, 2, 103),
        p4 = vn(x / 5, z / 5, 104);
      const yaw = r5 * 6.2832,
        lim = limit(x, e.y, z),
        g = 0.5 + 0.5 * p1;
      //
      let keep = e.dense * ss(0.6, 0.2, e.rock + 0.2 * p2 + (r4 - 0.5) * 0.2);
      const pocket = e.rock > 0.5 && p2 + p4 > 0.7 && e.dense > 0.4;
      if (pocket) keep = 0.25;
      const toeW = ss(4.2, 2.3, d) * (d < 50 ? 1 : 0),
        sw = slipW(tr.s) * ss(13, 9, d);
      const inDitch = ditch !== undefined && onBed && Math.abs(tr.lat - ditch) < 0.9;
      const burn = burnOf(e, x, z, p2);
      //
      let grass =
        ss(-0.3, 0.2, p1 * 1.2 + 0.7 * p2 + 0.4 * vn(x / 4, z / 4, 108) + 0.3 * (e.moist - 0.4)) *
        (1 - 0.75 * e.can) *
        (1 - 0.65 * burn) *
        (1 - 0.7 * ss(0.4, 0.9, e.lit));
      grass = Math.max(
        grass * (0.8 + 0.4 * g),
        toeW * ss(-0.6, 0.1, vn(tr.s / 4, tr.lat > 0 ? 2 : 8, 105) + 0.2) + sw * 0.5,
      );
      if (d < 3 && onBed) grass *= ss(toe, toe + 0.5, d) * 0.7 + 0.3;
      if (r4 > keep) {
        if (e.lit > 0.2 && keep > 0 && D < 20 && r1 < e.lit * 0.4) emit(K.litter, x, e.y, z, 0.5 + 0.5 * r2, 1, yaw, R);
        continue;
      }
      const capH = Math.min(lim, onBed && d < 3.5 ? 0.95 : 9);
      if (FL && FL.inside(x, z)) {
        const f = FL.at(x, z),
          ly = layerOf(f);
        if (ly.l > -0.1) {
          if (D < 25 && r1 < 0.5) emit(K.litter, x, e.y, z, 0.6 + 0.6 * r2, 1, yaw, R, 1 - f.gold);
        } else if (ly.t > -0.1 && r2 < 0.5 && capH > 0.1)
          emit(
            K.turf,
            x,
            e.y + lift,
            z,
            Math.min(capH, 0.2 + 0.15 * r3) * boost,
            1.1 / boost,
            yaw,
            R,
            sat(e.sw + (r1 - 0.5) * 0.4),
          );
        else if (ly.s > -0.1 && r2 < 0.15 && capH > 0.2)
          emit(K.kinnikinnick, x, e.y - 0.03, z, 0.8 + 0.6 * r3, 1, yaw, R, ss(0.42, 0.62, f.red));
        continue;
      }
      //
      const sp =
        ss(0.05, 0.45, p3 + 0.4 * p4 + 0.25 * (e.can > 0.15 && e.can < 0.6) + 0.3 * e.ava + 0.2 * (e.moist - 0.5)) *
        (onBed ? ss(4.5, 7, d) : 1) *
        (1 - sw);
      if (r1 < sp * 0.1 + e.ava * 0.05 + (pocket ? 0.3 : 0)) {
        let kind = K.berry,
          s = 0.4 + 0.45 * r2;
        if ((e.ava > 0.2 || e.moist > 0.68 || inDitch) && r3 < 0.7) {
          kind = K.alder;
          s = 0.9 + 1.3 * r2 * (0.6 + 0.4 * g);
        } else if (p4 > 0.35 || pocket || (e.moist < 0.4 && r3 < 0.5)) {
          kind = K.kinnikinnick;
          s = 0.8 + 0.8 * r2;
        } else if (e.clear > 0.3 && r3 < (seen[c] < 40 ? 0 : 0.22) && d > 7) {
          kind = K.seedling;
          s = 0.6 + 1.4 * r2 * r2;
        }
        if (kind !== K.kinnikinnick && D < 50 && nearLens(x, e.y, z)) {
          kind = K.kinnikinnick;
          s = 0.8 + 0.5 * r2;
        }
        if (kind !== K.kinnikinnick && s > capH) {
          if (capH > (kind === K.seedling ? 0.6 : 0.45)) s = capH;
          else {
            kind = K.kinnikinnick;
            s = 0.9;
          }
        }
        if (kind === K.kinnikinnick && capH < 0.2) continue;
        emit(kind, x, e.y - 0.03, z, s, 0.8 + 0.4 * r5, yaw, R, sat(0.5 + p3 + (r3 - 0.5) * 0.4));
        continue;
      }
      if (r1 > 1 - e.lit * 0.4 && D < 25) {
        emit(K.litter, x, e.y, z, 0.6 + 0.6 * r2, 1, yaw, R);
        continue;
      }
      if (burn > 0.3 && r1 > 0.86 && r1 < 0.86 + 0.1 * ss(0, 0.5, p4) && d > 4 && sw === 0 && capH > 0.6) {
        emit(K.fireweed, x, e.y, z, Math.min(capH, 0.7 + 0.6 * r2), 1, yaw, R);
        continue;
      }
      if (r2 > grass) continue;
      if (dressedHere) {
        const pa = patch(x, z, e);
        if (r2 < pa.mat && d > toe + 0.8) continue;
        if (pa.tuft < r5 || r2 > 0.35) {
          if (r3 < 0.5) emit(K.turf, x, e.y + lift, z, 0.2 + 0.15 * r1, 0.8, yaw, R, r1);
          continue;
        }
      }
      let kind,
        s = (0.3 + 0.35 * r3) * (0.65 + 0.7 * g) * (0.8 + 0.5 * e.moist);
      s = mix(s, 0.45 + 0.4 * r3, toeW);
      if (inDitch || e.wet > 0.45 || (e.moist > 0.8 && r1 < 0.4)) {
        kind = r5 < 0.7 ? K.sedge : K.tussock;
        s *= 1.1;
      } else if (r1 < 0.72 && toeW < 0.5 && p4 + 0.6 * r5 > -0.2) {
        kind = K.turf;
        s = 0.16 + 0.16 * r3;
      } else kind = r5 < 0.25 + 0.35 * toeW + 0.2 * (p1 > 0.1) ? K.headed : K.tussock;
      if (sw > 0) {
        s = mix(s, 0.1 + 0.08 * r3, sw);
        if (sw > 0.4 && r1 < 0.7) kind = K.turf;
        else if (sw > 0.4) kind = K.tussock;
        if (sw > 0.5) short++;
      }
      const tall = kind === K.headed || kind === K.sedge ? 1.6 : 1.05;
      if (s * tall > capH) {
        if (kind !== K.turf && capH > 0.25) {
          kind = K.tussock;
          s = Math.min(s, capH);
        } else {
          if (capH < 0.08) continue;
          kind = K.turf;
          s = Math.min(s, capH, 0.25);
        }
      }
      const tint = ss(0.2, 0.8, 0.45 + 0.9 * fbm(x / 7, z / 7, 2, 106) + (r4 - 0.5) * 0.35 + (e.moist - 0.45));
      if (dressedHere && kind !== K.turf) s *= 0.85;
      if (kind === K.turf) emit(kind, x, e.y + lift, z, s * boost, 1.1 / boost, yaw, R, tint, burn * 0.5);
      else emit(kind, x, e.y, z, s * mix(1, boost, 0.5), 1 / mix(1, boost, 0.3), yaw, R, tint, burn * 0.5);
    }
    //
    const x0 = X0 + ci * MC,
      z0 = Z0 + cj * MC;
    const e0 = at(x0 + 2, z0 + 2);
    if (!e0 || e0.dense < 0 || D > 90) continue;
    const cl = e0.clear,
      cn = e0.can,
      rk = e0.rock,
      bn = e0.burn,
      grp = ss(0.1, 0.6, vn(x0 / 11, z0 / 11, 110)),
      rr = R();
    if (rr < 0.5 * grp * (0.4 + cl + cn))
      for (let i = 0; i < 1 + 4 * grp; i++)
        lay(
          i === 0 && R() < 0.35 ? K.bole : K.limb,
          x0 + R() * 5,
          z0 + R() * 5,
          i ? 1 + R() * 2.5 : 2.5 + R() * 3.5,
          (R() - 0.5) * 1.5 + vn(x0 / 30, z0 / 30, 3) * 6,
          sat(bn * 1.3),
          R,
        );
    const rs = R(),
      stony = ss(0.35, 0.7, vn(x0 / 14, z0 / 14, 111)) * (0.5 + cl) + ss(0.1, 0.5, rk) * ss(0.9, 0.6, rk);
    if (!FL && rs < stony * 0.12)
      for (let i = 0; i < 2 + 3 * stony; i++) {
        const x = x0 + 2 + gauss(R) * 2,
          z = z0 + 2 + gauss(R) * 2,
          big = i === 0 ? 0.3 + 0.4 * R() : 0.07 + 0.25 * R() ** 2;
        const e = okGround(x, z, R);
        if (!e) continue;
        if (tr.d < toe + 3 || (slipW(tr.s) > 0 && tr.d < 12) || big * 0.8 > limit(x, e.y, z)) continue;
        emit(K.stone, x, e.y - big * 0.3, z, big * 1.2, 0.6 + 0.4 * R(), R() * 6.283, R);
        block(x, z, big * 0.9);
      }
    else if (rs > 0.95 && D < 15)
      for (let i = 0; i < 6; i++) {
        const x = x0 + R() * 4,
          z = z0 + R() * 4,
          e = okGround(x, z, R);
        if (e) emit(K.stone, x, e.y - 0.01, z, 0.03 + 0.06 * R(), 1, R() * 6.28, R);
      }
  }
  //
  const f0 = (L.trainFrontS?.(0) ?? -130) - 60,
    f1 = (L.trainFrontS?.(L.DURATION || 35) ?? 100) + 40;
  for (const r of rows) {
    if (r[0] < f0 || r[0] > f1 || (r[0] > tA - 2 && r[0] < tB + 2) || !inside(r[1], r[3])) continue;
    const c = (((r[3] - Z0) / MC) | 0) * M + (((r[1] - X0) / MC) | 0);
    if (imp[c] > 90) continue;
    const R = rng((r[0] | 0) * 31 + 7),
      sw = slipW(r[0]);
    for (const sd of [1, -1])
      for (let i = 0; i < (sd > 0 ? 7 : 5); i++) {
        const s = r[0] + R(),
          off = toe + 0.15 + R() ** 2 * 1.6,
          q = R(),
          al = s - r[0];
        if (FL && q > 0.25) continue;
        const dressedToe = seen[c] < 60;
        if (
          q >
          (dressedToe ? ss(0.0, 0.25, vn(s / 1.8, sd * 3, 121)) * 0.75 : ss(-0.1, 0.5, fbm(s / 6, sd, 2, 120)) * 0.8)
        )
          continue;
        const x = r[1] + r[4] * al - r[5] * off * sd,
          z = r[3] + r[5] * al + r[4] * off * sd,
          e = okGround(x, z, R);
        if (!e || e.dense < 0.3 || e.rock > 0.8) continue;
        const lim = limit(x, e.y, z);
        let h = mix(0.4 + 0.4 * R(), 0.1 + 0.07 * R(), sw) * (dressedToe ? 0.8 : 1),
          kind = sw > 0.3 ? K.turf : R() < 0.45 ? K.headed : K.tussock;
        if (kind === K.headed && h * 1.6 > lim) kind = K.tussock;
        h = Math.min(h, lim);
        if (h < 0.06) continue;
        emit(kind, x, e.y, z, h, 1, R() * 6.283, R, sat(0.35 + 0.8 * vn(s / 6, sd, 106) + (q - 0.5) * 0.3));
      }
  }
  //
  for (const [x, z, dx, dz, len, bole] of logs) {
    const c = (((z - Z0) / MC) | 0) * M + (((x - X0) / MC) | 0);
    if (seen[c] > 50 && imp[c] > 30) continue;
    const dressedLog = seen[c] < 60,
      l = Math.hypot(dx, dz) || 1,
      m = bole ? 3 : 1;
    for (let i = 0; i < m; i++) {
      const u = ((i + 0.2 + 0.6 * Q()) / m) * 2.2 - 1.1,
        v = (i % 2 ? -1 : 1) * (bole ? 0.3 + len * 0.07 : 0.2) + 0.25 * Q(),
        px = x + dx * u - (dz / l) * v,
        pz = z + dz * u + (dx / l) * v,
        q = Q();
      const e = okGround(px, pz, Q);
      if (!e || e.rock > 0.7) continue;
      const lim = limit(px, e.y, pz),
        r = clamp(0.25 + len * 0.08, 0.4, 0.65) * (0.8 + 0.4 * Q());
      if (lim < 0.3) continue;
      if (dressedLog && q < 0.5)
        emit(
          K.heath,
          px,
          e.y - 0.03,
          pz,
          r,
          Math.min(Math.max(0.8, 0.6 / r), 1.4, lim / 0.3 / r),
          Math.atan2(-dz, dx) + (q - 0.3) * 2,
          Q,
          Q(),
        );
      else if (dressedLog)
        emit(K.hummock, px, e.y - 0.03, pz, r * 0.8, Math.min(0.7, lim / 0.65) / (r * 0.8), q * 9, Q, Q() * 0.6);
      else
        emit(
          q < 0.5 ? K.kinnikinnick : K.tussock,
          px,
          e.y,
          pz,
          q < 0.5 ? r * 1.2 : Math.min(lim, 0.3 + 0.2 * Q()),
          1,
          q * 9,
          Q,
          Q() * 0.6,
        );
    }
  }
  //
  for (const t of bigTrees)
    if (t.hero)
      for (let i = 0; i < 260; i++) {
        const x = t.x + gauss(Q) * 5 + 1,
          z = t.z + gauss(Q) * 5,
          e = okGround(x, z, Q);
        if (e) emit(K.litter, x, e.y, z, 0.8 + 0.6 * Q(), 1, Q() * 6.28, Q);
      }
  //
  {
    const per = new Map();
    for (const c of limiters) per.set(c.si, (per.get(c.si) || 0) + 1);
    const taken = new Set();
    //
    const rayAt = (c, v) => Math.tan(c.pitch + Math.atan(c.th * v));
    for (const c of limiters) {
      const rich = c.si === 0 || c.si === 2,
        total = (rich ? (FL ? 1500 : 3000) : 0) * Math.sqrt(Math.max(0.5, budget / 90000));
      if (!total || c.p[1] - H(c.p[0], c.p[2]) > 8) continue;
      const R = rng(Math.round(c.t * 20) + 77),
        nG = Math.ceil(total / per.get(c.si) / 2);
      const ev = [c.e[0] - c.p[0], c.e[1] - c.p[1], c.e[2] - c.p[2]],
        ew = Math.max(1, ev[0] * c.f[0] + ev[1] * c.f[1] + ev[2] * c.f[2]);
      //
      const ceil = clamp((ev[0] * c.u[0] + ev[1] * c.u[1] + ev[2] * c.u[2]) / ew / c.th - 0.02, -0.86, -0.7);
      const low = rayAt(c, -1),
        high = rayAt(c, ceil - 0.08);
      for (let i = 0; i < nG; i++) {
        //
        const col = ((i % 24) + R()) / 12 - 1,
          u = col * 1.1 * 1.78 * c.th,
          q = R(),
          q2 = R(),
          q4 = R(),
          spread = 0.4 + 0.9 * R();
        const fx = c.f[0] / c.hl + c.r[0] * u,
          fz = c.f[2] / c.hl + c.r[2] * u;
        let d0 = -1,
          d1 = 75;
        for (let d = 2; d < 75; d = d * 1.04 + 0.1) {
          const g = H(c.p[0] + fx * d, c.p[2] + fz * d) - c.p[1];
          if (d0 < 0 && g + clamp(1 + 0.012 * d, 1.05, 1.6) > low * d + 0.15 + 0.04 * d * c.th) d0 = d;
          if (d0 >= 0 && (g > high * d || d > d0 + 3 + d0 * 0.12)) {
            d1 = d;
            break;
          }
        }
        if (d0 < 0) continue;
        const d = mix(d0, d1, 0.5 * (q4 * q4 + q4)),
          gx = c.p[0] + fx * d,
          gz = c.p[2] + fz * d,
          sc = clamp(d * c.th * 0.6, 2, 7);
        //
        const drift = ss(-0.3, 0.3, vn(gx / sc, gz / sc, 130) * 0.8 + 0.5 * vn((gx / sc) * 2.6, (gz / sc) * 2.6, 132));
        if (FL && FL.inside(gx, gz)) {
          const ly = layerOf(FL.at(gx, gz));
          if (ly.t < -0.05 || drift < 0.5) continue;
        } else if (q2 > 0.12 + 0.95 * drift) {
          //
          if (q < 0.06 && q4 < 0.6 && okGround(gx, gz, R) && E.dense > 0.4 && E.rock < 0.6 && tr.d > toe + 2) {
            const kk = Math.max(0.7, Math.min(1.4, (d * c.th) / REF_T / 18));
            if (q < 0.02) {
              const b = (0.25 + drift * 0.6) * kk;
              emit(K.stone, gx, E.y - 0.3 * b, gz, b * 1.2, 0.7, q4 * 6.283, R);
              block(gx, gz, b);
            } else
              for (let j = 0; j < 4; j++) {
                const x = gx + gauss(R) * kk,
                  z = gz + gauss(R) * kk;
                if (okGround(x, z, R) && tr.d > toe + 2)
                  emit(
                    K.tussock,
                    x,
                    E.y - 0.05,
                    z,
                    (0.35 + 0.25 * R()) * Math.min(kk, 1.1),
                    0.9,
                    R() * 6.283,
                    R,
                    sat(0.5 + (R() - 0.5) * 0.6),
                  );
              }
          }
          continue;
        }
        const cell = 0.5 + 0.012 * d,
          key = Math.round(gx / cell) * 8192 + Math.round(gz / cell) + 1e8 * Math.round(cell * 8);
        if (taken.has(key)) continue;
        taken.add(key);
        const m = 2 + ((q * 4) | 0),
          vd = (d * c.th) / REF_T,
          spr = spread * (0.6 + 0.04 * d * c.th * 3);
        for (let j = 0; j < m; j++) {
          const x = gx + gauss(R) * spr,
            z = gz + gauss(R) * spr,
            yaw = R() * 6.283,
            r1 = R(),
            r2 = R();
          const e = okGround(x, z, R);
          if (!e || e.dense < 0.3 || e.rock > 0.6 || tr.d < toe + 0.7) continue;
          if (FL) {
            if (layerOf(FL.at(x, z)).t < -0.1 || r2 < 0.6) continue;
          } else if (seen[(((z - Z0) / MC) | 0) * M + (((x - X0) / MC) | 0)] < 240) {
            const pa = patch(x, z, e);
            if (pa.mat > 0.3 || pa.tuft < 0.6 || r2 < (c.si === 0 && drift > 0.75 ? 0.45 : 0.9)) continue;
          }
          const hd = ((x - c.p[0]) * c.f[0] + (z - c.p[2]) * c.f[2]) / c.hl;
          if (hd < 2) continue;
          const roomH = c.p[1] + rayAt(c, ceil + 0.06 * (r1 > 0.85) - 0.16 * r1 * r1 - 0.1 * (1 - drift)) * hd - e.y;
          const full = clamp(0.95 + 0.012 * d, 1, 1.6) * (0.7 + 0.35 * r2) * (0.7 + 0.35 * drift),
            tone = ss(0.15, 0.85, 0.5 + 0.9 * fbm(x / 6, z / 6, 2, 106) - 0.2 * (drift - 0.6) + (r2 - 0.5) * 0.4);
          const top = Math.min(
            FL ? full * 0.7 : full,
            roomH,
            e.y > tr.y - 1.5 && tr.d < 6 ? Math.max(0.4, tr.y + 0.15 - e.y) : 9,
          );
          if (top < 0.5 || c.p[1] + low * hd - e.y > top - 0.1) continue;
          //
          const wide = clamp(0.8 + vd / 30, 0.9, 1.6);
          if (j % 4 === 3) emit(K.tussock, x, e.y, z, top * 0.65 * wide, 1 / wide, yaw, R, tone);
          else emit(K.sheaf, x, e.y - 0.03, z, top * wide, 1 / wide, yaw, R, tone);
        }
      }
    }
  }
  //
  const inChannel = channelAt(T);
  let kept = 0;
  for (let i = 0; i < n; i++) {
    const o = i * STRIDE,
      k = KINDS[data[o + 7] >> 2],
      x = data[o],
      z = data[o + 2];
    if (!k.solid && k.i !== K.litter) {
      if (inChannel(x, z)) continue;
      //
      if (k.mass && R8.some(([a, b]) => inChannel(x + a * data[o + 3] * 0.6, z + b * data[o + 3] * 0.6))) continue;
    }
    if (kept !== i) {
      data.copyWithin(kept * STRIDE, o, o + STRIDE);
      where[kept * 2] = where[i * 2];
      where[kept * 2 + 1] = where[i * 2 + 1];
    }
    kept++;
  }
  n = kept;
  where.length = n * 2;
  if (FL) FL.commit();
  const dry = (x, z) => {
    const e = at(x, z);
    if (e && e.dense > 0 && inChannel(x, z)) e.dense = -1;
    return e;
  };
  /*bk:*/ __bk.locals({ near, sightTop }, { E, tr, limCache });
  /*kb*/ return {
    floor: FL,
    turf,
    seen,
    dressed,
    real: !!T.forestAt,
    toe,
    burnOf,
    bridge,
    n,
    data: data.subarray(0, n * STRIDE),
    where: new Float32Array(where),
    imp,
    M,
    MC,
    X0,
    Z0,
    cx,
    cz,
    HALF,
    E1,
    env,
    done,
    perM2,
    short,
    at: dry,
    track,
    limit,
  };
}
/*bk:*/
function __bk_place_light(ctx, S, C, budget) {
  const __S = __bk.take();
  const L = ctx.layout;
  const T = ctx.terrain;
  const F = ctx.forest || {};
  const W = ctx.works;
  const { cams, areas } = C;
  const tA = L.TRESTLE?.sStart ?? -44;
  const tB = L.TRESTLE?.sEnd ?? 26;
  let sMin = L.TRACK_S_MIN ?? -400;
  let sMax = L.TRACK_S_MAX ?? 400;
  for (const p of S.PORTALS || [])
    if (Number.isFinite(p.s) && p.kind !== 'open') {
      const d = typeof p.dir === 'number' ? Math.sign(p.dir) : Math.sign(p.s);
      if (d > 0) sMax = Math.min(sMax, p.s);
      else sMin = Math.max(sMin, p.s);
    }
  const H = (x, z) => T.heightAt(x, z);
  const turf = !!(ctx.param?.('cvturf', T.paintsTurf ? 1 : 0) ?? T.paintsTurf);
  const rows = [];
  for (let s = sMin; s <= sMax; s += 1) {
    const p = L.trackPos(s),
      d = L.trackTangent(s),
      l = Math.hypot(d[0], d[2]) || 1;
    rows.push([s, p[0], p[1], p[2], d[0] / l, d[2] / l]);
  }
  let cx = 0;
  let cz = 0;
  if (cams.length) {
    for (const c of cams) {
      cx += c.p[0] + c.f[0] * 50;
      cz += c.p[2] + c.f[2] * 50;
    }
    cx /= cams.length;
    cz /= cams.length;
  }
  cx = Math.round(cx / 4) * 4;
  cz = Math.round(cz / 4) * 4;
  const HALF = 256;
  const X0 = cx - HALF;
  const Z0 = cz - HALF;
  const M = 128;
  const MC = 4;
  let near = __S.v['near'];
  const tr = { s: 0, lat: 0, d: 0, y: 0, dx: 1, dz: 0 };
  const track = (x, z) => {
    const i = clamp(((x - X0) / MC) | 0, 0, M - 1),
      j = clamp(((z - Z0) / MC) | 0, 0, M - 1),
      c = near[j * M + i];
    let b = 1e18,
      r = rows[c];
    for (let q = Math.max(0, c - 10); q <= Math.min(rows.length - 1, c + 10); q++) {
      const o = rows[q],
        d = (o[1] - x) ** 2 + (o[3] - z) ** 2;
      if (d < b) {
        b = d;
        r = o;
      }
    }
    const ex = x - r[1],
      ez = z - r[3],
      al = ex * r[4] + ez * r[5];
    tr.s = r[0] + clamp(al, -1, 1);
    tr.lat = -ex * r[5] + ez * r[4];
    tr.d = Math.abs(al) > 1.5 ? Math.sqrt(b) + 50 : Math.abs(tr.lat);
    tr.y = r[2];
    tr.dx = r[4];
    tr.dz = r[5];
    return tr;
  };
  const sward = turf && T.coverAt ? new Float32Array(512 * 512).fill(0.5) : null;
  const E1 = 512;
  const env = new Float32Array(E1 * E1 * 12);
  const done = new Uint8Array(M * M);
  const blds = (L.BUILDINGS || [])
    .filter((b) => b.base)
    .map((b) => [b.base[0], b.base[2], Math.hypot(...(b.size_xz || [6, 6])) / 2 + 2]);
  const siding = Array.isArray(L.SIDING)
    ? L.SIDING.filter((r) => r?.length >= 4 && Math.abs(r[1] - cx) < HALF + 20 && Math.abs(r[3] - cz) < HALF + 20)
    : [];
  const ledges = S.LEDGES || [];
  const fp = W?.footprintAt;
  const occ = (x, z, s, d) => {
    if (fp) {
      let o = fp(x, z) || 0;
      if (d < 12) for (const g of ledges) if (s > g.s0 - 1 && s < g.s1 + 1 && d < g.halfWidth + 0.5) o = 1;
      return o;
    }
    let o = 0;
    for (const b of blds) if (Math.hypot(x - b[0], z - b[1]) < b[2]) o = 1;
    if (siding.length && d < 25) {
      let b = 1e9;
      for (const r of siding) b = Math.min(b, (r[1] - x) ** 2 + (r[3] - z) ** 2);
      if (b < 36) o = Math.max(o, 1);
    }
    for (const g of ledges) if (s > g.s0 - 1 && s < g.s1 + 1 && d < g.halfWidth + 0.5) o = 1;
    return o;
  };
  const fill = (c) => {
    done[c] = 1;
    const ci = c % M,
      cj = (c / M) | 0;
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4; i++) {
        const ei = ci * 4 + i,
          ej = cj * 4 + j,
          x = X0 + ei + 0.5,
          z = Z0 + ej + 0.5,
          o = (ej * E1 + ei) * 12;
        const gx = H(x + 0.5, z) - H(x - 0.5, z),
          gz = H(x, z + 0.5) - H(x, z - 0.5),
          sl = Math.hypot(gx, gz);
        const cv = T.coverAt?.(x, z) || {},
          rock = Math.max(T.rockAt?.(x, z) ?? 0, cv.rock ?? 0, cv.snow ?? 0);
        const w = T.waterAt?.(x, z);
        let surfUp = T.surfaceAt ? T.surfaceAt(x, z) - H(x, z) : 0;
        const t = track(x, z),
          oc = Math.max(occ(x, z, t.s, t.d), surfUp > 0.25 ? 1 : 0);
        const can = F.canopyAt?.(x, z) ?? 0,
          burn = F.burnAt?.(x, z) ?? 0;
        env[o] = w ? -1 : ss(1.7, 1.1, sl);
        env[o + 1] = can;
        env[o + 2] = burn;
        env[o + 3] = F.litterAt?.(x, z) ?? can * 0.5;
        env[o + 4] = Math.max(
          (F.moistAt?.(x, z) ?? 0.45) + (cv.lush !== undefined ? 0.25 * (cv.lush - 0.5) : 0),
          cv.wet || 0,
        );
        env[o + 5] = F.avalancheAt?.(x, z) ?? 0;
        env[o + 6] = rock;
        env[o + 7] = F.clearedAt?.(x, z) ?? ss(30, 15, t.d);
        if (sward && Number.isFinite(cv.sward)) sward[ej * E1 + ei] = cv.sward;
        env[o + 8] = oc;
        env[o + 9] = gx;
        env[o + 10] = gz;
        env[o + 11] = cv.wet || 0;
      }
  };
  const E = {
    dense: 0,
    can: 0,
    burn: 0,
    lit: 0,
    moist: 0,
    ava: 0,
    rock: 0,
    clear: 0,
    occ: 0,
    gx: 0,
    gz: 0,
    wet: 0,
    y: 0,
    sw: 0.5,
  };
  const at = (x, z) => {
    const fx = x - X0,
      fz = z - Z0;
    if (fx < 1 || fz < 1 || fx > 2 * HALF - 1 || fz > 2 * HALF - 1) return null;
    const c = ((fz / MC) | 0) * M + ((fx / MC) | 0);
    if (!done[c]) fill(c);
    const o = ((fz | 0) * E1 + (fx | 0)) * 12;
    E.dense = env[o];
    E.can = env[o + 1];
    E.burn = env[o + 2];
    E.lit = env[o + 3];
    E.moist = env[o + 4];
    E.ava = env[o + 5];
    E.rock = env[o + 6];
    E.clear = env[o + 7];
    E.occ = env[o + 8];
    E.gx = env[o + 9];
    E.gz = env[o + 10];
    E.wet = env[o + 11];
    E.sw = sward ? sward[o / 12] : 0.5;
    E.y = H(x, z);
    return E;
  };
  const limiters = cams.map((c) => {
    const e = L.trackAt((L.trainFrontS?.(c.t) ?? 0) - 8, 0, 0.1),
      dx = e[0] - c.p[0],
      dz = e[2] - c.p[2],
      l = Math.hypot(dx, dz) || 1;
    return {
      ...c,
      e,
      l,
      ux: dx / l,
      uz: dz / l,
      pitch: Math.asin(clamp(c.f[1], -1, 1)),
      hl: Math.hypot(c.f[0], c.f[2]) || 1,
    };
  });
  const limCache = new Float32Array(E1 * E1).fill(NaN);
  let sightTop = __S.v['sightTop'];
  const limit = (x, y, z) => {
    const k = ((z - Z0) | 0) * E1 + ((x - X0) | 0);
    if (limCache[k] === limCache[k]) return limCache[k];
    let r = 9;
    for (const c of limiters) {
      const vx = x - c.p[0],
        vz = z - c.p[2],
        d = Math.hypot(vx, vz);
      if (d > 70) continue;
      if (d < 1.8) {
        r = Math.min(r, c.p[1] - y - 0.5);
        continue;
      }
      const f = (vx * c.f[0] + vz * c.f[2]) / d / c.hl;
      //
      if (f > 0.6 && d < 30)
        r = Math.min(
          r,
          Math.max(
            c.si === 0 || c.si === 3 ? 0.6 : 0.3,
            c.p[1] + Math.tan(c.pitch - Math.atan(c.th * mix(0.5, 0.25, ss(5, 30, d)))) * d - y,
          ),
        );
      const a = vx * c.ux + vz * c.uz;
      if (a > 0 && a < c.l && Math.abs(vz * c.ux - vx * c.uz) < 3 + a * 0.2 + (c.l < 15 ? 6 : 0))
        r = Math.min(
          r,
          Math.max(
            0.12,
            mix(c.p[1], c.e[1], a / c.l) +
              0.5 * ss(30, 50, c.l) * Math.min(1, (1.6 * a) / 30) * (1 - 0.6 * ss(0.7, 1, a / c.l)) -
              y,
          ),
        );
    }
    r = Math.min(r, Math.max(0.45, sightTop[k] - y));
    for (const g of areas) {
      const d = Math.hypot(x - g.center[0], z - g.center[2]),
        rr = g.radius + 1;
      if (d < rr) r = Math.min(r, g.center[1] - Math.sqrt(rr * rr - d * d) - y);
    }
    return (limCache[k] = r);
  };
  const bridge = (s, dy) => s > tA - 1 && s < tB + 1 && Math.abs(dy) > 1.5;
  const FL = turf ? T.floor : null;
  if (FL) FL.addTrees(ctx.forest);
  const burnOf = (e, x, z, p2) =>
    e.burn < 0.05 ? 0 : sat(e.burn * 1.3 + vn(x / 7, z / 7, 107) * 0.7 + p2 * 0.4 - 0.4) * ss(0.05, 0.3, e.burn);
  const inChannel = channelAt(T);
  __S.replay();
  if (FL) FL.commit();
  const dry = (x, z) => {
    const e = at(x, z);
    if (e && e.dense > 0 && inChannel(x, z)) e.dense = -1;
    return e;
  };
  __S.carry({ E, tr, limCache });
  return {
    floor: FL,
    turf: __S.m['turf'],
    seen: __S.m['seen'],
    dressed: __S.m['dressed'],
    real: __S.m['real'],
    toe: __S.m['toe'],
    burnOf: burnOf,
    bridge: bridge,
    n: __S.m['n'],
    data: __S.m['data'],
    where: __S.m['where'],
    imp: __S.m['imp'],
    M: __S.m['M'],
    MC: __S.m['MC'],
    X0: __S.m['X0'],
    Z0: __S.m['Z0'],
    cx: __S.m['cx'],
    cz: __S.m['cz'],
    HALF: __S.m['HALF'],
    E1: __S.m['E1'],
    env: env,
    done: done,
    perM2: __S.m['perM2'],
    short: __S.m['short'],
    at: dry,
    track: track,
    limit: limit,
  };
}
export function place(...a) {
  return __bk.call('cover', __bk_place, a, __bk_place_light);
}
/*kb*/
