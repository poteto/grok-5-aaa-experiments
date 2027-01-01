import { Store, Out, mm, inv, xp, norm, sub, cross, dot, clamp, I0 } from '../../core/mesh.js';
import * as core from '../../core/build.js';

const WIDE = ['s1', 's3', 's9'];

function owners(b, q, calls) {
  const own = new Int32Array(b.n).fill(-1);
  const raw = new Float32Array(b.n * 8);
  const outer = (id) => id >= 0 && /^(gen\.room|shop\.fixed|shop\.shaded|goods\.own|more\.quiet)$/.test(calls[id].fn);
  for (const p of q.places) {
    const sq = q.rec.info.get(p.src);
    if (!sq) continue;
    const n = Math.min(p.n1, b.n) - p.n0;
    for (let k = 0; k < n; k++) {
      const o = k < sq.own.length ? sq.own[k] : -1,
        i = p.n0 + k;
      if (o < 0 || outer(o)) continue;
      own[i] = o;
      for (let e = 0; e < 4; e++) {
        raw[i * 8 + e] = sq.C[k * 4 + e];
        raw[i * 8 + 4 + e] = sq.W[k * 4 + e];
      }
    }
  }
  for (let i = 0; i < b.n && i < q.own.length; i++)
    if (own[i] < 0 && q.own[i] >= 0 && !outer(q.own[i])) {
      own[i] = q.own[i];
      for (let e = 0; e < 4; e++) {
        raw[i * 8 + e] = q.C[i * 4 + e];
        raw[i * 8 + 4 + e] = q.W[i * 4 + e];
      }
    }
  const I = b.I;
  for (let pass = 0; pass < 16; pass++) {
    let left = 0,
      got = 0;
    for (let t = 0; t < b.m; t += 3) {
      const i = I[t],
        j = I[t + 1],
        k = I[t + 2];
      if (own[i] >= 0 && own[j] >= 0 && own[k] >= 0) continue;
      const s = own[i] >= 0 ? i : own[j] >= 0 ? j : own[k] >= 0 ? k : -1;
      if (s < 0) {
        left++;
        continue;
      }
      for (let e = 0; e < 3; e++) {
        const v = I[t + e];
        if (own[v] < 0) {
          own[v] = own[s];
          for (let c = 0; c < 8; c++) raw[v * 8 + c] = raw[s * 8 + c];
          got++;
        }
      }
    }
    if (!left || !got) break;
  }
  return { own, raw };
}

function view(c, W, H, pad = 1) {
  const f = norm(sub(c.at, c.p)),
    r = norm(cross(f, [0, 1, 0])),
    u = cross(r, f);
  return { id: c.id, p: c.p, f, r, u, t: c.tan, W, H, k: H / 2 / (c.tan * pad), near: Math.max(c.near || 10, 10) };
}

