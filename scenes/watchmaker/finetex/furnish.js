const BINDING = 9,
  IN = 1024,
  GUT = 32,
  CELL = IN + 2 * GUT,
  COLS = 2,
  ROWS = 2,
  AW = CELL * COLS,
  AH = CELL * ROWS;

const SPAN = [1600, 360, 400, 360];

const DRIFT = [
  [1.0, 6.8, 0],
  [0.8, 7, 0.8],
  [0.9, 6.5, 0.9],
  [0.9, 6.5, 0.9],
];

const GL = {};
if (typeof WebGL2RenderingContext === 'function') {
  const P = WebGL2RenderingContext.prototype;
  for (const k of [
    'getUniformBlockIndex',
    'uniformBlockBinding',
    'createBuffer',
    'bindBuffer',
    'bufferData',
    'bufferSubData',
    'bindBufferBase',
  ])
    GL[k] = P[k];
}
const call = (gl, k, ...a) => (GL[k] || gl[k]).apply(gl, a);
const NROW = 8;
const ctxs = new WeakMap();
function shared(gl) {
  let c = ctxs.get(gl);
  if (!c) {
    const ubo = call(gl, 'createBuffer');
    call(gl, 'bindBuffer', 0x8a11, ubo);
    call(gl, 'bufferData', 0x8a11, new Float32Array(NROW * 4), 0x88e8);
    call(gl, 'bindBuffer', 0x8a11, null);
    call(gl, 'bindBufferBase', 0x8a11, BINDING, ubo);
    c = { ubo, cfg: new Float32Array(NROW * 4) };
    ctxs.set(gl, c);
  }
  return c;
}

const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n';
const VS =
  HEAD +
  'void main(){ vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2)); gl_Position=vec4(p*2.0-1.0,0.0,1.0); }';

const SVS =
  HEAD +
  `
layout(location=0) in vec4 iA; layout(location=1) in vec4 iB; layout(location=2) in vec4 iC; layout(location=3) in vec4 iD;
out vec2 vQ; flat out vec4 vB; flat out vec4 vC; flat out vec4 vD; flat out int vK;
void main(){
  vec2 c=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.0-1.0;
  float s=sin(iA.z), k=cos(iA.z); vec2 l=c*iB.xy;
  vQ=c; vB=iB; vC=iC; vD=iD; vK=int(iA.w+0.5);
  gl_Position=vec4((iA.xy+vec2(l.x*k-l.y*s,l.x*s+l.y*k))*2.0-1.0,0.0,1.0);
}`;
const SFS =
  HEAD +
  `
in vec2 vQ; flat in vec4 vB; flat in vec4 vC; flat in vec4 vD; flat in int vK;
out vec4 o;
float h1(float x){ uint n=uint(int(x)+65536)*747796405u+2891336453u; n=((n>>((n>>28u)+4u))^n)*277803737u; n^=n>>22u; return float(n&0xFFFFu)/65535.0; }
float n1(float x){ float i=floor(x),f=x-i; return mix(h1(i),h1(i+1.0),f*f*(3.0-2.0*f)); }
float g(float x,float w){ x/=w; return exp(-x*x); }
float ss(float a,float b,float x){ return smoothstep(a,b,x); }
void main(){
  vec2 q=vQ; float sd=vB.z*997.0, cov=vB.w; vec3 v=vec3(0); float a=0.0;
  if(vK==0){ //
    float r=dot(q,q); v=vC.xyz*max(exp(-r*3.5)-0.03,0.0);
  } else if(vK==1){ //
    float bend=vC.w, W=vD.x, t=q.x;
    float wob=(n1(t*5.0+sd)-0.5)*0.12+(n1(t*17.0+sd+9.0)-0.5)*0.05;
    float u=(q.y-bend*(0.5-t*t))/W+wob;
    float along=ss(-1.0,-0.55,t)*(1.0-ss(0.75,0.95,t+(n1(u*3.0+sd)-0.5)*0.15));
    float body=ss(-1.0,-0.55,u)*(1.0-ss(0.78,0.86,u))*along;
    //
    float run=ss(0.42,0.55,n1(t*3.0+sd*1.3))*(1.0-ss(0.55,0.8,abs(t-0.15)));
    float lip=g(u-0.78,0.1)*run, lee=g(u-0.98,0.12)*run;
    float drag=(n1(u*4.0+sd*1.7)-0.5)*vD.y;
    a=body*cov;
    v=vec3((vC.x+drag)*a+lip*vD.z-lee*vD.z, vC.y*a+lip*0.4, vC.z*a);
  } else if(vK==2){ //
    float t=q.x, env=1.0-t*t; env*=env;
    float u=(q.y-vC.w*(t*t-0.3))/(vD.x*(0.55+0.45*env));
    float r=g(u,1.0), d=g(u-1.8,vD.y);
    v=vec3(vC.x*(r*0.6-d*vD.z),vC.y*(r-d*0.6),vC.z*(r*0.6-d*vD.z))*env;
  } else if(vK==3){ //
    float t=q.x, y=q.y-(n1(t*4.0+sd)-0.5)*vD.y;
    float e=vC.w>0.0?sqrt(max(1.0-t*t,0.0)):1.0;
    float m=(1.0-ss(0.35,1.0,abs(y)/max(mix(1.0,e,max(vC.w,0.0)),0.05)))*(vC.w!=0.0?1.0:1.0-ss(0.8,1.0,abs(t)));
    if(vD.x>0.0) m*=ss(-0.2,0.4,sin(t*vD.x*3.1416));
    v=vC.xyz*m;
  } else if(vK==4){ //
    float br=n1(q.y*vC.w+sd), br2=n1(q.y*vC.w*2.3+sd+40.0);
    float m=ss(-1.0,-0.6,q.x)*(1.0-ss(0.1+0.6*br,1.0,q.x))*(1.0-ss(0.5,1.0,abs(q.y)+(br-0.5)*0.3));
    v=vC.xyz*m+vec3(vD.x,vD.y,0.0)*((br-0.5)+(br2-0.5)*0.5)*m;
  } else if(vK==5){ //
    vec2 e=abs(q*vB.xy)-vB.xy*0.7; float d=(length(max(e,0.0))+min(max(e.x,e.y),0.0))/vB.y-0.12;
    float an=atan(q.y,q.x); d+=(sin(an*3.0+sd)*0.06+sin(an*7.0+sd*2.0)*0.03+sin(an*17.0+sd)*0.012)*vC.w;
    a=(1.0-ss(-0.03,0.03,d))*cov;
    v=vC.xyz*a; v.x+=g(d+0.07,0.05)*vD.x-g(d-0.03,0.04)*vD.x*1.3;
  } else if(vK==6){ //
    float e=1.0-ss(0.3,1.0,abs(q.x)), y=q.y;
    float fall=max(1.0-abs(y),0.0); fall*=fall;
    float ln=g(y,vC.w), hi=g(y-vC.w*2.2,vC.w*1.3);
    float f=sign(y)*fall*vD.x-ln+hi*0.7;
    v=vec3(vC.x*f,vC.y*(1.0-abs(y))*vD.y,vC.z*f)*e;
  } else if(vK==7){ //
    vec2 p=(q*0.5+0.5)*vC.w, c=floor(p), f=fract(p)-0.5;
    float ov=mod(c.x+c.y,2.0);
    float cell=(1.0-4.0*f.x*f.x)*(1.0-4.0*f.y*f.y)-0.44;
    float yr=h1(ov>0.5?c.x*7.0+floor(c.y/6.0)*131.0:c.y*11.0+floor(c.x/6.0)*173.0+5000.0)-0.5;
    float w=cell*0.8+yr*vD.x;
    v=vC.xyz*w;
  } else if(vK==8){ //
    float x=(q.x*0.5+0.5)*vC.w+sin(q.y*3.1416*2.0+sd)*vD.z, i=mod(floor(x),vC.w), f=fract(x);
    float r=h1(i+sd)-0.5, r2=h1(floor(i/vD.x)+sd+300.0)-0.5;
    float gr=g(f-0.5,0.5)-0.6, edge=g(min(f,1.0-f),0.12);
    v=vC.xyz*(r+r2*0.9+(gr*0.8-edge)*vD.y);
  } else if(vK==10){ //
    vec2 w=q*0.5+0.5, p=w*vC.w, c=floor(p); float d1=9.0, d2=9.0, id=0.0;
    for(int j=-1;j<=1;j++) for(int i=-1;i<=1;i++){
      vec2 n=c+vec2(i,j), m=mod(n,vC.w); float h=m.x*57.0+m.y*113.0+sd;
      vec2 r=n+0.15+0.7*vec2(h1(h),h1(h+7.0))-p; float d=dot(r,r);
      if(d<d1){ d2=d1; d1=d; id=h1(h+3.0); } else if(d<d2) d2=d;
    }
    float e=ss(0.0,0.45,sqrt(d2)-sqrt(d1));
    float zone=0.5+0.5*sin(w.x*12.566+sin(w.y*6.283)*1.5)*sin(w.y*12.566+1.0);
    v=vC.xyz*((e-0.6)*1.4+(id-0.5)*0.5)*mix(1.0,0.25+1.3*zone,vD.x);
  } else { //
    vec2 e=abs(q); float m=(1.0-clamp((e.x-vC.w)/max(1.0-vC.w,0.01),0.0,1.0))*(1.0-ss(vD.x,1.0,e.y));
    v=vC.xyz*m;
  }
  o=vec4(v,a);
}`;

