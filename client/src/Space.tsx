import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { reducedMotion } from './theme.ts';

/** Два цвета каждой планеты, порядок совпадает с цветами игроков в styles.css. */
const PLANETS: [string, string][] = [
  ['#ff8a5c', '#7a2418'], ['#6fb4ff', '#173a86'], ['#7fe0a8', '#14533f'], ['#ffd166', '#8a4b12'], ['#c79bff', '#43208a'],
  ['#ff8fb8', '#7d1b4c'], ['#67e3e0', '#0d4a5c'], ['#e9e3d6', '#6d6257'], ['#ff6b6b', '#5a1030'], ['#b6d84c', '#3f5312'],
];

const NOISE = `
float h(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),
mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n(p);p*=2.03;a*=.5;}return s;}`;

const surfaceVert = `varying vec3 vP;varying vec3 vN;varying vec3 vV;
void main(){vP=position;vN=normalize(mat3(modelMatrix)*normal);vec4 w=modelMatrix*vec4(position,1.);vV=normalize(cameraPosition-w.xyz);gl_Position=projectionMatrix*viewMatrix*w;}`;
const surfaceFrag = `uniform vec3 a;uniform vec3 b;uniform float seed;uniform float gas;varying vec3 vP;varying vec3 vN;varying vec3 vV;${NOISE}
void main(){vec3 p=normalize(vP);vec3 q=p*mix(vec3(2.4),vec3(1.,5.5,1.),gas)+seed;
float f=fbm(q+fbm(q*1.7)*1.3);vec3 c=mix(b,a,smoothstep(.28,.72,f));c=mix(c,vec3(1.),.22*smoothstep(.62,.85,fbm(q*2.6+4.)));
float l=dot(normalize(vN),normalize(vec3(-.65,.5,.55)));float d=smoothstep(-.18,.85,l);
float rim=pow(1.-max(dot(vN,vV),0.),3.);
gl_FragColor=vec4(c*(d*1.05+.025)+a*rim*(d*.9+.06),1.);
#include <colorspace_fragment>
}`;
const haloFrag = `uniform vec3 a;varying vec3 vN;varying vec3 vV;varying vec3 vP;
void main(){float e=max(dot(-vN,vV),0.);float l=smoothstep(-.4,.8,dot(-vN,normalize(vec3(.65,-.5,-.55))));
gl_FragColor=vec4(a,pow(e,3.2)*(.25+.75*l)*1.3);}`;
const ringFrag = `uniform vec3 a;varying vec3 vP;float s(float x){return fract(sin(floor(x)*91.7)*4375.5);}
void main(){float r=length(vP.xy);float k=(r-1.45)/.95;float g=mix(s(r*38.),s(r*13.),.5);
gl_FragColor=vec4(mix(a,vec3(1.),.35),g*.55*smoothstep(0.,.08,k)*smoothstep(1.,.85,k));}`;
const ringVert = `varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`;

// Звёзды бесконечны: поле заворачивается вокруг камеры, поэтому глубина честная.
const starVert = `uniform vec3 cam;uniform float t;uniform float dpr;attribute float s;varying float o;varying float hue;const float S=150.;
void main(){vec3 p=mod(position-cam+S*.5,S)-S*.5;float d=length(p);vec4 m=viewMatrix*vec4(p+cam,1.);gl_Position=projectionMatrix*m;
gl_PointSize=dpr*clamp(s*120./max(1.,-m.z),1.1,7.);hue=fract(s*7.3);
o=smoothstep(75.,45.,d)*smoothstep(1.5,7.,d)*(.55+.45*sin(t*(.5+s)+s*40.));}`;
const starFrag = `varying float o;varying float hue;void main(){float r=length(gl_PointCoord-.5);
gl_FragColor=vec4(mix(vec3(.68,.8,1.),vec3(1.,.9,.78),step(.75,hue)),o*smoothstep(.5,.08,r));}`;

const spot = (i: number) => new THREE.Vector3(Math.cos(i * 2.4) * 34, Math.sin(i * 1.7) * 15, -i * 27);

