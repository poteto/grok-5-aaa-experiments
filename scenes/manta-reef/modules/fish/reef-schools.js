import { worldOf, proj, blur, maxF } from '../wall-life/world.js';
import { BHZ, CH, buildSchool } from '../wall-life/school.js';
import { keepOff } from '../wall-life/room.js';
import { plan, PLAN } from '../wall-life/plan.js';
import { LATER, bringNear } from '../wall-life/later.js';
import { GATHER, gatherSchools } from '../wall-life/gather.js';

export const SCHOOLS = {
  density: 1.0,
  size: 1.0,
  gather: 0.88,
  halo: 1.0,
  aside: 3.5,
  look: {
    spread: 0.32,
    edge: 0.12,
    drift: 0.2,
    give: 1.15,
    core: 0.1,
    even: 0.5,
    grow: [1.4, 1.3, 1.35],
    river: [1.15, 1.3, 1.3],
    open: 1.5,
  },
  dense: {
    sep: 0.55,
    ext: [2.6, 1.0, 1.3],
    n: 480,
    lobes: 5,
    spare: 1.5,
    turns: [-0.14, -0.08, 0.08, 0.14],
    warp: 0.45,
    band: [-0.55, 0.25],
    range: [11, 17],
    want: 13.5,
  },
  second: { ext: [2.1, 0.95, 1.2], n: 360 },
  every: 3.0,
  most: 6,
  budget: 2800,
  near: {
    most: 4,
    want: 1100,
    range: [10, 14],
    aim: 12,
    lens: 9.5,
    L: 0.32,
    keep: 0.5,
    least: -40,
    link: 30,
    room: 1.15,
  },
  group: { ...GATHER },
};

function stretches(shots, T) {
  const out = [];
  for (const s of shots && shots.length ? shots : [{ id: 'all', start: 0, end: T }]) {
    const len = s.end - s.start,
      m = len > 15 ? Math.round(len / 9) : 1;
    for (let i = 0; i < m; i++)
      out.push({
        id: m > 1 ? s.id + '.' + i : s.id,
        start: s.start + (len * i) / m,
        end: s.start + (len * (i + 1)) / m,
      });
  }
  return out;
}

