import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  norm,
  len,
  clamp,
  sstep,
  mix3,
  orient,
  orientFwd,
  qRot,
  qAxisAngle,
  qMul,
  qFromBasis,
  UP,
  TAU,
} from './util.js';

export function cameraSamples(layout, n = 12) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const c = layout.cameraAt((i / n) * layout.DURATION);
    const f = norm(sub(c.target, c.position));
    const r = norm(cross(f, UP));
    const u = cross(r, f);
    const ty = Math.tan((c.fovY * Math.PI) / 360);
    out.push({ p: c.position, f, r, u, ty, tx: (ty * 16) / 9, px: 1080 / (2 * ty) });
  }
  return out;
}

export function reefField(ctx, P) {
  const reef = ctx.shared && ctx.shared.reef;
  if (reef && typeof reef.sdf === 'function') {
    const sdf = (p) => reef.sdf(p);
    const hasSub = typeof reef.substrateSdf === 'function',
      hasCoral = typeof reef.coralSdf === 'function';
    const sub_ = hasSub ? (p) => reef.substrateSdf(p) : sdf;
    const coral = hasCoral ? (p) => reef.coralSdf(p) : () => 1.5;
    const surface = (x, z) => {
      const s = reef.surfaceAt(x, z);
      if (typeof s === 'number') return { y: s, normal: null, kind: 'rock', ao: 1 };
      if (!s) return null;
      return s.y !== undefined ? s : { ...s, y: s.height ?? (s.position || s.pos || [0, NaN])[1] };
    };
    return { sdf, sub: sub_, coral, surface, real: true, split: hasSub && hasCoral };
  }
  const sdf = (p) => (p[1] - P.heightAt(p[0], p[2])) * 0.8;
  return {
    sdf,
    sub: sdf,
    coral: () => 1.5,
    real: false,
    surface: (x, z) => ({ y: P.heightAt(x, z), normal: null, kind: 'rock', ao: 1 }),
  };
}

export function gradOf(f, p, e = 0.06) {
  return norm([
    f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]),
    f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]),
    f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e]),
  ]);
}

const _q = [0, 0, 0];
export const traceStats = { rays: 0, steps: 0 };
function segmentClear(F, a, b, stopShort = 0.25) {
  traceStats.rays++;
  const dx = a[0] - b[0],
    dy = a[1] - b[1],
    dz = a[2] - b[2];
  const L = Math.hypot(dx, dy, dz);
  const ix = dx / L,
    iy = dy / L,
    iz = dz / L;
  let t = stopShort;
  const end = L - 0.3;
  const q = _q;
  const top = F.ceiling ?? 1e9;
  for (let i = 0; i < 120 && t < end; i++) {
    q[0] = b[0] + ix * t;
    q[1] = b[1] + iy * t;
    q[2] = b[2] + iz * t;
    if (q[1] > top) {
      if (iy >= 0) return true;
      t += (q[1] - top) / -iy + 0.01;
      continue;
    }
    traceStats.steps++;
    let s;
    if (F.real) {
      const s0 = F.sub(q);
      if (s0 > 2.2) {
        t += s0 - 2.0;
        continue;
      }
      if (s0 < 0.02) return false;
      s = F.split ? Math.min(s0, F.coral(q)) : F.sdf(q);
    } else s = F.sdf(q);
    if (s < 0.02) return false;
    t += Math.max(s * 0.9, 0.06);
  }
  return true;
}

export function visibility(F, cams, p, planeN = null, wantSil = true) {
  let vis = 0,
    sil = 0,
    face = 0;
  for (const c of cams) {
    const d = sub(p, c.p);
    const z = dot(d, c.f);
    if (z < 0.5) continue;
    const x = dot(d, c.r) / z / c.tx,
      y = dot(d, c.u) / z / c.ty;
    if (Math.abs(x) > 0.97 || Math.abs(y) > 0.97) continue;
    const L = len(d);
    if (!segmentClear(F, c.p, p, 0.35)) continue;
    const w = (1 - 0.4 * (x * x + y * y)) * (0.2 + 0.8 * sstep(30, 6, L));
    vis += w;
    const dir = mul(d, 1 / L);
    if (wantSil && segmentClear(F, mad(p, dir, 6), p, 0.5)) sil += w;
    if (planeN) face += w * Math.abs(dot(dir, planeN));
  }
  const n = cams.length;
  return { vis: vis / n, sil: sil / n, face: vis > 0 ? face / vis : 0 };
}

