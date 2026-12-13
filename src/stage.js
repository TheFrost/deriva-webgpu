import { CustomBlending, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicNodeMaterial, OneFactor,
  OneMinusSrcAlphaFactor, PerspectiveCamera, PlaneGeometry, RenderTarget, Vector2, Vector4 } from 'three/webgpu'
import { mix, screenUV, step, texture, uniform, uv, vec2, vec4 } from 'three/tsl'

const BLUR = .034   // widest blur, as a share of the window height
const TAPS = 48
const WHOLE = [[0, 0, 1, 1]]   // left, top, right, bottom of the window

/** Draws the scene and brings its parts in. An arriving part is drawn apart, out of focus and further away,
 *  and laid over the rest until it is sharp. From then on it is an ordinary object of the scene.
 *  It can come in as up to `most` pieces, each with its own focus and its own start. */
export function stage(renderer, scene, camera, parts, still, most) {
  const target = new RenderTarget(1, 1, { type: HalfFloatType, samples: 4, generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter })
  const texel = uniform(new Vector2())
  // One material for every piece; these values belong to the mesh being drawn.
  const own = (value, name) => uniform(value).onObjectUpdate(({ object }) => object.userData[name])
  const spread = own(0, 'spread'), opacity = own(0, 'opacity'), box = own(new Vector4(), 'box')
  // Gaussian disc on a golden spiral. Each tap reads the mip level that fills the gap to its neighbours.
  const level = spread.mul(.5).max(1).log2()
  let sum = vec4(0)
  for (let i = 0; i < TAPS; i++) {
    const r = Math.sqrt(-2 * Math.log(1 - (i + .5) / TAPS)), a = i * 2.399963
    const at = screenUV.add(vec2(r * Math.cos(a), r * Math.sin(a)).mul(spread).mul(texel))
    // A piece gathers only its own light, never its neighbour's.
    const inside = step(box.xy, at).mul(step(at, box.zw))
    sum = sum.add(texture(target.texture, at).level(level).mul(inside.x.mul(inside.y)))
  }
  // The target already holds colour multiplied by alpha.
  const material = new MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false,
    blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor })
  // Covers the piece and as far as its blur reaches.
  const reach = texel.mul(spread.mul(3.1).add(2))
  const corner = mix(box.xy.sub(reach), box.zw.add(reach), vec2(uv().x, uv().y.oneMinus()))
  material.vertexNode = vec4(corner.x.mul(2).sub(1), corner.y.mul(-2).add(1), 0, 1)
  material.fragmentNode = sum.div(TAPS).mul(opacity)
  const plane = new PlaneGeometry(1, 1)
  const veils = Array.from({ length: most }, () => {
    const veil = new Mesh(plane, material)
    veil.userData = { spread: 0, opacity: 0, box: new Vector4(0, 0, 1, 1) }
    veil.frustumCulled = false
    veil.renderOrder = 10
    scene.add(veil)
    return veil
  })

  const shown = new Set(), eye = new PerspectiveCamera()
  let arriving = null

  function only(visible, pieces = 0) {
    for (const part of parts) part.visible = visible.has(part)
    veils.forEach((veil, i) => { veil.visible = i < pieces })
  }
  function apart(part, depth) {
    // Pulling the camera back equals pushing the part away, and keeps it inside its lights and shadows.
    eye.copy(camera)
    eye.translateZ(depth)
    eye.far += depth
    eye.updateProjectionMatrix()
    only(new Set([part]))
    renderer.setRenderTarget(target)
    renderer.render(scene, eye)
    renderer.setRenderTarget(null)
  }
  function advance(dt) {
    const a = arriving, boxes = a.pieces()
    a.elapsed += dt
    a.started = 0
    a.t = Math.min(1, a.elapsed / (a.seconds + a.stagger * (boxes.length - 1)))
    boxes.forEach((box, i) => {
      const t = Math.min(1, (a.elapsed - i * a.stagger) / a.seconds)
      if (t < 0) return
      a.started++
      const left = (1 - t) ** 2, veil = veils[i].userData
      veil.spread = still ? 0 : left * BLUR * target.height
      veil.opacity = 1 - left ** 1.5
      veil.box.set(...box)
      if (i === 0) a.depth = still ? 0 : a.from * left
    })
  }
  function render(dt = 0) {
    if (arriving) {
      advance(dt)
      apart(arriving.part, arriving.depth)
      only(shown, arriving.started)
    } else only(shown)
    renderer.render(scene, camera)
    if (arriving?.t === 1) {
      const { part, done } = arriving
      shown.add(part)
      arriving = null
      done()
    }
  }

  return {
    render,
    resize() {
      const { x, y } = renderer.getDrawingBufferSize(new Vector2())
      target.setSize(x, y)
      texel.value.set(1 / x, 1 / y)
    },
    show(part) { shown.add(part) },
    /** Resolves once the part is sharp and in place. `from` is how many metres behind it starts. `pieces` returns
     *  the boxes that come in one after another, `stagger` seconds apart; each one takes `seconds`. */
    arrive(part, seconds, { from = 0, pieces = () => WHOLE, stagger = 0 } = {}) {
      return new Promise(done => {
        arriving = { part, seconds, from, pieces, stagger, elapsed: 0, done }
        advance(0)
      })
    },
    /** Compiles everything a part needs, both ways of drawing it, without it reaching the screen. */
    async warm(part) {
      apart(part, 0)
      only(new Set([part]), most)
      renderer.render(scene, camera)
      render()
      await renderer.backend.device?.queue.onSubmittedWorkDone()
    },
    report: () => ({ shown: parts.map(p => shown.has(p)), arriving: arriving ? parts.indexOf(arriving.part) : null,
      t: arriving?.t ?? 1, depth: arriving?.depth ?? 0,
      pieces: veils.slice(0, arriving?.started ?? 0).map(v => ({ blur: v.userData.spread, opacity: v.userData.opacity })) })
  }
}