function rng(s) {
  let a = s >>> 0;
  const f = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  f.r = (x, y) => x + (y - x) * f();
  f.g = () => (f() + f() + f() - 1.5) * 1.4;
  f.s = () => (f() < 0.5 ? -1 : 1);
  return f;
}
const SOFT = 0,
  ARC = 1,
  CREASE = 2,
  LINE = 3,
  BRUSH = 4,
  PATCH = 5,
  FOLD = 6,
  WEAVE = 7,
  BANDS = 8,
  BAR = 9,
  PEBBLE = 10;

function sheet(span, seed) {
  const R = rng(seed),
    d = [],
    sh = { both: 0 };
  const add = (k, x, y, ang, hl, hw, c, p = [], cov = 0) => {
    if (sh.both) c = [c[0], c[1], (c[2] || 0) + (c[0] || 0) * sh.both, c[3]];
    const X = (((x / span) % 1) + 1) % 1,
      Y = (((y / span) % 1) + 1) % 1,
      L = hl / span,
      W = hw / span,
      s = R();
    const cs = Math.abs(Math.cos(ang)),
      sn = Math.abs(Math.sin(ang)),
      ex = L * cs + W * sn,
      ey = L * sn + W * cs;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        if (k === LINE || k === BAR) {
          if ((i && ex > 0.499) || (j && ey > 0.499)) continue;
        }
        const u = X + i,
          v = Y + j;
        if (u + ex < 0 || u - ex > 1 || v + ey < 0 || v - ey > 1) continue;
        d.push(
          u,
          v,
          ang,
          k,
          L,
          W,
          s,
          cov,
          c[0] || 0,
          c[1] || 0,
          c[2] || 0,
          c[3] || 0,
          p[0] || 0,
          p[1] || 0,
          p[2] || 0,
          0,
        );
      }
  };
  const all = (k, ang, c, p) =>
    d.push(0.5, 0.5, ang, k, 0.5, 0.5, R(), 0, c[0], c[1], c[2], c[3], p[0] || 0, p[1] || 0, p[2] || 0, 0);
  const crease = (x, y, ang, L, w, tone, hgt, bend = 0, aux = 0, dark = 1) => {
    const H = w * 4.5 + Math.abs(bend);
    add(CREASE, x, y, ang, L, H, [tone, hgt, aux, bend / H], [w / H, 1.0, dark]);
  };
  const arc = (x, y, ang, L, w, bend, tone, hgt, drag, lip, cov) => {
    const H = w * 1.5 + Math.abs(bend) * 0.6;
    add(ARC, x, y, ang, L, H, [tone, hgt, 0, bend / H], [w / H, drag, lip], cov);
  };
  const line = (x, y, ang, L, w, c, taper = 1, p = []) =>
    add(LINE, x, y, ang, L, w, [c[0], c[1] || 0, c[2] || 0, taper], p);
  const P = () => R() * span;
  return Object.assign(sh, { R, d, add, all, crease, arc, line, P, S: span });
}
const Q = Math.PI / 2;

