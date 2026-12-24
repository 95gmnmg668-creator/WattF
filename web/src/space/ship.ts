import * as THREE from 'three';

// The Zwaluw: a ship of our own, thought up for WattF. Every shape, window and panel is worked out here, without a model or a picture.
// Measures: nose along +x, top along +y. The whole is 6.42 long.

const V3 = THREE.Vector3, PASS = 11, WARP = 0.55, TURNS = 1.25, FLASH = 0.9, HALF = 3.21;
/** The wheel people live in: where it sits, how large, and how thick. It turns, for weight under their feet. */
const WHEEL = { x: 0.75, r: 1.32, long: 0.27, thick: 0.15 };
const KIND = { hull: 0, wheel: 1, spoke: 2, fin: 3, tank: 4, engine: 5, glass: 6 } as const;

/** A smooth line through [where, values...], read at any place. */
function line(points: number[][]) {
  return (at: number) => {
    let i = 0;
    while (i < points.length - 2 && at > points[i + 1]![0]!) i++;
    const a = points[i]!, b = points[i + 1]!, before = points[i - 1] ?? a, after = points[i + 2] ?? b, wide = b[0]! - a[0]!, t = Math.min(1, Math.max(0, (at - a[0]!) / wide));
    return a.slice(1).map((from, k) => {
      const to = b[k + 1]!, s0 = i ? ((to - before[k + 1]!) / (b[0]! - before[0]!)) * wide : to - from, s1 = points[i + 2] ? ((after[k + 1]! - from) / (after[0]! - a[0]!)) * wide : to - from;
      return from + t * (s0 + t * (3 * (to - from) - 2 * s0 - s1 + t * (2 * (from - to) + s0 + s1)));
    });
  };
}

