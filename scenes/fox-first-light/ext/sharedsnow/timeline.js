export function hash32(x) {
  x = x | 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return x >>> 0;
}

export function seedOf(seed) {
  if (typeof seed === 'number') {
    const lo = seed | 0,
      hi = Math.floor(seed / 4294967296) | 0;
    const frac = Math.floor((seed - Math.floor(seed)) * 4294967296) | 0;
    return hash32(hash32(lo) ^ Math.imul(hi ^ frac, 0x9e3779b1));
  }
  const s = String(seed ?? '');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return hash32(h);
}

export function randomAt(seed, a = 0, b = 0, c = 0) {
  let h = hash32((typeof seed === 'number' ? seed | 0 : seedOf(seed)) ^ 0x2545f491);
  h = hash32(h ^ Math.imul(a | 0, 0x9e3779b1));
  h = hash32((h + Math.imul(b | 0, 0x85ebca6b)) | 0);
  h = hash32(h ^ Math.imul((c | 0) + 0x632be5ab, 0xc2b2ae35));
  return h / 4294967296;
}

export function createRandom(seed = 1) {
  const s = new Uint32Array(4);
  const next = () => {
    let a = s[0] | 0,
      b = s[1] | 0,
      c = s[2] | 0,
      d = s[3] | 0;
    const r = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + r) | 0;
    s[0] = a;
    s[1] = b;
    s[2] = c;
    s[3] = d;
    return r >>> 0;
  };
  const rng = () => next() / 4294967296;
  rng.u32 = next;
  rng.reseed = (v) => {
    const h = seedOf(v);
    s[0] = hash32(h ^ 0xa3c59ac3);
    s[1] = hash32(h + 0x9e3779b9);
    s[2] = hash32(h ^ 0x3c6ef372);
    s[3] = 1;
    for (let i = 0; i < 12; i++) next();
    return rng;
  };
  rng.range = (lo, hi) => lo + (hi - lo) * rng();
  rng.int = (n) => Math.floor(rng() * n);
  rng.gauss = () => {
    const u = (next() + 1) / 4294967297,
      v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(6.283185307179586 * v);
  };
  rng.fork = (label) => createRandom(hash32(next() ^ seedOf(label)));
  rng.getState = (out = new Uint32Array(4)) => {
    out.set(s);
    return out;
  };
  rng.setState = (st) => {
    s.set(st);
    return rng;
  };
  return rng.reseed(seed);
}

const EPS_STEPS = 1e-7;

function cloneState(s) {
  if (s === null || typeof s !== 'object') return s;
  if (ArrayBuffer.isView(s))
    return s instanceof DataView ? new DataView(s.buffer.slice(s.byteOffset, s.byteOffset + s.byteLength)) : s.slice();
  if (s instanceof ArrayBuffer) return s.slice(0);
  if (Array.isArray(s)) return s.map(cloneState);
  if (s instanceof Map) {
    const m = new Map();
    for (const [k, v] of s) m.set(k, cloneState(v));
    return m;
  }
  if (s instanceof Set) return new Set([...s].map(cloneState));
  const proto = Object.getPrototypeOf(s);
  if (proto === Object.prototype || proto === null) {
    const o = {};
    for (const k of Object.keys(s)) o[k] = cloneState(s[k]);
    return o;
  }
  return s;
}

function stateBytes(s, depth = 0) {
  if (s === null || typeof s !== 'object') return 8;
  if (ArrayBuffer.isView(s) || s instanceof ArrayBuffer) return s.byteLength;
  if (depth > 6) return 64;
  let n = 32;
  if (Array.isArray(s)) {
    for (const v of s) n += stateBytes(v, depth + 1);
  } else if (s instanceof Map || s instanceof Set) {
    for (const v of s.values()) n += stateBytes(v, depth + 1);
  } else for (const k of Object.keys(s)) n += stateBytes(s[k], depth + 1);
  return n;
}

function cutTimes(cuts) {
  const out = [];
  for (const c of cuts || []) {
    const t = typeof c === 'number' ? c : (c.t ?? c.time ?? c.start ?? c.t0);
    if (Number.isFinite(t)) out.push(t);
  }
  return out.sort((a, b) => a - b).filter((t, i, a) => i === 0 || t > a[i - 1]);
}

function loopSpec(loop, start, duration) {
  if (!loop) return null;
  const o = typeof loop === 'object' ? loop : { mode: loop === true ? 'repeat' : loop };
  const a = o.start ?? start,
    b = o.end ?? start + duration;
  if (!(b > a)) throw new Error('timeline: looping needs a duration or loop.end');
  return { start: a, end: b, mode: o.mode === 'pingpong' ? 'pingpong' : 'repeat' };
}

function wrapTime(w, t, spec) {
  const len = spec.end - spec.start;
  const x = (t - spec.start) / len;
  let c = Math.floor(x + 1e-12);
  let u = t - spec.start - c * len;
  if (u < 0) u = 0;
  if (spec.mode === 'pingpong' && c & 1) u = len - u;
  w.t = spec.start + u;
  w.cycle = c;
  return w;
}

export function createClock(o) {
  const hz = o.hz ?? 60;
  if (!(hz > 0)) throw new Error('createClock: hz must be positive');
  const dt = 1 / hz;
  const step = o.step,
    reset = o.reset || (() => {});
  const canSave = typeof o.save === 'function' && typeof o.load === 'function';
  const copy = o.copy === false ? (s) => s : cloneState;
  const start = o.start ?? 0;
  const duration = o.duration ?? Infinity;
  const end = start + duration;
  const spec = loopSpec(o.loop, start, duration);
  const seed = seedOf(o.seed ?? 1);
  const rng = createRandom(seed);
  const atStart = o.stepAt === 'start';
  const preroll = Math.max(0, Math.round((o.preroll ?? 0) * hz));
  const every = Math.max(1, Math.round((o.checkpoint ?? 0.5) * hz));
  const maxBytes = o.maxBytes ?? 64 * 1024 * 1024;
  const maxCheckpoints = o.maxCheckpoints ?? 512;
  const jumpAfter = o.jumpAfter ?? 0.25;
  const read = o.read;
  const hook = o.capture || null;
  const mode = read || hook ? (o.interp ?? 'ahead') : 'none';
  const size = read ? o.size | 0 : 0;
  if (read && !size) throw new Error('createClock: give `size` with read(out)');
  const Arr = o.precision === 64 ? Float64Array : Float32Array;
  const prev = new Arr(size),
    cur = new Arr(size),
    view = new Arr(size);
  const blend =
    o.blend ||
    ((out, a, b, w) => {
      for (let i = 0; i < out.length; i++) out[i] = a[i] + (b[i] - a[i]) * w;
    });
  const starts = [start, ...cutTimes(o.cuts).filter((c) => c > start + 1e-9 && c < end)];
  const shots = starts.map((t0, i) => {
    const t1 = i + 1 < starts.length ? starts[i + 1] : end;
    return {
      i,
      t0,
      t1,
      last: Number.isFinite(t1) ? Math.ceil((t1 - t0) * hz - EPS_STEPS) : Infinity,
      cps: [],
      stride: every,
      seed: hash32(seed ^ Math.imul(i + 1, 0x9e3779b1)),
    };
  });
  let shot = null,
    k = 0,
    havePrev = false,
    bytes = 0,
    count = 0,
    lastRaw = NaN;
  const w = { t: 0, cycle: 0 };
  const stats = { steps: 0, resets: 0, loads: 0, checkpoints: 0, bytes: 0 };
  const recent = [];
  let recentShot = null;
  const snap = () => ({ k, s: copy(o.save()), r: rng.getState() });
  const restore = (c) => {
    o.load(copy(c.s));
    rng.setState(c.r);
    k = c.k;
    havePrev = false;
    stats.loads++;
  };
  function thin() {
    let big = shots[0];
    for (const s of shots) if (s.cps.length > big.cps.length) big = s;
    if (big.cps.length <= 1) return false;
    big.stride *= 2;
    const keep = [];
    for (const c of big.cps) {
      if (c.k === 0 || c.k % big.stride === 0) keep.push(c);
      else {
        bytes -= c.bytes;
        count--;
      }
    }
    big.cps = keep;
    return true;
  }
  function maybeSave() {
    if (!canSave || k < 0 || k % shot.stride !== 0) return;
    const cps = shot.cps;
    let j = cps.length;
    while (j > 0 && cps[j - 1].k > k) j--;
    if (j > 0 && cps[j - 1].k === k) return;
    const c = snap();
    c.bytes = o.bytesOf ? o.bytesOf(c.s) : stateBytes(c.s);
    cps.splice(j, 0, c);
    bytes += c.bytes;
    count++;
    while ((bytes > maxBytes || count > maxCheckpoints) && thin());
    stats.checkpoints = count;
    stats.bytes = bytes;
  }
  function advance(keepRecent) {
    if (read) {
      prev.set(cur);
      havePrev = true;
    }
    if (hook) {
      hook.shift();
      havePrev = true;
    }
    const t = shot.t0 + (atStart ? k : k + 1) / hz;
    step(t, dt, rng, k);
    k++;
    stats.steps++;
    if (read) read(cur);
    if (hook) hook.take();
    maybeSave();
    if (keepRecent === 1 && canSave) {
      recent.push(snap());
      if (recent.length > 32) recent.shift();
    }
  }
  function begin(s) {
    shot = s;
    rng.reseed(s.seed);
    reset(s.t0, s.i, rng);
    stats.resets++;
    k = 0 - preroll;
    havePrev = false;
    if (read) read(cur);
    if (hook) hook.take();
    for (let i = 0; i < preroll; i++) advance(0);
    havePrev = false;
    maybeSave();
  }
  function findCp(s, target) {
    let best = null;
    const cps = s.cps;
    let lo = 0,
      hi = cps.length - 1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (cps[m].k <= target) {
        best = cps[m];
        lo = m + 1;
      } else hi = m - 1;
    }
    if (recentShot === s) for (const c of recent) if (c.k <= target && (!best || c.k > best.k)) best = c;
    return best;
  }
  function goTo(s, target, needPrev) {
    const limit = needPrev && target > 0 ? target - 1 : target;
    const live = shot === s && (k <= limit || (k === target && havePrev));
    const back = shot === s && k > target;
    let cp = canSave ? findCp(s, limit) : null;
    if (live && (!cp || cp.k <= k)) cp = null;
    else if (cp) {
      shot = s;
      restore(cp);
      if (read) read(cur);
      if (hook) hook.take();
    } else begin(s);
    if (recentShot !== s || (!back && target - k > 64)) {
      recent.length = 0;
      recentShot = s;
    }
    const scrub = back || (recent.length > 0 && target - k <= 32);
    while (k < target) advance(scrub && target - k <= 24 ? 1 : 0);
  }
  function shotAt(t) {
    let i = shots.length - 1;
    while (i > 0 && t < shots[i].t0 - 1e-9) i--;
    return shots[i];
  }
  const clock = {
    hz,
    dt,
    rng,
    view,
    stats,
    start,
    duration,
    cuts: starts.slice(1),
    time: start,
    simTime: start,
    alpha: 0,
    shot: 0,
    index: 0,
    cycle: 0,
    jumped: true,
    stepsTaken: 0,
    seek(t) {
      if (!(t === t)) throw new Error('seek: t is NaN');
      const raw = t;
      let cycle = 0;
      if (spec) {
        wrapTime(w, t, spec);
        t = w.t;
        cycle = w.cycle;
      } else t = t < start ? start : t > end ? end : t;
      const s = shotAt(t);
      let x = (t - s.t0) * hz;
      const r = Math.round(x);
      if (Math.abs(x - r) < EPS_STEPS) x = r;
      if (x < 0) x = 0;
      const k0 = Math.floor(x),
        f = x - k0;
      const before = stats.steps;
      let target = k0,
        alpha = f,
        needPrev = false;
      if (mode === 'ahead') {
        if (f > 0) {
          target = k0 + 1;
          needPrev = true;
        }
      } else if (mode === 'behind') {
        needPrev = k0 > 0;
      }
      goTo(s, target, needPrev);
      if (hook) hook.show(needPrev, f);
      if (read) {
        if (needPrev) blend(view, prev, cur, f);
        else view.set(cur);
        if (mode === 'behind' && k0 === 0) alpha = 0;
      }
      const d = raw - lastRaw;
      clock.jumped =
        !(d >= 0 && d <= jumpAfter) || s.i !== clock.shot || (cycle !== clock.cycle && spec && spec.mode === 'repeat');
      lastRaw = raw;
      clock.time = t;
      clock.simTime = s.t0 + k / hz;
      clock.alpha = alpha;
      clock.shot = s.i;
      clock.index = k;
      clock.cycle = cycle;
      clock.stepsTaken = stats.steps - before;
      return clock;
    },
    preheat(until = end, maxSteps = Infinity) {
      if (!Number.isFinite(until)) throw new Error('preheat: needs an end time');
      const stop = stats.steps + maxSteps;
      const keepT = lastRaw;
      for (const s of shots) {
        if (s.t0 > until) break;
        const target = Math.min(s.last, Math.floor((until - s.t0) * hz + EPS_STEPS));
        const cp = canSave ? findCp(s, target) : null;
        if (cp && target - cp.k < s.stride && cp.k > 0) continue;
        if (!(shot === s && k <= target && (!cp || cp.k <= k))) {
          if (cp) {
            shot = s;
            restore(cp);
            if (read) read(cur);
            if (hook) hook.take();
          } else begin(s);
        }
        while (k < target) {
          if (stats.steps >= stop) {
            if (keepT === keepT) {
              const j = clock.jumped;
              clock.seek(keepT);
              clock.jumped = j;
            }
            return false;
          }
          advance(0);
        }
      }
      if (keepT === keepT) {
        const j = clock.jumped;
        clock.seek(keepT);
        clock.jumped = j;
      }
      return true;
    },
    invalidate() {
      for (const s of shots) {
        s.cps = [];
        s.stride = every;
      }
      recent.length = 0;
      recentShot = null;
      shot = null;
      bytes = count = 0;
      stats.checkpoints = stats.bytes = 0;
      lastRaw = NaN;
    },
  };
  return clock;
}

function quatNormalize(q, o = 0) {
  const l = Math.hypot(q[o], q[o + 1], q[o + 2], q[o + 3]);
  if (l > 0) {
    q[o] /= l;
    q[o + 1] /= l;
    q[o + 2] /= l;
    q[o + 3] /= l;
  } else {
    q[o] = q[o + 1] = q[o + 2] = 0;
    q[o + 3] = 1;
  }
  return q;
}

function quatFromMat(m, s0, s1, s2, out, o) {
  const m00 = m[0] * s0,
    m10 = m[1] * s0,
    m20 = m[2] * s0;
  const c = m.length === 9 ? 3 : 4;
  const m01 = m[c] * s1,
    m11 = m[c + 1] * s1,
    m21 = m[c + 2] * s1;
  const m02 = m[2 * c] * s2,
    m12 = m[2 * c + 1] * s2,
    m22 = m[2 * c + 2] * s2;
  const tr = m00 + m11 + m22;
  let x, y, z, w;
  if (tr > 0) {
    const s = 0.5 / Math.sqrt(tr + 1);
    w = 0.25 / s;
    x = (m21 - m12) * s;
    y = (m02 - m20) * s;
    z = (m10 - m01) * s;
  } else if (m00 > m11 && m00 > m22) {
    const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
    w = (m21 - m12) / s;
    x = 0.25 * s;
    y = (m01 + m10) / s;
    z = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
    w = (m02 - m20) / s;
    x = (m01 + m10) / s;
    y = 0.25 * s;
    z = (m12 + m21) / s;
  } else {
    const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
    w = (m10 - m01) / s;
    x = (m02 + m20) / s;
    y = (m12 + m21) / s;
    z = 0.25 * s;
  }
  out[o] = x;
  out[o + 1] = y;
  out[o + 2] = z;
  out[o + 3] = w;
  quatNormalize(out, o);
}

export function toQuat(r, out = new Float64Array(4), o = 0) {
  if (!r) {
    out[o] = out[o + 1] = out[o + 2] = 0;
    out[o + 3] = 1;
    return out;
  }
  if (r.length === undefined) {
    if (r.axis) {
      const h = r.angle / 2,
        s = Math.sin(h);
      out[o] = r.axis[0] * s;
      out[o + 1] = r.axis[1] * s;
      out[o + 2] = r.axis[2] * s;
      out[o + 3] = Math.cos(h);
    } else {
      out[o] = r.x;
      out[o + 1] = r.y;
      out[o + 2] = r.z;
      out[o + 3] = r.w;
    }
    return quatNormalize(out, o);
  }
  if (r.length === 4) {
    for (let i = 0; i < 4; i++) out[o + i] = r[i];
    return quatNormalize(out, o);
  }
  if (r.length === 3) {
    const a = Math.hypot(r[0], r[1], r[2]),
      s = a > 1e-12 ? Math.sin(a / 2) / a : 0;
    out[o] = r[0] * s;
    out[o + 1] = r[1] * s;
    out[o + 2] = r[2] * s;
    out[o + 3] = Math.cos(a / 2);
    return out;
  }
  if (r.length === 9 || r.length === 16) {
    quatFromMat(r, 1, 1, 1, out, o);
    return out;
  }
  throw new Error('timeline: unknown rotation layout');
}

export function composeMatrix(v, out = new Float32Array(16), o = 0) {
  const x = v[o],
    y = v[o + 1],
    z = v[o + 2];
  const qx = v[o + 3],
    qy = v[o + 4],
    qz = v[o + 5],
    qw = v[o + 6];
  const has = v.length - o >= 10;
  const sx = has ? v[o + 7] : 1,
    sy = has ? v[o + 8] : 1,
    sz = has ? v[o + 9] : 1;
  out[0] = (1 - 2 * (qy * qy + qz * qz)) * sx;
  out[1] = 2 * (qx * qy + qw * qz) * sx;
  out[2] = 2 * (qx * qz - qw * qy) * sx;
  out[3] = 0;
  out[4] = 2 * (qx * qy - qw * qz) * sy;
  out[5] = (1 - 2 * (qx * qx + qz * qz)) * sy;
  out[6] = 2 * (qy * qz + qw * qx) * sy;
  out[7] = 0;
  out[8] = 2 * (qx * qz + qw * qy) * sz;
  out[9] = 2 * (qy * qz - qw * qx) * sz;
  out[10] = (1 - 2 * (qx * qx + qy * qy)) * sz;
  out[11] = 0;
  out[12] = x;
  out[13] = y;
  out[14] = z;
  out[15] = 1;
  return out;
}

export function decomposeMatrix(m, out = new Float64Array(10)) {
  const sx = Math.hypot(m[0], m[1], m[2]),
    sy = Math.hypot(m[4], m[5], m[6]);
  let sz = Math.hypot(m[8], m[9], m[10]);
  const cx = m[1] * m[6] - m[2] * m[5],
    cy = m[2] * m[4] - m[0] * m[6],
    cz = m[0] * m[5] - m[1] * m[4];
  if (cx * m[8] + cy * m[9] + cz * m[10] < 0) sz = -sz;
  out[0] = m[12];
  out[1] = m[13];
  out[2] = m[14];
  quatFromMat(m, 1 / (sx || 1), 1 / (sy || 1), 1 / (sz || 1), out, 3);
  out[7] = sx;
  out[8] = sy;
  out[9] = sz;
  return out;
}

function vec3Into(v, out, o, d) {
  if (v === undefined || v === null) {
    out[o] = out[o + 1] = out[o + 2] = d;
  } else if (typeof v === 'number') {
    out[o] = out[o + 1] = out[o + 2] = v;
  } else if (v.length === undefined) {
    out[o] = v.x;
    out[o + 1] = v.y;
    out[o + 2] = v.z;
  } else {
    out[o] = v[0];
    out[o + 1] = v[1];
    out[o + 2] = v[2];
  }
}

export function toTRS(v, out = new Float64Array(10)) {
  if (v.length === 16) return decomposeMatrix(v, out);
  if (v.length === 7 || v.length === 10) {
    for (let i = 0; i < 7; i++) out[i] = v[i];
    quatNormalize(out, 3);
    for (let i = 7; i < 10; i++) out[i] = v.length === 10 ? v[i] : 1;
    return out;
  }
  const tr = v.translate ?? v.translation ?? v.position ?? v.t,
    ro = v.rotate ?? v.rotation ?? v.quaternion ?? v.q;
  if (v.matrix && tr === undefined && ro === undefined) return decomposeMatrix(v.matrix, out);
  vec3Into(tr, out, 0, 0);
  toQuat(v.rotate ?? v.rotation ?? v.quaternion ?? v.q, out, 3);
  vec3Into(v.scale ?? v.s, out, 7, 1);
  return out;
}

class ByteWriter {
  constructor() {
    this.b = new Uint8Array(1 << 16);
    this.n = 0;
    this.dv = new DataView(this.b.buffer);
  }
  room(k) {
    if (this.n + k <= this.b.length) return;
    const nb = new Uint8Array(Math.max(this.b.length * 2, this.n + k));
    nb.set(this.b.subarray(0, this.n));
    this.b = nb;
    this.dv = new DataView(nb.buffer);
  }
  u(v) {
    if (!(v >= 0)) throw new Error('bake: invalid value');
    this.room(8);
    while (v >= 128) {
      this.b[this.n++] = (v % 128) | 128;
      v = Math.floor(v / 128);
    }
    this.b[this.n++] = v;
  }
  s(v) {
    this.u(v < 0 ? -2 * v - 1 : 2 * v);
  }
  u32(v) {
    this.room(4);
    this.dv.setUint32(this.n, v, true);
    this.n += 4;
  }
  f32(v) {
    this.room(4);
    this.dv.setFloat32(this.n, v, true);
    this.n += 4;
  }
  bytes(a) {
    this.room(a.length);
    this.b.set(a, this.n);
    this.n += a.length;
  }
  done() {
    return this.b.slice(0, this.n);
  }
}

class ByteReader {
  constructor(b, n = 0) {
    this.b = b;
    this.n = n;
    this.dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  }
  u() {
    let c = this.b[this.n++];
    if (c < 128) return c;
    let v = c & 127,
      m = 128;
    for (;;) {
      if (this.n >= this.b.length) throw new Error('loadTrack: truncated data');
      c = this.b[this.n++];
      v += (c & 127) * m;
      m *= 128;
      if (c < 128) return v;
    }
  }
  s() {
    const v = this.u();
    return v % 2 ? -(v + 1) / 2 : v / 2;
  }
  u32() {
    const v = this.dv.getUint32(this.n, true);
    this.n += 4;
    return v;
  }
  f32() {
    const v = this.dv.getFloat32(this.n, true);
    this.n += 4;
    return v;
  }
}

function fnv(b, from, to) {
  let h = 0x811c9dc5;
  for (let i = from; i < to; i++) h = Math.imul(h ^ b[i], 0x01000193);
  return h >>> 0;
}

const TRACK_MAGIC = 0x314b5254;
const PRE_CUT = 1e-4;

function makeGrid(start, duration, fps, cuts) {
  const end = start + duration;
  const cs = [start, ...cutTimes(cuts).filter((c) => c > start + 1e-6 && c < end - 1e-6), end];
  const shots = [];
  let first = 0;
  for (let i = 0; i + 1 < cs.length; i++) {
    const t0 = cs[i],
      t1 = cs[i + 1];
    const n = duration > 0 ? Math.max(1, Math.ceil((t1 - t0) * fps - 1e-6)) + 1 : 1;
    shots.push({ t0, t1, first, n });
    first += n;
  }
  return { start, duration, fps, shots, frames: first };
}

function gridTime(g, f) {
  const s = gridShotOfFrame(g, f),
    i = f - s.first;
  return i === s.n - 1 && s.n > 1 ? s.t1 : s.t0 + i / g.fps;
}
function gridShotOfFrame(g, f) {
  let i = g.shots.length - 1;
  while (i > 0 && f < g.shots[i].first) i--;
  return g.shots[i];
}

function gridSampleTime(g, f) {
  const s = gridShotOfFrame(g, f);
  if (s !== g.shots[g.shots.length - 1] && f === s.first + s.n - 1) return s.t1 - Math.min(PRE_CUT, 0.01 / g.fps);
  return gridTime(g, f);
}
function gridShotAt(g, t) {
  const sh = g.shots;
  let i = sh.length - 1;
  while (i > 0 && t < sh[i].t0 - 1e-9) i--;
  return sh[i];
}

function gridFrame(g, t) {
  const s = gridShotAt(g, t);
  if (s.n === 1 || t <= s.t0) return s.first;
  if (t >= s.t1) return s.first + s.n - 1;
  let x = (t - s.t0) * g.fps;
  const lastFull = s.n - 2;
  if (x > lastFull) {
    const a = s.t0 + lastFull / g.fps;
    x = lastFull + (t - a) / (s.t1 - a);
  }
  const r = Math.round(x);
  if (Math.abs(x - r) < 1e-6) x = r;
  return s.first + x;
}
function gridTimeOfCoord(g, x) {
  const f = Math.floor(x),
    u = x - f;
  const a = gridTime(g, f);
  return u > 0 ? a + (gridTime(g, f + 1) - a) * u : a;
}

function conservativeSpec(c, tol, pen) {
  if (!c) return pen === undefined || pen === null ? null : { pen, over: tol, envelope: false, strict: false };
  const o = c === true ? {} : c;
  return {
    pen: o.penetration ?? pen ?? 0,
    over: Math.max(o.overshoot ?? tol, tol),
    envelope: !!o.envelope,
    strict: true,
  };
}

function quantOutward(ox, oy, oz, nx, ny, nz, sc, pen, out, w) {
  const fx = Math.floor(ox / sc),
    fy = Math.floor(oy / sc),
    fz = Math.floor(oz / sc);
  let best = Infinity,
    bx = 0,
    by = 0,
    bz = 0;
  for (let c = 0; c < 8; c++) {
    const qx = fx + (c & 1),
      qy = fy + ((c >> 1) & 1),
      qz = fz + ((c >> 2) & 1);
    const dx = qx * sc - ox,
      dy = qy * sc - oy,
      dz = qz * sc - oz;
    if (-(dx * nx + dy * ny + dz * nz) > pen) continue;
    const e = dx * dx + dy * dy + dz * dz;
    if (e < best) {
      best = e;
      bx = qx;
      by = qy;
      bz = qz;
    }
  }
  if (best === Infinity) {
    bx = fx + (nx > 0 ? (ox / sc === fx ? 1 : 2) : nx < 0 ? -1 : 0);
    by = fy + (ny > 0 ? (oy / sc === fy ? 1 : 2) : ny < 0 ? -1 : 0);
    bz = fz + (nz > 0 ? (oz / sc === fz ? 1 : 2) : nz < 0 ? -1 : 0);
  }
  out[w] = bx;
  out[w + 1] = by;
  out[w + 2] = bz;
}

