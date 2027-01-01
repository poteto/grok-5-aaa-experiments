import { createBuffer } from '../../engine/gpu.js';
import { MAT } from '../geo.js';

const MAXV = 8_000_000;

function orientGrain(g, F) {
  const par = new Int32Array(g.nv).fill(-1);
  const find = (a) => {
    while (par[a] !== a) {
      par[a] = par[par[a]];
      a = par[a];
    }
    return a;
  };
  let any = false;
  for (let v = 0; v < g.nv; v++)
    if (g.b[v * 32 + 24] === MAT.WOOD) {
      par[v] = v;
      any = true;
    }
  if (!any) return;
  for (let t = 0; t < g.ni; t += 3) {
    const a = g.idx[t],
      b = g.idx[t + 1],
      c = g.idx[t + 2];
    if (par[a] < 0 || par[b] < 0 || par[c] < 0) continue;
    par[find(b)] = find(a);
    par[find(c)] = find(a);
  }
  const box = new Map();
  for (let v = 0; v < g.nv; v++)
    if (par[v] >= 0) {
      const r = find(v),
        u = F[v * 8 + 4],
        w = F[v * 8 + 5];
      let B = box.get(r);
      if (!B) box.set(r, (B = [u, w, u, w]));
      else {
        B[0] = Math.min(B[0], u);
        B[1] = Math.min(B[1], w);
        B[2] = Math.max(B[2], u);
        B[3] = Math.max(B[3], w);
      }
    }
  for (let v = 0; v < g.nv; v++)
    if (par[v] >= 0) {
      const B = box.get(find(v));
      if (B[2] - B[0] > B[3] - B[1]) {
        const o = v * 8 + 4,
          u = F[o];
        F[o] = F[o + 1];
        F[o + 1] = u;
      }
    }
}

