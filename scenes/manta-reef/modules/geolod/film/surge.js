import { filmState } from './index.js';

const STRIDE = 12;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const s8 = (v) => Math.round(clamp(v, -1, 1) * 127);

function clumps(P, n, size) {
  const C = [];
  const step = Math.max(1, Math.floor(n / 3000));
  const S = [];
  for (let i = 0; i < n; i += step) S.push(i);
  for (const i of S) {
    const x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2];
    let hit = false;
    for (const c of C) {
      const d = (c[0] - x) ** 2 + (c[1] - y) ** 2 + (c[2] - z) ** 2;
      if (d < size * size) {
        hit = true;
        break;
      }
    }
    if (!hit) C.push([x, y, z, 0]);
  }
  for (let it = 0; it < 6; it++) {
    const A = C.map(() => [0, 0, 0, 0]);
    for (const i of S) {
      const x = P[i * 3],
        y = P[i * 3 + 1],
        z = P[i * 3 + 2];
      let b = 0,
        bd = 1e9;
      for (let k = 0; k < C.length; k++) {
        const c = C[k],
          d = (c[0] - x) ** 2 + (c[1] - y) ** 2 + (c[2] - z) ** 2;
        if (d < bd) {
          bd = d;
          b = k;
        }
      }
      const a = A[b];
      a[0] += x;
      a[1] += y;
      a[2] += z;
      a[3]++;
    }
    A.forEach((a, k) => {
      if (a[3]) C[k] = [a[0] / a[3], a[1] / a[3], a[2] / a[3], a[3]];
    });
  }
  return C.filter((c) => c[3] > 0);
}

function buds(P, I, U8, n) {
  const top = new Int32Array(n).fill(-1),
    low = new Int32Array(n).fill(n);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t],
      b = I[t + 1],
      c = I[t + 2],
      lo = Math.min(a, b, c),
      hi = Math.max(a, b, c);
    if (hi - lo > 5) continue;
    if (hi > top[lo]) top[lo] = hi;
    if (lo < low[hi]) low[hi] = lo;
  }
  const O = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    if (U8[i * 32 + 22] !== 64 || top[i] < 0) continue;
    const S = top[i] - i,
      e = top[i] + 1;
    if ((S !== 3 && S !== 4) || e >= n || low[e] !== i + 1) continue;
    const m = [0, 1, 2].map((k) => (P[i * 3 + k] + P[e * 3 + k]) / 2);
    for (let v = i; v <= e; v++) for (let k = 0; k < 3; k++) O[v * 3 + k] = P[v * 3 + k] - m[k];
    i = e;
  }
  return O;
}

