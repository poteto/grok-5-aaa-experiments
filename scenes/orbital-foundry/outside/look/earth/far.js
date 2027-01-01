import * as __L1 from '../../../lib/l1snap.js';

import { D2R, dot, mad, norm, clamp } from '../util.js';
export const FAR = {
  on: 1,
  from: 400,
  ground: 0.85,
  ref: 2500,
  step: 0.8,
  mapKm: 7500,
  cellKm: 900,
  fineKm: 300,
  follow: 0.2,
  cover: 0.3,
  gain: 1.15,
  scatter: 0.2,
  crisp: 0.13,
  inner: 0.4,
  relief: 0.35,
  veil: 0.38,
  spin: 1.2,
  spinKm: 800,
  screen: 0.4,
  comma: 0.95,
  loose: 1.0,
  many: 3,
  thin: 0.32,
  calm: 0,
  pale: 0.05,
  rim: 0.6,
  haze: 0.12,
  drift: 1.0,
  fill: 0.6,
  fillPull: 1.5,
  envGain: 1.0,
  bright: 1.0,
  widen: 2.1,
  close: 0.8,
  grain: 0.6,
  flow: 1.35,
  fibre: 0.4,
  sheetK: 0.4,
  rough: 0.8,
  shine: 0.115,
  air: 0.3,
  keep: 3,
  slant: 0.12,
  sea: 0.8,
  mist: 0.75,
  sharp: 1.0,
};
const tanDip = (R, h) => Math.sqrt((R + h) ** 2 - R * R) / R;
/*                                               */
export function farOf(K) {
  const F = K.far;
  return F && F.on && K.altitude > F.from + 50 ? 1 : 0;
}
/*                                                                                  */
export function gentle(K, t) {
  const F = K.far;
  if (!F || !F.on || K.altitude <= F.from + 1) return t;
  const g = tanDip(K.radius, K.altitude) / tanDip(K.radius, F.from);
  return (t / g) * Math.pow(g, K.bend ?? 0.3);
}
/*                                                                     */
export function raise(K) {
  const k = farOf(K);
  if (k <= 0) return K;
  const F = K.far,
    R = K.radius,
    h = K.altitude;
  const far = tanDip(R, h) / tanDip(R, F.from),
    oct = Math.log2(far);
  const thin = Math.pow(far, -F.rim),
    rel = h / F.ref;
  const O = { ...K, sky: { ...K.sky }, farK: k };
  O.limbKm = K.limbKm * Math.pow(far, 1 - F.rim);
  O.limbInner = K.limbInner * thin;
  O.veilReach = K.veilReach * Math.pow(far, -0.45);
  O.hazeReach = K.hazeReach * Math.pow(far, -0.3);
  O.tail = K.tail * 0.7;
  O.haze = K.haze * (1 + F.haze * oct);
  O.hazeNear = K.hazeNear * (1 + 1.5 * F.haze * oct);
  O.speed = K.speed * Math.sqrt((R + F.from) / (R + h)) * F.drift;
  O.weatherKm = F.mapKm;
  O.detailKm = F.cellKm;
  O.glint = K.glint * 0.6;
  O.envGain = K.envGain * F.envGain;
  O.veilK = K.veilK * (F.air ?? 1);
  O.haze *= F.mist ?? 1;
  const up = clamp(Math.log2(Math.max(rel, 1)));
  const th = 1 - (F.thin ?? 0.3) * up;
  O.far = {
    ...F,
    up,
    cover: F.cover * th,
    gain: F.gain * (1 - 0.4 * (1 - th)),
    scatter: F.scatter * th,
    scale: rel > 1 ? Math.pow(rel, F.step) : 1,
    fineKm: F.fineKm * Math.pow(rel, F.follow),
    cellKm: F.cellKm * Math.pow(rel, F.follow * 0.4),
    relief: F.relief * Math.pow(rel, -0.3),
  };
  return O;
}
/*                                                                                                      */
export function groundOf(K, G) {
  const alt = K.altitude,
    td = Math.tan(G.dip),
    tt = Math.max(td, tanDip(K.radius, alt));
  const t = td + (tt - td) * clamp(K.far.ground),
    R = alt / (Math.sqrt(1 + t * t) - 1),
    dip = Math.atan(t),
    sc = K.far.scale || 1;
  const md = Math.PI / 2 - G.dip,
    mv = Math.PI / 2 - dip,
    ex = md / mv,
    D = R + alt,
    cc = alt * (2 * R + alt);
  const hit = (d) => {
    const th = -Math.asin(clamp(d[1], -1, 1)) - G.dip;
    if (th <= 0) return null;
    const e = dip + mv * (1 - Math.pow(Math.max(1 - th / md, 0), ex)),
      l = Math.hypot(d[0], d[2]) || 1;
    const v = [(d[0] / l) * Math.cos(e), -Math.sin(e), (d[2] / l) * Math.cos(e)],
      b = D * v[1],
      s = cc / (-b + Math.sqrt(Math.max(b * b - cc, 0)));
    const n = norm([v[0] * s, D + v[1] * s, v[2] * s]),
      r = Math.hypot(n[0], n[2]),
      q = (Math.atan2(r, n[1]) * R * sc) / Math.max(r, 1e-9);
    return { x: n[0] * q, y: n[2] * q, mv: -dot(n, v), t: s };
  };
  return { R, dip, ex, hit, sc, reach: R * dip * sc };
}
const NSYS = 3,
  NCALM = 6,
  DRAWN = 1;

