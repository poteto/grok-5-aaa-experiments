import * as FH from '../force/hooks.js';

import { REF } from './contact.js';
import { makeNoise } from '../../engine/noise.js';

const CAP = 4096,
  TAIL = CAP * 4 + 16;
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const HEAD = /* wgsl */ `
fn fxh(c: vec3f) -> f32 { var p = fract(c * vec3f(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
fn fxn(x: vec3f) -> f32 {
  let i = floor(x) + 512.0; let f = fract(x); let w = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(fxh(i), fxh(i + vec3f(1,0,0)), w.x), mix(fxh(i + vec3f(0,1,0)), fxh(i + vec3f(1,1,0)), w.x), w.y),
             mix(mix(fxh(i + vec3f(0,0,1)), fxh(i + vec3f(1,0,1)), w.x), mix(fxh(i + vec3f(0,1,1)), fxh(i + vec3f(1,1,1)), w.x), w.y), w.z);
}
`;
const BLOCK = /* wgsl */ `
  let fxB = arrayLength(&inert) - ${CAP / 4 + 1}u;
  if (inert[fxB].x > 0.5) {
    snowK = 0.0;
    if (!whisk && K >= 5u) {
      let fj = u32(unpack2x16float(pts[h1.w + 3u].y).y) + 1024u * u32(unpack2x16float(pts[h1.w + 4u].y).y);
      let fl = inert[fxB + 1u + min(fj, ${CAP - 1}u) / 4u][fj & 3u];
      if (fl > 0.01) {
        // irregular knots of snow, denser as the load rises; longer fur carries them in fewer, bolder patches
        let body = smoothstep(0.012, 0.03, wl.y);
        let n = 0.65 * fxn(anr * mix(150.0, 90.0, body)) + 0.35 * fxn(anr * 300.0 + 7.0);
        let r = 0.8 * n + 0.2 * sd2;
        let thr = 0.8 - 0.42 * fl;
        snowK = 0.9 * smoothstep(thr, thr + 0.1, r) * (0.7 + 0.3 * fl);
      }
    }
  }
`;
export function spliceSnow(code) {
  const m = /let snowK = [^;]*;/.exec(code);
  if (
    !m ||
    !['let sd2 ', 'let anr ', 'let wl ', 'let K ', 'let whisk ', 'read> inert:', 'read> pts:'].every((s) =>
      code.includes(s),
    )
  )
    return null;
  const at = code.lastIndexOf('@compute', m.index);
  if (at < 0) return null;
  const FC = FH.last('coatSnow') || {};
  return (
    code.slice(0, at) +
    HEAD +
    (FC.head || '') +
    code.slice(at, m.index) +
    m[0].replace('let snowK', 'var snowK') +
    (FC.block || BLOCK) +
    code.slice(m.index + m[0].length)
  );
}

