const NONE = -1;
function hashKey(k) {
  let h = Math.imul((k | 0) ^ Math.imul((k * 2.3283064365386963e-10) | 0, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0xc2b2ae35);
  return h ^ (h >>> 16);
}

class KeyMap {
  constructor(n) {
    let size = 64;
    while (size < n * 2) size *= 2;
    this.keys = new Float64Array(size).fill(NONE);
    this.vals = new Int32Array(size);
    this.mask = size - 1;
    this.count = 0;
  }
  get(k) {
    const K = this.keys,
      m = this.mask;
    for (let i = hashKey(k) & m; ; i = (i + 1) & m) {
      const c = K[i];
      if (c === k) return this.vals[i];
      if (c === NONE) return -1;
    }
  }
  set(k, v) {
    if ((this.count + 1) * 2 > this.mask) this.grow();
    const K = this.keys,
      m = this.mask;
    let i = hashKey(k) & m;
    while (K[i] !== NONE && K[i] !== k) i = (i + 1) & m;
    if (K[i] === NONE) {
      K[i] = k;
      this.count++;
    }
    this.vals[i] = v;
  }
  del(k) {
    const K = this.keys,
      V = this.vals,
      m = this.mask;
    let i = hashKey(k) & m;
    while (K[i] !== k) {
      if (K[i] === NONE) return;
      i = (i + 1) & m;
    }
    this.count--;
    for (let j = (i + 1) & m; K[j] !== NONE; j = (j + 1) & m) {
      const h = hashKey(K[j]) & m;
      if (((j - h) & m) >= ((j - i) & m)) {
        K[i] = K[j];
        V[i] = V[j];
        i = j;
      }
    }
    K[i] = NONE;
  }
  clear(list, n) {
    if (n * 8 > this.mask) this.keys.fill(NONE);
    else {
      const K = this.keys,
        m = this.mask,
        at = (this.at ||= new Int32Array(K.length));
      for (let t = 0; t < n; t++) {
        const k = list[t];
        let i = hashKey(k) & m;
        while (K[i] !== k && K[i] !== NONE) i = (i + 1) & m;
        at[t] = i;
      }
      for (let t = 0; t < n; t++) K[at[t]] = NONE;
    }
    this.count = 0;
  }
  grow() {
    const K = this.keys,
      V = this.vals,
      size = K.length * 2;
    this.keys = new Float64Array(size).fill(NONE);
    this.vals = new Int32Array(size);
    this.mask = size - 1;
    this.count = 0;
    this.at = null;
    for (let i = 0; i < K.length; i++) if (K[i] !== NONE) this.set(K[i], V[i]);
  }
}

class DenseMap {
  constructor(n) {
    this.a = new Int32Array(n).fill(-1);
  }
  get(k) {
    const v = this.a[k];
    return v === undefined ? -1 : v;
  }
  set(k, v) {
    this.a[k] = v;
  }
  del(k) {
    this.a[k] = -1;
  }
  clear(list, n) {
    const a = this.a;
    for (let t = 0; t < n; t++) a[list[t]] = -1;
  }
}
let lastR = null;
export function keyOf(s, layer, level, x, y) {
  return lastR.key(s, layer, level, x, y);
}
export function decode(key) {
  return lastR.page(key);
}

export function makeLevels(W, H, page = 128, maxLevels = 32) {
  const out = [];
  let nx = Math.max(1, Math.ceil(W / page)),
    ny = Math.max(1, Math.ceil(H / page));
  for (;;) {
    out.push({ nx, ny });
    if ((nx === 1 && ny === 1) || out.length >= maxLevels) return out;
    nx = (nx + 1) >> 1;
    ny = (ny + 1) >> 1;
  }
}

export function createResidency({
  surfaces = [],
  capacity = 2048,
  perFrame = 32,
  fadeFrames,
  fadeSeconds,
  fps = 60,
  overflow = 'bias',
  biasStep = 0.25,
  relax = 12,
  moves = false,
  grace = 12,
  reserve = 0,
  gate = 0,
  aheadFade = false,
  keepSlots = false,
  stableSlots = false,
  pinInCapacity = true,
  loadPinned = true,
  hold = 4,
  maxTable = 1 << 20,
  denseLimit = 1 << 22,
  rememberMax = 0,
} = {}) {
  const keep = !!(keepSlots || stableSlots);
  const fadeLen = fadeSeconds != null ? fadeSeconds : fadeFrames != null ? fadeFrames / fps : 0.25;
  capacity = Math.max(0, Math.floor(capacity));
  const S = surfaces.map((sf, i) => {
    const levels = (sf.levels || []).map((l) =>
      Array.isArray(l) ? { nx: l[0], ny: l[1] } : { nx: l.nx ?? l.w ?? l[0], ny: l.ny ?? l.h ?? l[1] },
    );
    const layers = Math.max(1, (Array.isArray(sf.layers) ? sf.layers.length : sf.layers) | 0);
    const pinned =
      sf.pinned == null ? Math.max(0, levels.length - 1) : Math.max(0, Math.min(levels.length, sf.pinned | 0));
    return { i, id: sf.id ?? i, levels, layers, pinned, block: new Int32Array(levels.length * layers) };
  });
  const byId = new Map();
  let identity = true;
  for (const sf of S) {
    byId.set(sf.id, sf);
    if (sf.id !== sf.i) identity = false;
  }
  const surf = identity ? (s) => S[s] : (s) => byId.get(s) ?? S[s];
  let maxL = 0,
    nB = 0;
  for (const sf of S) {
    maxL = Math.max(maxL, sf.levels.length);
    nB += sf.levels.length * sf.layers;
  }
  const bBase = new Float64Array(nB + 1),
    bS = new Int32Array(nB),
    bLayer = new Int32Array(nB),
    bLevel = new Int32Array(nB);
  const bNx = new Int32Array(nB),
    bNy = new Int32Array(nB),
    bUp = new Int32Array(nB).fill(-1),
    bPin = new Uint8Array(nB);
  let b = 0,
    total = 0,
    nPinned = 0;
  for (let L = maxL - 1; L >= 0; L--)
    for (const sf of S) {
      if (L >= sf.levels.length) continue;
      const { nx, ny } = sf.levels[L];
      for (let l = 0; l < sf.layers; l++, b++) {
        sf.block[L * sf.layers + l] = b;
        bBase[b] = total;
        bS[b] = sf.i;
        bLayer[b] = l;
        bLevel[b] = L;
        bNx[b] = nx;
        bNy[b] = ny;
        if (L + 1 < sf.levels.length) bUp[b] = sf.block[(L + 1) * sf.layers + l];
        if (L >= sf.pinned) {
          bPin[b] = 1;
          nPinned += nx * ny;
        }
        total += nx * ny;
      }
    }
  bBase[nB] = total;
  if (total > Number.MAX_SAFE_INTEGER) throw new Error(`texkit_res: ${total} virtual pages exceed safe integer keys`);
  if (pinInCapacity && nPinned > capacity)
    throw new Error(`texkit_res: ${nPinned} pinned pages exceed capacity ${capacity}`);
  let lastB = 0;
  const blockOf = (k) => {
    if (k >= bBase[lastB] && k < bBase[lastB + 1]) return lastB;
    let lo = 0,
      hi = nB - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (bBase[mid] <= k) lo = mid;
      else hi = mid - 1;
    }
    return (lastB = lo);
  };
  const valid = (k) => k >= 0 && k < total && Math.floor(k) === k;
  const upKey = (k, bb) => {
    const u = bUp[bb];
    if (u < 0) return NONE;
    const o = k - bBase[bb],
      nx = bNx[bb],
      y = Math.floor(o / nx),
      x = o - y * nx;
    let px = x >>> 1,
      py = y >>> 1;
    if (px >= bNx[u]) px = bNx[u] - 1;
    if (py >= bNy[u]) py = bNy[u] - 1;
    return bBase[u] + py * bNx[u] + px;
  };
  const key = (s, layer, level, x, y) => {
    const sf = surf(s);
    if (!sf || !(level >= 0 && level < sf.levels.length) || !(layer >= 0 && layer < sf.layers)) return NONE;
    const bb = sf.block[level * sf.layers + layer];
    if (!(x >= 0 && y >= 0 && x < bNx[bb] && y < bNy[bb])) return NONE;
    return bBase[bb] + y * bNx[bb] + x;
  };
  const page = (k) => {
    if (!valid(k)) return null;
    const bb = blockOf(k),
      o = k - bBase[bb],
      y = Math.floor(o / bNx[bb]);
    return { s: S[bS[bb]].id, layer: bLayer[bb], level: bLevel[bb], x: o - y * bNx[bb], y };
  };
  const nSlots = pinInCapacity ? capacity : capacity + nPinned;
  const pin0 = pinInCapacity ? 0 : capacity,
    dyn0 = pinInCapacity ? nPinned : 0,
    room = pinInCapacity ? capacity - nPinned : capacity;
  const owner = new Float64Array(nSlots).fill(NONE),
    sBlock = new Int32Array(nSlots),
    sUp = new Int32Array(nSlots).fill(-1);
  const kids = new Int32Array(nSlots),
    used = new Float64Array(nSlots),
    mark = new Int32Array(nSlots),
    born = new Float64Array(nSlots);
  const fades = new Float32Array(nSlots),
    fmark = new Int32Array(nSlots);
  const dense = total <= denseLimit;
  const res = dense ? new DenseMap(total) : new KeyMap(nSlots + 1);
  const perLevel = new Array(maxL).fill(0);
  const free = new Int32Array(room);
  let nFree = 0;
  for (let i = room - 1; i >= 0; i--) free[nFree++] = dyn0 + i;
  let nRes = 0,
    frame = 0,
    tick = 0,
    baked = 0,
    pending = 0,
    wantedN = 0,
    dropped = 0,
    version = 0;
  let log = null,
    fading = [],
    faded = [];
  const record = (op, k, slot) => {
    if (!log) return;
    const p = page(k);
    p.op = op;
    p.key = k;
    p.slot = slot;
    log.push(p);
  };
  const place = (k, bb, slot, up) => {
    owner[slot] = k;
    sBlock[slot] = bb;
    sUp[slot] = up;
    kids[slot] = 0;
    used[slot] = frame;
    born[slot] = frame;
    if (up >= 0) kids[up]++;
    res.set(k, slot);
    perLevel[bLevel[bb]]++;
    nRes++;
    baked++;
    version++;
    record('load', k, slot);
  };
  const drop = (slot) => {
    const k = owner[slot];
    record('evict', k, slot);
    res.del(k);
    perLevel[bLevel[sBlock[slot]]]--;
    nRes--;
    version++;
    if (sUp[slot] >= 0) kids[sUp[slot]]--;
    owner[slot] = NONE;
    fades[slot] = 0;
    free[nFree++] = slot;
  };
  const pinnedList = [];
  for (let bb = 0, n = 0; bb < nB; bb++)
    if (bPin[bb])
      for (let k = bBase[bb]; k < bBase[bb + 1]; k++) {
        const u = upKey(k, bb),
          slot = pin0 + n++;
        place(k, bb, slot, u === NONE ? -1 : res.get(u));
        fades[slot] = 1;
        pinnedList.push({ key: k, slot });
      }
  let announce = loadPinned;
  let wCap = 1024,
    wN = 0,
    wMain = 0;
  let wKey = new Float64Array(wCap),
    wB = new Int32Array(wCap),
    wUp = new Int32Array(wCap),
    wSlot = new Int32Array(wCap),
    wKeep = new Uint8Array(wCap),
    wDepth = new Uint8Array(wCap),
    wD0 = new Uint8Array(wCap);
  const wMap = dense ? new DenseMap(total) : new KeyMap(wCap);
  const sWant = new Int32Array(nSlots),
    sTick = new Int32Array(nSlots);
  const growW = () => {
    wCap *= 2;
    const g = (a) => {
      const c = new a.constructor(wCap);
      c.set(a);
      return c;
    };
    wKey = g(wKey);
    wB = g(wB);
    wUp = g(wUp);
    wSlot = g(wSlot);
    wKeep = g(wKeep);
    wDepth = g(wDepth);
    wD0 = g(wD0);
  };
  const chainK = new Float64Array(maxL + 1),
    chainB = new Int32Array(maxL + 1),
    chainS = new Int32Array(maxL + 1);
  let prevK = NONE,
    lastUpK = NONE,
    lastUp = -1;
  const find = (k, slot) => (dense || slot < 0 ? wMap.get(k) : sTick[slot] === tick ? sWant[slot] : -1);
  const want = (k) => {
    if (k === prevK) return;
    prevK = k;
    if (!valid(k)) return;
    let slot = res.get(k);
    const seen = find(k, slot);
    if (seen >= 0) return;
    let bb = slot >= 0 ? sBlock[slot] : blockOf(k),
      n = 0,
      up = -1;
    while (!bPin[bb]) {
      chainK[n] = k;
      chainB[n] = bb;
      chainS[n++] = slot;
      if (bUp[bb] < 0) break;
      if (slot >= 0) {
        slot = sUp[slot];
        k = owner[slot];
      } else {
        k = upKey(k, bb);
        slot = k === lastUpK ? -2 : res.get(k);
      }
      bb = bUp[bb];
      if (k === lastUpK) {
        up = lastUp;
        break;
      }
      up = find(k, slot);
      if (up >= 0) break;
    }
    if (!n) return;
    if (wN + n > wCap) growW();
    for (let i = n - 1; i >= 0; i--) {
      const c = chainK[i],
        sl = chainS[i];
      wKey[wN] = c;
      wB[wN] = chainB[i];
      wUp[wN] = up;
      wSlot[wN] = sl;
      wKeep[wN] = 1;
      wDepth[wN] = i;
      if (dense || sl < 0) wMap.set(c, wN);
      else {
        sTick[sl] = tick;
        sWant[sl] = wN;
      }
      up = wN++;
    }
    deepen(wUp[wN - n], n);
    if (wUp[up] >= 0) {
      lastUp = wUp[up];
      lastUpK = wKey[lastUp];
    }
  };
  const deepen = (i, d) => {
    while (i >= 0 && wDepth[i] < d) {
      wDepth[i] = d++;
      i = wUp[i];
    }
  };
  const gatherDense = (list) => {
    const W = wMap.a,
      Rs = res.a;
    let K = wKey,
      B = wB,
      U = wUp,
      Sl = wSlot,
      Kp = wKeep,
      D = wDepth,
      n = wN,
      lu = -1,
      li = -1;
    for (let j = 0, len = list.length; j < len; j++) {
      let k = list[j];
      if (!(k >= 0 && k < total) || (k | 0) !== k) continue;
      if (W[k] >= 0) continue;
      let sl = Rs[k],
        bb = sl >= 0 ? sBlock[sl] : blockOf(k);
      if (bPin[bb]) continue;
      if (n + maxL >= K.length) {
        wN = n;
        growW();
        K = wKey;
        B = wB;
        U = wUp;
        Sl = wSlot;
        Kp = wKeep;
        D = wDepth;
      }
      let c = 0,
        up = -1;
      for (;;) {
        chainK[c] = k;
        chainB[c] = bb;
        chainS[c++] = sl;
        const ub = bUp[bb];
        if (ub < 0 || bPin[ub]) break;
        if (sl >= 0) {
          sl = sUp[sl];
          k = owner[sl];
        } else {
          k = upKey(k, bb);
          sl = Rs[k];
        }
        bb = ub;
        if (k === lu) {
          up = li;
          break;
        }
        up = W[k];
        if (up >= 0) break;
      }
      for (let i = up, d = c; i >= 0 && D[i] < d; i = U[i], d++) D[i] = d;
      for (let i = c - 1; i >= 0; i--) {
        const q = chainK[i];
        K[n] = q;
        B[n] = chainB[i];
        U[n] = up;
        Sl[n] = chainS[i];
        Kp[n] = 1;
        D[n] = i;
        W[q] = n;
        up = n++;
      }
      li = U[up];
      lu = li >= 0 ? K[li] : -1;
    }
    wN = n;
  };
  const gather = (list) => {
    if (!list) return;
    prevK = NONE;
    lastUpK = NONE;
    if (dense && typeof list.length === 'number') gatherDense(list);
    else if (typeof list.length === 'number') {
      for (let i = 0, n = list.length; i < n; i++) want(list[i]);
    } else if (list instanceof Map) {
      for (const k of list.keys()) want(k);
    } else for (const k of list) want(k);
  };
  const counts = new Int32Array(maxL + 1);
  const rank = (i) => hashKey(wKey[i] + 7919) >>> 0;
  const select = (from, to, limit, sticky) => {
    const n = to - from;
    if (n <= limit) return n;
    counts.fill(0);
    for (let i = from; i < to; i++) counts[bLevel[wB[i]]]++;
    let left = limit,
      cut = maxL - 1;
    while (cut >= 0 && counts[cut] <= left) left -= counts[cut--];
    const edge = [];
    for (let i = from; i < to; i++) {
      const L = bLevel[wB[i]];
      if (L < cut) wKeep[i] = 0;
      else if (L === cut) {
        wKeep[i] = 0;
        if (left > 0) edge.push(i);
      }
    }
    if (left > 0) {
      edge.sort((a, c) => (sticky ? (wSlot[c] >= 0) - (wSlot[a] >= 0) : 0) || rank(a) - rank(c) || wKey[a] - wKey[c]);
      for (let j = 0; j < left; j++) wKeep[edge[j]] = 1;
    }
    return limit;
  };
  const wFrac = (i) => (hashKey((wUp[i] >= 0 ? wKey[wUp[i]] : wKey[i]) + 104729) & 0xffff) / 65536;
  const keeps = (i, whole, frac) => wDepth[i] > whole || (wDepth[i] === whole && (frac === 0 || wFrac(i) >= frac));
  const countAt = (bias, from, to) => {
    if (bias <= 0) return to - from;
    const whole = Math.floor(bias),
      frac = bias - whole;
    let n = 0;
    for (let i = from; i < to; i++) if (keeps(i, whole, frac)) n++;
    return n;
  };
  const steps = Math.max(1, Math.round(1 / biasStep));
  const fitBias = (from, to, limit, start = 0) => {
    if (countAt(start, from, to) <= limit) return start;
    let w = Math.floor(start) + 1;
    while (w <= maxL && countAt(w, from, to) > limit) w++;
    if (w > maxL) return w;
    let lo = Math.max(Math.round(start * steps), (w - 1) * steps),
      hi = w * steps;
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (countAt(m / steps, from, to) <= limit) hi = m;
      else lo = m;
    }
    return hi / steps;
  };
  const applyBias = (bias, from, to) => {
    if (bias <= 0) return to - from;
    const whole = Math.floor(bias),
      frac = bias - whole;
    let n = 0;
    for (let i = from; i < to; i++) {
      wKeep[i] = keeps(i, whole, frac) ? 1 : 0;
      n += wKeep[i];
    }
    return n;
  };
  let bias = 0,
    calm = 0,
    aheadPending = 0;
  const heap = new Int32Array(room + 1);
  let nHeap = 0;
  const before = (a, c) => (used[a] !== used[c] ? used[a] < used[c] : owner[a] > owner[c]);
  const push = (x) => {
    let i = nHeap++;
    while (i > 0) {
      const q = (i - 1) >> 1;
      if (!before(x, heap[q])) break;
      heap[i] = heap[q];
      i = q;
    }
    heap[i] = x;
  };
  const pop = () => {
    const top = heap[0],
      x = heap[--nHeap];
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= nHeap) break;
      if (c + 1 < nHeap && before(heap[c + 1], heap[c])) c++;
      if (!before(heap[c], x)) break;
      heap[i] = heap[c];
      i = c;
    }
    heap[i] = x;
    return top;
  };
  const cand = new Int32Array(room + 1),
    candKey = new Float64Array(room + 1),
    candUsed = new Float64Array(room + 1);
  let nCand = 0,
    iCand = 0;
  const NB = 512,
    ages = new Int32Array(NB);
  const ageOf = (s) => {
    const a = (frame - used[s]) | 0;
    return a < 0 ? 0 : a >= NB ? NB - 1 : a;
  };
  const buildCands = (need) => {
    nHeap = 0;
    nCand = iCand = 0;
    const want = Math.max(need, 256);
    ages.fill(0);
    let all = 0;
    for (let s = dyn0, e = dyn0 + room; s < e; s++)
      if (mark[s] !== tick && kids[s] === 0) {
        ages[ageOf(s)]++;
        all++;
      }
    let minAge = 0;
    if (all > want) {
      let got = 0,
        a = NB - 1;
      while (a > 0 && (got += ages[a]) < want) a--;
      minAge = a;
    }
    for (let s = dyn0, e = dyn0 + room; s < e; s++)
      if (mark[s] !== tick && kids[s] === 0 && ageOf(s) >= minAge) push(s);
    while (nHeap && nCand < want) {
      const s = pop();
      cand[nCand] = s;
      candKey[nCand] = owner[s];
      candUsed[nCand++] = used[s];
    }
  };
  const idle = (s) => owner[s] !== NONE && mark[s] !== tick && kids[s] === 0;
  const victim = (need) => {
    for (let pass = 0; pass < 2; pass++) {
      while (nSpare && !idle(spare[nSpare - 1])) nSpare--;
      while (iCand < nCand) {
        const s = cand[iCand];
        if (owner[s] === candKey[iCand] && used[s] === candUsed[iCand] && idle(s)) break;
        iCand++;
      }
      if (iCand < nCand) {
        if (nSpare && before(spare[nSpare - 1], cand[iCand])) return spare[nSpare - 1];
        return cand[iCand];
      }
      if (pass === 0) {
        nSpare = 0;
        buildCands(need);
      }
    }
    return -1;
  };
  const spare = new Int32Array(room + 1);
  let nSpare = 0;
  const take = (v) => {
    if (nSpare && spare[nSpare - 1] === v) nSpare--;
    else iCand++;
  };
  let order = new Int32Array(wCap);
  const offs = new Int32Array(maxL + 1);
  const missing = (from, to, n, exact) => {
    if (order.length < wCap) order = new Int32Array(wCap);
    if (exact) {
      const ks = [];
      for (let i = from; i < to; i++) if (wKeep[i] && wSlot[i] < 0) ks.push(wKey[i]);
      const sorted = Float64Array.from(ks).sort();
      for (let j = 0; j < sorted.length; j++) order[n++] = wMap.get(sorted[j]);
      return n;
    }
    offs.fill(0);
    let any = 0;
    const Kp = wKeep,
      Sl = wSlot,
      B = wB;
    for (let i = from; i < to; i++)
      if (Sl[i] < 0 && Kp[i]) {
        offs[bLevel[B[i]]]++;
        any++;
      }
    if (!any) return n;
    let at = n;
    for (let L = maxL - 1; L >= 0; L--) {
      const c = offs[L];
      offs[L] = at;
      at += c;
    }
    for (let i = from; i < to; i++) if (Sl[i] < 0 && Kp[i]) order[offs[bLevel[B[i]]]++] = i;
    return at;
  };
  const loadOne = (i, out, fade, pre = false) => {
    const k = wKey[i],
      bb = wB[i],
      slot = free[--nFree];
    let up = wUp[i] >= 0 ? wSlot[wUp[i]] : -1;
    if (wUp[i] < 0) {
      const u = upKey(k, bb);
      if (u !== NONE) up = res.get(u);
    }
    place(k, bb, slot, up);
    mark[slot] = tick;
    wSlot[i] = slot;
    if (fade) {
      fades[slot] = Math.min(step / fadeLen, up >= 0 ? fades[up] : 1);
      fading.push(slot);
      faded.push(slot);
    } else fades[slot] = 1;
    out.push(pre ? { key: k, slot, ahead: true, fade: fades[slot] } : { key: k, slot });
  };
  const offView = (i) => {
    while (wUp[i] >= 0) i = wUp[i];
    return i >= wMain;
  };
  const memo = () => ({ a: new Float64Array(256), n: -1 });
  const mReq = memo(),
    mAh = memo();
  const same = (m, list) => {
    const n = list ? list.length : 0;
    if (n !== m.n) return false;
    const a = m.a;
    for (let i = 0; i < n; i++) if (a[i] !== list[i]) return false;
    return true;
  };
  const store = (m, list) => {
    if (!list) {
      m.n = 0;
      return;
    }
    if (typeof list.length !== 'number') {
      m.n = -1;
      return;
    }
    const n = list.length;
    if (m.a.length < n) m.a = new Float64Array(n * 2);
    for (let i = 0; i < n; i++) m.a[i] = list[i];
    m.n = n;
  };
  let lastKept = 0,
    lastBias = -1,
    hadAhead = false,
    held = [];
  let step = 1 / fps;
  function update(requests, { exact = false, ahead = null, budget = perFrame, dt = 1 / fps } = {}) {
    step = dt > 0 ? dt : 1 / fps;
    frame++;
    tick++;
    const load = [],
      evict = [];
    if (announce) {
      announce = false;
      for (const p of pinnedList) load.push({ key: p.key, slot: p.slot });
    }
    faded = [];
    if (fading.length) {
      let m = 0;
      for (const s of fading) {
        if (owner[s] === NONE || fades[s] >= 1 || fmark[s] === tick) continue;
        fmark[s] = tick;
        let f = exact ? 1 : fades[s] + step / fadeLen;
        if (f > 0.999) f = 1;
        if (sUp[s] >= 0 && f > fades[sUp[s]]) f = fades[sUp[s]];
        fades[s] = f;
        faded.push(s);
        if (fades[s] < 1) fading[m++] = s;
      }
      fading.length = m;
    }
    const hasAhead = !exact && !!ahead && (ahead.length === undefined || ahead.length > 0);
    if (hadAhead && !hasAhead && !exact && grace > 0) {
      for (const s of held) if (owner[s] !== NONE) used[s] = frame + grace;
      held = [];
    }
    hadAhead = hasAhead;
    const lim = hasAhead && reserve > 0 ? Math.max(0, room - Math.floor(room * reserve)) : room;
    const again = !exact && overflow === 'bias' && same(mReq, requests) && same(mAh, ahead);
    if (again) {
      for (let i = 0; i < wMain; i++) wDepth[i] = wD0[i];
      for (let i = 0; i < wN; i++) {
        const s = wSlot[i];
        if (s >= 0 && owner[s] !== wKey[i]) wSlot[i] = -1;
      }
    } else {
      wMap.clear(wKey, dense ? wN : Infinity);
      wN = 0;
      gather(requests);
      wMain = wN;
      if (exact) mReq.n = -1;
      else {
        store(mReq, requests);
        store(mAh, ahead);
        wD0.set(wDepth.subarray(0, wMain));
      }
      lastBias = -1;
    }
    let kept;
    if (overflow === 'bias') {
      if (exact) {
        bias = fitBias(0, wMain, room);
        calm = 0;
      } else {
        const need = fitBias(0, wMain, lim, bias);
        if (need > bias) {
          bias = need;
          calm = 0;
        } else if (bias > 0) {
          const lower = Math.max(0, bias - 1 / steps);
          if (countAt(lower, 0, wMain) <= lim * 0.85) {
            if (wMain <= lim * 0.5) {
              bias = 0;
              calm = 0;
            } else if (++calm >= relax) {
              bias = lower;
              calm = relax >> 1;
            }
          } else calm = 0;
        }
      }
      if (again && bias === lastBias) kept = lastKept;
      else {
        if (again) wKeep.fill(1, 0, wN);
        kept = applyBias(bias, 0, wMain);
      }
    } else kept = select(0, wMain, lim, !exact);
    wantedN = wMain;
    dropped = wMain - kept;
    if (hasAhead && !(again && bias === lastBias)) {
      if (!again) gather(ahead);
      else for (let i = wMain; i < wN; i++) if (wUp[i] >= 0 && wUp[i] < wMain) deepen(wUp[i], wDepth[i] + 1);
      if (overflow === 'bias') applyBias(fitBias(wMain, wN, room - kept, bias), wMain, wN);
      else select(wMain, wN, room - kept, true);
      for (let i = wMain; i < wN; i++) if (wUp[i] >= 0 && !wKeep[wUp[i]]) wKeep[i] = 0;
    }
    lastKept = kept;
    lastBias = bias;
    {
      const Sl = wSlot,
        Kp = wKeep,
        tk = tick,
        fr = frame;
      for (let i = 0, n = wN; i < n; i++) {
        const s = Sl[i];
        if (s >= 0 && Kp[i]) {
          mark[s] = tk;
          used[s] = fr;
        }
      }
    }
    const move = [];
    if (exact) {
      iCand = nCand = nSpare = 0;
    }
    if (exact && keep) {
      for (let s = dyn0, e = dyn0 + room; s < e; s++)
        if (owner[s] !== NONE && mark[s] !== tick) {
          evict.push({ key: owner[s], slot: s });
          drop(s);
        }
      const n = missing(0, wMain, 0, true);
      for (let j = 0; j < n; j++) loadOne(order[j], load, false);
      fading.length = 0;
      pending = 0;
    } else if (exact) {
      const want = new Float64Array(kept);
      let m = 0;
      for (let i = 0; i < wMain; i++) if (wKeep[i]) want[m++] = wKey[i];
      want.sort();
      const from = moves ? new Map() : null;
      for (let s = dyn0, e = dyn0 + room; s < e; s++) {
        const k = owner[s];
        if (k === NONE) continue;
        const j = s - dyn0;
        if (j < m && want[j] === k) continue;
        if (from && mark[s] === tick) from.set(k, s);
        else evict.push({ key: k, slot: s });
        drop(s);
      }
      nFree = 0;
      for (let s = dyn0 + room - 1; s >= dyn0 + m; s--) free[nFree++] = s;
      for (let j = 0; j < m; j++) {
        const k = want[j],
          s = dyn0 + j,
          bb = blockOf(k),
          u = upKey(k, bb),
          up = u === NONE ? -1 : res.get(u);
        if (owner[s] === k) {
          sUp[s] = up;
          kids[s] = 0;
          if (up >= 0 && !bPin[sBlock[up]]) kids[up]++;
          fades[s] = 1;
          continue;
        }
        place(k, bb, s, up >= 0 && !bPin[sBlock[up]] ? up : -1);
        sUp[s] = up;
        fades[s] = 1;
        mark[s] = tick;
        if (from && from.has(k)) {
          move.push({ key: k, from: from.get(k), to: s });
          baked--;
        } else load.push({ key: k, slot: s });
      }
      fading.length = 0;
      pending = 0;
    } else {
      const nMain = missing(0, wMain, 0, false),
        n = missing(wMain, wN, nMain, false);
      let done = 0,
        doneMain = 0;
      for (let j = 0; j < n && done < budget; j++) {
        const i = order[j],
          pre = j >= nMain;
        if (gate > 0 && !pre && wUp[i] >= 0) {
          const u = wSlot[wUp[i]];
          if (u < 0 || fades[u] < gate) continue;
        }
        if (nFree === 0) {
          const v = victim(Math.min(n - j, budget - done));
          if (v < 0) break;
          if (pre && frame - used[v] <= hold) {
            iCand = nCand;
            nSpare = 0;
            break;
          }
          take(v);
          const up = sUp[v];
          evict.push({ key: owner[v], slot: v });
          drop(v);
          if (up >= 0 && !bPin[sBlock[up]] && mark[up] !== tick && kids[up] === 0) spare[nSpare++] = up;
        }
        loadOne(i, load, fadeLen > step && !(pre && !aheadFade && offView(i)), pre);
        done++;
        if (!pre) doneMain++;
      }
      pending = n - done;
      aheadPending = n - nMain - (done - doneMain);
      if (hasAhead && grace > 0) {
        held = [];
        for (let i = wMain; i < wN; i++) if (wKeep[i] && wSlot[i] >= 0) held.push(wSlot[i]);
      }
    }
    if (exact) aheadPending = 0;
    return { load, evict, move, resident: nRes, bias, changed: load.length + evict.length + move.length > 0 };
  }
  function fit(requests, { limit = room, whole = true, min = 0 } = {}) {
    wMap.clear(wKey, dense ? wN : Infinity);
    wN = 0;
    mReq.n = -1;
    gather(requests);
    let b = fitBias(0, wN, limit, min);
    if (whole) b = Math.ceil(b);
    const n = applyBias(b, 0, wN),
      keys = [];
    for (let i = 0; i < wN; i++) if (wKeep[i]) keys.push(wKey[i]);
    return { bias: b, count: n, wanted: wN, keys };
  }
  function lookup(s, layer, level, x, y) {
    let k = key(s, layer, level, x, y);
    if (k === NONE) return { slot: -1, level: -1, key: NONE };
    let bb = blockOf(k);
    for (;;) {
      const slot = res.get(k);
      if (slot >= 0) return { slot, level: bLevel[bb], key: k };
      k = upKey(k, bb);
      if (k === NONE) return { slot: -1, level: -1, key: NONE };
      bb = bUp[bb];
    }
  }
  function table(s, layer = 0) {
    const sf = surf(s);
    if (!sf) return null;
    const nL = sf.levels.length,
      out = new Array(nL).fill(null);
    let first = nL,
      sum = 0;
    while (first > 0) {
      const c = sf.levels[first - 1].nx * sf.levels[first - 1].ny;
      if (sum + c > maxTable && first < nL) break;
      sum += c;
      first--;
    }
    for (let L = nL - 1; L >= first; L--) {
      const { nx, ny } = sf.levels[L],
        slots = new Int32Array(nx * ny).fill(-1),
        levels = new Uint8Array(nx * ny).fill(255);
      const up = out[L + 1];
      if (up)
        for (let y = 0; y < ny; y++) {
          const r = Math.min(y >> 1, up.ny - 1) * up.nx;
          for (let x = 0; x < nx; x++) {
            const j = r + Math.min(x >> 1, up.nx - 1),
              i = y * nx + x;
            slots[i] = up.slots[j];
            levels[i] = up.levels[j];
          }
        }
      out[L] = { nx, ny, slots, levels };
    }
    for (let slot = 0; slot < nSlots; slot++) {
      const k = owner[slot];
      if (k === NONE) continue;
      const bb = sBlock[slot];
      if (bS[bb] !== sf.i || bLayer[bb] !== layer) continue;
      const L = bLevel[bb],
        t = out[L];
      if (!t) continue;
      const o = k - bBase[bb],
        y0 = Math.floor(o / t.nx),
        x0 = o - y0 * t.nx;
      t.slots[o] = slot;
      t.levels[o] = L;
      let xa = x0,
        xb = x0 + 1,
        ya = y0,
        yb = y0 + 1;
      for (let F = L - 1; F >= first; F--) {
        const f = out[F];
        xa *= 2;
        xb = Math.min(xb * 2, f.nx);
        ya *= 2;
        yb = Math.min(yb * 2, f.ny);
        for (let y = ya; y < yb; y++)
          for (let x = xa; x < xb; x++) {
            const i = y * f.nx + x;
            if (f.levels[i] > L) {
              f.slots[i] = slot;
              f.levels[i] = L;
            }
          }
      }
    }
    out.first = first;
    return out;
  }
  const shots = new Map();
  const cap = rememberMax || Math.max(room * 8, 8192);
  function remember(shot, requests, { merge = false } = {}) {
    let e = shots.get(shot);
    if (!e || !merge) {
      e = { set: new Set(), list: [] };
      shots.set(shot, e);
    }
    let added = 0;
    const add = (k) => {
      if (e.list.length < cap && valid(k) && !e.set.has(k) && !bPin[blockOf(k)]) {
        e.set.add(k);
        e.list.push(k);
        added++;
      }
    };
    if (requests) for (const k of requests instanceof Map ? requests.keys() : requests) add(k);
    return added;
  }
  const R = {
    key,
    page,
    keyOf: key,
    decode: page,
    update,
    fit,
    lookup,
    table,
    remember,
    pending: () => pending,
    room,
    recall: (shot) => shots.get(shot)?.list ?? [],
    forget: (shot) => (shot === undefined ? shots.clear() : shots.delete(shot)),
    has: (shot) => shots.has(shot),
    parent: (k) => (valid(k) ? upKey(k, blockOf(k)) : NONE),
    slot: (k) => res.get(k),
    fade: (k) => {
      const s = res.get(k);
      return s < 0 ? 0 : fades[s];
    },
    fades,
    fading: () => faded,
    changes: () => {
      if (!log) {
        log = [];
        for (let s = 0; s < nSlots; s++) if (owner[s] !== NONE) record('load', owner[s], s);
      }
      const c = log;
      log = [];
      return c;
    },
    bias: () => bias,
    pinned: () => {
      announce = false;
      return pinnedList.slice();
    },
    residents: () => {
      const a = [];
      for (let s = 0; s < nSlots; s++) if (owner[s] !== NONE) a.push({ key: owner[s], slot: s });
      return a;
    },
    stats: () => ({
      pages: nRes,
      capacity,
      levels: perLevel.slice(),
      pending,
      baked,
      bias,
      pinned: nPinned,
      wanted: wantedN,
      dropped,
      ahead: aheadPending,
      virtual: total,
      dense,
      version,
    }),
    get version() {
      return version;
    },
    slots: nSlots,
  };
  lastR = R;
  return R;
}

