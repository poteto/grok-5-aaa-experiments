import * as KIT from '../../l2/kit.js';
import { EXTRA } from '../mats.js';
import { AW, AH, LAYERS, CUSHIONS, CELLS, genWgsl } from './l2-paytex-gen.js';
const cfg = globalThis.__cfg?.paytex || {},
  MID = globalThis.__cfg?.midStrength ?? 1,
  f = (v) => (+v).toFixed(5),
  t0 = performance.now();
function handed() {
  const G2 = globalThis,
    own = G2.__payGeoRelief || {},
    on = !KIT.off('paygeo') && !!G2.__lod && (G2.__lodRules || []).some((r) => r?.owner === 'paygeo'),
    out = ['pad', 'quilt', 'jacket'].map((k) => +(cfg.geo ?? (on && (own[k] ?? 1) ? 1 : 0)));
  return ((KIT.L2.stats.paytexHandover = out.join('')), [...out, 0]);
}
const TX =
  globalThis.__cfg?.payload?.off || KIT.off('paytex') || MID === 0
    ? null
    : KIT.stream('pay.surf', {
        rect: [0, 0, AW, AH],
        texel: 14e-5,
        layers: LAYERS,
        pack: 'lean',
        far: { bias: 0.4, from: 0.0015, to: 0.003 },
        mode: 'multiply',
        layout: handed,
        detail: genWgsl(),
        fallback: { color: 1, rough: 0 },
      });
TX &&
  KIT.add({
    name: 'in.paytex',
    kind: 'texture',
    cost: [
      [0, 0],
      [1, 0.08],
    ],
    weight: 1.2,
  });
const G = {
    pad: 1.19,
    liner: 0.95,
    web: 0.93,
    harness: 0.95,
    metal: 1.06,
    far: 1,
    paint: 1.04,
    cell: 0.95,
    tape: 0.95,
    ...(cfg.g || {}),
  },
  EXTRA_MAP = {
    hTapeS: [4, 0.3, 10],
    hKapton: [2, 0, 2],
    hDish: [12, 0, 0],
    hGreyL: [5, 0.5, 11],
    hDark: [5, 0.4, 3],
    umbJacket: [16, 0, 0],
    cradleSpring: [4, 0.4, 13],
  },
  VARIANT = { hSpring: 13, hRace: 12, hCableW: 1, hBrass: 10 };
