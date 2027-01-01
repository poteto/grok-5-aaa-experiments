import { Body, SS, applyImp, effK, mulI } from './rigid.js';

const tmp = new Float64Array(12);

export function makeAnchor(w, a, fallback) {
  if (typeof a === 'string') {
    const b = w.getBody(a);
    if (!b) throw new Error('no body ' + a);
    a = b;
  }
  if (a instanceof Body) return { body: a, l: Float64Array.from(fallback ? a.toLocal(fallback) : a.com) };
  if (a && a.body !== undefined && (a.body || a.local || a.world)) {
    const b = typeof a.body === 'string' ? w.getBody(a.body) : a.body;
    if (!b) return { body: null, l: Float64Array.from(a.world || a.local) };
    b.pull();
    return {
      body: b,
      l: Float64Array.from(
        a.local
          ? [a.local[0], a.local[1], a.local[2]]
          : a.world
            ? b.toLocal(a.world)
            : fallback
              ? b.toLocal(fallback)
              : b.com,
      ),
    };
  }
  if (a && a.length >= 3) return { body: null, l: Float64Array.of(a[0], a[1], a[2]) };
  return null;
}
export function anchorWorld(an, out, o = 0) {
  const b = an.body,
    l = an.l;
  if (!b) {
    out[o] = l[0];
    out[o + 1] = l[1];
    out[o + 2] = l[2];
    return out;
  }
  const m = b.R,
    x = l[0] - b.com[0],
    y = l[1] - b.com[1],
    z = l[2] - b.com[2];
  out[o] = b.c[0] + m[0] * x + m[1] * y + m[2] * z;
  out[o + 1] = b.c[1] + m[3] * x + m[4] * y + m[5] * z;
  out[o + 2] = b.c[2] + m[6] * x + m[7] * y + m[8] * z;
  return out;
}
function arm(an, r, o) {
  const b = an.body,
    l = an.l;
  if (!b) {
    r[o] = r[o + 1] = r[o + 2] = 0;
    return 0;
  }
  const m = b.R,
    x = l[0] - b.com[0],
    y = l[1] - b.com[1],
    z = l[2] - b.com[2];
  r[o] = m[0] * x + m[1] * y + m[2] * z;
  r[o + 1] = m[3] * x + m[4] * y + m[5] * z;
  r[o + 2] = m[6] * x + m[7] * y + m[8] * z;
  return (b.id + 1) * SS;
}
function relVel(S, a, b, r) {
  tmp[0] = S[b] + S[b + 4] * r[5] - S[b + 5] * r[4] - S[a] - (S[a + 4] * r[2] - S[a + 5] * r[1]);
  tmp[1] = S[b + 1] + S[b + 5] * r[3] - S[b + 3] * r[5] - S[a + 1] - (S[a + 5] * r[0] - S[a + 3] * r[2]);
  tmp[2] = S[b + 2] + S[b + 3] * r[4] - S[b + 4] * r[3] - S[a + 2] - (S[a + 3] * r[1] - S[a + 4] * r[0]);
}
function relDisp(S, a, b, r) {
  tmp[3] = S[b + 13] + S[b + 17] * r[5] - S[b + 18] * r[4] - S[a + 13] - (S[a + 17] * r[2] - S[a + 18] * r[1]);
  tmp[4] = S[b + 14] + S[b + 18] * r[3] - S[b + 16] * r[5] - S[a + 14] - (S[a + 18] * r[0] - S[a + 16] * r[2]);
  tmp[5] = S[b + 15] + S[b + 16] * r[4] - S[b + 17] * r[3] - S[a + 15] - (S[a + 16] * r[1] - S[a + 17] * r[0]);
}
function imp2(S, a, b, r, x, y, z) {
  applyImp(S, b, r[3], r[4], r[5], x, y, z);
  applyImp(S, a, r[0], r[1], r[2], -x, -y, -z);
}
function softness(out, hz, zeta, h) {
  const om = 2 * Math.PI * hz,
    a1 = 2 * zeta + h * om,
    a2 = h * om * a1,
    a3 = 1 / (1 + a2);
  out[0] = om / a1;
  out[1] = a2 * a3;
  out[2] = a3;
}

