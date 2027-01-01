import { createResolve } from './resolve/index.js';
import * as RES from './resolve/index.js';
import { TONEMAP_WGSL } from './tonemap.js';
import { FULLSCREEN } from '../util.js';

export const POST_PARAMS = {
  'post.exposure': { value: 0.7, min: 0.1, max: 3 },
  'post.bloom': { value: 0.02, min: 0, max: 0.3 },
  'post.glow': { value: 0.12, min: 0, max: 1 },
  'post.glowKnee': { value: 1.0, min: 0.2, max: 6 },
  'post.vignette': { value: 0.1, min: 0, max: 1 },
  'post.saturation': { value: 1.0, min: 0, max: 2 },
  'post.vibrance': { value: 0, min: -1, max: 1 },
  'post.contrast': { value: 1.05, min: 0.5, max: 1.6 },
  'post.warmth': { value: 0, min: -1, max: 1 },
  'post.tint': { value: 0, min: -1, max: 1 },
  'post.split': { value: 0, min: -2, max: 2 },
  'post.sharpen': { value: 0.12, min: 0, max: 1 },
  'post.local': { value: 0, min: 0, max: 2 },
  'post.lift': { value: 0, min: -0.5, max: 1.5 },
  'post.highlights': { value: 0.8, min: 0, max: 1.5 },
  'post.clarity': { value: 0.2, min: -0.5, max: 0.8 },
  'post.texture': { value: 0, min: -0.5, max: 1 },
  'post.grain': { value: 0.006, min: 0, max: 0.08 },
  'post.dof': { value: 1, min: 0, max: 4 },
  'post.fstop': { value: 5.6, min: 1, max: 22 },
  'post.focus': { value: 1, min: 0.2, max: 4 },
  'post.dofFar': { value: 0.5, min: 0, max: 2 },
  'post.toe': { value: 0.3, min: 0, max: 1.5 },
  'post.gold': { value: 0, min: -1, max: 2 },
  'post.greens': { value: 0, min: -1, max: 1 },
  'post.taa': true,
};
export const VIEW_LOOK = {
  contrast: [1, 0.6, 1.6],
  saturation: [1, 0.5, 1.6],
  bloom: [1, 0, 4],
  vignette: [1, 0, 4],
  local: [1, 0, 4],
  pivot: [0.3, -3, 3],
  clarity: [0, -0.6, 0.8],
  lift: [0, -0.6, 1.5],
  highlights: [1, 0, 3],
  split: [0, -2, 2],
  vibrance: [0, -1, 1],
  toe: [0, -1, 1.5],
  gold: [0, -1, 2],
  greens: [0, -1, 1],
  fstop: [0, 0, 22],
  focus: [1, 0.2, 4],
  dof: [1, 0, 4],
};

const PU = `@in uniform pu: array<vec4f, 12>; @in smp sLin;`;
const LC = `const LC = vec4f(-3.5, -1.5, 0.5, 2.5);
fn llog(c: vec3f) -> f32 { return clamp(log2(max(luma(c), 1e-5) / 0.18), -7.0, 6.0); }
fn lband(l: f32) -> vec4f { let d = (vec4f(l) - LC) / 1.3; return exp(-0.5 * d * d); }`;
const HEAD = `@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) { let sz = textureDimensions(dst); if (any(id.xy >= sz)) { return; } let uv = (vec2f(id.xy) + 0.5) / vec2f(sz);`;

const COC = `fn cocOf(z: f32) -> f32 {
  let r = pu[8].x * (1.0 - pu[8].y / max(z, 0.05));
  return clamp(select(r, r * pu[8].w, r > 0.0), -pu[8].z, pu[8].z); }`;

