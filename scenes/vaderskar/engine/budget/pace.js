const now = () => performance.now();
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const PERIOD = 1000 / 60;

export function createPace(device, o = {}) {
  const Q = device.queue;
  const W = o.window || 30;
  let k = o.k ?? 1,
    k0 = k,
    local = 1,
    free = false;
  let infl = 0,
    prevDone = 0,
    prevSub = 0,
    t0 = 0,
    cpu = 0,
    gen = 0,
    dead = false,
    skip = 0;
  let win = [],
    iv = PERIOD,
    missed = false,
    phase = 0,
    full = false,
    fresh = false,
    calm = 0,
    seen = 0;
  let hushTo = 0,
    eased = false,
    prevClock = -1,
    last = null,
    overT = 0,
    waited = 0,
    seenR = [];
  const info = { source: 'plan', gap: 0, share: 0, probes: 0 };
  const scale = () => k * local;
  function learn(r, gain, sure) {
    if (!(r > 0) || !isFinite(r)) return;
    r = clamp(r, 0.4, 4);
    if (free) {
      local = clamp(local + (r / k - local) * gain, 0.35, 3);
      return;
    }
    const d = r - k * local;
    local = clamp(local + (d * gain) / k, 0.85, 1.2);
  }
  function weigh() {
    const n = win.length;
    if (n < 12) return;
    let span = 0,
      exp = 0,
      q = 0,
      fl = 0,
      held = 0,
      late = 0;
    const gaps = win.map((w) => w.gap).sort((a, b) => a - b),
      mid = gaps[n >> 1];
    const top = Math.max(mid * 2, PERIOD * 2) + 8;
    let long = 0;
    for (const w of win) if (w.gap > top) long++;
    for (const w of win) {
      span += long <= 3 && w.gap > top ? mid : Math.min(w.gap, top * 1.5);
      exp += w.exp;
      q += w.q;
      fl += w.fl;
      held += w.h;
      if (w.iv > PERIOD * 1.5) late++;
    }
    const gap = span / n,
      e = exp / n,
      share = q / n,
      depth = fl / n,
      back = held / n;
    info.gap = gap;
    info.share = share;
    info.held = back;
    info.depth = depth;
    const dt = Math.min(0.2, (win[n - 1].gap + win[n - 2].gap + win[n - 3].gap) / 1000);
    const steady = !free && Math.abs(k0 - 1) < 0.02;
    const waits = back > 0.2 || share > 0.5 || depth > 0.8;
    const h2 = n >> 1;
    let d0 = 0,
      d1 = 0;
    for (let i = 0; i < n; i++) {
      if (i < h2) d0 += win[i].fl / h2;
      else d1 += win[i].fl / (n - h2);
    }
    const deep = depth > 2.6 && (gap > PERIOD * 1.05 || (d1 > d0 + 0.8 && gap > PERIOD));
    let over = waits && ((gap > (steady ? 18.3 : 18) && (late >= 2 || mid > 18)) || deep);
    const hushed = free && now() < hushTo;
    if (free) over = over && gap > PERIOD * 1.07 && !(hushed && gap < PERIOD * 1.8);
    if (steady) over = over && gap > PERIOD * 1.06;
    const flat = !free && share > 0.85 && gap < PERIOD * 0.93 && depth > 0.6 && depth < 2.6;
    overT = over || flat ? overT + dt : Math.max(0, overT - dt * 2);
    const need = free ? 0.35 : steady ? (gap > PERIOD * 1.4 ? 0.5 : 1) : deep ? 0.35 : 0.5;
    full = (over || flat) && overT > need;
    if (!(e > 0)) return;
    if (full) {
      calm = 0;
      info.source = 'rate';
      const r = gap / e;
      if (free) {
        let g2 = 0,
          e2 = 0;
        for (let i = h2; i < n; i++) {
          g2 += Math.min(win[i].gap, top);
          e2 += win[i].exp;
        }
        seenR = [];
        eased = true;
        if (e2 > 0 && g2 / (n - h2) > PERIOD * 1.04) learn(Math.min(r, g2 / e2), 1 - Math.exp(-dt / 0.4));
      } else if (steady) {
        let g2 = 0,
          e2 = 0;
        for (let i = h2; i < n; i++) {
          g2 += Math.min(win[i].gap, top);
          e2 += win[i].exp;
        }
        if (e2 > 0 && (flat || g2 / (n - h2) > PERIOD * 1.04)) {
          const a = 1 - Math.exp(-dt / 1.2),
            m = Math.min(r, g2 / e2);
          k = clamp(k + (clamp(m, 0.6, 3) / local - k) * a, 0.6, 3);
          learn(m, a * 0.3);
        }
      } else {
        const a = 1 - Math.exp(-dt / (Math.abs(r - k * local) > 0.12 ? 0.6 : 1.5));
        k = clamp(k + (clamp(r, 0.6, 3) / local - k) * a, 0.6, 3);
        learn(r, a * 0.3);
      }
    } else if (gap < PERIOD * 1.05 && (depth < 1.6 || d1 <= d0 + 0.3)) {
      calm += dt;
      const est = e * scale();
      if (est > PERIOD * 1.05 && calm > 0.5) {
        info.source = 'bound';
        const a = 1 - Math.exp(-dt / 0.8),
          want = (PERIOD * 1.0) / e;
        if (free) learn(want, a);
        else {
          k = Math.max(0.6, k + (want / local - k) * a);
        }
      } else if (!free && calm > (steady ? 1 : 2)) {
        const a = 1 - Math.exp(-dt / (steady ? 3 : 8));
        if (k > k0) k += (k0 - k) * a;
        if (local > 1) local += (1 - local) * a * 0.5;
      }
    }
  }
  function done(sub, exp, fl, g, tag, h = 0, gapIn = 0) {
    infl--;
    const d = now(),
      p = prevDone;
    prevDone = d;
    if (dead || g !== gen || !p) return;
    const gap = d - p;
    if (tag) {
      tag(d, p, sub, exp);
      return;
    }
    if (skip > 0) {
      skip--;
      return;
    }
    if (gap > 1000) {
      win = [];
      return;
    }
    win.push({ gap, exp, q: p >= sub - 0.5 ? 1 : 0, fl, h, iv: gapIn });
    if (win.length > W) win.shift();
    if (++seen % 3 === 0) weigh();
    fresh = true;
  }
  return {
    info,
    get k() {
      return k;
    },
    get scale() {
      return scale();
    },
    get full() {
      return full;
    },
    get inFlight() {
      return infl;
    },
    get calm() {
      return calm;
    },
    get steady() {
      return !free && Math.abs(k0 - 1) < 0.02;
    },
    get sure() {
      return seenR.length >= 3;
    },
    hush(ms) {
      hushTo = Math.max(hushTo, now() + ms);
    },
    get hushed() {
      return free && now() < hushTo;
    },
    eased() {
      if (eased && !full) {
        eased = false;
        return true;
      }
      return false;
    },
    moved() {
      seenR = [];
    },
    setK(v) {
      seenR = [];
      k = k0 = clamp(v, 0.6, 3);
      local = 1;
      info.source = 'load';
    },
    enter(isFree, start = 1) {
      if (start !== local || isFree !== free) {
        seenR = [];
        eased = false;
      }
      free = isFree;
      local = start;
      gen++;
      win = [];
      skip = 6;
      full = false;
      calm = 0;
      overT = 0;
      phase = 0;
      missed = false;
      prevSub = 0;
    },
    forget() {
      gen++;
      win = [];
      skip = 6;
      full = false;
      calm = 0;
      overT = 0;
    },
    begin() {
      const t = now();
      const fc = globalThis.document?.timeline?.currentTime,
        fc0 = prevClock;
      prevClock = Number.isFinite(fc) ? fc : -1;
      if (prevSub && t - prevSub < 1000) {
        iv = t - prevSub;
        if (fc0 >= 0 && prevClock > fc0 && Math.abs(prevClock - fc0 - iv) < PERIOD) iv = prevClock - fc0;
        phase = Math.max(0, phase * 0.5 + iv - PERIOD);
        missed = iv > PERIOD * 1.5 && phase > PERIOD * 0.6;
        if (missed) phase = Math.max(0, phase - PERIOD);
      } else {
        iv = PERIOD;
        missed = false;
        phase = 0;
      }
      waited =
        prevSub &&
        prevDone > prevSub &&
        t - prevDone < PERIOD + 2 &&
        t - prevSub > PERIOD * 1.3 &&
        prevDone - prevSub > PERIOD * 0.8
          ? 1
          : 0;
      prevSub = t0 = t;
      last = infl;
    },
    end(exp) {
      const t = now(),
        g = gen,
        fl = last || 0,
        h = waited,
        d = iv;
      cpu = t - t0;
      infl++;
      Q.onSubmittedWorkDone().then(
        () => done(t, exp, fl, g, null, h, d),
        () => {
          infl--;
        },
      );
    },
    extra(exp, gain = 0.5) {
      const t = now(),
        g = gen;
      infl++;
      info.probes++;
      Q.onSubmittedWorkDone().then(
        () =>
          done(t, exp, 1, g, (d, p, s, e) => {
            const c = d - p;
            if (e > 0 && c > 1 && c < 200 && p >= s - 1) {
              if (c / e < scale() * 0.8 && seenR.length >= 3) {
                seenR = [];
                eased = true;
              }
              seenR.push(c / e);
              if (seenR.length > 5) seenR.shift();
              info.probe = c;
              if (seenR.length < 3) return;
              let m = [...seenR].sort((x, y) => x - y)[seenR.length >> 1];
              if (calm > 0.3) m = Math.min(m, (PERIOD * 0.93) / e);
              learn(m, gain, true);
              info.source = 'probe';
            }
          }),
        () => {
          infl--;
        },
      );
      skip = 3;
    },
    read(exp) {
      const g = fresh && exp > 0 ? exp * scale() : null;
      fresh = false;
      const slow = full && info.gap > PERIOD * 1.05;
      const real = slow || (info.held || 0) > 0.1 || infl > 1;
      return {
        gpuMs: g,
        cpuMs: cpu,
        inFlight: infl,
        frameMs: real ? iv : Math.min(iv, PERIOD),
        missed: real && missed,
        saturated: slow,
      };
    },
    dispose() {
      dead = true;
    },
  };
}

export async function flowingCost(device, draw, { warm = 6, n = 10 } = {}) {
  const Q = device.queue,
    fly = [],
    at = [];
  for (let i = 0; i < warm + n; i++) {
    const r = draw(i);
    if (r && r.then) await r;
    fly.push(
      Q.onSubmittedWorkDone().then(() => {
        at[i] = now();
      }),
    );
    if (fly.length >= 2) await fly.shift();
  }
  await Promise.all(fly);
  const h = n >> 1,
    a = (at[warm - 1 + h] - at[warm - 1]) / h,
    b = (at[warm - 1 + n] - at[warm - 1 + h]) / (n - h);
  return Math.abs(a - b) > 0.15 * Math.min(a, b) ? Math.min(a, b) : (at[warm - 1 + n] - at[warm - 1]) / n;
}
