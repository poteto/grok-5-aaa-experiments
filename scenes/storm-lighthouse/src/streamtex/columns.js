export const COLUMNS_STRAIGHT = true;
export const COLUMN_FACES = [
  {
    name: 'buttress right of the high cliff',
    shot: 0,
    o: [50, 10.5, -46.5],
    n: [0.25, -0.968],
    a: 9,
    b: 8,
    z: 11,
    w: 3.1,
    lean: 0.12,
    d: 1.8,
    seed: 3,
  },
  {
    name: 'wall below the cottage',
    shot: 0,
    o: [29, 9, -40],
    n: [0.349, -0.937],
    a: 9.5,
    b: 7.5,
    z: 11,
    w: 3.5,
    lean: -0.1,
    d: 1.8,
    seed: 8,
  },
  {
    name: 'wall below the tower',
    shot: 0,
    o: [8, 9, -46],
    n: [0.458, -0.889],
    a: 7.5,
    b: 7,
    z: 12,
    w: 2.9,
    lean: 0.18,
    d: 1.7,
    seed: 14,
  },
  {
    name: 'left end of the high cliff',
    shot: 0,
    o: [73, 13, -36],
    n: [0.109, -0.994],
    a: 9,
    b: 8,
    z: 10,
    w: 3.4,
    lean: -0.14,
    d: 1.7,
    seed: 21,
  },
  {
    name: 'middle of the high cliff',
    shot: 0,
    o: [62, 12.5, -41.5],
    n: [0.176, -0.984],
    a: 7,
    b: 8,
    z: 10,
    w: 3.4,
    lean: 0.08,
    d: 1.7,
    seed: 27,
  },
  {
    name: 'cove wall right of the pier',
    shot: 1,
    o: [44, 10, 1],
    n: [-0.667, 0.745],
    a: 9,
    b: 7.5,
    z: 11,
    w: 3.0,
    lean: 0.12,
    d: 1.8,
    seed: 5,
  },
  {
    name: 'right shoulder of the cove wall',
    shot: 1,
    o: [64, 10, 5],
    n: [-0.729, 0.685],
    a: 10,
    b: 9,
    z: 11,
    w: 3.5,
    lean: -0.12,
    d: 1.8,
    seed: 11,
  },
  {
    name: 'wall left of the tower',
    shot: 1,
    o: [-11, 8.5, 2],
    n: [-0.46, 0.888],
    a: 8,
    b: 6.5,
    z: 12,
    w: 2.9,
    lean: 0.14,
    d: 1.7,
    seed: 17,
  },
  {
    name: 'wall at the foot of the tower',
    shot: 1,
    o: [3, 10, 2],
    n: [-0.524, 0.852],
    a: 7,
    b: 6,
    z: 10,
    w: 3.0,
    lean: -0.1,
    d: 1.7,
    seed: 31,
  },
  {
    name: 'west end of the cove shore',
    shot: 1,
    o: [-23, 7, -1],
    n: [-0.391, 0.92],
    a: 6.5,
    b: 6.5,
    z: 10,
    w: 2.9,
    lean: 0.1,
    d: 1.7,
    seed: 36,
  },
];
export const COL_W = 256,
  COL_H = 256,
  COL_AO = 0.8;

const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const nrm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};
function rng(seed) {
  let s = Math.imul(seed, 2654435761) >>> 0 || 1;
  const f = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (a, b) => a + (b - a) * f();
  f.s = () => f() * 2 - 1;
  return f;
}
export function faceFrame(F) {
  const n = nrm([F.n[0], 0, F.n[1]]);
  const u = [n[2], 0, -n[0]];
  return { n, u };
}

