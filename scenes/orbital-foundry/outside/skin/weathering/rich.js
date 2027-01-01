import * as macro from './macro.js';

const M = {
  site: { a: [5, 3.4, 10.6, 6.1], b: [10.6, 2.75, 15.8, 5.95], w: 2048, h: 1024 },
  fibre: { w: 512, h: 512, mean: [0.1941, 0.1504, 0.1409, 0.3229] },
};
const f = (v) => (+v).toFixed(4);
const v2 = (a, b) => `vec2f(${(+a).toFixed(6)}, ${(+b).toFixed(6)})`;
const gain = (c) => {
  const v = +(c?.rich ?? 1.5);
  return Number.isFinite(v) ? Math.min(2, Math.max(0, v)) : 1;
};
let ON = false,
  FINE = 0;
export function register(kit, env) {
  if (gain(env.cfg) <= 0 || !(+env.wear > 0.001) || !env.loadBin) return;
  const load = (n) => {
    const p = env.loadBin(new URL(`./assets/${n}.bin`, import.meta.url));
    p.catch(() => {});
    return () => p.then((b) => new Uint8Array(b));
  };
  FINE = macro.register(kit, env) ? macro.gain(env.cfg) : 0;
  try {
    kit.textures('skin_weathering', {
      ...(FINE
        ? {}
        : {
            site: {
              width: M.site.w,
              height: M.site.h,
              format: 'rgba8',
              kind: 'data',
              wrap: 'clamp',
              compress: false,
              fallback: [0, 0, 0, 0],
              data: load('site'),
            },
          }),
      fibre: {
        width: M.fibre.w,
        height: M.fibre.h,
        format: 'rgba8',
        kind: 'data',
        wrap: 'repeat',
        compress: false,
        fallback: M.fibre.mean,
        data: load('fibre'),
      },
    });
    ON = true;
  } catch (e) {
    console.warn('weathering: no wear maps', e);
  }
}
/*                                                                               */
export function plan(L, env) {
  const k = gain(env.cfg);
  if (!ON || k <= 0 || L.w1 <= 0) return null;
  const x0 = M.site.a[0],
    x1 = M.site.b[2],
    y0 = M.site.b[1],
    y1 = M.site.a[3];
  return {
    k,
    bake: `  hand = 0.0;
  if (!(x > ${f(x0)} && x < ${f(x1)} && y > ${f(y0)} && y < ${f(y1)})) {
  for (var i = 0; i < wx_thr_N + wx_vents_N; i++) {
    var v: vec4f; var len = 2.2;
    if (i < wx_thr_N) { v = wx_thr[i]; v.w *= 0.6; } else { v = wx_vents[i - wx_thr_N]; len = 1.6; }
    let d = p - v.xy;
    if (abs(d.x) > 3.5 || abs(d.y) > 3.5) { continue; }
    let fd = normalize(vec2f(-1.0, -select(0.3, -0.3, v.y < 0.0)));
    let t = dot(d, fd); let a = dot(d, vec2f(-fd.y, fd.x));
    let w = v.w * 0.8 + 0.14 * max(t, 0.0);
    let st = wx_vn(vec2f(t * 1.2 + f32(i) * 9.0, a / w * 3.0), 171u);
    hand = max(hand, (1.0 - wx_ss(0.3, 1.1, abs(a) / w + (st - 0.5) * 0.6)) * wx_ss(0.0, v.w + 0.2, t) * (1.0 - wx_ss(0.2, len * (0.6 + 0.6 * st), t)) * (0.5 + 0.6 * st) * v.z);
  }
  hand = saturate(hand * wx_W1);
  }
`,
    smear: '',
  };
}
export function code(L) {
  const k = L.rich.k,
    A = M.site.a,
    B = M.site.b,
    o4 = (e) => v2(e[0], e[1]),
    s4 = (e) => v2(1 / (e[2] - e[0]), 1 / (e[3] - e[1]));
  const m = M.fibre.mean;
  const o = base(L, k, A, B, o4, s4, m);
  if (!FINE) return o;
  const X = macro.code(k, FINE);
  return { ...o, head: o.head + X.head, site: X.site, apply: X.apply, heat: X.heat };
}
function base(L, k, A, B, o4, s4, m) {
  const st = L.streaks[0],
    sb = st ? Math.abs(st.b) : 0;
  return {
    head: `const wx_RK = ${f(k)};
//                                 
fn wx_fib(c: SkCtx, p: vec2f, d: vec2f, sc: vec2f, sg: f32) -> vec4f {
  let g = vec2f(1.0, sg);
  return tx_sample(TX_skin_weathering_fibre, wx_rot(p, d) * sc, wx_rot(c.hgx * g, d) * sc, wx_rot(c.hgy * g, d) * sc) - vec4f(${m.map(f).join(', ')});
}
`,
    site: `    var G = vec2f(0.0);
    let gf = c.h.x >= ${f(B[0])}; let gs = select(${s4(A)}, ${s4(B)}, gf);
    let guv = (c.h - select(${o4(A)}, ${o4(B)}, gf)) * gs;
    if (all(guv > vec2f(0.0)) && all(guv < vec2f(1.0))) { let T = tx_sample(TX_skin_weathering_site, guv, c.hgx * gs, c.hgy * gs); G = select(T.rg, T.ba, gf); }
`,
    early: 'if (F.r < 0.015 && F.b < 0.012 && F.a < 0.01 && G.x + G.y < 0.004) { return s; }',
    heat: `      var fb: f32;
      if (H > 0.06 && c.fp < 0.05) {
        // sharper strands drawn along the body
        let d = vec2f(-0.985, select(-0.17, 0.17, c.h.y < 0.0));
        let D = wx_fib(c, c.h, d, vec2f(0.22, 0.45), 1.0) * min(wx_RK, 1.6);
        fb = D.a * 0.8 + D.g * 0.7 + D.r * 0.5;
        H = max(H + fb * 0.11 * body, 0.0); grain += fb;
      }`,
    apply: `    //                                           
    if (F.b > 0.012) { let q = F.b * wx_RK; s.albedo *= 1.0 - 0.3 * q; s.rough += 0.06 * q; }
    //                                                                                    
    if (G.x + G.y > 0.004) {
      let bare = saturate((s.metal - 0.5) * 2.5) * (1.0 - 0.6 * saturate(s.aux.z));
      let far = 1.0 + 0.8 * saturate((c.fp - 0.003) / 0.012);
      let r = min(G.x * wx_RK, 1.4) * bare; let q = min(G.y * 1.3 * wx_RK * far, 1.4) * bare;
      s.albedo = mix(s.albedo, s0.albedo, 0.5 * saturate(max(r, q))) * (1.0 + 0.12 * r) * (1.0 - 0.4 * q);
      s.rough += 0.07 * r + 0.05 * q;
      s.sheen = max(s.sheen, min(0.25, s.sheen + 0.15 * r));
    }
`,
    smear: `F.g *= ${f(Math.max(0.1, 1 - 0.9 * k))};`,
    tile: `    if (F.r > 0.01 && fpm < 0.12) {
      let p = vec2f(hb.x, abs(hb.y));
      let long = ${st ? `p.y > ${f(sb - 0.6)} && p.y < ${f(sb + st.k + 1.0)} && p.x < ${f(st.x + 0.2)}` : 'false'};
      let d = select(normalize(vec2f(-0.55, 0.8)), vec2f(-0.999, 0.05), long);
      let D = wx_fib(c, p, d, select(vec2f(0.5, 0.6), vec2f(0.2, 0.35), long), -1.0) * min(wx_RK, 1.5);
      fib = max(1.0 + D.g * 0.9 + D.r * 0.7 + D.a * 0.6, 0.0);
    }`,
  };
}
