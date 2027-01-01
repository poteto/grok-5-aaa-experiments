import { LOOP } from './coast.js';
import { OVER } from '../../legacy/kit.js';

const GW = 24,
  GH = 16,
  CF = 4,
  NC = LOOP * CF,
  TW = 96,
  ROWS = NC / (TW / GW);

export function buildCollars(D, outfalls, NS) {
  const tiles = [];
  for (const F of outfalls) {
    if (F.landed || !F.table) continue;
    const sx = F.half * 2.2 + 16,
      sy = 16,
      cw = sx / GW,
      ch = sy / GH;
    const src = F.cols.map((c) => (c.s - F.mid + sx / 2) / cw);
    const ox = F.x - F.dz * F.mid,
      oz = F.z + F.dx * F.mid;
    let A = new Float32Array(GW * GH),
      B = new Float32Array(GW * GH);
    const data = new Float32Array(GW * GH * NC),
      N = 2,
      dt = 1 / (CF * N);
    for (let f = -24; f < NC; f++) {
      for (let k = 0; k < N; k++) {
        const t = (f + NC) / CF + k * dt,
          T = F.table[Math.floor((((t - 1 + 2 * LOOP) % LOOP) / LOOP) * NS) % NS];
        src.forEach((ci, q) => {
          const c = Math.round(ci);
          for (let d = -1; d <= 1; d++)
            for (let j = 0; j < 6; j++) {
              const i = c + d;
              if (i >= 0 && i < GW) A[j * GW + i] += T.amt[q] * dt * 1.3 * F.power * (j > 1 && j < 5 ? 1 : 0.3);
            }
        });
        const at = (x, y) => {
          x = Math.min(GW - 1.001, Math.max(0, x));
          y = Math.min(GH - 1.001, Math.max(0, y));
          const i = x | 0,
            j = y | 0,
            u = x - i,
            v = y - j,
            o = j * GW + i;
          return (A[o] * (1 - u) + A[o + 1] * u) * (1 - v) + (A[o + GW] * (1 - u) + A[o + GW + 1] * u) * v;
        };
        for (let j = 0; j < GH; j++)
          for (let i = 0; i < GW; i++) {
            const o = j * GW + i,
              va = ((i - GW / 2) / GW) * 1.2,
              vb = 1.5 * Math.exp(-j / 4) + 0.2;
            const c = at(i - (va * dt) / cw, j - (vb * dt) / ch);
            const l = A[Math.max(0, i - 1) + j * GW],
              r = A[Math.min(GW - 1, i + 1) + j * GW],
              u = A[Math.max(0, j - 1) * GW + i],
              d = A[Math.min(GH - 1, j + 1) * GW + i];
            B[o] = Math.min(3, (c * 0.7 + 0.075 * (l + r + u + d)) * Math.exp(-dt / 3.2));
          }
        [A, B] = [B, A];
      }
      if (f >= 0)
        for (let j = 0; j < GH; j++)
          for (let i = 0; i < GW; i++) {
            const e = Math.min(1, Math.min(i, GW - 1 - i, GH - 1 - j) / 3);
            data[f * GW * GH + j * GW + i] = (1 - Math.exp(-A[j * GW + i] * 0.9)) * e;
          }
    }
    tiles.push({ ox, oz, dx: F.dx, dz: F.dz, sx, sy, data, top: F.y });
  }
  return tiles;
}

