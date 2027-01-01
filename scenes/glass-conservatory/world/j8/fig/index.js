import { joinGroups, keepGuest } from '../../../fast/shaders/index.js';
import { VS, FS, frondMaterial } from './shade.js';
import { inv, mm, xf, clamp } from './kit.js';
import { afterGens, inlineJob } from '../../../fast/cpu/job.js';

export const LOOK = {
  clay: 0,
  dbg: 0,
  fig: 0.94,
  wood: 0.78,
  frond: 1.05,
  relief: 1.2,
  bark: 1.6,
  shadow: 0.5,
  spec: 0.22,
  rough: 0,
  fill: 0,
  shade: 0.6,
  contact: 0.7,
  tau: 1.0,
};

const tuneOf = (e) => e.options?.tune || {};
export const enabled = (e) => {
  const t = tuneOf(e);
  return !(off(t.j8) || off(t.j8_fig) || off(t.j8_heir) || off(t.j8_heir_fig) || off(t.acts));
};
const material = (extra = {}) => ({
  kind: 'custom',
  name: 'j8-fig',
  noMerge: true,
  doubleSided: true,
  wgsl: FS,
  vertexWgsl: VS,
  translucentShadow: false,
  ...extra,
});
const off = (v) => v != null && v !== '' && +v === 0;

const PARTS = ['body', 'twig', 'fronds'],
  SWITCH = { body: 'fruit', twig: 'twig', fronds: 'fronds' };
const partsOn = (e) => {
  const t = tuneOf(e),
    on = {};
  for (const p of PARTS) on[p] = !off(t['j8_fig_' + SWITCH[p]]) && !off(t['j8_heir_fig_' + SWITCH[p]]);
  return on;
};

function generate(act, opt) {
  const D = act.data,
    job = { Sk: D.j8fig, D: { pose: D.pose, bones: D.bones, n: D.n, fps: D.fps }, opt };
  const here = () => import('./build.js').then((m) => m.buildAll(job.Sk, job.D, opt));
  if (typeof Worker === 'undefined') return here();
  return afterGens(900).then((inline) =>
    inline
      ? inlineJob(async () => {
          const c = structuredClone(job);
          return (await import('./build.js')).buildAll(c.Sk, c.D, c.opt);
        })
      : new Promise((res, rej) => {
          const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
          w.onmessage = ({ data }) => {
            w.terminate();
            data.error ? rej(new Error(data.error)) : res(data.r);
          };
          w.onerror = (e) => {
            w.terminate();
            rej(new Error(e.message || 'worker failed'));
          };
          w.postMessage(job);
        }),
  );
}

export async function startFig(engine) {
  if (!enabled(engine) || engine.j8figJob) return;
  const job = (engine.physicsJobs || []).find((j) => j.s.act === 'fruit');
  if (!job) return;
  const opt = { on: partsOn(engine) };
  if (!opt.on.body && !opt.on.twig && !opt.on.fronds) return;
  try {
    const { SUN_DIR } = await import('../../layout.js');
    if (SUN_DIR) opt.sun = Array.from(SUN_DIR);
  } catch (e) {}
  try {
    const { cameraAt } = await import('../../camera.js'),
      t = job.s.start || 21.1,
      c = cameraAt(t + 1.2);
    opt.eyeW = cam0 = Array.from(c.position);
  } catch (e) {}
  engine.j8figJob = job.p
    .then((act) => {
      if (!act?.data?.j8fig) return null;
      if (opt.eyeW) opt.eye = xf(inv(act.data.j8fig.M), opt.eyeW);
      return generate(act, opt).then((r) => ({ act, r }));
    })
    .catch((e) => {
      console.warn('j8 fig skipped: ' + e);
      return null;
    });
  if (opt.on.body || opt.on.twig)
    try {
      engine.renderer._getPipeline(material(), 'opaque');
    } catch (e) {
      console.warn('j8 fig material: ' + e);
    }
}

