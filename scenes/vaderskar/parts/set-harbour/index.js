import { STRIDE } from './kit.js';
import { build } from './layout.js';
import { plant } from './plants.js';

export const order = 46;
export const liveSun = true;
export const params = {
  propGain: { value: 1, min: 0.4, max: 2 },
  wear: { value: 1, min: 0, max: 2 },
  grassGain: { value: 1, min: 0.4, max: 2 },
  matGain: { value: 1, min: 0.4, max: 2 },
  sway: { value: 1, min: 0, max: 3 },
};

const PROP = (cut) => /* wgsl */ `
struct HV {
  @builtin(position) clip: vec4f, @location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) uv: vec2f, @location(4) m: vec4f
};
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) uv: vec2f, @location(4) m: vec4f) -> HV { return HV(toClip(p), p, n, c, uv, m); }
fn hbN(uv: vec2f, px: f32, f: f32) -> vec4f {
  return noiseTex(uv * f, clamp(log2(max(px * f * 512.0, 1.0)), 0.0, 8.0));
}
@fragment fn fs(v: HV) -> SurfaceOut {
  let V = viewDir(v.p);
  var n0 = normalize(v.n); if (dot(n0, V) < 0.0) { n0 = -n0; }
  let px = max(pixelSize(v.p), 1e-4);
  let kind = i32(v.m.x + 0.5); let sd = vec2f(v.m.z * 7.31, v.m.z * 3.17); let wear = v.m.w * param_wear();
  let uv = v.uv + sd;
  let broad = hbN(uv, px, 0.35); let mid = hbN(uv + 0.37, px, 1.6); let fine = hbN(uv + 0.71, px, 6.0);
  var c = v.c; var rough = 0.8; var spec = 0.03; var metal = 0.0; var n = n0; var ao = v.m.y; var alpha = 1.0;
  var trans = 0.0;
  let up = saturate(n0.y);
  let bump = (vec3f(mid.g, fine.a, mid.r) - 0.5);
  if (kind == 0) {
    let g1 = noiseTex(vec2f(uv.x * 0.25, uv.y * 5.0), clamp(log2(max(px * 1500.0, 1.0)), 0.0, 8.0));
    let g2 = noiseTex(vec2f(uv.x * 0.6, uv.y * 11.0) + 0.3, clamp(log2(max(px * 3000.0, 1.0)), 0.0, 8.0));
    c *= 0.72 + 0.56 * g1.g + (g2.r - 0.5) * 0.4 + (broad.r - 0.5) * 0.3;
    let l = dot(c, vec3f(0.3, 0.6, 0.1));
    c = mix(c, vec3f(l) * vec3f(1.02, 1.0, 0.97), 0.35 * up * param_wear());
    let ck = smoothstep(0.68, 0.74, g1.r) * param_wear();
    c *= 1.0 - 0.45 * ck; ao *= 1.0 - 0.3 * ck;
    c *= 1.0 + 0.12 * wear;
    n = normalize(n0 + bump * 0.25);
    rough = 0.85; spec = 0.025;
  } else if (kind == 1) {
    let l = dot(c, vec3f(0.3, 0.6, 0.1));
    let fade = saturate(0.15 + 0.35 * up + (broad.r - 0.5) * 0.8) * param_wear();
    c = mix(c, vec3f(l) * 1.05 + 0.008, fade * 0.4);
    c *= 0.82 + 0.36 * mid.g;
    let dirt = smoothstep(0.55, 0.75, mid.r * 0.6 + broad.g * 0.5) * (1.0 - up * 0.5);
    c = mix(c, c * vec3f(0.6, 0.57, 0.5), dirt * 0.6 * param_wear());
    c = mix(c, c * 1.3 + 0.03, saturate(wear) * smoothstep(0.4, 0.7, fine.g) * 0.6);
    rough = 0.45 + 0.25 * fade; spec = 0.04;
  } else if (kind == 2) {
    let lay = 0.5 + 0.5 * sin((v.uv.x * 1.0 + v.uv.y * 1.2) * 160.0);
    let k = saturate(1.5 - px * 60.0);
    c *= mix(1.0, 0.7 + 0.5 * lay, k) * (0.85 + 0.3 * mid.g);
    rough = 0.9; spec = 0.02;
  } else if (kind == 3) {
    let rust = smoothstep(0.45, 0.7, mid.r * 0.7 + broad.g * 0.4 + wear * 0.1) * param_wear();
    c = mix(c, vec3f(0.16, 0.07, 0.035) * (0.7 + 0.6 * fine.g), rust * 0.7);
    metal = 0.6 * (1.0 - rust); rough = mix(0.5, 0.85, rust); spec = 0.04;
    n = normalize(n0 + bump * 0.3);
  } else if (kind == 4) {
    let q = vec2f(v.uv.x + v.uv.y, v.uv.x - v.uv.y) / 0.05;
    let d = abs(fract(q) - 0.5); let w = px / 0.05;
    let line = 1.0 - smoothstep(0.06, 0.06 + max(w, 0.05), 0.5 - max(d.x, d.y));
    let dens = saturate(v.m.w + (mid.r - 0.5) * 0.7 + (broad.g - 0.5) * 0.5);
    let mean = mix(0.2, 0.95, dens);
    alpha = mix(max(line * mean * 1.3, mean * 0.75), mean, saturate(w * 1.5));
    let str = noiseTex(vec2f(uv.x * 3.0, uv.y * 0.4), 2.0).g;
    c *= (0.7 + 0.6 * mid.g) * (0.7 + 0.6 * str) + (fine.a - 0.5) * 0.2;
    n = normalize(n0 + bump * 0.8);
    rough = 0.9; spec = 0.02; trans = 0.25;
  } else if (kind == 5) {
    let chip = smoothstep(0.62, 0.68, mid.r + wear * 0.15) * param_wear();
    c = mix(c * (0.9 + 0.2 * broad.r), vec3f(0.25, 0.19, 0.12), chip * 0.8);
    rough = 0.6;
  } else if (kind == 6) {
    c *= 0.8 + 0.4 * broad.g; rough = 0.95; n = normalize(n0 + bump * 0.4);
  } else if (kind == 7) {
    c *= 0.7 + 0.6 * fine.g; rough = 0.9; spec = 0.02;
  } else {
    c *= 0.8 + 0.4 * mid.b; metal = 0.7; rough = 0.45 + 0.2 * mid.g;
  }
  let wet = 1.0 - smoothstep(0.1, 0.4, v.p.y + (mid.r - 0.5) * 0.15);
  c = mix(c, c * vec3f(0.55, 0.56, 0.5), wet);
  c = mix(c, vec3f(0.04, 0.045, 0.02), (1.0 - smoothstep(0.0, 0.15, v.p.y + (fine.g - 0.5) * 0.1)) * 0.7);
  rough = mix(rough, 0.4, wet * 0.8);
  var s = makeSurface(v.p, n);
  s.geoNormal = n0; s.albedo = max(c, vec3f(0.0)) * param_propGain(); s.roughness = rough; s.specular = spec;
  s.metalness = metal;
  s.ao = clamp(ao, 0.05, 1.0); s.transmission = s.albedo * trans;
  ${cut ? 's.alpha = alpha;' : ''}
  return shade(s);
}`;

