//
//
import { wildSite } from '../../../forest/chasm-wild-site.js';
import { clamp, sat, mix, ss, ih, vn, fbm } from '../../../forest/snoise.js';
import { camera } from '../../../forest/vista.js';
import * as PLAN from '../p4/plan.js';
import { REF, ref } from './ref.js';
import { FACES } from '../../scarp4/mix-frame-faces.js';

const REF0 = await ref;
let FM = null;
import('../../../forest/index.js').then(
  (m) => {
    FM = m.default;
  },
  () => {},
);
export { PLAN };
export const param = (ctx, k, d) => {
  const v = +(ctx.param?.('grove.' + k, d) ?? d);
  return Number.isFinite(v) ? v : d;
};
const fin = Number.isFinite;
//
export const wallU = (x, z) => (x + 110) * 0.866 - (z - 80) * 0.5,
  wallD = (x, z) => (x + 110) * 0.5 + (z - 80) * 0.866;

//
export function site(ctx, fresh) {
  const S = wildSite(ctx);
  if (!S) return null;
  if (fresh || !S.p4grove) S.p4grove = make(ctx, S);
  return S.p4grove;
}

function dist(src, nx, nz, c) {
  const d = Float32Array.from(src, (v) => (v ? 0 : 1e4)),
    b = c * 1.4142;
  for (const s of [1, -1])
    for (let jj = 0; jj < nz; jj++)
      for (let ii = 0; ii < nx; ii++) {
        const i = s > 0 ? ii : nx - 1 - ii,
          j = s > 0 ? jj : nz - 1 - jj,
          k = j * nx + i;
        let v = d[k];
        if (!v) continue;
        if (ii > 0) v = Math.min(v, d[k - s] + c);
        if (jj > 0) {
          const q = k - s * nx;
          v = Math.min(v, d[q] + c);
          if (ii > 0) v = Math.min(v, d[q - s] + b);
          if (ii < nx - 1) v = Math.min(v, d[q + s] + b);
        }
        d[k] = v;
      }
  return d;
}
function box(src, nx, nz, r) {
  const pass = (A, n, m, si, sj) => {
    const o = new Float32Array(A.length),
      w = 1 / (2 * r + 1);
    for (let j = 0; j < m; j++) {
      const b = j * sj,
        at = (i) => A[b + clamp(i, 0, n - 1) * si];
      let s = 0;
      for (let i = -r; i <= r; i++) s += at(i);
      for (let i = 0; i < n; i++) {
        o[b + i * si] = s * w;
        s += at(i + r + 1) - at(i - r);
      }
    }
    return o;
  };
  return pass(pass(src, nx, nz, 1, nx), nz, nx, nx, 1);
}
//
function near(L, x, z) {
  let b = 1e18,
    o = null;
  for (let i = 1; i < L.length; i++) {
    const a = L[i - 1],
      c = L[i],
      dx = c[0] - a[0],
      dz = c[2] - a[2],
      t = sat(((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)),
      px = a[0] + dx * t,
      pz = a[2] + dz * t,
      d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < b) {
      b = d;
      o = [px, pz, (a[3] || 0) + ((c[3] || 0) - (a[3] || 0)) * t];
    }
  }
  o.push(Math.sqrt(b));
  return o;
}

//
const isA = (v) => Array.isArray(v) || ArrayBuffer.isView(v);
const vec = (v) =>
  !v ? null : isA(v) ? (v.length >= 3 ? [v[0], v[1], v[2]] : null) : fin(v.x) ? [v.x, v.y, v.z] : null;
