const cache = new WeakMap();
function morphExtent(r, mesh) {
  const M = mesh.morph,
    gl = r.gl,
    h = M.rows * M.count * M.layers,
    nv = mesh.vertexCount;
  const buf = new Float32Array(M.width * h * 4),
    fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, M.handle, 0);
  gl.readPixels(0, 0, M.width, h, gl.RGBA, gl.FLOAT, buf);
  gl.deleteFramebuffer(fbo);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  r.state.fbo = undefined;
  const out = new Float32Array(nv);
  for (let t = 0; t < M.count; t++)
    for (let v = 0; v < nv; v++) {
      const o = (t * M.layers * M.rows * M.width + v) * 4;
      out[v] += Math.hypot(buf[o], buf[o + 1], buf[o + 2]);
    }
  return out;
}
const grow = (b, x, y, z, e) => {
  if (x - e < b[0]) b[0] = x - e;
  if (y - e < b[1]) b[1] = y - e;
  if (z - e < b[2]) b[2] = z - e;
  if (x + e > b[3]) b[3] = x + e;
  if (y + e > b[4]) b[4] = y + e;
  if (z + e > b[5]) b[5] = z + e;
};
const empty = () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
export function boxesOf(r, mesh) {
  let c = cache.get(mesh);
  if (c && c.v === mesh.version && c.m === mesh.morph) return c;
  c = { v: mesh.version, m: mesh.morph, ok: false };
  cache.set(mesh, c);
  const d = mesh.data || {},
    P = d.positions;
  if (!P || !P.length) return c;
  const nv = P.length / 3,
    ext = mesh.morph ? morphExtent(r, mesh) : null;
  if (mesh.hasSkin) {
    const J = d.joints,
      W = d.weights;
    if (!J || !W) return c;
    const per = [];
    for (let v = 0; v < nv; v++) {
      let s = 0;
      for (let k = 0; k < 4; k++) {
        const w = W[v * 4 + k];
        if (w === 0) continue;
        if (w < 0) return c;
        s += w;
        const j = J[v * 4 + k];
        grow((per[j] ||= empty()), P[v * 3], P[v * 3 + 1], P[v * 3 + 2], ext ? ext[v] : 0);
      }
      if (Math.abs(s - 1) > 2e-3) return c;
    }
    c.joints = [];
    per.forEach((b, j) => c.joints.push([j, Float64Array.from(b)]));
  } else if (ext) {
    const b = empty();
    for (let v = 0; v < nv; v++) grow(b, P[v * 3], P[v * 3 + 1], P[v * 3 + 2], ext[v]);
    c.box = b;
  } else if (mesh.bounds && mesh.bounds.min) {
    const b = mesh.bounds;
    c.box = [...b.min, ...b.max];
    c.rest = c.box;
  } else return c;
  c.ok = true;
  return c;
}
export function deformExtent(d) {
  if (!d.write) return 1;
  if (d._pfExt === undefined) trackDeform(d, true);
  return d._pfExt;
}
export function trackDeform(d, scan) {
  const measure = (n, A) => {
    const B = d.buf;
    let m = 0;
    for (let k = 0; k < n; k++) {
      const b = (A ? A[k] : k) * 9;
      const e = Math.max(Math.abs(B[b]), Math.abs(B[b + 1]), Math.abs(B[b + 2]));
      if (e > m) m = e;
    }
    d._pfExt = 0.0001 > m ? 0 : m * 1.75;
  };
  if (scan) measure(d.touched ? d.touched.length : d.n, d.touched);
  else d._pfExt = 0;
  const up = d.upload;
  d.upload = function () {
    measure(d.touched ? d.touched.length : d.n, d.touched);
    return up.call(this);
  };
}
export function eachBox(r, it, fn) {
  const { node, mesh, material } = it;
  if (material.model.vertex || node.instances || (mesh.morph && mesh.dynamic) || it.perfBatch) return false;
  if (mesh.deform && deformExtent(mesh.deform) > 0) return false;
  if (mesh.morph && node.morphWeights)
    for (let i = 0; i < mesh.morph.count; i++) if (Math.abs(node.morphWeights[i] || 0) > 1) return false;
  const c = boxesOf(r, mesh);
  if (!c.ok) return false;
  if (c.joints) {
    const sk = node.skeleton;
    if (!sk) return false;
    for (const [j, b] of c.joints) {
      if (j >= sk.count) return false;
      fn(b, sk.jointMatrices, sk.prevJointMatrices, j * 16);
    }
  } else fn(c.box, node.worldMatrix, node.prevWorldMatrix, 0);
  return true;
}
const Q = new Float64Array(16),
  C = new Float64Array(32);
