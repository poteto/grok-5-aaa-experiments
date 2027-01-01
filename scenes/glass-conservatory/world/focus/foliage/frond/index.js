import { segment, analyse, reshape, Buf, hash, KIND, TONE, wideCost, regrowCost, canRegrow } from './shape.js';
import { SHOTS } from '../../../shots.js';
import * as W from '../../../layout.js';

const GENS = new Set(['canopy', 'understory', 'detail']);
const FRESH = 110000;

const wide = (SHOTS || [])
  .filter((s) => s.p0 && s.name === 'corridor')
  .map((s) => {
    const e = [0, 1, 2].map((j) => (s.p0[j] + s.p1[j]) / 2),
      f = [0, 1, 2].map((j) => s.q0[j] - e[j]),
      l = Math.hypot(...f);
    return { e, f: f.map((v) => v / l) };
  });
function freshDist(p) {
  let d = 1e9;
  for (const { e, f } of wide) {
    const x = p[0] - e[0],
      y = p[1] - e[1],
      z = p[2] - e[2],
      l = Math.hypot(x, y, z) || 1;
    if ((x * f[0] + y * f[1] + z * f[2]) / l > 0.35) d = Math.min(d, l);
  }
  return d;
}
export const stats = {};

const WIDE = {
  shots: { doorway: 60000, clearing: 45000 },
  min: 0.18,
  lod: [
    { size: 0.5, seg: 7, more: 1.2 },
    { size: 0.3, seg: 5, more: 1.1 },
    { size: 0, seg: 4, more: 1.0 },
  ],
  look: { wid: 0.85, gap: 0.75, cover: 0.9, fit: 1.15, lum: 0.92, lift: 0.8, droop: 0.95, vary: 0.7, root: 0.75 },
};
const unit = (v) => {
  const l = Math.hypot(...v) || 1;
  return v.map((x) => x / l);
};
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const GW = 64,
  GH = 36;
const cams = (SHOTS || [])
  .filter((s) => WIDE.shots[s.name])
  .map((s) => {
    const e = [0, 1, 2].map((j) => (s.p0[j] + s.p1[j]) / 2),
      f = unit([0, 1, 2].map((j) => (s.q0[j] + s.q1[j]) / 2 - e[j])),
      r = unit(crs(f, [0, 1, 0]));
    return { name: s.name, e, f, r, u: crs(r, f), ty: 10.125 / s.mm, room: WIDE.shots[s.name] };
  });
const segDist = (p, a, b) => {
  const e = [0, 1, 2].map((j) => b[j] - a[j]),
    q = [0, 1, 2].map((j) => p[j] - a[j]),
    t = Math.min(1, Math.max(0, dt(q, e) / dt(e, e)));
  return Math.hypot(q[0] - e[0] * t, q[1] - e[1] * t, q[2] - e[2] * t);
};

