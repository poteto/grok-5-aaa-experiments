import {
  TAU,
  GOLDEN,
  clamp,
  sat,
  lerp,
  sstep,
  rng,
  hash2,
  nrm,
  add,
  sub,
  mad,
  cross,
  dot,
  nv,
  lerp3,
  perp,
  spin,
  M_GRASS,
  M_WOOD,
  M_SNOW,
  M_SEED,
  M_NEEDLE,
  M_FLUFF,
  M_LEAF,
  M_FINE,
} from './util.js';

export const D_BLADE = 0,
  D_CULM = 1,
  D_SEED = 2,
  D_BARK = 3,
  D_BUD = 4,
  D_SNOW = 5,
  D_THREAD = 6,
  D_LEAF = 7;
export const VW = 8;

const SW = 16;
const b8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const p8 = (x, y, z, w) => (b8(x) | (b8(y) << 8) | (b8(z) << 16) | (b8(w) << 24)) >>> 0;
const s16 = (v) => Math.round(clamp(v, -1, 1) * 32767) & 0xffff;
function oct(n) {
  const l = Math.abs(n[0]) + Math.abs(n[1]) + Math.abs(n[2]) || 1;
  let x = n[0] / l,
    y = n[1] / l;
  if (n[2] < 0) {
    const a = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1),
      b = (1 - Math.abs(x)) * (y >= 0 ? 1 : -1);
    x = a;
    y = b;
  }
  return (s16(x) | (s16(y) << 16)) >>> 0;
}
const len3 = (a) => Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const UP = [0, 1, 0];
const ortho = (v, t) => {
  const d = dot(v, t);
  const o = [v[0] - t[0] * d, v[1] - t[1] * d, v[2] - t[2] * d];
  const l = len3(o);
  return l > 1e-5 ? [o[0] / l, o[1] / l, o[2] / l] : perp(t)[0];
};
const rot = (v, t, a) => {
  const c = Math.cos(a),
    s = Math.sin(a),
    k = cross(t, v);
  return [v[0] * c + k[0] * s, v[1] * c + k[1] * s, v[2] * c + k[2] * s];
};

function readSegs(lib, A) {
  const f = lib.segs,
    u = new Uint32Array(f.buffer, f.byteOffset, f.length),
    L = A.levels[0],
    S = [];
  for (let i = 0; i < L.n; i++) {
    const w = (L.first + i) * SW,
      c = u[w + 8],
      m = u[w + 9];
    const a = [f[w], f[w + 1], f[w + 2]],
      b = [f[w + 4], f[w + 5], f[w + 6]];
    const r = (c & 255) / 255,
      g = ((c >> 8) & 255) / 255,
      bl = ((c >> 16) & 255) / 255;
    S.push({
      i,
      a,
      b,
      ra: f[w + 3],
      rb: f[w + 7],
      len: dist(a, b),
      lum: 0.3 * r * r + 0.6 * g * g + 0.1 * bl * bl,
      warm: r - bl,
      mat: Math.round(((m & 255) / 255) * 8),
      op: (m >>> 24) / 255,
      id: u[w + 15] >>> 16,
      along: (u[w + 15] & 0xffff) / 1000,
    });
  }
  return S;
}
const isGrass = (m) => m === M_GRASS || m === M_FINE;
const fam = (m) => (isGrass(m) ? 0 : m);

function chainsOf(S) {
  const C = [];
  let c = null;
  for (const s of S) {
    const p = c && c.s[c.s.length - 1];
    let join = p && p.id === s.id && dist(p.b, s.a) < 2e-4 && fam(p.mat) === fam(s.mat) && s.len > 1e-5 && p.len > 1e-5;
    if (join && (s.ra > p.rb * 1.7 + 0.0003 || s.ra < p.rb * 0.55 - 0.0002) && s.mat !== M_WOOD) join = false;
    if (
      join &&
      c.s.length === 2 &&
      c.s[0].rb > c.s[0].ra * 1.25 &&
      p.rb < p.ra &&
      c.len < 0.04 &&
      s.ra < p.rb * 1.3 &&
      s.len > 0.02
    )
      join = false;
    if (join && c.s.length === 1 && p.rb > p.ra * 1.4 && s.rb < s.ra && s.ra < p.rb) join = true;
    if (join && isGrass(s.mat) && s.ra < p.rb * 0.65 && s.len < 0.025 && c.s.length > 2) join = false;
    if (join && c.s.length === 2 && c.s[0].rb > c.s[0].ra * 1.25 && p.rb < p.ra && isGrass(s.mat) && c.len < 0.04)
      join = false;
    if (!join) {
      c = { s: [], len: 0, mat: s.mat, kids: 0, next: null, prev: null, id: s.id };
      if (p && p.id === s.id && dist(p.b, s.a) < 2e-4) {
        c.prev = C[C.length - 1];
        c.prev.next = c;
      }
      C.push(c);
    }
    s.ch = c;
    s.u0 = c.len;
    c.s.push(s);
    c.len += s.len;
  }
  for (const c of C) {
    c.r0 = c.s[0].ra;
    c.r1 = c.s[c.s.length - 1].rb;
    c.rmax = 0;
    c.area = 0;
    let rl = 0;
    for (const s of c.s) {
      c.rmax = Math.max(c.rmax, s.ra, s.rb);
      c.area += (s.ra + s.rb) * s.len * s.op + 1e-9;
      rl += (s.ra + s.rb) * 0.5 * s.len;
    }
    c.rmean = rl / Math.max(c.len, 1e-6);
    c.p0 = c.s[0].a;
    c.p1 = c.s[c.s.length - 1].b;
    c.P = [c.p0, ...c.s.map((s) => s.b)];
    c.U = [0, ...c.s.map((s) => s.u0 + s.len)];
    c.D = c.s.map((s) => (s.len > 1e-6 ? nv(sub(s.b, s.a)) : UP));
  }
  return C;
}

function on(c, u) {
  u = clamp(u, 0, c.len);
  let k = 0;
  while (k < c.s.length - 1 && c.U[k + 1] < u) k++;
  const s = c.s[k],
    t = s.len > 1e-7 ? sat((u - s.u0) / s.len) : 0;
  return { p: lerp3(s.a, s.b, t), d: c.D[k], r: lerp(s.ra, s.rb, t), seg: s.i, t, k };
}

function classify(C, A) {
  const cell = 0.03,
    G = new Map(),
    key = (x, y, z) =>
      ((Math.floor(x / cell) + 512) * 1024 + Math.floor(y / cell) + 512) * 1024 + Math.floor(z / cell) + 512;
  for (const c of C)
    for (const s of c.s) {
      if (s.mat === M_SNOW) continue;
      const n = Math.min(12, 1 + Math.ceil(s.len / cell));
      for (let q = 0; q <= n; q++) {
        const p = lerp3(s.a, s.b, q / n),
          k = key(p[0], p[1], p[2]);
        let l = G.get(k);
        if (!l) G.set(k, (l = []));
        if (l[l.length - 1] !== s) l.push(s);
      }
    }
  for (const c of C) {
    if (c.mat === M_SNOW) continue;
    if (c.prev) {
      if (c.len < 0.025 && c.s.length === 1 && c.r0 < c.prev.r1 * 0.65 && c.prev.s.length > 2) {
        c.fray = true;
        c.prev.frayed = true;
        continue;
      }
      c.prev.kids++;
      c.prev.headKid = true;
      continue;
    }
    if (c.p0[1] < -0.01) continue;
    let best = null,
      bd = 0.004;
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const l = G.get(key(c.p0[0] + dx * cell * 0.3, c.p0[1] + dy * cell * 0.3, c.p0[2] + dz * cell * 0.3));
          if (!l) continue;
          for (const s of l) {
            if (s.ch === c || s.len < 1e-6) continue;
            const d = c === s.ch ? null : s.ch.D[s.ch.s.indexOf(s)],
              w = sub(c.p0, s.a),
              t = clamp(dot(w, d), 0, s.len);
            const e = dist(c.p0, mad(s.a, d, t));
            if (e < bd && (s.ch.rmax >= c.r0 * 0.8 || s.ch.len > c.len)) {
              bd = e;
              best = s;
              c.pu = s.u0 + t;
            }
          }
        }
    if (best) {
      c.par = best.ch;
      best.ch.kids++;
      (best.ch.at ||= []).push(c.pu);
      if (c.len < 0.025 && c.s.length === 1 && c.pu > best.ch.len - 0.002 && c.r0 < best.ch.r1 * 0.7) {
        c.fray = true;
        best.ch.frayed = true;
        best.ch.kids--;
      } else if (c.pu > best.ch.len * 0.8 || !isGrass(c.mat)) best.ch.headKid = true;
    }
  }
  for (const c of C) {
    const s0 = c.s[0],
      n = c.s.length,
      swell = s0.rb > s0.ra * 1.2;
    c.nodes = [];
    if (c.mat === M_WOOD) c.kind = c.len < 0.012 && c.rmax > c.len * 0.4 ? 'bud' : 'wood';
    else if (c.mat === M_SNOW) c.kind = c.rmax < 0.0025 ? 'rime' : 'snow';
    else if (c.mat === M_NEEDLE) c.kind = 'thread';
    else if (c.mat === M_LEAF) c.kind = 'leaf';
    else if (c.mat === M_SEED)
      c.kind =
        n === 1 && !swell && c.rmax < 0.0014 && c.len > c.rmax * 3.5
          ? 'thread'
          : !swell && (c.kids > 2 || (c.len > 0.022 && c.rmax < 0.0022))
            ? 'rachis'
            : c.len > 0.03 && c.len > c.rmax * 9
              ? 'head'
              : 'seed';
    else if (c.mat === M_FLUFF)
      c.kind = c.rmax < 0.0007 ? 'thread' : n > 3 ? 'plume' : c.len > 0.022 ? 'spray' : 'seed';
    else {
      for (let k = 1; k < n; k++) {
        const s = c.s[k],
          q = c.s[k + 1],
          b = c.s[k - 1];
        if (q && s.len < 0.012 && s.ra > b.rb * 1.2 && s.ra > q.ra * 1.12) c.nodes.push(s.u0 + s.len * 0.5);
      }
      const rooted = c.p0[1] < 0.0;
      if (c.fray) c.kind = 'thread';
      else if (
        c.mat === M_FINE &&
        !c.nodes.length &&
        n >= 4 &&
        (c.frayed || (c.r1 < c.rmax * 0.3 && !c.next)) &&
        !(c.kids > 2 && !rooted)
      )
        c.kind = 'blade';
      else if (n === 1 && swell && c.len < 0.045) c.kind = 'seed';
      else if (n <= 2 && swell && c.len < 0.045) c.kind = 'seed';
      else if (n <= 2 && swell && c.len < 0.1) c.kind = 'head';
      else if (n === 1 && c.len < 0.03 && c.prev && c.prev.kind === 'seed') c.kind = 'thread';
      else if (c.nodes.length || (c.kids && (c.headKid || rooted) && c.len > 0.03))
        c.kind = (c.rmax < 0.0011 && !rooted) || (c.kids > 3 && c.len < 0.16 && !rooted) ? 'rachis' : 'culm';
      else if (!rooted && (c.rmax < 0.00105 || (n <= 2 && c.len < 0.06) || c.prev))
        c.kind = c.rmax > 0.0013 && n > 2 ? 'blade' : 'thread';
      else if (A.group === 'forb' || A.group === 'umbel' || A.group === 'wormwood') c.kind = 'culm';
      else c.kind = 'blade';
    }
    if (c.kind === 'culm' && !c.nodes.length && c.len > 0.08) {
      let u = 0.03 + 0.04 * ((c.id * 0.618) % 1),
        g = 0.07 + c.len * 0.12;
      while (u < c.len * 0.8) {
        c.nodes.push(u);
        u += g;
        g *= 1.25;
      }
    }
  }
}

