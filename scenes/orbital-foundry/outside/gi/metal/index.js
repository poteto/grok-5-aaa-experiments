import { GI_STRENGTH } from './strength.js';
import { OWN_ENV, OWN_CREW } from './cache.js';
import { HEAD, FINE, FW, FH, traceCode } from './code.js';
import { LOOK, SHOTS } from './look.js';
import { GI_ENV_WGSL } from '../hook.js';
const G = globalThis,
  cfg = G.__cfg || {};
const STRENGTH = +(cfg.giStrength ?? GI_STRENGTH);
const ST = (G.__giMetal ||= { on: STRENGTH > 0, mode: {} });
const MAXC = 384 * 216;
const DEV = new WeakMap();
const sbuf = (device, a) => {
  const b = device.createBuffer({ size: Math.max(64, a.byteLength), usage: 136 });
  device.queue.writeBuffer(b, 0, a);
  return b;
};
const dev = (device) => {
  let D = DEV.get(device);
  if (!D) DEV.set(device, (D = { out: device.createBuffer({ size: (HEAD + MAXC * 2) * 16, usage: 136 }) }));
  return D;
};
async function load(id) {
  const r = await fetch(new URL(`./data/${id}.bin`, import.meta.url));
  if (!r.ok) throw new Error('no ' + id);
  let b = await r.arrayBuffer();
  const u = new Uint8Array(b);
  if (u[0] === 0x1f && u[1] === 0x8b)
    b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return b;
}
const DEC = Float32Array.from({ length: 256 }, (_, i) => (i / 252) ** 2);
let OPEN = null;
async function fine(device, out) {
  const n = FW * FH,
    o = new Uint8Array(n * 8).fill(255),
    s = new Uint8Array(await load('fine'));
  for (let i = 0; i < n; i++) {
    const j = i * 8;
    o[j] = Math.min(255, s[i] * 1.03);
    o[j + 1] = s[5 * n + i];
    for (let k = 0; k < 4; k++) o[j + 4 + k] = Math.min(255, s[(k + 1) * n + i] * 1.03);
  }
  device.queue.writeBuffer(out, FINE * 16, o);
}
function unpack(device, buf, op, W, wt, h) {
  const H = new Float32Array(buf, 0, 64),
    b = new Uint8Array(buf, 256),
    O = new Uint8Array(op);
  const ns = H[16] * H[17],
    nv = H[24] * H[25] * H[26],
    B0 = ns * 5,
    V0 = 20 + ns * 3;
  const o = new Float32Array((V0 + nv * 6) * 4);
  o.set(H.subarray(0, 56));
  for (let i = 32; i < 56; i++) o[i] *= W * wt[0];
  for (let c = 0; c < 3; c++) {
    o[56 + c] = H[56 + c] * W * wt[0];
    o[76 + c] = H[59 + c] * W * wt[1];
  }
  o[59] = V0;
  for (let k = 0; k < 16; k++) o[60 + k] = h.at(12 + k * 0.4);
  let q = 80;
  for (let i = 0; i < ns; i++, q += 12) {
    for (let c = 0; c < 3; c++) o[q + c] = DEC[b[c * ns + i]] * W * wt[1];
    o[q + 3] = DEC[b[3 * ns + i]];
    for (let s = 0; s < 5; s++) o[q + 4 + s] = O[s * ns + i] / 252;
  }
  const vol = { H: H.slice(0, 28), v: new Float32Array(nv * 7) };
  for (let i = 0; i < nv; i++) {
    const r = i * 7;
    for (let s = 0; s < 6; s++, q += 4) {
      const bo = DEC[b[B0 + s * nv + i]],
        sk = DEC[b[B0 + (6 + s) * nv + i]];
      o[q] = bo;
      o[q + 1] = sk;
      o[q + 2] = O[B0 + s * nv + i] / 252;
      for (let c = 0; c < 3; c++) {
        const v = bo * o[76 + c] + sk * o[56 + c];
        if (s !== 3) vol.v[r + c] += v * (s === 2 ? 0.6 : 0.1);
        if (s !== 2) vol.v[r + 3 + c] += v * (s === 3 ? 0.6 : 0.1);
      }
    }
    vol.v[r + 6] = b[B0 + 12 * nv + i] / 255;
  }
  return { data: sbuf(device, o), vol };
}
function around({ H: o, v }, p) {
  const j = [0, 1, 2].map((k) =>
    Math.max(
      0,
      Math.min(
        o[24 + k] - 1,
        Math.round((o[k * 4] * p[0] + o[k * 4 + 1] * p[1] + o[k * 4 + 2] * p[2] - o[20 + k]) / o[18]),
      ),
    ),
  );
  const q = ((j[2] * o[25] + j[1]) * o[24] + j[0]) * 7;
  return { up: v.subarray(q, q + 3), dn: v.subarray(q + 3, q + 6), sun: v[q + 6] };
}
function selfVis(c, caps, L) {
  let v = 0;
  for (let f = 0.2; f < 0.9; f += 0.3) {
    const p = [0, 1, 2].map((k) => c[0][k] + (c[1][k] - c[0][k]) * f);
    let vis = 1;
    for (const o of caps) {
      if (o === c) continue;
      const bx = o[1][0] - o[0][0],
        by = o[1][1] - o[0][1],
        bz = o[1][2] - o[0][2],
        ox = p[0] - o[0][0],
        oy = p[1] - o[0][1],
        oz = p[2] - o[0][2];
      const bb = Math.max(bx * bx + by * by + bz * bz, 1e-6),
        bd = bx * L[0] + by * L[1] + bz * L[2],
        bo = bx * ox + by * oy + bz * oz,
        dd = L[0] * ox + L[1] * oy + L[2] * oz;
      const t0 = Math.max((bd * bo - dd * bb) / Math.max(bb - bd * bd, 1e-6), 0),
        s = Math.max(0, Math.min(1, (bo + t0 * bd) / bb));
      const cx = bx * s - ox,
        cy = by * s - oy,
        cz = bz * s - oz,
        t = cx * L[0] + cy * L[1] + cz * L[2];
      if (t > 0.05)
        vis = Math.min(
          vis,
          Math.max(0, Math.min(1, (Math.hypot(cx - L[0] * t, cy - L[1] * t, cz - L[2] * t) / o[2] - 0.6) / 0.6)),
        );
    }
    v += vis / 3;
  }
  return v;
}
async function pipes(device, c) {
  const omit = ['motion', 'emission', 'lobes'];
  const layout = device.createBindGroupLayout({
    entries: [0, 1, 2, 3, 4].map((binding) => ({
      binding,
      visibility: 4,
      buffer: { type: binding ? 'read-only-storage' : 'storage' },
    })),
  });
  const module = device.createShaderModule({
    code: c.wgsl(0, { omit }) + traceCode({ own: OWN_ENV, env: GI_ENV_WGSL, crew: OWN_CREW }),
    label: 'giMetal',
  });
  const pipe = await device.createComputePipelineAsync({
    label: 'giMetalTrace',
    layout: device.createPipelineLayout({ bindGroupLayouts: [c.layout(omit), layout] }),
    compute: { module, entryPoint: 'giMetalTrace' },
  });
  return { pipe, layout, omit };
}
function lookFor(id) {
  const s = Math.max(0, Math.min(1, (STRENGTH - 1) / 0.5)),
    L = { ...LOOK, ...SHOTS[id] };
  const to = { ...LOOK.strong, ...SHOTS[id]?.strong };
  for (const k in to)
    L[k] = Array.isArray(L[k]) ? L[k].map((v, i) => v + (to[k][i] - v) * s) : L[k] + (to[k] - L[k]) * s;
  L.gain *= 1 + ((L.strongGain ?? 1) - 1) * s;
  return L;
}
export function create(device, c, rec) {
  const D = dev(device),
    out = D.out,
    api = { encode() {} };
  if (!ST.on) return api;
  const id = rec.id,
    i = c.film?.shots?.findIndex((s) => s.id === id) ?? -1;
  const S = rec.S?.light || {},
    irr = c.shots?.[i]?.irradiance || [1.25, 1.25, 1.25];
  const full = Math.max(0.2126 * irr[0] + 0.7152 * irr[1] + 0.0722 * irr[2], 0.1) / Math.PI,
    W = full * (S.sunLevel ?? 2.5) * (S.sunGain ?? 1);
  const L = lookFor(id);
  let R = null;
  api.ready = (async () => {
    const [P, buf, op, { partTable }, { occluders }] = await Promise.all([
      (D.P ||= pipes(device, c)),
      load(id),
      (OPEN ||= load('open')),
      import('../../skin/mirror/claim.js'),
      import('../../look/shadow/bodies.js'),
      (D.fine ||= fine(device, out)),
    ]);
    const CU = new Float32Array((16 + 72 * 5) * 4);
    R = {
      P,
      ...unpack(device, buf, op, W, L.groups, rec.hull),
      CU,
      crew: sbuf(device, CU),
      occ: occluders(rec, c.scene, i, c.film.shots[i]),
      own: sbuf(device, partTable(c, i, {})?.T || new Uint32Array(4)),
    };
    ST.mode[id] = 'gi';
  })().catch((e) => {
    console.warn('giMetal:', e);
    ST.mode[id] = String(e);
  });
  const Hd = new Float32Array(FINE * 4);
  Hd.set(
    [
      L.vis,
      L.bounce,
      L.mover,
      L.cover,
      L.gain,
      L.lift,
      full / W,
      L.ref,
      L.hemi,
      L.shade,
      L.occMax,
      L.maxCov,
      L.cone,
      L.crewShade,
      L.visMin,
      L.spread,
      L.contact,
      L.contactDir,
      L.gold,
      L.depth,
      L.cap,
    ],
    4,
  );
  const sunOn = (p, L) => {
    const r = rec.hull.r,
      a = L[1] * L[1] + L[2] * L[2],
      b = p[1] * L[1] + p[2] * L[2],
      cc = p[1] * p[1] + p[2] * p[2] - r * r;
    if (cc < 0) return b > 0 ? Math.max(0, Math.min(1, 1 + (Math.sqrt(cc + r * r) - r) / 1.2)) * 0.8 : 0;
    if (b >= 0 || a < 1e-6) return 1;
    const m = Math.sqrt(Math.max(0, p[1] * p[1] + p[2] * p[2] - (b * b) / a));
    return Math.max(0, Math.min(1, (m - r + 0.15) / 0.3));
  };
  api.encode = (enc, f, E) => {
    const ext = R && G.__gi?.data?.(device);
    if (!ext) {
      Hd[3] = 0;
      device.queue.writeBuffer(out, 0, Hd);
      return;
    }
    const T = f.targets,
      t = f.local ?? 0;
    let st = 5;
    while (Math.ceil(T.width / st) * Math.ceil(T.height / st) > MAXC) st++;
    const gw = Math.ceil(T.width / st),
      gh = Math.ceil(T.height / st);
    G.__gi.frame?.(enc, { f, rec, E, device });
    Hd.set([gw, gh, st, 1]);
    device.queue.writeBuffer(out, 0, Hd);
    const CU = R.CU,
      Ls = Array.from(f.sun?.dir || E.G.L0),
      eye = f.camera?.position || E.B.p;
    const list = (R.occ ? R.occ(t) : [])
      .map((o) => ({ o, d: Math.hypot(o.c[0] - eye[0], o.c[1] - eye[1], o.c[2] - eye[2]) }))
      .filter((o) => o.d < 40)
      .sort((a, b) => a.d - b.d)
      .slice(0, 6);
    CU.set([list.length, Ls[0], Ls[1], Ls[2], W, W, W, L.reach]);
    let n = 0;
    list.forEach(({ o }, g) => {
      const caps = o.caps.slice(0, Math.min(12, 72 - n));
      CU.set([o.c[0], o.c[1], o.c[2], o.r, n, caps.length, 0, 0], 8 + g * 8);
      const alb = o.body
        ? [0.72, 0.72, 0.71]
        : o.good
          ? [0.62, 0.6, 0.56]
          : o.r > 0.35
            ? [0.42, 0.38, 0.3]
            : [0.4, 0.38, 0.34];
      for (const cap of caps) {
        const [a, b, r] = cap;
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2],
          len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        const A = around(R.vol, m);
        const sv = Math.min(sunOn(m, Ls), 0.25 + 0.75 * A.sun) * selfVis(cap, caps, Ls);
        CU.set(
          [
            a[0],
            a[1],
            a[2],
            r,
            b[0],
            b[1],
            b[2],
            len,
            alb[0],
            alb[1],
            alb[2],
            sv,
            A.up[0],
            A.up[1],
            A.up[2],
            0,
            A.dn[0],
            A.dn[1],
            A.dn[2],
            0,
          ],
          (16 + n * 5) * 4,
        );
        n++;
      }
    });
    device.queue.writeBuffer(R.crew, 0, CU);
    if (R.T !== T || R.ext !== ext) {
      R.T = T;
      R.ext = ext;
      R.g0 = c.bind(T, R.P.omit);
      R.g = device.createBindGroup({
        layout: R.P.layout,
        entries: [out, R.data, R.crew, R.own, ext].map((buffer, binding) => ({ binding, resource: { buffer } })),
      });
    }
    const cp = enc.beginComputePass({ label: 'giMetal' });
    cp.setPipeline(R.P.pipe);
    cp.setBindGroup(0, R.g0);
    cp.setBindGroup(1, R.g);
    cp.dispatchWorkgroups(Math.ceil(gw / 8), Math.ceil(gh / 8));
    cp.end();
  };
  return api;
}
export const steelLayout = (e) => [...e, { binding: 9, visibility: 4, buffer: { type: 'read-only-storage' } }];
export const steelGroup = (device, e) => [...e, { binding: 9, resource: { buffer: dev(device).out } }];
