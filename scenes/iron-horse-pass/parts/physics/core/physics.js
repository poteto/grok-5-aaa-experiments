//
export const STRIDE = {
  bodies: 8,
  vehicles: 8,
  contacts: 8,
  deck: 4,
  plants: 8,
  particles: 12,
  events: 8,
  steam: 12,
  cloth: 8,
};
export const MASK = { train: 7, deck: 8, plants: 16, particles: 32, steam: 64, cloth: 128, all: 255 };
export const PLANT = { tree: 0, shrub: 1, grass: 2, branch: 3 };
const TABLES = ['bodies', 'vehicles', 'contacts', 'deck', 'plants', 'particles', 'events', 'wind', 'steam', 'cloth'];

async function loadModule(src = new URL('./physics.wasm', import.meta.url)) {
  if (src instanceof WebAssembly.Module) return src;
  if (ArrayBuffer.isView(src) || src instanceof ArrayBuffer) return WebAssembly.compile(src);
  const res = await fetch(src);
  if (!res.ok) throw new Error(`physics: ${src} returned ${res.status}`);
  //
  const typed = res.headers.get('content-type')?.split(';')[0].trim() === 'application/wasm';
  return typed && WebAssembly.compileStreaming
    ? WebAssembly.compileStreaming(res)
    : WebAssembly.compile(await res.arrayBuffer());
}
function text(x) {
  return new TextDecoder().decode(new Uint8Array(x.memory.buffer, x.ph_text_ptr(), x.ph_text_len()).slice());
}

function encode(desc) {
  const blobs = [];
  const json = JSON.stringify(desc, function (k, v) {
    const raw = this[k];
    if (!ArrayBuffer.isView(raw)) return v;
    blobs.push(raw instanceof Float32Array ? raw : Float32Array.from(raw)); //
    return { blob: blobs.length - 1 };
  });
  return { json, blobs };
}
function build(x, json, blobs) {
  for (const f of blobs) {
    const p = x.ph_blob(f.length);
    new Float32Array(x.memory.buffer, p, f.length).set(f);
  }
  const bytes = new TextEncoder().encode(json);
  const p = x.ph_input(bytes.length);
  new Uint8Array(x.memory.buffer, p, bytes.length).set(bytes);
  if (!x.ph_build()) throw new Error('physics: ' + text(x));
}
//
function restore(x, image) {
  const need = image.byteLength - x.memory.buffer.byteLength;
  if (need > 0) x.memory.grow(need / 65536);
  new Uint8Array(x.memory.buffer).set(new Uint8Array(image));
  x.ph_eval(0, 255);
}
const WORKER = `${text};${build};
onmessage = async ({ data }) => { try { const x = (await WebAssembly.instantiate(data.mod, {})).exports; build(x, data.json, data.blobs);
  const img = x.memory.buffer.slice(0); postMessage({ img }, [img]); } catch (e) { postMessage({ err: String(e.message || e) }); } };`;
function inWorker(mod, enc) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
    let w;
    const end = () => {
      w?.terminate();
      URL.revokeObjectURL(url);
    };
    try {
      w = new Worker(url);
    } catch (e) {
      end();
      return rej(Object.assign(e, { unsupported: true }));
    }
    w.onerror = (e) => {
      e.preventDefault?.();
      end();
      rej(Object.assign(new Error(e.message || 'worker'), { unsupported: true }));
    };
    w.onmessage = ({ data }) => {
      end();
      data.err ? rej(new Error(data.err)) : res(data.img);
    };
    w.postMessage({ mod, ...enc });
  });
}

/* 
                           
                                                                                         
                                                                                           
                                                                                                      
 */
