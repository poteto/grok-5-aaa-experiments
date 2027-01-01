import { WORLD, windAt, gustAt, sinceImpact } from './world.js';
import { fixedStep } from './sim.js';

export function createPhysicsCore(ctx) {
  const W = WORLD,
    bodies = [];
  const top = ctx.services.station?.top,
    ground = ctx.services.station?.ground;
  const heightAt = (x, z) => (top ? top.at(x, z) : -50);
  const groundAt = (x, z) => (ground ? ground.at(x, z) : -50);
  const sea = () => ctx.services.sea || null;
  const parts = (b) => b.n;
  let sim = null;
  const STR = 6;
  const core = {
    gravity: W.gravity,
    heightAt,
    groundAt,
    seaHeightAt: (x, z, t) => sea()?.heightAt?.(x, z, t) ?? 0,
    contact(x, y, z, r = 0) {
      const h = heightAt(x, z),
        e = 0.5,
        dx = (heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e),
        dz = (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e);
      const l = Math.hypot(dx, 1, dz),
        n = [-dx / l, 1 / l, -dz / l];
      return { depth: (h - y) * n[1] + r, normal: n };
    },
    impactAt(x, y, z, t, out = [0, 0, 0]) {
      out[0] = out[1] = out[2] = 0;
      for (const e of W.impacts) {
        const a = sinceImpact(e, t),
          R = (e.radius || 20) * 1.5;
        if (a > 4 || a < 0) continue;
        const dx = x - e.pos[0],
          dz = z - e.pos[2],
          d = Math.hypot(dx, dz);
        if (d > R) continue;
        const f = 40 * (e.strength ?? 1) * (1 - d / R) * Math.exp(-a * 1.2) * Math.max(0, 1 - y / 40);
        out[0] += (W.wind.dir[0] * 0.7 + (dx / (d || 1)) * 0.3) * f;
        out[2] += (W.wind.dir[1] * 0.7 + (dz / (d || 1)) * 0.3) * f;
        out[1] += f * 0.6;
      }
      return out;
    },
    windAt(t, out) {
      return windAt(t, out);
    },
    gustAt,
    addBody({
      rest,
      links = new Uint32Array(0),
      pin,
      stiffness = 0.9,
      drag = 0.08,
      damping = 0.4,
      radius = 0.05,
      buoyancy = 0,
      iterations = 6,
    }) {
      const n = rest.length / 3,
        len = new Float32Array(links.length / 2);
      for (let i = 0; i < len.length; i++) {
        const a = links[i * 2] * 3,
          b = links[i * 2 + 1] * 3;
        len[i] = Math.hypot(rest[a] - rest[b], rest[a + 1] - rest[b + 1], rest[a + 2] - rest[b + 2]);
      }
      const off = bodies.reduce((s, b) => s + b.n, 0) * STR;
      const b = {
        n,
        off,
        rest: Float32Array.from(rest),
        links,
        len,
        pin: pin || new Float32Array(n),
        stiffness,
        drag,
        damping,
        radius,
        buoyancy,
        iterations,
        out: new Float32Array(n * 3),
      };
      b.positions = (t) => {
        const s = state(t);
        for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) b.out[i * 3 + k] = s[off + i * STR + k];
        return b.out;
      };
      bodies.push(b);
      sim = null;
      return b;
    },
  };
  const wind = [0, 0, 0],
    hit = [0, 0, 0];
  function step(s, t, dt) {
    windAt(t, wind);
    for (const b of bodies) {
      const o0 = b.off,
        N = parts(b),
        damp = Math.exp(-b.damping * dt);
      const prev = b._p || (b._p = new Float32Array(N * 3));
      for (let i = 0; i < N; i++) {
        const o = o0 + i * STR,
          w = 1 - b.pin[i];
        prev[i * 3] = s[o];
        prev[i * 3 + 1] = s[o + 1];
        prev[i * 3 + 2] = s[o + 2];
        if (w <= 0) continue;
        core.impactAt(s[o], s[o + 1], s[o + 2], t, hit);
        let fy = -W.gravity + hit[1];
        if (b.buoyancy)
          fy += Math.max(0, Math.min(2, core.seaHeightAt(s[o], s[o + 2], t) - s[o + 1])) * b.buoyancy * W.gravity;
        const acc = [hit[0], fy, hit[2]];
        for (let k = 0; k < 3; k++) {
          const v = s[o + 3 + k];
          s[o + 3 + k] = (v + (acc[k] + (wind[k] - v) * b.drag) * dt) * damp;
          s[o + k] += s[o + 3 + k] * dt;
        }
      }
      for (let it = 0; it < Math.min(b.iterations, 16); it++) {
        for (let j = 0; j < b.len.length; j++) {
          const ia = b.links[j * 2],
            ib = b.links[j * 2 + 1],
            a = o0 + ia * STR,
            c = o0 + ib * STR,
            wa = 1 - b.pin[ia],
            wb = 1 - b.pin[ib];
          if (wa + wb <= 0) continue;
          const dx = s[c] - s[a],
            dy = s[c + 1] - s[a + 1],
            dz = s[c + 2] - s[a + 2],
            d = Math.hypot(dx, dy, dz) || 1e-6;
          const k = ((d - b.len[j]) / d / (wa + wb)) * b.stiffness;
          s[a] += dx * k * wa;
          s[a + 1] += dy * k * wa;
          s[a + 2] += dz * k * wa;
          s[c] -= dx * k * wb;
          s[c + 1] -= dy * k * wb;
          s[c + 2] -= dz * k * wb;
        }
      }
      for (let i = 0; i < N; i++) {
        if (b.pin[i] >= 1) continue;
        const o = o0 + i * STR,
          h = heightAt(s[o], s[o + 2]) + b.radius;
        if (s[o + 1] < h) s[o + 1] = h;
        for (let k = 0; k < 3; k++) s[o + 3 + k] = (s[o + k] - prev[i * 3 + k]) / dt;
      }
    }
  }
  function state(t) {
    sim ||= fixedStep({
      hz: 60,
      warmup: 2,
      step,
      create() {
        const s = new Float32Array(bodies.reduce((a, b) => a + b.n, 0) * STR);
        for (const b of bodies)
          for (let i = 0; i < b.n; i++) for (let k = 0; k < 3; k++) s[b.off + i * STR + k] = b.rest[i * 3 + k];
        return s;
      },
    });
    return sim.at(t);
  }
  return core;
}