function cutList(cuts, duration = 0) {
  const list = [];
  let end = duration;
  if (cuts && !Array.isArray(cuts) && typeof cuts === 'object') {
    const film = cuts;
    end = duration || film.duration || 0;
    if (Array.isArray(film.shots) && film.shots.length && film.shots[0].start != null) {
      film.shots.forEach((c, i) => list.push({ t: c.start, shot: c.id ?? i, end: c.end }));
      return { list, end: end || list[list.length - 1].end || 0 };
    }
    const at = [...new Set([0, ...(film.cuts || [])])].filter((c) => c >= 0 && (!end || c < end)).sort((a, b) => a - b);
    at.forEach((c, i) => {
      let shot = i;
      try {
        if (film.shotIndexAt) shot = film.shotIndexAt(end ? Math.min(end, c + 0.02) : c + 0.02);
      } catch {
        shot = i;
      }
      list.push({ t: c, shot });
    });
    return { list, end };
  }
  if (!cuts || !cuts.length) return { list, end };
  if (typeof cuts[0] === 'number') {
    const at = [...new Set([0, ...cuts])].filter((c) => c >= 0 && (!end || c < end)).sort((a, b) => a - b);
    at.forEach((c, i) => list.push({ t: c, shot: i }));
  } else {
    for (let i = 0; i < cuts.length; i++) {
      const c = cuts[i];
      list.push({
        t: c.t ?? c.t0 ?? c.start ?? c.at ?? 0,
        shot: c.shot ?? c.id ?? c.name ?? c.index ?? i,
        end: c.t1 ?? c.end,
      });
    }
    list.sort((a, b) => a.t - b.t);
    end = duration || list[list.length - 1].end || 0;
  }
  return { list, end };
}
function planOf({ list, end }, t, lead, loop) {
  if (!list.length)
    return { shot: null, index: -1, next: null, nextAt: Infinity, cutIn: Infinity, prefetch: null, share: 0 };
  if (loop && end > 0) t = ((t % end) + end) % end;
  let i = 0;
  while (i + 1 < list.length && list[i + 1].t <= t) i++;
  let next = null,
    cutIn = Infinity,
    nextAt = Infinity;
  if (i + 1 < list.length) {
    next = list[i + 1].shot;
    nextAt = list[i + 1].t;
    cutIn = nextAt - t;
  } else if (loop && end > 0) {
    next = list[0].shot;
    nextAt = list[0].t;
    cutIn = end - t;
  }
  const on = next !== null && cutIn <= lead && lead > 0;
  return {
    shot: list[i].shot,
    index: i,
    next,
    nextAt,
    cutIn,
    prefetch: on ? next : null,
    share: on ? Math.min(1, (1 - cutIn / lead) / 0.75) : 0,
  };
}

