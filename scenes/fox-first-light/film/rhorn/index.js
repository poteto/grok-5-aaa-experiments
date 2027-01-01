import { uniformBuffer, generateMips } from '../../engine/gpu.js';

export const HORN = {
  k: 1,
  rib: 1,
  flank: 0.8,
  cut: 1,
  gully: 2.0,
  gullySun: 0,
  model: 2.4,
  rock: 0.45,
  bounce: 1,
  warm: 0.6,
  air: 1.15,
  edge: 0.6,
  split: 0.6,
  lift: 0.8,
  face: 0.6,
  hold: 0,
  edgeW: -0.2,
  cutL: 0.6,
  brk: 1,
  chute: 0.7,
  grain: 0.8,
  soft: 0.6,
  rough: 1,
};

const HEAD = /* wgsl */ `
@group(2) @binding(9) var hnF: texture_2d<f32>;   // upper half: broken flank, broken openness, bounce. lower half: smooth flank, smooth openness, snow chutes
fn hnAt(uv: vec2f, half_: f32, l: f32) -> vec3f { let q = clamp(uv, vec2f(0.002), vec2f(0.998)); return textureSampleLevel(hnF, linearSmp, vec2f(q.x, (q.y + half_) * 0.5), min(l, 6.0)).xyz; }
@group(2) @binding(10) var<uniform> HU: array<vec4f, 6>;
`;

function formBody(src) {
  let s = src;
  const miss = [];
  const rep = (a, b) => {
    if (!s.includes(a)) {
      miss.push(a);
      return;
    }
    s = s.replace(a, () => b);
  };
  rep('@group(2) @binding(8) var rkB: texture_2d<f32>;', HEAD + '@group(2) @binding(8) var rkB: texture_2d<f32>;');
  rep(
    'var rDone = 0.0;',
    `var rDone = 0.0; var hL = 0.0; var hCut = 0.0;
  let hK = saturate(HU[0].x) * rK1;
  var hM = vec3f(0.5, 0.5, 0.0); var hR = vec3f(0.5, 0.5, 0.0); var hCh = 0.0;
  if (hK > 0.0) { hR = hnAt(rkuv, 0.0, max(rkl - 0.6, 0.0)); let s = hnAt(rkuv, 1.0, max(rkl - 0.6, 0.0)); hM = vec3f(s.xy, hR.z); hCh = s.z; }
  let hRg = saturate(HU[4].z);
  let hUp = smoothstep(400.0, 650.0, wp.y) * (1.0 - 0.85 * smoothstep(1150.0, 1380.0, wp.y));
  // the horn's own fine relief and rock breakup, used to cut every smooth edge
  let hFine = clamp(((rA0.x - rAb.x) + (rA0.y - rAb.y)) * 3.0, -1.0, 1.0);
  let hBrk = clamp((rA0.w - rAb.w) * 4.0 + (hR.x - hM.x) * 2.0, -1.0, 1.0) * HU[5].x * hRg;
  // ribs: a crisp band of shade along the flank turned from the key
  let hRy = clamp(rib.y, -2.0, 2.0) + hBrk * 0.2;
  let hRibS = smoothstep(-0.2, -0.35, hRy) * smoothstep(-1.55, -1.4, hRy) * smoothstep(-0.75, -0.6, rib.x + hBrk * 0.15);
  // couloirs: the wall turned from the key is shaded, the far wall keeps the light
  let hCy = clamp(cou.y, -2.0, 2.0) + hBrk * 0.2;
  let hCouIn = smoothstep(-0.2, -0.05, cou.x + hBrk * 0.15);
  let hCouS = hCouIn * smoothstep(0.05, 0.2, hCy);
  let hFl = hM.x * 2.0 - 1.0;
  let hFlS = smoothstep(-0.5, -0.62, hFl) * HU[0].z;
  let hSide = saturate(max(max(hRibS, hCouS) * HU[0].y, hFlS) * hUp) * hK;
  let hFace = smoothstep(0.05, 0.4, hFl);
  // in shade the same flanks are broken into short angular chutes and ledges
  let hG = hFine * 0.25 * HU[5].z * hRg;
  let hFs = mix(hFl, hR.x * 2.0 - 1.0, hRg) + hG;
  let hFaceS = smoothstep(mix(0.05, 0.1, hRg), mix(0.4, 0.3, hRg), hFs);
  let hDeep = (1.0 - smoothstep(0.0, 0.5, mix(hM.y, hR.y, hRg) - hG * 0.25)) * hK;`,
  );
  rep(
    'let rE = max(RU[8].z, RU[8].z * (1.0 + rkl * 0.6));',
    'let rE = max(RU[8].z, RU[8].z * (1.0 + rkl * 0.6)) * mix(1.0, 0.6, saturate(HU[2].w) * hK);',
  );
  rep(
    'let rF1 = mix(rF0,',
    'let hTk = HU[5].y * hK * hRg * (1.0 - smoothstep(0.4, 1.0, hL)) * (1.0 - 0.7 * rLow);\n    let hTop = smoothstep(940.0, 1060.0, wp.y);\n    let hT0 = clamp((rA0.w - rAw.w) * 1.2, -0.5, 0.3) - 0.25 * smoothstep(0.5, 0.9, hR.x * 2.0 - 1.0);\n    let hTeeth = mix(hT0, clamp((rA0.w - rAw.w) * 0.8, 0.0, 0.3), hTop) * hTk;\n    hCh = saturate(hCh * 1.4) * saturate(hTk * 1.4) * hTop;\n    let rF2 = hTeeth + mix(rF0,',
  );
  rep(
    'let rCov = smoothstep(-rE, rE, rF1);',
    'let rF1 = mix(rF2, min(rF2, -0.12), hCh);\n    let rCov = smoothstep(-rE, rE, rF1);',
  );
  return { code: s, miss };
}