const CODE = /* wgsl */ `
@group(2) @binding(0) var<uniform> u: Uni;
@group(2) @binding(1) var<storage, read> T: array<vec4f>;
@group(2) @binding(2) var cT: texture_2d<f32>;
@group(2) @binding(3) var nT: texture_2d<f32>;
struct CV { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) id: u32 };
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> CV {
  //
  var Q = array<u32, 6>(0, 1, 2, 2, 1, 3); let face = vi / 6u; let q = Q[vi % 6u];
  var c = vec3f(0.0); let a = f32(q & 1u); let b = f32(q >> 1u); let s = f32(face & 1u);
  if (face < 2u) { c = vec3f(s, a, b); } else if (face < 4u) { c = vec3f(a, s, b); } else { c = vec3f(a, b, s); }
  let t0 = T[ii * 2u]; let t1 = T[ii * 2u + 1u];
  let al = (c.x - 0.5) * t1.x; let ou = c.z * t1.y - 1.0; let tn = vec2f(-t0.w, t0.z);
  let xz = t0.xy + tn * al + t0.zw * ou;
  let r = frame.camPos.xyz - vec3f(t0.x, 0.0, t0.y); let e = vec3f(dot(r.xz, tn) / t1.x, frame.camPos.y, dot(r.xz, t0.zw) + 1.0 - t1.y * 0.5);
  let ax = face / 2u; var ev = e.x; if (ax == 1u) { ev = e.y - (t1.z - 7.0) * 0.5; } if (ax == 2u) { ev = e.z; }
  if ((ev > 0.0) == (s > 0.5)) { return CV(vec4f(2, 2, 2, 1), ii); }
  return CV(frame.viewProj * vec4f(xz.x, mix(-9.0, t1.z + 2.0, c.y), xz.y, 1.0), ii);
}
fn cAt(id: u32, f: u32, g: vec2f) -> f32 {
  let col = f32(f % ${TW / GW}u); let row = f32(id * ${ROWS}u + f / ${TW / GW}u);
  let px = vec2f(col * ${GW}.0, row * ${GH}.0) + clamp(g * vec2f(${GW}.0, ${GH}.0), vec2f(0.5), vec2f(${GW}.0 - 0.5, ${GH}.0 - 0.5));
  return textureSampleLevel(cT, sampClamp, px / vec2f(textureDimensions(cT)), 0.0).x;
}`;
const FS = /* wgsl */ `
@fragment fn fs(i: CV) -> @location(0) vec4f {
  let px = vec2i(i.pos.xy); let d = textureLoad(sceneDepthCopy, px, 0); if (d <= 0.0) { discard; }
  let P = worldFromDepth(i.pos.xy * frame.resolution.zw, d);
  let t0 = T[i.id * 2u]; let t1 = T[i.id * 2u + 1u];
  let tn = vec2f(-t0.w, t0.z); let r = P.xz - t0.xy; let L = vec2f(dot(r, tn), dot(r, t0.zw) + 1.0);
  let g = vec2f(L.x / t1.x + 0.5, L.y / t1.y);
  if (any(g < vec2f(0.0)) || any(g > vec2f(1.0))) { discard; }
  let ff = u.a.x * ${CF}.0; let f0 = u32(ff) % ${NC}u; let f1 = (f0 + 1u) % ${NC}u;
  let c = mix(cAt(i.id, f0, g), cAt(i.id, f1, g), fract(ff));
  if (c < 0.01) { discard; }
  let sea = oceanHeightAt(P.xz); let on = 1.0 - smoothstep(0.5, 1.2, abs(P.y - sea));
  if (on <= 0.0) { discard; }
  let z = linearDepth(d); let pm = 2.0 * z * frame.camRight.w * frame.resolution.w; let lod = max(log2(pm * 1024.0 / 10.0), 0.0);
  let ph = u.a.x / 24.0;
  let w = textureSampleLevel(nT, sampRepeat, L / 16.0 - vec2f(0.0, ph * 1.0), lod).w - 0.5;
  let A = textureSampleLevel(nT, sampRepeat, L / 10.0 + vec2f(w * 0.15, -ph * 3.0), lod);
  let B = textureSampleLevel(nT, sampRepeat, L / 5.0 + vec2f(0.37, -ph * 7.0 + w * 0.2), lod + 1.0);
  let n = (A.x - 0.5) * 1.1 + (A.z - 0.5) * 0.6 + (B.x - 0.5) * 1.0 + (B.z - 0.5) * 0.5 + w * 1.0;
  let bg = textureLoad(sceneColorCopy, px, 0).rgb;
  let o1 = worldFromDepth((i.pos.xy + vec2f(0, 3)) * frame.resolution.zw, textureLoad(sceneDepthCopy, min(px + vec2i(0, 3), vec2i(frame.resolution.xy) - 1), 0)) - P;
  let o2 = worldFromDepth((i.pos.xy + vec2f(3, 0)) * frame.resolution.zw, textureLoad(sceneDepthCopy, min(px + vec2i(3, 0), vec2i(frame.resolution.xy) - 1), 0)) - P;
  let up = smoothstep(0.55, 0.8, abs(normalize(cross(o1, o2) + vec3f(0, 1e-7, 0)).y)) * smoothstep(0.8, 2.2, L.y);
  let fld = c * 0.8 * u.look2.w + n;
  let a = (smoothstep(0.45, 0.95, fld) * 0.75 + 0.1 * smoothstep(0.2, 0.8, c)) * smoothstep(0.01, 0.15, c) * on * up;
  if (a < 0.01) { discard; }
  let V = normalize(frame.camPos.xyz - P);
  let sh = max(keyVis(P + vec3f(0, 0.8, 0)), 0.25);
  let sn = normalize(vec3f(w, 1.2, n * 0.5));
  var col = fLight(P, sn, V, 0.8, 1.0, sh) * u.look.x * (0.75 + 0.6 * saturate(0.5 + n)) * mix(0.8, 1.05, saturate(c));
  col = foamKnee(mix(col, vec3f(luminance(col)), 0.3), z);
  col = max(col, bg);
  let fg = sceneFog(P);
  return vec4f((col * fg.a + fg.rgb) * a, a);
}`;

export async function createCollar(ctx, kit, head, U, lace, tiles, toHalf, fog) {
  if (!tiles.length) return null;
  const H = GH * ROWS * tiles.length,
    tex = new Float32Array(TW * H),
    hdr = new Float32Array(tiles.length * 8);
  tiles.forEach((t, k) => {
    hdr.set([t.ox, t.oz, t.dx, t.dz, t.sx, t.sy, t.top, 1], k * 8);
    for (let f = 0; f < NC; f++) {
      const cx = (f % (TW / GW)) * GW,
        cy = (k * ROWS + Math.floor(f / (TW / GW))) * GH;
      for (let j = 0; j < GH; j++)
        tex.set(t.data.subarray((f * GH + j) * GW, (f * GH + j + 1) * GW), (cy + j) * TW + cx);
    }
  });
  const code = CODE;
  const lay = kit.layout(['u', 'r', 't2', 't2', 't3'], GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT);
  const pipe = await kit.render(
    'surgeCollar',
    head + fog(2, 4) + code + FS,
    lay,
    [{ format: ctx.HDR_FORMAT, blend: OVER }],
    { world: true },
  );
  const tx = kit.texture([TW, H], 'r16float', GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST);
  kit.dev.queue.writeTexture({ texture: tx }, toHalf(tex), { bytesPerRow: TW * 2 }, [TW, H]);
  const g = kit.group(lay, [U, kit.buffer(hdr), tx.createView(), lace, kit.fogView]);
  return {
    draw(p) {
      p.setPipeline(pipe);
      p.setBindGroup(2, g);
      p.draw(36, tiles.length);
    },
  };
}
