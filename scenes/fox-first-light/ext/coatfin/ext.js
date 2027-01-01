import { cfCode, cfLog, ROWS } from './shade.js';
import { GROWS, markRows } from './mark.js';

const ROWTAB = [
  { wPiv: 2.05, wSlope: 0.5, wEv: 0.22, wSun: 0.9 },
  { wForm: 0.48, wTex: 0.5, wDepth: 0.32, throat: 0.6 },
  { cool: 0.9, edge: 1.0, edgeW: 0.024, buff: 0.3 },
  { ring: 0.8, tear: 0.5, lip: 0.5, noseRim: 1.2 },
  { nose: 0.75, eyeSun: 0.6, clear: 0.6, faceForm: 0.0 },
  { form: 0.55, relief: 0.45, ev: 0.0, sat: 1.03 },
  { griz: 0.55, mottle: 0.2, clump: 0.6, speck: 0.3 },
  { hold: 0.1, warm: 0.25, saddle: 0.35, shoulder: 0.1 },
  { wFace: 0.0, streak: 0.4, split: 0.7, coarse: 0.6 },
  { ringW: 1.0, noseW: 0.52, turnEv: -0.2, wTurn: 0.1 },
  { wCap: 1.5, cap: 1.4, bias: 0.004, edgeDim: 0.0 },
  { jaw: 0.55, wMid: -0.05, mid: 0.3, low: 0.28 },
  { lift: 0.4, liftSat: 0.2, grey: 0.1, neutral: 0.5 },
  { back: 1.15, ruff: 0.18, weave: 0.2, wLow: 1.0 },
  { frost: 2, frostK: 1.0, frostL: 1.0, faceSnow: 1.0 },
  null,
  null,
  { part: 0.2, grain: 0.15, frostFace: 1.0, edgeFace: 0.5 },
  { cake: 1.0, cakeChest: 1.0, cakeL: 0.95, cakeMax: 0.8 },
  { soft: 0.8, wRel: 0.55, cakeFrost: 0.4, cakeUp: 0.5 },
  { cakeWhite: 0.5, cakeWide: 1.2, cakeSkin: 0.8, cakeSize: 1.0 },
];
export const DEF = Object.assign({ wide: 0, dbg: 0, snowL: 1.0, near: 5, far: 8 }, ...ROWTAB.filter(Boolean));
const KEYS = ROWTAB.map((r) => r && Object.keys(r));
const st = { on: true, P: null, err: null };
export { st };
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const c01 = (v) => Math.min(1, Math.max(0, v));
const num = (v, d) => (Number.isFinite(+v) && v !== null ? +v : d);
const FIX = {
  wPiv: (v) => Math.max(v, 0.1),
  clear: c01,
  clump: c01,
  hold: c01,
  split: c01,
  weave: c01,
  faceSnow: c01,
  ringW: (v) => Math.max(v, 0.1),
  noseW: (v) => Math.max(v, 0.05),
  wCap: (v) => Math.max(v, 0.2),
  cap: (v) => Math.max(v, 0.2),
  neutral: c01,
  soft: c01,
  cakeMax: c01,
  cakeFrost: c01,
  cakeWhite: c01,
  cakeSkin: c01,
  cakeWide: (v) => Math.min(4, Math.max(0, v)),
  edgeFace: (v) => Math.max(v, 0.05),
};

const adj = { wEv: 0, ev: 0, coat: 1, white: 1 };

function findShake(W, tI) {
  const ok = (q) => Array.isArray(q) && q[0] > tI && q[1] > q[0];
  let q = null;
  try {
    q = W.coatStats?.()?.shake;
  } catch {
    q = null;
  }
  if (ok(q)) return [q[0], q[1]];
  q = (W.fxEvents?.shakes || []).find(ok);
  if (q) return [q[0], q[1]];
  q = W.film?.leap?.shake;
  if (ok(q)) return [q[0], q[1]];
  return [tI + 1.6, tI + 2.6];
}

export function fill(P, put, F = {}) {
  const k = st.on ? c01(num(P.k, 0)) : 0,
    close = F.close ?? 1;
  put(0, [k, close + (1 - close) * c01(num(P.wide, 0)), num(P.dbg, 0), F.ref ?? 0.245]);
  KEYS.forEach(
    (ks, i) =>
      ks &&
      put(
        i + 1,
        ks.map((n) => {
          const v = num(P[n], DEF[n]);
          return FIX[n] ? FIX[n](v) : v;
        }),
      ),
  );
  put(16, [F.back ?? 0, F.turn ?? 0, F.knee ?? 0.26, num(P.snowL, 1)]);
  put(15, [num(P.frost, 2), num(P.frostK, 1) * (F.frost ?? 1), num(P.frostL, 1), c01(num(P.faceSnow, 1))]);
  put(19, [num(P.cake, 1) * (F.cake ?? 0), num(P.cakeChest, 0.8), num(P.cakeL, 0.9), c01(num(P.cakeMax, 0.6))]);
  put(17, [num(adj.wEv, 0), num(adj.ev, 0), c01(num(adj.coat, 1)), c01(num(adj.white, 1))]);
}

