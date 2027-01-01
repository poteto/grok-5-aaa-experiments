export const NS = 64;

export const TBASE = new Int32Array(NS),
  TRAW = new Uint8Array(NS);
for (let t = 1; t < 63; t++) {
  const k = (t - 1) >> 1;
  if (k < 8) TBASE[t] = k + 1;
  else if (k < 30) {
    const e = 2 + ((k - 8) >> 1);
    TRAW[t] = e - 1;
    TBASE[t] = ((2 | (k & 1)) << (e - 1)) + 5;
  } else TRAW[t] = 24;
}

export function buildTables(freq, nt) {
  const G = new Uint8Array(nt * 256),
    F = new Int32Array(nt * NS);
  for (let t = 0; t < nt; t++) {
    let c = 0,
      n = 0;
    for (let s = 0; s < NS; s++) {
      const f = freq[t * NS + s];
      if (!f) continue;
      F[t * NS + n] = c | ((f - 1) << 12) | (s << 24);
      for (let g = (c + 15) >> 4; g << 4 < c + f; g++) G[t * 256 + g] = n;
      c += f;
      n++;
    }
    if (c !== 4096) throw new Error('table');
  }
  return { G, F };
}

class Ans {
  constructor(u8, M) {
    const n = new DataView(u8.buffer, u8.byteOffset, 4).getUint32(0, true),
      b = new Uint8Array(u8.length + 8);
    b.set(u8.subarray(4));
    this.b = b;
    this.x = b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24);
    this.p = 4;
    this.rb = n * 8;
    this.G = M.tab.G;
    this.F = M.tab.F;
    this.map = M.map;
  }
  sym(ctx) {
    let x = this.x;
    const t = this.map[ctx],
      sl = x & 4095,
      F = this.F;
    let i = (t << 6) + this.G[(t << 8) | (sl >> 4)],
      e = F[i],
      f = ((e >>> 12) & 4095) + 1,
      o = sl - (e & 4095);
    while (o >= f) {
      e = F[++i];
      f = ((e >>> 12) & 4095) + 1;
      o = sl - (e & 4095);
    }
    x = Math.imul(f, x >>> 12) + o;
    if (x < 8388608) {
      x = (x << 8) | this.b[this.p++];
      if (x < 8388608) x = (x << 8) | this.b[this.p++];
    }
    this.x = x;
    return e >>> 24;
  }
  int(ctx) {
    const t = this.sym(ctx);
    if (t === 0) return 0;
    let v = TBASE[t];
    const n = TRAW[t];
    if (n !== 0) {
      const b = this.b,
        r = this.rb,
        i = r >> 3;
      v += ((b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> (r & 7)) & ((1 << n) - 1);
      this.rb = r + n;
    }
    return t & 1 ? v : -v;
  }
}

export const LADDER = Int32Array.of(1, 2, 3, 4, 6, 8, 12, 16, 24);
export const RUNG = new Uint8Array(32);
for (let d = 1; d < 32; d++) {
  let r = 0;
  while (r < 8 && LADDER[r] < d) r++;
  RUNG[d] = r;
}
const R6 = Uint8Array.from(RUNG, (r) => (r > 5 ? 5 : r));
export const INV = Float64Array.from({ length: 32 }, (_, d) => (d ? 1 / d : 0));

export const NF = 12,
  NY = 10,
  NG = 4 * 6 * 6 * 3 * NY;
const YCUT = new Uint8Array(2048);
{
  const cut = [150, 300, 500, 800, 1000, 1080, 1140, 1190, 1230];
  for (let y = 0, k = 0; y < 2048; y++) {
    while (k < 9 && y >= cut[k]) k++;
    YCUT[y] = k;
  }
}
export const group = (m4, da, d, q, last, y) =>
  (((m4 * 6 + R6[da]) * 6 + R6[d]) * 3 + (last ? 2 : q > 2 ? 1 : 0)) * NY + YCUT[y & 2047];
