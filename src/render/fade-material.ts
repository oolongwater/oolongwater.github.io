import { InstancedBufferAttribute, InstancedMesh, ShaderMaterial, type BufferGeometry } from 'three';

// Instanced overlay material with per-instance colour and alpha. Alpha is quantised to
// four levels so fades step like a retro palette swap instead of blending smoothly.
const VERTEX = /* glsl */ `
  attribute vec3 aColor;
  attribute float aAlpha;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vColor = aColor;
    vAlpha = aAlpha;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float a = floor(vAlpha * 4.0 + 0.5) / 4.0;
    if (a <= 0.0) discard;
    gl_FragColor = vec4(vColor, a);
  }
`;

export interface FadeMesh {
  mesh: InstancedMesh;
  colors: InstancedBufferAttribute;
  alphas: InstancedBufferAttribute;
}

export function createFadeMesh(geometry: BufferGeometry, count: number): FadeMesh {
  const colors = new InstancedBufferAttribute(new Float32Array(count * 3), 3);
  const alphas = new InstancedBufferAttribute(new Float32Array(count), 1);
  geometry.setAttribute('aColor', colors);
  geometry.setAttribute('aAlpha', alphas);
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  return { mesh, colors, alphas };
}
