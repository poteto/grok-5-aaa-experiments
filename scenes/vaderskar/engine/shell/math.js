export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a) => {
  const l = len(a);
  return l > 0 ? scale(a, 1 / l) : [0, 0, 0];
};
export const RAD = Math.PI / 180;

const vec = (v) =>
  v && v.length >= 3 && Number.isFinite(+v[0]) && Number.isFinite(+v[1]) && Number.isFinite(+v[2])
    ? [+v[0], +v[1], +v[2]]
    : null;
const copyExtras = (c) => {
  const o = {};
  for (const k in c) {
    const v = c[k];
    o[k] = ArrayBuffer.isView(v) ? Array.from(v) : Array.isArray(v) ? v.slice() : v;
  }
  return o;
};

export function normalizeCamera(c, unit = 'deg', fallbackFov = 50 * RAD) {
  try {
    if (!c || typeof c !== 'object') return null;
    const position = vec(c.position);
    let target = vec(c.target);
    if (!position || !target) return null;
    let dist = len(sub(target, position));
    if (!(dist > 1e-6 * Math.max(1, len(position) * 1e-3))) {
      target = add(position, [0, 0, -1]);
      dist = 1;
    }
    let fov = +c.fovY;
    if (unit === 'deg') fov *= RAD;
    fov = fov > 0 && fov < Infinity ? Math.min(Math.max(fov, 0.2 * RAD), 175 * RAD) : fallbackFov;
    const fwd = norm(sub(target, position));
    let up = vec(c.up) || [0, 1, 0];
    if (len(cross(fwd, norm(up))) < 1e-4) up = Math.abs(fwd[1]) > 0.9 ? [0, 0, fwd[1] > 0 ? 1 : -1] : [0, 1, 0];
    const right = norm(cross(fwd, up));
    up = cross(right, fwd);
    const fd = +(c.focusDistance ?? c.focusDist);
    const out = copyExtras(c);
    return Object.assign(out, {
      position,
      target,
      up,
      fov,
      fwd,
      right,
      dist,
      focusDistance: fd > 0 && fd < Infinity ? fd : dist,
      hasFocus: fd > 0 && fd < Infinity,
      fovY: unit === 'deg' ? fov / RAD : fov,
    });
  } catch {
    return null;
  }
}

export function exportCamera(c) {
  const o = copyExtras(c);
  o.position = Array.from(c.position).slice(0, 3);
  o.target = Array.from(c.target).slice(0, 3);
  return o;
}

export function halton(i, b) {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
}

export function makeView(cam, width, height, { near = 0.1, far = Infinity, reverseZ = true } = {}) {
  const aspect = width / height,
    tanY = Math.tan(cam.fov / 2),
    tanX = tanY * aspect;
  const { right: r, up: u, fwd: f, position: p } = cam;
  const view = new Float32Array([
    r[0],
    u[0],
    -f[0],
    0,
    r[1],
    u[1],
    -f[1],
    0,
    r[2],
    u[2],
    -f[2],
    0,
    -dot(r, p),
    -dot(u, p),
    dot(f, p),
    1,
  ]);
  const proj = new Float32Array(16);
  proj[0] = 1 / tanX;
  proj[5] = 1 / tanY;
  proj[11] = -1;
  if (!isFinite(far)) {
    proj[10] = reverseZ ? 0 : -1;
    proj[14] = reverseZ ? near : -near;
  } else if (reverseZ) {
    proj[10] = near / (far - near);
    proj[14] = (near * far) / (far - near);
  } else {
    proj[10] = far / (near - far);
    proj[14] = (near * far) / (near - far);
  }
  return { ...cam, width, height, aspect, tanX, tanY, near, far, view, proj, viewProj: mul(proj, view) };
}
export function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}

export function project(v, p, width = v.width, height = v.height) {
  const d = sub(p, v.position),
    z = dot(d, v.fwd);
  return [
    ((dot(d, v.right) / (z * v.tanX)) * 0.5 + 0.5) * width,
    (0.5 - (dot(d, v.up) / (z * v.tanY)) * 0.5) * height,
    z,
  ];
}

export const CAMERA_WGSL = /* wgsl */ `
struct HostCam { pos: vec4f, right: vec4f, up: vec4f, fwd: vec4f, size: vec4f }; //
struct HostFrame { cam: HostCam, prev: HostCam, jitter: vec2f, time: f32, prevTime: f32, dt: f32, valid: f32, index: u32, seed: u32 };
//
fn hostRay(c: HostCam, px: vec2f) -> vec3f { let n = px / c.size.xy * 2.0 - 1.0; return c.fwd.xyz + c.right.xyz * (n.x * c.right.w) - c.up.xyz * (n.y * c.up.w); }
fn hostProject(c: HostCam, d: vec3f) -> vec2f { let z = dot(d, c.fwd.xyz); let n = vec2f(dot(d, c.right.xyz) / (z * c.right.w), -dot(d, c.up.xyz) / (z * c.up.w)); return (n * 0.5 + 0.5) * c.size.xy; }
//
fn hostMotion(f: HostFrame, cur: vec3f, old: vec3f) -> vec2f { if (f.valid < 0.5 || dot(old - f.prev.pos.xyz, f.prev.fwd.xyz) <= 1e-4) { return vec2f(0.0); } return hostProject(f.cam, cur - f.cam.pos.xyz) - hostProject(f.prev, old - f.prev.pos.xyz); }
fn hostSkyMotion(f: HostFrame, dir: vec3f) -> vec2f { if (f.valid < 0.5) { return vec2f(0.0); } return hostProject(f.cam, dir) - hostProject(f.prev, dir); }
`;
export const FRAME_UNIFORM_BYTES = 192;

export function packFrame(f, width = f.width, height = f.height, out = new ArrayBuffer(FRAME_UNIFORM_BYTES)) {
  const a = new Float32Array(out),
    u = new Uint32Array(out);
  [f.view, f.prevView || f.view].forEach((v, i) => {
    const o = i * 20;
    a.set(v.position, o);
    a[o + 3] = v.focusDistance;
    a.set(v.right, o + 4);
    a[o + 7] = v.tanX;
    a.set(v.up, o + 8);
    a[o + 11] = v.tanY;
    a.set(v.fwd, o + 12);
    a[o + 15] = v.dist;
    a.set([width, height, v.near, 0], o + 16);
  });
  a[40] = f.jitter[0];
  a[41] = f.jitter[1];
  a[42] = f.t;
  a[43] = f.prevT;
  a[44] = f.dt;
  a[45] = f.continuous ? 1 : 0;
  u[46] = f.accum;
  u[47] = f.seed;
  return out;
}
