import { shapeDist } from './collide.js';

const RHO = 1025;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

export const STRAND_MATERIALS = {
  tentacle: {
    diameter: 0.006,
    cauchy: 60,
    drag: 1.2,
    damping: 0.2,
    adhesion: 0.4,
    friction: 0.4,
    shelter: 0.65,
    softness: 0.5,
  },
  bulbTentacle: {
    diameter: 0.012,
    cauchy: 40,
    drag: 1.2,
    damping: 0.2,
    adhesion: 0.4,
    friction: 0.4,
    shelter: 0.7,
    softness: 0.5,
  },
  whip: { diameter: 0.007, cauchy: 40, drag: 1.2, damping: 0.2, shelter: 1.0, taper: 0.3, segments: 10 },
  fan: {
    diameterRatio: 0.03,
    widthRatio: 0.5,
    cauchy: 3,
    drag: 0.8,
    addedMass: 0.2,
    damping: 0.15,
    shelter: 1.0,
    taper: 0.3,
    planar: true,
  },
  gorgonian: { diameter: 0.002, stiffness: 5e-7, drag: 1.2, damping: 0.1, shelter: 0.9, taper: 1 },
  softCoral: {
    diameterRatio: 0.15,
    widthRatio: 0.4,
    cauchy: 5,
    drag: 1.0,
    addedMass: 0.3,
    damping: 0.2,
    shelter: 1.0,
    softness: 0.5,
  },
  coralBranch: {
    diameterRatio: 0.15,
    widthRatio: 0.3,
    cauchy: 20,
    drag: 1.0,
    addedMass: 0.6,
    damping: 0.2,
    shelter: 0.8,
    segments: 4,
    softness: 0.5,
  },
  crinoid: { diameter: 0.004, width: 0.015, cauchy: 6, drag: 0.8, addedMass: 0.3, damping: 0.3, shelter: 0.9 },
  seagrass: {
    diameter: 0.0019,
    width: 0.008,
    cauchy: 300,
    drag: 1.95,
    addedMass: 1,
    density: 900,
    damping: 0.1,
    shelter: 0.8,
  },
};

