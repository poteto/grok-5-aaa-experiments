const H16 = new Float32Array(65536);
for (let h = 0; h < 65536; h++) {
  const e = (h >> 10) & 31,
    m = h & 1023,
    s = h & 32768 ? -1 : 1;
  H16[h] = s * (e === 0 ? (m / 1024) * 2 ** -14 : e === 31 ? 0 : (1 + m / 1024) * 2 ** (e - 15));
}
const C2F = new Float32Array(256);
for (let i = 0; i < 256; i++) C2F[i] = (i / 255) ** 2;
export { H16, C2F };

export function features(H, Q, nc, K) {
  const hf = new Float32Array(H.buffer, H.byteOffset, H.length);
  const F = new Float32Array(nc * 12),
    kind = new Uint8Array(nc);
  const km = Math.min(K - 1, Math.round((K - 1) * 0.7)),
    k1 = Math.min(K - 1, Math.round((K - 1) * 0.4));
  for (let s = 0; s < nc; s++) {
    const o = 12 * s,
      b = H[o + 7],
      f = 12 * s;
    const p = 4 * (b + km),
      p1 = 4 * (b + k1),
      p2 = 4 * (b + K - 1);
    F[f] = hf[o + 4] + 0.6 * H16[Q[p] & 65535];
    F[f + 1] = hf[o + 5] + 0.6 * H16[Q[p] >>> 16];
    F[f + 2] = hf[o + 6] + 0.6 * H16[Q[p + 1] & 65535];
    const n = H[o + 10];
    let nx = (n & 255) / 127.5 - 1,
      ny = ((n >>> 8) & 255) / 127.5 - 1,
      nz = ((n >>> 16) & 255) / 127.5 - 1;
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    F[f + 3] = nx / nl;
    F[f + 4] = ny / nl;
    F[f + 5] = nz / nl;
    let r = 0,
      g = 0,
      bl = 0,
      ao = 0;
    for (let k = 0; k < 3; k++) {
      const c = Q[(k === 0 ? p1 : k === 1 ? p : p2) + 2];
      r += C2F[c & 255];
      g += C2F[(c >>> 8) & 255];
      bl += C2F[(c >>> 16) & 255];
      ao += (c >>> 24) / 255;
    }
    r /= 3;
    g /= 3;
    bl /= 3;
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
    F[f + 6] = Math.log2(l + 0.01);
    F[f + 7] = (r - bl) / (r + g + bl + 0.01);
    F[f + 8] = (g - 0.5 * (r + bl)) / (r + g + bl + 0.01);
    F[f + 9] = Math.log2(Math.max(hf[o + 9], 0.002));
    F[f + 10] = ao / 3;
    F[f + 11] = (Q[p + 3] & 255) / 255;
    kind[s] = (H[o + 11] >>> 8) & 255;
  }
  return { F, kind };
}

