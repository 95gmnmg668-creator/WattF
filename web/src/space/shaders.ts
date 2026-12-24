import * as THREE from 'three';

// Colours stay as they are in the maps, without any conversion.

const NOISE = `
float hash(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);}
float cloud(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*noise(p);p=p*2.03+7.1;a*=.5;}return s+.015;}`;

const BALL = `
varying vec2 vUv;varying vec3 vN,vW,vT,vL;
void main(){vUv=uv;vL=position;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vN=normalize(mat3(modelMatrix)*normal);
 vT=normalize(mat3(modelMatrix)*vec3(normal.z,0.,-normal.x)+1e-5);gl_Position=projectionMatrix*viewMatrix*w;}`;

type Air = readonly [number, number, number, number];
type Map = THREE.Texture | null;

/** A planet, lit by the sun in the middle. */
export function planet(maps: { map: Map; relief: Map; water: Map; clouds: Map; ring: Map }, air: Air | undefined, radius: number, pole: THREE.Vector3, centre: THREE.Vector3) {
  return new THREE.ShaderMaterial({
    uniforms: { ...Object.fromEntries(Object.entries(maps).map(([name, value]) => [name, { value }])), time: { value: 0 }, night: { value: 0 }, radius: { value: radius }, pole: { value: pole }, centre: { value: centre }, air: { value: new THREE.Vector4(...(air ?? [0, 0, 0, 0])) } },
    defines: { ...(maps.relief && { RELIEF: 1 }), ...(maps.water && { WATER: 1 }), ...(maps.ring && { RING: 1 }) },
    vertexShader: BALL,
    fragmentShader: `
varying vec2 vUv;varying vec3 vN,vW,vT,vL;uniform sampler2D map,relief,water,clouds,ring;uniform vec4 air;uniform float time,radius,night;uniform vec3 pole,centre;
void main(){
 vec3 N=normalize(vN),V=normalize(cameraPosition-vW),S=normalize(-vW),G=N;
 #ifdef RELIEF
 vec3 r=texture2D(relief,vUv).xyz*2.-1.;vec3 T=normalize(vT-N*dot(vT,N)),B=cross(N,T);N=normalize(T*r.x*.55+B*r.y*.55+N*r.z);
 #endif
 float sun=dot(N,S),flat_=dot(G,S),light=smoothstep(-.06,.5,sun)*(.45+.6*max(sun,0.))*smoothstep(-.12,.06,flat_);
 vec3 c=texture2D(map,vUv).rgb;
 #ifdef WATER
 float sea=texture2D(water,vUv).r;c*=mix(1.12,.95,sea);
 float cover=texture2D(clouds,vUv+vec2(time*.00025,0.)).r,shade=texture2D(clouds,vUv+vec2(time*.00025+.004,0.)).r;
 vec3 H=normalize(S+V);c+=sea*vec3(1.,.86,.62)*pow(max(dot(G,H),0.),70.)*.75;
 c*=1.-shade*.45;c=mix(c,vec3(1.),smoothstep(.08,.85,cover)*.95);
 #endif
 #ifdef RING
 vec3 p=vW-centre;float t=-dot(p,pole)/dot(S,pole);
 if(t>0.){float d=length(p+S*t)/radius;if(d>1.15&&d<2.27)light*=1.-.75*texture2D(ring,vec2(d/2.27,.5)).a;}
 #endif
 float rim=1.-max(dot(G,V),0.);
 vec3 warm=mix(vec3(1.,.55,.32),vec3(1.),smoothstep(-.05,.32,flat_));
 c=c*(light*1.02*mix(vec3(1.),warm,min(1.,air.w))+.012+night);
 c+=air.rgb*air.w*pow(rim,3.2)*smoothstep(-.25,.45,flat_)*.75;
 gl_FragColor=vec4(c,1.);}`
  });
}

/** The light in the atmosphere just outside the edge. */
export const glow = (air: Air, reach: number) => new THREE.ShaderMaterial({
  uniforms: { air: { value: new THREE.Vector4(...air) }, reach: { value: reach } },
  side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: BALL,
  fragmentShader: `varying vec3 vN,vW;uniform vec4 air;uniform float reach;
void main(){vec3 N=normalize(vN),V=normalize(cameraPosition-vW),S=normalize(-vW);
 float along=-dot(N,V),b=sqrt(1.-1./(reach*reach)),a=pow(clamp(along/b,0.,1.),2.6)*smoothstep(-.35,.5,dot(N,S));
 gl_FragColor=vec4(air.rgb*a*air.w*.62,1.);}`
});

export const rings = (ring: Map, radius: number, pole: THREE.Vector3, centre: THREE.Vector3) => new THREE.ShaderMaterial({
  uniforms: { ring: { value: ring }, centre: { value: centre }, radius: { value: radius }, pole: { value: pole } },
  side: THREE.DoubleSide, transparent: true, depthWrite: false, vertexShader: BALL,
  fragmentShader: `varying vec3 vW,vL;uniform sampler2D ring;uniform vec3 centre,pole;uniform float radius;
void main(){float d=length(vL.xy);if(d<1.15||d>2.27)discard;vec4 k=texture2D(ring,vec2(d/2.27,.5));
 vec3 p=vW-centre,S=normalize(-vW),V=normalize(cameraPosition-vW);float along=dot(p,S),off=length(p-S*along)/radius;
 float shade=along<0.?smoothstep(.96,1.03,off):1.;
 float same=step(0.,dot(S,pole)*dot(V,pole)),fine=.9+.1*sin(d*190.)*sin(d*71.);
 gl_FragColor=vec4(k.rgb*vec3(2.05,1.9,1.62)*fine*mix(.45,1.,same)*(shade*.96+.04),k.a*1.1);}`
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
  uniforms: { ratio: { value: ratio } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  vertexShader: 'attribute vec3 tint;attribute float wide;uniform float ratio;varying vec3 vK;void main(){vK=tint;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=max(wide*ratio*1.25,2.);}',
  fragmentShader: 'varying vec3 vK;void main(){float r=length(gl_PointCoord-.5)*2.;float a=exp(-r*r*5.)*1.25*smoothstep(1.,.7,r);gl_FragColor=vec4(vK*a,1.);}'
});

/** A small moon: one colour, lit by the sun. */
export const pebble = (color: number) => new THREE.ShaderMaterial({
  uniforms: { color: { value: new THREE.Color().setHex(color, THREE.LinearSRGBColorSpace) } },
  vertexShader: 'varying vec3 vN,vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vN=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*viewMatrix*w;}',
  fragmentShader: 'varying vec3 vN,vW;uniform vec3 color;void main(){gl_FragColor=vec4(color*(smoothstep(-.05,.6,dot(normalize(vN),normalize(-vW)))+.02),1.);}'
});