function plasterSheet() {
  const s = sheet(SPAN[0], 11),
    { R, P, S } = s;
  for (let i = 0; i < 26; i++) s.add(SOFT, P(), P(), R() * 3, R.r(150, 320), R.r(120, 260), [0, 0, R.g() * 1.2]);
  for (let gI = 0; gI < 14; gI++) {
    const cx = P(),
      cy = P(),
      a0 = R() * 6.3,
      k = R.r(0.5, 1);
    for (let i = 0; i < 8; i++)
      s.add(
        BRUSH,
        cx + R.g() * 120,
        cy + R.g() * 120,
        a0 + (i % 2 ? 1.4 : 0) + R.g() * 0.5,
        R.r(60, 100),
        R.r(40, 60),
        [R.g() * 0.2 * k, 0, 0, 2.2],
        [0.2 * k, 0],
      );
  }
  for (let gy = 0; gy < 5; gy++)
    for (let gx = 0; gx < 5; gx++) {
      if ((gx + gy * 3) % 5 === 1) continue;
      const ax = ((gx + R.r(0.25, 0.75)) * S) / 5,
        ay = ((gy + R.r(0.25, 0.75)) * S) / 5,
        n = 7 + Math.floor(R() * 5),
        base = R() * 6.3,
        k = R.r(0.7, 1);
      for (let i = 0; i < n; i++) {
        const L = R.r(80, 140),
          w = R.r(40, 65);
        s.arc(
          ax + R.g() * 90,
          ay + R.g() * 90,
          base + i * 2.4 + R.g() * 0.6,
          L,
          w,
          L * R.r(0.05, 0.14),
          (i % 2 ? 1 : -1) * R.r(0.3, 0.7) * k,
          R.g() * 0.15 * k,
          0.15,
          R.r(0.65, 1.0) * k,
          0.85,
        );
      }
    }
  [
    [0.36, 0.36, 1],
    [0.8, 0.45, -1],
    [0.3, 0.9, 1],
  ].forEach(([x, y, sg]) =>
    s.add(PATCH, x * S, y * S, R.g() * 0.3, R.r(110, 160), R.r(80, 110), [0.25 * sg, 0.1, sg * 0.5, 1.6], [0.3], 0.8),
  );
  const crack = (x, y, a, len, w, depth) => {
    let run = 0;
    const a0 = a;
    while (run < len) {
      const st = R.r(14, 30);
      a += (a0 - a) * 0.3 + R.g() * 0.4;
      const nx = x + Math.cos(a) * st,
        ny = y + Math.sin(a) * st,
        k = 1 - 0.7 * (run / len);
      s.line((x + nx) / 2, (y + ny) / 2, a, st * 0.68, w * k + 1.2, [-1.5 * (0.5 + 0.5 * k), -0.5], 0);
      if (!depth && run > len * 0.3 && R() < 0.08) crack(nx, ny, a + R.s() * R.r(0.6, 1.1), len * 0.3, w * 0.7, 1);
      x = nx;
      y = ny;
      run += st;
    }
  };
  crack(0.55 * S, 0.02 * S, 1.3, 420, 3.2, 0);
  crack(0.05 * S, 0.5 * S, 0.5, 380, 3, 0);
  crack(0.97 * S, 0.95 * S, -2.2, 300, 2.6, 0);
  for (let gI = 0; gI < 8; gI++) {
    const cx = P(),
      cy = P();
    for (let i = 0; i < 10; i++) {
      const r = R.r(3, 6);
      s.add(SOFT, cx + R.g() * 70, cy + R.g() * 70, 0, r, r, [-0.9, -0.5, 0]);
    }
  }
  return s.d;
}

function clothSheet() {
  const s = sheet(SPAN[1], 21),
    { R, P, S } = s;
  s.all(WEAVE, 0, [0.3, 0.08, 0.3, 40], [1.4]);
  for (let i = 0; i < 24; i++) s.line(P(), S / 2, Q, S / 2, R.r(3, 7), [R.g() * 0.5, 0.05], -1);
  for (let i = 0; i < 140; i++) s.line(P(), P(), Q + R.g() * 0.15, R.r(10, 26), R.r(2.5, 4), [R.g() * 0.5, 0.05]);
  for (let gI = 0; gI < 14; gI++) {
    const vert = gI % 2 === 0,
      c = P(),
      along = P();
    for (let i = 0; i < 9; i++) {
      const o = c + R.g() * 16,
        l = along + R.g() * 60,
        t = (R() < 0.6 ? 1 : -0.8) * R.r(0.6, 1.1);
      s.line(vert ? o : l, vert ? l : o, vert ? Q : 0, R.r(18, 50), R.r(2.2, 3.6), [0, 0, t]);
    }
  }
  for (let i = 0; i < 60; i++) s.line(P(), P(), R() < 0.5 ? 0 : Q, R.r(12, 35), 2.5, [0, 0, R.g() * 0.6]);
  s.both = 0.8;
  for (let i = 0; i < 12; i++)
    s.crease(
      (((i % 6) + R.r(0.2, 0.8)) * S) / 6,
      ((Math.floor(i / 6) + R()) * S) / 2,
      Q + R.g() * 0.12,
      R.r(80, 130),
      R.r(9, 14),
      R.r(0.8, 1.1),
      1.3,
      R.g() * 6,
      0,
    );
  for (let gI = 0; gI < 3; gI++) {
    const cx = P(),
      cy = P(),
      a = Q + R.s() * R.r(0.35, 0.6);
    for (let i = 0; i < 3; i++)
      s.crease(
        cx + Math.cos(a + Q) * i * 24 + R.g() * 6,
        cy + Math.sin(a + Q) * i * 24 + R.g() * 6,
        a + R.g() * 0.1,
        R.r(30, 50),
        R.r(5, 7),
        R.r(0.5, 0.8),
        0.8,
        R.g() * 5,
      );
  }
  const x = 0.37 * S;
  s.line(x, S / 2, Q, S / 2, 3.2, [-1.6, -1.0], -1);
  s.add(BAR, x + 9, S / 2, Q, S / 2, 7, [0.4, 0.6, 0, 2.0], [0.5, 0]);
  s.line(x + 9, S / 2, Q, S / 2, 2.4, [1.3, 0.3], -1, [30]);
  for (let i = 0; i < 14; i++) s.crease(x + R.g() * 4, (i / 14) * S + R.g() * 5, R.g() * 0.2, R.r(14, 24), 4, 0.4, 0.4);
  return s.d;
}

function leatherSheet() {
  const s = sheet(SPAN[2], 41),
    { R, P, S } = s;
  for (let i = 0; i < 36; i++) {
    const t = i % 2 ? 1 : -1;
    s.add(SOFT, P(), P(), R.g() * 0.5, R.r(35, 70), R.r(22, 45), [t * 0.7, 0.15]);
  }
  s.all(PEBBLE, 0, [0.12, 0.12, 0, 64], [0.9]);
  for (let gI = 0; gI < 9; gI++) {
    const cx = (((gI % 3) + R()) * S) / 3,
      cy = ((Math.floor(gI / 3) + R()) * S) / 3,
      a = R.g() * 0.3;
    for (let i = 0; i < 3; i++)
      s.crease(
        cx + R.g() * 15,
        cy + i * 18,
        a + R.g() * 0.12,
        R.r(40, 75),
        R.r(5, 7),
        R.r(0.7, 1.0),
        0.9,
        R.g() * 6,
        0,
        1.0,
      );
  }
  for (let gI = 0; gI < 6; gI++) {
    const cx = P(),
      cy = P(),
      a = R.g() * 0.3;
    for (let i = 0; i < 5; i++)
      s.line(cx + R.g() * 15, cy + R.g() * 8, a + R.g() * 0.12, R.r(8, 22), R.r(1.8, 3), [R.r(0.4, 0.7), -0.1]);
  }
  return s.d.concat(metalMarks());
}

function metalMarks() {
  const s = sheet(SPAN[2], 51),
    { R, P, S } = s;
  s.all(BANDS, 0, [0, 0, 0.6, 10], [3, 0.35, 0]);
  for (let i = 0; i < 5; i++) {
    const x = ((i + R()) * S) / 5;
    for (let j = 0; j < 4; j++) s.line(x + j * 8, S / 2, Q, S / 2, 2.6, [0, 0, j % 2 ? 0.45 : -0.45], -1);
  }
  for (let i = 0; i < 24; i++) {
    const t = i % 2 ? -1 : 1;
    s.add(SOFT, P(), P(), Q + R.g() * 0.4, R.r(25, 55), R.r(15, 30), [0, 0, t * 0.7]);
  }
  for (let i = 0; i < 30; i++) s.line(P(), P(), Q + R.g() * 0.15, R.r(10, 30), R.r(2, 3), [0, 0, R.r(0.5, 0.9)]);
  return s.d;
}

