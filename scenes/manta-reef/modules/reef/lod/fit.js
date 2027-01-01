import * as C from './cover.js';

const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function fitViews(views, legs, film) {
  const out = [];
  for (const l of legs || [])
    for (let i = 0; i <= 10; i++) {
      const u = i / 10,
        v = C.view(C.tourCam(l, u * u * (3 - 2 * u)), 60, 0, 'tour');
      v.tag = l.name;
      v.k = u;
      v.end = i === 10;
      out.push(v);
    }
  if (film)
    views.forEach((v, i) => {
      if (v.src === 'film' && i % 2 === 0) out.push(v);
    });
  return out;
}

function planes(v) {
  const P = new Float32Array(16);
  let k = 0;
  for (const [ax, ay, az, t, n] of [
    [v.rx, v.ry, v.rz, v.tx, v.kx],
    [v.ux, v.uy, v.uz, v.ty, v.ky],
  ])
    for (const s of [1, -1]) {
      const x = (v.fx * t + s * ax) / n,
        y = (v.fy * t + s * ay) / n,
        z = (v.fz * t + s * az) / n;
      P[k++] = x;
      P[k++] = y;
      P[k++] = z;
      P[k++] = -(x * v.x + y * v.y + z * v.z);
    }
  return P;
}
const inView = (b, pl) => {
  for (let k = 0; k < 16; k += 4) {
    const x = pl[k] > 0 ? b[3] : b[0],
      y = pl[k + 1] > 0 ? b[4] : b[1],
      z = pl[k + 2] > 0 ? b[5] : b[2];
    if (pl[k] * x + pl[k + 1] * y + pl[k + 2] * z + pl[k + 3] < -0.05) return false;
  }
  return true;
};

function fills(c, v) {
  const x = c.c[0] - v.x,
    y = c.c[1] - v.y,
    z = c.c[2] - v.z,
    r = Math.max(0.1, (c.rad || 0.5) * 0.7);
  const f = x * v.fx + y * v.fy + z * v.fz;
  if (f < 0.1) return 0;
  const sx = (x * v.rx + y * v.ry + z * v.rz) / (f * v.tx),
    sy = (x * v.ux + y * v.uy + z * v.uz) / (f * v.ty);
  const rx = r / (f * v.tx),
    ry = r / (f * v.ty);
  const w = Math.min(1, sx + rx) - Math.max(-1, sx - rx),
    h = Math.min(1, sy + ry) - Math.max(-1, sy - ry);
  if (w <= 0 || h <= 0) return 0;
  return ((w * h) / 4) * (1 - 0.5 * sat(Math.hypot(sx, sy) / 1.2));
}

export function worth(cols, legs, o = {}) {
  const pw = o.foreground ?? 1,
    boost = o.subject ?? 4,
    hold = o.subjects ?? 6;
  const W = new Float64Array(cols.length),
    held = new Uint8Array(cols.length),
    S = new Float64Array(cols.length);
  for (const l of legs || []) {
    const v = C.view(C.tourCam(l, 1), 60, 0, 'tour'),
      reach = Math.hypot(...l.to.map((q, i) => q - l.target[i])) + 3;
    const L = [];
    cols.forEach((c, i) => {
      if (Math.hypot(c.c[0] - v.x, c.c[1] - v.y, c.c[2] - v.z) - (c.rad || 0) > reach) return;
      const s = Math.min(fills(c, v), c.peak != null ? c.peak * 1.5 : 1);
      if (s > S[i]) S[i] = s;
      if (s > 0.004) L.push([s, i]);
    });
    L.sort((a, b) => b[0] - a[0] || cols[a[1]].id - cols[b[1]].id);
    for (let j = 0; j < Math.min(hold, L.length); j++) held[L[j][1]] = 1;
  }
  cols.forEach((c, i) => {
    const shown = (c.seen || 0) + 3 * (c.peak ?? 0.01) + 1e-4;
    const lit = 0.5 + 0.5 * sat(((c.lit ?? 0.5) - 0.1) / 0.5);
    W[i] = (shown * lit * (1 + boost * sat(S[i] / 0.05))) / Math.pow(Math.max(1.5, c.dist ?? c.d ?? 5), pw);
  });
  return { W, held };
}