type Shape = (s: number, t: number, out: THREE.Vector3) => THREE.Vector3;
class Builder {
  at: number[] = []; normal: number[] = []; kind: number[] = []; index: number[] = [];
  /** Lays a sheet over a shape. `heart` lies inside, so the normals know what is outside. */
  sheet(kind: number, across: number, round: number, shape: Shape, heart: (s: number) => THREE.Vector3) {
    const first = this.at.length / 3, p = new V3(), a = new V3(), b = new V3(), c = new V3(), n = new V3(), tiny = 1e-3;
    for (let i = 0; i <= across; i++) for (let j = 0; j <= round; j++) {
      const s = i / across, t = j / round, s_ = Math.min(1 - tiny, Math.max(tiny, s));
      shape(s, t, p);
      n.crossVectors(shape(s_ + tiny, t, a).sub(shape(s_ - tiny, t, b)), shape(s_, t + tiny, b).sub(shape(s_, t - tiny, c))).normalize();
      if (n.dot(a.copy(p).sub(heart(s))) < 0) n.negate();
      this.at.push(p.x, p.y, p.z);
      this.normal.push(n.x, n.y, n.z);
      this.kind.push(kind);
      if (i < across && j < round) { const k = first + i * (round + 1) + j, l = k + round + 1; this.index.push(k, l, k + 1, k + 1, l, l + 1); }
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('kind', new THREE.Float32BufferAttribute(this.kind, 1));
    g.setIndex(this.index);
    return g;
  }
}
const TURN = Math.PI * 2, sharp = (x: number, power: number) => Math.sign(x) * Math.abs(x) ** power;

function shapes() {
  const b = new Builder();
  // ---- along x: half width all around
  const along = (kind: number, table: number[][], across: number, round: number, y = 0, z = 0, power = 1) => {
    const from = table[0]![0]!, to = table.at(-1)![0]!, read = line(table);
    b.sheet(kind, across, round, (s, t, o) => { const x = from + (to - from) * s, r = read(x)[0]!; return o.set(x, y + sharp(Math.sin(t * TURN), power) * r, z + sharp(Math.cos(t * TURN), power) * r); }, (s) => new V3(from + (to - from) * s + (s < 0.02 ? 0.05 : s > 0.98 ? -0.05 : 0), y, z));
  };
  // the body: a slender mast with a head in front
  along(KIND.hull, [[-2.45, 0.2], [-2.35, 0.27], [-2.0, 0.25], [-1.9, 0.13], [-0.2, 0.13], [-0.1, 0.24], [0.2, 0.33], [1.35, 0.33], [1.5, 0.22], [1.75, 0.2], [1.95, 0.36], [2.3, 0.43], [2.7, 0.35], [2.86, 0.27]], 160, 72);
  along(KIND.glass, [[2.86, 0.27], [3.0, 0.22], [3.12, 0.13], [3.2, 0.03], [3.21, 0.005]], 20, 48);
  // the hub the wheel turns on
  along(KIND.hull, [[0.5, 0.34], [0.53, 0.42], [0.97, 0.42], [1.0, 0.34]], 16, 72);
  // ---- the wheel and its spokes
  b.sheet(KIND.wheel, 200, 40, (s, t, o) => { const a = s * TURN, r = WHEEL.r + sharp(Math.sin(t * TURN), 0.7) * WHEEL.thick; return o.set(WHEEL.x + sharp(Math.cos(t * TURN), 0.7) * WHEEL.long, Math.cos(a) * r, Math.sin(a) * r); }, (s) => new V3(WHEEL.x, Math.cos(s * TURN) * WHEEL.r, Math.sin(s * TURN) * WHEEL.r));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TURN, y = Math.cos(a), z = Math.sin(a);
    b.sheet(KIND.spoke, 24, 20, (s, t, o) => { const r = 0.38 + s * (WHEEL.r - 0.45), w = 0.045 + 0.03 * (2 * s - 1) ** 4, c = Math.cos(t * TURN) * w, h = Math.sin(t * TURN) * w; return o.set(WHEEL.x + c * 1.6, y * r - z * h, z * r + y * h); }, (s) => { const r = 0.38 + s * (WHEEL.r - 0.45); return new V3(WHEEL.x, y * r, z * r); });
  }
  // ---- fuel in balls around the mast
  for (const [x, r] of [[-0.5, 0.21], [-0.98, 0.21], [-1.46, 0.21]] as const) for (let i = 0; i < 5; i++) {
    const a = ((i + (x === -0.98 ? 0.5 : 0)) / 5) * TURN, y = Math.cos(a) * 0.33, z = Math.sin(a) * 0.33;
    b.sheet(KIND.tank, 20, 28, (s, t, o) => o.set(x - r * Math.cos(s * Math.PI), y + r * Math.sin(s * Math.PI) * Math.cos(t * TURN), z + r * Math.sin(s * Math.PI) * Math.sin(t * TURN)), () => new V3(x, y, z));
  }
  // ---- wings like a swallow's, to lose heat
  for (let i = 0; i < 4; i++) {
    const a = TURN / 12 + [0, 2, 3, 5][i]! * (TURN / 6), y = Math.cos(a), z = Math.sin(a);
    b.sheet(KIND.fin, 40, 24, (s, t, o) => { const r = 0.2 + s * 1.15, long = 0.42 - 0.3 * s * s, x = -2.0 - 0.75 * s ** 1.7 + Math.cos(t * TURN) * long, h = Math.sin(t * TURN) * 0.022 * (1 - 0.5 * s); return o.set(x, y * r - z * h, z * r + y * h); }, (s) => { const r = 0.2 + s * 1.15; return new V3(-2.0 - 0.75 * s ** 1.7, y * r, z * r); });
  }
  // ---- one large engine and three small ones
  along(KIND.engine, [[-3.0, 0.3], [-2.85, 0.275], [-2.6, 0.19], [-2.42, 0.09]], 24, 56);
  for (let i = 0; i < 3; i++) along(KIND.engine, [[-2.68, 0.085], [-2.55, 0.07], [-2.4, 0.03]], 12, 28, Math.cos((i / 3) * TURN) * 0.25, Math.sin((i / 3) * TURN) * 0.25);
  return b.geometry();
}

