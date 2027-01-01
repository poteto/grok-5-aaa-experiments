//
//
import { D2R, dot, mad, mul, sub, cross, len, norm, clamp, perp, rot } from './util.js';

/*                                                                     */
export function hullOf(P, L, radius) {
  const H = P?.HULL || L?.ship || {};
  const r = H.r ?? 4.5,
    x0 = H.x0 ?? -26,
    x1 = H.x1 ?? 26,
    noseX = P?.OGIVE?.x0 ?? H.noseX ?? 12.4;
  const at =
    P?.radius ||
    radius ||
    ((x) => (x <= noseX ? r : r * Math.sqrt(Math.max(0, 1 - ((x - noseX) / (x1 - noseX)) ** 2))));
  const edge = (x) => {
    try {
      if (P?.tileSpan) return P.tileSpan(x)[0];
    } catch {}
    return H.tileFrom ?? 85;
  };
  const rings = (P?.RINGS || []).filter((v) => typeof v === 'number');
  const open = (P?.OPENINGS || []).filter((o) => o.len && o.w);
  const hole = (x, th) =>
    open.some((o) => {
      let d = Math.abs(((((th - o.th) % 360) + 540) % 360) - 180);
      return Math.abs(x - o.x) < o.len / 2 && d * D2R * r < o.w / 2;
    });
  return {
    r,
    x0,
    x1,
    noseX,
    at,
    edge,
    hole,
    ring: H.ring ?? 1.83,
    weld0: rings.length ? Math.min(...rings) - (H.ring ?? 1.83) : x0,
    flaps: P?.FLAPS || [],
  };
}

export function hit(h, o, d) {
  const a = d[1] * d[1] + d[2] * d[2],
    b = o[1] * d[1] + o[2] * d[2],
    c = o[1] * o[1] + o[2] * o[2] - h.r * h.r;
  if (a < 1e-8) return -1;
  const q = b * b - a * c;
  if (q < 0) return -1;
  const sq = Math.sqrt(q);
  let t = (-b - sq) / a;
  const t1 = (-b + sq) / a;
  if (t < 0) return -1;
  let x = o[0] + d[0] * t;
  if (x < h.x0) {
    if (d[0] <= 0) return -1;
    t = (h.x0 - o[0]) / d[0];
    if (t > t1) return -1;
    x = h.x0;
  }
  if (x > h.x1) {
    if (d[0] >= 0) return -1;
    t = (h.x1 - o[0]) / d[0];
    if (t > t1) return -1;
    x = h.x1;
  }
  if (x <= h.noseX) return t;
  const inside = (s) => {
    const xx = o[0] + d[0] * s;
    return xx >= h.x0 && xx <= h.x1 && Math.hypot(o[1] + d[1] * s, o[2] + d[2] * s) <= h.at(xx) + 0.005;
  };
  let prev = t;
  for (let i = 1; i <= 24; i++) {
    const s = t + ((t1 - t) * i) / 24;
    if (inside(s)) {
      let lo = prev,
        hi = s;
      for (let k = 0; k < 8; k++) {
        const m = (lo + hi) / 2;
        if (inside(m)) hi = m;
        else lo = m;
      }
      return hi;
    }
    prev = s;
  }
  return -1;
}

/*                                                    */
export function samples(h, B, hide = [], nx = 64, ny = 36) {
  const out = [],
    asp = B.aspect || 16 / 9;
  const discs = hide
    .map((p) => {
      const d = sub(p, B.p),
        w = dot(d, B.f);
      return w > 0.2 ? [dot(d, B.r) / w / B.ty, dot(d, B.u) / w / B.ty, p[3] / w / B.ty, w] : null;
    })
    .filter(Boolean);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = (((i + 0.5) / nx) * 2 - 1) * asp,
        y = ((j + 0.5) / ny) * 2 - 1;
      const d = norm(mad(mad(B.f, B.r, x * B.ty), B.u, y * B.ty)),
        t = hit(h, B.p, d);
      if (t < 0) continue;
      const p = mad(B.p, d, t),
        rr = Math.hypot(p[1], p[2]) || 1;
      const th = Math.atan2(p[2], p[1]) / D2R;
      if (Math.abs(th) > h.edge(p[0]) || h.hole(p[0], th)) continue;
      const w = t * dot(d, B.f);
      if (discs.some((c) => c[3] < w && Math.hypot(x - c[0], y - c[1]) < c[2])) continue;
      const sl = p[0] > h.noseX ? (h.at(Math.min(h.x1, p[0] + 0.2)) - h.at(p[0] - 0.2)) / 0.4 : 0;
      const n = norm([-sl, p[1] / rr, p[2] / rr]),
        dn = dot(d, n);
      if (dn > -0.03) continue;
      let near = 0;
      for (const c of discs) near = Math.max(near, 1 - clamp((Math.hypot(x - c[0], y - c[1]) - c[2]) / 0.5));
      out.push({ R: mad(d, n, -2 * dn), n, p, x, y, t, near, w: 1 });
    }
  return out;
}

