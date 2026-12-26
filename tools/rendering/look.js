// "Model" rendering (skill threejs-postprocessing: custom pass before OutputPass, in linear space)
// - grading: slight S-curve, saturation +8%, slightly cool shadows and warm highlights, soft vignetting;
// - miniature (tilt-shift): increasing blur outside a sharp horizontal band (Poisson 16 points), adjustable 0..1.
import * as THREE from 'three';
import { exposure } from './exposure.js';
import { lutU } from './grading.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

// A single non-finite HDR value can contaminate the five successive blurs, to the point of
// making the whole map transparent (Peyrou, zoom 8). Exclude it before the threshold,
// without limiting the intensity of valid lights, on the map as well as on foot.
export function makeBloom(w, h) {
  const bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0, 0.5, 0.78);
  const filter = bloom.materialHighPassFilter;
  filter.fragmentShader = filter.fragmentShader.replace('float v = luminance( texel.xyz );', `
    if (any(isnan(texel)) || any(isinf(texel))) texel = vec4(0.0);
    float v = luminance( texel.xyz );`);
  bloom.enabled = false;
  return bloom;
}

// A resize (phone rotation) frees the old buffers.
// Detach their handles before restoring, otherwise Three r187 would try
// to destroy them in the new context. Keep the passes and settings.
export function protectTargets(renderer,composer,ao,bloom){
  renderer.domElement.addEventListener('webglcontextlost',()=>{
    for(const rt of [composer.renderTarget1,composer.renderTarget2,
      ao.gtaoRenderTarget,ao.normalRenderTarget,ao.pdRenderTarget,
      bloom.renderTargetBright,...bloom.renderTargetsHorizontal,...bloom.renderTargetsVertical])
      rt?.dispose();
  });
}

export const LookShader = {
  name: 'LookShader',
  uniforms: { ...lutU, uIris: { value: exposure }, tDiffuse: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uTilt: { value: 0 }, uFocus: { value: 0.5 }, uBand: { value: 0.16 } },
  vertexShader: /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */`
    uniform vec2 uIris; uniform sampler2D tDiffuse; uniform highp sampler3D uLut; uniform float uLutDose; uniform vec2 uRes; uniform float uTilt, uFocus, uBand; varying vec2 vUv;
    const vec2 PD[16] = vec2[16](vec2(-0.94, -0.40), vec2(0.95, -0.77), vec2(-0.09, -0.93), vec2(0.34, 0.29), vec2(-0.92, 0.46), vec2(-0.82, -0.88), vec2(0.54, -0.79), vec2(0.97, 0.19),
      vec2(-0.08, 0.68), vec2(0.38, 0.86), vec2(-0.51, 0.12), vec2(0.17, -0.37), vec2(-0.35, -0.58), vec2(0.70, 0.55), vec2(-0.58, 0.79), vec2(0.06, 0.05));
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      if (any(isnan(base)) || any(isinf(base))) base = texture2D(tDiffuse, vUv + vec2(1./uRes.x, 0.));
      vec3 c = base.rgb;
      float d = max(0.0, abs(vUv.y - uFocus) - uBand), r = uTilt * smoothstep(0.0, 0.42, d) * 9.0;
      if (r > 0.35) { vec3 acc = c; float w = 1.0; float a = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.2832; mat2 R = mat2(cos(a), sin(a), -sin(a), cos(a));
        for (int i = 0; i < 16; i++) { vec2 o = R * PD[i] * r / uRes; acc += texture2D(tDiffuse, vUv + o).rgb; w += 1.0; }
        if (!any(isnan(acc)) && !any(isinf(acc))) c = acc / w;
      }
      c *= uIris.x;
      // Soft shoulder in the highlights, without crushing the midtones.
      // The photometric lock also cancels the shoulder, for comparisons.
      float hi = max(0.,max(max(c.r,c.g),c.b)-.62);
      float shoulder46 = .62+hi/(1.+hi*2.85);
      c *= mix(1.,shoulder46/(.62+hi),uIris.y);
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, 1.08);                                                  // saturation
      c *= mix(vec3(0.97, 0.99, 1.03), vec3(1.03, 1.0, 0.96), smoothstep(0.05, 0.6, l));   // cool shadows, warm highlights
      vec3 s = clamp(c, 0.0, 1.0); c = mix(c, s * s * (3.0 - 2.0 * s), 0.12);   // gentle S curve
      vec2 q = vUv - 0.5; c *= 1.0 - 0.22 * smoothstep(0.35, 0.85, length(q * vec2(1.0, 0.8)));   // vignettage
      // 3D table read in sRGB; anything above white (glows) passes through unchanged
      vec3 e = pow(clamp(c, 0.0, 1.0), vec3(1.0/2.2)); c = mix(c, pow(texture(uLut, e * (16.0/17.0) + 0.5/17.0).rgb, vec3(2.2)) + max(c - 1.0, 0.0), uLutDose);
      gl_FragColor = vec4(max(c, 0.0), base.a);
    }`,
};

// atmospheric haze: horizon color, distance set from the zoom (orthographic camera: view depth)
export function makeHaze(scene, color) { scene.fog = new THREE.Fog(color, 1e5, 1e5 + 1); return scene.fog; }
export function placeHaze(fog, camera, camDist) {
  const half = 1000 / camera.zoom;   // visible half-height (m)
  fog.near = camDist - half * 0.2; fog.far = camDist + half * 4.5;
}
