//
//
//
//
import { clamp, sat, mix, ss, ih, vn, rng, gauss, Field } from './snoise.js';
import { camera, keyAt, plumeClear, wrapA } from './vista.js';
import { crownR, crownOut, SPECIES } from './grow.js';

export const GROVES = {
  gap: 420, //
  extra: -350, //
  car: 4.1, //
  larch: 0.92, //
};

//
//
export function sized(h, d, q) {
  const far = ss(70, 260, d),
    knee = GROVES.car * mix(4.3, 6.5, far) * (0.85 + 0.3 * q),
    over = h - knee;
  if (over <= 0) return h;
  const span = GROVES.car * mix(2.4, 3.5, far) * (0.8 + 0.4 * q);
  return knee + span * (1 - Math.exp(-over / (span * 1.25)));
}

const isLive = (t) => !t.hero && !t.framing && t.species !== 'log' && t.species !== 'snag';

//
function cell(x, z, S, seed, o) {
  const w = S * 0.3,
    u = (x + w * vn(x / (S * 1.6), z / (S * 1.6), seed)) / S,
    v = (z + w * vn(x / (S * 1.6) + 9.1, z / (S * 1.6), seed + 1)) / S;
  const i0 = Math.floor(u),
    j0 = Math.floor(v);
  let best = 9,
    I = 0,
    J = 0;
  for (let j = j0 - 1; j <= j0 + 1; j++)
    for (let i = i0 - 1; i <= i0 + 1; i++) {
      const dx = u - (i + 0.15 + 0.7 * ih(i, j, seed + 2)),
        dz = v - (j + 0.15 + 0.7 * ih(i, j, seed + 3)),
        d = (dx * dx + dz * dz) / (0.6 + 0.6 * ih(i, j, seed + 4));
      if (d < best) {
        best = d;
        I = i;
        J = j;
      }
    }
  o.core = sat(1 - Math.sqrt(best) * 1.3);
  o.a = ih(I, J, seed + 5);
  o.b = ih(I, J, seed + 6);
  return o;
}

//
export function crossingView(E) {
  let best = null,
    far = 70;
  for (const v of E.vista.info) {
    if (!v.main) continue;
    const lat = Math.abs(E.line(v.c.p[0], v.c.p[2]).lat);
    if (lat > far) {
      far = lat;
      best = v;
    }
  }
  return best;
}

