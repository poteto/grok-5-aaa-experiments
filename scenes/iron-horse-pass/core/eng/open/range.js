import { FIELD as owField } from '../open-knobs.js';
//
//
//
//
//
//
import { moveAt } from '../open-spread-cull.js';

export const K = [1, 1];
export const WGSL = /*wgsl*/ `
fn owREase(a: f32, b: f32, x: f32) -> f32 { return smoothstep(a, b, x); }
// gentler peak slope than smoothstep
fn owRLin(a: f32, b: f32, x: f32) -> f32 { let t = saturate((x - a) / (b - a)); return mix(t, t * t * (3.0 - 2.0 * t), 0.4); }
fn owRSgn(x: f32) -> f32 { return select(-1.0, 1.0, x > 0.0); }
fn owRSoft(v: f32, s: f32) -> f32 { let a = max(v + s, 0.0); return select(v, a * a / (4.0 * s), a < 2.0 * s); }
fn owRange(p: vec3f, o: vec3f) -> vec3f {
  let x = p.x; let y = p.y; let z = p.z; let ox = o.x; let oz = o.z;
  let qx = x; let qz = z - 100.0;
  let rr = sqrt(qx * qx + qz * qz);
  if (rr < 450.0) { return vec3f(0.0); }
  let ux = qx / rr; let uz = qz / rr;
  let k0 = owRangeK0(); let k1 = owRangeK1();
  let dx = x - owAxis(z);
  var mx = 0.0; var my = 0.0; var mz = 0.0;

  // eastern wall: carried out to the side and back as one body, and eased down
  let fade = 1.0 - owREase(2800.0, 8000.0, rr);
  // measured from a straighter line than the axis, whose bends would kink the shift
  let ex = x - (100.0 - 0.3 * owRSoft(-z - 800.0, 300.0));
  let ew = owRLin(40.0, 1200.0, ex) * owRLin(300.0, 1500.0, -z) * fade;
  let eb = owRLin(450.0, 1800.0, -z) * owRLin(-300.0, 1100.0, ex) * fade;
  mx += 380.0 * k1 * ew;
  mz -= 400.0 * k1 * eb;
  my -= 0.12 * k1 * max(y + 40.0, 0.0) * ew;

  // western ridges of the middle distance: moved out likewise; they keep their relief
  let ww = owRLin(350.0, 1700.0, -ex) * owRLin(600.0, 1700.0, -z) * fade;
  let wb = owRLin(900.0, 2400.0, -z) * owRLin(-200.0, 1200.0, -ex) * fade;
  mx -= 260.0 * k1 * ww;
  mz -= 200.0 * k1 * wb;

  // snow ranges: the massifs recede nearly whole; the foothills before them take up the stretch
  let west = owREase(0.55, 0.92, -ux);
  let push = mix(1900.0, 1000.0, west) * k0 * owRLin(2000.0, 8200.0, rr);
  // the shared field parts the country along the valley axis; far out most of that split is taken back
  let part = 1.1 * owRamp(abs(dx) - 40.0, 120.0, 500.0) * owRSgn(dx);
  // where the axis bends sharply that split shears the ground, so there it follows a smoother line
  let sx = x + 250.0 + 0.45 * owRSoft(-z - 2000.0, 500.0) + 0.25 * owRSoft(-z - 3200.0, 500.0);
  let soft = 1.1 * owRamp(abs(sx) - 40.0, 700.0, 500.0) * owRSgn(sx);
  let bend = owREase(1500.0, 2700.0, -z);
  let undo = owREase(3500.0, 9000.0, rr) * 0.7;
  mx += (soft * (1.0 - undo) - part) * bend * saturate(k0);
  mx += ux * push;
  mz += uz * push;
  // the western summit keeps enough height to stand clear of the cloud deck before it
  my += 0.1 * west * saturate(k0) * max(y - 500.0, 0.0) * owREase(3500.0, 6500.0, rr) * (1.0 - 0.6 * owREase(9000.0, 16000.0, rr));

  // the sideways spread of the approach valley reaches far across the eastern country and sets in over a short
  // run, which shears it; out there that onset is drawn out
  let qx2 = x + 150.0; let qz2 = z - 10.0; let ac = qx2 * 0.39 - qz2 * 0.92; let al = -qx2 * 0.92 - qz2 * 0.39;
  if (ac > 900.0 && al > -3200.0 && al < 3600.0) {
    let a0 = owREase(60.0, 400.0, al); let a1 = owRLin(-1800.0, 1800.0, al);
    let am = 0.8 * owRamp(ac - 40.0, 100.0, 450.0) * (1.0 - owREase(2200.0, 3600.0, al)) * (a1 - a0) * owREase(900.0, 2600.0, ac) * owREase(700.0, 2400.0, rr) * saturate(k0);
    mx += 0.39 * am; mz -= 0.92 * am;
  }
  // the falls cliff travels more nearly as one mass and keeps more of its height
  let cx = x - 660.0; let cz = z + 880.0; let cr = sqrt(cx * cx * select(1.0, 1.3, cx < 0.0) + cz * cz * 0.6);
  if (cr < 1100.0) {
    let cw = (1.0 - owRLin(280.0, 1100.0, cr)) * saturate(k1) * owREase(450.0, 750.0, rr) * owREase(100.0, 600.0, x);
    let tx = 439.0 + 0.38 * cx; let tz = -333.0 + 0.38 * cz;
    mx += (tx - ox - mx) * cw; mz += (tz - oz - mz) * cw;
    my += 0.07 * max(y + 40.0, 0.0) * cw;
  }

  // keep the farthest ground inside the 30 km the air is drawn over
  let ax = qx + ox + mx;
  let az = qz + oz + mz;
  let L = sqrt(ax * ax + az * az);
  let e = max(L - 22000.0, 0.0);
  let bk = (22000.0 + e / (1.0 + e / 7000.0)) / max(L, 22000.0) - 1.0;
  mx += ax * bk;
  mz += az * bk;
  return vec3f(mx, my, mz);
}`;

//
//
export function farMove(p, W = owField.K) {
  if (!W || !(W.on > 0.5)) return [0, 0, 0];
  return moveAt(p[0], p[1], p[2]);
}
//
export function farBox(t, W = owField.K) {
  if (!W || !(W.on > 0.5)) return t;
  const { x0, x1, z0, z1, lo, hi } = t,
    m = 150;
  for (const x of [x0, x1])
    for (const z of [z0, z1])
      for (const y of [lo, hi]) {
        const o = farMove([x, y, z], W);
        t.x0 = Math.min(t.x0, x + o[0] - m);
        t.x1 = Math.max(t.x1, x + o[0] + m);
        t.z0 = Math.min(t.z0, z + o[2] - m);
        t.z1 = Math.max(t.z1, z + o[2] + m);
        t.lo = Math.min(t.lo, y + o[1] - m);
        t.hi = Math.max(t.hi, y + o[1] + m);
      }
  return t;
}
//
export function farGround(H, W = owField.K) {
  if (!W || !(W.on > 0.5)) return H;
  return (x, z) => {
    const h = H(x, z);
    return h + farMove([x, h, z], W)[1] - 60;
  };
}