function sight(bufs, cams, extra) {
  const W = 480,
    H = 270;
  const seen = new Map();
  const pick = [];
  for (const id of WIDE) {
    const l = cams.filter((c) => c.id === id);
    if (l.length) {
      pick.push(l[0]);
      if (l.length > 2) pick.push(l[l.length - 1]);
    }
  }
  for (const c of pick) {
    const V = view(c, W, H, 1.08),
      Z = new Float32Array(W * H).fill(Infinity),
      ID = new Int32Array(W * H).fill(-1);
    const [fx, fy, fz] = V.f,
      [rx, ry, rz] = V.r,
      [ux, uy, uz] = V.u,
      [ox, oy, oz] = V.p,
      K = V.k;
    const draw = (b, own) => {
      const n = b.n,
        S = new Float32Array(n * 3),
        P = b.P;
      for (let i = 0; i < n * 3; i += 3) {
        const x = P[i] - ox,
          y = P[i + 1] - oy,
          z = P[i + 2] - oz,
          d = x * fx + y * fy + z * fz;
        S[i + 2] = d;
        if (d < V.near) continue;
        const s = K / d;
        S[i] = W / 2 + (x * rx + y * ry + z * rz) * s;
        S[i + 1] = H / 2 - (x * ux + y * uy + z * uz) * s;
      }
      const I = b.I;
      for (let t = 0; t < b.m; t += 3) {
        const a = I[t] * 3,
          bb = I[t + 1] * 3,
          cc = I[t + 2] * 3;
        const za = S[a + 2],
          zb = S[bb + 2],
          zc = S[cc + 2];
        if (za < V.near || zb < V.near || zc < V.near) continue;
        const ax = S[a],
          ay = S[a + 1],
          bx = S[bb],
          by = S[bb + 1],
          cx = S[cc],
          cy = S[cc + 1];
        let x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))),
          x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
        let y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))),
          y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
        if (x0 > x1 || y0 > y1) continue;
        const id = own ? own[I[t]] : -1;
        const ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        if ((x1 - x0 <= 2 && y1 - y0 <= 2) || Math.abs(ar) < 1.5) {
          const px = ((ax + bx + cx) / 3) | 0,
            py = ((ay + by + cy) / 3) | 0;
          if (px < 0 || py < 0 || px >= W || py >= H) continue;
          const o = py * W + px,
            z = (za + zb + zc) / 3 - 2;
          if (z < Z[o]) {
            Z[o] = z;
            ID[o] = id;
          }
          continue;
        }
        const inv_ = 1 / ar;
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const X = x + 0.5,
              Y = y + 0.5;
            const w1 = ((X - ax) * (cy - ay) - (Y - ay) * (cx - ax)) * inv_,
              w2 = ((bx - ax) * (Y - ay) - (by - ay) * (X - ax)) * inv_,
              w0 = 1 - w1 - w2;
            if (w0 < -0.02 || w1 < -0.02 || w2 < -0.02) continue;
            const z = 1 / (w0 / za + w1 / zb + w2 / zc),
              o = y * W + x;
            if (z < Z[o]) {
              Z[o] = z;
              ID[o] = id;
            }
          }
      }
    };
    for (const e of extra) draw(e, null);
    for (const B of bufs) draw(B.b, B.own);
    const here = new Map();
    for (let o = 0; o < W * H; o++) {
      const id = ID[o];
      if (id < 0) continue;
      let s = here.get(id);
      if (!s) here.set(id, (s = [0, Z[o]]));
      s[0]++;
      if (Z[o] < s[1]) s[1] = Z[o];
    }
    for (const [id, [cnt, z]] of here) {
      const px = (z * c.tan) / 540,
        area = cnt * 16;
      let s = seen.get(id);
      if (!s) seen.set(id, (s = { px, area, eye: c.p, shot: c.id, eyes: [c.p] }));
      else {
        if (px < s.px) {
          s.px = px;
          s.eye = c.p;
          s.shot = c.id;
        }
        if (area > s.area) s.area = area;
        s.eyes.push(c.p);
      }
    }
  }
  return seen;
}

const near3 = (c, r, g, b) => Math.hypot(c[0] - r, c[1] - g, c[2] - b) < 0.03;
const aged = (s) => s.id === 41 && (near3(s.c, 0.5, 0.47, 0.41) || near3(s.c, 0.4, 0.36, 0.3));