class Sink {
  constructor() {
    this.cap = 4096;
    this.f = new Float32Array(this.cap * VW);
    this.u = new Uint32Array(this.f.buffer);
    this.n = 0;
    this.I = [];
    this.W = [];
    this.N = [];
    this.el = { rank: 0, seed: 0, frost: 0 };
    this.mark = 0;
  }
  v(q, p, n, kind, x, along, tone, ao, hw, flag = 0) {
    if (this.n >= this.cap) {
      this.cap *= 2;
      const g = new Float32Array(this.cap * VW);
      g.set(this.f);
      this.f = g;
      this.u = new Uint32Array(g.buffer);
    }
    const o = this.n * VW,
      t8 = Math.round(sat(q.t) * 255);
    const s = this.S[q.seg],
      tt = t8 / 255;
    this.f[o] = p[0] - lerp(s.a[0], s.b[0], tt);
    this.f[o + 1] = p[1] - lerp(s.a[1], s.b[1], tt);
    this.f[o + 2] = p[2] - lerp(s.a[2], s.b[2], tt);
    this.u[o + 3] = (q.seg | (t8 << 16) | (kind << 24) | ((flag | this.mark) << 28)) >>> 0;
    this.u[o + 4] = oct(n);
    this.u[o + 5] = p8(x * 0.5 + 0.5, along / 2, tone / 2, ao);
    this.u[o + 6] = 0xffffffff;
    this.u[o + 7] = p8(this.el.rank, this.el.seed, this.el.frost, Math.sqrt(Math.max(hw, 0) / 0.03));
    this.W.push(p[0], p[1], p[2]);
    this.N.push(n[0], n[1], n[2]);
    return this.n++;
  }
  tri(a, b, c) {
    this.I.push(a, b, c);
  }
  join(r0, r1, m, closed) {
    const k = closed ? m : m - 1;
    for (let j = 0; j < k; j++) {
      const j1 = (j + 1) % m;
      this.I.push(r0 + j, r1 + j, r0 + j1, r0 + j1, r1 + j, r1 + j1);
    }
  }
}

function spindle(M, q, p, d, L, r, o = {}) {
  const lv = o.lv || 0,
    kind = o.kind ?? D_SEED,
    flat = o.flat ?? 0.7,
    bend = o.bend || [0, 0, 0],
    tone = o.tone ?? 1,
    ao = o.ao ?? 1,
    belly = o.belly ?? 0.4,
    tipr = o.tip ?? 0.12;
  let [a, b] = perp(d);
  if (o.side) {
    a = ortho(o.side, d);
    b = cross(d, a);
  }
  const at = (t) => mad(mad(p, d, L * t), bend, L * t * t);
  const prof = (t) =>
    t < belly
      ? lerp(o.base ?? 0.35, 1, Math.sin((t / belly) * 1.5708))
      : lerp(1, tipr, Math.pow((t - belly) / (1 - belly), o.pw ?? 1.3));
  if (lv >= 2 && o.one) {
    const m = at(belly),
      e = at(1),
      rr = r * 1.3,
      n = b;
    const i0 = M.v(q, p, n, kind, 0, 0, tone * 0.85, ao, rr),
      i1 = M.v(q, mad(m, a, rr), nv(add(n, a)), kind, 1, 0.01, tone, ao, rr),
      i2 = M.v(q, mad(m, a, -rr), nv(sub(n, a)), kind, -1, 0.01, tone, ao, rr),
      i3 = M.v(q, e, n, kind, 0, 0.02, tone * 1.1, ao, rr);
    M.tri(i0, i1, i2);
    M.tri(i1, i3, i2);
    return e;
  }
  if (lv >= 2) {
    const m = at(belly),
      e = at(1),
      rr = r * 1.15;
    for (const [x, n] of [
      [a, b],
      [b, a],
    ]) {
      const i0 = M.v(q, p, n, kind, 0, 0, tone * 0.8, ao * 0.8, rr),
        i1 = M.v(q, mad(m, x, rr), nv(add(n, x)), kind, 1, 0.01, tone, ao, rr),
        i2 = M.v(q, mad(m, x, -rr), nv(sub(n, x)), kind, -1, 0.01, tone, ao, rr),
        i3 = M.v(q, e, n, kind, 0, 0.02, tone * 1.15, ao, rr);
      M.tri(i0, i1, i2);
      M.tri(i1, i3, i2);
    }
    return e;
  }
  const sides = lv ? o.s1 || 4 : o.sides || 5,
    rings = lv ? [0, belly, 0.75] : [0, belly * 0.5, belly, lerp(belly, 1, 0.4), lerp(belly, 1, 0.75)];
  let prev = -1;
  for (const t of rings) {
    const c = at(t),
      rr = r * prof(t),
      slope = ((prof(Math.min(1, t + 0.1)) - prof(Math.max(0, t - 0.1))) * r) / (0.2 * L);
    const i0 = M.n;
    for (let j = 0; j < sides; j++) {
      const an = (j / sides) * TAU,
        ca = Math.cos(an),
        sa = Math.sin(an);
      const keel = o.ribs && !lv ? (j % 2 ? 0.86 : 1.08) : 1;
      const off = add(mad([0, 0, 0], a, ca * rr * keel), mad([0, 0, 0], b, sa * rr * flat * keel));
      const n = nv(mad(add(mad([0, 0, 0], a, ca * flat), mad([0, 0, 0], b, sa)), d, -slope));
      M.v(
        q,
        add(c, off),
        n,
        kind,
        ca,
        t * 0.1 + (o.ph || 0),
        tone * lerp(0.72, 1.18, t),
        ao * lerp(0.7, 1, sat(t * 2)),
        rr,
      );
    }
    if (prev >= 0) M.join(prev, i0, sides, true);
    prev = i0;
  }
  const e = at(1),
    ie = M.v(q, e, d, kind, 0, 0.1 + (o.ph || 0), tone * 1.2, ao, r * 0.3);
  for (let j = 0; j < sides; j++) M.tri(prev + j, ie, prev + ((j + 1) % sides));
  return e;
}

function twig(M, q, P, r0, r1, o = {}) {
  const lv = o.lv || 0,
    kind = o.kind ?? D_THREAD,
    sides = o.sides || (lv ? 3 : 3),
    tone = o.tone ?? 1,
    ao = o.ao ?? 1;
  if (lv >= 1 && !o.solid) {
    const n = P.length - 1;
    strip(
      M,
      P.map((p, i) => ({ ...q, p, d: nv(sub(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)])), hw: lerp(r0, r1, i / n) })),
      kind,
      tone,
      ao,
    );
    return;
  }
  let d = nv(sub(P[1], P[0])),
    [a] = perp(d),
    prev = -1,
    al = o.ph || 0;
  const n = P.length - 1;
  for (let i = 0; i <= n; i++) {
    if (i > 0) al += dist(P[i], P[i - 1]);
    d = nv(sub(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)]));
    a = ortho(a, d);
    const b = cross(d, a),
      t = i / n,
      r = lerp(r0, r1, t);
    if (i === n && r1 < r0 * 0.5) {
      const ie = M.v(q, P[i], d, kind, 0, al, tone * 1.1, ao, r0 * 0.6);
      for (let j = 0; j < sides; j++) M.tri(prev + j, ie, prev + ((j + 1) % sides));
      break;
    }
    const i0 = M.n;
    for (let j = 0; j < sides; j++) {
      const an = (j / sides) * TAU,
        nn = add(mad([0, 0, 0], a, Math.cos(an)), mad([0, 0, 0], b, Math.sin(an)));
      M.v(q, mad(P[i], nn, r * (sides === 3 ? 1.2 : 1)), nn, kind, Math.cos(an), al, tone * lerp(0.9, 1.1, t), ao, r);
    }
    if (prev >= 0) M.join(prev, i0, sides, true);
    prev = i0;
  }
}

function strip(M, Q, kind, tone, ao = 1) {
  let prev = -1;
  for (const q of Q) {
    const i0 = M.n;
    M.v(q, q.p, q.d, kind, -1, q.al || 0, tone, ao, q.hw, 1);
    M.v(q, q.p, q.d, kind, 1, q.al || 0, tone, ao, q.hw, 1);
    if (prev >= 0) M.join(prev, i0, 2, false);
    prev = i0;
  }
}

function pillow(M, Q, w, h, R, lv, o = {}) {
  const n = Q.length - 1,
    sides = lv ? 4 : 7;
  let prev = -1;
  const ph = R() * 9,
    lump = R.range(1.5, 3.5);
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      q = Q[i],
      d = q.d;
    let side = cross(d, UP);
    side = len3(side) < 0.1 ? perp(d)[0] : nv(side);
    const up = nv(cross(side, d));
    const env =
      Math.pow(Math.sin(Math.PI * clamp(t, 0.04, 0.96)), 0.55) * (0.82 + 0.18 * Math.sin(t * lump * 3.1 + ph));
    const c = mad(q.p, up, (o.lift ?? 0) * env + (q.lift || 0));
    const i0 = M.n;
    for (let j = 0; j < sides; j++) {
      const an = ((j + 0.5) / sides) * TAU,
        ca = Math.cos(an),
        sa = Math.sin(an);
      const wob = lv ? 1 : 0.9 + 0.2 * R();
      const y = sa > 0 ? sa * h : sa * h * 0.45;
      const off = add(mad([0, 0, 0], side, ca * w * env * wob), mad([0, 0, 0], up, y * env * wob));
      const nn = nv(mad(add(mad([0, 0, 0], side, ca), mad([0, 0, 0], up, sa * 1.1 + 0.15)), d, (t - 0.5) * 1.6));
      M.v(q, add(c, off), nn, D_SNOW, ca, t * 0.1 + ph * 0.1, 1, sa > 0 ? 1 : 0.75, w * env);
    }
    if (prev >= 0) M.join(prev, i0, sides, true);
    prev = i0;
  }
}

function crystals(M, q, p, out, n, L, R, d) {
  for (let i = 0; i < n; i++) {
    const e = nv(add(add(out, [R.g() * 0.5, 0.35 + R.g() * 0.4, R.g() * 0.5]), mad([0, 0, 0], d, R.g() * 0.6)));
    const l = L * R.range(0.5, 1.3),
      r = l * 0.28,
      [a, b] = perp(e),
      o = mad(p, d, R.g() * L);
    const tip = mad(o, e, l),
      i0 = M.n;
    for (let j = 0; j < 3; j++) {
      const an = j * 2.094,
        nn = add(mad([0, 0, 0], a, Math.cos(an)), mad([0, 0, 0], b, Math.sin(an)));
      M.v(q, mad(o, nn, r), nn, D_SNOW, 0, 0, 1, 0.9, r);
    }
    const it = M.v(q, tip, e, D_SNOW, 0, 0.01, 1.1, 1, r);
    M.tri(i0, it, i0 + 1);
    M.tri(i0 + 1, it, i0 + 2);
    M.tri(i0 + 2, it, i0);
  }
}