function carve(F) {
  /*straightPrisms*/
  const R = rng(F.seed),
    W = COL_W,
    H = COL_H,
    N = W * H;
  const sx = (2 * F.a) / W,
    sy = (2 * F.b) / H;
  const h = new Float32Array(N),
    m = new Float32Array(N),
    tone = new Float32Array(N),
    tread = new Float32Array(N);
  const D = F.d * 0.55,
    cove = F.shot === 1;
  const ph = R.r(0, 6),
    cx = F.a * R.s() * 0.08,
    cy = F.b * R.s() * 0.06;
  const inside = (x, y) => {
    const ex = (x - cx) / (F.a * 0.9),
      ey = (y - cy) / (F.b * 0.92);
    const an = Math.atan2(ey, ex);
    return (
      Math.pow(Math.abs(ex) ** 3 + Math.abs(ey) ** 3, 1 / 3) +
      0.14 * Math.sin(an * 2 + ph) +
      0.1 * Math.sin(an * 3 + ph * 2) -
      0.1
    );
  };
  const plan =
    { 3: [1, 2, 0, 3, 1], 21: [1, 0, 2, 3, 1], 27: [2, 1, 0, 1, 3], 11: [1, 0, 3, 2, 1, 3], 5: [2, 3, 1, 0, 3] }[
      F.seed
    ] ||
    (cove
      ? [
          [1, 0, 3, 2, 3],
          [2, 3, 0, 1, 3],
        ][F.seed % 2]
      : [
          [1, 0, 2, 3, 1],
          [2, 0, 1, 3, 0],
          [0, 1, 2, 3, 1],
          [1, 2, 0, 1, 3],
        ][F.seed % 4]);
  const lean = F.lean * 0.6;
  const cols = [];
  let x = -F.a * 1.3,
    nth = 0,
    gi = 0;
  while (x < F.a * 1.3) {
    const seen = x > -F.a * 0.95;
    const kind = seen ? plan[nth++ % plan.length] : 1;
    const cnt =
      kind === 0
        ? 3 + Math.floor(R() * 3)
        : kind === 1
          ? 2 + Math.floor(R() * 2)
          : 1 + (kind === 2 && R() < 0.4 ? 1 : 0);
    const gw =
      F.w * (kind === 0 ? R.r(0.5, 0.62) : kind === 1 ? R.r(0.8, 1.05) : kind === 2 ? R.r(1.25, 1.5) : R.r(0.8, 1.3));
    const g = {
      kind,
      out: (gi++ % 2 ? -1 : 1) * R.r(0.15, 0.4) * D,
      tone: R.s() * 0.6,
      seg: kind === 0 ? R.r(2.4, 3.6) : kind === 2 ? R.r(0.8, 1.3) : R.r(1.2, 2.2),
      top: F.b * (cove ? R.r(0.2, 0.9) : R.r(0.5, 1.0)),
      bot: -F.b * (cove ? R.r(0.4, 0.95) : R.r(0.6, 1.0)),
      brk: R.r(-F.b * 0.4, F.b * 0.4),
      brkD: R.r(0.2, 0.45) * D * (R() < 0.75 ? 1 : -0.6),
      stair: R.s() * 0.8,
    };
    for (let k = 0; k < cnt; k++) {
      const w = Math.max(1.3, Math.min(F.w * 1.8, gw * (kind === 0 ? R.r(0.85, 1.15) : R.r(0.75, 1.3))));
      const c = {
        x0: x,
        w,
        g,
        kind,
        out: g.out + R.s() * 0.18 * D,
        segs: [],
        first: k === 0,
        tone: g.tone + R.s() * 0.3,
      };
      const dep = Math.min(w, 3.6) * 0.4 * D;
      const pick = R(),
        turn = R.s() * 0.5;
      if (pick < 0.55) {
        const r = R.r(0.3, 0.7);
        c.prof = [
          [0, -dep * (0.8 - turn)],
          [r, 0],
          [1, -dep * (0.8 + turn)],
        ];
      } else {
        const r1 = R.r(0.2, 0.32),
          r2 = R.r(0.68, 0.8);
        c.prof = [
          [0, -dep * 0.8],
          [r1, dep * turn * 0.3],
          [r2, -dep * turn * 0.3],
          [1, -dep * 0.8],
        ];
      }
      const L = Math.min(Math.max(w, 1.6) * g.seg, 8);
      const top = g.top + (k - cnt / 2) * g.stair + R.s() * 0.7,
        bot = g.bot + R.s() * 0.8;
      const brk = g.brk + R.s() * 0.6;
      let y = -F.b * 1.3 - R.r(0, 2),
        step = 0;
      while (y < F.b * 1.3) {
        let len = L * (R() < 0.2 ? R.r(0.45, 0.65) : 0.8 + 1.0 * R());
        if (y < brk - 1 && y + len > brk - 0.8) len = brk - y;
        const my = y + len / 2,
          mx = x + w / 2 + lean * my;
        step = cl(step * 0.5 + R.s() * 0.25 * D, -0.3 * D, 0.3 * D);
        const gone = R() < 0.06;
        c.segs.push({
          y0: y,
          y1: y + len,
          on:
            kind !== 3 &&
            Math.min(y + len, top) - Math.max(y, bot) > Math.min(len * 0.5, 1.5) &&
            inside(mx, cl(my, -F.b * 0.6, F.b * 0.6)) < 1.1,
          out: c.out + step + (my > brk ? -g.brkD : 0) - (gone ? 0.45 * D : 0),
          tilt: R.s() * 0.12,
          yaw: R.s() * 0.06,
          pitch: R.s() * 0.02,
          chip: R() < 0.35 ? [R() < 0.5 ? 0 : 1, R() < 0.7 ? 1 : 0, R.r(0.2, 0.4)] : null,
          tone: c.tone + R.s() * 0.15,
        });
        y += len;
      }
      const i0 = c.segs.findIndex((s) => s.on),
        i1 = c.segs.findLastIndex((s) => s.on);
      if (i0 >= 0) for (let i = i0; i <= i1; i++) c.segs[i].on = true;
      cols.push(c);
      x += w;
    }
  }
  const bnd = cols.map((c) => ({ x: c.x0, lean, open: c.first ? R.r(0.14, 0.24) : R.r(0.07, 0.12) }));
  bnd.push({ x, lean, open: 0.15 });
  const prof = (P, t) => {
    for (let i = 1; i < P.length; i++)
      if (t <= P[i][0]) {
        const a = P[i - 1],
          b = P[i];
        return a[1] + (b[1] - a[1]) * ((t - a[0]) / (b[0] - a[0]));
      }
    return P[P.length - 1][1];
  };
  const segY = (c, k, t) => c.segs[k].y0 + c.segs[k].tilt * (t - 0.5) * c.w;
  for (let j = 0; j < H; j++) {
    const y = (j + 0.5) * sy - F.b,
      off = lean * y;
    let i = 0;
    for (let q = 0; q < W; q++) {
      const X = (q + 0.5) * sx - F.a - off;
      while (i < cols.length - 1 && X > bnd[i + 1].x) i++;
      const c = cols[i],
        cw = c.w,
        xl = cl(X - c.x0, 0, cw),
        xr = cw - xl,
        t = xl / cw;
      let k = 0;
      while (k < c.segs.length - 1 && y > segY(c, k + 1, t)) k++;
      const S = c.segs[k],
        A = c.segs[k + 1],
        B = c.segs[k - 1],
        o = j * W + q;
      if (!S.on) continue;
      const yb = y - segY(c, k, t),
        yt = A ? segY(c, k + 1, t) - y : 9,
        len = yb + yt;
      let v = S.out + prof(c.prof, t) - S.yaw * (t - 0.5) * cw + S.pitch * (yb - len / 2);
      const wl = bnd[i].open,
        wr = bnd[i + 1].open;
      v -= (Math.max(0, 1 - xl / wl) * wl + Math.max(0, 1 - xr / wr) * wr) * 1.6;
      const back = A && A.on ? S.out - A.out : 0.4 * D;
      let tr = 0;
      if (back > 0.05) {
        const tw = Math.min(len * 0.25, 0.15 + back * 0.8);
        if (yt < tw) {
          const f = 1 - yt / tw;
          v -= f * tw;
          tr = ss(0, 0.3, f) * 0.8;
        }
      } else if (yt < 0.08) v -= (1 - yt / 0.08) * 0.08;
      const hang = B && B.on ? S.out - B.out : 0;
      if (hang > 0.05 && yb < 0.2) v -= (1 - yb / 0.2) * 0.2;
      else if (yb < 0.08) v -= (1 - yb / 0.08) * 0.08;
      if (S.chip) {
        const cxp = S.chip[0] ? xr : xl,
          cyp = S.chip[1] ? yt : yb,
          r = S.chip[2] * Math.min(cw, len) * 1.2;
        const e = r - (cxp + cyp * 0.8);
        if (e > 0) {
          v -= e * 0.7;
          if (S.chip[1]) tr = Math.max(tr, 0.4);
        }
      }
      h[o] = v;
      m[o] = 1;
      tone[o] = S.tone;
      tread[o] = tr;
    }
  }
  let s = 0,
    c = 0;
  for (let i = 0; i < N; i++)
    if (m[i]) {
      s += h[i];
      c++;
    }
  const mean = c ? s / c : 0;
  for (let i = 0; i < N; i++) if (m[i]) h[i] = cl(h[i] - mean, -2, 2);
  return { h, m, tone, tread, sx, sy };
}

