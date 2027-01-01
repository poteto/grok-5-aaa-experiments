const CHUNK_MIN_TRIS = 6000;

const SP = new Uint32Array(1024);
for (let i = 0; i < 1024; i++) {
  let v = i;
  v = (v | (v << 16)) & 0x030000ff;
  v = (v | (v << 8)) & 0x0300f00f;
  v = (v | (v << 4)) & 0x030c30c3;
  SP[i] = (v | (v << 2)) & 0x09249249;
}

function worldBox(m, o, c, e, out, k, pad) {
  for (let r = 0; r < 3; r++) {
    const a = m[o + r * 4],
      b = m[o + r * 4 + 1],
      d = m[o + r * 4 + 2];
    out[k + r] = a * c[0] + b * c[1] + d * c[2] + m[o + r * 4 + 3];
    out[k + 3 + r] = Math.abs(a) * e[0] + Math.abs(b) * e[1] + Math.abs(d) * e[2] + pad;
  }
}

export function boxVisible(P, B, k) {
  const x = B[k],
    y = B[k + 1],
    z = B[k + 2],
    ex = B[k + 3],
    ey = B[k + 4],
    ez = B[k + 5];
  for (let i = 0; i < P.length; i += 4) {
    const a = P[i],
      b = P[i + 1],
      c = P[i + 2];
    if (a * x + b * y + c * z + P[i + 3] < -(Math.abs(a) * ex + Math.abs(b) * ey + Math.abs(c) * ez)) return false;
  }
  return true;
}

export function flatPlanes(planes) {
  const P = new Float32Array(planes.length * 4);
  planes.forEach((p, i) => P.set(p, i * 4));
  return P;
}

