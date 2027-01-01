//
import { D2R } from './profile.js';
import { SQ3, CORNER, ACROSS, odd, jOf, cellHash, r4, meridian, bands } from './tiles.js';

export const GATE = 57;
export const K = {
  steel: 1,
  shell: 2,
  solid: 3,
  wall: 4,
  felt: 5,
  cap: 6,
  ptiles: 7,
  psteel: 8,
  inner: 9,
  edge: 10,
  abl: 11,
  ownTiles: 12,
  ownSteel: 13,
  ownFeature: 14,
  ownFeatureSteel: 15,
};
export const user = (kind, a = 0, b = 0) => [((GATE << 24) | (kind & 15) | ((a & 0xfffff) << 4)) >>> 0, b >>> 0];

export class Buf {
  constructor(cap = 4096) {
    this.n = 0;
    this.m = 0;
    this.v = new Float32Array(cap * 10);
    this.i = new Uint32Array(cap * 3);
  }
  vert(p, n, u, v, e = 100, ao = 1) {
    if ((this.n + 1) * 10 > this.v.length) {
      const w = new Float32Array(this.v.length * 2);
      w.set(this.v);
      this.v = w;
    }
    const o = this.n * 10,
      V = this.v;
    V[o] = p[0];
    V[o + 1] = p[1];
    V[o + 2] = p[2];
    V[o + 3] = n[0];
    V[o + 4] = n[1];
    V[o + 5] = n[2];
    V[o + 6] = u;
    V[o + 7] = v;
    V[o + 8] = e;
    V[o + 9] = ao;
    return this.n++;
  }
  //
  tri(a, b, c) {
    if (this.m + 3 > this.i.length) {
      const w = new Uint32Array(this.i.length * 2);
      w.set(this.i);
      this.i = w;
    }
    const V = this.v,
      A = a * 10,
      B = b * 10,
      C = c * 10;
    const ux = V[B] - V[A],
      uy = V[B + 1] - V[A + 1],
      uz = V[B + 2] - V[A + 2],
      wx = V[C] - V[A],
      wy = V[C + 1] - V[A + 1],
      wz = V[C + 2] - V[A + 2];
    const d = (uy * wz - uz * wy) * V[A + 3] + (uz * wx - ux * wz) * V[A + 4] + (ux * wy - uy * wx) * V[A + 5];
    this.i[this.m++] = a;
    if (d >= 0) {
      this.i[this.m++] = b;
      this.i[this.m++] = c;
    } else {
      this.i[this.m++] = c;
      this.i[this.m++] = b;
    }
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
}

export function assemble(name, list) {
  list = list
    .filter((q) => q.b.m)
    .map((q) =>
      q.b.dense && q.b.dense !== q.part.dense
        ? { b: q.b, part: { ...q.part, dense: q.part.dense ? [q.part.dense, q.b.dense] : q.b.dense } }
        : q,
    );
  let nv = 0,
    ni = 0;
  for (const { b } of list) {
    nv += b.n;
    ni += b.m;
  }
  const M = {
    positions: new Float32Array(nv * 3),
    normals: new Float32Array(nv * 3),
    uvs: new Float32Array(nv * 2),
    edges: new Float32Array(nv),
    ao: new Float32Array(nv),
    partIds: new Uint32Array(nv),
    indices: new Uint32Array(ni),
  };
  const parts = [],
    lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  let vo = 0,
    io = 0;
  list.forEach(({ b, part }, id) => {
    const a = [1e9, 1e9, 1e9],
      z = [-1e9, -1e9, -1e9],
      V = b.v;
    for (let i = 0; i < b.n; i++) {
      const s = i * 10,
        d = vo + i;
      for (let c = 0; c < 3; c++) {
        const q = V[s + c];
        M.positions[d * 3 + c] = q;
        M.normals[d * 3 + c] = V[s + 3 + c];
        if (q < a[c]) a[c] = q;
        if (q > z[c]) z[c] = q;
      }
      M.uvs[d * 2] = V[s + 6];
      M.uvs[d * 2 + 1] = V[s + 7];
      M.edges[d] = V[s + 8];
      M.ao[d] = V[s + 9];
      M.partIds[d] = id;
    }
    for (let c = 0; c < 3; c++) {
      lo[c] = Math.min(lo[c], a[c]);
      hi[c] = Math.max(hi[c], z[c]);
    }
    for (let i = 0; i < b.m; i++) M.indices[io + i] = b.i[i] + vo;
    parts.push({
      id,
      group: 'root',
      finish: 'paint-black',
      finishId: 3,
      emit: [0, 0, 0],
      role: null,
      tint: [1, 1, 1],
      age: 0.3,
      contact: 0,
      seed: 0.5,
      flags: 2,
      extent: [0, 0],
      start: io,
      count: b.m,
      bounds: { min: a, max: z },
      mass: 1,
      ...part,
    });
    vo += b.n;
    io += b.m;
  });
  return {
    name,
    lod: 0,
    bounds: { min: lo, max: hi },
    triangles: ni / 3,
    mass: 1,
    mesh: M,
    parts,
    joints: [],
    sockets: [],
    zones: [],
    lights: [],
    bodies: [],
    views: [],
    meta: {},
  };
}

const wrap180 = (a) => ((((a + 180) % 360) + 360) % 360) - 180;
const lines = (a, b, step, extra = []) => {
  const n = Math.max(1, Math.ceil((b - a) / step)),
    L = [];
  for (let k = 0; k <= n; k++) L.push(a + ((b - a) * k) / n);
  for (const e of extra) if (e > a + 1e-4 && e < b - 1e-4) L.push(e);
  L.sort((p, q) => p - q);
  return L.filter((v, k) => !k || v - L[k - 1] > 1e-4);
};

/*                                                            */
function clip(poly, nu, nv, d) {
  const out = [];
  for (let k = 0; k < poly.length; k++) {
    const A = poly[k],
      B = poly[(k + 1) % poly.length],
      da = A[0] * nu + A[1] * nv - d,
      db = B[0] * nu + B[1] * nv - d;
    if (da <= 0) out.push(A);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      out.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]);
    }
  }
  return out;
}
const dedupe = (poly) =>
  poly.filter((p, k) => {
    const q = poly[(k + 1) % poly.length];
    return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-5;
  });

