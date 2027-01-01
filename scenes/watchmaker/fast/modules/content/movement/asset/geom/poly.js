export const TAU = Math.PI * 2;
export function signedArea(p) {
  let a = 0;
  for (let i = 0, n = p.length; i < n; i++) {
    const q = p[(i + 1) % n];
    a += p[i][0] * q[1] - q[0] * p[i][1];
  }
  return a * 0.5;
}
export function orient(p, ccw = true) {
  return signedArea(p) > 0 === ccw ? p : p.slice().reverse();
}
export function dist(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}
export function clean(p, eps = 1e-5) {
  const out = [];
  for (const q of p) {
    if (!out.length || dist(out[out.length - 1], q) > eps) out.push([q[0], q[1]]);
  }
  while (out.length > 2 && dist(out[0], out[out.length - 1]) <= eps) out.pop();
  let changed = true;
  while (changed && out.length > 3) {
    changed = false;
    for (let i = 0; i < out.length; i++) {
      const a = out[(i + out.length - 1) % out.length],
        b = out[i],
        c = out[(i + 1) % out.length];
      const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      const dt = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]);
      if (Math.abs(cr) < 1e-10 && dt > 0) {
        out.splice(i, 1);
        changed = true;
        break;
      }
    }
  }
  return out;
}
export function circle(cx, cy, r, n = 64, a0 = 0) {
  const p = [];
  for (let i = 0; i < n; i++) {
    const a = a0 + (TAU * i) / n;
    p.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return p;
}
export function arc(cx, cy, r, a0, a1, n) {
  const p = [];
  n = n ?? Math.max(2, Math.ceil((Math.abs(a1 - a0) * r) / 0.08));
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    p.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return p;
}
export function segsFor(r, tol = 0.004, min = 16, max = 256) {
  const a = 2 * Math.acos(Math.max(-1, 1 - tol / Math.max(r, 1e-6)));
  return Math.max(min, Math.min(max, Math.ceil(TAU / a)));
}
export function transform2(p, tx, ty, ang = 0, s = 1) {
  const c = Math.cos(ang) * s,
    sn = Math.sin(ang) * s;
  return p.map(([x, y]) => [tx + c * x - sn * y, ty + sn * x + c * y]);
}
export function pointInPoly(pt, p) {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const a = p[i],
      b = p[j];
    if (a[1] > pt[1] !== b[1] > pt[1] && pt[0] < ((b[0] - a[0]) * (pt[1] - a[1])) / (b[1] - a[1]) + a[0])
      inside = !inside;
  }
  return inside;
}
export function segIntersect(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]],
    s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-14) return null;
  const qp = [c[0] - a[0], c[1] - a[1]];
  const t = (qp[0] * s[1] - qp[1] * s[0]) / den;
  const u = (qp[0] * r[1] - qp[1] * r[0]) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u, p: [a[0] + r[0] * t, a[1] + r[1] * t] };
}
export function distPointSeg(p, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 > 0 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t);
}
export function contourDistance(A, B) {
  let best = Infinity;
  for (let i = 0; i < A.length; i++) {
    const a = A[i],
      b = A[(i + 1) % A.length];
    for (let j = 0; j < B.length; j++) {
      const c = B[j],
        d = B[(j + 1) % B.length];
      if (segIntersect(a, b, c, d)) return 0;
      best = Math.min(best, distPointSeg(a, c, d), distPointSeg(c, a, b));
    }
  }
  return best;
}
export function polysOverlap(A, B) {
  if (contourDistance(A, B) === 0) return true;
  return pointInPoly(A[0], B) || pointInPoly(B[0], A);
}
export function selfIntersects(p) {
  const n = p.length;
  for (let i = 0; i < n; i++) {
    const a = p[i],
      b = p[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = p[j],
        d = p[(j + 1) % n];
      if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0])) continue;
      if (Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1])) continue;
      if (segIntersect(a, b, c, d)) return true;
    }
  }
  return false;
}
export function offset(p, d, miterLimit = 3) {
  const n = p.length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n],
      b = p[i],
      c = p[(i + 1) % n];
    let e1x = b[0] - a[0],
      e1y = b[1] - a[1];
    let e2x = c[0] - b[0],
      e2y = c[1] - b[1];
    const l1 = Math.hypot(e1x, e1y) || 1,
      l2 = Math.hypot(e2x, e2y) || 1;
    e1x /= l1;
    e1y /= l1;
    e2x /= l2;
    e2y /= l2;
    const n1x = -e1y,
      n1y = e1x,
      n2x = -e2y,
      n2y = e2x;
    let mx = n1x + n2x,
      my = n1y + n2y;
    const ml = Math.hypot(mx, my);
    if (ml < 1e-9) {
      out[i] = [b[0] + n1x * d, b[1] + n1y * d];
      continue;
    }
    mx /= ml;
    my /= ml;
    const cosHalf = mx * n1x + my * n1y;
    let k = 1 / Math.max(cosHalf, 1 / miterLimit);
    out[i] = [b[0] + mx * d * k, b[1] + my * d * k];
  }
  return out;
}
export function safeOffset(p, d, miterLimit = 3) {
  const n = p.length;
  let q = offset(p, d, miterLimit);
  for (let iter = 0; iter < 8; iter++) {
    let fixed = false;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ox = p[j][0] - p[i][0],
        oy = p[j][1] - p[i][1];
      const nx = q[j][0] - q[i][0],
        ny = q[j][1] - q[i][1];
      if (ox * nx + oy * ny < 0 && Math.hypot(nx, ny) > 1e-9) {
        const m = [(q[i][0] + q[j][0]) / 2, (q[i][1] + q[j][1]) / 2];
        q[i] = m;
        q[j] = [m[0], m[1]];
        fixed = true;
      }
    }
    if (!fixed) break;
  }
  return q;
}
export function fillet(p, r, segs = 6) {
  const n = p.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n],
      b = p[i],
      c = p[(i + 1) % n];
    const rr = Array.isArray(r) ? r[i] : r;
    if (rr <= 0) {
      out.push([b[0], b[1]]);
      continue;
    }
    let ux = a[0] - b[0],
      uy = a[1] - b[1],
      vx = c[0] - b[0],
      vy = c[1] - b[1];
    const lu = Math.hypot(ux, uy),
      lv = Math.hypot(vx, vy);
    ux /= lu;
    uy /= lu;
    vx /= lv;
    vy /= lv;
    const cosA = Math.max(-1, Math.min(1, ux * vx + uy * vy));
    const ang = Math.acos(cosA);
    if (ang > Math.PI - 1e-3 || ang < 1e-3) {
      out.push([b[0], b[1]]);
      continue;
    }
    let t = rr / Math.tan(ang / 2);
    const tmax = Math.min(lu, lv) * 0.49;
    let rad = rr;
    if (t > tmax) {
      t = tmax;
      rad = t * Math.tan(ang / 2);
    }
    const p1 = [b[0] + ux * t, b[1] + uy * t],
      p2 = [b[0] + vx * t, b[1] + vy * t];
    let bx = ux + vx,
      by = uy + vy;
    const bl = Math.hypot(bx, by);
    bx /= bl;
    by /= bl;
    const h = rad / Math.sin(ang / 2);
    const cx = b[0] + bx * h,
      cy = b[1] + by * h;
    const a1 = Math.atan2(p1[1] - cy, p1[0] - cx);
    let a2 = Math.atan2(p2[1] - cy, p2[0] - cx);
    let da = a2 - a1;
    while (da > Math.PI) da -= TAU;
    while (da < -Math.PI) da += TAU;
    const k = Math.max(2, Math.ceil((segs * Math.abs(da)) / (Math.PI / 2)));
    for (let s = 0; s <= k; s++) {
      const aa = a1 + (da * s) / k;
      out.push([cx + rad * Math.cos(aa), cy + rad * Math.sin(aa)]);
    }
  }
  return clean(out);
}
export function spline(pts, perSeg = 8, closed = true, tension = 0.5) {
  const n = pts.length;
  const out = [];
  const get = (i) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = get(i - 1),
      p1 = get(i),
      p2 = get(i + 1),
      p3 = get(i + 2);
    for (let s = 0; s < perSeg; s++) {
      const t = s / perSeg,
        t2 = t * t,
        t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1,
        h10 = t3 - 2 * t2 + t,
        h01 = -2 * t3 + 3 * t2,
        h11 = t3 - t2;
      out.push([
        h00 * p1[0] + h10 * tension * (p2[0] - p0[0]) + h01 * p2[0] + h11 * tension * (p3[0] - p1[0]),
        h00 * p1[1] + h10 * tension * (p2[1] - p0[1]) + h01 * p2[1] + h11 * tension * (p3[1] - p1[1]),
      ]);
    }
  }
  if (!closed) out.push([pts[n - 1][0], pts[n - 1][1]]);
  return out;
}
export function resample(p, step, cornerAngle = 0.5) {
  const n = p.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = p[i],
      b = p[(i + 1) % n];
    out.push([a[0], a[1]]);
    const l = dist(a, b);
    const k = Math.floor(l / step);
    for (let s = 1; s < k; s++) out.push([a[0] + ((b[0] - a[0]) * s) / k, a[1] + ((b[1] - a[1]) * s) / k]);
  }
  return out;
}
export function capsule(a, b, r, n = 12) {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  return [
    ...arc(b[0], b[1], r, ang - Math.PI / 2, ang + Math.PI / 2, n),
    ...arc(a[0], a[1], r, ang + Math.PI / 2, ang + (3 * Math.PI) / 2, n),
  ];
}
export function stroke(path, width, capSegs = 8) {
  const n = path.length;
  const w = (i) => (Array.isArray(width) ? width[i] : width) / 2;
  const left = [],
    right = [];
  for (let i = 0; i < n; i++) {
    const a = path[Math.max(0, i - 1)],
      b = path[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0],
      dy = b[1] - a[1];
    const l = Math.hypot(dx, dy) || 1;
    dx /= l;
    dy /= l;
    left.push([path[i][0] - dy * w(i), path[i][1] + dx * w(i)]);
    right.push([path[i][0] + dy * w(i), path[i][1] - dx * w(i)]);
  }
  const endA = Math.atan2(path[n - 1][1] - path[n - 2][1], path[n - 1][0] - path[n - 2][0]);
  const stA = Math.atan2(path[1][1] - path[0][1], path[1][0] - path[0][0]);
  const out = [...right];
  out.push(
    ...arc(path[n - 1][0], path[n - 1][1], w(n - 1), endA - Math.PI / 2, endA + Math.PI / 2, capSegs).slice(1, -1),
  );
  out.push(...left.reverse());
  out.push(...arc(path[0][0], path[0][1], w(0), stA + Math.PI / 2, stA + (3 * Math.PI) / 2, capSegs).slice(1, -1));
  return orient(clean(out), true);
}
export function bounds(p) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const [x, y] of p) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}
export function removeLoops(p, window = 40) {
  const n = p.length;
  const q = p.map((v) => [v[0], v[1]]);
  for (let i = 0; i < n; i++) {
    const a = q[i],
      b = q[(i + 1) % n];
    if (a[0] === b[0] && a[1] === b[1]) continue;
    const x0 = Math.min(a[0], b[0]),
      x1 = Math.max(a[0], b[0]),
      y0 = Math.min(a[1], b[1]),
      y1 = Math.max(a[1], b[1]);
    const kEnd = Math.min(window, n - 2);
    for (let k = 2; k < kEnd; k++) {
      let j = i + k;
      if (j >= n) j -= n;
      const c = q[j],
        d = q[j + 1 === n ? 0 : j + 1];
      if ((c[0] < x0 && d[0] < x0) || (c[0] > x1 && d[0] > x1) || (c[1] < y0 && d[1] < y0) || (c[1] > y1 && d[1] > y1))
        continue;
      if (c[0] === d[0] && c[1] === d[1]) continue;
      const x = segIntersect(a, b, c, d);
      if (x) {
        for (let s = 1; s <= k; s++) q[(i + s) % n] = [x.p[0], x.p[1]];
        break;
      }
    }
  }
  return q;
}
export function slenderOffset(full, widthAt = () => full) {
  const cache = new Map();
  let ci = 0;
  return (c, d) => {
    let k = cache.get(c);
    if (!k) {
      const n = c.length,
        idx = ci++,
        dir = offset(c, 1, 1.8),
        w = new Float64Array(n);
      for (let i = 0; i < n; i++) {
        const [x, y] = c[i];
        let dx = dir[i][0] - x,
          dy = dir[i][1] - y;
        const ml = Math.hypot(dx, dy) || 1;
        dx /= ml;
        dy /= ml;
        let hit = 10;
        const want = widthAt(c[i], idx) * ml;
        for (let j = 0; j < n; j++) {
          if (j === i || (j + 1) % n === i) continue;
          const a = c[j],
            b = c[(j + 1) % n],
            ex = b[0] - a[0],
            ey = b[1] - a[1],
            den = dx * ey - dy * ex;
          if (Math.abs(den) < 1e-12) continue;
          const ax = a[0] - x,
            ay = a[1] - y,
            t = (ax * ey - ay * ex) / den,
            u = (ax * dy - ay * dx) / den;
          if (t > 1e-6 && u >= 0 && u <= 1 && t < hit) hit = t;
        }
        w[i] = Math.min(want, hit * 0.36);
        dir[i] = [dx, dy];
      }
      for (let it = 0; it < 3; it++) {
        const q = w.slice();
        for (let i = 0; i < n; i++)
          w[i] = Math.min(q[i] * 1.0 + (it ? 0.02 * full : 0), (q[(i + n - 1) % n] + 2 * q[i] + q[(i + 1) % n]) / 4);
      }
      k = { dir, w };
      cache.set(c, k);
    }
    const s = d / full;
    return removeLoops(
      c.map((p, i) => [p[0] + k.dir[i][0] * k.w[i] * s, p[1] + k.dir[i][1] * k.w[i] * s]),
      30,
    );
  };
}
export function bevelOffset(p, d) {
  return removeLoops(safeOffset(p, d, 2.5));
}