function castSheet() {
  const s = sheet(SPAN[3], 71),
    { R, P, S } = s;
  for (let i = 0; i < 46; i++)
    s.add(BAR, P(), P(), R.g() * 0.04, R.r(40, 100), R.r(7, 15), [(i % 2 ? 1 : -1) * R.r(0.4, 1), 0.3, 0, 0.6], [0.5]);
  for (let gI = 0; gI < 12; gI++) {
    const cx = P(),
      cy = P();
    for (let i = 0; i < 50; i++) {
      const r = R.r(3, 6),
        t = R.g();
      s.add(SOFT, cx + R.g() * 28, cy + R.g() * 28, 0, r, r, [t * 0.9, t * 0.6, 0]);
    }
  }
  for (let gI = 0; gI < 14; gI++) {
    const cx = P(),
      cy = P();
    for (let i = 0; i < 4; i++)
      s.add(BAR, cx + R.g() * 14, cy + R.g() * 10, R() * 3, R.r(4, 10), R.r(3, 6), [1.6, -0.4, 0, 0.6], [0.6]);
  }
  for (let i = 0; i < 4; i++)
    s.add(FOLD, P(), ((i + R.r(0.25, 0.75)) * S) / 4, 0, S * 0.28, 36, [0, 0, 1.2, 0.09], [0.4, 0]);
  for (let gI = 0; gI < 7; gI++) {
    const y = ((gI + 0.5) * S) / 7 + R.g() * 8,
      x = P(),
      L = R.r(60, 120);
    for (let j = 0; j < 3; j++) s.line(x + R.g() * 15, y + j * 9, 0, L * R.r(0.7, 1), 2.4, [0, 0, j % 2 ? 0.6 : -0.7]);
  }
  for (let i = 0; i < 160; i++) s.line(P(), P(), R.g() * 0.12, R.r(14, 40), R.r(2.5, 4), [0, 0, R.g() * 0.35]);
  return s.d;
}

const RES =
  HEAD +
  `
uniform sampler2D uSrc, uOld; uniform vec4 uK;
out vec4 o;
const int N=${IN};
vec4 at(ivec2 i){ return texelFetch(uSrc,(i+N)%N,0); }
void main(){
  ivec2 i=ivec2(gl_FragCoord.xy);
  if(uK.x<0.5){
    vec4 c=at(i);
    //
    vec2 uv=(vec2(i)+0.5)/float(N), e=vec2(exp2(uK.z)/float(N)*0.7);
    vec4 lo=0.25*(textureLod(uSrc,uv+e,uK.z)+textureLod(uSrc,uv-e,uK.z)+textureLod(uSrc,uv+vec2(e.x,-e.y),uK.z)+textureLod(uSrc,uv+vec2(-e.x,e.y),uK.z));
    lo-=texelFetch(uSrc,ivec2(0),10);
    c.x-=lo.x*uK.y; c.z-=lo.z*uK.w;
    float dx=(at(i+ivec2(2,0)).y-at(i-ivec2(2,0)).y), dy=(at(i+ivec2(0,2)).y-at(i-ivec2(0,2)).y);
    o=vec4(c.x,-dx,-dy,c.z); return;
  }
  if(uK.x<1.5){ vec4 c=at(i); o=c*c; return; }
  i-=ivec2(uK.zw); ivec2 j=(i-ivec2(${GUT})+N)%N;
  vec4 c=at(j), m=texelFetch(uSrc,ivec2(0),10), m2=texelFetch(uOld,ivec2(0),10);
  vec4 sd=sqrt(max(m2-m*m,vec4(1e-8)));
  sd.yz=vec2(max(sd.y,sd.z));
  vec4 z=(c-m)/sd;
  //
  z=z/(1.0+abs(z)*0.12);
  o=clamp(z/6.0+0.5,0.0,1.0);
}`;

const PRINTS = [
  ['sheet3', 1152, 512, 384, 512],
  ['draw1', 1536, 896, 512, 384],
  ['label23', 1344, 1216, 192, 96],
  ['spine15', 1440, 1312, 96, 384],
  ['tag3', 1792, 1440, 256, 128],
  ['box5', 1280, 1792, 256, 256],
];

const f1 = (x) => (+x).toFixed(4);
const DECL = `
layout(std140) uniform FtBlockF{ vec4 ftF; vec4 ftF2; vec4 ftFG[2]; vec4 ftFT[2]; vec4 ftFO; vec4 ftFS; };
//
//
vec4 ftFD=vec4(0.0); float ftFW=0.0; vec2 ftFC=vec2(0.0);
const vec2 ftFA=vec2(${f1(AW)},${f1(AH)});
bool ftFOn(){ return ftF.x>0.5&&textureSize(tFsRw3,0)==ivec2(${AW},${AH}); }
vec4 ftFTap(float k,vec2 t,vec2 dx,vec2 dy){
  vec2 cell=vec2(mod(k,${COLS}.0),floor(k/${COLS}.0+0.01))*${f1(CELL)};
  float lim=24.0/${f1(IN)};
  dx*=min(1.0,lim/max(length(dx),1e-6)); dy*=min(1.0,lim/max(length(dy),1e-6));
  return (textureGrad(tFsRw3,(cell+${f1(GUT)}+fract(t)*${f1(IN)})/ftFA,dx*${f1(IN)}/ftFA,dy*${f1(IN)}/ftFA)-0.5)*6.0;
}
`;
const OLD = `
vec4 ftFOld(vec2 q){
  if(!ftFOn()) return texture(tFsRw3,q);
  vec4 a=ftFTap(0.0,q,dFdx(q),dFdy(q));
  return vec4(clamp(0.5+a.yz*ftFS.x,0.0,1.0),clamp(ftFO.x+a.x*ftFO.z,0.0,1.0),clamp(ftFO.y+a.w*ftFO.w,0.0,1.0));
}
`;