function fitElement(src, n, f0, P, keys) {
  const D = P.D,
    sc = P.sc,
    inv = 1 / sc;
  const q = new Float64Array(n * D);
  const cons = P.cons;
  const req = P.req || src,
    dirs = P.dirs;
  let tgt = src;
  const guard = cons ? P.guard : 0;
  const penQ = cons ? cons.pen - guard : 0;
  if (cons && cons.envelope) {
    tgt = Float64Array.from(src);
    for (let i = 0; i < n; i++) {
      for (let it = 0; it < 12; it++) {
        for (let j = Math.max(0, i - 1); j <= Math.min(n - 1, i + 1); j++) liftTo(tgt, i * 3, req, j * 3, dirs, j * 3);
        if (P.sub)
          for (let j = Math.max(0, i - 1); j <= Math.min(n - 2, i); j++)
            for (let u = 0; u < P.subK; u++) {
              const m = (j * P.subK + u) * 3;
              liftTo(tgt, i * 3, P.sub, m, P.subDirs, m);
            }
      }
    }
  } else if (cons && (P.sub || P.req)) {
    tgt = Float64Array.from(src);
    if (P.req) for (let i = 0; i < n; i++) liftTo(tgt, i * 3, req, i * 3, dirs, i * 3);
    for (let it = 0; P.sub && it < 8; it++) {
      let moved = false;
      for (let i = 0; i + 1 < n; i++)
        for (let u = 0; u < P.subK; u++) {
          const m = (i * P.subK + u) * 3,
            w = (u + 1) / (P.subK + 1),
            a = i * 3,
            b = a + 3;
          const nx = P.subDirs[m],
            ny = P.subDirs[m + 1],
            nz = P.subDirs[m + 2];
          const ex = tgt[a] + (tgt[b] - tgt[a]) * w - P.sub[m];
          const ey = tgt[a + 1] + (tgt[b + 1] - tgt[a + 1]) * w - P.sub[m + 1];
          const ez = tgt[a + 2] + (tgt[b + 2] - tgt[a + 2]) * w - P.sub[m + 2];
          const short = -(ex * nx + ey * ny + ez * nz) - Math.max(0, cons.pen * 0.5) + guard;
          if (short > 1e-12 && (nx !== 0 || ny !== 0 || nz !== 0)) {
            const full = it >= 5,
              g = short / ((1 - w) * (1 - w) + w * w);
            const ga = full ? short * 1.0001 : g * (1 - w),
              gb = full ? short * 1.0001 : g * w;
            tgt[a] += nx * ga;
            tgt[a + 1] += ny * ga;
            tgt[a + 2] += nz * ga;
            tgt[b] += nx * gb;
            tgt[b + 1] += ny * gb;
            tgt[b + 2] += nz * gb;
            moved = true;
          }
        }
      if (!moved) break;
    }
  }
  for (let i = 0; i < n; i++) {
    const a = i * D;
    if (cons) {
      let nx = dirs[a],
        ny = dirs[a + 1],
        nz = dirs[a + 2];
      if (nx === 0 && ny === 0 && nz === 0 && tgt !== src) {
        const l = Math.hypot(tgt[a], tgt[a + 1], tgt[a + 2]);
        if (l > 0) {
          nx = tgt[a] / l;
          ny = tgt[a + 1] / l;
          nz = tgt[a + 2] / l;
        }
      }
      if (nx !== 0 || ny !== 0 || nz !== 0) {
        if (tgt !== src && (P.sub || cons.envelope)) {
          quantOutward(tgt[a], tgt[a + 1], tgt[a + 2], nx, ny, nz, sc, -guard, q, a);
          for (let it = 0; it < 3; it++) {
            let fixed = true;
            const chk = (S, N, m) => {
              if (N[m] === 0 && N[m + 1] === 0 && N[m + 2] === 0) return;
              const sh =
                (S[m] - q[a] * sc) * N[m] +
                (S[m + 1] - q[a + 1] * sc) * N[m + 1] +
                (S[m + 2] - q[a + 2] * sc) * N[m + 2] -
                penQ;
              if (sh > 0) {
                fixed = false;
                const c =
                  Math.abs(N[m]) >= Math.abs(N[m + 1]) && Math.abs(N[m]) >= Math.abs(N[m + 2])
                    ? 0
                    : Math.abs(N[m + 1]) >= Math.abs(N[m + 2])
                      ? 1
                      : 2;
                q[a + c] += Math.sign(N[m + c]) * Math.ceil(sh / (Math.abs(N[m + c]) * sc));
              }
            };
            const r = cons.envelope ? 1 : 0;
            for (let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) chk(req, dirs, j * 3);
            if (cons.envelope && P.sub)
              for (let j = Math.max(0, i - 1); j <= Math.min(n - 2, i); j++)
                for (let u = 0; u < P.subK; u++) chk(P.sub, P.subDirs, (j * P.subK + u) * 3);
            if (fixed) break;
          }
        } else if (P.req) {
          const lead = (tgt[a] - req[a]) * nx + (tgt[a + 1] - req[a + 1]) * ny + (tgt[a + 2] - req[a + 2]) * nz;
          const has = dirs[a] !== 0 || dirs[a + 1] !== 0 || dirs[a + 2] !== 0;
          if (has) quantOutward(tgt[a], tgt[a + 1], tgt[a + 2], nx, ny, nz, sc, penQ + lead, q, a);
          else for (let c = 0; c < 3; c++) q[a + c] = Math.round(tgt[a + c] * inv);
        } else quantOutward(tgt[a], tgt[a + 1], tgt[a + 2], nx, ny, nz, sc, penQ, q, a);
        continue;
      }
    }
    for (let c = 0; c < D; c++) q[a + c] = Math.round(tgt[a + c] * inv);
  }
  if (cons && P.sub && !cons.envelope) {
    for (let it = 0; it < 4; it++) {
      let moved = false;
      for (let i = 0; i + 1 < n; i++)
        for (let u = 0; u < P.subK; u++) {
          const m = (i * P.subK + u) * 3,
            w = (u + 1) / (P.subK + 1),
            a = i * 3,
            N = P.subDirs;
          if (N[m] === 0 && N[m + 1] === 0 && N[m + 2] === 0) continue;
          let sh = -penQ;
          for (let c = 0; c < 3; c++) sh += (P.sub[m + c] - (q[a + c] + (q[a + 3 + c] - q[a + c]) * w) * sc) * N[m + c];
          if (sh <= 0) continue;
          moved = true;
          const c =
            Math.abs(N[m]) >= Math.abs(N[m + 1]) && Math.abs(N[m]) >= Math.abs(N[m + 2])
              ? 0
              : Math.abs(N[m + 1]) >= Math.abs(N[m + 2])
                ? 1
                : 2;
          const d = Math.sign(N[m + c]) * Math.ceil(sh / (Math.abs(N[m + c]) * sc));
          q[a + c] += d;
          q[a + 3 + c] += d;
          tgt[a + c] = q[a + c] * sc;
          tgt[a + 3 + c] = q[a + 3 + c] * sc;
        }
      if (!moved) break;
    }
  }
  const tol2 = P.tol * P.tol;
  const over = cons ? cons.over : P.tol;
  const ref = tgt;
  const over2 = over * over;
  const pen = cons ? cons.pen - guard : 0;
  const okAt = (a, b, w, S, R, N, m) => {
    if (cons) {
      const x = (q[a] + (q[b] - q[a]) * w) * sc,
        y = (q[a + 1] + (q[b + 1] - q[a + 1]) * w) * sc,
        z = (q[a + 2] + (q[b + 2] - q[a + 2]) * w) * sc;
      const short = (S[m] - x) * N[m] + (S[m + 1] - y) * N[m + 1] + (S[m + 2] - z) * N[m + 2];
      if (short > pen && (N[m] !== 0 || N[m + 1] !== 0 || N[m + 2] !== 0)) return false;
      if (!R) return true;
      const dx = x - R[m],
        dy = y - R[m + 1],
        dz = z - R[m + 2];
      return dx * dx + dy * dy + dz * dz <= over2;
    }
    if (P.rot) {
      let d = 0,
        l = 0,
        l2 = 0;
      for (let c = 0; c < 4; c++) {
        const v = (q[a + c] + (q[b + c] - q[a + c]) * w) * sc;
        d += v * S[m + c];
        l += v * v;
        l2 += S[m + c] * S[m + c];
      }
      l = 1 / Math.sqrt(l);
      l2 = (d < 0 ? -1 : 1) / Math.sqrt(l2);
      let e = 0;
      for (let c = 0; c < 4; c++) {
        const v = (q[a + c] + (q[b + c] - q[a + c]) * w) * sc * l - S[m + c] * l2;
        e += v * v;
      }
      return 4 * e <= tol2;
    }
    let e = 0;
    for (let c = 0; c < D; c++) {
      const v = (q[a + c] + (q[b + c] - q[a + c]) * w) * sc - S[m + c];
      e += v * v;
    }
    return e <= tol2;
  };
  const fits = (i, j) => {
    const a = i * D,
      b = j * D,
      span = j - i;
    for (let m = i + 1; m < j; m++) if (!okAt(a, b, (m - i) / span, req, ref, dirs, m * D)) return false;
    if (cons && cons.envelope)
      for (let m = i; m <= j; m++) {
        if (m > i && !okAt(a, b, (m - 1 - i) / span, req, null, dirs, m * D)) return false;
        if (m < j && !okAt(a, b, (m + 1 - i) / span, req, null, dirs, m * D)) return false;
      }
    if (P.sub) {
      for (let m = i; m < j; m++)
        for (let u = 0; u < P.subK; u++) {
          const w = (m - i + (u + 1) / (P.subK + 1)) / span,
            s = (m * P.subK + u) * D;
          if (!okAt(a, b, w, P.sub, cons ? null : P.sub, P.subDirs, s)) return false;
        }
    }
    return true;
  };
  const emit = (i) => {
    keys.f.push(f0 + i);
    for (let c = 0; c < D; c++) keys.q.push(q[i * D + c]);
  };
  emit(0);
  let i = 0;
  const maxSpan = P.maxSpan;
  while (i < n - 1) {
    const lim = Math.min(n - 1, i + maxSpan);
    let good = i + 1,
      bad = 0,
      len = 2;
    while (good < lim) {
      const j = Math.min(lim, i + len);
      if (fits(i, j)) {
        good = j;
        len *= 2;
      } else {
        bad = j;
        break;
      }
    }
    if (bad)
      while (bad - good > 1) {
        const mid = (good + bad) >> 1;
        if (fits(i, mid)) good = mid;
        else bad = mid;
      }
    emit(good);
    i = good;
  }
}

function liftTo(tgt, a, src, m, dirs, d) {
  const nx = dirs[d],
    ny = dirs[d + 1],
    nz = dirs[d + 2];
  const s = (src[m] - tgt[a]) * nx + (src[m + 1] - tgt[a + 1]) * ny + (src[m + 2] - tgt[a + 2]) * nz;
  if (s > 0) {
    tgt[a] += nx * s;
    tgt[a + 1] += ny * s;
    tgt[a + 2] += nz * s;
  }
}

function entriesOf(m) {
  if (!m) return [];
  if (m instanceof Map) return m.entries();
  return Object.entries(m);
}
function lookup(m, id) {
  return !m ? undefined : m instanceof Map ? m.get(id) : m[id];
}

const KIND_ALIAS = {
  scalar: 'vector',
  scalars: 'vector',
  vec: 'vector',
  rigid: 'transform',
  pose: 'transform',
  transforms: 'transform',
  positions: 'offsets',
  points: 'offsets',
  vec3: 'offsets',
  heightfield: 'field',
  height: 'field',
  grid: 'field',
  heights: 'field',
  particle: 'particles',
  ejecta: 'particles',
};
const normKind = (k) => KIND_ALIAS[k] || k;
const isKind = (k) =>
  typeof k === 'string' && ['offsets', 'vector', 'transform', 'field', 'particles'].includes(normKind(k));
const isPose = (v) =>
  v.translate !== undefined ||
  v.translation !== undefined ||
  v.rotate !== undefined ||
  v.quaternion !== undefined ||
  (v.position !== undefined && v.count === undefined);

function inferKind(v, decl) {
  if (decl && decl.kind) return normKind(decl.kind);
  if (typeof v === 'number' || typeof v === 'boolean') return 'vector';
  if (v.length === undefined && isPose(v)) return 'transform';
  if (v.kind && (isKind(v.kind) || v.value !== undefined || v.data !== undefined)) return normKind(v.kind);
  if (v.length === undefined) {
    if (v.heights || (v.nx && (v.nz || v.ny))) return 'field';
    if (v.count !== undefined || v.ids || v.positions) return 'particles';
    return 'transform';
  }
  if (decl && decl.nx) return 'field';
  if (ArrayBuffer.isView(v) && !(v instanceof Float32Array) && !(v instanceof Float64Array)) return 'vector';
  return v.length % 3 === 0 && v.length > 0 ? 'offsets' : 'vector';
}

function chanDecl(channels, id, raw) {
  let d = lookup(channels, id);
  if (typeof d === 'string') d = { kind: d };
  const inl = raw && typeof raw === 'object' && raw.length === undefined && !isPose(raw) ? raw : null;
  if (!d && !inl) return {};
  const out = { ...(inl || {}), ...(d || {}) };
  for (const k of ['value', 'data', 'values', 'heights', 'positions', 'ids', 'count', 'attributes']) delete out[k];
  return out;
}

function packSparse(v, len) {
  let n = 0;
  const cnt = len / 3;
  for (let i = 0; i < cnt; i++) if (v[3 * i] !== 0 || v[3 * i + 1] !== 0 || v[3 * i + 2] !== 0) n++;
  const idx = new Int32Array(n),
    val = new Float32Array(3 * n);
  for (let i = 0, j = 0; i < cnt; i++) {
    const x = v[3 * i],
      y = v[3 * i + 1],
      z = v[3 * i + 2];
    if (x !== 0 || y !== 0 || z !== 0) {
      if (!Number.isFinite(x + y + z)) throw new Error('bake: non-finite offset');
      idx[j] = i;
      val[3 * j] = x;
      val[3 * j + 1] = y;
      val[3 * j + 2] = z;
      j++;
    }
  }
  return { idx, val };
}

const v0len = (raw) => (raw && raw.length !== undefined ? raw.length : -1);
function promoteToParticles(ch) {
  const len = ch.len,
    was = ch.kind;
  ch.kind = 'particles';
  ch.auto = false;
  ch.decl = { ...ch.decl, kind: 'particles', stride: len % 3 === 0 ? 3 : len };
  if (len % 3) throw new Error(`bake: length of ${ch.id} changes; declare {kind: 'particles', stride}`);
  initParticles(ch, ch.decl, null);
  for (let f = 0; f < ch.frames.length; f++) {
    const r = ch.frames[f];
    if (!r) continue;
    let a = r;
    if (was === 'offsets') {
      a = new Float32Array(len);
      for (let j = 0; j < r.idx.length; j++) a.set(r.val.subarray(3 * j, 3 * j + 3), 3 * r.idx[j]);
    }
    ch.frames[f] = collectParticles(ch, a, a);
  }
}

function createCollector(grid, o) {
  const chans = new Map();
  const subK = Math.max(0, (o.subframes | 0) - 1);
  const add = (f, m, isSub) => {
    for (const [id, raw] of entriesOf(m)) {
      if (raw === undefined || raw === null) continue;
      let ch = chans.get(id);
      if (o.autoParticles && ch && ch.auto && v0len(raw) !== ch.len) promoteToParticles(ch);
      const inl = typeof raw === 'object' && raw.length === undefined;
      const v =
        inl && (raw.value !== undefined || raw.data !== undefined || raw.values !== undefined)
          ? (raw.value ?? raw.data ?? raw.values)
          : raw;
      if (!ch) {
        const decl = chanDecl(o.channels, id, raw);
        if (decl.skip) continue;
        let kind = inferKind(raw, decl);
        const auto = !!o.autoParticles && !decl.kind && !inl && typeof raw === 'object';
        if (auto && raw.length === 0) kind = 'particles';
        ch = {
          id,
          kind,
          decl,
          auto: auto && kind !== 'particles',
          frames: new Array(grid.frames),
          subs: subK ? new Array(grid.frames * subK) : null,
          len: 0,
        };
        if (kind === 'offsets') {
          ch.len = v.length;
          if (ch.len % 3) throw new Error(`bake: offsets of ${id} are not xyz triples`);
        } else if (kind === 'vector') {
          ch.len = typeof v === 'number' || typeof v === 'boolean' ? 1 : v.length;
          if (
            decl.step === undefined &&
            (typeof v === 'boolean' ||
              (ArrayBuffer.isView(v) && !(v instanceof Float32Array) && !(v instanceof Float64Array)))
          ) {
            decl.step = true;
            if (decl.tolerance === undefined) decl.tolerance = 0;
          }
        } else if (kind === 'transform') {
          ch.count = 1;
          ch.inStride = 0;
          if (v.length !== undefined && (decl.stride || v.length > 16)) {
            ch.inStride = decl.stride || 7;
            ch.count = v.length / ch.inStride;
            if (ch.count % 1) throw new Error(`bake: ${id} is not a whole number of transforms`);
          }
          ch.len = 10;
        } else if (kind === 'field') initField(ch, raw, v);
        else if (kind === 'particles') initParticles(ch, raw, v);
        else throw new Error(`bake: unknown channel kind ${kind}`);
        chans.set(id, ch);
      }
      let rec;
      switch (ch.kind) {
        case 'offsets':
          if (v.length !== ch.len)
            throw new Error(
              `bake: length of ${id} changed from ${ch.len} to ${v.length}; declare kind 'particles' for varying counts`,
            );
          rec = packSparse(v, ch.len);
          break;
        case 'transform':
          if (ch.inStride) {
            rec = new Float64Array(ch.count * 10);
            const tmp = new Float64Array(10);
            for (let i = 0; i < ch.count; i++) {
              toTRS(Array.prototype.slice.call(v, i * ch.inStride, (i + 1) * ch.inStride), tmp);
              rec.set(tmp, i * 10);
            }
          } else rec = toTRS(v);
          break;
        case 'field':
          if (isSub) continue;
          rec = collectField(ch, f, raw, v);
          break;
        case 'particles':
          if (isSub) continue;
          rec = collectParticles(ch, raw, v);
          break;
        default:
          rec = typeof v === 'number' || typeof v === 'boolean' ? Float64Array.of(+v) : Float64Array.from(v);
          if (rec.length !== ch.len)
            throw new Error(
              `bake: length of ${id} changed from ${ch.len} to ${rec.length}; declare kind 'particles' for varying counts`,
            );
          for (let i = 0; i < rec.length; i++)
            if (!Number.isFinite(rec[i])) throw new Error(`bake: non-finite value in ${id}`);
      }
      if (isSub) ch.subs[f] = rec;
      else ch.frames[f] = rec;
    }
  };
  const need = (f, id, v) => {
    const ch = chans.get(id);
    if (!ch.req) ch.req = new Array(grid.frames);
    if (v) ch.req[f] = ch.kind === 'offsets' ? packSparse(v, ch.len) : v;
  };
  return { chans, add, need, subK, grid };
}

// ---------------------------------------------------------------- encoding

function dirsFor(src, n, fixed, given) {
  const d = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = i * 3;
    const x = src[a],
      y = src[a + 1],
      z = src[a + 2],
      l = Math.hypot(x, y, z);
    let nx = 0,
      ny = 0,
      nz = 0;
    const g = given ? given : fixed,
      b = given ? a : 0;
    if (g) {
      nx = g[b];
      ny = g[b + 1];
      nz = g[b + 2];
      const gl = Math.hypot(nx, ny, nz);
      if (gl > 0) {
        nx /= gl;
        ny /= gl;
        nz /= gl;
      }
      if (!given && x * nx + y * ny + z * nz <= 0) {
        nx = ny = nz = 0;
      }
    } else if (l > 0) {
      nx = x / l;
      ny = y / l;
      nz = z / l;
    }
    d[a] = nx;
    d[a + 1] = ny;
    d[a + 2] = nz;
  }
  return d;
}

function chooseScale(tol, D, maxAbs, cons) {
  const r = Math.sqrt(D);
  let sc;
  if (cons && cons.pen < tol * 0.5) sc = (0.6 * cons.over) / r;
  else sc = (2 * 0.5 * tol) / r;
  const floor = Math.max(maxAbs, 1e-30) * 2 ** -22;
  if (sc < floor) sc = floor;
  return sc;
}

function encodeGroup(G, grid, getElem, elems, o) {
  const D = G.D;
  const out = { D, rot: !!G.rot, sc: 0, elems: [], counts: [], f: [], q: [], step: !!G.step };
  const lossless = !(G.tol > 0);
  out.sc = lossless ? 0 : G.sc || chooseScale(G.tol, D, G.maxAbs, G.cons);
  if (G.rot && !lossless) out.sc = Math.max(G.tol * 0.25, 1e-7);
  const maxSpan = o.maxSpan ?? 240;
  const keys = { f: [], q: [] };
  for (const e of elems) {
    const E = getElem(e);
    keys.f.length = 0;
    keys.q.length = 0;
    const ranges = E.range ? E.range : grid.shots;
    for (const s of ranges) {
      const off = E.range ? 0 : s.first;
      const src = E.src.subarray(off * D, (off + s.n) * D);
      if (G.step) {
        let held = null;
        for (let i = 0; i < s.n; i++) {
          let ch = !held;
          if (held)
            for (let c = 0; c < D; c++)
              if (Math.abs(src[i * D + c] - held[c]) > (lossless ? 0 : G.tol)) {
                ch = true;
                break;
              }
          if (!ch) continue;
          held = held || new Float64Array(D);
          keys.f.push(s.first + i);
          for (let c = 0; c < D; c++) {
            const v = lossless ? src[i * D + c] : Math.round(src[i * D + c] / out.sc);
            keys.q.push(v);
            held[c] = lossless ? v : v * out.sc;
          }
        }
        continue;
      }
      if (lossless) {
        for (let i = 0; i < s.n; i++) {
          let same = i > 0 && i < s.n - 1;
          if (same)
            for (let c = 0; c < D; c++)
              if (src[i * D + c] !== src[(i - 1) * D + c] || src[i * D + c] !== src[(i + 1) * D + c]) {
                same = false;
                break;
              }
          if (!same) {
            keys.f.push(s.first + i);
            for (let c = 0; c < D; c++) keys.q.push(src[i * D + c]);
          }
        }
        continue;
      }
      const P = { D, sc: out.sc, tol: G.tol * 0.999, rot: G.rot, cons: G.cons, maxSpan };
      if (G.cons) {
        P.cons = { ...G.cons, over: G.cons.over * 0.999 };
        P.guard = G.maxAbs * 5e-7 + out.sc * 1e-4;
      }
      if (G.cons) P.dirs = E.dirs.subarray(off * 3, (off + s.n) * 3);
      if (G.cons && E.req) P.req = E.req.subarray(off * 3, (off + s.n) * 3);
      if (E.sub) {
        const w = E.subK * D;
        P.subK = E.subK;
        P.sub = E.sub.subarray(off * w, (off + s.n) * w);
        if (G.cons) P.subDirs = E.subDirs.subarray(off * w, (off + s.n) * w);
      }
      fitElement(src, s.n, s.first, P, keys);
    }
    let constant = true;
    for (let i = D; i < keys.q.length && constant; i++) if (keys.q[i] !== keys.q[i % D]) constant = false;
    if (constant) {
      keys.f.length = 1;
      keys.q.length = D;
      if (!E.range) keys.f[0] = 0;
    }
    if (G.dropZero && constant && keys.q.every((v) => v === 0)) continue;
    out.elems.push(e);
    out.counts.push(keys.f.length);
    for (let i = 0; i < keys.f.length; i++) out.f.push(keys.f[i]);
    for (let i = 0; i < keys.q.length; i++) out.q.push(keys.q[i]);
  }
  return out;
}

function predict(q, k0, k, c, D, f) {
  if (k === k0) return 0;
  const p1 = q[(k - 1) * D + c];
  if (k === k0 + 1) return p1;
  const p0 = q[(k - 2) * D + c];
  return p1 + Math.round(((p1 - p0) * (f[k] - f[k - 1])) / (f[k - 1] - f[k - 2]));
}

function predict2(mode, q, k0, k, c, D, f) {
  const p1 = q[(k - 1) * D + c];
  if (mode === 0 || k === k0 + 1) return p1;
  const r = (f[k] - f[k - 1]) / (f[k - 1] - f[k - 2]),
    d = p1 - q[(k - 2) * D + c];
  return p1 + Math.round(d * (mode === 1 ? r : 0.5 * (r < 2 ? r : 2)));
}

function encodeGroupBody(g, mode) {
  const n = g.elems.length,
    D = g.D,
    f = g.f,
    q = g.q;
  const E = new RangeEnc(64);
  E.put(0, n);
  E.put(0, g.f.length);
  let c = 0,
    pe = -1;
  for (let i = 0; i < n; i++) {
    c = bucketOf(E.put(c, g.elems[i] - pe - 1));
    pe = g.elems[i];
  }
  c = 0;
  let pc = 0;
  for (let i = 0; i < n; i++) {
    c = bucketOf(E.put(8 + c, zig(g.counts[i] - pc)));
    pc = g.counts[i];
  }
  let k = 0,
    pk0 = 0,
    pn = 0;
  c = 0;
  for (let i = 0; i < n; i++) {
    const k0 = k,
      cnt = g.counts[i];
    for (let j = 0; j < cnt; j++, k++) {
      const guess = j < pn && (j === 0 || f[pk0 + j] > f[k - 1]) ? f[pk0 + j] : j === 0 ? 0 : f[k - 1] + 1;
      c = bucketOf(E.put((j === 0 ? 16 : 24) + c, zig(f[k] - guess)));
    }
    pk0 = k0;
    pn = cnt;
  }
  const tm = mode & 3,
    spatial = mode >> 2;
  if (g.sc)
    for (let d = 0; d < D; d++) {
      k = 0;
      c = 0;
      let prevFirst = 0;
      pk0 = 0;
      pn = 0;
      for (let i = 0; i < n; i++) {
        const k0 = k,
          cnt = g.counts[i];
        E.put(32, zig(q[k * D + d] - prevFirst));
        prevFirst = q[k * D + d];
        k++;
        for (let j = 1; j < cnt; j++, k++) {
          const pr =
            spatial && j < pn && f[pk0 + j] === f[k] && f[pk0 + j - 1] === f[k - 1]
              ? q[(k - 1) * D + d] + q[(pk0 + j) * D + d] - q[(pk0 + j - 1) * D + d]
              : predict2(tm, q, k0, k, d, D, f);
          c = bucketOf(E.put((j === 1 ? 40 : 48) + c, zig(q[k * D + d] - pr)));
        }
        pk0 = k0;
        pn = cnt;
      }
    }
  return E.done().slice();
}