function formLate(code) {
  const a = 'rDone = flA; }',
    b0 = 'let col = o.sun + o.amb;',
    c0 = 'setAmbientFraction(o.amb * 0.8, col);';
  const c1 = 'setAmbientFraction(fgFr, col);',
    m1 = code.includes(c1) && code.match(/var col = o\.sun \+ o\.amb;\n\s*if \(fgView\(\)[^\n]*\}/);
  const b = m1 ? m1[0] : b0,
    c = m1 ? c1 : c0,
    fr = m1 ? 'fgFr' : 'o.amb * 0.8';
  const miss = [a, b, c, 'fn flAlpPost(', 'fn flPeakShade(', 'var hL'].find((n) => !code.includes(n));
  if (miss) {
    console.warn('[horn] skipped, missing ' + miss);
    return code;
  }
  const head = m1
    ? `${b}\n  var hFr = fgFr;\n  let gw = select(hK * (1.0 - 0.8 * rWood), 0.0, fgView() > 0.0 && fgw > 0.0);`
    : 'var col = o.sun + o.amb; var hFr = o.amb * 0.8;\n  let gw = hK * (1.0 - 0.8 * rWood);';
  return code
    .replace(
      a,
      () => `rDone = flA; }
    if (hK > 0.0) {
      // only the shaded sides move; the lit sides keep their light
      // firm up the edge between light and shade
      let sp = smoothstep(0.3, 0.7, flL);
      flL = mix(flL, mix(flL * 0.8, max(flL, 1.4), sp), saturate(HU[3].x) * hK * (1.0 - smoothstep(1.2, 1.8, flL)));
      let on = smoothstep(0.6, 1.0, flL);
      let cut = saturate(HU[0].w) * smoothstep(0.3, 0.7, hSide) * on * (1.0 - HU[3].w * smoothstep(2.0, 3.5, flL));
      hCut = cut;
      flL *= (1.0 - cut);
    } hL = flL;`,
    )
    .replace(
      b,
      () => `${head}
  if (gw > 0.003 && flP(80).x > 0.0) {
    let la = max(rkLum(o.amb), 1e-5); let ls = rkLum(o.sun);
    let fa = saturate(la / max(la + ls, 1e-5));
    let ratio = ls / la * mix(1.0, 0.6, rRock);
    // a close stand-in for the air in front of the horn
    let A = flP(80); let R = flP(86); let Hi = flP(84);
    let r = length(wp.xz - flP(81).xy);
    let x = max(log2(max(dist, 60.0) / 60.0), 0.0);
    let up = saturate((wp.y - R.x) / R.y);
    let rng = smoothstep(R.z * 0.55, R.z * 0.95, r);
    let hf = max(wp.y - R.x, 0.0) / (R.y * 0.16);
    let od = min((0.011 * x * x + 0.03 * x) * A.y * mix(1.0, R.w, smoothstep(0.1, 0.7, up) * rng) + 0.55 * flP(88).w * rng * exp(-hf * hf * 0.8 - hf * 0.4), flP(82).w);
    let T = clamp(exp(-od), 0.2, 1.0);
    let G2 = max(mix(flAlpPost(wp), flP(29).rgb * flPeakShade(wp, dist), fa), vec3f(0.05));
    let surf = col * G2 * T;
    let air = Hi.rgb * Hi.w * (1.0 - T);
    // shade as the grade will read it, so half-lit faces are left alone
    let s0 = surf + air;
    let wm = (s0.r - s0.b) / max(max(s0.r, s0.b), 1e-5);
    let shade = max((1.0 - smoothstep(HU[4].x, HU[4].x + 0.2, wm)) * (1.0 - smoothstep(0.6, 1.4, hL) * 0.7), hCut);
    let bw = saturate(hM.z * HU[2].x) * shade * (1.0 - 0.7 * rRock) * gw;
    // gullies sink into cool depth
    let deep = max(hDeep, hCouIn * mix(0.4, 0.3, hRg) * hUp * hK);
    let occ = 0.4 * deep * HU[1].x * mix(HU[1].y, 1.0, shade) * (1.0 - 0.6 * bw);
    // flanks in shade: the turned-away side darkens more than the facing side lifts
    let away = smoothstep(-0.05, mix(-0.35, -0.25, hRg), hFs);
    let ease = 1.0 - 0.3 * saturate(HU[5].w) * hRg;
    let grain = -0.1 * hFine * HU[5].z * hRg;
    let mdl = ((0.35 * max(away, max(hRibS, hCouS) * mix(0.8, 0.5, hRg) * hUp) - HU[3].z * hFaceS * (1.0 - hDeep) * (1.0 - rRock)) * ease + grain) * HU[1].z * shade * (1.0 - 0.6 * smoothstep(1100.0, 1350.0, wp.y));
    let rk_ = HU[1].w * rRock * shade * (1.0 - 0.7 * smoothstep(1000.0, 1300.0, wp.y));
    let g = clamp(mix(1.0 - (occ + mdl + rk_) * (1.0 - 0.8 * rWood), 1.15, hCh * 0.8), 0.4, 1.5);
    let tint = g * mix(vec3f(0.86, 0.98, 1.16), vec3f(1.0), saturate((g - 0.4) / 0.6));
    var o2 = surf * tint + air * HU[2].z * (tint - 1.0);
    // lit snow holds its brightness; cut sides settle into clean cool shade
    let litK = smoothstep(HU[4].x + 0.1, HU[4].x + 0.4, wm) * smoothstep(0.6, 1.2, hL) * (1.0 - hCut);
    o2 *= mix(vec3f(1.0), vec3f(1.1, 1.0, 0.9) * (1.0 + HU[3].y), litK * (0.6 + 0.4 * hFace) * (1.0 - 0.6 * rRock) * gw);
    if (hCut > 0.0) {
      let sc = max(o2, vec3f(0.0)) + air;
      let want = vec3f(0.72, 0.97, 1.5) / rkLum(vec3f(0.72, 0.97, 1.5)) * rkLum(sc) * HU[4].y;
      o2 = mix(o2, want - air, hCut * gw);
    }
    if (bw > 0.0) {
      // a little light off sunlit snow, leaning warm without crossing into alpenglow
      let seen = max(o2, vec3f(0.0)) + air;
      let lt = max(rkLum(seen), 1e-5);
      let hue = mix(seen / lt, vec3f(1.4, 0.97, 0.6), saturate(HU[2].y));
      let add = hue / max(rkLum(hue), 1e-5) * lt * 0.4 * bw * max(HU[2].x, 1.0);
      let s3 = seen + add;
      let w0 = (seen.r - seen.b) / max(max(seen.r, seen.b), 1e-5);
      let w1 = (s3.r - s3.b) / max(max(s3.r, s3.b), 1e-5);
      let back = saturate((w1 - max(w0, -0.2)) / max(w1 - w0, 1e-3));
      o2 += mix(add, seen / lt * rkLum(add), back);
    }
    col = max(o2 / T, col * G2 * 0.15) / G2;
    hFr = col * fa * 0.8;
  }`,
    )
    .replace(c, 'setAmbientFraction(hFr, col);');
}

