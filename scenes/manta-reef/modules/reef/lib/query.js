const CORAL_REACH = 1.5;
const CELL = 1.0;

const SOLID = { branch: 0.8, bush: 0.9, table: 0.95, plate: 0.9 };

function buildCoralField(colonies) {
  const n = colonies.length;
  const colStart = new Int32Array(n + 1);
  const axis = new Float32Array(n * 3);
  const sphere = new Float32Array(n * 4);
  let total = 0;
  for (let i = 0; i < n; i++) total += colonies[i].slabs ? colonies[i].slabs.length : 0;
  const S = new Float32Array(total * 5);
  let ns = 0;
  for (let i = 0; i < n; i++) {
    const c = colonies[i];
    const k = SOLID[c.a && c.a.cls] || 1;
    axis[i * 3] = c.B[3];
    axis[i * 3 + 1] = c.B[4];
    axis[i * 3 + 2] = c.B[5];
    sphere[i * 4] = c.cx;
    sphere[i * 4 + 1] = c.cy;
    sphere[i * 4 + 2] = c.cz;
    sphere[i * 4 + 3] = c.R;
    colStart[i] = ns / 5;
    for (const s of c.slabs || []) {
      const hh = Math.max(s.hh, 0.005),
        r = Math.max(s.r * k, 0.01);
      S[ns] = s.x;
      S[ns + 1] = s.y;
      S[ns + 2] = s.z;
      S[ns + 3] = hh;
      S[ns + 4] = r;
      ns += 5;
      const ext = Math.hypot(s.x - c.cx, s.y - c.cy, s.z - c.cz) + Math.hypot(hh, r);
      if (ext > sphere[i * 4 + 3]) sphere[i * 4 + 3] = ext;
    }
  }
  colStart[n] = ns / 5;
  const box = new Int32Array(n * 6),
    lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    const R = sphere[i * 4 + 3] + CORAL_REACH;
    for (let j = 0; j < 3; j++) {
      const p = sphere[i * 4 + j],
        a = Math.floor((p - R) / CELL),
        b = Math.floor((p + R) / CELL);
      box[i * 6 + j] = a;
      box[i * 6 + 3 + j] = b;
      if (a < lo[j]) lo[j] = a;
      if (b > hi[j]) hi[j] = b;
    }
  }
  const [gx, gy, gz] = n ? lo : [0, 0, 0];
  const [nx, ny, nz] = n ? [0, 1, 2].map((j) => hi[j] - lo[j] + 1) : [0, 0, 0];
  const start = new Int32Array(nx * ny * nz + 1);
  const each = (f) => {
    for (let i = 0; i < n; i++) {
      const o = i * 6,
        c0 = box[o + 2] - gz,
        c1 = box[o + 5] - gz;
      for (let a = box[o] - gx; a <= box[o + 3] - gx; a++)
        for (let b = box[o + 1] - gy; b <= box[o + 4] - gy; b++) {
          const row = (a * ny + b) * nz;
          for (let c = row + c0, e = row + c1; c <= e; c++) f(c, i);
        }
    }
  };
  each((c) => {
    start[c + 1]++;
  });
  for (let c = 0; c < start.length - 1; c++) start[c + 1] += start[c];
  const items = new Int32Array(start[start.length - 1]),
    fill = start.slice(0, -1);
  each((c, i) => {
    items[fill[c]++] = i;
  });
  const TC = 4,
    top = new Map();
  const tkey = (i, j) => (i + 512) * 1024 + (j + 512);
  for (let i = 0; i < n; i++) {
    const R = sphere[i * 4 + 3],
      x = sphere[i * 4],
      z = sphere[i * 4 + 2],
      y = sphere[i * 4 + 1] + R;
    for (let a = Math.floor((x - R) / TC) - 1; a <= Math.floor((x + R) / TC) + 1; a++)
      for (let b = Math.floor((z - R) / TC) - 1; b <= Math.floor((z + R) / TC) + 1; b++) {
        const kk = tkey(a, b);
        if (!(top.get(kk) >= y)) top.set(kk, y);
      }
  }
  return (x, y, z) => {
    const a = Math.floor(x / CELL) - gx,
      b = Math.floor(y / CELL) - gy,
      c = Math.floor(z / CELL) - gz;
    let best = CORAL_REACH,
      q = 0,
      end = 0;
    if (a >= 0 && b >= 0 && c >= 0 && a < nx && b < ny && c < nz) {
      const cell = (a * ny + b) * nz + c;
      q = start[cell];
      end = start[cell + 1];
    }
    if (q === end) {
      const t = top.get(tkey(Math.floor(x / TC), Math.floor(z / TC)));
      return t === undefined ? TC : Math.max(CORAL_REACH, Math.min(TC, y - t));
    }
    for (; q < end; q++) {
      const i = items[q];
      const dx = x - sphere[i * 4],
        dy = y - sphere[i * 4 + 1],
        dz = z - sphere[i * 4 + 2];
      const d2 = dx * dx + dy * dy + dz * dz,
        reach = sphere[i * 4 + 3] + best + 1e-3;
      if (d2 > reach * reach || Math.sqrt(d2) - sphere[i * 4 + 3] >= best) continue;
      const ax = axis[i * 3],
        ay = axis[i * 3 + 1],
        az = axis[i * 3 + 2];
      for (let s = colStart[i] * 5; s < colStart[i + 1] * 5; s += 5) {
        const ex = x - S[s],
          ey = y - S[s + 1],
          ez = z - S[s + 2];
        const h = ex * ax + ey * ay + ez * az;
        const px = ex - ax * h,
          py = ey - ay * h,
          pz = ez - az * h;
        const dr = Math.sqrt(px * px + py * py + pz * pz) - S[s + 4];
        const dh = Math.abs(h) - S[s + 3];
        const ox = dr > 0 ? dr : 0,
          oy = dh > 0 ? dh : 0;
        const d = Math.sqrt(ox * ox + oy * oy) + Math.min(Math.max(dr, dh), 0);
        if (d < best) best = d;
      }
    }
    return best;
  };
}

