//
//
//
import { clamp, sat, mix, ss, ih, vn, fbm, rng, gauss, Field } from './snoise.js';

export const SPECIES = ['larch', 'fir', 'spruce', 'pine'];
//
const SP = [
  [32, 0.013, 0.3, 600, 22, 20, 0.003, 0.8, 0.135],
  [31, 0.012, 0.18, 450, 26, 25, 0.0035, 1.6, 0.15],
  [28, 0.011, 0.14, 400, 28, 28, 0.004, 1.8, 0.125],
  [24, 0.014, 0.28, 320, 16, 18, 0.0045, 1.2, 0.13],
];
export const crownR = (sp, h, crowd = 0.4) =>
  0.3 + 0.33 * Math.pow(h, 0.72) * (SP[sp] ? SP[sp][8] / 0.135 : 1) * mix(1.25, 0.85, crowd);
const hAt = (sp, age, hq) => SP[sp][0] * hq * (1 - Math.exp(-SP[sp][1] * age * 1.7));

//
export const family = (x, z, r) => (0.55 * sat(0.5 + 1.1 * vn(x / 9, z / 9, 321)) + 0.45 * r) * 0.999;
export function pickSpecies(E, k, r, pioneer = 0) {
  const a = E.wL[k] * (1 + 1.5 * pioneer),
    b = E.wF[k] * (1 - 0.5 * pioneer),
    c = E.wS[k] * (1 - 0.7 * pioneer),
    d = E.wP[k] * (1 + pioneer);
  let q = r * (a + b + c + d);
  return (q -= a) < 0 ? 0 : (q -= b) < 0 ? 1 : (q -= c) < 0 ? 2 : 3;
}
//
export function group(x, z) {
  const w = 6 * vn(x / 30, z / 30, 311);
  return ss(-0.45, 0.35, vn((x + w) / 15, (z - w) / 15, 312) * 0.75 + vn(x / 7, z / 7, 313) * 0.45);
}
//
export function opening(x, z) {
  const S = 60,
    ci = Math.floor(x / S),
    cj = Math.floor(z / S);
  let o = 0;
  for (let j = cj - 1; j <= cj + 1; j++)
    for (let i = ci - 1; i <= ci + 1; i++) {
      if (ih(i, j, 331) > 0.6) continue;
      const dx = x - (i + 0.2 + 0.6 * ih(i, j, 332)) * S,
        dz = z - (j + 0.2 + 0.6 * ih(i, j, 333)) * S;
      if (dx * dx + dz * dz > 900) continue;
      const r = 8 + 9 * ih(i, j, 334),
        a = 6.283 * ih(i, j, 335),
        c = Math.cos(a),
        s = Math.sin(a);
      o = Math.max(
        o,
        ss(
          1.15,
          0.7,
          Math.hypot((dx * c + dz * s) / (r * 1.4), (dz * c - dx * s) / (r * 0.85)) + 0.2 * vn(x / 7, z / 7, 336),
        ),
      );
    }
  return o;
}
export const stature = (x, z) =>
  mix(0.82, 1.2, ss(-0.4, 0.4, vn(x / 70, z / 70, 341) * 0.7 + vn(x / 24, z / 24, 342) * 0.4));
export const crownOut = (sp, h, crowd = 0.4) => crownR(sp, h, crowd) * (sp ? 0.85 : 0.94); //
//
export function carry(E, k, x, z) {
  const tl = E.tl[k],
    g = E.ground[k];
  if (g < 0.05 || tl > 110) return 0;
  const harsh = ss(-190, 90, tl);
  //
  const cl = ss(-0.2 + harsh * 0.5 - 0.6 * (1 - harsh), 0.3 + harsh * 0.6 - 0.6 * (1 - harsh), E.clump[k]);
  //
  const td = E.td[k],
    edge = ss(60, 15, td);
  const notch = ss(-1.0, -0.7, E.gap[k] - 0.45 * edge);
  //
  const grp =
    mix(Math.hypot(x, z) > 500 ? 0.9 : 0.7, 1.15, group(x, z)) *
    (1 - 0.97 * opening(x, z) * ss(35, 80, td) * (1 - E.dk[k]) * (Math.hypot(x, z) > 500 ? 0.3 : 1));
  return Math.min(
    1,
    g * mix(1, cl, ss(0, 0.4, harsh)) * ss(110, 30, tl) * (1 - 0.93 * E.sod[k]) * mix(0.05, 1.0, notch) * grp,
  );
}

