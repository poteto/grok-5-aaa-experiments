//
import { D2R, clamp, strHash, norm, sub, cross, dot, mad } from './kit.js';

const val = (v, ...a) => (typeof v === 'function' ? v(...a) : v);

/*                                                                                */
export function hullOf(env) {
  const pr = env.profile,
    ship = env.ship || pr.src || {},
    R = pr.R;
  const radius = (x) => pr.radius(x);
  const lee = (pr.centre ?? 180) - 180;
  const thOf = (a) => lee + a / R / D2R,
    arcOf = (th) => (((((th - lee + 180) % 360) + 360) % 360) - 180) * D2R * R;
  const slope = (x) => (radius(x + 0.01) - radius(x - 0.01)) / 0.02;
  const H = {
    R,
    pr,
    ship,
    radius,
    thOf,
    arcOf,
    slope,
    point: (x, a, h = 0) => pr.point(x, thOf(a), h),
    normal: (x, a) => pr.normal(x, thOf(a)),
    /*                                        */
    steelHalf: (x) => {
      const [t0, t1] = env.tileSpan(x);
      if (t1 - t0 >= 359.5) return 0;
      return Math.max(0, 180 - (t1 - t0) / 2) * D2R * R;
    },
    /*                                                       */
    frame(x, th, h = 0) {
      const n = pr.normal(x, th),
        t = [0, -Math.sin(th * D2R), Math.cos(th * D2R)],
        f = cross(n, t);
      return { o: pr.point(x, th, h), x: f, y: n, z: t };
    },
    /*                                                                                     */
    patch(x, th) {
      const r = radius(x);
      return {
        r,
        at: (u, v, h = 0) => pr.point(x + u, th + v / r / D2R, h),
        n: (u, v) => pr.normal(x + u, th + v / r / D2R),
        xa: (u, v) => [x + u, arcOf(th) + (v / r) * R],
      };
    },
    openings: (ship.OPENINGS || []).map((o) => ({ ...o })),
    windows: ship.WINDOWS || [],
    fittings: (env.fittings?.length ? env.fittings : ship.FITTINGS || []).filter(
      (f) => f && f.kind !== 'site' && f.id !== 'gap',
    ),
    flaps: ship.FLAPS || pr.flaps || [],
    sag: null,
  };
  H.openDist = (o, x, th) => {
    if (ship.openingDist) return ship.openingDist(o, x, th);
    let d = ((((th - o.th) % 360) + 540) % 360) - 180;
    const c = o.corner || 0;
    const u = Math.abs(x - o.x) - (o.len / 2 - c),
      v = Math.abs(d * D2R * radius(o.x)) - (o.w / 2 - c);
    return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0) - c;
  };
  return H;
}

/*                                                                                  */
export function hullFrame(H, x, a, dx, da, F) {
  const r = H.radius(x),
    th = H.thOf(a) * D2R,
    c = Math.cos(th),
    s = Math.sin(th);
  const sl = x > H.pr.noseX - 0.02 ? H.slope(x) : 0,
    il = 1 / Math.hypot(1, sl);
  const rr = H.sag ? r + H.sag(x, a) : r;
  F.p[0] = x;
  F.p[1] = rr * c;
  F.p[2] = rr * s;
  F.n[0] = -sl * il;
  F.n[1] = c * il;
  F.n[2] = s * il;
  //
  const mx = il,
    my = sl * il * c,
    mz = sl * il * s;
  let ux = dx * Math.hypot(1, sl),
    ua = (da * r) / H.R;
  const l = Math.hypot(ux, ua) || 1;
  ux /= l;
  ua /= l;
  F.t[0] = mx * ux;
  F.t[1] = my * ux - s * ua;
  F.t[2] = mz * ux + c * ua;
  //
  const n = F.n,
    t = F.t;
  F.b[0] = n[1] * t[2] - n[2] * t[1];
  F.b[1] = n[2] * t[0] - n[0] * t[2];
  F.b[2] = n[0] * t[1] - n[1] * t[0];
  return F;
}

//
function table(code, name) {
  const m = code.match(new RegExp(`const\\s+${name}\\s*:[^=]*=\\s*array<[^>]*>\\s*\\(([\\s\\S]*?)\\)\\s*;`));
  if (!m) return null;
  return [...m[1].matchAll(/vec4f?\s*\(([^)]*)\)/g)].map((q) => q[1].split(',').map(Number));
}
const konst = (code, name) => {
  const m = code.match(new RegExp(`const\\s+${name}\\s*(?::\\s*f32\\s*)?=\\s*([-\\d.e]+)`));
  return m ? +m[1] : undefined;
};