const SHAPES = [
  [
    [0, 0],
    [0.6, 0],
    [0, 0.6],
    [-0.5, 0],
    [0.3, -0.5],
    [0.75, -0.8],
    [0.85, -1.5],
    [1.1, -2.2],
    [1.5, -2.9],
  ],
  [
    [0.1, 1.2],
    [0.05, 0.6],
    [0, 0],
    [0.05, -0.6],
    [0.15, -1.2],
    [0.3, -1.8],
    [0.5, -2.4],
    [0.8, -3],
  ],
  [
    [0, 0],
    [0.5, 0.2],
    [-0.5, -0.2],
    [0.1, 0.8],
    [0.1, -0.8],
    [0.2, -1.5],
    [0, 1.3],
  ],
];
/*                                               */
function hullHit(H, o, d) {
  const q = [o[0] - H.o[0], o[1] - H.o[1], o[2] - H.o[2]],
    ox = dot(q, H.x),
    dx = dot(d, H.x),
    oq = mad(q, H.x, -ox),
    dq = mad(d, H.x, -dx);
  const R = H.r + 0.25,
    a = dot(dq, dq),
    b = dot(oq, dq),
    disc = b * b - a * (dot(oq, oq) - R * R);
  if (a < 1e-8 || disc < 0) return false;
  const t = (-b - Math.sqrt(disc)) / a;
  if (t < 0) return false;
  const x = ox + dx * t;
  if (x < H.x0 || x > H.x1) return false;
  if (H.at && H.noseX != null && x > H.noseX) {
    const rr = H.at(x);
    return dot(oq, oq) - (b * b) / a < rr * rr;
  }
  return true;
}
/*
 */