/** The name as it stands on the head of the ship, white where there is paint. */
function name() {
  const c = Object.assign(document.createElement('canvas'), { width: 1024, height: 256 }), g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.font = '700 210px "Space Grotesk", sans-serif';
  g.fillText('ZWALUW', 512, 200, 980);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

const look = () => new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  uniforms: { sun: { value: new V3() }, eye: { value: new V3() }, time: { value: 0 }, name: { value: name() } },
  vertexShader: `attribute float kind;uniform float time;varying vec3 vP,vQ,vN;varying float vK;
void main(){vQ=position;vK=kind;vP=position;vN=normal;if(kind>.5&&kind<2.5){float a=time*.12,c=cos(a),s=sin(a);mat2 m=mat2(c,s,-s,c);vP.yz=m*vP.yz;vN.yz=m*vN.yz;}gl_Position=projectionMatrix*modelViewMatrix*vec4(vP,1.);}`,
  fragmentShader: `
varying vec3 vP,vQ,vN;varying float vK;uniform vec3 sun,eye;uniform float time;uniform sampler2D name;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
// how much of a pixel a stripe or box covers: far away it blends in instead of flickering
float box(vec2 p,vec2 half_,vec2 w){vec2 d=clamp((half_-abs(p))/w+.5,0.,1.)*min(vec2(1.),2.*half_/w);return d.x*d.y;}
float band(float x,float half_,float w){return clamp((half_-abs(x))/w+.5,0.,1.)*min(1.,2.*half_/w);}
/** Plates in two sizes: x is the tint, y the seams between them. */
vec2 plates(vec2 p,vec2 w){
 vec2 big=floor(p),f=fract(p);float a=hash(big),fade=clamp(1.4-max(w.x,w.y)*1.6,0.,1.);
 vec2 n=a<.35?vec2(2.,3.):a<.7?vec2(3.,2.):vec2(4.,1.),q=f*n,small=floor(q),g=fract(q);float b=hash(big*7.3+small+.5);
 vec2 e=min(f,1.-f)/w,k=min(g,1.-g)/(w*n);float fine=clamp(1.3-max(w.x*n.x,w.y*n.y)*2.2,0.,1.);
 return vec2(((a-.5)*.55+(b-.5)*.9*fine)*fade,max((1.-smoothstep(.4,1.3,min(e.x,e.y)))*fade,(1.-smoothstep(.3,1.,min(k.x,k.y)))*.55*fine));}
/** Rows of windows: x is the light, y the dark frame. Some rooms are empty, some rows have no windows at all. */
vec2 windows(vec2 p,vec2 w,float full){
 vec2 c=floor(p),f=fract(p)-.5;float row=step(1.-full,hash(vec2(c.y,3.7))),group=step(.32,hash(vec2(floor(c.x/5.),c.y+9.))),on=hash(c+1.7);
 float there=row*group*step(.12,on);return vec2(box(f,vec2(.21,.13),w)*there*(on>.42?.55+.45*on:.04),box(f,vec2(.29,.22),w)*there);}
void main(){
 vec3 N=normalize(vN),V=normalize(eye-vP),L=normalize(sun),P=vQ;if(dot(N,V)<0.&&(vK<4.5||vK>5.5))N=-N;
 int kind=int(vK+.5);vec3 base=vec3(.80,.755,.67),own=vec3(0.);float gloss=.3;vec2 plate=vec2(0.),window=vec2(0.);
 float t=atan(P.z,P.y),turn=max(min(fwidth(t),fwidth(abs(t))),1e-5),wx=max(fwidth(P.x),1e-5),r=length(P.yz);
 const float PI2=6.28318;
 if(kind==0){
  float n=r>.3?14.:8.;vec2 at=vec2(P.x*5.,t/PI2*n),w=vec2(wx*5.,turn/PI2*n);plate=plates(at+40.,w)+plates(at*vec2(5.,4.)+31.,w*vec2(5.,4.))*vec2(.45,.6);
  // the bare mast between the balls is dark, with ribs
  float mast=step(P.x,-.12)*step(-1.92,P.x),rib=band(fract(P.x*9.)-.5,.12,wx*9.);base=mix(base,vec3(.26,.25,.25)+rib*.16,mast);
  float rooms=step(1.9,P.x)*step(P.x,2.8)+step(.05,P.x)*step(P.x,1.4)*step(r,.36);
  window=windows(vec2(t/PI2*110.,P.x*26.+80.),vec2(turn/PI2*110.,wx*26.),.42)*rooms;
  // orange bands, and the name on both sides of the head
  float ring=band(P.x-1.86,.035,wx)+band(P.x-2.77,.018,wx)+band(P.x+2.2,.06,wx);base=mix(base,vec3(.86,.36,.09),min(1.,ring));window*=1.-min(1.,ring);
  float side=P.z>0.?1.:-1.;vec2 uv=vec2(.5+side*(P.x-2.32)/.72,.5+(P.y-.02)/.18);if(uv.x>0.&&uv.x<1.&&uv.y>0.&&uv.y<1.){float ink=smoothstep(.35,.65,texture2D(name,uv).r);base=mix(base,vec3(.2,.13,.1),ink*.95);plate*=1.-ink;window*=0.;}
 }else if(kind==1){
  float out_=(r-${1.32})/.15,sidew=abs(P.x-.75);vec2 at=vec2(t/PI2*60.,(P.x+(r-1.32))*8.),w=vec2(turn/PI2*60.,max(fwidth(at.y),1e-5));plate=plates(at+20.,w)+plates(at*vec2(4.,5.)+31.,w*vec2(4.,5.))*vec2(.45,.6);
  // gardens under glass on the inside, rooms along both sides
  if(out_<-.86){float pane=band(fract(t/PI2*90.)-.5,.42,turn/PI2*90.)*band(P.x-.75,.17,wx)*band(fract((P.x-.75)*12.)-.5,.44,wx*12.);float leaf=hash(floor(vec2(t*160.,P.x*70.)));base=mix(base,mix(vec3(.05,.2,.07),vec3(.2,.42,.12),leaf),pane);own+=vec3(.55,.62,.3)*pane*.28;plate*=1.-pane;gloss=.7;}
  else if(sidew>.2){window=windows(vec2(t/PI2*620.,r*30.),vec2(turn/PI2*620.,fwidth(r)*30.),.9);}
  else{window=windows(vec2(t/PI2*620.,P.x*24.),vec2(turn/PI2*620.,wx*24.),.35);}
  float sector=step(abs(fract(t/PI2*6.+.5)-.5),.02);base=mix(base,vec3(.86,.36,.09),sector);plate*=1.-sector;window*=1.-sector;
 }else if(kind==2){
  base=vec3(.62,.6,.56);vec2 at=vec2(r*14.,P.x*9.),w=max(fwidth(at),1e-5);plate=plates(at,w);window=windows(vec2(P.x*34.,r*22.),vec2(wx*34.,fwidth(r)*22.),.6)*.8;
 }else if(kind==3){
  // pipes with warm fluid, cooler towards the tip
  float w=max(fwidth(r),1e-5),pipe=band(fract(r*26.)-.5,.2,w*26.),spar=band(fract(P.x*5.)-.5,.03,wx*5.);base=mix(vec3(.13,.13,.15),vec3(.24,.2,.2),pipe);base=mix(base,vec3(.6,.57,.5),spar);
  own=vec3(1.,.26,.06)*pipe*smoothstep(1.35,.2,r)*(.55+.12*sin(time*.9+r*9.))*.7;float tip=smoothstep(1.27,1.28,r);base=mix(base,vec3(.86,.36,.09),tip);own*=1.-tip;gloss=.5;
 }else if(kind==4){
  // balls wrapped in copper foil
  vec2 at=vec2(P.x*16.,t*9.),w=max(fwidth(at),1e-5);w=min(w,vec2(3.));plate=plates(at+90.,w);base=vec3(.72,.42,.2)*(1.+plate.x*.35);gloss=1.1;N=normalize(N+(vec3(hash(floor(at*3.)),hash(floor(at*3.)+7.),hash(floor(at*3.)+13.))-.5)*.16);
 }else if(kind==5){
  bool inside=dot(vN,V)<0.;float rib=band(fract(t/PI2*24.)-.5,.38,turn/PI2*24.);base=vec3(.3,.28,.28)*(.75+.25*rib);gloss=.6;
  if(inside){N=-N;base=vec3(.05);float deep=smoothstep(-3.,-2.5,P.x);own=mix(vec3(.02,.3,.32),vec3(.7,1.,.95),deep)*(.55+.45*rib*(1.-deep))*(.9+.1*sin(time*5.+P.x*30.));}
 }else{
  // the lookout: glass between thin frames, with light behind it
  float frame=1.-band(fract(t/PI2*12.)-.5,.45,turn/PI2*12.)*band(fract(P.x*9.+.2)-.5,.45,wx*9.);base=mix(vec3(.05,.08,.1),vec3(.6,.57,.5),frame);own=vec3(1.,.8,.5)*(1.-frame)*(.3+.35*max(dot(N,V),0.));gloss=1.6;
 }
 base*=1.+plate.x*vec3(.12,.14,.17);gloss*=1.+plate.x*1.2;base*=1.-plate.y*.2;base*=1.-window.y*.6;
 // the wheel and the body throw shadows on each other
 float shade=1.;P=vP;
 if(kind!=1&&kind!=2){float k=(.75-P.x)/(abs(L.x)<1e-3?1e-3:L.x);if(k>0.&&abs(P.x-.75)>.2)shade*=1.-.92*smoothstep(.17,.11,abs(length(P.yz+L.yz*k)-1.32));}
 if(r>.36){vec2 l=normalize(L.yz+1e-5);float b=dot(P.yz,l);if(b<0.){float x=P.x-L.x*b/max(length(L.yz),1e-3),fat=x>1.9&&x<2.85?.4:x>0.&&x<1.4?.33:x>-1.7&&x<0.?.45:x>-2.5&&x<3.?.2:0.;shade*=smoothstep(fat-.02,fat+.03,length(P.yz-l*b));}}
 float corner=kind==0?mix(1.,.6,step(P.x,-.12)*step(-1.9,P.x)):kind==2?.75:1.;
 float l=max(dot(N,L),0.)*shade,edge=pow(1.-max(dot(N,V),0.),4.);vec3 H=normalize(L+V);
 vec3 around=mix(vec3(.1,.1,.12),vec3(.17,.18,.21),N.y*.5+.5)*corner;
 vec3 c=base*(vec3(1.,.97,.92)*l*1.08+around)+vec3(1.,.95,.88)*pow(max(dot(N,H),0.),kind==4?28.:46.)*gloss*l*.9+vec3(.3,.36,.42)*edge*.14*corner;
 // the engine lights the fins from behind
 if(kind==3||kind==5)c+=base*vec3(.1,.8,.75)*smoothstep(-2.3,-3.,P.x)*.35;
 c+=own+vec3(1.,.86,.6)*window.x;
 gl_FragColor=vec4(c,1.);}`
});