function tag(T) {
  if (TX) {
    for (const k in VARIANT)
      T[k]?.params && (T[k].params = [T[k].params[0], T[k].params[1], VARIANT[k], T[k].params[3]]);
    for (const k in EXTRA_MAP)
      if (T[k] && !T[k].shader) {
        const [m, a, c] = EXTRA_MAP[k];
        T[k].params = [a, 0, c, 100 + m];
      }
  }
}
const deg = Math.PI / 180,
  PADS = [
    [90, 0.35, 0.1],
    [-12, 0.37, 0.09],
    [192, 0.37, 0.09],
    [270, 0.35, 0.1],
  ],
  SHARE = [0, 1, 1, 0, 4, 5, 5, 4, 8],
  slot = Array.from({ length: 15 }, (_, i) => {
    let b = 0,
      bd = 1e9;
    return (
      CUSHIONS.forEach((c, k) => {
        const u = i * 0.48 + 0.1,
          d = Math.max(c.u0 - u, u - c.u0 - c.nu * 0.16, 0);
        d < bd && ((bd = d), (b = k));
      }),
      b
    );
  }),
  BODY = TX
    ? `
${KIT.qWgsl('paytex')}
const pt_pads = array<vec4f, 4>(${PADS.map(([a, r, l]) => `vec4f(${f(Math.cos(a * deg))}, ${f(Math.sin(a * deg))}, ${f(r)}, ${f(l)})`).join(', ')});
const pt_cush = array<vec4f, 15>(${slot
        .map((k) => {
          const c = CUSHIONS[k],
            o = CUSHIONS[SHARE[k]];
          return `vec4f(${f(o.x - c.u0)}, ${f(o.y)}, ${f(c.u0 - 0.16)}, ${f(c.u0 + c.nu * 0.16 + 0.16)})`;
        })
        .join(', ')});
fn pt_wrap(uv: vec2f, o: vec2f, n: vec2f) -> vec2f { return o + fract(uv / n) * n; }
fn pt_near(d: f32, r: f32) -> f32 { return 1.0 - smoothstep(r * 0.4, r, d); }
//                                                                                                     
fn pt_cause(p: vec3f) -> f32 {
  if (p.y > 1.0) {
    let q = vec3f(abs(p.x + 0.5), p.y - 1.47, p.z - 2.013);
    let joint = pt_near(length(vec3f(min(abs(q.x - 0.44), abs(q.x - 0.7)), q.y, abs(q.z) - 0.436)), 0.2);
    let hold = pt_near(length(vec3f(max(abs(q.x - 0.22) - 0.05, 0.0), q.y, q.z - 0.436)), 0.09);
    return max(max(joint, hold), pt_near(length(p - vec3f(-1.2, 1.68, 2.51)), 0.22));
  }
  return pt_near(abs(length(p.xz) - 0.19), 0.07) * max(pt_near(abs(p.y), 0.05), pt_near(abs(p.y + 0.34), 0.04));
}
fn pt_surf(s0: MkSurf, i: MkIn, x: MkExtra) -> MkSurf {
  var s = s0;
  let w0 = i32(x.extra.w + 0.5); let mode = select(w0, w0 - 100, w0 >= 100);
  let z0 = i32(x.extra.z + 0.5); let small = z0 >= 10 || mode == 14 || mode == 15; let vr = select(z0, z0 - 10, z0 >= 10);
  let la = length(i.dpx); let lb = length(i.dpy);
  let fo = clamp(max(la, lb), 2e-5, 1.0);
  let f = clamp(max(min(la, lb), fo / 3.0), 2e-5, 1.0);
  let ch = select(0.0, i.edge, i.edge < 1.5);
  let wear = clamp(x.extra.x * 1.25, 0.3, 1.0);

  //                                                                                      
  var fade = 0.0; var cheap = vec2f(1.0, 0.0);
  if (small || mode == 4 || mode == 5 || mode == 8 || mode == 16) {
    let Q = saturate(l2q_paytex());
    let reach = select(select(0.004, ${f(cfg.metal ?? 0.0017)}, mode == 4) * (1.0 + 1.5 * Q), 0.0013 * (1.0 + Q), small);
    if (f > reach * 0.75) {
      fade = smoothstep(reach * 0.75, reach, f);
      if (mode == 4) {
        let b = i.uv.y / 0.045 + i.seed * 7.0; let h = mk_h2(vec2i(i32(floor(b)), 1), 62u) - 0.5;
        let k = wear * (1.0 - smoothstep(0.006, 0.012, f));
        let e = mk_line((fract(b) - 0.1) * 0.045, 0.002, f) * step(0.1, h);
        cheap = vec2f(((1.0 + h * 0.4 * k) * (1.0 - 0.35 * e * k) + 0.2 * ch) * ${f(G.far)}, h * 0.2 * k - 0.1 * ch);
      } else if (mode >= 14 && mode <= 15) { cheap.x = 0.88; }
      if (fade >= 1.0) { s.albedo *= cheap.x; s.rough = clamp(s0.rough + cheap.y, 0.12, 1.0); return s; }
    }
  }

  let T = i.tangent; let B = i.btan;
  var uv = i.uv; let lim = vec2f(0.05); var dx = clamp(i.duvx, -lim, lim); var dy = clamp(i.duvy, -lim, lim);
  if ((i.flags & 1u) != 0u) { uv = vec2f(dot(i.pos, T), dot(i.pos, B)); }
  let so = vec2f(i.seed * 1.7, i.seed * 2.9);
  var at = uv; var L = 2u; var sw = false; var rot = vec2f(1.0, 0.0); var sc = 1.0; var cid = vec2f(0.5);
  switch mode {
    case 9: {
      let k = clamp(i32(floor(uv.x / 2.0 + 0.5)) - 1, 0, 3); let P = pt_pads[k];
      let h = saturate((i.pos.y + 0.08) / 0.385);
      let inner = dot(i.pos.xz, P.xy) < P.z - P.w * h * h;
      at = vec2f(clamp(uv.x - 2.0 * f32(k + 1), -0.31, 0.31) + 0.32 + 0.64 * f32(select(k, k & 1, inner)), clamp(uv.y, -0.03, 0.51) + select(0.04, 0.6, inner)); L = 0u;
    }
    case 10: {
      let c = pt_cush[clamp(i32(floor((uv.x + 0.16) / 0.48)), 0, 14)];
      at = vec2f(clamp(uv.x, c.z, c.w), clamp(uv.y, -0.16, 0.79)) + c.xy; L = 1u;
    }
    case 11: { at = vec2f(uv.x - 2.0 * floor(uv.x / 2.0 + 0.5) + 1.92, 1.2 + uv.y); L = 0u; }
    case 8: { at = vec2f(2.6 + fract(uv.y / 0.24) * 0.24, select(0.66, 0.76, vr == 1) + clamp(uv.x, -0.03, 0.07)); sw = true; L = 0u; }
    case 16: { at = pt_wrap(uv.yx, vec2f(2.592, 0.86), vec2f(0.18, 0.1)); sw = true; L = 0u; }
    case 5: { at = select(pt_wrap(uv + so, vec2f(0.32, 0.02), select(vec2f(0.3, 0.8), vec2f(0.1), vr > 0)), pt_wrap(uv, vec2f(0.02, 0.1), vec2f(0.24)), vr == 3); }
    case 6: { at = pt_wrap(uv, vec2f(0.66, 0.6), vec2f(0.24, 0.18)); }
    case 12: {
      //                                                       
      let a = uv.x * 8.0; rot = vec2f(cos(a), sin(a)); at = vec2f(0.78, 0.14) + rot * max(0.125 - uv.y * 0.96, 0.0);
      dx = vec2f(f, 0.0); dy = vec2f(0.0, f);
    }
    case 2: {
      let strip = uv.y > 50.0;
      let along = select(i.pos.x + i.pos.y + i.pos.z, uv.x, strip); let row = floor(along / 0.33);
      let y = select(0.004 + fract(dot(i.pos, vec3f(0.3, 0.5, 0.2)) / 0.008) * 0.008, clamp(uv.y - 100.0, 0.0, 0.016), strip);
      at = vec2f(0.99 + (along - row * 0.33), 0.244 + fract(row / 4.0) * 0.096 + y);
    }
    case 3: {
      if (uv.x > 30.0) {
        let n = floor((uv - 40.0) / 0.04); let q = (uv - 40.0 - n * 0.04 - 0.006) * 2.5;
        let id = floor(n / 200.0); let S = (n - id * 200.0) * 0.0005;
        let tall = S.x < 0.0435; let C = select(vec2f(${CELLS[0].map(f)}), vec2f(${CELLS[2].map(f)}), tall);
        sc = 2.5; cid = id / 16.0;
        at = vec2f(0.966, select(0.006, 0.126, tall)) + (id % vec2f(4.0, 2.0)) * 0.06 + q * C / S;
      } else { at = pt_wrap(uv, vec2f(0.96, 0.54), vec2f(0.12)); }
    }
    default: {
      //                                                                           
      let a = abs(T); let b = abs(i.ng);
      let flat = max(max(a.x, a.y), a.z) > 0.9995 && max(max(b.x, b.y), b.z) > 0.9995 && vr < 2 && mode == 4;
      at = pt_wrap(uv + so, select(vec2f(0.02), vec2f(0.66, 0.3), flat), select(select(vec2f(0.24, 0.72), vec2f(0.24), flat), vec2f(0.08), small));
    }
  }
  if (sw) { dx = dx.yx; dy = dy.yx; }
  dx *= sc; dy *= sc;
  //                                                      
  let st = clamp(f / max(min(length(dx), length(dy)), 1e-6), 1.0, 3.0);
  let bias = select(mix(st * select(1.5, 1.25, mode == 9), 1.0, smoothstep(0.0008, 0.0018, f)), st * mix(1.35, 1.0, smoothstep(0.0012, 0.0025, f)), mode == 10);
  let d = tx_streamLayer(${TX}, at, L, dx * bias, dy * bias);
  var g = -d.n.xy / max(d.n.z, 0.3) * (1.0 - fade);
  if (sw) { g = g.yx; }
  if (mode == 12) { g = vec2f(dot(g, vec2f(-rot.y, rot.x)), -dot(g, rot)); }
  let tone = ${MID === 1 ? 'd.color.g' : `mix(1.0, d.color.g, ${f(MID)})`};
  let far = smoothstep(0.001, 0.0022, f);
  let aux = d.rough; let m = saturate(aux + 0.5);
  var col = s0.albedo * tone;

  switch mode {
    case 9, 10, 11: {
      var tc = s0.albedo * 1.5; var gain = ${f(G.liner)};
      if (mode == 9) { tc = s0.albedo * 1.7 + 0.04; gain = ${f(G.pad)}; }
      if (mode == 11) { tc = s0.albedo * 2.2; gain = ${f(G.web)}; }
      col = mix(col * gain, tc, m * select(0.7, 1.0, mode == 11));
      s.cavity *= clamp(0.87 + 0.6 * (tone - 1.0), 0.4, 1.0);
      g *= 1.0 + select(0.0, 0.4, mode <= 10) * far;
      // the base twill under the liner aliases at distance
      if (mode == 10) { s.n = normalize(mix(s.n, i.ng, smoothstep(0.0002, 0.0007, max(sqrt(la * lb), fo * 0.6)))); g /= 1.0 + length(g) * (0.8 - 0.4 * far); }
    }
    case 8: {
      col = mix(col * ${f(G.harness)}, s0.albedo * 1.5 + vec3f(0.03, 0.028, 0.024), m);
      //                                                
      if (i.edge > 1.5 && i.edge < 2.5) { col = s0.albedo; g *= 0.1; }
    }
    case 16, 12: { s.rough = clamp(s0.rough + aux, 0.3, 1.0); }
    case 2: {
      col *= ${f(G.tape)};
      if (vr != 2) { s.rough = clamp(s0.rough + 0.08 + aux + mk_ss(0.004, 0.015, fo) * 0.1, 0.14, 0.6); s.metal = 1.0 - x.extra.y - 0.12 * saturate(aux * 6.0 + 0.5); col *= 1.0 + (tone - 1.0) * 0.3 * far; }
      else { col *= 1.05; }
    }
    case 3: {
      let tint = ((cid.y - 0.5) * vec3f(0.8, 0.3, -0.15) + (cid.x - 0.5) * vec3f(-0.2, 0.35, -0.1)) * (1.0 + 0.4 * far);
      col = mix(col * (1.0 + tint) * (0.75 + 0.5 * fract(cid.x * 7.3 + cid.y * 3.1)) * ${f(G.cell)}, vec3f(0.5), m);
      s.metal = 0.0; s.f0 = 0.012; s.rough = 0.6; s.coat = 0.0; s.aniso = 0.0;
    }
    case 5: {
      if (vr == 3) { col = s0.albedo * max(1.0 + (tone - 1.02) * 1.4, 0.3); s.rough = clamp(s0.rough + aux * 2.0, 0.2, 1.0); s.f0 = s0.f0 * clamp(1.0 - aux * 5.0, 0.5, 1.6); g *= 2.0; break; }
      let c = select(pt_cause(i.pos), 0.0, vr > 0);
      let k = mix(0.4 + 0.25 * far, 1.3, c) * x.extra.x * (1.0 + 0.4 * far);
      let w = max(saturate(m * k * 1.3), select(0.0, ch, vr == 0) * (0.4 + 0.4 * c));
      let tn = clamp(1.0 + (tone * 1.19 - 1.0) * k * 1.3 - 0.1 * c, 0.5, 1.4);
      col = mix(s0.albedo * tn * select(${f(G.paint)}, 1.0, vr > 0), vec3f(0.6, 0.6, 0.62), w);
      s.metal = mix(s0.metal, 0.8, w);
      s.rough = clamp(s0.rough + (1.0 - tn) * 0.5, 0.1, 1.0);
    }
    case 6: {
      //                                                         
      let hold = pt_near(length(vec2f(abs(i.pos.x) - 0.36, i.pos.y - 0.18)), 0.05) * (1.0 - smoothstep(0.02, 0.07, abs(i.pos.z)));
      col = mix(col * (1.0 + 0.25 * hold), vec3f(0.55, 0.55, 0.56), max(max(m * 0.7, ch * 0.35), hold * (0.15 + 0.6 * m)));
      s.rough = clamp(s0.rough - m * 0.1, 0.1, 1.0);
    }
    default: {
      let k = select(wear, 0.5, vr >= 2);
      let c = select(pt_cause(i.pos), 0.0, mode != 4 || vr == 3);
      col = s0.albedo * (max(1.0 + (tone - 1.0) * k * (1.15 + 0.4 * far), 0.3) * (1.0 - 0.3 * c * saturate(0.5 + aux * 6.0)) + 0.2 * ch) * ${f(G.metal)};
      s.rough = clamp(s0.rough + aux * k * 1.5 - 0.1 * ch - 0.08 * c, 0.12, 1.0);
      g *= k;
      if (mode >= 14) {
        let kn = mode == 15; let pt = x.extra.y; let t = fract(select(uv.y + uv.x * 0.08, uv.x, kn) / pt); let v = saturate((pt * 0.6 - f) / (pt * 0.35));
        let sl = sin(t * 6.2832) * 0.65 * v; g += select(vec2f(0.0, sl), vec2f(sl, 0.0), kn);
        col *= mix(0.88, 0.58 + 0.6 * (1.0 - abs(t - 0.5) * 2.0), v);
      }
    }
  }
  if (fade > 0.0) { col = mix(col, s0.albedo * cheap.x, fade); s.rough = mix(s.rough, clamp(s0.rough + cheap.y, 0.12, 1.0), fade); s.metal = mix(s.metal, s0.metal, fade); }
  s.albedo = col;
  s.n = normalize(s.n - (T * g.x + B * g.y));
  return s;
}`
    : '';
