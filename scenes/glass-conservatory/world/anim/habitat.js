import * as W from '../layout.js';
import { habitatOn, fastHabitat, spdKept } from '../../engine/spd/load/habitat.js';

const C = 0.15;
export function makeHabitat(parts, o, grid) {
  return habitatOn && spdKept(293740816, makeHabitat0, C) ? fastHabitat(parts, o, grid) : makeHabitat0(parts, o);
}
function makeHabitat0(
  parts,
  { sunDir = W.SUN_DIR, avoid = [], rng, maxAnchors = 90, yMax = 4.5, lim = 0.6, wing = false } = {},
) {
  const L = W.L,
    x0 = Math.min(L.x0, L.wx0 ?? L.x0) - 0.3,
    x1 = Math.max(L.x1, L.wx1 ?? L.x1) + 0.3,
    z0 = Math.min(L.z0, L.wz0 ?? L.z0) - 0.3,
    z1 = L.z1 + 0.3,
    y0 = -0.6,
    y1 = L.crown + 0.4;
  const nx = Math.ceil((x1 - x0) / C),
    ny = Math.ceil((y1 - y0) / C),
    nz = Math.ceil((z1 - z0) / C),
    N = nx * ny * nz,
    sy = nx,
    sz = nx * ny;
  const occ = new Float32Array(N);
  const cell = (x, y, z) => {
    const i = Math.floor((x - x0) / C),
      j = Math.floor((y - y0) / C),
      k = Math.floor((z - z0) / C);
    return i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz ? -1 : i + j * sy + k * sz;
  };
  const solids = [],
    given = [],
    cand = [],
    I3 = new Float32Array(9),
    ID = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0];
  for (const p of parts) {
    if (p.far || !p.geometry?.position || !p.geometry.index) continue;
    if (p.mat !== 'water' && p.anchors)
      for (const a of p.anchors)
        if (a.pos && a.up && !a.rig) given.push({ ...a, up: a.up[1] < 0 ? a.up.map((v) => -v) : a.up });
    if (!p.instances && (p.mat === 'leaf' || p.mat === 'blade')) solids.push(p.geometry.position);
    if (p.mat === 'glass' || p.mat === 'water' || /^blinds/.test(p.name || '')) continue;
    const g = p.geometry,
      P = g.position,
      I = g.index,
      A = p.instances || ID,
      ni = A.length / 16,
      leaf = p.mat === 'leaf' || p.mat === 'blade';
    const big = ni > 40,
      stride = big ? 9 : 6,
      gain = ((leaf ? 1.1 : 4) * stride) / 3 / (C * C);
    for (let n = 0; n < ni; n++) {
      const q = n * 16;
      for (let t = 0; t < I.length; t += stride) {
        for (let k = 0; k < 3; k++) {
          const v = I[t + k] * 3,
            x = P[v],
            y = P[v + 1],
            z = P[v + 2];
          I3[k * 3] = A[q] * x + A[q + 1] * y + A[q + 2] * z + A[q + 3];
          I3[k * 3 + 1] = A[q + 4] * x + A[q + 5] * y + A[q + 6] * z + A[q + 7];
          I3[k * 3 + 2] = A[q + 8] * x + A[q + 9] * y + A[q + 10] * z + A[q + 11];
        }
        const ax = I3[0],
          ay = I3[1],
          az = I3[2],
          ux = I3[3] - ax,
          uy = I3[4] - ay,
          uz = I3[5] - az,
          vx = I3[6] - ax,
          vy = I3[7] - ay,
          vz = I3[8] - az;
        const cx = uy * vz - uz * vy,
          cy = uz * vx - ux * vz,
          cz = ux * vy - uy * vx,
          ar = Math.sqrt(cx * cx + cy * cy + cz * cz) * 0.5;
        const c = cell(ax + (ux + vx) / 3, ay + (uy + vy) / 3, az + (uz + vz) / 3);
        if (c < 0) continue;
        const e = Math.max(Math.abs(ux) + Math.abs(uy) + Math.abs(uz), Math.abs(vx) + Math.abs(vy) + Math.abs(vz));
        if (e < C * 1.5 || big) {
          occ[c] += ar * gain;
        } else {
          const s = Math.min(60, Math.ceil(e / C)),
            w = (ar * gain * 2) / ((s + 1) * (s + 2));
          for (let i = 0; i <= s; i++)
            for (let j = 0; j <= s - i; j++) {
              const d = cell(ax + (ux * i + vx * j) / s, ay + (uy * i + vy * j) / s, az + (uz * i + vz * j) / s);
              if (d >= 0) occ[d] += w;
            }
        }
        if (
          (t % 18 === 0 || (stride === 6 && g.extra && g.extra[I[t] * 4] >= 4 && g.extra[I[t] * 4] < 5)) &&
          ar > 1e-6 &&
          ay > -0.3 &&
          ay < 3 &&
          leaf &&
          !big &&
          !p.rig
        ) {
          const v = I[t],
            up = Math.abs(cy) / (ar * 2);
          const mode = g.extra ? g.extra[v * 4] : 0;
          const bloom = p.mat === 'leaf' && mode >= 4 && mode < 5;
          const md = Math.floor(mode),
            broad = p.mat === 'blade' || (md === 1 && mode - md < 0.5) || md === 7 || ay < -0.1;
          if (
            (bloom || broad) &&
            up > (bloom ? 0.3 : 0.8) &&
            (bloom || ar > 0.00015 || ay < -0.1) &&
            (bloom || (ay < -0.1 && t % 90 === 0) || t % 36 === 0)
          ) {
            const sg = cy < 0 ? -1 : 1,
              k = (0.5 / ar) * sg;
            cand.push({
              c,
              kind: bloom ? 'bloom' : ay < (L.water ?? -0.2) + 0.12 && W.poolSD(ax, az) < 0 ? 'pad' : 'perch',
              pos: [ax + (ux + vx) / 3, ay + (uy + vy) / 3, az + (uz + vz) / 3],
              up: [cx * k, cy * k, cz * k],
              r: bloom ? 0.04 : 0.08,
              wind: g.wind ? Array.from(g.wind.subarray(v * 4, v * 4 + 4)) : [0, 0, 0, 0],
              ip: Array.from(A.slice(q + 12, q + 16)),
              extra: g.extra ? Array.from(g.extra.subarray(v * 4, v * 4 + 4)) : [0, 0, 0, 0],
              uv: g.uv ? [g.uv[v * 2], g.uv[v * 2 + 1]] : [0, 0],
              auto: true,
            });
          }
        }
      }
    }
  }
  const groundFloor = (x, z) => (W.poolSD(x, z) < 0 ? L.water : W.groundH(x, z));
  const solid = new Uint8Array(N),
    roof = new Float32Array(nx * nz);
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + (i + 0.5) * C,
        z = z0 + (k + 0.5) * C;
      const fl = i & 1 && i > 0 ? roof[i - 1 + k * nx] : k & 1 ? roof[i + (k - 1) * nx] : groundFloor(x, z);
      const col = W.inside(x, 1.5, z, 0.1),
        lim = col ? W.roofAt(x, z) - 0.1 : -9,
        mid = z > L.z0 + 0.1 || (L.wz0 != null && z < (L.wz1 ?? L.z0) - 0.1);
      for (let j = 0; j < ny; j++) {
        const y = y0 + (j + 0.5) * C,
          c = i + j * sy + k * sz;
        if (y < fl || occ[c] > 0.35 || (mid ? y > lim : !W.inside(x, y, L.wz1 != null ? (L.z0 + L.wz1) / 2 : z, 0.1)))
          solid[c] = 1;
      }
      roof[i + k * nx] = fl;
    }
  for (const a of avoid) {
    const R = Math.ceil(a.radius / C),
      c0 = [a.center[0] - x0, a.center[1] - y0, a.center[2] - z0].map((v) => Math.floor(v / C));
    for (let k = -R; k <= R; k++)
      for (let j = -R; j <= R; j++)
        for (let i = -R; i <= R; i++) {
          if ((i * i + j * j + k * k) * C * C > a.radius * a.radius) continue;
          const X = c0[0] + i,
            Y = c0[1] + j,
            Z = c0[2] + k;
          if (X >= 0 && Y >= 0 && Z >= 0 && X < nx && Y < ny && Z < nz) solid[X + Y * sy + Z * sz] = 1;
        }
  }
  const D = new Float32Array(N);
  for (let c = 0; c < N; c++) D[c] = solid[c] ? 0 : 20;
  const nb = [
    [-1, 0, 0],
    [0, -1, 0],
    [0, 0, -1],
    [-1, -1, 0],
    [1, -1, 0],
    [-1, 0, -1],
    [1, 0, -1],
    [0, -1, -1],
    [0, 1, -1],
  ].map(([a, b, c]) => [a + b * sy + c * sz, Math.hypot(a, b, c)]);
  const off = nb.map((a) => a[0]),
    wt = nb.map((a) => a[1]);
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1, c = 1 + j * sy + k * sz; i < nx - 1; i++, c++) {
        let d = D[c];
        if (d === 0) continue;
        for (let m = 0; m < 9; m++) {
          const e = D[c + off[m]] + wt[m];
          if (e < d) d = e;
        }
        D[c] = d;
      }
  for (let k = nz - 2; k > 0; k--)
    for (let j = ny - 2; j > 0; j--)
      for (let i = nx - 2, c = i + j * sy + k * sz; i > 0; i--, c--) {
        let d = D[c];
        if (d === 0) continue;
        for (let m = 0; m < 9; m++) {
          const e = D[c - off[m]] + wt[m];
          if (e < d) d = e;
        }
        D[c] = d;
      }
  for (let c = 0; c < N; c++) D[c] = D[c] > 0 ? Math.min(2, (D[c] - 0.5) * C) : 0;
  const comp = new Int32Array(N),
    Q = new Int32Array(N),
    nb6 = [-1, 1, -sy, sy, -sz, sz],
    jTop = Math.min(ny - 1, Math.ceil((yMax + 0.3 - y0) / C)),
    sizes = [0];
  let top = 0;
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < jTop; j++)
      for (let i = 1, c = 1 + j * sy + k * sz; i < nx - 1; i++, c++) {
        if (D[c] < 0.3 || comp[c]) continue;
        const id = sizes.length;
        let n = 1,
          h = 0;
        Q[0] = c;
        comp[c] = id;
        while (h < n) {
          const e = Q[h++];
          for (const o of nb6) {
            const g = e + o;
            if (!comp[g] && D[g] >= 0.3 && ((g / sy) | 0) % ny < jTop) {
              comp[g] = id;
              Q[n++] = g;
            }
          }
        }
        sizes.push(n);
        if (n > sizes[top]) top = id;
      }
  if (sizes.length > 2)
    for (let c = 0; c < N; c++) if (comp[c] && comp[c] !== top && !(wing && sizes[comp[c]] > 3000)) D[c] = 0.2;
  const clear = (x, y, z) => {
    const fx = (x - x0) / C - 0.5,
      fy = (y - y0) / C - 0.5,
      fz = (z - z0) / C - 0.5,
      i = Math.floor(fx),
      j = Math.floor(fy),
      k = Math.floor(fz);
    if (i < 0 || j < 0 || k < 0 || i >= nx - 1 || j >= ny - 1 || k >= nz - 1) return 0;
    const u = fx - i,
      v = fy - j,
      w = fz - k,
      c = i + j * sy + k * sz;
    const a = (D[c] * (1 - u) + D[c + 1] * u) * (1 - v) + (D[c + sy] * (1 - u) + D[c + sy + 1] * u) * v,
      o = c + sz;
    return (
      a * (1 - w) + ((D[o] * (1 - u) + D[o + 1] * u) * (1 - v) + (D[o + sy] * (1 - u) + D[o + sy + 1] * u) * v) * w
    );
  };
  const S = new Float32Array(N).fill(-1);
  const sunRaw = (x, y, z, skip = 0.2) => {
    let a = 0,
      last = -1;
    for (let d = skip; d < 16; d += C * 0.8) {
      const c = cell(x + sunDir[0] * d, y + sunDir[1] * d, z + sunDir[2] * d);
      if (c < 0) break;
      if (c === last) continue;
      last = c;
      a += occ[c];
      if (a > 12) return 0;
    }
    return Math.exp(-a * 0.3);
  };
  const sun = (x, y, z) => {
    const i = Math.floor((x - x0) / C) & ~1,
      j = Math.floor((y - y0) / C) & ~1,
      k = Math.floor((z - z0) / C) & ~1;
    if (i < 0 || j < 0 || k < 0 || i >= nx || j >= ny || k >= nz) return 0;
    const c = i + j * sy + k * sz;
    if (S[c] < 0) S[c] = sunRaw(x0 + (i + 1) * C, y0 + (j + 1) * C, z0 + (k + 1) * C, 0.1);
    return S[c];
  };
  const approach = (pos, up) => {
    let best = null,
      bs = 0;
    for (let m = 0; m < 13; m++) {
      const a = m * 2.4,
        el = m === 0 ? 1 : m < 9 ? 0.6 : 0.8,
        h = Math.sqrt(1 - el * el);
      const d = [Math.cos(a) * h + up[0] * 0.3, el + (up[1] - 1) * 0.5, Math.sin(a) * h + up[2] * 0.3],
        l = Math.hypot(...d);
      if ((d[0] * up[0] + d[1] * up[1] + d[2] * up[2]) / l < 0.4) continue;
      let ok = true;
      for (const r of [0.28, 0.36]) {
        const c = cell(pos[0] + (d[0] / l) * r, pos[1] + (d[1] / l) * r, pos[2] + (d[2] / l) * r);
        if (c < 0 || solid[c]) ok = false;
      }
      if (!ok) continue;
      const p = [0, 1, 2].map((i) => pos[i] + (d[i] / l) * (m ? 0.6 : 0.5)),
        c = clear(...p),
        s = Math.min(c, 0.6) + (m ? 0.25 : 0);
      if (s > bs && c > 0.22) {
        bs = s;
        best = p;
      }
    }
    return best;
  };
  const near = (p) =>
    avoid.some((a) => Math.hypot(p[0] - a.center[0], p[1] - a.center[1], p[2] - a.center[2]) < a.radius + 0.3);
  const zMin = wing && L.wz0 != null ? L.wz0 : L.z0,
    inBounds = (p) =>
      (p[0] > L.x0 && p[0] < L.x1 && p[2] > L.z0 && p[2] < L.z1) || (zMin < L.z0 && W.inWing?.(p[0], p[2]));
  const out = [],
    pads = [];
  const free = (p, r) => !out.some((o) => Math.hypot(o.pos[0] - p[0], o.pos[1] - p[1], o.pos[2] - p[2]) < r);
  const take = (a, gap) => {
    if (near(a.pos) || !free(a.pos, gap)) return false;
    const ap = approach(a.pos, a.up);
    if (!ap) return false;
    const s = sunRaw(a.pos[0], a.pos[1] + 0.03, a.pos[2], 0.35);
    const wind = a.wind || [a.sway || 0, a.phase || 0, 0, a.stiff ?? 0.5];
    const o = {
      species: a.species,
      kind: a.kind,
      pos: a.pos,
      up: a.up,
      r: a.r || 0.05,
      sun: s,
      approach: ap,
      wind,
      ip: a.ip || [0, 0, 0, 0],
      extra: a.extra || [0, 0, 0, 0],
      uv: a.uv || [0.5, 0.5],
    };
    (a.kind === 'pad' ? pads : out).push(o);
    return true;
  };
  function snap(list) {
    if (!list.length) return;
    const M = new Map(),
      id = (x, y, z) => (Math.floor(x * 4) + 256) * 262144 + (Math.floor(y * 4) + 256) * 512 + Math.floor(z * 4) + 256;
    for (const a of list) {
      a.bd = 0.0064;
      for (let k = 0; k < 8; k++) {
        const q = id(
          a.pos[0] + (k & 1 ? 0.08 : -0.08),
          a.pos[1] + (k & 2 ? 0.08 : -0.08),
          a.pos[2] + (k & 4 ? 0.08 : -0.08),
        );
        let l = M.get(q);
        if (!l) M.set(q, (l = []));
        if (!l.includes(a)) l.push(a);
      }
    }
    for (const p of parts) {
      const g = p.geometry;
      if (p.instances || p.far || !g?.extra || !g.wind || !g.uv || p.mat !== 'leaf') continue;
      const P = g.position;
      let lq = -1,
        l;
      for (let i = 0; i < P.length; i += 6) {
        if (P[i + 1] > 3.3) continue;
        const q = id(P[i], P[i + 1], P[i + 2]);
        if (q !== lq) {
          lq = q;
          l = M.get(q);
        }
        if (!l) continue;
        for (const a of l) {
          const d = (P[i] - a.pos[0]) ** 2 + (P[i + 1] - a.pos[1]) ** 2 + (P[i + 2] - a.pos[2]) ** 2,
            v = (i / 3) * 4;
          if (d < a.bd && g.wind[v] > 0) {
            a.bd = d;
            a.g = g;
            a.v = v;
          }
        }
      }
    }
    for (const a of list)
      if (a.g) {
        const { g, v } = a;
        a.wind = Array.from(g.wind.subarray(v, v + 4));
        a.wind[2] = 0;
        a.extra = Array.from(g.extra.subarray(v, v + 4));
        delete a.g;
      }
  }
  function roomy(list) {
    const F = 0.5;
    if (!list.length) return list;
    const G = new Uint8Array(64 * 64 * 16);
    for (const a of list) a.hits = 0;
    const id = (x, y, z) => (x + 64) * 65536 + (y + 64) * 256 + z + 128,
      M = new Map(),
      gk = (x, y, z) => ((x + 32) & 63) + ((z + 40) & 63) * 64 + ((y + 4) & 15) * 4096;
    for (const a of list)
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const q = a.pos.map((v, i) => v + [dx, dy, dz][i] * 0.12),
              k = id(Math.floor(q[0] / F), Math.floor(q[1] / F), Math.floor(q[2] / F));
            G[gk(Math.floor(q[0] / F), Math.floor(q[1] / F), Math.floor(q[2] / F))] = 1;
            let l = M.get(k);
            if (!l) M.set(k, (l = []));
            if (!l.includes(a)) l.push(a);
          }
    for (const P of solids)
      for (let i = 0; i < P.length; i += 3) {
        const y = P[i + 1];
        if (y > 3.2) continue;
        const cx = Math.floor(P[i] / F),
          cy = Math.floor(y / F),
          cz = Math.floor(P[i + 2] / F);
        if (!G[gk(cx, cy, cz)]) continue;
        const l = M.get(id(cx, cy, cz));
        if (!l) continue;
        for (const a of l) {
          const x = P[i] - a.pos[0],
            u = y - a.pos[1],
            z = P[i + 2] - a.pos[2];
          if (x * x + z * z > 0.006) continue;
          const h = x * a.up[0] + u * a.up[1] + z * a.up[2];
          if (h > (a.kind === 'bloom' ? 0.03 : 0.02) && h < 0.15) a.hits++;
        }
      }
    return list.filter((a) => a.hits < (a.kind === 'bloom' ? 40 : 3));
  }
  const pick = [],
    kept = { bloom: 0, perch: 0, pad: 0 },
    cap = { bloom: 55, perch: 35, pad: 10 };
  const order = given
    .filter((a) => a.kind in cap && a.up[1] > 0.45 && a.pos[1] < 3 && inBounds(a.pos) && !near(a.pos))
    .map((a) => [rng() + (a.r || 0.05) * 8, a])
    .sort((p, q) => q[0] - p[0]);
  const quota = { bloom: 0, perch: 0, pad: 0 };
  for (const [, a] of order) {
    if (
      quota[a.kind] >= cap[a.kind] * 4 ||
      pick.some(
        (o) =>
          Math.abs(o.pos[0] - a.pos[0]) < 0.25 &&
          Math.abs(o.pos[2] - a.pos[2]) < 0.25 &&
          Math.abs(o.pos[1] - a.pos[1]) < 0.25,
      )
    )
      continue;
    if (a.kind === 'pad' || approach(a.pos, a.up)) {
      pick.push(a);
      quota[a.kind]++;
      a.s0 = sunRaw(a.pos[0], a.pos[1] + 0.03, a.pos[2], 0.35) + (a.r || 0.05) * 4;
    }
  }
  for (const a of roomy(pick).sort((p, q) => q.s0 - p.s0))
    if (kept[a.kind] < cap[a.kind] && take({ ...a, pos: [...a.pos] }, a.kind === 'bloom' ? 0.35 : 0.5)) kept[a.kind]++;
  snap(out);
  const haveGiven = kept.bloom >= 8;
  for (let i = cand.length - 1; i > 0; i--) {
    const j = (rng() * (i + 1)) | 0;
    [cand[i], cand[j]] = [cand[j], cand[i]];
  }
  const want = { bloom: haveGiven ? 0 : 30, perch: Math.max(10, 40 - kept.perch), ground: 0, pad: 8 };
  const cnt = { bloom: 0, perch: 0, ground: 0, pad: 0 };
  let tries = 0;
  const short = [];
  for (const a of cand) {
    if (!want[a.kind] || short.length > 260 || !inBounds(a.pos)) continue;
    if (a.kind === 'perch' && (a.pos[1] < 0.4 || a.pos[1] > 2.3)) continue;
    if (a.wind[0] > (a.kind === 'bloom' ? lim * 2 : lim) || near(a.pos)) continue;
    if (
      short.some(
        (o) =>
          o.kind === a.kind &&
          Math.abs(o.pos[0] - a.pos[0]) < 0.4 &&
          Math.abs(o.pos[2] - a.pos[2]) < 0.4 &&
          Math.abs(o.pos[1] - a.pos[1]) < 0.4,
      )
    )
      continue;
    if (++tries > 5000) break;
    if (!approach(a.pos, a.up)) continue;
    a.s0 = sunRaw(a.pos[0], a.pos[1] + 0.03, a.pos[2], 0.35);
    short.push(a);
  }
  for (const a of roomy(short).sort((p, q) => q.s0 - p.s0)) {
    if (cnt[a.kind] < want[a.kind] && take(a, a.kind === 'bloom' ? 0.3 : 0.7)) cnt[a.kind]++;
  }
  return {
    clear,
    sun,
    sunDir,
    bounds: { min: [L.x0 + 0.3, 0.15, zMin + 0.3], max: [L.x1 - 0.3, yMax, L.z1 - 0.3] },
    anchors: out.slice(0, maxAnchors),
    pads,
    floor: (x, z) =>
      roof[Math.max(0, Math.min(nx - 1, ((x - x0) / C) | 0)) + Math.max(0, Math.min(nz - 1, ((z - z0) / C) | 0)) * nx],
  };
}
