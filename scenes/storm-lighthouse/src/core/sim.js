import { unpackU8 } from '../engine/zstd.js';

import { LOOP, LOOPING, wrapSim } from './world.js';

export function fixedStep({ create, step, clone, hz = 60, warmup = 0, checkpoint = 1 }) {
  const dt = 1 / hz,
    every = Math.max(1, Math.round(checkpoint * hz)),
    total = Math.round(LOOP * hz);
  const copy = clone || ((s) => (ArrayBuffer.isView(s) ? s.slice() : structuredClone(s)));
  const marks = new Map();
  let cur = create(),
    k = 0;
  for (let i = -Math.round(warmup * hz); i < 0; i++) step(cur, wrapSim(i * dt), dt, i);
  marks.set(0, copy(cur));
  return {
    hz,
    dt,
    get steps() {
      return k;
    },
    at(t) {
      const goal = Math.min(total - 1, Math.floor(wrapSim(t) * hz + 1e-6));
      let best = Math.floor(goal / every) * every;
      while (!marks.has(best)) best -= every;
      if (goal < k || best > k) {
        cur = copy(marks.get(best));
        k = best;
      }
      while (k < goal) {
        step(cur, k * dt, dt, k);
        k++;
        if (k % every === 0 && !marks.has(k)) marks.set(k, copy(cur));
      }
      return cur;
    },
    bake(rate, read) {
      const n = Math.round(LOOP * rate),
        size = read(this.at(0)).length,
        data = new Float32Array(n * size);
      for (let i = 0; i < n; i++) data.set(read(this.at(i / rate)), i * size);
      return { data, frames: n, size, t0: 0, rate, loop: LOOPING };
    },
  };
}

export function tableSampler({ data, frames, size, t0 = 0, rate, loop = false }) {
  const out = new Float32Array(size);
  return (t) => {
    let f = (loop ? wrapSim(t - t0) : t - t0) * rate;
    f = loop ? f % frames : Math.min(frames - 1, Math.max(0, f));
    const a = Math.min(frames - 1, Math.floor(f)),
      b = loop ? (a + 1) % frames : Math.min(frames - 1, a + 1),
      w = f - a;
    for (let i = 0; i < size; i++) out[i] = data[a * size + i] + (data[b * size + i] - data[a * size + i]) * w;
    return out;
  };
}

export async function loadAsset(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('missing asset ' + new URL(url).pathname.split('/').pop());
  let b = new Uint8Array(await r.arrayBuffer());
  b = await unpackU8(b);
  return b;
}

export async function openSim(ctx, desc) {
  let mode = ctx?.options?.simMode || desc.mode || 'live';
  if (!desc[mode]) mode = mode === 'live' ? 'cached' : 'live';
  const B = desc[mode];
  if (!B) throw new Error(`sim ${desc.id}: no backend`);
  let impl;
  if (B.open) impl = await B.open(ctx);
  else if (mode === 'live') {
    const s = fixedStep(B);
    impl = { sample: (t) => (B.read ? B.read(s.at(t)) : s.at(t)) };
  } else {
    let table = B;
    if (B.url) table = await B.decode(await loadAsset(B.url));
    else if (B.bake) table = fixedStep(B.bake).bake(B.bake.rate || 30, B.bake.read);
    impl = { sample: tableSampler(table) };
  }
  const t0 = desc.t0 ?? 0,
    len = desc.t1 === undefined ? LOOP : (LOOPING ? wrapSim(desc.t1 - t0) : desc.t1 - t0) || LOOP;
  const sim = {
    id: desc.id,
    mode,
    bounds: desc.bounds || null,
    t0,
    t1: desc.t1 ?? LOOP,
    active: (t) => len >= LOOP || (LOOPING ? wrapSim(t - t0) < len : t >= t0 && t < t0 + len),
    sample: (t, fr, enc) => impl.sample(t, fr, enc),
    dispose: () => impl.dispose?.(),
  };
  ctx?.sims?.set(sim.id, sim);
  return sim;
}
