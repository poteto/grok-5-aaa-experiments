import { Mesh } from '../../../../gen/kit.js';
import { clamp, mix, ss, vn, sn, rng, mix3, mul3, tri, quad } from './util.js';

export async function loadItems() {
  const url = new URL('../../../../../assets/focus/surfaces/b/nave/floor/items.bin', import.meta.url);
  let b;
  if (url.protocol === 'file:') b = globalThis.process.getBuiltinModule('fs').readFileSync(url);
  else {
    const r = await fetch(url);
    if (!r.ok) return [];
    b = await r.arrayBuffer();
  }
  const raw = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer(),
    q = new Int16Array(raw),
    out = [];
  for (let i = 0; i < q.length; i += 11)
    out.push({
      k: q[i],
      x: q[i + 1] / 1000,
      y: q[i + 2] / 10000,
      z: q[i + 3] / 1000,
      s: q[i + 4] / 10000,
      yaw: q[i + 5] / 1000,
      ax: q[i + 6] / 1000,
      az: q[i + 7] / 1000,
      seed: q[i + 8] / 10000,
      a: q[i + 9] / 10000,
      wet: q[i + 10] / 10000,
    });
  return out;
}

const PI = Math.PI;

const SHAPES = [
  { w: 0.27, f: (v) => Math.sin(PI * v ** 0.85) ** 0.7 },
  { w: 0.36, f: (v) => Math.sin(PI * (0.12 + 0.88 * v ** 0.7)) ** 0.8 * (1 - 0.25 * ss(0.7, 1, v)) },
  { w: 0.17, f: (v) => Math.sin(PI * v ** 0.8) ** 0.9 },
  { w: 0.42, f: (v) => Math.sin(PI * (0.2 + 0.8 * v ** 0.75)) ** 0.75 * (0.72 + 0.28 * Math.cos(v * PI * 5)) },
  { w: 0.3, f: (v) => Math.sin(PI * v ** 1.25) ** 0.7 },
];
const DRY = [
  [0.2, 0.125, 0.06],
  [0.24, 0.16, 0.07],
  [0.17, 0.1, 0.055],
  [0.2, 0.15, 0.09],
  [0.15, 0.13, 0.06],
  [0.22, 0.11, 0.05],
];

function blade(m, R, o, put) {
  const { nu, nv, shape } = o,
    S = SHAPES[shape];
  const curl = [o.curl * R.r(0.6, 1.3), o.curl * R.r(0.6, 1.3)],
    ph = R() * 9,
    wid = S.w * (o.wide || 1) * R.r(0.9, 1.1);
  const bite = o.bite ? [R.r(0.2, 0.8), R() < 0.5 ? 0 : 1, R.r(0.2, 0.5)] : null,
    asym = R.r(-0.12, 0.12);
  const G = [];
  let y = 0,
    z = 0,
    x = 0;
  const spine = [];
  for (let j = 0; j <= nv; j++) {
    const v = j / nv,
      p = o.arch * (0.5 - v) * 2 + (o.lift || 0) * v * v,
      hd = (o.bend || 0) * (v - 0.5);
    spine.push([x, y, z, p, hd]);
    x += (Math.sin(hd) * Math.cos(p)) / nv;
    y += Math.sin(p) / nv;
    z += (Math.cos(hd) * Math.cos(p)) / nv;
  }
  for (let j = 0; j <= nv; j++) {
    const v = j / nv,
      [px, py, pz, p, hd] = spine[j];
    let w = Math.max(0.012, S.f(clamp(v, 0.001, 0.999))) * wid;
    if (j === nv) w = 0.004;
    if (j === 0) w = Math.max(0.01, w * 0.6);
    const tw = (o.twist || 0) * (v - 0.3),
      row = [];
    for (let i = -nu; i <= nu; i++) {
      const s = i / nu,
        sd = i < 0 ? 0 : 1;
      let ww = w * (1 + (sd ? asym : -asym));
      if (bite && bite[1] === sd) ww *= 1 - bite[2] * Math.exp(-(((v - bite[0]) / 0.08) ** 2));
      if (o.rag) ww *= 1 - o.rag * vn(v * 9 + ph, sd * 3.3, 5);
      const d = Math.abs(s) * ww;
      let cx = 0,
        cy = 0;
      const n = 4;
      for (let k = 0; k < n; k++) {
        const f = (((k + 0.5) / n) * d) / wid,
          a = (o.fold || 0) + curl[sd] * f * (0.6 + 0.8 * v);
        cx += (Math.cos(a) * d) / n;
        cy += (Math.sin(a) * d) / n;
      }
      cy += (o.wave || 0) * s * s * Math.sin(v * 13 + ph + sd * 2);
      const lx = cx * Math.sign(s),
        a2 = tw,
        rx = lx * Math.cos(a2) - cy * Math.sin(a2),
        ry = lx * Math.sin(a2) + cy * Math.cos(a2);
      const ch = Math.cos(hd),
        sh = Math.sin(hd);
      row.push([px + rx * ch, py + ry * Math.cos(p), pz - rx * sh - ry * Math.sin(p), 0.5 + 0.5 * s, v]);
    }
    G.push(row);
  }
  return G;
}

