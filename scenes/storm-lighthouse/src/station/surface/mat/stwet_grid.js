export const SLOTS = 4;
const HEAD = 8,
  GH = 16,
  DATA0 = 128;
const CAP = 4 * 1024 * 1024;
const align = (n) => Math.ceil(n / 64) * 64;
const input = () => (globalThis.crownWetInput ||= {});
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' && v !== undefined ? +v : d);
const isArr = (a) => a && typeof a === 'object' && a.length !== undefined;
const f32 = (a) =>
  a instanceof Float32Array
    ? a
    : a instanceof Uint8Array || a instanceof Uint8ClampedArray
      ? Float32Array.from(a, (v) => v / 255)
      : Float32Array.from(a);

export function makeGrid(ctx, loop, looping) {
  const d = ctx.device,
    E = ctx.engine;
  const buf = d.createBuffer({
    label: 'crownWet',
    size: CAP * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC,
  });
  const head = new Float32Array(DATA0);
  const live = new Map();
  const bad = new WeakSet();
  const hooks = [];
  let headDirty = true;
  const fail = (id, g, why) => {
    if (g && typeof g === 'object') {
      if (bad.has(g)) return null;
      bad.add(g);
    }
    console.warn(`crownWet: grid "${id}" not used: ${why}`);
    return null;
  };
  function alloc(n) {
    const used = [...live.values()].sort((a, b) => a.at - b.at);
    let at = DATA0;
    for (const r of used) {
      if (r.at - at >= n) return at;
      at = r.at + r.size;
    }
    return at + n <= CAP ? at : -1;
  }
  function shape(id, g) {
    const nx = Math.floor(num(g.nx, 0)),
      nz = Math.floor(num(g.nz, 0)),
      cell = num(g.cell, 0);
    if (nx < 2 || nz < 2) return fail(id, g, 'nx and nz must be at least 2');
    if (!(cell > 0)) return fail(id, g, 'cell must be a positive size in metres');
    const n = nx * nz,
      frames = Math.max(1, Math.floor(num(g.frames, 1)));
    const mode = g.arrive !== undefined && g.arrive !== null ? 2 : frames > 1 ? 1 : 0;
    const nData = mode === 1 ? n * frames : n;
    if (!g.gpu) {
      if (!isArr(g.data) || g.data.length < nData) return fail(id, g, `data needs ${nData} values`);
      if (mode === 2 && (!isArr(g.arrive) || g.arrive.length < n)) return fail(id, g, `arrive needs ${n} values`);
    }
    if (mode === 1 && !(num(g.dt, 0) > 0)) return fail(id, g, 'a sequence needs dt > 0');
    if (isArr(g.top) && g.top.length < n) return fail(id, g, `top needs ${n} values`);
    const hasTop = isArr(g.top) || (g.gpu && g.top === true);
    const oArr = align(nData),
      oTop = oArr + (mode === 2 ? align(n) : 0);
    return {
      nx,
      nz,
      cell,
      n,
      frames: mode === 1 ? frames : 1,
      mode,
      nData,
      hasTop,
      oArr,
      oTop,
      size: oTop + (hasTop ? align(n) : 0),
    };
  }
  function upload(r, g, only) {
    const put = (a, at, n) => {
      if (isArr(a)) d.queue.writeBuffer(buf, at * 4, f32(a), 0, n);
    };
    put(only || g.data, r.at, r.nData);
    if (only) return;
    if (r.mode === 2) put(g.arrive, r.at + r.oArr, r.n);
    if (r.hasTop) put(g.top, r.at + r.oTop, r.n);
  }
  function place(id, g) {
    if (!g || typeof g !== 'object') return null;
    if (bad.has(g)) return null;
    const old = live.get(id);
    const s = shape(id, g);
    if (!s) {
      if (old) {
        live.delete(id);
        headDirty = true;
      }
      return null;
    }
    let at = old && old.size >= s.size ? old.at : -1;
    if (old) live.delete(id);
    if (live.size >= SLOTS) {
      headDirty = true;
      return fail(id, g, `at most ${SLOTS} grids`);
    }
    if (at < 0) at = alloc(s.size);
    if (at < 0) {
      headDirty = true;
      return fail(id, g, `needs ${s.size} floats; the buffer holds ${CAP - DATA0} in all`);
    }
    const r = { ...s, id, at, g, version: g.version };
    live.set(id, r);
    headDirty = true;
    if (g.gpu) d.queue.writeBuffer(buf, at * 4, new Float32Array(s.size));
    upload(r, g);
    return r;
  }
  function writeHead() {
    head.fill(0);
    head[0] = E?.off?.has('crownwet') ? 0 : 1;
    head[2] = loop;
    head[3] = api.keepDefault;
    let k = 0;
    for (const r of live.values()) {
      const g = r.g,
        o = HEAD + k * GH;
      const dec = g.decay === Infinity ? 1e6 : Math.max(0.01, num(g.decay, 8));
      const wrap = g.loop === undefined ? looping : !!g.loop;
      head.set(
        [
          num(g.x0, 0),
          num(g.z0, 0),
          r.cell,
          r.mode,
          r.nx,
          r.nz,
          r.at,
          r.frames,
          num(g.t0, 0),
          num(g.dt, 1),
          dec,
          Math.max(0, num(g.gain, 1)),
          r.mode === 2 ? r.at + r.oArr : 0,
          r.hasTop ? r.at + r.oTop : -Math.max(0, num(g.top, 0)),
          Math.min(1, Math.max(0, num(g.keepDefault, 0))),
          (wrap ? 1 : 0) + 2 * Math.round(Math.min(60, Math.max(0, num(g.hold, 1.5))) * 10),
        ],
        o,
      );
      k++;
    }
    head[1] = k;
    d.queue.writeBuffer(buf, 0, head);
    headDirty = false;
  }
  function sync(fr, enc) {
    if (fr)
      for (const fn of [...hooks]) {
        try {
          fn(fr, enc, api);
        } catch (e) {
          console.warn('crownWet: onFrame failed', e);
          hooks.splice(hooks.indexOf(fn), 1);
        }
      }
    const I = input();
    for (const id of [...live.keys()])
      if (!I[id]) {
        live.delete(id);
        headDirty = true;
      }
    for (const id in I) {
      const g = I[id],
        r = live.get(id);
      if (!r || r.g !== g) place(id, g);
      else if (r.version !== g.version) {
        const s = shape(id, g);
        if (s && s.size === r.size && s.mode === r.mode && s.nx === r.nx && s.nz === r.nz && s.hasTop === r.hasTop) {
          Object.assign(r, s, { version: g.version });
          upload(r, g);
          headDirty = true;
        } else place(id, g);
      }
    }
    const on = E?.off?.has('crownwet') ? 0 : 1;
    if (headDirty || head[0] !== on || head[3] !== Math.fround(api.keepDefault)) writeHead();
  }
  const handle = (r) =>
    r && {
      id: r.id,
      buffer: buf,
      offset: r.at * 4,
      size: align(r.nData) * 4,
      count: r.nData,
      arriveOffset: r.mode === 2 ? (r.at + r.oArr) * 4 : null,
      topOffset: r.hasTop ? (r.at + r.oTop) * 4 : null,
      planeSize: align(r.n) * 4,
    };
  const api = {
    version: 1,
    buffer: buf,
    capacity: CAP - DATA0,
    maxGrids: SLOTS,
    loop,
    keepDefault: 1,
    get input() {
      return input();
    },
    set(g, id = g?.id ?? 'main') {
      input()[id] = g;
      const r = place(String(id), g);
      if (!r) delete input()[id];
      writeHead();
      return handle(r);
    },
    reserve(g, id = g?.id ?? 'main') {
      return api.set({ ...g, gpu: true }, id);
    },
    update(id = 'main', data) {
      const r = live.get(String(id));
      if (!r) return false;
      if (data && data.length < r.nData) return false;
      if (data) r.g.data = data;
      if (!r.g.data) {
        headDirty = true;
        return true;
      }
      upload(r, r.g, r.g.data);
      headDirty = true;
      return true;
    },
    remove(id = 'main') {
      delete input()[id];
      live.delete(String(id));
      writeHead();
    },
    clear() {
      for (const id in input()) delete input()[id];
      live.clear();
      writeHead();
    },
    onFrame(fn) {
      hooks.push(fn);
      return () => {
        const i = hooks.indexOf(fn);
        if (i >= 0) hooks.splice(i, 1);
      };
    },
    list: () =>
      [...live.values()].map((r) => ({
        id: r.id,
        mode: ['values', 'sequence', 'timed'][r.mode],
        nx: r.nx,
        nz: r.nz,
        frames: r.frames,
        cell: r.cell,
        x0: r.g.x0,
        z0: r.g.z0,
      })),
    sync,
  };
  sync(null, null);
  return api;
}

