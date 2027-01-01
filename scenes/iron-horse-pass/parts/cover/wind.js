export async function loadMotion() {
  try {
    return await import('../../lib/motion/foliage/index.js');
  } catch {
    return null;
  }
}
export async function windAdapter(ctx, lib, own = false) {
  const gain0 = ctx.param?.('cvwind', 1) ?? 1;
  if (lib?.getFoliage && !own) {
    try {
      const f = await lib.getFoliage(ctx);
      if (f?.gustWGSL && (ctx.param?.('cvstem', 1) ?? 1)) {
        const g = gain0.toFixed(3);
        return {
          source: 'lib/motion',
          farWGSL:
            f.wgsl(9, 1) + '\nfn cdGust(p: vec3f) -> f32 { return folSheen(p, frame.camPos.xyz - p, frameTime()); }\n',
          bindings: f.bindings(9),
          cell: () => [0, 0, 0, 0],
          update: (t, fr) => f.update(t, fr),
          dispose() {},
          sway: (x, y, z, t, h, scrub) => f.swayAt?.(x, y, z, t, scrub ? 'shrub' : 'grass', h),
          wgsl:
            f.wgsl(9, 1) +
            `
fn cvSway(base: vec3f, h: f32, seed: f32, stiff: f32, cell: vec4f, t: f32, prev: u32) -> vec3f {
  let id = floor(seed * 65536.0); let up = vec3f(0.0, 1.0, 0.0); let hh = max(h, 0.15);
  if (stiff < 0.6) {
    let o = folTreeAt(folTreeState(base, hh, id, FOL_SHRUB, t), base + up * hh, up, 0.0);
    var d = o.d.xz / hh * (stiff / 0.4) * 1.6 * ${g}; let l = length(d); if (l > 0.6) { d *= 0.6 / l; }
    return vec3f(d.x, o.sheen, d.y);
  }
  let fo = folForced(base, 0.6, 0.0, t); let r = folHash(id);
  let b = folWorld(folMeadow(base.xz, t).xy) * (folBuf[26u].x * folBuf[0u].z * min(stiff * 1.35, 1.15) * ${g});
  let d = b + (fo + folBuffet(base.xz, fo, r * 6.283, fract(r * 71.3), t, folD(9u).x)) * (stiff * ${g});
  return vec3f(d.x, folGlint(b, cu.cam.xz - base.xz) + 0.3 * min(length(fo), 0.7), d.y);
}`,
          stemWGSL:
            f.gustWGSL(9, 1) +
            `
// Correction from the patch centre c to one stem rooted at p: bend xz and a light factor in y.
fn cvStem(c: vec3f, p: vec3f, h: f32, rnd: f32, stiff: f32, t: f32) -> vec3f {
  let k = min(stiff * 1.35, 1.15) * ${g};
  let f = clamp(1.0 / sqrt(max(h, 0.15)), 0.8, 2.4) * (0.8 + 0.4 * fract(rnd * 7.77));
  let b = folStem(p.xz, rnd, f, t, folMeadow(p.xz, t)) * k;
  let b0 = folWorld(folMeadow(c.xz, t).xy) * (folBuf[26u].x * folBuf[0u].z * k);
  let e = frame.camPos.xz - p.xz;
  return vec3f(b.x - b0.x, folGlint(b, e) - folGlint(b0, e), b.y - b0.y);
}`,
        };
      }
      if (f?.wgsl && f.active !== false)
        return {
          source: 'lib/motion',
          farWGSL:
            f.wgsl(9, 1) + '\nfn cdGust(p: vec3f) -> f32 { return folSheen(p, frame.camPos.xyz - p, frameTime()); }\n',
          bindings: f.bindings(9),
          cell: () => [0, 0, 0, 0],
          update: (t, fr) => f.update(t, fr),
          dispose() {},
          sway: (x, y, z, t, h, scrub) => f.swayAt?.(x, y, z, t, scrub ? 'shrub' : 'grass', h),
          wgsl:
            f.wgsl(9, 1) +
            `
fn cvSway(base: vec3f, h: f32, seed: f32, stiff: f32, cell: vec4f, t: f32, prev: u32) -> vec3f {
  let id = floor(seed * 65536.0); let up = vec3f(0.0, 1.0, 0.0); let hh = max(h, 0.15);
  if (stiff < 0.6) {
    // scrub: take the shared scrub response at the top of the plant; cvBend distributes it
    let o = folTreeAt(folTreeState(base, hh, id, FOL_SHRUB, t), base + up * hh, up, 0.0);
    var d = o.d.xz / hh * (stiff / 0.4) * 1.6 * ${gain0.toFixed(3)}; let l = length(d); if (l > 0.6) { d *= 0.6 / l; }
    return vec3f(d.x, o.sheen, d.y);
  }
  let s = folGrassState(base, 0.5, id, t); let o = folGrassAt(s, base, hh, id, base + up * hh, up);
  var d = s.tip * stiff * ${gain0.toFixed(3)}; let l = length(d); if (l > 1.5) { d *= 1.5 / l; }
  return vec3f(d.x, o.sheen, d.y);
}`,
        };
    } catch (e) {
      console.warn('cover: shared motion unavailable, using local wind', e?.message || e);
    }
  }
  const P = ctx.physics,
    L = ctx.layout;
  const W = P?.wind || L.makeWind?.(L.WIND) || {};
  let table = W.table && W.table.length >= 248 ? Float32Array.from(W.table) : null;
  if (!table) {
    table = new Float32Array(248);
    const w = L.WIND || [0.4, 0, 1],
      l = Math.hypot(w[0], w[2]) || 1;
    table.set([w[0] / l, w[2] / l, 3, 0, 0.1, 10]);
  }
  const turb = W.turbulence ?? 0.25,
    gain = ctx.param?.('cvwind', 1) ?? 1;
  const V = P?.verge && P.evaluate ? P.verge : null;
  const nV = V ? V.first + V.count : 0;
  const bufF = new Float32Array(248 + 8 * Math.max(4, nV) * 2 + 8);
  bufF.set(table.subarray(0, 248));
  if (nV) {
    try {
      await P.preparePrev?.();
    } catch {}
  }
  const buf = ctx.device.createBuffer({ size: bufF.byteLength, usage: 128 | 8 });
  ctx.device.queue.writeBuffer(buf, 0, bufF, 0, 248);
  const tmp = new Float32Array(Math.max(1, nV) * 8);
  const up = (tab, slot) => {
    if (!tab) return;
    const m = Math.min(tab.length, tmp.length);
    tmp.set(tab.subarray ? tab.subarray(0, m) : tab);
    ctx.device.queue.writeBuffer(buf, (248 + slot * nV * 8) * 4, tmp, 0, m);
  };
  const speed = table[2] || 3;
  const wgsl = `
@group(1) @binding(4) var<storage, read> cvW: array<vec4f>;
// Relative wind fluctuation from the shared gust table (the modes that carry the energy at grass scale).
fn cvFluct(xz: vec2f, t: f32) -> vec2f {
  var f = vec2f(0.0);
  for (var i = 0u; i < 16u; i++) { let k = cvW[14u + 2u * i]; f += cvW[15u + 2u * i].xy * cos(dot(k.xy, xz) - k.z * t + k.w); }
  return f;
}
fn cvVerge(cell: vec4f, prev: u32) -> vec4f {
  if (cell.w <= 0.0) { return vec4f(0.0); }
  let a = 62u + (prev * ${nV}u + u32(cell.x)) * 2u; let b = a + u32(cell.w) * 2u; let v = min(cell.z, 1.0);
  let A = mix(cvW[a], cvW[a + 2u], v); let B = mix(cvW[b], cvW[b + 2u], v);
  let fa = cvW[a + 1u].w; let fb = cvW[a + 3u].w; let fc = cvW[b + 1u].w; let fd = cvW[b + 3u].w;
  let d = mix(A, B, cell.y); let l = length(d.xz) + 1e-5;
  let share = saturate(mix(mix(fa, fb, v), mix(fc, fd, v), cell.y) / l);
  return vec4f(d.xz / ${(V?.height || 0.7).toFixed(3)}, share * (1.0 - max(cell.z - 1.0, 0.0)), d.w);
}
fn cvSway(base: vec3f, h: f32, seed: f32, stiff: f32, cell: vec4f, t: f32, prev: u32) -> vec3f {
  let w = cvW[0]; let dir = w.xy; let f = cvFluct(base.xz, t);
  let gust = saturate(0.5 + dot(f, dir) / ${Math.max(0.05, 2.2 * turb).toFixed(3)});
  let U = max(0.0, ${(speed * 0.55).toFixed(3)} * (1.0 + 2.6 * (gust - 0.5) * ${turb.toFixed(3)} / 0.5 + 0.9 * dot(f, dir)));
  // static lean ~ U^1.5 (grass Vogel exponent about -0.5), saturating
  let lean = 0.45 * tanh(0.035 * pow(U, 1.5) * 1.6 / 0.45);
  // travelling waves: f0 ~ 1.4/sqrt(h), wavelength c/f0 with c ~ 1.4 U
  let f0 = clamp(1.3 / sqrt(max(h, 0.15)), 0.9, 3.0);
  let along = dot(base.xz, dir); let across = dot(base.xz, vec2f(-dir.y, dir.x));
  let wv = sin(6.2832 * f0 * t - along * 6.2832 * f0 / ${Math.max(1.2, speed * 0.8).toFixed(3)} + seed * 2.5 + sin(across * 0.9) * 1.5);
  let amp = (0.015 + 0.012 * U * U) * (0.4 + gust * 1.6);
  var d = (dir + f * 1.5) * lean + vec2f(dir.x - dir.y * 0.4 * (seed - 0.5), dir.y + dir.x * 0.4 * (seed - 0.5)) * wv * amp;
  d *= 0.75 + 0.5 * seed;
  let v = cvVerge(cell, prev);
  d += v.xy * v.z * 1.4;
  d *= stiff * ${gain.toFixed(3)};
  let l = length(d); if (l > 0.85) { d *= 0.85 / l; }
  return vec3f(d.x, 1.0 + 0.4 * min(l, 0.9) + 0.3 * (gust - 0.5), d.y);
}`;
  return {
    source: 'fallback',
    wgsl,
    bindings: [
      { binding: 4, layout: { visibility: 7, buffer: { type: 'read-only-storage' } }, resource: { buffer: buf } },
    ],
    cell: (s, lat) => {
      if (!V || s < V.s0 || s > V.s1 || Math.abs(lat) > (V.offsets?.at(-1) ?? 7) + (V.fade ?? 4)) return [0, 0, 0, 0];
      try {
        return V.cell(s, lat);
      } catch {
        return [0, 0, 0, 0];
      }
    },
    update(t, fr) {
      if (!nV) return;
      const pt = fr.prevT ?? t;
      if (P.evaluatePrev) up(P.evaluatePrev(pt)?.plants, 1);
      else up(P.evaluate(pt)?.plants, 1);
      up(P.evaluate(t)?.plants, 0);
    },
    dispose: () => buf.destroy(),
  };
}
