//
import { M, K, add, sub, mul, mad, dot, cross, len, nrm, mix, clamp, lerp, sstep, rng, n2, f2, h2, UP } from './geo.js';

/* 
                                        
                                                                               
                                                                                                                                 
 */
export function face(f) {
  f.inside ||= () => true;
  f.wx ||= () => ({});
  f.frame = (u, v) => {
    const e = 0.05,
      p = f.P(u, v);
    let T = nrm(sub(f.P(u + e, v), f.P(u - e, v))),
      B = nrm(sub(f.P(u, v + e), f.P(u, v - e)));
    let N = nrm(cross(T, B));
    const o = typeof f.out === 'function' ? f.out(u, v, p) : f.out;
    if (dot(N, o) < 0) N = mul(N, -1);
    B = nrm(mad(B, T, -dot(B, T)));
    return { p, T, B, N };
  };
  return f;
}

/*                                                            */
export function stone(g, f, u, v, hu, hv, d, q = {}) {
  const F = f.frame(u, v),
    w = f.wx(u, v, F.p);
  const o = q.off ? mad(F.p, F.N, q.off) : F.p;
  let T = F.T,
    B = F.B;
  if (q.rot) {
    const c = Math.cos(q.rot),
      s = Math.sin(q.rot);
    T = add(mul(F.T, c), mul(F.B, s));
    B = add(mul(F.B, c), mul(F.T, -s));
  }
  g.put('stone', o, mul(T, hu), mul(B, hv), mul(F.N, d), { u: u + (f.uo || 0), v, ...w, ...q });
}

/*                                                                          */
export function shell(
  g,
  f,
  mat,
  { du = 1, dv = 1, off = 0, margin = 0.6, u0 = f.u0, u1 = f.u1, v0 = f.v0, v1 = f.v1, extra } = {},
) {
  const nu = Math.max(1, Math.ceil((u1 - u0) / du)),
    nv = Math.max(1, Math.ceil((v1 - v0) / dv));
  const U = (i) => lerp(u0, u1, i / nu),
    V = (j) => lerp(v0, v1, j / nv);
  g.attr = null;
  g.set({ mat, tone: 0.5, aux: 0, ao: 1, soot: 0, lime: 0, damp: 0, grow: 0, depth: 20, hag: 20 });
  g.grid(
    nu,
    nv,
    (i, j) => {
      const u = U(i),
        v = V(j),
        F = f.frame(u, v),
        p = off ? mad(F.p, F.N, off) : F.p;
      return [p, u + (f.uo || 0), v, { ...f.wx(u, v, p), mat, ...extra }, F.N];
    },
    UP,
    f.solid
      ? null
      : (i, j) => {
          for (const [a, b] of [
            [0, 0],
            [1, 0],
            [0, 1],
            [1, 1],
            [0.5, 0.5],
          ]) {
            const u = lerp(U(i), U(i + 1), a),
              v = lerp(V(j), V(j + 1), b);
            if (
              f.inside(u, v) ||
              (margin &&
                (f.inside(u + margin, v) ||
                  f.inside(u - margin, v) ||
                  f.inside(u, v + margin) ||
                  f.inside(u, v - margin)))
            )
              return false;
          }
          return true;
        },
  );
}

/*                                                      */
function spans(f, v, u0, u1, step) {
  if (f.spans) return f.spans(v, u0, u1);
  if (f.solid) return [[u0, u1]];
  const out = [],
    n = Math.max(2, Math.ceil((u1 - u0) / step));
  const edge = (a, b, ia) => {
    for (let k = 0; k < 7; k++) {
      const m = (a + b) / 2;
      if (f.inside(m, v) === ia) a = m;
      else b = m;
    }
    return (a + b) / 2;
  };
  let prev = f.inside(u0, v),
    pu = u0,
    start = prev ? u0 : 0;
  for (let i = 1; i <= n; i++) {
    const u = lerp(u0, u1, i / n),
      cur = f.inside(u, v);
    if (cur !== prev) {
      const e = edge(pu, u, prev);
      if (cur) start = e;
      else out.push([start, e]);
    }
    prev = cur;
    pu = u;
  }
  if (prev) out.push([start, u1]);
  return out;
}

