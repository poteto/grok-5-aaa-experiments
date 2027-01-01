import { Mesh } from '../../../../gen/kit.js';
import { soilH, bayD } from '../../../../gen/arch-wing-floor.js';
import { wetAt, bedAt, bedH } from '../../../../gen/arch-wing-plan.js';
import { oldCurbs, quadD, landD, hidesLanding, pathX } from './site.js';
import { clamp, mix, ss, vn, sn, fbm, rng, mix3, mul3, quad, hash } from './util.js';

const d2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const lp = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
const paved = (x, z) => (z < -20.2 ? !bedAt(x, z) : (Math.abs(x - pathX(z)) < 0.68 && z > -20.2) || bayD(x, z) < 0);

function orient(c) {
  let q = c.q;
  if (d2(q[0], q[1]) < d2(q[1], q[2])) q = [q[1], q[2], q[3], q[0]];
  const m0 = mid(q[0], q[1]),
    m1 = mid(q[3], q[2]),
    l = d2(m0, m1) || 1,
    n = [(m0[0] - m1[0]) / l, (m0[1] - m1[1]) / l];
  const merit = (s) => {
    let v = 0;
    for (const t of [0.2, 0.5, 0.8])
      for (const o of [0.06, 0.15, 0.3]) {
        const p = s > 0 ? lp(q[0], q[1], t) : lp(q[3], q[2], t);
        if (paved(p[0] + n[0] * o * s, p[1] + n[1] * o * s)) v++;
      }
    return v;
  };
  const flip = merit(-1) > merit(1);
  return flip ? { ...c, A: [q[3], q[2]], B: [q[0], q[1]] } : { ...c, A: [q[0], q[1]], B: [q[3], q[2]] };
}

function runs(list) {
  const out = [];
  let cur = null;
  for (const c of list) {
    const dir = (s) => {
      const l = d2(s.A[0], s.A[1]);
      return [(s.A[1][0] - s.A[0][0]) / l, (s.A[1][1] - s.A[0][1]) / l];
    };
    if (cur) {
      const p = cur[cur.length - 1];
      let s = c;
      if (d2(p.A[1], c.A[1]) < d2(p.A[1], c.A[0])) s = { ...c, A: [c.A[1], c.A[0]], B: [c.B[1], c.B[0]] };
      const a = dir(p),
        b = dir(s);
      if (
        d2(p.A[1], s.A[0]) < 0.05 &&
        a[0] * b[0] + a[1] * b[1] > 0.9 &&
        Math.abs(p.top - s.top) < 0.02 &&
        p.bed === s.bed
      ) {
        cur.push(s);
        continue;
      }
    }
    out.push((cur = [c]));
    const i = list.indexOf(c),
      nx = list[i + 1];
    if (nx && Math.min(d2(c.A[0], nx.A[0]), d2(c.A[0], nx.A[1])) < Math.min(d2(c.A[1], nx.A[0]), d2(c.A[1], nx.A[1])))
      cur[0] = { ...c, A: [c.A[1], c.A[0]], B: [c.B[1], c.B[0]] };
  }
  return out.map((r) => {
    const A = [r[0].A[0]],
      B = [r[0].B[0]];
    r.forEach((s, i) => {
      const n = r[i + 1];
      A.push(n ? mid(s.A[1], n.A[0]) : s.A[1]);
      B.push(n ? mid(s.B[1], n.B[0]) : s.B[1]);
    });
    const S = [0];
    for (let i = 1; i < A.length; i++) S.push(S[i - 1] + d2(A[i - 1], A[i]));
    const len = S[S.length - 1];
    const at = (s, v) => {
      s = clamp(s, 0, len);
      let i = 0;
      while (i < S.length - 2 && S[i + 1] < s) i++;
      const t = (s - S[i]) / (S[i + 1] - S[i] || 1);
      return lp(lp(A[i], A[i + 1], t), lp(B[i], B[i + 1], t), v);
    };
    return { at, len, w: d2(A[0], B[0]), top: r.reduce((a, s) => a + s.top, 0) / r.length, bed: r[0].bed, old: r };
  });
}

