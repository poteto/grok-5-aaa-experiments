import { clamp, mix } from './util.js';

export const SHARES = [1, 0.7, 0.5, 0.3, 0.15];
export const CARRY = 0.35;

export function response(r, sun, out) {
  const nl = r[12] * sun[0] + r[13] * sun[1] + r[14] * sun[2];
  const dif = clamp((nl + 0.18) / 1.18) * clamp((nl + 0.2) / 0.32),
    rsp = (dif * 1.25) / (1 + dif);
  const ao = 0.5 * (r[19] + r[28]),
    f = 0.5 * (r[16] + r[17]);
  const c = 0.3 * r[8] + 0.6 * r[9] + 0.1 * r[10];
  const ol = Math.hypot(r[0], r[2]) || 1,
    sl = Math.hypot(sun[0], sun[2]) || 1;
  const side = mix(0.35, 1, clamp(((r[0] * sun[0] + r[2] * sun[2]) / (ol * sl) + 0.6) / 1.1));
  out[0] = c * rsp * mix(0.55, 1, ao) * Math.max(0, 1 + 1.2 * (f - 0.45)) * mix(side, mix(0.35, 1.2, r[22]), 0.4);
  out[1] = c * mix(0.4, 1.05, ao) * Math.max(0.2, 1 + 0.95 * (r[18] - 0.15));
  return out;
}

const CARRIED = [8, 9, 10, 22, 16, 17, 18, 28];
export const CS = 8;

export function steady(list, sun, ph, carryK = 0.7) {
  const n = list.length,
    t = [0, 0];
  for (const q of list) {
    response(q.row, sun, t);
    q.rs = t[0];
    q.ra = t[1];
    q.w = q.L * q.W * Math.pow(0.1 + q.sky, 3);
  }
  const ord = list.map((q) => [q.rank, q]).sort((a, b) => a[0] - b[0]);
  for (let j = 0; j < n; j++) {
    list[j] = ord[j][1];
    list[j].row[24] = (j + ph) / n;
  }
  const nc = Math.max(1, Math.min(n, Math.ceil(n * CARRY)));
  const acc = [];
  for (let j = 0; j < nc; j++) {
    const q = list[j];
    acc.push({ w: q.w, v: CARRIED.map((k) => q.row[k] * q.w) });
  }
  for (let j = nc; j < n; j++) {
    const q = list[j];
    let b = 0,
      bd = 1e9;
    for (let i = 0; i < nc; i++) {
      const p = list[i].p,
        d = (p[0] - q.p[0]) ** 2 + (p[1] - q.p[1]) ** 2 + (p[2] - q.p[2]) ** 2;
      if (d < bd) {
        bd = d;
        b = i;
      }
    }
    const A = acc[b];
    A.w += q.w;
    CARRIED.forEach((k, m) => (A.v[m] += q.row[k] * q.w));
  }
  for (let j = 0; j < n; j++) {
    const q = list[j];
    q.carry = CARRIED.map((k, m) => (j < nc ? acc[j].v[m] / acc[j].w : q.row[k]));
    if (j < nc) {
      const r = q.row.slice();
      CARRIED.forEach((k, m) => (r[k] = mix(r[k], q.carry[m], carryK)));
      r[19] += (q.carry[7] - q.row[28]) * carryK;
      response(r, sun, t);
      q.cs = t[0];
      q.ca = t[1];
    } else {
      q.cs = q.rs;
      q.ca = q.ra;
    }
  }
  let S = 0,
    A = 0,
    W = 0;
  for (const q of list) {
    S += q.rs * q.w;
    A += q.ra * q.w;
    W += q.w;
  }
  const tab = new Float32Array(SHARES.length * 2);
  SHARES.forEach((g, i) => {
    if (g >= 1) {
      tab[i * 2] = tab[i * 2 + 1] = 1;
      return;
    }
    const u = carryMix(g),
      bw = g * 0.25;
    let s = 0,
      a = 0,
      w = 0;
    for (const q of list) {
      const k = clamp((g + bw - q.row[24]) / bw);
      if (k <= 0) break;
      const ww = q.w * k * k;
      s += mix(q.rs, q.cs, u) * ww;
      a += mix(q.ra, q.ca, u) * ww;
      w += ww;
    }
    const trust = n / (n + 6);
    tab[i * 2] = mix(1, w > 0 && s > 1e-9 ? clamp(S / W / (s / w), 0.7, 1.4) : 1, trust);
    tab[i * 2 + 1] = mix(1, w > 0 && a > 1e-9 ? clamp(A / W / (a / w), 0.7, 1.4) : 1, trust);
  });
  return tab;
}
export const carryMix = (g) => clamp((1 - g) / (1 - CARRY));
export function gainAt(tab, g, out) {
  let i = 1;
  while (i < SHARES.length - 1 && SHARES[i] > g) i++;
  const u = clamp((SHARES[i - 1] - g) / (SHARES[i - 1] - SHARES[i]));
  out[0] = mix(tab[i * 2 - 2], tab[i * 2], u);
  out[1] = mix(tab[i * 2 - 1], tab[i * 2 + 1], u);
  return out;
}
