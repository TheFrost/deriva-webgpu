import { BackSide, Color, DirectionalLight, FrontSide, Mesh, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Scene, SphereGeometry } from 'three/webgpu'

// Shared with the stone, which scatters these two lights below its surface.
export const sources = {
  key: { tint: 0xffe7cb, power: 2.9, at: [-1.02, 1.05, .90] },
  rim: { tint: 0xffdcb8, power: 2.3, at: [1.02, .62, -.86] }
}

// A dim warm studio with three soft boxes: gives polished stone something to reflect.
function studio(renderer) {
  const room = new Scene()
  const owned = []
  const add = (geometry, hex, power, side) => {
    const material = new MeshBasicMaterial({ color: new Color(hex).multiplyScalar(power), side: side ?? FrontSide })
    const mesh = new Mesh(geometry, material)
    owned.push(geometry, material)
    room.add(mesh)
    return mesh
  }
  add(new SphereGeometry(20, 24, 16), 0x77675a, .50, BackSide)
  const box = (hex, power, w, h, x, y, z) => {
    const panel = add(new PlaneGeometry(w, h), hex, power)
    panel.position.set(x, y, z)
    panel.lookAt(0, 0, 0)
  }
  box(0xfff0dd, 6.5, 5, 6, -6, 5, 6.5)      // large key window
  box(0xfff6ea, 3.2, 9, 5, 0, 9, 1)         // overhead
  box(0xffe2c4, 2.4, 1.6, 8, 8, 2, 3)       // narrow strip, draws a highlight down the far cheek
  box(0xffd9b5, 3, 3, 6, 5, 3, -8)          // back kicker
  box(0xa98d74, .8, 12, 12, 0, -8, 0)       // floor bounce
  const pmrem = new PMREMGenerator(renderer)
  const { texture } = pmrem.fromScene(room, .02, .1, 60)
  pmrem.dispose()
  owned.forEach(o => o.dispose())
  return texture
}

export function lighting(scene, renderer) {
  scene.environment = studio(renderer)
  scene.environmentIntensity = .30
  // Every light that can reach the figure casts a shadow. Unshadowed rims used to
  // shine through the skull into the nostrils, the eye sockets and the collarbones.
  const middle = .95
  for (const [name, { tint, power, at: [x, y, z] }] of Object.entries(sources)) {
    const light = new DirectionalLight(tint, power)
    light.position.set(x * 2.4, middle + y * 2.4, z * 2.4)
    light.target.position.set(.08, middle, 0)
    light.castShadow = true
    Object.assign(light.shadow.camera, { left: -.98, right: .98, bottom: -1.12, top: 1.12, near: 1.8, far: 6 })
    light.shadow.camera.updateProjectionMatrix()
    light.shadow.mapSize.setScalar(name === 'key' ? 2560 : 1280)
    light.shadow.normalBias = .0026
    light.shadow.bias = -.0012
    light.shadow.radius = name === 'key' ? 2.5 : 2
    scene.add(light, light.target)
  }
}