const posOf = (o) => o && (isA(o) ? vec(o) : vec(o.p || o.pos || o.at || o.c || o.top || o));
function readLedge(l) {
  const p = posOf(l);
  if (!p || !fin(p[0] + p[2])) return null;
  const r = (isA(l) ? l[3] : (l.r ?? l.rad ?? l.radius ?? l.size ?? (l.w && l.w / 2))) || 3;
  return { x: p[0], y: fin(p[1]) ? p[1] : NaN, z: p[2], r: clamp(r, 1, 14), named: true };
}
function readScar(s) {
  const p = posOf(s);
  if (!p || !fin(p[0] + p[2])) return null;
  const r = isA(s) ? s[3] || 6 : (s.r ?? s.rad ?? s.radius ?? (s.size ?? s.w ?? s.width ?? 12) / 2);
  return {
    x: p[0],
    y: p[1],
    z: p[2],
    r: clamp(r, 2, 30),
    age: s.age ?? (s.fresh !== undefined ? 1 - s.fresh : 0.5),
    gully: /gully|cleft|chute|couloir/.test(s.kind || s.type || ''),
    foot: vec(s.foot || s.base),
  };
}
const cellOf = (C, x, z) => {
  const i = Math.floor((x - C.x0) / C.cell),
    j = Math.floor((z - C.z0) / C.cell);
  return i < 0 || j < 0 || i >= C.nx || j >= C.nz ? -1 : j * C.nx + i;
};
function topOf(C, x, z) {
  const k = cellOf(C, x, z),
    T = C.top;
  if (k < 0 || !fin(T[k])) return null;
  const fx = (x - C.x0) / C.cell - 0.5,
    fz = (z - C.z0) / C.cell - 0.5,
    i = Math.floor(fx),
    j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= C.nx - 1 || j >= C.nz - 1) return T[k];
  const q = j * C.nx + i,
    a = T[q],
    b = T[q + 1],
    c = T[q + C.nx],
    d = T[q + C.nx + 1],
    u = fx - i,
    v = fz - j;
  return fin(a + b + c + d) ? (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v : T[k];
}
//
function meshCover(pieces) {
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  for (const { pos: p } of pieces)
    for (let i = 0; i < p.length; i += 3) {
      x0 = Math.min(x0, p[i]);
      x1 = Math.max(x1, p[i]);
      z0 = Math.min(z0, p[i + 2]);
      z1 = Math.max(z1, p[i + 2]);
    }
  if (!(x1 > x0)) return null;
  const cell = Math.max(1.5, Math.sqrt(((x1 - x0) * (z1 - z0)) / 6e4)),
    nx = Math.ceil((x1 - x0) / cell) + 1,
    nz = Math.ceil((z1 - z0) / cell) + 1,
    top = new Float32Array(nx * nz).fill(NaN);
  const put = (x, y, z) => {
    const k = (((z - z0) / cell) | 0) * nx + (((x - x0) / cell) | 0);
    if (!(top[k] >= y)) top[k] = y;
  };
  for (const { pos: p, idx: I } of pieces)
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3,
        b = I[t + 1] * 3,
        c = I[t + 2] * 3,
        n = clamp(
          Math.ceil(
            Math.max(
              Math.abs(p[a] - p[b]),
              Math.abs(p[a + 2] - p[b + 2]),
              Math.abs(p[a] - p[c]),
              Math.abs(p[a + 2] - p[c + 2]),
            ) / cell,
          ),
          1,
          10,
        );
      put(p[a], p[a + 1], p[a + 2]);
      if (n > 1)
        for (let i = 0; i <= n; i++)
          for (let j = 0; j <= n - i; j++) {
            const u = i / n,
              v = j / n,
              w = 1 - u - v;
            put(
              p[a] * w + p[b] * u + p[c] * v,
              p[a + 1] * w + p[b + 1] * u + p[c + 1] * v,
              p[a + 2] * w + p[b + 2] * u + p[c + 2] * v,
            );
          }
    }
  return { x0, z0, cell, nx, nz, top };
}
const fnOf = (o, names) => {
  for (const k of names.split(' '))
    if (typeof o[k] === 'function')
      return (x, z) => {
        try {
          return o[k](x, z);
        } catch {
          return null;
        }
      };
  return null;
};

