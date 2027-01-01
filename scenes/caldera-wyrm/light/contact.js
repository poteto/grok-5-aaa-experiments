export const CN = 288;
const f = (x) => (+x).toFixed(4);

export const contactCommon = (A) => `
const l_CA = vec4f(${f(A.c[0])}, ${f(A.c[1])}, ${f(1 / A.size)}, ${f(A.y)});`;

export const contactLookup = (A) =>
  contactCommon(A) +
  `
@in tex l_tCon;

fn l_contact(p: vec3f) -> vec4f {
  let uv = (p.xz - l_CA.xy) * l_CA.z + 0.5;
  if (any(abs(uv - 0.5) > vec2f(0.49)) || abs(p.y - l_CA.w) > 14.0) { return vec4f(1, 1, 1, -99); }
  let c = textureSampleLevel(l_tCon, sLin, uv, 0.0);
  return vec4f(c.xyz, p.y - l_CA.w - c.w);
}
fn l_contactW(p: vec3f) -> f32 {
  let e = abs((p.xz - l_CA.xy) * l_CA.z) * 2.0; return 1.0 - smoothstep(0.8, 0.97, max(e.x, e.y));
}
`;
export const noContact = `fn l_contact(p: vec3f) -> vec4f { return vec4f(1, 1, 1, -99); }
fn l_contactW(p: vec3f) -> f32 { return 0.0; }`;

const LO = -6,
  HI = 18;
function view(A, up) {
  const r = A.size / 2,
    [cx, cz] = A.c,
    y0 = A.y + LO,
    D = HI - LO;
  const Z = up ? [-1 / D, (y0 + D) / D] : [1 / D, -y0 / D];
  return {
    center: [cx, A.y, cz],
    radius: r,
    depth: D,
    viewProj: new Float32Array([1 / r, 0, 0, 0, 0, 0, Z[0], 0, 0, -1 / r, 0, 0, -cx / r, cz / r, Z[1], 1]),
  };
}

