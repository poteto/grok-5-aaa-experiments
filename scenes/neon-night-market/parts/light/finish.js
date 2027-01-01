import { H, install as hook, grow, tail, structSize } from './hooks.js';
export const STATE = {
  on: false,
  seen: 0,
  hold: 0,
  shoulder: 0,
  keep: 0,
  O: null,
  exposure: null,
  flare: null,
  tone: null,
  toned: 0,
};

export const TONE = {
  shadow: [1, 1, 1],
  high: [1, 1, 1],
  split: 0.4,
  lift: 0,
  toe: 0,
  s: 0,
  vib: 0,
  warmSat: 1,
  coolSat: 1,
  knee: 0,
  kneeK: 1,
  halo: 0,
  haloC: [1, 0.55, 0.3],
  white: 0,
  whiteAt: 0.72,
  rich: 0,
  richAt: 0.0,
  glow: 0,
  glowAt: 0.3,
  vig: 0,
  flare: null,
};
const NT = 8;

const A = 'let x = 0.06 * pow(max(x0 * f.c.rgb, vec3f(0)) / 0.06, vec3f(f.c.w));';
const B = 'let o = clamp(m2 * (l + (v - l) * satn * 1.25), vec3f(0), vec3f(1));';
const C = 'return mix(mix(o, pc, hot), sc, fl);';

export function splice(code) {
  if (!code.includes(A) || !code.includes(B) || code.includes('lrHold')) return code;
  const a = `
let lrP = u32(max(f.d.w, 0.0)); let lrHold = f32(lrP & 255u) / 255.0; let lrSh = f32((lrP >> 8u) & 255u) / 255.0;
let lrKp = f32((lrP >> 16u) & 255u) / 255.0;
var lrY = max(x0 * f.c.rgb, vec3f(0));
//
let lrR = max(x0.r, 1e-4); let lrS = 1.0 - x0.b / lrR;
let lrQ = lrKp * smoothstep(0.84, 0.93, lrS) * (1.0 - smoothstep(0.42, 0.56, x0.g / lrR)) * (1.0 - smoothstep(5.0, 12.0, lrR));
if (lrQ > 0.0 && lrR > 0.7) { let lrE = lrR - 0.7; lrY *= mix(1.0, (0.7 + 1.3 * log(1.0 + lrE / 1.3)) / lrR, lrQ); }
let lrL = max(dot(lrY, vec3f(0.2126, 0.7152, 0.0722)), 1e-6);
let x = mix(0.06 * pow(lrY / 0.06, vec3f(f.c.w)), lrY * pow(lrL / 0.06, f.c.w - 1.0), lrHold);
`;
  const b = `
let lrU = m2 * (l + (v - l) * satn * 1.25); var o = clamp(lrU, vec3f(0), vec3f(1));
let lrM = max(lrU.r, max(lrU.g, lrU.b));
if (lrSh > 0.0 && lrM > 0.84) {
  let lrT0 = 0.84 + 0.16 * (1.0 - exp(-(lrM - 0.84) / 0.16));
  let lrW = lrU * pow(lrT0 / lrM, 0.8 * lrQ); let lrM2 = max(lrW.r, max(lrW.g, lrW.b));
  let lrG = clamp(dot(lrW, vec3f(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
  let lrT = max(lrT0, lrG);
  let lrK = clamp((lrT - lrG) / max(lrM2 - lrG, 1e-4), 0.0, 1.0);
  //
  let lrF = smoothstep(0.6, 0.85, lrS) * smoothstep(1.5, 4.0, x0.r) * (1.0 - lrQ);
  o = mix(o, clamp(lrG + (lrW - lrG) * lrK, vec3f(0), vec3f(1)), lrSh * (1.0 - lrF));
}
`;
  code = code.replace(A, () => a).replace(B, () => b);
  if (code.includes(C)) code = code.replace(C, 'return mix(mix(o, pc, hot), sc, fl * (1.0 - lrQ));');
  return tone(code);
}

