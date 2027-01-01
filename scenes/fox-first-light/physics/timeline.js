export class Clip {
  constructor() {
    this.t0 = 0;
    this.hz = 60;
    this.n = 0;
    this.duration = 0;
    this.channels = {};
    this.events = [];
    this.ground = null;
    this.probe = [];
    this.meta = {};
    this.extra = {};
  }
  sample(name, t, out) {
    const c = this.channels[name];
    if (!c) return null;
    const w = c.width;
    out ||= new Float32Array(w);
    let f = (t - this.t0) * this.hz;
    f = f < 0 ? 0 : f > this.n - 1 ? this.n - 1 : f;
    const i = Math.min(Math.floor(f), Math.max(0, this.n - 2)),
      u = this.n > 1 ? f - i : 0,
      a = i * w,
      b = Math.min(i + 1, this.n - 1) * w,
      d = c.data;
    if (c.step) {
      const o = u >= 1 ? b : a;
      for (let k = 0; k < w; k++) out[k] = d[o + k];
    } else for (let k = 0; k < w; k++) out[k] = d[a + k] + (d[b + k] - d[a + k]) * u;
    return out;
  }
  eventsBetween(t0, t1, type) {
    return this.events.filter((e) => e.t >= t0 && e.t < t1 && (!type || e.type === type));
  }
  sinkAt(x, z, t) {
    const H = this.ground;
    if (!H) return 0;
    const i = Math.floor((x - H.x0) / H.cell),
      j = Math.floor((z - H.z0) / H.cell);
    if (i < 0 || j < 0 || i >= H.nx || j >= H.nz) return 0;
    indexGround(H);
    const k = j * H.nx + i;
    let v = 0;
    for (let q = H.start[k]; q < H.start[k + 1] && H.kt[q] <= t; q++) v = H.kz[q];
    return v;
  }
}

export function indexGround(H) {
  if (H.start) return H;
  const N = H.nx * H.nz,
    cnt = new Uint32Array(N + 1);
  for (const K of H.keys) for (const i of K.idx) cnt[i + 1]++;
  for (let i = 0; i < N; i++) cnt[i + 1] += cnt[i];
  const fill = cnt.slice(0, N),
    tot = cnt[N];
  H.kt = new Float32Array(tot);
  H.kz = new Float32Array(tot);
  H.kl = new Float32Array(tot);
  for (const K of H.keys)
    for (let q = 0; q < K.idx.length; q++) {
      const o = fill[K.idx[q]]++;
      H.kt[o] = K.t;
      H.kz[o] = K.zp[q];
      H.kl[o] = K.loose[q];
    }
  H.start = cnt;
  return H;
}

export function bake(world, duration, o = {}) {
  const clip = new Clip(),
    every = Math.max(1, Math.round(world.hz / (o.hz || 60)));
  clip.t0 = world.t0;
  clip.hz = world.hz / every;
  clip.duration = duration;
  const steps = Math.round(duration * world.hz);
  clip.n = Math.floor(steps / every) + 1;
  for (const c of world.channels) {
    const { name, data, ...rest } = c;
    clip.channels[name] = { ...rest, width: data.length, data: new Float32Array(clip.n * data.length) };
  }
  const g = world.ground,
    gEvery = Math.max(1, Math.round(world.hz / (o.groundHz || 15)));
  let pz, pl;
  if (g.nx && o.ground !== false) {
    clip.ground = { x0: g.x0, z0: g.z0, cell: g.cell, nx: g.nx, nz: g.nz, keys: [] };
    pz = new Float32Array(g.zp.length);
    pl = new Float32Array(g.zp.length);
    g.dirty = [0, 0, g.nx - 1, g.nz - 1];
  }
  const key = (t) => {
    const d = g.takeDirty();
    if (!d) return;
    const idx = [];
    for (let j = d[1]; j <= d[3]; j++)
      for (let i = d[0]; i <= d[2]; i++) {
        const k = j * g.nx + i;
        if (Math.abs(g.zp[k] - pz[k]) > 0.0015 || Math.abs(g.loose[k] - pl[k]) > 0.0015) {
          idx.push(k);
          pz[k] = g.zp[k];
          pl[k] = g.loose[k];
        }
      }
    if (!idx.length) {
      return;
    }
    clip.ground.keys.push({
      t,
      idx: Int32Array.from(idx),
      zp: Float32Array.from(idx, (k) => pz[k]),
      loose: Float32Array.from(idx, (k) => pl[k]),
    });
  };
  const rec = (i) => {
    for (const c of world.channels) clip.channels[c.name].data.set(c.data, i * c.data.length);
    if (o.observe) o.observe(world, clip, i);
  };
  const T = performance.now();
  rec(0);
  for (let s = 1; s <= steps; s++) {
    world.step();
    if (clip.ground && (s % gEvery === 0 || s === steps)) key(world.t);
    if (s % every === 0) rec(s / every);
  }
  clip.events = world.events.slice();
  clip.meta = { seed: world.seed, simHz: world.hz, bakeMs: performance.now() - T, switches: { ...world.switches } };
  for (const s of world.systems) if (s.finish) s.finish(clip);
  return clip;
}

export class Seeker {
  constructor(world, every = 1.0) {
    this.w = world;
    this.every = Math.max(1, Math.round(every * world.hz));
    this.cps = [world.save()];
  }
  seek(t) {
    const w = this.w,
      n = Math.max(0, Math.round((t - w.t0) * w.hz));
    if (n < w.n || n - w.n > this.every) {
      const c = this.cps[Math.min(this.cps.length - 1, Math.floor(n / this.every))];
      if (n < w.n || c.n > w.n) w.load(c);
    }
    while (w.n < n) {
      w.step();
      if (w.n % this.every === 0 && w.n / this.every === this.cps.length) this.cps.push(w.save());
    }
    return w;
  }
}