var composeFar__w;
export function composeFar(...a) {
  return (composeFar__w ||= __L1.cached('composeFar', composeFar__0, (K, G, V, cams, C, hull) =>
    __L1.sig([cams, G.by, hull, C]),
  ))(...a);
}
function composeFar__0(K, G, V, cams, C, hull, crewAt, H) {
  const F = K.far,
    S = [],
    grids = [],
    calm = [],
    up = F.up || 0;
  const ship = (hull || []).filter((p) => p[3] > 0.5);
  const NX = 32,
    NY = 18;
  cams.forEach((B, ci) => {
    const tx = (B.ty * 16) / 9,
      ray = (x, y) => G.toE(norm(mad(mad(B.f, B.r, x * tx), B.u, y * B.ty)));
    const proj = (p) => {
      const d = [p[0] - B.p[0], p[1] - B.p[1], p[2] - B.p[2]],
        z = dot(d, B.f);
      return z > 0.1 ? [dot(d, B.r) / z / tx, dot(d, B.u) / z / B.ty, p[3] / z / B.ty, z] : null;
    };
    const discs = H?.o ? [] : ship.map(proj).filter(Boolean);
    const people = (crewAt ? crewAt[ci] || [] : (hull || []).filter((p) => p[3] <= 0.5))
      .map(proj)
      .filter((c) => c && c[3] < 9 && Math.abs(c[0]) < 1.3 && Math.abs(c[1]) < 1.3);
    for (const c of people) {
      const d = ray(clamp(c[0], -1.1, 1.1), clamp(c[1], -1.1, 1.1)),
        rr = clamp(c[2] * 1.3, 0.06, 0.22) * B.ty;
      const o = calm.find((k) => Math.acos(clamp(dot(k.d, d), -1, 1)) < (k.r + rr) * 0.8);
      if (o) {
        const e = Math.acos(clamp(dot(o.d, d), -1, 1));
        o.d = norm(mad(o.d, d, 1 / o.n));
        o.r = Math.min(Math.max(o.r, rr, e * 0.8 + rr * 0.7), 0.3 * B.ty);
        o.n++;
      } else calm.push({ d, r: rr, n: 1 });
    }
    const grid = new Array(NX * NY).fill(null);
    grids.push({ grid, B, ray, people });
    for (let j = 0; j < NY; j++)
      for (let i = 0; i < NX; i++) {
        const x = ((i + 0.5) / NX) * 2 - 1,
          y = ((j + 0.5) / NY) * 2 - 1;
        const dw = norm(mad(mad(B.f, B.r, x * tx), B.u, y * B.ty)),
          q = V.hit(G.toE(dw));
        if (!q || q.mv < 0.12) continue;
        if (H?.o && hullHit(H, B.p, dw)) continue;
        let near = 0,
          cr = 0,
          hid = false;
        for (const c of discs) {
          const e = Math.hypot(((x - c[0]) * 16) / 9, y - c[1]) - c[2];
          if (e < -0.03) {
            hid = true;
            break;
          }
          near = Math.max(near, 1 - clamp(e / 0.3));
        }
        if (hid) continue;
        for (const c of people) {
          const e = Math.hypot(((x - c[0]) * 16) / 9, y - c[1]) - c[2];
          if (e < 0.04) hid = true;
          cr = Math.max(cr, 1 - clamp(e / 0.3));
        }
        if (hid) continue;
        const s = {
          i,
          j,
          x,
          y,
          cam: ci,
          gx: q.x,
          gy: q.y,
          t: q.t * V.sc,
          mv: q.mv,
          near: Math.max(near * 0.6, cr),
          cr,
          w: 0.4 + q.mv,
          bin: Math.min(3, ((i * 4) / NX) | 0),
        };
        grid[j * NX + i] = s;
        S.push(s);
      }
  });
  const N = C.N,
    at = (x, y) => {
      const u = x / K.weatherKm + 0.5,
        v = y / K.weatherKm + 0.5;
      return C.o[(Math.floor((v - Math.floor(v)) * N) % N) * N + (Math.floor((u - Math.floor(u)) * N) % N)];
    };
  const sm = (a, b, x) => {
    const t = clamp((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };
  const D = new Float32Array(N * N);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      let m = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) m += C.o[((y + j + N) % N) * N + ((x + i + N) % N)];
      const v = Math.min(1, Math.max(C.o[y * N + x], sm(0.08, 1, (m / 9) * (F.widen ?? 0))) * F.gain);
      D[y * N + x] = Math.min(1, v + sm(0.45, 0.95, v) * (F.close ?? 0) * 0.35);
    }
  const drawn = (x, y) => {
    const u = x / K.weatherKm + 0.5,
      v = y / K.weatherKm + 0.5;
    return D[(Math.floor((v - Math.floor(v)) * N) % N) * N + (Math.floor((u - Math.floor(u)) * N) % N)];
  };
  const keep = F.keep ?? 0;
  const behind = [];
  if (keep > 0)
    grids.forEach(({ ray }, ci) => {
      for (const c of grids[ci].people)
        for (const [a, b] of [
          [0, 0],
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const x = c[0] + (a * (c[2] + 0.08) * 9) / 16,
            y = c[1] + b * (c[2] + 0.08);
          if (Math.abs(x) > 1 || Math.abs(y) > 1) continue;
          const q = V.hit(ray(x, y));
          if (q && q.mv > 0.15) behind.push(q);
        }
    });
  const bstep = Math.max(1, Math.ceil(behind.length / 80));
  let seed = (K.seed ?? 1) * 9301 + 49297;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const below = [];
  for (let i = 0; i < 300; i++) {
    const r = Math.sqrt((i + 0.5) / 300),
      a = i * 2.399963,
      q = V.hit([r * Math.cos(a), -Math.sqrt(1 - r * r), r * Math.sin(a)]);
    if (q) below.push(q);
  }
  let best = { merit: -1e9, at: K.at || [0, 0], turn: (K.turn || 0) * D2R, view: [0, 0, 1], sys: [], calm: [] };
  if (S.length >= 12) {
    const W = S.reduce((a, s) => a + s.w, 0),
      bw = [0, 0, 0, 0];
    for (const s of S) bw[s.bin] += s.w;
    const key = new Map(S.map((s, k) => [s.cam * 1000 + s.j * 40 + s.i, k])),
      val = new Float32Array(S.length);
    S.forEach((s) => {
      s.l = key.get(s.cam * 1000 + s.j * 40 + s.i - 1) ?? -1;
    });
    const stride = S.length > 700 ? 2 : 1;
    if (!K.at)
      for (let it = 0; it < (keep > 0 ? 800 : 500); it++) {
        const ox = rnd() * K.weatherKm,
          oy = rnd() * K.weatherKm,
          turn = rnd() * Math.PI * 2,
          cs = Math.cos(turn),
          sn = Math.sin(turn);
        let sum = 0,
          sq = 0,
          nr = 0,
          nw = 0,
          ww = 0,
          st = 0,
          sw = 0;
        const bs = [0, 0, 0, 0];
        for (let i = 0; i < S.length; i += up > 0 ? 1 : stride) {
          const s = S[i],
            v = Math.min(1, at(s.gx * cs - s.gy * sn + ox, s.gx * sn + s.gy * cs + oy) * F.gain);
          val[i] = v;
          if (s.mv > 0.55) {
            st += v;
            sw++;
          }
          sum += v * s.w;
          sq += v * v * s.w;
          ww += s.w;
          nr += v * s.near;
          nw += s.near;
          bs[s.bin] += v * s.w;
        }
        const mean = sum / ww,
          sd = Math.sqrt(Math.max(0, sq / ww - mean * mean)),
          k = W / ww;
        let spread = 0;
        for (let b = 0; b < 4; b++)
          if (bw[b] > W * 0.08) {
            const m = (bs[b] * k) / bw[b];
            spread += Math.max(0, 0.08 - m) * 2 + Math.max(0, m - 0.6) * 2;
          }
        let merit = -5 * Math.abs(mean - F.cover) + 3 * sd * (1 - 0.15 * up) - 2 * spread * (1 - 0.5 * up);
        if (up > 0) {
          let e = 0;
          for (let i = 0; i < S.length; i++) if (S[i].l >= 0) e += Math.abs(val[i] - val[S[i].l]);
          merit += (3 * up * e) / S.length;
        }
        if (sw > 10) merit -= 3 * Math.max(0, F.cover - st / sw);
        if (nw > 0.5) merit -= 1.0 * (K.clearSubject ?? 1.5) * (nr / nw - mean * 0.5);
        if (behind.length) {
          if (merit < best.merit) continue;
          let h = 0,
            hn = 0;
          for (let i = 0; i < behind.length; i += bstep) {
            const q = behind[i];
            h += sm(0.15, 0.6, drawn(q.x * cs - q.y * sn + ox, q.x * sn + q.y * cs + oy));
            hn++;
          }
          merit -= (keep * h) / hn;
        }
        if (F.fill > 0) {
          if (merit < best.merit) continue;
          let b = 0;
          for (let i = 0; i < below.length; i += 3) {
            const q = below[i];
            b += Math.min(0.97, at(q.x * cs - q.y * sn + ox, q.x * sn + q.y * cs + oy) * F.gain);
          }
          const off = Math.abs(b / Math.ceil(below.length / 3) - F.fill);
          merit -= F.fillPull * (1 - 0.6 * up) * off + (keep > 0 ? 12 * Math.max(0, off - 0.12) : 0);
        }
        if (merit > best.merit) best = { ...best, merit, at: [ox, oy], turn, mean };
      }
    const cs = Math.cos(best.turn),
      sn = Math.sin(best.turn),
      M = (x, y) => [x * cs - y * sn + best.at[0], x * sn + y * cs + best.at[1]];
    for (const { grid } of grids)
      for (const s of grid)
        if (s) {
          let o = 0;
          for (let dj = -3; dj <= 3; dj++)
            for (let di = -3; di <= 3; di++) {
              const a = s.i + di,
                b = s.j + dj,
                n = a >= 0 && a < NX && b >= 0 && b < NY ? grid[b * NX + a] : null;
              if (n) o += (1 - n.cr) * (n.mv > 0.2 ? 1 : 0.3);
            }
          s.open = o / 49;
        }
    const want = Math.min(DRAWN, Math.round(1 + (F.many - 1) * up)),
      placed = [];
    const order = grids.map((g, ci) => ({ ci, n: g.grid.filter(Boolean).length })).filter((g) => g.n > 20);
    const far0 = cams.length > 1 && Math.hypot(...[0].map((k) => cams[0].p[k] - cams[1].p[k])) > 8;
    const lead = order.length
      ? (
          (far0 && order.find((g) => g.ci === 1 && g.n > 60)) ||
          order.slice().sort((a, b) => b.n * (b.ci ? 0.9 : 1) - a.n * (a.ci ? 0.9 : 1))[0]
        ).ci
      : 0;
    const cand = S.filter((s) => s.mv > 0.22 && Math.abs(s.x) < 0.8 && s.y > -0.8 && s.open > 0.25);
    for (let n = 0; n < want && cand.length; n++) {
      let top = null;
      const vary = n === 0 ? 1 + 0.1 * up : [1, 0.85, 0.65, 0.75, 0.6][n % 5] * (0.9 + 0.2 * rnd()),
        kind = n % 3;
      const pool = cand.filter((s) => n > 0 || s.cam === lead);
      for (let i = 0; i < pool.length; i += 2) {
        const s = pool[i],
          B = grids[s.cam].B;
        const fit = s.t * B.ty * F.screen * (0.55 + 0.6 * s.open) * (1 - 0.4 * up);
        const rad = clamp(fit, F.spinKm * 0.45, F.spinKm * (1.3 - 0.4 * up)) * vary;
        if (placed.some((p) => Math.hypot(p.gx - s.gx, p.gy - s.gy) < (p.rad + rad) * (2.0 + 0.8 * up))) continue;
        const sc =
          s.open * (0.6 + 0.6 * s.mv) - 1.2 * s.cr - 0.15 * Math.abs(s.x) - (s.cam === lead ? 0 : 0.15) + 0.05 * rnd();
        if (!top || sc > top.sc) top = { s, rad, sc };
      }
      if (!top) break;
      const { s, rad } = top,
        vis = S.filter((v) => v.cam === s.cam);
      const gl = Math.hypot(s.gx, s.gy) || 1,
        ax = s.gx / gl,
        ay = s.gy / gl,
        st = clamp(Math.pow(1 / Math.max(s.mv, 0.2), 0.8), 1, 2.6);
      let bt = null;
      for (let a = 0; a < 16; a++)
        for (const hand of [1, -1]) {
          const an = (a / 16) * Math.PI * 2,
            c = Math.cos(an),
            sn2 = Math.sin(an);
          let sc = 0;
          for (const [lx, ly] of SHAPES[kind]) {
            const X = lx * hand;
            let ox = (X * c - ly * sn2) * rad,
              oy = (X * sn2 + ly * c) * rad;
            const al = (ox * ax + oy * ay) * (st - 1);
            ox += ax * al;
            oy += ay * al;
            const gx = s.gx + ox,
              gy = s.gy + oy;
            let m = null,
              md = (rad * 0.5) ** 2;
            for (let i = 0; i < vis.length; i += 2) {
              const v = vis[i],
                d = (v.gx - gx) ** 2 + (v.gy - gy) ** 2;
              if (d < md) {
                md = d;
                m = v;
              }
            }
            if (m) sc += (1 - (keep > 0 ? 4 : 2) * m.cr) * (0.5 + m.mv) * (ly < -2 ? 0.6 : 1);
          }
          if (behind.length) {
            let h = 0;
            for (const [lx, ly] of SHAPES[kind]) {
              const X = lx * hand;
              let ox = (X * c - ly * sn2) * rad,
                oy = (X * sn2 + ly * c) * rad;
              const al = (ox * ax + oy * ay) * (st - 1);
              ox += ax * al;
              oy += ay * al;
              for (let i = 0; i < behind.length; i += bstep)
                if ((behind[i].x - s.gx - ox) ** 2 + (behind[i].y - s.gy - oy) ** 2 < (rad * 0.6) ** 2) h++;
            }
            sc -= (keep * 6 * h) / Math.ceil(behind.length / bstep);
          }
          sc += 0.3 * rnd();
          if (!bt || sc > bt.sc) bt = { an, hand, sc };
        }
      placed.push({ gx: s.gx, gy: s.gy, rad, an: bt.an, hand: bt.hand, ax, ay, st, kind });
    }
    best.sys = placed.map((p, i) => {
      const c = M(p.gx, p.gy),
        a = p.an + best.turn;
      const ch = 0.02 + 0.96 * rnd();
      return [
        c[0],
        c[1],
        p.rad,
        F.comma * [1, 0.92, 0.85][p.kind],
        Math.cos(a),
        Math.sin(a),
        p.hand,
        p.kind ? 0 : F.spin * p.hand * (0.8 + 0.4 * rnd()),
        p.ax * cs - p.ay * sn,
        p.ax * sn + p.ay * cs,
        p.st,
        p.kind + ch,
      ];
    });
    const mx = S.reduce((a, s) => a + s.gx * s.w, 0) / W,
      my = S.reduce((a, s) => a + s.gy * s.w, 0) / W;
    const ext = Math.sqrt(S.reduce((a, s) => a + s.w * ((s.gx - mx) ** 2 + (s.gy - my) ** 2), 0) / W);
    best.view = [...M(mx, my), Math.max(ext * 1.3, 300)];
  }
  const cs = Math.cos(best.turn),
    sn = Math.sin(best.turn);
  let b = 0;
  for (const q of below)
    b += Math.min(1, at(q.x * cs - q.y * sn + best.at[0], q.x * sn + q.y * cs + best.at[1]) * F.gain);
  best.below = b / Math.max(1, below.length);
  best.trim = 0;
  return best;
}
export const SYS_SLOTS = [
  ...Array.from({ length: NSYS * 3 }, (_, i) => 'sy' + i),
  ...Array.from({ length: NCALM }, (_, i) => 'ca' + i),
  'far6',
  'far7',
];
/*                                                                   */

export function packFar(M, set, F) {
  set('far4', [0, F.loose ?? 1, F.up || 0, F.slant ?? 0]);
  set('far6', [F.widen ?? 0, F.close ?? 0, F.grain ?? 1, F.flow || 1]);
  set('far7', [F.fibre ?? 0, F.sheetK ?? 0, F.rough ?? 1, F.sea ?? 1]);
  for (let i = 0; i < NSYS; i++) {
    const s = M.sys[i] || [0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0];
    for (let k = 0; k < 3; k++) set('sy' + (3 * i + k), s.slice(4 * k, 4 * k + 4));
  }
}

export const FARW = /* wgsl */ `
fn farDir(d: vec3f) -> vec3f {
  let md = 1.5707963 - u.sun.w; let mv = 1.5707963 - u.far0.z;
  let th = max(-asin(clamp(d.y, -1.0, 1.0)) - u.sun.w, 2e-4);
  let e = u.far0.z + mv * (1.0 - pow(max(1.0 - th / md, 0.0), u.far0.w));
  let l = max(length(d.xz), 1e-6);
  return vec3f(d.x / l * cos(e), -sin(e), d.z / l * cos(e));
}
//                                                 
fn farHit(d: vec3f) -> vec4f {
  let v = farDir(d); let R = u.far0.y; let h = u.bx.w; let D = R + h;
  let b = D * v.y; let c = h * (2.0 * R + h); let t = c / (-b + sqrt(max(b * b - c, 0.0)));
  let n = normalize(vec3f(0, D, 0) + v * t);
  let s = length(n.xz); let g = n.xz * (atan2(s, n.y) * R * u.far3.x / max(s, 1e-6));
  return vec4f(g, t, max(-dot(n, v), 0.02));
}
fn wind1(p: vec2f, o: vec2f, A: vec4f, B: vec4f) -> vec2f {
  let q = o - A.xy; let r = length(q) / A.z;
  if (A.w <= 0.0 || B.w == 0.0 || r > 3.5) { return p; }
  let a = B.w * exp(-r * 1.6) * smoothstep(0.0, 0.25, r + 0.08) * (1.0 - smoothstep(2.6, 3.5, r));
  let c = cos(a); let s = sin(a);
  return p - q + vec2f(q.x * c - q.y * s, q.x * s + q.y * c);
}
//                                                                                                              
//                                                                                              
fn comma1(p: vec2f, w: vec2f, n: f32, A: vec4f, B: vec4f, S: vec4f) -> vec3f {
  if (A.w <= 0.0) { return vec3f(0); }
  //                                                                         
  var g = (p - A.xy) / A.z; g -= S.xy * dot(g, S.xy) * (1.0 - 1.0 / S.z);
  let r0 = length(g); if (r0 > 5.0) { return vec3f(0); }
  let lz = u.far4.y; let ch = fract(S.w); let kind = floor(S.w);
  g += w * lz * (0.7 + 0.12 * r0);
  let r = length(g);
  var q = vec2f(g.x * B.x + g.y * B.y, -g.x * B.y + g.y * B.x); q.x *= B.z;
  let edge = 1.0 - smoothstep(4.2, 5.0, r0);
  if (kind > 1.5) {
    //                                               
    let o = vec2f(q.x * (1.1 + 0.4 * ch), (q.y + 0.2) * 0.62);
    let e = length(o) + n * 0.45;
    let body = (1.0 - smoothstep(0.5, 1.05, e)) * (0.6 + 0.4 * smoothstep(-0.6, 0.3, n));
    return vec3f(body * A.w, 0.0, (1.0 - smoothstep(0.8, 1.7, e)) * 0.7) * edge;
  }
  if (kind > 0.5) {
    //                                                      
    let y = -q.y; let xc = (0.08 + 0.08 * ch) * (y - 0.6) * (y - 0.6) - 0.1 + 0.1 * sin(y * 2.0 + ch * 20.0);
    let along = smoothstep(-1.8, -0.6, y) * (1.0 - smoothstep(1.6, 3.4 + ch * 0.6, y));
    let wd = (0.22 + 0.24 * along) * (0.8 + 0.5 * fract(ch * 7.31));
    let e = (q.x - xc) / wd + n;
    let band = exp(-e * e * select(0.6, 1.8, e < 0.0)) * along;
    return vec3f(saturate(band * 1.15) * A.w, 0.0, (1.0 - smoothstep(1.5, 5.0, abs(e))) * along * 0.8) * edge;
  }
  var arm = 0.0; var slot = 0.0;
  let fat = 0.85 + 0.35 * fract(ch * 7.31);
  if (r < 2.2) {
    let th = atan2(q.y, q.x);
    let pitch = 0.26 + 0.08 * ch;
    for (var k = -1; k < 2; k++) {
      let ph = th + 6.2831853 * f32(k);
      if (ph < -6.0 || ph > 1.0) { continue; }
      let ra = 0.72 * exp(pitch * ph);
      let wd = (0.16 + 0.36 * ra) * fat;
      let e = (r - ra) / wd + n;
      let along = smoothstep(-6.0, -3.0, ph) * (1.0 - smoothstep(0.2, 1.0, ph));
      arm = max(arm, exp(-e * e * select(0.6, 1.6, e < 0.0)) * along);
      let es = (r - ra * 0.55) / (wd * 0.55) + n * 0.7;
      slot = max(slot, exp(-es * es) * along * smoothstep(-4.5, -1.5, ph));
    }
    arm = max(arm, exp(-r * r * 4.0) * 0.55);
  }
  let y = -q.y; let bend = 0.06 + 0.08 * fract(ch * 3.77); let len = 3.4 + 0.8 * fract(ch * 5.13);
  let xc = 0.72 + bend * y * y - 0.05 * y + 0.12 * lz * sin(y * 2.3 + ch * 20.0) * saturate(y);
  let wd = mix(0.42, 0.17, saturate(y / len)) * fat;
  let e = (q.x - xc) / wd + n;
  let along = smoothstep(-0.3, 0.2, y) * (1.0 - smoothstep(len * 0.5, len + 0.4, y));
  let tail = exp(-e * e * select(0.6, 1.8, e < 0.0)) * along;
  let clr = max(1.0 - smoothstep(0.8, 1.9 + u.far4.z, r + n * 0.2), (1.0 - smoothstep(1.2, 3.6 + 1.5 * u.far4.z, abs(e))) * along);
  return vec3f(saturate(max(arm, tail * 0.95) * 1.25) * A.w, slot * A.w, clr * 0.8) * edge;
}
fn farWind(p: vec2f) -> vec2f { var o = p; ${[0].map((i) => `o = wind1(o, p, u.sy${3 * i}, u.sy${3 * i + 1});`).join(' ')} return o; }
fn farComma(p: vec2f, w: vec2f, n: f32) -> vec3f { var o = vec3f(0); ${[0].map((i) => `o = max(o, comma1(p, w, n, u.sy${3 * i}, u.sy${3 * i + 1}, u.sy${3 * i + 2}));`).join(' ')} return o; }

`;

export const FARSURF = /* wgsl */ `
fn farSurface(d: vec3f, dx: vec3f, dy: vec3f, cheap: bool) -> vec3f {
  let R = u.by.w; let D = R + u.bx.w; let o = vec3f(0, D, 0); let L = u.sun.xyz;
  var t = hitR(d, R + u.cl2.w); if (t < 0.0) { t = -dot(o, d); }
  let n = normalize(o + d * t);
  let mu = dot(n, L); let mv = max(dot(n, -d), 0.02);
  let h0 = farHit(d); let p = grot(h0.xy) + u.map.xy + u.drift.xy;
  var gx = grot(farHit(normalize(d + dx)).xy - h0.xy) * u.far3.z; var gy = grot(farHit(normalize(d + dy)).xy - h0.xy) * u.far3.z;
  let lim = h0.z * u.far3.x * max(length(dx), length(dy)) * 12.0;
  gx *= min(1.0, lim / max(length(gx), 1e-5)); gy *= min(1.0, lim / max(length(gy), 1e-5));
  let lx = length(gx); let ly = length(gy);
  //                                                                                
  if (u.far4.z > 0.0) { let cap = max(min(lx, ly), 1e-4) * mix(12.0, 4.0, u.far4.z); gx *= min(1.0, cap / max(lx, 1e-5)); gy *= min(1.0, cap / max(ly, 1e-5)); }
  let px = max(max(min(lx, ly), max(lx, ly) / 8.0), 0.05);

  let q = farWind(p);
  let kw = 1.0 / u.map.z;
  let w = textureSampleGrad(wT, rep, q * kw + 0.5, gx * kw, gy * kw);
  let ka = 1.0 / 5200.0;
  let iso = vec2f(max(lx, ly) * 0.5, 0.0); let bx_ = iso; let by_ = iso.yx;
  let A = textureSampleGrad(nT, rep, q * ka + vec2f(0.13, 0.71), bx_ * ka, by_ * ka);
  let warp = (A.ba - 0.5) * 160.0;
  let kc = 1.0 / u.far1.x;
  //                                            
  let wb = textureSampleLevel(wT, rep, (q + warp * 0.8) * kw + 0.5, 5.5);
  //                                                                     
  let fl = vec2f(1.0 / u.far6.w, 1.0);
  let qc = M1 * (q + warp * 2.0) * kc * fl; let cx = M1 * gx * kc * fl; let cy = M1 * gy * kc * fl;
  let C = textureSampleGrad(dT, rep, qc, cx, cy);
  let kb = 1.0 / 2300.0;
  let B = textureSampleGrad(nT, rep, M2 * (q + warp) * kb + vec2f(0.71, 0.44), M2 * gx * kb, M2 * gy * kb);
  let kf = 1.0 / u.far1.y;
  var Fn = vec4f(0.5);
  if (!cheap && (u.far4.z <= 0.0 || px * kf < 0.02)) { Fn = textureSampleGrad(dT, rep, M1 * (q + warp * 2.0) * kf * fl + 0.37, M1 * gx * kf * fl, M1 * gy * kf * fl); }

  //                                           
  let bendw = vec2f(A.b - 0.5, A.r - 0.48) * 1.1 + vec2f(B.b - 0.5, B.a - 0.5) * 0.5;
  var cm = farComma(p + warp * 0.35, bendw, ((B.r - 0.48) * 2.0 + (C.a - 0.5) * 0.6) * (0.5 + 0.5 * u.far4.y));
  //                                                                                         
  cm.x *= mix(1.0, 0.82 + 0.4 * saturate(w.r * 1.3 + (A.r - 0.48) * 1.2 + 0.2), saturate(u.far4.y));
  let wide = max(w.r, smoothstep(0.08, 1.0, wb.r * u.far6.x)) * u.far1.z;
  var cov = max(wide * (1.0 - 0.6 * cm.z), cm.x);
  cov *= 1.0 - 0.6 * cm.y;
  let envl = smoothstep(0.0, 0.3, cov);
  cov += ((B.r - 0.48) * 0.8 + (C.a - 0.5) * 0.22) * envl * (1.0 - 0.35 * saturate(cm.x)) * (1.0 - 0.7 * smoothstep(0.7, 1.1, cov));
  //                                 
  let open = smoothstep(0.5, 0.66, A.r * 0.55 + B.r * 0.45 + (C.a - 0.5) * 0.12) * u.far1.w * (1.0 - cm.y);
  //                                                  
  let slant = u.far4.w * (1.0 - smoothstep(0.4, 0.65, h0.w));
  cov = clamp(max(cov + slant * envl, open * (1.0 + slant * 3.0)), 0.0, 1.0);
  let closed = smoothstep(0.45, 0.95, cov) * u.far6.y;
  let sheet = max(max(smoothstep(0.25, 0.75, w.g), smoothstep(0.3, 0.8, cm.x) * (0.55 + 0.4 * saturate((A.b - 0.3) * 2.5))), max(u.far7.y, closed));
  //                                                             
  let gr = u.far6.z;
  let cu = (C.r - 0.5) * 0.7 + (B.g - 0.55) * 1.0 + ((Fn.r - 0.5) * 0.65 + (Fn.g - 0.5) * 0.25) * gr;
  let sc = (C.g - 0.5) * 0.8 * (1.3 - u.far7.x) + (B.g - 0.55) * 0.7 + (Fn.g - 0.5) * 0.4 * gr + (Fn.b - 0.5) * 0.4 * gr + (C.b - 0.5) * (0.3 + u.far7.x) + (C.a - 0.5) * 0.3;
  let v = 0.5 + mix(cu, sc, sheet) * 1.05 * u.far7.z;
  let x = v - (1.0 - cov * 1.05) + closed * 0.35;
  //                                                            
  let sub = clamp(log2(px * kc * 400.0) / 3.5, 0.0, 1.0);
  let soft = u.far2.x * mix(1.0, 2.2, sheet) + sub * 0.12;
  let gate = smoothstep(0.0, 0.1, cov);
  let body = smoothstep(-soft * 1.35, soft * 1.6, x) * gate;
  let core = smoothstep(0.0, 0.6, x);
  let lump = saturate(0.5 + (v - 0.5) * 1.1 + (B.r - 0.48) * 0.8 + (w.a - 0.2) * 0.6);
  // fine structure inside the masses, which stays when cover is closed
  let fine = mix(Fn.r - 0.5, (Fn.g - 0.5) * 0.5 + (Fn.b - 0.5) * 0.8, sheet) * u.far3.y;
  let deep = max(max(w.a, wb.a * 1.5) * (1.0 - 0.3 * cm.z), cm.x * (0.45 + 0.3 * saturate((B.b - 0.3) * 2.5)));
  let tau = max(body * (1.3 + 9.0 * core + 6.0 * deep) * (0.25 + 1.5 * lump) * (1.0 + fine * 1.2), 0.0);
  var op = 1.0 - exp(-tau * 0.35);
  var alb = tau / (tau + 7.0);
  op = mix(op, saturate(cov * gate * 0.85 + (C.a - 0.5) * 0.5 * gate + (B.g - 0.55) * 0.8 * gate), sub * 0.5 * (0.35 + 0.65 * smoothstep(0.2, 0.7, cov)));
  alb = mix(alb, 0.3 + 0.35 * cov + 0.3 * deep, sub * 0.55);
  alb = saturate(alb + fine * 0.3 * body);

  let day = smoothstep(-0.08, 0.12, mu);
  let st = sunTrans(mu) * day;
  let E = max(mu, 0.0);
  let Ec = mix(E, sqrt(E) * 0.75, 0.45);
  let amb = vec3f(0.55, 0.72, 1.0) * u.misc2.y * smoothstep(-0.1, 0.5, mu);

  //                                                     
  var shade = 0.94; var cast_ = 0.0;
  if (!cheap && cov > 0.02 + 0.1 * u.far4.z) {
    let lt = L - n * mu;
    let sd = M1 * grot(normalize(lt.xz + vec2f(1e-6, 0))) * kc;
    let d1 = max(6.0, px * 2.2);
    let S1 = textureSampleGrad(dT, rep, qc + sd * d1, cx * 1.8, cy * 1.8);
    let c0 = mix(C.r, C.g, sheet); let c1 = mix(S1.r, S1.g, sheet);
    let occ = (c1 - c0) * 0.75;
    shade = clamp(0.97 - occ * u.far2.y * 1.6, 0.72, 1.12) * (0.92 + 0.14 * saturate((0.2 + 0.4 * core + 0.3 * lump + 0.3 * deep) * 1.4));
    cast_ = smoothstep(-0.1, 0.25, c1 - (1.0 - cov)) * gate * u.cl2.y * 0.6;
  }
  let cs = dot(d, L);
  let fwdS = 1.0 + 0.5 * u.misc2.z * hg(cs, 0.6) * 4.0 * (1.0 - (0.2 + 0.4 * core + 0.3 * lump) * 0.7);
  let cloud = (st * Ec * shade * fwdS + amb * 1.2) * u.misc2.x * (u.fr3.x + u.fr3.y * alb) * u.far2.w
    * mix(vec3f(0.98, 1.0, 1.03), vec3f(0.9, 0.98, 1.12), u.air6.w * (1.2 - 0.8 * alb));

  let H = normalize(L - d); let nh = max(dot(n, H), 0.0); let vh = max(dot(-d, H), 0.0);
  let s2g = u.misc.y; let c2n = max(nh * nh, 0.05);
  let beck = exp(-(1.0 - c2n) / (c2n * s2g)) / (PI * s2g * c2n * c2n);
  let F = 0.02 + 0.98 * pow(1.0 - vh, 5.0);
  let glint = min(beck * F / (4.0 * max(mv, 0.08)), 6.0) * u.sea.w * smoothstep(0.0, 0.1, mu);
  let Fv = 0.02 + 0.98 * pow(1.0 - mv, 5.0);
  let wv = textureSampleLevel(wT, rep, (M1 * p) / (u.map.z * 0.7) + 0.31, 5.0);
  let water = mix(u.sea.rgb, u.sea2.rgb, smoothstep(0.2, 0.8, wv.g + wv.b) * u.sea2.w) * (0.85 + 0.3 * wv.r);
  let body2 = water * (st * E * (1.0 - cast_ * 0.85) + amb * (1.0 - cast_ * 0.4));
  let refl = vec3f(0.35, 0.55, 1.0) * min(Fv, 0.5) * u.misc2.w * (0.15 + E) * day;
  let sea = (body2 + refl) * u.far7.w + st * glint * (1.0 - cast_);

  var col = mix(sea, cloud, op);
  //                                                  
  let torn = smoothstep(0.38, 0.62, B.b * 0.6 + B.r * 0.4 + (C.a - 0.5) * 0.25);
  let hi = max(w.b * (0.35 + 0.65 * torn), cm.x * 0.3 * torn);
  let veil = smoothstep(0.15, 0.9, hi * 1.2 + (C.b - 0.5) * 0.8 + (C.g - 0.5) * 0.4 + (Fn.b - 0.5) * 0.4) * smoothstep(0.02, 0.2, hi) * u.far2.z;
  col = mix(col, (st * Ec + amb) * u.misc2.x * 0.95, veil);
  //                                                 
  let pale = u.far3.w * pow(1.0 - saturate(h0.w * 1.5), 2.0);
  col = mix(col, vec3f(0.16, 0.25, 0.4) * (0.3 + Ec) * day + col * 0.2, pale);
  return col + vec3f(u.tone.w);
}
`;

export const HOLD = /* wgsl */ `
@group(0) @binding(0) var src: texture_cube<f32>;
@group(0) @binding(1) var smp: sampler;
@group(0) @binding(2) var<uniform> T: vec4f;
@group(0) @binding(3) var<storage, read_write> lvl: vec4f;
@compute @workgroup_size(1) fn level() {
  let N = -T.xyz; let a = normalize(cross(N, select(vec3f(1, 0, 0), vec3f(0, 1, 0), abs(N.x) > 0.8))); let b = cross(N, a);
  var c = 0.0; let K = 1024;
  for (var i = 0; i < K; i++) { let r = (f32(i) + 0.5) / f32(K); let ph = f32(i) * 2.399963; let s = sqrt(r);
    c += textureSampleLevel(src, smp, a * (s * cos(ph)) + b * (s * sin(ph)) + N * sqrt(1.0 - r), 0.0).g; }
  lvl = vec4f(select(1.0, clamp(T.w / max(c / f32(K), 1e-4), 0.35, 2.0), T.w > 0.0));
}`;
