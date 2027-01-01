import {
  rng,
  TAU,
  GOLD,
  UP,
  add,
  sub,
  mul,
  mad,
  cross,
  dot,
  len,
  norm,
  mix3,
  basis,
  clamp,
  M_STEM,
  M_LEAF,
  M_PETAL,
  STRAP,
  ROUND,
} from './grow.js';
import { LOD_CODE } from './lodshader.js';

export const LOD = true;
export const PICK = { chervil: 6, daisy: 4 };

export const RW = 32;
const TUBE = 0,
  FLORET = 1,
  PINNA = 2,
  POD = 3,
  BLADE = 4,
  DISC = 5,
  FINE = 6;
const KINDS = 7,
  LEVELS = 4;

function templates() {
  const V = [],
    I = [],
    T = [];
  let first = 0;
  const begin = () => {
    first = I.length;
  };
  const grid = (part, nu, nv, aux = 0) => {
    const o = V.length / 4;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) V.push(part, i / nu, j / nv, aux);
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = o + j * (nu + 1) + i,
          b = a + 1,
          c = a + nu + 1,
          d = c + 1;
        I.push(a, b, d, a, d, c);
      }
  };
  const end = () => {
    T.push([first, I.length - first]);
  };
  const def = (fn) => {
    begin();
    fn();
    end();
  };
  def(() => grid(0, 24, 16));
  def(() => grid(0, 8, 6));
  def(() => grid(1, 1, 4));
  def(() => grid(1, 1, 2));
  def(() => {
    for (let k = 0; k < 5; k++) grid(k, 2, 4);
    grid(5, 6, 2);
    grid(6, 5, 3);
    for (let k = 0; k < 5; k++) {
      grid(7 + k, 1, 1);
      grid(12 + k, 3, 2);
    }
    grid(17, 1, 1);
    grid(18, 1, 1);
  });
  def(() => {
    for (let k = 0; k < 5; k++) grid(k, 1, 2);
  });
  def(() => grid(20, 2, 2));
  def(() => grid(20, 1, 1));
  def(() => {
    for (let k = 0; k < 9; k++) grid(k, 2, 6);
    grid(9, 1, 4);
  });
  def(() => {
    for (let k = 0; k < 9; k++) grid(k, 1, 3);
  });
  def(() => grid(20, 2, 4));
  def(() => grid(20, 1, 2));
  def(() => grid(0, 10, 8));
  def(() => grid(0, 6, 4));
  def(() => grid(1, 1, 2));
  def(() => grid(1, 1, 2));
  def(() => grid(0, 6, 14));
  def(() => grid(0, 2, 5));
  def(() => grid(0, 1, 3));
  def(() => grid(0, 1, 2));
  def(() => {
    grid(0, 20, 5);
    for (let k = 0; k < 160; k++) grid(1, 5, 2, k);
  });
  def(() => grid(0, 12, 3));
  def(() => grid(0, 8, 2));
  def(() => grid(0, 6, 1));
  def(() => grid(0, 5, 3));
  def(() => grid(1, 1, 2));
  def(() => grid(1, 1, 2));
  def(() => grid(1, 1, 1));
  return { V: new Float32Array(V), I: new Uint32Array(I), T };
}

