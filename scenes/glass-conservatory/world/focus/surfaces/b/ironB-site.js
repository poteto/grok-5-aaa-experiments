import * as W from '../../../layout.js';
import { X, sub, cross, norm } from '../../../gen/kit.js';
import * as G from '../../../gen/arch-iron-geo.js';
import * as Plan from '../../../gen/arch-frame-plan.js';
import { ellipse, bend, rail } from '../../../gen/arch-frame-parts.js';
import { D, frame } from '../../../gen/arch-geo.js';
import { fsec, vbar, hbar, tieRod } from '../../../gen/arch-iron-parts.js';
import { fresh, pat, Cutter, Out, Survey, ownWear, barWear, clearPats } from './ironB-kit.js';
import * as P from './ironB-pats.js';
const { PI, TAU, boxS, section, sweepS, beamS, spinAt, cb, ring, arc, onF } = G;
const mix = (a, b, t) => a + (b - a) * t;
const replay = (fn) => {
  const m = fresh(1024);
  fn(m);
  return m;
};
function spans(E, angs, f) {
  for (let k = 0; k < angs.length; k++) {
    const a = angs[k],
      b = angs[(k + 1) % angs.length] + (k === angs.length - 1 ? TAU : 0);
    f(E.sAt(a), E.sAt(b), k);
  }
}

function balustrade(C, O, R) {
  const h = 0.95,
    y = R.y;
  const post = replay((q) =>
    spinAt(
      q,
      [0, 0, 0],
      [
        [0.036, 0],
        [0.036, 0.12],
        [0.024, 0.15],
        [0.022, h - 0.1],
        [0.032, h - 0.06],
        [0.032, h + 0.03],
        [0.016, h + 0.06],
        [0.04, h + 0.11],
        [0.04, h + 0.14],
        [0, h + 0.18],
      ],
      8,
    ),
  );
  {
    const E = ellipse(R.cx, R.cz, R.ai, R.bi);
    spans(E, R.up, (s0, s1) => {
      const per = Math.max(2, Math.round((s1 - s0) / 1.1)),
        Wd = (s1 - s0) / per,
        Wq = Math.round(Wd * 20) / 20;
      const old = pat('old' + Wq, (q) => rail(q, Wq, h));
      for (let i = 0; i < per; i++) {
        const s = s0 + i * Wd,
          p = E.p(s, y);
        const A = replay((m) => bend(m, old, E, s, y, Wd / Wq)),
          a = C.cut(A);
        if (a < 0) continue;
        const m = O.begin('rail', { own: ownWear(C.g, a, A.n), pad: 0.6 });
        bend(m, P.panel(Wq), E, s, y, Wd / Wq);
        const B = replay((m2) => m2.put(post, X.translate(p[0], y, p[2])));
        if (C.cut(B) >= 0) m.put(P.newel(h), X.translate(p[0], y, p[2]));
      }
    });
  }
}