export function features(F, x, y, z, vx, vy, vz, ax, ay, az) {
  F[0] = 1;
  F[1] = vx;
  F[2] = vy;
  F[3] = vz;
  F[4] = ax;
  F[5] = ay;
  F[6] = az;
  F[7] = (x - 512) / 256;
  F[8] = (y - 768) / 256;
  F[9] = (z - 384) / 128;
  F[10] = (vx * vx) / 64;
  F[11] = (vy * Math.abs(vy)) / 64;
}

export const SF = 12,
  SG = 4 * 4 * 2 * 3,
  NK = 24;
const sgroup = (m4, d, da) => ((m4 * 4 + (d < 3 ? d - 1 : d < 5 ? 2 : 3)) * 2 + (da > 1 ? 1 : 0)) * 3;
const LG = new Float64Array(1024);
for (let v = 0; v < 1024; v++) {
  const u = (v + 1) * 64,
    e = 31 - Math.clz32(u),
    m = u / (1 << e) - 1;
  LG[v] = e - 6 + m * (1.3466 - 0.3466 * m);
}
const lg = (v) => LG[v > 1023 ? 1023 : v | 0];

export const FAMILIES = {};
let NC = 0;
const fam = (n, k) => {
  FAMILIES[n] = [NC, k];
  NC += k;
  return NC - k;
};
const C_ID = fam('id', 2),
  C_B0 = fam('b0', 16),
  C_CELL = fam('cell', 64),
  C_IN = fam('in', 96),
  C_A0 = fam('a0', 64),
  C_SEG = fam('seg', 11 * 8 * 4 * 3 * 4);
const C_CUT = fam('cut', 9),
  C_LONG = fam('long', 2),
  C_VEL = fam('vel', 288),
  C_RES = fam('res', 3 * NK * 6),
  C_AER = fam('aer', 8 * 3 * 3 * 2 * 7);
export const NCTX = NC;

export const GW = 48,
  GSCALE = [40, 255, 255, 32];
export const cellOf = (x, y) => {
  const i = x >> 5,
    j = y >> 5;
  return ((i < GW ? i : GW - 1) * GW + (j < GW ? j : GW - 1)) << 2;
};

const SPREAD = new Int32Array(256),
  SQ = new Uint8Array(4096);
for (let x = 0; x < 256; x++) for (let b = 0; b < 8; b++) SPREAD[x] |= ((x >> b) & 1) << (3 * b);
for (let m = 0; m < 4096; m++) for (let b = 0; b < 4; b++) SQ[m] |= ((m >> (3 * b)) & 1) << b;
const unmorton = (m) => SQ[m & 4095] | (SQ[(m >> 12) & 4095] << 4);
export const morton = (of, x, y, z) => SPREAD[of[x]] | (SPREAD[of[y]] << 1) | (SPREAD[of[z]] << 2);
export function mortonGrid(ext) {
  const s = 255 / ext,
    of = new Uint8Array(2048),
    lo = new Int32Array(256),
    wide = new Uint8Array(256);
  for (let v = 2047; v >= 0; v--) lo[(of[v] = Math.min(255, Math.floor(v * s)))] = v;
  for (let c = 0; c < 256; c++) wide[c] = lo[c] + 5 < 2048 && of[lo[c] + 5] === c ? 1 : 0;
  return { of, lo, wide };
}

export function allocTracks(n, nk) {
  return {
    n,
    b0: new Int32Array(n),
    len: new Int32Array(n),
    off: new Int32Array(n),
    id: new Float32Array(n),
    pos: new Int32Array(nk * 3),
    f: new Int32Array(nk),
    mode: new Uint8Array(nk),
    aer: new Uint8Array(nk),
    cls: new Uint8Array(n),
  };
}

const HB = 15,
  GAIN = 0.95,
  PRIOR = 0.002;

const X = 0,
  Y = 1,
  Z = 2,
  VX = 3,
  VY = 4,
  VZ = 5,
  AX = 6,
  AY = 7,
  AZ = 8,
  SW = 9,
  N0 = 10,
  NV = 13,
  NL = 14,
  NM = 15,
  NE = 16,
  P0 = 17,
  B0 = 20,
  PS = 23,
  PS2 = 24,
  PR = 25,
  U0 = 28;