export async function createPhysics(desc, opts = {}) {
  const mod = await loadModule(opts.wasm);
  const x = (await WebAssembly.instantiate(mod, {})).exports;
  const t0 = performance.now();
  let where = 'inline';
  if (opts.snapshot) {
    restore(x, opts.snapshot);
    where = 'snapshot';
  } else {
    const enc = encode(desc);
    let img = null;
    if (opts.worker && typeof Worker !== 'undefined')
      img = await inWorker(mod, enc).catch((e) => {
        if (e.unsupported) return null;
        throw e;
      });
    if (img) {
      restore(x, img);
      where = 'worker';
    } else build(x, enc.json, enc.blobs);
  }
  const meta = JSON.parse(text(x));
  meta.bakedIn = where;
  meta.bakeMs = performance.now() - t0;
  const view = (i) => new Float32Array(x.memory.buffer, x.ph_out_ptr(i), x.ph_out_len(i));
  const out = {};
  const views = () =>
    TABLES.forEach((n, i) => {
      if (i !== 6 && i !== 7) out[n] = view(i);
    });
  views();
  let io = new Float64Array(x.memory.buffer, x.ph_io(), 24);
  const q = (id, ...a) => {
    if (io.buffer !== x.memory.buffer) io = new Float64Array(x.memory.buffer, x.ph_io(), 24);
    io.fill(0, 0, 8);
    io.set(a);
    x.ph_query(id);
    return Array.from(io.subarray(8));
  };
  const count = { particles: x.ph_eval(0, MASK.all), steam: x.ph_count(8) };
  const api = {
    meta,
    out,
    count,
    /*                                                   */
    snapshot() {
      return x.memory.buffer.slice(0);
    },
    events: view(6),
    windTable: view(7),
    exports: x,
    /*                                                                    */
    evaluate(t, mask = MASK.all) {
      count.particles = x.ph_eval(t, mask);
      count.steam = x.ph_count(8);
      if (out.bodies.buffer !== x.memory.buffer) {
        views();
        api.events = view(6);
        api.windTable = view(7);
      }
      return out;
    },
    trainAt(t) {
      const [
        s,
        speed,
        accel,
        effort,
        crank,
        slip,
        tractiveEffort,
        wheelDistance,
        beats,
        beatRate,
        adhesion,
        sand,
        demand,
      ] = q(0, t);
      return {
        s,
        speed,
        accel,
        effort,
        crank,
        slip,
        tractiveEffort,
        wheelDistance,
        beats,
        beatRate,
        adhesion,
        sand,
        demand,
      };
    },
    bodyAt(i, t) {
      const r = q(1, i, t);
      return { position: r.slice(0, 3), quaternion: r.slice(3, 7) };
    },
    air(px, py, pz, t) {
      return q(2, px, py, pz, t).slice(0, 3);
    },
    sway(px, py, pz, kind, height, t, freq = 0) {
      const r = q(3, px, py, pz, PLANT[kind] ?? kind, height, t, freq);
      return r.slice(0, 3);
    },
    plantFreq(kind, height, diameter = 0) {
      return q(7, PLANT[kind] ?? kind, height, diameter)[0];
    },
    deckAt(s, t) {
      const [dy, lateral, twist, shake] = q(4, s, t);
      return { dy, lateral, twist, shake };
    },
    trackAt(s) {
      const r = q(5, s);
      return {
        position: r.slice(0, 3),
        forward: r.slice(3, 6),
        up: r.slice(6, 9),
        right: r.slice(9, 12),
        curvature: r[12],
        grade: r[13],
        cant: r[14],
      };
    },
    locate(px, py, pz) {
      const [s, lateral, ok] = q(6, px, py, pz);
      return ok ? { s, lateral } : null;
    },
  };
  return api;
}

/*                                                     */
export function bodyMatrix(bodies, i, m = new Float32Array(16), o = 0) {
  const b = i * 8,
    X = bodies[b + 4],
    Y = bodies[b + 5],
    Z = bodies[b + 6],
    W = bodies[b + 7];
  m[o] = 1 - 2 * (Y * Y + Z * Z);
  m[o + 1] = 2 * (X * Y + Z * W);
  m[o + 2] = 2 * (X * Z - Y * W);
  m[o + 3] = 0;
  m[o + 4] = 2 * (X * Y - Z * W);
  m[o + 5] = 1 - 2 * (X * X + Z * Z);
  m[o + 6] = 2 * (Y * Z + X * W);
  m[o + 7] = 0;
  m[o + 8] = 2 * (X * Z + Y * W);
  m[o + 9] = 2 * (Y * Z - X * W);
  m[o + 10] = 1 - 2 * (X * X + Y * Y);
  m[o + 11] = 0;
  m[o + 12] = bodies[b];
  m[o + 13] = bodies[b + 1];
  m[o + 14] = bodies[b + 2];
  m[o + 15] = 1;
  return m;
}

/*                                                   */
export function clothIndices({ first, nu, nv }) {
  const o = new Uint32Array((nu - 1) * (nv - 1) * 6);
  let n = 0;
  for (let k = 0; k < nv - 1; k++)
    for (let i = 0; i < nu - 1; i++) {
      const a = first + k * nu + i;
      o.set([a, a + 1, a + nu + 1, a, a + nu + 1, a + nu], n);
      n += 6;
    }
  return o;
}
