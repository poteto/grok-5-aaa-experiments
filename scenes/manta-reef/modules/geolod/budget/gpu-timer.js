const now = () => performance.now();

function defaultOffset(ms, period) {
  const u = ms / period;
  return Math.min(1.4, Math.max(0, (1.08 - u) * 4));
}

const MAX_OFFSET = 2;
const boundOffset = (v) => (v == null || !isFinite(v) ? null : Math.min(MAX_OFFSET, Math.max(0, +v)));
const fadeAt = (ms, period) => Math.min(1, Math.max(0, (1.08 - ms / period) * 5));

export function createGpuTimer(device, opts = {}) {
  const period = 1000 / (opts.hz || 60);
  const W = opts.window || 10;
  let scale = opts.scale ?? 1,
    offset = boundOffset(opts.offsetMs);
  const queue = device.queue;
  let t0 = 0,
    lastBegin = 0,
    frameMs = period,
    infl = 0,
    phase = 0;
  let prevDone = 0,
    cpuMs = 0,
    gpuMs = null,
    fresh = false,
    dead = false,
    missed = false;
  let blocks = [];
  let groups = [];
  let collect = null,
    flushed = false,
    raw = 0,
    probing = false,
    open = false,
    gen = 0;
  const track = opts.trackSubmits !== false;
  const hasOwn = () => Object.prototype.hasOwnProperty.call(queue, 'submit');
  let firstSubmit = 0,
    hook = null,
    under = null,
    underOwn = false,
    seen = false,
    lost = 0,
    rehooks = 0;
  function install() {
    try {
      const prev = queue.submit,
        own = hasOwn();
      const h = function (c) {
        seen = true;
        if (open && !firstSubmit) firstSubmit = now();
        return prev.call(queue, c);
      };
      queue.submit = h;
      if (queue.submit === h) {
        hook = h;
        under = prev;
        underOwn = own;
      }
    } catch {}
  }
  if (track) install();
  let level = 0,
    held = [],
    stalls = 0,
    stallFlag = false;
  const cap = opts.maxInFlight > 0 ? +opts.maxInFlight : 0;
  let satAvg = 0,
    satNow = 0,
    maxIn = 0,
    ivAvg = period;
  let prior = 0,
    priorAt = -1e9,
    heldRef = 0;
  const resetStall = () => {
    held = [];
    heldRef = 0;
  };
  const timeline =
    opts.frameClock !== false && typeof document !== 'undefined' && document.timeline ? document.timeline : null;
  let prevClock = -1;
  const correct = (ms, sat) => {
    const o = offset != null ? offset * fadeAt(ms, period) : defaultOffset(ms, period);
    return Math.max(0.05, (ms - o * (1 - sat)) * scale);
  };
  function unmask(t) {
    for (let i = blocks.length - 1; i >= 0; i--) {
      const [a, b] = blocks[i];
      if (t >= b - 0.05 && t - b < 0.8 && b - a > 1) return a + (b - a) * 0.5;
      if (t > b + 1) break;
    }
    return t;
  }
  function finished(sub, g) {
    infl--;
    const tr = now();
    if (dead || probing || g !== gen) {
      prevDone = tr;
      return;
    }
    let d = unmask(tr);
    if (d < prevDone) d = prevDone;
    if (d < sub) d = sub;
    const x = { busy: d - Math.max(sub, prevDone), queued: prevDone >= sub - 0.5 ? 1 : 0 };
    prevDone = d;
    if (!admit(x)) return;
    const n = groups.length;
    let s = 0,
      qn = 0;
    for (const x of groups) {
      s += x.busy;
      qn += x.queued;
    }
    let mean = s / n;
    if (n >= 6) {
      const lim = mean * 2 + 4;
      let s2 = 0;
      for (let i = 0; i < n; i++) {
        const x = groups[i].busy,
          nx = i + 1 < n ? groups[i + 1].busy : mean;
        s2 += x > lim && nx > mean * 0.5 ? lim : x;
      }
      mean = s2 / n;
    }
    const share = qn / n;
    level = mean;
    const sat = Math.min(1, Math.max(0, (share - 0.7) / 0.3)) * Math.min(1, Math.max(0, (mean / period - 0.95) / 0.1));
    raw = mean;
    const capped = cap > 0 || maxIn <= 2;
    satNow = (share > 0.8 && mean > period * 0.97) || (capped && mean > period * 0.98 && mean > ivAvg * 0.85) ? 1 : 0;
    satAvg += (satNow - satAvg) * 0.15;
    if (collect) collect.push(mean);
    gpuMs = correct(mean, sat);
    fresh = true;
  }
  const push = (x) => {
    groups.push(x);
    if (groups.length > W) groups.shift();
  };
  const avg = (a) => a.reduce((s, x) => s + x.busy, 0) / a.length;
  function admit(x) {
    if (!held.length && (groups.length < 6 || !(level > 0))) {
      const ref = prior > 0 && now() - priorAt < 2000 ? Math.max(prior, groups.length >= 2 ? avg(groups) : 0) : 0;
      if (ref > 0 && x.busy > Math.max(ref * 2.5, ref + 25)) {
        held.push(x);
        heldRef = ref;
        return false;
      }
      push(x);
      return true;
    }
    const lv = held.length && heldRef ? heldRef : level;
    if (!held.length) {
      const prev = groups.slice(-2);
      const owed = Math.max(0, level * prev.length - avg(prev) * prev.length);
      if (x.busy - owed < Math.max(level * 2.2, level + 20)) {
        push(x);
        return true;
      }
      held.push(x);
      heldRef = 0;
      return false;
    }
    held.push(x);
    const L = held.length;
    if (L < 4) return false;
    const after = avg(held.slice(-3));
    const total = avg(held);
    if (heldRef) {
      if (after < lv * 1.6 + 2 && held[0].busy > after * 2 + 10) {
        stalls++;
        stallFlag = true;
        for (const h of held.slice(1)) push(h.busy > after * 2 + 10 ? { busy: after, queued: h.queued } : h);
        resetStall();
        return true;
      }
      if (L >= 6 || (L >= 5 && total * L > 200) || (after >= lv * 1.6 + 2 && held[0].busy < after * 2 + 10)) {
        for (const h of held) push(h);
        resetStall();
        prior = 0;
        return true;
      }
      return false;
    }
    if (after < level * 1.35 + 1 || total < level * 1.25 + 1) {
      const excess = (total - level) * L;
      if (excess > 15) {
        stalls++;
        stallFlag = true;
        for (const h of held) push({ busy: level, queued: h.queued });
      } else for (const h of held) push(h);
      resetStall();
      return true;
    }
    if (L >= 7 || (L >= 5 && total * L > 200)) {
      for (const h of held) push(h);
      resetStall();
      return true;
    }
    return false;
  }
  async function batch(fn, n) {
    await queue.onSubmittedWorkDone();
    const a = now();
    for (let i = 0; i < n; i++) fn(i);
    await queue.onSubmittedWorkDone();
    return (now() - a) / n;
  }
  return {
    begin(ts) {
      if (track && !dead && queue.submit !== hook && lost >= 2 && rehooks < 8) {
        install();
        lost = 0;
        rehooks++;
      }
      seen = false;
      const t = now(),
        given = typeof ts === 'number',
        stamp = given ? ts : t;
      const fc = !given && timeline && Number.isFinite(timeline.currentTime) ? timeline.currentTime : -1;
      if (lastBegin) {
        frameMs = stamp - lastBegin;
        if (fc >= 0 && prevClock >= 0 && fc > prevClock && Math.abs(fc - prevClock - frameMs) < period)
          frameMs = fc - prevClock;
        if (frameMs > 1000 || (flushed && frameMs > 3 * period)) {
          frameMs = period;
          phase = 0;
        }
        phase = Math.max(0, phase * 0.5 + frameMs - period);
        missed = frameMs > period * 1.5 && phase > period * 0.6;
        if (missed) phase = Math.max(0, phase - period);
        ivAvg += (Math.min(frameMs, period * 4) - ivAvg) * 0.1;
      }
      prevClock = fc;
      flushed = false;
      lastBegin = stamp;
      t0 = t;
      firstSubmit = 0;
      open = true;
    },
    end() {
      const t = now();
      if (open) lost = seen ? 0 : lost + 1;
      open = false;
      cpuMs = t - t0;
      blocks.push([t0, t]);
      if (blocks.length > 6) blocks.shift();
      const sub = firstSubmit || t,
        g = gen;
      infl++;
      if (infl > maxIn) maxIn = infl;
      queue.onSubmittedWorkDone().then(
        () => finished(sub, g),
        () => {
          infl--;
        },
      );
    },
    read() {
      const g = fresh ? gpuMs : null;
      fresh = false;
      const r = { gpuMs: g, cpuMs, inFlight: infl, frameMs, missed, saturated: satAvg > 0.6, stall: stallFlag };
      stallFlag = false;
      if (cap) r.maxInFlight = cap;
      return r;
    },
    flush() {
      if (level > 0 && groups.length >= 6) {
        prior = level;
        priorAt = now();
      }
      groups = [];
      resetStall();
      level = 0;
      satAvg = 0;
      fresh = false;
      gen++;
      flushed = true;
      missed = false;
      frameMs = period;
    },
    async probe(fn, n = 3) {
      probing = true;
      try {
        return await batch(fn, n);
      } finally {
        probing = false;
        groups = [];
        resetStall();
        level = 0;
        gen++;
        lastBegin = 0;
      }
    },
    async calibrate(fn, { frames = 60 } = {}) {
      const raf = () =>
        new Promise((r) => {
          if (typeof requestAnimationFrame !== 'function') return setTimeout(r, period);
          const id = setTimeout(r, 100);
          requestAnimationFrame(() => {
            clearTimeout(id);
            r();
          });
        });
      const qs = [],
        paced = [];
      const queued = async () => {
        probing = true;
        try {
          for (let i = 0; i < 3; i++) qs.push(await batch(fn, 8));
        } finally {
          probing = false;
        }
      };
      try {
        probing = true;
        await batch(fn, 10);
        probing = false;
        await queued();
        for (let round = 0; round < 2; round++) {
          groups = [];
          resetStall();
          level = 0;
          gen++;
          const n = Math.round(frames / 2) + W + 6;
          for (let i = 0; i < n; i++) {
            await raf();
            if (i === W + 6) collect = paced;
            this.begin();
            fn(i);
            this.end();
          }
          await queue.onSubmittedWorkDone();
          await null;
          collect = null;
          await queued();
        }
        qs.sort((a, b) => a - b);
        const queuedMs = (qs[2] + qs[3]) / 2;
        paced.sort((a, b) => a - b);
        const cut = paced.slice(Math.floor(paced.length * 0.1), Math.ceil(paced.length * 0.9));
        const pacedMs = cut.reduce((a, b) => a + b, 0) / (cut.length || 1);
        const res = { scale, offsetMs: offset, pacedMs, queuedMs, ok: false };
        const fade = fadeAt(pacedMs, period);
        if (!cut.length || queuedMs < period * 0.45 || fade < 0.6) return res;
        const fit = (pacedMs - queuedMs) / fade;
        if (fit > MAX_OFFSET + 1.5 || fit < -1.5) return res;
        offset = boundOffset(fit);
        scale = 1;
        return { ...res, scale, offsetMs: +offset.toFixed(2), ok: true };
      } finally {
        probing = false;
        collect = null;
        groups = [];
        resetStall();
        level = 0;
        satAvg = 0;
        stallFlag = false;
        gen++;
        fresh = false;
        lastBegin = 0;
        missed = false;
        frameMs = period;
      }
    },
    get rawMs() {
      return raw;
    },
    get stalls() {
      return stalls;
    },
    get inFlight() {
      return infl;
    },
    set scale(v) {
      scale = v;
    },
    get scale() {
      return scale;
    },
    set offsetMs(v) {
      offset = boundOffset(v);
    },
    get offsetMs() {
      return offset;
    },
    dispose() {
      dead = true;
      open = false;
      if (hook && queue.submit === hook) {
        try {
          if (underOwn) queue.submit = under;
          else delete queue.submit;
        } catch {}
      }
    },
  };
}
