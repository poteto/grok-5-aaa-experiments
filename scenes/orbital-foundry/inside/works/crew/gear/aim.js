import { add, sub, mul, mad, dot, cross, len, norm, mix, lerp, clamp, ss, D2R } from './geo.js';
const perp = (v, ax) => mad(v, ax, -dot(v, ax));
const rot = (v, ax, a) => {
  const c = Math.cos(a),
    s = Math.sin(a);
  return add(add(mul(v, c), mul(cross(ax, v), s)), mul(ax, dot(ax, v) * (1 - c)));
};
/*                                                                           */
export function camPath(keys, dur) {
  const K = (Array.isArray(keys) ? keys : keys ? [keys] : [])
    .filter((k) => k?.position && k?.target)
    .map((k, i, a) => {
      const f = k.fovY ?? k.fov ?? 45;
      return {
        u: k.u ?? (k.t != null ? k.t / dur : a.length > 1 ? i / (a.length - 1) : 0),
        position: Array.from(k.position),
        target: Array.from(k.target),
        up: Array.from(k.up || [0, 1, 0]),
        fov: f < 3 ? f / D2R : f,
      };
    })
    .sort((a, b) => a.u - b.u);
  if (!K.length) return null;
  return (u) => {
    let i = 0;
    while (i < K.length - 2 && K[i + 1].u < u) i++;
    const a = K[i],
      b = K[i + 1] || a,
      w = b.u > a.u ? clamp((u - a.u) / (b.u - a.u)) : 0;
    return {
      position: mix(a.position, b.position, w),
      target: mix(a.target, b.target, w),
      up: norm(mix(a.up, b.up, w)),
      fov: lerp(a.fov, b.fov, w),
    };
  };
}
function smooth(A, sigma) {
  const n = A.length,
    R = Math.ceil(sigma * 2.5);
  return A.map((_, i) => {
    const o = A[i].map(() => 0);
    let ws = 0;
    for (let k = -R; k <= R; k++) {
      const q = A[clamp(i + k, 0, n - 1)],
        w = Math.exp((-k * k) / (2 * sigma * sigma));
      ws += w;
      for (let j = 0; j < o.length; j++) o[j] += q[j] * w;
    }
    return o.map((v) => v / ws);
  });
}
export const AIM = {
  fill: 0.75,
  off: 0.18,
  lift: 0.05,
  roll: 12,
  sway: 0.22,
  horizon: 0.18,
  tilt: 22,
  back: 3.4,
  follow: 0.8,
};
/*                                                                                  */
function optical(p, n, cv) {
  const r = [p[0], p[1] - 0.012, p[2] - 0.03],
    low = clamp((0.02 - r[1]) / 0.14);
  return norm([n[0] + r[0] * 2.6 * cv, n[1] + (r[1] * 3.6 - 0.07 * low * low * (3 - 2 * low)) * cv, n[2]]);
}
const basis = (F, up) => {
  let R = cross(F, up);
  if (len(R) < 1e-3) R = cross(F, [1, 0, 0]);
  R = norm(R);
  return { R, U: cross(R, F), F };
};
/* 
                                                                                             
                                                               
 */
