const u8 = (b) =>
  b instanceof Uint8Array
    ? b
    : ArrayBuffer.isView(b)
      ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength)
      : new Uint8Array(b);

function decode(U, o, w, h) {
  const M = w * h,
    q = new Int16Array(M),
    out = new Float32Array(M);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const k = j * w + i,
        v = U[o + k] | (U[o + M + k] << 8),
        dl = v & 1 ? -((v + 1) >> 1) : v >> 1;
      q[k] = dl + (i && j ? q[k - 1] + q[k - w] - q[k - w - 1] : i ? q[k - 1] : j ? q[k - w] : 0);
      out[k] = q[k] / 2000;
    }
  return out;
}

export const FORM_DIR = 'parts/terrain/data/',
  GROUND_DIR = 'parts/set-ground/data/';

export function parseFormation(raw) {
  const U = u8(raw),
    ml = new DataView(U.buffer, U.byteOffset).getUint32(0, true);
  const m = JSON.parse(new TextDecoder().decode(U.subarray(4, 4 + ml)));
  let o = 4 + ml;
  const M = m.mw * m.mh,
    N = m.gw * m.gh;
  const H = decode(U, o, m.mw, m.mh);
  o += M * 2;
  const C = U.slice(o, o + M);
  o += M;
  const g = decode(U, o, m.gw, m.gh);
  o += N * 2;
  const gm = U.slice(o, o + N * 4);
  const st = m.W / m.mw,
    [px, pz] = m.P,
    [fx, fz] = m.F,
    rx = -fz,
    rz = fx,
    hw0 = m.a0 + m.a1 * m.d0;
  const hwAt = (j) => hw0 * Math.exp(((j + 0.5) * st) / m.kc);
  return {
    name: 'shore-formation',
    kind: 'formation',
    owner: 'terrain',
    label: 'shore-formation',
    shot: 'shore',
    nx: m.mw,
    ny: m.mh,
    H,
    C,
    meta: m,
    right: [rx, rz],
    fwd: [fx, fz],
    ground: { x0: m.gx, z0: m.gz, cell: m.gc, w: m.gw, h: m.gh, g, gm },
    maps: {
      albedo: FORM_DIR + 'form-a.webp',
      normal: FORM_DIR + 'form-n.webp',
      light: FORM_DIR + 'form-s.webp',
      side: FORM_DIR + 'form-side.webp',
    },
    layout: { normal: ['nx', 'nz', 'ao'], normalFrame: 'world', light: ['rough', 'sun', 'veg'], albedoScale: 0.5 },
    toWorld(i, j) {
      const hw = hwAt(j),
        d = (hw - m.a0) / m.a1,
        a = ((((i + 0.5) * st) / m.W) * 2 - 1) * hw;
      return [px + rx * a + fx * d, pz + rz * a + fz * d];
    },
    toGrid(x, z) {
      const qx = x - px,
        qz = z - pz,
        d = qx * fx + qz * fz,
        a = qx * rx + qz * rz,
        hw = m.a0 + m.a1 * d;
      return [(((a / hw + 1) / 2) * m.W) / st - 0.5, (Math.log(hw / hw0) * m.kc) / st - 0.5];
    },
    uv: (i, j) => [((i + 0.5) * st) / m.W, ((j + 0.5) * st) / m.H],
    fromUV: (u, v) => [(u * m.W) / st - 0.5, (v * m.H) / st - 0.5],
    cell(i, j) {
      const hw = hwAt(j);
      return [(2 * hw) / m.mw, (hw / m.a1) * (st / m.kc)];
    },
  };
}

export function parsePatch(m, raw) {
  const U = u8(raw),
    { nx, nf } = m,
    N = nx * nf,
    dv = new DataView(U.buffer, U.byteOffset, U.byteLength);
  const H = new Float32Array(N),
    C = U.slice(N * 2, N * 3);
  for (let k = 0; k < N; k++) H[k] = m.lo + (dv.getUint16(k * 2, true) / 65535) * (m.hi - m.lo);
  const sx = m.W / (nx - 1),
    sf = m.D / (nf - 1);
  const W = (x, f) => [m.o[0] + m.r[0] * x + m.f[0] * f, m.o[1] + m.r[1] * x + m.f[1] * f];
  return {
    name: m.name,
    kind: 'patch',
    owner: 'set-ground',
    label: m.name,
    shot: m.shot,
    nx,
    ny: nf,
    H,
    C,
    meta: m,
    right: m.r,
    fwd: m.f,
    maps: {
      albedo: `${GROUND_DIR}${m.name}-a.jpg`,
      normal: `${GROUND_DIR}${m.name}-n.jpg`,
      light: `${GROUND_DIR}${m.name}-l.jpg`,
      side: GROUND_DIR + 'side.jpg',
    },
    layout: { normal: ['nRight', 'nFwd', 'rough'], normalFrame: 'chart', light: ['ao', 'sun', 'rock'], albedoScale: 1 },
    local: W,
    toWorld: (i, j) => W(m.x0 + i * sx, m.f0 + j * sf),
    toGrid(x, z) {
      const qx = x - m.o[0],
        qz = z - m.o[1];
      return [(qx * m.r[0] + qz * m.r[1] - m.x0) / sx, (qx * m.f[0] + qz * m.f[1] - m.f0) / sf];
    },
    uv: (i, j) => [i / (nx - 1), j / (nf - 1)],
    fromUV: (u, v) => [u * (nx - 1), v * (nf - 1)],
    cell: () => [sx, sf],
  };
}

export function sampleGrid(A, nx, ny, i, j, stride = 1, ch = 0) {
  i = Math.min(nx - 1.0001, Math.max(0, i));
  j = Math.min(ny - 1.0001, Math.max(0, j));
  const a = i | 0,
    b = j | 0,
    u = i - a,
    v = j - b,
    k = (b * nx + a) * stride + ch,
    r = nx * stride;
  return (A[k] * (1 - u) + A[k + stride] * u) * (1 - v) + (A[k + r] * (1 - u) + A[k + r + stride] * u) * v;
}
