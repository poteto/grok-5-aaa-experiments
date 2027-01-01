import { storageBuffer } from '../../engine/gpu.js';
import { makeRng } from '../../engine/rng.js';
import { smoothstep } from '../../engine/math.js';
import { sandEvents, puffAt, finesCrossSection, hazeAt } from './core/forage.js';
import { plan } from './staging.js';
import { SLICE, tdiff, wrapT } from './route.js';
import { SURGE, CURRENT } from './surge.js';

export function makeSand(G, info) {
  const rng = makeRng(808),
    sites = [],
    fish = [],
    events = [];
  plan.sandSites.forEach(([x, z, radius, count, t], k) => {
    const y = G.bed(x, z);
    sites.push({ x, y, z, t });
    if (!plan.forage) return;
    const haze = {
      current: CURRENT,
      offset: (s) => SURGE.dispAt(x, y, z, s, [0, 0, 0]),
      kh: 5e-3,
      kv: 1.5e-3,
      gain: 2,
    };
    const g = 40 + k;
    const cast = (path, o) => ({ g, kind: 'forage', sp: 7, v: rng.next(), seed: rng.next(), path, ...o });
    const S = sandEvents({
      kind: 'forage',
      center: [x, z],
      radius,
      count,
      length: 0.32,
      t0: 0,
      t1: SLICE,
      seed: 11 + k,
      ground: G.bed,
      haze,
    });
    for (const e of S.events) {
      e.h0 = 0.08;
      e.seed0 = rng.next();
      events.push(e);
    }
    for (const f of S.fish) {
      const dip = (s) => {
        let d = 0;
        for (const q of f.bursts) {
          const r = tdiff(q, s);
          if (Math.abs(r) < 1.2) d = Math.max(d, smoothstep(-0.9, -0.45, r) * (1 - smoothstep(0.3, 0.8, r)));
        }
        return d;
      };
      const N = Math.round(SLICE * 4),
        H = [];
      for (let j = 0; j < N; j++) {
        const a = f.path(j / 4 - 1.2),
          c = f.path(j / 4 + 1.6);
        H.push([c[0] - a[0], c[2] - a[2]]);
      }
      for (let it = 0; it < 6; it++) {
        const B = H.map((h) => h.slice());
        for (let j = 0; j < N; j++)
          for (let e = 0; e < 2; e++) H[j][e] = 0.25 * B[(j + N - 1) % N][e] + 0.5 * B[j][e] + 0.25 * B[(j + 1) % N][e];
      }
      const fwd = (s) => {
        const u = wrapT(s) * 4,
          j = Math.floor(u) % N,
          A = H[j],
          B = H[(j + 1) % N],
          w = u - Math.floor(u),
          hx = A[0] + (B[0] - A[0]) * w,
          hz = A[1] + (B[1] - A[1]) * w,
          l = Math.hypot(hx, hz) || 1,
          pi = 0.45 * dip(s) + 0.04;
        return [(hx / l) * Math.cos(pi), -Math.sin(pi), (hz / l) * Math.cos(pi)];
      };
      fish.push(
        cast(
          (s) => {
            const p = f.path(s);
            p[1] += 0.03 * (1 - dip(s));
            return p;
          },
          { L: f.length, fwd, drive: (s) => 0.5 * dip(s) },
        ),
      );
    }
    const base = { kind: 'burst', center: [0, 0], radius: 1.8, count: 1, length: 0.55, t0: 0, t1: SLICE, haze };
    let pick = null;
    for (let seed = 1; seed < 80; seed++) {
      const f0 = sandEvents({ ...base, seed, ground: () => 0 }).fish[0],
        q = f0.bursts[0],
        a = f0.path(q - 0.3),
        b = f0.path(q + 3),
        dx = b[0] - a[0],
        dz = b[2] - a[2];
      const cx = x - a[0] - dx * 0.5,
        cz = z - a[2] - dz * 0.5;
      const sc = Math.abs(dx) / Math.hypot(dx, dz) + 3 * (G.sand(a[0] + cx, a[2] + cz) + G.sand(b[0] + cx, b[2] + cz));
      if (!pick || sc > pick.sc) pick = { sc, seed, q, cx, cz, dx, dz };
    }
    for (let i = 0; i < 2; i++) {
      const B = sandEvents({
        ...base,
        seed: pick.seed,
        center: [pick.cx + (i - 0.5) * 0.3, pick.cz + (i - 0.5) * 0.9],
        ground: G.bed,
      });
      const f = B.fish[0],
        q = pick.q,
        sh = t + 0.4 * i - q,
        a = f.path(q - 0.3),
        b = f.path(q + 3.5);
      for (const e of B.events)
        if (e.t >= q - 1e-6 && e.t < q + 0.6) {
          e.t = wrapT(e.t + sh);
          e.h0 = 0.1;
          e.seed0 = rng.next();
          events.push(e);
        }
      const l = Math.hypot(pick.dx, pick.dz),
        hx = pick.dx / l,
        hz = pick.dz / l;
      const rel = (s) => wrapT(s - q - sh + 4) - 4;
      const path = (s) => {
        const r = rel(s);
        if (r < -0.3) return a.slice();
        if (r < 3.5) return f.path(q + r);
        const w = smoothstep(8, SLICE - 5, r),
          bow = 0.5 * Math.sin(Math.PI * w) * (i ? 1 : -1),
          px = a[0] + (b[0] - a[0]) * (1 - w) - hz * bow,
          pz = a[2] + (b[2] - a[2]) * (1 - w) + hx * bow;
        return [px, G.bed(px, pz) + (a[1] - G.bed(a[0], a[2])) + 0.1 * Math.sin(Math.PI * w), pz];
      };
      const y0 = Math.atan2(hx, hz),
        turn = i ? 1 : -1;
      const fwd = (s) => {
        const r = rel(s),
          yy = y0 + turn * Math.PI * (r < 0 ? 1 + smoothstep(-4, -0.5, r) : smoothstep(5, 9, r));
        return [Math.sin(yy), 0, Math.cos(yy)];
      };
      fish.push(
        cast(path, {
          L: f.length,
          fwd,
          drive: (s) => {
            const r = rel(s);
            return smoothstep(-0.2, 0.1, r) * (1 - smoothstep(0.8, 2.2, r));
          },
        }),
      );
    }
  });
  info.sand = sites.map((s) => [s.x, s.z, s.t]);
  const o = new Float64Array(7);
  return {
    sites,
    fish,
    events,
    fallback: true,
    at: (t) => hazeAt(events, t),
    puffAt,
    crossSection: finesCrossSection,
    puffs(t) {
      const out = [];
      for (const e of events) if (puffAt(e, t, o)) out.push(Array.from(o));
      return out;
    },
  };
}

