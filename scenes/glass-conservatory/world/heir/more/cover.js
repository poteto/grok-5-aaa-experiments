import { growFine } from '../../focus/foliage/j7/cover/fine.js';
import { SPECIES } from '../../focus/foliage/j7/cover/eco.js';
import { rng, fbm, TAU, clamp, mix } from '../../focus/foliage/j7/cover/util.js';
import { ledgerOf, noteLedger } from '../plant/find.js';
import { dist, HARD, SOIL } from './site.js';

const SP = Object.fromEntries(SPECIES.map((s, i) => [s.id, i]));

export function growCover(F, box, o) {
  const c = o.cell || 0.05,
    [x0, z0, x1, z1] = box,
    nx = Math.ceil((x1 - x0) / c),
    nz = Math.ceil((z1 - z0) / c),
    N = nx * nz,
    A = () => new Float32Array(N);
  const H = A(),
    mask = A(),
    low = A(),
    kind = new Uint8Array(N),
    R = A();
  const cx = (k) => x0 + ((k % nx) + 0.5) * c,
    cz = (k) => z0 + (((k / nx) | 0) + 0.5) * c;
  const cell = (x, z) => {
    const i = Math.floor((x - x0) / c),
      j = Math.floor((z - z0) / c);
    return i < 0 || j < 0 || i >= nx || j >= nz ? -1 : j * nx + i;
  };
  const at = (B, x, z) => {
    const u = clamp((x - x0) / c - 0.5, 0, nx - 1.001),
      v = clamp((z - z0) / c - 0.5, 0, nz - 1.001),
      i = u | 0,
      j = v | 0,
      k = j * nx + i,
      s = u - i,
      t = v - j;
    return (B[k] * (1 - s) + B[k + 1] * s) * (1 - t) + (B[k + nx] * (1 - s) + B[k + nx + 1] * s) * t;
  };
  let any = 0;
  for (let k = 0; k < N; k++) {
    const x = cx(k),
      z = cz(k);
    H[k] = F.h(x, z);
    const m = o.mask(x, z);
    if (m > 0) {
      R[k] = o.room(x, z, H[k]);
      mask[k] = R[k] > 0.035 ? m : 0;
    }
    if (mask[k] > 0.4) any++;
  }
  if (!any) return null;
  const dSoil = dist(nx, nz, c, (k) => mask[k] > 0.3),
    dPave = dist(nx, nz, c, (k) => mask[k] <= 0.3);
  const top = new Float32Array(N).fill(9),
    near = new Uint8Array(N);
  for (let k = 0; k < N; k++) {
    kind[k] = SOIL;
    if (dSoil[k] > 0.6) continue;
    const x = cx(k),
      z = cz(k);
    if (o.spill) {
      const sp = o.spill(x, z);
      if (dSoil[k] > sp) {
        kind[k] = HARD;
        top[k] = dSoil[k] > sp + 0.05 ? -9 : H[k] + 0.03;
      }
    }
    if (o.hard(x, z, H[k])) {
      kind[k] = HARD;
      top[k] = -9;
    } else top[k] = H[k] + (R[k] || o.room(x, z, H[k])) + 0.02;
    if (top[k] < H[k] + 0.3) {
      const i = k % nx,
        j = (k / nx) | 0;
      for (let b = -3; b <= 3; b++)
        for (let a = -3; a <= 3; a++) {
          const I = i + a,
            J = j + b;
          if (I >= 0 && J >= 0 && I < nx && J < nz) near[J * nx + I] = 1;
        }
    }
  }
  const S = {
    x0,
    z0,
    c,
    nx,
    nz,
    N,
    H,
    kind,
    mask,
    low,
    dPave,
    dSoil,
    cell,
    cx,
    cz,
    at,
    f: at,
    h: (x, z) => at(H, x, z),
    imp: o.imp || (() => 0.4),
    room: (x, z) => Math.max(0.04, at(R, x, z)),
    grad: (B, x, z, e = 0.1) => {
      const a = at(B, x + e, z) - at(B, x - e, z),
        b = at(B, x, z + e) - at(B, x, z - e),
        l = Math.hypot(a, b) || 1;
      return [a / l, b / l];
    },
  };
  S.nearSolid = (x, z) => {
    const k = cell(x, z);
    return k >= 0 && near[k] === 1;
  };
  S.solid = (x, y, z) => {
    const k = cell(x, z);
    return k >= 0 && y > top[k];
  };
  const r = rng(o.seed || 71),
    plants = [],
    step = o.step || 0.2;
  const one = (px, pz, id, sc, hk = 1, alt) => {
    const k = cell(px, pz);
    if (k < 0) return;
    const s = SP[id] ?? 1,
      T = SPECIES[s],
      g = S.grad(dPave, px, pz, 0.12);
    let cl = fbm(px * 1.5, pz * 1.5, 5) * 0.97 + 0.01;
    if (alt != null) {
      const v = Math.floor(cl * 3);
      cl = (v + 0.2 + 0.6 * r()) / 3;
      for (let i = 0; i < 40 && (cl * 17.3) % 1 < 0.45 !== alt; i++) cl = (v + 0.1 + 0.8 * r()) / 3;
    }
    plants.push({
      s,
      x: px,
      z: pz,
      r: T.R * sc,
      h: Math.min(Math.max(R[k], 0.04), T.H * sc * (o.hk ?? 1) * hk),
      vig: r.u(0.7, 1),
      clone: cl,
      dir: Math.atan2(-g[1], -g[0]),
      e: { L: 0.5 },
    });
  };
  for (let z = z0 + step / 2; z < z1; z += step)
    for (let x = x0 + step / 2; x < x1; x += step) {
      const px = x + r.j(step * 0.45),
        pz = z + r.j(step * 0.45),
        k = cell(px, pz);
      if (k < 0 || mask[k] < 0.45) continue;
      const edge = dPave[k],
        id = o.pick(px, pz, edge, r);
      if (!id) continue;
      one(
        px,
        pz,
        id,
        r.u(0.75, 1.15) * (o.size ?? 1) * (o.taper ? mix(o.taper, 1, clamp(edge / 0.25)) : 1),
        1,
        o.alt ? o.alt(id, r) : undefined,
      );
    }
  for (const q of o.extra || []) one(...q);
  if (!plants.length) return null;
  const out = growFine(S, {
    E: { plants, dead: o.dead || [], SP: SPECIES },
    phys: true,
    budget: o.budget || 40000,
    lai: o.lai ?? 2.0,
    hk: o.hk ?? 1,
  });
  return out;
}

