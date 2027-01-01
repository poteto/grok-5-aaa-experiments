import { decodePack } from '../kitchen/fire/soft/store.js';

const NONE = { n: [8, 8, 8], ch: 2, step: 1, q: [1, 1], frames: 1, idx: [[0, 0]] };

function decode(M, buf, F, S, V) {
  const st = decodePack(buf, F, S, V);
  buf = null;
  return { F: st.F, S: st.S, got: st.got };
}
function grid(n, step, counts) {
  const bn = n.map((v) => v / 8),
    NB = bn[0] * bn[1] * bn[2],
    base = new Int32Array(counts.length + 1);
  for (let f = 0; f < counts.length; f++) base[f + 1] = base[f] + counts[f];
  return { bn, NB, base, bytes: Math.max(16, base[counts.length] * 1024), ch: 2, n, step, frames: counts.length };
}
const whole = (F, S, V, seg) => {
  const ready = Promise.resolve(true);
  return {
    F,
    S,
    V,
    got: [{ i: 0, ...seg }],
    ready,
    first: ready,
    readyAt: () => ready,
    want() {},
    has: () => true,
    subscribe(fn) {
      fn({ i: 0, ...seg });
      return () => {};
    },
  };
};

function cell(dense, r0, r1, r2, r3, a, w, c) {
  const d0 = dense[r0],
    d1 = dense[r0 + 2],
    d2 = dense[r1],
    d3 = dense[r1 + 2],
    d4 = dense[r2],
    d5 = dense[r2 + 2],
    d6 = dense[r3],
    d7 = dense[r3 + 2];
  if ((d0 | d1 | d2 | d3 | d4 | d5 | d6 | d7) === 0) return 0;
  const p0 = d0 + (d1 - d0) * a,
    p1 = d2 + (d3 - d2) * a,
    p2 = d4 + (d5 - d4) * a,
    p3 = d6 + (d7 - d6) * a;
  const l0 = p0 + (p1 - p0) * w;
  return (l0 + (p2 + (p3 - p2) * w - l0) * c + 0.5) | 0;
}

function halved(M, F, D) {
  const n = M.n.map((v) => v / 2),
    bn = n.map((v) => v / 8),
    NB = bn[0] * bn[1] * bn[2],
    kn = F.n,
    kb = F.bn;
  const sx = 1,
    sy = kn[0],
    sz = kn[0] * kn[1],
    dense = new Uint8Array(sz * kn[2] * 2),
    occ = new Uint8Array(NB);
  const ax = [0, 1, 2].map((k) => {
    const I = new Int32Array(n[k]),
      W = new Float32Array(n[k]);
    for (let i = 0; i < n[k]; i++) {
      const g = Math.min(kn[k] - 1.001, Math.max(0, ((i + 0.5) / n[k]) * kn[k] - 0.5));
      I[i] = Math.floor(g);
      W[i] = g - I[i];
    }
    return [I, W];
  });
  const [xi, xw] = ax[0],
    [yi, yw] = ax[1],
    [zi, zw] = ax[2];
  const table = new Int32Array(F.frames * NB).fill(-1),
    counts = new Array(F.frames).fill(0);
  let data = new Uint8Array(1024 * 1024);
  let total = 0;
  const X2 = new Int32Array(n[0]);
  for (let i = 0; i < n[0]; i++) X2[i] = xi[i] * 2;
  const each = (f, fn) => {
    for (let b = 0; b < F.NB; b++) {
      const id = D.table[f * F.NB + b];
      if (id >= 0)
        fn((b % kb[0]) * 8, (((b / kb[0]) | 0) % kb[1]) * 8, ((b / (kb[0] * kb[1])) | 0) * 8, (id - D.b0) * 1024);
    }
  };
  for (let f = 0; f < F.frames; f++) {
    if (F.base[f + 1] === F.base[f]) continue;
    occ.fill(0);
    each(f, (x0, y0, z0, o) => {
      for (let z = 0, i = o; z < 8; z++)
        for (let y = 0; y < 8; y++) {
          const r = (x0 * sx + (y0 + y) * sy + (z0 + z) * sz) * 2;
          for (let k = 0; k < 16; k++) dense[r + k] = D.data[i++];
        }
      const c = [x0, y0, z0],
        a = c.map((v, k) => Math.max(0, Math.floor(((v - 1) / kn[k]) * bn[k]))),
        e = c.map((v, k) => Math.min(bn[k] - 1, Math.floor(((v + 9) / kn[k]) * bn[k])));
      for (let z = a[2]; z <= e[2]; z++)
        for (let y = a[1]; y <= e[1]; y++) for (let x = a[0]; x <= e[0]; x++) occ[x + bn[0] * (y + bn[1] * z)] = 1;
    });
    const Y2 = sy * 2,
      Z2 = sz * 2;
    for (let b = 0; b < NB; b++) {
      if (!occ[b]) continue;
      const bx = (b % bn[0]) * 8,
        by = (((b / bn[0]) | 0) % bn[1]) * 8,
        bz = ((b / (bn[0] * bn[1])) | 0) * 8;
      let mx = 0;
      if ((total + 1) * 1024 > data.length) {
        const more = new Uint8Array(data.length * 2);
        more.set(data);
        data = more;
      }
      for (let z = 0, o = total * 1024; z < 8; z++) {
        const c = zw[bz + z],
          rz = zi[bz + z] * Z2;
        for (let y = 0; y < 8; y++) {
          const w = yw[by + y],
            r0 = rz + yi[by + y] * Y2,
            r1 = r0 + Y2,
            r2 = r0 + Z2,
            r3 = r2 + Y2;
          for (let x = bx; x < bx + 8; x++, o += 2) {
            const a = xw[x],
              r = X2[x];
            const v = cell(dense, r0 + r, r1 + r, r2 + r, r3 + r, a, w, c);
            data[o] = v;
            if (v > mx) mx = v;
            data[o + 1] = cell(dense, r0 + r + 1, r1 + r + 1, r2 + r + 1, r3 + r + 1, a, w, c);
          }
        }
      }
      if (mx > 4) {
        table[f * NB + b] = total++;
        counts[f]++;
      }
    }
    each(f, (x0, y0, z0) => {
      for (let z = 0; z < 8; z++)
        for (let y = 0; y < 8; y++) {
          const r = (x0 + (y0 + y) * sy + (z0 + z) * sz) * 2;
          for (let k = 0; k < 16; k++) dense[r + k] = 0;
        }
    });
  }
  data = data.slice(0, total * 1024);
  return { F: grid(n, 1, counts), D: { f0: 0, f1: F.frames, b0: 0, table, data }, counts };
}

