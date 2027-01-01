import { tagBoards } from '../../focus/surfaces/wood-boards.js';
import { clearProps } from '../../focus/surfaces/b/dressA-clear.js';
import { assemble } from '../../focus/surfaces/b/soilA-gen.js';
import { fit } from '../../focus/surfaces/b/soilA-fit.js';
import { RING } from '../../gen/arch-frame-plan.js';
import { clearInView } from './view.js';

const F = [
  ['position', 3],
  ['normal', 3],
  ['uv', 2],
  ['color', 4],
  ['wind', 4],
  ['extra', 4],
];

function take(engine) {
  const recs = engine.canopyRecs || [];
  for (let i = recs.length - 1; i >= 0; i--)
    if (recs[i]?.hrDress) {
      engine.hrDress = recs[i].hrDress;
      recs.splice(i, 1);
    }
  return engine.hrDress;
}

function merge(list) {
  if (list.length === 1) return list[0];
  let nv = 0,
    ni = 0;
  for (const g of list) {
    nv += g.position.length / 3;
    ni += g.index.length;
  }
  const out = { index: new Uint32Array(ni) };
  for (const [k, n] of F) out[k] = new Float32Array(nv * n);
  let v = 0,
    i = 0;
  for (const g of list) {
    for (const [k, n] of F) out[k].set(g[k], v * n);
    for (let j = 0; j < g.index.length; j++) out.index[i + j] = g.index[j] + v;
    v += g.position.length / 3;
    i += g.index.length;
  }
  return out;
}

const onRing = (deg) => {
  const t = (deg * Math.PI) / 180;
  return [RING.cx + RING.ai * Math.cos(t), RING.cz + RING.bi * Math.sin(t)];
};

function samples(D, g) {
  const S = [];
  for (const p of g.parts) {
    const P = p.geometry.position,
      st = Math.max(1, (P.length / 3 / 60) | 0) * 3;
    for (let i = 0; i < P.length; i += st) S.push(P[i], P[i + 1], P[i + 2], 0);
  }
  const L = D.leaf.position,
    [a, b] = g.leaf,
    st = Math.max(1, ((b - a) / 120) | 0);
  for (let v = a; v < b; v += st) S.push(L[v * 3], L[v * 3 + 1], L[v * 3 + 2], 1);
  return S;
}
function share(S, f, dx = 0, dz = 0, which = -1) {
  let n = 0,
    h = 0;
  for (let i = 0; i < S.length; i += 4) {
    if (which >= 0 && S[i + 3] !== which) continue;
    n++;
    if (f(S[i] + dx, S[i + 1], S[i + 2] + dz) < 0) h++;
  }
  return n ? h / n : 0;
}

function shift(D, g, dx, dy, dz) {
  if (!dx && !dy && !dz) return;
  const mv = (A, a, b, s) => {
    for (let v = a; v < b; v++) {
      A[v * s] += dx;
      A[v * s + 1] += dy;
      A[v * s + 2] += dz;
    }
  };
  for (const p of g.parts) mv(p.geometry.position, 0, p.geometry.position.length / 3, 3);
  mv(D.leaf.position, g.leaf[0], g.leaf[1], 3);
  const B = D.rec.sprays;
  for (let k = g.spray[0]; k < g.spray[1]; k++)
    for (const o of [0, 4]) {
      B[k * 16 + o] += dx;
      B[k * 16 + o + 1] += dy;
      B[k * 16 + o + 2] += dz;
    }
  mv(D.rec.leaves, g.spray[2], g.spray[3], 16);
  g.at = [g.at[0] + dx, g.at[1] + dy, g.at[2] + dz];
  for (const f of g.feet) {
    f[0] += dx;
    f[1] += dz;
  }
  g.dy = (g.dy || 0) + dy;
}