function stations(c, step, extra = [], keep = 1) {
  const U = [];
  for (let k = 0; k < c.s.length; k++) {
    const s = c.s[k];
    if (k === 0 || k % keep === 0 || c.kink?.[k]) U.push(s.u0);
    const m = Math.min(8, Math.ceil(s.len / step - 0.25));
    for (let j = 1; j < m; j++) U.push(s.u0 + (s.len * j) / m);
  }
  U.push(c.len);
  if (extra.length) {
    for (const e of extra) if (e > 0 && e < c.len) U.push(e);
    U.sort((x, y) => x - y);
    const o = [U[0]];
    for (let i = 1; i < U.length; i++) if (U[i] - o[o.length - 1] > 0.0006 || i === U.length - 1) o.push(U[i]);
    return o;
  }
  return U;
}

function sparse(c, tol) {
  const U = [0];
  let last = 0;
  for (let k = 1; k < c.s.length; k++)
    if (dot(c.D[last], c.D[k]) < tol) {
      U.push(c.U[k]);
      last = k;
    }
  U.push(c.len);
  return U;
}

function frameAt(c, u) {
  const q = on(c, u);
  q.u = u;
  const k = q.k,
    s = c.s[k];
  let d = c.D[k],
    p = q.p;
  const T0 = c.T[k],
    T1 = c.T[k + 1];
  d = nv(lerp3(T0, T1, q.t));
  if (!c.kink[k] && !c.kink[k + 1] && s.len > 1e-5) {
    const t = q.t,
      t2 = t * t,
      t3 = t2 * t,
      h0 = 2 * t3 - 3 * t2 + 1,
      h1 = t3 - 2 * t2 + t,
      h2 = -2 * t3 + 3 * t2,
      h3 = t3 - t2;
    p = [0, 1, 2].map((i) => h0 * s.a[i] + h1 * T0[i] * s.len + h2 * s.b[i] + h3 * T1[i] * s.len);
  }
  q.c = p;
  q.T = d;
  return q;
}
function prepare(c) {
  const n = c.s.length;
  c.T = [];
  c.kink = [];
  for (let k = 0; k <= n; k++) {
    if (k === 0) {
      c.T.push(c.D[0]);
      c.kink.push(false);
      continue;
    }
    if (k === n) {
      c.T.push(c.D[n - 1]);
      c.kink.push(false);
      continue;
    }
    const cs = dot(c.D[k - 1], c.D[k]);
    c.kink.push(cs < 0.72);
    c.T.push(nv(add(c.D[k - 1], c.D[k])));
  }
}

function blade(M, c, R, lv, G, X2) {
  const r0 = Math.max(c.r0, c.rmax * 0.85);
  const blunt0 = !X2 && (c.frayed || (c.r1 > r0 * 0.5 && !c.next));
  const hasKink = c.kink.some(Boolean);
  const fate = R(),
    snap = blunt0 || ((!c.next || X2) && fate < 0.16 && c.len > 0.05);
  const kinkU = !hasKink && !snap && fate > 0.8 && c.len > 0.07 ? c.len * R.range(0.4, 0.72) : -1;
  const kinkA = -R.range(0.45, 0.95),
    kinkAz = R.g() * 0.8;
  const wide = (X2 ? X2.w : R.range(1.15, 1.7)) * G.wide,
    fold = R.range(0.5, 0.9),
    twist = (R() < 0.5 ? -1 : 1) * R.range(1.2, 4.2),
    ph = R() * TAU;
  const notch = R() < 0.4 ? R.range(0.3, 0.8) : -1,
    notchS = R() < 0.5 ? 1 : -1,
    tone = R.range(0.88, 1.12);
  const end0 = X2 ? c.len * X2.len : c.len,
    end = snap && !blunt0 ? end0 * R.range(0.8, 0.95) : end0;
  const frostOn = R() < G.frost,
    snowOn = R() < G.snow && !X2,
    snowU = R.range(0.35, 0.6);
  const seedX = (R() * 1e9) | 0;
  M.el.frost = frostOn ? R.range(0.5, 1) : R.range(0, 0.25);
  const X = rng(seedX);
  const step = lv === 0 ? G.step : lv === 1 ? G.step * 2.4 : 1;
  const extra = [];
  if (kinkU > 0) {
    extra.push(kinkU);
    if (lv === 0) extra.push(kinkU - 0.004, kinkU + 0.004);
  }
  if (notch > 0 && lv === 0) extra.push(notch * end - 0.003, notch * end, notch * end + 0.003);
  let U = (
    lv === 2
      ? sparse(c, 0.97)
          .concat(extra)
          .sort((a, b) => a - b)
      : stations(c, step, extra, lv === 1 && c.s[0].len < step * 0.6 ? 2 : 1)
  ).filter((u) => u < end - 1e-4);
  U.push(end);
  let T = c.D[0],
    side = cross(T, UP);
  side = len3(side) < 0.15 ? [Math.cos(ph), 0, Math.sin(ph)] : nv(side);
  side = rot(ortho(side, T), T, (ph / TAU - 0.5) * 1.6);
  let K = null;
  if (kinkU > 0) {
    const q = frameAt(c, kinkU);
    let ax = cross(q.T, UP);
    ax = len3(ax) < 0.1 ? perp(q.T)[0] : nv(ax);
    K = { o: q.c, ax: rot(ax, q.T, kinkAz) };
  }
  const bendP = (p, d) => {
    if (!K) return [p, d];
    const v = sub(p, K.o);
    const l = len3(v);
    if (l < 1e-6) return [p, d];
    const dn = nv(v);
    const w = rot(v, K.ax, kinkA);
    void dn;
    const o = add(K.o, w);
    if (o[1] < 0.005) o[1] = 0.005;
    return [o, rot(d, K.ax, kinkA)];
  };
  const cross5 = lv === 0 ? [-1, -0.5, 0, 0.5, 1] : lv === 1 ? [-1, 0, 1] : [-1, 1];
  let prev = -1,
    lastU = 0;
  const path = [];
  for (let i = 0; i < U.length; i++) {
    const u = U[i],
      q = frameAt(c, u),
      t = u / end;
    let [p, d] = u > kinkU && kinkU > 0 ? bendP(q.c, q.T) : [q.c, q.T];
    if (X2) {
      const w = t * t * 0.6 + t * 0.4;
      p = add(mad(p, X2.o, 1), mad([0, -X2.sag * t * t, 0], X2.fan, w));
      if (p[1] < 0.004 && t > 0.3) p[1] = 0.004;
      d = nv(mad(d, X2.fan, 1.2 / Math.max(end, 0.05)));
    }
    side = rot(ortho(side, d), d, ((twist * (u - lastU)) / Math.max(end, 0.08)) * (0.4 + 1.2 * t));
    lastU = u;
    const nrmF = cross(side, d);
    const face = nrmF;
    let prof = snap
      ? (0.75 + 0.25 * sstep(0, 0.25, t)) * (1 - 0.3 * t)
      : (0.7 + 0.3 * sstep(0, 0.2, t)) * Math.pow(1 - Math.pow(t, 1.7), 0.85);
    prof = Math.max(prof, snap ? 0.5 : 0.04);
    let nearK = kinkU > 0 ? Math.exp(-(((u - kinkU) / 0.006) ** 2)) : 0;
    for (let k = 1; k < c.s.length; k++)
      if (c.kink[k]) nearK = Math.max(nearK, Math.exp(-(((u - c.U[k]) / 0.008) ** 2)));
    const hw = Math.min(Math.max(r0 * wide, G.hwMin), G.hwMax) * prof * (1 - 0.25 * nearK);
    const fd = fold * (1 - 0.6 * t) * (1 - nearK);
    const tn = tone * (0.82 + 0.3 * t) * (1 + 0.25 * nearK),
      ao = 0.62 + 0.38 * sstep(0, 0.45, t);
    path.push({ ...q, p, d, side, hw, face });
    if (i === U.length - 1 && !snap) {
      const ie = M.v(q, p, face, D_BLADE, 0, Math.min(1.99, u + ph * 0.2), tn * 1.1, 1, hw + 0.0004);
      for (let j = 0; j < cross5.length - 1; j++) M.tri(prev + j, ie, prev + j + 1);
      break;
    }
    const i0 = M.n;
    for (const x of cross5) {
      let w = hw;
      if (notch > 0 && lv === 0 && Math.abs(u - notch * end) < 0.001 && x * notchS > 0) w *= 0.55;
      const ax = Math.abs(x),
        lift = fd * hw * (ax * 0.8 + ax * ax * 0.4 - 0.35);
      let pp = mad(mad(p, side, x * w), face, lift);
      if (snap && i === U.length - 1) pp = mad(pp, d, (X() - 0.3) * hw * 1.6);
      const sl = fd * (0.8 + 0.8 * ax) * Math.sign(x || 0.3);
      const nn = nv(mad(face, side, -sl * 1.1));
      M.v(q, pp, nn, D_BLADE, x, Math.min(1.99, u + ph * 0.2), tn * (1 - 0.08 * ax), ao * (x === 0 ? 0.82 : 1), hw);
    }
    if (prev >= 0) M.join(prev, i0, cross5.length, false);
    prev = i0;
  }
  if (lv === 2) return;
  if (snap && lv === 0 && (!c.frayed || X2) && !X2) {
    const e = path[path.length - 1];
    for (let j = 0; j < 3; j++) {
      const o = mad(e.p, e.side, (j - 1) * e.hw * 0.7),
        l = X.range(0.004, 0.014),
        dd = nv(mad(e.d, e.side, (j - 1) * 0.3 + X.g() * 0.2));
      twig(M, e, [mad(o, e.d, -0.002), mad(o, dd, l)], e.hw * 0.3, e.hw * 0.05, { tone: tone * 1.25 });
    }
  }
  if (frostOn && lv === 0 && !X2) {
    const m = Math.min(5, Math.floor(end / 0.02));
    for (let j = 0; j < m; j++) {
      const e = path[Math.floor(lerp(path.length * 0.45, path.length - 1, X()))];
      if (!e) continue;
      const sg = X() < 0.5 ? -1 : 1;
      crystals(M, e, mad(e.p, e.side, sg * e.hw), mad([0, 0, 0], e.side, sg), 2, 0.0035, X, e.d);
    }
  }
  if (snowOn) {
    const i0 = Math.floor(path.length * snowU),
      Q = [];
    for (let i = i0; i < path.length && path[i].u - path[i0].u < 0.035; i++) Q.push(path[i]);
    if (Q.length >= 2 && Math.abs(Q[0].d[1]) < 0.75) {
      const QQ = resample(Q, lv ? 4 : 7);
      pillow(M, QQ, Math.max(0.003, Q[0].hw * 1.15), 0.0035, X, lv, { lift: 0.0012 });
    }
  }
}
function resample(Q, n) {
  const o = [];
  for (let i = 0; i < n; i++) {
    const f = (i / (n - 1)) * (Q.length - 1),
      k = Math.min(Q.length - 2, f | 0),
      t = f - k;
    o.push({ ...Q[k], p: lerp3(Q[k].p, Q[k + 1].p, t), d: nv(lerp3(Q[k].d, Q[k + 1].d, t)) });
  }
  return o;
}