function tone(code) {
  const E = 'var g = tm(hdr*f.a.y*vig, f.b.x);';
  if (!code.includes(E) || structSize(code, 'F') !== 16) return code;
  let c = grow(code, 'F', 'lr', NT);
  if (!c) return code;
  if (!tail(16, NT, fillTone, 'finish')) return code;
  c = c.replace(
    'let lrL = max(dot(lrY, vec3f(0.2126, 0.7152, 0.0722)), 1e-6);',
    `
let lrL0 = max(dot(lrY, vec3f(0.2126, 0.7152, 0.0722)), 1e-6);
if (f.lr[0].w > 0.5 && f.lr[4].x > 0.0 && lrL0 > f.lr[4].x) {
  let k0 = f.lr[4].x; let k1 = f.lr[4].y; let kk = (k0 + k1 * (1.0 - exp(-(lrL0 - k0) / k1))) / lrL0;
  lrY *= mix(kk, 1.0, smoothstep(0.6, 0.85, lrS) * smoothstep(1.5, 4.0, x0.r) * (1.0 - lrQ));
}
let lrL = max(dot(lrY, vec3f(0.2126, 0.7152, 0.0722)), 1e-6);
`,
  );
  c = c.replace(
    'fn hs(p: vec3u)',
    `
fn lrTone(g0: vec3f) -> vec3f {
  var g = g0; let W = vec3f(0.2126, 0.7152, 0.0722);
  let T2 = f.lr[2]; let T3 = f.lr[3];
  var l = dot(g, W);
  //
  if (T2.y != 0.0) { let k = 1.0 + T2.y * (1.0 - smoothstep(0.0, 0.6, l)) * smoothstep(0.0, 0.08, l); g *= k; l *= k; }
  if (T2.z != 0.0) {
    let x = clamp(l, 0.0, 1.0); let y = x + T2.z * (x - 0.45) * (1.0 - abs(2.0 * x - 1.0)) * 1.5;
    g *= max(y, 0.0) / max(x, 1e-4); l = max(y, 0.0);
  }
  let w = smoothstep(f.lr[1].w * 0.25, min(f.lr[1].w * 1.9, 1.0), l);
  g *= mix(f.lr[0].rgb, f.lr[1].rgb, w);
  l = dot(g, W);
  let mx = max(g.r, max(g.g, g.b)); let mn = min(g.r, min(g.g, g.b)); let ch = (mx - mn) / max(mx, 1e-3);
  let hue = clamp((g.r - g.b) / max(mx, 1e-3) * 3.0, -1.0, 1.0);
  let s = (1.0 + T2.w * (1.0 - smoothstep(0.1, 0.8, ch))) * mix(mix(1.0, T3.y, max(-hue, 0.0)), T3.x, max(hue, 0.0));
  g = max(vec3f(l) + (g - vec3f(l)) * s, vec3f(0));
  let T6 = f.lr[6];
  if (T6.z > 0.0) { //
    let mx2 = max(g.r, max(g.g, g.b)); let mn2 = min(g.r, min(g.g, g.b));
    let wm = smoothstep(0.15 + T6.w, 0.45 + T6.w, (g.r - g.b) / max(mx2, 1e-3)) * smoothstep(0.1, 0.4, l) * (1.0 - smoothstep(0.93, 1.0, l));
    let k = 1.0 + T6.z * wm; let d = g - vec3f(l);
    let lim = min(select(9.0, (1.0 - l) / max(d.r, 1e-4), d.r > 1e-4), select(9.0, l / max(-d.b, 1e-4), d.b < -1e-4));
    g = vec3f(l) + d * max(1.0, min(k, lim));
}
  if (T6.x > 0.0) { let a = T6.y; let top = 1.0 - 0.12 * T6.x; let u = clamp((l - a) / (top - a), 0.0, 1.0);
    if (l > a) {
      let y = a + (1.0 - a) * (u + T6.x * 0.5 * u * u * (1.0 - u)); let y2 = mix(l, y, smoothstep(0.0, 0.3, u));
      let d = g - vec3f(l); g = vec3f(y2) + d * mix(1.0, clamp((1.0 - y2) / max(1.0 - l, 1e-3), 0.0, 1.0), 0.7);
}
}
  if (T2.x > 0.0) { g = g + T2.x * (1.0 - g) * (1.0 - g) * f.lr[0].rgb; } else if (T2.x < 0.0) { g = max(g + T2.x, vec3f(0)) / (1.0 + T2.x); }
  return clamp(g, vec3f(0), vec3f(1));
}
fn hs(p: vec3u)`,
  );
  if (!c.includes('fn lrTone(')) return code;
  c = c.replace(
    E,
    `if (f.lr[0].w > 0.5 && f.lr[5].w > 0.0) { hdr += max(b - vec3f(0.12), vec3f(0)) * f.lr[5].rgb * f.lr[5].w; }
  if (f.lr[0].w > 0.5 && f.lr[7].x > 0.0) { hdr += max(b - vec3f(f.lr[7].y), vec3f(0)) * f.lr[7].x; }
  var g = tm(hdr*f.a.y*vig, f.b.x);
  if (f.lr[0].w > 0.5) {
    g = lrTone(g); if (f.lr[7].z > 0.0) { g *= 1.0 - f.lr[7].z * smoothstep(0.08, 0.5, dot(o, o)); }
  }
`,
  );
  STATE.toned++;
  return c;
}

