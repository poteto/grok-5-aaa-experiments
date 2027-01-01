import { CHUNK, MAXK, U_FLOATS } from './chunk.js';
import { MAXW, MAXJ } from './solver/wind.js';
import { BED_N } from './sim/scene.js';
import { KINDS, tempAt } from './sim/debris.js';
import { clamp, sstep } from './solver/common.js';
import { sprayGpu } from './spray-render.js';

function toHalf(src, dst) {
  const u = new Uint32Array(src.buffer, src.byteOffset, src.length);
  for (let i = 0; i < src.length; i++) {
    const x = u[i],
      s = (x >>> 16) & 0x8000,
      e = ((x >>> 23) & 255) - 112;
    dst[i] =
      e <= 0
        ? s | (e < -10 ? 0 : (((x & 0x7fffff) | 0x800000) >> (14 - e)) & 0x3ff)
        : e === 143
          ? 0
          : e > 30
            ? s | 0x7bff
            : s | ((e << 10) + ((x & 0x7fffff) >> 13));
  }
  return dst;
}

export const DEBRIS_LOOK_TUNE = { freshLo: 0.8, freshHi: 1.7, minPx: 0.9 };
Object.assign(DEBRIS_LOOK_TUNE, { freshLo: 0.5, freshHi: 2.6, minPx: 1.2 });

const DEBRIS_COMMON = /* wgsl */ `
struct ph_I { a: vec4f /**/, q: vec4f, b: vec4f /**/, r: vec4f /**/, c: vec4f /**/, d: vec4u };
@in ro ph_v: array<vec4f>;
fn ph_rot(q: vec4f, v: vec3f) -> vec3f { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
//
fn ph_fresh(a: vec3f, f: f32, sd: f32) -> vec3f { if (f <= 0.0) { return a; } let l = max(dot(a, vec3f(0.333)), 0.03); return mix(a, vec3f(1.08, 0.98, 0.9) * max(l, 0.06) * mix(${DEBRIS_LOOK_TUNE.freshLo.toFixed(3)}, ${DEBRIS_LOOK_TUNE.freshHi.toFixed(3)}, fract(sd * 5.3)), f); }
fn ph_shape(I: ph_I, l: vec3f, q: vec4f) -> vec3f { let w = ph_rot(q, l * I.a.w); return w * vec3f(1.0 + 0.5 * I.c.w, 1.0 - I.c.w, 1.0 + 0.5 * I.c.w) - vec3f(0, 0.5 * I.c.w * I.a.w, 0); }
`;
const CASTER =
  DEBRIS_COMMON +
  `@in ro ph_c: array<ph_I>;
@vertex fn vsCaster(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> @builtin(position) vec4f {
  let I = ph_c[k]; return casterClip(I.a.xyz + ph_shape(I, ph_v[(I.d.x + min(i, I.d.y - 1u)) * 2u].xyz, I.q)); }`;

