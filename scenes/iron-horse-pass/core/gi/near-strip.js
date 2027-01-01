//
//
//

//
function body(s, name, to) {
  const i = s.indexOf('fn ' + name + '(');
  if (i < 0) return s;
  const a = s.indexOf('{', i);
  let d = 0,
    j = a;
  for (; j < s.length; j++) {
    if (s[j] === '{') d++;
    else if (s[j] === '}' && --d === 0) break;
  }
  return s.slice(0, a) + '{ ' + to + ' }' + s.slice(j + 1);
}

export const STRIP_WGSL = /*wgsl*/ `
// openness handed to the weathering, which still reads how sheltered a face is
var<private> gnOpen: f32 = -1.0;
// shaping that was painted into albedo and now acts on direct sun alone
var<private> gnKey: f32 = 1.0;
// how far the fine cache answers at this point
var<private> gnCov: f32 = 0.0;
// rounding across a timber, which is thinner than a cell of the cache
var<private> gnTilt: vec3f = vec3f(0.0);
var<private> gnPly: f32 = 1.0;
// relief finer than the traced cache: occlusion taken about its mean, so that it moves no light overall
fn gnRelief(o: f32, mean: f32, k: f32) -> f32 { return clamp(1.0 + (o - mean) * k * giU[40].x * select(1.15, 1.0, o > mean), 0.3, 1.4); }
// Relief turns toward or away from the direction the traced light comes from.
// r: irradiance for the detailed normal over that for the broad one.
fn gnTurnW(r: vec3f, w: f32) -> vec3f { return clamp(pow(clamp(r, vec3f(0.5), vec3f(2.0)), vec3f(w)), vec3f(0.45), vec3f(1.7)); }
fn gnContact(o: f32) -> f32 { return mix(1.0, o, giU[40].y); }
fn gnHeld(o: f32) -> f32 { return mix(1.0, o, giU[41].z); }
fn gnSoft(e: f32, lo: f32, hi: f32) -> f32 { let m = select(lo, hi, e > 0.0); let x = e / m; return m * x * inverseSqrt(1.0 + x * x); }
var<private> gnMass: f32 = 1.0;
fn gnMassK(t: f32) -> f32 { return exp2(gnSoft(log2(max(t, 0.05)) * giU[47].y, 1.2, 0.4)); }
fn gnMassA() -> f32 { return gnMassK(gnMass); }
var<private> gnTop: f32 = 1.0;
// Weathering of timber. The painted light paid back what soot, stain and damp took from the albedo; with that
// payback gone these layers are eased, so that aged timber keeps a plausible albedo in sun and shade alike.
var<private> gnNear: f32 = 0.0;
fn gnWear() -> f32 { return mix(giU[48].z, giU[48].x, gnNear); }
fn gnStain(c: vec3f) -> vec3f { return mix(vec3f(1.0), c, gnWear()); }
// dark treated timber is drawn up toward the tone of aged wood; pale timber is left alone
fn gnWood(c: vec3f) -> vec3f { let y = max(dot(c, vec3f(0.3, 0.6, 0.1)), 0.01); return c * clamp(pow(0.22 / y, mix(giU[48].w, giU[48].y, gnNear)), 1.0, 2.4); }
fn gnWeather(ao: f32) -> f32 { return select(ao, gnOpen, gnOpen >= 0.0); }
`;

