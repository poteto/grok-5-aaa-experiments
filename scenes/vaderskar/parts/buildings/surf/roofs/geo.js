import { hookState } from '../../core/hooks.js';
import { toCol, scale3, clamp, smooth, lerp, norm, VF } from '../../core/geo.js';
import { lookOf, wxOf, HOUSES, SHEETS, CAPW, sheetPlan } from './look.js';
import { profile, seat, buttY, tileZ, turned, formOf, FORMS, rib, TS, hu, rnd, seedOf } from './shape.js';

const KINDS = new Set(['tile', 'seam', 'corr', 'felt']);
const GEO = 0,
  DRAWN = 1,
  CAP = 2;
const opt = () => (hookState.options && hookState.options.roofs) || {};

const SAMPLES = new Map();
function samples(form, fine) {
  const key = form * 2 + (fine ? 1 : 0);
  if (SAMPLES.has(key)) return SAMPLES.get(key);
  const [n, t, c] = FORMS[form],
    r = c - t,
    d = 1 - c;
  const one =
    n > 1
      ? fine
        ? [0, t * 0.5, t, t + r * 0.6, c, c + d * 0.45]
        : [0, t, t + r * 0.65, c]
      : fine
        ? [0, t * 0.3, t * 0.62, t, t + r * 0.33, t + r * 0.62, t + r * 0.83, c, c + d * 0.35, c + d * 0.68]
        : [0, t * 0.4, t, t + r * 0.52, t + r * 0.8, c, c + d * 0.5];
  const out = [];
  for (let k = 0; k < n; k++) for (const f of one) out.push((k + f) / n);
  out.push(1);
  SAMPLES.set(key, out);
  return out;
}

const RIBBED = { 'boathouse-red': [0.11, 0.009] };
const keyOf = (s) => {
  let h = 7;
  for (const ch of String(s)) h = hu(h ^ ch.charCodeAt(0));
  return h;
};
export const OVER = 0.05;

