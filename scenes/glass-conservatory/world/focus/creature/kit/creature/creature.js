import { P, POSE_N } from '../core.js';
import { WINGS } from './source.js';
import { anatomy, solve, REC, HDR } from './skeleton.js';
import { wingRig, bloomOf } from './wingrig.js';
import { HVERT, HFRAG, HSHADE } from './hero-wgsl.js';
import { makeBlur, sweepJob, EXPO } from './blur.js';
import { buildMesh, parseMesh } from './mesh.js';
import { fullscreenPipeline, tex, mipGenerator } from '../../../../../engine/gpu.js';
import { later, take } from '../../../../../fast/cpu/early.js';
import { startBody, takeBody, bodyStarted, dropBody } from '../../../../../fast/cpu/visit.js';

const PACK = `
@group(0) @binding(0) var sm: sampler;
@group(0) @binding(1) var a: texture_2d<f32>;
@group(0) @binding(2) var b: texture_2d<f32>;
@fragment fn fsA(i: FSOut) -> @location(0) vec4f {
  return vec4f(textureSampleLevel(a, sm, i.uv, 0.).rgb, textureSampleLevel(b, sm, i.uv, 0.).g);
}

fn pkG(uv: vec2f) -> f32 { return textureSampleLevel(b, sm, uv, 0.).g; }
@fragment fn fsC(i: FSOut) -> @location(0) vec4f {
  let c = textureSampleLevel(a, sm, i.uv, 0.).rgb; let g = pkG(i.uv);
  let px = 1. / vec2f(textureDimensions(b)); let R = f32(textureDimensions(b).x) / 2032.;
  var fill = g; var at = i.uv;
  for (var k = 0; k < 6; k++) {
    let an = f32(k) * .5236; let d = vec2f(cos(an), sin(an)) * px * R;
    var p = .0; var m = .0; var pa = i.uv;
    for (var j = 1; j <= 4; j++) {
      let o = d * (f32(j) * 3.5); let u = pkG(i.uv + o); if (u > p) { p = u; pa = i.uv + o; }
      m = max(m, pkG(i.uv - o));
    }
    let f = min(p, m); if (f > fill) { fill = f; at = pa; }
  }
  let lift = max(fill - g, .0) * .55;
  let cc = textureSampleLevel(a, sm, at, 0.).rgb;
  return vec4f(mix(c, max(c, cc), saturate(lift / max(fill - g, .01)) * step(.01, lift)), g + lift);
}
@fragment fn fsB(i: FSOut) -> @location(0) vec4f { let uv = vec2f(i.uv.x, fract(i.uv.y * 2.));
  return select(textureSampleLevel(b, sm, uv, 0.), textureSampleLevel(a, sm, uv, 0.), i.uv.y < .5);
}`;

async function get(base, f) {
  const r = await fetch(new URL(f, base));
  if (!r.ok) throw new Error('missing ' + f);
  return r;
}
const load = (W, base) => take('crt:' + base.href + W.files?.mesh, () => load0(W, base));

export async function creaturesAhead(engine, list) {
  if (list.length !== 1 || !WINGS[list[0].species] || WINGS[list[0].species].inline || TRIM[list[0].species]) return;
  const id = list[0].species,
    W = WINGS[id],
    base = new URL('../../../../../assets/focus/creature/', import.meta.url);
  let mesh = null;
  if (bodyStarted(id)) return;
  dropBody();
  later('crt:' + base.href + W.files?.mesh, () =>
    load0(W, base, (p) => {
      mesh = p;
    }),
  );
  if (!mesh) return;
  mesh.catch(() => {});
  let wing = null;
  if (id === 'swallowtail' && engine.options?.tune?.j8 !== 0) {
    const w8 = await import('../../../../j8/wing/index.js');
    if (w8.wants(engine, list)) wing = w8.wingJob;
  }
  const bytes = Promise.all([mesh, wing ? get(base, W.files.data).then((r) => r.blob()) : null]).then(
    ([buf, blob]) => ({ buf, blob }),
  );
  bytes.catch(() => {});
  startBody(id, wing, bytes);
}
async function load0(W, base, onMesh) {
  if (W.inline) return W.inline();
  const img = async (f, cs) =>
    createImageBitmap(await (await get(base, f)).blob(), { colorSpaceConversion: cs, premultiplyAlpha: 'none' });
  const tops = [img(W.files.top, 'default'), img(W.files.under, 'default'), img(W.files.data, 'none')],
    buf = get(base, W.files.mesh).then((r) => r.arrayBuffer());
  onMesh?.(buf);
  const [top, under, data, mesh] = await Promise.all([...tops, buf]);
  return { top, under, data, mesh };
}

