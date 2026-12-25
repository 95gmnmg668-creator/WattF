import * as THREE from 'three';

// Colours stay as they are in the maps, without any conversion.

const NOISE = `
float hash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float cloud(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*noise(p);p=p*2.03+7.1;a*=.5;}return s+.015;}`;

/** The same noise with its slope in yzw, for the small bumps that no map holds. */
const SLOPE = `
vec4 slope(vec3 x){vec3 i=floor(x),f=fract(x),u=f*f*(3.-2.*f),d=6.*f*(1.-f);
 float a=hash(i),b=hash(i+vec3(1,0,0)),c=hash(i+vec3(0,1,0)),e=hash(i+vec3(1,1,0)),g=hash(i+vec3(0,0,1)),h=hash(i+vec3(1,0,1)),j=hash(i+vec3(0,1,1)),k=hash(i+vec3(1,1,1));
 float p=b-a,q=c-a,r=g-a,s=a-b-c+e,t=a-c-g+j,v=a-b-g+h,w=-a+b+c-e+g-h-j+k;
 return vec4(a+p*u.x+q*u.y+r*u.z+s*u.x*u.y+t*u.y*u.z+v*u.z*u.x+w*u.x*u.y*u.z,d*vec3(p+s*u.y+v*u.z+w*u.y*u.z,q+t*u.z+s*u.x+w*u.z*u.x,r+v*u.x+t*u.y+w*u.x*u.y));}`;

const BALL = `
varying vec2 vUv;varying vec3 vN,vW,vT,vL;
void main(){vUv=uv;vL=position;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;mat3 m=mat3(modelMatrix);
 // the large planets are flattened, and then the normal does not follow the same scale
 vN=normalize(m*(normal/vec3(dot(m[0],m[0]),dot(m[1],m[1]),dot(m[2],m[2]))));
 vT=normalize(m*vec3(normal.z,0.,-normal.x)+1e-5);gl_Position=projectionMatrix*viewMatrix*w;}`;

type Air = readonly [number, number, number, number];
type Map = THREE.Texture | null;
export interface Maps { map: Map; relief: Map; water: Map; clouds: Map; lights: Map; ring: Map }
/** Ring from and to, in radii of Saturn: exactly the piece that the picture of the rings holds. */
export const RING = [1.241, 2.274] as const;
const RINGS = `vec4 ringAt(sampler2D ring,float d){return texture2D(ring,vec2((d-${RING[0]})/${(RING[1] - RING[0]).toFixed(4)},.5));}`;

/**
 * A planet, lit by the sun in the middle. `fine` fades in the sharp maps, `near` the small detail that is drawn on top of them.
 * `wind` is for planets where only clouds can be seen: how strongly they swirl.
 */