const isFin = (data) => {
  const O = STATE.O;
  return (
    O &&
    Math.abs(data[11] - O.contrast) < 1e-5 &&
    Math.abs(data[5] - O.grain) < 1e-5 &&
    Math.abs(data[13] - (O.clip ?? 0)) < 1e-5 &&
    Math.abs(data[10] - O.wb[2]) < 1e-5 &&
    data[1] > 0
  );
};
function fillTone(v, t) {
  const T = STATE.tone;
  t.fill(0);
  if (!T || !isFin(v)) return null;
  const F = T.flare,
    k = F && STATE.level ? Math.min(1, STATE.level(v[6] / 1000)) : 0;
  const m3 = (a, b) => (b && k > 0 ? a.map((x, i) => x + (b[i] - x) * k) : a),
    m1 = (n) => (F && F[n] !== undefined ? T[n] + (F[n] - T[n]) * k : T[n]);
  t.set([
    ...m3(T.shadow, F && F.shadow),
    1,
    ...m3(T.high, F && F.high),
    T.split,
    m1('lift'),
    m1('toe'),
    m1('s'),
    m1('vib'),
    m1('warmSat'),
    m1('coolSat'),
    0,
    0,
    m1('knee'),
    T.kneeK,
    0,
    0,
    ...T.haloC,
    m1('halo'),
    m1('white'),
    T.whiteAt,
    m1('rich') * (STATE.level ? Math.min(1, STATE.level(v[6] / 1000)) : 0),
    T.richAt,
    m1('glow'),
    T.glowAt,
    m1('vig'),
    0,
  ]);
  return null;
}

export function install() {
  if (typeof GPUDevice === 'undefined' || STATE.on) return;
  STATE.on = true;
  hook();
  const P = GPUDevice.prototype,
    make = P.createShaderModule;
  P.createShaderModule = function (desc) {
    if (
      desc &&
      typeof desc.code === 'string' &&
      desc.code.includes('fn tm(x0: vec3f, satn: f32)') &&
      desc.code.includes('fn ffin(')
    ) {
      const code = splice(desc.code);
      if (code !== desc.code) {
        STATE.seen++;
        return make.call(this, { ...desc, code });
      }
    }
    return make.call(this, desc);
  };
  if (typeof GPUQueue === 'undefined') return;
  const Q = GPUQueue.prototype,
    wb = Q.writeBuffer;
  Q.writeBuffer = function (b, off, data, ...rest) {
    if (
      STATE.seen &&
      (STATE.hold > 0 || STATE.shoulder > 0 || STATE.exposure) &&
      data &&
      data.length === 16 &&
      data instanceof Float32Array &&
      data[15] === 0 &&
      STATE.O
    ) {
      const O = STATE.O;
      if (
        Math.abs(data[11] - O.contrast) < 1e-5 &&
        Math.abs(data[5] - O.grain) < 1e-5 &&
        Math.abs(data[13] - (O.clip ?? 0)) < 1e-5 &&
        Math.abs(data[10] - O.wb[2]) < 1e-5 &&
        data[1] > 0
      ) {
        const q = (v) => Math.round(Math.min(1, Math.max(0, v)) * 255);
        data[15] =
          q(STATE.hold) +
          256 * q(STATE.shoulder) +
          65536 * q(STATE.flare ? STATE.keep * STATE.flare(data[6] / 1000) : STATE.keep);
        if (STATE.exposure) data[1] *= STATE.exposure(data[6] / 1000);
      }
    }
    return wb.call(this, b, off, data, ...rest);
  };
}