function mul(o, a, b, bo) {
  for (let c = 0; c < 4; c++)
    for (let k = 0; k < 4; k++)
      o[c * 4 + k] =
        a[k] * b[bo + c * 4] +
        a[4 + k] * b[bo + c * 4 + 1] +
        a[8 + k] * b[bo + c * 4 + 2] +
        a[12 + k] * b[bo + c * 4 + 3];
  return o;
}
function corners(m, b, o) {
  for (let k = 0; k < 8; k++) {
    const x = k & 1 ? b[3] : b[0],
      y = k & 2 ? b[4] : b[1],
      z = k & 4 ? b[5] : b[2];
    for (let i = 0; i < 4; i++) o[k * 4 + i] = m[i] * x + m[4 + i] * y + m[8 + i] * z + m[12 + i];
  }
  return o;
}
const EDGES = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
];
export function screenRect(r, items, pad = 0) {
  const W = r.targetWidth,
    H = r.targetHeight;
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const it of items) {
    const ok = eachBox(r, it, (b, m, _, o) => {
      corners(mul(Q, r.viewProj, m, o), b, C);
      let all = 63;
      for (let k = 0; k < 32; k += 4) {
        const x = C[k],
          y = C[k + 1],
          z = C[k + 2],
          w = C[k + 3];
        all &=
          (x < -w ? 1 : 0) |
          (x > w ? 2 : 0) |
          (y < -w ? 4 : 0) |
          (y > w ? 8 : 0) |
          (z < -w ? 16 : 0) |
          (z > w ? 32 : 0);
      }
      if (all) return;
      let a0 = Infinity,
        b0 = Infinity,
        a1 = -Infinity,
        b1 = -Infinity;
      const add = (x, y, w) => {
        x /= w;
        y /= w;
        if (x < a0) a0 = x;
        if (x > a1) a1 = x;
        if (y < b0) b0 = y;
        if (y > b1) b1 = y;
      };
      let clip = false;
      for (let k = 0; k < 32; k += 4) {
        if (C[k + 2] >= -C[k + 3]) add(C[k], C[k + 1], C[k + 3]);
        else clip = true;
      }
      if (clip)
        for (const [i, j] of EDGES) {
          const p = i * 4,
            q = j * 4,
            s0 = C[p + 2] + C[p + 3],
            s1 = C[q + 2] + C[q + 3];
          if (s0 >= 0 === s1 >= 0) continue;
          const t = s0 / (s0 - s1);
          add(C[p] + (C[q] - C[p]) * t, C[p + 1] + (C[q + 1] - C[p + 1]) * t, C[p + 3] + (C[q + 3] - C[p + 3]) * t);
        }
      if (a0 > 1 || b0 > 1 || a1 < -1 || b1 < -1) return;
      x0 = Math.min(x0, a0);
      y0 = Math.min(y0, b0);
      x1 = Math.max(x1, a1);
      y1 = Math.max(y1, b1);
    });
    if (!ok) return null;
  }
  if (x0 === Infinity) return 'none';
  return [
    Math.max(0, Math.floor((x0 * 0.5 + 0.5) * W - pad)),
    Math.max(0, Math.floor((y0 * 0.5 + 0.5) * H - pad)),
    Math.min(W, Math.ceil((x1 * 0.5 + 0.5) * W + pad)),
    Math.min(H, Math.ceil((y1 * 0.5 + 0.5) * H + pad)),
  ];
}