function stem(M, c, R, lv, G, o) {
  let [a] = perp(c.D[0]);
  let prev = -1;
  const path = [],
    ph = R() * 0.5;
  if (lv === 2) {
    const Q = sparse(c, 0.96).map((u) => {
      const q = frameAt(c, u);
      return { ...q, p: q.c, d: q.T, hw: q.r * o.k, al: Math.min(1.99, u + ph), r: q.r * o.k, a };
    });
    strip(M, Q, o.kind, o.tone, o.ao ? o.ao(0.5) : 1);
    return Q;
  }
  const sides = o.sides,
    U = stations(c, o.step, o.extra || [], o.keep || 1);
  for (let i = 0; i < U.length; i++) {
    const u = U[i],
      q = frameAt(c, u),
      t = u / c.len;
    a = ortho(a, q.T);
    const b = cross(q.T, a);
    let r = q.r * o.k,
      tn = o.tone,
      ao = o.ao ? o.ao(t) : 1;
    if (o.mod) {
      const m = o.mod(u, t, q);
      r *= m[0];
      tn *= m[1];
      ao *= m[2];
    }
    const p = o.warp ? o.warp(q.c, u, a, b) : q.c;
    if (o.frost) M.el.frost = o.frost(t);
    path.push({ ...q, p, d: q.T, r, a, b });
    if (i === U.length - 1 && o.point && prev >= 0) {
      const ie = M.v(q, mad(p, q.T, r), q.T, o.kind, 0, Math.min(1.99, u + ph), tn, ao, r);
      for (let j = 0; j < sides; j++) M.tri(prev + j, ie, prev + ((j + 1) % sides));
      break;
    }
    const i0 = M.n,
      rk = sides === 3 ? 1.25 : sides === 4 ? 1.1 : 1;
    for (let j = 0; j < sides; j++) {
      const an = (j / sides) * TAU,
        ca = Math.cos(an),
        sa = Math.sin(an),
        nn = [a[0] * ca + b[0] * sa, a[1] * ca + b[1] * sa, a[2] * ca + b[2] * sa];
      const rr = r * rk * (o.ridge ? o.ridge(j, u, an) : 1);
      M.v(q, mad(p, nn, rr), nn, o.kind, (j / sides) * 2 - 1, Math.min(1.99, u + ph), tn, ao, r);
    }
    if (prev >= 0) M.join(prev, i0, sides, true);
    prev = i0;
  }
  return path;
}
const near = (path, u) => {
  let b = path[0];
  for (const e of path) if (Math.abs(e.u - u) < Math.abs(b.u - u)) b = e;
  return b;
};

function culm(M, c, R, lv, G) {
  const tone = R.range(0.9, 1.1),
    X = rng((R() * 1e9) | 0),
    frostOn = R() < G.frost * 0.8;
  M.el.frost = frostOn ? 0.6 : 0.1;
  const nl = clamp(c.rmax * 3.2, 0.003, 0.007),
    nodes = c.nodes,
    extra = [];
  if (lv < 2)
    for (const n of nodes) {
      if (lv === 0) extra.push(n - nl, n - nl * 0.3, n + nl * 0.3, n + nl * 0.8, n + nl * 1.2);
      else if (G.step < 0.02) extra.push(n - nl * 0.8, n, n + nl * 0.8);
    }
  const lips = nodes.map((n, i) => lerp(n, nodes[i + 1] ?? c.len, 0.45));
  if (lv === 0) for (const l of lips) extra.push(l - 0.0008, l + 0.0008);
  const sides = lv === 0 ? 6 : 3;
  const path = stem(M, c, R, lv, G, {
    sides,
    kind: D_CULM,
    k: 1.1 * G.stemK,
    tone,
    step: lv === 0 ? G.step * 1.6 : lv === 1 ? G.step * 5 : 1,
    keep: lv === 2 ? 2 : 1,
    extra,
    point: !c.next && !c.headKid,
    ao: (t) => 0.65 + 0.35 * sstep(0, 0.4, t),
    mod: (u) => {
      if (lv === 2) return [1, 1, 1];
      for (let i = 0; i < nodes.length; i++) {
        const d = (u - nodes[i]) / nl;
        if (Math.abs(d) < 1) {
          const k = 1 - d * d;
          return [1 + 0.75 * k, 1 - 0.5 * k, 1 - 0.3 * k];
        }
        if (u > nodes[i] && u < lips[i]) return [1.22, 1.1, 1];
        if (u >= lips[i] && u < lips[i] + 0.003) return [1, 0.8, 0.75];
      }
      return [1, 1, 1];
    },
  });
  if (lv === 0) {
    for (let i = 0; i < lips.length; i++)
      if (X() < 0.5) {
        const e = near(path, lips[i]),
          out = rot(e.a, e.d, X() * TAU),
          l = X.range(0.015, 0.035);
        const o = mad(e.p, out, e.r);
        twig(
          M,
          e,
          [o, mad(mad(o, e.d, l * 0.5), out, l * 0.12), mad(mad(o, e.d, l), out, l * 0.4)],
          e.r * 0.8,
          e.r * 0.1,
          { tone: tone * 1.15, kind: D_CULM },
        );
      }
    if (frostOn)
      for (let j = 0; j < 5; j++) {
        const e = path[Math.floor(lerp(path.length * 0.5, path.length - 1, X()))],
          out = rot(e.a, e.d, X() * TAU);
        crystals(M, e, mad(e.p, out, e.r), out, 2, 0.003, X, e.d);
      }
  }
}

function thread(M, c, R, lv, G, kind = D_THREAD) {
  const tone = R.range(0.92, 1.12);
  M.el.frost = 0.15;
  stem(M, c, R, lv, G, {
    sides: 3,
    kind,
    k: 1.0 * G.stemK,
    tone,
    step: lv === 0 ? G.step * 2.5 : 1,
    keep: lv === 2 ? 2 : 1,
    point: !c.next && !c.kids,
  });
}

function seed(M, c, R, lv, G) {
  const tone = R.range(0.85, 1.18),
    X = rng((R() * 1e9) | 0);
  M.el.frost = X() < G.frost ? 0.7 : 0.1;
  const q = on(c, 0),
    v = sub(c.p1, c.p0);
  let L = len3(v);
  const d = L > 1e-5 ? nv(v) : UP;
  const awned = c.kids > 0 && !c.next;
  const r = c.rmax * (awned ? 0.8 : 0.95) * G.seedK;
  L = Math.max(L, r * 2.4);
  const mid = on(c, c.len * 0.5).p,
    bend = mad(sub(mid, lerp3(c.p0, c.p1, 0.5)), [1, 1, 1], 0);
  const bd = sub(mid, lerp3(c.p0, c.p1, 0.5)).map((x) => (x / L) * 3);
  void bend;
  const round = L < r * 4.2 && !awned;
  const p = c.len < r * 1.5 ? mad(c.p0, d, -r) : c.p0;
  const e = spindle(M, q, p, d, L, r, {
    lv,
    tone,
    flat: round ? 0.8 : 0.55,
    belly: round ? 0.5 : 0.36,
    tip: round ? 0.35 : 0.08,
    bend: bd,
    ribs: true,
    ph: X(),
    sides: 6,
    one: !G.plane,
    side: G.plane ? cross([0, 0, 1], d) : null,
  });
  if (lv === 0 && !round && !c.next && !awned && X() < 0.6) {
    const e2 = spin(d, 0.35, X() * TAU);
    spindle(M, q, mad(p, d, L * 0.35), e2, L * 0.7, r * 0.7, { lv: 1, tone: tone * 1.1, flat: 0.6 });
    twig(M, q, [e, mad(e, spin(d, 0.15, X() * TAU), L * X.range(0.4, 0.9))], Math.max(0.00035, r * 0.22), 0.0001, {
      tone: tone * 1.2,
    });
  }
}

function head(M, c, R, lv, G, spray) {
  const tone = R.range(0.9, 1.1),
    X = rng((R() * 1e9) | 0),
    ph = X() * TAU;
  M.el.frost = X() < G.frost ? 0.6 : 0.1;
  const r = c.rmax * G.seedK;
  if (lv === 2 && !G.bold) {
    const q = on(c, 0),
      v = sub(c.p1, c.p0),
      L = len3(v) || 0.01;
    spindle(M, q, c.p0, nv(v), L, r * 1.3, { lv: 2, tone, one: true });
    return;
  }
  if (lv === 2) {
    const q = on(c, 0),
      v = sub(c.p1, c.p0),
      L = len3(v) || 0.01;
    budKite(M, q, c.p0, nv(v), L, r * 1.5, tone, D_SEED);
    return;
  }
  stem(M, c, R, lv, G, { sides: 3, kind: D_CULM, k: 0.4, tone: tone * 0.8, step: 1, point: true });
  const sl = clamp(r * 5, 0.007, 0.016),
    n0 = clamp(Math.round(c.len / (sl * (spray ? 0.7 : G.bold ? 0.75 : 0.38))), 3, 16),
    n = lv ? Math.ceil(n0 * 0.55) : n0,
    grow = Math.sqrt(n0 / n);
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.3) / n) * 0.92,
      q = on(c, t * c.len),
      e = spin(q.d, (spray ? 0.3 : 0.5) * X.range(0.7, 1.3), ph + i * (spray ? GOLDEN : 2.6));
    const prof = 1 - 0.4 * t * t;
    const tip = spindle(M, q, q.p, e, sl * prof * (lv ? 1.15 : 1), Math.max(0.0011, r * 0.62) * prof * grow, {
      lv: lv ? 2 : n > 8 ? 1 : 0,
      tone: tone * X.range(0.82, 1.2),
      flat: 0.65,
      ph: X(),
    });
    if (!lv && i % 2 === 0) twig(M, q, [tip, mad(tip, e, sl * 0.6)], 0.0004, 0.0001, { tone: 1.2 });
  }
}

function plume(M, c, R, lv, G) {
  const tone = R.range(0.95, 1.1),
    X = rng((R() * 1e9) | 0);
  M.el.frost = 0.2;
  stem(M, c, R, lv, G, { sides: 3, kind: D_THREAD, k: lv === 2 ? 0.7 : 0.4, tone, step: 1, point: true });
  if (lv === 2) return;
  const n = Math.min(lv ? 8 : 22, Math.floor(c.len / 0.006));
  for (let i = 0; i < n; i++) {
    const q = on(c, ((i + X()) / n) * c.len),
      e = spin(q.d, 0.6, i * GOLDEN),
      l = q.r * 3.2,
      [a] = perp(e),
      w = lv ? 0.0012 : 0.0006;
    const i0 = M.v(q, mad(q.p, a, w), e, D_THREAD, -1, 0, tone, 1, w),
      i1 = M.v(q, mad(q.p, a, -w), e, D_THREAD, 1, 0, tone, 1, w),
      i2 = M.v(q, mad(q.p, e, l), e, D_THREAD, 0, 0.01, tone * 1.15, 1, w);
    M.tri(i0, i1, i2);
  }
}