function canopy(C, O, R) {
  const k0 = 0.22,
    ph = (u) => (u * (1 - k0) * PI) / 2,
    hN = Math.sin(ph(1));
  const Dp = (t, u, dy = 0) => {
    const f = Math.cos(ph(u));
    return [R.cx + R.a * f * Math.cos(t), R.yU + (R.dome * Math.sin(ph(u))) / hN + dy, R.cz + R.b * f * Math.sin(t)];
  };
  const NS = 12,
    B = R.up;
  let own = null;
  for (const t of B) {
    const side = norm([-R.a * Math.sin(t), 0, R.b * Math.cos(t)]),
      Oo = [],
      I = [];
    for (let j = 0; j <= NS; j++) {
      const u = j / NS;
      Oo.push(Dp(t, u));
      I.push(Dp(t, u, -mix(0.24, 0.1, u)));
    }
    const sd = cross(side, sub(Oo[3], Oo[2]))[1] > 0 ? side : side.map((v) => -v);
    const A = replay((m) => {
      sweepS(m, Oo, boxS(0.08, 0.05), sd);
      sweepS(m, I, boxS(0.05, 0.035), sd);
      for (let j = 0; j < NS; j++) beamS(m, j % 2 ? I[j] : Oo[j], j % 2 ? Oo[j + 1] : I[j + 1], boxS(0.022, 0.028), sd);
    });
    const a = C.cut(A);
    if (a < 0) continue;
    own = ownWear(C.g, a, A.n);
    const m = O.begin('dome', { own, pad: 0.5 });
    const N2 = 14,
      dep = (u) => mix(0.36, 0.13, Math.pow(u, 0.8)),
      o2 = [],
      i2 = [];
    for (let j = 0; j <= N2; j++) {
      const u = j / N2;
      o2.push(Dp(t, u));
      i2.push(Dp(t, u, -dep(u)));
    }
    sweepS(
      m,
      o2,
      section(
        [
          [0.045, 0.02],
          [-0.045, 0.02],
          [-0.045, -0.02],
          [0, -0.05],
          [0.045, -0.02],
        ],
        -0.2,
      ),
      sd,
    );
    sweepS(
      m,
      i2,
      section(
        [
          [0.035, 0.015],
          [0, 0.03],
          [-0.035, 0.015],
          [-0.03, -0.015],
          [0, -0.03],
          [0.03, -0.015],
        ],
        -0.2,
      ),
      sd,
    );
    const p0 = Oo[0],
      p1 = Oo[NS],
      ax = norm([p1[0] - p0[0], 0, p1[2] - p0[2]]),
      to2 = (p) => [(p[0] - p0[0]) * ax[0] + (p[2] - p0[2]) * ax[2], p[1] - p0[1]];
    const H = fresh(2048);
    P.ribWeb(
      H,
      o2.map((p) => {
        const q = to2(p);
        return [q[0], q[1] - 0.02];
      }),
      i2.map(to2),
    );
    m.put(H, X.basis(ax, [0, 1, 0], [-ax[2], 0, ax[0]], p0));
  }
  if (own === null) return;
  const ye = Dp(0, 1)[1];
  const A = replay((m) =>
    spinAt(
      m,
      [R.cx, ye - 0.05, R.cz],
      [
        [0, -1.1],
        [0.03, -0.95],
        [0.08, -0.82],
        [0.035, -0.7],
        [0.018, -0.6],
        [0.018, 0],
      ],
      10,
    ),
  );
  if (C.cut(A) >= 0) O.begin('dome', { own, pad: 1 }).put(P.pendant(), X.translate(R.cx, ye - 0.05, R.cz));
  for (const zr of [-6, 3]) {
    const xe = R.a * Math.sqrt(1 - ((zr - R.cz) / R.b) ** 2);
    for (const s of [-1, 1]) {
      const x = R.cx + s * xe,
        top = W.mainRoof(x) - 0.45;
      const Bq = replay((m) => beamS(m, [x, R.yU, zr], [x, top, zr], boxS(0.03, 0.03), [1, 0, 0]));
      if (C.cut(Bq) >= 0)
        tieRod(O.begin('ties', { own, pad: 0.5 }), [x, R.yU + 0.08, zr], [x, top - 0.08, zr], {
          k: 1.5,
          r: 0.02,
          N: [0, 0, 1],
          at: 0.4,
        });
    }
  }
}

