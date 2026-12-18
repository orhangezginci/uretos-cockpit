import { StandardMaterial, Color3 } from '@babylonjs/core'

export function createSceneMaterials(scene) {
  const aluFrame = new StandardMaterial('uret-alu-frame', scene)
  aluFrame.diffuseColor = new Color3(0.55, 0.58, 0.62)
  aluFrame.specularColor = new Color3(0.85, 0.88, 0.92)

  const glassPanel = new StandardMaterial('uret-glass-panel', scene)
  glassPanel.diffuseColor = new Color3(0.08, 0.11, 0.15)
  glassPanel.emissiveColor = new Color3(0.04, 0.08, 0.12)
  glassPanel.alpha = 0.45

  const darkBody = new StandardMaterial('uret-dark-body', scene)
  darkBody.diffuseColor = new Color3(0.12, 0.14, 0.18)

  const venaMat = new StandardMaterial('uret-vena', scene)
  venaMat.diffuseColor = new Color3(0.02, 0.11, 0.2)
  venaMat.emissiveColor = new Color3(0.04, 0.2, 0.35)
  venaMat.alpha = 0.6

  return { aluFrame, glassPanel, darkBody, venaMat }
}