const STONE = [0.125, 0.115, 0.098];

const clumps = (st) =>
  st.near ? [0.06, 0.42] : [0.08 + 0.1 * hash(st.id, 1, 5), 0.6 + 0.3 * hash(st.id, 2, 5)].slice(0, st.L > 0.5 ? 2 : 1);
const clumpAt = (cl, u, L) => cl.reduce((m, c) => Math.max(m, 1 - ss(0.04, 0.13, Math.abs(u - c * L))), 0);

function stone(m, run, s0, s1, R, cell, id) {
  const L = s1 - s0,
    Wd = run.w * R.r(0.94, 1.1),
    c = run.at((s0 + s1) / 2, 0.5);
  const hold = ss(0.3, 0.9, landD(c[0], c[1]));
  const free = 0.3 + 0.7 * hold,
    near = !run.bed && landD(c[0], c[1]) < 0.4,
    cl = clumps({ near, id, L });
  const wet = wetAt(c[0], c[1]);
  const sink = (clamp(R.g() * 0.01, -0.016, 0.01) - 0.006 - (R() < 0.25 ? 0.018 : 0)) * free;
  const top = run.top + sink + (run.bed ? 0 : 0.004 * free);
  const pitch = clamp(R.g() * 0.03, -0.05, 0.05) * free,
    roll = clamp(R.g() * 0.1 + 0.04, -0.15, 0.2) * free;
  const shift = R.g() * 0.008 * free,
    yaw = R.g() * 0.02 * free;
  let rA = R.r(0.01, 0.022),
    rB = R.r(0.01, 0.018),
    rE = R.r(0.008, 0.016);
  if (near) {
    rA *= 0.6;
    rB *= 0.7;
    rE *= 0.7;
  }
  const tone = R.r(0.8, 1.15) * (near ? 1.15 : 1.1),
    warm = R.g() * 0.05,
    seed = R();
  const mossK = clamp(R.r(0.3, 0.9) + wet * 0.4),
    soilK = clamp(R.r(0.2, 0.9) + (sink < -0.008 ? 0.4 : 0));
  const sag = R.r(0.002, 0.01),
    sagAt = R.r(0.3, 0.7);
  const crack = L > 0.45 && R() < 0.3 ? R.r(0.3, 0.7) * L : -1;
  const chips = [];
  const nC = Math.round(L * 9 * R.r(0.5, 1.5));
  for (let i = 0; i < nC; i++) {
    const end = R() < 0.35,
      u = end ? (R() < 0.5 ? R.r(0, 0.05) : L - R.r(0, 0.05)) : R() * L;
    const dep = Math.min(0.04, 0.008 - Math.log(1 - R() * 0.98) * 0.012) * (end ? 1.5 : 1) * (0.6 + 0.4 * free);
    chips.push({
      u,
      side: R() < 0.7 ? 0 : 1,
      dep,
      wid: dep * R.r(1.5, 3.2),
      fresh: R() < 0.3 ? 1 : 0.3,
      drop: R.r(0.8, 1.8),
    });
  }
  const W0 = run.w;
  const place = (u, v) => {
    const vv = v + shift + yaw * (u - L / 2) + (v / Wd) * 0;
    return run.at(s0 + u, vv / W0);
  };
  const topAt = (u, v) =>
    top +
    pitch * (u - L / 2) +
    roll * (v - Wd / 2) * -1 -
    sag * Math.exp(-(((u / L - sagAt) / 0.3) ** 2)) +
    0.004 * sn(u * 5 + id * 9, v * 5, 3, 2);
  const nu = Math.max(4, Math.round(L / cell)),
    nv = Math.max(4, Math.round(Wd / cell));
  const vis = run.bed ? top + 0.02 : Math.max(0.05, top + 0.01),
    ns = clamp(Math.round(vis / (cell * 1.6)), 2, 8);
  const ext = (n, len, r) => {
    const o = [];
    const k = cell < 0.02 ? 3 : 2;
    for (let i = ns; i >= 1; i--) o.push([0, r + (vis - r) * (i / ns) ** 1.2 + (i === ns ? 0.06 : 0), 1]);
    for (let i = k; i >= 1; i--) {
      const a = ((i / k) * Math.PI) / 2;
      o.push([r * (1 - Math.sin(a)), r * (1 - Math.cos(a)), Math.sin(a)]);
    }
    for (let i = 0; i <= n; i++) o.push([r + ((len - 2 * r) * i) / n, 0, 0]);
    for (let i = 1; i <= k; i++) {
      const a = ((i / k) * Math.PI) / 2;
      o.push([len - r * (1 - Math.sin(a)), r * (1 - Math.cos(a)), -Math.sin(a)]);
    }
    for (let i = 1; i <= ns; i++) o.push([len, r + (vis - r) * (i / ns) ** 1.2 + (i === ns ? 0.06 : 0), -1]);
    return o;
  };
  const r0 = Math.min(rA, Wd * 0.3),
    U = ext(nu, L, Math.min(rE, L * 0.2)),
    V = ext(nv, Wd, r0);
  const P = [],
    Q = [];
  const cA = place(L / 2, 0),
    cB = place(L / 2, Wd),
    nl = d2(cA, cB),
    across = [(cB[0] - cA[0]) / nl, (cB[1] - cA[1]) / nl];
  const e0 = place(0, Wd / 2),
    e1 = place(L, Wd / 2),
    el = d2(e0, e1),
    along = [(e1[0] - e0[0]) / el, (e1[1] - e0[1]) / el];
  for (let j = 0; j < V.length; j++)
    for (let i = 0; i < U.length; i++) {
      let [u, du, ou] = U[i],
        [v, dv, ov] = V[j];
      let drop = Math.max(du, dv);
      if (du > 0 && dv > 0) drop = Math.max(du, dv) + Math.min(du, dv) * 0.3;
      const worn = 0.5 + 0.5 * sn(u * 3 + id * 5, 1.7, 8, 2);
      const ea = Math.min(v, Wd - v),
        eu = Math.min(u, L - u);
      let inset = 0,
        down = 0,
        chip = 0;
      const extra = (v < Wd / 2 ? rA : rB) * (0.2 + 1.2 * worn) * 0.5;
      const ka = clamp(1 - (ea + drop) / (extra + r0));
      down += ka * ka * extra * 0.7 * (drop < r0 ? 1 : 0);
      inset += ka * extra * 0.4;
      for (const ch of chips) {
        const side = ch.side ? Wd - v : v;
        if (side > ch.dep * 2.5 + 0.01) continue;
        const q = Math.hypot((u - ch.u) / ch.wid, (side + drop / ch.drop) / (ch.dep * 1.8));
        if (q < 1) {
          const b = ch.dep * Math.min(1, (1 - q) * 1.8) * (0.85 + 0.3 * vn(u * 80, v * 80 + drop * 80, id));
          if (b > chip) {
            chip = b;
          }
          ch.hit = b;
        }
      }
      let fresh = 0;
      if (chip > 0)
        for (const ch of chips) {
          if (ch.hit === chip) fresh = ch.fresh;
          ch.hit = 0;
        }
      const sideK = clamp(drop / (r0 * 1.5));
      down += chip * (1 - sideK * 0.6);
      inset += chip * (0.3 + sideK * 0.7);
      const rough = 0.003 * sn(u * 14 + id, (v + drop) * 14, 5, 2) + 0.007 * sn(u * 4 + id * 3, drop * 5, 6, 2) * sideK;
      let cr = 0;
      if (crack > 0) {
        const cd = Math.abs(u - crack - 0.02 * sn(v * 10 + drop * 10, id, 4, 2) - (v - Wd / 2) * 0.4);
        cr = 1 - ss(0, cell * 0.9, cd);
        down += cr * 0.006;
        if (u > crack) down += 0.004;
      }
      const sv = v < Wd / 2 ? 1 : -1,
        su = u < L / 2 ? 1 : -1;
      const uu = u + su * (Math.abs(ou) * (inset * 0.5 - rough)),
        vv =
          v +
          sv * ((Math.abs(ov) > 0 || ea < 0.05 ? 1 : 0) * (inset * (0.4 + 0.6 * Math.abs(ov))) - Math.abs(ov) * rough);
      const [x, z] = place(uu, vv);
      const y = topAt(u, v) - drop - down * (1 - ss(r0, r0 + 0.04, drop) * 0.7) + rough * (1 - sideK) * 0.6;
      P.push(x, y, z);
      Q.push({
        u,
        v,
        drop,
        chip: chip > 0.002 ? fresh * clamp(chip / 0.01) : 0,
        cr,
        edge: clamp(1 - Math.min(ea, eu) / 0.03) * (1 - ss(0.0, 0.03, drop)),
        ou,
        ov,
      });
    }
  const nx = U.length,
    ny = V.length,
    N = new Float32Array(P.length);
  const idx = [];
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i;
      idx.push(a, a + 1, a + nx + 1, a, a + nx + 1, a + nx);
    }
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3,
      b = idx[t + 1] * 3,
      c = idx[t + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const k of [a, b, c]) {
      N[k] += n[0];
      N[k + 1] += n[1];
      N[k + 2] += n[2];
    }
  }
  const centre = (ny >> 1) * nx + (nx >> 1),
    sg = N[centre * 3 + 1] < 0 ? -1 : 1;
  const b0 = m.n;
  for (let k = 0; k < Q.length; k++) {
    const q = Q[k],
      x = P[k * 3],
      y = P[k * 3 + 1],
      z = P[k * 3 + 2];
    const l = Math.hypot(N[k * 3], N[k * 3 + 1], N[k * 3 + 2]) || 1,
      n = [(N[k * 3] / l) * sg, (N[k * 3 + 1] / l) * sg, (N[k * 3 + 2] / l) * sg];
    const back = clamp(q.v / Wd),
      up = ss(0.3, 0.9, n[1]),
      hgt = clamp(y / Math.max(top, 0.03));
    const ends = 1 - ss(0, 0.12, Math.min(q.u, L - q.u));
    const patch = fbm(x * 5 + 3, z * 5 + y * 4, 21, 3);
    const cu = clumpAt(cl, q.u, L),
      fine = fbm(x * 22, z * 22 + y * 20, 27, 2) - 0.5;
    const moss = clamp(
      (0.5 + 0.6 * mossK) * cu * (0.75 + 0.5 * back) * (0.55 + 0.45 * up) +
        (near ? 0 : 0.45) * mossK * ss(0.6, 1.05, back + (patch - 0.5) * 0.6) * up +
        (near ? 0 : ends * 0.3 * mossK) +
        (1 - up) * (1 - hgt) * (near ? 0.1 : 0.25) +
        fine * 0.6 * ss(0, 0.3, cu + (near ? 0 : 0.2)) +
        q.cr * 0.4 -
        q.chip * 0.5,
    );
    const soil = clamp(
      soilK * ss(0.6, 1.1, back + (patch - 0.5) * 0.8) * (near ? 0.9 : 1.1) * (0.3 + 0.7 * up) * (0.5 + 0.7 * cu) +
        ends * 0.2 * soilK +
        (1 - up) * (1 - ss(0, 0.5, hgt)) * 0.4,
    );
    m.col = [STONE[0] * tone * (1 + warm), STONE[1] * tone, STONE[2] * tone * (1 - warm)];
    m.ao = clamp(
      mix(0.55, 1, ss(-0.01, 0.06, y - (run.bed ? 0 : 0))) - q.cr * 0.4 - (Math.abs(q.ou) > 0.9 ? 0.25 : 0),
      0.2,
      1,
    );
    m.ex = [0, moss, soil, seed];
    m.wind = [-q.chip, clamp(wet * 0.9 + 0.15) * (near ? 0.5 : 0.8), -q.edge * (1 - back * 0.6), q.cr];
    m.v(
      x,
      y,
      z,
      n[0],
      n[1],
      n[2],
      q.u - q.ou * q.drop * (Math.abs(q.ou) > 0.99 ? 1 : 0.5) + seed * 10,
      q.v - q.ov * q.drop * (Math.abs(q.ov) > 0.99 ? 1 : 0.5) + seed * 7,
    );
  }
  for (let t = 0; t < idx.length; t += 3)
    sg > 0
      ? m.tri(b0 + idx[t], b0 + idx[t + 1], b0 + idx[t + 2])
      : m.tri(b0 + idx[t], b0 + idx[t + 2], b0 + idx[t + 1]);
  return { L, W: Wd, top, place, topAt, across, along, mossK, soilK, rA, bed: run.bed, c, id, free, near };
}

