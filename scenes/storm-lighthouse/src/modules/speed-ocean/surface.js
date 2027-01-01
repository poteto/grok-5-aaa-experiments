import { rewrite } from './rewrite.js';

const DRIFT_OK = 'return mix(s0, s1, w) * inverseSqrt(w * w + (1.0 - w) * (1.0 - w));';
const driftOk = (s) =>
  s.includes(DRIFT_OK) && s.includes('let s0 = textureSampleGrad(webT, rep, uv - st * a, gx / m, gy / m) - 0.5;');

const STREAK = `    let sq = q + vec2f(0.0, patchW.g * 8.0 + macroW.a * 14.0);
    let sA9 = driftWeb(sq, qx, qy, vec2f(220.0, 38.0), 0.29, t, vec2f(10.0, 0.0));
    let sB9 = driftWeb(sq, qx, qy, vec2f(70.0, 22.0), 0.83, t, vec2f(10.0, 0.0));
    let zoneS = smoothstep(-0.1, 0.25, macroW.a + groupK * 0.5 + 0.2 * (1.0 - smoothstep(30.0, 160.0, sd)));
    let ln = sA9.g * 1.2 + sA9.r * 0.8 + sB9.r * 1.1 + sB9.g * 0.5;
    let sa = smoothstep(0.28, 0.42 + 0.2 * farK, ln) * zoneS * frame.ev10.x * (1.0 - 0.7 * farK) * (1.0 - 0.6 * faceG);
    if (sa > alpha) { fh = mix(fh, sB9.b, sa); fcore = max(fcore, sa * 0.4); }
    alpha = max(alpha, sa * 0.75);`;
const STREAK_NEW = `    let zoneS = smoothstep(-0.1, 0.25, macroW.a + groupK * 0.5 + 0.2 * (1.0 - smoothstep(30.0, 160.0, sd)));
    let smax = zoneS * frame.ev10.x * (1.0 - 0.7 * farK) * (1.0 - 0.6 * faceG);
    if (smax > alpha) {
      let sq = q + vec2f(0.0, patchW.g * 8.0 + macroW.a * 14.0);
      let sA9 = driftWeb(sq, qx, qy, vec2f(220.0, 38.0), 0.29, t, vec2f(10.0, 0.0));
      let la9 = sA9.g * 1.2 + sA9.r * 0.8;
      if (la9 + 1.14 > 0.28) {
        let sB9 = driftWeb(sq, qx, qy, vec2f(70.0, 22.0), 0.83, t, vec2f(10.0, 0.0));
        let ln = la9 + sB9.r * 1.1 + sB9.g * 0.5;
        let sa = smoothstep(0.28, 0.42 + 0.2 * farK, ln) * smax;
        if (sa > alpha) { fh = mix(fh, sB9.b, sa); fcore = max(fcore, sa * 0.4); }
        alpha = max(alpha, sa * 0.75);
      }
    }`;

const CW = 'let cw = driftWeb(windF(p), qx, qy, vec2f(60.0, 130.0) * view.k[9].y, 0.33, t, flow * 3.0);';
const CW2 = 'let cw2 = driftWeb(windF(p), qx * 2.0, qy * 2.0, vec2f(150.0, 100.0) * view.k[9].y, 0.71, t, flow * 1.5);';
const ROW = 'let rowW = driftWeb(rowsQ, qx * 2.0, qy * 2.0, vec2f(130.0, 48.0), 0.44, t, flow);';
const FILM = `let strandF = smoothstep(-0.1, 0.3, rowW.a * 0.7 + rowW.g * 0.9 + rowW.r * 0.5);
  let film = (1.0 - 0.6 * farR) * mix(0.6, 1.0, smoothstep(80.0, 200.0, dist)) * fieldK * (0.15 + 0.75 * strandF) * view.k[11].y * (1.0 - 0.75 * saturate(lipG * 1.6) * faceG) * (0.8 + 0.4 * saturate(Dm.y + coast + 0.4 * apron));`;