function leaf(M, c, R, lv, G) {
  const tone = R.range(0.85, 1.15);
  M.el.frost = 0.2;
  const U = stations(c, lv ? 1 : 0.008);
  let side = ortho(perp(c.D[0])[0], c.D[0]),
    prev = -1;
  const xs = lv ? [-1, 0, 1] : [-1, -0.5, 0, 0.5, 1];
  for (const u of U) {
    const q = frameAt(c, u);
    side = ortho(side, q.T);
    const f = cross(side, q.T),
      hw = q.r * 1.5,
      i0 = M.n;
    for (const x of xs)
      M.v(
        q,
        mad(mad(q.c, side, x * hw), f, x * x * hw * 0.7),
        nv(mad(f, side, -x)),
        D_LEAF,
        x,
        u * 4,
        tone,
        x === 0 ? 0.75 : 1,
        hw,
      );
    if (prev >= 0) M.join(prev, i0, xs.length, false);
    prev = i0;
  }
}

function budKite(M, q, p, d, L, r, tone, kind = D_BUD) {
  const m = mad(p, d, L * 0.4),
    e = mad(p, d, L);
  const i0 = M.v(q, p, d, kind, 0, 0, tone * 0.8, 0.85, r * 0.3, 1);
  M.v(q, m, d, kind, -1, 0.01, tone, 1, r, 1);
  M.v(q, m, d, kind, 1, 0.01, tone, 1, r, 1);
  M.v(q, e, d, kind, 0, 0.02, tone * 1.2, 1, r * 0.3, 1);
  M.tri(i0, i0 + 1, i0 + 2);
  M.tri(i0 + 1, i0 + 3, i0 + 2);
}

function wood(M, c, R, lv, G) {
  const tone = R.range(0.9, 1.1),
    X = rng((R() * 1e9) | 0),
    r = c.rmean,
    px = Math.max(G.px, lv === 0 ? 0 : lv === 1 ? G.e1 : G.e2);
  const thick = c.rmax > 0.005,
    fine = c.rmax < 0.0018;
  const frostOn = X() < G.tipFrost,
    snowOn = X() < G.snow * 0.8,
    snowU = X.range(0.2, 0.7),
    snowL = X.range(0.04, 0.1);
  const fz = frostOn ? X.range(0.7, 1) : 0;
  const open = !c.next && !c.headKid;
  const dead = X() < 0.12 && open;
  const gap = Math.max(clamp(0.035 + r * 12, 0.04, 0.14), G.px * 18) * G.gapK,
    nodes = [];
  let az = X() * TAU;
  for (let u = gap * X.range(0.35, 1); u < c.len - gap * 0.35 && nodes.length < 8; u += gap * X.range(0.75, 1.25)) {
    az += Math.PI * X.range(0.7, 1.0);
    nodes.push({ u, az, bud: X() < 0.55, s: X.range(0.8, 1.3) });
  }
  const forks = [];
  const f1 = X(),
    f2 = X(),
    fa = X() * TAU,
    fb = X.range(0.62, 0.8),
    fl = X.range(0.8, 1.25),
    fang = X.range(0.4, 0.65);
  if (c.len > 0.08 && open && f1 < G.forkK)
    forks.push({ u: c.len * fb, az: fa, ang: fang, l: clamp(c.len * (1 - fb) * fl, 0.03, 0.3), k: 0.85 });
  if (c.len > 0.25 && f2 < G.forkK * 0.6)
    forks.push({
      u: c.len * (0.3 + 0.2 * f2),
      az: fa + 2.4,
      ang: fang + 0.2,
      l: clamp(c.len * 0.22 * fl, 0.04, 0.22),
      k: 0.65,
    });
  const zz = X() * 6,
    ph = X() * 0.5;
  const taper = (t) => (open && !dead ? 1.2 - 0.75 * Math.pow(t, 1.3) : 1.1 - 0.2 * t);
  const f0 = 1 - clamp(Math.max(0.05, px * 14) / Math.max(c.len, 0.01), 0.12, 0.4),
    tipF = (t) => fz * sstep(f0, 1, t);
  const nl = Math.max(clamp(r * 2.5, 0.003, 0.012), px * (lv ? 2.2 : 1.5));
  const swell = lv === 0 ? 0.5 : lv === 1 ? 0.7 : 0.8;
  const thinFar = lv > 0 && c.len < px * (lv === 1 ? 25 : 40);
  const every = lv === 0 ? 1 : Math.max(1, Math.round((px * (lv === 1 ? 22 : 40)) / gap));
  const maxN = lv === 0 ? 6 : lv === 1 ? (G.many ? 1 : 2) : G.many && c.id & 1 ? 0 : 1;
  let useN = thinFar ? [] : nodes.filter((n, i) => i % every === 0);
  if (useN.length > maxN)
    useN = Array.from({ length: maxN }, (_, i) => useN[Math.floor(((i + 0.6) / maxN) * useN.length)]);
  const collar = Math.min(Math.max(r * 6, px * 4), c.len * 0.25);
  const mod = (u, t) => {
    let k = taper(t),
      tn = 0.94 + 0.14 * t,
      ao = 1;
    if (c.par && u < collar) {
      const w = 1 - u / collar;
      k += (lv ? 0.45 : 0.7) * w * w;
      ao -= 0.25 * w;
    }
    for (const n of useN) {
      const d = Math.abs(u - n.u) / nl;
      if (d < 1) {
        k += swell * (1 - d);
        tn -= 0.4 * (1 - d);
      }
    }
    for (const F of forks) {
      const d = Math.abs(u - F.u) / (nl * 1.3);
      if (d < 1) k += 0.35 * (1 - d);
      if (u > F.u) k *= 0.88;
    }
    return [k, tn, ao];
  };
  const extra = [];
  for (const n of useN) extra.push(n.u - nl, n.u, n.u + nl);
  if (c.par && !thinFar && (lv === 0 || r > px * (lv === 1 ? 1 : 1.3))) extra.push(Math.min(c.len * 0.3, collar * 0.6));
  for (const F of forks) {
    extra.push(F.u);
    if (lv < 2) extra.push(F.u + nl * 1.5);
  }
  if (fz) extra.push(c.len * f0);
  if (open && lv < 2 && !thinFar && c.s.length < 3) extra.push(c.len * 0.7);
  const [a0] = perp(c.D[0]);
  const zig = Math.max(r * 1.2, Math.min(px * 1.2, r * 3));
  const warp = (p, u) =>
    thick && c.rmax > 0.008
      ? p
      : mad(p, a0, Math.sin((u / gap) * Math.PI + zz) * zig * sat(u / gap) * (lv === 2 ? 0.7 : 1));
  const asStrip = lv === 2 || (lv === 1 && c.rmax < Math.max(px * 3, 0.008));
  let path;
  if (asStrip) {
    let U = lv === 2 || thinFar ? sparse(c, 0.97) : stations(c, Math.max(px * 40, c.len * 0.45));
    U = U.concat(extra.filter((e) => e > 0 && e < c.len)).sort((x, y) => x - y);
    const O = [U[0]];
    for (let i = 1; i < U.length; i++) {
      if (U[i] - O[O.length - 1] > nl * 0.4) O.push(U[i]);
      else if (i === U.length - 1) O[O.length - 1] = U[i];
    }
    path = [];
    let prev = -1;
    for (const u of O) {
      const q = frameAt(c, u),
        t = u / c.len,
        m = mod(u, t),
        rr = q.r * G.stemK * m[0],
        p = warp(q.c, u);
      path.push({ ...q, p, d: q.T, r: rr, a: a0 });
      M.el.frost = tipF(t);
      const i0 = M.n,
        al = Math.min(1.99, u + ph);
      M.v(q, p, q.T, D_BARK, -1, al, tone * m[1], m[2], rr, 1);
      M.v(q, p, q.T, D_BARK, 1, al, tone * m[1], m[2], rr, 1);
      if (prev >= 0) M.join(prev, i0, 2, false);
      prev = i0;
    }
  } else {
    const sides = lv === 0 ? (thick ? 6 : fine ? 3 : 4) : 4;
    path = stem(M, c, R, lv, G, {
      sides,
      kind: D_BARK,
      k: G.stemK,
      tone,
      step: lv === 0 ? Math.max(G.step * 3, r * 14) : 1,
      extra,
      point: open && !dead,
      warp: (p, u) => warp(p, u),
      frost: tipF,
      ridge: lv === 0 && thick ? (j, u) => 1 + 0.16 * Math.sin(j * 2.4 + zz + Math.floor(u / 0.05)) : null,
      mod,
    });
  }
  const budLen = (rr, s = 1) => clamp(Math.max(rr * 5, px * 4.5), 0.007, 0.026) * s * G.budK;
  const bud = (e, p, d, bl, tn) => {
    if (lv === 0)
      spindle(M, e, p, d, bl, bl * 0.26, {
        lv: 1,
        kind: D_BUD,
        tone: tn,
        flat: 0.85,
        belly: 0.4,
        bend: mad([0, 0, 0], e.d, 0.15),
        ph: zz * 0.1,
      });
    else budKite(M, e, p, d, bl, Math.max(bl * 0.2, e.r * 1.5), tn);
  };
  for (const F of forks) {
    const e = near(path, F.u);
    let d = spin(e.d, F.ang, F.az);
    if (d[1] < -0.3) d = nv([d[0], -d[1] * 0.5, d[2]]);
    const m = mad(e.p, d, F.l * 0.45),
      d2 = nv(mad(mad(d, e.d, 0.6), UP, 0.12)),
      f = mad(m, d2, F.l * 0.55);
    const sr = Math.max(0.0007, e.r * F.k),
      er = Math.max(0.0004, sr * 0.4);
    if (lv === 0) {
      M.el.frost = fz * 0.6;
      twig(M, e, [e.p, m, f], sr, er, { kind: D_BARK, tone: tone * 1.05, sides: 3, ph: F.az * 0.2 });
    } else {
      let prev = -1;
      const Q = [
        [e.p, d, sr * 1.3, 0],
        [m, nv(add(d, d2)), sr * 0.8, 0.3],
        [f, d2, er, 1],
      ];
      for (const [p, dd, hw, k] of Q) {
        M.el.frost = fz * k;
        const i0 = M.n;
        M.v(e, p, dd, D_BARK, -1, ph, tone * 1.05, 1, hw, 1);
        M.v(e, p, dd, D_BARK, 1, ph, tone * 1.05, 1, hw, 1);
        if (prev >= 0) M.join(prev, i0, 2, false);
        prev = i0;
      }
    }
    M.el.frost = fz;
    if (lv < 2 || F.k > 0.8) bud(e, mad(f, d2, -0.002), d2, budLen(sr), tone * 1.15);
  }
  let nb = 0;
  for (const n of nodes) {
    if (!n.bud || thinFar || (lv > 0 && nb++ >= (lv === 1 && !G.many ? 2 : 1)) || (lv === 2 && G.many && c.id & 2))
      continue;
    const e = near(path, n.u),
      out = rot(ortho(e.a, e.d), e.d, n.az),
      d = nv(mad(mad([0, 0, 0], e.d, 0.85), out, 0.65));
    M.el.frost = tipF(n.u / c.len);
    bud(e, mad(e.p, out, e.r * 0.5), d, budLen(e.r, n.s), tone * 1.12);
  }
  const end = path[path.length - 1];
  M.el.frost = fz;
  if (open) {
    if (dead) {
      if (lv === 0)
        for (let j = 0; j < 3; j++) {
          const out = rot(end.a, end.d, j * 2.1),
            o = mad(end.p, out, end.r * 0.6);
          twig(M, end, [o, mad(mad(o, end.d, X.range(0.005, 0.015)), out, 0.001)], end.r * 0.5, end.r * 0.1, {
            kind: D_BUD,
            tone: 1.5,
          });
        }
    } else if ((!thinFar && !(lv === 2 && G.many)) || c.id % 3 === 0)
      bud(end, mad(end.p, end.d, -0.002), end.d, budLen(Math.max(end.r, r * 0.8), 1.15), tone * 1.15);
  }
  M.el.frost = 0;
  if (snowOn && lv < 2) {
    const u0 = snowU * c.len,
      Q = [],
      n = lv ? 4 : 8;
    for (let i = 0; i < n; i++) {
      const q = frameAt(c, Math.min(c.len, u0 + (snowL * i) / (n - 1)));
      Q.push({ ...q, p: q.c, d: q.T });
    }
    if (Math.abs(Q[0].d[1]) < 0.65 && dist(Q[0].p, Q[Q.length - 1].p) > 0.015 && Q[0].p[1] > 0.05) {
      const w = clamp(r * 2 + 0.003, 0.004, 0.012);
      pillow(M, Q, w, w, X, lv, { lift: r * 0.8 });
    }
  }
  if (frostOn && lv === 0)
    for (let j = 0; j < 4; j++) {
      const e = path[Math.floor(lerp(path.length * 0.7, path.length - 1, X()))];
      crystals(M, e, mad(e.p, UP, e.r), UP, 2, 0.005, X, e.d);
    }
}