const PLANT = (gain, tr, wrap) => /* wgsl */ `
struct PV {
  @builtin(position) clip: vec4f, @location(0) p: vec3f, @location(1) pp: vec3f, @location(2) n: vec3f, @location(3) c: vec3f, @location(4) k: vec2f
};
fn hbSway(p: vec3f, k: f32, t: f32) -> vec3f {
  let g = windGust(p.xz, t);
  let ph = sin(t * 1.9 + p.x * 1.3 + p.z * 1.1) * 0.35 + sin(t * 3.1 + p.x * 2.9 - p.z * 2.3) * 0.15;
  let o = frame.windDir * (0.015 + 0.06 * g) * (0.8 + ph) * k * param_sway();
  return p + vec3f(o.x, 0.0, o.y);
}
@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) c: vec3f, @location(3) k: vec4f) -> PV {
  let w = length(k.zw); var o = vec3f(k.z, 0.0, k.w); var cov = 1.0;
  if (w > 0.0) {
    let px = pixelSize(p); let ww = max(w, px * 0.6); cov = clamp(w / ww * 1.3, 0.0, 1.0);
    let side = normalize(cross(vec3f(0.0, 1.0, 0.0), viewDir(p)) + vec3f(1e-5, 0.0, 0.0));
    o = side * ww * select(-1.0, 1.0, k.z + k.w * 0.37 > 0.0);
  }
  let a = hbSway(p, k.x, frame.time) + o;
  return PV(toClip(a), a, hbSway(p, k.x, frame.prevTime) + o, n, c, vec2f(k.y, cov));
}
@fragment fn fs(v: PV) -> SurfaceOut {
  var s = makeSurface(v.p, normalize(v.n));
  s.prevPos = v.pp;
  s.albedo = v.c * ${gain}();
  s.roughness = 0.8; s.specular = 0.015; s.wrap = ${wrap};
  s.transmission = s.albedo * ${tr};
  s.ao = v.k.x; s.alpha = v.k.y;
  return shade(s);
}`;

const attrs = (sizes) => {
  let o = 0;
  return [
    {
      arrayStride: sizes.reduce((a, b) => a + b, 0) * 4,
      attributes: sizes.map((n, i) => {
        const a = { shaderLocation: i, offset: o, format: 'float32x' + n };
        o += n * 4;
        return a;
      }),
    },
  ];
};

