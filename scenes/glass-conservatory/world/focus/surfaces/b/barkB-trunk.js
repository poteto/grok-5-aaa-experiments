import { components, findTubes, usable } from '../bark-uv.js';
import { G, FERN, STIPE } from './barkB-maps.js';

const BASE = [-4.2, -18.9],
  TILE = 0.64,
  KEEP = 0.45,
  CROWN = 1.85,
  LIFT = 1.1;
export const RISE = [1.45, 2.1];
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x),
  mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const grid = (s) => Float32Array.from(s, (c) => (parseInt(c, 16) + 0.5) / 16);
const GF = grid(FERN),
  GS = grid(STIPE);
function look(g, u, v) {
  const x = u * G - 0.5,
    y = v * G - 0.5,
    i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j,
    w = (q) => ((q % G) + G) % G;
  return mix(
    mix(g[w(j) * G + w(i)], g[w(j) * G + w(i + 1)], a),
    mix(g[w(j + 1) * G + w(i)], g[w(j + 1) * G + w(i + 1)], a),
    b,
  );
}
const wetK = (d, w) => mix(d, ((0.98 * 0.525 * d) / (1 - 0.475 * d)) * 0.68, w * 0.8);
const dryK = (e, w) => {
  let d = e;
  for (let i = 0; i < 6; i++) d *= e / wetK(d, w);
  return d;
};

const isFern = (E, t) =>
  E[t.v0 * 4] === 2 &&
  Math.abs(E[t.v0 * 4 + 3] - 0.37) < 1e-3 &&
  t.seg >= 8 &&
  t.rings >= 12 &&
  t.len > 0.6 &&
  t.R[t.rings >> 1] > 0.06 &&
  t.C[(t.rings - 3) * 3 + 1] > t.C[1] + 0.4;

const isHero = (t) => Math.hypot(t.C[0] - BASE[0], t.C[2] - BASE[1]) < 0.25;