function floorAt(parts, Q) {
  const hit = Q.map(() => -1e9),
    C = 1,
    grid = new Map(),
    key = (x, z) => Math.floor(x / C) * 4096 + Math.floor(z / C);
  let X0 = 1e9,
    X1 = -1e9,
    Z0 = 1e9,
    Z1 = -1e9;
  Q.forEach(([x, , z], i) => {
    const k = key(x, z);
    (grid.get(k) || grid.set(k, []).get(k)).push(i);
    X0 = Math.min(X0, x);
    X1 = Math.max(X1, x);
    Z0 = Math.min(Z0, z);
    Z1 = Math.max(Z1, z);
  });
  for (const p of parts) {
    if (
      p.instances ||
      p.far ||
      !p.geometry?.index ||
      !(p.mat === 'pave' || ((p.mat === 'soil' || p.mat === 'stone') && (p.gen === 'ground' || p.gen === 'wing')))
    )
      continue;
    const A = p.geometry.position,
      I = p.geometry.index;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3;
      if (A[a + 1] > 0.6) continue;
      const b = I[t + 1] * 3,
        c = I[t + 2] * 3,
        ax = A[a],
        az = A[a + 2],
        bx = A[b],
        bz = A[b + 2],
        cx = A[c],
        cz = A[c + 2];
      const x0 = Math.min(ax, bx, cx),
        x1 = Math.max(ax, bx, cx),
        z0 = Math.min(az, bz, cz),
        z1 = Math.max(az, bz, cz);
      if (x1 < X0 || x0 > X1 || z1 < Z0 || z0 > Z1) continue;
      for (let gx = Math.floor(Math.max(x0, X0) / C); gx <= Math.floor(Math.min(x1, X1) / C); gx++)
        for (let gz = Math.floor(Math.max(z0, Z0) / C); gz <= Math.floor(Math.min(z1, Z1) / C); gz++) {
          const L = grid.get(gx * 4096 + gz);
          if (!L) continue;
          for (const i of L) {
            const [x, y, z] = Q[i];
            if (x < x0 || x > x1 || z < z0 || z > z1) continue;
            const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
            if (Math.abs(d) < 1e-10) continue;
            const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d,
              v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d,
              w = 1 - u - v;
            if (u < 0 || v < 0 || w < 0) continue;
            const h = u * A[a + 1] + v * A[b + 1] + w * A[c + 1];
            if (Math.abs(h - y) < 0.25 && h > hit[i]) hit[i] = h;
          }
        }
    }
  }
  return hit;
}

function fitGroups(parts, D, gd, log) {
  const sun = gd.sunD || (() => 9),
    clr = gd.clearD || (() => 9),
    taken = [];
  for (const g of D.groups) {
    const S = samples(D, g);
    if (g.hang != null) {
      const bad = (dx, dz) => share(S, (x, y, z) => sun(x, y, z) - 0.1, dx, dz) + share(S, clr, dx, dz);
      let best = null;
      for (let k = 0; k <= 12; k++) {
        const deg = g.hang + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 4,
          [x, z] = onRing(deg);
        if (taken.some((t) => Math.hypot(t[0] - x, t[1] - z) < 1.4)) continue;
        if (!clearInView(x, g.at[1] + 0.1, z)) continue;
        const dx = x - g.at[0],
          dz = z - g.at[2];
        if (bad(dx, dz) < 0.04) {
          best = [dx, dz, x, z, deg];
          break;
        }
      }
      if (!best) {
        g.off = true;
        log.push(g.name + ' dropped');
        continue;
      }
      if (best[4] !== g.hang) log.push(`${g.name} moved to ${best[4]}`);
      taken.push([best[2], best[3]]);
      shift(D, g, best[0], 0, best[1]);
      continue;
    }
    if (share(S, sun, 0, 0, 0) > 0.35 || share(S, clr, 0, 0, 0) > 0.2 || share(S, sun, 0, 0, 1) > 0.5) {
      g.off = true;
      log.push(g.name + ' dropped');
      continue;
    }
    g.edge = share(S, (x, y, z) => Math.min(sun(x, y, z), clr(x, y, z)) - 0.5) > 0;
  }
  const G = D.groups.filter((g) => !g.off && g.hang == null),
    Q = [];
  for (const g of G)
    for (const [dx, dz] of [
      [0, 0],
      [0.08, 0.04],
      [-0.07, 0.06],
      [0.03, -0.09],
    ])
      Q.push([g.at[0] + dx, g.at[1], g.at[2] + dz]);
  const H = floorAt(parts, Q);
  G.forEach((g, i) => {
    const h = Math.max(H[i * 4], H[i * 4 + 1], H[i * 4 + 2], H[i * 4 + 3]);
    if (h > -1e8 && Math.abs(h - g.at[1]) > 0.003) shift(D, g, 0, h - g.at[1] - 0.004, 0);
  });
}