const WGSL = `
@group(2) @binding(0) var<storage, read> pt: array<vec4f>;
struct VO { @builtin(position) pos: vec4f, @location(0) q: vec4f, @location(1) c: vec4f, @location(2) e: vec2f };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO;
  let P = pt[ii * 3u]; let Q = pt[ii * 3u + 1u]; let R = pt[ii * 3u + 2u];
  var C = array<vec2f, 6>(vec2f(-1, -1), vec2f(1, -1), vec2f(1, 1), vec2f(-1, -1), vec2f(1, 1), vec2f(-1, 1));
  let c = C[vi];
  let toC = normalize(frame.camPos.xyz - P.xyz);
  let right = normalize(cross(vec3f(0.0, 1.0, 0.0), toC)); let upv = cross(toC, right);
  let sh = P.w; let sv = Q.x;
  //
  let syp = sqrt(sv * sv * upv.y * upv.y + sh * sh * (1.0 - upv.y * upv.y));
  let tau = Q.y / (6.2832 * sh * syp);
  let amb = ambientIrradiance(P.xyz, vec3f(0.0, 1.0, 0.0)) / PI;
  let sun = sunIrradiance(P.xyz) / PI * sunShadowTap(P.xyz + vec3f(0.0, 0.15, 0.0));
  let phase = 0.85 + 0.6 * pow(max(dot(-toC, frame.sunDir.xyz), 0.0), 4.0);
  let col = vec3f(0.86, 0.76, 0.60) * (amb * 1.5 + sun * 1.3 * phase);
  let off = c * 2.3;
  var w = P.xyz + right * off.x * sh + upv * off.y * syp;
  //
  let pull = min(sh * 0.8, 0.3);
  w = frame.camPos.xyz + (w - frame.camPos.xyz) * (1.0 - pull / max(distance(P.xyz, frame.camPos.xyz), 1.5));
  o.q = vec4f(off, R.x, Q.z);
  o.e = vec2f(off.y * syp * upv.y + (P.y - Q.w), R.y);
  o.c = vec4f(applyMediumForward(col, P.xyz), tau);
  o.pos = frame.viewProj * vec4f(w, 1.0);
  return o;
}
@fragment fn fs(i: VO) -> @location(0) vec4f {
  let q = i.q.xy; let s = i.q.z * 40.0; let t = i.q.w * 0.25;
  let n = sin(q.x * 2.1 + s + sin(q.y * 2.3 + s + t)) * sin(q.y * 2.6 - s * 1.7 + 0.8 * sin(q.x * 3.1 + t));
  let n2 = sin(q.x * 5.0 + q.y * 3.0 + s * 3.0 - t) * sin(q.y * 5.3 - q.x * 2.0 + s);
  let g = exp(-0.5 * dot(q, q)) * (1.0 - smoothstep(1.6, 2.3, length(q)));
  let tau = i.c.a * g * (1.0 + 0.4 * n + 0.12 * n2);
  let a = min(0.45, 1.0 - exp(-tau)) * smoothstep(-0.15, 0.08, i.e.x);
  //
  let col = i.c.rgb * mix(0.68, 1.15, clamp(q.y * 0.35 + 0.55 + 0.12 * n, 0.0, 1.0));
  return vec4f(col * a, a);
}`;

