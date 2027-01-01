//
//
//
//
//
//
import * as shots from '../../shots.js';
import { played } from '../../vista/open-cam.js';

const MOVING = new Set(['train', 'ride', 'cover', 'cues', 'physics', 'plume', 'fx']);
const par = (eng, k, d) => +(eng.params?.read?.(k, d) ?? d);
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const unit = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dirOf = (c) => unit([0, 1, 2].map((i) => c.target[i] - c.position[i]));
const tanOf = (f) => Math.tan((clamp(f, 1, 150) * Math.PI) / 360);
const fovOf = (k) => (Math.atan(k) * 360) / Math.PI;
//
//
const NEAR = 0.02,
  NEAR_MIN = 1,
  NEAR_MAX = 8,
  TURN = 0.08,
  LENS = 0.02;

//
export const SEEN_WGSL = /*wgsl*/ `
struct SeenU { off: vec4u, k: vec4f };
@group(2) @binding(0) var seenZ: texture_depth_2d;
@group(2) @binding(1) var<storage, read_write> seenB: array<atomic<u32>>;
@group(2) @binding(2) var<uniform> seenU: SeenU;
fn seenSet(w: u32, id: u32) { let b = 1u << (id & 31u); if ((atomicLoad(&seenB[w + (id >> 5u)]) & b) == 0u) { atomicOr(&seenB[w + (id >> 5u)], b); } }
fn seenSent(id: u32) { seenSet(seenU.off.x + seenU.off.z, id); seenSet(seenU.off.y + seenU.off.z, id); }
fn seenMark(id: u32, fc: vec4f) {
  if (fc.z * seenU.k.x < textureLoad(seenZ, vec2i(fc.xy), 0)) { return; }
  seenSet(seenU.off.x, id); seenSet(seenU.off.y, id);
}`;

export const canSee = (eng) =>
  !!eng &&
  !!eng.device &&
  !eng.baking &&
  !eng.accumulate &&
  eng.quality !== 'ref' &&
  eng.mode !== 1 &&
  !eng.seenDone &&
  !!par(eng, 'seen', 0);

const layouts = (eng) =>
  (eng.seenL ||= {
    frag: eng.device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: 2, texture: { sampleType: 'depth' } },
        { binding: 1, visibility: 2, buffer: { type: 'storage' } },
        { binding: 2, visibility: 3, buffer: { type: 'uniform' } },
      ],
    }),
    comp: eng.device.createBindGroupLayout({
      entries: [
        { binding: 1, visibility: 4, buffer: { type: 'storage' } },
        { binding: 2, visibility: 4, buffer: { type: 'uniform' } },
      ],
    }),
  });

//
//
//
//
export function wantSeen(eng, client) {
  if (!canSee(eng)) return false;
  const L = layouts(eng);
  //
  client.ready = Promise.resolve()
    .then(() => client.probe(L))
    .catch((e) => {
      console.warn('seen:', e?.message || e);
      return null;
    });
  (eng.seenClients ||= []).push(client);
  return true;
}

export async function measureSeen(eng, ctx) {
  const clients = eng.seenClients;
  eng.seenClients = null;
  eng.seenDone = true;
  if (!clients?.length) return;
  try {
    await measure(eng, ctx, clients, performance.now());
  } catch (e) {
    console.warn('seen: nothing skipped,', e?.message || e);
  }
}

async function measure(eng, ctx, clients, t00) {
  const probes = await Promise.all(clients.map((c) => c.ready));
  const live = clients.map((c, i) => ({ c, p: probes[i], words: Math.ceil(c.n / 32) })).filter((x) => x.p);
  const tmp = [];
  const keep = (o) => (tmp.push(o), o);
  try {
    if (live.length && eng.T) await run(eng, ctx, live, keep, t00);
  } finally {
    for (const o of tmp) o.destroy();
    for (const X of live) X.p.dispose?.();
  }
}

