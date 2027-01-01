//
//

const has = (w, f) => new RegExp(`fn\\s+${f}\\s*\\(`).test(w);

export const TYPES = /*wgsl*/ `
// p position; n geometric normal; nb broad normal; v toward the eye; dx, dy screen derivatives of p; fw pixel size (m);
// base mean rock albedo; w share of rock+scree; cav -1 ridge .. 1 hollow; occ occlusion; above height over the river;
// scree share of scree within w; sun visibility of the sun here; a, b per-vertex attributes of a mesh (0 on the land);
// mesh 1 on our meshes, 0 on the land.
struct FcIn { p: vec3f, n: vec3f, nb: vec3f, v: vec3f, dx: vec3f, dy: vec3f, fw: f32, base: vec3f, w: f32, cav: f32, occ: f32, above: f32, scree: f32, sun: f32, a: vec4f, b: vec4f, mesh: f32 };
// vis multiplies direct sun. high: share of the far faceted response. model: -1.2..1 broad light and shade.
struct FcOut { albedo: vec3f, n: vec3f, rough: f32, ao: f32, vis: f32, high: f32, model: f32 };
// Per-vertex inputs of a mesh. sun < 0 or occ < 0 keeps the land's value.
struct FcVert { p: vec3f, n: vec3f, sun: f32, occ: f32, a: vec4f, b: vec4f };
fn fcHigh(p: vec3f) -> f32 { return 0.85 * smoothstep(500.0, 1500.0, length(p.xz)); }
fn fcOut(I: FcIn) -> FcOut { return FcOut(I.base, I.n, 0.9, 1.0, 1.0, fcHigh(I.p), 0.0); }
var<private> fcA: vec4f; var<private> fcB: vec4f; var<private> fcSun: f32; var<private> fcK: f32; var<private> fcW: f32;
var<private> fcO: FcOut; var<private> fcI: FcIn; var<private> fcLandN: vec3f;
`;

//
export const LIGHT = /*wgsl*/ `
fn fcLight(p: vec3f, n0: vec3f, n: vec3f, geoN: vec3f, alb: vec3f, ao: f32, vis: f32, high: f32, model: f32) -> vec3f {
  let L = frame.sunDir.xyz;
  var sun = vis; if (sun > 0.0) { sun *= sunAtt(p); }
  let amb = groundAmbient(p, n, geoN) * ao;
  let nl = dot(n, L); let d0 = dot(n0, L);
  let d = max(nl, 0.0) * smoothstep(-0.15, 0.1, d0);
  var col = alb * (frame.sunE.rgb * d * sun + amb);
  if (high > 0.0) {
    let dh = mix(1.15 * pow(max((nl + 0.2) / 1.2, 0.0), 0.65), 1.1 * max(nl + 0.05, 0.0), smoothstep(0.4, 0.8, d0)) * smoothstep(-0.25, 0.1, d0) * max(1.0 + 0.35 * model, 0.3);
    let sky = clamp(0.85 + 0.9 * (n.y - n0.y) + 0.6 * dot(n - n0, L) + 0.45 * model, 0.25, 1.6);
    col = mix(col, alb * (frame.sunE.rgb * dh * sun + amb * 0.7 * sky), high);
  }
  return col;
}
`;

function lib(S, mesh) {
  let w = S.wgsl || '';
  const add = (f, src) => {
    if (!has(w, f)) w += '\n' + src;
  };
  add('fcMask', `fn fcMask(I: FcIn) -> f32 { return I.mesh; }`);
  add('fcCover', `fn fcCover(I: FcIn, c: vec2f) -> vec2f { return c; }`);
  add('fcShade', `fn fcShade(I: FcIn) -> FcOut { return fcOut(I); }`);
  add('fcPost', `fn fcPost(I: FcIn, o: FcOut) -> FcOut { return o; }`);
  add('fcGeo', `fn fcGeo(I: FcIn) -> vec4f { return vec4f(I.n, I.sun); }`);
  const b = S.base ?? 0.115;
  return `${TYPES}
const FC_MESH = ${mesh ? '1.0' : '0.0'};
const FC_BASE = vec3f(${b.toFixed(4)}, ${(b * 0.99).toFixed(4)}, ${(b * 0.98).toFixed(4)});
fn fcMake(p: vec3f, n: vec3f, nb: vec3f, v: vec3f, dx: vec3f, dy: vec3f, fw: f32, w: f32, cav: f32, occ: f32, above: f32, scree: f32) -> FcIn {
  return FcIn(p, n, nb, v, dx, dy, fw, FC_BASE, w, cav, occ, above, scree, fcSun, fcA, fcB, FC_MESH);
}
${w}
`;
}

const OWN = 'let own = smoothstep(-pen, pen, M.clr + 0.6 * pen);';
const N0 = 'let N0 = normalize(vec3f(nn.x, sqrt(max(1.0 - dot(nn, nn), 0.01)), nn.y));';
const ACC = 'var alb = vec3f(0.0); var N = N0;';
const clayCode = `if (fcW > 0.0) { alb = mix(alb, vec3f(0.18), fcW); N = normalize(mix(N, N0, fcW)); wrap = 0.0; rough = 0.95; }`;