export async function expand(M, load) {
  const C = M.bake.pack,
    buf = await load(C.file);
  const st = decode(M, buf, C.flame, C.smoke, C.vel),
    g = st.got[0];
  M.grids = { flame: C.flame, smoke: C.smoke };
  M.vgrid = C.vel;
  let S = st.S,
    V = C.vel,
    SD = g.S,
    VD = g.V,
    loop = null;
  if (C.loop && C.loop.idx.length) {
    const Lp = C.loop,
      own = Lp.idx.length;
    const ls = decode(M, buf, NONE, { ...C.smoke, frames: own, idx: Lp.idx }, { ...C.vel, frames: own, idx: Lp.vidx }),
      LD = ls.got[0].S,
      NB = S.NB;
    const counts = [...C.smoke.idx, ...Lp.idx].map((e) => e[1]),
      S2 = grid(S.n, S.step, counts),
      shift = S.base[S.frames];
    const table = new Int32Array(S2.frames * NB),
      data = new Uint8Array(SD.data.length + LD.data.length);
    table.set(SD.table);
    for (let i = 0; i < LD.table.length; i++) table[SD.table.length + i] = LD.table[i] < 0 ? -1 : LD.table[i] + shift;
    data.set(SD.data);
    data.set(LD.data, SD.data.length);
    const VQ = V.n[0] * V.n[1] * V.n[2] * 4,
      vdata = new Int8Array(VD.data.length + own * VQ);
    vdata.set(VD.data);
    vdata.set(ls.got[0].V.data, VD.data.length);
    loop = {
      n: Lp.frames,
      dt: Lp.step / M.fps,
      frames: S.frames,
      vframes: V.frames,
      s: Lp.map.map((m) => (m >= 0 ? m : S.frames - 1 - m)),
      v: Lp.map.map((m) => (m >= 0 ? Math.min(V.frames - 1, Math.round((m * S.step) / V.step)) : V.frames - 1 - m)),
    };
    S = S2;
    SD = { f0: 0, f1: S2.frames, b0: 0, table, data };
    V = { ...C.vel, frames: C.vel.frames + own };
    VD = { v0: 0, v1: V.frames, data: vdata };
  }
  const out = whole(st.F, S, V, { F: g.F, S: SD, V: VD });
  out.loop = loop;
  out.guide = () => {
    const h = halved(M, st.F, g.F),
      half = whole(h.F, st.S, C.vel, { F: h.D, S: g.S, V: g.V });
    half.idx = h.counts.map((c) => [0, c]);
    return half;
  };
  return out;
}
