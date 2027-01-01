const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a) => mul(a, 1 / (len(a) || 1));
const fail = (m) => {
  throw new Error('pour: ' + m);
};

export function placement(t = {}) {
  const pos = Array.from(t.position || t.translation || [0, 0, 0]);
  let rot = t.rotation ?? t.rotationY ?? t.yaw ?? 0;
  if (typeof rot !== 'number') fail('transform.rotation is one angle in radians about the y axis');
  const s = t.scale ?? 1;
  if (typeof s !== 'number' || !(s > 0) || !isFinite(s))
    fail('transform.scale must be one positive number (uniform scale)');
  if (pos.length !== 3 || !pos.every(isFinite) || !isFinite(rot)) fail('transform.position must be [x, y, z]');
  const c = Math.cos(rot),
    n = Math.sin(rot);
  const dirOut = (d) => [c * d[0] + n * d[2], d[1], c * d[2] - n * d[0]];
  const dirIn = (d) => [c * d[0] - n * d[2], d[1], c * d[2] + n * d[0]];
  const toWorld = (p) => add(pos, dirOut(p), s);
  const toLocal = (p) => mul(dirIn(add(p, pos, -1)), 1 / s);
  const model = [c * s, 0, -n * s, 0, 0, s, 0, 0, n * s, 0, c * s, 0, pos[0], pos[1], pos[2], 1];
  return {
    pos,
    rot,
    s,
    c,
    n,
    dirOut,
    dirIn,
    toWorld,
    toLocal,
    model,
    identity: s === 1 && rot === 0 && !pos.some((v) => v),
  };
}

export function mat4(m, name, rowMajor) {
  if (m && m.elements) m = m.elements;
  if (!m || m.length !== 16) fail(`${name} must be a 4x4 matrix of 16 numbers`);
  const o = Array.from(m);
  if (rowMajor) for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) o[j * 4 + i] = m[i * 4 + j];
  return o;
}
export function mul4(a, b) {
  const o = new Array(16);
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 4; i++)
      o[j * 4 + i] = a[i] * b[j * 4] + a[4 + i] * b[j * 4 + 1] + a[8 + i] * b[j * 4 + 2] + a[12 + i] * b[j * 4 + 3];
  return o;
}
const row = (m, i) => [m[i], m[4 + i], m[8 + i], m[12 + i]];

export function depthTerms({ near, far = Infinity, reversed = false }) {
  if (!(near > 0)) fail('depth.near must be positive');
  const inf = !isFinite(far) || far <= 0;
  if (!inf && !(far > near)) fail('depth.far must exceed depth.near');
  if (reversed) return inf ? [0, near] : [-near / (far - near), (near * far) / (far - near)];
  return inf ? [1, -near] : [far / (far - near), (-near * far) / (far - near)];
}

export function lookAt(pos, target, fov, aspect, up = [0, 1, 0], depth = { near: 0.05, reversed: true }) {
  const f = norm(add(target, pos, -1));
  let r = cross(f, up);
  if (len(r) < 1e-6) r = [1, 0, 0];
  r = norm(r);
  const u = cross(r, f);
  const sy = 1 / Math.tan((fov * Math.PI) / 360),
    sx = sy / aspect,
    [A, B] = depthTerms(depth);
  const rows = [
    [...mul(r, sx), -dot(r, pos) * sx],
    [...mul(u, sy), -dot(u, pos) * sy],
    [...mul(f, A), B - dot(f, pos) * A],
    [...f, -dot(f, pos)],
  ];
  const o = new Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) o[j * 4 + i] = rows[i][j];
  return o;
}

export function viewProj(cam, aspect) {
  if (!cam) fail('render() needs a camera');
  if (cam.length === 16 || cam.elements) return mat4(cam, 'camera');
  const rm = !!cam.rowMajor;
  const vp = cam.viewProj || cam.viewProjection || cam.vp;
  if (vp) return mat4(vp, 'camera.viewProj', rm);
  const view = cam.view || cam.viewMatrix,
    proj = cam.proj || cam.projection || cam.projectionMatrix;
  if (view && proj) return mul4(mat4(proj, 'camera.proj', rm), mat4(view, 'camera.view', rm));
  const pos = cam.pos || cam.position,
    target = cam.target;
  if (pos && target)
    return lookAt(pos, target, cam.fov ?? 45, cam.aspect || aspect, cam.up, {
      near: cam.near ?? 0.05,
      far: cam.far ?? Infinity,
      reversed: cam.reversed ?? true,
    });
  fail('camera needs {view, proj}, {viewProj} or {pos, target, fov}');
}

export function decompose(m, glDepth) {
  const r0 = row(m, 0),
    r1 = row(m, 1),
    r2 = row(m, 2),
    r3 = row(m, 3);
  const k = len(r3);
  if (k < 1e-9) fail('only perspective cameras are supported (this projection is orthographic)');
  const f = mul(r3, 1 / k);
  const ox = dot(r0, f) / k,
    oy = dot(r1, f) / k;
  const rv = add(mul(r0, 1 / k), f, -ox),
    uv = add(mul(r1, 1 / k), f, -oy);
  const sx = len(rv),
    sy = len(uv);
  if (!(sx > 0 && sy > 0)) fail('camera matrix is degenerate');
  const c0 = cross(r1, r3),
    c1 = cross(r3, r0),
    c2 = cross(r0, r1),
    det = dot(r0, c0);
  const pos = [0, 1, 2].map((i) => -(c0[i] * r0[3] + c1[i] * r1[3] + c2[i] * r3[3]) / det);
  let A = dot(r2, f) / k,
    B = (dot(r2, pos) + r2[3]) / k;
  if (glDepth) {
    A = 0.5 * A + 0.5;
    B *= 0.5;
  }
  return { pos, f, r: mul(rv, 1 / sx), u: mul(uv, 1 / sy), tan: 1 / sy, aspect: sy / sx, ox, oy, A, B, k, r0, r1, r3 };
}

