import { Mesh, makeRng } from '../../../gen/kit.js';
import * as C from './clayA-plan.js';
const { U, GAP, KIND, clamp, mix, ss, BASE } = C;
const Y = (mm) => BASE + mm / 1000;
export const TAG = 50;

function find(g) {
  const { position: P, normal: N, color: K, index: I } = g,
    nv = P.length / 3,
    out = [];
  const ring = (v) =>
    P[v * 3 + 2] > C.FL.z1 + 0.01 || P[v * 3 + 1] > 0.04
      ? -1
      : Math.abs(N[v * 3 + 1] - 0.2) < 0.01 && Math.abs(K[v * 4 + 3] - 0.6) < 0.01
        ? 0
        : Math.abs(N[v * 3 + 1] - 0.954) < 0.01 && Math.abs(K[v * 4 + 3] - 0.92) < 0.01
          ? 1
          : N[v * 3 + 1] > 0.999 && K[v * 4 + 3] > 0.999
            ? 2
            : -1;
  const R = new Int8Array(nv);
  for (let v = 0; v < nv; v++) R[v] = ring(v);
  const par = new Int32Array(nv);
  for (let v = 0; v < nv; v++) par[v] = v;
  const f = (i) => {
    while (par[i] !== i) i = par[i] = par[par[i]];
    return i;
  };
  for (let t = 0; t < I.length; t += 3) {
    if (R[I[t]] < 0) continue;
    const a = f(I[t]);
    par[f(I[t + 1])] = a;
    par[f(I[t + 2])] = a;
  }
  const G = new Map();
  for (let v = 0; v < nv; v++)
    if (R[v] >= 0) {
      const r = f(v);
      let q = G.get(r);
      if (!q) G.set(r, (q = [[], [], []]));
      q[R[v]].push(v);
    }
  for (const q of G.values()) {
    const n = q[0].length;
    if (n < 3 || q[1].length !== n || q[2].length !== n) continue;
    let cx = 0,
      cz = 0;
    for (const v of q[0]) {
      cx += P[v * 3] / n;
      cz += P[v * 3 + 2] / n;
    }
    const an = (v) => Math.atan2(P[v * 3 + 2] - cz, P[v * 3] - cx);
    for (const l of q) l.sort((a, b) => an(a) - an(b));
    out.push({ vs: [...q[0], ...q[1], ...q[2]], n });
  }
  return out;
}

const FC = 0.2,
  FX = Math.ceil((C.FL.x1 - C.FL.x0) / FC),
  FZ = Math.ceil((C.FL.z1 - C.FL.z0) / FC);
export function footing(parts) {
  const G = new Uint8Array(FX * FZ);
  for (const p of parts) {
    const P = p.geometry?.position;
    if (!P || p.instances || p.mat === 'pave' || p.mat === 'leaf' || !/prop/.test(p.name || '')) continue;
    for (let i = 0; i < P.length; i += 3) {
      const y = P[i + 1];
      if (y > 0.06 || y < -0.05) continue;
      const a = Math.floor((P[i] - C.FL.x0) / FC),
        b = Math.floor((P[i + 2] - C.FL.z0) / FC);
      if (a >= 0 && b >= 0 && a < FX && b < FZ) G[b * FX + a] = 1;
    }
  }
  return (x, z) => {
    const a = Math.floor((x - C.FL.x0) / FC),
      b = Math.floor((z - C.FL.z0) / FC);
    let k = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const u = a + i,
          v = b + j;
        if (u >= 0 && v >= 0 && u < FX && v < FZ && G[v * FX + u]) k = Math.max(k, i || j ? 0.5 : 1);
      }
    return k;
  };
}

