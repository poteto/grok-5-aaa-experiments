const REC = 22;
const f16 = (v, lo, hi) => lo + (v / 65535) * (hi - lo);

const us = (v) => Math.sign(v) * (v / 127) ** 2 * 2.5;
const B = [-8, 8, -1, 2, -30, 12];

export function unpack(b) {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength),
    hl = d.getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + hl)));
  let o = 4 + hl;
  const items = [];
  for (let i = 0; i < head.n; i++, o += REC) {
    const f = d.getUint8(o + 17);
    items.push({
      x: f16(d.getUint16(o, true), B[0], B[1]),
      y: f16(d.getUint16(o + 2, true), B[2], B[3]),
      z: f16(d.getUint16(o + 4, true), B[4], B[5]),
      len: f16(d.getUint16(o + 6, true), 0, 2),
      id: d.getUint8(o + 8),
      yaw: (d.getUint8(o + 9) / 255) * 6.2832,
      ax: us(d.getInt8(o + 10)),
      az: us(d.getInt8(o + 11)),
      sy: (d.getUint8(o + 12) / 255) * 1.5,
      decay: d.getUint8(o + 13) / 255,
      wet: d.getUint8(o + 14) / 255,
      ao: d.getUint8(o + 15) / 255,
      seed: d.getUint8(o + 16) / 255,
      tier: f & 3,
      lod: (f >> 2) & 3,
      hard: !!(f & 16),
      flat: !!(f & 32),
      solved: !!(f & 64),
      g0: f16(d.getUint16(o + 20, true), B[2], B[3]),
    });
  }
  const m = head.m,
    cells = new Int32Array(m),
    top = new Float32Array(m);
  let q = 0;
  for (let i = 0; i < m; i++, o += 4) cells[i] = q += d.getUint32(o, true);
  for (let i = 0; i < m; i++, o += 2) top[i] = f16(d.getUint16(o, true), B[2], B[3]);
  const ch = [];
  for (let k = 0; k < 6; k++, o += m) ch.push(b.subarray(o, o + m));
  return { items, grid: head.g, cells, top, ch, roots: head.roots };
}

export const MAP = { t: 0.0186, zs: -9.3, x: [-5.6, -4.9], z: [-28.34, -9.3], tier: 1 };

export function xform(it) {
  const c = Math.cos(it.yaw) * it.len,
    s = Math.sin(it.yaw) * it.len,
    sy = it.len * it.sy;
  const l = Math.hypot(it.ax, 1, it.az),
    x = -it.ax / l,
    y = 1 / l,
    z = -it.az / l,
    k = 1 / (1 + y);
  const a = 1 - x * x * k,
    b = -x * z * k,
    d = 1 - z * z * k;
  return [
    a * c - b * s,
    x * sy,
    a * s + b * c,
    it.x,
    -x * c + z * s,
    y * sy,
    -x * s - z * c,
    it.y,
    b * c - d * s,
    z * sy,
    b * s + d * c,
    it.z,
  ];
}