const key3 = (p, s) =>
  (Math.floor(p[0] / s) + 1024) * 4194304 + (Math.floor(p[1] / s) + 1024) * 2048 + Math.floor(p[2] / s) + 1024;
const isSand = (s) => s.kind === 'sand' || s.sand > 0.5;

export function makeSites(ctx, P, rng, surgeDir) {
  const { layout } = ctx;
  const F = reefField(ctx, P);
  const cams = cameraSamples(layout, 12);
  const inView = (p, m = 1.15, far = 32) => {
    for (const c of cams) {
      const dx = p[0] - c.p[0],
        dy = p[1] - c.p[1],
        dz = p[2] - c.p[2];
      const z = dx * c.f[0] + dy * c.f[1] + dz * c.f[2];
      if (z < 0.5 || z > far) continue;
      if (
        Math.abs(dx * c.r[0] + dy * c.r[1] + dz * c.r[2]) < z * c.tx * m + 1 &&
        Math.abs(dx * c.u[0] + dy * c.u[1] + dz * c.u[2]) < z * c.ty * m + 1.5
      )
        return true;
    }
    return false;
  };
  const camDist = (p) => {
    let d = 1e9;
    for (const c of cams) d = Math.min(d, Math.hypot(p[0] - c.p[0], p[1] - c.p[1], p[2] - c.p[2]));
    return d;
  };
  let x0 = 1e9,
    x1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  for (const c of cams)
    for (const [sx, d] of [
      [0, 0],
      [-1, 30],
      [1, 30],
      [0, 30],
    ]) {
      const q = mad(mad(c.p, c.f, d), c.r, sx * d * c.tx);
      x0 = Math.min(x0, q[0]);
      x1 = Math.max(x1, q[0]);
      z0 = Math.min(z0, q[2]);
      z1 = Math.max(z1, q[2]);
    }
  const G = Math.max(1, Math.sqrt(((x1 - x0) * (z1 - z0)) / 1600));
  const nx = Math.ceil((x1 - x0) / G) + 1,
    nz = Math.ceil((z1 - z0) / G) + 1;
  const H = new Float32Array(nx * nz),
    rock = new Uint8Array(nx * nz);
  let hi = -1e9;
  const hs = [];
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const s = F.surface(x0 + i * G, z0 + j * G);
      const y = s && Number.isFinite(s.y) ? s.y : -1e3;
      H[j * nx + i] = y;
      if (y > -1e3) {
        hs.push(y);
        hi = Math.max(hi, y);
        rock[j * nx + i] = isSand(s) ? 0 : 1;
      }
    }
  hs.sort((a, b) => a - b);
  const floor = hs.length ? hs[Math.floor(hs.length * 0.1)] : Math.min(...cams.map((c) => c.p[1])) - 4;
  if (!F.real) for (let k = 0; k < H.length; k++) rock[k] = H[k] > floor + 1 ? 1 : 0;
  F.ceiling = hi + 3.5;
  const W = Math.max(2, Math.round(4 / G));
  const relief = (x, z) => {
    const ci = clamp(Math.round((x - x0) / G), 0, nx - 1),
      cj = clamp(Math.round((z - z0) / G), 0, nz - 1);
    let lo = 1e9,
      up = -1e9;
    for (let j = Math.max(cj - W, 0); j <= Math.min(cj + W, nz - 1); j++)
      for (let i = Math.max(ci - W, 0); i <= Math.min(ci + W, nx - 1); i++) {
        const h = H[j * nx + i];
        if (h < -900) continue;
        if (h < lo) lo = h;
        if (h > up) up = h;
      }
    return [lo, up];
  };
  const cand = [];
  const grid = new Set();
  const push = (pos, normal, kind, size, extra = {}) => {
    const n = norm(normal);
    if (n[1] < -0.45 || !inView(pos)) return null;
    const k = key3(pos, 0.35);
    if (grid.has(k)) return null;
    grid.add(k);
    let p = [pos[0], pos[1], pos[2]];
    if (F.real) {
      for (let i = 0; i < 3; i++) {
        const d = F.sub(p);
        if (Math.abs(d) < 0.003 || Math.abs(d) > 0.3) break;
        p = mad(p, n, -d);
      }
      if (Math.abs(F.sub(p)) > 0.05) return null;
    }
    const c = { pos: p, normal: n, kind, size, exposure: 0.7, ao: 1, ...extra };
    cand.push(c);
    return c;
  };
  if (P.attach && P.attach.length) {
    for (const a of P.attach) {
      const kind = String(a.kind || '').toLowerCase();
      if (kind.includes('anem') || a.raw?.anchor) continue;
      push(a.pos, a.normal, kind, a.size || 0.5, {
        exposure: a.raw?.exposure ?? 0.7,
        ao: a.raw?.ao ?? 1,
        fromReef: true,
      });
    }
  }
  const cells = [];
  for (let k = 0; k < H.length; k++)
    if (rock[k] && H[k] > floor + 1 && inView([x0 + (k % nx) * G, H[k], z0 + Math.floor(k / nx) * G], 1.2))
      cells.push(k);
  const nTop = Math.min(2600, Math.round(cells.length * G * G * 4));
  for (let t = 0; t < nTop; t++) {
    const k = cells[Math.floor(rng.next() * cells.length)];
    const x = x0 + ((k % nx) + rng.range(-0.5, 0.5)) * G,
      z = z0 + (Math.floor(k / nx) + rng.range(-0.5, 0.5)) * G;
    const s = F.surface(x, z);
    if (!s || !Number.isFinite(s.y) || isSand(s) || s.y < floor + 1) continue;
    const p = [x, s.y, z];
    const n = s.normal ? norm(s.normal) : F.real ? gradOf(F.sub, p) : norm(P.normalAt(x, z));
    if (F.real && F.coral(mad(p, n, 0.1)) < 0.2) continue;
    push(p, n, '', 0.5, { ao: s.ao ?? 1 });
  }
  if (F.real) {
    const q = [0, 0, 0];
    for (let t = 0; t < 1400; t++) {
      const c = cams[t % cams.length];
      const sx = rng.range(-1, 1) * c.tx,
        sy = rng.range(-1, 0.8) * c.ty;
      const d = norm([
        c.f[0] + c.r[0] * sx + c.u[0] * sy,
        c.f[1] + c.r[1] * sx + c.u[1] * sy,
        c.f[2] + c.r[2] * sx + c.u[2] * sy,
      ]);
      let s = 1.5,
        hit = false;
      for (let i = 0; i < 70 && s < 28; i++) {
        q[0] = c.p[0] + d[0] * s;
        q[1] = c.p[1] + d[1] * s;
        q[2] = c.p[2] + d[2] * s;
        if (q[1] > hi + 0.5 && d[1] > 0) break;
        const v = F.sub(q);
        if (v < 0.02) {
          hit = true;
          break;
        }
        s += Math.max(v * 0.9, 0.03);
      }
      if (!hit || q[1] < floor + 1) continue;
      const p = q.slice(),
        n = gradOf(F.sub, p, 0.1);
      if (n[1] > 0.8) continue;
      const sf = F.surface(p[0], p[2]);
      if (sf && isSand(sf) && p[1] - sf.y < 0.3) continue;
      if (F.coral(mad(p, n, 0.1)) < 0.2) continue;
      push(p, n, '', 0.5);
    }
  }
  const describe = (c) => {
    const [x, y, z] = c.pos,
      n = c.normal;
    c.slope = Math.acos(clamp(n[1], -1, 1));
    c.facing = Math.abs(dot(norm([n[0], 0, n[2]]), surgeDir)) * Math.min(1, c.slope * 2);
    c.rise = y - floor;
    const [lo, up] = relief(x, z);
    c.relH = clamp((y - lo) / Math.max(up - lo, 1.5), 0, 1);
    c.camD = camDist(c.pos);
    let open = 0;
    const o = mad(c.pos, n, 0.4);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + 0.4;
      open += clamp(F.sdf([o[0] + Math.cos(a) * 0.6, o[1] + 0.1, o[2] + Math.sin(a) * 0.6]) / 0.6, 0, 1);
    }
    c.open = open / 4;
    c.lip = clamp(c.open * 1.3 - 0.3, 0, 1);
    c.vis = -1;
    return c;
  };
  cand.forEach(describe);
  const sites = { cand, cams, F, surgeDir, camDist, floor, visMs: 0, visN: 0 };
  sites.sight = anemoneSightlines(ctx, P, F, cameraSamples(layout, 16));
  const vcams = cams.filter((_, i) => i % 3 === 0);
  const vcache = new Map(),
    lcache = new Map();
  sites.vcams = vcams;
  const probe = (c) => mad(mad(c.pos, c.normal, 0.3), UP, 0.3);
  sites.see = (c) => {
    if (c.vis < 0) {
      const q = probe(c),
        k = key3(q, 0.6);
      let v = vcache.get(k);
      if (!v) {
        const t0 = performance.now();
        v = visibility(F, vcams, q, surgeDir);
        vcache.set(k, v);
        sites.visN++;
        sites.visMs += performance.now() - t0;
      }
      c.vis = v.vis;
      c.sil = v.sil;
      c.face = v.face;
    }
    return c;
  };
  sites.visBound = (c) => {
    if (c.visBound === undefined) {
      const q = probe(c);
      let v = 0;
      for (const k of vcams) {
        const d = sub(q, k.p),
          z = dot(d, k.f);
        if (z < -0.5) continue;
        const zz = Math.max(z, 0.5);
        if (Math.abs(dot(d, k.r)) - 1.1 > 0.97 * zz * k.tx || Math.abs(dot(d, k.u)) - 1.1 > 0.97 * zz * k.ty) continue;
        v += 0.2 + 0.8 * sstep(30, 6, len(d) - 1.1);
      }
      c.visBound = v / vcams.length;
    }
    return c.visBound;
  };
  sites.seeLow = (c) => {
    if (c.visLow === undefined) {
      const q = mad(c.pos, c.normal, 0.1),
        k = key3(q, 0.4);
      let v = lcache.get(k);
      if (v === undefined) {
        v = visibility(F, vcams, q, null, false).vis;
        lcache.set(k, v);
      }
      c.visLow = v;
    }
    return c.visLow;
  };
  sites.around = (c0, rMin, rMax, count) => {
    const out = [];
    const n = c0.normal;
    const ax = norm(cross(n, Math.abs(n[1]) < 0.9 ? UP : [1, 0, 0])),
      az = cross(n, ax);
    for (const c of cand) {
      if (!c.used && c !== c0) {
        const d = len(sub(c.pos, c0.pos));
        if (d > rMin && d < rMax) out.push(c);
      }
    }
    for (let i = 0; i < count; i++) {
      const a = rng.next() * TAU,
        r = mixR(rMin, rMax, rng.next());
      const o = mad(mad(mad(c0.pos, ax, Math.cos(a) * r), az, Math.sin(a) * r), n, 0.5);
      let t = 0,
        v = F.sub(o);
      if (v < 0.05) continue;
      let p = o;
      for (let k = 0; k < 16 && t < 1.4 && Math.abs(v) > 0.005; k++) {
        t += v > 0 ? Math.max(v * 0.9, 0.01) : v;
        p = mad(o, n, -t);
        v = F.sub(p);
      }
      if (Math.abs(v) > 0.03) continue;
      const m = gradOf(F.sub, p, 0.1);
      if (m[1] < -0.45) continue;
      const sf = F.surface(p[0], p[2]);
      if (sf && isSand(sf) && p[1] - sf.y < 0.3) continue;
      if (F.real && F.coral(mad(p, m, 0.1)) < 0.15) continue;
      out.push(
        describe({
          pos: p,
          normal: m,
          kind: '',
          size: 0.5,
          exposure: 0.7,
          ao: sf && Math.abs(sf.y - p[1]) < 0.3 ? (sf.ao ?? 1) : c0.ao,
        }),
      );
    }
    return out;
  };
  return sites;
}
const mixR = (a, b, t) => a + (b - a) * t;

