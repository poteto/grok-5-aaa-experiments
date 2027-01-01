export const NODE_VEC4 = 8;

export const qIdent = () => [0, 0, 0, 1];
export function qMul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
export function qRot(q, v) {
  const x = q[0],
    y = q[1],
    z = q[2],
    w = q[3];
  const tx = 2 * (y * v[2] - z * v[1]),
    ty = 2 * (z * v[0] - x * v[2]),
    tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
}
export const qConj = (q) => [-q[0], -q[1], -q[2], q[3]];
export function qNorm(q) {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}
export function qAxisAngle(ax, an) {
  const s = Math.sin(an / 2);
  return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(an / 2)];
}
export function qFromTo(a, b) {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (d < -0.999999) {
    const c = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    let x = [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]];
    const l = Math.hypot(x[0], x[1], x[2]);
    return [x[0] / l, x[1] / l, x[2] / l, 0];
  }
  return qNorm([a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0], 1 + d]);
}
export function qFromBasis(x, y, z) {
  const m00 = x[0],
    m01 = y[0],
    m02 = z[0],
    m10 = x[1],
    m11 = y[1],
    m12 = z[1],
    m20 = x[2],
    m21 = y[2],
    m22 = z[2];
  const tr = m00 + m11 + m22;
  let q;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1) * 2;
    q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, 0.25 * s];
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    q = [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  } else if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    q = [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s];
  } else {
    const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
    q = [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
  }
  return qNorm(q);
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

export function frameFromTangent(t, side) {
  t = norm(t);
  let x = sub(side, [t[0] * dot(side, t), t[1] * dot(side, t), t[2] * dot(side, t)]);
  if (Math.hypot(x[0], x[1], x[2]) < 1e-4) {
    const alt = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    x = cross(alt, t);
  }
  x = norm(x);
  return qFromBasis(x, t, cross(x, t));
}

export class Skeleton {
  constructor() {
    this.nodes = [];
    this.groups = [];
    this.strands = [];
  }
  beginGroup() {
    this.groupStart = this.nodes.length;
  }
  endGroup() {
    this.groups.push([this.groupStart, this.nodes.length - this.groupStart]);
  }
  node(parent, p, rot, o = {}) {
    const id = this.nodes.length;
    if (parent >= id) throw new Error('skeleton: parent must precede child');
    const n = {
      parent,
      p: p.slice(),
      rot: rot.slice(),
      cls: 0,
      probe: 0,
      gain: 1,
      s: 0,
      delay: 0,
      autoAxis: [1, 0, 0],
      autoAmp: 0,
      autoFreq: 1,
      autoPhase: 0,
      pulseAmp: 0,
      pulseFreq: 0,
      pulsePhase: 0,
      stiff: 0,
      radius: 0.005,
      flat: 1,
      v: 0,
      ...o,
    };
    this.nodes.push(n);
    return id;
  }
  chain(parent, points, o = {}) {
    const n = points.length;
    const L = [0];
    for (let i = 1; i < n; i++) L.push(L[i - 1] + Math.hypot(...sub(points[i], points[i - 1])));
    const total = L[n - 1] || 1;
    const ids = [];
    let prevRot = null;
    const s0 = o.s0 ?? 0,
      s1 = o.s1 ?? 1;
    for (let i = 0; i < n; i++) {
      const t = i < n - 1 ? norm(sub(points[i + 1], points[i])) : norm(sub(points[i], points[i - 1]));
      const tb = i > 0 && i < n - 1 ? norm(sub(points[i + 1], points[i - 1])) : t;
      let rot;
      const side = typeof o.side === 'function' ? o.side(i, tb) : o.side || [1, 0, 0];
      if (prevRot && !o.sideFixed) {
        const pt = qRot(prevRot, [0, 1, 0]);
        rot = qMul(qFromTo(pt, tb), prevRot);
      } else rot = frameFromTangent(tb, side);
      prevRot = rot;
      const s = s0 + (s1 - s0) * (L[i] / total);
      if (i === 0 && parent >= 0 && !o.keepBase) {
        ids.push(parent);
        continue;
      }
      const extra = o.perPoint ? o.perPoint(i, L[i] / total, s) : {};
      const ds = i === 0 ? 0 : (s1 - s0) * ((L[i] - L[i - 1]) / total);
      const id = this.node(i === 0 ? parent : ids[i - 1], points[i], rot, {
        s,
        ds,
        v: L[i] / total,
        ...o.params,
        ...extra,
      });
      ids.push(id);
    }
    return { ids, length: total, L };
  }
}

export function packNodes(nodes, out = new Float32Array(nodes.length * NODE_VEC4 * 4)) {
  nodes.forEach((n, i) => {
    const o = i * 32;
    const segLen = n.parent >= 0 ? Math.hypot(...sub(n.p, nodes[n.parent].p)) : 0;
    out.set([n.p[0], n.p[1], n.p[2], n.parent], o);
    out.set(n.rot, o + 4);
    out.set([n.cls, n.probe, n.gain, n.s], o + 8);
    out.set([n.delay, n.autoAmp, n.autoFreq, n.autoPhase], o + 12);
    out.set([n.autoAxis[0], n.autoAxis[1], n.autoAxis[2], n.pulseAmp], o + 16);
    out.set([n.pulseFreq, n.pulsePhase, n.radius, n.flat], o + 20);
    const ds = n.ds ?? (n.parent >= 0 ? Math.max(n.s - nodes[n.parent].s, 0) : 0);
    out.set([n.v, segLen, ds, n.extra || 0], o + 24);
    out.set([n.repulse ?? 0, n.ao ?? 1, n.mat ?? 0, n.thick ?? 0], o + 28);
  });
  return out;
}