/*                                                                                                           */
function fromExport(L, H) {
  if (!L) return null;
  const out = [];
  const pt = (p) =>
    Array.isArray(p) || ArrayBuffer.isView(p)
      ? [p[0], p[1]]
      : p.th !== undefined && p.arc === undefined && p.a === undefined
        ? [p.x, H.arcOf(p.th)]
        : [p.x, p.arc ?? p.a ?? p.y ?? p.u];
  const kindOf = (w, d) => {
    const k = String(w.kind || w.type || d || '');
    return /gore|nose|tier/.test(k)
      ? 'gore'
      : /joint|stack/.test(k) || w.joint
        ? 'joint'
        : /seam|long|clos|axial/.test(k)
          ? 'seam'
          : 'ring';
  };
  const one = (w, d) => {
    if (typeof w === 'number') {
      if (d === 'ring') out.push({ kind: 'ring', ring: w });
      return;
    }
    if (Array.isArray(w) && w.length >= 2 && Array.isArray(w[0])) w = { pts: w };
    const str = w.strength ?? w.str;
    const base = {
      kind: kindOf(w, d),
      width: w.width ?? w.w,
      gain: str === undefined ? 1 : clamp(0.55 + 0.5 * str, 0.85, 1.1),
      id: w.id,
      twin: w.kind === 'dome' || !!w.twin,
    };
    if (base.width > 0.05) base.width = undefined;
    if (Array.isArray(w.arc) && Array.isArray(w.arc[0]) && w.arc.length >= 2) {
      //
      const A = w.arc,
        a = A[0],
        b = A[A.length - 1],
        l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      if (A.every((q) => Math.abs((q[0] - a[0]) * (b[1] - a[1]) - (q[1] - a[1]) * (b[0] - a[0])) / l < 1e-4)) {
        out.push({ ...base, a: [a[0], a[1]], b: [b[0], b[1]] });
        return;
      }
      for (let i = 0; i < A.length - 1; i++) out.push({ ...base, id: w.id + '/' + i, a: A[i], b: A[i + 1] });
      return;
    }
    const pts = w.pts || w.points || w.path;
    if (pts?.length >= 2) {
      for (let i = 0; i < pts.length - 1; i++) out.push({ ...base, a: pt(pts[i]), b: pt(pts[i + 1]) });
      return;
    }
    const A = w.a ?? w.from ?? w.p0 ?? w.start,
      B = w.b ?? w.to ?? w.p1 ?? w.end;
    if (A && B && typeof A === 'object') {
      out.push({ ...base, a: pt(A), b: pt(B) });
      return;
    }
    const arc = w.arc ?? w.u ?? w.y ?? (w.th !== undefined ? H.arcOf(w.th) : undefined);
    if (w.x0 !== undefined && w.x1 !== undefined && arc !== undefined) {
      out.push({ ...base, kind: w.kind ? base.kind : 'seam', a: [w.x0, arc], b: [w.x1, arc] });
      return;
    }
    if (w.x !== undefined) out.push({ ...base, ring: w.x, a0: w.a0 ?? w.u0 ?? w.y0, a1: w.a1 ?? w.u1 ?? w.y1 });
  };
  if (Array.isArray(L)) L.forEach((w) => one(w));
  else {
    for (const k of ['welds', 'paths', 'weldPaths', 'lines']) if (Array.isArray(L[k])) L[k].forEach((w) => one(w));
    if (!out.length) {
      for (const w of L.rings || []) one(w, 'ring');
      for (const w of L.seams || []) one(w, 'seam');
      for (const w of L.gores || []) one(w, 'gore');
    }
  }
  return out.length ? out : null;
}

