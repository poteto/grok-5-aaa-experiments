const SKIP = /tree|veg|forest|foli|bird|flock|plant|grass|bush|shrub|creature|dragon|debris|ember|phys|grounddetail/i;

const asked = new WeakMap();
function seatPipes(g, N, span, lo) {
  let m = asked.get(g);
  if (!m) asked.set(g, (m = new Map()));
  const key = [N, span, lo.toFixed(3)].join();
  let p = m.get(key);
  if (!p) {
    m.set(
      key,
      (p = Promise.all([
        g.render(
          'grounddetail/seat',
          `@in uniform gd_sv: vec4f; @in ro gd_geo: array<vec4u>; @in ro gd_ins: array<vec4f>; @in ro gd_tab: array<u32>;
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f {
  let q = vec4f(bitcast<vec3f>(gd_geo[vi].xyz), 1); let o = gd_tab[ii] * 5u;
  let p = vec3f(dot(gd_ins[o], q), dot(gd_ins[o + 1u], q), dot(gd_ins[o + 2u], q));
  return vec4f((p.x - gd_sv.x) * gd_sv.w * 2.0 - 1.0, 1.0 - (p.z - gd_sv.y) * gd_sv.w * 2.0, (p.y - gd_sv.z) / ${span}.0, 1); }`,
          { targets: null, cull: 'none' },
        ),
        g.compute(
          'grounddetail/seatread',
          `@in texD gd_z; @in rw gd_o: array<f32>;
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { let d = textureLoad(gd_z, vec2i(id.xy), 0); gd_o[id.y * ${N}u + id.x] = select(-1e9, d * ${span}.0 + ${lo.toFixed(3)}, d > 0.0); }`,
        ),
      ])),
    );
    p.catch(() => {});
  }
  return p;
}

export function prepareSeat(E, P, opt = {}) {
  if (E.g?.read && E.g.compute && E.g.render)
    try {
      seatPipes(E.g, opt.seatRes || 1024, 300, P[1] - 150);
    } catch {}
}

const seatList = (E) =>
  (E.perf?.batches || []).filter(
    (b) =>
      b &&
      b.enabled !== false &&
      b.count > 0 &&
      b.B?.geo &&
      b.B.ins &&
      b.B.idx &&
      b.parts?.length &&
      !SKIP.test(b.name || ''),
  );
const seatSig = (list, P, R, opt) => [P[0], P[1], P[2], R, opt.seatRes || 1024, list.length].join();
let earlySeat = null;

async function readRawSeat(E, P, R, opt = {}) {
  const { g, device } = E,
    list = seatList(E);
  if (!list.length || !g?.read) return null;
  const N = opt.seatRes || 1024,
    x0 = P[0] - R,
    z0 = P[2] - R,
    lo = P[1] - 150,
    span = 300;
  const tmp = [],
    keep = (r) => (tmp.push(r), r);
  try {
    const [rp_, cp] = await seatPipes(g, N, span, lo);
    const U = keep(g.ubo(16));
    device.queue.writeBuffer(U, 0, new Float32Array([x0, z0, lo, 1 / (2 * R)]));
    const jobs = [];
    for (const b of list) {
      if (b.B.ins.size !== Math.ceil((Math.max(1, b.count) * 80) / 16) * 16) continue;
      const I = b._cpuInst || (await g.read(b.B.ins, b.count * 80)),
        by = b.parts.map(() => []);
      for (let i = 0; i < b.count; i++) {
        const o = i * 20,
          p = b.parts[I[o + 16]];
        if (!p?.bb) continue;
        const m = p.bb.c,
          r = p.bb.r * I[o + 17];
        const x = I[o] * m[0] + I[o + 1] * m[1] + I[o + 2] * m[2] + I[o + 3],
          z = I[o + 8] * m[0] + I[o + 9] * m[1] + I[o + 10] * m[2] + I[o + 11];
        if (Math.abs(x - P[0]) < R + r && Math.abs(z - P[2]) < R + r) by[I[o + 16]].push(i);
      }
      const tab = [],
        dr = [];
      by.forEach((l, pi) => {
        if (!l.length) return;
        const L = b.parts[pi].L,
          lv = L[l.length > 200 && L.length > 1 ? 1 : 0];
        dr.push([lv.indices.length, l.length, lv.first, tab.length]);
        for (const i of l) tab.push(i);
      });
      if (!tab.length) continue;
      const T = keep(g.sbo(tab.length * 4, Uint32Array.from(tab)));
      const job = (B, dr) =>
        jobs.push({ b: { B }, dr, bg: rp_.bind({ gd_sv: U, gd_geo: B.geo, gd_ins: b.B.ins, gd_tab: T }) });
      if (b.aside) {
        const off = dr.filter((d) => d[2] < 0);
        for (const d of off) d[2] = -1 - d[2];
        if (off.length) job(keep(b.aside()), off);
        job(
          b.B,
          dr.filter((d) => !off.includes(d)),
        );
      } else job(b.B, dr);
    }
    if (!jobs.length) return null;
    const Z = keep(g.tex(N, N, 'depth32float')),
      O = keep(g.sbo(N * N * 4));
    g.run((e) => {
      const rp = e.beginRenderPass({
        colorAttachments: [],
        depthStencilAttachment: { view: Z.view, depthLoadOp: 'clear', depthClearValue: 0, depthStoreOp: 'store' },
      });
      rp.setPipeline(rp_.pipe);
      for (const j of jobs) {
        rp.setBindGroup(0, j.bg);
        rp.setIndexBuffer(j.b.B.idx, 'uint32');
        for (const d of j.dr) rp.drawIndexed(d[0], d[1], d[2], 0, d[3]);
      }
      rp.end();
    });
    g.dispatch(cp, { gd_z: Z, gd_o: O }, N / 8, N / 8);
    const T = await g.read(O, N * N * 4);
    return { T, from: jobs.map((j) => j.b.name).join(',') };
  } finally {
    for (const r of tmp) r.destroy();
  }
}