function tiles(g, I) {
  const { h, nx, ny, pw, ch, waves, sag, P, o } = I;
  const S = seat(P, P.rf.old),
    T = S.T;
  const fine = P.rf.dist < 26 || opt().fine;
  const fs = samples(S.form, fine),
    K = fs.length,
    form = S.form,
    lift = S.lift;
  const sec = (t, f, v) => profile(turned(f, v, T[t + 4], pw), form);
  const edge = (t, j, f) => buttY(S, t, j, f, sec(t, f, 0));
  const e = 0.03 / waves;
  if (o.clip) I.sheet(0.0, DRAWN);
  const yb = new Float32Array(K),
    zb = new Float32Array(K),
    yt = new Float32Array(K),
    zt = new Float32Array(K),
    nxs = new Float32Array(K);
  const per = (K - 1) / waves,
    keepB = fs.map((f, k) => fine || k === K - 1 || (waves > 1 ? k % per !== 2 : [0, 2, 3, 5].includes(k)));
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x0 = i * pw,
        y0 = j * ch;
      if (
        o.clip &&
        !(
          I.inside(x0, y0 + 0.05) &&
          I.inside(x0 + pw, y0 + 0.05) &&
          I.inside(x0, y0 + ch - 0.01) &&
          I.inside(x0 + pw, y0 + ch - 0.01)
        )
      )
        continue;
      const t = (j * nx + i) * TS,
        kd = (S.dep0 * T[t + 5]) / pw;
      let s0 = sag(x0 + pw / 2, y0);
      const s1 = sag(x0 + pw / 2, y0 + ch);
      if (j === 0) s0 = Math.max(s0, 0.02 - tileZ(S, t, 0.4, 0, 0));
      const b = g.nv;
      for (let k = 0; k < K; k++) {
        const f = fs[k],
          ff = Math.min(f, 0.9999),
          x = x0 + f * pw;
        let y = edge(t, j, ff) - (j === 0 ? OVER : 0);
        let top = h;
        if (j < ny - 1) top = edge(t + nx * TS, j + 1, ff) + 0.02;
        yb[k] = y;
        yt[k] = top;
        const v0 = (y - y0) / ch,
          v1 = (top - y0) / ch,
          g0 = turned(ff, v0, T[t + 4], pw),
          g1 = turned(ff, v1, T[t + 4], pw);
        zb[k] = tileZ(S, t, ff, v0, profile(g0, form)) + s0;
        zt[k] = tileZ(S, t, ff, v1, profile(g1, form)) + s1;
        nxs[k] = (-(profile(g0 + e, form) - profile(g0 - e, form)) / (2 * e)) * kd;
        const ux = x0 + 0.006 + f * (pw - 0.012),
          ua = y + (j === 0 ? OVER : 0) + 0.01,
          ub = j < ny - 1 ? top - 0.03 : h;
        const u0 = j === 0 ? ua - OVER : ua,
          u1 = j < ny - 1 ? ub + ((ub - u0) / Math.max(top - 0.02 - y, 0.05)) * 0.02 : ub;
        g.vert(x, y, zb[k], nxs[k], lift / ch, 1, ux, u0);
        g.vert(x, top, zt[k], nxs[k], lift / ch, 1, ux, u1);
      }
      for (let k = 0; k < K - 1; k++) g.quadI(b + k * 2, b + k * 2 + 2, b + k * 2 + 3, b + k * 2 + 1);
      g.aux = 1;
      let c = g.nv,
        n = 0;
      for (let k = 0; k < K; k++) {
        if (j > 0 && !keepB[k]) continue;
        const x = x0 + fs[k] * pw,
          v = Math.max(yb[k], y0 - 0.06) + 0.03;
        let lo = zb[k] - 0.016;
        if (j > 0) {
          const u = t - nx * TS,
            ff = Math.min(fs[k], 0.9999),
            vb = (yb[k] - y0 + ch) / ch;
          lo = Math.min(zb[k] - 0.004, tileZ(S, u, ff, vb, sec(u, ff, vb)) + s0 - (fine ? 0.003 : 0.012));
        }
        g.x2 = 0;
        g.vert(x, yb[k], zb[k], nxs[k] * 0.3, -1, 0.7, x, v);
        g.x2 = j === 0 ? 0.3 : 1;
        g.vert(x, yb[k], lo, nxs[k] * 0.25, -1, 0.3, x, v + 0.03);
        n++;
      }
      for (let k = 0; k < n - 1; k++) g.quadI(c + k * 2, c + k * 2 + 1, c + k * 2 + 3, c + k * 2 + 2);
      if (j === 0) {
        c = g.nv;
        g.x2 = 0.8;
        for (let k = 0; k < K; k++) {
          const x = x0 + fs[k] * pw;
          g.vert(x, yb[k] + 0.006, zb[k] - 0.016, 0, 0, -1, x, 0.05);
          g.vert(x, 0.04, zb[k] - 0.03, 0, 0, -1, x, 0.1);
        }
        for (let k = 0; k < K - 1; k++) g.quadI(c + k * 2, c + k * 2 + 1, c + k * 2 + 3, c + k * 2 + 2);
      }
      if (i < nx - 1) {
        const x = x0 + pw,
          k = K - 1,
          u = t + TS;
        const yn = edge(u, j, 0) - (j === 0 ? OVER : 0),
          zn = tileZ(S, u, 0, (yn - y0) / ch, sec(u, 0, 0)) + s0;
        const zm = tileZ(S, u, 0, (yt[k] - y0) / ch, sec(u, 0, (yt[k] - y0) / ch)) + s1;
        const step = Math.max(Math.abs(zn - zb[k]), Math.abs(zm - zt[k]));
        if (T[t + 7] > 0 || T[u + 7] > 0 || step > (fine ? 0.0015 : 0.006)) {
          const dz = Math.max(0.012, step + 0.006),
            sg = zn + zm > zb[k] + zt[k] ? -1 : 1;
          g.aux = 0.5;
          g.x2 = 0.3;
          const ya = Math.max(yb[k], yn) + 0.002,
            za = Math.max(zb[k], zn),
            zc = Math.max(zt[k], zm);
          c = g.nv;
          g.vert(x, ya, za, sg * 0.4, 0, 1, x - 0.02, yb[k] + 0.03);
          g.vert(x, ya, za - dz, sg * 0.4, 0, 1, x - 0.02, yb[k] + 0.03);
          g.vert(x, yt[k], zc - dz, sg * 0.4, 0, 1, x - 0.02, yt[k] - 0.05);
          g.vert(x, yt[k], zc, sg * 0.4, 0, 1, x - 0.02, yt[k] - 0.05);
          if (sg > 0) g.quadI(c, c + 1, c + 2, c + 3);
          else g.quadI(c, c + 3, c + 2, c + 1);
        }
      }
      g.aux = 0;
      g.x2 = 0;
    }
  if (!o.clip) {
    g.ao = 0.6;
    I.sheet(-0.02, DRAWN, o.sag ? 6 : 1);
    g.ao = 1;
  }
}