export function planet(maps: Maps, air: Air | undefined, wind: number | undefined, radius: number, pole: THREE.Vector3, centre: THREE.Vector3) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...Object.fromEntries(Object.entries(maps).map(([name, value]) => [name, { value }])), sharp: { value: null }, sharpRelief: { value: null }, fine: { value: 0 }, near: { value: 0 },
      time: { value: 0 }, night: { value: 0 }, wind: { value: wind ?? 0 }, radius: { value: radius }, pole: { value: pole }, centre: { value: centre }, air: { value: new THREE.Vector4(...(air ?? [0, 0, 0, 0])) }
    },
    defines: { ...(wind ? { WIND: 1 } : { ROCK: 1 }), ...(maps.water && { EARTH: 1 }), ...(maps.ring && { RING: 1 }) },
    vertexShader: BALL,
    fragmentShader: `
varying vec2 vUv;varying vec3 vN,vW,vT,vL;uniform sampler2D map,relief,water,clouds,lights,ring,sharp,sharpRelief;uniform vec4 air;uniform float time,radius,night,fine,near,wind;uniform vec3 pole,centre;
${NOISE}${SLOPE}${RINGS}
float grey(vec3 c){return dot(c,vec3(.35,.5,.15));}
void main(){
 vec3 N=normalize(vN),V=normalize(cameraPosition-vW),S=normalize(-vW),G=N,q=normalize(vL);
 vec3 T=normalize(vT-N*dot(vT,N)),B=cross(N,T);
 float level=max(length(q.xz),.08),flat_=dot(G,S),facing=max(dot(G,V),0.);
 // a step over the ground towards the sun and towards the eye, on the map
 vec2 toMap=vec2(.15915/level,.31831),toSun=vec2(dot(S,T),dot(S,B))*toMap,toEye=vec2(dot(V,T),dot(V,B))*toMap;
 vec3 c;float light;
 #ifdef ROCK
 c=texture2D(map,vUv).rgb;vec3 r=texture2D(relief,vUv).xyz;
 if(fine>0.){r=mix(r,texture2D(sharpRelief,vUv).xyz,fine);c=mix(c,texture2D(sharp,vUv).rgb,fine);}
 r=r*2.-1.;float land=1.;
 #ifdef EARTH
 float sea=texture2D(water,vUv).r;land=1.-sea;r.xy*=land;
 #endif
 if(near>0.){
  vec4 k=slope(q*71.)+slope(q*163.+4.)*vec4(.6,vec3(.9))+slope(q*370.+9.)*vec4(.35,vec3(.9));vec3 e=k.yzw-q*dot(k.yzw,q);
  vec3 east=normalize(vec3(q.z,0.,-q.x)+1e-5);r.xy-=vec2(dot(e,east),dot(e,cross(q,east)))*(.022+.09*min(length(r.xy),.6))*near*land;c*=1.+(k.x-.97)*.16*near*land;}
 N=normalize(T*r.x+B*r.y+G*max(r.z,.2));
 light=pow(max(dot(N,S),0.),.74)*1.42*smoothstep(-.05,.12,flat_);
 #endif
 #ifdef WIND
 // the clouds of neighbouring belts pass each other. Two copies take turns, so nothing ever gets torn apart
 float belt=sin(q.y*21.)+.6*sin(q.y*47.+1.),one=fract(time*.012),two=fract(one+.5);vec2 curl=vec2(0.);
 if(near>0.){vec3 p=vec3(q.x*13.,q.y*34.,q.z*13.);float a=cloud(p+vec3(0.,time*.01,0.)),b=cloud(p*2.1+a*3.+20.);curl=(vec2(a,b)-.47)*vec2(.02,.009)*wind*near;}
 vec2 at=vUv+curl,go=vec2(belt*.007*wind,0.);
 vec3 c1=texture2D(map,at+go*(one-.5)).rgb,c2=texture2D(map,at+go*(two-.5)).rgb;c=mix(c1,c2,abs(one*2.-1.));
 float high=grey(c)-grey(texture2D(map,at+toSun*.012).rgb);
 if(near>0.){vec3 p=vec3(q.x*11.,q.y*46.,q.z*11.);float a=cloud(p+vec3(curl*150.,time*.012)),b=cloud(p*2.3+a*4.+5.);float streak=(a*.65+b*.35-.47)*near*wind;c*=1.+streak*.4;high+=streak*.05;}
 light=pow(max(flat_+high*.9*(1.-.5*flat_),0.),.78)*1.1*smoothstep(-.05,.1,flat_)*(.42+.58*pow(facing,.45));
 #endif
 vec3 warm=mix(vec3(1.,.5,.27),vec3(1.),smoothstep(-.03,.34,flat_)),lit=mix(vec3(1.),warm,min(1.,air.w))*light;
 #ifdef EARTH
 // the clouds float above the ground: they shift when you look from the side, and their shadow falls beside them
 vec2 drift=vec2(time*.00025,0.),up=vUv+drift+toEye*.011/max(facing,.3);
 float cover=texture2D(clouds,up).r,shade=texture2D(clouds,vUv+drift+toSun*.017/max(flat_,.25)).r,rise=cover-texture2D(clouds,up+toSun*.012).r;
 if(near>0.){vec3 p=q*30.;float a=cloud(p+time*.01),b=cloud(p*3.4+a*3.);float f=(a*.45+b*.55-.47)*near;cover=clamp(cover+f*1.5*smoothstep(.03,.35,cover)*(1.1-cover),0.,1.);rise+=f*.35;}
 cover=smoothstep(.05,.66,cover);
 vec3 H=normalize(S+V);float glint=pow(max(dot(G,H),0.),110.)*.7+pow(max(dot(G,H),0.),16.)*.05;
 c=c*lit*(1.-smoothstep(.1,.9,shade)*.6)+sea*vec3(1.,.84,.6)*glint*(1.-shade)*smoothstep(0.,.2,flat_);
 float top=pow(max(flat_+rise*.75,0.),.75)*1.12*smoothstep(-.09,.1,flat_);
 c=mix(c,mix(vec3(.62,.72,.9),vec3(1.),smoothstep(.1,.75,top))*warm*top,cover*.94);
 c+=vec3(1.,.66,.3)*texture2D(lights,vUv).r*smoothstep(.02,-.16,flat_)*(1.-cover*.8)*1.1;
 c+=night*texture2D(map,vUv).rgb;
 #else
 #ifdef RING
 vec3 p=vW-centre;float t=-dot(p,pole)/dot(S,pole);
 if(t>0.){float d=length(p+S*t)/radius;if(d>${RING[0]}&&d<${RING[1]})lit*=1.-.86*ringAt(ring,d).a;}
 #endif
 c*=lit+.006+night;
 #endif
 // the air: a thin veil over the disc, thicker towards the edge
 float rim=1.-facing,day=smoothstep(-.2,.4,flat_);
 c=mix(c,air.rgb*day*.8,min(.85,air.w*(.05+.6*pow(rim,3.6)))*day);c+=air.rgb*warm*air.w*pow(rim,6.)*day*.35;
 gl_FragColor=vec4(c,1.);}`
  });
}

