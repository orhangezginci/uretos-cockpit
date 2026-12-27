import { ShaderMaterial, StandardMaterial, DynamicTexture, Color3 } from '@babylonjs/core'

const VERTEX = `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vPosition;
varying vec3 vNormal;
varying float vHeight;
void main() {
  vec4 p = world * vec4(position, 1.0);
  vPosition = p.xyz;
  vNormal = mat3(world) * normal;
  vHeight = position.y;
  gl_Position = viewProjection * p;
}`

// Nur der Umriss leuchtet, die Mitte ist fast durchsichtig, die Beine lösen sich nach unten auf
const FRAGMENT = `
precision highp float;
uniform vec3 cameraPosition;
uniform vec3 color;
uniform float visibility;
uniform float time;
varying vec3 vPosition;
varying vec3 vNormal;
varying float vHeight;
void main() {
  float facing = abs(dot(normalize(vNormal), normalize(cameraPosition - vPosition)));
  float rim = pow(1.0 - facing, 1.5);
  float fade = smoothstep(0.45, 1.45, vHeight);
  float shimmer = 0.88 + 0.12 * sin(vHeight * 9.0 - time * 1.8);
  gl_FragColor = vec4(color * (0.6 + 0.6 * rim), (0.22 + 0.9 * rim) * fade * shimmer * visibility);
}`

/** Durchscheinendes Material der Geisterstatuen, eines pro Szene; beachtet mesh.visibility. */
export function createGhostMaterial(scene) {
  const material = new ShaderMaterial('statue-ghost-mat', scene, { vertexSource: VERTEX, fragmentSource: FRAGMENT }, {
    attributes: ['position', 'normal'],
    uniforms: ['world', 'viewProjection', 'cameraPosition', 'color', 'visibility', 'time'],
    needAlphaBlending: true,
  })
  material.needDepthPrePass = true // sonst scheinen Arme und Beine durch den Körper
  material.setColor3('color', new Color3(0.5, 0.82, 1))
  material.onBindObservable.add((mesh) => {
    const effect = material.getEffect()
    effect.setFloat('visibility', mesh.visibility)
    effect.setFloat('time', performance.now() / 1000)
    effect.setVector3('cameraPosition', scene.activeCamera.globalPosition)
  })
  return material
}

/** Schwacher Lichtschein um die Geisterstatue, damit sie auch von weitem auffällt. */
export function createAuraMaterial(scene) {
  const size = 128
  const texture = new DynamicTexture('statue-aura-tex', size, scene, true)
  const ctx = texture.getContext()
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (let i = 0; i <= 10; i++) { // weich auslaufend, ohne sichtbaren Rand
    gradient.addColorStop(i / 10, `rgba(120, 200, 255, ${0.3 * (1 - i / 10) ** 2})`)
  }
  ctx.clearRect(0, 0, size, size)
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)
  texture.hasAlpha = true
  texture.update()

  const material = new StandardMaterial('statue-aura-mat', scene)
  material.emissiveTexture = texture
  material.opacityTexture = texture
  material.disableLighting = true
  material.backFaceCulling = false
  material.disableDepthWrite = true
  return material
}