const F32 = new Float32Array(1),
  I32 = new Int32Array(F32.buffer);
const ordOf = (v) => {
  F32[0] = v;
  const i = I32[0];
  return i < 0 ? -(i & 0x7fffffff) - 1 : i;
};
const valOf = (o) => {
  I32[0] = o < 0 ? (-o - 1) | 0x80000000 : o;
  return F32[0];
};

function writeGroup(W, g) {
  if (!g.sc) {
    const b = encodeGroupBody({ ...g, sc: 1, q: g.q.map(ordOf) }, 0);
    W.u(8);
    W.u(b.length);
    W.bytes(b);
    return;
  }
  let best = null,
    mode = 0;
  const modes = !(g.sc && g.f.length > 2) ? [0] : g.elems.length > 8 ? [0, 1, 2, 5] : [0, 1, 2];
  let probe = g;
  if (g.f.length > 40000 && g.elems.length > 64) {
    probe = { ...g, elems: [], counts: [], f: [], q: [] };
    let k = 0;
    const every = Math.ceil(g.f.length / 20000);
    for (let i = 0; i < g.elems.length; i++) {
      const cnt = g.counts[i];
      if (Math.floor(i / 16) % every === 0) {
        probe.elems.push(g.elems[i]);
        probe.counts.push(cnt);
        for (let j = 0; j < cnt; j++) {
          probe.f.push(g.f[k + j]);
          for (let d = 0; d < g.D; d++) probe.q.push(g.q[(k + j) * g.D + d]);
        }
      }
      k += cnt;
    }
  }
  for (const m of modes) {
    const b = encodeGroupBody(probe, m);
    if (!best || b.length < best.length) {
      best = b;
      mode = m;
    }
  }
  if (probe !== g) best = encodeGroupBody(g, mode);
  W.u(mode);
  W.u(best.length);
  W.bytes(best);
}

function readGroup2(R, meta) {
  const D = meta.D,
    sc = meta.sc,
    mode0 = R.u(),
    len = R.u(),
    exact = mode0 === 8,
    mode = exact ? 0 : mode0;
  if (len > R.b.length - R.n) throw new Error('loadTrack: corrupt data');
  const E = new RangeDec(R.b, R.n, 64);
  R.n += len;
  const n = E.get(0),
    K = E.get(0);
  if (n > 1e8 || K > 5e8 || K < n) throw new Error('loadTrack: corrupt data');
  const elem = new Int32Array(n),
    ks = new Int32Array(n + 1),
    kf = new Int32Array(K),
    kv = new Float32Array(K * D);
  let c = 0,
    pe = -1;
  for (let i = 0; i < n; i++) {
    pe += 1 + E.get(c);
    c = bucketOf(E.nb);
    elem[i] = pe;
  }
  c = 0;
  let pc = 0;
  for (let i = 0; i < n; i++) {
    pc += unzig(E.get(8 + c));
    c = bucketOf(E.nb);
    ks[i + 1] = ks[i] + pc;
  }
  if (ks[n] !== K) throw new Error('loadTrack: corrupt data');
  let pk0 = 0,
    pn = 0;
  c = 0;
  for (let i = 0; i < n; i++) {
    const k0 = ks[i],
      cnt = ks[i + 1] - k0;
    for (let j = 0; j < cnt; j++) {
      const k = k0 + j;
      const guess = j < pn && (j === 0 || kf[pk0 + j] > kf[k - 1]) ? kf[pk0 + j] : j === 0 ? 0 : kf[k - 1] + 1;
      kf[k] = guess + unzig(E.get((j === 0 ? 16 : 24) + c));
      c = bucketOf(E.nb);
    }
    pk0 = k0;
    pn = cnt;
  }
  {
    const q = new Float64Array(K * D);
    const tm = mode & 3,
      spatial = mode >> 2;
    for (let d = 0; d < D; d++) {
      c = 0;
      let prevFirst = 0;
      pk0 = 0;
      pn = 0;
      for (let i = 0; i < n; i++) {
        const k0 = ks[i],
          cnt = ks[i + 1] - k0;
        prevFirst += unzig(E.get(32));
        q[k0 * D + d] = prevFirst;
        kv[k0 * D + d] = exact ? valOf(prevFirst) : prevFirst * sc;
        for (let j = 1; j < cnt; j++) {
          const k = k0 + j,
            o2 = pk0 + j;
          const pr =
            spatial && j < pn && kf[o2] === kf[k] && kf[o2 - 1] === kf[k - 1]
              ? q[(k - 1) * D + d] + q[o2 * D + d] - q[(o2 - 1) * D + d]
              : predict2(tm, q, k0, k, d, D, kf);
          const v = pr + unzig(E.get((j === 1 ? 40 : 48) + c));
          c = bucketOf(E.nb);
          q[k * D + d] = v;
          kv[k * D + d] = exact ? valOf(v) : v * sc;
        }
        pk0 = k0;
        pn = cnt;
      }
    }
  }
  return {
    D,
    n,
    rot: !!meta.rot,
    step: !!meta.step,
    stride: meta.stride || D,
    base: meta.base || 0,
    elem,
    ks,
    kf,
    kv,
    cur: ks.slice(0, n),
  };
}

function readGroup(R, meta, ver) {
  if (ver >= 2) return readGroup2(R, meta);
  const D = meta.D,
    sc = meta.sc,
    n = R.u();
  const elem = new Int32Array(n),
    ks = new Int32Array(n + 1);
  let pe = -1;
  for (let i = 0; i < n; i++) {
    pe = pe + 1 + R.u();
    elem[i] = pe;
  }
  for (let i = 0; i < n; i++) ks[i + 1] = ks[i] + R.u();
  const K = ks[n];
  if (K > R.b.length) throw new Error('loadTrack: corrupt data');
  const kf = new Int32Array(K),
    kv = new Float32Array(K * D);
  for (let i = 0; i < n; i++) for (let k = ks[i]; k < ks[i + 1]; k++) kf[k] = k > ks[i] ? kf[k - 1] + 1 + R.u() : R.u();
  {
    const q = new Float64Array(K * D);
    for (let c = 0; c < D; c++) {
      let prevFirst = 0;
      for (let i = 0; i < n; i++) {
        const k0 = ks[i];
        for (let k = k0; k < ks[i + 1]; k++) {
          const p = k > k0 ? predict(q, k0, k, c, D, kf) : prevFirst;
          const v = p + R.s();
          q[k * D + c] = v;
          kv[k * D + c] = v * sc;
        }
        prevFirst = q[k0 * D + c];
      }
    }
  }
  return {
    D,
    n,
    rot: !!meta.rot,
    base: meta.base || 0,
    stride: meta.stride || D,
    elem,
    ks,
    kf,
    kv,
    cur: ks.slice(0, n),
  };
}

function fillGaps(frames, grid, kind) {
  if (kind !== 'transform') return frames;
  const out = frames.slice();
  let any = frames.find((v) => v);
  for (const s of grid.shots) {
    let last = null;
    for (let i = 0; i < s.n && !last; i++) last = out[s.first + i] || null;
    last = last || any;
    for (let i = 0; i < s.n; i++) {
      if (out[s.first + i]) last = out[s.first + i];
      else out[s.first + i] = last;
    }
  }
  return out;
}

function encodeCollected(col, o) {
  const { grid, chans, subK } = col;
  const W = new ByteWriter();
  const meta = {
    v: 2,
    start: grid.start,
    duration: grid.duration,
    fps: grid.fps,
    shots: grid.shots,
    frames: grid.frames,
    loop: o.loop || false,
    channels: [],
  };
  if (o.meta) meta.meta = o.meta;
  const tolFor = (id, kind) => {
    const T = o.tolerance;
    if (typeof T === 'function') return T(id, kind) ?? 0.0005;
    if (T && typeof T === 'object') return T[id] ?? T[kind] ?? T.default ?? 0.0005;
    return T ?? 0.0005;
  };
  for (const ch of chans.values()) {
    const d = ch.decl;
    let tol = d.tolerance ?? tolFor(ch.id, ch.kind);
    if (tol && typeof tol === 'object') {
      ch.tols = Array.from(tol);
      tol = Math.min(...ch.tols);
    }
    const consOpt = d.conservative ?? o.conservative;
    const penOpt = d.penetration ?? o.penetration;
    const cm = { id: ch.id, kind: ch.kind, len: ch.len, tol, groups: [] };
    if (d.meta !== undefined) cm.meta = d.meta;
    if (d.step) cm.step = 1;
    let extra = null;
    const F = grid.frames;
    const groups = [];
    if (ch.kind === 'offsets') {
      const absolute = d.absolute || d.kind === 'positions' || d.kind === 'points';
      const cons = tol > 0 && !absolute && !d.step ? conservativeSpec(consOpt, tol, penOpt) : null;
      if (absolute) cm.abs = 1;
      const nv = ch.len / 3;
      const slot = new Int32Array(nv).fill(-1);
      let maxAbs = 0;
      const peak = new Float64Array(nv);
      const scan = (rec) => {
        if (!rec) return;
        for (let j = 0; j < rec.idx.length; j++) {
          const x = rec.val[3 * j],
            y = rec.val[3 * j + 1],
            z = rec.val[3 * j + 2],
            l = Math.hypot(x, y, z);
          const v = rec.idx[j];
          if (l > peak[v]) peak[v] = l;
          maxAbs = Math.max(maxAbs, Math.abs(x), Math.abs(y), Math.abs(z));
        }
      };
      if (absolute) ch.frames = fillGaps(ch.frames, grid, 'transform');
      ch.frames.forEach(scan);
      if (ch.req) ch.req.forEach(scan);
      if (ch.subs) ch.subs.forEach(scan);
      const drop = cons ? Math.min(cons.pen, tol) : tol;
      const elems = [];
      for (let v = 0; v < nv; v++)
        if (peak[v] > 0 && (peak[v] > drop * 0.999 || !(tol > 0))) {
          slot[v] = elems.length;
          elems.push(v);
        }
      const gather = (recs, per) => {
        const A = new Float32Array(elems.length * F * per * 3);
        for (let r = 0; r < recs.length; r++) {
          const rec = recs[r];
          if (!rec) continue;
          for (let j = 0; j < rec.idx.length; j++) {
            const s = slot[rec.idx[j]];
            if (s < 0) continue;
            const w = (s * F * per + r) * 3;
            A[w] = rec.val[3 * j];
            A[w + 1] = rec.val[3 * j + 1];
            A[w + 2] = rec.val[3 * j + 2];
          }
        }
        return A;
      };
      const A = gather(ch.frames, 1),
        B = subK ? gather(ch.subs, subK) : null,
        Q = ch.req && cons ? gather(ch.req, 1) : null;
      const normals = d.normals ?? lookup(o.normals, ch.id);
      const G = { D: 3, tol, cons, maxAbs, dropZero: true, step: d.step };
      const g = encodeGroup(
        G,
        grid,
        (v) => {
          const s = slot[v];
          const E = { src: A.subarray(s * F * 3, (s + 1) * F * 3) };
          let fixed = null,
            given = null;
          if (typeof normals === 'function') {
            given = new Float64Array(F * 3);
            for (let f = 0; f < F; f++) {
              const nn = normals(v, gridTime(grid, f));
              if (nn) given.set([nn[0], nn[1], nn[2]], f * 3);
            }
          } else if (normals) fixed = [normals[3 * v], normals[3 * v + 1], normals[3 * v + 2]];
          if (Q) E.req = Q.subarray(s * F * 3, (s + 1) * F * 3);
          if (cons) E.dirs = dirsFor(E.req || E.src, F, fixed, given);
          if (B) {
            E.subK = subK;
            E.sub = B.subarray(s * F * subK * 3, (s + 1) * F * subK * 3);
            if (cons) E.subDirs = dirsFor(E.sub, F * subK, fixed, null);
          }
          return E;
        },
        elems,
        o,
      );
      groups.push(g);
      if (cons) {
        cm.pen = cons.pen;
        cm.over = cons.over;
        if (cons.envelope) cm.envelope = 1;
      }
      if (subK) cm.sub = subK + 1;
    } else if (ch.kind === 'vector') {
      const L = ch.len;
      if (d.hold || d.step) ch.frames = fillGaps(ch.frames, grid, 'transform');
      let maxAbs = 0;
      const A = new Float64Array(L * F);
      for (let f = 0; f < F; f++) {
        const r = ch.frames[f];
        if (r)
          for (let c = 0; c < L; c++) {
            A[c * F + f] = r[c];
            maxAbs = Math.max(maxAbs, Math.abs(r[c]));
          }
      }
      let B = null;
      if (subK) {
        B = new Float64Array(L * F * subK);
        for (let r = 0; r < F * subK; r++) {
          const x = ch.subs[r];
          if (x) for (let c = 0; c < L; c++) B[c * F * subK + r] = x[c];
        }
      }
      const get = (c) => ({
        src: A.subarray(c * F, (c + 1) * F),
        sub: B && B.subarray(c * F * subK, (c + 1) * F * subK),
        subK,
      });
      const all = Array.from({ length: L }, (_, i) => i);
      if (ch.tols) {
        const tc = (c) => ch.tols[c % ch.tols.length];
        for (const t1 of new Set(all.map(tc)))
          groups.push(
            encodeGroup(
              { D: 1, tol: t1, maxAbs, step: d.step },
              grid,
              get,
              all.filter((c) => tc(c) === t1),
              o,
            ),
          );
      } else groups.push(encodeGroup({ D: 1, tol, maxAbs, step: d.step }, grid, get, all, o));
    } else if (ch.kind === 'field') {
      extra = encodeField(ch, cm, groups, grid, tol, o);
    } else if (ch.kind === 'particles') {
      extra = encodeParticles(ch, cm, groups, grid, tol, o);
    } else {
      const fr = fillGaps(ch.frames, grid, 'transform');
      const N = ch.count;
      let scaled = ch.inStride === 10,
        maxAbs = 0,
        maxS = 1;
      const T = new Float64Array(N * F * 3),
        Q = new Float64Array(N * F * 4),
        Sc = new Float64Array(N * F * 3);
      for (let b = 0; b < N; b++)
        for (let f = 0; f < F; f++) {
          const r = fr[f],
            i = b * 10,
            j = b * F + f;
          for (let c = 0; c < 3; c++) {
            T[3 * j + c] = r[i + c];
            Sc[3 * j + c] = r[i + 7 + c];
            maxAbs = Math.max(maxAbs, Math.abs(r[i + c]));
            maxS = Math.max(maxS, Math.abs(r[i + 7 + c]));
            if (Math.abs(r[i + 7 + c] - 1) > 1e-6) scaled = true;
          }
          let sg = 1;
          if (
            f > 0 &&
            r[i + 3] * Q[4 * j - 4] + r[i + 4] * Q[4 * j - 3] + r[i + 5] * Q[4 * j - 2] + r[i + 6] * Q[4 * j - 1] < 0
          )
            sg = -1;
          for (let c = 0; c < 4; c++) Q[4 * j + c] = sg * r[i + 3 + c];
        }
      const radius = d.radius ?? o.radius ?? 0.25;
      const isCorr = d.correction ?? false;
      const cons = tol > 0 && isCorr ? conservativeSpec(consOpt, tol, penOpt) : null;
      const share = d.angleTolerance ? 1 : scaled ? 0.5 : 0.6;
      const angTol = d.angleTolerance ?? o.angleTolerance ?? (tol * (cons ? 0.25 : scaled ? 0.3 : 0.4)) / radius;
      const useSub = subK && N === 1;
      let TS = null,
        QS = null,
        SS = null;
      if (useSub) {
        TS = new Float64Array(F * subK * 3);
        QS = new Float64Array(F * subK * 4);
        SS = new Float64Array(F * subK * 3);
        for (let r = 0; r < F * subK; r++) {
          const f = Math.floor(r / subK),
            x = ch.subs[r] || fr[f];
          TS.set(x.subarray(0, 3), 3 * r);
          SS.set(x.subarray(7, 10), 3 * r);
          QS.set(x.subarray(3, 7), 4 * r);
        }
      }
      const TQ = new Float64Array(ch.req ? F * 3 : 0);
      if (ch.req) for (let f = 0; f < F; f++) if (ch.req[f]) TQ.set(ch.req[f].subarray(0, 3), 3 * f);
      const ttol = tol * share;
      const tcons = cons ? { ...cons, over: cons.over > tol ? cons.over : cons.over * share } : null;
      const ids = Array.from({ length: N }, (_, i) => i),
        per = scaled ? 10 : 7;
      const gt = encodeGroup(
        { D: 3, tol: ttol, cons: tcons, maxAbs, step: d.step },
        grid,
        (b) => {
          const src = T.subarray(b * F * 3, (b + 1) * F * 3),
            req = tcons && ch.req ? TQ : null;
          return {
            src,
            req,
            dirs: tcons && dirsFor(req || src, F, d.normal || null, null),
            sub: TS,
            subK,
            subDirs: tcons && TS ? dirsFor(TS, F * subK, d.normal || null, null) : null,
          };
        },
        ids,
        o,
      );
      const gq = encodeGroup(
        { D: 4, tol: angTol, rot: true, maxAbs: 1, step: d.step },
        grid,
        (b) => ({ src: Q.subarray(b * F * 4, (b + 1) * F * 4), sub: QS, subK }),
        ids,
        o,
      );
      gq.base = 3;
      gt.stride = gq.stride = per;
      groups.push(gt, gq);
      if (scaled) {
        const gs = encodeGroup(
          { D: 3, tol: tol > 0 ? (tol * 0.2) / radius : 0, maxAbs: maxS, step: d.step },
          grid,
          (b) => ({ src: Sc.subarray(b * F * 3, (b + 1) * F * 3), sub: SS, subK }),
          ids,
          o,
        );
        gs.base = 7;
        gs.stride = per;
        groups.push(gs);
      }
      if (isCorr) cm.corr = 1;
      if (d.pivot) cm.pivot = Array.from(d.pivot);
      if (ch.inStride) {
        cm.count = N;
        cm.inStride = ch.inStride;
      }
      cm.len = per * N;
      cm.angTol = angTol;
      cm.radius = radius;
      if (tcons) {
        cm.pen = tcons.pen;
        cm.over = tcons.over;
      }
    }
    if (extra) extra(W);
    for (const g of groups) {
      const gm = { D: g.D, sc: g.sc, rot: g.rot ? 1 : 0, base: g.base || 0 };
      if (g.stride && g.stride !== g.D) gm.stride = g.stride;
      if (g.step) gm.step = 1;
      cm.groups.push(gm);
      writeGroup(W, g);
    }
    meta.channels.push(cm);
  }
  if (o.events && o.events.length) {
    const ev = encodeEvents(o.events.slice().sort((a, b) => a.t - b.t));
    meta.ev = { n: o.events.length, cols: ev.meta };
    ev.write(W);
  }
  const js = new TextEncoder().encode(JSON.stringify(meta));
  const body = W.done();
  const H = new ByteWriter();
  H.u32(TRACK_MAGIC);
  H.u32(js.length);
  H.u32(body.length);
  H.u32((fnv(js, 0, js.length) ^ fnv(body, 0, body.length)) >>> 0);
  H.bytes(js);
  H.bytes(body);
  return H.done();
}

function subActive(grid, f) {
  const s = gridShotOfFrame(grid, f);
  return f < s.first + s.n - 1;
}

export function bake(o) {
  const fps = o.fps ?? 30,
    start = o.start ?? 0;
  if (!(o.duration >= 0) || !Number.isFinite(o.duration)) throw new Error('bake: duration must be finite');
  const grid = makeGrid(start, o.duration, fps, o.cuts);
  const col = createCollector(grid, o);
  for (let f = 0; f < grid.frames; f++) {
    col.add(f, o.sample(gridSampleTime(grid, f), f), false);
    if (col.subK && subActive(grid, f))
      for (let u = 0; u < col.subK; u++)
        col.add(f * col.subK + u, o.sample(gridTimeOfCoord(grid, f + (u + 1) / (col.subK + 1)), f), true);
  }
  return encodeCollected(col, o);
}

function findKey(g, e, x) {
  const kf = g.kf,
    lo0 = g.ks[e],
    hi0 = g.ks[e + 1] - 1;
  let k = g.cur[e];
  if (kf[k] <= x) {
    if (k === hi0 || x < kf[k + 1]) return k;
    if (k + 1 === hi0 || x < kf[k + 2]) return (g.cur[e] = k + 1);
  } else if (k > lo0 && kf[k - 1] <= x) return (g.cur[e] = k - 1);
  let lo = lo0,
    hi = hi0;
  while (lo < hi) {
    const m = (lo + hi + 1) >> 1;
    if (kf[m] <= x) lo = m;
    else hi = m - 1;
  }
  return (g.cur[e] = lo);
}

function prepareGroup(g, frames, bias) {
  const D = g.D,
    n = g.n,
    W = 3 + 2 * D;
  g.lastX = 0;
  g.W = W;
  g.seg = new Float64Array(n * W);
  g.off = new Int32Array(n);
  g.bias = bias || null;
  for (let e = 0; e < n; e++) {
    g.off[e] = g.base + g.elem[e] * (g.stride || D);
    g.seg[e * W] = Infinity;
    g.seg[e * W + 1] = -Infinity;
  }
  if (n >= 256 && frames > 16) {
    const B = Math.max(4, Math.ceil(frames / 128)),
      nb = Math.ceil(frames / B) + 1;
    const cnt = new Int32Array(nb + 1),
      mark = new Int32Array(nb).fill(-1);
    const walk = (fill, list) => {
      mark.fill(-1);
      for (let e = 0; e < n; e++)
        for (let k = g.ks[e]; k < g.ks[e + 1] - 1; k++) {
          let same = true;
          for (let c = 0; c < D; c++)
            if (g.kv[k * D + c] !== g.kv[(k + 1) * D + c]) {
              same = false;
              break;
            }
          if (same) continue;
          const b1 = Math.floor(g.kf[k + 1] / B);
          for (let b = Math.floor(g.kf[k] / B); b <= b1; b++)
            if (mark[b] !== e) {
              mark[b] = e;
              if (fill) list[cnt[b]++] = e;
              else cnt[b + 1]++;
            }
        }
    };
    walk(false);
    for (let b = 0; b < nb; b++) cnt[b + 1] += cnt[b];
    if (cnt[nb] < n * nb * 0.6) {
      const start = cnt.slice(),
        list = new Int32Array(cnt[nb]);
      walk(true, list);
      g.bk = { B, nb, start, list };
    }
  }
  return g;
}

function loadSeg(g, e, x) {
  const k = findKey(g, e, x),
    D = g.D,
    s = e * g.W,
    S = g.seg,
    kv = g.kv,
    a = k * D;
  const last = k === g.ks[e + 1] - 1;
  const f0 = g.kf[k];
  S[s] = f0;
  S[s + 1] = last ? Infinity : g.kf[k + 1];
  const inv = last ? 0 : 1 / (g.kf[k + 1] - f0);
  for (let c = 0; c < D; c++) {
    const b0 = g.bias ? g.bias[g.off[e] + c] : 0;
    const d = last || g.step ? 0 : (kv[a + D + c] - kv[a + c]) * inv;
    S[s + 3 + c] = b0 + kv[a + c];
    S[s + 3 + D + c] = d;
  }
}

function decodeRange(g, x, out, list, i0, i1) {
  const S = g.seg,
    off = g.off;
  if (g.D === 3) {
    for (let i = i0; i < i1; i++) {
      const e = list === null ? i : list[i],
        s = e * 9;
      if (x < S[s] || x >= S[s + 1]) loadSeg(g, e, x);
      const u = x - S[s],
        o = off[e];
      out[o] = S[s + 3] + S[s + 6] * u;
      out[o + 1] = S[s + 4] + S[s + 7] * u;
      out[o + 2] = S[s + 5] + S[s + 8] * u;
    }
  } else {
    for (let i = i0; i < i1; i++) {
      const e = list === null ? i : list[i],
        s = e * 5;
      if (x < S[s] || x >= S[s + 1]) loadSeg(g, e, x);
      out[off[e]] = S[s + 3] + S[s + 4] * (x - S[s]);
    }
  }
}

function decodeDirect(g, x, out) {
  const D = g.D,
    kv = g.kv,
    kf = g.kf,
    ks = g.ks,
    off = g.off,
    bias = g.bias,
    step = g.step;
  for (let e = 0; e < g.n; e++) {
    const k = findKey(g, e, x),
      a = k * D,
      o = off[e],
      f0 = kf[k];
    const flat = step || k === ks[e + 1] - 1,
      inv = flat ? 0 : 1 / (kf[k + 1] - f0),
      u = x - f0;
    for (let c = 0; c < D; c++) {
      const v = (bias ? bias[o + c] : 0) + kv[a + c];
      out[o + c] = v + (flat ? 0 : (kv[a + D + c] - kv[a + c]) * inv) * u;
    }
  }
}

function decodeRot(g, x, out) {
  const kv = g.kv,
    kf = g.kf;
  for (let e = 0; e < g.n; e++) {
    const k = findKey(g, e, x),
      a = k * 4,
      o = g.base + g.elem[e] * (g.stride || 4);
    let qx = kv[a],
      qy = kv[a + 1],
      qz = kv[a + 2],
      qw = kv[a + 3];
    if (k < g.ks[e + 1] - 1 && x !== kf[k] && !g.step) {
      const w = (x - kf[k]) / (kf[k + 1] - kf[k]);
      qx += (kv[a + 4] - qx) * w;
      qy += (kv[a + 5] - qy) * w;
      qz += (kv[a + 6] - qz) * w;
      qw += (kv[a + 7] - qw) * w;
    }
    const l = 1 / Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw);
    out[o] = qx * l;
    out[o + 1] = qy * l;
    out[o + 2] = qz * l;
    out[o + 3] = qw * l;
  }
}