function nearPerch(pts, pad) {
  for (const s of W.SITES || []) {
    if (s.kind !== 'perch') continue;
    const cam = (SHOTS || []).find((c) => c.name === 'perch'),
      eye = cam ? cam.p0 : s.center,
      c = s.center;
    for (const p of pts)
      if (
        Math.hypot(p[0] - c[0], (p[1] - c[1]) * 0.7, p[2] - c[2]) < s.radius + 1.2 + pad ||
        segDist(p, eye, c) < 0.5 + pad ||
        segDist(p, c, [c[0] + 1, c[1] + 0.5, c[2]]) < 0.6 + pad
      )
        return true;
  }
  return false;
}
function pickWide(plans, anchors) {
  const all = [];
  for (const pl of plans) {
    if (pl.regrow) continue;
    const I = pl.J.p.instances;
    if (!pl.G) {
      for (const F of pl.J.fs)
        if (!pl.fresh?.has(F)) all.push({ pl, F, pts: [2, 6, 10, 14].map((k) => F.chain[Math.min(k, F.K)]), sc: 1 });
      continue;
    }
    if (!pl.J.fs.every(canRegrow)) continue;
    const F = pl.J.fs[0];
    for (const e of pl.G) {
      const o = e.i * 16;
      all.push({
        pl,
        F,
        e,
        pts: [2, 6, 10, 14].map((k) => xf(I, o, F.chain[Math.min(k, F.K)])),
        sc: Math.hypot(I[o], I[o + 4], I[o + 8]) || 1,
      });
    }
  }
  const picked = [];
  for (const c of cams) {
    const Z = new Float32Array(GW * GH).fill(1e9),
      seen = [];
    for (const a of all) {
      const cells = [];
      let z = 0;
      for (const p of a.pts) {
        const d = [p[0] - c.e[0], p[1] - c.e[1], p[2] - c.e[2]],
          w = dt(d, c.f);
        if (w < 0.5) continue;
        const x = dt(d, c.r) / w / ((c.ty * 16) / 9),
          y = dt(d, c.u) / w / c.ty;
        if (Math.abs(x) >= 1 || Math.abs(y) >= 1) continue;
        const k = (((y * 0.5 + 0.5) * GH) | 0) * GW + (((x * 0.5 + 0.5) * GW) | 0);
        cells.push([k, w]);
        z += w;
        if (w < Z[k]) Z[k] = w;
      }
      if (cells.length) seen.push({ a, cells, z: z / cells.length });
    }
    for (const s of seen) {
      let vis = 0;
      for (const [k, w] of s.cells) vis += w < Z[k] + 0.8 + 0.1 * w ? 1 : 0.15;
      s.size = (s.a.F.len * s.a.sc) / s.z / c.ty;
      s.merit =
        ((s.size * vis) / 4) *
        (c.name === 'clearing'
          ? 0.25 + 0.75 * Math.min(1, Math.max(0, (s.a.pts[1][1] - 0.8) / 2))
          : 0.6 + 0.4 * Math.min(1, s.a.pts[1][1] / 2));
    }
    seen.sort((a, b) => b.merit - a.merit);
    let room = c.room;
    for (const s of seen) {
      const a = s.a,
        F = a.F;
      if (s.size < WIDE.min || a.taken || !canRegrow(F)) continue;
      if (nearPerch(a.pts, F.maxLen * a.sc)) continue;
      const mid = a.pts[1];
      if (
        anchors.some(
          (q) =>
            Math.abs(q.pos[2] - mid[2]) < F.len &&
            Math.hypot(q.pos[0] - mid[0], q.pos[1] - mid[1], q.pos[2] - mid[2]) < F.len * a.sc * 0.5,
        )
      )
        continue;
      const lod = WIDE.lod.find((l) => s.size >= l.size) || WIDE.lod[WIDE.lod.length - 1];
      const cost = (a.e ? a.pl.J.fs : [F]).reduce((t, f) => t + Math.max(300, wideCost(f, lod)), 0);
      if (cost > room) continue;
      room -= cost;
      a.taken = true;
      a.lod = lod;
      a.shot = c.name;
      picked.push(a);
    }
  }
  return picked;
}

const strHash = (s) => {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
};
const eyes = (SHOTS || []).filter((s) => s.p0).map((s) => [0, 1, 2].map((j) => (s.p0[j] + (s.p1 || s.p0)[j]) / 2));

function viewDist(p) {
  let d = 1e9;
  for (const e of eyes) d = Math.min(d, Math.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2]));
  return W.spaceDist ? Math.min(d, W.spaceDist(p[0], p[1], p[2]) + 1.2) : d;
}
const xf = (M, o, p) =>
  [0, 4, 8].map((r) => M[o + r] * p[0] + M[o + r + 1] * p[1] + M[o + r + 2] * p[2] + M[o + r + 3]);