function snowBit(M, c, R, lv, G) {
  const X = rng((R() * 1e9) | 0);
  M.el.frost = 0;
  if (c.kind === 'rime') {
    if (lv) return;
    const q = on(c, 0);
    crystals(M, q, c.p0, q.d, 3, Math.max(0.004, c.len), X, perp(q.d)[0]);
    return;
  }
  const r = c.rmax,
    d = c.len > 1e-4 ? nv(sub(c.p1, c.p0)) : [1, 0, 0],
    n = lv ? 4 : 6,
    Q = [];
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1),
      q = on(c, t * c.len);
    Q.push({ ...q, p: mad(q.p, d, (t - 0.5) * r * 1.8), d });
  }
  pillow(M, Q, r * 1.05, r * 0.95, X, Math.min(lv, 1));
}

function arc(p, az, th, L, droop, n, o = {}) {
  const P = [p.slice()];
  let a = az,
    t = th;
  const st = L / n;
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    t = th + droop * Math.pow(u, o.pw || 1.4) + (o.kink && u > o.kink ? o.kinkA : 0);
    a += (o.tw || 0) / n;
    const q = P[i];
    P.push([
      q[0] + Math.cos(a) * Math.sin(t) * st,
      Math.max(0.01, q[1] + Math.cos(t) * st),
      q[2] + Math.sin(a) * Math.sin(t) * st,
    ]);
  }
  return P;
}
const tanAt = (P, i) => nv(sub(P[Math.min(P.length - 1, i + 1)], P[Math.max(0, i - 1)]));
const hang = (c, t) => on(c, c.len * clamp(t, 0, 1));

function freeBlade(M, c, B, lv, G) {
  const n = lv === 0 ? 12 : lv === 1 ? 7 : 4,
    P = arc(B.p, B.az, B.th, B.L, B.droop, n, B);
  const xs = lv === 0 ? [-1, -0.5, 0, 0.5, 1] : lv === 1 ? [-1, 0, 1] : [-1, 1];
  M.el.frost = B.frost;
  let T = tanAt(P, 0),
    side = rot(ortho(nv(cross(T, [Math.cos(B.az), 0, Math.sin(B.az)])), T), T, B.roll),
    prev = -1;
  const up = B.L / Math.max(c.len, 0.05);
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      d = tanAt(P, i),
      q = hang(c, t * Math.min(1, up) * 0.9);
    side = rot(ortho(side, d), d, (B.twist / n) * (0.4 + 1.2 * t));
    const face = cross(side, d);
    const prof = Math.max(0.05, (0.65 + 0.35 * sstep(0, 0.25, t)) * Math.pow(1 - Math.pow(t, 1.8), 0.8));
    const hw = B.hw * prof * (lv === 2 ? 1.15 : 1),
      fd = B.fold * (1 - 0.6 * t);
    const tn = B.tone * (0.8 + 0.35 * t),
      ao = 0.6 + 0.4 * sstep(0, 0.5, t),
      al = Math.min(1.99, t * B.L + B.ph);
    if (i === n) {
      const ie = M.v(q, P[i], face, D_BLADE, 0, al, tn * 1.1, 1, B.hw * 0.3);
      for (let j = 0; j < xs.length - 1; j++) M.tri(prev + j, ie, prev + j + 1);
      break;
    }
    const i0 = M.n;
    for (const x of xs) {
      const ax = Math.abs(x),
        lift = fd * hw * (ax * 0.8 + ax * ax * 0.4 - 0.35);
      M.v(
        q,
        mad(mad(P[i], side, x * hw), face, lift),
        nv(mad(face, side, -fd * (0.8 + 0.8 * ax) * Math.sign(x || 0.3) * 1.1)),
        D_BLADE,
        x,
        al,
        tn * (1 - 0.08 * ax),
        ao * (x === 0 ? 0.82 : 1),
        hw,
      );
    }
    if (prev >= 0) M.join(prev, i0, xs.length, false);
    prev = i0;
  }
}

function freeStalk(M, c, B, lv, G) {
  const n = lv === 0 ? 12 : lv === 1 ? 7 : 4,
    P = arc(B.p, B.az, B.th, B.L, B.droop, n, { pw: 2.4, tw: B.tw, kink: B.kink, kinkA: B.kinkA });
  M.el.frost = B.frost;
  const nodes = [0.3, 0.58];
  const Q = [];
  const at = (t) => {
    const f = clamp(t, 0, 1) * n,
      k = Math.min(n - 1, f | 0);
    return { p: lerp3(P[k], P[k + 1], f - k), d: nv(lerp3(tanAt(P, k), tanAt(P, k + 1), f - k)) };
  };
  const ts = [];
  for (let i = 0; i <= n; i++) ts.push([i / n, 1, 1]);
  if (lv < 2)
    for (const u of nodes) {
      const w = (B.r * 3) / B.L;
      ts.push([u - w, 1, 1], [u, 1.7, 0.6], [u + w, 1.05, 1]);
    }
  ts.sort((a, b) => a[0] - b[0]);
  for (const [t, k, tn] of ts) {
    const e = at(t);
    Q.push({
      ...hang(c, t * 0.95),
      p: e.p,
      d: e.d,
      hw: B.r * (1.15 - 0.4 * t) * k,
      tn: B.tone * tn * (0.85 + 0.25 * t),
      ao: 0.65 + 0.35 * sstep(0, 0.4, t),
      al: Math.min(1.99, t * B.L + B.ph),
    });
  }
  let prev = -1;
  if (lv === 0) {
    let [a] = perp(Q[0].d);
    for (const q of Q) {
      a = ortho(a, q.d);
      const b = cross(q.d, a),
        i0 = M.n;
      for (let j = 0; j < 5; j++) {
        const an = (j / 5) * TAU,
          nn = add(mad([0, 0, 0], a, Math.cos(an)), mad([0, 0, 0], b, Math.sin(an)));
        M.v(q, mad(q.p, nn, q.hw), nn, D_CULM, Math.cos(an), q.al, q.tn, q.ao, q.hw);
      }
      if (prev >= 0) M.join(prev, i0, 5, true);
      prev = i0;
    }
  } else strip(M, Q, D_CULM, B.tone, 1);
  if (B.kind === 2) return;
  const q = hang(c, 0.95),
    top = P[n],
    d0 = tanAt(P, n),
    X = rng(B.seed);
  const hl = B.hl,
    side0 = ortho(nv(cross(d0, [Math.cos(B.az), 0, Math.sin(B.az)])), d0),
    out0 = cross(d0, side0);
  const hp = (t) => mad(mad(top, d0, hl * t), out0, hl * B.nod * t * t);
  const hd = (t) => nv(mad(d0, out0, 2 * B.nod * t));
  const line = (A, r0, r1, kind, tone) => {
    if (lv === 0) twig(M, q, A, r0, r1, { kind, tone });
    else
      strip(
        M,
        A.map((p, i) => ({ ...q, p, d: tanAt(A, i), hw: lerp(r0, r1, i / (A.length - 1)) })),
        kind,
        tone,
      );
  };
  const grain = (p, d, L, r, tone, side) => {
    if (lv === 2) {
      budKite(M, q, p, d, L, r * 1.2, tone, D_SEED);
      return mad(p, d, L);
    }
    return spindle(M, q, p, d, L, r, { lv: 1, s1: lv ? 3 : 4, tone, flat: 0.7, belly: 0.4, side, ph: X() });
  };
  line(lv === 2 ? [top, hp(1)] : [top, hp(0.5), hp(1)], B.r * 0.7, B.r * 0.3, D_CULM, B.tone * 0.9);
  if (B.kind === 0) {
    const m0 = B.n,
      m = lv === 2 ? Math.ceil(m0 * 0.6) : m0,
      sl = hl * B.sl;
    for (let i = 0; i < m; i++) {
      const shed = X() < B.shed,
        j1 = X.g(),
        j2 = X.range(0.75, 1.2),
        j3 = X.range(0.8, 1.25);
      if (shed && i < m - 1) continue;
      const t = clamp(((i + 0.4 * j1) / m) * 0.9, 0, 0.95),
        d = hd(t),
        o = rot(ortho(out0, d), d, i * B.turn + j1 * 0.5);
      const e = nv(mad(d, o, B.spread * (1 - 0.5 * t) * j2)),
        L = sl * (1 - 0.45 * t * t) * j2,
        tn = B.tone * j3;
      const tip = grain(hp(t), e, L * (lv === 2 ? 1.15 : 1), L * 0.19, tn, o);
      if (lv < 2 && B.awn > 0 && (lv === 0 || i % 2 === 0))
        twig(M, q, [tip, mad(tip, nv(mad(e, d, 0.6)), L * B.awn)], Math.max(0.0004, L * 0.035), 0.00015, {
          tone: tn * 1.2,
          lv: 1,
        });
    }
  } else {
    const m = lv === 2 ? 4 : lv === 1 ? 5 : 6;
    for (let i = 0; i < m; i++) {
      const j1 = X(),
        j2 = X.range(0.7, 1.25),
        j3 = X.range(0.85, 1.2),
        j4 = X.g();
      const t = clamp(0.08 + ((i + 0.6 * j1) / m) * 0.85, 0, 0.97),
        d = hd(t),
        o = rot(ortho(out0, d), d, i * GOLDEN + B.ph * 9 + j4 * 0.4);
      const e = nv(mad(d, o, 0.55 + 0.35 * j1 - 0.3 * t)),
        bl = hl * (0.55 - 0.35 * t) * j2,
        a = hp(t);
      const mid = mad(mad(a, e, bl * 0.55), UP, -bl * 0.05),
        end = mad(mad(mid, e, bl * 0.4), UP, -bl * 0.35);
      line(lv ? [a, end] : [a, mid, end], B.r * 0.35, B.r * 0.22, D_THREAD, B.tone);
      const k = lv === 0 && j1 > 0.4 ? 2 : 1,
        sl = hl * (lv === 2 ? 0.24 : 0.17);
      for (let j = 0; j < k; j++) {
        const s = j ? mid : lerp3(mid, end, 0.85),
          g = nv(mad(mad(e, UP, -1.4), o, j4 * 0.3));
        grain(s, g, sl, sl * 0.2, B.tone * j3, o);
      }
    }
  }
}

