import { loadAsset } from '../engine/util.js';
import { parsePack } from './codec.js';
import { gridOf } from './data.js';
import { basaltWgsl, loadBasaltTex, LOOK } from './basalt-look.js';
import { splitClasts } from '../cues/terrain/clasts.js';
import { loadRock, rockPrepare, rockAttach, rockDispose, rockLoaded } from '../lod/rock/index.js';
import { worldJob } from '../fast/world/pool.js';
import { fitMorph } from '../perf/geom.js';

const basaltUrl = () => new URL('./assets/basalt.bin', import.meta.url).href;
export const loadBasalt = () => {
  const pkP = worldJob('basaltPack', [basaltUrl()], {
    prio: 1,
    local: async () => ({ pk: parsePack(await loadAsset(basaltUrl())), kit: null }),
  }).then(({ pk, kit }) => {
    if (kit) pk._kit = kit;
    return pk;
  });
  const texP = loadBasaltTex();
  loadRock();
  return Promise.all([pkP, texP]);
};

function undelta(u) {
  const n = u.length >> 1,
    o = new Int32Array(n);
  let v = 0;
  for (let i = 0; i < n; i++) {
    v += ((u[i] | (u[n + i] << 8)) << 16) >> 16;
    o[i] = v;
  }
  return o;
}

function crease(P, I, A, lim, sink) {
  const nv = P.length / 3,
    nt = I.length / 3,
    FN = new Float32Array(nt * 3),
    FA = new Float32Array(nt),
    start = new Int32Array(nv + 1),
    adj = new Int32Array(nt * 3);
  for (let t = 0; t < nt; t++) {
    const a = I[t * 3] * 3,
      b = I[t * 3 + 1] * 3,
      c = I[t * 3 + 2] * 3;
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2],
      vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy,
      y = uz * vx - ux * vz,
      z = ux * vy - uy * vx,
      l = Math.sqrt(x * x + y * y + z * z) || 1e-12;
    FN[t * 3] = x / l;
    FN[t * 3 + 1] = y / l;
    FN[t * 3 + 2] = z / l;
    FA[t] = Math.sqrt(l);
  }
  for (let k = 0; k < I.length; k++) start[I[k] + 1]++;
  for (let v = 0; v < nv; v++) start[v + 1] += start[v];
  const fill = start.slice(0, nv);
  for (let k = 0; k < I.length; k++) adj[fill[I[k]]++] = k;
  const cap = nt * 3,
    oP = new Float32Array(cap * 3),
    oN = new Float32Array(cap * 3),
    oA = new Float32Array(cap * 4),
    oI = new Uint32Array(cap);
  let n = 0;
  const seed = new Int32Array(64);
  for (let v = 0; v < nv; v++) {
    const s0 = start[v],
      s1 = start[v + 1];
    if (s0 === s1) continue;
    let best = s0;
    for (let k = s0 + 1; k < s1; k++) if (FA[(adj[k] / 3) | 0] > FA[(adj[best] / 3) | 0]) best = k;
    const tmp = adj[s0];
    adj[s0] = adj[best];
    adj[best] = tmp;
    const g0 = n;
    for (let k = s0; k < s1; k++) {
      const c = adj[k],
        t = ((c / 3) | 0) * 3,
        w = FA[t / 3];
      let g = -1,
        bd = lim;
      const fn0 = FN[t],
        fn1 = FN[t + 1],
        fn2 = FN[t + 2];
      for (let q = g0; q < n; q++) {
        const e = seed[q - g0],
          d = FN[e] * fn0 + FN[e + 1] * fn1 + FN[e + 2] * fn2;
        if (d > bd) {
          bd = d;
          g = q;
        }
      }
      if (g < 0) {
        if (n - g0 >= 64) g = g0;
        else {
          g = n++;
          seed[g - g0] = t;
          oP[g * 3] = P[v * 3];
          oP[g * 3 + 1] = P[v * 3 + 1];
          oP[g * 3 + 2] = P[v * 3 + 2];
          oA[g * 4] = A[v * 4];
          oA[g * 4 + 1] = A[v * 4 + 1];
          oA[g * 4 + 2] = A[v * 4 + 2];
          oA[g * 4 + 3] = A[v * 4 + 3];
        }
      }
      oN[g * 3] += fn0 * w;
      oN[g * 3 + 1] += fn1 * w;
      oN[g * 3 + 2] += fn2 * w;
      oI[c] = g;
    }
  }
  for (let g = 0; g < n * 3; g += 3) {
    const l = Math.sqrt(oN[g] * oN[g] + oN[g + 1] * oN[g + 1] + oN[g + 2] * oN[g + 2]) || 1;
    oN[g] /= l;
    oN[g + 1] /= l;
    oN[g + 2] /= l;
  }
  return { positions: oP.slice(0, n * 3), normals: oN.slice(0, n * 3), attrs: oA.slice(0, n * 4), indices: oI };
}

