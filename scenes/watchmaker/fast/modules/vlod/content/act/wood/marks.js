export const KIND = { split: 40, drag: 41, crush: 42, worn: 43, joint: 44 };
export const LAYOUT = [
  ['split', 98, 82, 0.03, 60, 6, 1.1, 0.5, 1.0, 0.5, 0, 'a sliver levered out along the grain by a slipped blade'],
  ['drag', 124, -30, 0.1, 60, 6, 1.1, 0.5, 1.1, 0.5, 0, 'a heavy tool pushed aside on its foot'],
  [
    'split',
    222,
    -8,
    3.14 - 0.04,
    74,
    9,
    1.6,
    0.7,
    1.2,
    0.8,
    0,
    'an old split opened along a ring and rounded by handling',
  ],
  ['split', -66, 78, 0.04, 46, 9, 1.8, 0.4, 1.5, 0.3, 0, 'a strip torn out when a clamp slipped'],
  ['joint', -124, 35.1, 0, 104, 10, 3.0, 0.5, 1.4, 0.5, 0, 'a glue joint opened by drying, its arris chipped'],
  ['drag', -112, -62, 0.25, 66, 13, 2.4, 0.55, 1.4, 0.8, 0, 'a vice dragged across the board'],
  ['worn', -190, 152, -0.2, 120, 40, 1.0, 0.8, 1.3, 0.1, 0, 'a patch worn smooth near the front edge'],
];
const g = (x) => (x < 0 ? `(${(+x).toFixed(4)})` : (+x).toFixed(4));
export const rings = (BS) => `
vec3 wdRing(vec2 p){
  vec2 bz=vec2(0); vec4 bp=vec4(0);
  ${BS.map((b, i) => `if(p.y>${g(b.z0 - (i ? 0 : 50))}){ bz=vec2(${g(b.z0)},${g(b.z1)}); bp=vec4(${[b.off, b.dep, b.tilt, b.seed].map(g).join(',')}); }`).join('\n  ')}
  float zc=(bz.x+bz.y)*0.5, sd=bp.w, along=p.x+sd*311.0;
  vec2 yz=vec2((p.y-zc)+bp.x, bp.y+p.x*bp.z);
  float r0=length(yz), r=r0;
  r+=(fb(vec2(along/450.0,r/70.0)+sd,3)-0.5)*10.0+(vn(vec2(along/80.0,r/20.0)+sd)-0.5)*0.8;
  float ring=2.4+1.6*h1(sd);
  float t=r/ring+2.5*n1(r/(ring*8.0)+sd)+0.8*n1(r/(ring*2.5)+sd*3.0);
  return vec3(t,(r-r0)*r0/(yz.x<0.0?min(yz.x,-40.0):max(yz.x,40.0)),sd);
}`;
export const LEAD = `
float sm(float a,float b,float x){ float t=clamp((x-a)/(b-a),0.0,1.0); return t*t*(3.0-2.0*t); }
// straight-edged noise: splits break in facets
float k1(float x){ float i=floor(x); return mix(h1(i),h1(i+1.0),fract(x)); }
void lead(int k,vec2 q,out vec4 o,out float wear){
  o=vec4(0); wear=0.0;
  float L=vB.x, W=vB.y, D=vB.z, sd=vB.w, side=vC.x, age=vC.y, vr=vC.z, lean=vC.w;
  float u=q.x/L*0.5+0.5, soft=mix(0.05,0.35,age), young=1.0-age;
  vec3 R=wdRing(vP); float ri=floor(R.x), fr=fract(R.x), yr=h1(ri+R.z*31.0);
  float hard=smoothstep(0.5+0.2*yr,0.9,fr)*(1.0-smoothstep(0.9,1.0,fr));
  vec2 gq=vec2(vP.x,vP.y+R.y);
  float fib=vn(vec2(gq.x/9.0,gq.y/0.8)+sd), fibL=vn(vec2(gq.x/26.0,gq.y/1.8)+sd*2.0);
  if(k==40){
    //
    //
    float drift=-(R.y-wdRing(vD.xy).y)*(cos(vK.y)<0.0?-1.0:1.0);
    float y=(q.y-clamp(drift,-6.0,6.0)*0.8)*side;
    float stop=0.62+0.26*vr;
    float j1=0.25+0.25*fract(sd*0.37), j2=0.55+0.2*fract(sd*0.71);
    float jog=(sm(j1,j1+0.16,u)-0.4)*W*0.28-(sm(j2,j2+0.14,u))*W*0.16*step(0.4,fract(sd*1.3));
    float wall=-W*0.7+jog+(k1(q.x/20.0+sd)-0.5)*W*0.18;
    //
    float rel=(y-wall)/(2.0*W);
    float rc=clamp(rel,0.0,1.2);
    float bh=k1(rc*3.2+sd*5.0)*0.7+n1(rc*7.0+sd)*0.3;
    // the break runs obliquely back from the wall, in a few uneven tongues
    float end=stop+0.12-0.2*rc+(bh-0.5)*0.12*(1.0-0.6*age);
    float grow=pow(clamp(u/stop,0.0,1.0),0.8);
    float tail=1.0-sm(end-mix(0.05,0.25,age),end,u);
    float rag=(mix(k1(q.x/14.0+sd*3.0),n1(q.x/14.0+sd*3.0),0.5)-0.5)*0.4+(n1(q.x/4.0+sd*5.0)-0.5)*0.12*(1.0-age);
    float wid=max(2.0*W*(0.12+0.88*grow)*(1.0+rag),0.6);
    wid*=sm(-0.02,0.12,u)*0.7+0.3;
    float s=(y-wall)/wid;                        //
    //
    float a=clamp(max(mix(0.12,0.4,1.0-lean),0.9/wid)+soft*0.3,0.1,0.55);
    float wallS=clamp((s+soft*0.3)/(a+soft*0.3),0.0,1.0);
    float fl=clamp((1.0+soft*0.2-s)/(1.0+soft*0.2-a),0.0,1.0);
    float sec=min(wallS,0.72*fl*(1.3-0.3*fl)+0.28*sm(0.55,1.0,fl));
    sec=mix(sec,sm(-0.2,a+0.15,s)*(1.0-sm(a,1.15,s)),age*0.45);
    //
    float ledge=(sm(0.0,0.8,fr)-0.5)*(1.0-sm(0.85,1.0,fr))*0.3*(0.4+yr)*(1.0-age*0.5)+(fib-0.5)*0.12*(1.0-age*0.6);
    float body=pow(grow,0.55)*tail*sm(0.0,0.1,u);
    float dep=D*body*sec*clamp(1.0+ledge*sm(a,a+0.25,s),0.65,1.3);
    //
    float spl=0.0;
    for(int i=0;i<2;i++){
      float fi=float(i), at=0.3+0.4*h1(sd+fi*3.0), ln=0.12+0.2*h1(sd*1.7+fi);
      float t=(stop+0.06-u)/ln;
      float hw=0.16*(1.0-clamp(t,0.0,1.0));
      spl=max(spl,(1.0-sm(hw*0.5,hw+0.02,abs(rel-at-0.08*t)))*step(0.0,t)*step(t,1.0)*step(fi,1.0-age));
    }
    dep*=1.0-0.6*spl*young;
    //
    float hair=(1.0-sm(0.15,0.6+soft,abs(y-wall-0.4)))*sm(-0.35,0.05,u)*(1.0-sm(stop+0.05,1.3,u))*(0.55+0.45*n1(q.x/7.0+sd));
    dep=max(dep,min(D*0.35,0.7)*hair);
    //
    float run=sm(0.5,0.75,n1(q.x/12.0+sd*7.0))*sm(0.3,0.55,u)*tail;
    float lip=sm(0.75,1.0,s)*(1.0-sm(1.0,1.0+2.5/max(wid,1.5),s))*run;
    float lipH=min(D*0.25,0.5)*lip*(0.4+0.6*young);
    float ex=sm(0.08,0.5,sec)*sm(0.1,0.5,body);
    float floorw=1.0-sm(a*0.8,a+0.4,s);
    o=vec4(dep,lipH,ex*(1.0-floorw)*(0.55+0.7*young)*(0.6+0.6*fib-0.3*hard)+spl*0.5*young,max(ex*floorw*(0.45+0.5*age),hair*0.6));
  } else if(k==41){
    //
    float stop=0.84;
    float y=(q.y-(vr-0.5)*W*1.6*(4.0*u*u-4.0*u+0.6))*side;
    float press=pow(clamp(u/stop,0.0,1.0),1.1)*sm(0.0,0.1,u);
    float wid=W*(0.4+0.6*sqrt(press));
    float s=y/wid;
    float over=(u-stop)*2.0*L+s*wid*0.6;
    float cap=1.0-sm(-1.5-soft*8.0,0.8+soft*5.0,over+(fibL-0.5)*2.0);
    float a=-0.55*lean;
    float sec=min(clamp((s+1.0+soft*0.5)/(1.0+a+soft*0.5),0.0,1.0),clamp((1.0+soft*0.3-s)/(1.0+soft*0.3-a-0.1),0.0,1.0));
    //
    float f1=(1.0-sm(0.2,1.6+soft*3.0,abs(y-a*wid)))*sm(-0.1,0.4,u);
    float f2=(1.0-sm(0.1,1.1+soft*3.0,abs(y-0.35*wid)))*sm(0.3,0.6,u)*0.6;
    float f3=(1.0-sm(0.1,0.8+soft*3.0,abs(y-0.8*wid)))*sm(0.15,0.4,u)*(1.0-sm(0.55,0.75,u))*0.5;
    float fur=max(f1,max(f2,f3));
    float stri=vn(vec2(q.x/24.0,y/1.1)+sd);
    float dep=D*cap*(press*sec*(0.8+0.2*stri)+f1*(0.35+0.3*press)*sm(-0.15,0.2,u)+max(f2,f3)*0.3*press);
    float heap=exp(-pow2((over-1.5)/1.6))*(1.0-sm(0.3,1.0,abs(s+0.3)))*(0.5+0.8*fibL);
    float lipH=min(D*0.22,0.4)*heap*(1.0-0.6*age);
    float ex=sm(0.1,0.6,sec)*cap*sm(0.05,0.5,press);
    o=vec4(dep,lipH,max(ex*0.6*(0.5+stri),fur*0.8*cap)*(0.5+0.6*young),ex*(0.15+0.45*age)*(1.0-sm(-0.8,0.0,s)));
  } else if(k==42){
    //
    // The blow lands off centre, so one end is firm and the other ramps out. Laid along the grain.
    float y=q.y*side;
    float t=q.x/L, peak=0.25+0.35*vr;
    float along=t<peak?sm(-1.0,peak,t):1.0-sm(peak,peak+0.35+soft,t);
    along=t<peak?along*along:along;
    float wid=W*(0.55+0.45*along)*(1.0+(fibL-0.5)*0.25);
    float s=y/wid;
    float sec=min(clamp((s+1.0)/(0.55+soft*1.5),0.0,1.0),clamp((1.0-s)/1.3,0.0,1.0));
    sec=mix(sec,1.0-sm(0.0,1.2,abs(s+0.3)),0.3+0.5*age);
    float dep=D*sec*along*(0.9+0.2*fib)*(1.0-0.2*hard);
    float ex=sm(0.2,0.8,sec*along);
    float rim=exp(-pow2((t-peak-0.45)/0.15))*(1.0-sm(0.2,0.9,abs(s)));
    o=vec4(dep,min(D*0.1,0.2)*rim*young,ex*(0.25+0.6*young)*sm(-0.5,0.5,s)*(0.6+0.5*fib),ex*(0.3+0.5*age)*(1.0-sm(-0.6,0.2,s)));
  } else if(k==43){
    //
    vec2 e=q/vec2(L,W);
    float r=length(e)+(fb(e*1.3+sd,3)-0.5)*0.8;
    wear=(1.0-sm(0.1,1.05,r))*clamp(D,0.0,1.0);
  } else if(k==44){
    //
    float y=q.y*side;
    float env=sm(0.0,0.3,u)*(1.0-sm(0.65,1.0,u));
    float gap=(0.25+0.75*env)*(0.7+0.6*n1(q.x/20.0+sd))*W*0.25;
    float groove=(1.0-sm(gap*0.3,gap+0.8+soft*2.0,abs(y)))*env;
    float c0=0.3+0.3*vr, fl=sm(c0-0.3,c0+0.05,u)*(1.0-sm(c0+0.08,c0+0.14+0.1*age,u));
    float fw=W*2.2*fl*(0.85+0.3*k1(q.x/9.0+sd)+(fib-0.5)*0.2);
    float s=y/max(fw,0.1);
    float flake=sm(-0.6,0.0,y)*pow(clamp(1.0-s,0.0,1.0),1.2)*fl*(0.95+0.2*(fr-0.5)+0.15*(fib-0.5));
    float ease=(1.0-sm(0.0,W*1.2,abs(y)))*env*0.12;
    float dep=D*max(max(groove,flake*0.65),ease);
    o=vec4(dep,0.0,sm(0.1,0.5,flake)*(1.0-groove)*(0.35+0.6*young),groove*0.7);
  }
}
`;
export function leaders(stages, blocked, list = LAYOUT) {
  const rows = [],
    kept = [];
  list.forEach(([kind, x, z, an, len, wid, dep, age, gain, vr, side, cause], i) => {
    const cs = Math.cos(an),
      sn = Math.sin(an);
    const hl = len / 2,
      hw = wid / 2;
    if (kind !== 'worn' && [-0.8, -0.4, 0, 0.4, 0.8].some((t) => blocked(x + cs * hl * t, z + sn * hl * t))) return;
    let G = stages[0],
      best = -1;
    for (const s of stages) {
      const v = s.sharp(x, z) / s.rank;
      if (v > best) {
        best = v;
        G = s;
      }
    }
    const across = cs * G.sz - sn * G.sx;
    let sd = across > 0 ? 1 : -1;
    if (side) sd = side * (cs < 0 ? -1 : 1);
    const [tx, tz] = G.toward(x, z),
      seen = (-sn * tx + cs * tz) * sd;
    const lean = seen < 0 ? 0.7 : 1;
    if (kind === 'split' || kind === 'drag')
      dep = Math.min(dep, ((seen < 0 ? 0.36 : 0.45) * wid * G.tanE) / Math.max(Math.abs(across), 0.45));
    const seed = 3.1 + i * 7.37;
    rows.push(
      x,
      z,
      an,
      KIND[kind],
      hl,
      hw,
      dep,
      seed,
      sd,
      age,
      vr,
      lean,
      x,
      z,
      0,
      0,
      gain,
      kind === 'worn' ? 0.5 : 1,
      G.sx,
      G.sz,
    );
    kept.push({ kind, x, z, an, cs, sn, hl, hw, dep, age, cause, shot: G.id });
  });
  return { rows, kept };
}
export function gapTo(m, x, z) {
  const dx = x - m.x,
    dz = z - m.z,
    a = dx * m.cs + dz * m.sn,
    b = -dx * m.sn + dz * m.cs;
  return Math.hypot(Math.max(0, Math.abs(a) - m.hl), Math.max(0, Math.abs(b) - m.hw)) || -1;
}