export class Pen extends Out {
  constructor(b) {
    super(b);
    this.F = null;
    this.lift = 1;
    this.cavK = 0.4;
    this.shadeK = 0.3;
    this.gain = 1;
    this.dk = new Float32Array(b.cap);
  }
  v(x, y, z, nx, ny, nz, u = 0, w = 0, e = 0, ao = 1, k = 1) {
    const b = this.b,
      s = this.s,
      M = this.M;
    if (b.n >= b.cap) b.grow();
    const i = b.n++,
      i3 = i * 3,
      i2 = i * 2,
      i4 = i * 4;
    const X = M[0] * x + M[1] * y + M[2] * z + M[3],
      Y = M[4] * x + M[5] * y + M[6] * z + M[7],
      Z = M[8] * x + M[9] * y + M[10] * z + M[11];
    b.P[i3] = X;
    b.P[i3 + 1] = Y;
    b.P[i3 + 2] = Z;
    const A = M[0] * nx + M[1] * ny + M[2] * nz,
      B = M[4] * nx + M[5] * ny + M[6] * nz,
      C = M[8] * nx + M[9] * ny + M[10] * nz,
      l = 1 / (Math.sqrt(A * A + B * B + C * C) || 1);
    const NA = A * l,
      NB = B * l,
      NC = C * l;
    b.N[i3] = NA;
    b.N[i3 + 1] = NB;
    b.N[i3 + 2] = NC;
    if (this.uvf) {
      const t = this.uvf(x, y, z);
      u = t[0];
      w = t[1];
    }
    if (s.id === 10 || this.raw) {
      b.U[i2] = u;
      b.U[i2 + 1] = w;
    } else {
      b.U[i2] = u + s.uo;
      b.U[i2 + 1] = w + s.vo;
    }
    b.V[i2] = s.id;
    b.V[i2 + 1] = s.seed;
    let o = s.occ;
    const F = s.field;
    if (F) o = F.at(X, Y, Z, NA, NB, NC);
    const cav = ao < 1 ? 1 - ao : 0;
    const held = aged(s);
    const kk = held ? 1 : k * this.gain * (1 - cav * this.shadeK);
    if (b.n > this.dk.length) {
      const d = new Float32Array(b.cap);
      d.set(this.dk);
      this.dk = d;
    }
    this.dk[i] = held ? -1 : cav * this.shadeK + cav * 0.3;
    b.C[i4] = s.c[0] * kk;
    b.C[i4 + 1] = s.c[1] * kk;
    b.C[i4 + 2] = s.c[2] * kk;
    b.C[i4 + 3] = Math.min(1, o * s.ao * (1 - cav * 0.8));
    if (s.W) {
      b.W[i4] = s.W[0];
      b.W[i4 + 1] = s.W[1];
      b.W[i4 + 2] = s.W[2];
      b.W[i4 + 3] = s.W[3];
    } else {
      b.W[i4] = Math.max(s.wear * e, (s.e0 || 0) * (1 - cav));
      b.W[i4 + 1] = s.cav + cav * this.cavK;
      b.W[i4 + 2] = s.pol;
      b.W[i4 + 3] = s.x;
    }
    return i;
  }
  clean(n) {
    if (n > this.dk.length) {
      const d = new Float32Array(this.b.cap);
      d.set(this.dk);
      this.dk = d;
    }
  }
  n(r, lo = 8, hi = 96, mult = 4) {
    const R = Math.max(r * this.sc, 0.1),
      e = Math.min(this.tol, R * 0.4);
    let n = Math.ceil(Math.PI / Math.acos(clamp(1 - e / R, -1, 0.99999)) / mult) * mult;
    return clamp(n, lo, hi);
  }
  get sc() {
    const m = this.M;
    return Math.sqrt(m[0] * m[0] + m[4] * m[4] + m[8] * m[8]);
  }
  L(a, b) {
    return this.fine ? a : b;
  }
  dev(d) {
    const w = d * this.sc;
    if (w > this.err) this.err = w;
  }
  loss(d) {
    const w = d * this.sc;
    if (w > this.stepErr) this.stepErr = w;
  }
}

class Field {
  constructor(S, n) {
    this.S = S;
    this.n = n;
    this.cache = new Map();
  }
  at(x, y, z, a, b, c) {
    const key = (((x / 24) | 0) + 512) * 1048576 + (((y / 24) | 0) + 512) * 1024 + (((z / 24) | 0) + 512);
    const dk =
      Math.abs(a) > Math.abs(b) && Math.abs(a) > Math.abs(c)
        ? a > 0
          ? 0
          : 1
        : Math.abs(b) > Math.abs(c)
          ? b > 0
            ? 2
            : 3
          : c > 0
            ? 4
            : 5;
    const kk = key * 6 + dk;
    let v = this.cache.get(kk);
    if (v !== undefined) return v;
    const S = this.S;
    let sum = 0,
      ws = 0;
    for (let i = 0; i < this.n * 7; i += 7) {
      const dx = S[i] - x,
        dy = S[i + 1] - y,
        dz = S[i + 2] - z,
        d = S[i + 3] * a + S[i + 4] * b + S[i + 5] * c;
      const w = (0.05 + Math.max(0, d)) / (dx * dx + dy * dy + dz * dz + 400);
      const w2 = w * w;
      sum += w2 * S[i + 6];
      ws += w2;
    }
    v = ws > 0 ? sum / ws : 1;
    this.cache.set(kk, v);
    return v;
  }
}

function balance(S, dk, m0, m1) {
  const { P, I, C } = S;
  let A = 0,
    D = 0;
  for (let t = m0; t < m1; t += 3) {
    const i = I[t],
      j = I[t + 1],
      k = I[t + 2],
      a = i * 3,
      b = j * 3,
      c = k * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      ar = Math.sqrt(x * x + y * y + z * z);
    A += ar;
    D += (ar * (Math.max(0, dk[i] || 0) + Math.max(0, dk[j] || 0) + Math.max(0, dk[k] || 0))) / 3;
  }
  const g = A > 0 ? 1 / (1 - Math.min(0.2, (D / A) * 1.0)) : 1;
  for (let t = m0; t < m1; t++) {
    const i = I[t];
    if (!(dk[i] >= 0)) continue;
    dk[i] = -1;
    if (g > 1.002) {
      C[i * 4] *= g;
      C[i * 4 + 1] *= g;
      C[i * 4 + 2] *= g;
    }
  }
}