const DEBRIS = (hook, ground) =>
  DEBRIS_COMMON +
  /* wgsl */ `
@in ro ph_i: array<ph_I>;
struct ph_O {
  @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) l: vec3f,
  @location(3) cur: vec4f, @location(4) old: vec4f,
  @location(5) @interpolate(flat) k: vec4f, @location(6) @interpolate(flat) q: vec4f, @location(7) e: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) k: u32) -> ph_O {
  let I = ph_i[k]; let A = ph_v[(I.d.x + i) * 2u]; let B = ph_v[(I.d.x + i) * 2u + 1u]; var o: ph_O;
  let w = ph_shape(I, A.xyz, I.q); o.p = I.a.xyz + w; o.n = ph_rot(I.q, B.xyz);
  o.pos = toClip(o.p); o.cur = o.pos;
  o.old = F.pvp * vec4f(I.b.xyz + ph_shape(I, A.xyz, I.r) - F.eye.xyz, 1.0);
  o.l = A.xyz * I.a.w + vec3f(I.c.y * 37.0);
  o.k = vec4f(I.c.x, I.c.y, select(I.b.w, -f32(I.d.z) / 255.0, I.d.z > 0u), I.a.w); o.q = I.q;
  o.e = vec2f(A.w, (w.y) / I.a.w - I.c.z); return o;
}
fn ph_id(k: f32) -> f32 {
  return select(select(select(195.0, 194.0, k == 3.0 || k == 5.0), 193.0, k == 2.0), 192.0, k < 1.5);
}
@fragment fn fs(i: ph_O) -> SurfaceOut {
  let n = normalize(i.n); let k = i.k.x; let sd = i.k.y; let T = max(i.k.z, 0.0); let fresh = max(-i.k.z, 0.0);
  var s = surfacePoint(i.p, n, ph_id(k), SURFACE_ROCK);
  s.occ = mix(0.45, 1.0, smoothstep(-0.1, 0.9, i.e.y)); s.attrs = vec4f(i.e.x, 0.5, sd, 0.0);
  let motion = select(vec4f(0), clipMotion(i.cur, i.old), i.old.w > 0.0);
  ${
    hook
      ? 'let mk = select(select(k, 3.0, k == 5.0), 0.0, k == 6.0); var m = materialDebris(s, mk, T); m.albedo = ph_fresh(m.albedo, fresh, sd); return shadeSurface(s, m, motion);'
      : `  //
  let sc = select(1.3, 5.0, k >= 3.0); let lod = max(log2(s.fp * 1024.0 / sc), 0.0);
  let nl = ph_rot(vec4f(-i.q.xyz, i.q.w), n);
  let bl = pow(abs(nl), vec3f(4.0)) / dot(pow(abs(nl), vec3f(4.0)), vec3f(1));
  let tx = textureSampleLevel(tDet, sRep, i.l.zy / sc, lod) * bl.x + textureSampleLevel(tDet, sRep, i.l.xz / sc + 0.37, lod) * bl.y + textureSampleLevel(tDet, sRep, i.l.xy / sc + 0.71, lod) * bl.z;
  let pert = (textureSampleLevel(tNoise3, sRep, i.l * (1.5 / sc) + 0.3, 0.0).xyz - 0.5) * smoothstep(7.0, 2.0, lod);
  var m = defaultMaterial(normalize(n + pert * 0.9));
  var alb = mix(vec3f(0.06, 0.056, 0.054), vec3f(0.12, 0.108, 0.1), sd);
  if (k < 2.5) { alb = mix(alb, clamp(${ground}, vec3f(0.05), vec3f(0.3)) * (0.65 + 0.6 * sd), 0.6); }
  if (k == 1.0 || k == 2.0) {
    alb *= mix(vec3f(0.85, 0.8, 0.78), vec3f(1.05, 0.9, 0.82), sd);
    if (k == 2.0) { alb = mix(alb, vec3f(0.13, 0.12, 0.11), 0.35); } m.rough = 0.95;
  }
  if (k > 2.5 && k < 5.5) { alb = vec3f(0.04, 0.036, 0.034); m.rough = 0.7; m.spec = 0.045; }
  m.albedo = alb * (0.55 + 1.1 * tx.x + 0.3 * (tx.y - 0.4)) * (1.0 + 0.35 * i.e.x);
  m.albedo = ph_fresh(m.albedo, fresh, sd);
  m.occ = s.occ * mix(0.6, 1.0, sat(tx.x * 2.0));
  if (T > 780.0) {

    let hot = sat((T - 850.0) / 500.0); let cover = select(0.55, 0.2, k == 5.0);
    let open = smoothstep(0.0, 0.25, hot * 1.1 - cover - tx.w * 0.9 + (tx.z - 0.5) * 0.6);
    let far = smoothstep(5.0, 8.0, lod);
    m.emission = blackbody(T) * mix(open, sat(hot * 1.1 - cover * 0.7), far) + blackbody(T - 250.0) * 0.4;
  }
  return shadeSurface(s, m, motion);
`
  }
}`;