export function cutPlan(t, cuts, { lead = 1.5, duration = 0, loop = false } = {}) {
  return planOf(cutList(cuts, duration), t, lead, loop);
}

export function aheadAt(R, t, cuts, opts = {}) {
  if (opts.free) return [];
  const p = cutPlan(t, cuts, opts);
  if (p.prefetch === null) return [];
  const keys = R.recall(p.prefetch);
  if (!opts.pace || p.share >= 1) return keys;
  return keys
    .slice()
    .sort((a, b) => a - b)
    .slice(0, Math.ceil(keys.length * p.share));
}

export function createPrefetch(
  store,
  cuts,
  {
    lead = 1.5,
    maxLead = Math.max(lead, 2.5),
    perFrame = 16,
    linger = 0.15,
    duration = 0,
    loop = true,
    probes = [0.01, 0.5],
  } = {},
) {
  const C = cutList(cuts, duration),
    EMPTY = [],
    cache = new Map();
  const shots = C.list.map((c, i) => {
    const t1 = i + 1 < C.list.length ? C.list[i + 1].t : C.end || c.t + 1;
    return { shot: c.shot, index: i, t0: c.t, t1, probes: probes.map((f) => c.t + (t1 - c.t) * f) };
  });
  const get = (shot) => {
    let k = cache.get(shot);
    if (!k || !k.length) {
      k = store.recall(shot) || EMPTY;
      if (k.length) cache.set(shot, k);
      else return EMPTY;
    }
    return k;
  };
  let prev = -1,
    entered = -Infinity,
    lastT = -Infinity;
  return {
    shots,
    plan: (t) => planOf(C, t, lead, loop),
    learn(shot, keys) {
      store.remember(shot, keys);
      cache.delete(shot);
    },
    known: (shot) => get(shot).length > 0,
    missing(t = 0) {
      const i = Math.max(0, planOf(C, t, lead, loop).index);
      for (let j = 1; j <= shots.length; j++) {
        const s = shots[(i + j) % shots.length];
        if (!get(s.shot).length) return s;
      }
      return null;
    },
    ahead(t, free = false) {
      if (free) {
        prev = -1;
        return EMPTY;
      }
      const p = planOf(C, t, maxLead, loop);
      if (p.index < 0) return EMPTY;
      if (p.index !== prev || t < lastT) {
        entered = t;
        prev = p.index;
      }
      lastT = t;
      if (t - entered < linger && (p.prefetch === null || p.cutIn > lead / 2)) {
        const k = get(p.shot);
        if (k.length) return k;
      }
      if (p.prefetch === null) return EMPTY;
      const k = get(p.prefetch);
      return p.cutIn <= Math.max(lead, (k.length * 1.4) / perFrame / 60 + 0.3) ? k : EMPTY;
    },
    clear() {
      cache.clear();
      prev = -1;
    },
  };
}