function bake(buf, I, kind, out, o0, sun) {
  const n = buf.byteLength / 32,
    F = new Float32Array(buf),
    N8 = new Int8Array(buf),
    U8 = new Uint8Array(buf);
  const O = new Int8Array(out.buffer, o0 * STRIDE, n * STRIDE);
  const P = new Float32Array(n * 3),
    ex = new Float32Array(n);
  let cx = 0,
    cy = 0,
    cz = 0,
    m = 0,
    m2 = 0,
    cnt = 0;
  const fan = kind === 'fan',
    use = (i) => fan || U8[i * 32 + 22] === 64;
  for (let i = 0; i < n; i++) {
    const x = F[i * 8],
      y = F[i * 8 + 1],
      z = F[i * 8 + 2];
    P[i * 3] = x;
    P[i * 3 + 1] = y;
    P[i * 3 + 2] = z;
    ex[i] = (U8[i * 32 + 19] / 255) * 0.7 + (U8[i * 32 + 21] / 255) * 0.3;
    if (!use(i)) continue;
    cx += x;
    cy += y;
    cz += z;
    m += ex[i];
    m2 += ex[i] * ex[i];
    cnt++;
  }
  if (cnt < 50) return;
  cx /= cnt;
  cy /= cnt;
  cz /= cnt;
  m /= cnt;
  const sd = Math.sqrt(Math.max(1e-4, m2 / cnt - m * m));
  const Q = new Float32Array(cnt * 3);
  let j = 0,
    R = 0;
  for (let i = 0; i < n; i++)
    if (use(i)) {
      Q[j++] = P[i * 3];
      Q[j++] = P[i * 3 + 1];
      Q[j++] = P[i * 3 + 2];
      R += Math.hypot(P[i * 3] - cx, P[i * 3 + 1] - cy, P[i * 3 + 2] - cz);
    }
  R = Math.max(0.1, (R / cnt) * 1.4);
  let kx = sun[0] * 1.8,
    ky = sun[1] * 0.8 + 0.3,
    kz = sun[2] * 1.8;
  const kl = Math.hypot(kx, ky, kz);
  kx /= kl;
  ky /= kl;
  kz /= kl;
  const size = clamp(R * (fan ? 0.75 : 0.62), 0.22, 0.6),
    C = clumps(Q, cnt, size);
  const B = fan ? null : buds(P, I, U8, n);
  const T = new Float32Array(n * 3),
    mean = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2],
      b = i * STRIDE;
    let dx = x - cx,
      dy = y - cy + R * 0.35,
      dz = z - cz;
    const dl = Math.hypot(dx, dy, dz) || 1;
    dx /= dl;
    dy /= dl;
    dz /= dl;
    let d1 = 1e9,
      d2 = 1e9,
      k1 = 0;
    for (let k = 0; k < C.length; k++) {
      const c = C[k],
        d = (c[0] - x) ** 2 + (c[1] - y) ** 2 + (c[2] - z) ** 2;
      if (d < d1) {
        d2 = d1;
        d1 = d;
        k1 = k;
      } else if (d < d2) d2 = d;
    }
    const c = C[k1],
      ox = x - c[0],
      oy = y - c[1],
      oz = z - c[2],
      ol = Math.hypot(ox, oy, oz) || 1e-4;
    const crease = C.length > 1 ? ss(0.02, size * 0.6, Math.sqrt(d2) - Math.sqrt(d1)) : 1;
    const inside = 1 - ss(size * 0.9, size * 1.5, ol);
    let nx = ox / (size * 0.5) + dx * 0.35,
      ny = oy / (size * 0.5) + dy * 0.35 + 0.15,
      nz = oz / (size * 0.5) + dz * 0.35;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl;
    ny /= nl;
    nz /= nl;
    const lit = ss(-0.5, 0.8, nx * kx + ny * ky + nz * kz);
    const z1 = clamp((ex[i] - m) / sd, -2.5, 2.5);
    T[i * 3] = (lit * 1.5 + crease * 0.9 - 1.3) * inside;
    T[i * 3 + 1] = z1 * 0.5;
    T[i * 3 + 2] = (ss(-0.5, 0.85, dx * kx + dy * ky + dz * kz) - 0.5) * 1.4 + clamp((y - cy) / R, -1, 1) * 0.4;
    if (use(i)) for (let k = 0; k < 3; k++) mean[k] += T[i * 3 + k] / cnt;
    if (fan) continue;
    const mat = U8[i * 32 + 22] >> 5,
      hold = ss(0.2, 0.45, clamp(N8[i * 32 + 15] / 127, 0, 1));
    if (mat !== 0 && mat !== 2) continue;
    let px = 0,
      py = 0,
      pz = 0,
      ws = 0;
    const sg = 1 / (2 * (size * 0.4) ** 2);
    for (let k = 0; k < C.length; k++) {
      const c2 = C[k],
        ex2 = c2[0] - x,
        ey2 = c2[1] - y,
        ez2 = c2[2] - z,
        w2 = Math.exp(-(ex2 * ex2 + ey2 * ey2 + ez2 * ez2) * sg);
      px += ex2 * w2;
      py += ey2 * w2;
      pz += ez2 * w2;
      ws += w2;
    }
    const pk = (0.28 * hold * inside) / Math.max(ws, 1e-6);
    px *= pk;
    py *= pk;
    pz *= pk;
    const pl = Math.hypot(px, py, pz),
      lim = pl > 0.07 ? 0.07 / pl : 1;
    O[b] = s8((px * lim) / 0.08);
    O[b + 1] = s8((py * lim) / 0.08);
    O[b + 2] = s8((pz * lim) / 0.08);
    let bx = B[i * 3],
      by = B[i * 3 + 1],
      bz = B[i * 3 + 2];
    const bl = Math.hypot(bx, by, bz);
    const g = (Math.min(bl * 0.6, 0.018) / (bl || 1)) * crease * hold * ss(-0.5, 0.8, z1);
    O[b + 8] = s8((bx * g) / 0.02);
    O[b + 9] = s8((by * g) / 0.02);
    O[b + 10] = s8((bz * g) / 0.02);
    O[b + 11] = mat === 0 ? 127 : 0;
  }
  for (let i = 0; i < n; i++) {
    const b = i * STRIDE;
    for (let k = 0; k < 3; k++) O[b + 4 + k] = s8((T[i * 3 + k] - mean[k]) / 1.5);
    O[b + 7] = fan ? 127 : 0;
  }
}

const CODE = `
struct FmU { a: vec4f, b: vec4f, c: vec4f, d: vec4f };
@group(2) @binding(5) var<uniform> fmU: FmU;
`;
const MOVE = `
  let fmPix = 2.0 * length(frame.camPos.xyz - v.pos) * frame.resolution.w / abs(frame.proj[1][1]);
  let fmS = fmU.a.x * smoothstep(0.0015, 0.004, fmPix);
  let p = v.pos + bend + gTurn(v.fm0.xyz * (0.08 * fmU.b.x) + v.fm2.xyz * (0.02 * fmU.c.x)) * fmS;`;