export function localCamera(D, X) {
  const near = 0.05;
  const toL = (r) => {
    const a = X.dirIn(r);
    return [a[0], a[1], a[2], (dot(r, X.pos) + r[3]) / X.s].map((v) => v / D.k);
  };
  const rows = [toL(D.r0), toL(D.r1), [0, 0, 0, near], toL(D.r3)];
  const vp = new Float32Array(16);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) vp[j * 4 + i] = rows[i][j];
  return {
    pos: X.toLocal(D.pos),
    f: X.dirIn(D.f),
    r: X.dirIn(D.r),
    u: X.dirIn(D.u),
    tan: D.tan,
    aspect: D.aspect,
    near,
    vp,
  };
}

export function poolTerms(pool, X, land, churnR) {
  const u = new Float32Array(16);
  if (pool === undefined || pool === null || pool === 'full' || pool === true) return { u, extent: null };
  const P = typeof pool === 'string' ? { mode: pool } : pool === false ? { mode: 'none' } : pool;
  const mode = P.mode || 'full';
  if (!['full', 'churn', 'none'].includes(mode)) fail(`unknown pool.mode "${mode}" (use 'full', 'churn' or 'none')`);
  const local = P.space === 'local',
    L = (v) => (local ? v : v / X.s);
  const C = (c) => {
    if (!c) return [land[0], land[2]];
    if (local) return [c[0], c[c.length - 1]];
    const q = X.toLocal([c[0], X.pos[1], c[c.length - 1]]);
    return [q[0], q[2]];
  };
  let shape = 0,
    extent = null,
    fade = P.fade !== undefined ? L(P.fade) : 0;
  if (mode === 'none') {
    shape = 3;
    extent = [land[0], land[2], land[0], land[2]];
  } else if (P.min && P.max) {
    shape = 2;
    const a = [P.min[0], P.min[P.min.length - 1]],
      b = [P.max[0], P.max[P.max.length - 1]];
    const c = C([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]),
      hx = L(Math.abs(b[0] - a[0]) / 2),
      hz = L(Math.abs(b[1] - a[1]) / 2);
    u.set([c[0], c[1], hx, hz], 4);
    u.set(local ? [1, 0] : [X.c, X.n], 12);
    const R = local ? null : Math.hypot(hx, hz);
    extent = R ? [c[0] - R, c[1] - R, c[0] + R, c[1] + R] : [c[0] - hx, c[1] - hz, c[0] + hx, c[1] + hz];
  } else if (P.radius !== undefined || mode === 'churn') {
    shape = 1;
    const c = C(P.center),
      r = P.radius !== undefined ? L(P.radius) : mode === 'churn' ? Math.max(1.8, churnR * 3) : 1e6;
    if (P.fade === undefined) fade = mode === 'churn' ? r * 0.45 : r * 0.3;
    u.set([c[0], c[1], r, 0], 4);
    extent = [c[0] - r, c[1] - r, c[0] + r, c[1] + r];
  }
  const over = Math.min(1, Math.max(0, P.overlay ?? (mode === 'churn' ? 1 : 0)));
  const hw = P.hostWater ?? mode !== 'full';
  const tol = hw === true ? 0.06 : hw ? L(hw) : 0;
  u.set([1, shape, fade, over], 0);
  u[8] = tol;
  u[9] = P.opacity ?? 1;
  u[14] = P.ripples ?? 1;
  return { u, extent };
}

const BPP = {
  r8unorm: 1,
  r16float: 2,
  rg16float: 4,
  r32float: 4,
  depth32float: 4,
  rgba8unorm: 4,
  rgba16float: 8,
  rgba32float: 16,
};
export function track(device) {
  const live = new Map();
  let bytes = 0;
  const own = (r, n) => {
    live.set(r, n);
    bytes += n;
    const d = r.destroy.bind(r);
    r.destroy = () => {
      if (live.has(r)) {
        bytes -= live.get(r);
        live.delete(r);
      }
      d();
    };
    return r;
  };
  const fns = {
    createBuffer: (d) => own(device.createBuffer(d), d.size),
    createTexture: (d) => {
      const t = device.createTexture(d);
      let n = 0;
      const b = BPP[d.format] || 4;
      for (let l = 0; l < t.mipLevelCount; l++)
        n +=
          Math.max(1, t.width >> l) *
          Math.max(1, t.height >> l) *
          (t.dimension === '3d' ? Math.max(1, t.depthOrArrayLayers >> l) : t.depthOrArrayLayers) *
          b *
          t.sampleCount;
      return own(t, n);
    },
  };
  const dev = new Proxy(device, {
    get(o, k) {
      if (fns[k]) return fns[k];
      const v = Reflect.get(o, k, o);
      return typeof v === 'function' ? v.bind(o) : v;
    },
  });
  return {
    dev,
    get bytes() {
      return bytes;
    },
    free() {
      for (const r of [...live.keys()]) r.destroy();
    },
  };
}
