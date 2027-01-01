import { Heightfield } from './collide.js';
import { Body, RigidSolver, SS, WATER_DENSITY } from './rigid.js';
import { Tether, Joint } from './joints.js';
import { Rope, Cloth, shapeDistance } from './particles.js';
import { Track } from './track.js';
import { Net, SoftBody } from './soft.js';

export { Net, SoftBody, Track, Body, Tether, Joint, Rope, Cloth, shapeDistance };

const fv = [0, 0, 0];

export class World {
  constructor(o = {}) {
    const g = o.gravity ?? 9.81;
    this.g = typeof g === 'number' ? g : -g[1];
    this.hz = o.hz ?? 120;
    this.dt = 1 / this.hz;
    this.substeps = o.substeps ?? 4;
    this.iterations = o.iterations ?? 1;
    this.contactHz = o.contactHz ?? 30;
    this.maxMassRatio = o.maxMassRatio ?? 10;
    this.time = o.time ?? 0;
    this.acc = 0;
    this.waterDensity = o.waterDensity ?? WATER_DENSITY;
    this.waveSlopeForce = o.waveSlopeForce ?? 0.5;
    this.maxSpeed = o.maxSpeed ?? 80;
    this.maxAngSpeed = o.maxAngSpeed ?? 40;
    this.maxAccel = o.maxAccel ?? 400;
    this.bounceSpeed = o.bounceSpeed ?? 0.8;
    this.impactSpeed = o.impactSpeed ?? 0.8;
    this.splashSpeed = o.splashSpeed ?? 0.8;
    this.water = null;
    this.wind = null;
    this.onImpact = null;
    this.onSplash = null;
    this.bodies = [];
    this.tethers = [];
    this.joints = [];
    this.ropes = [];
    this.cloths = [];
    this.softs = [];
    this.links = [];
    this.hf = null;
    this.cw = null;
    this.t0 = this.time;
    this.ticks = 0;
    this.tLast = this.time;
    this.shapeCount = 0;
    this.recovered = 0;
    this.forced = false;
    this.solver = new RigidSolver(this);
    this.evPoint = [0, 0, 0];
  }
  get gravity() {
    return this.g;
  }
  set gravity(v) {
    this.g = typeof v === 'number' ? v : -v[1];
  }
  setHeightfield(d) {
    this.hf = d ? new Heightfield(d) : null;
    return this.hf;
  }
  setCollision(cw) {
    this.cw = cw;
    return cw;
  }
  heightAt(x, z) {
    if (this.cw) return this.cw.heightAt(x, z);
    return this.hf ? this.hf.sample(x, z) : -Infinity;
  }
  normalAt(x, z, out = [0, 1, 0]) {
    if (this.cw) return this.cw.normalAt(x, z, out);
    if (!this.hf) {
      out[0] = 0;
      out[1] = 1;
      out[2] = 0;
      return out;
    }
    this.hf.sample(x, z);
    const gx = this.hf.gx,
      gz = this.hf.gz,
      l = Math.sqrt(gx * gx + 1 + gz * gz);
    out[0] = -gx / l;
    out[1] = 1 / l;
    out[2] = -gz / l;
    return out;
  }
  addBody(d) {
    const b = new Body(this, d, this.bodies.length);
    for (const s of b.shapes) s.idx = this.shapeCount++;
    this.bodies.push(b);
    this.solver.grow(this.bodies.length);
    return b;
  }
  addCollider(d) {
    return this.addBody({ ...d, mass: 0, shapes: d.shapes || [d] });
  }
  getBody(name) {
    return this.bodies.find((b) => b.name === name) || null;
  }
  addTether(d) {
    const t = new Tether(this, d);
    this.tethers.push(t);
    this.links.push(t);
    return t;
  }
  addJoint(d) {
    const j = new Joint(this, d);
    this.joints.push(j);
    this.links.push(j);
    return j;
  }
  addHinge(d) {
    return this.addJoint({ axis: [0, 1, 0], ...d });
  }
  addBallJoint(d) {
    return this.addJoint({ ...d, axis: null });
  }
  addRope(d) {
    const r = new Rope(this, d);
    this.ropes.push(r);
    return r;
  }
  addNet(d) {
    const s = new Net(this, d);
    s.kind = 'net';
    this.softs.push(s);
    return s;
  }
  addSoftBody(d) {
    const s = new SoftBody(this, d);
    s.kind = 'soft';
    this.softs.push(s);
    return s;
  }
  addCloth(d) {
    const c = new Cloth(this, d);
    this.cloths.push(c);
    return c;
  }
  applyForce(b, f, at) {
    if (!b.invMass) return;
    const F = b.force;
    F[0] += f[0];
    F[1] += f[1];
    F[2] += f[2];
    this.forced = true;
    if (at) {
      const x = at[0] - b.c[0],
        y = at[1] - b.c[1],
        z = at[2] - b.c[2];
      F[3] += y * f[2] - z * f[1];
      F[4] += z * f[0] - x * f[2];
      F[5] += x * f[1] - y * f[0];
    }
  }
  applyTorque(b, t) {
    if (!b.invMass) return;
    b.force[3] += t[0];
    b.force[4] += t[1];
    b.force[5] += t[2];
    this.forced = true;
  }
  applyImpulse(b, j, at) {
    if (!b.invMass) return;
    for (let i = 0; i < 3; i++) b.vel[i] += j[i] * b.invMass;
    if (at) {
      const x = at[0] - b.c[0],
        y = at[1] - b.c[1],
        z = at[2] - b.c[2],
        m = b.R;
      const tx = y * j[2] - z * j[1],
        ty = z * j[0] - x * j[2],
        tz = x * j[1] - y * j[0];
      for (let k = 0; k < 3; k++) {
        const d = (m[k] * tx + m[3 + k] * ty + m[6 + k] * tz) * b.invI[k];
        b.angVel[0] += m[k] * d;
        b.angVel[1] += m[3 + k] * d;
        b.angVel[2] += m[6 + k] * d;
      }
    }
  }
  step(dt) {
    if (!(dt > 0) || dt === Infinity) return 0;
    this.acc += dt;
    let n = 0;
    while (this.acc > this.dt * (1 - 1e-6)) {
      this.tick();
      this.acc -= this.dt;
      if (++n >= 2000) {
        this.acc = 0;
        break;
      }
    }
    if (n && this.forced) {
      for (const b of this.bodies) b.force.fill(0);
      this.forced = false;
    }
    return n;
  }
  tick() {
    const sv = this.solver,
      S = sv.S,
      B = this.bodies,
      dt = this.dt,
      ns = this.substeps,
      h = dt / ns,
      links = this.links;
    sv.nev = 0;
    sv.load(B);
    for (let i = 0; i < B.length; i++) if (B[i].invMass) sv.forces(B[i], dt);
    sv.detect(B, dt);
    sv.prepare(B, h);
    for (let i = 0; i < links.length; i++) if (links[i].enabled) links[i].prepare(S, h);
    const F = sv.F;
    for (let s = 0; s < ns; s++) {
      for (let i = 1; i <= B.length; i++) {
        const o = i * SS;
        if (!S[o + 6]) continue;
        const f = i * 8;
        S[o] += F[f] * h;
        S[o + 1] += F[f + 1] * h;
        S[o + 2] += F[f + 2] * h;
        S[o + 3] += F[f + 3] * h;
        S[o + 4] += F[f + 4] * h;
        S[o + 5] += F[f + 5] * h;
      }
      for (let i = 0; i < links.length; i++) if (links[i].enabled) links[i].warm(S);
      sv.warmStart();
      for (let it = 0; it < this.iterations; it++) {
        for (let i = 0; i < links.length; i++) if (links[i].enabled) links[i].solve(S, h, true);
        sv.solve(h, true);
      }
      for (let i = 1; i <= B.length; i++) {
        if (B[i - 1].isStatic) continue;
        const o = i * SS;
        let sp = Math.sqrt(S[o] * S[o] + S[o + 1] * S[o + 1] + S[o + 2] * S[o + 2]);
        if (sp > this.maxSpeed) {
          sp = this.maxSpeed / sp;
          S[o] *= sp;
          S[o + 1] *= sp;
          S[o + 2] *= sp;
        }
        S[o + 13] += S[o] * h;
        S[o + 14] += S[o + 1] * h;
        S[o + 15] += S[o + 2] * h;
        S[o + 16] += S[o + 3] * h;
        S[o + 17] += S[o + 4] * h;
        S[o + 18] += S[o + 5] * h;
      }
      for (let i = 0; i < links.length; i++) if (links[i].enabled) links[i].solve(S, h, false);
      sv.solve(h, false);
    }
    sv.restitution();
    for (let i = 0; i < links.length; i++) if (links[i].enabled) links[i].finish(dt);
    sv.finish(B, dt, ns);
    for (let i = 0; i < this.ropes.length; i++) this.ropes[i].step(dt);
    for (let i = 0; i < this.cloths.length; i++) this.cloths[i].step(dt);
    for (let i = 0; i < this.softs.length; i++) this.softs[i].step(dt);
    if (this.force && this.bodies.length)
      for (const b of this.bodies)
        if (b.invMass && b.useForceField !== false) {
          this.force(b.c[0], b.c[1], b.c[2], this.time, fv);
          for (let k = 0; k < 3; k++) b.vel[k] += fv[k] * dt;
        }
    if (this.time !== this.tLast) {
      this.t0 = this.time;
      this.ticks = 0;
    }
    this.time = this.tLast = this.t0 + ++this.ticks * dt;
    for (let i = 0; i < sv.nev; i++) {
      const e = sv.events,
        o = i * 8,
        p = this.evPoint;
      p[0] = e[o + 3];
      p[1] = e[o + 4];
      p[2] = e[o + 5];
      if (e[o] === 0) {
        if (this.onImpact) this.onImpact(B[e[o + 1]], e[o + 2] >= 0 ? B[e[o + 2]] : null, p, e[o + 6]);
      } else if (this.onSplash) this.onSplash(B[e[o + 1]], p, e[o + 6]);
    }
  }
}
