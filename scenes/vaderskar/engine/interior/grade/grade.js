import { TONEMAP_WGSL } from './tonemap.js';
import { FULLSCREEN } from '../../util.js';

export const POST_PARAMS = {
  'post.exposure': { value: 0.7, min: 0.1, max: 3 },
  'post.bloom': { value: 0.02, min: 0, max: 0.3 },
  'post.vignette': { value: 0.1, min: 0, max: 1 },
  'post.saturation': { value: 1.0, min: 0, max: 2 },
  'post.contrast': { value: 1.05, min: 0.5, max: 1.6 },
  'post.warmth': { value: 0, min: -1, max: 1 },
  'post.tint': { value: 0, min: -1, max: 1 },
  'post.sharpen': { value: 0.12, min: 0, max: 1 },
  'post.local': { value: 0, min: 0, max: 2 },
  'post.lift': { value: 0, min: -0.5, max: 1.5 },
  'post.highlights': { value: 0.8, min: 0, max: 1.5 },
  'post.clarity': { value: 0.2, min: -0.5, max: 0.8 },
  'post.grain': { value: 0.006, min: 0, max: 0.08 },
  'post.taa': true,
};

const PU = `@in uniform pu: array<vec4f, 8>; @in smp sLin;`;
const LC = `const LC = vec4f(-3.5, -1.5, 0.5, 2.5);
fn llog(c: vec3f) -> f32 { return clamp(log2(max(luma(c), 1e-5) / 0.18), -7.0, 6.0); }
fn lband(l: f32) -> vec4f { let d = (vec4f(l) - LC) / 1.3; return exp(-0.5 * d * d); }`;
const HEAD = `@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) { let sz = textureDimensions(dst); if (any(id.xy >= sz)) { return; } let uv = (vec2f(id.xy) + 0.5) / vec2f(sz);`;