function strip(g, a, b, c, d, n, uv, w0 = 0, w1 = 0) {
  const e = [(b[0] - a[0]) * 0, 0, 0];
  const ux = b[0] - a[0],
    uy = b[1] - a[1],
    uz = b[2] - a[2],
    vx = c[0] - a[0],
    vy = c[1] - a[1],
    vz = c[2] - a[2];
  e[0] = uy * vz - uz * vy;
  e[1] = uz * vx - ux * vz;
  e[2] = ux * vy - uy * vx;
  const fw = e[0] * n[0] + e[1] * n[1] + e[2] * n[2] >= 0,
    i = g.nv;
  [a, b, c, d].forEach((p, k) => {
    g.x2 = k < 2 ? w0 : w1;
    g.vert(p[0], p[1], p[2], n[0], n[1], n[2], uv[k][0], uv[k][1]);
  });
  g.x2 = 0;
  if (fw) g.quadI(i, i + 1, i + 2, i + 3);
  else g.quadI(i, i + 3, i + 2, i + 1);
}

function seams(g, I) {
  const { w, h, nx, pw, dep, sag, o, kind } = I;
  I.sheet(0.004, GEO, o.sag ? Math.max(2, Math.ceil(w / 1.2)) : 1);
  const felt = kind === 'felt',
    n = o.sag ? 4 : 1;
  for (let i = 1; i < nx; i++) {
    const x = i * pw;
    let ya = 0,
      yb = h;
    if (o.clip) {
      const Q = I.clipPoly([
        [x - 0.01, 0],
        [x + 0.01, 0],
        [x + 0.01, h],
        [x - 0.01, h],
      ]);
      if (Q.length < 3) continue;
      ya = Math.min(...Q.map((p) => p[1]));
      yb = Math.max(...Q.map((p) => p[1]));
    }
    g.aux = 0.5;
    for (let k = 0; k < n; k++) {
      const a = lerp(ya, yb, k / n),
        b = lerp(ya, yb, (k + 1) / n),
        za = sag(x, a),
        zb = sag(x, b);
      const uv = [
        [x, a],
        [x, b],
        [x, b],
        [x, a],
      ];
      if (felt) {
        strip(
          g,
          [x - 0.035, a, za],
          [x - 0.035, b, zb],
          [x, b, zb + 0.03],
          [x, a, za + 0.03],
          norm([-0.65, 0, 0.75]),
          uv,
          0.6,
          0,
        );
        strip(
          g,
          [x + 0.035, a, za],
          [x + 0.035, b, zb],
          [x, b, zb + 0.03],
          [x, a, za + 0.03],
          norm([0.65, 0, 0.75]),
          uv,
          0.6,
          0,
        );
      } else {
        const hw = 0.005,
          fw = 0.009,
          z1 = dep - 0.012;
        strip(g, [x - hw, a, za], [x - hw, b, zb], [x - hw, b, zb + z1], [x - hw, a, za + z1], [-1, 0, 0], uv, 1, 0.3);
        strip(g, [x + hw, a, za], [x + hw, b, zb], [x + hw, b, zb + z1], [x + hw, a, za + z1], [1, 0, 0], uv, 1, 0.3);
        strip(
          g,
          [x - hw, a, za + z1],
          [x - hw, b, zb + z1],
          [x - fw, b, zb + dep],
          [x - fw, a, za + dep],
          norm([-1, 0, 0.3]),
          uv,
          0.2,
          0,
        );
        strip(
          g,
          [x + hw, a, za + z1],
          [x + hw, b, zb + z1],
          [x + fw, b, zb + dep],
          [x + fw, a, za + dep],
          norm([1, 0, 0.3]),
          uv,
          0.2,
          0,
        );
        strip(
          g,
          [x - fw, a, za + dep],
          [x - fw, b, zb + dep],
          [x + fw, b, zb + dep],
          [x + fw, a, za + dep],
          [0, 0, 1],
          uv,
        );
        if (k === 0)
          I.face(
            g,
            [
              [x - fw, a, za],
              [x + fw, a, za],
              [x + fw, a, za + dep],
              [x - fw, a, za + dep],
            ],
            [0, -1, 0],
            [
              [x, 0.02],
              [x, 0.02],
              [x, 0.02],
              [x, 0.02],
            ],
          );
      }
    }
    g.aux = 0;
  }
}