function emitBlade(m, G, xf, thick, col, colAt) {
  const nv = G.length - 1,
    nu = G[0].length - 1,
    W = G.map((r) => r.map((q) => xf(q)));
  const nrm = (j, i) => {
    const a = W[j][Math.max(0, i - 1)],
      b = W[j][Math.min(nu, i + 1)],
      c = W[Math.max(0, j - 1)][i],
      d = W[Math.min(nv, j + 1)][i];
    const ux = b[0] - a[0],
      uy = b[1] - a[1],
      uz = b[2] - a[2],
      vx = d[0] - c[0],
      vy = d[1] - c[1],
      vz = d[2] - c[2];
    let n = [vy * uz - vz * uy, vz * ux - vx * uz, vx * uy - vy * ux];
    const l = Math.hypot(...n) || 1;
    n = n.map((t) => t / l);
    return n[1] < 0 && !colAt.keep ? n.map((t) => -t) : n;
  };
  const T = [],
    B = [];
  for (let j = 0; j <= nv; j++) {
    T.push([]);
    B.push([]);
    for (let i = 0; i <= nu; i++) {
      const p = W[j][i],
        n = nrm(j, i),
        q = G[j][i];
      colAt(q[3], q[4], p, 0);
      T[j].push(m.v(p[0], p[1], p[2], n[0], n[1], n[2], q[3], q[4]));
      if (thick) {
        colAt(q[3], q[4], p, 1);
        B[j].push(m.v(p[0] - n[0] * thick, p[1] - n[1] * thick, p[2] - n[2] * thick, -n[0], -n[1], -n[2], q[3], q[4]));
      }
    }
  }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      quad(m, T[j][i], T[j][i + 1], T[j + 1][i + 1], T[j + 1][i]);
      if (thick) quad(m, B[j][i], B[j][i + 1], B[j + 1][i + 1], B[j + 1][i]);
    }
  if (thick)
    for (const i of [0, nu]) {
      let pt = -1,
        pb = -1;
      for (let j = 0; j <= nv; j++) {
        const p = W[j][i],
          c = W[j][nu >> 1],
          n = nrm(j, i);
        let o = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
        const l = Math.hypot(...o) || 1;
        o = o.map((t) => t / l);
        colAt(G[j][i][3], G[j][i][4], p, 2);
        const a = m.v(p[0], p[1], p[2], o[0], o[1], o[2], G[j][i][3], G[j][i][4]),
          b = m.v(
            p[0] - n[0] * thick,
            p[1] - n[1] * thick,
            p[2] - n[2] * thick,
            o[0],
            o[1],
            o[2],
            G[j][i][3],
            G[j][i][4],
          );
        if (j) quad(m, pt, a, b, pb);
        pt = a;
        pb = b;
      }
    }
  return W;
}

