import { BufferAttribute, BufferGeometry, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, MathUtils, Matrix4, Mesh, MeshBasicNodeMaterial,
  NoBlending, OrthographicCamera, PlaneGeometry, Raycaster, RedFormat, RenderTarget, Scene, TextureLoader, Vector2, Vector3 } from 'three/webgpu'
import { attribute, color, float, Fn, max, min, mix, smoothstep, texture, uniform, uniformArray, uv, vec2, vec4 } from 'three/tsl'
import letters from './letters.json'

const BEHIND = 1.25   // metres between the figure and the word
const WIDTH = .9      // share of the window it spans
// The mouse puts the letters out of focus. Lengths in ems: the capitals are .73 tall and their strokes .046 wide.
const RADIUS = .36, BLUR = .05
const FOLLOW = 16, TRAIL = 9   // how fast the spot chases the mouse, and how fast the letters behind it recover
const LINKS = 18, TAPS = 96
const ROOM = BLUR * 3.5      // empty margin around the word for the blur to spread into
const HAZE = 220             // texture pixels per em in the blurred copies, which hold no fine detail
const FINE = 2               // texture pixels per screen pixel, so the sharp letters lose nothing
const middle = [(letters.left + letters.right) / 2, letters.cap / 2], span = letters.right - letters.left
const [atlasWidth, atlasHeight] = letters.atlas
const damp = (dt, speed) => 1 - Math.exp(-dt * speed)

/** The title as an object of the scene: a plane whose texture is drawn here from a multi-channel distance field
 *  (scripts/word.mjs). Blurring that finished image, instead of the field, keeps crossing strokes whole. */