const capOf = (cap, tag) => (!cap ? 0 : typeof cap === 'number' ? cap : (cap[tag] ?? cap.default ?? 0));
export const wantsFit = (o) => !!(o.viewCap || o.filmCap);
export const wantsSubset = (o) =>
  !!(o.subset || (o.share != null && o.share < 1) || o.colonies) || (wantsFit(o) && (o.precut ?? 1.1) > 0);

function table(cols, boxes, views, count) {
  return views.map((v) => {
    const pl = planes(v),
      ids = [],
      t = [];
    let sum = 0;
    for (let i = 0; i < cols.length; i++) {
      if (!inView(boxes[i], pl)) continue;
      const n = count(i, v, pl);
      if (n > 0) {
        ids.push(i);
        t.push(n);
        sum += n;
      }
    }
    return { v, ids, t, sum, all: sum, cap: 0 };
  });
}

function trim(cols, T, W, held, o, k = 1) {
  for (const q of T) q.cap = k * (q.v.src === 'film' ? capOf(o.filmCap, 'film') : capOf(o.viewCap, q.v.tag));
  const gone = new Uint8Array(cols.length);
  for (;;) {
    let w = null,
      over = 1;
    for (const q of T)
      if (q.cap && q.sum / q.cap > over) {
        over = q.sum / q.cap;
        w = q;
      }
    if (!w) break;
    let pick = -1,
      low = Infinity;
    for (const pass of [0, 1]) {
      for (let j = 0; j < w.ids.length; j++) {
        const i = w.ids[j];
        if (gone[i] || held[i] > pass) continue;
        const s = W[i] / w.t[j];
        if (s < low || (s === low && cols[i].id < cols[pick].id)) {
          low = s;
          pick = i;
        }
      }
      if (pick >= 0) break;
    }
    if (pick < 0) break;
    gone[pick] = 1;
    for (const q of T) {
      const j = q.ids.indexOf(pick);
      if (j >= 0) q.sum -= q.t[j];
    }
  }
  return gone;
}

const GUESS = {
  corymb: [2.205, 0.478, 0.313, -0.306, -0.092],
  branch: [2.613, 0.562, 0.164, -0.407, -0.069],
  plate: [1.745, 0.617, 0.141, -0.302, 0.139],
  solid: [0.402, 0.755, 0.095, -0.658, 0.542],
};
const SOURCE = {
  corymb: [-0.028, 0.707, 0.31],
  branch: [0.394, 0.639, 0.328],
  plate: [2.542, 0.614, 0.133],
  solid: [2.395, 0.547, 0.198],
};
function guess(c, v, tau, keep) {
  const key = GUESS[c.form] ? c.form : GUESS[c.kind] ? c.kind : 'solid',
    g = GUESS[key],
    s = SOURCE[key],
    b = c.box,
    base = Math.max(8, c.tris);
  const d = Math.max(
    1,
    Math.hypot(
      Math.max(b[0] - v.x, 0, v.x - b[3]),
      Math.max(b[1] - v.y, 0, v.y - b[4]),
      Math.max(b[2] - v.z, 0, v.z - b[5]),
    ) * v.lens,
  );
  const full = Math.exp(s[0]) * c.budget ** s[1] * base ** s[2];
  let n =
    Math.exp(g[0]) *
    c.budget ** g[1] *
    base ** g[2] *
    d ** g[3] *
    Math.max(1, c.dist || 2) ** g[4] *
    (key === 'solid' ? 1 : (tau / 0.75) ** -0.6);
  if (keep && keep.k > 0 && c.eye && c.d <= (keep.within ?? 4)) {
    const r = (c.rad || 0) * 0.5,
      far = (x, y, z) => Math.max(0.3, Math.hypot(c.c[0] - x, c.c[1] - y, c.c[2] - z) - r);
    const q = (far(v.x, v.y, v.z) * v.lens) / (far(c.eye[0], c.eye[1], c.eye[2]) * keep.k);
    n = Math.max(n, full * 0.85 * sat(1 - (q - 0.8) / 0.8));
  }
  return Math.min(full, n);
}

