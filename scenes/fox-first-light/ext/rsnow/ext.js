import { O, KEYS, ROW0, ROWS, DECL } from './params.js';
import { GLINT_WGSL } from './glint.js';
import { EDGE_WGSL } from './edge.js';
import { surfaceCode, PACK_WGSL } from './surface.js';

const st = { on: true, log: [], made: [], shots: new Map() };
const SECT = 12;

const MOVED =
  'let moved = select(0.0, saturate((nt.z - 0.6) / 0.3), !own && abs(matClass - 1.0) < 0.05 && nt.z > 0.59);';
const OLDG = 'let gl = glints(uv, zr, c4.rgb, dc.a);';
const LUT = 'let N = ';
const HEAD = '@fragment fn fsMain(i: FSOut) -> @location(0) vec4f {';

function finalCode(code) {
  const at = code.indexOf('var o = textureSampleLevel(lut,');
  const n = code.lastIndexOf(LUT, at);
  if (
    at < 0 ||
    n < 0 ||
    !code.includes(OLDG) ||
    !code.includes(HEAD) ||
    (!code.includes('let ex = ') && !code.includes('ex = U.a.x'))
  ) {
    st.log.push('final');
    return code;
  }
  const pre = /* wgsl */ `var rsG = vec4f(0.0); var rsSeen = 0.0;
  if (ex_rsnow_data(0).x > 0.0 && zr > 0.0) {
    let rsDim = textureDimensions(gNorm); let rsTq = lin(p, rsDim);
    let rsN = textureLoad(gNorm, rsTq, 0);
    if (rsN.z < -0.5) {
      let rf0 = max(ex_rsnow_data(0).w, 1e-4);
      // fur, grass and spray lying over the snow hide its glints
      let warm = (c4.r - c4.b) / max(maxc(c4.rgb), 1e-5);
      rsSeen = (1.0 - smoothstep(0.62, 0.8, warm)) * smoothstep(0.5, 0.75, luma(c4.rgb) / rf0) * smoothstep(1.0, 1.3, c4.r / max(c4.b, 1e-5));
      if (rsSeen > 0.0 && rs_glint() > 0.0) { rsG = rs_glints(p, uv, zr, dc.a, rsN, rsTq, rsDim); }
      let rsEd = rs_edges(rsN, uv, zr, c4.rgb, dc.a);
      c = c * (1.0 - rs_room() * rsG.a * rsSeen * saturate(ex_rsnow_data(0).x)) + (rsG.rgb * rsSeen + rsEd) * (rf0 * ex);
      if (rs_dbg() > 5.5) { rsG = vec4f(rsEd * 4.0, 0.0); }
    }
  }
  `;
  let o = code.slice(0, n) + pre + code.slice(n);
  o = o.replace(
    OLDG,
    () =>
      'var gl = 0.0; if (ex_rsnow_data(0).x <= 0.0) { gl = glints(uv, zr, c4.rgb, dc.a); }\n  // a glint far above white clips every channel of the sensor\n  if (rsG.g > 0.0) { o = mix(o, vec3f(1.0), saturate(rs_clip() * (1.0 - exp(-0.3 * rsG.g * rsSeen)))); }\n  if (rs_dbg() > 3.5) { o = select(vec3f(rsG.a), rsG.rgb * 0.3, rs_dbg() < 4.5 || rs_dbg() > 5.5); }',
  );
  st.made.push('final');
  return o.replace(HEAD, () => PACK_WGSL + GLINT_WGSL + EDGE_WGSL + HEAD);
}

function surf(code) {
  const c = surfaceCode(code, st.log);
  if (c !== code) st.made.push('surface');
  return c;
}

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nrm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const ratioOf = (d, e) => 2 ** Math.round(Math.log2(Math.min(16, Math.max(1, d / Math.max(e, 0.1)))));
const sector = (f) => {
  const a = Math.atan2(f[2], f[0]);
  const i = ((Math.round((a / (2 * Math.PI)) * SECT) % SECT) + SECT) % SECT;
  return i;
};

