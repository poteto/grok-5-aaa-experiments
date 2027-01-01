export const SHEET_RES = 512;
export const SHEET_MIPS = 7;

export const FADE_LO = 4.5,
  FADE_HI = 8;

export function buildSheet(o) {
  const S = o.segs,
    n = S.length / 6;
  let x0 = 1e9,
    y0 = 1e9,
    x1 = -1e9,
    y1 = -1e9;
  for (let i = 0; i < n; i++) {
    const k = i * 6,
      r = Math.max(S[k + 4], S[k + 5]);
    x0 = Math.min(x0, S[k] - r, S[k + 2] - r);
    x1 = Math.max(x1, S[k] + r, S[k + 2] + r);
    y0 = Math.min(y0, S[k + 1] - r, S[k + 3] - r);
    y1 = Math.max(y1, S[k + 1] + r, S[k + 3] + r);
  }
  const ext = Math.max(x1 - x0, y1 - y0) * 1.08;
  const ex = o.fit ? Math.max((x1 - x0) * 1.08, ext * 0.6) : ext,
    ey = o.fit ? Math.max((y1 - y0) * 1.08, ext * 0.6) : ext;
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2;
  x0 = cx - ex / 2;
  y0 = cy - ey / 2;
  const N = SHEET_RES,
    inv = N / ex,
    invY = N / ey,
    invR = (inv + invY) / 2;
  const cov = new Float32Array(N * N),
    vein = o.vein ? new Float32Array(N * N) : null;
  for (let i = 0; i < n; i++) {
    const k = i * 6;
    const ax = (S[k] - x0) * inv,
      ay = (S[k + 1] - y0) * invY,
      bx = (S[k + 2] - x0) * inv,
      by = (S[k + 3] - y0) * invY;
    const ra = S[k + 4] * invR,
      rb = S[k + 5] * invR,
      rm = Math.max(ra, rb, 0.5) + 0.5,
      vw = vein ? o.vein[i] : 0;
    const dx = bx - ax,
      dy = by - ay,
      il = 1 / Math.max(dx * dx + dy * dy, 1e-9);
    const i0 = Math.max(0, Math.floor(Math.min(ax, bx) - rm)),
      i1 = Math.min(N - 1, Math.floor(Math.max(ax, bx) + rm));
    const j0 = Math.max(0, Math.floor(Math.min(ay, by) - rm)),
      j1 = Math.min(N - 1, Math.floor(Math.max(ay, by) + rm));
    for (let j = j0; j <= j1; j++)
      for (let q = i0; q <= i1; q++) {
        const px = q + 0.5 - ax,
          py = j + 0.5 - ay;
        let t = (px * dx + py * dy) * il;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - dx * t,
          ey = py - dy * t;
        const r = ra + (rb - ra) * t,
          w = r > 0.5 ? r : 0.5;
        let c = w + 0.5 - Math.sqrt(ex * ex + ey * ey);
        if (c <= 0) continue;
        c = (c > 1 ? 1 : c) * (r / w);
        const id = j * N + q;
        if (c > cov[id]) cov[id] = c;
        if (vw > 0 && c * vw > vein[id]) vein[id] = c * vw;
      }
  }
  const mips = [];
  let cur = cov,
    R = N;
  for (let l = 0; l < SHEET_MIPS; l++) {
    const b = new Uint8Array(R * R);
    for (let i = 0; i < b.length; i++) b[i] = Math.round(cur[i] * 255);
    mips.push(b);
    if (l === SHEET_MIPS - 1) break;
    const h = R >> 1,
      nx = new Float32Array(h * h);
    for (let j = 0; j < h; j++)
      for (let q = 0; q < h; q++) {
        const a = j * 2 * R + q * 2;
        nx[j * h + q] = 0.25 * (cur[a] + cur[a + 1] + cur[a + R] + cur[a + R + 1]);
      }
    cur = nx;
    R = h;
  }
  const veinMips = vein ? veinChain(cov, vein) : null;
  const G = 16,
    occ = new Uint8Array(G * G);
  const mid = mips[3],
    MR = N >> 3;
  for (let j = 0; j < MR; j++)
    for (let q = 0; q < MR; q++)
      if (mid[j * MR + q] > 0) {
        const gi = Math.floor((q * G) / MR),
          gj = Math.floor((j * G) / MR);
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            const u = gi + a,
              v = gj + b;
            if (u >= 0 && v >= 0 && u < G && v < G) occ[v * G + u] = 1;
          }
      }
  const verts = [],
    idx = [],
    vid = new Int32Array((G + 1) * (G + 1)).fill(-1);
  const e = (ext / G) * 0.5;
  const vert = (i, j) => {
    const id = j * (G + 1) + i;
    if (vid[id] >= 0) return vid[id];
    const x = x0 + (i / G) * ex,
      y = y0 + (j / G) * ey;
    const p = o.map(x, y),
      pa = o.map(x + e, y),
      pb = o.map(x, y + e);
    const ux = pa[0] - p[0],
      uy = pa[1] - p[1],
      uz = pa[2] - p[2],
      vx = pb[0] - p[0],
      vy = pb[1] - p[1],
      vz = pb[2] - p[2];
    const nn = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx],
      l = Math.hypot(...nn) || 1;
    const sk = o.skin(x, y),
      at = o.attr ? o.attr(x, y) : {};
    vid[id] = verts.length;
    verts.push({
      p,
      n: nn.map((c) => c / l),
      uv: [i / G, j / G],
      node: sk.node,
      node2: sk.node2 ?? sk.node,
      w: sk.w || 0,
      along: Math.min(1, Math.max(0, at.along ?? 0.5)),
      ao: at.ao ?? 1,
      var: at.var ?? 0.5,
      radMM: at.radMM ?? 2,
    });
    return vid[id];
  };
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) {
      if (!occ[j * G + i]) continue;
      const a = vert(i, j),
        b = vert(i + 1, j),
        c = vert(i + 1, j + 1),
        d = vert(i, j + 1);
      idx.push(a, b, c, a, c, d);
    }
  return { verts, idx, mips, vein: veinMips, spacing: o.spacing };
}

