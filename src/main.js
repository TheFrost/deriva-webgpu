import { decodeSculpture, fetchSculpture } from './model.js'
import { lighting } from './light.js'
import * as THREE from 'three/webgpu'
import { gaze } from './gaze.js'
import { carrara } from './stone.js'
import { floating } from './float.js'
import { air } from './air.js'
import { word } from './word.js'
import { stage } from './stage.js'
import { sound } from './sound.js'
import { viewer } from './viewer.js'
import { calibration, installation, pace } from './installation.js'

const status = document.querySelector('[role=status]')
const params = new URLSearchParams(location.search)
const debug = params.has('debug')
const verify = params.has('verify')
// The torso alone, unless the whole figure and the word behind it are asked for.
const whole = params.has('cuerpo')
const installed = params.has('instalacion')
// Inspection scripts want the finished scene at once; ?verify&intro keeps the entrance.
const entrance = !verify || params.has('intro')
// Seconds. The word comes in letter by letter: LETTER_IN is one letter, STAGGER the gap between two starts.
const LETTER_IN = 1.4, STAGGER = .12, HOLD = 2, FIGURE_IN = 2.2
const DEPTH = 2.4   // metres behind its place where the figure starts

const wait = seconds => new Promise(done => setTimeout(done, seconds * 1000))