export function aimFor({ L, H, pane, heads, arms, cam, earth, earthR = 1.2, sun, who, cv = 1, T = {} }) {
  const A = { ...AIM, ...T },
    n = heads.length;
  const live = heads.map((m, i) => (m ? i : -1)).filter((i) => i >= 0);
  if (!live.length || !cam || !pane?.length) return null;
  const mid = cam(0.5);
  const rad = (p) => Math.hypot(p[0], p[2]),
    cr = rad(mid.position);
  const near = cr <= L.bay.r + 3 || (cr <= L.bay.r + 8 && rad(mid.target) < L.bay.r);
  if (!near || mid.position[1] < L.bay.y0 - 2 || mid.position[1] > L.bay.y1 + 2) return null;
  const da = (L.door.az || 0) * D2R,
    doorC = [L.bay.r * Math.sin(da), (L.door.y0 + L.door.y1) / 2, L.bay.r * Math.cos(da)];
  const P0 = pane.filter((_, i) => i % 2 === 0).map((q) => ({ ...q, o: optical(q.p, q.n, cv) }));
  const S = heads.map((m0, i) => {
    const m = m0 || heads[live.reduce((b, k) => (Math.abs(k - i) < Math.abs(b - i) ? k : b))];
    const X = [m[0], m[1], m[2]],
      Y = [m[4], m[5], m[6]],
      Z = [m[8], m[9], m[10]];
    const dir = (v) => [0, 1, 2].map((c) => X[c] * v[0] + Y[c] * v[1] + Z[c] * v[2]);
    const c = add(dir(H), [m[12], m[13], m[14]]),
      K = cam(i / (n - 1));
    const V = norm(sub(K.position, c)),
      R = norm(cross(K.up, V)),
      U = cross(V, R);
    const J = arms?.[i],
      occ = [];
    if (J)
      for (const [e, h] of [
        [2, 4],
        [3, 5],
        [0, 2],
        [1, 3],
      ])
        if (J[e] && J[h]) {
          const A1 = dir(sub(J[e], H)),
            B1 = dir(sub(J[h], H));
          occ.push([A1, mad(B1, sub(B1, A1), h > 3 ? 0.35 : 0)]);
        }
    const rays = [];
    let W = 0,
      D = [0, 0, 0],
      cx = 0,
      cy = 0;
    for (const q of P0) {
      const f = dot(dir(q.n), V);
      if (f <= 0.08) continue;
      const p = dir(q.p),
        x = dot(p, R),
        y = dot(p, U);
      let w = q.w * f;
      for (const [a, b] of occ) {
        const pa = perp(sub(a, p), V),
          pb = perp(sub(b, p), V),
          ab = sub(pb, pa),
          t = clamp(-dot(pa, ab) / (dot(ab, ab) || 1));
        const dd = len(mad(pa, ab, t));
        if (dd < 0.06 && dot(sub(mix(a, b, t), p), V) > 0) w *= 0.25 + 0.75 * ss(0.035, 0.06, dd);
      }
      const N = dir(q.o);
      let d = mad(mul(V, -1), N, 2 * dot(N, V));
      const dn = dot(d, N);
      if (dn < 0.01) d = norm(mad(d, N, 0.01 - dn));
      rays.push({ x, y, w, d });
      W += w;
      D = mad(D, d, w);
      cx += w * x;
      cy += w * y;
    }
    return { X, Y, Z, c, K, V, R, U, rays, W, D: W > 1e-3 ? norm(D) : null, cx: cx / (W || 1), cy: cy / (W || 1) };
  });
  if (S.filter((s) => Math.hypot(s.c[0], s.c[2]) < L.bay.r + 0.3).length < n / 2) return null;
  const good = S.map((s, i) => (s.D ? i : -1)).filter((i) => i >= 0);
  if (!good.length) return null;
  const wsum = S.reduce((a, s) => a + (s.D ? s.W : 0), 0);
  const avg = (f) => {
    let o = [0, 0, 0];
    for (const s of S) if (s.D) o = mad(o, f(s), s.W / wsum);
    return o;
  };
  const avg1 = (f) => {
    let o = 0;
    for (const s of S) if (s.D) o += (f(s) * s.W) / wsum;
    return o;
  };
  for (const s of S) {
    if (!s.D) continue;
    let ux = [0, 0, 0],
      uy = [0, 0, 0],
      xx = 0,
      yy = 0;
    for (const r of s.rays) {
      const t = perp(r.d, s.D),
        x = r.x - s.cx,
        y = r.y - s.cy;
      ux = mad(ux, t, r.w * x);
      uy = mad(uy, t, r.w * y);
      xx += r.w * x * x;
      yy += r.w * y * y;
    }
    let up = perp(uy, s.D);
    if (len(up) < 1e-9) up = perp(s.U, s.D);
    const b = basis(s.D, norm(up));
    s.up = b.U;
    let ax = 0,
      ay = 0;
    for (const r of s.rays) {
      const z = dot(r.d, s.D),
        t = perp(r.d, s.D),
        l = len(t),
        k = l > 1e-6 ? Math.atan2(l, z) / l : 0;
      ax += r.w * (dot(t, b.R) * k) ** 2;
      ay += r.w * (dot(t, b.U) * k) ** 2;
    }
    s.ex = 1.9 * Math.sqrt(ax / s.W);
    s.ey = 1.9 * Math.sqrt(ay / s.W);
  }
  for (let i = 0; i < n; i++)
    if (!S[i].D) {
      const g = S[good.reduce((b, k) => (Math.abs(k - i) < Math.abs(b - i) ? k : b))];
      Object.assign(S[i], { D: g.D, up: g.up, ex: g.ex, ey: g.ey });
    }
  const faceX = avg1((s) => dot(s.Z, s.R));
  const doorX = avg1((s) => dot(norm(sub(doorC, s.c)), s.R));
  const lean = Math.abs(doorX) > 0.3 ? doorX : faceX;
  const side = A.side ?? (Math.abs(lean) > 0.08 ? Math.sign(lean) : who ? -1 : 1);
  const hu = avg((s) => [dot(s.Y, s.R), dot(s.Y, s.U), 0]);
  const roll = (A.rollFix ?? clamp((Math.atan2(hu[0], Math.max(hu[1], 0.2)) / D2R) * 0.4, -A.roll, A.roll)) * D2R;
  const ex = avg1((s) => dot(earth, s.R)),
    ey = avg1((s) => dot(earth, s.U));
  const eside = A.eside ?? (Math.abs(ex) > 0.15 ? Math.sign(ex) : -side);
  const seesDoor = dot(norm(sub(mid.target, mid.position)), norm(sub(doorC, mid.position))) > 0.3;
  const tilt = (A.tiltFix ?? (seesDoor ? clamp(Math.atan2(ex, -ey) / D2R, -60, 60) : A.tilt * eside)) * D2R;
  const out = [Math.sin(da), 0, Math.cos(da)],
    tang = [out[2], 0, -out[0]];
  const P = avg((s) => s.c),
    rel = sub(P, doorC);
  let lat = clamp(dot(rel, tang) * 1.4, -1.8, 1.8);
  if (Math.abs(lat) < 0.8) lat = (Math.abs(lat) > 0.1 ? Math.sign(lat) : who ? -1 : 1) * 0.8;
  const back = clamp(-dot(rel, out), A.back, A.back + 1.2);
  let eye = mad(mad(doorC, out, -back), tang, lat);
  eye[1] = clamp(doorC[1] + clamp(rel[1], -2, 2) * 0.3 + 0.9, L.bay.y0 + 3.2, L.bay.y1 - 1);
  const er = Math.hypot(eye[0], eye[2]),
    lim = L.bay.stowage - 0.4;
  if (er > lim) {
    eye[0] *= lim / er;
    eye[2] *= lim / er;
  }
  if (A.eye) eye = A.eye;
  const F0 = norm(sub(doorC, eye)),
    b0 = basis(F0, [0, 1, 0]);
  const at = (deg, y) => [L.bay.r * Math.sin(da + deg * D2R), y, L.bay.r * Math.cos(da + deg * D2R)];
  const ang = (p) => Math.acos(clamp(dot(norm(sub(p, eye)), F0), -1, 1));
  const half = [
    (ang(at(L.door.half, doorC[1])) + ang(at(-L.door.half, doorC[1]))) / 2,
    (ang(at(0, L.door.y1)) + ang(at(0, L.door.y0))) / 2,
  ];
  const per = (n - 1) / 5;
  const px = avg1((s) => (0.1 / (len(sub(s.K.position, s.c)) * Math.tan((s.K.fov * D2R) / 2))) * 540);
  const small = ss(40, 16, px);
  const fill = A.fill * lerp(1, 1.15, small),
    calm = lerp(1, 0.5, small);
  const ext = Math.sqrt(
    Math.max(
      0.1,
      avg1((s) => s.ex),
    ) *
      Math.max(
        0.1,
        avg1((s) => s.ey),
      ),
  );
  const scale = clamp(Math.sqrt(half[0] * half[1]) / (fill * ext), 0.55, 1.5);
  const F = norm(mad(mad(F0, b0.R, -side * A.off * calm * ext * scale), b0.U, -A.lift * calm * ext * scale));
  const tb = basis(F, [0, 1, 0]),
    tU = rot(tb.U, F, roll),
    T1 = basis(F, tU);
  const dn = add(mul(T1.R, Math.sin(tilt)), mul(T1.U, -Math.cos(tilt)));
  const ea = earthR - A.horizon * half[1];
  const E = norm(add(mul(F0, Math.cos(ea)), mul(dn, Math.sin(ea))));
  const light = norm(add(add(mul(E, -0.75), mul(F0, -0.55)), mul(T1.R, -0.3 * Math.sign(tilt || 1))));
  const raw = S.map((s) => [...s.D, ...s.up]);
  const sm = smooth(raw, 0.5 * per),
    wide = smooth(raw, 2.0 * per);
  const track = sm.map((a, i) => {
    const w = wide[i],
      D = norm(mix(w.slice(0, 3), a.slice(0, 3), A.follow));
    const dev = perp(sub(norm(a.slice(0, 3)), D), D),
      l = len(dev),
      cap = A.sway * ext;
    const D2 = l > cap ? norm(mad(norm(a.slice(0, 3)), dev, -cap / l)) : D;
    return { d: D2, up: basis(D2, norm(mix(w.slice(3), a.slice(3), 0.5))).U };
  });
  return {
    track,
    eye,
    F: T1.F,
    U: T1.U,
    scale,
    earth: E,
    light,
    side,
    small,
    seen: wsum / n / P0.reduce((a, q) => a + q.w, 0),
  };
}