function decodeChannel(ch, x, out, st) {
  const gs = ch.groups;
  if (ch.pivot && out !== ch.trs) {
    decodeChannel(ch, x, ch.trs, null);
    return unpivot(ch.trs, ch.pivot, out);
  }
  for (let i = 0; i < gs.length; i++) {
    const g = gs[i];
    if (g.rot) {
      decodeRot(g, x, out);
      continue;
    }
    const bk = g.bk;
    if (st && bk) {
      const b = Math.min(bk.nb - 1, Math.floor(x / bk.B)),
        p = st[i];
      st[i] = b;
      if (p >= 0 && Math.abs(p - b) <= 2) {
        const lo = p < b ? p : b,
          hi = p < b ? b : p;
        decodeRange(g, x, out, bk.list, bk.start[lo], bk.start[hi + 1]);
        g.lastX = x;
        continue;
      }
    }
    if (Math.abs(x - g.lastX) > 8) decodeDirect(g, x, out);
    else decodeRange(g, x, out, null, 0, g.n);
    g.lastX = x;
  }
  return out;
}

function rotVec(q, o, x, y, z, out, w) {
  const qx = q[o],
    qy = q[o + 1],
    qz = q[o + 2],
    qw = q[o + 3];
  const tx = 2 * (qy * z - qz * y),
    ty = 2 * (qz * x - qx * z),
    tz = 2 * (qx * y - qy * x);
  out[w] = x + qw * tx + (qy * tz - qz * ty);
  out[w + 1] = y + qw * ty + (qz * tx - qx * tz);
  out[w + 2] = z + qw * tz + (qx * ty - qy * tx);
  return out;
}
const PIV = new Float64Array(3);

function unpivot(v, p, out) {
  rotVec(v, 3, p[0], p[1], p[2], PIV, 0);
  for (let c = 0; c < 3; c++) out[c] = v[c] + p[c] - PIV[c];
  for (let c = 3; c < v.length; c++) out[c] = v[c];
  return out;
}
function repivot(v, p) {
  rotVec(v, 3, p[0], p[1], p[2], PIV, 0);
  for (let c = 0; c < 3; c++) v[c] = v[c] - p[c] + PIV[c];
  return v;
}

function buildGpuLayout(ch, o) {
  if (ch.kind !== 'offsets') throw new Error('gpuLayout: only offsets channels have a GPU layout');
  const g = ch.groups[0],
    map = o.map || null,
    V = map ? map.length : ch.len / 3;
  const table = Math.max(1, Math.ceil(V / 2)),
    K = g.kf.length;
  const used = table + K;
  const W = o.width || 2048,
    H = Math.ceil(used / W);
  const data = new Uint32Array(W * H * 4),
    f32 = new Float32Array(data.buffer);
  const put = (v, e) => {
    data[2 * v] = table + g.ks[e];
    data[2 * v + 1] = g.ks[e + 1] - g.ks[e];
  };
  if (map) {
    const slot = new Int32Array(ch.len / 3).fill(-1);
    for (let e = 0; e < g.n; e++) slot[g.elem[e]] = e;
    for (let v = 0; v < V; v++) if (map[v] >= 0 && slot[map[v]] >= 0) put(v, slot[map[v]]);
  } else for (let e = 0; e < g.n; e++) put(g.elem[e], e);
  for (let k = 0; k < K; k++) {
    const t = (table + k) * 4;
    f32[t] = g.kv[3 * k];
    f32[t + 1] = g.kv[3 * k + 1];
    f32[t + 2] = g.kv[3 * k + 2];
    data[t + 3] = g.kf[k];
  }
  return { data, width: W, height: H, texels: used, vertexCount: V, keyCount: K, format: 'rgba32uint' };
}

function freshOut(ch, out) {
  out = out || new Float32Array(ch.len);
  if (ch.baseField) out.set(ch.baseField);
  else out.fill(0, 0, ch.len);
  return out;
}
const memo = (ch) => new Int32Array(ch.groups.length).fill(-1);

export function loadTrack(bytes, opts = {}) {
  const b =
    bytes instanceof Uint8Array
      ? bytes
      : ArrayBuffer.isView(bytes)
        ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
        : new Uint8Array(bytes);
  if (b.length < 16) throw new Error('loadTrack: not a track');
  const R = new ByteReader(b);
  if (R.u32() !== TRACK_MAGIC) throw new Error('loadTrack: not a track');
  const jl = R.u32(),
    bl = R.u32(),
    sum = R.u32();
  if (16 + jl + bl > b.length) throw new Error('loadTrack: truncated data');
  if (opts.verify !== false && (fnv(b, 16, 16 + jl) ^ fnv(b, 16 + jl, 16 + jl + bl)) >>> 0 !== sum)
    throw new Error('loadTrack: checksum mismatch');
  const meta = JSON.parse(new TextDecoder().decode(b.subarray(16, 16 + jl)));
  if (meta.v > 2) throw new Error(`loadTrack: format ${meta.v} is newer than this reader`);
  R.n = 16 + jl;
  const grid = { start: meta.start, duration: meta.duration, fps: meta.fps, shots: meta.shots, frames: meta.frames };
  const chans = new Map();
  for (const cm of meta.channels) {
    const ch = { ...cm, buf: null, st: null, trs: null, active: null, pbuf: null };
    if (ch.kind === 'field') readField(R, ch);
    if (ch.kind === 'particles') readParticles(R, ch, grid);
    ch.groups = cm.groups.map((gm) => readGroup(R, gm, meta.v));
    if (ch.kind !== 'particles') for (const g of ch.groups) if (!g.rot) prepareGroup(g, grid.frames, ch.baseField);
    if (ch.kind === 'offsets' || ch.kind === 'field') ch.active = ch.groups[0].elem;
    if (ch.kind === 'field') {
      ch.slotOf = new Int32Array(ch.len).fill(-1);
      if (ch.groups.length > 1) {
        ch.groupOf = new Uint16Array(ch.len);
        ch.active = Int32Array.from(ch.groups.flatMap((g) => Array.from(g.elem))).sort();
      }
      ch.groups.forEach((g, gi) =>
        g.elem.forEach((i, e) => {
          ch.slotOf[i] = e;
          if (ch.groupOf) ch.groupOf[i] = gi;
        }),
      );
    }
    if (ch.kind === 'transform' || ch.kind === 'vector') ch.trs = new Float64Array(ch.len);
    if (ch.kind === 'transform') ch.per = ch.len / (ch.count || 1);
    chans.set(cm.id, ch);
  }
  const loopOpt = opts.loop ?? meta.loop;
  const spec = loopOpt && grid.duration > 0 ? loopSpec(loopOpt, grid.start, grid.duration) : null;
  const w = { t: 0, cycle: 0 };
  const coord = (t) => gridFrame(grid, spec ? wrapTime(w, t, spec).t : t);
  const own = (ch, x) => {
    if (!ch.buf) {
      ch.buf = freshOut(ch);
      ch.st = memo(ch);
    }
    return decodeChannel(ch, x, ch.buf, ch.st);
  };
  const pbuf = (ch) =>
    ch.pbuf ||
    (ch.pbuf = {
      count: 0,
      stride: ch.parts.stride,
      data: new Float32Array(ch.len),
      ids: new Float64Array(ch.parts.max),
    });
  const M16 = new Float32Array(16),
    T10 = new Float64Array(10);
  function sampleAt(ch, x, out) {
    switch (ch.kind) {
      case 'particles': {
        const pb = pbuf(ch),
          dst = out || pb.data;
        pb.count = decodeParticles(ch, x, dst, out ? null : pb.ids);
        return dst;
      }
      case 'transform':
        if (out !== undefined && out.length === 16 * (ch.count || 1) && out.length !== ch.len)
          return matrices(ch, x, out);
        return out === undefined ? own(ch, x) : decodeChannel(ch, x, out, null);
      case 'vector':
        return out === undefined ? own(ch, x) : decodeChannel(ch, x, out, null);
      default:
        if (out === undefined) return own(ch, x);
        if (ch.baseField) out.set(ch.baseField);
        else if (ch.active.length * 3 < ch.len) out.fill(0, 0, ch.len);
        return decodeChannel(ch, x, out, null);
    }
  }
  function matrices(ch, x, out) {
    const v = decodeChannel(ch, x, ch.trs, null),
      n = ch.count || 1;
    if (n === 1)
      return composeMatrix(ch.pivot ? unpivot(v, ch.pivot, ch.unp || (ch.unp = new Float64Array(ch.len))) : v, out);
    const src = v;
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < ch.per; c++) T10[c] = src[i * ch.per + c];
      if (ch.per === 7) T10[7] = T10[8] = T10[9] = 1;
      out.set(composeMatrix(T10, M16), i * 16);
    }
    return out;
  }
  const events = meta.ev ? decodeEvents(R, meta.ev.cols, meta.ev.n) : [];
  const track = {
    start: grid.start,
    duration: grid.duration,
    end: grid.start + grid.duration,
    fps: grid.fps,
    frames: grid.frames,
    cuts: grid.shots.slice(1).map((s) => s.t0),
    loop: !!spec,
    meta: meta.meta,
    bytes: b.length,
    events,
    ids: [...chans.keys()],
    has: (id) => chans.has(id),
    info(id) {
      const ch = chans.get(id);
      if (!ch) return null;
      const r = {
        id,
        kind: ch.kind,
        length: ch.len,
        tolerance: ch.tol,
        penetration: ch.pen ?? ch.tol,
        overshoot: ch.over ?? ch.tol,
        conservative: ch.pen !== undefined,
        correction: !!ch.corr,
        envelope: !!ch.envelope,
        step: !!ch.step,
        absolute: !!ch.abs,
        angleTolerance: ch.angTol,
        radius: ch.radius,
        active: ch.active,
        keys: ch.groups.reduce((s, g) => s + g.kf.length, 0),
        meta: ch.meta,
      };
      if (ch.kind === 'transform') {
        r.count = ch.count || 1;
        r.stride = ch.per;
        r.sourceStride = ch.inStride || 0;
        if (ch.pivot) r.pivot = ch.pivot;
      }
      if (ch.field)
        Object.assign(r, {
          nx: ch.field.nx,
          nz: ch.field.nz,
          comps: ch.field.comps,
          cell: ch.field.cx === ch.field.cz ? ch.field.cx : [ch.field.cx, ch.field.cz],
          origin: ch.field.origin.slice(),
        });
      if (ch.parts)
        Object.assign(r, {
          stride: ch.parts.stride,
          maxCount: ch.parts.max,
          lives: ch.parts.lives,
          layout: ch.parts.layout,
          split: !!ch.parts.split,
          idKey: typeof ch.parts.split === 'string' ? ch.parts.split : undefined,
          attrTolerance: ch.parts.attrTol,
        });
      return r;
    },
    sample(t, id, out) {
      const ch = chans.get(id);
      return ch ? sampleAt(ch, coord(t), out) : null;
    },
    value(t, id) {
      const ch = chans.get(id);
      if (!ch) return NaN;
      return ch.trs && !ch.pivot ? decodeChannel(ch, coord(t), ch.trs, null)[0] : sampleAt(ch, coord(t))[0];
    },
    matrix(t, id, out) {
      const ch = chans.get(id);
      return ch ? matrices(ch, coord(t), out || new Float32Array(16 * (ch.count || 1))) : null;
    },
    apply(t, id, base, out = base) {
      const ch = chans.get(id);
      if (out !== base) out.set(base);
      if (!ch) return out;
      const d = own(ch, coord(t)),
        act = ch.active;
      for (let i = 0; i < act.length; i++) {
        const o = act[i] * 3;
        out[o] += d[o];
        out[o + 1] += d[o + 1];
        out[o + 2] += d[o + 2];
      }
      return out;
    },
    bind(id, out) {
      const ch = chans.get(id);
      if (!ch) return null;
      if (ch.kind === 'particles') {
        const pb = {
          count: 0,
          stride: ch.parts.stride,
          data: out || new Float32Array(ch.len),
          ids: new Float64Array(ch.parts.max),
        };
        const fn = (t) => {
          pb.count = decodeParticles(ch, coord(t), pb.data, pb.ids);
          return pb;
        };
        fn.out = pb;
        return fn;
      }
      out = freshOut(ch, out);
      const st = memo(ch);
      const fn = (t) => decodeChannel(ch, coord(t), out, st);
      fn.out = out;
      return fn;
    },
    particles(t, id, into) {
      const ch = chans.get(id);
      if (!ch || !ch.P) return null;
      const pb = into || pbuf(ch);
      pb.count = decodeParticles(ch, coord(t), pb.data, pb.ids || null);
      return pb;
    },
    lives(id) {
      const ch = chans.get(id);
      if (!ch || !ch.P) return null;
      const P = ch.P,
        g = ch.groups[0],
        out = [];
      for (let i = 0; i < P.n; i++) {
        const a = g.ks[i],
          b = g.ks[i + 1] - 1,
          at = (k) => [g.kv[3 * k], g.kv[3 * k + 1], g.kv[3 * k + 2]];
        const p0 = at(a),
          t0 = gridTime(grid, P.f0[i]);
        let v0 = [0, 0, 0];
        if (b > a) {
          const p = at(a + 1),
            h = gridTime(grid, g.kf[a + 1]) - t0;
          v0 = p.map((x, c) => (x - p0[c]) / h);
        }
        out.push({ id: P.id[i], t0, t1: gridTime(grid, P.f1[i]), p0, v0, p1: at(b) });
      }
      return out;
    },
    count(t, id) {
      const ch = chans.get(id);
      return ch && ch.P ? track.particles(t, id).count : ch ? ch.count || 0 : 0;
    },
    fieldAt(t, id, x, z, c = 0) {
      const ch = chans.get(id);
      return ch && ch.field ? fieldAt(ch, coord(t), x, z, c) : NaN;
    },
    surface(id) {
      const ch = chans.get(id);
      if (!ch || !ch.field) return null;
      const f = ch.field,
        s = track.bind(id),
        e = 1 / grid.fps;
      const height = (x, z, t) => fieldAt(ch, coord(t), x, z, 0);
      return {
        nx: f.nx,
        nz: f.nz,
        cell: [f.cx, f.cz],
        origin: f.origin.slice(),
        level: f.level ?? f.origin[1],
        heights: s.out,
        update: (t) => s(t),
        height,
        at: (x, z, t, c = 0) => fieldAt(ch, coord(t), x, z, c),
        normal(x, z, t, out = [0, 1, 0]) {
          const gx = (height(x + f.cx, z, t) - height(x - f.cx, z, t)) / (2 * f.cx),
            gz = (height(x, z + f.cz, t) - height(x, z - f.cz, t)) / (2 * f.cz);
          const l = 1 / Math.sqrt(gx * gx + 1 + gz * gz);
          out[0] = -gx * l;
          out[1] = l;
          out[2] = -gz * l;
          return out;
        },
        velocity(x, y, z, t, out = [0, 0, 0]) {
          out[0] = 0;
          out[2] = 0;
          out[1] = (height(x, z, t + e) - height(x, z, t - e)) / (2 * e);
          return out;
        },
      };
    },
    eventsBetween(t0, t1, type) {
      return events.filter((e) => e.t >= t0 && e.t < t1 && (type === undefined || e.type === type));
    },
    frameAt: coord,
    timeOf: (f) => gridTime(grid, f),
    gpuLayout(id, o = {}) {
      const ch = chans.get(id);
      return ch ? buildGpuLayout(ch, o) : null;
    },
  };
  return track;
}

const RC_TOP = 16777216;

function rcProbs(nctx) {
  return new Uint16Array(nctx * 64 + 64 * 8).fill(1024);
}

class RangeEnc {
  constructor(nctx) {
    this.p = rcProbs(nctx);
    this.nctx = nctx;
    this.low = 0;
    this.range = 0xffffffff;
    this.cache = 0;
    this.csize = 1;
    this.out = new ByteWriter();
  }
  shift() {
    const lo = this.low;
    if (lo < 0xff000000 || lo > 0xffffffff) {
      const carry = lo > 0xffffffff ? 1 : 0;
      let c = this.cache;
      this.out.room(this.csize + 1);
      do {
        this.out.b[this.out.n++] = (c + carry) & 255;
        c = 255;
      } while (--this.csize !== 0);
      this.cache = Math.floor(lo / 16777216) & 255;
    }
    this.csize++;
    this.low = (lo % 16777216) * 256;
  }
  bit(i, b) {
    const p = this.p[i],
      bound = (this.range >>> 11) * p;
    if (b === 0) {
      this.range = bound;
      this.p[i] = p + ((2048 - p) >> 5);
    } else {
      this.low += bound;
      this.range -= bound;
      this.p[i] = p - (p >> 5);
    }
    while (this.range < RC_TOP) {
      this.range = (this.range * 256) >>> 0;
      this.shift();
    }
  }
  raw(b) {
    this.range = this.range >>> 1;
    if (b) this.low += this.range;
    while (this.range < RC_TOP) {
      this.range = (this.range * 256) >>> 0;
      this.shift();
    }
  }
  put(ctx, v) {
    if (!(v >= 0)) throw new Error('bake: invalid value');
    let n;
    if (v < 4294967296) n = 32 - Math.clz32(v);
    else {
      n = 32;
      while (2 ** n <= v) n++;
    }
    const base = ctx * 64;
    let node = 1;
    for (let i = 5; i >= 0; i--) {
      const b = (n >> i) & 1;
      this.bit(base + node, b);
      node = node * 2 + b;
    }
    const mb = this.nctx * 64 + n * 8;
    let m = 1;
    for (let i = n - 2, j = 0; i >= 0; i--, j++) {
      const b = i < 31 ? (v >>> i) & 1 : Math.floor(v / 2 ** i) % 2;
      if (j < 3) {
        this.bit(mb + m, b);
        m = m * 2 + b;
      } else this.raw(b);
    }
    return n;
  }
  done() {
    for (let i = 0; i < 5; i++) this.shift();
    return this.out.b.subarray(1, this.out.n);
  }
}

class RangeDec {
  constructor(bytes, pos, nctx) {
    this.p = rcProbs(nctx);
    this.nctx = nctx;
    this.b = bytes;
    this.pos = pos;
    this.range = 0xffffffff;
    this.code = 0;
    this.nb = 0;
    for (let i = 0; i < 4; i++) this.code = this.code * 256 + (bytes[this.pos++] || 0);
  }
  get(ctx) {
    const P = this.p,
      B = this.b,
      base = ctx * 64;
    let range = this.range,
      code = this.code,
      pos = this.pos,
      node = 1;
    for (let i = 0; i < 6; i++) {
      const k = base + node,
        p = P[k],
        bound = (range >>> 11) * p;
      if (code < bound) {
        range = bound;
        P[k] = p + ((2048 - p) >> 5);
        node = node * 2;
      } else {
        code -= bound;
        range -= bound;
        P[k] = p - (p >> 5);
        node = node * 2 + 1;
      }
      if (range < RC_TOP) {
        range *= 256;
        code = code * 256 + (pos < B.length ? B[pos] : 0);
        pos++;
      }
    }
    const n = node - 64;
    let v = n === 0 ? 0 : 1,
      m = 1;
    const mb = this.nctx * 64 + n * 8;
    for (let j = 0; j < n - 1; j++) {
      let b;
      if (j < 3) {
        const k = mb + m,
          p = P[k],
          bound = (range >>> 11) * p;
        if (code < bound) {
          range = bound;
          P[k] = p + ((2048 - p) >> 5);
          b = 0;
        } else {
          code -= bound;
          range -= bound;
          P[k] = p - (p >> 5);
          b = 1;
        }
        m = m * 2 + b;
      } else {
        range = range >>> 1;
        b = 0;
        if (code >= range) {
          code -= range;
          b = 1;
        }
      }
      if (range < RC_TOP) {
        range *= 256;
        code = code * 256 + (pos < B.length ? B[pos] : 0);
        pos++;
      }
      v = v * 2 + b;
    }
    this.range = range;
    this.code = code;
    this.pos = pos;
    this.nb = n;
    return v;
  }
}

const zig = (v) => (v < 0 ? -2 * v - 1 : 2 * v);
const unzig = (v) => (v % 2 ? -(v + 1) / 2 : v / 2);
const bucketOf = (nb) => (nb > 7 ? 7 : nb);

function packInts(vals, W) {
  const E = new RangeEnc(8);
  let c = 0;
  for (let i = 0; i < vals.length; i++) c = bucketOf(E.put(c, vals[i]));
  const b = E.done();
  W.u(vals.length);
  W.u(b.length);
  W.bytes(b);
}
function unpackInts(R) {
  const n = R.u(),
    len = R.u();
  if (len > R.b.length - R.n || n > 5e8) throw new Error('loadTrack: corrupt data');
  const D = new RangeDec(R.b, R.n, 8),
    out = new Float64Array(n);
  let c = 0;
  for (let i = 0; i < n; i++) {
    out[i] = D.get(c);
    c = bucketOf(D.nb);
  }
  R.n += len;
  return out;
}

function initField(ch, raw, v) {
  const d = ch.decl,
    src = raw.heights || v;
  const nx = d.nx ?? d.width,
    nz = d.nz ?? d.ny ?? d.height;
  if (!(nx > 0 && nz > 0)) throw new Error(`bake: field ${ch.id} needs nx and nz`);
  const comps = d.comps ?? d.components ?? src.length / (nx * nz);
  if (!(comps >= 1) || comps % 1 || src.length !== nx * nz * comps)
    throw new Error(`bake: field ${ch.id} has ${src.length} values for ${nx}x${nz}`);
  const cell = d.cell ?? d.dx ?? d.spacing ?? 1;
  let origin = d.origin ? Array.from(d.origin) : [d.x0 ?? 0, 0, d.z0 ?? 0];
  if (origin.length === 2) origin = [origin[0], 0, origin[1]];
  ch.field = {
    nx,
    nz,
    comps,
    cx: typeof cell === 'number' ? cell : cell[0],
    cz: typeof cell === 'number' ? cell : cell[cell.length - 1],
    origin,
  };
  if (d.centered) {
    origin[0] += ch.field.cx / 2;
    origin[2] += ch.field.cz / 2;
  }
  if (d.filter === 'bilinear' || (d.centered && !d.filter)) ch.field.bil = 1;
  if (d.level !== undefined) ch.field.level = d.level;
  ch.len = nx * nz * comps;
  ch.first = Float32Array.from(src);
  ch.state = Float32Array.from(src);
  ch.order = [];
}

function collectField(ch, f, raw, v) {
  const src = raw.heights || v;
  if (src.length !== ch.len) throw new Error(`bake: size of field ${ch.id} changed`);
  const st = ch.state;
  let n = 0;
  for (let i = 0; i < st.length; i++) if (src[i] !== st[i]) n++;
  const idx = new Int32Array(n),
    val = new Float32Array(n);
  if (n)
    for (let i = 0, j = 0; i < st.length; i++)
      if (src[i] !== st[i]) {
        if (!Number.isFinite(src[i])) throw new Error(`bake: non-finite value in field ${ch.id}`);
        idx[j] = i;
        val[j++] = st[i] = src[i];
      }
  ch.order.push(f);
  return { idx, val };
}

function fieldPredict(q, i, row, C) {
  const x = i % row;
  const l = x >= C,
    u = i >= row;
  if (l && u) {
    const a = q[i - C],
      b = q[i - row],
      c = q[i - row - C];
    const mx = a > b ? a : b,
      mn = a > b ? b : a;
    return c >= mx ? mn : c <= mn ? mx : a + b - c;
  }
  return l ? q[i - C] : u ? q[i - row] : 0;
}

function encodeField(ch, cm, groups, grid, tol, o) {
  const { nx, comps: C } = ch.field,
    L = ch.len,
    F = grid.frames,
    row = nx * C;
  let maxAbs = 0;
  for (let i = 0; i < L; i++) {
    const a = Math.abs(ch.first[i]);
    if (!(a < Infinity)) throw new Error(`bake: non-finite value in field ${ch.id}`);
    if (a > maxAbs) maxAbs = a;
  }
  const slot = new Int32Array(L).fill(-1),
    cells = [];
  for (const f of ch.order) {
    const r = ch.frames[f];
    for (let j = 0; j < r.idx.length; j++) {
      const i = r.idx[j];
      if (slot[i] < 0) {
        slot[i] = cells.length;
        cells.push(i);
      }
      const a = Math.abs(r.val[j]);
      if (a > maxAbs) maxAbs = a;
    }
  }
  const hist = cells.map(() => []);
  for (const f of ch.order) {
    const r = ch.frames[f];
    for (let j = 0; j < r.idx.length; j++) hist[slot[r.idx[j]]].push(f, r.val[j]);
  }
  const tols = ch.tols;
  if (tols) {
    const pos = tols.filter((t) => t > 0);
    tol = pos.length === tols.length ? Math.min(...pos) : 0;
    cm.tol = tol;
  }
  const lossless = !(tol > 0);
  const sc = lossless ? 0 : chooseScale(tol, 1, maxAbs, null);
  const base = new Float64Array(L);
  for (let i = 0; i < L; i++) base[i] = lossless ? ch.first[i] : Math.round(ch.first[i] / sc);
  cm.field = { ...ch.field, sc };
  cells.sort((a, b) => a - b);
  const series = new Float64Array(F);
  const get = (i) => {
    const h = hist[slot[i]],
      b0 = lossless ? base[i] : Math.fround(base[i] * sc);
    let cur = ch.first[i],
      k = 0;
    for (let f = 0; f < F; f++) {
      while (k < h.length && h[k] <= f) {
        cur = h[k + 1];
        k += 2;
      }
      series[f] = cur - b0;
    }
    return { src: series };
  };
  if (tols && !lossless) {
    for (let c = 0; c < C; c++) {
      const tc = tols[c % tols.length],
        mult = Math.max(1, Math.floor(tc / tol));
      groups.push(
        encodeGroup(
          { D: 1, tol: tc, maxAbs, sc: sc * mult, dropZero: true, step: ch.decl.step },
          grid,
          get,
          cells.filter((i) => i % C === c),
          o,
        ),
      );
    }
  } else groups.push(encodeGroup({ D: 1, tol, maxAbs, sc, dropZero: true, step: ch.decl.step }, grid, get, cells, o));
  return (W) => {
    if (lossless) {
      for (let i = 0; i < L; i++) W.f32(base[i]);
      return;
    }
    const r = new Float64Array(L);
    for (let i = 0; i < L; i++) r[i] = zig(base[i] - fieldPredict(base, i, row, C));
    packInts(r, W);
  };
}

