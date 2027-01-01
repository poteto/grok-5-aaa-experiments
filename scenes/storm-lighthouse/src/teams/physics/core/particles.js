import { BOX, SPHERE, localSphereBox } from './collide.js';
import { AIR_DENSITY } from './rigid.js';
import { makeAnchor, anchorWorld } from './joints.js';

const n4 = new Float64Array(4);

export function shapeDistance(s, x, y, z, r, out) {
  if (s.t === BOX) {
    const m = s.R,
      dx = x - s.x,
      dy = y - s.y,
      dz = z - s.z;
    localSphereBox(
      m[0] * dx + m[3] * dy + m[6] * dz,
      m[1] * dx + m[4] * dy + m[7] * dz,
      m[2] * dx + m[5] * dy + m[8] * dz,
      r,
      s.hx,
      s.hy,
      s.hz,
      out,
    );
    const a = out[0],
      b = out[1],
      c = out[2];
    out[0] = m[0] * a + m[1] * b + m[2] * c;
    out[1] = m[3] * a + m[4] * b + m[5] * c;
    out[2] = m[6] * a + m[7] * b + m[8] * c;
    return out[3];
  }
  let qx = s.x,
    qy = s.y,
    qz = s.z;
  if (s.t !== SPHERE) {
    const ux = s.bx - s.ax,
      uy = s.by - s.ay,
      uz = s.bz - s.az;
    let t = ((x - s.ax) * ux + (y - s.ay) * uy + (z - s.az) * uz) / (ux * ux + uy * uy + uz * uz);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    qx = s.ax + ux * t;
    qy = s.ay + uy * t;
    qz = s.az + uz * t;
  }
  const dx = x - qx,
    dy = y - qy,
    dz = z - qz,
    d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d < 1e-9) {
    out[0] = 0;
    out[1] = 1;
    out[2] = 0;
  } else {
    out[0] = dx / d;
    out[1] = dy / d;
    out[2] = dz / d;
  }
  out[3] = d - s.r - r;
  return out[3];
}

function solveEdges(P, EI, L, CW, ne) {
  for (let k = 0, q = 0; k < ne; k++, q += 2) {
    const a = EI[q],
      b = EI[q + 1],
      ca0 = CW[q],
      cb0 = CW[q + 1];
    const ax = P[a],
      ay = P[a + 1],
      az = P[a + 2],
      bx = P[b],
      by = P[b + 1],
      bz = P[b + 2];
    const dx = bx - ax,
      dy = by - ay,
      dz = bz - az,
      l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-12;
    const c = 1 - L[k] / l,
      ca = c * ca0,
      cb = c * cb0;
    P[a] = ax + dx * ca;
    P[a + 1] = ay + dy * ca;
    P[a + 2] = az + dz * ca;
    P[b] = bx - dx * cb;
    P[b + 1] = by - dy * cb;
    P[b + 2] = bz - dz * cb;
  }
}

const plane2 = new Float64Array(14);