function springHz(st, meff, h, rigid, maxHz) {
  if (st == null || st === Infinity) return maxHz;
  const hz = st <= 1 ? 0.3 + 10 * Math.max(0, st) ** 2 : Math.sqrt(st / meff) / (2 * Math.PI);
  rigid[0] = hz >= maxHz ? 1 : 0;
  return Math.min(hz, maxHz);
}
const rg = new Float64Array(1);

class Link {
  constructor(w, A, B) {
    if (A.body) A.body.pull();
    if (B.body) B.body.pull();
    this.world = w;
    this.A = A;
    this.B = B;
    this.a = A.body;
    this.b = B.body;
    this.r = new Float64Array(6);
    this.d = new Float64Array(3);
    this.sf = new Float64Array(3);
    this.oa = 0;
    this.ob = 0;
    this.enabled = true;
  }
  base(S) {
    this.oa = arm(this.A, this.r, 0);
    this.ob = arm(this.B, this.r, 3);
    anchorWorld(this.A, tmp, 6);
    anchorWorld(this.B, tmp, 9);
    this.d[0] = tmp[9] - tmp[6];
    this.d[1] = tmp[10] - tmp[7];
    this.d[2] = tmp[11] - tmp[8];
  }
  endA(out = [0, 0, 0]) {
    return anchorWorld(this.A, out);
  }
  endB(out = [0, 0, 0]) {
    return anchorWorld(this.B, out);
  }
}

export class Tether extends Link {
  constructor(w, d) {
    const A = makeAnchor(w, d.a),
      B = makeAnchor(w, d.b);
    if (!A || !B) throw new Error('tether needs anchors a and b');
    super(w, A, B);
    this.base(null);
    this.length = d.length ?? Math.hypot(this.d[0], this.d[1], this.d[2]);
    this.stiffness = d.stiffness ?? Infinity;
    this.damping = d.damping ?? 0.7;
    this.breakForce = d.breakForce ?? Infinity;
    this.tension = 0.5;
    this.tension = 0;
    this.distance = 0.5;
    this.broken = false;
    this.j = 0.5;
    this.j = 0;
    this.n = new Float64Array(3);
    this.m = 0.5;
    this.sum = 0.5;
    this.rigid = true;
    this.onBreak = d.onBreak || null;
    this.name = d.name;
  }
  prepare(S, h) {
    this.base(S);
    this.sum = 0;
    const L = Math.hypot(this.d[0], this.d[1], this.d[2]) || 1;
    const r = this.r,
      x = this.d[0] / L,
      y = this.d[1] / L,
      z = this.d[2] / L;
    this.n[0] = x;
    this.n[1] = y;
    this.n[2] = z;
    const k = effK(S, this.oa, r[0], r[1], r[2], x, y, z) + effK(S, this.ob, r[3], r[4], r[5], x, y, z);
    this.m = k > 0 ? 1 / k : 0;
    const mx = Math.min(60, 0.25 / h);
    rg[0] = 1;
    const hz = springHz(this.stiffness, this.m || 1, h, rg, mx);
    this.rigid = !!rg[0];
    softness(
      this.sf,
      this.rigid ? (S[this.oa + 6] && S[this.ob + 6] ? mx : Math.min(2 * mx, 0.4 / h)) : hz,
      this.rigid ? 5 : this.damping,
      h,
    );
  }
  warm(S) {
    if (this.j) imp2(S, this.oa, this.ob, this.r, -this.n[0] * this.j, -this.n[1] * this.j, -this.n[2] * this.j);
  }
  solve(S, h, bias_) {
    if (!this.m) return;
    const a = this.oa,
      b = this.ob,
      r = this.r;
    relDisp(S, a, b, r);
    relVel(S, a, b, r);
    const dx = this.d[0] + tmp[3],
      dy = this.d[1] + tmp[4],
      dz = this.d[2] + tmp[5],
      L = Math.sqrt(dx * dx + dy * dy + dz * dz);
    this.distance = L;
    if (L < 1e-9) return;
    const x = dx / L,
      y = dy / L,
      z = dz / L,
      C = L - this.length;
    this.n[0] = x;
    this.n[1] = y;
    this.n[2] = z;
    const v = tmp[0] * x + tmp[1] * y + tmp[2] * z;
    let bias = 0,
      ms = 1,
      is = 0;
    if (!this.rigid) {
      if (C < 0) bias = C / h;
      else {
        bias = this.sf[0] * C;
        ms = this.sf[1];
        is = this.sf[2];
      }
    } else if (C < 0) bias = C / h;
    else if (bias_) {
      bias = Math.min(this.sf[0] * C, 5);
      ms = this.sf[1];
      is = this.sf[2];
    }
    let j = this.j + this.m * ms * (v + bias) - is * this.j;
    if (j < 0) j = 0;
    const dj = j - this.j;
    this.j = j;
    imp2(S, a, b, r, -x * dj, -y * dj, -z * dj);
    if (!bias_) this.sum += j;
  }
  finish(dt) {
    this.tension = this.sum / dt;
    if (this.tension > this.breakForce) {
      this.broken = true;
      this.enabled = false;
      this.j = 0;
      if (this.onBreak) this.onBreak(this);
      this.tension = 0;
    }
  }
}