function grownFor(C, A, G) {
  const hosts = C.filter(
    (c) => (c.kind === 'blade' || c.kind === 'culm') && c.p0[1] < 0.02 && c.len > 0.05 && c.p1[1] > c.len * 0.4,
  ).sort((a, b) => b.p1[1] - a.p1[1]);
  const out = new Map();
  if (!hosts.length || !G.bold) return out;
  const R = rng(hash2(A.id, 911, 5)),
    H = clamp(A.top, 0.08, 0.8),
    sc = clamp(0.55 + (H / 0.3) * 0.45, 0.7, 1.5);
  const foot = clamp(A.foot * 0.25, 0.015, 0.08),
    lean = G.plane ? 0 : R() * TAU;
  const add2 = (c, o) => {
    if (!out.has(c)) out.set(c, []);
    out.get(c).push(o);
  };
  const az = (i) => (G.plane ? (i % 3 === 2 ? Math.PI : 0) + R.g() * 0.6 : R() < 0.6 ? lean + R.g() * 1.3 : R() * TAU);
  for (let i = 0; i < G.stalks; i++) {
    const c = hosts[(i * G.stride) % Math.min(hosts.length, G.stride > 1 ? 12 : 4)],
      a = az(i),
      f = R() * TAU,
      fr = foot * R.range(0.5, 1.6);
    const L = H * (i === 0 ? R.range(0.7, 1.05) : R.range(0.35, 0.8)) * G.rise * R.range(0.8, 1.2),
      kind = R() < 0.12 ? 0 : R() < 0.25 ? 2 : 1;
    add2(c, {
      stalk: 1,
      p: [c.p0[0] + Math.cos(f) * fr, -0.03, c.p0[2] + Math.sin(f) * fr],
      az: a,
      th: R.range(0.08, 0.4),
      L,
      droop: kind === 0 ? R.range(0.3, 0.8) : R.range(0.8, 1.7),
      kink: kind === 2 ? 0.6 : 0,
      kinkA: 1.3,
      tw: R.g() * 0.3,
      r: Math.max(0.0013 * sc * G.fat, G.px * 0.7),
      hl: clamp(L * R.range(0.25, 0.36), 0.03, 0.12) * (kind ? G.fat : 0.8),
      nod: kind ? R.range(0.5, 1.1) : R.range(0.2, 0.5),
      kind,
      n: R.int(9, 14),
      spread: R.range(0.3, 0.6),
      sl: R.range(0.2, 0.3),
      shed: R.range(0.05, 0.35),
      turn: R.range(2.2, 3.1),
      awn: R() < 0.6 ? R.range(0.6, 1.3) : 0,
      mark: 2 + 2 * (i % 7),
      tone: R.range(0.9, 1.15),
      ph: R(),
      seed: (R() * 1e9) | 0,
      frost: R() < 0.25 ? 0.5 : 0.05,
    });
  }
  for (let i = 0; i < G.blades; i++) {
    const c = hosts[(i * G.stride) % Math.min(hosts.length, G.stride > 1 ? 16 : 8)],
      a = az(i),
      f = R() * TAU,
      fr = foot * R.range(0.2, 1.3),
      kink = R() < 0.4;
    add2(c, {
      mark: 2 + 2 * ((i + 3) % 7),
      p: [c.p0[0] + Math.cos(f) * fr, -0.03, c.p0[2] + Math.sin(f) * fr],
      az: a,
      th: R.range(0.15, 0.6),
      L: H * R.range(0.3, 0.95) * G.rise,
      droop: kink ? 0.4 : R.range(0.8, 2.1),
      kink: kink ? R.range(0.5, 0.7) : 0,
      kinkA: R.range(0.9, 1.5),
      tw: R.g() * 0.4,
      hw: Math.max(R.range(0.0024, 0.0044) * sc * G.fat, G.px * 1.1),
      fold: R.range(0.5, 0.9),
      twist: (R() < 0.5 ? -1 : 1) * R.range(0.6, G.plane ? 1.8 : 2.6),
      roll: G.plane ? (R() < 0.5 ? -1 : 1) * R.range(0.7, 1.3) : R.g() * 0.9,
      tone: R.range(0.85, 1.15),
      ph: R(),
      frost: R() < 0.45 ? 0.8 : 0.15,
    });
  }
  return out;
}

function bakeFine(M, n0, A, sunEl) {
  const W = M.W,
    I = M.I;
  if (!n0) return;
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < n0; i++)
    for (let k = 0; k < 3; k++) {
      const v = W[i * 3 + k];
      if (v < lo[k]) lo[k] = v;
      if (v > hi[k]) hi[k] = v;
    }
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 0.05),
    vs = Math.max(0.006, ext / 40);
  const nx = Math.ceil((hi[0] - lo[0]) / vs) + 2,
    ny = Math.ceil((hi[1] - lo[1]) / vs) + 2,
    nz = Math.ceil((hi[2] - lo[2]) / vs) + 2,
    V = new Float32Array(nx * ny * nz);
  const idx = (x, y, z) => {
    const i = ((x - lo[0]) / vs) | 0,
      j = ((y - lo[1]) / vs) | 0,
      k = ((z - lo[2]) / vs) | 0;
    return x < lo[0] || y < lo[1] || z < lo[2] || i >= nx || j >= ny || k >= nz ? -1 : (j * nz + k) * nx + i;
  };
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const ux = W[b] - W[a],
      uy = W[b + 1] - W[a + 1],
      uz = W[b + 2] - W[a + 2],
      vx = W[c] - W[a],
      vy = W[c + 1] - W[a + 1],
      vz = W[c + 2] - W[a + 2];
    const ar = 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    const k = idx((W[a] + W[b] + W[c]) / 3, (W[a + 1] + W[b + 1] + W[c + 1]) / 3, (W[a + 2] + W[b + 2] + W[c + 2]) / 3);
    if (k >= 0) V[k] += ar / (vs * vs);
  }
  const ce = Math.cos(sunEl),
    se = Math.sin(sunEl),
    dirs = [];
  for (let a = 0; a < 4; a++) dirs.push([Math.cos((a * TAU) / 4) * ce, se, Math.sin((a * TAU) / 4) * ce]);
  dirs.push([0, 1, 0], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0, 0.7, 0.7], [0, 0.7, -0.7]);
  const cache = new Map(),
    reach = Math.min(16, Math.ceil(0.25 / vs) + 4);
  const get = (x, y, z) => {
    const k = idx(x, y, z);
    if (k < 0) return null;
    let r = cache.get(k);
    if (r) return r;
    r = new Float32Array(5);
    let sky = 0;
    for (let d = 0; d < 9; d++) {
      const D = dirs[d];
      let s = 0;
      const m = d < 4 ? reach : 6;
      for (let q = 1; q <= m; q++) {
        const j = idx(x + D[0] * vs * q, y + D[1] * vs * q, z + D[2] * vs * q);
        if (j < 0) break;
        s += V[j];
      }
      const v = Math.exp(-s * 0.9);
      if (d < 4) r[d] = v;
      else sky += v;
    }
    r[4] = sky / 5;
    cache.set(k, r);
    return r;
  };
  return { get, mean: [0, 0] };
}

function ribbonArea(S) {
  let a = 0;
  for (const s of S) {
    if (s.mat === M_SNOW) continue;
    const dx = s.b[0] - s.a[0],
      dy = s.b[1] - s.a[1],
      dz = s.b[2] - s.a[2];
    a += (s.ra + s.rb) * 0.5 * (Math.hypot(dx, dy) + Math.hypot(dz, dy)) * Math.min(1, s.op);
  }
  return a;
}

export const HWB = 8,
  hwBin = (k) => 0.00025 * Math.pow(2, k * 0.8);
function meshArea(M, i0, i1) {
  const W = M.W,
    I = M.I,
    U = M.u,
    bins = new Float32Array(HWB);
  let a = 0;
  const hw = (q) => {
    const h = (U[q * VW + 7] >>> 24) / 255;
    return h * h * 0.03;
  };
  for (let t = i0; t < i1; t += 3) {
    const i = I[t],
      j = I[t + 1],
      k = I[t + 2],
      w = U[i * VW + 3],
      kind = (w >> 24) & 15;
    if (kind === D_SNOW) continue;
    const ux = W[j * 3] - W[i * 3],
      uy = W[j * 3 + 1] - W[i * 3 + 1],
      uz = W[j * 3 + 2] - W[i * 3 + 2],
      vx = W[k * 3] - W[i * 3],
      vy = W[k * 3 + 1] - W[i * 3 + 1],
      vz = W[k * 3 + 2] - W[i * 3 + 2];
    let ar,
      h = hw(i);
    if ((w >>> 28) & 1) {
      const wx = W[k * 3] - W[j * 3],
        wy = W[k * 3 + 1] - W[j * 3 + 1],
        wz = W[k * 3 + 2] - W[j * 3 + 2];
      const l1 = ux * ux + uy * uy + uz * uz,
        l2 = vx * vx + vy * vy + vz * vz,
        l3 = wx * wx + wy * wy + wz * wz;
      const far = l1 <= l2 && l1 <= l3,
        ex = far ? vx : ux,
        ey = far ? vy : uy,
        ez = far ? vz : uz;
      h = 0.5 * (h + hw(far ? k : j));
      ar = (Math.min(l1, l2, l3) < 1e-14 ? 1 : 0.5) * 0.5 * (Math.hypot(ex, ey) + Math.hypot(ez, ey)) * h;
    } else {
      const pr = 0.25 * (Math.abs(ux * vy - uy * vx) + Math.abs(uz * vy - uy * vz));
      ar = kind === D_BLADE || kind === D_LEAF ? pr : pr * 0.5;
    }
    a += ar;
    bins[clamp(Math.round(Math.log2(Math.max(h, 1e-5) / 0.00025) / 0.8), 0, HWB - 1)] += ar;
  }
  if (a > 0) for (let k = 0; k < HWB; k++) bins[k] /= a;
  return { a, bins };
}