const BED = (uses, bake) => /* wgsl */ `
@in ro ph_base: array<vec4f>;
const ph_N = ${BED_N}u;
struct ph_B { @builtin(position) pos: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: f32 };
@vertex fn vs(@builtin(vertex_index) i: u32) -> ph_B {
  let B = ph_base[i]; let uv = (vec2f(f32(i % ph_N), f32(i / ph_N)) + 0.5) / f32(ph_N);
  let xz = ph_u.area.xy + (uv - 0.5) * ph_u.area.z; let d = physicsDeform(xz, F.eye.w);
  let y = max(B.x + d.dh, B.x - B.w + 0.01) - 0.05 * (1.0 - smoothstep(0.0, 0.015, B.w));
  var o: ph_B; o.p = vec3f(xz.x, y, xz.y); o.pos = toClip(o.p); o.n = normalize(vec3f(B.y, 1.0, B.z)); o.c = B.w;
  return o;
}
@fragment fn fs(i: ph_B) -> SurfaceOut {
  let n0 = normalize(i.n); let n1 = physicsDeformNormal(i.p.xz, n0, F.eye.w);
  var s = worldPoint(i.p, n1, distance(i.p, F.eye.xyz) * F.prm.y, vec4f(0)); s.id = ${uses ? '196.0' : '1.0'}; s.kind = SURFACE_GROUND;
  s.n = n1;
  var m = evalMaterial(s); s.id = 196.0;
  ${
    uses
      ? ''
      : `let d = physicsDeform(i.p.xz, F.eye.w); let fp = s.fp; let cover = smoothstep(0.01, 0.1, i.c);
  let l1 = clamp(log2(fp * 1024.0 / 1.3), 0.0, 9.0); let A = textureSampleLevel(tDet, sRep, i.p.xz / 1.3, l1);
  let Bc = textureSampleLevel(tDet, sRep, i.p.xz / 9.0 + 0.3, max(l1 - 2.8, 0.0));
  let e = max(1.5, exp2(l1)) / 1024.0;
  let gx = textureSampleLevel(tDet, sRep, i.p.xz / 1.3 + vec2f(e, 0), l1).y - A.y;
  let gz = textureSampleLevel(tDet, sRep, i.p.xz / 1.3 + vec2f(0, e), l1).y - A.y;
  let det = 1.0 - smoothstep(3.0, 6.5, l1); let rough = (1.0 - 0.85 * d.compaction) * (0.6 + 1.2 * d.disturbance) * det;
  let touched = sat(max(max(d.compaction, d.disturbance), abs(d.dh) * 12.0));
  let ng = normalize(n1 + vec3f(-gx, 0.0, -gz) * 1.8 * rough);
  m.n = normalize(mix(m.n, ng, max(0.45 * cover, touched)));
  let gl = ${bake ? 'clamp(surfaceAlbedo(i.p.xz, 6.0), vec3f(0.04), vec3f(0.35))' : 'm.albedo'};
  let ash = gl * 1.12 * (0.92 + 0.2 * (Bc.z - 0.5) + 0.7 * (A.y - 0.4) * (1.0 - 0.7 * d.compaction));
  var alb = mix(m.albedo, ash, max(0.5 * cover, touched));
  alb *= mix(vec3f(1.0), vec3f(0.7, 0.68, 0.68), d.compaction);
  alb = mix(alb, gl * vec3f(1.45, 1.3, 1.2) * (0.6 + 1.0 * A.x), 0.75 * d.disturbance * (1.0 - d.compaction));
  alb *= 1.0 - 0.15 * d.pad;
  m.albedo = alb; m.rough = mix(mix(m.rough, 0.93, cover), 0.7, d.compaction);
  m.occ = mix(m.occ, clamp(1.0 + d.dh * 2.5, 0.6, 1.0), max(0.5 * cover, touched)); m.emission = vec3f(0);`
  }
  let r = lightSurfaceVis(s, m);
  return surfaceOut(r.rgb, m.ao, vec4f(0), 196.0, m.n, m.albedo, r.a);
}`;

const CAST_CAP = 512;