function readField(R, ch) {
  const { nx, comps: C, sc } = ch.field,
    L = ch.len,
    base = new Float32Array(L);
  if (!sc) for (let i = 0; i < L; i++) base[i] = R.f32();
  else {
    const r = unpackInts(R),
      q = new Float64Array(L);
    for (let i = 0; i < L; i++) {
      q[i] = unzig(r[i]) + fieldPredict(q, i, nx * C, C);
      base[i] = q[i] * sc;
    }
  }
  ch.baseField = base;
}

function cellValue(ch, i, x) {
  const e = ch.slotOf[i];
  if (e < 0) return ch.baseField[i];
  const g = ch.groups[ch.groupOf ? ch.groupOf[i] : 0];
  const s = e * 5,
    S = g.seg;
  if (x < S[s] || x >= S[s + 1]) loadSeg(g, e, x);
  return Math.fround(S[s + 3] + S[s + 4] * (x - S[s]));
}

function fieldAt(ch, fr, x, z, c) {
  const { nx, nz, cx, cz, origin, comps: C } = ch.field;
  let fx = (x - origin[0]) / cx,
    fz = (z - origin[2]) / cz;
  fx = fx < 0 ? 0 : fx > nx - 1 ? nx - 1 : fx;
  fz = fz < 0 ? 0 : fz > nz - 1 ? nz - 1 : fz;
  const i = Math.max(0, Math.min(Math.floor(fx), nx - 2)),
    j = Math.max(0, Math.min(Math.floor(fz), nz - 2));
  const u = fx - i,
    v = fz - j,
    di = nx > 1 ? 1 : 0,
    dj = nz > 1 ? nx : 0,
    k = j * nx + i;
  const h00 = cellValue(ch, k * C + c, fr),
    h10 = cellValue(ch, (k + di) * C + c, fr),
    h01 = cellValue(ch, (k + dj) * C + c, fr),
    h11 = cellValue(ch, (k + di + dj) * C + c, fr);
  if (ch.field.bil) return (C === 1 ? origin[1] : 0) + (h00 + (h10 - h00) * u) * (1 - v) + (h01 + (h11 - h01) * u) * v;
  if (C === 1)
    return origin[1] + (u >= v ? h00 + (h10 - h00) * u + (h11 - h10) * v : h00 + (h11 - h01) * u + (h01 - h00) * v);
  return (h00 + (h10 - h00) * u) * (1 - v) + (h01 + (h11 - h01) * u) * v;
}

function initParticles(ch, raw, v) {
  const d = ch.decl,
    inl = raw.length === undefined;
  let stride = d.stride;
  if (!stride) {
    if (inl && raw.positions)
      stride = 3 + (raw.attributes ? (raw.attrStride ?? (raw.count ? raw.attributes.length / raw.count : 0)) : 0);
    else if (inl && raw.count > 0 && v.length !== undefined) stride = v.length / raw.count;
    else if (inl && raw.ids && raw.ids.length && v.length !== undefined) stride = v.length / raw.ids.length;
    else stride = 3;
  }
  ch.stride = stride;
  ch.maxCount = 0;
  ch.hasIds = false;
  ch.pendingStride = !d.stride && inl && !(raw.count > 0) && !(raw.ids && raw.ids.length);
}

function collectParticles(ch, raw, v) {
  const inl = raw.length === undefined;
  if (ch.pendingStride) {
    const n = raw.count ?? (raw.ids ? raw.ids.length : 0);
    if (n > 0) {
      ch.stride = raw.positions
        ? 3 + (raw.attributes ? (raw.attrStride ?? raw.attributes.length / n) : 0)
        : v.length / n;
      ch.pendingStride = false;
    }
  }
  const S = ch.stride;
  if (!(S >= 3) || S % 1) throw new Error(`bake: particles ${ch.id} need a stride of at least 3`);
  let n, data;
  if (inl && raw.positions) {
    n = raw.count ?? raw.positions.length / 3;
    data = new Float32Array(n * S);
    const A = S - 3;
    for (let i = 0; i < n; i++) {
      data[i * S] = raw.positions[3 * i];
      data[i * S + 1] = raw.positions[3 * i + 1];
      data[i * S + 2] = raw.positions[3 * i + 2];
      for (let c = 0; c < A; c++) data[i * S + 3 + c] = raw.attributes[i * A + c];
    }
  } else {
    n = inl && raw.count !== undefined ? raw.count : inl && raw.ids ? raw.ids.length : v.length / S;
    if (n % 1) throw new Error(`bake: particles ${ch.id}: ${v.length} values is not a multiple of stride ${S}`);
    data = Float32Array.from(n * S === v.length ? v : Array.prototype.slice.call(v, 0, n * S));
  }
  for (let i = 0; i < data.length; i++)
    if (!Number.isFinite(data[i])) throw new Error(`bake: non-finite particle value in ${ch.id}`);
  let ids = null;
  const src = inl ? raw.ids : null;
  if (src) {
    ids = new Float64Array(n);
    for (let i = 0; i < n; i++) ids[i] = src[i];
    ch.hasIds = true;
  } else if (ch.decl.idIndex !== undefined) {
    ids = new Float64Array(n);
    for (let i = 0; i < n; i++) ids[i] = data[i * S + ch.decl.idIndex];
    ch.hasIds = true;
  }
  if (ids)
    for (let i = 0; i < n; i++)
      if (!Number.isInteger(ids[i])) throw new Error(`bake: particle ids of ${ch.id} must be integers`);
  if (n > ch.maxCount) ch.maxCount = n;
  return { n, data, ids };
}

function linkParticles(ch, grid) {
  const S = ch.stride,
    d = ch.decl,
    lives = [];
  const mode = ch.hasIds ? 'id' : d.link || 'nearest';
  const hint = layoutHint(d.layout);
  for (const s of grid.shots) {
    let open = [];
    let byId = new Map();
    for (let f = s.first; f < s.first + s.n; f++) {
      const r = ch.frames[f],
        n = r ? r.n : 0;
      const match = new Int32Array(n).fill(-1);
      if (mode === 'id') {
        if (n && !r.ids) throw new Error(`bake: particles ${ch.id} mix frames with and without ids`);
        for (let i = 0; i < n; i++) {
          const j = byId.get(r.ids[i]);
          if (j !== undefined) {
            match[i] = j;
            byId.delete(r.ids[i]);
          }
        }
      } else if (mode === 'index') {
        for (let i = 0; i < Math.min(n, open.length); i++) match[i] = i;
      } else if (n && open.length)
        matchNearest(open, r.data, n, S, match, d.maxJump, hint, gridTime(grid, f) - gridTime(grid, f - 1));
      const next = new Array(n);
      byId = new Map();
      for (let i = 0; i < n; i++) {
        let L = match[i] >= 0 ? open[match[i]] : null;
        if (!L) {
          L = { f0: f, id: r.ids ? r.ids[i] : lives.length, v: [], end: s.first + s.n - 1 };
          lives.push(L);
        }
        for (let c = 0; c < S; c++) L.v.push(r.data[i * S + c]);
        next[i] = L;
        if (r.ids) byId.set(r.ids[i], i);
      }
      open = next;
    }
  }
  return lives;
}

function layoutHint(layout) {
  const h = { vel: -1, age: -1, sig: [] };
  if (Array.isArray(layout))
    for (const [name, off, w] of layout) {
      const k = String(name).split('.').pop();
      if (/^(vel|velocity)$/.test(k) && w === 3) h.vel = off;
      else if (k === 'age' && w === 1) h.age = off;
      else if (/^(kind|type)$/.test(k) && w === 1) h.sig.push(off);
    }
  return h;
}

function matchNearest(open, data, n, S, match, maxJump, hint, dt) {
  const m = open.length,
    P = new Float64Array(m * 3),
    young = new Uint8Array(m);
  let speed = 0,
    top = 0,
    moving = 0;
  const V = hint ? hint.vel : -1,
    A = hint ? hint.age : -1;
  for (let j = 0; j < m; j++) {
    const v = open[j].v,
      k = v.length - S;
    if (V >= 0) {
      for (let c = 0; c < 3; c++) P[3 * j + c] = v[k + c] + v[k + V + c] * dt;
      const sp = Math.hypot(v[k + V], v[k + V + 1], v[k + V + 2]) * dt;
      speed += sp;
      if (sp > top) top = sp;
      moving++;
    } else if (k >= S) {
      for (let c = 0; c < 3; c++) P[3 * j + c] = 2 * v[k + c] - v[k - S + c];
      const sp = Math.hypot(v[k] - v[k - S], v[k + 1] - v[k - S + 1], v[k + 2] - v[k - S + 2]);
      speed += sp;
      if (sp > top) top = sp;
      moving++;
    } else {
      young[j] = 1;
      for (let c = 0; c < 3; c++) P[3 * j + c] = v[k + c];
    }
  }
  let R = maxJump;
  if (R === undefined) {
    let est = moving ? Math.max((3 * speed) / moving, 1.5 * top) : 0;
    if (!moving) {
      const ds = [];
      for (let i = 0; i < Math.min(n, m); i += Math.max(1, (n / 64) | 0))
        ds.push(Math.hypot(data[i * S] - P[3 * i], data[i * S + 1] - P[3 * i + 1], data[i * S + 2] - P[3 * i + 2]));
      ds.sort((a, b) => a - b);
      est = 2.5 * (ds[Math.floor(ds.length * 0.75)] || 0);
    }
    R = Math.max(est, 0.05);
  }
  const dist = (i, j) => {
    const o = i * S;
    if (A >= 0 || (hint && hint.sig.length)) {
      const v = open[j].v,
        k = v.length - S;
      if (A >= 0 && Math.abs(data[o + A] - v[k + A] - dt) > 0.25 * dt + 1e-4) return Infinity;
      for (const c of hint.sig) if (data[o + c] !== v[k + c]) return Infinity;
    }
    return Math.hypot(P[3 * j] - data[o], P[3 * j + 1] - data[o + 1], P[3 * j + 2] - data[o + 2]);
  };
  if (A >= 0 && maxJump === undefined) R = Math.max(R, 9.81 * dt * dt * 2);
  {
    const tight = maxJump ?? (A >= 0 ? R : Math.max(moving ? 0.75 * (speed / moving) + 1e-4 : R, 1e-3));
    let i = 0,
      j = 0,
      hit = 0;
    const lim = (jj) => (young[jj] ? R : tight);
    while (i < n && j < m) {
      if (dist(i, j) <= lim(j)) {
        match[i++] = j++;
        hit++;
        continue;
      }
      let adv = 0;
      for (let g = 1; g <= (A >= 0 ? 256 : 32) && !adv; g++) {
        if (j + g < m && dist(i, j + g) <= lim(j + g)) {
          j += g;
          adv = 1;
        } else if (i + g < n && dist(i + g, j) <= lim(j)) {
          i += g;
          adv = 1;
        }
      }
      if (!adv) break;
    }
    if (hit >= 0.9 * Math.min(n, m) || (j === m && hit > 0 && i === n)) return;
    if (j === m || (i === n && hit >= 0.5 * Math.min(n, m))) return;
    match.fill(-1);
  }
  const cellKey = (x, y, z) => hash32(Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791));
  const gridH = new Map();
  for (let j = 0; j < m; j++) {
    const key = cellKey(Math.floor(P[3 * j] / R), Math.floor(P[3 * j + 1] / R), Math.floor(P[3 * j + 2] / R));
    const l = gridH.get(key);
    if (l) l.push(j);
    else gridH.set(key, [j]);
  }
  const pairs = [];
  for (let i = 0; i < n; i++) {
    const cx = Math.floor(data[i * S] / R),
      cy = Math.floor(data[i * S + 1] / R),
      cz = Math.floor(data[i * S + 2] / R);
    const best = [];
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (let c = -1; c <= 1; c++) {
          const l = gridH.get(cellKey(cx + a, cy + b, cz + c));
          if (!l) continue;
          for (const j of l) {
            const dd = dist(i, j);
            if (dd <= R) best.push([dd, i, j]);
          }
        }
    if (best.length > 4) {
      best.sort((p, q) => p[0] - q[0] || p[2] - q[2]);
      best.length = 4;
    }
    for (const p of best) pairs.push(p);
  }
  pairs.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  const used = new Uint8Array(m);
  for (const [, i, j] of pairs)
    if (match[i] < 0 && !used[j]) {
      match[i] = j;
      used[j] = 1;
    }
}

function encodeParticles(ch, cm, groups, grid, tol, o) {
  const S = ch.stride,
    d = ch.decl;
  const lives = linkParticles(ch, grid);
  let maxAbs = 0;
  for (const L of lives) {
    L.n = L.v.length / S;
    L.a = Float64Array.from(L.v);
    L.v = null;
    L.range = [{ first: L.f0, n: L.n }];
    for (let i = 0; i < L.n; i++) for (let c = 0; c < 3; c++) maxAbs = Math.max(maxAbs, Math.abs(L.a[i * S + c]));
  }
  const ids = lives.map((_, i) => i);
  const pick = (L, c0, D) => {
    const out = new Float64Array(L.n * D);
    for (let i = 0; i < L.n; i++) for (let c = 0; c < D; c++) out[i * D + c] = L.a[i * S + c0 + c];
    return out;
  };
  const po = { ...o, maxSpan: o.maxSpan ?? 60 };
  const gp = encodeGroup(
    { D: 3, tol, maxAbs },
    grid,
    (i) => ({ src: pick(lives[i], 0, 3), range: lives[i].range }),
    ids,
    po,
  );
  gp.stride = S;
  groups.push(gp);
  const attrTol = [];
  for (let c = 3; c < S; c++) {
    let ma = 0,
      ints = true,
      sum = 0,
      cnt = 0;
    for (const L of lives)
      for (let i = 0; i < L.n; i++) {
        const v = L.a[i * S + c],
          a = Math.abs(v);
        if (a > ma) ma = a;
        sum += a;
        cnt++;
        if (ints && v !== Math.round(v)) ints = false;
      }
    const given = d.attrTolerance && typeof d.attrTolerance === 'object' ? d.attrTolerance[c - 3] : d.attrTolerance;
    const discrete = c === d.idIndex || (given === undefined && ints && ma < 4096);
    const at = given ?? (discrete ? 0 : Math.max((cnt ? sum / cnt : 0) * (d.attrRelative ?? 0.01), ma * 1e-5));
    attrTol.push(tol > 0 ? at : 0);
    const g = encodeGroup(
      { D: 1, tol: tol > 0 ? at : 0, maxAbs: ma, step: discrete },
      grid,
      (i) => ({ src: pick(lives[i], c, 1), range: lives[i].range }),
      ids,
      po,
    );
    g.base = c;
    g.stride = S;
    groups.push(g);
  }
  cm.len = ch.maxCount * S;
  cm.parts = {
    stride: S,
    max: ch.maxCount,
    lives: lives.length,
    ids: ch.hasIds ? 1 : 0,
    tail: d.tail === 'hold' ? 0 : 1,
  };
  if (d.layout) cm.parts.layout = d.layout;
  if (d.split) cm.parts.split = d.split === true ? 1 : d.split;
  if (attrTol.length) cm.parts.attrTol = attrTol;
  return (W) => {
    const a = [],
      b = [],
      c = [];
    let pf = 0,
      pid = 0;
    for (const L of lives) {
      a.push(L.f0 - pf);
      pf = L.f0;
      b.push(L.n - 1);
      if (ch.hasIds) {
        c.push(zig(L.id - pid));
        pid = L.id;
      }
    }
    packInts(a, W);
    packInts(b, W);
    if (ch.hasIds) packInts(c, W);
  };
}

function readParticles(R, ch, grid) {
  const a = unpackInts(R),
    b = unpackInts(R),
    c = ch.parts.ids ? unpackInts(R) : null,
    n = a.length;
  const f0 = new Int32Array(n),
    f1 = new Int32Array(n),
    lim = new Int32Array(n),
    id = new Float64Array(n);
  let pf = 0,
    pid = 0;
  for (let i = 0; i < n; i++) {
    pf += a[i];
    f0[i] = pf;
    f1[i] = pf + b[i];
    const s = gridShotOfFrame(grid, pf);
    lim[i] = s.first + s.n - 1;
    if (c) {
      pid += unzig(c[i]);
      id[i] = pid;
    } else id[i] = i;
  }
  const B = Math.max(2, Math.ceil(grid.frames / 256)),
    nb = Math.ceil(grid.frames / B) + 1,
    start = new Int32Array(nb + 1);
  for (let i = 0; i < n; i++) for (let k = Math.floor(f0[i] / B); k <= Math.floor(f1[i] / B); k++) start[k + 1]++;
  for (let k = 0; k < nb; k++) start[k + 1] += start[k];
  const fill = start.slice(),
    list = new Int32Array(start[nb]);
  for (let i = 0; i < n; i++) for (let k = Math.floor(f0[i] / B); k <= Math.floor(f1[i] / B); k++) list[fill[k]++] = i;
  ch.P = { n, f0, f1, lim, id, B, nb, start, list };
}

function decodeParticles(ch, x, out, idsOut) {
  const P = ch.P,
    S = ch.parts.stride,
    gs = ch.groups,
    cap = Math.floor(out.length / S);
  const b = Math.min(P.nb - 1, Math.floor(x / P.B));
  let n = 0;
  for (let q = P.start[b]; q < P.start[b + 1]; q++) {
    const i = P.list[q],
      f1 = P.f1[i];
    if (x < P.f0[i] || x >= f1 + 1 || (x > f1 && f1 === P.lim[i])) continue;
    if (n >= cap) break;
    const o = n * S;
    for (let gi = 0; gi < gs.length; gi++) {
      const g = gs[gi],
        D = g.D,
        k = findKey(g, i, x),
        kv = g.kv,
        kf = g.kf,
        a = k * D,
        w0 = o + g.base;
      if (k < g.ks[i + 1] - 1) {
        const w = g.step ? 0 : (x - kf[k]) / (kf[k + 1] - kf[k]);
        for (let c = 0; c < D; c++) out[w0 + c] = kv[a + c] + (kv[a + D + c] - kv[a + c]) * w;
      } else if (gi === 0 && ch.parts.tail && x > kf[k] && k > g.ks[i]) {
        const w = (x - kf[k]) / (kf[k] - kf[k - 1]);
        for (let c = 0; c < D; c++) out[w0 + c] = kv[a + c] + (kv[a + c] - kv[a - D + c]) * w;
      } else for (let c = 0; c < D; c++) out[w0 + c] = kv[a + c];
    }
    if (idsOut) idsOut[n] = P.id[i];
    n++;
  }
  return n;
}

function encodeEvents(events) {
  const cols = new Map();
  const flat = (v) =>
    typeof v === 'number'
      ? [v]
      : typeof v === 'boolean'
        ? [v ? 1 : 0]
        : v && typeof v === 'object' && v.length !== undefined && typeof v !== 'string'
          ? Array.from(v)
          : null;
  const names = [];
  for (const e of events)
    for (const k of Object.keys(e))
      if (!cols.has(k)) {
        cols.set(k, null);
        names.push(k);
      }
  const schema = [],
    streams = [];
  for (const k of names) {
    const vals = events.map((e) => e[k]);
    const f0 = flat(vals[0]);
    if (
      f0 &&
      vals.every((v) => {
        const f = flat(v);
        return f && f.length === f0.length && typeof v === typeof vals[0] && f.every(Number.isFinite);
      })
    ) {
      const w = f0.length,
        type = typeof vals[0] === 'number' ? 'n' : typeof vals[0] === 'boolean' ? 'b' : 'a';
      const rows = vals.map(flat);
      for (let c = 0; c < w; c++) {
        const ints = rows.every((r) => Number.isInteger(r[c]) && Math.abs(r[c]) < 2 ** 50);
        const col = new Float64Array(rows.length);
        let prev = 0;
        for (let i = 0; i < rows.length; i++) {
          const q = ints ? rows[i][c] : k === 't' ? Math.round(rows[i][c] * 1e6) : ordOf(rows[i][c]);
          col[i] = zig(q - prev);
          prev = q;
        }
        streams.push(col);
        schema.push(ints ? 0 : k === 't' ? 1 : 2);
      }
      cols.set(k, { k, w, type, enc: schema.splice(schema.length - w, w) });
    } else {
      const dict = [],
        ix = new Map(),
        col = new Float64Array(vals.length);
      vals.forEach((v, i) => {
        const s = JSON.stringify(v === undefined ? null : v);
        let j = ix.get(s);
        if (j === undefined) {
          j = dict.length;
          ix.set(s, j);
          dict.push(JSON.parse(s));
        }
        col[i] = j;
      });
      streams.push(col);
      cols.set(k, { k, type: 'd', dict });
    }
  }
  return {
    meta: names.map((k) => cols.get(k)),
    write: (W) => {
      for (const s of streams) packInts(s, W);
    },
  };
}

function decodeEvents(R, meta, n) {
  const out = Array.from({ length: n }, () => ({}));
  for (const c of meta) {
    if (c.type === 'd') {
      const col = unpackInts(R);
      for (let i = 0; i < n; i++) out[i][c.k] = c.dict[col[i]];
      continue;
    }
    for (let j = 0; j < c.w; j++) {
      const col = unpackInts(R);
      let prev = 0;
      for (let i = 0; i < n; i++) {
        prev += unzig(col[i]);
        const v = c.enc[j] === 0 ? prev : c.enc[j] === 1 ? prev / 1e6 : valOf(prev);
        if (c.type === 'n') out[i][c.k] = v;
        else if (c.type === 'b') out[i][c.k] = !!v;
        else (out[i][c.k] || (out[i][c.k] = new Array(c.w)))[j] = v;
      }
    }
  }
  return out;
}

