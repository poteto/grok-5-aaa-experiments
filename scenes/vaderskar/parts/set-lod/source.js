export function unpackSource(buf) {
  const U = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const jl = new DataView(U.buffer, U.byteOffset).getUint32(0, true),
    head = JSON.parse(new TextDecoder().decode(U.subarray(4, 4 + jl))),
    base = 4 + jl;
  const get = (i) => {
    const [o, n] = head.blobs[i];
    return U.slice(base + o, base + o + n);
  };
  const field = ({ k, b }, w, h) => {
    const B = get(b),
      M = w * h,
      q = new Int16Array(M),
      d = new Float32Array(M);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const n = j * w + i,
          v = B[n] | (B[n + M] << 8),
          dl = v & 1 ? -((v + 1) >> 1) : v >> 1;
        q[n] = dl + (i && j ? q[n - 1] + q[n - w] - q[n - w - 1] : i ? q[n - 1] : j ? q[n - w] : 0);
        d[n] = q[n] * k;
      }
    return d;
  };
  const f32 = (i) => new Float32Array(get(i).buffer);
  const s = {
    chart: head.chart,
    rect: head.rect,
    w: head.w,
    h: head.h,
    look: head.look,
    disp: field(head.disp, head.w, head.h),
    mask: null,
    detail: [],
    kit: [],
    inst: head.inst >= 0 ? f32(head.inst) : new Float32Array(0),
  };
  if (head.mask !== undefined) {
    const B = get(head.mask),
      n = head.w * head.h;
    s.mask = new Uint8Array(n * 4);
    for (let k = 0; k < 4; k++) for (let i = 0; i < n; i++) s.mask[i * 4 + k] = B[k * n + i];
  }
  for (const t of head.detail)
    s.detail.push({
      size: t.size,
      n: t.n,
      rot: t.rot,
      disp: field(t.disp, t.n, t.n),
      tone: t.tone >= 0 ? get(t.tone) : null,
    });
  for (const k of head.kit)
    s.kit.push({ pos: f32(k.pos), nrm: k.nrm >= 0 ? f32(k.nrm) : null, idx: new Uint32Array(get(k.idx).buffer) });
  return s;
}