function veinChain(cov, vein) {
  const out = [];
  let c = cov,
    v = vein,
    R = SHEET_RES;
  for (let l = 0; l < SHEET_MIPS; l++) {
    const b = new Uint8Array(R * R);
    for (let j = 0; j < R; j++)
      for (let q = 0; q < R; q++) {
        const k = j * R + q;
        let sc = c[k],
          sv = v[k];
        if (sc < 0.05 && j > 0 && q > 0 && j < R - 1 && q < R - 1)
          for (const d of [-1, 1, -R, R]) {
            sc += c[k + d];
            sv += v[k + d];
          }
        if (sc > 0.002) b[k] = Math.round(Math.min(1, sv / sc) * 255);
      }
    out.push(b);
    const h = R >> 1,
      nc = new Float32Array(h * h),
      nv = new Float32Array(h * h);
    for (let j = 0; j < h; j++)
      for (let q = 0; q < h; q++) {
        const a = j * 2 * R + q * 2;
        nc[j * h + q] = 0.25 * (c[a] + c[a + 1] + c[a + R] + c[a + R + 1]);
        nv[j * h + q] = 0.25 * (v[a] + v[a + 1] + v[a + R] + v[a + R + 1]);
      }
    c = nc;
    v = nv;
    R = h;
  }
  return out;
}

export function sheetFade(pitchPx) {
  const t = Math.min(1, Math.max(0, (pitchPx - FADE_LO) / (FADE_HI - FADE_LO)));
  return 1 - t * t * (3 - 2 * t);
}

export function bakeMips(cov) {
  const mips = [];
  let cur = cov,
    R = SHEET_RES;
  for (let l = 0; l < SHEET_MIPS; l++) {
    const b = new Uint8Array(R * R);
    for (let i = 0; i < b.length; i++) b[i] = Math.round(Math.min(1, Math.max(0, cur[i])) * 255);
    mips.push(b);
    if (l === SHEET_MIPS - 1) break;
    const h = R >> 1,
      nx = new Float32Array(h * h);
    for (let j = 0; j < h; j++)
      for (let q = 0; q < h; q++) {
        const a = j * 2 * R + q * 2;
        nx[j * h + q] = 0.25 * (cur[a] + cur[a + 1] + cur[a + R] + cur[a + R + 1]);
      }
    cur = nx;
    R = h;
  }
  return mips;
}

export function drawSeg(cov, ax, ay, bx, by, ra, rb, alpha = 1, soft = 1) {
  const N = SHEET_RES,
    rm = Math.max(ra, rb, 0.5) + soft;
  const dx = bx - ax,
    dy = by - ay,
    il = 1 / Math.max(dx * dx + dy * dy, 1e-9);
  const i0 = Math.max(0, Math.floor(Math.min(ax, bx) - rm)),
    i1 = Math.min(N - 1, Math.floor(Math.max(ax, bx) + rm));
  const j0 = Math.max(0, Math.floor(Math.min(ay, by) - rm)),
    j1 = Math.min(N - 1, Math.floor(Math.max(ay, by) + rm));
  for (let j = j0; j <= j1; j++)
    for (let q = i0; q <= i1; q++) {
      const px = q + 0.5 - ax,
        py = j + 0.5 - ay;
      const t = Math.min(1, Math.max(0, (px * dx + py * dy) * il));
      const ex = px - dx * t,
        ey = py - dy * t,
        r = ra + (rb - ra) * t,
        w = Math.max(r, 0.5);
      const c = Math.min(1, (w - Math.sqrt(ex * ex + ey * ey)) / soft + 0.5);
      if (c > 0) {
        const id = j * N + q;
        cov[id] = 1 - (1 - cov[id]) * (1 - c * (r / w) * alpha);
      }
    }
}