export function planGroves(E) {
  const L = E.L,
    V = crossingView(E);
  if (!V) return null;
  const front = L.trainFrontS || ((t) => -130 + 7 * t);
  const c = camera(keyAt(V.sh, 0.5)),
    side = -Math.sign(E.line(c.p[0], c.p[2]).lat) || -1;
  const U = (x, z) => {
    const a = wrapA(Math.atan2(z - c.p[2], x - c.p[0]) - c.az);
    return Math.abs(a) > 1.3 ? NaN : Math.tan(a) / c.tw;
  };
  //
  const toLine = (u) => {
    const a = c.az + Math.atan(u * c.tw),
      dx = Math.cos(a),
      dz = Math.sin(a);
    let d0 = 10,
      d1 = 900;
    if (side * E.line(c.p[0] + dx * d1, c.p[2] + dz * d1).lat < 0) return 900;
    for (let i = 0; i < 16; i++) {
      const m = (d0 + d1) / 2;
      side * E.line(c.p[0] + dx * m, c.p[2] + dz * m).lat < 0 ? (d0 = m) : (d1 = m);
    }
    return d0;
  };
  const at = (u, d) => {
    const a = c.az + Math.atan(u * c.tw);
    return [c.p[0] + Math.cos(a) * d, c.p[2] + Math.sin(a) * d];
  };
  const cams = [0.05, 0.25, 0.45, 0.65, 0.85, 0.97].map((u) => camera(keyAt(V.sh, u)));
  //
  //
  let lo = 0,
    hi = 0;
  const swept = [];
  for (const k of cams) {
    const f = front(k.t),
      cast = (px, pz, d) => {
        const dx = px - k.p[0],
          dz = pz - k.p[2],
          l = Math.hypot(dx, dz) || 1;
        return U(k.p[0] + (dx / l) * (l + d), k.p[2] + (dz / l) * (l + d));
      };
    for (const e of [-1, 1]) {
      const a = k.colAz(e),
        u = U(k.p[0] + Math.cos(a) * (V.de + 60), k.p[2] + Math.sin(a) * (V.de + 60));
      if (u === u) {
        lo = Math.min(lo, u);
        hi = Math.max(hi, u);
      }
    }
    const n = L.trackAt(f + 2, 0, 6),
      m = L.trackAt(f - 40, 0, 10);
    swept.push([cast(n[0], n[2], 60), cast(m[0], m[2], 60)]);
  }
  lo = clamp(lo, -1.3, -0.8);
  hi = clamp(hi, 0.8, 1.3);
  const ok = swept.filter((s) => s[0] === s[0] && s[1] === s[1]);
  if (!ok.length) return null;
  const dir = ok[ok.length >> 1][0] >= ok[ok.length >> 1][1] ? 1 : -1; //
  //
  const A = (u) => u * dir,
    a0 = Math.min(A(lo), A(hi)),
    a1 = Math.max(A(lo), A(hi));
  const q = (arr, p) => arr.slice().sort((x, y) => x - y)[Math.round((arr.length - 1) * p)];
  let back0 =
      q(
        ok.map((s) => A(s[1])),
        0.0,
      ) - 0.12,
    back1 = q(
      ok.map((s) => A(s[0])),
      0.6,
    );
  //
  back1 = Math.min(back1, Math.min(a1, 1.05) - 0.58);
  back0 = clamp(back0, a0 + 0.3, back1 - 0.45);
  //
  const P = [];
  const add = (w, kind, off, top, gold) => {
    const s = P.length ? P.at(-1)[1] : -9;
    P.push([s, s === -9 ? w : s + w, kind, off, top, gold]);
  };
  //
  const rear = back0 - Math.max(a0, -1.05),
    r0 = back0 - rear;
  if (rear > 0.75) {
    add(r0 + rear * 0.28, 'grove', -14, 1.15, 0.8);
    add(rear * 0.2, 'bay', 45, 0.85, 0.3);
    add(Math.min(0.22, rear * 0.27), 'gap', 0, 0, 0);
    P.push([P.at(-1)[1], back0, 'grove', 30, 1.0, 0.7]);
  } else if (rear > 0.5) {
    add(r0 + rear * 0.3, 'grove', -14, 1.3, 0.8);
    add(rear * 0.4, 'gap', 0, 0, 0);
    P.push([P.at(-1)[1], back0, 'grove', 30, 1.2, 0.6]);
  } else {
    add(r0 + rear * 0.55, 'grove', -14, 1.1, 0.8);
    P.push([P.at(-1)[1], back0, 'bay', 40, 0.9, 0.5]);
  }
  P.push([back0, mix(back0, back1, 0.3), 'dark', 22, 1.0, 0.3]);
  P.push([P.at(-1)[1], back1, 'dark', 4, 1.15, 0]);
  //
  const fore = Math.min(a1, 1.05) - back1;
  add(clamp(fore * 0.27, 0.13, 0.24), 'grove', -14, 1.15, 1);
  add(0.05, 'bay', 40, 0.8, 0.4);
  add(clamp(fore * 0.36, 0.18, 0.28), 'gap', 0, 0, 0);
  add(0.06, 'bay', 50, 0.85, 0.4);
  add(0.26, 'grove', -14, 1.2, 0.8);
  P.push([P.at(-1)[1], 9, 'keep', 0, 1, 0]);
  P.unshift([-9, a0 - 0.12, 'keep', 0, 1, 0]);
  P[1][0] = a0 - 0.12;
  const DL = new Float32Array(81);
  for (let i = 0; i <= 80; i++) DL[i] = toLine(-1.6 + i * 0.04);
  const d0 = (u) => {
    const f = clamp((u + 1.6) / 0.04, 0, 79.999),
      i = f | 0;
    return mix(DL[i], DL[i + 1], f - i);
  };
  return { V, c, U, A, at, d0, P };
}