const usable = (p) => {
  const g = p.geometry;
  return (
    p.mat === 'leaf' &&
    GENS.has(p.gen) &&
    !p.rig &&
    !p.skin &&
    !p.far &&
    !p.material &&
    !p.records &&
    g &&
    !g.skin &&
    g.index &&
    g.normal &&
    g.uv &&
    g.color &&
    g.wind &&
    g.extra &&
    Object.keys(g).length === 7
  );
};

function hasFronds(g) {
  const E = g.extra;
  for (let i = 2; i < E.length; i += 4 * 7) if (KIND[Math.floor(E[i] / 32)]) return true;
  return false;
}

const read = (g) => (segment(g) || []).map((f) => analyse(g, f)).filter((F) => F && !(F.cls === 8 && F.len > 3));

const READ = new Map();
export function ahead(parts) {
  for (const p of parts)
    if (usable(p) && hasFronds(p.geometry))
      READ.set(p.geometry, {
        P: p.geometry.position,
        I: p.geometry.index,
        E: p.geometry.extra,
        C: p.geometry.color,
        W: p.geometry.wind,
        fs: read(p.geometry),
      });
}
export const reads = (name) => GENS.has(name);
function readOf(g) {
  const r = READ.get(g);
  if (!r) return read(g);
  READ.delete(g);
  return r.P === g.position && r.I === g.index && r.E === g.extra && r.C === g.color && r.W === g.wind ? r.fs : read(g);
}

