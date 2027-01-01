//
import { carve } from '../range/erode.js';
import { ascentAt, info, BOX, PLAN, groveAt, onViaduct, FALL } from '../../../world/geo/ascent.js';
import { seamX } from '../../../world/geo/forge-seam.js';
import { ss, mix, clamp, vn, fbm2, frame, hook } from './fast.js';
import * as L from '../../../layout.js';

const KEYS = ['w', 'rock', 'scree', 'bed', 'wall', 'drop', 'floor', 'wet', 'open', 'chute'];
const span = (n, half) => {
  const c = (2 * half) / n,
    I = (v) => Math.min(n - 1, Math.max(1, Math.floor((v + half) / c)));
  return [I(BOX[0]), I(BOX[1]), I(BOX[2]), I(BOX[3])];
};
//
const sides = new WeakMap();

//
let TB = null;
function trackBox() {
  TB = [Infinity, Infinity, -Infinity, -Infinity];
  for (let s = -340; s <= -44; s += 2) {
    const p = L.trackPos(s);
    TB = [
      Math.min(TB[0], p[0] - 40),
      Math.min(TB[1], p[2] - 40),
      Math.max(TB[2], p[0] + 40),
      Math.max(TB[3], p[2] + 40),
    ];
  }
  return TB;
}

function shapeRow(P, j, i0, i1) {
  const {
    H,
    n,
    half,
    c,
    T,
    FQ,
    side,
    VF,
    cell,
    clear,
    Fw,
    Fr,
    Fs,
    Fb,
    Fa,
    Fd,
    Ff,
    Ft,
    Fo,
    Fc,
    Vw,
    Vf,
    Vb,
    Vl,
    Va,
    Vr,
  } = P;
  const z = -half + (j + 0.5) * c,
    sx = seamX(z),
    rowT = T !== null && z > T[1] && z < T[3],
    inZ = z >= BOX[1] && z <= BOX[3];
  for (let i = i0; i < i1; i++) {
    const x = -half + (i + 0.5) * c,
      west = -(x - sx),
      inside = west > 0 && inZ && x >= BOX[0] && x <= BOX[2];
    if (!inside && !(rowT && x > T[0] && x < T[2])) continue;
    const k = j * n + i,
      h0 = H[k];
    clear();
    let h = inside ? cell(x, z, h0, west) : h0;
    const w = info.w;
    if (w > 0) side[k] = VF.v > 0 ? 2 : 1;
    if (T !== null) {
      const q = inside ? FQ : frame(x, z);
      if (q.s > -300 && q.s < -84 && Math.abs(q.lat) < 7 && !onViaduct(q.s))
        h = Math.min(h, Math.max(h0, q.rail + PLAN.bed));
    }
    if (w <= 0 && h === h0) continue;
    H[k] = h;
    Fw[k] = w;
    Fr[k] = info.rock;
    Fs[k] = info.scree;
    Fb[k] = info.bed;
    Fa[k] = info.wall;
    Fd[k] = info.drop;
    Ff[k] = info.floor;
    Ft[k] = info.wet;
    Fo[k] = info.open;
    Fc[k] = info.chute;
    Vw[k] = Math.max(Vw[k], w);
    Vf[k] *= 1 - w;
    Vb[k] *= 1 - w;
    Vl[k] *= 1 - w;
    Va[k] = Math.max(Va[k], Math.max(info.wall, info.drop));
    Vr[k] = Math.max(Vr[k] * (1 - w), info.rock);
  }
}