export function anemoneSightlines(ctx, P, F, cams) {
  const anchors = ctx.layout.ANEMONE_ANCHORS || [];
  const out = [];
  for (const a of anchors) {
    const s = F.surface(a.x, a.z);
    if (F.real && !(s && Number.isFinite(s.y))) continue;
    const y = s && Number.isFinite(s.y) ? s.y : P.heightAt(a.x, a.z);
    const sz = a.size || 0.7;
    const lone = !anchors.some((b) => b !== a && Math.hypot(b.x - a.x, b.z - a.z) < 3);
    const c = [a.x, y + 0.25 * Math.sqrt(sz), a.z];
    const R = 0.55 * Math.pow(sz, 0.7) + (lone ? 0.45 : 0.2);
    const cones = [];
    for (const cam of cams) {
      const [x, yy, z] = screenOf(cam, c);
      if (z < 0.5 || Math.abs(x) > 1.1 || Math.abs(yy) > 1.1) continue;
      if (!segmentClear(F, cam.p, mad(c, UP, 0.15), 0.3)) continue;
      const d = sub(c, cam.p),
        L = len(d);
      cones.push({ o: cam.p, d: mul(d, 1 / L), L });
    }
    out.push({ c, R, cones, lone, keep: R + (lone ? 0.5 : 0.15) });
  }
  return out;
}