export class Recorder {
  constructor(B) {
    this.B = B;
    this.plants = [];
    this.cur = null;
    this.cl = null;
    this.mute = 0;
    this.last = null;
    this.at = null;
  }
  start(sp, p, H) {
    this.cur = { sp, p, H, clusters: [], root: -1 };
    this.plants.push(this.cur);
    this.stemC = null;
    this.B.rec = this;
  }
  stop() {
    this.B.rec = null;
    this.cur = null;
    this.cl = null;
  }
  cluster(type, info) {
    const c = { type, info, items: [], umb: null };
    this.cur.clusters.push(c);
    return c;
  }
  begin(type, info) {
    this.cl = this.cluster(type, info);
    this.at = null;
  }
  finish() {
    this.cl = null;
    this.at = null;
  }
  umbellet(u) {
    this.cl.umb = { ...u, florets: [] };
    (this.cl.umbs ||= []).push(this.cl.umb);
    this.at = null;
  }
  target() {
    if (this.cl) return this.cl;
    if (!this.stemC) this.stemC = this.cluster(this.cur.sp === 'daisy' ? 'daisy' : 'stem', {});
    return this.stemC;
  }
  add(it) {
    it.umb = this.cl?.umb || null;
    it.at = this.at;
    this.target().items.push(it);
    this.last = it;
    return it;
  }
  push(cls, off) {
    if (this.cur.root < 0) this.cur.root = this.B.cur;
    if (this.last && !this.last.ref) this.last.ref = [cls, off];
  }
  stem(a, b, r, col, bend, o) {
    this.add({ k: 'stem', a, b, r, col, bend, taper: o.taper ?? 0.6, mat: o.mat ?? M_STEM });
  }
  leaf(p, d, L, hw, shape, col, sd, bend, o) {
    if (this.mute) return;
    this.add({ k: 'leaf', p, d, L, hw, shape, col, sd, bend, fold: o.fold ?? 0.25, mat: o.mat ?? M_LEAF });
  }
  pod(p, d, L, hw, col, mat) {
    this.add({ k: 'pod', p, d, L, hw, col, mat });
  }
  floret(p, n, r, col, a0, k, o) {
    this.add({ k: 'floret', p, n, r, col, a0, nk: k, cup: o.cup ?? 0.35, outer: o.outer || 0, outDir: o.outDir });
    this.mute = 1;
  }
  end() {
    this.mute = 0;
  }
}

const ERR = {
  umbel: [0, 0.0005, 0.0014, 0.0045],
  fern: [0, 0.0008, 0.0016, 0.006],
  stem: [0, 0.0008, 0.0016, 0.006],
  daisy: [0, 0.0007, 0.0016, 0.005],
};

const BUDGET = 2.2e6;

