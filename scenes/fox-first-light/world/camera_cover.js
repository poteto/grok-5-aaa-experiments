import { DURATION, SHOTS, CUT, CAMERA_TRACK } from './layout.js';
import { COVER, redesigned } from './shots.js';
import { PLAN, cutTimes } from './camera_plan.js';
import { ACTIVE, STOCK_SHOTS } from './cam_edit.js';
import { solveOperator } from './cam_operator.js';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => ((t = clamp(t, 0, 1)), t * t * t * (t * (t * 6 - 15) + 10));
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => {
  const l = Math.hypot(...a) || 1;
  return a.map((v) => v / l);
};
const basis = (c, a) => {
  const f = norm(sub(a, c)),
    r = norm([-f[2], 0, f[0]]);
  return { f, r, u: [-r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1]] };
};
function blur(a, s) {
  if (s < 0.3) return a.slice();
  const R = Math.ceil(s * 3),
    n = a.length,
    w = [];
  let ws = 0;
  for (let k = -R; k <= R; k++) {
    w.push(Math.exp(-0.5 * (k / s) ** 2));
    ws += w[w.length - 1];
  }
  return a.map((_, i) => {
    const o = [0, 0, 0];
    for (let k = -R; k <= R; k++) {
      const v = a[clamp(i + k, 0, n - 1)],
        g = w[k + R] / ws;
      o[0] += v[0] * g;
      o[1] += v[1] * g;
      o[2] += v[2] * g;
    }
    return o;
  });
}

let source = null,
  solved = null,
  solvedFor = null;
let worldNow = null;
export function bindCoverage(fn, getWorld) {
  source = fn;
  worldNow = getWorld;
  solved = null;
}

function clutter(c, head, body, trees, reach = 16) {
  const f = [head[0] - c[0], head[2] - c[2]],
    L = Math.hypot(...f);
  f[0] /= L;
  f[1] /= L;
  let front = 0,
    back = 0,
    side = 0;
  for (const t of trees) {
    const dx = t.x - c[0],
      dz = t.z - c[2],
      d = dx * f[0] + dz * f[1];
    if (d < 0.5 || d > L + reach) continue;
    const lat = ((-dx * f[1] + dz * f[0]) * L) / d,
      r = (((t.r || 0.1) + (t.kind === 'clump' ? 0.35 : t.kind === 'leaning' ? 0.12 : 0.04)) * L) / d;
    if (r < 0.015) continue;
    const bd = body[0] - c[0],
      bz = body[2] - c[2],
      bl = ((-bd * f[1] + bz * f[0]) * L) / Math.max(0.5, bd * f[0] + bz * f[1]);
    if (d < L) {
      if (Math.abs(lat) < r + 0.35 || Math.abs(lat - bl) < r + 0.5) front += 10;
      continue;
    }
    const k = mix(1, 0.15, clamp((d - L) / reach, 0, 1));
    const g = Math.max(0, Math.abs(lat) - r),
      gb = Math.max(0, Math.abs(lat - bl) - r);
    back += k * Math.min(3, 0.4 + r * 8) * (1 - clamp(g / 0.22, 0, 1) + 0.45 * (1 - clamp(gb / 0.3, 0, 1)));
    side += k * Math.max(0, r - 0.09) * (1 - clamp((g - 0.5) / 1.2, 0, 1)) * 4;
  }
  return front + back + side;
}

function layers(c, cen, head, trees, fw, fx, gap = 0.2) {
  const f = [cen[0] - c[0], cen[2] - c[2]],
    L = Math.hypot(...f);
  f[0] /= L;
  f[1] /= L;
  const lat = (x, z) => {
    const dx = x - c[0],
      dz = z - c[2],
      d = dx * f[0] + dz * f[1];
    return [((-dx * f[1] + dz * f[0]) * L) / d, d];
  };
  const [hc] = lat(head[0], head[2]),
    sg = hc < 0 ? -1 : 1,
    mid = -fx * fw;
  let good = 0,
    bad = 0;
  for (const t of trees) {
    const [x, d] = lat(t.x, t.z),
      back = d - L;
    if (d < 1 || back > 14) continue;
    const r = (((t.r || 0.1) + (t.kind === 'clump' ? 0.3 : t.kind === 'leaning' ? 0.12 : 0)) * L) / d,
      u = x * sg,
      nose = hc * sg + 0.12,
      edge = mid + fw / 2;
    const mass = t.r > 0.06 ? Math.min(1.5, 0.6 + r * 8) : (t.h ?? 5) > 0.9 ? 0.5 : 0;
    if (!mass) continue;
    const k = back < 2 ? 1 : mix(1, 0.35, clamp((back - 4) / 10, 0, 1));
    if (u + r > (t.r > 0.06 ? -0.6 : -0.2) && u - r < nose + gap * 0.5)
      bad += k * mass * (u + r > nose - 0.4 ? 1.5 : 0.6);
    else if (u - r >= nose + gap * 0.5 && u < edge + 0.02)
      good += k * mass * clamp(0.3 + (u - r - nose - gap * 0.5) / gap, 0.3, 1) * (u > edge - 0.05 ? 0.6 : 1);
    else if (u + r <= -0.6 && u > mid - fw / 2 && t.r > 0.06) good += 0.3 * k * mass;
  }
  return Math.min(good, 1.0) - Math.max(0, good - 1.8) * 0.5 - bad;
}

