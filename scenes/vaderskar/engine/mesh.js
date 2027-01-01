export class MeshBuilder {
  constructor() {
    this.v = [];
    this.i = [];
    this.color = [1, 1, 1, 1];
    this.extra = [0, 0, 0, 0];
    this.xf = null;
  }
  get count() {
    return this.v.length / 16;
  }
  setColor(c) {
    this.color = [c[0], c[1], c[2], c[3] ?? 1];
    return this;
  }
  setExtra(e) {
    this.extra = [e[0] || 0, e[1] || 0, e[2] || 0, e[3] || 0];
    return this;
  }
  place(x, y, z, rotY = 0) {
    this.xf = x === undefined ? null : [x, y, z, Math.cos(rotY), Math.sin(rotY)];
    return this;
  }
  vertex(p, n, uv = [0, 0], color = this.color, extra = this.extra) {
    let [px, py, pz] = p,
      [nx, ny, nz] = n;
    if (this.xf) {
      const [x, y, z, c, s] = this.xf;
      [px, py, pz] = [x + c * px + s * pz, y + py, z - s * px + c * pz];
      [nx, nz] = [c * nx + s * nz, -s * nx + c * nz];
    }
    this.v.push(
      px,
      py,
      pz,
      nx,
      ny,
      nz,
      uv[0],
      uv[1],
      color[0],
      color[1],
      color[2],
      color[3] ?? 1,
      extra[0] || 0,
      extra[1] || 0,
      extra[2] || 0,
      extra[3] || 0,
    );
    return this.count - 1;
  }
  tri(a, b, c) {
    this.i.push(a, b, c);
    return this;
  }
  quad(a, b, c, d) {
    this.i.push(a, b, c, a, c, d);
    return this;
  }
  flatTri(
    p0,
    p1,
    p2,
    uvs = [
      [0, 0],
      [1, 0],
      [0, 1],
    ],
  ) {
    const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]],
      e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const l = Math.hypot(...n) || 1;
    n = n.map((x) => x / l);
    return this.tri(this.vertex(p0, n, uvs[0]), this.vertex(p1, n, uvs[1]), this.vertex(p2, n, uvs[2]));
  }
  flatQuad(p0, p1, p2, p3) {
    const w = Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]),
      h = Math.hypot(p3[0] - p0[0], p3[1] - p0[1], p3[2] - p0[2]);
    this.flatTri(p0, p1, p2, [
      [0, h],
      [w, h],
      [w, 0],
    ]);
    return this.flatTri(p0, p2, p3, [
      [0, h],
      [w, 0],
      [0, 0],
    ]);
  }
  box(cx, cy, cz, sx, sy, sz) {
    const x0 = cx - sx / 2,
      x1 = cx + sx / 2,
      y0 = cy - sy / 2,
      y1 = cy + sy / 2,
      z0 = cz - sz / 2,
      z1 = cz + sz / 2;
    this.flatQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]);
    this.flatQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]);
    this.flatQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]);
    this.flatQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]);
    this.flatQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    return this.flatQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  }
  lathe(profile, segs = 16, { cx = 0, cy = 0, cz = 0 } = {}) {
    const base = this.count;
    for (let j = 0; j < profile.length; j++) {
      const a = profile[Math.max(0, j - 1)],
        b = profile[Math.min(profile.length - 1, j + 1)];
      let dr = b[0] - a[0],
        dy = b[1] - a[1];
      const l = Math.hypot(dr, dy) || 1;
      dr /= l;
      dy /= l;
      for (let i = 0; i <= segs; i++) {
        const th = (i / segs) * Math.PI * 2,
          c = Math.cos(th),
          s = Math.sin(th);
        this.vertex(
          [cx + profile[j][0] * c, cy + profile[j][1], cz + profile[j][0] * s],
          [c * dy, -dr, s * dy],
          [i / segs, j / (profile.length - 1)],
        );
      }
    }
    for (let j = 0; j < profile.length - 1; j++)
      for (let i = 0; i < segs; i++) {
        const a = base + j * (segs + 1) + i,
          b = a + 1,
          c = a + segs + 2,
          d = a + segs + 1;
        this.tri(a, c, b);
        this.tri(a, d, c);
      }
    return this;
  }
  blob(c, r, seg = 10, rings = 6, fn = null) {
    const base = this.count;
    for (let j = 0; j <= rings; j++)
      for (let i = 0; i <= seg; i++) {
        const th = (j / rings) * Math.PI,
          ph = ((i % seg) / seg) * Math.PI * 2,
          d = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)],
          k = fn ? fn(d) : 1;
        this.vertex([c[0] + d[0] * r[0] * k, c[1] + d[1] * r[1] * k, c[2] + d[2] * r[2] * k], d, [i / seg, j / rings]);
      }
    for (let j = 0; j < rings; j++)
      for (let i = 0; i < seg; i++) {
        const a = base + j * (seg + 1) + i,
          b = a + 1,
          d = a + seg + 1,
          e = d + 1;
        this.tri(a, b, e);
        this.tri(a, e, d);
      }
    return this;
  }
  build() {
    return { vertices: new Float32Array(this.v), stride: 16, indices: new Uint32Array(this.i) };
  }
}
