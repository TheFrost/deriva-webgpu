import { BufferAttribute, BufferGeometry, Mesh, MeshBasicNodeMaterial, TextureLoader, Vector3, MathUtils } from 'three/webgpu'
import { attribute, color, float, max, min, mix, smoothstep, texture, uv, vec2 } from 'three/tsl'
import letters from './letters.json'

const BEHIND = 1.25   // metres between the figure and the word
const WIDTH = .9      // share of the window it spans
const middle = [(letters.left + letters.right) / 2, letters.cap / 2], span = letters.right - letters.left

/** The title as an object of the scene: one quad per letter, cut out by a multi-channel distance field (scripts/word.mjs). */
export async function word(url) {
  const map = await new TextureLoader().loadAsync(url)
  map.flipY = false
  const position = [], coords = [], index = []
  for (const [x, y, w, h, u, v, tw, th] of letters.letters) {
    const n = position.length / 3
    for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      position.push(x + w * i - middle[0], y + h * j - middle[1], 0)
      coords.push((u + tw * i) / letters.atlas[0], (v + th * (1 - j)) / letters.atlas[1])
    }
    index.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(coords), 2))
  geometry.setIndex(index)

  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const field = texture(map, uv())
  const distance = max(min(field.r, field.g), min(max(field.r, field.g), field.b)).sub(.5)
  // How many screen pixels the stored range covers: the edge stays one pixel wide at any size.
  const sharpness = vec2(letters.range / letters.atlas[0], letters.range / letters.atlas[1]).div(uv().fwidth()).dot(vec2(.5)).max(1)
  material.opacityNode = distance.mul(sharpness).add(.5).clamp()
  // The key light comes from the upper left, as on the stone.
  const across = attribute('position', 'vec3').x.div(span).add(.5)
  material.colorNode = color(0xe8d6bc).mul(mix(float(1), float(.62), smoothstep(.1, 1, across)))

  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  const ahead = new Vector3(), corner = new Vector3()
  // Each letter owns the space up to halfway to its neighbours, with some room above and below.
  const cells = letters.letters.map(([x, y, w, h], i, all) => {
    const before = all[i - 1], after = all[i + 1]
    return [before ? (before[0] + before[2] + x) / 2 : x - .1, y + h + .1, after ? (x + w + after[0]) / 2 : x + w + .1, y - .1]
  })
  return {
    mesh,
    count: cells.length,
    /** Where each letter lies on the window, left to right: left, top, right, bottom from 0 to 1. */
    boxes(camera) {
      mesh.updateMatrixWorld()
      const point = (x, y) => {
        corner.set(x - middle[0], y - middle[1], 0).applyMatrix4(mesh.matrixWorld).project(camera)
        return [(corner.x + 1) / 2, (1 - corner.y) / 2]
      }
      return cells.map(([left, top, right, bottom]) => [...point(left, top), ...point(right, bottom)])
    },
    /** Facing the camera, behind whatever stands at `distance`. */
    place(camera, distance) {
      const far = distance + BEHIND
      const width = 2 * far * Math.tan(MathUtils.degToRad(camera.fov / 2)) * camera.aspect
      mesh.position.copy(camera.position).addScaledVector(camera.getWorldDirection(ahead), far)
      mesh.quaternion.copy(camera.quaternion)
      mesh.scale.setScalar(width * WIDTH / span)
    }
  }
}
