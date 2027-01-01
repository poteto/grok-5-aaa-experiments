import { Materials } from './materials.js';
import { Ground, Support, immersion } from './ground.js';
import { G, rng, hashString, cloneState, hashArrays, capsuleDist } from './util.js';

export const SWITCHES = {
  'ground.yield': 'ground compacts under load (off: rigid floor at the undisturbed surface)',
  'ground.grip': 'friction limit and slip (off: feet never slip)',
  'ground.history': 'earlier prints stay compacted (off: every step meets virgin snow)',
  'body.weight': 'ground reaction shapes the body (off: body follows the reference)',
  'plants.contact': 'plants bend when touched',
  'plants.feedback': 'plants push back on the body',
  'soft.coat': 'fur compresses and parts on contact',
  'soft.tissue': 'flesh responds to inertia and contact',
  'soft.adhesion': 'snow sticks to fur and sheds',
  'air.coupling': 'bodies, breath and debris disturb the air',
  'loose.debris': 'clumps and powder are thrown',
};

export const PHASE = {
  drive: 0,
  air: 10,
  body: 20,
  chain: 30,
  plants: 40,
  soft: 50,
  debris: 60,
  loose: 70,
  observe: 90,
};

export class Collider {
  constructor(id, o) {
    this.id = id;
    this.name = o.name || 'c' + id;
    this.kind = o.kind || 'body';
    this.owner = o.owner || null;
    this.a = (o.a || [0, 0, 0]).slice();
    this.b = (o.b || o.a || [0, 0, 0]).slice();
    this.ra = o.ra ?? o.r ?? 0.03;
    this.rb = o.rb ?? this.ra;
    this.coat = o.coat || 0;
    this.coatMat = o.coatMat || 'fur';
    this.material = o.material || 'tissue';
    this.mass = o.mass ?? Infinity;
    this.static = !!o.static;
    this.va = [0, 0, 0];
    this.vb = [0, 0, 0];
    this.pa = this.a.slice();
    this.pb = this.b.slice();
    this.acc = [0, 0, 0];
    this.pv = [0, 0, 0];
    this.f = [0, 0, 0];
    this.fu = 0;
    this.fw = 0;
    this.load = [0, 0, 0];
    this.loadU = 0.5;
    this.contact = null;
    this.snow = 0;
    this.squeeze = 0;
    this.flexLoad = [0, 0, 0, 0];
    this.tag = o.tag;
    this.enabled = true;
  }
  moveTo(ax, ay, az, bx, by, bz, dt) {
    const a = this.a,
      b = this.b;
    for (let k = 0; k < 3; k++) {
      this.pa[k] = a[k];
      this.pb[k] = b[k];
      this.pv[k] = 0.5 * (this.va[k] + this.vb[k]);
    }
    a[0] = ax;
    a[1] = ay;
    a[2] = az;
    b[0] = bx;
    b[1] = by;
    b[2] = bz;
    for (let k = 0; k < 3; k++) {
      this.va[k] = (a[k] - this.pa[k]) / dt;
      this.vb[k] = (b[k] - this.pb[k]) / dt;
      this.acc[k] = (0.5 * (this.va[k] + this.vb[k]) - this.pv[k]) / dt;
    }
  }
  place(a, b = a) {
    for (let k = 0; k < 3; k++) {
      this.a[k] = this.pa[k] = a[k];
      this.b[k] = this.pb[k] = b[k];
      this.va[k] = this.vb[k] = this.acc[k] = 0;
    }
  }
  velAt(u, out) {
    for (let k = 0; k < 3; k++) out[k] = this.va[k] + (this.vb[k] - this.va[k]) * u;
    return out;
  }
  push(fx, fy, fz, u = 0.5) {
    this.f[0] += fx;
    this.f[1] += fy;
    this.f[2] += fz;
    const w = Math.sqrt(fx * fx + fy * fy + fz * fz);
    this.fu += w * u;
    this.fw += w;
  }
  save() {
    const o = {};
    for (const k of [
      'a',
      'b',
      'va',
      'vb',
      'pa',
      'pb',
      'acc',
      'pv',
      'f',
      'fu',
      'fw',
      'load',
      'loadU',
      'contact',
      'snow',
      'squeeze',
      'flexLoad',
      'ra',
      'rb',
      'enabled',
      'mass',
    ])
      o[k] = cloneState(this[k]);
    return o;
  }
  restore(s) {
    Object.assign(this, cloneState(s));
  }
}

