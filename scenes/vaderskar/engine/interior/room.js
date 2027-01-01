export const MAX_BOXES = 8;
export const MARGIN = 0.02;

const vec = (v) => {
  if (!v) return null;
  const a =
    Array.isArray(v) || ArrayBuffer.isView(v)
      ? Array.from(v).slice(0, 3).map(Number)
      : typeof v === 'object'
        ? [v.x, v.y, v.z].map(Number)
        : null;
  return a && a.length === 3 && a.every(Number.isFinite) ? a : null;
};

function boxOf(b) {
  if (!b) return null;
  let lo, hi;
  if (Array.isArray(b) && b.length === 2) {
    lo = vec(b[0]);
    hi = vec(b[1]);
  } else if (Array.isArray(b) && b.length === 6) {
    lo = vec(b.slice(0, 3));
    hi = vec(b.slice(3));
  } else if (b.min && b.max) {
    lo = vec(b.min);
    hi = vec(b.max);
  } else {
    const c = vec(b.center ?? b.centre),
      h = vec(b.half ?? b.halfSize ?? b.radii ?? b.extents) || vec(b.size)?.map((x) => x / 2);
    if (c && h) {
      lo = c.map((x, i) => x - h[i]);
      hi = c.map((x, i) => x + h[i]);
    }
  }
  if (!lo || !hi) return null;
  return { min: lo.map((x, i) => Math.min(x, hi[i])), max: lo.map((x, i) => Math.max(x, hi[i])) };
}

export function makeRoom(r, warn = () => {}) {
  if (!r || typeof r !== 'object') return null;
  if (Array.isArray(r)) r = { boxes: r };
  const origin = vec(r.origin ?? r.position) || [0, 0, 0];
  let rotY = +(r.rotY ?? r.yaw ?? r.rotation ?? 0) || 0;
  if (Math.abs(rotY) > 2 * Math.PI + 0.01) {
    warn(`interior room.rotY ${rotY} read as degrees; give radians`);
    rotY *= Math.PI / 180;
  }
  const src = [
    ...(r.boxes || []),
    ...(r.box ? [r.box] : []),
    ...(!r.boxes && !r.box && (r.min || r.center) ? [r] : []),
    ...(r.extra || []),
  ];
  let boxes = src.map(boxOf).filter(Boolean);
  if (!boxes.length) {
    warn('interior room has no usable boxes');
    return null;
  }
  if (boxes.length > MAX_BOXES) {
    warn(`interior room: only the first ${MAX_BOXES} boxes are used`);
    boxes = boxes.slice(0, MAX_BOXES);
  }
  const c = Math.cos(rotY),
    s = Math.sin(rotY),
    margin = Number.isFinite(r.margin) ? Math.max(0, r.margin) : MARGIN;
  const toLocal = (p) => {
    const x = p[0] - origin[0],
      z = p[2] - origin[2];
    return [c * x - s * z, p[1] - origin[1], s * x + c * z];
  };
  const dirToLocal = (d) => [c * d[0] - s * d[2], d[1], s * d[0] + c * d[2]];
  const toWorld = (p) => [origin[0] + c * p[0] + s * p[2], origin[1] + p[1], origin[2] - s * p[0] + c * p[2]];
  const inside = (p, m = margin) => {
    const q = toLocal(p);
    return boxes.some(
      (b) =>
        q[0] >= b.min[0] - m &&
        q[0] <= b.max[0] + m &&
        q[1] >= b.min[1] - m &&
        q[1] <= b.max[1] + m &&
        q[2] >= b.min[2] - m &&
        q[2] <= b.max[2] + m,
    );
  };
  return { origin, rotY, boxes, margin, toLocal, dirToLocal, toWorld, inside, src: r };
}
