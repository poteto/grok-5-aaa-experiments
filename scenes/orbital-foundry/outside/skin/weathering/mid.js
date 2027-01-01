const W = 3840,
  H = 2048,
  Q = [2, 6, 6];
const LW = 2048,
  LH = 1024,
  NL = 4,
  STEP = 960,
  PAD = 32;
const G = { tone: 1, sheen: 0.3, relief: 0.5, slope: 0.02, grain: 2.5, brk: 0.2, nearK: 0.6, keepW: 0.3 };
let ON = 0;
import * as xm from './x13hm-steel2.js';
export function strength() {
  const v = +(globalThis.__cfg?.midStrength ?? 1);
  if (!Number.isFinite(v)) return 1;
  return v > 1 ? 1 + (Math.min(2, v) - 1) * 0.4 : Math.max(0, v);
}
function unpack(buf) {
  const b = new Uint8Array(buf),
    N = W * H,
    ln = LW * LH * 4,
    out = new Uint8Array(ln * NL).fill(128);
  const pl = new Uint8Array(N);
  for (let ch = 0; ch < 3; ch++) {
    const o = ch * N,
      q = Q[ch],
      lut = new Uint8Array(256);
    for (let i = 0; i < 256; i++) lut[i] = Math.max(1, Math.min(255, 128 + (i - 128) * q));
    for (let j = 0; j < H; j++)
      for (let i = 0, k = j * W; i < W; i++, k++) {
        const a = i ? pl[k - 1] : 128,
          u = j ? pl[k - W] : 128,
          d = i && j ? pl[k - W - 1] : 128;
        const mx = a > u ? a : u,
          mn = a > u ? u : a;
        pl[k] = ((d >= mx ? mn : d <= mn ? mx : a + u - d) + b[o + k]) & 255;
      }
    for (let l = 0; l < NL; l++)
      for (let r = 0; r < LH; r++) {
        const i = Math.min(W - 1, Math.max(0, l * STEP + r - PAD));
        let t = l * ln + r * LW * 4 + ch;
        for (let j = 0, k = i; j < H; j++, k += W, t += 4) out[t] = lut[pl[k]];
      }
  }
  globalThis.__mf?.(pl);
  return out;
}
export function register(kit, env) {
  const s = strength();
  if (s <= 0 || !env.loadBin) return;
  try {
    /*mb:weather*/ const __mbLoad = () => env.loadBin(new URL('./assets/mid.bin', import.meta.url));
    let p = __mbLoad(),
      __mbN = 0;
    p.then(
      (b) => {
        __mbN = b?.byteLength || 0;
      },
      () => {},
    );
    (globalThis.__mbQ ||= []).push([
      'weather',
      () => {
        if (!__mbN) return 0;
        p?.then(
          (__f) => {
            globalThis.__mf?.(__f);
          },
          () => {},
        );
        p = null;
        return __mbN;
      },
    ]);
    kit.textures('skin_weathering', {
      mid: {
        width: LW,
        height: LH,
        layers: NL,
        format: 'rgba8',
        kind: 'data',
        wrap: 'clamp',
        compress: false,
        fallback: [128 / 255, 128 / 255, 128 / 255, 128 / 255],
        data: () =>
          (p || (globalThis.__mb && globalThis.__mb.done && globalThis.__mb.again++, __mbLoad())).then(unpack),
      },
    });
    ON = s;
  } catch (e) {
    console.warn('weathering: no mid layout', e);
  }
}
const f = (v) => (+v).toFixed(5);
/*                                                  */
export function wrap(code) {
  if (!ON || !code.includes('fn sk_wear_steel(')) return code;
  if (xm.on())
    return code.replace('fn sk_wear_steel(', 'fn wx_wear0(') + xm.wrap(shader(ON, code.includes('fn wx_fib(')));
  return code.replace('fn sk_wear_steel(', 'fn wx_wear0(') + shader(ON, code.includes('fn wx_fib('));
}
export function shader(K, hasFib = true) {
  const fib = hasFib
    ? `let D = wx_fib(c, c.h, vec2f(1.0, 0.0), vec2f(1.5, 4.0), 1.0);
      let gr = clamp((D.r + D.g * 0.7 + D.a * 0.5) * ${f(G.grain)}, -1.0, 1.0);`
    : 'let gr = 0.0;';
  return `
fn wx_midAt(h: vec2f, dx: vec2f, dy: vec2f) -> vec3f {
  let q = clamp((h - vec2f(4.0, 2.3)) / vec2f(3.0, 4.0), vec2f(0.0), vec2f(3.9999, 1.0));
  let l = floor(q.x);
  let sc = vec2f(0.25, ${f(STEP / LH / 3)});
  return (tx_layer(TX_skin_weathering_mid, vec2f(q.y, (q.x - l) * ${f(STEP / LH)} + ${f(PAD / LH)}), u32(l), dx.yx * sc, dy.yx * sc).rgb * 255.0 - 128.0) / 127.0;
}
fn sk_wear_steel(c: SkCtx, s0: SkSurf) -> SkSurf {
  var s = wx_wear0(c, s0);
  let q = (c.h - vec2f(4.0, 2.3)) / vec2f(12.0, 4.0);
  if ((c.hull || (c.kind == SK_OWN_STEEL && c.rad < skn_R + 0.15)) && all(q > vec2f(0.0)) && all(q < vec2f(1.0))) {
    let near = 1.0 - smoothstep(0.0007, 0.0016, c.fp);
    var T = wx_midAt(c.h, c.hgx, c.hgy);
    if (near > 0.0) {
      //                                                                                                        
      ${fib}
      let wd = min(abs(s0.aux.x), abs(s0.aux.y));
      let onW = max(1.0 - smoothstep(0.006, 0.016, wd), saturate(s0.aux.w * 1.5) * 0.6);
      let body = T.r * (1.0 + gr * ${f(G.brk)}) * ${f(G.nearK)} + gr * 0.015 * saturate(abs(T.r) * 6.0);
      T = vec3f(mix(T.r, mix(body, T.r * ${f(G.keepW)}, onW), near), T.gb * mix(1.0, mix(0.85, 0.4, onW), near));
    }
    let tg = normalize(vec3f(0.0, -c.hn.z, c.hn.y));
    //                                                                      
    let key = normalize(vec2f(c.L.x, dot(c.L, tg)) + 0.35 * vec2f(c.V.x, dot(c.V, tg)) + vec2f(0.15, 0.1));
    let k = ${f(K)} * saturate((s.metal - 0.5) * 2.5);
    //                                                                           
    let t0 = T.r * ${f(G.tone)} - dot(T.gb, key) * ${f(G.relief * 1.2)};
    let dn = max(-t0, 0.0) * 1.6000;
    let ex = max(dn - 0.4000, 0.0);
    let t = select(-(min(dn, 0.4000) + ex / (1.0 + ex / 0.4500)), t0 * 1.8500, t0 >= 0.0) * k - 0.0060 * k;
    s.albedo *= max(1.0 + t, 0.15);
    s.sheen += max(t, 0.0) * ${f(G.sheen)};
    let g3 = (vec3f(T.g, 0.0, 0.0) + tg * T.b) * ${f(G.slope * 1.6)} * k;
    s.n = normalize(s.n - (g3 - s.n * dot(g3, s.n)));
  }
  return s;
}
`;
}