function upload(d, maps, key) {
  const L = maps[key],
    t = d.createTexture({
      size: [maps.W, maps.H],
      format: 'rgba8unorm',
      mipLevelCount: L.length,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      label: 'j8-fig-' + key,
    });
  L.forEach((a, i) => {
    const w = Math.max(1, maps.W >> i),
      h = Math.max(1, maps.H >> i);
    d.queue.writeTexture({ texture: t, mipLevel: i }, a, { bytesPerRow: w * 4 }, [w, h]);
  });
  return t;
}
const gpuBuf = (d, a, usage, label) => {
  const b = d.createBuffer({
    size: Math.max(16, Math.ceil(a.byteLength / 4) * 4),
    usage,
    mappedAtCreation: true,
    label,
  });
  new Uint8Array(b.getMappedRange()).set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
  b.unmap();
  return b;
};

const EMPTY = new Uint32Array(0);
let cam0 = null;

export function pickLevel(lv, pxPerM, tau) {
  let l = 0;
  for (let i = 1; i < lv.length; i++)
    if (lv[i].err * pxPerM <= tau) l = i;
    else break;
  return l;
}

export async function installFig(engine) {
  if (!enabled(engine)) {
    for (const a of engine.acts || []) if (a.data?.j8fig) a.data.j8fig = null;
    return null;
  }
  if (!engine.j8figJob) await startFig(engine);
  const w0 = performance.now(),
    got = await engine.j8figJob;
  if (!got) return null;
  got.r.ms.wait = Math.round(performance.now() - w0);
  engine.j8figJob = Promise.resolve(null);
  try {
    return install(engine, got.act, got.r);
  } catch (e) {
    console.warn('j8 fig skipped: ' + (e.stack || e));
    return null;
  }
}

