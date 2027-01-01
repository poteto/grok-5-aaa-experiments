import { fullscreenPipeline, tex, mipGenerator } from '../../../engine/gpu.js';
import { noteExpr, drawMap } from '../../../engine/spd/compile/maps.js';

const caches = new WeakMap();
async function load(d, f) {
  const r = await fetch(new URL(`../../../assets/materials/${f}`, import.meta.url));
  if (!r.ok) throw new Error('missing ' + f);
  const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const t = tex(
    d,
    b.width,
    b.height,
    'rgba8unorm',
    GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
  );
  d.queue.copyExternalImageToTexture({ source: b }, { texture: t }, [b.width, b.height]);
  t.bm = b;
  return t;
}
const TOP = `
@group(0) @binding(0) var tc: texture_2d<f32>;
@group(0) @binding(1) var th: texture_2d<f32>;
@group(0) @binding(2) var tm: texture_2d<f32>;
@group(0) @binding(3) var sm: sampler;
struct G { o: vec2i, n: vec2i, k: f32, cv: f32, id: i32 };
fn L(t: texture_2d<f32>, p: vec2i, g: G) -> vec4f { return textureLoad(t, g.o + ((p % g.n) + g.n) % g.n, 0); }
fn H(p: vec2i, g: G) -> f32 { return L(th, p, g).r; }
fn lin(c: vec3f) -> vec3f { return select(pow((c + 0.055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(0.04045)); }
fn lum(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }
`;