const area = (poly) => {
  let a = 0;
  for (let k = 0; k < poly.length; k++) {
    const A = poly[k],
      B = poly[(k + 1) % poly.length];
    a += A[0] * B[1] - B[0] * A[1];
  }
  return a / 2;
};
const sstep = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/*                                                                                                  */
export function shieldPlan(pr, o = {}) {
  const P = o.pitch ?? 0.25,
    M = meridian(pr);
  const N0 = Math.round((2 * Math.PI * pr.R) / P),
    Rb0 = (N0 * P) / (2 * Math.PI);
  //
  const h0 = pr.half(pr.x0 + 1),
    snap = (h) => (Math.round((h * D2R * Rb0) / P) * P) / Rb0 / D2R;
  const shift = h0 > 0 && h0 < 179 ? snap(h0) - h0 : 0;
  let capX = null;
  for (let x = pr.noseX; x < pr.x1; x += 0.02)
    if (pr.half(x) >= 179.5) {
      capX = x;
      break;
    }
  //
  let hold = null;
  if (pr.capFixed != null && o.capLen === undefined) {
    capX = pr.capFixed;
    hold = { xa: capX, ha: pr.half(capX - 1e-3) };
  } else if (capX && o.ease !== false) {
    let xa = capX - 0.02;
    while (xa > pr.noseX && pr.half(xa - 0.05) < pr.half(xa) - 0.4) xa -= 0.05;
    const ha = pr.half(xa),
      run = (180 - ha) * D2R * pr.radius(xa);
    if (run > 0.3 && capX - xa < run * 1.2) {
      hold = { xa, ha };
      capX = xa + (capX - xa) * 0.5;
    }
    //
    const want = pr.x1 - (o.capLen ?? (5.5 * (pr.x1 - pr.noseX)) / 13.6);
    if (o.capLen !== false && capX > want + 1.2 && pr.half(want) > 0) {
      hold = { xa: Math.min(want, hold ? hold.xa : want), ha: pr.half(Math.min(want, hold ? hold.xa : want)) };
      capX = want;
    }
  }
  const outer = (x) => {
    if (hold && x >= capX) return 180;
    let h = hold && x > hold.xa ? hold.ha : pr.half(x);
    if (h <= 0 || h >= 179.5) return h;
    return Math.min(179, h + shift * (1 - sstep(h0 + 5, 170, h)));
  };
  //
  const S = pr.strip,
    sw = o.strip === true ? S?.w : (o.strip ?? (S?.on ? S.w : 0));
  const swA = sw > 0 && S ? (Math.max(1, Math.round(sw / (P / 2))) * P) / 2 / Rb0 / D2R : 0;
  const edgeIn = snap(h0) - swA;
  const lin = (a, b, v) => Math.min(1, Math.max(0, (v - a) / (b - a)));
  const strip = (x) =>
    swA ? Math.max(0, outer(x) - edgeIn) * lin(S.x0, S.x0 + S.ramp, x) * (1 - lin(S.x1 - S.ramp, S.x1, x)) : 0;
  const inner = (x) => {
    const h = outer(x);
    return h <= 0 || h >= 179.5 ? h : h - strip(x);
  };
  const plan = { ...pr, half: outer };
  //
  const breaks = o.breaks ?? (o.smallBands === true ? pr.breaks || [] : []);
  const B = bands(plan, M, P, {
    breaks,
    splits: capX ? [hold ? capX : capX + 0.01] : [],
    tipR: Math.max(0.6, (pr.tipR || 0.5) * 1.15),
    ...(o.bands || {}),
  });
  return { P, M, B, outer, inner, strip, swA, capX };
}