const LIGHT = `
  {
    let t = v.fm1.xyz * 1.5;
    var st = t.x * fmU.a.y + t.y * fmU.a.z + t.z * fmU.a.w - v.fm2.w * fmU.c.y + fmU.b.w;
    if (v.fm1.w > 0.5) { st = (t.x * 0.6 + t.y + t.z) * fmU.b.y + fmU.b.z; }
    st = clamp(st, -2.2, 1.6) * fmS * (1.0 + fmU.c.w * smoothstep(9.0, 20.0, dist));
    //
    let fl = luminance(lit + dir) / max(luminance(sun + wc), 1e-5);
    let knee2 = select(0.14, 0.085, mat == 1u);
    st *= select(1.0, mix(1.0, fmU.d.x, smoothstep(0.5, 1.3, fl / knee2)), st > 0.0);
    let g = exp2(st) * mix(vec3f(1.0), 0.8 + 0.4 * hue, saturate(-st * 0.7) * fmU.c.z);
    lit *= g; dir *= g;
  }
`;

const sub = (s, a, b) => {
  if (s.split(a).length !== 2) throw new Error('film: anchor ' + a);
  return s.replace(a, () => b);
};
export function surgeWGSL(src, traced = false) {
  let s = sub(
    src,
    '@location(5) e: vec4f };',
    '@location(5) e: vec4f, @location(6) fm0: vec4f, @location(7) fm1: vec4f, @location(8) fm2: vec4f };' + CODE,
  );
  s = sub(s, '  let p = v.pos + bend;', MOVE);
  if (traced) {
    const L2 = LIGHT.replace('{', '{ let wc = Ef; let hue = alb / max(max(alb.r, max(alb.g, alb.b)), 1e-4);').replace(
      'lit *= g; dir *= g;',
      'o.lit *= g; o.dir = vec4f(o.dir.rgb * g, o.dir.a);',
    );
    s = sub(s, '  o.rp = v.pos;', L2 + '  o.rp = v.pos;');
  } else s = sub(s, '  o.lit = lit / PI;', LIGHT + '  o.lit = lit / PI;');
  return s;
}

export function surgeForm(ctx, engine, list, vb, src, layout) {
  try {
    const dev = engine.device,
      nv = vb / 32;
    if (!nv) return null;
    const S = filmState(ctx, engine);
    if (!S) return null;
    const code = surgeWGSL(src(), /fn\s+giUnpack3\s*\(/.test(engine.sharedWGSL?.() || ''));
    const t0 = performance.now();
    const data = new Int8Array(nv * STRIDE);
    for (const it of list) bake(it.r.v, it.r.i, it.J.kind, data, it.v0, it.J.sun || [0.26, 0.93, -0.24]);
    const buf = dev.createBuffer({
      label: 'film.surge',
      size: data.byteLength,
      usage: GPUBufferUsage.VERTEX,
      mappedAtCreation: true,
    });
    new Int8Array(buf.getMappedRange()).set(data);
    buf.unmap();
    const bgl = dev.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: 3, buffer: { type: 'uniform' } },
        { binding: 1, visibility: 2, texture: {} },
        { binding: 2, visibility: 2, sampler: {} },
        { binding: 3, visibility: 1, buffer: { type: 'read-only-storage' } },
        { binding: 4, visibility: 1, buffer: { type: 'read-only-storage' } },
        { binding: 5, visibility: 1, buffer: { type: 'uniform' } },
      ],
    });
    const ub = dev.createBuffer({ size: 64, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    const pipe = engine.createPipeline({
      label: 'surge.growth.film',
      wgsl: code,
      cullMode: 'none',
      bindGroupLayouts: [bgl],
      buffers: [
        ...layout,
        {
          arrayStride: STRIDE,
          attributes: [0, 1, 2].map((k) => ({ shaderLocation: 6 + k, offset: k * 4, format: 'snorm8x4' })),
        },
      ],
    });
    Object.assign(S.part.info, {
      soft: true,
      bakeMs: Math.round(performance.now() - t0),
      mb: +(data.byteLength / 1e6).toFixed(1),
    });
    let bg = null;
    return {
      bind(entries) {
        bg = dev.createBindGroup({ layout: bgl, entries: [...entries, { binding: 5, resource: { buffer: ub } }] });
      },
      draw(pass, vbuf) {
        const s = S.now();
        if (!(s > 0) || !bg) return false;
        dev.queue.writeBuffer(ub, 0, S.surge(s));
        pass.setPipeline(pipe);
        pass.setBindGroup(2, bg);
        pass.setVertexBuffer(0, vbuf);
        pass.setVertexBuffer(1, buf);
        return true;
      },
    };
  } catch (e) {
    console.warn('film form left out of soft coral:', e?.message || e);
    return null;
  }
}
