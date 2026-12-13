// Plays the loop with the gaze at its extremes and measures what could break:
// the seam of the loop, the collar between head and body, stretched triangles and drift of the gaze layer.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { Vector3, PerspectiveCamera } from 'three/webgpu'
import { prepareRestSpace } from '../src/model.js'
import { floating } from '../src/float.js'
import { gaze } from '../src/gaze.js'

globalThis.matchMedia = () => ({ matches: false })
globalThis.innerWidth = 1280
globalThis.innerHeight = 900
const bytes = readFileSync('public/david.glb')
const { scene, animations } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, '')
prepareRestSpace(scene)
const camera = new PerspectiveCamera(24, 1280 / 900, .1, 14)
camera.position.set(.08, .74, 5.6)
camera.lookAt(.08, .82, 0)
camera.updateMatrixWorld(true)
const p = new Vector3(), q = new Vector3(), r = new Vector3()
const mesh = name => scene.getObjectByName(name)
const at = (m, i, v) => m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld)

let collapsed = 0
scene.traverse(m => {
  if (!m.isMesh) return
  const rest = m.geometry.attributes.restStone, ids = m.geometry.index.array
  for (let i = 0; i < ids.length; i += 3) {
    p.fromBufferAttribute(rest, ids[i])
    q.fromBufferAttribute(rest, ids[i + 1]).sub(p)
    r.fromBufferAttribute(rest, ids[i + 2]).sub(p)
    if (q.cross(r).length() < 1e-13) collapsed++
  }
})
assert.equal(collapsed, 0, 'Collapsed triangles after glTF decode')

const head = mesh('Frost_David_Cabeza_AD04'), body = mesh('Frost_David_Cuerpo_AD11')
const pairs = [], hr = head.geometry.attributes.restStone, br = body.geometry.attributes.restStone
const collar = []
for (let i = 0; i < br.count; i++) if (br.getY(i) > 1.48) collar.push(i)
for (let i = 0; i < hr.count; i += 2) {
  p.fromBufferAttribute(hr, i)
  if (p.y > 1.62) continue
  let best = 9, id
  for (const j of collar) { const d = p.distanceToSquared(q.fromBufferAttribute(br, j)); if (d < best) best = d, id = j }
  if (best < .0012 ** 2) pairs.push([i, id])
}
assert(pairs.length > 60, 'collar pairs ' + pairs.length)
const edges = []
const ids = body.geometry.index.array
for (let i = 0; i < ids.length; i += 3) {
  const d = p.fromBufferAttribute(br, ids[i]).distanceTo(q.fromBufferAttribute(br, ids[i + 1]))
  if (d > .0015) edges.push([ids[i], ids[i + 1], d])
}

const loop = floating(scene, animations[0]), rig = gaze(scene, camera)
const worst = { collar: 0, stretch: 0 }
const points = [[640, 190], [8, 450], [1272, 450], [640, 4], [640, 896], [8, 896], [1272, 4]]
for (const [x, y] of points) {
  rig.move({ pointerType: 'mouse', clientX: x, clientY: y })
  for (let i = 0; i < 600; i++) {
    loop.tick(1 / 60)
    rig.tick(1 / 60)
    if (i % 100 !== 99) continue
    scene.updateMatrixWorld(true)
    for (const [a, b] of pairs) worst.collar = Math.max(worst.collar, at(head, a, p).distanceTo(at(body, b, q)))
    for (const [a, b, d] of edges) {
      const s = at(body, a, p).distanceTo(at(body, b, q)) / d
      if (s > worst.stretch) worst.stretch = s, worst.where = br.getX(a).toFixed(2) + ' ' + br.getY(a).toFixed(2) + ' ' + br.getZ(a).toFixed(2)
    }
  }
  console.log([x, y], rig.report().look.map(l => l.map(v => +v.toFixed(1))), 'eyes miss', rig.report().miss.map(v => +v.toFixed(2)))
}
// Same phase, same pointer, many loops later: the pose must be identical.
const pose = () => scene.getObjectByName('Head').getWorldQuaternion(new (scene.quaternion.constructor)()).toArray()
rig.move({ pointerType: 'mouse', clientX: 400, clientY: 300 })
for (let i = 0; i < 1200; i++) { loop.tick(1 / 60); rig.tick(1 / 60) }
const first = pose()
for (let i = 0; i < 6000; i++) { loop.tick(1 / 60); rig.tick(1 / 60) }
worst.accumulated = Math.max(...pose().map((v, i) => Math.abs(v - first[i])))
// The seam of the loop must be no faster than the rest of it.
const hand = scene.getObjectByName('HandL'), foot = scene.getObjectByName('FootR')
for (const bone of [hand, foot]) {
  let max = 0, seam = 0, last
  for (let i = -3; i < 240; i++) {
    loop.seek((i / 24 + loop.duration) % loop.duration)
    scene.updateMatrixWorld(true)
    const now = bone.getWorldPosition(new Vector3())
    if (last) { const d = now.distanceTo(last); if (i <= 1) seam = Math.max(seam, d); else max = Math.max(max, d) }
    last = now
  }
  assert(seam <= max * 1.15, bone.name + ' jumps at the seam ' + seam + ' ' + max)
}
console.log('collar pairs', pairs.length, 'worst', worst)
assert(worst.collar < .0025, 'collar opens ' + worst.collar)
assert(worst.accumulated < .002, 'gaze drifts ' + worst.accumulated)
assert(worst.stretch < 4, 'torn skin ' + worst.stretch + ' at ' + worst.where)