/** The light in the atmosphere just outside the edge: bright against the ground, and quickly gone. */
export const glow = (air: Air, reach: number) => new THREE.ShaderMaterial({
  uniforms: { air: { value: new THREE.Vector4(...air) }, reach: { value: reach } },
  side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: BALL,
  fragmentShader: `varying vec3 vN,vW;uniform vec4 air;uniform float reach;
void main(){vec3 N=normalize(vN),V=normalize(cameraPosition-vW),S=normalize(-vW);
 float along=clamp(-dot(N,V)/sqrt(1.-1./(reach*reach)),0.,1.),low=dot(N,S),a=(pow(along,3.)*.45+pow(along,9.)*.5)*smoothstep(-.3,.45,low);
 vec3 c=mix(vec3(1.,.5,.25),air.rgb,smoothstep(-.2,.25,low));
 gl_FragColor=vec4(c*a*air.w*.7,1.);}`
});

export const rings = (ring: Map, radius: number, pole: THREE.Vector3, centre: THREE.Vector3) => new THREE.ShaderMaterial({
  uniforms: { ring: { value: ring }, centre: { value: centre }, radius: { value: radius }, pole: { value: pole }, near: { value: 0 } },
  side: THREE.DoubleSide, transparent: true, depthWrite: false, vertexShader: BALL,
  fragmentShader: `varying vec3 vW,vL;uniform sampler2D ring;uniform vec3 centre,pole;uniform float radius,near;${NOISE}${RINGS}
void main(){float d=length(vL.xy);vec4 k=ringAt(ring,d);
 vec3 p=vW-centre,S=normalize(-vW),V=normalize(cameraPosition-vW);float along=dot(p,S),off=length(p-S*along)/radius;
 // the shadow of the planet, a little softer further away
 float soft=.012+.02*max(-along/radius,0.),shade=along<0.?smoothstep(.965-soft,.965+soft,off):1.;
 float same=step(0.,dot(S,pole)*dot(V,pole)),fine=1.;
 // thinner ringlets than the picture holds, as far as the screen can show them
 float w=fwidth(d);if(near>0.)fine+=((noise(vec3(d*420.,3.,1.))-.5)*smoothstep(.5,.15,w*420.)+(noise(vec3(d*1100.,7.,2.))-.5)*.7*smoothstep(.5,.15,w*1100.))*.34*near;
 // seen from the dark side only the thin parts let light through
 float light=mix(k.a*(1.-k.a)*1.7+.06,.12+k.a*1.05,same);
 gl_FragColor=vec4(k.rgb*fine*light*(shade*.985+.015),smoothstep(0.,.62,k.a*mix(1.,fine,.6)));}`
});