export function buildSkin(pr, o = {}) {
  const thick = o.thick ?? 0.035,
    base = o.base ?? 0;
  const lod = o.lod ?? 0;
  const SP = o.plan || shieldPlan(pr, o),
    { P, M, B } = SP,
    du = (P * SQ3) / 2;
  const list = [];
  const top = base + thick,
    low = base + thick * (o.edgeLow ?? 0.5),
    TW = o.taper ?? 0.08;
  const near = o.near; //
  const G = o.geo ? geoApi(pr, o, SP, list, { base, top, low, thick, lod }) : null;
  const cuts = pr.openings.map((c) => {
    const mid = wrap180((c.th0 + c.th1) / 2 - pr.centre),
      h = (c.th1 - c.th0) / 2;
    return { ...c, a0: mid - h, a1: mid + h };
  });
  let count = 0,
    solidCount = 0;
  const fxT = o.fxTiles ?? false;
  //
  const walls = new Buf();
  for (const bd of B) {
    const sc = bd.sc,
      tw = TW / sc,
      UO = 0,
      NC = bd.cols;
    const thOf = (v) => pr.centre + v / bd.Rb / D2R;
    const at = (u, v) => [M.xOf(bd.sOf(Math.min(bd.u1, Math.max(0, u)))), thOf(v)];
    const pt = (u, v, h) => {
      const [x, th] = at(u, v);
      return pr.point(x, th, h);
    };
    const nm = (u, v) => {
      const [x, th] = at(u, v);
      return pr.normal(x, th);
    };
    //
    const NE = bd.cols * 2,
      EW = new Float64Array(NE + 1);
    let emax = 0;
    for (let k = 0; k <= NE; k++) {
      const x = M.xOf(bd.sOf((k / NE) * bd.u1));
      const h = Math.min(180, SP.inner(Math.min(M.xOf(bd.s1) - 1e-3, Math.max(M.xOf(bd.s0) + 1e-3, x))));
      EW[k] = Math.min(180, h) * D2R * bd.Rb;
      emax = Math.max(emax, EW[k]);
    }
    const ew = (u) => {
      const f = Math.min(NE - 1e-9, Math.max(0, (u / bd.u1) * NE)),
        k = Math.floor(f);
      return EW[k] + (EW[k + 1] - EW[k]) * (f - k);
    };
    const jmax = Math.ceil(emax / P) + 1;
    const has = new Map(),
      key = (i, j) => (i + 8) * 4096 + j + 2048;
    const jw = (j) => (bd.full ? ((((j + (bd.N >> 1)) % bd.N) + bd.N) % bd.N) - (bd.N >> 1) : j);
    const j0 = bd.full ? -(bd.N >> 1) : -jmax,
      j1 = bd.full ? j0 + bd.N - 1 : jmax;
    const cells = [];
    const capEdge = bd.full && bd.idx > 0 && !B[bd.idx - 1].full ? SP.inner(M.xOf(bd.s0) - 0.01) : 0;
    for (let i = 0; i <= NC; i++) {
      const u = i * du - UO,
        x = M.xOf(bd.sOf(u));
      const ua = Math.max(0, u - (du * 2) / 3),
        ub = Math.min(bd.u1, u + (du * 2) / 3);
      const ea = ew(ua),
        eb = ew(ub),
        emin = Math.min(ea, eb, ew(u)),
        ehi = Math.max(ea, eb, ew(u));
      for (let j = j0; j <= j1; j++) {
        const v = (j + 0.5 * odd(i)) * P,
          a = v / bd.Rb / D2R;
        if (!bd.full && Math.abs(v) - P / 2 > ehi) continue;
        if (cuts.some((c) => x > c.x0 - du * 0.5 && x < c.x1 + du * 0.5 && a > c.a0 - 2 && a < c.a1 + 2)) continue;
        let poly = CORNER.map(([ca, cb]) => [((3 * i + ca) * du) / 3 - UO, ((2 * j + odd(i) + cb) * P) / 2]);
        if (i <= 1) poly = dedupe(clip(poly, -1, 0, 0));
        if (i >= NC - 1) poly = dedupe(clip(poly, 1, 0, bd.u1));
        let cut = null;
        if (capEdge && Math.abs(a) > capEdge + 0.5 && u - (du * 2) / 3 < tw && poly.length >= 3) {
          //
          cut = { nu: -1, nv: 0, d: 0, sg: 1, dist: (q) => q[0], share: area(poly) / (du * P), along: true };
        } else if (!bd.full && Math.abs(v) + P / 2 > emin - tw) {
          const sg = v >= 0 ? 1 : -1,
            m = (eb - ea) / (ub - ua),
            l = Math.hypot(m, 1);
          //
          const nu = -m / l,
            nv = sg / l,
            d = (ea - m * ua) / l;
          cut = { nu, nv, d, sg, dist: (q) => d - nu * q[0] - nv * q[1] };
          const a0 = area(poly);
          poly = dedupe(clip(poly, nu, nv, d));
          if (poly.length < 3) continue;
          cut.share = area(poly) / a0;
          if (cut.share < 0.01) continue;
        }
        if (poly.length < 3) continue;
        const c = { i, j, u, v, x, a, poly, cut, solid: !!near && near(x, pr.centre + a) };
        has.set(key(i, j), c);
        cells.push(c);
      }
    }
    const nb = (c, k) => {
      const i = c.i + ACROSS[k][0],
        vs = 2 * c.j + odd(c.i) + ACROSS[k][1];
      if (i < 0 || i > NC) return 'cut';
      return has.get(key(i, jw(jOf(i, vs)))) || null;
    };
    const shell = new Buf(8192),
      solid = new Buf(8192),
      edgeB = new Buf(2048);
    const first = bd.idx === 0,
      last = bd.idx === B.length - 1;
    const dirOf = (u, v) => {
      const sg = u > bd.u1 - 0.06 ? -1 : 1,
        p0 = pt(u, v, top),
        pu = pt(u + 0.05 * sg, v, top),
        pv = pt(u, v + 0.05, top);
      const un = (w) => {
        const l = Math.hypot(...w) || 1;
        return w.map((q) => q / l);
      };
      return [un([0, 1, 2].map((k) => (pu[k] - p0[k]) * sg)), un([0, 1, 2].map((k) => pv[k] - p0[k]))];
    };
    const band = G && {
      ...bd,
      du,
      P,
      top,
      base,
      low,
      thick,
      at,
      pt,
      nm,
      thOf,
      dirOf,
      cells,
      nb,
      ew,
      extra: [bd.u1 + UO, UO, bd.full ? bd.N : 0, sc],
      shell,
      solid,
      edge: edgeB,
      walls,
    };
    if (G) G.bands.push(band);
    for (const c of cells) {
      count++;
      const poly = c.poly;
      let mask = 0;
      const N6 = [];
      for (let k = 0; k < 6; k++) {
        N6.push(nb(c, k));
        if (N6[k]) mask |= 1 << k;
      }
      const cutU = c.i <= 1 || c.i >= NC - 1;
      const outer = [];
      for (let k = 0; k < poly.length; k++) {
        const A = poly[k],
          C = poly[(k + 1) % poly.length],
          mu = (A[0] + C[0]) / 2 - c.u,
          mv = (A[1] + C[1]) / 2 - c.v;
        if (c.cut && Math.abs(c.cut.dist(A)) < 1e-6 && Math.abs(c.cut.dist(C)) < 1e-6) {
          outer.push(2);
          continue;
        }
        if (cutU && Math.abs(A[0] - C[0]) < 1e-6) {
          const open =
            c.i <= 1
              ? first || (!B[bd.idx - 1].full && Math.abs(c.a) > SP.inner(M.xOf(bd.s0) - 0.01))
              : last
                ? o.cap === false
                : !B[bd.idx + 1].full && Math.abs(c.a) > SP.inner(M.xOf(bd.s1) + 0.01);
          outer.push(open ? 2 : c.solid ? 1 : 0);
          continue;
        }
        const e = ((Math.round((Math.atan2(mv, mu) / D2R - 30) / 60) % 6) + 6) % 6;
        const q = N6[e];
        outer.push(!q ? 2 : q !== 'cut' && q.solid !== c.solid ? 1 : 0);
      }
      if (mask !== 63) mask |= 64;
      const code = mask + 1;
      const wall = (A, C, hA, hC, kind, lo = base - 0.004) => {
        let eu = C[0] - A[0],
          ev = C[1] - A[1];
        const l = Math.hypot(eu, ev) || 1;
        eu /= l;
        ev /= l;
        const pa = pt(A[0], A[1], hA),
          pc = pt(C[0], C[1], hC),
          qa = pt(A[0], A[1], lo),
          qc = pt(C[0], C[1], lo);
        const [T, Bt] = dirOf((A[0] + C[0]) / 2, (A[1] + C[1]) / 2);
        const n = [0, 1, 2].map((k) => T[k] * ev - Bt[k] * eu);
        const w = kind === 2 ? 1 : 0,
          ao = kind === 2 ? 0.6 : 0.7;
        walls.quad(
          walls.vert(pa, n, 0, hA - base, w + 1, 1),
          walls.vert(pc, n, l * sc, hC - base, w + 1, 1),
          walls.vert(qc, n, l * sc, 0, w + 1, ao),
          walls.vert(qa, n, 0, 0, w + 1, ao),
        );
      };
      if (G?.cell) {
        const h = cellHash(c.i, jw(c.j), bd.seed);
        const v = G.cell(
          {
            i: c.i,
            j: jw(c.j),
            u: c.u,
            v: c.v,
            x: c.x,
            th: pr.centre + c.a,
            poly,
            cut: c.cut,
            solid: c.solid,
            near: c.solid,
            mask,
            code,
            outer,
            nb: N6,
            rnd: r4(h),
            rnd2: r4(h ^ 0x51ed27),
            seed: bd.seed,
            wall,
            band,
          },
          G,
        );
        if (v === false) {
          count--;
          continue;
        }
        if (v === true) {
          if (c.solid) solidCount++;
          continue;
        }
      }
      if (c.cut) {
        //
        const cut = c.cut,
          dist = cut.dist,
          cu = Math.min(bd.u1, Math.max(0, c.u));
        const H = (q) => {
          const t = Math.min(1, Math.max(0, dist(q) / tw));
          return low + (top - low) * t;
        };
        const [T, Bt] = dirOf(cu, c.v),
          n0 = nm(cu, c.v);
        const slope = (0.3 * (top - low)) / (tw * sc);
        const out3 = [0, 1, 2].map((k) => T[k] * cut.nu + Bt[k] * cut.nv);
        const nAt = (q) => {
          const t = 1 - Math.min(1, Math.max(0, dist(q) / tw));
          const n = [0, 1, 2].map((k) => n0[k] + out3[k] * slope * t),
            l = Math.hypot(...n);
          return n.map((v) => v / l);
        };
        for (const pp of [
          dedupe(clip(poly, cut.nu, cut.nv, cut.d - tw)),
          dedupe(clip(poly, -cut.nu, -cut.nv, -(cut.d - tw))),
        ]) {
          if (pp.length < 3 || Math.abs(area(pp)) < 1e-7) continue;
          const ids = pp.map((q) =>
            edgeB.vert(pt(q[0], q[1], H(q)), nAt(q), q[0] + UO, q[1], (cut.along ? 5000 : 1000) + Math.max(0, dist(q))),
          );
          for (let k = 1; k < ids.length - 1; k++) edgeB.tri(ids[0], ids[k], ids[k + 1]);
        }
        if (c.solid) solidCount++;
        for (let k = 0; k < poly.length; k++)
          if (outer[k] || c.solid) {
            const A = poly[k],
              C = poly[(k + 1) % poly.length];
            wall(A, C, H(A), H(C), outer[k] || 1, outer[k] ? base - 0.004 : Math.min(H(A), H(C)) - 0.006);
          }
        continue;
      }
      if (!c.solid) {
        const ids = poly.map((q) => shell.vert(pt(q[0], q[1], top), nm(q[0], q[1]), q[0] + UO, q[1], code));
        for (let k = 1; k < ids.length - 1; k++) shell.tri(ids[0], ids[k], ids[k + 1]);
        for (let k = 0; k < poly.length; k++)
          if (outer[k]) wall(poly[k], poly[(k + 1) % poly.length], top, top, outer[k]);
      } else {
        solidCount++;
        const h = cellHash(c.i, c.j, bd.seed),
          r = r4(h),
          r2 = r4(h ^ 0x51ed27);
        //
        const seat = o.seat ?? 1;
        const dz = (r[0] - 0.5) * 0.0016 * seat,
          tu = (r2[0] - 0.5) * 0.012 * seat,
          tv = (r2[1] - 0.5) * 0.012 * seat;
        const H = (q) => top + dz + (tu * (q[0] - c.u) + tv * (q[1] - c.v)) * sc;
        const n0 = nm(c.u, c.v),
          [T, Bt] = dirOf(c.u, c.v);
        let nf = [0, 1, 2].map((k) => n0[k] - T[k] * tu - Bt[k] * tv);
        const ln = Math.hypot(...nf);
        nf = nf.map((q) => q / ln);
        const F = poly.map((q) => solid.vert(pt(q[0], q[1], H(q)), nf, q[0] + UO, q[1], code));
        for (let k = 1; k < F.length - 1; k++) solid.tri(F[0], F[k], F[k + 1]);
        for (let k = 0; k < poly.length; k++) {
          const A = poly[k],
            C = poly[(k + 1) % poly.length];
          wall(A, C, H(A), H(C), outer[k] === 2 ? 2 : 1, outer[k] ? base - 0.004 : top - 0.006);
        }
      }
    }
    const extra = [bd.u1 + UO, UO, bd.full ? bd.N : 0, sc];
    list.push({
      b: shell,
      part: {
        name: 'skin-tiles-' + bd.idx,
        user: user(K.shell, bd.idx, bd.seed),
        extra,
        fxSurface: fxT,
        skin: 'tiles',
      },
    });
    list.push({
      b: solid,
      part: {
        name: 'skin-tiles-solid-' + bd.idx,
        user: user(K.solid, bd.idx, bd.seed),
        extra,
        fxSurface: fxT,
        skin: 'tiles',
      },
    });
    list.push({
      b: edgeB,
      part: {
        name: 'skin-tiles-edge-' + bd.idx,
        user: user(K.edge, bd.idx, bd.seed),
        extra,
        fxSurface: fxT,
        skin: 'tiles',
      },
    });
  }
  list.push({
    b: walls,
    part: { name: 'skin-tile-walls', skin: 'tiles', user: user(K.wall), extra: [thick, 0, 0, 0], fxSurface: false },
  });
  //
  if (SP.swA) {
    const S = pr.strip,
      ab = new Buf(4096),
      n = Math.ceil((S.x1 - S.x0) / (lod ? 0.5 : 0.2)),
      m = 6;
    for (const sg of [-1, 1]) {
      const rows = [];
      for (let k = 0; k <= n; k++) {
        const x = S.x0 + ((S.x1 - S.x0) * k) / n,
          a0 = SP.inner(x),
          a1 = SP.outer(x),
          w = (a1 - a0) * D2R * pr.R;
        const row = [];
        for (let q = 0; q <= m; q++) {
          const t = q / m,
            th = pr.centre + sg * (a0 + (a1 - a0) * t),
            hh = low + (base + thick * 0.7 - low) * Math.min(1, w / 0.3) * (q === m ? 0 : q === 0 ? 0.3 : 1);
          row.push(ab.vert(pr.point(x, th, hh), pr.normal(x, th), x, w * t, 10 + w));
        }
        const th = pr.centre + sg * a1,
          p1 = pr.point(x, th, low),
          p2 = pr.point(x, th, base - 0.004),
          r = th * D2R,
          wn = [0, -Math.sin(r) * sg, Math.cos(r) * sg];
        row.push(ab.vert(p1, wn, x, w, 10 + w, 0.9), ab.vert(p2, wn, x, w, 10 + w, 0.6));
        rows.push(row);
      }
      for (let k = 0; k < n; k++) {
        for (let q = 0; q < m; q++) ab.quad(rows[k][q], rows[k + 1][q], rows[k + 1][q + 1], rows[k][q + 1]);
        ab.quad(rows[k][m + 1], rows[k + 1][m + 1], rows[k + 1][m + 2], rows[k][m + 2]);
      }
    }
    list.push({
      b: ab,
      part: { name: 'skin-ablative', user: user(K.abl), extra: [S.x0, S.x1, 0, 0], fxSurface: false, skin: 'tiles' },
    });
  }
  //
  const seg = lod ? 96 : 192,
    dth = 360 / seg;
  const xs = (a, b) => {
    const L = [a];
    let x = a;
    while (x < b - 1e-6) {
      const r = pr.radius(x, pr.centre);
      const st =
        x < pr.noseX - 1e-3 ? Math.min(pr.ring, pr.noseX - x) : Math.max(0.08, Math.min(lod ? 1.0 : 0.5, r * 0.25));
      x = Math.min(b, x + Math.max(st, 0.05));
      L.push(x);
    }
    return L;
  };
  const revolve = (buf, X, TH, h, uvf, inward = false, skip = null) => {
    const id = X.map((x) =>
      TH.map((th) => {
        const n = pr.normal(x, th),
          [u, v] = uvf(x, th);
        return buf.vert(pr.point(x, th, h), inward ? n.map((q) => -q) : n, u, v, 100, inward ? 0.3 : 1);
      }),
    );
    for (let a = 0; a < X.length - 1; a++)
      for (let b = 0; b < TH.length - 1; b++) {
        if (skip && skip((X[a] + X[a + 1]) / 2, (TH[b] + TH[b + 1]) / 2)) continue;
        buf.quad(id[a][b], id[a + 1][b], id[a + 1][b + 1], id[a][b + 1]);
      }
  };
  //
  const end = B.length ? B[B.length - 1] : null;
  if (end && o.cap !== false && end.s1 < M.len - 0.02 && pr.half(M.xOf(end.s1 + 0.01)) > 0) {
    const cap = new Buf(),
      xa = M.xOf(end.s1),
      X = [];
    for (let k = 0; k <= 12; k++) X.push(M.xOf(end.s1 + ((M.len - end.s1) * k) / 12));
    const full = pr.half(xa) >= 179.5,
      hh = full ? 180 : pr.half(xa);
    revolve(cap, X, lines(pr.centre - hh, pr.centre + hh, 5), top, (x, th) => [
      M.sOf(x) - end.s1,
      (th - pr.centre) * D2R * 0.5,
    ]);
    list.push({
      b: cap,
      part: {
        name: 'skin-cap',
        user: user(K.cap),
        extra: [M.len - end.s1, M.rOf(end.s1), 0, 0],
        fxSurface: fxT,
        skin: 'tiles',
      },
    });
  }
  if (o.steel === 'under') {
    //
    const st = new Buf(8192),
      X = xs(pr.x0, pr.x1),
      n = lod ? 32 : 64;
    if (SP.capX) {
      X.push(SP.capX);
      X.sort((a, b) => a - b);
    }
    const rows = X.map((x) => {
      const h = Math.min(180, Math.max(pr.half(x), SP.outer(x)) + 4);
      return Array.from({ length: n + 1 }, (_, k) => {
        const th = pr.centre - h + (2 * h * k) / n;
        return st.vert(pr.point(x, th, base - 0.0015), pr.normal(x, th), x, (th - pr.centre) * D2R * pr.R);
      });
    });
    for (let a = 0; a < X.length - 1; a++)
      for (let b = 0; b < n; b++) st.quad(rows[a][b], rows[a + 1][b], rows[a + 1][b + 1], rows[a][b + 1]);
    list.push({
      b: st,
      part: {
        name: 'skin-steel-under',
        user: user(K.steel),
        extra: [0, 0, 0, 0],
        finish: 'brushed',
        finishId: 9,
        fxSurface: o.fxSteel ?? false,
        skin: 'steel',
      },
    });
  } else if (o.steel !== false) {
    const st = new Buf(16384);
    const ex = cuts.flatMap((c) => [c.x0, c.x1]).filter((x) => x > pr.x0 && x < pr.x1);
    const X = [...xs(pr.x0, pr.x1), ...ex].sort((a, b) => a - b).filter((v, k, A) => !k || v - A[k - 1] > 1e-4);
    const TH = lines(
      -180,
      180,
      dth,
      cuts.flatMap((c) => [c.a0, c.a1]),
    ).map((a) => a + pr.centre);
    const skip = (x, th) => {
      const a = th - pr.centre;
      return cuts.some((c) => x > c.x0 && x < c.x1 && a > c.a0 && a < c.a1);
    };
    //
    revolve(st, X, TH, base, (x, th) => [x, (th - pr.centre) * D2R * pr.R], false, skip);
    //
    for (const c of cuts) {
      const cr = Math.min(c.corner || 0, (c.x1 - c.x0) / 2, ((c.a1 - c.a0) / 2) * D2R * pr.R);
      if (!(cr > 0.01)) continue;
      const ca = cr / pr.R / D2R,
        V = (x, a) => st.vert(pr.point(x, a + pr.centre, base), pr.normal(x, a + pr.centre), x, a * D2R * pr.R);
      for (const [sx, sa] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ]) {
        const ex0 = sx < 0 ? c.x0 : c.x1,
          ea0 = sa < 0 ? c.a0 : c.a1,
          k0 = V(ex0, ea0);
        let prev = -1;
        for (let q = 0; q <= 8; q++) {
          const t = ((q / 8) * Math.PI) / 2,
            v = V(ex0 - sx * cr * (1 - Math.cos(t)), ea0 - sa * ca * (1 - Math.sin(t)));
          if (prev >= 0) st.tri(k0, prev, v);
          prev = v;
        }
      }
    }
    list.push({
      b: st,
      part: {
        name: 'skin-steel',
        user: user(K.steel),
        extra: [0, 0, 0, 0],
        finish: 'brushed',
        finishId: 9,
        fxSurface: o.fxSteel ?? false,
        skin: 'steel',
      },
    });
    if (o.inner !== false) {
      const inn = new Buf();
      revolve(
        inn,
        xs(pr.x0, Math.min(pr.x1, pr.x0 + 8)),
        lines(0, 360, 10),
        base - 0.01,
        (x, th) => [x, th * D2R * pr.R],
        true,
      );
      list.push({ b: inn, part: { name: 'skin-inner', user: user(K.inner), extra: [0, 0, 0, 0], fxSurface: false } });
    }
  }
  if (G) {
    G.finish({ xs, revolve, lines, cuts });
    G.pending = list.filter((q) => !q.b.m && (q.b.dense || q.part.dense));
  }
  const m = assemble(
    o.name || 'starship-skin',
    o.onlyOwn ? list.filter((q) => q.part.user && (q.part.user[0] & 15) >= 12) : list,
  );
  m.meta = { skin: { tiles: count, solid: solidCount, bands: B.length, pitch: P, thick, triangles: m.triangles } };
  m.lod = lod;
  if (G) Object.defineProperty(m, 'geo', { value: G, enumerable: false, configurable: true });
  return m;
}