function blur(a, W, H, r) {
  const A = new Float32Array(a),
    B = new Float32Array(a.length),
    acc = new Float64Array(W),
    n = 2 * r + 1;
  const cx = (i) => (i < 0 ? 0 : i >= W ? W - 1 : i),
    cy = (i) => (i < 0 ? 0 : i >= H ? H - 1 : i) * W;
  for (let it = 0; it < 2; it++) {
    for (let j = 0; j < H; j++) {
      const o = j * W;
      let s = 0;
      for (let i = -r; i <= r; i++) s += A[o + cx(i)];
      for (let i = 0; i < W; i++) {
        B[o + i] = s / n;
        const p = i + r + 1,
          m = i - r;
        s += A[o + (p >= W ? W - 1 : p)] - A[o + (m < 0 ? 0 : m)];
      }
    }
    acc.fill(0);
    for (let i = -r; i <= r; i++) {
      const o = cy(i);
      for (let x = 0; x < W; x++) acc[x] += B[o + x];
    }
    for (let i = 0; i < H; i++) {
      const o = i * W,
        p = cy(i + r + 1),
        m = cy(i - r);
      for (let x = 0; x < W; x++) {
        const s = acc[x];
        A[o + x] = s / n;
        acc[x] = s + (B[p + x] - B[m + x]);
      }
    }
  }
  return A;
}

