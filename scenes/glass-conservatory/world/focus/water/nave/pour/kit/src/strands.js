export function analyseFall(stats, G, poolY, O) {
  const [cx, cy, cz] = stats.cdims,
    h = stats.cdx,
    A = stats.raw,
    NS = stats.NS,
    n = cx * cy * cz,
    sy = cx * cy;
  const prof = [];
  for (let j = 0; j < cy; j++) {
    let a = 0,
      f = 0;
    for (let k = 0; k < cz; k++)
      for (let i = 0; i < cx; i++) {
        const q = i + cx * (j + cy * k);
        a += A[q * 8 + 5] / NS;
        f += A[q * 8 + 4] / NS;
      }
    prof.push([f, f > 1e-6 ? a / f : 0]);
  }
  const yOf = (j) => G.origin[1] + (j + 0.5) * h;
  let amax = 0;
  prof.forEach(([f, a], j) => {
    if (yOf(j) > poolY + 0.05 && f > 0.5) amax = Math.max(amax, a);
  });
  let hitY = poolY;
  for (let j = cy - 1; j >= 0; j--) {
    const y = yOf(j);
    if (y < poolY + 0.05) break;
    if (prof[j][0] > 0.5 && prof[j][1] > Math.max(0.2, amax * 0.6)) {
      hitY = y;
      break;
    }
  }
  if (O.hitY > 0) hitY = poolY + O.hitY;
  let V = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) for (let c = 0; c < 4; c++) V[i * 4 + c] = A[i * 8 + c] / NS;
  for (let it = 0; it < 4; it++) {
    const d = new Float32Array(n * 4);
    for (let k = 0; k < cz; k++)
      for (let j = 0; j < cy; j++)
        for (let i = 0; i < cx; i++) {
          const q = i + cx * (j + cy * k);
          const nb = [
            i > 0 ? q - 1 : q,
            i < cx - 1 ? q + 1 : q,
            j > 0 ? q - cx : q,
            j < cy - 1 ? q + cx : q,
            k > 0 ? q - sy : q,
            k < cz - 1 ? q + sy : q,
          ];
          for (let c = 0; c < 4; c++) {
            let s = 2 * V[q * 4 + c];
            for (const m of nb) s += V[m * 4 + c];
            d[q * 4 + c] = s / 8;
          }
        }
    V = d;
  }
  const flow = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const w = V[i * 4 + 3];
    if (w > 1e-5) for (let c = 0; c < 3; c++) flow[i * 4 + c] = V[i * 4 + c] / w;
    flow[i * 4 + 3] = stats.flow[i * 4 + 3];
  }
  const S = [];
  const ctr = [0, 0, 0];
  let cw = 0;
  for (let i = 0; i < n; i++) {
    const j = ((i / cx) | 0) % cy,
      y = yOf(j),
      w = A[i * 8 + 5] / NS;
    if (y < poolY + 0.03 || y > hitY || w < 0.005) continue;
    const v = [flow[i * 4], flow[i * 4 + 1], flow[i * 4 + 2]],
      l = Math.hypot(...v);
    if (l < 0.5) continue;
    S.push([v[0] / l, v[1] / l, v[2] / l, w]);
    ctr[0] += (G.origin[0] + (i % cx) * h) * w;
    ctr[1] += y * w;
    ctr[2] += (G.origin[2] + ((i / sy) | 0) * h) * w;
    cw += w;
  }
  let c1 = [0, -1, 0],
    c2 = [0.7, -0.7, 0];
  if (S.length > 10) {
    const mean = (arr) => {
      const m = [0, 0, 0];
      for (const s of arr) for (let c = 0; c < 3; c++) m[c] += s[c] * s[3];
      const l = Math.hypot(...m) || 1;
      return m.map((x) => x / l);
    };
    const sorted = S.slice().sort((a, b) => a[1] - b[1]);
    c1 = sorted[Math.floor(S.length * 0.2)].slice(0, 3);
    c2 = sorted[Math.floor(S.length * 0.8)].slice(0, 3);
    for (let it = 0; it < 8; it++) {
      const g1 = [],
        g2 = [];
      const dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      for (const s of S) (dt(s, c1) > dt(s, c2) ? g1 : g2).push(s);
      if (g1.length) c1 = mean(g1);
      if (g2.length) c2 = mean(g2);
    }
  }
  const mc = O.viewDir;
  if (mc) {
    const flat = (a) => {
      const d = a[0] * mc[0] + a[1] * mc[1] + a[2] * mc[2];
      const r = a.map((x, i) => x - mc[i] * d);
      const l = Math.hypot(...r);
      return l > 0.2 ? r.map((x) => x / l) : null;
    };
    const down = flat([0, -1, 0]) || [0, -1, 0];
    c1 = flat(c1) || down;
    c2 = flat(c2) || down;
  }
  return { hitY, flow, axes: [c1, c2], center: cw > 0 ? ctr.map((x) => x / cw) : [0, 0, 0] };
}

