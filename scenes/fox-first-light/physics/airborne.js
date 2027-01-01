import { PHASE } from './world.js';
import DEFS from './materials-air.js';
import { clamp } from './util.js';
import { Log } from './air.js';

const ETA = (4 / 3) * Math.PI,
  RV = 461.5;

export const betaOf = (rhoF, rhoP) => (3 * rhoF) / (2 * rhoP + rhoF);

export function terminalSpeed(
  d,
  rhoP,
  { rho = 1.34, nu = 1.27e-5, c0 = 0.6, d0 = 5.83, g = 9.81, buoyancy = true } = {},
) {
  const beta = betaOf(rho, rhoP);
  const A = buoyancy
    ? (2 * (1 - beta) * g * d * d * d) / (beta * c0 * nu * nu)
    : ((rho / (rho * nu) ** 2) * 8 * ((Math.PI / 6) * d * d * d * rhoP) * g) / Math.PI / c0;
  const s = 0.5 * d0 * (Math.sqrt(1 + (4 * Math.sqrt(A)) / (d0 * d0)) - 1);
  return (s * s * nu) / d;
}

export const satVapor = (T) => 1e5 * Math.exp(11.6834 - 3816.44 / (226.87 + T));

export function condensate(chi, Ta, rh, Te) {
  const T = Ta + chi * (Te - Ta),
    ea = rh * satVapor(Ta),
    ee = satVapor(Te),
    x = ea + chi * (ee - ea) - satVapor(T);
  return x > 0 ? x / (RV * (T + 273.15)) : 0;
}
export function peakCondensate(Ta, rh, Te, n = 400) {
  let m = 0;
  for (let i = 1; i < n; i++) {
    const c = condensate(i / n, Ta, rh, Te);
    if (c > m) m = c;
  }
  return m;
}

export function condensationThreshold(rh, Te) {
  let lo = -80,
    hi = Te;
  if (peakCondensate(hi - 0.01, rh, Te)) return NaN;
  for (let i = 0; i < 40; i++) {
    const m = 0.5 * (lo + hi);
    peakCondensate(m, rh, Te) > 0 ? (lo = m) : (hi = m);
  }
  return lo;
}
const NT = 256,
  CMIN = 1e-3;

function mixTable(Ta, rh, Te, spread) {
  const tab = new Float32Array(NT + 1),
    G = [
      [-2.02, 0.02],
      [-1.28, 0.222],
      [-0.53, 0.534],
      [0.53, 0.534],
      [1.28, 0.222],
      [2.02, 0.02],
    ];
  const ws = G.reduce((s, g) => s + g[1], 0),
    norm = G.reduce((s, g) => s + g[1] * Math.exp(spread * g[0]), 0) / ws;
  for (let i = 0; i <= NT; i++) {
    const chi = CMIN * Math.pow(1 / CMIN, i / NT);
    if (spread <= 0) {
      tab[i] = condensate(chi, Ta, rh, Te);
      continue;
    }
    let sc = 1 / norm;
    for (let it = 0; it < 6; it++) {
      const mm = G.reduce((s, g) => s + g[1] * Math.min(1, chi * sc * Math.exp(spread * g[0])), 0) / ws;
      sc *= chi / mm;
    }
    tab[i] =
      G.reduce((s, g) => s + g[1] * condensate(Math.min(1, chi * sc * Math.exp(spread * g[0])), Ta, rh, Te), 0) / ws;
  }
  return tab;
}
const look = (tab, chi) => {
  if (chi <= CMIN) return 0;
  const f = ((Math.log(chi) / Math.log(CMIN)) * -1 + 1) * NT,
    i = Math.min(NT - 1, f | 0);
  return tab[i] + (tab[i + 1] - tab[i]) * (f - i);
};

export function puffLaw(Q, v, t, alpha = 0.1) {
  const c = Math.cbrt(Q / ETA),
    se = c / alpha,
    te = c / (4 * alpha * v),
    s = se * Math.sqrt(Math.sqrt((t + te) / te));
  return { travel: s - se, radius: alpha * s, chi: (se / s) ** 3, speed: v * (se / s) ** 3 };
}

export const AIRBORNE_STRIDE = 12;
export const AIRBORNE_LAYOUT = [
  'x',
  'y',
  'z',
  'radius',
  'opacity',
  'kind',
  'vx',
  'vy',
  'vz',
  'density',
  'sigma',
  'age',
];
export const KIND = { powder: 0, breath: 1 };
const opacityOf = (sigma, r) => 1 - Math.exp(-sigma * 1.3333 * r);

const PS = 16;