function wrap3(f) {
  return (p, y, z) => {
    if (typeof p === 'number') return f(p, y, z);
    if (p.length !== undefined) return f(p[0], p[1], p[2]);
    return f(p.x, p.y, p.z);
  };
}

function buildSubstrate(terrain, sand) {
  const sandH = sand && sand.heightAt ? (x, z) => sand.heightAt(x, z) : (x, z) => terrain.sandHeight(x, z);
  const rockSdf = terrain.rockSdf ? (x, y, z) => terrain.rockSdf(x, y, z) : null;
  const sandNormal = (x, z) => {
    const e = 0.1;
    const hx = sandH(x + e, z) - sandH(x - e, z),
      hz = sandH(x, z + e) - sandH(x, z - e);
    const l = Math.hypot(hx, 2 * e, hz);
    return [-hx / l, (2 * e) / l, -hz / l];
  };
  const substrate = rockSdf
    ? (x, y, z) => Math.min(rockSdf(x, y, z), y - sandH(x, z))
    : (x, y, z) => Math.min(terrain.sdf(x, y, z), y - sandH(x, z));
  const surfaceAt = (x, z) => {
    const t = terrain.surfaceAt(x, z);
    const sh = sandH(x, z);
    if (t.kind === 'rock') {
      if (t.y > sh + 0.02) return { y: t.y, normal: t.normal, kind: 'rock', sand: 0, ao: t.ao ?? 1 };
    } else if (rockSdf && sh < t.y - 0.01 && rockSdf(x, sh + 0.02, z) < 0) {
      let a = sh,
        b = t.y + 0.02;
      for (let i = 0; i < 10; i++) {
        const m = (a + b) * 0.5;
        if (rockSdf(x, m, z) < 0) a = m;
        else b = m;
      }
      return { y: a, normal: grad(rockSdf, x, a, z), kind: 'rock', sand: 0, ao: 1 };
    }
    return { y: sh, normal: sandNormal(x, z), kind: 'sand', sand: 1, ao: 1 };
  };
  return { sandH, rockSdf, substrate, surfaceAt };
}

function grad(f, x, y, z, e = 0.05) {
  const nx = f(x + e, y, z) - f(x - e, y, z),
    ny = f(x, y + e, z) - f(x, y - e, z),
    nz = f(x, y, z + e) - f(x, y, z - e);
  const l = Math.hypot(nx, ny, nz) || 1;
  return [nx / l, ny / l, nz / l];
}

export function substrateView(terrain, sand) {
  if (!sand || !sand.heightAt) return terrain;
  const { sandH, substrate, surfaceAt } = buildSubstrate(terrain, sand);
  let samples = terrain.samples;
  if (samples && samples.length) {
    const st = 12,
      n = Math.floor(samples.length / st);
    const keep = new Float32Array(samples.length);
    let k = 0;
    for (let i = 0; i < n; i++) {
      const o = i * st;
      if (samples[o + 1] < sandH(samples[o], samples[o + 2]) + 0.03) continue;
      keep.set(samples.subarray(o, o + st), k);
      k += st;
    }
    samples = keep.slice(0, k);
  }
  return {
    ...terrain,
    samples,
    sampleCount: samples ? samples.length / 12 : 0,
    sandHeight: sandH,
    sdf: substrate,
    surfaceAt,
  };
}

export function buildQueries(terrain, sand, scatter) {
  const { sandH, rockSdf, substrate, surfaceAt } = buildSubstrate(terrain, sand);
  const coralSdf = buildCoralField(scatter.colonies || []);
  const full = (x, y, z) => Math.min(substrate(x, y, z), coralSdf(x, y, z));
  const raycast = (o, d, maxT = 100) => {
    const l = Math.hypot(d[0], d[1], d[2]) || 1;
    const dx = d[0] / l,
      dy = d[1] / l,
      dz = d[2] / l;
    let t = 0;
    for (let i = 0; i < 400 && t < maxT; i++) {
      const x = o[0] + dx * t,
        y = o[1] + dy * t,
        z = o[2] + dz * t;
      const s = full(x, y, z);
      if (s < 0.01) {
        const kind = coralSdf(x, y, z) <= s ? 'coral' : rockSdf && rockSdf(x, y, z) > y - sandH(x, z) ? 'sand' : 'rock';
        return { t, pos: [x, y, z], normal: grad(full, x, y, z), kind };
      }
      t += Math.max(s * 0.8, 0.02);
    }
    return null;
  };
  const attachPoints = (scatter.attachPoints || []).filter(
    (a) => a.anchor || a.pos[1] > sandH(a.pos[0], a.pos[2]) + 0.03,
  );
  return {
    surfaceAt,
    sdf: wrap3(full),
    substrateSdf: wrap3(substrate),
    coralSdf: wrap3(coralSdf),
    raycast,
    attachPoints,
  };
}