function faceWear(c) {
  const [, , , sx, sy, sz, bev = 1, o = {}] = c.a,
    d = [sx, sy, sz].sort((a, b) => a - b),
    b = Math.min(bev, d[0] * 0.45);
  if (b <= 0) return 0;
  const band = o.band ?? Math.min(Math.max(b * 2.5, 0.8), 14),
    inn = d[1] / 2 - b;
  const banded = o.bands !== false && c.lod > 0.6 && inn > Math.min(band, inn * 0.8) * 1.3;
  return (c.st.wear || 0) * (banded ? 0.7 * Math.min(0.6, band / Math.max(inn, 1)) : 0.7);
}

const FIXED = new Set([23, 45, 48, 50, 27, 24, 25, 26]);

export function build(fam, ctx) {
  const t0 = performance.now();
  const { rec, K } = ctx,
    calls = rec.calls,
    H = fam.handlers;
  const report = { name: fam.name, used: {}, errs: {}, pieces: 0, base: 0, dense: 0, mid: 0, skipped: 0 };
  const bufs = [],
    extra = [];
  for (const [key, b] of K.bufs) {
    if (!b.m) continue;
    if (fam.groups.test(key)) {
      const q = rec.info.get(b);
      if (!q) continue;
      q.rec = rec;
      const { own, raw } = owners(b, q, calls);
      delete q.rec;
      bufs.push({ key, b, own, raw });
    } else if (/^bench\|bench$/.test(key)) extra.push(b);
  }
  if (ctx.pack) rec.prune([]);
  const seen = sight(bufs, ctx.cams, extra);
  const tSight = performance.now() - t0;
  const routed = new Map(),
    absorbed = new Map();
  if (fam.route)
    for (const c of calls) {
      const R = fam.route[c.fn];
      if (!R || !c.kids) continue;
      R(c, (ch, f, also = []) => {
        routed.set(ch.id, f);
        for (const a of also) absorbed.set(a.id, ch.id);
      });
    }
  const handlerOf = (c) => routed.get(c.id) || H[c.fn];
  const groups = [];
  for (const B of bufs) {
    const { b, own } = B;
    const leaf = new Map();
    for (let t = 0; t < b.m; t += 3) {
      const i = b.I[t];
      if (i === b.I[t + 1]) continue;
      const o = own[i];
      let l = leaf.get(o);
      if (!l) leaf.set(o, (l = []));
      l.push(t);
    }
    B.leaf = leaf;
    B.rest = leaf.get(-1) || [];
    B.groups = [];
    B.surf = new Map();
    const topMemo = new Map();
    const top = (id) => {
      let r = topMemo.get(id);
      if (r !== undefined) return r;
      r = -1;
      for (let c = calls[id]; c; c = c.up) {
        if (absorbed.has(c.id)) r = absorbed.get(c.id);
        else if (handlerOf(c)) r = c.id;
      }
      topMemo.set(id, r);
      return r;
    };
    const G = new Map();
    for (const [o, l] of leaf) {
      if (o < 0) continue;
      const g = top(o);
      if (g < 0) {
        for (const t of l) B.rest.push(t);
        continue;
      }
      let e = G.get(g);
      if (!e)
        G.set(
          g,
          (e = {
            c: calls[g],
            B,
            leaves: [],
            tris: 0,
            box: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9],
            px: Infinity,
            area: 0,
            eyes: [],
          }),
        );
      e.leaves.push(o);
      e.tris += l.length;
      const bx = e.box,
        P = b.P,
        st = Math.max(1, (l.length / 200) | 0);
      for (let j = 0; j < l.length; j += st)
        for (let k = 0; k < 3; k++) {
          const i = b.I[l[j] + k] * 3;
          for (let a = 0; a < 3; a++) {
            const v = P[i + a];
            if (v < bx[a]) bx[a] = v;
            if (v > bx[a + 3]) bx[a + 3] = v;
          }
        }
      const s = seen.get(o);
      if (s) {
        e.area += s.area;
        if (s.px < e.px) {
          e.px = s.px;
          e.eye = s.eye;
          e.shot = s.shot;
        }
        for (const y of s.eyes) if (!e.eyes.includes(y)) e.eyes.push(y);
      }
    }
    for (const e of G.values()) {
      const bx = e.box;
      e.center = [(bx[0] + bx[3]) / 2, (bx[1] + bx[4]) / 2, (bx[2] + bx[5]) / 2];
      e.size = Math.hypot(bx[3] - bx[0], bx[4] - bx[1], bx[5] - bx[2]);
      e.key = B.key;
      e.routed = routed.has(e.c.id);
      e.w = e.px < Infinity ? fam.weight(e) : 0;
      if (e.w > 0) groups.push(e);
      else {
        report.skipped++;
        for (const o of e.leaves) for (const t of leaf.get(o)) B.rest.push(t);
      }
    }
  }
  groups.sort((a, b) => b.w - a.w);
  const extraOf = new Map();
  for (const [a, g] of absorbed) (extraOf.get(g) || extraOf.set(g, []).get(g)).push(calls[a]);
  const trisOf = (B, c, acc = []) => {
    const l = B.leaf.get(c.id);
    if (l) for (const t of l) acc.push(t);
    if (c.kids) for (const k of c.kids) trisOf(B, k, acc);
    const x = extraOf.get(c.id);
    if (x && c.kids !== undefined) for (const k of x) trisOf(B, k, acc);
    return acc;
  };
  const firstLeaf = (B, c) => {
    if (B.leaf.has(c.id)) return c;
    if (c.kids)
      for (const k of c.kids) {
        const r = firstLeaf(B, k);
        if (r) return r;
      }
    return null;
  };
  const surf = (B, c) => {
    const lf = firstLeaf(B, c);
    if (!lf) return null;
    let s = B.surf.get(lf.id);
    if (s) return s;
    const { b, raw } = B,
      l = B.leaf.get(lf.id),
      st = lf.fn.startsWith('K.') ? lf.st : lf.st1 || lf.st;
    const vs = new Set();
    for (const t of l) {
      vs.add(b.I[t]);
      vs.add(b.I[t + 1]);
      vs.add(b.I[t + 2]);
    }
    const V = [...vs],
      i0 = V[0];
    let col = [0, 0, 0],
      occ = 0,
      lo = 9,
      hi = 0,
      ao0 = 0,
      e0 = 0;
    const S = new Float32Array(Math.min(V.length, 64) * 7),
      step = Math.max(1, V.length / 64);
    let n = 0;
    for (let j = 0; j < V.length && n < 64; j += step) {
      const i = V[j | 0],
        r0 = raw[i * 8 + 3],
        r = r0 > 1e-4 ? b.C[i * 4 + 3] / r0 : 1;
      for (let e = 0; e < 3; e++) {
        col[e] += b.C[i * 4 + e];
        S[n * 7 + e] = b.P[i * 3 + e];
        S[n * 7 + 3 + e] = b.N[i * 3 + e];
      }
      S[n * 7 + 6] = r;
      occ += r;
      e0 += raw[i * 8 + 4];
      ao0 += r0;
      lo = Math.min(lo, r);
      hi = Math.max(hi, r);
      n++;
    }
    col = col.map((v) => v / n);
    occ /= n;
    ao0 /= n;
    e0 /= n;
    const id = b.V[i0 * 2];
    s = {
      id,
      seed: b.V[i0 * 2 + 1],
      c: col,
      ao: st.ao ?? 1,
      occ,
      wear: st.wear ?? 0.5,
      cav: st.cav ?? 0,
      pol: b.W[i0 * 4 + 2],
      x: b.W[i0 * 4 + 3],
      uo: st.uo || 0,
      vo: st.vo || 0,
      ground: null,
      gr: 0,
      src: i0,
      rawAo: ao0,
      e0: lf.fn === 'K.grid' ? e0 * 0.8 : lf.fn === 'K.box' ? faceWear(lf) : 0,
      field: hi - lo > 0.04 ? new Field(S, n) : null,
      W: FIXED.has(id) ? Array.from(b.W.subarray(i0 * 4, i0 * 4 + 4)) : null,
      leaf: lf,
    };
    if (st.ground != null) s.ao = Math.max(s.ao, 0);
    B.surf.set(lf.id, s);
    return s;
  };
  for (const B of bufs) {
    B.S = new Store(1 << 14);
    B.pieces = [];
  }
  let spent = 0;
  const budget = fam.budget || 1.6e6;
  for (const G of groups) {
    const B = G.B,
      S = B.S,
      b = B.b;
    const drop = () => {
      for (const o of G.leaves) for (const t of B.leaf.get(o)) B.rest.push(t);
    };
    if (spent > budget) {
      report.skipped++;
      drop();
      continue;
    }
    const O = new Pen(S);
    O.ctx = ctx;
    O.piece = G;
    O.key = B.key;
    O.src = b;
    O.rawSrc = B.raw;
    O.fam = fam;
    O.q = clamp(1.6 / G.px, 0.45, 1.5) * (G.boost || 1);
    O.trisOf = (c) => trisOf(B, c);
    O.has = (c) => !!c && !!firstLeaf(B, c);
    O.surf = (c) => surf(B, c);
    O.use = (c, over) => {
      const s = surf(B, c);
      if (s) O.s = over ? { ...s, ...over } : s;
      return s;
    };
    O.keep = (c) => {
      const l = trisOf(B, c);
      if (!l.length) return;
      const map = new Map();
      for (const t of l) {
        const tri = [0, 0, 0];
        for (let e = 0; e < 3; e++) {
          const i = b.I[t + e];
          let j = map.get(i);
          if (j === undefined) {
            map.set(i, (j = S.copy(b, i, i + 1)));
            O.clean(S.n);
            O.dk[j] = -1;
          }
          tri[e] = j;
        }
        S.tri(tri[0], tri[1], tri[2]);
      }
      O.clean(S.n);
    };
    O.keepOwn = (c) => {
      const x = extraOf.get(c.id);
      if (x) for (const k of x) O.keep(k);
      const l = B.leaf.get(c.id);
      if (!l) return;
      const map = new Map();
      for (const t of l) {
        const tri = [0, 0, 0];
        for (let e = 0; e < 3; e++) {
          const i = b.I[t + e];
          let j = map.get(i);
          if (j === undefined) {
            map.set(i, (j = S.copy(b, i, i + 1)));
            O.clean(S.n);
            O.dk[j] = -1;
          }
          tri[e] = j;
        }
        S.tri(tri[0], tri[1], tri[2]);
      }
      O.clean(S.n);
    };
    O.in = (c, f) => {
      const M0 = O.M,
        s0 = O.s;
      O.M = c.M;
      O.use(c);
      try {
        return f();
      } finally {
        O.M = M0;
        O.s = s0;
      }
    };
    O.rel = (c, from = O.c) => mm(inv(from.M), c.M);
    O.orig = (c) => {
      const l = trisOf(B, c),
        Mi = inv(c.M),
        idx = new Map(),
        r = { P: [], N: [], U: [], C: [], W: [], R: [], I: [] };
      for (const t of l)
        for (let e = 0; e < 3; e++) {
          const i = b.I[t + e];
          let j = idx.get(i);
          if (j === undefined) {
            idx.set(i, (j = r.P.length));
            r.P.push(xp(Mi, b.P[i * 3], b.P[i * 3 + 1], b.P[i * 3 + 2]));
            const x = b.N[i * 3],
              y = b.N[i * 3 + 1],
              z = b.N[i * 3 + 2];
            r.N.push([
              Mi[0] * x + Mi[1] * y + Mi[2] * z,
              Mi[4] * x + Mi[5] * y + Mi[6] * z,
              Mi[8] * x + Mi[9] * y + Mi[10] * z,
            ]);
            r.U.push([b.U[i * 2], b.U[i * 2 + 1]]);
            r.C.push(Array.from(b.C.subarray(i * 4, i * 4 + 4)));
            r.W.push(Array.from(b.W.subarray(i * 4, i * 4 + 4)));
            r.R.push(Array.from(B.raw.subarray(i * 8, i * 8 + 8)));
          }
          r.I.push(j);
        }
      return r;
    };
    let any = false;
    const walk = (c) => {
      if (!firstLeaf(B, c)) return;
      const f = handlerOf(c);
      if (f) {
        const keep = [O.M, O.s, O.c, O.err, O.stepErr, O.gain, O.cavK, O.shadeK];
        const n0 = S.n,
          m0 = S.m;
        O.M = c.M;
        O.c = c;
        O.s = surf(B, c);
        O.gain = keep[5];
        O.uvf = null;
        O.raw = false;
        O.err = 0;
        O.stepErr = 0;
        let r;
        try {
          r = f(O, c, ...c.a);
        } catch (e) {
          report.errs[c.fn] = String((e && e.stack) || e).slice(0, 300);
          r = false;
        }
        const ok = r !== false && S.m > m0;
        let e0 = keep[3],
          e1 = keep[4];
        if (ok) {
          any = true;
          if (S.n > n0) balance(S, O.dk, m0, S.m);
          if (!(O.err > 0)) O.err = 3;
          if (O.level === 0) {
            const nm = O.tag || (routed.has(c.id) ? c.up.fn + '>' + c.fn : c.fn);
            report.used[nm] = (report.used[nm] || 0) + (S.m - m0) / 3;
          }
          e0 = Math.max(e0, O.err);
          e1 = Math.max(e1, O.stepErr || Math.min(O.err * 0.4, G.px * 0.5));
        } else {
          S.n = n0;
          S.m = m0;
        }
        O.tag = null;
        [O.M, O.s, O.c, , , O.gain, O.cavK, O.shadeK] = keep;
        O.err = e0;
        O.stepErr = e1;
        O.uvf = null;
        O.raw = false;
        if (ok) return;
      }
      inner(c);
    };
    const inner = (c) => {
      O.keepOwn(c);
      if (c.kids) for (const k of c.kids) walk(k);
    };
    O.kids = (c = O.c) => {
      const t = O.tag;
      inner(c);
      O.tag = t;
    };
    O.walk = walk;
    const tol = fam.tol(G);
    const levels = [],
      errs = [],
      n0p = S.n,
      m0p = S.m;
    for (let l = 0; l < 2; l++) {
      O.level = l;
      O.fine = l === 0;
      O.tol = tol[l];
      O.err = 0;
      O.stepErr = 0;
      const m0 = S.m;
      walk(G.c);
      levels.push([m0, S.m - m0]);
      errs.push(fam.errs ? fam.errs(G, l, O.err, O.stepErr) : l ? O.err : O.stepErr);
      if (!any) break;
    }
    if (!any) {
      S.n = n0p;
      S.m = m0p;
      drop();
      continue;
    }
    const bx = G.box.slice();
    for (let v = n0p; v < S.n; v++)
      for (let a = 0; a < 3; a++) {
        const x = S.P[v * 3 + a];
        if (x < bx[a]) bx[a] = x;
        if (x > bx[a + 3]) bx[a + 3] = x;
      }
    spent += levels[0][1] / 3;
    report.pieces++;
    report.base += G.tris;
    report.dense += levels[0][1] / 3;
    report.mid += levels[1][1] / 3;
    B.pieces.push({ levels, errs, box: bx, c: G.center, tris: G.leaves.flatMap((o) => B.leaf.get(o)) });
  }
  let nodes = null;
  const live = bufs.filter((B) => B.pieces.length);
  if (ctx.pack)
    for (const B of bufs) {
      B.own = B.raw = B.leaf = B.groups = B.surf = null;
      if (!B.pieces.length) B.S.free();
    }
  for (const B of live) B.cl = group(fam, B.pieces);
  try {
    nodes = through(fam, ctx, live);
  } catch (e) {
    report.errs.layout = String((e && e.message) || e);
    nodes = null;
  }
  if (!nodes) nodes = live.map((B) => cluster(fam, B));
  else if (ctx.pack) for (const B of live) B.S.free();
  report.sightMs = Math.round(tSight);
  if (ctx.opts && ctx.opts.test) globalThis.__ms = Math.round(performance.now() - t0);
  if (ctx.opts && ctx.opts.test) globalThis.__room = { groups, report, seen, bufs, calls };
  return { nodes, report };
}