/** The surface of the sun churns slowly. */
export const sun = (map: Map) => new THREE.ShaderMaterial({
  uniforms: { map: { value: map }, time: { value: 0 } }, vertexShader: BALL,
  fragmentShader: `varying vec2 vUv;varying vec3 vN,vW,vL;uniform sampler2D map;uniform float time;${NOISE}
void main(){vec3 V=normalize(cameraPosition-vW),q=normalize(vL);float m=max(dot(normalize(vN),V),0.);
 float a=cloud(q*5.+time*.03),b=cloud(q*22.+a*2.5-time*.06);
 vec3 k=texture2D(map,vUv+vec2(a,b)*.012).rgb;float h=dot(k,vec3(.5,.4,.1))*.62+b*.5;
 vec3 c=mix(vec3(.72,.16,.01),vec3(1.,.58,.12),smoothstep(.25,.6,h));c=mix(c,vec3(1.,.93,.68),smoothstep(.62,1.02,h));
 c*=.5+.6*pow(m,.6);c+=vec3(1.,.42,.08)*pow(1.-m,3.)*.55;gl_FragColor=vec4(c,1.);}`
});

/** The light around the sun: a flat piece that always faces you. The rays stop where they can no longer be seen, which saves most of the work. */
export const corona = () => new THREE.ShaderMaterial({
  uniforms: { time: { value: 0 }, strength: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: `varying vec2 vP;void main(){vP=position.xy;vec4 m=modelViewMatrix*vec4(0.,0.,0.,1.);m.xy+=position.xy*length(modelMatrix[0].xyz);gl_Position=projectionMatrix*m;}`,
  fragmentShader: `varying vec2 vP;uniform float time,strength;${NOISE}
void main(){float r=length(vP);if(r>1.)discard;float s=r*7.,a=0.;vec2 d=vP/max(r,.001);
 if(s>=1.&&s<3.6){float ray=cloud(vec3(d*2.6,time*.03))*.75+cloud(vec3(d*9.,s*.25-time*.06))*.5;a=exp(-(s-1.)*2.4)*(.35+ray*1.25)*smoothstep(3.6,3.,s);}
 a+=.3*exp(-max(s-.9,0.)*.95)+.05*(1.-r);a*=smoothstep(1.,.45,r)*strength;
 gl_FragColor=vec4(mix(vec3(1.,.42,.1),vec3(1.,.85,.6),clamp(a*1.2,0.,1.))*a,1.);}`
});

/** The Milky Way in its real place, drawn once on a ball around everything. */
export const milkyWay = (pole: THREE.Vector3, core: THREE.Vector3) => new THREE.ShaderMaterial({
  uniforms: { pole: { value: pole }, core: { value: core } }, depthTest: false, depthWrite: false,
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
  fragmentShader: `varying vec2 vUv;uniform vec3 pole,core;${NOISE}
void main(){float f=vUv.x*6.2831853,t=(1.-vUv.y)*3.1415927;vec3 d=vec3(-cos(f)*sin(t),cos(t),sin(f)*sin(t));
 float b=dot(d,pole),k=dot(d,core),n=cloud(d*3.2+3.),m=cloud(d*9.+n*2.);
 float wide=.13+.12*smoothstep(.55,1.,k),band=exp(-pow((b+(n-.5)*.11)/wide,2.));
 float light=band*(.3+.7*smoothstep(-.6,1.,k))*(.45+m*1.1);
 float dust=exp(-pow((b+(m-.5)*.1)/.034,2.))*smoothstep(.3,.62,cloud(d*6.5+11.));
 light*=1.-.82*dust;
 vec3 c=mix(vec3(.42,.5,.72),vec3(.95,.78,.6),smoothstep(.2,1.,k))*light*.5;
 c+=vec3(.55,.14,.2)*band*smoothstep(.62,.8,cloud(d*7.+31.))*.12;
 c+=(hash(d*913.)-.5)*.006;gl_FragColor=vec4(max(c,0.),1.);}`
});

export const starDots = (ratio: number) => new THREE.ShaderMaterial({
  uniforms: { ratio: { value: ratio }, gain: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: 'attribute vec3 tint;attribute float wide;uniform float ratio,gain;varying vec3 vK;void main(){vK=tint*gain;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=max(wide*ratio*1.25*(.6+.4*gain),2.);}',
  fragmentShader: 'varying vec3 vK;void main(){float r=length(gl_PointCoord-.5)*2.;float a=exp(-r*r*5.)*1.25*smoothstep(1.,.7,r);gl_FragColor=vec4(vK*a,1.);}'
});

/** A small moon: one colour, lit by the sun. */
export const pebble = (color: number) => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color().setHex(color, THREE.LinearSRGBColorSpace) } },
  vertexShader: 'varying vec3 vN,vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vN=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*w;}',
  fragmentShader: 'varying vec3 vN,vW;uniform vec3 color;void main(){gl_FragColor=vec4(color*(smoothstep(-.05,.6,dot(normalize(vN),normalize(-vW)))+.02),1.);}'
});