export function contactRecord(o) {
  return Object.assign(
    {
      collider: '',
      other: 'ground',
      material: '',
      pos: [0, 0, 0],
      normal: [0, 1, 0],
      force: [0, 0, 0],
      area: 0,
      pressure: 0,
      sink: 0,
      gap: 0,
      slip: 0,
      grip: 0,
      intended: true,
    },
    o,
  );
}

export class World {
  constructor(o = {}) {
    this.seed = o.seed ?? 1;
    this.hz = o.hz || 240;
    this.dt = 1 / this.hz;
    this.t0 = o.t0 || 0;
    this.n = 0;
    this.gravity = o.gravity ?? G;
    this.materials = o.materials instanceof Materials ? o.materials : new Materials(o.materials);
    this.switches = {};
    for (const k in SWITCHES) this.switches[k] = true;
    Object.assign(this.switches, o.switches || {});
    this.ground = new Ground(this, o.ground || {});
    this.colliders = [];
    this.systems = [];
    this.air = {
      velocity: (x, y, z, t, out) => {
        out[0] = out[1] = out[2] = 0;
        return out;
      },
      inject() {},
    };
    this.events = [];
    this.handlers = {};
    this.queue = [];
    this.schedule = [];
    this.si = 0;
    this.channels = [];
    this.dirtyEvents = true;
    this.bodies = [];
    this.rebuild = o.rebuild || null;
  }
  get t() {
    return this.t0 + this.n * this.dt;
  }
  on(name) {
    return this.switches[name] !== false;
  }
  random(name) {
    return rng((this.seed * 7919) ^ hashString(name));
  }
  addCollider(o) {
    const c = new Collider(this.colliders.length, o);
    this.colliders.push(c);
    return c;
  }
  collider(name) {
    return this.colliders.find((c) => c.name === name);
  }
  add(sys, phase) {
    sys.phase = phase ?? sys.phase ?? 50;
    this.systems.push(sys);
    this.systems.sort((a, b) => a.phase - b.phase);
    if (sys.name && (!(sys.name in this) || sys.name === 'air')) this[sys.name] = sys;
    return sys;
  }
  channel(name, data, opts = {}) {
    const c = { name, data, ...opts };
    this.channels.push(c);
    return data;
  }
  listen(type, fn) {
    (this.handlers[type] ||= []).push(fn);
  }
  emit(e) {
    e.t ??= this.t;
    this.events.push(e);
    const h = this.handlers[e.type];
    if (h) for (const fn of h) fn(e);
    return e;
  }
  at(t, e) {
    this.schedule.push({ t, e });
    this.schedule.sort((a, b) => a.t - b.t);
  }
  step() {
    const dt = this.dt,
      t = this.t;
    while (this.si < this.schedule.length && this.schedule[this.si].t <= t + 1e-9) {
      const e = this.schedule[this.si++].e;
      typeof e === 'function' ? e(this) : this.emit({ ...e });
    }
    for (const c of this.colliders) {
      for (let k = 0; k < 3; k++) {
        c.load[k] = c.f[k];
        c.f[k] = 0;
      }
      c.loadU = c.fw > 0 ? c.fu / c.fw : 0.5;
      c.fu = c.fw = 0;
      c.flexLoad.fill(0);
    }
    for (const s of this.systems) s.step(dt, t);
    this.n++;
  }
  contacts() {
    const out = [];
    for (const c of this.colliders) if (c.contact) out.push(c.contact);
    for (const s of this.systems) if (s.contacts) s.contacts(out);
    return out;
  }
  save() {
    return {
      n: this.n,
      si: this.si,
      ne: this.events.length,
      events: this.events.slice(),
      ground: this.ground.save(),
      col: this.colliders.map((c) => c.save()),
      sys: this.systems.map((s) => (s.save ? s.save() : null)),
    };
  }
  load(s) {
    this.n = s.n;
    this.si = s.si;
    this.events = s.events.slice();
    this.ground.load(s.ground);
    s.col.forEach((c, i) => this.colliders[i].restore(c));
    this.systems.forEach((y, i) => y.load && y.load(s.sys[i]));
  }
  hash() {
    return hashArrays([
      ...this.channels.map((c) => c.data),
      this.ground.zp,
      Float64Array.from(this.colliders.flatMap((c) => [...c.a, ...c.b, ...c.load])),
    ]);
  }
}