export function smoothOffsets(frames, o = {}) {
  const F = frames.length;
  const fps = o.fps ?? 30;
  const any = frames.find((f) => f);
  if (!any) return frames.slice();
  const L = o.length ?? any.length,
    V = L / 3;
  const ta = o.attack ?? o.window ?? 0.15,
    tr = o.release ?? o.window ?? 0.15;
  const attack = Math.max(0, ta * fps),
    release = Math.max(0, tr * fps);
  const sigma = Math.max(0, (o.sigma ?? Math.max(ta, tr, 0)) * fps);
  const maxShift = o.maxShift ?? Infinity;
  const normals = o.normals;
  const out = [];
  for (let f = 0; f < F; f++) out.push(new Float32Array(L));
  const bounds = [0];
  for (const c of o.cutFrames || cutTimes(o.cuts).map((t) => Math.ceil((t - (o.start ?? 0)) * fps - 1e-6)))
    if (c > bounds[bounds.length - 1] && c < F) bounds.push(c);
  bounds.push(F);
  if (o.loop && bounds.length === 2 && F > 2) {
    const n = o.closed ? F - 1 : F,
      pad = Math.min(n, Math.ceil(3 * Math.max(sigma, attack, release)) + 2);
    const ext = [];
    for (let i = -pad; i < n + pad; i++) ext.push(frames[((i % n) + n) % n]);
    const nf = typeof o.normals === 'function' ? (v, f) => o.normals(v, (((f - pad) % n) + n) % n) : o.normals;
    const r = smoothOffsets(ext, { ...o, normals: nf, loop: false, cuts: null, cutFrames: null, length: L }).slice(
      pad,
      pad + n,
    );
    if (o.closed) r.push(r[0].slice());
    return r;
  }
  const active = new Uint8Array(V);
  for (let f = 0; f < F; f++) {
    const a = frames[f];
    if (a) for (let v = 0; v < V; v++) if (a[3 * v] !== 0 || a[3 * v + 1] !== 0 || a[3 * v + 2] !== 0) active[v] = 1;
  }
  const floor = o.floor ?? 0;
  const src = new Float64Array(F * 3),
    dir = new Float64Array(F * 3),
    req = new Float64Array(F);
  const env = new Float64Array(F * 3),
    sm = new Float64Array(F * 3);
  const fall = (len) => {
    const n = Math.ceil(len),
      g = new Float64Array(n + 1);
    for (let k = 1; k <= n; k++) {
      const u = Math.max(0, 1 - k / len);
      g[k] = u * u * (3 - 2 * u);
    }
    return g;
  };
  const gA = fall(attack),
    gR = fall(release);
  const dilate = (a, b, wrap) => {
    const n = b - a;
    for (let dirn = -1; dirn <= 1; dirn += 2) {
      const G = dirn > 0 ? gR : gA,
        K = Math.min(G.length - 1, wrap ? n - 1 : n);
      if (K < 1) continue;
      for (let j = a; j < b; j++) {
        const m = req[j];
        if (m <= 0) continue;
        const ux = dir[3 * j],
          uy = dir[3 * j + 1],
          uz = dir[3 * j + 2];
        let nx1 = j + dirn;
        if (wrap) nx1 = a + ((nx1 - a + n) % n);
        if (
          nx1 >= a &&
          nx1 < b &&
          req[nx1] >= m &&
          dir[3 * nx1] * ux + dir[3 * nx1 + 1] * uy + dir[3 * nx1 + 2] * uz > 0.999
        )
          continue;
        for (let k = 1; k <= K; k++) {
          let i = j + dirn * k;
          if (wrap) i = a + ((((i - a) % n) + n) % n);
          else if (i < a || i >= b) break;
          const pm = m * G[k];
          if (pm <= 0) break;
          const d = pm - (env[3 * i] * ux + env[3 * i + 1] * uy + env[3 * i + 2] * uz);
          if (d > 0) {
            env[3 * i] += ux * d;
            env[3 * i + 1] += uy * d;
            env[3 * i + 2] += uz * d;
          }
        }
      }
    }
  };
  const project = (A, i) => {
    const m = req[i];
    if (m <= 0) return;
    const nx = dir[3 * i],
      ny = dir[3 * i + 1],
      nz = dir[3 * i + 2];
    const d = m - (A[3 * i] * nx + A[3 * i + 1] * ny + A[3 * i + 2] * nz);
    if (d > 0) {
      A[3 * i] += nx * d;
      A[3 * i + 1] += ny * d;
      A[3 * i + 2] += nz * d;
    }
  };
  const lam = sigma * sigma * sigma * sigma;
  const wts = new Float64Array(F),
    tg = new Float64Array(F * 3);
  const d0 = new Float64Array(F),
    d1 = new Float64Array(F),
    d2 = new Float64Array(F),
    rhs = new Float64Array(F * 3);
  const whittaker = (a, b) => {
    const n = b - a;
    if (n < 3) {
      for (let i = 3 * a; i < 3 * b; i++) sm[i] = tg[i];
      return;
    }
    for (let i = 0; i < n; i++) {
      d0[i] = wts[a + i];
      d1[i] = 0;
      d2[i] = 0;
    }
    for (let i = 0; i + 2 < n; i++) {
      d0[i] += lam;
      d0[i + 1] += 4 * lam;
      d0[i + 2] += lam;
      d1[i] -= 2 * lam;
      d1[i + 1] -= 2 * lam;
      d2[i] += lam;
    }
    for (let i = 0; i < n; i++) {
      const p = d0[i];
      if (i + 1 < n) {
        const l1 = d1[i] / p;
        d1[i] = l1;
        d0[i + 1] -= l1 * l1 * p;
        if (i + 2 < n) {
          const l2 = d2[i] / p;
          d2[i] = l2;
          d1[i + 1] -= l1 * l2 * p;
          d0[i + 2] -= l2 * l2 * p;
        }
      }
    }
    for (let c = 0; c < 3; c++) {
      for (let i = 0; i < n; i++) rhs[i] = wts[a + i] * tg[3 * (a + i) + c];
      for (let i = 0; i < n; i++) {
        if (i + 1 < n) rhs[i + 1] -= d1[i] * rhs[i];
        if (i + 2 < n) rhs[i + 2] -= d2[i] * rhs[i];
      }
      for (let i = n - 1; i >= 0; i--) {
        rhs[i] /= d0[i];
        if (i + 1 < n) rhs[i] -= d1[i] * rhs[i + 1];
        if (i + 2 < n) rhs[i] -= d2[i] * rhs[i + 2];
      }
      for (let i = 0; i < n; i++) sm[3 * (a + i) + c] = rhs[i];
    }
  };
  const rough = (A, a, b) => {
    let s = 0;
    for (let i = 3 * (a + 1); i < 3 * (b - 1); i++) {
      const d = A[i - 3] - 2 * A[i] + A[i + 3];
      s += d * d;
    }
    return s;
  };
  const wrap = false;
  for (let v = 0; v < V; v++) {
    if (!active[v]) continue;
    for (let f = 0; f < F; f++) {
      const A = frames[f],
        i = 3 * f;
      const x = A ? A[3 * v] : 0,
        y = A ? A[3 * v + 1] : 0,
        z = A ? A[3 * v + 2] : 0;
      src[i] = x;
      src[i + 1] = y;
      src[i + 2] = z;
      let nx = x,
        ny = y,
        nz = z;
      if (normals) {
        const N = typeof normals === 'function' ? normals(v, f) : null;
        if (N) {
          nx = N[0];
          ny = N[1];
          nz = N[2];
        } else if (typeof normals !== 'function') {
          nx = normals[3 * v];
          ny = normals[3 * v + 1];
          nz = normals[3 * v + 2];
        }
      }
      const l = Math.hypot(nx, ny, nz);
      if (l > 0) {
        nx /= l;
        ny /= l;
        nz /= l;
      }
      dir[i] = nx;
      dir[i + 1] = ny;
      dir[i + 2] = nz;
      req[f] = l > 0 ? Math.max(0, x * nx + y * ny + z * nz) : 0;
      if (req[f] < floor) req[f] = 0;
    }
    env.set(src);
    for (let s = 0; s + 1 < bounds.length; s++) {
      const a = bounds[s],
        b = bounds[s + 1];
      dilate(a, b, wrap);
      if (lam > 0) {
        for (let i = a; i < b; i++) {
          wts[i] = 1;
          tg[3 * i] = env[3 * i];
          tg[3 * i + 1] = env[3 * i + 1];
          tg[3 * i + 2] = env[3 * i + 2];
        }
        const passes = o.passes ?? 8;
        for (let p = 0; p < passes; p++) {
          whittaker(a, b);
          let any = false;
          for (let i = a; i < b; i++) {
            const m = req[i];
            if (m <= 0) continue;
            const j = 3 * i,
              d = m - (sm[j] * dir[j] + sm[j + 1] * dir[j + 1] + sm[j + 2] * dir[j + 2]);
            if (d > 1e-4 * m + 1e-9) {
              any = true;
              const g = d * (1 + 2 / wts[i]);
              tg[j] += dir[j] * g;
              tg[j + 1] += dir[j + 1] * g;
              tg[j + 2] += dir[j + 2] * g;
              wts[i] = Math.min(wts[i] * 2, 64);
            }
          }
          if (!any) break;
        }
        for (let i = a; i < b; i++) project(sm, i);
        if (o.guard !== false && rough(sm, a, b) > rough(src, a, b)) sm.set(src.subarray(3 * a, 3 * b), 3 * a);
      } else sm.set(env.subarray(3 * a, 3 * b), 3 * a);
    }
    for (let f = 0; f < F; f++) {
      const i = 3 * f;
      if (maxShift < Infinity) {
        const cap = typeof maxShift === 'number' ? maxShift : maxShift[v];
        const l = Math.hypot(sm[i], sm[i + 1], sm[i + 2]);
        const lim = Math.max(cap, Math.hypot(src[i], src[i + 1], src[i + 2]));
        if (l > lim) {
          const g = lim / l;
          sm[i] *= g;
          sm[i + 1] *= g;
          sm[i + 2] *= g;
        }
      }
      project(sm, f);
      let x = Math.fround(sm[i]),
        y = Math.fround(sm[i + 1]),
        z = Math.fround(sm[i + 2]);
      if (req[f] > 0) {
        const need = src[i] * dir[i] + src[i + 1] * dir[i + 1] + src[i + 2] * dir[i + 2];
        for (let it = 0; it < 8 && x * dir[i] + y * dir[i + 1] + z * dir[i + 2] < need; it++) {
          const bump = (Math.abs(x) + Math.abs(y) + Math.abs(z)) * 2.5e-7 * (it + 1) + 1e-30;
          sm[i] += dir[i] * bump;
          sm[i + 1] += dir[i + 1] * bump;
          sm[i + 2] += dir[i + 2] * bump;
          x = Math.fround(sm[i]);
          y = Math.fround(sm[i + 1]);
          z = Math.fround(sm[i + 2]);
        }
      }
      const O = out[f];
      O[3 * v] = x;
      O[3 * v + 1] = y;
      O[3 * v + 2] = z;
    }
  }
  return out;
}

function smoothRotations(seq, grid, o) {
  const W = Math.max(1, Math.round((o.window ?? o.attack ?? 0.15) * grid.fps));
  let any = false;
  for (const m of seq) {
    if (m[6] < 0) for (let c = 3; c < 7; c++) m[c] = -m[c];
    if (m[6] < 1 - 1e-9) any = true;
  }
  if (!any) return;
  for (const s of grid.shots) {
    const src = seq
      .slice(s.first, s.first + s.n)
      .map((m) => [m[3] / Math.max(m[6], 1e-6), m[4] / Math.max(m[6], 1e-6), m[5] / Math.max(m[6], 1e-6)]);
    const mag = src.map((v) => Math.hypot(v[0], v[1], v[2]));
    const env = src.map((v) => v.slice());
    for (let i = 0; i < s.n; i++) {
      let best = mag[i];
      for (let k = -W; k <= W; k++) {
        const j = i + k;
        if (!k || j < 0 || j >= s.n) continue;
        const u = 1 - Math.abs(k) / (W + 1),
          g = u * u * (3 - 2 * u);
        if (mag[j] * g > best) {
          best = mag[j] * g;
          for (let c = 0; c < 3; c++) env[i][c] = src[j][c] * g;
        }
      }
    }
    const R = Math.max(1, W >> 1);
    for (let i = 0; i < s.n; i++) {
      const acc = [0, 0, 0];
      let ws = 0;
      for (let k = -R; k <= R; k++) {
        const j = Math.min(s.n - 1, Math.max(0, i + k)),
          w = 1 - Math.abs(k) / (R + 1);
        for (let c = 0; c < 3; c++) acc[c] += env[j][c] * w;
        ws += w;
      }
      for (let c = 0; c < 3; c++) acc[c] /= ws;
      if (mag[i] > 0) {
        const d = mag[i] - (acc[0] * src[i][0] + acc[1] * src[i][1] + acc[2] * src[i][2]) / mag[i];
        if (d > 0) for (let c = 0; c < 3; c++) acc[c] += (src[i][c] / mag[i]) * d;
      }
      const m = seq[s.first + i];
      m[3] = acc[0];
      m[4] = acc[1];
      m[5] = acc[2];
      m[6] = 1;
      quatNormalize(m, 3);
    }
  }
}

export function createSmoother(length, o = {}) {
  const e = new Float32Array(length),
    tau = o.release ?? 0.15,
    normals = o.normals;
  return {
    out: e,
    step(r, dt) {
      const k = tau > 0 ? Math.exp(-dt / tau) : 0;
      for (let i = 0; i < length; i += 3) {
        let x = e[i] * k,
          y = e[i + 1] * k,
          z = e[i + 2] * k;
        if (x * x + y * y + z * z < 1e-14) x = y = z = 0;
        if (r) {
          const rx = r[i],
            ry = r[i + 1],
            rz = r[i + 2];
          let nx = rx,
            ny = ry,
            nz = rz;
          if (normals) {
            nx = normals[i];
            ny = normals[i + 1];
            nz = normals[i + 2];
          }
          const l = Math.sqrt(nx * nx + ny * ny + nz * nz);
          if (l > 0) {
            nx /= l;
            ny /= l;
            nz /= l;
            const need = rx * nx + ry * ny + rz * nz,
              have = x * nx + y * ny + z * nz;
            if (need > 0 && need >= have) {
              if (normals) {
                x += nx * (need - have);
                y += ny * (need - have);
                z += nz * (need - have);
              } else {
                x = rx;
                y = ry;
                z = rz;
              }
            }
          }
        }
        e[i] = x;
        e[i + 1] = y;
        e[i + 2] = z;
      }
      return e;
    },
    reset() {
      e.fill(0);
    },
    save: () => e.slice(),
    load(s) {
      e.set(s);
    },
  };
}

const isThenable = (v) => v && typeof v.then === 'function';

function drive(gen) {
  const run = (r) => {
    while (!r.done) {
      if (isThenable(r.value))
        return Promise.resolve(r.value).then(
          (v) => run(gen.next(v)),
          (e) => run(gen.throw(e)),
        );
      r = gen.next(r.value);
    }
    return r.value;
  };
  return run(gen.next());
}

function splitResult(res, o) {
  const shifts = new Map(),
    moves = new Map(),
    extra = new Map(),
    pivots = new Map(),
    joints = new Set();
  let residual = 0,
    count = 0;
  const R = { shifts, moves, extra, pivots, joints, residual, count };
  if (!res) return R;
  if (res instanceof Map || (!('shifts' in res) && !('moves' in res) && !('joints' in res))) {
    for (const [id, v] of entriesOf(res)) {
      if (v === null || v === undefined) continue;
      let decl = lookup(o.channels, id);
      if (typeof decl === 'string') decl = { kind: decl };
      const kind = inferKind(v, decl);
      const val = v.length === undefined && typeof v === 'object' ? (v.value ?? v.data ?? v) : v;
      if (kind === 'offsets') shifts.set(id, Float32Array.from(val));
      else if (kind === 'transform') moves.set(id, toTRS(val));
      else if (kind === 'vector') extra.set(id, typeof val === 'number' ? val : Float64Array.from(val));
      else throw new Error(`solveRange: ${kind} channels belong in bake() or bakeSim()`);
    }
    return R;
  }
  const preferMoves = o.rigid === 'moves';
  for (const [id, v] of entriesOf(res.shifts)) if (v) shifts.set(id, Float32Array.from(v));
  for (const [id, v] of entriesOf(res.moves)) {
    if (!v) continue;
    if (v.inShifts) {
      if (preferMoves && !v.pieces) shifts.delete(id);
      else continue;
    }
    if (v.pieces && v.pieces.length > 1) {
      v.pieces.forEach((p, i) => {
        const k = `${id}#${i}`;
        moves.set(k, toTRS(p));
        if (p.pivot) pivots.set(k, Array.from(p.pivot));
      });
      continue;
    }
    moves.set(id, toTRS(v));
    if (v.pivot) pivots.set(id, Array.from(v.pivot));
  }
  const space = o.jointSpace || 'both';
  for (const [id, v] of entriesOf(res.joints))
    if (v) {
      const k = `${o.jointPrefix ?? 'joint:'}${id}`;
      if (space !== 'local' || !v.local) {
        moves.set(k, toTRS(v));
        joints.add(k);
      }
      if (v.local && space !== 'world') {
        moves.set(k + '.local', toTRS({ rotate: v.local }));
        joints.add(k + '.local');
      }
    }
  for (const [id, v] of entriesOf(res.scalars))
    if (v !== null && v !== undefined) extra.set(id, typeof v === 'number' ? v : Float64Array.from(v));
  const r = res.residual;
  R.residual = typeof r === 'number' ? r : (r?.maxDepth ?? r?.max ?? r?.depth ?? r?.worstDepth ?? 0);
  R.count = (typeof r === 'object' && r ? r.count : res.stats?.count) ?? 0;
  return R;
}

const IDENTITY_TRS = Float64Array.of(0, 0, 0, 0, 0, 0, 1, 1, 1, 1);

export function solveRange(o) {
  let pre = o.frames && !Array.isArray(o.frames) && o.frames.frames ? o.frames.frames : o.frames;
  const start = o.start ?? o.t0 ?? o.from ?? (pre ? pre[0].t : 0);
  const end = o.end ?? o.t1 ?? o.to ?? (pre ? pre[pre.length - 1].t : start + o.duration);
  const fps = o.fps ?? (pre && pre.length > 1 ? 1 / (pre[1].t - pre[0].t) : 30),
    dt = 1 / fps;
  const grid = makeGrid(start, end - start, fps, o.cuts);
  if (!pre && o.native && o.solver && o.solver.solveRange) {
    const times = Array.from({ length: grid.frames }, (_, f) => gridSampleTime(grid, f));
    const win = o.smooth && o.smooth !== true ? o.smooth.window : undefined;
    pre = o.solver.solveRange({
      start,
      end,
      from: start,
      to: end,
      fps,
      times,
      setTime: o.setTime || (() => {}),
      cuts: cutTimes(o.cuts),
      ...(win ? { window: win } : {}),
      ...(o.native === true ? {} : o.native),
    });
    if (!Array.isArray(pre)) pre = pre.frames;
    pre = pre.map((r, i) => (r.t === undefined ? { ...r, t: times[i] } : r));
    o = { ...o, smooth: false, subframes: 0, setTime: null, verify: 0 };
  }
  const nearest = (t) => {
    let lo = 0,
      hi = pre.length - 1;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (pre[m].t <= t) lo = m;
      else hi = m;
    }
    const sh = gridShotAt(grid, t),
      inS = (i) => gridShotAt(grid, pre[i].t) === sh;
    if (inS(lo) !== inS(hi)) return pre[inS(lo) ? lo : hi];
    return pre[Math.abs(pre[lo].t - t) <= Math.abs(pre[hi].t - t) ? lo : hi];
  };
  const solve = pre ? nearest : o.solve || ((t, h) => o.solver.solve(t, h));
  const F = grid.frames;
  function* evalAt(t) {
    if (o.setTime) yield o.setTime(t);
    return splitResult(yield solve(t, dt), o);
  }
  function* main() {
    const res = new Array(F);
    const subK = Math.max(0, (o.subframes | 0) - 1);
    const subs = new Array(F * subK);
    const stats = {
      frames: F,
      solves: 0,
      worstResidual: 0,
      worstResidualTime: start,
      worstCount: 0,
      maxShift: 0,
      verified: 0,
      mismatch: 0,
    };
    for (let f = 0; f < F; f++) {
      const t = gridSampleTime(grid, f);
      const r = (res[f] = yield* evalAt(t));
      stats.solves++;
      if (r.count > stats.worstCount) stats.worstCount = r.count;
      if (r.residual > stats.worstResidual) {
        stats.worstResidual = r.residual;
        stats.worstResidualTime = t;
      }
      if (subK && subActive(grid, f))
        for (let u = 0; u < subK; u++) {
          subs[f * subK + u] = yield* evalAt(gridTimeOfCoord(grid, f + (u + 1) / (subK + 1)));
          stats.solves++;
        }
      if (o.onProgress) o.onProgress((f + 1) / F, t);
    }
    const nv = o.verify === true ? 4 : o.verify | 0;
    for (let i = 0; i < nv; i++) {
      const f = Math.floor(randomAt(7, i) * F);
      const r = yield* evalAt(gridSampleTime(grid, f));
      stats.solves++;
      stats.verified++;
      for (const id of new Set([...r.shifts.keys(), ...res[f].shifts.keys()])) {
        const a = r.shifts.get(id),
          b = res[f].shifts.get(id),
          n = (a || b).length;
        for (let j = 0; j < n; j++)
          stats.mismatch = Math.max(stats.mismatch, Math.abs((a ? a[j] : 0) - (b ? b[j] : 0)));
      }
      for (const id of new Set([...r.moves.keys(), ...res[f].moves.keys()])) {
        const a = r.moves.get(id) || IDENTITY_TRS,
          b = res[f].moves.get(id) || IDENTITY_TRS;
        for (let j = 0; j < 3; j++) stats.mismatch = Math.max(stats.mismatch, Math.abs(a[j] - b[j]));
      }
    }
    stats.stateless = nv ? stats.mismatch <= (o.verifyTolerance ?? 1e-6) : null;
    if (nv && !stats.stateless && o.strict)
      throw new Error(`solveRange: solver is not stateless (differs by ${stats.mismatch})`);
    const shiftIds = new Map(),
      moveIds = new Set(),
      extraIds = new Map();
    for (const r of [...res, ...subs]) {
      if (!r) continue;
      for (const [id, v] of r.shifts) {
        shiftIds.set(id, v.length);
        for (let j = 0; j < v.length; j += 3) {
          const l = Math.hypot(v[j], v[j + 1], v[j + 2]);
          if (l > stats.maxShift) stats.maxShift = l;
        }
      }
      for (const id of r.moves.keys()) moveIds.add(id);
      for (const [id, v] of r.extra) extraIds.set(id, typeof v === 'number' ? 0 : v.length);
    }
    const pivotOf = new Map(),
      jointIds = new Set();
    for (const r of [...res, ...subs])
      if (r) {
        for (const [id, p] of r.pivots) if (!pivotOf.has(id)) pivotOf.set(id, p);
        for (const id of r.joints) jointIds.add(id);
      }
    for (const [id, p] of entriesOf(o.pivots)) pivotOf.set(id, Array.from(p));
    for (const r of [...res, ...subs])
      if (r) for (const [id, m] of r.moves) if (pivotOf.has(id)) repivot(m, pivotOf.get(id));
    const cutFrames = grid.shots.slice(1).map((s) => s.first);
    const sm = o.smooth
      ? { fps, cutFrames, loop: !!o.loop, closed: true, ...(o.smooth === true ? {} : o.smooth) }
      : null;
    const channels = {};
    for (const [id, d] of entriesOf(o.channels)) channels[id] = typeof d === 'string' ? { kind: d } : { ...d };
    const seqs = new Map(),
      moveSeqs = new Map(),
      zeros = new Map();
    for (const [id, len] of shiftIds) zeros.set(id, new Float32Array(len));
    const useSub = subK > 0 && (!sm || !!o.conservative || o.penetration !== undefined);
    for (const [id, len] of shiftIds) {
      let seq = res.map((r) => r.shifts.get(id) || null);
      const normals = channels[id]?.normals ?? lookup(o.normals, id);
      if (sm)
        seq = smoothOffsets(seq, {
          ...sm,
          length: len,
          normals: typeof normals === 'function' ? (v, f) => normals(v, gridTime(grid, f)) : normals,
        });
      seqs.set(id, seq);
      channels[id] = { kind: 'offsets', ...channels[id] };
    }
    for (const id of moveIds) {
      const key = shiftIds.has(id) ? `${id}${o.moveSuffix ?? ':move'}` : id;
      const decl = { kind: 'transform', correction: true, ...channels[key] };
      if (pivotOf.has(id)) decl.pivot = pivotOf.get(id);
      if (jointIds.has(id)) decl.meta = { joint: id.slice((o.jointPrefix ?? 'joint:').length), ...decl.meta };
      channels[key] = decl;
      let seq = res.map((r) =>
        r.moves.get(id) ? Float64Array.from(r.moves.get(id)) : decl.correction ? Float64Array.from(IDENTITY_TRS) : null,
      );
      if (sm && decl.correction) {
        const tr = smoothOffsets(
          seq.map((m) => Float32Array.of(m[0], m[1], m[2])),
          { ...sm, maxShift: Infinity, normals: decl.normal },
        );
        seq = seq.map((m, f) => {
          m[0] = tr[f][0];
          m[1] = tr[f][1];
          m[2] = tr[f][2];
          return m;
        });
        smoothRotations(seq, grid, sm);
      }
      moveSeqs.set(id, { key, seq, decl });
    }
    for (const id of extraIds.keys()) channels[id] = { kind: 'vector', ...channels[id] };
    const bo = { ...o, channels, subframes: useSub ? o.subframes : 0 };
    const col = createCollector(grid, bo);
    const frameMap = (r, f, isSub) => {
      const m = new Map();
      for (const id of shiftIds.keys()) {
        const v = isSub ? r.shifts.get(id) : seqs.get(id)[f];
        m.set(id, v || zeros.get(id));
      }
      for (const [id, M] of moveSeqs) {
        const v = isSub ? r.moves.get(id) || (M.decl.correction ? IDENTITY_TRS : null) : M.seq[f];
        if (v) m.set(M.key, v);
      }
      for (const [id, len] of extraIds) m.set(id, r.extra.get(id) ?? (len ? new Float64Array(len) : 0));
      return m;
    };
    for (let f = 0; f < F; f++) {
      col.add(f, frameMap(res[f], f, false), false);
      if (sm) {
        for (const id of shiftIds.keys()) col.need(f, id, res[f].shifts.get(id));
        for (const [id, M] of moveSeqs) if (M.decl.correction) col.need(f, M.key, res[f].moves.get(id));
      }
      for (let u = 0; u < col.subK; u++)
        if (subs[f * subK + u]) col.add(f * subK + u, frameMap(subs[f * subK + u], f, true), true);
    }
    const bytes = encodeCollected(col, bo);
    stats.bytes = bytes.length;
    const result = { bytes, track: loadTrack(bytes), stats };
    if (o.keepFrames) {
      result.solved = res;
      result.smoothed = seqs;
      result.times = res.map((_, f) => gridTime(grid, f));
    }
    return result;
  }
  return drive(main());
}

