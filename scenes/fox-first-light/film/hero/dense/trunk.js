import { TAU, PI, clamp, sat, lerp, sstep, angd, rng, vn, cn, Store, MARK, NC } from './trunk-kit.js';
import { Stem, roots, knot, paper, layer } from './trunk-form.js';
import { strips, buttress, knob, sheet, lodge, dust } from './trunk-bold.js';

export const on = true;

export const hierarchy = {
  dropSmall: 0.35,
  attributes: {
    roughness: { weight: 0.02, edge: 0.5, only: 0 },
    aux2: { weight: 0.015, only: 0 },
    B3: { weight: 0.01, only: 0 },
    B0: { weight: 0.008, only: 0 },
    B7: { weight: 0.008, only: 0 },
    dscale: { weight: 0.01, only: 0 },
  },
};

export const TRUNK = {
  k: 1,
  top: 4.6,
  px: 2.6,
  edge: [0.0035, 0.01],
  maxTris: 900000,
  depth: 0.03,
  gap: 0.009,
  lane: 0.065,
  len: 0.13,
  crust: 1.0,
  roots: 1,
  burls: 1,
  lead: 1,
  peels: 1,
  fine: 1,
  snow: 1,
  light: 1.25,
  gain: 0.07,
  kinds: ['clump', 'veteran'],
};
export const wants = (info) => TRUNK.kinds.includes(info.kind) && (info.job?.hero ?? 1) > 0;

const APPROACH = [
  [-1.056, 2.427, -2.985, -0.633, 1.451, -15.096],
  [-0.806, 2.094, -5.814, -0.59, 1.356, -15.094],
  [-0.625, 1.807, -7.981, -0.542, 1.252, -15.091],
  [-0.494, 1.56, -9.642, -0.494, 1.145, -15.088],
  [-0.4, 1.353, -10.914, -0.448, 1.044, -15.085],
  [-0.334, 1.183, -11.888, -0.409, 0.957, -15.083],
  [-0.293, 1.055, -12.635, -0.379, 0.891, -15.081],
  [-0.275, 0.97, -13.207, -0.362, 0.855, -15.08],
  [-0.277, 0.928, -13.646, -0.36, 0.85, -15.08],
  [-0.283, 0.9, -13.983, -0.36, 0.85, -15.08],
];

const LOOK = {
  clump: {
    foot: 0.45,
    climb: 1.3,
    open: 0.6,
    wid: 0.05,
    lead: 0.3,
    gain: 0.0,
    stems: [
      {
        burls: [[1.38, 1.45, 0.11]],
        tears: [
          [0.85, 0.3, 0.7, 0.075],
          [1.1, -0.3, 0.5, 0.045, 0.8],
          [0.75, 1.0, 0.45, 0.05],
        ],
        sheets: [
          [1.1, 0.6, 0.3, 0.11],
          [1.6, -0.6, 0.28, 0.1],
        ],
        snow: [0.7, -0.7, 0.08, 0.3],
        knots: [[1.85, 0.2]],
      },
      {
        burls: [[1.15, -1.45, 0.11]],
        tears: [
          [0.85, 0.3, 0.7, 0.07],
          [1.1, -0.3, 0.45, 0.04, 0.8],
        ],
        sheets: [
          [1.5, -0.6, 0.28, 0.11],
          [1.3, 0.6, 0.26, 0.1],
        ],
        snow: [0.72, -0.6, 0.075, 0.28],
        knots: [[1.8, -0.2]],
      },
    ],
  },
  veteran: {
    foot: 0.55,
    climb: 1.7,
    open: 0.7,
    wid: 0.055,
    lead: 0.3,
    gain: -0.04,
    stems: [
      {
        burls: [[1.3, -1.45, 0.13]],
        tears: [
          [1.0, -0.25, 0.8, 0.085],
          [1.25, 0.3, 0.5, 0.05, 0.85],
          [0.9, -0.9, 0.55, 0.06],
          [1.62, -0.55, 0.45, 0.045, 0.7],
        ],
        sheets: [
          [1.05, -0.6, 0.32, 0.12, 0, 1],
          [1.65, -0.65, 0.3, 0.11],
        ],
        snow: [0.88, -0.75, 0.09, 0.32],
        knots: [[2.2, 0.1]],
      },
    ],
  },
};

function blur(F, nu, nr, rx, ry) {
  const T = new Float32Array(F.length),
    O = new Float32Array(F.length);
  for (let j = 0; j < nr; j++) {
    let s = 0;
    const o = j * nu;
    for (let k = -rx; k <= rx; k++) s += F[o + (((k % nu) + nu) % nu)];
    for (let k = 0; k < nu; k++) {
      T[o + k] = s / (2 * rx + 1);
      s += F[o + ((k + rx + 1) % nu)] - F[o + ((((k - rx) % nu) + nu) % nu)];
    }
  }
  for (let k = 0; k < nu; k++) {
    let s = 0;
    for (let j = -ry; j <= ry; j++) s += T[clamp(j, 0, nr - 1) * nu + k];
    for (let j = 0; j < nr; j++) {
      O[j * nu + k] = s / (2 * ry + 1);
      s += T[Math.min(nr - 1, j + ry + 1) * nu + k] - T[Math.max(0, j - ry) * nu + k];
    }
  }
  return O;
}