export function subset(cols, o, views = [], legs = [], tau = 1) {
  const total = cols.reduce((s, c) => s + c.budget, 0),
    cap = Math.min(o.subset || Infinity, o.share != null ? total * o.share : Infinity),
    most = o.colonies || Infinity;
  const { W, held } = worth(cols, legs, o);
  const T = table(
    cols,
    cols.map((c) => c.box),
    fitViews(views, legs, !!o.filmCap || !legs?.length),
    (i, v) => guess(cols[i], v, tau, o.keep),
  );
  const pre = o.precut ?? 1.1,
    gone =
      wantsFit(o) && pre > 0 && o.source !== 'stock' ? trim(cols, T, W, held, o, pre) : new Uint8Array(cols.length);
  if (cap >= total && most === Infinity) return cols.filter((_, i) => !gone[i]);
  const L = Float64Array.from(cols, (c) => c.budget * 0.02 + 50);
  let top = 1;
  for (const q of T) top = Math.max(top, q.all);
  for (const q of T) {
    const w = (q.all / top) ** 3 / T.length;
    for (let j = 0; j < q.ids.length; j++) L[q.ids[j]] += q.t[j] * w;
  }
  const order = cols
    .map((_, i) => i)
    .filter((i) => !gone[i])
    .sort((a, b) => held[b] - held[a] || W[b] / L[b] - W[a] / L[a] || cols[a].id - cols[b].id);
  const keep = new Set();
  let t = 0;
  for (const i of order) {
    if (keep.size >= most) break;
    if (t + cols[i].budget > cap) continue;
    t += cols[i].budget;
    keep.add(cols[i]);
  }
  return cols.filter((c) => keep.has(c));
}

export function fit(items, o, { views, legs, tau, select, height = 1080 }) {
  const t0 = performance.now(),
    cols = items.map((it) => it.c);
  const { W, held } = worth(cols, legs, o);
  let maxC = 1;
  for (const it of items) {
    const H = it.r.H;
    H.u32 ||= new Uint32Array(H.data.buffer, H.data.byteOffset, H.data.length);
    maxC = Math.max(maxC, H.count);
  }
  const morph = o.morph !== false,
    band = morph ? 0 : (o.band ?? 0.2);
  if (morph && (o.morphBand ?? 0.5) > 0) tau *= 1 + (o.morphLead || 0) * (o.morphBand ?? 0.5);
  const sel = new Uint32Array(maxC),
    wt = new Float32Array(maxC);
  const view = { eye: [0, 0, 0], ppu: 1000, tau: 1, planes: null, pad: 0.05, band };
  const K = cols.map((c) => {
    const f = (o.fix || {})[c.id];
    return ((o.errK || {})[c.kind] ?? 1) * (typeof f === 'number' ? f : (f?.k ?? 1));
  });
  const count = (i, v, pl) => {
    const H = items[i].r.H,
      U = H.u32;
    view.eye = [v.x, v.y, v.z];
    view.ppu = height / (2 * v.ty);
    view.tau = Math.max(0.01, tau) / K[i];
    view.planes = pl;
    const n = select(H, view, sel, null, band ? wt : null);
    let m = 0;
    for (let j = 0; j < n; j++) {
      const q = U[sel[j] * 16 + 15];
      m += band && wt[j] < 0 ? q * 0.25 : q;
    }
    return m / 3;
  };
  const boxes = items.map((it) =>
    it.r.box.map((x, k) => (it.c.box ? (k < 3 ? Math.min(x, it.c.box[k]) : Math.max(x, it.c.box[k])) : x)),
  );
  const T = table(cols, boxes, fitViews(views, o.viewCap ? legs : [], !!o.filmCap), count);
  const gone = trim(cols, T, W, held, o);
  let w0 = 0,
    w1 = 0,
    s0 = 0,
    s1 = 0,
    dropped = 0;
  items.forEach((it, i) => {
    const w = (it.c.seen || 0) + 3 * (it.c.peak || 0);
    w0 += w;
    s0 += it.r.tris;
    if (gone[i]) dropped++;
    else {
      w1 += w;
      s1 += it.r.tris;
    }
  });
  const peak = {};
  for (const q of T) {
    const p = (peak[q.v.tag] ||= { before: 0, after: 0, cap: q.cap });
    p.before = Math.max(p.before, Math.round(q.all));
    p.after = Math.max(p.after, Math.round(q.sum));
  }
  return {
    items: items.filter((_, i) => !gone[i]),
    info: {
      kept: items.length - dropped,
      dropped,
      source: s1,
      sourceAll: s0,
      shown: +(w1 / Math.max(w0, 1e-9)).toFixed(3),
      peak,
      ms: Math.round(performance.now() - t0),
    },
  };
}
