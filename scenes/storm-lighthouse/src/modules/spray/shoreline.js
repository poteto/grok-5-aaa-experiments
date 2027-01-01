import { SCENE } from '../../sceneDesc.js';
import { writeFrameState } from '../../state.js';
import { getSharedSeaLog } from '../../legacy/sealog.js';

export const MAP = { half: 140, n: 448 };
export const TICKS = 96;
export const SPACING = 1.5;

const mapCode = /* wgsl */ `
@group(1) @binding(0) var<storage, read_write> cells: array<vec4f>;
@compute @workgroup_size(64) fn main(@builtin(global_invocation_id) g: vec3u) {
  let n = ${MAP.n}u;
  let ij = vec2f(f32(g.x % n), f32(g.x / n));
  let xz = (ij + 0.5) / f32(n) * ${2 * MAP.half}.0 - ${MAP.half}.0;
  let f = stackFieldAt(xz);
  cells[g.x] = vec4f(f.r, max(f.g, -20.0), f.b, stackSdfAt(vec3f(xz.x, 18.0, xz.y)));
}`;

async function sampler(kit, label, code, kinds) {
  const layout = kit.layout(kinds);
  const pipe = await kit.compute(label, code, layout, true);
  return (enc, bufs, count) => {
    const p = kit.computePass(enc);
    p.setPipeline(pipe);
    p.setBindGroup(1, kit.group(layout, bufs));
    p.dispatchWorkgroups(Math.ceil(count / 64));
    p.end();
  };
}

export async function readRockMap(kit) {
  const run = await sampler(kit, 'sprayRockMap', mapCode, ['w']);
  const buf = kit.buffer(MAP.n * MAP.n * 16);
  const enc = kit.dev.createCommandEncoder();
  run(enc, [buf], MAP.n * MAP.n);
  kit.dev.queue.submit([enc.finish()]);
  return kit.read(buf);
}

export function rockLookup(raw) {
  const n = MAP.n,
    k = n / (2 * MAP.half);
  return (x, z, ch = 0) => {
    const fx = Math.min(n - 1.001, Math.max(0, (x + MAP.half) * k - 0.5));
    const fz = Math.min(MAP.n - 1.001, Math.max(0, (z + MAP.half) * k - 0.5));
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      o = (j * n + i) * 4 + ch,
      r = n * 4;
    const a = raw[o] + (raw[o + 4] - raw[o]) * u,
      b = raw[o + r] + (raw[o + r + 4] - raw[o + r]) * u;
    return a + (b - a) * v;
  };
}

function contours(raw, iso) {
  const n = MAP.n,
    cell = (2 * MAP.half) / n;
  const val = (i, j) => (i === 0 || j === 0 || i === n - 1 || j === n - 1 ? 1 : raw[(j * n + i) * 4] - iso);
  const next = new Map(),
    pos = new Map();
  const edge = (i, j, vert) => {
    const id = (j * n + i) * 2 + vert;
    if (!pos.has(id)) {
      const a = val(i, j),
        b = vert ? val(i, j + 1) : val(i + 1, j),
        f = a / (a - b);
      pos.set(id, [(i + 0.5 + (vert ? 0 : f)) * cell - MAP.half, (j + 0.5 + (vert ? f : 0)) * cell - MAP.half]);
    }
    return id;
  };
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const c =
        (val(i, j) < 0 ? 1 : 0) |
        (val(i + 1, j) < 0 ? 2 : 0) |
        (val(i + 1, j + 1) < 0 ? 4 : 0) |
        (val(i, j + 1) < 0 ? 8 : 0);
      if (c === 0 || c === 15) continue;
      const E = [() => edge(i, j, 0), () => edge(i + 1, j, 1), () => edge(i, j + 1, 0), () => edge(i, j, 1)];
      for (const [a, b] of CASES[c]) next.set(E[a](), E[b]());
    }
  const loops = [];
  for (const start of next.keys()) {
    const pts = [];
    let e = start;
    while (next.has(e)) {
      pts.push(pos.get(e));
      const q = next.get(e);
      next.delete(e);
      e = q;
    }
    if (pts.length > 8) loops.push(pts);
  }
  return loops;
}

const CASES = {
  1: [[3, 0]],
  2: [[0, 1]],
  3: [[3, 1]],
  4: [[1, 2]],
  5: [
    [3, 0],
    [1, 2],
  ],
  6: [[0, 2]],
  7: [[3, 2]],
  8: [[2, 3]],
  9: [[2, 0]],
  10: [
    [0, 1],
    [2, 3],
  ],
  11: [[2, 1]],
  12: [[1, 3]],
  13: [[1, 0]],
  14: [[0, 3]],
};