export function chunkMesh(g, b) {
  const I = g.index,
    V = g.position,
    nt = I.length / 3;
  if (nt < CHUNK_MIN_TRIS || !b.min) return null;
  const ext = Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
  if (ext < 6) return null;
  const keys = new Uint32Array(nt),
    order = new Uint32Array(nt),
    s = 1023 / ext,
    bx = b.min[0],
    by = b.min[1],
    bz = b.min[2];
  for (let t = 0; t < nt; t++) {
    const i = I[t * 3] * 3;
    keys[t] =
      (SP[((V[i] - bx) * s) & 1023] |
        (SP[((V[i + 1] - by) * s) & 1023] << 1) |
        (SP[((V[i + 2] - bz) * s) & 1023] << 2)) >>>
      0;
  }
  const c0 = new Uint32Array(1024),
    c1 = new Uint32Array(1024),
    c2 = new Uint32Array(1024);
  for (let t = 0; t < nt; t++) {
    const k = keys[t];
    c0[k & 1023]++;
    c1[(k >>> 10) & 1023]++;
    c2[(k >>> 20) & 1023]++;
  }
  for (const cnt of [c0, c1, c2])
    for (let k = 0, a = 0; k < 1024; k++) {
      const c = cnt[k];
      cnt[k] = a;
      a += c;
    }
  const from = new Uint32Array(nt);
  for (let t = 0; t < nt; t++) from[c0[keys[t] & 1023]++] = t;
  for (let t = 0; t < nt; t++) {
    const q = from[t];
    order[c1[(keys[q] >>> 10) & 1023]++] = q;
  }
  for (let t = 0; t < nt; t++) {
    const q = order[t];
    from[c2[(keys[q] >>> 20) & 1023]++] = q;
  }
  const ord = from;
  const per = Math.max(1500, Math.ceil(nt / 48));
  const nc = Math.ceil(nt / per);
  const index = new Uint32Array(I.length),
    local = new Float32Array(nc * 6),
    ranges = new Uint32Array(nc * 2);
  for (let c = 0; c < nc; c++) {
    const t0 = c * per,
      t1 = Math.min(nt, t0 + per);
    let x0 = Infinity,
      y0 = Infinity,
      z0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity,
      z1 = -Infinity;
    for (let t = t0; t < t1; t++)
      for (let j = 0, s3 = ord[t] * 3, d3 = t * 3; j < 3; j++) {
        const v = I[s3 + j],
          q = v * 3;
        index[d3 + j] = v;
        const x = V[q],
          y = V[q + 1],
          z = V[q + 2];
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
    local.set([(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2], c * 6);
    ranges[c * 2] = t0 * 3;
    ranges[c * 2 + 1] = (t1 - t0) * 3;
  }
  return { index, local, ranges, n: nc };
}

export function makeCull(r, o, chunks) {
  const b = o.localBounds;
  const pad = o.boundsPad ?? 0.25;
  const c = b.min ? [0, 1, 2].map((k) => (b.min[k] + b.max[k]) / 2) : b.center;
  const e = b.min ? [0, 1, 2].map((k) => (b.max[k] - b.min[k]) / 2) : [b.radius, b.radius, b.radius];
  const n = o.instCount;
  if (chunks && n === 1) {
    const B = new Float32Array(chunks.n * 6);
    for (let i = 0; i < chunks.n; i++)
      worldBox(
        o.instData,
        0,
        chunks.local.subarray(i * 6, i * 6 + 3),
        chunks.local.subarray(i * 6 + 3, i * 6 + 6),
        B,
        i * 6,
        pad,
      );
    return { kind: 'chunks', B, ranges: chunks.ranges, n: chunks.n, out: new Uint32Array(chunks.n * 2) };
  }
  const B = new Float32Array(Math.max(1, n) * 6);
  for (let i = 0; i < n; i++) worldBox(o.instData, i * 16, c, e, B, i * 6, pad);
  if (n <= 1) return { kind: 'one', B, n };
  const d = r.device;
  const tail = o.vtail ? o.vtail.byteLength : 0;
  const buf = d.createBuffer({ size: n * 64 + tail, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  if (tail) d.queue.writeBuffer(buf, n * 64, o.vtail);
  const bg = d.createBindGroup({ layout: r.instLayout, entries: [{ binding: 0, resource: { buffer: buf } }] });
  return {
    kind: 'inst',
    B,
    n,
    buf,
    bg,
    data: new Float32Array(n * 16),
    mask: new Uint8Array(n),
    prev: new Uint8Array(n).fill(2),
    count: 0,
  };
}

export function cullObject(r, o, P) {
  const C = o.cull;
  if (C.kind === 'one') return boxVisible(P, C.B, 0);
  if (C.kind === 'chunks') {
    let m = 0,
      total = 0;
    for (let i = 0; i < C.n; i++) {
      if (!boxVisible(P, C.B, i * 6)) continue;
      const s = C.ranges[i * 2],
        l = C.ranges[i * 2 + 1];
      total += l;
      if (m && C.out[m * 2 - 2] + C.out[m * 2 - 1] === s) C.out[m * 2 - 1] += l;
      else {
        C.out[m * 2] = s;
        C.out[m * 2 + 1] = l;
        m++;
      }
    }
    C.m = m;
    C.total = total;
    return m > 0;
  }
  let cnt = 0,
    changed = false;
  for (let i = 0; i < C.n; i++) {
    const v = boxVisible(P, C.B, i * 6) ? 1 : 0;
    C.mask[i] = v;
    cnt += v;
    if (v !== C.prev[i]) changed = true;
  }
  C.count = cnt;
  if (!cnt || cnt === C.n) return cnt > 0;
  if (changed) {
    let j = 0;
    for (let i = 0; i < C.n; i++)
      if (C.mask[i]) {
        C.data.set(o.instData.subarray(i * 16, i * 16 + 16), j * 16);
        j++;
      }
    C.prev.set(C.mask);
    r.device.queue.writeBuffer(C.buf, 0, C.data, 0, cnt * 16);
  }
  return true;
}

export function drawCulled(p, o) {
  const C = o.cull;
  if (!C || C.kind === 'one') {
    p.setBindGroup(2, o.instBG);
    p.drawIndexed(o.indexCount, o.instCount);
    return (o.indexCount / 3) * o.instCount;
  }
  if (C.kind === 'chunks') {
    p.setBindGroup(2, o.instBG);
    for (let i = 0; i < C.m; i++) p.drawIndexed(C.out[i * 2 + 1], 1, C.out[i * 2]);
    return C.total / 3;
  }
  p.setBindGroup(2, C.count === C.n ? o.instBG : C.bg);
  p.drawIndexed(o.indexCount, C.count);
  return (o.indexCount / 3) * C.count;
}