const keyOf = (x, y, z, fr, s) => {
  const o = s << 4;
  return ((fr * 2 + s) << 18) | (((x + o) >> 5) << 12) | (((y + o) >> 5) << 6) | ((z + o) >> 5);
};

function near(st, B, fr) {
  const { T, S, tag, cnt, hs } = B,
    x = st[X],
    y = st[Y],
    z = st[Z],
    vx = st[VX],
    vy = st[VY];
  let sw = 0,
    a = 0,
    b = 0,
    c = 0,
    e2 = 0,
    l = 0,
    m = 0,
    en = 0;
  for (let s = 0; s < 2; s++) {
    const key = keyOf(x, y, z, fr, s),
      h = Math.imul(key, 0x9e3779b1) >>> (32 - HB);
    hs[s] = h;
    if (tag[h] !== key) {
      tag[h] = key;
      cnt[h] = 0;
      continue;
    }
    const n = cnt[h] < 4 ? cnt[h] : 4;
    for (let k = h * 4, e = k * 8, end = k + n; k < end; k++, e += 8) {
      const dx = T[e] - x,
        dy = T[e + 1] - y,
        dz = T[e + 2] - z,
        u = T[e + 3] - vx,
        v = T[e + 4] - vy;
      const dd = dx * dx + dy * dy + dz * dz + 30 + 8 * (u * u + v * v),
        wt = 100 / (dd * dd),
        r0 = T[e + 5],
        r1 = T[e + 6],
        r2 = T[e + 7],
        g = S[k];
      sw += wt;
      a += wt * r0;
      b += wt * r1;
      c += wt * r2;
      e2 += wt * (Math.abs(r0) + Math.abs(r1) + Math.abs(r2));
      l += wt * (g >> 2);
      m += wt * ((g >> 1) & 1);
      en += wt * (g & 1);
    }
  }
  st[SW] = sw;
  if (sw > 0) {
    const iw = 1 / sw;
    st[N0] = a * iw;
    st[N0 + 1] = b * iw;
    st[N0 + 2] = c * iw;
    st[NV] = e2 * iw;
    st[NL] = l * iw;
    st[NM] = m * iw;
    st[NE] = en * iw;
  }
  return sw;
}
const clip = (r) => (r > 10 ? 10 : r < -10 ? -10 : r);
function keep(st, B, g) {
  const { T, S, cnt, hs } = B,
    x = st[X],
    y = st[Y],
    z = st[Z],
    vx = st[VX],
    vy = st[VY],
    r0 = clip(st[P0]),
    r1 = clip(st[P0 + 1]),
    r2 = clip(st[P0 + 2]);
  for (let s = 0; s < 2; s++) {
    const h = hs[s],
      n = cnt[h],
      k = h * 4 + (n & 3),
      e = k * 8;
    cnt[h] = n + 1;
    T[e] = x;
    T[e + 1] = y;
    T[e + 2] = z;
    T[e + 3] = vx;
    T[e + 4] = vy;
    T[e + 5] = r0;
    T[e + 6] = r1;
    T[e + 7] = r2;
    S[k] = g;
  }
}
function nearStart(st, B, fr) {
  const { T, tag, cnt, hs } = B,
    x = st[X],
    y = st[Y],
    z = st[Z];
  let sw = 0,
    a = 0,
    b = 0,
    c = 0,
    best = 1e9;
  for (let s = 0; s < 2; s++) {
    const key = keyOf(x, y, z, fr, s),
      h = Math.imul(key, 0x9e3779b1) >>> 20;
    hs[s] = h;
    if (tag[h] !== key) {
      tag[h] = key;
      cnt[h] = 0;
      continue;
    }
    const n = cnt[h] < 4 ? cnt[h] : 4;
    for (let k = 0, e = h * 24; k < n; k++, e += 6) {
      const dx = T[e] - x,
        dy = T[e + 1] - y,
        dz = T[e + 2] - z,
        dd = dx * dx + dy * dy + dz * dz;
      if (dd < best) best = dd;
      const wt = 1 / ((dd + 10) * (dd + 10));
      sw += wt;
      a += wt * T[e + 3];
      b += wt * T[e + 4];
      c += wt * T[e + 5];
    }
  }
  if (sw === 0) return 0;
  st[U0] = a / sw;
  st[U0 + 1] = b / sw;
  st[U0 + 2] = c / sw;
  return best < 30 ? 3 : best < 150 ? 2 : 1;
}
function keepStart(st, B) {
  const { T, cnt, hs } = B;
  for (let s = 0; s < 2; s++) {
    const h = hs[s],
      n = cnt[h],
      e = (h * 4 + (n & 3)) * 6;
    cnt[h] = n + 1;
    T[e] = st[X];
    T[e + 1] = st[Y];
    T[e + 2] = st[Z];
    T[e + 3] = st[U0];
    T[e + 4] = st[U0 + 1];
    T[e + 5] = st[U0 + 2];
  }
}
const buckets = (n, w) => ({
  T: new Float32Array(n * 4 * w),
  S: new Uint8Array(n * 4),
  tag: new Int32Array(n).fill(-1),
  cnt: new Int32Array(n),
  hs: new Int32Array(2),
});