export function buildSource(rec) {
  const B = rec.B,
    R = rng(977),
    clusters = [];
  const lit = (it) => {
    if (!it.ref) return [1, 1];
    const b = B.buf[it.ref[0]];
    return [b[it.ref[1] + 21], b[it.ref[1] + 22]];
  };
  for (const pl of rec.plants) {
    const list = [];
    for (const c of pl.clusters) {
      if (c.type === 'daisy') {
        const head = {
          type: 'daisy',
          info: {},
          items: c.items.filter((i) => i.k === 'pod' || (i.k === 'leaf' && i.mat === M_PETAL)),
        };
        const body = { type: 'stem', info: { daisy: true }, items: c.items.filter((i) => !head.items.includes(i)) };
        list.push(head, body);
      } else list.push(c);
    }
    for (const c of list) {
      if (!c.items.length) continue;
      const C = {
        type: c.type,
        root: pl.root,
        rec: [[], [], [], []],
        lo: [1e9, 1e9, 1e9],
        hi: [-1e9, -1e9, -1e9],
        err: ERR[c.type],
      };
      const grow = (p, r = 0) => {
        for (let k = 0; k < 3; k++) {
          C.lo[k] = Math.min(C.lo[k], p[k] - r);
          C.hi[k] = Math.max(C.hi[k], p[k] + r);
        }
      };
      const emit = (
        lv,
        kind,
        p,
        size,
        ax,
        sd,
        k0,
        col,
        mat,
        L,
        bend = [0, 0, 0],
        k1 = 0,
        h = [0, 0, 0, 1],
        seed = R(),
      ) => {
        const r = [
          p[0],
          p[1],
          p[2],
          size,
          ax[0],
          ax[1],
          ax[2],
          kind,
          sd[0],
          sd[1],
          sd[2],
          k0,
          col[0],
          col[1],
          col[2],
          mat,
          pl.root,
          L[0],
          L[1],
          seed,
          bend[0],
          bend[1],
          bend[2],
          k1,
          0,
          0,
          0,
          0,
          h[0],
          h[1],
          h[2],
          h[3],
        ];
        for (const l of lv) C.rec[l].push(r);
        grow(p, size);
        grow(add(p, kind === FLORET || kind === DISC ? [0, 0, 0] : ax), size);
        return r;
      };
      const side = (ax) => basis(norm(ax))[0];
      const tube = (lv, a, b, r, col, L, bend, taper = 0.8, swell = 0, mat = M_STEM, ridge = 1) => {
        const ax = sub(b, a);
        if (len(ax) < 1e-5) return;
        emit(lv, r < 0.0018 ? FINE : TUBE, a, r, ax, side(ax), taper, col, mat, L, bend || [0, 0, 0], swell, [
          ridge,
          0,
          0,
          1,
        ]);
      };
      const ALL = [0, 1, 2, 3];
      if (c.type === 'umbel') {
        const { p, n, r, st } = c.info;
        const dry = st === 'dry' || st === 'nest';
        let fi = 0;
        const umbs = c.umbs || [];
        for (const u of umbs) {
          u.list = c.items.filter((i) => i.umb === u && i.k === 'floret');
        }
        for (const it of c.items) {
          const L = lit(it);
          if (it.k === 'stem') {
            if (it.umb && it.at) continue;
            const u = umbs.find((w) => w.q === it.b);
            if (u) {
              tube([0, 1], it.a, u.hub, it.r * 0.7, it.col, L, it.bend, it.taper, 0, it.mat, 0.5);
              tube([2, 3], it.a, it.b, it.r * 0.85, it.col, L, it.bend, it.taper, 0, it.mat, 0.5);
            } else tube(ALL, it.a, it.b, it.r * 0.7, it.col, L, it.bend, it.taper, 0, it.mat, 0.5);
          } else if (it.k === 'leaf') {
            emit([0, 1, 2], BLADE, it.p, it.hw * 1.1, mul(it.d, it.L), it.sd, 1, it.col, M_LEAF, L, it.bend, 0.3);
          } else if (it.k === 'pod') {
            const keep = fi++ % 2 === 0,
              sd = side(it.d),
              s = R();
            if (it.umb) tube([0, 1], it.umb.hub, it.p, 0.0005, dry ? it.col : it.umb.rayC, L, null, 1);
            const fruit = st === 'seed' || st === 'old' || dry;
            emit(
              [0, 1, 2],
              POD,
              it.p,
              it.hw * 0.9,
              mul(it.d, it.L),
              sd,
              fruit ? 1 : 0,
              it.col,
              it.mat,
              L,
              [0, 0, 0],
              0,
              [0, 0, 0, 1],
              s,
            );
            if (keep)
              emit(
                [3],
                POD,
                it.p,
                it.hw * 1.25,
                mul(it.d, it.L * 1.15),
                sd,
                fruit ? 1 : 0,
                it.col,
                it.mat,
                L,
                [0, 0, 0],
                0,
                [0, 0, 0, 1],
                s,
              );
          } else if (it.k === 'floret') {
            const u = it.umb,
              at = it.at,
              keep = fi++ % 2 === 0,
              s = R();
            let od = it.outDir || (u ? add(mul(u.rad, u.f), at ? at.rd : [0, 0, 0]) : basis(it.n)[0]);
            od = mad(od, it.n, -dot(od, it.n));
            od = len(od) > 1e-4 ? norm(od) : basis(it.n)[0];
            const zyg = it.outer ? 0.8 : u && at ? clamp((u.f - 0.4) * 1.2) * clamp((at.ff - 0.4) * 1.5) * 0.5 : 0;
            const size = it.r * (it.nk > 3 ? 1.02 : 0.95);
            const cup = it.cup * R.r(0.7, 1.3);
            const m = 3,
              sub3 = size * 0.6;
            if (u) {
              const [t2, b2] = basis(u.un),
                N = u.list.length * m,
                j0 = u.list.indexOf(it);
              for (let j = 0; j < m; j++) {
                const idx = j0 * m + j,
                  ff = Math.sqrt((idx + 0.5) / N),
                  aa = idx * GOLD + u.f * 7 + R.g(0.2);
                const rd = add(mul(t2, Math.cos(aa)), mul(b2, Math.sin(aa)));
                const fp = mad(mad(u.q, rd, u.ur * 1.08 * ff), u.un, u.ur * (0.3 - 0.5 * ff * ff) + R.g(u.ur * 0.06));
                const fn = norm(add(mad(u.un, rd, ff * 0.9), R.v(0.15)));
                let o2 = add(mul(u.rad, u.f * 1.5), rd);
                o2 = mad(o2, fn, -dot(o2, fn));
                o2 = len(o2) > 1e-4 ? norm(o2) : basis(fn)[0];
                const z2 = clamp((u.f - 0.55) * 2.5) * clamp((ff - 0.55) * 2.5) * clamp(dot(rd, u.rad) + 0.4);
                const sz = u.fr * 0.6 * R.r(0.88, 1.12) * (1 + 0.2 * z2);
                tube([0, 1], u.hub, mad(fp, fn, -sz * 0.7), 0.00035, u.rayC, L, null, 1, 0, M_STEM, 0);
                emit(
                  [0, 1],
                  FLORET,
                  fp,
                  sz,
                  fn,
                  o2,
                  z2,
                  mul(it.col, R.r(0.96, 1.03)),
                  M_PETAL,
                  L,
                  [R() * TAU, cup * R.r(0.8, 1.2), 0],
                  0,
                  [0, 0, 0, 1],
                );
              }
            } else
              emit([0, 1], FLORET, it.p, size, it.n, od, zyg, it.col, M_PETAL, L, [it.a0, cup, 0], 0, [0, 0, 0, 1], s);
            if (u && keep) tube([2], u.hub, it.p, 0.0008, u.rayC, L, null, 1);
            emit([2], FLORET, it.p, size, it.n, od, zyg, it.col, M_PETAL, L, [it.a0, cup, 0], 0, [0, 0, 0, 1], s);
            if (keep)
              emit(
                [3],
                FLORET,
                it.p,
                size * 1.38,
                it.n,
                od,
                zyg,
                it.col,
                M_PETAL,
                L,
                [it.a0, cup, 0],
                0,
                [0, 0, 0, 1],
                s,
              );
          }
        }
        const L0 = lit(c.items[0]);
        if (!dry)
          emit([0, 1], POD, mad(p, n, -0.004), 0.0028, mul(n, 0.007), side(n), 2, [0.17, 0.22, 0.07], M_STEM, L0);
        for (const u of c.umbs || []) {
          if (st === 'nest' || dry) continue;
          const [t, b] = basis(u.un),
            a0 = R() * TAU;
          for (let k = 0; k < 5; k++) {
            const a = a0 + (k / 5) * TAU,
              rad = add(mul(t, Math.cos(a)), mul(b, Math.sin(a)));
            const d = norm(mad(rad, u.un, R.r(-0.9, -0.3))),
              Lb = u.ur * R.r(0.3, 0.42);
            emit(
              [0, 1],
              BLADE,
              u.hub,
              Lb * 0.16,
              mul(d, Lb),
              norm(cross(d, u.un)),
              1,
              mix3(u.rayC, [0.4, 0.42, 0.3], 0.25),
              M_LEAF,
              L0,
              mul(u.un, Lb * 0.12),
              0.3,
            );
          }
        }
      } else if (c.type === 'fern') {
        let li = 0;
        for (const it of c.items) {
          const L = lit(it);
          if (it.k === 'stem') {
            const main = it === c.items[0];
            tube(main ? ALL : [0, 1, 2], it.a, it.b, it.r, it.col, L, it.bend, it.taper, 0, it.mat, 0.6);
            continue;
          }
          if (it.k !== 'leaf') continue;
          const s = R(),
            keep = li++ % 2 === 0,
            curl = R.g(0.5),
            pairs = it.L > 0.03 ? 4 : 3;
          emit(
            [0, 1, 2],
            PINNA,
            it.p,
            it.hw,
            mul(it.d, it.L),
            it.sd,
            it.fold,
            it.col,
            M_LEAF,
            L,
            it.bend,
            curl,
            [pairs, 0, 0, 1],
            s,
          );
          if (keep)
            emit(
              [3],
              PINNA,
              it.p,
              it.hw * 1.35,
              mul(it.d, it.L * 1.2),
              it.sd,
              it.fold,
              it.col,
              M_LEAF,
              L,
              it.bend,
              curl,
              [pairs, 0, 0, 1],
              s,
            );
        }
        const f0 = c.items[0];
        if (f0 && c.info.L > 0.11) {
          const d = norm(mix3(c.info.d, UP, 0.6));
          emit(
            [0, 1],
            POD,
            mad(c.info.p, d, -0.01),
            0.0055,
            mul(d, 0.05),
            side(d),
            2,
            mix3(c.info.col, [0.3, 0.3, 0.2], 0.35),
            M_STEM,
            lit(f0),
          );
        }
      } else if (c.type === 'daisy') {
        const petals = c.items.filter((i) => i.k === 'leaf' && i.shape === STRAP),
          discs = c.items.filter((i) => i.k === 'leaf' && i.shape === ROUND),
          pod = c.items.find((i) => i.k === 'pod');
        if (pod && discs.length) {
          const n = pod.d,
            L = lit(discs[0]);
          let ctr = [0, 0, 0];
          for (const d of discs) ctr = add(ctr, mad(d.p, d.d, d.L / 2));
          ctr = mul(ctr, 1 / discs.length);
          const rd = discs[0].hw;
          emit(ALL, DISC, mad(ctr, n, -rd * 0.1), rd * 1.05, n, side(n), 0, discs[0].col, M_PETAL, L);
          const [t, b] = basis(n);
          for (let k = 0; k < 26; k++) {
            const a = k * GOLD,
              row = k < 13 ? 0 : 1,
              rad = add(mul(t, Math.cos(a)), mul(b, Math.sin(a)));
            const d = norm(mad(rad, n, row ? 0.35 : 0.6)),
              Lb = rd * (row ? 1.25 : 1.0);
            emit(
              k % 2 ? [0, 1] : [0, 1, 2],
              BLADE,
              mad(mad(ctr, n, -rd * (row ? 0.45 : 0.6)), rad, rd * 0.25),
              Lb * 0.2,
              mul(d, Lb),
              norm(cross(d, n)),
              3,
              mul(pod.col, R.r(0.9, 1.3)),
              M_LEAF,
              lit(pod),
              mul(n, -Lb * 0.08),
              0.2,
            );
          }
          emit([2, 3], POD, pod.p, pod.hw, mul(pod.d, pod.L), side(pod.d), 0, pod.col, M_STEM, lit(pod));
        }
        if (pod && discs.length && petals.length) {
          const n = pod.d,
            [t, b] = basis(n),
            rd = discs[0].hw;
          let ctr = [0, 0, 0];
          for (const d of discs) ctr = add(ctr, mad(d.p, d.d, d.L / 2));
          ctr = mul(ctr, 1 / discs.length);
          const avg = (f) => petals.reduce((s, i) => s + f(i), 0) / petals.length;
          const L0 = avg((i) => i.L),
            cup = avg((i) => dot(i.d, n)),
            arch = avg((i) => dot(i.bend, n)) / L0;
          const col = [0, 1, 2].map((k) => avg((i) => i.col[k])),
            Lt = [avg((i) => lit(i)[0]), avg((i) => lit(i)[1])];
          for (const it of petals) {
            R();
            R();
          }
          const Q = rng(Math.floor(Math.abs(ctr[0] * 1000 + ctr[2] * 7000)) + 1);
          const old = col[0] < 0.58,
            N = old ? 26 : 30,
            a0 = Q() * TAU;
          const ring = (N2, wk, lv) => {
            for (let i = 0; i < N2; i++) {
              if (old && Q() < 0.12) continue;
              const a = a0 + ((i + Q.g(0.15)) / N2) * TAU,
                rad = add(mul(t, Math.cos(a)), mul(b, Math.sin(a)));
              const row = i % 2,
                L = L0 * Q.r(0.9, 1.08),
                d = norm(mad(rad, n, cup * 0.8 + (row ? 0.07 : -0.03) + Q.g(0.06)));
              const sd = norm(cross(d, n)),
                nm = cross(sd, d);
              const hw = ((TAU * (rd + L * 0.45)) / N2) * 0.5 * wk;
              const p = mad(mad(ctr, rad, rd * 0.8), n, -rd * (row ? 0.12 : 0.2));
              emit(
                lv,
                BLADE,
                p,
                hw,
                mul(d, L * 1.05),
                sd,
                0,
                mul(col, Q.r(0.95, 1.03)),
                M_PETAL,
                Lt,
                mul(nm, (arch + Q.g(0.03)) * L),
                0.25,
                [Q.g(0.25), 0, 0, 1],
                Q(),
              );
            }
          };
          ring(N, 1.1, [0, 1, 2]);
          ring(20, 1.0, [3]);
        } else
          for (const it of petals)
            emit(ALL, BLADE, it.p, it.hw * 1.2, mul(it.d, it.L), it.sd, 0, it.col, M_PETAL, lit(it), it.bend, it.fold, [
              R.g(0.4),
              0,
              0,
              1,
            ]);
      } else {
        for (const it of c.items) {
          const L = lit(it);
          if (it.k === 'stem')
            tube(
              ALL,
              it.a,
              it.b,
              it.r,
              it.col,
              L,
              it.bend,
              it.taper,
              c.info.daisy ? 0 : 1,
              it.mat,
              c.info.daisy ? 0.5 : 1,
            );
          else if (it.k === 'leaf')
            emit(ALL, BLADE, it.p, it.hw * 1.15, mul(it.d, it.L), it.sd, 2, it.col, M_LEAF, L, it.bend, it.fold, [
              R.g(0.4),
              0,
              0,
              1,
            ]);
          else if (it.k === 'pod') emit(ALL, POD, it.p, it.hw, mul(it.d, it.L), side(it.d), 0, it.col, it.mat, L);
        }
      }
      C.c = C.lo.map((v, k) => (v + C.hi[k]) / 2);
      C.r = len(sub(C.hi, C.lo)) / 2 + 0.02;
      const fl = c.type === 'fern' ? 0.004 : c.type === 'umbel' ? 0.0015 : c.type === 'daisy' ? 0.001 : 0;
      C.fl = fl;
      clusters.push(C);
    }
  }
  const index = new Map();
  let n = 0;
  for (const C of clusters)
    for (const lv of C.rec)
      for (const r of lv)
        if (!index.has(r)) {
          index.set(r, n++);
          r[24] = C.c[0];
          r[25] = C.c[1];
          r[26] = C.c[2];
          r[27] = C.fl;
        }
  const data = new Float32Array(Math.max(1, n) * RW);
  for (const [r, i] of index) data.set(r, i * RW);
  const maxPer = new Array(KINDS * LEVELS).fill(0);
  for (const C of clusters) {
    C.lv = C.rec.map((lv, l) => {
      const g = [];
      for (let k = 0; k < KINDS; k++) {
        const ids = lv.filter((r) => r[7] === k).map((r) => index.get(r));
        if (ids.length) {
          g.push([k * LEVELS + l, Uint32Array.from(ids)]);
          maxPer[k * LEVELS + l] += ids.length;
        }
      }
      return g;
    });
    delete C.rec;
  }
  return { data, clusters, maxPer, count: n, roots: rec.plants.map((p) => p.root) };
}

