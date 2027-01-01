const G = 9.81,
  TAU = Math.PI * 2,
  RHO_W = 1025,
  STRIDE = 12;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const h2 = (a, b) => Math.sqrt(a * a + b * b),
  h3 = (a, b, c) => Math.sqrt(a * a + b * b + c * c);
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

function rngFrom(seed) {
  let s = (Math.imul((seed | 0) ^ 0x9e3779b9, 0x85ebca6b) + 0x6d2b79f5) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function swimmerParams(spec, rhoW = RHO_W) {
  const L = Math.max(1e-3, spec.length ?? 0.1);
  const r = clamp(spec.radius ?? 0.12 * L, 1e-4, 0.5 * L);
  const rho = spec.density ?? RHO_W;
  const vol = (2 / 3) * Math.PI * r * r * L;
  const aAx = Math.PI * r * r,
    aLat = Math.PI * 0.5 * L * r;
  const fineness = (0.5 * L) / r;
  const sphere = clamp(1 - (fineness - 1) / 1.5, 0, 1);
  const caF = clamp(1.0 / (fineness * fineness), 0.04, 0.5);
  const caA = caF + (0.5 - caF) * sphere;
  const caL = 0.85 + (0.5 - 0.85) * sphere;
  const cdA = spec.cdAxial ?? 0.45 + 0.05 * sphere;
  const cdL = spec.cdLateral ?? 1.2 - 0.7 * sphere;
  const kl = spec.dragLinear ?? 0.15;
  const e = clamp(spec.effort ?? 0.6, 0, 1);
  const size = clamp(Math.log(L / 0.1) / Math.log(8), 0, 1);
  return {
    length: L,
    radius: r,
    density: rho,
    volume: vol,
    mass: rho * vol,
    displaced: rhoW * vol,
    mu: rho / rhoW,
    caAxial: caA,
    caLateral: caL,
    cdAxial: cdA,
    cdLateral: cdL,
    kqAxial: (0.5 * cdA * aAx) / vol,
    kqLateral: (0.5 * cdL * aLat) / vol,
    kl,
    buoyancy: (1 - rho / rhoW) * G,
    effort: e,
    size,
    thrust: spec.thrust ?? 8 - 3 * size,
    maxSpeed: spec.maxSpeed ?? 1.9 * Math.sqrt(L),
    delay: spec.delay ?? 0.12 + 0.12 * size,
    turnRate: spec.turnRate ?? 4.5 - 2.7 * size,
    clearance: Math.max(0, spec.clearance ?? 0.5 * L),
  };
}

function dragStep(b, c, k, h) {
  const ab = b < 0 ? -b : b,
    q = 1 + h * c;
  return (2 * b) / (q + Math.sqrt(q * q + 4 * h * k * ab));
}

function moverRadius(m, fallback) {
  if (typeof m.r === 'number') return m.r;
  if (fallback != null) return fallback;
  return m.bound ?? m.radius ?? 0;
}

export function simulateSwimmers(specs, ctx = {}) {
  specs = specs || [];
  const n = specs.length;
  const t0 = ctx.t0 ?? 0,
    t1 = ctx.t1 ?? t0,
    hz = ctx.hz ?? 30,
    dt = 1 / hz;
  const frames = Math.max(1, Math.ceil((t1 - t0) * hz - 1e-6) + 1);
  const data = new Float32Array(frames * n * STRIDE);
  const rhoW = ctx.waterDensity ?? RHO_W;
  const flowFn = ctx.flow,
    distFn = ctx.disturb,
    allFn = ctx.flowAll;
  const sdf = ctx.sdf || (() => Infinity);
  const tmpN = new Float64Array(3),
    tmpN2 = new Float64Array(3);
  const sdfN =
    ctx.sdfNormal ||
    ((x, y, z, o) => {
      const e = 0.005,
        d = sdf(x, y, z);
      let a = sdf(x + e, y, z) - d,
        b = sdf(x, y + e, z) - d,
        c = sdf(x, y, z + e) - d;
      const l = h3(a, b, c);
      if (l > 1e-12 && Number.isFinite(l)) {
        o[0] = a / l;
        o[1] = b / l;
        o[2] = c / l;
      } else {
        o[0] = 0;
        o[1] = 1;
        o[2] = 0;
      }
      return d;
    });
  const fu = [0, 0, 0],
    fd = [0, 0, 0];
  const water = (x, y, z, t) => {
    fu[0] = fu[1] = fu[2] = 0;
    if (flowFn) flowFn.call(ctx, x, y, z, t, fu);
    if (distFn) {
      fd[0] = fd[1] = fd[2] = 0;
      distFn.call(ctx, x, y, z, t, fd);
      fu[0] += fd[0];
      fu[1] += fd[1];
      fu[2] += fd[2];
    }
  };
  const normal = (x, y, z, o) => {
    const d = sdfN.call(ctx, x, y, z, o);
    if (!(o[0] * o[0] + o[1] * o[1] + o[2] * o[2] > 0.25)) {
      o[0] = 0;
      o[1] = 1;
      o[2] = 0;
    }
    return d;
  };
  const surfaceY = ctx.surfaceY ?? Infinity;
  const moverIndex = new Map(),
    movers = [];
  const addMover = (id, r) => {
    let j = moverIndex.get(id);
    if (j === undefined) {
      j = movers.length;
      moverIndex.set(id, j);
      movers.push({ id, r0: r, on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0 });
    }
    return j;
  };
  const others = (ctx.others || []).map((o) => addMover(o.id, o.r));
  const updateMovers = (t) => {
    for (const m of movers) {
      const s = ctx.moverAt ? ctx.moverAt(m.id, t) : null;
      if (!s) {
        m.on = false;
        continue;
      }
      m.on = true;
      m.x = s.c[0];
      m.y = s.c[1];
      m.z = s.c[2];
      m.vx = s.v ? s.v[0] : 0;
      m.vy = s.v ? s.v[1] : 0;
      m.vz = s.v ? s.v[2] : 0;
      m.r = moverRadius(s, m.r0);
      m.reach = m.r + 1.5 + 3.5 * (h3(m.vx, m.vy, m.vz) + 1.5);
    }
  };
  const warm = Math.max(0, Math.round((ctx.warmup ?? 0) * hz));
  const tStart = t0 - warm * dt;
  if (allFn && n) allFn.call(ctx, tStart);
  updateMovers(tStart);
  const groups = new Map();
  const P = new Float64Array(n * 3),
    V = new Float64Array(n * 3),
    N = new Float64Array(n * 3);
  const fish = specs.map((spec, i) => {
    const prm = swimmerParams(spec, rhoW);
    const L = prm.length;
    const rnd = rngFrom((ctx.seed ?? 1) * 7919 + i * 104729 + (spec.seed ?? 0));
    const passive = !!spec.passive || !(prm.thrust > 0);
    let path = typeof spec.path === 'function' ? spec.path : null;
    const home = spec.home || spec.position || (path ? path(tStart) : null);
    const f = {
      i,
      spec,
      prm,
      L,
      r: prm.radius,
      rnd,
      passive,
      path,
      tx: 0,
      ty: 0,
      tz: 0,
      tvx: 0,
      tvy: 0,
      tvz: 0,
      nx: 0,
      ny: 0,
      nz: 0,
      ux: 0,
      uy: 0,
      uz: 0,
      mx: 0,
      my: 0,
      mz: 0,
      yaw: 0,
      pitch: 0,
      yawRate: 0,
      pitchRate: 0,
      roll: 0,
      fx: 1,
      fy: 0,
      fz: 0,
      phase: rnd() * TAU,
      amp: 0,
      beat: 1,
      burst: spec.burst ?? L < 0.25,
      inBurst: rnd() < 0.3,
      gaitT: rnd() * 0.4,
      gaitBase: 0.25 + rnd() * 0.15,
      jitter: 0.9 + 0.2 * rnd(),
      clear: prm.clearance,
      avoidStatic: spec.avoidStatic ?? true,
      dCache: -1,
      cx: 0,
      cy: 0,
      cz: 0,
      alertS: 0,
      dtx: 0,
      dty: 0,
      dtz: 0,
      detour: 0,
      detourW: 0,
      dw: 0,
      gs: 0,
      replan: 0,
      facing: false,
      moving: false,
      noseDown: false,
      evidence: 0,
      patience: 5.5 + rnd(),
      hi: 0,
      hn: 0,
      surge: 0,
      settled: false,
      evDir: 0,
      tex: 0,
      tez: 0,
      wax: 0,
      way: 0,
      waz: 0,
      escT: 0,
      ex: 0,
      ey: 0,
      ez: 0,
      recover: 0,
      stx: 0,
      sty: 0,
      stz: 0,
      sx: 0,
      sy: 0,
      sz: 0,
      side: rnd() < 0.5 ? -1 : 1,
      sideHold: 0,
      evade: 0,
      avx: 0,
      avy: 0,
      avz: 0,
      sep: spec.separation ?? true,
      wander: spec.wander ?? 0,
      w1: rnd() * TAU,
      w2: rnd() * TAU,
      w3: rnd() * TAU,
      group: -1,
      slotx: 0,
      sloty: 0,
      slotz: 0,
      movers: [],
      stats: { contacts: 0 },
      ev: {
        bx: 0,
        by: 0,
        bz: 0,
        ox: 0,
        oy: 0,
        oz: 0,
        ovx: 0,
        ovy: 0,
        ovz: 0,
        gx: 0,
        gy: 0,
        gz: 0,
        rush: 0,
        split: 0,
        cluster: -1,
        fountain: false,
        threat: false,
        hiding: 0,
        hide: 0,
        wait: 0,
        shifted: false,
        shelter: null,
        fleeDist: 3,
        tcache: -1,
        tcx: 0,
        tcy: 0,
        tcz: 0,
        cyw: 1,
        syw: 0,
        cpt: 1,
        coset: null,
        near: true,
      },
    };
    const set = new Set((spec.avoid || []).map((id) => addMover(id)));
    if (spec.avoidOthers ?? ctx.avoidOthers ?? (!spec.avoid && (spec.shelter != null || spec.fleeDist != null)))
      for (const j of others) set.add(j);
    f.movers = [...set].map((j) => movers[j]);
    if (spec.group != null) {
      let g = groups.get(spec.group);
      if (!g) {
        g = { id: groups.size, members: [], leader: null };
        groups.set(spec.group, g);
      }
      g.members.push(f);
      f.group = g.id;
      f.g = g;
      if (!g.leader && (path || home)) g.leader = f;
    }
    f.home = home ? [home[0], home[1], home[2]] : null;
    return f;
  });
  for (const g of groups.values()) {
    const leader = g.leader;
    let k = 0;
    const ms0 = [];
    for (const f of g.members) {
      const sc = f.spec.school ?? 0.5;
      f.school = sc === true ? 0.5 : clamp(+sc || 0, 0, 1);
      const twin =
        f.home &&
        f !== leader &&
        ms0.some(
          (o) =>
            !!o.path === !!f.path &&
            h3(o.home[0] - f.home[0], o.home[1] - f.home[1], o.home[2] - f.home[2]) < 0.2 * f.L,
        );
      if (f.home) ms0.push({ home: f.home, path: f.path });
      if ((!f.home && leader) || twin) {
        k++;
        const R = 1.3 * f.L * Math.cbrt(k + 1);
        const a = k * 2.39996,
          zz = 1 - 2 * ((k * 0.618034) % 1);
        const s = Math.sqrt(Math.max(0, 1 - zz * zz));
        f.slotx = R * s * Math.cos(a) * 1.3;
        f.sloty = R * zz * 0.6;
        f.slotz = R * s * Math.sin(a);
        const src = twin ? f : leader;
        f.path = src.path;
        f.home = [src.home[0] + f.slotx, src.home[1] + f.sloty, src.home[2] + f.slotz];
      }
    }
  }
  const loopA = !ctx.loop ? -1 : t0 < 0 && t1 > 0 ? Math.round(-t0 * hz) : 0,
    loopN = frames - 1 - loopA;
  const looping = loopA >= 0 && loopN > 8,
    loopT = loopN * dt;
  const per = (w) => (looping ? (TAU * Math.max(1, Math.round((w * loopT) / TAU))) / loopT : w);
  const ww = [per(0.53), per(0.21), per(0.41), per(0.17), per(0.37)];
  const sets = new Map();
  for (const f of fish) {
    const sp = f.spec;
    f.ev.fleeDist = (sp.fleeDist ?? 3) * (0.85 + 0.3 * f.rnd());
    f.hideWait = sp.shelterWait ?? 1.5 + 1.5 * f.rnd();
    f.emergeT = sp.emerge ?? 6;
    f.react = f.rnd() * 0.35;
    f.pad = f.rnd();
    if (!f.movers.length || f.passive) continue;
    if (sp.shelter) f.ev.shelter = [sp.shelter[0], sp.shelter[1], sp.shelter[2]];
    const key = f.movers.map((m) => movers.indexOf(m)).join();
    if (!sets.has(key)) sets.set(key, { ms: f.movers, cl: [] });
    f.ev.coset = sets.get(key);
    const schooled = f.g && f.g.members.length >= 3 && f.school > 0;
    f.ev.fountain = !f.ev.shelter && (sp.fleeDist != null ? sp.fleeDist > 0 : !!schooled);
    f.gap = sp.fleeGap ?? (sp.fleeDist != null ? clamp(0.45 * sp.fleeDist, 0.3, 1.6) : 1.2);
  }
  for (const g of groups.values()) {
    const ms = g.members.filter((f) => f.ev.fountain);
    g.flee = ms;
    g.cl = -1;
    g.mode = 0;
    g.up = 0;
    g.line = 0;
    g.close = 1;
    g.alive = g.members.filter((f) => !f.passive);
    g.sub = Math.max(1, Math.ceil(g.alive.length / 14));
  }
  const clusterize = () => {
    for (const S of sets.values()) {
      const ms = S.ms;
      let used = 0;
      for (const m of ms) m.taken = !m.on;
      for (let a = 0; a < ms.length; a++) {
        const m = ms[a];
        if (m.taken) continue;
        let C = S.cl[used];
        if (!C)
          C = S.cl[used] = {
            id: used,
            mem: [],
            x: 0,
            y: 0,
            z: 0,
            vx: 0,
            vy: 0,
            vz: 0,
            sp: 0,
            dx: 1,
            dz: 0,
            W: 0,
            F: 0,
            H: 0,
            bound: 0,
          };
        used++;
        C.mem.length = 0;
        C.mem.push(m);
        m.taken = true;
        for (let k = 0; k < C.mem.length; k++) {
          const u = C.mem[k];
          for (const o of ms) {
            if (o.taken) continue;
            const lim = 1.6 * (u.r + o.r) + 0.3;
            if (
              h3(u.x - o.x, u.y - o.y, u.z - o.z) < lim &&
              h3(u.vx - o.vx, u.vy - o.vy, u.vz - o.vz) < 0.35 + 0.3 * h2(u.vx, u.vz)
            ) {
              o.taken = true;
              C.mem.push(o);
            }
          }
        }
        let x = 0,
          y = 0,
          z = 0,
          vx = 0,
          vy = 0,
          vz = 0;
        const c = C.mem.length;
        for (const o of C.mem) {
          x += o.x;
          y += o.y;
          z += o.z;
          vx += o.vx;
          vy += o.vy;
          vz += o.vz;
        }
        C.x = x / c;
        C.y = y / c;
        C.z = z / c;
        C.vx = vx / c;
        C.vy = vy / c;
        C.vz = vz / c;
        C.sp = h2(C.vx, C.vz);
        if (C.sp > 0.05) {
          C.dx = C.vx / C.sp;
          C.dz = C.vz / C.sp;
        }
        let W = 0,
          F = 0,
          H = 0,
          B = 0;
        for (const o of C.mem) {
          const rx = o.x - C.x,
            ry = o.y - C.y,
            rz = o.z - C.z;
          W = Math.max(W, Math.abs(rz * C.dx - rx * C.dz) + o.r);
          F = Math.max(F, Math.abs(rx * C.dx + rz * C.dz) + o.r);
          H = Math.max(H, Math.abs(ry) + o.r);
          B = Math.max(B, h3(rx, ry, rz) + o.r);
        }
        C.W = W;
        C.F = F;
        C.H = H;
        C.bound = B;
      }
      S.cl.length = used;
    }
  };
  const gapTo = (S, x, y, z) => {
    let best = Infinity;
    for (const C of S.cl) {
      if (C.sp < 0.15) continue;
      if (Math.abs(x - C.x) > C.bound + 12 || Math.abs(z - C.z) > C.bound + 12) continue;
      for (const m of C.mem) {
        const d = h3(x - m.x, y - m.y, z - m.z) - m.r;
        if (d < best) best = d;
      }
    }
    return best;
  };
  const planSplit = (g, S) => {
    const ms = g.flee;
    if (!ms.length) return;
    let cx = 0,
      cy = 0,
      cz = 0,
      vx = 0,
      vz = 0;
    for (const f of ms) {
      cx += f.ev.bx;
      cy += f.ev.by;
      cz += f.ev.bz;
      vx += f.tvx;
      vz += f.tvz;
    }
    const c = ms.length;
    cx /= c;
    cy /= c;
    cz /= c;
    vx /= c;
    vz /= c;
    let ext = 0;
    for (const f of ms) ext = Math.max(ext, h2(f.ev.bx - cx, f.ev.bz - cz));
    ext = Math.min(ext, 4);
    const f0 = ms[0],
      G = f0.gap,
      vesc = 1.8;
    let pick = null,
      bestA = Infinity;
    for (const C of S.cl) {
      if (C.sp < 0.15) continue;
      const rx = cx - C.x,
        ry = cy - C.y,
        rz = cz - C.z;
      const a = rx * C.dx + rz * C.dz,
        l = rz * C.dx - rx * C.dz;
      const close = Math.max(0.3, C.sp - (vx * C.dx + vz * C.dz));
      const held = g.cl === C.id;
      const reach = (C.W + G) / vesc;
      const lead = f0.spec.fleeDist ?? 3;
      const startA = Math.max(lead, reach * close + 1) + C.F + (held ? 1.5 : 0);
      if (a - ext > startA || a + ext < -C.F - 1.0) continue;
      if (Math.abs(l) - ext > C.W + G + 1.0 || Math.abs(ry) > C.H + 1.0 + (held ? 0.5 : 0)) continue;
      if (Math.abs(a) < bestA) {
        bestA = Math.abs(a);
        pick = C;
        g.close = close;
      }
    }
    if (!pick) {
      if (g.cl < 0) return;
      g.cl = -1;
      for (const f of ms) {
        f.ev.gx = f.ev.gy = f.ev.gz = 0;
        f.ev.split = 0;
        f.ev.cluster = -1;
      }
      return;
    }
    const C = pick,
      rx = cx - C.x,
      rz = cz - C.z,
      gl = rz * C.dx - rx * C.dz;
    const open = C.W + G + 0.15;
    const fresh = g.cl !== C.id;
    if (fresh) {
      g.cl = C.id;
      g.mode = c > 1 && Math.abs(gl) < Math.max(0.8 * C.W, 0.9 * ext) && f0.spec.split !== false ? 0 : gl >= 0 ? 1 : -1;
      if (c === 1) g.mode = Math.abs(gl) < 0.05 ? f0.side : Math.sign(gl);
      if (f0.avoidStatic) {
        const blocked = (sd) => {
          const q = sd * open - gl;
          return sdf(cx - C.dz * q, cy, cz + C.dx * q) < 0.2;
        };
        const bl = blocked(1),
          br = blocked(-1);
        if (bl !== br) g.mode = bl ? -1 : 1;
        g.up = bl && br ? (sdf(cx, cy + C.H + 1, cz) > 0.3 ? 1 : -1) : 0;
      } else g.up = 0;
      g.line = 0.6 * gl;
    }
    for (const f of ms) {
      const fx = f.ev.bx - C.x,
        fy = f.ev.by - C.y,
        fz = f.ev.bz - C.z;
      const a = fx * C.dx + fz * C.dz,
        l = fz * C.dx - fx * C.dz;
      if (fresh || f.ev.cluster !== C.id) {
        f.ev.cluster = C.id;
        f.ev.split = g.mode || (l - g.line > 0.03 ? 1 : l - g.line < -0.03 ? -1 : f.side);
      }
      const sd = f.ev.split,
        edge = C.W + f.gap + 0.15;
      const vert = 1 - smooth((Math.abs(fy) - C.H - 0.5) / 0.9);
      const inner = c > 1 ? (g.mode ? sd * gl - ext : sd * g.line) : sd * l;
      const rank = clamp((sd * l - inner) / Math.max(0.4, g.mode ? 2 * ext : ext), 0, 1.5);
      const band = edge + 0.25 * f.pad + rank * Math.min(1.0, 0.3 + 0.7 * ext);
      const far = Math.max(sd * l, band) + 0.35 * f.gap * (1 - smooth((sd * l - edge) / 1.5)) * (sd * l > band ? 1 : 0);
      const dl = sd * Math.max(0, far - sd * l);
      const tNeed = (1.4 * Math.abs(dl)) / vesc + 0.8 - f.react;
      const tc = (a - C.F) / g.close;
      let w = 1 - smooth((tc - 0.7 - 0.3 * f.pad) / Math.max(0.8, tNeed, f.ev.fleeDist / g.close - 0.6));
      if (tc < -((2 * C.F + 0.6) / g.close)) w = 0;
      w *= vert;
      const fwd = 0.7 * Math.sin(Math.PI * w) * Math.min(1, Math.abs(dl)) * (1 + 0.4 * f.pad);
      let side = dl * w,
        up = 0.25 * w * (1 - rank) * (0.5 + f.pad) * Math.min(1, Math.abs(dl));
      if (g.up) {
        side = 0;
        up = g.up * w * Math.max(0, C.H + f.gap + 0.3 * f.pad - g.up * fy);
      }
      f.ev.gx = -C.dz * side + C.dx * fwd;
      f.ev.gy = up;
      f.ev.gz = C.dx * side + C.dz * fwd;
    }
  };
  const targetAt = (f, t) => {
    let x, y, z;
    if (f.path) {
      const p = f.path(t);
      x = p[0] + f.slotx;
      y = p[1] + f.sloty;
      z = p[2] + f.slotz;
    } else {
      x = f.home[0];
      y = f.home[1];
      z = f.home[2];
    }
    if (f.wander > 0) {
      const s = f.wander;
      x += s * Math.sin(ww[0] * t + f.w1) * Math.cos(ww[1] * t + f.w2);
      z += s * Math.sin(ww[2] * t + f.w2 + 1) * Math.cos(ww[3] * t + f.w3);
      y += 0.3 * s * Math.sin(ww[4] * t + f.w3);
    }
    f.nx = x;
    f.ny = y;
    f.nz = z;
  };
  const pt3 = new Float64Array(3);
  const escape = (o, margin, x0, y0, z0) => {
    let d = 0;
    for (let it = 0; it < 12; it++) {
      d = normal(o[0], o[1], o[2], tmpN);
      if (d >= margin - 1e-5) return true;
      const push = (margin - d) * (it < 3 ? 1 : 1.4) + (it < 3 ? 0 : 0.001);
      o[0] += tmpN[0] * push;
      o[1] += tmpN[1] * push;
      o[2] += tmpN[2] * push;
    }
    for (let k = 0, up = 0; k < 40; k++) {
      const e = sdf(x0, y0 + up, z0);
      if (e >= margin) {
        o[0] = x0;
        o[1] = y0 + up;
        o[2] = z0;
        return true;
      }
      up += Math.max(margin - e, 0.5 * margin, 0.01);
    }
    return false;
  };
  const freePoint = (f, margin) => {
    pt3[0] = f.nx;
    pt3[1] = f.ny;
    pt3[2] = f.nz;
    escape(pt3, margin + 1e-4, f.nx, f.ny, f.nz);
    f.nx = pt3[0];
    f.ny = pt3[1];
    f.nz = pt3[2];
    if (f.ny > surfaceY - margin) f.ny = surfaceY - margin;
  };
  const hardR = (f) => f.r * 1.05 + 0.002;
  for (const f of fish) {
    const prm = f.prm,
      j = f.i * 3;
    if (!f.home) f.home = [0, 0, 0];
    targetAt(f, tStart);
    const margin = f.passive || !f.avoidStatic ? hardR(f) : f.r + f.clear;
    if (sdf(f.nx, f.ny, f.nz) < margin || f.ny > surfaceY - margin) freePoint(f, margin);
    f.tx = f.ev.bx = f.nx;
    f.ty = f.ev.by = f.ny;
    f.tz = f.ev.bz = f.nz;
    f.clear0 = f.clear;
    if (f.ev.shelter) {
      f.nx = f.ev.shelter[0];
      f.ny = f.ev.shelter[1];
      f.nz = f.ev.shelter[2];
      if (sdf(f.nx, f.ny, f.nz) < 1.5 * f.r + 0.01) freePoint(f, 1.5 * f.r + 0.01);
      f.ev.shelter = [f.nx, f.ny, f.nz];
    }
    targetAt(f, tStart);
    f.px = f.nx;
    f.py = f.ny;
    f.pz = f.nz;
    targetAt(f, tStart + dt);
    f.tvx = (f.nx - f.px) / dt;
    f.tvy = (f.ny - f.py) / dt;
    f.tvz = (f.nz - f.pz) / dt;
    P[j] = f.tx;
    P[j + 1] = f.ty;
    P[j + 2] = f.tz;
    water(f.tx, f.ty, f.tz, tStart);
    f.ux = f.mx = fu[0];
    f.uy = f.my = fu[1];
    f.uz = f.mz = fu[2];
    const iv = f.spec.velocity;
    if (iv) {
      V[j] = iv[0];
      V[j + 1] = iv[1];
      V[j + 2] = iv[2];
    } else if (f.path) {
      V[j] = f.tvx;
      V[j + 1] = f.tvy;
      V[j + 2] = f.tvz;
    }
    let hx = 0,
      hy = 0,
      hzv = 0;
    const h = f.spec.heading;
    if (typeof h === 'number') {
      hx = Math.cos(h);
      hzv = Math.sin(h);
    } else if (h) {
      hx = h[0];
      hy = h[1];
      hzv = h[2];
    } else {
      hx = V[j] - fu[0];
      hy = V[j + 1] - fu[1];
      hzv = V[j + 2] - fu[2];
      if (h2(hx, hzv) < 0.03) {
        const a = f.rnd() * TAU;
        hx = Math.cos(a);
        hy = 0;
        hzv = Math.sin(a);
      }
    }
    f.yaw = Math.atan2(hzv, hx);
    f.low = !!(f.spec.forage ?? (f.spec.clearance != null && f.clear < 0.3 * prm.length));
    f.forage = f.spec.forage === true && !f.path;
    f.maxPitch = f.spec.maxPitch ?? (f.path || f.forage ? 1.3 : 0.6);
    f.pitch = f.passive ? Math.atan2(hy, h2(hx, hzv)) : clamp(Math.atan2(hy, h2(hx, hzv)), -f.maxPitch, f.maxPitch);
    f.anchor = f.yaw;
    f.cnx = f.qmx = fu[0];
    f.cnz = f.qmz = fu[2];
    f.hist = new Float32Array(128);
    f.need = ((f.spec.faceFlow ?? 0.4) / 0.4) * Math.max(0.04, 0.12 * Math.sqrt(prm.length));
    setForward(f);
    const e = prm.effort,
      sz = prm.size;
    const ef = (e / 0.6) * f.jitter;
    if (f.path) {
      f.kp = 2.2 * (0.5 + 0.5 * ef);
      f.give = clamp(0.35 * (1.3 - 0.5 * ef) * (1 - 0.5 * sz), 0, 1);
      f.kv = 5 - 1.5 * sz;
      f.vmax = prm.maxSpeed;
    } else {
      f.kp = (0.65 + 1.0 * sz) * ef;
      f.give = clamp((0.85 - 0.5 * sz) * (1.2 - 0.2 * ef), 0, 1);
      f.kv = 4;
      f.vmax = prm.maxSpeed * (0.6 + 0.4 * Math.min(1.5, ef));
    }
    if (f.spec.give != null) f.give = f.spec.give;
    if (f.spec.stiffness != null) f.kp = f.spec.stiffness;
    if (e === 0) {
      f.kp = 0;
      f.give = 1;
    }
    f.bank = f.spec.bank ?? 0.25 + 0.1 * sz;
    f.D = Math.max(0, Math.round(prm.delay * hz));
    f.buf = new Float64Array((f.D + 1) * 4);
    f.bi = 0;
    for (let k = 0; k <= f.D; k++) {
      f.buf[k * 4] = V[j] - fu[0];
      f.buf[k * 4 + 1] = V[j + 1] - fu[1];
      f.buf[k * 4 + 2] = V[j + 2] - fu[2];
    }
    f.hsx = V[j] - fu[0];
    f.hsy = V[j + 1] - fu[1];
    f.hsz = V[j + 2] - fu[2];
    f.ix = 0;
    f.iy = 0;
    f.iz = 0;
    if (!f.passive) {
      f.amp = 0.15;
    }
  }
  updateMovers(tStart);
  const groupList = [...groups.values()];
  const splitters = groupList.filter((g) => g.flee.length).map((g) => [g, g.flee[0].ev.coset]);
  for (const f of fish)
    if (f.ev.fountain && !(f.g && f.g.flee.includes(f))) splitters.push([{ flee: [f], cl: -1 }, f.ev.coset]);
  const hiders = fish.filter((f) => f.ev.shelter),
    watchers = fish.filter((f) => f.ev.coset);
  const planEvery = Math.max(1, Math.round(hz / 7.5));
  const plan = () => {
    clusterize();
    for (const [g, S] of splitters) planSplit(g, S);
    for (const f of watchers) {
      const j = f.i * 3;
      let near = false;
      for (const m of f.movers)
        if (m.on && h3(P[j] - m.x, P[j + 1] - m.y, P[j + 2] - m.z) < m.reach + 1) {
          near = true;
          break;
        }
      f.ev.near = near;
    }
    for (const f of hiders) {
      const j = f.i * 3;
      const d = Math.min(
        gapTo(f.ev.coset, P[j], P[j + 1], P[j + 2]),
        f.ev.hiding ? gapTo(f.ev.coset, f.ev.bx, f.ev.by, f.ev.bz) : Infinity,
      );
      f.ev.threat = d < f.ev.fleeDist * (f.ev.hiding === 1 ? 0.7 : 1);
    }
    for (const f of hiders) {
      let scared = f.ev.threat;
      if (!scared && f.g && f.g.members.length > 1) {
        let k = 0,
          all = 0;
        for (const o of f.g.members)
          if (o.ev.shelter) {
            all++;
            if (o.ev.threat) k++;
          }
        scared = k >= 0.4 * all;
      }
      if (scared) {
        f.ev.hiding = 1;
        f.ev.wait = f.hideWait;
      }
    }
  };
  const order = fish.filter((f) => !f.passive);
  let Lmax = 0;
  for (const f of order) Lmax = Math.max(Lmax, f.L);
  const neighbours = () => {
    N.fill(0);
    for (let k = 1; k < order.length; k++) {
      const f = order[k],
        xk = P[f.i * 3];
      let m = k - 1;
      while (m >= 0 && P[order[m].i * 3] > xk) {
        order[m + 1] = order[m];
        m--;
      }
      order[m + 1] = f;
    }
    for (let a = 0; a < order.length; a++) {
      const fa = order[a],
        ja = fa.i * 3,
        lim = 0.6 * (fa.L + Lmax);
      for (let b = a + 1; b < order.length; b++) {
        const fb = order[b],
          jb = fb.i * 3,
          R = 0.6 * (fa.L + fb.L);
        let dx = P[ja] - P[jb];
        if (dx < -lim) break;
        let dy = P[ja + 1] - P[jb + 1],
          dz = P[ja + 2] - P[jb + 2];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= R * R || (!fa.sep && !fb.sep)) continue;
        let d = Math.sqrt(d2);
        if (d < 1e-6) {
          dx = fa.fz;
          dy = 0.2;
          dz = -fa.fx;
          d = h3(dx, dy, dz);
          dx *= 1e-4 / d;
          dy *= 1e-4 / d;
          dz *= 1e-4 / d;
          d = 1e-4;
        }
        const w = ((1 - d / R) * 1.5 * R) / d;
        const sa = fa.sep ? (2 * fb.L) / (fa.L + fb.L) : 0,
          sb = fb.sep ? (2 * fa.L) / (fa.L + fb.L) : 0;
        N[ja] += dx * w * sa;
        N[ja + 1] += dy * w * sa * 0.6;
        N[ja + 2] += dz * w * sa;
        N[jb] -= dx * w * sb;
        N[jb + 1] -= dy * w * sb * 0.6;
        N[jb + 2] -= dz * w * sb;
      }
    }
    for (const g of groupList) {
      const ms = g.alive;
      for (let k = 0; k < ms.length; k++) {
        const fa = ms[k];
        if (!(fa.school > 0) || fa.ev.hiding) continue;
        const ja = fa.i * 3,
          R = 10 * fa.L;
        let cx = 0,
          cy = 0,
          cz = 0,
          ax = 0,
          ay = 0,
          az = 0,
          c = 0;
        for (let q = k % g.sub; q < ms.length; q += g.sub) {
          const fb = ms[q];
          if (fb === fa || fb.ev.split !== fa.ev.split) continue;
          const jb = fb.i * 3,
            dx = P[jb] - P[ja];
          if (dx > R || dx < -R) continue;
          const dy = P[jb + 1] - P[ja + 1],
            dz = P[jb + 2] - P[ja + 2];
          if (dx * dx + dy * dy + dz * dz > R * R) continue;
          cx += dx;
          cy += dy;
          cz += dz;
          ax += V[jb] - V[ja];
          ay += V[jb + 1] - V[ja + 1];
          az += V[jb + 2] - V[ja + 2];
          c++;
        }
        if (!c) continue;
        cx /= c;
        cy /= c;
        cz /= c;
        const d = h3(cx, cy, cz),
          slack = 1.5 * fa.L;
        const kc = d > slack ? (0.6 * fa.school * (d - slack)) / d : 0,
          ka = (0.5 * fa.school) / c;
        N[ja] += cx * kc + ax * ka;
        N[ja + 1] += (cy * kc + ay * ka) * 0.6;
        N[ja + 2] += cz * kc + az * ka;
      }
    }
  };
  function setForward(f) {
    const cp = (f.ev.cpt = Math.cos(f.pitch));
    f.ev.cyw = Math.cos(f.yaw);
    f.ev.syw = Math.sin(f.yaw);
    f.fx = cp * f.ev.cyw;
    f.fy = Math.sin(f.pitch);
    f.fz = cp * f.ev.syw;
  }
  const write = (f, frame) => {
    const j = f.i * 3,
      o = (frame * n + f.i) * STRIDE;
    data[o] = P[j];
    data[o + 1] = P[j + 1];
    data[o + 2] = P[j + 2];
    data[o + 3] = f.fx;
    data[o + 4] = f.fy;
    data[o + 5] = f.fz;
    const cy = f.ev.cyw,
      sy = f.ev.syw,
      cp = f.ev.cpt,
      sp = f.fy;
    const cr = Math.cos(f.roll),
      sr = Math.sin(f.roll);
    data[o + 6] = -sp * cy * cr - sy * sr;
    data[o + 7] = cp * cr;
    data[o + 8] = -sp * sy * cr + cy * sr;
    data[o + 9] = f.phase;
    data[o + 10] = f.amp;
    data[o + 11] = h3(V[j] - f.ux, V[j + 1] - f.uy, V[j + 2] - f.uz);
  };
  const meanK = 1 - Math.exp(-dt / 8),
    farK = 1 - Math.exp(-dt / 2.5),
    quickK = 1 - Math.exp(-dt / 0.7);
  const HN = 64,
    histEvery = Math.max(1, Math.round(hz / 4)),
    histDt = histEvery * dt;
  const estimateMean = (f) => {
    const H = f.hist;
    f.hi = (f.hi + 1) % HN;
    if (f.hn < HN) f.hn++;
    H[f.hi * 2] = f.qmx;
    H[f.hi * 2 + 1] = f.qmz;
    let sx = 0,
      sz = 0,
      x0 = Infinity,
      x1 = -Infinity,
      z0 = Infinity,
      z1 = -Infinity;
    for (let k = 0; k < f.hn; k++) {
      const q = ((f.hi - k + HN) % HN) * 2,
        a = H[q],
        b = H[q + 1];
      sx += a;
      sz += b;
      if (a < x0) x0 = a;
      if (a > x1) x1 = a;
      if (b < z0) z0 = b;
      if (b > z1) z1 = b;
    }
    const mx = sx / f.hn,
      mz = sz / f.hn;
    const alongX = x1 - x0 >= z1 - z0,
      c = alongX ? 0.5 * (x0 + x1) : 0.5 * (z0 + z1),
      half = 0.5 * (alongX ? x1 - x0 : z1 - z0);
    let side = 0,
      crossings = 0;
    for (let k = 0; k < f.hn; k++) {
      const a = H[((f.hi - k + HN) % HN) * 2 + (alongX ? 0 : 1)] - c,
        sd = a > 0.4 * half ? 1 : a < -0.4 * half ? -1 : 0;
      if (!sd) continue;
      if (side && sd !== side) crossings++;
      side = sd;
    }
    f.surge = half > f.need && crossings >= 2 ? half : 0;
    f.cnx = f.surge ? 0.5 * (mx + 0.5 * (x0 + x1)) : mx;
    f.cnz = f.surge ? 0.5 * (mz + 0.5 * (z0 + z1)) : mz;
    f.settled = f.surge > 0 && ((crossings >= 3 && f.hn * histDt > 8) || f.hn * histDt > 10);
  };
  const out3 = new Float64Array(3);
  const deflect = (f, nx, ny, nz, w, speed) => {
    const vx = out3[0],
      vy = out3[1],
      vz = out3[2];
    const vn = vx * nx + vy * ny + vz * nz;
    const sp = Math.max(speed, h3(vx, vy, vz));
    if (vn >= 0.2 * sp && f.sideHold <= 0) return 0;
    const inward = Math.max(0, -vn);
    let tx = vx - vn * nx,
      ty = vy - vn * ny,
      tz = vz - vn * nz;
    let tl = h3(tx, ty, tz);
    let rx = f.sx,
      ry = f.sy,
      rz = f.sz;
    if (f.sideHold > 0) {
      const rn = rx * nx + ry * ny + rz * nz;
      rx -= rn * nx;
      ry -= rn * ny;
      rz -= rn * nz;
    } else {
      rx = ry = rz = 0;
    }
    const rl = h3(rx, ry, rz);
    const headOn = tl < 0.35 * sp;
    if (headOn || (rl > 0.3 && tx * rx + ty * ry + tz * rz < 0)) {
      if (rl > 0.3) {
        tx = rx / rl;
        ty = ry / rl;
        tz = rz / rl;
      } else {
        tx = -nz * f.side;
        ty = 0;
        tz = nx * f.side;
        tl = h2(tx, tz);
        if (tl < 0.3) {
          tx = -f.fz * f.side + 1e-3;
          tz = f.fx * f.side;
          const q = tx * nx + tz * nz;
          tx -= q * nx;
          ty = -q * ny;
          tz -= q * nz;
          tl = h3(tx, ty, tz) || 1;
        }
        tx /= tl;
        ty /= tl;
        tz /= tl;
      }
    } else {
      tx /= tl;
      ty /= tl;
      tz /= tl;
    }
    if (inward > 0 || (headOn && vn < 0.2 * sp)) {
      f.sx = tx;
      f.sy = ty;
      f.sz = tz;
      f.sideHold = 0.8;
      const add = inward * w * 1.2 + (headOn ? 0.3 * sp * w : 0);
      const cur = vx * tx + vy * ty + vz * tz;
      const bump = Math.max(0, Math.min(add, sp - cur));
      out3[0] = vx + inward * w * nx + bump * tx;
      out3[1] = vy + inward * w * ny + bump * ty;
      out3[2] = vz + inward * w * nz + bump * tz;
    }
    return inward;
  };
  const probe = (x, y, z, dx, dy, dz, len, rad) => {
    let s = 0;
    for (let k = 0; k < 10; k++) {
      const d = sdf(x + dx * s, y + dy * s, z + dz * s) - rad;
      if (d < 0.02 * rad + 0.003) {
        if (s > 0) return s;
        normal(x, y, z, tmpN);
        return dx * tmpN[0] + dy * tmpN[1] + dz * tmpN[2] < -0.05 ? 0 : -1;
      }
      s += Math.max(d, 0.25 * rad);
      if (s > len) return -1;
    }
    return -1;
  };
  const FAN = [0.35, 0.7, 1.1, 1.5, 1.9, 2.3];
  const chooseDetour = (f, x, y, z, dx, dy, dz, nx, ny, nz, len, rad) => {
    const held = f.detour > 0;
    const yaw0 = Math.atan2(dz, dx);
    const test = (ax, ay, az) => {
      if (y + ay * len > surfaceY - f.r) return -1;
      const hh = probe(x, y, z, ax, ay, az, len, rad);
      return hh < 0 ? len : hh;
    };
    let bx = -dx,
      by = -dy,
      bz = -dz;
    if (!(held && --f.replan > 0 && probe(x, y, z, f.dtx, f.dty, f.dtz, 0.7 * len, rad) < 0)) {
      f.replan = 3;
      let best = -Infinity;
      const consider = (ax, ay, az, cost) => {
        if (held) cost += 1.2 * (1 - (ax * f.dtx + ay * f.dty + az * f.dtz));
        const free = test(ax, ay, az);
        if (free < 0) return;
        const sc = -cost - (free < len ? 3 + 6 * (1 - free / len) : 0);
        if (sc > best) {
          best = sc;
          bx = ax;
          by = ay;
          bz = az;
        }
      };
      if (held) consider(f.dtx, f.dty, f.dtz, Math.acos(clamp(dx * f.dtx + dy * f.dty + dz * f.dtz, -1, 1)));
      const dn = dx * nx + dy * ny + dz * nz;
      let tx = dx - dn * nx,
        ty = dy - dn * ny,
        tz = dz - dn * nz;
      const tl = h3(tx, ty, tz);
      if (tl > 0.2) {
        tx = tx / tl + 0.15 * nx;
        ty = ty / tl + 0.15 * ny;
        tz = tz / tl + 0.15 * nz;
        const l = h3(tx, ty, tz);
        tx /= l;
        ty /= l;
        tz /= l;
        consider(tx, ty, tz, Math.acos(clamp(dx * tx + dy * ty + dz * tz, -1, 1)) - 0.1 + (ty < -0.2 ? 0.5 : 0));
      }
      const py = h2(dx, dz) > 0.2 ? clamp(dy, -0.3, 0.3) : 0,
        ch = Math.sqrt(1 - py * py);
      for (const a of FAN) {
        if (best > -a + 0.2) break;
        for (let sg = 0; sg < 2; sg++) {
          const sgn = sg ? -f.side : f.side,
            an = yaw0 + sgn * a;
          consider(ch * Math.cos(an), py, ch * Math.sin(an), a + 0.05 * sg);
        }
        if (a <= 1.5) consider(Math.cos(a) * Math.cos(yaw0), Math.sin(a), Math.cos(a) * Math.sin(yaw0), a + 0.45);
      }
      f.dtx = bx;
      f.dty = by;
      f.dtz = bz;
    }
    if (!held) {
      f.stx = dx;
      f.sty = dy;
      f.stz = dz;
    }
    bx = f.dtx;
    by = f.dty;
    bz = f.dtz;
    const kx = f.stx + (bx - f.stx) * 0.7,
      ky = f.sty + (by - f.sty) * 0.7,
      kz = f.stz + (bz - f.stz) * 0.7,
      kl = h3(kx, ky, kz);
    if (kl > 0.1) {
      f.stx = kx / kl;
      f.sty = ky / kl;
      f.stz = kz / kl;
    } else {
      f.stx = bx;
      f.sty = by;
      f.stz = bz;
    }
  };
  const nbEvery = Math.max(1, Math.round(hz / 10));
  const avoidEvery = Math.max(1, Math.round(hz / 15));
  const maxBeat = Math.min(8, 0.25 * hz);
  const offK = 1 - Math.exp(-dt / 0.2);
  const sub = 2,
    h = dt / sub;
  for (let step = 0; step < frames + warm; step++) {
    const t = t0 + (step - warm) * dt;
    if (step > 0 && n) {
      if (allFn) allFn.call(ctx, t);
      updateMovers(t);
    }
    if (step % nbEvery === 0 && n > 1) neighbours();
    if (step % planEvery === 0 && sets.size) plan();
    for (let i = 0; i < n; i++) {
      const f = fish[i],
        prm = f.prm,
        L = f.L,
        j = i * 3;
      let x = P[j],
        y = P[j + 1],
        z = P[j + 2],
        vx = V[j],
        vy = V[j + 1],
        vz = V[j + 2];
      const hard = hardR(f);
      if (step > 0) {
        water(x, y, z, t);
        const ux = fu[0],
          uy = fu[1],
          uz = fu[2];
        const lim = 15 * dt;
        const dux = clamp(ux - f.ux, -lim, lim),
          duy = clamp(uy - f.uy, -lim, lim),
          duz = clamp(uz - f.uz, -lim, lim);
        const ox = f.ux,
          oy = f.uy,
          oz = f.uz;
        f.ux = ux;
        f.uy = uy;
        f.uz = uz;
        let aAx = 0,
          aLx = 0,
          aLy = 0,
          aLz = 0;
        if (!f.passive) {
          if (f.path || f.wander > 0) {
            targetAt(f, t);
            let tvx = (f.nx - f.px) / dt,
              tvy = (f.ny - f.py) / dt,
              tvz = (f.nz - f.pz) / dt;
            f.px = f.nx;
            f.py = f.ny;
            f.pz = f.nz;
            if (h3(tvx, tvy, tvz) > Math.max(4, 8 * prm.maxSpeed)) tvx = tvy = tvz = 0;
            f.tvx += (tvx - f.tvx) * 0.5;
            f.tvy += (tvy - f.tvy) * 0.5;
            f.tvz += (tvz - f.tvz) * 0.5;
            const mg = f.r + f.clear0;
            if (
              f.avoidStatic &&
              f.ev.tcache - Math.abs(f.nx - f.ev.tcx) - Math.abs(f.ny - f.ev.tcy) - Math.abs(f.nz - f.ev.tcz) < mg
            ) {
              f.ev.tcache = sdf(f.nx, f.ny, f.nz);
              f.ev.tcx = f.nx;
              f.ev.tcy = f.ny;
              f.ev.tcz = f.nz;
              if (f.ev.tcache < mg) freePoint(f, mg);
            }
            f.tx = f.ev.bx = f.nx;
            f.ty = f.ev.by = f.ny;
            f.tz = f.ev.bz = f.nz;
          }
          f.ev.rush = 0;
          if (f.ev.fountain && (f.ev.cluster >= 0 || f.ev.shifted)) {
            const opening =
              f.ev.gx * f.ev.gx + f.ev.gy * f.ev.gy + f.ev.gz * f.ev.gz >
              f.ev.ox * f.ev.ox + f.ev.oy * f.ev.oy + f.ev.oz * f.ev.oz;
            const k = opening ? 4 : 0.7,
              cap = opening ? Math.max(2, 2 * prm.maxSpeed) : Math.max(0.6, 0.8 * prm.maxSpeed);
            let wx0 = (f.ev.gx - f.ev.ox) * k,
              wy0 = (f.ev.gy - f.ev.oy) * k,
              wz0 = (f.ev.gz - f.ev.oz) * k;
            const wl0 = Math.sqrt(wx0 * wx0 + wy0 * wy0 + wz0 * wz0);
            if (wl0 > cap) {
              wx0 *= cap / wl0;
              wy0 *= cap / wl0;
              wz0 *= cap / wl0;
            }
            f.ev.ovx += (wx0 - f.ev.ovx) * offK;
            f.ev.ovy += (wy0 - f.ev.ovy) * offK;
            f.ev.ovz += (wz0 - f.ev.ovz) * offK;
            f.ev.ox += f.ev.ovx * dt;
            f.ev.oy += f.ev.ovy * dt;
            f.ev.oz += f.ev.ovz * dt;
            f.ev.shifted = f.ev.cluster >= 0 || wl0 > 2e-3;
            if (!f.ev.shifted) f.ev.ox = f.ev.oy = f.ev.oz = f.ev.ovx = f.ev.ovy = f.ev.ovz = 0;
            if (
              f.avoidStatic &&
              f.ev.shifted &&
              (step + i) % 6 === 0 &&
              sdf(f.ev.bx + f.ev.ox, f.ev.by + f.ev.oy, f.ev.bz + f.ev.oz) < f.r + f.clear
            ) {
              f.nx = f.ev.bx + f.ev.ox;
              f.ny = f.ev.by + f.ev.oy;
              f.nz = f.ev.bz + f.ev.oz;
              freePoint(f, f.r + f.clear);
              f.ev.ox = f.nx - f.ev.bx;
              f.ev.oy = f.ny - f.ev.by;
              f.ev.oz = f.nz - f.ev.bz;
            }
            f.tx = f.ev.bx + f.ev.ox;
            f.ty = f.ev.by + f.ev.oy;
            f.tz = f.ev.bz + f.ev.oz;
            f.ev.rush = opening ? clamp(wl0 / 0.4, 0, 1) : 0;
          } else if (f.ev.shelter && f.ev.hiding) {
            const sx = f.ev.shelter[0] - f.ev.bx,
              sy = f.ev.shelter[1] - f.ev.by,
              sz = f.ev.shelter[2] - f.ev.bz,
              sl = Math.max(0.2, h3(sx, sy, sz));
            if (f.ev.hiding === 1) {
              f.ev.hide = Math.min(1, f.ev.hide + (clamp(10 * L, 1.2, 3) * dt) / sl);
              if ((f.ev.wait -= dt) <= 0) f.ev.hiding = 2;
            } else if ((f.ev.hide -= dt / f.emergeT) <= 0) {
              f.ev.hide = 0;
              f.ev.hiding = 0;
            }
            const w = f.ev.hiding === 1 ? f.ev.hide : smooth(f.ev.hide);
            f.ev.ovx = (sx * w - f.ev.ox) / dt;
            f.ev.ovy = (sy * w - f.ev.oy) / dt;
            f.ev.ovz = (sz * w - f.ev.oz) / dt;
            f.ev.ox = sx * w;
            f.ev.oy = sy * w;
            f.ev.oz = sz * w;
            f.tx = f.ev.bx + f.ev.ox;
            f.ty = f.ev.by + f.ev.oy;
            f.tz = f.ev.bz + f.ev.oz;
            f.clear = f.clear0 + (Math.min(f.clear0, 0.5 * f.r + 0.01) - f.clear0) * Math.min(1, 2 * f.ev.hide);
            f.ev.rush = f.ev.hiding === 1 && h3(f.tx - x, f.ty - y, f.tz - z) > 0.5 * L ? 1 : 0;
          }
          f.mx += (ux - f.mx) * meanK;
          f.my += (uy - f.my) * meanK;
          f.mz += (uz - f.mz) * meanK;
          const ex = f.tx - x,
            ey = f.ty - y,
            ez = f.tz - z;
          if (f.kp > 0 && !f.path && f.evade < 0.1) {
            const ki = 0.08 * f.kp * dt,
              im = 0.5 * f.vmax;
            f.ix = clamp(f.ix + ex * ki, -im, im);
            f.iy = clamp(f.iy + ey * ki, -im, im);
            f.iz = clamp(f.iz + ez * ki, -im, im);
          }
          const el = h3(ex, ey, ez);
          let kp = f.kp;
          if (!f.path) {
            const slack = Math.max(1.5 * L, 0.25);
            kp *= 0.6 + 0.8 * clamp(el / slack, 0, 1.2);
          }
          let ky = prm.effort === 0 ? 0 : Math.max(kp, 1.0);
          const busy = f.ev.shifted || f.ev.hiding > 0;
          if (busy) {
            const kb = 2.5 + 3 * f.ev.rush;
            kp = Math.max(kp, kb);
            ky = Math.max(ky, kb);
          }
          const capC = f.path && !busy ? 0.8 * prm.maxSpeed : Infinity;
          if (kp * el > capC) {
            ky *= capC / (kp * el);
            kp = capC / el;
          }
          if (f.recover > 0) {
            f.recover -= dt / 3;
            const k = 1 - 0.65 * (f.recover > 0.5 ? 1 : 2 * f.recover);
            kp *= k;
            ky *= k;
          }
          const g = f.give * (1 - 0.6 * Math.max(f.ev.hide, f.ev.rush)),
            nk = 1 - 0.7 * f.ev.hide;
          let cx = f.tvx + f.ev.ovx + kp * ex + f.ix + g * (ux - f.mx) + nk * N[j];
          let cyy = f.tvy + f.ev.ovy + ky * ey + f.iy + g * (uy - f.my) + nk * N[j + 1];
          let cz = f.tvz + f.ev.ovz + kp * ez + f.iz + g * (uz - f.mz) + nk * N[j + 2];
          if (prm.effort === 0) {
            cx = ux;
            cyy = uy;
            cz = uz;
          }
          out3[0] = cx;
          out3[1] = cyy;
          out3[2] = cz;
          f.sideHold -= dt;
          f.escT -= dt;
          let alert = 0,
            mAlert = 0;
          const aEvery = (step + i) % avoidEvery === 0;
          if (f.avoidStatic) {
            if (aEvery) {
              const tsp = h3(f.tvx, f.tvy, f.tvz),
                spd = h3(cx, cyy, cz),
                sv = h3(vx, vy, vz);
              const horizon = 2.0;
              const reach = clamp(Math.max(tsp, spd) * horizon, Math.max(3 * L, 0.4), 4);
              const soft = f.r + f.clear,
                adt = dt * avoidEvery;
              const moved = Math.abs(x - f.cx) + Math.abs(y - f.cy) + Math.abs(z - f.cz);
              let ax = 0,
                ay = 0,
                az = 0,
                active = false;
              f.alertS = 0;
              if (f.dCache - moved <= reach + soft) {
                const d = sdf(x, y, z);
                f.dCache = d;
                f.cx = x;
                f.cy = y;
                f.cz = z;
                if (d < reach + soft) {
                  let gx = ex,
                    gy = ey,
                    gz = ez,
                    gs = spd;
                  if (f.path && tsp > 0.02) {
                    let ah = Math.min(horizon, reach / tsp);
                    targetAt(f, t + ah);
                    if (sdf(f.nx, f.ny, f.nz) < soft) {
                      const ox2 = f.nx,
                        oy2 = f.ny,
                        oz2 = f.nz;
                      normal(ox2, oy2, oz2, tmpN);
                      if (tmpN[1] > (f.low ? 0.3 : 0.7)) freePoint(f, soft + (f.low ? 0.02 : 0.1) * L);
                      else {
                        let found = false;
                        for (let k = 1; k <= 6 && !found; k++) {
                          targetAt(f, t + ah + k * 0.75);
                          found = sdf(f.nx, f.ny, f.nz) >= soft;
                          if (found) ah = ah + k * 0.75;
                        }
                        if (!found) {
                          f.nx = ox2;
                          f.ny = oy2;
                          f.nz = oz2;
                        }
                      }
                    }
                    gx = f.nx - x;
                    gy = f.ny - y;
                    gz = f.nz - z;
                    gs = clamp((1.05 * h3(gx, gy, gz)) / ah, 0.5 * tsp, Math.max(1.2 * prm.maxSpeed, 1.3 * tsp));
                  }
                  const gl = h3(gx, gy, gz);
                  if (gl > 0.5 * L && gs > 0.03) {
                    const dx = gx / gl,
                      dy = gy / gl,
                      dz = gz / gl,
                      len = Math.min(gl, reach);
                    const rad = f.low ? 1.1 * f.r : Math.min(soft, f.r + Math.max(0.5 * f.clear, 0.01)),
                      wide = soft + 0.3 * L;
                    const pr = Math.min(rad, Math.max(hard, 0.8 * d));
                    let hit = probe(x, y, z, dx, dy, dz, len, pr);
                    if (
                      hit >= 0 ||
                      (f.detour > 0.5 && probe(x, y, z, dx, dy, dz, len, Math.min(wide, Math.max(hard, 0.95 * d))) >= 0)
                    ) {
                      if (hit < 0) hit = 0.5 * len;
                      normal(x + dx * hit, y + dy * hit, z + dz * hit, tmpN);
                      const nx = tmpN[0],
                        ny = tmpN[1],
                        nz = tmpN[2];
                      const into = -(dx * nx + dy * ny + dz * nz);
                      const ray = clamp(len - hit + 2 * L, 2 * L, reach);
                      if (((into < 0.5 && ny > 0.6) || (f.low && ny > 0.3 && into < 0.85)) && f.detour < 0.3) {
                        out3[0] = cx;
                        out3[1] = cyy;
                        out3[2] = cz;
                        const w = clamp(1.5 * (1 - hit / len), 0, 1);
                        deflect(f, nx, ny, nz, w, spd);
                        ax = out3[0] - cx;
                        ay = out3[1] - cyy;
                        az = out3[2] - cz;
                        f.alertS = 0.5 * w;
                      } else {
                        chooseDetour(f, x, y, z, dx, dy, dz, nx, ny, nz, ray, Math.max(pr, Math.min(wide, 0.9 * d)));
                        active = true;
                        f.recover = 1;
                        f.gs = gs;
                        const w = clamp(1.6 * (1 - hit / len) + 0.25, 0, 1);
                        f.dw = w;
                        f.alertS = w;
                      }
                    }
                  } else if (sv > 0.05) {
                    const l2 = Math.max(1.5 * L, sv);
                    const hit = probe(x, y, z, vx / sv, vy / sv, vz / sv, l2, f.r + 0.5 * f.clear);
                    if (hit >= 0) {
                      normal(x + (vx / sv) * hit, y + (vy / sv) * hit, z + (vz / sv) * hit, tmpN);
                      const w = clamp(1 - hit / l2, 0, 1),
                        vn = Math.min(0, vx * tmpN[0] + vy * tmpN[1] + vz * tmpN[2]);
                      ax -= vn * w * tmpN[0];
                      ay -= vn * w * tmpN[1];
                      az -= vn * w * tmpN[2];
                      f.alertS = w * 0.5;
                    }
                  }
                  if (d < soft) {
                    normal(x, y, z, tmpN2);
                    const q = (soft - d) / Math.max(f.clear, 0.01),
                      push = (3 + 3 * q) * (soft - d) + q * L;
                    const vn = Math.min(0, vx * tmpN2[0] + vy * tmpN2[1] + vz * tmpN2[2]) * Math.min(1.5, 3 * q);
                    ax += tmpN2[0] * (push - vn);
                    ay += tmpN2[1] * (push - vn);
                    az += tmpN2[2] * (push - vn);
                    f.alertS = Math.max(f.alertS, Math.min(1, q));
                  }
                }
              }
              f.detour = clamp(f.detour + (active ? 4 : -2) * adt, 0, 1);
              if (active) f.detourW = f.detour <= 4 * adt ? f.dw : f.detourW + (f.dw - f.detourW) * 0.4;
              f.avx = ax;
              f.avy = ay;
              f.avz = az;
            }
            if (f.detour > 0) {
              const w = f.detour * f.detourW;
              cx += (f.stx * f.gs - cx) * w;
              cyy += (f.sty * f.gs - cyy) * w;
              cz += (f.stz * f.gs - cz) * w;
            }
            out3[0] = cx + f.avx;
            out3[1] = cyy + f.avy;
            out3[2] = cz + f.avz;
            alert = f.alertS;
          }
          if (y > surfaceY - f.r - f.clear) out3[1] -= 3 * (y - (surfaceY - f.r - f.clear));
          const sAlert = alert;
          alert = 0;
          if (f.ev.near)
            for (let q = 0; q < f.movers.length; q++) {
              const m = f.movers[q];
              if (!m.on) continue;
              const rx = x - m.x,
                ry = y - m.y,
                rz = z - m.z,
                reachM = m.reach;
              if (rx > reachM || rx < -reachM || rz > reachM || rz < -reachM || ry > reachM || ry < -reachM) continue;
              const dist = h3(rx, ry, rz) || 1e-6;
              const R = m.r + hard + Math.max(f.clear, 1.5 * L) + 0.1;
              const pull = f.escT > 0 ? 0 : 0.5;
              const wx = f.tvx + pull * (out3[0] - f.tvx) - m.vx,
                wy = f.tvy + pull * (out3[1] - f.tvy) - m.vy,
                wz = f.tvz + pull * (out3[2] - f.tvz) - m.vz;
              const w2 = wx * wx + wy * wy + wz * wz,
                ws = Math.sqrt(w2);
              const H = clamp(1.2 + (1.2 * R) / prm.maxSpeed, 1.5, 3.5);
              if (dist > R + ws * H + 0.5) continue;
              const tc = w2 > 1e-4 ? -(rx * wx + ry * wy + rz * wz) / w2 : -1;
              const gap = dist - R;
              if (tc > 0 && tc < H) {
                const ux2 = wx / ws,
                  uy2 = wy / ws,
                  uz2 = wz / ws;
                const rn = rx * ux2 + ry * uy2 + rz * uz2;
                let qx = rx - rn * ux2,
                  qy = ry - rn * uy2,
                  qz = rz - rn * uz2;
                const qd = h3(qx, qy, qz);
                if (qd < R * 1.15) {
                  if (f.escT > 0) {
                    const e = f.ex * ux2 + f.ey * uy2 + f.ez * uz2;
                    qx = f.ex - e * ux2;
                    qy = f.ey - e * uy2;
                    qz = f.ez - e * uz2;
                  } else if (qd < 0.15 * R) {
                    qx = -uz2 * f.side + 1e-3;
                    qy = 0;
                    qz = ux2 * f.side;
                  }
                  if (qy < 0 && qd < 0.5 * R && f.escT <= 0) qy *= 0.3;
                  let ql = h3(qx, qy, qz) || 1;
                  qx /= ql;
                  qy /= ql;
                  qz /= ql;
                  const off = qx * (rx - rn * ux2) + qy * (ry - rn * uy2) + qz * (rz - rn * uz2);
                  const miss = Math.max(0, R * 1.15 - off);
                  if (f.escT <= 0 && f.avoidStatic) {
                    if (sdf(x, y, z) < miss + f.r && probe(x, y, z, qx, qy, qz, miss, f.r) >= 0) {
                      if (probe(x, y, z, -qx, 0, -qz, miss, f.r) < 0 && h2(qx, qz) > 0.5) {
                        ql = h2(qx, qz);
                        qx = -qx / ql;
                        qy = 0;
                        qz = -qz / ql;
                      } else if (uy2 < 0.7) {
                        qx = 0;
                        qy = 1;
                        qz = 0;
                      }
                    }
                  }
                  f.ex = qx;
                  f.ey = qy;
                  f.ez = qz;
                  f.escT = 0.6;
                  const tHit = Math.max(0.3, tc - (0.5 * Math.sqrt(Math.max(0, R * R - qd * qd))) / ws);
                  const esc = Math.min((1.5 * miss) / tHit, 1.6 * prm.maxSpeed);
                  if (f.path) deflect(f, -ux2, -uy2, -uz2, 0.5 * (1 - tc / H), 0);
                  else {
                    out3[0] *= 0.3;
                    out3[1] *= 0.3;
                    out3[2] *= 0.3;
                  }
                  const have = (out3[0] - m.vx) * qx + (out3[1] - m.vy) * qy + (out3[2] - m.vz) * qz;
                  if (have < esc) {
                    out3[0] += (esc - have) * qx;
                    out3[1] += (esc - have) * qy;
                    out3[2] += (esc - have) * qz;
                  }
                  alert = Math.max(alert, 0.3 + 0.7 * (1 - tc / H));
                }
              }
              if (gap < Math.max(0.5 * R, 2 * L)) {
                const w = clamp(1 - gap / Math.max(0.5 * R, 2 * L), 0, 1);
                deflect(f, rx / dist, ry / dist, rz / dist, w, 0);
                if (gap < 0) {
                  const esc = Math.min(-3 * gap, prm.maxSpeed);
                  const have =
                    ((out3[0] - m.vx) * rx) / dist + ((out3[1] - m.vy) * ry) / dist + ((out3[2] - m.vz) * rz) / dist;
                  if (have < esc) {
                    const s = (esc - have) / dist;
                    out3[0] += s * rx;
                    out3[1] += s * ry;
                    out3[2] += s * rz;
                  }
                }
                alert = Math.max(alert, w);
              }
            }
          mAlert = Math.max(alert, f.ev.rush);
          alert = Math.max(mAlert, sAlert);
          f.evade = Math.max(alert, f.evade - dt);
          const ak = 1 - Math.exp(-dt / 0.3);
          f.wax += (dux / dt - f.wax) * ak;
          f.way += (duy / dt - f.way) * ak;
          f.waz += (duz / dt - f.waz) * ak;
          const lead = prm.effort > 0 ? 0.6 * (prm.delay + 1 / f.kv) * (1 - g) : 0;
          const lxw = clamp(lead * f.wax, -0.3, 0.3),
            lyw = clamp(lead * f.way, -0.3, 0.3),
            lzw = clamp(lead * f.waz, -0.3, 0.3);
          let wx = out3[0] - ux - lxw,
            wy = out3[1] - uy - lyw,
            wz = out3[2] - uz - lzw;
          let vmax = f.evade > 0.05 ? prm.maxSpeed * 1.6 : f.vmax;
          if (f.ev.rush > 0.05) vmax = Math.max(vmax, clamp(h3(f.ev.ovx, f.ev.ovy, f.ev.ovz) + 1.0, 1.6, 3.2));
          if (f.path && prm.effort > 0 && f.spec.maxSpeed == null)
            vmax = Math.max(vmax, 1.4 * h3(f.tvx - ux, f.tvy - uy, f.tvz - uz));
          const wl = h3(wx, wy, wz);
          if (wl > vmax) {
            const s = vmax / wl;
            wx *= s;
            wy *= s;
            wz *= s;
          }
          const b = f.buf,
            bi = f.bi * 4;
          b[bi] = wx;
          b[bi + 1] = wy;
          b[bi + 2] = wz;
          b[bi + 3] = alert;
          f.bi = (f.bi + 1) % (f.D + 1);
          const bo = f.ev.rush > 0.3 ? bi : f.bi * 4;
          wx = b[bo];
          wy = b[bo + 1];
          wz = b[bo + 2];
          const dAlert = b[bo + 3];
          f.qmx += (ux - f.qmx) * quickK;
          f.qmz += (uz - f.qmz) * quickK;
          if ((step + i) % histEvery === 0 && f.need < 5) estimateMean(f);
          f.tex += (ex - f.tex) * farK;
          f.tez += (ez - f.tez) * farK;
          const tsp0 = h3(f.tvx, f.tvy, f.tvz);
          const dashing =
            f.ev.rush > 0.3 || (f.ev.shifted && f.ev.ovx * f.ev.ovx + f.ev.ovy * f.ev.ovy + f.ev.ovz * f.ev.ovz > 0.09);
          const evading = mAlert > 0.3 || f.escT > 0 || dashing;
          if (f.path) f.moving = f.wander > 0 ? tsp0 > (f.moving ? 0.4 : 0.7) * L : tsp0 > (f.moving ? 0.15 : 0.3) * L;
          const travel = f.moving || evading || f.detour > 0.4 || h2(f.tex, f.tez) > Math.max(6 * L, 0.7);
          let gx2 = wx,
            gy2 = wy,
            gz2 = wz;
          if (f.moving && !evading) {
            const gl = h3(out3[0], out3[1], out3[2]);
            if (gl > 0.15 * L) {
              const th = Math.max(tsp0, h3(wx, wy, wz)) / gl;
              gx2 = 0.35 * wx + 0.65 * th * out3[0];
              gy2 = 0.2 * wy + 0.8 * th * out3[1];
              gz2 = 0.35 * wz + 0.65 * th * out3[2];
            }
          }
          const hk = 1 - Math.exp(-dt / (travel ? 0.15 + 0.1 * prm.size : 0.5 + 0.3 * prm.size));
          f.hsx += (gx2 - f.hsx) * hk;
          f.hsy += (gy2 - f.hsy) * hk;
          f.hsz += (gz2 - f.hsz) * hk;
          const hh = h2(f.hsx, f.hsz);
          let yt = f.yaw,
            pt = 0,
            gain = 0,
            slow = 1;
          if (travel) {
            const thresh = f.spec.faceFlow ?? 0.4;
            const th = mAlert > 0.3 || dashing || f.escT > 0 ? Math.min(thresh, 0.4) : thresh;
            f.facing = h2(hh, f.hsy) / L > (f.facing ? 0.6 : 1.1) * th;
            if (f.facing) {
              const mp = dashing && f.ev.fountain ? Math.min(f.maxPitch, 0.5) : f.maxPitch;
              pt = clamp(Math.atan2(f.hsy, hh), -mp, mp);
              if (hh / L > 0.75 * th && hh > 0.25 * Math.abs(f.hsy)) {
                yt = Math.atan2(f.hsz, f.hsx);
                gain = clamp(hh / L / th, 0.5, 1);
              }
            }
            if (f.path) f.anchor = f.yaw;
            f.evidence = 0;
            if (f.low && f.path) {
              if (f.tvy > 0.1 * L || tsp0 > 2 * L) f.noseDown = false;
              else if (!f.noseDown && f.tvy < -0.3 * L && normal(x, y, z, tmpN) < 0.8 * L)
                f.noseDown = f.tvx * tmpN[0] + f.tvy * tmpN[1] + f.tvz * tmpN[2] < -0.3 * L;
            }
          } else {
            const ms = h2(f.cnx, f.cnz),
              qs = h2(f.qmx, f.qmz),
              need = f.need;
            const cax = Math.cos(f.anchor),
              caz = Math.sin(f.anchor);
            const behind = f.qmx * cax + f.qmz * caz;
            let dq = Math.atan2(-f.qmz, -f.qmx) - f.anchor;
            dq -= TAU * Math.round(dq / TAU);
            if (f.settled) {
              let dm = Math.atan2(-f.cnz, -f.cnx) - f.anchor;
              dm -= TAU * Math.round(dm / TAU);
              if (ms > Math.max(need, 0.3 * f.surge)) {
                if (Math.abs(dm) < 1.9) {
                  f.anchor += clamp(dm, -0.5 * dt, 0.5 * dt);
                  f.evidence = 0;
                } else if (ms > 1.5 * need) {
                  f.evidence += dt * (behind > 0 ? 1.2 : 0.4);
                  if (f.evidence > f.patience) {
                    f.anchor += dm;
                    f.evidence = 0;
                  }
                }
              } else f.evidence = Math.max(0, f.evidence - dt);
            } else if (qs > 1.5 * need && Math.abs(dq) > 0.6) {
              let dv = f.anchor + dq - f.evDir;
              dv -= TAU * Math.round(dv / TAU);
              if (Math.abs(dv) > 1) {
                f.evidence = 0;
                f.evDir = f.anchor + dq;
              } else f.evDir += 0.5 * quickK * dv;
              f.evidence += dt;
              if (f.evidence > f.patience) {
                f.anchor = f.evDir;
                f.evidence = 0;
              }
            } else {
              f.evidence = Math.max(0, f.evidence - 2 * dt);
              if (qs > need && Math.abs(dq) <= 0.6 && ms > 1.5 * need && f.hn * histDt > 8)
                f.anchor += clamp(dq, -0.4 * dt, 0.4 * dt);
            }
            const ref = Math.max(0.15, 0.39 * Math.sqrt(L));
            const lat = -f.hsx * caz + f.hsz * cax,
              alo = f.hsx * cax + f.hsz * caz;
            const sway = 0.35 * Math.tanh(lat / ref) + f.side * 0.12 * Math.tanh(alo / ref);
            let da = f.anchor - f.yaw;
            da -= TAU * Math.round(da / TAU);
            yt = f.anchor + sway;
            gain = 1;
            slow = Math.abs(da) > 0.6 ? 0.6 : 0.35;
            pt = f.forage || f.noseDown ? -Math.min(f.maxPitch, 0.9) : 0.15 * Math.tanh(f.hsy / ref);
          }
          if (
            Math.abs(pt) > 0.1 &&
            f.avoidStatic &&
            f.dCache - Math.abs(x - f.cx) - Math.abs(y - f.cy) - Math.abs(z - f.cz) < 0.6 * L
          ) {
            const d = normal(x, y, z, tmpN);
            if (d < 0.6 * L && tmpN[1] > 0.5) {
              const base = Math.atan2(-(tmpN[0] * Math.cos(f.yaw) + tmpN[2] * Math.sin(f.yaw)), tmpN[1]);
              const open = Math.asin(clamp((d - 0.4 * f.r) / (0.5 * L), 0, 1));
              pt = clamp(clamp(pt, base - open, base + open), -f.maxPitch, f.maxPitch);
            }
          }
          let dyaw = yt - f.yaw;
          dyaw -= TAU * Math.round(dyaw / TAU);
          if (Math.abs(dyaw) > 2.9) dyaw = Math.abs(dyaw) * (Math.abs(f.yawRate) > 0.1 ? Math.sign(f.yawRate) : f.side);
          const wmax = prm.turnRate * (1 + 0.6 * dAlert);
          const tau = 0.12 + 0.2 * prm.size,
            ok = 1 - Math.exp(-dt / tau);
          f.yawRate += (clamp((dyaw * 0.65 * gain * slow) / tau, -wmax, wmax) - f.yawRate) * ok;
          f.pitchRate += (clamp((pt - f.pitch) * Math.min(3, 0.6 / tau), -wmax * 0.6, wmax * 0.6) - f.pitchRate) * ok;
          f.yaw += f.yawRate * dt;
          f.pitch += f.pitchRate * dt;
          setForward(f);
          const rx = vx - ox,
            ry = vy - oy,
            rz = vz - oz;
          const MA = prm.mu + prm.caAxial,
            ML = prm.mu + prm.caLateral;
          const kv = f.kv * (1 + dAlert);
          let cxa = kv * (wx - rx),
            cya = kv * (wy - ry),
            cza = kv * (wz - rz);
          const wd = wx * f.fx + wy * f.fy + wz * f.fz;
          const fdA = ((prm.kqAxial * Math.abs(wd) + prm.kl) * wd) / MA;
          let ca = cxa * f.fx + cya * f.fy + cza * f.fz;
          cxa -= ca * f.fx;
          cya -= ca * f.fy;
          cza -= ca * f.fz;
          ca += fdA;
          const lx = wx - wd * f.fx,
            ly = wy - wd * f.fy,
            lz = wz - wd * f.fz;
          const lf = (prm.kqLateral * h3(lx, ly, lz) + prm.kl) / ML;
          cxa += lf * lx;
          cza += lf * lz;
          cya += lf * ly - prm.buoyancy / ML;
          const T = prm.thrust;
          f.gaitT -= dt;
          let gaitOn = false;
          const demand = ca / T;
          if (f.burst && dAlert < 0.3 && wd > 0.6 * L && wd < 3.5 * L && demand > 0.005 && Math.abs(dyaw) < 0.6) {
            gaitOn = true;
            const ra = rx * f.fx + ry * f.fy + rz * f.fz;
            if (f.gaitT <= 0) {
              if (f.inBurst) {
                f.inBurst = false;
                f.gaitT = (0.35 + 0.35 * f.rnd()) * (1 + prm.size);
              } else {
                f.inBurst = true;
                f.gaitT = f.gaitBase * (0.8 + 0.4 * f.rnd()) * (1 + prm.size);
              }
            } else if (!f.inBurst && ra < 0.7 * wd) {
              f.inBurst = true;
              f.gaitT = f.gaitBase * (1 + prm.size);
            }
            if (f.inBurst) ca = Math.max(ca * 2.6, fdA * 2.6 + 1.5 * L);
            else ca = 0;
          } else if (f.gaitT <= 0) {
            f.gaitT = 0.2;
          }
          const pect = (f.moving && !evading ? 0.3 : 0.45) * T;
          aAx = clamp(ca, -(travel ? 0.5 : 1) * pect, T);
          const ma = h3(cxa, cya, cza),
            mlim = pect * (1 + dAlert) + Math.min(T, (1.2 * Math.abs(prm.buoyancy)) / ML);
          const sc = ma > mlim ? mlim / ma : 1;
          aLx = cxa * sc;
          aLy = cya * sc;
          aLz = cza * sc;
          const ws = Math.max(0, rx * f.fx + ry * f.fy + rz * f.fz);
          const used = Math.max(0, aAx) / T,
            side = (ma * sc) / T;
          let amp, freq;
          const eff = used + 0.8 * Math.max(0, side - Math.abs(prm.buoyancy) / ML / T);
          const fueq = 1.5 * (ws / L) + 10 * eff;
          if (gaitOn) {
            amp = f.inBurst ? clamp(0.6 + 2 * used, 0, 1) : 0.03;
            freq = f.inBurst ? fueq + 1 : 0.6;
          } else {
            amp = clamp(0.1 + 0.45 * (ws / L) * (ca > 0 ? 1 : 0.3) + 3.5 * eff, 0, 1);
            if (prm.effort === 0) amp = 0.05;
            freq = Math.max(0.8, fueq);
          }
          if (f.ev.rush > 0.3 || dAlert > 0.6) {
            amp = Math.max(amp, 0.5 + 0.5 * Math.max(f.ev.rush, dAlert));
            freq = Math.max(freq, 5);
          }
          if (fueq < 1 && !gaitOn) amp *= Math.max(0.5, fueq);
          freq = clamp(freq, 0.5, maxBeat);
          f.amp += (amp - f.amp) * (1 - Math.exp(-dt / (amp > f.amp ? 0.06 : 0.12)));
          f.beat += (freq - f.beat) * (1 - Math.exp(-dt / 0.1));
          f.phase += TAU * f.beat * dt;
          const rollT = clamp(0.5 * (1 + prm.size) * f.yawRate * ws, -f.bank, f.bank);
          f.roll += (rollT - f.roll) * (1 - Math.exp(-dt / 0.25));
        }
        const MA = prm.mu + prm.caAxial,
          ML = prm.mu + prm.caLateral;
        const PA = (1 + prm.caAxial) / MA - 1,
          PL = (1 + prm.caLateral) / ML - 1;
        let wx = vx - ox,
          wy = vy - oy,
          wz = vz - oz;
        const fx = f.fx,
          fy = f.fy,
          fz = f.fz;
        const dua = dux * fx + duy * fy + duz * fz;
        const by = prm.buoyancy,
          ba = by * fy;
        const accA = aAx + ba / MA,
          accLx = aLx - (ba * fx) / ML,
          accLy = aLy + (by - ba * fy) / ML,
          accLz = aLz - (ba * fz) / ML;
        for (let s = 0; s < sub; s++) {
          let wa = wx * fx + wy * fy + wz * fz;
          let lx = wx - wa * fx + ((dux - dua * fx) * PL) / sub + accLx * h;
          let ly = wy - wa * fy + ((duy - dua * fy) * PL) / sub + accLy * h;
          let lz = wz - wa * fz + ((duz - dua * fz) * PL) / sub + accLz * h;
          wa = dragStep(wa + (dua * PA) / sub + accA * h, prm.kl / MA, prm.kqAxial / MA, h);
          const l = Math.sqrt(lx * lx + ly * ly + lz * lz);
          if (l > 1e-12) {
            const k = dragStep(l, prm.kl / ML, prm.kqLateral / ML, h) / l;
            lx *= k;
            ly *= k;
            lz *= k;
          }
          wx = wa * fx + lx;
          wy = wa * fy + ly;
          wz = wa * fz + lz;
          const fr = (s + 1) / sub;
          const nvx = wx + ox + (ux - ox) * fr,
            nvy = wy + oy + (uy - oy) * fr,
            nvz = wz + oz + (uz - oz) * fr;
          x += 0.5 * (vx + nvx) * h;
          y += 0.5 * (vy + nvy) * h;
          z += 0.5 * (vz + nvz) * h;
          vx = nvx;
          vy = nvy;
          vz = nvz;
        }
      }
      const x0 = P[j],
        y0 = P[j + 1],
        z0 = P[j + 2];
      for (let q = 0; q < f.movers.length; q++) {
        const m = f.movers[q];
        if (!m.on) continue;
        let dx = x - m.x,
          dy = y - m.y,
          dz = z - m.z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz),
          R = m.r + hard;
        if (d >= R) continue;
        if (d < 1e-6) {
          dx = 0;
          dy = 1;
          dz = 0;
        } else {
          dx /= d;
          dy /= d;
          dz /= d;
        }
        if (sdf(m.x + dx * R, m.y + dy * R, m.z + dz * R) < hard) {
          const hl = h2(dx, dz),
            yy = y - m.y,
            hr = Math.sqrt(Math.max(0, R * R - yy * yy));
          if (hl > 0.05) {
            dx /= hl;
            dz /= hl;
          } else {
            dx = -Math.sin(f.yaw);
            dz = Math.cos(f.yaw);
          }
          dy = 0;
          x = m.x + dx * hr;
          z = m.z + dz * hr;
        } else {
          x = m.x + dx * R;
          y = m.y + dy * R;
          z = m.z + dz * R;
        }
        const vn = (vx - m.vx) * dx + (vy - m.vy) * dy + (vz - m.vz) * dz;
        if (vn < 0) {
          vx -= vn * dx;
          vy -= vn * dy;
          vz -= vn * dz;
        }
        if (step > 0) f.stats.contacts++;
      }
      if (y > surfaceY - hard) {
        y = surfaceY - hard;
        if (vy > 0) vy = 0;
      }
      let d0 = f.dCache - Math.abs(x - f.cx) - Math.abs(y - f.cy) - Math.abs(z - f.cz);
      if (d0 < 0.5 * L + 0.05) {
        d0 = sdf(x, y, z);
        if (d0 > hard + 0.3 && d0 > f.dCache && d0 < Infinity) {
          f.dCache = d0;
          f.cx = x;
          f.cy = y;
          f.cz = z;
        }
        if (!f.passive && d0 < 0.5 * L) {
          const arm = Math.max(0, 0.45 * L - 0.4 * f.r);
          for (let sg = -1; sg <= 1; sg += 2) {
            const e = normal(x + sg * arm * f.fx, y + sg * arm * f.fy, z + sg * arm * f.fz, tmpN);
            if (e < 0.4 * f.r) {
              const k = step ? Math.min(0.4 * f.r - e, 2 * L * dt) : 0.4 * f.r - e;
              x += tmpN[0] * k;
              y += tmpN[1] * k;
              z += tmpN[2] * k;
            }
          }
          d0 = sdf(x, y, z);
        }
        if (d0 < hard) {
          normal(x, y, z, tmpN);
          const nx = tmpN[0],
            ny = tmpN[1],
            nz = tmpN[2];
          pt3[0] = x + nx * (hard - d0);
          pt3[1] = y + ny * (hard - d0);
          pt3[2] = z + nz * (hard - d0);
          if (!escape(pt3, hard, x, y, z) && step > 0) {
            pt3[0] = x0;
            pt3[1] = y0;
            pt3[2] = z0;
          }
          x = pt3[0];
          y = pt3[1];
          z = pt3[2];
          const vn = vx * nx + vy * ny + vz * nz;
          if (vn < 0) {
            vx -= vn * nx;
            vy -= vn * ny;
            vz -= vn * nz;
            if (f.passive) {
              const fr = Math.exp(-4 * dt);
              vx *= fr;
              vy *= fr;
              vz *= fr;
            }
          }
          if (step > 0) f.stats.contacts++;
        }
      }
      P[j] = x;
      P[j + 1] = y;
      P[j + 2] = z;
      V[j] = vx;
      V[j + 1] = vy;
      V[j + 2] = vz;
      if (step >= warm) write(f, step - warm);
    }
  }
  if (looping) closeLoop();
  function closeLoop() {
    const F = n * STRIDE,
      last = frames - 1,
      dp = [0, 0, 0],
      dv = [0, 0, 0],
      a0 = [0, 0, 0],
      a1 = [0, 0, 0],
      a = [0, 0, 0];
    const wrap = (d) => d - TAU * Math.round(d / TAU);
    const angles = (o, r) => {
      const fx = data[o + 3],
        fy = data[o + 4],
        fz = data[o + 5],
        yaw = Math.atan2(fz, fx);
      r[0] = yaw;
      r[1] = Math.asin(clamp(fy, -1, 1));
      const sr = -Math.sin(yaw) * data[o + 6] + Math.cos(yaw) * data[o + 8];
      r[2] = Math.atan2(sr, data[o + 7] / Math.max(0.05, Math.cos(r[1])));
    };
    for (const f of fish) {
      const A = (loopA * n + f.i) * STRIDE,
        B = (last * n + f.i) * STRIDE,
        hard = hardR(f);
      for (let c = 0; c < 3; c++) {
        dp[c] = data[A + c] - data[B + c];
        dv[c] = clamp((data[A + F + c] - data[A + c] - (data[B + c] - data[B - F + c])) * hz, -2, 2);
      }
      const C = Math.max(
          2,
          Math.min(
            loopN >> 1,
            Math.round(clamp(3 + 1.5 * h3(dp[0], dp[1], dp[2]), 3, loopT / 4 > 3 ? loopT / 4 : 3) * hz),
          ),
        ),
        Tc = C * dt;
      angles(A, a0);
      angles(B, a1);
      const dyaw = wrap(a0[0] - a1[0]),
        dpit = a0[1] - a1[1],
        droll = a0[2] - a1[2],
        dAmp = data[A + 10] - data[B + 10],
        dSp = data[A + 11] - data[B + 11];
      for (let k = 1; k < C; k++) {
        const o = B - (C - k) * F,
          u = k / C,
          w = smooth(u),
          hv = (u - 1) * u * u * Tc;
        for (let c = 0; c < 3; c++) data[o + c] += w * dp[c] + hv * dv[c];
        if (sdf(data[o], data[o + 1], data[o + 2]) < hard - 1e-3) {
          pt3[0] = data[o];
          pt3[1] = data[o + 1];
          pt3[2] = data[o + 2];
          escape(pt3, hard, pt3[0], pt3[1], pt3[2]);
          data[o] = pt3[0];
          data[o + 1] = pt3[1];
          data[o + 2] = pt3[2];
        }
        angles(o, a);
        const yw = a[0] + w * dyaw,
          pit = clamp(a[1] + w * dpit, -1.5, 1.5),
          rl = a[2] + w * droll;
        const cy = Math.cos(yw),
          sy = Math.sin(yw),
          cp = Math.cos(pit),
          sp = Math.sin(pit),
          cr = Math.cos(rl),
          sr = Math.sin(rl);
        data[o + 3] = cp * cy;
        data[o + 4] = sp;
        data[o + 5] = cp * sy;
        data[o + 6] = -sp * cy * cr - sy * sr;
        data[o + 7] = cp * cr;
        data[o + 8] = -sp * sy * cr + cy * sr;
        data[o + 10] = clamp(data[o + 10] + w * dAmp, 0, 1);
        data[o + 11] = Math.max(0, data[o + 11] + w * dSp);
      }
      for (let c = 0; c < STRIDE; c++) if (c !== 9) data[B + c] = data[A + c];
      const ph0 = data[A + 9],
        span = data[B + 9] - ph0;
      if (span > 1e-3) {
        const ks = (Math.max(1, Math.round(span / TAU)) * TAU) / span;
        for (let k = 1; k <= last; k++) {
          const o = (k * n + f.i) * STRIDE + 9;
          data[o] = ph0 + (data[o] - ph0) * ks;
        }
        data[9 + f.i * STRIDE] = ph0 + (data[9 + f.i * STRIDE] - ph0) * ks;
      }
    }
  }
  return {
    n,
    stride: STRIDE,
    frames,
    data,
    t0,
    t1,
    hz,
    loopStart: looping ? t0 + loopA * dt : null,
    params: fish.map((f) => f.prm),
    contacts: fish.map((f) => f.stats.contacts),
    sample(i, t, out = new Float32Array(STRIDE)) {
      const s = clamp((t - t0) * hz, 0, frames - 1);
      const k = Math.min(Math.floor(s), Math.max(0, frames - 2)),
        a = frames > 1 ? s - k : 0;
      const o = (k * n + i) * STRIDE,
        p = frames > 1 ? o + n * STRIDE : o;
      for (let c = 0; c < STRIDE; c++) out[c] = data[o + c] + (data[p + c] - data[o + c]) * a;
      let fx = out[3],
        fy = out[4],
        fz = out[5],
        l = h3(fx, fy, fz) || 1;
      fx /= l;
      fy /= l;
      fz /= l;
      let ux = out[6],
        uy = out[7],
        uz = out[8];
      const dd = ux * fx + uy * fy + uz * fz;
      ux -= dd * fx;
      uy -= dd * fy;
      uz -= dd * fz;
      l = h3(ux, uy, uz) || 1;
      out[3] = fx;
      out[4] = fy;
      out[5] = fz;
      out[6] = ux / l;
      out[7] = uy / l;
      out[8] = uz / l;
      return out;
    },
  };
}