let shared = null;
export const sharedColumns = () => (shared ||= bakeColumns());

function bakeEarly() {
  if (
    typeof document === 'undefined' ||
    typeof Worker === 'undefined' ||
    !COLUMN_FACES.length ||
    !/\/columns\.js$/.test(import.meta.url)
  )
    return;
  const parts = Math.min(4, COLUMN_FACES.length),
    got = new Array(COLUMN_FACES.length),
    ws = [];
  const stop = () => {
    for (const w of ws) w.terminate();
    ws.length = 0;
  };
  let left = parts;
  try {
    for (let p = 0; p < parts; p++) {
      const idx = COLUMN_FACES.map((_, i) => i).filter((i) => i % parts === p);
      const w = new Worker(import.meta.url, { type: 'module', name: 'sxColumns' });
      ws.push(w);
      w.onerror = (e) => {
        e.preventDefault?.();
        stop();
      };
      w.onmessage = ({ data }) => {
        idx.forEach((i, k) => {
          got[i] = { ...COLUMN_FACES[i], ...data[k] };
        });
        if (--left === 0) {
          stop();
          shared ||= got;
        }
      };
      w.postMessage(idx);
    }
  } catch {
    stop();
  }
}
if (typeof WorkerGlobalScope !== 'undefined' && globalThis.name === 'sxColumns') {
  globalThis.onmessage = ({ data }) => {
    const out = bakeColumns(data.map((i) => COLUMN_FACES[i]));
    globalThis.postMessage(out, [
      ...new Set(
        out.flatMap((F) =>
          Object.values(F)
            .filter((v) => ArrayBuffer.isView(v))
            .map((v) => v.buffer),
        ),
      ),
    ]);
  };
} else bakeEarly();
export function bakeColumns(faces = COLUMN_FACES) {
  const W = COL_W,
    H = COL_H,
    N = W * H;
  return faces.map((F) => {
    const { n, u } = faceFrame(F),
      C = carve(F),
      { h, m, sx, sy } = C;
    const fill = blur(h, W, H, 12),
      cov = blur(m, W, H, 12);
    const hf = new Float32Array(N);
    for (let i = 0; i < N; i++) hf[i] = m[i] ? h[i] : cov[i] > 0.02 ? fill[i] / cov[i] : 0;
    const at = (x, y) => hf[(y < 0 ? 0 : y >= H ? H - 1 : y) * W + (x < 0 ? 0 : x >= W ? W - 1 : x)];
    const gx = new Float32Array(N),
      gy = new Float32Array(N),
      ao = new Float32Array(N);
    const b1 = blur(hf, W, H, Math.max(1, Math.round(0.5 / sx))),
      b2 = blur(hf, W, H, Math.max(2, Math.round(2.5 / sx)));
    const up = new Int32Array(8),
      upD = new Float64Array(8);
    for (let k = 1; k <= 8; k++) {
      upD[k - 1] = k * 0.4;
      up[k - 1] = Math.round(upD[k - 1] / sy);
    }
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x,
          v = hf[i];
        gx[i] = cl((at(x + 1, y) - at(x - 1, y)) / (2 * sx), -2.5, 2.5);
        gy[i] = cl((at(x, y + 1) - at(x, y - 1)) / (2 * sy), -2.5, 2.5);
        let over = 0;
        for (let k = 0; k < 8; k++) {
          let yy = y + up[k];
          if (yy >= H) yy = H - 1;
          const e = (hf[yy * W + x] - v) / upD[k];
          if (e > over) over = e;
        }
        ao[i] = cl(
          1 -
            Math.max(0, b1[i] - v) * 1.3 -
            Math.max(0, b2[i] - v) * 0.8 -
            Math.max(0, -v - 0.2) * 0.3 -
            cl(over - 0.2) * 0.5,
        );
      }
    const mb = blur(m, W, H, 4);
    const mask = new Float32Array(N);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x,
          e = Math.min(x, W - 1 - x, y, H - 1 - y) / 10;
        mask[i] = ss(0.2, 0.8, mb[i]) * cl(e);
      }
    let w = 0,
      mx = 0,
      my = 0,
      ma = 0;
    for (let i = 0; i < N; i++) {
      w += mask[i];
      mx += gx[i] * mask[i];
      my += gy[i] * mask[i];
      ma += ao[i] * mask[i];
    }
    if (w > 0)
      for (let i = 0; i < N; i++) {
        gx[i] -= mx / w;
        gy[i] -= my / w;
        ao[i] = cl(ao[i] + COL_AO - ma / w);
      }
    return { ...F, n, u, W, H, h: hf, mask, gx, gy, ao, tone: C.tone, tread: C.tread };
  });
}

