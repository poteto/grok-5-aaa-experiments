import { load, mkBuf } from '../core.js';
import { solution } from './shared.js';

const EMIT = 33;
function fixtures(D, F) {
  const sd = D.H.side;
  if (!sd || !sd.fix || !D.tail) return D;
  const U = D.U.slice(),
    P = new Float32Array(U.buffer);
  for (const id in F) {
    const f = sd.fix[id],
      m = F[id];
    if (!f || !f[1]) continue;
    const idx = new Uint32Array(
      D.tail.buffer.slice(D.tail.byteOffset + sd.at + f[0], D.tail.byteOffset + sd.at + f[0] + f[1] * 4),
    );
    for (const i of idx) {
      const q = i * 14;
      if (U[q + 6] >>> 24 === EMIT) {
        if (m.k !== undefined) P[q + 9] *= Math.max(m.k, 1e-3);
        if (m.c) {
          let w = EMIT << 24;
          for (let c = 0; c < 3; c++) w |= Math.round(Math.sqrt(Math.min(1, m.c[c])) * 255) << (c * 8);
          U[q + 6] = w >>> 0;
        }
      }
    }
  }
  return { ...D, U, F: P };
}
const f = (x) => (+x).toFixed(5);

export async function world(G, cfg) {
  const S = G.S,
    st = S.stall2;
  const sol = await solution();
  if (!sol) return;
  G.sol = sol;
  const H = sol.H;
  if (H.fixtures) G.scene = (D) => fixtures(D, H.fixtures);
  let A = null,
    tex = null,
    view = null,
    cb = null,
    pending = null,
    lt = null,
    lv = null;
  const fetchA = () => (pending ||= load(new URL('./atlas.bin', import.meta.url)));
  const on = cfg.atlas !== 0 && !!H.atlas;
  if (on && !st.fastBoot) A = await fetchA();
  else if (on) {
    (S.__deferLod ||= []).push(async () => {
      try {
        A = await fetchA();
        if (G.d) upload(G.d);
      } catch (e) {
        G.fail('bake', e);
      }
    });
  }
  const NC = 16,
    AW = 1024,
    AH = (H.atlas && H.atlas.h) || 1024,
    Y = on && cfg.layers !== 0 ? H.atlas.layers : null;
  const b0 = on && G.claim('stall', 'bake', 0, { texture: { viewDimension: '2d-array' } }, () => view);
  const b1 = on && G.claim('stall', 'bake', 1, { buffer: { type: 'read-only-storage' } }, () => cb);
  const b2 =
    Y &&
    G.claim('stall', 'bake', 2, { texture: { viewDimension: '2d-array', sampleType: 'unfilterable-float' } }, () => lv);
  function upload(d) {
    if (!A || !tex) return;
    const M = A.H;
    [A.a, A.b].forEach((L, k) =>
      d.queue.writeTexture({ texture: tex, origin: [0, 0, k] }, L, { bytesPerRow: M.w * 4 }, [M.w, M.h, 1]),
    );
    if (lt && A.l)
      d.queue.writeTexture({ texture: lt }, A.l, { bytesPerRow: Y.nx * 4, rowsPerImage: Y.nz }, [Y.nx, Y.nz, Y.nl * 2]);
    const C = new Float32Array(4 + NC * 16);
    C.set([M.charts.length, 1 / M.w, 1 / M.h, M.emax]);
    M.charts.forEach((c, i) => C.set([...c.o, c.tx, ...c.u, c.nu, ...c.v, c.nv, ...c.n, c.tol], 4 + i * 16));
    const P = new Float32Array(NC * 4);
    M.charts.forEach((c, i) => P.set([c.at[0], c.at[1], 1, 0], i * 4));
    d.queue.writeBuffer(cb, 0, C);
    d.queue.writeBuffer(cb, C.byteLength, P);
  }
  const layers = Y
    ? `
${b2} var gbY: texture_2d_array<f32>;
fn gbTap(c: vec2i, y: f32, own: f32) -> GbL {
  var o: GbL; o.w = 0.0; o.e = vec3f(0); o.vis = vec2f(0);
  let q = clamp(c, vec2i(0), vec2i(${Y.nx - 1}, ${Y.nz - 1})); var best = 0.016;
  for (var l = 0; l < ${Y.nl}; l++) {
    let a = textureLoad(gbY, q, l * 2, 0); let b = textureLoad(gbY, q, l * 2 + 1, 0);
    let hh = round(a.a * 255.0) + round(b.z * 255.0) * 256.0; if (hh < 0.5) { break; }
    let e = abs(0.5 + (hh - 1.0) * 0.0001 - y);
    if (e < best && (own < 0.0 || abs(b.w - own) < 0.5)) {
      best = e; o.e = a.rgb * a.rgb * ${f(Y.emax)}; o.vis = b.xy; o.w = 1.0 - smoothstep(0.008, 0.016, e);
    }
  }
  return o;
}
fn gbTop(p: vec3f, n: vec3f, own: f32, far: bool) -> GbL {
  var o: GbL; o.w = 0.0; o.e = vec3f(0); o.vis = vec2f(0);
  let g = (p.xz - vec2f(${f(Y.x0)}, ${f(Y.z0)})) / ${f(Y.cell)} - 0.5;
  if (n.y < 0.7 || g.x < 0.0 || g.y < 0.0 || g.x > ${f(Y.nx - 1)} || g.y > ${f(Y.nz - 1)} || p.y < ${f(Y.y0 - 0.02)} || p.y > ${f(Y.y1 + 0.02)} || gbC[0].x < 0.5) { return o; }
  let kn = smoothstep(0.7, 0.88, n.y);
  if (far) { o = gbTap(vec2i(round(g)), p.y, own); o.w *= kn; return o; }
  let c = vec2i(floor(g)); let fr = g - floor(g);
  let a = gbTap(c, p.y, own); let b = gbTap(c + vec2i(1, 0), p.y, own); let e = gbTap(c + vec2i(0, 1), p.y, own);
  let h = gbTap(c + vec2i(1, 1), p.y, own);
  let w = vec4f((1.0 - fr.x) * (1.0 - fr.y), fr.x * (1.0 - fr.y), (1.0 - fr.x) * fr.y, fr.x * fr.y) * vec4f(a.w, b.w, e.w, h.w);
  let s = w.x + w.y + w.z + w.w; if (s < 1e-3) { return o; }
  o.e = (a.e * w.x + b.e * w.y + e.e * w.z + h.e * w.w) / s;
  o.vis = (a.vis * w.x + b.vis * w.y + e.vis * w.z + h.vis * w.w) / s;
  o.w = sat(s * 1.5) * kn; return o;
}
`
    : '';
  const code = `
${b0} var gbT: texture_2d_array<f32>;
${b1} var<storage, read> gbC: array<vec4f>;
struct GbL { e: vec3f, w: f32, vis: vec2f };
${layers}
fn gbAt(p: vec3f, n: vec3f) -> GbL {
  var o: GbL; o.w = 0.0; o.e = vec3f(0); o.vis = vec2f(0);
  let hd = gbC[0]; let nc = i32(hd.x);
  for (var k = 0; k < nc; k++) {
    let N = gbC[4 + k * 4]; if (dot(n, N.xyz) < 0.75) { continue; }
    let O = gbC[1 + k * 4]; let d = p - O.xyz; let h = dot(d, N.xyz); if (abs(h) > N.w + 0.012) { continue; }
    let U = gbC[2 + k * 4]; let V = gbC[3 + k * 4]; let q = vec2f(dot(d, U.xyz), dot(d, V.xyz)) / O.w;
    if (q.x < 0.0 || q.y < 0.0 || q.x > U.w || q.y > V.w) { continue; }
    let uv = (gbC[${1 + NC * 4} + k].xy + q) * hd.yz;
    let a = textureSampleLevel(gbT, sClamp, uv, 0, 0.0); if (a.a < 0.02) { continue; }
    let b = textureSampleLevel(gbT, sClamp, uv, 1, 0.0);
    let w = a.a * (1.0 - smoothstep(0.012, 0.03, abs((b.z * 2.0 - 1.0) * N.w - h)));
    if (w > o.w) { o.w = w; o.e = a.rgb * a.rgb * hd.w; o.vis = b.xy; if (w > 0.98) { break; } }
  }
  return o;
}
`;
  const scuff = cfg.scuff ?? H.scuff ?? 0;
  const crust = cfg.crust ?? H.crust ?? 0,
    key = H.lights.find((l) => l.key);
  const armLod = () => {
    const L = globalThis.__lodstall;
    if (!crust || !key || !L || !L.opts || L.opts.gb) return;
    Object.assign(L.opts, {
      gb: 1,
      dirK: 0,
      range: {
        lx: key.pos[0],
        ly: key.pos[1],
        lz: key.pos[2],
        dir: 1.6,
        cdir: 1.4,
        rise: 1.6,
        fmax: 0.9,
        ...(cfg.range || {}),
        ...(L.opts.range || {}),
      },
    });
  };
  armLod();
  if (crust && key && st.fastBoot) (S.__deferLod ||= []).push(async () => armLod());
  G.add('bake', {
    info: { rev: H.rev, atlas: on, layers: Y ? Y.texels : 0 },
    bind(d) {
      armLod();
      if (!on) return;
      tex = d.createTexture({ size: [AW, AH, 2], format: 'rgba8unorm', usage: 6 });
      view = tex.createView({ dimension: '2d-array' });
      cb = mkBuf(d, (4 + NC * 20) * 4);
      if (Y) {
        lt = d.createTexture({ size: [Y.nx, Y.nz, Y.nl * 2], format: 'rgba8unorm', usage: 6 });
        lv = lt.createView({ dimension: '2d-array' });
      }
      upload(d);
    },
    stall(E, info) {
      if (on) {
        E.head(code);
        E.opt('let nmap = i32(u.k11.x);', 'let nmap = 0;');
        const top = Y
          ? `gbTop(i.w, gbN, ${info.props ? '1.0' : E.has('g_wx = dpx') ? '-1.0' : '0.0'}, distance(i.w, u.eye.xyz) > 5.0)`
          : 'gbAt(i.w, gbN)';
        const more =
          Y && !info.props ? 'if (gl.w < 0.5) { let g2 = gbAt(i.w, gbN); if (g2.w > gl.w) { gl = g2; } }' : '';
        if (Y || !info.props)
          E.before(
            'let v = normalize(u.eye.xyz - i.w);',
            `if (u.k3.z < 1.5) { let gbN = normalize(i.n); var gl = ${top}; ${more} if (gl.w > 0.0) { i.irr = mix(i.irr, gl.e, gl.w); i.vis = vec4f(mix(i.vis.xy, gl.vis, gl.w), i.vis.zw); } }`,
          );
      }
      if (crust > 0 && E.has('let cd = En * ldHf(28u)')) {
        E.before(
          'var acc: Acc; acc.d = vec3f(0); acc.s = vec3f(0);',
          `if (ld.w > 0.0 && ldH(27u) != 0u && (ldF & 16u) != 0u) {
    let kc = ld.mat4.x; let kb = ld.mat4.y; let kg = ld.mat4.z; let tone = exp2((ld.mat4.w - 0.5) * ldHf(40u));
    let soot = vec3f(1.0, 0.82, 0.68) * ${f(crust * 1.5)}; let carb = vec3f(1.0, 0.96, 0.92) * (${f(crust)} * tone * (1.0 - 0.3 * kg));
    s.alb = mix(mix(mix(s.alb, vec3f(lum(s.alb)), kb * ldHf(42u)), soot, ld.soot * 0.85), carb, kc) * ld.lit;
    s.f0 = mix(s.f0, vec3f(lum(s.f0)), kb * ldHf(42u)) * mix(1.0, mix(0.5, 0.8, kg), kc) * (1.0 - 0.4 * ld.soot);
}
`,
        );
        E.cut(
          'if (ldH(27u) != 0u && (ldF & 16u) != 0u) {\n      let kc = ld.mat4.x;',
          '} else { acc.d *= ld.lit',
          'if (ldH(27u) != 0u && (ldF & 16u) != 0u) { ',
        );
      }
      const film = cfg.film ?? 1;
      if (film !== 1)
        E.opt(
          /(let isAl = i\.mat == sf_ALU;[\s\S]*?)let grime = sf_sat\(i\.grime\); let soot = sf_sat\(i\.soot\);/,
          (_, h) =>
            `${h}let gbF = mix(${f(film)}, 1.0, max(sf_ss(0.5, 0.85, abs(i.wn.y)), 1.0 - sf_ss(0.9, 0.96, i.wp.y))); let grime = sf_sat(i.grime) * gbF; let soot = sf_sat(i.soot) * gbF;`,
        );
      if (scuff > 0) {
        const R = G.parts.refl;
        const k = (r, f0) => `${f(scuff)} * s.metal * smoothstep(0.2, 0.4, ${r}) * smoothstep(0.15, 0.4, lum(${f0}))`;
        if (R && R.stall) {
          if (!R.gb) {
            const prev = R.stall;
            R.gb = true;
            R.stall = (X, i) => {
              prev(X, i);
              if (!X.has('let grB =')) {
                X.before(
                  'var acc: Acc; acc.d = vec3f(0); acc.s = vec3f(0);',
                  `{ let gbS = ${k('s.rough', 's.f0')}; s.alb += s.f0 * (gbS * 0.8); s.f0 = mix(s.f0, vec3f(0.04), gbS); }`,
                );
                return;
              }
              X.before(
                'let grS = grStall(',
                `let gbS = ${k('sqrt(grA)', 'grB')}; acc.d += grB * (gbS * 0.8) / PI * gbE;`,
              );
              X.rep('grStall(i.w, n0, n, v, grB,', 'grStall(i.w, n0, n, v, mix(grB, vec3f(0.04), gbS),');
            };
          }
        } else
          E.before(
            'var acc: Acc; acc.d = vec3f(0); acc.s = vec3f(0);',
            `{ let gbS = ${k('s.rough', 's.f0')}; s.alb += s.f0 * (gbS * 0.8); s.f0 = mix(s.f0, vec3f(0.04), gbS); }`,
          );
        if (R && R.stall) {
          E.after('var acc: Acc; acc.d = vec3f(0); acc.s = vec3f(0);', 'var gbE = vec3f(0);');
          E.after('acc.d += t1.d;', 'gbE += E * vis * micro * max(dot(n, l), 0.0);');
          E.after('acc.d += s.alb / PI * dif * (1.0 - fc);', 'gbE += dif * (1.0 - fc);');
        }
      }
      if (cfg.area !== 0) {
        E.opt(
          /let wid = [^;]*L\.p\.w[^;]*;/,
          'let wid = select(min(0.25, L.p.w / d * 0.5), min(0.6, 0.6 * L.p.w / d), k < 3); gbWide = select(0.0, wid, k < 3);',
        );
        E.head('var<private> gbWide: f32;');
        E.opt(
          'let aa = min(1.0, a + wid);',
          'let aa = select(min(1.0, a + wid), min(1.0, sqrt(a * a + wid * wid)), gbWide > 0.0);',
        );
        E.opt(
          'if (s.aniso > 0.01) { let B = cross(n, T); let ab = min(1.0, aa * (1.0 + s.aniso * 1.5)); let at = max(0.02, aa * (1.0 - s.aniso * 0.6));',
          'if (s.aniso > 0.01) { let B = cross(n, T); let a0 = select(aa, a, gbWide > 0.0); let w2 = gbWide * gbWide; let ab = min(1.0, sqrt(pow(a0 * (1.0 + s.aniso * 1.5), 2.0) + w2)); let at = min(1.0, sqrt(pow(max(0.02, a0 * (1.0 - s.aniso * 0.6)), 2.0) + w2));',
        );
        E.opt(
          'if (tfAct) { acc.s += t1.s * tfU(2).z; } else if (L.ax.w > 0.0 || L.p.w > 0.04) {',
          'gbWide = 0.0;\n    if (k < 3) { acc.s += t1.s; } else if (tfAct) { acc.s += t1.s * tfU(2).z; } else if (L.ax.w > 0.0 || L.p.w > 0.04) {',
        );
      }
      E.opt('* cavA * mix(1.0, ao / max(i.q.x, 0.02), 0.6);', '* cavA;');
      E.opt(
        'if (near && u.k3.z < 0.5) {\n      if (L.x.z > 0.5)',
        'if (near && u.k3.z < 0.5 && k == 3) {\n      if (L.x.z > 0.5)',
      );
    },
    dispose() {
      if (tex) tex.destroy();
      if (lt) lt.destroy();
      if (cb) cb.destroy();
    },
  });
}
