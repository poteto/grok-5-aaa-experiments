//
//
//
import { frame, footAt, cutAt, clamp, ss, mix, hash, fbm } from '../../../world/geo/shelf.js';
import { SUN_DIR } from '../../../world/sun.js';
import { crownOut } from '../grow.js';
import { rng } from '../snoise.js';
import { treeSeat } from '../seams.js';

const SPI = { larch: 0, fir: 1, spruce: 2, pine: 3 };
//
export const FILL = {
  fill: 1,
  high: 0.7,
  low: 0.64,
  vale: 0.26,
  late: 1.06,
  lift: 0.06,
  close: 250,
  warm: 0.4,
  full: 0.6,
};

//
export function engineGuard(L, cams) {
  const S = L.SUN_DIR || SUN_DIR,
    hl = Math.hypot(S[0], S[2]) || 1,
    sx = S[0] / hl,
    sz = S[2] / hl,
    rise = S[1] / hl,
    seg = [];
  for (const c of cams) {
    if (c.low) continue;
    const f = L.trainFrontS(c.t);
    for (let d = -26; d <= 3; d += 3) {
      const p = L.trackAt(f + d, 1.2, 0.8);
      seg.push([p, [p[0] + sx * 160, p[1] + rise * 160, p[2] + sz * 160], 2.5]);
    }
    for (let d = -24; d <= 1; d += 2.5) seg.push([c.p, L.trackAt(f + d, 1.5, 0.3), 1.5]);
  }
  const b = [1e9, 1e9, -1e9, -1e9];
  for (const [o, p] of seg)
    for (const q of [o, p]) {
      b[0] = Math.min(b[0], q[0]);
      b[1] = Math.min(b[1], q[2]);
      b[2] = Math.max(b[2], q[0]);
      b[3] = Math.max(b[3], q[2]);
    }
  return (x, y, z, r) => {
    let top = 1e9;
    if (x < b[0] - 8 || z < b[1] - 8 || x > b[2] + 8 || z > b[3] + 8) return top;
    for (const [o, p, m] of seg) {
      const dx = p[0] - o[0],
        dz = p[2] - o[2],
        u = ((x - o[0]) * dx + (z - o[2]) * dz) / (dx * dx + dz * dz);
      if (u > -0.01 && u < 1 && Math.hypot(x - o[0] - dx * u, z - o[2] - dz * u) < r + m)
        top = Math.min(top, o[1] + (p[1] - o[1]) * u - y - 0.5);
    }
    return top;
  };
}

//
function seenArea(c, list, W = 160, Hh = 90) {
  const Z = new Float32Array(W * Hh).fill(1e9),
    ID = new Int32Array(W * Hh).fill(-1),
    A = new Float32Array(list.length);
  list.forEach((t, n) => {
    const q = c.proj(t.x, t.y + t.height * 0.5, t.z);
    if (!q || Math.abs(q.x) > 1.15 || Math.abs(q.y) > 1.4) return;
    const k = Hh / 2 / c.th / q.w,
      hh = (t.height * k) / 2,
      hw = Math.max(0.5, (t.radius || t.height * 0.15) * k),
      X = ((q.x + 1) / 2) * W,
      Y = ((1 - q.y) / 2) * Hh - hh;
    for (let j = Math.max(0, Y | 0); j <= Math.min(Hh - 1, Y + hh * 1.6); j++) {
      const w = hw * Math.min(1, 0.3 + (j - Y) / (1.6 * hh + 1e-6));
      for (let i = Math.max(0, (X - w) | 0); i <= Math.min(W - 1, X + w); i++) {
        const e = j * W + i;
        if (q.w < Z[e]) {
          Z[e] = q.w;
          ID[e] = n;
        }
      }
    }
  });
  for (const n of ID) if (n >= 0) A[n]++;
  return A;
}