export async function makeContact(E, A, ground, occ) {
  const { g } = E,
    src = E.wgsl('world', 'physics'),
    C =
      contactCommon(A) +
      `const CELL = ${f(A.size / CN)}; const CN = ${CN};
fn l_cxz(q: vec2f) -> vec2f { return (q / ${f(CN)} - 0.5) / l_CA.z + l_CA.xy; }\n`;
  const D = f(HI - LO),
    lo = f(LO),
    hi = f(HI);
  const [pS, pG, pO, pB] = await Promise.all([
    E.compute(
      'conStatic',
      src +
        C +
        `@in rw o: array<vec2f>;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) { let xz = l_cxz(vec2f(id.xy) + 0.5); let h = ${ground};
  o[id.y * ${CN}u + id.x] = vec2f(h - l_CA.w, max(${occ} - h, 0.0)); }`,
    ),
    E.compute(
      'conGather',
      src +
        C +
        `@in ro st: array<vec2f>; @in texD tTop; @in texD tBot; @in rw o: array<vec4f>;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let k = id.y * ${CN}u + id.x; let s = st[k];
  let dh = clamp(physicsDeform(l_cxz(vec2f(id.xy) + 0.5), F.eye.w).dh, -0.5, 0.6); let g0 = s.x + dh;
  let solid = g0 + max(s.y - 0.08, 0.0);
  let dt = textureLoad(tTop, id.xy, 0); let db = textureLoad(tBot, id.xy, 0);
  var a = 60.0; var b = 60.0;
  if (dt > 0.0 && db > 0.0) {
    b = ${lo} + dt * ${D}; a = max(${hi} - db * ${D}, g0); if (b < g0 + 0.04) { a = 60.0; b = 60.0; }
  }
  o[k] = vec4f(solid, a, b, dh); }`,
    ),
    E.compute(
      'conOcc',
      C +
        `@in ro cg: array<vec4f>; @out tex o: rgba16float;
fn at(q: vec2f) -> vec4f { let i = clamp(vec2i(floor(q)), vec2i(0), vec2i(CN - 1)); return cg[i.y * CN + i.x]; }
fn s2(y: f32, d: f32) -> f32 { let e = max(y, 0.0); return e * e / (e * e + d * d); }

const DK = array<vec2f, 12>(${Array.from({ length: 12 }, (_, i) => {
          const r = Math.sqrt((i + 0.5) / 12),
            a = i * 2.39996;
          return `vec2f(${(r * Math.cos(a)).toFixed(3)},${(r * Math.sin(a)).toFixed(3)})`;
        }).join(',')});
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let q = vec2f(id.xy) + 0.5; let c = at(q); let y0 = c.x;
  let rot = f32(((id.x & 1u) ^ (id.y & 1u)) * 2u + (id.y & 1u)) * 0.1963;
  var low = 0.0; var feet = 0.0;
  for (var k = 0; k < 8; k++) {
    let an = f32(k) * 0.785398 + rot; let dir = vec2f(cos(an), sin(an)); var m = 0.0; var d = 0.13; var mf = 0.0;
    for (var i = 0; i < 8; i++) {
      let s = at(q + dir * (d / CELL)); let fall = 1.0 - smoothstep(1.5, 4.5, d);

      var top = min(s.x - s.w - y0 + c.w - 0.05 - 0.2 * d, 3.0) + max(s.w - c.w, 0.0) * 2.0;
      if (s.y - y0 < 0.3 + 0.7 * d) {
        top = max(top, min(s.z - y0, 1.6) * 1.5);
        if (s.z - y0 > 0.6) { mf = max(mf, s2(min(s.z - y0, 3.0) * 1.5, d) * fall); }
      }
      m = max(m, s2(top, d) * fall); d = d * 1.6 + 0.04;
    }
    low += m; feet += mf;
  }

  var hang = 0.0; var wide = 0.0; let cs = cos(rot * 8.0); let sn = sin(rot * 8.0);

  let lean = vec2f(${f(A.lean?.[0] ?? 0)}, ${f(A.lean?.[1] ?? 0)}) * 1.5;
  for (var i = 0; i < 12; i++) {
    let od = vec2f(DK[i].x * cs - DK[i].y * sn, DK[i].x * sn + DK[i].y * cs);
    let o2 = od * 5.0; let s = at(q + o2 / CELL);
    if (s.y < 50.0) {
      let a = max(s.y - y0, 0.6); let dd = dot(o2, o2);
      hang += (a * a) / ((a * a + dd) * (a * a + dd)) * (1.0 - smoothstep(5.0, 10.0, a));
    }
    let s3 = at(q + (od * 7.0 + lean) / CELL);
    if (s3.y < 50.0 && s3.z - y0 > 0.8) { wide += (1.0 - smoothstep(3.0, 11.0, s3.y - y0)); }
  }
  hang = min(hang * 32.0 / 12.0, 1.0);

  var touch = select(0.0, 3.0 * (1.0 - smoothstep(0.4, 1.6, c.y - y0)), c.y < 50.0 && c.z - y0 > 0.25);
  for (var i = 0; i < 20; i++) { let rr = sqrt((f32(i) + 0.5) / 20.0); let an = f32(i) * 2.39996 + rot * 4.0;
    let od = vec2f(cos(an), sin(an)) * rr * 1.5 + lean * 0.4; let s = at(q + od / CELL);
    if (s.y < 50.0 && s.z - y0 > 0.25) { touch += (1.0 - smoothstep(0.4, 1.6, s.y - y0)) * (1.0 - 0.6 * rr); } }
  let close = 1.0 - sat(touch / 20.0 * 4.5);
  let open = (1.0 - low / 8.0) * (1.0 - 0.85 * hang) * (1.0 - 0.3 * sat(-c.w * 6.0));
  let body = (1.0 - 0.7 * sat(wide / 12.0 * 1.8)) * (1.0 - 0.8 * sat(feet / 8.0 * 2.0));
  textureStore(o, id.xy, vec4f(open, close, body, y0));
}`,
    ),
    E.compute(
      'conBlur',
      `@in tex a; @out tex o: rgba16float;
@compute @workgroup_size(8,8) fn main(@builtin(global_invocation_id) id: vec3u) {
  let ip = vec2i(id.xy); let c = textureLoad(a, ip, 0); var acc = c.xyz; var ws = vec3f(1);
  for (var j = -2; j <= 2; j++) { for (var i = -2; i <= 2; i++) { if (i == 0 && j == 0) { continue; }
    let s = textureLoad(a, clamp(ip + vec2i(i, j), vec2i(0), vec2i(${CN - 1})), 0); let r = i * i + j * j;
    let w = clamp(1.0 - abs(s.w - c.w) / 1.2, 0.0, 1.0) / (1.0 + f32(r));
    acc += s.xyz * w * select(vec3f(1), vec3f(1, 0.5, 1), r > 2);
    ws += vec3f(w) * select(vec3f(1), vec3f(1, 0.5, 1), r > 2);
    }
    }
  textureStore(o, ip, vec4f(acc / ws, c.w)); }`,
    ),
  ]);
  const st = g.sbo(CN * CN * 8),
    cg = g.sbo(CN * CN * 16),
    top = g.tex(CN, CN, 'depth32float'),
    bot = g.tex(CN, CN, 'depth32float');
  const raw = g.tex(CN, CN, 'rgba16float'),
    out = g.tex(CN, CN, 'rgba16float');
  g.dispatch(pS, { o: st }, CN / 8, CN / 8);
  const b1 = pG.bind({ st, tTop: top, tBot: bot, o: cg }),
    b2 = pO.bind({ cg, o: raw }),
    b3 = pB.bind({ a: raw, o: out });
  const vT = view(A, false),
    vB = view(A, true);
  return {
    out,
    A,
    encode(enc, f, sr) {
      if (sr) {
        sr.render(enc, f, 1, top, vT);
        sr.render(enc, f, 2, bot, vB);
      }
      const p = enc.beginComputePass();
      g.disp(p, pG, b1, CN, CN);
      g.disp(p, pO, b2, CN, CN);
      g.disp(p, pB, b3, CN, CN);
      p.end();
    },
  };
}
