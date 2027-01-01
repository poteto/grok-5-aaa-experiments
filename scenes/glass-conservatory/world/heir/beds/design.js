import * as S from './site.js';
import { lookOf } from './stock.js';
import { around } from './perch.js';
import { clamp, mix, noise } from '../plant/util.js';
import { PICK, PATH, PATH_SPILL, BACKDROP, TALL, TUNE } from './layout.js';
import { holdBackdrop } from '../plant/backdrop.js';

function pick(ferns, P) {
  const ok = (e) =>
    (!P.kinds || P.kinds.includes(e.taxon) || (P.fine && !e.taxon)) &&
    e.blue <= P.blue &&
    e.light >= P.light[0] &&
    e.light <= P.light[1] &&
    e.full >= P.full &&
    e.s.tris <= P.tris;
  let L = ferns.filter((e) => e.fine === P.fine && ok(e));
  if (L.length < 3) L = ferns.filter(ok);
  if (L.length < 3)
    L = ferns
      .slice()
      .sort((a, b) => a.blue - b.blue)
      .slice(0, 8);
  return L.slice().sort(
    (a, b) => Math.min(1, b.full) + b.round * 0.5 - b.light - (Math.min(1, a.full) + a.round * 0.5 - a.light),
  );
}

export function design(C) {
  const [V1, VP, V2] = C.views;
  const near = pick(C.stock.ferns, PICK.near),
    back = pick(C.stock.ferns, PICK.back);
  const box = (V, pts, pad = 0.02) => {
    const q = pts.map((p) => V.see(...p)),
      xs = q.map((p) => p[0]),
      ys = q.map((p) => p[1]);
    return [Math.min(...xs) - pad, Math.max(...xs) + pad, Math.min(...ys) - pad, Math.max(...ys) + pad];
  };
  const stone = [];
  for (const s of [-0.8, 0.8]) for (const y of [0.4, 2.6]) stone.push(S.FONT_PTS.at(0.45, y, s));
  stone.push(S.FONT_PTS.poolHit);
  const walk = S.opening('walk') || S.OPENINGS.find((o) => o.shot === 'doorway'),
    south = S.opening('south');
  for (const u of [0, 0.5, 1]) {
    const A = S.view('clearing', u),
      B = S.view('doorway', u);
    C.guards.push(A.win(box(A, stone, 0.03), 0.2, A.see(...S.FONT_PTS.at(0.3, 1.5, 0))[2] + 0.1));
    C.guards.push(A.win([-0.6, 0.5, -0.8, 0.7], 0.2, 4.2));
    C.guards.push(B.win([-0.55, 0.5, -0.62, 0.7], 0.2, 4.0));
    for (const [o, w] of [
      [walk, 0.2],
      [south, 0.1],
    ])
      if (o) {
        const q = B.see(...o.at);
        if (q[2] > 1) C.guards.push(B.win([q[0] - w, q[0] + w, q[1] - w * 0.8, q[1] + w * 1.6], 0.2, q[2] - 0.6));
      }
  }
  {
    const q = V2.see(3.75, 0.5, -0.1);
    if (q[2] > 1)
      C.guards.push(
        V2.win(
          box(
            V2,
            [
              [3.45, 0.1, -0.95],
              [4.05, 0.9, 0.45],
              [3.45, 0.1, 0.45],
              [4.05, 0.9, -0.95],
            ],
            0,
          ),
          0.2,
          q[2] - 0.3,
        ),
      );
  }
  around(C, near);
  if (TALL) tall(C, V1, V2);
  nearPath(C, V2, near);
  backdrop(C, VP, V2, near, back);
}

function tall(C, V1, V2) {
  const pool = C.stock.palms
    .filter((e) => TALL.kinds.includes(e.s.species) && e.s.height < TALL.h * 1.25 && lookOf(C.G, e.s).dead < 0.1)
    .sort((a, b) => Math.abs(a.s.height - TALL.h) - Math.abs(b.s.height - TALL.h));
  const bad = (x, y, z) => {
    const q = V1.see(x, y, z);
    if (q[2] > 1 && q[1] > TALL.top) return true;
    const w = V2.see(x, y, z);
    return w[2] > 1 && w[1] > 0.5;
  };
  for (const [x, z] of TALL.at) {
    if (!C.root(x, z, { edge: true, bloom: 0, trunk: 0.25 })) continue;
    if (
      C.put('tall', pool, x, z, TALL.h, {
        tall: true,
        bad,
        tol: 0.08,
        fit: [0.85, 1.15],
        spill: 0.5,
        mark: true,
        tries: 2,
      })
    )
      return;
  }
}