function trim(D, gd) {
  const bad = (x, y, z) => (gd.sunD && gd.sunD(x, y, z) < -0.2) || (gd.clearD && gd.clearD(x, y, z) < 0);
  const L = D.leaf,
    P = L.position,
    I = L.index,
    out = new Uint32Array(I.length);
  let w = 0,
    cut = 0;
  const B = D.rec.sprays,
    A = D.rec.leaves,
    seen = new Uint8Array(P.length / 3);
  for (const g of D.groups) {
    if (g.off) continue;
    if (!g.edge) {
      out.set(I.subarray(g.leaf[2], g.leaf[3]), w);
      w += g.leaf[3] - g.leaf[2];
      continue;
    }
    for (let t = g.leaf[2]; t < g.leaf[3]; t += 3) {
      const v = I[t],
        a = v * 3;
      if (!seen[v]) seen[v] = bad(P[a], P[a + 1], P[a + 2]) ? 2 : 1;
      if (seen[v] === 2) {
        cut++;
        continue;
      }
      out[w++] = v;
      out[w++] = I[t + 1];
      out[w++] = I[t + 2];
    }
    for (let k = g.spray[0]; k < g.spray[1]; k++) {
      const b = k * 16;
      if (
        bad(B[b + 4], B[b + 5], B[b + 6]) ||
        bad((B[b] + B[b + 4]) / 2, (B[b + 1] + B[b + 5]) / 2, (B[b + 2] + B[b + 6]) / 2)
      )
        kill(B, A, b);
    }
  }
  for (const g of D.groups) if (g.off) for (let k = g.spray[0]; k < g.spray[1]; k++) kill(B, A, k * 16);
  return { leaf: { ...L, index: out.slice(0, w) }, cut };
}
function kill(B, A, b) {
  const n = B[b + 9];
  for (let j = 0; j < n; j++) {
    const i = (B[b + 8] + j) * 16;
    A[i + 3] = 0;
    A[i + 7] = 0;
  }
  B[b + 9] = 0;
}