export async function init(ctx) {
  const t0 = performance.now(),
    L = ctx.layout;
  const shot = (ctx.shots || []).find((s) => s.name === 'harbour');
  const draws = [],
    stats = {};
  if (!(L.buildings || []).some((b) => b.id === 'boathouse-h1')) return { stats: () => stats };
  const eye = shot ? shot.mid.position : [74.4, 2.1, -65.1];
  const near = (r) => (v) => {
    if (v.kind === 'bake' || v.kind === 'shadow' || v.bake || v.fixed) return true;
    const e = v.lodEye || v.camPos;
    return Math.hypot(e[0] - eye[0], e[2] - eye[2]) < r;
  };
  const add = (label, V, I, o) => {
    if (!I.length) return;
    const vb = ctx.buffer(V, 'vertex'),
      ib = ctx.buffer(I, 'index');
    const n = I.length;
    stats[label] = n / 3;
    draws.push(
      ctx.addDraw({
        label,
        cull: 'none',
        shadow: 'static',
        ...o,
        draw(pass) {
          pass.setVertexBuffer(0, vb);
          pass.setIndexBuffer(ib, 'uint32');
          pass.drawIndexed(n);
        },
      }),
    );
  };
  const H = ctx.get && ctx.get('buildings.harbour');
  if (H) {
    const solid = [],
      nets = [];
    for (const M of build(H.decks)) {
      const V = new Float32Array(M.v),
        I = new Uint32Array(M.i),
        A = [],
        B = [],
        pos = new Float32Array((V.length / STRIDE) * 3),
        lo = [1e9, 1e9, 1e9],
        hi = [-1e9, -1e9, -1e9];
      for (let k = 0; k < V.length / STRIDE; k++)
        for (let a = 0; a < 3; a++) {
          const q = V[k * STRIDE + a];
          pos[k * 3 + a] = q;
          lo[a] = Math.min(lo[a], q);
          hi[a] = Math.max(hi[a], q);
        }
      const C = [];
      for (let t = 0; t < I.length; t += 3) {
        const q = I[t] * STRIDE,
          net = V[q + 11] === 4;
        (net ? B : A).push(I[t], I[t + 1], I[t + 2]);
        if (!net || V[q + 14] > 0.85 || ((t / 3) >> 1) % 2 === 0) C.push(I[t], I[t + 1], I[t + 2]);
      }
      let gap = 4;
      for (const b of H.boats || []) {
        const cx = (lo[0] + hi[0]) / 2,
          cz = (lo[2] + hi[2]) / 2;
        if (Math.hypot(cx - b.c[0], cz - b.c[2]) > b.r + 10) continue;
        for (let k = 0; k < pos.length; k += 9) {
          const x = pos[k],
            y = pos[k + 1],
            z = pos[k + 2];
          if (Math.hypot(x - b.c[0], z - b.c[2]) > b.r + gap) continue;
          for (let j = 0; j < b.pts.length; j += 3) {
            const dx = x - b.pts[j];
            if (dx > gap || dx < -gap) continue;
            const d = Math.hypot(dx, y - b.pts[j + 1], z - b.pts[j + 2]);
            if (d < gap) gap = d;
          }
        }
      }
      stats.boatGap = +Math.min(stats.boatGap ?? 4, gap).toFixed(2);
      if (gap < 0.4) {
        ctx.warn && ctx.warn('harbour gear too close to a moored boat, left out');
        continue;
      }
      solid.push([V, A]);
      nets.push([V, B]);
      stats.cast = H.cast(
        pos,
        new Uint32Array(C),
        lo.map((v, a) => (v + hi[a]) / 2),
        Math.hypot(hi[0] - lo[0], hi[2] - lo[2]) / 2,
      );
    }
    const join = (list) => {
      let nv = 0,
        ni = 0;
      for (const [V, I] of list) {
        nv += V.length;
        ni += I.length;
      }
      const V = new Float32Array(nv),
        I = new Uint32Array(ni);
      let a = 0,
        b = 0;
      for (const [v, i] of list) {
        V.set(v, a);
        for (const k of i) I[b++] = k + a / STRIDE;
        a += v.length;
      }
      return [V, I];
    };
    const common = {
      buffers: attrs([3, 3, 3, 2, 4]),
      contactClass: 'solid',
      maxCascade: 2,
      reflect: true,
      visible: near(90),
    };
    add('harbour-gear', ...join(solid), { ...common, code: PROP(false) });
    add('harbour-nets', ...join(nets), { ...common, code: PROP(true), alpha: 'coverage' });
  }
  if (shot) {
    const Pl = plant(
      ctx.terrain,
      { jetties: L.jetties, buildings: L.buildings, props: L.props, wind: ctx.wind },
      shot.mid,
    );
    Object.assign(stats, Pl.stats);
    const common = {
      buffers: attrs([3, 3, 3, 4]),
      maxCascade: 2,
      reflect: false,
      visible: near(60),
      alpha: 'coverage',
    };
    add('harbour-grass', Pl.grass.v, Pl.grass.i, {
      ...common,
      code: PLANT('param_grassGain', '0.6', '0.35'),
      contactClass: 'turf',
    });
    add('harbour-scrub', Pl.mats.v, Pl.mats.i, {
      ...common,
      code: PLANT('param_matGain', '0.25', '0.2'),
      contactClass: 'shrub',
      alpha: 'opaque',
    });
  }
  await Promise.all(draws.map((d) => d.ready));
  stats.ms = Math.round(performance.now() - t0);
  return {
    stats: () => stats,
    dispose() {
      for (const d of draws) d.remove();
    },
  };
}
