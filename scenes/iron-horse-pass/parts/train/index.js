//
import { TYPES, buildAllVehicles, fitFlap } from './model/vehicles.js';
import { frame as t2lFrame } from '../../core/tex2/loco/index.js';
import { VLAYOUT, VSTRIDE } from './model/geo.js';
import { buildDecalAtlas } from './model/decals.js';
import { TRAIN_ANCHORS } from './anchors.js';
import { rigSpec, PARTS, BASE, BONE_COUNT, extraBase, MAX_EXTRAS } from './rigspec.js';
import { physicsSpec, createDrive, loadDrive } from './drive.js';
import { trainShader } from './shader.js';
import { LIB_FAMS, libUsable, libApart } from './libshader.js';
import { makeLight } from './light.js';
/*bk:import%20%7B%20GROUPS%2C%20groupMesh%20%7D%20from%20'.%2Fgroups.js'%3B*/ import {
  GROUPS,
  groupMesh,
} from './groups.js';
import { regroup as __regroup } from '../../core/eng/brisk-fit-train.js'; /*kb*/
import { makeTextures } from './textures.js';
import { readContainer } from './container.js';
import { makeCloth } from './cloth.js';
import { traceSource } from './trace.js';
import { heroLoad, heroTransfer } from './hero/index.js';
import { haulDecalGroup, haulDecalEntries, haulJoin, haulLod } from './haul/core/hooks.js';
import { haulTextures, haulCheck, haulLiteTable } from './haul/load/index.js';

export { TRAIN_ANCHORS, rigSpec };
//
let early = null;
const startBuild = () => (early ||= { t: performance.now(), p: buildAllVehicles() });