export function maps(name, o) {
  if (o.nrm) noteExpr(o.nrm);
  else {
    noteExpr(`c, ${o.alpha || `0.5 + (0.6 - s.w) * 0.3`}`);
    noteExpr('s');
  }
  return async (d) => {
    let cache = caches.get(d);
    if (!cache) caches.set(d, (cache = new Map()));
    const key = name;
    if (cache.has(key)) return cache.get(key);
    const job = (async () => {
      const [a, b, mk] = await Promise.all([
        load(d, `bs_${name}_c.jpg`),
        load(d, `bs_${name}_h.jpg`),
        o.mask ? load(d, `bs_${name}_m.jpg`) : null,
      ]);
      const samp = d.createSampler({
        magFilter: 'linear',
        minFilter: 'linear',
        addressModeU: 'repeat',
        addressModeV: 'repeat',
      });
      const W = a.width,
        Hh = a.height;
      const gains = Array.isArray(o.gain) ? o.gain : [o.gain];
      const grid = o.cell
        ? `
fn grid(p: vec2i) -> G { var g: G; let c = p / ${o.cell}; g.id = c.y * ${o.cols} + c.x; g.o = c * ${o.cell} + ${o.pad}; g.n = vec2i(${o.cell - 2 * o.pad});
  var ks = array<f32, ${gains.length}>(${gains.map((x) => x.toFixed(3)).join(',')}); g.k = ks[clamp(g.id, 0, ${gains.length - 1})]; g.cv = ${(o.cav || 1.6).toFixed(3)}; return g; }`
        : `
fn grid(p: vec2i) -> G { var g: G; g.id = 0; g.o = vec2i(0); g.n = vec2i(${W}, ${Hh}); g.k = ${gains[0].toFixed(3)}; g.cv = ${(o.cav || 1.6).toFixed(3)}; return g; }`;
      const body =
        TOP +
        grid +
        `
fn solve(P: vec2i) -> vec4f { let g = grid(P); let p = P - g.o;
  let h = H(p, g);
  let gx = (H(p + vec2i(1, 0), g) - H(p - vec2i(1, 0), g)) * 0.25 + (H(p + vec2i(1, 1), g) + H(p + vec2i(1, -1), g) - H(p + vec2i(-1, 1), g) - H(p + vec2i(-1, -1), g)) * 0.125;
  let gy = (H(p + vec2i(0, 1), g) - H(p - vec2i(0, 1), g)) * 0.25 + (H(p + vec2i(1, 1), g) + H(p + vec2i(-1, 1), g) - H(p + vec2i(1, -1), g) - H(p + vec2i(-1, -1), g)) * 0.125;
  let sl = clamp(vec2f(gx, gy) * g.k, vec2f(-1.0), vec2f(1.0));
  var occ = 0.0;
  for (var r = 0; r < 3; r++) { let R = 2.5 * pow(2.6, f32(r)); for (var i = 0; i < 8; i++) {
      let an = (f32(i) + 0.5 * f32(r)) * 0.7853982; let q = vec2i(round(vec2f(cos(an), sin(an)) * R));
      let dh = H(p + q, g) - h; occ += (max(dh, 0.0) + min(dh, 0.0) * 0.35) / (1.0 + f32(r) * 0.8);
    }
  }
  return vec4f(sl * 0.5 + 0.5, h, clamp(0.64 - occ * 0.125 * g.cv, 0.0, 1.0));
}
`;
      const alpha = o.alpha || `0.5 + (0.6 - s.w) * 0.3`;
      const make = (expr) => {
        const t = tex(d, W, Hh, 'rgba8unorm', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT, {
          mips: Math.floor(Math.log2(Math.max(W, Hh))) + 1,
          label: name,
        });
        if (
          drawMap(d, {
            top: TOP,
            solve: body.slice(TOP.length + grid.length),
            o,
            W,
            H: Hh,
            expr,
            views: [a, b, mk || b].map((x) => x.createView()),
            samp,
            view: t.createView({ mipLevelCount: 1 }),
          })
        ) {
          mipGenerator(d)(t, 'rgba8unorm');
          return t;
        }
        const pl = fullscreenPipeline(
          d,
          body +
            `@fragment fn fs(i: FSOut) -> @location(0) vec4f { let P = vec2i(i.pos.xy); let g = grid(P); let s = solve(P); let c = ${o.rawc ? '' : 'lin'}(textureLoad(tc, P, 0).rgb); let h = s.z; let mask = textureSampleLevel(tm, sm, i.uv, 0.0).rgb;
  return vec4f(${expr}) + (textureLoad(tc, P, 0) + vec4f(mask, 0.0)) * 0.0; }`,
          'rgba8unorm',
          { label: 'bs_' + name },
        );
        const bg = d.createBindGroup({
          layout: pl.getBindGroupLayout(0),
          entries: [
            ...[a, b, mk || b].map((x, binding) => ({ binding, resource: x.createView() })),
            { binding: 3, resource: samp },
          ],
        });
        const e = d.createCommandEncoder(),
          q = e.beginRenderPass({
            colorAttachments: [{ view: t.createView({ mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' }],
          });
        q.setPipeline(pl);
        q.setBindGroup(0, bg);
        q.draw(3);
        q.end();
        d.queue.submit([e.finish()]);
        mipGenerator(d)(t, 'rgba8unorm');
        return t;
      };
      const res = o.nrm ? { tex1: make(o.nrm) } : { tex0: make(`c, ${alpha}`), tex1: make('s') };
      d.queue.onSubmittedWorkDone().then(() => {
        a.destroy();
        b.destroy();
        mk?.destroy();
        [a, b, mk].forEach((t) => t?.bm.close());
      });
      return res;
    })();
    cache.set(key, job);
    return job;
  };
}

export const HELP = /* wgsl */ `
fn bsN(p: vec2f) -> vec4f { return saturate((tnoise4(p) - vec4f(0.552, 0.445, 0.529, 0.515)) * 0.85 + 0.5); }
struct BsF { T: vec3f, B: vec3f, uv: vec2f, dx: vec2f, dy: vec2f, fp: f32 };

fn bsFrame(si: SurfaceIn) -> BsF {
  var f: BsF; let n = si.n; let pu = proj(si.wp, n);
  let d1 = dpdx(si.wp); let d2 = dpdy(si.wp); var u1 = dpdx(si.uv); var u2 = dpdy(si.uv);
  let p1 = dpdx(pu); let p2 = dpdy(pu);
  f.fp = max(length(d1), length(d2));
  let ratio = (length(u1) + length(u2)) / max(length(d1) + length(d2), 1e-9);
  f.uv = si.uv;
  if (f.fp > 0.0 && (ratio > 6.0 || ratio < 0.15)) { f.uv = pu; u1 = p1; u2 = p2; }
  else if (f.fp == 0.0 && all(si.uv == vec2f(0.0))) { f.uv = pu; }
  let a2 = cross(d2, n); let a1 = cross(n, d1); let sg = select(1.0, -1.0, dot(d1, a2) < 0.0);
  let t = (a2 * u1.x + a1 * u2.x) * sg; let b = (a2 * u1.y + a1 * u2.y) * sg;
  let lt = length(t); let lb = length(b);
  f.T = select(vec3f(0.0), t / max(lt, 1e-30), lt > 1e-20); f.B = select(vec3f(0.0), b / max(lb, 1e-30), lb > 1e-20);
  f.dx = u1; f.dy = u2; return f;
}
fn bsC(p: vec2f, f: BsF, k: vec2f) -> vec4f { return textureSampleGrad(matTex0, anisoSamp, p, f.dx * k, f.dy * k); }
fn bsG(p: vec2f, f: BsF, k: vec2f) -> vec4f { return textureSampleGrad(matTex1, anisoSamp, p, f.dx * k, f.dy * k); }
fn bsBump(n: vec3f, f: BsF, g: vec2f) -> vec3f { return norm_safe(n - f.T * g.x - f.B * g.y); }

fn bsBumpW(n: vec3f, n0: vec3f, g: vec2f) -> vec3f {
  let a = abs(n0);
  var v = vec3f(g, 0.0);
  if (a.y > a.x && a.y > a.z) { v = vec3f(g.x, 0.0, g.y); } else if (a.x > a.z) { v = vec3f(0.0, g.y, g.x); }
  return norm_safe(n - (v - n0 * dot(v, n0)));
}
`;
const KEEP = `fn D(p: vec2f) -> vec4f { return bsN(p); }
fn DL(p: vec2f) -> vec4f { return D(p); }`;
const HEADEND = 'var spec = 0.5;',
  TAIL = '// moss creeps out of damp hollows';

const OWN_HEAD = `
fn materialSurface(si: SurfaceIn) -> Surface {
  var s = defaultSurface(si);
  let wp = si.wp; let uv = proj(wp, si.n);
  let wear = si.extra.x; let moss = si.extra.y; var wet = si.extra.z; let rnd = si.extra.w;
  let A = D((wp.xz + vec2f(wp.y * 0.7, -wp.y * 0.6)) * 0.23 + rnd * 3.7); let B = D(uv * 1.1 + rnd * 5.3);
  let C = D(uv * 4.3 + 0.37);
  var alb = si.col.rgb; var rough = 0.8; var ao = 1.0; var por = 0.6; var n = si.n; var spec = 0.5;`;
const OWN_TAIL = `
  wet = clamp(wet, 0.0, 1.0) * (1.0 - s.metalness); alb = mix(alb, wetAlbedo(alb, por), wet * 0.85); rough = mix(rough, 0.3, smoothstep(0.4, 1.0, wet));
  s.albedo = alb; s.roughness = rough; s.ao = ao * (0.5 + 0.5 * si.col.a); s.specular = spec; s.n = n; return s; }
`;
export function hard({ body, help = '', textures, keepDetail = false }) {
  return {
    textures,
    edit(src) {
      let s = keepDetail ? src : src.replace(/fn D\(p: vec2f\)[^\n]*\nfn DL\(p: vec2f\)[^\n]*/, KEEP);
      const ins = '\n  {\n' + body + '\n  }\n  ',
        add = '\n' + HELP + help + '\n';
      const i = s.indexOf(HEADEND);
      let j = s.indexOf(TAIL);
      if (j < 0) {
        j = s.indexOf('let mk', Math.max(i, 0));
      }
      if (i > 0 && j > i) return s.slice(0, i + HEADEND.length) + ins + s.slice(j) + add;
      return s.replace(/fn materialSurface\s*\(/, 'fn bsPrevSurface(') + OWN_HEAD + ins + OWN_TAIL + add;
    },
  };
}

export const tint = (c) =>
  `    if (min(alb.r, min(alb.g, alb.b)) > 0.99) { alb = vec3f(${c.map((x) => x.toFixed(3)).join(', ')}); }\n    let base = alb;`;
