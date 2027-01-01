export function makeView(m, height, pixelError = 1, { far = false, cull = true, eye = null, margin = 0.004 } = {}) {
  const row = (i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];
  const r0 = row(0),
    r1 = row(1),
    r2 = row(2),
    r3 = row(3);
  const mix = (s, b, e = 1 + margin) => [
    r3[0] * e + s * b[0],
    r3[1] * e + s * b[1],
    r3[2] * e + s * b[2],
    r3[3] * e + s * b[3],
  ];
  const f = Math.hypot(r1[0], r1[1], r1[2]),
    w = Math.hypot(r3[0], r3[1], r3[2]),
    ortho = w < 1e-6,
    iw = ortho ? 1 : 1 / w;
  const planes = cull ? [mix(1, r0), mix(-1, r0), mix(1, r1), mix(-1, r1), mix(-1, r2, 1)] : [];
  if (cull && far) planes.push(r2);
  const focal = f * iw * height * 0.5;
  return {
    planes: new Float64Array(planes.flat()),
    np: planes.length,
    ortho,
    ax: r3[0] * iw,
    ay: r3[1] * iw,
    az: r3[2] * iw,
    aw: r3[3] * iw,
    k: pixelError / focal,
    focal,
    eye,
  };
}

export function compilePlan(plan, { stride = 16, identity } = {}) {
  const ident = new Float32Array(stride);
  ident.set(identity || [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -1, -1, 0, 0].slice(0, stride));
  const all = plan.items;
  let size = 0,
    nInst = 1,
    at = 0;
  for (const it of all) {
    for (const l of it.levels) if (l.shared === undefined) size += l.idx.length;
    if (it.mesh.inst) nInst += it.mesh.inst.length / stride;
  }
  const index = new Uint32Array(size),
    placed = new Map();
  for (let l = 0, more = true; more; l++) {
    more = false;
    for (const it of all) {
      const q = it.levels[l];
      if (!q) continue;
      more = true;
      if (q.shared === undefined) {
        placed.set(q, at);
        index.set(q.idx, at);
        at += q.idx.length;
      }
    }
  }
  const src = new Float32Array(nInst * stride),
    box = new Float32Array(nInst * 8);
  src.set(ident);
  let q = 1;
  const groups = [];
  for (const it of all) {
    const M = it.mesh,
      L = it.levels,
      nL = L.length,
      cnt = M.inst ? M.inst.length / stride : 1;
    const g = {
      mesh: M,
      nL,
      cnt,
      start: q,
      single: cnt === 1,
      maxDist: M.maxDist || 0,
      shadow: M.shadow !== false,
      group: M.group || 0,
      vb: M.vb || 0,
      bias: M.bias || 1,
      sbias: M.shadowBias || 1,
      tag: M.tag,
      slot: 0,
      box: null,
      lv: L.map((l) => {
        if (l.shared !== undefined) return { err: l.error, first: l.shared, count: l.idx.length, fmt: 1 };
        return { err: l.error, first: placed.get(l), count: l.idx.length, fmt: 0 };
      }),
    };
    g.err = Float32Array.from(L, (l) => l.error);
    const c = [0, 1, 2].map((a) => (it.lo[a] + it.hi[a]) / 2),
      e = [0, 1, 2].map((a) => (it.hi[a] - it.lo[a]) / 2);
    for (let i = 0; i < cnt; i++) {
      const T = M.inst ? M.inst.subarray(i * stride, i * stride + stride) : ident,
        bb = new Float32Array(8),
        extra = (M.pad || 0) + (M.inst && M.instPad ? M.instPad(T) : 0);
      for (let a = 0; a < 3; a++) {
        const r = a * 4,
          cc = T[r] * c[0] + T[r + 1] * c[1] + T[r + 2] * c[2] + T[r + 3],
          ee = Math.abs(T[r]) * e[0] + Math.abs(T[r + 1]) * e[1] + Math.abs(T[r + 2]) * e[2] + extra;
        bb[a] = cc - ee;
        bb[a + 3] = cc + ee;
      }
      if (M.bounds) M.bounds(bb);
      bb[6] = Math.max(Math.hypot(T[0], T[4], T[8]), Math.hypot(T[1], T[5], T[9]), Math.hypot(T[2], T[6], T[10]), 1e-6);
      if (g.single) g.box = bb;
      if (M.inst) {
        src.set(T, q * stride);
        box.set(bb, q * 8);
        g.from = q++;
      }
    }
    if (!g.single) g.cells = makeCells(src, box, g.start, cnt, stride);
    groups.push(g);
  }
  return { index, src: src.subarray(0, q * stride), box, n: q, groups, stride };
}