export function createLod(ctx, src, rootBuf, swayBuf, rootOffset, code = LOD_CODE) {
  if (rootOffset) for (let i = 0; i < src.count; i++) src.data[i * RW + 16] += rootOffset;
  const tp = templates();
  const cap = src.maxPer.reduce((a, b) => a + b, 0) + 16;
  const bytes = src.data.byteLength,
    recB = ctx.buffer(src.data, 'storage'),
    tvB = ctx.buffer(tp.V, 'storage'),
    ib = ctx.buffer(tp.I, 'index');
  src.data = null;
  const list = new Uint32Array(cap * 2),
    listB = ctx.buffer(list.byteLength, 'storage');
  const bg = ctx.bindGroup([recB, rootBuf, swayBuf, tvB, listB]);
  const buckets = tp.T.map(() => []);
  const state = { on: true, err: 1, force: -1, tris: 0, per: [0, 0, 0, 0], inst: 0, draws: 0 };
  const BAND = 0.5;
  for (const C of src.clusters)
    C.tris = C.lv.map((lv) => lv.reduce((s, [t, ids]) => s + (tp.T[t][1] / 3) * ids.length, 0));
  const seen = [];
  const levelAt = (C, px) => {
    let l = 0;
    while (l < LEVELS - 1 && C.err[l + 1] <= px) l++;
    return l;
  };
  const select = (v) => {
    for (const b of buckets) b.length = 0;
    state.tris = 0;
    state.inst = 0;
    state.per.fill(0);
    seen.length = 0;
    const eye = v.camPos,
      pa = v.pixelAngle || 0.0005,
      force = ctx.params?.lodForce ?? state.force;
    let thr = Math.max(0.05, ctx.params?.lodErr ?? state.err);
    for (const C of src.clusters) {
      if (v.planes && v.planes.some?.((p) => p[0] * C.c[0] + p[1] * C.c[1] + p[2] * C.c[2] + p[3] < -C.r)) continue;
      C.d = Math.max(0.05, Math.hypot(C.c[0] - eye[0], C.c[1] - eye[1], C.c[2] - eye[2]) - C.r * 0.5) * pa;
      seen.push(C);
    }
    if (force < 0)
      for (let it = 0; it < 6; it++) {
        let sum = 0;
        for (const C of seen) sum += C.tris[levelAt(C, C.d * thr)];
        if (sum <= BUDGET) break;
        thr *= 1.25;
      }
    state.err = thr;
    for (const C of seen) {
      const px = C.d * thr;
      let l = 0,
        w = 0;
      if (force >= 0) l = Math.min(LEVELS - 1, Math.round(force));
      else {
        l = levelAt(C, px);
        if (l < LEVELS - 1) {
          const e = C.err[l + 1],
            e0 = e * (1 - BAND);
          if (px > e0) w = (px - e0) / (e - e0);
        }
      }
      const q = Math.round(w * 255);
      const put = (lv, mode) => {
        for (const [t, ids] of C.lv[lv]) {
          buckets[t].push([ids, (t | (q << 8) | (mode << 16) | (lv << 20)) >>> 0]);
          state.inst += ids.length;
        }
        state.tris += C.tris[lv];
        state.per[lv]++;
      };
      if (q <= 0) put(l, 0);
      else if (q >= 255) put(l + 1, 0);
      else {
        put(l, 1);
        put(l + 1, 2);
      }
    }
    let o = 0;
    const cmds = [];
    buckets.forEach((b, t) => {
      if (!b.length) return;
      const s = o;
      for (const [ids, f] of b)
        for (let i = 0; i < ids.length; i++) {
          list[o * 2] = ids[i];
          list[o * 2 + 1] = f;
          o++;
        }
      cmds.push([t, s, o - s]);
    });
    if (o) ctx.device.queue.writeBuffer(listB, 0, list, 0, o * 2);
    state.draws = cmds.length;
    return cmds;
  };
  const desc = {
    label: 'flowers-lod',
    code,
    layouts: [bg.layout],
    bindGroups: [bg.group],
    cull: 'none',
    alpha: 'coverage',
    shadow: false,
    reflect: false,
    contactClass: 'turf',
    visible: (v) => state.on && v.kind === 'main',
    draw(pass, v) {
      const cmds = select(v);
      if (!cmds.length) return;
      pass.setIndexBuffer(ib, 'uint32');
      for (const [t, s, n] of cmds) pass.drawIndexed(tp.T[t][1], n, tp.T[t][0], 0, s);
    },
  };
  const api = { d: null, state, ready: null };
  api.ready = Promise.resolve()
    .then(() => ctx.pipeline(desc))
    .then(
      (pl) => {
        if (!api.dead) api.d = ctx.addDraw({ ...desc, pipelines: pl });
        return api.d?.ready;
      },
      (e) => {
        ctx.warn('lod off: ' + e.message);
      },
    );
  const totals = [0, 1, 2, 3].map((l) =>
    src.clusters.reduce((a, C) => a + C.lv[l].reduce((s, [t, ids]) => s + (tp.T[t][1] / 3) * ids.length, 0), 0),
  );
  api.stats = () => ({
    ...state,
    per: [...state.per],
    clusters: src.clusters.length,
    records: src.count,
    mb: +(bytes / 1e6).toFixed(1),
    totals,
  });
  api.dispose = () => {
    api.dead = true;
    api.d?.remove();
    for (const b of [recB, tvB, ib, listB]) b.destroy();
  };
  return api;
}