function crossing(c, C, Hd, trees, HZ) {
  let s = 0;
  const near = trees.filter((t) => t.r > 0.05);
  for (let i = 0; i < C.length; i += 6) {
    const o = C[i],
      h = Hd[i],
      f = [o[0] - c[0], o[2] - c[2]],
      L = Math.hypot(...f);
    f[0] /= L;
    f[1] /= L;
    const hu =
        ((-(h[0] - c[0]) * f[1] + (h[2] - c[2]) * f[0]) * L) /
        Math.max(0.5, (h[0] - c[0]) * f[0] + (h[2] - c[2]) * f[1]),
      sg = hu < 0 ? -1 : 1;
    for (const t of near) {
      const dx = t.x - c[0],
        dz = t.z - c[2],
        d = dx * f[0] + dz * f[1];
      if (d < 0.5 || d > L + 10) continue;
      const x = (((-dx * f[1] + dz * f[0]) * L) / d) * sg,
        r = (t.r * L) / d;
      if (x + r < -0.45 || x - r > hu * sg + 0.15) continue;
      s += ((d < L ? 10 : mix(1, 0.4, (d - L) / 10)) * (x > 0 ? 1.5 : 1) * 6) / HZ;
    }
  }
  return s;
}

function solve(S, fixed = null) {
  if (ACTIVE) {
    try {
      const C = solveOperator(S),
        k = C.cuts;
      SHOTS.forEach((sh, i) => {
        sh.t0 = i ? k[i] : 0;
        sh.t1 = i < SHOTS.length - 1 ? k[i + 1] : DURATION;
      });
      CUT.t0 = k[0];
      CUT.t1 = k[k.length - 1];
      return C;
    } catch (e) {
      console.warn('[camera] operator failed, inherited coverage used', e?.stack || e);
      PLAN.shots = STOCK_SHOTS;
    }
  }
  const { M, at, cuts } = cutTimes({ stop: S.tStop, exit: S.tExit }, S.world.fox);
  SHOTS.forEach((sh, i) => {
    sh.t0 = i ? cuts[i] : 0;
    sh.t1 = i < SHOTS.length - 1 ? cuts[i + 1] : DURATION;
  });
  CUT.t0 = cuts[0];
  CUT.t1 = cuts[cuts.length - 1];
  const o = S.center(M.impact),
    trees = (S.world?.forest?.trees || []).filter((t) => Math.hypot(t.x - o[0], t.z - o[2]) < 45 && (t.h ?? 5) > 2.5),
    near = (S.world?.forest?.trees || []).filter((t) => Math.hypot(t.x - o[0], t.z - o[2]) < 24);
  const prey = S.world.fox?.prey || S.world.motion?.prey;
  const grown = !COVER.late && redesigned(S.world);
  const shots = PLAN.shots.map((q, si) => {
    if (grown && q.set) q = { ...q, ...q.set };
    const a = cuts[si],
      b = cuts[si + 1],
      HZ = 60,
      n = Math.max(16, Math.ceil((b - a) * HZ) + 1);
    const sh = { id: q.id, a, b, q, n, si, match: null };
    const m = S.master((a + b) / 2);
    const C = [],
      Hd = [];
    for (let i = 0; i < n; i++) {
      const t = Math.min(a + i / HZ, DURATION),
        e = S.fox(t);
      const c = S.center(t),
        h = e.head;
      C.push(c);
      Hd.push([h[0], Math.max(h[1], S.ground(h[0], h[2]) + 0.08), h[2]]);
    }
    const sample = (t) => {
      t = Math.min(t, DURATION);
      const h = S.fox(t).head;
      return [S.center(t), [h[0], Math.max(h[1], S.ground(h[0], h[2]) + 0.08), h[2]]];
    };
    const cutShort = !!q.pan && b < at(q.pan[2] || q.pan[1]) + 0.8;
    const mean = (arr) => arr.reduce((s, v) => [s[0] + v[0] / n, s[1] + v[1] / n, s[2] + v[2] / n], [0, 0, 0]);
    const piv = mean(C);
    const d0 = [m.position[0] - piv[0], m.position[2] - piv[2]],
      D0 = Math.hypot(...d0),
      A0 = Math.atan2(d0[1], d0[0]);
    const D = D0 * (q.dist ?? 1);
    const place = (az) => {
      const an = A0 + (az * Math.PI) / 180,
        x = piv[0] + Math.cos(an) * D,
        z = piv[2] + Math.sin(an) * D;
      const g = S.ground(x, z),
        y = Math.max(g + 0.25, m.position[1] + (q.dh || 0));
      return [x, y, z];
    };
    let az = q.az || 0;
    if (fixed && q.dodge && S.world.geo?.flank?.length) {
      const base = crossing(place(az), C, Hd, near, HZ);
      let best = base - 0.2;
      const xs = CAMERA_TRACK.map((p) => p[0]),
        x0 = Math.min(...xs),
        x1 = Math.max(...xs);
      if (base > 0.3)
        for (let k = q.dodge[0]; k <= q.dodge[1]; k += 1) {
          const c = place((q.az || 0) + k);
          if (c[0] < x0 || c[0] > x1) continue;
          const v = crossing(c, C, Hd, near, HZ) + Math.abs(k) * 0.02;
          if (v < best) {
            best = v;
            az = (q.az || 0) + k;
          }
        }
    }
    if (q.search && COVER.late) {
      let best = Infinity;
      const K = Math.max(1, Math.round(q.search / (q.layer ? 1 : 1.5)));
      const idx = (t) => clamp(Math.round((t - a) * HZ), 0, n - 1),
        held = q.pan ? at(q.pan[2] || q.pan[1]) : 0;
      const after = cutShort ? sample(held + 1.5) : null;
      const holds = !q.layer
        ? []
        : !q.pan
          ? [Math.round(n * 0.3), Math.round(n * 0.7)]
          : [idx(Math.min((a + at(q.pan[0])) / 2, at(q.pan[0]) - 0.8)), after ? -1 : idx((held + b) / 2)];
      for (let j = -K; j <= K; j++) {
        const k = (j * q.search) / K;
        const c = place((q.az || 0) + k);
        let s = Math.abs(k) * 0.03;
        if (q.layer)
          for (const i of holds) {
            const [ci, hi] = i < 0 ? after : [C[i], Hd[i]];
            s -= (q.layer * layers(c, ci, hi, near, q.w || m.frameWidth, q.fx ?? -0.1, q.gap)) / holds.length;
            s += (0.4 * clutter(c, hi, ci, trees)) / holds.length;
          }
        else for (let i = 0; i < n; i += Math.max(1, n >> 3)) s += clutter(c, Hd[i], C[i], trees) / 9;
        if (s < best) {
          best = s;
          az = (q.az || 0) + k;
        }
      }
    }
    sh.az = az;
    const cam0 = place(az),
      B0 = basis(cam0, piv);
    const look = q.look || 0;
    const P = C.map((c, i) => c.map((v, k) => mix(v, Hd[i][k], look)));
    const pad = (A, k = 60) => {
      const v0 = A[0].map((v, c) => (A[Math.min(n - 1, 15)][c] - v) / 15),
        v1 = A[n - 1].map((v, c) => (v - A[Math.max(0, n - 16)][c]) / 15),
        o = [];
      for (let i = k; i > 0; i--) o.push(A[0].map((v, c) => v - v0[c] * i));
      o.push(...A);
      for (let i = 1; i <= k; i++) o.push(A[n - 1].map((v, c) => v + v1[c] * i));
      return o;
    };
    const pm = mean(P),
      sm = blur(pad(P), (q.lag ?? 0.45) * HZ).slice(60, 60 + n),
      fol = q.follow ?? 0,
      fv = q.followV ?? fol * 0.5;
    const smv = blur(P, (q.lagV ?? 0.7) * HZ);
    const aims = P.map((_, i) => [mix(pm[0], sm[i][0], fol), mix(pm[1], smv[i][1], fv), mix(pm[2], sm[i][2], fol)]);
    if (q.pan) {
      const t0 = at(q.pan[0]),
        t1 = at(q.pan[1]),
        t2 = q.pan[2] ? clamp(at(q.pan[2]), t1, Math.max(t1, b - 0.5)) : t1;
      const avg = (lo, hi) => {
        const o = [0, 0, 0];
        let c = 0;
        for (let i = 0; i < n; i++) {
          const t = a + i / HZ;
          if (t >= lo && t <= hi) {
            c++;
            for (let k = 0; k < 3; k++) o[k] += P[i][k];
          }
        }
        return c ? o.map((v) => v / c) : pm;
      };
      let T1 = null;
      if (cutShort) {
        const t3 = at(q.pan[2] || q.pan[1]);
        T1 = [0, 1, 2].map((k) =>
          [0.2, 0.8, 1.4, 2, 2.6].reduce((s, o) => {
            const [c, h] = sample(t3 + o);
            return s + mix(c[k], h[k], look) / 5;
          }, 0),
        );
      }
      const F0 = avg(a, t0),
        T0 = T1 || avg(t2, b),
        k0 = (1 - (q.share ?? 1)) / 2,
        F = [0, 1, 2].map((k) => mix(F0[k], T0[k], k0)),
        T = [0, 1, 2].map((k) => mix(T0[k], F0[k], k0));
      if (q.over) {
        const sg = dot(sub(T0, F0), B0.r) < 0 ? -1 : 1;
        T[0] += B0.r[0] * q.over * sg;
        T[2] += B0.r[2] * q.over * sg;
      }
      aims.splice(
        0,
        n,
        ...P.map((_, i) => {
          const u = ease((a + i / HZ - t0) / (t1 - t0));
          return [0, 1, 2].map((k) => mix(F[k], T[k], u));
        }),
      );
      if (q.tilt) {
        let pk = 0,
          ip = 0;
        P.forEach((p, i) => {
          const t = a + i / HZ,
            r = p[1] - aims[i][1];
          if (t > M.launch - 0.2 && t < M.impact + 0.1 && r > pk) {
            pk = r;
            ip = i;
          }
        });
        const W = clamp((M.impact - M.launch) / 2 + 0.3, 0.45, 0.7) * HZ;
        for (let i = 0; i < n; i++) {
          const x = Math.abs(i - ip) / W;
          if (x < 1) aims[i][1] += q.tilt * pk * (0.5 + 0.5 * Math.cos(Math.PI * x));
        }
      }
    }
    const ext = (i, c, am) => {
      const B = basis(c, am),
        t = a + i / HZ,
        pr = prey?.at?.(t),
        c0 = S.cloud(t);
      const show = pr?.p && (pr.v ?? 1) > 0.3 && (pr.held || Math.hypot(pr.p[0] - C[i][0], pr.p[2] - C[i][2]) < 1);
      const pts = show
        ? [...c0, pr.p[0], pr.p[1] + 0.06, pr.p[2], pr.p[0], pr.p[1], pr.p[2], pr.p[0], pr.p[1] - 0.04, pr.p[2]]
        : c0;
      const fl = S.ground(C[i][0], C[i][2]) - 0.05;
      let lo = 1e9,
        hi = -1e9,
        vl = 1e9,
        vh = -1e9;
      for (let k = 0; k < pts.length; k += 6) {
        const dx = pts[k] - c[0],
          dy = Math.max(pts[k + 1], fl) - c[1],
          dz = pts[k + 2] - c[2],
          z = dx * B.f[0] + dy * B.f[1] + dz * B.f[2];
        const x = (dx * B.r[0] + dz * B.r[2]) / z,
          y = (dx * B.u[0] + dy * B.u[1] + dz * B.u[2]) / z;
        if (x < lo) lo = x;
        if (x > hi) hi = x;
        if (y < vl) vl = y;
        if (y > vh) vh = y;
      }
      return [lo, hi, vl, vh];
    };
    const Dm = Math.hypot(...sub(pm, cam0));
    let A = (q.w || m.frameWidth) / Dm;
    const f0 = clamp(dot(norm(sub(mean(Hd), piv)), B0.r) * 2, -1, 1);
    let U = [1e9, -1e9, 1e9, -1e9];
    const fa = q.fitIn ? at(q.fitIn) : a,
      fb = q.fitOut ? at(q.fitOut) : b;
    for (let i = 0; i < n; i += 3) {
      if (a + i / HZ < fa || a + i / HZ > fb) continue;
      const e = ext(i, cam0, aims[i]);
      U = [Math.min(U[0], e[0]), Math.max(U[1], e[1]), Math.min(U[2], e[2]), Math.max(U[3], e[3])];
    }
    const fit = q.fit ?? 0.84,
      fv2 = q.fitV ?? fit,
      need = Math.max(
        (U[1] - U[0]) / fit,
        ((U[3] - U[2]) * 16) / 9 / (q.head ? 1 - (q.floor ?? (1 - fv2) * 0.4) - q.head : fv2),
      );
    if (U[1] < U[0]) U = [-A / 4, A / 4, -A / 8, A / 8];
    else A = Math.max(A, need);
    const focal = clamp(36 / A, 40, 360);
    A = 36 / focal;
    const AH = (A * 9) / 16;
    let ox = -(q.fx ?? -0.08 * Math.abs(f0)) * A * (f0 < 0 ? -1 : 1),
      oy = -(q.fy ?? -0.04) * AH;
    const hx = A / 2 - (((1 - fit) * A) / 2) * 0.8,
      hy = AH / 2 - (((1 - (q.fitV ?? fit)) * AH) / 2) * 0.8;
    ox = clamp(ox, U[1] - hx, U[0] + hx);
    if (q.floor != null) oy = U[2] + AH * (0.5 - q.floor);
    oy = clamp(oy, U[3] - (q.head ? AH * (0.5 - q.head) : hy), U[2] + (q.floor != null ? AH * (0.5 - q.floor) : hy));
    const tab = new Float64Array(n * 9);
    const dep = P.map((_, i) => 1 / Math.max(0.5, dot(sub(S.eye(a + i / HZ, cam0), cam0), B0.f)));
    const blurK = (focal * Dm) / m.focusDist / m.focalMm,
      fs = clamp(m.fStop * Math.pow(blurK, q.keep ?? 0.6), 2.8, 8);
    const zoom = m.frameWidth / (A * Dm);
    const dS = blur(
        dep.map((v) => [v, 0, 0]),
        6,
      ),
      c = cam0;
    for (let i = 0; i < n; i++) {
      const B = basis(c, aims[i]),
        L = Math.hypot(...sub(aims[i], c));
      const fl = norm(
          sub(
            [0, 1, 2].map((k) => aims[i][k] + (B.r[k] * ox + B.u[k] * oy) * L),
            c,
          ),
        ),
        fd = 1 / dS[i][0];
      tab.set([c[0], c[1], c[2], c[0] + fl[0] * fd, c[1] + fl[1] * fd, c[2] + fl[2] * fd, focal, fd, fs], i * 9);
    }
    sh.cam = (t) => {
      const x = clamp((t - a) * HZ, 0, n - 1.0001),
        i = Math.floor(x),
        u = x - i,
        g = (k) => mix(tab[i * 9 + k], tab[i * 9 + 9 + k], u);
      const f = g(6);
      return {
        position: [g(0), g(1), g(2)],
        target: [g(3), g(4), g(5)],
        fovY: (Math.atan(10.125 / f) * 360) / Math.PI,
        focalMm: f,
        fStop: g(8),
        focusDist: g(7),
        sensorHeightMm: 20.25,
        frameWidth: (36 / f) * g(7),
        ev: (sh.match?.ev || 0) + (sh.q.ev || 0),
        shotId: sh.q.id,
        bal: sh.match?.bal,
        zoom,
      };
    };
    return sh;
  });
  return { shots, moments: M, source: S };
}

COVER.solve = coverage;
COVER.reset = () => {
  COVER.hidden = !!PLAN.late;
  COVER.late = false;
  solved = null;
};

export function armCoverage() {
  const w = worldNow?.();
  if (COVER.hidden) {
    if (!redesigned(w)) {
      w?.forest?.settle?.();
      COVER.late = true;
    }
    COVER.hidden = false;
  }
  const c = coverage();
  if (c && !c.armed && !COVER.late && c.shots.some((s) => s.q.dodge)) {
    c.armed = true;
    w?.forest?.settle?.();
    if (w?.geo?.flank?.length)
      solve(c.source, c).shots.forEach((s, i) => {
        if (s.az !== c.shots[i].az) Object.assign(c.shots[i], s);
      });
  }
  return c;
}
export function coverage() {
  return null;
}
