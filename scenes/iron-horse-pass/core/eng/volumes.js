//
const VOL_WGSL = /*wgsl*/ `
${[0, 1, 2, 3].map((i) => `@group(3) @binding(${i}) var engVol${i}: texture_2d<f32>;`).join('\n')}
fn engVolOne(v: vec4f, z: f32) -> f32 {
  let a = saturate(v.a); if (a < 0.004) { return 1.0; }
  let zv = a / max(v.b, 1e-9);
  let th = max(0.05 * zv, 0.3);
  let f = smoothstep(zv - th, zv + th, z);
  return exp2(log2(max(1.0 - a, 1e-4)) * f);
}
fn engVolT(p: vec4f) -> f32 {
  let uv = p.xy * frame.res.zw; let z = 1.0 / max(p.w, 1e-7);
  ${[0, 1, 2, 3].map((i) => `let e${i} = engVolOne(textureSampleLevel(engVol${i}, sLin, uv, 0.0), z);`).join(' ')}
  return e0 * e1 * e2 * e3;
}
`;

//
export function wrapParticles(code) {
  if (/@group\(\s*3u?\s*\)|\bfn\s+fs\b[\s\S]*\bfn\s+fs\b/.test(code)) return null;
  const re = /@fragment\s+fn\s+fs\s*\(\s*(\w+)\s*:\s*(\w+)\s*\)\s*->\s*@location\(0u?\)\s*(vec4f|vec4<f32>)/;
  const m = code.match(re);
  if (!m) return null;
  const [, arg, type] = m;
  const st = code.match(new RegExp(`struct\\s+${type}\\s*\\{([^}]*)\\}`));
  if (!st) return null;
  const pf = st[1].match(
    /@builtin\(\s*position\s*\)\s*(?:@invariant\s*)?(\w+)|@invariant\s+@builtin\(\s*position\s*\)\s*(\w+)/,
  );
  if (!pf) return null;
  return (
    code.replace(re, `fn engFsIn(${arg}: ${type}) -> vec4f`) +
    VOL_WGSL +
    `\n@fragment fn fs(${arg}: ${type}) -> @location(0) vec4f { return engFsIn(${arg}) * engVolT(${arg}.${pf[1] || pf[2]}); }\n`
  );
}

export class Volumes {
  constructor(d) {
    this.d = d;
    this.bgl = d.createBindGroupLayout({
      entries: [0, 1, 2, 3].map((binding) => ({ binding, visibility: GPUShaderStage.FRAGMENT, texture: {} })),
    });
    this.none = d
      .createTexture({ size: [1, 1], format: 'rgba16float', usage: GPUTextureUsage.TEXTURE_BINDING })
      .createView();
    this.seen = [];
    this.cache = new Map();
    this.on = true;
  }
  //
  watch(ctx) {
    const A = ctx.lensAux;
    if (!A || A.engWatched || typeof A.acquire !== 'function') return;
    const acq = A.acquire.bind(A);
    A.engWatched = true;
    A.acquire = (name, e, o) => {
      const L = acq(name, e, o);
      if (L && L.view && (L.format || 'rgba16float') === 'rgba16float' && !this.seen.includes(L)) {
        L.engName = name;
        this.seen.push(L);
      }
      return L;
    };
  }
  group() {
    const ls = this.on ? this.seen.filter((L) => !L.dirty).slice(0, 4) : [];
    let m = this.cache;
    for (const L of ls) {
      let n = m.get(L.view);
      if (!n) {
        if (m.size > 8) m.clear();
        m.set(L.view, (n = new Map()));
      }
      m = n;
    }
    let g = m.get(0);
    if (!g) {
      g = this.d.createBindGroup({
        layout: this.bgl,
        entries: [0, 1, 2, 3].map((binding) => ({ binding, resource: ls[binding]?.view || this.none })),
      });
      m.set(0, g);
    }
    return g;
  }
}
