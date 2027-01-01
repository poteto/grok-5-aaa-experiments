import { Geo } from '../kitchen/geo.js';
import { layout } from './layout.js';
import { denseGeo } from './piecegen.js';

export const TUBE = [
  [4, 6],
  [2, 4],
  [1, 3],
];

export function tubeTemplate([S, N], level) {
  const I = [],
    W = N + 1;
  for (let i = 0; i < S; i++)
    for (let j = 0; j < N; j++) {
      const a = level * 64 + i * W + j,
        b = a + 1,
        c = a + W,
        d = b + W;
      I.push(a, b, d, a, d, c);
    }
  return I;
}

export function bitTemplate() {
  const I = [],
    at = (i, j) => 192 + i * 8 + (j % 8);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 8; j++) {
      if (i > 0) I.push(at(i, j), at(i, j + 1), at(i + 1, j + 1));
      if (i < 3) I.push(at(i, j), at(i + 1, j + 1), at(i + 1, j));
    }
  return I;
}

export const BROAD = {
  wave: 0.0026,
  thick: 0.19,
  vary: 0.34,
  twist: 0.17,
  collarW: 0.18,
  stick: 1.0,
  splay: 0.6,
  reach: 0.022,
  tone: 0.5,
  gap: 1.8,
};

export const MORE = { hold: 0.25, lim: 0.012, sway: 0 };
const hsh = (x) => {
  const s = Math.sin(x * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const sst = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const vn1 = (x, s) => {
  const i = Math.floor(x),
    f = x - i,
    t = f * f * (3 - 2 * f);
  return (hsh(i + s * 57.3) * (1 - t) + hsh(i + 1 + s * 57.3) * t) * 2 - 1;
};
function crimp(seed, B) {
  const h = [0, 1, 2, 3, 4, 5].map((i) => hsh(seed * 91.3 + i * 7.77));
  const cf = 160 + 80 * h[0];
  const amp0 = (0.45 + 0.8 * sst(0.15, 0.85, h[2])) * B.wave;
  const ca = h[3] * 6.2832,
    cx = Math.cos(ca),
    cy = Math.sin(ca),
    w2 = 0.6 * B.wave;
  return (a, O) => {
    const amp = amp0 * (0.55 + 0.45 * Math.sin(a * 70 + h[1] * 40));
    const ph = a * cf + h[4] * 50 + 1.3 * Math.sin(a * 60 + h[5] * 20);
    const m = Math.sin(ph) * amp,
      n = Math.sin(ph * 0.5 + 1) * amp * 0.45;
    O[0] = cx * m - cy * n + Math.sin(a * 110 + h[5] * 50) * w2;
    O[1] = cy * m + cx * n + Math.sin(a * 140 + h[0] * 70) * w2;
  };
}

export function buildDense(K, geo, k, o) {
  const { M, P } = layout(K, geo, k);
  const V = M.v,
    nv = M.nv;
  const runs = [];
  const row = new Float32Array((nv >> 1) * 4 + 8);
  const form = new Float32Array((nv >> 1) * 8 + 16),
    BR = { ...MORE, ...BROAD, ...(o.broad || {}) };
  const strands = [];
  for (let i = 0; i < M.ni; i += 6) {
    const a = M.idx[i];
    if (V[a * 20 + 11] !== 0) continue;
    const last = strands[strands.length - 1];
    if (last && last.v1 === a) {
      last.v1 = a + 2;
      last.i1 = i + 6;
    } else strands.push({ v0: a, v1: a + 2, i0: i, i1: i + 6 });
  }
  const key = (v) => Math.round((V[v * 20 + 3] + V[v * 20 + 10]) * 2);
  const groups = [];
  let g = null,
    hi = -1;
  for (const s of strands) {
    const lo = V[s.v0 * 20 + 3],
      h = V[s.v1 * 20 + 7];
    if (!g || lo >= hi) {
      g = [];
      groups.push(g);
      hi = -1;
    }
    g.push(s);
    hi = Math.max(hi, h);
  }
  let nseg = 0,
    seed = 9173;
  const bits = [];
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const rate = o.bits ?? 0.02;
  const c0 = [0, 0],
    c1 = [0, 0];
  for (const grp of groups) {
    const maps = grp.map((s) => {
      const m = new Map();
      for (let v = s.v0 + 2; v < s.v1; v += 2) m.set(key(v), v);
      return m;
    });
    const lead = grp[0],
      ls = V[lead.v0 * 20 + 18],
      crimp0 = crimp(ls, BR),
      tone = (hsh(ls * 17.7 + 3.1) - 0.5) * BR.tone;
    const swA = hsh(ls * 31.3 + 1.7) * 6.283,
      swF = 45 + 30 * hsh(ls * 7.1 + 9.2),
      swP = hsh(ls * 3.9) * 6.283;
    const sway = (a, O) => {
      const m = Math.sin(a * swF + swP) * BR.sway,
        n2 = Math.sin(a * swF * 0.6 + swP * 2) * BR.sway * 0.7,
        ca = Math.cos(swA),
        sa = Math.sin(swA);
      O[0] += ca * m - sa * n2;
      O[1] += sa * m + ca * n2;
    };
    const shared =
      BR.sway > 0
        ? (a, O) => {
            crimp0(a, O);
            sway(a, O);
          }
        : crimp0;
    grp.forEach((s, si) => {
      const n = (s.v1 - s.v0) / 2,
        sd = V[s.v0 * 20 + 18],
        own = crimp(sd + 0.5, BR);
      const H = (i) => hsh(sd * 53.1 + i * 3.3);
      const wide = (H(1) * 2 - 1) * BR.vary + 0.06,
        tw = 50 + 60 * H(2),
        tp = H(3) * 6.28,
        fl = 0.5 + H(4);
      const f1 = 120 + 60 * H(5),
        f2 = 230 + 70 * H(6),
        ph = sd * 61;
      const to = si === 0 ? -1 : H(7) < 0.6 ? 0 : si - 1,
        side = H(8) < 0.5 ? -1 : 1;
      const pull = new Float32Array((n + 1) * 3);
      for (let r = 0; r <= n; r++) {
        const v = s.v0 + r * 2,
          w = v * 20,
          a = V[w + 8],
          q = (v >> 1) * 8,
          rad = V[w + 5];
        const x = 0.6 * Math.sin(a * f1 + ph) + 0.4 * Math.sin(a * f2 + ph * 1.7) + (V[w + 19] - 0.5) * 0.6;
        const dx = 0.6 * f1 * Math.cos(a * f1 + ph) + 0.4 * f2 * Math.cos(a * f2 + ph * 1.7);
        const t = Math.min(1, Math.max(0, (x - 0.05) / 0.6)),
          run = t * t * (3 - 2 * t);
        const th = vn1(a * 35, sd) * 1.3 + Math.sin(a * 220 + sd * 37) * 0.3;
        form[q + 4] = wide + th * BR.thick + (run - 0.35) * BR.collarW + Math.cos(a * tw + tp) * BR.twist * fl;
        form[q + 5] = Math.min(1.2, Math.max(-0.3, run + tone));
        form[q + 6] = ((6 * t * (1 - t)) / 0.6) * dx;
        if (to < 0) continue;
        const rr = Math.min(n - 1, Math.max(1, r)),
          u = maps[to].get(key(s.v0 + rr * 2));
        if (u === undefined) continue;
        const e = V[w + 16],
          ends = sst(0, 0.12, Math.min(e, 1 - e));
        const ux = V[u * 20] + form[(u >> 1) * 8],
          uy = V[u * 20 + 1] + form[(u >> 1) * 8 + 1];
        let ex = V[w] - ux,
          ey = V[w + 1] - uy;
        const d = Math.hypot(ex, ey);
        if (d < 1e-6) {
          ex = 1;
          ey = 0;
        } else {
          ex /= d;
          ey /= d;
        }
        const st =
          sst(-0.6, 0.5, vn1(a * 11, sd + 3) + BR.hold) *
          (1 - sst(BR.reach * 0.4, BR.reach * 1.4, d)) *
          (0.35 + 0.65 * ends);
        const want = ((rad * (1 + wide) + V[u * 20 + 5] * (1 + form[(u >> 1) * 8 + 4])) * 0.5 * BR.gap) / 0.8;
        const rot = side * Math.sin(a * 25 + tp) * 0.5 * st,
          cr = Math.cos(rot),
          sr = Math.sin(rot);
        const gx = ux + (ex * cr - ey * sr) * want,
          gy = uy + (ex * sr + ey * cr) * want;
        const kk = st * BR.stick,
          sp = (1 - st) * BR.splay * Math.min(d, 0.012);
        let qx = (gx - V[w]) * kk + ex * sp,
          qy = (gy - V[w + 1]) * kk + ey * sp;
        const ql = Math.hypot(qx, qy);
        if (ql > BR.lim) {
          qx *= BR.lim / ql;
          qy *= BR.lim / ql;
        }
        pull[r * 3] = qx;
        pull[r * 3 + 1] = qy;
        pull[r * 3 + 2] = kk;
      }
      if (to >= 0) {
        const tmp = new Float32Array(pull.length);
        for (let it = 0; it < 3; it++) {
          tmp.set(pull);
          for (let r = 0; r <= n; r++)
            for (let c = 0; c < 3; c++) {
              let acc = 0,
                ws = 0;
              for (let j = -4; j <= 4; j++) {
                const t = Math.min(n, Math.max(0, r + j)),
                  wt = 5 - Math.abs(j);
                acc += tmp[t * 3 + c] * wt;
                ws += wt;
              }
              pull[r * 3 + c] = acc / ws;
            }
        }
      }
      for (let r = 0; r <= n; r++) {
        const v = s.v0 + r * 2,
          a = V[v * 20 + 8],
          q = (v >> 1) * 8,
          kk = to < 0 ? 1 : pull[r * 3 + 2];
        shared(a, c0);
        own(a, c1);
        if (BR.sway > 0) sway(a, c1);
        form[q] = pull[r * 3] + c0[0] * kk + c1[0] * (1 - kk);
        form[q + 1] = pull[r * 3 + 1] + c0[1] * kk + c1[1] * (1 - kk);
      }
      for (let r = 0; r <= n; r++) {
        const r0 = Math.max(1, r - 1),
          r1 = Math.min(n - 1, r + 1),
          q = ((s.v0 + r * 2) >> 1) * 8,
          A = ((s.v0 + r0 * 2) >> 1) * 8,
          Bq = ((s.v0 + r1 * 2) >> 1) * 8;
        const da = V[(s.v0 + r1 * 2) * 20 + 8] - V[(s.v0 + r0 * 2) * 20 + 8];
        if (da > 1e-4) {
          form[q + 2] = Math.max(-0.8, Math.min(0.8, (form[Bq] - form[A]) / da));
          form[q + 3] = Math.max(-0.8, Math.min(0.8, (form[Bq + 1] - form[A + 1]) / da));
        }
      }
    });
    grp.forEach((s, si) => {
      const n = (s.v1 - s.v0) / 2;
      for (let r = 0; r <= n; r++) {
        const v = s.v0 + r * 2,
          q = (v >> 1) * 4,
          kk = key(v),
          f = q * 2;
        let best = 1e9,
          bx = 0,
          by = 0,
          br = 0;
        const px = V[v * 20] + form[f],
          py = V[v * 20 + 1] + form[f + 1];
        for (let t = 0; t < grp.length; t++) {
          if (t === si) continue;
          const w = maps[t].get(kk);
          if (w === undefined) continue;
          const g2 = (w >> 1) * 8,
            dx = V[w * 20] + form[g2] - px,
            dy = V[w * 20 + 1] + form[g2 + 1] - py,
            d = Math.hypot(dx, dy);
          if (d < best) {
            best = d;
            bx = dx;
            by = dy;
            br = V[w * 20 + 5] * (1 + form[g2 + 4]);
          }
        }
        const rad = (V[v * 20 + 5] * (1 + form[f + 4]) + br) * 0.5,
          c = best < 1e8 && best > 1e-6 ? 1 - sst(rad * 1.8, rad * 3.4, best) : 0;
        row[q] = c > 0 ? (bx / best) * c : 0;
        row[q + 1] = c > 0 ? (by / best) * c : 0;
        row[q + 2] = (r === 0 ? 1 : 0) + (r === n ? 2 : 0) + (r === 1 ? 4 : 0) + (r === n - 1 ? 8 : 0);
        row[q + 3] = c;
      }
      for (let it = 0; it < 2; it++)
        for (let r = 1; r < n; r++) {
          const q = ((s.v0 + r * 2) >> 1) * 4;
          for (const c of [0, 1, 3]) row[q + c] = (row[q + c - 4] + 2 * row[q + c] + row[q + c + 4]) / 4;
        }
      for (let r = 0; r <= n; r++) {
        const q = ((s.v0 + r * 2) >> 1) * 4;
        form[q * 2 + 7] = row[q + 3];
      }
      const per = o.run || 6;
      for (let r = 0; r < n; r += per) {
        let e = Math.min(n, r + per);
        if (n - e < 3) e = n;
        const v0 = s.v0 + r * 2,
          v1 = s.v0 + e * 2;
        const b0 = bits.length / 8;
        let off = 0;
        for (let q = r; q <= e; q++) {
          const w = (s.v0 + q * 2) * 20;
          off = Math.max(off, Math.hypot(V[w], V[w + 1]));
        }
        for (let q = Math.max(r, 1); q < Math.min(e, n - 1); q++) {
          if (rnd() > rate) continue;
          const w = (s.v0 + q * 2) * 20,
            x = rnd(),
            brown = V[w + 12];
          const kind = x < 0.2 + brown * 0.3 ? 2 : x < 0.62 ? 0 : x < 0.85 ? 1 : 3;
          bits.push(
            s.v0 + q * 2,
            0.2 + rnd() * 0.6,
            rnd() * 6.283,
            0.0009 + rnd() * rnd() * 0.0014,
            kind,
            rnd(),
            1 + rnd() * 0.9,
            0,
          );
        }
        const oa = v0 * 20,
          ob = v1 * 20;
        runs.push({
          first: r === 0,
          last: e === n,
          ox: (V[oa] + V[ob]) / 2,
          oy: (V[oa + 1] + V[ob + 1]) / 2,
          dev: Math.hypot(V[oa] - V[ob], V[oa + 1] - V[ob + 1]) / 2 + 0.004,
          v0,
          n: e - r,
          i0: s.i0 + r * 6,
          fa: V[v0 * 20 + 3],
          fb: V[v1 * 20 + 7],
          b0,
          nb: bits.length / 8 - b0,
          off,
        });
        nseg += e - r;
        r = e - per;
      }
    });
  }
  const G = new Geo(1 << 18),
    extra = [],
    pieces = [];
  const edges = o.edges || [0.0017, 0.006];
  if (o.pieces !== 0)
    for (const p of P) {
      const lv = [];
      for (const edge of edges) {
        const v0 = G.nv,
          i0 = G.ni;
        denseGeo(G, K.food, p.b, K.f0, {
          ...p.o,
          dense: { edge, gain: o.gain ?? 1, extra, shape: o.shape ?? 1.15, further: o.further || 1 },
        });
        for (let v = v0; v < G.nv; v++) {
          G.v[v * 20] += p.ox;
          G.v[v * 20 + 1] += p.oy;
        }
        lv.push({ v0, nv: G.nv - v0, i0, ni: G.ni - i0 });
      }
      const st = p.b.rails,
        m = p.b.n / st;
      pieces.push({
        kind: p.b.kind,
        m,
        st,
        lv,
        i0: p.i0,
        ni: p.i1 - p.i0,
        fa: K.f0 + p.b.i0,
        fb: K.f0 + p.b.i0 + (m - 1) * st,
        fm: K.f0 + p.b.i0 + (m >> 1) * st,
        r: p.b.len * 0.6 + 0.01,
      });
    }
  const other = [];
  {
    const used = new Uint8Array(M.ni / 3);
    for (const s of strands) used.fill(1, s.i0 / 3, s.i1 / 3);
    if (pieces.length) for (const p of P) used.fill(1, p.i0 / 3, p.i1 / 3);
    for (let t = 0; t < used.length; t++) if (!used[t]) other.push(M.idx[t * 3], M.idx[t * 3 + 1], M.idx[t * 3 + 2]);
  }
  return { M, row, form, runs, nseg, bits, strands: strands.length, D: G.data(), extra, pieces, other, src: P };
}