const OWN = { tiles: K.ownTiles, steel: K.ownSteel, feature: K.ownFeature, featureSteel: K.ownFeatureSteel };
/*                                                                                                              */
export function ownPart(kind = 'steel', o = {}) {
  const { tag = 0, band, hull = false, name, ...rest } = o;
  const seed = rest.seed ?? band?.seed ?? 0,
    extra = rest.extra ?? band?.extra ?? [0, 0, 0, 0];
  delete rest.seed;
  delete rest.extra;
  const k = OWN[kind] ?? kind,
    steel = k === K.ownSteel || k === K.ownFeatureSteel || k === K.steel || k === K.psteel;
  return {
    name: name || `skin-${kind}-${tag}`,
    user: user(k, (tag & 0xffff) | (band && k >= 12 ? 0x40000 : 0) | (hull && k >= 12 ? 0x80000 : 0), seed),
    extra,
    fxSurface: false,
    flags: 2,
    tint: [1, 1, 1],
    ...(steel ? { finish: 'brushed', finishId: 9 } : { finish: 'paint-black', finishId: 3 }),
    skin: steel ? 'steel' : 'tiles',
    ...rest,
  };
}
function geoApi(pr, o, plan, list, dims) {
  const { env, mods } = o.geo;
  const live = mods.filter((m) => m.cell || m.geometry);
  const drop = (m, e) => {
    m.fail(e);
  };
  const G = {
    ...env,
    ...dims,
    profile: pr,
    plan,
    opts: o,
    list,
    bands: [],
    Buf,
    K,
    user,
    clip,
    assemble,
    cellHash,
    r4,
    CORNER,
    ACROSS,
    /*                                                                                */
    part(kind, opt = {}) {
      const b = new Buf(1024);
      list.push({ b, part: ownPart(kind, opt) });
      return b;
    },
    ownPart,
    /*                                                    */
    hide(test) {
      for (let k = list.length - 1; k >= 0; k--) {
        const n = list[k].part.name || '';
        if (typeof test === 'function' ? test(list[k].part) : test instanceof RegExp ? test.test(n) : n === test)
          list.splice(k, 1);
      }
    },
    near: (x, th) => !!o.near && o.near(x, th),
  };
  const cells = live.filter((m) => m.cell);
  if (cells.length)
    G.cell = (c) => {
      for (const m of cells) {
        if (!m.cell) continue;
        let v;
        try {
          G.cfg = m.cfg;
          v = m.cell(c, G);
        } catch (e) {
          drop(m, e);
          m.cell = null;
          continue;
        }
        if (v === true || v === false) return v;
      }
    };
  G.finish = (more) => {
    Object.assign(G, more);
    for (const m of live)
      if (m.geometry) {
        const keep = list.slice();
        try {
          G.cfg = m.cfg;
          m.geometry(G);
        } catch (e) {
          list.length = 0;
          list.push(...keep);
          drop(m, e);
        }
      }
  };
  return G;
}