function bank(m, run, stones, cell) {
  const n = Math.max(2, Math.round(run.len / cell)),
    rows = 8;
  let prev = null,
    pa = 0;
  const sd = run.len * 13.1;
  for (let i = 0; i <= n; i++) {
    const s = (run.len * i) / n;
    const st = stones.find((q) => s >= q.s0 - 0.02 && s <= q.s1 + 0.02) || stones[0];
    const u = clamp(s - st.s0, 0, st.L),
      [cx, cz] = st.place(u, st.W);
    const meet = 1 - ss(0, 0.15, Math.min(u, st.L - u));
    const amt =
      clamp(ss(0.52, 0.7, fbm(cx * 4 + sd, cz * 4, 31, 3) + (st.soilK - 0.5) * 0.15 + meet * 0.1)) *
      ss(0, 0.08, Math.min(s, run.len - s)) *
      ss(0.6, 1.0, landD(cx, cz));
    const over = st.W * (0.1 + 0.7 * amt),
      out = 0.04 + 0.08 * amt,
      cur = [];
    for (let j = 0; j <= rows; j++) {
      const t = j / rows,
        v = mix(st.W - over, st.W + out, t),
        [x, z] = st.place(u, v);
      const B = bedAt(x, z),
        g = run.bed ? (B ? bedH(B, x, z) : st.top - 0.07) : soilH(x, z),
        tp = st.topAt(u, Math.min(v, st.W));
      const crest = tp + 0.003 + 0.008 * amt;
      let y =
        v <= st.W
          ? mix(tp - 0.01, crest, ss(0, 0.8, (v - (st.W - over)) / Math.max(over, 0.01)))
          : mix(crest, g - 0.02, ss(0, 1, (v - st.W) / out));
      y += 0.005 * sn(x * 30, z * 30, 7, 2) - (1 - ss(0.02, 0.25, amt)) * 0.06;
      const mo = clamp(fbm(x * 6, z * 6, 44, 2) * 1.6 - 0.5 + st.mossK * 0.3);
      m.col = mix3([0.045, 0.035, 0.025], [0.035, 0.042, 0.016], mo * 0.6);
      m.ao = 0.65 + 0.2 * ss(0, 0.3, t);
      m.ex = [1, mo, 0, 0.5];
      m.wind = [0, 0.3, 0, 0];
      cur.push(m.v(x, y, z, 0, 1, 0, x, z));
    }
    if (prev && (amt > 0.01 || pa > 0.01))
      for (let j = 0; j < rows; j++) quad(m, prev[j], prev[j + 1], cur[j + 1], cur[j]);
    prev = cur;
    pa = amt;
  }
}