function stick(m, P, r0, r1, seg = 4) {
  const b = m.n;
  let L = 0;
  for (let i = 0; i < P.length; i++) {
    const A = P[Math.max(0, i - 1)],
      B = P[Math.min(P.length - 1, i + 1)];
    let t = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    let l = Math.hypot(...t) || 1;
    t = t.map((v) => v / l);
    let s = Math.abs(t[1]) > 0.9 ? [1, 0, 0] : [t[2], 0, -t[0]];
    const dt = s[0] * t[0] + s[1] * t[1] + s[2] * t[2];
    s = s.map((v, k) => v - t[k] * dt);
    l = Math.hypot(...s) || 1;
    s = s.map((v) => v / l);
    const u = [t[1] * s[2] - t[2] * s[1], t[2] * s[0] - t[0] * s[2], t[0] * s[1] - t[1] * s[0]];
    if (i) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1], P[i][2] - P[i - 1][2]);
    const r = mix(r0, r1, i / (P.length - 1));
    for (let k = 0; k < seg; k++) {
      const a = (k / seg) * 6.2832,
        c = Math.cos(a),
        d = Math.sin(a),
        n = [s[0] * c + u[0] * d, s[1] * c + u[1] * d, s[2] * c + u[2] * d];
      m.v(P[i][0] + n[0] * r, P[i][1] + n[1] * r, P[i][2] + n[2] * r, n[0], n[1], n[2], k / seg, L);
    }
  }
  for (let i = 0; i < P.length - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = b + i * seg + k,
        c = b + i * seg + ((k + 1) % seg);
      quad(m, a, c, c + seg, a + seg);
    }
}

export function leaf(m, it, lod) {
  const R = rng(it.seed * 1e6 + 7),
    fam = Math.floor(it.a * 5) % 5,
    shape = R() < 0.75 ? [3, 0, 1, 2, 4][fam] : Math.floor(R() * 5);
  const decay = clamp(R.r(0.1, 0.9)),
    dry = 1 - it.wet * 0.6;
  const over = R() < 0.25,
    pose = R();
  const o = {
    shape,
    nu: lod > 1 ? 4 : lod ? 2 : 1,
    nv: lod > 1 ? 10 : lod ? 6 : 4,
    fold: R.r(0.1, 0.45),
    curl: R.r(0.6, 1.9) * dry * (0.5 + decay),
    arch: R.r(-0.5, 0.3),
    lift: R.r(0, 0.7) * dry,
    twist: R.r(-0.7, 0.7),
    bend: R.r(-0.4, 0.4),
    wave: R.r(0.01, 0.04),
    bite: R() < 0.4,
    rag: decay * 0.15,
  };
  if (pose < 0.2) {
    o.curl *= 1.5;
    o.fold += 0.2;
  }
  if (over) {
    o.curl *= -0.7;
    o.fold *= -0.6;
    o.arch = 0.5;
    o.lift = 0;
  }
  const G = blade(m, R, o);
  let y0 = 1e9,
    y1 = -1e9;
  const ys = G.flat()
    .map((q) => q[1])
    .sort((a, b) => a - b);
  y0 = ys[Math.floor(ys.length * 0.08)];
  y1 = ys[ys.length - 1];
  const c = Math.cos(it.yaw),
    s = Math.sin(it.yaw),
    L = it.s,
    flat = Math.min(1, (0.3 / Math.max(0.3, y1 - y0)) * 1.0 + 0.3);
  const xf = (q) => {
    const lx = q[0] * L,
      lz = (q[2] - 0.5) * L,
      ly = Math.max(0, q[1] - y0) * L * flat;
    const dx = lx * c + lz * s,
      dz = -lx * s + lz * c;
    return [it.x + dx, it.y + 0.002 + ly + it.ax * dx + it.az * dz, it.z + dz];
  };
  const base = mul3(mix3(DRY[(fam + (R() < 0.3 ? 1 : 0)) % 6], DRY[Math.floor(R() * 6)], 0.4), R.r(0.75, 1.2));
  const col = mix3(base, [0.09, 0.065, 0.045], ss(0.5, 1, decay) * 0.7);
  m.ex = [3, decay, it.wet, it.seed];
  m.wind = [0, 0, 0, 0];
  const H = Math.max(0.01, (y1 - y0) * L * flat);
  const W = emitBlade(m, G, xf, lod > 1 ? 0.0012 : 0, col, (u, v, p, side) => {
    const h = p[1] - it.y - it.ax * (p[0] - it.x) - it.az * (p[2] - it.z);
    m.col = side === 0 ? col : side === 1 ? mul3(mix3(col, [0.16, 0.13, 0.1], 0.3), 0.85) : mul3(col, 0.6);
    m.ao = mix(0.55, 1, ss(0, Math.min(H, 0.03), h)) * (side === 1 ? 0.7 : 1);
  });
  if (lod > 0) {
    const a = W[0][o.nu],
      b = W[1][o.nu],
      d = [a[0] - b[0], 0, a[2] - b[2]],
      l = Math.hypot(d[0], d[2]) || 1;
    m.ex = [5, 0, it.wet, it.seed];
    m.col = mul3(col, 0.6);
    m.ao = 0.8;
    stick(
      m,
      [a, [a[0] + (d[0] / l) * L * 0.15, Math.max(it.y + 0.002, a[1] - 0.004), a[2] + (d[2] / l) * L * 0.15]],
      0.0016,
      0.001,
      3,
    );
  }
}

