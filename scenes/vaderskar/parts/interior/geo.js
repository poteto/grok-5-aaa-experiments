export const STRIDE = 12;

export class Mesh {
  constructor(name = 'mesh', material = 'default', group = '') {
    Object.assign(this, { name, material, group });
    this.v = [];
    this.i = [];
    this.col = [1, 1, 1];
    this.ao = 1;
  }
  get nv() {
    return this.v.length / STRIDE;
  }
  vert(p, n, uv = [0, 0], col = this.col, ao = this.ao) {
    this.v.push(p[0], p[1], p[2], n[0], n[1], n[2], uv[0], uv[1], col[0], col[1], col[2], ao);
    return this.nv - 1;
  }
  tri(a, b, c) {
    this.i.push(a, b, c);
    return this;
  }
  quad(
    a,
    b,
    c,
    d,
    uv = [
      [0, 1],
      [1, 1],
      [1, 0],
      [0, 0],
    ],
  ) {
    const n = norm(cross(sub(b, a), sub(d, a)));
    const k = this.vert(a, n, uv[0]);
    this.vert(b, n, uv[1]);
    this.vert(c, n, uv[2]);
    this.vert(d, n, uv[3]);
    this.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
    return this;
  }
  box(lo, hi, s = 1) {
    const [x0, y0, z0] = lo,
      [x1, y1, z1] = hi,
      U = (w, h) => [
        [0, h / s],
        [w / s, h / s],
        [w / s, 0],
        [0, 0],
      ];
    const X = x1 - x0,
      Y = y1 - y0,
      Z = z1 - z0;
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], U(X, Y));
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], U(X, Y));
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], U(Z, Y));
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], U(Z, Y));
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], U(X, Z));
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], U(X, Z));
    return this;
  }
}

export function pack(meshes, materials, extra = {}) {
  const nv = meshes.reduce((a, m) => a + m.nv, 0),
    ni = meshes.reduce((a, m) => a + m.i.length, 0);
  const buf = new ArrayBuffer(nv * STRIDE * 4 + ni * 4),
    V = new Float32Array(buf, 0, nv * STRIDE),
    I = new Uint32Array(buf, nv * STRIDE * 4, ni);
  let v0 = 0,
    i0 = 0;
  const list = [];
  for (const m of meshes) {
    V.set(m.v, v0 * STRIDE);
    for (let k = 0; k < m.i.length; k++) I[i0 + k] = m.i[k] + v0;
    list.push({ name: m.name, material: m.material, group: m.group, v0, nv: m.nv, i0, ni: m.i.length });
    v0 += m.nv;
    i0 += m.i.length;
  }
  return { json: { stride: STRIDE, nv, ni, materials, meshes: list, ...extra }, bin: new Uint8Array(buf) };
}
export function unpack(json, buf) {
  if (buf.byteOffset !== undefined && !(buf instanceof ArrayBuffer))
    buf = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return {
    ...json,
    V: new Float32Array(buf, 0, json.nv * STRIDE),
    I: new Uint32Array(buf, json.nv * STRIDE * 4, json.ni),
  };
}

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