export function columnHeight(bake, x, y, z) {
  for (const F of bake) {
    const rx = x - F.o[0],
      ry = y - F.o[1],
      rz = z - F.o[2];
    const a = rx * F.u[0] + rz * F.u[2],
      d = rx * F.n[0] + rz * F.n[2];
    if (Math.abs(a) >= F.a || Math.abs(ry) >= F.b || Math.abs(d) >= F.z) continue;
    const i =
      Math.min(F.H - 1, Math.floor(((ry + F.b) / (2 * F.b)) * F.H)) * F.W +
      Math.min(F.W - 1, Math.floor(((a + F.a) / (2 * F.a)) * F.W));
    const k = F.mask[i] * (1 - ss(F.z * 0.75, F.z, Math.abs(d)));
    if (k > 0) return { h: F.h[i] * k, mask: k, face: F };
  }
  return { h: 0, mask: 0, face: null };
}

export function packColumns(bake, cap = bake.length) {
  const W = COL_W,
    H = COL_H,
    N = W * H,
    out = new Uint8Array(Math.max(1, cap) * 2 * N * 4);
  const q = (v) => Math.round(cl(v) * 255),
    sg = (v) => q(0.5 + 0.5 * Math.sign(v) * Math.sqrt(Math.min(1, Math.abs(v) / 2.5)));
  bake.forEach((F, f) => {
    const { gx, gy, ao, mask, tone, tread, h } = F,
      a0 = f * 2 * N * 4,
      b0 = a0 + N * 4;
    for (let i = 0, a = a0, b = b0; i < N; i++, a += 4, b += 4) {
      out[a] = sg(gx[i]);
      out[a + 1] = sg(gy[i]);
      out[a + 2] = q(ao[i]);
      out[a + 3] = q(mask[i]);
      out[b] = 255;
      out[b + 1] = q(tone[i] * 0.5 + 0.5);
      out[b + 2] = q(tread[i]);
      out[b + 3] = q(h[i] / 6 + 0.5);
    }
  });
  return out;
}

