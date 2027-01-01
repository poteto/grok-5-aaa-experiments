export const strip = (s) => s.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, (c) => c.replace(/[^\n]/g, ' '));

export function close(s, i) {
  const o = s[i],
    c = o === '(' ? ')' : o === '{' ? '}' : ']';
  let d = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === o) d++;
    else if (s[k] === c && --d === 0) return k;
  }
  return -1;
}
export function open(s, i) {
  const c = s[i],
    o = c === ')' ? '(' : c === '}' ? '{' : '[';
  let d = 0;
  for (let k = i; k >= 0; k--) {
    if (s[k] === c) d++;
    else if (s[k] === o && --d === 0) return k;
  }
  return -1;
}
export const need = (c, why) => {
  if (!c) throw new Error(why);
  return c;
};