export default {
  pre(parts, { engine }) {
    take(engine);
    return parts;
  },
  async last(parts, ctx) {
    const E = ctx.engine,
      gd = ctx.garden || {};
    if (E.genOpts?.draft) return parts;
    let D = take(E);
    if (!D) {
      const { pack } = await import('./gen.js');
      D = E.hrDress = await pack();
    }
    const log = [],
      ms = {};
    let t0 = performance.now();
    const lap = (k) => {
      const t = performance.now();
      ms[k] = Math.round(t - t0);
      t0 = t;
    };
    fitGroups(parts, D, gd, log);
    lap('fit');
    const live = D.groups.filter((g) => !g.off),
      by = {},
      low = { hall: [], wing: [] };
    for (const g of live)
      for (const p of g.parts) {
        let mat = p.mat;
        if (mat === 'dressASoft' && !E.mats?.dressASoft) mat = 'rope';
        (by[p.bent ? 'bent' : mat] ||= []).push(p.geometry);
        if (g.hang == null) low[g.at[2] < -9.5 ? 'wing' : 'hall'].push(p);
      }
    let res = parts;
    const cleared = {};
    for (const k in low) if (low[k].length) res = clearProps(res, low[k], cleared);
    lap('clear');
    const sites = live.flatMap((g) =>
      g.hang != null
        ? [[g.at[0], g.at[2], 0.45, g.at[1] - 0.5, g.at[1] + 0.7]]
        : g.feet.map((f) => [f[0], f[1], f[2] + 0.08, g.at[1] - 0.3, g.at[1] + f[3] + 0.1]),
    );
    for (const g of live) if (g.clear) sites.push([g.at[0], g.at[2], g.clear, g.at[1] - 0.3, g.at[1] + 1.1]);
    E.hrDressSites = sites;
    const cells = new Map(),
      ck = (x, z) => Math.floor(x) * 4096 + Math.floor(z);
    for (const s of sites)
      for (let i = Math.floor(s[0] - s[2]); i <= Math.floor(s[0] + s[2]); i++)
        for (let j = Math.floor(s[1] - s[2]); j <= Math.floor(s[1] + s[2]); j++) {
          const k = i * 4096 + j;
          (cells.get(k) || cells.set(k, []).get(k)).push(s);
        }
    for (const rec of E.canopyRecs || []) {
      if (!rec?.sprays || rec.hrPlantSkip) continue;
      const B = rec.sprays;
      for (let b = 0; b < B.length; b += 16) {
        if (!B[b + 9]) continue;
        const x = (B[b] + B[b + 4]) / 2,
          y = (B[b + 1] + B[b + 5]) / 2,
          z = (B[b + 2] + B[b + 6]) / 2,
          L = cells.get(ck(x, z));
        if (!L) continue;
        for (const s of L)
          if (y > s[3] && y < s[4] && (x - s[0]) ** 2 + (z - s[1]) ** 2 < s[2] * s[2]) {
            kill(B, rec.leaves, b);
            break;
          }
      }
    }
    try {
      const { forEngine } = await import('../plant/lib.js'),
        T = forEngine(E),
        floor = sites.filter((s) => s[3] < 1);
      if (floor.length) {
        const R = { union: floor.map((s) => ({ circle: [s[0], s[1], s[2]], y: [s[3], s[4]] })) };
        T.edit({ op: 'clear', in: R, height: [0, 2.2], except: ['tree', 'treefern'] });
        T.edit({ op: 'keepout', in: R });
      }
    } catch (e) {
      console.warn('dress keepout: ' + e);
    }
    lap('sprays');
    const mine = [];
    for (const mat in by) {
      let geometry = merge(by[mat]);
      if (mat === 'wood' && E.srfWood) {
        const r = tagBoards(geometry);
        if (r) geometry = r.geometry;
      }
      mine.push({
        name: `hrDress-${mat}`,
        mat: mat === 'bent' ? 'wood' : mat,
        geometry,
        gen: 'hrDress',
        hrPlantSkip: true,
        lod: false,
        settle: 'ignore',
      });
    }
    const { leaf, cut } = trim(D, gd);
    if (leaf.index.length)
      mine.push({
        name: 'hrDress-leaf',
        mat: 'leaf',
        geometry: leaf,
        doubleSided: true,
        gen: 'hrDress',
        hrPlantSkip: true,
      });
    if (D.rec.sprays.length) (E.canopyRecs ||= []).push({ ...D.rec, hrKeep: true, hrPlantSkip: true });
    lap('merge');
    if (D.litter.items.length && E.mats?.soilAMat && (await E.soilATex)) {
      const items = D.litter.items
        .filter((it) => !D.groups[it.g].off)
        .map((it) => ({ ...it, y: it.y + (D.groups[it.g].dy || 0), g0: it.g0 + (D.groups[it.g].dy || 0) }));
      const loose = items.filter((i) => !i.fixed),
        held = items.filter((i) => i.fixed);
      let placed = loose;
      try {
        const near = new Set(loose.map((i) => i.g)),
          r = fit(
            loose,
            res.filter((p) => p.mat === 'pave'),
            [...near].flatMap((i) => D.groups[i].parts),
            () => false,
          );
        placed = r.items.filter((i) => r.H(i.x, i.z) > -8);
      } catch (e) {
        console.warn('dress litter: ' + e);
      }
      for (const p of assemble({ items: placed.concat(held), all: [], cells: [], roots: [] }, D.litter.protos))
        mine.push({ ...p, name: 'hrDress-' + p.name, mat: 'soilAMat', hrPlantSkip: true });
    }
    lap('litter');
    E.hrDressStats = { ...D.stats, cut, cleared: Object.keys(cleared).length, log, last: ms };
    E.loadLog?.push('hrDress: ' + JSON.stringify(E.hrDressStats));
    return res.concat(mine);
  },
  afterLoad(E) {
    E.hrDress = null;
  },
};
