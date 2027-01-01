export const carPre = (o) =>
  !o.has(7)
    ? ''
    : `
  if ((i.bi.y == 2u || i.bi.y == 7u) && mid == 7u && i.vp.y < 1.25 && i.vp.y > 0.85 && abs(i.vp.z) > 1.3) {
    let p = i.vp; let x = p.x + select(0.0, 31.0, p.z < 0.0); let y = (p.y - 0.91) / 0.29;
    let fine = 1.0 - smoothstep(0.01, 0.05, px);
    let big = noise3(vec3f(x * 0.21, y * 0.3, 0.17)); let mid_ = noise3(vec3f(x * 0.9, y * 0.8, 0.52));
    let grain = noise3(vec3f(x * 0.35, p.y * 14.0, 0.71)); let spk = noise3(vec3f(x * 6.0, p.y * 9.0, 0.33));
    var c = s.albedo * (0.8 + 0.4 * big.x);
    // paint worn through to grey timber along the grain, most at the arrises
    let arris = 1.0 - smoothstep(0.0, 0.3, min(y, 1.0 - y));
    let wear = smoothstep(0.55, 0.7, grain.x * 0.6 + mid_.y * 0.25 + big.y * 0.2 + arris * 0.14 - 0.02);
    c = mix(c, vec3f(0.11, 0.095, 0.08) * (0.7 + 0.6 * grain.z), wear * mix(0.35, 0.6, fine));
    // rust and grime running down from the stake pockets and bolt rows
    let sx = (p.x + 11.74) / 2.096; let sd = (sx - round(sx)) * 2.096;
    let pocket = (1.0 - smoothstep(0.08, 0.3, abs(sd) + (mid_.z - 0.5) * 0.25)) * step(-12.1, p.x) * step(p.x, -0.9);
    let col = floor(x / 0.42); let hs = rlHash(vec2f(col, 3.0)); let fx = (fract(x / 0.42) - 0.5) * 0.42;
    let run = step(0.4, hs) * (1.0 - smoothstep(0.01, 0.05 + (1.0 - y) * 0.06, abs(fx))) * smoothstep(0.95, 0.6, y) * (0.4 + 0.6 * hs);
    c = mix(c, vec3f(0.07, 0.036, 0.02), saturate(pocket * 0.6 + run * 0.7 * mix(0.4, 1.0, fine)));
    // road dirt from below and soot under the deck lip
    let dirt = saturate((1.0 - smoothstep(0.0, 0.6, y + (mid_.w - 0.5) * 0.5)) * 0.65 + smoothstep(0.55, 0.75, spk.x) * 0.25 * fine);
    c = mix(c, vec3f(0.06, 0.05, 0.042), dirt);
    c *= 1.0 - 0.35 * smoothstep(0.8, 1.0, y);
    s.albedo = c; s.rough = max(s.rough, 0.8); s.f0 *= 0.7;
  }`;