let warm = false;
export function shapeAscent(gi, H, V, n, half) {
  if (gi > 1) return;
  const N = n * n,
    F = (V.ascent = {});
  for (const k of KEYS) F[k] = new Float32Array(N);
  const c = (2 * half) / n,
    [i0, j0, i1, j1] = span(n, half),
    side = new Uint8Array(N);
  sides.set(F, side);
  const P = {
    H,
    n,
    half,
    c,
    T: gi === 1 ? TB || trackBox() : null,
    FQ: frame(0, 0),
    side,
    VF: hook.VF,
    cell: hook.cell,
    clear: hook.clear,
    Fw: F.w,
    Fr: F.rock,
    Fs: F.scree,
    Fb: F.bed,
    Fa: F.wall,
    Fd: F.drop,
    Ff: F.floor,
    Ft: F.wet,
    Fo: F.open,
    Fc: F.chute,
    Vw: V.w,
    Vf: V.floor,
    Vb: V.bed,
    Vl: V.lock,
    Va: V.wall,
    Vr: V.rock,
  };
  //
  if (!warm) {
    warm = true;
    for (let q = 0; q < 4000; q++) {
      const i = i0 + ((q * 7919) % (i1 - i0)),
        j = j0 + ((q * 6007 + (q >> 4)) % (j1 - j0));
      ascentAt(-half + (i + 0.5) * c, -half + (j + 0.5) * c, H[j * n + i]);
    }
  }
  for (let j = j0; j < j1; j++) shapeRow(P, j, i0, i1);
  if (gi === 1) erodeFar(H, F, n, half);
}

function erodeFar(H, F, n, half) {
  const c = (2 * half) / n,
    m = 512,
    oi = 4,
    oj = Math.floor((-1500 + half) / c);
  const sub = new Float32Array(m * m),
    s0 = new Float32Array(m * m),
    st = new Float32Array(m * m),
    sm = new Float32Array(m * m);
  const fx = FALL.lip[0],
    fz = FALL.lip[2],
    dx = FALL.dir[0],
    dz = FALL.dir[1];
  for (let q = 0; q < m * m; q++) {
    const i = q & 511,
      j = q >> 9,
      k = (j + oj) * n + i + oi;
    sub[q] = s0[q] = H[k];
    if (F.w[k] === 0) continue;
    const x = -half + (i + oi + 0.5) * c,
      z = -half + (j + oj + 0.5) * c;
    const far = ss(260, 400, Math.max(Math.abs(x), Math.abs(z)));
    if (far === 0) continue;
    st[q] = F.w[k] * far * (1 - F.bed[k]) * (1 - 0.7 * F.floor[k]) * (0.6 + 0.4 * vn(x / 80, z / 80, 99));
    if (st[q] === 0) continue;
    const px = x - fx,
      pz = z - fz,
      r = 0.5 * Math.max(0, px * dx + pz * dz);
    if (Math.abs(px) < 300 && Math.abs(pz) < 300) st[q] *= ss(40, 140, Math.hypot(px, pz) - r);
    if (st[q] > 0) sm[q] = 1.1 + 0.8 * (0.5 + 0.5 * vn(x / 50, z / 50, 98));
  }
  carve(sub, m, c, 311, 8, 0.06, 8, st, sm);
  for (let q = 0; q < m * m; q++) {
    if (st[q] > 0) H[((q >> 9) + oj) * n + (q & 511) + oi] = s0[q] + Math.max(-30, Math.min(6, sub[q] - s0[q]));
  }
}

