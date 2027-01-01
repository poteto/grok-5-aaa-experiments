import { adaptGrowth } from '../../scene/xtr-adapt.js';
import { adaptGroup } from '../gi/adapt.js';

import { K, CW, MAXC, MAXE, MAXI, NMAT, MW, UH, POSE, TUBE, BODY, SHADOW } from './shaders.js';
import { bakeMotion } from './sim.js';
import { MATERIALS, LOOK } from './look.js';
import * as fishMod from './fish.js';

const URL_BIN = new URL('../../assets/life-growth/growth.bin', import.meta.url);

async function fetchBin(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('life-growth: missing data');
  let buf = await r.arrayBuffer();
  const h = new Uint8Array(buf, 0, 2);
  if (h[0] === 0x1f && h[1] === 0x8b)
    buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return parse(buf);
}
function parse(buf) {
  const hn = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hn)));
  const base = 4 + Math.ceil(hn / 4) * 4,
    out = { head };
  for (const [k, [off, len, type]] of Object.entries(head.sections))
    out[k] = new globalThis[type](buf, base + off, len);
  const n = out.grp.length,
    S = new Float32Array(n * 20),
    N = new Float32Array(n * K * 4),
    NU = new Uint32Array(N.buffer);
  const P = out.par,
    s8 = (v) => (v > 127 ? v - 256 : v) / 127;
  for (let i = 0; i < n; i++) {
    const q = i * 12,
      g = head.groups[out.grp[i]],
      E = (2.5 * (P[q + 1] / 255) ** 2) / 127;
    S.set(
      [
        out.root[i * 3],
        out.root[i * 3 + 1],
        out.root[i * 3 + 2],
        (P[q] / 255) ** 2 * 0.3,
        g[0],
        (P[q + 2] / 255 - 0.5) * 2,
        g[4],
        g[3],
        P[q + 3] / 255,
        P[q + 4] / 255,
        g[2],
        P[q + 5] / 255,
        s8(P[q + 6]),
        s8(P[q + 7]),
        s8(P[q + 8]),
        P[q + 9] / 255,
        (P[q + 10] / 255) * 1.2,
        (P[q + 11] / 255) * 2,
        g[1],
        g[5],
      ],
      i * 20,
    );
    for (let k = 0; k < K; k++) {
      const o = (i * K + k) * 4,
        a = (i * K + k) * 3;
      if (k) {
        const f = (i * (K - 1) + k - 1) * 3;
        N[o] = out.off[f] * E;
        N[o + 1] = out.off[f + 1] * E;
        N[o + 2] = out.off[f + 2] * E;
      }
      NU[o + 3] = (out.att[a] | (out.att[a + 1] << 8) | (out.att[a + 2] << 16) | (255 << 24)) >>> 0;
    }
  }
  out.strands = S;
  out.nodes = NU;
  return out;
}

const safeFetch = () =>
  fetchBin(URL_BIN).catch((e) => {
    console.warn('life-growth skipped:', e.message || e);
    return null;
  });
export function preload(ctx) {
  return ctx.options?.lifeGrowth === false ? null : safeFetch();
}

function tubeT(sides, step, caps) {
  const V = [],
    I = [],
    rings = [];
  for (let a = 0; a < K - 1 - 1e-6; a += step) rings.push([a, 0]);
  rings.push([K - 1, 0]);
  for (let c = 1; c <= caps; c++) rings.push([K - 1, (c / (caps + 1)) * 1.5708]);
  for (const [a, c] of rings)
    for (let s = 0; s < sides; s++) {
      const th = (s / sides) * Math.PI * 2;
      V.push(a, Math.cos(th), Math.sin(th), c, 0, 0, 0, 0);
    }
  for (let r = 0; r < rings.length - 1; r++)
    for (let s = 0; s < sides; s++) {
      const a = r * sides + s,
        b = r * sides + ((s + 1) % sides);
      I.push(a, b, a + sides, b, b + sides, a + sides);
    }
  const tip = V.length / 8;
  V.push(K - 1, 1, 0, 1.5708, 0, 0, 0, 0);
  const last = (rings.length - 1) * sides;
  for (let s = 0; s < sides; s++) I.push(last + s, last + ((s + 1) % sides), tip);
  return { V: new Float32Array(V), I: new Uint16Array(I) };
}