function predict(st, W, w, gn) {
  const vx = st[VX],
    vy = st[VY],
    vz = st[VZ],
    ax = st[AX],
    ay = st[AY],
    az = st[AZ];
  const px = (st[X] - 512) / 256,
    py = (st[Y] - 768) / 256,
    pz = (st[Z] - 384) / 128,
    qx = (vx * vx) / 64,
    qy = (vy * Math.abs(vy)) / 64;
  for (let c = 0; c < 3; c++, w += NF) {
    st[P0 + c] =
      W[w] +
      W[w + 1] * vx +
      W[w + 2] * vy +
      W[w + 3] * vz +
      W[w + 4] * ax +
      W[w + 5] * ay +
      W[w + 6] * az +
      W[w + 7] * px +
      W[w + 8] * py +
      W[w + 9] * pz +
      W[w + 10] * qx +
      W[w + 11] * qy;
    st[B0 + c] = gn * st[N0 + c];
  }
}

function errors(C, st, S, sg, pos, o3, q, last, inv, E) {
  const first = q === 2 ? 1 : 0,
    y = st[Y],
    have = st[SW] > 0;
  const q1 = first ? 0 : lg(st[PS]),
    q4 = q > 3 ? lg(st[PS2]) : 0,
    q6 = have ? lg(st[NV] * 4) : 0,
    q7 = have ? 0 : 1,
    q10 = y < 300 ? 1 : 0,
    q11 = y > 900 ? 1 : 0;
  let cur = 0;
  for (let c = 0; c < 3; c++) {
    const b = st[B0 + c],
      p0 = st[P0 + c],
      p = p0 + b,
      rp = Math.floor(p + 0.5),
      fq = p - rp,
      o = (sg + c) * SF;
    const q2 = first ? 0 : lg(st[PR + c]),
      q5 = c ? lg(cur) : 0,
      q8 = lg(Math.abs(b));
    const sc =
      S[o] +
      S[o + 1] * q1 +
      S[o + 2] * q2 +
      S[o + 3] * first +
      S[o + 4] * q4 +
      S[o + 5] * q5 +
      S[o + 6] * q6 +
      S[o + 7] * q7 +
      S[o + 8] * q8 +
      S[o + 9] * last +
      S[o + 10] * q10 +
      S[o + 11] * q11;
    let kb = (sc * 6) | 0;
    kb = kb < 0 ? 0 : kb >= NK ? NK - 1 : kb;
    const base = pos[o3 - 3 + c] + rp;
    const r = C.int(
      C_RES + ((c * NK + kb) * 3 + (fq < -0.17 ? 0 : fq > 0.17 ? 2 : 1)) * 2 + last,
      E ? pos[o3 + c] - base : 0,
    );
    if (E && C.probe) C.probe(sg + c, [1, q1, q2, first, q4, q5, q6, q7, q8, last, q10, q11], r);
    const ar = Math.abs(r);
    cur += ar;
    st[PR + c] = ar;
    st[P0 + c] = (rp + r - p0) * inv;
    pos[o3 + c] = base + r;
  }
  st[PS2] = st[PS];
  st[PS] = cur;
}