function corrugate(g, I) {
  const { w, h, pw, dep, sag, o } = I;
  const n = Math.round(w / pw) * 4,
    m = o.sag ? 3 : 1;
  const b = g.nv;
  for (let i = 0; i <= n; i++) {
    const x = (w * i) / n,
      a = (x / pw) * Math.PI * 2,
      z = (0.5 + 0.5 * Math.cos(a)) * dep,
      nx = (Math.sin(a) * dep * Math.PI) / pw;
    for (let j = 0; j <= m; j++) {
      const y = (h * j) / m;
      g.vert(x, y, z + sag(x, y), nx, 0, 1, x, y);
    }
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const q = b + i * (m + 1) + j;
      g.quadI(q, q + m + 1, q + m + 2, q + 1);
    }
}

function ribbed(g, I, pw, dep) {
  const { w, h, sag, o } = I,
    n = Math.round(w / pw),
    m = o.sag ? 3 : 1;
  const fs = [0, 0.12, 0.3, 0.7, 0.88];
  const b = g.nv,
    K = n * fs.length;
  for (let i = 0; i <= K; i++) {
    const f = (Math.floor(i / 5) + fs[i % 5]) / n,
      x = w * f,
      u = x / pw,
      z = rib(u) * dep;
    const nx = ((-(rib(u + 0.04) - rib(u - 0.04)) / 0.08) * dep) / pw;
    for (let j = 0; j <= m; j++) {
      const y = (h * j) / m;
      g.vert(x, y, z + sag(x, y), nx, 0, 1, x, y);
    }
  }
  for (let i = 0; i < K; i++)
    for (let j = 0; j < m; j++) {
      const q = b + i * (m + 1) + j;
      g.quadI(q, q + m + 1, q + m + 2, q + 1);
    }
}