export function afterCommit(G, f) {
  const commit = G.commit;
  if (typeof commit !== 'function') return f();
  G.commit = function (...a) {
    delete G.commit;
    if (G.commit !== commit) G.commit = commit;
    const out = commit.apply(G, a);
    f();
    return out;
  };
}

export function joinCover(engine, recs, rec) {
  if (!rec || !rec.leaves.length) return 0;
  const host = engine?.coverEdge?.rec;
  const n = rec.leaves.length / 16;
  if (host?.leaves && host.sprays && host.pals?.length === rec.pals.length) {
    const L = new Float32Array(host.leaves.length + rec.leaves.length),
      B = new Float32Array(host.sprays.length + rec.sprays.length),
      l0 = host.leaves.length / 16,
      s0 = host.sprays.length / 16;
    const led = ledgerOf(host);
    L.set(host.leaves);
    L.set(rec.leaves, host.leaves.length);
    B.set(host.sprays);
    B.set(rec.sprays, host.sprays.length);
    for (let i = host.sprays.length; i < B.length; i += 16) {
      B[i + 8] += l0;
      if (B[i + 10] >= 0) B[i + 10] += s0;
    }
    host.leaves = L;
    host.sprays = B;
    if (led && led.n === s0) {
      const G2 = { n: B.length / 16, list: [...led.list, ...new Array(rec.sprays.length / 16).fill(null)] };
      if (host.hrLedger) host.hrLedger = G2;
      else noteLedger(host, G2);
    }
  } else (recs || (engine.canopyRecs ||= [])).push({ ...rec, hrKeep: true });
  return n;
}