export function blocksSight(sight, q, r, slack = 0) {
  for (const s of sight) {
    const dx = q[0] - s.c[0],
      dy = q[1] - s.c[1],
      dz = q[2] - s.c[2];
    if (Math.hypot(dx, dy * 0.7, dz) < s.keep + r) return true;
    for (const k of s.cones) {
      const vx = q[0] - k.o[0],
        vy = q[1] - k.o[1],
        vz = q[2] - k.o[2];
      const t = vx * k.d[0] + vy * k.d[1] + vz * k.d[2];
      if (t < -slack || t > k.L + (s.lone ? 1.2 : 0.3) + slack) continue;
      const px = vx - k.d[0] * t,
        py = vy - k.d[1] * t,
        pz = vz - k.d[2] * t;
      const lim = s.R * Math.min(t / k.L, 1) + r;
      if (px * px + py * py + pz * pz < lim * lim) return true;
    }
  }
  return false;
}

export function frameFor(kind, c, surgeDir, jitter, yaw) {
  const n = c.normal;
  const steep = sstep(0.85, 0.3, n[1]);
  if (kind === 'fan') {
    const cs = Math.cos(jitter),
      sn = Math.sin(jitter);
    const fn = [surgeDir[0] * cs - surgeDir[2] * sn, 0, surgeDir[0] * sn + surgeDir[2] * cs];
    const nIn = mad(n, fn, -dot(n, fn));
    let g = add(mul(UP, 1 - 0.55 * steep), mul(nIn, 0.25 + 0.9 * steep));
    g = norm(mad(g, fn, -dot(g, fn)));
    if (g[1] < 0.35) g = norm(add(g, [0, 0.35 - g[1] + 0.1, 0]));
    g = norm(mad(g, fn, -dot(g, fn)));
    return { up: g, rot: orientFwd(g, fn), fn, inPlane: len(nIn) };
  }
  let k;
  if (kind === 'dendro') k = 0.35 + 0.45 * steep;
  else if (kind === 'whip') k = 0.35 + 0.25 * steep;
  else k = 0.6;
  let g = norm(mix3(UP, n, k));
  if (kind === 'dendro' || kind === 'whip') {
    if (g[1] < 0.4) g = norm([g[0], 0.4 + (0.4 - g[1]) * 0.5, g[2]]);
  }
  if (kind === 'dendro') {
    const lean = Math.acos(clamp(g[1], -1, 1));
    if (lean > 0.2) {
      const x = mul(norm(mad(UP, g, -dot(UP, g))), -1);
      return { up: g, rot: qMul(qFromBasis(x, g, cross(x, g)), qAxisAngle(UP, (yaw / TAU - 0.5) * 0.5)), lean };
    }
    return { up: g, rot: orient(g, yaw), lean: 0 };
  }
  return { up: g, rot: orient(g, yaw) };
}