export async function packScene(d, world, lamp) {
  const pages = [],
    clusters = [];
  const stats = { uniqueTris: 0, tris: 0, bytes: 0 };
  const usage = GPUBufferUsage.VERTEX | GPUBufferUsage.STORAGE,
    iusage = GPUBufferUsage.INDEX | GPUBufferUsage.STORAGE;
  const items = world.meshes.filter((m) => m.geo.ni > 0 && m.geo.nv > 0);
  let cur = null;
  for (const m of items) {
    const g = m.geo;
    if (!cur || cur.nv + g.nv > MAXV) {
      cur = { nv: 0, ni: 0, items: [] };
      pages.push(cur);
    }
    cur.items.push({ m, v0: cur.nv, i0: cur.ni });
    cur.nv += g.nv;
    cur.ni += g.ni;
  }
  const vox = [];
  const windows = new Map();
  let nInst = 1;
  for (const m of items) if (m.inst) nInst += m.inst.length / 16;
  const inst = new Float32Array(nInst * 16);
  inst.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -1, -1, 0, 0]);
  let ii = 1;
  const winAdd = (x, y, z) => {
    const k = Math.floor(x / 4) + ',' + Math.floor(y / 4) + ',' + Math.floor(z / 4);
    let w = windows.get(k);
    if (!w) windows.set(k, (w = [0, 0, 0, 0, 0, 0, 0]));
    return w;
  };
  const collectWin = (g, T, arr) => {
    for (const v of arr) {
      const o = v * 8,
        x = g.f[o],
        y = g.f[o + 1],
        z = g.f[o + 2],
        q = v * 32 + 12;
      let X = x,
        Y = y,
        Z = z,
        a = g.s[q] / 127,
        b = g.s[q + 1] / 127,
        c = g.s[q + 2] / 127;
      if (T) {
        X = T[0] * x + T[1] * y + T[2] * z + T[3];
        Y = T[4] * x + T[5] * y + T[6] * z + T[7];
        Z = T[8] * x + T[9] * y + T[10] * z + T[11];
        const A = T[0] * a + T[1] * b + T[2] * c,
          B = T[4] * a + T[5] * b + T[6] * c;
        c = T[8] * a + T[9] * b + T[10] * c;
        a = A;
        b = B;
      }
      const w = winAdd(X, Y, Z);
      w[0] += X;
      w[1] += Y;
      w[2] += Z;
      w[3]++;
      w[4] += a;
      w[5] += b;
      w[6] += c;
    }
  };
  for (const pg of pages) {
    const V = new Uint8Array(pg.nv * 32),
      I = new Uint32Array(pg.ni);
    for (const { m, v0, i0 } of pg.items) {
      const g = m.geo;
      V.set(g.b.subarray(0, g.nv * 32), v0 * 32);
      orientGrain(g, new Float32Array(V.buffer, v0 * 32, g.nv * 8));
      stats.uniqueTris += g.ni / 3;
      const wins = [];
      let thin = 0,
        swayMax = 0;
      const step = Math.max(1, (g.nv / 4000) | 0);
      let seen = 0;
      const wstep = Math.max(1, (g.nv / 400000) | 0);
      for (let v = 0; v < g.nv; v += wstep)
        if (g.b[v * 32 + 24] === MAT.WINDOW && !(m.inst && m.inst[15] !== 0)) wins.push(v);
      let sways = !!(m.inst && m.inst[14] > 0),
        weed = false;
      for (let v = 0; v < g.nv; v++) {
        if (g.s[v * 32 + 15] > 0) sways = true;
        if (g.b[v * 32 + 24] === MAT.WEED) weed = true;
      }
      for (let v = 0; v < g.nv; v += step) {
        const mt = g.b[v * 32 + 24];
        seen++;
        if (
          mt === MAT.GRASS ||
          mt === MAT.ROPE ||
          (mt === MAT.WEED && (sways || m.doubleSided)) ||
          mt === MAT.GLASS ||
          mt === MAT.LENS
        )
          thin++;
        swayMax = Math.max(swayMax, g.s[v * 32 + 15] / 127);
      }
      const isThin = thin > seen * 0.5;
      let agree = 0,
        oppose = 0;
      const ts = Math.max(1, Math.floor(g.ni / 3 / 3000)) * 3,
        F = g.f,
        X = g.idx;
      for (let t = 0; t < g.ni; t += ts) {
        const a = X[t] * 8,
          b = X[t + 1] * 8,
          c = X[t + 2] * 8,
          q = X[t] * 32 + 12;
        const ux = F[b] - F[a],
          uy = F[b + 1] - F[a + 1],
          uz = F[b + 2] - F[a + 2],
          vx = F[c] - F[a],
          vy = F[c + 1] - F[a + 1],
          vz = F[c + 2] - F[a + 2];
        const dt = (uy * vz - uz * vy) * g.s[q] + (uz * vx - ux * vz) * g.s[q + 1] + (ux * vy - uy * vx) * g.s[q + 2];
        if (dt > 0) agree++;
        else if (dt < 0) oppose++;
      }
      let mark = 0;
      if (isThin || m.doubleSided || Math.min(agree, oppose) > 0.03 * (agree + oppose)) mark = 128;
      else if (oppose > agree) mark = 64;
      if (m.inst)
        for (let k = 0; k < m.inst.length && mark !== 128; k += 16) {
          const T = m.inst;
          const det =
            T[k] * (T[k + 5] * T[k + 10] - T[k + 6] * T[k + 9]) -
            T[k + 1] * (T[k + 4] * T[k + 10] - T[k + 6] * T[k + 8]) +
            T[k + 2] * (T[k + 4] * T[k + 9] - T[k + 5] * T[k + 8]);
          if (det < 0) mark = 128;
        }
      if (weed && !sways && !m.doubleSided)
        for (let v = 0; v < g.nv; v++) if (g.b[v * 32 + 24] === MAT.WEED) V[(v0 + v) * 32 + 24] = 16;
      if (mark) for (let v = 0; v < g.nv; v++) V[(v0 + v) * 32 + 24] |= mark;
      const flags = {
        shadow: m.shadow !== false && !m.proxyOnly,
        lod: m.proxyOnly ? 1e-6 : m.lod || 0,
        page: pg,
        two: !!m.doubleSided || isThin,
      };
      const wv = wins.length > 600 ? wins.filter((_, k) => k % Math.ceil(wins.length / 600) === 0) : wins;
      if (!m.inst) {
        stats.tris += g.ni / 3;
        if (wv.length) collectWin(g, null, wv);
        const nt = g.ni / 3,
          f = g.f,
          src = g.idx;
        const C = nt > 200000 ? 24 : 48;
        const key = new Int32Array(nt),
          map = new Map();
        const cell = (t) => {
          const o = src[t * 3] * 8;
          return (
            (Math.floor((f[o] + 2000) / C) * 512 + Math.floor((f[o + 2] + 2000) / C)) * 256 +
            Math.max(0, Math.min(255, Math.floor((f[o + 1] + 200) / (C * 1.5))))
          );
        };
        let buckets = [];
        if (nt < 30000) {
          buckets = [{ n: nt, off: 0 }];
        } else
          for (let t = 0; t < nt; t++) {
            const k = cell(t);
            let b = map.get(k);
            if (b === undefined) {
              b = buckets.length;
              map.set(k, b);
              buckets.push({ n: 0, off: 0 });
            }
            key[t] = b;
            buckets[b].n++;
          }
        let off = i0;
        for (const b of buckets) {
          b.start = b.off = off;
          off += b.n * 3;
          b.lo = [1e9, 1e9, 1e9];
          b.hi = [-1e9, -1e9, -1e9];
        }
        for (let t = 0; t < nt; t++) {
          const b = buckets[key[t]],
            o = b.off;
          b.off += 3;
          for (let k = 0; k < 3; k++) {
            const v = src[t * 3 + k];
            I[o + k] = v + v0;
            const q = v * 8;
            for (let a = 0; a < 3; a++) {
              const x = f[q + a];
              if (x < b.lo[a]) b.lo[a] = x;
              if (x > b.hi[a]) b.hi[a] = x;
            }
          }
        }
        for (const b of buckets)
          clusters.push({
            ...flags,
            first: b.start,
            count: b.n * 3,
            base: 0,
            inst: 0,
            n: 1,
            lo: b.lo.map((x) => x - swayMax),
            hi: b.hi.map((x) => x + swayMax),
            spin: false,
          });
        if (!isThin) vox.push({ page: pg, first: i0, count: g.ni, base: 0, inst: 0, n: 1, size: 1e9 });
      } else {
        for (let k = 0; k < g.ni; k++) I[i0 + k] = g.idx[k] + v0;
        const [lo, hi] = g.bounds(),
          n = m.inst.length / 16,
          T = m.inst;
        const ext0 = [0, 1, 2].map((k) => hi[k] - lo[k]),
          ax = [0, 1, 2].sort((a, b) => ext0[b] - ext0[a]);
        const m00 = g.b[24];
        if ((m00 === MAT.GRANITE || m00 === MAT.DRESSED) && n > 3 && ext0[ax[0]] < 6 && ext0[ax[1]] > 0.15 && !sways) {
          const F2 = new Float32Array(V.buffer, v0 * 32, g.nv * 8),
            S2 = new Int8Array(V.buffer, v0 * 32, g.nv * 32);
          const sh = ax[2],
            area = [0, 0, 0],
            sideA = [0, 0];
          let tot = 0;
          for (let t = 0; t < g.ni; t += ts) {
            const a = X[t] * 8,
              b = X[t + 1] * 8,
              c = X[t + 2] * 8,
              q = X[t] * 32 + 12;
            const ux = F[b] - F[a],
              uy = F[b + 1] - F[a + 1],
              uz = F[b + 2] - F[a + 2],
              vx = F[c] - F[a],
              vy = F[c + 1] - F[a + 1],
              vz = F[c + 2] - F[a + 2];
            const cr = [(uy * vz - uz * vy) / 2, (uz * vx - ux * vz) / 2, (ux * vy - uy * vx) / 2];
            for (let k = 0; k < 3; k++) area[k] += Math.abs(cr[k]);
            sideA[g.s[q + sh] > 0 ? 1 : 0] += Math.abs(cr[sh]);
          }
          for (let k = 0; k < 3; k++) tot += area[k];
          const box = 2 * (ext0[0] * ext0[1] + ext0[1] * ext0[2] + ext0[0] * ext0[2]);
          if (tot > 0.5 * box && tot < 1.6 * box) {
            const shell = Math.min(sideA[0], sideA[1]) < 0.3 * Math.max(sideA[0], sideA[1]) || ext0[sh] < 0.25;
            const L3 = (v, k) =>
              shell && k === sh ? 0 : Math.max(-1, Math.min(1, (g.f[v * 8 + k] - (lo[k] + hi[k]) / 2) / (ext0[k] / 2)));
            for (let v = 0; v < g.nv; v++) {
              const mt = V[(v0 + v) * 32 + 24] & 31;
              if (mt !== 1 && mt !== 2) continue;
              F2[v * 8 + 4] = L3(v, 0);
              F2[v * 8 + 5] = L3(v, 1);
              S2[v * 32 + 15] = -Math.round((L3(v, 2) * 0.5 + 0.5) * 120) - 2;
              V[(v0 + v) * 32 + 24] |= 32;
            }
          }
        }
        stats.tris += (g.ni / 3) * n;
        const cx = (lo[0] + hi[0]) / 2,
          cy = (lo[1] + hi[1]) / 2,
          cz = (lo[2] + hi[2]) / 2;
        const ext = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
        let spin = false,
          maxSize = 0;
        const per = Math.max(8, Math.min(256, Math.floor(100000 / (g.ni / 3))));
        const groups = new Map();
        const W = new Float32Array(n * 6);
        for (let k = 0; k < n; k++) {
          const o = k * 16;
          const X = T[o] * cx + T[o + 1] * cy + T[o + 2] * cz + T[o + 3],
            Y = T[o + 4] * cx + T[o + 5] * cy + T[o + 6] * cz + T[o + 7],
            Z = T[o + 8] * cx + T[o + 9] * cy + T[o + 10] * cz + T[o + 11];
          const ex =
            (Math.abs(T[o]) * ext[0] + Math.abs(T[o + 1]) * ext[1] + Math.abs(T[o + 2]) * ext[2]) / 2 +
            0.5 * (swayMax + T[o + 14]);
          const ey = (Math.abs(T[o + 4]) * ext[0] + Math.abs(T[o + 5]) * ext[1] + Math.abs(T[o + 6]) * ext[2]) / 2;
          const ez =
            (Math.abs(T[o + 8]) * ext[0] + Math.abs(T[o + 9]) * ext[1] + Math.abs(T[o + 10]) * ext[2]) / 2 +
            0.5 * (swayMax + T[o + 14]);
          W[k * 6] = X - ex;
          W[k * 6 + 1] = Y - ey - 0.3;
          W[k * 6 + 2] = Z - ez;
          W[k * 6 + 3] = X + ex;
          W[k * 6 + 4] = Y + ey + 0.3;
          W[k * 6 + 5] = Z + ez;
          maxSize = Math.max(maxSize, 2 * Math.max(ex, ey, ez));
          if (T[o + 15] !== 0) spin = true;
          const C = n > per ? 24 : 1e6;
          const key = Math.floor(X / C) * 100000 + Math.floor(Y / C) * 400 + Math.floor(Z / C);
          let gr = groups.get(key);
          if (!gr) groups.set(key, (gr = []));
          gr.push(k);
          if (wv.length && k < 2000)
            collectWin(
              g,
              T.subarray(o, o + 12),
              wv.length > 8 ? wv.filter((_, j) => j % Math.ceil(wv.length / 8) === 0) : wv,
            );
        }
        const start = ii;
        for (const gr of groups.values())
          for (let s = 0; s < gr.length; s += 4096) {
            const part = gr.slice(s, s + 4096),
              L0 = [1e9, 1e9, 1e9],
              H0 = [-1e9, -1e9, -1e9],
              c0 = ii;
            for (const k of part) {
              inst.set(T.subarray(k * 16, k * 16 + 16), ii++ * 16);
              for (let a = 0; a < 3; a++) {
                L0[a] = Math.min(L0[a], W[k * 6 + a]);
                H0[a] = Math.max(H0[a], W[k * 6 + 3 + a]);
              }
            }
            if (spin)
              for (let a = 0; a < 3; a += 2) {
                const r =
                  Math.max(
                    Math.abs(L0[0] - lamp[0]),
                    Math.abs(H0[0] - lamp[0]),
                    Math.abs(L0[2] - lamp[2]),
                    Math.abs(H0[2] - lamp[2]),
                  ) * 1.5;
                L0[a] = lamp[a] - r;
                H0[a] = lamp[a] + r;
              }
            clusters.push({
              ...flags,
              first: i0,
              count: g.ni,
              base: 0,
              inst: c0,
              n: part.length,
              lo: L0,
              hi: H0,
              spin,
            });
          }
        if (!isThin && !spin) vox.push({ page: pg, first: i0, count: g.ni, base: 0, inst: start, n, size: maxSize });
      }
    }
    pg.V = V;
    pg.vb = createBuffer(d, V, usage, 'sfVerts');
    pg.ib = createBuffer(d, I, iusage, 'sfIdx');
    stats.bytes += V.byteLength + I.byteLength;
    await new Promise((r) => setTimeout(r, 0));
  }
  const ib = createBuffer(d, inst, usage, 'sfInst');
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  for (const c of clusters)
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], c.lo[a]);
      hi[a] = Math.max(hi[a], c.hi[a]);
    }
  const wins = [...windows.values()]
    .filter((w) => w[3] >= 3)
    .sort((a, b) => b[3] - a[3])
    .map((w) => {
      const l = Math.hypot(w[4], w[5], w[6]) || 1,
        n = [w[4] / l, w[5] / l, w[6] / l];
      return {
        pos: [w[0] / w[3] + n[0] * 0.6, w[1] / w[3] + n[1] * 0.6, w[2] / w[3] + n[2] * 0.6],
        c: [w[0] / w[3], w[1] / w[3], w[2] / w[3]],
        n,
        flat: l / w[3],
      };
    });
  return { pages, clusters, vox, instBuf: ib, lo, hi, wins, stats };
}