const spread = (x) => {
  x &= 1023;
  x = (x | (x << 16)) & 0x030000ff;
  x = (x | (x << 8)) & 0x0300f00f;
  x = (x | (x << 4)) & 0x030c30c3;
  return (x | (x << 2)) & 0x09249249;
};
function makeCells(src, box, s0, n, S) {
  const lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = s0; i < s0 + n; i++)
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], box[i * 8 + a]);
      hi[a] = Math.max(hi[a], box[i * 8 + 3 + a]);
    }
  const k = 1023 / Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-6),
    code = new Float64Array(n),
    ord = Array.from({ length: n }, (_, i) => i);
  for (let i = 0; i < n; i++) {
    const o = (s0 + i) * 8,
      c = [0, 1, 2].map((a) => spread((((box[o + a] + box[o + 3 + a]) / 2 - lo[a]) * k) | 0));
    code[i] = c[0] | (c[1] << 1) | (c[2] << 2);
  }
  ord.sort((a, b) => code[a] - code[b] || a - b);
  const ts = src.slice(s0 * S, (s0 + n) * S),
    tb = box.slice(s0 * 8, (s0 + n) * 8);
  ord.forEach((j, i) => {
    src.set(ts.subarray(j * S, j * S + S), (s0 + i) * S);
    box.set(tb.subarray(j * 8, j * 8 + 8), (s0 + i) * 8);
  });
  const R = 24,
    nc = Math.ceil(n / R),
    C = new Float32Array(nc * 10);
  for (let c = 0; c < nc; c++) {
    const a0 = s0 + c * R,
      a1 = Math.min(s0 + n, a0 + R),
      o = c * 10;
    C.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity, 0, Infinity, a0, a1], o);
    for (let i = a0; i < a1; i++) {
      const b = i * 8;
      for (let a = 0; a < 3; a++) {
        C[o + a] = Math.min(C[o + a], box[b + a]);
        C[o + 3 + a] = Math.max(C[o + 3 + a], box[b + 3 + a]);
      }
      C[o + 6] = Math.max(C[o + 6], box[b + 6]);
      C[o + 7] = Math.min(C[o + 7], box[b + 6]);
    }
  }
  return C;
}