export class Kinematic {
  constructor(world, o) {
    this.name = o.name || 'kinematic';
    this.phase = PHASE.drive;
    this.world = world;
    this.items = [];
    for (const it of o.items || []) this.add(it);
  }
  add(it) {
    const out = new Float64Array(6);
    it.path(this.world.t0, out);
    const c =
      it.collider ||
      this.world.addCollider({ ...it, owner: this, a: [out[0], out[1], out[2]], b: [out[3], out[4], out[5]] });
    this.items.push({
      c,
      path: it.path,
      out,
      press: !!it.press,
      sup: it.press ? new Support({ area: it.area || Math.PI * c.ra * c.ra, height: 2 * c.ra }) : null,
      force: [0, 0, 0],
    });
    return c;
  }
  step(dt, t) {
    for (const it of this.items) {
      const o = it.out;
      it.path(t + dt, o);
      it.c.moveTo(o[0], o[1], o[2], o[3], o[4], o[5], dt);
      if (it.press) pressKinematic(this.world, it.c, it.sup);
    }
  }
  save() {
    return this.items.map((i) => i.sup && i.sup.state());
  }
  load(s) {
    this.items.forEach((i, k) => i.sup && i.sup.restore(s[k]));
  }
}
export function pressKinematic(world, c, sup) {
  const g = world.ground,
    low = c.a[1] - c.ra < c.b[1] - c.rb;
  const p = low ? c.a : c.b,
    r = low ? c.ra : c.rb,
    v = low ? c.va : c.vb;
  const yb = p[1] - r,
    S = g.sample(p[0], p[2]);
  const len = Math.hypot(c.b[0] - c.a[0], c.b[2] - c.a[2]);
  immersion(g, p[0], p[1], p[2], r, len, v[0], v[1], v[2], sup.f3 || (sup.f3 = [0, 0, 0]));
  const f = sup.f3,
    h0 = S.h0,
    M = S.mat;
  if (yb >= S.top + 1e-4) {
    c.contact = null;
    return;
  }
  if (world.on('ground.yield') && M.strength < 1e6) {
    const nseg = Math.max(1, Math.ceil(len / r));
    for (let i = 0; i <= (len > 1e-6 ? nseg : 0); i++) {
      const u = len > 1e-6 ? i / nseg : 0,
        rr = c.ra + (c.rb - c.ra) * u;
      g.stamp(
        c.a[0] + (c.b[0] - c.a[0]) * u,
        c.a[2] + (c.b[2] - c.a[2]) * u,
        c.a[1] + (c.b[1] - c.a[1]) * u - rr,
        rr * 0.85,
        rr * 0.85,
        1,
        0,
        0.5,
      );
    }
  }
  const sink = Math.max(0, Math.min(h0 - yb, g.sample(p[0], p[2]).zp));
  c.contact = contactRecord({
    collider: c.name,
    material: M.name,
    pos: [p[0], yb, p[2]],
    force: [f[0], f[1], f[2]],
    area: sup.area,
    pressure: f[1] / sup.area,
    sink,
    gap: -Math.max(0, h0 - sink - yb),
    slip: Math.hypot(v[0], v[2]),
  });
}

export class Lumps {
  constructor(world, name = 'lumps') {
    this.world = world;
    this.name = name;
    this.phase = PHASE.loose;
    this.items = [];
  }
  add(o) {
    const c = this.world.addCollider({ ...o, owner: this, a: o.pos, kind: o.kind || 'lump', mass: o.mass });
    const s = new Support({
      area: o.area || Math.PI * c.ra * c.ra,
      height: 2 * c.ra,
      mu: o.mu,
      shapeK: o.shapeK,
      x: o.pos[0],
      y: o.pos[1] - c.ra,
      z: o.pos[2],
    });
    if (o.vel) [s.vx, s.vy, s.vz] = o.vel;
    const it = { c, s, m: o.mass, ext: o.ext || [0, 0, 0] };
    this.items.push(it);
    return it;
  }
  step(dt) {
    const w = this.world;
    for (const it of this.items) {
      const { c, s, m } = it;
      s.solve(w.ground, m, it.ext[0] + c.load[0], it.ext[1] + c.load[1] - m * w.gravity, it.ext[2] + c.load[2], dt);
      const y = s.y + c.ra;
      c.moveTo(s.x, y, s.z, s.x, y, s.z, dt);
      c.contact = s.contact ? supportRecord(c, s) : null;
    }
  }
  save() {
    return this.items.map((i) => i.s.state());
  }
  load(s) {
    this.items.forEach((i, k) => i.s.restore(s[k]));
  }
}
export function supportRecord(c, s, extra) {
  return contactRecord({
    collider: c.name,
    material: s.matName,
    pos: [s.x, s.y, s.z],
    force: [s.ftx, s.fn, s.ftz],
    area: s.area,
    pressure: s.fn / s.area,
    sink: s.zp,
    gap: 0,
    elastic: s.elastic,
    slip: s.slip,
    grip: s.util,
    limit: s.limit,
    ...extra,
  });
}
export { Support, capsuleDist };