export const ext = {
  name: 'coatfin',
  order: 960,
  data: ROWS + GROWS,
  knobs: { k: 1 },
  shader: (code, label) => {
    if (label === 'coatfinProbe') st.seen = true;
    return cfCode(code, label);
  },
  early(ctx, api) {
    st.P = Object.assign(api.params, DEF, ctx.options?.coatfin || {});
    api.data(ROWS, markRows());
    fill(st.P, api.data);
    const dev = ctx.renderer?.device;
    if (dev && Object.hasOwn(dev, 'createShaderModule')) {
      st.seen = false;
      dev.createShaderModule({ code: '// coatfin probe', label: 'coatfinProbe' });
      if (!st.seen) {
        const ms = dev.createShaderModule.bind(dev);
        dev.createShaderModule = (d) => {
          let c = d?.code;
          try {
            c = cfCode(c, d?.label);
          } catch (e) {
            st.err = String(e);
            c = d.code;
          }
          return ms(c === d?.code ? d : { ...d, code: c });
        };
      }
    }
  },
  create(ctx, api) {
    const r = ctx.renderer,
      W = ctx.world,
      P = (st.P ||= Object.assign(api.params, DEF));
    W.coatfin = { st, log: cfLog, params: P, adj, frame: {} };
    if (cfLog.miss.length) console.warn('[coatfin] splices missing:', cfLog.miss.join(' '));
    const run = (cam, t) => {
      const F = (W.coatfin.frame = { close: 1, back: 0, turn: 0, ref: 0.245, knee: 0.26 });
      try {
        const S = W.light?.state,
          LP = W.light?.params || {};
        const D = W.light?.dawn || W.dawn;
        let ev = num(S?.dawnEv, NaN);
        if (!Number.isFinite(ev)) ev = num(D?.now?.ev, 0);
        const ex = num(S?.exposure, 0) > 0 ? S.exposure : 0.82,
          sc = 1 / (ex * 2 ** Math.min(2, Math.max(-2, ev)));
        F.ref = 0.2 * sc;
        F.knee = Math.max(0.05, num(LP.coatKnee, 0.21) * sc);
        F.turn = c01(num(S?.turn, 0));
        if (st.tI === undefined)
          st.tI =
            [W.fox?.impact?.t, W.film?.leap?.impact, W.light?.hunt?.impact, W.fxEvents?.impacts?.[0]?.t].find((v) =>
              Number.isFinite(v),
            ) ?? null;
        if (st.tI !== null && Number.isFinite(t)) {
          F.frost = ss(st.tI - 0.03, st.tI + 0.15, t);
          if (t > st.tI) {
            if (st.shake === undefined) st.shake = findShake(W, st.tI);
            const [a, b] = st.shake;
            F.cake = ss(st.tI + 0.1, st.tI + 0.5, t) * (1 - ss(a, a + 0.6 * Math.max(b - a, 0.4), t));
          }
        }
        const H = W.fox?.hero;
        if (cam?.position && cam.fovY > 0 && H?.state && Number.isFinite(t)) {
          const s = H.state(t),
            c = s.com || s.head,
            h = s.head || c;
          const d = Math.hypot(cam.position[0] - c[0], cam.position[1] - c[1], cam.position[2] - c[2]);
          F.size = 2 * d * Math.tan(cam.fovY / 2);
          F.close = 1 - ss(P.near, Math.max(P.far, P.near + 0.1), F.size);
          if (s.headFwd) {
            const v = [0, 1, 2].map((i) => cam.position[i] - h[i]),
              l = Math.hypot(...v) || 1;
            F.facing = (v[0] * s.headFwd[0] + v[1] * s.headFwd[1] + v[2] * s.headFwd[2]) / l;
            F.back = 1 - ss(-0.6, 0.25, F.facing);
          }
        }
      } catch (e) {
        if (!st.err) console.warn('[coatfin]', e);
        st.err = String(e);
      }
      fill(P, api.data, F);
    };
    const S = W.light?.state;
    if (S && typeof S.sync === 'function') {
      const sync = S.sync;
      S.sync = function (cam, t, ...a) {
        const o = sync.call(this, cam, t, ...a);
        run(cam, t);
        return o;
      };
    } else {
      const setup = r.setupFrame;
      r.setupFrame = function (cam, t, ...a) {
        run(cam, t);
        return setup.call(this, cam, t, ...a);
      };
    }
    return null;
  },
  off(v) {
    st.on = v;
  },
};
