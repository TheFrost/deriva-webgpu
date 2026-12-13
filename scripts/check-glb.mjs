import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Vector3, Box3 } from 'three'

const bytes = readFileSync('public/david.glb')
const { scene, animations, parser } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, '')
assert.equal(animations.length, 1)
assert(Math.abs(animations[0].duration - 10) < .05, 'loop length ' + animations[0].duration)
scene.updateMatrixWorld(true)
const meshes = []
scene.traverse(o => { if (o.isMesh) meshes.push(o) })
assert.equal(meshes.length, 6)
const required = {
  Frost_David_Cabeza_AD04: ['Head', 'Neck'],
  Frost_David_Cuerpo_AD11: ['Chest', 'Neck', 'Head', 'HandL', 'FootR', 'IndexL'],
  Frost_David_Drapery: ['Pelvis', 'ThighL', 'ThighR'],
  Ojo_Izq: ['EyeL'],
  Ojo_Der: ['EyeR']
}
let triangles = 0
for (const obj of meshes) {
  const { position, skinIndex, skinWeight, color } = obj.geometry.attributes
  assert(color && color.count === position.count, obj.name + ' AO')
  const count = obj.geometry.index.count / 3
  triangles += count
  const used = new Set()
  if (obj.name === 'Frost_Hair_Carved') {
    assert.equal(obj.parent.name, 'Head')
    assert(!obj.isSkinnedMesh)
  } else {
    assert(obj.isSkinnedMesh)
    for (let i = 0; i < position.count; i++) {
      let sum = 0
      for (let j = 0; j < 4; j++) {
        const w = skinWeight.getComponent(i, j)
        if (w > 0) used.add(obj.skeleton.bones[skinIndex.getComponent(i, j)].name)
        sum += w
      }
      assert(Math.abs(1 - sum) < .001)
    }
    for (const bone of required[obj.name]) assert(used.has(bone), obj.name + ' → ' + [...used])
    if (required[obj.name].length === 1) assert.equal(used.size, 1)
  }
  const box = new Box3().setFromObject(obj, true)
  const center = box.getCenter(new Vector3())
  assert(box.min.y > -.25 && box.max.y < 2, obj.name + ' ' + box.min.y + ' ' + box.max.y)
  if (obj.name.startsWith('Ojo')) {
    const head = scene.getObjectByName('Head').getWorldPosition(new Vector3())
    assert(center.distanceTo(head) < .16, 'eye away from its socket')
  }
  console.log(obj.name, count, 'tris', [...used].join(',') || 'parent=' + obj.parent.name,
    center.toArray().map(n => +n.toFixed(4)))
}
for (const [node, parent] of [['EyeL','Head'], ['EyeR','Head'], ['Head','Neck'], ['Neck','Chest']]) {
  assert.equal(scene.getObjectByName(node).parent.name, parent)
}
console.log({ bytes: bytes.length, triangles, bones: parser.json.skins[0].joints.length, clips: animations.length })
