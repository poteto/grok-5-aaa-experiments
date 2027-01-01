//
//
//
//
import { clamp, mix, ss, rng, hash, n2, fbm, blur, norm, mix3, mul3, project } from './util.js';
import { Geo } from './geo.js';
import { readField } from './field.js';
import { fragment, fracture, fragmentKit, rest as restSolid, emit, cobble } from './stone.js';
import { edgeDist, clipToEdge } from './edge.js';
import { Foliage, foliageAmb, conifer, LOOK } from './plants.js';
import { rubble, mottle, material } from './mat.js';
import { dressFace, nearCams } from './near.js';
import { rockfall } from './flint-cliff-fall.js';
import { grit, gritMaterial } from './flint-cliff-grit.js';
import { joinFall } from './flint-cliff-keep.js';
//
//
const share = (cams, x, y, z, f0, fMax) => {
  let w = 0;
  for (const C of cams) {
    const [a, b, d] = project(C, x, y, z),
      f = (d * C.t) / 540;
    if (d > 5 && f < fMax && Math.abs(a) < 0.97 && Math.abs(b) < 0.97) w += clamp((f0 / f) ** 2, 0.3, 1);
  }
  return w ? 0.62 + (0.38 * w) / cams.length : 0;
};

export const LIMIT = 8; //
const RMAX = 1.6; //
export const CORRIDOR = 16; //
const REPOSE = 0.72; //

//
export function keepOut(o) {
  const L = o.layout || {},
    track = L.trackProject,
    T = L.TRESTLE || {};
  const s0 = Number.isFinite(T.sStart) ? T.sStart : 1e9,
    s1 = Number.isFinite(T.sEnd) ? T.sEnd : -1e9;
  const zones = []; //
  const discs = [];
  const take = (list) => {
    if (!Array.isArray(list)) return;
    for (const f of list) {
      if (!f) continue;
      if (Array.isArray(f) && f.length >= 3) zones.push([f[0], f[1], -f[2], f[2]]);
      else if (Number.isFinite(f.s0) && Number.isFinite(f.s1) && Number.isFinite(f.l0) && Number.isFinite(f.l1))
        zones.push([f.s0, f.s1, Math.min(f.l0, f.l1), Math.max(f.l0, f.l1)]);
      else if (Number.isFinite(f.x) && Number.isFinite(f.z)) discs.push([f.x, f.z, f.r || f.radius || f.size || 4]);
    }
  };
  for (const src of [o.footings, T.footings, T.zones, L.FOOTINGS, o.set && o.set.footings, o.set && o.set.keepOut])
    take(src);
  const railY = (s) => {
    try {
      const p = L.trackPos(clamp(s, s0, s1));
      return p && Number.isFinite(p[1]) ? p[1] : 0;
    } catch (e) {
      return 0;
    }
  };
  return (x, z, y) => {
    let d = o.open ? 1e3 : edgeDist(x, z);
    for (const q of discs) d = Math.min(d, Math.hypot(x - q[0], z - q[1]) - q[2] - 3);
    if (!track) return d;
    const t = track(x, z);
    if (!t) return d;
    const s = t[0],
      lat = t[1],
      al = Math.abs(lat);
    let w = CORRIDOR;
    //
    if (s > s0 - 8 && s < s1 + 8) w = 6 + Math.max(0, railY(s) - y) / 8;
    d = Math.min(d, al - w);
    for (const q of zones) {
      const a = Math.max(q[0] - s, s - q[1], 0),
        b = Math.max(q[2] - lat, lat - q[3], 0);
      d = Math.min(d, Math.hypot(a, b) - 4);
    }
    return d;
  };
}

const AGES = {
  fresh: 0.05,
  new: 0.05,
  young: 0.2,
  recent: 0.3,
  mid: 0.5,
  middle: 0.5,
  weathered: 0.7,
  old: 0.8,
  ancient: 1,
};
function readScars(set) {
  const raw = Array.isArray(set.scars) ? set.scars.filter(Boolean) : [];
  let ageMax = 0;
  for (const s of raw) if (typeof s.age === 'number') ageMax = Math.max(ageMax, s.age);
  const out = [];
  for (const s of raw) {
    const p = s.p || s.pos || [s.x, s.y, s.z];
    if (!p || !Number.isFinite(+p[0] + +p[1] + +p[2]) || p[0] == null) continue;
    let size = Array.isArray(s.size) ? Math.max(...s.size) : +(s.size ?? s.r ?? s.radius ?? s.w ?? 10);
    if (!(size > 0)) size = 10;
    let age = s.age;
    if (typeof age === 'string') age = AGES[age.toLowerCase()] ?? null;
    else if (age == null || !Number.isFinite(+age)) age = null;
    else age = clamp(+age / (ageMax > 1.001 ? Math.max(3, ageMax) : 1));
    out.push({
      x: +p[0],
      y: +p[1],
      z: +p[2],
      size,
      age,
      authored: true,
      kind: s.kind,
      gully: /gully|chute|couloir/i.test(s.kind || ''),
    });
  }
  return out;
}