function pieces(g) {
  const nv0 = g.positions.length / 3,
    I = g.indices,
    P = g.positions,
    par = new Int32Array(nv0).map((_, i) => i),
    find = (a) => {
      while (par[a] !== a) a = par[a] = par[par[a]];
      return a;
    };
  const inAx = new Uint8Array(nv0);
  for (const ax of g.axes) inAx.fill(1, ax.v0, ax.v1);
  const used = new Uint8Array(nv0);
  for (let t = 0; t < I.length; t += 3)
    if (!inAx[I[t]]) {
      const a = find(I[t]);
      par[find(I[t + 1])] = a;
      par[find(I[t + 2])] = a;
      used[I[t]] = used[I[t + 1]] = used[I[t + 2]] = 1;
    }
  const groups = new Map();
  for (let v = 0; v < nv0; v++) {
    if (inAx[v] || !used[v]) continue;
    const m = g.material[v];
    if (m !== 5 && m !== 3 && m !== 2) continue;
    const r = find(v);
    let L = groups.get(r);
    if (!L) groups.set(r, (L = []));
    L.push(v);
  }
  const out = [];
  for (const L of groups.values()) {
    const c = [0, 0, 0];
    for (const v of L) for (let k = 0; k < 3; k++) c[k] += P[v * 3 + k] / L.length;
    out.push({ L, c, m: g.material[L[0]] });
  }
  return { inAx, list: out };
}