/* 
                                                                                                                  
                           
 */
export function lay(g, f, o = {}) {
  const R = o.R || rng(o.seed || 7),
    C = o.course || 0.42,
    vary = o.vary ?? 0.25,
    [a0, a1] = o.aspect || [1.3, 2.8];
  const [d0, d1] = o.depth || [0.04, 0.09],
    gap = o.gap ?? 0.012,
    kind = o.kind ?? K.ASH,
    rough = o.rough ?? 1;
  const u0 = o.u0 ?? f.u0,
    u1 = o.u1 ?? f.u1,
    v0 = o.v0 ?? f.v0,
    v1 = o.v1 ?? f.v1,
    step = o.step || 0.35;
  let n = 0,
    row = 0;
  //
  const rows = [];
  if (o.rows) rows.push(...o.rows);
  else {
    let v = o.from ?? v1;
    const down = o.down !== false;
    if (down) {
      while (v > v0 + 0.05) {
        let h = (o.courseAt ? o.courseAt(v) : C) * (1 + R.s(vary));
        if (v - h < v0 + h * 0.4 && o.fit) h = v - v0;
        rows.push([v - h, v]);
        v -= h;
      }
    } else {
      v = v0;
      while (v < v1 - 0.05) {
        let h = (o.courseAt ? o.courseAt(v) : C) * (1 + R.s(vary));
        if (v + h > v1 - h * 0.4) h = v1 - v;
        rows.push([v, v + h]);
        v += h;
      }
    }
  }
  for (const [va, vb] of rows) {
    row++;
    const h = vb - va,
      vm = (va + vb) / 2;
    const S = spans(f, vm, u0, u1, step);
    if (!S.length) continue;
    const lo = f.solid ? S : spans(f, va + h * 0.08, u0, u1, step),
      hi = f.solid ? S : spans(f, vb - h * 0.08, u0, u1, step);
    const rowTone = R.s(o.rowTone ?? 0.06);
    const near = (L, x, k) => {
      let b = null,
        bd = h * 2.2;
      for (const s of L) {
        const d = Math.abs(s[k] - x);
        if (d < bd) {
          bd = d;
          b = s[k];
        }
      }
      return b;
    };
    for (const [sa, sb] of S) {
      const W = sb - sa;
      if (W < 0.08) continue;
      //
      const slant = (x, k) => {
        if (f.solid || (k ? x > u1 - 1e-3 && !f.spans : x < u0 + 1e-3 && !f.spans)) return 0;
        const a = near(lo, x, k),
          b = near(hi, x, k);
        return a === null || b === null ? 0 : clamp((b - a) / (h * 0.84), -2.5, 2.5);
      };
      const sl = slant(sa, 0),
        sr = slant(sb, 1);
      //
      const ls = [];
      let t = 0;
      const first = o.quoin ? (row % 2 ? o.quoin[0] : o.quoin[1]) : 0;
      if (first && W > first * 2.5) {
        ls.push(first);
        t += first;
      }
      const last = o.quoin && W > first * 2.5 ? (row % 2 ? o.quoin[1] : o.quoin[0]) : 0;
      while (t < W - last - h * a0 * 0.6) {
        const l = h * (R() < (o.headers ?? 0.18) ? R.r(0.85, 1.2) : R.r(a0, a1));
        ls.push(l);
        t += l;
      }
      if (!ls.length) {
        ls.push(W - last);
        t = W - last;
      }
      const k = (W - last) / t;
      for (let i = 0; i < ls.length; i++) ls[i] *= k;
      if (last) ls.push(last);
      let u = sa;
      ls.forEach((l, i) => {
        const uc = u + l / 2;
        u += l;
        const q = o.quoin && (i === 0 || i === ls.length - 1) && W > first * 2.5;
        const emit = (cu, cv, hu, hv) => {
          const fix = o.fix ? o.fix(cu, cv) : 0;
          let tone = clamp(
            0.5 +
              rowTone +
              R.s(o.spread ?? 0.2) +
              (R() < 0.05 ? R.s(0.25) : 0) +
              (o.tone ? o.tone(cu, cv) : 0) +
              (q ? 0.06 : 0),
            0.02,
            0.98,
          );
          const at = {
            tone,
            hue: clamp(R() * 0.8 + 0.2 * n2(cu * 0.2, cv * 0.2, 3)),
            kind: fix ? K.FIX : q ? (o.quoinKind ?? K.DRESS) : kind,
            rough: fix ? 0.5 : q ? rough * 0.7 : rough * R.r(0.7, 1.3),
            seed: R(),
            sl: i === 0 ? sl : 0,
            sr: i === ls.length - 1 ? sr : 0,
          };
          if (o.jit) at.rot = R.s(o.jit);
          if (o.each && o.each(cu, cv, hu, hv, at) === false) return;
          const d = lerp(d0, d1, R()) * (q ? 1.15 : 1) * (fix ? 0.7 : 1) * (at.dk || 1);
          stone(g, f, cu, cv, Math.max(0.03, hu - gap), Math.max(0.03, hv - gap), d, at);
          n++;
        };
        if (o.split && !q && h > 0.3 && l > 0.5 && R() < o.split && !(i === 0 && sl) && !(i === ls.length - 1 && sr)) {
          const m = va + h * R.r(0.4, 0.6);
          emit(uc, (va + m) / 2, l / 2, (m - va) / 2);
          const x = uc - l / 2 + l * R.r(0.35, 0.65);
          emit((uc - l / 2 + x) / 2, (m + vb) / 2, (x - uc + l / 2) / 2, (vb - m) / 2);
          emit((x + uc + l / 2) / 2, (m + vb) / 2, (uc + l / 2 - x) / 2, (vb - m) / 2);
        } else emit(uc, vm, l / 2, h / 2);
      });
    }
  }
  return n;
}