function group(fam, pieces) {
  const C = { tris: 8000, size: 500, ...(fam.cluster || {}) };
  const cl = [];
  const boxOf = (l) => {
    const r = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (const p of l)
      for (let a = 0; a < 3; a++) {
        r[a] = Math.min(r[a], p.box[a]);
        r[a + 3] = Math.max(r[a + 3], p.box[a + 3]);
      }
    return r;
  };
  const split = (l) => {
    const bx = boxOf(l),
      n = l.reduce((s, p) => s + p.levels[0][1] / 3, 0),
      size = Math.hypot(bx[3] - bx[0], bx[4] - bx[1], bx[5] - bx[2]);
    if (l.length === 1 || (n <= C.tris && (size <= C.size || n < 1500))) {
      cl.push({ l, bx });
      return;
    }
    const ext = [0, 1, 2].map((a) => {
      let lo = 1e9,
        hi = -1e9;
      for (const p of l) {
        lo = Math.min(lo, p.c[a]);
        hi = Math.max(hi, p.c[a]);
      }
      return hi - lo;
    });
    const a = ext.indexOf(Math.max(...ext));
    l.sort((p, q) => p.c[a] - q.c[a]);
    let acc = 0,
      k = 0;
    while (k < l.length - 1 && acc + l[k].levels[0][1] / 3 < n / 2) acc += l[k++].levels[0][1] / 3;
    k = clamp(k, 1, l.length - 1);
    split(l.slice(0, k));
    split(l.slice(k));
  };
  split(pieces.slice());
  return cl;
}

