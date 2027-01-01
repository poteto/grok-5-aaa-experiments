import { toRoom, dirToRoom } from '../room.js';
import { inside } from '../core/build.js';
import { plan, compile, create, guarded, quality } from './stream.js';
import { patch, opaqueOnly } from './patch.js';
import { sampleCode } from './sample.js';
import * as WOOD from './wood.js';
import * as MORE from './more.js';

export const FAMILIES = [
  { re: /^floor:/, detail: 'floor', kind: 0 },
  { re: /^wood:pews/, detail: 'paint', kind: 1 },
  ...MORE.FAMILIES,
];

const COST = [
  [-1, -0.35],
  [0, 0],
  [0.5, 0.5],
  [1, 0.75],
];

const LIGHT = ['water', 'harbour'];
export const details = () => ({ floor: WOOD.FLOOR, paint: WOOD.PAINT, ...MORE.DETAILS });

export function begin(ctx, desc, cutout) {
  const opt = ctx.options?.interior?.pages;
  if (opt === false || opt === 0) return null;
  const dev = ctx.device;
  if (dev.limits.maxBindGroups < 4 || dev.limits.maxStorageBuffersPerShaderStage < 5) return null;
  try {
    const plain = cutout ? desc.code : opaqueOnly(desc.code),
      code = patch(plain, sampleCode());
    if (!code) return null;
    const pipes = compile(dev, details(), undefined, Object.keys(MORE.DETAILS));
    const buffers = [
      ...desc.buffers,
      { arrayStride: 4, attributes: [{ shaderLocation: 6, offset: 0, format: 'uint32' }] },
    ];
    const draw = { ...desc, code, fallbackCode: desc.code, layouts: [...desc.layouts, pipes.layout], buffers };
    const main = ctx.pipeline(draw);
    main.catch(() => {});
    return { pipes, main, draw, opt: typeof opt === 'object' ? opt : {} };
  } catch (e) {
    ctx.warn('pages: ' + (e.message || e));
    return null;
  }
}

export function viewOf(cam, aspect, height) {
  const tanY = cam.tanY ?? Math.tan((cam.fov ?? (cam.fovY * Math.PI) / 180) / 2);
  let f = cam.fwd,
    r = cam.right,
    u = cam.up;
  if (!f) {
    const d = cam.target.map((x, i) => x - cam.position[i]),
      l = Math.hypot(...d);
    f = d.map((x) => x / l);
    const c = [-f[2], 0, f[0]],
      cl = Math.hypot(...c) || 1;
    r = c.map((x) => x / cl);
    u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  }
  const v = {
    eye: toRoom(Array.from(cam.position)),
    f: dirToRoom(Array.from(f)),
    r: dirToRoom(Array.from(r)),
    u: dirToRoom(Array.from(u)),
    tanX: cam.tanX ?? tanY * aspect,
    tanY,
    height,
  };
  v.id = [...v.eye, ...v.f, ...v.u, v.tanX, tanY, height].map((x) => x.toFixed(5)).join();
  return v;
}

export function collect(scene, draws, byMat, nV) {
  const groups = [];
  for (const d of draws) {
    const M = scene.materials[d.mat],
      F = FAMILIES.find((f) => f.re.test(M.key || ''));
    if (!F || M.repeat || M.kind === 'cutout') continue;
    const list = byMat.get(d.mat * 2 + d.floor);
    const g = {
      key: M.key,
      kind: F.kind,
      detail: F.detail,
      keep: F.keep ?? 1,
      opts: F.opts,
      mat: d.mat,
      draw: d,
      meshes: list.map((e) => e.m),
      list,
    };
    groups.push(g);
  }
  groups.sort((a, b) => (a.kind > 1) - (b.kind > 1));
  return { groups, nV, P: groups.length ? plan(groups) : null };
}