export function source(g, info) {
  if (!g.grown || !g.axes?.length) return null;
  const T = info.skeleton,
    sc = info.scale || 1,
    K = { ...TRUNK, ...(globalThis.__trunk || {}), m: 1 / sc };
  const M = new Store(200000),
    drop = new Uint8Array(g.positions.length / 3),
    joins = [];
  const face = info.face || [0, 1],
    sun = info.sun || [0.8, 0.1, -0.5];
  const seat = info.job?.seat,
    G = seat?.G;
  K.ground = (x, z) => {
    if (!G) return 0;
    const n = G.n,
      kk = (n - 1) / (2 * G.ext),
      fx = clamp((x + G.ext) * kk, 0, n - 1.001),
      fz = clamp((z + G.ext) * kk, 0, n - 1.001),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      q = j * n + i,
      H = G.h;
    const h = (H[q] * (1 - u) + H[q + 1] * u) * (1 - v) + (H[q + n] * (1 - u) + H[q + n + 1] * u) * v;
    return (h * (1 - (seat.foot ?? 0.6))) / sc;
  };
  const views = [...(info.views || [])];
  if (seat && !views.some((v) => String(v.id).startsWith('approach'))) {
    const toL = (x, y, z) => {
      const dx = (x - seat.x) / seat.s,
        dz = (z - seat.z) / seat.s;
      return [dx * seat.c + dz * seat.sn, (y - seat.y) / seat.s, -dx * seat.sn + dz * seat.c];
    };
    for (const a of APPROACH)
      views.push(info.kit.viewOf(toL(a[0], a[1], a[2]), toL(a[3], a[4], a[5]), 30, 16 / 9, 'approach'));
  }
  const fp = views.length ? info.kit.footprint(views, { margin: 0.25, off: 3 }) : () => 0.003;
  const foot = (p) => Math.min(0.05, fp(p[0], p[1], p[2]) * sc);
  const edgeAt = (p) => clamp(foot(p) * K.px, K.edge[0], K.edge[1]) / sc;
  const topY = K.top / sc,
    vet = info.kind === 'veteran',
    LK = LOOK[info.kind] || LOOK.clump;
  const stems = [];
  let si = 0;
  const stats = { slabs: 0, peels: 0, knots: 0, burls: 0, roots: 0, clumps: 0, splits: 0, layers: 0 };
  const loose = pieces(g);
  const shot = views.filter((v) => v.id === 'listen')[1] || views.find((v) => v.id === 'catch') || views[0];
  const camTo = shot ? [-shot.fwd[0], 0, -shot.fwd[2]] : [face[0], 0, face[1]],
    camR = shot ? [shot.right[0], 0, shot.right[2]] : [face[1], 0, -face[0]];
  const mains = T.axes.filter((a) => a.kind === 'stem' && !a.parent && !a.stool && !a.dead);
  for (const ax of g.axes) {
    const A = T.axes.find((a) => a.C === ax.C);
    if (!A || ax.rings.length < 4) continue;
    const isStem = A.kind === 'stem',
      p0 = ax.rings[0].f.p,
      y0 = p0[1];
    if (!isStem && !(ax.r0 > 0.028 && y0 < topY && foot(p0) < 0.008)) continue;
    const rooted = isStem && !A.parent,
      main = rooted && !A.stool && !A.dead;
    const ek = main ? 1 : A.stool ? 1.5 : isStem ? 1.3 : 1.1;
    let jEnd = ax.rings.length - 1;
    const lim = isStem ? topY : y0 + 1.2;
    for (let j = 1; j < ax.rings.length; j++) {
      const r = ax.rings[j];
      if (r.f.p[1] > lim || (!isStem && r.s > 1.6) || (r.f.p[1] * sc > 2.5 && foot(r.f.p) > 0.012)) {
        jEnd = j;
        break;
      }
    }
    if (jEnd < 3) continue;
    const whole = jEnd === ax.rings.length - 1,
      sEnd = ax.rings[jEnd].s,
      sBeg = ax.rings[0].s;
    let fmin = 1,
      smin = sBeg;
    for (let s = sBeg; s <= sEnd; s += 0.1) {
      const p = ax.C.at(s).p;
      if (p[1] < 0) continue;
      const f = foot(p);
      if (f < fmin) {
        fmin = f;
        smin = s;
      }
    }
    const eMin = (clamp(fmin * K.px, K.edge[0], K.edge[1]) / sc) * ek;
    const step = (s, f) => {
      const y = f.p[1] * sc;
      if (y < -0.2) return 0.08;
      if (s > sEnd - 0.15 && !whole) return 0.03;
      return Math.max(eMin, edgeAt(f.p) * ek) * (main ? 1.1 : 1.3);
    };
    const fm = ax.C.at(Math.max(smin, Math.min(sEnd, sBeg + 0.8))),
      rr = Math.min(fm.r, 0.3);
    const thF = ((d) => {
      let best = 0,
        bd = -9;
      for (let a = 0; a < TAU; a += 0.02) {
        const c = Math.cos(a),
          q = Math.sin(a),
          dd = (fm.u[0] * c + fm.v[0] * q) * d[0] + (fm.u[2] * c + fm.v[2] * q) * d[1];
        if (dd > bd) {
          bd = dd;
          best = a;
        }
      }
      return best;
    })(face);
    const cols = [];
    {
      const back = main ? 2.6 : 1.6;
      let a = 0;
      const e0 = Math.max(eMin, (TAU * rr) / 420);
      while (a < TAU - 1e-6) {
        cols.push(a);
        const off = Math.abs(angd(a, thF));
        a += (e0 / rr) * lerp(1, back, sstep(1.7, 2.5, off));
      }
      const sc2 = TAU / a;
      for (let i = 0; i < cols.length; i++) cols[i] *= sc2;
    }
    let rows = 0;
    {
      const f = {};
      for (let s = sBeg; s < sEnd; s += step(s, ax.C.at(s, f))) rows++;
    }
    const share = K.maxTris * (main ? (vet ? 0.85 : 0.42) : 0.06),
      over = Math.max(1, (rows * cols.length * 2) / share);
    const st = new Stem(g, ax, A, {
      sEnd,
      cols,
      step: over > 1 ? (s, f) => step(s, f) * over : step,
      flare: T.style?.flare,
    });
    const nu = st.nu;
    st.main = main;
    st.whole = whole;
    st.jEnd = jEnd;
    stems.push(st);
    const R = st.R,
      fth = (s) => st.th(s, camTo);
    const sR = Math.sign(angd(st.th(sBeg + 1, camR), fth(sBeg + 1))) || 1;
    const at = (s, a) => fth(s) + sR * a;
    const LAY = LK.stems[si % LK.stems.length];
    const fade = (s) => (whole ? 1 : 1 - sstep(sEnd - 0.6, sEnd - 0.05, s));
    const sd = si * 7 + 3;
    const clear = [];
    const olds = [];
    if (main)
      for (const q of loose.list)
        if (q.m === 5 && q.L.length >= 40 && q.c[1] < topY && !q.taken) {
          let bs = -1,
            bd = 9;
          for (let s = sBeg; s < sEnd; s += 0.05) {
            const p = ax.C.at(s).p,
              d = Math.hypot(p[0] - q.c[0], p[1] - q.c[1], p[2] - q.c[2]);
            if (d < bd) {
              bd = d;
              bs = s;
            }
          }
          if (bs >= 0 && bd < ax.r0 + 0.12) {
            const p = ax.C.at(bs).p,
              th = st.th(bs, [q.c[0] - p[0], q.c[1] - p[1], q.c[2] - p[2]]);
            const twin = olds.find((o) => Math.hypot(o.c[0] - q.c[0], o.c[1] - q.c[1], o.c[2] - q.c[2]) < 0.01);
            if (twin) twin.q.push(q);
            else olds.push({ s: bs, th, c: q.c, q: [q] });
            q.taken = 1;
          }
        }
    for (const q of loose.list)
      if (q.m === 3) {
        let bs = -1,
          bd = 9;
        for (let s = sBeg; s < sEnd; s += 0.05) {
          const p = ax.C.at(s).p,
            d = Math.hypot(p[0] - q.c[0], p[1] - q.c[1], p[2] - q.c[2]);
          if (d < bd) {
            bd = d;
            bs = s;
          }
        }
        if (bs >= 0 && bd < ax.r0 + 0.15) {
          const p = ax.C.at(bs).p;
          clear.push([bs, st.th(bs, [q.c[0] - p[0], q.c[1] - p[1], q.c[2] - p[2]])]);
        }
      }
    if (rooted) {
      roots(st, { ...K, roots: K.roots * (A.stool ? 0.5 : 0.4) }, main ? 5 : 3);
      if (main) {
        const s0 = st.sAtY(0.2 / sc),
          p = ax.C.at(s0).p,
          other = mains.find((m) => m !== A);
        let avoid = null;
        if (other) {
          const q = other.C.at(Math.min(s0, other.C.L)).p,
            t2 = st.th(s0, [q[0] - p[0], 0, q[2] - p[2]]);
          avoid = (th) => sstep(0.5, 1.3, Math.abs(angd(th, t2)));
        }
        buttress(st, K, 5, at(s0, vet ? -1.5 : si === 0 ? 1.45 : -1.45), avoid, vet ? 0.9 : 1.1, vet ? 0.3 : 0.25);
        stats.roots += 5;
      }
    }
    if (main || A.stool || (isStem && A.dead)) {
      const fh = (LK.foot * K.crust) / sc,
        cl = LK.climb / sc;
      let open;
      if (!main) open = () => 1.1;
      else
        open = (s, th) => {
          const y = st.yAt(s),
            tongue = 0.3 * cn(th, s, 5, 0.8, sd);
          const z = (y - fh) / (cl - fh) - tongue * 0.4;
          return (
            Math.max(
              LK.open * K.crust * (1 - sstep(0.0, 1.0, z)),
              1.1 * (1 - sstep(fh * 0.6, fh * 1.4, y - tongue * 0.25)),
            ) * fade(s)
          );
        };
      const yTop = !main ? sEnd : Math.min(sEnd, st.sAtY(2.0 / sc));
      strips(st, K, open, yTop, {
        seam: vet && main,
        wid: main ? LK.wid : 0.04,
        tears: main
          ? LAY.tears.map(([y, a, l, w, dk]) => {
              const s = st.sAtY(y / sc);
              return [s, at(s, a), l, w * K.crust, dk];
            })
          : [],
      });
    }
    if (main || (isStem && !A.dead && !A.stool)) paper(st, K);
    for (const [s, th] of clear)
      st.each(s, th, 0.2, 0.2, 0.2, (i, e, x) => {
        const m = 1 - sstep(0.08, 0.18, Math.hypot(e, x));
        if (m > 0) {
          st.H[i] *= 1 - m;
          st.KEEP[i] = 1;
        }
      });
    const taken = clear.map((c) => [...c]);
    for (const kd of A.kids) {
      if (kd.s > sEnd - 0.3 || kd.s < sBeg + 0.2 || kd.r < 0.012 || kd.noFeat) continue;
      const f = ax.C.at(kd.s),
        th = st.th(kd.s, kd.d),
        al = Math.abs(kd.d[0] * f.d[0] + kd.d[1] * f.d[1] + kd.d[2] * f.d[2]);
      if (kd.major) {
        knot(st, K, kd.s, th, kd.r * 0.7, { live: 1, ext: kd.r * 2, chev: 0.7, k: 0.8 });
        continue;
      }
      knot(st, K, kd.s, th, Math.max(kd.r, 0.02), {
        live: !kd.scar,
        ext: kd.r / Math.max(0.4, Math.sqrt(1 - Math.min(0.95, al) ** 2)),
      });
      taken.push([kd.s, th]);
      stats.knots++;
    }
    const close = main && fmin < 0.0016;
    const nearF = (s, th, d = 0.25) => clear.some(([a, b]) => Math.abs(a - s) < d && Math.abs(angd(b, th)) < 1.0);
    const caps = [];
    if (main) {
      for (const [y, a, z] of LAY.burls) {
        if (K.burls <= 0) break;
        let s = st.sAtY(y / sc);
        const th = at(s, a);
        if (nearF(s, th, 0.35)) s -= 0.4;
        knob(st, K, s, th, z * K.burls, vet ? { h: 0.42, flat: 1 } : { h: 0.7 });
        taken.push([s, th]);
        caps.push([s, th, z * K.burls]);
        stats.burls++;
      }
      for (const [y, a] of LAY.knots) {
        const s = st.sAtY(y / sc);
        if (s > sEnd - 0.5) continue;
        const th = at(s, a);
        if (nearF(s, th)) continue;
        knot(st, K, s, th, 0.04, { chev: 1.2, k: 1.2 });
        taken.push([s, th]);
        stats.knots++;
      }
      if (K.snow > 0) {
        const [y, a, w, h] = LAY.snow,
          s = st.sAtY(y / sc);
        stats.clumps += vet ? dust(st, K, s, at(s, a), w, h, sd) : lodge(st, K, s, at(s, a), w, h, sd);
      }
      LAY.sheets.forEach(([y, a, len, h, front, off], n) => {
        if (n >= Math.round(LAY.sheets.length * K.peels)) return;
        let s = st.sAtY(y / sc);
        const th = at(s, a);
        if (nearF(s, th, 0.3)) s -= 0.35;
        const sg = (front || (a >= 0 ? 1 : -1)) * sR;
        if (off) {
          const c = Object.assign(Object.create(st), {
            OC: st.OC.slice(),
            BARE: st.BARE.slice(),
            KEEP: st.KEEP.slice(),
          });
          sheet(new Store(4000), c, K, s, th, len, h, { sg, lift: R.r(0.45, 0.55), roll: R.r(6, 7), hold: 0.4 });
          return;
        }
        sheet(M, st, K, s, th, len, h, { sg, lift: R.r(0.45, 0.55), roll: R.r(6, 7), hold: 0.4 });
        stats.peels++;
      });
    }
    if (isStem && !A.dead && !A.stool && K.peels > 0) {
      const want = Math.round((main ? 2 : 1) * K.peels),
        sA = st.sAtY(main ? 2.0 / sc : 0),
        sB = Math.min(sEnd - 0.4, st.sAtY(3.6 / sc));
      const kk = clamp(st.r0 / 0.18, 0.6, 1.2);
      for (let n = 0, t = 0; n < want && t < want * 10; t++) {
        const s = lerp(sA, sB, (n + R()) / want),
          off = (n % 2 ? 1 : -1) * R.r(0.4, 0.8),
          th = fth(s) + off,
          i = st.idx(s, th);
        if (st.KEEP[i] > 0.55 || st.CR[i] > 0.3 || st.AT[i * NC + 12] > 0.5) continue;
        const z = R();
        sheet(M, st, K, s, th, lerp(0.16, 0.24, z) * kk, lerp(0.07, 0.11, z) * kk, {
          sg: Math.sign(off),
          lift: 0.3,
          roll: R.r(5.5, 6.5),
          res: 0.009,
        });
        n++;
        stats.peels++;
      }
    }
    if (!isStem) {
      const pr = A.pr || 0.15;
      for (let j = 0; j < st.nr; j++)
        for (let k = 0; k < nu; k++) {
          const i = j * nu + k,
            s = st.S[j] - pr,
            th = st.TH[k],
            c = Math.exp(-Math.max(0, s) / (ax.r0 * 3));
          st.H[i] +=
            K.k *
            (0.004 * c * Math.sin(s * 140 + 2 * cn(th, s, 4, 10, sd)) +
              0.0025 * cn(th, s, 10, 25, sd + 2) +
              (A.dead ? 0.004 * Math.abs(cn(th, s, 9, 6, sd)) : 0));
          const cr = c * sstep(-0.4, 0.1, cn(th, s, 6, 20, sd));
          if (cr > 0.05) st.CR[i] = Math.max(st.CR[i], cr);
        }
    }
    if (isStem) {
      const du = st.circ / nu,
        dv = (st.s1 - st.s0) / st.nr,
        NRb = blur(st.NR, nu, st.nr, Math.max(1, Math.round(0.05 / du)), Math.max(1, Math.round(0.06 / dv)));
      for (let j = 0; j < st.nr; j++) {
        const y = st.FR[j * 13 + 1] * sc,
          l = main ? LK.lead * (1 - sstep(1.6, 2.8, y)) : 0.8;
        for (let k = 0; k < nu; k++) {
          const i = j * nu + k;
          st.MOD[i] = Math.max(
            sat(Math.max(l, Math.min(1, NRb[i] * 1.5) * (main ? 0.9 : 0.8)) * K.lead),
            st.SN[i] > 0 ? 0.1 : 0,
          );
        }
      }
    }
    for (let j = 0; j < st.nr; j++) {
      const f = fade(st.S[j]);
      if (f < 1)
        for (let k = 0; k < nu; k++) {
          const i = j * nu + k;
          st.H[i] *= f;
          st.B[i] *= f;
        }
    }
    if (close && K.fine > 0) {
      let a = sEnd,
        b = sBeg;
      for (let s = sBeg; s < sEnd - 0.5; s += 0.05) {
        const p = ax.C.at(s).p;
        if (p[1] > 0.2 && foot(p) < 0.0014) {
          a = Math.min(a, s);
          b = Math.max(b, s);
        }
      }
      if (b > a) {
        const spot = () => {
          const s = R.r(a, b),
            th = fth(s) + R.r(-1.5, 1.5);
          return [s, th, st.idx(s, th)];
        };
        const ok = (s, th, w, h) => {
          for (const [u, v] of [
            [0, 0],
            [1, 1],
            [-1, 1],
            [1, -1],
            [-1, -1],
          ]) {
            const i = st.idx(s + v * h, th + (u * w) / st.rm);
            if (st.CR[i] > 0.1 || st.KEEP[i] > 0.55 || Math.abs(st.H[i]) > 0.008) return false;
          }
          return true;
        };
        const area = (b - a) * 3 * st.rm;
        for (let n = 0, t = 0, want = Math.round(area * 4 * K.fine); n < want && t < want * 10; t++) {
          const [s, th] = spot(),
            w = R.r(0.08, 0.18),
            h = R.r(0.035, 0.07);
          if (!ok(s, th, w / 2, h / 2)) continue;
          layer(M, st, K, s, th, w, h, R.r(0.003, 0.006) * K.k);
          st.each(s, th, h * 0.5, h * 0.5, w * 0.5, (i) => {
            st.KEEP[i] = Math.max(st.KEEP[i], 0.6);
          });
          n++;
          stats.layers++;
        }
      }
    }
    emit(M, st, K, g, joins);
    for (let v = ax.v0; v < (whole ? ax.v1 : ax.rings[jEnd].v); v++) drop[v] = 1;
    if (main) si++;
  }
  if (!stems.length) return null;
  const P = g.positions,
    nv0 = P.length / 3,
    moved = Float32Array.from(P),
    inAx = loose.inAx;
  const near = (x, y, z) => {
    let best = null,
      bd = 1e9;
    for (const st of stems) {
      if (st.A.kind !== 'stem') continue;
      const C = st.C;
      let bj = -1,
        d0 = 1e9;
      for (let j = 0; j <= C.n && j * C.st <= st.s1 + 0.2; j += 3) {
        const d = (C.P[j * 3] - x) ** 2 + (C.P[j * 3 + 1] - y) ** 2 + (C.P[j * 3 + 2] - z) ** 2;
        if (d < d0) {
          d0 = d;
          bj = j;
        }
      }
      if (bj < 0) continue;
      const d = Math.sqrt(d0) - C.R[bj];
      if (d < bd) {
        bd = d;
        best = [st, bj * C.st];
      }
    }
    return best && bd < 0.25 ? best : null;
  };
  for (const {
    L,
    c: [x, y, z],
    m,
  } of loose.list) {
    if (y > topY || y < 0.25) continue;
    const q = near(x, y, z);
    if (!q) continue;
    const [st, s] = q;
    if (s > st.s1 - 0.3) continue;
    if (m === 5 && !st.A.dead) {
      for (const v of L) drop[v] = 2;
      continue;
    }
    if (m === 3) {
      const f = st.C.at(s),
        th = st.th(s, [x - f.p[0], y - f.p[1], z - f.p[2]]),
        d = st.at(st.B, s, th) + Math.max(0, st.at(st.H, s, th)) * 0.5 + 0.006,
        o = st.pt(s, th, 1);
      for (const v of L) for (let c = 0; c < 3; c++) moved[v * 3 + c] += o[3 + c] * d;
    }
  }
  const kept = info.filter(g, (a, b, c) => {
    if (drop[a] === 2) return false;
    const n = (drop[a] === 1) + (drop[b] === 1) + (drop[c] === 1);
    return n === 0 || (n < 3 && !(inAx[a] && inAx[b] && inAx[c]));
  });
  const n = M.n,
    sl = Math.hypot(...sun),
    L = sun.map((v) => v / sl);
  const sideS = Math.sign(L[0] * camR[0] + L[2] * camR[2]) || 1;
  let kx = camR[0] * sideS * 0.8 + camTo[0] * 0.5,
    ky = 0.8,
    kz = camR[2] * sideS * 0.8 + camTo[2] * 0.5;
  const kl = Math.hypot(kx, ky, kz);
  kx /= kl;
  ky /= kl;
  kz /= kl;
  const sh = info.kit.sunBake(M.P.subarray(0, n * 3), M.N.subarray(0, n * 3), M.I.subarray(0, M.ni), sun, {
    texel: 0.004,
    reach: 0.16,
    bias: 0.007,
    maxSize: 2048,
  });
  const LIT = new Float32Array(n);
  let sum = 0,
    cnt = 0,
    tsum = 0;
  for (let i = 0; i < n; i++) {
    const o = i * 3,
      m = M.M[i];
    const d = (M.N[o] - M.N0[o]) * kx + (M.N[o + 1] - M.N0[o + 1]) * ky + (M.N[o + 2] - M.N0[o + 2]) * kz;
    const w = M.LT[i] < 0 ? 0 : M.LT[i] || 1;
    if (m === 0) {
      LIT[i] = clamp(d * K.light + (M.OC[i] - 1) * 1.0, -1, 1) * w;
      if (M.P[o + 1] * sc < 2.2 && M.N0[o] * camTo[0] + M.N0[o + 2] * camTo[2] > 0) {
        sum += 2 ** (LIT[i] * 1.3);
        tsum += 2 ** (M.TN[i] * 0.8);
        cnt++;
      }
    } else LIT[i] = clamp(d * K.light, -1, 1) * w;
  }
  const lc = (cnt ? -Math.log2(sum / cnt) / 1.3 : 0) + K.gain + LK.gain,
    tc = cnt ? -Math.log2(tsum / cnt) / 0.8 : 0;
  for (let i = 0; i < n; i++) {
    const o = i * 3,
      m = M.M[i];
    const facing = M.N0[o] * L[0] + M.N0[o + 1] * L[1] + M.N0[o + 2] * L[2];
    const s = (1 - sh[i]) * (m === 5 ? 0.6 : sstep(-0.2, 0.2, facing));
    M.GB[i * 8 + 7] = s * (vet ? 0.4 : 0.6);
    M.G[i * 2] += MARK;
    if (m === 0) {
      const w = M.LT[i] < 0 ? 0 : M.LT[i] || 1;
      M.GB[i * 8 + 3] = 0.5 + 0.5 * clamp(LIT[i] + lc * w, -1, 1);
      M.GB[i * 8] = 0.5 + 0.5 * clamp(M.TN[i] + tc * w, -1, 1);
      M.K[i] = 0.2 + 0.4 * sat(M.LD[i]) + 0.4 * sat(M.K[i]) * sat(M.LD[i] * 2);
      M.AO[i] *= lerp(1, M.OC[i], 0.5);
    } else if (m === 5) {
      M.GB[i * 8 + 3] = 0.5 + 0.5 * LIT[i];
      M.GB[i * 8 + 2] = M.OC[i];
    } else if (m === 2) {
      M.GB[i * 8 + 3] = 0;
      M.GB[i * 8 + 7] = s * 0.5;
      M.K[i] = 1;
    }
  }
  const cut = (a, w) => a.slice(0, n * w);
  const out = info.append(
    { ...g, positions: moved, indices: kept.indices },
    {
      positions: cut(M.P, 3),
      normals: cut(M.N, 3),
      albedo: cut(M.C, 3),
      base: cut(M.Bc, 3),
      roughness: cut(M.R, 1),
      ao: cut(M.AO, 1),
      material: cut(M.M, 1),
      uvs: cut(M.UV, 2),
      aux: cut(M.X, 4),
      sway: cut(M.W, 1),
      dscale: cut(M.K, 1),
      indices: M.I.slice(0, M.ni),
      grown: { B: cut(M.GB, 8), G: cut(M.G, 2) },
    },
  );
  const J = [];
  for (const { a, na, b, nb, TH } of joins) {
    let i = 0,
      j = 0;
    const A0 = a + nv0;
    while (i < na || j < nb) {
      if (j >= nb || (i < na && TH[i + 1] / TAU <= (j + 1) / nb)) {
        J.push(A0 + i, A0 + i + 1, b + j);
        i++;
      } else {
        J.push(A0 + i, b + j + 1, b + j);
        j++;
      }
    }
  }
  const OB = out.grown.B,
    OG = out.grown.G;
  for (let v = 0; v < nv0; v++) {
    if (out.material[v] !== 0 || drop[v]) continue;
    const o = v * 8;
    OG[v * 2] += MARK;
    OB[o] = 0.5;
    OB[o + 3] = 0.5;
    OB[o + 7] = 0;
    out.roughness[v] = 0;
    out.dscale[v] = 0.2;
  }
  const all = new Uint32Array(out.indices.length + J.length);
  all.set(out.indices);
  all.set(J, out.indices.length);
  out.indices = all;
  out.trunk = { ...stats, tris: M.ni / 3 };
  return out;
}