/** Small lamps with a halo: place, size, colour and how they blink. */
function lamps() {
  const list: [number, number, number, number, number, number][] = [[-3.05, 0, 0, 1.5, 0x2fe0d0, 0], [3.2, 0, 0, 0.35, 0xffc070, 0], [2.3, 0.45, 0, 0.18, 0xffffff, 2], [2.3, -0.45, 0, 0.18, 0xffffff, 2]];
  for (let i = 0; i < 4; i++) { const a = TURN / 12 + [0, 2, 3, 5][i]! * (TURN / 6); list.push([-2.75, Math.cos(a) * 1.37, Math.sin(a) * 1.37, 0.3, i < 2 ? 0x3cff7a : 0xff3030, 1]); }
  const g = new THREE.BufferGeometry(), c = new THREE.Color();
  g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(([x, y, z]) => [x, y, z]), 3));
  g.setAttribute('tint', new THREE.Float32BufferAttribute(list.flatMap((l) => c.setHex(l[4], THREE.LinearSRGBColorSpace).toArray()), 3));
  g.setAttribute('wide', new THREE.Float32BufferAttribute(list.map((l) => l[3]), 1));
  g.setAttribute('blink', new THREE.Float32BufferAttribute(list.map((l) => l[5]), 1));
  const points = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { time: { value: 0 }, dots: { value: 1 } },
    vertexShader: `attribute vec3 tint;attribute float wide,blink;uniform float time,dots;varying vec3 vK;
void main(){float on=blink<.5?.5:blink<1.5?1.:smoothstep(.9,.97,sin(time*4.2+blink));vK=tint*on;vec4 m=modelViewMatrix*vec4(position,1.);m.z+=wide*.12*length(modelMatrix[1].xyz);gl_Position=projectionMatrix*m;gl_PointSize=min(wide*length(modelMatrix[1].xyz)*dots/gl_Position.w,400.);}`,
    fragmentShader: 'varying vec3 vK;void main(){float r=length(gl_PointCoord-.5)*2.;if(r>1.)discard;float a=exp(-r*r*7.)*.55+exp(-r*r*70.)*.6;gl_FragColor=vec4(vK*a*(1.-r),1.);}'
  }));
  points.frustumCulled = false;
  return points;
}