export function codeTracks(C, M, D, i0, i1, k, id0, E = false) {
  const { b0, len, off, id, pos, f, mode, aer } = D,
    { W, gi, S, G, grid } = M;
  const B = buckets(1 << HB, 8),
    V = buckets(4096, 6),
    st = new Float64Array(32),
    end = f.length;
  let pid = id0 - 1,
    pb = 0,
    pgap = 0,
    pm0 = 0,
    pcell = 0,
    pa0 = 0,
    moved = 0;
  for (let i = i0; i < i1; i++) {
    const gap = C.int(C_ID + (pgap ? 1 : 0), E ? id[i] - pid - 1 : 0);
    pid += gap + 1;
    id[i] = pid;
    pgap = gap;
    const db = C.int(C_B0 + (gap ? 8 : 0) + moved, E ? b0[i] - pb : 0);
    pb += db;
    b0[i] = pb;
    off[i] = k;
    f[k] = pb;
    moved = db ? 7 : moved > 0 ? moved - 1 : 0;
    let o3 = k * 3;
    const pc = 32 - Math.clz32(Math.abs(pcell));
    const dc = C.int(
      C_CELL + (db ? 32 : 0) + (pcell < 0 ? 16 : 0) + (pc > 15 ? 15 : pc),
      E ? morton(grid.of, pos[o3], pos[o3 + 1], pos[o3 + 2]) - pm0 : 0,
    );
    pm0 += dc;
    pcell = dc;
    const fresh = dc === 0 ? 0 : dc > 0 && dc < 8 ? 1 : dc > -8 && dc < 64 ? 2 : 3;
    for (let c = 0; c < 3; c++) {
      const cc = unmorton(pm0 >> c),
        lo = grid.lo[cc];
      pos[o3 + c] = lo + C.sym(C_IN + (c * 4 + fresh) * 2 + grid.wide[cc], E ? pos[o3 + c] - lo : 0);
    }
    let x = pos[o3],
      y = pos[o3 + 1],
      z = pos[o3 + 2],
      g = cellOf(x, y);
    const ga = (G[g + 3] + 0.5) | 0;
    pa0 = C.sym(C_A0 + pa0 * 8 + (ga > 7 ? 7 : ga), aer[k]);
    aer[k] = pa0;
    st.fill(0, 0, U0);
    st[X] = x;
    st[Y] = y;
    st[Z] = z;
    let da = 0,
      pm = 0,
      pda = 1,
      q = 1,
      fr = pb;
    for (; ; q++, k++) {
      const a = k + 1;
      if (a >= end) throw new Error('tracks');
      o3 = a * 3;
      g = cellOf(x, y);
      let L = G[g],
        Mo = G[g + 1],
        En = G[g + 2],
        sw = 0;
      if (q > 1) {
        sw = near(st, B, fr);
        if (sw > 0) {
          L = 0.4 * L + 0.6 * st[NL];
          Mo = 0.4 * Mo + 0.6 * st[NM];
          En = 0.5 * En + 0.5 * st[NE];
        }
      }
      const prev = q === 1 ? 10 : (R6[da] > 4 ? 4 : R6[da]) * 2 + pm;
      let lc = (L * 2) | 0,
        mcl = (Mo * 4) | 0;
      if (lc > 7) lc = 7;
      if (mcl > 3) mcl = 3;
      const ec = En < 0.05 ? 0 : En < 0.3 ? 1 : En < 0.7 ? 2 : 3,
        ay = st[AY],
        gc = q < 3 || ay > -3 ? 0 : ay > -7 ? 1 : 2;
      let sym = 0,
        d = 0;
      if (E) {
        d = f[a] - fr;
        sym = (R6[d] * 2 + mode[k]) * 2 + (q === len[i] - 1 ? 1 : 0);
      }
      sym = C.sym(C_SEG + (((prev * 8 + lc) * 4 + mcl) * 3 + gc) * 4 + ec, sym);
      const last = sym & 1,
        md = (sym >> 1) & 1;
      let rung = sym >> 2;
      if (rung === 5) rung += C.sym(C_LONG + last, E ? RUNG[d] - 5 : 0);
      d = LADDER[rung] - (last && rung > 3 ? C.sym(C_CUT + rung, E ? LADDER[rung] - d : 0) : 0);
      f[a] = fr + d;
      mode[k] = md;
      const inv = INV[d];
      if (q === 1) {
        const vc = C_VEL + ((R6[d] * 4 + nearStart(st, V, fr)) * 2 + md) * 2;
        let big = 0;
        for (let c = 0; c < 3; c++) {
          const p = Math.floor(st[U0 + c] * d + 0.5),
            base = pos[o3 - 3 + c] + p,
            r = C.int(vc + c * 96 + big, E ? pos[o3 + c] - base : 0);
          pos[o3 + c] = base + r;
          st[U0 + c] = st[VX + c] = (p + r) * inv;
          big = r > 6 || r < -6 ? 1 : 0;
        }
        keepStart(st, V);
      } else {
        const m4 = md * 2 + pm,
          ik = 2 / (d * (da + d));
        predict(st, W, gi[group(m4, da, d, q, last, y)] * 3 * NF, sw > 0 ? ((GAIN * sw) / (sw + PRIOR)) * d : 0);
        errors(C, st, S, sgroup(m4, d, da), pos, o3, q, last, inv, E);
        keep(st, B, sym);
        for (let c = 0; c < 3; c++) {
          const m = pos[o3 + c] - pos[o3 - 3 + c];
          st[AX + c] = (m - st[VX + c] * d) * ik;
          st[VX + c] = m * inv;
        }
      }
      const av = aer[k];
      let ac = Math.floor((G[g + 3] - av) * 2 + 0.5) + 2;
      ac = ac < 0 ? 0 : ac > 6 ? 6 : ac;
      const ad =
        C.sym(C_AER + (((av * 3 + pda) * 3 + (d < 3 ? d - 1 : 2)) * 2 + last) * 7 + ac, E ? aer[a] - av + 7 : 0) - 7;
      aer[a] = av + ad;
      pda = ad < 0 ? 0 : ad === 0 ? 1 : 2;
      st[X] = x = pos[o3];
      st[Y] = y = pos[o3 + 1];
      st[Z] = z = pos[o3 + 2];
      fr += d;
      da = d;
      pm = md;
      if (last) break;
    }
    len[i] = q + 1;
    mode[k + 1] = 0;
    k += 2;
  }
  return D;
}