/*                                                                        */
function fromBaked(code, H) {
  const seams = table(code, 'st_seam'),
    welds = table(code, 'st_welds');
  if (!seams || !welds) return null;
  const ring = konst(code, 'st_RING') ?? H.pr.ring,
    nose = konst(code, 'st_NOSE') ?? 12.43;
  const m0 = code.match(/\(p\.y\s*\+\s*([\d.]+)\)\s*\/\s*st_RING/);
  const x0 = m0 ? -m0[1] : H.pr.x0;
  const dbl = +(code.match(/d\s*-\s*(0\.\d+)/)?.[1] ?? 0.08);
  const out = [];
  for (let i = 1; i < welds.length; i++) {
    const [str, , , bits] = welds[i],
      wb = Math.round(bits),
      x = x0 + i * ring;
    out.push({
      kind: (wb & 15) >= 8 ? 'joint' : 'ring',
      ring: x,
      gain: clamp(0.6 + 0.45 * str, 0.8, 1.15),
      id: 'r' + i,
    });
    if (wb & 32) out.push({ kind: 'ring', ring: x + dbl, gain: 0.85, id: 'r' + i + 'b', twin: true });
  }
  for (let i = 0; i < seams.length - 1; i++)
    for (let k = 0; k < 2; k++) {
      const a = seams[i][k];
      if (!(Math.abs(a) < 20)) continue;
      out.push({ kind: 'seam', a: [x0 + i * ring, a], b: [x0 + (i + 1) * ring, a], id: `s${i}.${k}` });
    }
  const tier = +(code.match(/p\.y\s*>\s*([\d.]+)/)?.[1] ?? 0),
    pm = code.match(/select\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*up\s*\)/);
  if (tier && pm) {
    const cap = H.ship.TILE?.capX ?? 20.5;
    out.push({ kind: 'gore', ring: tier, id: 'tier' });
    [
      [nose, tier, +pm[1]],
      [tier, cap, +pm[2]],
    ].forEach(([xa, xb, p], t) => {
      for (let k = -8; k < 8; k++) {
        const a = p * 0.5 + k * p;
        if (Math.abs(a) < 7) out.push({ kind: 'gore', a: [xa, a], b: [xb, a], id: `g${t}.${k}` });
      }
    });
  }
  return out;
}

export function weldLayout(env, H, given) {
  const st = env.mods?.steel || {};
  let L = null,
    from = 'RINGS';
  if (given) {
    try {
      L = fromExport(given({ step: 4, clip: false }), H);
      if (L) from = 'd.welds';
    } catch (e) {
      console.warn('dense-steel: d.welds', e);
    }
  }
  const senv = {
    ...env,
    cfg: { ...(st.defaults || {}), ...(env.all?.steel || {}), ...(globalThis.__cfg?.steel || {}) },
  };
  for (const k of ['weldLayout', 'welds', 'weldPaths', 'layout', 'getLayout', 'LAYOUT']) {
    if (L || st[k] === undefined) continue;
    try {
      L = fromExport(val(st[k], senv, { step: 1, clip: false }), H);
    } catch (e) {
      console.warn('dense-steel: steel.' + k, e);
    }
    if (L) {
      from = 'steel.' + k;
      break;
    }
  }
  if (!L && st.wgsl && !st.legacy) {
    try {
      L = fromBaked(String(val(st.wgsl, senv)), H);
      if (L) from = 'steel tables';
    } catch (e) {
      console.warn('dense-steel:', e);
    }
  }
  if (!L)
    L = (env.rings?.length ? env.rings : H.ship.RINGS || []).map((x, i) => ({ kind: 'ring', ring: x, id: 'r' + i }));
  return {
    from,
    list: L.map((w, i) => {
      if (w.ring !== undefined) {
        const h = H.steelHalf(w.ring) + 0.03;
        return { ...w, a: [w.ring, w.a0 ?? -h], b: [w.ring, w.a1 ?? h], around: true };
      }
      return { ...w, id: w.id ?? 'w' + i, around: Math.abs(w.b[0] - w.a[0]) < Math.abs(w.b[1] - w.a[1]) };
    }),
  };
}

/*                                                                      */
export function hullRun(H, w) {
  const [x0, a0] = w.a,
    [x1, a1] = w.b,
    dx = x1 - x0,
    da = a1 - a0;
  //
  const N = Math.abs(dx) < 1e-6 || Math.max(x0, x1) < H.pr.noseX ? 1 : 32,
    T = [0];
  for (let i = 0; i < N; i++) {
    const xm = x0 + (dx * (i + 0.5)) / N,
      k = H.radius(xm) / H.R;
    T.push(T[i] + Math.hypot(dx * Math.hypot(1, xm > H.pr.noseX ? H.slope(xm) : 0), da * k) / N);
  }
  const len = T[N];
  const at = (s) => {
    if (N === 1) {
      const t = s / len;
      return [x0 + dx * t, a0 + da * t];
    }
    let i = clamp(Math.floor((s / len) * N), 0, N - 1);
    while (i > 0 && T[i] > s) i--;
    while (i < N - 1 && T[i + 1] < s) i++;
    const t = (i + (s - T[i]) / (T[i + 1] - T[i])) / N;
    return [x0 + dx * t, a0 + da * t];
  };
  return {
    ...w,
    len,
    at,
    seed: w.seed ?? strHash(w.id) & 0xffff,
    map: (s, F) => {
      const [x, a] = at(s);
      return hullFrame(H, x, a, dx, da, F);
    },
  };
}