export class Selector {
  constructor(C) {
    this.C = C;
    this.lv = new Uint8Array(C.n);
    this.out = new Float32Array(C.src.length);
    this.draws = [];
    this.cnt = new Int32Array(254);
    this.at = new Int32Array(254);
    this.tris = this.used = this.nd = 0;
    const S = C.stride;
    this.fixedN = 1;
    this.out.set(C.src.subarray(0, S));
    for (const g of C.groups) {
      if (!g.single || !g.mesh.inst) continue;
      this.out.set(C.src.subarray(g.from * S, g.from * S + S), this.fixedN * S);
      g.slot = this.fixedN++;
    }
    this.perm = this.out.slice(0, this.fixedN * S);
  }
  run(view, mode = {}) {
    const { box: B, stride: S, src } = this.C,
      out = this.out,
      pl = view.planes,
      np = view.np * 4,
      { ax, ay, az, aw, ortho, eye } = view;
    const sh = !!mode.shadow,
      vk = view.k * (mode.scale ?? 1),
      ds = mode.distScale ?? 1,
      draws = this.draws,
      minZ = view.minZ ?? 0.05;
    let nd = 0,
      cur = this.fixedN,
      tris = 0;
    const off = (this.off ||= new Int8Array(64)),
      inn = (this.inn ||= new Int8Array(64));
    const emit = (g, l, n, first) => {
      const L = g.lv[l],
        d = (draws[nd] ||= { g: null, L: null, n: 0, first: 0 });
      d.g = g;
      d.L = L;
      d.n = n;
      d.first = first;
      nd++;
      tris += (L.count / 3) * n;
    };
    const zx = ax > 0 ? 0 : 3,
      zy = ay > 0 ? 1 : 4,
      zz = az > 0 ? 2 : 5;
    for (let p = 0; p < np; p += 4) {
      off[p] = pl[p] > 0 ? 3 : 0;
      off[p + 1] = pl[p + 1] > 0 ? 4 : 1;
      off[p + 2] = pl[p + 2] > 0 ? 5 : 2;
      inn[p] = 3 - off[p];
      inn[p + 1] = 5 - off[p + 1];
      inn[p + 2] = 7 - off[p + 2];
    }
    const lim = (b, o, k) => {
      if (ortho) return k / b[o + 6];
      const z = b[o + zx] * ax + b[o + zy] * ay + b[o + zz] * az + aw;
      return (k * (z > minZ ? z : minZ)) / b[o + 6];
    };
    const vis = (b, o, md2) => {
      for (let p = 0; p < np; p += 4)
        if (pl[p] * b[o + off[p]] + pl[p + 1] * b[o + off[p + 1]] + pl[p + 2] * b[o + off[p + 2]] + pl[p + 3] < 0)
          return false;
      if (md2) {
        const dx = Math.max(b[o] - eye[0], 0, eye[0] - b[o + 3]),
          dy = Math.max(b[o + 1] - eye[1], 0, eye[1] - b[o + 4]),
          dz = Math.max(b[o + 2] - eye[2], 0, eye[2] - b[o + 5]);
        return dx * dx + dy * dy + dz * dz <= md2;
      }
      return true;
    };
    const pick = (g, e) => {
      let l = 0;
      while (l + 1 < g.nL && g.err[l + 1] <= e) l++;
      return l;
    };
    const one = (g, k, md2) => {
      if (!vis(g.box, 0, md2)) return;
      const e = k > 0 ? lim(g.box, 0, k) : 0;
      emit(g, k > 0 ? pick(g, e) : 0, 1, g.slot);
    };
    const cnt = this.cnt,
      at = this.at,
      lv = this.lv;
    for (const g of this.C.groups) {
      if ((sh && !g.shadow) || (mode.filter && !mode.filter(g))) continue;
      const k = vk * (sh ? g.sbias : g.bias),
        md2 = g.maxDist && eye ? (g.maxDist * ds) ** 2 : 0;
      if (g.single) {
        one(g, k, md2);
        continue;
      }
      const end = g.start + g.cnt,
        cells = g.cells,
        live = k > 0 && g.nL > 1;
      cnt.fill(0, 0, g.nL);
      for (let c = 0; c < cells.length; c += 10) {
        const i0 = cells[c + 8],
          i1 = cells[c + 9];
        if (!vis(cells, c, md2)) {
          lv.fill(255, i0, i1);
          continue;
        }
        let inside = !md2;
        for (let p = 0; inside && p < np; p += 4)
          inside =
            pl[p] * cells[c + inn[p]] +
              pl[p + 1] * cells[c + inn[p + 1]] +
              pl[p + 2] * cells[c + inn[p + 2]] +
              pl[p + 3] >=
            0;
        if (inside) {
          let l = 0,
            same = true;
          if (live) {
            const e0 = lim(cells, c, k);
            l = pick(g, e0);
            if (l + 1 < g.nL) {
              const z = ortho
                ? 1
                : Math.max(
                    minZ,
                    cells[c + 3 - (ax > 0 ? 0 : 3)] * ax +
                      cells[c + (ay > 0 ? 4 : 1)] * ay +
                      cells[c + (az > 0 ? 5 : 2)] * az +
                      aw,
                  );
              same = g.err[l + 1] > (k * z) / cells[c + 7];
            }
          }
          if (same) {
            lv.fill(l, i0, i1);
            cnt[l] += i1 - i0;
            continue;
          }
        }
        for (let i = i0; i < i1; i++) {
          if (!inside && !vis(B, i * 8, md2)) {
            lv[i] = 255;
            continue;
          }
          const l = live ? pick(g, lim(B, i * 8, k)) : 0;
          lv[i] = l;
          cnt[l]++;
        }
      }
      const c0 = cur;
      for (let l = 0; l < g.nL; l++) {
        at[l] = cur;
        if (cnt[l]) {
          emit(g, l, cnt[l], cur);
          cur += cnt[l];
        }
      }
      if (cur > c0)
        for (let i = g.start; i < end;) {
          const l = lv[i];
          let j = i + 1;
          while (j < end && lv[j] === l) j++;
          if (l !== 255) {
            out.set(src.subarray(i * S, j * S), at[l] * S);
            at[l] += j - i;
          }
          i = j;
        }
    }
    this.nd = nd;
    this.tris = tris;
    this.used = cur;
    return this;
  }
}