export function dressWall(set, o) {
  const t0 = performance.now(),
    ms = {};
  let tl = t0;
  const lap = (k) => {
    const t = performance.now();
    ms[k] = Math.round(t - tl);
    tl = t;
  };
  const L = o.sun,
    seed = o.seed ?? 7,
    r = rng(seed),
    look = o.look || LOOK;
  const BUDGET = (o.tris ?? 0.6) * 1e6 * 0.95,
    dens = o.density ?? 1;
  const S = readField(set, o);
  if (!S) return null;
  const { F, c, nx, nz, N, H, H0, B1, B4, B12, bx, bz, bs, rest, slope, rock, imp, foot, lit, A32, cm } = S;
  lap('field');
  const K = clamp(S.wallH / 95, 0.4, 1.3); //
  //
  const keep = keepOut({ ...o, set });
  const room = A32().fill(1e3),
    wet = new Uint8Array(N);
  {
    const st = cm(2),
      gw = Math.ceil(nx / st) + 1,
      gh = Math.ceil(nz / st) + 1,
      A = new Float32Array(gw * gh);
    for (let j = 0; j < gh; j++)
      for (let i = 0; i < gw; i++) {
        const k = Math.min(nz - 1, j * st) * nx + Math.min(nx - 1, i * st);
        A[j * gw + i] = keep(S.X(k), S.Z(k), H[k]);
      }
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const fi = i / st,
          fj = j / st,
          a = Math.min(gw - 2, fi | 0),
          b = Math.min(gh - 2, fj | 0),
          u = fi - a,
          v = fj - b,
          q = b * gw + a;
        room[j * nx + i] = (A[q] * (1 - u) + A[q + 1] * u) * (1 - v) + (A[q + gw] * (1 - u) + A[q + gw + 1] * u) * v;
      }
    if (o.waterAt)
      for (let j = 0; j < nz; j += 2)
        for (let i = 0; i < nx; i += 2) {
          const k = j * nx + i;
          if (rock[k] && H[k] > S.G[k] + 3) continue;
          const w = o.waterAt(S.X(k), S.Z(k));
          if (w != null && w > H[k] - 0.5) {
            wet[k] = 1;
            if (i + 1 < nx) wet[k + 1] = 1;
            if (j + 1 < nz) {
              wet[k + nx] = 1;
              if (i + 1 < nx) wet[k + nx + 1] = 1;
            }
          }
        }
  }
  const cams = (o.cams || []).map((C) => C.e);
  const close = nearCams(S, o.cams);
  const inClose = (x, y, z) =>
    close.some((C) => {
      const [a, b, d] = project(C, x, y, z);
      return d > 5 && (d * C.t) / 540 < 0.16 && Math.abs(a) < 1.1 && Math.abs(b) < 1.15;
    });
  const clear = (x, y, z, rad, h = 0) => {
    if (!S.inside(x, z, 3)) return false;
    const k = S.cell(x, z);
    if (wet[k] || room[k] < rad + 0.8) return false;
    for (const e of cams) {
      const dy = Math.max(0, e[1] - (y + h), y - e[1]);
      if (Math.hypot(x - e[0], dy, z - e[2]) < 12 + rad) return false;
    }
    return true;
  };
  const outW = (k) => {
    const l = bs[k];
    if (l < 0.05) return [F.nx, F.nz];
    return S.toW(-bx[k] / l, -bz[k] / l);
  };
  const h = S.h;
  //
  function descend(x, y, z) {
    let k = S.cell(x, z),
      [dx, dz] = outW(k);
    //
    for (let i = 0; i < 50 && H[S.cell(x, z)] > y + 2; i++) {
      x += dx * c;
      z += dz * c;
    }
    const path = [[x, H[S.cell(x, z)], z]],
      st = Math.max(1, c),
      y0 = path[0][1];
    let yy = y0,
      flat = 0,
      footI = -1,
      stuck = 0;
    for (let i = 0; i < 300; i++) {
      k = S.cell(x, z);
      if (bs[k] > 0.15) {
        let [ex, ez] = outW(k);
        ex += F.nx * 0.35;
        ez += F.nz * 0.35;
        dx = mix(dx, ex, 0.3);
        dz = mix(dz, ez, 0.3);
        const m = Math.hypot(dx, dz) || 1;
        dx /= m;
        dz /= m;
      }
      const x2 = x + dx * st,
        z2 = z + dz * st;
      if (!S.inside(x2, z2, 6)) break;
      const k2 = S.cell(x2, z2),
        y2 = B1[k2];
      if (y2 > yy + 4 && i > 3) {
        if (stuck++ > 6) break;
        dx = mix(dx, F.nx, 0.6);
        dz = mix(dz, F.nz, 0.6);
        const m = Math.hypot(dx, dz) || 1;
        dx /= m;
        dz /= m;
        continue;
      }
      x = x2;
      z = z2;
      yy = Math.min(yy, y2);
      path.push([x, yy, z]);
      if (wet[k2]) {
        if (footI < 0) footI = path.length - 1;
        break;
      }
      const ahead = S.samp(B1, x + dx * 8, z + dz * 8),
        sA = (yy - ahead) / 8;
      if (sA < 0.6 && bs[k2] < 0.95) {
        if (footI < 0) footI = path.length - 1;
        flat += st;
      } else if (sA > 0.85) {
        flat = 0;
        footI = -1;
      }
      if (flat > 14 && (y0 - yy > 6 || i > 25)) {
        //
        const far = S.samp(B1, x + dx * 22, z + dz * 22);
        if (yy - far > 16 && S.inside(x + dx * 22, z + dz * 22, 6)) {
          flat = 0;
          footI = -1;
          continue;
        }
        break;
      }
    }
    if (footI < 0) footI = path.length - 1;
    return { path, footI, dx, dz };
  }
  //
  function ascend(x, z, rise) {
    const k0 = S.cell(x, z);
    let i = k0 % nx,
      j = (k0 / nx) | 0;
    const i0 = i,
      goal = Math.min(H[k0] + rise, (S.rimJ[i] >= 0 ? S.rimY[i] : H[k0] + rise) - 8),
      lim = cm(10);
    while (j > 2 && H[j * nx + i] < goal) {
      let bi = i,
        bv = -1e9;
      for (let a = -1; a <= 1; a++) {
        const ii = clamp(i + a, Math.max(1, i0 - lim), Math.min(nx - 2, i0 + lim)),
          q = (j - 1) * nx + ii,
          v = Math.log2(1 + S.flowB[q]) - (B4[q] - B1[q] < 0 ? 1 : 0) + (a ? 0 : 0.5);
        if (v > bv) {
          bv = v;
          bi = ii;
        }
      }
      i = bi;
      j--;
    }
    const k = j * nx + i;
    return [S.X(k), H[k], S.Z(k)];
  }
  function pathOf(s) {
    if (s.D) return s.D;
    if (!s.mark) return (s.D = descend(s.x, s.y, s.z));
    //
    const D = descend(...s.mark),
      up = [],
      n = Math.max(2, Math.ceil(Math.hypot(s.x - s.mark[0], s.z - s.mark[2])));
    let y = s.y;
    for (let i = 0; i < n; i++) {
      const x = mix(s.x, s.mark[0], i / n),
        z = mix(s.z, s.mark[2], i / n);
      y = Math.min(y, Math.max(D.path[0][1], B1[S.cell(x, z)]));
      up.push([x, y, z]);
    }
    return (s.D = { path: up.concat(D.path), footI: D.footI + n, dx: D.dx, dz: D.dz });
  }
  //
  //
  const impUp = (i, j) => {
    let m = 0;
    for (let e = 0; e <= cm(14); e += cm(3)) m = Math.max(m, imp[clamp(j - e, 0, nz - 1) * nx + i]);
    return m;
  };
  let scars = readScars(set).filter((s) => S.inside(s.x, s.z, 2));
  const authored = scars.length;
  for (const s of scars) {
    const k = S.cell(s.x, s.z),
      i = k % nx,
      low = S.rimJ[i] >= 0 ? s.y - S.footY[i] : 99;
    //
    if (s.gully || (!s.kind && low < 14 * K)) {
      const [x, y, z] = ascend(s.x, s.z, 55 * K);
      if (y > s.y + 5) {
        s.mark = [s.x, s.y, s.z];
        s.x = x;
        s.y = y;
        s.z = z;
        s.gully = true;
      }
    }
  }
  scars.sort((a, b) => b.size * (1.3 - (b.age ?? 0.5) * 0.5) - a.size * (1.3 - (a.age ?? 0.5) * 0.5));
  const maxFans = o.fans ?? 5;
  {
    //
    const cand = [];
    for (let i = cm(6); i < nx - cm(6); i++) {
      if (S.rimJ[i] < 0) continue;
      const drop = S.rimY[i] - S.footY[i];
      if (drop < 20 * K) continue;
      let fl = 0,
        gl = 0,
        fr = 0,
        cnt = 0;
      for (let j = S.rimJ[i]; j <= S.footJ[i]; j++) {
        const k = j * nx + i;
        fl = Math.max(fl, S.flowB[k]);
        if (j > S.rimJ[i] + (S.footJ[i] - S.rimJ[i]) * 0.3) {
          gl += S.gully[k];
          fr += S.fresh[k];
          cnt++;
        }
      }
      gl /= cnt || 1;
      fr /= cnt || 1;
      const kf = S.footJ[i] * nx + i;
      if (room[kf] < 6) continue;
      const w = impUp(i, S.footJ[i]);
      if (w < 0.15) continue;
      const g = Math.log2(1 + fl / 30) / 3 + gl;
      cand.push({
        i,
        g,
        w,
        drop,
        fr,
        s:
          (0.2 + g * g + fr) *
          (0.3 + w) *
          (0.6 + 0.4 * clamp(drop / S.wallH)) *
          (0.8 + 0.4 * hash(i >> 3, seed, 5)) *
          (0.85 + 0.3 * lit[kf]),
      });
    }
    cand.sort((a, b) => b.s - a.s);
    const gMax = Math.max(0.5, ...cand.map((q) => q.g));
    const want = authored ? Math.max(0, Math.min(3, maxFans - 1 - authored)) : maxFans;
    const taken = scars.map((s) => s);
    let n = 0;
    for (const t of taken) {
      const D = pathOf(t);
      t.fx = D.path[D.footI][0];
      t.fz = D.path[D.footI][2];
    }
    const gap = 30 * Math.max(0.6, K),
      tried = [];
    let tries = 0;
    for (const q of cand) {
      if (n >= want || tries > 60) break;
      if (tried.some((i) => Math.abs(i - q.i) * c < 6)) continue;
      tried.push(q.i);
      tries++;
      //
      let j = S.footJ[q.i],
        i = q.i;
      const goal = S.footY[q.i] + q.drop * r.range(0.5, 0.8),
        lim = cm(8);
      while (j > 2 && H[j * nx + i] < goal) {
        let bi = i,
          bv = -1;
        for (let a = -1; a <= 1; a++) {
          const ii = clamp(i + a, Math.max(1, q.i - lim), Math.min(nx - 2, q.i + lim)),
            v = S.flowB[(j - 1) * nx + ii] + (a ? 0 : 1);
          if (v > bv) {
            bv = v;
            bi = ii;
          }
        }
        i = bi;
        j--;
      }
      const k = j * nx + i,
        gully = q.g > 1.1;
      const D = descend(S.X(k), H[k], S.Z(k)),
        [fx, fy, fz] = D.path[D.footI];
      if (H[k] - fy < 15 * K || taken.some((t) => Math.hypot(t.fx - fx, t.fz - fz) < gap) || room[S.cell(fx, fz)] < 6)
        continue;
      {
        const kf = S.cell(fx, fz);
        if (impUp(kf % nx, (kf / nx) | 0) < 0.3 || imp[kf] < 0.1) continue;
      }
      const s = {
        x: S.X(k),
        y: H[k],
        z: S.Z(k),
        fx,
        fz,
        size: mix(10, 22, clamp(q.g / gMax)) * K,
        age: null,
        gully,
        fr: q.fr,
        D,
      };
      taken.push(s);
      scars.push(s);
      n++;
    }
  }
  //
  const AGE = [0.08, 0.6, 0.3, 0.8, 0.45, 0.7];
  scars.forEach((s, i) => {
    if (s.age == null) s.age = S.hasAux && s.fr > 0.3 ? clamp(0.8 - s.fr) : AGE[i % AGE.length];
  });
  const sRef = Math.max(1, ...scars.map((s) => s.size));
  //
  const fans = [];
  for (const s of scars) {
    const D = pathOf(s);
    //
    while (D.footI > 4 && room[S.cell(D.path[D.footI][0], D.path[D.footI][2])] < 5) D.footI--;
    const ft = D.path[D.footI];
    Object.assign(s, { path: D.path, footI: D.footI, foot: ft, drop: s.y - ft[1], rel: clamp(s.size / sRef, 0.3, 1) });
    s.r = s.authored ? clamp(s.size * 0.8, 6, 18) : clamp(6 + 10 * s.rel, 5, 18) * K;
    const back = D.path[Math.max(0, D.footI - 20)];
    let dx = ft[0] - back[0],
      dz = ft[2] - back[2],
      l = Math.hypot(dx, dz);
    if (l < 3) {
      dx = D.dx;
      dz = D.dz;
      l = Math.hypot(dx, dz) || 1;
    }
    s.dir = [dx / l, dz / l];
    if (s.drop < 6) continue;
    const host = fans.find((f) => Math.hypot(f.fx - ft[0], f.fz - ft[2]) < 18 * K + 4);
    if (host) {
      host.scars.push(s);
      host.age = Math.min(host.age, s.age);
      host.rel = Math.min(1.15, host.rel + 0.15);
      host.gully = host.gully || s.gully;
      s.fan = host;
      continue;
    }
    if (fans.length >= maxFans + (authored ? 1 : 0)) continue;
    if (room[S.cell(ft[0], ft[2])] < 3) continue;
    const f = {
      fx: ft[0],
      fy: ft[1],
      fz: ft[2],
      dx: s.dir[0],
      dz: s.dir[1],
      age: s.age,
      rel: s.rel,
      scars: [s],
      path: D.path,
      footI: D.footI,
      seed: r() * 100,
      gully: s.gully,
      own: 0,
    };
    fans.push(f);
    s.fan = f;
  }
  //
  {
    let perched = 0;
    for (const s of scars) {
      if (perched >= 4) break;
      if (s.age > 0.7) continue;
      let best = -1,
        bw = 0;
      for (let i = 6; i < s.footI - 6; i += 2) {
        const [x, y, z] = s.path[i];
        if (s.y - y < 12 || y - s.foot[1] < 22 * K) continue;
        const k = S.cell(x, z);
        if (imp[k] < 0.4 || room[k] < 8) continue;
        let flat = 0;
        const e = cm(4);
        for (let b = -e; b <= e; b += 2)
          for (let a = -e; a <= e; a += 2) {
            const q = k + b * nx + a;
            if (q >= 0 && q < N && Math.abs(H[q] - H[k]) < 3 && rest[q] < 0.8) flat++;
          }
        const w = flat * imp[k] * (1.2 - s.age * 0.6);
        if (flat > 10 && w > bw) {
          bw = w;
          best = i;
        }
      }
      if (best < 0) continue;
      const [x, y, z] = s.path[best];
      if (fans.some((f) => Math.hypot(f.fx - x, f.fz - z) < 16)) continue;
      const b = s.path[Math.max(0, best - 10)];
      let dx = x - b[0],
        dz = z - b[2],
        l = Math.hypot(dx, dz);
      if (l < 2) {
        [dx, dz] = s.dir;
        l = 1;
      }
      fans.push({
        fx: x,
        fy: y,
        fz: z,
        dx: dx / l,
        dz: dz / l,
        age: s.age,
        rel: s.rel * 0.6,
        scars: [s],
        path: s.path,
        footI: best,
        seed: r() * 100,
        gully: s.gully,
        perched: true,
      });
      perched++;
    }
  }
  lap('sources');
  //
  const mean = S.mean[1] > 0.03 ? S.mean : [0.17, 0.166, 0.158];
  const parentOf = (path) => {
    const a = [0, 0, 0];
    let n = 0;
    for (let i = 0; i < path.length; i += 2) {
      const k = S.cell(path[i][0], path[i][2]);
      for (const d of [-3, 0, 3]) {
        const q = clamp(k + d, 0, N - 1);
        if (rock[q] === 1) {
          for (let e = 0; e < 3; e++) a[e] += S.col[q * 3 + e];
          n++;
        }
      }
    }
    const body = n > 4 ? mix3(mean, mul3(a, 1 / n), 0.6) : mean,
      l = (body[0] + body[1] + body[2]) / 3;
    return {
      body: mul3(body, 1.05),
      fresh: mix3(body, [l * 1.06, l, l * 0.92], 0.5).map((v) => v * 1.5),
      old: mul3(body, 0.75),
      soil: look.soil,
    };
  };
  const look0 = parentOf([]);
  for (const s of scars) s.look = parentOf(s.path.slice(0, s.footI + 1));
  const T = A32(),
    fAge = A32().fill(1),
    fU = A32(),
    fRill = A32(),
    fOwn = new Int16Array(N).fill(-1);
  const soft = (t, m) => (m <= 0.01 ? 0 : t > m * 0.6 ? m * 0.6 + m * 0.4 * Math.tanh((t - m * 0.6) / (m * 0.4)) : t);
  const roomT = (k, cap) => (wet[k] ? 0 : cap * ss(1, 7, room[k]));
  fans.forEach((f, fi) => {
    const s = f.scars[0];
    f.look = s.look;
    //
    f.h = f.perched
      ? r.range(5, 8) * K
      : clamp(mix(15, 21, clamp((f.rel - 0.4) / 0.6)) * K * r.range(0.9, 1.1), 5, Math.max(6, s.drop * 0.6));
    f.fy = Math.min(f.fy, S.samp(B1, f.fx, f.fz));
    //
    let ax = f.fx,
      az = f.fz,
      ay = f.fy;
    for (let d = 0; d < f.h * 2.2; d += 0.5) {
      ax = f.fx - f.dx * d;
      az = f.fz - f.dz * d;
      ay = S.samp(B1, ax, az);
      if (ay >= f.fy + f.h) break;
    }
    if (ay < f.fy + f.h * 0.6) f.h = Math.max(4, (ay - f.fy) * 1.2);
    ay = f.fy + f.h;
    f.ax = ax - f.dx * 1.5;
    f.az = az - f.dz * 1.5;
    f.ay = ay + 0.5;
    //
    const run = Math.max(4, Math.hypot(f.fx - f.ax, f.fz - f.az)),
      need = clamp((f.ay - f.fy) / (run + f.h * 0.7), REPOSE * 0.9, REPOSE * 1.2);
    const s0 = need * mix(1.15, 1.05, f.age) * 1.15,
      s1 = need * mix(0.8, 0.7, f.age) * 1.1;
    const Lf = (f.L = Math.min((f.h / ((s0 + s1) / 2)) * 1.25, 36 * K));
    f.spread = (f.gully ? 0.95 : 1.05) * r.range(0.9, 1.1);
    const prof = (d) => {
      const u = Math.min(Math.sqrt(d * d + (Lf * 0.12) ** 2) / Lf - 0.06, 1.6);
      return f.ay - Lf * (s0 * u - (s0 - s1) * 0.5 * u * u) - (u > 1.1 ? (u - 1.1) * Lf * 0.7 : 0);
    };
    //
    const nr = 4 + ((r() * 4) | 0),
      rills = Array.from({ length: nr }, (_, i) => ({
        a: ((i + 0.5) / nr - 0.5) * 1.6 + r.g() * 0.15,
        w: r.range(0.06, 0.13),
        d: r.range(0.7, 1.4),
        end: r.range(0.6, 1.3),
        ph: r() * 9,
      }));
    f.rills = rills;
    const ext = Lf * 1.6,
      e = Math.ceil(ext / c),
      k0 = S.cell(f.ax, f.az),
      ci = k0 % nx,
      cj = (k0 / nx) | 0;
    const maxT = Math.min(LIMIT * 0.75, f.h * 0.4);
    //
    {
      let ex = 0;
      for (let d = 3; d < Lf; d += 2) {
        const g = S.samp(B1, f.ax + f.dx * d, f.az + f.dz * d);
        if (g > f.fy - 6) ex = Math.max(ex, prof(d) - g - maxT);
      }
      f.ay -= Math.min(ex, f.h * 0.4);
    }
    f.box = [nx, nz, 0, 0];
    for (let j = Math.max(1, cj - e); j < Math.min(nz - 1, cj + e); j++)
      for (let i = Math.max(1, ci - e); i < Math.min(nx - 1, ci + e); i++) {
        const k = j * nx + i,
          x = F.X(S.U(i), S.D(j)),
          z = F.Z(S.U(i), S.D(j)),
          rx = x - f.ax,
          rz = z - f.az;
        const al = rx * f.dx + rz * f.dz,
          sd = -rx * f.dz + rz * f.dx;
        if (al < -f.h * 0.3) continue;
        const ang = Math.atan2(sd, Math.max(al, 0.01));
        const lobe = 1 + 0.18 * n2(ang * 2.2 + f.seed, 3.1) + 0.08 * n2(ang * 6 + f.seed, 7.7);
        const d = Math.hypot(al > 0 ? al : al * 3, sd / f.spread) / lobe,
          u = d / Lf;
        if (u > 1.7) continue;
        let rill = n2(ang * 9 + f.seed, u * 1.5) * 0.4 + n2(ang * 21 + f.seed, u * 3 + 5) * 0.25;
        for (const q of rills) {
          const da = (ang - q.a - 0.06 * n2(u * 4 + q.ph, 1.3)) / (q.w * (1.3 - 0.5 * Math.min(u, 1)));
          if (da > 3 || da < -3) continue;
          const on = ss(0.05, 0.25, u) * (1 - ss(q.end * 0.7, q.end, u));
          rill += on * q.d * (-Math.exp(-da * da) + 0.45 * Math.exp(-((Math.abs(da) - 1.8) ** 2) * 2));
        }
        const lump = n2(x / 7 + f.seed, z / 7) * 0.6 + n2(x / 3.1, z / 3.1) * 0.4;
        const y = prof(d) + rill * (0.6 + f.h * 0.07) * ss(0.05, 0.4, u) + lump * 0.4 * (0.4 + u);
        let t = y - H0[k];
        //
        t *= 1 - ss(maxT * 2, maxT * 3.5, t);
        const over = f.perched ? ss(f.fy - 2, f.fy - 5, H0[k]) : ss(f.fy - 8, f.fy - 16, H0[k]);
        //
        const side = 1 - ss(0.5, 0.95, Math.abs(ang) + 0.2 * n2(u * 3 + f.seed, 5));
        const tongue =
          (1 - ss(0.8, 1.2, u + 0.3 * n2(ang * 4 + f.seed, 11) + 0.15 * n2(ang * 13 + f.seed, 17) - 0.12 * rill)) *
          side *
          ss(0, 0.12, u) *
          (1 - ss(1.2, 1.7, Math.max(bs[k], slope[k] * 0.6)));
        if (tongue > 0 && H0[k] < f.ay + 2)
          t = Math.max(t, tongue * (f.perched ? 0.6 : 1) * (0.6 + 2.4 * (1 - ss(0.2, 1.1, u)) * (0.8 + 0.4 * rill)));
        t *= (1 - ss(1.0, 1.6, Math.abs(ang) + 0.2 * n2(u * 3 + f.seed, 5)) * ss(0.2, 0.6, u)) * (1 - clamp(over));
        if (t <= 0.02) continue;
        t = soft(t, roomT(k, maxT));
        if (t > T[k]) {
          T[k] = t;
          fAge[k] = f.age;
          fU[k] = u;
          fRill[k] = rill;
          fOwn[k] = fi;
        } else if (t > 0.3 && f.age < fAge[k]) {
          fAge[k] = f.age;
          fOwn[k] = fi;
          fU[k] = u;
          fRill[k] = rill;
        }
      }
  });
  //
  fans.forEach((f, fi) => {
    if (f.perched) return;
    const s = f.scars[0],
      reach = f.h * (f.gully ? 1.8 : 1.4),
      w = (f.gully ? 5 : 5) * K + 1;
    for (let i = f.footI; i >= 0; i--) {
      const [x, y, z] = f.path[i],
        up = y - f.fy;
      if (up > reach) break;
      if (up < f.h * 0.5) continue;
      const fade = 1 - ss(reach * 0.5, reach, up),
        ww = w * (0.5 + 0.5 * fade),
        e = cm(ww),
        k0 = S.cell(x, z),
        ci = k0 % nx,
        cj = (k0 / nx) | 0;
      for (let b = -e; b <= e; b++)
        for (let a = -e; a <= e; a++) {
          const ii = ci + a,
            jj = cj + b;
          if (ii < 1 || jj < 1 || ii >= nx - 1 || jj >= nz - 1) continue;
          const k = jj * nx + ii,
            d = Math.hypot(a, b) / e;
          if (d > 1) continue;
          const hollow = clamp((B4[k] - H0[k]) * 0.5 + 0.4);
          const t = soft(
            (1 - d * d) * fade * hollow * (1 - ss(0.8, 1.25, rest[k])) * (1 - ss(1.6, 2.4, bs[k])) * 1.8,
            roomT(k, 3),
          );
          if (t > T[k]) {
            T[k] = t;
            fAge[k] = f.age;
            fU[k] = 0.1;
            fRill[k] = -0.5 * (1 - d);
            fOwn[k] = fi;
          }
        }
    }
  });
  //
  const apU = A32().fill(-1),
    apW = A32();
  {
    const top = new Float32Array(nx).fill(-1),
      toe = new Float32Array(nx).fill(-1),
      wgt = new Float32Array(nx);
    for (let i = 0; i < nx; i++) {
      if (S.rimJ[i] < 0) continue;
      const at = (j) => clamp(j, 1, nz - 2) * nx + i;
      let b = Math.min(nz - cm(6), S.footJ[i] + cm(12 * K));
      while (b > S.rimJ[i] + 4 && (room[at(b)] < 1.5 || wet[at(b)])) b--;
      if (room[at(b)] < 1.5) continue;
      //
      let a = b,
        steep = 0,
        last = b;
      const yb = B1[at(b)],
        lim = 20 * K;
      for (let j = b; j > S.rimJ[i] && B1[at(j)] - yb < lim && (b - j) * c < 45; j--) {
        if (bs[at(j)] < 1.4) {
          last = j;
          steep = 0;
        } else if (++steep > cm(2.5)) break;
      }
      a = Math.min(last, b - cm(3));
      top[i] = a;
      toe[i] = b;
      let g = 0;
      for (let j = a - cm(10); j <= b; j++) g = Math.max(g, S.gully[at(j)]);
      wgt[i] = clamp(0.5 + g * 0.8 + 0.6 * n2((i * c) / 22 + seed, 4.4));
    }
    const sm = (A, rad) => {
      const O = A.slice();
      for (let i = 0; i < nx; i++) {
        if (A[i] < 0) continue;
        let s = 0,
          n = 0;
        for (let e = -rad; e <= rad; e++) {
          const v = A[clamp(i + e, 0, nx - 1)];
          if (v >= 0) {
            s += v;
            n++;
          }
        }
        O[i] = s / n;
      }
      return O;
    };
    const T2 = sm(top, cm(3)),
      W2 = sm(wgt, cm(5));
    for (let i = 1; i < nx - 1; i++) {
      if (top[i] < 0) continue;
      const w = W2[i],
        b = toe[i],
        a = Math.round(mix(b - cm(4), T2[i], 0.45 + 0.55 * w) + n2((i * c) / 6, 9.1) * cm(3));
      for (let j = Math.max(1, a); j <= b; j++) {
        const k = j * nx + i,
          u = (j - a) / Math.max(1, b - a);
        if (imp[k] < 0.12 || bs[k] > 2.2) continue;
        apU[k] = u;
        apW[k] = w;
        //
        const t = soft(
          ss(0.1, 0.5, w) * ss(0, 0.3, u) * (1 - ss(1.2, 1.7, bs[k])) * (0.5 + 0.7 * (1 - u)),
          roomT(k, 2),
        );
        if (t > T[k] && fOwn[k] < 0) {
          T[k] = t;
          fAge[k] = 0.5;
          fU[k] = u;
          fRill[k] = 0;
        }
      }
    }
  }
  {
    const Tb0 = blur(T, nx, nz, 1);
    for (let k = 0; k < N; k++) {
      if (T[k] > 0) T[k] = mix(T[k], Tb0[k], 0.5);
      H[k] = H0[k] + T[k];
    }
    //
    const Hs = blur(H, nx, nz, cm(1.5));
    for (let k = 0; k < N; k++)
      if (T[k] > 0.3) {
        const w = ss(0.3, 1.5, T[k]) * 0.6;
        T[k] = clamp(mix(H[k], Math.max(Hs[k], H0[k] + 0.2), w) - H0[k], 0, LIMIT * 0.95);
        H[k] = H0[k] + T[k];
      }
    //
    for (let pass = 0; pass < 2; pass++)
      for (let k = nx; k < N - nx; k++)
        if (T[k] > 0.15) {
          let lo = 0;
          for (const d of [1, -1, nx, -nx]) lo = Math.max(lo, H[k] - H[k + d]);
          if (lo > c * 2.4) {
            T[k] = Math.max(0, T[k] - (lo - c * 2));
            H[k] = H0[k] + T[k];
          }
        }
  }
  const Tb = blur(T, nx, nz, cm(2));
  lap('fans');
  //
  const skyB = blur(S.sky, nx, nz, cm(3)),
    skyAt = (k) => clamp(skyB[k] + 0.05, 0.75, 1);
  const gradW = (x, z, e = 1) => {
    const y = h(x, z),
      a = h(x + e, z),
      b = h(x - e, z),
      d = h(x, z + e),
      f = h(x, z - e);
    const one = (p, q) => (Math.abs(p - y) < Math.abs(y - q) ? (p - y) / e : (y - q) / e);
    return [
      Math.abs(a - b) > e * 2.2 ? one(a, b) : (a - b) / (2 * e),
      Math.abs(d - f) > e * 2.2 ? one(d, f) : (d - f) / (2 * e),
      Math.min(a, b, d, f),
    ];
  };
  const FG = new Geo(1 << 14, { ext: true }),
    RG = new Geo(1 << 15, { ext: true, bent: true }),
    CG = new Geo(1 << 16, { ext: true, bent: true }),
    PG = new Geo(1 << 16, { bent: true });
  const used = () => (FG.m + RG.m + CG.m + PG.m) / 3;
  const counts = {
    scars: authored,
    sources: scars.length,
    fans: 0,
    big: 0,
    blocks: 0,
    caught: 0,
    rubble: 0,
    colonies: 0,
    shrubs: 0,
    tufts: 0,
    trees: 0,
  };
  //
  const quad = (G, a, b, d, e) => {
    G.t(a, d, b);
    G.t(b, d, e);
  }; //
  //
  const growth = (k) => {
    const age = fAge[k],
      edge = 1 - ss(0.3, 3, Tb[k]),
      x = S.X(k),
      z = S.Z(k),
      nzv = fbm(x / 9 + 3, z / 9, 2);
    return clamp(
      (ss(0.35, 0.9, age) * (0.25 + 0.6 * edge + 0.8 * nzv + 0.25 * ss(0.6, 1.2, fU[k]) + 0.25 * fRill[k]) +
        edge * 0.25 * age) *
        (1 - 0.6 * ss(0.8, 1.2, bs[k])),
    );
  };
  const GR = A32();
  for (let k = 0; k < N; k++) if (T[k] > 0.05) GR[k] = growth(k);
  {
    const on = (k) => T[k] > 0.15,
      vid = new Int32Array(N).fill(-1);
    const vert = (k) => {
      if (vid[k] >= 0) return vid[k];
      const x = S.X(k),
        z = S.Z(k);
      let y = H[k],
        q = k;
      if (!on(k)) {
        let best = -1,
          bt = 0;
        for (const d of [1, -1, nx, -nx, nx + 1, nx - 1, -nx + 1, -nx - 1]) {
          const o2 = k + d;
          if (o2 >= 0 && o2 < N && on(o2) && T[o2] > bt) {
            bt = T[o2];
            best = o2;
          }
        }
        if (best >= 0) {
          q = best;
          y = H0[k] > H[best] ? H[best] : Math.max(H0[k] - 0.4, H[best] - 1.2 * c - 0.4);
        }
      }
      const f = fans[fOwn[q]],
        age = fAge[q],
        u = fU[q],
        rill = fRill[q],
        lk = f ? f.look : look0;
      const nzv = fbm(x / 11, z / 11 + 7, 2);
      //
      let col = mix3(lk.fresh, mix3(lk.body, lk.old, 0.4), ss(0.05, 0.9, age));
      col = mix3(col, lk.fresh, clamp(-rill * 1.3) * 0.6 * (1 - age * 0.5));
      col = mix3(col, lk.old, clamp(rill) * 0.4);
      const kk = 0.7 + 0.08 * rill + 0.1 * nzv; //
      const i = k % nx,
        j = (k / nx) | 0,
        hh = (a, b) => H[clamp(b, 0, nz - 1) * nx + clamp(a, 0, nx - 1)];
      const g = S.toW(
        clamp((hh(i + 1, j) - hh(i - 1, j)) / (2 * c), -2, 2),
        clamp((hh(i, j + 1) - hh(i, j - 1)) / (2 * c), -2, 2),
      );
      FG.u = x;
      FG.w = z;
      FG.ax[0] = clamp(mix(0.35, 1, ss(0.1, 1.0, u)) + 0.3 * rill, 0.3, 1);
      FG.ax[1] = 0;
      FG.ax[2] = 0;
      FG.ax[3] = GR[q];
      FG.sky = clamp(skyB[k] + 0.05, 0.75, 1);
      FG.cav = clamp(0.92 + rill * 0.2, 0.7, 1);
      FG.rough = 0.95;
      return (vid[k] = FG.v(x, y, z, -g[0], 1, -g[1], col, kk, 1));
    };
    const area = new Float32Array(fans.length);
    for (let j = 1; j < nz - 2; j++)
      for (let i = 1; i < nx - 2; i++) {
        const a = j * nx + i,
          b = a + 1,
          d = a + nx,
          e = d + 1;
        if (!(on(a) || on(b) || on(d) || on(e))) continue;
        {
          let hi = -1e9,
            lo = 1e9;
          for (const q of [a, b, d, e])
            if (on(q)) {
              hi = Math.max(hi, H[q]);
              lo = Math.min(lo, H[q]);
            }
          if (hi - lo > c * 3) continue;
        }
        if (on(a) && fOwn[a] >= 0) {
          const f = fans[fOwn[a]];
          area[fOwn[a]] += c * c;
          const B = f.box;
          if (i < B[0]) B[0] = i;
          if (j < B[1]) B[1] = j;
          if (i > B[2]) B[2] = i;
          if (j > B[3]) B[3] = j;
        }
        quad(FG, vert(a), vert(b), vert(d), vert(e));
      }
    fans.forEach((f, i) => {
      f.area = area[i];
      if (f.area > 20) {
        if (f.perched) counts.perched = (counts.perched || 0) + 1;
        else counts.fans++;
      }
    });
  }
  lap('fanmesh');
  //
  const skew = 0.45,
    KIT = fragmentKit(seed + 3, skew),
    BIG = Array.from({ length: 12 }, (_, i) =>
      fragment(r, ['wedge', 'block', 'slab', 'block', 'wedge', 'slab'][i % 6], skew, 1),
    );
  RG.L = CG.L = L;
  const occG = new Map(),
    OC = 8,
    okey = (i, j) => (i + 4096) * 8192 + j + 4096;
  const occAdd = (s) => {
    const e = Math.ceil(s.R / OC),
      ci = Math.floor(s.x / OC),
      cj = Math.floor(s.z / OC);
    for (let a = -e; a <= e; a++)
      for (let b = -e; b <= e; b++) {
        const q = okey(ci + a, cj + b);
        let l = occG.get(q);
        if (!l) occG.set(q, (l = []));
        l.push(s);
      }
  };
  const occAt = (x, z) => occG.get(okey(Math.floor(x / OC), Math.floor(z / OC))) || [];
  const crowded = (x, z, R, f = 0.8) => occAt(x, z).some((s) => Math.hypot(s.x - x, s.z - z) < (s.R + R) * f);
  const setLight = (G, k) => {
    G.sky = clamp(skyB[k] + 0.05, 0.75, 1);
    const [ox, oz] = outW(k);
    G.bent0 = norm([ox * 0.6, 1, oz * 0.6]);
  };
  const inside = (S2) => {
    if (room[S.cell(S2.x, S2.z)] > S2.R * 2 + 2) return true;
    for (const f of S2.F) for (const q of f.P) if (edgeDist(q[0], q[2]) < 0.2) return false;
    return true;
  };
  function block(x, z, R, lk, age, q = {}) {
    R = Math.min(R, RMAX);
    const y = h(x, z);
    if (!clear(x, y, z, R * 1.1, R)) return null;
    const k = S.cell(x, z),
      e = Math.max(c, R * 0.8),
      [gx, gz, lo] = gradW(x, z, e),
      sl = Math.hypot(gx, gz);
    if (S.loose[k] === 2) return null;
    if (sl > (q.maxS || 1.0) || y - lo > e * 1.4 + 0.6 + (q.hang || 0)) return null;
    if (crowded(x, z, R, q.pack ?? 0.7)) return null;
    const head = LIMIT - T[k];
    if (head < R * 0.5) return null;
    const shape =
      q.shape ||
      (R > 2
        ? r.pick(BIG)
        : R < 0.6
          ? r.pick(KIT.chip)
          : r.pick(r() < 0.3 ? KIT.block : r() < 0.5 ? KIT.wedge : KIT.slab));
    const tl2 = q.tilt ?? 0.5,
      g = Math.min(0.7, 0.8 / (sl || 1));
    const S2 = restSolid(r, shape, R, x, z, h, {
      grad: [gx * g, gz * g],
      tilt: [r.g() * tl2, r.g() * tl2],
      sink: (q.sink ?? r.range(0.15, 0.35)) + age * 0.1 + Math.max(0, sl - 0.8) * 0.3,
      roll: q.roll ?? 0.25,
    });
    if (!inside(S2)) return null;
    const over = S2.top - y - head;
    if (over > 0) {
      for (const f of S2.F) for (const p of f.P) p[1] -= over;
      S2.y -= over;
      S2.top -= over;
      S2.bot -= over;
    }
    setLight(RG, k);
    const tone = r.range(0.78, 1.15) * mix(1.05, 0.92, age),
      ag = clamp(age * 0.8 + r.g() * 0.2);
    //
    if (R > 1.1 && RG.m / 3 < BUDGET * 0.15)
      for (const f of fracture(r, S2.F, R > 2.5 ? 3 : 2)) emit(RG, r, { ...S2, F: f }, lk, { age: ag, tone, rich: R });
    else emit(RG, r, S2, lk, { age: ag, tone });
    occAdd(S2);
    return S2;
  }
  //
  for (const s of scars) {
    s.catch = [];
    const seenC = new Set();
    for (let i = 0; i <= s.footI; i += 2) {
      const [x, y, z] = s.path[i];
      if (y < s.foot[1] + 8) break;
      const e = cm(s.r * (0.5 + (0.7 * i) / Math.max(1, s.footI)) + 3),
        k0 = S.cell(x, z),
        ci = k0 % nx,
        cj = (k0 / nx) | 0;
      for (let b = -e; b <= e; b++)
        for (let a = -e; a <= e; a++) {
          const ii = ci + a,
            jj = cj + b;
          if (ii < 1 || jj < 1 || ii >= nx - 1 || jj >= nz - 1 || a * a + b * b > e * e) continue;
          const k = jj * nx + ii;
          if (seenC.has(k)) continue;
          seenC.add(k);
          if (S.bench[k] && T[k] < 0.5 && H[k] < s.y + 2 && imp[k] > 0.1) s.catch.push(k);
        }
    }
  }
  //
  const draw = (lo, hi, a = 1.8) => {
    const kk = 1 - Math.pow(lo / hi, a);
    return lo * Math.pow(1 - r() * kk, -1 / a);
  };
  const field = [];
  {
    //
    const uMax = fans.map(() => 0.3);
    for (let k = 0; k < N; k++)
      if (fOwn[k] >= 0 && T[k] > 0.3) uMax[fOwn[k]] = Math.max(uMax[fOwn[k]], Math.min(1.3, fU[k]));
    for (let k = 0; k < N; k++) {
      const f = fOwn[k] >= 0 && T[k] > 0.25 ? fans[fOwn[k]] : null;
      if (!f && apU[k] < 0) continue;
      const u = f ? Math.max(clamp(fU[k] / uMax[fOwn[k]]), apU[k] * 0.8) : apU[k];
      const patch = 0.5 + 0.7 * fbm(S.X(k) / 8 + 3, S.Z(k) / 8, 2);
      const w =
        (f ? 0.9 : apW[k] * 0.8) * clamp(patch + (f ? 0.3 : 0), 0.1, 1.2) * (0.3 + imp[k]) * (f && f.perched ? 0.6 : 1);
      field.push({ k, u, w, f, lk: f ? f.look : look0, age: f ? f.age : 0.45 });
    }
  }
  const scale = clamp(K, 0.7, 1);
  //
  const order = field
    .map((q) => [q.u * q.u * q.w * (0.4 + r()) * (0.8 + 0.4 * lit[q.k]) * (q.f && q.f.perched ? 0.2 : 1), q])
    .sort((a, b) => b[0] - a[0]);
  //
  const FO = new Foliage(PG, L);
  const seenNear = (x, y, z) => share(close, x, y, z, 0.08, 0.16);
  const nearD = close.length
    ? dressFace({
        S,
        r: rng(seed + 11),
        FO,
        RG,
        look: look0,
        budget: BUDGET * 0.3,
        veg: o.veg ?? 1,
        seen: seenNear,
        hubs: 4,
        keep: (x, y, z) => room[S.cell(x, z)],
        rim: true,
      })
    : null;
  if (nearD) {
    counts.near = [nearD.shrubs, nearD.tufts, nearD.stones, nearD.area];
    counts.shrubs += nearD.shrubs;
    counts.tufts += nearD.tufts;
    counts.caught += nearD.stones;
  }
  lap('near');
  const nBig = Math.round(clamp((field.length * c * c) / 110, 6, 20) * dens),
    bigs = [];
  for (const [, q] of order) {
    if (bigs.length >= nBig) break;
    const x = S.X(q.k),
      z = S.Z(q.k),
      t = bigs.length / nBig,
      R = Math.min(mix(1.6, 1.2, t) * r.range(0.9, 1.05) * scale, (room[q.k] - 1) / 1.2);
    if (R < 1.0 || bigs.some((b) => Math.hypot(b.x - x, b.z - z) < b.R + R + 3)) continue;
    const b = block(x, z, R, q.lk, q.age, { maxS: 1.5, hang: R, tilt: 0.3, pack: 1 });
    if (!b) continue;
    bigs.push(b);
    counts.big++;
    //
    for (let i = 0; i < 8; i++) {
      const a = r() * 6.28,
        d = b.R * r.range(1.0, 2.0);
      if (block(b.x + Math.cos(a) * d, b.z + Math.sin(a) * d, draw(0.4, 1.0), q.lk, q.age, { maxS: 1.6, hang: 1 }))
        counts.blocks++;
    }
  }
  //
  if (field.length) {
    let wsum = 0;
    const acc = field.map((q) => (wsum += q.w * (0.4 + q.u)));
    const pick = () => {
      const v = r() * wsum;
      let a = 0,
        b = acc.length - 1;
      while (a < b) {
        const m = (a + b) >> 1;
        if (acc[m] < v) a = m + 1;
        else b = m;
      }
      return field[a];
    };
    const want = Math.round(Math.min(1800, field.length * c * c * 0.5) * dens);
    const list = [];
    for (let i = 0; i < want * 2.5; i++) {
      const q = pick();
      list.push([draw(0.4, mix(0.8, q.f && q.f.perched ? 1.1 : 1.4, ss(0.1, 0.9, q.u)) * scale, 1.5), q]);
    }
    list.sort((a, b) => b[0] - a[0]);
    for (const [R, q] of list) {
      if (counts.blocks >= want || RG.m / 3 > BUDGET * 0.2) break;
      const x = S.X(q.k) + (r() - 0.5) * c,
        z = S.Z(q.k) + (r() - 0.5) * c;
      if (block(x, z, R, q.lk, q.age, { maxS: 1.7, hang: 1 + R, pack: 0.62 })) counts.blocks++;
    }
  }
  //
  const piles = [];
  for (const s of scars) {
    if (!s.catch.length) continue;
    const n = Math.round(
      clamp(s.catch.length * c * c * 0.25, 8, scars.length > 6 ? 30 : 50) * dens * mix(1, 0.7, s.age),
    );
    const hubs = Array.from({ length: 5 }, () => r.pick(s.catch));
    for (const k of hubs) piles.push([k, s]);
    for (let i = 0, made = 0; i < n * 3 && made < n; i++) {
      const k = r() < 0.75 ? r.pick(hubs) : r.pick(s.catch),
        x = S.X(k) + r.g() * 2.5,
        z = S.Z(k) + r.g() * 2.5;
      if (Math.abs(h(x, z) - H[k]) > 2.5) continue;
      if (block(x, z, draw(0.4, 1.3), s.look, s.age, { maxS: 1.1, hang: 0.6, pack: 0.65, tilt: 0.4 })) {
        made++;
        counts.caught++;
      }
    }
  }
  //
  {
    const cand = [];
    for (let k = 0; k < N; k += 3)
      if (S.bench[k] && imp[k] > 0.4 && S.rise[k] > 12 && T[k] < 0.2)
        cand.push([imp[k] * (0.5 + S.gully[k]) * (0.3 + hash(k, seed, 9)) * (0.7 + 0.5 * lit[k]), k]);
    cand.sort((a, b) => b[0] - a[0]);
    const got = [];
    for (const [, k] of cand) {
      if (got.length >= 8) break;
      const x0 = S.X(k),
        z0 = S.Z(k);
      if (
        got.some((g) => Math.hypot(g[0] - x0, g[1] - H[k], g[2] - z0) < 18) ||
        piles.some((p) => Math.hypot(S.X(p[0]) - x0, S.Z(p[0]) - z0) < 10)
      )
        continue;
      got.push([x0, H[k], z0]);
      const s = { look: look0, age: r.range(0.3, 0.8) };
      piles.push([k, s]);
      for (let i = 0, made = 0; i < 40 && made < 10 * dens; i++) {
        const x = x0 + r.g() * 3,
          z = z0 + r.g() * 3;
        if (Math.abs(h(x, z) - H[k]) > 2) continue;
        if (block(x, z, draw(0.4, 1.2), look0, s.age, { maxS: 1.1, hang: 0.5, pack: 0.65 })) {
          made++;
          counts.caught++;
        }
      }
    }
  }
  //
  for (let i = cm(4); i < nx - cm(4); i += cm(r.range(10, 30))) {
    if (S.rimJ[i] < 0) continue;
    const k = (S.rimJ[i] + cm(r.range(-1, 2.5))) * nx + i;
    if (k < 0 || k >= N || imp[k] < 0.3) continue;
    const x0 = S.X(k),
      z0 = S.Z(k),
      n = 2 + ((r() * 6) | 0),
      big = r.range(0.7, 1.2);
    for (let t = 0, made = 0; t < n * 4 && made < n; t++) {
      const x = x0 + r.g() * 2.5,
        z = z0 + r.g() * 2;
      if (Math.abs(h(x, z) - H[k]) > 3) continue;
      if (block(x, z, made ? draw(0.4, big) : big, look0, 0.6, { maxS: 1.8, hang: 2, pack: 0.6, sink: 0.35 })) {
        made++;
        counts.caught++;
      }
    }
  }
  lap('blocks');
  //
  const trees = [];
  //
  const intrudes = (x, y, z, th) =>
    (o.avoid || []).some((C) =>
      [0.3, 1].some((f) => {
        const [sx, sy, d] = project(C, x, y + th * f, z);
        return d > 0 && d < 160 && Math.abs(sx) < 1.2 && Math.abs(sy) < 1.5;
      }),
    );
  const tree = ([x, y, z], out, th, sp) => {
    const g = h(x, z);
    if (Math.abs(g - y) < 3) y = g;
    if (
      !clear(x, y, z, th * 0.25, th) ||
      intrudes(x, y, z, th) ||
      T[S.cell(x, z)] > 0.5 ||
      trees.concat(o.trees || []).some((t) => Math.hypot(t.x - x, t.z - z) < 3)
    )
      return false;
    trees.push({ x, y, z, h: th, sp, q: r(), yaw: Math.atan2(out[1], out[0]), out });
    counts.trees++;
    return true;
  };
  const farC = (o.cams || []).filter((C) => !close.includes(C));
  const seenFar = (x, y, z) => (farC.length ? share(farC, x, y, z, 0.25, 1e9) : o.cams && o.cams.length ? 0 : 1);
  const farD = dressFace({
    S,
    r: rng(seed + 23),
    FO,
    RG,
    look: look0,
    budget: BUDGET * 0.25,
    veg: o.veg ?? 1,
    Z: 2.2,
    seen: seenFar,
    skip: nearD ? inClose : null,
    keep: (x, y, z) => {
      const k = S.cell(x, z);
      return T[k] > 0.6 || wet[k] ? 0 : room[k];
    },
    tree,
    trees: 14,
    hubs: o.colonies ?? 12,
    gap: 20,
    rim: true,
  });
  if (farD) {
    counts.shrubs += farD.shrubs;
    counts.tufts += farD.tufts;
    counts.caught += farD.stones;
    counts.colonies = farD.sites.length;
  }
  if (o.forest === false) for (const t of trees) conifer(FO, r, [t.x, t.y, t.z], t.h, t.out);
  lap('plants');
  //
  {
    const left = Math.max(0, BUDGET - used());
    let n = Math.floor(Math.min(left / 10, 6000 * dens));
    const stoneCol = (lk, age) => {
      const q = r();
      return q < 0.12 ? lk.old : mix3(lk.fresh, lk.body, clamp(age * 0.8 + r.g() * 0.3));
    };
    const put = (x, z, R, lk, age) => {
      const y = h(x, z);
      if (!clear(x, y, z, R * 1.2)) return;
      const [gx, gz] = gradW(x, z, Math.max(0.8, R));
      if (Math.hypot(gx, gz) > 1.8) return;
      setLight(CG, S.cell(x, z));
      cobble(CG, r, x, y, z, R, gx, gz, stoneCol(lk, age), r.range(0.75, 1.2));
      counts.rubble++;
    };
    const np = Math.min(n * 0.1, piles.length * 15) | 0;
    for (let i = 0; i < np; i++) {
      const [k, s] = r.pick(piles),
        x = S.X(k) + r.g() * 3,
        z = S.Z(k) + r.g() * 3;
      if (Math.abs(h(x, z) - H[k]) < 2) put(x, z, 0.25 + 0.4 * r() ** 2, s.look, s.age);
    }
    n -= np;
    let wsum = 0;
    for (const q of field) wsum += q.w;
    n = Math.min(n, field.length * c * c * 2.5);
    let carry = 0;
    for (const q of field) {
      carry += (n * q.w) / wsum;
      const m = Math.floor(carry);
      carry -= m;
      const k = q.k,
        lo = clamp(Math.min(foot[k], 0.4) * 2.2, 0.25, 0.4);
      for (let i = 0; i < m; i++) {
        const x = S.X(k) + (r() - 0.5) * c * 1.2,
          z = S.Z(k) + (r() - 0.5) * c * 1.2;
        if (Math.abs(h(x, z) - H[k]) > c * 2) continue;
        put(x, z, lo * mix(0.9, 1.4, q.u) * (0.6 + 1.0 * r() ** 2.2), q.lk, q.age);
      }
    }
  }
  lap('rubble');
  //
  let cover = false;
  if (o.cover !== false && counts.fans) {
    let x0 = 1e9,
      x1 = -1e9,
      z0 = 1e9,
      z1 = -1e9;
    for (let k = 0; k < N; k++)
      if (T[k] > 0.4) {
        const x = S.X(k),
          z = S.Z(k);
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        z0 = Math.min(z0, z);
        z1 = Math.max(z1, z);
      }
    if (x1 > x0) {
      const cc = 1;
      x0 = Math.floor(x0) - 2;
      z0 = Math.floor(z0) - 2;
      const cw = Math.ceil(x1 - x0) + 2,
        ch = Math.ceil(z1 - z0) + 2;
      const top = new Float32Array(cw * ch).fill(NaN),
        low = new Float32Array(cw * ch).fill(NaN),
        claim = new Uint8Array(cw * ch),
        grass = new Uint8Array(cw * ch);
      const WC = set.cover && set.cover.top ? set.cover : null;
      for (let j = 0; j < ch; j++)
        for (let i = 0; i < cw; i++) {
          const x = x0 + i + 0.5,
            z = z0 + j + 0.5;
          if (!S.inside(x, z, 1)) continue;
          const k = S.cell(x, z);
          if (T[k] < 0.4 || room[k] < 1.5) continue;
          const q = j * cw + i;
          top[q] = h(x, z);
          low[q] = Math.min(S.samp(H0, x, z), S.G[k]);
          if (WC && WC.low) {
            const a = Math.floor((x - WC.x0) / WC.cell),
              b = Math.floor((z - WC.z0) / WC.cell);
            if (a >= 0 && b >= 0 && a < WC.nx && b < WC.nz) {
              const l = WC.low[b * WC.nx + a];
              if (l === l) low[q] = Math.min(low[q], l);
            }
          }
          claim[q] = Math.round(
            255 * clamp(mix(0.95, 0.55, ss(0.2, 0.9, fAge[k])) * ss(0.6, 2.2, Tb[k]) * (1 - 0.4 * GR[k])),
          );
          grass[q] = Math.round(255 * GR[k] * 0.6);
        }
      cover = { x0, z0, cell: cc, nx: cw, nz: ch, top, low, claim, grass, seat: 'none' };
    }
  }
  const common = { shots: o.shots || [6, 7], bake: false, detail: false, ownSun: false, cast: false };
  const pieces = [];
  if (FG.m) pieces.push(FG.piece('talus-fans', { ...common, cull: 'back' }));
  if (RG.m) {
    const B = RG.piece('talus-blocks', { ...common, cull: 'back', cast: true, detail: 0.9, detailScale: 1 });
    delete B.uv;
    delete B.aux;
    pieces.push(B);
  }
  if (CG.m) {
    const B = CG.piece('talus-rubble', { ...common, cull: 'back', detail: 0.8, detailScale: 1 });
    delete B.uv;
    delete B.aux;
    pieces.push(B);
  }
  if (PG.m) pieces.push(PG.piece('talus-plants', { ...common, cull: 'none', amb: foliageAmb(), spread: 0.2 }));
  pieces.forEach(clipToEdge);
  const FALL =
    o.fall !== false
      ? rockfall({
          S,
          room,
          wet,
          clear,
          L,
          seed,
          dens,
          ground: o.heightAt,
          waterAt: o.waterAt,
          keep: keepOut({ ...o, set, open: true }),
          cams,
          kit: o.kit,
        })
      : null;
  if (FALL) {
    counts.fall = FALL.info;
    const J = joinFall(pieces, FALL, common);
    pieces.length = 0;
    pieces.push(...J);
    lap('fall');
  }
  counts.tris = pieces.reduce((a, p) => a + p.idx.length / 3, 0);
  const textures = o.textures || (FALL ? [rubble(), mottle(), ...grit(L)] : [rubble(), mottle()]);
  lap('tex');
  ms.total = Math.round(performance.now() - t0);
  const info = {
    counts,
    ms,
    fans: fans.map((f) => ({
      at: [f.fx, f.fy, f.fz].map(Math.round),
      apex: [f.ax, f.ay, f.az].map(Math.round),
      h: +f.h.toFixed(1),
      L: Math.round(f.L),
      area: Math.round(f.area),
      age: +f.age.toFixed(2),
      gully: !!f.gully,
      perched: !!f.perched,
      imp: +imp[S.cell(f.fx, f.fz)].toFixed(2),
    })),
    near: nearD ? nearD.sites : [],
    cols: farD ? farD.sites : [],
    maxT: +T.reduce((a, b) => Math.max(a, b), 0).toFixed(1),
  };
  return {
    scars,
    pieces,
    cover,
    trees,
    textures,
    wgsl: (FALL ? gritMaterial : material)({ turf: mix3(mix3(look.green, look.olive, 0.3), look.tussock, 0.25) }),
    info,
    S,
    T,
  };
}
