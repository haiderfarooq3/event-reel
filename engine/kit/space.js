// event-reel space: Earth (NASA Blue Marble texture, day/night terminator, blue atmosphere rim) and the Moon (NASA LRO colour map).
// Both are public domain NASA imagery, bundled small in engine/textures (bigger ones can be set in piece.json).
import * as THREE from 'three';
import { mat, glow, mesh, clamp, DEG, v3 } from './core.js';

// a point on a sphere of radius r from lon/lat (degrees); matches three's SphereGeometry UV layout
export function lonLat(lon, lat, r = 1) { const phi = (90 - lat) * DEG, th = (lon + 180) * DEG; return new THREE.Vector3(-r * Math.sin(phi) * Math.cos(th), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(th)); }

// earth({ at, radius, spin (deg/s), tilt, face: [lon, lat] turned to the camera side (+z), clouds: 0..1, night: true })
export function earth(S, o = {}) {
  const r = o.radius ?? 10, g = new THREE.Group(); g.position.set(...(o.at || [0, 0, 0]));
  const tex = S.textures.earth; S.usedEarth = true;
  const sunDir = (S.sunDir || new THREE.Vector3(1, 0.3, 0.5)).clone().normalize();
  // day side lit by the sun, night side dark blue with a soft terminator; specular glint on the oceans
  const m = new THREE.ShaderMaterial({
    uniforms: { map: { value: tex }, sun: { value: sunDir }, night: { value: o.night === false ? 0 : 1 }, glint: { value: o.glint ?? 0 } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vW; void main(){ vUv = uv; vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform sampler2D map; uniform vec3 sun; uniform float night, glint; varying vec2 vUv; varying vec3 vN; varying vec3 vW;
      void main(){ vec3 c = texture2D(map, vUv).rgb; vec3 N = normalize(vN); float d = dot(N, normalize(sun));
        float day = smoothstep(-0.12, 0.25, d); vec3 lit = c * (0.08 + 1.25*max(d,0.0));
        float ocean = smoothstep(0.12, 0.02, c.r + c.g*0.5 - c.b*0.6); vec3 V = normalize(cameraPosition - vW); vec3 H = normalize(normalize(sun) + V);
        lit += vec3(1.0,0.95,0.85) * pow(max(dot(N,H),0.0), 900.0) * 0.12 * ocean * day * glint;
        vec3 dark = c * 0.025 + vec3(0.004,0.008,0.02);
        vec3 col = mix(dark, lit, mix(1.0, day, night));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 96, 64), m); g.add(ball);
  // atmosphere: a fresnel shell, brighter on the sunlit limb
  const am = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.BackSide,
    uniforms: { sun: { value: sunDir }, col: { value: new THREE.Color(o.air || '#5aa8ff') }, k: { value: o.airStrength ?? 1.0 } },
    vertexShader: `varying vec3 vN; varying vec3 vW; void main(){ vN = normalize(mat3(modelMatrix)*normal); vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 sun, col; uniform float k; varying vec3 vN; varying vec3 vW; void main(){ vec3 V = normalize(cameraPosition - vW); float f = pow(1.0 - abs(dot(normalize(vN), V)), 2.2); float lit = smoothstep(-0.4, 0.5, dot(normalize(vN), normalize(sun))); float a = f * (0.25 + 1.1*lit) * k; gl_FragColor = vec4(col*a*1.6, a); }` });
  const air = new THREE.Mesh(new THREE.SphereGeometry(r * 1.035, 64, 48), am); g.add(air);
  // turn so a lon/lat faces +z (toward a camera on the +z side), then spin
  const face = o.face || [0, 0];
  const base = new THREE.Euler(face[1] * DEG, -(face[0] + 90) * DEG, 0, 'XYZ');
  ball.rotation.copy(base);
  g.rotation.z = (o.tilt ?? 0) * DEG;
  S.scene.add(g);
  if (o.spin) S.every((t) => { ball.rotation.y = base.y + t * o.spin * DEG; });
  const api = { group: g, ball, radius: r, pos: () => g.getWorldPosition(new THREE.Vector3()),
    // world position of a lon/lat point on the surface (for labels and pins), lifted by h radii
    at: (lon, lat, h = 0) => { const p = lonLat(lon, lat, r * (1 + h)); p.applyEuler(ball.rotation); return p.add(g.position); } };
  return api;
}

// moon({ at, radius, face: [lon, lat], spin })
export function moon(S, o = {}) {
  const r = o.radius ?? 2.7, g = new THREE.Group(); g.position.set(...(o.at || [0, 0, 0])); S.usedMoon = true;
  const m = mat({ color: '#ffffff', map: S.textures.moon, rough: 0.98, metal: 0 }); m.envMapIntensity = 0.05;
  const ball = mesh(new THREE.SphereGeometry(r, 96, 64), m, { cast: false, receive: false }); g.add(ball);
  const face = o.face || [0, 0]; ball.rotation.set(face[1] * DEG, -(face[0] + 90) * DEG, 0);
  S.scene.add(g);
  if (o.spin) S.every((t) => { ball.rotation.y = -(face[0] + 90) * DEG + t * o.spin * DEG; });
  return { group: g, ball, radius: r, pos: () => g.getWorldPosition(new THREE.Vector3()), at: (lon, lat, h = 0) => { const p = lonLat(lon, lat, r * (1 + h)); p.applyEuler(ball.rotation); return p.add(g.position); } };
}
