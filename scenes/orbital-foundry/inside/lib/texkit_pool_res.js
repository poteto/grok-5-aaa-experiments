export function createResidency({ surfaces, capacity, perFrame = 32, fadeFrames = 8 }) {
  const S = surfaces.map((s, i) => {
    let n = 0;
    const off = s.levels.map((l) => {
      const o = n;
      n += l.nx * l.ny;
      return o;
    });
    return { ...s, i, off, per: n, layers: s.layers || 1, pinned: s.pinned ?? s.levels.length - 1 };
  });
  let total = 0;
  for (const s of S) {
    s.base = total;
    total += s.per * s.layers;
  }
  const key = (s, layer, level, x, y) => {
    const q = S[s];
    return q.base + layer * q.per + q.off[level] + y * q.levels[level].nx + x;
  };
  const page = (k) => {
    let i = S.length - 1;
    while (i > 0 && S[i].base > k) i--;
    const q = S[i],
      r = k - q.base,
      layer = Math.floor(r / q.per),
      o = r - layer * q.per;
    let level = 0;
    while (level + 1 < q.off.length && q.off[level + 1] <= o) level++;
    const nx = q.levels[level].nx,
      c = o - q.off[level];
    return { s: i, layer, level, x: c % nx, y: Math.floor(c / nx) };
  };
  const res = new Map(),
    free = [],
    shots = new Map();
  for (let i = capacity - 1; i >= 0; i--) free.push(i);
  let tick = 0,
    pending = 0,
    baked = 0,
    fresh = [];
  for (const q of S)
    for (let l = 0; l < q.layers; l++)
      for (let v = q.levels.length - 1; v >= q.pinned; v--)
        for (let y = 0; y < q.levels[v].ny; y++)
          for (let x = 0; x < q.levels[v].nx; x++) {
            const k = key(q.i, l, v, x, y),
              slot = free.pop();
            res.set(k, { slot, pin: true, used: 0, born: -1e9, level: v });
            fresh.push({ key: k, slot });
          }
  const room = free.length;
  const want = (keys, out) => {
    for (const k of keys) {
      if (!(k >= 0 && k < total)) continue;
      let { s, layer, level, x, y } = page(k);
      const q = S[s];
      while (level < q.pinned) {
        const c = key(s, layer, level, x, y);
        if (out.has(c)) break;
        out.set(c, level);
        level++;
        x >>= 1;
        y >>= 1;
      }
    }
    return out;
  };
  const order = (m) => [...m.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map((e) => e[0]);
  function update(requests, { exact = false, ahead = [], budget = perFrame } = {}) {
    tick++;
    const load = fresh,
      evict = [];
    fresh = [];
    const W = want(requests || [], new Map());
    let list = order(W).slice(0, room);
    if (!exact && ahead && ahead.length !== 0 && list.length < room) {
      const A = want(ahead, new Map());
      for (const k of list) A.delete(k);
      list = list.concat(order(A).slice(0, room - list.length));
    }
    const keep = new Set(list);
    const drop = (k) => {
      const r = res.get(k);
      res.delete(k);
      free.push(r.slot);
      evict.push({ key: k, slot: r.slot });
    };
    if (exact) {
      for (const [k, r] of res) if (!r.pin && !keep.has(k)) drop(k);
      for (const k of list) {
        const r = res.get(k);
        if (r) {
          r.born = -1e9;
          r.used = tick;
        } else {
          const slot = free.pop();
          res.set(k, { slot, used: tick, born: -1e9, level: W.get(k) });
          load.push({ key: k, slot });
          baked++;
        }
      }
      pending = 0;
      return { load, evict, resident: res.size };
    }
    const miss = [];
    for (const k of list) {
      const r = res.get(k);
      if (r) r.used = tick;
      else miss.push(k);
    }
    const n = Math.min(miss.length, budget);
    if (free.length < n) {
      const old = [...res.entries()]
        .filter(([k, r]) => !r.pin && !keep.has(k))
        .sort((a, b) => a[1].used - b[1].used || a[1].level - b[1].level || a[0] - b[0]);
      for (const [k] of old) {
        if (free.length >= n) break;
        drop(k);
      }
    }
    for (let i = 0; i < n && free.length; i++) {
      const k = miss[i],
        slot = free.pop();
      res.set(k, { slot, used: tick, born: tick, level: page(k).level });
      load.push({ key: k, slot });
      baked++;
    }
    pending = Math.max(0, miss.length - n);
    return { load, evict, resident: res.size };
  }
  const slot = (k) => res.get(k)?.slot ?? -1;
  const fade = (k) => {
    const r = res.get(k);
    return r ? Math.min(1, (tick - r.born + 1) / Math.max(1, fadeFrames)) : 0;
  };
  function table(s, layer) {
    const q = S[s],
      out = [];
    for (let v = q.levels.length - 1; v >= 0; v--) {
      const { nx, ny } = q.levels[v],
        T = (out[v] = []);
      for (let y = 0; y < ny; y++)
        for (let x = 0; x < nx; x++) {
          const sl = slot(key(s, layer, v, x, y));
          T.push(sl >= 0 ? { slot: sl, level: v } : out[v + 1][(y >> 1) * q.levels[v + 1].nx + (x >> 1)]);
        }
    }
    return out;
  }
  const stats = () => {
    const levels = [];
    for (const r of res.values()) levels[r.level] = (levels[r.level] || 0) + 1;
    return { pages: res.size, capacity, levels: Array.from(levels, (v) => v || 0), pending, baked };
  };
  return {
    key,
    page,
    update,
    slot,
    fade,
    table,
    stats,
    remember: (s, k) => shots.set(s, [...k]),
    recall: (s) => shots.get(s) || [],
  };
}
