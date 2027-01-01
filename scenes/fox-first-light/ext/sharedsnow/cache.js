const H16 = (w) => ((w << 16) >> 16) / 20000,
  UC = (w) => ((w >>> 16) & 255) / 255,
  UL = (w) => (w >>> 24) / 255;
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const pack = (h, c, l) =>
  ((Math.round(Math.max(-1.5, Math.min(1.5, h)) * 20000) & 0xffff) |
    (Math.round(sat(c) * 255) << 16) |
    (Math.round(sat(l) * 255) << 24)) >>>
  0;

export function windowOf(C, cx, cz, tiles = 8) {
  const ts = C.cell * 32;
  const ti0 = Math.max(0, Math.min(C.tnx - tiles, Math.round((cx - C.x0) / ts - tiles / 2)));
  const tj0 = Math.max(0, Math.min(C.tnz - tiles, Math.round((cz - C.z0) / ts - tiles / 2)));
  const n = tiles * 32;
  return {
    ti0,
    tj0,
    tiles,
    n,
    cell: C.cell,
    x0: C.x0 + (ti0 * 32 + 0.5) * C.cell,
    z0: C.z0 + (tj0 * 32 + 0.5) * C.cell,
  };
}

export const blank = (W) => ({
  h: new Float32Array(W.n * W.n),
  c: new Float32Array(W.n * W.n),
  l: new Float32Array(W.n * W.n),
});

export function readWindow(C, W, t, o = blank(W)) {
  const n = W.n,
    D = C.data;
  for (let tj = 0; tj < W.tiles; tj++)
    for (let ti = 0; ti < W.tiles; ti++) {
      const s = C.seek((W.tj0 + tj) * C.tnx + W.ti0 + ti, t);
      for (let q = 0; q < 1024; q++) {
        const k = (tj * 32 + (q >> 5)) * n + ti * 32 + (q & 31);
        if (!s) {
          o.h[k] = o.c[k] = o.l[k] = 0;
          continue;
        }
        const a = D[s[0] * 1024 + q],
          b = D[s[1] * 1024 + q],
          f = s[2];
        if (a === b || f === 0) {
          o.h[k] = H16(a);
          o.c[k] = UC(a);
          o.l[k] = UL(a);
        } else {
          o.h[k] = H16(a) + (H16(b) - H16(a)) * f;
          o.c[k] = UC(a) + (UC(b) - UC(a)) * f;
          o.l[k] = UL(a) + (UL(b) - UL(a)) * f;
        }
      }
    }
  return o;
}