/* 
                                                                                                    
                                           
 */
export function ring(g, f, cu, cv, r, t, o = {}) {
  const R = o.R || rng(3),
    a0 = o.a0 ?? 0,
    a1 = o.a1 ?? Math.PI,
    ry = o.ry ?? r;
  const arc = (a1 - a0) * (r + t / 2);
  let n = Math.max(5, Math.round(arc / (o.w || 0.45)));
  if (n % 2 === 0) n++;
  const pt = (a, d) => {
    const c = Math.cos(a),
      s = Math.sin(a);
    const nx = c / r,
      ny = s / ry,
      l = Math.hypot(nx, ny);
    return [cu + r * c + (nx / l) * d, cv + ry * s + (ny / l) * d];
  };
  for (let i = 0; i < n; i++) {
    const A = lerp(a0, a1, i / n),
      B = lerp(a0, a1, (i + 1) / n),
      mid = i === n >> 1 && o.key !== false;
    const th = t * (mid ? o.keyK || 1.18 : o.alt ? (i % 2 ? o.alt : 1) : 1);
    const i0 = pt(A, 0),
      i1 = pt(B, 0),
      o0 = pt(A, th),
      o1 = pt(B, th);
    const ci = [(i0[0] + i1[0]) / 2, (i0[1] + i1[1]) / 2],
      co = [(o0[0] + o1[0]) / 2, (o0[1] + o1[1]) / 2];
    const c = [(ci[0] + co[0]) / 2, (ci[1] + co[1]) / 2];
    if (o.keep && !o.keep(c[0], c[1])) continue;
    const wi = Math.hypot(i1[0] - i0[0], i1[1] - i0[1]) / 2,
      wo = Math.hypot(o1[0] - o0[0], o1[1] - o0[1]) / 2,
      hh = Math.hypot(co[0] - ci[0], co[1] - ci[1]) / 2;
    const wm = (wi + wo) / 2;
    //
    const rot = Math.atan2(co[1] - ci[1], co[0] - ci[0]) - Math.PI / 2;
    const gap = o.gap ?? 0.01;
    stone(g, f, c[0], c[1], wm - gap, hh, (o.d || 0.12) * (mid ? 1.5 : R.r(0.9, 1.1)), {
      rot,
      taper: (wo - wi) / 2 / wm,
      kind: o.kind ?? K.VOUS,
      tone: clamp((o.tone ?? 0.62) + R.s(0.1)),
      hue: R(),
      rough: o.rough ?? 0.6,
      seed: R(),
      ...(o.q || {}),
    });
  }
  return n;
}
