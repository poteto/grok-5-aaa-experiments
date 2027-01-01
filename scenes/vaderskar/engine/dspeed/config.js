export const CONFIG = {
  version: 2,
  changes: {
    'plain-targets': {
      on: true,
      tier: 'core',
      group: 'frame',
      cfg: { safe: ['trees/groundshadow', 'trees/hero-groundshadow'] },
    },
    'solid-first': {
      on: true,
      tier: 'core',
      group: 'frame',
      cfg: { rocks: true, trees: true, slabs: true, shrubs: true },
    },
    'held-reflection': { on: true, tier: 'core', group: 'frame', cfg: { px: 1.5, frames: 4 } },
    'mover-bounds': { on: true, tier: 'core', group: 'frame', cfg: { lo: 308, grid: 260 } },
    'lean-dof': {
      on: true,
      tier: 'core',
      group: 'frame',
      cfg: {
        prep: '@in uniform pu: array<vec4f, 12>; @in smp sLin;fn cocOf(z: f32) -> f32 {\n  let r = pu[8].x * (1.0 - pu[8].y / max(z, 0.05));\n  return clamp(select(r, r * pu[8].w, r > 0.0), -pu[8].z, pu[8].z); }fn fc2(v: vec2f) -> vec2f { return v; }\n@in tex src; @in tex tile; @in texD dep; @out tex dst: rgba16float; @compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) { let sz = textureDimensions(dst); if (any(id.xy >= sz)) { return; } let uv = (vec2f(id.xy) + 0.5) / vec2f(sz);\n      if (textureLoad(tile, vec2i(id.xy) / 8, 0).y < 0.5) { return; }\n      let dn = vec2i(textureDimensions(dep)) - 1; let p = vec2i(fc2(uv) * vec2f(dn + 1));\n      var d = textureLoad(dep, clamp(p, vec2i(0), dn), 0);\n      //\n      d = max(d, max(max(textureLoad(dep, clamp(p + vec2i(1, 0), vec2i(0), dn), 0), textureLoad(dep, clamp(p - vec2i(1, 0), vec2i(0), dn), 0)),\n                     max(textureLoad(dep, clamp(p + vec2i(0, 1), vec2i(0), dn), 0), textureLoad(dep, clamp(p - vec2i(0, 1), vec2i(0), dn), 0))) * 0.999);\n      let z = select(1e5, pu[9].x / d, d > 0.0);\n      textureStore(dst, id.xy, vec4f(min(textureLoad(src, id.xy, 0).rgb, vec3f(200.0)), cocOf(z))); }',
        gather:
          '@in uniform pu: array<vec4f, 12>; @in smp sLin;@in tex src; @in tex tile; @in tex orig; @out tex dst: rgba16float; @compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) { let sz = textureDimensions(dst); if (any(id.xy >= sz)) { return; } let uv = (vec2f(id.xy) + 0.5) / vec2f(sz);\n      if (textureLoad(tile, vec2i(id.xy) / 8, 0).x < 0.5) { textureStore(dst, id.xy, vec4f(min(textureLoad(orig, id.xy, 0).rgb, vec3f(200.0)), 1.0)); return; }\n      let ip = vec2i(id.xy); let n = vec2i(sz) - 1; let c0 = textureLoad(src, ip, 0);\n      let T = textureLoad(tile, ip / 8, 0).xy;\n      let r0 = abs(c0.a); let R = max(r0, T.x);\n      if (R < 0.6) { textureStore(dst, id.xy, vec4f(c0.rgb, 1.0)); return; }\n      let N = i32(clamp(R * R * 3.0, 8.0, 48.0));\n      var dir = vec2f(0.92, 0.39); let rot = mat2x2f(-0.73736, 0.67549, -0.67549, -0.73736);\n      var bg = vec3f(0.0); var bw = 0.0; var fg = vec3f(0.0); var fw = 0.0;\n      let area = R * R / f32(N); let inv = 1.0 / vec2f(sz);\n      for (var i = 0; i < N; i++) {\n        let dist = sqrt((f32(i) + 0.5) / f32(N)) * R; let o = dir * dist; dir = rot * dir;\n        let s = textureSampleLevel(src, sLin, uv + o * inv, 0.0);\n        let a = textureLoad(src, clamp(ip + vec2i(round(o)), vec2i(0), n), 0).a;\n        let rs = abs(a);\n        if (a < c0.a - 1.0) {\n          //\n          let k = saturate(rs - dist + 0.5) * area / max(rs * rs, 1.0);\n          fg += s.rgb * k; fw += k;\n        } else {\n          //\n          let rr = select(rs, min(rs, r0), a > c0.a);\n          let w = saturate(rr - dist + 0.5);\n          bg += s.rgb * w; bw += w;\n        }\n      }\n      var o = mix(c0.rgb, bg / max(bw, 1e-4), select(0.0, smoothstep(0.5, 1.6, r0), bw > 0.0));\n      if (fw > 0.0) { o = mix(o, fg / fw, saturate(fw) * smoothstep(0.8, 2.0, T.x)); }\n      textureStore(dst, id.xy, vec4f(o, 1.0)); }',
      },
    },
    'contact-reuse': { on: true, tier: 'core', group: 'frame', cfg: { every: 2 } },
    'contact-2': {
      on: false,
      tier: 'extra',
      group: 'frame',
      live: true,
      cfg: { knobs: true, params: { 'light.contactQuality': 2 }, from: { 'light.contactQuality': 3 } },
    },
    'rest-lens': {
      on: true,
      tier: 'core',
      group: 'frame',
      cfg: {
        most: 1.1,
        shots: {
          water: {
            from: [-315.09, 1.55, -278.79],
            to: [-316.65, 1.65, -274.81],
            at: [-271.75, 2.74, -243.88],
            fov: 21,
            z: 9.44,
          },
          shore: {
            from: [-29.63, 3.41, -42.61],
            to: [-28.39, 3.46, -43.25],
            at: [-34.53, 2.28, -66.26],
            fov: 31,
            z: 5.99,
          },
          harbour: { from: [73.65, 2.1, -65.19], to: [75.16, 2.1, -64.98], at: [87.8, 1.94, -87.38], fov: 30, z: 7.6 },
        },
      },
    },
  },
};
