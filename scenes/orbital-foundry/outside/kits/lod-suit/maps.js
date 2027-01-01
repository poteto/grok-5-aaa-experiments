//
//
//
import { sleeveForm } from './sleeve.js';
import { blur } from './cloth.js';

export const N = 512,
  LAYERS = 8,
  SLOPE = 2.0,
  RANGE = 0.032;
const M = (globalThis.__denseSuitMaps ||= {
  forms: new Map(),
  args: new Map(),
  tex: null,
  on: false,
  ms: 0,
  tune: {},
  fn: null,
});
export const MAPS = M;
export const slotOf = (side, who) => (side ? 1 : 0) + (who ? 2 : 0);

const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

function pack(R, slot) {
  const o = M.tex;
  if (!o) return;
  const { w, h, dx, dy, H, B, CH, CB } = R,
    n = w * h,
    o0 = slot * 2 * n * 4,
    o1 = o0 + n * 4;
  //
  const SH = R.SH || H,
    SB = R.SB || B;
  const ks = 0.5 / SLOPE,
    kh = 0.5 / RANGE;
  for (let y = 0; y < h; y++) {
    const ym = Math.max(y - 1, 0) * w,
      yp = Math.min(y + 1, h - 1) * w,
      sy = ks / (((yp - ym) / w) * dy),
      sx = ks / (2 * dx),
      r = y * w;
    for (let x = 0; x < w; x++) {
      const k = r + x,
        xm = r + (x ? x - 1 : w - 1),
        xp = r + (x < w - 1 ? x + 1 : 0),
        i = o0 + k * 4,
        j = o1 + k * 4;
      o[i] = q8(0.5 + (H[xp] - H[xm]) * sx);
      o[i + 1] = q8(0.5 + (H[yp + x] - H[ym + x]) * sy);
      o[i + 2] = q8(0.5 + SH[k] * kh);
      o[i + 3] = q8(0.5 + SB[k] * kh);
      o[j] = q8(0.5 + (B[xp] - B[xm]) * sx);
      o[j + 1] = q8(0.5 + (B[yp + x] - B[ym + x]) * sy);
      o[j + 2] = q8((CH[k] + 0.5) / 1.5);
      o[j + 3] = q8((CB[k] + 0.5) / 1.5);
    }
  }
}

/*                                                                               */
export function formFor(side, who, lay, features) {
  const slot = slotOf(side, who),
    key = slot + '/' + JSON.stringify(M.tune);
  let R = M.forms.get(key);
  if (R) return R;
  const t0 = performance.now(),
    A = globalThis.__fabric?.lay?.arm || {};
  const spec = {
    C: lay?.C || 0.56,
    joint: lay?.J || 0.3,
    side,
    who,
    seams: lay ? [lay.b0, lay.b1] : [0.2, 0.41],
    strap: A.strap?.[side],
    strapW: A.strapW,
    features: features || lay?.features || null,
    patches: lay?.patches,
    band: lay?.feats?.find((f) => f.shape === 'bands'),
  };
  M.args.set(slot, [side, who, lay, features]);
  R = (M.fn || sleeveForm)(spec, M.tune);
  //
  const g = R.g,
    f = R.w / g;
  const GH = blur(R.GH, g, g, 2, 1),
    GB = blur(R.GB, g, g, 2, 1),
    du = new Float32Array(g),
    dv = new Float32Array(g);
  for (let j = 1; j < g - 1; j++)
    for (let i = 0; i < g; i++) {
      const k = j * g + i,
        gx = GH[j * g + ((i + 1) % g)] - GH[j * g + ((i + g - 1) % g)],
        gy = GH[k + g] - GH[k - g] + GB[k + g] - GB[k - g];
      du[i] += gx * gx;
      dv[j] += gy * gy;
    }
  R.mesh = {
    w: g,
    h: g,
    rect: R.rect,
    dx: R.dx * f,
    dy: R.dy * f,
    H: GH,
    B: GB,
    du,
    dv,
    lines: R.lines,
    sleeve: true,
    slot,
    keep: {},
  };
  R.slot = slot;
  R.ms = performance.now() - t0;
  M.ms += R.ms;
  pack(R, slot);
  for (const k of ['H', 'B', 'GH', 'GB', 'SH', 'SB', 'CH', 'CB']) R[k] = null;
  M.forms.set(key, R);
  return R;
}

function blank() {
  const t = new Uint8Array(N * N * 4 * LAYERS);
  for (let l = 0; l < LAYERS; l++) {
    const c = l % 2 ? 85 : 128;
    for (let i = l * N * N * 4, e = i + N * N * 4; i < e; i += 4) {
      t[i] = t[i + 1] = 128;
      t[i + 2] = t[i + 3] = c;
    }
  }
  return t;
}

/*                                                                        */
export async function registerMaps(tune) {
  M.tune = tune || {};
  if (M.on) return true;
  const G = globalThis;
  if (!G.__texkit) {
    try {
      await import(new URL('../../../lib/texkit.js', import.meta.url).href);
    } catch {
      return false;
    }
  }
  if (!G.__texkit?.textures || G.__cfg?.tex?.off || G.__texkitReg?.sealed) return false;
  let feats = null;
  try {
    feats = (await import(new URL('../../astro/fabric/layout.js', import.meta.url).href)).features;
  } catch {}
  M.features = feats;
  const t = (M.tex = blank());
  M.on = true;
  fillMaps();
  G.__texkit.textures('dsuit', {
    form: {
      width: N,
      height: N,
      layers: LAYERS,
      format: 'rgba8',
      wrap: 'repeat',
      fallback: [0.5, 0.5, 0.5, 0.5],
      data: t,
    },
  });
  M.filled = true;
  return true;
}

/*                                                */
export function fillMaps() {
  if (!M.tex) return;
  try {
    for (const l of globalThis.__fabricDense?.lays || [])
      if (l.role === 'arm') formFor(l.side, l.who, l, M.features ? (l.features ||= M.features(l)) : null);
  } catch (e) {
    console.warn('[lod-suit] sleeve forms failed:', e?.message || e);
    M.failed = true;
  }
}

/*                                                   */
export function refill() {
  if (M.tex || !M.on) return M.tex;
  M.tex = blank();
  M.forms.clear();
  for (const a of [...M.args.values()]) formFor(...a);
  return M.tex;
}

/*                                                                                                                */
export function releaseMaps() {
  const reg = globalThis.__texkitReg,
    spec = reg?.sets?.get?.('dsuit')?.maps?.get?.('form');
  if (!M.tex || !spec || !reg.sealed) return 0;
  const bytes = M.tex.byteLength;
  for (const m of reg.live?.maps || []) if (m.set === 'dsuit' && m.spec) m.spec.data = null;
  Object.defineProperty(spec, 'data', {
    configurable: true,
    enumerable: true,
    get: refill,
    set: (v) => {
      M.tex = v;
    },
  });
  M.tex = null;
  return bytes;
}