export async function createGrade(g, host, format = 'rgba8unorm') {
  const R = host.resolver;
  const U = g.ubo(128),
    u = new Float32Array(32);
  const [down, blur, grid, gblur, fin] = await Promise.all([
    g.compute(
      'interior-grade/down',
      `@in smp sLin; @in tex src; @out tex dst: rgba16float; ${HEAD}
      let e = 0.25 / vec2f(sz); var c = vec3f(0.0);
      for (var k = 0; k < 4; k++) {
        let o = vec2f(f32(k & 1), f32(k >> 1)) * 2.0 - 1.0;
        c += min(textureSampleLevel(src, sLin, uv + o * e, 0.0).rgb, vec3f(40.0));
      }
      textureStore(dst, id.xy, vec4f(c * 0.25, 1.0)); }`,
    ),
    g.compute(
      'interior-grade/blur',
      `@in smp sLin; @in tex src; @in tex wide; @in uniform k: vec4f; @out tex dst: rgba16float; ${HEAD}
      let e = 1.0 / vec2f(sz); var c = vec3f(0.0); var w = 0.0;
      for (var j = -2; j <= 2; j++) {
        for (var i = -2; i <= 2; i++) {
          let o = vec2f(f32(i), f32(j)); let q = exp(-dot(o, o) / 3.0);
          c += q * textureSampleLevel(src, sLin, uv + o * e * 1.7, 0.0).rgb; w += q;
        }
      }
      textureStore(dst, id.xy, vec4f(mix(c / w, textureSampleLevel(wide, sLin, uv, 0.0).rgb, k.x), 1.0)); }`,
    ),
    g.compute(
      'interior-grade/grid',
      PU +
        LC +
        `@in tex src; @out tex dst: rgba16float; @out tex dw: rgba16float; ${HEAD}
      let t = 0.25 / vec2f(sz); var s = vec4f(0.0); var w = vec4f(0.0);
      for (var y = 0; y < 4; y++) { for (var x = 0; x < 4; x++) {
        let l = llog(textureSampleLevel(src, sLin, uv + (vec2f(f32(x), f32(y)) - 1.5) * t, 0.0).rgb * pu[0].x);
        let b = lband(l); s += b * l; w += b;
      }
    }
      textureStore(dst, id.xy, s / 16.0); textureStore(dw, id.xy, w / 16.0); }`,
    ),
    g.compute(
      'interior-grade/gblur',
      `@in smp sLin; @in tex a; @in tex b; @in uniform k: vec4f; @out tex dst: rgba16float; @out tex dw: rgba16float; ${HEAD}
      let t = k.xy / vec2f(sz); var s = vec4f(0.0); var w = vec4f(0.0); var n = 0.0;
      for (var i = -4; i <= 4; i++) {
        let q = exp(-f32(i * i) / 8.0); let o = uv + t * f32(i); s += q * textureSampleLevel(a, sLin, o, 0.0);
        w += q * textureSampleLevel(b, sLin, o, 0.0); n += q;
      }
      textureStore(dst, id.xy, s / n); textureStore(dw, id.xy, w / n); }`,
    ),
    g.render(
      'interior-grade/final',
      FULLSCREEN +
        PU +
        LC +
        TONEMAP_WGSL +
        `@in tex src; @in tex bloom; @in tex near; @in tex ga; @in tex gb;
    @fragment fn fs(@builtin(position) fc: vec4f) -> @location(0) vec4f {
      let ip = vec2i(fc.xy); let sz = vec2i(textureDimensions(src)); let uv = fc.xy / vec2f(sz);
      var c = textureLoad(src, ip, 0).rgb;
      let k = pu[0].x;
      if (pu[2].w > 0.5) { return vec4f(pow(clamp(c * k, vec3f(0.0), vec3f(1.0)), vec3f(1.0 / 2.2)), 1.0); }
      if (pu[2].x > 0.0) {
        var nb = array<vec2i, 4>(vec2i(1, 0), vec2i(-1, 0), vec2i(0, 1), vec2i(0, -1));
        let lc = luma(c) * k; let ec = lc / (1.0 + lc); var lo = ec; var hi = ec; var av = 0.0;
        for (var i = 0; i < 4; i++) {
          let l = luma(textureLoad(src, clamp(ip + nb[i], vec2i(0), sz - 1), 0).rgb) * k; let e = l / (1.0 + l);
          av += e * 0.25; lo = min(lo, e); hi = max(hi, e);
        }
        let e2 = clamp(ec + (ec - av) * pu[2].x, lo, min(hi, 0.995));
        c *= clamp((e2 / (1.0 - e2)) / max(lc, 1e-5), 0.75, 1.33);
      }
      let bl = textureSampleLevel(bloom, sLin, uv, 0.0).rgb;
      c = mix(c, bl, pu[0].y);
      if (pu[3].x > 0.0) {
        let l = llog(c * k); let s = textureSampleLevel(ga, sLin, uv, 0.0);
        let w = textureSampleLevel(gb, sLin, uv, 0.0);
        let mean = dot(s, vec4f(1.0)) / max(dot(w, vec4f(1.0)), 1e-4);
        let d = lband(l); let d2 = d * d; let bil = (dot(d2, s) + l * 0.002) / (dot(d2, w) + 0.002);
        let base = mix(mean, bil, 0.75) - pu[3].y;
        c *= exp2(clamp(-base * select(0.35, 0.25, base < 0.0) * pu[3].x, -1.0, 1.0));
      }
      if (pu[3].z != 0.0) {
        let a = llog(textureSampleLevel(near, sLin, uv, 0.0).rgb * k); let b = llog(bl * k);
        let dl = a - b; let amt = dl * exp(-dl * dl * 1.2) * pu[3].z;
        c *= exp2(amt);
      }
      let q = (uv - 0.5) * vec2f(1.0, 0.8); c *= 1.0 - pu[0].z * smoothstep(0.25, 0.8, length(q) * 1.2);
      c *= k;
      let l0 = max(luma(c), 1e-6);
      c *= mix(pu[5].rgb, pu[1].rgb, smoothstep(0.03, 0.6, l0));
      let l = max(luma(c), 1e-6);
      var gain = 1.0 + pu[3].w * (1.0 - smoothstep(0.0, 0.14, l));
      gain *= clamp(pow(l / 0.25, pu[1].w - 1.0), 0.4, 2.5);
      let mx = max(c.x, max(c.y, c.z)); let mn = min(c.x, min(c.y, c.z));
      let neutral = 1.0 - smoothstep(0.15, 0.5, (mx - mn) / max(mx, 1e-4));
      gain *= 1.0 + pu[4].x * neutral * smoothstep(0.5, 1.25, l);
      c *= gain;
      c = max(mix(vec3f(l * gain), c, pu[0].w), vec3f(0.0));
      var o = tonemap(c);
      let n = ign(fc.xy + pu[2].z * 7.31) + ign(fc.yx * 1.37 + pu[2].z * 3.17 + 11.0) - 1.0;
      let y = luma(o);
      o += n * (pu[2].y * (1.0 - abs(y * 2.0 - 1.0) * 0.7) + 1.0 / 255.0);
      return vec4f(o, 1.0); }`,
      { depth: false, targets: [format] },
    ),
  ]);
  let S = null;
  const K = (...v) => g.buf(16, GPUBufferUsage.UNIFORM, new Float32Array([...v, 0, 0, 0].slice(0, 4)));
  const k0 = K(0),
    k1 = K(0.5),
    kx = K(1, 0),
    ky = K(0, 1);
  return {
    resolver: R,
    get resolved() {
      return S.resolved;
    },
    resize(T) {
      S?.all.forEach((t) => t.destroy());
      const all = [],
        tex = (w, h, o = {}) => {
          const t = g.tex(Math.max(1, w), Math.max(1, h), 'rgba16float', o);
          all.push(t);
          return t;
        };
      const resolved = host.resolved;
      const q = tex(T.outW >> 2, T.outH >> 2),
        s16 = tex(T.outW >> 4, T.outH >> 4),
        b16 = tex(T.outW >> 4, T.outH >> 4),
        out = tex(T.outW >> 2, T.outH >> 2);
      const gw = 64,
        gh = Math.max(16, Math.round((64 * T.outH) / T.outW)),
        G = [0, 1, 2, 3].map(() => tex(gw, gh));
      S = {
        all,
        resolved,
        T,
        chain: resolved.map((r) => [
          [down, down.bind({ src: r, dst: q }), q],
          [down, down.bind({ src: q, dst: s16 }), s16],
          [blur, blur.bind({ src: s16, wide: s16, k: k0, dst: b16 }), b16],
          [blur, blur.bind({ src: q, wide: b16, k: k1, dst: out }), out],
          [grid, grid.bind({ pu: U, src: q, dst: G[0], dw: G[1] }), G[0]],
          [gblur, gblur.bind({ a: G[0], b: G[1], k: kx, dst: G[2], dw: G[3] }), G[0]],
          [gblur, gblur.bind({ a: G[2], b: G[3], k: ky, dst: G[0], dw: G[1] }), G[0]],
        ]),
        fin: resolved.map((r) => fin.bind({ pu: U, src: r, bloom: out, near: q, ga: G[0], gb: G[1] })),
      };
    },
    render(f, enc, c, P) {
      if (!S || S.T !== c.E.T) this.resize(c.E.T);
      const k = f.index & 1,
        T = S.T;
      const L = c.look || {},
        warm = P['post.warmth'] + (L.warmth || 0),
        tint = P['post.tint'] + (L.tint || 0);
      const wb = [Math.exp(0.14 * warm + 0.05 * tint), Math.exp(-0.1 * tint), Math.exp(-0.2 * warm + 0.05 * tint)];
      const y = 0.2126 * wb[0] + 0.7152 * wb[1] + 0.0722 * wb[2],
        W = wb.map((v) => v / y);
      const hi = W.map((v, i) => v * (L.light?.[i] ?? 1)),
        lo = W.map((v, i) => v * (L.shade?.[i] ?? 1));
      const local = c.raw ? 0 : P['post.local'] * (L.local ?? 1),
        clar = c.raw ? 0 : P['post.clarity'] + (L.clarity || 0);
      u.set([
        c.exposure,
        P['post.bloom'] * (L.bloom ?? 1),
        P['post.vignette'] * (L.vignette ?? 1),
        P['post.saturation'] * (L.saturation ?? 1),
        ...hi,
        P['post.contrast'] * (L.contrast ?? 1),
        R.ownsSharpen ? 0 : P['post.sharpen'],
        P['post.grain'],
        f.still ? 0 : f.index % 64,
        c.raw ? 1 : 0,
        local,
        L.pivot ?? 0.3,
        clar,
        P['post.lift'] + (L.lift || 0),
        P['post.highlights'] * (L.highlights ?? 1),
        0,
        0,
        0,
        ...lo,
        0,
      ]);
      g.d.queue.writeBuffer(U, 0, u);
      R.encode(enc, {
        k,
        reset: c.reset || !P['post.taa'],
        viewProj: c.cur,
        prevViewProj: c.prev,
        histViewProj: c.prev,
        velDt: c.dt,
        histDt: c.dt,
        jitter: [c.jx * 0.5 * T.w, c.jy * 0.5 * T.h],
        exposure: c.exposure,
        accum: f.accum,
        index: f.index,
        still: f.still,
        settling: f.settling,
        cut: f.cut,
        raw: c.raw,
        params: P,
        F: c.F,
        E: c.E,
      });
      if (!c.raw) {
        const cp = enc.beginComputePass();
        const ch = S.chain[k];
        for (let i = 0; i < (local > 0 ? ch.length : 4); i++) {
          const [p, b, t] = ch[i];
          g.disp(cp, p, b, t.w, t.h);
        }
        cp.end();
      }
      const rp = enc.beginRenderPass({ colorAttachments: [{ view: f.outputView, loadOp: 'clear', storeOp: 'store' }] });
      rp.setPipeline(fin.pipe);
      rp.setBindGroup(0, S.fin[k]);
      rp.draw(3);
      rp.end();
    },
    dispose() {
      S?.all.forEach((t) => t.destroy());
    },
  };
}