async function start() {
  const canvas = document.querySelector('canvas')
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: true, alpha: true })
  renderer.toneMapping = THREE.AgXToneMapping
  renderer.toneMappingExposure = 1.2
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.setClearColor(0x000000, 0)
  const download = fetchSculpture('/david.glb')
  download.catch(() => {})   // reported by whoever awaits it below
  const [title] = await Promise.all([whole ? word('/deriva-msdf.png') : null, renderer.init()])
  const scene = new THREE.Scene(), david = new THREE.Group()
  const parts = title ? [title.mesh, david] : [david]
  scene.add(...parts)
  const device = renderer.backend.device
  const backend = renderer.backend.isWebGPUBackend && device ? 'WebGPU' : 'WebGL 2'
  const info = device?.adapterInfo
  const gpu = info && { vendor: info.vendor, architecture: info.architecture, device: info.device,
    description: info.description, isFallbackAdapter: info.isFallbackAdapter }
  console.info('Deriva', backend, gpu)
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const camera = new THREE.PerspectiveCamera(24, 1, .5, 14)
  const view = stage(renderer, scene, camera, parts, reduced, title?.count ?? 1)
  const person = viewer({ rise: Number(params.get('altura')) || 0, label: params.get('camara') ?? '', insist: installed })
  calibration(person, status)
  let resolution = 1, steady = null
  if (installed) installation(renderer)
  const metrics = { backend, gpu, frames: 0 }
  let previous = 0, frozen = null, figure = null

  async function build() {
    const { sculpture, clip } = await decodeSculpture(await download)
    david.add(sculpture)
    // Seen whole, he stands three times further away: the veining is drawn larger to match.
    const block = { metresPerUnit: .62, veins: .62, stains: .26, clouds: .75 }
    const stone = carrara(block)
    const body = carrara({ ...block, breeze: reduced ? 0 : .0065 })
    sculpture.traverse(o => {
      if (!o.isMesh) return
      o.material = /Drap|Cuerpo/.test(o.name) ? body : stone
      o.castShadow = o.receiveShadow = true
      o.frustumCulled = false
    })
    lighting(scene, renderer)
    const loop = floating(sculpture, clip)
    const rig = gaze(sculpture, camera, person, Number(params.get('intensidad')) || undefined)
    const surroundings = air(david, reduced)
    const root = sculpture.getObjectByName('Root')
    const ground = root.position.y
    figure = {
      tick(dt) {
        if (frozen !== null) loop.seek(frozen)
        else loop.tick(rig.reduced.matches ? 0 : dt)
        rig.tick(dt)
        surroundings.tick(root.position.y - ground)
      }
    }
    if (verify) inspect({ rig, loop, stone, height: () => root.position.y - ground })
    if (debug) {
      watch(rig)
      document.querySelector('aside').hidden = false
      document.querySelector('aside button').onclick = e => e.currentTarget.setAttribute('aria-pressed', String(rig.toggle()))
    }
    window.addEventListener('blur', rig.reset)
    document.documentElement.addEventListener('pointerleave', rig.reset)
    window.addEventListener('pointermove', rig.move)
    figure.tick(0)
    await view.warm(david)
  }

  function draw(now) {
    const dt = previous ? Math.min(.05, (now - previous) / 1000) : 0
    steady?.(previous && (now - previous) / 1000)
    previous = now
    figure?.tick(dt)
    title?.tick(dt, camera)
    view.render(dt)
    if (figure) metrics.frames++
  }

  function resize() {
    const aspect = innerWidth / innerHeight
    camera.aspect = aspect
    // Keep the whole figure, its drift and its shadow inside the frame on any window shape.
    const [tall, wide, x, y, from] = whole ? [2.38, 1.78, .08, .82, .74] : [.62, .62, .06, 1.63, 1.62]
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const distance = Math.max(tall / 2 / half, wide / 2 / half / aspect)
    camera.position.set(x, from, distance)
    if (params.has('beauty')) camera.position.set(x + distance * Math.sin(.5), from, distance * Math.cos(.5))
    camera.near = Math.max(.1, distance - 2.5)
    camera.far = distance + 4
    camera.lookAt(x, y, 0)
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(installed ? Math.min(devicePixelRatio, 3840 / innerWidth) * resolution : Math.min(devicePixelRatio, 1.75))
    renderer.setSize(innerWidth, innerHeight, false)
    title?.place(renderer, camera, distance)
    view.resize()
  }

  /** What the webcam sees and what he makes of it, to aim it on site. */
  function watch(rig) {
    const output = document.querySelector('output')
    document.querySelector('aside').prepend(person.video)
    let frames = metrics.frames, then = performance.now()
    setInterval(() => {
      const now = performance.now(), { state, at, distance } = person.report(), { look } = rig.report()
      const degrees = at?.map(v => Math.round(THREE.MathUtils.radToDeg(Math.atan(v))) + '°').join(' ')
      output.textContent = [backend, Math.round((metrics.frames - frames) / (now - then) * 1000) + ' fps',
        renderer.domElement.width + '×' + renderer.domElement.height, 'cámara ' + state,
        at ? `persona a ${distance.toFixed(1)} m, ${degrees}` : 'nadie', 'cabeza ' + look[2][0].toFixed(1) + '°'].join(' · ')
      frames = metrics.frames
      then = now
    }, 500)
  }

  function inspect({ rig, loop, stone, height }) {
    window.deriva = () => ({ ...metrics, time: loop.time, duration: loop.duration, height: height(), word: title?.report(), viewer: person.report(), ...rig.report() })
    // Inspection helpers for scripts/shots.mjs: azimuth and elevation in degrees, metres elsewhere.
    window.deriva.freeze = time => { frozen = time }
    window.deriva.look = ({ az = 0, el = 0, dist = 1.07, at = [0, 1.67, 0], fov = 25 }) => {
      const a = THREE.MathUtils.degToRad(az), e = THREE.MathUtils.degToRad(el)
      camera.position.set(at[0] + dist * Math.sin(a) * Math.cos(e), at[1] + dist * Math.sin(e), at[2] + dist * Math.cos(a) * Math.cos(e))
      camera.near = .05
      camera.fov = fov
      camera.lookAt(...at)
      camera.updateProjectionMatrix()
    }
    window.deriva.debug = { scene, camera, renderer, stone, rig, loop }
  }
  function begin() {
    if (!reduced) person.start()
    if (installed) steady = pace(share => { resolution = share; resize() })
  }
  window.addEventListener('resize', resize)
  if (title) {
    window.addEventListener('pointermove', title.move)
    window.addEventListener('blur', title.leave)
    document.documentElement.addEventListener('pointerleave', title.leave)
  }
  // Skip the long step after the tab comes back.
  document.addEventListener('visibilitychange', () => { previous = 0 })
  resize()
  if (verify) window.entrance = view.report

  if (!entrance) {
    document.documentElement.classList.add('skip')
    await build()
    parts.forEach(view.show)
    renderer.setAnimationLoop(draw)
    begin()
    return
  }
  if (title) await view.warm(title.mesh)
  renderer.setAnimationLoop(draw)
  // Decoding and compiling block the page for a moment. That happens before the word moves or, on a slow
  // connection, once it is still: never halfway through a fade.
  const backdrop = Promise.all(document.querySelector('main').getAnimations({ subtree: true }).map(a => a.finished))
  const early = await Promise.race([download.then(() => true), backdrop.then(() => false)])
  if (early) await build()
  await backdrop
  if (title) await view.arrive(title.mesh, LETTER_IN, { pieces: () => title.boxes(camera), stagger: STAGGER })
  const held = title && wait(HOLD)
  if (!early) await build()
  await held
  await view.arrive(david, FIGURE_IN, { from: DEPTH })
  // The question about the webcam waits until he is there to look back.
  begin()
}

sound(document.querySelector('#sound'), installed)
start().catch(error => {
  console.error(error)
  status.textContent = 'No se pudo cargar David. Comprueba el modelo y la aceleración gráfica.'
})
