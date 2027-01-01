import { bakeField } from './field.js';
import {
  KNOBS,
  KN,
  PROBE,
  NSTRIDE,
  COARSE,
  PROBE_S,
  EVAL,
  ARGS,
  LIGHT,
  SHADE,
  SPLAT,
  RESOLVE,
  FRONT,
  ACCUM,
  FILT,
  NORMAL,
  COMP,
  VEL,
} from './shaders.js';
function unpackZ(raw, M, o) {
  const Z = M.z,
    B = new Uint8Array(raw),
    nT = M.nT,
    K = M.nK,
    nb = Math.max(1, M.nB),
    FX = M.fm[0],
    FN = FX * M.fm[1],
    nf = FN * 4 * M.fm[3],
    h0 = o;
  const out = new ArrayBuffer(h0 + nT * 64 + nb * 48 + nf * 2 + K * 10);
  new Uint8Array(out, 0, h0).set(B.subarray(0, h0));
  const HD = new Uint32Array(out, h0, nT * 16),
    HF = new Float32Array(out, h0, nT * 16),
    HH = new Uint16Array(out, h0, nT * 32);
  const BI = new Float32Array(out, h0 + nT * 64, nb * 12),
    FM = new Uint16Array(out, h0 + nT * 64 + nb * 48, nf),
    P = new Uint8Array(out, h0 + nT * 64 + nb * 48 + nf * 2);
  const f1 = new Float32Array(1),
    u1 = new Uint32Array(f1.buffer);
  const half = (v) => {
    f1[0] = v;
    const b = u1[0],
      s = (b >>> 16) & 0x8000,
      e = ((b >>> 23) & 255) - 112;
    return e <= 0 ? s : e >= 31 ? s | 0x7bff : s | ((e << 10) + (((b & 0x7fffff) + 0x1000) >>> 13));
  };
  const ints = (n, w) => {
    const r = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      let z = 0;
      for (let k = 0; k < w; k++) z |= B[o + k * n + i] << (8 * k);
      r[i] = (z >>> 1) ^ -(z & 1);
    }
    o += n * w;
    return r;
  };
  let G = null;
  const col = (d, n) => {
    const r = new Float64Array(n);
    if (d[0] === 0) return r.fill(d[1]);
    if (d[0] === 3) {
      const t = col(d[1], d[2]);
      for (let i = 0; i < n; i++) r[i] = t[G[i]];
      return r;
    }
    const q = ints(n, d[1]);
    let a = 0;
    for (let i = 0; i < n; i++) {
      a = d[4] ? a + q[i] : q[i];
      r[i] = d[0] === 2 ? d[2][a] : d[2] + a * d[3];
    }
    return r;
  };
  const len = col(Z.len, nT);
  for (let t = 0, s = 0; t < nT; t++) {
    HD[t * 16] = s;
    HD[t * 16 + 1] = len[t];
    s += len[t];
  }
  if (Z.grp) G = col(Z.grp, nT);
  for (const [k, d] of Z.hd) {
    const v = col(d, nT),
      w = (k & 63) >> 2,
      m = k & 3;
    for (let t = 0; t < nT; t++) {
      const i = t * 16 + w;
      if (m === 0) HD[i] = v[t];
      else if (m === 1) HF[i] = v[t];
      else HH[i * 2 + m - 2] = k & 64 ? v[t] : half(v[t]);
    }
  }
  Z.bi.forEach((d, c) => {
    const v = col(d, nb);
    for (let i = 0; i < nb; i++) BI[i * 12 + c] = v[i];
  });
  Z.fm.forEach((d, c) => {
    const q = ints(FN, d[0]),
      base = (c >> 2) * FN * 4 + (c & 3);
    for (let i = 0; i < FN; i++) {
      const x = i % FX;
      q[i] += x && i >= FX ? q[i - 1] + q[i - FX] - q[i - FX - 1] : x ? q[i - 1] : i >= FX ? q[i - FX] : 0;
      FM[base + i * 4] = d[2] ? half(d[1] + q[i] * d[2]) : q[i];
    }
  });
  Z.k.forEach(([w, st, lin], c) => {
    const q = ints(K, w);
    for (let t = 0; t < nT; t++) {
      const s = HD[t * 16];
      let a = 0,
        b = 0;
      for (let j = 0; j < len[t]; j++) {
        const i = s + j;
        let p = j === 0 ? 0 : lin && j > 1 ? 2 * a - b : a;
        p = Math.min(c > 2 ? 127 : 4095, Math.max(0, p));
        const v = p + q[i] * st;
        if (c < 3) {
          const r = v - (j === 0 ? 0 : j === 1 ? a : 2 * a - b),
            z = r >= 0 ? r * 2 : -r * 2 - 1;
          P[2 * c * K + i] = z & 255;
          P[(2 * c + 1) * K + i] = z >> 8;
        } else P[(3 + c) * K + i] = (v - a) & 255;
        b = a;
        a = v;
      }
    }
  });
  return out;
}
async function decode(raw) {
  const h = new Uint8Array(raw, 0, 2);
  if (h[0] === 0x1f && h[1] === 0x8b)
    raw = await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const n = new Uint32Array(raw, 0, 1)[0],
    M = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, n)));
  if (M.z) raw = unpackZ(raw, M, 4 + n);
  let o = 4 + n;
  const HD = new Uint32Array(raw, o, M.nT * 16);
  o += M.nT * 64;
  const nb = Math.max(1, M.nB) * 12,
    BI = new Float32Array(raw, o, nb);
  o += nb * 4;
  const nf = M.fm[0] * M.fm[1] * 4 * M.fm[3],
    FM = new Uint16Array(raw, o, nf);
  o += nf * 2;
  const B = new Uint8Array(raw, o),
    K = M.nK,
    out = new Uint32Array(K * 2);
  for (let t = 0; t < M.nT; t++) {
    const off = HD[t * 16],
      len = HD[t * 16 + 1] & 65535;
    let x1 = 0,
      y1 = 0,
      z1 = 0,
      x2 = 0,
      y2 = 0,
      z2 = 0,
      a = 0,
      b = 0,
      c = 0,
      d = 0;
    for (let j = 0; j < len; j++) {
      const i = off + j;
      let zx = B[i] | (B[K + i] << 8),
        zy = B[2 * K + i] | (B[3 * K + i] << 8),
        zz = B[4 * K + i] | (B[5 * K + i] << 8);
      zx = (zx >>> 1) ^ -(zx & 1);
      zy = (zy >>> 1) ^ -(zy & 1);
      zz = (zz >>> 1) ^ -(zz & 1);
      const x = (j === 0 ? 0 : j === 1 ? x1 : 2 * x1 - x2) + zx,
        y = (j === 0 ? 0 : j === 1 ? y1 : 2 * y1 - y2) + zy,
        z = (j === 0 ? 0 : j === 1 ? z1 : 2 * z1 - z2) + zz;
      x2 = x1;
      y2 = y1;
      z2 = z1;
      x1 = x;
      y1 = y;
      z1 = z;
      a = (a + B[6 * K + i]) & 255;
      b = (b + B[7 * K + i]) & 255;
      c = (c + B[8 * K + i]) & 255;
      d = (d + B[9 * K + i]) & 255;
      out[i * 2] = (x | (y << 12) | ((z & 255) << 24)) >>> 0;
      out[i * 2 + 1] = ((z >> 8) | (a << 4) | (b << 11) | (c << 18) | (d << 25)) >>> 0;
    }
  }
  return { M, HD, BI, FM, keys: out };
}