export default {
  name: 'train',
  startEarly: 'engine',
  aheadRank: 1, //
  physicsSpec(desc, ctx) {
    if (early?.taken) early = null;
    else if (typeof Worker !== 'undefined' && !ctx?.baking) startBuild();
    return physicsSpec(desc);
  },
  async init(ctx) {
    const ahead = !ctx.baking && !ctx.train && !!ctx.ahead && !!ctx.afterPhysics;
    if (ctx.baking || (!ctx.train && !ahead)) return { bakeInput: () => ({ meshes: [], probes: [] }) };
    const dev = ctx.device,
      ref = ctx.quality === 'ref',
      U = GPUBufferUsage,
      S = GPUShaderStage,
      par = (k, d) => +(ctx.param ? ctx.param(k, d) : d);
    const res = [],
      keep = (o) => (res.push(o), o),
      t0 = performance.now();
    const buf = (data, usage) => {
      const b = keep(dev.createBuffer({ size: Math.max(16, (data.byteLength + 3) & ~3), usage: usage | U.COPY_DST }));
      dev.queue.writeBuffer(b, 0, data);
      return b;
    };
    let rig,
      order,
      driver,
      CM = null,
      shared = null,
      breathe = '',
      rigBuf = null;
    const held = {}; //
    const join = async () => {
      //
      const A = (ctx.train.anchors ||= {});
      for (const [k, v] of Object.entries(TRAIN_ANCHORS)) {
        const c = TRAIN_ANCHORS.carriers[k];
        A[k] = Array.isArray(v) && typeof v[0] === 'number' ? (c ? Object.assign([...v], { carrier: c }) : [...v]) : v;
      }
      ctx.train.rigSpec = rigSpec;
      ctx.train.rigParts = PARTS;
      Object.assign(ctx.train, held);
      ({ rig, order, name: driver } = await createDrive(ctx));
      haulJoin(rig, ctx, BASE);
      if (rig.fallback) ctx.train.rig = rig;
      ctx.physics?.evaluate?.(0);
      CM =
        par('traincloth', 1) && ctx.physics ? await import('../../lib/motion/cloth/index.js').catch(() => null) : null;
      try {
        shared = (CM?.getCloth || CM?.createCloth)?.(ctx, { cpuOnly: true, rig }) || null;
      } catch (e) {
        console.warn('train: cloth helpers unavailable', e?.message || e);
      }
      breathe = shared?.driveAt && CM.canvasWGSL ? CM.canvasWGSL() : '';
      if (shared && !shared.sample) shared = null;
      if (!rigBuf) rigBuf = rig.gpuBuffer();
      else if ('gpu' in rig && !rig.gpu && rig.table?.byteLength === rigBuf.size) {
        rig.gpu = rigBuf;
        dev.queue.writeBuffer(rigBuf, 0, rig.table);
      } else rebind = true;
    };
    let rebind = false;
    if (ahead) {
      //
      rigBuf = dev.createBuffer({ label: 'rig', size: BONE_COUNT * 32 * 4, usage: U.STORAGE | U.COPY_DST });
      CM = par('traincloth', 1) ? await import('../../lib/motion/cloth/index.js').catch(() => null) : null;
      breathe = (CM?.getCloth || CM?.createCloth) && CM.canvasWGSL ? CM.canvasWGSL() : '';
      ctx.afterPhysics
        .then(() => {
          if (ctx.train) {
            const A = (ctx.train.anchors ||= {});
            for (const [k, v] of Object.entries(TRAIN_ANCHORS)) {
              const c = TRAIN_ANCHORS.carriers[k];
              A[k] =
                Array.isArray(v) && typeof v[0] === 'number' ? (c ? Object.assign([...v], { carrier: c }) : [...v]) : v;
            }
            ctx.train.rigSpec = rigSpec;
            ctx.train.rigParts = PARTS;
          }
        })
        .catch(() => {});
    }
    let build = null;
    const getBuild = () => (build ||= startBuild());
    if (!ahead) {
      getBuild();
      early = null;
    }
    const texP = haulTextures(ctx, makeTextures, dev),
      heroP = heroLoad(ahead ? new Proxy(ctx, { get: (o, k) => (k === 'train' ? held : o[k]) }) : ctx, dev);
    const xfP = Promise.resolve(ctx.loadAsset('train-transfer.bin', true))
      .then((b) => b && readContainer(b))
      .then((b) => heroTransfer(ctx, b))
      .catch(() => null);
    const libP = import('../../lib/materials/index.js').catch(() => null);
    const shots = await import('../../shots.js').catch(() => null);
    await loadDrive();
    if (!ahead) await join();
    //
    const sec = await xfP,
      nv = TYPES.length;
    let meta = sec ? sec(0, Float32Array) : null;
    if (meta && meta.length < nv * 8) meta = null;
    meta ||= Float32Array.from({ length: nv * 8 }, (_, i) => (i % 8 === 3 ? 1 : 0));
    let aw = 1,
      ah = meta[4] ? 0 : 1,
      ad = 1;
    const yOff = [];
    for (let v = 0; v < nv; v++) {
      yOff.push(ah);
      aw = Math.max(aw, meta[v * 8 + 4]);
      ah += meta[v * 8 + 5];
      ad = Math.max(ad, meta[v * 8 + 6]);
    }
    const vol = keep(
      dev.createTexture({
        size: [aw * 2, ah, ad],
        dimension: '3d',
        format: 'rgba8unorm',
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
      }),
    );
    if (sec && meta[4])
      for (let v = 0; v < nv; v++) {
        const [nx, ny, nz] = meta.subarray(v * 8 + 4, v * 8 + 7),
          nc = nx * ny * nz,
          s8 = sec(v + 1, Uint8Array),
          d8 = new Uint8Array(nc * 8);
        for (let h = 0; h < 2; h++)
          for (let c = 0; c < nc; c++) {
            const o = (h * nc + c) * 4;
            for (let k = 0; k < 4; k++) {
              const x = s8[(h * 4 + k) * nc + c];
              d8[o + k] = x + (x >> 6);
            }
          }
        for (let h = 0; h < 2; h++)
          dev.queue.writeTexture(
            { texture: vol, origin: [h * aw, yOff[v], 0] },
            d8,
            { offset: h * nc * 4, bytesPerRow: nx * 4, rowsPerImage: ny },
            [nx, ny, nz],
          );
      }
    const VS = 72,
      vdat = new Float32Array(nv * VS + 84);
    TYPES.forEach((T, i) => {
      const m = meta.subarray(i * 8, i * 8 + 8);
      vdat.set(
        [
          ...T.params.slice(0, 7),
          i,
          m[0],
          m[1],
          m[2],
          m[3],
          m[4],
          m[5],
          m[6],
          yOff[i],
          par('traindebug', 0),
          extraBase(i),
          T.eave,
          0,
        ],
        i * VS,
      );
      T.extras.slice(0, MAX_EXTRAS).forEach((e, k) => vdat.set(e.pivot, i * VS + 20 + k * 4));
    });
    //
    const lib = await libP,
      A3 = [aw * 2, ah, ad],
      opt = { ref, pal: lib?.ALBEDO, dbg: par('traindebug', 0) };
    const lightP =
      lib?.MAT_VERSION >= 2 && par('trainlib', 1) ? makeLight(ctx, TYPES, BASE, rigBuf, par('trainlight', 1)) : null;
    let bind = { layout: [], entries: [] };
    if (breathe) opt.canvas = breathe;
    if (lib?.matWGSL && lib.MAT_VERSION >= 2 && par('trainlib', 1)) {
      try {
        const b = lib.matBind
          ? await lib.matBind(ctx, 12)
          : { layout: [], entries: [], wgsl: (f) => lib.matWGSL(ctx, f) };
        const code = b.wgsl(LIB_FAMS.cars);
        if (libUsable(lib, code)) {
          opt.lib = code;
          opt.libLoco = b.wgsl(LIB_FAMS.loco);
          opt.gear = !!par('traingear', 1);
          const grouping = par('traingroup', 2); //
          opt.groups = grouping
            ? [...GROUPS.loco, ...GROUPS.cars].map((g) => ({
                g,
                loco: GROUPS.loco.includes(g),
                lib: b.wgsl(lib.MAT_VERSION >= 4 && grouping > 1 && (opt.gear || g.name !== 'gear') ? g.mats : g.wide),
              }))
            : null;
          bind = b;
        }
        //
        if (opt.groups && !ref && !opt.dbg && par('swift.train', 1) > 0) {
          const w = opt.groups.find((x) => !x.loco && x.g.name === 'wood' && x.g.ids),
            l = opt.groups.find((x) => !x.loco && x.g.name === 'logs' && x.g.ids);
          if (w && l && opt.groups.indexOf(w) < opt.groups.indexOf(l)) {
            const u = (k) => [...new Set([...w.g[k], ...l.g[k]])];
            w.g = { name: 'wood', ids: u('ids'), mats: u('mats'), wide: u('wide'), own: w.g.ids };
            w.lib = b.wgsl(lib.MAT_VERSION >= 4 && par('traingroup', 2) > 1 ? w.g.mats : w.g.wide);
            l.twin = opt.groups.indexOf(w);
          }
        }
      } catch (e) {
        console.warn('train: materials library unavailable', e?.message || e);
      }
    }
    const cloth = makeCloth(ctx, ref ? 3 : 2, shared);
    if (cloth.live && !cloth.smooth && ctx.physics?.preparePrev)
      await Promise.resolve(ctx.physics.preparePrev()).catch(() => null);
    const fit = () => {
      const f = getBuild().p.then((all) => fitFlap(all, cloth.spec));
      f.catch(() => {});
      return f;
    };
    let fitted = ahead ? null : fit();
    const cbuf = buf(cloth.data, U.STORAGE);
    const tex = keep(await texP),
      dtex = keep(decalTexture(dev, buildDecalAtlas()));
    const smp = dev.createSampler({
      addressModeU: 'repeat',
      addressModeV: 'repeat',
      magFilter: 'linear',
      minFilter: 'linear',
      mipmapFilter: 'linear',
      maxAnisotropy: 4,
    });
    const cl = dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    const VF = S.VERTEX | S.FRAGMENT,
      F = S.FRAGMENT,
      st = { buffer: { type: 'read-only-storage' } };
    const vbuf = buf(vdat, U.STORAGE),
      light = opt.lib ? await lightP : null,
      lc = light?.cache;
    if (light) opt.env = light.code;
    if (lc) {
      keep(lc.out);
      bind = {
        layout: [...bind.layout, { binding: 8, visibility: F, ...st }],
        entries: [...bind.entries, { binding: 8, resource: { buffer: lc.out } }],
      };
    }
    const list = [
      [0, VF, st, { buffer: rigBuf }],
      [1, VF, st, { buffer: vbuf }],
      [2, F, { texture: { viewDimension: '3d' } }, vol.createView()],
      [3, F, { sampler: {} }, cl],
      [4, F, { texture: { viewDimension: '2d-array' } }, tex.createView({ dimension: '2d-array' })],
      [5, F, { sampler: {} }, smp],
      [6, F, { texture: {} }, dtex.createView()],
      [7, S.VERTEX, st, { buffer: cbuf }],
    ];
    const hero = (await heroP).filter(Boolean);
    for (const h of hero) {
      (h.res || []).forEach(keep);
      for (const b of h.bindings || [])
        bind = { layout: [...bind.layout, b.layout], entries: [...bind.entries, b.entry] };
    }
    const group = (le = [], be = []) => {
      const bindGroupLayout = dev.createBindGroupLayout({
        entries: [...list.map(([binding, visibility, t]) => ({ binding, visibility, ...t })), ...le],
      });
      return {
        bindGroupLayout,
        bindGroup: dev.createBindGroup({
          layout: bindGroupLayout,
          entries: [...list.map(([binding, , , resource]) => ({ binding, resource })), ...be],
        }),
      };
    };
    let vvb, vib, ranges, crange;
    const centers = TYPES.map(() => [0, 0, 0]);
    let count = Math.min(nv, rig?.nv ?? nv);
    const force = par('trainlod', -1),
      lodBias = par('trainlodbias', 1),
      farOn = !!opt.lib && !ref && par('trainfar', 1);
    const dist = new Float32Array(nv),
      seq = [];
    //
    const split = !!opt.lib;
    const draw = (pass, view, mode, grp = -1) => {
      const dec = mode === 1 ? 1 : 0;
      const cam = view.camPos || [0, 0, 0],
        P = view.planes || [],
        main = view.kind === 'main';
      const bias = Math.min(2.5, Math.max(0.6, (view.pxScale || 1300) / 1300)) * lodBias;
      seq.length = 0;
      for (let i = 0; i < count; i++) {
        if (split && grp < 0 && main && !dec && ((mode === 0 && i > 0) || (mode === 2 && i === 0))) continue;
        const r = TYPES[i].radius,
          p = centers[i];
        let out = false;
        for (const q of P)
          if (q[0] * p[0] + q[1] * p[1] + q[2] * p[2] + q[3] < -r) {
            out = true;
            break;
          }
        if (out) continue;
        dist[i] = Math.hypot(p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]) - r * 0.5;
        seq.push(i);
      }
      if (!seq.length) return;
      if (main && seq.length > 1) seq.sort((a, b) => dist[a] - dist[b]);
      pass.setVertexBuffer(0, vvb);
      pass.setIndexBuffer(vib, 'uint32');
      for (const i of seq) {
        const d = dist[i],
          e = d / bias,
          [a, b] = LOD_D[Math.min(i, 3)];
        let l = (ref && d < 400) || force === 0 ? 0 : e < a ? 0 : e < b ? 1 : 2;
        if (force > 0) l = Math.min(2, force);
        if (!main) l = ref && d < 200 ? l : view.level === 1 ? Math.max(l, d < 25 ? 0 : 1) : i < 3 && e < 45 ? 1 : 2;
        const ii = BASE[i] | (i << 8),
          R = ranges[i][l][dec];
        const far = l === 2,
          here = !main || dec || !farOn || far === (mode === 3);
        if (here && R[1] && !(dec && !ref && e > (l === 2 ? 220 : 320))) {
          /*bk:if%20(apart%20%26%26%20mode%20%3D%3D%3D%203%20%26%26%20main)%20%7B%20pass.setPipeline(i%20%3C%3D%201%20%3F%20pipes%5B0%5D.pipe%20%3A%20farD.pipe)%3B%20%7D%20if%20(!main%20%7C%7C%20grp%20%3C%200)%20pass.drawIndexed(R%5B1%5D%2C%201%2C%20R%5B0%5D%2C%200%2C%20ii)%3B*/ const __on =
            __rg && main && !dec && i > 1;
          if (__on) __rg.draw(pass, R, ii, far);
          else if (apart && mode === 3 && main) {
            pass.setPipeline(i <= 1 ? pipes[0].pipe : farD.pipe);
          }
          if (__on) {
          } else if (!main || grp < 0) pass.drawIndexed(R[1], 1, R[0], 0, ii); /*kb*/
          else
            for (let j = 0; j < R[2].length; j++) {
              const S = R[2][j],
                D = pipes[GROUPOFF(i) + j];
              if (S[1] && D.pipe) {
                pass.setPipeline(apart && i === 1 && j === IRON ? pipes[0].pipe : D.pipe);
                pass.setBindGroup(1, G.bindGroup);
                pass.drawIndexed(S[1], 1, R[0] + S[0], 0, ii);
              }
            }
        }
        if (!dec && (mode !== 3) === (!farOn || !main || !far) && i === cloth.carrier) {
          /*bk:if%20(apart%20%26%26%20mode%20%3D%3D%3D%203%20%26%26%20main)%20pass.setPipeline(farD.pipe)%3B%20if%20(main%20%26%26%20grp%20%3E%3D%200)%20pass.setPipeline(pipes%5BGROUPOFF(2)%20%2B%20CLOTHG%5D.pipe)%3B%20pass.drawIndexed(crange%5B1%5D%2C%201%2C%20crange%5B0%5D%2C%200%2C%20ii%20%7C%204096)%3B*/ if (
            __rg &&
            main
          )
            __rg.flap(pass, crange, ii, far);
          else {
            if (apart && mode === 3 && main) pass.setPipeline(farD.pipe);
            if (main && grp >= 0) pass.setPipeline(pipes[GROUPOFF(2) + CLOTHG].pipe);
            pass.drawIndexed(crange[1], 1, crange[0], 0, ii | 4096);
          } /*kb*/
        }
      }
    };
    const common = {
      label: 'train',
      topology: 'triangle-list',
      cullMode: 'back',
      layer: 'opaque',
      vertexBuffers: [VLAYOUT],
      castsStaticShadow: false,
    };
    const G = group(bind.layout, bind.entries),
      made = [];
    let G1;
    const addD = (desc) => {
      const h = ctx.addDrawable(desc);
      made.push(h);
      return h;
    };
    const apart = !!(split && opt.groups && libApart(opt.env, opt.dbg)),
      IRON = GROUPS.cars.findIndex((g) => g.name === 'iron');
    let farD = null;
    /*bk:const%20pipes%20%3D%20split%20%26%26%20opt.groups%20%3F%20opt.groups.map((%7B%20g%2C%20loco%2C%20lib%3A%20code%2C%20twin%20%7D)%20%3D%3E%20twin%20!%3D%3D%20undefined%20%3F%20made%5Btwin%5D%20%3A%20addD(%7B%20...common%2C%20code%3A%20trainShader(A3%2C%20loco%20%3F%20'loco'%20%3A%20'cars'%2C%20%7B%20...opt%2C%20lib%3A%20code%2C%20group%3A%20g%2C%20canvas%3A%20g.name%20%3D%3D%3D%20'cloth'%20%3F%20opt.canvas%20%3A%20''%20%7D)%2C%20castsDynamicShadow%3A%20false%2C%20...G%2C%20draw%3A%20()%20%3D%3E%20%7B%7D%20%7D))%20%3A%20null%3B*/ const __rg =
      split && opt.groups
        ? __regroup({
            ctx,
            opt,
            par,
            apart,
            farOn,
            lib,
            types: TYPES,
            trainShader,
            A3,
            addD,
            common,
            G,
            stride: VSTRIDE,
            groupMesh,
            carrier: cloth.carrier,
            flapMesh: cloth.mesh,
            wgsl: bind.wgsl,
            loco: () =>
              opt.groups
                .filter((x) => x.loco)
                .map(({ g, loco, lib: code, twin }) =>
                  twin !== undefined
                    ? made[twin]
                    : addD({
                        ...common,
                        code: trainShader(A3, loco ? 'loco' : 'cars', {
                          ...opt,
                          lib: code,
                          group: g,
                          canvas: g.name === 'cloth' ? opt.canvas : '',
                        }),
                        castsDynamicShadow: false,
                        ...G,
                        draw: () => {},
                      }),
                ),
          })
        : null;
    const pipes = __rg
      ? __rg.pipes
      : split && opt.groups
        ? opt.groups.map(({ g, loco, lib: code, twin }) =>
            twin !== undefined
              ? made[twin]
              : addD({
                  ...common,
                  code: trainShader(A3, loco ? 'loco' : 'cars', {
                    ...opt,
                    lib: code,
                    group: g,
                    canvas: g.name === 'cloth' ? opt.canvas : '',
                  }),
                  castsDynamicShadow: false,
                  ...G,
                  draw: () => {},
                }),
          )
        : null; /*kb*/
    //
    if (pipes)
      addD({
        ...common,
        code: trainShader(A3, 'shadow', opt),
        castsDynamicShadow: true,
        ...G,
        draw: (p, v) => {
          /*bk:if%20(pipes.every(q%20%3D%3E%20q.pipe))%20draw(p%2C%20v%2C%202%2C%200)%3B*/ if (
            pipes.every((q) => q.pipe)
          ) {
            draw(p, v, 2, 0);
            if (__rg && v.kind === 'main') draw(p, v, 3);
          } /*kb*/ else if (v.kind !== 'main') draw(p, v, 2, 0);
        },
      });
    if (split) {
      if (!opt.groups) {
        addD({
          ...common,
          code: trainShader(A3, 'loco', { ...opt, lib: opt.libLoco, canvas: '' }),
          castsDynamicShadow: false,
          ...G,
          draw: (p, v) => draw(p, v, 0),
        });
        addD({
          ...common,
          code: trainShader(A3, 'cars', opt),
          castsDynamicShadow: true,
          ...G,
          draw: (p, v) => draw(p, v, 2),
        });
      }
      /*bk:if%20(farOn)%20farD%20%3D%20addD(*/ if (farOn && !__rg)
        farD = addD(
          /*kb*/ {
            ...common,
            code: trainShader(A3, 'far', opt),
            castsDynamicShadow: false,
            ...G,
            draw: (p, v) => {
              if (!apart || pipes[0].pipe) draw(p, v, 3);
            },
          },
        );
    } else
      addD({
        ...common,
        code: trainShader(A3, 'body', opt),
        castsDynamicShadow: true,
        ...G,
        draw: (p, v) => draw(p, v, 0),
      });
    addD({
      ...common,
      code: trainShader(A3, 'decal'),
      castsDynamicShadow: false,
      ...(G1 = haulDecalGroup(group)),
      draw: (p, v) => draw(p, v, 1),
    });
    if (ahead) {
      fitted = ctx.afterPhysics.then(() => {
        const f = fit();
        early = null;
        return f;
      });
      fitted.catch(() => {});
      await ctx.afterPhysics;
      if (!ctx.train) {
        for (const h of made) h.hidden = true;
        rigBuf.destroy();
        for (const r of res) r.destroy();
        return { bakeInput: () => ({ meshes: [], probes: [] }) };
      }
      await join();
      count = Math.min(nv, rig.nv ?? nv);
      if (rebind) {
        //
        const b = rig.gpuBuffer(),
          again = (g, be) =>
            dev.createBindGroup({
              layout: g.bindGroupLayout,
              entries: [
                ...list.map(([binding, , , resource]) => ({ binding, resource: binding ? resource : { buffer: b } })),
                ...be,
              ],
            });
        const g0 = again(G, bind.entries),
          g1 = again(G1, haulDecalEntries());
        for (const h of made) h.bindGroup = h.bindGroup === G1.bindGroup ? g1 : g0;
        G.bindGroup = g0;
        lc?.rebind?.(b);
      }
    }
    const meshes = await fitted;
    await haulCheck(meshes, cloth, { G, made, list, bind, keep, rigBuf: rebind ? rig.gpuBuffer() : null });
    meshes.forEach((t, i) => t[0].deck.slice(0, 3).forEach((d, k) => vdat.set([...d, 1], i * VS + 36 + k * 4)));
    dev.queue.writeBuffer(vbuf, 0, vdat);
    const breathing = breathe
      ? TYPES.map((T, i) => i).filter((i) => TYPES[i].look === 'canvas' && i < (rig.nv ?? nv))
      : [];
    const gain = par('trainbreath', 1.3);
    let nvx = cloth.mesh.nv,
      nix = cloth.mesh.idx.n;
    for (const t of meshes)
      for (const m of t)
        for (const g of [m.mesh, m.decals]) {
          nvx += g.nv;
          nix += g.idx.n;
        }
    const vb = new Uint8Array(nvx * VSTRIDE),
      ib = new Uint32Array(nix);
    let vo = 0,
      io = 0;
    const put = (g) => {
      vb.set(g.packed, vo * VSTRIDE);
      for (let i = 0; i < g.idx.n; i++) ib[io + i] = g.idx.a[i] + vo;
      const r = [io, g.idx.n];
      vo += g.nv;
      io += g.idx.n;
      return r;
    };
    crange = put(cloth.mesh);
    ranges = meshes.map((t, v) =>
      t.map((m) => {
        const g =
          split && opt.groups
            ? /*bk:groupMesh(m.mesh%2C%20v)*/ (__rg ? __rg.group : groupMesh)(m.mesh, v) /*kb*/
            : null;
        return [[...put(m.mesh), g], put(m.decals)];
      }),
    );
    vvb = buf(vb, U.VERTEX);
    vib = buf(ib, U.INDEX);
    function update(t, fr) {
      const pt = fr?.prevT ?? t;
      rig.update(t, pt);
      t2lFrame(fr, rig);
      for (const h of hero) h.update?.(t, pt);
      for (let i = 0; i < count; i++) centers[i] = rig.apply(i, t, TYPES[i].center);
      for (const i of breathing) {
        const o = i * VS;
        vdat[o + 19] = t;
        vdat[o + 23] = pt;
        shared.driveAt(i, t, vdat, o + 48);
        shared.driveAt(i, pt, vdat, o + 60);
        vdat[o + 59] *= gain;
        vdat[o + 71] *= gain;
        dev.queue.writeBuffer(vbuf, o * 4, vdat, o, VS);
      }
      if (cloth.update(t, pt) || !vdat[nv * VS + 3]) {
        dev.queue.writeBuffer(cbuf, 0, cloth.data);
        vdat.set(cloth.shade, nv * VS);
        dev.queue.writeBuffer(vbuf, nv * VS * 4, vdat, nv * VS, 84);
      }
    }
    update(0, { prevT: 0 });
    //
    ctx.train.flapAt = () => cloth.centre(rig, rig.t);
    return {
      update,
      rig,
      prepare: lc ? (e) => lc.run(e) : undefined,
      info: {
        driver,
        cloth: cloth.live,
        smoothCloth: cloth.smooth,
        breathe: breathing.length > 0,
        materials: !!opt.lib,
        light: light ? `${light.lit ? 'bounce' : 'plain'}${lc ? '+cache' : ''}` : 'own',
        volumes: !!sec,
        ms: performance.now() - t0,
        tris: [0, 1, 2].map((l) => meshes.reduce((a, m) => a + m[l].mesh.idx.n / 3, 0)),
      },
      traceInput: traceSource({
        meshes,
        types: TYPES,
        rig,
        order,
        cloth,
        albedo: lib?.ALBEDO,
        camAt: (t) => shots?.shotCamera?.(t, ctx.train)?.position,
      }),
      bakeInput: () => ({ meshes: [], probes: [] }),
      dispose() {
        rig.dispose();
        if (ctx.train.rig === rig) delete ctx.train.rig;
        for (const r of res) r.destroy();
      },
    };
  },
};
const GROUPOFF = (i) => (i ? GROUPS.loco.length : 0);
const CLOTHG = GROUPS.cars.findIndex((g) => g.name === 'cloth');
//
const LOD_D = [
  [60, 200],
  [35, 150],
  [40, 140],
  [26, 120],
];
haulLod(LOD_D);
haulLiteTable(LOD_D);

function decalTexture(dev, atl) {
  const levels = Math.log2(atl.W) - 3,
    tex = dev.createTexture({
      size: [atl.W, atl.H],
      format: 'rgba8unorm',
      mipLevelCount: levels,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
  let c = atl.canvas,
    w = atl.W,
    h = atl.H;
  for (let l = 0; l < levels; l++) {
    dev.queue.copyExternalImageToTexture({ source: c }, { texture: tex, mipLevel: l }, [w, h]);
    w >>= 1;
    h >>= 1;
    const n = new OffscreenCanvas(w, h),
      g = n.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(c, 0, 0, w, h);
    c = n;
  }
  return tex;
}