export function bigSchools(ctx, W, K, claimed) {
  const S = { ...SCHOOLS, ...(K.schools || {}) };
  const cut = W.cut;
  const V = worldOf(
    ctx,
    {
      duration: W.T,
      shots: stretches(cut.shots, W.T),
      camera: (t) => cut.camera(t),
      bodies: (t) => cut.bodies(t),
      timeline: cut.timeline,
    },
    W.C,
  );
  V.claimed.push(...claimed);
  V.halo = S.halo;
  const k = S.size * K.size,
    sz = (o) => ({ ...o, L: o.L * k, far: 1 }),
    ga = (o) => ({ ...o, ext: o.ext.map((e) => e * S.gather), sep: (o.sep ?? 0.68) * S.gather });
  const dense = ga({ ...sz(LATER.dense), ...S.dense });
  const res = plan(V, {
    density: S.density,
    schools: PLAN.schools.map((o) => ({
      ...ga(sz(o)),
      n: Math.round(o.n * (o.later ? 1 : 1.15)),
      band: [o.band[0], Math.min(o.band[1], 0.3)],
    })),
    river: PLAN.river && { ...sz(PLAN.river), n: 760, ext: [9, 0.9, 1.2], sep: 0.7 },
    clouds: 0,
    later: {
      dense,
      second: ga({ ...LATER.second, ...S.second, sep: S.dense.sep }),
      clouds: 0,
      every: S.every,
      most: S.most,
      budget: S.budget,
      least: -10,
    },
    look: S.look,
  });
  const groups = res.groups.filter((g) => !g.cloud);
  if (S.aside) for (const g of groups) easeAside(V, g, S.aside);
  const out = { groups, info: res.info, world: V, moved: [] };
  out.nearer = (guard, opt = S.near) => {
    if (!opt || !opt.most) return out.moved;
    const list = out.groups.filter((g) => g.spec).map((g) => ({ ...g.spec, n: g.n }));
    for (const J of bringNear(V, list, dense, opt)) {
      if (!J.moved) continue;
      const at = out.groups.findIndex((e) => e.id === J.id);
      let g = null,
        spare = guard ? 1.12 : 1;
      for (let go = 0; go < 3; go++) {
        g = buildSchool(V, {
          ...J,
          ...S.look,
          n: Math.ceil(J.n * spare),
          ext: J.ext.map((e) => e * Math.cbrt(spare) * (opt.room || 1)),
        });
        const off = keepOff(V, (t, f) => {
          const q = Math.min(g.K - 1, Math.round(t * BHZ));
          for (let e = 0; e < g.n; e += 6) {
            const a = (e * g.K + q) * CH;
            f(g.D[a], g.D[a + 1], g.D[a + 2], g.L[e]);
          }
        });
        if (off) {
          const s = [0, 0, 0];
          for (let q = 0; q < g.K; q++) {
            off(q / BHZ, s);
            for (let e = 0; e < g.n; e++) {
              const a = (e * g.K + q) * CH;
              g.D[a] += s[0];
              g.D[a + 1] += s[1];
              g.D[a + 2] += s[2];
            }
          }
        }
        if (S.aside) easeAside(V, g, S.aside);
        if (guard) guard(g);
        if (g.n >= J.n) break;
        spare *= Math.min(1.6, (1.08 * J.n) / Math.max(1, g.n));
      }
      if (g.n < J.n) continue;
      const step = g.K * CH;
      for (let e = 0; e < J.n; e++) {
        const i = Math.floor(((e + 0.5) * g.n) / J.n);
        if (i === e) continue;
        g.D.copyWithin(e * step, i * step, (i + 1) * step);
        for (const f of ['form', 'seed', 'shade', 'hz', 'L']) g[f][e] = g[f][i];
      }
      g.n = J.n;
      for (const f of ['form', 'seed', 'shade', 'hz', 'L']) g[f] = g[f].subarray(0, J.n);
      out.groups[at] = g;
      out.moved.push({ id: J.id, n: J.n, dropped: g.dropped || 0, ...J.info });
    }
    return out.moved;
  };
  const lay = out.nearer,
    F = ['form', 'seed', 'shade', 'hz', 'L'];
  out.grouped = [];
  out.nearer = (guard, opt = S.near) => {
    lay(guard, opt);
    if (!S.group || !S.group.on) return out.moved;
    const was = out.groups.map((g) => ({ D: g.D.slice(), at: g.at }));
    out.grouped = gatherSchools(V, out.groups, S.group);
    if (guard)
      out.groups.forEach((g, i) => {
        const now = g.D.slice(),
          old = was[i].D,
          L0 = g.L.slice(),
          step = g.K * CH,
          end = g.n * step;
        const note = (o) => {
          for (const e of out.grouped) if (e.id === g.id || e.id.startsWith(g.id + '.')) Object.assign(e, o);
        };
        const probe = () => {
          const q = { ...g, D: g.D.slice(0, end) };
          for (const k of F) q[k] = g[k].slice();
          q.seed = Float64Array.from({ length: g.n }, (_, e) => e);
          guard(q);
          return q;
        };
        for (let f = 1; f > 0.2; f *= 0.5) {
          g.L.set(L0);
          if (f < 1) for (let j = 0; j < end; j++) g.D[j] = old[j] + (now[j] - old[j]) * f;
          const q = probe();
          if (q.n < g.n * 0.94) continue;
          const ok = new Uint8Array(g.n);
          for (let e = 0; e < q.n; e++) {
            ok[q.seed[e]] = 1;
            g.L[q.seed[e]] = q.L[e];
          }
          if (q.n < g.n) {
            for (let e = 0; e < g.n; e++) {
              if (ok[e]) continue;
              let d = 1;
              while (!ok[e + d] && !ok[e - d]) d++;
              const n = ok[e + d] ? e + d : e - d,
                m = (g.K >> 1) * CH;
              const o = [0, 1, 2].map((c) => old[e * step + m + c] - old[n * step + m + c]),
                l = Math.hypot(...o) || 1,
                k = Math.min(0.5, 0.25 / l);
              for (let j = 0; j < step; j++) g.D[e * step + j] = g.D[n * step + j] + (j % CH < 3 ? o[j % CH] * k : 0);
              g.L[e] = Math.min(g.L[e], g.L[n]);
            }
            if (probe().n < g.n) continue;
          }
          if (f < 1) g.at = was[i].at;
          note({ share: f, swapped: g.n - q.n });
          return;
        }
        g.D.set(old);
        g.L.set(L0);
        g.at = was[i].at;
        note({ share: 0 });
      });
    return out.moved;
  };
  return out;
}