const quant = (v, q) => v[Math.min(v.length - 1, Math.max(0, Math.floor(q * v.length)))];
const sorted = (v) => v.slice().sort((a, b) => a - b);
const share = (v, c) => {
  let lo = 0,
    hi = v.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (v[m] < c) lo = m + 1;
    else hi = m;
  }
  return lo / v.length;
};

function planar(S, v) {
  let n = 0,
    mx = 0,
    my = 0,
    mv = 0;
  S.forEach((s, i) => {
    n += s.w;
    mx += s.x * s.w;
    my += s.y * s.w;
    mv += v[i] * s.w;
  });
  mx /= n;
  my /= n;
  mv /= n;
  let xx = 0,
    yy = 0,
    xy = 0,
    xv = 0,
    yv = 0,
    vv = 0;
  S.forEach((s, i) => {
    const a = s.x - mx,
      b = s.y - my,
      c = v[i] - mv,
      w = s.w;
    xx += a * a * w;
    yy += b * b * w;
    xy += a * b * w;
    xv += a * c * w;
    yv += b * c * w;
    vv += c * c * w;
  });
  const det = xx * yy - xy * xy;
  if (det < 1e-9 || vv < 1e-9) return { r2: 0, gx: 0, gy: 0 };
  const gx = (xv * yy - yv * xy) / det,
    gy = (yv * xx - xv * xy) / det;
  return { r2: clamp((gx * xv + gy * yv) / vv), gx, gy };
}

/* 
                                                                           
                                                                                                  
                                                                                             
 */