async function run(eng, ctx, live, keep, t00) {
  const train = ctx.train || eng.train;
  const list = (train?.vehicles && shots.FILM_SHOTS) || shots.SHOTS;
  if (!list?.length || typeof shots.shotCamera !== 'function') return;
  const camAt = (i, t) => {
    const c = { ...played(t, shots.shotCameraAt ? shots.shotCameraAt(i, t, train) : shots.shotCamera(t, train)) };
    c.shot ??= i;
    return c;
  };
  //
  const from = par(eng, 'seenfrom', 16),
    to = par(eng, 'seento', 25.5),
    step = Math.max(0.1, par(eng, 'seenstep', 0.35));
  const nearK = Math.max(0, par(eng, 'seennear', NEAR)),
    turnK = Math.max(0.005, par(eng, 'seenturn', TURN));
  const widen = 1.03 + turnK;
  const reach = (c) => clamp(nearK * dist(c.position, c.target), NEAR_MIN, NEAR_MAX);
  const pose = (c) => ({
    p: [c.position[0], c.position[1], c.position[2]],
    f: dirOf(c),
    k: tanOf(c.fovY),
    r: reach(c),
  });
  //
  const all = list
    .map((S, i) => {
      if (!(S.t1 > S.t0)) return null;
      const m = clamp(Math.ceil((S.t1 - S.t0) * 30), 2, 600),
        pts = [],
        lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (let j = 0; j <= m; j++) {
        const q = pose(camAt(i, S.t0 + ((S.t1 - S.t0) * j) / m));
        pts.push(q);
        for (let a = 0; a < 3; a++) {
          lo[a] = Math.min(lo[a], q.p[a] - q.r);
          hi[a] = Math.max(hi[a], q.p[a] + q.r);
        }
      }
      return { i, S, pts, lo, hi, cell: -1 };
    })
    .filter(Boolean);
  //
  const near = (P, p, f, k) => {
    if (p[0] < P.lo[0] || p[1] < P.lo[1] || p[2] < P.lo[2] || p[0] > P.hi[0] || p[1] > P.hi[1] || p[2] > P.hi[2])
      return false;
    const Q = P.pts;
    for (let j = 0; j + 1 < Q.length; j++) {
      const A = Q[j],
        B = Q[j + 1],
        r = Math.max(A.r, B.r),
        w = turnK * A.k;
      const ex = B.p[0] - A.p[0],
        ey = B.p[1] - A.p[1],
        ez = B.p[2] - A.p[2],
        rx = p[0] - A.p[0],
        ry = p[1] - A.p[1],
        rz = p[2] - A.p[2];
      const el = ex * ex + ey * ey + ez * ez,
        lim = r + Math.sqrt(el);
      if (rx * rx + ry * ry + rz * rz > lim * lim) continue;
      const gx = B.f[0] - A.f[0],
        gy = B.f[1] - A.f[1],
        gz = B.f[2] - A.f[2],
        hx = f[0] - A.f[0],
        hy = f[1] - A.f[1],
        hz = f[2] - A.f[2];
      const ir = 1 / (r * r),
        iw = 1 / (w * w),
        ee = el * ir + (gx * gx + gy * gy + gz * gz) * iw;
      const u =
        ee > 1e-12 ? clamp(((ex * rx + ey * ry + ez * rz) * ir + (gx * hx + gy * hy + gz * hz) * iw) / ee, 0, 1) : 0;
      if (
        Math.hypot(rx - ex * u, ry - ey * u, rz - ez * u) > r ||
        Math.hypot(hx - gx * u, hy - gy * u, hz - gz * u) > w
      )
        continue;
      if (Math.abs(k / (A.k + (B.k - A.k) * u) - 1) <= LENS) return true;
    }
    return false;
  };
  const touches = (P, O) => O.pts.some((q) => near(P, q.p, q.f, q.k));
  //
  //
  let plan = all.filter((P) => P.S.t1 > from + 0.01 && P.S.t0 < to - 0.01);
  for (let again = true; again;) {
    again = false;
    plan = plan.filter((P) => {
      const hit = all.some((O) => !plan.includes(O) && touches(P, O));
      if (hit) again = true;
      return !hit;
    });
  }
  plan.forEach((P, j) => {
    P.cell = j;
    for (const O of plan.slice(0, j))
      if (O.cell !== P.cell && (touches(P, O) || touches(O, P))) {
        const c = P.cell;
        for (const Q of plan) if (Q.cell === c) Q.cell = O.cell;
      }
  });
  const ids = [...new Set(plan.map((P) => P.cell))],
    NC = ids.length;
  for (const P of plan) P.cell = ids.indexOf(P.cell);
  const views = [];
  for (const P of plan) {
    const { i, S, pts } = P,
      len = S.t1 - S.t0;
    //
    let go = 0,
      turn = 0;
    for (let j = 1; j < pts.length; j++) {
      go += dist(pts[j].p, pts[j - 1].p) / pts[j].r;
      turn += dist(pts[j].f, pts[j - 1].f) / pts[j].k;
    }
    const per = clamp(Math.round(Math.max(len / step, go / 0.6, turn / 0.08)), 3, 32);
    for (let k = 0; k <= per; k++)
      views.push({ shot: i, t: Math.min(S.t1 - 1e-3, S.t0 + (k * len) / per), cells: [P.cell], k });
  }
  if (!plan.length) return;
  const d = eng.device,
    W = eng.iw,
    H = eng.ih,
    L = layouts(eng),
    T = eng.T;
  const bias = par(eng, 'seenbias', 1.0005);
  for (const X of live) {
    //
    X.size = NC * 2 * X.words * 4;
    X.buf = keep(d.createBuffer({ size: X.size, usage: 128 | 4 }));
    const made = new Map();
    X.bg = views.map((v) => {
      const k0 = v.cells[0],
        k1 = v.cells[1] ?? k0,
        key = k0 * 1024 + k1;
      if (made.has(key)) return made.get(key);
      const u = new ArrayBuffer(32);
      new Uint32Array(u).set([k0 * 2 * X.words, k1 * 2 * X.words, X.words, 0]);
      new Float32Array(u).set([bias, 2 / W, 2 / H, 0], 4);
      const ub = keep(d.createBuffer({ size: 32, usage: 64 | 8 }));
      d.queue.writeBuffer(ub, 0, u);
      const rest = [
        { binding: 1, resource: { buffer: X.buf } },
        { binding: 2, resource: { buffer: ub } },
      ];
      const g = {
        frag: d.createBindGroup({ layout: L.frag, entries: [{ binding: 0, resource: T.depthV }, ...rest] }),
        comp: d.createBindGroup({ layout: L.comp, entries: rest }),
        buf: X.buf,
        sent: [(k0 * 2 + 1) * X.words, (k1 * 2 + 1) * X.words],
      };
      made.set(key, g);
      return g;
    });
  }
  //
  const trees = par(eng, 'seentrees', 0) > 0;
  const occ = eng
    .opaqueList()
    .filter(
      (x) => !MOVING.has(x.owner) && !x.castsDynamicShadow && x.depthWrite !== false && (trees || x.owner !== 'forest'),
    );
  const owners = new Set(occ.map((x) => x.owner));
  for (const X of live) {
    X.own = (X.p.own || []).filter((x) => x && eng.visible(x));
    for (const x of X.own) owners.add(x.owner);
  }
  live.sort((a, b) => a.own.length - b.own.length);
  const first = live[0].own.length ? [...occ, ...live[0].own] : occ;
  const saved = {
    skip: new Set(eng.skip),
    own: Object.hasOwn(eng, 'opaqueList') ? eng.opaqueList : null,
    hook: Object.hasOwn(eng, 'hook') ? eng.hook : null,
    full: Object.hasOwn(eng, 'fullPass') ? eng.fullPass : null,
  };
  const hook = eng.hook;
  for (const s of ['fog', 'bloom', 'dynshadow', 'xopaque', 'taa']) eng.skip.add(s);
  const late = eng.drawables.filter((x) => x.layer !== 'opaque' && !x.hidden);
  d.pushErrorScope('validation');
  let err = null;
  try {
    for (const x of late) x.hidden = true;
    eng.opaqueList = () => first;
    eng.fullPass = () => {};
    //
    eng.seenWiden = widen;
    //
    eng.hook = function (p, name, a, b) {
      if ((name !== 'update' && name !== 'prepare') || !(owners.has(p.name) || p.name === 'physics')) return undefined;
      return hook.call(this, p, name, a, b);
    };
    for (let k = 0; k < views.length; k++) {
      const { shot, t } = views[k],
        cam = camAt(shot, t);
      //
      const fov = fovOf(tanOf(cam.fovY) * widen);
      let position = cam.position,
        target = cam.target;
      const n = views[k].k;
      if (n % 2) {
        //
        const f = dirOf(cam),
          x = unit(cross(f, Math.abs(f[1]) > 0.99 ? [1, 0, 0] : [0, 1, 0])),
          y = cross(x, f);
        const m = n >> 1,
          a = m * 2.39996 + 0.6,
          r = 0.8 * reach(cam),
          z = [0, 0.6, 0, -0.6][m % 4],
          s = Math.sqrt(1 - z * z);
        const o = [0, 1, 2].map((j) => r * (s * (x[j] * Math.cos(a) + y[j] * Math.sin(a)) + z * f[j]));
        position = o.map((v, j) => cam.position[j] + v);
        target = o.map((v, j) => cam.target[j] + v);
      }
      eng.render(t, { ...cam, position, target, fovY: fov });
      const view = eng.fr.views[0],
        e = d.createCommandEncoder();
      live.forEach((X, j) => {
        if (j && X.own.length) {
          const p = e.beginRenderPass({
            colorAttachments: [T.copyV, T.velV].map((v) => ({ view: v, loadOp: 'load', storeOp: 'discard' })),
            depthStencilAttachment: { view: T.depthV, depthLoadOp: 'load', depthStoreOp: 'store' },
          });
          p.setBindGroup(0, eng.mainView.bg);
          eng.draw(p, X.own, view);
          p.end();
        }
        X.p.draw(e, view, X.bg[k]);
      });
      d.queue.submit([e.finish()]);
      if (k % 8 === 7) await d.queue.onSubmittedWorkDone();
    }
  } finally {
    eng.seenWiden = 0;
    for (const [k, v] of [
      ['opaqueList', saved.own],
      ['hook', saved.hook],
      ['fullPass', saved.full],
    ])
      if (v) eng[k] = v;
      else delete eng[k];
    for (const x of late) x.hidden = false;
    eng.skip.clear();
    for (const s of saved.skip) eng.skip.add(s);
    eng.reset = true;
    eng.lastT = undefined;
    eng.lastCam = undefined;
    eng.lastShot = undefined;
    eng.frameIdx = 0;
    eng.acc = 0;
    eng.hold = 0;
    eng.ovPrev = null;
    err = await d.popErrorScope();
  }
  if (err) throw new Error(err.message);
  let on = true;
  eng.params?.watch?.(
    'seenon',
    1,
    (v) => {
      on = +v > 0;
    },
    { min: 0, max: 1, step: 1 },
  );
  const asp = eng.w / eng.h,
    h0 = eng.h,
    hiders = [...new Set([...occ, ...live.flatMap((x) => x.own)].flatMap((x) => [x.owner, x.label]))];
  //
  const find = (p, f, k) => {
    for (const P of plan) if (P.cell >= 0 && near(P, p, f, k)) return P.cell;
    return -1;
  };
  //
  for (const O of all) {
    const m = clamp(Math.ceil((O.S.t1 - O.S.t0) * 47), 4, 900);
    for (let j = 0; j <= m; j++) {
      const q = pose(camAt(O.i, O.S.t0 + ((O.S.t1 - O.S.t0) * (j && j < m ? j - 0.37 : j)) / m)),
        c = find(q.p, q.f, q.k);
      if (c === O.cell) continue;
      for (const P of plan) if (P.cell === c || P.cell === O.cell) P.cell = -1;
    }
  }
  let memo = null,
    last = -1;
  const at = (fr) => {
    if (
      !on ||
      !fr?.cam?.target ||
      !fr.camPos ||
      eng.mode === 1 ||
      Math.abs(eng.w / eng.h - asp) > 0.01 * asp ||
      eng.h > 1.5 * h0
    )
      return -1;
    if (eng.skip.size) for (const s of hiders) if (eng.skip.has(s)) return -1;
    const p = fr.camPos,
      q = fr.cam.target,
      fv = fr.cam.fovY;
    if (!(
      memo &&
      memo[0] === p[0] &&
      memo[1] === p[1] &&
      memo[2] === p[2] &&
      memo[3] === q[0] &&
      memo[4] === q[1] &&
      memo[5] === q[2] &&
      memo[6] === fv
    )) {
      memo = [p[0], p[1], p[2], q[0], q[1], q[2], fv];
      last = find(p, dirOf({ position: p, target: q }), tanOf(fv));
    }
    return last;
  };
  const stats = (eng.seenStats = { cells: NC, samples: views.length, clients: [] });
  const pop = (v) => {
    v = v - ((v >>> 1) & 0x55555555);
    v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
    return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
  };
  for (const X of live) {
    const rb = keep(d.createBuffer({ size: X.size, usage: 1 | 8 })),
      e = d.createCommandEncoder();
    e.copyBufferToBuffer(X.buf, 0, rb, 0, X.size);
    d.queue.submit([e.finish()]);
    await rb.mapAsync(1);
    const B = new Uint32Array(rb.getMappedRange().slice(0)),
      bits = new Uint32Array(NC * X.words),
      share = [];
    for (let k = 0; k < NC; k++) {
      let s = 0,
        h = 0;
      for (let w = 0; w < X.words; w++) {
        const seen = B[k * 2 * X.words + w],
          sent = B[(k * 2 + 1) * X.words + w],
          x = (sent & ~seen) >>> 0;
        bits[k * X.words + w] = x;
        s += pop(sent);
        h += pop(x);
      }
      share.push([s, h]);
    }
    stats.clients.push({ name: X.c.name, share });
    X.c.done({ cells: NC, words: X.words, bits, at });
  }
  stats.ms = Math.round(performance.now() - t00);
}
