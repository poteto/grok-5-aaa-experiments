const MAX_AGE = 0.025;
const MAX_MOVE = 0.1;
const MAX_TURN = 0.04;
const OFF_PATH = 0.5;

export function paceEvents(r, acts) {
  r.spdActs = (acts || []).filter((a) => a?.focus?.center);
}

const fwd = (c) => {
  const f = [0, 1, 2].map((i) => c.target[i] - c.position[i]),
    l = Math.hypot(...f) || 1;
  return f.map((v) => v / l);
};

function watching(r, cam, t) {
  if (r.engMove?.live) return true;
  const acts = r.spdActs || r.post?.engTrack?.acts;
  if (!acts?.length || !cam) return false;
  const f = fwd(cam);
  for (const a of acts) {
    if (t < a.start - 0.5 || t > a.end + 0.5) continue;
    const v = [0, 1, 2].map((i) => a.focus.center[i] - cam.position[i]),
      l = Math.hypot(...v) || 1;
    if (l > 10) continue;
    const ang = Math.acos(Math.max(-1, Math.min(1, (v[0] * f[0] + v[1] * f[1] + v[2] * f[2]) / l)));
    if (ang < (cam.fovY || 1) * 0.9 + Math.atan((a.focus.radius || 0.6) / l)) return true;
  }
  return false;
}

function steady(h, cam) {
  if (!cam) return false;
  const p = cam.position,
    f = fwd(cam);
  return (
    Math.hypot(p[0] - h.p[0], p[1] - h.p[1], p[2] - h.p[2]) <= MAX_MOVE &&
    f[0] * h.f[0] + f[1] * h.f[1] + f[2] * h.f[2] >= Math.cos(MAX_TURN) &&
    Math.abs((cam.fovY || 1) - h.fov) <= MAX_TURN
  );
}

function onPath(r, cam, t) {
  const path = r.spdPath || r.meter?.cameraAt;
  if (!path || cam.free) return false;
  let c;
  try {
    c = path(t);
  } catch (e) {
    return false;
  }
  if (!c?.position || !c.target) return false;
  const p = cam.position,
    q = c.position,
    f = fwd(cam),
    g = fwd(c);
  return (
    Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) <= OFF_PATH &&
    f[0] * g[0] + f[1] * g[1] + f[2] * g[2] > 0.95 &&
    (cam.fovY || 1) > 0.8 * (c.fovY || 1)
  );
}

export function paceLive(r, L, mode = () => 0) {
  if (!(r.opts?.tune?.spd_livepace ?? 1) || !L.ready) return;
  const place = L.place,
    draw = L.draw;
  let cam = null,
    held = null;
  const keyOf = () => L.uni[0] + ',' + L.uni[1] + ',' + mode();
  L.place = (c, gain, at) => {
    cam = c;
    place(c, gain, at);
    if (!L.uni[3]) held = null;
  };
  L.draw = (enc) => {
    if (!L.uni[3]) return;
    const T = r.temporal || {},
      t = r.time,
      key = keyOf();
    const known = !L.held || !!(r.spdActs || r.post?.engTrack?.acts)?.length;
    if (
      known &&
      held &&
      !held.used &&
      !T.reset &&
      held.key === key &&
      t >= held.t &&
      t - held.t <= MAX_AGE &&
      steady(held, cam) &&
      !watching(r, cam, t) &&
      onPath(r, cam, t)
    ) {
      held.used = true;
      return;
    }
    draw(enc);
    held = cam ? { key, t, used: false, p: [...cam.position], f: fwd(cam), fov: cam.fovY || 1 } : null;
  };
}
