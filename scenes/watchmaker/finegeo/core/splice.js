const AT = /gDmSun=mix\(1\.0,R\.w\*1\.01,k\);/;

const ADD = 'gDmSun*=mix(1.0,K.x,k); s.baseColor*=mix(1.0,K.x,0.5*k);';
export function splice(fs) {
  if (typeof fs !== 'string' || fs.indexOf('gDmSun') < 0) return fs;
  return fs.indexOf(ADD) >= 0 ? fs : fs.replace(AT, (m) => m + ADD);
}