export function sedimentDraw({ engine, device }, sed, G) {
  const E = sed.events,
    n = E.length,
    S = new Float32Array(Math.max(n, 1) * 12),
    buf = storageBuffer(device, S, 'sediment'),
    o = new Float64Array(7);
  const layout = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } }],
  });
  const bg = device.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: buf } }] });
  const pipe = engine.createPipeline({
    label: 'sediment',
    wgsl: WGSL,
    buffers: [],
    bindGroupLayouts: [layout],
    cullMode: 'none',
    transparent: true,
  });
  let active = 0,
    last = NaN;
  return {
    name: 'sediment',
    preUpdate(st) {
      if (st.time === last) return;
      last = st.time;
      active = 0;
      for (let i = 0; i < n; i++) {
        const e = E[i];
        if (!puffAt(e, st.time, o)) continue;
        const q = active++ * 12,
          bed = G.bed(o[0], o[2]);
        S[q] = o[0];
        S[q + 1] = bed + (o[1] - e.bed);
        S[q + 2] = o[2];
        S[q + 3] = o[3];
        S[q + 4] = o[4];
        S[q + 5] = finesCrossSection(o[5]);
        S[q + 6] = o[6];
        S[q + 7] = bed;
        S[q + 8] = e.seed0;
        S[q + 9] = 1;
      }
      if (active) device.queue.writeBuffer(buf, 0, S, 0, active * 12);
    },
    drawTransparent(p) {
      if (!active || !sed.fallback) return;
      p.setBindGroup(2, bg);
      p.setPipeline(pipe);
      p.draw(6, active);
    },
    dispose() {
      buf.destroy();
    },
  };
}