export class Airborne {
  constructor(world, o = {}) {
    this.name = 'airborne';
    this.phase = PHASE.loose;
    this.world = world;
    this.o = o;
    world.materials.extend(DEFS);
    const A = (this.A = world.materials.get('air'));
    this.M = world.materials.get('powder');
    this.B = world.materials.get('breath');
    this.Ta = o.temperature ?? A.temperature;
    this.rh = o.humidity ?? A.humidity;
    this.max = o.max ?? 3000;
    this.maxB = o.maxBreath ?? 400;
    this.every = Math.max(1, Math.round(world.hz / (o.rate ?? 60)));
    this.wx = this.wz = 0;
    this.floorCh = 0;
    this.h = this.every * world.dt;
    this.p = new Float64Array(this.max * PS);
    this.n = 0;
    this.cache = new Float64Array(this.max * 3);
    this.puffs = [];
    this.emitters = [];
    this.clouds = new Map();
    this.tables = new Map();
    this.kBreath = ((o.breathGain ?? 1) * 1.5) / (1000 * this.B.droplet);
    this.rs = Math.floor(world.random('airborne')() * 4294967296) | 0;
    this.nextId = 1;
    this.nextCloud = 1;
    this.ticks = 0;
    this.tick = 0;
    this.led = { emitted: 0, deposited: 0, faded: 0, skipped: 0, given: 0 };
    this.u = [0, 0, 0];
    this.record = o.record !== false;
    this.logEvery = Math.max(1, Math.round(1 / ((o.logHz ?? 20) * this.h)));
    this.log = new Rows();
    this.born = new Log();
    this.stats = world.channel('airborne.stats', new Float32Array(10), {
      names: ['powder', 'breath', 'airMass', 'depositedMass', 'cx', 'cy', 'cz', 'bx', 'by', 'bz'],
    });
    world.listen('eject', (e) => {
      if (e.kind === 'powder') this.eject(e);
    });
    world.listen('exhale', (e) => this.exhale(e));
  }
  rnd() {
    let a = (this.rs = (this.rs + 0x6d2b79f5) | 0),
      t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  gauss() {
    return (this.rnd() + this.rnd() + this.rnd() - 1.5) * 2;
  }
  dragConsts(d, rhoP) {
    const { density: rho, viscosity: nu } = this.A,
      b = betaOf(rho, rhoP);
    return { kap: (b * this.M.c0 * nu) / (2 * d * d), sr: Math.sqrt(d / nu), ay: (1 - b) * this.world.gravity };
  }
  addGrain(x, y, z, vx, vy, vz, d, rhoP, mass, r0 = 0.01, cloud = 0) {
    if (this.n >= this.max) return -1;
    const k = this.dragConsts(d, rhoP),
      o = PS * this.n++,
      p = this.p,
      id = this.nextId++;
    const ext = (3 * mass) / (rhoP * d);
    p[o] = x;
    p[o + 1] = y;
    p[o + 2] = z;
    p[o + 3] = vx;
    p[o + 4] = vy;
    p[o + 5] = vz;
    p[o + 6] = k.kap;
    p[o + 7] = k.sr;
    p[o + 8] = k.ay;
    p[o + 9] = mass;
    p[o + 10] = id;
    p[o + 11] = this.tick * this.h;
    p[o + 12] = cloud;
    p[o + 13] = r0;
    p[o + 14] = ext;
    p[o + 15] = 0;
    if (this.record) {
      this.born.push([id, 0, this.tick, x, y, z, r0, ext, ext > 0 ? mass / ext : 0]);
    }
    return id;
  }
  eject(e) {
    const w = this.world;
    if (!w.on('loose.debris')) return 0;
    const M = this.M,
      count = e.count ?? 1,
      mass = (e.mass || 0) * (this.o.massPerPiece ? count : 1);
    if (!(mass > 0) || !e.pos) return 0;
    this.led.emitted += mass;
    const [x, y, z] = e.pos,
      v = e.vel || [0, 0, 0],
      rad = e.radius || 0.01;
    const grain = rad <= (this.o.grainMax ?? 0.0015);
    const rhoP = e.density > 0 ? e.density : M.density;
    const dMed = grain ? 2 * rad : M.diameter,
      grainMass = rhoP * (Math.PI / 6) * dMed ** 3;
    const oneGrain = mass < 1.5 * grainMass && grain;
    let n =
      this.o.perEvent ??
      e.particles ??
      (oneGrain ? 1 : Math.round(clamp(48 * Math.sqrt(mass / 1e-3), 1, this.o.maxPerEvent ?? 240)));
    const room = this.max - this.n;
    if (this.o.perEvent === undefined && e.particles === undefined) {
      n = Math.max(1, Math.round(n * Math.min(1, (room / this.max) * 2.5)));
    }
    n = Math.min(n, room);
    if (n <= 0) {
      this.led.skipped += mass;
      this._deposit(x, z, mass, rad);
      this.led.deposited -= mass;
      return 0;
    }
    const cloudR = grain ? Math.max(0.01, 3 * Math.cbrt(mass / M.depositDensity / ETA)) : rad;
    const r0 = clamp(Math.max((cloudR * 1.5) / Math.cbrt(n), 0.004), 0.004, 0.2);
    const spread = e.spread ?? (oneGrain ? 0 : 0.25 * Math.hypot(v[0], v[1], v[2]));
    let cl = null;
    const src = e.source || '';
    for (const c of this.clouds.values())
      if (
        c.src === src &&
        this.tick - c.tick < 0.15 / this.h &&
        (c.x - x) ** 2 + (c.y - y) ** 2 + (c.z - z) ** 2 < 0.06
      ) {
        cl = c;
        break;
      }
    if (!cl) {
      cl = {
        id: this.nextCloud++,
        src,
        tick: this.tick,
        v0: Math.hypot(v[0], v[1], v[2]),
        x,
        y,
        z,
        r: cloudR,
        live: 0,
        m: 0,
        sx: 0,
        sy: 0,
        sz: 0,
        s2: 0,
        ix: 0,
        iy: 0,
        iz: 0,
      };
      this.clouds.set(cl.id, cl);
    }
    const jit = this.o.perEvent === 1 || oneGrain ? 0 : 1,
      ss = jit * (e.sizeSpread ?? (grain ? 0.25 : M.sizeSpread));
    const gy = w.ground.surface(x, z);
    for (let i = 0; i < n; i++) {
      const d = dMed * Math.exp(ss * clamp(this.gauss(), -2, 2));
      let px = x,
        py = y,
        pz = z,
        vx = v[0],
        vy = v[1],
        vz = v[2];
      if (jit) {
        px += this.gauss() * cloudR * 0.5;
        py += this.gauss() * cloudR * 0.5;
        pz += this.gauss() * cloudR * 0.5;
        vx += this.gauss() * spread;
        vy += this.gauss() * spread;
        vz += this.gauss() * spread;
      }
      if (py < gy + 0.003) py = gy + 0.003 + (jit ? this.rnd() * 0.01 : 0);
      this.addGrain(
        px,
        py,
        pz,
        vx,
        vy,
        vz,
        d,
        rhoP,
        mass / n,
        oneGrain ? rad : (this.o.r0 ?? r0),
        this.o.couple === false ? 0 : cl.id,
      );
      if (jit)
        this.p[PS * this.n - 1] =
          (this.o.churn ?? M.churn) + (this.o.churn === 0 ? 0 : 0.12 * Math.hypot(v[0], v[1], v[2]));
    }
    cl.live += n;
    return n;
  }
  _deposit(x, z, mass, r) {
    this.led.deposited += mass;
    const g = this.world.ground;
    if (this.o.deposit !== false && g.nx) g.deposit(x, z, clamp(r, 0.005, 0.03), mass / this.M.depositDensity);
  }
  table(Te) {
    if (!this.tables.has(Te)) this.tables.set(Te, mixTable(this.Ta, this.rh, Te, this.o.mixing ?? this.B.mixing));
    return this.tables.get(Te);
  }
  addPuff(x, y, z, wx, wy, wz, Q, Te, q = Q, alphaK = 1) {
    if (this.puffs.length >= this.maxB) return null;
    const r = Math.cbrt(Q / ETA),
      r3 = r * r * r,
      B = this.B;
    const buoy = (this.o.buoyancy ?? B.buoyancy) * this.world.gravity * ((Te - this.Ta) / (this.Ta + 273.15)) * r3;
    const share = q / Q,
      sc = this.o.shareScale ?? (share < 1 ? Math.min(1, (this.o.overlap ?? 2.4) * Math.cbrt(share)) : 1);
    const P = {
      id: this.nextId++,
      x,
      y,
      z,
      px: wx * r3,
      py: wy * r3,
      pz: wz * r3,
      r,
      r0: r,
      buoy,
      Te,
      alpha: (this.o.entrainment ?? B.entrainment) * alphaK,
      sc,
      dens: share / sc ** 3,
      age: 0,
      churn: 0,
      c: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      seen: false,
    };
    this.table(Te);
    this.puffs.push(P);
    if (this.record) this.born.push([P.id, 1, this.tick, x, y, z, r * sc, 0, 1000]);
    return P;
  }
  exhale(e) {
    const V = e.volume ?? 45e-6,
      dur = e.duration ?? 0;
    if (!(V > 0)) return;
    const Te = e.temp ?? this.B.temperature;
    let col = -1;
    if (e.collider !== undefined && e.collider !== null) {
      const c =
        typeof e.collider === 'object'
          ? e.collider
          : typeof e.collider === 'number'
            ? this.world.colliders[e.collider]
            : this.world.collider(e.collider);
      if (c) col = c.id;
    }
    const K = this.o.puffs ?? clamp(Math.round(dur * (this.o.puffRate ?? 40)), dur > 0.1 ? 6 : 1, 32);
    const eff = K === 1 ? V : Math.max(V / K, V / Math.max(1, dur / (this.o.coherent ?? 0.5)));
    let off = [0, 0, 0];
    if (col >= 0) {
      const c = this.world.colliders[col];
      off = [0, 1, 2].map((k) => e.pos[k] - 0.5 * (c.a[k] + c.b[k]));
    }
    const em = {
      pos: [...e.pos],
      vel: [...(e.vel || [0, 0, 0])],
      off,
      col,
      V,
      dur: K === 1 ? 0 : dur,
      K,
      i: 0,
      t: 0,
      Te,
      eff,
    };
    this.emitters.push(em);
    this._emit(em, 0);
  }
  _emit(em, dt) {
    const w = this.world;
    while (em.i < em.K && (em.K === 1 || em.t >= (em.i / em.K) * em.dur - 1e-9)) {
      let [x, y, z] = em.pos;
      const [vx0, vy0, vz0] = em.vel;
      let cv = [0, 0, 0];
      if (em.col >= 0) {
        const c = w.colliders[em.col];
        x = 0.5 * (c.a[0] + c.b[0]) + em.off[0];
        y = 0.5 * (c.a[1] + c.b[1]) + em.off[1];
        z = 0.5 * (c.a[2] + c.b[2]) + em.off[2];
        if (this.o.inherit !== false) cv = [0, 1, 2].map((k) => 0.5 * (c.va[k] + c.vb[k]));
      }
      let vx = vx0,
        vy = vy0,
        vz = vz0,
        ak = 1;
      if (em.K > 1 && this.o.jitter !== false) {
        const sp = Math.hypot(vx, vy, vz),
          ph = (em.i + 0.5) / em.K,
          env = 0.55 + 0.6 * Math.sin(Math.PI * Math.min(1, ph * 1.15 + 0.08)) * (1.1 - 0.3 * ph);
        const g = 0.06 * sp;
        const f = env * (0.9 + 0.2 * this.rnd());
        vx = vx * f + g * this.gauss();
        vy = vy * f + g * this.gauss();
        vz = vz * f + g * this.gauss();
        ak = 0.8 + 0.4 * this.rnd();
      }
      const u = w.air.velocity(x, y, z, w.t, this.u);
      const P = this.addPuff(
        x,
        y,
        z,
        vx + cv[0] - u[0],
        vy + cv[1] - u[1],
        vz + cv[2] - u[2],
        em.eff,
        em.Te,
        em.V / em.K,
        ak,
      );
      if (P) {
        if (em.K > 1 && this.o.jitter !== false) P.churn = this.o.breathChurn ?? this.B.churn;
        P.vx = vx + cv[0];
        P.vy = vy + cv[1];
        P.vz = vz + cv[2];
      }
      em.i++;
    }
    em.t += dt;
    return em.i >= em.K;
  }
  step(dt, t) {
    if (++this.ticks < this.every) return;
    this.ticks = 0;
    this.tick++;
    const h = this.h,
      tn = t + dt,
      pm = this.world.air.params;
    if (pm) {
      this.wx = pm.wx;
      this.wz = pm.wz;
      this.floorCh = this.M.churn > 0 && this.o.churn !== 0 ? 0.15 * this.world.air.intensity * pm.U : 0;
    }
    this._powder(h, tn);
    for (let i = this.emitters.length - 1; i >= 0; i--) {
      const em = this.emitters[i];
      if (em.i >= em.K) this.emitters.splice(i, 1);
      else if (this._emit(em, h)) this.emitters.splice(i, 1);
    }
    this._breath(h, tn);
  }
  _powder(h, t) {
    const p = this.p,
      w = this.world,
      air = w.air,
      g = w.ground,
      u = this.u,
      S = this.stats;
    const now = this.tick * h,
      life = this.o.life ?? this.M.life,
      grow = this.o.grow ?? this.M.grow;
    const couple = w.on('air.coupling') && this.o.couple !== false && air.feed !== undefined;
    const logit = this.record && this.tick % this.logEvery === 0,
      flat = !g.o.height,
      gy0 = flat && !g.nx ? g.height(0, 0) : 0,
      flatFree = flat && !g.nx;
    const every = this.o.airEvery ?? 2;
    let cx = 0,
      cy = 0,
      cz = 0,
      mt = 0;
    let lastId = -1,
      cl = null;
    const C = this.cache;
    for (let i = 0; i < this.n; i++) {
      const o = i * PS,
        id = p[o + 10],
        c3 = i * 3;
      let x = p[o],
        y = p[o + 1],
        z = p[o + 2];
      const age = now - p[o + 11];
      if ((id + this.tick) % every === 0 || age <= h * 1.01) {
        air.velocity(x, y, z, t, u);
        const ch = p[o + 15];
        if (ch > 0) eddy(x - this.wx * t, y, z - this.wz * t, t, 16, this.floorCh + ch / (1 + 12 * age), u);
        C[c3] = u[0];
        C[c3 + 1] = u[1];
        C[c3 + 2] = u[2];
      }
      const ux = C[c3],
        uy = C[c3 + 1],
        uz = C[c3 + 2];
      const wx = p[o + 3] - ux,
        wy = p[o + 4] - uy,
        wz = p[o + 5] - uz,
        ay = p[o + 8],
        sr = p[o + 7],
        kap = p[o + 6],
        d0 = this.M.d0;
      let sp = Math.sqrt(wx * wx + wy * wy + wz * wz),
        q = Math.sqrt(sp) * sr + d0,
        k = kap * q * q;
      if (k * h > 0.05) {
        const e2 = Math.exp(-0.5 * k * h),
          eq = -ay / k,
          mx = wx * e2,
          my = eq + (wy - eq) * e2,
          mz = wz * e2;
        q = Math.sqrt(Math.sqrt(mx * mx + my * my + mz * mz)) * sr + d0;
        k = kap * q * q;
      }
      const e = Math.exp(-k * h),
        ik = 1 / k,
        f = (1 - e) * ik,
        eq = -ay * ik,
        ey = wy - eq;
      x += ux * h + wx * f;
      y += (uy + eq) * h + ey * f;
      z += uz * h + wz * f;
      const vx = ux + wx * e,
        vy = uy + eq + ey * e,
        vz = uz + wz * e,
        m = p[o + 9];
      if (p[o + 12] > 0) {
        if (p[o + 12] !== lastId) {
          lastId = p[o + 12];
          cl = this.clouds.get(lastId);
        }
        if (couple) {
          cl.m += m;
          cl.sx += m * x;
          cl.sy += m * y;
          cl.sz += m * z;
          cl.s2 += m * (x * x + y * y + z * z);
          cl.ix -= m * (vx - p[o + 3]);
          cl.iy -= m * (vy - p[o + 4] + ay * h);
          cl.iz -= m * (vz - p[o + 5]);
        }
      }
      const gy = flatFree ? gy0 : g.surface(x, z);
      const down = y <= gy;
      if (down || age > life) {
        if (down) {
          y = gy;
          this._deposit(x, z, m, p[o + 13] + grow * age);
        } else {
          this.led.deposited -= m;
          this._deposit(x, z, m, p[o + 13] + grow * age);
          this.led.faded += m;
        }
        if (this.record) this.log.add(this.tick, id, x, y, z, down ? -1 : -2, 0);
        if (p[o + 12] > 0 && --cl.live === 0 && !couple) {
          this.clouds.delete(cl.id);
          lastId = -1;
        }
        const l = --this.n;
        if (l !== i) {
          p.copyWithin(o, l * PS, l * PS + PS);
          C.copyWithin(c3, l * 3, l * 3 + 3);
          i--;
        }
        continue;
      }
      p[o] = x;
      p[o + 1] = y;
      p[o + 2] = z;
      p[o + 3] = vx;
      p[o + 4] = vy;
      p[o + 5] = vz;
      cx += m * x;
      cy += m * y;
      cz += m * z;
      mt += m;
      if (logit) this.log.add(this.tick, id, x, y, z, 0, 0);
    }
    if (this.clouds.size)
      for (const c of this.clouds.values()) {
        if (c.m > 0) {
          const im = 1 / c.m,
            X = c.sx * im,
            Y = c.sy * im,
            Z = c.sz * im,
            R = clamp(Math.sqrt(Math.max(0, c.s2 * im - X * X - Y * Y - Z * Z)) * 1.3, Math.max(c.r, 0.05), 1.0);
          const k = this.M.coupling;
          if (R < 1.0 && k > 0) {
            const fadeL = Math.exp((-(this.tick - c.tick) * h) / 0.35),
              vmax = Math.max(this.M.maxInduced, (this.o.carry ?? 0.8) * c.v0 * fadeL);
            this.led.given += air.feed(
              X,
              Math.max(Y, g.surface(X, Z) + 0.3 * R),
              Z,
              c.ix * k,
              c.iy * k,
              c.iz * k,
              R,
              c.id,
              vmax,
              Math.max(1.6 * R, 0.15),
              0.3,
            );
          }
          c.m = c.sx = c.sy = c.sz = c.s2 = c.ix = c.iy = c.iz = 0;
        }
        if (c.live <= 0) this.clouds.delete(c.id);
      }
    S[0] = this.n;
    S[2] = mt;
    S[3] = this.led.deposited;
    if (mt > 0) {
      S[4] = cx / mt;
      S[5] = cy / mt;
      S[6] = cz / mt;
    } else S[4] = S[5] = S[6] = 0;
  }
  _breath(h, t) {
    const w = this.world,
      u = this.u,
      diff = this.o.diffusion ?? this.B.diffusion,
      life = this.o.breathLife ?? this.B.life,
      exact = this.o.exactPuff;
    const logit = this.record && this.tick % Math.max(1, this.logEvery >> 1) === 0;
    let bx = 0,
      by = 0,
      bz = 0,
      bw = 0,
      j = 0;
    for (const P of this.puffs) {
      w.air.velocity(P.x, P.y, P.z, t, u);
      if (P.churn > 0) eddy(P.x - this.wx * t, P.y, P.z - this.wz * t, t + 7.1, 30, P.churn, u);
      P.py += 0.5 * P.buoy * h;
      const pm = Math.sqrt(P.px * P.px + P.py * P.py + P.pz * P.pz),
        r0 = P.r,
        r2 = r0 * r0;
      let r1 = Math.sqrt(Math.sqrt(r2 * r2 + 4 * P.alpha * pm * h));
      const ds = r1 - r0;
      if (diff > 0) {
        const sp = Math.sqrt(u[0] * u[0] + u[1] * u[1] + u[2] * u[2]);
        r1 = Math.sqrt(r1 * r1 + 2 * diff * (1 + sp) * h * Math.min(1, 0.15 + P.age * 2.5));
      }
      const tr = pm > 0 ? ds / P.alpha / pm : 0;
      const mx = u[0] * h + P.px * tr,
        my = u[1] * h + P.py * tr,
        mz = u[2] * h + P.pz * tr;
      P.x += mx;
      P.y += my;
      P.z += mz;
      P.r = r1;
      P.age += h;
      P.py += 0.5 * P.buoy * h;
      P.vx = mx / h;
      P.vy = my / h;
      P.vz = mz / h;
      const gy = w.ground.surface(P.x, P.z) + 0.5 * r1 * P.sc;
      if (P.y < gy && !exact) {
        P.y = gy;
        if (P.py < 0) P.py = 0;
      }
      P.c = look(this.tables.get(P.Te), (P.r0 / r1) ** 3) * P.dens;
      if (P.c > 2e-6) P.seen = true;
      const dead = P.age > life || (!exact && (P.seen ? P.c < 1.5e-5 * Math.min(1, P.dens) : P.age > 0.3));
      if (dead) {
        if (this.record) this.log.add(this.tick, P.id, P.x, P.y, P.z, -P.r * P.sc - 1, 0);
        continue;
      }
      if (logit) this.log.add(this.tick, P.id, P.x, P.y, P.z, P.r * P.sc, P.c);
      const wt = P.c * P.r ** 3 + 1e-15;
      bx += wt * P.x;
      by += wt * P.y;
      bz += wt * P.z;
      bw += wt;
      this.puffs[j++] = P;
    }
    this.puffs.length = j;
    const S = this.stats;
    S[1] = j;
    S[7] = bw ? bx / bw : 0;
    S[8] = bw ? by / bw : 0;
    S[9] = bw ? bz / bw : 0;
  }
  fill(out) {
    let n = 0;
    const p = this.p,
      now = this.tick * this.h,
      grow = this.o.grow ?? this.M.grow,
      life = this.o.life ?? this.M.life,
      cap = Math.floor(out.length / AIRBORNE_STRIDE);
    for (let i = 0; i < this.n && n < cap; i++) {
      const o = i * PS,
        q = n++ * AIRBORNE_STRIDE,
        age = now - p[o + 11],
        r = p[o + 13] + grow * age,
        fade = clamp((life - age) / 0.5, 0, 1);
      const den = (p[o + 9] / (ETA * r * r * r)) * fade,
        sig = (p[o + 14] / (ETA * r * r * r)) * fade;
      put(out, q, p[o], p[o + 1], p[o + 2], r, 0, p[o + 3], p[o + 4], p[o + 5], den, sig, age);
    }
    const life2 = this.o.breathLife ?? this.B.life,
      kb = this.kBreath;
    for (const P of this.puffs) {
      if (n >= cap) break;
      const c = P.c * clamp((life2 - P.age) / 0.5, 0, 1);
      put(out, n++ * AIRBORNE_STRIDE, P.x, P.y, P.z, P.r * P.sc, 1, P.vx, P.vy, P.vz, c, c * kb, P.age);
    }
    return n;
  }
  save() {
    return {
      rs: this.rs,
      n: this.n,
      p: this.p.slice(0, this.n * PS),
      c: this.cache.slice(0, this.n * 3),
      nextId: this.nextId,
      nextCloud: this.nextCloud,
      ticks: this.ticks,
      tick: this.tick,
      led: { ...this.led },
      puffs: this.puffs.map((P) => ({ ...P })),
      emit: this.emitters.map((e) => ({ ...e })),
      clouds: [...this.clouds.values()].map((c) => ({ ...c })),
      stats: this.stats.slice(),
      log: this.log.mark(),
      born: this.born.mark(),
    };
  }
  load(s) {
    this.rs = s.rs;
    this.n = s.n;
    this.p.set(s.p);
    this.cache.set(s.c);
    this.nextId = s.nextId;
    this.nextCloud = s.nextCloud;
    this.ticks = s.ticks;
    this.tick = s.tick;
    this.led = { ...s.led };
    this.puffs = s.puffs.map((P) => ({ ...P }));
    for (const P of this.puffs) this.table(P.Te);
    this.emitters = s.emit.map((e) => ({ ...e }));
    this.clouds = new Map(s.clouds.map((c) => [c.id, { ...c }]));
    this.stats.set(s.stats);
    this.log.reset(s.log);
    this.born.reset(s.born);
  }
  finish(clip) {
    clip.extra.airborne = encode(this);
    return clip.extra.airborne;
  }
}

function sn(th) {
  const t = th * 0.15915494309189535;
  let a = t - Math.floor(t);
  if (a >= 0.5) a -= 1;
  return 8 * a - 16 * a * Math.abs(a);
}
function eddy(x, y, z, t, k, a, u) {
  u[0] += a * sn(k * z + 0.6 * k * y + 2.1 * t);
  u[1] += 0.6 * a * sn(k * x - 0.7 * k * z + 1.7 * t + 1);
  u[2] += a * sn(0.8 * k * y + 0.7 * k * x - 2.3 * t + 2);
}
function put(out, q, x, y, z, r, kind, vx, vy, vz, den, sig, age) {
  out[q] = x;
  out[q + 1] = y;
  out[q + 2] = z;
  out[q + 3] = r;
  out[q + 4] = opacityOf(sig, r);
  out[q + 5] = kind;
  out[q + 6] = vx;
  out[q + 7] = vy;
  out[q + 8] = vz;
  out[q + 9] = den;
  out[q + 10] = sig;
  out[q + 11] = age;
}

class Rows {
  constructor() {
    this.buf = new Float64Array(7 * 2048);
    this.n = 0;
    this.head = null;
  }
  add(t, id, x, y, z, r, c) {
    if (this.n === this.buf.length) this.freeze();
    const b = this.buf,
      o = this.n;
    b[o] = t;
    b[o + 1] = id;
    b[o + 2] = x;
    b[o + 3] = y;
    b[o + 4] = z;
    b[o + 5] = r;
    b[o + 6] = c;
    this.n = o + 7;
  }
  freeze() {
    if (!this.n) return;
    const full = this.n === this.buf.length;
    this.head = { prev: this.head, a: full ? this.buf : this.buf.slice(0, this.n) };
    if (full) this.buf = new Float64Array(7 * 2048);
    this.n = 0;
  }
  mark() {
    this.freeze();
    return this.head;
  }
  reset(m) {
    this.head = m;
    this.n = 0;
  }
}

function encode(A) {
  const tracks = new Map(),
    chunks = [A.log.buf.subarray(0, A.log.n)];
  for (let c = A.log.head; c; c = c.prev) chunks.push(c.a);
  for (const b of A.born.all()) tracks.set(b[0], { b, s: [b[2], b[3], b[4], b[5], b[6], 0], end: 0 });
  for (let ci = chunks.length - 1; ci >= 0; ci--)
    for (let i = 0, L = chunks[ci]; i < L.length / 7; i++) {
      const o = 7 * i,
        T = tracks.get(L[o + 1]);
      if (L[o] === T.s[T.s.length - 6]) continue;
      T.s.push(L[o], L[o + 2], L[o + 3], L[o + 4], L[o + 5] < 0 ? -L[o + 5] - 1 : L[o + 5], L[o + 6]);
      if (L[o + 5] < 0) T.end = T.b[1] === 0 && L[o + 5] === -1 ? 1 : 2;
    }
  for (let i = 0; i < A.n; i++) {
    const o = i * PS,
      T = tracks.get(A.p[o + 10]);
    if (T.s[T.s.length - 6] < A.tick) T.s.push(A.tick, A.p[o], A.p[o + 1], A.p[o + 2], 0, 0);
  }
  for (const P of A.puffs) {
    const T = tracks.get(P.id);
    if (T.s[T.s.length - 6] < A.tick) T.s.push(A.tick, P.x, P.y, P.z, P.r * P.sc, P.c);
  }
  let list = [...tracks.values()].filter((T) => T.s.length > 6);
  const life = A.o.life ?? A.M.life,
    budget = A.o.maxBytes ?? 1e6;
  const keptBy = new Map();
  const keysOf = (T, tol) => {
    const c = keptBy.get(T);
    if (c && c.tol === tol) return c.k;
    const k = thin(T.s, T.b[1] ? tol * 0.4 : tol, T.b[1]);
    keptBy.set(T, { tol, k });
    return k;
  };
  const keep = (X, T0, B0) => {
    let tol = T0,
      kept,
      bytes;
    for (let it = 0; it < 6; it++) {
      kept = X.map((T) => keysOf(T, tol));
      bytes = 0;
      kept.forEach((k, i) => (bytes += X[i].b[1] ? 24 + k.length * 12 : 36 + k.length * 8));
      if (bytes <= B0 || A.o.keyTol || tol >= 0.02) break;
      tol = Math.min(0.02, tol * Math.max(1.3, (bytes / B0) ** 1.5));
    }
    return { tol, bytes };
  };
  let gain = 1,
    { tol, bytes } = keep(list, A.o.keyTol ?? 0.006, budget);
  if (bytes > budget && !A.o.keyTol) {
    for (let it = 0; it < 6 && bytes > budget; it++) {
      const pw = list.filter((T) => !T.b[1]),
        br = list.filter((T) => T.b[1]);
      if (pw.length < 2) break;
      const f = Math.max(0.1, Math.min(0.95, (budget / bytes) * 0.97 - 0.05)),
        m = Math.max(1, Math.floor(pw.length * f));
      const sel = new Set(Array.from({ length: m }, (_, i) => pw[Math.floor(((i + 0.5) * pw.length) / m)]));
      gain *= pw.length / m;
      list = [...sel, ...br];
      ({ tol, bytes } = keep(list, 0.02, budget));
    }
  }
  const order = [...list.filter((T) => T.b[1] === 0), ...list.filter((T) => T.b[1] === 1)];
  const nP = order.findIndex((T) => T.b[1] === 1),
    nPow = nP < 0 ? order.length : nP,
    n = order.length;
  const kept = order.map((T) => keysOf(T, tol));
  let ext = 0,
    nk = 0,
    nbk = 0;
  order.forEach((T, i) => {
    nk += kept[i].length;
    if (i >= nPow) nbk += kept[i].length;
    for (const k of kept[i]) for (let a = 1; a < 4; a++) ext = Math.max(ext, Math.abs(T.s[6 * k + a] - T.s[a]));
  });
  const unit = Math.max(0.0002, ext / 32000);
  const X = {
    version: 1,
    t0: A.world.t0,
    h: A.h,
    stride: AIRBORNE_STRIDE,
    n,
    nPowder: nPow,
    unit,
    tol,
    thinned: gain,
    grow: A.o.grow ?? A.M.grow,
    life,
    breathLife: A.o.breathLife ?? A.B.life,
    kBreath: A.kBreath,
    maxLive: 0,
    bytes: 0,
    span: new Uint32Array(2 * n),
    first: new Uint32Array(n + 1),
    origin: new Float32Array(3 * n),
    par: new Float32Array(2 * nPow),
    rho: new Float32Array(nPow),
    key: new Int16Array(4 * nk),
    bkey: new Uint16Array(2 * nbk),
  };
  let q = 0,
    qb = 0;
  const ev = [];
  order.forEach((T, i) => {
    const s = T.s,
      b = T.b,
      endT = s[s.length - 6];
    X.span[2 * i] = b[2];
    X.span[2 * i + 1] = endT * 4 + T.end;
    X.origin[3 * i] = s[1];
    X.origin[3 * i + 1] = s[2];
    X.origin[3 * i + 2] = s[3];
    if (i < nPow) {
      X.par[2 * i] = (gain * b[7]) / ETA;
      X.par[2 * i + 1] = b[6];
      X.rho[i] = b[8];
    }
    ev.push([b[2], 1], [endT, -1]);
    X.first[i] = q;
    for (const k of kept[i]) {
      const o = 6 * k;
      X.key[4 * q] = s[o] - b[2];
      for (let a = 0; a < 3; a++) X.key[4 * q + 1 + a] = Math.round((s[o + 1 + a] - s[1 + a]) / unit);
      if (i >= nPow) {
        X.bkey[2 * qb] = Math.min(65535, s[o + 4] / 5e-5);
        X.bkey[2 * qb + 1] = Math.min(65535, Math.round(s[o + 5] / 2.5e-7));
        qb++;
      }
      q++;
    }
  });
  X.first[n] = q;
  ev.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  let c = 0;
  for (const e of ev) {
    c += e[1];
    if (c > X.maxLive) X.maxLive = c;
  }
  for (const k in X) if (ArrayBuffer.isView(X[k])) X.bytes += X[k].byteLength;
  X.layout = AIRBORNE_LAYOUT.join(' ');
  return X;
}

function thin(s, tol, breath) {
  const n = s.length / 6,
    out = [0];
  let a = 0;
  const ok = (b) => {
    const A = 6 * a,
      B = 6 * b,
      idt = 1 / (s[B] - s[A]);
    for (let k = a + 1; k < b; k++) {
      const o = 6 * k,
        f = (s[o] - s[A]) * idt;
      const ex = s[A + 1] + (s[B + 1] - s[A + 1]) * f - s[o + 1],
        ey = s[A + 2] + (s[B + 2] - s[A + 2]) * f - s[o + 2],
        ez = s[A + 3] + (s[B + 3] - s[A + 3]) * f - s[o + 3];
      if (ex * ex + ey * ey + ez * ez > tol * tol) return false;
      if (breath) {
        const r = s[A + 4] + (s[B + 4] - s[A + 4]) * f,
          d = s[A + 5] + (s[B + 5] - s[A + 5]) * f;
        if (Math.abs(r - s[o + 4]) > 0.1 * s[o + 4] * Math.max(1, tol / 0.0024) * 0.8) return false;
        if (Math.abs(d - s[o + 5]) > (0.06 * Math.max(s[o + 5], 2e-5) + 2e-6) * Math.max(1, tol / 0.0024)) return false;
      }
    }
    return true;
  };
  while (a < n - 1) {
    let b = a + 1;
    while (b < n - 1 && b - a < 12 && ok(b + 1)) b++;
    out.push(b);
    a = b;
  }
  return out;
}

const INDEX = new WeakMap();
function index(X) {
  let I = INDEX.get(X);
  if (I) return I;
  const W = Math.max(1, Math.round(0.5 / X.h));
  let last = 0;
  for (let i = 0; i < X.n; i++) last = Math.max(last, X.span[2 * i + 1] >>> 2);
  const nb = Math.floor(last / W) + 1,
    start = new Uint32Array(nb + 1);
  const each = (fn) => {
    for (let i = 0; i < X.n; i++) {
      const a = Math.floor(X.span[2 * i] / W),
        b = Math.floor((X.span[2 * i + 1] >>> 2) / W);
      for (let k = a; k <= b; k++) fn(k, i);
    }
  };
  each((k) => start[k + 1]++);
  for (let k = 0; k < nb; k++) start[k + 1] += start[k];
  const fillp = start.slice(0, nb),
    ids = new Uint32Array(start[nb]);
  each((k, i) => (ids[fillp[k]++] = i));
  I = { W, nb, start, ids };
  INDEX.set(X, I);
  return I;
}

export function sampleAirborne(X, t, out, ids) {
  if (!X || !X.n) return 0;
  const I = index(X),
    f = (t - X.t0) / X.h;
  if (f < 0) return 0;
  const bk = Math.floor(f / I.W);
  if (bk >= I.nb) return 0;
  const K = X.key,
    B = X.bkey,
    O = X.origin,
    u = X.unit,
    b0 = X.first[X.nPowder],
    cap = Math.floor(out.length / AIRBORNE_STRIDE);
  let n = 0;
  for (let e = I.start[bk]; e < I.start[bk + 1] && n < cap; e++) {
    const i = I.ids[e],
      t0 = X.span[2 * i],
      sp = X.span[2 * i + 1],
      t1 = sp >>> 2;
    const ek = sp & 3;
    if (f < t0 || f > t1 || (f === t1 && ek !== 0)) continue;
    const rel = f - t0;
    let lo = X.first[i],
      hi = X.first[i + 1] - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if ((K[4 * m] & 0xffff) <= rel) lo = m;
      else hi = m;
    }
    const a = 4 * lo,
      c = 4 * hi,
      ka = K[a] & 0xffff,
      dt = (K[c] & 0xffff) - ka,
      w = (rel - ka) / dt,
      iv = u / (dt * X.h);
    const dx = K[c + 1] - K[a + 1],
      dy = K[c + 2] - K[a + 2],
      dz = K[c + 3] - K[a + 3],
      age = rel * X.h;
    const fade = Math.max(0, Math.min(1, 2 * ((i < X.nPowder ? X.life : X.breathLife) - age)));
    let r,
      den,
      sig,
      kind = 0;
    if (i < X.nPowder) {
      r = X.par[2 * i + 1] + X.grow * age;
      sig = (X.par[2 * i] / (r * r * r)) * fade;
      den = sig * X.rho[i];
    } else {
      kind = 1;
      const p = 2 * (lo - b0);
      r = (B[p] + (B[p + 2] - B[p]) * w) * 5e-5;
      den = (B[p + 1] + (B[p + 3] - B[p + 1]) * w) * 2.5e-7 * fade;
      sig = den * X.kBreath;
    }
    if (ids) ids[n] = i;
    put(
      out,
      n++ * AIRBORNE_STRIDE,
      O[3 * i] + (K[a + 1] + dx * w) * u,
      O[3 * i + 1] + (K[a + 2] + dy * w) * u,
      O[3 * i + 2] + (K[a + 3] + dz * w) * u,
      r,
      kind,
      dx * iv,
      dy * iv,
      dz * iv,
      den,
      sig,
      age,
    );
  }
  return n;
}