function packer(d) {
  const U = GPUTextureUsage,
    mip = mipGenerator(d),
    sm = d.createSampler({ minFilter: 'linear', magFilter: 'linear' });
  const FA = 'rgba8unorm-srgb',
    FB = 'rgba8unorm';
  const pa = fullscreenPipeline(d, PACK, FA, { entry: 'fsA', label: 'creaturePackA' }),
    pc = fullscreenPipeline(d, PACK, FA, { entry: 'fsC', label: 'creaturePackC' }),
    pb = fullscreenPipeline(d, PACK, FB, { entry: 'fsB', label: 'creaturePackB' });
  const tmp = [];
  const up = (b, f) => {
    const t = tex(d, b.width, b.height, f, U.TEXTURE_BINDING | U.COPY_DST | U.RENDER_ATTACHMENT);
    d.queue.copyExternalImageToTexture({ source: b }, { texture: t }, [b.width, b.height]);
    tmp.push(t);
    return t;
  };
  return {
    pack(src, soften) {
      const w = Math.min(src.top.width, 4096),
        h = Math.min(src.top.height, 2048),
        e = d.createCommandEncoder();
      const one = (pipe, f, H, a, b) => {
        const t = tex(d, w, H, f, U.RENDER_ATTACHMENT | U.TEXTURE_BINDING, {
          mips: Math.floor(Math.log2(Math.max(w, H))) + 1,
          label: 'creature',
        });
        const bg = d.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [sm, a.createView(), b.createView()].map((resource, binding) => ({ binding, resource })),
        });
        const p = e.beginRenderPass({
          colorAttachments: [{ view: t.createView({ mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' }],
        });
        p.setPipeline(pipe);
        p.setBindGroup(0, bg);
        p.draw(3);
        p.end();
        return t;
      };
      const dat = up(src.data, FB),
        t0 = one(soften ? pc : pa, FA, h, up(src.top, FA), dat),
        t1 = one(pb, FB, h * 2, up(src.under, FB), dat);
      d.queue.submit([e.finish()]);
      mip(t0, FA);
      mip(t1, FB);
      return { t0, t1 };
    },
    done() {
      d.queue.onSubmittedWorkDone().then(() => tmp.forEach((t) => t.destroy()));
    },
  };
}

const TRIM = { morpho: [0.6, 0.45], julia: [0.8, 0.85] };
function tuneBody(W, id) {
  if (!TRIM[id]) return W;
  const [k, sat] = TRIM[id] || [1, 1],
    B = { ...W.body };
  const f = (c, kk = k) => {
    const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    return c.map((v) => Math.max(0, l + (v - l) * sat) * kk);
  };
  for (const q of ['thorax', 'abdomen', 'belly', 'mark']) B[q] = f(B[q]);
  if (id === 'julia') B.abdomen = f(W.body.abdomen, 0.55).map((v, i) => v * [1, 0.9, 1.6][i]);
  if (id === 'morpho')
    Object.assign(B, { thorax: [0.028, 0.025, 0.023], abdomen: [0.03, 0.026, 0.024], belly: [0.034, 0.03, 0.027] });
  B.leg = f(B.leg, { morpho: 0.18, julia: 0.7 }[id] ?? 1);
  return { ...W, body: B };
}

function show(o, n) {
  o.instCount = n;
  o.visible = o.dynShadow = n > 0;
}

export async function makeCreatures(engine, list, opts = {}) {
  if (opts.j8wing !== false && list[0]?.species === 'swallowtail' && engine.options?.tune?.j8 !== 0) {
    const w8 = await import('../../../../j8/wing/index.js');
    if (w8.wants(engine, list)) {
      const c = await w8.withWing(engine, list, opts, makeCreatures);
      if (c) return c;
    }
  }
  const base = opts.assets
    ? new URL(String(opts.assets).replace(/\/?$/, '/'), location.href)
    : new URL('../../../../../assets/focus/creature/', import.meta.url);
  const t0 = performance.now(),
    d = engine.device,
    r = engine.renderer;
  const ids = [...new Set(list.map((c) => c.species))];
  const srcs = await Promise.all(
    ids.map((id) => {
      if (!WINGS[id]) throw new Error('no wings for ' + id);
      return load(WINGS[id], base);
    }),
  );
  const made = opts.made || (!opts.assets && ids.length === 1 ? await takeBody(ids[0], false) : null);
  const pk = packer(d),
    groups = [],
    who = [],
    objects = [],
    stats = { tris: {} };
  ids.forEach((id, gi) => {
    const W = tuneBody(WINGS[id], id),
      S = anatomy(id, W),
      M = parseMesh(srcs[gi].mesh),
      T = pk.pack(srcs[gi], id === 'morpho' && !W.inline);
    const members = [];
    list.forEach((c, i) => c.species === id && members.push(i));
    const N = members.length,
      B = W.body;
    const ext = (w, a, b) => {
      let lo = 9,
        hi = -9;
      for (let k = w.verts[0] * 3; k < (w.verts[0] + w.verts[1]) * 3; k += 3)
        if (M.v[k] > a && M.v[k] < b) {
          hi = Math.max(hi, M.v[k + 1]);
          lo = Math.min(lo, M.v[k + 1]);
        }
      return hi > lo ? [lo, hi] : [-0.2, 0.2];
    };
    const fe = ext(W.fore, 0.4, 0.6),
      he = ext(W.hind, 0.2, 0.35);
    const lead = fe[1],
      trail = Math.min(he[0], fe[0] - 0.1),
      chord = Math.min(0.7, Math.max(0.25, fe[1] - fe[0]));
    const { box, rect } = W.fore;
    S.uvk = (rect[2] - rect[0]) / (box[2] - box[0]);
    const G = { S, N, T, lods: [], members };
    if (S.L.hero) {
      S.rig = wingRig(W, M, S.hinge);
      S.bloom = bloomOf(opts.bloom);
    }
    const lg = S.rig?.g;
    for (const hi of [true, false]) {
      const m = made ? (hi ? made.hi : made.lo) : buildMesh(S, W, M, hi),
        buf = new Float32Array((N + N * 2 * REC) * 16);
      stats.tris[id + (hi ? '' : '-far')] = m.tris;
      const obj = engine.addObject({
        name: `creature-${id}${hi ? '' : '-far'}`,
        geometry: m.geometry,
        instances: buf,
        instanceCount: N,
        dynShadow: true,
        castShadow: false,
        noGI: true,
        dynamic: true,
        noLod: true,
        noCull: true,
        bounds: opts.bounds || { center: [0, 3, -4], radius: 60 },
        material: {
          kind: 'custom',
          name: 'creature',
          wgsl: HFRAG,
          vertexWgsl: HVERT,
          shadeWgsl: HSHADE,
          doubleSided: true,
          noMerge: true,
          translucentShadow: false,
          tex0: T.t0,
          tex1: T.t1,
          params: [
            N,
            W.iridescence ?? 0,
            lg ? (W.tScale ?? 0.45 * (W.translucency ?? 0.7)) : (W.translucency ?? 0.5),
            lg ? 0.7 : 0.55,
            S.front,
            S.neck,
            S.waist,
            S.tail,
            ...(lg
              ? [lg.x0, lg.y0, lg.dx, lg.dy]
              : [
                  { stripe: 1, dots: 2 }[B.pattern] || 0,
                  S.g,
                  { morpho: 0, swallowtail: 1, julia: 2 }[id] ?? 3,
                  hi ? 0 : 1,
                ]),
            lead,
            trail,
            chord,
            S.uvk,
          ],
          params2: [...B.thorax, B.belly[0], ...B.mark, B.belly[1], ...B.abdomen, B.belly[2], ...B.leg, 1],
        },
      });
      show(obj, 0);
      objects.push(obj);
      G.lods.push({ obj, buf, n: 0 });
    }
    for (const i of members) {
      const sd = list[i].seed ?? i * 0.618;
      who[i] = {
        G,
        hero: !!list[i].hero,
        calm: list[i].hero === false ? 1 : 0,
        seed: Math.abs(sd) % 1 || Math.abs(Math.sin(sd * 12.9898) * 43758.5453) % 1,
        on: false,
        rec: new Float32Array(REC * 32),
        X: new Float32Array(16),
        last: null,
      };
    }
    groups.push(G);
  });
  pk.done();
  const blur = opts.blur !== 0 && groups.some((G) => G.S.rig) ? makeBlur(r, { fullscreenPipeline, tex }) : null;
  const X2 = new Float32Array(16);
  function update(i, pose, prevPose) {
    const c = who[i];
    if (!c) return;
    c.on = pose[P.visible] > 0.5;
    if (!c.on) return;
    const S = c.G.S,
      cur = c.rec.subarray(0, REC * 16),
      old = c.rec.subarray(REC * 16);
    const sc = solve(S, pose, cur, c.X);
    cur.set(c.X.subarray(0, 12), 32);
    c.X[12] = 0;
    c.X[13] = pose[P.seed] || c.seed;
    c.X[14] = sc;
    c.X[15] = c.calm;
    if (!prevPose || prevPose === pose) old.set(cur);
    else {
      solve(S, prevPose, old, X2);
      old.set(X2.subarray(0, 12), 32);
      c.moved = true;
      return;
    }
    c.moved = false;
  }
  let cam0 = null;
  const expo = opts.blur ?? EXPO;
  function flush(cam) {
    cam = cam || cam0;
    cam0 = cam;
    let f,
      ty = 0,
      k = 0;
    if (cam?.position && cam.target) {
      f = cam.target.map((v, j) => v - cam.position[j]);
      const l = Math.hypot(...f) || 1;
      f = f.map((v) => v / l);
      const a = Math.tan((cam.fovY || 0.7) / 2),
        asp = (r.w || 16) / (r.h || 9);
      ty = Math.hypot(a * asp, a);
      k = (2 * a) / (r.h || 1080);
    }
    let job = null;
    for (const G of groups) {
      for (const L of G.lods) L.n = 0;
      for (const i of G.members) {
        const c = who[i];
        if (!c.on) continue;
        let far = false;
        if (f) {
          const dx = c.X[3] - cam.position[0],
            dy = c.X[7] - cam.position[1],
            dz = c.X[11] - cam.position[2],
            R = c.X[14];
          const z = dx * f[0] + dy * f[1] + dz * f[2],
            dist = Math.hypot(dx, dy, dz),
            pad = 0.3 + R * 1.5;
          if (z < -pad || Math.sqrt(Math.max(0, dist * dist - z * z)) > z * ty + pad * Math.sqrt(1 + ty * ty)) continue;
          far = (dist * k) / R > (c.hero ? 0.03 : 0.016);
        }
        const L = G.lods[far ? 1 : 0];
        if (G.S.rig) {
          const j =
            blur && !job && !far && c.moved
              ? sweepJob(G.S, c.rec, r.temporal?.dt > 0 ? Math.min(r.temporal.dt, 1 / 30) : 1 / 60, expo)
              : null;
          if (j) job = j;
          c.X[12] = j ? j.amount : 0;
        }
        L.buf.set(c.X, L.n * 16);
        L.buf.set(c.rec, (G.N + L.n * 2 * REC) * 16);
        L.n++;
      }
      for (const L of G.lods) {
        show(L.obj, L.n);
        if (!L.n) continue;
        d.queue.writeBuffer(L.obj.instBuf, 0, L.buf, 0, L.n * 16);
        d.queue.writeBuffer(L.obj.instBuf, G.N * 64, L.buf, G.N * 16, L.n * 2 * REC * 16);
      }
    }
    blur?.set(job);
  }
  function dispose() {
    blur?.dispose();
    for (const o of objects) {
      const j = r.objects.indexOf(o);
      if (j >= 0) r.objects.splice(j, 1);
      for (const q of ['vb', 'ib', 'instBuf', 'mbuf']) o[q].destroy();
    }
    for (const G of groups) {
      G.T.t0.destroy();
      G.T.t1.destroy();
    }
    objects.length = groups.length = who.length = 0;
  }
  stats.ms = performance.now() - t0;
  return { update, flush, objects, dispose, stats };
}
