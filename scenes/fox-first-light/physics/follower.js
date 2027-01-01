import { Ground, Support, immersion, sinkFor, yieldPressure, bulbDepth, ploughPressure } from './ground.js';
import { PHASE, supportRecord, contactRecord } from './world.js';
import { clamp, cloneState, smooth } from './util.js';
import { rftSphere } from './rft.js';
export { makeFeasible, sampleFeasible } from './feasible.js';

export class Follower {
  constructor(world, o) {
    this.solved = !!o.solved;
    this.absolute = o.solved === 'absolute';
    this.honest = o.honest ?? this.solved;
    this.trunk = o.trunkSupport ?? this.honest;
    this.residual = [0, 0, 0];
    this.trunkF = [0, 0, 0];
    this.trunkCap = [0, 0, 0];
    this.world = world;
    this.name = o.name || 'body';
    this.phase = PHASE.body;
    this.o = o;
    const m = (this.mass = o.mass);
    this.I = o.inertia || [m * 0.004, m * 0.03, m * 0.03];
    this.nominal = o.nominalSink ?? 0;
    this.recover = o.recover ?? 0.35;
    this.recoverT = o.recoverTime ?? 0.8;
    this.limitDev = o.maxDeviation ?? 0.12;
    this.clearance = o.clearance ?? 0.6;
    const nL = o.legs.length,
      kTot = o.stiffness ?? m * (2 * Math.PI * 3.2) ** 2;
    this.legs = o.legs.map((l, i) => {
      const area = l.area ?? 0.003,
        r = Math.sqrt(area / Math.PI);
      const s = new Support({ area, aspect: l.aspect ?? 1.3, mu: l.mu, height: l.height ?? 0.06 });
      const c = world.addCollider({
        name: this.name + '.' + (l.name || i),
        kind: 'foot',
        owner: this,
        r: l.r ?? r * 0.7,
        coat: l.coat ?? 0.005,
        material: 'pad',
        mass: m / nL,
      });
      c.support = s;
      return {
        i,
        name: l.name || String(i),
        def: l,
        base: area,
        hip: l.hip,
        reach: l.length ?? 0.4,
        k: l.stiffness ?? (kTot / nL) * 1.5,
        zeta: l.damping ?? 0.7,
        fmax: l.maxForce ?? m * 9.81 * 2.5,
        s,
        c,
        pos: [0, 0, 0],
        force: [0, 0, 0],
        on: false,
        off: [0, 0, 0],
        rel: [0, 0],
        lift: 0,
        tOff: 0,
        tOn: 0,
        fN: 0,
        spr: 0,
        dprev: 0,
        area,
        slipD: 0,
        peak: 0,
        lad: 0,
        w8: 0,
      };
    });
    this.twinHistory = this.solved ? !this.absolute : !!o.nominalGround && o.twinHistory !== false;
    const G0 = world.ground;
    if (this.twinHistory) {
      const same =
        this.solved && !o.nominalGround
          ? { ...G0.o, external: null }
          : { material: o.nominalGround, height: G0.o.height, firmness: o.nominalFirmness };
      const spec = { ...(o.solvedGround || same), height: (o.solvedGround && o.solvedGround.height) || G0.o.height };
      this.twin = new Ground(world, {
        ...spec,
        regions: (spec.regions || []).map((r) => ({ ...r })),
        bounds: [G0.x0, G0.z0, G0.x0, G0.z0],
        cell: G0.cell,
      });
      const T = this.twin,
        N = G0.nx * G0.nz;
      T.nx = G0.nx;
      T.nz = G0.nz;
      T.zp = new Float32Array(N);
      T.loose = new Float32Array(N);
      T.broken = new Uint8Array(N);
      T.wear = new Float32Array(0);
      for (const L of this.legs)
        L.n = new Support({ area: L.base, aspect: L.s.aspect, mu: L.def.mu, height: L.s.height });
    } else {
      this.twin = o.nominalGround && !this.solved ? new Ground(world, { material: o.nominalGround }) : null;
      if (this.twin) for (const L of this.legs) L.n = new Support({ area: L.base, height: L.s.height });
    }
    this.hull = (o.hull || []).map((h, i) => ({
      def: h,
      c:
        h.collider ||
        world.addCollider({
          name: this.name + '.' + (h.name || 'hull' + i),
          kind: h.kind || 'body',
          owner: this,
          ra: h.ra ?? h.r,
          rb: h.rb ?? h.ra ?? h.r,
          coat: h.coat || 0,
          mass: m / 3,
        }),
    }));
    this.ref = this.mkRef();
    this.r0 = this.mkRef();
    this.r1 = this.mkRef();
    this.e = [0, 0, 0];
    this.ev = [0, 0, 0];
    this.adapt = 0;
    this.h = [0, 0];
    this.hv = [0, 0];
    this.diveOff = 0;
    this.com = [0, 0, 0];
    this.vel = [0, 0, 0];
    this.q = [0, 0, 0, 1];
    this.F = [0, 0, 0];
    this.helper = [0, 0, 0];
    this.dv = [0, 0, 0];
    this.heading = this.pitch = this.roll = 0;
    this.outPose = world.channel(this.name + '.pose', new Float32Array(13), {
      names: ['x', 'y', 'z', 'heading', 'pitch', 'roll', 'dx', 'dy', 'dz', 'dpitch', 'droll', 'fx', 'fy'],
    });
    this.outLegs = world.channel(this.name + '.legs', new Float32Array(10 * nL), {
      meta: { stride: 10, fields: ['x', 'y', 'z', 'fx', 'fy', 'fz', 'planted', 'sink', 'slip', 'grip'] },
    });
    world.bodies.push(this);
    this.init();
  }
  mkRef() {
    return {
      com: [0, 0, 0],
      heading: 0,
      pitch: 0,
      roll: 0,
      authority: 1,
      acc: null,
      legs: this.legs.map(() => ({ target: [0, 0, 0], planted: 1, heading: 0 })),
    };
  }
  init() {
    const g = this.world.ground,
      R = this.ref;
    this.o.drive(this.world.t0, R);
    this.com = R.com.slice();
    for (const L of this.legs) {
      const p = R.legs[L.i].target;
      L.pos = p.slice();
      L.s.x = p[0];
      L.s.y = p[1];
      L.s.z = p[2];
    }
    this.place(true);
    if (this.world.on('body.weight') && this.o.settle !== false) {
      this.settling = true;
      for (let i = 0; i < 360; i++) this.step(this.world.dt, this.world.t0);
      this.settling = false;
      this.world.events.length = 0;
      for (const L of this.legs) {
        L.tOn = -1e3;
        L.landOff = 0;
      }
      this.place(true);
    }
  }
  rot(v, out) {
    const ch = Math.cos(this.heading),
      sh = Math.sin(this.heading),
      cp = Math.cos(this.pitch),
      sp = Math.sin(this.pitch),
      cr = Math.cos(this.roll),
      sr = Math.sin(this.roll);
    const y1 = v[1] * cr - v[2] * sr,
      z1 = v[1] * sr + v[2] * cr,
      x2 = v[0] * cp - y1 * sp,
      y2 = v[0] * sp + y1 * cp;
    out[0] = x2 * ch - z1 * sh;
    out[1] = y2;
    out[2] = x2 * sh + z1 * ch;
    return out;
  }
  emit(e) {
    if (!this.settling) this.world.emit(e);
  }
  step(dt, t) {
    const W = this.world,
      g = W.ground,
      R = this.ref,
      m = this.mass,
      G = W.gravity,
      live = W.on('body.weight');
    const tn = this.settling ? t : t + dt;
    this.o.drive(tn, R);
    R.authority ??= 1;
    let ax = 0,
      ay = 0,
      az = 0;
    const honest = this.honest;
    if (!this.settling) {
      if (R.acc) [ax, ay, az] = R.acc;
      else if (honest) {
        const h = this.o.accWindow || Math.max(dt, 1 / 120);
        this.o.drive(t - h, this.r0);
        this.o.drive(t + h, this.r1);
        const a = this.r0.com,
          c = this.r1.com,
          b = this.rc1 || R.com,
          k = 1 / (h * h);
        ax = (a[0] - 2 * b[0] + c[0]) * k;
        ay = (a[1] - 2 * b[1] + c[1]) * k;
        az = (a[2] - 2 * b[2] + c[2]) * k;
        this.rv = [(c[0] - a[0]) / (2 * h), (c[1] - a[1]) / (2 * h), (c[2] - a[2]) / (2 * h)];
      } else {
        const h = this.o.accWindow || 0.03;
        this.o.drive(tn - h, this.r0);
        this.o.drive(tn + h, this.r1);
        const a = this.r0.com,
          b = R.com,
          c = this.r1.com,
          k = 1 / (h * h);
        ax = (a[0] - 2 * b[0] + c[0]) * k;
        ay = (a[1] - 2 * b[1] + c[1]) * k;
        az = (a[2] - 2 * b[2] + c[2]) * k;
        this.rv = [(c[0] - a[0]) / (2 * h), (c[1] - a[1]) / (2 * h), (c[2] - a[2]) / (2 * h)];
      }
    }
    this.rc1 = [R.com[0], R.com[1], R.com[2]];
    const needX = ax * m,
      needY = (ay + G) * m,
      needZ = az * m;
    const fdx = honest ? needX : clamp(ax, -60, 60) * m,
      fdy = honest ? Math.max(0, needY) : Math.max(0, (clamp(ay, -60, 80) + G) * m),
      fdz = honest ? needZ : clamp(az, -60, 60) * m;
    const auth = R.authority;
    const ch = Math.cos(R.heading),
      sh = Math.sin(R.heading);
    let nOn = 0;
    for (const L of this.legs) {
      const r = R.legs[L.i],
        want = r.planted > 0.5 && auth > 0.05,
        s = L.s;
      if (want && !L.on) {
        L.on = true;
        L.tOn = W.t;
        L.peak = 0;
        L.slipD = 0;
        const vy = this.settling ? 0 : clamp((r.target[1] - (L.prevY ?? r.target[1])) / dt, -4, 0);
        const shift = this.solved ? 0 : 0.7;
        s.x = r.target[0] + this.h[0] * shift;
        s.z = r.target[2] + this.h[1] * shift;
        L.dy = 0;
        s.contact = false;
        const S = g.sample(s.x, s.z);
        s.y = W.on('ground.yield') ? S.h0 - (W.on('ground.history') ? S.zp : 0) : S.h0;
        s.muScale = L.def.mu ?? 1;
        s.vx = s.vz = 0;
        s.vy = live ? vy * 0.5 : 0;
        s.hx = s.x;
        s.hz = s.z;
        s.h0 = S.h0;
        s.ax = Math.cos(r.heading);
        s.az = Math.sin(r.heading);
        if (this.twinHistory) {
          const n = L.n,
            T = this.twin;
          n.x = s.x;
          n.z = s.z;
          n.contact = false;
          L.pre = Math.max(0, S.h0 - s.y);
          s.zp = L.pre;
          const Q = T.sample(n.x, n.z);
          n.y = W.on('ground.yield') ? Q.h0 - (W.on('ground.history') ? Q.zp : 0) : Q.h0;
          n.muScale = s.muScale;
          n.vx = n.vz = 0;
          n.vy = s.vy;
          n.hx = n.x;
          n.hz = n.z;
          n.h0 = Q.h0;
          n.ax = s.ax;
          n.az = s.az;
          n.zp = Math.max(0, Q.h0 - n.y);
        } else if (L.n) {
          const n = L.n;
          n.x = s.x;
          n.z = s.z;
          n.y = 0;
          n.zp = 0;
          n.contact = false;
          n.crustBroken = false;
          n.vx = n.vz = 0;
          n.vy = s.vy;
          n.fn = 0;
          L.pre = Math.max(0, S.h0 - s.y);
          s.zp = L.pre;
          n.zp = Math.min(L.pre, sinkFor(this.twin.base, (m * G) / (0.6 * this.legs.length) / L.base));
          n.y = -n.zp;
        }
        L.anchor = [s.x, s.z];
        L.landOff = L.pos[1] - s.y;
        L.dprev = 0;
        L.lad = 0;
        L.sOff = 0;
        this.emit({ type: 'touchdown', collider: L.c.name, pos: [s.x, s.y, s.z], vel: [0, vy, 0], force: 0 });
      } else if (!want && L.on) {
        L.on = false;
        L.tOff = W.t;
        L.off = this.solved
          ? [0, this.absolute ? s.y - (L.last || r.target)[1] : L.dy || 0, 0]
          : [s.x - (L.last || r.target)[0], s.y - (L.last || r.target)[1], s.z - (L.last || r.target)[2]];
        L.lift = Math.max(0, s.zp - this.nominal * 0.5);
        this.emit({
          type: 'liftoff',
          collider: L.c.name,
          pos: [s.x, s.y, s.z],
          vel: [this.vel[0], 0.5, this.vel[2]],
          force: L.peak,
        });
        s.contact = false;
        s.fn = 0;
        if (this.twinHistory) {
          L.n.contact = false;
          L.n.fn = 0;
        }
      }
      L.prevY = r.target[1];
      if (L.on) {
        nOn++;
        L.last = [r.target[0], r.target[1], r.target[2]];
      }
    }
    for (const L of this.legs)
      L.w8 = L.on
        ? (L.tOn < -1 || this.settling ? 1 : 0.15 + 0.85 * smooth(0, 0.06, W.t - L.tOn)) *
          (R.legs[L.i].remain !== undefined ? 0.15 + 0.85 * smooth(0, 0.06, R.legs[L.i].remain) : 1)
        : 0;
    const Fw = fdy * auth;
    let tot = this.alloc(R, Fw);
    let ex = 0,
      ey = 0,
      ez = 0;
    for (const L of this.legs) {
      ex += L.c.load[0];
      ey += L.c.load[1];
      ez += L.c.load[2];
    }
    for (const H of this.hull) {
      ex += H.c.load[0];
      ey += H.c.load[1];
      ez += H.c.load[2];
    }
    if (this.o.attached)
      for (const c of this.o.attached) {
        ex += c.load[0];
        ey += c.load[1];
        ez += c.load[2];
      }
    const A = [0, 0, 0],
      K = [0, 0, 0],
      D = [0, 0, 0];
    const wh = 2 * Math.PI * (this.o.hHold ?? 1.0),
      kh = m * wh * wh,
      chh = 2 * 0.9 * wh * m;
    const hr = honest ? 1.02 : 1,
      hc = honest ? 1.1 : 1;
    const reactX = live ? -kh * hr * this.h[0] - chh * hc * this.hv[0] - ex : 0,
      reactZ = live ? -kh * hr * this.h[1] - chh * hc * this.hv[1] - ez : 0;
    let Fx = 0,
      Fy = 0,
      Fz = 0,
      lostX = 0,
      lostZ = 0,
      meanS = 0;
    for (const L of this.legs) {
      const r = R.legs[L.i],
        s = L.s;
      if (!L.on) {
        L.force[0] = L.force[1] = L.force[2] = 0;
        if (
          live &&
          !(this.solved && this.o.plough === undefined) &&
          W.on('ground.yield') &&
          auth > 0.5 &&
          !this.settling
        ) {
          const S = g.sample(L.pos[0], L.pos[2]),
            dep = Math.min(S.top - L.pos[1], s.height);
          if (dep > 0.01 && S.mat.strength < 1e6) {
            const R0 = Math.max(0.01, s.radius * 0.5),
              M0 = S.mat,
              gn = S.gain;
            rftSphere(
              R0,
              dep - R0,
              L.c.va[0],
              L.c.va[1],
              L.c.va[2],
              (d) => (this.o.plough ?? 0.25) * ploughPressure(M0, d, 0, gn),
              L.force,
            );
            const lim = 0.1 * m * G,
              mg = Math.hypot(...L.force);
            if (mg > lim) for (let k = 0; k < 3; k++) L.force[k] *= lim / mg;
            ex += L.force[0];
            ez += L.force[2];
          }
        }
        continue;
      }
      const share = tot > 1e-9 ? L.dem / tot : 0;
      const ramp = L.w8;
      const demN = Math.min(L.dem, L.fmax);
      const over = L.dem - demN;
      const rx = s.x - R.com[0],
        rz = s.z - R.com[2],
        u = rx * ch + rz * sh,
        v = -rx * sh + rz * ch;
      const J = [1, u * (this.o.pitchGain ?? 0.8), -v * (this.o.rollGain ?? 0.5)];
      const yNom = r.target[1];
      const dev = L.tOn < -1 || this.settling ? 1 : 1 - Math.exp(-(W.t - L.tOn) / (this.o.settleT ?? 0.06));
      let rel = L.n ? L.n.zp - s.zp : s.y - (yNom + this.nominal * (1 - dev));
      if (this.absolute) {
        const gapY = s.y - yNom,
          age = W.t - L.tOn,
          w8 = L.tOn < -1 || this.settling ? 1 : smooth(0, this.o.settleT ?? 0.12, age);
        rel = gapY > 0 ? gapY * w8 : gapY;
      }
      if (this.solved && L.n) L.dy = rel;
      let sOff = clamp(rel, -0.25, 0.25) * (R.coupling ?? 1);
      L.lad +=
        ((this.o.level ?? 0.6) * (sOff - this.meanOff || 0) - L.lad) * (1 - Math.exp(-dt / (this.o.levelTime ?? 1.0)));
      const sC = sOff - this.adapt - L.lad;
      L.sOff = sOff;
      const sd =
        this.settling || W.t - L.tOn > 2 * dt ? clamp((sC - L.dprev) / dt, -2, 2) * (this.o.sinkDamp ?? 0.5) : 0;
      L.dprev = sC;
      const mEff = m / Math.max(nOn, 1),
        c = 2 * L.zeta * Math.sqrt(L.k * mEff);
      const b = J[0] * this.e[0] + J[1] * this.e[1] + J[2] * this.e[2],
        bv = J[0] * this.ev[0] + J[1] * this.ev[1] + J[2] * this.ev[2];
      let spr = live ? (L.k * (sC - b) + c * (sd - bv)) * ramp * auth : 0;
      spr = clamp(spr, -demN, Math.max(0, L.fmax - demN));
      if (live) {
        for (let k = 0; k < 3; k++) {
          A[k] += J[k] * spr;
          K[k] += J[k] * J[k] * L.k;
          D[k] += J[k] * J[k] * c;
        }
        meanS += sOff / nOn;
      }
      if (this.o.areaFor) {
        s.area = L.area = this.o.areaFor(L, s.fn || demN);
        s.radius = Math.sqrt(s.area / Math.PI);
      }
      const load = Math.max(0.5, Math.min(L.fmax, demN + spr * (this.o.feedback ?? (this.twin ? 0.3 : 1))));
      const tx = (fdx * auth + reactX) * share,
        tz = (fdz * auth + reactZ) * share;
      const mi = clamp(mEff * 0.35, 0.1, m);
      if (live) {
        if (this.solved) {
          s.x = r.target[0];
          s.z = r.target[2];
          s.vx = s.vz = 0;
          s.solve(g, mi, 0, -load, 0, dt);
          this.gripOf(s, g, load);
          L.gripL = s.limit;
        } else s.solve(g, mi, -tx, -load, -tz, dt);
        if (this.solved && L.n) {
          const n = L.n;
          n.x = s.x;
          n.z = s.z;
          n.area = s.area;
          n.radius = s.radius;
          n.solve(this.twin, mi, 0, -Math.max(0.5, Math.min(L.fmax, demN)), 0, dt);
          n.vx = n.vz = 0;
        } else if (this.twinHistory) {
          const n = L.n;
          n.area = s.area;
          n.radius = s.radius;
          n.muScale = s.muScale;
          n.solve(this.twin, mi, -tx, -Math.max(0.5, Math.min(L.fmax, demN)), -tz, dt);
          if (s.muScale >= 6) n.vx = n.vz = 0;
        } else if (L.n) {
          L.n.area = s.area;
          L.n.radius = s.radius;
          L.n.solve(this.twin, mi, 0, -Math.max(0.5, Math.min(L.fmax, demN)), 0, dt);
          if (!L.n.contact && L.n.y > 0) {
            L.n.y = 0;
            L.n.vy = 0;
          }
        }
        if (s.justBroke)
          this.emit({
            type: 'break',
            collider: L.c.name,
            pos: [s.x, s.h0, s.z],
            radius: s.radius,
            pressure: load / s.area,
          });
        if (this.solved) {
          s.x = r.target[0];
          s.z = r.target[2];
          s.vx = s.vz = 0;
        }
        L.slipD += s.slip * dt;
        if (L.slipD > (this.o.maxSlip ?? 0.06)) {
          s.vx = s.vz = 0;
          s.muScale = 6;
        }
        if (honest && !this.solved && s.muScale === 6 && (L.def.mu ?? 1) !== 6) {
          s.muScale = L.def.mu ?? 1;
          const real = this.gripOf(s, g, Math.max(0, demN + spr));
          s.muScale = 6;
          s.limit = real;
          const ft = Math.hypot(s.ftx, s.ftz);
          if (ft > real) {
            s.ftx *= real / ft;
            s.ftz *= real / ft;
          }
        }
        if (this.solved) {
          L.force[0] = L.force[2] = 0;
          L.force[1] = Math.max(0, demN + spr);
        } else {
          L.force[0] = s.ftx;
          L.gripL = s.slip > 0 ? 0 : s.limit;
          L.force[1] = Math.max(0, demN + (honest ? 0 : over) + spr);
          L.force[2] = s.ftz;
        }
        if (!this.solved && s.slip > 0) {
          lostX += tx - s.ftx;
          lostZ += tz - s.ftz;
        }
      } else {
        s.x = yN(r, 0);
        s.y = yNom;
        s.z = r.target[2];
        const S = g.sample(s.x, s.z);
        s.matName = S.mat.name;
        s.zp = Math.max(0, S.h0 - s.y);
        s.fn = demN;
        s.slip = 0;
        s.limit = S.mat.mu * demN + S.mat.cohesion * s.area;
        s.util = Math.hypot(tx, tz) / Math.max(s.limit, 1e-6);
        L.force[0] = tx;
        L.force[1] = demN + over;
        L.force[2] = tz;
      }
      L.peak = Math.max(L.peak, L.force[1]);
      Fx += L.force[0];
      Fy += L.force[1];
      Fz += L.force[2];
    }
    if (live && nOn && (this.solved || honest)) {
      const wantY = fdy * auth + A[0],
        wantX = fdx * auth + reactX,
        wantZ = fdz * auth + reactZ;
      const gotY = this.spread(wantY - Fy);
      Fy += gotY;
      if (this.solved) {
        Fx = 0;
        Fz = 0;
        for (const L of this.legs)
          if (!L.on) {
            Fx += L.force[0];
            Fz += L.force[2];
          }
      }
      let gx = 0,
        gz = 0;
      for (const L of this.legs)
        if (L.on) {
          gx += L.force[0];
          gz += L.force[2];
        }
      const [ax2, az2] = this.spreadT(wantX - gx, wantZ - gz);
      Fx += ax2;
      Fz += az2;
      if (this.solved)
        for (const L of this.legs)
          if (L.on) {
            const s = L.s,
              f = Math.hypot(L.force[0], L.force[2]);
            s.ftx = L.force[0];
            s.ftz = L.force[2];
            s.util = L.gripL > 0 ? Math.min(1, f / L.gripL) : 0;
            s.slip = 0;
          } else {
            const ls = Math.hypot(lostX, lostZ),
              gt = Math.hypot(ax2, az2),
              kq = ls > 1e-9 ? Math.max(0, 1 - gt / ls) : 0;
            lostX *= kq;
            lostZ *= kq;
          }
    }
    this.trunkF[0] = this.trunkF[1] = this.trunkF[2] = 0;
    let hullF = 0;
    this.diveF = 0;
    const wsum = 1 - auth;
    if (wsum > 0.5 && !this.wasDive && this.hull.length) {
      const sp = Math.hypot(...this.vel);
      const c = this.hull[this.hull.length - 1].c;
      this.emit({
        type: 'impact',
        collider: c.name,
        pos: [c.b[0], g.height(c.b[0], c.b[2]), c.b[2]],
        vel: this.vel.slice(),
        energy: 0.5 * m * sp * sp,
        mass: m,
        radius: Math.sqrt((this.o.hullArea || 0.03) / Math.PI),
      });
    }
    this.wasDive = wsum > 0.5 ? 1 : 0;
    if (wsum > 0.01) {
      const f = [0, 0, 0],
        tq = [0, 0, 0];
      let handled = false;
      if (this.o.hullResistance)
        for (const H of this.hull) {
          const c = H.c,
            pos = [0, 1, 2].map((k) => (c.a[k] + c.b[k]) / 2),
            q = [0, 0, 0],
            qq = [0, 0, 0];
          const st = {
            pos,
            a: c.a,
            b: c.b,
            arm: pos.map((v, k) => v - this.com[k]),
            vel: [0, 1, 2].map((k) => (c.va[k] + c.vb[k]) / 2),
            angVel: [0, 0, 0],
            com: this.com,
            q: this.q,
            mass: m,
            inertia: this.I,
            authority: auth,
            dig: R.dig || 0,
            t: tn,
            ground: g,
            body: this,
          };
          if (this.o.hullResistance({ ...H, collider: c }, st, dt, q, qq)) {
            handled = true;
            for (let k = 0; k < 3; k++) {
              f[k] += q[k];
              tq[k] += qq[k];
            }
          }
        }
      if (!handled) {
        const q = [0, 0, 0];
        for (const H of this.hull) {
          const c = H.c,
            cx = (c.a[0] + c.b[0]) / 2,
            cy = (c.a[1] + c.b[1]) / 2,
            cz = (c.a[2] + c.b[2]) / 2,
            len = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1], c.b[2] - c.a[2]);
          immersion(
            g,
            cx,
            cy,
            cz,
            c.ra,
            len,
            c.va[0],
            c.va[1],
            c.va[2],
            q,
            m / this.hull.length,
            dt,
            H.def.shapeK ?? 0.6,
          );
          f[0] += q[0];
          f[1] += q[1];
          f[2] += q[2];
        }
        if (
          live &&
          this.solved &&
          this.twin &&
          !this.o.nominalGround &&
          this.o.solvedGround &&
          this.hull.length &&
          W.on('ground.yield')
        ) {
          const S = g.sample(R.com[0], R.com[2]),
            Q = this.twin.sample(R.com[0], R.com[2]),
            p = (m * G * 1.5) / (this.o.hullArea || 0.03),
            rr = Math.sqrt((this.o.hullArea || 0.03) / Math.PI);
          this.diveTarget = clamp(
            sinkFor(Q.mat, p, Q.gain, rr) - sinkFor(S.mat, p, S.gain, rr),
            -this.limitDev,
            this.limitDev,
          );
        }
        if (live && this.o.nominalGround && !this.absolute && this.hull.length && W.on('ground.yield')) {
          const S = g.sample(R.com[0], R.com[2]),
            p = (m * G * 1.5) / (this.o.hullArea || 0.03);
          const nm = W.materials.get(this.o.nominalGround),
            rr = Math.sqrt((this.o.hullArea || 0.03) / Math.PI);
          this.diveTarget = clamp(sinkFor(nm, p, 1, rr) - sinkFor(S.mat, p, S.gain, rr), -this.limitDev, this.limitDev);
        }
      } else if (live) {
        A[0] += f[1] - fdy * wsum;
        lostX -= f[0] - fdx * wsum;
        lostZ -= f[2] - fdz * wsum;
        A[1] -= tq[0] * sh - tq[2] * ch;
        A[2] += tq[0] * ch + tq[2] * sh;
      }
      hullF = fdy * wsum;
      this.handled = handled;
      if (handled || !this.trunk) {
        Fy += handled ? f[1] : hullF;
        Fx += handled ? f[0] : fdx * wsum;
        Fz += handled ? f[2] : fdz * wsum;
      }
      this.diveF = 0;
      if (live && !handled) {
        const k = m * 150,
          cc = 2 * Math.sqrt(k * m);
        const lim2 = this.o.maxDive ?? 0.04;
        this.diveF = (k * (clamp(this.diveTarget || 0, -lim2, lim2) - this.e[0]) - cc * this.ev[0]) * wsum;
        A[0] += this.diveF;
        K[0] += k * wsum;
        D[0] += cc * wsum;
      }
    }
    const ev00 = [this.hv[0], this.ev[0], this.hv[1]];
    if (live) {
      if (nOn) this.meanOff = meanS;
      if (nOn) this.adapt += (this.recover * meanS - this.adapt) * (1 - Math.exp(-dt / this.recoverT));
      A[0] += ey;
      const ev0 = this.ev[0];
      this.diveF ||= 0;
      const kr = (this.o.hold ?? 0.8) * 2 * Math.PI;
      const Mm = [m, this.I[2], this.I[0]];
      for (let k = 0; k < 3; k++) {
        const cpl = R.coupling ?? 1;
        const free = honest && !k && !nOn && wsum <= 0.01 && this.o.airDamp === undefined;
        const w0 = free
          ? 0
          : (nOn || wsum > 0.01 ? (k ? kr * 3 : kr * 0.3) : kr * (this.o.airHold ?? 0.05)) + 4 * kr * (1 - cpl);
        const kk = Mm[k] * w0 * w0 * (k || !nOn ? 1 + 3 * wsum : 1),
          dd =
            (k || !nOn || cpl < 1 ? 2 : 0.5) * Math.sqrt(kk * Mm[k]) +
            (!free && !nOn && wsum <= 0.01 ? Mm[k] * (this.o.airDamp ?? 4) : 0);
        const num = this.ev[k] + (dt * (A[k] + D[k] * this.ev[k] - kk * this.e[k])) / Mm[k];
        this.ev[k] = num / (1 + (dt * (D[k] + dd)) / Mm[k] + (dt * dt * (K[k] + kk)) / Mm[k]);
        const vmax = k ? 3 : (this.o.maxRate ?? 0.6);
        this.ev[k] = clamp(this.ev[k], -vmax, vmax);
        this.e[k] += this.ev[k] * dt;
        const lim = k === 2 ? 0.16 : k ? 0.22 : this.limitDev;
        if (Math.abs(this.e[k]) > lim) {
          this.e[k] = clamp(this.e[k], -lim, lim);
          this.ev[k] *= 0.5;
        }
      }
      const hv0 = [this.hv[0], this.hv[1]];
      const got = nOn ? 1 : 0,
        Hf = [ex - lostX + got * reactX, ez - lostZ + got * reactZ];
      for (let k = 0; k < 2; k++) {
        const ka = nOn ? (honest ? 0 : kh * 0.02) : kh * 0.3,
          ca = nOn ? (honest ? 0 : chh * 0.1) : chh * 0.5;
        this.hv[k] = (this.hv[k] + (dt * (Hf[k] - ka * this.h[k])) / m) / (1 + (dt * ca) / m + (dt * dt * ka) / m);
        this.h[k] += this.hv[k] * dt;
        if (Math.abs(this.h[k]) > this.limitDev) {
          this.h[k] = clamp(this.h[k], -this.limitDev, this.limitDev);
          this.hv[k] = 0;
        }
        this.helper[2 * k] = -ka * this.h[k] - ca * this.hv[k];
      }
      this.helper[1] = this.settling ? 0 : (m * (this.ev[0] - ev0)) / dt - A[0];
      if (honest) {
        this.helper[0] = nOn ? 0 : (m * (this.hv[0] - hv0[0])) / dt - Hf[0];
        this.helper[2] = nOn ? 0 : (m * (this.hv[1] - hv0[1])) / dt - Hf[1];
      }
      if (honest && nOn) {
        const got1 = this.spread(this.helper[1]);
        Fy += got1;
        this.helper[1] -= got1;
        A[0] += got1;
      }
      if (!this.trunk) Fy += this.diveF;
      if (this.trunk) {
        const want =
          wsum > 0.01 && !this.handled
            ? [needX - Fx + ex, needY + A[0] - ey + this.helper[1] - Fy, needZ - Fz + ez]
            : null;
        if (want) {
          this.carryTrunk(want);
          Fx += this.trunkF[0];
          Fy += this.trunkF[1];
          Fz += this.trunkF[2];
          const short = Math.max(0, (want[1] - this.trunkF[1]) * Math.sign(this.helper[1]));
          this.helper[1] = Math.sign(this.helper[1]) * Math.min(Math.abs(this.helper[1]), short);
        } else if (wsum > 0.01) Fy += this.diveF;
      }
      Fx += ex;
      Fy += ey;
      Fz += ez;
    } else if (this.trunk && wsum > 0.01 && !this.handled) {
      this.carryTrunk([needX - Fx, needY - Fy, needZ - Fz]);
      Fx += this.trunkF[0];
      Fy += this.trunkF[1];
      Fz += this.trunkF[2];
    }
    let dax = 0,
      day = 0,
      daz = 0;
    if (this.solved) this.h[0] = this.h[1] = this.hv[0] = this.hv[1] = this.helper[0] = this.helper[2] = 0;
    if (live && !this.settling) {
      dax = (m * (this.hv[0] - ev00[0])) / dt;
      day = (m * (this.ev[0] - ev00[1])) / dt;
      daz = (m * (this.hv[1] - ev00[2])) / dt;
    }
    const old = this.com.slice();
    this.com[0] = R.com[0] + this.h[0];
    this.com[1] = R.com[1] + this.e[0];
    this.com[2] = R.com[2] + this.h[1];
    this.heading = R.heading;
    this.pitch = R.pitch + this.e[1];
    this.roll = R.roll + this.e[2];
    for (let k = 0; k < 3; k++) this.vel[k] = (this.com[k] - old[k]) / dt;
    quatFromHPR(this.heading, this.pitch, this.roll, this.q);
    this.F[0] = Fx;
    this.F[1] = Fy;
    this.F[2] = Fz;
    if (!this.settling) {
      this.residual[0] = needX + dax - Fx - this.helper[0];
      this.residual[1] = needY + day - Fy - this.helper[1];
      this.residual[2] = needZ + daz - Fz - this.helper[2];
    }
    this.place(false, dt);
  }
  gripOf(s, g, fn) {
    const W = this.world,
      S = g.sample(s.x, s.z),
      M = W.on('ground.yield') ? S.mat : W.materials.get('earth'),
      A = s.area;
    const intact = M.crust > 0 && !s.crustBroken,
      depth = Math.max(0, S.h0 - s.y);
    const buried = intact || M.strength >= 1e6 ? 0 : Math.min(depth, s.height);
    const wall = buried > 0 ? 2 * s.radius * buried * M.shape * ploughPressure(M, depth - 0.5 * buried, 0, S.gain) : 0;
    const coh = fn > 0 && !intact ? (M.crust > 0 ? 300 : M.cohesion) * A : 0;
    s.slip = 0;
    s.limit = !W.on('ground.grip') ? Infinity : (M.crust > 0 && !intact ? 0.7 : M.mu) * s.muScale * fn + coh + wall;
    return s.limit;
  }
  spread(d) {
    if (Math.abs(d) < 1e-9) return 0;
    let room = 0;
    const rm = (L) => (d > 0 ? Math.max(0, L.fmax - L.force[1]) * L.w8 : L.force[1]);
    for (const L of this.legs) if (L.on) room += rm(L);
    if (room <= 1e-9) return 0;
    const q = Math.min(Math.abs(d), room) / room,
      sg = Math.sign(d) * q;
    for (const L of this.legs)
      if (L.on) {
        const a = sg * rm(L);
        L.force[1] += a;
        L.peak = Math.max(L.peak, L.force[1]);
      }
    return sg * room;
  }
  spreadT(dx, dz) {
    const d = Math.hypot(dx, dz);
    if (d < 1e-9) return [0, 0];
    let room = 0;
    const rm = (L) => Math.max(0, Math.min(L.gripL || 0, 1e6) - Math.hypot(L.force[0], L.force[2]));
    for (const L of this.legs) if (L.on) room += rm(L);
    if (room <= 1e-9) return [0, 0];
    const q = Math.min(d, room) / room;
    for (const L of this.legs)
      if (L.on) {
        const a = (q * rm(L)) / d;
        L.force[0] += dx * a;
        L.force[2] += dz * a;
      }
    return [dx * Math.min(1, room / d), dz * Math.min(1, room / d)];
  }
  carryTrunk(want) {
    const W = this.world,
      g = W.ground,
      soft = W.on('ground.yield'),
      cap = this.trunkCap;
    let up = 0,
      down = 0,
      side = 0,
      mu = 0.6,
      coh = 0;
    const parts = this.parts || (this.parts = []);
    parts.length = 0;
    const rv = this.rv || this.vel,
      hs = Math.hypot(rv[0], rv[2]),
      vs = Math.max(0, -rv[1]);
    const add = (c, x, y, z, r, len, sk) => {
      const S = g.sample(x, z),
        M = S.mat,
        d = S.h0 - (y - r);
      if (d <= 0 || (g.external && S.top - (y - r) <= 0)) return;
      const wid = len + 2 * r;
      mu = M.mu;
      let u;
      if (!soft || M.strength >= 1e6) u = Infinity;
      else {
        const fr = Math.min(1, d / r),
          A = wid * 2 * r * 0.8 * fr,
          Lb = bulbDepth(M, r);
        const p = yieldPressure(M, d, S.gain, Lb);
        const pl = ploughPressure(M, d, hs, S.gain);
        u = (p + sk * M.drag * M.density * vs * vs) * A;
        if (M.crust > 0 && d < M.crustThickness) u = Math.max(u, M.crust * S.gain * A);
        side += Math.min(d, 2 * r) * (2 * r + 0.5 * len) * pl;
        coh += M.cohesion * A;
        if (d > r) down += (0.5 * M.cohesion * S.gain + M.density * W.gravity * (d - r)) * A * Math.min(1, (d - r) / r);
      }
      up += u;
      if (c) {
        c.capU = u;
        parts.push(c);
      }
    };
    for (const H of this.hull) H.capU = 0;
    for (const H of this.hull) {
      const c = H.c;
      add(
        H,
        (c.a[0] + c.b[0]) / 2,
        Math.min(c.a[1], c.b[1]),
        (c.a[2] + c.b[2]) / 2,
        0.5 * (c.ra + c.rb),
        Math.hypot(c.b[0] - c.a[0], c.b[2] - c.a[2]),
        H.def.shapeK ?? 0.6,
      );
    }
    for (const c of this.o.attached || [])
      add(
        null,
        (c.a[0] + c.b[0]) / 2,
        Math.min(c.a[1], c.b[1]),
        (c.a[2] + c.b[2]) / 2,
        0.5 * (c.ra + c.rb),
        Math.hypot(c.b[0] - c.a[0], c.b[2] - c.a[2]),
        0.6,
      );
    for (const L of this.legs) if (!L.on) add(null, L.pos[0], L.pos[1] + L.s.radius, L.pos[2], L.s.radius, 0, 0.6);
    const F = this.trunkF;
    F[1] = clamp(want[1], -down, up);
    const lim = side + coh + mu * Math.max(0, F[1]),
      h = Math.hypot(want[0], want[2]),
      q = h > lim ? lim / h : 1;
    F[0] = want[0] * q;
    F[2] = want[2] * q;
    cap[0] = up;
    cap[1] = down;
    cap[2] = lim;
    let tot = 0;
    for (const H of parts) tot += Math.min(H.capU, 1e6);
    for (const H of this.hull) H.share = tot > 0 ? Math.min(H.capU, 1e6) / tot : 0;
  }
  alloc(R, F) {
    let S0 = 0,
      Su = 0,
      Sv = 0,
      Suu = 0,
      Suv = 0,
      Svv = 0,
      n = 0;
    for (const L of this.legs) {
      L.dem = 0;
      if (!L.on) continue;
      n++;
      const u = (L.u = L.s.x - R.com[0]),
        v = (L.v = L.s.z - R.com[2]),
        w = (L.def.weight ?? 1) * L.w8;
      S0 += w;
      Su += w * u;
      Sv += w * v;
      Suu += w * u * u;
      Suv += w * u * v;
      Svv += w * v * v;
    }
    if (!n) return 0;
    const reg = (this.o.momentRidge ?? 0.004) * S0 + 1e-6;
    const A = [
      [S0, Su, Sv, F],
      [Su, Suu + reg, Suv, 0],
      [Sv, Suv, Svv + reg, 0],
    ];
    const x = solve3(A);
    let tot = 0;
    for (const L of this.legs)
      if (L.on) {
        L.dem = Math.max(0, (L.def.weight ?? 1) * L.w8 * (x[0] + x[1] * L.u + x[2] * L.v));
        tot += L.dem;
      }
    for (const L of this.legs) if (L.on) L.dem = tot > 1e-9 ? (L.dem * F) / tot : F / n;
    let given = 0;
    for (const L of this.legs) if (L.on) given += R.legs[L.i].load || 0;
    if (given > 0) for (const L of this.legs) if (L.on) L.dem = (F * (R.legs[L.i].load || 0)) / given;
    return F;
  }
  place(first, dt = 1 / 240) {
    const R = this.ref,
      W = this.world,
      g = W.ground,
      live = W.on('body.weight');
    if (first && !this.settling && W.t === W.t0 && !this.placed) {
      this.heading = R.heading;
      this.pitch = R.pitch;
      this.roll = R.roll;
      this.placed = true;
    }
    for (const L of this.legs) {
      const r = R.legs[L.i];
      if (L.on && this.solved && live) {
        L.pos[0] = r.target[0];
        L.pos[2] = r.target[2];
        if (this.absolute) {
          const k = first || this.settling ? 0 : 1 - smooth(0, 0.03, W.t - L.tOn);
          L.pos[1] = L.s.y + clamp(L.landOff || 0, -0.05, 0.05) * k;
        } else L.pos[1] = r.target[1] + (L.n.zp - L.s.zp);
        L.dy = L.pos[1] - r.target[1];
      } else if (L.on) {
        const k = live && !first && !this.settling ? 1 - smooth(0, 0.03, W.t - L.tOn) : 0;
        L.pos[0] = L.s.x;
        L.pos[1] = L.s.y + clamp(L.landOff || 0, -0.05, 0.05) * k;
        L.pos[2] = L.s.z;
      } else if (live) {
        const age = W.t - L.tOff,
          nom = this.nominal;
        const h0 = g.height(r.target[0], r.target[2]);
        const dec = Math.exp(-age / 0.12);
        const up = Math.max(0, r.target[1] - (h0 - nom));
        const room = this.solved ? Math.max(0, -L.off[1]) : L.lift;
        const lift = this.clearance * room * smooth(0, 0.1, age) * (1 - smooth(0.35, 0.6, age)) * smooth(0, 0.03, up);
        const wA = R.authority;
        const gx = L.off[0] * dec + this.h[0] * 0.7 * (1 - dec),
          gz = L.off[2] * dec + this.h[1] * 0.7 * (1 - dec),
          gy = L.off[1] * dec + lift;
        L.pos[0] = r.target[0] + gx * wA + this.h[0] * (1 - wA);
        L.pos[1] = r.target[1] + gy * wA + this.e[0] * (1 - wA);
        L.pos[2] = r.target[2] + gz * wA + this.h[1] * (1 - wA);
      } else {
        L.pos[0] = r.target[0];
        L.pos[1] = r.target[1];
        L.pos[2] = r.target[2];
      }
      const y = L.pos[1] + L.c.ra,
        o = L.i * 10;
      if (first) L.c.place([L.pos[0], y, L.pos[2]]);
      else L.c.moveTo(L.pos[0], y, L.pos[2], L.pos[0], y, L.pos[2], dt);
      L.c.contact = L.on ? supportRecord(L.c, L.s) : null;
      if (L.c.contact) L.c.contact.force = L.force.slice();
      this.outLegs.set(
        [
          L.pos[0],
          L.pos[1],
          L.pos[2],
          L.force[0],
          L.force[1],
          L.force[2],
          L.on ? 1 : 0,
          L.on ? L.s.zp : 0,
          L.on ? L.s.slip : 0,
          L.on ? L.s.util : 0,
        ],
        o,
      );
    }
    for (const H of this.hull) {
      let a = H.c.a,
        b = H.c.b;
      if (!H.def.collider) {
        a = this.rot(H.def.a, [0, 0, 0]).map((v, k) => v + this.com[k]);
        b = this.rot(H.def.b || H.def.a, [0, 0, 0]).map((v, k) => v + this.com[k]);
        if (first) H.c.place(a, b);
        else H.c.moveTo(...a, ...b, dt);
      }
      const top = g.height(a[0], a[2]),
        d = top - (Math.min(a[1], b[1]) - H.c.ra);
      if (this.trunk && !(R.authority < 0.99 && this.handled)) {
        const F = this.trunkF,
          q = R.authority < 0.99 && F[0] + F[1] + F[2] !== 0 ? H.share || 0 : 0;
        H.c.contact =
          q > 0
            ? contactRecord({
                collider: H.c.name,
                material: g.sample(a[0], a[2]).mat.name,
                pos: [a[0], Math.min(a[1], b[1]) - H.c.ra, a[2]],
                force: F.map((v) => v * q),
                area: (this.o.hullArea || 0.03) / this.hull.length,
                pressure: (F[1] * q * this.hull.length) / (this.o.hullArea || 0.03),
                sink: Math.max(0, d),
                limit: this.trunkCap[2] * q,
                grip: this.trunkCap[2] > 0 ? Math.min(1, Math.hypot(F[0], F[2]) / this.trunkCap[2]) : 0,
              })
            : null;
        continue;
      }
      H.c.contact =
        R.authority < 0.5 && d > 0
          ? contactRecord({
              collider: H.c.name,
              material: g.sample(a[0], a[2]).mat.name,
              pos: [a[0], a[1] - H.c.ra, a[2]],
              force: this.F.map((v) => (v * (1 - R.authority)) / this.hull.length),
              area: (this.o.hullArea || 0.03) / this.hull.length,
              sink: d,
            })
          : null;
      if (H.c.contact) H.c.contact.pressure = H.c.contact.force[1] / H.c.contact.area;
    }
    this.outPose.set([
      this.com[0],
      this.com[1],
      this.com[2],
      this.heading,
      this.pitch,
      this.roll,
      this.h[0],
      this.e[0],
      this.h[1],
      this.e[1],
      this.e[2],
      this.F[0],
      this.F[1],
    ]);
  }
  momentum(out = {}) {
    return Object.assign(out, {
      mass: this.mass,
      com: this.com.slice(),
      vel: this.vel.slice(),
      angMom: [this.I[0] * this.ev[2], 0, this.I[2] * this.ev[1]],
      external: this.F.slice(),
      helper: this.helper.slice(),
      residual: this.residual.slice(),
    });
  }
  save() {
    const st = this.saveState();
    if (this.twinHistory) {
      const T = this.twin,
        idx = [];
      for (let k = 0; k < T.zp.length; k++) if (T.zp[k] || T.broken[k]) idx.push(k);
      st.tw = {
        idx: Int32Array.from(idx),
        zp: Float32Array.from(idx, (k) => T.zp[k]),
        br: Uint8Array.from(idx, (k) => T.broken[k]),
      };
    }
    return st;
  }
  saveState() {
    return cloneState({
      residual: this.residual,
      trunkF: this.trunkF,
      trunkCap: this.trunkCap,
      rc1: this.rc1,
      rv: this.rv,
      e: this.e,
      ev: this.ev,
      adapt: this.adapt,
      h: this.h,
      hv: this.hv,
      com: this.com,
      vel: this.vel,
      F: this.F,
      helper: this.helper,
      heading: this.heading,
      pitch: this.pitch,
      roll: this.roll,
      diveTarget: this.diveTarget || 0,
      meanOff: this.meanOff || 0,
      gap: this.gap || 0,
      wasDive: this.wasDive || 0,
      P: this.outPose,
      OL: this.outLegs,
      L: this.legs.map((l) => ({
        s: l.s.state(),
        n: l.n ? l.n.state() : null,
        on: l.on,
        off: l.off,
        pos: l.pos,
        lad: l.lad,
        pre: l.pre || 0,
        sOff: l.sOff || 0,
        w8: l.w8,
        force: l.force,
        lift: l.lift,
        tOff: l.tOff,
        tOn: l.tOn,
        dprev: l.dprev,
        slipD: l.slipD,
        dy: l.dy || 0,
        peak: l.peak,
        last: l.last,
        landOff: l.landOff,
        prevY: l.prevY,
      })),
    });
  }
  load(S) {
    const { tw, ...S0 } = S;
    if (tw) {
      const T = this.twin;
      T.zp.fill(0);
      T.broken.fill(0);
      for (let i = 0; i < tw.idx.length; i++) {
        T.zp[tw.idx[i]] = tw.zp[i];
        T.broken[tw.idx[i]] = tw.br[i];
      }
    }
    const { L, P, OL, ...rest } = cloneState(S0);
    Object.assign(this, rest);
    this.outPose.set(P);
    this.outLegs.set(OL);
    L.forEach(({ s, n, ...r }, i) => {
      if (n) this.legs[i].n.restore(n);
      Object.assign(this.legs[i], r);
      this.legs[i].s.restore(s);
    });
  }
}
const yN = (r, k) => r.target[k];
function solve3(A) {
  for (let i = 0; i < 3; i++) {
    let p = i;
    for (let j = i + 1; j < 3; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
    [A[i], A[p]] = [A[p], A[i]];
    for (let j = 0; j < 3; j++)
      if (j !== i) {
        const f = A[j][i] / A[i][i];
        for (let k = i; k < 4; k++) A[j][k] -= f * A[i][k];
      }
  }
  return [A[0][3] / A[0][0], A[1][3] / A[1][1], A[2][3] / A[2][2]];
}
function quatFromHPR(h, p, r, o = [0, 0, 0, 1]) {
  const cy = Math.cos(-h / 2),
    sy = Math.sin(-h / 2),
    cz = Math.cos(p / 2),
    sz = Math.sin(p / 2),
    cr_ = Math.cos(r / 2),
    sr = Math.sin(r / 2);
  const ax = sy * sz,
    ay = sy * cz,
    az = cy * sz,
    aw = cy * cz;
  o[0] = aw * sr + ax * cr_;
  o[1] = ay * cr_ + az * sr;
  o[2] = az * cr_ - ay * sr;
  o[3] = aw * cr_ - ax * sr;
  return o;
}