export const SWAY = { fan: 0.4, dendro: 0.8, whip: 1, crinoid: 0.6 };
const LOW = { crinoid: 1 };

export function occupancy(samples, pos, rot, scale, out = []) {
  const X = qRot(rot, [scale, 0, 0]),
    Y = qRot(rot, [0, scale, 0]),
    Z = qRot(rot, [0, 0, scale]);
  for (let i = 0; i < samples.length; i += 4) {
    const x = samples[i],
      y = samples[i + 1],
      z = samples[i + 2];
    out.push(
      pos[0] + X[0] * x + Y[0] * y + Z[0] * z,
      pos[1] + X[1] * x + Y[1] * y + Z[1] * z,
      pos[2] + X[2] * x + Y[2] * y + Z[2] * z,
      Math.hypot(x, y, z) * scale,
      samples[i + 3],
    );
  }
  return out;
}

export class Placer {
  constructor(ctx, P, sites, kit) {
    this.ctx = ctx;
    this.P = P;
    this.sites = sites;
    this.F = sites.F;
    this.taken = [];
    for (const o of kit ? kit.orgs : [])
      if (o.kind === 'anemone')
        this.taken.push({ c: o.centerW || o.pos, r: (o.radius || 0.5) * (o.scale || 1), pts: null });
  }
  quick(kind, size, pos, fr) {
    const P = this.P;
    const c = mad(pos, fr.up, size * 0.5);
    if (P.mantaDist(c) < 1.0) return 'manta';
    if (!P.camClear(c, 0.3)) return 'cam';
    if (!P.anchorClear(pos, Math.min(size, 0.6) * 0.6)) return 'anchor';
    if (blocksSight(this.sites.sight, c, size * 0.2)) return 'sight';
    return null;
  }
  test(kind, size, pos, pts, cell, o = {}) {
    const P = this.P,
      F = this.F;
    const sway = SWAY[kind] ?? 1;
    const low = !!LOW[kind];
    let bound = 0;
    for (let i = 3; i < pts.length; i += 5) bound = Math.max(bound, pts[i]);
    bound += cell;
    const q = [0, 0, 0];
    const at = (i) => {
      q[0] = pts[i];
      q[1] = pts[i + 1];
      q[2] = pts[i + 2];
      return q;
    };
    const d0 = P.mantaDist(pos);
    const margin = cell + 0.18 + 0.06;
    if (d0 < 6 && d0 - bound - Math.min(bound * 0.6, 1) * sway - margin < 1.0) {
      for (let i = 0; i < pts.length; i += 5) {
        if (!P.mantaClear(at(i), Math.min((pts[i + 3] + cell) * 0.6, 1.0) * sway + margin)) return 'manta';
      }
    }
    if (this.sites.camDist(pos) < bound + 3)
      for (let i = 0; i < pts.length; i += 5) if (!P.camClear(at(i), cell + 0.3)) return 'cam';
    if (!P.anchorClear(pos, Math.min(bound, 0.6) * 0.6)) return 'anchor';
    const near = this.sites.sight.filter((s) => blocksSight([s], pos, bound, bound));
    if (near.length)
      for (let i = 0; i < pts.length; i += 5)
        if (blocksSight(near, at(i), low ? cell * 0.3 : cell * 0.6)) return 'sight';
    const gap = o.tight ? cell * 0.55 : cell * 1.1;
    for (const t of this.taken) {
      if (len(sub(t.c, pos)) > t.r + bound + 0.1) continue;
      if (!t.pts) {
        for (let i = 0; i < pts.length; i += 5) if (len(sub(at(i), t.c)) < t.r + cell) return 'overlap';
        continue;
      }
      const g =
        (o.tight && t.group === o.group ? gap : cell * 1.1) + t.cell * (o.tight && t.group === o.group ? 0.4 : 0.6);
      let hits = 0;
      const lim = o.tight && t.group === o.group ? (pts.length / 5) * 0.08 : 0;
      for (let i = 0; i < pts.length; i += 5)
        for (let j = 0; j < t.pts.length; j += 5) {
          const dx = pts[i] - t.pts[j],
            dy = pts[i + 1] - t.pts[j + 1],
            dz = pts[i + 2] - t.pts[j + 2];
          if (dx * dx + dy * dy + dz * dz < g * g) {
            if (++hits > lim) return 'overlap';
            break;
          }
        }
    }
    if (!o.noReef) {
      const skip = low ? 0.05 : Math.max(0.12, size * 0.2);
      let inside = 0,
        total = 0;
      for (let i = 0; i < pts.length; i += 5) {
        if (pts[i + 3] < skip) continue;
        total += pts[i + 4];
        const s = F.sdf(at(i));
        if (s < cell * 0.15) {
          inside += pts[i + 4];
          if (s < -0.15) return 'reef';
        }
      }
      if (total && inside / total > (low ? 0.15 : 0.05)) return 'reef';
    }
    if (low && o.rot) {
      const R = 0.03;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * TAU;
        const s = F.sub(add(pos, qRot(o.rot, [Math.cos(a) * R, 0, Math.sin(a) * R])));
        if (s > R * 0.5 + 0.015 || s < -R * 0.6 - 0.015) return 'seat';
      }
    }
    return null;
  }
  take(pos, pts, cell, group) {
    let r = 0;
    for (let i = 3; i < pts.length; i += 5) r = Math.max(r, pts[i]);
    this.taken.push({ c: pos, r: r + cell, pts, cell, group });
  }
}