function resample(pts, step) {
  const acc = [0];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    acc.push(acc[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const L = acc[pts.length],
    m = Math.max(8, Math.round(L / step)),
    out = [];
  let k = 0;
  for (let i = 0; i < m; i++) {
    const s = (i / m) * L;
    while (acc[k + 1] < s) k++;
    const a = pts[k],
      b = pts[(k + 1) % pts.length],
      f = (s - acc[k]) / Math.max(acc[k + 1] - acc[k], 1e-6);
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return { pts: out, length: L };
}

export function smoothLoop(arr, radius, passes = 1) {
  const m = arr.length;
  let a = Float32Array.from(arr);
  for (let p = 0; p < passes; p++) {
    const b = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      let s = 0,
        w = 0;
      for (let d = -radius; d <= radius; d++) {
        const q = radius + 1 - Math.abs(d);
        s += a[(i + d + m * 4) % m] * q;
        w += q;
      }
      b[i] = s / w;
    }
    a = b;
  }
  return a;
}

export function traceShores(raw) {
  const rock = rockLookup(raw);
  const [wx, wz] = SCENE.wind.dir;
  const loops = [];
  let all = contours(raw, 0.6),
    total = 0;
  const lenOf = (c) =>
    c.reduce((s, a, i) => {
      const b = c[(i + 1) % c.length];
      return s + Math.hypot(b[0] - a[0], b[1] - a[1]);
    }, 0);
  all.sort((a, b) => b.length - a.length);
  all = all.filter((c, i) => {
    total += lenOf(c);
    return i === 0 || total < 1000;
  });
  const spacing = Math.max(SPACING, total / 450),
    rim = MAP.half - (5 * 2 * MAP.half) / MAP.n;
  for (const c of all) {
    let area = 0;
    for (let i = 0; i < c.length; i++) {
      const a = c[i],
        b = c[(i + 1) % c.length];
      area += a[0] * b[1] - b[0] * a[1];
    }
    area *= 0.5;
    if (Math.abs(area) < 12) continue;
    if (area < 0) c.reverse();
    const { pts, length } = resample(c, spacing);
    const m = pts.length,
      r = Math.min(2, m >> 3);
    const X = smoothLoop(
        pts.map((p) => p[0]),
        r,
      ),
      Z = smoothLoop(
        pts.map((p) => p[1]),
        r,
      );
    const cx = X.reduce((s, v) => s + v, 0) / m,
      cz = Z.reduce((s, v) => s + v, 0) / m;
    if (rock(cx, cz) > 3 && Math.abs(area) < 200) continue;
    const nx = new Float32Array(m),
      nz = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      const a = (i + m - 1) % m,
        b = (i + 1) % m;
      nx[i] = Z[b] - Z[a];
      nz[i] = X[a] - X[b];
    }
    const sx = smoothLoop(nx, Math.min(4, m >> 3)),
      sz = smoothLoop(nz, Math.min(4, m >> 3));
    const wall = new Float32Array(m),
      open = new Float32Array(m),
      face = new Float32Array(m);
    for (let i = 0; i < m; i++) {
      const l = Math.hypot(sx[i], sz[i]) || 1;
      nx[i] = sx[i] / l;
      nz[i] = sz[i] / l;
      let top = 0;
      for (let d = 1.5; d <= 9; d += 1.5) top = Math.max(top, rock(X[i] - nx[i] * d, Z[i] - nz[i] * d, 1));
      const cut = Math.max(Math.abs(X[i]), Math.abs(Z[i])) > rim;
      wall[i] = cut ? 0 : top;
      let free = 1;
      for (let d = 6; d <= 60; d += 4) {
        const q = rock(X[i] + nx[i] * 3 - wx * d, Z[i] + nz[i] * 3 - wz * d);
        if (q < 0 && rock(X[i] + nx[i] * 3 - wx * d, Z[i] + nz[i] * 3 - wz * d, 1) > 8) {
          free = Math.min(free, 0.25 + d / 80);
          break;
        }
      }
      open[i] = cut ? 0 : free;
      face[i] = -(nx[i] * wx + nz[i] * wz);
    }
    loops.push({
      m,
      length,
      step: length / m,
      area: Math.abs(area),
      cx,
      cz,
      x: X,
      z: Z,
      nx,
      nz,
      wall: smoothLoop(wall, 2),
      open: smoothLoop(open, Math.min(6, m >> 2)),
      face,
    });
  }
  loops.sort((a, b) => b.area - a.area);
  let base = 0;
  loops.forEach((l, i) => {
    l.index = i;
    l.base = base;
    l.main = i === 0;
    base += l.m;
  });
  return { loops, count: base, rock };
}

export async function logSea(ctx, kit, ocean, shores) {
  const { dev, eng } = kit,
    n = shores.count;
  const spots = new Float32Array(n * 4);
  for (const l of shores.loops)
    for (let i = 0; i < l.m; i++) spots.set([l.x[i], l.z[i], l.nx[i], l.nz[i]], (l.base + i) * 4);
  const { pipe, layout } = await getSharedSeaLog(ctx, kit);
  const spotBuf = kit.buffer(spots),
    out = kit.buffer(n * TICKS * 16),
    tick = kit.uniform(16);
  const g = kit.group(layout, [out, spotBuf, tick]);
  const keep = eng.frame.f32.slice();
  const cam = { position: [0, 50, 150], target: [0, 30, 0], fovY: 0.8 };
  const dt = SCENE.duration / TICKS;
  for (let k = 0; k < TICKS; k++) {
    const t = k * dt;
    eng.frame.set4('camPos', 0, 50, 150, t);
    eng.frame.views.params[1] = SCENE.duration;
    if (eng.timeline) writeFrameState(eng.frame, eng, eng.timeline.evaluate(t), t);
    dev.queue.writeBuffer(eng.frameBuffer, 0, eng.frame.f32);
    dev.queue.writeBuffer(tick, 0, Uint32Array.of(k, n, 1, 0));
    const enc = dev.createCommandEncoder();
    ocean.prepare(enc, { t, dt, cam, frame: eng.frame, index: k, historyValid: false, width: 1920, height: 1080 });
    const p = kit.computePass(enc);
    p.setPipeline(pipe);
    p.setBindGroup(1, g);
    p.dispatchWorkgroups(Math.ceil(n / 64));
    p.end();
    dev.queue.submit([enc.finish()]);
  }
  eng.frame.f32.set(keep);
  dev.queue.writeBuffer(eng.frameBuffer, 0, keep);
  const data = await kit.read(out);
  out.destroy();
  return data;
}