const BODY = `
int ftFFam(int id,vec4 W){
  if(id==4||id==42) return 0;
  if(id==44||id==6||id==26||(id==19&&W.w<1.5)) return 1;
  if(id==7) return 2;
  if((id==3&&W.w>=0.0)||id==18) return 3;
  if(id==2||id==17||id==14||id==22) return 4;
  if(id==5||id==20||id==21||id==24||id==25||id==48||id==49) return 5;
  if(id==10&&W.w>0.7&&ftFS.z>0.0) return 6;
  return -1;
}
float ftFG1(float x,float w){ x/=w; return exp(-x*x); }
float ftFH(vec2 p){ vec3 q=fract(vec3(p.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
//
float ftFYarn(vec2 uv,float w){
  vec2 p=uv/w, c=floor(p), f=fract(p)-0.5;
  float tw=mod(c.x+c.y,4.0)<2.0?1.0:0.0;
  float body=tw>0.5?(0.25-f.x*f.x):(0.25-f.y*f.y);
  float y1=ftFH(vec2(c.x,floor((c.y+ftFH(vec2(c.x,3.0))*40.0)/14.0)))-0.5, y2=ftFH(vec2(floor((c.x+ftFH(vec2(c.y,7.0))*40.0)/14.0),c.y+911.0))-0.5;
  vec2 g=floor(p/vec2(5.0,9.0));
  return (body-0.167)*3.2+(tw-0.5)*0.5+mix(y2,y1,tw)*0.9+(ftFH(g+57.0)-0.5)*0.5;
}
//
float ftFRib(float x,float per,float w){
  float u=(fract(x/per)-0.5)*per;
  return 1.6*ftFG1(u,w*1.3)-1.3*ftFG1(u-w*2.6,w*1.2)-(1.6*1.3-1.3*1.2)*1.772*w/per;
}
//
float ftFPrint(vec2 uv,float fw){
  vec2 P=uv*vec2(4096.0,2048.0), o, sz; float kind=1.0;
  if(P.x>2048.0||P.y<512.0) return 0.0;
  if(P.x<1536.0){
    if(P.y<1024.0){ o=vec2(0,512); sz=vec2(384,512); kind=0.0; }
    else if(P.y<1312.0){ o=vec2(0,1024); sz=vec2(192,96); }
    else if(P.y<1696.0){ o=vec2(0,1312); sz=vec2(96,384); kind=2.0; }
    else if(P.y>=1792.0){ o=vec2(0,1792); sz=vec2(256); }
    else return 0.0;
  } else if(P.y<1280.0){ o=vec2(1536,512); sz=vec2(512,384); kind=0.0; }
  else if(P.y>=1312.0&&P.y<1568.0){ o=vec2(1536,1312); sz=vec2(256,128); }
  else return 0.0;
  vec2 c=floor((P-o)/sz), q=((P-o)/sz-c)*2.0-1.0;
  float h=fract(sin(dot(c+o*0.01,vec2(12.9898,78.233)))*43758.5453), h2=fract(h*57.31+0.37);
  float off=(h-0.5)*0.5, side=h2<0.5?-1.0:1.0, asp=sz.x/sz.y;
  vec2 hs=vec2(asp,1.0), p=q*hs; float mn=min(asp,1.0), px=fw/(sz.y*0.5);
  if(kind<0.5){
    //
    float fy=(asp>1.0?p.x:p.y)-off, fx=(asp>1.0?p.y:p.x)+off*0.5, w=clamp(px*0.7,0.035,0.06);
    float v=-1.1*ftFG1(fy,w)+0.85*ftFG1(fy-w*2.6,w*1.3)+0.5*clamp(fy*1.6,-1.0,1.0)*side;
    if(h2>0.6) v+=-0.7*ftFG1(fx,w)+0.54*ftFG1(fx-w*2.6,w*1.3)+0.2*clamp(fx*1.6,-1.0,1.0);
    vec2 cq=q*vec2(side,1.0);
    return v+smoothstep(0.9,1.9,cq.x+cq.y)*0.9-0.05;
  }
  if(kind<1.5){
    //
    vec2 e=(hs-abs(p))/mn; float rim=1.0-smoothstep(0.0,0.22,min(e.x,e.y));
    return rim-0.12+(asp>1.0?q.x:q.y)*0.6*side;
  }
  //
  float per=0.36, u=(fract(q.y/per+off)-0.5)*per, w=clamp(px*0.6,0.03,0.05), k=0.03/w;
  return (0.36-q.x*q.x)*1.2+(1.5*ftFG1(u,w)-1.2*ftFG1(u-max(0.065,w*2.2),w))*k;
}
//
float ftFLeaves(float x,float px){
  float per=max(7.0,px*3.0), i=floor(x/per), f=fract(x/per);
  float h=fract(sin(i*91.7)*4375.85)-0.5, h2=fract(sin(floor(i/3.0)*47.3)*2463.1)-0.5;
  return h*0.9+h2*0.8+(ftFG1(f-0.5,0.3)-0.53)*0.9;
}
void ftFApply(SurfaceInput si,inout Surface s){
  vec3 P=si.worldPos, N=si.geomNormal;
  vec3 p1=dFdx(P), p2=dFdy(P), n1=dFdx(N), n2=dFdy(N);
  vec2 uv=si.uv; vec2 u1=dFdx(uv), u2=dFdy(uv); vec4 W=vTangentW; vec2 w1=dFdx(W.xy), w2=dFdy(W.xy);
  if(!ftFOn()) return;
  int id=int(si.uv2.x+0.5);
  int f=ftFFam(id,W);
  if(f<0) return;
  if(ftF2.w>0.5){ if(int(ftF2.w+0.5)==f+1) ftFW=-1.0; return; }
  float pl=length(p1)+length(p2), px=sqrt(length(cross(p1,p2)));
  float reach=1.0-smoothstep(ftF.y*0.7,ftF.y,px);
  //
  if(ftFG[1].w>0.0) reach*=1.0-0.85*smoothstep(ftFG[1].w,ftFG[1].w*1.4,FTFDIST);
  if(reach<=0.0) return;
  float rnd=fract(si.uv2.y*0.6180339), rnd2=fract(si.uv2.y*0.7548777+0.31);
  float curv=(length(n1)+length(n2))/max(pl,1e-3);
  vec3 an=abs(N);
  if(f==0||id==20){
    //
    if(an.y>0.7){ uv=P.xz; u1=p1.xz; u2=p2.xz; }
    else if(an.x>an.z){ uv=vec2(P.z,-P.y); u1=vec2(p1.z,-p1.y); u2=vec2(p2.z,-p2.y); }
    else { uv=vec2(P.x,-P.y); u1=vec2(p1.x,-p1.y); u2=vec2(p2.x,-p2.y); }
    if(f!=0) uv+=rnd*700.0;
  } else if((id==5||id==21||id==49)&&an.y<0.5){
    //
    vec3 hz=normalize(vec3(-N.z,0.0,N.x)+1e-5);
    uv=vec2(dot(P,hz),P.y)+rnd*vec2(900.0,500.0); u1=vec2(dot(p1,hz),p1.y); u2=vec2(dot(p2,hz),p2.y);
  } else if(id==48||(id>=24&&id<=26)){ uv=W.xy+rnd*vec2(900.0,500.0); u1=w1; u2=w2; }
  //
  float k=0.0, span=${f1(SPAN[0])}; bool alt=false;
  if(f==1){
    //
    vec3 vc=si.color.rgb; float hue=vc.b/max(vc.r,1e-3);
    alt=id==44&&W.w<=3.2&&hue<=0.755&&hue>=0.6; k=1.0; span=${f1(SPAN[1])}; }
  else if(f==2||f==4){ k=2.0; span=${f1(SPAN[2])}; alt=f==4; }
  else if(f==3||f==5){ k=3.0; span=${f1(SPAN[3])}; alt=f==5; }
  vec2 t=uv/span, dx=u1/span, dy=u2/span;
  //
  vec3 c1=cross(p2,N), c2=cross(N,p1);
  vec3 T=c1*u1.x+c2*u2.x, B=c1*u1.y+c2*u2.y;
  float m=max(dot(T,T),dot(B,B));
  if(m>1e-30){ m=inversesqrt(m); T*=m; B*=m; } else { T=vec3(0); B=vec3(0); }
  vec3 L=normalize(normalize(vec3(300.0,1400.0,-900.0)-P)+vec3(0.35,0.9,0.25));
  vec2 l2=vec2(dot(T,L),dot(B,L)); l2/=max(length(l2),0.35);
  vec4 a=vec4(0.0);
  if(f==6) a.x=ftFPrint(uv,max(length(u1*vec2(4096.0,2048.0)),length(u2*vec2(4096.0,2048.0))));
  else if(id==49) a.x=ftFLeaves(uv.y,px)*1.3;
  else a=ftFTap(k,t,dx,dy);
  if(alt) a=vec4(a.w,f==1?a.yz:vec2(0.0),a.x);
  float tone=a.x, rel=dot(a.yz,l2);
  if(f==3){ tone=a.x*(1.0-0.7*s.metallic); rel*=0.5; }
  float rk=f==0?0.3:f==1?0.8:f==2?0.6:f==3?0.5:0.0;
  float d=tone*(f==5?1.0:f==0?0.8:0.85)+rel*rk*ftF2.x;
  float lw=max(2.0,px*0.9);
  //
  float cl=(f==1||f==2)?1.0-smoothstep(0.7,1.5,px):0.0;
  //
  if(ftF.w>0.0&&f<=2){
    vec2 st=l2*(max(px,0.5)*2.0/span);
    float o1=dot(ftFTap(k,t+st,dx,dy).yz,l2), o2=dot(ftFTap(k,t+st*2.2,dx*1.5,dy*1.5).yz,l2);
    d+=ftF.w*rk*0.3*(0.6*o1+0.4*o2);
  }
  //
  float near=1.0-smoothstep(ftF.z*0.5,ftF.z,px);
  d*=1.0-(f==1?0.68:0.6)*cl;
  if(near>0.0){
    if(f==1){
      float wv=1.0-smoothstep(0.6,1.2,px);
      if(wv>0.0) d+=near*wv*(alt?0.5:0.7)*ftFYarn(uv,alt?1.8:2.2);
    }
    else if(f==0||f==2){ vec4 b=ftFTap(k,t*4.0+0.37,dx*4.0,dy*4.0); d+=near*(f==0?0.35:0.15+0.3*cl)*(b.x*0.8+dot(b.yz,l2)*rk); }
  }
  if(f==0) d-=ftFC.x*1.8+ftFC.y*0.4;
  //
  if(id==5) d*=mix(1.0,0.55,smoothstep(0.5,0.75,si.color.g));
  if(f==2){
    d+=(W.x-0.25)*0.6;
    if(abs(W.z-0.3)<0.01){
      //
      float on=step(0.2,rnd2)*smoothstep(0.004,0.012,curv);
      d=d*0.6+0.08+on*1.2*ftFRib(uv.y,60.0+24.0*rnd,lw);
    } else {
      //
      float per=110.0, u=(fract(uv.y/per)-0.5)*per, st=smoothstep(-0.3,0.5,sin(uv.x*mix(0.5,1.0,step(0.5,cl))));
      float sw=lw*1.1, sm=ftFG1(u,sw), sh=ftFG1(u+sw*2.4,sw*1.2), tc=ftFG1(abs(u)-max(mix(11.0,6.0,cl),sw*4.0),sw)*st;
      d+=(0.9*sh-1.8*sm+1.2*tc-(1.08-1.8+1.3)*1.772*sw/per-0.05)*(1.0-0.3*cl);
    }
  }
  if(f==4){
    //
    float turned=smoothstep(0.006,0.02,curv);
    d=mix(d,d*0.85+0.45*ftFRib(uv.x,50.0+30.0*rnd,lw*1.2),turned)+(W.x-0.2)*0.6;
  }
  if(f==3){
    //
    d+=(W.x-0.4)*0.6+step(0.6,rnd2)*0.7*ftFRib(uv.y,40.0+20.0*rnd,lw*1.3)*(1.0-s.metallic);
  }
  if(id==48||id==24||id==25){
    //
    vec2 hs=abs(W.zw), e=hs-abs(W.xy); float ed=min(e.x,e.y), mn=min(hs.x,hs.y);
    float ins=clamp(mn*0.2,7.0,16.0);
    if(id==48){
      float on=step(16.0,mn)*step(0.45,rnd2);
      float r1=ftFG1(ed-ins,lw)*on, r2=ftFG1(ed-ins-lw*2.4,lw)*on;
      float rim=1.0-smoothstep(0.0,ins*0.8,ed+a.x*2.0);
      float lid=W.y-hs.y*0.45, sc=step(16.0,mn)-on;
      d=d*0.5+0.8*r2-0.9*r1+0.7*rim-0.28*ins*(hs.x+hs.y)/(hs.x*hs.y)+sc*(0.8*ftFG1(lid-lw*2.5,lw*1.3)-1.1*ftFG1(lid,lw));
    } else {
      float fx=(rnd2<0.5?W.x:W.y)+(rnd-0.5)*mn*0.3;
      d=d*0.6-1.4*ftFG1(fx,lw)+1.0*ftFG1(fx-lw*2.5,lw*1.3)+0.35*clamp(fx/max(mn,1.0),-1.0,1.0);
    }
  }
  float g=ftFG[f>>2][f&3]*ftF2.z*reach, tr=ftFT[f>>2][f&3]*min(ftF2.z,1.5);
  float x=d*g; x=x/(1.0+abs(x)*0.4);
  ftFD=vec4(x,f==6?g*g*0.3:g*g,tr*reach,f==4?1.0:0.0); ftFW=1.0;
  s.normal=normalize(s.normal+(T*a.y+B*a.z)*(f==6?0.0:f==4?0.025:0.06)*reach*ftF2.x);
  if(f==2||f==4) s.roughness=clamp(s.roughness-a.x*0.05*reach,0.08,1.0);
}
vec3 ftFLit(vec3 c,vec3 alb){
  if(ftFW==0.0) return c;
  if(ftFW<0.0) return vec3(0.0);
  const vec3 Y=vec3(0.2126,0.7152,0.0722);
  float lc=dot(c,Y), y=lc/max(dot(alb,Y),0.02);
  float e=mix(1.0,ftF2.y,smoothstep(0.5,1.6,y)*(1.0-0.6*ftFD.w));
  //
  e*=1.0+ftFS.w*(1.0-smoothstep(0.006,0.03,lc));
  float x=ftFD.x*e;
  //
  vec3 tint=vec3(1.04,1.0,0.95);
  float v=ftFD.y*e*e;
  return c*exp(x*(x<0.0?vec3(0.94,1.0,1.08):tint)-0.5*v*ftFS.y+ftFD.z);
}
`;