export function startSeatEarly(E, film, cfg) {
  earlySeat = null;
  if (!E?.g?.read || !E.W?.height || cfg.drawn === false || typeof E.W.surfaceHeight === 'function') return;
  try {
    const list = seatList(E);
    if (!list.length) return;
    const P = [...((E.W.perch || film?.perch)?.position || [320, 90, 250])];
    const p = readRawSeat(E, P, cfg.radius, cfg);
    p.catch(() => {});
    earlySeat = { E, list, key: seatSig(list, P, cfg.radius, cfg), p };
  } catch {
    earlySeat = null;
  }
}

export async function drawnSurface(E, P, R, base, opt = {}) {
  const { g, W } = E,
    list = seatList(E);
  if (!list.length || !g?.read) return null;
  const N = opt.seatRes || 1024,
    c = (2 * R) / N,
    x0 = P[0] - R,
    z0 = P[2] - R;
  try {
    let raw = null;
    const j = earlySeat;
    earlySeat = null;
    if (j && j.E === E && j.key === seatSig(list, P, R, opt) && list.every((b, i) => b === j.list[i])) {
      try {
        raw = await j.p;
      } catch {
        raw = null;
      }
    }
    if (!raw) raw = await readRawSeat(E, P, R, opt);
    if (!raw) return null;
    const T = raw.T;
    const D = W._,
      gL = D?.gL,
      M = 256,
      mc = (2 * R) / M,
      G = new Float32Array(M * M);
    for (let j = 0; j < M; j++)
      for (let i = 0; i < M; i++) G[j * M + i] = base(x0 + (i + 0.5) * mc, z0 + (j + 0.5) * mc);
    const gb = (x, z) => {
      const u = Math.min(M - 1.001, Math.max(0, (x - x0) / mc - 0.5)),
        v = Math.min(M - 1.001, Math.max(0, (z - z0) / mc - 0.5)),
        i = u | 0,
        j = v | 0,
        a = u - i,
        b = v - j,
        k = j * M + i;
      return (G[k] * (1 - a) + G[k + 1] * a) * (1 - b) + (G[k + M] * (1 - a) + G[k + M + 1] * a) * b;
    };
    let hit = 0;
    const lim = opt.seatLimit || 4;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i,
          x = x0 + (i + 0.5) * c,
          z = z0 + (j + 0.5) * c,
          h = gb(x, z);
        let y = T[k];
        if (y < -1e8 || Math.abs(y - h) > lim) {
          T[k] = h;
          continue;
        }
        hit++;
        if (gL && Math.abs(x - gL.cx) < gL.size / 2 && Math.abs(z - gL.cz) < gL.size / 2 && gL.at(x, z) > 0.015)
          y = Math.max(y, h);
        else if (W.basaltOwns && W.basaltOwns(x, z) < 0.5) y = Math.max(y, h);
        T[k] = y;
      }
    if (hit < N * N * 0.02) return null;
    const H = (x, z) => {
      const u = (x - x0) / c - 0.5,
        v = (z - z0) / c - 0.5;
      if (!(u >= 0 && v >= 0 && u < N - 1 && v < N - 1)) return base(x, z);
      const i = u | 0,
        j = v | 0,
        a = u - i,
        b = v - j,
        k = j * N + i;
      return (T[k] * (1 - a) + T[k + 1] * a) * (1 - b) + (T[k + N] * (1 - a) + T[k + N + 1] * a) * b;
    };
    H.cover = hit / (N * N);
    H.from = raw.from;
    return H;
  } catch (e) {
    console.warn('ground detail: drawn surface unavailable', e);
    return null;
  }
}