function through(fam, ctx, live) {
  if (typeof core.buildFamily !== 'function' || !live.length) return null;
  const calls = [],
    info = new Map(),
    bufs = new Map();
  const st = {
    id: 0,
    c: [1, 1, 1],
    seed: 0,
    ao: 1,
    wear: 0,
    cav: 0,
    pol: 0,
    x: 0,
    batch: 'solid',
    uo: 0,
    vo: 0,
    ground: null,
    gr: 0,
  };
  for (const B of live) {
    const b = B.b,
      own = new Int32Array(b.n).fill(-1);
    for (const { l } of B.cl) {
      const id = calls.length;
      calls.push({
        id,
        fn: 'room.cluster',
        a: [B.S, l],
        M: I0,
        st,
        st1: st,
        lod: 1,
        group: B.key.split('|')[0],
        up: null,
        kids: null,
      });
      for (const p of l) for (const t of p.tris) for (let e = 0; e < 3; e++) own[b.I[t + e]] = id;
    }
    info.set(b, { own, C: b.C, W: b.W, P: b.P, places: [], n0: 0 });
    bufs.set(B.key, b);
  }
  const emit = (O, c, S, l) => {
    const D = O.b,
      lv = Math.min(O.level, 1);
    let err = 0,
      loss = 0;
    for (const p of l) {
      const [m0, n] = p.levels[lv];
      if (!n) continue;
      let lo = Infinity,
        hi = -1;
      for (let t = m0; t < m0 + n; t++) {
        const i = S.I[t];
        if (i < lo) lo = i;
        if (i > hi) hi = i;
      }
      const o = D.copy(S, lo, hi + 1) - lo;
      for (let t = m0; t < m0 + n; t += 3) D.tri(S.I[t] + o, S.I[t + 1] + o, S.I[t + 2] + o);
      loss = Math.max(loss, p.errs[0]);
      err = Math.max(err, p.errs[1]);
    }
    O.dev(Math.max(err, loss * 1.25));
    O.loss(Math.max(loss, 1e-3));
  };
  const r = core.buildFamily(
    {
      name: fam.name,
      groups: fam.groups,
      handlers: { 'room.cluster': emit },
      tol: [0.2, 0.8],
      cluster: { tris: 1, size: 1, split: true },
      budget: 1e9,
    },
    { ...ctx.rec, calls, info, of: (b) => info.get(b) },
    { ...ctx.K, bufs },
    ctx.F,
    ctx,
  );
  if (
    !r ||
    !r.nodes ||
    r.nodes.length !== live.length ||
    (r.report && r.report.errs && Object.keys(r.report.errs).length)
  )
    return null;
  if (r.report && r.report.pieces !== undefined && r.report.pieces < calls.length * 0.98) return null;
  return r.nodes;
}