export async function word(url) {
  const map = await new TextureLoader().loadAsync(url)
  map.flipY = false
  // 1. The letters, cut out by the distance field and drawn sharp, once, into a texture of their own.
  const position = [], coords = [], index = []
  for (const [x, y, w, h, u, v, tw, th] of letters.letters) {
    const n = position.length / 3
    for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      position.push(x + w * i - middle[0], y + h * j - middle[1], 0)
      coords.push((u + tw * i) / atlasWidth, (v + th * (1 - j)) / atlasHeight)
    }
    index.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }
  const outlines = new BufferGeometry()
  outlines.setAttribute('position', new BufferAttribute(new Float32Array(position), 3))
  outlines.setAttribute('uv', new BufferAttribute(new Float32Array(coords), 2))
  outlines.setIndex(index)
  const ink = new MeshBasicNodeMaterial({ blending: NoBlending, depthTest: false, depthWrite: false })
  const field = texture(map, uv())
  const distance = max(min(field.r, field.g), min(max(field.r, field.g), field.b)).sub(.5)
  // How many texture pixels the stored range covers: the edge stays one pixel wide at any size.
  const sharpness = vec2(letters.range / atlasWidth, letters.range / atlasHeight).div(uv().fwidth()).dot(vec2(.5)).max(1)
  ink.fragmentNode = vec4(distance.mul(sharpness).add(.5).clamp())
  const sheet = new Scene()
  sheet.add(new Mesh(outlines, ink))
  const width = span + 2 * ROOM, height = letters.cap + 2 * ROOM
  const press = new OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, -1, 1)
  const page = new RenderTarget(1, 1, { format: RedFormat, depthBuffer: false, generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter })

  // 2. The same image out of focus, also drawn once: a slight blur in red, a medium one in green and the full one in blue.
  const haze = new RenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false })
  const density = uniform(1)
  const blurred = spread => {
    // Gaussian disc on a golden spiral. Each tap reads the mip level that fills the gap to its neighbours.
    const level = density.mul(spread * .4).max(1).log2(), here = vec2(uv().x, uv().y.oneMinus())
    let sum = float(0)
    for (let i = 0; i < TAPS; i++) {
      const r = Math.sqrt(-2 * Math.log(1 - (i + .5) / TAPS)) * spread, a = i * 2.399963
      sum = sum.add(texture(page.texture, here.add(vec2(r * Math.cos(a) / width, r * Math.sin(a) / height))).level(level).r)
    }
    return sum.div(TAPS)
  }
  const fog = new MeshBasicNodeMaterial({ blending: NoBlending, depthTest: false, depthWrite: false })
  fog.fragmentNode = vec4(blurred(BLUR * .16), blurred(BLUR * .42), blurred(BLUR), 1)
  const plane = new PlaneGeometry(width, height), glass = new Scene()
  glass.add(new Mesh(plane, fog))

  // The spot under the mouse and the wake it leaves: a chain of points, each one chasing the one before.
  const chain = Array.from({ length: LINKS }, () => new Vector2())
  const links = uniformArray(chain, 'vec2'), strength = uniform(0)

  // 3. The plane in the scene. Around the spot it goes from the sharp image to the blurred ones.
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
  const place = attribute('position', 'vec3').xy
  material.opacityNode = Fn(() => {
    const here = vec2(uv().x, uv().y.oneMinus())
    const near = float(0).toVar()
    // Each link is a full round spot, weaker towards the tail, and the strongest wins. Fading along the path instead
    // would draw a straight edge across the spot whenever the mouse moves slowly and the links bunch together.
    for (let i = 0; i < LINKS; i++) {
      const spot = smoothstep(0, 1, place.sub(links.element(i)).length().div(RADIUS).oneMinus())
      near.assign(near.max(spot.mul(1 - i / LINKS)))
    }
    const amount = near.mul(strength)
    const sharp = texture(page.texture, here).level(0).r, soft = texture(haze.texture, here)
    // Blending finished images, rather than narrowing the blur, keeps strokes from tapering to a point at the rim.
    const slight = mix(sharp, soft.r, smoothstep(0, .22, amount))
    return mix(mix(slight, soft.g, smoothstep(.06, .55, amount)), soft.b, smoothstep(.3, 1, amount))
  })()
  // The key light comes from the upper left, as on the stone.
  const across = place.x.div(span).add(.5)
  material.colorNode = color(0xe8d6bc).mul(mix(float(1), float(.62), smoothstep(.1, 1, across)))

  const mesh = new Mesh(plane, material)
  mesh.frustumCulled = false
  const ahead = new Vector3(), corner = new Vector3()
  // Each letter owns the space up to halfway to its neighbours, with some room above and below.
  const cells = letters.letters.map(([x, y, w, h], i, all) => {
    const before = all[i - 1], after = all[i + 1]
    return [before ? (before[0] + before[2] + x) / 2 : x - .1, y + h + .1, after ? (x + w + after[0]) / 2 : x + w + .1, y - .1]
  })

  // Desktop only: a real mouse as the main pointer.
  const desktop = matchMedia('(hover: hover) and (pointer: fine)'), reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const pointer = new Vector2(), ray = new Raycaster(), inverse = new Matrix4(), spot = new Vector2()
  let hovering = false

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
    /** Facing the camera, behind whatever stands at `distance`. Redraws the texture to suit the window. */
    place(renderer, camera, distance) {
      const far = distance + BEHIND
      const view = 2 * far * Math.tan(MathUtils.degToRad(camera.fov / 2)) * camera.aspect
      mesh.position.copy(camera.position).addScaledVector(camera.getWorldDirection(ahead), far)
      mesh.quaternion.copy(camera.quaternion)
      mesh.scale.setScalar(view * WIDTH / span)
      const wanted = renderer.domElement.width * WIDTH / span * FINE
      const perEm = Math.min(wanted, 8192 / width)
      const w = Math.round(width * perEm), h = Math.round(height * perEm)
      if (page.width === w && page.height === h) return
      page.setSize(w, h)
      density.value = perEm
      haze.setSize(Math.round(width * HAZE), Math.round(height * HAZE))
      renderer.setRenderTarget(page)
      renderer.render(sheet, press)
      renderer.setRenderTarget(haze)
      renderer.render(glass, press)
      renderer.setRenderTarget(null)
    },
    move(event) {
      if (event.pointerType !== 'mouse' || !desktop.matches || reduced.matches) return
      pointer.set(2 * event.clientX / innerWidth - 1, 1 - 2 * event.clientY / innerHeight)
      hovering = true
    },
    leave() { hovering = false },
    tick(dt, camera) {
      if (hovering) {
        // The mouse on the plane of the letters, in their own units.
        mesh.updateMatrixWorld()
        camera.updateMatrixWorld()
        ray.setFromCamera(pointer, camera)
        const { origin, direction } = ray.ray.applyMatrix4(inverse.copy(mesh.matrixWorld).invert())
        const t = -origin.z / direction.z
        spot.set(origin.x + direction.x * t, origin.y + direction.y * t)
        // Coming back into the window, start where the mouse is instead of sweeping across.
        if (strength.value < .01) for (const link of chain) link.copy(spot)
      }
      chain.forEach((link, i) => link.lerp(i ? chain[i - 1] : spot, damp(dt, i ? TRAIL * LINKS / 3 : FOLLOW)))
      strength.value += ((hovering ? 1 : 0) - strength.value) * damp(dt, hovering ? 8 : 4)
    },
    report: () => ({ strength: strength.value, spot: chain[0].toArray() })
  }
}