export function litter(parts, list, seed = 5) {
  const r = rng(seed),
    src = parts.filter(
      (p) =>
        p.meta?.soilA === 1 &&
        p.instances?.length >= 16 &&
        p.geometry?.position &&
        /^soilA-(broad|heart|fig|fern|shrub)/.test(p.name || ''),
    );
  if (!src.length) return [];
  const fine = src.filter((p) => /-2-\d$/.test(p.name)),
    big = src.filter((p) => /^soilA-(broad|fig|heart|fern)/.test(p.name));
  const pool = (fine.length >= 4 ? fine : big.length ? big : src).slice(0, 14),
    small = src.filter((p) => /^soilA-shrub/.test(p.name)).slice(0, 6);
  const bins = new Map();
  const draws = [];
  const draw = (i) => {
    if (i == null) return r;
    while (draws.length <= i * 3 + 2) draws.push(r());
    let j = i * 3;
    return () => draws[j++];
  };
  for (const [x, y, z, k = 1, sm, at] of list) {
    const q = draw(at),
      P = sm && small.length ? small : pool,
      p = P[(q() * P.length) | 0],
      I = p.instances,
      o = ((q() * (I.length / 16)) | 0) * 16;
    const s0 = Math.hypot(I[o], I[o + 4], I[o + 8]) || 0.2,
      sy = (Math.hypot(I[o + 1], I[o + 5], I[o + 9]) || s0) / s0,
      s = clamp(s0, 0.1, 0.26) * k,
      a = q() * TAU,
      cs = Math.cos(a) * s,
      sn = Math.sin(a) * s;
    let b = bins.get(p);
    if (!b) bins.set(p, (b = []));
    b.push(cs, 0, sn, x, 0, s * Math.min(sy, 0.8), 0, y, -sn, 0, cs, z, I[o + 12], I[o + 13], I[o + 14], I[o + 15]);
  }
  let i = 0;
  const out = [];
  for (const [p, b] of bins) {
    const q = { ...p, name: `hrMore-litter-${i++}`, instances: Float32Array.from(b), hrPlantSkip: true };
    delete q.hrLedger;
    delete q.perf;
    out.push(q);
  }
  return out;
}

export function pressCover(rec, meshes, F, { gap = 0.04, least = 0.035, most = 0.06, shade = 0.7 } = {}) {
  if (!rec?.leaves?.length || !meshes.length) return 0;
  const c = 0.03,
    key = (i, j) => (i + 2048) * 4096 + (j + 2048),
    low = new Map();
  for (const g of meshes) {
    const P = g.position;
    for (let v = 0; v < P.length; v += 6) {
      const i = Math.floor(P[v] / c),
        j = Math.floor(P[v + 2] / c),
        y = P[v + 1];
      for (let a = -2; a <= 2; a++)
        for (let b = -2; b <= 2; b++) {
          const k = key(i + a, j + b),
            o = low.get(k);
          if (o === undefined || y < o) low.set(k, y);
        }
    }
  }
  const L = rec.leaves,
    S = rec.sprays,
    n = S.length / 16,
    K = new Float32Array(n).fill(1),
    G0 = new Float32Array(n);
  let hit = 0;
  for (let s = 0; s < n; s++) {
    const o = s * 16,
      par = S[o + 10];
    let k = 1,
      g = F.h(S[o], S[o + 2]);
    if (par >= 0 && par < s) {
      k = K[par];
      g = G0[par];
    } else {
      const l0 = S[o + 8],
        l1 = l0 + S[o + 9];
      for (let l = l0; l < l1; l++) {
        const q = l * 16,
          top = low.get(key(Math.floor(L[q] / c), Math.floor(L[q + 2] / c)));
        if (top === undefined) continue;
        const h = L[q + 1] + Math.max(0, L[q + 5]) * L[q + 3] * 0.7 - g,
          room = clamp(top - g - gap, least, most);
        if (h > room) k = Math.min(k, room / h);
      }
    }
    K[s] = k;
    G0[s] = g;
    const under = low.has(key(Math.floor(S[o] / c), Math.floor(S[o + 2] / c)));
    if (k >= 1 && !under) continue;
    hit++;
    S[o + 1] = g + (S[o + 1] - g) * k;
    S[o + 5] = g + (S[o + 5] - g) * k;
    for (let l = S[o + 8], e = l + S[o + 9]; l < e; l++) {
      const q = l * 16;
      L[q + 1] = g + (L[q + 1] - g) * k;
      if (under) L[q + 15] *= shade;
      if (k < 1) {
        const dy = L[q + 5] * k,
          d = Math.hypot(L[q + 4], dy, L[q + 6]) || 1;
        if (L[q + 12] === 9) L[q + 3] *= d;
        L[q + 4] /= d;
        L[q + 5] = dy / d;
        L[q + 6] /= d;
        const t = L[q + 8] * L[q + 4] + L[q + 9] * L[q + 5] + L[q + 10] * L[q + 6];
        let ux = L[q + 8] - L[q + 4] * t,
          uy = L[q + 9] - L[q + 5] * t,
          uz = L[q + 10] - L[q + 6] * t;
        const m = Math.hypot(ux, uy, uz);
        if (m > 1e-3) {
          L[q + 8] = ux / m;
          L[q + 9] = uy / m;
          L[q + 10] = uz / m;
        }
      }
    }
  }
  return hit;
}