export const CORE = 320;
//
//
export function fitCap(E, x, y, z) {
  let room = E.vista.top(x, z) - y;
  const tier = E.vista.tier ? E.vista.tier(x, z) : 0;
  if (tier > 0.02) room = Math.max(6, Math.min(room, 28) * (1 - tier)); //
  if (room > 50) return 99;
  const q = ih((x * 8) | 0, (z * 8) | 0, 301),
    gp = group(x, z),
    gl = vn(x / 17, z / 17, 302);
  const tallG = vn(x / 34, z / 34, 303);
  const c =
    Math.max(room, 3 + 3 * gp) * clamp(0.85 + 0.18 * gp + 0.18 * gl + 0.22 * tallG, 0.6, 1.12) * (0.75 + 0.3 * q) +
    Math.max(3 * ss(0.4, 0.95, E.vista.dark(x, z)) * (0.3 + 0.7 * gp), 1.0 * ss(0.2, -0.8, E.vista.mass(x, z)));
  return q > 0.97 ? c * 1.12 + 0.5 : Math.max(2, c);
}

export function growCore(E, density = 1) {
  const R = rng(20261228),
    G = E.G;
  const CN = 160,
    CD = 4; //
  const cTop = new Float32Array(CN * CN),
    cOD = new Float32Array(CN * CN);
  const cidx = (x, z) => {
    let i = ((x + CORE) / CD) | 0,
      j = ((z + CORE) / CD) | 0;
    i = i < 0 ? 0 : i >= CN ? CN - 1 : i;
    j = j < 0 ? 0 : j >= CN ? CN - 1 : j;
    return j * CN + i;
  };
  const YEARS = 240,
    DT = 10,
    CLEAR = 220;
  let T = [];
  const dead = [];
  const suitW = [E.wL, E.wF, E.wS, E.wP];
  const carryC = new Float32Array(CN * CN),
    kC = new Int32Array(CN * CN);
  for (let j = 0; j < CN; j++)
    for (let i = 0; i < CN; i++) {
      const x = -CORE + (i + 0.5) * CD,
        z = -CORE + (j + 0.5) * CD,
        k = G.idx(x, z);
      kC[j * CN + i] = k;
      carryC[j * CN + i] =
        E.WD[k] < 4 && E.H[k] - E.WY[k] < 1.5
          ? 0
          : carry(E, k, x, z) * ss(2, 12, E.WD[k] + Math.max(0, E.H[k] - E.WY[k]) * 2);
    }
  const canopy = () => {
    cTop.fill(0);
    cOD.fill(0);
    for (const t of T) {
      const r = t.r,
        cov = Math.min(1.5, (3.14 * r * r) / 16) * SP[t.sp][7],
        top = t.y + t.h * 0.85;
      const fx = (t.x + CORE) / CD - 0.5,
        fz = (t.z + CORE) / CD - 0.5,
        i = clamp(Math.floor(fx), 0, CN - 2),
        j = clamp(Math.floor(fz), 0, CN - 2),
        u = sat(fx - i),
        v = sat(fz - j),
        k = j * CN + i;
      const a = cov * (1 - u) * (1 - v),
        b = cov * u * (1 - v),
        c = cov * (1 - u) * v,
        d = cov * u * v;
      cOD[k] += a;
      cTop[k] += a * top;
      cOD[k + 1] += b;
      cTop[k + 1] += b * top;
      cOD[k + CN] += c;
      cTop[k + CN] += c * top;
      cOD[k + CN + 1] += d;
      cTop[k + CN + 1] += d * top;
    }
    for (let k = 0; k < CN * CN; k++) cTop[k] = cOD[k] > 1e-4 ? cTop[k] / cOD[k] : -1e9;
  };
  const lightAt = (k, y, self) => {
    let tau = Math.max(0, cOD[k] - self) * 1.15 * sat((cTop[k] - y) / 4 + 0.3);
    const nb = (q, L) => (q < 0 || q >= CN * CN ? 0 : cOD[q] * 0.22 * sat((cTop[q] - (y + L * 0.6)) / 4 + 0.4));
    tau +=
      nb(k + 1, 4) +
      nb(k - 1, 4) +
      nb(k + CN, 4) +
      nb(k - CN, 4) +
      0.6 * (nb(k + 2, 8) + nb(k - 2, 8) + nb(k + 2 * CN, 8) + nb(k - 2 * CN, 8));
    return Math.exp(-tau);
  };
  const plant = (sp, x, z, age, force) => {
    if (x <= -CORE || x >= CORE || z <= -CORE || z >= CORE) return false;
    const c = cidx(x, z),
      cr = carryC[c];
    if (cr < 0.04) return false;
    const k = kC[c],
      y = E.H[k];
    if (!force) {
      const need = sat((lightAt(c, y + 1, 0) - SP[sp][2]) / 0.45) * (1 - sat((cOD[c] - 0.35) / 1.0));
      const bed = ss(-0.5, 0.4, vn(x / 14, z / 14, 78));
      if (R() > cr * need * mix(0.35, 1.3, bed)) return false;
    } else if (R() > cr) return false;
    const vig = clamp(1 + gauss(R) * 0.16, 0.6, 1.35);
    const cap = Math.max(fitCap(E, x, y, z) * 1.2, 12);
    const h = Math.max(0.6, hAt(sp, age, E.hq[k] * vig));
    T.push({ x, y, z, h: Math.min(h, cap), cap, age, sp, vig, r: crownR(sp, h), stress: 0, dead: 0, c, k, g: 1 });
    return true;
  };
  const kill = (t, year, how) => {
    t.dead = 1;
    if (t.h > 6 && YEARS - year <= 45)
      dead.push({ x: t.x, z: t.z, y: t.y, h: t.h, sp: t.sp, ago: YEARS - year, how, k: t.k, age: t.age });
  };
  canopy();
  //
  for (let n = 0; n < 420; n++) {
    const cx = (R() * 2 - 1) * CORE,
      cz = (R() * 2 - 1) * CORE,
      k = G.idx(cx, cz),
      sp = pickSpecies(E, k, R()),
      rad = 8 + R() * 22,
      age = 20 + R() * 150,
      m = 6 + ((R() * 26) | 0);
    for (let i = 0; i < m; i++)
      plant(
        R() < 0.65 ? sp : pickSpecies(E, k, R()),
        cx + gauss(R) * rad,
        cz + gauss(R) * rad,
        Math.max(4, age + gauss(R) * 25),
        true,
      );
  }
  //
  const evAt = new Map();
  for (let c = 0; c < CN * CN; c++) {
    const k = kC[c];
    if (!E.kind[k]) continue;
    const yr = Math.round((YEARS - E.since[k]) / DT) * DT;
    (evAt.get(yr) || evAt.set(yr, []).get(yr)).push(c);
  }
  const hit = new Float32Array(CN * CN);
  const recent = [];
  for (let year = DT; year <= YEARS; year += DT) {
    canopy();
    hit.fill(0);
    const ev = evAt.get(year);
    if (ev) {
      for (const c of ev) hit[c] = E.sev[kC[c]];
      recent.push([year, ev]);
    }
    if (T.length)
      for (let n = 0; n < 5; n++) {
        const t = T[(R() * T.length) | 0];
        if (t.age < 80) continue;
        const r = 1 + ((R() * 2.5) | 0),
          ci = t.c % CN,
          cj = (t.c / CN) | 0;
        for (let j = -r; j <= r; j++)
          for (let i = -r; i <= r; i++) {
            const a = ci + i,
              b = cj + j;
            if (a >= 0 && b >= 0 && a < CN && b < CN && i * i + j * j <= r * r && !hit[b * CN + a])
              hit[b * CN + a] = -0.75;
          }
      }
    for (const [yr, cells] of recent)
      if (year > yr && year <= yr + 20)
        for (const c of cells)
          for (let q = 0; q < 2; q++) {
            if (R() > 0.8 * density) continue;
            const k = kC[c],
              x = -CORE + ((c % CN) + R()) * CD,
              z = -CORE + (((c / CN) | 0) + R()) * CD;
            if (vn(x / 12, z / 12, 5) < -0.35) continue;
            plant(pickSpecies(E, k, R(), E.dk[k] > 0.5 ? 0 : E.kind[k] === 2 ? 1 : 0.5), x, z, 4, true);
          }
    for (const t of T) {
      const P = SP[t.sp],
        k = t.k,
        self = Math.min(1.5, (3.14 * t.r * t.r) / 16) * P[7] * 0.4;
      const l = lightAt(t.c, t.y + t.h * 0.75, self),
        g = sat((l - P[2]) / (0.85 - P[2]));
      const hm = Math.min(t.cap, P[0] * E.hq[k] * t.vig),
        inc = Math.max(0, hm - t.h) * P[1] * 1.9 * ss(0.2, 3, t.h + 1) * mix(0.3, 1, g) * DT;
      t.h += inc;
      t.age += DT;
      t.g = g;
      t.r = crownR(t.sp, t.h, 1 - g * 0.8);
      if (l < P[2] + 0.06) t.stress += 1;
      else if (t.stress > 0) t.stress--;
      const hc = hit[t.c];
      if (hc > 0 && t.h > 4) {
        const kd = E.kind[k];
        let s = hc;
        if (kd === 2 && t.sp === 0 && t.age > 140) s *= 0.6;
        if (R() < s) {
          kill(t, year, kd === 2 ? 'fire' : kd === 3 ? 'wind' : 'old');
          continue;
        }
      } else if (hc < 0 && t.h > 8 && R() < -hc) {
        kill(t, year, 'wind');
        continue;
      }
      if (E.ava[k] > 0.3 && t.h > 4 - 2 * E.ava[k] && R() < E.ava[k] * 0.5) {
        kill(t, year, 'ava');
        continue;
      }
      if (year === CLEAR && (E.clear[k] > R() * 0.95 || E.hardRoom(t.x, t.y, t.z) < t.h)) {
        //
        const spare = t.sp === 0 && t.h > 20 && E.td[k] > 9 && E.hardRoom(t.x, t.y, t.z) > t.h + 4 && R() < 0.035;
        if (!spare) {
          kill(t, year, 'cut');
          continue;
        }
        t.spared = 1;
      }
      if (year > CLEAR && t.h > 4 && !t.spared && E.td[k] < 8) {
        t.dead = 1;
        continue;
      }
      const m =
        P[6] * DT * (t.age < 15 ? 2.5 : 1) +
        (t.stress > 1 ? 0.2 * (t.stress - 1) * (t.h > 14 ? 0.6 : 1) : 0) +
        DT * 0.02 * ss(P[3] * 0.6, P[3] * 1.1, t.age);
      if (R() < m) kill(t, year, 'die');
    }
    T = T.filter((t) => !t.dead);
    const n = T.length,
      mast = R() < 0.45 ? 1.8 : 0.7;
    for (let i = 0; i < n; i++) {
      const t = T[i],
        P = SP[t.sp];
      if (t.age < P[5] || t.h < 4) continue;
      const f = 0.9 * density * mast * sat(t.r / 2.5) * (0.4 + 0.6 * t.g);
      const cnt = (f + R()) | 0;
      for (let q = 0; q < cnt; q++) {
        const a = R() * 6.2832;
        let d = -Math.log(1 - R() * 0.999) * P[4] * 0.8 + 2;
        if (t.sp === 0 && R() < 0.05) d *= 4;
        plant(
          R() < 0.8 ? t.sp : pickSpecies(E, G.idx(t.x, t.z), R()),
          t.x + Math.cos(a) * d,
          t.z + Math.sin(a) * d,
          5,
          false,
        );
      }
    }
    for (let i = 0; i < 2200 * density; i++) {
      const x = (R() * 2 - 1) * CORE,
        z = (R() * 2 - 1) * CORE;
      plant(pickSpecies(E, G.idx(x, z), R()), x, z, 5, false);
    }
    if (year >= CLEAR)
      for (let i = 0; i < 1600; i++) {
        const x = (R() * 2 - 1) * CORE,
          z = (R() * 2 - 1) * CORE,
          k = G.idx(x, z);
        if (E.clear[k] > 0.3 && E.td[k] > 7 && vn(x / 11, z / 11, 6) > 0.25 && R() < 0.5)
          plant(R() < 0.6 ? 0 : R() < 0.6 ? 3 : 1, x, z, 3, true);
      }
  }
  return { T, dead };
}

