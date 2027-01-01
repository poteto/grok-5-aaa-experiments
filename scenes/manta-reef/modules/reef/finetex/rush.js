export const RUSH = { from: 0.2, full: 0.5, floor: 0, blocks: 1, down: 0.12, up: 0.5, rest: 1.5 };

export function createRush(o = RUSH) {
  let last = null,
    speed = 0,
    hold = 0,
    still = 0,
    run = 0,
    clock = 0,
    on = false;
  const R = {
    get hold() {
      return hold;
    },
    reset() {
      last = null;
      speed = 0;
      hold = 0;
      still = 0;
      run = 0;
      on = false;
    },
    step(cam, dt) {
      const e = cam.position,
        t = cam.target;
      dt = dt > 0 ? Math.min(dt, 0.1) : 1 / 60;
      let d = 0;
      if (last) {
        d = Math.hypot(e[0] - last[0], e[1] - last[1], e[2] - last[2]);
        const D = Math.max(1, cam.focusDistance || Math.hypot(t[0] - e[0], t[1] - e[1], t[2] - e[2]));
        if (d < 1.5) speed += (Math.min(4, d / dt / D) - speed) * (1 - Math.exp(-dt / 0.08));
      }
      last = [e[0], e[1], e[2]];
      const x = Math.min(1, Math.max(0, (speed - o.from) / (o.full - o.from))),
        want = x * x * (3 - 2 * x);
      hold += (want - hold) * (1 - Math.exp(-dt / (want > hold ? o.down : o.up)));
      if (hold < 0.01 && want === 0) hold = 0;
      return d;
    },
    follow(cam, now, jump) {
      const dt = (now - clock) / 1000;
      clock = now;
      if (jump || dt > 0.5) {
        R.reset();
        R.step(cam, 1 / 60);
        return false;
      }
      const d = R.step(cam, Math.max(dt, 1 / 120));
      if (d > 1e-5) {
        still = 0;
        if (++run >= 3) on = true;
      } else {
        still += dt;
        if (!on) run = 0;
      }
      if (on && still > o.rest && hold === 0) {
        on = false;
        run = 0;
      }
      return on;
    },
    q(q) {
      return q > o.floor ? q + (o.floor - q) * hold : q;
    },
    blocks(b) {
      return b > o.blocks ? b + (o.blocks - b) * hold : b;
    },
  };
  return R;
}

export function followRush(R, list) {
  const F = new Map();
  const join = () => {
    for (const [g, c] of list()) {
      if (!c || F.has(c) || typeof c.apply !== 'function') continue;
      const set = c.apply,
        f = { set, q: typeof g.q === 'number' ? g.q : null };
      c.apply = (q) => {
        f.q = +q;
        return set.call(c, R.q(f.q));
      };
      F.set(c, f);
    }
  };
  return {
    join,
    push() {
      join();
      for (const [c, f] of F) if (f.q != null && f.q > RUSH.floor) f.set.call(c, R.q(f.q));
    },
  };
}

export function watchHands(options = {}) {
  const H = { on: false, off() {} };
  try {
    const w = globalThis.window,
      s = new URLSearchParams(globalThis.location?.search || '');
    if (
      !w ||
      w.parent === w ||
      options.capture ||
      options.budget?.capture ||
      (s.has('capture') && s.get('capture') !== '0')
    )
      return H;
    const host = w.parent,
      kinds = ['pointerdown', 'wheel', 'keydown', 'touchstart'];
    const seen = () => {
      H.on = true;
      H.off();
    };
    H.off = () => {
      for (const k of kinds) host.removeEventListener(k, seen, true);
      H.off = () => {};
    };
    for (const k of kinds) host.addEventListener(k, seen, { capture: true, passive: true });
  } catch {}
  return H;
}