function shotInfo(t) {
  const { WL, CAM, r } = st;
  const s = WL.shotAt?.(t);
  if (!s) return null;
  let I = st.shots.get(s);
  if (I) return I;
  const a = Math.max(s.t0, WL.CUT?.t0 ?? 0),
    b = Math.min(s.t1, WL.CUT?.t1 ?? s.t1);
  const c = CAM.authoredCamera((a + b) / 2),
    f = nrm(sub3(c.target, c.position));
  const dist = c.focusDist || Math.hypot(...sub3(c.target, c.position));
  const near = dist * 0.7;
  const P = [c.position[0] + f[0] * near, c.position[1] + f[1] * near - 0.3, c.position[2] + f[2] * near];
  const L = r.sun.dir,
    H = (q) => {
      const v = nrm(sub3(q, P));
      return nrm([v[0] + L[0], v[1] + L[1], v[2] + L[2]]);
    };
  const sp = [];
  for (let i = 0; i < 12; i++) {
    const t0 = a + ((b - a) * (i + 0.5)) / 12 - 0.05;
    sp.push(Math.hypot(...sub3(H(CAM.authoredCamera(t0).position), H(CAM.authoredCamera(t0 + 0.1).position))) * 10);
  }
  sp.sort((x, y) => x - y);
  const rate = sp[8];
  const life = Math.min(10, Math.max(0.8, (rate * 0.8) / O.life));
  const g = st.W.terrain?.height ? st.W.terrain.height(c.position[0] + f[0] * dist, c.position[2] + f[2] * dist) : 0;
  I = { id: s.id, i: sector(f), rate, life, ratio: ratioOf(dist, c.position[1] - g) };
  st.shots.set(s, I);
  console.log(`[rsnow] ${s.id} sector ${I.i} turn ${rate.toFixed(4)} rad/s life x${life.toFixed(2)} ratio ${I.ratio}`);
  return I;
}

function write(cam, t) {
  const api = st.api,
    P = api.params,
    o = P.o || O;
  const k = st.on && st.made.includes('surface') ? Math.max(0, Math.min(3, +P.k || 0)) : 0;
  let i = 0,
    life = 1,
    ratio = 8;
  if (cam) {
    let I = null;
    try {
      if (cam.shotId !== undefined && st.WL) I = shotInfo(t);
    } catch (e) {
      if (!st.err) {
        st.err = 1;
        console.warn('[rsnow] ' + e);
      }
    }
    if (I) {
      i = I.i;
      life = I.life;
      ratio = I.ratio;
    } else {
      const d = sub3(cam.target, cam.position),
        dl = Math.hypot(...d) || 1;
      i = sector(d);
      const g = st.W.terrain?.height ? st.W.terrain.height(cam.position[0] + d[0], cam.position[2] + d[2]) : 0;
      ratio = ratioOf(cam.focusDist || dl, cam.position[1] - g);
    }
  }
  const ref = st.W?.light?.state?.litSnow || 0.45;
  const an = (i / SECT) * 2 * Math.PI;
  api.data(0, [k, an, i, ref]);
  api.data(1, [Math.cos(an), Math.sin(an), ratio, life]);
  const row = [0, 0, 0, 0];
  for (let j = 0; j < (ROWS - ROW0) * 4; j++) {
    row[j & 3] = j < KEYS.length ? +o[KEYS[j]] || 0 : 0;
    if ((j & 3) === 3) api.data(ROW0 + (j >> 2), row);
  }
}

export const ext = {
  name: 'rsnow',
  order: 60,
  knobs: { k: 1 },
  data: ROWS,
  wgsl: DECL,
  early(ctx, api) {
    st.api = api;
    st.r = ctx.renderer;
    st.W = ctx.world;
    st.on = true;
    st.log = [];
    st.made = [];
    st.shots = new Map();
    api.params.o = { ...O, ...(ctx.options?.rsnow || {}) };
    write(null, 0);
    const r = ctx.renderer,
      late = r.keyLate;
    st.late = !!(late && r.keyHooks);
    if (st.late)
      r.keyLate = (c, label) => {
        const o = late(c, label);
        if (label !== 'snowSurface') return o;
        try {
          return surf(o);
        } catch (e) {
          console.error('[rsnow] ' + (e.stack || e));
          return o;
        }
      };
  },
  shader(code, label) {
    if (label === 'snowSurface' && !st.late) return surf(code);
    if (label === 'flFinal') return finalCode(code);
    if (code.includes(MOVED)) {
      st.made.push('ao');
      return (
        code.replace(MOVED, () =>
          MOVED.replace('let moved = ', 'let moved = select(').replace(/;$/, ', rs_unmoved(nt.z), nt.z < -0.5);'),
        ) + PACK_WGSL
      );
    }
    return code;
  },
  async create(ctx, api) {
    const r = ctx.renderer;
    [st.WL, st.CAM] = await Promise.all([import('../../world/layout.js'), import('../../world/camera.js')]);
    if (st.log.length) console.warn('[rsnow] missing: ' + st.log.join(' | '));
    console.log('[rsnow] ' + st.made.join(' ') + ' split ' + !!ctx.world.terrain?.snowSplit);
    ctx.world.rsnow = st;
    const setup = r.setupFrame.bind(r);
    r.setupFrame = (cam, t, dt, j) => {
      write(cam, t);
      return setup(cam, t, dt, j);
    };
  },
  off(on) {
    st.on = on;
  },
};
