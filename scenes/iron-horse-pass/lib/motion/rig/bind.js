const O = [0, 0, 0];
const mech = (name, drive, more) => ({ name, type: 'mech', pivot: O, drive, ...more });
const inBox = (b, lo, hi) =>
  b[0] >= lo[0] && b[1] >= lo[1] && b[2] >= lo[2] && b[3] <= hi[0] && b[4] <= hi[1] && b[5] <= hi[2];
const sided = (b, x0, x1, y0, y1, z0, z1) =>
  inBox(b, [x0, y0, z0], [x1, y1, z1]) || inBox(b, [x0, y0, -z1], [x1, y1, -z0]);
export function boundParts(i, v, L) {
  if (v.type !== 'loco') return [];
  const out = [],
    bx = -L.bell,
    by = L.boilerY + L.smokeboxR - 0.01 + 0.55;
  out.push(
    mech('bell', 'bell', {
      at: [bx, by, 0],
      len: 0.6,
      calm: 0.3,
      pick: (b, m) => m === 5 && inBox(b, [bx - 0.25, by - 0.5, -0.25], [bx + 0.25, by, 0.25]),
    }),
  );
  out.push(
    mech('clapper', 'clapper', {
      calm: 0.3,
      at: [bx, by, 0],
      len: 0.4,
      pick: (b, m) => m === 17 && inBox(b, [bx - 0.05, by - 0.45, -0.05], [bx + 0.05, by - 0.3, 0.05]),
    }),
  );
  const D = L.drivers.map((d) => -d),
    R = L.R;
  out.push(
    mech('boxes', 'boxes', {
      pick: (b, m) =>
        m === 17 &&
        D.some(
          (x) =>
            sided(b, x - 0.17, x + 0.17, 0.24, R + 0.21, 0.45, 0.65) ||
            sided(b, x - 0.08, x + 0.08, 0.17, 0.4, 0.45, 0.65),
        ),
    }),
  );
  D.forEach((x, k) => {
    out.push(
      mech('spring' + k, 'spring', {
        at: [x, 0.27, 0],
        pick: (b, m, tag) =>
          m === 17 && tag !== 13 && sided(b, x - 0.51, x + 0.51, 0.1, 0.45, 0.46, 0.64) && b[3] - b[0] > 0.15,
        weight: (p) => 1 - ((p[0] - x) / 0.5) ** 2,
      }),
    );
    const px = x - (L.pitch / 2 + 0.2);
    out.push(
      mech('brake' + k, 'brake', {
        at: [px, 1.12, 0],
        i: k,
        pick: (b, m, tag) =>
          ((tag === 12 || tag === 13) && b[0] > px - 0.15 && b[3] < x - 0.3 && !(b[1] > 1.0)) ||
          (m === 17 && tag === 47 && sided(b, x - 0.86, x - 0.74, 0.56, 0.68, 0.64, 0.72)),
      }),
    );
    if (k < D.length - 1) {
      const mx = x - L.pitch / 2;
      out.push(
        mech('equal' + k, 'equal', {
          at: [mx, 0.9, 0],
          i: k,
          pick: (b, m) => m === 17 && sided(b, mx - 0.37, mx + 0.37, 0.85, 1.01, 0.5, 0.64),
        }),
      );
    }
  });
  out.push(
    mech('pull', 'pull', {
      pick: (b, m) =>
        m === 17 &&
        (sided(b, D[D.length - 1] - 0.9, D[0] - 0.9, 0.3, 0.45, 0.38, 0.46) ||
          sided(b, D[D.length - 1] - 0.75, D[0] - 0.03, 0.24, 0.36, 0.55, 0.65)),
    }),
  );
  return out;
}
export function extendSpec(spec, L) {
  if (spec.ride) return spec;
  spec.ride = true;
  spec.vehicles.forEach((v, i) => {
    if (v.type === 'loco') v.gear = { closed: true, ...v.gear };
    if (i === 2) v.ride ||= { gain: 0.6, zr: 0.2, maxRoll: 0.016, maxHeave: 0.025 };
    v.extras = [
      ...(v.extras || []).map((e) => (e.type === 'swing' && e.name === 'tail' ? { ...e, links: 0.8 } : e)),
      ...boundParts(i, v, L),
    ];
  });
  return spec;
}
export function bindParts(g, extras, base) {
  const parts = (extras || []).map((e, k) => ({ e, k })).filter((p) => p.e.pick);
  if (!parts.length) return 0;
  const { P, B, M, idx } = g,
    I = idx.a,
    nv = g.nv;
  const up = new Int32Array(nv);
  for (let i = 0; i < nv; i++) up[i] = i;
  const find = (i) => {
    while (up[i] !== i) {
      up[i] = up[up[i]];
      i = up[i];
    }
    return i;
  };
  const join = (a, b) => {
    a = find(a);
    b = find(b);
    if (a !== b) up[b] = a;
  };
  const seen = new Map();
  for (let i = 0; i < nv; i++) {
    if (B[i * 2] !== 0 || (M[i * 4] !== 17 && M[i * 4] !== 5)) continue;
    const key =
      ((Math.round(P[i * 3] * 400) + 8000) * 4096 + Math.round(P[i * 3 + 1] * 400) + 500) * 4096 +
      Math.round(P[i * 3 + 2] * 400) +
      2000;
    const j = seen.get(key);
    if (j === undefined) seen.set(key, i);
    else join(i, j);
  }
  for (let t = 0; t < idx.n; t += 3) {
    const a = I[t];
    if (B[a * 2] === 0 && (M[a * 4] === 17 || M[a * 4] === 5)) {
      join(a, I[t + 1]);
      join(a, I[t + 2]);
    }
  }
  const box = new Map();
  for (let i = 0; i < nv; i++) {
    if (B[i * 2] !== 0 || (M[i * 4] !== 17 && M[i * 4] !== 5)) continue;
    const r = find(i);
    let b = box.get(r);
    if (!b) box.set(r, (b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]));
    for (let c = 0; c < 3; c++) {
      const v = P[i * 3 + c];
      if (v < b[c]) b[c] = v;
      if (v > b[c + 3]) b[c + 3] = v;
    }
  }
  const hit = new Map();
  for (const [r, b] of box)
    for (const p of parts)
      if (p.e.pick(b, M[r * 4], M[r * 4 + 2])) {
        hit.set(r, p);
        break;
      }
  let n = 0;
  for (let i = 0; i < nv; i++) {
    if (B[i * 2] !== 0) continue;
    const p = hit.get(find(i));
    if (!p) continue;
    B[i * 2] = base + p.k;
    n++;
    if (p.e.weight) {
      B[i * 2 + 1] = p.k + 1;
      g.A2[i * 2] = Math.min(1, Math.max(0, p.e.weight([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]])));
      g.A2[i * 2 + 1] = 0;
    }
  }
  return n;
}
