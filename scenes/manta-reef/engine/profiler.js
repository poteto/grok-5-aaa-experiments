export function createProfiler(device, enabled) {
  if (!enabled || !device.features.has('timestamp-query')) return null;
  const MAX = 256,
    bytes = MAX * 8 * 2;
  const set = device.createQuerySet({ type: 'timestamp', count: MAX * 2, label: 'profiler' });
  const resolved = device.createBuffer({ size: bytes, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
  let names = [],
    scope = 'engine',
    pending = false,
    free = [],
    avg = {},
    cpu = {},
    frames = 0,
    t0 = 0;
  const mix = (o, sum) => {
    for (const k in sum) o[k] = k in o ? o[k] + (sum[k] - o[k]) * 0.15 : sum[k];
    for (const k in o) if (!(k in sum)) o[k] *= 0.85;
  };
  return {
    cpu,
    get passes() {
      return frames ? { ...avg } : undefined;
    },
    scope(name) {
      scope = name;
    },
    cpuBegin(name) {
      scope = name;
      t0 = performance.now();
    },
    cpuEnd() {
      const d = performance.now() - t0;
      cpu[scope] = scope in cpu ? cpu[scope] + (d - cpu[scope]) * 0.05 : d;
    },
    begin(enc) {
      names = [];
      if (pending) return false;
      for (const k of ['beginRenderPass', 'beginComputePass']) {
        const f = enc[k].bind(enc);
        enc[k] = (d = {}) => {
          if (d.timestampWrites || names.length >= MAX) return f(d);
          const i = names.push(scope) * 2 - 2;
          return f({
            ...d,
            timestampWrites: { querySet: set, beginningOfPassWriteIndex: i, endOfPassWriteIndex: i + 1 },
          });
        };
      }
      return true;
    },
    end(enc) {
      if (!names.length) return null;
      const got = names,
        n = got.length * 2,
        size = n * 8;
      const rb =
        free.pop() || device.createBuffer({ size: bytes, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      enc.resolveQuerySet(set, 0, n, resolved, 0);
      enc.copyBufferToBuffer(resolved, 0, rb, 0, size);
      pending = true;
      return () =>
        rb.mapAsync(GPUMapMode.READ).then(
          () => {
            const q = new BigUint64Array(rb.getMappedRange(0, size));
            const sum = {};
            let last = 0n;
            for (let i = 0; i < got.length; i++) {
              const a = q[i * 2],
                b = q[i * 2 + 1];
              sum[got[i]] ??= 0;
              if (b <= a || a === 0n) continue;
              const s = a > last ? a : last;
              if (b > s) {
                const ms = Number(b - s) / 1e6;
                if (ms < 200) sum[got[i]] += ms;
              }
              if (b > last) last = b;
            }
            rb.unmap();
            free.push(rb);
            mix(avg, sum);
            frames++;
            pending = false;
          },
          () => {
            pending = false;
          },
        );
    },
  };
}

const DRAW = ['update', 'drawShadow', 'afterShadow', 'drawOpaque', 'composite', 'drawTransparent', 'afterTransparent'];

export async function measureByOmission(engine, frame, { times, frames = 4, rounds = 2, by = 'module' } = {}) {
  const q = engine.device.queue,
    D = engine.duration;
  times ||= [0.1, 0.35, 0.6, 0.85].map((f) => f * D);
  const targets = {};
  const add = (n, o, h) => {
    if (typeof o[h] === 'function') (targets[n] ||= []).push([o, h]);
  };
  for (const m of engine.modules) {
    const parts =
      by === 'parts' && m.parts && typeof m.parts === 'object'
        ? Object.entries(m.parts).map(([k, p]) => [`${m.name}.${k}`, p])
        : [[m.name, m]];
    for (const [n, p] of parts) for (const h of DRAW) add(by === 'stage' ? h : n, p, h);
  }
  const hooks = engine.afterShadowHooks.slice();
  const hookOwner = by === 'stage' ? 'afterShadow' : 'afterShadow';
  const disable = (names) => {
    const undo = [];
    for (const n of names) {
      for (const [o, h] of targets[n] || []) {
        undo.push([o, h, o[h]]);
        o[h] = undefined;
      }
      if (n === hookOwner && hooks.length && engine.afterShadowHooks.length) {
        engine.afterShadowHooks.length = 0;
        undo.push(null);
      }
    }
    return () => {
      for (const u of undo.reverse())
        if (u) u[0][u[1]] = u[2];
        else engine.afterShadowHooks.push(...hooks);
    };
  };
  const tex = engine.device.createTexture({
    size: [engine.width, engine.height],
    format: engine.outFormat,
    usage: GPUTextureUsage.RENDER_ATTACHMENT,
  });
  engine.offscreen = tex;
  const batch = async (n = frames) => {
    frame(times[0]);
    await q.onSubmittedWorkDone();
    const t0 = performance.now();
    for (const t of times) for (let i = 0; i < n; i++) frame((t + i / 60) % D);
    await q.onSubmittedWorkDone();
    return (performance.now() - t0) / (n * times.length);
  };
  const names = Object.keys(targets);
  if (hooks.length && !targets[hookOwner]) names.push(hookOwner);
  const full = [],
    without = Object.fromEntries([...names, '*'].map((n) => [n, []]));
  const med = (a) => {
    const s = [...a].sort((x, y) => x - y);
    return s[s.length >> 1];
  };
  const r3 = (x) => Math.round(x * 1000) / 1000;
  try {
    await batch(2);
    for (let r = 0; r < rounds; r++) {
      for (let i = 0; i < names.length; i++) {
        if (i % 4 === 0) full.push(await batch());
        const undo = disable([names[i]]);
        try {
          without[names[i]].push(await batch());
        } finally {
          undo();
        }
      }
      const undo = disable(names);
      try {
        without['*'].push(await batch());
      } finally {
        undo();
      }
      full.push(await batch());
    }
  } finally {
    engine.offscreen = null;
    engine.resetHistory?.();
    tex.destroy();
  }
  const total = med(full);
  const passes = { base: r3(med(without['*'])) };
  for (const n of names) passes[n] = r3(Math.max(0, total - med(without[n])));
  return { totalMs: r3(total), passes };
}