//
export function strip(code, swap, src) {
  let s = code,
    used = false;
  //
  const has = (t) => {
    const i = s.indexOf(t);
    if (i < 0) return false;
    if (!t.startsWith('fn ')) return true;
    const b = s.indexOf('{', i);
    return !/^\{\s*var\s+zqZ/.test(s.slice(b, b + 16));
  };
  //
  const E = (tag, a, b, need = true) => {
    s = swap(s, a, b, need || (typeof a === 'string' ? s.includes(a) : s.search(a) >= 0) ? 'near.' + tag : undefined);
  };
  const O = (tag, a, b) => {
    if (s.includes(a) && a !== b) s = swap(s, a, b, 'near.' + tag);
  };
  const B = (tag, name, to) => {
    const r = body(s, name, to);
    swap('a', r === s ? 'b' : 'a', 'c', 'near.' + tag);
    s = r;
  };
  //
  if (has('fn bwLook(')) {
    used = true;
    E('bwLook', /let a = lum\(amb\) \/ rf;[\s\S]*?(?=(?:\/\/[^\n]*\n\s*)?let tg = )/, 'let A = amb;\n  ');
    E(
      'bwDeep',
      /let c = \(A \+ D\) \* tg \* gain \* \(1\.0 - [0-9.]+ \* deep\) \* mix\(bwWeather\(p, bn, ao\)/,
      'let c = (A + D) * tg * mix(bwWeather(p, bn, gnWeather(ao))',
    );
  }
  //
  //
  const cover = (s.match(/(?<!fn )lgAmb\(/g) || []).length,
    tufts = (s.match(/lgAmb\(ctr,/g) || []).length;
  if (has('fn lgAmb(') && !(tufts > 0 && tufts === cover)) {
    used = true;
    //
    E(
      'lgAmb',
      /return c \* mix\(vec3f\(1\.0\), vec3f\([^)]*\), [-0-9.]+\) \* mix\(1\.0, [^;]*sky, [-0-9.]+\) \* ([-0-9.]+);/,
      'return c * mix(1.0, clamp(0.6 + 0.6 * sky, 0.6, 1.2), giU[47].x) * $1;',
    );
    E('lgDir', 'groundAmbient(p + bn * 1.0, n, bn)', 'groundAmbient(p + bn * 1.0, bn, bn)', false);
    E('lgDir2', 'let e = mix(m, fieldE(F, n),', 'let e = mix(m, fieldE(F, bn),', false);
    E(
      'lgDeep',
      /lgAmb\((p(?: \+ (?:lift|up))?), n, bn, sky\) \* ao \* \(1\.0 \+ [-0-9.]+(?: \* deepK)?\)/g,
      src.rock.replace('BASE', 'lgAmb($1, n, bn, sky)') + ' * ao',
    );
    E('lgFill', /let fill = [-0-9.]+ \* \(1\.0 - saturate\(sun \* d \* 3\.0\)\)[^;]*;/g, 'let fill = 0.0;', false);
    E('lgTint', / \* mix\(vec3f\(1\.0\), tint, [-0-9.]+ \* \(1\.0 - turf \* 0\.7\)\);/g, ';', false);
    E(
      'lgAo',
      /let ao = mix\(1\.0, mix\(0\.25, 1\.0, i\.a\.x\), [-0-9.]+\);/g,
      'let ao = gnContact(mix(0.25, 1.0, i.a.x)); gnOpen = mix(0.4, 1.0, i.a.x);',
      false,
    );
    E(
      'lmAo',
      /o\.ao = mix\(mix\(1\.0, occ \* sqrt\(occ\) \* resp[^;]*;/g,
      'o.ao = mix(gnRelief(occ * sqrt(occ), 1.0, 1.0), 1.0, turf * 0.5);',
      false,
    );
    if (has('fn clShade('))
      E(
        'clAo',
        /o\.ao = mix\(1\.0, oc \* sqrt\(oc\)[^;]*;/g,
        'o.ao = gnRelief(oc * sqrt(oc), 0.68, 1.6); gnOpen = clamp(oc * 0.6, 0.2, 1.0);',
      );
    if (has('fn fgLight(')) {
      E('fgGrey', /amb = mix\(amb, vec3f\(dot\(amb, vec3f\(0\.3, 0\.55, 0\.15\)\)\)[^;]*;/g, '');
      E('fgFill', /let fill = [-0-9.]+ \* d \* vis[^;]*mjFill[^;]*;/g, 'let fill = 0.0;');
      B('mjAmb', 'mjAmb', 'return a;');
      B('mjFill', 'mjFill', 'return 0.0;');
      E(
        'fgAo',
        /oc \* resp \* [-0-9.]+ \* mix\(0\.6, 1\.0, i\.ao\)/g,
        'gnRelief(oc, 0.85, 1.3) * gnContact(mix(0.6, 1.0, i.ao))' +
          (has('var<private> otT2') ? ' * (1.0 + 0.18 * otW * otT2)' : ''),
      );
      E(
        'fgOpen',
        /(let nn = normalize\(mix\(n, n0, turf \* [0-9.]+\)\);)/g,
        '$1 gnOpen = oc * mix(0.6, 1.0, i.ao);',
        false,
      );
    }
    if (has('fn ldKey(')) {
      B('ldKey', 'ldKey', 'return 1.0;');
      E('ldCav', /\* LD_C \* LD_K/g, '* gnRelief(LD_C, 1.0, 1.0)');
      //
      E(
        'ldTone',
        /return fgLight\((.*)\) \* mix\(1\.0, LD_O, (.*)\);/g,
        'gnMass = mix(1.0, LD_O, $2); return fgLight($1);',
        false,
      );
      E(
        'ldTone2',
        /return (makeOut|thOut)\(clLight\((.*)\) \* mix\(1\.0, LD_O, (.*)\), p, p\);/g,
        'gnMass = mix(1.0, LD_O, $3); return $1(clLight($2), p, p);',
        false,
      );
      E('ldTone3', 'S.alb *= LD_O;', 'gnMass = LD_O;', false);
      E(
        'ldSun',
        /return bwLook\(alb \* (\(amb \+ key \* fill\)|amb), (alb \* [^;]*?), alb, p, n, bn,/g,
        'return bwLook(alb * $1 * gnMassA(), $2 * gnMass, alb, p, n, bn,',
      );
    }
  }
  //
  if (has('var c = flShadeX(Sf, Lt, kn, dOnly, vec4f(AX, cw));')) {
    used = true;
    const lod = has('{ let la = lc * lkey;'),
      nl = has('let NX = flNear('),
      look = has('var LK: FlLook;') && has('var mass = 0.0;'),
      mass = look && has('mass = (i.aux.r * 2.0 - 1.0) * fu.q.y');
    //
    const post = /c \*= (mix\(1\.0, ltn, [^;]*\));/.exec(s),
      pre = s.includes('M.albedo *= ltn;');
    const tone = post ? post[1] : pre ? 'ltn' : '';
    E('flTone', /c \*= mix\(1\.0, ltn, [^;]*\);/g, 'if (fu.b.x > 2.5) { $& }', false);
    E('flTone2', 'M.albedo *= ltn;', 'if (fu.b.x > 2.5) { M.albedo *= ltn; }', false);
    //
    E(
      'flint',
      'var c = flShadeX(Sf, Lt, kn, dOnly, vec4f(AX, cw));',
      `var gnS = Sf;
  if (fu.b.x < 2.5) {
    var gnN = n; var gnG = ${look ? 'flSafe(mix(gn, LK.nb, 0.6), gn)' : 'gn'}; var gnE = 0.0;${
      nl
        ? `
    // Visibility measured per vertex. The two finest radii (0.3 and 1.2 m, or 1 and 3.5 m on far walls) are
    // below what the cache resolves; the third and the openness to the sky overlap it and count for less.
    let gnC = fu.c.z > 0.0;
    let gnV = select(vec3f(0.92, 0.89, 0.84), vec3f(0.97, 0.96, 0.92), gnC);
    let gnD = i.na.xyz - gnV;
    let gnSk = clamp((i.na.w * 2.0 - select(0.9, 0.7, gnC)) * select(1.2, 3.0, gnC), -1.2, 0.5);
    gnE += ((gnD.x * 4.5 + gnD.y * 3.5) * giU[40].x + (gnD.z * 2.5 + gnSk) * giU[47].x) * nw;
    gnN = flSafe(n + (flSafe(i.nb.xyz * 2.0 - 1.0, gn) - gn) * 0.35 * nw, n);`
        : ''
    }${
      look
        ? `
    // contact and recess read off the atlas
    let gnOp = saturate(M.sky) * mix(1.0, saturate(M.cav), 0.5);
    gnE += (log2(max(LK.keyv, 0.25)) * 1.5 + clamp((gnOp - 0.8) * 3.0 * fu.i.w, -1.0, 0.26)) * lk * giU[40].x;`
        : ''
    }${
      mass
        ? `
    if (fu.o.w > 2.5) { gnE += (i.aux.r * 2.0 - 1.0) * fu.q.y * lk * giU[47].x * (1.0 - 0.5 * turf); }`
        : ''
    }
    // fh.k0.z and fh.cal are the host's constants
    var gnI = ${src.flint} * fh.cal.rgb * (fh.k0.z * exp2(gnSoft(gnE, 1.5, 0.7)) * trainOcc(p, b0)${lod ? ' * gnRelief(lc, 1.0, 1.0)' : ''}${tone ? ` * gnMassK(${tone})` : ''});${
      tone
        ? `
    Lt.E *= ${tone};`
        : ''
    }
    // Sky visibility of the atlas against its mean over a few metres: only what is finer than the cache.
    if (fu.a.y > 0.5) {
      let dim = vec2f(textureDimensions(fLit));
      let tx = max(length(dx) + length(dy), 1e-5) / max(length(ux0 * dim) + length(uy0 * dim), 1e-5);
      let lv = max(log2(max(3.0, foot * 6.0) / tx), 1.0);
      let wide = textureSampleLevel(fLit, fS, uv, lv).r * i.lit.r;
      gnI *= gnRelief(lit.r / max(wide, 0.2), 1.0, 1.5);
    }
    Lt.irr = gnI; Lt.bounce = vec3f(0.0); Lt.down = vec3f(0.0);
    Lt.spec = select(gnI, Lt.spec / max(ka, 0.05), mix(M.rough, 0.3, M.wet * 0.8) < 0.5 && !dOnly && fh.k1.x > 0.0);
    // where only the shared caches answer, more of the broad visibility is kept
    gnS.sky = mix(1.0, saturate(M.sky), mix(0.6, giU[40].y, gnCov)); gnS.cav = mix(1.0, saturate(M.cav), 0.8);
    AX = flAmbOf(gnS, Lt, kn); cw = 1.0;
  }
  var c = flShadeX(gnS, Lt, kn, dOnly, vec4f(AX, cw));`,
    );
  }
  //
  if (has('var dgFill')) {
    used = true;
    O(
      'dgAmb',
      'fsAmb(groundAmbient(p, N, N0) * ao',
      'fsAmb(' + src.land + ' * mix(ao, mix(1.0, ao, 0.6), saturate(rockW))',
    );
    E('dgFill', 'if (dgFill > 0.0) {', 'if (giU[40].z > 90.0) {');
    E(
      'dgDeep',
      /o\.ao = mix\(ao, 1\.0, snow\) \* mix\(1\.0, occ, [^;]*deepK\);/g,
      'o.ao = mix(ao, 1.0, snow) * mix(1.0, occ, 0.6);',
    );
    E('bkDeep', / \* \(1\.0 \+ [0-9.]+ \* deepK\)/g, '', false);
    E(
      'bkSky',
      /let skyk = clamp\(1\.0 \+ [^;]*;/g,
      'let gnF = field(p + N0 * 2.0 + vec3f(0.0, 1.0, 0.0)); let skyk = gnTurnW((fieldE(gnF, nn) + 0.004) / (fieldE(gnF, N0) + 0.004), giU[40].w).g;',
      false,
    );
  }
  if (has('fn fsAmb(')) B('fsAmb', 'fsAmb', 'return a;');
  if (has('let A = amb * (1.0 + ')) {
    used = true;
    E(
      'bgStone',
      /let light = select\(A, mix\(vec3f\(lum\(A\)\), A, [0-9.]+\), st\) \* ao \* form/g,
      'let light = fieldE(field(lp), n) * ao',
    );
  }
  //
  if (has('fn woodAge(')) {
    used = true;
    E('waTone', 'var c = tone * detC;', 'gnNear = I.nb; var c = gnWood(tone) * detC;');
    E('waCool', /c \*= mix\(vec3f\(1\.\), vec3f\(\.95, 1\.02, 1\.11\)[^;]*;/, '');
    E('waEnd', 'c = mix(c, o.c, select(.0, 1., isEnd));', 'c = mix(c, gnWood(o.c), select(.0, 1., isEnd));');
    E('waSoot', /(c = mix\(c, vec3f\(\.030[^;]*), (soC \* mix\([^;]*\))\);/, '$1, $2 * gnWear());');
    E('waSootSun', /o\.sh \*= 1\. - (\.35 \* soC \* \(1\. - I\.nb\));/, 'o.sh *= 1. - $1 * gnWear();');
    E(
      'waRun',
      /c = mix\(c, c \* (mix\(vec3f\(\.30[^;]*\)) \+ vec3f\(\.003\), rC\);/,
      'c = mix(c, c * gnStain($1) + vec3f(.003), rC);',
    );
    E('waRust', /(c = mix\(c, vec3f\(\.065[^;]*), ru \* \.5\);/, '$1, ru * .5 * gnWear());');
    E('waAlg', /(c = mix\(c, vec3f\(\.046[^;]*), aC \* \.65\);/, '$1, aC * .65 * gnWear());');
    E(
      'waDamp',
      /c \*= mix\(vec3f\(1\.\), (mix\(vec3f\(\.42[^;]*\)), wC \* \.9\);/,
      'c *= mix(vec3f(1.), gnStain($1), wC * .9);',
    );
  }
  if (has('fn cbWood(')) {
    used = true;
    E('cbDamp', /let zk=(\(1\.-[^;]*);/, 'gnNear=nb;let zk=mix(1.,$1,gnWear());', false);
    E('cbClose', /c\*=1\.-nb\*(\(\.06\+\.18\*u4\*u4\));/, 'c*=1.-nb*$1*gnWear();', false);
    E('cbTop', 's.albedo=alb*top;', 's.albedo=alb*top;gnTop=top;', false);
    E('cbArris', /c\*=(1\.\+rk0\*[^;]*);/g, 'gnKey*=max($1,.2);');
    E('cbBelly', /c\*=(1\.-[0-9.]+\*shelter);/g, 'gnKey*=$1;', false);
    E('cbFar', /alb\*=(\(1\.-[0-9.]*\*con\))\*([^;]*);/g, 'alb*=$1;gnKey*=mix(1.,$2,giU[49].x);');
    E('cbDeep', /alb\*=(mix\(vec3f\(1\.\),mix\(vec3f\([^;]*deep\));/g, 'gnKey*=lum($1);');
    E('cbForm', /alb\*=(clamp\(1\.\+form[^;]*);/g, 'gnKey*=$1;');
    //
    E('cbRound', /(let fk=fv\*[^;]*;)/g, '$1gnTilt=tdir*vn0*.9*clamp(fk*2.,.5,1.);', false);
    E(
      'cbRound2',
      /(let b1=clamp\(pc\/max\(pw\*\.5,\.01\),-1\.,1\.\)\*toward;)/g,
      '$1gnTilt+=tdir*clamp(pc/max(pw*.5,.01),-1.,1.)*.4*pv;',
      false,
    );
    E('cbPly', /(form\+=\(\.15-lay0\*\.9\)\*mix\(1\.,\.6,nb\)\*1\.5;)/g, '$1gnPly=1.+(.3-lay0)*.3;', false);
    //
    E('cbOcc', /let occ=ao\*[^;]*;/g, 'let occ=ao*gnHeld((1.-.35*con)*(1.-cr))*gnPly;gnPly=1.;');
    E('cbSky', /var skyK=occ\*[^;]*;/g, 'var skyK=occ*gnHeld(mix(1.,mix(.5,.65,nb),enc));');
    E('cbLift', 'keyK=wK.x;skyK=wK.y;', 'keyK=mix(keyK,wK.x,giU[49].x)*gnKey;gnKey=1.;');
    E('cbFill', /fillK\*=wK\.z;/g, 'fillK=0.;');
  }
  if (has('fn gsWood(')) {
    used = true;
    E('gsEnc', /alb\*=(mix\(vec3f\(1\.\),vec3f\([^;]*back\));/g, 'gnKey=lum($1);', false);
    E(
      'gsAo',
      /s\.ao=max\(ao\*\(1\.-[0-9.]*\*enc\)[^;]*;g_sh=([^;]*);/g,
      's.ao=max(ao*gnHeld(1.-.35*enc),.05);g_sh=$1*gnKey;gnKey=1.;',
      false,
    );
    E('gsFill', /if \(fillK>\.01&&framed\)/g, 'if (giU[40].z > 90.)', false);
  }
  if (has('fn wkwoodSurf(')) {
    used = true;
    E(
      'wkAo',
      /s\.ao = ao \* mix\(0\.2, 1\.0, joint\) \* mix\(0\.55, 1\.0, P\.g\.y\);/g,
      's.ao = max(ao * mix(0.2, 1.0, joint) * gnHeld(mix(0.55, 1.0, P.g.y)), 0.02);',
    );
    E('wkCage', /s\.albedo \*= (mix\(vec3f\(1\.0\), vec3f\([^)]*\), cg\));/g, 'creaseSh *= lum($1);');
    E(
      'wkCageAo',
      /s\.ao = max\(s\.ao \* \(1\.0 - [0-9.]+ \* cg\), min\(s\.ao, 0\.02\)\);/g,
      's.ao = max(s.ao * gnHeld(1.0 - 0.35 * cg), min(s.ao, 0.02));',
    );
  }
  if (has('wkSurface')) {
    used = true;
    E('wkIron', /s\.ao = 1\.0 - ([0-9.]+) \* cg;/g, 's.ao = gnHeld(1.0 - $1 * cg);', false);
    E('wkIron2', /s\.ao = (0\.45 \+ 0\.55 \* saturate\(P\.g\.y \* 1\.3\));/g, 's.ao = gnHeld($1);', false);
    E('wkIron3', /s\.ao=(select\(1\.,\.5\+\.5\*saturate\(P\.g\.y\*1\.3\),[^;]*);/g, 's.ao=gnHeld($1);', false);
    E('wkIron4', /s\.ao=(select\(\.9,\.6\+\.4\*saturate\(P\.g\.z\),[^;]*);/g, 's.ao=gnHeld($1);', false);
    E('gsStone', /s\.ao=mix\(\.5,1\.,open_\)\*v\.ext2\.y/g, 's.ao=mix(.7,1.,open_)*gnContact(v.ext2.y)', false);
    E('wkStone', 's.ao = ao * v.ext2.y;', 's.ao = max(ao * gnContact(v.ext2.y), 0.02);', false);
    O('wkAmb', 'amb = ambient(i.wpos + G * 0.2, s.normal)', 'amb = ' + src.works);
    //
    O(
      'wkDbg',
      'return makeOut(shadeSurf(owQ, i.wpos, sun, amb) + owX, i.wpos, i.prevWpos);',
      'if (giU[40].z > 1.5) { let dv = select(select(vec3f(owQ.ao * gnTop), owQ.albedo / gnTop, giU[40].z < 3.5), amb, giU[40].z < 2.5); return makeOut(dv, i.wpos, i.prevWpos); } return makeOut(shadeSurf(owQ, i.wpos, sun, amb) + owX, i.wpos, i.prevWpos);',
    );
  }
  if (has('let fk = fillK * awU.a.y;')) {
    used = true;
    E('awAo', 'var ao = i.e.w;', 'var ao = select(mix(1.0, i.e.w, 0.3), i.e.w, m == 6u);');
    O('awAmb', 'var amb = fieldE(F, s.n) * occ;', 'var amb = ' + src.ascent + ' * occ;');
    E('awFill', /amb = amb \* \(1\.0 \+ [0-9.]+ \* fk\)[^;]*;/g, 'if (m == 6u) { $& }');
    E('awBounce', /col \+= s\.albedo \* frame\.sunE\.rgb \* vec3f\([^)]*\) \* awU\.a\.w[^;]*;/g, 'if (m == 6u) { $& }');
  }
  return used ? s + STRIP_WGSL : s;
}