function xformPoints(m, src, out) {
  for (let i = 0; i < src.length; i += 3) {
    const x = src[i],
      y = src[i + 1],
      z = src[i + 2];
    out[i] = m[0] * x + m[4] * y + m[8] * z + m[12];
    out[i + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    out[i + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }
}

function invertRigid(m, out) {
  const a = m[0],
    b = m[1],
    c = m[2],
    d = m[4],
    e = m[5],
    f = m[6],
    g = m[8],
    h = m[9],
    i = m[10];
  const A = e * i - f * h,
    B = f * g - d * i,
    C = d * h - e * g;
  const s = 1 / (a * A + b * B + c * C);
  out[0] = A * s;
  out[1] = (c * h - b * i) * s;
  out[2] = (b * f - c * e) * s;
  out[3] = 0;
  out[4] = B * s;
  out[5] = (a * i - c * g) * s;
  out[6] = (c * d - a * f) * s;
  out[7] = 0;
  out[8] = C * s;
  out[9] = (b * g - a * h) * s;
  out[10] = (a * e - b * d) * s;
  out[11] = 0;
  out[12] = -(out[0] * m[12] + out[4] * m[13] + out[8] * m[14]);
  out[13] = -(out[1] * m[12] + out[5] * m[13] + out[9] * m[14]);
  out[14] = -(out[2] * m[12] + out[6] * m[13] + out[10] * m[14]);
  out[15] = 1;
  return out;
}

export function createMixer(o) {
  const track = o.track && o.track.sample ? o.track : o.track ? loadTrack(o.track) : null;
  const parts = o.parts || [];
  const systems = !o.live ? [] : Array.isArray(o.live) ? o.live : [o.live];
  const liveIds = new Set(systems.flatMap((s) => s.ids || []));
  const suffix = o.moveSuffix ?? ':move';
  const byId = new Map();
  const items = parts.map((p) => {
    const pos = p.mesh.positions;
    const it = {
      id: p.id,
      part: p,
      live: liveIds.has(p.id),
      base: Float32Array.from(pos),
      off: null,
      mov: null,
      mode: 'absolute',
    };
    it.baseM = p.transform ? Float32Array.from(p.transform) : null;
    if (track && !it.live) {
      const inf = track.info(p.id),
        inf2 = track.info(p.id + suffix);
      if (inf && inf.kind === 'offsets') {
        it.off = p.id;
        it.abs = inf.absolute;
      }
      if (inf && inf.kind === 'transform') it.mov = p.id;
      else if (inf2 && inf2.kind === 'transform') it.mov = p.id + suffix;
      if (it.mov) {
        const mi = track.info(it.mov);
        it.mode = lookup(o.modes, p.id) ?? o.mode ?? (mi.correction ? 'correction' : 'absolute');
        it.M = new Float32Array(16);
        it.trs = new Float64Array(10).fill(1);
        it.pivot = (!mi.pivot && lookup(o.pivots, p.id)) || null;
        if (it.mode === 'absolute' && !it.baseM) {
          it.local = Float32Array.from(p.rest || pos);
        } else if (it.mode === 'absolute') {
          it.local = new Float32Array(pos.length);
          if (p.rest) it.local.set(p.rest);
          else xformPoints(invertRigid(it.baseM, new Float32Array(16)), pos, it.local);
        }
        if (!p.transform && it.mode === 'absolute') p.transform = new Float32Array(16);
      }
    }
    it.baked = !!(it.off || it.mov);
    byId.set(p.id, it);
    return it;
  });
  const colliders = items
    .filter((it) => !it.live)
    .map((it) => {
      const c = {
        id: it.id,
        part: it.part,
        mesh: it.part.mesh,
        positions: it.part.mesh.positions,
        velocity: new Float32Array(it.base.length),
        prev: new Float32Array(it.base.length),
        bvh: null,
        moving: it.baked || !!o.animate,
      };
      if (o.collide && o.collide.buildBVH && it.part.mesh.indices) c.bvh = o.collide.buildBVH(it.part.mesh);
      it.col = c;
      return c;
    });
  function poseItem(it, t) {
    const p = it.part,
      pos = p.mesh.positions;
    if (it.mov) {
      track.sample(t, it.mov, it.trs);
      composeMatrix(it.trs, it.M);
      if (it.mode === 'correction') {
        const M = it.M;
        if (it.pivot) {
          const cx = it.pivot[0],
            cy = it.pivot[1],
            cz = it.pivot[2];
          M[12] += cx - (M[0] * cx + M[4] * cy + M[8] * cz);
          M[13] += cy - (M[1] * cx + M[5] * cy + M[9] * cz);
          M[14] += cz - (M[2] * cx + M[6] * cy + M[10] * cz);
        }
        xformPoints(M, it.base, pos);
        if (it.baseM && p.transform) mulMat4(M, it.baseM, p.transform);
      } else {
        xformPoints(it.M, it.local, pos);
        p.transform.set(it.M);
      }
      if (it.off) track.apply(t, it.off, pos, pos);
    } else if (it.off) {
      if (it.abs) track.sample(t, it.off, pos);
      else track.apply(t, it.off, it.base, pos);
    } else if (o.animate) pos.set(it.base);
  }
  let posedAt = NaN;
  function pose(t, withLive) {
    if (o.animate) {
      for (const it of items) {
        it.part.mesh.positions.set(it.base);
        if (it.baseM) it.part.transform.set(it.baseM);
      }
      o.animate(t);
      for (const it of items) {
        if (it.live && !withLive) continue;
        it.base.set(it.part.mesh.positions);
        if (it.baseM) it.baseM.set(it.part.transform);
      }
    }
    for (const it of items) if (!it.live) poseItem(it, t);
    posedAt = t;
  }
  const refit = () => {
    if (o.collide && o.collide.refitBVH) for (const c of colliders) if (c.bvh && c.moving) o.collide.refitBVH(c.bvh);
  };
  function poseForStep(t, dt, t0) {
    const tp = Math.max(t0, t - dt);
    pose(tp, false);
    for (const c of colliders) c.prev.set(c.positions);
    pose(t, true);
    const inv = t > tp ? 1 / (t - tp) : 0;
    for (const c of colliders) {
      const a = c.positions,
        b = c.prev,
        v = c.velocity;
      for (let i = 0; i < a.length; i++) v[i] = (a[i] - b[i]) * inv;
    }
    refit();
  }
  const ctx = {
    colliders,
    parts,
    track,
    time: 0,
    rng: null,
    collider: (id) => byId.get(id)?.col || null,
    part: (id) => byId.get(id)?.part || null,
  };
  const duration = o.duration ?? (track ? track.duration : Infinity);
  const start = o.start ?? (track ? track.start : 0);
  const cuts = o.cuts ?? (track ? track.cuts : []);
  const loop = o.loop ?? (track && track.loop ? true : false);
  const cutList = cutTimes(cuts);
  const shotIndexEnd = (t) => {
    for (const c of cutList) if (c > t + 1e-9) return c;
    return Infinity;
  };
  const clocks = systems.map((s0) => {
    const s = s0.sim ? simSystem(s0, byId) : s0;
    const mine = (s.ids || []).map((id) => byId.get(id)).filter(Boolean);
    const total = mine.reduce((n, it) => n + it.base.length, 0);
    const sim = new Float32Array(total);
    const grab = () => {
      let k = 0;
      for (const it of mine) {
        sim.set(it.part.mesh.positions, k);
        k += it.base.length;
      }
    };
    const put = (v) => {
      let k = 0;
      for (const it of mine) {
        const p = it.part.mesh.positions;
        for (let i = 0; i < p.length; i++) p[i] = v[k + i];
        k += p.length;
      }
    };
    const custom = !!s.read;
    const size = custom ? s.size : total;
    const read = custom ? s.read : (out) => out.set(sim);
    const write = custom ? s.write : put;
    const hz = s.hz ?? o.hz ?? 60;
    let t0 = start,
      t1 = Infinity;
    const enter = (t) => {
      t0 = start;
      for (const c of cutList) if (c <= t + 1e-9 && c > start) t0 = c;
      t1 = shotIndexEnd(t0);
    };
    const clampT = (t) => (t < t0 ? t0 : t >= t1 ? t1 - 1e-6 : t);
    const userSave = s.save && s.load;
    const clock = createClock({
      hz,
      start,
      duration,
      cuts,
      loop,
      seed: s.seed ?? o.seed,
      checkpoint: s.checkpoint ?? o.checkpoint,
      maxBytes: s.maxBytes ?? o.maxBytes,
      preroll: s.preroll,
      read: size ? read : undefined,
      size,
      interp: s.interp ?? 'ahead',
      reset(t, i, rng) {
        enter(t);
        poseForStep(t, 0, t);
        ctx.time = t;
        ctx.rng = rng;
        if (s.reset) s.reset(t, ctx, i);
        grab();
      },
      step(t, dt, rng, i) {
        const ts = clampT(t);
        poseForStep(ts, t > t0 ? dt : 0, t0);
        if (!custom || !o.animate) put(sim);
        ctx.time = t;
        ctx.rng = rng;
        s.step(t, dt, ctx, i);
        grab();
      },
      save: userSave
        ? () => ({ u: s.copy === false ? s.save() : cloneState(s.save()), sim: sim.slice(), t0 })
        : undefined,
      load: userSave
        ? (st) => {
            enter(st.t0);
            sim.set(st.sim);
            put(sim);
            s.load(s.copy === false ? st.u : cloneState(st.u));
          }
        : undefined,
      copy: false,
    });
    return { clock, write: size ? write : null, s, mine };
  });
  const spec = loopSpec(loop, start, duration);
  const w = { t: 0, cycle: 0 };
  const post = typeof o.post === 'function' ? o.post : o.post ? (t) => o.post.solve(t) : null;
  const postT = new Float64Array(10),
    postM = new Float64Array(16);
  const mixer = {
    track,
    ctx,
    colliders,
    clocks: clocks.map((c) => c.clock),
    time: start,
    jumped: true,
    result: null,
    seek(t) {
      let jumped = false;
      for (const c of clocks) {
        c.clock.seek(t);
        jumped = jumped || c.clock.jumped;
      }
      const tt = spec ? wrapTime(w, t, spec).t : Math.min(Math.max(t, start), start + duration);
      if (posedAt !== tt || post || clocks.length) pose(tt, false);
      for (const c of clocks) if (c.write) c.write(c.clock.view);
      if (post) {
        const r = (mixer.result = post(tt, ctx));
        if (r && o.applyPost !== false) {
          for (const [id, v] of entriesOf(r.moves)) {
            const it = byId.get(id);
            if (!it || !v || v.inShifts) continue;
            const M = composeMatrix(toTRS(v, postT), postM),
              pos = it.part.mesh.positions;
            xformPoints(M, pos, pos);
          }
          for (const [id, v] of entriesOf(r.shifts || (r instanceof Map ? r : null))) {
            const it = byId.get(id);
            if (!it || !v) continue;
            const pos = it.part.mesh.positions;
            for (let i = 0; i < pos.length; i++) pos[i] += v[i];
          }
        }
      }
      if (o.refitOnSeek) refit();
      mixer.jumped = clocks.length ? jumped : !(t - mixer.raw >= 0 && t - mixer.raw <= 0.25);
      mixer.raw = t;
      mixer.time = tt;
      return mixer;
    },
    isBaked: (id) => !!byId.get(id)?.baked,
    isLive: (id) => liveIds.has(id),
  };
  return mixer;
}

function mulMat4(a, b, out) {
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return out;
}

function simSystem(s, byId) {
  const drv = simDriver(s.sim, { reset: s.reset, setup: s.setup, output: s.output });
  const ids = s.ids || [];
  const write = (ctx) => {
    const out = drv.output();
    if (s.apply) return s.apply(out, ctx, drv.sim);
    for (const id of ids) {
      const it = byId.get(id),
        v = flatOf(lookup(out, lookup(s.map, id) ?? id) ?? 0);
      if (it && v && v.length === it.base.length) it.part.mesh.positions.set(v);
    }
  };
  return {
    ...s,
    sim: undefined,
    hz: s.hz ?? simRate(s.sim, s),
    reset(t, ctx, i) {
      drv.begin(t, i);
      if (s.before) s.before(t, 0, ctx, drv.sim);
      write(ctx);
    },
    step(t, dt, ctx) {
      if (s.before) s.before(t, dt, ctx, drv.sim);
      if (s.inputs) drv.sim.step(dt, s.inputs(t, dt, ctx, drv.sim));
      else drv.sim.step(dt);
      write(ctx);
    },
    save: () => drv.save(),
    load: (st) => drv.load(st),
  };
}

function simHints(sim) {
  if (!sim) return null;
  let h = sim.channels ?? sim.layout ?? sim.outputs ?? sim.schema ?? sim.describe;
  if (typeof h === 'function') h = h.call(sim);
  if (!h || typeof h !== 'object') return null;
  if (Array.isArray(h)) {
    const m = {};
    for (const c of h) if (c && (c.id ?? c.name) !== undefined) m[c.id ?? c.name] = c;
    return m;
  }
  return h;
}

function gridHint(sim, v) {
  const g = sim && (sim.nx ? sim : sim.grid && sim.grid.nx ? sim.grid : null);
  if (!g || !v || !(g.nx > 1 && g.nz > 1) || v.length !== g.nx * g.nz) return null;
  const cell = g.cell ?? g.dx ?? 1,
    cx = typeof cell === 'number' ? cell : cell[0],
    cz = typeof cell === 'number' ? cell : cell[cell.length - 1];
  let o = g.origin ? Array.from(g.origin) : [g.x0 ?? 0, 0, g.z0 ?? 0];
  if (o.length === 2) o = [o[0], 0, o[1]];
  const h = { kind: 'field', nx: g.nx, nz: g.nz, cell: [cx, cz], origin: o };
  if (typeof g.level === 'number') h.level = g.level;
  if (typeof sim.height === 'function') {
    let k = -1,
      best = 0;
    for (let j = 1; j < g.nz - 1; j++)
      for (let i = 1; i < g.nx - 1; i++) {
        const q = j * g.nx + i,
          dv = Math.abs(v[q] - v[q + 1]) + Math.abs(v[q] - v[q + g.nx]);
        if (dv > best) {
          best = dv;
          k = q;
        }
      }
    if (k < 0) return { ...h, unsure: true };
    const i = k % g.nx,
      j = (k - i) / g.nx;
    let pick = null;
    for (const sh of [0, 0.5])
      for (const oy of o[1] ? [o[1], 0] : [0]) {
        let err = 0;
        for (const [a, b] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [-1, 0],
        ]) {
          const y = sim.height(o[0] + (i + a + sh) * cx, o[2] + (j + b + sh) * cz, sim.time ?? 0);
          err += Math.abs(y - (v[k + a + b * g.nx] + oy));
        }
        if (!pick || err < pick.err - 1e-9) pick = { err, sh, oy };
      }
    if (pick.err < Math.max(1e-3, best)) {
      h.origin = [o[0], pick.oy, o[2]];
      if (pick.sh) h.centered = true;
      const u = 0.7,
        w = 0.2,
        h00 = v[k],
        h10 = v[k + 1],
        h01 = v[k + g.nx],
        h11 = v[k + g.nx + 1];
      const y = sim.height(o[0] + (i + pick.sh + u) * cx, o[2] + (j + pick.sh + w) * cz, sim.time ?? 0) - pick.oy;
      const bil = (h00 + (h10 - h00) * u) * (1 - w) + (h01 + (h11 - h01) * u) * w,
        tri = h00 + (h10 - h00) * u + (h11 - h10) * w;
      h.filter = Math.abs(y - bil) < Math.abs(y - tri) ? 'bilinear' : 'triangle';
      h.primary = true;
    } else {
      h.origin = [o[0], 0, o[2]];
      h.other = true;
    }
  }
  return h;
}

function mergeDecls(sim, user) {
  const out = new Map();
  const norm = (d) => (typeof d === 'string' ? { kind: d } : { ...d });
  const known = isKind;
  for (const [id, d] of entriesOf(simHints(sim))) {
    if (typeof d === 'string') {
      if (known(d)) out.set(id, { kind: d });
      continue;
    }
    if (!d || typeof d !== 'object' || ArrayBuffer.isView(d) || Array.isArray(d)) continue;
    const n = {};
    for (const k of [
      'stride',
      'nx',
      'nz',
      'ny',
      'cell',
      'origin',
      'comps',
      'tolerance',
      'attrTolerance',
      'idIndex',
      'step',
      'radius',
      'layout',
      'link',
      'maxJump',
      'centered',
      'filter',
      'level',
      'x0',
      'z0',
    ])
      if (d[k] !== undefined) n[k] = d[k];
    const k = known(d.kind) ? d.kind : known(d.type) ? d.type : n.nx ? 'field' : null;
    if (!k) continue;
    n.kind = k;
    out.set(id, n);
  }
  for (const [id, d] of entriesOf(user)) out.set(id, { ...(out.get(id) || {}), ...norm(d) });
  return out;
}

function simDriver(source, o) {
  const factory = typeof source === 'function' ? source : null;
  let sim = factory ? null : source;
  const initial = !factory && sim.save ? cloneState(sim.save()) : null;
  const drv = {
    get sim() {
      return sim;
    },
    begin(t0, shot) {
      if (factory) sim = factory(t0, shot);
      else if (o.reset) o.reset(sim, t0, shot);
      else if (initial !== null) sim.load(cloneState(initial));
      else if (sim.reset) sim.reset(t0, shot);
      else throw new Error('timeline: simulation needs save/load, reset, or a factory function');
      if (o.setup) o.setup(sim, t0, shot);
    },
    step(t, dt, i) {
      if (o.before) o.before(t, dt, sim, i);
      const r = o.inputs ? sim.step(dt, o.inputs(t, dt, sim, i)) : sim.step(dt);
      if (o.after) o.after(t, dt, sim, r, i);
    },
    output: () => (o.output ? o.output(sim) : sim.output()),
    canSave: !!(factory || (sim.save && sim.load)),
    save: () => (o.state ? { sim: sim.save(), ext: o.state.save() } : sim.save()),
    load: (s) => {
      if (o.state) {
        sim.load(s.sim);
        o.state.load(s.ext);
      } else sim.load(s);
    },
  };
  return drv;
}

function simRate(source, o) {
  const s = typeof source === 'function' ? {} : source;
  return o.hz ?? s.hz ?? (s.dt ? 1 / s.dt : 60);
}

const POS_KEY = /^(.*[.:/])(position|positions|pos)$/;
const ATTR_KEY =
  /^(vel|velocity|velocities|size|sizes|radius|radii|age|ages|life|mass|kind|type|id|ids|alpha|opacity)$/;
const guessWidth = (k) =>
  /^(vel|velocity|velocities|normal|color|colour)$/.test(k) ? 3 : /^(rot|rotation|quat|orientation)$/.test(k) ? 4 : 1;

function findSplitSets(map, decls) {
  const keys = [...entriesOf(map)].map(([k]) => k).filter((k) => typeof k === 'string');
  const sets = [];
  for (const k of keys) {
    const m = POS_KEY.exec(k);
    if (!m) continue;
    const name = k.slice(0, -m[2].length - 1),
      pre = m[1];
    const d = decls.get(k) || decls.get(name);
    if (d && d.kind && normKind(d.kind) !== 'particles') continue;
    const sib = keys.filter((o) => o !== k && o.startsWith(pre) && !/[.:/]/.test(o.slice(pre.length)));
    if (!sib.some((o) => ATTR_KEY.test(o.slice(pre.length))) && !(d && d.kind)) continue;
    sets.push({
      name,
      pos: k,
      attrs: sib.map((o) => ({ key: o, short: o.slice(pre.length), w: 0 })),
      layout: null,
      stride: 0,
    });
  }
  return sets;
}

function fixLayout(set, map, force) {
  const n = lookup(map, set.pos).length / 3;
  if (!n && !force) return false;
  let off = 3;
  set.layout = [[set.pos, 0, 3]];
  set.idKey = null;
  for (const a of set.attrs) {
    const v = lookup(map, a.key);
    if (/^ids?$/.test(a.short)) {
      set.idKey = a.key;
      continue;
    }
    a.w = n ? v.length / n : guessWidth(a.short);
    if (!(a.w >= 1) || a.w % 1) {
      a.w = 0;
      continue;
    }
    set.layout.push([a.key, off, a.w]);
    off += a.w;
  }
  set.stride = off;
  return true;
}

function foldSet(set, map, into) {
  const P = lookup(map, set.pos),
    n = P.length / 3,
    S = set.stride;
  const data = into ? grow(into.data, n * S) : new Float32Array(n * S);
  for (const [key, off, w] of set.layout) {
    const v = lookup(map, key);
    for (let i = 0; i < n; i++) for (let c = 0; c < w; c++) data[i * S + off + c] = v[i * w + c];
  }
  const r = into || { kind: 'particles', stride: S };
  r.count = n;
  r.data = data;
  r.stride = S;
  if (set.idKey) r.ids = lookup(map, set.idKey);
  return r;
}

function unfold(H, layout, data, n, S, idKey, ids) {
  if (idKey) {
    const c = H.get(idKey, 'particles', 1),
      out = H.size(c, n);
    c.count = n;
    for (let i = 0; i < n; i++) out[i] = ids[i];
  }
  for (let q = 0; q < layout.length; q++) {
    const key = layout[q][0],
      off = layout[q][1],
      w = layout[q][2];
    const c = H.get(key, 'particles', w),
      out = H.size(c, n * w);
    c.count = n;
    for (let i = 0; i < n; i++) for (let k = 0; k < w; k++) out[i * w + k] = data[i * S + off + k];
  }
}

function alignLive(a, b, dt, out) {
  const S = a.stride,
    h = a.hint,
    A = a.data,
    B = b.data;
  let j = 0;
  for (let i = 0; i < a.n; i++) {
    const o = i * S;
    out[i] = -1;
    let px = A[o],
      py = A[o + 1],
      pz = A[o + 2],
      R = 0.1;
    if (h.vel >= 0) {
      const vx = A[o + h.vel] * dt,
        vy = A[o + h.vel + 1] * dt,
        vz = A[o + h.vel + 2] * dt;
      px += vx;
      py += vy;
      pz += vz;
      R = 0.5 * Math.sqrt(vx * vx + vy * vy + vz * vz) + 20 * dt * dt + 1e-3;
    }
    for (let g = 0; g < 64 && j + g < b.n; g++) {
      const q = (j + g) * S;
      if (h.age >= 0 && Math.abs(B[q + h.age] - A[o + h.age] - dt) > 0.25 * dt + 1e-4) continue;
      const dx = B[q] - px,
        dy = B[q + 1] - py,
        dz = B[q + 2] - pz;
      if (dx * dx + dy * dy + dz * dz <= R * R) {
        out[i] = j + g;
        j += g + 1;
        break;
      }
    }
  }
  return out;
}

const ROT_KEY = /^(rotation|rotations|quaternion|quaternions|quat|quats|orientation|orientations|orient)$/;
function findPoseSets(map, decls) {
  const sets = [],
    keys = [...entriesOf(map)].map(([k]) => k).filter((k) => typeof k === 'string');
  for (const k of keys) {
    const m = /^(.*?)(positions?|translations?|pos)$/.exec(k);
    if (!m) continue;
    const rk = keys.find((o) => o !== k && o.startsWith(m[1]) && ROT_KEY.test(o.slice(m[1].length)));
    if (!rk) continue;
    const P = lookup(map, k),
      Q = lookup(map, rk);
    if (!P || !Q || P.length === undefined || !P.length || (P.length / 3) * 4 !== Q.length) continue;
    const name = m[1].replace(/[.:/]$/, '') || 'poses';
    if (decls.get(k)?.kind || decls.get(rk)?.kind || lookup(map, name) !== undefined) continue;
    sets.push({ name, pos: k, rot: rk, n: P.length / 3, buf: new Float32Array((P.length / 3) * 7) });
  }
  return sets;
}
function poseAdapter(decls, enabled) {
  let sets = null,
    member = null;
  const lists = new Map();
  const fn = (src) => {
    if (!enabled) return src;
    if (!sets) {
      sets = findPoseSets(src, decls);
      member = new Set(sets.flatMap((s) => [s.pos, s.rot]));
    }
    let any = sets.length > 0;
    if (!any)
      for (const [, v] of entriesOf(src))
        if (Array.isArray(v) && v.length && v[0] && typeof v[0] === 'object') {
          any = true;
          break;
        }
    if (!any) return src;
    const out = new Map();
    for (const [k, v] of entriesOf(src)) {
      if (member.has(k)) continue;
      if (Array.isArray(v) && v.length && v[0] && typeof v[0] === 'object') {
        let b = lists.get(k);
        if (!b || b.length !== v.length * 7) lists.set(k, (b = new Float32Array(v.length * 7)));
        for (let i = 0; i < v.length; i++) {
          toTRS(v[i], SLOT_TRS);
          for (let c = 0; c < 7; c++) b[i * 7 + c] = SLOT_TRS[c];
        }
        if (!decls.get(k)?.kind) decls.set(k, { ...decls.get(k), kind: 'transform', stride: 7 });
        out.set(k, b);
      } else out.set(k, v);
    }
    for (const s of sets) {
      const P = lookup(src, s.pos),
        Q = lookup(src, s.rot);
      for (let i = 0; i < s.n; i++) {
        for (let c = 0; c < 3; c++) s.buf[i * 7 + c] = P[i * 3 + c];
        for (let c = 0; c < 4; c++) s.buf[i * 7 + 3 + c] = Q[i * 4 + c];
      }
      if (!decls.get(s.name)?.kind)
        decls.set(s.name, { ...decls.get(s.name), kind: 'transform', stride: 7, meta: { pos: s.pos, rot: s.rot } });
      out.set(s.name, s.buf);
    }
    return out;
  };
  return fn;
}
function unfoldPose(H, meta, d) {
  const n = d.length / 7,
    a = H.get(meta.pos, 'offsets', 3),
    b = H.get(meta.rot, 'vector', 4),
    P = H.size(a, n * 3),
    Q = H.size(b, n * 4);
  a.count = b.count = n;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) P[i * 3 + c] = d[i * 7 + c];
    for (let c = 0; c < 4; c++) Q[i * 4 + c] = d[i * 7 + 3 + c];
  }
}

function chanShape(id, raw, decls) {
  const d = chanDecl(null, id, raw),
    u = decls.get(id);
  const decl = u ? { ...d, ...u } : d;
  const kind = inferKind(raw, decl.kind || decl.nx ? decl : null);
  return { kind, decl };
}

function flatOf(raw) {
  if (typeof raw === 'number' || typeof raw === 'boolean') return null;
  if (raw.length !== undefined) return raw;
  if (isPose(raw)) return null;
  return raw.heights ?? raw.value ?? raw.data ?? raw.values ?? raw.positions ?? null;
}

function makeSlot(id, raw, decls) {
  const { kind, decl } = chanShape(id, raw, decls);
  const slot = {
    id,
    kind,
    decl,
    stride: 0,
    len: 0,
    n: 0,
    data: new Float32Array(0),
    ids: null,
    step: !!decl.step,
    fixedIds: false,
  };
  if (kind === 'transform') {
    const v = flatOf(raw);
    slot.stride = v ? decl.stride || (v.length > 16 ? 7 : v.length) : 10;
    slot.obj = !v;
  } else if (kind === 'particles') {
    const tmp = { id, decl };
    initParticles(tmp, raw, flatOf(raw) || []);
    slot.stride = tmp.stride;
    slot.pending = tmp.pendingStride;
    slot.tmp = tmp;
  } else if (kind === 'vector' && decl.step === undefined) {
    const v = flatOf(raw);
    slot.step =
      typeof raw === 'boolean' ||
      (v && ArrayBuffer.isView(v) && !(v instanceof Float32Array) && !(v instanceof Float64Array));
  }
  return slot;
}

const SLOT_TRS = new Float64Array(10);
function grow(a, n, C = Float32Array) {
  return a && a.length >= n ? a : new C(Math.max(n, a ? a.length * 2 : 0, 16));
}

function fillSlot(slot, raw) {
  if (slot.kind === 'particles') {
    const inl = raw.length === undefined;
    if (slot.pending || (inl && raw.positions && raw.attributes)) {
      const r = collectParticles(slot.tmp, raw, flatOf(raw) || []);
      slot.stride = slot.tmp.stride;
      slot.pending = slot.tmp.pendingStride;
      slot.n = r.n;
      slot.len = r.n * slot.stride;
      slot.data = grow(slot.data, slot.len);
      slot.data.set(r.data);
      if (r.ids) {
        slot.ids = grow(slot.ids, r.n, Float64Array);
        slot.ids.set(r.ids);
      }
      return;
    }
    const v = flatOf(raw),
      S = slot.stride;
    const n = inl ? (raw.count ?? (raw.ids ? raw.ids.length : v.length / S)) : Math.floor(v.length / S);
    slot.n = n;
    slot.len = n * S;
    slot.data = grow(slot.data, slot.len);
    for (let i = 0; i < slot.len; i++) slot.data[i] = v[i];
    const ii = slot.decl.idIndex;
    if ((inl && raw.ids) || ii !== undefined) {
      slot.ids = grow(slot.ids, n, Float64Array);
      for (let i = 0; i < n; i++) slot.ids[i] = ii !== undefined && !(inl && raw.ids) ? v[i * S + ii] : raw.ids[i];
    }
    return;
  }
  if (slot.kind === 'transform' && slot.obj) {
    slot.data = grow(slot.data, 10);
    slot.data.set(toTRS(raw, SLOT_TRS));
    slot.len = 10;
    return;
  }
  const v = flatOf(raw);
  if (!v) {
    slot.data = grow(slot.data, 1);
    slot.data[0] = +raw;
    slot.len = 1;
    return;
  }
  if (
    slot.len &&
    v.length !== slot.len &&
    !slot.decl.kind &&
    slot.kind !== 'transform' &&
    slot.kind !== 'field' &&
    v.length % 3 === 0
  ) {
    slot.kind = 'particles';
    slot.stride = 3;
    return fillSlot(slot, raw);
  }
  slot.data = grow(slot.data, v.length);
  slot.data.set(v);
  slot.len = v.length;
}