export const GRID_WGSL = /* wgsl */ `
fn stWetOn() -> bool { return stWetBuf[0] > 0.5 && su.stWet > 0.0; }
fn stWetCell(o: i32, c: i32, t: f32) -> f32 {
  let mode = i32(stWetBuf[o + 3]); let n = i32(stWetBuf[o + 4]) * i32(stWetBuf[o + 5]); let at = i32(stWetBuf[o + 6]);
  if (mode == 0) { return stWetBuf[at + c]; }
  let L = stWetBuf[2]; let pk = i32(stWetBuf[o + 15]); let wrap = (pk & 1) == 1; let dec = stWetBuf[o + 10];
  if (mode == 1) {
    let nf = i32(stWetBuf[o + 7]); let dt = stWetBuf[o + 9];
    var a = t - stWetBuf[o + 8];
    if (wrap) { a -= L * floor(a / L); }
    if (a < 0.0) { return 0.0; }
    let u = a / dt; let i = i32(floor(u));
    if (i < nf - 1) { return mix(stWetBuf[at + i * n + c], stWetBuf[at + (i + 1) * n + c], u - f32(i)); }
    let last = stWetBuf[at + (nf - 1) * n + c];
    if (wrap && f32(nf) * dt > L - 0.5 * dt) { return mix(last, stWetBuf[at + c], saturate((a - f32(nf - 1) * dt) / max(L - f32(nf - 1) * dt, 1e-3))); }
    return last * exp(-(a - f32(nf - 1) * dt) / dec);
  }
  let w = stWetBuf[at + c];
  if (w <= 0.0) { return 0.0; }
  var a = t - stWetBuf[i32(stWetBuf[o + 12]) + c];
  if (wrap) { a -= L * floor(a / L); }
  if (a < 0.0) { return 0.0; }
  let hold = f32(pk >> 1) * 0.1;
  var e = smoothstep(0.0, 0.4, a) * exp(-max(a - hold, 0.0) / dec);
  if (wrap) { e *= 1.0 - smoothstep(L - 3.0, L, a); }
  return w * e;
}
fn stWetTap(o: i32, c: i32, y: f32, t: f32) -> f32 {
  var w = stWetCell(o, c, t);
  let tp = stWetBuf[o + 13];
  if (tp > 0.0) { w *= 1.0 - smoothstep(stWetBuf[i32(tp) + c], stWetBuf[i32(tp) + c] + 1.5, y); }
  else if (tp < 0.0) { w *= 1.0 - smoothstep(-tp, -tp + 1.5, y); }
  return w;
}
fn stWetGrid(P: vec3f) -> vec2f {
  var w = 0.0; var keep = stWetBuf[3];
  let cnt = min(i32(stWetBuf[1]), ${SLOTS});
  for (var k = 0; k < cnt; k++) {
    let o = ${HEAD} + k * ${GH};
    let cell = stWetBuf[o + 2]; let sz = vec2f(stWetBuf[o + 4], stWetBuf[o + 5]);
    let g = (P.xz - vec2f(stWetBuf[o], stWetBuf[o + 1])) / cell;
    if (any(g < vec2f(0.0)) || any(g > sz)) { continue; }
    let edge = min(g, sz - g) * cell;
    let inside = smoothstep(0.0, max(cell, 2.0), min(edge.x, edge.y));
    keep = min(keep, mix(1.0, stWetBuf[o + 14], inside));
    let q = clamp(g - 0.5, vec2f(0.0), sz - 1.0);
    let i0 = min(vec2i(floor(q)), vec2i(sz) - 2); let f = q - vec2f(i0);
    let nx = i32(sz.x); let c = i0.y * nx + i0.x; let t = frame.camPos.w;
    let v = mix(mix(stWetTap(o, c, P.y, t), stWetTap(o, c + 1, P.y, t), f.x), mix(stWetTap(o, c + nx, P.y, t), stWetTap(o, c + nx + 1, P.y, t), f.x), f.y);
    w = max(w, v * stWetBuf[o + 11] * smoothstep(0.0, cell, min(edge.x, edge.y)));
  }
  return vec2f(clamp(w, 0.0, 1.0), keep);
}
`;