/** The flash in which it is gone. */
function flash() {
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)), points = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { at: { value: 0 }, dots: { value: 1 } },
    vertexShader: 'uniform float dots;void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=min(dots*.45,1000.);}',
    fragmentShader: `uniform float at;void main(){vec2 p=(gl_PointCoord-.5)*2.;float r=length(p),a=smoothstep(0.,.12,at)*pow(1.-at,2.2),wide=.25+.75*smoothstep(0.,.3,at);
 float core=exp(-r*r*60./(.3+a)),halo=exp(-r*9.)*.7,ray=exp(-abs(p.y)*70.)*exp(-abs(p.x)*3.4/wide)+exp(-abs(p.x)*90.)*exp(-abs(p.y)*9./wide)*.5;
 gl_FragColor=vec4((vec3(1.)*core*1.6+vec3(.55,.75,1.)*(halo+ray))*a*smoothstep(1.,.6,r),1.);}`
  }));
  points.frustumCulled = false;
  points.renderOrder = 4;
  points.visible = false;
  return points;
}

/** Rough bodies around the parts: middle and half sizes, with the whole two long. */
const PARTS = [[0, 0, 0, 1, 0.14, 0.14], [0.234, 0, 0, 0.13, 0.5, 0.5], [-0.3, 0, 0, 0.25, 0.18, 0.18], [-0.72, 0, 0, 0.22, 0.44, 0.44]] as const;