const memo = new Map();
const seen = { patched: 0, skipped: 0 };
const pat = (s) =>
  new RegExp(
    s
      .match(/[A-Za-z_0-9.]+|\S/g)
      .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('\\s*'),
  );

function patch(src) {
  const at = src.search(/vec3\s+fsPerturb\s*\(/),
    main = src.search(/void\s+main\s*\(\s*(void)?\s*\)/);
  const call_ = /materialSurface\(\s*si\s*,\s*s\s*\)\s*;/,
    out = /outColor\s*=\s*vec4\(\s*color\s*,\s*alpha\s*\)\s*;/,
    pre = /float\s+alpha\s*=\s*1\.0\s*;/;
  const tap = /texture\(\s*tFsRw3\s*,/g;
  if (
    at < 0 ||
    main < at ||
    !call_.test(src) ||
    !out.test(src) ||
    !/\bvTangentW\b/.test(src) ||
    !/uniform\s+(highp\s+)?sampler2D\s+tFsRw3\s*;/.test(src)
  ) {
    seen.skipped++;
    return src;
  }
  let body = src.slice(at, main);
  const n = (body.match(tap) || []).length;
  if (n !== (src.match(/\btFsRw3\b/g) || []).length - 1) {
    seen.skipped++;
    return src;
  }
  body = body.replace(tap, 'ftFOld(');
  body = body.replace(
    pat('float cr=saturate(A.x*1.2);'),
    (m) => m + ' ftFC=vec2(smoothstep(0.08,0.5,A.x),smoothstep(0.25,0.5,A.y));',
  );
  body = body.replace(
    pat('float cr=saturate(A.x*1.4)*(0.7+0.6*C.z);'),
    (m) => m + ' ftFC=vec2(smoothstep(0.08,0.5,A.x),chip);',
  );
  let tail = src.slice(main).replace(call_, (c) => c + ' ftFApply(si,s);');
  const lit = 'color=ftFLit(color,s.baseColor); ';
  const split = /MRT_SSS/.test(tail) && pre.test(tail);
  tail =
    split || (!/color\s*=\s*ftRLit\(/.test(tail) && pre.test(tail))
      ? tail.replace(pre, (c) => lit + c)
      : tail.replace(out, (c) => lit + c);
  seen.patched++;
  return (
    src.slice(0, at) +
    DECL +
    OLD +
    body +
    BODY.replace('FTFDIST', /\buCameraPos\b/.test(src) ? 'distance(uCameraPos.xyz,P)' : '0.0') +
    tail
  );
}
export function furnishInject(src) {
  if (
    typeof src !== 'string' ||
    src.length < 8000 ||
    src.indexOf('tFsRw3') < 0 ||
    src.indexOf('fsPerturb') < 0 ||
    src.indexOf('FtBlockF') >= 0
  )
    return src;
  let o = memo.get(src);
  if (o === undefined) {
    try {
      o = patch(src);
    } catch (e) {
      o = src;
      seen.skipped++;
    }
    if (memo.size > 32) memo.clear();
    memo.set(src, o);
  }
  return o;
}
export function furnishUse(gl, p) {
  shared(gl);
  const bi = call(gl, 'getUniformBlockIndex', p, 'FtBlockF');
  if (bi !== 0xffffffff) call(gl, 'uniformBlockBinding', p, bi, BINDING);
}

function program(gl, fs, vs = VS) {
  const mk = (t, s) => {
    const h = gl.createShader(t);
    gl.shaderSource(h, s);
    gl.compileShader(h);
    return h;
  };
  const p = gl.createProgram(),
    v = mk(gl.VERTEX_SHADER, vs),
    f = mk(gl.FRAGMENT_SHADER, fs);
  gl.attachShader(p, v);
  gl.attachShader(p, f);
  gl.linkProgram(p);
  return { p, v, f };
}

const TUNE = {
  gain: [0.34, 0.55, 0.62, 0.55, 0.55, 0.5, 0.55, 0],
  trim: [-0.004, -0.008, 0.004, 0.006, 0.02, -0.007, 0.008, 0],
  relief: 1.0,
  sun: 0.45,
  strength: 1.0,
  hold: 0.25,
  deep: 0.5,
};

export async function furnishInstall(ctrl, gl) {
  const r = ctrl.renderer,
    M = ctrl.built && ctrl.built.workshop && ctrl.built.workshop.materials;
  const first = M && (M.instinctS || M.solid),
    old = first && first.textures && first.textures.fsRw3;
  if (!old || !old.handle || seen.skipped) return null;
  gl = gl || r.gl;
  const t0 = performance.now();
  const { Texture, mipCount } = await globalThis.__wmImp('engine/gl.js');
  if (!gl.getExtension('EXT_color_buffer_float')) return null;
  let PR = null;
  try {
    PR = (await globalThis.__wmImp('forge/set/print.js')).PR;
  } catch (e) {
    PR = null;
  }
  const gen = program(gl, SFS, SVS),
    res = program(gl, RES);
  gl.flush();
  const fb = gl.createFramebuffer(),
    vao = gl.createVertexArray(),
    svao = gl.createVertexArray(),
    vb = gl.createBuffer(),
    tmp = [];
  let tex = null,
    printed = false;
  const om = [0.5, 0.5, 0.1, 0.1];
  try {
    for (const q of [gen, res])
      if (!gl.getProgramParameter(q.p, gl.LINK_STATUS))
        throw new Error(gl.getShaderInfoLog(q.f) || gl.getProgramInfoLog(q.p));
    tex = new Texture(gl, {
      width: AW,
      height: AH,
      format: 'rgba8',
      levels: mipCount(AW, AH),
      wrap: 'clamp',
      mipmap: true,
      anisotropy: Math.min(4, r.caps.maxAniso || 1),
      anisoExt: r.caps.aniso,
      name: 'finetex.furnish',
    });
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.disable(gl.STENCIL_TEST);
    gl.colorMask(true, true, true, true);
    gl.bindSampler(0, null);
    gl.bindSampler(1, null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    for (let i = 0; i < 3; i++) {
      const t = gl.createTexture();
      tmp.push(t);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, 11, gl.RGBA16F, IN, IN);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    }
    const [A, B, C] = tmp;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.bindVertexArray(vao);
    if (old.levels > 1) {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, old.handle, old.levels - 1);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) {
        const px = new Uint8Array(4);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        om[0] = px[2] / 255;
        om[1] = px[3] / 255;
        const lv = Math.max(0, old.levels - 5),
          w = Math.max(1, old.width >> lv),
          hh = Math.max(1, old.height >> lv),
          b = new Uint8Array(w * hh * 4);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, old.handle, lv);
        gl.readPixels(0, 0, w, hh, gl.RGBA, gl.UNSIGNED_BYTE, b);
        const s2 = [0, 0];
        for (let i = 0; i < w * hh; i++) {
          s2[0] += (b[i * 4 + 2] / 255 - om[0]) ** 2;
          s2[1] += (b[i * 4 + 3] / 255 - om[1]) ** 2;
        }
        om[2] = Math.min(0.2, Math.sqrt(s2[0] / (w * hh)) * 1.3);
        om[3] = Math.min(0.2, Math.sqrt(s2[1] / (w * hh)) * 1.1);
      }
    }
    printed =
      !!PR &&
      PRINTS.every(([n, x, y, w, h]) => {
        const q = PR[n];
        return (
          q &&
          Math.abs(q[0] * 4096 - x - 3) < 1 &&
          Math.abs(q[1] * 2048 - y - 3) < 1 &&
          Math.abs(q[2] * 4096 - x - w + 3) < 1 &&
          Math.abs(q[3] * 2048 - y - h + 3) < 1
        );
      });
    const sheets = [plasterSheet, clothSheet, leatherSheet, castSheet].map((f) => f());
    const ranges = [];
    let total = 0;
    for (const d of sheets) {
      ranges.push([total, d.length / 16]);
      total += d.length;
    }
    const all = new Float32Array(total);
    sheets.forEach((d, i) => all.set(d, ranges[i][0]));
    gl.bindVertexArray(svao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vb);
    gl.bufferData(gl.ARRAY_BUFFER, all, gl.STATIC_DRAW);
    for (let i = 0; i < 4; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribDivisor(i, 1);
    }
    gl.blendEquation(gl.FUNC_ADD);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);
    const uK = gl.getUniformLocation(res.p, 'uK');
    gl.useProgram(res.p);
    gl.uniform1i(gl.getUniformLocation(res.p, 'uSrc'), 0);
    gl.uniform1i(gl.getUniformLocation(res.p, 'uOld'), 1);
    const target = (t, n, x = 0, y = 0) => {
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      gl.viewport(x, y, n, n);
    };
    const src = (t, u = 0, mip = false) => {
      gl.activeTexture(gl.TEXTURE0 + u);
      gl.bindTexture(gl.TEXTURE_2D, t);
      if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    };
    for (let l = 0; l < SPAN.length; l++) {
      src(null, 1);
      src(null, 0);
      target(A, IN);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(gen.p);
      gl.bindVertexArray(svao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vb);
      for (let i = 0; i < 4; i++) gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 64, ranges[l][0] * 4 + i * 16);
      gl.enable(gl.BLEND);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ranges[l][1]);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(vao);
      gl.useProgram(res.p);
      target(B, IN);
      src(A, 0, true);
      gl.uniform4f(uK, 0, ...DRIFT[l]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      target(C, IN);
      src(B, 0, true);
      gl.uniform4f(uK, 1, 0, 0, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      target(tex.handle, CELL, (l % COLS) * CELL, Math.floor(l / COLS) * CELL);
      src(C, 1, true);
      gl.uniform4f(uK, 2, 0, (l % COLS) * CELL, Math.floor(l / COLS) * CELL);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    src(null, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindVertexArray(null);
    src(tex.handle, 0, true);
    src(null);
  } catch (e) {
    if (tex) tex.dispose();
    tex = null;
    console.warn('[finetex] furnishings off: ' + e.message);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindVertexArray(null);
  for (const t of tmp) gl.deleteTexture(t);
  gl.disable(gl.BLEND);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  gl.deleteBuffer(vb);
  gl.deleteVertexArray(svao);
  gl.deleteFramebuffer(fb);
  gl.deleteVertexArray(vao);
  for (const q of [gen, res]) {
    gl.deleteProgram(q.p);
    gl.deleteShader(q.v);
    gl.deleteShader(q.f);
  }
  r.state.reset();
  if (!tex) return null;
  const mats = new Set();
  const take = (m) => {
    if (m && m.textures && m.textures.fsRw3 === old) mats.add(m);
  };
  for (const k in M) take(M[k]);
  const walk = (n) => {
    take(n.material);
    if (n.children) for (const c of n.children) walk(c);
  };
  if (r.scene && r.scene.root) walk(r.scene.root);
  const c = shared(gl),
    set = { on: true, mask: 0, q: 1, ...TUNE, gain: [...TUNE.gain], trim: [...TUNE.trim] };
  let was = null,
    dirty = true,
    dead = false,
    blur = 0;
  const push = (on) => {
    const q = Math.max(-1, Math.min(1, +set.q || 0)),
      lo = Math.max(0, -q),
      hi = Math.max(0, q);
    const reach = 12 * Math.pow(0.1, lo),
      near = q < 0 ? 0.8 * (1 - lo) + 1e-3 : 0.8 + 0.8 * hi;
    const cfg = c.cfg;
    cfg.fill(0);
    cfg.set([on ? 1 : 0, reach, near, hi, set.relief, set.sun, set.strength, set.mask], 0);
    cfg.set(set.gain.slice(0, 8), 8);
    cfg[15] = blur;
    cfg.set(set.trim.slice(0, 8), 16);
    cfg.set(om, 24);
    cfg.set([0.04, set.hold, printed ? 1 : 0, set.deep], 28);
    call(gl, 'bindBuffer', 0x8a11, c.ubo);
    call(gl, 'bufferSubData', 0x8a11, 0, cfg);
    call(gl, 'bindBuffer', 0x8a11, null);
    if (on !== was) for (const m of mats) m.textures.fsRw3 = on ? tex : old;
    was = on;
    dirty = false;
  };
  return {
    stats: {
      gpuMB: +((AW * AH * 4 * 4) / 3 / 1048576).toFixed(1),
      bakeMs: Math.round(performance.now() - t0),
      materials: mats.size,
      seen,
      replaced: om.map((v) => +v.toFixed(3)),
    },
    settings: set,
    texture: tex,
    tune(o) {
      Object.assign(set, o);
      dirty = true;
    },
    apply(q) {
      q = Math.max(-1, Math.min(1, +q || 0));
      if (q !== set.q) {
        set.q = q;
        dirty = true;
        if (was) push(true);
      }
    },
    bind(on, cam) {
      if (dead) return;
      on = !!on && set.on;
      if (on && (cam || ctrl.getRenderCamera)) {
        cam = cam || ctrl.getRenderCamera();
        const fd = cam && cam.focusDistance,
          dd = cam && cam.dofDepth;
        const b = fd > 0 && dd > 0 && dd < 300 ? Math.round((fd + dd * 3) / 20) * 20 : 0;
        if (b !== blur) {
          blur = b;
          dirty = true;
        }
      }
      call(gl, 'bindBufferBase', 0x8a11, BINDING, c.ubo);
      if (on !== was || dirty) push(on);
    },
    dispose() {
      if (dead) return;
      dead = true;
      try {
        set.mask = 0;
        push(false);
        tex.dispose();
      } catch (e) {}
    },
  };
}