export function addToCache(C, W, rec, makeCache) {
  const n = W.n,
    T = rec.times,
    F = rec.frames,
    NT = C.tnx * C.tnz,
    last = F[F.length - 1];
  const snaps = [],
    tileOff = new Uint32Array(NT + 1),
    KT = [],
    KI = [];
  let next = C.data.length / 1024,
    changed = 0;
  const final = C.final ? C.final.slice() : new Float32Array(C.nx * C.nz);
  const span = (t) => {
    if (t <= T[0]) return [F[0], F[0], 0];
    if (t >= T[T.length - 1]) return [last, last, 0];
    let i = 0;
    while (T[i + 1] < t) i++;
    return [F[i], F[i + 1], (t - T[i]) / (T[i + 1] - T[i])];
  };
  for (let id = 0; id < NT; id++) {
    tileOff[id] = KT.length;
    const a = C.tileOff[id],
      b = C.tileOff[id + 1],
      ti = (id % C.tnx) - W.ti0,
      tj = ((id / C.tnx) | 0) - W.tj0;
    let hit = false;
    if (ti >= 0 && tj >= 0 && ti < W.tiles && tj < W.tiles) {
      for (let f = 0; f < F.length && !hit; f += Math.max(1, (F.length / 6) | 0))
        for (const G of [F[f], last]) {
          for (let q = 0; q < 1024; q++) {
            const k = (tj * 32 + (q >> 5)) * n + ti * 32 + (q & 31);
            if (Math.abs(G.h[k]) > 4e-4 || G.l[k] > 0.02 || G.c[k] > 0.02) {
              hit = true;
              break;
            }
          }
          if (hit) break;
        }
    }
    if (!hit) {
      for (let q = a; q < b; q++) {
        KT.push(C.keyT[q]);
        KI.push(C.keyI[q]);
      }
      continue;
    }
    changed++;
    let f0 = -1,
      f1 = 0;
    for (let f = 1; f < F.length; f++) {
      let moved = false;
      for (let q = 0; q < 1024 && !moved; q++) {
        const k = (tj * 32 + (q >> 5)) * n + ti * 32 + (q & 31);
        if (
          Math.abs(F[f].h[k] - F[f - 1].h[k]) > 2e-4 ||
          Math.abs(F[f].l[k] - F[f - 1].l[k]) > 0.02 ||
          Math.abs(F[f].c[k] - F[f - 1].c[k]) > 0.02
        )
          moved = true;
      }
      if (moved) {
        if (f0 < 0) f0 = f - 1;
        f1 = f;
      }
    }
    if (f0 < 0) f0 = f1 = 0;
    const times = T.slice(f0, f1 + 1);
    for (let q = a; q < b; q++) {
      if (C.keyT[q] < T[f0] - 1e-3) {
        KT.push(C.keyT[q]);
        KI.push(C.keyI[q]);
      } else if (C.keyT[q] > T[f1] + 1e-3) times.push(C.keyT[q]);
    }
    let prev = null,
      prevI = -1;
    for (const t of times) {
      const s = C.seek(id, t),
        S = new Uint32Array(1024),
        [fa, fb, fu] = span(t);
      for (let q = 0; q < 1024; q++) {
        const k = (tj * 32 + (q >> 5)) * n + ti * 32 + (q & 31);
        let h = 0,
          c = 0,
          l = 0,
          w0 = 0;
        if (s) {
          const u = C.data[s[0] * 1024 + q],
            w = C.data[s[1] * 1024 + q],
            f = s[2];
          w0 = u;
          h = H16(u) + (H16(w) - H16(u)) * f;
          c = UC(u) + (UC(w) - UC(u)) * f;
          l = UL(u) + (UL(w) - UL(u)) * f;
        }
        const dh = fa.h[k] + (fb.h[k] - fa.h[k]) * fu,
          dc = fa.c[k] + (fb.c[k] - fa.c[k]) * fu,
          dl = fa.l[k] + (fb.l[k] - fa.l[k]) * fu;
        S[q] =
          dh === 0 && dc === 0 && dl === 0 && s && (s[0] === s[1] || s[2] === 0)
            ? w0
            : pack(h + dh, Math.max(c, dc), Math.max(l, dl));
      }
      let same = !!prev;
      if (same)
        for (let q = 0; q < 1024; q++)
          if (S[q] !== prev[q]) {
            same = false;
            break;
          }
      if (!same) {
        prev = S;
        prevI = next++;
        snaps.push(S);
      } else if (KT.length - tileOff[id] >= 2 && KI[KI.length - 1] === prevI && KI[KI.length - 2] === prevI) {
        KT.pop();
        KI.pop();
      }
      KT.push(t);
      KI.push(prevI);
    }
    for (let q = 0; q < 1024; q++)
      final[((W.tj0 + tj) * 32 + (q >> 5)) * C.nx + (W.ti0 + ti) * 32 + (q & 31)] = H16(prev[q]);
  }
  tileOff[NT] = KT.length;
  const data = new Uint32Array(next * 1024);
  data.set(C.data);
  snaps.forEach((s, i) => data.set(s, C.data.length + i * 1024));
  const out = makeCache({ ...C, tileOff, keyT: Float32Array.from(KT), keyI: Uint32Array.from(KI), data, final });
  out.stats = {
    ...C.stats,
    shared: { tiles: changed, snaps: snaps.length, mb: +((snaps.length * 4) / 1024).toFixed(2) },
  };
  return out;
}

export function drawnSeat(C, W, rec) {
  const n = W.n,
    d = rec.frames[rec.frames.length - 1].h,
    F = readWindow(C, W, 1e3).h,
    out = new Float32Array(n * n),
    R = 3;
  const ss = (a, b, x) => {
    const t = sat((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i;
      let m = 0,
        c = 0,
        hit = 0;
      for (let b = -R; b <= R; b++)
        for (let a = -R; a <= R; a++) {
          const x = i + a,
            y = j + b;
          if (x < 0 || y < 0 || x >= n || y >= n) continue;
          const o = y * n + x;
          m += F[o];
          c++;
          if (d[o] > hit) hit = d[o];
        }
      m /= c;
      const w = ss(0.004, 0.015, hit);
      let h = F[k] + (m - F[k]) * 0.75 * w;
      if (h > 0.02) h -= (h - 0.02) * 0.15 * w;
      out[k] = h - 0.006 * w;
    }
  const i0 = W.ti0 * 32,
    j0 = W.tj0 * 32;
  return {
    ...C,
    cellAt: (i, j, t) => {
      const x = i - i0,
        y = j - j0;
      return t > 500 && x >= 0 && y >= 0 && x < n && y < n ? out[y * n + x] : C.cellAt(i, j, t);
    },
  };
}