export interface Ship {
  group: THREE.Group;
  move: (dt: number, seconds: number, camera: THREE.PerspectiveCamera, dots: number) => void;
  /** Crossing the sky, or jumping away. */
  busy: () => boolean;
  /** Can be tapped while it crosses. */
  passing: () => boolean;
  launch: (camera: THREE.PerspectiveCamera, far: number) => void;
  /** Lies still here, for as long as you look at it. */
  hold: (at: THREE.Vector3, ahead: THREE.Vector3, up: THREE.Vector3, size: number) => void;
  leave: (camera: THREE.PerspectiveCamera) => void;
  /** Where a line from here enters the ship and where it leaves it for the last time, or null when it misses. */
  through: (from: THREE.Vector3, way: THREE.Vector3) => { enter: number; exit: number } | null;
}

/** It crosses the sky far behind everything, small, and then jumps away. Or it waits for you to come and look. */
export function shipIn(scene: THREE.Scene): Ship {
  const group = new THREE.Group(), from = new V3(), way = new V3(), ahead = new V3();
  let hull: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null, lights: ReturnType<typeof lamps> | null = null, mode: 'away' | 'pass' | 'hold' | 'turn' | 'jump' = 'away', time = 0, size = 1, gone = Infinity;
  const spark = flash(), old = new THREE.Quaternion(), next = new THREE.Quaternion();
  group.visible = false;
  scene.add(group, spark);
  function ready() {
    if (hull) return;
    hull = new THREE.Mesh(shapes(), look());
    hull.scale.setScalar(1 / HALF);
    lights = lamps();
    lights.renderOrder = 3;
    hull.add(lights);
    hull.frustumCulled = false;
    group.add(hull);
  }
  function steer(to: THREE.Vector3, up: THREE.Vector3, out: THREE.Quaternion) {
    ahead.copy(to).normalize();
    const side = new V3().crossVectors(ahead, up).normalize();
    out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ahead, side.clone().cross(ahead), side));
  }
  function put(at: THREE.Vector3, to: THREE.Vector3, up: THREE.Vector3) {
    steer(to, up, group.quaternion);
    group.position.copy(at);
    group.scale.setScalar(size);
    group.visible = true;
    time = 0;
  }
  return {
    group,
    busy: () => (mode !== 'away' && mode !== 'hold') || gone < FLASH,
    passing: () => mode === 'pass',
    launch(camera, far) {
      ready();
      const at = (x: number, y: number) => new V3(x, y, 0.5).unproject(camera).sub(camera.position).normalize();
      from.copy(at(-1.15, 0.5)).multiplyScalar(far * 1.7).add(camera.position);
      way.copy(at(0.5, 0.66)).multiplyScalar(far * 2.1).add(camera.position).sub(from);
      size = far * 1.8 * Math.tan((camera.fov * Math.PI) / 360) * 0.075 * Math.min(1.3, Math.max(0.75, camera.aspect));
      // seen a little from above, with its nose where it is going
      put(from, way, new V3(0, 1, 0).applyQuaternion(camera.quaternion).addScaledVector(at(0, 0), -0.55));
      mode = 'pass';
    },
    hold(at, to, up, large) {
      ready();
      size = large;
      put(at, to, up);
      mode = 'hold';
    },
    leave(camera) {
      if (mode !== 'hold') return;
      // it turns its back to you, and then it is gone
      const out = new V3(), side = new V3().set(1, 0, 0).applyQuaternion(camera.quaternion);
      camera.getWorldDirection(out);
      old.copy(group.quaternion);
      const right = Math.sign(side.dot(ahead)) || 1;
      steer(out.multiplyScalar(0.8).addScaledVector(side, right * 0.42).addScaledVector(new V3(0, 1, 0).applyQuaternion(camera.quaternion), 0.2), new V3(0, 1, 0).applyQuaternion(camera.quaternion).addScaledVector(side, right * 0.25), next);
      from.copy(group.position);
      way.set(0, 0, 0);
      time = 0;
      mode = 'turn';
    },
    through(at, line) {
      const turn = group.quaternion.clone().invert(), o = at.clone().sub(group.position).applyQuaternion(turn).divideScalar(size), d = line.clone().applyQuaternion(turn).normalize(), p = new V3(), q = new V3(), half = new V3();
      let enter = Infinity, exit = -Infinity;
      for (const [x, y, z, a, b, c] of PARTS) {
        half.set(a, b, c);
        p.copy(o).sub(q.set(x, y, z)).divide(half);
        q.copy(d).divide(half);
        const l = q.lengthSq(), m = p.dot(q), n = m * m - l * (p.lengthSq() - 1);
        if (n < 0) continue;
        const e = Math.sqrt(n);
        if (e < m) continue;
        enter = Math.min(enter, (-m - e) / l);
        exit = Math.max(exit, (-m + e) / l);
      }
      return exit > 0 ? { enter: enter * size, exit: exit * size } : null;
    },
    move(dt, seconds, camera, dots) {
      if (gone < FLASH) {
        gone += dt;
        spark.visible = gone < FLASH;
        spark.material.uniforms.at!.value = Math.min(1, gone / FLASH);
        spark.material.uniforms.dots!.value = dots;
      }
      if (mode === 'away') return;
      if (mode === 'turn') {
        time += dt;
        const t = Math.min(1, time / TURNS), k = t * t * (3 - 2 * t);
        group.quaternion.slerpQuaternions(old, next, k);
        group.position.copy(from).addScaledVector(ahead, size * 0.5 * t ** 3);
        if (t >= 1) { mode = 'jump'; from.copy(group.position); time = PASS; }
      }
      if (mode === 'pass' || mode === 'jump') {
        time += dt;
        const jump = Math.max(0, time - PASS) / WARP;
        if (jump >= 1) { mode = 'away'; group.visible = false; gone = 0; spark.position.copy(group.position); return; }
        group.scale.set(size * (1 + 9 * jump ** 2), size * (1 - 0.85 * jump), size * (1 - 0.85 * jump));
        group.position.copy(from).addScaledVector(way, Math.min(1, time / PASS)).addScaledVector(ahead, jump ** 3 * size * 26);
      }
      group.updateMatrixWorld(true);
      const u = hull!.material.uniforms, back = new THREE.Matrix4().copy(hull!.matrixWorld).invert();
      (u.eye!.value as THREE.Vector3).copy(camera.position).applyMatrix4(back);
      (u.sun!.value as THREE.Vector3).set(0, 0, 0).applyMatrix4(back).normalize();
      // as if some of it falls in from above, otherwise the largest side would often lie in the dark
      u.sun!.value.y += 0.7;
      u.time!.value = lights!.material.uniforms.time!.value = seconds;
      lights!.material.uniforms.dots!.value = dots;
    }
  };
}
