const sub = (s, a, b) => {
  if (!s.includes(a)) {
    console.warn('[gil sea] anchor missing: ' + a.slice(0, 60));
    return s;
  }
  return s.replace(a, () => b);
};

function light(code) {
  code = sub(code, '* occ * form * 1.25;', '* occ * form * 1.25 * gilSeaK;');
  code = sub(code, 'let K = frame.keyColor.rgb * sh;', 'let K = frame.keyColor.rgb * sh * gilSeaKey(sh);');
  return '// #include gilsea\n' + code;
}

const OLD =
  'if (shore.x < 70.0) { rock = 0.7 * saturate(dot(Rh, -shore.yz) + 0.2) * (1.0 - smoothstep(0.0, 60.0, shore.x)) * (1.0 - smoothstep(0.2, 0.9, R.y)); refl *= 1.0 - 0.6 * rock; }';

export function gilSeaSurface(code) {
  code = light(code);
  code = sub(code, 'struct VO {\n', 'struct VO {\n  @location(10) gsv: vec3f,\n');
  code = sub(
    code,
    '  o.gd = vec4f(0.0);\n',
    '  o.gsv = gilSeaAt(w, normalize(vec3f(-b0.x, 1.0, -b0.y)).xz);\n  o.gd = vec4f(0.0);\n',
  );
  code = sub(
    code,
    '  let amb = mix(vec3f(luminance(amb0)), amb0, view.k[2].z) * (1.0 + 0.22 * back9);',
    '  gilSeaK = i.gsv.x;\n  let amb = mix(vec3f(luminance(amb0)), amb0, view.k[2].z) * (1.0 + 0.22 * back9) * gilSeaK;',
  );
  code = sub(
    code,
    'let Kw = mix(K, frame.keyColor.rgb * view.t3.w * 0.5, 0.4);',
    'let Kw = mix(K, frame.keyColor.rgb * view.t3.w * 0.5 * gilSeaK, 0.4);',
  );
  code = sub(
    code,
    OLD,
    `if (shore.x < 70.0 && i.gsv.y < 0.999) { rock = 0.7 * saturate(dot(Rh, -shore.yz) + 0.2) * (1.0 - smoothstep(0.0, 60.0, shore.x)) * (1.0 - smoothstep(0.2, 0.9, R.y)) * (1.0 - i.gsv.y); refl *= 1.0 - 0.6 * rock; }
  if (i.gsv.z > 0.03 && alpha < 0.97) {
    let gs = gilSeaRefl(i.w, R, Rr, rough, i.gsv);
    refl = gilSeaMix(refl, gs, luminance(amb0), view.k[8].y * (1.0 - 0.45 * fgK));
    wb *= gilSeaBody(gs); rock = max(rock, gs.y);
  }`,
  );
  return code;
}

export function gilSeaLiquid(code) {
  code = light(code);
  code = sub(
    code,
    '  let amb = mix(vec3f(luminance(amb0)), amb0, 0.5) * (1.0 + 0.22 * back9) * K_amb();',
    '  let gsv = gilSeaAt(p, Nm.xz); gilSeaK = gsv.x;\n  let amb = mix(vec3f(luminance(amb0)), amb0, 0.5) * (1.0 + 0.22 * back9) * K_amb() * gilSeaK;',
  );
  code = sub(
    code,
    'let Kw = mix(K, frame.keyColor.rgb * 0.5, 0.4);',
    'let Kw = mix(K, frame.keyColor.rgb * 0.5 * gilSeaK, 0.4);',
  );
  code = sub(
    code,
    '  refl = mix(refl, wb + refl * 0.55, below * 0.5);',
    `  if (gsv.z > 0.03) { let gs = gilSeaRefl(p, R, Rr, rough, gsv); refl = gilSeaMix(refl, gs, luminance(amb0), 1.1); wb *= mix(gilSeaBody(gs), 1.0, saturate(Tdir.g)); }
  refl = mix(refl, wb + refl * 0.55, below * 0.5);`,
  );
  code = sub(code, 'rw /= 1.0 + luminance(rw) / 1.5;', 'rw /= 1.0 + luminance(rw) / 1.5; rw *= gilSeaK;');
  return code;
}