let pending = null;

async function loadForm() {
  const r = await fetch(new URL('./form.bin', import.meta.url));
  if (!r.ok) throw new Error('missing form.bin');
  let b = new Uint8Array(await r.arrayBuffer());
  if (b[0] === 0x1f && b[1] === 0x8b)
    b = new Uint8Array(
      await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(),
    );
  const h = new DataView(b.buffer, b.byteOffset, 8),
    width = h.getUint32(0, true),
    height = h.getUint32(4, true),
    n = width * height;
  if (b.length !== 8 + n * 3) throw new Error('bad form.bin');
  const data = new Uint8Array(n * 4).fill(255);
  for (let c = 0; c < 3; c++) {
    const s = 8 + c * n;
    for (let j = 0, k = 0; j < height; j++) {
      let a = 0,
        d = 0;
      for (let i = 0; i < width; i++, k++) {
        const u = j ? b[s + k - width] : 0;
        a = (b[s + k] + a + u - d) & 255;
        d = u;
        b[s + k] = a;
        data[k * 4 + c] = a;
      }
    }
  }
  return { width, height, data, close() {} };
}
export const fetchForm = () => (pending ||= loadForm());

let inner = null,
  extra = null;
export function beforeLayouts(dev) {
  if (!dev || inner) return;
  const own = Object.hasOwn(dev, 'createBindGroupLayout'),
    mk = dev.createBindGroupLayout;
  const w = function (d) {
    if (extra && d?.entries) d.entries = [...d.entries, ...extra];
    return mk.call(this, d);
  };
  dev.createBindGroupLayout = w;
  inner = () => {
    inner = null;
    if (dev.createBindGroupLayout === w) {
      if (own) dev.createBindGroupLayout = mk;
      else delete dev.createBindGroupLayout;
    }
  };
}
function withEntries(dev, add, make) {
  beforeLayouts(dev);
  extra = add;
  try {
    return make();
  } finally {
    extra = null;
    inner();
  }
}