//
function curve(hc, hinf, H) {
  const tab = new Float32Array(128),
    P = (h) => Math.exp(-Math.pow(h / hc, 5.5) + Math.pow(1.3 / hc, 5.5)) / (1 + Math.pow((h - 1.3) / hinf, 2 * H));
  let h = 1.3;
  for (let i = 0; i < 128; i++) {
    const p = 1 - (i + 0.5) / 128;
    while (P(h) > p && h < 60) h += 0.05;
    tab[i] = h / hc;
  }
  return tab;
}
const OLD = curve(20.3 * 1.0, 3.74, 0.63),
  MID = curve(24, 12, 0.65),
  EVEN = curve(24, 24.5, 0.65);

//
export function growTile(E, i0, j0, size, spacing, coreMask, emit) {
  //
  const R = rng(((i0 * 7919) ^ (j0 * 104729)) + 17),
    n = Math.round((size / spacing) ** 2),
    G = E.G;
  let cx = 0,
    cz = 0,
    left = 0,
    cr0 = 0;
  const broad = Math.hypot((i0 + 0.5) * size, (j0 + 0.5) * size) > 550;
  for (let i = 0; i < n * 1.6; i++) {
    if (left-- <= 0) {
      cx = i0 * size + R() * size;
      cz = j0 * size + R() * size;
      left = 8 + ((R() * 14) | 0);
      cr0 = spacing * (broad ? 1.6 + R() * 0.8 : 0.9 + R() * 0.8);
    }
    const x = cx + gauss(R) * cr0,
      z = cz + gauss(R) * cr0,
      r0 = R(),
      r1 = R(),
      r2 = R(),
      r3 = R(),
      r4 = R();
    if (!G.inside(x, z) || coreMask(x, z)) continue;
    const k = G.idx(x, z),
      cr = carry(E, k, x, z);
    if (r0 > cr) continue;
    if (E.WD[k] < 8 && E.H[k] - E.WY[k] < 6) continue;
    if (E.clear[k] > 0.4 + 0.5 * r4 || E.ava[k] > 0.25 + 0.5 * r4) continue;
    const since = E.since[k],
      kd = E.kind[k],
      sp = pickSpecies(E, k, r4 < 0.75 ? ih((cx * 3) | 0, (cz * 3) | 0) : r1, kd === 2 ? 0.5 : since < 90 ? 0.2 : 0),
      hq = E.hq[k] * stature(x, z) * (0.88 + 0.24 * r3) * (0.9 + 0.2 * ih((cx * 3) | 0, (cz * 3) | 0, 7));
    let h, age;
    if (since < 300 && r4 > 0.08 && !broad) {
      age = since * (0.75 + 0.25 * r2);
      h = hAt(sp, age, hq) * (0.9 + 0.1 * EVEN[(r2 * 127) | 0]);
    } else {
      const tab = E.cohort[k] > 0.72 ? OLD : MID;
      const hm = SP[sp][0] * hq * 0.92;
      h = Math.max(hm * 0.45, hm * tab[(40 + r2 * 88) | 0]);
      age = -Math.log(1 - Math.min(0.93, h / (SP[sp][0] * hq))) / (SP[sp][1] * 1.7) + 60 * r3;
    }
    const cap = fitCap(E, x, E.H[k], z);
    if (cap < 60 && h > 10) h = Math.min(34, mix(h, Math.max(h, cap * 0.95), 0.6));
    if (h > cap) {
      age *= 0.4 + (0.6 * cap) / h;
      h = cap * (0.85 + 0.15 * r2);
    }
    emit(sp, x, z, h, age, k, r3);
  }
}