const GREEN = [
  [0.05, 0.085, 0.02],
  [0.065, 0.1, 0.025],
  [0.04, 0.07, 0.022],
  [0.08, 0.1, 0.03],
];
export function seedling(m, it, lod) {
  const R = rng(it.seed * 1e6 + 11),
    n = 3 + Math.floor(R() * 5),
    col = mul3(R.pick(GREEN), R.r(0.85, 1.2)),
    shape = R.pick([0, 1, 4, 4, 2]);
  for (let i = 0; i < n; i++) {
    const yaw = it.yaw + i * 2.4 + R.r(-0.3, 0.3),
      L = it.s * R.r(0.6, 1.15),
      up = R.r(0.5, 1.1) * (i < 2 ? 0.6 : 1);
    const G = blade(m, R, {
      shape,
      nu: 1,
      nv: lod ? 5 : 3,
      fold: 0.25,
      curl: 0.3,
      arch: 0.7,
      lift: 0,
      twist: R.r(-0.3, 0.3),
      wave: 0.01,
    });
    const c = Math.cos(yaw),
      s = Math.sin(yaw),
      cu = Math.cos(up),
      su = Math.sin(up);
    const xf = (q) => {
      const f = q[2] * cu - q[1] * su,
        h = q[2] * su + q[1] * cu;
      return [it.x + (q[0] * c + f * s) * L, it.y + h * L + 0.002, it.z + (-q[0] * s + f * c) * L];
    };
    m.ex = [4, 0, 0.3, R()];
    m.wind = [0, 0, 0, 0];
    const k = R.r(0.85, 1.15);
    emitBlade(m, G, xf, 0, col, (u, v) => {
      m.col = mul3(col, k * (0.7 + 0.5 * v));
      m.ao = mix(0.5, 1, ss(0, 0.6, v));
    });
  }
}
export function tuft(m, it, lod) {
  const R = rng(it.seed * 1e6 + 13),
    n = (lod ? 9 : 5) + Math.floor(R() * 6),
    col = mul3(R.pick(GREEN), R.r(0.9, 1.3));
  for (let i = 0; i < n; i++) {
    const yaw = R() * 6.283,
      L = it.s * R.r(0.6, 1.4),
      lean = R.r(0.2, 1.0),
      w = R.r(0.0015, 0.003),
      c = Math.cos(yaw),
      s = Math.sin(yaw),
      seg = lod ? 4 : 2;
    const dead = R() < 0.15,
      cc = dead ? [0.16, 0.13, 0.07] : mul3(col, R.r(0.8, 1.2));
    m.ex = [dead ? 3 : 4, 0.3, 0.2, R()];
    m.wind = [0, 0, 0, 0];
    let prev = -1;
    const ox = it.x + R.g() * 0.008,
      oz = it.z + R.g() * 0.008;
    for (let j = 0; j <= seg; j++) {
      const t = j / seg,
        a = lean * (0.4 + t),
        f = L * t * Math.sin(a),
        h = L * t * Math.cos(a),
        ww = w * (1 - t * 0.9);
      m.col = mul3(cc, 0.6 + 0.6 * t);
      m.ao = mix(0.45, 1, t);
      const x = ox + s * f,
        y = it.y + h - 0.003,
        z = oz + c * f,
        b = m.v(x - c * ww, y, z + s * ww, -s * 0.5, 0.85, -c * 0.5, 0, t);
      m.v(x + c * ww, y, z - s * ww, -s * 0.5, 0.85, -c * 0.5, 1, t);
      if (prev >= 0) quad(m, prev, prev + 1, b + 1, b);
      prev = b;
    }
  }
}
export function cushion(m, it, lod, surf) {
  const R = rng(it.seed * 1e6 + 17),
    K = lod > 1 ? 12 : lod ? 8 : 6,
    NR = lod > 1 ? 4 : 2,
    r = it.s,
    th = Math.min(0.011, r * R.r(0.18, 0.32)),
    el = R.r(0.5, 0.9),
    c = Math.cos(it.yaw),
    s = Math.sin(it.yaw),
    sd = R() * 50;
  const tone = R.r(0.8, 1.25),
    b0 = m.n,
    i0 = m.ni;
  m.ex = [2, 0, it.wet, it.seed];
  m.wind = [0, 0, 0, 0];
  const lumps = 1 + Math.floor(R() * 3);
  for (let q = 0; q < (lod ? lumps : 1); q++) {
    const rr = q ? r * R.r(0.4, 0.7) : r,
      off = q ? r * R.r(0.6, 1.1) * (q & 1 ? 1 : -1) : 0,
      cx = it.x + c * off,
      cz = it.z + s * off;
    const put = (a, t) => {
      const e = 1 + 0.35 * sn(Math.cos(a) * 1.5 + sd + q * 7, Math.sin(a) * 1.5, 3, 2),
        u = Math.cos(a) * rr * e * t,
        v = Math.sin(a) * rr * e * t * el;
      const x = cx + u * c - v * s,
        z = cz + u * s + v * c,
        g = surf ? surf(x, z, it.y) : it.y,
        dome = Math.sqrt(Math.max(0, 1 - t * t));
      m.col = mul3([0.042, 0.056, 0.017], tone * (0.6 + 0.5 * dome));
      m.ao = 0.6 + 0.4 * dome;
      return m.v(x, g + th * (rr / r) * dome - (t >= 1 ? 0.006 : -0.001), z, 0, 1, 0, x, z);
    };
    const ctr = put(0, 0);
    let prev = null;
    for (let j = 1; j <= NR; j++) {
      const cur = [];
      for (let k = 0; k < K; k++) cur.push(put((k / K) * 6.2832, j / NR));
      for (let k = 0; k < K; k++) {
        const k2 = (k + 1) % K;
        if (prev) quad(m, prev[k], prev[k2], cur[k2], cur[k]);
        else tri(m, ctr, cur[k], cur[k2]);
      }
      prev = cur;
    }
  }
  m.smooth(b0, i0);
}
export function twig(m, it) {
  const R = rng(it.seed * 1e6 + 19),
    P = [];
  let a = it.yaw,
    x = it.x - (Math.sin(a) * it.s) / 2,
    z = it.z - (Math.cos(a) * it.s) / 2;
  const r = R.r(0.002, 0.004);
  for (let i = 0; i <= 5; i++) {
    P.push([x, it.y + r + R() * 0.006, z]);
    a += R.r(-0.25, 0.25);
    x += (Math.sin(a) * it.s) / 5;
    z += (Math.cos(a) * it.s) / 5;
  }
  m.ex = [5, 0, it.wet, it.seed];
  m.wind = [0, 0, 0, 0];
  m.col = mul3([0.1, 0.075, 0.055], R.r(0.7, 1.3));
  m.ao = 0.85;
  stick(m, P, r, r * 0.5, 5);
  const b = P[2],
    a2 = a + R.r(0.5, 0.9) * (R() < 0.5 ? 1 : -1);
  stick(
    m,
    [b, [b[0] + Math.sin(a2) * it.s * 0.3, b[1] + 0.004, b[2] + Math.cos(a2) * it.s * 0.3]],
    r * 0.6,
    r * 0.3,
    4,
  );
}
export function pebble(m, it, clod) {
  const R = rng(it.seed * 1e6 + 23),
    K = 5,
    r = it.s * (clod ? 1.2 : 1),
    h = r * R.r(0.5, 0.9),
    a0 = R() * 6;
  const col = clod
    ? mul3([0.06, 0.046, 0.033], R.r(0.8, 1.3))
    : mul3(
        R.pick([
          [0.16, 0.15, 0.13],
          [0.12, 0.11, 0.095],
          [0.2, 0.18, 0.15],
          [0.1, 0.085, 0.07],
        ]),
        R.r(0.8, 1.2),
      );
  m.ex = [clod ? 1 : 6, 0, it.wet, it.seed];
  m.wind = [0, 0, 0, 0];
  m.col = col;
  m.ao = 1;
  const t = m.v(it.x + R.g() * r * 0.2, it.y + h, it.z + R.g() * r * 0.2, 0, 1, 0, it.x, it.z),
    ring = [],
    foot = [];
  for (let k = 0; k < K; k++) {
    const a = a0 + (k / K) * 6.2832,
      rr = r * R.r(0.7, 1.2),
      c = Math.cos(a),
      s = Math.sin(a);
    m.ao = 0.9;
    ring.push(m.v(it.x + c * rr * 0.8, it.y + h * 0.6, it.z + s * rr * 0.8, c * 0.7, 0.7, s * 0.7, it.x, it.z));
    m.ao = 0.5;
    foot.push(m.v(it.x + c * rr, it.y - 0.002, it.z + s * rr, c, 0.1, s, it.x, it.z));
  }
  for (let k = 0; k < K; k++) {
    const k2 = (k + 1) % K;
    tri(m, t, ring[k], ring[k2]);
    quad(m, ring[k], foot[k], foot[k2], ring[k2]);
  }
}

export function buildLitter(items, lod) {
  const out = new Map();
  const get = (it, cast) => {
    const key = `${Math.floor(it.z / 8)}${cast ? 'c' : 'n'}`;
    let e = out.get(key);
    if (!e) out.set(key, (e = { m: new Mesh(4096), cast, key }));
    return e.m;
  };
  for (const it of items) {
    const l = lod(it.x, it.z);
    if (it.k === 0) leaf(get(it, true), it, l);
    else if (it.k === 1) seedling(get(it, l > 0), it, l);
    else if (it.k === 2) cushion(get(it, false), it, l);
    else if (it.k === 3) twig(get(it, true), it);
    else if (it.k === 5) tuft(get(it, false), it, l);
    else if (l > 0 || it.s > 0.01) pebble(get(it, false), it, it.k === 6);
  }
  return [...out.values()].filter((e) => e.m.ni);
}