function armLate(r, after) {
  const base = r.keyLate,
    d = base && Object.getOwnPropertyDescriptor(r, 'keyLate');
  if (!d || !d.configurable || !('value' in d)) return () => {};
  let cur = base;
  Object.defineProperty(r, 'keyLate', {
    configurable: true,
    enumerable: d.enumerable,
    get: () => cur,
    set: (v) => {
      cur = v && v !== base ? (c, label) => after(v(c, label), label) : v;
    },
  });
  return () => {
    Object.defineProperty(r, 'keyLate', { ...d, value: base });
  };
}

export async function hornForm(ctx, dev) {
  const none = {
    layout: (make) => {
      inner?.();
      return make();
    },
    bg: [],
    body: (c) => c,
    arm() {},
    disarm() {},
    write() {},
  };
  try {
    if (ctx.options?.horn === false || ctx.options?.horn === 0) return none;
    const bmp = await fetchForm();
    pending = null;
    const nx = bmp.width,
      ny = bmp.height;
    const t = dev.createTexture({
      size: [nx, ny],
      format: 'rgba8unorm',
      mipLevelCount: Math.floor(Math.log2(Math.max(nx, ny))) + 1,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
      label: 'hornForm',
    });
    dev.queue.writeTexture({ texture: t }, bmp.data, { bytesPerRow: nx * 4 }, [nx, ny]);
    bmp.close?.();
    generateMips(dev, t);
    const ub = uniformBuffer(dev, 96, 'hornU'),
      U = new Float32Array(24),
      U0 = new Float32Array(24).fill(NaN);
    const P = ((ctx.world.tunables ||= {}).horn = {
      ...HORN,
      ...(typeof ctx.options?.horn === 'object' ? ctx.options.horn : {}),
    });
    const st = (ctx.world.horn = { on: false });
    const write = () => {
      U.set([
        P.k,
        P.rib,
        P.flank,
        P.cut,
        P.gully,
        P.gullySun,
        P.model,
        P.rock,
        P.bounce,
        P.warm,
        P.air,
        P.edge,
        P.split,
        P.lift,
        P.face,
        P.hold,
        P.edgeW,
        P.cutL,
        P.rough,
        0,
        P.brk,
        P.chute,
        P.grain,
        P.soft,
      ]);
      if (U.some((v, i) => v !== U0[i])) {
        U0.set(U);
        dev.queue.writeBuffer(ub, 0, U);
      }
    };
    write();
    const lay = [
      { binding: 9, visibility: 2, texture: {} },
      { binding: 10, visibility: 2, buffer: {} },
    ];
    let off = null;
    return {
      layout: (make) => withEntries(dev, lay, make),
      bg: [
        { binding: 9, resource: t.createView() },
        { binding: 10, resource: { buffer: ub } },
      ],
      body(c) {
        const r = formBody(c);
        if (r.miss.length) {
          console.warn('[horn] skipped, missing ' + r.miss[0]);
          return c;
        }
        return r.code;
      },
      arm(r) {
        off = armLate(r, (c, label) => {
          if (label !== 'rockDense' || !c.includes('var hL')) return c;
          const o = formLate(c);
          st.on = o !== c;
          return o;
        });
      },
      disarm() {
        if (off) {
          off();
          off = null;
        }
      },
      write,
    };
  } catch (e) {
    console.warn('[horn] ' + (e?.message || e));
    return none;
  }
}