function bay(C, F, a, e, y0, heads, wall = null, eyes = false) {
  const L = W.L,
    SILL = 0.82,
    GB = +(L.eave - 0.4).toFixed(2),
    GT = +(L.eave - 0.04).toFixed(2);
  const ROWS = [SILL, 1.7, 2.6, 3.5, 4.3, 4.7, 5.25, GB],
    UPROWS = [GT, 7.0, 7.8, 8.6, 9.4, 10.2, 11.6],
    BIG = new Set([2.6, 4.3, 4.7, GB, GT, 7.8]);
  const top = wall ? () => GT : (x) => W.mainRoof(x) - 0.02,
    fine = fsec(0.032, 0.045, 0.01),
    mid = fsec(0.055, 0.07, 0.02),
    bigS = fsec(0.075, 0.09, 0.025);
  const Wd = e - a,
    n = Math.max(2, 2 * Math.round(Wd / 0.76)),
    w = Wd / n,
    wq = Math.round((w / 2) * 200) / 200;
  const rows = [y0, ...[...ROWS, ...(wall ? [] : [GB, ...UPROWS])].filter((r) => r > y0 + 0.3)];
  const head = pat('ohead' + wq, (q) => cb(q, arc(0, 0, wq, 0, PI, 8), 0.026, 0.032));
  const er = Math.min(0.19, Math.round((w / 2 - 0.01) * 100) / 100),
    eye = pat('oeye' + er, (q) => ring(q, 0, 0, er, 0.026, 0.034, 12));
  const B = {
    a,
    e,
    Wd,
    n,
    w,
    rows,
    er,
    top,
    eyes: [],
    clear(O, lo, hi, tag) {
      const bars = [];
      for (let i = 1; i < n; i++) {
        const x = a + i * w,
          sec = i === n / 2 ? mid : fine,
          yb = wall?.open && i !== n / 2 ? 2.6 : y0,
          A = replay((m) => vbar(m, F, x, yb, top(x), sec)),
          k = C.gap(A, lo, hi);
        if (k >= 0) bars.push(barWear(C.g, k, A.n, (lo + hi) / 2));
      }
      if (!bars.length) return null;
      const p0 = F.p(a, lo, -0.1),
        p1 = F.p(e, hi, 0.3),
        box = [0, 1, 2].map((c) => Math.min(p0[c], p1[c])).concat([0, 1, 2].map((c) => Math.max(p0[c], p1[c])));
      const m = O.begin(tag, { box, pad: 0.3, own: bars[0] });
      for (let j = 0; j < rows.length - 1; j++) {
        const r0 = rows[j],
          r1 = rows[j + 1];
        if (j && r0 > lo + 0.01 && r0 < hi - 0.01) {
          let p = a,
            q = e;
          while (p < q && top(p) < r0) p += 0.02;
          while (q > p && top(q) < r0) q -= 0.02;
          C.cut(
            replay((M) =>
              r0 === GT
                ? hbar(M, F, a, e, GT, bigS)
                : hbar(M, F, p, q, r0, BIG.has(r0) ? bigS : fsec(0.038, 0.05, 0.012), 0, 0, false),
            ),
          );
        }
        if (Math.abs(r1 - r0 - 0.4) < 0.05 && r0 >= lo - 0.01 && r1 <= hi + 0.01)
          for (let i = 0; i < n; i++) C.cut(replay((M) => M.put(eye, onF(F, a + (i + 0.5) * w, (r0 + r1) / 2, 0.012))));
        if (heads.includes(r1) && r1 > lo + 0.01 && r0 < hi - 0.01)
          for (let i = 0; i < n; i++)
            if (top(a + i * w) >= r1 && top(a + (i + 1) * w) >= r1)
              C.cut(replay((M) => M.put(head, onF(F, a + (i + 0.5) * w, r1 - w / 2 - 0.03, 0.012))));
      }
      for (const y of [lo, hi])
        if (y > y0 + 0.05 && !rows.some((r) => Math.abs(r - y) < 0.01)) hbar(m, F, a, e, y, bigS, 0, 0, false);
      return m;
    },
  };
  if (eyes)
    for (let j = 0; j < rows.length - 1; j++) {
      const lo = rows[j],
        hi = rows[j + 1];
      if (Math.abs(hi - lo - 0.4) > 0.05 || lo > 5) continue;
      for (let i = 0; i < n; i++) {
        const xf = onF(F, a + (i + 0.5) * w, (lo + hi) / 2, 0.012),
          A = replay((q) => q.put(eye, xf)),
          k = C.find(A);
        if (k >= 0) B.eyes.push({ xf, i, lo });
      }
    }
  return B;
}

