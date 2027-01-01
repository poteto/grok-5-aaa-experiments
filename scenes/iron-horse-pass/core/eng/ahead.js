export const AHEAD = { lanes: 4, quiet: 0 };
export function aheadQueue(dev) {
  const tag = new WeakMap(),
    rank = new WeakMap(),
    waiting = [],
    lanes = [];
  let running = 0,
    open = true,
    landDone = false;
  const stats = { early: 0, late: 0 };
  const prevDone = globalThis.__ihpLandDone;
  globalThis.__ihpLandDone = () => {
    landDone = true;
    prevDone?.();
    wake();
  };
  setTimeout(() => {
    if (!landDone) {
      landDone = true;
      wake();
    }
  }, 6500);
  const wake = () => {
    if (!open || !waiting.length) return;
    const cap = landDone ? AHEAD.lanes : 2;
    while (waiting.length && running < cap) {
      const j = waiting.shift();
      running++;
      stats.early++;
      j.go().then(
        () => {
          running--;
          wake();
        },
        () => {
          running--;
          wake();
        },
      );
    }
  };
  const keyOf = (d) => {
    const s = d?.compute || d?.vertex;
    return s?.module && tag.has(s.module)
      ? s.module
      : d?.layout && typeof d.layout === 'object' && tag.has(d.layout)
        ? d.layout
        : null;
  };
  for (const k of ['createRenderPipelineAsync', 'createComputePipelineAsync']) {
    const f = dev[k].bind(dev);
    dev[k] = (d) => {
      if (!open) return f(d);
      const key = keyOf(d),
        L = key && tag.get(key);
      if (!L || L.free) return f(d);
      const r = rank.get(key);
      return new Promise((res, rej) => {
        let i = waiting.length;
        while (i > 0 && waiting[i - 1].r > r) i--;
        waiting.splice(i, 0, {
          L,
          r,
          go: () => {
            let p;
            try {
              p = f(d);
            } catch (e) {
              p = Promise.reject(e);
            }
            p.then(res, rej);
            return p;
          },
        });
        wake();
      });
    };
  }
  const mkLayout = dev.createPipelineLayout.bind(dev);
  dev.createPipelineLayout = (d) => {
    const l = mkLayout(d);
    if (open)
      for (const b of d.bindGroupLayouts || []) {
        const L = b && tag.get(b);
        if (L) {
          tag.set(l, L);
          rank.set(l, rank.get(b));
          break;
        }
      }
    return l;
  };
  const free = (L) => {
    if (L.free) return;
    L.free = true;
    for (let i = 0; i < waiting.length;) {
      const j = waiting[i];
      if (j.L === L) {
        waiting.splice(i, 1);
        stats.late++;
        j.go();
      } else i++;
    }
  };
  return {
    stats,
    lane(name, r0 = 0) {
      const L = {
        name,
        free: !open,
        mark(o, r = r0) {
          if (o && !L.free) {
            tag.set(o, L);
            rank.set(o, r);
          }
          return o;
        },
        release: () => free(L),
      };
      lanes.push(L);
      return L;
    },
    releaseAll() {
      landDone = true;
      for (const L of lanes) free(L);
    },
    close() {
      landDone = true;
      for (const L of lanes) free(L);
      open = false;
    },
  };
}