export function easeAside(V, g, most = 3.5) {
  if (g.n > 600 || !g.n) return 0;
  const F = 4,
    M = Math.ceil(V.T * F) + 1,
    O = [0, 1, 2].map(() => new Float64Array(M)),
    C = [],
    q = [0, 0, 0];
  for (let m = 0; m < M; m++) {
    const k = Math.min(g.K - 1, m * 2);
    let x = 0,
      y = 0,
      z = 0,
      c = 0;
    for (let i = 0; i < g.n; i += 10) {
      const a = (i * g.K + k) * CH;
      x += g.D[a];
      y += g.D[a + 1];
      z += g.D[a + 2];
      c++;
    }
    C.push([x / c, y / c, z / c]);
  }
  let any = false,
    side = 0,
    shot = -1;
  for (let m = 0; m < M; m++) {
    const v = V.view(m / F),
      L = v.m.find((e) => !e.b),
      p = C[m];
    if (v.shot !== shot) {
      shot = v.shot;
      side = 0;
    }
    if (!L) continue;
    proj(v, p[0], p[1], p[2], q);
    if (q[2] < 4 || q[2] > L.z + 30) continue;
    const sc = q[2] * v.ty,
      rx = 1.8 / sc,
      ry = 0.9 / sc;
    const hx = L.rx * 0.85 + 0.1 + rx * 0.8,
      hy = Math.min(L.ry, 0.5) * 0.8 + (q[1] < L.y ? 0.28 : 0.1) + ry * 0.8;
    const dx = (q[0] - L.x) / hx,
      dy = (q[1] - L.y) / hy,
      d = Math.hypot(dx, dy);
    if (d >= 1) {
      side = 0;
      continue;
    }
    if (!side) side = Math.abs(dx) > 0.15 ? Math.sign(dx) : L.x > 0 ? -1 : 1;
    const needX = (Math.sqrt(Math.max(0, 1 - dy * dy)) * hx - side * (q[0] - L.x)) * sc;
    const needY = q[1] < L.y ? (Math.sqrt(Math.max(0, 1 - dx * dx)) * hy + (q[1] - L.y)) * sc : 1e9;
    any = true;
    if (needY < needX * 0.7) O[1][m] = -Math.min(most * 0.6, needY);
    else {
      const e = Math.min(most, Math.max(0, needX)) * side;
      O[0][m] = v.r[0] * e;
      O[2][m] = v.r[2] * e;
    }
  }
  if (!any) return 0;
  const mag = Float64Array.from(O[0], (_, m) => Math.hypot(O[0][m], O[1][m], O[2][m])),
    pick = new Int32Array(M);
  for (let m = 0; m < M; m++) {
    let b = m;
    for (let j = Math.max(0, m - 7); j <= Math.min(M - 1, m + 7); j++) if (mag[j] > mag[b]) b = j;
    pick[m] = b;
  }
  let S = O.map((A) =>
    blur(
      Float64Array.from(pick, (j) => A[j]),
      7,
      2,
    ),
  );
  const ok = Float64Array.from(C, (p, m) => {
    const x = p[0] + S[0][m],
      y = p[1] + S[1][m],
      z = p[2] + S[2][m];
    return V.rock(x, y, z) < 1.2 || y < V.top(x, z) + 1.2 ? 1 : 0;
  });
  if (ok.some((e) => e)) {
    const hold = blur(maxF(ok, 6), 6, 2);
    S = S.map((A) => A.map((e, m) => e * (1 - hold[m])));
  }
  for (let k = 0; k < g.K; k++) {
    const f = Math.min(M - 1.001, (k / BHZ) * F),
      i = f | 0,
      u = f - i;
    const ox = S[0][i] + (S[0][i + 1] - S[0][i]) * u,
      oy = S[1][i] + (S[1][i + 1] - S[1][i]) * u,
      oz = S[2][i] + (S[2][i + 1] - S[2][i]) * u;
    if (!ox && !oy && !oz) continue;
    for (let j = 0; j < g.n; j++) {
      const a = (j * g.K + k) * CH;
      g.D[a] += ox;
      g.D[a + 1] += oy;
      g.D[a + 2] += oz;
    }
  }
  const at = g.at;
  g.at = (t) => {
    const p = at(t),
      m = Math.min(M - 1, Math.max(0, Math.round(t * F)));
    return [p[0] + S[0][m], p[1] + S[1][m], p[2] + S[2][m]];
  };
  return Math.max(...mag);
}