export function readModel(u8) {
  const buf = u8.byteOffset & 3 ? u8.slice().buffer : u8.buffer,
    base = u8.byteOffset & 3 ? 0 : u8.byteOffset,
    dv = new DataView(buf, base, u8.length);
  let o = 0;
  const take = (C, n) => {
    const a = new C(buf, base + o, n);
    o = (o + n * C.BYTES_PER_ELEMENT + 3) & ~3;
    return a;
  };
  const nu = dv.getUint32(0, true),
    nt = dv.getUint32(4, true),
    ext = dv.getFloat32(8, true);
  o = 12;
  const rows = (n, m) => {
    const sc = take(Float32Array, n),
      q = take(Int16Array, n * m),
      W = new Float64Array(n * m);
    for (let i = 0; i < n * m; i++) W[i] = q[i] * sc[(i / m) | 0];
    return W;
  };
  const gi = take(Uint16Array, NG),
    W = rows(nu * 3, NF),
    S = rows(SG, SF),
    g8 = take(Uint8Array, GW * GW * 4),
    map = take(Uint16Array, NCTX);
  const G = Float64Array.from(g8, (v, i) => v / GSCALE[i & 3]),
    freq = new Uint16Array(nt * NS);
  for (let t = 0; t < nt; t++)
    for (let n = u8[o++]; n >= 0; n--, o += 3) freq[t * NS + u8[o]] = u8[o + 1] | (u8[o + 2] << 8);
  return { gi, W, S, G, map, grid: mortonGrid(ext), tab: buildTables(freq, nt) };
}

export function decodeTracks(u8, model, rc, c) {
  const [, , ni, nk, id0] = rc[c];
  return codeTracks(new Ans(u8, model), model, allocTracks(ni, nk), 0, ni, 0, id0);
}