function nearPath(C, V, pool) {
  const r = C.r,
    any = (x, z) => S.pathD(x, z) > -0.1 && S.poolD(x, z) > 0.08 && S.solidD(x, 0.2, z) > 0.05;
  for (const [d0, side, n, h, lean] of PATH) {
    for (let i = 0, made = 0; i < n * 10 && made < n; i++) {
      const d = d0 + (r() - 0.5) * (0.6 + i * 0.05);
      let c = null;
      for (let a = 0; a < 1.6 && c == null; a += 0.05)
        for (const s of [a, -a])
          if (S.pathD(...V.spot(s, d)) < -0.2) {
            c = s;
            break;
          }
      if (c == null) continue;
      let s = c;
      const want = -0.08 + r() * 0.14;
      while (Math.abs(s) < 2.5 && S.pathD(...V.spot(s, d)) < want) s += side * 0.02;
      const [x, z] = V.spot(s, d);
      if (!any(x, z) || !C.root(x, z, { any: true, bloom: 0 })) continue;
      const hh = h * mix(0.85, 1.1, r()) * (made ? 0.85 : 1.05);
      if (!C.spaced(x, z, hh * 0.9, 0.3)) continue;
      const t = S.down(S.pathD, x, z);
      if (
        C.put('path', pool, x, z, hh, {
          lean: [t[0], t[1], lean * mix(0.8, 1.2, r())],
          spill: PATH_SPILL,
          over: 0.6,
          lit: -0.3,
          tol: 0.08,
          fit: [0.7, 1.15],
          reuse: 0.8,
          mark: true,
        })
      )
        made++;
    }
  }
}

function backdrop(C, VP, V2, near, back) {
  const B = BACKDROP,
    r = C.r,
    P = VP.see(...S.PERCH);
  const bad = (x, y, z) => {
    const q = V2.see(x, y, z);
    return q[2] > 0.3 && q[1] > -0.75 && Math.abs(q[0]) < 0.6;
  };
  const cand = [];
  for (let i = 0; i < 700; i++) {
    const sx = clamp(P[0] + B.shift + (r() + r() - 1) * B.spread * 1.2, -1.15, 1.15),
      d = mix(B.depth[0], B.depth[1], r()),
      [x, z] = VP.spot(sx, d);
    if (
      S.pathD(x, z) < -0.04 ||
      S.poolD(x, z) < 0.1 ||
      S.solidD(x, 0.3, z) < 0.1 ||
      !C.root(x, z, { any: true, bloom: -0.05 })
    )
      continue;
    const g = S.ground(x, z),
      off = Math.abs(sx - P[0] - B.shift);
    const top = mix(B.top, 0.1, clamp(off / B.spread)) + (noise(sx * 2, d * 0.5, 4) - 0.5) * 0.3;
    let h = clamp(VP.reach(x, z, g, top), B.h[0], B.h[1]);
    for (let k = 0; k < 6 && bad(x, g + h * 0.9, z); k++) h *= 0.85;
    if (h < B.h[0] * 0.9) continue;
    cand.push([off * 3 + d * 0.4 + Math.min(3, C.W.mass(x, z, g + 0.2, g + 1.2)) * 0.2 + r() * 0.6, x, z, h]);
  }
  cand.sort((a, b) => a[0] - b[0]);
  const busy = C.W.standing.filter(
    (p) => C.removable(p) && p.height > 0.25 && p.height < 1.1 && ['maidenhair', 'broadleaf', 'shrub'].includes(p.kind),
  );
  if (
    holdBackdrop(C, {
      perch: S.PERCH,
      plan: B,
      seed: TUNE.seed,
      ground: S.ground,
      near,
      back,
      busy,
      q: { bad, spill: B.spill, over: 0.7, tol: 0.1, fit: [0.8, B.scale], reuse: 0.4, shrink: [1, 0.88], mark: true },
    })
  )
    return;
  let made = 0,
    miss = 0;
  for (const [, x, z, h] of cand) {
    if (made >= B.max || miss > 40) break;
    if (!C.spaced(x, z, h * 0.85, 0.4)) continue;
    const core = made < B.core,
      t = S.down(S.pathD, x, z),
      edge = S.pathD(x, z) < 0.5;
    if (
      !C.put('backdrop', core ? near : back, x, z, h, {
        bad,
        lean: edge ? [t[0], t[1], 0.2] : null,
        spill: B.spill,
        over: 0.7,
        tol: 0.1,
        fit: [0.8, B.scale],
        reuse: core ? 1 : 0.4,
        shrink: [1, 0.88],
        mark: true,
      })
    ) {
      miss++;
      continue;
    }
    made++;
    for (const p of busy) if (Math.hypot(p.root[0] - x, p.root[2] - z) < 0.6) C.remove(p);
  }
}