export function regroup(E, trees, H) {
  const G = planGroves(E);
  if (!G) return null;
  const { L, T } = E,
    { c, P, U, A, at, d0 } = G;
  const out = { cut: 0, grown: 0, gaps: P.filter((p) => p[2] === 'gap').length };
  const idx = (a) => {
    for (let i = 0; i < P.length; i++) if (a < P[i][1]) return i;
    return P.length - 1;
  };
  const soft = (a, k, w) => {
    let s = 0;
    for (let i = -2; i <= 2; i++) s += P[idx(a + (i * w) / 2)][k];
    return s / 5;
  };
  //
  const lobe = (a, l) => 0.045 * vn(l / 30, a > 0 ? 4.1 : 8.7, 939) + 0.04 * vn(l / 70, a > 0 ? 1.3 : 6.2, 938);
  const warp = (a, l, x, z) =>
    a +
    lobe(a, l) +
    0.06 * vn(l / 60, a > 0 ? 9.3 : 3.3, 941) +
    0.06 * vn(x / 30, z / 30, 942) +
    0.025 * vn(x / 10, z / 10, 943) +
    ((0.05 * Math.min(l, 450)) / 300) * (a > 0 ? -0.3 : 0.8);
  const depthOf = (x, z) => Math.hypot(x - c.p[0], z - c.p[2]);
  //
  //
  const front = L.trainFrontS || ((t) => -130 + 7 * t);
  const tCross = Math.min(...E.vista.info.filter((v) => v.main && v.sh.t0 >= G.V.sh.t0 - 6).map((v) => v.sh.t0));
  const early = [];
  for (const v of E.vista.info) {
    if (v.sh.t0 >= tCross) continue;
    for (const u of [0.1, 0.5, 0.9]) {
      const k = camera(keyAt(v.sh, u)),
        f = front(k.t),
        pts = [];
      for (const [b, up] of [
        [6, 3],
        [0, 3],
        [-8, 4],
        [-8, 10],
        [-18, 10],
        [-28, 12],
      ]) {
        const g = k.proj(...L.trackAt(f + b, 0, up));
        if (g) pts.push(g);
      }
      if (!pts.length) continue;
      const o = {
        k,
        w: Math.max(...pts.map((g) => g.w)),
        x0: Math.min(...pts.map((g) => g.x)),
        x1: Math.max(...pts.map((g) => g.x)),
      };
      early.push({ ...o, wide: v.wide });
    }
  }
  //
  const holdCache = new Map();
  const hold = (x, y, z) => {
    const key = (Math.floor(x / 6) + 1024) * 2048 + Math.floor(z / 6) + 1024;
    let h = holdCache.get(key);
    if (h !== undefined) return h;
    h = 0;
    for (const o of early) {
      const g = o.k.proj(x, y + 8, z);
      if (!g || g.w > 900) continue;
      const inside = ss(1.35, 1.0, Math.abs(g.x)) * ss(-1.6, -1.1, g.y);
      if (!inside) continue;
      const close = ss(120, 80, g.w);
      //
      const backs = o.wide && g.w > o.w ? ss(0.35, 0.05, Math.max(o.x0 - g.x, g.x - o.x1)) * ss(700, 400, g.w) : 0;
      h = Math.max(h, inside * Math.max(close, backs, o.wide ? 0.5 * ss(400, 150, g.w) : 0));
      if (h > 0.99) break;
    }
    holdCache.set(key, h);
    return h;
  };
  //
  const NB = 64,
    U0 = (a) => ((a + 1.6) / 3.2) * NB,
    cols = Array.from({ length: NB }, () => []);
  const mine = [];
  for (const t of trees) {
    const snag = t.species === 'snag';
    if (!isLive(t) && !snag) continue;
    const d = depthOf(t.x, t.z);
    if (d > 1300) continue;
    const u = U(t.x, t.z);
    if (!(Math.abs(u) < 1.6)) continue;
    const l = d - d0(u);
    if (l < 4 || l > 800) continue;
    const a = A(u),
      r = { t, u, a, l, d };
    mine.push(r);
    if (t.height > 7 && l < 300) cols[clamp(U0(a) | 0, 0, NB - 1)].push(l);
  }
  const b0 = cols.map((s) => (s.length > 2 ? s.sort((m, n) => m - n)[1] : NaN));
  const base = b0.map((_, i) => {
    let s = 0,
      w = 0;
    for (let j = -3; j <= 3; j++) {
      const v = b0[i + j];
      if (v === v && v !== undefined) {
        s += v;
        w++;
      }
    }
    return w ? s / w : 60;
  });
  const baseAt = (a) => {
    const f = clamp(U0(a) - 0.5, 0, NB - 1.001),
      i = f | 0;
    return mix(base[i], base[i + 1], f - i);
  };
  const frontAt = (a, x, z) => {
    const off = soft(a, 3, 0.08),
      b = baseAt(a),
      f = off < 0 ? mix(b, 12, sat(-off / 12)) : Math.min(b, 140) + off;
    return Math.max(
      10,
      f +
        mix(0.4, 1, ss(-12, 10, off)) *
          (16 * vn(a * 9, 1.7, 944) + 10 * vn(a * 23, 5.1, 937) + 6 * vn(x / 6, z / 6, 945)),
    );
  };
  const lay = (a, l, x, z) => {
    const w = warp(a, l, x, z);
    let i = idx(w),
      p = P[i];
    const deep = GROVES.gap * (0.8 + 0.3 * vn(a * 9, 2.2, 946)) + Math.min(baseAt(w), 60);
    let rim = Math.min(w - p[0], p[1] - w),
      shift = 0;
    if (p[2] === 'gap') {
      //
      const rel = sat((l - baseAt(w)) / GROVES.gap),
        half = (p[1] - p[0]) / 2,
        left = w - p[0] < p[1] - w;
      //
      const sd = left ? 1.5 : 7.5,
        bulge = 0.5 * vn(l / 24, sd, 947) + 0.3 * vn(l / 9, sd, 936) + 0.35 * vn(l / 55, sd, 935);
      const taper = half * (0.72 * ss(0.1, 1, rel) * (left ? 1 : 0.65) - 0.08 + bulge) - 0.04 * ss(60, 10, l);
      rim -= taper;
      if (rim < 0) {
        shift = -rim;
        i += left ? -1 : 1;
        p = P[i];
        rim = shift;
      }
      return fin(w, i, p, rim, deep, x, z, l, shift ? shift : -1);
    }
    return fin(w, i, p, rim, deep, x, z, l, -1);
  };
  function fin(w, i, p, rim, deep, x, z, l, shift) {
    const gapL = P[i - 1]?.[2] === 'gap' ? Math.max(0, w - p[0]) : 9,
      gapR = P[i + 1]?.[2] === 'gap' ? Math.max(0, p[1] - w) : 9;
    return {
      w,
      p,
      kind: p[2],
      back: l - frontAt(clamp(w, p[0], p[1]), x, z),
      flank: shift >= 0 ? shift : Math.min(gapL, gapR),
      rim,
      deep,
      fade: ss(260, 120, l - baseAt(clamp(w, p[0], p[1]))),
    };
  }
  //
  const band = new Field(256, 512),
    rise = new Field(256, 512),
    had = new Field(128, 512);
  for (const r of mine) if (r.t.height > 9 && had.inside(r.t.x, r.t.z)) had.d[had.idx(r.t.x, r.t.z)]++;
  for (const v of E.vista.info) {
    if (v === G.V || !v.main) continue;
    for (const u of [0.2, 0.45, 0.7, 0.95]) {
      const k = camera(keyAt(v.sh, u)),
        f = front(k.t);
      for (let b = 2; b <= 30; b += 4) {
        const e = L.trackAt(f - b, 0, b < 12 ? 9 : 12),
          dx = e[0] - k.p[0],
          dz = e[2] - k.p[2],
          l = Math.hypot(dx, dz) || 1;
        let first = 0;
        for (let d = l + 15; d < l + 260; d += 4) {
          const x = k.p[0] + (dx / l) * d,
            z = k.p[2] + (dz / l) * d;
          if (!band.inside(x, z)) break;
          const y = T.heightAt(x, z),
            need = k.p[1] + ((e[1] - k.p[1]) * d) / l - y;
          if (!first && need < 26 && had.at(x, z) > 0.6) first = d;
          if (!first) continue;
          if (d > first + 36) break;
          const R = 3,
            i0 = ((x - band.x0) / 4) | 0,
            j0 = ((z - band.z0) / 4) | 0;
          for (let j = -R; j <= R; j++)
            for (let i = -R; i <= R; i++) {
              const q = (j0 + j) * 256 + i0 + i;
              if (q < 0 || q >= 65536) continue;
              const wgt = ss(R + 1, R - 1.5, Math.hypot(i, j)) * ss(first + 40, first + 24, d);
              if (wgt > band.d[q]) band.d[q] = wgt;
              rise.d[q] = Math.max(rise.d[q], Math.min(need, 16));
            }
        }
      }
    }
  }
  const bandAt = (x, z) => (band.inside(x, z) ? band.at(x, z) : 0);
  const C1 = {},
    C2 = {};
  const gone = new Set(),
    grow = [];
  let goldN = 0,
    allN = 0;
  const species = (t, sp) => {
    const s = SPECIES.indexOf(t.species);
    t.radius *= crownR(sp, t.height) / crownR(Math.max(0, s), t.height);
    t.species = SPECIES[sp];
    if (!sp) t.hue = 0.35 + 0.3 * ih((t.x * 8) | 0, (t.z * 8) | 0, 77);
  };
  //
  const resize = (t, h) => {
    h = clamp(h, Math.min(2.5, t.height), t.height);
    if (t.height - h < 0.3) return;
    const sp = Math.max(0, SPECIES.indexOf(t.species));
    t.radius *= crownR(sp, h) / crownR(sp, t.height);
    t.height = h;
  };
  //
  let d0a = 9,
    d1a = -9;
  for (const p of P)
    if (p[2] === 'dark') {
      d0a = Math.min(d0a, p[0]);
      d1a = Math.max(d1a, p[1]);
    }
  const shade = (w, x, z) => {
    const e = Math.min(w - d0a, d1a - w) + 0.08 * vn(x / 14, z / 14, 934);
    return w - d0a < d1a - w ? ss(0.0, 0.16, e) : ss(-0.03, 0.07, e);
  };
  //
  const reach = (r) => Math.abs(r.u) < 1.1 && r.l < 300;
  const was = [0, 0];
  for (const r of mine)
    if (reach(r) && isLive(r.t) && r.t.height > 6) {
      was[0]++;
      if (r.t.species === 'larch') was[1]++;
    }
  //
  for (const r of mine) {
    const t = r.t,
      ix = Math.round(t.x * 16),
      iz = Math.round(t.z * 16),
      q = (s) => ih(ix, iz, 9600 + s);
    const o = lay(r.a, r.l, t.x, t.z);
    if (o.kind === 'keep') continue;
    const held = hold(t.x, t.y, t.z);
    const bd =
      o.kind === 'dark' ? 0 : bandAt(t.x, t.z) + 0.45 * vn(t.x / 12, t.z / 12, 948) + 0.25 * vn(t.x / 5, t.z / 5, 933);
    if (bd > 0.5 && held < 0.5 && t.species !== 'snag' && (o.kind === 'gap' || o.back < 0 || o.p[5] < 0.9)) {
      if (o.kind === 'gap' || o.back < 0) {
        resize(t, Math.max(6, rise.at(t.x, t.z) - 1) * (0.6 + 0.75 * q(5)) * (1 + 0.35 * vn(t.x / 15, t.z / 15, 949)));
        if ((t.species === 'larch' || t.species === 'pine') && q(8) < 0.5) species(t, q(9) < 0.4 ? 2 : 1);
        continue;
      }
    }
    if (t.species === 'snag') {
      if (
        held < 0.5 &&
        q(12) < 0.5 &&
        (o.kind === 'gap' ? r.l < o.deep : o.back < 0 || (o.kind === 'dark' && o.back < 150))
      )
        gone.add(t);
      continue;
    }
    if (o.kind === 'gap') {
      cell(t.x, t.z, 11, 982, C2);
      if (r.l < o.deep) {
        //
        const side = ss(0.045, 0.0, o.rim) * ss(0.4, 0.8, C2.a) * 0.85,
          isle = C2.b > 0.94 && o.rim > 0.04 ? 0.5 * ss(0.1, 0.5, C2.core) : 0;
        const keep = Math.max(
          ss(o.deep - 90, o.deep, r.l + 50 * (C2.a - 0.5)) * 0.8,
          Math.max(side, isle) * 0.7,
          held > 0.7 ? (held - 0.7) * 3 : 0,
        );
        if (q(1) > keep) {
          gone.add(t);
          out.cut++;
          continue;
        }
        if (held < 0.7)
          resize(t, r.l > o.deep - 110 ? t.height * (0.5 + 0.45 * q(2)) : 3 + 10 * q(2) ** 1.5 + 6 * side);
      } else if (held < 0.5 && r.l < o.deep + 80)
        resize(t, t.height * mix(0.75, 1, ss(o.deep, o.deep + 80, r.l)) * (0.85 + 0.15 * q(2)));
      continue;
    }
    const wgt = o.fade * (1 - held);
    //
    if (held < 0.5 && r.l < 320) {
      const dT = E.line(t.x, t.z).d;
      resize(
        t,
        mix(
          sized(t.height, dT, sat(0.5 + 0.8 * vn(t.x / 25, t.z / 25, 931) + 0.3 * (q(13) - 0.5))),
          t.height,
          ss(220, 320, r.l),
        ),
      );
    }
    if (wgt < 0.15) continue;
    cell(o.w * 200, r.l / 2.2, 14, 952, C1);
    cell(t.x, t.z, 7, 962, C2);
    if (o.back < -2 && q(3) > 1 - wgt + (C2.a > 0.82 ? 0.4 * ss(-25, -5, o.back) : 0)) {
      gone.add(t);
      out.cut++;
      continue;
    }
    const dark = shade(o.w, t.x, t.z) * (held > 0.3 ? 0.5 : 1);
    //
    const flankW = 0.03 + 0.06 * C2.b;
    const rim = Math.max(
      (1 - ss(0, 28, o.back)) * (o.p[3] < 0 ? 0.45 : 1),
      0.8 * (1 - ss(0, flankW, o.flank + 0.03 * (C1.a - 0.5))),
      (1 - dark) * 0.8 * (1 - ss(0, 0.04, o.rim)),
    );
    if (dark < 0.7 && q(4) < 0.5 * rim * wgt * (o.flank < flankW ? 0.5 + 1.6 * C1.a : 0.6)) {
      gone.add(t);
      out.cut++;
      continue;
    }
    //
    const k5 = q(5),
      age = k5 > (o.p[3] < 0 ? 0.5 : 0.65) ? 1.1 : k5 > 0.18 ? 0.78 + 0.3 * k5 : 0.58 + 0.8 * k5;
    let m =
      Math.min(1.15, soft(o.w, 4, 0.1) * (0.86 + 0.3 * C1.a)) *
      age *
      mix(1, 0.4 + 0.4 * q(6), rim * (q(7) > 0.8 ? 0.3 : 0.95));
    if (t.height < 7) m = Math.max(m, 0.9);
    m = mix(m, 0.72 + 0.36 * sat(0.55 + 1.2 * vn(o.w * 9, 2.5, 932)) - 0.1 * q(16) ** 2, dark);
    resize(t, t.height * mix(1, Math.min(1, m), wgt * ss(0.1, 0.6, wgt)));
    if (!t.skip && t.height > 4 && q(14) < 0.5) t.crowd = sat(t.crowd + (q(15) - 0.6) * 0.7);
    if (o.back < 170 + 50 * q(10)) {
      const f3 = 0.6 * C1.b + 0.4 * C2.b,
        share = Math.max(soft(o.w, 5, 0.1), o.p[2] === 'dark' ? 0 : 0.35 * o.p[5]) * mix(1, 0.7, ss(90, 260, r.l));
      r.fam = f3 * 0.9 + 1.3 * share + 0.38 * q(8) - 2.6 * dark * dark - 0.3 * dark;
      grow.push(r);
      if (t.species === 'larch') goldN++;
      allN++;
    }
  }
  //
  grow.sort((m, n) => n.fam - m.fam);
  //
  const fam = new Set(grow);
  let nA = 0,
    nG = 0,
    fA = 0;
  for (const r of mine)
    if (reach(r) && isLive(r.t) && r.t.height > 6 && !gone.has(r.t)) {
      nA++;
      if (fam.has(r)) fA++;
      else if (r.t.species === 'larch') nG++;
    }
  const share0 = fA > 20 ? (((GROVES.larch * was[1]) / Math.max(1, was[0])) * nA - nG) / fA : goldN / Math.max(1, allN);
  const keepL = Math.round(allN * clamp(share0 * 1.1, 0.2, 0.55));
  grow.forEach((r, i) => {
    const t = r.t,
      want = i < keepL;
    if (want && t.species !== 'larch') species(t, 0);
    else if (!want && t.species === 'larch') species(t, i % 3 ? 1 : 2);
  });
  //
  const freed = [...gone].filter((t) => !t.skip).length + (H.freed || 0) + GROVES.extra;
  let n = 0;
  for (const t of trees) if (!gone.has(t)) trees[n++] = t;
  trees.length = n;
  const HC = 4,
    cells = new Map(),
    key = (i, j) => (i + 4096) * 8192 + j + 4096;
  const put = (t) => {
    const k = key(Math.floor(t.x / HC), Math.floor(t.z / HC));
    const s = cells.get(k);
    s ? s.push(t) : cells.set(k, [t]);
  };
  for (const t of trees) if (!t.skip && t.height > 3 && depthOf(t.x, t.z) < 900) put(t);
  const free = (x, z, r) => {
    const i0 = Math.floor(x / HC),
      j0 = Math.floor(z / HC),
      m = Math.ceil(r / HC);
    for (let i = -m; i <= m; i++)
      for (let j = -m; j <= m; j++) {
        const s = cells.get(key(i0 + i, j0 + j));
        if (s) for (const o of s) if ((o.x - x) ** 2 + (o.z - z) ** 2 < r * r) return false;
      }
    return true;
  };
  let id = trees.reduce((m, t) => Math.max(m, t.id), 0) + 1000;
  for (const t of gone) id = Math.max(id, t.id + 1000);
  const tA = L.TRESTLE?.sStart ?? -44,
    tB = L.TRESTLE?.sEnd ?? 26;
  const Q = rng(5150);
  const plant = (x, z, h, sp, crowd) => {
    if (out.grown >= freed || !free(x, z, 1.3 + 0.13 * h) || H.dist(x, z) > H.nearR + 60) return false;
    const y = T.heightAt(x, z),
      p = E.line(x, z),
      s = p.s,
      d = p.d,
      py = p.y;
    if (d < 10 || py - y > 8 + Math.max(0, d - 80) || hold(x, y, z) > 0.3) return false;
    if (T.waterAt?.(x, z) || E.WD[E.G.idx(x, z)] < 6 || E.occupied(x, z) || (T.apronAt?.(x, z) || 0) > 0.1)
      return false;
    h = Math.min(sized(h, d, sat(0.5 + 0.8 * vn(x / 25, z / 25, 931))), 26, H.room(x, y, z));
    if (h < 3) return false;
    const r = crownR(sp, h, 0.5);
    if (d < (s > tA - 6 && s < tB + 6 ? 12 : 10) + (y + h > py ? 0.5 * r : 0) || plumeClear(L, s, d, y + h - py, r))
      return false;
    if (H.foot(x, z) < 0.45 || !H.fits(x, y, z, h, r)) return false;
    id++;
    const v = (0.9 + 0.18 * Q()) * (sp ? 0.88 : 1),
      yaw = Q() * 6.2832;
    const t = {
      x,
      y,
      z,
      id,
      species: SPECIES[sp],
      age: clamp(0.2 + h / 40, 0.15, 0.9),
      height: h,
      yaw,
      tint: [v, v, v],
      hue: sp ? Q() : 0.35 + 0.3 * Q(),
      vigor: 0.85,
      crowd,
      form: 'normal',
      hero: false,
      radius: crownOut(sp, h, crowd * 0.6),
      openYaw: yaw,
    };
    if (H.apron?.(t)) return false;
    put(t);
    trees.push(t);
    out.grown++;
    return true;
  };
  const lo = A(P[1][0]),
    hi = A(P.at(-1)[0]);
  for (let i = 0; i < 2600 && out.grown < freed; i++) {
    const u = mix(Math.min(lo, hi), Math.max(lo, hi), Q()),
      off = -30 + 220 * Q() ** 1.6,
      r1 = Q(),
      r2 = Q(),
      a = A(u);
    const l = Math.max(10, frontAt(a, 0, 0) + off),
      [x, z] = at(u, d0(u) + l);
    const o = lay(a, l, x, z);
    if (o.kind === 'keep') continue;
    cell(x, z, 12, 972, C2);
    const cl = ss(0.05, 0.55, C2.core),
      dk = shade(o.w, x, z),
      dark = dk > 0.6;
    let pr, h;
    if (o.kind === 'gap') {
      pr = 0.3 * ss(0.035, 0, o.rim) * cl * ss(0.5, 0.8, C2.a);
      h = 3.5 + 7 * r1;
    } else if (o.back < 0) {
      pr = 0.5 * ss(-32, 0, o.back) * cl;
      h = 3.5 + 7 * ss(-30, 0, o.back) * (0.4 + 1.0 * r1);
    } else {
      pr = (dark ? 0.95 : 0.4 + 0.55 * cl) * ss(-0.04, 0.04, o.flank + 0.04 * C2.a);
      h = mix(7, dark ? 23 : 20, ss(-4, 30, o.back)) * (0.6 + 0.55 * r1);
    }
    if (r2 > pr) continue;
    const gold = Q() < (1 - dk) * clamp(0.05 + 0.7 * soft(o.w, 5, 0.1), 0, 0.8) * (0.4 + 1.0 * ss(0.3, 0.7, C2.b)),
      m = 2 + ((Q() * 4) | 0);
    for (let j = 0; j < m; j++)
      plant(
        x + gauss(Q) * 3,
        z + gauss(Q) * 3,
        Math.max(3.5, h * (j ? 0.45 + 0.55 * Q() : 1)),
        Q() < (gold ? 0.82 : 0.03 * (1 - dk)) ? 0 : Q() < 0.4 ? 2 : 1,
        o.back < 10 ? 0.35 : 0.4 + 0.4 * r1,
      );
  }
  return out;
}