export class Joint extends Link {
  constructor(w, d) {
    const an = d.anchor;
    const pick = (x, o) => {
      if (x == null) {
        const ow = o instanceof Body ? o : o && o.body;
        return makeAnchor(w, an || (ow && ow.pos) || [0, 0, 0]);
      }
      return makeAnchor(w, x, an);
    };
    if (d.a instanceof Body) d.a.pull();
    if (d.b instanceof Body) d.b.pull();
    super(w, pick(d.a, d.b), pick(d.b, d.a));
    this.stiffness = d.stiffness ?? Infinity;
    this.breakForce = d.breakForce ?? Infinity;
    this.broken = false;
    this.J = new Float64Array(10);
    this.K = new Float64Array(9);
    this.sum = 0.5;
    this.force = 0.5;
    this.force = 0;
    this.friction = d.friction ?? 0;
    this.damping = d.damping ?? 0;
    this.motorSpeed = d.motorSpeed ?? 0;
    this.motorTorque = d.motorTorque ?? 0;
    this.rigid = true;
    this.name = d.name;
    this.hinge = !!d.axis;
    if (this.hinge) {
      const ax = d.axis,
        l = Math.hypot(ax[0], ax[1], ax[2]),
        x = ax[0] / l,
        y = ax[1] / l,
        z = ax[2] / l;
      let px = 0,
        py = z,
        pz = -y;
      if (Math.abs(x) > 0.9) {
        px = -z;
        py = 0;
        pz = x;
      }
      const pl = Math.hypot(px, py, pz);
      px /= pl;
      py /= pl;
      pz /= pl;
      const qx = y * pz - z * py,
        qy = z * px - x * pz,
        qz = x * py - y * px;
      const loc = (b, v) => {
        if (!b) return Float64Array.from(v);
        const m = b.R;
        return Float64Array.of(
          m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
          m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
          m[2] * v[0] + m[5] * v[1] + m[8] * v[2],
        );
      };
      this.lu = loc(this.a, [x, y, z]);
      this.lv = loc(this.b, [x, y, z]);
      this.lp = loc(this.a, [px, py, pz]);
      this.lq = loc(this.a, [qx, qy, qz]);
      this.ax = new Float64Array(15);
    }
    if (this.a && this.b && !d.collideConnected) {
      (this.a.noCollide ||= new Set()).add(this.b.id);
      (this.b.noCollide ||= new Set()).add(this.a.id);
    }
  }
  rot(b, l, o) {
    const A = this.ax;
    if (!b) {
      A[o] = l[0];
      A[o + 1] = l[1];
      A[o + 2] = l[2];
      return;
    }
    const m = b.R;
    for (let i = 0; i < 3; i++) A[o + i] = m[i * 3] * l[0] + m[i * 3 + 1] * l[1] + m[i * 3 + 2] * l[2];
  }
  prepare(S, h) {
    this.base(S);
    this.sum = 0;
    const a = this.oa,
      b = this.ob,
      r = this.r,
      K = this.K;
    K.fill(0);
    for (let c = 0; c < 3; c++) {
      const x = c === 0 ? 1 : 0,
        y = c === 1 ? 1 : 0,
        z = c === 2 ? 1 : 0;
      for (let s = 0; s < 2; s++) {
        const o = s ? b : a,
          i = s * 3,
          rx = r[i],
          ry = r[i + 1],
          rz = r[i + 2];
        mulI(S, o, ry * z - rz * y, rz * x - rx * z, rx * y - ry * x, tmp, 6);
        K[c] += S[o + 6] * x + tmp[7] * rz - tmp[8] * ry;
        K[3 + c] += S[o + 6] * y + tmp[8] * rx - tmp[6] * rz;
        K[6 + c] += S[o + 6] * z + tmp[6] * ry - tmp[7] * rx;
      }
    }
    const c0 = K[4] * K[8] - K[5] * K[7],
      c1 = K[5] * K[6] - K[3] * K[8],
      c2 = K[3] * K[7] - K[4] * K[6];
    let det = K[0] * c0 + K[1] * c1 + K[2] * c2;
    if (!(Math.abs(det) > 1e-300)) {
      K.fill(0);
      this.ok = false;
      return;
    }
    this.ok = true;
    det = 1 / det;
    const k0 = K[0],
      k1 = K[1],
      k2 = K[2],
      k3 = K[3],
      k4 = K[4],
      k5 = K[5],
      k6 = K[6],
      k7 = K[7],
      k8 = K[8];
    K[0] = c0 * det;
    K[1] = (k2 * k7 - k1 * k8) * det;
    K[2] = (k1 * k5 - k2 * k4) * det;
    K[3] = c1 * det;
    K[4] = (k0 * k8 - k2 * k6) * det;
    K[5] = (k2 * k3 - k0 * k5) * det;
    K[6] = c2 * det;
    K[7] = (k1 * k6 - k0 * k7) * det;
    K[8] = (k0 * k4 - k1 * k3) * det;
    const mx = Math.min(60, 0.25 / h);
    rg[0] = 1;
    const hz = springHz(this.stiffness, K[4] || 1, h, rg, mx);
    this.rigid = !!rg[0];
    softness(this.sf, hz, this.rigid ? 3 : 0.7, h);
    if (this.hinge) {
      const A = this.ax;
      this.rot(this.a, this.lu, 0);
      this.rot(this.b, this.lv, 3);
      this.rot(this.a, this.lp, 6);
      this.rot(this.a, this.lq, 9);
      for (let i = 0; i < 3; i++) {
        const o = i === 0 ? 6 : i === 1 ? 9 : 0;
        mulI(S, a, A[o], A[o + 1], A[o + 2], tmp, 6);
        mulI(S, b, A[o], A[o + 1], A[o + 2], tmp, 9);
        const k = A[o] * (tmp[6] + tmp[9]) + A[o + 1] * (tmp[7] + tmp[10]) + A[o + 2] * (tmp[8] + tmp[11]);
        A[12 + i] = k > 0 ? 1 / k : 0;
      }
    }
  }
  ang(S, x, y, z) {
    const a = this.oa,
      b = this.ob;
    mulI(S, b, x, y, z, tmp, 6);
    mulI(S, a, x, y, z, tmp, 9);
    for (let i = 0; i < 3; i++) {
      S[b + 3 + i] += tmp[6 + i];
      S[a + 3 + i] -= tmp[9 + i];
    }
  }
  warm(S) {
    if (!this.ok) return;
    const J = this.J,
      A = this.ax;
    imp2(S, this.oa, this.ob, this.r, J[0], J[1], J[2]);
    if (this.hinge)
      this.ang(
        S,
        A[6] * J[3] + A[9] * J[4] + A[0] * J[5],
        A[7] * J[3] + A[10] * J[4] + A[1] * J[5],
        A[8] * J[3] + A[11] * J[4] + A[2] * J[5],
      );
    else if (this.friction || this.damping) this.ang(S, J[6], J[7], J[8]);
  }
  solve(S, h, useBias) {
    if (!this.ok) return;
    const a = this.oa,
      b = this.ob,
      J = this.J,
      sf = this.sf;
    const wx = S[b + 3] - S[a + 3],
      wy = S[b + 4] - S[a + 4],
      wz = S[b + 5] - S[a + 5];
    if (this.hinge) {
      const A = this.ax;
      const dx = S[b + 16] - S[a + 16],
        dy = S[b + 17] - S[a + 17],
        dz = S[b + 18] - S[a + 18];
      for (let i = 0; i < 2; i++) {
        const o = 6 + 3 * i,
          p = A[o],
          q = A[o + 1],
          s = A[o + 2];
        const ex = A[1] * A[5] - A[2] * A[4],
          ey = A[2] * A[3] - A[0] * A[5],
          ez = A[0] * A[4] - A[1] * A[3];
        const C = ex * p + ey * q + ez * s + dx * p + dy * q + dz * s;
        const v = (S[b + 3] - S[a + 3]) * p + (S[b + 4] - S[a + 4]) * q + (S[b + 5] - S[a + 5]) * s;
        const dj = useBias ? -A[12 + i] * sf[1] * (v + sf[0] * C) - sf[2] * J[3 + i] : -A[12 + i] * v;
        J[3 + i] += dj;
        this.ang(S, p * dj, q * dj, s * dj);
      }
      const lim = (this.motorTorque || this.friction) * h;
      if (lim > 0 || this.damping > 0) {
        const v = (S[b + 3] - S[a + 3]) * A[0] + (S[b + 4] - S[a + 4]) * A[1] + (S[b + 5] - S[a + 5]) * A[2];
        let j;
        if (lim > 0) j = Math.max(-lim, Math.min(lim, J[5] - A[14] * (v - (this.motorTorque ? this.motorSpeed : 0))));
        else j = J[5] - A[14] * v * ((this.damping * h) / (1 + this.damping * h));
        const dj = j - J[5];
        J[5] = j;
        this.ang(S, A[0] * dj, A[1] * dj, A[2] * dj);
      }
    } else if (this.friction || this.damping) {
      mulI(S, a, wx, wy, wz, tmp, 6);
      mulI(S, b, wx, wy, wz, tmp, 9);
      const w2 = wx * wx + wy * wy + wz * wz,
        k = wx * (tmp[6] + tmp[9]) + wy * (tmp[7] + tmp[10]) + wz * (tmp[8] + tmp[11]);
      if (k > 1e-20) {
        let m = -w2 / k,
          jx,
          jy,
          jz;
        if (this.friction) {
          jx = J[6] + m * wx;
          jy = J[7] + m * wy;
          jz = J[8] + m * wz;
          const l = Math.sqrt(jx * jx + jy * jy + jz * jz),
            lim = this.friction * h;
          if (l > lim) {
            jx *= lim / l;
            jy *= lim / l;
            jz *= lim / l;
          }
        } else {
          m *= (this.damping * h) / (1 + this.damping * h);
          jx = J[6] + m * wx;
          jy = J[7] + m * wy;
          jz = J[8] + m * wz;
        }
        this.ang(S, jx - J[6], jy - J[7], jz - J[8]);
        J[6] = jx;
        J[7] = jy;
        J[8] = jz;
      }
    }
    relDisp(S, a, b, this.r);
    relVel(S, a, b, this.r);
    let vx = tmp[0],
      vy = tmp[1],
      vz = tmp[2],
      ms = 1,
      is = 0;
    if (useBias || !this.rigid) {
      let cx = this.d[0] + tmp[3],
        cy = this.d[1] + tmp[4],
        cz = this.d[2] + tmp[5];
      let br = sf[0];
      const l = Math.sqrt(cx * cx + cy * cy + cz * cz) * br;
      if (this.rigid && l > 10) br *= 10 / l;
      vx += br * cx;
      vy += br * cy;
      vz += br * cz;
      ms = sf[1];
      is = sf[2];
    }
    const K = this.K;
    const x = -ms * (K[0] * vx + K[1] * vy + K[2] * vz) - is * J[0];
    const y = -ms * (K[3] * vx + K[4] * vy + K[5] * vz) - is * J[1];
    const z = -ms * (K[6] * vx + K[7] * vy + K[8] * vz) - is * J[2];
    J[0] += x;
    J[1] += y;
    J[2] += z;
    imp2(S, a, b, this.r, x, y, z);
    if (!useBias) this.sum += Math.sqrt(J[0] * J[0] + J[1] * J[1] + J[2] * J[2]);
  }
  finish(dt) {
    this.force = this.sum / dt;
    if (this.force > this.breakForce) {
      this.broken = true;
      this.enabled = false;
    }
  }
}