export class Particles {
  constructor(w, n, d) {
    this.world = w;
    this.n = n;
    this.name = d.name ?? '';
    this.p = new Float64Array(n * 3);
    this.prev = new Float64Array(n * 3);
    this.v = new Float64Array(n * 3);
    this.pos = new Float32Array(n * 3);
    this.im = new Float64Array(n).fill(1);
    this.env = new Float64Array(n * 8);
    this.pins = [];
    this.pinPos = new Float64Array(0);
    this.ei = [];
    this.el = [];
    this.ek = [];
    this.substeps = d.substeps ?? Math.max(1, Math.round(240 / w.hz));
    this.radius = d.radius ?? 0.02;
    this.drag = d.drag ?? 1;
    this.damping = d.damping ?? 0.5;
    this.friction = d.friction ?? 0.5;
    this.waterDrag = d.waterDrag ?? 1;
    this.buoyancy = d.buoyancy ?? 0.8;
    this.collideBodies = d.collideBodies ?? true;
    this.collideTerrain = d.collideTerrain ?? true;
    this.wet = false;
    this.bb = new Float64Array(4);
    this.hmax = 0.5;
    this.near = [];
    this.o3 = new Float64Array(4);
    this.maxSpeed = d.maxSpeed ?? 60;
    this.alphaC = d.contactCompliance ?? (d.contactStiffness ? 1 / d.contactStiffness : 0);
    this.squash = this.alphaC > 0 ? Math.min(0.95, d.maxCompression ?? 0.6) : 0;
    this.contactDamp = d.contactDamping ?? 0.5;
    this.gravityScale = d.gravityScale ?? 1;
    this.strain = d.maxStrain ?? null;
    this.strainIters = d.strainIterations ?? (this.strain == null ? 0 : 4);
    this.coupling = d.coupling ?? 0;
    this.pinClearance = d.pinClearance ?? 0.15;
    this.tensionCount = 0;
    this.s0 = 0;
    this.nStruct = -1;
  }
  edge(i, j, k, len) {
    const p = this.p;
    this.ei.push(i * 3, j * 3);
    this.el.push(len ?? Math.hypot(p[i * 3] - p[j * 3], p[i * 3 + 1] - p[j * 3 + 1], p[i * 3 + 2] - p[j * 3 + 2]));
    this.ek.push(k);
  }
  build() {
    this.E = Int32Array.from(this.ei);
    this.L = Float64Array.from(this.el);
    this.K = Float64Array.from(this.ek);
    const np = this.pins.length;
    this.pinIdx = Int32Array.from(this.pins, (q) => q.i * 3);
    this.pinPos = new Float64Array(np * 6);
    for (let k = 0; k < np; k++) {
      this.im[this.pins[k].i] = 0;
      anchorWorld(this.pins[k].an, this.pinPos, k * 6 + 3);
    }
    this.att = new Int32Array(0);
    this.attL = new Float64Array(0);
    const ne = this.L.length,
      CW = (this.CW = new Float64Array(ne * 2));
    for (let k = 0; k < ne; k++) {
      const a = this.im[this.E[k * 2] / 3],
        b = this.im[this.E[k * 2 + 1] / 3],
        t = a + b || 1;
      CW[k * 2] = (this.K[k] * a) / t;
      CW[k * 2 + 1] = (this.K[k] * b) / t;
    }
    this.prev.set(this.p);
    this.pos.set(this.p);
    const n = this.n;
    this.compression = new Float32Array(n);
    this.pressure = new Float32Array(n);
    this.contactNormal = new Float32Array(n * 3);
    this.skipW = new Uint8Array(n);
    this.react = [0, 0, 0];
    this.mpl = new Float64Array(n * 14);
    this.mpc = new Uint8Array(n);
    this.clear = new Float64Array(n * 4).fill(-1);
    this.nmesh = 0;
    this.tension = new Float32Array(this.L.length);
    this.tacc = new Float64Array(this.L.length);
    this.pmass = this.pmass || 0.05;
    this.parea = this.parea || Math.max(1e-4, 4 * this.radius * this.radius);
    this.wim = new Float64Array(n).fill(1 / this.pmass);
    this.tc = new Int32Array(this.n);
    this.pairs = new Int32Array(256);
    this.ntc = 0;
    this.npairs = 0;
    this.skip = new Uint8Array(this.n);
    for (const q of this.pins)
      if (q.an.body)
        for (let i = 0; i < this.n; i++) {
          if (
            Math.hypot(
              this.p[i * 3] - this.p[q.i * 3],
              this.p[i * 3 + 1] - this.p[q.i * 3 + 1],
              this.p[i * 3 + 2] - this.p[q.i * 3 + 2],
            ) < 0.25
          )
            this.skip[i] = 1;
        }
    for (const q of this.pins) if (q.an.body) (q.an.body.pinnedSystems ||= []).push(this);
    for (const q of this.pins)
      if (!q.an.body)
        for (let i = 0; i < n; i++) {
          if (
            Math.hypot(
              this.p[i * 3] - this.p[q.i * 3],
              this.p[i * 3 + 1] - this.p[q.i * 3 + 1],
              this.p[i * 3 + 2] - this.p[q.i * 3 + 2],
            ) < this.pinClearance
          )
            this.skipW[i] = 1;
        }
  }
  attachments(distFn, slack) {
    const np = this.pins.length;
    if (!np) return;
    const att = [],
      L = [];
    const D = this.pins.map((q) => distFn(q.i));
    for (let i = 0; i < this.n; i++) {
      if (!this.im[i]) continue;
      let best = 0;
      for (let k = 1; k < np; k++) if (D[k][i] < D[best][i]) best = k;
      att.push(i * 3, this.pins[best].i * 3);
      L.push(D[best][i] * slack);
    }
    this.att = Int32Array.from(att);
    this.attL = Float64Array.from(L);
  }
  pin(i, anchor) {
    let an =
      anchor == null ? null : makeAnchor(this.world, anchor, [this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]]);
    if (!an) an = { body: null, l: Float64Array.of(this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]) };
    this.pins.push({ i, an });
  }
  movePin(k, x, y, z) {
    const a = this.pins[k]?.an;
    if (a && !a.body) {
      a.l[0] = x;
      a.l[1] = y;
      a.l[2] = z;
    }
  }
  sampleEnv(i) {
    const w = this.world,
      e = this.env,
      o = i * 8,
      P = this.p,
      x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2],
      t = this.o3;
    e[o] = e[o + 1] = e[o + 2] = 0;
    if (w.wind) {
      t[0] = t[1] = t[2] = 0;
      w.wind(x, y, z, w.time, t);
      if (Number.isFinite(t[0] + t[1] + t[2])) {
        e[o] = t[0];
        e[o + 1] = t[1];
        e[o + 2] = t[2];
      }
    }
    e[o + 3] = -1e30;
    if (w.water) {
      const s = w.solver.sampleWater(x, z, w.time);
      if (s[0] > -1e30) {
        if (s[0] > y - 1) this.wet = true;
        e[o + 3] = s[0];
        e[o + 4] = s[1];
        e[o + 5] = s[2];
        e[o + 6] = s[3];
      }
    }
  }
  step(dt) {
    const w = this.world,
      P = this.p,
      Q = this.prev,
      V = this.v,
      n = this.n,
      im = this.im;
    const pp = this.pinPos,
      np = this.pinIdx.length;
    for (let k = 0; k < np; k++) {
      const o = k * 6;
      pp[o] = pp[o + 3];
      pp[o + 1] = pp[o + 4];
      pp[o + 2] = pp[o + 5];
      anchorWorld(this.pins[k].an, pp, o + 3);
    }
    let x0 = 1e30,
      y0 = 1e30,
      z0 = 1e30,
      x1 = -1e30,
      y1 = -1e30,
      z1 = -1e30;
    for (let i = 0; i < n * 3; i += 3) {
      const x = P[i],
        y = P[i + 1],
        z = P[i + 2];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    const mg = this.radius + 0.3,
      near = this.near;
    let nn = 0;
    if (this.collideBodies)
      for (let b = 0; b < w.bodies.length; b++) {
        const B = w.bodies[b];
        if (
          B.minX > x1 + mg ||
          B.maxX < x0 - mg ||
          B.minY > y1 + mg ||
          B.maxY < y0 - mg ||
          B.minZ > z1 + mg ||
          B.maxZ < z0 - mg
        )
          continue;
        for (let s = 0; s < B.shapes.length; s++) {
          const S = B.shapes[s];
          if (
            S.collide &&
            S.minX < x1 + mg &&
            S.maxX > x0 - mg &&
            S.minY < y1 + mg &&
            S.maxY > y0 - mg &&
            S.minZ < z1 + mg &&
            S.maxZ > z0 - mg
          )
            near[nn++] = S;
        }
      }
    this.nn = nn;
    const hf = w.hf && this.collideTerrain && y0 - mg < w.hf.maxIn(x0 - mg, z0 - mg, x1 + mg, z1 + mg) ? w.hf : null;
    this.ntc = this.npairs = 0;
    if (hf || nn) {
      const bb = this.bb;
      bb[0] = x0 - mg;
      bb[1] = z0 - mg;
      bb[2] = x1 + mg;
      bb[3] = z1 + mg;
      this.candidates(hf, dt);
    }
    this.nmesh = 0;
    const wm = this.radius + 1.0;
    if (w.cw && this.collideTerrain && w.cw.overlaps(x0 - wm, y0 - wm, z0 - wm, x1 + wm, y1 + wm, z1 + wm))
      this.meshContacts(w.cw, dt);
    this.compression.fill(0);
    this.pressure.fill(0);
    if (this.trackTension) this.tacc.fill(0);
    this.prepareEnv(dt);
    if (w.force) this.sampleForce(w);
    const ns = this.substeps,
      h = dt / ns,
      ih = 1 / h,
      E = this.env,
      gh = w.g * this.gravityScale * h,
      wet = this.wet;
    const damp = Math.exp(-this.damping * h),
      wd = 1 / (1 + 8 * this.waterDrag * h);
    const EI = this.E,
      L = this.L,
      CW = this.CW,
      ne = L.length;
    for (let s = 1; s <= ns; s++) {
      this.aero(h, s);
      const f = s / ns;
      for (let k = 0; k < np; k++) {
        const i = this.pinIdx[k],
          o = k * 6;
        for (let c = 0; c < 3; c++) {
          Q[i + c] = P[i + c];
          P[i + c] = pp[o + c] + (pp[o + 3 + c] - pp[o + c]) * f;
          V[i + c] = (P[i + c] - Q[i + c]) * ih;
        }
      }
      for (let i = 0; i < n; i++) {
        if (!im[i]) continue;
        const o = i * 3,
          e = i * 8;
        Q[o] = P[o];
        Q[o + 1] = P[o + 1];
        Q[o + 2] = P[o + 2];
        let vx = V[o] * damp,
          vy = (V[o + 1] - gh) * damp,
          vz = V[o + 2] * damp;
        if (wet && P[o + 1] < E[e + 3]) {
          vy += gh * this.buoyancy;
          vx = E[e + 4] + (vx - E[e + 4]) * wd;
          vy = E[e + 5] + (vy - E[e + 5]) * wd;
          vz = E[e + 6] + (vz - E[e + 6]) * wd;
        }
        P[o] += vx * h;
        P[o + 1] += vy * h;
        P[o + 2] += vz * h;
      }
      if (w.force && this.ext) {
        const X = this.ext,
          h2 = h * h;
        for (let i = 0; i < n; i++)
          if (im[i]) {
            P[i * 3] += X[0] * h2;
            P[i * 3 + 1] += X[1] * h2;
            P[i * 3 + 2] += X[2] * h2;
          }
      }
      if (this.solveConstraints) this.solveConstraints(h);
      else if (this.trackTension) {
        this.solveTracked(h);
      } else solveEdges(P, EI, L, CW, ne);
      const AT = this.att;
      for (let k = 0; k < this.attL.length; k++) {
        const a = AT[k * 2],
          b = AT[k * 2 + 1],
          dx = P[a] - P[b],
          dy = P[a + 1] - P[b + 1],
          dz = P[a + 2] - P[b + 2],
          m = this.attL[k];
        const l2 = dx * dx + dy * dy + dz * dz;
        if (l2 > m * m) {
          const c = m / Math.sqrt(l2);
          P[a] = P[b] + dx * c;
          P[a + 1] = P[b + 1] + dy * c;
          P[a + 2] = P[b + 2] + dz * c;
        }
      }
      if (this.strainIters) this.limitStrain(h);
      if (this.ntc || this.npairs) this.collide(hf, ih, (ns - s) * h);
      if (this.nmesh) this.collideMesh(ih);
      const vmax = this.maxSpeed,
        vmax2 = vmax * vmax;
      for (let i = 0; i < n; i++) {
        if (!im[i]) continue;
        const o = i * 3;
        let vx = (P[o] - Q[o]) * ih,
          vy = (P[o + 1] - Q[o + 1]) * ih,
          vz = (P[o + 2] - Q[o + 2]) * ih;
        const sp2 = vx * vx + vy * vy + vz * vz;
        if (!(sp2 < vmax2)) {
          const sp = Math.sqrt(sp2);
          if (Number.isFinite(sp)) {
            const c = vmax / sp;
            vx *= c;
            vy *= c;
            vz *= c;
          } else {
            vx = vy = vz = 0;
            if (Number.isFinite(Q[o])) {
              P[o] = Q[o];
              P[o + 1] = Q[o + 1];
              P[o + 2] = Q[o + 2];
            } else P[o] = P[o + 1] = P[o + 2] = 0;
            w.recovered++;
          }
        }
        V[o] = vx;
        V[o + 1] = vy;
        V[o + 2] = vz;
      }
    }
    if (this.trackTension) {
      const k = 1 / ns,
        a = this.tensionCount++ ? Math.min(1, dt * 20) : 1;
      for (let e = 0; e < ne; e++) this.tension[e] += (Math.max(0, this.tacc[e] * k) - this.tension[e]) * a;
    }
    this.pos.set(P);
  }
  sampleForce(w) {
    const o = (this.n >> 1) * 3;
    w.force(this.p[o], this.p[o + 1], this.p[o + 2], w.time, (this.ext ||= [0, 0, 0]));
  }
  noteTension(k, c, h) {
    const a = this.im[this.E[k * 2] / 3],
      b = this.im[this.E[k * 2 + 1] / 3];
    if (a + b > 0 && c > 0) this.tacc[k] += ((c / (a + b)) * this.pmass) / (h * h);
  }
  solveTracked(h) {
    const P = this.p,
      EI = this.E,
      L = this.L,
      CW = this.CW,
      ne = L.length;
    for (let k = 0; k < ne; k++) {
      const a = EI[k * 2],
        b = EI[k * 2 + 1],
        dx = P[b] - P[a],
        dy = P[b + 1] - P[a + 1],
        dz = P[b + 2] - P[a + 2];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-12,
        c = 1 - L[k] / l;
      const isS = k >= this.s0 && k < this.nStruct;
      if (c < 0 && isS && this.tensionOnly) continue;
      const ca = c * CW[k * 2],
        cb = c * CW[k * 2 + 1];
      P[a] += dx * ca;
      P[a + 1] += dy * ca;
      P[a + 2] += dz * ca;
      P[b] -= dx * cb;
      P[b + 1] -= dy * cb;
      P[b + 2] -= dz * cb;
      if (isS && c > 0) this.noteTension(k, (ca + cb) * l, h);
    }
  }
  limitStrain(h) {
    if (this.sweeps) return this.sweepLimit();
    const P = this.p,
      EI = this.E,
      L = this.L,
      im = this.im,
      s0 = this.s0,
      ne = this.nStruct - s0,
      s = 1 + this.strain;
    for (let it = 0; it < this.strainIters; it++) {
      let any = false;
      for (let j = 0; j < ne; j++) {
        const k = s0 + (it & 1 ? ne - 1 - j : j),
          a = EI[k * 2],
          b = EI[k * 2 + 1],
          m = L[k] * s;
        const dx = P[b] - P[a],
          dy = P[b + 1] - P[a + 1],
          dz = P[b + 2] - P[a + 2],
          l2 = dx * dx + dy * dy + dz * dz;
        if (l2 <= m * m) continue;
        const wa = im[a / 3],
          wb = im[b / 3],
          t = wa + wb;
        if (t <= 0) continue;
        const l = Math.sqrt(l2),
          c = (l - m) / (l * t);
        any = true;
        P[a] += dx * c * wa;
        P[a + 1] += dy * c * wa;
        P[a + 2] += dz * c * wa;
        P[b] -= dx * c * wb;
        P[b + 1] -= dy * c * wb;
        P[b + 2] -= dz * c * wb;
        if (!this.chain) this.noteTension(k, l - m, h);
      }
      if (!any) break;
    }
  }
  ftl(A, from, to, s) {
    const d = to > from ? 1 : -1;
    for (let i = from; i !== to; i += d) {
      const a = i * 3,
        b = (i + d) * 3,
        m = this.L[Math.min(i, i + d)] * s,
        dx = A[b] - A[a],
        dy = A[b + 1] - A[a + 1],
        dz = A[b + 2] - A[a + 2],
        l2 = dx * dx + dy * dy + dz * dz;
      if (l2 > m * m) {
        const c = m / Math.sqrt(l2);
        A[b] = A[a] + dx * c;
        A[b + 1] = A[a + 1] + dy * c;
        A[b + 2] = A[a + 2] + dz * c;
      }
    }
  }
  sweepLimit() {
    const P = this.p,
      W = this.sweeps,
      s = 1 + this.strain - 1e-5;
    if (!W.length) return;
    let over = false;
    for (let k = 0; k < this.nStruct && !over; k++) {
      const o = k * 3,
        dx = P[o + 3] - P[o],
        dy = P[o + 4] - P[o + 1],
        dz = P[o + 5] - P[o + 2],
        m = this.L[k] * s;
      over = dx * dx + dy * dy + dz * dz > m * m;
    }
    if (!over) return;
    if (W[0] > 0) this.ftl(P, W[0], 0, s);
    if (W[W.length - 1] < this.n - 1) this.ftl(P, W[W.length - 1], this.n - 1, s);
    const A = this.ftlA || (this.ftlA = new Float64Array(this.n * 3));
    for (let q = 0; q + 1 < W.length; q++) {
      const i0 = W[q],
        i1 = W[q + 1];
      if (i1 - i0 < 2) continue;
      for (let it = 0, ss = s; it < 6; it++) {
        if (it) ss = Math.max(0.98, ss - 0.003);
        for (let o = i0 * 3; o < i1 * 3 + 3; o++) A[o] = P[o];
        this.ftl(A, i1, i0 + 1, ss);
        this.ftl(P, i0, i1 - 1, ss);
        for (let i = i0 + 1; i < i1; i++) {
          const u = (i - i0) / (i1 - i0);
          for (let c = i * 3; c < i * 3 + 3; c++) P[c] += (A[c] - P[c]) * u;
        }
        let bad = false;
        for (let k = i0; k < i1 && !bad; k++) {
          const o = k * 3,
            m = this.L[k] * (s + 2e-4);
          bad = (P[o + 3] - P[o]) ** 2 + (P[o + 4] - P[o + 1]) ** 2 + (P[o + 5] - P[o + 2]) ** 2 > m * m;
        }
        if (!bad) break;
      }
    }
  }
  maxStretch() {
    let m = 0;
    const P = this.p,
      ne = this.nStruct < 0 ? this.L.length : this.nStruct;
    for (let k = this.s0; k < ne; k++) {
      const a = this.E[k * 2],
        b = this.E[k * 2 + 1];
      m = Math.max(m, Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]) / this.L[k] - 1);
    }
    return m;
  }
  peakTension() {
    let m = 0;
    const ne = this.nStruct < 0 ? this.L.length : this.nStruct;
    for (let k = this.s0; k < ne; k++) if (this.tension[k] > m) m = this.tension[k];
    return m;
  }
  meshContacts(cw, dt) {
    const P = this.p,
      V = this.v,
      C = this.clear,
      n = this.n,
      r = this.radius,
      tmp = plane2;
    let cnt = 0;
    for (let i = 0; i < n; i++) {
      this.mpc[i] = 0;
      if (!this.im[i] || this.skipW[i]) continue;
      const o = i * 3,
        x = P[o],
        y = P[o + 1],
        z = P[o + 2],
        q = i * 4;
      const reach = r + 0.03 + 1.5 * Math.sqrt(V[o] * V[o] + V[o + 1] * V[o + 1] + V[o + 2] * V[o + 2]) * dt;
      const mx = x - C[q],
        my = y - C[q + 1],
        mz = z - C[q + 2];
      if (C[q + 3] > 0 && C[q + 3] - Math.sqrt(mx * mx + my * my + mz * mz) > reach) continue;
      const look = Math.max(reach * 2, 0.5);
      C[q] = x;
      C[q + 1] = y;
      C[q + 2] = z;
      const t = cw.nearest(x, y, z, look);
      if (t === -1) {
        C[q + 3] = look;
        continue;
      }
      const d = cw.q[0];
      if (d > reach) {
        C[q + 3] = d;
        continue;
      }
      C[q + 3] = -1;
      const base = i * 14,
        M = this.mpl;
      let k = 1;
      if (d > 0) k = cw.gather(x, y, z, reach, tmp, 2);
      else {
        for (let c = 0; c < 6; c++) tmp[c] = cw.q[c + 1];
      }
      for (let c = 0; c < k * 7; c++) M[base + c] = tmp[c];
      this.mpc[i] = k;
      cnt++;
    }
    this.nmesh = cnt;
  }
  collideMesh(ih) {
    const P = this.p,
      M = this.mpl,
      r = this.radius;
    for (let i = 0; i < this.n; i++) {
      const k = this.mpc[i];
      if (!k) continue;
      const o = i * 3;
      for (let c = 0; c < k; c++) {
        const b = i * 14 + c * 7,
          nx = M[b + 3],
          ny = M[b + 4],
          nz = M[b + 5];
        const pen = r - ((P[o] - M[b]) * nx + (P[o + 1] - M[b + 1]) * ny + (P[o + 2] - M[b + 2]) * nz);
        if (pen > 0) this.resolve(i, nx, ny, nz, pen, 0, 0, 0, ih);
      }
    }
  }
  resolve(i, nx, ny, nz, pen, sx, sy, sz, ih) {
    const P = this.p,
      Q = this.prev,
      o = i * 3,
      r = this.radius;
    let push = pen,
      load = pen;
    if (this.alphaC > 0) {
      const w = this.wim[i],
        at = this.alphaC * ih * ih,
        cap = this.squash * r;
      push = pen * (w / (w + at));
      if (pen - push > cap) push = pen - cap;
      const comp = (pen - push) / r;
      if (comp > this.compression[i]) this.compression[i] = comp;
      load = push;
    }
    P[o] += nx * push;
    P[o + 1] += ny * push;
    P[o + 2] += nz * push;
    const pr = ((load / this.wim[i]) * ih * ih) / this.parea;
    if (pr > this.pressure[i]) this.pressure[i] = pr;
    this.contactNormal[o] = nx;
    this.contactNormal[o + 1] = ny;
    this.contactNormal[o + 2] = nz;
    let dx = P[o] - Q[o] - sx,
      dy = P[o + 1] - Q[o + 1] - sy,
      dz = P[o + 2] - Q[o + 2] - sz;
    const dn = dx * nx + dy * ny + dz * nz;
    dx -= dn * nx;
    dy -= dn * ny;
    dz -= dn * nz;
    const tl = Math.sqrt(dx * dx + dy * dy + dz * dz),
      lim = this.friction * Math.min(load, 0.05),
      k = tl <= lim ? 1 : lim / tl;
    P[o] -= dx * k;
    P[o + 1] -= dy * k;
    P[o + 2] -= dz * k;
    const drop = this.alphaC > 0 ? Math.min(1, this.contactDamp * (dn > 0 ? 1.2 : 0.4)) * dn : dn > 0 ? dn : 0;
    Q[o] += drop * nx;
    Q[o + 1] += drop * ny;
    Q[o + 2] += drop * nz;
  }
  candidates(hf, dt) {
    const P = this.p,
      V = this.v,
      n = this.n,
      im = this.im;
    let v2 = 0;
    for (let o = 0; o < n * 3; o += 3) {
      const q = V[o] * V[o] + V[o + 1] * V[o + 1] + V[o + 2] * V[o + 2];
      if (q > v2) v2 = q;
    }
    const mg = this.radius + 0.1 + 1.5 * Math.sqrt(v2) * dt;
    let nt = 0,
      np = 0;
    if (hf) {
      this.hmax = hf.maxIn(this.bb[0], this.bb[1], this.bb[2], this.bb[3]);
      for (let i = 0; i < n; i++) if (im[i] && P[i * 3 + 1] - mg < this.hmax) this.tc[nt++] = i;
    }
    for (let s = 0; s < this.nn; s++) {
      const S = this.near[s],
        B = S.body,
        bv = B.vel,
        m = mg + Math.abs(bv[0] * dt) + Math.abs(bv[1] * dt) + Math.abs(bv[2] * dt) + 0.05;
      const x0 = S.minX - m,
        x1 = S.maxX + m,
        y0 = S.minY - m,
        y1 = S.maxY + m,
        z0 = S.minZ - m,
        z1 = S.maxZ + m;
      const own = B.pinnedSystems !== null && B.pinnedSystems.includes(this);
      if (this.pairs.length < 2 * (np + n)) {
        const a = new Int32Array(4 * (np + n));
        a.set(this.pairs);
        this.pairs = a;
      }
      for (let i = 0; i < n; i++) {
        const o = i * 3,
          x = P[o];
        if (x < x0 || x > x1) continue;
        const y = P[o + 1],
          z = P[o + 2];
        if (y < y0 || y > y1 || z < z0 || z > z1 || !im[i] || (own && this.skip[i])) continue;
        this.pairs[np * 2] = i;
        this.pairs[np * 2 + 1] = s;
        np++;
      }
    }
    this.ntc = nt;
    this.npairs = np;
  }
  collide(hf, ih, back) {
    const P = this.p,
      Q = this.prev,
      r = this.radius,
      mu = this.friction,
      near = this.near,
      hmax = this.hmax;
    for (let t = 0; t < this.ntc; t++) {
      const o = this.tc[t] * 3;
      if (P[o + 1] < hmax + r && hf.has(P[o], P[o + 2])) {
        const H = hf.sample(P[o], P[o + 2]);
        const ny = 1 / Math.sqrt(1 + hf.gx * hf.gx + hf.gz * hf.gz),
          gap = P[o + 1] - H,
          pen = r - gap * ny;
        if (pen > 0) {
          const nx = -hf.gx * ny,
            nz = -hf.gz * ny;
          if (gap < -0.2) P[o + 1] = H + r / Math.max(ny, 0.3) - pen;
          this.resolve(this.tc[t], nx, ny, nz, pen, 0, 0, 0, ih);
        }
      }
    }
    for (let t = 0; t < this.npairs; t++) {
      const o = this.pairs[t * 2] * 3,
        sh = near[this.pairs[t * 2 + 1]],
        B = sh.body;
      const bx = B.vel[0] * back,
        by = B.vel[1] * back,
        bz = B.vel[2] * back;
      const x = P[o] + bx,
        y = P[o + 1] + by,
        z = P[o + 2] + bz;
      if (
        x < sh.minX - r ||
        x > sh.maxX + r ||
        y < sh.minY - r ||
        y > sh.maxY + r ||
        z < sh.minZ - r ||
        z > sh.maxZ + r
      )
        continue;
      const d = shapeDistance(sh, x, y, z, r, n4);
      if (d >= 0) continue;
      const rx = x - B.c[0],
        ry = y - B.c[1],
        rz = z - B.c[2],
        W = B.angVel,
        i = this.pairs[t * 2],
        p0 = P[o],
        p1 = P[o + 1],
        p2 = P[o + 2];
      this.resolve(
        i,
        n4[0],
        n4[1],
        n4[2],
        -d,
        (B.vel[0] + W[1] * rz - W[2] * ry) / ih,
        (B.vel[1] + W[2] * rx - W[0] * rz) / ih,
        (B.vel[2] + W[0] * ry - W[1] * rx) / ih,
        ih,
      );
      if (this.coupling && B.invMass) {
        const s = (this.coupling * ih) / this.wim[i];
        this.react[0] = (p0 - P[o]) * s;
        this.react[1] = (p1 - P[o + 1]) * s;
        this.react[2] = (p2 - P[o + 2]) * s;
        this.world.applyImpulse(B, this.react, [x, y, z]);
      }
    }
  }
}