export function rebuild(g, held = () => 0) {
  const list = find(g);
  if (!list.length) return null;
  const { position: P0, normal: N0, color: K0, extra: E0, wind: W0, uv: U0, index: I0 } = g,
    nv = P0.length / 3;
  const T = C.pavers(),
    drop = new Uint8Array(nv),
    m = new Mesh(60000);
  const tri = (a, b, c) => {
    const d = m.d,
      A = a * 20,
      B = b * 20,
      Cc = c * 20;
    const ux = d[B] - d[A],
      uy = d[B + 1] - d[A + 1],
      uz = d[B + 2] - d[A + 2],
      vx = d[Cc] - d[A],
      vy = d[Cc + 1] - d[A + 1],
      vz = d[Cc + 2] - d[A + 2];
    const s =
      (uy * vz - uz * vy) * (d[A + 3] + d[B + 3] + d[Cc + 3]) +
      (uz * vx - ux * vz) * (d[A + 4] + d[B + 4] + d[Cc + 4]) +
      (ux * vy - uy * vx) * (d[A + 5] + d[B + 5] + d[Cc + 5]);
    if (s < 0) m.tri(a, c, b);
    else m.tri(a, b, c);
  };
  const quad = (a, b, c, d) => {
    tri(a, b, c);
    tri(a, c, d);
  };
  let built = 0;
  const done = new Set();
  for (const { vs, n } of list) {
    let cx = 0,
      cz = 0,
      area = 0;
    for (let k = 0; k < n; k++) {
      const a = vs[k] * 3,
        b = vs[(k + 1) % n] * 3;
      cx += P0[a] / n;
      cz += P0[a + 2] / n;
      area += P0[a] * P0[b + 2] - P0[b] * P0[a + 2];
    }
    const [ci, cj] = C.cellAt(cx, cz);
    let P = T.get(C.key(ci, cj));
    if (!P) continue;
    const hk = held(cx, cz);
    if (hk > 0)
      P = { ...P, h: mix(P.h, -1, hk), ta: P.ta * (1 - hk), tb: P.tb * (1 - hk), kind: hk > 0.5 ? 0 : P.kind };
    for (let k = 0; k < 3 * n; k++) drop[vs[k]] = 1;
    const t = vs[2 * n];
    let col = [K0[t * 4], K0[t * 4 + 1], K0[t * 4 + 2]];
    const ex = [E0[t * 4], E0[t * 4 + 1], E0[t * 4 + 2], E0[t * 4 + 3]];
    let tint = [1, 1, 1];
    if (P.kind === KIND.fresh)
      tint = [mix(col[0], 0.175, 0.6) / col[0], mix(col[1], 0.1, 0.6) / col[1], mix(col[2], 0.072, 0.6) / col[2]];
    if (P.kind === KIND.old) tint = [0.82, 0.8, 0.8];
    col = col.map((v, c) => v * tint[c]);
    const wear = Math.max(ex[0] * 0.9, 0.15 + 0.6 * P.wear),
      moss = ex[1] * 0.85;
    const full = n === 4 && Math.abs(area / 2) > 0.97 * (2 * U - 2 * GAP) * (U - 2 * GAP) && !done.has(P);
    done.add(P);
    const hurt = full && (P.kind === KIND.chip || P.kind === KIND.spall || P.kind === KIND.crack);
    const set = (k, ao, cur, cav, w, ms) => {
      m.col[0] = col[0] * k;
      m.col[1] = col[1] * k;
      m.col[2] = col[2] * k;
      m.ao = ao;
      m.wind[1] = cur;
      m.wind[3] = cav;
      m.ex[0] = w;
      m.ex[1] = ms;
      m.ex[2] = ex[2];
      m.ex[3] = ex[3];
    };
    const hj = (k) => C.hash(ci + 700, cj + 700, 1300 + k) - 0.5;
    if (!hurt) {
      const b0 = m.n,
        loose = full ? 1 - hk : 0,
        sx = hj(1) * 0.004 * loose,
        sz = hj(2) * 0.004 * loose,
        tw = hj(3) * 0.03 * loose;
      for (let k = 0; k < 3 * n; k++) {
        const q = vs[k],
          x = P0[q * 3],
          z = P0[q * 3 + 2];
        const [gi, gj] = C.toG(x, z);
        let a = (gi - ci) * U,
          b = (gj - cj) * U;
        if (P.dir) [a, b] = [b, a];
        const r = (k / n) | 0,
          y = Y(C.faceAt(P, a, b)) - (r === 0 ? 0.03 : r === 1 ? 0.006 : 0);
        for (let c = 0; c < 3; c++) m.col[c] = K0[q * 4 + c] * tint[c];
        m.ao = K0[q * 4 + 3];
        for (let c = 0; c < 4; c++) {
          m.wind[c] = W0[q * 4 + c];
          m.ex[c] = E0[q * 4 + c];
        }
        m.ex[1] *= 0.9;
        if (r === 2) m.ex[0] = wear;
        const ux = x - cx,
          uz = z - cz;
        m.v(x + sx - uz * tw, y, z + sz + ux * tw, N0[q * 3], N0[q * 3 + 1], N0[q * 3 + 2], TAG, 0);
      }
      for (let r = 0; r < 2; r++)
        for (let k = 0; k < n; k++) {
          const a = b0 + r * n,
            j = (k + 1) % n;
          quad(a + k, a + j, a + n + j, a + n + k);
        }
      for (let k = 1; k < n - 1; k++) tri(b0 + 2 * n, b0 + 2 * n + k, b0 + 2 * n + k + 1);
      continue;
    }
    built++;
    const bev = 0.006,
      dropB = 6;
    const na = P.kind === KIND.crack ? 4 : 8,
      nb = 4;
    const o = C.local(P, 0, 0),
      ea = C.local(P, 1, 0),
      eb = C.local(P, 0, 1),
      AX = ea[0] - o[0],
      AZ = ea[1] - o[1],
      BX = eb[0] - o[0],
      BZ = eb[1] - o[1];
    const W = (a, b) => [o[0] + AX * a + BX * b, o[1] + AZ * a + BZ * b];
    const piece = (lo, hi, lift, tilt) => {
      const rows = [-1];
      for (let k = 0; k <= nb; k++) rows.push(k / nb);
      rows.push(-2);
      const cols = [-1];
      for (let k = 0; k <= na; k++) cols.push(k / na);
      cols.push(-2);
      const b0 = m.n,
        Wd = cols.length;
      for (let r = 0; r < rows.length; r++) {
        const rb = rows[r],
          b = rb === -1 ? GAP : rb === -2 ? U - GAP : mix(GAP + bev, U - GAP - bev, rb);
        const a0 = lo(b),
          a1 = hi(b);
        for (let c = 0; c < Wd; c++) {
          const rc = cols[c],
            a = rc === -1 ? a0 : rc === -2 ? a1 : mix(a0 + bev, a1 - bev, rc);
          const rim = rb < 0 || rc < 0,
            cut = hurt ? C.cutAt(P, a, b) : 0;
          const h =
            C.faceAt(P, a, b) + lift + tilt * (a - U) - (rim ? dropB : 0) - cut * (P.kind === KIND.spall ? 5 : 10);
          const [x, z] = W(a, b);
          set(
            rim ? 0.88 : 1,
            rim ? 0.92 : 1 - 0.1 * cut,
            rim ? 0.6 : 0.15,
            rim ? 0.15 : 0.3 * cut,
            rim ? 0.2 + 0.5 * P.wear : wear,
            rim ? Math.min(1, moss * 1.3 + 0.06 * (1 - P.wear)) : moss,
          );
          let ga = -P.ta,
            gb = -P.tb;
          if (rc === -1) ga -= 0.25;
          if (rc === -2) ga += 0.25;
          if (rb === -1) gb -= 0.25;
          if (rb === -2) gb += 0.25;
          if (cut > 0.05 && cut < 0.95) {
            ga += (C.cutAt(P, a + 0.006, b) - cut) * 0.6;
            gb += (C.cutAt(P, a, b + 0.006) - cut) * 0.6;
          }
          const nx = AX * ga + BX * gb,
            nzz = AZ * ga + BZ * gb,
            nl = Math.hypot(nx, 1, nzz);
          m.v(
            x,
            Y(h),
            z,
            nx / nl,
            1 / nl,
            nzz / nl,
            TAG + cut,
            P.kind === KIND.crack ? -ss(0.014, 0.004, Math.abs(C.crackD(P, a, b))) : 0,
          );
        }
      }
      for (let r = 0; r < rows.length - 1; r++)
        for (let c = 0; c < Wd - 1; c++) {
          const q = b0 + r * Wd + c;
          quad(q, q + 1, q + Wd + 1, q + Wd);
        }
      const ring = [];
      const R = rows.length - 1;
      if (!hurt) ring.push(0, Wd - 1, R * Wd + Wd - 1, R * Wd);
      else {
        for (let c = 0; c < Wd; c++) ring.push(c);
        for (let r = 1; r <= R; r++) ring.push(r * Wd + Wd - 1);
        for (let c = Wd - 2; c >= 0; c--) ring.push(R * Wd + c);
        for (let r = R - 1; r > 0; r--) ring.push(r * Wd);
      }
      let mx = 0,
        mz = 0;
      for (const q of ring) {
        mx += m.d[(b0 + q) * 20] / ring.length;
        mz += m.d[(b0 + q) * 20 + 2] / ring.length;
      }
      const s0 = m.n;
      for (const q of ring) {
        const d = (b0 + q) * 20,
          x = m.d[d],
          y = m.d[d + 1],
          z = m.d[d + 2],
          l = Math.hypot(x - mx, z - mz) || 1,
          nx = (x - mx) / l,
          nz = (z - mz) / l;
        set(0.85, 0.9, 0.3, 0.2, 0.2, moss);
        m.v(x, y, z, nx, 0.5, nz, TAG, 0);
        set(0.6, 0.6, -0.5, 0.8, 0, Math.min(1, moss + 0.2));
        m.v(x, y - 0.025, z, nx, 0.2, nz, TAG, 0);
      }
      for (let k = 0; k < ring.length; k++) {
        const a = s0 + 2 * k,
          b = s0 + 2 * ((k + 1) % ring.length);
        quad(a, b, b + 1, a + 1);
      }
    };
    const lo = () => GAP,
      hi = () => 2 * U - GAP;
    if (P.kind === KIND.crack) {
      const at = (b) => U - C.crackD(P, U, b),
        w = 0.004;
      piece(lo, (b) => at(b) - w, 0.8, 0);
      piece((b) => at(b) + w, hi, -1.5, -25);
    } else piece(lo, hi, 0, 0);
  }
  const rng = makeRng(4411);
  for (const [sx, sz, r, dx, dz] of C.SPILLS)
    for (let k = 0; k < 70; k++) {
      const an = rng() * 6.283,
        d = r * (0.3 + 1.3 * rng()),
        x = sx + Math.cos(an) * d + dx * r * 0.5 * rng(),
        z = sz + Math.sin(an) * d + dz * r * 0.5 * rng();
      if (
        x < C.FL.x0 + 0.05 ||
        x > C.FL.x1 - 0.05 ||
        z < C.FL.z0 + 0.35 ||
        z > C.FL.z1 - 0.05 ||
        C.standAt(x, z) > 0.5 ||
        held(x, z) > 0.5 ||
        C.dTank(x, z) < 0.05
      )
        continue;
      const [ci, cj] = C.cellAt(x, z),
        P = T.get(C.key(ci, cj));
      if (!P) continue;
      const [gi, gj] = C.toG(x, z);
      let a = (gi - ci) * U,
        b = (gj - cj) * U;
      if (P.dir) [a, b] = [b, a];
      const y = Y(C.faceAt(P, a, b)) - 0.002,
        grit = rng() < 0.3,
        s = (grit ? 0.004 : 0.006) + 0.012 * rng() ** 3,
        h = s * 0.7,
        t = rng();
      m.col[0] = grit ? 0.2 + 0.1 * t : 0.05 + 0.03 * t;
      m.col[1] = grit ? 0.17 + 0.08 * t : 0.038 + 0.02 * t;
      m.col[2] = grit ? 0.13 + 0.06 * t : 0.028 + 0.012 * t;
      m.ao = 0.95;
      m.wind[1] = 0.3;
      m.wind[3] = 0;
      m.ex[0] = 0;
      m.ex[1] = 0;
      m.ex[2] = 0;
      m.ex[3] = t;
      const b0 = m.n,
        ph = rng() * 6.283;
      m.v(x, y + h, z, 0, 1, 0, TAG, 2);
      for (let q = 0; q < 5; q++) {
        const w = ph + q * 1.2566,
          rr = s * (0.7 + 0.6 * rng());
        m.v(x + Math.cos(w) * rr, y, z + Math.sin(w) * rr, Math.cos(w) * 0.8, 0.6, Math.sin(w) * 0.8, TAG, 2);
      }
      for (let q = 0; q < 5; q++) tri(b0, b0 + 1 + q, b0 + 1 + ((q + 1) % 5));
    }
  const G = m.build(),
    map = new Int32Array(nv).fill(-1);
  let keep = 0;
  for (let i = 0; i < nv; i++) if (!drop[i]) map[i] = keep++;
  const idx = new Uint32Array(I0.length);
  let ni = 0;
  for (let t = 0; t < I0.length; t += 3)
    if (!drop[I0[t]]) {
      idx[ni++] = map[I0[t]];
      idx[ni++] = map[I0[t + 1]];
      idx[ni++] = map[I0[t + 2]];
    }
  const out = { ...g };
  for (const [k, s] of [
    ['position', 3],
    ['normal', 3],
    ['uv', 2],
    ['color', 4],
    ['wind', 4],
    ['extra', 4],
  ]) {
    const A = new Float32Array((keep + m.n) * s),
      src = g[k];
    for (let i = 0; i < nv; i++) if (map[i] >= 0) for (let c = 0; c < s; c++) A[map[i] * s + c] = src[i * s + c];
    A.set(G[k], keep * s);
    out[k] = A;
  }
  const I = new Uint32Array(ni + G.index.length);
  I.set(idx.subarray(0, ni));
  for (let i = 0; i < G.index.length; i++) I[ni + i] = G.index[i] + keep;
  out.index = I;
  return { geometry: out, built, added: (I.length - I0.length) / 3 };
}
