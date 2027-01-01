//
//
//
//
//
//
export const K = [1, 1];
export const WGSL = /*wgsl*/ `
fn g_sink() -> f32 { return 0.550; }
fn g_eOut() -> f32 { return 30.000; }
fn g_bDrop() -> f32 { return 0.650; }
fn g_floor() -> f32 { return 1.000; }
fn g_out() -> f32 { return 85.000; }
fn g_knoll() -> f32 { return 0.700; }
fn g_kOut() -> f32 { return 50.000; }
fn g_crag() -> f32 { return 0.750; }
fn g_ramp() -> f32 { return 60.000; }
fn g_up() -> f32 { return 110.000; }
fn g_upDrop() -> f32 { return 0.800; }
fn g_gap() -> f32 { return 90.000; }
fn g_cap() -> f32 { return 0.600; }
fn gF() -> f32 { return owGorgeK0(); } fn gB() -> f32 { return owGorgeK1(); }
fn gBox(q: vec2f, lo: vec2f, hi: vec2f) -> f32 { let d = max(max(lo - q, q - hi), vec2f(0.0)); return length(d); }
fn gSoft(v: f32, s: f32) -> f32 { let a = max(v, 0.0); return a * a / (a + s); }
fn gLin(v: f32, a: f32, b: f32) -> f32 { return saturate((v - a) / (b - a)); }
fn gEase(v: f32, a: f32, b: f32) -> f32 { let t = gLin(v, a, b); return mix(t, t * t * (3.0 - 2.0 * t), 0.6); }
// lowest fixed height of the seats along the line
fn gSeat(x: f32) -> f32 {
  var s = -10.0;
  s -= 55.0 * gLin(x, -56.0, -18.0);
  s -= 2.0 * gLin(x, 20.0, 45.0);
  s += 12.0 * gLin(x, 72.0, 105.0);
  s += 7.0 * gLin(x, 105.0, 140.0);
  s += 40.0 * gLin(x, 148.0, 192.0);
  return s;
}
// Opens the gorge under and beside the main arch. q.x runs along the crossing, q.y across it (q.y > 0 downstream).
// The footing envelopes and the fixed rock of both falls stay where they are.
fn gKeep(q: vec2f, y: f32, lo: vec2f, hi: vec2f, top: f32) -> f32 { return length(vec2f(gBox(q, lo, hi), max(y - top, 0.0))); }
fn gOut(v: vec3f, a: vec3f, b: vec3f) -> f32 { return length(max(max(a - v, v - b), vec3f(0.0))); }
// metres outside the plinth and cutwater of the nearer tower
fn gStone(q: vec2f, y: f32, east: bool) -> f32 {
  let v = vec3f(q.x, y, q.y);
  let c = select(vec3f(-18.8, -62.5, 0.4), vec3f(51.6, -65.0, 71.2), east);
  return min(gOut(v, vec3f(c.x, c.y, -14.6), vec3f(c.z, 0.0, 14.6)), gOut(v, vec3f(c.x + 1.2, c.y, -19.7), vec3f(c.z - 1.2, 0.0, -14.0)));
}
fn gGap(p: vec3f) -> vec3f {
  let q = vec2f(0.9846 * p.x - 0.1749 * p.z, 0.1749 * p.x + 0.9846 * p.z); let y = p.y;
  if (q.x < -90.0 || q.x > 150.0 || q.y < -100.0 || q.y > 130.0) { return vec3f(0.0); }
  let east = q.x > 26.0;
  let sg = select(-1.0, 1.0, east);
  let r = abs(q.x - 26.0);
  // footing envelope: half width in front and behind, seat height
  var hw = 15.5; var back = 20.5; var seat = -57.0;
  if (east) {
    hw = mix(15.5, 13.8, smoothstep(44.0, 49.0, r));
    back = mix(20.5, 13.8, smoothstep(43.0, 50.0, r)) + 0.3 * max(r - 75.0, 0.0);
    seat = -59.5 + 7.5 * gLin(r, 52.0, 82.0) + 3.0 * gLin(r, 90.0, 125.0);
  } else {
    hw = mix(15.5, 6.5, gLin(r, 44.0, 76.0));
    back = mix(20.5, hw + 2.0, smoothstep(43.0, 50.0, r));
    seat = -58.0 + 52.0 * gLin(r, 45.0, 80.0);
  }
  let ex = max(select(-q.y - back, q.y - hw, q.y > 0.0), 0.0);
  let deep = max(seat - 3.0 - y, 0.0);
  // near the towers: clear of the stone itself; further along the line: below the seats
  let st = gStone(q, y, east);
  // on the west side the clearance never grows toward mid-span, so the rock there cannot fold over itself
  let low = length(vec2f(max(abs(q.y + 2.55) - 17.15, 0.0), max(-62.5 - y, 0.0)));
  let near = select(mix(low, st, gLin(r, 26.0, 40.0)), st + 6.0 * gEase(st, 0.0, 4.0) * (1.0 - gLin(r, 22.0, 26.0)), east);
  let clr = min(near, mix(100.0, deep + ex, smoothstep(40.0, 45.0, r)));
  // fixed rock of the two falls; the flat bed of the pool between them may slide sideways
  let fu = min(gKeep(q, y, vec2f(0.0, -61.0), vec2f(64.0, -35.0), -66.0), gKeep(q, y, vec2f(2.0, -36.0), vec2f(61.0, -30.0), -73.0));
  let fd = gKeep(q, y, vec2f(-3.0, 23.0), vec2f(51.0, 48.0), -96.0);
  let wet = gEase(min(fu, fd), 0.5, 13.0);
  let fr = step(0.0, q.y); let bk = 1.0 - fr;
  let mid = gEase(r, 0.0, 15.0);

  // below the seats the inner walls step back as one face
  let along = select(1.0 - smoothstep(18.0, 34.0, q.y), 1.0 - smoothstep(18.0, 40.0, q.y), east) * (1.0 - smoothstep(40.0, 80.0, -q.y));
  // the thin skin of rock on the inner face of the west plinth goes inside the stone
  let tuck = 3.0 * gLin(r, 36.0, 25.6) * (1.0 - smoothstep(11.0, 17.0, q.y)) * (1.0 - smoothstep(12.0, 19.5, -q.y)) * gLin(y, -53.5, -57.0);
  let uw = min(9.5, 9.5 * gEase(clr, 0.0, 11.0) + 0.6 * max(25.6 - r, 0.0) + tuck);
  let und = select(uw, 9.0 * gEase(clr, 0.0, 15.0), east) * gLin(r, 0.0, 22.0) * (1.0 - gEase(r, 34.0, 80.0)) * along;
  // rock that juts out past the face of a plinth is pressed back under it
  let jut = max(25.0 - r, 0.0);
  let nz = select(0.6, 0.5 + 0.5 * gEase(q.y, 0.0, 10.0), east) * (1.0 - smoothstep(24.0, 36.0, q.y)) * (1.0 - smoothstep(20.0, 30.0, -q.y)) * gEase(r, 4.0, 16.0);
  let trim = 0.7 * jut * nz * select(1.0, gEase(st, 0.5, 3.0), east);
  var dropF = 8.0 * gEase(jut, 1.0, 7.0) * nz * saturate((y + 100.0) / 25.0);
  var pushF = 0.0; var backF = 0.0;
  if (!east) {
    // the shoulder in front of the west plinth is drawn back and down
    let sw = fr * (1.0 - smoothstep(55.0, 125.0, q.y)) * (1.0 - smoothstep(46.0, 80.0, r)) * mid;
    let wf = gEase(ex + min(0.5 * deep, ex), 0.0, 14.0) * sw;
    pushF = 4.0 * wf;
    backF = min(5.0, 0.6 * ex) * sw;
    dropF += 0.3 * gSoft(y + 104.0, 10.0) * wf;
  }
  // behind the seats the banks beside the upper fall step aside and settle
  let wb = gEase(ex + min(0.4 * deep, 0.6 * ex), 0.0, 20.0) * bk * (1.0 - smoothstep(50.0, 100.0, -q.y));
  let pushB = 14.0 * gEase(r, 18.0, 38.0) * (1.0 - gEase(r, 60.0, 115.0));
  let hb = gSoft(y + 101.0, 10.0);
  let dropB = 0.63 * hb * 60.0 / (60.0 + hb) * (1.0 - smoothstep(62.0, 105.0, r)) * mid;
  let push = max(max(und, trim), pushF + pushB * wb) * wet;
  let drop = (dropF + dropB * wb) * wet * gEase(y, -99.0, -95.0);
  let bkF = backF * wet;
  return vec3f(0.9846 * sg * push - 0.1749 * bkF, -drop, -0.1749 * sg * push - 0.9846 * bkF);
}
// The coarse ground under the cliff skin spans each wall in long triangles; it steps back whole and stays behind.
fn gTuck(p: vec3f) -> vec3f {
  let q = vec2f(0.9846 * p.x - 0.1749 * p.z, 0.1749 * p.x + 0.9846 * p.z);
  let r = abs(q.x - 26.0);
  if (r > 60.0 || abs(q.y) > 40.0) { return vec3f(0.0); }
  let w = (1.0 - smoothstep(40.0, 60.0, r)) * (1.0 - smoothstep(22.0, 40.0, abs(q.y)));
  return (gGap(vec3f(p.x, min(p.y, -86.0), p.z)) - gGap(p)) * vec3f(w, 0.0, w);
}
fn owGorge(p: vec3f, o: vec3f) -> vec3f {
  let x = p.x; let y = p.y; let z = p.z;
  if (x < -480.0 || x > 700.0 || z < -600.0 || z > 800.0) { return vec3f(0.0); }
  let edge = smoothstep(-480.0, -340.0, x) * (1.0 - smoothstep(500.0, 700.0, x)) * smoothstep(-600.0, -420.0, z) * (1.0 - smoothstep(550.0, 800.0, z));
  let u = z - owTrack(x);
  let dx = x - owAxis(z);
  let ax = abs(dx);
  let sg = select(-1.0, 1.0, dx > 0.0);
  let fd = min(gBox(p.xz, vec2f(-4.0, -62.0), vec2f(56.0, -20.0)), gBox(p.xz, vec2f(4.0, -30.0), vec2f(52.0, 40.0)));
  let falls = gEase(fd, 0.0, 24.0);
  let tun = smoothstep(22.0, 60.0, length(p.xz - vec2f(222.0, -95.0))) * smoothstep(30.0, 80.0, length(p.xz - vec2f(-255.0, 100.0)));
  var hs = mix(7.0, 16.0, smoothstep(-45.0, -20.0, x));
  hs = mix(hs, 14.0, smoothstep(68.0, 80.0, x));
  hs = mix(hs, 9.0, smoothstep(150.0, 195.0, x));
  var hb = mix(15.0, 21.0, smoothstep(-40.0, -20.0, x));
  hb = mix(hb, 15.0, smoothstep(70.0, 85.0, x));
  hb = mix(hb, 22.0, smoothstep(165.0, 185.0, x));
  let e = select(-u - hb, u - hs, u > 0.0);
  // the open span between the towers has no seat
  let span = smoothstep(0.0, 14.0, x) * (1.0 - smoothstep(38.0, 52.0, x));
  let below = max(gSeat(x) - y, 0.0);
  let dist = length(vec2f(max(e, 0.0), below)) + 60.0 * span;
  let keep = falls * tun;
  let F = gF() * keep;
  let B = gB() * keep;
  let front = smoothstep(-12.0, 12.0, u);
  let back = 1.0 - front;
  var d = vec3f(0.0);

  let fl0 = mix(-70.0, -126.0, smoothstep(-50.0, 15.0, z)) - 0.05 * clamp(z - 40.0, 0.0, 300.0);
  let hgt = gSoft(y - fl0, 12.0);

  // ---- rock beside and under the seats sinks into a broader gap
  let gapW = 1.0 - smoothstep(g_gap(), g_gap() + 80.0, ax);
    let near = smoothstep(-200.0, -100.0, z) * (1.0 - smoothstep(160.0, 320.0, z));
  // never stretch the rock under a seat by more than about 1.7x
  let cap = g_cap() * dist;
  // the cliff that carries the west approach keeps its shape
  let cliff = smoothstep(-150.0, -110.0, x) * (1.0 - smoothstep(-30.0, 0.0, x)) * (1.0 - smoothstep(50.0, 130.0, e));
  let sink = min(g_sink() * hgt, cap) * gapW * near;

  let wf = gEase(e, 0.0, g_ramp()) * front;
  let ee = max(e, 0.0);
  // ---- rock below the seats steps outward
  d.x += sg * 14.0 * gEase(ax, 30.0, 80.0) * (1.0 - smoothstep(200.0, 400.0, ax)) * gEase(dist, 0.0, 60.0) * (1.0 - cliff) * front * F;

  // ---- east side
  let eb = smoothstep(100.0, 160.0, x) * (1.0 - smoothstep(320.0, 480.0, x));
  let fle = -125.0 + 0.12 * max(x - 120.0, 0.0);
  let edrop = min(g_bDrop() * gSoft(y - fle, 20.0), g_cap() * ee) * eb * front;
  d.x += g_eOut() * gEase(x, 55.0, 130.0) * (1.0 - smoothstep(320.0, 520.0, x)) * gEase(e, 0.0, g_ramp()) * front * F;

  // ---- lower gorge downstream: the walls step apart as whole masses
  let dn = smoothstep(45.0, 170.0, z);
  let side = smoothstep(15.0, 45.0, ax) * (1.0 - smoothstep(200.0, 420.0, ax));
  let fdrop = g_floor() * (hgt * 80.0 / (80.0 + hgt)) * side * dn * wf;
  d.x += sg * g_out() * gEase(ax, 12.0, 80.0) * (1.0 - smoothstep(300.0, 560.0, ax)) * dn * F;
  d.y -= max(sink * front * (1.0 - cliff), max(edrop, fdrop)) * F;

  // ---- behind the deck
  let ub = gEase(dist, 0.0, 55.0) * back;
  let upz = 1.0 - smoothstep(220.0, 450.0, -u);
  // west of the axis the same push is spread over longer, even ramps, so the slope behind the viaduct shears less
  let west = 1.0 - smoothstep(-80.0, -30.0, dx);
  let ew = -u - 14.0;
  let upr = mix(gEase(ax, 30.0, 150.0) * ub, gLin(ax, 80.0, 300.0) * gLin(ew, 0.0, 110.0) * back, west);
  d.x += sg * g_up() * upr * (1.0 - smoothstep(320.0, 560.0, ax)) * upz * B;
  let hu = gSoft(y + o.y + 68.0 - 0.08 * max(ax - 130.0, 0.0), 15.0);
  let udrop = g_upDrop() * hu * (1.0 - smoothstep(200.0, 340.0, ax)) * ub * upz;
  let kn = smoothstep(-330.0, -210.0, x) * (1.0 - smoothstep(-80.0, -30.0, x)) * (1.0 - smoothstep(240.0, 400.0, -u));
  let hk = gSoft(y + 60.0 - 0.12 * max(-x - 110.0, 0.0), 15.0);
  let wbk = gEase(e, 0.0, 70.0) * back;
  let kdrop = g_knoll() * hk * kn * wbk;
  d.x -= g_kOut() * kn * gLin(ew, 0.0, 200.0) * back * B;
  let cr = smoothstep(90.0, 130.0, x) * (1.0 - smoothstep(320.0, 450.0, x)) * (1.0 - smoothstep(200.0, 320.0, -u));
  let cdrop = g_crag() * gSoft(y + o.y + 40.0, 20.0) * cr * gEase(e, 0.0, 40.0) * back;
  d.y -= max(max(udrop, kdrop), max(cdrop, sink * back)) * B;
  // the spire over the east end comes down to just above the tunnel roof
  let sp = smoothstep(110.0, 150.0, x) * (1.0 - smoothstep(260.0, 340.0, x)) * (1.0 - smoothstep(160.0, 260.0, -u)) * gEase(-u, 14.0, 45.0);
  let spire = g_crag() * gSoft(y + o.y - 14.0, 16.0) * sp * gB();
  d.y = min(d.y, -spire);
  // the rock band in front of the east end keeps its shape: ease the whole field there and let it return slowly
  let band = smoothstep(70.0, 140.0, x) * (1.0 - smoothstep(330.0, 500.0, x)) * smoothstep(0.0, 20.0, u) * (1.0 - smoothstep(110.0, 380.0, u));
  let ease = 0.6 * band * gF();
  d = d * (1.0 - ease) - o * ease;
  return d * edge + gGap(p);
}
`;
