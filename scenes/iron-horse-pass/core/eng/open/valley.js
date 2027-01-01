//
//
//
//
//
//
export const K = [1.3, 1.3];
export const WGSL = /*wgsl*/ `
// The approach valley's own frame: l runs up the valley from behind the viaduct, c across it (c > 0 to the north).
fn owValleyOwn(p: vec3f, o: vec3f) -> vec3f {
  let free = owFree(p);
  if (free <= 0.0 || p.x > 200.0 || p.z > 900.0) { return vec3f(0.0); }
  let k0 = owValleyK0(); let k1 = owValleyK1();
  let D = vec2f(-0.92, -0.39); let N = vec2f(0.39, -0.92);
  let q = p.xz - vec2f(-150.0, 10.0);
  let l = dot(q, D); let c = dot(q, N);
  let L = max(l, 0.0);
  // where the built axis and floor run
  let bend = 150.0 * sin(min(L, 1350.0) / 1350.0 * 3.14159) - 0.32 * max(L - 1350.0, 0.0);
  let fl = -30.0 + 28.0 * smoothstep(0.0, 250.0, L) + 0.145 * max(L - 300.0, 0.0);
  let v = c - bend; let av = abs(v);
  let behind = smoothstep(-20.0 - 1.5 * max(-520.0 - p.x, 0.0), 60.0, owTrack(p.x) - p.z + 0.5 * max(-520.0 - p.x, 0.0));
  let w = smoothstep(0.0, 120.0, free) * behind * smoothstep(-40.0, 120.0, l) * (1.0 - smoothstep(1500.0, 2600.0, l));
  let inner = 1.0 - smoothstep(250.0 + 0.15 * L, 650.0 + 0.25 * L, av);
  let outer = 1.0 - smoothstep(500.0, 1300.0, av);

  // the floor climbs less toward the head of the valley
  let climb = max(fl, 0.0);
  var dy = -0.6 * climb * smoothstep(fl - 120.0, fl, p.y) * mix(0.45, 1.0, inner);
  // spurs that interlock across the floor sink; the outer flanks keep their height and run on as long slopes
  let rel = max(p.y - fl - 4.0, 0.0);
  let have = max(-o.y, 0.0);
  let want = 0.85 * rel * inner * smoothstep(40.0, 200.0, l);
  dy -= max(want - 0.5 * have, 0.0);
  // the wooded spur on the north side of the mouth settles into the floor
  let spur = owBlob(p.xz, vec2f(-235.0, -215.0), vec2f(110.0, 130.0)) + 0.7 * owBlob(p.xz, vec2f(-400.0, -420.0), vec2f(130.0, 120.0));
  dy -= 0.9 * max(p.y - fl + 14.0, 0.0) * min(spur, 1.0) * 0.6;
  // ground just behind the viaduct opens downward and away
  let mouth = owBlob(p.xz, vec2f(-190.0, -40.0), vec2f(90.0, 70.0));
  dy -= 8.0 * mouth * smoothstep(-45.0, -5.0, p.y);
  dy *= k0 * w * outer;
  // never sink relief below the flattened floor, so heights keep their order
  dy = max(dy, min(0.0, -(0.8 * climb * w * outer) - max(0.85 * rel + 12.0 - have, 0.0)));

  // spread about the built axis, sooner than the shared field does
  let s = 0.7 * owRamp(av - 10.0, 60.0, 240.0) * sign(v) * (1.0 - smoothstep(700.0, 1600.0, l));
  // the upper valley swings gently north, off the line it was drawn along
  let sw = 110.0 * smoothstep(250.0, 1300.0, l);
  let h = N * ((s + sw) * k1 * w * outer) + D * (0.12 * owRamp(l - 40.0, 100.0, 500.0) * k1 * w * outer);
  return vec3f(h.x, dy, h.y);
}
// Under the west half of the stone viaduct the gorge field's push in front of the line opens holes between rock
// and ground, so it is held back there and fades in again toward the trestle.
fn owValley(p: vec3f, o: vec3f) -> vec3f {
  var d = owValleyOwn(p, o);
  if (p.x < -70.0 && p.x > -480.0 && p.z < 400.0) {
    let u = p.z - owTrack(p.x);
    let hold = (1.0 - smoothstep(-150.0, -70.0, p.x)) * smoothstep(-12.0, 12.0, u) * (1.0 - smoothstep(150.0, 260.0, u));
    if (hold > 0.0) { d -= hold * owGorge(p, o + d); }
  }
  return d;
}`;