export function screenOf(c, p) {
  const d = sub(p, c.p);
  const z = dot(d, c.f);
  return [dot(d, c.r) / z / c.tx, dot(d, c.u) / z / c.ty, z];
}

export function prominence(F, cams, pts, H, planeN = null, width = 1, rays = true) {
  let area = 0,
    sil = 0,
    face = 0,
    sx = 0,
    sy = 0,
    views = 0,
    wsum = 0;
  const per = new Float32Array(cams.length);
  let prev = null,
    memo = null;
  for (let ci = 0; ci < cams.length; ci++) {
    const c = cams[ci];
    let seen = 0,
      silN = 0,
      cx = 0,
      cy = 0,
      cz = 0,
      fc = 0;
    const reuse = rays && prev && len(sub(prev.p, c.p)) < 0.12 * len(sub(pts[0], c.p));
    if (rays && !reuse) {
      prev = c;
      memo = [];
    }
    for (let pi = 0; pi < pts.length; pi++) {
      const p = pts[pi];
      const [x, y, z] = screenOf(c, p);
      if (z < 0.5 || Math.abs(x) > 0.92 || Math.abs(y) > 0.92) continue;
      const d = sub(p, c.p),
        L = len(d),
        dir = mul(d, 1 / L);
      let m = 3;
      if (rays) {
        m = memo[pi];
        if (m === undefined)
          m = memo[pi] = !segmentClear(F, c.p, p, 0.2) ? 0 : segmentClear(F, mad(p, dir, 8), p, 0.6) ? 3 : 1;
        if (!m) continue;
        if (m === 3) silN++;
      }
      seen++;
      cx += x;
      cy += y;
      cz += z;
      if (planeN) fc += Math.abs(dot(dir, planeN));
    }
    if (!seen) continue;
    const f = seen / pts.length;
    cx /= seen;
    cy /= seen;
    cz /= seen;
    const r = (H * 0.5) / cz / c.ty;
    const a = f * Math.PI * r * r * width * (c.ty / c.tx) * 0.25;
    const facing = planeN ? fc / seen : 1;
    const contrast = Math.exp(-cz / 22);
    const rx = r * width * (c.ty / c.tx);
    const inX = clamp((1 - Math.abs(cx) + rx) / (2 * rx), 0, 1),
      inY = clamp((1 - Math.abs(cy) + r) / (2 * r), 0, 1);
    const inside = inX * inY;
    const edge =
      (1 - 0.5 * sstep(0.6, 0.95, Math.abs(cx))) * (1 - 0.45 * sstep(0.65, 0.95, Math.abs(cy))) * inside * inside;
    const aEff = a / (1 + a / 0.04);
    const w = aEff * contrast * edge;
    const s1 = silN / seen;
    area += a;
    sil += w * s1;
    face += w * facing;
    sx += w * cx;
    sy += w * cy;
    wsum += w;
    per[ci] = w * (0.45 + 1.6 * s1) * (planeN ? facing * facing * facing : 1);
    views++;
  }
  const n = cams.length;
  if (wsum <= 0) return { merit: 0, area: 0, sil: 0, face: 0, sx: 0, sy: 0, views, per };
  let merit = 0;
  for (let ci = 0; ci < n; ci++) merit += per[ci];
  return {
    merit: merit / n,
    area: area / n,
    sil: sil / wsum,
    face: face / wsum,
    sx: sx / wsum,
    sy: sy / wsum,
    views,
    per,
  };
}