export class Rope extends Particles {
  constructor(w, d) {
    let pts = d.points,
      segs = d.segments,
      slack = d.slack;
    let A = d.a,
      B = d.b;
    if (
      pts &&
      !Array.isArray(pts[0]) &&
      !ArrayBuffer.isView(pts[0]) &&
      (pts.a !== undefined || (pts.length === 4 && typeof pts[2] === 'number'))
    ) {
      if (Array.isArray(pts)) [A = d.a, B = d.b, segs = d.segments, slack = d.slack] = pts;
      else ({ a: A = d.a, b: B = d.b, segments: segs = d.segments, slack = d.slack } = pts);
      pts = null;
    }
    const anA = A == null ? null : makeAnchor(w, A),
      anB = B == null ? null : makeAnchor(w, B);
    let segLen = null;
    if (!pts) {
      if (!anA || !anB) throw new Error('rope needs points or both a and b');
      segs = Math.max(1, segs ?? 20);
      slack = slack ?? 0.1;
      const pa = anchorWorld(anA, [0, 0, 0]),
        pb = anchorWorld(anB, [0, 0, 0]);
      const span = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]) || 1;
      const total = d.length ?? span * (1 + slack),
        sag = Math.sqrt((Math.max(0, total - span) * span * 3) / 8);
      pts = [];
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        pts.push([
          pa[0] + (pb[0] - pa[0]) * t,
          pa[1] + (pb[1] - pa[1]) * t - 4 * sag * t * (1 - t),
          pa[2] + (pb[2] - pa[2]) * t,
        ]);
      }
      segLen = total / segs;
    }
    super(w, pts.length, { maxStrain: 0.02, strainIterations: 2, ...d });
    this.massPerM = d.massPerM ?? Math.max(0.05, Math.PI * this.radius * this.radius * 1100);
    this.substeps = d.substeps ?? Math.max(1, Math.round(240 / w.hz));
    if (segLen && w.cw && this.collideTerrain)
      for (let i = 1; i < pts.length - 1; i++) {
        const u = i / segs,
          cy = (1 - u) * pts[0][1] + u * pts[pts.length - 1][1],
          q = pts[i];
        const hit = w.cw.raycast(q[0], cy, q[2], 0, -1, 0, cy - q[1] + this.radius, w.cw.ray);
        if (hit) q[1] = hit.point[1] + this.radius;
      }
    pts.forEach((q, i) => this.p.set([q[0], q[1], q[2]], i * 3));
    const bend = d.bendStiffness ?? 0.05;
    const cum = [0];
    for (let i = 0; i < this.n - 1; i++) {
      this.edge(i, i + 1, 1, segLen ?? undefined);
      cum.push(cum[i] + this.el[i]);
    }
    this.length = cum[this.n - 1];
    this.segLen = this.length / Math.max(1, this.n - 1);
    if (bend > 0)
      for (let i = 0; i < this.n - 2; i++) this.edge(i, i + 2, Math.min(1, bend) * 0.5, cum[i + 2] - cum[i]);
    if (anA) {
      this.pins.push({ i: 0, an: anA });
    }
    if (anB) this.pins.push({ i: this.n - 1, an: anB });
    if (d.pins) for (const q of d.pins) this.pin(Array.isArray(q) ? q[0] : q, q[1]);
    this.nStruct = Math.max(0, this.n - 1);
    this.pmass = this.massPerM * Math.max(1e-3, this.segLen);
    this.parea = 2 * this.radius * Math.max(1e-3, this.segLen);
    this.trackTension = true;
    for (const [i, m] of d.masses || []) this.im[i] = this.pmass / (this.pmass + m);
    this.build();
    for (let i = 0; i < this.n; i++) this.wim[i] = Math.max(1e-6, this.im[i]) / this.pmass;
    const EA = d.EA ?? 2e5 * Math.max(1, (this.radius / 0.01) ** 2);
    this.alpha = d.compliance ?? (this.segLen / EA || 0);
    this.chain = new Float64Array(this.nStruct * 8);
    this.cacc = new Float64Array(this.nStruct);
    this.chainIters = d.chainIterations ?? (d.masses ? 4 : 2);
    this.cum = Float64Array.from(cum);
    if (d.chainSolve === false)
      this.attachments((i0) => cum.map((c) => Math.abs(c - cum[i0])), 1 + (this.strain ?? 0.01));
    if (d.chainSolve === false) this.solveConstraints = null;
    const sw = [...new Set(this.pins.map((q) => q.i))].sort((a, b) => a - b);
    if (d.chainSolve !== false) this.sweeps = Int32Array.from(sw);
    this.tether =
      d.carry && anA && anB ? w.addTether({ a: A, b: B, length: this.length, breakForce: d.breakForce }) : null;
    this.kAero = (0.5 * AIR_DENSITY * 1.2 * 2 * this.radius * this.drag) / this.massPerM;
  }
  solveConstraints(h) {
    const P = this.p,
      ne = this.nStruct,
      L = this.L,
      im = this.im,
      S = this.chain,
      wpm = 1 / this.pmass;
    for (let k = ne; k < L.length; k++) {
      const a = this.E[k * 2],
        b = this.E[k * 2 + 1],
        dx = P[b] - P[a],
        dy = P[b + 1] - P[a + 1],
        dz = P[b + 2] - P[a + 2];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-12,
        c = 1 - L[k] / l,
        ca = c * this.CW[k * 2],
        cb = c * this.CW[k * 2 + 1];
      P[a] += dx * ca;
      P[a + 1] += dy * ca;
      P[a + 2] += dz * ca;
      P[b] -= dx * cb;
      P[b + 1] -= dy * cb;
      P[b + 2] -= dz * cb;
    }
    const at = this.alpha / (h * h) / wpm;
    const acc = this.cacc;
    acc.fill(0);
    for (let k = 0; k < ne; k++) S[k * 8 + 7] = im[k] + im[k + 1] > 0 ? 1 : 0;
    for (let outer = 0; outer < this.chainIters; outer++) {
      let res = 0;
      for (let k = 0; k < ne; k++) {
        const a = k * 3,
          s = k * 8,
          dx = P[a + 3] - P[a],
          dy = P[a + 4] - P[a + 1],
          dz = P[a + 5] - P[a + 2],
          l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-12;
        S[s] = dx / l;
        S[s + 1] = dy / l;
        S[s + 2] = dz / l;
        S[s + 3] = l - L[k];
        if (S[s + 7] && (l - L[k]) / L[k] > res) res = (l - L[k]) / L[k];
      }
      if (outer > 0 && res < 0.002) break;
      for (let pass = outer ? 1 : 0; pass < 2; pass++) {
        for (let k = 0; k < ne; k++) {
          const s = k * 8,
            on = S[s + 7];
          let dg = on ? im[k] + im[k + 1] + at + 1e-9 : 1,
            rh = on ? -S[s + 3] - at * acc[k] : 0;
          S[s + 5] =
            k > 0 && on && S[s - 1] ? -im[k] * (S[s] * S[s - 8] + S[s + 1] * S[s - 7] + S[s + 2] * S[s - 6]) : 0;
          if (k > 0) {
            const f = S[s + 5] / S[s - 4];
            dg -= f * S[s + 5];
            rh -= f * S[s - 2];
          }
          S[s + 4] = dg;
          S[s + 6] = rh;
        }
        for (let k = ne - 1; k >= 0; k--) {
          const s = k * 8;
          S[s + 6] = (S[s + 6] - (k < ne - 1 ? S[s + 13] * S[s + 14] : 0)) / S[s + 4];
        }
        if (pass) break;
        let drop = false;
        for (let k = 0; k < ne; k++)
          if (S[k * 8 + 6] > 1e-12) {
            drop = true;
            break;
          }
        if (!drop) break;
        for (let k = 0; k < ne; k++) if (S[k * 8 + 6] > 1e-12) S[k * 8 + 7] = 0;
      }
      for (let k = 0; k < ne; k++) {
        const s = k * 8,
          lam = S[s + 6];
        if (!S[s + 7] || lam === 0) continue;
        const a = k * 3,
          wa = -im[k] * lam,
          wb = im[k + 1] * lam;
        P[a] += S[s] * wa;
        P[a + 1] += S[s + 1] * wa;
        P[a + 2] += S[s + 2] * wa;
        P[a + 3] += S[s] * wb;
        P[a + 4] += S[s + 1] * wb;
        P[a + 5] += S[s + 2] * wb;
        acc[k] += lam;
      }
    }
    if (this.tether && !this.tether.broken && this.tether.enabled) {
      for (let k = 0; k < ne; k++) this.tacc[k] += Math.max(0, this.tether.tension || 0);
      return;
    }
    for (let k = 0; k < ne; k++) if (acc[k] < 0) this.tacc[k] += (-acc[k] * this.pmass) / (h * h);
  }
  prepareEnv() {
    const w = this.world,
      E = this.env,
      n = this.n;
    this.wet = false;
    if (!w.wind && !w.water) {
      for (let i = 0; i < n; i++) {
        E[i * 8] = E[i * 8 + 1] = E[i * 8 + 2] = 0;
        E[i * 8 + 3] = -1e30;
      }
      return;
    }
    for (let i = 0; i < n; i++) {
      if (i % 3 === 0) this.sampleEnv(i);
      else {
        const o = i * 8,
          q = o - (i % 3) * 8;
        for (let c = 0; c < 7; c++) E[o + c] = E[q + c];
      }
    }
  }
  aero(h) {
    const n = this.n,
      P = this.p,
      V = this.v,
      E = this.env;
    for (let i = 0; i < n; i++) {
      const e = i * 8,
        o = i * 3;
      if (P[o + 1] < E[e + 3] || !this.im[i]) continue;
      const a = Math.max(0, i - 1) * 3,
        b = Math.min(n - 1, i + 1) * 3;
      let tx = P[b] - P[a],
        ty = P[b + 1] - P[a + 1],
        tz = P[b + 2] - P[a + 2];
      const tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
      tx /= tl;
      ty /= tl;
      tz /= tl;
      let ux = E[e] - V[o],
        uy = E[e + 1] - V[o + 1],
        uz = E[e + 2] - V[o + 2];
      const ut = 0.95 * (ux * tx + uy * ty + uz * tz);
      ux -= ut * tx;
      uy -= ut * ty;
      uz -= ut * tz;
      const k = this.kAero * Math.sqrt(ux * ux + uy * uy + uz * uz) * h,
        c = k / (1 + k);
      V[o] += ux * c;
      V[o + 1] += uy * c;
      V[o + 2] += uz * c;
    }
  }
}