function make(ctx, S) {
  const t0 = performance.now(),
    T = ctx.terrain,
    P = (k, d) => param(ctx, k, d);
  const x0 = REF.x0,
    z0 = REF.z0,
    c = 3,
    nx = (REF.nx - 1) * 2 + 1,
    nz = (REF.nz - 1) * 2 + 1,
    N = nx * nz,
    x1 = x0 + (nx - 1) * c,
    z1 = z0 + (nz - 1) * c;
  const cx = (k) => x0 + (k % nx) * c,
    cz = (k) => z0 + ((k / nx) | 0) * c,
    F32 = (v) => new Float32Array(N).fill(v || 0),
    U8 = () => new Uint8Array(N);
  const idx = (x, z) => {
    const i = Math.round((x - x0) / c),
      j = Math.round((z - z0) / c);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
  };
  const lerp = (A, x, z) => {
    const fx = clamp((x - x0) / c, 0, nx - 1.001),
      fz = clamp((z - z0) / c, 0, nz - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * nx + i;
    return (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + nx] * (1 - u) + A[k + nx + 1] * u) * v;
  };
  //
  const srcs = [],
    ledges = [],
    scars = [],
    accents = [],
    owners = [],
    grown = [];
  const take = (o, name, old) => {
    if (!o || typeof o !== 'object') return;
    const n0 = ledges.length + scars.length + srcs.length + accents.length;
    for (const l of [].concat(o.ledges || [], old ? [] : o.benches || [])) {
      const q = readLedge(l);
      if (q && !ledges.some((p) => Math.abs(p.x - q.x) + Math.abs(p.z - q.z) < 0.5)) ledges.push(q);
    }
    for (const s of [].concat(o.scars || [])) {
      const q = readScar(s);
      if (q && !scars.some((p) => Math.abs(p.x - q.x) + Math.abs(p.z - q.z) < 0.5)) {
        q.old = old;
        scars.push(q);
      }
    }
    for (const s of [].concat(FM?.[name + 'Spots'] || [], o.trees || o.accents || [])) {
      const p = posOf(s);
      if (p) accents.push(p);
    }
    if (old) return;
    for (const l of [].concat(o.grow || o.pockets || [])) {
      const q = readLedge(l);
      if (q) grown.push(q);
    }
    let C = o.cover?.top && o.cover.nx > 0 ? o.cover : null;
    if (!C && o.pieces?.length)
      try {
        C = meshCover(o.pieces.filter((p) => p.pos && p.idx));
      } catch {}
    const s = {
      name,
      C,
      loose: !!o.loose || (o.role !== 'wall' && /scree|debris|rubble/.test(name)),
      fn: fnOf(o, 'inside owns has weightAt movedAt changedAt maskAt onRock'),
      bare: fnOf(o, 'bareAt clearAt claimAt keepOut'),
      wood: fnOf(o, 'forestAt treesAt woodAt'),
      floor: fnOf(o, 'floorAt topAt'),
      room: fnOf(o, 'treeRoom roomAt'),
    };
    if (C || s.fn || s.bare || s.wood || s.floor) srcs.push(s);
    if (ledges.length + scars.length + srcs.length + accents.length > n0 && !owners.includes(name)) owners.push(name);
  };
  for (const s of ctx.flint?.sets || []) if (s.owner !== 'p4grove') take(s, s.owner || '', !/^p4/.test(s.owner || ''));
  for (const k of Object.keys(T)) if (/^p4/.test(k)) take(T[k], k);
  for (const k in FM || {})
    if (/Spots$/.test(k) && Array.isArray(FM[k]))
      for (const s of FM[k]) {
        const p = posOf(s);
        if (p) accents.push(p);
        if (s?.hints) take(s.hints, k.slice(0, -5));
      }
  const land = T.baseHeightAt || T.heightAt,
    covs = srcs.filter((s) => s.C),
    floors = srcs.filter((s) => s.floor && !s.C),
    surf = T.surfaceAt || S.H;
  const floorAt = (x, z) => {
    for (const s of floors) {
      const v = s.floor(x, z);
      if (v != null && fin(v)) return v;
    }
    return null;
  };
  const base = floors.length ? (x, z) => floorAt(x, z) ?? surf(x, z) : surf;
  //
  const roomAt = (x, z) => {
    for (const s of floors)
      if (s.room) {
        const v = s.floor(x, z);
        if (v != null && fin(v)) {
          const r = s.room(x, z);
          if (r != null && fin(r)) return r;
        }
      }
    return 1e4;
  };
  const H = !covs.length
    ? base
    : (x, z) => {
        let y = base(x, z);
        for (const s of covs) {
          const t = topOf(s.C, x, z);
          if (t === null) continue;
          if (t > y + 0.3) y = t;
          //
          else if (Math.abs(t - y) < 0.5) {
            const l = land(x, z);
            if (l > t + 0.5 && l < t + 5) y = l;
          }
        }
        return y;
      };
  const rock = (x, z) =>
    fin(T.rockTopAt?.(x, z) ?? T.flintTopAt?.(x, z) ?? NaN) || covs.some((s) => topOf(s.C, x, z) !== null);
  //
  const G = F32(),
    D = F32(),
    OWN = U8(),
    CH = U8(),
    LOOSE = U8(),
    BARE = F32(),
    WOOD = F32(-1);
  for (let k = 0; k < N; k++) G[k] = H(cx(k), cz(k));
  if (REF0) {
    const R = Float32Array.from(REF0, (v, q) => G[((q / REF.nx) | 0) * 2 * nx + (q % REF.nx) * 2] - v);
    for (let k = 0; k < N; k++) {
      const i = k % nx,
        j = (k / nx) | 0,
        a = Math.min(REF.nx - 2, i >> 1),
        b = Math.min(REF.nz - 2, j >> 1),
        u = i / 2 - a,
        v = j / 2 - b,
        q = b * REF.nx + a;
      D[k] = mix(mix(R[q], R[q + 1], u), mix(R[q + REF.nx], R[q + REF.nx + 1], u), v);
    }
  }
  let moved = 0;
  for (let k = 0; k < N; k++) {
    const x = cx(k),
      z = cz(k),
      d = Math.abs(D[k]);
    if (d > 2.5) {
      CH[k] = 1;
      moved++;
    }
    for (const s of srcs) {
      if (s.C) {
        const q = cellOf(s.C, x, z);
        if (q >= 0 && fin(s.C.top[q]) && (s.loose || !REF0 || d > 1.5)) {
          OWN[k] = 1;
          if (s.loose) LOOSE[k] = 1;
          if (s.C.claim) BARE[k] = Math.max(BARE[k], s.C.claim[q] / 255);
        }
      }
      if (s.fn && +s.fn(x, z) > 0.5) OWN[k] = 1;
      if (s.floor && !s.C && d > 1) {
        const v = s.floor(x, z);
        if (v != null && fin(v)) OWN[k] = 1;
      }
      if (s.bare) BARE[k] = Math.max(BARE[k], sat(+s.bare(x, z) || 0));
      if (s.wood) {
        const w = s.wood(x, z);
        if (w != null && fin(w)) WOOD[k] = w;
      }
    }
    if (OWN[k]) CH[k] = 1;
  }
  const chD = dist(CH, nx, nz, c);
  const live = scars.filter((s) => {
    const k = idx(s.x, s.z);
    return !s.old || (k >= 0 && chD[k] <= 6);
  });
  //
  const at = (A, i, j) => A[clamp(j, 0, nz - 1) * nx + clamp(i, 0, nx - 1)];
  const GB = box(G, nx, nz, 1),
    GW = box(box(G, nx, nz, 5), nx, nz, 5);
  const SL = F32(),
    DX = F32(),
    DZ = F32(),
    UP = F32(),
    DN = F32(),
    FACE = U8(),
    ZN = U8();
  const M = PLAN.MASSES || {};
  const massD = (m, x, z) => {
    if (!m) return 1e9;
    const a = near(m.rim, x, z),
      b = near(m.foot, x, z);
    return Math.max(0, a[3] + b[3] - Math.hypot(a[0] - b[0], a[1] - b[1]));
  };
  const split = PLAN.splitX || (() => 130);
  //
  const zoneOf = (x, z) => {
    if (x < 0) {
      const u = wallU(x, z),
        d = wallD(x, z);
      return u > 26 && u < 84 && d > -30 && d < 60 ? 4 : 0;
    }
    if (x > 50 && x < split(z) - 8 && z > -20 && z < 60) return 1;
    if (x > 80 && z < -70 && massD(M.head, x, z) < 60) return 2;
    if (x > 125 && z > -110 && massD(M.band, x, z) < 60) return 3;
    return 0;
  };
  const zMoved = [0, 0, 0, 0, 0],
    RING = Array.from({ length: 24 }, (_, n) => {
      const r = 2 + 3 * (n >> 3),
        a = (n & 7) * 0.7854;
      return [Math.round(Math.cos(a) * r), Math.round(Math.sin(a) * r)];
    });
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i,
        bx = (at(GB, i + 2, j) - at(GB, i - 2, j)) / 12,
        bz = (at(GB, i, j + 2) - at(GB, i, j - 2)) / 12,
        l = Math.hypot(bx, bz) || 1e-6;
      SL[k] = Math.max(
        (Math.hypot(at(G, i + 1, j) - at(G, i - 1, j), at(G, i, j + 1) - at(G, i, j - 1)) / 6) * 0.85,
        l,
      );
      DX[k] = -bx / l;
      DZ[k] = -bz / l;
      let hi = G[k],
        lo = G[k];
      for (const [a, b] of RING) {
        const v = at(G, i + a, j + b);
        if (v > hi) hi = v;
        if (v < lo) lo = v;
      }
      UP[k] = hi;
      DN[k] = lo;
      if (SL[k] > 1.05 && hi - lo > 16) FACE[k] = 1;
      ZN[k] = zoneOf(cx(k), cz(k));
      if (CH[k] && !LOOSE[k] && (Math.abs(D[k]) > 4 || OWN[k])) zMoved[ZN[k]]++;
    }
  const fD = dist(FACE, nx, nz, c),
    built = (z) => zMoved[z] > 60;
  //
  const gAt = (x, z) => (x > x0 && z > z0 && x < x1 && z < z1 ? lerp(G, x, z) : S.gAt(x, z));
  const hidden = (p, x, y, z, slack = 1) => {
    const dx = x - p[0],
      dy = y - p[1],
      dz = z - p[2],
      l = Math.hypot(dx, dz);
    for (let s = 4; s < l - 4; s += 3 + s * 0.03) {
      const u = s / l;
      if (gAt(p[0] + dx * u, p[2] + dz * u) > p[1] + dy * u + slack) return true;
    }
    return false;
  };
  const early = [],
    FILM = S.films?.[0];
  try {
    for (const sh of FILM.FILM_SHOTS) {
      if (sh.t0 >= 15.9) continue;
      const n = clamp(Math.ceil((sh.t1 - sh.t0) / 0.7), 3, 7);
      for (let q = 0; q <= n; q++) {
        const t = mix(sh.t0 + 0.03, Math.min(sh.t1, 16) - 0.03, q / n),
          v = FILM.filmCamera(t);
        early.push(camera({ t, p: Array.from(v.position), q: Array.from(v.target), fov: v.fovY || sh.fov || 40 }));
      }
    }
  } catch {}
  if (!early.length) early.push(...S.early);
  //
  const ET = new Float32Array(REF.nx * REF.nz).fill(NaN);
  const earlyCell = (i, j) => {
    const q = j * REF.nx + i;
    if (ET[q] === ET[q]) return ET[q];
    const x = x0 + i * 6,
      z = z0 + j * 6,
      y0 = G[j * 2 * nx + i * 2];
    let top = 1e4;
    for (const e of early) {
      const dx = x - e.p[0],
        dz = z - e.p[2],
        w = dx * e.f[0] + dz * e.f[2];
      if (w < -6 || Math.abs(dx * e.r[0] + dz * e.r[2]) > Math.max(w, 0) * e.tw * 1.1 + 8) continue;
      if (Math.hypot(dx, dz) < 12) {
        top = -1e4;
        break;
      }
      const lo = e.yAt(x, z, -1.1),
        hi = e.yAt(x, z, 1.1);
      for (let h = 0; h <= 48; h += h < 12 ? 3 : 6) {
        const y = y0 + h;
        if (y >= top || y > hi) break;
        if (y >= lo - 3 && !hidden(e.p, x, Math.max(y, lo), z, 1.5)) {
          top = y - 3;
          break;
        }
      }
    }
    return (ET[q] = top);
  };
  const earlyTop = (x, z) => {
    const i = Math.round((x - x0) / 6),
      j = Math.round((z - z0) / 6);
    if (i < 1 || j < 1 || i >= REF.nx - 1 || j >= REF.nz - 1) return -1e4;
    return Math.min(
      earlyCell(i, j),
      earlyCell(i + (x > x0 + i * 6 ? 1 : -1), j),
      earlyCell(i, j + (z > z0 + j * 6 ? 1 : -1)),
    );
  };
  const seenEarly = (x, y, z, h) => y + h > earlyTop(x, z);
  const cams = S.cams,
    hero = S.hero;
  const pick = (t) => cams.reduce((b, m) => (!b || Math.abs(m.t - t) < Math.abs(b.t - t) ? m : b), null);
  const camAt = (t) => {
    try {
      const v = FILM.filmCamera(t);
      return camera({ t, p: Array.from(v.position), q: Array.from(v.target), fov: v.fovY || 40 });
    } catch {
      return pick(t);
    }
  };
  const views = [...new Set([20.5, 25.8, 28.5, 32].map(pick).filter(Boolean))];
  const ppm = (x, y, z) => {
    let b = 0;
    for (const m of cams) {
      const q = m.proj(x, y, z);
      if (q && Math.abs(q.x) < 1.1 && Math.abs(q.y) < 1.2) b = Math.max(b, 540 / m.th / q.w);
    }
    return b;
  };
  //
  //
  //
  const ZC = [
    null,
    [20.5, 16, 150, 0.0, 0.08, 0.36, 2, 20],
    [28.5, 24, 60, 0.32, 0.55, 0.66, 3, 24],
    [28.5, 20, 90, 0.0, 0.2, 0.42, 3, 26],
    [20.5, 25, 22, 0.3, 2, 2, 0, 7],
  ];
  Object.assign(ZC, FACES);
  const OPEN = P('give', 1),
    faces = [],
    CEIL = F32(1e4),
    ON = U8(),
    sun = PLAN.SUN || [-0.65, 0.24, 0.72];
  //
  const mouth = (ctx.works?.portals || []).find((p) => p.dir > 0 && fin(p.mouth))?.mouth ?? S.C.s1 + 35;
  const deck = [];
  for (let s = S.C.s0; s <= mouth; s += 6) deck.push(S.at(s, 0));
  const overDeck = (m, x, z) => {
    const dx = x - m.p[0],
      dz = z - m.p[2];
    for (let i = 1; i < deck.length; i++) {
      const a = deck[i - 1],
        b = deck[i],
        ex = b[0] - a[0],
        ez = b[2] - a[2],
        den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-6) continue;
      const ox = a[0] - m.p[0],
        oz = a[2] - m.p[2],
        t = (ox * ez - oz * ex) / den,
        u = (ox * dz - oz * dx) / den;
      if (t > 0.05 && t < 1 && u >= 0 && u <= 1) return m.p[1] + (mix(a[1], b[1], u) - m.p[1]) / t;
    }
    return -1e4;
  };
  //
  for (let zn = 1; zn <= (P('west', 0) ? 4 : 3); zn++) {
    const [tv, minH, reach, g0, g1, g2, nC, hw] = ZC[zn],
      m = zn === 1 || zn === 4 ? hero : pick(tv),
      isE = zn === 2 || zn === 3;
    if (!m || (isE && !built(zn))) continue;
    let a0 = 1e9,
      a1 = -1e9,
      l0 = 1e9,
      l1 = 0,
      L = 0,
      n = 0,
      bx0 = 1e9,
      bx1 = -1e9,
      bz0 = 1e9,
      bz1 = -1e9;
    const ok = (k) => k >= 0 && ZN[k] === zn && (isE ? chD[k] <= 6 : !built(zn) || chD[k] <= 12);
    for (let k = 0; k < N; k++) {
      if (!FACE[k] || !ok(k)) continue;
      const dx = cx(k) - m.p[0],
        dz = cz(k) - m.p[2],
        a = Math.atan2(dz, dx),
        l = Math.hypot(dx, dz);
      a0 = Math.min(a0, a);
      a1 = Math.max(a1, a);
      l0 = Math.min(l0, l);
      l1 = Math.max(l1, l);
      L += l;
      n++;
      bx0 = Math.min(bx0, cx(k));
      bx1 = Math.max(bx1, cx(k));
      bz0 = Math.min(bz0, cz(k));
      bz1 = Math.max(bz1, cz(k));
    }
    if (n < 6) continue;
    const da = 5 / (L / n),
      prof = [];
    //
    for (let i = 0; a0 + i * da <= a1; i++) {
      const a = a0 + (i + 0.5) * da,
        ux = Math.cos(a),
        uz = Math.sin(a),
        yAt = (l) => gAt(m.p[0] + ux * l, m.p[2] + uz * l);
      let best = null,
        s0 = -1,
        s1 = 0,
        y0 = 0,
        y1 = 0,
        hit = 0;
      const close = () => {
        if (s0 >= 0 && hit > 1 && (!best || y1 - y0 > best.h)) best = { l: s0, l2: s1, foot: y0, top: y1, h: y1 - y0 };
        s0 = -1;
        hit = 0;
      };
      for (let l = Math.max(10, l0 - 24); l < l1 + 30; l += 3) {
        const p = yAt(l),
          q = yAt(l + 3),
          k = idx(m.p[0] + ux * (l + 1.5), m.p[2] + uz * (l + 1.5));
        //
        if (zn === 1 && k >= 0 && ((ZN[k] !== 1 && (s0 >= 0 || cz(k) < -15)) || q > -38)) {
          close();
          break;
        }
        if (q - p > 2.4) {
          if (s0 < 0) {
            s0 = l;
            y0 = p;
          }
          s1 = l + 3;
          y1 = q;
          if (ok(k)) hit++;
        } else if (s0 >= 0 && (l - s1 > 12 || q < y1 - 6)) close();
      }
      close();
      if (!best || best.h < minH) continue;
      const x = m.p[0] + ux * best.l,
        z = m.p[2] + uz * best.l,
        tx = m.p[0] + ux * best.l2,
        tz = m.p[2] + uz * best.l2;
      if (
        (zn === 4 && (wallU(x, z) < 30 || wallU(x, z) > 80)) ||
        (zn === 1 && (x < 56 || (floors.length && best.top < -68)))
      )
        continue;
      if (zn === 3 && x < split(z)) continue;
      if (hidden(m.p, mix(x, tx, 0.6), mix(best.foot, best.top, 0.75), mix(z, tz, 0.6), 5)) continue;
      const k = idx(mix(x, tx, 0.5), mix(z, tz, 0.5));
      //
      const vis = zn === 2 ? clamp(overDeck(m, x, z), best.foot, Math.max(best.foot, best.top - 30)) : best.foot;
      prof.push({ ...best, i, x, z, tx, tz, zn, vis, dx: k >= 0 ? DX[k] : -ux, dz: k >= 0 ? DZ[k] : -uz, ux, uz });
    }
    if (prof.length < 3) continue;
    //
    const sm = prof.map((p, j) => {
      const A = prof[j - 1] || p,
        B = prof[j + 1] || p,
        md = (f) => [A[f], p[f], B[f]].sort((a, b) => a - b)[1];
      return { foot: md('foot'), top: md('top'), vis: md('vis') };
    });
    prof.forEach((p, j) => {
      Object.assign(p, sm[j]);
      p.h = p.top - p.vis;
    });
    //
    const avg = (p, r, f) => {
      let s = 0,
        c = 0;
      for (const q of prof)
        if (Math.abs(q.i - p.i) <= r) {
          s += f(q);
          c++;
        }
      return s / c;
    };
    const i0 = prof[0].i,
      i1 = prof[prof.length - 1].i,
      mid = (i0 + i1) / 2;
    for (const p of prof) p.cleft = clamp((avg(p, 1, (q) => q.l) - avg(p, 5, (q) => q.l)) / 6, -1, 1); //
    let main = prof[0],
      bs = -1e9;
    for (const p of prof) {
      //
      const r = roomAt(p.x - p.ux * 25, p.z - p.uz * 25);
      const s =
        avg(p, 3, (q) => q.h + (zn === 1 ? q.top : 0)) -
        12 * p.cleft +
        15 * avg(p, 2, (q) => q.dx * sun[0] + q.dz * sun[2]) -
        (25 * Math.abs(p.i - mid)) / Math.max(4, i1 - i0) -
        (r < 9e3 ? 1.5 * Math.min(r, 40) : 0);
      if (s > bs) {
        bs = s;
        main = p;
      }
    }
    for (const p of prof) {
      p.off = Math.abs(p.i - main.i) * 5;
      p.core = 1 - ss(hw * 0.6, hw * 1.6, p.off);
      p.end = 1 - ss(0, 20, Math.min(p.i - i0, i1 - p.i) * 5);
    }
    //
    const clumps = [],
      sc = (p) => p.cleft + p.end * 0.6 - p.core * 1.5 + 0.6 * ih(p.i, zn, 4401);
    for (const p of prof.slice().sort((p, q) => sc(q) - sc(p))) {
      if (clumps.length >= nC) break;
      if (p.core < 0.6 && !clumps.some((q) => Math.abs(q.i - p.i) < 6)) clumps.push(p);
    }
    for (const p of prof) {
      p.clump = 0;
      for (const q of clumps) p.clump = Math.max(p.clump, 1 - ss(4, 14, Math.abs(q.i - p.i) * 5));
      p.give = (mix(mix(g1, g0, p.core), g2, p.clump) + 0.07 * vn(p.i * 0.4, zn * 7, 4410)) * OPEN;
    }
    const byI = new Map(prof.map((p) => [p.i, p]));
    const look = (x, z) => {
      const i = Math.floor((Math.atan2(z - m.p[2], x - m.p[0]) - a0) / da);
      return byI.get(i) || byI.get(i - 1) || byI.get(i + 1) || byI.get(i - 2) || byI.get(i + 2) || null;
    };
    let crest = null;
    for (let k = 0; k < N; k++) if (ZN[k] === zn && CH[k] && (!crest || G[k] > crest[1])) crest = [cx(k), G[k], cz(k)];
    const face = { zn, m, prof, main, clumps, look, crest, top: Math.max(...prof.map((p) => p.top)) };
    faces.push(face);
    const e = reach + 30;
    for (let z = Math.max(z0, bz0 - e); z <= Math.min(z1, bz1 + e); z += c)
      for (let x = Math.max(x0, bx0 - e); x <= Math.min(x1, bx1 + e); x += c) {
        const k = idx(x, z),
          p = look(x, z);
        if (!p) continue;
        const d = p.l - Math.hypot(x - m.p[0], z - m.p[2]);
        if (d > reach || d < p.l - p.l2 - 3) continue;
        if (d < 0 && G[k] < p.top - 3) ON[k] = zn;
        if (zn === 4 && (p.core < 0.3 || G[k] < -75)) continue;
        if (!isE && d < 0 && G[k] > p.foot + 12) continue;
        //
        const gv = p.give + 0.8 * ss(reach * (zn === 1 ? 0.8 : 0.6), reach, d) + (isE ? 0.3 : 0.1) * p.end;
        const y = p.vis + gv * p.h,
          s = (m.p[1] - y) / p.l;
        let ceil = y + Math.max(d, 0) * s * (s > 0 && zn !== 1 ? 0.7 : 1);
        //
        if (zn === 1 && d > 0 && roomAt(x, z) < 9e3 && p.core < 0.2 && p.clump < 0.3)
          ceil = Math.max(ceil, G[k] + Math.min(roomAt(x, z), 22) * (1 - ss(0, 0.2, p.core)));
        //
        if (isE && d > -2)
          ceil = Math.max(
            ceil,
            G[k] + (zn === 2 ? mix(18, 13, p.core) : mix(12, 0, p.core)) * (0.8 + 0.4 * ih(p.i, 5, 4411)),
          );
        if (ceil < CEIL[k]) CEIL[k] = ceil;
      }
  }
  const openTop = (x, z) => {
    const k = idx(x, z);
    return k < 0 ? 1e4 : CEIL[k];
  };
  //
  const STREAM = F32(1e4),
    flow = S.flow || PLAN.RAVINE;
  if (hero && floors.length) {
    const bins = new Map(),
      ang = (x, z) => Math.atan2(z - hero.p[2], x - hero.p[0]),
      da = 0.012;
    for (let i = 1; i < flow.length; i++) {
      const a = flow[i - 1],
        b = flow[i],
        n = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 2) || 1;
      for (let j = 0; j < n; j++) {
        const x = mix(a[0], b[0], j / n),
          z = mix(a[2], b[2], j / n);
        if (z < -15 || z > 110) continue;
        const q = Math.floor(ang(x, z) / da),
          l = Math.hypot(x - hero.p[0], z - hero.p[2]);
        (bins.get(q) || bins.set(q, []).get(q)).push([l, gAt(x, z)]);
      }
    }
    for (let k = 0; k < N; k++) {
      const x = cx(k),
        z = cz(k);
      if (x < 50 || x > 160 || z < -10 || z > 130) continue;
      const q = Math.floor(ang(x, z) / da),
        l = Math.hypot(x - hero.p[0], z - hero.p[2]);
      for (let e = -1; e <= 1; e++)
        for (const o of bins.get(q + e) || []) {
          const d = o[0] - l;
          if (d < 0 || d > 45) continue;
          STREAM[k] = Math.min(STREAM[k], o[1] + 2 + ((hero.p[1] - o[1]) / o[0]) * d + 25 * ss(20, 45, d));
        }
    }
  }
  //
  const seat = (x, z, e = 1.2) => {
    const y = H(x, z),
      a = H(x + e, z),
      b = H(x - e, z),
      d = H(x, z + e),
      f = H(x, z - e),
      gx = (a - b) / (2 * e),
      gz = (d - f) / (2 * e),
      lo = Math.min(y, a, b, d, f),
      hi = Math.max(y, a, b, d, f);
    return { y, lo, hi, gx, gz, sl: Math.hypot(gx, gz), step: hi - lo };
  };
  const ravD = (x, z) => {
    if (x < 30 || x > 190 || z < -180 || z > 150) return 1e4;
    const o = near(PLAN.RAVINE, x, z);
    return Math.min(o[3] - o[2], S.creekD(x, z) - 6);
  };
  const scarAt = (x, z) => {
    let v = 0;
    for (const s of live) {
      if (s.gully) continue;
      let d = Math.hypot(x - s.x, z - s.z);
      if (s.foot) d = Math.min(d, Math.hypot(x - s.foot[0], z - s.foot[2]));
      v = Math.max(v, (1 - ss(s.r * 0.6, s.r * 1.2, d)) * (1 - ss(0.4, 0.8, s.age)));
    }
    return v;
  };
  const own = S.works.footAt || (() => 0),
    prev = ctx.works?.footprintAt || (() => 0);
  return {
    S,
    T,
    x0,
    z0,
    x1,
    z1,
    c,
    nx,
    nz,
    N,
    cx,
    cz,
    idx,
    lerp,
    H,
    gAt,
    rock,
    G,
    GW,
    D,
    OWN,
    CH,
    LOOSE,
    BARE,
    WOOD,
    chD,
    SL,
    DX,
    DZ,
    UP,
    DN,
    ZN,
    FACE,
    fD,
    ON,
    CEIL,
    zoneOf,
    zMoved,
    built,
    faces,
    ledges,
    grown,
    floorAt,
    roomAt,
    STREAM,
    scars: live,
    accents,
    owners,
    moved,
    early,
    earlyTop,
    seenEarly,
    cams,
    hero,
    views,
    pick,
    camAt,
    ppm,
    hidden,
    openTop,
    seat,
    ravD,
    scarAt,
    cap: PLAN.trainCap,
    footAt: (x, z) => Math.max(own(x, z) || 0, prev(x, z) || 0),
    mouth,
    wet: (x, y, z) => {
      const w = S.water(x, z);
      return w != null && w > y - 0.3 && !(floors.length && floorAt(x, z) !== null && S.shore(x, z) > 3);
    },
    ms: Math.round(performance.now() - t0),
  };
}