const count = (s, re) => (s.match(re) || []).length;

export const SURFACE_EDITS = [
  {
    name: 'shadow-vertex',
    when: (s) => !/i\.lit(\.x|\.xy|\.xyz|\.xyzw|\b(?!\.[yzw]))/.test(s),
    subs: [
      ['o.lit = vec4f(cp, prec);', 'o.lit = vec4f(seaKeySoft(w + vec3f(0, 0.5, 0)), cp.yz, prec);'],
      ['let shadow = seaKeySoft(i.w + vec3f(0, 0.5, 0));', 'let shadow = i.lit.x;'],
    ],
  },
  { name: 'skip-streaks', when: driftOk, subs: [[STREAK, STREAK_NEW]] },
  {
    name: 'skip-masks',
    when: (s) =>
      driftOk(s) &&
      count(s, /\bcw\b/g) === 4 &&
      count(s, /\bcw2\b/g) === 3 &&
      count(s, /\bpick\b/g) === 2 &&
      count(s, /\bpickR\b/g) === 2 &&
      s.includes('let cap = saturate(Dm.x * 1.8) * mix(pick, saturate(view.k[10].z + spread), nearS)') &&
      s.includes('var rest = saturate(Dm.y * view.k[3].z) * mix(pickR, 1.2, nearS);') &&
      s.includes('let leeD = dot(p - vec2f(-10.0, 5.0), WIND);') &&
      s.includes('let apron = (1.0 - smoothstep(-10.0, 50.0, leeD)) * (1.0 - smoothstep(20.0, 80.0, sd));') &&
      s.includes(
        'let fieldK = smoothstep(0.0, 0.25, groupK + patchW.a * 0.6 + cw2.g * 0.3 + 0.3 * (1.0 - smoothstep(15.0, 90.0, sd)) + 0.4 * apron);',
      ) &&
      s.includes('+ cw.a * 0.8 + (Dm.y - view.k[3].x) * 0.4);'),
    subs: [
      [
        CW,
        `var cw = vec4f(0.0); let needM = nearS < 1.0; let needR = needM && Dm.y * view.k[3].z > 0.0;
  if (needR || (needM && Dm.x > 0.0)) { cw = ${CW.slice(9, -1)}; }`,
      ],
      [
        CW2,
        `let fk0 = groupK + patchW.a * 0.6 + 0.3 * (1.0 - smoothstep(15.0, 90.0, sd)) + 0.4 * (1.0 - smoothstep(-10.0, 50.0, dot(p - vec2f(-10.0, 5.0), WIND))) * (1.0 - smoothstep(20.0, 80.0, sd));
  var cw2 = vec4f(0.0);
  if (needR || (fk0 > -0.22 && fk0 < 0.47)) { cw2 = ${CW2.slice(10, -1)}; }`,
      ],
    ],
  },
  {
    name: 'skip-rows',
    when: (s) => count(s, /\browW\b/g) === 4 && count(s, /\bfilm\b/g) === 2 && s.includes('rest = max(rest, film);'),
    subs: [
      [ROW, ''],
      [
        FILM,
        `let filmK = (1.0 - 0.6 * farR) * mix(0.6, 1.0, smoothstep(80.0, 200.0, dist)) * fieldK * view.k[11].y * (1.0 - 0.75 * saturate(lipG * 1.6) * faceG) * (0.8 + 0.4 * saturate(Dm.y + coast + 0.4 * apron));
  var film = 0.0;
  if (filmK * 0.9 > rest) { ${ROW} film = filmK * (0.15 + 0.75 * smoothstep(-0.1, 0.3, rowW.a * 0.7 + rowW.g * 0.9 + rowW.r * 0.5)); }`,
      ],
    ],
  },
];

export function fastSurface(src, off = ['shadow-vertex']) {
  return rewrite(
    src,
    SURFACE_EDITS.filter((e) => !off.includes(e.name)),
  );
}