/**
 * What stands between you and the stars when you are outside: the air, and the ground with its hills. By day the blue lies over the stars like a veil.
 * `out` goes from 0 to 1 while you rise: the horizon sinks away and bends, and the air becomes a thin line.
 */
export const outside = (up: THREE.Vector3, sunny: THREE.Vector3, hills: THREE.Color, field: THREE.Color) => new THREE.ShaderMaterial({
  uniforms: { up: { value: up }, sunny: { value: sunny }, out_: { value: 0 }, through: { value: 0 }, lens: { value: 0 }, hill: { value: hills }, field: { value: field } }, side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false,
  vertexShader: 'varying vec3 vL;void main(){vL=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec3 vL;uniform vec3 up,sunny,hill,field;uniform float out_,through,lens;${NOISE}
void main(){vec3 d=normalize(vL),flat_=normalize(d-up*dot(d,up)+1e-5);float alt=dot(d,up),sun=dot(sunny,up),here=1.-out_;
 float day=smoothstep(-.12,.1,sun),low=smoothstep(-.32,-.06,sun)*(1.-smoothstep(.08,.35,sun)),edge=-sin(out_*1.2);
 float h=clamp(alt,0.,1.),side=.5+.5*dot(flat_,normalize(sunny-up*sun+1e-5));
 // the air: thick above the horizon, thin overhead
 vec3 sky=mix(mix(vec3(.13,.17,.27),vec3(.035,.055,.12),smoothstep(0.,.3,h)),mix(vec3(.56,.74,.94),vec3(.1,.27,.6),pow(h,.45)),day);
 float a=mix(.1+.72*exp(-h*7.),mix(.93,.8,h),day);
 float dusk=low*pow(side,2.5)*exp(-h*5.);sky=mix(sky,mix(vec3(.95,.42,.16),vec3(.32,.3,.5),smoothstep(0.,.35,h)),dusk*.85);a=max(a,dusk*.85);
 sky+=vec3(1.,.9,.7)*pow(max(dot(d,sunny),0.),90.)*day*.6+vec3(1.,.97,.9)*pow(max(dot(d,sunny),0.),2600.)*day;a*=here*here;
 // a thin blue line where the air ends, once you are above it
 float limb=exp(-max(alt-edge,0.)*46.)*smoothstep(0.,.25,out_);sky=mix(sky,mix(vec3(.2,.42,.85),vec3(.55,.78,1.),day),limb);a=max(a,limb*.7);
 // two rows of hills, the nearest is the darkest
 float far_=edge+(.012+.05*noise(flat_*4.+3.)+.012*noise(flat_*17.))*here,near_=edge+(-.035+.06*noise(flat_*2.6+9.)+.007*noise(flat_*70.))*here;
 float soft=max(fwidth(alt),.0008);
 float one=smoothstep(far_+soft,far_-soft,alt),two=smoothstep(near_+soft,near_-soft,alt);
 vec3 c=mix(mix(sky,hill,one),field,two);a=max(a,one);
 // looking through the ground, or through a telescope
 a*=1.-max(through*.88,lens*.94);
 gl_FragColor=vec4(c,a*(1.-smoothstep(.72,1.,out_)));}`
});

/**
 * A photograph in its real place in the sky. `light` lets it come up, and towards its edges it becomes the sky around it.
 * A sharper one on top covers what is under it, where the first one only adds its light to the stars.
 */
export const photo = (top: boolean) => new THREE.ShaderMaterial({
  uniforms: { map: { value: null }, light: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: top ? THREE.NormalBlending : THREE.AdditiveBlending,
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `varying vec2 vUv;uniform sampler2D map;uniform float light;void main(){vec2 p=abs(vUv*2.-1.);float r=pow(pow(p.x,4.)+pow(p.y,4.),.25),e=smoothstep(1.,${top ? '.7' : '.8'},r);vec3 c=texture2D(map,vUv).rgb;gl_FragColor=${top ? 'vec4(c,e*min(light,1.))' : 'vec4(c*e*light,1.)'};}`
});
