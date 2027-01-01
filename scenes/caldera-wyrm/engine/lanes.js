const PACE = 64;
export function lanes({ queue, busy, hold, blocked, run, done, idle }) {
  let draining = false,
    pacing = false,
    fences = 0,
    barrier = false,
    again = false;
  const urgent = new Set();
  const touches = (op, set) => {
    if (op.res) for (const r of op.res) if (set.has(r)) return true;
    return false;
  };
  const pending = () => queue.length > 0 || pacing;
  function mark() {
    const need = new Set(urgent);
    let all = false;
    for (let i = queue.length - 1; i >= 0; i--) {
      const op = queue[i];
      op.need = false;
      if (op.fence && !op.res) {
        if (!op.pace && all) op.need = true;
        continue;
      }
      if (op.wall) {
        if (need.size) {
          op.need = true;
          all = true;
        }
        continue;
      }
      if (all || touches(op, need)) {
        op.need = true;
        for (const r of op.res) need.add(r);
      }
    }
  }
  function drain() {
    if (draining) {
      again = true;
      return;
    }
    draining = true;
    try {
      do {
        again = false;
        if (pacing && !urgent.size) break;
        if (urgent.size) mark();
        const held = new Set(),
          rest = [];
        let wall = false;
        for (let i = 0; i < queue.length; i++) {
          const op = queue[i];
          if (op.fence && !op.res) {
            if (op.pace) {
              if (rest.length || pacing) {
                rest.push(op);
                continue;
              }
              if (++fences % PACE === 0 && i < queue.length - 1) {
                pacing = true;
                const go = () => {
                  pacing = false;
                  drain();
                };
                done().then(go, go);
              }
              continue;
            }
            if (rest.length || pacing) {
              rest.push(op);
              wall = true;
              continue;
            }
            op.fn?.();
            continue;
          }
          const free =
            !wall &&
            !(pacing && !op.need) &&
            !blocked(op) &&
            (op.wall ? !rest.some((o) => !o.pace) : !touches(op, held));
          if (free) {
            if (op.res) hold(op.res, -1);
            if (op.fence) op.fn();
            else run(op);
            continue;
          }
          rest.push(op);
          if (op.wall) wall = true;
          else for (const r of op.res) held.add(r);
        }
        queue.length = 0;
        for (const op of rest) queue.push(op);
        barrier = rest.some((o) => o.wall || (o.fence && !o.res && !o.pace));
      } while (again);
    } finally {
      draining = false;
    }
    if (!pending()) idle();
  }
  return {
    pending,
    drain,
    must(res, deps) {
      if (barrier || pacing || (deps && blocked({ deps }))) return true;
      if (!res) return queue.length > 0;
      for (const r of res) if (busy.has(r)) return true;
      return false;
    },
    enqueue(op) {
      if (op.fence && !op.pace && !op.res) barrier = true;
      if (!op.fence && !op.res) {
        op.wall = true;
        barrier = true;
      }
      if (op.res) hold(op.res, 1);
      queue.push(op);
    },
    wait(r) {
      if (!busy.has(r) && !barrier) return Promise.resolve();
      urgent.add(r);
      return new Promise((fn) => {
        const op = {
          fence: true,
          res: [r],
          fn: () => {
            urgent.delete(r);
            fn();
          },
        };
        hold(op.res, 1);
        queue.push(op);
        drain();
      });
    },
    pace() {
      if (!pacing && ++fences % PACE === 0) {
        pacing = true;
        const go = () => {
          pacing = false;
          drain();
        };
        done().then(go, go);
      }
      return Promise.resolve();
    },
    unpace() {
      if (pacing) {
        pacing = false;
        drain();
      }
    },
    clear() {
      barrier = false;
      pacing = false;
      urgent.clear();
    },
  };
}