export function createStrands(env) {
  const groups = [],
    S = [];
  let nodes = 0;
  function addStrands(g) {
    const base =
      typeof g.material === 'string'
        ? STRAND_MATERIALS[g.material]
        : g.material?.preset
          ? STRAND_MATERIALS[g.material.preset]
          : g.material
            ? { diameter: 0.01, cauchy: 20, taper: 1 }
            : STRAND_MATERIALS.tentacle;
    if (!base) throw new Error('unknown strand material ' + g.material);
    const mat = {
      refSpeed: 0.2,
      drag: 1.2,
      addedMass: 1,
      damping: 0.15,
      density: RHO,
      adhesion: 0,
      friction: 0.3,
      shelter: 1,
      softness: 0.35,
      taper: 0.8,
      ...(base || {}),
      ...(typeof g.material === 'object' ? g.material : {}),
    };
    const n = g.segments ?? mat.segments ?? 6;
    const h = { first: nodes, count: g.roots.length, nodes: n + 1, index: S.length, group: groups.length };
    groups.push(h);
    g.roots.forEach((r, ri) => {
      nodes += n + 1;
      S.push(makeStrand(r, r.material ? { ...mat, ...r.material } : mat, n, g, h));
    });
    return h;
  }
  function makeStrand(r, mat, n, g, h) {
    const pts = r.points,
      cum = [0];
    for (let i = 1; i < pts.length; i++)
      cum.push(
        cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]),
      );
    const L = cum[cum.length - 1],
      l = L / n;
    const rest = new Float64Array((n + 1) * 3);
    for (let k = 0, i = 0; k <= n; k++) {
      const s = k * l;
      while (i < pts.length - 2 && cum[i + 1] < s) i++;
      const u = clamp((s - cum[i]) / (cum[i + 1] - cum[i] || 1), 0, 1);
      for (let a = 0; a < 3; a++) rest[k * 3 + a] = pts[i][a] + (pts[i + 1][a] - pts[i][a]) * u;
    }
    const D = r.radius ? 2 * r.radius : (mat.diameter ?? mat.diameterRatio * L),
      Wd = r.width ?? mat.width ?? (mat.widthRatio ? mat.widthRatio * L : D);
    const aw = mat.addedWidth ?? Wd;
    const vary = g.variation ?? (typeof g.material === 'string' ? 0.25 : 0);
    const jit = 1 + vary * (2 * env.rng() - 1);
    const cd = 0.5 * RHO * mat.drag * Wd;
    const EI =
      (mat.stiffness !== undefined && r.material?.cauchy === undefined
        ? mat.stiffness
        : (cd * mat.refSpeed ** 2 * L ** 3) / mat.cauchy) * jit;
    const mu = (mat.density * Math.PI * D * D) / 4 + (mat.addedMass * RHO * Math.PI * aw * aw) / 4;
    const buoy = ((RHO - mat.density) * 9.81 * (Math.PI * D * D)) / 4;
    const r0 = new Float64Array(n * 3),
      off = new Float64Array(n * 3);
    for (let k = 0; k < n; k++) {
      let x = rest[k * 3 + 3] - rest[k * 3],
        y = rest[k * 3 + 4] - rest[k * 3 + 1],
        z = rest[k * 3 + 5] - rest[k * 3 + 2];
      const q = Math.hypot(x, y, z) || 1;
      r0[k * 3] = x / q;
      r0[k * 3 + 1] = y / q;
      r0[k * 3 + 2] = z / q;
      if (k) for (let a = 0; a < 3; a++) off[k * 3 + a] = r0[k * 3 + a] - r0[k * 3 - 3 + a];
    }
    const kb = new Float64Array(n),
      mk = new Float64Array(n),
      ck = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      kb[k] = ((EI * (1 + (mat.taper - 1) * (k / n))) / l) * (k === 0 ? 2 : 1);
      mk[k] = mu * l;
      ck[k] = cd * l;
    }
    const om = 3.516 * Math.sqrt((EI * (0.5 + 0.5 * mat.taper)) / (mu * L ** 4));
    let lat = null;
    const nrm = r.normal || g.normal;
    if (nrm || mat.planar) {
      const N = nrm || [1, 0, 0],
        d = [r0[0], r0[1], r0[2]];
      lat = [N[1] * d[2] - N[2] * d[1], N[2] * d[0] - N[0] * d[2], N[0] * d[1] - N[1] * d[0]];
      const q = Math.hypot(...lat) || 1;
      lat = lat.map((v) => v / q);
    }
    const s = {
      n,
      L,
      l,
      R: D / 2,
      EI,
      mu,
      cd,
      mat,
      rest,
      r0,
      off,
      kb,
      mk,
      ck,
      om,
      lat,
      buoy: buoy * l,
      d: Float64Array.from(r0),
      w: new Float64Array(n * 3),
      x: Float64Array.from(rest),
      prev: Float64Array.from(rest),
      U: new Float64Array(6),
      Ua: new Float64Array(6),
      sq: new Float32Array(n + 1),
      cn: new Float32Array((n + 1) * 3),
      dragF: 0,
      parent: -1,
      pk: 0,
      pf: 0,
      bond: -1,
      bk: 0,
      bl: [0, 0, 0],
      cool: 0,
      slot: S.length,
      fn: om / (2 * Math.PI),
      hasOff: off.some((v) => Math.abs(v) > 1e-6),
      bondy: env.rng() < mat.adhesion * 1.3,
      ix: 0,
    };
    s.beta = (2 * mat.damping) / om;
    s.alpha = 0;
    s.upn = r.up || [r0[0], r0[1], r0[2]];
    s.lim = mat.stop ?? (r.up ? 0.0 : 0.1);
    if (lat) {
      s.pn = [r0[1] * lat[2] - r0[2] * lat[1], r0[2] * lat[0] - r0[0] * lat[2], r0[0] * lat[1] - r0[1] * lat[0]];
      const q = Math.hypot(...s.pn) || 1;
      s.pn = s.pn.map((v) => v / q);
    }
    if (g.body) s.body = g.body;
    if (r.parent !== undefined && r.parent >= 0) {
      s.parent = h.index + r.parent;
      const P = S[s.parent];
      const f = clamp(r.attach ?? 1, 0, 1) * P.n;
      s.pk = Math.min(P.n - 1, Math.floor(f));
      s.pf = f - s.pk;
      P.kids = true;
    }
    if (g.initialBend) {
      const d0 = [r0[0], r0[1], r0[2]];
      let ax = Math.abs(d0[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1];
      const dp = ax[0] * d0[0] + ax[2] * d0[2];
      ax = ax.map((v, i) => v - dp * d0[i]);
      const al = Math.hypot(...ax);
      ax = ax.map((v) => v / al);
      for (let k = 0; k < n; k++) {
        const th = (g.initialBend * (k + 0.5)) / n,
          c = Math.cos(th),
          sn = Math.sin(th);
        const v = [d0[0] * c + ax[0] * sn, d0[1] * c + ax[1] * sn, d0[2] * c + ax[2] * sn];
        s.d.set(v, k * 3);
      }
      fk(s);
    }
    s.node = 0;
    return s;
  }
  function fk(s) {
    const { n, l, d, x } = s;
    for (let k = 0; k < n; k++) for (let a = 0; a < 3; a++) x[k * 3 + 3 + a] = x[k * 3 + a] + l * d[k * 3 + a];
  }
  let A, F, C, T;
  let NMAX = 0;
  function buildMatrices(s) {
    const { n, l, mk, ck, kb } = s;
    const M = new Float64Array(n * n),
      Cm = new Float64Array(n * n);
    for (let i = 0; i < n; i++)
      for (let j = 0; j <= i; j++) {
        let m = 0,
          c = 0;
        for (let k = i; k < n; k++) {
          const ci = (k === i ? 0.5 : 1) * (k === j ? 0.5 : 1);
          m += mk[k] * ci;
          c += ck[k] * ci;
        }
        M[i * n + j] = M[j * n + i] = m * l * l;
        Cm[i * n + j] = Cm[j * n + i] = c * l * l;
      }
    s.M = M;
    s.Cm = Cm;
  }
  const u3 = [0, 0, 0],
    nn = [0, 0, 0],
    near = [];
  function loadDrag(s) {
    for (let i = S.length - 1; i >= 0; i--) {
      const s = S[i];
      if (s.parent < 0) continue;
      const P = S[s.parent];
      let m = 0,
        c = 0;
      for (let k = 0; k < s.n; k++) {
        m += s.mk[k];
        c += s.ck[k];
      }
      const share = P.mat.childLoad ?? 0.5;
      P.mk[s.pk] += m * share;
      P.ck[s.pk] += c * share;
      P.kidLoad = true;
    }
  }
  function finalize(out) {
    loadDrag();
    let q = 0;
    for (const s of S) {
      NMAX = Math.max(NMAX, s.n);
      s.node = q;
      q += s.n + 1;
      buildMatrices(s);
      const cx = 0.5 * (s.rest[0] + s.rest[s.n * 3]),
        cy = 0.5 * (s.rest[1] + s.rest[s.n * 3 + 1]),
        cz = 0.5 * (s.rest[2] + s.rest[s.n * 3 + 2]);
      s.bc = [cx, cy, cz];
      s.clear = new Float32Array(s.n + 1);
      s.sk = new Float64Array((s.n + 1) * 4);
      s.staticNear = false;
      if (s.mat.collide !== false && (s.parent >= 0 || env.stat.near(cx, cy, cz, s.L).any)) {
        const rootD = env.sdf(s.rest[0], s.rest[1], s.rest[2]);
        for (let k = 1; k <= s.n; k++) {
          const dd = env.sdf(s.rest[k * 3], s.rest[k * 3 + 1], s.rest[k * 3 + 2]);
          s.clear[k] = Math.min(s.R * (1 - s.mat.softness), Math.max(0, dd * 0.8));
          if (dd < s.l || k * s.l + rootD > dd * 0.5) s.staticNear = true;
        }
      }
      if (s.body && s.parent < 0) s.follow = env.softAnchor(s.body, s.rest);
      sampleFlow(s, true);
    }
    A = new Float64Array(NMAX * NMAX);
    F = new Float64Array(NMAX * 3);
    C = new Float64Array(NMAX);
    T = new Float64Array(NMAX * 3);
    out.strands = new Float32Array(nodes * 4);
    out.strandNormals = new Float32Array(nodes * 4);
  }
  const f = [0, 0, 0];
  function sampleFlow(s, init) {
    const x = s.x,
      a = Math.max(1, s.n >> 1) * 3,
      b = s.n * 3,
      sh = s.mat.shelter;
    for (let j = 0; j < 2; j++) {
      const o = j ? b : a;
      env.baseFlow(x[o], x[o + 1], x[o + 2], u3);
      const sh2 = j ? 0.5 + 0.5 * sh : sh;
      const bx = u3[0] * sh2,
        by = u3[1] * sh2,
        bz = u3[2] * sh2;
      u3[0] = u3[1] = u3[2] = 0;
      env.disturb(x[o], x[o + 1], x[o + 2], u3);
      f[0] = bx + u3[0];
      f[1] = by + u3[1];
      f[2] = bz + u3[2];
      for (let c = 0; c < 3; c++) {
        s.Ua[j * 3 + c] = init || !s.hU ? 0 : clamp((f[c] - s.U[j * 3 + c]) / s.hU, -4, 4);
        s.U[j * 3 + c] = f[c];
      }
    }
  }
  function solve(s, h, rootA) {
    const { n, l, d, w, mk, ck, kb, M, Cm } = s;
    let vx = s.rv ? s.rv[0] : 0,
      vy = s.rv ? s.rv[1] : 0,
      vz = s.rv ? s.rv[2] : 0,
      g0 = 0,
      g1 = 0,
      g2 = 0;
    const floor = 0.004;
    let cavg = 0;
    const inv = 1 / n;
    const margin = s.slack;
    for (let k = 0; k < n; k++) {
      const o = k * 3,
        dx = d[o],
        dy = d[o + 1],
        dz = d[o + 2];
      const wx = (w[o + 1] * dz - w[o + 2] * dy) * l,
        wy = (w[o + 2] * dx - w[o] * dz) * l,
        wz = (w[o] * dy - w[o + 1] * dx) * l;
      const f = (k + 0.5) * inv,
        g = f > 0.5 ? (f - 0.5) * 2 : 0;
      const ux = s.U[0] + (s.U[3] - s.U[0]) * g,
        uy = s.U[1] + (s.U[4] - s.U[1]) * g,
        uz = s.U[2] + (s.U[5] - s.U[2]) * g;
      const rx = ux - (vx + 0.5 * wx),
        ry = uy - (vy + 0.5 * wy),
        rz = uz - (vz + 0.5 * wz);
      vx += wx;
      vy += wy;
      vz += wz;
      const rt = rx * dx + ry * dy + rz * dz;
      const nx = rx - rt * dx,
        ny = ry - rt * dy,
        nz = rz - rt * dz;
      const sp = Math.sqrt(nx * nx + ny * ny + nz * nz),
        c = ck[k] * (sp + floor),
        ct = c * 0.02;
      const m = mk[k];
      const fx = c * nx + ct * rt * dx,
        fy = c * ny + ct * rt * dy,
        fz = c * nz + ct * rt * dz;
      g0 += fx;
      g1 += fy;
      g2 += fz;
      F[o] = fx + m * (s.Ua[0] - rootA[0]);
      F[o + 1] = fy + m * (s.Ua[1] - rootA[1]) + s.buoy;
      F[o + 2] = fz + m * (s.Ua[2] - rootA[2]);
      C[k] = sp + floor;
      cavg += sp + floor;
    }
    s.dragF = Math.sqrt(g0 * g0 + g1 * g1 + g2 * g2);
    cavg /= n;
    let sx = 0,
      sy = 0,
      sz = 0;
    for (let k = n - 1; k >= 0; k--) {
      const o = k * 3,
        a = l * (sx + 0.5 * F[o]),
        b = l * (sy + 0.5 * F[o + 1]),
        c = l * (sz + 0.5 * F[o + 2]);
      sx += F[o];
      sy += F[o + 1];
      sz += F[o + 2];
      const dx = d[o],
        dy = d[o + 1],
        dz = d[o + 2];
      T[o] = h * (dy * c - dz * b);
      T[o + 1] = h * (dz * a - dx * c);
      T[o + 2] = h * (dx * b - dy * a);
    }
    const base = s.base || s.r0,
      beta = s.beta;
    let qa = base[0],
      qb = base[1],
      qc = base[2],
      wa = 0,
      wb = 0,
      wc = 0;
    for (let k = 0; k < n; k++) {
      const o = k * 3,
        dx = d[o],
        dy = d[o + 1],
        dz = d[o + 2];
      if (k && s.hasOff) {
        qa += s.off[o];
        qb += s.off[o + 1];
        qc += s.off[o + 2];
        const il = 1 / Math.sqrt(qa * qa + qb * qb + qc * qc);
        qa *= il;
        qb *= il;
        qc *= il;
      }
      const cs = qa * dx + qb * dy + qc * dz;
      const g = (h * kb[k]) / Math.max(0.5, 1 - (1 - cs) / 3);
      const gb = h * kb[k] * beta;
      const ta = g * (qb * dz - qc * dy) + gb * (w[o] - wa),
        tb = g * (qc * dx - qa * dz) + gb * (w[o + 1] - wb),
        tc = g * (qa * dy - qb * dx) + gb * (w[o + 2] - wc);
      T[o] -= ta;
      T[o + 1] -= tb;
      T[o + 2] -= tc;
      if (k) {
        T[o - 3] += ta;
        T[o - 2] += tb;
        T[o - 1] += tc;
      }
      qa = dx;
      qb = dy;
      qc = dz;
      wa = w[o];
      wb = w[o + 1];
      wc = w[o + 2];
    }
    const hc = h * cavg * 1.5,
      hk = h * h + h * beta;
    for (let i = 0; i < n * n; i++) A[i] = M[i] + hc * Cm[i];
    A[0] += hk * kb[0];
    for (let k = 1; k < n; k++) {
      const v = hk * kb[k];
      A[k * n + k] += v;
      A[(k - 1) * n + k - 1] += v;
      A[k * n + k - 1] -= v;
      A[(k - 1) * n + k] -= v;
    }
    for (let j = 0; j < n; j++) {
      let sj = A[j * n + j];
      for (let q = 0; q < j; q++) sj -= A[j * n + q] * A[j * n + q];
      sj = Math.sqrt(sj);
      A[j * n + j] = sj;
      const isj = 1 / sj;
      for (let i = j + 1; i < n; i++) {
        let v = A[i * n + j];
        for (let q = 0; q < j; q++) v -= A[i * n + q] * A[j * n + q];
        A[i * n + j] = v * isj;
      }
    }
    for (let i = 0; i < n; i++) {
      let a = T[i * 3],
        b = T[i * 3 + 1],
        c = T[i * 3 + 2];
      for (let q = 0; q < i; q++) {
        const L = A[i * n + q];
        a -= L * T[q * 3];
        b -= L * T[q * 3 + 1];
        c -= L * T[q * 3 + 2];
      }
      const iv = 1 / A[i * n + i];
      T[i * 3] = a * iv;
      T[i * 3 + 1] = b * iv;
      T[i * 3 + 2] = c * iv;
    }
    for (let i = n - 1; i >= 0; i--) {
      let a = T[i * 3],
        b = T[i * 3 + 1],
        c = T[i * 3 + 2];
      for (let q = i + 1; q < n; q++) {
        const L = A[q * n + i];
        a -= L * T[q * 3];
        b -= L * T[q * 3 + 1];
        c -= L * T[q * 3 + 2];
      }
      const iv = 1 / A[i * n + i];
      T[i * 3] = a * iv;
      T[i * 3 + 1] = b * iv;
      T[i * 3 + 2] = c * iv;
    }
    const pn = s.pn;
    for (let k = 0; k < n; k++) {
      const o = k * 3,
        d0 = d[o],
        d1 = d[o + 1],
        d2 = d[o + 2];
      let a = w[o] + T[o],
        b = w[o + 1] + T[o + 1],
        c = w[o + 2] + T[o + 2];
      if (pn) {
        const lw = a * pn[0] + b * pn[1] + c * pn[2];
        const le =
          (base[o + 1] * d2 - base[o + 2] * d1) * pn[0] +
          (base[o + 2] * d0 - base[o] * d2) * pn[1] +
          (base[o] * d1 - base[o + 1] * d0) * pn[2];
        const corr = 0.8 * lw + 4 * le;
        a -= corr * pn[0];
        b -= corr * pn[1];
        c -= corr * pn[2];
      }
      const dp = a * d0 + b * d1 + c * d2;
      a -= dp * d0;
      b -= dp * d1;
      c -= dp * d2;
      const sp = a * a + b * b + c * c;
      if (sp > 400) {
        const f = 20 / Math.sqrt(sp);
        a *= f;
        b *= f;
        c *= f;
      }
      let x = d0 + h * (b * d2 - c * d1),
        y = d1 + h * (c * d0 - a * d2),
        z = d2 + h * (a * d1 - b * d0);
      const il = 1 / Math.sqrt(x * x + y * y + z * z);
      x *= il;
      y *= il;
      z *= il;
      if (k === 0 && s.parent < 0) {
        const up = s.upn,
          e = x * up[0] + y * up[1] + z * up[2],
          lim = s.lim;
        if (e < lim) {
          x += (lim - e) * up[0];
          y += (lim - e) * up[1];
          z += (lim - e) * up[2];
          const i2 = 1 / Math.hypot(x, y, z);
          x *= i2;
          y *= i2;
          z *= i2;
        }
      }
      d[o] = x;
      d[o + 1] = y;
      d[o + 2] = z;
      w[o] = a;
      w[o + 1] = b;
      w[o + 2] = c;
    }
    fk(s);
  }
  function setDir(s, k, tx, ty, tz) {
    const o = k * 3,
      x = s.x;
    let a = tx - x[o],
      b = ty - x[o + 1],
      c = tz - x[o + 2];
    const il = 1 / (Math.sqrt(a * a + b * b + c * c) || 1);
    a *= il;
    b *= il;
    c *= il;
    s.d[o] = a;
    s.d[o + 1] = b;
    s.d[o + 2] = c;
    x[o + 3] = x[o] + a * s.l;
    x[o + 4] = x[o + 1] + b * s.l;
    x[o + 5] = x[o + 2] + c * s.l;
  }
  function reach(s, K, tx, ty, tz, gain) {
    const x = s.x,
      d = s.d;
    const ex = tx - x[K * 3],
      ey = ty - x[K * 3 + 1],
      ez = tz - x[K * 3 + 2];
    for (let k = 0; k < K; k++) {
      const o = k * 3,
        wgt = (gain * 2.2) / K;
      let a = d[o] + (ex / s.l) * wgt,
        b = d[o + 1] + (ey / s.l) * wgt,
        c = d[o + 2] + (ez / s.l) * wgt;
      const il = 1 / Math.hypot(a, b, c);
      d[o] = a * il;
      d[o + 1] = b * il;
      d[o + 2] = c * il;
    }
    fk(s);
  }
  function sheet(s, m, hard) {
    const { n, x, l } = s;
    const mg = hard + 0.005;
    const rx = x[0] - m.cx,
      ry = x[1] - m.cy,
      rz = x[2] - m.cz;
    const b0 = rx * m.ux + ry * m.uy + rz * m.uz;
    if (Math.abs(b0) > s.L + mg) return false;
    const side = b0 < 0 ? -1 : 1,
      lim = m.hu + mg;
    let hit = false;
    let covers = false;
    for (let k = 1; k <= n && !covers; k++) {
      const o = k * 3,
        px = x[o] - m.cx,
        py = x[o + 1] - m.cy,
        pz = x[o + 2] - m.cz;
      const b = side * (px * m.ux + py * m.uy + pz * m.uz);
      if (b < lim)
        covers =
          Math.abs(px * m.rx + py * m.ry + pz * m.rz) < m.hr + 0.03 &&
          Math.abs(px * m.fx + py * m.fy + pz * m.fz) < m.hf + 0.5 * l;
      if (b < lim) break;
    }
    if (!covers) return false;
    const nx = side * m.ux,
      ny = side * m.uy,
      nz = side * m.uz;
    let tx = m.v[0],
      ty = m.v[1],
      tz = m.v[2];
    const tv = tx * nx + ty * ny + tz * nz;
    tx -= tv * nx;
    ty -= tv * ny;
    tz -= tv * nz;
    let tl = Math.hypot(tx, ty, tz);
    if (tl < 0.02) {
      tx = m.fx;
      ty = m.fy;
      tz = m.fz;
      tl = 1;
    }
    tx /= tl;
    ty /= tl;
    tz /= tl;
    for (let k = 0; k < n; k++) {
      const o = k * 3 + 3,
        j = o - 3;
      let ex = x[j] + l * s.d[j],
        ey = x[j + 1] + l * s.d[j + 1],
        ez = x[j + 2] + l * s.d[j + 2];
      const b = (ex - m.cx) * nx + (ey - m.cy) * ny + (ez - m.cz) * nz;
      const edge = Math.abs((ex - m.cx) * m.fx + (ey - m.cy) * m.fy + (ez - m.cz) * m.fz) - m.hf;
      if (b < lim && edge < (hit ? 2 * l : l)) {
        if (!hit) {
          for (let q = 0; q < k; q++) {
            const p = q * 3,
              g = (0.5 * Math.min(1, (lim - b) / l)) / n;
            let a = s.d[p] + g * tx,
              c = s.d[p + 1] + g * ty,
              e = s.d[p + 2] + g * tz;
            const il = 1 / Math.hypot(a, c, e);
            s.d[p] = a * il;
            s.d[p + 1] = c * il;
            s.d[p + 2] = e * il;
          }
          fk(s);
        }
        hit = true;
        let dx = s.d[j],
          dy = s.d[j + 1],
          dz = s.d[j + 2];
        const dn = dx * nx + dy * ny + dz * nz;
        dx += -dn * nx + 0.5 * tx;
        dy += -dn * ny + 0.5 * ty;
        dz += -dn * nz + 0.5 * tz;
        const dl = Math.hypot(dx, dy, dz) || 1;
        dx /= dl;
        dy /= dl;
        dz /= dl;
        const bj = (x[j] - m.cx) * nx + (x[j + 1] - m.cy) * ny + (x[j + 2] - m.cz) * nz;
        const c = clamp((lim - bj) / l, -1, 1),
          r = Math.sqrt(1 - c * c);
        const mixk = edge > 0 ? 1 - edge / (2.5 * l) : 1;
        let qx = s.d[j] + (c * nx + r * dx - s.d[j]) * mixk,
          qy = s.d[j + 1] + (c * ny + r * dy - s.d[j + 1]) * mixk,
          qz = s.d[j + 2] + (c * nz + r * dz - s.d[j + 2]) * mixk;
        const ql = Math.hypot(qx, qy, qz) || 1;
        s.d[j] = qx / ql;
        s.d[j + 1] = qy / ql;
        s.d[j + 2] = qz / ql;
        if (b < lim - mg * 0.5) {
          s.sq[k + 1] = 1;
          s.cn[o] = nx;
          s.cn[o + 1] = ny;
          s.cn[o + 2] = nz;
        }
      }
      x[o] = x[j] + l * s.d[j];
      x[o + 1] = x[j + 1] + l * s.d[j + 1];
      x[o + 2] = x[j + 2] + l * s.d[j + 2];
    }
    return hit;
  }
  function contact(s, h) {
    const { n, x, l, R } = s;
    const soft = R * s.mat.softness,
      hard = R - soft;
    s.prev.set(x);
    let touched = false;
    if (s.cool > 0) s.cool -= h;
    if (s.bond >= 0) {
      const m = env.movers[s.bond],
        b = s.bl;
      const tx = m.cx + m.rx * b[0] + m.ux * b[1] + m.fx * b[2],
        ty = m.cy + m.ry * b[0] + m.uy * b[1] + m.fy * b[2],
        tz = m.cz + m.rz * b[0] + m.uz * b[1] + m.fz * b[2];
      const K = s.bk,
        stretch = Math.hypot(tx - x[0], ty - x[1], tz - x[2]) / (K * l);
      const gap = Math.hypot(tx - x[K * 3], ty - x[K * 3 + 1], tz - x[K * 3 + 2]);
      s.bondT += h;
      if (stretch > 1.1 + 0.25 * s.mat.adhesion || gap > 0.35 * s.L || s.bondT > 0.4 + s.mat.adhesion) {
        s.bond = -1;
        s.cool = 0.8;
      } else {
        reach(s, K, tx, ty, tz, 0.6 * clamp(s.mat.adhesion * 1.5, 0, 1));
        const dd = shapeDist(m, x[K * 3], x[K * 3 + 1], x[K * 3 + 2], nn);
        const q = [
          x[K * 3] - nn[0] * dd + nn[0] * hard - m.cx,
          x[K * 3 + 1] - nn[1] * dd + nn[1] * hard - m.cy,
          x[K * 3 + 2] - nn[2] * dd + nn[2] * hard - m.cz,
        ];
        const sl = Math.min(1, 2.5 * h);
        b[0] += (q[0] * m.rx + q[1] * m.ry + q[2] * m.rz - b[0]) * sl;
        b[1] += (q[0] * m.ux + q[1] * m.uy + q[2] * m.uz - b[1]) * sl;
        b[2] += (q[0] * m.fx + q[1] * m.fy + q[2] * m.fz - b[2]) * sl;
        touched = true;
      }
    }
    if (near.length) {
      for (const m of near) {
        if (m.shape === 'wing' && m.user.sheet !== false) {
          if (sheet(s, m, hard)) touched = true;
          continue;
        }
        for (let K = n; K >= 2; K -= Math.max(1, n >> 1)) {
          const o = K * 3,
            dd = shapeDist(m, x[o], x[o + 1], x[o + 2], nn);
          if (dd < hard) {
            const p = hard - dd;
            reach(s, K, x[o] + nn[0] * p, x[o + 1] + nn[1] * p, x[o + 2] + nn[2] * p, 0.8);
            break;
          }
        }
      }
    }
    const mu = s.mat.friction;
    for (let k = 0; k < n; k++) {
      const o = k * 3 + 3;
      x[o] = x[o - 3] + l * s.d[o - 3];
      x[o + 1] = x[o - 2] + l * s.d[o - 2];
      x[o + 2] = x[o - 1] + l * s.d[o - 1];
      for (let mi = 0; mi < near.length; mi++) {
        const m = near[mi];
        if (m.shape === 'wing' && m.user.sheet !== false) continue;
        let dd = shapeDist(m, x[o], x[o + 1], x[o + 2], nn);
        if (dd > R) {
          if (m.bound < 3 * l) {
            const dm = shapeDist(
              m,
              0.5 * (x[o] + x[o - 3]),
              0.5 * (x[o + 1] + x[o - 2]),
              0.5 * (x[o + 2] + x[o - 1]),
              nn,
            );
            if (dm < hard && k > 0) {
              setDir(
                s,
                k,
                x[o] + nn[0] * 2 * (hard - dm),
                x[o + 1] + nn[1] * 2 * (hard - dm),
                x[o + 2] + nn[2] * 2 * (hard - dm),
              );
              touched = true;
            }
          }
          continue;
        }
        for (let it = 0; it < 3 && dd < hard - 1e-6; it++) {
          const p = hard - dd;
          const fr = it === 0 ? mu * Math.min(p * 2, 0.5 * l) : 0,
            vs = m.speed || 1;
          setDir(
            s,
            k,
            x[o] + nn[0] * p + (m.v[0] / vs) * fr * (m.speed > 0),
            x[o + 1] + nn[1] * p + (m.v[1] / vs) * fr * (m.speed > 0),
            x[o + 2] + nn[2] * p + (m.v[2] / vs) * fr * (m.speed > 0),
          );
          touched = true;
          dd = shapeDist(m, x[o], x[o + 1], x[o + 2], nn);
        }
        if (dd < R) {
          const sq = clamp((R - dd) / Math.max(soft, 1e-6), 0, 1);
          if (sq > s.sq[k + 1]) {
            s.sq[k + 1] = sq;
            s.cn[o] = nn[0];
            s.cn[o + 1] = nn[1];
            s.cn[o + 2] = nn[2];
          }
        }
        if (s.bondy && s.bond < 0 && s.cool <= 0 && k >= n >> 1 && m.speed < 1.0 && m.user.stick !== false) {
          s.bond = m.id;
          s.bk = k + 1;
          s.bondT = 0;
          const q = [x[o] - m.cx, x[o + 1] - m.cy, x[o + 2] - m.cz];
          s.bl[0] = q[0] * m.rx + q[1] * m.ry + q[2] * m.rz;
          s.bl[1] = q[0] * m.ux + q[1] * m.uy + q[2] * m.uz;
          s.bl[2] = q[0] * m.fx + q[1] * m.fy + q[2] * m.fz;
        }
      }
      if (s.staticNear && (k > 0 || s.parent >= 0)) {
        const cl = s.clear[k + 1];
        const sk = s.sk;
        if (sk[k + 1] > 0) {
          const dm = (x[o] - sk[n + 1 + o]) ** 2 + (x[o + 1] - sk[n + 2 + o]) ** 2 + (x[o + 2] - sk[n + 3 + o]) ** 2;
          if (dm < sk[k + 1]) continue;
        }
        const dd = env.sdf(x[o], x[o + 1], x[o + 2]);
        const free = (dd - cl - soft) * 0.8;
        if (free > 0.002) {
          sk[k + 1] = free * free;
          sk[n + 1 + o] = x[o];
          sk[n + 2 + o] = x[o + 1];
          sk[n + 3 + o] = x[o + 2];
        } else sk[k + 1] = 0;
        if (dd < cl + soft) {
          env.sdfNormal(x[o], x[o + 1], x[o + 2], nn);
          if (dd < cl) {
            let dep = dd;
            for (let it = 0; it < 3 && dep < cl - 1e-5; it++) {
              const p = cl - dep;
              setDir(s, k, x[o] + nn[0] * p, x[o + 1] + nn[1] * p, x[o + 2] + nn[2] * p);
              dep = env.sdfNormal(x[o], x[o + 1], x[o + 2], nn);
            }
            touched = true;
          }
          const sq = clamp((cl + soft - dd) / Math.max(soft, 1e-6), 0, 1);
          if (sq > s.sq[k + 1]) {
            s.sq[k + 1] = sq;
            s.cn[o] = nn[0];
            s.cn[o + 1] = nn[1];
            s.cn[o + 2] = nn[2];
          }
        }
      }
    }
    if (touched) {
      const P = s.prev,
        g = 0.6 / (h * l);
      for (let k = 0; k < n; k++) {
        const o = k * 3;
        for (let a = 0; a < 3; a++) {
          const c = (x[o + 3 + a] - P[o + 3 + a] - (k ? x[o + a] - P[o + a] : 0)) * g;
          T[a] = clamp(c, -12, 12);
        }
        const x0 = s.d[o],
          x1 = s.d[o + 1],
          x2 = s.d[o + 2];
        s.w[o] += x1 * T[2] - x2 * T[1];
        s.w[o + 1] += x2 * T[0] - x0 * T[2];
        s.w[o + 2] += x0 * T[1] - x1 * T[0];
      }
    }
  }
  const zero = [0, 0, 0];
  let tick = 0;
  function step(t, h) {
    tick++;
    const movers = env.movers,
      every = env.strandFlowEvery || 2;
    for (let i = 0; i < S.length; i++) {
      const s = S[i];
      s.hU = (s.hU || 0) + h;
      if ((tick + i) % every === 0) {
        sampleFlow(s, false);
        s.hU = 0;
      }
      let acc = zero;
      if (s.follow) {
        s.follow(u3);
        const rv = s.rv || (s.rv = [0, 0, 0]);
        acc = s.ra || (s.ra = [0, 0, 0]);
        for (let a = 0; a < 3; a++) {
          const nx = s.rest[a] + u3[a],
            v = (nx - s.x[a]) / h;
          acc[a] = clamp((v - rv[a]) / h, -10, 10);
          rv[a] = v;
          s.x[a] = nx;
        }
      }
      if (s.parent >= 0) {
        const P = S[s.parent],
          o = s.pk * 3,
          f = s.pf;
        const a0 = P.r0[o],
          a1 = P.r0[o + 1],
          a2 = P.r0[o + 2],
          b0 = P.d[o],
          b1 = P.d[o + 1],
          b2 = P.d[o + 2];
        const qx = a1 * b2 - a2 * b1,
          qy = a2 * b0 - a0 * b2,
          qz = a0 * b1 - a1 * b0,
          cs = a0 * b0 + a1 * b1 + a2 * b2,
          kq = 1 / Math.max(0.2, 1 + cs);
        const base = s.base || (s.base = new Float64Array(s.n * 3));
        const rot = (vx, vy, vz, arr, j) => {
          const c0 = qy * vz - qz * vy,
            c1 = qz * vx - qx * vz,
            c2 = qx * vy - qy * vx;
          arr[j] = vx + c0 + kq * (qy * c2 - qz * c1);
          arr[j + 1] = vy + c1 + kq * (qz * c0 - qx * c2);
          arr[j + 2] = vz + c2 + kq * (qx * c1 - qy * c0);
        };
        for (let k = 0; k < (s.lat ? s.n * 3 : 3); k += 3) rot(s.r0[k], s.r0[k + 1], s.r0[k + 2], base, k);
        if (s.hasOff) {
          s.off0 = s.off0 || Float64Array.from(s.off);
          for (let k = 3; k < s.n * 3; k += 3) rot(s.off0[k], s.off0[k + 1], s.off0[k + 2], s.off, k);
        }
        const rv = s.rv || (s.rv = [0, 0, 0]);
        acc = s.ra || (s.ra = [0, 0, 0]);
        for (let a = 0; a < 3; a++) {
          const nx = P.x[o + a] + (P.x[o + 3 + a] - P.x[o + a]) * f,
            v = (nx - s.x[a]) / h;
          acc[a] = s.started ? clamp((v - rv[a]) / h, -10, 10) : 0;
          rv[a] = s.started ? v : 0;
          s.x[a] = nx;
        }
        s.started = true;
      }
      solve(s, h, acc);
      if (s.anySq) {
        for (let k = 0; k <= s.n; k++) s.sq[k] = s.sq[k] > 0.02 ? s.sq[k] * 0.85 : 0;
        s.anySq = s.sq.some((v) => v > 0);
      }
      near.length = 0;
      if (s.mat.collide !== false)
        for (let j = 0; j < movers.length; j++) {
          const m = movers[j],
            rr = m.bound + s.L + s.R,
            dx = m.cx - s.x[0],
            dy = m.cy - s.x[1],
            dz = m.cz - s.x[2];
          if (dx * dx + dy * dy + dz * dz < rr * rr) near.push(m);
        }
      if (near.length || s.staticNear || s.bond >= 0) {
        contact(s, h);
        s.anySq = true;
      }
    }
  }
  function write(out) {
    const O = out.strands,
      N = out.strandNormals;
    for (const s of S)
      for (let k = 0; k <= s.n; k++) {
        const q = (s.node + k) * 4,
          o = k * 3;
        O[q] = s.x[o];
        O[q + 1] = s.x[o + 1];
        O[q + 2] = s.x[o + 2];
        O[q + 3] = s.sq[k];
        if (s.sq[k] > 0) {
          N[q] = s.cn[o];
          N[q + 1] = s.cn[o + 1];
          N[q + 2] = s.cn[o + 2];
        } else {
          N[q] = N[q + 1] = N[q + 2] = 0;
        }
      }
  }
  function writeRest(out) {
    out.strandNormals.fill(0);
    for (const s of S)
      for (let k = 0; k <= s.n; k++) {
        const q = (s.node + k) * 4;
        for (let a = 0; a < 3; a++) out.strands[q + a] = s.rest[k * 3 + a];
        out.strands[q + 3] = 0;
      }
  }
  const KEYS = ['sk', 'd', 'w', 'x', 'U', 'Ua', 'sq', 'cn'];
  return {
    addStrands,
    finalize,
    step,
    write,
    writeRest,
    info: (h, i) => S[h.index + i],
    spans: () => [...S.map((s) => s.node), nodes],
    save() {
      return {
        tick,
        s: S.map((s) => ({
          a: KEYS.map((k) => s[k].slice()),
          bond: s.bond,
          bk: s.bk,
          bl: s.bl.slice(),
          cool: s.cool,
          bondT: s.bondT,
          hU: s.hU,
          anySq: s.anySq,
          rv: s.rv && s.rv.slice(),
          started: s.started,
          dragF: s.dragF,
        })),
      };
    },
    load(sn) {
      tick = sn.tick;
      S.forEach((s, i) => {
        const o = sn.s[i];
        KEYS.forEach((k, j) => s[k].set(o.a[j]));
        Object.assign(s, {
          bond: o.bond,
          bk: o.bk,
          cool: o.cool,
          bondT: o.bondT,
          hU: o.hU,
          anySq: o.anySq,
          started: o.started,
          dragF: o.dragF,
        });
        s.bl = o.bl.slice();
        if (o.rv) s.rv = o.rv.slice();
      });
    },
    channels: () => [
      { name: 'strands', stride: 4, mode: 'lerp', quant: 0.0005 },
      { name: 'strandNormals', stride: 4, mode: 'lerp', quant: 0.05 },
    ],
    get count() {
      return S.length;
    },
  };
}