//
export function patchLand(code, S, { mesh = false, direct = false, clay = false, vert = null, geoLand = false } = {}) {
  let s = code;
  const w = S.wgsl || '';
  const rep = (a, b) => {
    if (!s.includes(a)) throw new Error('farcliff: anchor missing: ' + a.slice(0, 60));
    s = s.replace(a, () => b);
  };
  if (!s.includes(OWN) || !s.includes(N0)) return { code, mode: 'none' };
  const post = has(w, 'fcPost'),
    geo = has(w, 'fcGeo');
  let mode = 'inner';
  //
  let pre = `fcLandN = normalize(vec3f(nn.x, sqrt(max(1.0 - dot(nn, nn), 0.01)), nn.y));
  fcSun = smoothstep(-pen, pen, M.clr + 0.6 * pen); fcK = 0.0; fcW = 0.0;`;
  if (mesh)
    pre += `
  fcA = i.fa; fcB = i.fb;
  if (i.fnm.w >= 0.0) { fcSun = i.fnm.w; }
  if (i.fo >= 0.0) { M.g.w = i.fo; }
  var fcN0 = normalize(i.fnm.xyz);`;
  else pre += `\n  var fcN0 = fcLandN;`;
  if (geo)
    pre += `
  { let G0 = fcGeo(fcMake(p, fcN0, fcLandN, normalize(frame.camPos.xyz - p), dx, dy, fw, 1.0, 0.0, M.g.w, 100.0, 0.0)); fcN0 = normalize(G0.xyz); fcSun = G0.w; }`;
  rep(N0, `${pre}\n  let N0 = fcN0;`);
  const ownSun = mesh || geo;
  const own = ownSun ? 'let own = fcSun;' : OWN;
  if (direct) {
    const a = s.indexOf(ACC),
      b = s.indexOf(OWN);
    if (a < 0 || b < a) return { code, mode: 'none' };
    const fill = s.includes('var dgFill');
    s =
      s.slice(0, a) +
      `var alb = vec3f(0.0); var N = N0; var ao = 1.0; var micro = 1.0; var wrap = 0.0; var rough = 0.95; var high = 0.0; var model = 0.0;
  ${fill ? 'var dgFill = 0.0; var col0 = vec3f(0.0);' : ''}
  let V = normalize(frame.camPos.xyz - p);
  ${s.includes('fn dgRiver(') ? 'let fcAb = p.y - dgRiver(p.z).a.y;' : 'let fcAb = 100.0;'}
  fcI = fcMake(p, N0, fcLandN, V, dx, dy, fw, 1.0, 0.0, M.g.w, fcAb, 0.0);
  fcO = fcShade(fcI); ${post ? 'fcO = fcPost(fcI, fcO);' : ''}
  alb = fcO.albedo; N = normalize(fcO.n); ao = fcO.ao * mix(1.0, M.g.w, 0.8); micro = fcO.vis; rough = fcO.rough; high = fcO.high; model = fcO.model; fcW = 1.0;
  ${clay ? clayCode : ''}
  ${own}` +
      s.slice(b + OWN.length);
    s = s.replace('groundSun(cfP, N0)', 'groundSun(p, N0)');
    mode = 'direct';
  } else {
    const cov = /let rock = ([^;]+); let scree = ([^;]+); let soil = [^;]+;/;
    const r0 = s.indexOf('// ---- rock'),
      r1 = s.indexOf(S.scree ? '// ---- gravel' : '// ---- scree');
    const fnAt = s.indexOf('fn dgSurface(');
    const ret = fnAt < 0 ? -1 : s.indexOf('return o;', fnAt);
    const ok =
      cov.test(s) &&
      r0 > fnAt &&
      r1 > r0 &&
      ret > r1 &&
      /var alb = vec3f\(0\.0\); var g = vec3f\(0\.0\); var ao = 0\.0; var vis = 0\.0;/.test(s);
    if (ok) {
      const wt = S.scree ? 'rock + scree' : 'rock';
      const block = s.slice(r0, r1);
      s =
        s.slice(0, r0) +
        `fcW = (${wt}) * fcK;
  if (fcW > 0.01) {
    fcI.w = ${wt}; fcI.scree = ${S.scree ? 'scree / max(rock + scree, 1e-4)' : '0.0'};
    fcO = fcShade(fcI);
    alb += fcO.albedo * fcW; g += (N0 - normalize(fcO.n)) * fcW; ao += fcO.ao * fcW; vis += fcO.vis * fcW;
  } else { fcW = 0.0; }
  if (fcW <= 0.0 || fcK < 0.999) {
    let fcRest = select(1.0, 1.0 - fcK, fcW > 0.0);
    let fcR = rock * fcRest; let fcS = scree * fcRest;
    { let rock = fcR; ${S.scree ? 'let scree = fcS;' : ''}
  ${block}
    }
  }
  ${s.includes('var<private> dgRough') ? 'if (fcW > 0.0) { dgRough = mix(select(0.95, dgRough, dgRough >= 0.0), fcO.rough, fcW); }' : ''}
  ` +
        s.slice(r1);
      s = s.replace(
        cov,
        (_, a, b) => `var rock = ${a}; var scree = ${b};
  fcI = fcMake(p, N0, Nb, V, dx, dy, fw, rock + scree, cav, occ, above, scree / max(rock + scree, 1e-4));
  fcK = ${mesh ? 'saturate(fcMask(fcI))' : 'fcZone(p.xz); if (fcK > 0.0) { fcK *= saturate(fcMask(fcI)); }'};
  if (fcK > 0.0) { let c2 = clamp(fcCover(fcI, vec2f(rock, scree)), vec2f(0.0), vec2f(1.0)); let c3 = c2 / max(c2.x + c2.y, 1.0) * (1.0 - grav); rock = mix(rock, c3.x, fcK); scree = mix(scree, c3.y, fcK); }
  let soil = max(1.0 - rock - scree - grav, 0.0);`,
      );
      const at = s.indexOf('return o;', s.indexOf('fn dgSurface('));
      s =
        s.slice(0, at) +
        `if (fcW > 0.0) { o.high = mix(o.high, fcO.high, fcW); o.model = mix(o.model, fcO.model, fcW); }
  ${
    post
      ? `if (fcK > 0.0) { let Q = fcPost(fcI, FcOut(o.alb, o.n, o.rough, o.ao, o.vis, o.high, o.model));
    o.alb = mix(o.alb, Q.albedo, fcK); o.n = normalize(mix(o.n, Q.n, fcK)); o.rough = mix(o.rough, Q.rough, fcK); o.ao = mix(o.ao, Q.ao, fcK); o.vis = mix(o.vis, Q.vis, fcK); o.high = mix(o.high, Q.high, fcK); o.model = mix(o.model, Q.model, fcK); }`
      : ''
  }
  ` +
        s.slice(at);
      //
      if (mesh)
        s = s.replace(
          /let dgW = ([^;]+);/,
          (_, e) =>
            `let dgW = max(${e}, saturate(fcMask(fcMake(p, N0, fcLandN, normalize(frame.camPos.xyz - p), dx, dy, fw, 1.0, 0.0, M.g.w, 100.0, 0.0))));`,
        );
      rep(OWN, `${clay ? clayCode : ''}\n  ${own}`);
    } else {
      mode = 'outer';
      rep(
        OWN,
        `fcI = fcMake(p, N0, fcLandN, V, dx, dy, fw, 1.0, 0.0, M.g.w, 100.0, 0.0);
  fcK = saturate(fcMask(fcI));
  if (fcK > 0.0) {
    let c2 = fcCover(fcI, vec2f(1.0 - smoothstep(0.55, 0.75, N0.y), 0.0)); fcW = saturate(c2.x + c2.y) * fcK;
    fcI.w = fcW; fcI.scree = c2.y / max(c2.x + c2.y, 1e-4);
    if (fcW > 0.0) { fcO = fcShade(fcI); alb = mix(alb, fcO.albedo, fcW); N = normalize(mix(N, normalize(fcO.n), fcW)); ao = mix(ao, fcO.ao * mix(1.0, M.g.w, 0.8), fcW); micro = mix(micro, fcO.vis, fcW); rough = mix(rough, fcO.rough, fcW); high = mix(high, fcO.high, fcW); model = mix(model, fcO.model, fcW); wrap *= 1.0 - fcW; }
    ${post ? 'let Q = fcPost(fcI, FcOut(alb, N, rough, ao, micro, high, model)); alb = mix(alb, Q.albedo, fcK); N = normalize(mix(N, Q.n, fcK)); rough = mix(rough, Q.rough, fcK); ao = mix(ao, Q.ao, fcK); micro = mix(micro, Q.vis, fcK); high = mix(high, Q.high, fcK); model = mix(model, Q.model, fcK);' : ''}
  }
  ${clay ? clayCode : ''}
  ${own}`,
      );
    }
  }
  if (geoLand) s = s.replace('groundAmbient(p, N, N0)', 'groundAmbient(p, N, fcLandN)');
  if (mesh) {
    const vs = /struct LVO \{[^}]*\};\s*@vertex fn vs\([^\n]*\{[^}]*\}/;
    if (!vs.test(s)) return { code, mode: 'none' };
    s = s.replace(
      vs,
      () => `struct LVO { @builtin(position) pos: vec4f, @location(0) w: vec3f, @location(1) fnm: vec4f, @location(2) fo: f32, @location(3) fa: vec4f, @location(4) fb: vec4f };
${
  vert ||
  `@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec4f, @location(2) o: vec4f, @location(3) a: vec4f, @location(4) b: vec4f) -> LVO {
  return LVO(frame.viewProj * vec4f(p, 1.0), p, vec4f(n.xyz, o.x), o.y, a, b); }`
}`,
    );
  }
  const z = s.includes('fn farZone(') ? 'farZone(xz)' : 'smoothstep(500.0, 600.0, length(xz))';
  return { code: s + '\n' + lib(S, mesh) + `fn fcZone(xz: vec2f) -> f32 { return ${z}; }\n`, mode };
}