function refine(g, comps, t, drop, out, nv, first) {
  const P0 = g.position,
    E0 = g.extra,
    C0 = g.color,
    W0 = g.wind,
    I0 = g.index;
  const hero = isHero(t);
  const rm = t.R[t.rings >> 1],
    girth = 6.2832 * rm;
  const NU = hero ? 45 : Math.max(24, Math.round(girth / 0.026)),
    SUB = hero ? 3 : clamp(Math.round(t.len / t.rings / 0.03), 1, 3);
  const span = hero ? TILE : TILE * Math.max(1, Math.round(girth / TILE)),
    K_ = hero ? 1 : clamp(rm / 0.1, 0.7, 1.3);
  const { v0, seg, st, rings, C, R } = t,
    top = rings - 3;
  const axis = (y) => {
    let i = 1;
    while (i < top && C[i * 3 + 1] < y) i++;
    const a = (i - 1) * 3,
      b = i * 3,
      w = clamp((y - C[a + 1]) / Math.max(C[b + 1] - C[a + 1], 1e-5));
    return [mix(C[a], C[b], w), mix(C[a + 2], C[b + 2], w), mix(R[i - 1], R[i], w)];
  };
  const mine = new Map([[t.ci, 1]]);
  drop[t.ci] = 1;
  let stalks = 0,
    strips = 0;
  for (let ci = t.ci + 1; ci < comps.ranges.length; ci++) {
    const [a, b] = comps.ranges[ci],
      n = b - a;
    if (E0[a * 4] !== 2 || Math.abs(E0[a * 4 + 2] - 0.2) > 1e-3 || n > 60) break;
    const ax = axis(P0[a * 3 + 1]);
    if (Math.hypot(P0[a * 3] - ax[0], P0[a * 3 + 2] - ax[1]) > ax[2] * 2 + 0.1) break;
    drop[ci] = 1;
    mine.set(ci, n === 5 ? 3 : 2);
    if (n === 5) strips++;
    else stalks++;
  }
  const y0 = C[1],
    H = C[top * 3 + 1] - y0,
    NB = 10,
    acc = new Float64Array(NB * 12);
  let last = t.ci;
  for (const ci of mine.keys()) last = Math.max(last, ci);
  const vEnd = comps.ranges[last][1];
  for (let q = first; q < I0.length; q += 3) {
    const a = I0[q],
      b = I0[q + 1],
      c = I0[q + 2];
    if (a >= vEnd && !hero) break;
    const k = mine.get(comps.comp[a]);
    if (!k) continue;
    const ux = P0[b * 3] - P0[a * 3],
      uy = P0[b * 3 + 1] - P0[a * 3 + 1],
      uz = P0[b * 3 + 2] - P0[a * 3 + 2],
      vx = P0[c * 3] - P0[a * 3],
      vy = P0[c * 3 + 1] - P0[a * 3 + 1],
      vz = P0[c * 3 + 2] - P0[a * 3 + 2];
    const A = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    const o =
      (clamp(Math.floor((((P0[a * 3 + 1] + P0[b * 3 + 1] + P0[c * 3 + 1]) / 3 - y0) / H) * NB), 0, NB - 1) * 3 +
        k -
        1) *
      4;
    acc[o + 3] += A;
    for (let i = 0; i < 3; i++) acc[o + i] += A * wetK(C0[a * 4 + i], E0[a * 4 + 2]) * C0[a * 4 + 3];
  }
  const gain = [];
  for (let b = 0; b < NB; b++) {
    const s = new Float64Array(12);
    for (let j = Math.max(0, b - 1); j <= Math.min(NB - 1, b + 1); j++)
      for (let i = 0; i < 12; i++) s[i] += acc[j * 12 + i];
    const ws = 0.6 * s[7],
      wl = 0.5 * s[11],
      wt = Math.max(s[3] - ws * 0.8 - wl * 0.5, s[3] * 0.25);
    gain.push(
      [0, 1, 2].map((i) => {
        const core = s[i] / (s[3] || 1);
        if (!core) return 1;
        return (
          1 +
          KEEP *
            (clamp(
              (core * wt + (s[4 + i] / (s[7] || 1)) * ws + (s[8 + i] / (s[11] || 1)) * wl) / (wt + ws + wl) / core,
              0.8,
              2.2,
            ) -
              1)
        );
      }),
    );
  }
  const gainAt = (f, i) => {
    const x = clamp(f * NB - 0.5, 0, NB - 1),
      j = Math.min(NB - 2, Math.floor(x));
    return mix(gain[j][i], gain[j + 1][i], x - j);
  };
  let flip = false;
  for (let q = first; q < I0.length; q += 3)
    if (comps.comp[I0[q]] === t.ci) {
      const [a, b, c] = [I0[q], I0[q + 1], I0[q + 2]].map((v) => v - v0);
      const cr =
        ((b % st) - (a % st)) * (Math.floor(c / st) - Math.floor(a / st)) -
        ((c % st) - (a % st)) * (Math.floor(b / st) - Math.floor(a / st));
      flip = cr > 0;
      break;
    }
  const off = E0[v0 * 4 + 3] * 3;
  const du = hero ? 0 : (Math.abs(C[0] * 7.31 + C[2] * 3.17) % 1) * 8,
    dv = hero ? 0 : CROWN - t.S[top];
  const vert = (p, n, u, c, w, e) => {
    if ((out.nv + 1) * 20 > out.d.length) {
      const z = new Float64Array(out.d.length * 2);
      z.set(out.d);
      out.d = z;
    }
    const o = out.nv++,
      D = out.d,
      b = o * 20;
    D[b] = p[0];
    D[b + 1] = p[1];
    D[b + 2] = p[2];
    D[b + 3] = n[0];
    D[b + 4] = n[1];
    D[b + 5] = n[2];
    D[b + 6] = u[0] + du;
    D[b + 7] = u[1] + dv;
    for (let k = 0; k < 4; k++) {
      D[b + 8 + k] = c[k];
      D[b + 12 + k] = w[k];
      D[b + 16 + k] = e[k];
    }
    return nv + o;
  };
  const emit = (a, b, c) => {
    if (out.ni + 3 > out.i.length) {
      const z = new Uint32Array(out.i.length * 2);
      z.set(out.i);
      out.i = z;
    }
    out.i[out.ni++] = a;
    out.i[out.ni++] = b;
    out.i[out.ni++] = c;
  };
  const tri = (a, b, c) => (flip ? emit(a, c, b) : emit(a, b, c));
  const src = (i, k) => v0 + clamp(i, 0, rings - 1) * st + (((k % seg) + seg) % seg);
  const cr = (a, b, c, d, s) => b + 0.5 * s * (c - a + s * (2 * a - 5 * b + 4 * c - d + s * (3 * (b - c) + d - a)));
  const skin = (f, q) => {
    const i = Math.min(Math.floor(f), rings - 2),
      s = f - i,
      k = Math.floor(q),
      r = q - k,
      o = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      const row = (j) =>
        cr(P0[src(j, k - 1) * 3 + c], P0[src(j, k) * 3 + c], P0[src(j, k + 1) * 3 + c], P0[src(j, k + 2) * 3 + c], r);
      o[c] =
        f > top - 1 ? mix(row(i), row(i + 1), s) : cr(row(i - 1), row(i), row(i + 1), row(Math.min(i + 2, top)), s);
    }
    return o;
  };
  const attr = (A, f, q) => {
    const i = Math.min(Math.floor(f), rings - 2),
      s = f - i,
      k = Math.floor(q),
      r = q - k,
      o = [];
    for (let c = 0; c < 4; c++)
      o.push(
        mix(
          mix(A[src(i, k) * 4 + c], A[src(i, k + 1) * 4 + c], r),
          mix(A[src(i + 1, k) * 4 + c], A[src(i + 1, k + 1) * 4 + c], r),
          s,
        ),
      );
    return o;
  };
  const wind = (f) => {
    const v = src(Math.round(f), 0) * 4;
    return [W0[v], W0[v + 1], W0[v + 2], W0[v + 3]];
  };
  const centre = (f) => {
    const i = Math.min(Math.floor(f), rings - 2),
      s = f - i;
    return [0, 1, 2].map((c) => mix(C[i * 3 + c], C[i * 3 + 3 + c], s));
  };
  const along = (f) => {
    const i = Math.min(Math.floor(f), rings - 2);
    return mix(t.S[i], t.S[i + 1], f - i);
  };
  const NV = top * SUB + 2,
    rowF = (j) => (j <= top * SUB ? j / SUB : top + (j - top * SUB));
  const relief = (u, v0_) => {
    const v = v0_ + dv,
      m = ss(RISE[0], RISE[1], v),
      a = (u + du + off) / TILE,
      b = (v + off) / TILE;
    return mix(look(GF, a, b), look(GS, a, b), m) - 0.5;
  };
  const swell = (v) => 0.006 + 0.012 * ss(0.3, 1.0, v + dv) * (1 - 0.6 * ss(t.S[top] - 0.3, t.S[top], v));
  const place = (f, q, extra = 0) => {
    const p = skin(f, q),
      c = centre(f),
      v = along(f),
      u = (q / seg) * span;
    let dx = p[0] - c[0],
      dz = p[2] - c[2];
    const l = Math.hypot(dx, dz) || 1;
    dx /= l;
    dz /= l;
    const fade = f > top ? 0 : ss(0, 0.15, v) * (1 - ss(t.S[top] - 0.12, t.S[top], v));
    const d = (swell(v) + 0.022 * relief(u, v)) * K_ * fade + extra;
    return { p: [p[0] + dx * d, p[1], p[2] + dz * d], o: [dx, 0, dz], u, v, l: l + d };
  };
  const tint = (f, q, k = 1) => {
    const c = attr(C0, f, q),
      e = attr(E0, f, q),
      h = clamp(along(f) / t.S[top]);
    for (let i = 0; i < 3; i++) c[i] = Math.min(1, dryK(wetK(c[i], e[2]) * gainAt(h, i), e[2]) * k * (hero ? 1 : LIFT));
    return [c, e];
  };
  const S = [];
  for (let j = 0; j <= NV; j++) for (let k = 0; k <= NU; k++) S.push(place(rowF(j), (k / NU) * seg));
  const W1 = NU + 1,
    base = nv + out.nv;
  for (let j = 0; j <= NV; j++)
    for (let k = 0; k <= NU; k++) {
      const s = S[j * W1 + k],
        A = S[j * W1 + ((k + NU - 1) % NU)].p,
        B = S[j * W1 + ((k + 1) % NU)].p,
        D = S[Math.max(j - 1, 0) * W1 + k].p,
        E = S[Math.min(j + 1, NV) * W1 + k].p;
      const a = [B[0] - A[0], B[1] - A[1], B[2] - A[2]],
        b = [E[0] - D[0], E[1] - D[1], E[2] - D[2]];
      let n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const l = Math.hypot(...n) || 1;
      n = n.map((x) => x / l);
      if (n[0] * s.o[0] + n[2] * s.o[2] < 0) n = n.map((x) => -x);
      n = n.map((x, i) => mix(x, i === 1 ? 0.1 : s.o[i], j > top * SUB ? 0 : 0.5));
      const l2 = Math.hypot(...n) || 1;
      const f = rowF(j),
        q = (k / NU) * seg,
        [c, e] = tint(f, q);
      vert(
        s.p,
        n.map((x) => x / l2),
        [s.u + 64, s.v],
        c,
        wind(f),
        e,
      );
      if (j && k) {
        const d = base + j * W1 + k,
          z = d - W1;
        tri(z - 1, d - 1, d);
        tri(z - 1, d, z);
      }
    }
  let seed = hero ? 1234567 : 1 + (Math.floor(Math.abs(C[0] * 9173 + C[2] * 4127)) % 100000);
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    rr = (a, b) => a + (b - a) * rnd();
  const fAt = (v) => {
    let i = 1;
    while (i < top && t.S[i] < v) i++;
    return i - 1 + clamp((v - t.S[i - 1]) / Math.max(t.S[i] - t.S[i - 1], 1e-5));
  };
  const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
  const nrm = (a) => {
    const l = Math.hypot(...a) || 1;
    return a.map((x) => x / l);
  };
  const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const P = (i) => {
    const b = (i - nv) * 20;
    return [out.d[b], out.d[b + 1], out.d[b + 2]];
  };
  const face = (a, b, c, n) => {
    const A = P(a),
      B = P(b),
      Cc = P(c),
      m = crs(add(B, A, -1), add(Cc, A, -1));
    if (m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0) emit(a, c, b);
    else emit(a, b, c);
  };
  const L = t.S[top];
  let stubs = 0;
  const rise = 0.07 * R[top >> 1];
  for (let i = 0, v = L - 0.06; v > (hero ? 0.8 : Math.max(0.3, L - 1.4)); i++, v -= rise) {
    const fresh = hero ? ss(0.8, L - 0.2, v) : ss(L - 1.4, L - 0.2, v);
    if (rnd() > (0.1 + 0.4 * fresh) * (hero ? 1 : 0.4)) continue;
    const f = fAt(v),
      q = ((i * 0.381966 + rr(-0.01, 0.01)) % 1) * seg,
      s = place(f, q),
      [c, e] = tint(f, q, rr(0.9, 1.2)),
      w = wind(f);
    const side = [-s.o[2], 0, s.o[0]],
      len = rr(0.04, 0.07) * (0.7 + 0.3 * fresh),
      wid = rr(0.01, 0.015),
      lean = rr(0.2, 0.4);
    const dir = nrm(add(add([0, 1, 0], s.o, lean), side, rr(-0.2, 0.2))),
      outn = nrm(crs(side, dir)),
      on = outn[0] * s.o[0] + outn[2] * s.o[2] < 0 ? outn.map((x) => -x) : outn;
    const root = add(s.p, s.o, -0.01),
      K = 6,
      ring = [];
    for (let r = 0; r < 3; r++) {
      const z = [0, 0.55, 0.85][r],
        rad = [0.8, 1, 0.85][r],
        cen = add(root, dir, len * z),
        ids = [];
      for (let k = 0; k < K; k++) {
        const a = (k / K) * 6.2832,
          ca = Math.cos(a),
          sa = Math.sin(a),
          d = nrm(
            add(
              side.map((x) => x * ca),
              on,
              sa,
            ),
          );
        const p = add(add(cen, side, ca * wid * rad), on, sa * wid * 0.7 * rad);
        ids.push(
          vert(
            p,
            nrm(add(d, s.o, 0.8)),
            [128 + s.u + ca * wid, s.v + len * z],
            [c[0], c[1], c[2], c[3] * (0.8 + 0.2 * z)],
            w,
            e,
          ),
        );
      }
      ring.push(ids);
    }
    for (let r = 0; r < 2; r++)
      for (let k = 0; k < K; k++) {
        const a = ring[r][k],
          b = ring[r][(k + 1) % K],
          c2 = ring[r + 1][(k + 1) % K],
          d = ring[r + 1][k];
        const n = add(P(a), add(root, dir, len * [0, 0.55][r]), -1);
        face(a, b, c2, n);
        face(a, c2, d, n);
      }
    const end = add(root, dir, len * 0.85);
    for (let k = 0; k < K; k++) {
      const a = ring[2][k],
        b = ring[2][(k + 1) % K],
        m = add(P(a), P(b)).map((x) => x / 2);
      const tip = vert(
        add(add(m, dir, len * rr(0.1, 0.4)), nrm(add(m, end, -1)), 0.004),
        nrm(add(on, dir, 0.5)),
        [128 + s.u, s.v + len * 1.1],
        c,
        w,
        e,
      );
      face(a, b, tip, add(m, end, -1));
    }
    const cap = vert(add(end, dir, -0.004), dir, [128 + s.u, s.v + len], c, w, e);
    for (let k = 0; k < K; k++) face(ring[2][k], ring[2][(k + 1) % K], cap, dir);
    stubs++;
  }
  let strands = 0;
  for (let i = 0, nS = hero ? 260 : Math.round(60 * L); i < nS; i++) {
    const v = 0.12 + (L - 0.2) * Math.pow(rnd(), 1.4),
      q = rnd() * seg,
      f = fAt(v),
      len = Math.min(v - 0.02, rr(0.04, 0.11));
    if (len < 0.03) continue;
    const [c, e] = tint(f, q, rr(0.85, 1.15)),
      w = wind(f),
      drift = rr(-0.5, 0.5),
      lift = rr(0.004, 0.012),
      wid = rr(0.003, 0.0045);
    const a = place(f, q, -0.004),
      m = place(fAt(v - len * 0.5), (q + drift * 0.5 + seg) % seg, lift),
      z = place(fAt(v - len), (q + drift + seg) % seg, rnd() < 0.4 ? lift * 1.3 : -0.002);
    const side = [-a.o[2], 0, a.o[0]],
      u = 128 + a.u;
    const V = (s, dx, dz, y) =>
      vert(add(add(s.p, side, dx), s.o, dz), nrm(add(add(s.o, side, dx * 120), [0, 1, 0], 0.2)), [u + dx, y], c, w, e);
    const i0 = V(a, -wid, 0, v),
      i1 = V(a, wid, 0, v),
      i2 = V(m, -wid, -0.002, v - len / 2),
      i3 = V(m, wid, -0.002, v - len / 2),
      i4 = V(m, 0, 0.003, v - len / 2),
      i5 = V(z, 0, 0, v - len);
    face(i0, i2, i4, a.o);
    face(i0, i4, i1, a.o);
    face(i1, i4, i3, a.o);
    face(i2, i5, i4, a.o);
    face(i4, i5, i3, a.o);
    strands++;
  }
  return {
    hero,
    at: [+C[0].toFixed(2), +C[2].toFixed(2)],
    stalks,
    strips,
    stubs,
    strands,
    gain: hero ? gain.map((q) => q.map((x) => +x.toFixed(2))) : gain[NB >> 1].map((x) => +x.toFixed(2)),
  };
}

