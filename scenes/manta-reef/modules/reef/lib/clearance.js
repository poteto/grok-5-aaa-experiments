const MANTA_MARGIN = 1.0;
const MANTA_HEAVE = 0.5;

export function buildClearance(layout) {
  const halfSpan = (layout.MANTA_DISC_WIDTH || 3.6) * 0.5;
  const N = Math.max(400, Math.ceil(layout.mantaPath.length / 0.2));
  const manta = [];
  for (let i = 0; i < N; i++) manta.push(layout.mantaPath.at(i / N));
  const cam = [];
  for (let i = 0; i < 72; i++) cam.push(layout.cameraAt((i / 72) * layout.DURATION).position);
  const camR = 1.6;
  const reach = halfSpan + MANTA_MARGIN + 3;
  const CELL = 4;
  const bins = new Map();
  const key = (i, j) => (i + 4096) * 8192 + (j + 4096);
  for (let k = 0; k < N; k++) {
    const p = manta[k];
    const i0 = Math.floor((p[0] - reach) / CELL),
      i1 = Math.floor((p[0] + reach) / CELL);
    const j0 = Math.floor((p[2] - reach) / CELL),
      j1 = Math.floor((p[2] + reach) / CELL);
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const kk = key(i, j);
        let a = bins.get(kk);
        if (!a) bins.set(kk, (a = []));
        a.push(k);
      }
  }
  const RUN = 8,
    NR = Math.ceil(N / RUN),
    MP = new Float64Array(N * 3),
    RB = new Float64Array(NR * 6);
  for (let k = 0; k < N; k++) {
    MP[k * 3] = manta[k][0];
    MP[k * 3 + 1] = manta[k][1];
    MP[k * 3 + 2] = manta[k][2];
  }
  for (let g = 0; g < NR; g++)
    for (let a = 0; a < 3; a++) {
      let lo = Infinity,
        hi = -Infinity;
      for (let k = g * RUN; k < Math.min(N, g * RUN + RUN); k++) {
        const v = MP[k * 3 + a];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      RB[g * 6 + a] = lo;
      RB[g * 6 + 3 + a] = hi;
    }
  const runs = new Map();
  for (const [kk, list] of bins) {
    const s = [];
    for (const k of list) {
      const g = (k / RUN) | 0;
      if (s[s.length - 1] !== g) s.push(g);
    }
    runs.set(kk, Int32Array.from(s));
  }
  const cap = reach - halfSpan;
  let lastKey = -1,
    lastRuns = null;
  const mantaDepth = (x, y, z, best) => {
    const kk = key(Math.floor(x / CELL), Math.floor(z / CELL));
    if (kk !== lastKey) {
      lastKey = kk;
      lastRuns = runs.get(kk) || null;
    }
    const list = lastRuns;
    if (!list) return best;
    for (let q = 0; q < list.length; q++) {
      const g = list[q],
        o = g * 6;
      const gv = Math.max(RB[o + 1] - y, y - RB[o + 4]) - MANTA_HEAVE;
      if (gv >= best) continue;
      const gx = Math.max(RB[o] - x, x - RB[o + 3], 0),
        gz = Math.max(RB[o + 2] - z, z - RB[o + 5], 0);
      if (Math.sqrt(gx * gx + gz * gz) - halfSpan >= best + 1e-9) continue;
      for (let k = g * RUN * 3, e = Math.min(N, g * RUN + RUN) * 3; k < e; k += 3) {
        const v = Math.abs(y - MP[k + 1]) - MANTA_HEAVE;
        if (v >= best) continue;
        const dx = x - MP[k],
          dz = z - MP[k + 2];
        const h = Math.sqrt(dx * dx + dz * dz) - halfSpan;
        if (h >= best) continue;
        const dh = h > 0 ? h : 0,
          dv = v > 0 ? v : 0;
        const d = dh === 0 && dv === 0 ? Math.max(h, v) : Math.hypot(dh, dv);
        if (d < best) best = d;
      }
    }
    return best;
  };
  const mantaClearance = (x, y, z, r = 0) => Math.min(mantaDepth(x, y, z, cap), cap) - MANTA_MARGIN - r;
  const CP = new Float64Array(cam.length * 3);
  cam.forEach((p, i) => {
    CP[i * 3] = p[0];
    CP[i * 3 + 1] = p[1];
    CP[i * 3 + 2] = p[2];
  });
  const camClearance = (x, y, z, r = 0) => {
    let best = Infinity;
    for (let i = 0; i < CP.length; i += 3) {
      const d = (x - CP[i]) ** 2 + (y - CP[i + 1]) ** 2 + (z - CP[i + 2]) ** 2;
      if (d < best) best = d;
    }
    return Math.sqrt(best) - camR - r;
  };
  const clearanceIn = (b, lim) => {
    const near = [],
      L2 = (lim + camR + 0.01) ** 2;
    for (let i = 0; i < CP.length; i += 3) {
      const dx = Math.max(b[0] - CP[i], CP[i] - b[3], 0),
        dy = Math.max(b[1] - CP[i + 1], CP[i + 1] - b[4], 0),
        dz = Math.max(b[2] - CP[i + 2], CP[i + 2] - b[5], 0);
      if (dx * dx + dy * dy + dz * dz < L2) near.push(CP[i], CP[i + 1], CP[i + 2]);
    }
    const Q = Float64Array.from(near),
      top = Math.min(cap, lim + MANTA_MARGIN + 0.01);
    return (x, y, z) => {
      if (x < b[0] || y < b[1] || z < b[2] || x > b[3] || y > b[4] || z > b[5])
        return Math.min(mantaClearance(x, y, z, 0), camClearance(x, y, z, 0));
      let best = L2;
      for (let i = 0; i < Q.length; i += 3) {
        const d = (x - Q[i]) ** 2 + (y - Q[i + 1]) ** 2 + (z - Q[i + 2]) ** 2;
        if (d < best) best = d;
      }
      return Math.min(mantaDepth(x, y, z, top) - MANTA_MARGIN - 0, Math.sqrt(best) - camR - 0);
    };
  };
  const LOW_COVER_MAX = 0.2,
    CLOSE_PASS_BAND = 0.6;
  const macroClearance = (x, z) => mantaClearance(x, layout.macroHeight(x, z), z);
  const closePass = (x, z) => macroClearance(x, z) < CLOSE_PASS_BAND;
  const rockClearance = (x, y, z) => {
    const c = mantaClearance(x, y, z);
    if (c >= 0) return c;
    const mh = layout.macroHeight(x, z);
    if (y <= mh + 0.02 && mantaClearance(x, mh, z) < CLOSE_PASS_BAND) return Math.max(c, 0) + (mh - y);
    return c;
  };
  const growthClearance = (x, y, z, r, h) => {
    const c = Math.min(mantaClearance(x, y, z, r), camClearance(x, y, z, r));
    if (c >= 0 || !closePass(x, z)) return c;
    if (camClearance(x, y, z, r) < 0) return c;
    return h <= LOW_COVER_MAX ? Math.max(c, 0) : Math.min(c, -0.01);
  };
  return {
    manta,
    cam,
    camR,
    halfSpan,
    lowCoverMax: LOW_COVER_MAX,
    macroClearance,
    closePass,
    rockClearance,
    growthClearance,
    mantaMargin: MANTA_MARGIN,
    mantaHeave: MANTA_HEAVE,
    mantaRH: halfSpan + MANTA_MARGIN,
    mantaRV: MANTA_HEAVE + MANTA_MARGIN,
    anchors: layout.ANEMONE_ANCHORS,
    mantaClearance,
    camClearance,
    clearanceIn,
    clearance: (x, y, z, r = 0) => Math.min(mantaClearance(x, y, z, r), camClearance(x, y, z, r)),
    anchorClearance(x, z) {
      let best = Infinity;
      for (const a of layout.ANEMONE_ANCHORS) {
        const d = Math.hypot(x - a.x, z - a.z) - a.size * 0.6;
        if (d < best) best = d;
      }
      return best;
    },
  };
}