function cluster(fam, B) {
  const { S, b, pieces, cl } = B;
  const L = 2,
    stride = 4 + L * 3 + 2,
    tab = new Float32Array(cl.length * stride);
  let nd = 0,
    nb = B.rest.length * 3;
  for (const p of pieces) {
    nd += p.levels[0][1] + p.levels[1][1];
    nb += p.tris.length * 3;
  }
  const dense = new Uint32Array(nd),
    base = new Uint32Array(nb);
  let di = 0,
    bi = 0;
  B.rest.sort((x, y) => x - y);
  for (const t of B.rest) {
    base[bi++] = b.I[t];
    base[bi++] = b.I[t + 1];
    base[bi++] = b.I[t + 2];
  }
  const restN = bi;
  cl.forEach(({ l, bx }, i) => {
    const o = i * stride;
    tab[o] = (bx[0] + bx[3]) / 2;
    tab[o + 1] = (bx[1] + bx[4]) / 2;
    tab[o + 2] = (bx[2] + bx[5]) / 2;
    tab[o + 3] = Math.hypot(bx[3] - bx[0], bx[4] - bx[1], bx[5] - bx[2]) / 2;
    let prev = 0;
    for (let k = 0; k < L; k++) {
      const f = di;
      let e = 0;
      for (const p of l) {
        const [m0, n] = p.levels[k];
        dense.set(S.I.subarray(m0, m0 + n), di);
        di += n;
        e = Math.max(e, p.errs[k]);
      }
      e = Math.max(e, prev * 1.25);
      prev = e;
      tab[o + 4 + k * 3] = f;
      tab[o + 5 + k * 3] = di - f;
      tab[o + 6 + k * 3] = e;
    }
    const f = bi;
    for (const p of l)
      for (const t of p.tris) {
        base[bi++] = b.I[t];
        base[bi++] = b.I[t + 1];
        base[bi++] = b.I[t + 2];
      }
    tab[o + 4 + L * 3] = f;
    tab[o + 5 + L * 3] = bi - f;
  });
  return {
    key: B.key,
    node: 'fgset.' + B.key.replace('|', '.'),
    fam: fam.name,
    levels: L,
    stride,
    count: cl.length,
    tab,
    restN,
    dense,
    base,
    mesh: S.view(),
    verts: b.n,
    count0: b.m,
    sig: [b.P[0], b.P[1], b.P[b.n * 3 - 1]],
  };
}