export function frustum(m, far = false) {
  const r = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const r0 = r(0),
    r1 = r(1),
    r2 = r(2),
    r3 = r(3);
  const add = (a, b, s) => a.map((x, i) => x + s * b[i]);
  const P = [add(r3, r0, 1), add(r3, r0, -1), add(r3, r1, 1), add(r3, r1, -1), add(r3, r2, -1)];
  if (far) P.push(r2);
  return P;
}
export function visible(P, lo, hi) {
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (
      p[0] * (p[0] > 0 ? hi[0] : lo[0]) + p[1] * (p[1] > 0 ? hi[1] : lo[1]) + p[2] * (p[2] > 0 ? hi[2] : lo[2]) + p[3] <
      0
    )
      return false;
  }
  return true;
}

export function drawList(pass, scene, P, cam, filter, lodK = 1) {
  let pg = null,
    drawn = 0,
    calls = 0,
    pend = null;
  const flush = () => {
    if (pend) {
      pass.drawIndexed(pend.count, 1, pend.first, 0, 0);
      calls++;
      pend = null;
    }
  };
  pass.setVertexBuffer(1, scene.instBuf);
  for (const c of scene.clusters) {
    if (filter && !filter(c)) continue;
    if (P && !visible(P, c.lo, c.hi)) continue;
    if (c.lod && cam) {
      const dx = Math.max(c.lo[0] - cam[0], 0, cam[0] - c.hi[0]),
        dy = Math.max(c.lo[1] - cam[1], 0, cam[1] - c.hi[1]),
        dz = Math.max(c.lo[2] - cam[2], 0, cam[2] - c.hi[2]);
      if (dx * dx + dy * dy + dz * dz > (c.lod * lodK) ** 2) continue;
    }
    if (c.page !== pg) {
      flush();
      pg = c.page;
      pass.setVertexBuffer(0, pg.vb);
      pass.setIndexBuffer(pg.ib, 'uint32');
    }
    drawn += (c.count / 3) * c.n;
    if (c.inst === 0) {
      if (pend && pend.first + pend.count === c.first) pend.count += c.count;
      else {
        flush();
        pend = { first: c.first, count: c.count };
      }
    } else {
      flush();
      pass.drawIndexed(c.count, c.n, c.first, c.base, c.inst);
      calls++;
    }
  }
  flush();
  return { drawn, calls };
}