export function createGpu(E) {
  const { g, device } = E,
    N = BED_N;
  const U = new Float32Array(U_FLOATS),
    UB = g.ubo(U_FLOATS * 4);
  U.set([0, 0, 1, 0, 0.8, 0.6, 5, 1]);
  for (let i = 0; i < MAXW; i++) U[8 + MAXK + i * 16] = 1e5;
  for (let i = 0; i < MAXJ; i++) {
    U[8 + MAXK + MAXW * 16 + i * 12 + 8] = 1e5;
    U[8 + MAXK + MAXW * 16 + i * 12 + 9] = -1e5;
  }
  device.queue.writeBuffer(UB, 0, U);
  const tex = g.tex(N, N, 'rgba16float', {
    layers: MAXK + 1,
    label: 'ph_def',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  g.named.ph_u = UB;
  g.named.ph_def = tex;
  const owned = [UB];
  const st = { visible: 0, casters: 0, show: true };
  let draws = [],
    items = [],
    buf,
    inst,
    uinst,
    cinst,
    cu,
    buckets,
    vb,
    vertsForCaster = 0,
    castList = [],
    castC = [0, 0, 0];
  const bufs = (b) => (owned.push(b), b),
    spray = sprayGpu(E, bufs);
  const VMAX = 1 << 15,
    VB = bufs(g.sbo(VMAX * 32)),
    cbuf = bufs(g.sbo(CAST_CAP * 96));
  E.caster?.({
    name: 'debris',
    wgsl: CASTER,
    bind: { ph_v: VB, ph_c: cbuf },
    draw(rp, f, view) {
      if (!st.casters || !st.show) return;
      if (
        view?.center &&
        Math.hypot(view.center[0] - castC[0], view.center[1] - castC[1], view.center[2] - castC[2]) >
          (view.radius || 1e9) + 60
      )
        return;
      rp.draw(vertsForCaster, st.casters);
    },
  });
  const o1 = new Float32Array(10),
    o2 = new Float32Array(10),
    act = [];
  let cur,
    life,
    recs = [],
    still,
    hold,
    info,
    flag,
    casters = [];
  const THROWN = 1,
    EDGE = 2,
    HOT = 4,
    FAR = 8,
    RIDE = 16,
    LIQ = 32,
    CLOD = 64;
  function where(k, t) {
    const B = recs[k],
      S = B.spans,
      hz = info[k * 4 + 1];
    let from = -Infinity,
      to = Infinity;
    for (let j = S.length - 1; j >= 0; j--) {
      const s = S[j];
      if (t < s.t0) {
        to = s.t0;
        continue;
      }
      const x = (t - s.t0) * hz;
      if (x >= s.n - 1) {
        from = t;
        break;
      }
      const i = Math.min(Math.floor(x), s.n - 1),
        d = s.d,
        a = i * 7,
        b = Math.min(i + 1, s.n - 1) * 7,
        u = x - i;
      o1[0] = d[a] + (d[b] - d[a]) * u;
      o1[1] = d[a + 1] + (d[b + 1] - d[a + 1]) * u;
      o1[2] = d[a + 2] + (d[b + 2] - d[a + 2]) * u;
      return false;
    }
    const it = items[k];
    it.tr.get(it.i, t, still, k * 10);
    hold[k * 2] = from;
    hold[k * 2 + 1] = to;
    return true;
  }
  function upload(R) {
    cur = R;
    spray.upload(R.debris.spray);
    const D = R.deform;
    U.set([
      R.bed ? R.bed.center[0] : 0,
      R.bed ? R.bed.center[1] : 0,
      R.bed ? R.bed.size : 1,
      D ? D.times.length : 0,
      ...R.wind.dir,
      R.wind.speed,
      R.relief ?? 1,
    ]);
    if (D) U.set(D.times, 8);
    R.wind.pack(U.subarray(8 + MAXK));
    device.queue.writeBuffer(UB, 0, U);
    const putRaw = (L, h) =>
      device.queue.writeTexture({ texture: tex.t, origin: [0, 0, L] }, h, { bytesPerRow: N * 8, rowsPerImage: N }, [
        N,
        N,
        1,
      ]);
    let half = null;
    const put = (L, a) => putRaw(L, toHalf(a, half || (half = new Uint16Array(N * N * 4))));
    if (R.bed) {
      if (D?.halfBed) {
        putRaw(0, D.halfBed);
        D.halfBed = null;
      } else {
        const a = new Float32Array(N * N * 4);
        for (let k = 0; k < N * N; k++) a[k * 4] = R.bed.depth[k];
        put(0, a);
      }
    }
    if (D) {
      if (D.halfKeys) {
        D.halfKeys.forEach((h, i) => putRaw(i + 1, h));
        D.halfKeys = null;
      } else D.keys.forEach((k, i) => put(i + 1, k));
      if (R.mode !== 'callback') D.slim?.();
    }
    const L = R.debris.lib.L;
    buckets = [];
    let at = 0;
    const all = new Float32Array(
      Math.max(
        8,
        L.reduce(
          (q, s) =>
            q +
            s.lo.length +
            (s.hi.length === s.lo.length ? 0 : s.hi.length) +
            (s.shadow && s.shadow !== s.lo ? s.shadow.length : 0),
          0,
        ),
      ),
    );
    const addM = (d) => {
      all.set(d, at * 8);
      const b = { first: at, count: d.length / 8, n: 0 };
      at += b.count;
      buckets.push(b);
      return b;
    };
    const map = L.map((s) => {
      const lo = addM(s.lo);
      return {
        lo,
        hi: s.hi.length === s.lo.length ? lo : addM(s.hi),
        sh: !s.adopted ? lo : s.shadow === s.lo ? lo : addM(s.shadow),
      };
    });
    device.queue.writeBuffer(VB, 0, all, 0, Math.min(VMAX * 8, Math.max(8, at * 8)));
    vb = at * 8 > VMAX * 8 ? bufs(g.sbo(all.byteLength, all)) : VB;
    items = R.debris.groups
      .filter((q) => q.drawn)
      .flatMap((q) => q.items)
      .filter((it) => map[it.b.user.shape]?.lo);
    for (const it of items) {
      it.m = map[it.b.user.shape];
      it.kind = KINDS[it.b.user.kind];
      it.landed = it.tr.list[it.i].landed;
    }
    life = new Float64Array(items.length * 2);
    recs = items.map((it, k) => {
      const B = it.tr.list[it.i];
      life[k * 2] = B.t0;
      life[k * 2 + 1] = B.gone;
      return B;
    });
    inst = new Float32Array(Math.max(1, items.length) * 24);
    uinst = new Uint32Array(inst.buffer);
    buf = bufs(g.sbo(inst.byteLength));
    castList = items
      .filter(
        (it) =>
          !it.b.user.far &&
          !it.b.user.crumbles &&
          it.b.radius > (it.b.user.thrown ? 0.16 : 0.12) &&
          it.m.sh.count <= 960 &&
          it.m.sh.first + it.m.sh.count <= VMAX,
      )
      .slice(0, CAST_CAP);
    still = new Float32Array(items.length * 10);
    hold = new Float64Array(items.length * 2).fill(NaN);
    info = new Float64Array(items.length * 4);
    flag = new Uint8Array(items.length);
    act.length = 0;
    const idx = new Map();
    items.forEach((it, k) => {
      const u = it.b.user,
        L = it.landed !== null;
      idx.set(it, k);
      info.set([it.b.radius, it.tr.hz, L ? it.landed : Infinity, it.t0], k * 4);
      flag[k] =
        (u.thrown ? THROWN : 0) |
        (u.edge ? EDGE : 0) |
        (u.temp ? HOT : 0) |
        (u.far && !it.held ? FAR : 0) |
        (it.ride ? RIDE : 0) |
        (it.b.liquid > 0.5 && L ? LIQ : 0) |
        (it.kind === 1 && u.thrown && !u.edge && L ? CLOD : 0);
    });
    casters = Int32Array.from(castList, (it) => idx.get(it));
    vertsForCaster = castList.reduce((m, it) => Math.max(m, it.m.sh.count), 0);
    cinst = new Float32Array(CAST_CAP * 24);
    cu = new Uint32Array(cinst.buffer);
    castC = R.I.perch.position;
  }
  async function ready(R, strict) {
    const mw = E.materials?.wgsl || '',
      hook = /fn\s+materialDebris\s*\(/.test(mw),
      uses = !!E.materials?.usesDeform || /physicsDeform\s*\(/.test(mw);
    const jobs = [],
      bake = /fn\s+surfaceAlbedo\s*\(/.test(E.materials?.bakeWGSL || '');
    const own = () => (
      bake && (E.materials.keepAlbedo = true),
      E.surface(
        'debris',
        E.wgsl(...(bake ? ['surfaceBake', 'physics'] : []), 'light') +
          DEBRIS(false, bake ? 'surfaceAlbedo(ph_u.area.xy, 16.0)' : 'vec3f(0.09)'),
        { cull: 'back' },
      )
    );
    if (items.length)
      jobs.push(
        (hook
          ? E.surface('debris', E.wgsl('material', 'light') + DEBRIS(true, ''), { cull: 'back' }).catch((e) => {
              if (strict) throw e;
              console.warn('physics: materialDebris failed, using own shading', e.message);
              return own();
            })
          : own()
        ).then((pipe) => {
          const bg = pipe.bind({ ph_v: vb, ph_i: buf });
          E.draw({
            stage: 'opaque',
            name: 'debris',
            order: 5,
            draw(rp) {
              if (!st.show || !st.visible) return;
              rp.setPipeline(pipe.pipe);
              rp.setBindGroup(0, bg);
              for (const d of draws) rp.draw(d.count, d.n, 0, d.o);
            },
          });
        }),
      );
    if (R.bed?.raised) {
      const B = R.bed,
        base = new Float32Array(N * N * 4),
        c = B.size / N,
        e = Math.round((3 * N) / 256),
        H = (i, j) => B.height[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)],
        idx = [];
      for (let j = 0; j < N; j++)
        for (let i = 0; i < N; i++) {
          const k = j * N + i;
          base.set(
            [H(i, j), (H(i - e, j) - H(i + e, j)) / (2 * e * c), (H(i, j - e) - H(i, j + e)) / (2 * e * c), B.lift[k]],
            k * 4,
          );
          if (i < N - 1 && j < N - 1 && Math.max(B.lift[k], B.lift[k + 1], B.lift[k + N], B.lift[k + N + 1]) > 0.01)
            idx.push(k, k + N, k + 1, k + 1, k + N, k + N + 1);
        }
      if (idx.length) {
        if (bake) E.materials.keepAlbedo = true;
        const bb = bufs(g.sbo(base.byteLength, base)),
          ib = bufs(g.buf(idx.length * 4, GPUBufferUsage.INDEX, Uint32Array.from(idx)));
        jobs.push(
          E.surface('bed', E.wgsl('material', ...(bake ? ['surfaceBake'] : []), 'physics', 'light') + BED(uses, bake), {
            cull: 'back',
          }).then((pipe) => {
            const bg = pipe.bind({ ph_base: bb });
            E.draw({
              stage: 'opaque',
              name: 'bed',
              order: 4,
              draw(rp) {
                if (!st.show) return;
                rp.setPipeline(pipe.pipe);
                rp.setBindGroup(0, bg);
                rp.setIndexBuffer(ib, 'uint32');
                rp.drawIndexed(idx.length);
              },
            });
          }),
        );
      }
    }
    jobs.push(spray.ready(st, strict));
    await Promise.all(jobs);
  }
  function write(a, ua, o, it, s, T, flat, b, moving) {
    a[o] = o1[0];
    a[o + 1] = o1[1];
    a[o + 2] = o1[2];
    a[o + 3] = s;
    a[o + 4] = o1[3];
    a[o + 5] = o1[4];
    a[o + 6] = o1[5];
    a[o + 7] = o1[6];
    const p = moving ? o2 : o1;
    a[o + 8] = p[0];
    a[o + 9] = p[1];
    a[o + 10] = p[2];
    a[o + 11] = T;
    a[o + 12] = p[3];
    a[o + 13] = p[4];
    a[o + 14] = p[5];
    a[o + 15] = p[6];
    a[o + 16] = it.kind;
    a[o + 17] = it.b.user.seed;
    a[o + 18] = o1[7] * o1[7] + o1[8] * o1[8] + o1[9] * o1[9] > 9 || it.air ? -3 : -0.6;
    a[o + 19] = flat;
    ua[o + 20] = b.first;
    ua[o + 21] = b.count;
    ua[o + 22] = it.fresh | 0;
  }
  function update(f, t) {
    spray.update(f, t);
    if (!items.length) return;
    const cam = f.cam,
      eye = cam.eye,
      fw = cam.f,
      mpp = (2 * cam.ty) / Math.max(f.T?.h || 720, (f.T?.outW ? f.T.outH : 0) * 0.95),
      cone = Math.atan(Math.hypot(cam.tx, cam.ty));
    const prev = f.continuous && f.prevT !== t && Math.abs(f.prevT - t) < 0.25;
    for (const b of buckets) {
      b.n = 0;
    }
    let na = 0;
    const sure = Math.cos(Math.min(3.1, cone + 0.03)) + 1e-9,
      never = Math.cos(Math.min(3.1, cone + 1 + 0.03)) - 1e-9;
    const ex = eye[0],
      ey = eye[1],
      ez = eye[2],
      fx = fw[0],
      fy = fw[1],
      fz = fw[2],
      N_ = items.length,
      minPx = DEBRIS_LOOK_TUNE.minPx;
    for (let k = 0; k < N_; k++) {
      if (!(t >= life[k * 2] && t < life[k * 2 + 1])) continue;
      let x, y, z;
      const rest = (t >= hold[k * 2] && t < hold[k * 2 + 1]) || where(k, t);
      if (rest) {
        x = still[k * 10];
        y = still[k * 10 + 1];
        z = still[k * 10 + 2];
      } else {
        x = o1[0];
        y = o1[1];
        z = o1[2];
      }
      const dx = x - ex,
        dy = y - ey,
        dz = z - ez,
        d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-3;
      const along = (dx * fx + dy * fy + dz * fz) / d;
      if (along < never) continue;
      const r = info[k * 4],
        px = r / (d * mpp),
        F = flag[k],
        land = info[k * 4 + 2];
      const T = F & HOT ? tempAt(items[k], t) : 0;
      let s;
      const glow = T > 900 ? sstep(900, 1100, T) : 0;
      const fade = F & THROWN ? (px >= 0.6 ? 1 : sstep(0.25, 0.6, px)) : px >= 0.8 ? 1 : sstep(0.35, 0.8, px);
      s = Math.max(r * fade, glow * Math.min(0.9 * d * mpp, r * 4));
      if ((F & (THROWN | EDGE)) === THROWN) {
        const t0 = info[k * 4 + 3];
        if (t < land) s = Math.max(s, Math.min(minPx * d * mpp, r * 2.5));
        s *= 0.4 + 0.6 * sstep(t0, t0 + 0.06, t);
      }
      if (s <= r * 0.01) continue;
      if (along < sure && along < Math.cos(Math.min(3.1, cone + Math.min(1, (s * 2.5 + 0.5) / d) + 0.03))) continue;
      const it = items[k],
        b = px > (F & (THROWN | EDGE) ? 10 : 28) ? it.m.hi : it.m.lo;
      b.n++;
      it.bk = b;
      it.s = s;
      it.T = T;
      if (F & THROWN) it.fresh = 255 * (1 - 0.6 * sstep(it.t0 + 2.5, it.t0 + 5, t));
      it.air = !!(F & FAR) && t < land;
      act[na++] = rest ? k : ~k;
    }
    draws = [];
    let n = 0;
    for (const b of buckets)
      if (b.n) {
        b.o = n;
        b.w = 0;
        draws.push(b);
        n += b.n;
      }
    for (let q = 0; q < na; q++) {
      const rest = act[q] >= 0,
        k = rest ? act[q] : ~act[q],
        it = items[k],
        F = flag[k],
        land = info[k * 4 + 2];
      let mv = false;
      if (rest) for (let c = 0; c < 10; c++) o1[c] = still[k * 10 + c];
      else it.tr.get(it.i, t, o1);
      const lift = F & RIDE ? cur.deform.dh(o1[0], o1[2], t, o1[1] - info[k * 4], it.bury) : 0;
      o1[1] += lift;
      if (prev && (o1[7] !== 0 || o1[8] !== 0 || o1[9] !== 0)) {
        if (!it.tr.get(it.i, f.prevT, o2)) o2.set(o1);
        else o2[1] += lift;
        mv = true;
      }
      write(
        inst,
        uinst,
        (it.bk.o + it.bk.w++) * 24,
        it,
        it.s,
        it.T,
        F & LIQ ? 0.55 * sstep(land, land + 0.25, t) : F & CLOD ? 0.35 * sstep(land, land + 0.1, t) : 0,
        it.bk,
        mv,
      );
    }
    st.visible = n;
    if (n) device.queue.writeBuffer(buf, 0, inst, 0, n * 24);
    if (casters.length) {
      let ci = 0;
      for (let q = 0; q < casters.length; q++) {
        const k = casters[q];
        if (!(t >= life[k * 2] && t < life[k * 2 + 1])) continue;
        const it = items[k];
        if ((t >= hold[k * 2] && t < hold[k * 2 + 1]) || where(k, t))
          for (let c = 0; c < 10; c++) o1[c] = still[k * 10 + c];
        else it.tr.get(it.i, t, o1);
        if (flag[k] & RIDE) o1[1] += cur.deform.dh(o1[0], o1[2], t, o1[1] - info[k * 4], it.bury);
        write(cinst, cu, ci++ * 24, it, info[k * 4], 0, 0, it.m.sh, false);
      }
      st.casters = ci;
      if (ci) device.queue.writeBuffer(cbuf, 0, cinst, 0, ci * 24);
    }
  }
  return {
    wgsl: CHUNK,
    upload,
    ready,
    update,
    st,
    dispose() {
      tex.destroy();
      owned.forEach((b) => b.destroy());
    },
  };
}
