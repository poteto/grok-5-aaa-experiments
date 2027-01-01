import { clamp, sat, mix, noise } from '../range/rutil.js';
import { ss } from '../range/grid.js';
import { param, dressed } from './cover.js';
import * as D from './plan.js';
export const RIVER = { gain: 1.0, sky: 1.0, white: 1.0, width: 1.0, gravel: 0.27, braid: 1.0, flow: 2.4 };
export const FLOW = { streak: [40, 6], foam: [9, 3], riffle: 70, cycle: 6 };
export const flowAt = (grade, k = RIVER.flow) => k * (1 + 0.5 * ss(0.02, 0.15, grade));
const N = noise(5150);
export const riverOn = (ctx) => dressed(ctx) && param(ctx, 'dressriver', 1) > 0;
export function dressRiver(ctx, C) {
  if (!riverOn(ctx) || ctx.baking || !ctx.device) return false;
  const K = { ...RIVER };
  for (const k in K) K[k] = param(ctx, 'dr_' + k, K[k]);
  const T = ctx.terrain,
    H = T.heightAt,
    grids = T.grids;
  const cellAt = (x, z) => {
    const m = Math.max(Math.abs(x), Math.abs(z));
    const g = grids.find((g) => m < g.half) || grids.at(-1);
    return (2 * g.half) / g.n;
  };
  let za = 0,
    zb = 0,
    ya = NaN,
    yb = NaN;
  if (C?.fr) {
    za = C.fr[1];
    zb = C.fr[4 * (C.NZ - 1) + 1];
    ya = C.level[0];
    yb = C.level[C.NZ - 1];
    if (za > zb) [za, zb, ya, yb] = [zb, za, yb, ya];
  }
  const M = 13,
    V = [],
    I = [],
    chunks = [];
  const run = (z0, y0, dir, zEnd) => {
    const rows = [];
    for (let d = -30; ;) {
      const z = z0 + dir * d;
      if ((z - zEnd) * dir > 0) break;
      const x = D.riverX(z),
        hw = D.riverHalf(z) * K.width,
        cell = cellAt(x, z);
      const st = clamp(Math.max(4, d / 90, hw * 0.3), 4, 24);
      d += st;
      const k = D.riverK(z);
      if (k < 0.05 && d > 100) break;
      const tx = (D.riverX(z + 12) - D.riverX(z - 12)) / 24,
        l = Math.hypot(tx, 1),
        ax = 1 / l,
        az = -tx / l;
      let y = D.riverY(z);
      if (Number.isFinite(y0)) y = mix(y0, y, ss(0, 80, d));
      const far = ss(0, 250, d),
        grade = D.grade(z);
      const reach = (s) => {
        const want = D.barW(z, s) * 0.85 * far;
        let e = 0;
        while (e < want) {
          const a = hw + e + 4;
          if (H(x + ax * a * s, z + az * a * s) - y > 2.5 + 0.08 * e + cell * 0.15) break;
          e += 4;
        }
        return e;
      };
      const bl = reach(-1),
        br = reach(1);
      let lift = mix(-0.4, 0.2 + 0.05 * cell + d * 0.0005, ss(-10, 40, d));
      const g0 = H(x, z);
      if (g0 > y - 0.5) lift = Math.max(lift, Math.min(g0 - y + 0.6 + cell * 0.1, 8) * ss(0, 60, d));
      const braid = K.braid * far * ss(0.2, 0.06, grade) * sat(0.75 + 1.2 * N.n2(z / 400, 1.3)) * ss(10, 18, hw);
      rows.push({ z, x, y, hw: hw * mix(0.3, 1, k), ax, az, bl, br, lift, d, grade, braid, bend: D.bend(z), cell });
    }
    if (rows.length < 4) return;
    const sm = (key, r) => {
      const a = rows.map((o) => o[key]);
      rows.forEach((o, i) => {
        let s = 0,
          n = 0;
        for (let q = -r; q <= r; q++) {
          const v = a[i + q];
          if (v !== undefined) {
            s += v;
            n++;
          }
        }
        o[key] = s / n;
      });
    };
    sm('bl', 3);
    sm('br', 3);
    sm('lift', 2);
    sm('braid', 2);
    let along = 0;
    rows.forEach((o, i) => {
      if (i) along += Math.hypot(o.x - rows[i - 1].x, o.z - rows[i - 1].z);
      o.s = along * dir;
    });
    for (let r0 = 0; r0 < rows.length - 1; r0 += 32) {
      const r1 = Math.min(rows.length - 1, r0 + 32),
        b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9],
        s = I.length,
        base = V.length / 12;
      for (let r = r0; r <= r1; r++) {
        const o = rows[r],
          lo = -(o.hw + o.bl + 2),
          hi = o.hw + o.br + 2;
        for (let m = 0; m < M; m++) {
          const a = mix(lo, hi, m / (M - 1)),
            px = o.x + o.ax * a,
            pz = o.z + o.az * a;
          const out = Math.abs(a) - o.hw,
            g = H(px, pz);
          const py = o.y + o.lift + (out > 0 ? clamp(g - o.y, 0, 6) * ss(0, 12, out) : 0);
          V.push(px, py, pz, a, o.s, o.hw, a < 0 ? o.bl : o.br, o.grade, o.braid, o.bend, ss(-25, 320, o.d), o.d);
          b[0] = Math.min(b[0], px);
          b[1] = Math.min(b[1], py);
          b[2] = Math.min(b[2], pz);
          b[3] = Math.max(b[3], px);
          b[4] = Math.max(b[4], py);
          b[5] = Math.max(b[5], pz);
          const n = base + (r - r0) * M + m;
          if (r > r0 && m) I.push(n - M - 1, n - 1, n - M, n - M, n - 1, n);
        }
      }
      chunks.push({ b, s, n: I.length - s });
    }
  };
  run(za, ya, -1, D.SPAN[0]);
  run(zb, yb, 1, D.SPAN[1]);
  if (!I.length) return false;
  if (ctx.terrain) ctx.terrain.dressRiver = { from: za, to: zb, flow: (z) => flowAt(D.grade(z), K.flow), ...FLOW };
  const vb = ctx.buffer(new Float32Array(V), 32),
    ib = ctx.buffer(new Uint32Array(I), 16);
  const vis = (pl, b) =>
    !pl ||
    pl.every(
      (p) =>
        p[0] * (p[0] > 0 ? b[3] : b[0]) + p[1] * (p[1] > 0 ? b[4] : b[1]) + p[2] * (p[2] > 0 ? b[5] : b[2]) + p[3] >=
        -5,
    );
  ctx.addDrawable({
    label: 'dress-river',
    code: code(K),
    order: 1.8,
    vertexBuffers: [
      {
        arrayStride: 48,
        attributes: [0, 1, 2].map((i) => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' })),
      },
    ],
    draw(p, view) {
      p.setVertexBuffer(0, vb);
      p.setIndexBuffer(ib, 'uint32');
      for (const c of chunks) if (vis(view.planes, c.b)) p.drawIndexed(c.n, 1, c.s);
    },
  });
  return true;
}
const f = (v) => (+v).toFixed(4);
const code = (K) => `
struct RI { @location(0) a: vec4f, @location(1) b: vec4f, @location(2) c: vec4f };
struct RO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) b: vec4f, @location(2) c: vec4f, @location(3) lit: vec4f, @location(4) sky: vec4f, @location(5) amb: vec3f };
fn drN(q: vec2f, s: f32) -> vec4f { return (noise3(vec3f(q / s, 0.37)) - vec4f(0.514, 0.507, 0.496, 0.481)) * vec4f(3.47, 3.8, 3.6, 2.85); }
fn drN3(q: vec3f) -> vec4f { return (noise3(q) - vec4f(0.514, 0.507, 0.496, 0.481)) * vec4f(3.47, 3.8, 3.6, 2.85); }
// A boulder in the bed of each occupied cell: white cushion upstream, a two-armed wake trailing downstream.
// Returns wake foam, crest, exposed stone.
fn drWake(q: vec2f, cell: vec2f, dens: f32, fw: f32) -> vec3f {
  let c0 = floor(q / cell); var o = vec3f(0.0);
  for (var j = -1; j <= 0; j++) {
    let c = c0 + vec2f(0.0, f32(j)); let h = hash33(vec3f(c, 7.0));
    if (h.z > dens) { continue; }
    let r = cell.x * (0.07 + 0.08 * fract(h.z * 17.0));
    let d = q - (c + vec2f(0.3 + 0.4 * h.x, 0.2 + 0.6 * h.y)) * cell;
    let u = d.y / (cell.y * (0.6 + 0.4 * fract(h.x * 13.0)));
    if (d.y > -r * 3.0 && u < 1.0) {
      let x = abs(d.x) / (r * (1.0 + 1.2 * max(u, 0.0)) + fw * 0.5);
      let tail = (1.0 - smoothstep(0.4, 1.0, x)) * (1.0 - saturate(u)) * smoothstep(-r * 2.0, 0.0, d.y);
      o.x = max(o.x, tail * mix(1.0, 0.4 + 0.8 * smoothstep(0.1, 0.7, x), saturate(u * 3.0)));
      let rr = length(d * vec2f(0.8, 1.0));
      o.y = max(o.y, (1.0 - smoothstep(r, r * 2.0 + fw, rr)) * (1.0 - smoothstep(0.0, r * 2.0, d.y)));
      o.z = max(o.z, (1.0 - smoothstep(r * 0.7 - fw, r * 0.9 + fw, rr)) * step(0.5, fract(h.y * 7.0)));
    }
  }
  return o;
}
@vertex fn vs(i: RI) -> RO {
  let p = i.a.xyz; let up = vec3f(0.0, 1.0, 0.0); let lp = p + up * 3.0;
  let V = normalize(frame.camPos.xyz - p);
  var o: RO; o.pos = frame.viewProj * vec4f(p, 1.0); o.w = p;
  o.b = vec4f(i.a.w, i.b.xyz); o.c = vec4f(i.c.xyz, i.b.w);
  var sh = terrainSunVis(lp); if (sh > 0.001) { sh *= sunAtt(lp); }
  o.amb = ambient(lp, up);
  o.lit = vec4f(frame.sunE.rgb * sh, i.c.w);
  // rippled water gathers sky from well above the mirror direction
  let R = normalize(vec3f(-V.x, max(abs(V.y), 0.3), -V.z));
  o.sky = vec4f(skyRad(R), 0.0);
  return o;
}
@fragment fn fs(i: RO) -> GOut {
  let a = i.b.x; let s = i.b.y; let hw = i.b.z; let bar = i.b.w;
  let braid = i.c.x; let bend = i.c.y; let join = i.c.z; let grade = i.c.w;
  let fw = max(fwidth(a), fwidth(s) * 0.25);
  let fine = 1.0 - smoothstep(1.0, 6.0, fw);
  let t = frameTime();
  let n1 = drN(vec2f(a * 3.0, s), 900.0);
  let n2 = drN(vec2f(a * 2.5, s) + 300.0, 260.0);
  let n3 = drN(vec2f(a * 2.0, s) + 90.0, 70.0) * fine;
  // at the join the ribbon frays into the solved water
  if (join < 0.12 && n2.w * 0.5 + 0.5 + n3.w * 0.3 > join / 0.12) { discard; }
  // main thread: hugs the outside of bends and narrows where bars grow
  let grow = smoothstep(0.1, 0.6, join);
  let br = braid * grow;
  let shift = (-bend * hw * 0.35 + n1.x * hw * 0.3) * grow * (0.4 + 0.6 * br);
  let half = hw * (1.0 - 0.4 * br) * (1.0 + 0.3 * n1.y * grow);
  var e = abs(a - shift) - half + n2.x * hw * 0.16 * (0.2 + grow) + n3.x * 0.8; // < 0 in water
  // mid-channel bars
  let isl = smoothstep(0.0, 1.1, n1.z + 0.4 * n2.y) * saturate(br * 1.6);
  let ic = shift + (n1.w - 0.3) * hw * 0.4;
  e = max(e, isl * hw * 0.6 - abs(a - ic) + n2.z * 1.5 - (1.0 - isl) * 12.0);
  // side braids over the gravel
  let side = sign(a);
  let out = abs(a) - hw;
  if (bar > 6.0) {
    let q = drN(vec2f(side * 400.0, s), 700.0);
    let on = smoothstep(-0.4, 0.5, q.x) * saturate(br * 1.6);
    let bc = hw * 0.8 + bar * (0.5 + 0.35 * q.y) * on;
    let bw = (2.5 + hw * 0.18) * on;
    e = min(e, abs(abs(a) - bc) - bw + (1.0 - on) * 4.0 + n3.y * 0.6);
  }
  let edge = max(fw, 0.4);
  // outside the channel only water and a damp rim are drawn; the land paints the gravel
  if (e > 1.0 + 0.5 * fw && out > -2.0) { discard; }
  let wet = 1.0 - smoothstep(-edge, edge, e);
  let V = normalize(frame.camPos.xyz - i.w);
  let sun = i.lit.rgb; let amb = i.amb;
  let L = amb + sun * max(frame.sunDir.y, 0.05);
  let depth = saturate(-e / max(hw * 0.7, 3.0) + 0.25 * n1.x);
  // Flow: streaks drift downstream at the speed of the reach, in two crossfaded phases so that speed may vary
  // along the river. Each layer fades out as its features fall under a few pixels, which keeps far water calm.
  let vel = ${f(K.flow)} * (1.0 + 0.5 * smoothstep(0.02, 0.15, grade));
  let ph0 = fract(t / ${f(FLOW.cycle)}); let ph1 = fract(t / ${f(FLOW.cycle)} + 0.5);
  let wph = abs(ph0 * 2.0 - 1.0);
  let o0 = vel * ${f(FLOW.cycle)} * ph0; let o1 = vel * ${f(FLOW.cycle)} * ph1;
  let kA = 1.0 - smoothstep(${f(FLOW.streak[1] / 4)}, ${f(FLOW.streak[1] / 1.5)}, fw);
  let kB = 1.0 - smoothstep(${f(FLOW.foam[1] / 4)}, ${f(FLOW.foam[1] / 1.5)}, fw);
  // the y channel holds 8 cells per tile
  let sA = vec2f(${f(FLOW.streak[1] * 8)}, ${f(FLOW.streak[0] * 8)}); let sB = vec2f(${f(FLOW.foam[1] * 8)}, ${f(FLOW.foam[0] * 8)});
  var fl = vec4f(0.0); var fl2 = vec4f(0.0);
  if (kA > 0.0 && wet > 0.0) {
    fl = mix(drN3(vec3f(vec2f(a, s - o0) / sA, 0.21)), drN3(vec3f(vec2f(a + 13.0, s - o1 + 70.0) / sA, 0.63)), wph) * kA * 1.2;
    if (kB > 0.0) { fl2 = mix(drN3(vec3f(vec2f(a, s - o0) / sB, 0.4 + t * 0.02)), drN3(vec3f(vec2f(a + 7.0, s - o1 + 30.0) / sB, 0.8 + t * 0.02)), wph) * kB * 1.2; }
  }
  let farK = smoothstep(500.0, 1800.0, distance(frame.camPos.xyz, i.w));
  // glacial flour: pale in the shallows, deeper teal in the thread
  let body = mix(vec3f(0.11, 0.15, 0.13), vec3f(0.035, 0.075, 0.075), smoothstep(0.0, 0.7, depth)) * ${f(K.gain)} * mix(0.8, 1.5, farK);
  let deep = body * (amb * 1.2 + sun * 0.5) * (1.0 + 0.15 * fl.y);
  let nv = max(V.y, 0.08);
  let F = clamp((0.03 + 0.97 * pow(1.0 - nv, 5.0)) * (0.6 + 0.3 * fl.y + 0.25 * n1.y) * ${f(K.sky)}, 0.03, 0.6);
  let sky = mix(vec3f(lum(i.sky.rgb)), i.sky.rgb, 0.6);
  var col = mix(deep, sky, F);
  // riffles stand in place across the shallows between pools; foam drifts through them
  let bar2 = drN(vec2f(a * 0.5 + 200.0, s), ${f(FLOW.riffle * 8)}).y;
  let riff = saturate(smoothstep(0.02, 0.16, grade) * 0.5 + 0.6 * smoothstep(0.3, 1.3, bar2 + 0.4 * n2.w) + 0.2 * (1.0 - depth));
  let foam = smoothstep(0.4, 1.1, riff + 0.3 * fl.y + 0.35 * fl2.y + 0.25 * n2.x) * ${f(K.white)};
  var foam2 = foam; var stone = 0.0;
  let kW = 1.0 - smoothstep(0.6, 1.5, fw);
  if (kW > 0.0 && wet > 0.0) {
    // boulders crowd the shallows and the riffles; the deep thread runs clear
    let dens = saturate(0.1 + 0.45 * (1.0 - depth) + 0.6 * riff);
    let W = max(drWake(vec2f(a, s), vec2f(8.0, 10.0), dens, fw) * (1.0 - smoothstep(0.3, 0.7, fw)), drWake(vec2f(a + 50.0, s), vec2f(16.0, 22.0), dens * 0.6, fw) * kW);
    // standing waves across the riffles, broken into short crests
    let sw = drN(vec2f(a * 0.35, s) + 500.0, 40.0);
    let crest = smoothstep(0.6, 1.4, sw.y + 1.2 * riff - 0.3 + 0.3 * fl2.y) * kW;
    // foam lines gather along the shear at the margins and lap at the shore
    let line = (1.0 - smoothstep(0.0, 0.25, abs(fl.y - 0.3))) * (1.0 - depth) * kA * 0.5;
    let lip = (1.0 - smoothstep(0.0, 1.2 + fw, -e)) * smoothstep(-0.5, 0.8, n3.y + fl2.y) * 0.5 * kB;
    foam2 = max(foam * 0.8, max(max(W.x * (0.55 + 0.3 * fl2.y), W.y), max(crest * 0.8, max(line, lip))) * ${f(K.white)});
    stone = W.z * (1.0 - smoothstep(0.3, 0.8, fw));
    // chop tilts the surface, so the sky glints unevenly; cobbles show through the shallows
    col *= 1.0 + 0.18 * sw.z * kW + 0.12 * fl2.z;
    col = mix(col, vec3f(0.16, 0.15, 0.12) * L * (1.0 + 0.4 * sw.w), 0.35 * (1.0 - smoothstep(0.0, 0.3, depth)) * kW);
  }
  col = mix(col, vec3f(0.7, 0.73, 0.74) * (amb + sun * 0.5), saturate(foam2) * 0.75);
  col = mix(col, vec3f(0.09, 0.088, 0.085) * L, stone);
  // near the solved reach the tone eases toward its darker water
  col *= mix(0.55, 1.0, smoothstep(0.0, 1.0, join));
  let g = vec3f(1.0, 0.98, 0.95) * ${f(K.gravel)} * max(1.0 + 0.15 * n2.w + 0.15 * n3.z + 0.2 * drN(vec2f(a, s * 0.6) + 700.0, 24.0).y * (1.0 - smoothstep(0.5, 1.5, fw)), 0.5) * mix(0.45, 1.0, smoothstep(0.0, 6.0, e));
  col = mix(g * L, col, wet);
  return makeOut(col, i.w, i.w);
}`;