export function fit(h, cams, sky, O, hide = []) {
  const per = cams.map((B, k) => samples(h, B, hide[k] || [], k ? 40 : 64, k ? 22 : 36));
  const groups = [];
  per.forEach((s, k) => {
    if (s.length < 10) return;
    const w = k ? 0.7 : 1;
    for (const q of s) q.w = (w * 1000) / s.length;
    groups.push({ s, w, k });
  });
  const S = groups.flatMap((g) => g.s);
  const down = mul(sky.up, -1),
    dip = Math.PI / 2 - sky.radius;
  const truth = () => {
    const M0 = mul(cams[0].f, -1),
      F = perp(M0, sky.up),
      M = norm(mad(mul(F, Math.cos(dip)), sky.up, -Math.sin(dip)));
    const A = norm(mad(down, M, -dot(down, M)));
    return {
      M,
      A,
      C: cross(M, A),
      k: 1,
      kc: 1,
      span: 1.2,
      width: 1.2,
      dist: 20,
      glint: sky.sun,
      staged: false,
      turned: false,
      n: S.length,
      far: 1,
    };
  };
  if (S.length < 12 || O.stage === false) return truth();
  let M = [0, 0, 0];
  for (const s of S) M = mad(M, s.R, s.w);
  M = len(M) > 1e-3 ? norm(M) : S[0].R;
  const dist = quant(sorted(S.map((s) => s.t)), 0.5),
    far = clamp((dist - 8) / 12);
  const want = O.dark + ((O.darkFar ?? O.dark) - O.dark) * far;
  const T0 = perp(down, M),
    T1 = cross(M, T0);
  const ang = (R, A) => Math.asin(clamp(dot(R, A), -1, 1));
  const ref = groups[0].s;
  const split = (frames, all) => {
    let best = null;
    for (let q = 0.15; q <= 0.851; q += 0.025) {
      const c = quant(all, q);
      let err = 0,
        worst = 1,
        tw = 0;
      for (const f of frames) {
        const s = share(f.v, c);
        err += f.w * (s - want) ** 2;
        tw += f.w;
        worst = Math.min(worst, s, 1 - s);
      }
      const cost = err / tw - 0.5 * Math.min(worst, 0.3);
      if (!best || cost < best.cost) best = { cost, c, worst };
    }
    return best;
  };
  let best = null;
  const N = 36;
  for (let i = 0; i < N; i++) {
    const th = O.turn != null ? O.turn * D2R : (i / N) * Math.PI * 2;
    const A = mad(mul(T0, Math.cos(th)), T1, Math.sin(th));
    let r2 = 0,
      lay = 0,
      span = 0,
      tw = 0;
    const frames = groups.map((g) => {
      const v = g.s.map((s) => ang(s.R, A)),
        P = planar(g.s, v),
        gl = Math.hypot(P.gx, P.gy) || 1,
        sv = sorted(v);
      r2 += P.r2 * g.w;
      tw += g.w;
      span += (quant(sv, 0.95) - quant(sv, 0.05)) * g.w;
      const off = Math.acos(clamp(-P.gy / gl, -1, 1));
      lay += Math.cos(Math.min(Math.PI, Math.max(0, off - O.slant) * 1.2)) * g.w;
      return { v: sv, w: g.w };
    });
    r2 /= tw;
    lay /= tw;
    span /= tw;
    const sp = split(frames, sorted(frames.flatMap((f) => f.v)));
    let seen = 0,
      onl = 0;
    for (const s of S)
      if (Math.abs(ang(s.R, A) - sp.c) < span * 0.08) {
        onl += s.w;
        seen += s.w * (1 - s.near) * (Math.abs(s.y) < 0.85 && Math.abs(s.x) < 1.6 ? 1 : 0.3);
      }
    //
    const lineLen = Math.min(1, seen / (groups.reduce((a, g) => a + g.w, 0) * 1000) / 0.14);
    //
    const along = (1 - Math.abs(A[0])) ** 2;
    const merit =
      O.truth * Math.cos(th) +
      1.0 * r2 +
      0.6 * Math.min(span, 1.2) +
      3 * Math.min(sp.worst, 0.3) +
      O.upright * lay +
      (O.along + 0.8 * far) * along +
      0.8 * (onl ? seen / onl : 0) +
      0.8 * lineLen;
    if (!best || merit > best.merit) best = { merit, A, span, r2, th, c: sp.c, worst: sp.worst };
  }
  const A0 = best.A,
    C0 = norm(cross(M, A0));
  //
  const trueV = groups.map((g) => sorted(g.s.map((s) => Math.acos(clamp(dot(s.R, down), -1, 1)) - sky.radius)));
  const keep =
    O.turn == null &&
    O.keepTrue &&
    trueV.every((v) => {
      const s = 1 - share(v, 0);
      return s > 0.2 && s < 0.7;
    });
  let H, A, C;
  if (keep) {
    const F = perp(M, sky.up);
    H = norm(mad(mul(F, Math.cos(dip)), sky.up, -Math.sin(dip)));
    A = norm(mad(down, H, -dot(down, H)));
    C = cross(H, A);
  } else {
    const c = best.c + (O.shift || 0) * best.span;
    H = norm(mad(mul(M, Math.cos(c)), A0, Math.sin(c)));
    A = norm(mad(A0, H, -dot(A0, H)));
    C = C0;
  }
  const span = clamp(best.span, 0.2, 2.6);
  const across = sorted(S.map((s) => Math.atan2(dot(s.R, C), dot(s.R, H))));
  const width = clamp(quant(across, 0.95) - quant(across, 0.05), 0.15, 3);
  //
  //
  const k = clamp((O.depth + ((O.depthNear ?? O.depth) - O.depth) * (1 - far)) / span, O.kMin, O.kMax);
  const P1 = planar(
      ref,
      ref.map((s) => ang(s.R, A)),
    ),
    P2 = planar(
      ref,
      ref.map((s) => Math.atan2(dot(s.R, C), dot(s.R, H))),
    );
  const g1 = Math.hypot(P1.gx, P1.gy),
    g2 = Math.hypot(P2.gx, P2.gy);
  const ratio = g1 > 1e-3 && g2 > 1e-3 ? clamp(g1 / g2, 0.5, 3) : 1;
  const kc = clamp(k * Math.pow(ratio, O.even), 0.3, 3);
  //
  let glint = sky.sun,
    staged = false;
  if (O.stageGlint) {
    const inner = ref.filter((s) => Math.abs(s.x) < 1.35 && Math.abs(s.y) < 0.85 && dot(s.n, sky.sun) > 0.15);
    const near = inner.reduce((m, s) => Math.max(m, dot(s.R, sky.sun)), -1);
    if ((near < Math.cos(O.glintKeep * D2R) && near > Math.cos(O.glintPull * D2R)) || O.stageGlint === 'always') {
      let pick = null,
        pc = 1e9;
      for (const s of inner) {
        const r = ang(s.R, A) / span;
        const cost =
          2.5 * Math.acos(clamp(dot(s.R, sky.sun), -1, 1)) +
          3 * Math.abs(r - O.glintAt) +
          1.5 * s.near +
          0.3 * Math.abs(s.x);
        if (cost < pc) {
          pc = cost;
          pick = s;
        }
      }
      if (pick) {
        glint = pick.R;
        staged = true;
      }
    }
  }
  return {
    M: H,
    A,
    C,
    k,
    kc,
    span,
    width,
    dist,
    far,
    glint,
    staged,
    turned: !keep,
    n: S.length,
    r2: best.r2,
    worst: best.worst,
    turn: best.th / D2R,
  };
}