function unpackSet(pk, nm, levels, lim, fix) {
  const M = pk.meta[nm];
  if (!M || !M.list || !M.list.length) return [];
  const F = pk.fields,
    Q = [0, 1, 2].map((c) => undelta(F[nm + 'p' + c])),
    A = F[nm + 'a'],
    B = F[nm + 'i'],
    X = F[nm + 'x'];
  let xi = 0;
  return M.list.map((g) =>
    g.map(([v0, nv, i0, ni]) => {
      const P = new Float32Array(nv * 3),
        At = new Float32Array(nv * 4),
        I = new Uint32Array(ni);
      for (let v = 0; v < nv; v++) {
        for (let c = 0; c < 3; c++) P[v * 3 + c] = Q[c][v0 + v] * M.step;
        for (let c = 0; c < M.na; c++) At[v * 4 + c] = A[c * M.nv + v0 + v] / levels[c];
        if (fix) fix(P, v * 3);
      }
      let top = 0;
      for (let k = 0; k < ni; k++) {
        let r = B[i0 + k];
        if (r === 255) r = X[xi++];
        I[k] = r ? top - r : top++;
      }
      return crease(P, I, At, lim);
    }),
  );
}

export function unpackKitWithMorph(pk) {
  const kit = unpackSet(pk, 'k', [15, 7], Math.cos((38 * Math.PI) / 180));
  for (const L of kit) {
    for (let i = 0; i + 1 < L.length; i++) {
      const fm = fitMorph(L[i], L[i + 1]);
      L[i].morphP = fm.morphP;
      L[i].morphN = fm.morphN;
    }
  }
  return kit;
}

export function prepareBasalt(W, [pk, tex]) {
  const D = W._,
    G = pk.meta.grid,
    F = pk.fields,
    mk = (a) => gridOf(a, G.n, G.c[0], G.c[1], G.size);
  const H = mk(F.h),
    REG = mk(F.reg),
    FREE = mk(F.free),
    inside = (x, z) => Math.abs(x - G.c[0]) < G.size / 2 - 1 && Math.abs(z - G.c[1]) < G.size / 2 - 1;
  const owns = (x, z) => (inside(x, z) ? REG.at(x, z) : 0);
  const N = D.gN,
    occ = D.toGrid(D.occF, 1024).slice();
  for (let j = 0; j < 1024; j++) {
    const z = N.cz - N.size / 2 + (j + 0.5) * N.cell;
    if (Math.abs(z - G.c[1]) > 80) continue;
    for (let i = 0; i < 1024; i++) {
      const x = N.cx - N.size / 2 + (i + 0.5) * N.cell;
      if (!inside(x, z)) continue;
      const k = j * 1024 + i,
        w = FREE.at(x, z);
      const t = Math.max(0, H.at(x, z) - N.data[k]);
      D.top.data[k] += (t - D.top.data[k]) * w;
      occ[k] += (Math.max(t, owns(x, z) > 0.3 ? 0 : occ[k]) - occ[k]) * w;
    }
  }
  D.occF = occ;
  const B = D.gB,
    TR = mk(F.trim),
    n = B.n,
    L = D.gL.data,
    dist = new Float32Array(n * n);
  const X = (i) => B.cx - B.size / 2 + (i + 0.5) * B.cell,
    Z = (j) => B.cz - B.size / 2 + (j + 0.5) * B.cell;
  for (let k = 0; k < n * n; k++) {
    L[k] *= TR.at(X(k % n), Z((k / n) | 0));
    if (L[k] < 0.02) L[k] = 0;
    dist[k] = L[k] > 0 ? 0 : 1e9;
  }
  for (let k = n + 1; k < n * n - 1; k++) dist[k] = Math.min(dist[k], dist[k - 1] + 1, dist[k - n] + 1);
  for (let k = n * n - n - 2; k > 0; k--) dist[k] = Math.min(dist[k], dist[k + 1] + 1, dist[k + n] + 1);
  for (let k = 0; k < n * n; k++) {
    if (L[k] > 0) continue;
    const x = X(k % n),
      z = Z((k / n) | 0),
      w = Math.max(FREE.at(x, z), 1 - TR.at(x, z)) * Math.min(1, Math.max(0, (dist[k] * B.cell - 0.4) / 0.8));
    B.data[k] += (H.at(x, z) - B.data[k]) * w;
    D.gD.data[k] *= 1 - w;
  }
  W.colliders = W.colliders.filter((c) => owns(c.center[0], c.center[2]) < 0.15);
  W.basaltOwns = owns;
  W.basaltLib = tex;
  return { pk, tex, owns, H };
}