function gables(C, O, o, O2) {
  const put = (m, Q, xf) => {
    m.put(Q, xf);
    if (Q.fine) {
      if (O2) O2.begin('fine', O.cur.site).put(Q.fine, xf);
      else m.put(Q.fine, xf);
    }
  };
  const L = W.L;
  if (!D || D.doorX == null || !L) return;
  const r3 = (v) => +v.toFixed(3);
  if (o.door !== 0) {
    const S = frame([0, 0, L.z1], [1, 0, 0], [0, 0, -1]),
      pa = D.doorX - D.doorHW - 0.05,
      pb = D.doorX + D.doorHW + 0.05;
    const xs = [L.x0 + 0.1, -2.6, pa, pb, 3.85, L.x1 - 0.1];
    for (let b = 0; b < xs.length - 1; b++) {
      const door = b === 2,
        y0 = door ? D.doorTop + 0.05 : 0.82,
        B = bay(C, S, xs[b], xs[b + 1], y0, [3.5, 7.8], null, o.foils !== 0);
      if (door) {
        const m = B.clear(O, y0, 4.3, 'door');
        if (m) {
          const R = r3(B.Wd / 2 - 0.07),
            base = y0 + 0.06,
            spring = 4.3 - 0.04 - R;
          put(m, P.overdoor(R, R), onF(S, B.a + B.Wd / 2, spring, 0.03));
          cb2(m, S, B.a + B.Wd / 2, base, R, spring - base, 6);
        }
      }
      if (o.foils !== 0 && B.eyes.length) {
        const m = O.begin('frieze', { pad: 0.5 });
        for (const E of B.eyes) if (door || E.i % 2 === 0) m.put(P.foil(B.er - 0.005), E.xf);
      }
    }
  }
  if (o.wall !== 0 && D.ribs) {
    const E = frame([L.x1, 0, 0], [0, 0, 1], [-1, 0, 0]);
    for (let b = 0; b < D.ribs.length - 1; b++) {
      const a = D.ribs[b],
        B = bay(C, E, a, D.ribs[b + 1], 0.82, [3.5], { open: [-3, 3, 6].includes(a) });
      const lo = 3.5,
        hi = 4.7,
        m = B.clear(O, lo, hi, 'wall');
      if (m) put(m, P.wallFan(r3(B.Wd / 2 - 0.08), r3(hi - lo - 0.08)), onF(E, a + B.Wd / 2, lo + 0.03, 0.03));
    }
  }
  if (o.rose !== 0 && D.gableZ != null) {
    const N = frame([0, 0, D.gableZ], [1, 0, 0], [0, 0, 1]),
      c = L.archX,
      xs = [L.x0 + 0.1, c - 1.15, c + 1.15, c + 3.4, c + 5.6, L.x1 - 0.08];
    let mid = 0;
    for (let b = 0; b < xs.length - 1; b++) if (L.ridgeX >= xs[b] && L.ridgeX < xs[b + 1]) mid = b;
    for (let b = mid - 1; b <= mid + 1; b++) {
      if (b < 0 || b >= xs.length - 1) continue;
      const B = bay(C, N, xs[b], xs[b + 1], L.partBrick, [7.8]),
        R = r3(B.Wd / 2 - 0.08),
        cx = B.a + B.Wd / 2,
        roof = Math.min(B.top(B.a), B.top(B.e));
      if (b === mid) {
        const lo = 7.8,
          hi = r3(lo + 2 * R + 0.1);
        if (hi > roof) continue;
        const m = B.clear(O, lo, hi, 'rose');
        if (m) put(m, P.rosePanel(R), onF(N, cx, (lo + hi) / 2, 0.03));
      } else {
        const lo = 8.6,
          hi = r3(lo + R + 0.08);
        if (hi > roof) continue;
        const m = B.clear(O, lo, hi, 'rose');
        if (m) put(m, P.overdoor(R, R), onF(N, cx, lo + 0.04, 0.03));
      }
    }
  }
}
function cb2(m, S, cx, y, R, h, k) {
  if (h < 0.2) return;
  const M = fresh(1024),
    p = (2 * R) / k;
  for (let i = 1; i < k; i++)
    cb(
      M,
      [
        [-R + i * p, 0],
        [-R + i * p, h],
      ],
      0.032,
      0.04,
      { k: 4 },
    );
  for (let i = 0; i < k; i++) {
    const x = -R + i * p;
    P.bar(M, arc(x + p / 2, h - p / 2 - 0.02, p / 2, 0, PI, 8), 0.028, 0.03);
    P.bar(M, arc(x + p / 2, 0.02 + p * 0.3, p * 0.28, 0, TAU, 10), 0.026, 0.03, { loop: true });
  }
  cb(
    M,
    [
      [-R - 0.06, 0.04 + p * 0.6],
      [R + 0.06, 0.04 + p * 0.6],
    ],
    0.03,
    0.036,
    { k: 4 },
  );
  m.put(M, onF(S, cx, y, 0.03));
}

export function enrich(parts, o = {}) {
  clearPats();
  const stats = {},
    out = [],
    O = new Out(),
    O2 = o.shade === 1 ? null : new Out(911);
  let survey = null,
    swap = null;
  const res = parts.map((p) => {
    if (
      swap ||
      p.name !== 'arch-frame-iron' ||
      p.mat !== 'iron' ||
      p.instances ||
      !p.geometry?.index ||
      !p.geometry.extra ||
      !p.geometry.color
    )
      return p;
    const R = Plan.RING,
      z1 = W.L?.z1 ?? 1e9,
      z0 = W.L?.z0 ?? -1e9,
      x1 = W.L?.x1 ?? 1e9,
      C = new Cutter(
        p.geometry,
        (x, y, z) =>
          (R && y > R.y - 0.05) || (z > z1 - 0.3 && y > 2.4) || (z < z0 + 0.1 && y > 4) || (x > x1 - 0.3 && y > 0.7),
      );
    if (R?.up) {
      if (o.rail !== 0) balustrade(C, O, R);
      if (o.dome !== 0) canopy(C, O, R);
    }
    gables(C, O, o, O2);
    const g = C.result();
    Object.assign(stats, { found: C.found, missed: C.missed, removed: C.removed });
    survey = new Survey(p.geometry);
    const q = { ...p, geometry: g };
    swap = { from: p, to: q };
    return q;
  });
  if (!survey) return { parts, stats, swap };
  const gain = o.wear ?? 1,
    g = O.build(survey, gain);
  for (const G_ of O.groups) stats[G_.tag] = (stats[G_.tag] || 0) + G_.tris;
  stats.added = 0;
  if (g) {
    stats.added = g.index.length / 3;
    out.push({ name: 'ironB-work', mat: 'iron', geometry: g, gen: 'frame' });
  }
  const g2 = O2 && O2.build(survey, gain);
  if (g2) {
    stats.fine = g2.index.length / 3;
    stats.added += stats.fine;
    out.push({ name: 'ironB-fine', mat: 'iron', geometry: g2, gen: 'frame', castShadow: false });
  }
  clearPats();
  return { parts: [...res, ...out], stats, swap };
}