function createScene(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
  const dpr = Math.min(devicePixelRatio, 1.75);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor('#05061a');
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
  const trash: { dispose(): void }[] = [renderer];
  const keep = <T extends { dispose(): void }>(x: T) => { trash.push(x); return x; };

  const N = innerWidth < 700 ? 2200 : 4200;
  const pos = new Float32Array(N * 3), size = new Float32Array(N);
  for (let i = 0; i < N; i++) { for (let k = 0; k < 3; k++) pos[i * 3 + k] = Math.random() * 150; size[i] = 0.35 + Math.random() ** 6 * 2.4; }
  const starGeo = keep(new THREE.BufferGeometry());
  starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  starGeo.setAttribute('s', new THREE.BufferAttribute(size, 1));
  const stars = keep(new THREE.ShaderMaterial({ vertexShader: starVert, fragmentShader: starFrag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { cam: { value: camera.position }, t: { value: 0 }, dpr: { value: dpr } } }));
  const field = new THREE.Points(starGeo, stars);
  field.frustumCulled = false;
  scene.add(field);

  const ball = keep(new THREE.SphereGeometry(1, 64, 48));
  const disc = keep(new THREE.RingGeometry(1.45, 2.4, 96, 1));
  const planets = PLANETS.map(([a, b], i) => {
    const g = new THREE.Group();
    g.position.copy(spot(i));
    g.scale.setScalar(2.3 + ((i * 5) % 4) * 0.3);
    const ca = new THREE.Color(a), cb = new THREE.Color(b);
    const body = new THREE.Mesh(ball, keep(new THREE.ShaderMaterial({ vertexShader: surfaceVert, fragmentShader: surfaceFrag, uniforms: { a: { value: ca }, b: { value: cb }, seed: { value: i * 7.1 }, gas: { value: i % 2 } } })));
    const halo = new THREE.Mesh(ball, keep(new THREE.ShaderMaterial({ vertexShader: surfaceVert, fragmentShader: haloFrag, side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { a: { value: ca } } })));
    halo.scale.setScalar(1.16);
    g.add(halo, body);
    if (i % 3 === 1) {
      const ring = new THREE.Mesh(disc, keep(new THREE.ShaderMaterial({ vertexShader: ringVert, fragmentShader: ringFrag, side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { a: { value: ca } } })));
      ring.rotation.set(-1.25, 0.25, 0);
      g.add(ring);
    }
    scene.add(g);
    return { g, body };
  });

  const calm = reducedMotion();
  const goalPos = new THREE.Vector3(), goalLook = new THREE.Vector3(), look = new THREE.Vector3(), vel = new THREE.Vector3(), lookVel = new THREE.Vector3(), tmp = new THREE.Vector3();
  let tone: number | null = null, placed = false;

  function aim() {
    const portrait = innerWidth < innerHeight;
    if (tone === null) {
      // Вне хода смотрим на первую планету издалека.
      const p = spot(1);
      goalPos.copy(p).add(tmp.set(0, 0.6, portrait ? 17 : 12.5));
      goalLook.copy(p).add(portrait ? tmp.set(-0.9, 1.6, 0) : tmp.set(-4.2, 0.9, 0));
    } else {
      const p = spot(tone % PLANETS.length);
      goalPos.copy(p).add(tmp.set(1.5, 1, portrait ? 13 : 9.5));
      goalLook.copy(p).add(portrait ? tmp.set(-0.9, -2.6, 0) : tmp.set(-3.4, -0.6, 0));
    }
    if (!placed) { camera.position.copy(goalPos); look.copy(goalLook); placed = true; }
  }

  /** Пружина с критическим затуханием: разгон и торможение без рывков, полёт можно перенаправить. */
  function follow(x: THREE.Vector3, v: THREE.Vector3, goal: THREE.Vector3, w: number, dt: number) {
    tmp.copy(x).sub(goal);
    const e = Math.exp(-w * dt);
    const k = v.clone().addScaledVector(tmp, w).multiplyScalar(dt);
    v.addScaledVector(k, -w).multiplyScalar(e);
    x.copy(goal).add(tmp.add(k).multiplyScalar(e));
  }

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    aim();
    if (calm) frame(performance.now());
  }

  let raf = 0, prev = performance.now();
  function frame(now: number) {
    const dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    const t = now / 1000;
    if (calm) { camera.position.copy(goalPos); look.copy(goalLook); } else {
      follow(camera.position, vel, goalPos, 2.3, dt);
      follow(look, lookVel, goalLook, 2.9, dt);
    }
    camera.fov = 45 + Math.min(26, vel.length() * 0.9);
    camera.updateProjectionMatrix();
    camera.lookAt(look.x + (calm ? 0 : Math.sin(t * 0.13) * 0.18), look.y + (calm ? 0 : Math.cos(t * 0.17) * 0.12), look.z);
    stars.uniforms.t!.value = calm ? 0 : t;
    planets.forEach(({ body }, i) => { body.rotation.y = calm ? i : t * 0.035 + i; });
    renderer.render(scene, camera);
    if (!calm && !document.hidden) raf = requestAnimationFrame(frame);
  }
  const wake = () => { if (!document.hidden && !calm) { cancelAnimationFrame(raf); prev = performance.now(); raf = requestAnimationFrame(frame); } };
  addEventListener('resize', resize);
  document.addEventListener('visibilitychange', wake);
  resize();
  wake();

  return {
    focus(next: number | null) { tone = next; aim(); if (calm) frame(performance.now()); },
    dispose() {
      cancelAnimationFrame(raf);
      removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', wake);
      trash.forEach((x) => x.dispose());
    },
  };
}

export default function Space({ tone }: { tone: number | null }) {
  const holder = useRef<HTMLDivElement>(null);
  const api = useRef<ReturnType<typeof createScene> | null>(null);
  useEffect(() => {
    const canvas = document.createElement('canvas');
    holder.current!.append(canvas);
    // Нет WebGL: остаётся простой тёмный фон со звёздами из CSS.
    try { api.current = createScene(canvas); } catch { canvas.remove(); }
    return () => { api.current?.dispose(); api.current = null; canvas.remove(); };
  }, []);
  useEffect(() => { api.current?.focus(tone); }, [tone]);
  return <div className="space" ref={holder} aria-hidden="true" />;
}