export async function createPost(g, look = {}, format = 'rgba8unorm') {
  const R = await createResolve(g.d, {
    param: (k, d) => look.resolve?.[k.slice(8)] ?? d,
    look,
    g,
    up: +(look.scale || RES.DEFAULT_SCALE || 1) !== 1,
  });
  const U = g.ubo(192),
    u = new Float32Array(48);
  const [down, blur, grid, gblur, bpre, bdown, bup, dprep, dtile, dgather, fin] = await Promise.all([
    g.compute(
      'post/down',
      `@in smp sLin; @in tex src; @out tex dst: rgba16float; ${HEAD}
      let e = 0.25 / vec2f(sz); var c = vec3f(0.0);
      for (var k = 0; k < 4; k++) {
        let o = vec2f(f32(k & 1), f32(k >> 1)) * 2.0 - 1.0;
        c += min(textureSampleLevel(src, sLin, uv + o * e, 0.0).rgb, vec3f(40.0));
      }
      textureStore(dst, id.xy, vec4f(c * 0.25, 1.0)); }`,
    ),
    g.compute(
      'post/blur',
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
      'post/grid',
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
      'post/gblur',
      `@in smp sLin; @in tex a; @in tex b; @in uniform k: vec4f; @out tex dst: rgba16float; @out tex dw: rgba16float; ${HEAD}
      let t = k.xy / vec2f(sz); var s = vec4f(0.0); var w = vec4f(0.0); var n = 0.0;
      for (var i = -4; i <= 4; i++) {
        let q = exp(-f32(i * i) / 8.0); let o = uv + t * f32(i); s += q * textureSampleLevel(a, sLin, o, 0.0);
        w += q * textureSampleLevel(b, sLin, o, 0.0); n += q;
      }
      textureStore(dst, id.xy, s / n); textureStore(dw, id.xy, w / n); }`,
    ),
    g.compute(
      'post/bpre',
      PU +
        `@in tex src; @out tex dst: rgba16float; ${HEAD}
      let e = 1.0 / vec2f(textureDimensions(src)); var c = vec3f(0.0); var w = 0.0;
      for (var k = 0; k < 4; k++) { let o = vec2f(f32(k & 1), f32(k >> 1)) * 2.0 - 1.0;
        let s = min(textureSampleLevel(src, sLin, uv + o * e * 0.75, 0.0).rgb, vec3f(60.0));
        let l = luma(s) * pu[0].x; let q = 1.0 / (1.0 + l * 0.15);
        let knee = pu[6].y; let hi = max(l - knee, 0.0); let soft = min(max(l - knee * 0.5, 0.0), knee);
        let ex = max(hi, soft * soft / (2.0 * knee)) / max(l, 1e-4);
        c += s * (pu[0].y + pu[6].x * ex) * q; w += q;
      }
      textureStore(dst, id.xy, vec4f(c / w, 1.0)); }`,
    ),
    g.compute(
      'post/bdown',
      `@in smp sLin; @in tex src; @out tex dst: rgba16float; ${HEAD}
      let e = 1.0 / vec2f(textureDimensions(src));
      var c = textureSampleLevel(src, sLin, uv, 0.0).rgb * 0.5;
      c += 0.125 * (textureSampleLevel(src, sLin, uv + e, 0.0).rgb + textureSampleLevel(src, sLin, uv - e, 0.0).rgb + textureSampleLevel(src, sLin, uv + vec2f(e.x, -e.y), 0.0).rgb + textureSampleLevel(src, sLin, uv + vec2f(-e.x, e.y), 0.0).rgb);
      textureStore(dst, id.xy, vec4f(c, 1.0)); }`,
    ),
    g.compute(
      'post/bup',
      `@in smp sLin; @in tex src; @in tex low; @in uniform k: vec4f; @out tex dst: rgba16float; ${HEAD}
      let e = 1.0 / vec2f(textureDimensions(low)); var c = vec3f(0.0);
      for (var j = -1; j <= 1; j++) {
        for (var i = -1; i <= 1; i++) {
          let q = f32((2 - abs(i)) * (2 - abs(j))) / 16.0;
          c += q * textureSampleLevel(low, sLin, uv + vec2f(f32(i), f32(j)) * e, 0.0).rgb;
        }
      }
      textureStore(dst, id.xy, vec4f(mix(textureLoad(src, id.xy, 0).rgb, c, k.x), 1.0)); }`,
    ),
    g.compute(
      'post/dprep',
      PU +
        COC +
        `@in tex src; @in texD dep; @out tex dst: rgba16float; ${HEAD}
      let dn = vec2i(textureDimensions(dep)) - 1; let p = vec2i(fc2(uv) * vec2f(dn + 1));
      var d = textureLoad(dep, clamp(p, vec2i(0), dn), 0);
      d = max(d, max(max(textureLoad(dep, clamp(p + vec2i(1, 0), vec2i(0), dn), 0), textureLoad(dep, clamp(p - vec2i(1, 0), vec2i(0), dn), 0)),
                     max(textureLoad(dep, clamp(p + vec2i(0, 1), vec2i(0), dn), 0), textureLoad(dep, clamp(p - vec2i(0, 1), vec2i(0), dn), 0))) * 0.999);
      let z = select(1e5, pu[9].x / d, d > 0.0);
      textureStore(dst, id.xy, vec4f(min(textureLoad(src, id.xy, 0).rgb, vec3f(200.0)), cocOf(z))); }`.replace(
          '@in tex src;',
          'fn fc2(v: vec2f) -> vec2f { return v; }\n@in tex src;',
        ),
    ),
    g.compute(
      'post/dtile',
      PU +
        `@in tex src; @out tex dst: rgba16float; ${HEAD}
      let n = vec2i(textureDimensions(src)) - 1; let R = pu[8].z; var m = 0.0; var f = 0.0;
      let c = (vec2f(id.xy) + 0.5) * 8.0; let st = (R + 4.0) / 6.0;
      for (var j = -6; j <= 6; j++) { for (var i = -6; i <= 6; i++) {
        let o = vec2f(f32(i), f32(j)) * st; let a = textureLoad(src, clamp(vec2i(c + o), vec2i(0), n), 0).a;
        let dist = max(length(o) - 6.0, 0.0);
        if (-a >= dist) { m = max(m, -a); }
        if (dist < 1.0) { f = max(f, abs(a)); } } }
      textureStore(dst, id.xy, vec4f(m, f, 0.0, 1.0)); }`,
    ),
    g.compute(
      'post/dgather',
      PU +
        `@in tex src; @in tex tile; @out tex dst: rgba16float; ${HEAD}
      let ip = vec2i(id.xy); let n = vec2i(sz) - 1; let c0 = textureLoad(src, ip, 0);
      let T = textureLoad(tile, ip / 8, 0).xy;
      let r0 = abs(c0.a); let R = max(r0, T.x);
      if (R < 0.6) { textureStore(dst, id.xy, vec4f(c0.rgb, 1.0)); return; }
      let N = i32(clamp(R * R * 3.0, 8.0, 48.0));
      var dir = vec2f(0.92, 0.39); let rot = mat2x2f(-0.73736, 0.67549, -0.67549, -0.73736);
      var bg = vec3f(0.0); var bw = 0.0; var fg = vec3f(0.0); var fw = 0.0;
      let area = R * R / f32(N); let inv = 1.0 / vec2f(sz);
      for (var i = 0; i < N; i++) {
        let dist = sqrt((f32(i) + 0.5) / f32(N)) * R; let o = dir * dist; dir = rot * dir;
        let s = textureSampleLevel(src, sLin, uv + o * inv, 0.0);
        let a = textureLoad(src, clamp(ip + vec2i(round(o)), vec2i(0), n), 0).a;
        let rs = abs(a);
        if (a < c0.a - 1.0) {
          let k = saturate(rs - dist + 0.5) * area / max(rs * rs, 1.0);
          fg += s.rgb * k; fw += k;
        } else {
          let rr = select(rs, min(rs, r0), a > c0.a);
          let w = saturate(rr - dist + 0.5);
          bg += s.rgb * w; bw += w;
        }
      }
      var o = mix(c0.rgb, bg / max(bw, 1e-4), select(0.0, smoothstep(0.5, 1.6, r0), bw > 0.0));
      if (fw > 0.0) { o = mix(o, fg / fw, saturate(fw) * smoothstep(0.8, 2.0, T.x)); }
      textureStore(dst, id.xy, vec4f(o, 1.0)); }`,
    ),
    g.render(
      'post/final',
      FULLSCREEN +
        PU +
        LC +
        TONEMAP_WGSL +
        `@in tex src; @in tex bloom; @in tex near; @in tex ga; @in tex gb; @in tex glow;
    fn gn(p: vec2i, t: i32) -> vec3f { return h33(vec3i(p, t)) + h33(vec3i(p + 7919, t + 131)) - 1.0; }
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
      if (pu[6].w != 0.0) {
        let lc = llog(c * k); var av = 0.0; var wsum = 0.0; let rr = max(2.0, f32(sz.y) / 360.0);
        ${[0, 1, 2, 3, 4, 5, 6, 7]
          .map(
            (i) => `{ let i = ${i};  let a = f32(i) * 0.7854 + 0.39; let o = vec2f(cos(a), sin(a)) * rr;
          let l = llog(textureSampleLevel(src, sLin, uv + o / vec2f(sz), 0.0).rgb * k); let d = l - lc; let w = exp(-d * d * 1.5); av += d * w; wsum += w;  }`,
          )
          .join('')}
        c *= exp2(clamp(-av / max(wsum, 2.0) * pu[6].w, -0.5, 0.5));
      }
      let bl = textureSampleLevel(bloom, sLin, uv, 0.0).rgb;
      c = c * (1.0 - pu[0].y) + textureSampleLevel(glow, sLin, uv, 0.0).rgb;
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
      let asp = f32(sz.x) / f32(sz.y);
      let q = (uv - 0.5) * vec2f(asp, 1.0) / length(vec2f(asp, 1.0) * 0.5);
      let r2 = dot(q, q);
      c *= 1.0 / (1.0 + pu[0].z * 1.6 * r2 * (0.6 + 0.6 * r2));
      c *= k;
      let l0 = max(luma(c), 1e-6);
      c *= mix(pu[5].rgb, pu[1].rgb, smoothstep(0.03, 0.3, l0));
      let yg = saturate((c.g - c.b) / max(c.g, 1e-5) * 1.6) * saturate(1.0 - (c.r - c.g) / max(c.g, 1e-5) * 2.5) * step(c.b, c.r);
      let land = saturate(1.0 - (c.b - c.g) / max(c.g, 1e-5) * 4.0) * smoothstep(0.05, 0.35, l0);
      let ygc = c * exp(vec3f(0.16, -0.02, -0.12) * pu[7].z * yg + vec3f(0.08, 0.01, -0.14) * pu[7].y * land);
      c = ygc * (luma(c) / max(luma(ygc), 1e-6));
      let l = max(luma(c), 1e-6);
      var gain = 1.0 + pu[3].w * (1.0 - smoothstep(0.0, 0.14, l));
      gain *= 1.0 + pu[7].x * (1.0 - smoothstep(0.004, 0.05, l)) * smoothstep(0.0, 0.006, l);
      gain *= clamp(pow(l / 0.25, pu[1].w - 1.0), 0.4, 2.5);
      let mx = max(c.x, max(c.y, c.z)); let mn = min(c.x, min(c.y, c.z));
      let ch = (mx - mn) / max(mx, 1e-4);
      let neutral = 1.0 - smoothstep(0.15, 0.5, ch);
      gain *= 1.0 + pu[4].x * neutral * smoothstep(0.5, 1.25, l);
      c *= gain;
      let vib = 1.0 + pu[6].z * (0.45 - smoothstep(0.2, 0.95, ch) * 0.75);
      c = max(mix(vec3f(l * gain), c, pu[0].w * vib), vec3f(0.0));
      var o = tonemap(c);
      let y = luma(o);
      let t = i32(pu[2].z);
      let n = gn(ip, t);
      let gsz = 1.0 - 0.35 * smoothstep(1100.0, 2200.0, f32(sz.y));
      let amt = pu[2].y * 1.5 * (0.35 + 0.65 * (1.0 - abs(y * 2.0 - 0.9))) * gsz;
      o += (vec3f(n.x) + (n - n.x) * 0.2) * amt + (n.y / 255.0);
      return vec4f(o, 1.0); }`,
      { depth: false, targets: [format] },
    ),
  ]);
  let S = null;
  const K = (...v) => g.buf(16, GPUBufferUsage.UNIFORM, new Float32Array([...v, 0, 0, 0].slice(0, 4)));
  const k0 = K(0),
    k1 = K(0.5),
    kx = K(1, 0),
    ky = K(0, 1),
    ku = K(0.62);
  const num = (v, d) => (Number.isFinite(v) ? v : d);
  const norm3 = (c) => {
    const y = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    return c.map((v) => v / y);
  };
  return {
    resolver: R,
    dspeed: { parts: (s) => s.dspeed, choose: null, after: null },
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
      const one = tex(T.outW, T.outH, { render: 1, nostore: R.needsStorage ? 0 : 1 }),
        resolved = [one, one];
      R.resize({
        inW: T.w,
        inH: T.h,
        outW: T.outW,
        outH: T.outH,
        color: T.color.view,
        velocity: T.aux.view,
        depth: T.depth.view,
        out: resolved.map((r) => r.view),
        T,
      });
      const q = tex(T.outW >> 2, T.outH >> 2),
        s16 = tex(T.outW >> 4, T.outH >> 4),
        b16 = tex(T.outW >> 4, T.outH >> 4),
        out = tex(T.outW >> 2, T.outH >> 2);
      const gw = 64,
        gh = Math.max(16, Math.round((64 * T.outH) / T.outW)),
        G = [0, 1, 2, 3].map(() => tex(gw, gh));
      const D = [];
      for (let i = 1; i <= 7; i++) {
        const w = T.outW >> i,
          h = T.outH >> i;
        if (i > 2 && Math.min(w, h) < 6) break;
        D.push(tex(w, h));
      }
      const B = D.slice(0, -1).map((t) => tex(t.w, t.h));
      const pyr = [];
      for (let i = 1; i < D.length; i++) pyr.push([bdown, bdown.bind({ src: D[i - 1], dst: D[i] }), D[i]]);
      for (let i = D.length - 2; i >= 0; i--)
        pyr.push([bup, bup.bind({ src: D[i], low: i === D.length - 2 ? D[i + 1] : B[i + 1], k: ku, dst: B[i] }), B[i]]);
      const dp = tex(T.outW, T.outH),
        dt = tex(Math.ceil(T.outW / 8), Math.ceil(T.outH / 8)),
        dof = tex(T.outW, T.outH);
      const tail = [
        [down, down.bind({ src: q, dst: s16 }), s16],
        [blur, blur.bind({ src: s16, wide: s16, k: k0, dst: b16 }), b16],
        [blur, blur.bind({ src: q, wide: b16, k: k1, dst: out }), out],
        ...pyr,
      ];
      const loc = [
        [grid, grid.bind({ pu: U, src: q, dst: G[0], dw: G[1] }), G[0]],
        [gblur, gblur.bind({ a: G[0], b: G[1], k: kx, dst: G[2], dw: G[3] }), G[0]],
        [gblur, gblur.bind({ a: G[2], b: G[3], k: ky, dst: G[0], dw: G[1] }), G[0]],
      ];
      const chain = (r) => [
        [down, down.bind({ src: r, dst: q }), q],
        [bpre, bpre.bind({ pu: U, src: r, dst: D[0] }), D[0]],
        ...tail,
      ];
      const fb = (r) => fin.bind({ pu: U, src: r, bloom: out, near: q, ga: G[0], gb: G[1], glow: B[0] });
      const dofTail = [
        [dtile, dtile.bind({ pu: U, src: dp, dst: dt }), dt],
        [dgather, dgather.bind({ pu: U, src: dp, tile: dt, dst: dof }), dof],
        ...chain(dof),
      ];
      S = {
        all,
        resolved,
        T,
        loc,
        dspeed: { U, dp, dt, dof, T },
        chain: resolved.map(chain),
        fin: resolved.map(fb),
        dchain: resolved.map((r) => [[dprep, dprep.bind({ pu: U, src: r, dep: T.depth, dst: dp }), dp], ...dofTail]),
        dfin: fb(dof),
      };
    },
    render(f, enc, c, P) {
      const k = f.index & 1,
        T = S.T;
      const p = (n) => num(P[n], POST_PARAMS[n].value);
      const L = c.look || {},
        warm = P['post.warmth'] + (L.warmth || 0),
        tint = P['post.tint'] + (L.tint || 0);
      const W = norm3([
        Math.exp(0.14 * warm + 0.05 * tint),
        Math.exp(-0.1 * tint),
        Math.exp(-0.2 * warm + 0.05 * tint),
      ]);
      const sp = p('post.split') + (L.split || 0);
      const gd = p('post.gold') + (L.gold || 0),
        sh = norm3([Math.exp(0.06 * sp), 1, Math.exp(-0.08 * sp)]),
        sl = norm3([Math.exp(-0.08 * sp), Math.exp(0.005 * sp), Math.exp(0.1 * sp)]);
      const hi = W.map((v, i) => v * sh[i] * (L.light?.[i] ?? 1)),
        lo = W.map((v, i) => v * sl[i] * (L.shade?.[i] ?? 1));
      const local = c.raw ? 0 : P['post.local'] * (L.local ?? 1),
        clar = c.raw ? 0 : P['post.clarity'] + (L.clarity || 0);
      const F = c.F,
        tanY = F?.cam?.tanY || 0.25,
        sensor = 0.024,
        fl = sensor / 2 / tanY;
      const N = Math.max(0.8, L.fstop > 0 ? L.fstop : p('post.fstop')),
        focus = Math.max(0.5, (F?.focus || 30) * p('post.focus') * (L.focus ?? 1));
      const strength = c.raw || !F ? 0 : p('post.dof') * (L.dof ?? 1);
      const rInf = ((0.5 * (fl / N) * fl) / Math.max(focus - fl, 0.1) / sensor) * T.outH * strength;
      let useDof = rInf > 0.02;
      u.set([
        c.exposure,
        P['post.bloom'] * (L.bloom ?? 1),
        P['post.vignette'] * (L.vignette ?? 1),
        P['post.saturation'] * (L.saturation ?? 1),
        ...hi,
        P['post.contrast'] * (L.contrast ?? 1),
        R.ownsSharpen ? 0 : P['post.sharpen'],
        P['post.grain'],
        f.still ? 0 : f.index % 1024,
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
        p('post.glow') * (L.bloom ?? 1),
        Math.max(0.05, p('post.glowKnee')),
        p('post.vibrance') + (L.vibrance || 0),
        p('post.texture'),
        Math.max(-0.5, p('post.toe') + (L.toe || 0)),
        gd,
        p('post.greens') + (L.greens || 0),
        0,
        rInf,
        focus,
        Math.max(2, (8 * T.outH) / 1080),
        p('post.dofFar'),
        F?.near || 0.1,
        T.w / T.outW,
        T.h / T.outH,
        c.exposure,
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
      const dsChain = useDof && !c.raw ? c.E?.post?.dspeed?.choose?.(enc, F, S, k, u) : null;
      if (dsChain === false) useDof = false;
      if (!c.raw) {
        const cp = enc.beginComputePass();
        for (const [pp, b, t] of useDof ? dsChain || S.dchain[k] : S.chain[k]) g.disp(cp, pp, b, t.w, t.h);
        if (local > 0) for (const [pp, b, t] of S.loc) g.disp(cp, pp, b, t.w, t.h);
        cp.end();
      }
      if (dsChain) c.E.post.dspeed.after?.();
      const rp = enc.beginRenderPass({ colorAttachments: [{ view: f.outputView, loadOp: 'clear', storeOp: 'store' }] });
      rp.setPipeline(fin.pipe);
      rp.setBindGroup(0, useDof ? S.dfin : S.fin[k]);
      rp.draw(3);
      rp.end();
    },
    dispose() {
      R.dispose();
      S?.all.forEach((t) => t.destroy());
    },
  };
}