export function fillShelf(ctx, out, K) {
  const { L, T, H, cams, late, P, st, mk, clsFor, ceil, size, flank, ground, slope, clump, room } = K;
  const O = {};
  for (const k in FILL) O[k] = P('shelf.f' + k, FILL[k]);
  const R = rng(9113),
    guard = engineGuard(L, cams),
    rock = T.shelfRock?.topAt;
  const live = (t) => SPI[t.species] !== undefined && !t.hero && !t.scrub && !t.ruler && !t.framing;
  const near = (t) => t.x < -60 && t.x > -1000 && Math.abs(t.z) < 700 && t.height > 1.5;
  const gold = (A, list) => {
    let g = 0;
    for (let i = 0; i < list.length; i++) if (list[i].species === 'larch') g += A[i];
    return g;
  };
  Object.assign(st, { fill: 0, warm: 0, guard: 0 });
  let w = 0;
  for (const t of out) {
    if (!t.hero && t.height > 1) {
      const g = guard(t.x, t.y, t.z, Math.max(t.radius || 0, t.height * 0.18));
      if (t.height > g) {
        st.guard++;
        if (g < 4) continue;
        const k = (g * 0.85) / t.height;
        if (t.radius) t.radius *= k ** 0.72;
        if (t.h0) t.h0 *= k;
        t.height *= k;
        if (t.cls) t.cls = clsFor(t.height, 0.6);
      }
    }
    out[w++] = t;
  }
  out.length = w;
  const pre = out.filter(near),
    before = late.map((c) => gold(seenArea(c, pre), pre));
  //
  const group = (x, z) => clamp(0.6 * clump(x, z, 18, 911).b + 0.4 * (0.5 + fbm(x / 45, z / 45, 912, 2)));
  //
  const back = (x, y, z) => {
    let k = 0;
    for (const c of cams) {
      if (c.low || !c.nose || !c.tend) continue;
      const q = c.proj(x, y + 8, z);
      if (q) k = Math.max(k, ss(c.tend.x - 0.1, c.tend.x + 0.2, q.x) * (1 - ss(c.nose.x + 0.25, c.nose.x + 0.6, q.x)));
    }
    return k;
  };
  //
  const occ = new Map(),
    key = (i, j) => (i + 4000) * 8000 + j + 4000;
  const mark = (t) => {
    const k = key(Math.floor(t.x / 3), Math.floor(t.z / 3)),
      l = occ.get(k);
    if (l) l.push(t);
    else occ.set(k, [t]);
  };
  for (const t of out) if (t.x < -70 && t.x > -520 && t.z > -320 && t.z < 260) mark(t);
  const N = { n: 0, d: 0 };
  const around = (x, z, r) => {
    N.n = 0;
    N.d = 1e9;
    const i = Math.floor(x / 3),
      j = Math.floor(z / 3),
      m = Math.ceil(r / 3);
    for (let a = -m; a <= m; a++)
      for (let b = -m; b <= m; b++)
        for (const t of occ.get(key(i + a, j + b)) || []) {
          const e = Math.hypot(t.x - x, t.z - z);
          N.d = Math.min(N.d, e);
          if (e < r && t.height > 7) N.n++;
        }
    return N;
  };
  //
  const roof = (x, y, z) => {
    let up = 1e9;
    const top = ceil(x, y, z);
    if (top > 1e8) return top;
    for (const c of cams) {
      const q = c.proj(x, y, z);
      if (!q || Math.abs(q.x) > 1.25 || q.w > 1400) continue;
      const k = c.low
        ? !c.tend || !c.nose
          ? 0
          : 1 - ss(c.tend.x - 0.3, c.tend.x, q.x) * (1 - ss(c.nose.x, c.nose.x + 0.2, q.x))
        : 0.6;
      up = Math.min(up, q.w * c.th * O.lift * k);
    }
    return top + (up < 1e9 ? up : 0);
  };
  const put = (x, z, h, sp, id, gap) => {
    const { s, lat } = frame(x, z);
    if (!ground(s, lat) || around(x, z, 3).d < gap) return;
    const y = H(x, z),
      rt = rock?.(x, z);
    if ((rt != null && rt - y > 2) || slope(x, z, 2) > 1.3 || T.waterAt?.(x, z) || ctx.works?.footprintAt?.(x, z) > 0.2)
      return;
    const top = Math.min(roof(x, y, z) - y, guard(x, y, z, h * 0.18));
    if (h > top) h = top * (0.75 + 0.25 * R());
    if (h < 5) return;
    const t = mk(x, y, z, h, sp, size(x, y, z, h)[1], {
      cls: clsFor(h, 0.8),
      clump: id,
      crowding: 0.5,
      wide: 0.8 + 0.5 * R(),
    });
    const sy = treeSeat(ctx, t);
    if (sy == null) return;
    t.y = sy;
    mark(t);
    out.push(t);
    st.fill++;
    return t;
  };
  if (O.fill > 0)
    for (let s = -330, step = 11 / Math.sqrt(O.fill); s < -100; s += step)
      for (let e = 2; e < 130; e += step) {
        const a = s + R() * step,
          b = e + R() * step,
          [x, , z] = L.trackAt(a, -(footAt(a) + cutAt(a) / 3 + 4.5 + b), 0);
        if (around(x, z, 8).n > 2 || R() > 0.7 + fbm(x / 26, z / 26, 913, 2)) continue;
        const id = 700000 + ((a + 1000) | 0) * 1000 + (b | 0),
          lead = mix(9, 19, ss(0, 45, b)) * (0.7 + 0.6 * R()),
          m = 1 + ((R() * 5) | 0);
        const pick = () =>
            R() < clamp(0.4 + (group(x, z) - 0.5) * 1.4, 0.05, 0.9) ? 'larch' : R() < 0.55 ? 'fir' : 'spruce',
          sp = pick();
        if (!put(x, z, lead, sp, id, 3)) continue;
        for (let i = 0; i < m; i++) {
          const g = R() * 6.283,
            r = 2.5 + 4.5 * R();
          put(
            x + Math.cos(g) * r,
            z + Math.sin(g) * r,
            Math.max(5.5, lead * (0.45 + 0.45 * R())),
            R() < 0.75 ? sp : pick(),
            id,
            2,
          );
        }
      }
  //
  const list = out.filter(near),
    n = list.length,
    E = [new Float32Array(n), new Float32Array(n)],
    F = late.map((c) => seenArea(c, list));
  for (const c of cams)
    if (c.u !== 0.25 && c.u !== 0.75) {
      const A = seenArea(c, list),
        e = E[+c.low];
      for (let i = 0; i < n; i++) e[i] += A[i];
    }
  const now = F.map((A) => gold(A, list)),
    cap = before.map((b) => b * O.late),
    tot = [0, 0, 0],
    had = [0, 0, 0],
    cand = [],
    side = new Int8Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    const t = list[i];
    if (!live(t) || t.height < 2.5) continue;
    const { s, lat } = frame(t.x, t.z);
    if (s > -98 || s < -800) continue;
    const dn = (side[i] = lat < 0 ? 0 : 1),
      a = dn ? 2 : 0;
    tot[a] += E[0][i];
    tot[1] += E[1][i];
    if (t.species === 'larch') {
      had[a] += E[0][i];
      had[1] += E[1][i];
      continue;
    }
    const seen = E[0][i] + E[1][i];
    if (!seen || t.species === 'pine') continue;
    let cost = 0;
    F.forEach((A, v) => (cost += A[i] / Math.max(before[v], 1)));
    const bias = dn ? 0 : 0.35 * back(t.x, t.y, t.z) - 0.5 * flank(t.x, t.y, t.z);
    cand.push({
      i,
      t,
      a,
      sc: 1.6 * group(t.x, t.z) + bias + 0.3 * hash(t.id | 0, 5, 916) + 0.2 * Math.log(1 + seen / (cost * 1000 + 10)),
    });
  }
  cand.sort((p, q) => q.sc - p.sc);
  const goal = [O.high, O.low, O.vale].map((g, k) => g * tot[k]);
  for (const { i, t, a } of cand) {
    const e0 = E[0][i],
      e1 = E[1][i];
    if ((e0 && had[a] > goal[a]) || (e1 && had[1] > goal[1]) || F.some((A, v) => A[i] && now[v] + A[i] > cap[v]))
      continue;
    if (t.radius) t.radius *= crownOut(0, t.height, 0.4) / crownOut(SPI[t.species], t.height, 0.4);
    t.species = 'larch';
    delete t.specimen;
    st.warm++;
    if (t.cls === 'under' || t.cls === 'bare' || t.cls === 'ruler') delete t.cls;
    had[a] += e0;
    had[1] += e1;
    F.forEach((A, v) => (now[v] += A[i]));
  }
  st.share = had.map((h, k) => +(h / Math.max(tot[k], 1)).toFixed(2));
  st.late = now.map((g, v) => +(g / Math.max(before[v], 1)).toFixed(2));
  //
  const big = [];
  //
  const stage = (x, z) => {
    let i = ((Math.imul(Math.round(x * 8), 73856093) ^ Math.imul(Math.round(z * 8), 19349663)) | 0) + 3;
    i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
    i = Math.imul(i ^ (i >>> 16), 0x45d9f3b);
    return ((i ^ (i >>> 16)) >>> 0) / 4294967296;
  };
  for (let i = 0; i < n; i++) {
    const t = list[i],
      seen = E[0][i] + E[1][i];
    if (side[i] < 0 || t.species !== 'larch' || !seen) continue;
    const u = hash(t.id | 0, 6, 916),
      g = group(t.x, t.z) - 0.5;
    t.hue = clamp(0.45 + O.warm * 0.5 + 0.3 * (u - 0.5) + 0.2 * g, 0.3, 0.85);
    if (t.skip) continue;
    t.warm = clamp(O.warm + 0.7 * (u - 0.5) + 0.5 * g, -0.6, 0.9) || 0.01;
    t.clump ??= 600000 + clump(t.x, t.z, 18, 911).id;
    t.s2w = Math.max(t.s2w || 0, O.full);
    if (t.dress && !t.seat && t.form === 'normal' && t.height > 6 && seen > 6)
      big.push([seen * (side[i] ? 0.4 : 1), t]);
  }
  big.sort((p, q) => q[0] - p[0]);
  for (const [, t] of big.slice(0, room ? O.close : O.close / 3)) {
    delete t.dress;
    t.s2 = 1;
    t.seat = true;
    t.canopyLight = 0.75 + 0.2 * R();
    st.close++;
  }
  if (O.warm > 0)
    for (let i = 0; i < n; i++) {
      const t = list[i];
      if (side[i] < 0 || t.species !== 'larch' || t.skip || t.dress || !(E[0][i] + E[1][i])) continue;
      const lo = 0.3 * Math.min(1, O.warm * 2.5) + 0.1;
      const x = t.x;
      for (let k = 1; k < 9 && stage(t.x, t.z) < lo; k++) t.x = x + (k & 1 ? 0.125 : -0.125) * ((k + 1) >> 1);
    }
}