export function prepare(parts, ctx = {}) {
  const t0 = performance.now(),
    seed = (ctx.seed ?? 1) | 0;
  const anchors = parts.flatMap((p) => p.anchors || []).filter((a) => a.pos);
  const sites = (W.SITES || []).filter((s) => s.center && s.radius && s.hero !== false && !s.hidden && s.radius < 2);
  const bySite = (q, r) =>
    sites.some(
      (s) =>
        Math.hypot(s.center[0] - q[0], (s.center[1] - q[1]) * 0.5, s.center[2] - q[2]) <
        (s.kind === 'perch' ? s.radius + r : s.radius * 0.6),
    );
  const jobs = [];
  for (const p of parts) {
    if (!usable(p) || !hasFronds(p.geometry)) continue;
    const fs = readOf(p.geometry);
    if (fs.length) jobs.push({ p, fs, id: (strHash(p.name || '') ^ seed) & 0xffffff });
  }
  READ.clear();
  const ranks = {};
  for (const J of jobs) for (const F of J.fs) (ranks[J.p.gen + F.cls] ||= []).push(F.age);
  for (const k in ranks) ranks[k].sort((a, b) => a - b);
  const rank = (J, F) => {
    const R = ranks[J.p.gen + F.cls];
    let lo = 0,
      hi = R.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (R[m] < F.age) lo = m + 1;
      else hi = m;
    }
    return lo / R.length;
  };
  const stageOf = (r, h) => {
    const x = r * 0.6 + h * 0.4;
    return x < 0.27 ? 0 : x > 0.8 ? 2 : 1;
  };
  const plans = [];
  for (const J of jobs) {
    const I = J.p.instances;
    if (!I) {
      plans.push({ J, v: 0, n: 1 });
      continue;
    }
    const n = I.length / 16,
      mid = J.fs[0].chain[J.fs[0].K >> 1];
    let order = [...Array(n).keys()].map((i) => {
      const w = xf(I, i * 16, mid);
      return {
        i,
        d: viewDist(w),
        calm: J.fs[0].cls === 8 && bySite(J.fs.length > 2 ? xf(I, i * 16, [0, 0, 0]) : w, 1.0),
      };
    });
    const calm = order.filter((e) => e.calm);
    if (calm.length >= 2 && calm.length <= n - 2) {
      plans.push({ J, v: 8, nv: 1, n: calm.length, G: calm, d: calm[0].d, calm: true });
      order = order.filter((e) => !e.calm);
    } else if (calm.length > n - 2) J.calm = true;
    const close = order.filter((e) => e.d < 4).length;
    const m = order.length,
      nv =
        J.fs.length > 2
          ? J.p.gen === 'detail'
            ? m >= 40
              ? 2
              : 1
            : m >= 60
              ? 4
              : m >= 16
                ? 3
                : m >= 6
                  ? 2
                  : 1
          : m >= 60 && J.fs[0].cls === 8
            ? 4
            : m >= 30 || (close >= 6 && m >= 12)
              ? 3
              : m >= 8 || close >= 4
                ? 2
                : 1;
    const groups = Array.from({ length: nv }, () => []);
    order.forEach((e, i) => groups[i % nv].push(e));
    groups.forEach((G, v) => {
      G.sort((a, b) => a.d - b.d);
      plans.push({ J, v, nv, n: G.length, G, d: G[0].d, calm: !!J.calm });
    });
  }
  {
    const fc = [];
    for (const pl of plans) {
      if (!pl.G) {
        for (const F of pl.J.fs)
          if (canRegrow(F)) {
            const d = Math.min(freshDist(F.chain[6]), freshDist(F.chain[10]));
            if (d < 5) fc.push({ d, c: regrowCost(F), take: () => (pl.fresh ||= new Set()).add(F) });
          }
        continue;
      }
      if (!pl.J.fs.every(canRegrow)) continue;
      const F = pl.J.fs[0],
        near = pl.G.filter((e) => {
          e.fd = Math.min(
            freshDist(xf(pl.J.p.instances, e.i * 16, F.chain[6])),
            freshDist(xf(pl.J.p.instances, e.i * 16, F.chain[10])),
          );
          return e.fd < 5;
        });
      for (const e of near)
        fc.push({ d: e.fd, c: pl.J.fs.reduce((a, f) => a + regrowCost(f), 0), take: () => (pl.freshG ||= []).push(e) });
    }
    fc.sort((a, b) => a.d - b.d);
    let room = FRESH;
    for (const c of fc)
      if (c.c <= room) {
        room -= c.c;
        c.take();
      }
    for (const pl of [...plans])
      if (pl.freshG) {
        const G = pl.freshG;
        if (G.length === pl.n) pl.regrow = true;
        else {
          plans.push({ ...pl, v: pl.v + 12, G, n: G.length, regrow: true });
          pl.G = pl.G.filter((e) => !G.includes(e));
          pl.n = pl.G.length;
        }
      }
  }
  const out = new Map(),
    keep = new Map(),
    sums = {};
  let added = 0,
    removed = 0,
    fronds = 0,
    extraParts = 0;
  const POSE = [
    [-0.8, 0.6, 0.8, 0.9],
    [0.8, -0.6, 0.3, 0.2],
    [0.2, -0.9, -0.9, 0.6],
    [-0.2, 0.9, 0.0, 0.35],
  ];
  for (const pl of plans) {
    const { J } = pl;
    pl.key = J.p.gen + J.fs[0].kind;
    const S = (sums[pl.key] ||= [0, 0, 0, 0, 0, 0]);
    pl.o = J.fs.map((F, fi) => {
      const v = pl.v % 4,
        sd = Math.floor(hash(J.id, fi, v + 1) * 1e8);
      let r = rank(J, F),
        pose = null,
        roll = null,
        size = null,
        form = null;
      if (J.fs.length > 2 && F.kind === 'fern')
        [pose, roll, size, form] = POSE[(fi + v + J.id) % 4].map((x, c) =>
          c === 3 ? x * 0.8 + hash(sd, c, 77) * 0.2 : x * 0.8 + (hash(sd, c, 77) - 0.5) * 0.4,
        );
      if (pl.nv > 1 && J.fs.length <= 2) {
        [pose, roll, size, form] = POSE[(v + J.id) % 4];
        r = Math.min(1, Math.max(0, r + (v - (pl.nv - 1) / 2) * 0.3));
      }
      const stage = stageOf(r, hash(sd, 3, 3));
      for (let k = 0; k < 3; k++) {
        S[k] += F.col[k] * pl.n;
        S[k + 3] += F.col[k] * pl.n * TONE[stage][k];
      }
      return { seed: sd, stage, pose, roll, size, form };
    });
  }
  const wideN = {};
  const byJ = new Map();
  for (const a of pickWide(plans, anchors)) {
    wideN[a.shot] = (wideN[a.shot] || 0) + 1;
    if (!a.e) {
      (a.pl.wide ||= new Map()).set(a.F, a.lod);
      continue;
    }
    let q = byJ.get(a.pl.J);
    if (!q) {
      q = { ...a.pl, v: 20, G: [], n: 0, lod: a.lod };
      byJ.set(a.pl.J, q);
      plans.push(q);
    }
    q.sum = (q.sum || 0) + WIDE.lod.indexOf(a.lod);
    q.lod = WIDE.lod[Math.round(q.sum / (q.n + 1))];
    q.G.push(a.e);
    q.n++;
    a.pl.G = a.pl.G.filter((e) => e !== a.e);
    a.pl.n = a.pl.G.length;
  }
  for (const pl of plans) {
    if (pl.G && !pl.n) continue;
    const { J } = pl,
      p = J.p,
      S = sums[pl.key];
    if (!pl.regrow && !pl.fresh && !pl.wide && !pl.lod) {
      if (pl.G) {
        const q = { ...p, instances: new Float32Array(pl.n * 16) };
        pl.G.forEach((e, i) => q.instances.set(p.instances.subarray(e.i * 16, e.i * 16 + 16), i * 16));
        (keep.get(p) || keep.set(p, []).get(p)).push(q);
      }
      continue;
    }
    const M = new Buf(p.geometry);
    M.k = [0, 1, 2].map((i) => (S[i + 3] > 0 ? S[i] / S[i + 3] : 1));
    let up = [0, 1, 0],
      scale = 1,
      blocked = null;
    if (pl.G) {
      const o = pl.G[0].i * 16,
        I = p.instances;
      scale = Math.hypot(I[o], I[o + 4], I[o + 8]) || 1;
      up = [I[o + 4], I[o + 5], I[o + 6]];
      const l = Math.hypot(...up) || 1;
      up = up.map((v) => v / l);
    } else blocked = W.blocked ? (q) => W.blocked(q[0], q[1], q[2], 0.05) : null;
    J.fs.forEach((F, fi) => {
      const wl = pl.lod || pl.wide?.get(F);
      if (wl) {
        const res = reshape(M, F, { seed: pl.o[fi].seed, up, wide: { ...WIDE.look, ...wl } });
        added += res.added * pl.n;
        removed += res.removed * pl.n;
        fronds += pl.n;
        return;
      }
      let gain = 1,
        floor,
        calm = !!pl.calm;
      const mid = F.chain[F.K >> 1];
      if (!pl.G) {
        floor = W.groundH ? W.groundH(mid[0], mid[2]) + 0.04 : -1e9;
        if (
          anchors.some(
            (a) =>
              Math.abs(a.pos[2] - mid[2]) < F.len * 0.35 &&
              Math.hypot(a.pos[0] - mid[0], a.pos[1] - mid[1], a.pos[2] - mid[2]) < F.len * 0.35,
          )
        )
          gain = 0.15;
        calm = bySite(mid, 1.0);
      } else floor = J.fs.length > 2 && F.chain[F.K][1] > F.chain[0][1] - 0.02 ? F.chain[0][1] + 0.02 : -1e9;
      const deep = (F.cls === 9 ? 0.45 : p.gen === 'detail' ? 0.85 : 1) * (calm ? 0.7 : 1);
      if (!(gain === 1 && !calm && (pl.G ? !!pl.regrow : !!pl.fresh?.has(F)))) return;
      const res = reshape(M, F, {
        ...pl.o[fi],
        up,
        floor,
        blocked,
        gain,
        calm,
        deep,
        reach:
          (F.cls === 8
            ? Math.min(0.4, F.len * scale * 0.45)
            : F.kind === 'palm'
              ? Math.min(0.45, F.len * scale * 0.28)
              : Math.min(0.28, F.len * scale * 0.2)) / scale,
      });
      added += res.added * pl.n;
      removed += res.removed * pl.n;
      fronds += pl.n;
    });
    const q = { ...p, geometry: M.build() };
    if (pl.G) {
      q.instances = new Float32Array(pl.n * 16);
      pl.G.forEach((e, i) => {
        q.instances.set(p.instances.subarray(e.i * 16, e.i * 16 + 16), i * 16);
        if (pl.regrow && J.fs[0].kind === 'palm' && J.fs.length === 1) {
          const F = J.fs[0],
            w = xf(q.instances, i * 16, F.chain[F.K >> 1]);
          if (!bySite(w, 2) && !(W.sightlineDist && W.sightlineDist(w[0], w[1], w[2]) < 1))
            lean(q.instances, i * 16, J.id + e.i * 7919, F, 0.4);
        }
      });
      if (pl.v) {
        q.name = `${p.name}-f${pl.v}`;
        delete q.perf;
        delete q.anchors;
        extraParts++;
      }
    }
    if (!out.has(p)) out.set(p, []);
    out.get(p).push(q);
  }
  Object.assign(stats, { ms: Math.round(performance.now() - t0), fronds, added, removed, extraParts, wide: wideN });
  if (ctx.engine) ctx.engine.frondStats = { ...stats };
  for (const [p, K] of keep) {
    if (!out.has(p)) continue;
    const n = K.reduce((a, q) => a + q.instances.length, 0),
      I = new Float32Array(n);
    let o = 0;
    for (const q of K) {
      I.set(q.instances, o);
      o += q.instances.length;
    }
    const R = out.get(p);
    R.forEach((q, i) => {
      q.name = `${p.name}-f${i + 1}`;
      delete q.perf;
      delete q.anchors;
    });
    R.unshift({ ...p, instances: I });
  }
  return parts.flatMap((p) => out.get(p) || [p]);
}

