export default `
#ifndef WM_WOOD
#define WM_WOOD

uniform mat4 uWoodFromObj;   //
uniform vec3 uEarly;         //
uniform vec3 uLate;          //
uniform vec3 uPoreColor;     //
uniform vec3 uRayColor;      //
uniform vec3 uStreakColor;   //
uniform vec4 uRing;          //
uniform vec4 uRing2;         //
uniform vec4 uPith;          //
uniform vec4 uPores;         //
uniform vec4 uRays;          //
uniform vec4 uFinish;        //
uniform vec4 uFinish2;       //
uniform vec4 uWearW;         //
uniform vec4 uWearW2;        //
uniform vec3 uWearColor;     //
uniform vec3 uGrimeColor;
uniform vec4 uStave;         //
uniform vec4 uWoodMisc;      //
uniform vec4 uScuff;         //

uniform sampler2D tWoodL0;
uniform sampler2D tWoodL1;
uniform sampler2D tWoodL2;
uniform sampler2D tWoodE0;
uniform sampler2D tWoodE1;
uniform sampler2D tWear0;
uniform sampler2D tWear1;
uniform sampler2D tNoise0;
uniform sampler2D tNoise1;

float wmHash11(float n) { return wmU2F(wmHashU(uint(int(floor(n)) + 65536) * 747796405u + 2891336453u)); }
float wHash(float n) { return wmHash11(n + uWoodMisc.x * 7.31); }

//
vec4 wNoise3(vec3 p, float scale) {
  vec2 a = vec2(p.x, p.z + p.y * 0.71) * scale;
  vec2 b = vec2(p.y - p.x * 0.13, p.z * 0.83 + p.x * 0.29) * scale + 0.37;
  return mix(texture(tNoise0, a), texture(tNoise0, b), 0.5);
}

struct WoodCoord {
  vec3 p;        //
  float r;       //
  float years;   //
  vec2 radial;   //
  float staveId;
  float seam;    //
  float shift;   //
  vec2 c;        //
};

WoodCoord wCoord(vec3 p) {
  WoodCoord w;
  w.staveId = 0.0; w.seam = 0.0;
  vec2 pith = uPith.xy;
  float taper = uPith.z;
  float seedOff = 0.0;
  if (uStave.x > 0.0) {
    float sz = (p.z + uStave.y) / uStave.x;
    float id = floor(sz);
    float f = fract(sz);
    w.staveId = id;
    float h1 = wHash(id * 3.1 + 1.0), h2 = wHash(id * 5.7 + 2.0), h3 = wHash(id * 9.3 + 3.0);
    //
    float zc = (id + 0.5) * uStave.x - uStave.y;
    p.z = p.z - zc;
    //
    float flatSawn = step(0.4, wHash(id * 7.7 + 4.0));
    float sideOff = (h2 < 0.5 ? -1.0 : 1.0) * uStave.x * (1.2 + 1.5 * h1);
    pith = vec2(uPith.x * (0.6 + 0.8 * h1), mix(sideOff, (h2 - 0.5) * uStave.x * 0.8, flatSawn) * uStave.w);
    if (h3 > 0.6) { pith.x = -pith.x * 0.8; } //
    taper *= (h3 - 0.5) * 2.0 * uStave.w + (1.0 - uStave.w);
    seedOff = h1 * 37.0;
    p.x += h2 * 400.0 * uStave.w;
    float ed = min(f, 1.0 - f) * uStave.x;
    w.seam = ed;
  }
  //
  vec2 wander = vec2(sin(p.x * 0.0041 + seedOff), sin(p.x * 0.0027 + 1.3 + seedOff)) * uPith.w;
  vec2 c = p.yz - pith - wander;
  float r = length(c);
  w.radial = c / max(r, 1e-3);
  //
  vec3 q = vec3(p.x * 0.15, c);
  float dist = (wNoise3(q + seedOff, 1.0 / 256.0).r - 0.5) * 2.0;
  float dist2 = (wNoise3(q * 3.1 + seedOff + 11.0, 1.0 / 256.0).g - 0.5) * 2.0;
  float dist3 = (wNoise3(vec3(p.x * 0.25, c * 0.9) + seedOff + 23.0, 1.0 / 256.0).g - 0.5) * 2.0;
  float shift = (dist * 1.0 + dist2 * 0.18 + dist3 * 0.06) * uRing2.z;
  r += shift - taper * p.x;
  w.shift = shift - taper * p.x * 0.5;
  w.c = c;
  w.r = r;
  //
  float rw = uRing.x;
  float y = r / rw;
  float v = uRing.y;
  y += v * (1.6 * sin(y * 0.37 + seedOff) + 0.9 * sin(y * 0.91 + 1.7 + seedOff * 0.3) + 0.35 * sin(y * 2.3 + seedOff));
  w.years = y + seedOff;
  w.p = p;
  return w;
}

//
//
float wLate(float t, float width, float sharp, float aa) {
  float start = 1.0 - width;
  float span = width * mix(1.0, 0.45, sharp);
  float ramp = smoothstep(start - aa, start + span + aa, t);
  ramp = ramp * mix(1.0, ramp, 0.6);
  //
  float body = ramp * mix(0.75, 0.9, sharp);
  float lw = 0.035 + 0.03 * sharp;
  float line = smoothstep(1.0 - lw - aa, 1.0 - lw * 0.4, t) * (0.6 + 0.4 * sharp);
  float cut = 1.0 - smoothstep(1.0 - aa * 0.5 - 0.004, 1.0 + aa * 0.5, t + aa * 0.25);
  //
  float leak = (1.0 - smoothstep(0.0, aa, t)) * 0.5 * step(0.02, aa);
  return max(max(body, line) * cut, leak * 0.6);
}

WmSurface wmMaterial(WmInput i) {
  WmSurface s = wmSurfaceDefault(i);
  vec3 pw = (uWoodFromObj * vec4(i.Pobj, 1.0)).xyz;
  vec3 nw = normalize(mat3(uWoodFromObj) * i.Nobj);
  WoodCoord wc = wCoord(pw);

  float fpw = max(length(fwidth(pw)), 1e-4);       //
  float yr = wc.years;
  float dyr = max(fwidth(yr), 1e-4);
  float ringId = floor(yr);
  float t = fract(yr);
  float ringRes = wmResolve(1.0, dyr * 1.5);       //

  //
  float rv = wHash(ringId) - 0.5;
  float rv2 = wHash(ringId + 71.0) - 0.5;
  float lateW = clamp(uRing.z * (1.0 + rv2 * 0.8), 0.03, 0.9);
  float late = wLate(t, lateW, uRing.w, dyr);
  //
  late *= clamp(0.75 + rv * 0.9 + (wHash(ringId + 13.0) - 0.5) * 0.5, 0.25, 1.2);
  //
  float sub = wmFilteredSin(yr * 6.2831 * 5.0 + rv * 6.0, dyr * 6.2831 * 5.0) * 0.5 + 0.5;
  late = clamp(late + (sub - 0.5) * uRing2.w * (1.0 - late) * 0.6, 0.0, 1.0);
  float lateAvg = lateW * (1.0 - 0.5 * (1.0 - uRing.w)) ;
  late = mix(lateAvg, late, ringRes);
  float early = 1.0 - late;

  //
  float endGrain = smoothstep(0.55, 0.85, abs(nw.x));
  vec3 radial3 = vec3(0.0, wc.radial);
  float radialness = abs(dot(nw, radial3));         //
  float quarter = 1.0 - smoothstep(0.35, 0.75, radialness);

  //
  //
  vec2 cs = wc.p.yz;
  float wy = abs(nw.y), wz = abs(nw.z);
  float wsum = max(wy + wz, 1e-3);
  //
  float by = wy * wy * wy; float bz = wz * wz * wz; float bs = max(by + bz, 1e-4);
  by /= bs; bz /= bs;
  float ms = uWoodMisc.y;
  //
  float acrossA = cs.y + wc.shift * wc.radial.y / max(wc.radial.y * wc.radial.y, 0.5) * 0.35;
  float acrossB = cs.x + wc.shift * wc.radial.x / max(wc.radial.x * wc.radial.x, 0.5) * 0.35;
  vec2 uvA = vec2(wc.p.x / 32.0, acrossA / 16.0) * ms + vec2(0.0, wc.staveId * 0.31);   //
  vec2 uvB = vec2(wc.p.x / 32.0, acrossB / 16.0) * ms + vec2(0.37, 0.11);                //
  vec4 L0 = texture(tWoodL0, uvA) * by + texture(tWoodL0, uvB) * bz;
  vec4 L1a = texture(tWoodL1, uvA), L1b = texture(tWoodL1, uvB);
  vec4 L2 = texture(tWoodL2, uvA) * by + texture(tWoodL2, uvB) * bz;
  float vA, vB;
  vec3 nA = wmDecodeNormal(L1a, vA), nB = wmDecodeNormal(L1b, vB);
  vec2 slA = -nA.xy / max(nA.z, 0.3), slB = -nB.xy / max(nB.z, 0.3);
  //
  vec3 gL = (vec3(slA.x, 0.0, slA.y)) * by + (vec3(slB.x, slB.y, 0.0)) * bz;
  float varL = vA * by + vB * bz;

  //
  vec2 uvE = cs / 8.0 * ms;
  vec4 E0 = texture(tWoodE0, uvE);
  float vE;
  vec3 nE = wmDecodeNormal(texture(tWoodE1, uvE), vE);
  vec3 gE = vec3(0.0, -nE.xy / max(nE.z, 0.3));

  //
  float poreZone = mix(1.0, (1.0 - smoothstep(0.05, 0.6, t)) * 1.1 + 0.3, uPores.z);
  poreZone = mix(poreZone, 0.6, 1.0 - ringRes);
  //
  float vesRes = wmResolve(0.25, fpw * ms);
  float vesAmt = wmSat(uPores.x * poreZone);
  float ves = L0.r * mix(vesAmt, smoothstep(L0.g - 0.04, L0.g + 0.04, vesAmt) * (0.6 + 0.4 * fract(L0.g * 7.31)), vesRes);
  float fineId = L1a.a * by + L1b.a * bz;
  float fineAmt = wmSat(uPores.y * mix(1.0, poreZone, 0.5));
  float fine = L0.b * mix(fineAmt, smoothstep(fineId - 0.05, fineId + 0.05, fineAmt), wmResolve(0.08, fpw * ms)) * 0.8;
  float vesE = E0.r * mix(vesAmt, smoothstep(E0.g - 0.04, E0.g + 0.04, vesAmt), vesRes);
  float fineE = E0.b * uPores.y;
  float pores = mix(max(ves, fine * 0.7), max(vesE, fineE * 0.7), endGrain);
  float poreDepth = mix(max(ves, fine * 0.35), max(vesE, fineE * 0.4), endGrain);

  //
  float fleck = L2.r * uRays.x * (1.0 - quarter) * (1.0 - endGrain);
  float flake = L2.g * uRays.y * quarter * (1.0 - endGrain);
  float rayId = L2.b;

  //
  vec3 col = mix(uEarly, uLate, late * uRing2.x + (1.0 - uRing2.x) * lateAvg);
  col *= 1.0 + rv * uRing2.y * ringRes;
  //
  vec4 nz = wNoise3(wc.p * vec3(0.08, 1.0, 1.0) + 3.0, 1.0 / 128.0);
  vec4 nz2 = wNoise3(wc.p * vec3(0.3, 1.0, 1.0) + 9.0, 1.0 / 64.0);
  col *= 0.88 + 0.24 * nz.r;
  //
  float fib = L0.a - 0.5;
  col *= 1.0 + fib * 0.16 * (1.0 - endGrain);
  col *= 1.0 + (E0.a - 0.5) * 0.3 * endGrain;
  //
  float streakN = wNoise3(vec3(wc.p.x * 0.04, yr * 0.5, wc.staveId * 3.1) + 5.0, 1.0 / 16.0).g;
  float streak = smoothstep(0.55, 0.85, streakN * 0.6 + nz2.g * 0.35 + nz.g * 0.3 + (wHash(floor(yr / 3.0)) - 0.5) * 0.2);
  col = mix(col, uStreakColor, streak * uRays.w);
  //
  if (uStave.x > 0.0) col *= 1.0 + (wHash(wc.staveId + 5.0) - 0.5) * 0.25 * uStave.w;

  //
  float ribbon = 0.0;
  if (uFinish2.z > 0.0) {
    float band = sin(wc.r * 0.9 + nz.r * 6.0) ;
    ribbon = band * uFinish2.z;
  }

  //
  col = mix(col, col * uPoreColor, pores);
  //
  col = mix(col, uRayColor * (0.8 + 0.5 * rayId), fleck * (0.7 + 0.3 * fract(rayId * 5.3)));
  col = mix(col, col * (1.0 + (rayId - 0.45) * 0.6) + uRayColor * 0.08, flake * 0.6);

  //
  col *= 1.0 - endGrain * uWoodMisc.z;

  //
  float oil = uFinish.x;
  vec3 wet = pow(max(col, 1e-4), vec3(1.0 + 0.35 * oil)) * (1.0 + 0.1 * oil);
  float lum = wmLuma(wet);
  wet = max(mix(vec3(lum), wet, 1.0 + 0.25 * oil), 0.0);
  col = wet;

  //
  float curv = wmCurvature(i.N, i.P);
  float edge = max(wmSat(curv * uWearW.y), 0.0);
  vec2 uvW = (abs(nw.y) > 0.5 ? pw.xz : (abs(nw.z) > 0.5 ? pw.xy : pw.zy)) / 40.0 + uWoodMisc.x * 0.173;
  //
  vec4 big = texture(tNoise0, pw.xz / 700.0 + pw.y / 300.0 + 0.21);
  vec4 W0 = texture(tWear0, uvW);
  vec4 W1r = texture(tWear1, uvW);
  vec4 W1 = vec4(W1r.xy, 0.0, W1r.z);   //
  float wearMask = wmSat(max(i.mask.r, edge * 1.5) * uWearW.x + i.mask.r * 0.0);
  float breakup = smoothstep(0.3, 0.7, big.g + (W1.a - 0.5) * 0.6);
  float rub = wmSat(wearMask * (0.55 + 0.9 * breakup));
  //
  float handling = i.mask.a;

  float scrZone = wmSat(0.15 + wearMask * 1.6 + handling * 0.5) * smoothstep(0.4, 0.7, big.r + 0.1 + wearMask * 0.3);
  float scr = W0.r * uWearW.z * scrZone;
  float dent = W0.b * uWearW.w * wmSat(0.3 + wearMask + big.b * 0.8 - 0.3);
  float haze = W0.g * uWearW.z * scrZone;

  //
  vec3 rubbed = mix(col, uWearColor * (0.95 - 0.3 * late) * (0.9 + 0.2 * fib) * (1.0 - pores * 0.5), 0.45);
  col = mix(col, rubbed, rub * uWearW2.w);
  //
  col = mix(col, mix(col, uWearColor, 0.7) * 1.08, wmSat(scr * 0.6));
  col *= 1.0 - dent * 0.25;
  col *= 1.0 + haze * 0.06;

  //
  float grime = wmSat(i.mask.b + W1.a * 0.35 * uWearW2.x * (0.4 + wearMask));
  float poreGrime = wmSat(pores * 1.5) * uWearW2.x * (0.35 + 0.65 * grime);
  col = mix(col, uGrimeColor, wmSat(poreGrime * 0.8 + grime * i.mask.g * 0.6 + i.mask.b * 0.35 * breakup));
  //
  float stainF = texture(tNoise0, pw.xz / 90.0 + pw.y / 50.0 + 0.63).g * 0.8 + W1.a * 0.2 + (big.r - 0.5) * 0.5;
  float stain = (smoothstep(0.66, 0.8, stainF) * 0.5 + smoothstep(0.64, 0.68, stainF) * (1.0 - smoothstep(0.68, 0.74, stainF)) * 0.6) * uWearW2.y;
  col *= 1.0 - stain * 0.18 - i.mask.b * 0.3 * (1.0 - pores) * (0.5 + 0.5 * W1.a) * vec3(0.9, 1.0, 1.1);

  //
  if (uStave.x > 0.0) {
    float sl = 1.0 - smoothstep(0.0, max(fpw * 1.2, 0.08), wc.seam);
    col *= 1.0 - sl * uStave.z * ringRes;
  }

  //
  vec3 g = mix(gL * (0.4 + 0.6 * uPores.y), gE, endGrain) * uPores.w;
  //
  {
    vec3 dpx = dFdx(pw), dpy = dFdy(pw);
    float vx = dFdx(ves), vy = dFdy(ves);
    vec3 r1 = cross(dpy, nw), r2 = cross(nw, dpx);
    float det = dot(dpx, r1);
    vec3 gv = (r1 * vx + r2 * vy) / (abs(det) > 1e-12 ? det : 1e-12);
    g += -clamp(gv * 0.04, -1.2, 1.2) * uPores.w * (1.0 - endGrain) * vesRes;
  }
  //
  float relief = uWoodMisc.w * (1.0 + rub * 2.0);
  float dLate = (wLate(fract(yr + 0.02), lateW, uRing.w, dyr) - wLate(fract(yr - 0.02), lateW, uRing.w, dyr)) / 0.04;
  vec3 gradR = radial3 / uRing.x;   //
  g += gradR * dLate * 0.012 * relief * ringRes * (1.0 - endGrain * 0.5);
  //
  float vW = 0.0;
  vec2 nWxy = W1.xy * 2.0 - 1.0;
  vec2 slW = -nWxy / max(sqrt(max(1.0 - dot(nWxy, nWxy), 0.0)), 0.3);
  float wAmt = max(max(scrZone * uWearW.z, dent > 0.0 ? 1.0 : 0.0), 0.0);
  vec3 gW = abs(nw.y) > 0.5 ? vec3(slW.x, 0.0, slW.y) : (abs(nw.z) > 0.5 ? vec3(slW.x, slW.y, 0.0) : vec3(0.0, slW.y, slW.x));
  g += gW * wmSat(uWearW.z * scrZone + uWearW.w * wmSat(0.3 + wearMask)) * 1.0;

  //
  vec3 gT = g - nw * dot(g, nw);
  vec3 nW3 = normalize(nw - gT);
  mat3 toObj = inverse(mat3(uWoodFromObj));
  vec3 nObj = normalize(toObj * nW3);
  vec3 Nw = normalize(i.N + (normalize(i.objToWorld * nObj) - normalize(i.objToWorld * i.Nobj)));

  //
  vec3 tw = vec3(1.0, 0.0, 0.0);
  tw = normalize(tw + radial3 * ribbon * 0.15 + vec3(0.0, wc.radial.y, -wc.radial.x) * 0.0);
  vec3 Tw = normalize(i.objToWorld * (toObj * tw));

  //
  float rough = uFinish.w;
  rough += pores * 0.25 + haze * 0.1 + scr * 0.1;
  rough -= rub * 0.08;
  rough += (L2.a - 0.5) * 0.08;
  rough -= flake * uRays.z * 0.15;
  rough += endGrain * 0.15;
  float coat = uFinish.y * (1.0 - rub * 0.7) * (1.0 - pores * 0.8);
  float coatR = uFinish.z + haze * 0.15 + scr * 0.2 + (nz.b - 0.5) * 0.1 * uScuff.y;
  coatR -= handling * 0.08 * uScuff.x;
  coatR += i.mask.b * 0.1;
  coat *= 1.0 + handling * 0.3;

  //
  float up = wmSat(i.N.y); up *= up;
  float dust = W0.a * uWearW2.z * up * (0.3 + big.a) * (1.0 - rub * 0.8);
  float dustFilm = uWearW2.z * 0.06 * up * smoothstep(0.4, 0.8, big.g) * (1.0 - rub);
  col = mix(col, vec3(0.52, 0.49, 0.44), wmSat(dust * 0.7 + dustFilm));
  rough = mix(rough, 0.9, dust);
  coat *= 1.0 - dust;

  s.baseColor = col;
  s.roughness = clamp(rough, 0.05, 1.0);
  s.alpha2 = mix(varL, vE, endGrain) * uPores.w * uPores.w + (1.0 - ringRes) * 0.002 + vW * 0.5 * wAmt;
  s.N = Nw;
  s.T = Tw;
  s.anisotropy = uFinish2.x * (1.0 - endGrain) * (1.0 - pores * 0.5);
  s.f0 = uFinish2.w;
  s.coat = wmSat(coat);
  s.coatRoughness = clamp(coatR, 0.03, 1.0);
  s.coatN = normalize(mix(Nw, i.N, 0.6));
  s.coatF0 = 0.04;
  s.sheenColor = vec3(uFinish2.y * (1.0 + ribbon)) * mix(vec3(1.0), col * 2.0, 0.5) + vec3(dustFilm * 3.0 + dust * 0.3);
  s.sheenRoughness = 0.4;
  s.ao = (1.0 - poreDepth * 0.5) * (1.0 - dent * 0.3) * (1.0 - i.mask.g * 0.6);
  s.specOcclusion = 1.0 - poreDepth * 0.6;
  s.diffuseModel = 0.3;
  return s;
}
#endif
`;
