import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { BufferAttribute, Vector3 } from 'three/webgpu'

// Called before posing or moving the model. All primitives use one rest space,
// regardless of whether their transforms were baked by the glTF exporter.
export function prepareRestSpace(root) {
  root.updateMatrixWorld(true)
  const used = new Set()
  const p = new Vector3()
  root.traverse(mesh => {
    if (!mesh.isMesh) return
    if (used.has(mesh.geometry)) mesh.geometry = mesh.geometry.clone()
    const geometry = mesh.geometry
    used.add(geometry)
    const { position } = geometry.attributes
    const rest = new BufferAttribute(new Float32Array(position.count * 3), 3)
    for (let i = 0; i < position.count; i++) {
      mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld)
      rest.setXYZ(i, p.x, p.y, p.z)
    }
    geometry.setAttribute('restStone', rest)
    // Without baked data the stone reads as fully open and thick.
    if (!geometry.attributes.color) geometry.setAttribute('color', new BufferAttribute(new Uint8Array(position.count * 4).fill(255), 4, true))
  })
  return root
}

/** Download and decoding are separate so the heavy half can wait for a moment when nothing moves. */
export async function fetchSculpture(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(url + ' ' + response.status)
  return response.arrayBuffer()
}

export async function decodeSculpture(bytes) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const { scene, animations } = await loader.parseAsync(bytes, '')
  for (const name of ['Root', 'Chest', 'Neck', 'Head', 'EyeL', 'EyeR']) {
    if (!scene.getObjectByName(name)?.isBone) throw new Error('Missing gaze joint ' + name)
  }
  if (!animations.length) throw new Error('Missing floating loop')
  return { sculpture: prepareRestSpace(scene), clip: animations[0] }
}