function emit(M, st, K, g, joins) {
  const { nu, nr, FR, S, TH } = st,
    W = nu + 1,
    v0 = M.n;
  M.grow(nr * W);
  const du = st.circ / nu,
    dv = (st.s1 - st.s0) / nr;
  const F = new Float32Array(st.n);
  for (let i = 0; i < st.n; i++) F[i] = st.H[i] + st.B[i] * 0.5;
  const b1 = blur(F, nu, nr, Math.max(1, Math.round(0.03 / du)), Math.max(1, Math.round(0.03 / dv))),
    b2 = blur(F, nu, nr, Math.max(2, Math.round(0.1 / du)), Math.max(2, Math.round(0.1 / dv)));
  const TNb = blur(st.TN0, nu, nr, Math.max(1, Math.round(0.008 / du)), Math.max(1, Math.round(0.008 / dv))),
    DKb = blur(st.DK, nu, nr, 1, 1);
  const end = st.whole ? null : st.ax.rings[st.jEnd],
    sf = st.sf;
  for (let j = 0; j < nr; j++) {
    const f = j * 13,
      s = S[j],
      last = end && j === nr - 1,
      fd = end ? 1 - sstep(st.s1 - 0.6, st.s1 - 0.05, s) : 1;
    for (let k = 0; k <= nu; k++) {
      const kk = k % nu,
        i = j * nu + kk,
        c = st.cs[kk],
        q = st.sn[kk],
        t = TH[k] / TAU;
      const dx = FR[f + 6] * c + FR[f + 9] * q,
        dy = FR[f + 7] * c + FR[f + 10] * q,
        dz = FR[f + 8] * c + FR[f + 11] * q;
      let r = st.R0[i] + st.B[i] + st.H[i];
      if (last) r = sf.ring(st.jEnd, t, 0, 0);
      const v = M.add(),
        o = v * 3,
        A = st.AT,
        a = i * NC;
      M.pos(v, FR[f] + dx * r, FR[f + 1] + dy * r, FR[f + 2] + dz * r);
      M.N0[o] = dx;
      M.N0[o + 1] = dy;
      M.N0[o + 2] = dz;
      for (let c3 = 0; c3 < 3; c3++) {
        M.C[o + c3] = A[a + 1 + c3];
        M.Bc[o + c3] = A[a + 4 + c3];
      }
      M.AO[v] = A[a + 8];
      M.W[v] = A[a + 13];
      for (let c4 = 0; c4 < 4; c4++) M.X[v * 4 + c4] = A[a + 9 + c4];
      for (let c8 = 0; c8 < 7; c8++) M.GB[v * 8 + c8] = A[a + 14 + c8];
      M.UV[v * 2] = sf.u0 + t * sf.reps;
      M.UV[v * 2 + 1] = sf.v0 + s * sf.kv;
      M.G[v * 2] = sf.gu0 + t * sf.greps;
      M.G[v * 2 + 1] = sf.gv0 + s * sf.gkv;
      M.R[v] = st.CR[i] * fd;
      M.K[v] = st.BARE[i] * fd;
      M.LD[v] = st.MOD[i] * fd;
      M.X[v * 4 + 2] = Math.max(M.X[v * 4 + 2], st.SN[i] * fd);
      const c1 = F[i] - b1[i],
        c2 = F[i] - b2[i];
      M.OC[v] = lerp(1, clamp(st.OC[i] * clamp(1 + c1 * 16 + c2 * 6, 0.55, 1.15), 0.5, 1.2), fd);
      M.TN[v] = clamp(TNb[i] - DKb[i] * 0.5 + c1 * 6, -1, 1) * fd;
      M.LT[v] = fd > 0.01 ? fd : -1;
    }
  }
  const i0 = M.ni;
  for (let j = 0; j < nr - 1; j++)
    for (let k = 0; k < nu; k++) {
      const p = v0 + j * W + k,
        h = j * nu + k,
        h1 = j * nu + ((k + 1) % nu);
      if (Math.abs(F[h] - F[h1 + nu]) < Math.abs(F[h1] - F[h + nu])) {
        M.tri(p, p + 1, p + W + 1);
        M.tri(p, p + W + 1, p + W);
      } else {
        M.tri(p, p + 1, p + W);
        M.tri(p + 1, p + W + 1, p + W);
      }
    }
  M.smooth(v0, i0);
  const N = M.N;
  for (let j = 0; j < nr; j++) {
    const a = (v0 + j * W) * 3,
      b = a + nu * 3;
    let x = N[a] + N[b],
      y = N[a + 1] + N[b + 1],
      z = N[a + 2] + N[b + 2];
    const l = Math.hypot(x, y, z) || 1;
    N[a] = N[b] = x / l;
    N[a + 1] = N[b + 1] = y / l;
    N[a + 2] = N[b + 2] = z / l;
  }
  if (end) {
    for (let j = 0; j < nr; j++) {
      const fd = 1 - sstep(st.s1 - 0.6, st.s1 - 0.05, S[j]);
      if (fd >= 1) continue;
      for (let k = 0; k <= nu; k++) {
        const o = (v0 + j * W + k) * 3,
          ov = (end.v + Math.round((TH[k] / TAU) * end.sides)) * 3;
        let x = lerp(g.grown.N2[ov], N[o], fd),
          y = lerp(g.grown.N2[ov + 1], N[o + 1], fd),
          z = lerp(g.grown.N2[ov + 2], N[o + 2], fd);
        const l = Math.hypot(x, y, z) || 1;
        N[o] = x / l;
        N[o + 1] = y / l;
        N[o + 2] = z / l;
      }
    }
    joins.push({ a: v0 + (nr - 1) * W, na: nu, b: end.v, nb: end.sides, TH });
  }
}
export { baked } from './trunk-baked.js'; // added by bake.mjs
