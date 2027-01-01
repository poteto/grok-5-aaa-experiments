import { choose, prepare } from './pick.js';

export const GS = 1;

export function groupsOf(h) {
  if (h.grp) return h.grp;
  prepare(h);
  const G = new Uint32Array(h.count + 1);
  for (let c = 0; c < h.count; c++) G[c + 1] = G[c] + Math.ceil(h.u32[c * 16 + 15] / 3 / GS);
  Object.defineProperty(h, 'grp', { value: G, configurable: true });
  return G;
}

const SC = { sid: 0 };

export function seenFrom(h, P, st, eyes, o = {}) {
  const G = groupsOf(h),
    U = h.u32,
    I = h.indices,
    F = h.data,
    R = o.res || 512;
  const known = new Uint8Array(h.count),
    mask = new Uint8Array(G[h.count]);
  const nv = (P.length / st) | 0;
  if (!SC.X || SC.X.length < nv * 3) {
    SC.X = new Float32Array(nv * 3);
    SC.stamp = new Int32Array(nv);
  }
  if (!SC.Z || SC.Z.length < R * R) {
    SC.Z = new Float32Array(R * R);
    SC.ZM = new Float32Array(R * R);
  }
  const { X, stamp, Z, ZM } = SC;
  const hide = o.hide;
  let sid = SC.sid;
  SC.sid += eyes.length * 2 + 2;
  for (const E of eyes) {
    const ex = E.eye[0],
      ey = E.eye[1],
      ez = E.eye[2];
    const s = choose(h, { eye: E.eye, ppu: E.ppu, planes: E.planes || null, pad: E.pad || 0 }, E.thr);
    if (!s.n) continue;
    const cl = Uint32Array.from(s.clusters);
    let mx = 0,
      my = 0,
      mz = 0;
    for (const c of cl) {
      mx += F[c * 16];
      my += F[c * 16 + 1];
      mz += F[c * 16 + 2];
    }
    let fx = mx / cl.length - ex,
      fy = my / cl.length - ey,
      fz = mz / cl.length - ez;
    const dist = Math.hypot(fx, fy, fz);
    if (dist < 0.2) return null;
    fx /= dist;
    fy /= dist;
    fz /= dist;
    for (const c of cl) {
      const p = c * 16;
      if ((F[p] - ex) * fx + (F[p + 1] - ey) * fy + (F[p + 2] - ez) * fz - F[p + 3] < dist * 0.15) return null;
    }
    let rx = -fz,
      ry = 0,
      rz = fx;
    let rl = Math.hypot(rx, rz);
    if (rl < 1e-4) {
      rx = 1;
      rz = 0;
      rl = 1;
    }
    rx /= rl;
    rz /= rl;
    const ux = ry * fz - rz * fy,
      uy = rz * fx - rx * fz,
      uz = rx * fy - ry * fx;
    sid++;
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const c of cl) {
      known[c] = 1;
      for (let t = U[c * 16 + 14], e = t + U[c * 16 + 15]; t < e; t++) {
        const v = I[t];
        if (stamp[v] === sid) continue;
        stamp[v] = sid;
        const a = P[v * st] - ex,
          bb = P[v * st + 1] - ey,
          cc = P[v * st + 2] - ez,
          w = a * fx + bb * fy + cc * fz,
          iw = 1 / w;
        const x = (a * rx + cc * rz) * iw,
          y = (a * ux + bb * uy + cc * uz) * iw;
        X[v * 3] = x;
        X[v * 3 + 1] = y;
        X[v * 3 + 2] = w;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
    if (!(x1 > x0)) continue;
    const span = Math.max(x1 - x0, y1 - y0, 1e-9),
      k = Math.min((R - 3) / span, E.ppu * (o.over || 2));
    const W = Math.min(R, Math.ceil((x1 - x0) * k) + 3),
      H = Math.min(R, Math.ceil((y1 - y0) * k) + 3);
    Z.fill(Infinity, 0, W * H);
    sid++;
    for (const c of cl)
      for (let t = U[c * 16 + 14], e = t + U[c * 16 + 15]; t < e; t++) {
        const v = I[t];
        if (stamp[v] === sid) continue;
        stamp[v] = sid;
        X[v * 3] = (X[v * 3] - x0) * k + 1;
        X[v * 3 + 1] = (X[v * 3 + 1] - y0) * k + 1;
      }
    for (const c of cl) {
      for (let t = U[c * 16 + 14], e = t + U[c * 16 + 15]; t < e; t += 3) {
        const ia = I[t],
          ib = I[t + 1],
          ic = I[t + 2];
        if (hide && hide[ia] & 1) continue;
        const a = ia * 3,
          bq = ib * 3,
          cq = ic * 3;
        const ax = X[a],
          ay = X[a + 1],
          bx = X[bq],
          by = X[bq + 1],
          cx = X[cq],
          cy = X[cq + 1],
          aw = X[a + 2],
          bw = X[bq + 2],
          cw = X[cq + 2];
        const i0 = Math.ceil(ax < bx ? (ax < cx ? ax : cx) : bx < cx ? bx : cx),
          i1 = Math.floor(ax > bx ? (ax > cx ? ax : cx) : bx > cx ? bx : cx);
        const j0 = Math.ceil(ay < by ? (ay < cy ? ay : cy) : by < cy ? by : cy),
          j1 = Math.floor(ay > by ? (ay > cy ? ay : cy) : by > cy ? by : cy);
        if (i1 < i0 || j1 < j0) continue;
        const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
        if (det > -1e-12 && det < 1e-12) continue;
        const id = 1 / det,
          u_x = (cy - ay) * id,
          u_y = -(cx - ax) * id,
          v_x = -(by - ay) * id,
          v_y = (bx - ax) * id;
        const qa = 1 / aw,
          qb = 1 / bw - qa,
          qc = 1 / cw - qa;
        for (let j = j0; j <= j1; j++) {
          const py = j - ay,
            px = i0 - ax;
          let u = px * u_x + py * u_y,
            w = px * v_x + py * v_y,
            q = j * W + i0;
          for (let i = i0; i <= i1; i++, q++, u += u_x, w += v_x) {
            if (u < 0 || w < 0 || u + w > 1) continue;
            const z = 1 / (qa + qb * u + qc * w);
            if (z < Z[q]) Z[q] = z;
          }
        }
      }
    }
    for (let j = 1; j < H - 1; j++)
      for (let i = 1; i < W - 1; i++) {
        const q = j * W + i;
        let z = Z[q];
        if (z !== Infinity) {
          for (let d = -W; d <= W; d += W) {
            if (Z[q + d - 1] > z) z = Z[q + d - 1];
            if (Z[q + d] > z) z = Z[q + d];
            if (Z[q + d + 1] > z) z = Z[q + d + 1];
          }
        }
        ZM[q] = z;
      }
    for (let i = 0; i < W; i++) {
      ZM[i] = Infinity;
      ZM[(H - 1) * W + i] = Infinity;
    }
    for (let j = 0; j < H; j++) {
      ZM[j * W] = ZM[j * W + W - 1] = Infinity;
    }
    for (const c of cl) {
      const f0 = U[c * 16 + 14],
        n = U[c * 16 + 15] / 3,
        err = F[c * 16 + 12];
      for (let g = 0; g * GS < n; g++) {
        const gi = G[c] + g;
        if (mask[gi]) continue;
        let vis = false;
        for (let t = g * GS, te = Math.min(n, t + GS); t < te && !vis; t++) {
          const ia = I[f0 + t * 3],
            ib = I[f0 + t * 3 + 1],
            ic = I[f0 + t * 3 + 2];
          if (hide && hide[ia] & 2) {
            vis = true;
            break;
          }
          const a = ia * 3,
            bq = ib * 3,
            cq = ic * 3;
          const ax = X[a],
            ay = X[a + 1],
            az = X[a + 2],
            bx = X[bq],
            by = X[bq + 1],
            bz = X[bq + 2],
            cx = X[cq],
            cy = X[cq + 1],
            cz = X[cq + 2];
          const tol = err * (o.ek ?? 0.5) + ((o.tk ?? 1.5) * az) / k + (o.tol || 0);
          if (
            az - tol <= ZM[((ay + 0.5) | 0) * W + ((ax + 0.5) | 0)] ||
            bz - tol <= ZM[((by + 0.5) | 0) * W + ((bx + 0.5) | 0)] ||
            cz - tol <= ZM[((cy + 0.5) | 0) * W + ((cx + 0.5) | 0)]
          ) {
            vis = true;
            break;
          }
          const mx = (ax + bx + cx) / 3,
            my = (ay + by + cy) / 3,
            mz = (az + bz + cz) / 3;
          if (mz - tol <= ZM[((my + 0.5) | 0) * W + ((mx + 0.5) | 0)]) {
            vis = true;
            break;
          }
          const ext = Math.max(
            Math.abs(bx - ax),
            Math.abs(cx - ax),
            Math.abs(by - ay),
            Math.abs(cy - ay),
            Math.abs(cx - bx),
            Math.abs(cy - by),
          );
          if (ext > 2) {
            const m = Math.min(24, Math.ceil(ext / 1.5));
            outer: for (let i = 0; i <= m; i++)
              for (let j = 0; j <= m - i; j++) {
                const u = i / m,
                  w = j / m,
                  x = ax + (bx - ax) * u + (cx - ax) * w,
                  y = ay + (by - ay) * u + (cy - ay) * w,
                  z = az + (bz - az) * u + (cz - az) * w;
                if (z - tol <= ZM[((y + 0.5) | 0) * W + ((x + 0.5) | 0)]) {
                  vis = true;
                  break outer;
                }
              }
          }
        }
        if (vis) mask[gi] = 1;
      }
    }
  }
  let kept = 0,
    total = 0;
  for (let c = 0; c < h.count; c++)
    if (known[c])
      for (let g = G[c]; g < G[c + 1]; g++) {
        total++;
        kept += mask[g];
      }
  return { known, mask, kept, total };
}

export function trim(h, I, r, off = 0) {
  const G = groupsOf(h),
    U = h.u32,
    at = new Int32Array(h.count).fill(-1),
    cnt = new Uint32Array(h.count);
  let tot = 0;
  for (let c = 0; c < h.count; c++)
    if (r.known[c]) {
      const n = U[c * 16 + 15] / 3;
      for (let g = G[c]; g < G[c + 1]; g++) if (r.mask[g]) tot += Math.min(GS, n - (g - G[c]) * GS);
    }
  const O = new Uint32Array(tot * 3),
    M = r.mask;
  let w = 0;
  for (let c = 0; c < h.count; c++) {
    if (!r.known[c]) continue;
    const f = U[c * 16 + 14],
      n = U[c * 16 + 15] / 3,
      g0 = G[c];
    at[c] = w;
    for (let t = 0; t < n; t++)
      if (M[g0 + ((t / GS) | 0)]) {
        const a = f + t * 3;
        O[w++] = I[a] + off;
        O[w++] = I[a + 1] + off;
        O[w++] = I[a + 2] + off;
      }
    cnt[c] = w - at[c];
  }
  return { at, n: cnt, I: O };
}

export function seenSets(h, P, st, sets, o = {}) {
  const out = [];
  for (const s of sets) {
    const r = seenFrom(h, P, st, s.eyes, o);
    if (!r || !r.total || r.kept > r.total * (o.most || 0.92)) continue;
    out.push({ key: s.key, kept: r.kept, total: r.total, ...trim(h, h.indices, r, o.off || 0) });
  }
  return out;
}