function install(engine, act, R) {
  const t0 = performance.now(),
    r = engine.renderer,
    d = engine.device,
    D = act.data,
    Sk = D.j8fig,
    T = tuneOf(engine);
  const K = { ...LOOK };
  for (const k in K) if (T['j8_fig_' + k] != null) K[k] = +T['j8_fig_' + k];
  const nb = D.bones,
    W = nb * 12,
    E = 1 + 2 * nb;
  const mine = new Uint8Array(nb),
    built = new Set(R.parts.map((p) => p.kind)),
    objs = r.objects.filter(
      (o) => o.skin && !o.j8 && !o.j8ghost && o.name?.startsWith(`phys-${act.id}-`) && o.geometry?.wind,
    );
  const onFrond = (b) => Sk.fronds.some((F) => b >= F.b0 && b < F.b0 + F.bones);
  let leaf = null;
  if (built.has(2))
    for (const o of objs) {
      const g = o.geometry;
      if (!o.material?.wgsl?.includes('motFern')) continue;
      for (let i = 0; i < g.index.length; i += 3) {
        const v = g.index[i];
        if (onFrond(g.wind[v * 4]) && g.extra?.[v * 4] < 2.5) {
          leaf = o;
          break;
        }
      }
      if (leaf) break;
    }
  const leafMat = leaf && frondMaterial(leaf.material, E);
  let parts = R.parts;
  if (!leafMat) {
    built.delete(2);
    parts = parts.filter((p) => p.kind !== 2);
  }
  if (built.has(0)) for (const b of D.free) mine[b] = 1;
  if (built.has(1)) for (let b = Sk.twig.b0; b < Sk.twig.b0 + Sk.twig.nT; b++) mine[b] = 2;
  if (built.has(2)) for (const F of Sk.fronds) for (let b = F.b0; b < F.b0 + F.bones; b++) mine[b] = 3;
  const hosts = [],
    before = [0, 0, 0, 0];
  let host = null;
  for (const o of objs) {
    const g = o.geometry,
      I = g.index,
      Wd = g.wind,
      tag = new Uint8Array(I.length / 3);
    let cut = 0;
    for (let i = 0; i < I.length; i += 3) {
      const m = mine[Wd[I[i] * 4]] || 0;
      if (m) {
        cut++;
        before[m]++;
        tag[i / 3] = m;
      }
    }
    if (!cut) continue;
    host ||= o;
    hosts.push({ o, tag });
  }
  if (!host) return null;
  const swap = new Map(),
    live = [0, 1, 1, 1];
  const reswap = () => {
    for (const s of swap.values()) s?.ib.destroy();
    swap.clear();
    for (const { o, tag } of hosts) {
      const I = o.geometry.index,
        keep = new Uint32Array(I.length);
      let n = 0;
      for (let t = 0; t < tag.length; t++)
        if (!live[tag[t]]) {
          keep[n++] = I[t * 3];
          keep[n++] = I[t * 3 + 1];
          keep[n++] = I[t * 3 + 2];
        }
      if (n === I.length) continue;
      swap.set(
        o,
        n
          ? {
              ...o,
              ib: gpuBuf(d, keep.subarray(0, n), GPUBufferUsage.INDEX | GPUBufferUsage.STORAGE, 'j8-fig-rest'),
              ibOff: 0,
              indexCount: n,
              cull: null,
              dlod: false,
            }
          : null,
      );
    }
  };
  reswap();
  const used = new Set();
  for (const p of parts) {
    for (let v = 0; v < p.V.length; v += 20) {
      used.add(p.V[v + 12]);
      used.add(p.V[v + 13]);
    }
    for (const g of p.groups || []) used.add(g.b);
  }
  used.add(1);
  const bones = Int32Array.from(used),
    slotOf = new Int32Array(nb).fill(-1),
    RW = bones.length * 12,
    rel = new Float32Array(D.n * RW);
  bones.forEach((b, i) => {
    slotOf[b] = i * 12;
    const I = inv(D.pose, b * 12);
    for (let f = 0; f < D.n; f++) rel.set(mm(D.pose, I, f * W + b * 12, 0), f * RW + i * 12);
  });
  const size = 16 * (E + 4),
    buf = new Float32Array(size),
    Q = R.press,
    N1 = D.n - 1,
    start = D.start,
    end = D.end,
    fps = D.fps;
  const frameOf = (t) => Math.max(0, Math.min(N1 - 1, Math.floor(clamp((t - start) * fps, 0, N1))));
  const tmp = [0, 0, 0],
    posed = (c, o, out) => {
      for (let k = 0; k < 3; k++) {
        const m = o + k * 4;
        out[k] = rel[m] * c[0] + rel[m + 1] * c[1] + rel[m + 2] * c[2] + rel[m + 3];
      }
      return out;
    };
  const c0 = xf(mm(D.pose, Sk.M, 12, 0), Sk.fig.com),
    figAt = (f) => posed(c0, f * RW + slotOf[1], tmp);
  const fill = (t, slot) => {
    const x = clamp((t - start) * fps, 0, N1),
      f = frameOf(t),
      g = Math.min(N1, f + 1),
      a = Math.min(1, x - f),
      P = rel;
    for (let i = 0; i < bones.length; i++) {
      const o = f * RW + i * 12,
        q = g * RW + i * 12,
        w = 16 + bones[i] * 32 + slot * 16;
      for (let j = 0; j < 12; j++) buf[w + j] = P[o + j] + (P[q + j] - P[o + j]) * a;
    }
    const w = (E + slot * 2) * 16;
    if (Q && f >= Q.f0 && g < Q.f0 + Q.n && S.press) {
      const o = (f - Q.f0) * 32;
      for (let j = 0; j < 32; j++) buf[w + j] = Q.rec[o + j] + (Q.rec[o + 32 + j] - Q.rec[o + j]) * a;
    } else {
      const c = figAt(f);
      buf.fill(0, w, w + 32);
      buf[w] = c[0];
      buf[w + 1] = c[1];
      buf[w + 2] = c[2];
    }
    buf[w + 28] = K.frond;
    buf[w + 29] = K.shade;
    buf[w + 30] = K.contact;
  };
  const K0 = { ...K };
  const S = (engine.j8fig = {
    on: true,
    press: true,
    hold: T.j8_fig_lod != null ? +T.j8_fig_lod : -1,
    K,
    parts: [],
    ms: R.ms,
    before: { fig: before[1], twig: before[2], fronds: before[3] },
    bytes: size * 4,
    report: Q?.report,
  });
  const params = () =>
    new Float32Array([
      K.clay,
      K.dbg,
      K.fig,
      0,
      K.relief,
      K.shadow,
      K.bark,
      K.wood,
      K.spec,
      K.rough,
      K.fill,
      0,
      0,
      0,
      0,
      0,
    ]);
  const pl = parts.some((p) => p.kind < 2) ? r._getPipeline(material(), 'opaque') : null,
    guest = leafMat && joinGroups(r, leafMat, leaf.layer || 'opaque', leaf),
    leafPl =
      leafMat && (guest ? guest.pl : (r._groupBase?.get || r._getPipeline).call(r, leafMat, leaf.layer || 'opaque')),
    bounds = host.localBounds;
  const instBuf = d.createBuffer({
    size: size * 4,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    label: 'j8-fig-bones',
  });
  buf.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, leaf?.instData?.[14] || 0, E]);
  d.queue.writeBuffer(instBuf, 0, buf);
  const instBG = d.createBindGroup({ layout: r.instLayout, entries: [{ binding: 0, resource: { buffer: instBuf } }] });
  for (const p of parts) {
    const vb = gpuBuf(d, p.V, GPUBufferUsage.VERTEX | GPUBufferUsage.STORAGE, 'j8-fig-' + p.name),
      ib = gpuBuf(d, p.I, GPUBufferUsage.INDEX | GPUBufferUsage.STORAGE, 'j8-fig-' + p.name);
    let mb = null,
      matBG = guest ? guest.matBG : leaf?.matBG;
    if (p.kind < 2) {
      const mp = new Float32Array(36);
      mp.set(params());
      mp[31] = p.kind === 0 ? 1 : 0;
      mb = d.createBuffer({ size: 144, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      d.queue.writeBuffer(mb, 0, mp);
      keepGuest(r, pl, mb);
      const t0x = upload(d, p.maps, 'a'),
        t1x = upload(d, p.maps, 'b');
      matBG = d.createBindGroup({
        layout: r.matLayout,
        entries: [
          { binding: 0, resource: { buffer: mb } },
          { binding: 1, resource: t0x.createView() },
          { binding: 2, resource: t1x.createView() },
        ],
      });
    }
    const o = {
      name: 'j8-fig-' + p.name,
      geometry: { index: EMPTY },
      material: mb ? material() : leafMat,
      layer: 'opaque',
      vb,
      ib,
      instBuf,
      instCount: 1,
      instData: buf,
      indexCount: p.lv[0].count,
      ibOff: 0,
      mbuf: mb,
      matBG,
      instBG,
      localBounds: bounds,
      worldBounds: host.worldBounds,
      bounds,
      pl: mb ? pl : leafPl,
      castShadow: false,
      visible: true,
      cull: null,
      dynamic: true,
      noGI: true,
      noLod: true,
      dynShadow: false,
      skin: true,
      j8: true,
      dlod: false,
    };
    S.bytes += p.V.byteLength + p.I.byteLength + (p.maps ? p.maps.W * p.maps.H * 8 * 1.34 : 0);
    if (p.groups) o.cull = { kind: 'chunks', m: 0, out: new Uint32Array(p.groups.length * 2), total: 0 };
    S.parts.push({
      name: p.name,
      kind: p.kind,
      o,
      lv: p.lv,
      c: p.c,
      r: p.r,
      level: -1,
      areas: p.areas,
      leaves: p.leaves,
      shade: p.shade,
      groups: p.groups?.map((g) => ({ c: g.c, r: g.r, o: slotOf[g.b], lv: Uint32Array.from(g.lv.flat()) })),
      drawn: 0,
      tris: p.lv.map((l) => l.count / 3),
    });
  }
  S.set = (k = {}) => {
    Object.assign(K, k);
    for (const p of S.parts) if (p.o.mbuf) d.queue.writeBuffer(p.o.mbuf, 0, params());
    last = NaN;
    return K;
  };
  S.info = () => ({
    trace: S.trace,
    ms: S.ms,
    before: S.before,
    MB: +(S.bytes / 1e6).toFixed(1),
    parts: S.parts.map((p) => ({
      name: p.name,
      tris: p.tris,
      err: p.lv.map((l) => +(l.err * 1000).toFixed(3)),
      level: p.level,
      drawn: p.drawn,
      areas: p.areas?.map((a) => +a.toFixed(4)),
      leaves: p.leaves,
      shade: p.shade,
      groups: p.groups?.length,
    })),
  });
  let last = NaN,
    eye = null,
    kpx = 1,
    kfix = 1;
  const dbg = new Float32Array(1);
  const pick = (p, c, rad) => {
    if (S.hold >= 0) return Math.min(p.lv.length - 1, S.hold);
    const z = Math.max(0.05, Math.sqrt((c[0] - eye[0]) ** 2 + (c[1] - eye[1]) ** 2 + (c[2] - eye[2]) ** 2) - rad),
      l = pickLevel(p.lv, kpx / z, K.tau);
    if (!p.groups || kpx === kfix) return l;
    const m = pickLevel(p.lv, kfix / z, K.tau);
    return m >= 3 ? m : Math.min(l, 2);
  };
  const step = (cam, t, back) => {
    const tn = clamp(t, start, end),
      tb = clamp(back, start, end),
      key = tn * 4096 + tb;
    if (key !== last) {
      last = key;
      fill(tn, 0);
      fill(tb, 1);
      d.queue.writeBuffer(instBuf, 64, buf, 16, size - 16);
    }
    const ty = 2 * Math.tan((cam.fovY || 0.8) / 2);
    kpx = (r.oh || r.h || 1080) / ty;
    kfix = 1080 / ty;
    eye = cam.position;
    const f = frameOf(tn);
    for (let i = 0; i < S.parts.length; i++) {
      const p = S.parts[i];
      if (p.groups) {
        const C = p.o.cull;
        C.m = 0;
        C.total = 0;
        let best = 9;
        for (let q = 0; q < p.groups.length; q++) {
          const g = p.groups[q],
            l = pick(p, posed(g.c, f * RW + g.o, tmp), g.r),
            a = g.lv[l * 2],
            n = g.lv[l * 2 + 1];
          if (!n) continue;
          if (l < best) best = l;
          const j = C.m * 2;
          if (C.m && C.out[j - 2] + C.out[j - 1] === a) C.out[j - 1] += n;
          else {
            C.out[j] = a;
            C.out[j + 1] = n;
            C.m++;
          }
          C.total += n;
        }
        p.level = best;
        p.drawn = C.total / 3;
      } else {
        const l = pick(p, p.kind === 0 ? figAt(f) : p.c, p.r);
        if (l !== p.level) {
          p.level = l;
          p.o.ibOff = p.lv[l].first * 4;
          p.o.indexCount = p.lv[l].count;
          p.drawn = p.lv[l].count / 3;
        }
      }
      if (K.dbg && p.o.mbuf) {
        dbg[0] = p.level;
        d.queue.writeBuffer(p.o.mbuf, 48, dbg);
      }
    }
  };
  step({ position: cam0 || [c0[0], c0[1], c0[2] + 2.4], fovY: 0.47 }, start, start);
  r.frameHooks.push((cam, t) => {
    if (!S.on) return;
    const Tm = r.temporal;
    step(cam, t, Tm.reset ? t : Math.max(0, t - Tm.dt));
    if (S.trace) {
      S.trace.push([+t.toFixed(2), ...S.parts.map((p) => p.level + ':' + p.drawn)].join(' '));
      if (S.trace.length > 2000) S.trace.shift();
    }
  });
  const vis = r.visibleSet,
    out = [];
  r.visibleSet = function (planes) {
    const list = vis.call(this, planes);
    if (!S.on || this._gsMain === false) return list;
    out.length = 0;
    let any = false;
    for (let i = 0; i < list.length; i++) {
      const o = list[i],
        s = swap.get(o);
      if (s === undefined) out.push(o);
      else {
        any = true;
        if (s) {
          s.pl = o.pl;
          s.matBG = o.matBG;
          out.push(s);
        }
      }
    }
    if (!any) return list;
    for (let i = 0; i < S.parts.length; i++) {
      const p = S.parts[i];
      if (live[p.kind + 1]) {
        if (!p.o.mbuf && !guest) p.o.matBG = leaf.matBG;
        out.push(p.o);
      }
    }
    return out;
  };
  S.only = (k = {}) => {
    PARTS.forEach((p, i) => (live[i + 1] = k[p] == null ? 1 : +!!k[p]));
    reswap();
    return 1;
  };
  S.show = (on, k = {}) => {
    S.on = !!on;
    S.set({ ...K0, ...k });
    return 1;
  };
  for (const p of R.parts) {
    p.V = p.I = p.maps = null;
  }
  parts = null;
  R.parts = null;
  R = null;
  D.j8fig = null;
  S.ms.install = Math.round(performance.now() - t0);
  (engine.j8 ||= {}).heir_fig = {
    removed: before[1] + before[2] + before[3],
    added: S.parts.reduce((a, p) => a + p.tris[0], 0),
    ms: S.ms,
  };
  return {};
}
