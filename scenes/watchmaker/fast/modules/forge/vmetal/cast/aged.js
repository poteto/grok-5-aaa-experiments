export const AGED_SURF = [
  [
    'float vmcastTarn, vmcastRub, vmcastScr; vec2 vmcastSd;',
    'float vmcastTarn, vmcastRub, vmcastScr; vec2 vmcastSd; vec4 vmcastAge = vec4(0.0);',
  ],
  [
    '  mScr = scr;',
    `  mScr = scr;
  vmcastAge = vec4(0.0);
  if (uVmcastQ.w > 0.0 && uVmcastN.x <= 0.0 && mKind > 0.5 && mKind < 1.5 && (mRole <= 4 || mRole == 8)) {
    //
    float ak = ws * 2.0;
    vec4 a1 = textureGrad(tFgSvc, fgRot(wp, 0.6) * ak + 0.21, wdx * ak, wdy * ak);
    float mf = a1.b * 0.6 + a1.a * 0.4;
    float cause = saturate(vmcastTarn + (1.0 - mCav) * 1.5);
    float mot = smoothstep(0.40, 0.74, mf + cause * 0.12 - vmcastRub * 0.08);
    float share = (mRole == 4 ? 0.5 : mRole == 8 ? 0.5 : mRole == 2 ? 0.9 : 1.0) * (zone == 0 ? 1.0 : 0.4);
    float spk = saturate(max(a1.g, v3.g) * 1.5) * smoothstep(0.35, 0.6, mf + cause * 0.3);
    vmcastAge = vec4(max(mot * share, 0.001), share, spk * share, saturate(max(a1.r, v3.r * 0.8) * 1.8) * share * (zone == 0 && !flank ? 1.0 : 0.0));
  }`,
  ],
];
export const AGED_LIGHT = [
  [
    'float fall = dot((P.xz - uVmcastD.xz) / gH, gAx);',
    `//
  vec2 fq = (P.xz - uVmcastD.xz) / gH;
  float fall = dot(fq, gAx) - 0.05, fside = dot(fq, gAy);`,
  ],
  [
    'gather *= mix(1.0, mix(uVmcastJ.x, uVmcastJ.y, smoothstep(-0.75, 0.45, fall)), uVmcastD.w);',
    `float fallK = fall > 0.0 ? 1.0 - smoothstep(0.05, 0.85, fall) : 1.0 - smoothstep(0.05, 0.6, -fall);
  fallK *= 1.0 - 0.3 * smoothstep(0.3, 1.0, abs(fside));
  gather *= mix(1.0, mix(uVmcastJ.x, uVmcastJ.y, fallK), uVmcastD.w);`,
  ],
  [
    'col *= lifted;',
    `col *= lifted;
  if (uVmcastQ.w > 0.0 && vmcastAge.y > 0.0) {
    float ak = uVmcastQ.w;
    float ref = max(e.level * 0.45 * uVmcastC.y * gather * mGain, 1e-4);
    float l0 = max(luminance(col), 1e-5), al = l0 / ref;
    float hiA = smoothstep(0.6, 1.8, al);
    // tarnish browns the gilt and takes the shine out of it; clean metal beside it stays bright
    float held = al > 0.6 ? (0.6 + (al - 0.6) * 0.65) / al : 1.0;
    vec3 tc = mix(vec3(1.1, 1.1, 1.12), vec3(0.74, 0.65, 0.55) * held, vmcastAge.x);
    tc *= 1.0 - 0.45 * vmcastAge.z;
    col *= max(mix(vec3(1.0), tc, ak), 0.0);
    col = col * (1.0 - 0.55 * vmcastAge.w * hiA * ak) + vec3(1.0, 0.8, 0.5) * ref * vmcastAge.w * (1.0 - hiA) * 0.7 * ak;
  }`,
  ],
];
