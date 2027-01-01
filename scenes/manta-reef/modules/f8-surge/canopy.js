const X0 = -20,
  Z0 = -30,
  C = 0.2,
  NX = 200,
  NZ = 260;
const KEY = Symbol.for('f8-surge.canopy');
const store = globalThis[KEY] || (globalThis[KEY] = { top: null, hooked: false });

function note(buf) {
  const F = new Float32Array(buf),
    top = store.top || (store.top = new Float32Array(NX * NZ).fill(-99));
  for (let i = 0; i + 2 < F.length; i += 8) {
    const a = Math.floor((F[i] - X0) / C),
      b = Math.floor((F[i + 2] - Z0) / C);
    if (a < 0 || b < 0 || a >= NX || b >= NZ) continue;
    const k = b * NX + a;
    if (F[i + 1] > top[k]) top[k] = F[i + 1];
  }
}
function watch(owner) {
  const make = owner.createBuffer;
  owner.createBuffer = function (desc) {
    const buf = make.call(this, desc);
    if (desc && desc.label === 'corals.v' && desc.mappedAtCreation)
      try {
        const range = buf.getMappedRange,
          unmap = buf.unmap;
        let r = null;
        buf.getMappedRange = function (...a) {
          r = range.apply(this, a);
          return r;
        };
        buf.unmap = function () {
          if (r) {
            try {
              note(r);
            } catch {}
            r = null;
          }
          return unmap.call(this);
        };
      } catch {}
    return buf;
  };
}
export function watchCanopy(device) {
  try {
    const D = globalThis.GPUDevice?.prototype;
    if (!store.hooked && D && typeof D.createBuffer === 'function') {
      watch(D);
      store.hooked = true;
    }
    if (device && Object.prototype.hasOwnProperty.call(device, 'createBuffer') && !device[KEY]) {
      watch(device);
      device[KEY] = true;
    }
  } catch {}
}
watchCanopy();

let seatAhead = null;
async function readSeat() {
  const res = await fetch(new URL('../../assets/f8-surge/seat.bin', import.meta.url));
  if (!res.ok) return null;
  let buf = await res.arrayBuffer();
  const b = new Uint8Array(buf, 0, 2);
  if (b[0] === 0x1f && b[1] === 0x8b)
    buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return buf;
}
export function fetchSeat() {
  if (!seatAhead) seatAhead = readSeat().catch(() => null);
}
export async function loadSeat() {
  const buf = await (seatAhead || readSeat().catch(() => null));
  seatAhead = null;
  const T = store.top;
  store.drawn = null;
  if (!buf || !T) return false;
  const U = new Uint32Array(T.buffer, T.byteOffset, T.length);
  let h = 2166136261;
  for (let i = 0; i < U.length; i += 5) h = Math.imul(h ^ U[i], 16777619) >>> 0;
  const [key, n] = new Uint32Array(buf, 0, 2);
  if (key !== h) return false;
  const K = new Uint32Array(buf, 8, n),
    Q = new Int16Array(buf, 8 + n * 4, n),
    D = T.slice();
  for (let i = 0; i < n; i++) D[K[i]] = Q[i] === -32768 ? -99 : Q[i] / 500;
  store.drawn = D;
  return true;
}

export function surface(ctx, cut) {
  const L = cut.canyon,
    R = ctx.shared.reef,
    T = store.top;
  const G = new Float32Array(NX * NZ).fill(NaN);
  const cell = (x, z) =>
    Math.min(NZ - 1, Math.max(0, Math.floor((z - Z0) / C))) * NX +
    Math.min(NX - 1, Math.max(0, Math.floor((x - X0) / C)));
  const rockAt = (x, z) => {
    let y = L.topAt(x, z) + 0.8;
    for (let n = 0; n < 40; n++) {
      const d = L.sdf(x, y, z);
      if (d < 0.02) break;
      y -= Math.max(d * 0.9, 0.04);
    }
    return y;
  };
  const ground = (x, z) => {
    const k = cell(x, z);
    let v = G[k];
    if (v !== v) v = G[k] = rockAt(X0 + ((k % NX) + 0.5) * C, Z0 + (Math.floor(k / NX) + 0.5) * C);
    return v;
  };
  const F = T || new Float32Array(NX * NZ).fill(NaN);
  const coral = (x, z) => {
    const k = cell(x, z);
    let v = F[k];
    if (v !== v) {
      const g = ground(x, z);
      v = g;
      if (R?.coralSdf) {
        let q = g + 2.5;
        for (let n = 0; n < 16 && q > g; n++) {
          const d = R.coralSdf(x, q, z);
          if (d < 0.1) {
            v = q;
            break;
          }
          q -= Math.max(d, 0.12);
        }
      }
      F[k] = v;
    }
    return v;
  };
  const top = (x, z) => Math.max(ground(x, z), coral(x, z));
  const seat = (x, z, r = 0.25) => {
    const A = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) A.push(top(x + i * r, z + j * r));
    A.sort((a, b) => a - b);
    return A[4];
  };
  const clear = (x, y, z) => Math.min(L.sdf(x, y, z), y - top(x, z) + 0.1);
  const D = T && store.drawn,
    drawn = (x, z) => Math.max(ground(x, z), D[cell(x, z)]);
  const seatOn = (f, x, z, r) => {
    const A = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) A.push(f(x + i * r, z + j * r));
    A.sort((a, b) => a - b);
    return A[4];
  };
  return {
    ground,
    top,
    seat,
    clear,
    captured: !!T,
    drawn: D ? drawn : top,
    seated: !!D,
    shift: D ? (x, z, r = 0.25) => seatOn(drawn, x, z, r) - seatOn(top, x, z, r) : () => 0,
    rest: (x, z, r = 0.2) => seatOn(D ? drawn : top, x, z, r),
  };
}