function built(g, I, pw, dep) {
  const { w, h, sag } = I,
    n = Math.round(w / pw),
    m = 4,
    L = sheetPlan(w, h, pw),
    over = 0.08,
    deep = 1.8;
  const fs = [0, 0.12, 0.3, 0.7, 0.88],
    K = n * fs.length;
  const lift = (x) => {
    const s = Math.floor(x / L.sw + 1e-6),
      f = x - s * L.sw;
    return s > 0 && f < pw * 0.25 ? 0.004 : 0;
  };
  const yAt = (j) => (j === 0 ? -over : j === 1 ? 0.3 : (h * (j - 1)) / (m - 1));
  const up = (x, y) => Math.max(sag(x, Math.max(y, 0)) + 0.006, 0.012 - Math.max(y, 0) * 0.2);
  const b = g.nv;
  for (let i = 0; i <= K; i++) {
    const x = (w * (Math.floor(i / 5) + fs[i % 5])) / n,
      u = x / pw,
      z = rib(u) * dep + lift(x);
    const nx = ((-(rib(u + 0.04) - rib(u - 0.04)) / 0.08) * dep) / pw;
    for (let j = 0; j <= m; j++) {
      const y = yAt(j);
      g.vert(x, y, z * (j === 0 ? deep : 1) + up(x, y), nx, 0, 1, x, y);
    }
  }
  for (let i = 0; i < K; i++)
    for (let j = 0; j < m; j++) {
      const q = b + i * (m + 1) + j;
      g.quadI(q, q + m + 1, q + m + 2, q + 1);
    }
  g.aux = 1;
  for (let i = 0; i < K; i++) {
    const xa = (w * (Math.floor(i / 5) + fs[i % 5])) / n,
      xb = (w * (Math.floor((i + 1) / 5) + fs[(i + 1) % 5])) / n;
    const ta = rib(xa / pw) * dep * deep + up(xa, 0),
      tb = rib(xb / pw) * dep * deep + up(xb, 0);
    strip(
      g,
      [xa, -over, ta],
      [xb, -over, tb],
      [xb, -over, tb - 0.01],
      [xa, -over, ta - 0.01],
      [0, -1, 0.3],
      [
        [xa, 0.05],
        [xb, 0.05],
        [xb, 0.05],
        [xa, 0.05],
      ],
      0,
      0.3,
    );
    g.aux = 0.5;
    strip(
      g,
      [xa, -0.03, ta],
      [xb, -0.03, tb],
      [xb, -0.03, sag(xb, 0) - 0.012],
      [xa, -0.03, sag(xa, 0) - 0.012],
      [0, -1, 0.2],
      [
        [xa, 0.05],
        [xb, 0.05],
        [xb, 0.05],
        [xa, 0.05],
      ],
      0.6,
      1,
    );
    g.aux = 1;
  }
  g.aux = 0;
}

function boards(g, I, P0, dip) {
  const { xa, xb, W, zc, yR, k, lod } = I;
  const n = lod === 0 ? Math.max(1, Math.round(W / 3)) : 1,
    reach = 0.14,
    top = 0.065;
  g.aux = 0;
  g.x2 = 0;
  g.age = Math.max(g.age, 0.7);
  for (const s of [1, -1])
    for (let i = 0; i < n; i++) {
      const a = xa + (W * i) / n - (i ? 0 : 0.02),
        b = xa + (W * (i + 1)) / n + (i === n - 1 ? 0.02 : 0);
      const r = rnd(i, s + 3, seedOf(P0.seed), 760);
      g.use('wood', scale3([0.13, 0.105, 0.085], 0.85 + 0.3 * r), 0.85, 0.4);
      g.x1 = r;
      const d = (dip(a) + dip(b)) / 2,
        c = Math.hypot(1, k),
        z = reach / c,
        y = yR + top - d - (z * k) / 2;
      const up = s > 0 ? 0.012 : 0;
      g.beam([a, y + up, zc + s * (z / 2 - 0.005)], [b, y + up, zc + s * (z / 2 - 0.005)], reach + 0.02, 0.028, [
        0,
        1,
        s * k,
      ]);
    }
}