const FIELDS = [
  ['position', 0, 3],
  ['normal', 3, 3],
  ['uv', 6, 2],
  ['color', 8, 4],
  ['wind', 12, 4],
  ['extra', 16, 4],
];

export function refineTrunk(parts, was) {
  const all = [];
  let tris = 0;
  for (const p of parts) {
    if (!usable(p)) continue;
    const g = p.geometry,
      E = g.extra;
    if (!g.wind || !g.color) continue;
    let any = false;
    for (let i = 0; i < E.length; i += 4)
      if (E[i] === 2 && Math.abs(E[i + 3] - 0.37) < 1e-3) {
        any = true;
        break;
      }
    if (!any) continue;
    const comps = components(g),
      tubes = findTubes(g, comps)
        .filter((t) => isFern(E, t))
        .sort((a, b) => isHero(b) - isHero(a));
    if (!tubes.length) continue;
    const drop = new Uint8Array(comps.ranges.length),
      cap = tubes.length * 6000 + 8000,
      out = { d: new Float64Array(cap * 20), i: new Uint32Array(cap * 6), nv: 0, ni: 0 },
      nv = g.position.length / 3;
    const I = g.index,
      start = new Int32Array(comps.ranges.length).fill(-1);
    for (let q = 0; q < I.length; q += 3) {
      const c = comps.comp[I[q]];
      if (start[c] < 0) start[c] = q;
    }
    const build = (D, nV, nI) => {
      const idx = new Uint32Array(I.length + nI);
      let n = 0;
      for (let q = 0; q < I.length; q += 3)
        if (!D[comps.comp[I[q]]]) {
          idx[n++] = I[q];
          idx[n++] = I[q + 1];
          idx[n++] = I[q + 2];
        }
      idx.set(out.i.subarray(0, nI), n);
      const o = { ...g, index: idx.slice(0, n + nI) };
      for (const [f, a, w] of FIELDS) {
        const A = g[f],
          r = new Float32Array(A.length + nV * w);
        r.set(A);
        for (let i = 0, q = A.length; i < nV; i++) for (let k = 0; k < w; k++) r[q++] = out.d[i * 20 + a + k];
        o[f] = r;
      }
      return o;
    };
    let first = g;
    for (const t of tubes) {
      all.push(refine(g, comps, t, drop, out, nv, Math.max(0, start[t.ci])));
      if (was && isHero(t)) first = build(drop, out.nv, out.ni);
    }
    p.geometry = build(drop, out.nv, out.ni);
    tris += (p.geometry.index.length - I.length) / 3;
    if (was) was.set(p.geometry, { ...p, geometry: first });
  }
  return all.length ? { tris, trunks: all } : null;
}
