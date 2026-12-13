import { MeshStandardNodeMaterial } from 'three/webgpu'
import { color, float, mix, mx_fractal_noise_float, mx_noise_float, positionGeometry, smoothstep } from 'three/tsl'

export function carrara() {
  const material = new MeshStandardNodeMaterial({ metalness: 0, vertexColors: true })
  // Sample the unskinned stone, so the veins stay fixed to the carving.
  const p = positionGeometry
  const clouds = mx_fractal_noise_float(p.mul(10), 3)
  const grain = mx_noise_float(p.mul(730))
  const seam = p.y.mul(18).add(p.x.mul(13)).sub(p.z.mul(7)).add(clouds.mul(2.6)).add(grain.mul(.033))
  const ridge = seam.sin().abs()
  const veins = float(1).sub(smoothstep(.001, .085, ridge)).mul(.125)
    .add(float(1).sub(smoothstep(.02, .38, ridge)).mul(.075))
  material.colorNode = mix(color(0xf4eee3), color(0x829294), veins.add(clouds.mul(.105)).add(.04))
    .mul(grain.mul(.034).add(1))
  material.roughnessNode = grain.mul(.09).add(.43)
  return material
}