function pileT(cnt, segs) {
  const V = [],
    I = [];
  for (let i = 0; i < cnt; i++) {
    const b = V.length / 8;
    for (let k = 0; k <= segs; k++) {
      const u = k / segs;
      V.push(u, -1, 0, 0, 4, i, cnt, 0, u, 1, 0, 0, 4, i, cnt, 0);
      if (k) {
        const j = b + k * 2;
        I.push(j - 2, j - 1, j, j - 1, j + 1, j);
      }
    }
  }
  return { V: new Float32Array(V), I: new Uint16Array(I) };
}
function sprayT(cnt, stalks, sides) {
  const V = [],
    I = [];
  for (let i = 0; i < cnt; i++) {
    let b = V.length / 8;
    if (stalks) {
      V.push(0, -1, 0, 0, 2, i, cnt, 0, 0, 1, 0, 0, 2, i, cnt, 0, 1, -1, 0, 0, 2, i, cnt, 0, 1, 1, 0, 0, 2, i, cnt, 0);
      I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      b += 4;
    }
    V.push(1, 0, 0, 0, 3, i, cnt, 0);
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * 6.2832 + i,
        rr = sides > 5 && s % 2 ? 0.78 : 1;
      V.push(1, Math.cos(a) * rr, Math.sin(a) * rr, 0, 3, i, cnt, 0);
      I.push(b, b + 1 + s, b + 1 + ((s + 1) % sides));
    }
  }
  return { V: new Float32Array(V), I: new Uint16Array(I) };
}