export class Cloth extends Particles {
  constructor(w, d) {
    const nu = Math.max(2, d.nu ?? 16),
      nv = Math.max(2, d.nv ?? 12);
    super(w, nu * nv, { ...d, damping: d.damping ?? 0.3, friction: d.friction ?? 0.4 });
    this.nu = nu;
    this.nv = nv;
    const O = d.origin || [0, 0, 0],
      U = d.u || [2, 0, 0],
      Vv = d.v || [0, -1.2, 0];
    const lu = Math.hypot(...U),
      lv = Math.hypot(...Vv);
    this.du = lu / Math.max(1, nu - 1);
    this.dv = lv / Math.max(1, nv - 1);
    this.massPerM2 = d.massPerM2 ?? 0.25;
    this.size = Math.max(lu, lv);
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++)
        for (let c = 0; c < 3; c++)
          this.p[(i + nu * j) * 3 + c] = O[c] + (U[c] * i) / (nu - 1) + (Vv[c] * j) / (nv - 1);
    if (d.radius == null) this.radius = Math.min(0.03, 0.25 * Math.min(this.du, this.dv));
    const bend = Math.min(1, Math.max(0, d.bendStiffness ?? 0.2)),
      id = (i, j) => i + nu * j;
    const T = [];
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        if (i < nu - 1 && j < nv - 1) {
          const a = id(i, j),
            b = id(i + 1, j),
            c = id(i, j + 1),
            e = id(i + 1, j + 1);
          if ((i + j) & 1) {
            T.push(a, b, c, b, e, c);
            this.edge(b, c, 0.5);
          } else {
            T.push(a, b, e, a, e, c);
            this.edge(a, e, 0.5);
          }
        }
        if (bend > 0) {
          if (i < nu - 2) this.edge(id(i, j), id(i + 2, j), bend * 0.5);
          if (j < nv - 2) this.edge(id(i, j), id(i, j + 2), bend * 0.5);
        }
      }
    this.s0 = this.el.length;
    const st = d.stretch ?? 1;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        if (i < nu - 1) this.edge(id(i, j), id(i + 1, j), st);
        if (j < nv - 1) this.edge(id(i, j), id(i, j + 1), st);
      }
    this.nStruct = this.el.length;
    this.trackTension = d.trackTension ?? false;
    this.pmass = this.du * this.dv * this.massPerM2;
    this.parea = this.du * this.dv;
    this.tris = Int32Array.from(T);
    this.atri = this.tris.map((x) => x * 3);
    this.invMass = new Float64Array(this.n);
    const cellM = this.du * this.dv * this.massPerM2;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const f = (i === 0 || i === nu - 1 ? 0.5 : 1) * (j === 0 || j === nv - 1 ? 0.5 : 1);
        this.invMass[id(i, j)] = 1 / (cellM * f);
      }
    this.acc = new Float64Array(this.n * 4);
    this.accT = new Float64Array(this.n * 3);
    for (const q of d.pins || []) this.pin(id(q[0], q[1]), q[2] ?? q.anchor);
    this.flutter = d.flutter ?? 0.12;
    this.phase = (w.cloths.length * 1.7) % 6.28;
    this.adv = 0.5;
    this.build();
    this.attachments(
      (i0) => {
        const D = [];
        for (let j = 0; j < nv; j++)
          for (let i = 0; i < nu; i++) D.push(Math.hypot((i - (i0 % nu)) * this.du, (j - ((i0 / nu) | 0)) * this.dv));
        return D;
      },
      1 + (this.strain ?? 0.02),
    );
    for (let i = 0; i < this.n; i++) this.wim[i] = this.invMass[i];
    this.gs = Math.max(1, Math.floor(Math.max(nu, nv) / 4));
  }
  prepareEnv(dt) {
    const w = this.world,
      E = this.env,
      { nu, nv, gs } = this,
      P = this.p;
    this.wet = false;
    if (!w.wind && !w.water) {
      for (let i = 0; i < this.n; i++) {
        const e = i * 8;
        E[e] = E[e + 1] = E[e + 2] = 0;
        E[e + 3] = -1e30;
      }
      return;
    }
    for (let j = 0; j < nv; j += gs)
      for (let i = 0; i < nu; i += gs) {
        const s = Math.min(nu - 1, i + (gs >> 1)) + nu * Math.min(nv - 1, j + (gs >> 1));
        this.sampleEnv(s);
        for (let y = j; y < Math.min(nv, j + gs); y++)
          for (let x = i; x < Math.min(nu, i + gs); x++) {
            const t = x + nu * y;
            if (t !== s) for (let c = 0; c < 7; c++) E[t * 8 + c] = E[s * 8 + c];
          }
      }
    const fl = this.flutter,
      wx = E[0],
      wy = E[1],
      wz = E[2],
      ws = Math.sqrt(wx * wx + wy * wy + wz * wz);
    if (!(fl > 0 && ws > 0.5)) return;
    const wl = (2 * Math.PI) / (0.8 * this.size),
      hx = wx / ws,
      hy = wy / ws,
      hz = wz / ws;
    this.adv += Math.min(ws, 18) * wl * 0.6 * dt;
    const adv = this.adv,
      ph = this.phase,
      amp = fl * ws,
      ox = P[0],
      oy = P[1],
      oz = P[2];
    for (let j = 0, o = 0; j < nv; j++) {
      const jj = (j * 12) / nv;
      for (let i = 0; i < nu; i++, o += 3) {
        const s = ((P[o] - ox) * hx + (P[o + 1] - oy) * hy + (P[o + 2] - oz) * hz) * wl;
        const g1 =
          amp * (Math.sin(s - adv + ph + jj * 0.15) + 0.6 * Math.sin(1.9 * s - 1.73 * adv + 2 * ph - 0.2 * jj));
        const e = (o / 3) * 8;
        E[e] -= hz * g1;
        E[e + 2] += hx * g1;
        E[e + 1] += 0.5 * amp * Math.sin(1.3 * s - 1.21 * adv + 4 * ph);
      }
    }
  }
  aero(h) {
    const P = this.p,
      V = this.v,
      E = this.env,
      T = this.atri,
      A = this.acc,
      G = this.accT,
      IM = this.invMass;
    A.fill(0);
    G.fill(0);
    const rho = (0.5 * AIR_DENSITY * 1.2 * this.drag) / 6;
    const nt = T.length;
    for (let q = 0; q < nt; q += 3) {
      const a = T[q],
        b = T[q + 1],
        c = T[q + 2],
        ia = a / 3,
        A0 = ia * 4,
        B0 = (b / 3) * 4,
        C0 = (c / 3) * 4,
        e = ia * 8;
      const px = P[a],
        py = P[a + 1],
        pz = P[a + 2];
      if (py < E[e + 3]) continue;
      const ux = P[b] - px,
        uy = P[b + 1] - py,
        uz = P[b + 2] - pz,
        vx = P[c] - px,
        vy = P[c + 1] - py,
        vz = P[c + 2] - pz;
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-15;
      const rx = E[e] - (V[a] + V[b] + V[c]) * (1 / 3),
        ry = E[e + 1] - (V[a + 1] + V[b + 1] + V[c + 1]) * (1 / 3),
        rz = E[e + 2] - (V[a + 2] + V[b + 2] + V[c + 2]) * (1 / 3);
      const k = rho * nl * Math.sqrt(rx * rx + ry * ry + rz * rz),
        f = (k * (rx * nx + ry * ny + rz * nz)) / (nl * nl);
      nx *= f;
      ny *= f;
      nz *= f;
      const kt = 0.03 * k,
        tx = kt * rx,
        ty = kt * ry,
        tz = kt * rz;
      A[A0] += nx;
      A[A0 + 1] += ny;
      A[A0 + 2] += nz;
      A[A0 + 3] += k;
      G[a] += tx;
      G[a + 1] += ty;
      G[a + 2] += tz;
      A[B0] += nx;
      A[B0 + 1] += ny;
      A[B0 + 2] += nz;
      A[B0 + 3] += k;
      G[b] += tx;
      G[b + 1] += ty;
      G[b + 2] += tz;
      A[C0] += nx;
      A[C0 + 1] += ny;
      A[C0 + 2] += nz;
      A[C0 + 3] += k;
      G[c] += tx;
      G[c + 1] += ty;
      G[c + 2] += tz;
    }
    const n = this.n;
    for (let i = 0; i < n; i++) {
      const o = i * 3,
        c = i * 4,
        im = IM[i] * h,
        k = A[c + 3] * im;
      const s1 = im / (1 + k),
        s2 = im / (1 + 0.03 * k);
      V[o] += A[c] * s1 + G[o] * s2;
      V[o + 1] += A[c + 1] * s1 + G[o + 1] * s2;
      V[o + 2] += A[c + 2] * s1 + G[o + 2] * s2;
    }
  }
  computeNormals(out = (this.normals ||= new Float32Array(this.n * 3))) {
    const P = this.pos,
      nu = this.nu,
      nv = this.nv;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = ((i > 0 ? i - 1 : i) + nu * j) * 3,
          b = ((i < nu - 1 ? i + 1 : i) + nu * j) * 3,
          c = (i + nu * (j > 0 ? j - 1 : j)) * 3,
          d = (i + nu * (j < nv - 1 ? j + 1 : j)) * 3;
        const ux = P[b] - P[a],
          uy = P[b + 1] - P[a + 1],
          uz = P[b + 2] - P[a + 2],
          vx = P[d] - P[c],
          vy = P[d + 1] - P[c + 1],
          vz = P[d + 2] - P[c + 2];
        const x = uy * vz - uz * vy,
          y = uz * vx - ux * vz,
          z = ux * vy - uy * vx,
          l = Math.hypot(x, y, z) || 1,
          o = (i + nu * j) * 3;
        out[o] = x / l;
        out[o + 1] = y / l;
        out[o + 2] = z / l;
      }
    return out;
  }
}