function coverRow(P, j, i0, i1) {
  const {
    H,
    n,
    half,
    c,
    st,
    side,
    crown,
    grove,
    Fw,
    Fr,
    Fs,
    Fb,
    Ff,
    Ft,
    Fo,
    Fc,
    vrock,
    vscree,
    vgrav,
    vfor,
    vlarch,
    vstat,
    vmead,
    vava,
    vledge,
    vmoist,
  } = P;
  const z = -half + (j + 0.5) * c;
  for (let i = i0; i < i1; i++) {
    const k = j * n + i,
      w = Fw[k];
    if (w <= 0) continue;
    const x = -half + (i + 0.5) * c,
      hk = H[k];
    const sl = Math.hypot(H[k + st] - H[k - st], H[k + st * n] - H[k - st * n]) / (2 * st * c);
    const nz = vn(x / 9, z / 9, 81),
      nb = vn(x / 40, z / 40, 82);
    let r = Math.max(ss(1.15, 1.8, sl + 0.25 * nz), Fr[k] * ss(0.5, 1.1, sl + 0.2 * nz));
    const grow = sl >= 3 ? 0 : ss(0.2, 0.55, vn(x / 17 + hk / 20, z / 23, 84)) * (1 - ss(2.0, 3.0, sl));
    r *= 1 - 0.5 * grow;
    let sc = Math.max(Fs[k] * (0.6 + 0.5 * nz), 0.5 * ss(0.75, 1.1, sl + 0.2 * nb)) * (1 - r);
    const b = Fb[k],
      wet = Ft[k];
    let g = wet * (1 - r);
    if (b > 0) {
      const worn = ss(-0.1, 0.5, vn(x / 5, z / 5, 87) + 0.5 * nz);
      r *= 1 - b;
      sc = mix(sc, 0.15 + 0.35 * worn, b);
      g = b * 0.3 * worn;
    }
    const tot = r + sc + g;
    if (tot > 1) {
      r /= tot;
      sc /= tot;
      g /= tot;
    }
    const free = clamp(1 - r - sc - g);
    const clump = 0.7 + 0.3 * ss(-0.6, 0.2, nb + 0.5 * nz);
    const room = crown(x, z, hk + 3.9) - hk;
    const op = Fo[k] > 0 ? Fo[k] * (0.45 + 0.45 * ss(-0.3, 0.3, fbm2(x / 70, z / 70, 88))) : 0;
    const open = Math.max(op, 1 - ss(4, 14, room));
    const forest = Math.max(free * clump, 0.6 * grow * (1 - r)) * (1 - b) * (1 - 0.75 * open) * (1 - Fc[k]);
    vrock[k] = mix(vrock[k], r, w);
    vscree[k] = mix(vscree[k], sc, w);
    vgrav[k] = mix(vgrav[k], g, w);
    vfor[k] = mix(vfor[k], forest, w);
    vlarch[k] = mix(vlarch[k], side && side[k] ? grove(x, z, side[k] === 2 ? 0.25 : 0) : groveAt(x, z), w);
    vstat[k] = mix(vstat[k], (0.9 + 0.15 * nz) * mix(0.6, 1, ss(8, 24, room)), w);
    vmead[k] = mix(vmead[k], Math.max(0.6 * b, 0.8 * open) * free, w);
    vava[k] = mix(vava[k], Fc[k], w);
    vledge[k] = mix(vledge[k], Math.max(free, grow) * ss(0.3, 0.8, sl), w);
    if (vmoist) vmoist[k] = mix(vmoist[k], Math.max(wet, 0.5 * Ff[k]), w);
  }
}

export function coverAscent(gi, H, V, I, n, half) {
  const F = V.ascent;
  if (!F) return;
  const c = (2 * half) / n,
    st = Math.max(1, Math.round(1.5 / c)),
    [i0, j0, i1, j1] = span(n, half);
  const P = {
    H,
    n,
    half,
    c,
    st,
    side: sides.get(F) || null,
    crown: hook.crown,
    grove: hook.grove,
    Fw: F.w,
    Fr: F.rock,
    Fs: F.scree,
    Fb: F.bed,
    Ff: F.floor,
    Ft: F.wet,
    Fo: F.open,
    Fc: F.chute,
    vrock: I.vrock,
    vscree: I.vscree,
    vgrav: I.vgrav,
    vfor: I.vfor,
    vlarch: I.vlarch,
    vstat: I.vstat,
    vmead: I.vmead,
    vava: I.vava,
    vledge: I.vledge,
    vmoist: I.vmoist,
  };
  for (let j = j0; j < j1; j++) coverRow(P, j, i0, i1);
}