export async function attach(ctx, B, C, geo) {
  let { loaded, IB } = geo;
  const { vb, ib, count } = geo;
  if (!B || !C?.P) return null;
  let S = null;
  try {
    const P = C.P;
    if (P.groups.some((g) => !loaded[g.mat])) return null;
    for (const g of P.groups) g.set = loaded[g.mat];
    const ids = new Uint32Array(C.nV);
    for (const g of P.groups) {
      let i = g.draw.range[0];
      g.list.forEach((e, k) => {
        const { owner, charts } = g.owners[k];
        for (let j = 0; j < e.m.I.length; j++, i++) {
          const c = owner[e.m.I[j]];
          if (c >= 0) ids[IB[i]] = charts[c].gid + 1;
        }
      });
      g.list = g.meshes = g.owners = null;
    }
    loaded = IB = geo = null;
    const [pipes, r] = await Promise.all([B.pipes, B.main]);
    if (!r?.pipeline) return null;
    const g = guarded(ctx.device, () =>
      create(ctx.device, P, pipes, { ids, vb, ib, count }, { ...quality(0.5), ...B.opt }),
    );
    S = g.v;
    const err = await g.err;
    if (err) throw new Error(err.message);
    const w = wrap(ctx, S, B.draw, r);
    w.ids = ids;
    if (B.opt.q !== undefined) S.apply(B.opt.q);
    ctx.share?.('interiorDetail', w);
    const reg = (globalThis.__vkQuality ||= { list: [] });
    reg.list.push(
      (w.entry = {
        name: 'interior-textures',
        kind: 'texture',
        weight: 1,
        min: -1,
        max: 1,
        cost: COST,
        costAt: { interior: COST },
        shots: ['interior'],
        apply: w.apply,
        hold: w.hold,
        tris: () => 0,
        pages: () => S.stats().used,
      }),
    );
    return w;
  } catch (e) {
    S?.dispose();
    ctx.warn('pages: ' + (e.message || e));
    return null;
  }
}

function wrap(ctx, S, desc, pipelines) {
  const exact = !!ctx.capture;
  let seen = '',
    last = null,
    outH = 0,
    asked = false,
    held = false,
    on = true,
    dead = false;
  const light = (ctx.shots || []).some((s) => LIGHT.includes(s.name));
  const shot = () => (ctx.shots || []).find((s) => s.name === 'interior');
  const view = (cam) => viewOf(cam, ctx.width / ctx.height, outH || ctx.height / 1.25);
  const fail = (e) => {
    if (on) ctx.warn('pages: ' + (e?.message || e));
    on = false;
    S.o.strength = 0;
    S.clear();
  };
  return {
    S,
    desc,
    pipelines,
    prepare(cam, t, f) {
      if (!on || dead || !cam?.position) return;
      if (f?.height) {
        outH = f.height;
        S.o.over = Math.log2(ctx.height / outH);
      }
      held = !!f?.settling;
      if (!inside(toRoom(Array.from(cam.position)))) {
        last = null;
        return;
      }
      const v = view(cam),
        moved = !last || v.id !== last.id;
      const jump = f
        ? !f.continuous
        : !last || Math.hypot(v.eye[0] - last.eye[0], v.eye[1] - last.eye[1], v.eye[2] - last.eye[2]) > 0.5;
      const first = !last;
      last = v;
      if (jump || first || (exact && moved) || (held && (moved || S.busy)))
        return S.prepare(v, !held && ((!!f?.cut && !f.override) || f?.reset === 'camera')).catch(fail);
    },
    update(F, enc, active) {
      if (!on || dead || !enc || F.bake || !F.cam) return;
      try {
        if (!active) {
          const s = shot();
          if (!exact && s && !F.override && F.t < s.t0) {
            if (!asked) asked = S.prefetch(view(ctx.camera(s.t0)));
            const now = (ctx.shots || []).find((x) => F.t >= x.t0 && F.t < x.t1);
            S.warm(enc, LIGHT.includes(now?.name) || (!light && F.t > s.t0 - 3) ? 1 : F.t > s.t0 - 1.5 ? 0.5 : 0);
          } else asked = false;
          return;
        }
        asked = false;
        const v = view(F.cam),
          moved = v.id !== seen;
        seen = v.id;
        S.update(enc, v, F.dt > 0 ? F.dt : 1 / 60, { exact, moved, held });
      } catch (e) {
        fail(e);
      }
    },
    apply(q) {
      if (!on || dead) return;
      S.o.floorShare = (globalThis.__vkQuality?.list || []).some(
        (c) => c?.kind === 'geometry' && c.shots?.includes?.('interior'),
      )
        ? 0.4
        : 1;
      S.apply(q);
    },
    hold(v) {
      S.hold(v);
    },
    readHeight: (...a) => S.readHeight(...a),
    bind(p) {
      p.setBindGroup(3, S.group);
      p.setVertexBuffer(1, S.idB);
    },
    stats: () => (on ? S.stats() : { off: true }),
    dispose() {
      dead = true;
      ctx.share?.('interiorDetail', null);
      const L = globalThis.__vkQuality?.list,
        i = L ? L.indexOf(this.entry) : -1;
      if (i >= 0) L.splice(i, 1);
      this.ids = null;
      S.dispose();
    },
  };
}
