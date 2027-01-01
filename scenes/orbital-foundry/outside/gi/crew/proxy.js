const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mad = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const mid = (a, b, t = 0.5) => mad(a, sub(b, a), t),
  len = (a) => Math.hypot(a[0], a[1], a[2]);
const xf = (m, p) => [0, 1, 2].map((i) => m[i] * p[0] + m[i + 4] * p[1] + m[i + 8] * p[2] + m[i + 12]);
const SUIT = [0.73, 0.72, 0.69],
  GLOVE = [0.65, 0.65, 0.63],
  PACK = [0.64, 0.63, 0.6];

const LIMBS = [
  ['shoulder', 'elbow', 0.1],
  ['elbow', 'hand', 0.078],
  ['hip', 'knee', 0.132],
  ['knee', 'foot', 0.112],
];
let PIECE = 0;
const col = (p) => {
  const u = (p.user?.[1] ?? 0x808080) >>> 0,
    k = /anod|steel|brush|metal/i.test(p.finish || '') ? 0.6 : 1;
  return [u & 255, (u >> 8) & 255, (u >> 16) & 255].map((v) => Math.min(0.8, (v / 255) * k));
};
function union(P) {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9],
    c = [0, 0, 0];
  let W = 0;
  for (const p of P) {
    const b = p.bounds,
      e = sub(b.max, b.min),
      w = e[0] * e[1] + e[1] * e[2] + e[0] * e[2] + 1e-6,
      k = col(p);
    W += w;
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], b.min[a]);
      hi[a] = Math.max(hi[a], b.max[a]);
      c[a] += k[a] * w;
    }
  }
  return P.length ? { lo, hi, c: c.map((v) => v / W) } : null;
}
function fill(B, alb, most = 3, least = 1, like) {
  const e = sub(B.hi, B.lo),
    c = mid(B.lo, B.hi),
    ax = like?.ax || [0, 1, 2].sort((i, j) => e[j] - e[i]),
    [A, Y, Z] = ax;
  const n = like?.length || Math.max(least, Math.min(most, Math.round((e[Y] / Math.max(e[Z], 1e-3)) * 1.3))),
    piece = like?.[0].piece || ++PIECE;
  const r = Math.max(
    0.012,
    n === 1 ? ((e[Y] + e[Z]) / 4) * 0.95 : Math.min(e[Z] / 2, Math.max(e[Z] * 0.45, (e[Y] / n) * 0.6)),
  );
  const h = Math.max(0.006, e[A] / 2 - r * 0.8),
    w = n > 1 ? Math.max(0, e[Y] / 2 - r) : 0,
    out = [];
  for (let i = 0; i < n; i++) {
    const a = c.slice(),
      b = c.slice(),
      o = n > 1 ? w * ((2 * i) / (n - 1) - 1) : 0;
    a[Y] += o;
    b[Y] += o;
    a[A] -= h;
    b[A] += h;
    out.push({ a, b, r, alb, piece });
  }
  out.ax = ax;
  return out;
}
const shrink = (B, k) => {
  const c = mid(B.lo, B.hi);
  return { lo: mid(c, B.lo, k), hi: mid(c, B.hi, k), c: B.c };
};
const bare = (s) => String(s).replace(/^[^/]*\//, '');
const kit = (scene, i, shot) => {
  const dur = shot.duration || 5;
  return {
    dur,
    frame: (t) => scene.frameAt((shot.start || 0) + Math.min(Math.max(t, 0), dur - 1e-3), i),
    inShot: (o) => !o.shots || o.shots.includes(shot.id),
    pose: (I, f, g) => {
      try {
        return I && scene.visibleAt(I.id, f) ? scene.poseAt(I.id, f, g) : null;
      } catch {
        return null;
      }
    },
  };
};
export const buildProxies = (rec, scene, i, shot) => {
  const K = kit(scene, i, shot);
  return poser(rec, K, ...fit(rec, scene, K));
};

export function warmParts(rec, scene, i, shot) {
  const K = kit(scene, i, shot),
    GOLD = [1, 0.65, 0.25],
    ORANGE = [1, 0.45, 0.15];
  const out = (rec.rails || []).map((q) => ({ a: Array.from(q.a), b: Array.from(q.b), r: 0.4, col: GOLD }));
  for (const I of scene.instances || []) {
    if (!I.moving || I.still || !K.inShot(I) || !/^soft\.(stow|cargo)$/.test(bare(I.id))) continue;
    const I2 = { id: I.id };
    for (const p of I.model?.parts || []) {
      if (!p.bounds) continue;
      const lo = Array.from(p.bounds.min),
        hi = Array.from(p.bounds.max),
        c = mid(lo, hi),
        e = sub(hi, lo);
      if (p.name === 'soft-web' && /stow$/.test(I.id))
        for (const x of [-1, 1])
          out.push({
            a: [c[0] + x * e[0] * 0.42, c[1] - e[1] * 0.4, c[2] + e[2] * 0.4],
            b: [c[0] + x * e[0] * 0.42, c[1] + e[1] * 0.4, c[2] + e[2] * 0.4],
            r: 0.35,
            col: ORANGE,
            I: I2,
          });
      else if (p.name === 'soft-handle' && /cargo$/.test(I.id) && e.filter((v) => v > 0.1).length === 1) {
        const s = fill({ lo, hi }, null, 1)[0];
        out.push({ a: s.a, b: s.b, r: 0.35, col: GOLD, I: I2 });
      }
    }
  }
  return (t) => {
    const f = K.frame(t),
      now = [];
    for (const s of out) {
      if (!s.I) {
        now.push(s);
        continue;
      }
      const m = K.pose(s.I, f);
      if (m) now.push({ a: xf(m, s.a), b: xf(m, s.b), r: s.r, col: s.col });
    }
    return now;
  };
}
function fit(rec, scene, { dur, frame, inShot, pose }) {
  const insts = (scene.instances || []).filter(
    (I) => I.moving && !I.still && inShot(I) && I.model?.bounds && I.model.parts,
  );
  const find = (n) => insts.find((I) => bare(I.id) === n);
  const figs = [],
    props = [];
  (rec.ctx?.crew?.ids || []).forEach((id, k) => {
    const body = find('astro.' + id),
      gear = find(`astro.${id}.gear.chest`),
      F = { id, own: k + 1, body: body && { id: body.id, groups: body.groups }, rigid: [], glove: {} };
    const add = (I, g, B, alb, most, least) => {
      if (B) for (const c of fill(B, alb || B.c, most, least)) F.rigid.push({ ...c, I: { id: I.id }, g });
    };
    const part = (I, re) => union(I.model.parts.filter((p) => p.bounds && re.test(p.name)));
    if (body) {
      add(body, undefined, part(body, /torso/), SUIT, 2, 2);
      add(body, undefined, part(body, /brief/), SUIT, 1);
      for (const s of 'LR')
        if (body.groups?.includes('foot' + s))
          add(body, 'foot' + s, part(body, new RegExp('foot' + s + '-boot')), [0.68, 0.68, 0.67], 1);
    }
    if (gear) {
      const P = gear.model.parts.filter((p) => p.bounds && p.count > 200),
        cz = (p) => (p.bounds.min[2] + p.bounds.max[2]) / 2,
        cy = (p) => (p.bounds.min[1] + p.bounds.max[1]) / 2;
      const pack = union(P.filter((p) => p.bounds.max[2] < -0.05)),
        helm = union(P.filter((p) => /crown|visor/.test(p.name))),
        chest = union(P.filter((p) => cz(p) > 0.17 && cy(p) > 0.22 && cy(p) < 0.5));
      const top = part(gear, /cover/),
        low = union(P.filter((p) => p.bounds.max[2] < -0.05 && p.bounds.min[1] < 0.1 && /cloth3/.test(p.name)));
      if (top && low) {
        add(gear, undefined, shrink(top, 0.97), PACK, 3, 2);
        add(gear, undefined, { lo: low.lo, hi: [low.hi[0], top.lo[1] + 0.05, low.hi[2]] }, PACK, 1);
      } else if (pack) add(gear, undefined, shrink(pack, 0.95), PACK, 3, 2);
      if (helm) add(gear, undefined, shrink(helm, 0.92), [0.6, 0.56, 0.5], 1);
      if (helm) {
        const c = mid(helm.lo, helm.hi),
          y = helm.lo[1],
          z = helm.lo[2] + 0.11;
        F.rigid.push({
          a: [c[0], y, z],
          b: [c[0], y + 0.06, z],
          r: 0.12,
          alb: [0.6, 0.58, 0.55],
          piece: ++PIECE,
          I: { id: gear.id },
        });
      }
      if (chest) add(gear, undefined, shrink(chest, 0.85), [0.5, 0.5, 0.49], 1);
    }
    for (const s of 'LR') {
      const G = find(`astro.${id}.glove${s}`),
        b = G && part(G, /back/);
      if (!b) continue;
      const w = Math.max(0.01, (b.hi[0] - b.lo[0]) / 2 - 0.035),
        piece = ++PIECE;
      F.glove[s] = {
        I: { id: G.id },
        caps: [-w, w].map((x) => ({
          a: [x, b.hi[1] - 0.05, 0],
          b: [x, b.lo[1] + 0.01, -0.02],
          r: 0.036,
          alb: GLOVE,
          piece,
        })),
      };
    }
    figs.push(F);
  });
  for (const I of insts) {
    const n = bare(I.id),
      e = sub(I.model.bounds.max, I.model.bounds.min),
      big = Math.max(...e);
    if (
      /line|tether|cable|rope|hook|tube|cord|ring|reel|socket|frame|anchor|^ship/i.test(n) ||
      I.castShadow === false ||
      big < 0.15 ||
      big > 2.5
    )
      continue;
    if (/^astro\./.test(n) && !/tool|prop|unit|bag|cargo|kit/i.test(n)) continue;
    const P = { I, name: n, own: 16 + props.length, caps: [] },
      parts = I.model.parts.filter((p) => p.bounds && p.count > 30);
    if (/^astro.*tool/.test(n)) {
      const pc = ++PIECE,
        z1 = I.model.bounds.max[2];
      P.caps = [
        { a: [0, 0.13, -0.07], b: [0, 0.13, 0.15], r: 0.042, alb: [0.2, 0.2, 0.21], piece: pc },
        { a: [0, 0.13, 0.17], b: [0, 0.13, z1 - 0.01], r: 0.016, alb: [0.4, 0.4, 0.4], piece: pc },
        { a: [0, 0.08, 0], b: [0, -0.12, 0.01], r: 0.035, alb: [0.15, 0.15, 0.15], piece: pc },
      ];
    } else {
      const shell = parts.filter((p) => /[+-][xyz]$/.test(p.name)),
        B0 = union(shell.length ? shell : parts);
      if (!B0) continue;
      const B = shell.length ? shrink(B0, 0.94) : shrink(B0, 0.85);
      P.alb = /cargo/.test(n) ? [0.34, 0.31, 0.27] : /stow/.test(n) ? [0.56, 0.5, 0.45] : B.c;
      P.B = B;
      P.caps = fill(B, P.alb, 3, 2);
      const d = /stow|bag/.test(n) && (scene.deformers || []).find((d) => d.host === I.id && inShot(d));
      if (d)
        P.track = Array.from({ length: 9 }, (_, k) => {
          try {
            const f = frame((dur * k) / 8),
              m = pose(I, f),
              Q = m && scene.surfaceAt(d.id, f)?.positions;
            if (!Q) return B;
            const ax = [[], [], []],
              st = Math.max(1, (Q.length / 900) | 0) * 3;
            for (let v = 0; v < Q.length; v += st) {
              const x = Q[v] - m[12],
                y = Q[v + 1] - m[13],
                z = Q[v + 2] - m[14];
              for (let a = 0; a < 3; a++) ax[a].push(m[a * 4] * x + m[a * 4 + 1] * y + m[a * 4 + 2] * z);
            }
            ax.forEach((a) => a.sort((p, q) => p - q));
            const q = (u) => ax.map((a) => a[(a.length * u) | 0]);
            return { lo: q(0.04), hi: q(0.96) };
          } catch {
            return B;
          }
        });
    }
    P.I = { id: I.id };
    props.push(P);
  }
  return [figs, props];
}
function poser(rec, { dur, frame, pose }, figs, props) {
  return (t) => {
    const f = frame(t),
      out = [];
    let seq = 1e5,
      now = [];
    try {
      now = (rec.crewAll?.(t) || []).filter(Boolean);
    } catch {}
    const put = (c, M, own) => out.push({ a: xf(M, c.a), b: xf(M, c.b), r: c.r, alb: c.alb, own, piece: c.piece });
    for (const F of figs) {
      const J = now.find((j) => j.id === F.id);
      if (!J) continue;
      const cache = new Map(),
        M = (I, g) => {
          if (!I) return null;
          const k = I.id + g;
          if (!cache.has(k)) cache.set(k, pose(I, f, g));
          return cache.get(k);
        };
      for (const c of F.rigid) {
        const m = M(c.I, c.g);
        if (m) put(c, m, F.own);
      }
      for (const s of 'LR') {
        const G = F.glove[s],
          gm = G && M(G.I),
          fm = F.body?.groups?.includes('foot' + s) && M(F.body, 'foot' + s);
        LIMBS.forEach(([a, b, r], q) => {
          const A = J[a + s];
          let B = J[b + s];
          const E = q === 1 ? gm : q === 3 ? fm : null;
          if (E) B = [E[12], E[13], E[14]];
          if (A && B) out.push({ a: A, b: q === 1 ? mid(A, B, 0.9) : B, r, alb: SUIT, own: F.own, piece: ++seq });
        });
        if (gm) for (const c of G.caps) put(c, gm, F.own);
      }
    }
    for (const P of props) {
      const m = pose(P.I, f);
      if (!m) continue;
      let caps = P.caps,
        B = P.B;
      if (P.track) {
        const x = Math.min(Math.max(t / dur, 0), 1) * 8,
          k = Math.min(x | 0, 7);
        B = { lo: mid(P.track[k].lo, P.track[k + 1].lo, x - k), hi: mid(P.track[k].hi, P.track[k + 1].hi, x - k) };
        caps = fill(B, P.alb, 3, 2, P.caps);
      }
      for (const c of caps) put(c, m, P.own);
    }
    return out;
  };
}