export function buildDense(lib, A, o = {}) {
  const S = readSegs(lib, A);
  if (!S.length || S.length > 65000) return null;
  const C = chainsOf(S);
  classify(C, A);
  for (const c of C) prepare(c);
  const woody = C.reduce((s, c) => s + (c.mat === M_WOOD ? c.area : 0), 0) > A.area * 0.5;
  const big = clamp(Math.sqrt(S.length / 500), 1, 2.6);
  const fp = o.foot || 0.001;
  const nBl = C.filter((c) => c.kind === 'blade').length,
    nW = C.filter((c) => c.kind === 'wood').length;
  const G = {
    plane: !!A.form,
    wide: o.wide ?? (A.under ? 0.95 : 1),
    stemK: o.stemK ?? 1.0,
    seedK: o.seedK ?? 1.0,
    budK: o.budK ?? 1.1,
    step: Math.max((A.top < 0.3 && A.fine ? 0.01 : 0.02) * big, fp * 10) * (o.stepK ?? 1),
    frost: o.frost ?? 0.3,
    snow: o.snow ?? 0.1,
    px: clamp(fp, 0.001, 0.006),
    e1: o.e1 || 0.002,
    e2: o.e2 || 0.004,
    tipFrost: o.tipFrost ?? 0.16,
    gapK: clamp(Math.sqrt(nW / 60), 1, 3),
    many: nW > 100,
    forkK: clamp(40 / Math.max(nW, 1), 0.15, 0.6),
    fill: (o.fill ?? 1) * (A.under ? 0.3 : A.form ? 0.5 : clamp(28 / Math.max(nBl, 1), 0.25, 1.3)),
  };
  const bold = !woody && (A.fine || A.under === 3) && fp < 0.004 && o.bold !== false && A.form !== 'slim';
  const low = A.group === 'mat';
  Object.assign(G, {
    bold,
    hwMin: bold ? 0.0016 : 0,
    hwMax: bold ? 0.0075 : 0.006,
    rise: A.under ? 1.35 : 1,
    fat: A.under ? 1.1 : 1,
    stride: A.under ? 3 : 1,
    stalks: !bold || A.form === 'bow' ? 0 : low ? 1 : A.form ? 1 : 2,
    blades: !bold ? 0 : low ? 2 : A.form ? 7 : A.under ? 9 : 5,
  });
  if (bold) {
    G.wide *= A.form ? 1.25 : 1.1;
    G.seedK *= 1.1;
    G.stemK *= 1.05;
    G.fill = A.form ? 0.7 : A.under ? 0.4 : G.fill;
  }
  const grown = grownFor(C, A, G);
  const E = [];
  for (const c of C) {
    let host = c.prev?.el || null;
    if (!host && c.par && c.par.el && c.p0[1] > 0.01) {
      const small = c.mat !== M_WOOD ? c.len < 0.12 || c.kind !== 'blade' : c.len < 0.05;
      if (small && c.par.el.area < A.area * 0.25) host = c.par.el;
    }
    if (host) {
      c.el = host;
      host.ch.push(c);
      host.area += c.area;
      continue;
    }
    c.el = { ch: [c], area: c.area, seed: hash2(c.s[0].i, A.id, 77), root: c.id, i0: c.s[0].i };
    E.push(c.el);
  }
  for (const e of E) {
    const c = e.ch[0];
    if (
      c.par?.el &&
      c.par.el !== e &&
      c.p0[1] > 0.01 &&
      c.mat !== M_WOOD &&
      c.len < 0.12 &&
      c.par.el.area < A.area * 0.25 &&
      !c.par.el.gone
    ) {
      let h = c.par.el;
      for (const q of e.ch) {
        q.el = h;
        h.ch.push(q);
      }
      h.area += e.area;
      e.gone = true;
    }
  }
  for (let i = E.length - 1; i >= 0; i--) if (E[i].gone) E.splice(i, 1);
  const tot = E.reduce((s, e) => s + e.area, 0) || 1;
  const map = new Uint32Array(S.length);
  {
    let acc = 0;
    for (const e of E) {
      e.rank = acc / tot;
      acc += e.area;
      e.last = 0;
      for (const c of e.ch)
        for (const q of c.s) {
          map[q.i] = (e.root | ((e.seed & 255) << 16) | (b8(e.rank) << 24)) >>> 0;
          e.last = Math.max(e.last, q.i);
        }
    }
  }
  const M = new Sink();
  M.S = S;
  const levels = [],
    ra0 = ribbonArea(S);
  const cap = o.cap || 40000;
  const build = (lv) => {
    const i0 = M.I.length,
      v0 = M.n,
      cut = [];
    let acc = 0,
      last = -1,
      hiSeg = 0;
    for (const e of E) {
      M.el = { rank: e.rank, seed: (e.seed & 255) / 255, frost: 0 };
      e.ch.forEach((c, ci) => {
        const R = rng(e.seed + ci * 101);
        const l = lv === 0 && (M.I.length - i0) / 3 > cap ? 1 : lv === 1 && (M.I.length - i0) / 3 > cap * 0.35 ? 2 : lv;
        const gr = grown.get(c);
        if (gr)
          for (const B of gr) {
            M.mark = B.mark;
            if (B.stalk) freeStalk(M, c, B, l, G);
            else freeBlade(M, c, B, l, G);
            M.mark = 0;
          }
        switch (c.kind) {
          case 'blade': {
            blade(M, c, R, l, G);
            if (c.p0[1] < 0.02 && c.len > 0.04) {
              const Q = rng(e.seed + ci * 101 + 7),
                nf = Math.floor(G.fill * Q.range(0.6, 1.4) + Q());
              for (let j = 0; j < nf; j++) {
                const an = Q() * TAU,
                  sp = c.len * Q.range(0.12, 0.35),
                  sd = (Q() * 1e9) | 0;
                const X2 = {
                  w: Q() < 0.5 ? Q.range(0.7, 1.2) : Q.range(1.5, 2.6),
                  len: Q.range(0.5, 1.0),
                  o: [Math.cos(an) * 0.012, 0, Math.sin(an) * 0.012],
                  fan: [Math.cos(an) * sp, 0, Math.sin(an) * sp],
                  sag: sp * Q.range(0.1, 0.6),
                };
                if (G.plane) X2.fan[2] *= 0.4;
                if (l === 2 && j > 0) continue;
                blade(M, c, rng(sd), l, G, X2);
              }
            }
            break;
          }
          case 'culm':
            culm(M, c, R, l, G);
            break;
          case 'rachis':
            thread(M, c, R, l, G, D_CULM);
            break;
          case 'thread':
            thread(M, c, R, l, G);
            break;
          case 'seed':
          case 'bud':
            seed(M, c, R, l, G);
            break;
          case 'head':
            head(M, c, R, l, G, false);
            break;
          case 'spray':
            head(M, c, R, l, G, true);
            break;
          case 'plume':
            plume(M, c, R, l, G);
            break;
          case 'leaf':
            leaf(M, c, R, l, G);
            break;
          case 'wood':
            wood(M, c, R, l, G);
            break;
          default:
            snowBit(M, c, R, l, G);
        }
      });
      acc += e.area;
      hiSeg = Math.max(hiSeg, e.last);
      const b = Math.floor((acc / tot) * 32);
      if (b !== last) {
        cut.push([acc / tot, M.I.length - i0, hiSeg + 1]);
        last = b;
      } else {
        const q = cut[cut.length - 1];
        q[0] = acc / tot;
        q[1] = M.I.length - i0;
        q[2] = hiSeg + 1;
      }
    }
    const ma = meshArea(M, i0, M.I.length);
    levels.push({
      first: i0,
      count: M.I.length - i0,
      tris: (M.I.length - i0) / 3,
      cut,
      v0,
      v1: M.n,
      bins: ma.bins,
      cover: clamp(Math.pow(ma.a / Math.max(ra0, 1e-9), 0.85), 0.5, 4),
    });
  };
  const from = o.from || 0;
  for (let l = 0; l < from; l++)
    levels.push({
      first: 0,
      count: 0,
      tris: 0,
      cut: [],
      v0: 0,
      v1: 0,
      bins: new Float32Array(HWB),
      cover: 1,
      ao: 1,
      tone: 1,
      sun: 1,
    });
  build(from);
  const n0 = M.n;
  const B = bakeFine(M, n0, A, o.sunEl ?? 0.1);
  for (let l = from + 1; l < 3; l++) build(l);
  let ms = 0,
    ma = 0,
    cnt = 0;
  const vals = new Array(M.n);
  for (let i = 0; i < M.n; i++) {
    const r = B.get(M.W[i * 3], M.W[i * 3 + 1], M.W[i * 3 + 2]);
    vals[i] = r;
    if (r && i < n0) {
      ms += (r[0] + r[1] + r[2] + r[3]) / 4;
      ma += r[4];
      cnt++;
    }
  }
  for (let i = 0; i < M.n; i++) {
    const r = vals[i];
    if (!r) continue;
    const w = i * VW;
    M.u[w + 6] = p8(r[0], r[1], r[2], r[3]);
    const ao = ((M.u[w + 5] >>> 24) / 255) * (0.45 + 0.55 * r[4]);
    M.u[w + 5] = ((M.u[w + 5] & 0xffffff) | (b8(ao) << 24)) >>> 0;
  }
  for (const L of levels) {
    let a = 0,
      t = 0,
      s = 0;
    const n = L.v1 - L.v0;
    if (!n) continue;
    for (let i = L.v0; i < L.v1; i++) {
      const w = M.u[i * VW + 5],
        q = M.u[i * VW + 6];
      a += (w >>> 24) / 255;
      t += ((w >> 16) & 255) / 127.5;
      s += ((q & 255) + ((q >> 8) & 255) + ((q >> 16) & 255) + (q >>> 24)) / 1020;
    }
    L.ao = Math.max(0.2, a / n);
    L.tone = Math.max(0.3, t / n);
    L.sun = s / n;
  }
  let mao = 0,
    mtn = 0,
    mhw = 0;
  for (let i = 0; i < n0; i++) {
    const h = (M.u[i * VW + 7] >>> 24) / 255;
    mhw += h * h * 0.03;
    mao += (M.u[i * VW + 5] >>> 24) / 255;
    mtn += ((M.u[i * VW + 5] >> 16) & 255) / 127.5;
  }
  const feat = clamp(A.levels[0].wid, 0.0015, 0.008);
  levels[0].error = 0;
  levels[1].error = feat * 0.75;
  levels[2].error = feat * 1.5;
  const kinds = {};
  for (const c of C) kinds[c.kind] = (kinds[c.kind] || 0) + 1;
  return {
    bold,
    from,
    meanHw: n0 ? mhw / n0 : 0.001,
    verts: M.f.slice(0, M.n * VW),
    index: Uint32Array.from(M.I),
    nv: M.n,
    levels,
    meanSun: cnt ? ms / cnt : 1,
    meanAo: n0 ? mao / n0 : 1,
    meanTone: n0 ? mtn / n0 : 1,
    map,
    elements: E.length,
    woody,
    kinds,
    handoff: feat * 2.6,
    W: o.keep ? Float32Array.from(M.W) : null,
    N: o.keep ? Float32Array.from(M.N) : null,
    segs: S.length,
  };
}
