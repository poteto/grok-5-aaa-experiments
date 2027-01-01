export function createProfiler(E) {
  const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1];
  const r2 = (x) => Math.round(x * 100) / 100;
  return {
    async run(ctl, { rounds = 5, progress = () => {}, only = null, hold = false } = {}) {
      const t0 = ctl.getTime(),
        D = ctl.duration;
      const start = Math.max(0.05, Math.min(t0, D - 1));
      const frame = (i) => {
        ctl.setTime(hold ? t0 : start + i / 60);
        return ctl.renderFrame(1 / 60);
      };
      const batch = async (n, name = null) => {
        E.skip.clear();
        if (name) E.skip.add(name);
        await frame(-2);
        await frame(-1);
        await ctl.gpuDone();
        const a = performance.now();
        for (let i = 0; i < n; i++) {
          const r = frame(i);
          if (r?.then) await r;
          if (i % 16 === 15) await ctl.gpuDone();
        }
        await ctl.gpuDone();
        return (performance.now() - a) / n;
      };
      try {
        const w = performance.now();
        let est = 5;
        while (performance.now() - w < 800) est = await batch(8);
        const n = Math.max(8, Math.min(64, Math.round(100 / Math.max(est, 0.3))));
        const names = E.profileNames().filter((s) => !only || only.includes(s)),
          d = Object.fromEntries(names.map((s) => [s, []])),
          bases = [];
        for (let r = 0; r < rounds; r++) {
          progress(r, rounds, 'measuring');
          let prev = await batch(n);
          bases.push(prev);
          for (const s of r % 2 ? [...names].reverse() : names) {
            const x = await batch(n, s),
              y = await batch(n);
            d[s].push((prev + y) / 2 - x);
            bases.push(y);
            prev = y;
          }
        }
        return {
          frame: r2(med(bases)),
          size: [E.T.outW, E.T.outH],
          t: t0,
          rows: names
            .map((name) => ({
              name,
              ms: r2(med(d[name])),
              lo: r2(Math.min(...d[name])),
              hi: r2(Math.max(...d[name])),
              skip: true,
            }))
            .sort((a, b) => b.ms - a.ms),
        };
      } finally {
        E.skip.clear();
        ctl.setTime(t0);
        ctl.resetHistory();
      }
    },
  };
}