const kept = (c) => Math.min(d2(c.q[0], c.q[1]), d2(c.q[1], c.q[2])) < 0.2;
export function buildCurbs(detail) {
  const list = oldCurbs().filter(kept).map(orient),
    R = rng(808),
    m = new Mesh(30000),
    soil = new Mesh(8000),
    all = [];
  let id = 0;
  for (const run of runs(list)) {
    const cuts = [0];
    let s = 0;
    const mean = run.bed ? 0.7 : 0.55;
    while (run.len - s > mean * 1.9) {
      s += mean * (R() < 0.2 ? R.r(0.5, 0.7) : R.r(0.8, 1.45));
      cuts.push(s);
    }
    if (run.len - s > mean * 1.3) cuts.push(s + (run.len - s) * R.r(0.38, 0.62));
    cuts.push(run.len);
    const c = run.at(run.len / 2, 0.5);
    if (run.len < 1.2 && landD(c[0], c[1]) < 0.8) {
      cuts.length = 0;
      cuts.push(0, run.len);
    }
    const stones = [];
    for (let i = 0; i < cuts.length - 1; i++) {
      const g0 = i ? R.r(0.003, 0.012) : 0,
        g1 = i < cuts.length - 2 ? R.r(0.003, 0.01) : 0;
      const p = run.at((cuts[i] + cuts[i + 1]) / 2, 0.5);
      const st = stone(m, run, cuts[i] + g0, cuts[i + 1] - g1, R, detail(p[0], p[1]), id++);
      st.s0 = cuts[i] + g0;
      st.s1 = cuts[i + 1] - g1;
      stones.push(st);
      all.push(st);
    }
    bank(soil, run, stones, Math.max(0.03, detail(c[0], c[1]) * 2.5));
  }
  soil.smooth();
  const grow = [];
  const G = rng(4242);
  for (const st of all) {
    if (st.bed && G() < 0.5) continue;
    const it = (k, x, y, z, s) => {
      if (landD(x, z) < 0.3 || hidesLanding(x, z, y + s)) return;
      grow.push({ k, x, y, z, s, yaw: G() * 6.283, ax: 0, az: 0, seed: G(), a: G(), wet: 0.3 });
    };
    for (const c of clumps(st)) {
      const n = st.near ? 8 : Math.round(2 + 3 * st.mossK);
      for (let i = 0; i < n; i++) {
        const kind = i === 0 ? 0.5 : G(),
          u = clamp(c * st.L + G.g() * (st.near ? 0.045 : 0.035), 0.01, st.L - 0.01);
        if (kind < 0.3) {
          const v = st.W * G.r(0.5, 0.95),
            [x, z] = st.place(u, v);
          it(2, x, st.topAt(u, v) - 0.003, z, G.r(0.015, 0.03));
        } else if (kind < 0.7) {
          const v = st.W * G.r(0.55, 1.05),
            [x, z] = st.place(u, v);
          it(G() < 0.5 ? 1 : 5, x, st.topAt(u, Math.min(v, st.W)) - 0.005, z, G.r(0.04, 0.08));
        } else if (!st.bed) {
          const [x, z] = st.place(u, -G.r(0.005, 0.03));
          it(G() < 0.5 ? 1 : 5, x, 0, z, G.r(0.035, 0.075));
        }
      }
    }
  }
  return { mesh: m, soil, stones: all, grow };
}

export function curbMask(g) {
  const C = oldCurbs()
    .filter(kept)
    .map((c) => ({ ...c, r: Math.max(...c.q.map((p) => d2(p, c.c))) + 0.02 }));
  const P = g.position,
    I = g.index,
    mask = new Uint8Array(I.length / 3);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3,
      b = I[t + 1] * 3,
      c = I[t + 2] * 3;
    const x = (P[a] + P[b] + P[c]) / 3,
      y = (P[a + 1] + P[b + 1] + P[c + 1]) / 3,
      z = (P[a + 2] + P[b + 2] + P[c + 2]) / 3;
    if (y > 0.35) continue;
    for (const k of C)
      if (Math.abs(x - k.c[0]) < k.r && Math.abs(z - k.c[1]) < k.r && y < k.top + 0.02 && quadD(k.q, x, z) < 0.004) {
        mask[t / 3] = 1;
        break;
      }
  }
  return mask;
}
export function split(g, mask, want) {
  const I = g.index,
    J = [];
  for (let t = 0; t < mask.length; t++) if (mask[t] === want) J.push(I[t * 3], I[t * 3 + 1], I[t * 3 + 2]);
  return { ...g, index: Uint32Array.from(J) };
}