export function group(G, clusters, nc, opts) {
  const { F, kind } = G;
  const lead = new Int32Array(nc).fill(-1);
  const slot = new Int32Array(nc).fill(-1);
  const list = new Int32Array(nc);
  let nl = 0;
  const per = [];
  const wL = opts.wL ?? 0.35,
    wC = opts.wC ?? 3,
    wN = opts.wN ?? 1.2,
    wLen = opts.wLen ?? 0.6,
    wA = opts.wA ?? 2;
  for (const c of clusters) {
    const st = c.start,
      n = c.count;
    let size = opts.size,
      rad = opts.radius;
    const k = c.ear ? opts.ear : c.face ? opts.face : c.head ? opts.head : 1;
    size = Math.max(1, Math.round(size * k));
    rad *= Math.max(0.4, Math.sqrt(k));
    const first = nl;
    const cell = rad,
      inv = 1 / cell;
    let x0 = 1e9,
      y0 = 1e9,
      z0 = 1e9,
      x1 = -1e9,
      y1 = -1e9,
      z1 = -1e9;
    for (let s = st; s < st + n; s++) {
      const f = 12 * s;
      x0 = Math.min(x0, F[f]);
      y0 = Math.min(y0, F[f + 1]);
      z0 = Math.min(z0, F[f + 2]);
      x1 = Math.max(x1, F[f]);
      y1 = Math.max(y1, F[f + 1]);
      z1 = Math.max(z1, F[f + 2]);
    }
    const nx = Math.min(64, (((x1 - x0) * inv) | 0) + 1),
      ny = Math.min(64, (((y1 - y0) * inv) | 0) + 1),
      nz = Math.min(64, (((z1 - z0) * inv) | 0) + 1);
    const head = new Int32Array(nx * ny * nz).fill(-1),
      next = new Int32Array(n),
      cnt = new Float32Array(n),
      W8 = opts.weight;
    const r2 = rad * rad;
    for (let j = 0; j < n; j++) {
      const s = st + j,
        f = 12 * s;
      const cx = Math.min(nx - 1, ((F[f] - x0) * inv) | 0),
        cy = Math.min(ny - 1, ((F[f + 1] - y0) * inv) | 0),
        cz = Math.min(nz - 1, ((F[f + 2] - z0) * inv) | 0);
      let best = -1,
        bd = opts.limit ?? 1.6;
      const solo = size <= 1 || (opts.keep && opts.keep(s, c));
      if (!solo)
        for (let a = Math.max(0, cx - 1); a <= Math.min(nx - 1, cx + 1); a++)
          for (let b = Math.max(0, cy - 1); b <= Math.min(ny - 1, cy + 1); b++)
            for (let d = Math.max(0, cz - 1); d <= Math.min(nz - 1, cz + 1); d++) {
              const ci = (a * ny + b) * nz + d;
              let pv = -1;
              for (let q = head[ci]; q >= 0; q = next[q]) {
                if (cnt[q] >= size) {
                  if (pv < 0) head[ci] = next[q];
                  else next[pv] = next[q];
                  continue;
                }
                pv = q;
                if (W8 && cnt[q] + W8[s] * 0.5 > size) continue;
                const t = st + q,
                  g = 12 * t;
                if (kind[t] !== kind[s]) continue;
                const dx = F[f] - F[g],
                  dy = F[f + 1] - F[g + 1],
                  dz = F[f + 2] - F[g + 2],
                  dd = dx * dx + dy * dy + dz * dz;
                if (dd > r2) continue;
                const dn = 1 - (F[f + 3] * F[g + 3] + F[f + 4] * F[g + 4] + F[f + 5] * F[g + 5]);
                const dl = (F[f + 6] - F[g + 6]) * wL,
                  dc = (F[f + 7] - F[g + 7]) * wC,
                  de = (F[f + 8] - F[g + 8]) * wC,
                  dg = (F[f + 9] - F[g + 9]) * wLen,
                  da = (F[f + 10] - F[g + 10]) * wA;
                const e = dd / r2 + dn * wN * 2 + dl * dl + dc * dc + de * de + dg * dg + da * da;
                if (e < bd) {
                  bd = e;
                  best = q;
                }
              }
            }
      if (best >= 0) {
        cnt[best] += W8 ? W8[s] : 1;
        lead[s] = st + best;
        slot[s] = slot[st + best];
        continue;
      }
      lead[s] = s;
      slot[s] = nl;
      list[nl++] = s;
      cnt[j] = W8 ? W8[s] : 1;
      if (!solo) {
        const ci = (cx * ny + cy) * nz + cz;
        next[j] = head[ci];
        head[ci] = j;
      }
    }
    per.push({ start: st, count: n, first, n: nl - first, c });
  }
  return { lead, slot, list: list.slice(0, nl), per, n: nl };
}

export function levels(G, clusters, nc, sizes, opts) {
  const out = [];
  let prev = null;
  for (let k = 0; k < sizes.length; k++) {
    const size = sizes[k],
      radius = opts.radius * Math.sqrt(size / 12);
    let R;
    if (!prev) R = group(G, clusters, nc, { ...opts, size, radius });
    else {
      const sub = [],
        idx = [];
      for (const p of prev.per) {
        sub.push({ ...p.c, start: idx.length, count: p.n });
        for (let q = 0; q < p.n; q++) idx.push(prev.list[p.first + q]);
      }
      const F2 = new Float32Array(idx.length * 12),
        K2 = new Uint8Array(idx.length),
        w = new Float32Array(idx.length);
      const cnt = new Float32Array(nc);
      for (let s = 0; s < nc; s++) if (prev.lead[s] >= 0) cnt[prev.lead[s]]++;
      idx.forEach((s, q) => {
        F2.set(G.F.subarray(12 * s, 12 * s + 12), 12 * q);
        K2[q] = G.kind[s];
        w[q] = cnt[s];
      });
      const R2 = group({ F: F2, kind: K2 }, sub, idx.length, { ...opts, size, radius, weight: w });
      const lead = new Int32Array(nc).fill(-1),
        slot = new Int32Array(nc).fill(-1),
        list = new Int32Array(R2.n);
      for (let q = 0; q < R2.n; q++) list[q] = idx[R2.list[q]];
      for (let s = 0; s < nc; s++) {
        const l = prev.lead[s];
        if (l < 0) continue;
        const q = prev.slot[l];
        lead[s] = idx[R2.lead[q]];
        slot[s] = R2.slot[q];
      }
      R = {
        lead,
        slot,
        list,
        n: R2.n,
        per: R2.per.map((p, c) => ({
          start: prev.per[c].start,
          count: prev.per[c].count,
          first: p.first,
          n: p.n,
          c: prev.per[c].c,
        })),
      };
    }
    out.push(R);
    prev = R;
  }
  return out;
}

export function groupAll({ H, Q, nc, K, clusters, sizes, opts }) {
  const lv = levels(features(new Uint32Array(H), new Uint32Array(Q), nc, K), clusters, nc, sizes, opts);
  for (const q of lv) for (const p of q.per) p.c = p.c.k;
  return lv;
}
if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope)
  self.onmessage = ({ data }) => {
    try {
      const lv = groupAll(data);
      self.postMessage(
        lv,
        lv.flatMap((q) => [q.lead.buffer, q.slot.buffer, q.list.buffer]),
      );
    } catch (e) {
      self.postMessage({ err: String(e?.message || e) });
    }
  };
