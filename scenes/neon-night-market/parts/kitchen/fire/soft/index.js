import { load, wrap } from '../../../wokfire/setup.js';
import { loadBin } from '../../../../core/mesh.js';
import { KNOBS4 } from './soft.js';

const cl = (v, a, b) => (v < a ? a : v > b ? b : v);

function unpack(buf) {
  const n = new DataView(buf).getUint32(0, true),
    meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))),
    base = Math.ceil((n + 4) / 4) * 4;
  const get = (k, T) => {
    const [o, l] = meta.blobs[k];
    return new T(buf.slice(base + o, base + o + l));
  };
  return { meta, get };
}

export async function loadFire(S, drive, opts = {}) {
  opts = { ...(opts || {}), stream: 0 };
  const dir = new URL('../../../wokfire/', import.meta.url);
  const { meta: M, get } = unpack(await loadBin(new URL('../../../wokfire/fire.bin', import.meta.url)));
  const lights = get('lights', Float32Array),
    heat = get('heat', Uint8Array),
    QN = M.qn[0] * M.qn[1] * M.qn[2],
    qh = M.h * 8;
  const look = { ...M.look, ...KNOBS4, ...(opts.look || {}) };
  const fr = (t) => {
    const x = cl((t || 0) * M.fps, 0, M.nF - 1),
      i = Math.min(M.nF - 2, Math.floor(x));
    return [Math.max(0, i), M.nF > 1 ? x - i : 0];
  };
  const lg = opts.lightGain ?? 1;
  const fire = {
    meta: M,
    look,
    drive,
    opts,
    dur: M.dur,
    data: {
      ramp: get('ramp', Float32Array),
      lights,
      heat,
      sparks: get('sparks', Float32Array),
      wok: get('wok', Float32Array),
      env: get('env', Float32Array),
    },
    frame: fr,
    lights(t) {
      const [i, u] = fr(t),
        j = Math.min(M.nF - 1, i + 1),
        out = [];
      for (let l = 0; l < M.NL; l++) {
        const a = (i * M.NL + l) * 8,
          b = (j * M.NL + l) * 8,
          m = (k) => lights[a + k] + (lights[b + k] - lights[a + k]) * u;
        out.push({ pos: [m(0), m(1), m(2)], r: m(3), I: [m(4) * lg, m(5) * lg, m(6) * lg] });
      }
      return out;
    },
    power(t) {
      const [i, u] = fr(t);
      return cl(M.power[i] + (M.power[Math.min(M.nF - 1, i + 1)] - M.power[i]) * u, 0, 1.5);
    },
    centroid(t) {
      const [i, u] = fr(t),
        j = Math.min(M.nF - 1, i + 1);
      return [0, 1, 2].map((k) => M.cent[i * 3 + k] + (M.cent[j * 3 + k] - M.cent[i * 3 + k]) * u);
    },
    heat(t, p) {
      const f = cl(Math.round(t * M.fps), 0, M.nF - 1),
        g = [0, 1, 2].map((k) => (p[k] - M.org[k]) / qh - 0.5),
        b = g.map(Math.floor);
      let s = 0;
      for (let c = 0; c < 8; c++) {
        const o = [c & 1, (c >> 1) & 1, c >> 2],
          q = b.map((v, k) => v + o[k]);
        if (q.some((v, k) => v < 0 || v >= M.qn[k])) continue;
        const w = o.reduce((a, v, k) => a * (v ? g[k] - b[k] : 1 - (g[k] - b[k])), 1);
        s += w * heat[f * QN + q[0] + M.qn[0] * (q[1] + M.qn[1] * q[2])];
      }
      return s / 255;
    },
    wok(t) {
      const [i, u] = fr(t),
        j = Math.min(M.nF - 1, i + 1),
        W = fire.data.wok;
      return Array.from({ length: 12 }, (_, k) => W[i * 12 + k] + (W[j * 12 + k] - W[i * 12 + k]) * u);
    },
    load: (f) => loadBin(new URL(f, dir)),
    quality: opts.quality === 'live' ? 'live' : 'full',
  };
  Object.defineProperty(fire, 'scene', { value: S, enumerable: false });
  Object.defineProperty(fire, 'ready', { enumerable: true, get: () => fire.store().ready.catch(() => false) });
  return load(fire, drive);
}

export async function makeFireGPU(device, fire, opts = {}) {
  const { makeGPU } = await import('./gpu.js');
  return wrap(await makeGPU(device, fire, opts || {}), fire);
}