export const around = {
  slope(next, g, o) {
    if (wxOf(opt()) > 0 && !opt().off && o && (o.kind || 'tile') === 'tile') {
      const H = HOUSES[(g.house && g.house.P && g.house.P.id) || (g.obj && g.obj.name)];
      if (H && H.waves && (o.waves || 2) !== H.waves) return next(g, { ...o, waves: H.waves });
    }
    return next(g, o);
  },
  covering(next, g, I) {
    if (!KINDS.has(I.kind) || opt().off) return next(g, I);
    const H = g.house || {},
      plan = H.P || {};
    const old = Math.min(1.3, (H.info && H.info.weather) || (g.obj && g.obj.o && g.obj.o.weather) || 0);
    const name = plan.id || (g.obj && g.obj.name),
      key = name ? keyOf(name) : seedOf(I.P.seed);
    const rf = (I.P.rf = { dist: plan.dist ?? 30, old, name, key, ...(I.o.rf || {}) });
    const { kind, lod, dep, o } = I;
    const wx = wxOf(opt());
    if (wx > 0 && kind === 'tile') {
      rf.wx = wx;
      rf.look = lookOf(name, key, I.age, old, I.o.lichen ?? -1);
      if (rf.look.form != null && rf.form == null && FORMS[rf.look.form][0] > 1 === I.waves > 1.5)
        rf.form = rf.look.form;
    }
    if (kind === 'tile' && rf.form == null) rf.form = formOf(I.waves, key);
    if (kind === 'seam' && !rf.rib && RIBBED[name]) rf.rib = RIBBED[name];
    if (wx > 0 && rf.rib && SHEETS[name] && !I.o.clip) {
      rf.wx = wx;
      rf.sheets = SHEETS[name];
    }
    if (rf.rib) rf.rib = [I.w / Math.max(1, Math.round(I.w / rf.rib[0])), rf.rib[1]];
    g.x2 = 0;
    g.aux = 0;
    g.ao = 1;
    g.mode = GEO;
    g.uo = 0;
    g.vo = 0;
    if (kind === 'tile') {
      if (lod === 0 && !opt().flat) tiles(g, I);
      else I.sheet(dep * 0.5 + 0.012, DRAWN);
    } else if (rf.rib) {
      if (lod === 0 && !o.clip && !opt().flat) (rf.sheets ? built : ribbed)(g, I, rf.rib[0], rf.rib[1]);
      else I.sheet(rf.rib[1] * 0.5, DRAWN);
    } else if (kind === 'seam' || (kind === 'felt' && o.battens)) {
      if (lod === 0) seams(g, I);
      else I.sheet(0.005, DRAWN);
    } else if (kind === 'corr' && lod === 0 && !o.clip) corrugate(g, I);
    else I.sheet(dep * 0.5, DRAWN);
    g.x2 = 0;
  },
  ridge(next, g, I) {
    const { o, kind, xa, xb, W, zc, yR, k, slopes, lod, face } = I;
    if (!KINDS.has(kind) || opt().off || !slopes.length) return next(g, I);
    const P0 = g.panels[slopes[0].id - 1];
    if (!P0 || !P0.rf) return next(g, I);
    const age = o.age ?? g.age,
      sd = seedOf(P0.seed);
    const dip = (x) =>
      (o.sag ? o.sag * Math.sin(Math.PI * clamp((x - xa) / W)) : 0) +
      (o.noBarge0 ? 0.16 * (1 - smooth(0, 0.5, x - xa)) : 0) +
      (o.noBarge1 ? 0.16 * (1 - smooth(0, 0.5, xb - x)) : 0);
    g.age = age;
    g.panel = 0;
    g.x2 = 0;
    g.mode = GEO;
    g.ao = 1;
    const rc = toCol(o.ridgeCol || o.col || P0.col);
    if (kind !== 'tile' && P0.rf.sheets) {
      g.use('metal', rc, 0.45, P0.metal || 0);
      const c = Math.hypot(1, k),
        z = CAPW / c,
        n = lod < 2 ? 6 : 1,
        dep = P0.rf.rib[1];
      for (const s of [1, -1]) {
        const S2 = slopes.find((q) => q.side === s) || slopes[0];
        g.panel = S2.id;
        g.mode = CAP;
        const at = (x, zz, up) => [x, yR - zz * k - dip(x) * 0.95 + up, zc + s * zz];
        const hi = (dep + 0.012) * c;
        for (let i = 0; i < n; i++) {
          const a = xa + (W * i) / n,
            b = xa + (W * (i + 1)) / n;
          g.aux = 0;
          g.x2 = 0;
          face(
            g,
            [at(a, 0, hi + 0.012), at(b, 0, hi + 0.012), at(b, 0.03, hi + 0.008), at(a, 0.03, hi + 0.008)],
            norm([0, 1, s * (k + 0.15)]),
          );
          face(
            g,
            [at(a, 0.03, hi + 0.008), at(b, 0.03, hi + 0.008), at(b, z, hi + 0.008), at(a, z, hi + 0.008)],
            norm([0, 1, s * k]),
          );
          g.aux = 1;
          face(
            g,
            [at(a, z, hi + 0.008), at(b, z, hi + 0.008), at(b, z + 0.006, hi - 0.014), at(a, z + 0.006, hi - 0.014)],
            norm([0, 0.2, s]),
          );
        }
      }
      g.panel = 0;
      g.mode = 0;
      g.aux = 0;
      return;
    }
    if (kind !== 'tile') {
      if (!o.weather || kind === 'felt') return next(g, I);
      g.use(kind === 'felt' ? 'felt' : 'metal', rc, 0.45, P0.metal || 0);
      const n = o.sag && lod < 2 ? 4 : 1;
      for (const s of [1, -1]) {
        const S2 = slopes.find((q) => q.side === s) || slopes[0];
        g.panel = S2.id;
        g.mode = CAP;
        for (let i = 0; i < n; i++) {
          const a = xa + (W * i) / n,
            b = xa + (W * (i + 1)) / n,
            da = dip(a) * 0.9,
            db = dip(b) * 0.9;
          face(
            g,
            [
              [a, yR + 0.05 - da, zc],
              [b, yR + 0.05 - db, zc],
              [b, yR + 0.04 - 0.16 * k - db, zc + s * 0.16],
              [a, yR + 0.04 - 0.16 * k - da, zc + s * 0.16],
            ],
            norm([0, 1, s * k]),
          );
        }
      }
      g.panel = 0;
      g.mode = 0;
      return;
    }
    const look = P0.rf.wx >= 0.5 && P0.rf.look;
    if (look && look.ridge === 'wood') {
      boards(g, I, P0, dip);
      return;
    }
    g.use('tile', scale3(rc, 0.95), 0.8, 1);
    if (o.ridgeCol) g.x2 = 1;
    const rr = 0.12,
      yc = (x) => yR - 0.02 - dip(x);
    const seg = lod === 0 ? 8 : 4,
      A = 1.7;
    const nseg = Math.max(1, Math.round(W / 0.4)),
      segL = W / nseg;
    let ua = 0,
      uk = 0;
    const arc = (x, rad, y0, dz = 0) => {
      const b = g.nv,
        u = look ? (uk + (x - ua) / segL) * 0.4 : x;
      for (let i = 0; i <= seg; i++) {
        const a = lerp(-A, A, i / seg),
          c = Math.cos(a),
          sn = Math.sin(a);
        g.vert(x, y0 + c * rad, zc + dz + sn * rad * 1.15, 0, c, sn, u, a * rr);
      }
      return b;
    };
    if (look) ua = xa;
    const join = (a, b) => {
      for (let i = 0; i < seg; i++) g.quadI(a + i, a + i + 1, b + i + 1, b + i);
    };
    g.aux = 1;
    const mortar = (age > 0.45 && rnd(3, 1, sd, 700) < 0.6) || (look && look.ridge === 'pale');
    if (lod === 0) {
      const n = nseg,
        L = segL,
        rough = (0.004 + 0.01 * age) * (look ? 1.8 : 1);
      for (let i = 0; i < n; i++) {
        const r = (c) => rnd(i, 9, sd, 710 + c);
        g.x1 = r(0);
        const a = xa + L * i,
          b = a + L + 0.03;
        if (look) {
          ua = a;
          uk = i;
        }
        const j0 = (r(1) - 0.5) * rough,
          j1 = (r(2) - 0.5) * rough,
          dz = (r(3) - 0.5) * rough * 1.5;
        const y0 = yc(a) + j0,
          y1 = yc(b) + j1;
        g.ao = 0.55;
        const p0 = arc(a, rr * 0.84, y0, dz);
        g.ao = 0.95;
        const p1 = arc(a + 0.008, rr * 1.07, y0, dz);
        g.ao = 1;
        const p2 = arc(a + 0.05, rr * 1.07, lerp(y0, y1, 0.12), dz);
        const p3 = arc(a + 0.07, rr * 1.0, lerp(y0, y1, 0.17), dz);
        g.ao = 0.8;
        const p4 = arc(b, rr * 0.92, y1, dz);
        g.ao = 1;
        join(p0, p1);
        join(p1, p2);
        join(p2, p3);
        join(p3, p4);
      }
      if (mortar) {
        g.aux = 0.5;
        g.x1 = 0.5;
        const m = Math.max(2, Math.round(W / 0.1));
        for (const s of [1, -1]) {
          const b = g.nv;
          for (let i = 0; i <= m; i++) {
            const x = xa + 0.02 + ((W - 0.04) * i) / m,
              y0 = yc(x);
            const lump = rnd(i, s + 5, sd, 730),
              gone = rnd(i >> 2, s + 5, sd, 731) < 0.25 * age;
            const out = gone ? -0.025 : 0.0 + 0.01 * lump;
            const zi = rr * 1.0,
              zo = rr * 1.1 + out * 0.5;
            g.ao = 0.6;
            g.vert(x, y0 - 0.005, zc + s * zi, 0, 0.3, s, x, 0);
            g.ao = 0.8;
            g.vert(x, y0 - 0.03 - 0.006 * lump, zc + s * (zi + 0.018 + out * 0.4), 0, 0.6, s, x, 0.04);
            g.ao = 0.8;
            g.vert(x, yR - dip(x) - zo * k - 0.03, zc + s * zo, 0, 0.8, s * 0.6, x, 0.1);
          }
          for (let i = 0; i < m; i++)
            for (let q = 0; q < 2; q++) {
              const v = b + i * 3 + q;
              if (s > 0) g.quadI(v, v + 1, v + 4, v + 3);
              else g.quadI(v, v + 3, v + 4, v + 1);
            }
        }
        g.aux = 1;
        g.ao = 1;
      }
    } else {
      const n = lod === 1 && o.sag ? 4 : 1;
      g.x1 = 0.5;
      let prev = arc(xa, rr, yc(xa));
      for (let i = 1; i <= n; i++) {
        const x = xa + (W * i) / n,
          cur = arc(x, rr, yc(x));
        join(prev, cur);
        prev = cur;
      }
    }
    for (const [x, sg] of [
      [xa, -1],
      [xb + (lod === 0 ? 0.03 : 0), 1],
    ]) {
      if (sg < 0 ? o.noBarge0 : o.noBarge1) continue;
      const Q = [],
        uv = [];
      for (let i = 0; i <= seg; i++) {
        const a = lerp(-A, A, i / seg),
          y = Math.cos(a) * rr,
          z = Math.sin(a) * rr * 1.15;
        Q.push([x, yc(x) + y, zc + z]);
        uv.push([z + x, y]);
      }
      if (mortar) g.aux = 0.5;
      face(g, Q, [sg, 0, 0], uv);
      g.aux = 1;
    }
    g.aux = 0;
    g.x2 = 0;
  },
};

export function house(g) {
  if (opt().off) return;
  const V = g.v;
  for (let k = 0; k < g.nv; k++) {
    const o = k * VF;
    if (V[o + 11] === 4 && V[o + 18] === 0 && V[o + 21] < 0.25) {
      V[o + 21] = 1;
      const u = V[o + 9];
      V[o + 9] = V[o + 10];
      V[o + 10] = u - 0.4;
    }
  }
}