export function columnsTexture(device, bake, cap = bake.length, tex = null) {
  const W = COL_W,
    H = COL_H,
    L = Math.max(1, cap) * 2,
    mips = 5;
  tex ||= device.createTexture({
    label: 'sxCols',
    size: [W, H, L],
    format: 'rgba8unorm',
    mipLevelCount: mips,
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  let d = packColumns(bake, cap),
    w = W,
    h = H;
  for (let k = 0; k < mips; k++) {
    device.queue.writeTexture({ texture: tex, mipLevel: k }, d, { bytesPerRow: w * 4, rowsPerImage: h }, [w, h, L]);
    if (k === mips - 1) break;
    const o = new Uint8Array(d.length / 4),
      w2 = w / 2,
      rw = w * 4;
    for (let y = 0, p = 0; y < (h / 2) * L; y++)
      for (let x = 0, i = y * 2 * rw; x < w2; x++, i += 4)
        for (let c = 0; c < 4; c++, i++) o[p++] = (d[i] + d[i + 4] + d[i + rw] + d[i + rw + 4] + 2) >> 2;
    d = o;
    w = w2;
    h /= 2;
  }
  return tex;
}

export const SX_COLW = 3.2;
export function columnsWGSL(faces = COLUMN_FACES, { tex = 'sxCols', samp = 'sampClamp', prefix = 'sxCol' } = {}) {
  const f = (v) => (+v).toFixed(4),
    v3 = (a) => `vec3f(${a.map(f).join(', ')})`;
  const list = faces
    .map((F, i) => {
      const n = faceFrame(F).n;
      return `  if (o.k <= 0.0) { o = sxColAt(P, fp, ${i}, ${v3(F.o)}, vec2f(${f(n[0])}, ${f(n[2])}), vec3f(${f(F.a)}, ${f(F.b)}, ${f(F.z)}), ${F.shot}.0); }`;
    })
    .join('\n');
  return /* wgsl */ `
struct SxCol { k: f32, n0: vec3f, n: vec3f, ao: f32, sh: f32, tone: f32, tread: f32, h: f32, shot: f32 };
fn sxColNone() -> SxCol { return SxCol(0.0, vec3f(0, 0, 1), vec3f(0, 0, 1), 1.0, 1.0, 0.0, 0.0, 0.0, 0.0); }
fn sxColAt(P: vec3f, fp: f32, i: i32, o: vec3f, n: vec2f, e: vec3f, shot: f32) -> SxCol {
  var c = sxColNone();
  let r = P - o; let u = vec2f(n.y, -n.x);
  let q = vec3f(dot(r.xz, u), r.y, dot(r.xz, n));
  if (any(abs(q) >= e)) { return c; }
  let uv = q.xy / e.xy * 0.5 + 0.5;
  let lod = max(log2(fp / (2.0 * e.x / ${COL_W}.0)) - 0.7, 0.0);
  let A = textureSampleLevel(${tex}, ${samp}, uv, i * 2, lod);
  if (A.w <= 0.0) { return c; }
  let B = textureSampleLevel(${tex}, ${samp}, uv, i * 2 + 1, lod);
  let s = A.xy * 2.0 - 1.0; let g = s * abs(s) * 2.5;
  c.k = A.w * (1.0 - smoothstep(e.z * 0.75, e.z, abs(q.z)));
  c.n0 = vec3f(n.x, 0.0, n.y);
  c.n = normalize(c.n0 - vec3f(u.x, 0.0, u.y) * g.x - vec3f(0.0, g.y, 0.0));
  c.ao = A.z; c.sh = B.x; c.tone = B.y * 2.0 - 1.0; c.tread = B.z; c.h = (B.w - 0.5) * 6.0; c.shot = shot;
  return c;
}
fn sxColWeight(c: SxCol, N: vec3f) -> f32 {
  let wall = 1.0 - smoothstep(0.75, 0.97, N.y);
  let facing = smoothstep(-0.5, 0.1, dot(normalize(vec3f(N.x, 0.0, N.z) + c.n0 * 0.3), c.n0));
  return c.k * wall * facing;
}
fn sxColumns(P: vec3f, fp: f32) -> SxCol {
  var o = sxColNone();
${list}
  return o;
}
`
    .replace(/sxCol(?!s\b)/g, prefix)
    .replace(/SxCol/g, prefix[0].toUpperCase() + prefix.slice(1));
}
export const COLUMNS_WGSL = columnsWGSL();
