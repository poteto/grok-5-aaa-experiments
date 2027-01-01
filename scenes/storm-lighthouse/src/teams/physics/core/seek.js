export function makeSeeker({ create, step, clone, hz = 60, loop = 24, looping = true, warmup = 0, checkpoint = 1 }) {
  const dt = 1 / hz,
    every = Math.max(1, Math.round(checkpoint * hz)),
    wrap = (t) => (looping && loop > 0 ? ((t % loop) + loop) % loop : Math.max(0, t));
  const total = loop > 0 ? Math.round(loop * hz) : Infinity;
  const copy = clone || ((s) => s.slice()),
    marks = new Map();
  let cur = create(),
    k = 0;
  for (let i = -Math.round(warmup * hz); i < 0; i++) step(cur, wrap(i * dt), dt, i);
  marks.set(0, copy(cur));
  return {
    hz,
    dt,
    get steps() {
      return k;
    },
    at(t) {
      const goal = Math.min(total - 1, Math.floor(wrap(t) * hz + 1e-6));
      let best = k;
      if (goal < k || !marks.has(Math.floor(goal / every) * every) || goal - k > every) {
        best = Math.floor(goal / every) * every;
        while (!marks.has(best)) best -= every;
      }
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
  };
}

export function particleBodies(env) {
  const bodies = [],
    STR = 6,
    wind = [0, 0, 0],
    hit = [0, 0, 0],
    wat = [0, 0, 0, 0];
  let seeker = null,
    total = 0;
  function step(s, t, dt) {
    for (const b of bodies) {
      const { n, off, P, pin, L, len } = b,
        damp = Math.exp(-b.damping * dt);
      let sampled = false;
      for (let i = 0; i < n; i++) {
        const o = off + i * STR,
          w = 1 - pin[i];
        P[i * 3] = s[o];
        P[i * 3 + 1] = s[o + 1];
        P[i * 3 + 2] = s[o + 2];
        if (w <= 0) continue;
        if (!sampled || (i & 7) === 0) {
          env.wind(s[o], s[o + 1], s[o + 2], t, wind);
          env.impact(s[o], s[o + 1], s[o + 2], t, hit);
          if (b.buoyancy && !env.water(s[o], s[o + 2], t, wat)) wat[0] = -1e9;
          sampled = true;
        }
        let ax = hit[0],
          ay = -env.gravity + hit[1],
          az = hit[2],
          drag = b.drag;
        let fx = wind[0],
          fy = wind[1],
          fz = wind[2];
        if (b.buoyancy && wat[0] > s[o + 1]) {
          ay += Math.min(2, wat[0] - s[o + 1]) * b.buoyancy * env.gravity;
          fx = wat[1];
          fy = wat[2];
          fz = wat[3];
          drag = Math.max(drag, 2);
        }
        s[o + 3] = (s[o + 3] + (ax + (fx - s[o + 3]) * drag) * dt) * damp;
        s[o + 4] = (s[o + 4] + (ay + (fy - s[o + 4]) * drag) * dt) * damp;
        s[o + 5] = (s[o + 5] + (az + (fz - s[o + 5]) * drag) * dt) * damp;
        s[o] += s[o + 3] * dt;
        s[o + 1] += s[o + 4] * dt;
        s[o + 2] += s[o + 5] * dt;
      }
      const its = Math.min(b.iterations, 16);
      for (let it = 0; it < its; it++)
        for (let j = 0; j < len.length; j++) {
          const k = it & 1 ? len.length - 1 - j : j,
            ia = L[k * 2],
            ib = L[k * 2 + 1],
            a = off + ia * STR,
            c = off + ib * STR,
            wa = 1 - pin[ia],
            wb = 1 - pin[ib];
          if (wa + wb <= 0) continue;
          const dx = s[c] - s[a],
            dy = s[c + 1] - s[a + 1],
            dz = s[c + 2] - s[a + 2],
            d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
          const f = ((d - len[k]) / d / (wa + wb)) * b.stiffness;
          s[a] += dx * f * wa;
          s[a + 1] += dy * f * wa;
          s[a + 2] += dz * f * wa;
          s[c] -= dx * f * wb;
          s[c + 1] -= dy * f * wb;
          s[c + 2] -= dz * f * wb;
        }
      for (let i = 0; i < n; i++) {
        if (pin[i] >= 1) continue;
        const o = off + i * STR;
        const q = env.push(s[o], s[o + 1], s[o + 2], b.radius);
        if (q) {
          s[o] += q[0];
          s[o + 1] += q[1];
          s[o + 2] += q[2];
        }
        for (let c = 0; c < 3; c++) s[o + 3 + c] = (s[o + c] - P[i * 3 + c]) / dt;
        if (q) {
          const r = 1 - b.friction;
          s[o + 3] *= r;
          s[o + 4] *= r;
          s[o + 5] *= r;
        }
      }
    }
  }
  return {
    bodies,
    reset() {
      seeker = null;
    },
    add({
      rest,
      links = new Uint32Array(0),
      pin,
      stiffness = 0.9,
      drag = 0.08,
      damping = 0.4,
      radius = 0.05,
      buoyancy = 0,
      iterations = 6,
      friction = 0.2,
    }) {
      const n = rest.length / 3,
        len = new Float32Array(links.length / 2);
      for (let i = 0; i < len.length; i++) {
        const a = links[i * 2] * 3,
          b = links[i * 2 + 1] * 3;
        len[i] = Math.hypot(rest[a] - rest[b], rest[a + 1] - rest[b + 1], rest[a + 2] - rest[b + 2]);
      }
      const b = {
        n,
        off: total,
        rest: Float32Array.from(rest),
        links,
        L: links,
        len,
        pin: pin || new Float32Array(n),
        stiffness,
        drag,
        damping,
        radius,
        buoyancy,
        iterations,
        friction,
        out: new Float32Array(n * 3),
        P: new Float32Array(n * 3),
      };
      total += n * STR;
      bodies.push(b);
      seeker = null;
      b.positions = (t) => {
        seeker ||= makeSeeker({
          hz: 60,
          loop: env.loop,
          looping: env.looping,
          warmup: 2,
          step,
          create() {
            const s = new Float32Array(total);
            for (const c of bodies)
              for (let i = 0; i < c.n; i++) for (let k = 0; k < 3; k++) s[c.off + i * STR + k] = c.rest[i * 3 + k];
            return s;
          },
        });
        const s = seeker.at(t);
        for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) b.out[i * 3 + k] = s[b.off + i * STR + k];
        return b.out;
      };
      return b;
    },
  };
}