export function meanSplats(stats, G, poolY, hitY, spacing, count, viewDir, steep) {
  const [cx, cy, cz] = stats.cdims,
    h = stats.cdx,
    A = stats.raw,
    NS = stats.NS,
    n = cx * cy * cz;
  let s = 99;
  const R = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  const cdf = new Float64Array(n);
  let tot = 0;
  for (let i = 0; i < n; i++) {
    const y = G.origin[1] + ((((i / cx) | 0) % cy) + 0.5) * h,
      f = A[i * 8 + 4] / NS;
    if (y > poolY + 0.02 && y < hitY && f > 0.08) tot += f;
    cdf[i] = tot;
  }
  const data = new Float32Array(Math.max(count, 1) * 12);
  let made = 0;
  if (tot > 0)
    for (; made < count; made++) {
      const r = ((made + R()) / count) * tot;
      let a = 0,
        b = n - 1;
      while (a < b) {
        const c = (a + b) >> 1;
        if (cdf[c] < r) a = c + 1;
        else b = c;
      }
      const i = a % cx,
        j = ((a / cx) | 0) % cy,
        k = (a / (cx * cy)) | 0,
        w = A[a * 8 + 3] || 1;
      data.set(
        [
          G.origin[0] + (i + R()) * h,
          G.origin[1] + (j + R()) * h,
          G.origin[2] + (k + R()) * h,
          0.011,
          A[a * 8] / w,
          A[a * 8 + 1] / w,
          A[a * 8 + 2] / w,
          2.2,
          A[a * 8 + 5] / A[a * 8 + 4],
          (tot * h ** 3) / count / spacing ** 3,
          1,
          0,
        ],
        made * 12,
      );
    }
  const d = viewDir,
    up = [0, 1, 0];
  const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const nz = (a) => {
    const l = Math.hypot(...a);
    return a.map((x) => x / l);
  };
  const r1 = nz(cr(d, up)),
    r2 = cr(r1, d),
    bins = new Map();
  for (let i = 0; i < n; i++) {
    const x = (i % cx) * h,
      y = (((i / cx) | 0) % cy) * h,
      z = ((i / (cx * cy)) | 0) * h,
      f = A[i * 8 + 4] / NS;
    if (
      G.origin[1] + y < poolY + 0.04 ||
      (hitY > poolY + 0.25 && G.origin[1] + y > Math.min(hitY - 0.08, poolY + 0.3)) ||
      f < 0.005
    )
      continue;
    const a = A[i * 8 + 5] / A[i * 8 + 4],
      key =
        Math.round((x * r1[0] + y * r1[1] + z * r1[2]) / h) * 1000 +
        Math.round((x * r2[0] + y * r2[1] + z * r2[2]) / h);
    bins.set(key, (bins.get(key) || 0) + f * a * a * h);
  }
  const ws = [...bins.values()].filter((v) => v > 0).sort((a, b) => a - b),
    sum = ws.reduce((a, b) => a + b, 0);
  let acc = 0,
    M = 0;
  for (const v of ws) {
    acc += v;
    if (acc >= sum / 2) {
      M = v;
      break;
    }
  }
  return { data, count: made, M };
}