function lean(I, o, h, F, g = 0) {
  const B = xf(I, o, F.chain[0]),
    T = xf(I, o, F.chain[F.K]);
  let d = [T[0] - B[0], T[1] - B[1], T[2] - B[2]];
  const l = Math.hypot(...d) || 1;
  d = d.map((v) => v / l);
  const hl = Math.hypot(d[0], d[2]);
  if (hl < 0.2) return;
  const turn = (ax, an) => {
    const c = Math.cos(an),
      s = Math.sin(an),
      t = 1 - c,
      [x, y, z] = ax;
    const R = [
      t * x * x + c,
      t * x * y - s * z,
      t * x * z + s * y,
      t * x * y + s * z,
      t * y * y + c,
      t * y * z - s * x,
      t * x * z - s * y,
      t * y * z + s * x,
      t * z * z + c,
    ];
    for (let k = 0; k < 4; k++) {
      const off = k === 3 ? B : [0, 0, 0],
        v = [I[o + k] - off[0], I[o + 4 + k] - off[1], I[o + 8 + k] - off[2]];
      for (let r = 0; r < 3; r++)
        I[o + r * 4 + k] = off[r] + R[r * 3] * v[0] + R[r * 3 + 1] * v[1] + R[r * 3 + 2] * v[2];
    }
  };
  if (g) {
    turn(d, (hash(h, 3, 5) - 0.5) * 0.5 * g);
    turn([-d[2] / hl, 0, d[0] / hl], (hash(h, 4, 5) - 0.5) * 0.25 * g);
    return;
  }
  turn(d, (hash(h, 3, 5) - 0.5) * 0.5);
  turn([-d[2] / hl, 0, d[0] / hl], (hash(h, 4, 5) - 0.5) * 0.22 + (0.4 - d[1]) * 0.1);
}

export default { prepare, genAhead: ahead, genReads: reads };