export async function buildBasalt(E, S) {
  const { W, g, device } = E,
    D = W._,
    { pk, owns, H } = S,
    O = pk.meta.origin,
    t0 = performance.now();
  const sink = (P, o) => {
    const x = P[o] + O[0],
      y = P[o + 1] + O[1],
      z = P[o + 2] + O[2];
    if (Math.abs(x - D.gD.cx) < D.gD.size / 2 && Math.abs(z - D.gD.cz) < D.gD.size / 2 && y > D.gB.at(x, z) - 1.5)
      P[o + 1] -= D.gS.at(x, z);
  };
  const body = unpackSet(pk, 's', [31, 15, 15, 7], Math.cos((LOOK.crease * Math.PI) / 180), sink);
  const kit = pk._kit || unpackSet(pk, 'k', [15, 7], Math.cos((38 * Math.PI) / 180));
  const chain = (L, dist, morph) => {
    if (!morph)
      for (const l of L) {
        l.morphP = l.positions;
        l.morphN = l.normals;
      }
    return { ...L[0], lods: L.slice(1), lodDist: dist.slice(0, L.length - 1) };
  };
  const at = (px) => 1158 / px;
  const meshes = [
    ...body.map((L) => chain(L, [420, 1100], false)),
    ...kit.map((L, i) => chain(L, pk.meta.fam[i] === 3 ? [at(10)] : [at(60), at(22), at(8)], true)),
  ];
  const n = pk.meta.count,
    nb = body.length,
    tot = n + nb,
    M = new Float32Array(tot * 16),
    I = new Uint32Array(tot),
    IA = new Float32Array(tot * 4);
  for (let i = 0; i < nb; i++) {
    M.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, O[0], O[1], O[2], 1], i * 16);
    I[i] = i;
    IA.set([0, 0, 0, -1], i * 4);
  }
  const Q = [0, 1, 2].map((c) => undelta(pk.fields['ip' + c])),
    U = pk.fields.iu,
    u = (c, i) => U[c * n + i];
  for (let i = 0; i < n; i++) {
    const x = (u(1, i) - 128) / 127,
      y = (u(2, i) - 128) / 127,
      z = (u(3, i) - 128) / 127,
      w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
    const [a, b, c] = [4, 5, 6].map((k) => Math.exp(u(k, i) / 40 - 4)),
      o = (nb + i) * 16;
    M[o] = (1 - 2 * (y * y + z * z)) * a;
    M[o + 1] = 2 * (x * y + z * w) * a;
    M[o + 2] = 2 * (x * z - y * w) * a;
    M[o + 4] = 2 * (x * y - z * w) * b;
    M[o + 5] = (1 - 2 * (x * x + z * z)) * b;
    M[o + 6] = 2 * (y * z + x * w) * b;
    M[o + 8] = 2 * (x * z + y * w) * c;
    M[o + 9] = 2 * (y * z - x * w) * c;
    M[o + 10] = (1 - 2 * (x * x + y * y)) * c;
    M[o + 12] = Q[0][i] / 100 + O[0];
    M[o + 13] = Q[1][i] / 100 + O[1];
    M[o + 14] = Q[2][i] / 100 + O[2];
    M[o + 15] = 1;
    I[nb + i] = nb + u(0, i);
    const gx = M[o + 12],
      gz = M[o + 14],
      e = 2.5,
      nx = H.at(gx - e, gz) - H.at(gx + e, gz),
      nz = H.at(gx, gz - e) - H.at(gx, gz + e),
      nl = Math.hypot(nx, 2 * e, nz);
    const pk8 = (v) => 2 * Math.round(((v / nl) * 0.5 + 0.5) * 63);
    IA.set([u(7, i) / 15 + pk8(nx), u(8, i) / 15 + pk8(nz), u(9, i) / 31, u(10, i) / 5], (nb + i) * 4);
  }
  const look = await basaltWgsl(E, S);
  const SC = splitClasts(M, I, IA, nb, pk.meta.fam);
  const LR = await rockPrepare({ E, S, kit, fam: pk.meta.fam, SC, nb, O, meshes, look });
  const batch = await E.perf.addMeshes({
    name: 'basalt',
    id: 5,
    meshes,
    instances: SC.M,
    meshIndex: SC.I,
    instanceAttrs: SC.A,
    attrMask: [0, 0, 0, 0],
    castShadow: true,
    aside: LR.aside,
    rigid: LR.on,
    cull: 'back',
    minPixels: 1.5,
    order: -2,
    occlusion: false,
    wgsl: look.code,
    bind: look.bind,
  });
  const SN = 4096,
    R = 62,
    DEP = 400,
    view = E.casterView({
      center: [O[0] - 12, O[1] - 8, O[2] + 2],
      dir: E.lightConfig.sun.map((v) => -v),
      radius: R,
      depth: DEP,
    });
  device.queue.writeBuffer(look.ubo, 0, view.viewProj);
  const draws = [],
    tab = [];
  const used = [...new Set(I)].sort((a, b) => a - b),
    byMesh = new Map(used.map((m) => [m, []]));
  for (let i = 0; i < SC.n; i++)
    if (i < nb || Math.hypot(SC.M[i * 16], SC.M[i * 16 + 1], SC.M[i * 16 + 2]) > LOOK.cast) byMesh.get(SC.I[i]).push(i);
  used.forEach((m, pi) => {
    const L = batch.parts[pi].L,
      l = L[m < nb ? 0 : Math.min(1, L.length - 1)],
      list = byMesh.get(m);
    if (!list.length) return;
    draws.push([l.indices.length, list.length, l.first, tab.length]);
    for (const i of list) tab.push(i);
  });
  const LRS = await rockAttach(LR, { batch, nb, O, sink, draws, tab });
  const T = g.sbo(Math.max(4, tab.length * 4), Uint32Array.from(tab.length ? tab : [0]));
  const sp = await g.render(
    'world/basalt-shadow',
    `@in uniform b_sv: mat4x4f; @in ro geo: array<vec4u>; @in ro ins: array<vec4f>; @in ro tab: array<u32>;
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> @builtin(position) vec4f { let q = vec4f(bitcast<vec3f>(geo[vi].xyz), 1); let o = tab[ii] * 5u; return b_sv * vec4f(dot(ins[o], q), dot(ins[o + 1u], q), dot(ins[o + 2u], q), 1); }`,
    { targets: null },
  );
  const bg = sp.bind({ b_sv: look.ubo, geo: batch.B.geo, ins: batch.B.ins, tab: T });
  g.run((e) => {
    const rp = e.beginRenderPass({
      colorAttachments: [],
      depthStencilAttachment: {
        view: look.shadow.view,
        depthLoadOp: 'clear',
        depthClearValue: 0,
        depthStoreOp: 'store',
      },
    });
    rp.setPipeline(sp.pipe);
    rp.setBindGroup(0, bg);
    rp.setIndexBuffer(batch.B.idx, 'uint32');
    for (const d of draws) rp.drawIndexed(d[0], d[1], d[2], 0, d[3]);
    if (LRS) {
      rp.setBindGroup(0, sp.bind({ b_sv: look.ubo, geo: LRS.geo, ins: batch.B.ins, tab: T }));
      rp.setIndexBuffer(LRS.idx, 'uint32');
      rp.drawIndexed(LRS.count, 1, LRS.first, 0, LRS.inst);
    }
    rp.end();
  });
  T.destroy();
  const clink = kit
    .filter((_, i) => pk.meta.fam[i] === 2)
    .map((L) => ({ lods: [L[1], L[2]].map(({ positions, normals, indices }) => ({ positions, normals, indices })) }));
  const stones = (old) =>
    Array.isArray(old) && clink.length ? old.map((o, i) => ({ ...clink[i % clink.length], name: o?.name })) : old;
  const loaded = () => {
    rockLoaded();
    W.basaltLib = null;
    D.basalt = D.basaltP = null;
  };
  return {
    batch,
    stones,
    loaded,
    stats: { instances: n, ms: Math.round(performance.now() - t0) },
    dispose() {
      rockDispose();
      look.dispose();
    },
  };
}