TX &&
  (EXTRA.wgsl =
    (EXTRA.wgsl || '') +
    BODY +
    `
var<private> pt_due: bool;
fn pt_extra(s: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf { if (pt_due || (x.extra.w > 100.5 && x.extra.w < 120.0)) { pt_due = false; return pt_surf(s, i, x); } return s; }
`);
const CODE = `
fn plSurf(s0: MkSurf, i: MkIn, V: vec3f, x: MkExtra) -> MkSurf {
  var s = s0; let mode = i32(x.extra.w + 0.5);
  if (mode == 1) { s.metal = 1.0 - x.extra.y; }
  pt_due = mode != 1;
  return s;
}`;
function swap(code) {
  if (!TX) return code;
  const a = code.search(/fn\s+plSurf\s*\(/);
  if (a < 0) return code;
  let e = code.indexOf('{', a),
    n = 0;
  for (; e < code.length; e++)
    if (code[e] === '{') n++;
    else if (code[e] === '}' && --n === 0) break;
  const body = code.slice(a, e),
    tail = 's.n = normalize(s.n - (T * g.x + B * g.y));',
    t = body.lastIndexOf(tail),
    r = body.lastIndexOf('return s;'),
    more = t >= 0 && r > t ? body.slice(t + tail.length, r).trim() : '',
    mine = more
      ? CODE.replace(
          `pt_due = mode != 1;
  return s;`,
          `if (mode != 1) { s = pt_surf(s0, i, x); }
  { let uv = i.uv; let T = i.tangent; let B = i.btan; ${more} }
  return s;`,
        )
      : CODE;
  return code.slice(0, a) + mine + code.slice(e + 1);
}
KIT.L2.stats.paytexMs = +(performance.now() - t0).toFixed(1);
export { TX, swap, tag };