function featherT(n) {
  const V = [],
    I = [];
  for (let k = 0; k < K; k++) {
    V.push(k, -1, 1, 0, 1, 0, 0, 0, k, 1, 1, 0, 1, 0, 0, 0);
    if (k) {
      const j = k * 2;
      I.push(j - 2, j - 1, j, j - 1, j + 1, j);
    }
  }
  for (let i = 0; i < n; i++)
    for (const sg of [-1, 1]) {
      const b = V.length / 8,
        a = ((i + (sg > 0 ? 0.5 : 0) + 1) / (n + 1)) * (K - 1);
      V.push(a, -1, 0, sg, 5, i, n, 0, a, 1, 0, sg, 5, i, n, 0, a, -1, 1, sg, 5, i, n, 0, a, 1, 1, sg, 5, i, n, 0);
      I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  return { V: new Float32Array(V), I: new Uint16Array(I) };
}

const CLASSES = [
  () => [tubeT(7, 0.5, 2), tubeT(5, 1, 1), tubeT(4, 7 / 4, 0)],
  () => [tubeT(12, 0.5, 2), tubeT(8, 1, 1), tubeT(6, 7 / 4, 0)],
  () => [sprayT(24, true, 6), sprayT(14, true, 4), sprayT(8, false, 4)],
  () => [pileT(18, 2), pileT(12, 1), pileT(6, 1)],
  () => [featherT(26), featherT(16), featherT(9)],
];

export const gbuf = (dev, data, usage) => {
  const size = Math.max(16, Math.ceil(data.byteLength / 4) * 4);
  const b = dev.createBuffer({ size, usage, mappedAtCreation: true });
  new Uint8Array(b.getMappedRange()).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  b.unmap();
  return b;
};

export function prepare(ctx) {
  if (ctx.options?.lifeGrowth === false) return null;
  const { engine } = ctx,
    dev = engine.device;
  const hasFill = /fn\s+fillIrradiance\s*\(/.test(engine.sharedWGSL());
  const L = (vis, types) =>
    dev.createBindGroupLayout({
      entries: types.map((type, binding) => ({ binding, visibility: vis, buffer: { type } })),
    });
  const ro = 'read-only-storage';
  const poseL = L(4, ['uniform', ro, ro, ro, ro, 'storage', 'storage']);
  const tubeL = L(3, ['uniform', ro, ro, ro]);
  const bodyL = L(3, ['uniform', ro, ro]);
  const shL = L(1, [ro]);
  const lit = adaptGroup(engine.sharedWGSL(), { 'growth.pose': POSE(hasFill), 'growth.tube': TUBE }, 'growth', engine);
  const mod = dev.createShaderModule({ code: engine.sharedWGSL() + '\n' + lit['growth.pose'], label: 'growth.pose' });
  const vl = [
    {
      arrayStride: 32,
      attributes: [
        { shaderLocation: 0, offset: 0, format: 'float32x4' },
        { shaderLocation: 1, offset: 16, format: 'float32x4' },
      ],
    },
  ];
  return {
    poseL,
    tubeL,
    bodyL,
    shL,
    pose: dev.createComputePipeline({
      label: 'growth.pose',
      layout: dev.createPipelineLayout({ bindGroupLayouts: [engine.frameBGL, engine.lightBGL, poseL] }),
      compute: { module: mod, entryPoint: 'csPose' },
    }),
    tube: engine.createPipeline({
      label: 'growth.tube',
      wgsl: lit['growth.tube'],
      buffers: vl,
      bindGroupLayouts: [tubeL],
      cullMode: 'none',
    }),
    body: engine.createPipeline({
      label: 'growth.body',
      wgsl: BODY(hasFill),
      buffers: [],
      bindGroupLayouts: [bodyL],
      cullMode: 'none',
    }),
    shadow: engine.createShadowPipeline({ label: 'growth.shadow', wgsl: SHADOW, buffers: [], bindGroupLayouts: [shL] }),
    fish: fishMod.prepare(engine),
  };
}

function fallbackFlow(x, y, z, t, o) {
  const v = 0.45 * Math.cos(((t - (x * 0.82 + z * 0.56) * 0.11) / 6) * Math.PI * 2) + 0.08;
  o[0] = v * 0.82;
  o[1] = 0;
  o[2] = v * 0.56;
  return o;
}

export default async function create(ctx) {
  const shared = ctx.shared || {};
  shared.lifeGrowth = { sites: [], contacts: [] };
  if (ctx.options?.lifeGrowth === false) return null;
  const D = ctx.preloaded !== undefined ? ctx.preloaded : await safeFetch();
  if (!D) return null;
  const P = ctx.prepared || prepare(ctx);
  const { engine } = ctx,
    dev = engine.device;
  const T = ctx.layout?.DURATION || 36;
  const t0 = performance.now();
  const look = { ...LOOK, ...(typeof ctx.options?.lifeGrowth === 'object' ? ctx.options.lifeGrowth : {}) };
  let F = shared.physics?.flow;
  try {
    if (F?.load) await F.load();
  } catch {
    F = null;
  }
  const wk = [0, 0, 0];
  const flow = F?.surgeVel
    ? (x, y, z, t, o) => {
        F.surgeVel(x, y, z, t, o);
        const c = F.current || [0, 0, 0];
        if (F.wakeVel) F.wakeVel(x, y, z, t, wk);
        else wk[0] = wk[1] = wk[2] = 0;
        const wl = Math.hypot(wk[0], wk[1], wk[2]) * look.wake,
          ws = wl > 1e-5 ? (look.wake * 0.9 * Math.tanh(wl / 0.9)) / wl : 0;
        for (let e = 0; e < 3; e++) o[e] += c[e] * 0.6 + wk[e] * ws;
        return o;
      }
    : fallbackFlow;
  const CO = (UH + NMAT * MW) * 4;
  const EO = CO + MAXC * CW * 4,
    IO = EO + MAXE * 8,
    U = new Float32Array(IO + 4 + MAXI * 12);
  const setMats = (mats) =>
    mats.forEach((m, i) =>
      U.set(
        [
          ...m.base,
          m.wrap,
          ...m.mid,
          m.trans,
          ...m.tip,
          m.tipAt,
          m.bulb,
          m.fuzz,
          m.gloss,
          m.grain,
          ...m.tint,
          m.scatter,
          m.kind,
          m.from,
          m.spread,
          m.fade,
          m.head,
          m.root,
          m.fwd,
          m.stalk,
        ],
        UH * 4 + i * MW * 4,
      ),
    );
  setMats(MATERIALS);
  const ub = dev.createBuffer({ size: U.byteLength, usage: 0x48 });
  function build(D) {
    adaptGrowth(ctx, D);
    const H = D.head;
    const motion = bakeMotion(H.drivers, flow, T, F?.axis);
    const nS = D.strands.length / 20,
      cap = Math.max(1, nS);
    const sb = gbuf(dev, D.strands, 0x88),
      nb = gbuf(dev, D.nodes, 0x80),
      mb = gbuf(dev, motion.data, 0x88);
    const vis = new Uint32Array(cap),
      vb = dev.createBuffer({ size: cap * 4, usage: 0x88 });
    const pn = dev.createBuffer({ size: cap * K * 32, usage: 0x80 }),
      pl = dev.createBuffer({ size: cap * 64, usage: 0x80 });
    const bb = gbuf(dev, D.bverts, 0x80),
      bi = gbuf(dev, D.bidx, 0x10);
    const G = (layout, list) =>
      dev.createBindGroup({ layout, entries: list.map((buffer, binding) => ({ binding, resource: { buffer } })) });
    const fish = fishMod.create(engine, P.fish, D, T, gbuf, motion);
    shared.lifeGrowth = {
      sites: H.sites.map((s) => ({ pos: s.pos, radius: s.radius, height: s.height, kind: s.kind })),
      contacts: (H.contacts || []).map((c) => ({ t: c.t, pos: c.pos, radius: c.radius })),
    };
    return {
      f10: { buf: mb, strands: sb, motion, D },
      H,
      nS,
      M: motion.M,
      vb,
      vis,
      bi,
      nbi: D.bidx.length,
      fish,
      motion,
      gPose: G(P.poseL, [ub, sb, nb, mb, vb, pn, pl]),
      gTube: G(P.tubeL, [ub, sb, pn, pl]),
      gBody: G(P.bodyL, [ub, bb, mb]),
      gSh: G(P.shL, [bb]),
      all: [sb, nb, mb, vb, pn, pl, bb, bi],
    };
  }
  let B = build(D);
  const lods = [];
  CLASSES.forEach((mk, k) =>
    mk().forEach((t, l) =>
      lods.push({
        k,
        l,
        vb: gbuf(dev, t.V, 0x20),
        ib: gbuf(dev, t.I, 0x10),
        n: t.I.length,
        first: 0,
        count: 0,
        list: [],
      }),
    ),
  );
  let nVis = 0;
  const bodyVis = [];
  const knob = (name, key, about, min, max) => {
    const d = look[key];
    return {
      name,
      about,
      min,
      max,
      default: 1,
      set: (v) => {
        look[key] = d * v;
      },
    };
  };
  const api = {
    name: 'life-growth',
    stats: { strands: B.nS, ms: 0 },
    look: [
      knob('growthSway', 'sway', 'sway of anemones and soft corals', 0, 2),
      knob('growthGain', 'gain', 'brightness of anemones and soft corals', 0.5, 1.6),
      knob('growthSat', 'sat', 'colour of anemones and soft corals', 0, 1.6),
    ],
    preUpdate(st) {
      const cam = st.camera || engine.camera,
        p = cam.position,
        g = cam.target;
      let fx = g[0] - p[0],
        fy = g[1] - p[1],
        fz = g[2] - p[2];
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl;
      fy /= fl;
      fz /= fl;
      const ty = Math.tan(((cam.fovY || 50) * Math.PI) / 360),
        asp = (engine.width || 1920) / (engine.height || 1080),
        tx = ty * asp;
      let rx = -fz,
        rz = fx;
      const rl = Math.hypot(rx, rz) || 1;
      rx /= rl;
      rz /= rl;
      const ux = -rz * fy,
        uy = rz * fx - rx * fz,
        uz = rx * fy;
      const kx = Math.hypot(1, tx),
        ky = Math.hypot(1, ty),
        sc = ty / 0.4877;
      const seen = (c, R) => {
        const dx = c[0] - p[0],
          dy = c[1] - p[1],
          dz = c[2] - p[2],
          z = dx * fx + dy * fy + dz * fz;
        const d = Math.hypot(dx, dy, dz) * sc;
        if (
          d - R > look.far ||
          Math.abs(dx * rx + dz * rz) - tx * z > R * kx ||
          Math.abs(dx * ux + dy * uy + dz * uz) - ty * z > R * ky
        )
          return -1;
        return d;
      };
      for (const l of lods) l.list.length = 0;
      bodyVis.length = 0;
      for (const c of B.H.chunks) {
        const d = seen(c.c, c.r);
        if (d < 0) continue;
        const e = Math.max(0, d - (c.r - 0.3) * 0.3) / (c.lod || 1);
        if (c.n) lods[(c.k || 0) * 3 + (e < look.lod0 ? 0 : e < look.lod1 ? 1 : 2)].list.push(c);
        if (c.bn) bodyVis.push(c);
      }
      nVis = 0;
      let tris = 0;
      for (const l of lods) {
        l.first = nVis;
        for (const c of l.list) for (let k = 0; k < c.n; k++) B.vis[nVis++] = c.s + k;
        l.count = nVis - l.first;
        tris += (l.count * l.n) / 3;
      }
      if (nVis) dev.queue.writeBuffer(B.vb, 0, B.vis, 0, nVis);
      const nc = B.fish ? B.fish.update(st.time, seen, U, CO, MAXC, look, EO, MAXE) : 0;
      U.set([
        st.time,
        T,
        B.M,
        nVis,
        nc,
        look.sway,
        look.gain,
        look.minPx,
        look.debug,
        look.sat,
        look.wander,
        look.fade,
        look.caustic,
        look.trans,
        look.fill,
        look.amb,
        look.sun,
        look.aoFloor,
        look.scatter,
        look.knee,
        look.lift,
        look.fade0,
        look.fadeL,
        look.fadeMin,
        look.lag,
        look.shade,
        0,
        look.stretch,
      ]);
      U[26] = B.fish ? B.fish.ne : 0;
      let ni = 0;
      for (const e of B.H.events || []) {
        const age = (((st.time - e.t) % T) + T) % T;
        if (age > 3.6 || ni >= MAXI) continue;
        U.set([...e.pos, e.r, ...e.c, age, ...e.up, 0], IO + 4 + ni * 12);
        ni++;
      }
      U[IO] = ni;
      dev.queue.writeBuffer(ub, 0, U);
      api.stats.vis = nVis;
      api.stats.tris = tris;
    },
    afterShadow(enc) {
      if (!nVis) return;
      const c = enc.beginComputePass();
      c.setPipeline(P.pose);
      c.setBindGroup(0, engine.frameBG);
      c.setBindGroup(1, engine.lightBG);
      c.setBindGroup(2, B.gPose);
      c.dispatchWorkgroups(Math.ceil(nVis / 64));
      c.end();
    },
    drawOpaque(pass) {
      if (bodyVis.length) {
        pass.setPipeline(P.body);
        pass.setBindGroup(2, B.gBody);
        pass.setIndexBuffer(B.bi, 'uint32');
        for (const c of bodyVis) pass.drawIndexed(c.bn, 1, c.bs);
      }
      if (B.fish) B.fish.draw(pass);
      if (!nVis) return;
      pass.setPipeline(P.tube);
      pass.setBindGroup(2, B.gTube);
      for (const l of lods)
        if (l.count) {
          pass.setVertexBuffer(0, l.vb);
          pass.setIndexBuffer(l.ib, 'uint16');
          pass.drawIndexed(l.n, l.count, 0, 0, l.first);
        }
    },
    drawStaticShadow(pass) {
      if (!B.nbi) return;
      pass.setPipeline(P.shadow);
      pass.setBindGroup(1, B.gSh);
      pass.setIndexBuffer(B.bi, 'uint32');
      pass.drawIndexed(B.nbi);
    },
    dispose() {
      for (const b of B.all) b.destroy();
      B.fish?.dispose();
    },
  };
  api.f10 = B.f10;
  api.stats.ms = performance.now() - t0;
  return api;
}
