const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const MM = 1 / 70;
const hash = (i) => {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const wave = (x, s) => {
  const i = Math.floor(x),
    f = x - i,
    u = f * f * (3 - 2 * f);
  return hash(i + s * 57) * (1 - u) + hash(i + 1 + s * 57) * u;
};

export const GRAD = 0.8;

export function camber(x, y) {
  const s = cl(x - 0.04, 0, 1.2),
    grow = ss(0, 0.35, s);
  const lead = 0.17 - 0.42 * Math.max(0, s - 0.35) ** 1.6,
    u = (lead - y) / 0.5;
  const arch = u < 0.45 ? ss(-0.25, 0.45, u) : 1 - ss(0.45, 1.5, u);
  const bow = Math.sin(Math.PI * cl(s / 1.15));
  const dish = ss(0.7, 1.3, u) * (1 - ss(1.6, 2.3, u)) * Math.sin(Math.PI * cl(x / 0.55));
  const groove = ss(0.22, -0.02, x) ** 1.5 * ss(-0.08, -0.3, y) * (1 - ss(-0.6, -0.85, y));
  return grow * (0.024 * arch * (0.5 + 0.5 * bow) - 0.008) + 0.016 * bow * grow - 0.02 * dish - 0.024 * groove;
}

function swell(k, x, y) {
  const ox = k ? -0.02 : -0.1,
    oy = k ? 0.06 : 0.06,
    dx = x - ox,
    dy = y - oy,
    r = Math.hypot(dx, dy),
    a = Math.atan2(dy, dx);
  const q = k ? (a + 1.75) / 1.5 : (a + 0.95) / 1.1;
  const ph = q * (k ? 2.6 : 3.2) + 0.5 * wave(q * 3 + r * 1.5, k + 3) + r * 0.35;
  const amp = (0.55 + 0.9 * wave(q * 4, k + 11)) * (1.25 - 0.7 * cl(q));
  const s = Math.sin(ph * 6.2832);
  return (s + 0.25 * (s * s - 0.5)) * amp * ss(0.15, 0.5, r) * 1.5 * MM;
}

function blur(A, W, H, r) {
  if (r < 1) return A.slice();
  const T = new Float32Array(W * H),
    O = new Float32Array(W * H),
    n = 1 / (2 * r + 1);
  const pass = (S, D, len, cnt, st, sc) => {
    for (let c = 0; c < cnt; c++) {
      const b = c * sc;
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += S[b + cl(i, 0, len - 1) * st];
      for (let i = 0; i < len; i++) {
        D[b + i * st] = acc * n;
        acc += S[b + Math.min(len - 1, i + r + 1) * st] - S[b + Math.max(0, i - r) * st];
      }
    }
  };
  pass(A, T, W, H, 1, W);
  pass(T, O, H, W, W, 1);
  pass(O, T, W, H, 1, W);
  pass(T, O, H, W, W, 1);
  return O;
}

export function buildForm(src, W, H, wing, cover) {
  const map = new Uint8Array(W * H * 4).fill(128),
    fields = [],
    stats = { fold: [9, 0], h: [9, -9] };
  [wing.fore, wing.hind].forEach((S, k) => {
    const x0 = Math.round(S.rect[0] * W),
      y0 = Math.round(S.rect[1] * H),
      w = Math.round((S.rect[2] - S.rect[0]) * W),
      h = Math.round((S.rect[3] - S.rect[1]) * H);
    const px = (S.box[2] - S.box[0]) / w,
      n = w * h,
      R = (r) => Math.max(1, Math.round(r / px));
    const sag = new Float32Array(n);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) sag[j * w + i] = cl((0.5 - src[(y0 + j) * W + x0 + i]) / (k ? 0.26 : 0.22), 0, 1.3);
    const sg = blur(sag, w, h, R(0.006));
    let fr = new Float32Array(n);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++)
        fr[j * w + i] = 1 - 0.8 * cover(k, S.box[0] + (i + 0.5) * px, S.box[3] - (j + 0.5) * px);
    fr = blur(fr, w, h, R(0.03));
    const loc = new Float32Array(n),
      cam = new Float32Array(n),
      geo = new Float32Array(n),
      sh = new Float32Array(n);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const x = S.box[0] + (i + 0.5) * px,
          y = S.box[3] - (j + 0.5) * px,
          q = j * w + i;
        const dx = x - S.pivot[0],
          dy = y - S.pivot[1],
          r = Math.hypot(dx, dy),
          a = Math.atan2(dy, dx);
        const inner = k ? 1 - cl((a + 1.7) / 1.6) : 1 - cl((a + 0.9) / 1.1);
        const cell = 0.75 + 0.5 * wave(a * 9 + 20, k + 1);
        const depth = (0.3 + 0.3 * cl(0.55 * inner + 0.45 * ss(0.25, 0.8, r))) * cell;
        const free = fr[q];
        const f = Math.min(1.15, sg[q]) * Math.min(0.75, depth) * ss(0.1, 0.35, r) * free;
        if (f > 0.2 && r > 0.4) {
          stats.fold[0] = Math.min(stats.fold[0], depth);
          stats.fold[1] = Math.max(stats.fold[1], Math.min(0.75, depth));
        }
        const sw = swell(k, x, y) * free;
        loc[q] = -f * MM + sw;
        cam[q] = camber(x, y);
        sh[q] = loc[q] + cam[q] * 1.3;
        geo[q] = cam[q] * 0.4 + sw * 0.3;
        stats.h[0] = Math.min(stats.h[0], geo[q] / MM);
        stats.h[1] = Math.max(stats.h[1], geo[q] / MM);
      }
    const wide = blur(loc, w, h, R(0.03)),
      wide2 = blur(cam, w, h, R(0.12));
    const enc = (v) => Math.round(cl(v * 0.5 + 0.5) * 255);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const q = j * w + i,
          i0 = Math.max(0, i - 1),
          i1 = Math.min(w - 1, i + 1),
          j0 = Math.max(0, j - 1),
          j1 = Math.min(h - 1, j + 1);
        const gx = (sh[j * w + i1] - sh[j * w + i0]) / ((i1 - i0) * px),
          gy = (sh[j0 * w + i] - sh[j1 * w + i]) / ((j1 - j0) * px);
        const cav = ((wide[q] - loc[q]) / (0.35 * MM)) * 0.8 + ((wide2[q] - cam[q]) / 0.006) * 0.25;
        const o = ((y0 + j) * W + x0 + i) * 4;
        map[o] = enc(gx / GRAD);
        map[o + 1] = enc(gy / GRAD);
        map[o + 2] = enc(cav);
        map[o + 3] = 255;
      }
    fields.push({ S, w, h, px, geo });
  });
  const at = (k, x, y) => {
    const F = fields[k],
      fx = cl((x - F.S.box[0]) / F.px - 0.5, 0, F.w - 1.001),
      fy = cl((F.S.box[3] - y) / F.px - 0.5, 0, F.h - 1.001);
    const i = fx | 0,
      j = fy | 0,
      u = fx - i,
      v = fy - j,
      o = j * F.w + i,
      G = F.geo;
    return (G[o] * (1 - u) + G[o + 1] * u) * (1 - v) + (G[o + F.w] * (1 - u) + G[o + F.w + 1] * u) * v;
  };
  return { W, H, map, at, stats };
}
