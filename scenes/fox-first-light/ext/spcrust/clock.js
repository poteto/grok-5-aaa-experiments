export function stopwatch(dev) {
  const idle = () => dev.queue.onSubmittedWorkDone();
  const enc = (draw, n) => {
    const e = dev.createCommandEncoder();
    for (let i = 0; i < n; i++) draw(e);
    return e.finish();
  };
  const time = async (draw, n) => {
    const b = enc(draw, n),
      t = performance.now();
    dev.queue.submit([b]);
    await idle();
    return performance.now() - t;
  };
  const mid = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
  let lag = -1,
    warm = false,
    last = 0;
  const size = (a, want) => Math.max(2, Math.min(30, Math.round(want / Math.max(0.05, a))));
  const start = async () => {
    if (lag < 0) {
      await idle();
      await time(() => {}, 1);
      lag = Math.min(await time(() => {}, 1), await time(() => {}, 1));
    }
  };
  const ready = async (draw, guess) => {
    await start();
    if (warm && guess > 0) return guess;
    let a = ((await time(draw, 2)) - lag) / 2;
    if (!warm) {
      warm = true;
      const t = performance.now();
      let k = 0;
      while (performance.now() - t < 12 && k++ < 6) {
        const n = size(a, 6);
        a = ((await time(draw, n)) - lag) / n;
      }
    }
    return a;
  };
  const sane = (x) => Number.isFinite(x) && x > 0.02 && x < 100;
  return {
    async frames(play, warm = 1) {
      await start();
      let i = 0;
      while (i < warm) play(i++);
      await idle();
      const run = async (n) => {
        const t = performance.now();
        for (let k = 0; k < n; k++) play(i++);
        await idle();
        return (performance.now() - t - lag) / n;
      };
      const a = await run(2),
        out = [a];
      if (last && a > last * 1.25) out.push(await run(2));
      else if (!last) out.push(await run(2));
      const ok = out.filter(sane);
      if (ok.length) last = Math.min(...ok);
      return ok;
    },
    async cost(draw) {
      const r0 = await ready(draw),
        n = size(r0, 5);
      let a = await time(draw, n);
      if (Math.abs((a - lag) / n - r0) > 0.2 * r0) a = Math.min(a, await time(draw, n));
      const c = (a - lag) / n;
      return sane(c) ? c : null;
    },
    async pair(a, b, near = 0.2, guess = 0) {
      const n = size(await ready(a, guess), 6);
      const A = [],
        D = [];
      await time(b, 1);
      let prev = await time(a, n);
      for (let i = 0; i < 5; i++) {
        const y = await time(b, n),
          x = await time(a, n);
        const sway = Math.abs(prev - x) / n;
        A.push(x);
        D.push(((prev + x) / 2 - y) / n);
        prev = x;
        if (
          i === 0 &&
          sway < 0.08 * (x / n) &&
          (D[0] > near + Math.max(0.6, (0.15 * x) / n) || D[0] < near - Math.max(0.6, (0.15 * x) / n))
        )
          break;
        if (i >= 1) {
          const lo = Math.min(...D),
            hi = Math.max(...D),
            m = mid(D);
          if (hi - lo < 0.12 && Math.abs(m - near) > 0.15) break;
          if (lo > near + 0.4 || hi < near - 0.4) break;
          if (i >= 2 && (lo > near || hi < near || Math.abs(m - near) > 0.3)) break;
        }
      }
      const base = (mid(A) - lag) / n,
        saved = D.length === 2 ? (D[0] + D[1]) / 2 : mid(D);
      return sane(base) && Number.isFinite(saved) ? { base, saved } : null;
    },
  };
}