const HELP = `

fn gEnv(p: vec3f, r: vec3f, rough: f32, l: FLight) -> vec3f {
let d = normalize(vec3f(r.x, max(r.y, -0.2) + 0.05, r.z));
let e = envSpec(p, d, rough);
let sk = min(skyRad(normalize(vec3f(d.x, max(d.y, 0.08), d.z))), vec3f(4.0));
let open = smoothstep(0.35, 0.95, r.y);
let wall = mix(e * 0.5, l.sky * 0.06, 0.6) + l.bounce * saturate(dot(r, l.bounceDir)) * 0.4;
let sky = mix(sk, vec3f(gLum(sk)), 0.4);
return mix(wall, sky / max(gLum(sky), 0.05) * gLum(l.sky) * (1.2 + 0.6 * saturate(dot(r, l.skyDir))) * (0.7 + 0.3 * saturate(gLum(sk))), open);
}
`;

export default {
  name: 'hyb2',
  order: 10,
  async init(H) {
    const dev = H.dev,
      mine = [],
      own = (o) => (mine.push(o), o);
    const { M, HD, BI, FM, keys } = await decode(await H.load('water-falls-hyb2.bin'));
    const look = { ...KNOBS, ...(M.look || {}) };
    for (const k of KN) {
      const v = +H.param('hyb2.' + k, -999);
      if (Number.isFinite(v) && v !== -999) look[k] = v;
    }
    const buf = (d, u = 128) => {
      const b = own(
        dev.createBuffer({ size: Math.max(16, (d.byteLength + 3) & ~3), usage: u, mappedAtCreation: true }),
      );
      new Uint8Array(b.getMappedRange()).set(new Uint8Array(d.buffer, d.byteOffset, d.byteLength));
      b.unmap();
      return b;
    };
    const mk = (size, usage = 128 | 8) => own(dev.createBuffer({ size, usage }));
    const org = M.origin || H.frame.origin,
      dir = M.dir || H.frame.dir;
    const toW = (p) => [org[0] + p[0] * dir[1] + p[2] * dir[0], org[1] + p[1], org[2] - p[0] * dir[0] + p[2] * dir[1]];
    const toL = (p) => {
      const x = p[0] - org[0],
        z = p[2] - org[2];
      return [x * dir[1] - z * dir[0], p[1] - org[1], x * dir[0] + z * dir[1]];
    };
    const ext = [0, 1, 2].map((i) => M.hi[i] - M.lo[i]);
    const cell = Math.max(1.0, M.hEff * 2.5, Math.cbrt((ext[0] * ext[1] * ext[2]) / 100000));
    const gn = ext.map((e) => Math.ceil(e / cell));
    const maxN = Math.min((M.nT + M.nB) * M.reps, Math.ceil(M.live * 1.5 + (M.nB * 3) / M.W + 2000));
    const C = 4,
      VF = 3;
    const lay = (list, vis) =>
      dev.createBindGroupLayout({
        entries: list.map((t, binding) => ({
          binding,
          visibility: vis,
          ...(t === 'u'
            ? { buffer: {} }
            : t === 'r'
              ? { buffer: { type: 'read-only-storage' } }
              : t === 'w'
                ? { buffer: { type: 'storage' } }
                : t === 't2'
                  ? { texture: {} }
                  : t === 't3'
                    ? { texture: { viewDimension: '3d' } }
                    : t === 'd'
                      ? { texture: { sampleType: 'depth' } }
                      : t === 's'
                        ? { sampler: {} }
                        : {
                            storageTexture: {
                              access: 'write-only',
                              format: 'rgba16float',
                              viewDimension: t === 'o2' ? '2d' : '3d',
                            },
                          }),
        })),
      });
    const grp = (layout, res) =>
      dev.createBindGroup({
        layout,
        entries: res.map((r, binding) => ({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r })),
      });
    let pfOn = false;
    try {
      pfOn = PERF.setup([RESOLVE, FILT(0), FILT(1), NORMAL], COARSE, [COMP, VEL], M.wind);
    } catch {}
    if (!pfOn) console.warn('perf: hyb2 screen passes left full size');
    const cp = (label, code, l) =>
      /*perf:hyb2-rect*/ dev.createComputePipelineAsync({
        label,
        layout: dev.createPipelineLayout({ bindGroupLayouts: [l] }),
        compute: {
          module: dev.createShaderModule({ label, code: pfOn ? PERF.limit(label, code, COARSE) : code }),
          entryPoint: 'main',
        },
      });
    const rp = async (label, code, l, targets) => {
      const module = await H.shader(HELP + code, label);
      return dev.createRenderPipelineAsync({
        label,
        layout: H.layout(l),
        vertex: { module, entryPoint: 'vs' },
        primitive: { topology: 'triangle-list' },
        fragment: { module, entryPoint: 'fs', targets },
      });
    };
    const F16 = 'rgba16float';
    const OVER = {
      color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
      alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' },
    };
    const rp0 = (label, code, l, targets) => {
      const module = dev.createShaderModule({ label, code });
      return dev.createRenderPipelineAsync({
        label,
        layout: dev.createPipelineLayout({ bindGroupLayouts: [l] }),
        vertex: { module, entryPoint: 'vs' },
        primitive: { topology: 'triangle-strip' },
        fragment: { module, entryPoint: 'fs', targets },
      });
    };
    const bl = (operation) => ({
      color: { srcFactor: 'one', dstFactor: 'one', operation },
      alpha: { srcFactor: 'one', dstFactor: 'one', operation },
    });
    const lP = lay(['u'], VF),
      lE = lay(['u', 'r', 'r', 'w', 'w', 'w', 'r'], C),
      lG = lay(['u', 'w', 'w', 't2', 'w'], C),
      lL = lay(['u', 'r', 'r', 'o'], C),
      lS = lay(['u', 'w', 'r', 'r', 't3', 's', 't2', 't2'], C),
      lA = lay(['u', 'r', 'r', 'w', 'd', 'r'], C),
      lR = lay(['u', 'r', 'o2'], C),
      lD = lay(['u', 'r', 'd'], VF),
      lQ = lay(['u', 'r', 'd', 't2'], VF),
      lF = lay(['u', 't2', 't2', 'o2', 'o2', 's'], C),
      lN = lay(['u', 't2', 't2', 'o2', 'o2', 'o2', 's'], C),
      lC = lay(['u', 't2', 't2', 't2', 't2', 't2', 't2', 't2', 'r', 's'], VF);
    const [pP, pE, pG, pL, pS, pA, pR, pD, pQ, pF0, pF1, pN, pC, pV, field] = await Promise.all([
      rp('hyb2-probe', PROBE_S, lP, [{ format: F16 }]),
      cp('hyb2-eval', EVAL, lE),
      cp('hyb2-args', ARGS, lG),
      cp('hyb2-light', LIGHT, lL),
      cp('hyb2-shade', SHADE, lS),
      cp('hyb2-splat', SPLAT, lA),
      cp('hyb2-resolve', RESOLVE, lR),
      rp0('hyb2-front', FRONT, lD, [{ format: 'r16float', blend: bl('max') }]),
      rp0(
        'hyb2-accum',
        ACCUM,
        lQ,
        [0, 1].map(() => ({ format: F16, blend: bl('add') })),
      ),
      cp('hyb2-filt0', FILT(0), lF),
      cp('hyb2-filt1', FILT(1), lF),
      cp('hyb2-normal', NORMAL, lN),
      rp('hyb2-comp', COMP, lC, [{ format: F16, blend: OVER }]),
      rp('hyb2-vel', VEL, lC, [{ format: 'rg16float' }]),
      bakeField(dev, own, (M.L * look.speed) / look.scale),
    ]);
    const NU0 = 24 * 4,
      NU = NU0 + KN.length,
      uf = new Float32Array(NU),
      uu = new Uint32Array(uf.buffer);
    const ub = mk(NU * 4, 64 | 8),
      hb = buf(HD),
      kb = buf(keys),
      bb = buf(BI),
      nd = mk(maxN * NSTRIDE * 16),
      gr = mk(gn[0] * gn[1] * gn[2] * 4),
      cnt = mk(16),
      arg = mk(48, 128 | 256),
      gl = mk(128);
    const pt = own(
      dev.createTexture({ size: [PROBE[0] * PROBE[1] * PROBE[2], 5], format: F16, usage: 20 }),
    ).createView();
    const vt = own(dev.createTexture({ size: gn, dimension: '3d', format: F16, usage: 12 })).createView();
    const smp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    const rep = dev.createSampler({
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
    });
    const fmt = own(dev.createTexture({ size: [M.fm[0], M.fm[1] * M.fm[3]], format: F16, usage: 6 }));
    dev.queue.writeTexture({ texture: fmt }, FM, { bytesPerRow: M.fm[0] * 8 }, [M.fm[0], M.fm[1] * M.fm[3]]);
    const fm = fmt.createView();
    const HEAVY = Object.entries({ fill: 0.22, gap: -0.34, body: 0.7, darkS: -1.6, formK: -1.2, tone: 1 }).map(
      ([k, d]) => [KN.indexOf(k), d],
    );
    const tiles = look.speed / look.scale;
    const gP = grp(lP, [ub]),
      gE = grp(lE, [ub, hb, kb, nd, gr, cnt, bb]),
      gG = grp(lG, [ub, cnt, arg, pt, gl]),
      gL = grp(lL, [ub, gr, gl, vt]),
      gS = grp(lS, [ub, nd, cnt, gl, vt, smp, fm, pt]);
    const box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
    for (let k = 0; k < 8; k++) {
      const w = toW([0, 1, 2].map((i) => ((k >> i) & 1 ? M.hi[i] : M.lo[i])));
      for (let i = 0; i < 3; i++) {
        box[i] = Math.min(box[i], w[i]);
        box[i + 3] = Math.max(box[i + 3], w[i]);
      }
    }
    const zMid = M.zMid ?? 8;
    const mid = toW([0, M.H * 0.5, zMid]);
    let R = null;
    const passP = { colorAttachments: [{ view: pt, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] };
    const target = (w, h, dep) => {
      if (R) {
        R.t.forEach((t) => t.destroy());
        R.acc.destroy();
      }
      const cw = Math.ceil(w / COARSE),
        ch = Math.ceil(h / COARSE);
      const acc = dev.createBuffer({ size: w * h * 16, usage: 128 | 8 });
      const t = [
        dev.createTexture({ size: [w, h], format: F16, usage: 12 }),
        dev.createTexture({ size: [cw, ch], format: 'r16float', usage: 20 }),
        ...[0, 1].map(() => dev.createTexture({ size: [cw, ch], format: F16, usage: 20 })),
        ...[0, 1, 2, 3, 4, 5, 6].map(() => dev.createTexture({ size: [cw, ch], format: F16, usage: 12 })),
      ];
      const v = t.map((x) => x.createView()),
        att = (view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] });
      R = {
        w,
        h,
        cw,
        ch,
        acc,
        t,
        dep,
        a: grp(lA, [ub, nd, cnt, acc, dep, gl]),
        r: grp(lR, [ub, acc, v[0]]),
        d: grp(lD, [ub, nd, dep]),
        q: grp(lQ, [ub, nd, dep, v[1]]),
        ad: [att(v[1])],
        aq: [att(v[2]), att(v[3])],
        f0: grp(lF, [ub, v[2], v[3], v[4], v[5], smp]),
        f1: grp(lF, [ub, v[4], v[5], v[6], v[7], smp]),
        n: grp(lN, [ub, v[6], v[7], v[8], v[9], v[10], smp]),
        g: grp(lC, [ub, v[0], v[8], v[9], v[10], fm, field[0], field[1], gl, rep]),
      };
    };
    const ts = (d, name) => {
      try {
        const t = H.timing?.(name);
        if (t) d.timestampWrites = t;
      } catch {}
      return d;
    };
    const api = { K: look, meta: M, box, grid: gn, cell };
    if (H.shared) H.shared.hyb2 = api;
    globalThis.HYB2 = api;
    api.dispose = () => {
      if (R) {
        R.t.forEach((t) => t.destroy());
        R.acc.destroy();
      }
      mine.forEach((o) => o.destroy());
    };
    api.draw = (enc, tg, F) => {
      if (api.skip) return;
      const sc = Math.min(1, Math.max(0.25, look.res)),
        w = Math.max(8, Math.round(tg.width * sc)),
        h = Math.max(8, Math.round(tg.height * sc));
      if (!R || R.w !== w || R.h !== h || R.dep !== tg.depthCopyView) target(w, h, tg.depthCopyView);
      const m = tg.viewProj,
        cam = toL(F.camPos);
      const ref = Math.hypot(mid[0] - F.camPos[0], mid[1] - F.camPos[1], mid[2] - F.camPos[2]);
      const fy = Math.hypot(m[1], m[5], m[9]);
      const pm = (2 / (fy * h)) * Math.max(ref, 1);
      const kids =
        look.debug === 1
          ? 1
          : Math.max(3, Math.min(40, Math.round(look.kids * Math.min(1.1, Math.max(0.4, 0.12 / pm)))));
      api.kids = kids;
      const t = ((F.t % M.L) + M.L) % M.L;
      const r = F.rect || [0, 0, tg.width, tg.height];
      uf.set([
        ...M.qlo,
        M.qs,
        t,
        M.kdt,
        M.L,
        M.W,
        ...M.lo,
        cell,
        1 / (gn[0] * cell),
        1 / (gn[1] * cell),
        1 / (gn[2] * cell),
        ref,
      ]);
      uu.set([...gn, maxN, M.nT, M.reps, M.nB, kids], 16);
      uf.set(
        [
          ...cam,
          2 / (fy * h),
          M.mass,
          M.hEff,
          M.sigma,
          M.fallT,
          ...org,
          M.H,
          dir[0],
          dir[1],
          M.aer?.[0] ?? 0,
          M.aer?.[1] ?? 0.7,
        ],
        24,
      );
      uf.set(m, 40);
      uf.set(tg.invViewProj, 56);
      uf.set(
        [
          w,
          h,
          1 / w,
          1 / h,
          ...M.sun,
          tiles,
          ...M.wind,
          0,
          1 / (M.fm[0] * M.fm[2]),
          1 / (M.fm[1] * M.fm[2]),
          0.5 / M.fm[1],
          zMid,
        ],
        72,
      );
      uu.set([w, h, R.cw, R.ch], 88);
      uf.set([r[0] * sc, r[1] * sc, (r[0] + r[2]) * sc, (r[1] + r[3]) * sc], 92);
      for (let i = 0; i < KN.length; i++) uf[NU0 + i] = look[KN[i]];
      for (let j = 0; j < HEAVY.length; j++) {
        const i = HEAVY[j][0];
        uf[NU0 + i] = Math.max(0, uf[NU0 + i] + (j > 4 ? look.gain : HEAVY[j][1]) * look.weight);
      }
      const pf = pfOn ? PERF.region(r, sc, w, h, pm, COARSE, ref) : null;
      if (pf) uf[83] = pf.code;
      dev.queue.writeBuffer(ub, 0, uf);
      let p = enc.beginRenderPass(passP);
      p.setPipeline(pP);
      F.bind(p);
      p.setBindGroup(2, gP);
      p.draw(3);
      p.end();
      enc.clearBuffer(gr);
      if (pf) enc.clearBuffer(R.acc, pf.c0, pf.cn);
      else enc.clearBuffer(R.acc);
      const c = enc.beginComputePass(ts({}, 'hyb2-sim'));
      c.setPipeline(pE);
      c.setBindGroup(0, gE);
      c.dispatchWorkgroups(Math.ceil(((M.nT + M.nB) * M.reps) / 64));
      c.setPipeline(pG);
      c.setBindGroup(0, gG);
      c.dispatchWorkgroups(1);
      c.setPipeline(pL);
      c.setBindGroup(0, gL);
      c.dispatchWorkgroups(Math.ceil(gn[0] / 4), Math.ceil(gn[1] / 4), Math.ceil(gn[2] / 4));
      c.setPipeline(pS);
      c.setBindGroup(0, gS);
      c.dispatchWorkgroupsIndirect(arg, 0);
      c.setPipeline(pA);
      c.setBindGroup(0, R.a);
      c.dispatchWorkgroupsIndirect(arg, 16);
      c.setPipeline(pR);
      c.setBindGroup(0, R.r);
      if (pf) c.dispatchWorkgroups(pf.fx, pf.fy);
      else c.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
      c.end();
      p = enc.beginRenderPass({ colorAttachments: R.ad });
      p.setPipeline(pD);
      p.setBindGroup(0, R.d);
      p.drawIndirect(arg, 32);
      p.end();
      p = enc.beginRenderPass({ colorAttachments: R.aq });
      p.setPipeline(pQ);
      p.setBindGroup(0, R.q);
      p.drawIndirect(arg, 32);
      p.end();
      const c2 = enc.beginComputePass(),
        gx = pf ? pf.gx : Math.ceil(R.cw / 8),
        gy = pf ? pf.gy : Math.ceil(R.ch / 8);
      c2.setPipeline(pF0);
      c2.setBindGroup(0, R.f0);
      c2.dispatchWorkgroups(gx, gy);
      c2.setPipeline(pF1);
      c2.setBindGroup(0, R.f1);
      c2.dispatchWorkgroups(gx, gy);
      c2.setPipeline(pN);
      c2.setBindGroup(0, R.n);
      c2.dispatchWorkgroups(gx, gy);
      c2.end();
      p = enc.beginRenderPass(
        ts({ colorAttachments: [{ view: tg.colorView, loadOp: 'load', storeOp: 'store' }] }, 'hyb2-comp'),
      );
      p.setScissorRect(...r);
      p.setPipeline(pC);
      F.bind(p);
      p.setBindGroup(2, R.g);
      p.draw(3);
      p.end();
      if (tg.velocityView && look.vel > 0) {
        p = enc.beginRenderPass({ colorAttachments: [{ view: tg.velocityView, loadOp: 'load', storeOp: 'store' }] });
        p.setScissorRect(...r);
        p.setPipeline(pV);
        F.bind(p);
        p.setBindGroup(2, R.g);
        p.draw(3);
        p.end();
      }
    };
    return api;
  },
};
const PERF = (function hyb2Helper() {
  const MAIN =
    /@compute\s*@workgroup_size\(\s*8\s*,\s*8\s*(?:,\s*1\s*)?\)\s*fn\s+main\(\s*@builtin\(global_invocation_id\)\s*(\w+)\s*:\s*vec3u\s*\)\s*\{/;
  const LAYOUT =
    /struct GU \{\s*q: vec4f, tm: vec4f, lo: vec4f, gs: vec4f, gn: vec4u, n: vec4u, cam: vec4f, ph: vec4f, org: vec4f, dir: vec4f, vp: mat4x4f, ivp: mat4x4f, res: vec4f, sun: vec4f, wind: vec4f,/;
  const limited = (label) => /^hyb2-(resolve|filt0|filt1|normal)$/.test(label);
  const box = (r, sc, w, h, m) => {
    const x0 = Math.max(0, Math.floor((r[0] * sc - m) / 64)),
      y0 = Math.max(0, Math.floor((r[1] * sc - m) / 64));
    const x1 = Math.min(w, Math.ceil((r[0] + r[2]) * sc + m)),
      y1 = Math.min(h, Math.ceil((r[1] + r[3]) * sc + m));
    return { y: y0 * 64, w: x1 - x0 * 64, h: y1 - y0 * 64, code: x0 | (y0 << 6) };
  };
  const near = (code) => {
    const uses = code.match(/\b(?:tF|sA|sB|sC)\b(?!\s*:)/g) || [];
    const ok =
      code.match(
        /textureSampleLevel\(\s*(?:tF|sA|sB|sC)\s*,\s*\w+\s*,\s*uv(?:\s*[-+]\s*vec2f\(-?[\d.]+\s*,\s*-?[\d.]+\)\s*\*\s*px)?\s*,/g,
      ) || [];
    return uses.length === ok.length;
  };
  let reachM = 2.3,
    reachC = 28,
    fm = 8;
  return {
    setup(codes, coarse, comp, wind) {
      if (![1, 2, 4, 8].includes(coarse) || !wind || wind.length !== 3) return false;
      if (
        !codes.every(
          (c) =>
            typeof c === 'string' &&
            MAIN.test(c) &&
            LAYOUT.test(c) &&
            /var<uniform>\s*gu\s*:\s*GU/.test(c) &&
            !/gu\.wind(?!\.[xyz]+\b)/.test(c),
        )
      )
        return false;
      const caps = [
        ...codes[1].matchAll(/clamp\([^;]*K_smooth\(\)[^;]*,\s*([\d.]+)\)/g),
        ...codes[2].matchAll(/clamp\([^;]*K_smooth\(\)[^;]*,\s*([\d.]+)\)/g),
      ].map((m) => +m[1]);
      const taps = [...codes[3].matchAll(/([\d.]+)\s*\*\s*m2uv/g)].map((m) => +m[1]);
      reachC = Math.max(28, ...caps.map((c) => c + 8));
      reachM = Math.max(2.3, ...taps.map((t) => t + 0.1));
      if (reachC > 200 || reachM > 20) return false;
      for (const c of comp) {
        if (typeof c !== 'string') return false;
        if (!near(c)) {
          fm = 64;
          reachC = Math.max(reachC, 28 + 64 / coarse);
        }
        for (const m of c.matchAll(/uv\s*[-+]\s*vec2f\((-?[\d.]+)\s*,\s*(-?[\d.]+)\)\s*\*\s*px/g))
          fm = Math.max(fm, Math.ceil(Math.max(Math.abs(+m[1]), Math.abs(+m[2]))) + 6);
      }
      return true;
    },
    limit(label, code, coarse) {
      if (!limited(label)) return code;
      const full = label === 'hyb2-resolve',
        sh = full ? '12u' : '0u',
        k = full ? 64 : 64 / coarse;
      return (
        code.replace(MAIN, 'fn pfMain($1: vec3u) {') +
        '\n@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) g: vec3u) {\n  let o = u32(gu.wind.w) >> ' +
        sh +
        ';\n  pfMain(g + vec3u((o & 63u) * ' +
        k +
        'u, ((o >> 6u) & 63u) * ' +
        k +
        'u, 0u));\n}\n'
      );
    },
    region(r, sc, w, h, pm, coarse, ref) {
      if (w > 4000 || h > 4000) return null;
      const reach = Math.ceil(reachM / Math.max(pm * Math.max(0.5, 1 - 40 / Math.max(ref, 1)), 1e-3)) + reachC * coarse;
      const a = box(r, sc, w, h, reach),
        b = box(r, sc, w, h, fm);
      if (!(b.w > 0 && b.h > 0 && a.w > 0 && a.h > 0)) return null;
      return {
        code: a.code | (b.code << 12),
        fx: Math.ceil(b.w / 8),
        fy: Math.ceil(b.h / 8),
        c0: b.y * w * 16,
        cn: b.h * w * 16,
        gx: Math.ceil(a.w / coarse / 8),
        gy: Math.ceil(a.h / coarse / 8),
      };
    },
  };
})();