function blendTransforms(a, b, w, out, len, S) {
  if (S === 16) {
    for (let i = 0; i < len; i += 16) {
      decomposeMatrix(a.subarray(i, i + 16), BL_A);
      decomposeMatrix(b.subarray(i, i + 16), BL_B);
      blendTransforms(BL_A, BL_B, w, BL_A, 10, 10);
      out.set(composeMatrix(BL_A, BL_M), i);
    }
    return;
  }
  for (let i = 0; i < len; i += S) {
    for (let c = 0; c < 3; c++) out[i + c] = a[i + c] + (b[i + c] - a[i + c]) * w;
    let d = 0;
    for (let c = 3; c < 7; c++) d += a[i + c] * b[i + c];
    const sg = d < 0 ? -1 : 1;
    let l = 0;
    for (let c = 3; c < 7; c++) {
      const q = a[i + c] + (sg * b[i + c] - a[i + c]) * w;
      BL_Q[c - 3] = q;
      l += q * q;
    }
    l = 1 / Math.sqrt(l || 1);
    for (let c = 0; c < 4; c++) out[i + 3 + c] = BL_Q[c] * l;
    for (let c = 7; c < S; c++) out[i + c] = a[i + c] + (b[i + c] - a[i + c]) * w;
  }
}
const BL_A = new Float64Array(10),
  BL_B = new Float64Array(10),
  BL_M = new Float32Array(16),
  BL_Q = new Float64Array(4);

function outHolder() {
  const map = new Map(),
    chans = new Map();
  return {
    map,
    chans,
    get(id, kind, stride) {
      let c = chans.get(id);
      if (!c) {
        c = { id, kind, stride, count: 0, len: -1, data: new Float32Array(0), ids: null, view: null, views: new Map() };
        chans.set(id, c);
      }
      return c;
    },
    size(c, len) {
      if (c.data.length < len || (c.kind !== 'particles' && c.data.length !== len)) {
        c.data = new Float32Array(c.kind === 'particles' ? Math.max(len, c.data.length * 2, 48) : len);
        c.views.clear();
        c.len = -1;
      }
      if (c.len !== len) {
        c.len = len;
        let v = c.views.get(len);
        if (!v) {
          v = len === c.data.length ? c.data : c.data.subarray(0, len);
          c.views.set(len, v);
        }
        c.view = v;
        if (!c.hidden) map.set(c.id, v);
      }
      return c.data;
    },
  };
}

export function createSimPlayer(source, o = {}) {
  if (source instanceof Uint8Array || source instanceof ArrayBuffer)
    source = loadTrack(source, o.loop !== undefined ? { loop: o.loop } : {});
  if (source && typeof source.frameAt === 'function') return bakedPlayer(source, o);
  const drv = simDriver(source, o);
  const hz = simRate(source, o);
  let decls = mergeDecls(drv.sim, o.channels);
  const H = outHolder();
  let A = new Map(),
    B = new Map();
  const idIndex = new Map();
  const interp = o.interp === false || o.interp === 'none' ? 'none' : o.interp || 'ahead';
  let sets = null,
    member = new Set(),
    link = new Int32Array(64),
    adapt = null;
  const only = o.only ? new Set(o.only) : null;
  const take = (M) => {
    for (const s of M.values()) s.seen = false;
    if (!adapt) adapt = poseAdapter(decls, o.split !== false);
    const src = adapt(drv.output());
    if (!sets) {
      sets = o.split === false ? [] : findSplitSets(src, decls);
      for (const st of sets) {
        member.add(st.pos);
        for (const a of st.attrs) member.add(a.key);
        st.tmp = {};
      }
    }
    for (const st of sets) {
      if ((only && !only.has(st.name)) || decls.get(st.name)?.skip) continue;
      if (!st.layout && !fixLayout(st, src, false)) continue;
      const r = foldSet(st, src, st.tmp);
      let s = M.get(st.name);
      if (!s) {
        s = {
          id: st.name,
          kind: 'particles',
          decl: decls.get(st.name) || {},
          stride: st.stride,
          len: 0,
          n: 0,
          data: new Float32Array(0),
          ids: null,
          set: st,
          hint: layoutHint(st.layout),
        };
        M.set(st.name, s);
      }
      fillSlot(s, r);
      s.seen = true;
    }
    for (const [id, raw] of entriesOf(src)) {
      if (raw === null || raw === undefined || member.has(id) || (only && !only.has(id))) continue;
      const d = decls.get(id);
      if (d && d.skip) continue;
      let s = M.get(id);
      if (!s) {
        if (typeof raw === 'object' && raw.length === 0 && !(d && d.kind)) {
          s = makeSlot(id, raw, new Map([[id, { kind: 'particles', stride: 3 }]]));
        } else s = makeSlot(id, raw, decls);
        if (s.kind === 'particles' && s.decl.layout) s.hint = layoutHint(s.decl.layout);
        M.set(id, s);
      }
      fillSlot(s, raw);
      s.seen = true;
    }
    for (const s of M.values())
      if (!s.seen) {
        if (s.kind === 'particles') {
          s.n = 0;
          s.len = 0;
        }
      }
  };
  const emit = (s) => {
    const c = H.get(s.id, s.kind, s.stride);
    c.kind = s.kind;
    c.stride = s.stride;
    c.hidden = !!s.set || !!(s.decl.meta && s.decl.meta.rot);
    const out = H.size(c, s.len);
    c.count = s.kind === 'particles' ? s.n : s.stride ? s.len / s.stride : s.len;
    if (s.ids) {
      c.ids = grow(c.ids, s.n, Float64Array);
      for (let i = 0; i < s.n; i++) c.ids[i] = s.ids[i];
    }
    return out;
  };
  const show = (mix, w) => {
    showAll(mix, w);
    for (const [id, b] of B) if (b.decl.meta && b.decl.meta.rot) unfoldPose(H, b.decl.meta, H.chans.get(id).data);
    for (const st of sets || []) {
      if ((only && !only.has(st.name)) || decls.get(st.name)?.skip) continue;
      const c = H.chans.get(st.name);
      if (c && st.layout) {
        unfold(H, st.layout, c.data, c.count, st.stride, st.idKey, c.ids);
      } else for (const k of [st.pos, ...st.attrs.map((a) => a.key)]) H.size(H.get(k, 'particles', 0), 0);
    }
  };
  const showAll = (mix, w) => {
    for (const [id, b] of B) {
      const a = mix ? A.get(id) : null;
      if (!a) {
        const out = emit(b);
        for (let i = 0; i < b.len; i++) out[i] = b.data[i];
        continue;
      }
      if (a.kind === 'particles' || b.kind === 'particles') {
        if (a.kind !== 'particles') {
          a.kind = 'particles';
          a.stride = 3;
          a.n = a.len / 3;
        }
        if (b.kind !== 'particles') {
          b.kind = 'particles';
          b.stride = 3;
          b.n = b.len / 3;
        }
        const out = emit(a),
          S = a.stride,
          ii = a.decl.idIndex;
        if (a.ids && b.ids) {
          idIndex.clear();
          for (let j = 0; j < b.n; j++) idIndex.set(b.ids[j], j);
        }
        const same = a.n === b.n || a.decl.link === 'index';
        const guided = a.hint && !(a.ids && b.ids) && (a.hint.vel >= 0 || a.hint.age >= 0);
        if (guided) {
          link = grow(link, a.n, Int32Array);
          alignLive(a, b, 1 / hz, link);
        }
        for (let i = 0; i < a.n; i++) {
          const j = a.ids && b.ids ? (idIndex.get(a.ids[i]) ?? -1) : guided ? link[i] : same && i < b.n ? i : -1;
          for (let c = 0; c < S; c++) {
            const p = a.data[i * S + c];
            out[i * S + c] = j < 0 || c === ii ? p : p + (b.data[j * S + c] - p) * w;
          }
        }
        continue;
      }
      const out = emit(b);
      if (a.len !== b.len || b.step) {
        for (let i = 0; i < a.len && i < b.len; i++) out[i] = a.data[i];
      } else if (b.kind === 'transform') blendTransforms(a.data, b.data, w, out, b.len, b.stride);
      else for (let i = 0; i < b.len; i++) out[i] = a.data[i] + (b.data[i] - a.data[i]) * w;
    }
  };
  let shotNow = [0, 0];
  const canSave = drv.canSave;
  const clock = createClock({
    hz,
    start: o.start,
    duration: o.duration,
    cuts: o.cuts,
    loop: o.loop,
    seed: o.seed,
    preroll: o.preroll,
    checkpoint: o.checkpoint,
    maxBytes: o.maxBytes,
    maxCheckpoints: o.maxCheckpoints,
    jumpAfter: o.jumpAfter,
    copy: o.copy,
    interp: interp === 'none' ? 'none' : interp,
    capture: {
      shift() {
        const t = A;
        A = B;
        B = t;
      },
      take() {
        if (interp !== 'none') take(B);
      },
      show(mix, w) {
        if (interp === 'none') take(B);
        show(mix, w);
      },
    },
    reset(t0, i) {
      shotNow = [t0, i];
      drv.begin(t0, i);
      if (typeof source === 'function') decls = mergeDecls(drv.sim, o.channels);
    },
    step(t, dt, rng, i) {
      drv.step(t, dt, i);
    },
    save: canSave ? () => ({ s: drv.save(), at: shotNow }) : undefined,
    load: canSave
      ? (st) => {
          if (st.at[1] !== shotNow[1] || !drv.sim) {
            if (typeof source === 'function') drv.begin(st.at[0], st.at[1]);
            shotNow = st.at;
          }
          drv.load(st.s);
        }
      : undefined,
  });
  const player = {
    live: true,
    clock,
    hz,
    get sim() {
      return drv.sim;
    },
    get time() {
      return clock.time;
    },
    get jumped() {
      return clock.jumped;
    },
    seek(t) {
      clock.seek(t);
      return player;
    },
    output: () => H.map,
    get: (id) => H.map.get(id),
    count: (id) => H.chans.get(id)?.count ?? 0,
    particles: (id) => H.chans.get(id) || null,
    preheat: (until, maxSteps) => clock.preheat(until, maxSteps),
  };
  return player;
}

function bakedPlayer(track, o) {
  const H = outHolder(),
    list = [];
  for (const id of track.ids) {
    const inf = track.info(id),
      c = H.get(id, inf.kind, inf.stride || 0);
    const e = { id, inf, c };
    if (inf.kind === 'particles') {
      e.p = { count: 0, data: new Float32Array(inf.length), ids: new Float64Array(inf.maxCount) };
      c.ids = e.p.ids;
      c.data = e.p.data;
      c.hidden = inf.split;
      H.size(c, 0);
      if (inf.split) {
        e.split = inf.layout;
        unfold(H, e.split, c.data, 0, inf.stride, inf.idKey, c.ids);
      }
    } else if (inf.kind === 'transform' && inf.sourceStride === 16) {
      c.stride = 16;
      c.count = inf.count;
      H.size(c, 16 * inf.count);
      e.mat = true;
    } else if (inf.kind === 'transform' && !inf.sourceStride && inf.stride === 7) {
      c.stride = 10;
      c.count = 1;
      H.size(c, 10).fill(1);
      e.tmp = new Float32Array(7);
    } else {
      if (inf.meta && inf.meta.rot) {
        c.hidden = true;
        e.pose = inf.meta;
      }
      H.size(c, inf.length);
      c.count = inf.kind === 'transform' ? inf.count : inf.length;
      e.s = track.bind(id, c.data);
      if (e.pose) unfoldPose(H, e.pose, c.data);
    }
    list.push(e);
  }
  const jumpAfter = o.jumpAfter ?? 0.25;
  let last = NaN;
  const player = {
    live: false,
    track,
    time: track.start,
    jumped: true,
    clock: null,
    sim: null,
    seek(t) {
      for (let i = 0; i < list.length; i++) {
        const e = list[i];
        if (e.p) {
          track.particles(t, e.id, e.p);
          e.c.count = e.p.count;
          H.size(e.c, e.p.count * e.inf.stride);
          if (e.split) unfold(H, e.split, e.c.data, e.p.count, e.inf.stride, e.inf.idKey, e.c.ids);
        } else if (e.mat) track.matrix(t, e.id, e.c.data);
        else if (e.tmp) e.c.data.set(track.sample(t, e.id, e.tmp));
        else {
          e.s(t);
          if (e.pose) unfoldPose(H, e.pose, e.c.data);
        }
      }
      let cut = false;
      for (const c of track.cuts) if (last < c && t >= c) cut = true;
      player.jumped = !(t - last >= 0 && t - last <= jumpAfter) || cut;
      last = t;
      player.time = t;
      return player;
    },
    output: () => H.map,
    get: (id) => H.map.get(id),
    count: (id) => H.chans.get(id)?.count ?? 0,
    particles: (id) => H.chans.get(id) || null,
    preheat: () => true,
  };
  return player;
}

export function bakeSim(source, o = {}) {
  const hz = simRate(source, o),
    fps = o.fps ?? Math.min(hz, 30);
  const start = o.start ?? 0,
    duration = o.duration ?? (o.end !== undefined ? o.end - start : NaN);
  if (!(duration >= 0) || !Number.isFinite(duration)) throw new Error('bakeSim: duration must be finite');
  const drv = simDriver(source, o);
  const grid = makeGrid(start, duration, fps, o.cuts);
  let decls = mergeDecls(drv.sim, o.channels);
  const bo = { ...o, channels: decls, subframes: 0, autoParticles: o.autoParticles ?? true };
  const col = createCollector(grid, bo);
  const preroll = Math.max(0, Math.round((o.preroll ?? 0) * hz)),
    dt = 1 / hz;
  const now = () => (globalThis.performance ? performance.now() : Date.now());
  const stats = { frames: grid.frames, steps: 0, hz, fps, stepMs: 0, rawBytes: 0 };
  const events = (o.events || []).slice();
  let simMs = 0;
  const pending = new Set(),
    hints = new Map(),
    only = o.only ? new Set(o.only) : null;
  let sets = null;
  const member = new Set(),
    adapt = poseAdapter(decls, o.split !== false);
  const record = (f) => {
    const m = new Map(),
      src = adapt(drv.output());
    if (!sets) {
      sets = (o.split === false ? [] : findSplitSets(src, decls)).filter((st) => {
        member.add(st.pos);
        for (const a of st.attrs) member.add(a.key);
        return !(only && !only.has(st.name)) && !decls.get(st.name)?.skip;
      });
    }
    for (const st of sets) {
      const P = lookup(src, st.pos);
      if (!P.length) continue;
      if (!st.layout) {
        fixLayout(st, src, true);
        const user = decls.get(st.name) || decls.get(st.pos) || {};
        decls.set(st.name, {
          ...user,
          kind: 'particles',
          stride: st.stride,
          layout: st.layout,
          split: st.idKey || true,
        });
      }
      const r = foldSet(st, src, null);
      stats.rawBytes += r.data.length * 4;
      m.set(st.name, r);
    }
    for (const [id, raw] of entriesOf(src)) {
      if (raw === null || raw === undefined || member.has(id) || (only && !only.has(id))) continue;
      let d = decls.get(id);
      if (d && d.skip) continue;
      const v = flatOf(raw);
      if (v) stats.rawBytes += v.length * 4;
      if (!col.chans.has(id)) {
        const inl = typeof raw === 'object' && raw.length === undefined;
        const gh = !inl && v && !(d && (d.kind || d.nx)) ? gridHint(drv.sim, v) : null;
        if (gh) {
          if (gh.unsure) pending.add(id);
          else hints.set(id, gh);
          d = { ...gh, ...d };
          decls.set(id, d);
        } else if (!inl && typeof raw === 'object' && !(d && d.kind)) {
          d = { absolute: true, hold: true, ...d };
          decls.set(id, d);
        } else if (d && normKind(d.kind) === 'transform' && v && !d.stride && v.length >= 7)
          decls.set(id, { ...d, stride: v.length === 10 || v.length === 16 ? v.length : 7 });
        else if (d && normKind(d.kind) === 'vector') decls.set(id, { hold: true, ...d });
      } else if (pending.has(id)) {
        const gh = gridHint(drv.sim, v);
        if (gh && !gh.unsure) {
          pending.delete(id);
          hints.set(id, gh);
        }
      }
      m.set(id, raw);
    }
    col.add(f, m, false);
  };
  grid.shots.forEach((s, si) => {
    drv.begin(s.t0, si);
    const simT0 = typeof drv.sim.time === 'number' ? drv.sim.time + preroll / hz : 0;
    if (typeof source === 'function' && si === 0)
      for (const [id, d] of mergeDecls(drv.sim, o.channels)) decls.set(id, d);
    let k = -preroll;
    const adv = (target) => {
      const a = now();
      while (k < target) {
        drv.step(s.t0 + (k + 1) / hz, dt, k);
        k++;
        stats.steps++;
      }
      simMs += now() - a;
    };
    adv(0);
    for (let i = 0; i < s.n; i++) {
      const f = s.first + i;
      adv(Math.round((gridTime(grid, f) - s.t0) * hz));
      record(f);
      if (o.onProgress) o.onProgress((f + 1) / grid.frames, gridTime(grid, f));
    }
    if (o.collectEvents) {
      for (const e of o.collectEvents(drv.sim, s.t0, si) || []) events.push(e);
    } else if (o.recordEvents !== false) {
      const ev = typeof drv.sim.events === 'function' ? drv.sim.events() : drv.sim.events;
      if (Array.isArray(ev))
        for (const e of ev)
          if (e && Number.isFinite(e.t)) {
            const t = s.t0 + (e.t - simT0);
            if (t >= s.t0 - 1e-9 && t <= s.t1 + 1e-9) events.push({ ...e, t });
          }
    }
  });
  for (const st of sets || [])
    if (!st.layout) {
      fixLayout(st, drv.output(), true);
      decls.set(st.name, { kind: 'particles', stride: st.stride, layout: st.layout, split: true });
      col.add(0, new Map([[st.name, { kind: 'particles', count: 0, data: new Float32Array(0) }]]), false);
    }
  let prim = null;
  for (const h of hints.values()) if (h.primary && !prim) prim = h;
  for (const ch of col.chans.values()) {
    if (ch.kind !== 'field' || !(hints.has(ch.id) || pending.has(ch.id))) continue;
    let h = hints.get(ch.id) || gridHint(drv.sim, ch.first);
    if (!h.primary)
      h = {
        ...h,
        origin: [h.origin[0], 0, h.origin[2]],
        centered: prim ? prim.centered : false,
        filter: prim ? prim.filter : h.filter,
      };
    const user = lookup(o.channels, ch.id),
      probe = { id: ch.id, decl: { ...h, ...(typeof user === 'object' ? user : {}) } };
    initField(probe, ch.first, ch.first);
    ch.field = probe.field;
  }
  const gain = o.gain ?? drv.sim?.gain;
  const meta = { ...(o.meta || {}), simHz: hz };
  if (gain !== undefined && gain !== 1) {
    meta.gain = gain;
    stats.gain = gain;
  }
  const a = now();
  const bytes = encodeCollected(col, { ...bo, meta, events });
  stats.encodeMs = now() - a;
  stats.stepMs = stats.steps ? simMs / stats.steps : 0;
  stats.bytes = bytes.length;
  return { bytes, track: loadTrack(bytes), stats };
}

export function writeInto(track, id, target, o = {}) {
  const inf = track.info(id);
  if (!inf) throw new Error(`writeInto: no channel ${id}`);
  const perFrame = !ArrayBuffer.isView(target);
  const D = inf.kind === 'offsets' ? 3 : inf.kind === 'field' ? inf.comps : 1;
  const stride = o.stride ?? D,
    offset = o.offset ?? 0;
  const count = o.count ?? (o.map ? o.map.length : inf.length / D);
  const fstride = o.frameStride ?? count * stride;
  const frames = o.frames ?? (perFrame ? target.length : Math.floor(target.length / fstride));
  const time = o.time || ((i) => (o.t0 ?? track.start) + i / (o.fps ?? track.fps));
  const add = (o.mode ?? (inf.kind === 'offsets' && !inf.absolute ? 'add' : 'set')) === 'add';
  const gain = o.scale ?? 1;
  if (inf.kind === 'transform') {
    const M = new Float32Array(16 * inf.count),
      w = o.stride ?? 16;
    for (let f = 0; f < frames; f++) {
      const dst = perFrame ? target[f] : target,
        base = (perFrame ? 0 : f * (o.frameStride ?? w * inf.count)) + offset;
      if (w === 16) {
        track.matrix(time(f), id, M);
        for (let i = 0; i < M.length; i++) dst[base + i] = M[i];
      } else {
        const v = track.sample(time(f), id);
        for (let i = 0; i < v.length; i++) dst[base + i] = v[i];
      }
    }
    return target;
  }
  const s = track.bind(id);
  let list = inf.active;
  if (o.map || !add || inf.kind !== 'offsets') list = Int32Array.from({ length: count }, (_, i) => i);
  for (let f = 0; f < frames; f++) {
    const v = s(time(f)),
      dst = perFrame ? target[f] : target,
      base = (perFrame ? 0 : f * fstride) + offset;
    for (let q = 0; q < list.length; q++) {
      const i = list[q],
        src = o.map ? o.map[i] : i;
      if (src < 0) continue;
      for (let c = 0; c < D; c++) {
        const x = v[src * D + c] * gain;
        if (add) dst[base + i * stride + c] += x;
        else dst[base + i * stride + c] = x;
      }
    }
  }
  return target;
}

export function bindTransfer(source, target, o = {}) {
  const S = source.positions || source,
    Tg = target.positions || target;
  const ns = S.length / 3,
    nt = Tg.length / 3,
    K = Math.max(1, Math.min(o.k ?? 4, ns));
  let lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < S.length; i++) {
    const c = i % 3;
    if (S[i] < lo[c]) lo[c] = S[i];
    if (S[i] > hi[c]) hi[c] = S[i];
  }
  const ext = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-6);
  const h = o.cell ?? Math.max((ext / Math.max(1, Math.sqrt(ns))) * 1.5, ext / 256);
  const key = (x, y, z) => ((x + 512) * 4096 + (y + 512)) * 4096 + (z + 512);
  const cells = new Map();
  const ci = (v, c) => Math.floor((v - lo[c]) / h);
  for (let i = 0; i < ns; i++) {
    const k = key(ci(S[3 * i], 0), ci(S[3 * i + 1], 1), ci(S[3 * i + 2], 2));
    const l = cells.get(k);
    if (l) l.push(i);
    else cells.set(k, [i]);
  }
  const idx = new Int32Array(nt * K),
    wt = new Float32Array(nt * K),
    bd = new Float64Array(K),
    bi = new Int32Array(K);
  let deviation = 0;
  const maxR = Math.ceil(ext / h) + 1;
  for (let t = 0; t < nt; t++) {
    const x = Tg[3 * t],
      y = Tg[3 * t + 1],
      z = Tg[3 * t + 2],
      cx = ci(x, 0),
      cy = ci(y, 1),
      cz = ci(z, 2);
    bd.fill(Infinity);
    bi.fill(-1);
    const consider = (i) => {
      const d = (S[3 * i] - x) ** 2 + (S[3 * i + 1] - y) ** 2 + (S[3 * i + 2] - z) ** 2;
      if (d >= bd[K - 1]) return;
      for (let k = 0; k < K; k++)
        if (
          bi[k] >= 0 &&
          bd[k] === d &&
          S[3 * bi[k]] === S[3 * i] &&
          S[3 * bi[k] + 1] === S[3 * i + 1] &&
          S[3 * bi[k] + 2] === S[3 * i + 2]
        )
          return;
      let k = K - 1;
      while (k > 0 && bd[k - 1] > d) {
        bd[k] = bd[k - 1];
        bi[k] = bi[k - 1];
        k--;
      }
      bd[k] = d;
      bi[k] = i;
    };
    const far = cx < -8 || cy < -8 || cz < -8 || cx > maxR + 8 || cy > maxR + 8 || cz > maxR + 8;
    if (far) for (let i = 0; i < ns; i++) consider(i);
    else
      for (let r = 0; r <= maxR + 8; r++) {
        for (let a = -r; a <= r; a++)
          for (let b = -r; b <= r; b++) {
            const edge = Math.abs(a) === r || Math.abs(b) === r;
            for (let c = -r; c <= r; c += edge || r === 0 ? 1 : 2 * r) {
              const l = cells.get(key(cx + a, cy + b, cz + c));
              if (l) for (const i of l) consider(i);
            }
          }
        if (bd[K - 1] <= (r * h) ** 2) break;
        if (r > 12) {
          bd.fill(Infinity);
          bi.fill(-1);
          for (let i = 0; i < ns; i++) consider(i);
          break;
        }
      }
    const d0 = Math.sqrt(bd[0]);
    if (d0 > deviation) deviation = d0;
    let sum = 0;
    const exact = d0 <= (o.snap ?? ext * 1e-6);
    for (let k = 0; k < K; k++) {
      const w = bi[k] < 0 ? 0 : exact ? (k === 0 ? 1 : 0) : 1 / (bd[k] + 1e-20);
      idx[t * K + k] = Math.max(0, bi[k]);
      wt[t * K + k] = w;
      sum += w;
    }
    for (let k = 0; k < K; k++) wt[t * K + k] /= sum || 1;
  }
  const run = (src, out, add, list) => {
    const n = list ? list.length : nt;
    for (let q = 0; q < n; q++) {
      const t = list ? list[q] : q;
      let x = 0,
        y = 0,
        z = 0;
      for (let k = t * K; k < t * K + K; k++) {
        const w = wt[k];
        if (w === 0) continue;
        const i = idx[k] * 3;
        x += w * src[i];
        y += w * src[i + 1];
        z += w * src[i + 2];
      }
      if (add) {
        out[3 * t] += x;
        out[3 * t + 1] += y;
        out[3 * t + 2] += z;
      } else {
        out[3 * t] = x;
        out[3 * t + 1] = y;
        out[3 * t + 2] = z;
      }
    }
    return out;
  };
  return {
    k: K,
    index: idx,
    weight: wt,
    deviation,
    count: nt,
    apply: (src, out = new Float32Array(nt * 3)) => run(src, out, false, null),
    add: (src, out) => run(src, out, true, null),
    bind(track, id) {
      const s = track.bind(id),
        on = new Uint8Array(ns),
        act = [];
      for (const v of track.info(id).active) on[v] = 1;
      for (let t = 0; t < nt; t++)
        for (let k = 0; k < K; k++)
          if (wt[t * K + k] > 0 && on[idx[t * K + k]]) {
            act.push(t);
            break;
          }
      const list = Int32Array.from(act),
        out = new Float32Array(nt * 3);
      return {
        active: list,
        out,
        sample: (t) => run(s(t), out, false, list),
        add: (t, dst) => run(s(t), dst, true, list),
      };
    },
  };
}
