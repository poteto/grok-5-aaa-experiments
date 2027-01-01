import * as W from '../../../layout.js';
import { buildAll, decalOf, select, bucketsFor, result, FIELD } from './build.js';
import { litterShade, decalShade, clayOnly } from './shade.js';
import { BOX } from './layout.js';
import { adopt, release, packApart } from './kit.js';
import { buildShed, gridOf, takes, isShed } from './shed.js';
import { afterGens, inlineJob } from '../../../../fast/cpu/job.js';

const MAT = 'nave_floor',
  PX = 1.0,
  CAP = 100000;

export default {
  clay: [MAT, 'pave'],
  env({ engine }) {
    if (typeof Worker === 'undefined') return;
    const of = 3;
    engine.j8LitterKit = Promise.all(
      Array.from({ length: of }, (_, i) =>
        afterGens(250).then((here) =>
          here
            ? inlineJob(() => packApart(i, of)).catch(() => [])
            : new Promise((res) => {
                try {
                  const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
                  w.onmessage = (e) => {
                    res(e.data);
                    w.terminate();
                  };
                  w.onerror = () => {
                    res([]);
                    w.terminate();
                  };
                  w.postMessage([i, of]);
                } catch {
                  res([]);
                }
              }),
        ),
      ),
    );
  },
  materials(M, { engine, K, device, tune }) {
    const m = M[MAT];
    if (!m?.wgsl || !/fn materialSurface\s*\(/.test(m.wgsl) || !device) return;
    const t = device.createTexture({
      size: [FIELD.nx, FIELD.nz],
      format: 'rgba8unorm',
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      label: 'j8n_litter',
    });
    M[MAT] = { ...m, wgsl: litterShade(m.wgsl, K.wgsl), tex1: t };
    if (tune?.j8_litter_dev && M.pave?.wgsl) M.pave = { ...M.pave, wgsl: clayOnly(M.pave.wgsl, K.wgsl) };
    engine.j8Litter = { tex: t };
  },
  async late(parts, { engine, device, orig }) {
    const st = engine.j8Litter;
    if (!st) return parts;
    if (engine.j8LitterKit) {
      for (const l of await engine.j8LitterKit) adopt(l);
      engine.j8LitterKit = null;
    }
    const B = buildAll(parts, { orig, ground: engine.j8nGround, sun: W.SUN_DIR, defer: true });
    release();
    if (!B) return parts;
    st.B = B;
    engine.j8nStats.litter = B.stats;
    const out = [];
    for (const p of parts) {
      const c = B.cut.get(p);
      if (!c) {
        out.push(p);
        continue;
      }
      const { perf, ...rest } = p;
      if (c.outside.length) out.push({ ...rest, geometry: { ...p.geometry, index: c.outside }, j8nFrom: p });
      out.push({ ...rest, name: p.name + '-j8old', geometry: { ...p.geometry, index: c.inside }, j8n: 'old' });
    }
    B.cut = B.list = null;
    st.shed = [];
    return out;
  },
  object(p, o, engine) {
    const st = engine.j8Litter;
    if (!st?.shed || !isShed(p) || !gridOf(p.geometry)) return o;
    const I = o.instances,
      keep = [],
      take = [];
    for (let i = 0; i < I.length; i += 16) (takes(I[i + 3], I[i + 11]) ? take : keep).push(...I.subarray(i, i + 16));
    if (take.length) {
      o.j8LitterShed = st.shed.length;
      st.shed.push({
        geometry: o.geometry,
        instances: Float32Array.from(take),
        keep: Float32Array.from(keep),
        material: o.material,
      });
    }
    return o;
  },
  build({ engine, r, K }) {
    const st = engine.j8Litter,
      B = st?.B;
    if (!B) return null;
    st.B = null;
    const mat = engine.mats[MAT],
      d = engine.device,
      kits = B.kits,
      stats = B.stats,
      olds = [],
      rest = [],
      t0 = performance.now();
    let S0 = null;
    try {
      S0 = buildShed(st.shed, B);
    } catch (e) {
      console.warn('j8 nave litter: ' + (e?.stack || e));
      if (engine.options?.tune?.strict) throw e;
    }
    if (S0)
      for (const o of r.objects) {
        const q = st.shed[o.j8LitterShed];
        if (!q) continue;
        o.j8nOff = true;
        olds.push(o);
        if (q.keep.length) {
          const c = engine.addObject({
            name: `j8n_litter-shed-rest${o.j8LitterShed}`,
            geometry: q.geometry,
            material: q.material,
            instances: q.keep,
            castShadow: false,
            noGI: true,
            noLod: true,
          });
          if (c) rest.push(c);
        }
      }
    if (S0) {
      S0.kit.mat = st.shed[0].material;
      kits.push(S0.kit);
      stats.before += S0.before;
      stats.source += S0.source;
      stats.unique += S0.source;
      stats.bytes += S0.bytes;
      stats.count.shed = S0.leaves.length;
      stats.kits++;
    }
    st.shed = null;
    B.decal = decalOf(B.g, B.base, B.shade);
    stats.bytes += (B.decal.position.length / 3) * 80;
    d.queue.writeTexture({ texture: st.tex }, B.shade, { bytesPerRow: FIELD.nx * 4 }, [FIELD.nx, FIELD.nz]);
    B.g = B.base = B.top = B.shade = B.hero = null;
    S0 = null;
    stats.ms += Math.round(performance.now() - t0);
    const buckets = bucketsFor(kits);
    const ctr = [(BOX[0] + BOX[2]) / 2, 0, (BOX[1] + BOX[3]) / 2];
    const flat = [];
    kits.forEach((k, i) => {
      let first = null;
      k.chain.levels.forEach((L, l) => {
        const o = engine.addObject({
          name: `j8n_litter-${k.chain.name}-${l}`,
          geometry: { ...k.chain.geometry, index: L.index },
          material: k.mat || mat,
          instances: k.inst.slice(),
          instanceCount: k.n,
          castShadow: false,
          noGI: true,
          noLod: true,
          noCull: true,
        });
        L.index = null;
        if (!o) return;
        if (first) {
          o.vb.destroy();
          o.vb = first.vb;
        } else first = o;
        o.worldBounds = { center: ctr, radius: 4 };
        o.instCount = 0;
        buckets[i][l].o = o;
        flat.push(buckets[i][l]);
      });
      k.chain.geometry = null;
    });
    let decal = null;
    if (B.decal.index.length)
      decal = engine.addObject({
        name: 'j8n_litter-shade',
        geometry: B.decal,
        layer: 'particle',
        sortKey: -2,
        noLod: true,
        noGI: true,
        castShadow: false,
        noCull: true,
        material: { kind: 'custom', name: 'j8n_litter_shade', wgsl: decalShade(K.wgsl), tex0: st.tex, noMerge: true },
      });
    B.decal = B.kits = null;
    const last = new Float64Array(11).fill(NaN),
      S = result();
    let was = null;
    st.force = null;
    st.cap = CAP;
    st.px = PX;
    const frame = (cam) => {
      const on = K.strength() > 0.01;
      if (decal) decal.visible = on;
      for (let i = 0; i < olds.length; i++) olds[i].j8nOff = on;
      for (let i = 0; i < rest.length; i++) rest[i].j8nOff = !on;
      const H = engine.j8nLod,
        force = st.force ?? (H?.full ? 0 : H?.level >= 0 ? Math.min(3, H.level) : -1);
      const e = cam.position,
        t = cam.target,
        px = st.px * Math.max(0.1, 1 + K.get(5)) * (H?.px ?? 1) * (H?.scale?.litter ?? 1);
      const asp = r.w / r.h;
      if (
        on === was &&
        (!on ||
          (last[0] === e[0] &&
            last[1] === e[1] &&
            last[2] === e[2] &&
            last[3] === t[0] &&
            last[4] === t[1] &&
            last[5] === t[2] &&
            last[6] === cam.fovY &&
            last[7] === px &&
            last[8] === force &&
            last[9] === st.cap &&
            last[10] === asp))
      )
        return;
      was = on;
      last[0] = e[0];
      last[1] = e[1];
      last[2] = e[2];
      last[3] = t[0];
      last[4] = t[1];
      last[5] = t[2];
      last[6] = cam.fovY;
      last[7] = px;
      last[8] = force;
      last[9] = st.cap;
      last[10] = asp;
      if (!on) {
        for (let i = 0; i < flat.length; i++) flat[i].o.instCount = 0;
        stats.drawn = 0;
        return;
      }
      const fx = t[0] - e[0],
        fy = t[1] - e[1],
        fz = t[2] - e[2],
        l = Math.hypot(fx, fy, fz) || 1;
      select(
        kits,
        e[0],
        e[1],
        e[2],
        fx / l,
        fy / l,
        fz / l,
        cam.fovY,
        asp,
        px,
        buckets,
        force < 0 ? st.cap : 0,
        force,
        S,
      );
      let draws = 0;
      for (let i = 0; i < flat.length; i++) {
        const b = flat[i];
        if (b.n) {
          d.queue.writeBuffer(b.o.instBuf, 0, b.a, 0, b.n * 16);
          draws++;
        }
        b.o.instCount = b.n;
      }
      stats.drawn = S.tris;
      stats.levels = S.hist;
      stats.px = S.px;
      stats.draws = draws;
    };
    return { frame };
  },
};