export function attachFxSnow(ctx, shared, rest) {
  const world = ctx.world,
    dev = ctx.renderer.device,
    O = ctx.options || {};
  const none = { detach() {}, arm() {}, fill() {} };
  if (O.fxSnow === false || O.fxCoat === false) return none;
  const data = new Float32Array(TAIL / 4);
  let buf = null,
    spliced = false;
  const cb = dev.createBuffer,
    cs = dev.createShaderModule,
    kept = ['createBuffer', 'createShaderModule'].map((k) => [k, Object.getOwnPropertyDescriptor(dev, k)]);
  dev.createBuffer = (d) => {
    if (d.label !== 'heroInert') return cb.call(dev, d);
    return (buf = cb.call(dev, { ...d, size: Math.ceil(d.size / 16) * 16 + TAIL }));
  };
  dev.createShaderModule = (d) => {
    if (FH.PARTS.some((p) => p.heroCode)) d = { ...d, code: FH.fold('heroCode', d.code, d.label) };
    if (d.label === 'heroStrand' && buf) {
      const c = spliceSnow(d.code);
      if (c) {
        spliced = true;
        return cs.call(dev, { ...d, code: c });
      }
    }
    return cs.call(dev, d);
  };
  let C = null,
    live = [],
    on = true,
    feat = true,
    active = false;
  const write = () => dev.queue.writeBuffer(buf, buf.size - TAIL, data);
  function claim(H) {
    if (typeof world.fxCoatLoad !== 'function' || typeof world.fxCoatClaim !== 'function') return;
    try {
      const t0 = performance.now(),
        tufts = H.coatContact?.tufts || [];
      if (!tufts.length || tufts.length > CAP) return;
      C = world.fxCoatLoad();
      if (!C?.near || !C.at || !C.peak) return;
      const sk = world.motion.skel,
        D = H.rest.data;
      const map = mapBones(sk, tufts, shared, world.fox.rest);
      let nose = [-1e9, 0, 0],
        eye = [0, 0, 0],
        ne = 0;
      for (let o = 0; o < D.length; o += 20) {
        if (D[o] > nose[0]) nose = [D[o], D[o + 1], 0];
        if (Math.round(D[o + 15]) === 8) {
          eye[0] += D[o];
          eye[1] += D[o + 1];
          eye[2] += Math.abs(D[o + 2]);
          ne++;
        }
      }
      if (ne) eye = eye.map((v) => v / ne);
      const nz = makeNoise(405);
      tufts.forEach((q, i) => {
        const nm = q.bone,
          [x, y, z] = q.root,
          n = q.normal;
        if (/^(ear|eye)/.test(nm)) return;
        const w = map(q);
        let p = C.near(w[0], w[1], w[2]);
        if (p < 0) p = C.near(w[0], w[1], w[2] * 0.7);
        if (p < 0 || C.peak[p] < 0.04) return;
        const knot = 0.45 + 0.75 * ss(-0.15, 0.25, nz.fbm3(x * 24 + 3, y * 24, z * 24, 3));
        let g;
        if (/^(head|jaw)/.test(nm)) {
          const back = nose[0] - x;
          g = (0.7 + 0.55 * (1 - ss(0.03, 0.09, back))) * (0.5 + 0.5 * ss(-0.8, 0.2, n[1])) * knot;
          if (ne) g *= ss(0.012, 0.022, Math.hypot(x - eye[0], y - eye[1], Math.abs(z) - eye[2]));
        } else if (/^[FH][RL]_(rad|mc|mt|tib|toe|hum|fem)/.test(nm)) g = 1.0 * knot;
        else {
          const ahead = ne ? x - eye[0] : 0;
          g =
            (/^tail/.test(nm) ? 0.5 : 0.55) *
            (0.45 + 0.55 * ss(-0.42, -0.1, ahead)) *
            (0.6 + 0.4 * ss(-0.7, 0.5, n[1] + 0.6 * n[0])) *
            1.15 *
            knot;
        }
        if (g > 0.04) live.push([i, p, g]);
      });
      if (!live.length) return;
      world.fxCoatClaim();
      if (!world.fxCoatLive) return;
      world.fxCoatLive.set = (v) => {
        on = !!v;
      };
      active = true;
      H.stats.fxSnow = { tufts: live.length, patches: C.patches?.length, ms: Math.round(performance.now() - t0) };
      console.log('[hero] coat snow', JSON.stringify(H.stats.fxSnow));
    } catch (e) {
      active = false;
      C = null;
      console.warn('[hero] coat snow failed, keeping decals', e);
    }
  }
  return {
    detach() {
      for (const [k, d] of kept)
        if (d) Object.defineProperty(dev, k, d);
        else delete dev[k];
    },
    arm(mod, H) {
      if (!buf || !spliced || !H) return;
      H.claimSnow = () => claim(H);
      const set = H.setFeature;
      H.setFeature = (k, v) => {
        if (k === 'snow') feat = !!v;
        return set(k, v);
      };
      if (mod.features?.snow) {
        const f = mod.features.snow;
        mod.features.snow = (v) => {
          feat = !!v;
          return f(v);
        };
      }
    },
    fill(t, H) {
      if (!active) return;
      const k = on && feat ? (H.params.snowGain ?? 1) : 0;
      data[0] = H.params.snow == null ? 1 : 0;
      for (const [i, p, g] of live) data[4 + i] = Math.min(1, C.at(p, t) * g * k);
      const FC = FH.last('coatSnow');
      if (FC?.fill && on && feat)
        FC.fill(t, data, { H, tufts: H.coatContact?.tufts || [], C, live, params: H.params, world });
      write();
    },
  };
}

function mapBones(sk, tufts, shared, rest) {
  if (!shared || !sk?.bones) return (q) => q.root;
  const sum = {};
  for (const q of tufts) {
    const s = (sum[q.bone] ||= [0, 0, 0, 0]);
    for (let k = 0; k < 3; k++) s[k] += q.root[k];
    s[3]++;
  }
  const D = rest.data,
    ref = new Map();
  for (let v = 0; v < rest.vertexCount; v += 2) {
    const b = rest.skinIndex[4 * v];
    let s = ref.get(b);
    if (!s) ref.set(b, (s = [0, 0, 0, 0]));
    for (let k = 0; k < 3; k++) s[k] += D[20 * v + k];
    s[3]++;
  }
  const idx = (nm) => sk.bones.findIndex((b) => b.name === (REF[nm] || nm));
  const nose = (() => {
    let m = 0;
    for (const q of tufts) m = Math.max(m, q.root[0]);
    let y = 0,
      c = 0;
    for (const q of tufts)
      if (q.root[0] > m - 0.02) {
        y += q.root[1];
        c++;
      }
    return [m, y / c, 0];
  })();
  const d = {};
  for (const nm in sum) {
    if (/^(head|jaw)/.test(nm) && sk.marks?.nose) {
      d[nm] = [sk.marks.nose[0] - 0.008 - nose[0], sk.marks.nose[1] - nose[1], 0];
      continue;
    }
    const s = sum[nm],
      r = ref.get(idx(nm));
    d[nm] =
      r && r[3] > 3 ? [0, 1, 2].map((k) => Math.max(-0.06, Math.min(0.06, r[k] / r[3] - s[k] / s[3]))) : [0, 0, 0];
  }
  return (q) => q.root.map((v, k) => v + d[q.bone][k]);
}
